import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateTasks, taskPageQuery } from './api/tasks.mjs'
import { overviewQuery } from './api/overview'
import { lang, topic } from './js/config.mjs'
import { frontendData } from './js/frontend.mjs'

function frontendKey(resource, params = {}) {
  return ['frontend', resource, lang, params]
}

export function useFrontend(resource, params = {}) {
  return useQuery({
    queryKey: frontendKey(resource, params),
    queryFn: ({ signal }) => frontendData(resource, params, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
}

export function useOverview(enabled = true) {
  const client = useQueryClient()
  const result = useQuery({ ...overviewQuery(client), enabled })
  const revision = result.data?.catalogue_revision
  const tracks = result.data?.tracks_revision
  const previous = useRef()
  useEffect(() => {
    if (!result.dataUpdatedAt || !enabled) return
    const old = previous.current
    previous.current = { revision, tracks, updatedAt: result.dataUpdatedAt }
    if (!old || old.updatedAt === result.dataUpdatedAt) return
    const key = frontendKey('desks/' + (topic || 'goldbach'))
    const catalogueChanged = old.revision !== revision || old.tracks !== tracks
    if (catalogueChanged || client.getQueryState(key)?.status === 'error') {
      client.invalidateQueries({ queryKey: key })
    }
    // A release and a claim can cancel out in route totals. Only active
    // observers refetch, including the map and any open task dialog.
    invalidateTasks(client)
  }, [client, enabled, revision, tracks, result.dataUpdatedAt])
  return result
}

export function useTaskPage(params, enabled = true) {
  return useQuery({ ...taskPageQuery(params), enabled })
}

export function useDebounced(value, delay = 250) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return settled
}

export function useNearScreen() {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!window.IntersectionObserver) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '200px',
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return [ref, visible]
}

export function useTitle(title, description) {
  useLayoutEffect(() => {
    // Keep the server title while the public desk is loading.
    if (!title) return
    document.title = title
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
    const summary = typeof description === 'string' && description.trim()
    document.querySelector('meta[name="description"]')?.setAttribute('content', summary || title)
  }, [title, description])
}

export function useInitialAnchor(ready) {
  useEffect(() => {
    if (!ready || !location.hash || location.hash.startsWith('#route=')) return
    const frame = requestAnimationFrame(() =>
      // Rankings and the lazy map can still change height during an initial smooth scroll.
      document.getElementById(location.hash.slice(1))?.scrollIntoView({
        behavior: location.hash === '#lemmas' ? 'instant' : 'auto',
      }),
    )
    return () => cancelAnimationFrame(frame)
  }, [ready])
}
