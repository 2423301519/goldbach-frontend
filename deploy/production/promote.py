"""One current entry, a previous pointer and an operator hold. No Web slot changes."""
import base64
import json
import os
from pathlib import Path
import re
import tempfile
import time

import assets
import entry
from assets import require

ROOT = Path('/entry')
TARGET = r'releases/[a-f0-9]{40}-[0-9]+-[0-9]+'
CATALOGUE_RETRY_SECONDS = 30 * 60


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
    tmp = dest.with_name('.' + dest.name)
    tmp.unlink(missing_ok=True)
    if target is None:
        dest.unlink(missing_ok=True)
        return
    if name in ('current', 'previous'):
        require(re.fullmatch(TARGET, target), 'Invalid entry target')
    else:
        # A release points to an immutable sibling with the same build ID.
        require(re.fullmatch(TARGET, name) and
                re.fullmatch(re.escape(dest.name) + r'-[a-f0-9]{64}', target), 'Invalid catalogue target')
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


def failure_marker(target):
    return ROOT/'releases'/('.failed-' + target)


def activate(data, link, previous, target, changes=None):
    require(not (ROOT/'hold').exists(), 'Entry on hold')
    live = os.readlink(ROOT/link) if (ROOT/link).is_symlink() else None
    require(live == previous, 'Current entry changed')
    if link == 'current' and previous is not None:
        require(re.fullmatch(TARGET, previous), 'Invalid current entry')
    if link != 'current':
        require(os.readlink(ROOT/'current') == link, 'Active release changed')
    pointer(link, target)
    print(f'Activated {target}, previous {previous or "legacy"}', flush=True)
    try:
        entry.wait(data, 35, changes)
        if link == 'current':
            require(os.readlink(ROOT/link) == target, 'Active release changed')
            pointer('previous', previous)
    except Exception:
        if (ROOT/link).is_symlink() and os.readlink(ROOT/link) == target:
            pointer(link, previous)
            if link != 'current':
                failure_marker(target).touch()
            print('Public verification failed, restored previous entry', flush=True)
        raise


def refresh_catalogue(get):
    """Only switch the live release's HTML. Leave both code pointers intact."""
    if (ROOT/'hold').exists() or not (ROOT/'current').is_symlink():
        return
    release = os.readlink(ROOT/'current')
    require(re.fullmatch(TARGET, release), 'Invalid current entry')
    link = ROOT/release
    if not link.is_symlink():  # Older publishers installed plain directories.
        return
    previous = os.readlink(link)
    require(re.fullmatch(re.escape(link.name) + r'-[a-f0-9]{64}', previous), 'Invalid active catalogue')
    folder = link.parent/previous
    data = json.loads((folder/'.entry.json').read_text())
    require(release.startswith(f"releases/{data['revision']}-{data['run_id']}-"), 'Wrong active manifest')
    files = catalogue_pages(data, get)
    target = link.name + '-' + page_digest(files)
    if target == previous:
        return
    # Persist across timer invocations. A different build or catalogue may try immediately.
    failed = failure_marker(target)
    if failed.is_file() and time.time() - failed.stat().st_mtime < CATALOGUE_RETRY_SECONDS:
        print('Catalogue verification cooling down', flush=True)
        return
    health = get(assets.ORIGIN + '/health')
    require(health['status'] == 'ok' and not health['maintenance']
            and health['mode'] == 'three-db-readwrite', 'Web not ready for catalogue sync')
    prepare(data, files, 'releases/' + target)
    changes = catalogue_changes(folder, files)
    activate(data, release, previous, target, changes)
    failed.unlink(missing_ok=True)


def main_entry(run, api, get, confirm):
    require(run['event'] == 'push' and run['head_branch'] == 'main', 'Not a main push')
    target = f"releases/{run['head_sha']}-{int(run['id'])}-{int(run['run_attempt'])}"
    if (ROOT/'hold').exists():
        print('Entry on hold, serving legacy', flush=True)
        return
    previous = os.readlink(ROOT/'current') if (ROOT/'current').is_symlink() else None
    if previous == target:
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
    # Keep current and previous compatible with publishers that only accept
    # releases/<sha>-<run>-<attempt>. Only the inner link contains a digest.
    catalogue = target + '-' + page_digest(files)
    prepare(data, files, catalogue)
    # Revalidate after the network checks. A superseded build must never replace current.
    confirm()
    release = ROOT/target
    # A failed first activation may leave an unpublished link. A retry of
    # the same run can see newer pages, but must never retarget a live build.
    require(not (ROOT/'hold').exists(), 'Entry on hold')
    if not release.is_symlink() or os.readlink(release) != Path(catalogue).name:
        require(release.is_symlink() or not release.exists(), 'Existing release differs')
        for name in ('current', 'previous'):
            ref = ROOT/name
            require(not ref.is_symlink() or os.readlink(ref) != target, 'Release already in use')
        pointer(target, Path(catalogue).name)
    activate(data, 'current', previous, target)
    print(f"Main entry verified run={run['id']} sha={run['head_sha']}", flush=True)
