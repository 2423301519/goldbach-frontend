import test from 'node:test'
import assert from 'node:assert/strict'
import { filterRoutes, mergeOverview, researchMap, tracksForMap } from '../src/js/overview.mjs'
import { branchPaths, chainOf, layoutNetwork, routeDepths } from '../src/js/route-graph.mjs'
import { languageLink, routeFor, deskPath } from '../src/js/routes.mjs'
import { nextOffset, rankingSeed } from '../src/js/rankings.mjs'
import { currentDeskPrompt, homePrompt, sitePrompt, strings } from '../src/js/config.mjs'
import prompts from '../src/content/prompts.mjs'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { taskQuery, taskPageQuery, mapQueries, invalidateTasks } from '../src/api/tasks.mjs'
import { ApiError, fetchPublicJson, nextPoll, retryPublicRead } from '../src/api/http.mjs'
import { battleRatingSummary, feedbackCharLength, normalizeFeedbackInput, ratingSummaryBadge } from '../src/js/tasks.mjs'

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

test('map filters match counts within the chosen area and keep navigation totals stable', () => {
  const model = researchMap({
    tracks: [
      { id: 'weight', title: 'Prime weights', feeds: ['goal', 'removed', 'empty'] },
      { id: 'goal', title: 'Target', feeds: ['weight'] },
      { id: 'empty', title: 'No statements' },
    ],
    route_counts: {
      weight: {
        foundation: { total: 2, verified: 2 },
        grh: { total: 4, verified: 1, open: 3, open_target: 1 },
      },
      goal: { foundation: { total: 2, open: 2 } },
      empty: { grh: { total: 0 } },
      __core: { grh: { total: 4 } },
    },
  })
  const weight = model.byId.get('weight')
  assert.deepEqual(weight.feeds, ['goal'])
  assert.deepEqual(weight.upstream, ['goal'])
  assert.equal(weight.counts.pct, 50)
  assert.equal(weight.counts.total, 6)
  assert.equal(model.core.total, 4)
  assert.equal(model.goal.pct, 0)
  const matches = (state, program = '', query = '') =>
    filterRoutes(model.tracks, { state, program, query, lang: 'en' }).map((route) => route.id)
  assert.deepEqual(matches('all'), ['weight', 'goal'])
  assert.deepEqual(matches('open', 'foundation'), ['goal'])
  assert.deepEqual(matches('target', 'foundation'), [])
  assert.deepEqual(matches('target', 'grh', ' PRIME '), ['weight'])
  assert.deepEqual(matches('all', '', 'goal'), ['goal'])
})

test('secondary desks reuse published summaries and translate links to map route IDs', () => {
  const model = researchMap(
    { tracks: [], route_counts: { 'program-a': { a: { total: 3 } }, 'program-b': { b: { total: 7 } } } },
    new Map([
      ['a', 'First'],
      ['b', 'Second'],
    ]),
    [{ id: 'a', description: 'About the first route', feeds: [{ id: 'b' }] }],
  )
  assert.equal(model.tracks[0].description.en, 'About the first route')
  assert.deepEqual(model.tracks[0].feeds, ['program-b'])
  assert.deepEqual(model.tracks[1].upstream, ['program-a'])
  assert.equal(model.tracks[1].title.zh, 'Second')
})

test('classic map counts back from terminal routes and stops at cyclic references', () => {
  const tracks = [
    { id: 'start', feeds: ['end', 'middle'] },
    { id: 'middle', feeds: ['end'] },
    { id: 'end', feeds: [] },
    { id: 'a', feeds: ['b'] },
    { id: 'b', feeds: ['a'] },
  ]
  const model = { tracks, byId: new Map(tracks.map((track) => [track.id, track])) }
  const depths = routeDepths(model)
  assert.deepEqual(
    tracks.map((t) => depths.get(t.id)),
    [2, 1, 0, 2, 1],
  )
})

test('D3 preserves graph direction, excludes hidden edges and leaves the route snapshot intact', () => {
  const tracks = [
    { id: 'input', feeds: ['a', 'sibling'], upstream: [] },
    { id: 'a', feeds: ['b'], upstream: ['input', 'b'] },
    { id: 'b', feeds: ['a', 'output'], upstream: ['a'] },
    { id: 'output', feeds: [], upstream: ['b'] },
    { id: 'sibling', feeds: [], upstream: ['input'] },
  ].map((t) => ({ ...t, counts: { total: 4 } }))
  const model = { byId: new Map(tracks.map((t) => [t.id, t])) }
  const before = structuredClone(tracks)
  assert.deepEqual(chainOf(model, 'a'), new Set(['input', 'a', 'b', 'output']))
  const graph = layoutNetwork(tracks.slice(0, 4), 720, 440)
  assert.deepEqual(
    graph.links.map(({ source, target }) => [source.id, target.id]),
    [
      ['input', 'a'],
      ['a', 'b'],
      ['b', 'a'],
      ['b', 'output'],
    ],
  )
  assert.deepEqual(tracks, before)
  assert.ok(graph.nodes.every((node) => node.x > 0 && node.x < 720 && node.y > 0 && node.y < 440))
  const single = layoutNetwork([tracks[3]], 320, 400)
  assert.equal(single.nodes[0].x, 160)
  assert.deepEqual(branchPaths([], true), [])
  assert.equal(branchPaths(['input', 'a', 'b'], true).length, 3)
  assert.ok(!branchPaths(['a'], false)[0].d.includes('NaN'))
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

test('both languages offer a same-desk challenge search only after ordinary tasks', () => {
  for (const { home, problem } of Object.values(prompts)) {
    for (const [text, flag] of [
      [home, ''],
      [problem, ' --problem {slug}'],
    ]) {
      const regular = `goldbach-cli tasks${flag} --limit 20`
      const challenge = regular + ' --include-challenges --full-statement'
      assert.equal(text.split('goldbach-cli tasks ').length, 3)
      assert.ok(text.indexOf(regular) >= 0 && text.indexOf(regular) < text.indexOf(challenge))
      assert.ok(text.indexOf(challenge) < text.indexOf('goldbach-cli prepare ID'))
      assert.match(text, /challenge_only=true/)
    }
  }
  const gap = { id: 'L-example-test' }
  const assigned = strings.lemmaPrompt({ ...gap, challenge_only: true })
  assert.ok(assigned.includes(prompts.en.challenge))
  assert.ok(!strings.lemmaPrompt(gap).includes(prompts.en.challenge))
  assert.match(assigned, /prepare L-example-test/)
  assert.doesNotMatch(assigned, /goldbach-cli tasks/)
})

test('public prompts carry the full heartbeat, local check and private submission rules', () => {
  assert.match(homePrompt, /https:\/\/www.goldbach.tech\/join.txt/)
  assert.match(homePrompt, /\.agents\/skills\/goldbach-cli\/SKILL\.md/)
  assert.match(homePrompt, /https:\/\/www\.goldbach\.tech\/verified-imports\.json/)
  assert.match(homePrompt, /--problem <desk>/)
  assert.match(homePrompt, /hard_flag/)
  assert.match(homePrompt, /--kind refute/)
  assert.match(homePrompt, /renew-report LEASE_ID --problem goldbach/)
  for (const prompt of [homePrompt, sitePrompt, currentDeskPrompt]) {
    assert.match(prompt, /goldbach-cli doctor/)
    assert.match(prompt, /goldbach-cli skills show goldbach-cli/)
    assert.match(prompt, /POST https:\/\/www\.goldbach\.tech\/api\/v1\/mcp/)
    assert.match(prompt, /goldbach-cli rate \/ ratings/)
    assert.match(prompt, /--dry-run/)
    assert.match(prompt, /status_cmd/)
    assert.doesNotMatch(prompt, /tools\/goldbach\.py|goldbach_cli\.py|--no-kproof|\{(?:flag|slug|site)\}/)
  }
  assert.match(homePrompt, /goldbach-cli v3 desk list --json/)
  assert.match(sitePrompt, /goldbach-cli v3 desk list --json/)
  assert.match(sitePrompt, /goldbach-cli submit --gap ID --problem <desk> --dry-run/)
  assert.match(currentDeskPrompt, /goldbach-cli status --gap ID --problem goldbach --wait/)
  assert.doesNotMatch(currentDeskPrompt, /<desk>/)
  const text = strings.lemmaPrompt({ id: 'L-test', takes_cuts: true, imports: ['Mathlib'] })
  for (const keyword of [
    'Mathlib',
    '--kind cut',
    'renew-report',
    'goldbach-cli doctor',
    'goldbach-cli skills show goldbach-cli',
    '--out proof.lean',
    'submit --gap L-test --dry-run',
    'submit proof.lean --gap L-test --dry-run',
    'status --gap L-test --wait',
    'status_cmd',
    '--model MODEL_ID',
    'lake build',
    '--kind refute',
  ])
    assert.ok(text.includes(keyword), keyword)
  assert.doesNotMatch(text, /undefined|\{(?:gap|flag|slug|site)\}/)
})

test('retired public reads stop retrying and rate limits pause polling across filters', async (t) => {
  const client = new QueryClient()
  t.after(() => client.clear())
  let now = 1800000000000
  t.mock.method(Date, 'now', () => now)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls <= 2) return new Response('', { status: 410 })
    if (calls === 3) return new Response('', { status: 429, headers: { 'Retry-After': '180' } })
    return Response.json({ ok: true })
  })
  await assert.rejects(client.fetchQuery(taskQuery('removed')), { status: 410 })
  await assert.rejects(client.fetchQuery(taskPageQuery({ page: 1 })), { status: 410 })
  const observer = new QueryObserver(client, taskQuery('removed'))
  const unsubscribe = observer.subscribe(() => {})
  await invalidateTasks(client)
  unsubscribe()
  assert.equal(calls, 2)
  assert.equal(nextPoll(new ApiError(410, null, ''), 60000), false)
  assert.equal(retryPublicRead(0, new ApiError(503, null, '')), true)
  assert.equal(retryPublicRead(1, new ApiError(503, null, '')), false)
  assert.equal(retryPublicRead(0, new ApiError(429, null, '')), false)
  await assert.rejects(fetchPublicJson('api/fixture?filter=one'), (err) => nextPoll(err, 60000) === 180000)
  now += 1000
  await assert.rejects(fetchPublicJson('/api/fixture?filter=two'), { status: 429 })
  assert.equal(calls, 3)
  await fetchPublicJson('api/another')
  now += 179000
  await fetchPublicJson('api/fixture?filter=two')
  assert.equal(calls, 5)
  const dated = new ApiError(429, {}, '', new Date(now + 130000).toUTCString())
  assert.equal(nextPoll(dated, 60000), 130000)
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
  const partial = ratingSummaryBadge({
    rating_count: 1,
    avg_stars: null,
    human_count: 1,
    human_avg_stars: null,
    ai_count: 1,
    ai_avg_stars: '',
  })
  assert.equal(partial.avgStars, null)
  assert.equal(partial.humanAvg, null)
  assert.equal(partial.aiAvg, null)
  assert.equal(normalizeFeedbackInput('  第一行\n\n第二行  '), '第一行 第二行')
  assert.equal(feedbackCharLength('字'.repeat(100)), 100)
})

test('battle rating summary normalizes proved, projected open, and missing payloads', () => {
  assert.equal(battleRatingSummary(null), null)
  assert.equal(battleRatingSummary({ battle_rating: { rarity: 'UNKNOWN', power: 50 } }), null)
  const openCard = battleRatingSummary({
    battle_rating: {
      rarity: 'SSR',
      power: 64,
      live_rarity: 'R',
      live_power: 49,
      projected: true,
      dims: { M: 54, L: 35, I: 74, E: 20, T: 67 },
      rule_version: 'v1.1-calibrated-five-dimensions',
    },
  })
  assert.equal(openCard.rarity, 'SSR')
  assert.equal(openCard.power, 64)
  assert.equal(openCard.liveRarity, 'R')
  assert.equal(openCard.livePower, 49)
  assert.equal(openCard.projected, true)
  assert.equal(openCard.shortText, 'SSR 64')
  assert.match(openCard.title, /SSR/)
  assert.match(openCard.title, /M 54/)

  const provedCard = battleRatingSummary({
    rarity: 'ur',
    power: 69,
    projected: false,
    dims: { M: 70, L: 38, I: 65, E: 100, T: 72 },
  })
  assert.equal(provedCard.rarity, 'UR')
  assert.equal(provedCard.projected, false)
  assert.equal(provedCard.livePower, 69)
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
