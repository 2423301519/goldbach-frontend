import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { atlasLoader } from '../src/js/atlas-data.mjs'
import { AtlasBusyError, atlasDescriptor } from '../src/js/atlas-cdn.mjs'

const site = 'https://static.goldbach.tech/assets/site/prod/atlas/v1/'
const origin = '/api/atlas?sha256='
const source = Array.from({ length: 9 }, (_, i) => ({
  id: 'L' + i,
  route: 'prime',
  program: 'foundation',
  role: 'lemma',
  parents: i ? ['L0'] : [],
}))
source[8].originId = 'L1'

function fixture(t) {
  const files = new Map()
  function put(data) {
    const bytes = gzipSync(JSON.stringify(data))
    const hash = createHash('sha256').update(bytes).digest('hex')
    files.set(site + hash + '.gz', bytes)
    files.set(origin + hash, bytes)
    return hash
  }
  const atlas = {
    v: 1,
    environment: 'production',
    count: source.length,
    core: put(source),
    en: put(source.map((n) => 'Lemma ' + n.id)),
    zh: put(source.map((n) => '引理' + n.id)),
    proofs: 'AQE=', // indices 0 and 8
  }
  const counts = { published: source.length, accepted: 2 }
  const calls = []
  const fallback = { manifest_sha256: 'f'.repeat(64), nodes: [{ id: 'local' }] }
  const loader = atlasLoader(async () => fallback)
  const load = (overrides = {}) => loader({ atlas, counts, lang: 'zh', ...overrides })
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    if (url.startsWith('api/catalogue-status?'))
      return Response.json({ manifest_sha256: fallback.manifest_sha256, proved: [0] })
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, url.startsWith(origin) ? 'same-origin' : 'omit')
    const bytes = files.get(url)
    if (typeof bytes === 'number') return new Response(null, { status: bytes })
    return bytes ? new Response(bytes) : new Response(null, { status: 404 })
  })
  return { load, atlas, calls, put, files, fetch }
}

test('verified files replace catalogue and page calls, and a new proof bitmap reuses both downloads', async (t) => {
  const { atlas, calls, load, put } = fixture(t)
  const first = await load()
  assert.deepEqual(calls, [site + atlas.core + '.gz', site + atlas.zh + '.gz'])
  assert.deepEqual(first[8], { ...source[8], text: '引理L8', proved: true })
  assert.deepEqual(
    first.filter((n) => n.proved).map((n) => n.id),
    ['L0', 'L8'],
  )
  const changed = await load({ atlas: { ...atlas, proofs: 'BgA=' } })
  assert.deepEqual(
    changed.filter((n) => n.proved).map((n) => n.id),
    ['L1', 'L2'],
  )
  assert.equal(calls.length, 2)
  const english = await load({ lang: 'en' })
  assert.equal(english[8].text, 'Lemma L8')
  assert.equal(calls.at(-1), site + atlas.en + '.gz')
  assert.equal(calls.length, 3)
  const core = put([{ ...source[0], id: 'new' }, ...source.slice(1)])
  const replaced = await load({ atlas: { ...atlas, core } })
  assert.equal(calls.at(-1), site + core + '.gz')
  assert.equal(calls.length, 4)
  assert.equal(replaced[0].id, 'new')
  assert.ok(!replaced.some((row) => row.id === 'L0'))
})

test('a corrupt CDN layer tries only that hash at the origin and briefly skips the unhealthy CDN', async (t) => {
  const { load, atlas, calls, files, put } = fixture(t)
  atlas.origin = true
  const now = t.mock.method(Date, 'now', () => 1000)
  files.set(site + atlas.zh + '.gz', gzipSync('wrong bytes'))
  const rows = await load()
  assert.equal(rows[8].text, '引理L8')
  assert.deepEqual(calls, [site + atlas.core + '.gz', site + atlas.zh + '.gz', origin + atlas.zh])
  assert.equal((await load({ lang: 'en' }))[8].text, 'Lemma L8')
  assert.equal(calls.at(-1), origin + atlas.en)
  now.mock.mockImplementation(() => 32000)
  atlas.en = put(source.map((n) => 'New ' + n.id))
  assert.equal((await load({ lang: 'en' }))[8].text, 'New L8')
  assert.equal(calls.at(-1), site + atlas.en + '.gz')
  assert.equal(calls.length, 5)
})

test('origin-only receipts do not probe the CDN and reuse the same files after publication', async (t) => {
  const { load, atlas, calls } = fixture(t)
  assert.equal(atlasDescriptor({ atlas_origin: atlas }), null)
  atlas.origin = true
  const pending = atlasDescriptor({ atlas_origin: atlas })
  assert.equal((await load({ atlas: pending }))[0].id, 'L0')
  assert.equal(atlasDescriptor({ atlas, atlas_origin: pending }), atlas)
  await load()
  assert.deepEqual(calls, [origin + atlas.core, origin + atlas.zh])
})

test('a CDN timeout leaves a fresh signal for the matching origin file', async (t) => {
  const { load, atlas, fetch, files } = fixture(t)
  atlas.origin = true
  const timeout = new AbortController()
  t.mock.method(AbortSignal, 'timeout', (ms) => (ms === 3000 ? timeout.signal : new AbortController().signal))
  const urls = []
  fetch.mock.mockImplementation((url, { signal }) => {
    urls.push(url)
    signal.throwIfAborted()
    if (url.startsWith(origin)) return Promise.resolve(new Response(files.get(url)))
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  const pending = load()
  timeout.abort()
  assert.equal((await pending)[8].text, '引理L8')
  assert.deepEqual(urls.slice(2).sort(), [origin + atlas.core, origin + atlas.zh].sort())
})

test('a busy origin stops the legacy fallback even if the sibling file also failed', async (t) => {
  const { load, atlas, calls, files } = fixture(t)
  atlas.origin = true
  files.set(site + atlas.core + '.gz', 502)
  files.set(site + atlas.zh + '.gz', 502)
  files.delete(origin + atlas.core)
  for (const status of [429, 500, 502, 503, 504]) {
    files.set(origin + atlas.zh, status)
    await assert.rejects(load(), AtlasBusyError)
  }
  assert.ok(calls.every((url) => url.startsWith(site) || url.startsWith(origin)))
  files.set(origin + atlas.zh, gzipSync('mismatching bytes'))
  assert.deepEqual(await load(), [{ id: 'local', proved: true }])
  assert.ok(calls.at(-1).startsWith('api/catalogue-status?'))
})

test('an origin timeout never starts the expensive dynamic fallback', async (t) => {
  const { atlas, load, fetch } = fixture(t)
  const desc = atlasDescriptor({ atlas_origin: { ...atlas, origin: true } })
  fetch.mock.mockImplementation(async () => {
    throw new DOMException('deadline', 'TimeoutError')
  })
  await assert.rejects(load({ atlas: desc }), AtlasBusyError)
  assert.equal(fetch.mock.callCount(), 2)
})

test('concurrent consumers share origin files, cancelling one keeps the others live', async (t) => {
  const { load, atlas, calls } = fixture(t)
  atlas.origin = true
  const pending = atlasDescriptor({ atlas_origin: atlas })
  const controller = new AbortController()
  const a = load({ atlas: pending, signal: controller.signal })
  const b = load({ atlas: pending, signal: new AbortController().signal })
  controller.abort()
  await assert.rejects(a, { name: 'AbortError' })
  assert.equal((await b)[8].text, '引理L8')
  assert.deepEqual(calls, [origin + atlas.core, origin + atlas.zh])
})

test('invalid versions, paths, counts or proof bits fall back before fetching CDN files', async (t) => {
  const { load, atlas, calls } = fixture(t)
  for (const patch of [
    { v: 2 },
    { environment: 'prod' },
    { environment: 'other' },
    { core: '../invalid' },
    { count: 10 },
    { proofs: 'AQ==' },
    { proofs: 'AAE=' },
    { proofs: 'AQA=' },
    { proofs: 'AQI=' },
    { proofs: '****' },
  ]) {
    assert.deepEqual(await load({ atlas: { ...atlas, ...patch } }), [{ id: 'local', proved: true }])
  }
  assert.ok(calls.every((url) => url.startsWith('api/catalogue-status?')))
})

test('CDN failures and malformed files never replace the fallback index or poison the cache', async (t) => {
  const { load, atlas, put, files } = fixture(t)
  const core = site + atlas.core + '.gz'
  const good = files.get(core)
  files.set(core, gzipSync(JSON.stringify(source.slice().reverse())))
  assert.equal((await load())[0].id, 'local')
  files.set(core, good)
  for (const patch of [
    { zh: 'e'.repeat(64) },
    { zh: put(['truncated']) },
    { zh: put(source.map(() => false)) },
    { core: put([...source.slice(0, 8), source[0]]) },
    { core: put([{ ...source[0], parents: 'not-an-array' }, ...source.slice(1)]) },
  ]) {
    assert.equal((await load({ atlas: { ...atlas, ...patch } }))[0].id, 'local')
  }
  assert.equal((await load())[0].id, 'L0')
})

test('cancelling CDN loads aborts both transfers without starting the compatibility path', async (t) => {
  const { atlas, fetch, load } = fixture(t)
  atlas.origin = true
  const request = new AbortController()
  const transfers = []
  fetch.mock.mockImplementation(
    (_url, { signal }) =>
      new Promise((_, reject) => {
        transfers.push(signal)
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  const pending = load({ signal: request.signal })
  assert.equal(transfers.length, 2)
  request.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(transfers.length, 2)
  assert.ok(transfers.every((s) => s.aborted))
})
