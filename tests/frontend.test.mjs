import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeOverview, tracksForMap } from '../src/js/overview.mjs'
import { languageLink, routeFor, deskPath } from '../src/js/routes.mjs'
import { nextOffset, rankingSeed } from '../src/js/rankings.mjs'
import { homePrompt, strings } from '../src/js/config.mjs'
import { QueryClient } from '@tanstack/react-query'
import { taskQuery, taskPageQuery, mapQueries, invalidateTasks } from '../src/api/tasks.mjs'
import { feedbackCharLength, normalizeFeedbackInput, ratingSummaryBadge } from '../src/js/tasks.mjs'

test('desk links preserve the requested lemma, language and graph state', () => {
  assert.deepEqual(routeFor('/problems/legendre/'), { page: 'desk', topic: 'legendre' })
  assert.equal(routeFor('/problems/legendre/api/task').page, 'missing')
  assert.equal(routeFor('/problems/').page, 'directory')
  assert.equal(routeFor('/ratings/').page, 'ratings')
  assert.equal(routeFor('/', '?view=ratings&lang=zh').page, 'ratings')
  assert.equal(routeFor('/versions').page, 'versions')
  assert.equal(deskPath('goldbach'), '/')
  assert.equal(deskPath('abc'), '/problems/abc/')
  assert.equal(
    languageLink('https://example.org/problems/abc/?lang=zh&lemma=A%2FB#route=x', 'en'),
    '/problems/abc/?lang=en&lemma=A%2FB#route=x',
  )
})

test('overview keeps unchanged tracks and accepts a fresh, empty catalogue', () => {
  const old = { tracks: [{ id: 'a' }], tracks_revision: 'rev' }
  const response = { counts: { published: 0 }, results: [] }
  assert.deepEqual(mergeOverview(old, response), { ...old, ...response })
  assert.deepEqual(mergeOverview(old, { ...response, tracks: [] }).tracks, [])
  assert.throws(() => mergeOverview(old, {}))
})

test('map falls back to the other locale and ignores absent downstream routes', () => {
  const tracks = tracksForMap([
    { id: 'a', title: { zh: '甲' }, feeds: ['b', 'removed'] },
    { id: 'b', title: { en: 'Second' } },
  ])
  assert.equal(tracks[0].title.en, '甲')
  assert.equal(tracks[1].title.zh, 'Second')
  assert.deepEqual(tracks[0].feeds, ['b'])
})

test('ranking pagination handles both sources and stops on empty responses', () => {
  const desk = {
    rankings: { contributors: 22, all_time: [1, 2] },
    agent_rankings: { providers: [1], totals: { providers: 1 } },
  }
  const seed = rankingSeed(desk, 'all_time')
  assert.equal(nextOffset(seed, [seed]), 2)
  assert.equal(rankingSeed(desk, 'providers').has_more, false)
  const last = { items: [], has_more: true, total: 22 }
  assert.equal(nextOffset(last, [seed, last]), undefined)
})

test('public prompts carry the full heartbeat, local check and private submission rules', () => {
  assert.match(homePrompt, /https:\/\/www.goldbach.tech\/join.txt/)
  assert.match(homePrompt, /renew-report LEASE_ID --problem goldbach/)
  const text = strings.lemmaPrompt({ id: 'L-test', takes_cuts: true, imports: ['Mathlib'] })
  for (const keyword of [
    'Mathlib',
    '--kind cut',
    'renew-report',
    '--gap L-test',
    '--model MODEL_ID',
    'lake build',
    '--kind refute',
  ])
    assert.ok(text.includes(keyword), keyword)
  assert.doesNotMatch(text, /undefined|\{(?:gap|flag|slug|site)\}/)
})

test('task detail deduplicates in-flight requests, invalidates and retries errors', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'api/task?lemma=L-test')
    calls++
    return calls === 2 ? new Response('', { status: 503 }) : Response.json({ id: 'L-test' })
  })
  const client = new QueryClient()
  t.after(() => client.clear())
  const map = mapQueries(client)
  const request = map.detail('L-test')
  const concurrent = client.fetchQuery(taskQuery('L-test'))
  assert.deepEqual(await request, { id: 'L-test' })
  assert.equal(await concurrent, await request)
  assert.equal(calls, 1)
  await invalidateTasks(client, 'L-test')
  await assert.rejects(client.fetchQuery({ ...taskQuery('L-test'), retry: false }))
  await map.detail('L-test')
  assert.equal(calls, 3)
})

test('rating summary badge and 100-char private feedback helpers normalize cleanly', () => {
  const empty = ratingSummaryBadge(null)
  assert.equal(empty.key, 'none')
  assert.equal(empty.hasRatings, false)
  const rated = ratingSummaryBadge({
    rating_summary: {
      rating_count: 5,
      avg_stars: 4.6,
      human_count: 3,
      human_avg_stars: 4.67,
      ai_count: 2,
      ai_avg_stars: 4.5,
      label_key: 'overwhelmingly_positive',
      label_zh: '好评如潮',
      label_en: 'Overwhelmingly Positive',
    },
  })
  assert.equal(rated.key, 'overwhelmingly_positive')
  assert.equal(rated.hasRatings, true)
  assert.equal(rated.shortText, '★ 4.6 (5)')
  assert.equal(normalizeFeedbackInput('  第一行\n\n第二行  '), '第一行 第二行')
  assert.equal(feedbackCharLength('字'.repeat(100)), 100)
})

test('map and list observers share one active task page and cancel only when both leave', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', (url, { signal }) => {
    calls.push({ url, signal })
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  })
  const client = new QueryClient()
  t.after(() => client.clear())
  const source = mapQueries(client)
  const cancelOne = source.watchPage({ page: 1, q: 'prime' }, assert.fail, assert.fail)
  const cancelTwo = source.watchPage({ q: 'prime', page: 1 }, assert.fail, assert.fail)
  assert.equal(calls.length, 1)
  cancelOne()
  assert.equal(calls[0].signal.aborted, false)
  cancelTwo()
  assert.equal(calls[0].signal.aborted, true)
})

test('invalid task responses do not overwrite the previous good snapshot', async (t) => {
  const client = new QueryClient()
  t.after(() => client.clear())
  const page = taskPageQuery({ page: 1 })
  const good = { page: 1, total: 1, gaps: [{ id: 'L-test' }] }
  client.setQueryData(page.queryKey, good)
  const bad = [
    { gaps: [null], page: 1, total: 1 },
    { ...good, page: 0 },
    { ...good, total: -1 },
  ]
  t.mock.method(globalThis, 'fetch', async () => Response.json(bad.shift() || { id: 'L-another' }))
  while (bad.length) {
    await assert.rejects(client.fetchQuery({ ...page, staleTime: 0, retry: false }), /Invalid task page/)
    assert.deepEqual(client.getQueryData(page.queryKey), good)
  }
  await assert.rejects(client.fetchQuery({ ...taskQuery('L-test'), retry: false }), /Invalid task detail/)
  assert.throws(() => mergeOverview(null, { counts: {}, results: [] }), /Invalid overview/)
})
