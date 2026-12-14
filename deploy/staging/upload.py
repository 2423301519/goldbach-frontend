"""Immutable staging upload from a checked build or a verified release archive."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import sys

import cdn

BUCKET = 'goldbach-web'
ENDPOINT = 'oss-cn-beijing.aliyuncs.com'
CACHE = 'public, max-age=31536000, immutable'
TARGET = {'GOLDBACH_OSS_BUCKET': BUCKET, 'GOLDBACH_OSS_ENDPOINT': ENDPOINT,
          'GOLDBACH_CDN_BASE_URL': cdn.HOST}
HOST_IDENTITY = 'goldbach-frontend-staging'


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
    cdn.require(values.get('OSS_ACCESS_KEY_ID') and values.get('OSS_ACCESS_KEY_SECRET'),
                'Waiting for staging OSS credentials')
    return values


def caller_identity(values):
    from alibabacloud_sts20150401.client import Client
    from alibabacloud_tea_openapi.models import Config

    config = Config(access_key_id=values['OSS_ACCESS_KEY_ID'],
                    access_key_secret=values['OSS_ACCESS_KEY_SECRET'],
                    security_token=values.get('OSS_SESSION_TOKEN') or None,
                    protocol='HTTPS', endpoint='sts.cn-beijing.aliyuncs.com', region_id='cn-beijing',
                    connect_timeout=6000, read_timeout=10000)
    return Client(config).get_caller_identity().body


def host_client():
    directory = os.getenv('CREDENTIALS_DIRECTORY')
    cdn.require(directory and not os.getenv('GITHUB_ACTIONS'), 'Host upload requires a systemd credential')
    settings = host_settings(Path(directory) / 'oss.env')
    try:
        identity = caller_identity(settings)
    except Exception:
        raise RuntimeError('Unable to confirm staging RAM identity') from None
    # An application prefix limits this uploader, not the privileges of a shared key.
    name = re.escape(HOST_IDENTITY)
    allowed = {'RAMUser': f'user/{name}', 'AssumedRoleUser': f'role/{name}/[^/]+'}
    kind = identity.identity_type
    cdn.require(kind in allowed and re.fullmatch(r'acs:ram::[0-9]+:' + allowed[kind], identity.arn or ''),
                'A dedicated staging RAM identity is required')
    import alibabacloud_oss_v2 as oss
    provider = oss.credentials.StaticCredentialsProvider(
        settings['OSS_ACCESS_KEY_ID'], settings['OSS_ACCESS_KEY_SECRET'],
        settings.get('OSS_SESSION_TOKEN') or None)
    return oss_client(provider)


def put(client, key, data, mime):
    cdn.require(re.fullmatch(re.escape(cdn.PREFIX) + r'[a-f0-9]{64}/(?:assets/[A-Za-z0-9_-]+\.[a-z0-9]+|goldbach-icon\.svg)', key)
                and not key.split('/')[-1].startswith('admin-')
                and cdn.MIME.get(Path(key).suffix) == mime, 'Invalid staging object')
    import alibabacloud_oss_v2 as oss
    try:
        client.put_object(oss.PutObjectRequest(bucket=BUCKET, key=key, body=data, content_type=mime,
                                              forbid_overwrite=True, cache_control=CACHE))
    except (oss.exceptions.OperationError, oss.exceptions.ServiceError) as exc:
        cause = exc.unwrap() if isinstance(exc, oss.exceptions.OperationError) else exc
        code = getattr(cause, 'code', None)
        status = getattr(cause, 'status_code', None)
        if (status, code) == (409, 'FileAlreadyExists'):
            return  # The mandatory public read-back checks any existing bytes.
        raise RuntimeError(f'Upload failed for {key}: HTTP {status} ({code})') from None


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
            put(client, cdn.prefix(spec) + name, body, cdn.MIME[Path(name).suffix])
        # First use one actual asset, then upload the remaining immutable objects.
        first, *others = spec['names']
        upload(first)
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(upload, others))
    cdn.check_files(record)
    print('All public objects passed SHA-256, MIME and staging CORS checks.', flush=True)


def publish_from_host(dist, record):
    # This is invoked by the installed release controller, never by downloaded code.
    try:
        publish(dist, record, True, client_factory=host_client)
    except Exception as error:
        # Raw SDK errors may contain sensitive request details.
        safe = ('Waiting for staging OSS credentials', 'A dedicated staging RAM identity is required',
                'Unable to confirm staging RAM identity', 'Unexpected staging OSS target',
                'Invalid staging OSS configuration', 'Host upload requires a systemd credential')
        reason = str(error) if str(error) in safe else 'Staging OSS upload or CDN verification failed'
        raise RuntimeError(reason) from None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--upload', action='store_true')
    modes.add_argument('--verify', action='store_true')
    parser.add_argument('--receipt', action='store_true', help='Record the verified digest on a release workstation')
    args = parser.parse_args()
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
    except (ValueError, RuntimeError, OSError) as error:
        sys.exit(str(error))
    except Exception as error:
        sys.exit(f'Staging publication stopped ({type(error).__name__})')
