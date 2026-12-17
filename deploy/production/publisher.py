"""Installed production worker. Pull only public metadata and data, never PR code."""
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from http.client import IncompleteRead
from urllib.error import HTTPError, URLError
from urllib.request import Request

import assets
import promote
from assets import cdn, require

REPO = 'Goldbach-Proofs/goldbach-frontend'
API = 'https://api.github.com/repos/' + REPO
WORKFLOW = '.github/workflows/frontend.yml'
RECENT_RUNS = '/actions/workflows/frontend.yml/runs?per_page=30'
BUCKET = 'goldbach-web'
ENDPOINT = 'oss-cn-beijing.aliyuncs.com'
STAMP = Path('/state/verified.json')


def retry_read(load, *args):
    for delay in (1, 3, None):
        try:
            return load(*args)
        except HTTPError as exc:
            if exc.code not in (500, 502, 503, 504) or not delay:
                raise
        except (URLError, TimeoutError, ConnectionError, IncompleteRead):
            if not delay:
                raise
        time.sleep(delay)


def _read_json(url):
    headers = {'User-Agent': 'Goldbach-Asset-Publisher/2', 'Cache-Control': 'no-cache'}
    with cdn.urlopen(Request(url, headers=headers), timeout=20) as res:
        if url.startswith(API + '/'):
            print(f"GitHub {url[len(API):]} HTTP {res.status} date={res.headers.get('Date')} "
                  f"remaining={res.headers.get('X-RateLimit-Remaining')}", flush=True)
        require(res.status == 200 and res.url == url, 'Metadata fetch failed')
        body = res.read(2_000_001)
    require(len(body) <= 2_000_000, 'Oversized response')
    return json.loads(body)


def get(url):
    return retry_read(_read_json, url)


def api(path):
    # Anonymous responses can replay the previous poll even with no-cache.
    # Keep identical requests within the minute shareable, with no extra calls.
    separator = '&' if '?' in path else '?'
    return get(f'{API}{path}{separator}poll_minute={int(time.time()) // 60}')


def release_source(run):
    return (run['path'] == WORKFLOW
            and run['repository']['full_name'] == REPO
            and (run.get('head_repository') or {}).get('full_name') == REPO
            and (run['event'], run['head_branch']) in [('pull_request', 'dev'), ('push', 'main')]
            and re.fullmatch('[0-9a-f]{40}', run['head_sha']) is not None)


def eligible(run):
    return release_source(run) and run['status'] == 'in_progress' and not run.get('conclusion')


def check_ref(run, number, *, before_write=False):
    # A second check in the same minute must not reuse the admission response.
    query = '?phase=write' if before_write else ''
    if run['event'] == 'pull_request':
        require(number > 0, 'Missing production PR number')
        pr = api(f'/pulls/{number}' + query)
        require(pr['state'] == 'open' and not pr['draft']
                and pr['author_association'] in ('MEMBER', 'OWNER', 'COLLABORATOR')
                and pr['head']['repo']['full_name'] == pr['base']['repo']['full_name'] == REPO
                and pr['head']['ref'] == 'dev' and pr['head']['sha'] == run['head_sha']
                and pr['base']['ref'] == 'main', 'Not an active dev to main release PR')
    else:
        require(number == 0 and api('/git/ref/heads/main' + query)['object']['sha'] == run['head_sha'],
                'main advanced')


def candidate(run):
    require(eligible(run), 'Untrusted workflow')
    path = f"/actions/runs/{int(run['id'])}"
    jobs = {j['name']: j for j in api(path + '/jobs?filter=latest&per_page=100')['jobs']
            if j['head_sha'] == run['head_sha']}

    def state(name):
        job = jobs.get(name, {})
        return job.get('conclusion') or job.get('status', 'missing')

    checks, plan, readback = map(state, ('frontend/checks', 'production/plan', 'production/cdn-readback'))
    print(f"Run {run['id']} checks={checks} plan={plan} readback={readback}", flush=True)
    if checks != 'success' or plan != 'success':
        print(f"Wait/skip run {run['id']}: required jobs not successful", flush=True)
        return None
    if run['event'] == 'push' and readback == 'success':
        if state('production/entry') == 'success' and state('production/live') in ('queued', 'pending', 'in_progress'):
            def confirm():
                check_ref(run, 0, before_write=True)
                current = api(path + '?phase=entry')
                require(eligible(current) and all(current[k] == run[k] for k in
                        ('id', 'run_attempt', 'event', 'head_branch', 'head_sha')), 'Main workflow changed')

            promote.main_entry(run, api, get, confirm)
        else:
            print(f"Wait/skip main entry={state('production/entry')} live={state('production/live')}", flush=True)
        return None
    # The plan artifact is the handoff. The consumer may still be queued or unlisted.
    if readback not in ('missing', 'queued', 'pending', 'in_progress'):
        print(f"Skip run {run['id']}: readback={readback}", flush=True)
        return None
    tags = [re.fullmatch(r'production-([0-9]+)-([0-9a-f]{64})', a['name'])
            for a in api(path + '/artifacts')['artifacts'] if not a['expired']
            and a['workflow_run']['id'] == run['id']
            and a['workflow_run']['head_sha'] == run['head_sha']]
    tags = [tag for tag in tags if tag]
    if not tags:
        print(f"Wait run {run['id']}: matching plan artifact not visible", flush=True)
        return None
    require(len(tags) == 1, 'Expected one CI asset inventory')
    number, bundle = tags[0].groups()
    check_ref(run, int(number))
    return int(number), bundle


def staged(bundle, required_sha):
    item = api('/contents/release.json?ref=staging-dist')
    require(item['path'] == 'release.json' and item['encoding'] == 'base64'
            and 0 < item['size'] <= 200000, 'Invalid staging manifest')
    data = json.loads(base64.b64decode(''.join(item['content'].splitlines()), validate=True))
    receipt = get('https://staging.goldbach.tech/__staging/frontend.json')
    require(data['branch'] == receipt['branch'] == 'dev' and receipt['environment'] == 'staging'
            and data['frontend_revision'] == receipt['frontend_revision']
            and (not required_sha or required_sha == data['frontend_revision'])
            and data['run_id'] == receipt['run_id']
            and cdn.base(data['cdn']) == receipt['cdn_base'], 'Build differs from live staging')
    record = assets.plan(data['files'], data['cdn'])
    require(record['bundle'] == bundle, 'Production plan differs from live staging')
    require(len(record['files']) == receipt['cdn_objects'], 'Staging count mismatch')
    jobs = api(f"/actions/runs/{int(data['run_id'])}/jobs")['jobs']
    passed = {job['name'] for job in jobs if job['head_sha'] == data['frontend_revision']
              and job['head_branch'] == 'dev' and job['conclusion'] == 'success'}
    missing = {'frontend/checks', 'staging/publish', 'staging/health'} - passed
    if missing:
        print(f"Wait for staging run {data['run_id']}: {sorted(missing)} not successful", flush=True)
        return None
    return record


def collect(record):
    assets.validate(record)
    source = cdn.base({'bundle': record['source_bundle']})
    def fetch(name):
        url = source + name
        _, body = retry_read(cdn.fetch, url)
        require(0 < len(body) and assets.digest(body) == record['files'][name],
                'Staging object mismatch')
        return body
    content = {}
    total = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name, body in zip(record['files'], pool.map(fetch, record['files'])):
            total += len(body)
            require(total <= assets.LIMIT, 'Oversized asset set')
            content[name] = body
    return content


def client():
    import alibabacloud_oss_v2 as oss
    require(os.environ.get('GOLDBACH_OSS_BUCKET') == BUCKET
            and os.environ.get('GOLDBACH_CDN_BASE_URL', '').rstrip('/') == cdn.HOST
            and os.environ.get('GOLDBACH_OSS_ENDPOINT', '').removeprefix('https://').rstrip('/')
            in (ENDPOINT, 'oss-cn-beijing-internal.aliyuncs.com'), 'Wrong OSS destination')
    cfg = oss.config.load_default()
    cfg.region, cfg.endpoint = 'cn-beijing', 'https://' + ENDPOINT
    cfg.credentials_provider = oss.credentials.EnvironmentVariableCredentialsProvider()
    cfg.enabled_redirect = False
    cfg.connect_timeout, cfg.readwrite_timeout = 6, 25
    return oss.Client(cfg)


def put(oss_client, bundle, name, body):
    import alibabacloud_oss_v2 as oss
    key = assets.production_key(bundle, name)
    require(key.startswith('assets/site/prod/'), 'Wrong OSS prefix')
    request = oss.PutObjectRequest(bucket=BUCKET, key=key, body=body,
        content_type=cdn.MIME[Path(name).suffix], cache_control=assets.CACHE,
        content_md5=base64.b64encode(hashlib.md5(body, usedforsecurity=False).digest()).decode(),
        forbid_overwrite=True)
    try:
        response = oss_client.put_object(request)
    except (oss.exceptions.OperationError, oss.exceptions.ServiceError) as exc:
        error = exc.unwrap() if isinstance(exc, oss.exceptions.OperationError) else exc
        status = getattr(error, 'status_code', None)
        if status == 409 and getattr(error, 'code', None) == 'FileAlreadyExists':
            return False
        raise RuntimeError(f'Production PutObject failed (HTTP {status})') from None
    require(response.status_code == 200, 'Unexpected PutObject response')
    return True


def publish(record, content):
    assets.validate(record)
    require(content.keys() == record['files'].keys() and all(
        assets.digest(data) == record['files'][name] for name, data in content.items()),
        'Unverified content')
    oss_client = client()
    def upload(name):
        return put(oss_client, record['bundle'], name, content[name])
    remaining = iter(sorted(content))
    written = 0
    for name in remaining:
        if upload(name):
            with ThreadPoolExecutor(max_workers=4) as pool:
                written = 1 + sum(pool.map(upload, remaining))
            break
    print(f'Production PUT: {written} written, {len(content) - written} already present', flush=True)
    return written


def process(run):
    previous = json.loads(STAMP.read_text()) if STAMP.exists() else {}
    # A main run still has an independent entry step after successful asset verification.
    if run['event'] != 'push' and (previous.get('run_id'), previous.get('attempt'), previous.get('revision')) == (
            run['id'], run['run_attempt'], run['head_sha']):
        print(f"Skip run {run['id']} attempt {run['run_attempt']}: already verified", flush=True)
        return
    request = candidate(run)
    if not request:
        return
    number, bundle = request
    print(f"Checking run {run['id']}, PR {number}, {run['head_sha']}, {bundle}", flush=True)
    if previous.get('bundle') == bundle:
        # A main merge normally reuses a PR bundle. Always re-read it.
        record = previous['record']
        require(record['bundle'] == bundle, 'Receipt mismatch')
        written = 0
    else:
        record = staged(bundle, run['head_sha'] if number else None)
        if not record:
            return
        content = collect(record)
        check_ref(run, number, before_write=True)
        current = api(f"/actions/runs/{int(run['id'])}")
        if not eligible(current) or any(current[key] != run[key] for key in
                                        ('id', 'run_attempt', 'event', 'head_branch', 'head_sha')):
            print(f"Skip run {run['id']}: workflow stopped or changed before PUT", flush=True)
            return
        written = publish(record, content)
    report = assets.verify(record, wait=90)
    tmp = STAMP.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(bundle=bundle, run_id=run['id'], revision=run['head_sha'],
                                   attempt=run['run_attempt'], pr=number, written=written,
                                   record=record, report=report)) + '\n')
    tmp.replace(STAMP)
    print(f"Verified run {run['id']} attempt {run['run_attempt']}, written={written}", flush=True)


def poll():
    # The repo-wide in_progress search can lag the workflow and jobs endpoints.
    runs = api(RECENT_RUNS)['workflow_runs']
    active = [run for run in runs if eligible(run)]
    latest = [f"{r['id']}:{r.get('conclusion') or r['status']}" for r in runs if release_source(r)]
    print(f"Poll: {len(runs)} recent frontend runs, {len(active)} eligible, "
          f"latest release runs={latest[:3]}", flush=True)
    if not active:
        promote.refresh_catalogue(get)
    for run in active:
        process(run)


def main():
    if sys.argv[1:] == ['--check']:
        # No write or credential output. Exercise GitHub and installed runtime support.
        client()
        api(RECENT_RUNS)
        print('Publisher runtime ready')
        return
    require(len(sys.argv) == 1, 'Unexpected arguments')
    poll()


if __name__ == '__main__':
    try:
        main()
    except HTTPError as error:
        sys.exit(f"Production publisher stopped: HTTP {error.code}, "
                 f"remaining={error.headers.get('X-RateLimit-Remaining')}")
    except (ValueError, RuntimeError) as error:
        sys.exit(str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__)
    except Exception as error:
        sys.exit('Production publisher stopped: ' + type(error).__name__)
