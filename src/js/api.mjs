import { lang, strings } from './config.mjs'
import { element } from './dom.mjs'
const taskDetails = new Map()

export async function fetchPublicJson(url, signal, timeout = 30000) {
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error('Public data unavailable')
  return response.json()
}

export function loadDisclosure(target, request, render) {
  target.setAttribute('aria-busy', 'true')
  const loadingLabel = lang === 'zh' ? '正在加载详情…' : 'Loading details…'
  target.replaceChildren(element('p', loadingLabel, 'detail-context'))
  request()
    .then((data) => {
      if (!target.isConnected) return
      target.removeAttribute('aria-busy')
      render(data)
    })
    .catch(() => {
      if (!target.isConnected) return
      target.removeAttribute('aria-busy')
      const retry = element('button', lang === 'zh' ? '重试' : 'Retry', 'button')
      retry.type = 'button'
      retry.addEventListener('click', () => loadDisclosure(target, request, render))
      target.replaceChildren(element('p', strings.failure, 'detail-context'), retry)
    })
}

export function loadTaskDetail(id) {
  const now = Date.now()
  const cached = taskDetails.get(id)
  if (cached && cached.until > now) return cached.request
  const entry = { until: now + 30000 }
  entry.request = fetchPublicJson('api/task?lemma=' + encodeURIComponent(id)).catch((error) => {
    if (taskDetails.get(id) === entry) taskDetails.delete(id)
    throw error
  })
  taskDetails.delete(id)
  taskDetails.set(id, entry)
  if (taskDetails.size > 48) taskDetails.delete(taskDetails.keys().next().value)
  return entry.request
}

export function invalidateTaskDetail(id) {
  if (id) taskDetails.delete(id)
}

export function loadTaskPage(params, signal) {
  return fetchPublicJson('api/task-page?' + new URLSearchParams({ lang, ...params }), signal)
}

function controlPlaneUrl(path) {
  const base =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : typeof document !== 'undefined' && document.baseURI
        ? new URL(document.baseURI).origin
        : 'https://www.goldbach.tech'
  return new URL(path, base).href
}

export async function fetchHardFlagPermission() {
  const response = await fetch(controlPlaneUrl('/api/v1/hard-flags/my-permission?optional=1'), {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('Permission check unavailable')
  return response.json()
}

export async function submitHardFlag(taskId, payload) {
  const response = await fetch(
    controlPlaneUrl('/api/v1/tasks/' + encodeURIComponent(taskId) + '/hard-flag'),
    {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, source_channel: 'web' }),
      signal: AbortSignal.timeout(15000),
    },
  )
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const err = new Error(data.message || data.error || 'Hard-flag submission failed')
    err.status = response.status
    err.code = data.error || 'http_error'
    err.details = data.details
    throw err
  }
  return data
}
