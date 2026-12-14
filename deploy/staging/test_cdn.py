import hashlib
from email.message import Message
import io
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
