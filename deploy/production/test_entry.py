import base64
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import assets
import entry
import promote
import publisher


class EntryTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        root = patch.object(promote, 'ROOT', self.root)
        root.start()
        self.addCleanup(root.stop)
        files = {'assets/site-main.js': '1'*64, 'assets/site-main.css': '2'*64}
        self.record = assets.plan(files, assets.cdn.plan(files, sorted(files)))
        index = ('<html lang="zh-CN"><head><title>old</title>'
                 '<meta name="description" content="old"><meta property="og:title" content="old">'
                 '<script src="/preferences.js"></script><script src="/assets/site-main.js"></script>'
                 '<link href="/assets/site-main.css"></head><div id="root"></div></html>')
        self.data = dict(revision='a'*40, run_id=17, record=self.record, index=index, preferences='init()')
        repo = {'full_name': publisher.REPO}
        self.run = dict(id=17, run_attempt=1, head_sha='a'*40, head_branch='main', event='push',
                        status='in_progress', path=publisher.WORKFLOW, head_repository=repo, repository=repo)
        self.catalogues = {lang: {'items': [dict(slug='twin-primes', title='A & <B>')]}
                           for lang in ('zh', 'en')}

    def test_pages_version_the_bootstrap_and_only_rewrite_public_assets(self):
        pages = dict(entry.pages(self.data, self.catalogues))
        self.assertEqual(len(pages), 14)
        page = pages['en/problems/twin-primes/index.html']
        self.assertIn('lang="en"', page)
        self.assertIn('A &amp; &lt;B&gt;', page)
        self.assertIn(entry.prefs_path(self.data), page)
        self.assertIn('/assets/site/prod/' + self.record['bundle'] + '/assets/site-main.js', page)
        self.assertNotIn('/staging/', page)
        for value in ('/admin/index.html', '/assets/unknown.js', 'https://example.org/main.js'):
            with self.assertRaises(ValueError):
                entry.template(dict(self.data, index=self.data['index'].replace('/assets/site-main.js', value)))
        self.catalogues['zh']['items'][0]['slug'] = '../other'
        with self.assertRaises(ValueError):
            dict(entry.pages(self.data, self.catalogues))

    def test_only_current_main_after_successful_readback_can_open_entry(self):
        for stage in ('pull_request', 'failed', 'not-ready', 'ok'):
            run = dict(self.run, event='pull_request', head_branch='dev') if stage == 'pull_request' else self.run
            jobs = [dict(head_sha=run['head_sha'], name=name, conclusion='success')
                    for name in ('frontend/checks', 'production/plan', 'production/cdn-readback', 'production/entry')]
            jobs.append(dict(name='production/live', head_sha=run['head_sha'], status='in_progress'))
            if stage == 'failed':
                jobs[2]['conclusion'] = 'failure'
            if stage == 'not-ready':
                jobs[3]['conclusion'] = 'cancelled'
            with patch.object(publisher, 'api', return_value=dict(jobs=jobs)), \
                    patch.object(promote, 'main_entry') as action:
                publisher.candidate(run)
                self.assertEqual(action.call_count, int(stage == 'ok'))

    def test_pinned_receipt_and_file_must_match_run(self):
        raw = json.dumps(self.data).encode()
        tag = 'entry-' + 'c'*40 + '-' + assets.digest(raw)
        source = dict(id=17, head_sha='a'*40)
        tags = [dict(name=t, expired=False, workflow_run=source, id=n) for n, t in
                enumerate((tag, 'production-0-' + self.record['bundle']))]
        item = dict(path='entry.json', encoding='base64', size=len(raw),
                    content=base64.b64encode(raw).decode())
        api = Mock(side_effect=[dict(artifacts=tags), item])
        self.assertEqual(promote.resolve(self.run, api), self.data)
        self.assertIn('?ref=' + 'c'*40, api.call_args.args[0])
        with self.assertRaises(ValueError):
            promote.resolve(self.run, Mock(side_effect=[dict(artifacts=tags), dict(item, content='AAAA')]))
        self.assertIsNone(promote.resolve(dict(self.run, head_sha='b'*40),
                                         Mock(return_value=dict(artifacts=tags))))

    def activate(self, confirm, failure=None):
        def get(url):
            if url.endswith('/health'):
                return dict(status='ok', mode='three-db-readwrite', maintenance=False)
            return self.catalogues[url[-2:]]
        with patch.object(promote, 'resolve', return_value=self.data), \
                patch.object(assets, 'verify'), patch.object(entry, 'wait', side_effect=failure):
            promote.main_entry(self.run, Mock(), get, confirm)

    def test_activation_is_atomic_and_idempotent_and_respects_hold(self):
        confirm = Mock()
        (self.root/'hold').touch()
        self.activate(confirm)
        confirm.assert_not_called()
        (self.root/'hold').unlink()
        self.activate(confirm)
        self.activate(confirm)
        confirm.assert_called_once()
        self.assertIn('frontend-revision', (self.root/'current/zh/index.html').read_text())
        self.assertTrue((self.root/'current/en/versions.html').is_file())
        self.assertEqual((self.root/entry.prefs_path(self.data).lstrip('/')).read_text(), 'init()')

    def test_superseded_run_keeps_old_pointer_and_bad_live_probe_rolls_back(self):
        with self.assertRaises(ValueError):
            self.activate(Mock(side_effect=ValueError('main advanced')))
        self.assertFalse((self.root/'current').is_symlink())
        with self.assertRaises(ValueError):
            self.activate(Mock(), ValueError('wrong entry'))
        self.assertFalse((self.root/'current').is_symlink())
        old = 'releases/' + 'b'*40 + '-12-1'
        promote.pointer('current', old)
        with self.assertRaises(ValueError):
            self.activate(Mock(), ValueError('failed'))
        self.assertEqual(os.readlink(self.root/'current'), old)

    def live_data(self, url):
        if url.endswith('/health'):
            return dict(status='ok', mode='three-db-readwrite', maintenance=False)
        return self.catalogues[url[-2:]]

    def test_idle_poll_syncs_catalogue_only_in_both_languages(self):
        old = 'releases/' + 'b'*40 + '-12-1'
        promote.pointer('current', old)
        self.activate(Mock())
        release = os.readlink(self.root/'current')
        self.assertRegex(release, r'^releases/[a-f0-9]{40}-[0-9]+-[0-9]+$')
        original = (self.root/'current').resolve()
        with patch.object(publisher, 'api', return_value={'workflow_runs': []}), \
                patch.object(publisher, 'get', side_effect=self.live_data), \
                patch.object(entry, 'wait') as probe, patch.object(publisher, 'publish') as publish:
            publisher.poll()
            probe.assert_not_called()
            for lang in ('zh', 'en'):
                self.catalogues[lang]['items'].append(dict(slug='legendre', title=f'New {lang}'))
            publisher.poll()
            self.assertNotEqual((self.root/'current').resolve(), original)
            self.assertEqual(os.readlink(self.root/'current'), release)
            self.assertEqual(os.readlink(self.root/'previous'), old)
            for lang in ('zh', 'en'):
                html = (self.root/f'current/{lang}/problems/legendre/index.html').read_text()
                self.assertIn(f'<title>New {lang}</title>', html)
                self.assertIn(self.data['record']['bundle'], html)
            publisher.poll()
            probe.assert_called_once()
            self.catalogues['en']['items'][1]['title'] = 'Changed'
            publisher.poll()
            self.assertIn('<title>Changed</title>', (self.root/'current/en/problems/legendre/index.html').read_text())
            for lang in ('zh', 'en'):
                self.catalogues[lang]['items'].pop(0)
            publisher.poll()
            self.assertFalse((self.root/'current/zh/problems/twin-primes/index.html').exists())
            self.assertEqual(probe.call_count, 3)
            self.assertEqual(os.readlink(self.root/'current'), release)
            self.assertEqual(os.readlink(self.root/'previous'), old)
            publish.assert_not_called()

    def test_catalogue_sync_rejects_inconsistent_data_respects_hold_and_rolls_back(self):
        self.activate(Mock())
        original = (self.root/'current').resolve()
        self.catalogues['en']['items'].append(dict(slug='new', title='New'))
        with self.assertRaisesRegex(ValueError, 'Catalogue changed'):
            promote.refresh_catalogue(self.live_data)
        self.catalogues['zh']['items'].append(dict(slug='new', title='新'))
        (self.root/'hold').touch()
        promote.refresh_catalogue(Mock(side_effect=AssertionError))
        (self.root/'hold').unlink()
        def maintenance(url):
            return dict(status='ok', maintenance=True) if url.endswith('/health') else self.live_data(url)
        with self.assertRaisesRegex(ValueError, 'not ready'):
            promote.refresh_catalogue(maintenance)
        with patch.object(entry, 'wait', side_effect=ValueError('bad public entry')):
            with self.assertRaisesRegex(ValueError, 'bad public entry'):
                promote.refresh_catalogue(self.live_data)
        self.assertEqual((self.root/'current').resolve(), original)
        self.catalogues['zh']['items'][-1]['title'] = '更新'
        with patch.object(entry, 'wait'):
            promote.refresh_catalogue(self.live_data)
        self.assertTrue((self.root/'current/zh/problems/new/index.html').exists())

    def test_failed_catalogue_waits_before_retry_without_touching_code_pointers(self):
        old = 'releases/' + 'b'*40 + '-12-1'
        promote.pointer('current', old)
        self.activate(Mock())
        release = os.readlink(self.root/'current')
        original = (self.root/'current').resolve()
        self.catalogues['en']['items'][0]['title'] = 'Updated'
        with patch.object(entry, 'wait', side_effect=ValueError('stale HTML')):
            with self.assertRaisesRegex(ValueError, 'stale HTML'):
                promote.refresh_catalogue(self.live_data)
        self.assertEqual((self.root/'current').resolve(), original)
        self.assertEqual(os.readlink(self.root/'previous'), old)
        now = promote.time.time()
        with patch.object(promote.time, 'time', return_value=now + 1790), \
                patch.object(promote, 'pointer') as switch, patch.object(entry, 'wait') as probe:
            promote.refresh_catalogue(self.live_data)
            switch.assert_not_called()
            probe.assert_not_called()
        with patch.object(promote.time, 'time', return_value=now + 1801), \
                patch.object(entry, 'wait') as probe:
            promote.refresh_catalogue(self.live_data)
            probe.assert_called_once()
        self.assertNotEqual((self.root/'current').resolve(), original)
        self.assertEqual(os.readlink(self.root/'current'), release)
        self.assertEqual(os.readlink(self.root/'previous'), old)

    def test_main_after_catalogue_sync_only_advances_previous_on_success(self):
        old = 'releases/' + 'b'*40 + '-12-1'
        promote.pointer('current', old)
        # Plain directories from the old publisher have no verified manifest.
        (self.root/old).mkdir(parents=True)
        promote.refresh_catalogue(Mock(side_effect=AssertionError))
        self.activate(Mock())
        release = os.readlink(self.root/'current')
        self.catalogues['zh']['items'][0]['title'] = '更新'
        with patch.object(entry, 'wait'):
            promote.refresh_catalogue(self.live_data)
        synced = (self.root/'current').resolve()
        self.run.update(id=18, head_sha='c'*40)
        self.data.update(run_id=18, revision='c'*40)
        with self.assertRaisesRegex(ValueError, 'failed'):
            self.activate(Mock(), ValueError('failed'))
        self.assertEqual((self.root/'current').resolve(), synced)
        self.assertEqual(os.readlink(self.root/'previous'), old)
        self.catalogues['zh']['items'][0]['title'] = '重试'
        self.activate(Mock())
        self.assertIn('<title>重试</title>', (self.root/'current/zh/problems/twin-primes/index.html').read_text())
        self.assertEqual(os.readlink(self.root/'previous'), release)
        self.assertEqual((self.root/'previous').resolve(), synced)
        self.assertEqual(os.readlink(self.root/'current'), 'releases/' + 'c'*40 + '-18-1')

    def public_read(self, path, mime):
        if mime == 'application/json':
            data = self.live_data(path)
            if path == '/health':
                data['static_stylesheet_url'] = '/site.css'
            return json.dumps(data).encode()
        if path == entry.prefs_path(self.data):
            return self.data['preferences'].encode()
        if path == '/?entry=legacy':
            return b'<link href="/site.css">'
        route, lang = path.split('?lang=')
        leaf = route + ('index.html' if route.endswith('/') else '.html')
        page = self.root/'current'/(lang + leaf)
        if not page.exists():
            raise HTTPError(entry.URL + path, 404, 'Not Found', None, None)
        return page.read_bytes()

    def test_catalogue_readback_rolls_back_if_either_language_still_serves_old_html(self):
        self.activate(Mock())
        original = (self.root/'current').resolve()
        old = dict(entry.pages(self.data, self.catalogues))
        for lang in ('zh', 'en'):
            self.catalogues[lang]['items'][0]['title'] = f'New {lang}'
        for stale in ('zh', 'en'):
            self.catalogues[stale]['items'][0]['title'] += ' updated'
            def read(path, mime):
                if path == '/problems/twin-primes/?lang=' + stale:
                    return old[stale + '/problems/twin-primes/index.html'].encode()
                return self.public_read(path, mime)
            with self.subTest(stale=stale), patch.object(entry, 'read', side_effect=read), \
                    patch.object(entry, 'time') as clock:
                clock.monotonic.side_effect = [0, 36]
                with self.assertRaisesRegex(ValueError, 'Wrong catalogue'):
                    promote.refresh_catalogue(self.live_data)
                self.assertEqual((self.root/'current').resolve(), original)

    def test_catalogue_readback_checks_added_and_removed_pages_in_both_languages(self):
        self.activate(Mock())
        original = (self.root/'current').resolve()
        old = dict(entry.pages(self.data, self.catalogues))
        for lang in ('zh', 'en'):
            self.catalogues[lang]['items'] = [dict(slug='new', title=f'New {lang}')]

        def stale_removal(path, mime):
            if path == '/problems/twin-primes/?lang=en':
                return old['en/problems/twin-primes/index.html'].encode()
            return self.public_read(path, mime)

        with patch.object(entry, 'read', side_effect=stale_removal), patch.object(entry, 'time') as clock:
            clock.monotonic.side_effect = [0, 36]
            with self.assertRaisesRegex(ValueError, 'Removed catalogue'):
                promote.refresh_catalogue(self.live_data)
        self.assertEqual((self.root/'current').resolve(), original)

        with patch.object(entry, 'read', side_effect=self.public_read) as read, \
                patch.object(promote.time, 'time', return_value=promote.time.time() + 1801):
            promote.refresh_catalogue(self.live_data)
        self.assertNotEqual((self.root/'current').resolve(), original)
        for lang in ('zh', 'en'):
            for slug in ('new', 'twin-primes'):
                read.assert_any_call(f'/problems/{slug}/?lang={lang}', 'text/html')

    def test_live_ci_rejects_legacy_on_new_desk_even_with_same_revision(self):
        for lang in ('zh', 'en'):
            self.catalogues[lang]['items'].append(dict(slug='new', title='New ' + lang))
        self.activate(Mock())
        with patch.object(entry, 'read', side_effect=self.public_read):
            entry.wait(self.data, 0, full_catalogue=True)
        for lang in ('zh', 'en'):
            def read(path, mime):
                if path == '/problems/new/?lang=' + lang:
                    return b'<html>legacy</html>'
                return self.public_read(path, mime)
            with self.subTest(lang=lang), patch.object(entry, 'read', side_effect=read):
                with self.assertRaisesRegex(ValueError, 'Wrong catalogue content'):
                    entry.wait(self.data, 0, full_catalogue=True)

    def test_catalogue_removal_needs_a_definitive_missing_response(self):
        path = '/problems/removed/?lang=en'
        for code in (404, 410, 503):
            error = HTTPError(entry.URL + path, code, 'Test response', None, None)
            with self.subTest(code=code), patch.object(entry, 'read', side_effect=error):
                if code == 503:
                    with self.assertRaises(HTTPError):
                        entry.check_catalogue({path: None})
                else:
                    entry.check_catalogue({path: None})
