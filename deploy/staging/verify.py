"""Check the public staging ingress, including the two independent revision IDs."""
import json
import os
import re
import sys
import time
from urllib.error import URLError
from urllib.request import Request, urlopen

import cdn

SITE = 'https://staging.goldbach.tech'


def get(path):
    url = SITE + path
    with urlopen(Request(url, headers={'Cache-Control': 'no-cache', 'User-Agent': 'Goldbach-Frontend-Health/1'}), timeout=15) as r:
        if r.status != 200 or r.url != url:
            raise ValueError(f'Unexpected response on {path}')
        return r.headers.get_content_type(), r.read(4 * 1024 * 1024)


def data(path):
    mime, body = get(path)
    if mime != 'application/json':
        raise ValueError(f'Expected JSON on {path}')
    return json.loads(body)


def backend():
    status = data('/health')
    if status.get('environment') != 'staging' or status.get('status') != 'ok' or status.get('maintenance'):
        raise ValueError('Staging backend is unavailable')
    if not isinstance(data('/api/frontend/problems?lang=zh').get('items'), list):
        raise ValueError('Missing staging frontend API')
    return status['site_revision']


def check(sha):
    receipt = data('/__staging/frontend.json')
    if (receipt.get('environment'), receipt.get('branch'), receipt.get('frontend_revision')) != ('staging', 'dev', sha):
        raise ValueError(f"Waiting for {sha[:10]}, current {receipt.get('frontend_revision','')[:10]}")
    web = backend()
    public = receipt.get('cdn_base', '/')
    if public != '/' and not cdn.BASE.fullmatch(public):
        raise ValueError('Unexpected CDN base')
    if os.getenv('EXPECTED_ASSET_BASE') and os.environ['EXPECTED_ASSET_BASE'] != public:
        raise ValueError('Staging asset base does not match the published manifest')
    assets = set()
    for route, name in [('/', 'site'), ('/problems/', 'site'), ('/?view=ratings&lang=zh', 'site'),
                        ('/admin/', 'admin')]:
        mime, body = get(route)
        html = body.decode()
        if mime != 'text/html' or f'name="frontend-revision" content="{sha}"' not in html:
            raise ValueError(f'Wrong frontend HTML on {route}')
        root = public if name == 'site' else '/'
        refs = re.findall(r'(?:href|src)="([^"]*/assets/[\w-]+\.(?:js|css))"', html)
        if not all(ref.startswith(root + 'assets/') for ref in refs):
            raise ValueError(f'Wrong asset origin on {route}')
        if not all(any(ref.startswith(root + 'assets/' + name + '-') and ref.endswith(ext) for ref in refs)
                   for ext in ('.js', '.css')):
            raise ValueError(f'Missing {name} resources')
        assets.update(refs)
    for path in sorted(assets):
        mime, body = get(path) if path.startswith('/') else cdn.fetch(path)
        expected = {'application/javascript', 'text/javascript'} if path.endswith('.js') else {'text/css'}
        if mime not in expected or not body:
            raise ValueError(f'Invalid asset {path}')
    print(f'Staging OK, frontend {sha}, backend {web}, {len(assets)} entry assets, public base {public}', flush=True)


def wait_for(sha, seconds):
    deadline = time.monotonic() + seconds
    while True:
        try:
            check(sha)
            return
        except (URLError, ValueError, OSError, KeyError) as error:
            if time.monotonic() >= deadline:
                raise
            print(error, flush=True)
            time.sleep(10)


if __name__ == '__main__':
    wait_for(sys.argv[1], 780)
