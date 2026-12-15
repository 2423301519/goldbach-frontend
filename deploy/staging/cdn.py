"""Generate the public asset list in CI and verify it on the staging origin."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import posixpath
import re
import sys
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST = 'https://static.goldbach.tech'
ORIGIN = 'https://staging.goldbach.tech'
PREFIX = 'assets/site/staging/'
MIME = {'.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff',
        '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml',
        '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg'}
STATIC = re.compile(r'assets/[A-Za-z0-9_-]+\.(?:js|css|woff2?|ttf|png|svg|jpg|webp)')
BASE = re.compile(re.escape(HOST + '/' + PREFIX) + '[a-f0-9]{64}/')
RECIPE = 'cdn-input.json'
RECEIPT = Path(__file__).with_name('published.sha256')


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def public_names(dist, manifest):
    # With Vite 8 lazy CSS may have its own key outside dynamicImports.
    queue = ['index.html', 'src/css/math.css']
    seen, names = set(), set()
    while queue:
        key = queue.pop()
        if key in seen:
            continue
        seen.add(key)
        info = manifest[key]
        names.add(info['file'])
        names.update(info.get('css', ()))
        names.update(info.get('assets', ()))
        queue.extend(info.get('imports', ()))
        queue.extend(info.get('dynamicImports', ()))
    require('admin/index.html' not in seen, 'Admin dependency in public entry')
    require(all(STATIC.fullmatch(n) for n in names), 'Unexpected asset name')
    for path in sorted(n for n in names if n.endswith('.css')):
        css = (dist / path).read_text()
        for url in re.findall(r"""url\(\s*["']?([^"')\s]+)["']?\s*\)""", css):
            if url.startswith(('#', 'data:')):
                continue
            require(url.startswith(('./', '../')), 'Build with --base=./')
            names.add(posixpath.normpath(posixpath.join('assets', url)))
    return sorted(names)


def normalize(dist):
    """Keep the HTML usable on nested routes, including before CDN promotion."""
    manifest = json.loads((dist / '.vite/manifest.json').read_text())
    names = public_names(dist, manifest)
    for entry, prefix in [('index.html', './'), ('admin/index.html', '../')]:
        p = dist / entry
        html = re.sub(r'(\b(?:src|href)=")' + re.escape(prefix), r'\1/', p.read_text())
        require('"/' + manifest[entry]['file'] + '"' in html, f'Unexpected {entry}')
        p.write_text(html)
    # Staging already serves /favicon.ico via web, outside the static release inventory.
    (dist / 'favicon.ico').unlink(missing_ok=True)
    (dist / RECIPE).write_text(json.dumps(names) + '\n')
    (dist / '.vite/manifest.json').unlink()
    (dist / '.vite').rmdir()


def plan(files, names):
    require(isinstance(names, list) and names and names == sorted(set(names)), 'Invalid CDN inventory')
    for n in names:
        require(n in files and (n == 'goldbach-icon.svg' or STATIC.fullmatch(n))
                and not n.startswith('assets/admin-'), 'Disallowed staging object')
    require(all(n in names for n in files if n.startswith('assets/') and not n.startswith('assets/admin-')),
            'Unclassified Vite assets')
    public = {n: files[n] for n in names}
    key = hashlib.sha256(json.dumps(public, separators=(',', ':'), sort_keys=True).encode()).hexdigest()
    return {'bundle': key, 'names': names}


def prefix(spec):
    require(re.fullmatch(r'[0-9a-f]{64}', spec['bundle']), 'Invalid CDN bundle')
    return PREFIX + spec['bundle'] + '/'


def base(spec):
    return HOST + '/' + prefix(spec)


def rewrite(html, spec):
    allowed = set(spec['names'])
    def replace(m):
        require(m[2] in allowed, 'Unpublished entry dependency')
        return m[1] + base(spec) + m[2] + '"'
    result, count = re.subn(r'(\b(?:src|href)=")/(assets/[^"]+)"', replace, html)
    require(count >= 2, 'Missing JS or CSS entry point')
    return result


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError('Unexpected CDN redirect')


def urlopen(req, timeout):
    return build_opener(NoRedirect).open(req, timeout=timeout)


def fetch(url):
    root, _, name = url.partition('/' + PREFIX)
    folder, _, name = name.partition('/')
    require(root == HOST and re.fullmatch('[a-f0-9]{64}', folder) and
            (name == 'goldbach-icon.svg' or STATIC.fullmatch(name)), 'Unexpected CDN destination')
    req = Request(url, headers={'Accept-Encoding': 'identity', 'Origin': ORIGIN})
    with urlopen(req, timeout=15) as response:
        require(response.status == 200 and response.url == url, 'Unexpected CDN response')
        mime = response.headers.get_content_type()
        require(mime == MIME[Path(name).suffix], f'CDN type mismatch on {name}')
        require(response.headers.get_all('Access-Control-Allow-Origin') in ([ORIGIN], ['*']),
                f'CDN CORS mismatch on {name}')
        return mime, response.read(32 * 1024 * 1024 + 1)


def check_files(record):
    spec = record['cdn']
    require(spec == plan(record['files'], spec['names']), 'Unexpected CDN plan')
    def check(name):
        _, data = fetch(base(spec) + name)
        require(hashlib.sha256(data).hexdigest() == record['files'][name], f'CDN mismatch on {name}')
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(check, spec['names']))


if __name__ == '__main__':
    normalize(Path(sys.argv[1]))
