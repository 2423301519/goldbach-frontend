import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { atlasEntry } from '../../src/js/atlas-data.mjs'

export const task = {
  id: 'L-prime-weight',
  plain_statement: { zh: '证明 $p + q = n$', en: 'Prove $p + q = n$' },
  statement: 'theorem example_statement : True := by trivial',
  program: 'foundation',
  map_route: 'prime',
  role: 'target',
  depends_on: [],
  points: 12,
  reported_users: 1,
  battle_rating: {
    rarity: 'SSR',
    power: 64,
    live_rarity: 'R',
    live_power: 49,
    projected: true,
    dims: { M: 54, L: 35, I: 74, E: 20, T: 67 },
    rule_version: 'v1.1-calibrated-five-dimensions',
  },
}
const run = { lemma_id: task.id, run_id: 10, run_attempt: 1, verdict: 'ACCEPTED', has_manifest: true }
export const overview = {
  catalogue_revision: 'catalogue-1',
  tracks_revision: 'tracks-1',
  available: 11,
  tracks: [
    {
      id: 'prime',
      title: { zh: '素数', en: 'Prime weights' },
      description: { zh: '研究素数', en: 'Study primes' },
      feeds: [],
    },
  ],
  counts: { published: 25, accepted: 10, open: 15, attempts: 34 },
  route_counts: { prime: { foundation: { total: 25, open: 15, verified: 10, open_target: 1 } } },
  panel_counts: { foundation: { working: 1, proved: 10 } },
  program_counts: { foundation: { total: 25, active: 1, verified: 10 } },
  results: [run],
  desk: {
    active: 7,
    sessions: 45,
    activities: Array.from({ length: 12 }, (_, i) => ({
      at: 1797139200 + i,
      kind: 'accepted',
      lemma_id: 'L-' + i,
    })),
    rankings: {
      hour: [],
      all_time: [{ handle: 'example', points: 27, accepted: 3, heartbeat_points: 1 }],
      contributors: 1,
      proofs: 3,
    },
    agent_rankings: {
      providers: [
        {
          name: 'Example AI',
          icon: 'provider-unknown',
          points: 10,
          accepted: 1,
          models: [{ name: 'Example Model', points: 10 }],
        },
      ],
      models: [],
      harnesses: [],
    },
  },
}
// The public graph includes a core lemma outside the route directory and an
// input published on another desk. Serve real hashed gzip files to the browser.
export async function mockAtlas(page, { descriptor = 'atlas', scale = 1, goal = false } = {}) {
  const route_counts = {
    prime: {
      foundation: { total: 10, verified: 5, open: 5, open_target: 1 },
      correlation: { total: 4, verified: 1 },
    },
    extra: { grh: { total: 2 }, exceptions: { total: 5 }, correlation: { total: 4, verified: 4 } },
    __core: { foundation: { total: 2, verified: 1 } },
  }
  const gaps = []
  const proved = []
  for (const [route, groups] of Object.entries(route_counts)) {
    for (const [program, group] of Object.entries(groups)) {
      for (const key of Object.keys(group)) group[key] *= scale
      const verified = group.verified || 0
      for (let i = 0; i < group.total; i++) {
        const id = `L-${route}-${program}-${i}`
        if (i < verified) proved.push(gaps.length)
        gaps.push({ id, program, map_route: route, proved: i < verified, plain_statement: { zh: id } })
      }
    }
  }
  const core = gaps.find((g) => g.map_route === '__core')
  core.depends_on = ['L-twin-primes-external']
  const input = gaps.find((g) => g.map_route === 'extra')
  input.depends_on = [core.id]
  const target = gaps.find((g) => g.program === 'foundation' && !g.proved)
  Object.assign(target, task, { depends_on: [input.id] })
  if (goal) gaps.push({ id: 'main-goal', program: 'correlation', map_route: '__goal', depends_on: [task.id] })
  const tracks = [...overview.tracks, { id: 'extra', title: '关联路线', feeds: ['prime'] }]
  const counts = {
    ...overview.counts,
    published: gaps.length,
    accepted: proved.length,
    open: gaps.length - proved.length,
  }
  const cdn = 'https://static.goldbach.tech/assets/site/staging/atlas/v1/'
  const files = new Map()
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
  const add = (data) => {
    const bytes = gzipSync(JSON.stringify(data))
    const hash = digest(bytes)
    files.set(cdn + hash + '.gz', bytes)
    return hash
  }
  const rows = gaps.map((gap) => atlasEntry(gap, 'zh'))
  const base = descriptor === 'atlas_delta' ? rows.slice(0, -1) : rows
  const proofs = Buffer.alloc(Math.ceil(rows.length / 8))
  for (const i of proved) proofs[i >> 3] |= 1 << (i & 7)
  const atlas = {
    v: 1,
    environment: 'staging',
    count: rows.length,
    core: add(base.map(({ text, proved, ...node }) => node)),
    zh: add(base.map((row) => row.text)),
    en: add(base.map((row) => 'Lemma ' + row.id)),
    proofs: proofs.toString('base64'),
  }
  if (descriptor === 'atlas_delta') {
    const { text, proved, ...node } = rows.at(-1)
    const bytes = gzipSync(JSON.stringify([{ index: base.length, ...node, zh: '新增引理', en: 'New lemma' }]))
    atlas.base_count = base.length
    atlas.delta = digest(bytes)
    await page.route('**/api/atlas-delta?sha256=' + atlas.delta, (route) =>
      route.fulfill({ body: bytes, contentType: 'application/octet-stream' }),
    )
  } else {
    // Older receipts may advertise a full origin copy. It must never be fetched.
    atlas.origin = true
  }
  const response = { ...overview, counts, tracks, route_counts }
  if (descriptor) response[descriptor] = atlas
  await page.route('**/api/overview?**', (route) => route.fulfill({ json: response }))
  await page.route(cdn + '*', (route) =>
    route.fulfill({
      body: files.get(route.request().url()),
      contentType: 'application/octet-stream',
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  // Record attempts even when another route intercepts them or they are aborted.
  const transfers = []
  page.on('request', (request) => {
    const url = request.url()
    const { pathname, search } = new URL(url)
    if (files.has(url)) transfers.push(url.slice(cdn.length, -3))
    else if (/^\/api\/(atlas|atlas-delta|catalogue-status|task-page)$/.test(pathname))
      transfers.push(pathname + search)
    else if (/\/atlas\/v1\/|\/assets\/goldbach-(core|zh|en)-/.test(pathname)) transfers.push(url)
  })
  return { atlas, rows, transfers, response }
}

const legendre = {
  slug: 'legendre',
  title: 'Legendre',
  question: 'Between squares?',
  formula: 'n² < p < (n+1)²',
  preview: false,
}
const directory =
  '<a class="problem-card" href="legendre/?lang=en#roadmap"><span class="problem-formula">n² &lt; p &lt; (n+1)²</span><h2>Legacy Legendre</h2><p>Between squares?</p></a>'

export function mockBackend(base, requests) {
  let flagged = false
  let myRating = null
  const buildRatingSummary = () => {
    if (!myRating) {
      return {
        rating_count: 1,
        avg_stars: 3.0,
        human_count: 0,
        human_avg_stars: null,
        ai_count: 1,
        ai_avg_stars: 3.0,
        distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
        label_key: 'mixed',
        label_zh: '褒贬不一',
        label_en: 'Mixed',
        last_rated_at: 1797139200,
      }
    }
    const avg = Number(((3 + myRating.stars) / 2).toFixed(2))
    const key = avg >= 4.2 ? 'overwhelmingly_positive' : avg >= 3.5 ? 'well_reviewed' : 'mixed'
    const zh =
      key === 'overwhelmingly_positive' ? '好评如潮' : key === 'well_reviewed' ? '评价颇多' : '褒贬不一'
    const en =
      key === 'overwhelmingly_positive'
        ? 'Overwhelmingly Positive'
        : key === 'well_reviewed'
          ? 'Well Reviewed'
          : 'Mixed'
    const dist = { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 }
    dist[myRating.stars] += 1
    return {
      rating_count: 2,
      avg_stars: avg,
      human_count: 1,
      human_avg_stars: myRating.stars,
      ai_count: 1,
      ai_avg_stars: 3.0,
      distribution: dist,
      label_key: key,
      label_zh: zh,
      label_en: en,
      last_rated_at: 1797139500,
    }
  }
  return async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (url.origin !== base) return route.abort()
    const json = (data) => route.fulfill({ json: data })
    const html = (body) => route.fulfill({ contentType: 'text/html', body })
    const params = url.searchParams
    if (path.startsWith('/_web/')) {
      requests.push(url)
      if (path === '/_web/problems/') return html(directory)
      return route.fulfill({ status: 404 })
    }
    if (!path.includes('/api/')) return route.continue()
    requests.push(url)
    if (path === '/api/frontend/site')
      return json({
        lang: params.get('lang'),
        groups: [],
        walls: [],
        credits: {},
        donations: {
          title: 'Support',
          tabs: { today: 'Today', all: 'All' },
          url: 'https://example.org/support',
          cta: 'Support',
          hidden_amount: 'Not public',
        },
      })
    if (path === '/api/frontend/account') return json({ label: 'Test login', url: '/auth/zhihu' })
    if (path === '/api/frontend/problems') return json({ items: [legendre] })
    if (path === '/api/frontend/desks/goldbach') return json({ slug: 'goldbach', routes: [] })
    if (path === '/api/frontend/desks/legendre')
      return json({
        ...legendre,
        routes: [
          { id: 'foundation', title: 'Basics', description: 'Primes', total: 25, feeds: [], refutations: [] },
        ],
        materials: [],
        prompt: 'join --problem legendre',
      })
    if (path === '/api/frontend/community')
      return json({
        items: [
          {
            title: params.get('before') === '9007199254740993' ? 'Earlier project' : 'Approved project',
            purpose: 'Study proofs',
            description: 'A proof library',
            author: 'Alice',
            url: 'https://example.org/project',
          },
        ],
        next_cursor: params.has('before') ? null : '9007199254740993',
        submit_url: '/auth/zhihu/community',
      })
    if (path === '/api/frontend/research-changes')
      return json({
        items: [
          {
            title: params.get('end') === '10' ? 'Earlier change' : 'Change 1',
            at: '2026-01-01',
            url: 'https://example.org/change',
          },
        ],
        previous_end: null,
        next_end: params.has('end') ? null : 10,
      })
    if (path === '/api/frontend/donations')
      return json({
        items: [
          {
            name: params.has('q') ? 'Example match' : 'Example',
            initial: 'E',
            anonymous: false,
            amount: null,
          },
        ],
        count_label: '1',
        empty: false,
        page: 1,
      })
    if (path === '/api/rankings' && url.searchParams.get('scope') === 'site') {
      const mode = url.searchParams.get('mode')
      if (mode === 'providers')
        return json({
          items: [
            {
              name: 'Site Provider',
              points: 180,
              accepted: 6,
              models: [{ name: 'Site Model A', points: 180, accepted: 6 }],
            },
          ],
          total: 1,
          has_more: false,
        })
      if (mode === 'models')
        return json({
          items: [{ name: 'Site Model A', points: 180, accepted: 6 }],
          total: 1,
          has_more: false,
        })
      if (mode === 'harnesses')
        return json({
          items: [{ name: 'codex', points: 180, accepted: 6 }],
          total: 1,
          has_more: false,
        })
      return json({
        items: [
          {
            handle: mode === 'hour' ? 'hour-leader' : 'site-leader',
            impact_points: mode === 'hour' ? 0 : 12.5,
            points: 42,
            accepted: 2,
          },
        ],
        total: mode === 'hour' ? 42 : 1,
        has_more: false,
      })
    }
    if (path.endsWith('/api/overview')) return json(overview)
    if (path.endsWith('/api/task-page')) {
      const page = Number(params.get('page') || 1)
      const rarity = (params.get('rarity') || 'all').toUpperCase()
      const matchesRarity = rarity === 'ALL' || rarity === task.battle_rating.rarity
      const rows =
        params.get('q') === 'nothing' || !matchesRarity
          ? []
          : [{ ...task, id: page === 2 ? 'L-page-two' : task.id }]
      return json({ gaps: rows, page, total: rows.length ? 25 : 0, has_edges: false })
    }
    if (path.endsWith('/api/task'))
      return json({ ...task, hard_flag: flagged ? { pending_review: true, reason_short: '审核测试' } : null })
    if (path.endsWith('/my-permission'))
      return json({ authenticated: true, can_flag: true, pending_count: 0, max_pending: 2 })
    if (path.endsWith('/hard-flag')) {
      flagged = request.method() === 'POST' && request.postDataJSON().source_channel === 'web'
      return json({ ok: flagged })
    }
    if (path === '/api/v1/task-ratings/board') {
      const s1 = buildRatingSummary()
      const s2 = {
        rating_count: 0,
        avg_stars: null,
        human_count: 0,
        human_avg_stars: null,
        ai_count: 0,
        ai_avg_stars: null,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        label_key: 'none',
        label_zh: '暂无评价',
        label_en: 'No ratings yet',
        last_rated_at: null,
      }
      const allItems = [
        {
          order_index: 1,
          task_id: task.id,
          desk: 'goldbach',
          desk_title_zh: '哥德巴赫猜想',
          desk_title_en: 'Goldbach',
          route_id: 'prime',
          role: 'target',
          status: 'open',
          origin: 'seed',
          plain_zh: task.plain_statement.zh,
          plain_en: task.plain_statement.en,
          points: 12,
          challenge_only: false,
          source: 'https://arxiv.org/abs/2501.00001',
          rating_summary: s1,
          battle_rating: task.battle_rating,
          my_rating: myRating,
        },
        {
          order_index: 2,
          task_id: 'L-goldbach-unrated',
          desk: 'goldbach',
          desk_title_zh: '哥德巴赫猜想',
          desk_title_en: 'Goldbach',
          route_id: 'prime',
          role: 'lemma',
          status: 'proved',
          origin: 'dynamic',
          plain_zh: '尚未评价的示例引理',
          plain_en: 'Unrated example lemma',
          points: 20,
          challenge_only: false,
          source: '',
          rating_summary: s2,
          battle_rating: {
            rarity: 'R',
            power: 49,
            live_rarity: 'R',
            live_power: 49,
            projected: false,
            dims: { M: 8, L: 4, I: 65, E: 100, T: 100 },
            rule_version: 'v1.1-calibrated-five-dimensions',
          },
          my_rating: null,
        },
      ]
      const labelFilter = params.get('label')
      const rarityFilter = (params.get('rarity') || 'all').toUpperCase()
      const filtered = allItems.filter((it) => {
        if (labelFilter && labelFilter !== 'all' && it.rating_summary.label_key !== labelFilter) return false
        if (rarityFilter !== 'ALL' && it.battle_rating?.rarity !== rarityFilter) return false
        return true
      })
      const counts = {
        none: 1,
        well_reviewed: 0,
        overwhelmingly_positive: 0,
        mixed: 0,
        overwhelmingly_negative: 0,
      }
      counts[s1.label_key] += 1
      return json({
        total: filtered.length,
        limit: 24,
        offset: 0,
        sort: params.get('sort') || 'order',
        viewer: {
          authenticated: true,
          auth_state: 'ready',
          display_name: '测试评委',
          author_handle: 'tester',
        },
        stats: {
          total_tasks: 2,
          rated_tasks: 1,
          total_ratings: s1.rating_count,
          human_ratings: s1.human_count,
          ai_ratings: s1.ai_count,
          overall_avg_stars: s1.avg_stars,
          label_counts: counts,
          rarity_counts: { UR: 0, SSR: 1, SR: 0, R: 1, N: 0 },
        },
        desks: [{ slug: 'goldbach', title_zh: '哥德巴赫猜想', title_en: 'Goldbach' }],
        items: filtered,
      })
    }
    if (/^\/api\/v1\/tasks\/[^/]+\/rating$/.test(path)) {
      if (request.method() === 'POST') {
        const body = request.postDataJSON()
        const existed = Boolean(myRating)
        myRating = {
          id: 'rt-mock-1',
          task_id: task.id,
          desk: 'goldbach',
          rater_type: 'human',
          stars: body.stars,
          feedback: body.feedback || '',
          source_channel: 'web',
          created_at: 1797139500,
          updated_at: 1797139500,
        }
        return json({
          action: existed ? 'updated' : 'created',
          task_id: task.id,
          desk: 'goldbach',
          rating: myRating,
          rating_summary: buildRatingSummary(),
        })
      }
      return json({
        authenticated: true,
        auth_state: 'ready',
        viewer: { display_name: '测试评委', author_handle: 'tester' },
        task_id: task.id,
        desk: 'goldbach',
        rating_summary: buildRatingSummary(),
        my_rating: myRating,
        my_ratings: myRating ? [myRating] : [],
        feedback_max_chars: 100,
      })
    }
    if (path.endsWith('/api/records')) {
      const page = Number(params.get('page'))
      return json({ results: [{ ...run, run_id: page === 2 ? 9 : 10 }], page, pages: 2, total: 6 })
    }
    if (path.endsWith('/api/record-manifest')) return json({ manifest: { verified: 'example' } })
    if (path === '/api/versions/diff')
      return json(
        params.has('path')
          ? { patch: '+ theorem demo' }
          : {
              base: 'base',
              head: 'head',
              total: 1,
              added: 1,
              deleted: 0,
              files: [{ path: 'lean/demo.lean', added: 1 }],
            },
      )
    if (path === '/api/versions/source') return route.fulfill({ body: 'theorem demo' })
    if (path === '/api/share-card') return route.fulfill({ status: 401, json: { error: 'login' } })
    if (['/api/track', '/api/analytics/v2', '/api/presence'].includes(path)) return json({})
    return route.fulfill({ status: 404, json: { error: 'No fixture for ' + path } })
  }
}
