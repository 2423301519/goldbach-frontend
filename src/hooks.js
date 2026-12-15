import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateTasks, taskPageQuery } from './api/tasks.mjs'
import { overviewQuery } from './api/overview'
import { lang, topic } from './js/config.mjs'
import { frontendData } from './js/frontend.mjs'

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
  const result = useQuery({ ...overviewQuery(client), enabled })
  const revision = result.data?.catalogue_revision
  const tracks = result.data?.tracks_revision
  const latest = result.data?.results[0]
  const run = latest && latest.run_id + '/' + latest.run_attempt
  const previous = useRef()
  useEffect(() => {
    if (!result.data) return
    const old = previous.current
    previous.current = { revision, tracks, run, routes: result.data.route_counts }
    if (!old) return
    const catalogueChanged = old.revision !== revision || old.tracks !== tracks
    if (catalogueChanged) {
      client.invalidateQueries({ queryKey: ['frontend', 'desks/' + (topic || 'goldbach'), lang] })
    }
    if (catalogueChanged || old.run !== run || old.routes !== result.data.route_counts)
      invalidateTasks(client)
  }, [client, revision, tracks, run, result.data])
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
      document.getElementById(location.hash.slice(1))?.scrollIntoView(),
    )
    return () => cancelAnimationFrame(frame)
  }, [ready])
}
