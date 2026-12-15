import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchPublicJson, loadTaskPage } from './js/api.mjs'
import { lang, topic, OVERVIEW_MIN_INTERVAL } from './js/config.mjs'
import { frontendData } from './js/frontend.mjs'
import { mergeOverview } from './js/overview.mjs'

export function useFrontend(resource, params = {}) {
  return useQuery({
    queryKey: ['frontend', resource, lang, params],
    queryFn: ({ signal }) => frontendData(resource, params, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
}

export function useOverview(enabled = true) {
  const client = useQueryClient()
  const queryKey = ['overview', topic, lang]
  const result = useQuery({
    queryKey,
    enabled,
    queryFn: async ({ signal }) => {
      const previous = client.getQueryData(queryKey)
      const params = new URLSearchParams({ lang })
      const known = previous?.tracks_revision || previous?.catalogue_revision
      if (known) params.set('known_tracks', known)
      const next = await fetchPublicJson('api/overview?' + params, signal, 30000)
      return mergeOverview(previous, next)
    },
    refetchInterval: 120000,
    staleTime: OVERVIEW_MIN_INTERVAL,
    refetchOnWindowFocus: true,
  })
  const revision = result.data?.catalogue_revision
  const lastRevision = useRef()
  useEffect(() => {
    if (!revision) return
    if (lastRevision.current && lastRevision.current !== revision) window.location.reload()
    lastRevision.current = revision
  }, [revision])
  return result
}

export function useTaskPage(params, enabled = true) {
  return useQuery({
    queryKey: ['tasks', topic, lang, params],
    enabled,
    queryFn: ({ signal }) => loadTaskPage(params, signal),
  })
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
  useEffect(() => {
    if (title) {
      document.title = title
      document.querySelector('[property="og:title"]').content = title
    }
    if (description) document.querySelector('[name="description"]').content = description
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
