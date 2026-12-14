// Catalogue snapshots and tracks can change independently.
export function mergeOverview(previous, next) {
  if (!next.counts || !Array.isArray(next.results)) throw new Error('Invalid overview')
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
