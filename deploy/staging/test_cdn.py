import hashlib
from email.message import Message
import io
import os
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import cdn
import upload


def digest(data):
    return hashlib.sha256(data).hexdigest()


class StagingCDNTests(unittest.TestCase):
    def setUp(self):
        self.files = {'assets/site-A.js': digest(b'entry'), 'assets/site-B.css': digest(b'styles'),
                      'assets/test_w.woff2': digest(b'font'), 'assets/admin-Q.js': digest(b'admin'),
                      'goldbach-icon.svg': digest(b'icon')}
        self.names = sorted(n for n in self.files if 'admin' not in n)
        self.spec = cdn.plan(self.files, self.names)
        self.record = dict(files=self.files, cdn=self.spec)

    def test_admin_and_root_files_are_not_published(self):
        for name in ('assets/admin-Q.js', 'admin/index.html', 'index.html', 'preferences.js',
                     'assets/../index.js', 'uploads/sponsors/1-1.png'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                cdn.plan(dict(self.files, **{name: digest(b'x')}), sorted(self.names + [name]))

    def test_all_font_files_required(self):
        with self.assertRaises(ValueError):
            cdn.plan(self.files, [n for n in self.names if not n.endswith('woff2')])

    def test_rewrite_only_entry_assets(self):
        original = ('<script src="/preferences.js"></script><script src="/assets/site-A.js"></script>'
                    '<link href="/assets/site-B.css"><link href="/goldbach-icon.svg">')
        html = cdn.rewrite(original, self.spec)
        self.assertIn('src="/preferences.js"', html)
        self.assertIn('href="/goldbach-icon.svg"', html)
        self.assertEqual(html.count('https://static.goldbach.tech/assets/site/staging/'), 2)
        self.assertIn(cdn.base(self.spec) + 'assets/site-A.js', html)
        self.assertTrue(cdn.prefix(self.spec).startswith('assets/site/staging/'))
        self.assertNotIn('/assets/staging/', html)
        self.assertNotIn('admin', html)

    def test_corrupt_response_is_rejected(self):
        with patch.object(cdn, 'fetch', return_value=('text/javascript', b'unexpected')):
            with self.assertRaisesRegex(ValueError, 'CDN mismatch'):
                cdn.check_files(self.record)

    def test_publisher_rejects_production_and_non_static_objects(self):
        client = MagicMock()
        prefix = cdn.prefix(self.spec)
        for key in ('assets/site/' + self.spec['bundle'] + '/assets/site-A.js',
                    'assets/staging/' + self.spec['bundle'] + '/assets/site-A.js',
                    prefix + 'assets/admin-A.js', prefix + 'assets/../site.js',
                    prefix + 'index.html', prefix + 'assets/site-A.css'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                upload.put(client, key, b'entry', 'text/javascript')
        client.put_object.assert_not_called()

    def test_publisher_requests_immutable_objects(self):
        client = MagicMock()
        sdk = MagicMock()
        key = cdn.prefix(self.spec) + 'assets/site-A.js'
        with patch.dict('sys.modules', alibabacloud_oss_v2=sdk):
            upload.put(client, key, b'entry', 'text/javascript')
        sdk.PutObjectRequest.assert_called_once_with(bucket='goldbach-web', key=key,
            body=b'entry', content_type='text/javascript', forbid_overwrite=True, cache_control=upload.CACHE)
        client.put_object.assert_called_once()

    def credential(self, extra=''):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / 'oss.env'
        raw = Path(__file__).with_name('oss.env.example').read_text()
        path.write_text(raw.replace('OSS_ACCESS_KEY_ID=\n', 'OSS_ACCESS_KEY_ID=test-only\n')
                        .replace('OSS_ACCESS_KEY_SECRET=\n', 'OSS_ACCESS_KEY_SECRET=local-fixture\n') + extra)
        return path

    def test_missing_or_incomplete_host_credential_never_uses_ambient_settings(self):
        template = Path(__file__).with_name('oss.env.example').read_text()
        path = self.credential()
        for contents in (template, template.replace('OSS_ACCESS_KEY_ID=', 'OSS_ACCESS_KEY_ID=test-only')):
            path.write_text(contents)
            with patch.dict(os.environ, {'CREDENTIALS_DIRECTORY': str(path.parent), 'OSS_ACCESS_KEY_ID': 'ambient',
                                         'OSS_ACCESS_KEY_SECRET': 'ambient'}, clear=True), \
                 patch.object(upload, 'caller_identity') as sts:
                with self.assertRaisesRegex(RuntimeError, 'Waiting for staging OSS credentials'):
                    upload.publish_from_host(path.parent, self.record)
                sts.assert_not_called()

    def test_no_unknown_or_repeated_keys_or_target_overrides(self):
        for line in ('OSS_SESSION_TOKEN=second', 'SHELL=anything', 'echo do-not-execute'):
            with self.assertRaisesRegex(ValueError, 'Invalid staging OSS configuration'):
                upload.host_settings(self.credential(line))
        path = self.credential()
        path.write_text(path.read_text().replace(upload.ENDPOINT, 'invalid.example'))
        with self.assertRaisesRegex(ValueError, 'Unexpected staging OSS target'):
            upload.host_settings(path)

    def test_wrong_ram_identity_fails_before_put(self):
        path = self.credential()
        for kind, arn in [('RAMUser', 'acs:ram::1234:user/shared'),
                          ('RAMUser', 'acs:ram::1234:user/goldbach-frontend-staging-extra'),
                          ('Account', 'acs:ram::1234:user/goldbach-frontend-staging')]:
            identity = SimpleNamespace(identity_type=kind, arn=arn)
            with patch.dict(os.environ, {'CREDENTIALS_DIRECTORY': str(path.parent)}, clear=True), \
                 patch.object(upload, 'caller_identity', return_value=identity), \
                 patch.object(upload, 'put') as put, self.assertRaisesRegex(RuntimeError, 'dedicated staging'):
                upload.publish_from_host(path.parent, self.record)
            put.assert_not_called()

    def test_host_upload_checks_payload_and_cdn_without_build_recipe(self):
        path = self.credential()
        dist = path.parent / 'dist'
        (dist / 'assets').mkdir(parents=True)
        payloads = {'assets/site-A.js': b'entry', 'assets/site-B.css': b'styles',
                    'assets/test_w.woff2': b'font', 'goldbach-icon.svg': b'icon'}
        for name, body in payloads.items():
            (dist/name).write_bytes(body)
        identity = SimpleNamespace(identity_type='RAMUser', arn='acs:ram::1234:user/goldbach-frontend-staging')
        sdk = MagicMock()
        with patch.dict(os.environ, {'CREDENTIALS_DIRECTORY': str(path.parent)}, clear=True), \
             patch.dict('sys.modules', alibabacloud_oss_v2=sdk), \
             patch.object(upload, 'caller_identity', return_value=identity), \
             patch.object(upload, 'put') as put, patch.object(cdn, 'check_files') as check:
            upload.publish_from_host(dist, self.record)
            check.assert_called_once_with(self.record)
            self.assertEqual({c.args[1]:c.args[2] for c in put.call_args_list},
                             {cdn.prefix(self.spec)+n:b for n,b in payloads.items()})
            (dist/self.names[0]).write_bytes(b'corrupt')
            put.reset_mock()
            with self.assertRaises(RuntimeError):
                upload.publish_from_host(dist, self.record)
            put.assert_not_called()

    def test_private_failure_details_never_reach_the_service_log(self):
        path = self.credential()
        with patch.dict(os.environ, {'CREDENTIALS_DIRECTORY': str(path.parent)}, clear=True), \
             patch.object(upload, 'caller_identity', side_effect=Exception('private-response')), \
             self.assertRaisesRegex(RuntimeError, '^Unable to confirm staging RAM identity$'):
            upload.publish_from_host(path.parent, self.record)

    def test_outside_prefix_never_requested(self):
        with patch.object(cdn, 'urlopen') as opener:
            for url in ('https://static.goldbach.tech/assets/site/other/site.js',
                        'https://static.goldbach.tech/assets/site/' + 'a'*64 + '/assets/site-X.js',
                        'https://static.goldbach.tech/assets/staging/' + 'a'*64 + '/assets/site-X.js',
                        'https://example.com/' + cdn.prefix(self.spec) + self.names[0],
                        cdn.base(self.spec) + '../assets/site.js'):
                with self.assertRaises(ValueError):
                    cdn.fetch(url)
            opener.assert_not_called()

    def test_mime_and_cors_checked(self):
        url = cdn.base(self.spec) + 'assets/test_w.woff2'
        def mock_response(kind, origin):
            stream = io.BytesIO(b'font')
            stream.status = 200
            stream.url = url
            stream.headers = Message()
            stream.headers['Content-Type'] = kind
            stream.headers['Access-Control-Allow-Origin'] = origin
            return stream
        for mime, origin in [('application/octet-stream', cdn.ORIGIN), ('font/woff2', 'https://www.goldbach.tech')]:
            with patch.object(cdn, 'urlopen', return_value=mock_response(mime, origin)):
                with self.assertRaises(ValueError):
                    cdn.fetch(url)
        with patch.object(cdn, 'urlopen', return_value=mock_response('font/woff2', cdn.ORIGIN)):
            self.assertEqual(cdn.fetch(url), ('font/woff2', b'font'))
