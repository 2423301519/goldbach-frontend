// @ts-check
export class ApiError extends Error {
  /** @param {number} status @param {any} data @param {string} fallback @param {string|null} [retryAfter] */
  constructor(status, data, fallback, retryAfter = null) {
    super(data?.message || data?.error || fallback)
    this.status = status
    this.code = data?.error || 'http_error'
    this.details = data?.details
    this.emptyObject = data?.constructor === Object && Object.keys(data).length === 0
    if (status === 429) {
      const hint = String(retryAfter || data?.retry_after || '').trim()
      const until = /^\d+$/.test(hint) ? Date.now() + Number(hint) * 1000 : Date.parse(hint)
      this.retryAt = Number.isFinite(until) ? until : Date.now() + 60000
    }
  }
}

/** @param {number} attempt @param {unknown} error */
export function retryPublicRead(attempt, error) {
  return attempt === 0 && !(error instanceof ApiError && [404, 410, 429].includes(error.status))
}

/** @param {{state:{error:unknown}}} query */
export function allowAutoRead(query) {
  const error = query.state.error
  return !(error instanceof ApiError && (error.status === 410 || (error.retryAt || 0) > Date.now()))
}

export const publicReadPolicy = {
  retry: retryPublicRead,
  retryOnMount: allowAutoRead,
  refetchOnMount: allowAutoRead,
  refetchOnReconnect: allowAutoRead,
}

/** @param {unknown} error @param {number} normalMs */
export function nextPoll(error, normalMs) {
  if (!(error instanceof ApiError)) return normalMs
  if (error.status === 410) return false
  return Math.max(normalMs, (error.retryAt || 0) - Date.now())
}

/**
 * Keep URLs relative to the current desk unless the caller supplies a root path.
 * @param {string} url
 * @param {RequestInit & {timeout?: number, fallback?: string}} [options]
 */
export async function request(
  url,
  { signal, timeout = 30000, fallback = 'Public data unavailable', ...init } = {},
) {
  const deadline = AbortSignal.timeout(timeout)
  const response = await fetch(url, {
    ...init,
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  })
  if (!response.ok) {
    throw new ApiError(response.status, await response.json().catch(() => null), fallback, response.headers.get('Retry-After'))
  }
  return response
}

// Respect backoff on public reads even across page/filter changes and focus
// refetches. Do not retain query strings, credentials or response bodies.
/** @type {Map<string, number>} */
const cooldowns = new Map()

/** @param {string} url @param {AbortSignal} [signal] @param {number} [timeout] */
export async function fetchPublicJson(url, signal, timeout) {
  const resolved = new URL(url, globalThis.document?.baseURI || 'https://localhost/')
  const path = resolved.origin + resolved.pathname
  const until = cooldowns.get(path)
  if (until && until > Date.now()) {
    const error = new ApiError(429, null, 'Rate limited')
    error.retryAt = until
    throw error
  }
  if (until) cooldowns.delete(path)
  try {
    return (await request(url, { signal, timeout, cache: 'no-cache' })).json()
  } catch (error) {
    if (error instanceof ApiError && error.retryAt) {
      for (const [key, expiry] of cooldowns) if (expiry <= Date.now()) cooldowns.delete(key)
      cooldowns.set(path, Math.max(error.retryAt, cooldowns.get(path) || 0))
    }
    throw error
  }
}
