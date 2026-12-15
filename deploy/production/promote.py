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
    require(re.fullmatch(r'releases/[a-f0-9]{40}-[0-9]+-[0-9]+', target), 'Invalid entry target')
    tmp.symlink_to(target)
    tmp.replace(dest)


def prepare(data, catalogues, target):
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
    files = dict(entry.pages(data, catalogues))
    if (ROOT/target).exists():
        require(all((ROOT/target/name).read_text() == text for name, text in files.items()),
                'Existing entry differs')
        return
    with tempfile.TemporaryDirectory(dir=releases) as stage:
        folder = Path(stage)
        for name, body in files.items():
            path = folder/name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body)
            path.chmod(0o644)
        folder.chmod(0o755)
        folder.rename(ROOT/target)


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
    catalogues = {lang: get(assets.ORIGIN + '/api/frontend/problems?lang=' + lang)
                  for lang in ('zh', 'en')}
    old_mask = os.umask(0o022)
    try:
        prepare(data, catalogues, target)
    finally:
        os.umask(old_mask)
    # Revalidate after the network checks. A superseded build must never replace current.
    confirm()
    require(not (ROOT/'hold').exists(), 'Entry on hold')
    pointer('previous', previous)
    pointer('current', target)
    print(f'Activated {target}, previous {previous or "legacy"}', flush=True)
    try:
        entry.wait(data, 35)
    except Exception:
        pointer('current', previous)
        print('Public verification failed, restored previous entry', flush=True)
        raise
    print(f"Main entry verified run={run['id']} sha={run['head_sha']}", flush=True)
