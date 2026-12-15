import { fetchPublicJson, loadTaskPage } from './api.mjs'
import { cdnAtlasLoader, decodeAtlas } from './atlas-cdn.mjs'
import { localize } from './overview.mjs'

export { decodeAtlas }
export const atlasPageSize = 48
export class AtlasVersionError extends Error {}

// Store only the public, structural part of the graph. Proof status comes from
// the live compact catalogue, whose indices refer to one precise manifest.
export function atlasEntry(gap, lang, entry) {
  const { id, map_route, program, role, depends_on, plain_statement, route_parent } = gap
  const node = {
    id,
    text: localize(plain_statement, lang) || id,
    route: map_route || gap.track || 'unclassified',
    program: program || 'unclassified',
    role: role || 'lemma',
    parents: depends_on || [],
  }
  // A nested cut inherits the root lemma of its route, not necessarily its
  // immediate parent. Never count provenance as a proof dependency.
  if (typeof route_parent === 'string' && route_parent && route_parent !== id) node.originId = route_parent
  if (!entry) return { ...node, proved: !!gap.proved }
  if (entry[0] !== id) throw new AtlasVersionError('Atlas page no longer matches the catalogue')
  return { ...node, stamp: atlasStamp(entry) }
}

export function atlasStamp([, generated, sha]) {
  return (generated ? '+' : '-') + sha.slice(0, 20)
}

// The CDN serves the same graph to both languages. Vite resolves these
// lazy modules relative to the versioned CDN entry, including on nested URLs.
async function readPart(name, signal) {
  const modules = import.meta.glob('../data/*.atlas', { query: '?url&inline', import: 'default' })
  const files = Object.keys(modules)
    .filter((file) => file.startsWith('../data/goldbach-' + name + '-'))
    .sort()
  const parts = await Promise.all(
    files.map(async (name) => {
      const uri = await modules[name]()
      signal?.throwIfAborted()
      const payload = uri.split(',')[1]
      return Uint8Array.fromBase64
        ? Uint8Array.fromBase64(payload)
        : Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
    }),
  )
  return decodeAtlas(parts)
}

export function localizedAtlas(core, translation) {
  if (
    !core.manifest_sha256 ||
    core.manifest_sha256 !== translation.manifest_sha256 ||
    core.nodes.length !== translation.texts.length
  )
    throw new Error('Mismatched atlas translations')
  return {
    manifest_sha256: core.manifest_sha256,
    nodes: core.nodes.map((node, i) => ({ ...node, text: translation.texts[i] })),
  }
}

async function readSnapshot(lang, signal) {
  const [core, translation] = await Promise.all([readPart('core', signal), readPart(lang, signal)])
  signal?.throwIfAborted()
  return localizedAtlas(core, translation)
}

async function readPage(page, lang, signal, expectedTotal) {
  const params = { page, lang, limit: atlasPageSize }
  let data = await loadTaskPage(params, signal)
  // The catalogue and individual pages can briefly come from different
  // revisions. Retry just the stale page before restarting the whole sync.
  if (expectedTotal !== undefined && data.total !== expectedTotal) {
    signal?.throwIfAborted()
    data = await loadTaskPage(params, signal)
  }
  const offset = (page - 1) * atlasPageSize
  if (
    data.page !== page ||
    !Number.isSafeInteger(data.total) ||
    (expectedTotal !== undefined && data.total !== expectedTotal) ||
    data.gaps.length !== Math.min(atlasPageSize, data.total - offset)
  )
    throw new AtlasVersionError('Atlas page changed during loading')
  return data
}

// Secondary desks have their own relative API and no bundled Goldbach data.
async function loadDesk(lang, signal, onProgress) {
  const nodes = []
  let total
  do {
    const page = await readPage(1 + nodes.length / atlasPageSize, lang, signal, total)
    total = page.total
    nodes.push(...page.gaps.map((gap) => atlasEntry(gap, lang)))
    onProgress?.(nodes.length, total)
  } while (nodes.length < total)
  if (new Set(nodes.map((node) => node.id)).size !== total) throw new Error('Repeated atlas node')
  return nodes
}

// Compare by lemma ID, not by position. Reordering or removing a lemma does
// not cost another page request. New or changed lemmas share a page fetch.
async function patchSnapshot({ nodes }, status, lang, signal, onProgress) {
  const { manifest, manifest_sha256 } = status
  const old = new Map(nodes.map((node) => [node.id, node]))
  const pages = new Set()
  const next = manifest.map((entry, i) => {
    const node = old.get(entry[0])
    if (node?.stamp !== atlasStamp(entry)) pages.add(Math.floor(i / atlasPageSize) + 1)
    return node
  })
  for (const number of pages) {
    const { gaps } = await readPage(number, lang, signal, manifest.length)
    const start = (number - 1) * atlasPageSize
    gaps.forEach((gap, i) => {
      next[start + i] = atlasEntry(gap, lang, manifest[start + i])
    })
    onProgress?.(Math.min(start + gaps.length, manifest.length), manifest.length)
  }
  if (new Set(next.map((node) => node.id)).size !== manifest.length) throw new Error('Repeated atlas node')
  return { manifest_sha256, nodes: next }
}

export function atlasLoader(read) {
  const snapshots = new Map()
  const fromCdn = cdnAtlasLoader()
  return async ({ topic, lang, atlas, counts, signal, onProgress }) => {
    if (topic) return loadDesk(lang, signal, onProgress)
    if (atlas) {
      const rows = await fromCdn(atlas, counts, lang, signal)
      signal?.throwIfAborted()
      if (rows) {
        onProgress?.(rows.length, rows.length)
        return rows
      }
    }
    let snapshot = snapshots.get(lang) || (await read(lang, signal))
    const query = new URLSearchParams({ view: 'compact', known_manifest: snapshot.manifest_sha256 })
    const status = await fetchPublicJson('api/catalogue-status?' + query, signal)
    if (status.manifest_sha256 !== snapshot.manifest_sha256) {
      if (!Array.isArray(status.manifest)) throw new Error('Missing updated atlas manifest')
      snapshot = await patchSnapshot(snapshot, status, lang, signal, onProgress)
    }
    const { nodes } = snapshot
    if (!Array.isArray(status.proved) || status.proved.some((i) => !Number.isInteger(i) || !nodes[i])) {
      throw new Error('Invalid atlas proof indices')
    }
    const proved = new Set(status.proved)
    snapshots.set(lang, snapshot)
    onProgress?.(nodes.length, nodes.length)
    return nodes.map(({ stamp, ...node }, i) => ({ ...node, proved: proved.has(i) }))
  }
}

export const loadAtlas = atlasLoader(readSnapshot)
