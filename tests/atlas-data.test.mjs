import assert from 'node:assert/strict'
import test from 'node:test'
import { atlasEntry, atlasPageSize, loadAtlas } from '../src/js/atlas-data.mjs'

test('cut origins remain distinct from dependencies', () => {
  const cut = { id: 'child', route_parent: 'root', depends_on: ['premise'] }
  const row = atlasEntry(cut, 'zh')
  assert.equal(row.originId, 'root')
  assert.deepEqual(row.parents, ['premise'])
  for (const route_parent of [undefined, null, '', 'child', 1]) {
    assert.equal('originId' in atlasEntry({ ...cut, route_parent }, 'en'), false)
  }
})

test('an unavailable primary atlas cannot start a catalogue lookup or secondary desk pagination', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected request')
  })
  await assert.rejects(loadAtlas({ lang: 'zh', atlas: null }), /No verifiable CDN/)
  assert.equal(fetch.mock.callCount(), 0)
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
