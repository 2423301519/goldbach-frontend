import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import {
  atlasEntry,
  atlasLoader,
  atlasPageSize,
  decodeAtlas,
  loadAtlas,
  localizedAtlas,
} from '../src/js/atlas-data.mjs'

test('cut origins remain distinct from dependencies on both indexed and live rows', () => {
  const cut = { id: 'child', route_parent: 'root', depends_on: ['premise'] }
  for (const entry of [undefined, ['child', true, 'f'.repeat(64)]]) {
    const row = atlasEntry(cut, 'zh', entry)
    assert.equal(row.originId, 'root')
    assert.deepEqual(row.parents, ['premise'])
  }
  for (const route_parent of [undefined, null, '', 'child', 1]) {
    assert.equal('originId' in atlasEntry({ ...cut, route_parent }, 'en'), false)
  }
})

test('one static graph and two aligned text layers take verdicts only from a compact response', async (t) => {
  const read = async (name) => {
    const dir = new URL('../src/data/', import.meta.url)
    const files = (await readdir(dir)).filter((file) => file.startsWith('goldbach-' + name + '-')).sort()
    return decodeAtlas(await Promise.all(files.map((name) => readFile(new URL(name, dir)))))
  }
  const [core, chinese, english] = await Promise.all(['core', 'zh', 'en'].map(read))
  assert.ok(core.nodes.every((n) => !('proved' in n || 'assignment' in n || 'text' in n)))
  assert.ok(core.nodes.every((n) => /^[+-][0-9a-f]{20}$/.test(n.stamp)))
  for (const data of [chinese, english]) assert.ok(data.texts.every((s) => typeof s === 'string' && s.length))
  assert.throws(() => localizedAtlas(core, { ...english, manifest_sha256: 'outdated' }), /Mismatched/)
  assert.throws(() => localizedAtlas(core, { ...chinese, texts: [] }), /Mismatched/)
  const load = atlasLoader(async (lang) => localizedAtlas(core, lang === 'zh' ? chinese : english))
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.match(url, /^api\/catalogue-status\?view=compact&known_manifest=[a-f0-9]{64}$/)
    const manifest_sha256 = new URL(url, 'http://localhost/').searchParams.get('known_manifest')
    return Response.json({ manifest_sha256, proved: [0] })
  })
  const [zh, en] = await Promise.all(['zh', 'en'].map((lang) => load({ lang })))
  assert.equal(globalThis.fetch.mock.callCount(), 2)
  assert.ok(zh.length > 0)
  assert.equal(zh.filter((node) => node.proved).length, 1)
  assert.equal(zh[0].proved, true)
  assert.equal(new Set(zh.map((node) => node.id)).size, zh.length)
  const graph = (rows) => rows.map(({ text, ...node }) => node)
  assert.deepEqual(graph(zh), graph(en))
  assert.ok(zh.some((node, i) => node.text !== en[i].text))
})

test('updated manifests reuse moved nodes, batch changed lemmas and reject page drift', async (t) => {
  const known = 'b'.repeat(64)
  const updated = 'c'.repeat(64)
  const total = atlasPageSize + 2
  const gaps = Array.from({ length: total }, (_, i) => ({
    id: 'g' + i,
    plain_statement: { en: 'Lemma ' + i },
    program: 'foundation',
    map_route: 'powers',
    route_parent: i === atlasPageSize ? 'g0' : undefined,
    depends_on: i ? ['g' + (i - 1)] : ['external'],
  }))
  const manifest = gaps.map(({ id }) => [id, false, 'd'.repeat(64)])
  // Last node is new. Second last node has changed. Reversed order is intentional.
  const nodes = gaps
    .slice(0, -1)
    .map((gap, i) => atlasEntry(gap, 'en', manifest[i]))
    .reverse()
  manifest[atlasPageSize][2] = 'e'.repeat(64)
  const load = atlasLoader(async () => ({ manifest_sha256: known, nodes }))
  const requested = []
  let drift = true
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('api/catalogue-status?')) {
      return Response.json(
        url.includes(updated)
          ? { manifest_sha256: updated, proved: [0] }
          : { manifest_sha256: updated, proved: [1], manifest },
      )
    }
    const params = new URL(url, 'http://localhost/').searchParams
    const page = Number(params.get('page'))
    requested.push(page)
    assert.equal(params.has('route'), false)
    const rows = gaps.slice(atlasPageSize)
    return Response.json({ page, total, gaps: drift ? rows.reverse() : rows })
  })
  await assert.rejects(load({ lang: 'en' }), /no longer matches/)
  drift = false
  const data = await load({ lang: 'en' })
  assert.deepEqual(
    data.map((n) => n.id),
    gaps.map((g) => g.id),
  )
  assert.deepEqual(data[0].parents, ['external'])
  assert.equal(data[atlasPageSize].originId, 'g0')
  assert.deepEqual(data[atlasPageSize].parents, ['g' + (atlasPageSize - 1)])
  assert.equal(data[1].proved, true)
  const fresh = await load({ lang: 'en' })
  assert.equal(fresh[1].proved, false)
  assert.equal(fresh[0].proved, true)
  assert.deepEqual(requested, [2, 2])
})

test('secondary desks read every page using the relative desk endpoint', async (t) => {
  const total = atlasPageSize + 1
  const gaps = Array.from({ length: total }, (_, i) => ({ id: 's' + i, proved: !i }))
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(url.startsWith('api/task-page?'))
    const page = Number(new URL(url, 'http://localhost/').searchParams.get('page'))
    return Response.json({ gaps: gaps.slice((page - 1) * atlasPageSize, page * atlasPageSize), page, total })
  })
  const nodes = await loadAtlas({ topic: 'legendre', lang: 'en', onProgress: (n) => seen.push(n) })
  assert.deepEqual(seen, [atlasPageSize, total])
  assert.equal(nodes.length, total)
  assert.equal(nodes[0].proved, true)
})

test('a stale catalogue page is retried in isolation before applying proof indices', async (t) => {
  const entries = Array.from({ length: atlasPageSize + 1 }, (_, i) => ['id' + i, false, 'd'.repeat(64)])
  const load = atlasLoader(async () => ({ manifest_sha256: 'a'.repeat(64), nodes: [] }))
  const pages = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('api/catalogue-status?')) {
      return Response.json({ manifest: entries, manifest_sha256: 'b'.repeat(64), proved: [atlasPageSize] })
    }
    const page = Number(new URL(url, 'http://localhost/').searchParams.get('page'))
    pages.push(page)
    const stale = pages.length === 2
    const rows = stale ? [['different']] : entries.slice((page - 1) * atlasPageSize, page * atlasPageSize)
    return Response.json({ page, total: entries.length + Number(stale), gaps: rows.map(([id]) => ({ id })) })
  })
  const rows = await load({ lang: 'zh' })
  assert.deepEqual(pages, [1, 2, 2])
  assert.deepEqual(
    rows.filter((n) => n.proved).map((n) => n.id),
    ['id' + atlasPageSize],
  )
})
