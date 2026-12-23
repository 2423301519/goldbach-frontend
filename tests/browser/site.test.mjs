import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { loadEnv, preview } from 'vite'
import { chromium } from 'playwright-core'
import { fitFocus } from '../../src/js/atlas-camera.mjs'
import { atlasGraph, atlasLayout, traceAtlas } from '../../src/js/atlas-layout.mjs'
import { mockAtlas, mockBackend, overview, task } from './fixtures.mjs'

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

async function visit(t, path, width = 1440, configure, expected404 = () => false, touch = false) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    locale: 'zh-CN',
    hasTouch: touch,
    isMobile: touch,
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

test('site and desk prompts copy distinct scopes and the leaderboard links to the localized directory', async (t) => {
  for (const [path, lang, slug, width] of [
    ['/', 'zh', 'goldbach', 1440],
    ['/problems/legendre/', 'en', 'legendre', 360],
  ]) {
    const { page } = await visit(t, path + '?lang=' + lang, width, (p) =>
      p.addInitScript(() => {
        window.copies = []
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: (value) => window.copies.push(value) },
        })
      }),
    )
    if (path === '/') {
      await page.locator('#stage-news-dialog[open]').waitFor()
      await page.keyboard.press('Escape')
    }
    const site = page.locator('#copy-site-prompt')
    const desk = page.locator('#copy-prompt')
    await site.waitFor()
    const left = await site.boundingBox()
    const right = await desk.boundingBox()
    assert.ok(left.x < right.x && right.x + right.width <= width)
    assert.ok(Math.abs(left.y - right.y) < 1)
    await site.click()
    await desk.click()
    const copies = await page.evaluate(() => window.copies)
    assert.equal(copies.length, 2)
    assert.ok(copies[0].includes('/problems/?lang=' + lang))
    assert.match(copies[0], /tasks --problem <desk>/)
    assert.ok(copies[0].includes('tasks --problem <desk> --limit 20 --include-challenges --full-statement'))
    assert.match(copies[0], /challenge_only=true/)
    assert.match(copies[0], /submit --gap ID --problem <desk>/)
    assert.ok(copies[1].includes('--problem ' + slug))
    assert.match(copies[0], /goldbach-cli skills show goldbach-cli/)
    assert.match(copies[0], /submit proof\.lean --gap ID --problem <desk> --dry-run/)
    if (path === '/') {
      assert.ok(
        copies[1].includes('tasks --problem goldbach --limit 20 --include-challenges --full-statement'),
      )
      assert.match(copies[1], /goldbach-cli status --gap ID --problem goldbach --wait/)
      assert.doesNotMatch(copies[1], /<desk>|goldbach_cli\.py/)
    }
    const seats = page.locator('#site-rankings .site-ranking-seats')
    await seats.getByText(lang === 'zh' ? '下一席位 #2' : 'Next seat #2').waitFor()
    const more = page.locator('#site-rankings .more-problems')
    assert.equal(await more.getAttribute('href'), '/problems/?lang=' + lang)
    await more.click()
    await page.waitForURL(base + '/problems/?lang=' + lang)
    await page
      .getByRole('heading', { name: lang === 'zh' ? '更多猜想' : 'Research problems', exact: true })
      .first()
      .waitFor()
  }
})

test('task impact shows direct credits and keeps pending attribution private', async (t) => {
  for (const settled of [true, false]) {
    const impact = {
      status: settled ? 'settled' : 'pending_author',
      base_points: 1000,
      contributor_count: settled ? 4 : 0,
      reason: 'private diagnostic',
      imports: [{ module: 'Research.A', handle: 'alice', status: 'eligible' }],
    }
    const { page } = await visit(t, '/problems/legendre/?lang=zh&lemma=' + task.id, 390, async (p) => {
      await p.route('**/api/task?*', (route) =>
        route.fulfill({ json: { ...task, proved: true, resolved: true } }),
      )
      await p.route('**/api/v1/tasks/' + task.id, (route) =>
        route.fulfill({ json: { id: task.id, impact: { ...impact, task_id: task.id } } }),
      )
    })
    const section = page.locator('#lemma-detail[open] .detail-impact')
    await section.waitFor()
    if (settled) {
      assert.match(await section.innerText(), /每人另得 250 影响分/)
      await section.locator('summary').click()
      assert.match(await section.innerText(), /Research.A · @alice · 已计入/)
    } else {
      assert.match(await section.innerText(), /影响分待结算/)
      assert.doesNotMatch(await section.textContent(), /alice|Research.A|private diagnostic|已计入/)
    }
  }
})

test('production build loads the bilingual desk, rankings, donation search, and log pages', async (t) => {
  const { page, requests } = await visit(t, '/?lang=zh')
  await page.locator('#stage-news-dialog[open]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-track=prime]').waitFor()
  assert.equal(await page.locator('#count-published').textContent(), '25')
  assert.equal(await page.locator('#proof-progress').getAttribute('value'), '10')
  await page.locator('[data-theme-toggle]').click()
  assert.equal(await page.evaluate(() => localStorage.getItem('goldbach-theme')), 'light')
  await page.locator('#site-rankings-list').getByText('@site-leader').waitFor()
  const impact = page.locator('#site-rankings-list .ranking-impact')
  assert.equal(await impact.innerText(), '影响分 12.5')
  await page.locator('#site-rankings .ranking-impact-method summary').click()
  assert.match(await page.locator('#site-rankings .ranking-impact-method').innerText(), /250 影响分/)
  const siteHeading = page.locator('#site-rankings .rankings-heading')
  assert.doesNotMatch(await siteHeading.innerText(), /位贡献者/)
  await page.locator('[data-site-mode=hour]').click()
  await page.locator('#site-rankings-list').getByText('@hour-leader').waitFor()
  assert.equal(await impact.innerText(), '影响分 0')
  assert.match(await siteHeading.innerText(), /已上榜 42 席/)
  assert.match(await siteHeading.innerText(), /下一席位 #43/)
  assert.doesNotMatch(await siteHeading.innerText(), /位贡献者/)
  await page.locator('[data-site-mode=agents]').click()
  await page.locator('#site-rankings .agent-ranking-row').getByText('Site Provider').waitFor()
  assert.equal(await page.locator('#site-rankings .ranking-impact-method').count(), 0)
  assert.match(await siteHeading.innerText(), /下一席位 #2/)
  await page.locator('#site-rankings .provider-toggle').click()
  await page.locator('#site-rankings .provider-models-list').getByText('Site Model A').waitFor()
  await page.locator('#site-rankings [data-agent-dimension=models]').click()
  await page.locator('#site-rankings .agent-ranking-row').getByText('Site Model A').waitFor()
  await page.locator('#site-rankings [data-agent-dimension=harnesses]').click()
  await page.locator('#site-rankings .agent-ranking-row').getByText('Codex').waitFor()
  assert.ok(
    requests.some(
      (url) =>
        url.pathname === '/api/rankings' &&
        url.searchParams.get('scope') === 'site' &&
        url.searchParams.get('mode') === 'providers',
    ),
  )
  assert.ok(
    requests.some(
      (url) =>
        url.pathname === '/api/rankings' &&
        url.searchParams.get('scope') === 'site' &&
        url.searchParams.get('mode') === 'models',
    ),
  )
  assert.ok(
    requests.some(
      (url) =>
        url.pathname === '/api/rankings' &&
        url.searchParams.get('scope') === 'site' &&
        url.searchParams.get('mode') === 'harnesses',
    ),
  )
  await page.locator('[data-site-mode=all_time]').click()
  await page.locator('#site-rankings-list').getByText('@site-leader').waitFor()
  await page.locator('[data-ranking-mode=agents]').click()
  await page.locator('.provider-toggle').click()
  await page.locator('.provider-models-list').getByText('Example Model').waitFor()
  await page.locator('[data-ranking-mode=all_time]').click()
  assert.match(await page.locator('#rankings-list').innerText(), /心跳保底/)
  assert.equal(await page.locator('#rankings-list .ranking-impact').innerText(), '影响分 0')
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
  const accepted = page.locator('[data-run="10/1"] a.evidence-link')
  assert.match(await accepted.getAttribute('href'), /\/actions\/runs\/10$/)
  await page.locator('#verification-log summary').click()
  await page
    .locator('.manifest pre')
    .getByText(/verified/)
    .waitFor()
  await page.locator('#record-next').click()
  await page.locator('[data-run="9/1"]').waitFor()
})

test('rejected runs show the exact attempt as plain text without leaving the desk', async (t) => {
  const run = { lemma_id: task.id, run_id: 1797403141032689, run_attempt: 2, verdict: 'REJECTED' }
  const diagnostic = "Support.lean: operator '%' must be surrounded by spaces\n<em>details</em>"
  const cursors = []
  let offline = true
  const { page } = await visit(t, '/problems/legendre/?lang=en#records', 390, (page) =>
    page.route('**/problems/legendre/api/records?**', (route) => {
      const params = new URL(route.request().url()).searchParams
      if (params.get('view') === 'summary') return route.fulfill({ json: { results: [run], total: 1 } })
      cursors.push(params.get('before'))
      if (offline) return route.fulfill({ status: 503, body: '' })
      const results = [
        { ...run, run_attempt: 1, diagnostic: 'Other attempt' },
        { ...run, run_id: 17, diagnostic: 'Other run' },
        { ...run, diagnostic },
      ]
      return route.fulfill({ json: { results } })
    }),
  )
  const view = page.locator('#verification-log').getByRole('button', { name: 'View run' })
  const dialog = page.locator('dialog.run-diagnostic[open]')
  await page.locator('#records').scrollIntoViewIfNeeded()
  await view.waitFor()
  assert.deepEqual(cursors, [])
  const url = page.url()
  await view.click()
  await dialog.locator('.load-error button').waitFor()
  offline = false
  await dialog.locator('.load-error button').click()
  assert.equal(await dialog.locator('pre').textContent(), diagnostic)
  assert.equal(page.url(), url)
  assert.deepEqual([...new Set(cursors)], ['1797403141032689-3'])
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  const calls = cursors.length
  await view.click()
  assert.equal(await dialog.locator('pre').textContent(), diagnostic)
  assert.equal(cursors.length, calls)
})

test('rejected activity never shows the diagnostic of a neighbouring run', async (t) => {
  const event = { kind: 'rejected', lemma_id: task.id, run_id: 23, at: 1797139200 }
  const { page } = await visit(t, '/problems/legendre/?lang=zh#community', 1280, async (page) => {
    const desk = { ...overview.desk, activities: [event] }
    await page.route('**/api/overview?**', (route) => route.fulfill({ json: { ...overview, desk } }))
    await page.route('**/api/records?before=*', (route) => {
      const record = { lemma_id: task.id, run_id: 23, run_attempt: 1, verdict: 'REJECTED' }
      const results = [record, { ...record, run_id: 22, diagnostic: 'Different submission' }]
      return route.fulfill({ json: { results } })
    })
  })
  const view = page.locator('#desk-activity').getByRole('button', { name: '查看运行' })
  await view.click()
  const dialog = page.getByRole('dialog', { name: '拒绝原因' })
  await dialog.getByText(/没有公开的报错信息/).waitFor()
  assert.equal(await dialog.locator('pre').count(), 0)
  await dialog.getByRole('button', { name: '关闭' }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await view.evaluate((button) => button === document.activeElement))
})

test('a new report is shown once and links to the latest update in both languages', async (t) => {
  const { page } = await visit(t, '/?lang=zh', 1440, (page) =>
    page.addInitScript(() => localStorage.setItem('goldbach.stage-news.zhihu-2115910517739082842', '1')),
  )
  const dialog = page.locator('#stage-news-dialog')
  const latest = page.locator('#stage-results-news')
  const gallery = page.locator('.story-news-heading a')
  await gallery.waitFor({ state: 'attached' })
  assert.equal(await gallery.getAttribute('href'), '/?view=papers&lang=zh')
  assert.deepEqual(
    await page
      .locator('#story-title, #story-news-title, #rankings, #community-title')
      .evaluateAll((nodes) => nodes.map((n) => n.id)),
    ['story-title', 'story-news-title', 'rankings', 'community-title'],
  )
  const report = 'https://zhuanlan.zhihu.com/p/2118501979664274789'
  await dialog.waitFor()
  assert.equal(await dialog.locator('time').getAttribute('datetime'), '2026-12-22')
  assert.equal(await latest.locator('time').getAttribute('datetime'), '2026-12-22')
  assert.equal(await dialog.locator('h2').textContent(), '一起来证明哥德巴赫猜想活动 2026.12.22 进展汇报')
  assert.match(await dialog.locator('p').innerText(), /11 天内公布了 17 项数学研究成果/)
  assert.equal(await dialog.locator('p').textContent(), await latest.locator('p').textContent())
  assert.equal(await page.locator('.story-news > li').first().getAttribute('id'), 'stage-results-news')
  assert.equal(await dialog.locator('h2').textContent(), await latest.locator('h4').textContent())
  for (const [section, placement] of [
    [dialog, 'news_dialog'],
    [latest, 'story_discussion'],
  ]) {
    const link = section.locator('[data-partner-id="zhihu"]')
    assert.equal(await link.getAttribute('href'), report)
    assert.equal(await link.getAttribute('data-placement-id'), placement)
    assert.equal(await link.getAttribute('data-destination-id'), 'p2118501979664274789')
  }
  await dialog.getByText('查看近期进展').click()
  await page.waitForURL((url) => url.hash === '#stage-results-news')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'stage-results-news')
  await page.waitForFunction(
    () => localStorage.getItem('goldbach.stage-news.zhihu-2118501979664274789') === '1',
  )
  await page.goto(base + '/?lang=en')
  await page.locator('[data-track=prime]').waitFor()
  assert.equal(await dialog.isVisible(), false)
  assert.match(await latest.locator('h4').innerText(), /Goldbach/)
  assert.match(await latest.locator('p').innerText(), /17 research results in 11 days/)
  assert.equal(await latest.getByRole('link').getAttribute('href'), report)
  const previous = page.locator('.story-news > li').nth(1)
  assert.equal(await previous.locator('time').getAttribute('datetime'), '2026-12-14')
  assert.equal(
    await previous.getByRole('link').getAttribute('href'),
    'https://zhuanlan.zhihu.com/p/2115910517739082842',
  )
  assert.match(await previous.locator('p').innerText(), /integer Skolem problem/)
})

test('recent results keep a compact, content-sized layout in both languages', async (t) => {
  for (const lang of ['en', 'zh']) {
    for (const width of [1440, 390]) {
      const { page } = await visit(t, `/?lang=${lang}#stage-results-news`, width)
      const items = page.locator('.story-news > li')
      await items.first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const rows = await items.evaluateAll((items) =>
        items.map((item) => {
          const box = (selector) => item.querySelector(selector).getBoundingClientRect().toJSON()
          return {
            row: item.getBoundingClientRect().toJSON(),
            date: box('time'),
            title: box('h4'),
            summary: box('p'),
            sources: box('.story-sources'),
          }
        }),
      )
      const context = `${lang} at ${width}px`
      for (const [index, { row, date, title, summary, sources }] of rows.entries()) {
        if (width === 1440) {
          assert.ok(
            date.right <= title.left && date.bottom > title.top,
            `date and title share a line: ${context}`,
          )
        } else {
          assert.ok(date.bottom <= title.top, `date stacks above the title: ${context}`)
        }
        assert.ok(
          title.bottom <= summary.top && summary.bottom <= sources.top,
          `content does not overlap: ${context}`,
        )
        assert.ok(sources.top - summary.bottom <= 8, `no excess space above actions: ${context}`)
        assert.ok(Math.min(date.top, title.top) - row.top <= 14, `compact top padding: ${context}`)
        assert.ok(row.bottom - sources.bottom <= 14, `compact bottom padding: ${context}`)
        if (index > 0) {
          assert.ok(row.top - rows[index - 1].row.bottom <= 1, `no card gaps: ${context}`)
        }
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
    }
  }
})

test('recent results keep supplemental sources accessible on a narrow screen', async (t) => {
  const { page } = await visit(t, '/?lang=en#stage-results-news', 390)
  const gallery = page.locator('.story-news-heading').getByRole('link', { name: 'Research Results' })
  assert.equal(await gallery.getAttribute('href'), '/?view=papers&lang=en')
  const items = page.locator('.story-news > li')
  await items.first().waitFor()
  assert.equal(await page.locator('#stage-news-dialog').isVisible(), false)
  assert.deepEqual(
    await items.evaluateAll((rows) => rows.map((row) => row.querySelectorAll('[popover] a').length)),
    [0, 2, 9, 0, 2, 2, 1, 1],
  )
  const sources = items.nth(1).locator('[popover]')
  assert.equal(await sources.isVisible(), false)
  await items.nth(1).getByRole('button', { name: 'More sources (2)' }).click()
  await sources.waitFor()
  assert.equal(
    await sources.getByText('Independent reproduction report').getAttribute('href'),
    'https://github.com/OurGoldbachProofs/char2-twin-primes-goldbach/discussions/2',
  )
  await sources.getByRole('button', { name: 'Close' }).click()
  await sources.waitFor({ state: 'hidden' })
  await items.nth(2).getByRole('button', { name: 'More sources (9)' }).click()
  await items.nth(2).locator('[popover]').waitFor()
  await page.keyboard.press('Escape')
  await items.nth(2).locator('[popover]').waitFor({ state: 'hidden' })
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

function connectedRoutes(page) {
  const feeds = ['next-1', 'next-2', 'next-3', 'next-4']
  const tracks = [
    { ...overview.tracks[0], feeds },
    { id: 'start', title: 'Starting point', feeds: ['prime'] },
    ...feeds.map((id) => ({ id, title: id, feeds: [] })),
    { id: 'alone', title: 'Independent route', feeds: [] },
  ]
  const counts = Object.fromEntries(tracks.slice(1).map(({ id }) => [id, { grh: { verified: 1, total: 1 } }]))
  return page.route('**/api/overview?**', (route) =>
    route.fulfill({ json: { ...overview, tracks, route_counts: { ...overview.route_counts, ...counts } } }),
  )
}

test('a large atlas paints every star at 100% using only the shared structure and active language', async (t) => {
  for (const [lang, width] of [
    ['zh', 1440],
    ['en', 390],
  ]) {
    let fixture
    const { page } = await visit(t, '/?lang=' + lang + '#lemmas', width, async (p) => {
      await p.addInitScript(() => {
        const proto = CanvasRenderingContext2D.prototype
        const { clearRect, arc } = proto
        proto.clearRect = function (...args) {
          if (this.canvas.matches?.('.atlas-canvas')) this.canvas.stars = []
          return clearRect.apply(this, args)
        }
        proto.arc = function (x, y, radius, ...args) {
          // Field outlines are stroked about a translated origin.
          if (x > 0 && y > 0) this.canvas.stars?.push([x, y, this.globalAlpha, radius])
          return arc.call(this, x, y, radius, ...args)
        }
      })
      fixture = await mockAtlas(p, { scale: 340 })
    })
    const { atlas, transfers } = fixture
    assert.ok(atlas.count > 9000)
    const canvas = page.locator('canvas.atlas-canvas[data-lemmas="' + atlas.count + '"]')
    await canvas.waitFor()
    const { visible, smallest, largest } = await canvas.evaluate((el) => {
      const labels = [...document.querySelectorAll('.atlas-field')].map((b) => b.getBoundingClientRect())
      const frame = el.getBoundingClientRect()
      const stars = new Set()
      for (const [x, y] of el.stars) {
        const px = frame.left + x,
          py = frame.top + y
        if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue
        if (labels.some((r) => px >= r.left && px <= r.right && py >= r.top && py <= r.bottom)) continue
        stars.add(x + ',' + y)
      }
      const diameters = el.stars.map(([, , , radius]) => 2 * radius)
      return { visible: stars.size, smallest: Math.min(...diameters), largest: Math.max(...diameters) }
    })
    // The fixture has a single shared external reference.
    assert.equal(visible, atlas.count + 1)
    // Original diameter range, including isolated lemmas in the dark theme.
    assert.ok(smallest >= 2 * 0.51 * 0.8 * 0.76)
    assert.ok(largest <= 2 * 2.1 * (0.8 + 22 / 52))
    const label = page.locator('.atlas-field[data-sector=foundation]')
    const bright = () => canvas.evaluate((el) => el.stars.filter(([, , alpha]) => alpha > 0.2).length)
    if (lang === 'zh') await label.hover()
    else await label.focus()
    assert.equal(await bright(), fixture.rows.filter((n) => n.program === 'foundation').length)
    if (lang === 'zh') await page.mouse.move(0, 0)
    else await label.blur()
    assert.equal(await bright(), visible)
    await label.click()
    const scale = async () => parseFloat(await page.locator('.atlas-scale').textContent())
    const fieldZoom = await scale()
    assert.ok(fieldZoom > 100)
    const route = page.locator('.atlas-route[data-sector=foundation][data-route=prime]')
    await route.waitFor()
    assert.equal(await route.isEnabled(), true)
    await route.focus()
    assert.match(await route.getAttribute('title'), /3,400/)
    await page.keyboard.press('Enter')
    assert.ok((await scale()) > fieldZoom)
    assert.ok(await route.isDisabled())
    await page.getByRole('button', { name: lang === 'zh' ? '回到全图' : 'Reset atlas' }).click()
    assert.equal(await page.locator('.atlas-route').count(), 0)
    assert.deepEqual(transfers.sort(), [atlas.core, atlas[lang]].sort())
  }
})

test('live atlas uses CDN data and updates a pinned verdict when totals are unchanged', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.clock.install()
    fixture = await mockAtlas(p)
  })
  const { atlas, transfers } = fixture
  await page.locator('canvas.atlas-canvas[data-lemmas="27"]').waitFor()
  await page.locator('#rm-search').fill(task.id)
  await page.locator(`button[data-lemma-id="${task.id}"]`).click()
  await page.locator('.atlas-detail [data-status=rest]').waitFor()
  // Swap the first proof with the selected lemma at index 5.
  const proofs = Buffer.from(atlas.proofs, 'base64')
  proofs[0] ^= 1 | (1 << 5)
  atlas.proofs = proofs.toString('base64')
  await page.clock.fastForward(121000)
  await page.locator('.atlas-detail [data-status=proved]').waitFor()
  assert.deepEqual(transfers.sort(), [atlas.core, atlas.zh].sort())
})

async function advanceOverview(page, delay) {
  const received = page.waitForResponse('**/api/overview?**')
  await page.clock.fastForward(delay)
  await received
  await settleLayout(page)
}

test('returning to a tab keeps the atlas interactive across cached origin-only overviews', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.clock.install()
    await mockAtlas(p)
  })
  const canvas = await page.locator('.atlas-canvas[data-lemmas="27"]').elementHandle()
  const { response, atlas, transfers } = await mockAtlas(page, { descriptor: 'atlas_origin', goal: true })
  response.catalogue_revision = 'catalogue-2'
  const counts = response.route_counts
  delete response.route_counts
  await page.clock.fastForward(31000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
  await page.locator('.atlas[data-updating=true]').waitFor()
  await page.locator('#rm-search').fill(task.id)
  await page.locator(`button[data-lemma-id="${task.id}"]`).click()
  await page.getByRole('button', { name: '放大', exact: true }).click()
  const scale = await page.locator('.atlas-scale').textContent()
  // The edge can return both a cache hit and one stale response while updating.
  for (const delay of [12000, 35000]) {
    await advanceOverview(page, delay)
    assert.ok(await canvas.isVisible())
    assert.equal(await canvas.getAttribute('data-lemmas'), '27')
    assert.equal(await page.locator('.atlas-loading').count(), 0)
    assert.deepEqual(transfers, [])
  }
  delete response.atlas_origin
  response.route_counts = counts
  response.atlas = atlas
  await advanceOverview(page, 12000)
  await page.locator('.atlas[data-updating=false] .atlas-canvas[data-lemmas="28"]').waitFor()
  assert.ok(await canvas.isVisible())
  assert.equal(await page.locator('.atlas-detail code').textContent(), task.id)
  assert.equal(await page.locator('.atlas-scale').textContent(), scale)
  assert.deepEqual(transfers.sort(), [atlas.core, atlas.zh].sort())
})

test('polling keeps the last atlas through missing and delta-only publications and limits retries', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 390, async (p) => {
    await p.clock.install()
    fixture = await mockAtlas(p)
  })
  const canvas = await page.locator('.atlas-canvas[data-lemmas="27"]').elementHandle()
  await page.getByRole('button', { name: '全屏查看' }).click()
  let polls = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/overview') polls++
  })
  delete fixture.response.atlas
  await page.clock.fastForward(121000)
  await page.locator('[data-full=true] .atlas[data-updating=true]').waitFor()
  await page.getByRole('button', { name: '退出全屏' }).click()
  await page.locator('[data-full=false] .atlas-canvas').waitFor()
  await mockAtlas(page, { descriptor: 'atlas_delta', goal: true })
  for (const delay of [12000, 35000, 12000]) {
    await advanceOverview(page, delay)
    assert.ok(await canvas.isVisible())
    assert.equal(await canvas.getAttribute('data-lemmas'), '27')
    assert.equal(await page.locator('.atlas-loading').count(), 0)
  }
  await page.clock.fastForward(45000)
  assert.equal(polls, 4)
  assert.equal(fixture.transfers.length, 2)
  await mockAtlas(page, { goal: true })
  await advanceOverview(page, 121000)
  await page.locator('.atlas[data-updating=false] .atlas-canvas[data-lemmas="28"]').waitFor()
  assert.equal(polls, 5)
  assert.ok(await canvas.isVisible())
})

test('a corrupt CDN layer retries on the next overview and swaps in place with the latest selection and zoom', async (t) => {
  let original
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.clock.install()
    original = await mockAtlas(p)
  })
  const canvas = await page.locator('.atlas-canvas[data-lemmas="27"]').elementHandle()
  await page.locator('#rm-search').fill(task.id)
  await page.locator(`button[data-lemma-id="${task.id}"]`).click()
  const { atlas, transfers } = await mockAtlas(page, { goal: true })
  const layer = '**/' + atlas.zh + '.gz'
  await page.route(
    layer,
    (route) => route.fulfill({ body: 'invalid layer', headers: { 'access-control-allow-origin': '*' } }),
    { times: 1 },
  )
  const failed = page.waitForResponse(layer)
  await page.clock.fastForward(121000)
  await (await failed).finished()
  await settleLayout(page)
  assert.ok(await canvas.isVisible())
  assert.equal(await canvas.getAttribute('data-lemmas'), '27')
  assert.equal(await page.locator('.atlas-detail code').textContent(), task.id)
  assert.deepEqual(transfers.slice().sort(), [atlas.core, atlas.zh].sort())

  // Hold the verified replacement while the reader navigates on the old graph.
  const gate = Promise.withResolvers()
  await page.route(
    layer,
    async (route) => {
      await gate.promise
      await route.fallback()
    },
    { times: 1 },
  )
  let scale, selected
  try {
    const retry = page.waitForRequest(layer)
    await page.clock.fastForward(121000)
    await retry
    await page.locator('.atlas[data-updating=true] .atlas-canvas[data-lemmas="27"]').waitFor()
    assert.equal(await page.locator('.atlas-loading').count(), 0)
    selected = original.rows.find((n) => n.id === task.id).parents[0]
    await page.locator(`.atlas-relations.input button[title="${selected}"]`).click()
    const previous = await page.locator('.atlas-scale').textContent()
    await page.getByRole('button', { name: '放大', exact: true }).click()
    scale = await page.locator('.atlas-scale').textContent()
    assert.ok(parseFloat(scale) > parseFloat(previous))
  } finally {
    gate.resolve()
  }
  await page.locator('.atlas[data-updating=false] .atlas-canvas[data-lemmas="28"]').waitFor()
  assert.ok(await canvas.isVisible())
  assert.equal(await page.locator('.atlas-detail code').textContent(), selected)
  assert.equal(await page.locator('.atlas-scale').textContent(), scale)
  assert.deepEqual(transfers.slice(2), [atlas.zh])

  // A withdrawn pin should stay cleared even if that lemma returns later.
  await page.locator('.atlas-goal').click()
  assert.equal(await page.locator('.atlas-detail code').textContent(), 'main-goal')
  await page.route('**/api/overview?**', (route) => route.fulfill({ json: original.response }), { times: 1 })
  for (const size of [27, 28]) {
    await advanceOverview(page, 121000)
    await page.locator(`.atlas-canvas[data-lemmas="${size}"]`).waitFor()
    assert.equal(await page.locator('.atlas-detail').count(), 0)
    assert.ok(await canvas.isVisible())
  }
})

test('the next successful overview can retry the same failed atlas patch exactly once', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.clock.install()
    fixture = await mockAtlas(p, { descriptor: 'atlas_delta' })
    await p.route('**/api/atlas-delta?**', (route) => route.fulfill({ status: 503 }), { times: 1 })
  })
  await page.locator('.atlas-loading[role=alert]').waitFor()
  const delta = '/api/atlas-delta?sha256=' + fixture.atlas.delta
  await page.clock.fastForward(25000)
  assert.deepEqual(fixture.transfers.slice(2), [delta])
  await page.clock.fastForward(100000)
  await page.locator('.atlas-canvas').waitFor()
  assert.deepEqual(fixture.transfers.slice(2), [delta, delta])
})

test('a missing CDN descriptor or an origin-only receipt never starts a map download', async (t) => {
  for (const descriptor of [null, 'atlas_origin']) {
    let fixture
    const { page } = await visit(t, '/?lang=zh#lemmas', 390, async (p) => {
      fixture = await mockAtlas(p, { descriptor })
    })
    await page.locator('.atlas-loading').filter({ hasText: '地图' }).waitFor()
    assert.equal(await page.locator('canvas.atlas-canvas').count(), 0)
    assert.deepEqual(fixture.transfers, [])
  }
})

test('a partial CDN outage shows an error and manual retry stays on the CDN', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 390, async (p) => {
    await p.clock.install()
    fixture = await mockAtlas(p)
    await p.route(
      '**/' + fixture.atlas.zh + '.gz',
      (route) => route.fulfill({ status: 502, headers: { 'access-control-allow-origin': '*' } }),
      { times: 1 },
    )
  })
  const { atlas, transfers } = fixture
  const failure = page.locator('.atlas-loading').filter({ hasText: '地图' })
  const retry = failure.getByRole('button', { name: '重试' })
  await retry.waitFor()
  await page.clock.fastForward(5000)
  assert.equal(await page.locator('canvas.atlas-canvas').count(), 0)
  assert.deepEqual(transfers.sort(), [atlas.core, atlas.zh].sort())
  await retry.click()
  await page.locator('canvas.atlas-canvas[data-lemmas="27"]').waitFor()
  assert.deepEqual(transfers.sort(), [atlas.core, atlas.zh, atlas.zh].sort())
})

test('only a verified CDN baseline permits one request for the advertised atlas delta', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    fixture = await mockAtlas(p, { descriptor: 'atlas_delta' })
    // A 200 response with the wrong hash is not a usable baseline.
    await p.route(
      '**/' + fixture.atlas.zh + '.gz',
      (route) =>
        route.fulfill({
          body: 'invalid layer',
          contentType: 'application/octet-stream',
          headers: { 'access-control-allow-origin': '*' },
        }),
      { times: 1 },
    )
  })
  const { atlas, rows, transfers } = fixture
  const retry = page
    .locator('.atlas-loading')
    .filter({ hasText: '地图' })
    .getByRole('button', { name: '重试' })
  await retry.waitFor()
  assert.deepEqual(transfers.slice().sort(), [atlas.core, atlas.zh].sort())
  await retry.click()
  await page.locator('canvas.atlas-canvas[data-lemmas="27"]').waitFor()
  await page.locator('#rm-search').fill('新增引理')
  await page.locator(`button[data-lemma-id="${rows.at(-1).id}"]`).waitFor()
  assert.deepEqual(transfers.slice(2), [atlas.zh, '/api/atlas-delta?sha256=' + atlas.delta])
})

test('Goldbach opens the complete lemma atlas and lets readers inspect a lemma in place', async (t) => {
  const { page, requests } = await visit(t, '/?lang=zh#lemmas', 1440, mockAtlas)
  const atlas = page.locator('canvas.atlas-canvas[data-lemmas="27"]')
  await atlas.waitFor()
  const tab = page.locator('.rm-views').getByRole('button', { name: '引理全图' })
  assert.equal(await tab.getAttribute('aria-pressed'), 'true')
  assert.equal(await atlas.getAttribute('data-edges'), '3')
  assert.equal(await page.locator('.rm-visual').getAttribute('data-motion'), 'false')
  const links = page.getByRole('button', { name: '依赖连线', exact: true })
  assert.equal(await links.getAttribute('aria-pressed'), 'true')
  await links.click()
  assert.equal(await links.getAttribute('aria-pressed'), 'false')
  await links.click()
  assert.equal(await links.getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page.waitForFunction(() => parseFloat(document.querySelector('.atlas-scale')?.textContent) > 100)
  await page.locator('#rm-search').fill(task.id)
  await page.locator(`button[data-lemma-id="${task.id}"]`).click()
  const detail = page.locator('.atlas-detail')
  await detail.waitFor()
  assert.equal(new URL(page.url()).hash, '#lemmas')
  assert.equal(await atlas.isVisible(), true)
  assert.ok(!requests.some((url) => url.pathname === '/api/task'))
  await detail.getByRole('button', { name: '查看详情' }).click()
  await page.locator('#lemma-detail[open] .detail-identity').getByText(task.id, { exact: true }).waitFor()
  assert.ok(requests.some((url) => url.pathname === '/api/task' && url.searchParams.get('lemma') === task.id))
  await page.keyboard.press('Escape')
  await page.locator('#lemma-detail').waitFor({ state: 'hidden' })
  await detail.getByRole('button', { name: '关闭引理' }).click()
  await detail.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 375, height: 800 })
  const expand = page.getByRole('button', { name: '全屏查看' })
  await expand.click()
  await expand.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  await page.keyboard.press('Escape')
  await expand.waitFor()
  // The fullscreen button can change before the mobile canvas regains its size.
  await atlas.waitFor({ state: 'visible' })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
})

// Let the browser apply media query changes and the resulting resize/paint.
const settleLayout = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

test('theme changes repaint the atlas in place and keep the focused lemma and zoom', async (t) => {
  let fixture
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.emulateMedia({ colorScheme: 'light' })
    fixture = await mockAtlas(p)
  })
  const canvas = page.locator('canvas.atlas-canvas')
  await canvas.waitFor()
  await page.locator('#rm-search').fill(task.id)
  await page.locator(`button[data-lemma-id="${task.id}"]`).click()
  await page.locator('.atlas-detail').waitFor()
  const scale = await page.locator('.atlas-scale').innerText()
  const appearance = async (mode) => {
    await page.locator(`html[data-theme="${mode}"]`).waitFor()
    await settleLayout(page)
    assert.equal(await page.locator('.atlas-detail code').innerText(), task.id)
    assert.equal(await page.locator('.atlas-scale').innerText(), scale)
    const { surfaces, marker, painted } = await canvas.evaluate((el) => {
      const panels = ['.atlas-detail', '.atlas-header', '.target-card', '.contribute', '.prompt-box']
      const surfaces = panels.map((selector) => {
        const css = getComputedStyle(document.querySelector(selector))
        const brightness = (color) => {
          const [r, g, b] = color.match(/\d+/g).map(Number)
          return 0.299 * r + 0.587 * g + 0.114 * b
        }
        return brightness(css.backgroundColor) - brightness(css.color)
      })
      // The selected, unproved lemma must be drawn in the legend's colour.
      const key = document.querySelector('.atlas-key [data-status=rest]')
      const marker = getComputedStyle(key, '::before').backgroundColor
      const [r, g, b] = marker.match(/\d+/g).map(Number)
      const ctx = el.getContext('2d')
      const pixels = ctx.getImageData(0, 0, el.width, el.height).data
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] === 255 && pixels[i] === r && pixels[i + 1] === g && pixels[i + 2] === b)
          return { surfaces, marker, painted: true }
      }
      return { surfaces, marker, painted: false }
    })
    assert.ok(painted, `Missing ${marker} node after switching to ${mode}`)
    assert.ok(surfaces.every((diff) => (mode === 'light' ? diff > 100 : diff < -100)))
    return marker
  }
  const light = await appearance('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  const dark = await appearance('dark')
  assert.notEqual(dark, light)
  await page.locator('[data-theme-toggle]').click()
  assert.equal(await appearance('light'), light)
  assert.equal(fixture.transfers.length, 2)
})

async function layoutForCanvas(canvas, rows) {
  const programs = new Map(rows.map(({ program }) => [program, program]))
  const graph = atlasGraph(rows, programs, new Map())
  const [width, height] = await canvas.evaluate((el) => [el.clientWidth, el.clientHeight])
  return atlasLayout(graph, width, height)
}

test('hover shows both directions through indirect lemma dependencies even with reduced motion', async (t) => {
  let rows
  const { page, requests } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    rows = (await mockAtlas(p)).rows
  })
  const canvas = page.locator('canvas.atlas-canvas')
  await canvas.waitFor()
  assert.equal(await page.locator('.rm-visual').getAttribute('data-motion'), 'false')
  const { graph } = await layoutForCanvas(canvas, rows)
  const point = (id) => {
    const { x, y } = graph.byId.get(id)
    return { x, y }
  }
  const hover = async (id) => {
    await canvas.hover({ position: point(id) })
    const preview = page.locator(`.atlas-tooltip[data-hover-id="${id}"]`)
    await preview.waitFor()
    return preview
  }

  // External premise → core lemma → hovered lemma → target.
  const preview = await hover('L-extra-grh-0')
  assert.match(await preview.locator('.atlas-tooltip-tag').innerText(), /黎曼猜想与素数分布/)
  assert.equal(await preview.locator('animateTransform').count(), 0)
  assert.equal(await preview.getAttribute('data-upstream'), '2')
  assert.equal(await preview.getAttribute('data-downstream'), '1')
  const endpoints = ['L-twin-primes-external', 'L-__core-foundation-0', task.id]
  const lit = await page.locator('canvas.atlas-motion').evaluate((layer, points) => {
    const ctx = layer.getContext('2d')
    return points.map(({ x, y }) => {
      const px = Math.round((x * layer.width) / layer.clientWidth)
      const py = Math.round((y * layer.height) / layer.clientHeight)
      const { data } = ctx.getImageData(px - 8, py - 8, 17, 17)
      // Look for a coloured marker, not the pale or dark wash behind it.
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - data[i + 2]) > 70) return true
      }
      return false
    })
  }, endpoints.map(point))
  assert.deepEqual(lit, [true, true, true])
  await page.mouse.move(0, 0)
  await page.locator('.atlas-tooltip').waitFor({ state: 'hidden' })
  const isolated = await hover('L-prime-correlation-0')
  assert.match(await isolated.innerText(), /暂无依赖记录/)
  assert.equal(await isolated.getAttribute('data-upstream'), '0')
  assert.equal(await isolated.getAttribute('data-downstream'), '0')
  assert.equal(await page.locator('.atlas-detail').count(), 0)
  await page.getByRole('button', { name: '只看有路径' }).click()
  assert.match(await page.locator('.atlas-count').innerText(), /^3\s*条引理/)
  await page.getByRole('button', { name: '依赖连线' }).click()
  const linked = await hover('L-extra-grh-0')
  assert.equal(await linked.getAttribute('data-upstream'), '2')
  await canvas.hover({ position: point('L-prime-correlation-0') })
  await page.locator('.atlas-tooltip').waitFor({ state: 'hidden' })
  assert.ok(!requests.some((url) => url.pathname === '/api/task'))
})

// Without a goal star, only the dependency streams paint this layer.
function hasStreams() {
  const el = document.querySelector('.atlas-sparks')
  const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
  return pixels.some((v) => v !== 0)
}

test('pinning a lemma hides dependency streams until the reader returns to the atlas', async (t) => {
  let rows
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.clock.install()
    rows = (await mockAtlas(p)).rows
  })
  const canvas = page.locator('.atlas-canvas')
  await canvas.waitFor()
  const layout = await layoutForCanvas(canvas, rows)
  const node = layout.graph.byId.get('L-extra-grh-0')
  const position = { x: node.x, y: node.y }
  await canvas.hover({ position })
  const preview = page.locator('.atlas-tooltip')
  await preview.waitFor()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await preview.locator('.rm-flow animateTransform').first().waitFor({ state: 'attached' })
  await page.waitForFunction(hasStreams)

  await canvas.click({ position })
  assert.equal(await page.locator('.atlas-detail code').textContent(), node.id)
  await page.waitForFunction(
    () =>
      document.querySelector('.atlas-preview').hidden &&
      document.querySelector('.atlas-scale').textContent !== '100%',
  )
  await settleLayout(page)
  assert.equal(await page.evaluate(hasStreams), false)
  assert.equal(await page.locator('.atlas-detail .rm-flow').count(), 0)
  assert.ok(await page.locator('.atlas-detail .atlas-flow path').count())

  // Allow the hover delay to expire before clicking through to a neighbour.
  const { target } = fitFocus(layout, traceAtlas(node, true))
  const neighbour = node.input[0]
  const next = { x: target.applyX(neighbour.x), y: target.applyY(neighbour.y) }
  await canvas.hover({ position: next })
  await page.clock.fastForward(250)
  assert.equal(await preview.count(), 0)
  assert.equal(await page.evaluate(hasStreams), false)
  await canvas.click({ position: next })
  await page.locator('.atlas-detail code').getByText(neighbour.id, { exact: true }).waitFor()
  assert.equal(await page.locator('.atlas-detail .rm-flow').count(), 0)

  await page.keyboard.press('Escape')
  await page.locator('.atlas-detail').waitFor({ state: 'hidden' })
  await page.waitForFunction(hasStreams)
  await canvas.hover({ position })
  await preview.locator('.rm-flow animateTransform').first().waitFor({ state: 'attached' })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await preview.locator('.rm-flow').first().waitFor({ state: 'detached' })
  assert.ok(await preview.locator('.atlas-flow path').count())
})

test('the goal twinkles independently of links and stays visible with motion paused', async (t) => {
  let rows
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    rows = (await mockAtlas(p, { goal: true })).rows
  })
  const canvas = page.locator('.atlas-canvas')
  await canvas.waitFor()
  await page.locator('.rm-visual[data-motion=true]').waitFor()
  await page.getByRole('button', { name: '依赖连线', exact: true }).click()
  const { graph } = await layoutForCanvas(canvas, rows)
  const point = [graph.goal.x, graph.goal.y]
  // With the dependency layer switched off, only the goal can animate.
  await page.waitForFunction(([x, y]) => {
    const el = document.querySelector('.atlas-sparks')
    const ctx = el.getContext('2d')
    const alpha = ctx.getImageData((x * el.width) / el.clientWidth, (y * el.height) / el.clientHeight, 1, 1)
      .data[3]
    el.minimum = Math.min(el.minimum ?? 255, alpha)
    el.maximum = Math.max(el.maximum ?? 0, alpha)
    return el.maximum - el.minimum > 80
  }, point)
  await page.getByRole('button', { name: '暂停动效' }).click()
  await settleLayout(page)
  const alphaAtGoal = (layer) =>
    layer.evaluate(
      (el, [x, y]) =>
        el
          .getContext('2d')
          .getImageData((x * el.width) / el.clientWidth, (y * el.height) / el.clientHeight, 1, 1).data[3],
      point,
    )
  assert.equal(await alphaAtGoal(page.locator('.atlas-sparks')), 0)
  assert.equal(await alphaAtGoal(canvas), 255)
  await canvas.click({ position: { x: point[0], y: point[1] } })
  await page.locator('.atlas-detail code').getByText('main-goal', { exact: true }).waitFor()
})

test('atlas reuses the base image during gestures and when pausing motion', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await mockAtlas(p)
  })
  const canvas = page.locator('canvas.atlas-canvas')
  await canvas.waitFor()
  await page.locator('.rm-visual[data-motion=true]').waitFor()
  // A broad gradient must move along the dependency curve, on its own layer.
  const overlay = page.locator('canvas.atlas-sparks')
  await overlay.evaluate((el) => {
    const ctx = el.getContext('2d')
    const gradient = ctx.createLinearGradient.bind(ctx)
    el.origins = new Set()
    ctx.createLinearGradient = (x, y, u, v) => {
      if (Math.hypot(u - x, v - y) > 50) el.origins.add(x + ',' + y)
      return gradient(x, y, u, v)
    }
  })
  await page.waitForFunction(() => document.querySelector('.atlas-sparks').origins.size > 3)
  // Count actual clears rather than asserting frame times on different machines.
  await canvas.evaluate((el) => {
    const context = el.getContext('2d')
    const clear = context.clearRect.bind(context)
    el.clears = 0
    context.clearRect = (...args) => {
      el.clears++
      clear(...args)
    }
  })
  const clears = () => canvas.evaluate((el) => el.clears)
  await page.getByRole('button', { name: '暂停动效' }).click()
  await settleLayout(page)
  assert.equal(await page.evaluate(hasStreams), false)
  await page.getByRole('button', { name: '开启动效' }).click()
  assert.equal(await clears(), 0)
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('.atlas-preview').hidden &&
      document.querySelector('.atlas-scale').textContent === '180%',
  )
  assert.equal(await clears(), 1)
  // Let Playwright scroll the plot into view before measuring the drag.
  await canvas.hover({ position: { x: 500, y: 250 } })
  const { x, y } = await canvas.boundingBox()
  await page.mouse.down()
  await page.mouse.move(x + 630, y + 270, { steps: 8 })
  await page.locator('.atlas-preview').waitFor()
  assert.equal(await clears(), 1)
  await page.mouse.up()
  await page.locator('.atlas-preview').waitFor({ state: 'hidden' })
  assert.equal(await clears(), 2)
  assert.equal(await canvas.evaluate((el) => getComputedStyle(el).opacity), '1')
  // A quick Enter must pick the latest match even before canvas highlighting settles.
  await page.locator('#rm-search').fill(task.id)
  await page.locator('#rm-search').press('Enter')
  assert.equal(await page.locator('.atlas-detail code').textContent(), task.id)
  assert.equal(await page.locator('.atlas-detail .rm-flow').count(), 0)
  assert.ok(await page.locator('.atlas-detail .atlas-flow path').count())
})

test('phone gestures scroll the page at rest, pinch both maps and keep the full-screen controls visible', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 375, mockAtlas, undefined, true)
  await page.setViewportSize({ width: 375, height: 667 })
  const session = await page.context().newCDPSession(page)
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  async function checkGestures(selector) {
    const plot = page.locator(selector)
    await plot.waitFor()
    await plot.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const { x, y, width, height } = await plot.boundingBox()
    const cx = Math.round(x + width / 2),
      cy = Math.round(y + height / 2)
    const start = await page.evaluate(() => scrollY)
    await touch('touchStart', [{ x: cx, y: cy, id: 0 }])
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: cx, y: cy - 15 * i, id: 0 }])
    await touch('touchEnd', [])
    await page.waitForFunction((y) => scrollY > y + 20, start)
    await plot.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const fingers = (distance) => [
      { x: cx - distance, y: cy, id: 0 },
      { x: cx + distance, y: cy, id: 1 },
    ]
    await touch('touchStart', fingers(24))
    await touch('touchMove', fingers(48))
    await touch('touchEnd', [])
    await page.waitForFunction(
      (sel) => getComputedStyle(document.querySelector(sel)).touchAction === 'none',
      selector,
    )
  }
  await checkGestures('.atlas-canvas')
  const scale = page.locator('.atlas-scale')
  const zoomed = await scale.textContent()
  assert.ok(parseFloat(zoomed) > 100)
  await page.getByRole('button', { name: '全屏查看' }).tap()
  await page.setViewportSize({ width: 568, height: 320 })
  const controls = page.locator('[data-full=true] .atlas-zoom')
  await controls.waitFor()
  await page.waitForFunction(
    () =>
      document.querySelector('.atlas-plot').dataset.portrait === 'false' &&
      document.querySelector('.atlas-zoom').getBoundingClientRect().bottom <= innerHeight,
  )
  assert.equal(await scale.textContent(), zoomed)
  await page.getByRole('button', { name: '回到全图' }).tap()
  await page.locator('.atlas-field').first().waitFor()
  assert.equal(
    await page.locator('.atlas-field').evaluateAll((els) => {
      const rects = els.map((el) => el.getBoundingClientRect())
      return rects.every((a, i) =>
        rects
          .slice(i + 1)
          .every((b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top),
      )
    }),
    true,
  )
  await page.getByRole('button', { name: '退出全屏' }).tap()
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByRole('button', { name: '路线全景图', exact: true }).tap()
  await checkGestures('.rm-plot')
})

test('exiting the full-screen atlas restores its place after rotation and page reflow', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 390, mockAtlas, undefined, true)
  const portrait = { width: 390, height: 844 }
  await page.setViewportSize(portrait)
  await page.locator('.atlas-canvas').waitFor()
  const map = page.locator('#research-map-v4')
  await map.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await settleLayout(page)
  const before = await map.boundingBox()
  const expand = page.getByRole('button', { name: '全屏查看' })
  for (const escape of [false, true]) {
    await expand.tap()
    await page.setViewportSize({ width: 844, height: 390 })
    await page.locator('[data-full=true] .atlas-plot[data-portrait=false]').waitFor()
    await settleLayout(page)
    await page.setViewportSize(portrait)
    await page.locator('[data-full=true] .atlas-plot[data-portrait=true]').waitFor()
    await settleLayout(page)
    if (escape) {
      // A late resize should be handled even without native scroll anchoring.
      await page.locator('#lemma-title').evaluate((el) => {
        document.documentElement.style.overflowAnchor = 'none'
        document.addEventListener(
          'keydown',
          () => requestAnimationFrame(() => (el.style.paddingTop = '120px')),
          {
            once: true,
          },
        )
      })
      await page.keyboard.press('Escape')
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('#lemma-title')).paddingTop === '120px',
      )
    } else await page.getByRole('button', { name: '退出全屏' }).tap()
    await expand.waitFor()
    await settleLayout(page)
    const after = await map.boundingBox()
    assert.ok(Math.abs(after.y - before.y) <= 1, `Atlas moved from ${before.y} to ${after.y}`)
  }
  // A manual scroll after exiting takes precedence over any later reflow.
  const scrolled = await page.evaluate(() => {
    window.scrollBy({ top: 40, behavior: 'instant' })
    document.querySelector('#lemma-title').style.paddingTop = '0'
    return window.scrollY
  })
  await settleLayout(page)
  assert.equal(await page.evaluate(() => window.scrollY), scrolled)
})

test('phone search can be dismissed and a pinned lemma can expand without leaving the map', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 390, mockAtlas, undefined, true)
  const input = page.locator('#rm-search')
  await page.locator('.atlas-canvas').waitFor()
  await page.locator('.menu-toggle').tap()
  const nav = page.locator('#site-nav.expanded')
  await nav.waitFor()
  assert.equal(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  await page.locator('.menu-toggle').tap()
  await input.fill('L-')
  await page.locator('.atlas-matches').evaluate((el) => (el.scrollTop = el.scrollHeight))
  const close = page.getByRole('button', { name: '关闭搜索结果' })
  assert.equal(
    await close.evaluate(
      (el) => el.getBoundingClientRect().top >= el.closest('.atlas-matches').getBoundingClientRect().top,
    ),
    true,
  )
  await close.tap()
  assert.equal(await input.inputValue(), '')
  await input.fill(task.id)
  await input.press('Enter')
  const detail = page.locator('.atlas-detail')
  await detail.waitFor()
  assert.equal(await input.evaluate((el) => document.activeElement === el), false)
  const before = await detail.boundingBox()
  await page.getByRole('button', { name: '展开引理面板' }).tap()
  await page.waitForFunction(
    (height) => document.querySelector('.atlas-detail').getBoundingClientRect().height > height * 1.5,
    before.height,
  )
  await page.getByRole('button', { name: '收起引理面板' }).tap()
  await page.getByRole('button', { name: '关闭引理', exact: true }).tap()
  await detail.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.atlas-scale').textContent(), '100%')
})

test('Goldbach areas respect reduced motion and drill into live route counts', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, mockAtlas)
  await page.locator('.rm-views').getByRole('button', { name: '研究方向' }).click()
  const overviewPane = page.locator('.rm-directions')
  await overviewPane.waitFor()
  assert.equal(await overviewPane.locator('button[data-field]').count(), 4)
  assert.equal(await page.locator('.rm-motion').count(), 0)
  assert.equal(await page.locator('.rm-visual').getAttribute('data-motion'), 'false')
  assert.match(await page.locator('.rm-question .button').innerText(), /2 条路线/)
  assert.match(await page.locator('button[data-field=correlation]').innerText(), /2 条路线/)
  const example = page.locator('.rm-example')
  const first = await example.innerText()
  await example.click()
  assert.notEqual(await example.innerText(), first)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('#lemmas').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: '暂停动效' }).click()
  assert.equal(await page.locator('.rm-visual').getAttribute('data-motion'), 'false')
  await page.getByRole('button', { name: '开启动效' }).click()
  await page.locator('.rm-visual[data-motion=true]').waitFor()
  assert.equal(await overviewPane.locator('.rm-flow animateTransform').count(), 4)
  await page.locator('button[data-field=foundation]').press('Enter')
  await page.locator('#rm-current-title').getByText('素数').waitFor()
  assert.equal(await page.locator('.rm-fields').inputValue(), 'foundation')
  assert.match(await page.locator('.rm-dial strong').innerText(), /6 \/ 14/)
  await page.locator('.rm-views').getByRole('button', { name: '研究方向' }).click()
  await page.setViewportSize({ width: 375, height: 900 })
  await overviewPane.locator('button[data-field=exceptions]').click()
  await page.locator('#rm-current-title').getByText('关联路线').waitFor()
  assert.equal(await page.locator('.rm-connectors').first().isVisible(), false)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
})

test('map guide pages through direct neighbors and keeps the full graph on demand', async (t) => {
  const { page, requests } = await visit(t, '/?lang=zh#lemmas', 1440, connectedRoutes)
  const heading = page.locator('#rm-current-title')
  await heading.getByText('素数').waitFor()
  assert.equal(await page.locator('#rm-board [data-track]').count(), 0)
  assert.equal(await page.locator('.rm-in [data-neighbor]').count(), 1)
  assert.equal(await page.locator('.rm-out [data-neighbor]').count(), 3)
  await page.locator('.rm-out').getByRole('button', { name: '下一页' }).click()
  await page.locator('[data-neighbor="next-4"]').press('Enter')
  assert.equal(await heading.innerText(), 'next-4')
  await page.keyboard.press('Escape')
  assert.equal(await heading.innerText(), 'next-4')
  assert.equal(await page.locator('.rm-in [data-neighbor]').getAttribute('data-neighbor'), 'prime')
  await page.getByRole('button', { name: '返回上一条' }).click()
  await page.locator('.rm-directory').getByRole('button', { name: '下一页' }).click()
  assert.equal(await heading.innerText(), 'Independent route')
  assert.equal(await page.locator('.rm-connectors').count(), 0)
  await page.locator('#rm-state').selectOption('target')
  assert.equal(await heading.innerText(), '素数')
  await page.locator('[data-neighbor=start]').click()
  assert.equal(await heading.innerText(), 'Starting point')
  await page.getByRole('button', { name: '返回上一条' }).click()
  assert.equal(await page.locator('#rm-state').inputValue(), 'target')
  assert.equal(await page.locator('.rm-entries [data-track]').count(), 1)
  await page.locator('.rm-fields').selectOption('grh')
  await page.locator('.rm-empty').getByText('没有符合条件的路线。').waitFor()
  await page.locator('.rm-empty button').click()
  await page.locator('.rm-current [data-start-filter="target"]').click()
  await page.locator('#map-route-view [data-filter=target].active').waitFor()
  assert.ok(
    requests.some(
      (url) => url.searchParams.get('route') === 'prime' && url.searchParams.get('state') === 'target',
    ),
  )
  await page.locator('#back-overview').click()
  await page.getByRole('button', { name: '全景图' }).click()
  await page.locator('#rm-board [data-track=start]').waitFor()
  assert.equal(await page.locator('#rm-board [data-from]').count(), 5)
  await page.getByRole('button', { name: '放大', exact: true }).click()
  assert.match(await page.locator('.rm-plot > g').getAttribute('transform'), /scale\(1.4\)/)
  await page.getByRole('button', { name: '复位', exact: true }).click()
  await page.locator('#rm-board [data-track=start]').click()
  await page.locator('#chain-toggle').click()
  assert.equal(await page.locator('#rm-board [data-track=alone]').count(), 0)
  await page.getByRole('button', { name: '路线导览' }).click()
  assert.equal(await heading.innerText(), 'Starting point')
})

test('lemma overview filters directed chains and returns from route details', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, connectedRoutes)
  const tab = page.locator('.rm-views').getByRole('button', { name: '引理全览', exact: true })
  await tab.click()
  const board = page.locator('.rm-classic #rm-board')
  const tracks = board.locator('.track[data-track]')
  const ids = () => tracks.evaluateAll((els) => els.map((el) => el.dataset.track).sort())
  const edges = page.locator('.rm-classic #rm-board-svg path[data-from][data-to][d]')
  await edges.first().waitFor({ state: 'attached' })
  assert.equal(await tracks.count(), 7)
  assert.equal(await board.locator('.level[data-depth]').count(), 3)
  const links = await edges.evaluateAll((paths) => paths.map(({ dataset: d }) => d.from + '→' + d.to))
  assert.deepEqual(
    new Set(links),
    new Set(['start→prime', 'prime→next-1', 'prime→next-2', 'prime→next-3', 'prime→next-4']),
  )

  const focus = page.locator('.rm-focusbar')
  const chain = focus.locator('#chain-toggle')
  await board.locator('[data-track=prime] > button.track-main').click()
  await chain.click()
  assert.equal(await tracks.count(), 6)
  assert.equal(await board.locator('[data-track=alone]').count(), 0)
  await chain.click()
  // A leaf keeps its indirect input but excludes the other children of prime.
  await board.locator('[data-track="next-1"] > button.track-main').press('Enter')
  await chain.click()
  assert.deepEqual(await ids(), ['next-1', 'prime', 'start'])
  await focus.locator('#clear-focus').click()
  await focus.waitFor({ state: 'hidden' })
  assert.equal(await tracks.count(), 7)

  // Inserting the focus bar on the first click must not displace the card.
  await board.locator('[data-track=prime] > button.track-main').dblclick()
  await page.locator('#map-route-view [data-row]').waitFor()
  await page.locator('#back-overview').click()
  await board.locator('[data-track=prime].selected').waitFor()
  await page.keyboard.press('Escape')
  await focus.waitFor({ state: 'hidden' })

  await page.locator('button[data-direction=horizontal]').click()
  await page.locator('#rm-board.horizontal').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('goldbach-map-direction')), 'horizontal')
  await page.locator('button[data-cards=full]').click()
  await board.locator('[data-track=prime] .description').filter({ hasText: '研究素数' }).waitFor()
  await page.locator('#rm-search').fill('alone')
  assert.deepEqual(await ids(), ['alone'])
  await page.locator('#rm-search').clear()
  await page.locator('#rm-state').selectOption('target')
  assert.deepEqual(await ids(), ['prime'])
  await page.locator('#rm-state').selectOption('all')
  await page.locator('button[data-program=foundation]').click()
  assert.deepEqual(await ids(), ['prime'])

  await board.locator('button.enter-small[data-enter=prime]').click()
  await page.locator('#map-route-view [data-row]').waitFor()
  assert.equal(new URL(page.url()).hash, '#route=prime')
  await page.locator('#back-overview').click()
  await board.locator('[data-track=prime]').waitFor()
  assert.equal(await tab.getAttribute('aria-pressed'), 'true')
  assert.equal(new URL(page.url()).hash, '#lemmas')
})

test('the classic board and its cards follow the system theme and manual override', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas', 1440, async (p) => {
    await p.emulateMedia({ colorScheme: 'light' })
    await connectedRoutes(p)
  })
  await page.getByRole('button', { name: '引理全览', exact: true }).click()
  const board = page.locator('.rm-classic #rm-board')
  await board.waitFor()
  async function check(theme) {
    await page.locator('html[data-theme="' + theme + '"]').waitFor()
    await settleLayout(page)
    const values = await board.evaluate((root) =>
      [root, root.querySelector('.rm-goal'), root.querySelector('.track')].map((el) => {
        const [r, g, b] = getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number)
        return 0.299 * r + 0.587 * g + 0.114 * b
      }),
    )
    assert.ok(
      values.every((v) => (theme === 'light' ? v > 200 : v < 90)),
      theme + ' surfaces ' + values,
    )
  }
  await check('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await check('dark')
  await page.locator('[data-theme-toggle]').click()
  await check('light')
})

test('the last map button opens a vertical lemma overview on phones', async (t) => {
  const { page } = await visit(
    t,
    '/?lang=en#lemmas',
    375,
    async (p) => {
      await p.addInitScript(() => localStorage.setItem('goldbach-map-direction', 'horizontal'))
      await mockAtlas(p)
    },
    undefined,
    true,
  )
  await page.locator('.atlas-canvas').waitFor()
  const views = page.locator('.rm-views')
  await views.getByRole('button', { name: 'Lemma overview', exact: true }).tap()
  const board = page.locator('.rm-classic #rm-board')
  await board.locator('[data-track=prime] > button.track-main').waitFor()
  assert.equal(await views.getByRole('button').last().getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#rm-board.horizontal').count(), 0)
  assert.ok(await board.evaluate((el) => el.getBoundingClientRect().width <= innerWidth + 1))
  assert.ok(await views.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
})

test('narrow guide supports route lookup, search and direct links in English', async (t) => {
  const { page } = await visit(t, '/?lang=en#lemmas', 375, connectedRoutes)
  await page.locator('.rm-mobile-picker select').selectOption('next-4')
  await page.locator('#rm-current-title').getByText('next-4').waitFor()
  await page.locator('#rm-search').fill('Prime weights')
  await page.locator('#rm-current-title').getByText('Prime weights').waitFor()
  await page.locator('[data-result-gap]').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  await page.locator('.rm-current .button').click()
  await page.locator('#map-route-view [data-row]').waitFor()
  assert.equal(new URL(page.url()).hash, '#route=prime')
  await page.reload()
  await page.locator('#map-route-view [data-row]').waitFor()
  await page.locator('#back-overview').click()
  await page.locator('.rm-current .button').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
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
  const prompt = await page.locator('.detail-join .join-prompt').innerText()
  assert.match(prompt, /goldbach-cli prepare --problem legendre /)
  assert.match(prompt, /goldbach-cli submit --gap \S+ --problem legendre --dry-run/)
  assert.match(prompt, /goldbach-cli status --gap \S+ --problem legendre --wait/)
  assert.match(prompt, /status_cmd/)
  assert.doesNotMatch(prompt, /goldbach_cli\.py|tools\/goldbach\.py|\{(?:gap|flag|slug|site)\}/)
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
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(base + '/versions?lang=en')
  await page.locator('[name=base]').fill('base')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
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

test('the built operations entry loads reports only for administrators', async (t) => {
  for (const role of ['publish', 'admin']) {
    const reports = []
    const { page } = await visit(t, '/admin/#operations', 1440, async (p) => {
      await p.route(base + '/health', (route) => route.fulfill({ json: { status: 'ok' } }))
      await p.route(base + '/api/v1/console/session', (route) =>
        route.fulfill({
          json: { handle: 'fixture', scopes: [role], is_admin: role === 'admin', environment: 'local' },
        }),
      )
      await p.route(base + '/api/v1/console/operations/**', (route) => {
        const path = new URL(route.request().url()).pathname.split('/').at(-1)
        reports.push(path)
        if (path === 'settings') return route.fulfill({ json: { values: { min_agents: 0 } } })
        if (path !== 'activity') return route.fulfill({ status: 404 })
        const summary = { users: 1, agents: 1, attempts: 3, accepted: 2, points: 5 }
        return route.fulfill({
          json: {
            generated_at: 1780315200,
            audience: null,
            activity: {
              summary,
              days: [{ day: '2026-06-01', ...summary }],
              limit: 15,
              offset: 0,
              items: [
                {
                  ...summary,
                  handle: 'sample-agent',
                  model: 'sample-model',
                  harness: 'sample-tool',
                  days: 1,
                  latest: 1780315200,
                },
              ],
            },
          },
        })
      })
    })
    await page.locator('#access').fill('local-test-only')
    await page.getByRole('button', { name: '进入控制台' }).click()
    const nav = page.locator('nav a[href="#operations"]')
    if (role === 'publish') {
      await page.getByText(/该页面不存在/).waitFor()
      assert.equal(await nav.count(), 0)
      assert.deepEqual(reports, [])
    } else {
      await page.getByRole('table', { name: 'Agent 表现' }).getByText('sample-agent').waitFor()
      assert.equal(await nav.getAttribute('aria-current'), 'page')
      assert.equal(await page.title(), '运营监控 · Goldbach 控制台')
      await page.getByText(/页面访问统计暂不可用/).waitFor()
      assert.deepEqual(reports.sort(), ['activity', 'settings'])
    }
  }
})

test('the desk and search remain usable when site metadata is unavailable', async (t) => {
  const { page, requests } = await visit(t, '/?lang=en#lemmas', 375, async (page) => {
    await page.route('**/api/frontend/site?**', (route) => route.fulfill({ status: 503, body: '' }))
  })
  await page.getByRole('heading', { name: 'Prime weights' }).waitFor()
  assert.equal(await page.locator('.rm-mobile-picker select').inputValue(), 'prime')
  await page.locator('.desk-disclosure summary').click()
  await page.locator('.statement-link').waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
  assert.ok(!requests.some((url) => url.pathname.startsWith('/_web/')))
})

async function assertPageTitle(page, title) {
  assert.equal(await page.title(), title)
  assert.equal(await page.locator('meta[property="og:title"]').getAttribute('content'), title)
}

test('public page titles keep the localized production entry names after rendering', async (t) => {
  const { page } = await visit(t, '/problems/?lang=zh', 390)
  for (const [path, zh, en] of [
    ['/problems/', '研究问题 · 开放猜想平台', 'Research problems · Open Conjecture Platform'],
    ['/community/', '创意工坊 · 哥德巴赫研究台', 'Creative Workshop · Goldbach'],
    ['/ratings/', '题目评价看板 · 哥德巴赫研究台', 'Task Ratings Board · Goldbach'],
  ]) {
    for (const [lang, title] of Object.entries({ zh, en })) {
      const url = base + path + '?lang=' + lang
      if (page.url() !== url) await page.goto(url)
      await page.locator('main h1').waitFor()
      await assertPageTitle(page, title)
    }
  }
})

test('a failed directory bundle replaces the default title and offers a localized way home', async (t) => {
  const { page } = await visit(t, '/problems/?lang=en', 320, (p) =>
    p.route('**/assets/Directory-*.js', (route) => route.abort('failed')),
  )
  await page.getByRole('heading', { name: 'Page unavailable' }).waitFor()
  await assertPageTitle(page, 'Page unavailable')
  assert.equal(await page.getByRole('link', { name: 'Home' }).getAttribute('href'), '/?lang=en')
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
  await page.getByRole('heading', { name: 'Research desk not found.' }).waitFor()
  await assertPageTitle(page, 'Research desk not found.')
  assert.equal(await page.locator('.header-title').innerText(), 'Goldbach Research')
  assert.equal(await page.locator('main a').getAttribute('href'), '/problems/?lang=en')
  assert.ok(
    !requests.some((url) => url.pathname.startsWith('/_web/') || url.pathname.endsWith('/api/overview')),
  )
})

test('retrying an unavailable desk restores the preview title and description', async (t) => {
  const desk = { slug: 'twin', title: '孪生素数猜想', preview: true, question: '孪生素数有无穷多对吗？' }
  let failed = true
  const { page } = await visit(t, '/problems/twin/?lang=zh', 320, (p) =>
    p.route('**/api/frontend/desks/twin?*', (route) =>
      failed ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: desk }),
    ),
  )
  await page.getByRole('heading', { name: '研究台暂时无法加载。' }).waitFor()
  await assertPageTitle(page, '研究台暂时无法加载。')
  assert.equal(await page.locator('.header-title').innerText(), '哥德巴赫研究台')
  failed = false
  await page.getByRole('button', { name: '重试' }).click()
  await page.getByRole('heading', { name: desk.title }).waitFor()
  await assertPageTitle(page, desk.title)
  assert.equal(await page.locator('meta[name="description"]').getAttribute('content'), desk.question)
  assert.equal(await page.locator('.header-title').innerText(), desk.title)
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

test('route summaries show zero for sparse counters and omit unavailable counts', async (t) => {
  const routes = ['empty', 'active', 'verified', 'missing'].map((id, index) => ({
    id,
    title: id,
    total: index + 1,
    feeds: [],
  }))
  const { page } = await visit(t, '/problems/legendre/?lang=zh#roadmap', 1280, async (p) => {
    await p.route('**/api/frontend/desks/legendre?*', (route) =>
      route.fulfill({ json: { slug: 'legendre', title: 'Legendre', routes } }),
    )
    await p.route('**/api/overview?*', (route) =>
      route.fulfill({
        json: { ...overview, panel_counts: { empty: {}, active: { working: 2 }, verified: { proved: 3 } } },
      }),
    )
  })
  const meta = page.locator('[data-route-panel] .route-meta')
  await meta.filter({ hasText: '3 已核验' }).waitFor()
  assert.deepEqual(await meta.allInnerTexts(), [
    '1 题 · 0 已核验',
    '2 题 · 2 已领取 · 0 已核验',
    '3 题 · 3 已核验',
    '4 题',
  ])
  await page.goto(base + '/problems/legendre/?lang=en#roadmap')
  await meta.filter({ hasText: '3 verified' }).waitFor()
  assert.equal(await meta.first().innerText(), '1 task · 0 verified')
  assert.equal(await meta.last().innerText(), '4 tasks')
})

test('desktop masthead keeps the site title and navigation on one line', async (t) => {
  const { page } = await visit(t, '/?lang=zh#top', 1280, async (p) => {
    await p.route('**/api/frontend/account?*', (route) =>
      route.fulfill({ json: { label: '知乎登录', url: '/auth/zhihu' } }),
    )
  })
  await page.locator('.masthead .account-link').getByText('知乎登录').waitFor()
  const nav = page.locator('#site-nav')
  assert.deepEqual(await nav.locator('a').allTextContents(), [
    '科研成果',
    '题目评价',
    '更多猜想',
    '创意工坊',
    '实时判题',
  ])
  assert.equal(
    await nav.getByRole('link', { name: '实时判题' }).getAttribute('href'),
    'https://ci.goldbach.tech/monitor/?tab=worker',
  )
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await settleLayout(page)
    const layout = await page.locator('.masthead-inner').evaluate((header) => {
      const title = document.createRange()
      title.selectNodeContents(header.querySelector('.header-title'))
      const links = [...header.querySelectorAll('#site-nav a')]
      return {
        titleLines: title.getClientRects().length,
        navLines: new Set(links.filter((link) => link.offsetWidth).map((link) => link.offsetTop)).size,
        fits: header.scrollWidth <= header.clientWidth + 1,
      }
    })
    assert.deepEqual(layout, { titleLines: 1, navLines: 1, fits: true }, String(width))
  }
})

test('directory and desk content fits with unbroken names and missing titles', async (t) => {
  const items = [
    { slug: 'long', title: 'Hypergraph'.repeat(7) },
    { slug: 'unnamed', title: '   ', question: '   ' },
    { slug: 'steiner', title: 'Steiner S(4,5,21)' },
  ]
  const { page } = await visit(t, '/problems/?lang=en', 320, async (p) => {
    await p.route('**/api/frontend/problems?*', (r) => r.fulfill({ json: { items } }))
    await p.route('**/api/frontend/desks/*', (r) => {
      const slug = new URL(r.request().url()).pathname.split('/').at(-1)
      return r.fulfill({ json: items.find((item) => item.slug === slug) })
    })
  })
  const cards = page.locator('.problem-card h2')
  await cards.first().waitFor()
  assert.deepEqual(await cards.allTextContents(), [items[0].title, 'unnamed', items[2].title])
  assert.equal(await cards.locator('.desk-title-note').count(), 0)
  for (const [path, selector] of [
    ['/problems/', '.problem-card h2'],
    ['/problems/long/', '#page-title, #lemma-title, .contribute-actions'],
  ]) {
    if (path !== '/problems/') await page.goto(base + path + '?lang=en')
    await page.locator(selector).last().waitFor()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 641, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await settleLayout(page)
      const overflow = await page
        .locator(selector)
        .evaluateAll((els) =>
          [document.documentElement, ...els]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => [el.id || el.className || el.tagName, el.clientWidth, el.scrollWidth]),
        )
      assert.deepEqual(overflow, [], path + ' at ' + width)
    }
  }
  assert.equal(await page.locator('#page-title').textContent(), items[0].title)
  await assertPageTitle(page, items[0].title)
  await page.goto(base + '/problems/unnamed/?lang=en')
  await page.locator('#lemma-title').waitFor()
  await assertPageTitle(page, 'unnamed')
  assert.equal(await page.locator('meta[name="description"]').getAttribute('content'), 'unnamed')
  assert.equal(await page.locator('#page-title').textContent(), 'unnamed')
  assert.equal(await page.locator('#lemma-title').textContent(), 'unnamed · Research map')
})

test('a long desk name leaves the menu and mobile controls on two rows', async (t) => {
  const { page } = await visit(t, '/problems/legendre/?lang=en', 320, async (p) => {
    await p.route('**/api/frontend/desks/legendre?*', (route) =>
      route.fulfill({ json: { slug: 'legendre', title: 'A long desk name '.repeat(5).trim() } }),
    )
    await p.route('**/api/frontend/account?*', (route) =>
      route.fulfill({ json: { label: 'Zhihu login', url: '/auth/zhihu' } }),
    )
  })
  await page.getByText('Zhihu login').first().waitFor()
  for (const width of [320, 366, 375, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await settleLayout(page)
    const positions = await page.locator('.masthead-inner').evaluate((header) => {
      const middle = (selector) => {
        const el = header.querySelector(selector)
        return el.offsetTop + el.offsetHeight / 2
      }
      return ['.header-title', '.menu-toggle', '.mcp-link', '.account-link'].map(middle)
    })
    const [name, menu, mcp, login] = positions
    assert.ok(Math.abs(name - menu) < 2 && menu < mcp && Math.abs(mcp - login) < 2, String(width))
  }
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.locator('#site-nav.expanded').waitFor()
  assert.equal(await page.locator('#site-nav a:visible').count(), 6)
})

test('large formulas stay in the desk without stretching the desktop masthead', async (t) => {
  const title = '三一致超图的图兰问题【复合母题已被外部证伪】'
  const formula = 'On 3n vertices: K₄³-free ⇒ 2|F| ≤ n²(5n−3). On 2n vertices: K₅³-free ⇒ |F| ≤ n²(n−1).'
  const { page } = await visit(t, '/problems/turan/?lang=zh', 1920, (p) =>
    p.route('**/api/frontend/desks/turan?*', (r) => r.fulfill({ json: { slug: 'turan', title, formula } })),
  )
  await page.locator('.topic-formula').waitFor()
  assert.equal(await page.locator('#page-title').textContent(), title)
  assert.equal(await page.locator('#page-title .desk-title-note').textContent(), '【复合母题已被外部证伪】')
  assert.equal(await page.locator('.masthead .wordmark').isVisible(), false)
  assert.equal(await page.locator('.header-title').textContent(), title)
})

test('desk formulas preserve English word spacing in KaTeX', async (t) => {
  const cases = [
    ['collatz', 'C(n) = n/2 if n is even, 3n+1 if n is odd', ['if n is even', 'if n is odd']],
    ['existing-tex', String.raw`x = \verb|if|`, ['x=if']],
    [
      'antimagic-graphs',
      '∀ finite connected simple G (|V| ≥ 3), ∃ bijection f : E(G) → {1..|E(G)|} with pairwise distinct vertex sums ∑_{e ∋ v} f(e)',
      ['finite connected simple G', 'bijection f', 'with pairwise distinct vertex sums'],
    ],
  ]
  for (const [slug, formula, phrases] of cases) {
    const { page } = await visit(t, `/problems/${slug}/?lang=zh`, 1440, (p) =>
      p.route(`**/api/frontend/desks/${slug}?*`, (r) => r.fulfill({ json: { slug, title: slug, formula } })),
    )
    const rendered = await page.locator('.topic-formula .katex-mathml semantics > :first-child').textContent()
    for (const phrase of phrases) assert.ok(rendered.replace(/\s+/g, ' ').includes(phrase), rendered)
  }
})

test('long desk titles leave room for every desktop navigation link', async (t) => {
  const titles = {
    zh: '自引力物质的最稳形状（Thomas–Fermi–Choquard）',
    en: 'The Lowest-Energy Shape of Self-Attracting Matter (Thomas–Fermi–Choquard)',
  }
  const { page } = await visit(t, '/problems/tfc/?lang=zh', 1280, (p) =>
    p.route('**/api/frontend/desks/tfc?*', (route) => {
      const lang = new URL(route.request().url()).searchParams.get('lang')
      return route.fulfill({
        json: { slug: 'tfc', title: titles[lang], formula: 'u + u^(q−1) = (I_α ∗ u^p) u^(p−1)' },
      })
    }),
  )
  for (const [lang, widths] of [
    ['zh', [1241, 1280, 1366, 1440, 1551]],
    ['en', [1541, 1600, 1760, 1920, 2400]],
  ]) {
    if (lang === 'en') await page.goto(base + '/problems/tfc/?lang=en')
    const title = page.locator('.masthead .header-title').filter({ hasText: titles[lang] })
    assert.equal(await title.getAttribute('title'), titles[lang])
    await assertPageTitle(page, titles[lang])
    assert.equal(await page.locator('#page-title').textContent(), titles[lang])
    assert.match(await page.locator('#page-title .desk-title-note').textContent(), /Thomas–Fermi–Choquard/)
    await page.evaluate(() => document.fonts.ready)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      await settleLayout(page)
      const layout = await page.locator('.masthead-inner').evaluate((header) => {
        const label = header.querySelector('.header-title')
        const links = [...header.querySelectorAll('#site-nav a')]
        return {
          titleVisible:
            label.clientWidth > 0 &&
            label.getBoundingClientRect().right <= links[0].getBoundingClientRect().left,
          oneRow: links.every((link) => link.offsetWidth > 0 && link.offsetTop === links[0].offsetTop),
          fits: header.scrollWidth <= header.clientWidth + 1,
        }
      })
      if (width === 1241 || width === 2400) {
        assert.equal(await page.locator('.masthead .wordmark').isVisible(), width === 2400)
      }
      assert.deepEqual(layout, { titleVisible: true, oneRow: true, fits: true }, `${lang} ${width}`)
    }
  }
})

test('ratings navigation goes directly to the board and preserves language', async (t) => {
  const { page } = await visit(t, '/?lang=zh#top', 1366)
  const link = page.locator('#site-nav a').filter({ hasText: '题目评价' })
  assert.equal(await link.getAttribute('href'), '/?view=ratings&lang=zh')
  await link.click()
  await page.locator('.ratings-table').getByText('L-prime-weight').waitFor()
  await page.locator('.locale').click()
  await page.getByRole('heading', { name: 'Task Ratings Board', exact: true }).waitFor()
  await page.goto(base + '/?lang=en#top')
  await page.locator('.menu-toggle').click()
  await page.locator('#site-nav.expanded').getByRole('link', { name: 'Ratings', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#site-nav').waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '/problems/legendre/?lang=en#roadmap')
  await page.locator('.menu-toggle').click()
  await page.locator('#site-nav').getByRole('link', { name: 'Ratings', exact: true }).click()
  await page.locator('.ratings-table').getByText('L-prime-weight').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('view'), 'ratings')
  assert.equal(new URL(page.url()).searchParams.get('lang'), 'en')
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
      if (new URL(route.request().url()).searchParams.has('scope')) return route.fallback()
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
  assert.equal(new URL(page.url()).hash, '#lemmas')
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
  // The overview response can arrive before the refreshed task rows render.
  await a.filter({ hasText: /可领取/ }).waitFor()
  await b.filter({ hasText: /处理中/ }).waitFor()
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
  await page.locator('.rm-fields').selectOption('foundation')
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
  await page.locator('.rm-fields option[value=replacement]').waitFor({ state: 'attached' })
  assert.equal(await page.locator('.rm-fields').inputValue(), '')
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
  await page.locator('.load-error button').waitFor()
  assert.equal(calls, 2)
  assert.match(await page.locator('#page-title').innerText(), /Title 1/)
  await assertPageTitle(page, 'Title 1')
  assert.equal(await page.locator('.load-error button').count(), 1)
  await poll()
  await page.locator('#page-title').getByText('Title 3').waitFor()
  assert.equal(await page.locator('.load-error').count(), 0)
  board.catalogue_revision = 'catalogue-3'
  await poll()
  await page.locator('.load-error button').click()
  await page.locator('#page-title').getByText('Title 5').waitFor()
  await assertPageTitle(page, 'Title 5')
  assert.equal(await page.locator('#lemma-search').inputValue(), 'prime')
})

test('background route refresh keeps the expanded task and search, then recovers on retry', async (t) => {
  let offline = false
  const { page, poll } = await pollingDesk(t, (p) =>
    p.route('**/api/task-page?*', (route) =>
      offline ? route.fulfill({ status: 503, json: {} }) : route.fallback(),
    ),
  )
  const view = page.locator('#map-route-view')
  await page.locator('[data-track=prime] .enter-small').click()
  const filtered = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === 'prime')
  await view.locator('#track-search').fill('prime')
  await filtered
  await view.locator('[data-row]').click()
  const detail = view.locator('.detail-inline pre').first()
  await detail.waitFor()
  const original = await detail.elementHandle()
  offline = true
  await poll()
  await view.getByText(/正在显示上次获取的数据/).waitFor({ timeout: 4000 })
  assert.equal(await original.evaluate((el) => el.isConnected), true)
  assert.equal(await view.locator('#track-search').inputValue(), 'prime')
  assert.equal(await view.locator('[data-row]').count(), 1)
  offline = false
  await view.getByRole('button', { name: '重试' }).click()
  await view.locator('.load-error').waitFor({ state: 'hidden' })
  await detail.waitFor()
  assert.equal(await view.locator('#track-search').inputValue(), 'prime')
  offline = true
  await poll()
  await view.locator('.load-error').waitFor()
  offline = false
  await poll()
  await view.locator('.load-error').waitFor({ state: 'hidden' })
  await detail.waitFor()
  assert.equal(await view.locator('#track-search').inputValue(), 'prime')
})

test('initial route failure still offers retry without showing another query’s rows', async (t) => {
  let offline = true
  const { page } = await pollingDesk(t, (p) =>
    p.route('**/api/task-page?*', (route) =>
      offline ? route.fulfill({ status: 503, json: {} }) : route.fallback(),
    ),
  )
  await page.locator('[data-track=prime] .enter-small').click()
  const view = page.locator('#map-route-view')
  const retry = view.getByRole('button', { name: '重试' })
  await retry.waitFor()
  assert.equal(await view.locator('[data-row]').count(), 0)
  offline = false
  await retry.click()
  await view.locator('[data-row]').waitFor()
})

test('search results keep keyboard focus across polls, reordering and temporary errors', async (t) => {
  let offline = false
  const second = { ...task, id: 'L-another' }
  const gaps = [task, second]
  const { page, poll } = await pollingDesk(t, (p) =>
    p.route('**/api/task-page?*', (route) =>
      offline
        ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ json: { gaps, page: 1, total: gaps.length } }),
    ),
  )
  await page.locator('#rm-search').fill('prime')
  const result = page.locator('[data-result-gap="L-prime-weight"]')
  await result.focus()
  const focused = () => result.evaluate((el) => document.activeElement === el)
  await poll()
  await page.waitForLoadState('networkidle')
  assert.equal(await focused(), true)
  gaps.reverse()
  await poll()
  await page.waitForFunction(
    () => document.querySelector('[data-result-gap]')?.dataset.resultGap === 'L-another',
  )
  assert.equal(await focused(), true)
  offline = true
  await poll()
  const error = page.locator('#rm-search-results .load-error')
  await error.waitFor({ timeout: 4000 })
  assert.equal(await focused(), true)
  offline = false
  await poll()
  await error.waitFor({ state: 'hidden' })
  assert.equal(await focused(), true)
})

test('paper library filters alternate sources on mobile and hides controls for visitors', async (t) => {
  const { page } = await visit(t, '/?view=papers&lang=zh', 390, async (p) => {
    await p.route('**/api/frontend/papers*', (r) =>
      r.fulfill({
        json: {
          papers: [
            {
              id: 'one',
              title: 'A proof',
              authors: ['Ada'],
              abstract: 'Formula $x^2$',
              source: 'arxiv',
              external_id: '2612.02559',
              url: 'https://arxiv.org/abs/2612.02559',
              related: ['https://zenodo.org/records/24603388'],
            },
          ],
        },
      }),
    )
  })
  await page.getByRole('link', { name: 'A proof' }).waitFor()
  assert.ok((await page.locator('select').boundingBox()).width >= 130)
  await page.locator('select').selectOption('zenodo')
  await page.getByText('展开摘要').click()
  await page.getByRole('dialog').getByText('关闭').click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await page.getByText('论文设置').count(), 0)
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  await page.locator('input[type=search]').fill('missing')
  await page.getByText('没有符合条件的论文。').waitFor()
})

test('paper admin previews a link and submits with the session CSRF', async (t) => {
  let saved = false
  const { page } = await visit(t, '/?view=settings&tab=papers&lang=zh', 1200, async (p) => {
    await p.route('**/auth/zhihu/sponsors/library*', (r) => {
      const params = new URLSearchParams(r.request().postData() || '')
      if (params.get('action') === 'preview')
        return r.fulfill({ json: { paper: { title: 'Preview', authors: ['Ada'], abstract: 'Summary' } } })
      if (params.get('action') === 'save')
        saved =
          params.get('grade') === 'SSR' &&
          params.get('csrf') === 'fixture' &&
          params.get('url') === 'https://zenodo.org/records/123'
      return r.fulfill({ json: { papers: [], csrf: 'fixture', role: 'admin' } })
    })
  })
  await page.getByText('添加论文').click()
  await page.locator('input[type=url]').fill('https://zenodo.org/records/123')
  await page.getByLabel('论文评级').selectOption('SSR')
  await page.locator('.paper-grade-editor .paper-badge').getByText('里程碑式突破').waitFor()
  await page.getByText('自动解析').click()
  await page.getByText('Preview', { exact: true }).waitFor()
  await page.getByText('确认保存').click()
  await page.getByText('已保存').waitFor()
  assert.equal(saved, true)
})

test('a non-root paper admin can reorder peers and change a published grade', async (t) => {
  const papers = ['First', 'Second'].map((title, i) => ({
    id: String(i + 1),
    revision: 1,
    source: 'github',
    external_id: 'org/repo' + i,
    title,
    authors: ['Team'],
    url: 'https://github.com/org/repo' + i,
    status: 'published',
    grade: 'SR',
    pinned: false,
  }))
  const calls = []
  const { page } = await visit(t, '/?view=settings&tab=papers&lang=zh', 390, async (p) => {
    await p.route('**/auth/zhihu/sponsors/library*', (r) => {
      const body = Object.fromEntries(new URLSearchParams(r.request().postData() || ''))
      if (body.action) {
        calls.push(body)
        if (body.action === 'reorder') papers.reverse()
        else papers[0].grade = body.grade
      }
      return r.fulfill({ json: { papers, csrf: 'fixture', role: 'admin' } })
    })
  })
  await page.getByRole('button', { name: '↓ 下移' }).first().click()
  await page.locator('article').first().getByText('Second').waitFor()
  assert.equal(calls[0].target, '2')
  await page.getByLabel('论文评级').first().selectOption('EX')
  await page.locator('article[data-grade=EX]').waitFor()
  assert.equal(calls[1].grade, 'EX')
  assert.equal(calls[1].status, 'published')
  await page.getByRole('button', { name: 'SR', exact: true }).click()
  assert.equal(await page.locator('article').count(), 1)
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
})

test('graded cards form a responsive gallery and the full abstract opens separately', async (t) => {
  const papers = ['SSR', 'SR', 'R', 'C'].map((grade, i) => ({
    grade,
    id: String(i),
    title: i === 1 ? 'A long mathematical research title '.repeat(4) : 'Paper ' + i,
    authors: ['Community'],
    abstract: 'Long abstract. '.repeat(100),
    source: 'github',
    external_id: 'org/paper' + i,
    url: 'https://github.com/org/paper' + i,
  }))
  const { page } = await visit(t, '/?view=papers&lang=zh', 1280, (p) =>
    p.route('**/api/frontend/papers*', (r) => r.fulfill({ json: { papers } })),
  )
  const cards = page.locator('.paper-grid article')
  await cards.first().waitFor()
  assert.equal(await page.locator('.paper-deal').count(), 0)
  await page.getByRole('heading', { name: '科研成果' }).waitFor()
  for (const [width, count] of [
    [1280, 3],
    [820, 2],
    [390, 1],
  ]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(
      await cards.evaluateAll((nodes) => nodes.filter((n) => n.offsetTop === nodes[0].offsetTop).length),
      count,
    )
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.waitForFunction(() => Number(document.querySelector('.paper-excerpt').style.webkitLineClamp) > 4)
  const lines = await page
    .locator('.paper-excerpt')
    .evaluateAll((nodes) => nodes.map((n) => Number(n.style.webkitLineClamp)))
  assert.ok(lines[0] > lines[1])
  await page.setViewportSize({ width: 390, height: 900 })
  await page.waitForFunction(
    () => Number(document.querySelector('.paper-excerpt').style.webkitLineClamp) === 4,
  )
  await page.getByText('展开摘要').first().click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
})

test('Research Results deals visible cards once in order and allows immediate interaction', async (t) => {
  const { page } = await visit(t, '/?view=papers&lang=en', 1280, async (p) => {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await p.addInitScript(() => {
      window.dealt = []
      document.addEventListener('animationstart', (e) => {
        if (e.animationName === 'paper-deal') window.dealt.push(e.target.querySelector('h2').textContent)
      })
    })
    const papers = ['SSR', 'SR', 'R'].map((grade, i) => ({
      id: String(i),
      title: 'Paper ' + i,
      authors: ['Community'],
      grade,
      external_id: 'org/paper' + i,
      source: 'github',
      url: 'https://github.com/org/paper' + i,
    }))
    await p.route('**/api/frontend/papers*', (r) => r.fulfill({ json: { papers } }))
  })
  await page.getByRole('heading', { name: 'Research Results' }).waitFor()
  await page.waitForFunction(() => window.dealt.length === 3)
  assert.deepEqual(await page.evaluate(() => window.dealt), ['Paper 0', 'Paper 1', 'Paper 2'])
  await page.getByRole('button', { name: 'SSR', exact: true }).click()
  assert.equal(await page.locator('.paper-grid article').count(), 1)
  assert.equal(await page.locator('.paper-deal').count(), 0)
})

test('admins grant exact Zhihu UIDs and resolve unmatched profile invitations', async (t) => {
  const uid = '817512398918406145'
  const url = 'https://www.zhihu.com/people/example'
  let pending = false
  const sent = []
  const { page } = await visit(t, '/?view=settings&tab=members&lang=zh', 390, async (p) => {
    p.on('dialog', (d) => d.accept())
    await p.route('**/auth/zhihu/sponsors/library*', (r) => {
      if (r.request().method() === 'POST') {
        const fields = Object.fromEntries(new URLSearchParams(r.request().postData()))
        sent.push(fields)
        pending = fields.target === url
        return r.fulfill({ json: { ok: true, granted: !pending } })
      }
      return r.fulfill({
        json: {
          role: 'admin',
          csrf: 'test',
          members: [],
          invites: pending ? [url] : [],
          bindable: pending ? [url] : [],
        },
      })
    })
  })
  const target = page.getByLabel('Zhihu', { exact: true })
  const add = page.getByRole('button', { name: '添加管理员' })
  await target.fill(uid)
  await add.click()
  await page.getByText(/管理员权限已生效/).waitFor()
  await target.fill(url)
  await add.click()
  await page.getByPlaceholder('补填知乎 UID').fill('42')
  await page.getByRole('button', { name: '确认授权' }).click()
  await page.getByText(/管理员权限已生效/).waitFor()
  assert.deepEqual(
    sent.map((f) => [f.action, f.target, f.pending, f.csrf]),
    [
      ['invite', uid, undefined, 'test'],
      ['invite', url, undefined, 'test'],
      ['invite', '42', url, 'test'],
    ],
  )
})

test('tasks display battle-rating card tiers, 5D breakdown panel, and filter by rarity', async (t) => {
  const { page } = await visit(t, '/?lang=zh#lemmas')
  await page.locator('.desk-disclosure summary').click()
  const chip = page.locator('#lemma-rows .battle-tier-SSR').first()
  await chip.waitFor()
  assert.match(await chip.innerText(), /SSR/)
  assert.match(await chip.innerText(), /64/)

  await page.locator('#lemma-rarity').selectOption('UR')
  await page.locator('#lemma-rows').getByText('没有匹配的引理。').waitFor()
  await page.locator('#lemma-rarity').selectOption('SSR')
  await page.locator('#lemma-rows .battle-tier-SSR').first().waitFor()

  await page.locator('.statement-link').first().click()
  const panel = page.locator('#lemma-detail-content .battle-panel-SSR')
  await panel.waitFor()
  const panelText = await panel.innerText()
  assert.match(panelText, /综合战力 64/)
  assert.match(panelText, /攻克即解锁此卡/)
  assert.equal(await panel.locator('.battle-dim-cell').count(), 5)
  await page.keyboard.press('Escape')

  await page.goto(new URL('/ratings/?lang=zh', page.url()).href)
  await page.locator('.ratings-table .battle-tier-SSR').first().waitFor()
  await page.locator('.ratings-table .battle-tier-R').first().waitFor()
  await page.getByLabel('筛选卡牌等级').selectOption('SSR')
  await page.locator('.ratings-table tbody tr').first().waitFor()
  assert.equal(await page.locator('.ratings-table tbody tr').count(), 1)
})

test('community counterexample verifier runs a ~3-minute pure-frontend 1,000-tool pipeline and issues a definitive verdict', async (t) => {
  const { page, requests } = await visit(t, '/community/?lang=zh', 390)
  const link = page.locator('.showcase-card', { hasText: '哥德巴赫反例验证器' }).locator('.showcase-link')
  assert.equal(await link.getAttribute('href'), '/community/?view=counterexample&lang=zh')

  await page.clock.install()
  await link.click()
  await page.waitForURL(base + '/community/?view=counterexample&lang=zh')
  await page.getByRole('heading', { name: '哥德巴赫反例验证器', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)

  // Pure-frontend page must not emit any /api/ requests after navigation.
  const apiBefore = requests.length
  const input = page.locator('#ce-even-input')
  const startBtn = page.locator('.ce-start-btn')

  // Reject odd and < 4 inputs.
  await input.fill('17')
  await startBtn.click()
  await page.locator('#ce-input-error').getByText(/奇数/).waitFor()
  await input.fill('2')
  await startBtn.click()
  await page
    .locator('#ce-input-error')
    .getByText(/不小于 4/)
    .waitFor()

  // Launch verification for a large even integer.
  await input.fill('4,000,000,000,000,000,002')
  await startBtn.click()
  await page
    .locator('.ce-refresh-warning')
    .getByText(/请勿刷新页面/)
    .waitFor()

  const firstTool = await page.locator('.ce-active-tool-name').textContent()
  assert.ok(firstTool && firstTool.trim().length > 0)
  assert.match(await page.locator('.ce-stage-spotlight .ce-tool-code').textContent(), /^MT-\d{4} \/ 1000$/)

  // After ~26 seconds, the active mathematical tool rotates to stage 2 (~20s per stage).
  await page.clock.fastForward(26000)
  const secondTool = await page.locator('.ce-active-tool-name').textContent()
  assert.notEqual(secondTool, firstTool)
  assert.match(await page.locator('.ce-live-pill').textContent(), /阶段 2 \/ 9/)

  // Refreshing mid-run triggers native beforeunload guard and surfaces interruption notice on reload.
  let beforeUnloadDialog = false
  page.once('dialog', (dialog) => {
    beforeUnloadDialog = true
    return dialog.accept()
  })
  await page.reload()
  assert.equal(beforeUnloadDialog, true)
  await page
    .locator('.ce-interrupted-banner')
    .getByText(/因页面刷新而中断/)
    .waitFor()

  // Re-run and fast-forward through the full ~3-minute verification to the definitive verdict.
  await input.fill('4000000000000000002')
  await startBtn.click()
  await page.locator('.ce-refresh-warning').waitFor()
  await page.clock.fastForward(190000)
  await page.locator('.ce-verdict-card').waitFor()
  assert.equal(await page.locator('.ce-refresh-warning').count(), 0)
  assert.match(await page.locator('#ce-verdict-headline').innerText(), /这个偶数不是哥德巴赫反例。/)
  assert.match(await page.locator('.ce-verdict-number').innerText(), /4,000,000,000,000,000,002/)

  // Verify the 1,000-tool catalog browser can expand and search.
  await page.locator('.ce-catalog-toggle').click()
  await page
    .locator('.ce-catalog-count')
    .getByText(/1000 项/)
    .waitFor()
  await page.locator('.ce-catalog-search input').fill('棱镜上同调')
  await page.locator('.ce-catalog-item').getByText('巴特–肖尔策棱镜上同调').waitFor()

  // Confirm zero API requests were triggered by the counterexample verifier.
  assert.equal(requests.length, apiBefore)

  // Verify English locale route works cleanly as well.
  await page.goto(base + '/community/?view=counterexample&lang=en')
  await page.getByRole('heading', { name: 'Goldbach Counterexample Verifier', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
})
