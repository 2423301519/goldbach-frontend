import { request } from '../api/http.mjs'

function controlPlaneUrl(path) {
  const base =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : typeof document !== 'undefined' && document.baseURI
        ? new URL(document.baseURI).origin
        : 'https://www.goldbach.tech'
  return new URL(path, base).href
}

async function controlJson(path, fallback, { signal, timeout = 15000, payload } = {}) {
  const response = await request(controlPlaneUrl('/api/v1/' + path), {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    timeout,
    fallback,
    ...(payload && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  })
  return response.json()
}

export function fetchHardFlagPermission({ signal } = {}) {
  return controlJson('hard-flags/my-permission?optional=1', 'Permission check unavailable', {
    signal,
    timeout: 10000,
  })
}

export function submitHardFlag(taskId, payload) {
  return controlJson('tasks/' + encodeURIComponent(taskId) + '/hard-flag', 'Hard-flag submission failed', {
    payload: { ...payload, source_channel: 'web' },
  })
}

export function fetchRatingBoard(params = {}, signal) {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value != null && String(value) !== '') qs.set(key, String(value))
  }
  return controlJson('task-ratings/board' + (qs.size ? '?' + qs : ''), 'Rating board unavailable', { signal })
}

export function fetchTaskRating(taskId, signal) {
  return controlJson(
    'tasks/' + encodeURIComponent(taskId) + '/rating?optional=1',
    'Task rating unavailable',
    {
      signal,
      timeout: 12000,
    },
  )
}

export function submitTaskRating(taskId, payload) {
  return controlJson('tasks/' + encodeURIComponent(taskId) + '/rating', 'Rating submission failed', {
    payload,
  })
}
