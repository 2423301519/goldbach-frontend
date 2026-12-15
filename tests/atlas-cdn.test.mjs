import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { AtlasDeltaError, atlasDescriptor, cdnAtlasLoader } from '../src/js/atlas-cdn.mjs'

const site = 'https://static.goldbach.tech/assets/site/prod/atlas/v1/'
const deltaUrl = '/api/atlas-delta?sha256='
const source = Array.from({ length: 9 }, (_, i) => ({
  id: 'L' + i,
  route: 'prime',
  program: 'foundation',
  role: 'lemma',
  parents: i ? ['L0'] : [],
}))
source[8].originId = 'L1'
const addition = (index, id) => ({ ...source[1], index, id, zh: '新增' + id, en: 'New ' + id })

function fixture(t) {
  const files = new Map()
  function put(data, delta = false) {
    const bytes = gzipSync(JSON.stringify(data))
    const hash = createHash('sha256').update(bytes).digest('hex')
    files.set(delta ? deltaUrl + hash : site + hash + '.gz', bytes)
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
    origin: true,
  }
  const calls = []
  const loader = cdnAtlasLoader()
  const load = ({ atlas: version = atlas, lang = 'zh', signal, counts } = {}) =>
    loader(version, counts ?? { published: version?.count, accepted: 2 }, lang, signal)
  const delta = (patch = [addition(1, 'N')]) => ({
    ...atlas,
    delta: put(patch, true),
    base_count: atlas.count,
    count: atlas.count + patch.length,
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    const bytes = files.get(url)
    if (typeof bytes === 'number') return new Response(null, { status: bytes })
    return bytes ? new Response(bytes) : new Response(null, { status: 404 })
  })
  return { load, atlas, calls, put, files, fetch, delta }
}

test('verified layers skip the API and a new proof bitmap reuses both downloads', async (t) => {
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
  const core = put([{ ...source[0], id: 'new' }, ...source.slice(1)])
  const replaced = await load({ atlas: { ...atlas, core } })
  assert.equal(calls.at(-1), site + core + '.gz')
  assert.equal(calls.length, 4)
  assert.equal(replaced[0].id, 'new')
})

test('missing, malformed and origin-only receipts issue no requests', async (t) => {
  const { load, atlas, calls, delta } = fixture(t)
  for (const overview of [{}, { atlas_origin: atlas }, { atlas: delta() }, { atlas_delta: atlas }]) {
    const version = atlasDescriptor(overview)
    assert.equal(version, null)
    await assert.rejects(load({ atlas: version }))
  }
  for (const patch of [
    { v: 2 },
    { environment: 'prod' },
    { core: '../invalid' },
    { count: 10 },
    { proofs: 'AQ==' },
    { proofs: 'AAE=' },
    { proofs: 'AQA=' },
    { proofs: 'AQI=' },
    { proofs: '****' },
    { delta: 'x' },
    { base_count: 1 },
    { delta: atlas.en, base_count: 9 },
    { delta: atlas.en, base_count: 0 },
    { delta: atlas.en, base_count: 1, count: 50, proofs: 'AwAAAAAAAA==' },
  ]) {
    await assert.rejects(
      load({
        atlas: { ...atlas, ...patch },
        counts: { published: patch.count === 50 ? 50 : 9, accepted: 2 },
      }),
    )
  }
  assert.deepEqual(calls, [])
})

test('CDN failure, including corrupt or incomplete layers, never starts a patch or full origin read', async (t) => {
  const { load, atlas, calls, files, put, delta } = fixture(t)
  const base = delta()
  const core = site + atlas.core + '.gz'
  const good = files.get(core)
  for (const bad of [404, 429, 500, 502, 503, 504, gzipSync('incorrect bytes')]) {
    files.set(core, bad)
    await assert.rejects(load({ atlas: base }))
  }
  files.set(core, good)
  for (const patch of [
    { zh: 'e'.repeat(64) },
    { zh: put(['truncated']) },
    { zh: put(source.map(() => false)) },
    { core: put([...source.slice(0, 8), source[0]]) },
    { core: put([{ ...source[0], parents: 'not-an-array' }, ...source.slice(1)]) },
  ]) {
    await assert.rejects(load({ atlas: { ...base, ...patch } }))
  }
  assert.ok(calls.length > 0 && calls.every((url) => url.startsWith(site)))
  assert.equal((await load())[0].id, 'L0')
})

test('a timed out CDN transfer does not fall back to any API', async (t) => {
  const { fetch, load, delta } = fixture(t)
  const deadline = new AbortController()
  t.mock.method(AbortSignal, 'timeout', () => deadline.signal)
  fetch.mock.mockImplementation(
    (_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  )
  const pending = load({ atlas: delta() })
  deadline.abort(new DOMException('deadline', 'TimeoutError'))
  await assert.rejects(pending, { name: 'TimeoutError' })
  assert.deepEqual(
    fetch.mock.calls.map((c) => c.arguments[0].startsWith(site)),
    [true, true],
  )
})

test('verified base plus one bounded patch restores insertion order, languages and current proofs', async (t) => {
  const { load, atlas, calls, delta } = fixture(t)
  const desc = delta([
    addition(0, 'first'),
    addition(1, 'second'),
    addition(4, 'middle'),
    addition(12, 'last'),
  ])
  const receipt = atlasDescriptor({ atlas_delta: desc })
  assert.equal(receipt, desc)
  const [a, b] = await Promise.all([load({ atlas: receipt }), load({ atlas: receipt })])
  assert.deepEqual(a, b)
  assert.deepEqual(
    a.map((n) => n.id),
    ['first', 'second', 'L0', 'L1', 'middle', ...source.slice(2).map((n) => n.id), 'last'],
  )
  assert.deepEqual(
    a.filter((n) => n.proved).map((n) => n.id),
    ['first', 'L5'],
  )
  assert.equal(a[4].text, '新增middle')
  assert.deepEqual(calls, [site + atlas.core + '.gz', site + atlas.zh + '.gz', deltaUrl + desc.delta])
  const english = await load({ atlas: { ...receipt, proofs: 'BgA=' }, lang: 'en' })
  assert.equal(english[0].text, 'New first')
  assert.deepEqual(
    english.filter((n) => n.proved).map((n) => n.id),
    ['second', 'L0'],
  )
  assert.deepEqual(calls.slice(3), [site + atlas.en + '.gz'])
  assert.equal((await load()).length, 9)
})

test('withdrawn, busy or corrupted patches stop after one small request', async (t) => {
  const { load, files, calls, delta } = fixture(t)
  const version = delta()
  const url = deltaUrl + version.delta
  await load()
  for (const value of [404, 429, 503, gzipSync('mismatch')]) {
    calls.length = 0
    files.set(url, value)
    await assert.rejects(load({ atlas: version }), AtlasDeltaError)
    assert.deepEqual(calls, [url])
  }
})

test('invalid insertions and oversized compressed or expanded patch bodies are rejected', async (t) => {
  const { load, delta, calls } = fixture(t)
  await load()
  for (const patch of [
    [addition(-1, 'X')],
    [addition(10, 'X')],
    [addition(1, 'L1')],
    [addition(3, 'X'), addition(3, 'Y')],
    [addition(3, 'X'), addition(2, 'Y')],
    [{ ...addition(0, 'X'), zh: '' }],
    [{ ...addition(0, 'X'), zh: 'x'.repeat(256 * 1024) }],
    [{ ...addition(0, 'X'), zh: randomBytes(40000).toString('hex') }],
  ]) {
    calls.length = 0
    const version = delta(patch)
    await assert.rejects(load({ atlas: version }), AtlasDeltaError)
    assert.deepEqual(calls, [deltaUrl + version.delta])
  }
})

test('concurrent readers share the CDN, and cancelling one keeps the others live', async (t) => {
  const { load, atlas, calls } = fixture(t)
  const controller = new AbortController()
  const a = load({ signal: controller.signal })
  const b = load({ signal: new AbortController().signal })
  controller.abort()
  await assert.rejects(a, { name: 'AbortError' })
  assert.equal((await b)[8].text, '引理L8')
  assert.deepEqual(calls, [site + atlas.core + '.gz', site + atlas.zh + '.gz'])
})

test('cancelling CDN loads aborts both transfers without starting the delta request', async (t) => {
  const { fetch, load, delta } = fixture(t)
  const request = new AbortController()
  const transfers = []
  fetch.mock.mockImplementation(
    (_url, { signal }) =>
      new Promise((_, reject) => {
        transfers.push(signal)
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  const pending = load({ signal: request.signal, atlas: delta() })
  assert.equal(transfers.length, 2)
  request.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(transfers.length, 2)
  assert.ok(transfers.every((s) => s.aborted))
})
