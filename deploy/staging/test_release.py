import base64
from contextlib import redirect_stdout
import io
import json
import os
import subprocess
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import cdn
import release
import upload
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

    def test_staging_leaves_favicon_to_web(self):
        (self.dist / 'favicon.ico').write_bytes(b'icon')
        (self.dist / '.vite').mkdir()
        (self.dist / '.vite/manifest.json').write_text(json.dumps({
            'index.html': {'file': 'assets/site-A_3.js'},
            'src/css/math.css': {'file': 'assets/site-A_3.css'},
            'admin/index.html': {'file': 'assets/admin-A_3.js'},
        }))
        cdn.normalize(self.dist)
        self.assertEqual(release.inventory(self.dist, allow_recipe=True), self.record['files'])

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

    def test_manifest_preserves_cdn_plan_and_delegates_new_bundles(self):
        names = sorted(n for n in self.record['files'] if n.startswith('assets/site-'))
        spec = cdn.plan(self.record['files'], names)
        receipt = self.base / 'published.sha256'
        output = self.base / 'outputs'
        for result, digest, host in [('skipped', 'old', True),
                                     ('success', 'old', False),
                                     ('skipped', spec['bundle'], False)]:
            with self.subTest(upload=result, digest=digest), patch.object(cdn, 'RECEIPT', receipt), \
                 patch.object(release, 'Path', return_value=self.dist), \
                 patch.dict(os.environ, STAGING_CDN_UPLOADED=result, GITHUB_OUTPUT=str(output)):
                receipt.write_text(digest + '\n')
                (self.dist / cdn.RECIPE).write_text(json.dumps(names))
                with redirect_stdout(io.StringIO()) as log:
                    release.manifest(self.sha, '1')
                self.assertEqual('Staging host' in log.getvalue(), host)
                self.assertFalse((self.dist / cdn.RECIPE).exists())
                record = json.loads((self.dist / 'release.json').read_text())
                self.assertEqual(record['cdn'], spec)
                self.assertEqual(record.get('cdn_upload'), 'staging' if host else None)
                self.assertEqual(output.read_text().splitlines()[-1], 'asset_base=' + cdn.base(spec))

    def host_record(self):
        names = sorted(n for n in self.record['files'] if n.startswith('assets/site-'))
        self.record.update(cdn=cdn.plan(self.record['files'], names), cdn_upload='staging')
        return self.record

    def test_unchanged_or_prepublished_bundle_needs_no_key(self):
        record = self.host_record()
        with patch.object(upload, 'publish_from_host') as publish, patch.object(cdn, 'check_files') as check:
            active = self.base / 'current'
            active.mkdir()
            (active/'frontend.json').write_text(json.dumps({'cdn_base':cdn.base(record['cdn'])}))
            release.publish_assets(self.dist, record)
            (active/'frontend.json').unlink()
            del record['cdn_upload']
            release.publish_assets(self.dist, record)
            self.assertEqual(check.call_count, 2)
            publish.assert_not_called()

    def test_never_writes_stale_or_unverified_manifest(self):
        record = self.host_record()
        with patch.object(upload, 'publish_from_host') as publish, \
             patch.object(release, 'current_dev', return_value=self.old):
            with self.assertRaisesRegex(ValueError, 'dev advanced'):
                release.publish_assets(self.dist, record)
            record['cdn']['bundle'] = 'f' * 64
            with self.assertRaisesRegex(ValueError, 'Invalid CDN manifest'):
                release.publish_assets(self.dist, record)
            publish.assert_not_called()

    def test_no_session_requires_verified_prepublished_objects(self):
        record = self.host_record()
        with patch.object(release, 'current_dev', return_value=self.sha), \
             patch.object(upload, 'publish_from_host', side_effect=upload.NoSession('unavailable')), \
             patch.object(cdn, 'check_files') as check:
            release.publish_assets(self.dist, record)
            check.assert_called_once_with(record)
            check.side_effect = ValueError('wrong content')
            with self.assertRaisesRegex(ValueError, 'wrong content'):
                release.publish_assets(self.dist, record)

    def test_oss_denial_cannot_be_masked_by_a_readable_cdn(self):
        record = self.host_record()
        with patch.object(release, 'current_dev', return_value=self.sha), \
             patch.object(upload, 'publish_from_host', side_effect=upload.PublishError('denied')), \
             patch.object(cdn, 'check_files') as check:
            with self.assertRaisesRegex(upload.PublishError, 'denied'):
                release.publish_assets(self.dist, record)
            check.assert_not_called()

    def test_upload_error_keeps_current_then_retry_can_activate(self):
        record = self.host_record()
        archive = self.archive().read_bytes()
        release.switch('current', self.old)
        jobs = [dict(name=name, head_branch='dev', head_sha=self.sha, conclusion='success')
                for name in ('frontend/checks', 'staging/publish')]
        def api(path):
            return {'jobs':jobs} if path.endswith('/jobs') else {'object':{'sha':'d'*40}}
        with patch.object(release, 'latest_release', return_value=record), \
             patch.object(release, 'current_dev', return_value=self.sha), \
             patch.object(release, 'api', side_effect=api), patch.object(release, 'download', return_value=archive), \
             patch.object(verify, 'backend'), patch.object(verify, 'wait_for') as verified, \
             patch.object(upload, 'publish_from_host', side_effect=[RuntimeError('no credentials'), None]) as publish:
            with self.assertRaisesRegex(RuntimeError, 'no credentials'):
                release.update()
            self.assertEqual(release.revision('current'), self.old)
            self.assertFalse((self.base/'releases'/self.sha).exists())
            verified.assert_not_called()
            release.update()  # Same failed SHA does not exhaust the GitHub API budget.
            publish.assert_called_once()
            with patch.object(release.time, 'time', return_value=release.time.time()+301):
                release.update()
            self.assertFalse((self.base/'cdn-retry').exists())
            self.assertEqual(publish.call_count, 2)
            self.assertEqual(release.revision('current'), self.sha)
            self.assertEqual(release.revision('previous'), self.old)
            self.assertIn(cdn.base(record['cdn']), (self.base/'current/index.html').read_text())
            verified.assert_called_once()

    def test_cdn_does_not_rewrite_admin(self):
        names = sorted(n for n in self.record['files'] if n.startswith('assets/site-'))
        spec = cdn.plan(self.record['files'], names)
        release.prepare(self.dist, self.sha, 1, spec)
        dest = self.base / 'releases' / self.sha
        self.assertIn(cdn.base(spec), (dest / 'index.html').read_text())
        self.assertNotIn(cdn.HOST, (dest / 'admin/index.html').read_text())
        self.assertIn('src="/assets/admin-', (dest / 'admin/index.html').read_text())
        self.assertEqual(json.loads((dest/'frontend.json').read_text())['cdn_objects'], len(names))

    def test_ratings_navigation_must_serve_the_staged_frontend(self):
        receipt = dict(environment='staging', branch='dev', frontend_revision=self.sha)
        html = (self.dist/'index.html').read_text().replace(
            '<head>', f'<head><meta name="frontend-revision" content="{self.sha}">')

        def get(path):
            if path == '/?view=ratings&lang=zh':
                return 'text/html', b'<a href="/">Open ratings</a>'
            return 'text/html', html.encode()

        with patch.object(verify, 'data', return_value=receipt), patch.object(verify, 'backend'), \
             patch.object(verify, 'get', side_effect=get), patch.dict(os.environ, EXPECTED_ASSET_BASE=''), \
             self.assertRaisesRegex(ValueError, 'Wrong frontend HTML.*view=ratings'):
            verify.check(self.sha)

    def test_unexpected_same_origin_fallback_rejected_by_ci(self):
        receipt = dict(environment='staging', branch='dev', frontend_revision=self.sha)
        with patch.object(verify, 'data', return_value=receipt), patch.object(verify, 'backend'), \
             patch.dict(os.environ, EXPECTED_ASSET_BASE='https://static.goldbach.tech/assets/site/staging/'), \
             self.assertRaisesRegex(ValueError, 'asset base'):
            verify.check(self.sha)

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

    def test_manifest_timeout_uses_rate_limited_contents_api(self):
        data = json.dumps(self.record).encode()
        item = dict(type='file', path='release.json', size=len(data), encoding='base64',
                    content=base64.encodebytes(data).decode())
        with patch.object(release, 'download', side_effect=subprocess.CalledProcessError(28, 'curl')), \
             patch.object(release, 'api', return_value=item) as api:
            self.assertEqual(release.latest_release(), self.record)
            self.assertIsNone(release.latest_release())
            api.assert_called_once_with('/contents/release.json?ref=staging-dist')

    def test_bad_manifest_does_not_trigger_another_source(self):
        with patch.object(release, 'download', return_value=b'not json'), patch.object(release, 'api') as api:
            with self.assertRaises(ValueError):
                release.latest_release()
            api.assert_not_called()

    def test_reject_incomplete_fallback(self):
        item = dict(type='file', path='release.json', size=17, encoding='base64', content='e30=')
        with patch.object(release, 'download', side_effect=subprocess.CalledProcessError(28, 'curl')), \
             patch.object(release, 'api', return_value=item), self.assertRaisesRegex(ValueError, 'Truncated'):
            release.latest_release()

    def test_production_health_is_not_accepted(self):
        with patch.object(verify, 'data', return_value=dict(status='ok', environment='production')):
            with self.assertRaises(ValueError):
                verify.backend()


if __name__ == '__main__':
    unittest.main()
