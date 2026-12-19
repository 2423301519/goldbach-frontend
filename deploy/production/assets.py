"""Production asset inventory and independent public CDN checks. No HTML deployment."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
import time
import zlib
from urllib.error import HTTPError, URLError
from urllib.request import Request

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'staging'))
import cdn
from cdn import require

PREFIX = 'assets/site/prod/'
ORIGIN = 'https://www.goldbach.tech'
CACHE = 'public, max-age=31536000, immutable'
LIMIT = 32 * 1024 * 1024


def production_key(bundle, name):
    require(re.fullmatch('[a-f0-9]{64}', bundle)
            and (name == 'goldbach-icon.svg' or cdn.STATIC.fullmatch(name))
            and not name.startswith('assets/admin-'), 'Invalid production asset')
    return PREFIX + bundle + '/' + name


def plan(files, spec):
    names = spec['names']
    require(0 < len(names) <= 512 and cdn.plan(files, names) == spec, 'CDN inventory mismatch')
    for name in names:
        production_key(spec['bundle'], name)
        require(re.fullmatch('[a-f0-9]{64}', files[name]), 'Invalid asset digest')
    # An immutable URL fixes both the bytes and their serving headers.
    types = {Path(name).suffix: cdn.MIME[Path(name).suffix] for name in names}
    policy = dict(source=spec['bundle'], content_types=types, cache_control=CACHE)
    bundle = digest(json.dumps(policy, separators=(',', ':'), sort_keys=True).encode())
    return dict(bundle=bundle, source_bundle=spec['bundle'],
                files={name: files[name] for name in names})


def validate(record):
    files = record['files']
    require(record == plan(files, dict(bundle=record['source_bundle'], names=sorted(files))),
            'Invalid release plan')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def metadata_request(url, agent):
    headers = {'User-Agent': agent, 'Cache-Control': 'no-cache'}
    if url.startswith(ORIGIN + '/'):
        # Public site GETs require gzip negotiation. CDN digests use identity.
        headers['Accept-Encoding'] = 'gzip'
    return Request(url, headers=headers)


def read_metadata(response):
    limit = 2_000_000
    body = response.read(limit + 1)
    require(0 < len(body) <= limit, 'Unexpected metadata size')
    encoding = response.headers.get('Content-Encoding', 'identity').strip().lower()
    require(encoding in ('identity', 'gzip'), 'Unsupported metadata encoding')
    if encoding == 'gzip':
        try:
            with gzip.GzipFile(fileobj=io.BytesIO(body), mode='rb') as stream:
                body = stream.read(limit + 1)
        except (EOFError, gzip.BadGzipFile, zlib.error) as exc:
            raise ValueError('Invalid gzip metadata') from exc
        require(0 < len(body) <= limit, 'Unexpected decoded metadata size')
    return body


def read_one(record, name):
    url = cdn.HOST + '/' + production_key(record['bundle'], name)
    req = Request(url, headers={'Origin': ORIGIN, 'Accept-Encoding': 'identity'})
    with cdn.urlopen(req, timeout=18) as response:
        require(response.status == 200 and response.url == url, 'Invalid CDN response')
        headers = response.headers
        mime = headers.get_content_type()
        require(mime == cdn.MIME[Path(name).suffix], 'Bad MIME: ' + name)
        cors = headers.get_all('Access-Control-Allow-Origin')
        require(cors in ([ORIGIN], ['*']), 'Bad CORS: ' + name)
        cache = headers.get('Cache-Control', '')
        rules = {v.strip().lower() for v in cache.split(',')}
        require({'public', 'immutable', 'max-age=31536000'} <= rules
                and not rules.intersection({'private', 'no-store', 'no-cache'}), 'Bad cache: ' + name)
        data = response.read(LIMIT + 1)
    require(0 < len(data) <= LIMIT and digest(data) == record['files'][name], 'Bad bytes: ' + name)
    return dict(url=url, bytes=len(data), status=200, sha256=digest(data),
                content_type=mime, origin=cors[0], cache_control=cache)


def verify(record, wait=0):
    validate(record)
    deadline = time.monotonic() + wait
    def read(name):
        while True:
            try:
                return read_one(record, name)
            except HTTPError as exc:
                if exc.code not in (403, 404, 429, 500, 502, 503, 504) or time.monotonic() >= deadline:
                    raise
            except (URLError, TimeoutError, ConnectionError):
                if time.monotonic() >= deadline:
                    raise
            time.sleep(12)
    names = sorted(record['files'])
    # Probe a single key before fan-out while the independent uploader catches up.
    rows = [read(names[0])]
    with ThreadPoolExecutor(max_workers=5) as pool:
        rows.extend(pool.map(read, names[1:]))
    print(f"CDN OK: {len(rows)} objects, {sum(r['bytes'] for r in rows)} bytes, "
          f"{cdn.HOST}/{PREFIX}{record['bundle']}/", flush=True)
    return dict(bundle=record['bundle'], origin=ORIGIN, objects=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['plan', 'verify'])
    parser.add_argument('path', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--wait', type=int, default=0)
    args = parser.parse_args()
    if args.action == 'plan':
        from upload import build_record
        build = build_record(args.path)
        data = plan(build['files'], build['cdn'])
        print(f"Production candidate: {data['bundle']}, {len(data['files'])} objects")
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
                print('bundle=' + data['bundle'], file=out)
                print('source_bundle=' + data['source_bundle'], file=out)
    else:
        data = verify(json.loads(args.path.read_text()), args.wait)
    args.output.write_text(json.dumps(data, sort_keys=True, indent=2) + '\n')


if __name__ == '__main__':
    main()
