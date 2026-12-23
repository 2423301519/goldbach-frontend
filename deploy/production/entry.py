"""Build the public main entry from the checked dist. The CDN never serves HTML."""
import html
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError

import assets
from assets import cdn, digest, require

SHA = r'[0-9a-f]{40}'
URL = assets.ORIGIN
PAGES = {
    '/': ('数千Agent合作攀登证明强哥德巴赫猜想', 'Goldbach’s Conjecture'),
    '/community/': ('创意工坊 · 哥德巴赫研究台', 'Creative Workshop · Goldbach'),
    '/ratings/': ('题目评价看板 · 哥德巴赫研究台', 'Task Ratings Board · Goldbach'),
    '/problems/': ('研究问题 · 开放猜想平台', 'Research problems · Open Conjecture Platform'),
    '/versions': ('题库与证明版本', 'Catalogue and proof versions'),
    '/research-changes': ('研究路线变更记录', 'Research change history'),
}


def prefs_path(data):
    return '/_frontend/' + digest(data['preferences'].encode()) + '/preferences.js'


def make(dist, sha, run):
    from upload import build_record
    build = build_record(dist)
    record = assets.plan(build['files'], build['cdn'])
    data = dict(revision=sha, run_id=int(run), record=record, index=(dist/'index.html').read_text(),
                preferences=(dist/'preferences.js').read_text())
    template(data)
    return data


def template(data):
    require(re.fullmatch(SHA, data['revision']) and type(data['run_id']) is int and data['run_id'] > 0,
            'Invalid entry identity')
    record = data['record']
    assets.validate(record)
    require(0 < len(data['preferences'].encode()) <= 32768, 'Invalid preferences')
    page = data['index']
    require(0 < len(page.encode()) <= 65536 and page.count('</head>') == 1
            and 'id="root"' in page and page.count('src="/preferences.js"') == 1
            and not any(x in page for x in ('__staging', 'noindex', 'frontend-revision', 'staging.goldbach.tech',
                                             'assets/site/staging/', '/admin/')), 'Invalid frontend HTML')
    refs = re.findall(r'(?:src|href)="([^"]+)"', page)
    base = cdn.HOST + '/' + assets.PREFIX + record['bundle'] + '/'
    for ref in refs:
        if ref in ('/preferences.js', '/goldbach-icon.svg'):
            continue
        require(ref.startswith('/assets/') and ref[1:] in record['files'], 'Unpublished entry dependency')
        page = page.replace('"' + ref + '"', '"' + base + ref[1:] + '"')
    for ext in ('.js', '.css'):
        require(any(r.startswith('/assets/site-') and r.endswith(ext) for r in refs), 'Missing main entry')
    markers = (f'<meta name="frontend-revision" content="{data["revision"]}">\n'
               f'    <meta name="frontend-bundle" content="{record["bundle"]}">\n')
    page = page.replace('src="/preferences.js"', 'src="' + prefs_path(data) + '"')
    return page.replace('</head>', markers + '  </head>')


def render(page, lang, title, description):
    require(lang in ('zh', 'en'), 'Unexpected language')
    title = html.escape(title, quote=True)
    description = html.escape(description or html.unescape(title), quote=True)
    def change(pattern, value, source):
        result, count = re.subn(pattern, lambda m: m[1] + value + m[2], source)
        require(count == 1, 'Unexpected page metadata')
        return result
    page = change(r'(<html lang=")[^"]*(")', 'zh-CN' if lang == 'zh' else 'en', page)
    page = change(r'(<title>)[^<]*(</title>)', title, page)
    page = change(r'(<meta property="og:title" content=")[^"]*(")', title, page)
    return change(r'(<meta name="description" content=")[^"]*(")', description, page)


def pages(data, catalogues):
    page = template(data)
    for i, lang in enumerate(('zh', 'en')):
        items = catalogues[lang]['items']
        require(0 < len(items) <= 500, 'Invalid public catalogue')
        labels = {p: (titles[i], '') for p, titles in PAGES.items()}
        for row in items:
            slug = row['slug']
            require(re.fullmatch('[a-z0-9-]{1,100}', slug), 'Unexpected desk name')
            if slug == 'goldbach':
                labels['/'] = (PAGES['/'][i], row.get('question', ''))
            else:
                labels[f'/problems/{slug}/'] = (row['title'], row.get('question', ''))
        for path, (title, desc) in labels.items():
            leaf = path + ('index.html' if path.endswith('/') else '.html')
            yield lang + leaf, render(page, lang, title, desc)


def read(path, mime):
    url = URL + path
    req = assets.metadata_request(url, 'Goldbach-Entry-Check/1')
    with cdn.urlopen(req, timeout=12) as res:
        require(res.status == 200 and res.url == url and res.headers.get_content_type() == mime,
                'Unexpected response on ' + path)
        body = assets.read_metadata(res)
        if mime == 'text/html':
            require('no-store' in res.headers.get('Cache-Control', ''), 'Cacheable entry')
    return body


def check_catalogue(changes):
    for path, expected in changes.items():
        if expected is not None:
            require(read(path, 'text/html') == expected, 'Wrong catalogue content on ' + path)
            continue
        try:
            read(path, 'text/html')
        except HTTPError as error:
            if error.code not in (404, 410):
                raise
        else:
            raise ValueError('Removed catalogue entry still public on ' + path)


def check(data, changes=None):
    revision = data['revision']
    bundle = data['record']['bundle']
    base = cdn.HOST + '/' + assets.PREFIX + bundle + '/'
    state = json.loads(read('/health', 'application/json'))
    require(state['status'] == 'ok' and state['mode'] == 'three-db-readwrite'
            and state['maintenance'] is False, 'Web is not serving public pages')
    catalogue = json.loads(read('/api/frontend/problems?lang=zh', 'application/json'))
    slugs = [r['slug'] for r in catalogue['items'] if r['slug'] != 'goldbach'
             and re.fullmatch('[a-z0-9-]{1,100}', r['slug'])]
    desk = 'twin-primes' if 'twin-primes' in slugs else next(iter(slugs), None)
    paths = list(PAGES) + ([f'/problems/{desk}/'] if desk else [])
    pending = dict(changes or {})
    for path in paths:
        url = path + '?lang=zh'
        body = read(url, 'text/html')
        if url in pending:
            require(body == pending.pop(url), 'Wrong catalogue content on ' + url)
        page = body.decode()
        require(f'name="frontend-revision" content="{revision}"' in page
                and f'name="frontend-bundle" content="{bundle}"' in page
                and prefs_path(data) in page and 'assets/site/staging/' not in page
                and 'noindex' not in page and 'id="root"' in page, 'Wrong entry on ' + path)
        for ext in ('.css', '.js'):
            require(any(base + name in page for name in data['record']['files']
                        if name.startswith('assets/site-') and name.endswith(ext)), 'Missing entry asset')
    check_catalogue(pending)
    require(read(prefs_path(data), 'text/javascript') == data['preferences'].encode(),
            'Preferences do not match the build')
    old = read('/?entry=legacy', 'text/html').decode()
    require(state['static_stylesheet_url'] in old and 'name="frontend-revision"' not in old,
            'Legacy entry unavailable')
    print(f'Live entry OK {revision} {bundle} ({len(paths)} pages, preferences, Web health and legacy)', flush=True)


def check_public_desks(data):
    """Catch legacy fallback even when a rerun has the same homepage revision."""
    catalogues = {lang: json.loads(read('/api/frontend/problems?lang=' + lang, 'application/json'))
                  for lang in ('zh', 'en')}
    slugs = {}
    for lang, catalogue in catalogues.items():
        slugs[lang] = {row['slug'] for row in catalogue['items']}
        require(len(slugs[lang]) == len(catalogue['items']), 'Duplicate catalogue entry')
    require(slugs['zh'] == slugs['en'], 'Catalogue changed between language reads')
    expected = {}
    for leaf, page in pages(data, catalogues):
        if match := re.fullmatch(r'(zh|en)/problems/([a-z0-9-]+)/index[.]html', leaf):
            expected[f'/problems/{match[2]}/?lang={match[1]}'] = page.encode()
    check_catalogue(expected)
    print(f'Checked {len(expected)} localized public desk entries', flush=True)


def wait(data, seconds, changes=None, *, full_catalogue=False):
    deadline = time.monotonic() + seconds
    while True:
        try:
            check(data, changes)
            if full_catalogue:
                check_public_desks(data)
            return
        except (URLError, OSError, ValueError, KeyError) as exc:
            if time.monotonic() >= deadline:
                raise
            print('Waiting for main entry:', type(exc).__name__, flush=True)
            time.sleep(12)


if __name__ == '__main__':
    if sys.argv[1] == 'build':
        entry = make(Path(sys.argv[2]), sys.argv[3], sys.argv[4])
        Path(sys.argv[5]).write_text(json.dumps(entry, ensure_ascii=False, sort_keys=True) + '\n')
    elif sys.argv[1] == 'verify':
        entry = json.loads(Path(sys.argv[2]).read_text())
        template(entry)
        require(entry['revision'] == sys.argv[3] and entry['run_id'] == int(sys.argv[4]), 'Wrong CI run')
        wait(entry, 840, full_catalogue=True)
    else:
        raise SystemExit('Expected build or verify')
