import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import release
import verify


class StagingTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base = Path(folder.name)
        stage = patch.object(release, 'BASE', self.base)
        stage.start()
        self.addCleanup(stage.stop)
        self.old, self.sha = 'a' * 40, 'b' * 40
        self.dist = self.base / 'dist'
        for name in release.ROOT:
            path = self.dist / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_text('public')
        (self.dist / 'assets').mkdir()
        for entry, kind in [('index.html', 'site'), ('admin/index.html', 'admin')]:
            for ext in ['js', 'css']:
                (self.dist / 'assets' / f'{kind}-A_3.{ext}').write_text(kind)
            (self.dist / entry).write_text(
                f'<head><link href="/assets/{kind}-A_3.css"></head>'
                f'<body><div id="root"></div><script src="/assets/{kind}-A_3.js"></script></body>')
        self.record = dict(branch='dev', frontend_revision=self.sha, run_id=1,
                           files=release.inventory(self.dist))

    def archive(self, extra=None):
        archive = self.base / 'build.tgz'
        with tarfile.open(archive, 'w:gz') as out:
            out.add(self.dist, arcname='build')
            body = json.dumps(self.record).encode()
            item = tarfile.TarInfo('build/release.json')
            item.size = len(body)
            out.addfile(item, io.BytesIO(body))
            if extra:
                out.addfile(tarfile.TarInfo(extra))
        return archive

    def test_release_keeps_previous_assets_and_links_backend_badge(self):
        target = self.base / 'candidate'
        target.mkdir()
        release.unpack(self.archive(), target, self.record)
        self.assertEqual(release.inventory(target), self.record['files'])
        release.prepare(target, self.sha, 1)
        release.switch('current', self.sha)
        self.assertEqual(release.revision('current'), self.sha)
        for name in ['index.html', 'admin/index.html']:
            page = (self.base / 'current' / name).read_text()
            self.assertIn(self.sha, page)
            self.assertIn('/__staging/version-bar.js', page)
        self.assertTrue((self.base / 'shared/assets/site-A_3.js').is_file())
        (self.dist / 'assets/site-A_3.js').write_text('changed content, same name')
        with self.assertRaisesRegex(ValueError, 'collision'):
            release.prepare(self.dist, self.old, 2)
        self.assertEqual((self.base / 'shared/assets/site-A_3.js').read_text(), 'site')

    def test_unexpected_paths_and_corruption_are_rejected(self):
        for extra in ['build/../outside', 'build/.env', 'build/assets/chunk.js.map']:
            with self.subTest(extra=extra), tempfile.TemporaryDirectory() as temp:
                with self.assertRaises(ValueError):
                    release.unpack(self.archive(extra), Path(temp), self.record)
        (self.dist / 'preferences.js').write_text('changed')
        with tempfile.TemporaryDirectory() as temp, self.assertRaisesRegex(ValueError, 'mismatched'):
            release.unpack(self.archive(), Path(temp), self.record)

    def test_does_not_switch_if_dev_advances(self):
        release.switch('current', self.old)
        with patch.object(verify, 'backend'), patch.object(release, 'current_dev', return_value='c'*40):
            with self.assertRaisesRegex(ValueError, 'dev advanced'):
                release.activate(self.sha)
        self.assertEqual(release.revision('current'), self.old)

    def test_failed_promotion_restores_old_version(self):
        release.switch('current', self.old)
        with patch.object(verify, 'backend'), patch.object(release, 'current_dev', return_value=self.sha):
            with patch.object(verify, 'wait_for', side_effect=ValueError('entry failed')):
                with self.assertRaisesRegex(ValueError, 'entry failed'):
                    release.activate(self.sha)
        self.assertEqual(release.revision('current'), self.old)

    def test_only_successful_dev_ci_can_deploy(self):
        with patch.object(release, 'download', return_value=json.dumps(self.record)), \
             patch.object(release, 'current_dev', return_value=self.sha), \
             patch.object(release, 'api', return_value={'jobs': []}):
            with self.assertRaisesRegex(ValueError, 'successful CI'):
                release.update()

    def test_hold_prevents_download(self):
        (self.base/'hold').touch()
        with patch.object(release, 'download') as fetch:
            release.update()
            fetch.assert_not_called()

    def test_production_health_is_not_accepted(self):
        with patch.object(verify, 'data', return_value=dict(status='ok', environment='production')):
            with self.assertRaises(ValueError):
                verify.backend()


if __name__ == '__main__':
    unittest.main()
