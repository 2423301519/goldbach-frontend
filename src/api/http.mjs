// @ts-check
export class ApiError extends Error {
  /** @param {number} status @param {any} data @param {string} fallback */
  constructor(status, data, fallback) {
    super(data?.message || data?.error || fallback)
    this.status = status
    this.code = data?.error || 'http_error'
    this.details = data?.details
    this.emptyObject = data?.constructor === Object && Object.keys(data).length === 0
  }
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
    throw new ApiError(response.status, await response.json().catch(() => null), fallback)
  }
  return response
}

/** @param {string} url @param {AbortSignal} [signal] @param {number} [timeout] */
export async function fetchPublicJson(url, signal, timeout) {
  return (await request(url, { signal, timeout, cache: 'no-cache' })).json()
}
