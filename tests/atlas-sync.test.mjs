import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readIndex, refreshAtlas } from '../scripts/refresh-atlas.mjs'
import { atlasPageSize } from '../src/js/atlas-data.mjs'

function snapshot(ids, revision = 'v1') {
  const manifest = ids.map((id) => [id, false, 'f'.repeat(64)])
  return {
    catalogue_revision: revision,
    manifest_sha256: createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),
    manifest,
  }
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sync-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const data = {
    current: snapshot(Array.from({ length: atlasPageSize + 1 }, (_, i) => 'L' + i)),
    pages: [],
    sync: (full = false) => refreshAtlas({ dir, full, pause: 0 }),
    read: () => readIndex(dir),
  }
  t.mock.method(globalThis, 'fetch', async ({ pathname, searchParams }) => {
    const { manifest, ...status } = data.current
    if (pathname === '/api/catalogue-status') {
      assert.equal(searchParams.get('view'), 'compact')
      return Response.json(
        searchParams.get('known_manifest') === status.manifest_sha256 ? status : data.current,
      )
    }
    assert.equal(pathname, '/api/task-page')
    const page = Number(searchParams.get('page'))
    data.pages.push(page)
    data.beforePage?.(page)
    const rows = data.current.manifest
    const gaps = rows.slice((page - 1) * atlasPageSize, page * atlasPageSize).map(([id]) => ({
      id,
      plain_statement: { zh: '命题' + id, en: 'Lemma ' + id },
      depends_on: ['parent'],
      route_parent: 'origin',
      proved: true,
      assignment: 'working',
    }))
    return Response.json({ total: rows.length, page, gaps })
  })
  return data
}

test('sync fetches each changed page once for both languages and reuses moved rows', async (t) => {
  const data = await fixture(t)
  await data.sync(true)
  assert.deepEqual(data.pages, [1, 2])
  data.pages.length = 0
  await data.sync()
  const ids = data.current.manifest
    .map(([id]) => id)
    .reverse()
    .slice(1)
  data.current = snapshot(ids)
  await data.sync()
  assert.deepEqual(data.pages, [])
  data.current = snapshot([...ids, 'new-1', 'new-2'])
  await data.sync()
  assert.deepEqual(data.pages, [2])
  const { nodes } = await data.read()
  assert.deepEqual(
    nodes.map((n) => n.id),
    [...ids, 'new-1', 'new-2'],
  )
  const last = nodes.at(-1)
  assert.deepEqual(last.text, { zh: '命题new-2', en: 'Lemma new-2' })
  assert.deepEqual(last.parents, ['parent'])
  assert.equal(last.originId, 'origin')
  assert.ok(!('proved' in last || 'assignment' in last))
  data.pages.length = 0
  data.current.catalogue_revision = 'v2'
  await data.sync()
  assert.deepEqual(data.pages, [1, 2])
})

test('sync retains good pages across a new release of the manifest and rejects an inconsistent response', async (t) => {
  const data = await fixture(t)
  data.beforePage = (page) => {
    if (page !== 2) return
    data.beforePage = null
    data.current = snapshot([...data.current.manifest.map(([id]) => id), 'next'])
  }
  await data.sync(true)
  assert.deepEqual(data.pages, [1, 2, 2])
  const stable = await data.read()
  assert.equal(stable.nodes.at(-1).id, 'next')
  data.current = snapshot(['broken'])
  data.current.manifest_sha256 = '0'.repeat(64)
  await assert.rejects(data.sync(), /digest mismatch/)
  data.current = snapshot(['new'])
  data.beforePage = () => {
    data.current = snapshot(['changed-' + data.pages.length])
  }
  await assert.rejects(data.sync(), /Previous index retained/)
  assert.deepEqual(await data.read(), stable)
})
