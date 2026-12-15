"""Publish a static tree in CI. On staging only read data, never execute branch code."""
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time

import cdn
import upload
import verify

REPO = 'Goldbach-Proofs/goldbach-frontend'
API = f'https://api.github.com/repos/{REPO}'
BASE = Path('/var/lib/goldbach-frontend')
SHA = re.compile('[0-9a-f]{40}')
ASSET = re.compile(r'assets/[A-Za-z0-9_-]+\.(?:js|css|woff2?|ttf|png|svg|jpg|webp)')
ROOT = set('''index.html admin/index.html agent-icons.svg goldbach-icon.png goldbach-icon.svg
participation-github-star.jpg preferences.js sponsor-settings.css sponsor-upload.js
stage-results.html stage-results.png theme.js wechat.svg'''.split())
MAX_BYTES = 32 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inventory(dist, *, allow_recipe=False):
    files = {}
    total = 0
    for f in sorted(dist.rglob('*')):
        name = f.relative_to(dist).as_posix()
        require(not f.is_symlink(), f'Unexpected symlink {name}')
        if f.is_dir():
            continue
        if allow_recipe and name == cdn.RECIPE and f.is_file():
            continue
        require(f.is_file() and (name in ROOT or ASSET.fullmatch(name)), f'Unexpected file {name}')
        total += f.stat().st_size
        require(total <= MAX_BYTES and len(files) < 512, 'Oversized distribution')
        files[name] = digest(f)
    require(ROOT <= files.keys(), 'Incomplete public directory or missing entry')
    for entry, kind in [('index.html', 'site'), ('admin/index.html', 'admin')]:
        html = (dist / entry).read_text()
        refs = re.findall(r'(?:href|src)="([^"]+)"', html)
        require(all(ref.startswith('/') and ref[1:] in files for ref in refs), f'Invalid URL in {entry}')
        for ext in ('.js', '.css'):
            require(any(ref.startswith('/assets/' + kind + '-') and ref.endswith(ext)
                        for ref in refs), f'Missing {kind} {ext}')
    return files


def manifest(sha, run):
    require(SHA.fullmatch(sha) and run.isdigit(), 'Invalid release identity')
    dist = Path('dist')
    (dist / 'release.json').unlink(missing_ok=True)
    recipe = dist / cdn.RECIPE
    require(recipe.is_file() and not recipe.is_symlink(), 'Missing CDN inventory')
    names = json.loads(recipe.read_text())
    recipe.unlink()
    data = dict(branch='dev', frontend_revision=sha, run_id=int(run), files=inventory(dist))
    spec = data['cdn'] = cdn.plan(data['files'], names)
    uploaded = os.getenv('STAGING_CDN_UPLOADED') == 'success'
    prepublished = cdn.RECEIPT.is_file() and cdn.RECEIPT.read_text().strip() == spec['bundle']
    if not (uploaded or prepublished):
        data['cdn_upload'] = 'staging'
        print('Staging host will publish the verified public assets')
    print(f'Staging CDN: {cdn.base(spec)}')
    if os.getenv('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
            print('asset_base=' + cdn.base(spec), file=out)
    (dist / 'release.json').write_text(json.dumps(data, sort_keys=True) + '\n')


def download(url, limit=200000, timeout=18):
    # Avoid using any SSH or GitHub credentials from the web release controller.
    return subprocess.check_output(['curl', '-q', '-fsS', '--connect-timeout', '8',
                                    '--max-time', str(timeout), '--max-filesize', str(limit), url])


def api(path):
    return json.loads(download(API + path, 2000000))


def current_dev():
    return api('/git/ref/heads/dev')['object']['sha']


def latest_release():
    stamp = int(time.time()) // 60
    url = f'https://raw.githubusercontent.com/{REPO}/staging-dist/release.json?minute={stamp}'
    try:
        body = download(url, timeout=10)
    except subprocess.CalledProcessError as error:
        # Reserve the shared anonymous API budget for verifying new deployments.
        if error.returncode not in (6, 7, 18, 28, 35, 52, 55, 56, 92):
            raise
        last = BASE / 'last-contents-request'
        if last.exists() and time.time() - last.stat().st_mtime < 180:
            print('GitHub Raw unavailable, waiting before retrying the Contents API')
            return None
        last.touch()
        print('Reading the public staging manifest via the GitHub Contents API')
        item = api('/contents/release.json?ref=staging-dist')
        require(item['type'] == 'file' and item['path'] == 'release.json'
                and item['encoding'] == 'base64' and 0 < item['size'] <= 200000, 'Bad manifest metadata')
        body = base64.b64decode(''.join(item['content'].splitlines()), validate=True)
        require(len(body) == item['size'], 'Truncated release manifest')
    return json.loads(body)


def unpack(archive, target, record):
    expected = record['files']
    require(0 < len(expected) <= 512, 'Bad file count')
    seen = set()
    total = 0
    with tarfile.open(archive, 'r:gz') as tar:
        for item in tar:
            if item.isdir():
                continue
            _, _, name = item.name.partition('/')
            require(item.isfile() and name not in seen and
                    (name == 'release.json' or name in ROOT or ASSET.fullmatch(name)), 'Invalid archive member')
            total += item.size
            require(total <= MAX_BYTES + 200000, 'Invalid archive size')
            seen.add(name)
            if name == 'release.json':
                require(json.loads(tar.extractfile(item).read()) == record, 'Stale release manifest')
                continue
            require(name in expected, f'Unlisted file {name}')
            dest = target / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open('xb') as out:
                shutil.copyfileobj(tar.extractfile(item), out)
    require('release.json' in seen and inventory(target) == expected, 'Missing or mismatched assets')


def switch(link, target):
    tmp = BASE / ('.next-' + link)
    tmp.unlink(missing_ok=True)
    tmp.symlink_to('releases/' + target)
    tmp.replace(BASE / link)


def revision(link):
    p = BASE / link
    return p.readlink().name if p.is_symlink() else None


def prepare(dist, sha, run, spec=None):
    """Add the staging-only indicator and retain immutable chunks for open tabs."""
    shared = BASE / 'shared/assets'
    shared.mkdir(parents=True, exist_ok=True)
    for asset in (dist / 'assets').iterdir():
        dest = shared / asset.name
        if dest.exists():
            require(digest(asset) == digest(dest), f'Asset collision {dest.name}')
        else:
            os.link(asset, dest)
    for entry in ('index.html', 'admin/index.html'):
        path = dist / entry
        html = path.read_text()
        if entry == 'index.html' and spec:
            html = cdn.rewrite(html, spec)
        marker = f'<meta name="frontend-revision" content="{sha}">'
        badge = ('<aside role="status" style="background:#ffd443;color:#241b00;text-align:center;'
                 'font:600 13px/2.4 system-ui;position:relative;z-index:10000">'
                 'STAGING 预发环境 · <a style="color:inherit" href="/__staging/frontend.json">'
                 f'前端 {sha[:7]}</a> · 后端</aside>')
        html = html.replace('</head>', marker + '</head>', 1)
        html = html.replace('<div id="root">', badge + '<div id="root">', 1)
        html = html.replace('</body>', '<script src="/__staging/version-bar.js" defer></script></body>', 1)
        require(marker in html and badge in html, 'Unexpected entry layout')
        path.write_text(html)
    receipt = dict(environment='staging', branch='dev', frontend_revision=sha,
                   run_id=run, deployed_at=int(time.time()))
    if spec:
        receipt.update(cdn_base=cdn.base(spec), cdn_objects=len(spec['names']))
    (dist / 'frontend.json').write_text(json.dumps(receipt) + '\n')
    dist.chmod(0o755)
    dest = BASE / 'releases' / sha
    dest.parent.mkdir(exist_ok=True)
    if dest.exists():
        require(inventory_with_receipt(dest) == inventory_with_receipt(dist), 'Existing revision differs')
    else:
        dist.rename(dest)


def inventory_with_receipt(path):
    return {f.relative_to(path): digest(f) for f in path.rglob('*') if f.is_file() and f.name != 'frontend.json'}


def activate(sha):
    old = revision('current')
    if old == sha:
        return
    verify.backend()
    require(current_dev() == sha, 'dev advanced during download')
    if old:
        switch('previous', old)
    switch('current', sha)
    try:
        verify.wait_for(sha, 35)
    except Exception:
        if old:
            switch('current', old)
        else:
            (BASE / 'current').unlink(missing_ok=True)
        raise


def clean():
    releases = BASE / 'releases'
    keep = {revision('current'), revision('previous')}
    candidates = sorted((p for p in releases.iterdir() if SHA.fullmatch(p.name) and p.is_dir()),
                        key=lambda p: p.stat().st_mtime, reverse=True)
    for folder in candidates[6:]:
        if folder.name not in keep:
            shutil.rmtree(folder)
    for f in (BASE / 'shared/assets').iterdir():
        if f.stat().st_nlink == 1 and f.stat().st_mtime < time.time() - 7 * 86400:
            f.unlink()


def publish_assets(dist, record):
    spec = record['cdn']
    require(spec == cdn.plan(record['files'], spec['names']), 'Invalid CDN manifest')
    mode = record.get('cdn_upload')
    require(mode in (None, 'staging'), 'Unknown upload target')
    if mode == 'staging':
        active = BASE / 'current' / 'frontend.json'
        live = json.loads(active.read_text()) if active.is_file() else {}
        if live.get('cdn_base') != cdn.base(spec):
            require(current_dev() == record['frontend_revision'], 'dev advanced before CDN upload')
            try:
                upload.publish_from_host(dist, record)
                return
            except upload.NoSession:
                # A trusted publisher may have delivered this exact artifact separately.
                # The same content and CORS checks must pass, with no origin fallback.
                print('No temporary OSS session, verifying prepublished assets', flush=True)
    print('Verifying existing CDN bundle', flush=True)
    cdn.check_files(record)


def update():
    if (BASE / 'hold').exists():
        print('Staging frontend rollout paused')
        return
    record = latest_release()
    if record is None:
        return
    sha, run = record['frontend_revision'], record['run_id']
    require(record['branch'] == 'dev' and SHA.fullmatch(sha) and isinstance(run, int), 'Invalid release')
    if sha == revision('current'):
        return
    # Reserve the anonymous GitHub API budget during repeated OSS/CDN failures.
    retry = BASE / 'cdn-retry'
    if retry.is_file() and retry.read_text() == sha and time.time() - retry.stat().st_mtime < 300:
        print('Waiting to retry CDN publication')
        return
    if current_dev() != sha:
        print('Waiting for dev to finish CI')
        return
    jobs = api(f'/actions/runs/{run}/jobs')['jobs']
    passed = {job['name'] for job in jobs if job['conclusion'] == 'success'
              and job['head_sha'] == sha and job['head_branch'] == 'dev'}
    require({'frontend/checks', 'staging/publish'} <= passed, 'No matching successful CI jobs')
    ref = api('/git/ref/heads/staging-dist')['object']['sha']
    require(SHA.fullmatch(ref), 'Invalid artifact commit')
    with tempfile.TemporaryDirectory(dir=BASE) as temp:
        archive, dist = Path(temp) / 'build.tgz', Path(temp) / 'dist'
        dist.mkdir()
        archive.write_bytes(download(f'https://codeload.github.com/{REPO}/tar.gz/{ref}', 16000000, 180))
        unpack(archive, dist, record)
        require('cdn' in record, 'Missing staging CDN plan')
        try:
            publish_assets(dist, record)
        except (RuntimeError, ValueError, OSError):
            retry.write_text(sha)
            raise
        retry.unlink(missing_ok=True)
        prepare(dist, sha, run, record['cdn'])
        activate(sha)
        clean()


def main(args):
    if args[0] == 'manifest':
        return manifest(*args[1:])
    with (BASE / 'control.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args == ['rollback']:
            old, prev = revision('current'), revision('previous')
            require(old and prev and old != prev and (BASE / 'releases' / prev).is_dir(), 'No prior release')
            (BASE / 'hold').touch()
            switch('current', prev)
            switch('previous', old)
            verify.wait_for(prev, 30)
        elif args == ['resume']:
            (BASE / 'hold').unlink(missing_ok=True)
            update()
        elif args == ['update']:
            update()
        else:
            raise SystemExit('Expected update, rollback or resume')


if __name__ == '__main__':
    main(sys.argv[1:])
