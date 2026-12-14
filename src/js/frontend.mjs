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
  const response = await fetch('/api/frontend/' + resource + '?' + query, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    cache: resource === 'account' ? 'no-store' : 'default',
    headers: { Accept: 'application/json' },
  })
  if (response.ok) return response.json()
  const error = await response.json().catch(() => null)
  // Old goldbach-web releases reply with an empty 404 for unknown API routes.
  // Never fall back on a hidden desk, disabled feature, denial or service failure.
  if (
    import.meta.env.VITE_WEB_FRAGMENTS !== 'false' &&
    response.status === 404 &&
    error?.constructor === Object &&
    Object.keys(error).length === 0
  ) {
    const { legacyData } = await import('./legacy.mjs')
    return legacyData(resource, query, signal)
  }
  throw Object.assign(new Error(error?.error || 'Frontend data unavailable'), { status: response.status })
}
