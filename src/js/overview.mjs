// Catalogue snapshots and tracks can change independently.
export function mergeOverview(previous, next) {
  if (
    !Number.isSafeInteger(next?.counts?.published) ||
    next.counts.published < 0 ||
    !Array.isArray(next.results) ||
    next.results.some((row) => !row || row.run_id == null)
  )
    throw new Error('Invalid overview')
  return {
    ...next,
    tracks: next.tracks ?? previous?.tracks ?? [],
    tracks_revision: next.tracks_revision ?? previous?.tracks_revision,
  }
}

export function localize(value, lang) {
  if (typeof value === 'string') return value
  return value?.[lang] || value?.zh || value?.en || ''
}

export function tracksForMap(tracks) {
  const ids = new Set(tracks.map((track) => track.id))
  const labels = (value) => ({ zh: localize(value, 'zh'), en: localize(value, 'en') })
  return tracks.map((track) => ({
    ...track,
    title: labels(track.title),
    description: labels(track.description),
    feeds: (track.feeds ?? []).filter((id) => ids.has(id)),
  }))
}

// A Goldbach route can contain work from several programs. Filters select
// matching routes, while counts on each route describe its entire lemma list.
function routeTotals(groups) {
  const totals = { total: 0, verified: 0, open: 0, open_target: 0 }
  for (const counts of Object.values(groups ?? {})) {
    for (const key of Object.keys(totals)) totals[key] += counts[key] || 0
  }
  totals.pct = totals.total ? (100 * totals.verified) / totals.total : 0
  return totals
}

export function researchMap(overview, programs, routes = []) {
  const counts = overview.route_counts ?? {}
  // Secondary desks supply their descriptions and links in the desk response.
  const panels = new Map(routes.map((route) => [route.id, route]))
  const source = overview.tracks?.length
    ? overview.tracks
    : [...programs].map(([id, title]) => ({
        id: 'program-' + id,
        title,
        description: panels.get(id)?.description,
        feeds: panels.get(id)?.feeds?.map((next) => 'program-' + next.id),
      }))
  const published = source.filter(({ id }) => Object.values(counts[id] ?? {}).some((row) => row.total > 0))
  const tracks = tracksForMap(published).map((track) => ({
    ...track,
    upstream: [],
    groups: counts[track.id],
    counts: routeTotals(counts[track.id]),
  }))
  const byId = new Map(tracks.map((track) => [track.id, track]))
  for (const track of tracks) {
    for (const id of track.feeds) byId.get(id).upstream.push(track.id)
  }
  return { tracks, byId, core: routeTotals(counts.__core), goal: routeTotals(counts.__goal) }
}

export function filterRoutes(tracks, { program, state, query, lang }) {
  const field = state === 'target' ? 'open_target' : state === 'open' ? 'open' : 'total'
  const text = query.trim().toLowerCase()
  return tracks.filter((track) => {
    const counts = program ? track.groups[program] : track.counts
    return counts?.[field] > 0 && (!text || (track.id + ' ' + track.title[lang]).toLowerCase().includes(text))
  })
}
