import base64
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import atlas
import cdn


class AtlasTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dist = Path(folder.name)
        (self.dist / 'assets').mkdir()
        data = self.dist / 'data'
        data.mkdir()
        target = patch.object(atlas, 'DATA', data)
        target.start()
        self.addCleanup(target.stop)
        self.sha = 'a' * 40
        self.parts = {}
        for name in ('core-000', 'zh-000', 'zh-001', 'en-000'):
            raw = name.encode() + b'\x00\xff'
            self.parts[f'goldbach-{name}.atlas'] = raw
            self.asset(name).write_bytes(b'var e=`data:application/octet-stream;base64,' +
                                         base64.b64encode(raw) + b'`;export{e as default};')
        self.release()

    def asset(self, name):
        return self.dist / 'assets' / f'goldbach-{name}-A_3.js'

    def release(self):
        files = {'assets/' + p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                 for p in (self.dist / 'assets').iterdir()}
        self.record = dict(files=files, cdn=cdn.plan(files, sorted(files)),
                           branch='dev', frontend_revision=self.sha)
        (self.dist / 'release.json').write_text(json.dumps(self.record))

    def test_restore_then_check_exact_source_bytes(self):
        (atlas.DATA / 'goldbach-en-001.atlas').write_bytes(b'obsolete')
        atlas.restore(self.dist, self.sha)
        self.assertEqual({p.name: p.read_bytes() for p in atlas.DATA.iterdir()}, self.parts)
        with patch.object(atlas.upload, 'build_record', return_value=self.record):
            atlas.check(self.dist)
            (atlas.DATA / 'goldbach-zh-000.atlas').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'differ'):
                atlas.check(self.dist)

    def test_failed_restore_leaves_sources_untouched(self):
        source = atlas.DATA / 'goldbach-core-000.atlas'
        source.write_bytes(b'previous')
        with self.assertRaisesRegex(ValueError, 'revision'):
            atlas.restore(self.dist, 'b' * 40)
        part = self.asset('zh-001')
        part.write_bytes(part.read_bytes() + b'alert(1);')
        with self.assertRaisesRegex(ValueError, 'digest'):
            atlas.restore(self.dist)
        self.release()
        with self.assertRaisesRegex(ValueError, 'encoding'):
            atlas.restore(self.dist)
        self.assertEqual(list(atlas.DATA.iterdir()), [source])
        self.assertEqual(source.read_bytes(), b'previous')

    def test_reject_incomplete_or_ambiguous_assets(self):
        for name in ('zh-003', 'zh-001-other', 'zh-01', 'unknown-001'):
            with self.subTest(name=name):
                self.asset(name).write_bytes(self.asset('zh-001').read_bytes())
                self.release()
                with self.assertRaises(ValueError):
                    atlas.restore(self.dist)
                self.asset(name).unlink()
        self.asset('core-000').unlink()
        self.release()
        with self.assertRaisesRegex(ValueError, 'Missing atlas structure'):
            atlas.restore(self.dist)
