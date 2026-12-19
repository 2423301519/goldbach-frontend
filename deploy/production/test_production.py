from email.message import Message
import base64
import gzip
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import URLError

import assets
import entry
import publisher as worker


class ProductionTests(unittest.TestCase):
    def setUp(self):
        self.name = 'assets/site-abc.js'
        self.body = b'const release = 1'
        self.files = {self.name: assets.digest(self.body)}
        self.spec = assets.cdn.plan(self.files, list(self.files))
        self.plan = assets.plan(self.files, self.spec)
        self.bundle = self.plan['bundle']
        self.repo = {'full_name': worker.REPO}
        self.run = dict(path=worker.WORKFLOW, head_sha='c'*40, head_branch='dev',
                        status='in_progress', head_repository=self.repo,
                        repository=self.repo, event='pull_request', id=21, run_attempt=1)
        self.pr = dict(state='open', draft=False, author_association='MEMBER',
                       head=dict(ref='dev', sha='c'*40, repo=self.repo), base=dict(ref='main', repo=self.repo))
        self.jobs = [dict(head_sha=self.run['head_sha'], name=n, conclusion='success', status='completed')
                     for n in ('frontend/checks', 'production/plan')]
        self.artifact = dict(name='production-12-' + self.bundle, expired=False,
                             workflow_run=dict(id=21, head_sha=self.run['head_sha']))
        state = tempfile.TemporaryDirectory()
        self.addCleanup(state.cleanup)
        stamp = patch.object(worker, 'STAMP', Path(state.name) / 'verified.json')
        stamp.start()
        self.addCleanup(stamp.stop)

    def test_production_api_metadata_negotiates_gzip_and_accepts_identity(self):
        path = '/api/frontend/problems?lang=zh'
        raw = b'{"items":[]}'
        for encoding in ('gzip', None):
            for read in (lambda: json.loads(entry.read(path, 'application/json')),
                         lambda: worker.get(assets.ORIGIN + path)):
                response = self.response(gzip.compress(raw) if encoding else raw)
                response.url = assets.ORIGIN + path
                response.headers.replace_header('Content-Type', 'application/json')
                if encoding:
                    response.headers['Content-Encoding'] = encoding
                with patch.object(assets.cdn, 'urlopen', return_value=response) as opener:
                    self.assertEqual(read(), {'items': []})
                    req = opener.call_args.args[0]
                    self.assertEqual(req.get_header('Accept-encoding'), 'gzip')
                    self.assertEqual(req.get_header('Cache-control'), 'no-cache')

    def test_live_html_requires_gzip_and_keeps_no_store_check(self):
        html = b'<html>entry</html>'
        for cache in ('no-store', 'public'):
            response = self.response(gzip.compress(html))
            response.url = assets.ORIGIN + '/?lang=zh'
            response.headers.replace_header('Content-Type', 'text/html')
            response.headers.replace_header('Cache-Control', cache)
            response.headers['Content-Encoding'] = 'gzip'
            with patch.object(assets.cdn, 'urlopen', return_value=response) as opener:
                if cache == 'no-store':
                    self.assertEqual(entry.read('/?lang=zh', 'text/html'), html)
                else:
                    with self.assertRaises(ValueError):
                        entry.read('/?lang=zh', 'text/html')
                self.assertEqual(opener.call_args.args[0].get_header('Accept-encoding'), 'gzip')
        self.assertIsNone(assets.metadata_request(worker.API + '/actions/runs', 'test').get_header('Accept-encoding'))

    def test_metadata_rejects_invalid_or_oversized_compressed_data(self):
        for encoding, body in [('gzip', gzip.compress(b'a' * 2_000_001)),
                               ('gzip', gzip.compress(b'{}')[:-1]), ('br', b'{}')]:
            response = self.response(body)
            response.url = assets.ORIGIN + '/api/frontend/problems?lang=en'
            response.headers.replace_header('Content-Type', 'application/json')
            response.headers['Content-Encoding'] = encoding
            with patch.object(assets.cdn, 'urlopen', return_value=response), self.assertRaises(ValueError):
                entry.read('/api/frontend/problems?lang=en', 'application/json')

    def test_production_binds_headers_and_staging_bytes(self):
        self.assertEqual(self.plan['source_bundle'], self.spec['bundle'])
        self.assertNotEqual(self.bundle, self.spec['bundle'])
        for change in (patch.object(assets, 'CACHE', 'public'),
                       patch.dict(assets.cdn.MIME, {'.js': 'application/javascript'})):
            with change:
                self.assertNotEqual(assets.plan(self.files, self.spec)['bundle'], self.bundle)
                with self.assertRaises(ValueError):
                    assets.validate(self.plan)
        for key in ('source_bundle', 'bundle'):
            with self.assertRaises(ValueError):
                assets.validate(dict(self.plan, **{key: '0'*64}))

    def test_public_metadata_changes_cache_key_without_extra_calls(self):
        with patch.object(worker, 'get', return_value=self.pr) as get, \
                patch.object(worker.time, 'time', side_effect=[60, 240, 241, 242]):
            worker.api(worker.RECENT_RUNS)
            worker.api(worker.RECENT_RUNS)
            worker.check_ref(self.run, 12)
            worker.check_ref(self.run, 12, before_write=True)
            self.assertEqual([c.args[0] for c in get.call_args_list], [
                worker.API + worker.RECENT_RUNS + '&poll_minute=1',
                worker.API + worker.RECENT_RUNS + '&poll_minute=4',
                worker.API + '/pulls/12?poll_minute=4',
                worker.API + '/pulls/12?phase=write&poll_minute=4'])

    def test_only_public_objects_in_immutable_namespace(self):
        self.assertEqual(assets.production_key(self.bundle, self.name),
                         'assets/site/prod/' + self.bundle + '/' + self.name)
        for n in ('index.html', 'assets/admin-j.js', 'assets/site/staging/a.js',
                  '../leak.js', 'assets/../x.js', 'assets/foo.js.map', 'preferences.js'):
            with self.subTest(n=n), self.assertRaises(ValueError):
                assets.production_key(self.bundle, n)
        with self.assertRaises(ValueError):
            assets.production_key('a'*64 + '/..', self.name)
        with self.assertRaises(ValueError):
            assets.plan(self.files, dict(self.spec, bundle='0'*64))

    def test_ignore_forks_and_unrelated_branches(self):
        self.assertTrue(worker.eligible(self.run))
        self.assertTrue(worker.eligible(dict(self.run, event='push', head_branch='main')))
        for delta in [dict(event='push'), dict(head_repository={'full_name': 'outside/repo'}),
                      dict(head_branch='other'), dict(status='completed'), dict(path='other.yml')]:
            self.assertFalse(worker.eligible(dict(self.run, **delta)))

    def test_pr_must_match_reviewed_branches_and_revision(self):
        with patch.object(worker, 'api', return_value=self.pr):
            worker.check_ref(self.run, 12)
        for delta in [dict(draft=True), dict(state='closed'), dict(author_association='NONE'),
                      dict(head=dict(self.pr['head'], sha='e'*40)), dict(base=dict(self.pr['base'],ref='dev'))]:
            with patch.object(worker, 'api', return_value=dict(self.pr, **delta)), self.assertRaises(ValueError):
                worker.check_ref(self.run, 12)

    def test_main_must_still_be_at_expected_commit(self):
        with patch.object(worker, 'api', return_value={'object': {'sha': 'a'*40}}), self.assertRaises(ValueError):
            worker.check_ref(dict(self.run,event='push',head_branch='main'), 0)

    def test_plan_can_precede_readback_but_not_failed_or_cancelled_jobs(self):
        for status in (None, 'queued', 'pending', 'in_progress', 'completed', 'waiting'):
            jobs = self.jobs.copy()
            if status:
                jobs.append(dict(head_sha=self.run['head_sha'], name='production/cdn-readback',
                                 status=status, conclusion='cancelled' if status == 'completed' else None))
            with self.subTest(status=status), patch.object(worker, 'api', side_effect=[
                    dict(jobs=jobs), dict(artifacts=[self.artifact]), self.pr]):
                expected = None if status in ('completed', 'waiting') else (12, self.bundle)
                self.assertEqual(worker.candidate(self.run), expected)
        for change in (dict(head_sha='a'*40), dict(conclusion='failure'),
                       dict(status='in_progress', conclusion=None)):
            with patch.object(worker, 'api', return_value=dict(jobs=[
                    self.jobs[0], dict(self.jobs[1], **change)])):
                self.assertIsNone(worker.candidate(self.run))

    def test_requires_one_visible_matching_inventory(self):
        for artifacts in ([], [dict(self.artifact, expired=True)],
                          [dict(self.artifact, workflow_run=dict(id=22, head_sha=self.run['head_sha']))],
                          [dict(self.artifact, workflow_run=dict(id=21, head_sha='a'*40))]):
            with patch.object(worker, 'api', side_effect=[dict(jobs=self.jobs), dict(artifacts=artifacts)]):
                self.assertIsNone(worker.candidate(self.run))
        with patch.object(worker, 'api', side_effect=[
                dict(jobs=self.jobs), dict(artifacts=[self.artifact]*2)]), self.assertRaises(ValueError):
            worker.candidate(self.run)

    def test_poll_waits_for_plan_then_publishes_once_without_readback_status(self):
        runs = {'workflow_runs': [dict(self.run, head_repository=None), dict(self.run, event='push'),
                                  dict(self.run, status='completed'), self.run]}
        replies = [runs, dict(jobs=self.jobs[:1]), runs, dict(jobs=self.jobs),
                   dict(artifacts=[self.artifact]), self.pr, self.pr, self.run, runs]
        with patch.object(worker, 'api', side_effect=replies) as api, \
                patch.object(worker, 'staged', return_value=self.plan) as staged, \
                patch.object(assets.cdn, 'fetch', return_value=('text/javascript', self.body)), \
                patch.object(worker, 'publish', return_value=1) as publish, \
                patch.object(assets, 'verify', return_value={}) as verify:
            worker.poll()
            publish.assert_not_called()
            self.assertFalse(worker.STAMP.exists())
            worker.poll()
            worker.poll()
            self.assertEqual(api.call_args_list[0].args[0], worker.RECENT_RUNS)
            self.assertNotIn('status=', worker.RECENT_RUNS)
            staged.assert_called_once_with(self.bundle, self.run['head_sha'])
            publish.assert_called_once_with(self.plan, {self.name: self.body})
            verify.assert_called_once()
            self.assertEqual(json.loads(worker.STAMP.read_text())['written'], 1)

    def test_no_write_if_workflow_is_superseded(self):
        for delta in (dict(status='completed'), dict(head_sha='e'*40), dict(run_attempt=2)):
            with patch.object(worker, 'candidate', return_value=(12, self.bundle)), \
                    patch.object(worker, 'staged', return_value=self.plan), \
                    patch.object(worker, 'collect'), patch.object(worker, 'publish') as publish, \
                    patch.object(worker, 'api', side_effect=[self.pr, dict(self.run, **delta)]):
                worker.process(self.run)
                publish.assert_not_called()
                self.assertFalse(worker.STAMP.exists())

    def test_staging_must_match_production_plan_and_health(self):
        data = dict(files=self.files, cdn=self.spec, branch='dev', run_id=123,
                    frontend_revision=self.run['head_sha'])
        body = json.dumps(data).encode()
        item = dict(path='release.json', encoding='base64', size=len(body),
                    content=base64.b64encode(body).decode())
        receipt = dict(data, environment='staging', cdn_objects=1, cdn_base=assets.cdn.base(self.spec))
        jobs = [dict(name=n, head_branch='dev', head_sha=self.run['head_sha'], conclusion='success')
                for n in ('frontend/checks', 'staging/publish', 'staging/health')]
        with patch.object(worker, 'get', return_value=receipt), patch.object(worker, 'api', side_effect=[
                item, dict(jobs=jobs[:-1]), item, dict(jobs=jobs), item]):
            self.assertIsNone(worker.staged(self.bundle, self.run['head_sha']))
            self.assertEqual(worker.staged(self.bundle, self.run['head_sha']), self.plan)
            with self.assertRaises(ValueError):
                worker.staged(self.spec['bundle'], self.run['head_sha'])

    def test_drift_does_not_open_a_writer(self):
        with patch.object(worker, 'client') as open_client:
            with self.assertRaises(ValueError):
                worker.publish(self.plan,{self.name:b'changed'})
            with self.assertRaises(ValueError):
                worker.publish(self.plan,{self.name:self.body,'admin/index.html':b'no'})
            open_client.assert_not_called()

    def test_source_bytes_must_be_staged(self):
        with patch.object(assets.cdn, 'fetch', return_value=('text/javascript',self.body)) as fetch:
            self.assertEqual(worker.collect(self.plan),{self.name:self.body})
            fetch.assert_called_once_with(assets.cdn.HOST+'/assets/site/staging/'+self.spec['bundle']+'/'+self.name)
        with patch.object(assets.cdn,'fetch',return_value=('text/javascript',b'wrong')), self.assertRaises(ValueError):
            worker.collect(self.plan)

    def test_transient_read_failure_recovers_without_retrying_bad_content(self):
        with patch.object(worker.time, 'sleep'), patch.object(
                assets.cdn, 'fetch', side_effect=[URLError('temporary'), ('text/javascript', self.body)]):
            self.assertEqual(worker.collect(self.plan), {self.name: self.body})
        with patch.object(assets.cdn, 'fetch', return_value=('text/javascript', b'wrong')) as fetch:
            with self.assertRaises(ValueError):
                worker.collect(self.plan)
            self.assertEqual(fetch.call_count, 1)

    def test_only_production_put_with_integrity_and_cache(self):
        client = MagicMock()
        client.put_object.return_value.status_code = 200
        sdk = MagicMock()
        with patch.dict(sys.modules, alibabacloud_oss_v2=sdk):
            self.assertTrue(worker.put(client,self.bundle,self.name,self.body))
        args = sdk.PutObjectRequest.call_args.kwargs
        self.assertEqual(args['bucket'],'goldbach-web')
        self.assertEqual(args['key'],'assets/site/prod/'+self.bundle+'/'+self.name)
        self.assertEqual(args['cache_control'],assets.CACHE)
        self.assertEqual(args['content_type'],'text/javascript')
        self.assertTrue(args['forbid_overwrite'])
        self.assertTrue(args['content_md5'])

    def test_oss_denial_is_not_deduplication(self):
        class Denial(Exception):
            status_code,code=403,'AccessDenied'
        client,sdk=MagicMock(),MagicMock()
        sdk.exceptions.ServiceError=Denial
        sdk.exceptions.OperationError=IOError
        client.put_object.side_effect=Denial('internal detail')
        with patch.dict(sys.modules,alibabacloud_oss_v2=sdk):
            with self.assertRaisesRegex(RuntimeError,'HTTP 403'):
                worker.put(client,self.bundle,self.name,self.body)
            Denial.status_code,Denial.code=409,'FileAlreadyExists'
            self.assertFalse(worker.put(client,self.bundle,self.name,self.body))

    def response(self, data=None):
        r=io.BytesIO(self.body if data is None else data)
        r.status=200
        r.url=assets.cdn.HOST+'/'+assets.production_key(self.bundle,self.name)
        r.headers=Message()
        r.headers['Content-Type']='text/javascript'
        r.headers['Access-Control-Allow-Origin']=assets.ORIGIN
        r.headers['Cache-Control']=assets.CACHE
        return r

    def test_readback_sends_production_origin_and_checks_response(self):
        with patch.object(assets.cdn,'urlopen',return_value=self.response()) as opener:
            rows=assets.verify(self.plan)['objects']
            self.assertEqual(rows[0]['sha256'],self.files[self.name])
            self.assertEqual(opener.call_args.args[0].get_header('Origin'),'https://www.goldbach.tech')
            self.assertEqual(opener.call_args.args[0].get_header('Accept-encoding'), 'identity')
        for key,value in [('Content-Type','text/html'),('Access-Control-Allow-Origin',assets.cdn.ORIGIN),
                          ('Cache-Control','no-store')]:
            r=self.response()
            r.headers.replace_header(key,value)
            with patch.object(assets.cdn,'urlopen',return_value=r),self.assertRaises(ValueError):
                assets.verify(self.plan)
        with patch.object(assets.cdn,'urlopen',return_value=self.response(b'wrong')),self.assertRaises(ValueError):
            assets.verify(self.plan)


if __name__ == '__main__':
    unittest.main()
