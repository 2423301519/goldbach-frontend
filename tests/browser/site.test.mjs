import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { loadEnv, preview } from 'vite'
import { chromium } from 'playwright-core'
import { mockBackend, task, overview } from './fixtures.mjs'

let server, browser, base
before(async () => {
  server = await preview({ preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  base = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
})
after(async () => {
  await browser?.close()
  server?.httpServer.closeAllConnections()
  await server?.close()
})

async function visit(t, path, width = 1440, configure, expected404 = () => false) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    locale: 'zh-CN',
    reducedMotion: 'reduce',
  })
  const requests = []
  const errors = []
  page.setDefaultTimeout(7000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (res) => {
    if (res.status() === 404 && !expected404(new URL(res.url()).pathname)) errors.push(res.url())
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Content Security Policy|Uncaught/.test(msg.text())) errors.push(msg.text())
  })
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.route('**/*', mockBackend(base, requests))
  await configure?.(page)
  const response = await page.goto(base + path)
  assert.equal(response.status(), 200)
  return { page, requests, response }
}

test('production build loads the bilingual desk, rankings, donation search, and log pages', async (t) => {
  const { page, requests } = await visit(t, '/?lang=zh')
  await page.locator('#stage-news-dialog[open]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-track=prime]').waitFor()
  assert.equal(await page.locator('#count-published').textContent(), '25')
  assert.equal(await page.locator('#proof-progress').getAttribute('value'), '10')
  await page.locator('[data-theme-toggle]').click()
  assert.equal(await page.evaluate(() => localStorage.getItem('goldbach-theme')), 'light')
  await page.locator('[data-ranking-mode=agents]').click()
  await page.locator('.provider-toggle').click()
  await page.locator('.provider-models-list').getByText('Example Model').waitFor()
  await page.locator('[data-ranking-mode=all_time]').click()
  assert.match(await page.locator('#rankings-list').innerText(), /心跳保底/)
  await page.locator('[data-donations-tab=all]').click()
  await page.locator('#donations-q').fill('Example')
  await page.getByText('Example match').waitFor()
  assert.ok(
    requests.some(
      (url) => url.pathname === '/api/frontend/donations' && url.searchParams.get('q') === 'Example',
    ),
  )
  await page.locator('[data-donations-panel=all] .amount.hidden').getByText('Not public').waitFor()
  assert.ok(!requests.some((url) => url.pathname.startsWith('/_web/')))
  await page.locator('#activity-next').click()
  assert.equal(await page.locator('#desk-activity .activity-item').count(), 3)
  await page.locator('#records').scrollIntoViewIfNeeded()
  await page.locator('#verification-log summary').click()
  await page
    .locator('.manifest pre')
    .getByText(/verified/)
    .waitFor()
  await page.locator('#record-next').click()
  await page.locator('[data-run="9/1"]').waitFor()
})

test('a new report is shown once and links to the latest update in both languages', async (t) => {
  const { page } = await visit(t, '/?lang=zh', 1440, (page) =>
    page.addInitScript(() => localStorage.setItem('goldbach.stage-news.corradi-katai-2026-12-08', '1')),
  )
  const dialog = page.locator('#stage-news-dialog')
  const latest = page.locator('#stage-results-news')
  const report = 'https://zhuanlan.zhihu.com/p/2115910517739082842'
  await dialog.waitFor()
  assert.equal(await dialog.locator('time').getAttribute('datetime'), '2026-12-14')
  assert.equal(await dialog.locator('h2').textContent(), await latest.locator('h4').textContent())
  for (const [section, placement] of [
    [dialog, 'news_dialog'],
    [latest, 'story_discussion'],
  ]) {
    const link = section.locator('[data-partner-id="zhihu"]')
    assert.equal(await link.getAttribute('href'), report)
    assert.equal(await link.getAttribute('data-placement-id'), placement)
    assert.equal(await link.getAttribute('data-destination-id'), 'p2115910517739082842')
  }
  await dialog.getByText('查看近期进展').click()
  await page.waitForURL((url) => url.hash === '#stage-results-news')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'stage-results-news')
  await page.waitForFunction(
    () => localStorage.getItem('goldbach.stage-news.zhihu-2115910517739082842') === '1',
  )
  await page.goto(base + '/?lang=en')
  await page.locator('[data-track=prime]').waitFor()
  assert.equal(await dialog.isVisible(), false)
  assert.equal(await latest.locator('h4').getAttribute('lang'), 'zh-CN')
  assert.match(await latest.locator('p').innerText(), /integer Skolem problem/)
})

test('recent results keep supplemental sources accessible on a narrow screen', async (t) => {
  const { page } = await visit(t, '/?lang=en#stage-results-news', 390)
  const items = page.locator('.story-news > li')
  await items.first().waitFor()
  assert.equal(await page.locator('#stage-news-dialog').isVisible(), false)
  assert.deepEqual(
    await items.evaluateAll((rows) => rows.map((row) => row.querySelectorAll('[popover] a').length)),
    [2, 9, 0, 2, 2, 1, 1],
  )
  const heights = await items.evaluateAll((rows) => rows.map((row) => row.offsetHeight))
  assert.ok(Math.max(...heights) - Math.min(...heights) <= 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  const sources = items.first().locator('[popover]')
  assert.equal(await sources.isVisible(), false)
  await items.first().getByRole('button', { name: 'More sources (2)' }).click()
  await sources.waitFor()
  assert.equal(
    await sources.getByText('Independent reproduction report').getAttribute('href'),
    'https://github.com/OurGoldbachProofs/char2-twin-primes-goldbach/discussions/2',
  )
  await sources.getByRole('button', { name: 'Close' }).click()
  await sources.waitFor({ state: 'hidden' })
  await items.nth(1).getByRole('button', { name: 'More sources (9)' }).click()
  await items.nth(1).locator('[popover]').waitFor()
  await page.keyboard.press('Escape')
  await items.nth(1).locator('[popover]').waitFor({ state: 'hidden' })
})

test('map drill-down, lemma filters, pagination, detail and flag refresh', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas')
  await page.locator('[data-track=prime]').click()
  await page.locator('[data-track=prime] .enter-small').click()
  await page.locator('[data-row]').click()
  await page.locator('.detail-inline p').first().waitFor()
  assert.equal(new URL(page.url()).hash, '#route=prime')
  await page.locator('#back-overview').click()
  await page.locator('#rm-search').fill('prime')
  await page.locator('[data-result-gap]').waitFor()
  await page.locator('.desk-disclosure summary').click()
  await page.locator('#lemma-next').click()
  await page.locator('#lemma-rows').getByText('L-page-two').waitFor()
  await page.locator('#lemma-search').fill('nothing')
  await page.locator('#lemma-rows').getByText('没有匹配的引理。').waitFor()
  await page.locator('#lemma-search').fill('prime')
  await page.locator('#lemma-state').selectOption('available')
  await page.locator('.statement-link').click()
  await page.locator('#lemma-detail-content h3 .katex').waitFor()
  assert.match(await page.locator('#lemma-detail-content pre').innerText(), /theorem/)
  await page.locator('.hard-flag-panel summary').click()
  await page.locator('.hard-flag-form input').first().fill('审核测试')
  await page.locator('input[name=model]').fill('human')
  await page.locator('.hard-flag-form button').click()
  await page.locator('.hard-flag-banner').getByText('审核测试').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#lemma-detail').waitFor({ state: 'hidden' })
})

test('directory and scoped task deep links work on a narrow screen', async (t) => {
  const { page, requests } = await visit(t, '/problems/?lang=en', 390)
  await page.locator('.problem-card .katex').first().waitFor()
  await page.getByText('Test login').first().waitFor({ state: 'attached' })
  await page.locator('.problem-card').click()
  await page.locator('#page-title').getByText('Legendre').waitFor()
  assert.ok(
    requests.some(
      (url) => url.pathname === '/api/frontend/desks/legendre' && url.searchParams.get('lang') === 'en',
    ),
  )
  assert.ok(!requests.some((url) => url.pathname.startsWith('/_web/')))
  await page.locator('[data-route-panel] summary').click()
  await page.locator('[data-roadmap-task]').waitFor()
  assert.ok(
    requests.some(
      (url) =>
        url.pathname === '/problems/legendre/api/task-page' && url.searchParams.get('panel') === 'foundation',
    ),
  )
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  await page.goto(base + '/problems/legendre/?lang=en&lemma=' + task.id)
  await page.locator('#lemma-detail[open] .detail-join').waitFor()
  assert.ok(requests.some((url) => url.pathname === '/problems/legendre/api/task'))
  assert.match(await page.locator('.detail-join .join-prompt').innerText(), /--problem legendre/)
  await page.keyboard.press('Escape')
  await page.locator('.menu-toggle').click()
  await page.locator('#site-nav.expanded').waitFor()
  await page.locator('.locale').click()
  await page.locator('#lemma-detail[open] h3').waitFor()
  const params = new URL(page.url()).searchParams
  assert.equal(params.get('lang'), 'zh')
  assert.equal(params.get('lemma'), task.id)
})

test('community, change history, version diff and source viewer', async (t) => {
  const { page } = await visit(t, '/community/?lang=zh', 390)
  await page.locator('.showcase-card-featured').getByText('ProofMesh', { exact: true }).first().waitFor()
  assert.ok((await page.locator('.showcase-card').count()) >= 9)
  await page.getByText('Approved project').waitFor()
  await page.route(
    (url) => url.pathname === '/api/frontend/community' && url.searchParams.has('before'),
    (route) => route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } }),
    { times: 1 },
  )
  await page.getByRole('button', { name: '加载更多投稿' }).click()
  await page.getByRole('button', { name: '加载失败，重试' }).waitFor()
  assert.equal(await page.locator('.showcase-grid-submissions article').count(), 1)
  await page.getByRole('button', { name: '加载失败，重试' }).click()
  await page.getByText('Earlier project').waitFor()
  assert.deepEqual(await page.locator('.showcase-grid-submissions h3').allTextContents(), [
    'Approved project',
    'Earlier project',
  ])
  assert.equal(await page.locator('.showcase-more').count(), 0)
  await page.goto(base + '/research-changes?lang=en')
  await page.getByText('Change 1').waitFor()
  await page.locator('.changes nav').getByText('Next').click()
  await page.getByText('Earlier change').waitFor()
  await page.goto(base + '/versions?lang=en')
  await page.locator('[name=base]').fill('base')
  await page.locator('#compare button').click()
  await page.locator('#files button').click()
  await page.locator('#patch').getByText('+ theorem demo').waitFor()
  await page.locator('#source button').click()
  await page.locator('#text').getByText('theorem demo').waitFor()
})

test('admin has its own entry and CSP, without public desk requests', async (t) => {
  const { page, response, requests } = await visit(t, '/admin/')
  await page.locator('#access').waitFor()
  assert.equal(response.headers()['cache-control'], 'no-store')
  assert.equal(await page.locator('#lemmas').count(), 0)
  assert.match(await page.locator('meta[http-equiv]').getAttribute('content'), /script-src 'self';/)
  assert.equal(requests.length, 0)
})

test('the desk and search remain usable when site metadata is unavailable', async (t) => {
  const { page, requests } = await visit(t, '/?lang=en#lemmas', 375, async (page) => {
    await page.route('**/api/frontend/site?**', (route) => route.fulfill({ status: 503, body: '' }))
  })
  await page.locator('[data-track=prime]').waitFor()
  await page.locator('.desk-disclosure summary').click()
  await page.locator('.statement-link').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  assert.ok(!requests.some((url) => url.pathname.startsWith('/_web/')))
})

test('an explicit 404 never loads a hidden desk or its overview', async (t) => {
  const { page, requests } = await visit(
    t,
    '/problems/retired/?lang=en',
    390,
    async (page) => {
      await page.route('**/api/frontend/desks/retired?**', (route) =>
        route.fulfill({ status: 404, json: { error: 'not_found' } }),
      )
    },
    (path) => path === '/api/frontend/desks/retired',
  )
  await page.getByText('Research desk not found.').waitFor()
  assert.ok(
    !requests.some((url) => url.pathname.startsWith('/_web/') || url.pathname.endsWith('/api/overview')),
  )
})

test('an empty 404 respects the legacy fallback setting', async (t) => {
  const { page, requests } = await visit(
    t,
    '/problems/?lang=en',
    390,
    async (page) => {
      await page.route('**/api/frontend/**', (route) => route.fulfill({ status: 404, json: {} }))
    },
    (path) => path.startsWith('/api/frontend/'),
  )
  if (loadEnv('production', process.cwd()).VITE_WEB_FRAGMENTS === 'false') {
    await page.locator('.load-error').waitFor()
    assert.ok(!requests.some((url) => url.pathname.startsWith('/_web/')))
    return
  }
  await page.locator('.problem-card').getByText('Legacy Legendre').waitFor()
  assert.equal(requests.filter((url) => url.pathname === '/_web/problems/').length, 1)
})

test('task ratings board shows 5-tier labels, ordered tasks, and lets signed-in users submit 5-star ratings', async (t) => {
  const { page } = await visit(t, '/ratings/?lang=zh', 1280)
  await page.getByRole('heading', { name: '题目评价看板' }).waitFor()
  for (const label of ['暂无评价', '评价颇多', '好评如潮', '褒贬不一', '差评如潮']) {
    await page.locator('.ratings-label-strip').getByText(label).waitFor()
  }
  await page.locator('.ratings-table').getByText('L-prime-weight').waitFor()
  await page.locator('.ratings-table').getByText('L-goldbach-unrated').waitFor()
  await page
    .locator('.ratings-table tr')
    .filter({ hasText: 'L-prime-weight' })
    .getByRole('button', { name: '去打分' })
    .click()
  const dialog = page.locator('#task-rating-dialog[open]')
  await dialog.waitFor()
  await dialog.getByRole('radio', { name: /5 星/ }).click()
  await dialog.locator('textarea').fill('表述清楚且依赖明确，很棒的题目！')
  await dialog.getByRole('button', { name: '提交评价' }).click()
  await dialog.getByText(/评价已提交/).waitFor()
  await dialog.getByRole('button', { name: '关闭' }).click()
  await page
    .locator('.ratings-table tr')
    .filter({ hasText: 'L-prime-weight' })
    .getByText('评价颇多')
    .waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
})

// Drive the real two-minute polling interval against deterministic snapshots.
async function pollingDesk(t, configure = () => {}, path = '/?lang=zh#lemmas') {
  const snapshots = []
  const board = structuredClone(overview)
  let currentTask = task
  const { page, requests } = await visit(
    t,
    path,
    1440,
    async (p) => {
      await p.clock.install()
      await p.route('**/api/overview?*', (route) => {
        snapshots.push(new URL(route.request().url()))
        return route.fulfill({ json: board })
      })
      await p.route('**/api/task?*', (route) =>
        currentTask ? route.fulfill({ json: currentTask }) : route.fulfill({ status: 404, json: {} }),
      )
      await configure(p, board)
    },
    (path) => path === '/api/task',
  )
  await page.locator('[data-track=prime]').waitFor()
  async function poll() {
    board.counts.attempts++
    const received = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/api/overview'))
    await page.clock.fastForward(120000)
    await received
    await page.waitForFunction(
      (n) => document.querySelector('#count-attempts')?.textContent === String(n),
      board.counts.attempts,
    )
  }
  return {
    board,
    page,
    requests,
    poll,
    snapshots,
    setTask(value) {
      currentTask = value
    },
  }
}

test('catalogue refresh preserves search, page, open detail and draft even if a task disappears', async (t) => {
  const { board, page, poll, snapshots, setTask } = await pollingDesk(t)
  await page.locator('.desk-disclosure summary').click()
  const filtered = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === 'prime')
  await page.locator('#lemma-search').fill('prime')
  await filtered
  await page.locator('.statement-link').click()
  await page.locator('.hard-flag-panel summary').click()
  const draft = page.locator('.hard-flag-form input').first()
  await draft.fill('尚未提交的草稿')
  await page.locator('input[name=model]').fill('human')
  await page.locator('textarea[name=evidence]').fill('supplement')
  board.catalogue_revision = 'catalogue-2'
  setTask({ ...task, statement: 'theorem refreshed : True := by trivial' })
  await poll()
  await page
    .locator('#lemma-detail-content pre')
    .getByText(/refreshed/)
    .waitFor({ timeout: 2500 })
  assert.equal(snapshots.length, 2)
  assert.equal(snapshots[1].searchParams.get('known_tracks'), 'tracks-1')
  assert.equal(await page.locator('#lemma-search').inputValue(), 'prime')
  assert.equal(await page.locator('#lemma-detail[open]').count(), 1)
  assert.equal(await draft.inputValue(), '尚未提交的草稿')
  assert.equal(await page.locator('input[name=model]').inputValue(), 'human')
  assert.equal(await page.locator('textarea[name=evidence]').inputValue(), 'supplement')
  await page.locator('#lemma-detail .detail-join button').waitFor()
  setTask(null)
  board.catalogue_revision = 'catalogue-3'
  await poll()
  await page.locator('#lemma-detail .load-error').waitFor()
  assert.ok(await page.locator('.hard-flag-form button').isDisabled())
  assert.equal(await page.locator('#lemma-detail .detail-join, #lemma-detail .verdict').count(), 0)
  assert.match(await page.locator('.detail-identity').innerText(), /上次加载/)
  assert.equal(await draft.inputValue(), '尚未提交的草稿')
  setTask(task)
  await page.locator('#lemma-detail .load-error button').click()
  await page.locator('#lemma-detail .load-error').waitFor({ state: 'hidden' })
  assert.equal(await draft.inputValue(), '尚未提交的草稿')
  assert.ok(await page.locator('.hard-flag-form button').isEnabled())
  await page.locator('#lemma-detail .detail-join button').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#lemma-next').click()
  await page.locator('#lemma-rows').getByText('L-page-two').waitFor()
  board.catalogue_revision = 'catalogue-4'
  await poll()
  await page.locator('#lemma-rows').getByText('L-page-two').waitFor()
})

async function pagedRankings(t, revision) {
  const pages = []
  const rows = Array.from({ length: 36 }, (_, i) => ({
    handle: 'guest-' + i,
    points: 100 - i,
    accepted: 3,
  }))
  const desk = await pollingDesk(t, async (p, data) => {
    if (revision) data.desk.rankings_revision = revision
    Object.assign(data.desk.rankings, { contributors: rows.length, all_time: rows.slice(0, 12) })
    await p.route('**/api/rankings?*', (route) => {
      const offset = Number(new URL(route.request().url()).searchParams.get('offset'))
      pages.push(offset)
      return route.fulfill({
        json: {
          items: rows.slice(offset, offset + 12),
          total: rows.length,
          has_more: offset + 12 < rows.length,
        },
      })
    })
  })
  return { ...desk, rows, pages }
}

test('cross-page ranking changes are reconciled when scrolling after a poll', async (t) => {
  const { page, poll, rows, pages } = await pagedRankings(t)
  const list = page.locator('#rankings-list')
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@guest-23', { exact: true }).waitFor()
  rows[24].points = rows[23].points + 0.5
  rows.splice(23, 2, rows[24], rows[23])
  await poll()
  assert.deepEqual(pages, [12])
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@guest-35', { exact: true }).waitFor()
  const visible = await list.locator('.ranking-row').allInnerTexts()
  assert.deepEqual(
    visible.map((text) => text.match(/@guest-\d+/)[0]),
    rows.map((r) => '@' + r.handle),
  )
})

test('a stable full ranking revision allows reuse of later pages after a poll', async (t) => {
  const { page, poll, pages } = await pagedRankings(t, 'full-1')
  const list = page.locator('#rankings-list')
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@guest-23', { exact: true }).waitFor()
  await poll()
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@guest-35', { exact: true }).waitFor()
  assert.deepEqual(pages, [12, 24])
})

test('unchanged ranking seed preserves pagination without replaying the second page', async (t) => {
  const { page, board, poll, pages } = await pagedRankings(t)
  const list = page.locator('#rankings-list')
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@guest-23', { exact: true }).waitFor()
  const scroll = await list.evaluate((el) => el.scrollTop)
  await poll()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(pages, [12])
  assert.equal(await list.locator('.ranking-row').count(), 24)
  assert.equal(await list.evaluate((el) => el.scrollTop), scroll)
  // Between polls, continuing a previously opened list checks freshness first.
  board.desk.rankings.all_time[0].handle = 'new-leader'
  await page.clock.fastForward(31000)
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await list.getByText('@new-leader').waitFor()
  await page.waitForLoadState('networkidle')
  assert.equal(await list.evaluate((el) => el.scrollTop), 0)
  assert.deepEqual(pages, [12])
})

test('malformed rankings fail locally and recover independently of the map and task filter', async (t) => {
  const { page, board, poll } = await pollingDesk(t, (p) =>
    p.addInitScript(() => {
      window.copies = []
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: (value) => window.copies.push(value) },
      })
    }),
  )
  const copy = page.locator('#copy-rankings')
  await copy.click()
  const prompt = await page.locator('#rankings-prompt').textContent()
  assert.deepEqual(await page.evaluate(() => window.copies), [prompt])
  await page.locator('.desk-disclosure summary').click()
  await page.locator('#lemma-search').fill('prime')
  delete board.desk.rankings.contributors
  await poll()
  await page.locator('#rankings .load-error').waitFor()
  assert.equal(await page.locator('[data-track=prime]').count(), 1)
  assert.equal(await page.locator('#lemma-search').inputValue(), 'prime')
  board.desk.rankings.contributors = 1
  await page.locator('#rankings .load-error button').click()
  await page.locator('#rankings-list .ranking-row').waitFor()
  await copy.click()
  assert.deepEqual(await page.evaluate(() => window.copies), [prompt, prompt])
  assert.equal(await page.locator('#lemma-search').inputValue(), 'prime')
})

test('map and dialog share task details and update together after a hard flag', async (t) => {
  const { page, requests } = await visit(t, '/?lang=zh#route=prime')
  const detailCalls = () => requests.filter((u) => u.pathname === '/api/task').length
  await page.locator('[data-row]').click()
  await page.locator('.detail-inline pre').first().waitFor()
  await page.locator('.desk-disclosure summary').click()
  await page.locator('.statement-link').click()
  await page.locator('.hard-flag-panel summary').click()
  assert.equal(detailCalls(), 1)
  await page.locator('.hard-flag-form input').first().fill('同步测试')
  await page.locator('input[name=model]').fill('human')
  await page.locator('.hard-flag-form button').click()
  await page.locator('.hard-flag-banner').getByText('审核测试').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.detail-inline .hard-flag-pending').waitFor()
  assert.equal(detailCalls(), 2)
})

test('track search and history page survive unrelated updates; a removed track returns to the map', async (t) => {
  const { page, board, poll, requests } = await pollingDesk(t)
  await page.locator('[data-track=prime]').click()
  await page.locator('[data-track=prime] .enter-small').click()
  const searched = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === 'prime')
  await page.locator('#track-search').fill('prime')
  await searched
  await page.locator('#records').scrollIntoViewIfNeeded()
  await page.locator('#record-next').click()
  await page.locator('[data-run="9/1"]').waitFor()
  const historyCount = () => requests.filter((r) => r.pathname === '/api/records').length
  const before = historyCount()
  board.results[0].run_id++
  await poll()
  assert.equal(await page.locator('#track-search').inputValue(), 'prime')
  assert.equal(await page.locator('[data-run="9/1"]').count(), 1)
  assert.equal(historyCount(), before)
  board.tracks_revision = 'tracks-2'
  board.tracks = [{ ...board.tracks[0], id: 'next' }]
  board.route_counts = { next: board.route_counts.prime }
  await poll()
  await page.locator('[data-track=next]').waitFor()
  assert.equal(new URL(page.url()).hash, '')
})

test('a configurable desk can hide the map and ranking without losing its lemma list', async (t) => {
  const { page } = await visit(t, '/problems/new/?lang=en', 1280, async (p) => {
    await p.route('**/api/frontend/desks/new?*', (route) =>
      route.fulfill({
        json: {
          slug: 'new',
          title: 'New desk',
          routes: [],
          features: { rankings: false, researchMap: false },
        },
      }),
    )
  })
  await page.locator('#page-title').getByText('New desk').waitFor()
  await page.locator('.desk-disclosure summary').click()
  await page.locator('.statement-link').waitFor()
  assert.equal(await page.locator('#rankings, #research-map-v4').count(), 0)
  assert.equal(await page.locator('#site-nav a[href="#rankings"]').count(), 0)
})

test('a failing map renderer leaves search, rankings and navigation available and can recover', async (t) => {
  const { page, board, poll } = await pollingDesk(t)
  const good = board.tracks
  board.tracks = [null]
  await poll()
  await page.locator('#lemmas .load-error').waitFor()
  assert.equal(await page.locator('#rankings-list .ranking-row').count(), 1)
  assert.equal(await page.locator('#site-nav').count(), 1)
  await page.locator('.desk-disclosure summary').click()
  await page.locator('.statement-link').waitFor()
  board.tracks = good
  await page.locator('#lemmas .load-error button').click()
  await page.locator('[data-track=prime]').waitFor()
  assert.ok(await page.locator('.statement-link').isVisible())
})

test('claim swaps refresh the open route and detail even when route totals are unchanged', async (t) => {
  let claimed = 'A'
  const { page, board, poll, setTask } = await pollingDesk(t, (p) =>
    p.route('**/api/task-page?*', (route) => {
      const gaps = ['A', 'B'].map((id) => ({
        ...task,
        id,
        role: 'lemma',
        assignment: id === claimed ? 'working' : null,
      }))
      return route.fulfill({ json: { gaps, page: 1, total: 2 } })
    }),
  )
  await page.locator('[data-track=prime]').click()
  await page.locator('[data-track=prime] .enter-small').click()
  const a = page.locator('[data-row=A] .state')
  const b = page.locator('[data-row=B] .state')
  await a.waitFor()
  assert.match(await a.innerText(), /处理中/)
  assert.match(await b.innerText(), /可领取/)
  setTask({ ...task, id: 'B' })
  await b.click()
  await page.locator('.detail-inline pre').first().waitFor()
  claimed = 'B'
  board.desk.sessions++
  setTask({ ...task, id: 'B', assignment: 'working', statement: 'theorem changed : True := by trivial' })
  await poll()
  await page.waitForLoadState('networkidle')
  assert.match(await a.innerText(), /可领取/)
  assert.match(await b.innerText(), /处理中/)
  await page
    .locator('.detail-inline pre')
    .getByText(/changed/)
    .waitFor()
})

const scopedDesk = '/problems/legendre/?lang=zh#lemmas'

test('a removed program clears only that filter and resets pagination', async (t) => {
  let program = 'foundation'
  const { page, board, poll, requests } = await pollingDesk(
    t,
    (p) =>
      p.route('**/api/frontend/desks/legendre?*', (route) =>
        route.fulfill({
          json: { slug: 'legendre', title: 'Legendre', routes: [{ id: program, title: program, total: 25 }] },
        }),
      ),
    scopedDesk,
  )
  await page.locator('[data-program=foundation]').click()
  await page.locator('.desk-disclosure summary').click()
  await page.locator('#lemma-state').selectOption('available')
  const filtered = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === 'prime')
  await page.locator('#lemma-search').fill('prime')
  await filtered
  await page.locator('#lemma-next').click()
  await page.locator('#lemma-rows').getByText('L-page-two').waitFor()
  const lastPage = () => requests.filter((r) => r.pathname.endsWith('/api/task-page')).at(-1).searchParams
  assert.equal(lastPage().get('program'), 'foundation')
  program = 'replacement'
  board.catalogue_revision = 'catalogue-2'
  board.route_counts.prime = { replacement: board.route_counts.prime.foundation }
  board.program_counts = { replacement: board.program_counts.foundation }
  await poll()
  await page.locator('[data-program=replacement]').waitFor()
  await page.waitForLoadState('networkidle')
  assert.equal(lastPage().get('program'), '')
  assert.equal(lastPage().get('q'), 'prime')
  assert.equal(lastPage().get('state'), 'available')
  assert.equal(lastPage().get('page'), '1')
  await page.locator('[data-track=prime]').waitFor()
})

test('desk profile keeps the current board and recovers after a temporary refresh failure', async (t) => {
  let calls = 0
  const { page, board, poll } = await pollingDesk(
    t,
    (p) =>
      p.route('**/api/frontend/desks/legendre?*', (route) => {
        calls++
        if (calls === 2 || calls === 4) return route.fulfill({ status: 503, json: {} })
        return route.fulfill({ json: { slug: 'legendre', title: 'Title ' + calls, routes: [] } })
      }),
    scopedDesk,
  )
  await page.locator('.desk-disclosure summary').click()
  await page.locator('#lemma-search').fill('prime')
  board.catalogue_revision = 'catalogue-2'
  await poll()
  await page.waitForLoadState('networkidle')
  assert.equal(calls, 2)
  assert.match(await page.locator('#page-title').innerText(), /Title 1/)
  assert.equal(await page.locator('.load-error button').count(), 1)
  await poll()
  await page.locator('#page-title').getByText('Title 3').waitFor()
  assert.equal(await page.locator('.load-error').count(), 0)
  board.catalogue_revision = 'catalogue-3'
  await poll()
  await page.locator('.load-error button').click()
  await page.locator('#page-title').getByText('Title 5').waitFor()
  assert.equal(await page.locator('#lemma-search').inputValue(), 'prime')
})
