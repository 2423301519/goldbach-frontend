export function routeFor(path) {
  if (path === '/' || path === '/index.html') return { page: 'desk' }
  if (path === '/problems/') return { page: 'directory' }
  if (path === '/community/') return { page: 'community' }
  if (/^\/versions\/?$/.test(path)) return { page: 'versions' }
  if (/^\/research-changes\/?$/.test(path)) return { page: 'changes' }
  const match = path.match(/^\/problems\/([a-z0-9-]+)\/$/)
  if (match) return { page: 'desk', topic: match[1] }
  return { page: 'missing' }
}

export function languageLink(href, language) {
  const url = new URL(href)
  url.searchParams.set('lang', language)
  return url.pathname + url.search + url.hash
}

export function deskPath(slug) {
  return !slug || slug === 'goldbach' ? '/' : '/problems/' + encodeURIComponent(slug) + '/'
}

export const route = routeFor(typeof location === 'undefined' ? '/' : location.pathname)
