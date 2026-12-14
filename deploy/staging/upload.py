"""Offline by default. Run on a trusted staging publisher, never on the web server."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import sys

import cdn
import release

BUCKET = 'goldbach-web'
CACHE = 'public, max-age=31536000, immutable'


def staging_client():
    import alibabacloud_oss_v2 as oss
    cdn.require(os.getenv('GOLDBACH_OSS_BUCKET', BUCKET) == BUCKET, 'Unexpected bucket')
    cdn.require(os.getenv('GOLDBACH_CDN_BASE_URL', cdn.HOST).rstrip('/') == cdn.HOST, 'Unexpected CDN')
    if os.getenv('GITHUB_ACTIONS'):
        cdn.require(os.getenv('GITHUB_REPOSITORY') == release.REPO and os.getenv('GITHUB_REF') == 'refs/heads/dev'
                    and os.getenv('GITHUB_EVENT_NAME') == 'push' and os.getenv('OSS_SESSION_TOKEN'),
                    'CI requires a staging role session on dev')
    cfg = oss.config.load_default()
    cfg.region = 'cn-beijing'
    cfg.endpoint = 'https://oss-cn-beijing.aliyuncs.com'
    cfg.enabled_redirect = False
    cfg.credentials_provider = oss.credentials.EnvironmentVariableCredentialsProvider()
    cfg.connect_timeout, cfg.readwrite_timeout = 6, 25
    return oss.Client(cfg)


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
    cdn.require(not dist.is_symlink(), 'Invalid build directory')
    recipe = dist / cdn.RECIPE
    cdn.require(recipe.is_file() and not recipe.is_symlink(), 'Missing normalized staging asset list')
    names = json.loads(recipe.read_text())
    files = release.inventory(dist, allow_recipe=True)
    return dict(files=files, cdn=cdn.plan(files, names))


def publish(dist, record, write):
    spec = record['cdn']
    cdn.require(spec == cdn.plan(record['files'], spec['names']), 'Invalid inventory')
    print(f"{len(spec['names'])} public assets under {cdn.base(spec)}", flush=True)
    if write:
        client = staging_client()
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
