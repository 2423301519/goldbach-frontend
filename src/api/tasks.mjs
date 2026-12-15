// @ts-check
import { QueryObserver, queryOptions } from '@tanstack/react-query'
import { lang, topic } from '../js/config.mjs'
import { ApiError, fetchPublicJson } from './http.mjs'

/** @typedef {import('@tanstack/react-query').QueryClient} QueryClient */
/** @typedef {{id:string, map_route?:string, [field:string]:unknown}} Task */
/** @typedef {{gaps:Task[], page:number, total:number, has_edges?:boolean}} TaskPage */
/** @typedef {Record<string, string | number>} PageParams */

/** @param {string} id */
export function taskQuery(id) {
  return queryOptions({
    queryKey: ['task', topic, id],
    enabled: !!id,
    staleTime: 30000,
    gcTime: 60000,
    retry: (attempt, error) => !(error instanceof ApiError && error.status === 404) && attempt < 1,
    queryFn: async ({ signal }) => {
      /** @type {Task} */
      const task = await fetchPublicJson('api/task?lemma=' + encodeURIComponent(id), signal)
      if (!id || task?.id !== id) throw new Error('Invalid task detail')
      return task
    },
  })
}

/** @param {PageParams} params */
export function taskPageQuery(params) {
  return queryOptions({
    queryKey: ['tasks', topic, lang, params],
    staleTime: 30000,
    gcTime: 60000,
    queryFn: async ({ signal }) => {
      const search = new URLSearchParams({ lang })
      for (const [name, value] of Object.entries(params)) search.set(name, String(value))
      /** @type {TaskPage} */
      const result = await fetchPublicJson('api/task-page?' + search, signal)
      if (
        !Array.isArray(result?.gaps) ||
        !result.gaps.every((gap) => typeof gap?.id === 'string') ||
        !Number.isSafeInteger(result.page) ||
        result.page < 1 ||
        !Number.isSafeInteger(result.total) ||
        result.total < 0
      )
        throw new Error('Invalid task page')
      return result
    },
  })
}

/** @param {QueryClient} client @param {string} [id] */
export function invalidateTasks(client, id) {
  return Promise.all([
    client.invalidateQueries({ queryKey: id ? taskQuery(id).queryKey : ['task', topic] }),
    client.invalidateQueries({ queryKey: ['tasks', topic] }),
  ])
}

// The imperative map observes exactly the same query as the React table. Removing
// the last observer cancels its fetch without cancelling any other consumer.
/** @param {QueryClient} client */
export function mapQueries(client) {
  return {
    /** @param {string} id */
    detail: (id) => client.fetchQuery(taskQuery(id)),
    /** @param {PageParams} params @param {(data:TaskPage)=>void} render @param {()=>void} fail */
    watchPage(params, render, fail) {
      const observer = new QueryObserver(client, {
        ...taskPageQuery(params),
        // Merely crossing staleTime must not replace the route's DOM or caret.
        notifyOnChangeProps: ['data', 'error', 'fetchStatus'],
      })
      /** @param {ReturnType<typeof observer.getCurrentResult>} result */
      const show = (result) => {
        if (result.isFetching) return
        if (result.isError) return fail()
        if (result.isSuccess) {
          try {
            render(result.data)
          } catch {
            fail()
          }
        }
      }
      const unsubscribe = observer.subscribe(show)
      show(observer.getCurrentResult())
      return unsubscribe
    },
  }
}
