import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { allowAutoRead, fetchPublicJson, nextPoll } from './http.mjs'
import { mergeOverview } from '../js/overview.mjs'
import { lang, topic, OVERVIEW_MIN_INTERVAL } from '../js/config.mjs'

export interface Overview {
  counts: { published: number; attempts: number; accepted: number; open: number }
  results: { run_id: string | number; run_attempt: number; lemma_id: string }[]
  catalogue_revision?: string
  tracks_revision?: string
  route_counts?: Record<string, unknown>
  tracks: { id: string; feeds?: string[] }[]
  desk?: {
    rankings_revision?: string
    rankings?: { contributors: number; proofs: number; all_time: unknown[]; hour: unknown[] }
    agent_rankings?: Record<string, unknown>
  }
}

export function validRankings(rankings: NonNullable<Overview['desk']>['rankings']) {
  return (
    Number.isSafeInteger(rankings?.contributors) &&
    Number.isSafeInteger(rankings?.proofs) &&
    Array.isArray(rankings?.all_time) &&
    Array.isArray(rankings?.hour)
  )
}

export function overviewQuery(client: QueryClient) {
  const queryKey = ['overview', topic, lang] as const
  return queryOptions({
    queryKey,
    queryFn: async ({ signal }): Promise<Overview> => {
      const previous = client.getQueryData<Overview>(queryKey)
      const params = new URLSearchParams({ lang })
      const known = previous?.tracks_revision || previous?.catalogue_revision
      if (known) params.set('known_tracks', known)
      const next = await fetchPublicJson('api/overview?' + params, signal)
      return mergeOverview(previous, next)
    },
    refetchInterval: (query) => nextPoll(query.state.error, 120000),
    staleTime: OVERVIEW_MIN_INTERVAL,
    refetchOnWindowFocus: allowAutoRead,
  })
}
