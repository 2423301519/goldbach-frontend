"""Round-trip the immutable atlas bytes between a Vite build and staging-dist."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import tempfile

import cdn
from cdn import require
import upload

DATA = Path(__file__).resolve().parents[2] / 'src/data'
PART = r'goldbach-(core|zh|en)-([0-9]{3})'
ASSET = re.compile(r'assets/(' + PART + r')-[A-Za-z0-9_-]+\.js')
# Read Vite's inline data URL as bytes. Never import or evaluate the staged JS.
INLINE = re.compile(rb'''var ([\w$]+)=([`'"])data:application/octet-stream;base64,'''
                    rb'''([A-Za-z0-9+/]+={0,2})\2;export\{\1 as default\};''')


def extract(dist, record):
    files, spec = record['files'], record['cdn']
    require(spec == cdn.plan(files, spec['names']), 'Invalid atlas CDN plan')
    require(not (dist / 'assets').is_symlink(), 'Unexpected linked assets')
    counts = dict(core=0, zh=0, en=0)
    parts = {}
    for name in spec['names']:
        if not name.startswith('assets/goldbach-') or not name.endswith('.js'):
            continue
        match = ASSET.fullmatch(name)
        require(match, f'Unexpected atlas module {name}')
        stem, group, index = match.groups()
        require(int(index) == counts[group], f'Missing or duplicate atlas part at {name}')
        counts[group] += 1
        path = dist / name
        require(not path.is_symlink() and path.is_file(), f'Missing atlas module {name}')
        body = path.read_bytes()
        require(hashlib.sha256(body).hexdigest() == files[name], f'Atlas digest mismatch on {name}')
        module = INLINE.fullmatch(body.strip())
        require(module, f'Unexpected Vite atlas encoding in {name}')
        parts[stem + '.atlas'] = base64.b64decode(module[3], validate=True)
    require(all(counts.values()), 'Missing atlas structure or translations')
    return parts


def check(dist):
    parts = extract(dist, upload.build_record(dist))
    sources = {p.name: p.read_bytes() for p in DATA.glob('*.atlas')}
    require(parts == sources, 'Atlas CDN modules differ from source data')
    print(f'Checked {len(parts)} atlas modules against src/data')


def restore(dist, expected=None):
    manifest = dist / 'release.json'
    require(not manifest.is_symlink() and manifest.is_file(), 'Missing staging release')
    record = json.loads(manifest.read_bytes())
    sha = record['frontend_revision']
    require(record['branch'] == 'dev' and re.fullmatch('[a-f0-9]{40}', sha)
            and (not expected or sha == expected), 'Wrong staging revision')
    parts = extract(dist, record)
    require(not DATA.is_symlink(), 'Unexpected linked atlas directory')
    DATA.mkdir(exist_ok=True)
    stale = [p for p in DATA.glob('*.atlas') if p.name not in parts]
    require(all(re.fullmatch(PART + r'\.atlas', p.name) for p in stale), 'Unknown atlas source')
    with tempfile.TemporaryDirectory(dir=DATA) as folder:
        for name, raw in parts.items():
            (Path(folder) / name).write_bytes(raw)
        for name in parts:
            (Path(folder) / name).replace(DATA / name)
    for p in stale:
        p.unlink()
    print(f'Restored {len(parts)} atlas modules from dev {sha}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['check', 'restore'])
    parser.add_argument('dist', type=Path)
    parser.add_argument('expected_dev_sha', nargs='?')
    args = parser.parse_args()
    if args.command == 'check':
        check(args.dist)
    else:
        restore(args.dist, args.expected_dev_sha)
