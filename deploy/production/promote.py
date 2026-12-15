"""One current entry, a previous pointer and an operator hold. No Web slot changes."""
import base64
import json
import os
from pathlib import Path
import re
import tempfile

import assets
import entry
from assets import require

ROOT = Path('/entry')
TARGET = r'(releases/[a-f0-9]{40}-[0-9]+-[0-9]+)(?:-[a-f0-9]{64})?'


def resolve(run, api):
    artifacts = api(f"/actions/runs/{int(run['id'])}/artifacts?per_page=100")['artifacts']
    matches = {}
    plans = []
    for item in artifacts:
        source = item.get('workflow_run') or {}
        if item['expired'] or source.get('id') != run['id'] or source.get('head_sha') != run['head_sha']:
            continue
        if match := re.fullmatch(r'entry-([a-f0-9]{40})-([a-f0-9]{64})', item['name']):
            matches[int(item['id'])] = match.groups()
        if match := re.fullmatch(r'production-0-([a-f0-9]{64})', item['name']):
            plans.append(match[1])
    if not matches or not plans:
        print('Wait for main entry artifact and plan', flush=True)
        return None
    commit, expected = matches[max(matches)]
    item = api('/contents/entry.json?ref=' + commit)
    require(item['path'] == 'entry.json' and item['encoding'] == 'base64'
            and 0 < item['size'] <= 200000, 'Invalid entry metadata')
    raw = base64.b64decode(''.join(item['content'].splitlines()), validate=True)
    require(len(raw) == item['size'] and assets.digest(raw) == expected, 'Main entry digest mismatch')
    data = json.loads(raw)
    require(data['run_id'] == run['id'] and data['revision'] == run['head_sha']
            and plans == [data['record']['bundle']], 'Entry does not match CI')
    entry.template(data)
    return data


def pointer(name, target):
    dest = ROOT / name
    tmp = ROOT / ('.' + name)
    tmp.unlink(missing_ok=True)
    if target is None:
        dest.unlink(missing_ok=True)
        return
    require(re.fullmatch(TARGET, target), 'Invalid entry target')
    tmp.symlink_to(target)
    tmp.replace(dest)


def catalogue_pages(data, get):
    catalogues = {lang: get(assets.ORIGIN + '/api/frontend/problems?lang=' + lang)
                  for lang in ('zh', 'en')}
    slugs = {}
    for lang, catalogue in catalogues.items():
        rows = catalogue['items']
        slugs[lang] = {row['slug'] for row in rows}
        require(len(slugs[lang]) == len(rows), 'Duplicate catalogue entry')
    require(slugs['zh'] == slugs['en'], 'Catalogue changed between language reads')
    return dict(entry.pages(data, catalogues))


def page_digest(files):
    return assets.digest(json.dumps(files, sort_keys=True, ensure_ascii=False).encode())


def prepare(data, files, target):
    old_mask = os.umask(0o022)
    try:
        _prepare(data, files, target)
    finally:
        os.umask(old_mask)


def _prepare(data, files, target):
    releases = ROOT/'releases'
    releases.mkdir(parents=True, exist_ok=True)
    pref = ROOT / entry.prefs_path(data).lstrip('/')
    pref.parent.mkdir(parents=True, exist_ok=True)
    if not pref.exists():
        temp = pref.with_suffix('.tmp')
        temp.write_bytes(data['preferences'].encode())
        temp.chmod(0o644)
        temp.replace(pref)
    require(pref.read_bytes() == data['preferences'].encode(), 'Immutable preferences changed')
    if (ROOT/target).exists():
        require(all((ROOT/target/name).read_text() == text for name, text in files.items()),
                'Existing entry differs')
        return
    with tempfile.TemporaryDirectory(dir=releases) as stage:
        folder = Path(stage)
        # Store only the previously verified entry, never reload a branch or
        # another run during a catalogue-only update.
        manifest = folder / '.entry.json'
        manifest.write_text(json.dumps(data, ensure_ascii=False))
        manifest.chmod(0o600)
        (folder/'.catalogue.sha256').write_text(page_digest(files))
        for name, body in files.items():
            path = folder/name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body)
            path.chmod(0o644)
        folder.chmod(0o755)
        folder.rename(ROOT/target)


def catalogue_changes(folder, files):
    """Public paths that must serve new bytes or disappear after activation."""
    changes = {}
    for name, html in files.items():
        path = folder/name
        if path.is_file() and path.read_bytes() == html.encode():
            continue
        lang, leaf = name.split('/', 1)
        route = leaf.removesuffix('index.html').removesuffix('.html')
        changes[f'/{route}?lang={lang}'] = html.encode()
    for path in folder.glob('*/problems/*/index.html'):
        name = path.relative_to(folder).as_posix()
        if name not in files:
            match = re.fullmatch(r'(zh|en)/problems/([a-z0-9-]{1,100})/index\.html', name)
            require(match, 'Invalid previous catalogue path')
            changes[f'/problems/{match[2]}/?lang={match[1]}'] = None
    return changes


def activate(data, previous, target, changes=None):
    require(not (ROOT/'hold').exists(), 'Entry on hold')
    live = os.readlink(ROOT/'current') if (ROOT/'current').is_symlink() else None
    require(live == previous, 'Current entry changed')
    pointer('previous', previous)
    pointer('current', target)
    print(f'Activated {target}, previous {previous or "legacy"}', flush=True)
    try:
        entry.wait(data, 35, changes)
    except Exception:
        if os.readlink(ROOT/'current') == target:
            pointer('current', previous)
        print('Public verification failed, restored previous entry', flush=True)
        raise


def refresh_catalogue(get):
    """Refresh public HTML only. No new JS, CDN writes or GitHub releases."""
    if (ROOT/'hold').exists() or not (ROOT/'current').is_symlink():
        return
    previous = os.readlink(ROOT/'current')
    match = re.fullmatch(TARGET, previous)
    require(match, 'Invalid current entry')
    folder = ROOT/previous
    manifest = folder/'.entry.json'
    if not manifest.is_file():  # Entries installed before catalogue sync.
        return
    data = json.loads(manifest.read_text())
    require(match[1].startswith(f"releases/{data['revision']}-{data['run_id']}-"), 'Wrong active manifest')
    files = catalogue_pages(data, get)
    digest = page_digest(files)
    if digest == (folder/'.catalogue.sha256').read_text():
        return
    health = get(assets.ORIGIN + '/health')
    require(health['status'] == 'ok' and not health['maintenance']
            and health['mode'] == 'three-db-readwrite', 'Web not ready for catalogue sync')
    target = match[1] + '-' + digest
    require(target != previous, 'Active entry differs from its digest')
    prepare(data, files, target)
    activate(data, previous, target, catalogue_changes(folder, files))


def main_entry(run, api, get, confirm):
    require(run['event'] == 'push' and run['head_branch'] == 'main', 'Not a main push')
    target = f"releases/{run['head_sha']}-{int(run['id'])}-{int(run['run_attempt'])}"
    if (ROOT/'hold').exists():
        print('Entry on hold, serving legacy', flush=True)
        return
    previous = os.readlink(ROOT/'current') if (ROOT/'current').is_symlink() else None
    if previous == target or (previous and previous.startswith(target + '-')):
        print('Main entry already active', flush=True)
        return
    data = resolve(run, api)
    if not data:
        return
    health = get(assets.ORIGIN + '/health')
    require(health['status'] == 'ok' and not health['maintenance']
            and health['mode'] == 'three-db-readwrite', 'Web not ready for activation')
    assets.verify(data['record'], wait=60)
    files = catalogue_pages(data, get)
    prepare(data, files, target)
    # Revalidate after the network checks. A superseded build must never replace current.
    confirm()
    activate(data, previous, target)
    print(f"Main entry verified run={run['id']} sha={run['head_sha']}", flush=True)
