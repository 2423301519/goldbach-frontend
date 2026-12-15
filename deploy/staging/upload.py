"""Immutable staging upload from a checked build or a verified release archive."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import uuid

import cdn

BUCKET = 'goldbach-web'
ENDPOINT = 'oss-cn-beijing.aliyuncs.com'
CACHE = 'public, max-age=31536000, immutable'
TARGET = {'GOLDBACH_OSS_BUCKET': BUCKET, 'GOLDBACH_OSS_ENDPOINT': ENDPOINT,
          'GOLDBACH_CDN_BASE_URL': cdn.HOST}


class PublishError(RuntimeError):
    """Only fixed, public diagnostics may cross the service log boundary."""


class NoSession(PublishError):
    """The host can still verify an independently published bundle."""


def staging_client():
    import alibabacloud_oss_v2 as oss
    from release import REPO
    cdn.require(os.getenv('GOLDBACH_OSS_BUCKET', BUCKET) == BUCKET, 'Unexpected bucket')
    cdn.require(os.getenv('GOLDBACH_CDN_BASE_URL', cdn.HOST).rstrip('/') == cdn.HOST, 'Unexpected CDN')
    if os.getenv('GITHUB_ACTIONS'):
        cdn.require(os.getenv('GITHUB_REPOSITORY') == REPO and os.getenv('GITHUB_REF') == 'refs/heads/dev'
                    and os.getenv('GITHUB_EVENT_NAME') == 'push' and os.getenv('OSS_SESSION_TOKEN'),
                    'CI requires a staging role session on dev')
    return oss_client(oss.credentials.EnvironmentVariableCredentialsProvider())


def oss_client(provider):
    import alibabacloud_oss_v2 as oss
    cfg = oss.config.load_default()
    cfg.region = 'cn-beijing'
    cfg.endpoint = 'https://' + ENDPOINT
    cfg.enabled_redirect = False
    cfg.credentials_provider = provider
    cfg.connect_timeout, cfg.readwrite_timeout = 6, 25
    return oss.Client(cfg)


def host_settings(path):
    """Read the private systemd credential as literal data. Never source it."""
    keys = set(TARGET) | {'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET', 'OSS_SESSION_TOKEN'}
    values = {}
    for line in path.read_text(encoding='utf-8').splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        key, sep, value = line.strip().partition('=')
        cdn.require(sep and key in keys and key not in values, 'Invalid staging OSS configuration')
        values[key] = value.strip()
    cdn.require(all(values.get(k) == v for k, v in TARGET.items()), 'Unexpected staging OSS target')
    key_id = values.get('OSS_ACCESS_KEY_ID')
    if not key_id or not values.get('OSS_ACCESS_KEY_SECRET'):
        raise NoSession('Waiting for staging OSS credentials')
    # Never interpret a temporary ID with a missing token as a long-lived key.
    if key_id.startswith(('STS', 'TMP')) and not values.get('OSS_SESSION_TOKEN'):
        raise NoSession('Missing token for temporary staging OSS credentials')
    return values


def host_client():
    directory = os.getenv('CREDENTIALS_DIRECTORY')
    cdn.require(directory and not os.getenv('GITHUB_ACTIONS'), 'Host upload requires a systemd credential')
    settings = host_settings(Path(directory) / 'oss.env')
    import alibabacloud_oss_v2 as oss
    provider = oss.credentials.StaticCredentialsProvider(
        settings['OSS_ACCESS_KEY_ID'], settings['OSS_ACCESS_KEY_SECRET'],
        settings.get('OSS_SESSION_TOKEN') or None)
    return oss_client(provider)


def put_request(key, data, mime):
    folder, sep, name = key.removeprefix(cdn.PREFIX).partition('/')
    cdn.require(key.startswith('assets/site/staging/') and key.startswith(cdn.PREFIX)
                and sep and re.fullmatch('[a-f0-9]{64}', folder)
                and (name == 'goldbach-icon.svg' or cdn.STATIC.fullmatch(name))
                and not name.startswith('assets/admin-')
                and cdn.MIME.get(Path(name).suffix) == mime, 'Invalid staging object')
    import alibabacloud_oss_v2 as oss
    # OSS uses Content-MD5 for transport integrity. The signed release uses SHA-256.
    return oss.PutObjectRequest(bucket=BUCKET, key=key, body=data, content_type=mime,
                                content_md5=base64.b64encode(hashlib.md5(data, usedforsecurity=False).digest()).decode('ascii'),
                                forbid_overwrite=True, cache_control=CACHE)


def put(client, key, data, mime):
    """True only for a successful PUT. A collision still needs a CDN content check."""
    req = put_request(key, data, mime)
    import alibabacloud_oss_v2 as oss
    try:
        result = client.put_object(req)
    except (oss.exceptions.OperationError, oss.exceptions.ServiceError) as exc:
        cause = exc.unwrap() if isinstance(exc, oss.exceptions.OperationError) else exc
        code = getattr(cause, 'code', None)
        status = getattr(cause, 'status_code', None)
        if (status, code) == (409, 'FileAlreadyExists'):
            return False
        if status in (401, 403):
            raise PublishError('OSS rejected staging PutObject authorization') from None
        raise PublishError('Staging PutObject failed') from None
    if result.status_code != 200:
        raise PublishError('Unexpected response to staging PutObject')
    return True


def probe_data(nonce):
    """A unique, inert object. No credentials, host details or application data."""
    cdn.require(re.fullmatch('[0-9a-f]{32}', nonce), 'Invalid probe identifier')
    body = f'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><!--{nonce}--></svg>'.encode()
    key = cdn.PREFIX + hashlib.sha256(body).hexdigest() + '/assets/write-check.svg'
    return key, body


def check_write(client, nonce=None):
    key, body = probe_data(nonce or uuid.uuid4().hex)
    if not put(client, key, body, cdn.MIME['.svg']):
        raise PublishError('Probe already exists, no new write confirmed')
    url = cdn.HOST + '/' + key
    _, actual = cdn.fetch(url)
    if actual != body:
        raise PublishError('Staging write probe failed CDN verification')
    print(f'Confirmed staging PutObject and CDN read-back: {url}', flush=True)


def build_record(dist):
    from release import inventory
    cdn.require(not dist.is_symlink(), 'Invalid build directory')
    recipe = dist / cdn.RECIPE
    cdn.require(recipe.is_file() and not recipe.is_symlink(), 'Missing normalized staging asset list')
    names = json.loads(recipe.read_text())
    files = inventory(dist, allow_recipe=True)
    return dict(files=files, cdn=cdn.plan(files, names))


def publish(dist, record, write, *, client_factory=staging_client):
    spec = record['cdn']
    cdn.require(spec == cdn.plan(record['files'], spec['names']), 'Invalid inventory')
    print(f"{len(spec['names'])} public assets under {cdn.base(spec)}", flush=True)
    if write:
        client = client_factory()
        def upload(name):
            body = (dist / name).read_bytes()
            cdn.require(hashlib.sha256(body).hexdigest() == record['files'][name], f'Build changed at {name}')
            return put(client, cdn.prefix(spec) + name, body, cdn.MIME[Path(name).suffix])
        # Require a real write before enabling parallel PUTs, including on retries.
        pending = iter(spec['names'])
        written = 0
        for name in pending:
            if upload(name):
                with ThreadPoolExecutor(max_workers=4) as pool:
                    written = 1 + sum(pool.map(upload, pending))
                break
        print(f"OSS staging: {written} written, {len(spec['names']) - written} already present", flush=True)
    cdn.check_files(record)
    print('All public objects passed SHA-256, MIME and staging CORS checks.', flush=True)


def publish_from_host(dist, record):
    # This is invoked by the installed release controller, never by downloaded code.
    try:
        publish(dist, record, True, client_factory=host_client)
    except PublishError:
        raise
    except Exception:
        raise PublishError('Staging OSS upload or CDN verification failed') from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path, nargs='?')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--upload', action='store_true')
    modes.add_argument('--verify', action='store_true')
    modes.add_argument('--check-write', action='store_true', help='Write and verify one unique staging object')
    parser.add_argument('--receipt', action='store_true', help='Record the verified digest on a release workstation')
    args = parser.parse_args()
    if args.check_write:
        if args.dist or args.receipt:
            parser.error('--check-write takes no distribution or receipt')
        check_write(host_client())
        return
    if not args.dist:
        parser.error('dist is required')
    record = build_record(args.dist)
    if not args.upload and not args.verify:
        cdn.require(not args.receipt, 'A receipt requires verification')
        print(json.dumps(record['cdn'], indent=2))
        return
    publish(args.dist, record, args.upload)
    if args.receipt:
        cdn.RECEIPT.write_text(record['cdn']['bundle'] + '\n', encoding='ascii')


if __name__ == '__main__':
    try:
        main()
    except PublishError as error:
        sys.exit(str(error))
    except Exception as error:
        sys.exit(f'Staging publication stopped ({type(error).__name__})')
