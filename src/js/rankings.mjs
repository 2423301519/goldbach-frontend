import { zhihuUrl } from './dom.mjs'

export function isProofMeshContributor(contributor) {
  if (contributor.handle.toLowerCase() === 'zhu-chen') return true
  const profile = zhihuUrl(contributor.zhihu?.profile_url, 'profile')
  return profile !== null && /^\/people\/littlejuruo\/?$/.test(new URL(profile).pathname)
}

export function rankingSeed(desk, mode) {
  const group = ['hour', 'all_time'].includes(mode) ? desk?.rankings : desk?.agent_rankings
  const items = group?.[mode] ?? []
  const total =
    group?.totals?.[mode] ??
    group?.[mode + '_total'] ??
    (mode === 'all_time' ? group?.contributors : undefined)
  return { items, total: Math.max(items.length, total || 0), has_more: items.length < total }
}

export function nextOffset(last, pages) {
  const count = pages.reduce((n, page) => n + page.items.length, 0)
  if (last.has_more && (pages.length === 1 || last.items.length > 0) && count < last.total) return count
}
