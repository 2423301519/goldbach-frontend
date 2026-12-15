import base64
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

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
        self.assertEqual(len(pages), 12)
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
