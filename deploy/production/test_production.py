from email.message import Message
import io
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch
from urllib.error import URLError

import assets
import publisher as worker


class ProductionTests(unittest.TestCase):
    def setUp(self):
        self.name = 'assets/site-abc.js'
        self.body = b'const release = 1'
        self.files = {self.name: assets.digest(self.body)}
        self.spec = assets.cdn.plan(self.files, list(self.files))
        self.plan = assets.plan(self.files, self.spec)
        self.bundle = self.spec['bundle']
        self.repo = {'full_name': worker.REPO}
        self.run = dict(path=worker.WORKFLOW, head_sha='c'*40, head_branch='dev',
                        status='in_progress', head_repository=self.repo,
                        repository=self.repo, event='pull_request', id=21)
        self.pr = dict(state='open', draft=False, author_association='MEMBER',
                       head=dict(ref='dev', sha='c'*40, repo=self.repo), base=dict(ref='main', repo=self.repo))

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

    def test_jobs_and_artifact_are_scoped_to_the_run(self):
        jobs = [dict(head_sha=self.run['head_sha'], name=n, conclusion='success', status='completed')
                for n in ('frontend/checks', 'production/plan')]
        jobs.append(dict(head_sha=self.run['head_sha'], name='production/cdn-readback', status='in_progress'))
        artifact = dict(name='production-12-' + self.bundle, expired=False)
        with patch.object(worker, 'api', side_effect=[dict(jobs=jobs),dict(artifacts=[artifact]),self.pr]):
            self.assertEqual(worker.candidate(self.run), (12,self.bundle))
        jobs[0]['head_sha'] = 'a'*40
        with patch.object(worker, 'api', return_value=dict(jobs=jobs)):
            self.assertIsNone(worker.candidate(self.run))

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
            fetch.assert_called_once_with(assets.cdn.HOST+'/assets/site/staging/'+self.bundle+'/'+self.name)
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
