import { loadTaskPage } from '../api/tasks.mjs'
import { cdnAtlasLoader } from './atlas-cdn.mjs'
import { localize } from './overview.mjs'

export const atlasPageSize = 48
export class AtlasVersionError extends Error {}

// Secondary desks do not publish Goldbach CDN files. Keep their relative
// endpoints separate so a failed primary atlas can never enter this path.
export function atlasEntry(gap, lang) {
  const { id, map_route, program, role, depends_on, plain_statement, route_parent } = gap
  const node = {
    id,
    text: localize(plain_statement, lang) || id,
    route: map_route || gap.track || 'unclassified',
    program: program || 'unclassified',
    role: role || 'lemma',
    parents: depends_on || [],
    proved: !!gap.proved,
  }
  if (typeof route_parent === 'string' && route_parent && route_parent !== id) node.originId = route_parent
  return node
}

async function readPage(page, lang, signal, expectedTotal) {
  const params = { page, lang, limit: atlasPageSize }
  let data = await loadTaskPage(params, signal)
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

const fromCdn = cdnAtlasLoader()

export function loadAtlas({ topic, lang, atlas, counts, signal, onProgress }) {
  if (topic) return loadDesk(lang, signal, onProgress)
  return fromCdn(atlas, counts, lang, signal)
}
