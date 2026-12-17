import { readDesk } from '../api/desk'
import { ApiError, request } from '../api/http.mjs'
import { lang } from './config.mjs'

export function safeLink(url) {
  if (!url) return null
  try {
    const parsed = new URL(url, location.href)
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null
    return parsed.href
  } catch {
    return null
  }
}

export function formulaText(formula) {
  return formula === 'c < K_ε rad(abc)^(1+ε)'
    ? String.raw`$c < K_{\varepsilon}\,\mathrm{rad}(abc)^{1+\varepsilon}$`
    : formula || ''
}

export async function frontendData(resource, params, signal) {
  const query = new URLSearchParams({ lang, ...params })
  try {
    const response = await request('/api/frontend/' + resource + '?' + query, {
      signal,
      timeout: 15000,
      fallback: 'Frontend data unavailable',
      cache: resource === 'account' ? 'no-store' : 'default',
      headers: { Accept: 'application/json' },
    })
    const data = await response.json()
    return resource.startsWith('desks/') ? readDesk(resource.slice('desks/'.length), data) : data
  } catch (error) {
    // Only an empty 404 from a pre-API Web may read the legacy HTML.
    if (
      import.meta.env.VITE_WEB_FRAGMENTS !== 'false' &&
      error instanceof ApiError &&
      error.status === 404 &&
      error.emptyObject
    ) {
      const { legacyData } = await import('./legacy.mjs')
      return legacyData(resource, query, signal)
    }
    throw error
  }
}
