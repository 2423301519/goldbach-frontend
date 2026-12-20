// @ts-check
import { QueryObserver, queryOptions } from '@tanstack/react-query'
import { lang, topic } from '../js/config.mjs'
import { allowAutoRead, fetchPublicJson, publicReadPolicy } from './http.mjs'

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
    ...publicReadPolicy,
    queryFn: async ({ signal }) => {
      /** @type {Task} */
      const task = await fetchPublicJson('api/task?lemma=' + encodeURIComponent(id), signal)
      if (!id || task?.id !== id) throw new Error('Invalid task detail')
      return task
    },
  })
}

/** @param {PageParams} params @param {AbortSignal} [signal] */
export async function loadTaskPage(params, signal) {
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
}

/** @param {PageParams} params */
export function taskPageQuery(params) {
  return queryOptions({
    queryKey: ['tasks', topic, lang, params],
    ...publicReadPolicy,
    staleTime: 30000,
    gcTime: 60000,
    queryFn: ({ signal }) => loadTaskPage(params, signal),
  })
}

/** @param {QueryClient} client @param {string} [id] */
export function invalidateTasks(client, id) {
  return Promise.all([
    client.invalidateQueries({ queryKey: id ? taskQuery(id).queryKey : ['task', topic], predicate: allowAutoRead }),
    client.invalidateQueries({ queryKey: ['tasks', topic], predicate: allowAutoRead }),
  ])
}

// The imperative map observes exactly the same query as the React table. Removing
// the last observer cancels its fetch without cancelling any other consumer.
/** @param {QueryClient} client */
export function mapQueries(client) {
  return {
    /** @param {string} id */
    detail: (id) => client.fetchQuery(taskQuery(id)),
    /**
     * @param {PageParams} params
     * @param {(data:TaskPage, retry:(()=>void)|null)=>void} render
     * @param {(retry:()=>void)=>void} fail
     */
    watchPage(params, render, fail) {
      const observer = new QueryObserver(client, {
        ...taskPageQuery(params),
        // Merely crossing staleTime must not replace the route's DOM or caret.
        notifyOnChangeProps: ['data', 'error', 'fetchStatus'],
      })
      // Retry the same key, including any focus used to find the initial page.
      const retry = () => {
        void observer.refetch()
      }
      /** @param {ReturnType<typeof observer.getCurrentResult>} result */
      const show = (result) => {
        if (result.isFetching) return
        // A failed refetch keeps the last page for this exact route/filter.
        if (!result.data) {
          if (result.isError) fail(retry)
          return
        }
        try {
          render(result.data, result.isError ? retry : null)
        } catch {
          fail(retry)
        }
      }
      const unsubscribe = observer.subscribe(show)
      show(observer.getCurrentResult())
      return unsubscribe
    },
  }
}
