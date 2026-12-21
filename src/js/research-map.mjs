import { loadDisclosure } from './map-detail.mjs'
import { PAGE_SIZE, lang, repository, strings, topic, tr } from './config.mjs'
import { closedClaimLabel, element, reportLabel, routeDescription, runLink, taskHref } from './dom.mjs'
import { cutEvidence, taskClaimMetrics } from './evidence.mjs'
import { plainTextOf, renderMathIn } from './latex.mjs'
import { assigned, battleRatingSummary, challengeOnlySummary, hardFlagSummary, ratingSummaryBadge } from './tasks.mjs'

// The React map opens this hash-addressable lemma view. Its dependency rail
// is measured after the rows and their mathematical expressions render.
export function createRouteView(root, { queries, openGap, onFocus }) {
  const controller = new AbortController()
  const listen = (target, type, listener) =>
    target.addEventListener(type, listener, { signal: controller.signal })
  let T = new Map(),
    G = new Map(),
    model,
    trackData = null,
    trackPage = 1,
    stopTrack,
    staleNotice,
    trackSearchTimer,
    pendingFilter = 'all'
  function hasRoute(id) {
    return T.has(id) || (!topic && (id === '__core' || id === '__goal'))
  }
  function metrics(id) {
    return id === '__goal' ? model.goal : id === '__core' ? model.core : T.get(id).counts
  }
  const endpointId = 'L-goldbach-binary-pointwise-positivity'
  const goalTitle = () =>
    topic
      ? plainTextOf(document.getElementById('page-title')).trim()
      : tr('强哥德巴赫猜想', 'Strong Goldbach conjecture')
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    )
  const roleName =
    lang === 'zh'
      ? { target: '待突破', conditional: '条件归约', lemma: '支撑引理', endpoint: '终点' }
      : {
          target: 'Open target',
          conditional: 'Conditional',
          lemma: 'Supporting lemma',
          endpoint: 'Target',
        }
  function closure(id, next) {
    let set = new Set(),
      stack = [id]
    while (stack.length) {
      let x = stack.pop()
      if (set.has(x)) continue
      set.add(x)
      for (const v of next(x)) stack.push(v)
    }
    return set
  }
  let enterTimer = 0,
    expandTimer = 0,
    savedScrollY = null,
    trigger = null,
    currentTrack = null,
    observer = null,
    pendingGap = null,
    expanded = null,
    localFilter = 'all',
    localSearch = '',
    indexMode = false
  function status(g) {
    if (g.refutation) return g.refutation.status === 'verified' ? 'refuted' : 'progress'
    if (g.proved || g.resolved) return 'verified'
    if (g.claims_closed) return 'closed'
    if (assigned(g)) return 'progress'
    return g.role === 'target' ? 'target' : 'available'
  }
  function statusText(g) {
    if (status(g) === 'closed') return closedClaimLabel(g)
    if (g.refutation) {
      const v = g.refutation.status === 'verified'
      return lang === 'zh' ? (v ? '已证伪' : '反证待核验') : v ? 'Refuted' : 'Refutation under review'
    }
    if (g.resolved && !g.proved) return tr('已解决', 'Resolved')
    return {
      verified: lang === 'zh' ? '已核验' : 'Verified',
      progress: lang === 'zh' ? '处理中' : 'In progress',
      target: lang === 'zh' ? '待突破' : 'Open target',
      available: lang === 'zh' ? '可领取' : 'Available',
    }[status(g)]
  }
  function scrollRestore() {
    requestAnimationFrame(() => {
      if (savedScrollY === null) root.closest('#lemmas')?.scrollIntoView({ behavior: 'instant' })
      else window.scrollTo({ top: savedScrollY, behavior: 'instant' })
      savedScrollY = null
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
      trigger = null
    })
  }
  function enterTrack(id, gap, filter = 'all') {
    if (!hasRoute(id)) return
    if (!currentTrack) {
      savedScrollY = window.scrollY
      trigger = document.activeElement
    }
    pendingGap = gap || null
    pendingFilter = filter
    if (location.hash === `#route=${encodeURIComponent(id)}`) {
      renderRoute()
      return
    }
    location.hash = `route=${encodeURIComponent(id)}`
  }
  function goOverview() {
    if (currentTrack) location.hash = 'lemmas'
    else renderRoute()
  }
  function renderRoute() {
    stopTrack?.()
    let wasTrack = currentTrack
    let m = location.hash.match(/^#route=(.+)$/),
      id = m ? new URLSearchParams(location.hash.slice(1)).get('route') : null
    if (id && !hasRoute(id)) id = null
    currentTrack = id
    observer?.disconnect()
    clearTimeout(trackSearchTimer)
    root.classList.add('rm-entering')
    clearTimeout(enterTimer)
    enterTimer = setTimeout(() => root.classList.remove('rm-entering'), 1200)
    if (id) {
      localFilter = pendingFilter
      pendingFilter = 'all'
      localSearch = ''
      indexMode = false
      expanded = pendingGap
      pendingGap = null
      trackPage = 1
      trackData = null
      if (!wasTrack && savedScrollY === null && T.has(id)) onFocus(id)
      root.querySelector('#map-overview').hidden = true
      root.querySelector('#map-route-view').hidden = false
      root
        .querySelector('#map-route-view')
        .replaceChildren(element('p', tr('正在加载路线…', 'Loading route…')))
      refreshTrack({ focus: expanded })
      root.scrollIntoView({ block: 'start', behavior: 'instant' })
      if (expanded)
        requestAnimationFrame(() =>
          root.querySelector(`[data-item="${CSS.escape(expanded)}"]`)?.scrollIntoView({ block: 'center' }),
        )
    } else {
      root.querySelector('#map-overview').hidden = false
      root.querySelector('#map-route-view').hidden = true
      root.querySelector('#map-route-view').innerHTML = ''
      if (wasTrack && (!location.hash || location.hash === '#lemmas')) scrollRestore()
    }
  }
  function gapGraph() {
    let all = trackData.gaps,
      set = new Set(all.map((g) => g.id)),
      parents = new Map(all.map((g) => [g.id, []])),
      depths = new Map()
    for (const g of all) for (const d of g.depends_on || []) if (set.has(d)) parents.get(d).push(g.id)
    function depth(g, seen = new Set()) {
      if (depths.has(g.id)) return depths.get(g.id)
      if (seen.has(g.id)) return 0
      let ns = new Set(seen)
      ns.add(g.id)
      let ds = (g.depends_on || []).filter((x) => set.has(x)).map((x) => depth(G.get(x), ns))
      let n = ds.length ? 1 + Math.max(...ds) : 0
      depths.set(g.id, n)
      return n
    }
    all.forEach((g) => depth(g))
    return { set, parents, depths, hasEdges: all.some((g) => (g.depends_on || []).some((x) => set.has(x))) }
  }
  function gapRelated(id, graph) {
    if (!id) return new Set()
    let a = closure(id, (x) => (G.get(x)?.depends_on || []).filter((d) => graph.set.has(d))),
      b = closure(id, (x) => graph.parents.get(x) || [])
    return new Set([...a, ...b])
  }
  function ordered(graph) {
    let rank = (g) => (g.role === 'target' ? 2 : g.role === 'conditional' ? 1 : 0)
    return [...trackData.gaps].sort(
      (a, b) =>
        rank(b) - rank(a) ||
        graph.depths.get(b.id) - graph.depths.get(a.id) ||
        a.id.localeCompare(b.id, undefined, { numeric: true }),
    )
  }
  function details(g) {
    return '<div class="detail-inline" data-task-detail>' + '<code>' + esc(g.id) + '</code></div>'
  }

  function rowBadgesHtml(g) {
    const parts = [],
      br = battleRatingSummary(g),
      ch = challengeOnlySummary(g),
      hf = hardFlagSummary(g),
      rt = ratingSummaryBadge(g)
    if (br) {
      parts.push(
        `<span class="battle-tier-chip battle-tier-${esc(br.rarity)}${br.projected ? ' is-projected' : ''}" title="${esc(br.title)}" data-battle-rarity="${esc(br.rarity)}"><span class="battle-tier-code">${esc(br.rarity)}</span>${br.power !== null ? `<span class="battle-tier-power">${esc(br.power)}</span>` : ''}</span>`,
      )
    }
    if (rt.hasRatings) {
      parts.push(
        `<span class="rating-chip rating-chip-${esc(rt.key)}" title="${esc(rt.title)}"><span class="rating-chip-score">${esc(rt.avgStars.toFixed(1))}★</span><span>${esc(rt.label)}</span></span>`,
      )
    }
    if (ch) parts.push(`<span class="challenge-only-chip" title="${esc(ch.title)}">${esc(ch.badge)}</span>`)
    if (hf) {
      parts.push(`<span class="hard-flag-chip" title="${esc(hf.title)}">${esc(hf.badge)}</span>`)
      if (hf.pendingBadge) parts.push(`<span class="hard-flag-pending">${esc(hf.pendingBadge)}</span>`)
    }
    return parts.length ? `<span class="row-badges">${parts.join('')}</span>` : ''
  }
  function refutationBadgeHtml(g) {
    if (!g.refutation) return ''
    const pr = Number(g.refutation.pr),
      head =
        typeof g.refutation.head === 'string' && /^[a-f0-9]{40}$/.test(g.refutation.head)
          ? g.refutation.head
          : ''
    if (pr > 0) return ` <a href="${repository}/pull/${pr}">${statusText(g)} · PR #${pr}</a>`
    if (head) return ` <a href="${repository}/commit/${head}">${statusText(g)} · ${head.slice(0, 8)}</a>`
    return ''
  }
  function resolvedDetails(g) {
    const curProb = topic || 'goldbach',
      nodes = g.dependency_nodes || {},
      parents = g.dependents || [],
      renderRef = (id) => {
        const n = nodes[id],
          mark = n?.refuted ? '✗ ' : n?.proved || n?.resolved ? '✓ ' : ''
        if (n?.problem && n.problem !== curProb)
          return `<a href="${esc(taskHref(id, n.problem))}">${mark}${esc(id)} [${esc(n.problem)}]</a>`
        return `<button data-gap-jump="${esc(id)}">${mark}${esc(id)}</button>`
      },
      links = (ids) => (ids.length ? ids.map(renderRef).join(' · ') : tr('无', 'None')),
      statementBlock =
        g.answer_review && g.question
          ? `<div class="detail-statement detail-question">${esc(g.question)}</div>`
          : `<pre>${esc(g.statement || tr('未提供', 'Not provided'))}</pre>`
    return `<div class="detail-inline"><div class="detail-title"><b>${esc(g.id)}</b><span class="state ${status(g)}">● ${statusText(g)} ${esc(reportLabel(g))}</span><span class="role">${esc(roleName[g.role] || tr('命题', 'Statement'))}</span>${rowBadgesHtml(g)}<button type="button" class="open-detail-btn" data-open-gap="${esc(g.id)}">${tr('打开详情弹窗 ↗', 'Open detail modal ↗')}</button></div><p>${esc(g.plain_statement?.[lang] || tr('无中文说明', 'No statement available'))}</p>${g.brief?.[lang] ? `<p class="muted">${esc(g.brief[lang])}</p>` : ''}${taskClaimMetrics(g).outerHTML}<div class="related"><b>${tr('上游依赖：', 'Prerequisites: ')}</b>${links(g.depends_on || [])}<br><b>${tr('下游影响：', 'Supports: ')}</b>${links(parents)}</div><p class="muted">${tr('文件路径：', 'File: ')}${esc(g.file || tr('未指定', 'Not specified'))}</p><b>${tr('Lean 表述', 'Lean statement')}</b>${g.latest ? runLink(g.latest, strings.latestRun).outerHTML : ''}${refutationBadgeHtml(g)}${g.source && /^https?:\/\//i.test(g.source) ? ` <a href="${esc(g.source)}" rel="noopener noreferrer">${tr('阅读来源 ↗', 'Read source ↗')}</a>` : ''}${statementBlock}${cutEvidence(g).outerHTML}</div>`
  }
  function refreshTrack({ focus: task = null } = {}) {
    if (!currentTrack) return
    stopTrack?.()
    stopTrack = queries.watchPage(
      {
        route: currentTrack,
        page: trackPage,
        state: localFilter,
        q: localSearch.trim().slice(0, 500),
        ...(task ? { focus: task } : {}),
      },
      (data, retryPage) => {
        staleNotice?.remove()
        staleNotice = null
        if (retryPage) {
          staleNotice = element('div', strings.stale, 'load-error')
          staleNotice.setAttribute('role', 'status')
          const retry = element('button', tr('重试', 'Retry'))
          retry.onclick = retryPage
          staleNotice.append(retry)
          // Don't recreate the expanded detail, input or its caret on failure.
          if (trackData === data) {
            root.querySelector('.backbar').append(staleNotice)
            return
          }
        }
        const first = !trackData
        trackData = data
        trackPage = data.page
        G = new Map(data.gaps.map((gap) => [gap.id, gap]))
        renderTrack()
        if (first) root.querySelector('#back-overview')?.focus({ preventScroll: true })
        if (task) {
          root.querySelector(`[data-item="${CSS.escape(task)}"]`)?.scrollIntoView({ block: 'center' })
          task = null
        }
      },
      (retryPage) => {
        trackData = null
        const back = element('button', tr('返回研究地图', 'Back to research map'))
        back.id = 'back-overview'
        const retry = element('button', tr('重试', 'Retry'))
        retry.onclick = retryPage
        root.querySelector('#map-route-view').replaceChildren(back, element('p', strings.failure), retry)
      },
    )
  }

  function renderTrack() {
    if (!currentTrack || !trackData) return
    const active = root.querySelector('#track-search')
    const focused = !!active && active === document.activeElement
    const caret = focused ? active.selectionStart : null
    observer?.disconnect()
    const id = currentTrack,
      t = T.get(id),
      ct = metrics(id),
      graph = gapGraph()
    const hasDependencies = graph.hasEdges || trackData.has_edges
    const shown = trackData.gaps
    const toButton = (x) => `<button data-nav="${esc(x)}">${esc(T.get(x).title[lang])}</button>`
    const feed = t?.feeds || [],
      ups = t?.upstream || []
    const title = t ? t.title[lang] || id : id === '__goal' ? goalTitle() : tr('核心主干引理', 'Core lemmas')
    const description = t
      ? t.description[lang]
      : id === '__goal'
        ? tr('查看主命题的正式表述。', 'Read the formal statement.')
        : tr('支撑研究地图的早期核心命题。', 'Early statements supporting the research map.')
    const note =
      description.length > (lang === 'zh' ? 180 : 360)
        ? `<details class="route-links"><summary>${tr('完整路线说明', 'Full route description')}</summary>${routeDescription(description)}</details>`
        : description && routeDescription(description)
    const connections =
      ups.length + feed.length
        ? `<details class="route-links">
          <summary>${tr('关联路线', 'Related routes')} · ${tr('上游', 'Upstream')} ${ups.length} · ${tr('下游', 'Downstream')} ${feed.length}</summary>
          ${ups.length ? `<div class="track-flows"><span>${tr('上游路线', 'Upstream')}</span>${ups.map(toButton).join(' ')}</div>` : ''}
          ${feed.length ? `<div class="track-flows"><span>${tr('下游路线', 'Downstream')}</span>${feed.map(toButton).join(' ')}</div>` : ''}
        </details>`
        : ''
    let toolbar = [
      ['all', `${tr('全部', 'All')} ${ct.total}`],
      ['open', tr('未解决', 'Unresolved')],
      ['target', tr('仅待突破', 'Open targets')],
      ...(hasDependencies ? [['chain', tr('仅依赖链', 'Dependency chain')]] : []),
    ]
      .map(
        ([k, v]) =>
          `<button data-filter="${k}" aria-pressed="${localFilter === k}" class="${localFilter === k ? 'active' : ''}">${v}</button>`,
      )
      .join('')
    let rows = shown
      .map(
        (g) =>
          `<div class="item status-${status(g)}" data-item="${esc(g.id)}"><div class="row ${expanded === g.id ? 'active' : ''}" data-row="${esc(g.id)}" role="button" tabindex="0" aria-expanded="${expanded === g.id}"><span class="lemma-id" title="${esc(g.id)}">${esc(g.id.replace(/^L-goldbach-/, ''))}</span><span class="state ${status(g)}">● ${statusText(g)} ${esc(reportLabel(g))}</span><span class="role">${esc(roleName[g.role] || tr('命题', 'Statement'))}</span><span class="statement">${rowBadgesHtml(g)}${esc(g.plain_statement?.[lang] || g.brief?.[lang] || tr('无中文说明', 'No statement available'))}</span><span class="expand">${expanded === g.id ? tr('收起 ▴', 'Collapse ▴') : tr('展开 ▾', 'Expand ▾')}</span></div>${expanded === g.id ? details(g) : ''}</div>`,
      )
      .join('')
    let chips = shown
      .map(
        (g) =>
          `<button data-index="${esc(g.id)}" class="index-chip ${status(g)} ${expanded === g.id ? 'selected' : ''}" title="${esc(g.id)}"><span>●</span> ${esc(g.id.replace(/^L-goldbach-/, ''))}</button>`,
      )
      .join('')
    const pages = Math.max(1, Math.ceil(trackData.total / PAGE_SIZE))
    const controls =
      pages > 1
        ? `<div class="segments">
          <button data-track-page="${trackPage - 1}" ${trackPage <= 1 ? 'disabled' : ''}>${tr('上一页', 'Previous')}</button>
          <button data-track-page="${trackPage + 1}" ${trackPage >= pages ? 'disabled' : ''}>${tr('下一页', 'Next')}</button>
        </div>`
        : ''
    root.querySelector('#map-route-view').innerHTML = `<div class="backbar">
        <button id="back-overview">← ${tr('返回研究地图', 'Back to research map')}</button>
        <span class="breadcrumb">${esc(goalTitle())} / ${id === '__goal' ? tr('主命题', 'Main statement') : esc(title)}</span>
      </div>
      <div class="track-header">
        <div class="header-info"><h1>${esc(title)}</h1>${note}${connections}</div>
        <div class="header-progress">
          <span>${tr('已核验引理', 'Verified lemmas')}</span>
          <b>${ct.verified} / ${ct.total}</b>
          <div class="bar"><i style="width:${ct.pct}%"></i></div>
          <div class="legend">
            <span class="available">${tr('未解决', 'Unresolved')} ${ct.open}</span>
            ${ct.open_target ? `<span class="target">${tr('其中待突破', 'Including open targets')} ${ct.open_target}</span>` : ''}
          </div>
        </div>
      </div>
      <section class="track-content">
        <div class="toolbar">${toolbar}
          <input id="track-search" type="search" aria-label="${tr('路线内搜索', 'Search this route')}" placeholder="${tr('路线内搜索编号或命题', 'Search ID or statement')}" value="${esc(localSearch)}">
          ${
            hasDependencies
              ? ''
              : `<div class="segments">
            <button data-view="list" class="${!indexMode ? 'active' : ''}">${tr('列表', 'List')}</button>
            <button data-view="index" class="${indexMode ? 'active' : ''}">${tr('紧凑索引', 'Compact index')}</button>
          </div>`
          }
        </div>
        <div class="countline">
          <span>${tr('共', 'Total')} ${trackData.total} ${tr('条', 'lemmas')} ${pages > 1 ? ` · ${trackPage} / ${pages}` : ''}</span>
          ${controls}
        </div>
        ${shown.length ? (indexMode && !hasDependencies ? `<div class="index-area">${expanded && shown.some((g) => g.id === expanded) ? `<div class="index-detail" data-item="${esc(expanded)}">${details(G.get(expanded))}</div>` : ''}<div class="index-grid">${chips}</div></div>` : `<div class="proof ${graph.hasEdges ? 'has-rail' : ''}">${graph.hasEdges ? `<div class="rail"><svg aria-label="${tr('路线内真实依赖关系', 'Dependencies within this route')}"></svg></div>` : ''}<div class="listing"><div class="table-head"><span>${tr('引理编号', 'Lemma ID')}</span><span>${tr('状态', 'Status')}</span><span>${tr('角色', 'Role')}</span><span>${tr('引理陈述', 'Statement')}</span><span>${tr('操作', 'Action')}</span></div><div class="items">${rows}</div></div></div>`) : `<p class="empty">${tr('没有匹配的命题；请选择全部或清除搜索。', 'No matches; clear the search or filters.')}</p>`}</section>`
    if (staleNotice) root.querySelector('.backbar').append(staleNotice)
    if (focused) {
      const input = root.querySelector('#track-search')
      input.focus({ preventScroll: true })
      if (caret !== null) input.setSelectionRange(caret, caret)
    }
    renderMathIn(root.querySelector('.backbar'), { inlineOnly: true })
    renderMathIn(root.querySelector('.track-header'))
    renderMathIn(root.querySelector('.track-content'), { inlineOnly: true })
    const detailTarget = root.querySelector('[data-task-detail]')
    if (detailTarget) {
      const summary = G.get(expanded)
      loadDisclosure(
        detailTarget,
        () => queries.detail(summary.id),
        (detail) => {
          const parent = detailTarget.parentElement
          detailTarget.outerHTML = resolvedDetails({ ...summary, ...detail })
          const inlineDetail = parent?.querySelector('.detail-inline')
          if (inlineDetail) renderMathIn(inlineDetail)
        },
      )
    }
    if (graph.hasEdges) {
      let container = root.querySelector('.items')
      observer = new ResizeObserver(() => drawRail(id))
      observer.observe(container)
      for (const item of container.children) observer.observe(item)
      requestAnimationFrame(() => drawRail(id))
    }
  }
  function drawRail(id) {
    if (id !== currentTrack || !trackData) return
    let rail = root.querySelector('.rail'),
      svg = rail?.querySelector('svg'),
      container = root.querySelector('.items')
    if (!svg || !container || !rail.clientWidth) return
    let graph = gapGraph(),
      items = [...container.querySelectorAll('.item')],
      map = new Map(
        items.map((it, i) => {
          let row = it.querySelector('.row').getBoundingClientRect(),
            base = rail.getBoundingClientRect()
          return [it.dataset.item, { y: row.top + row.height / 2 - base.top, index: i }]
        }),
      ),
      w = rail.clientWidth,
      h = container.offsetHeight + (container.getBoundingClientRect().top - rail.getBoundingClientRect().top),
      orderedAll = ordered(graph),
      assigned = new Map(),
      xFor = (i) => 12 + ((w - 28) * i) / 4
    for (const [i, g] of orderedAll.entries()) {
      let ps = graph.parents.get(g.id) || [],
        parent = ps.find((x) => assigned.has(x)),
        siblings = parent ? (G.get(parent).depends_on || []).filter((x) => graph.set.has(x)) : [],
        j = siblings.indexOf(g.id)
      assigned.set(
        g.id,
        g.role === 'target' || g.role === 'endpoint'
          ? 4
          : parent && j === 0
            ? assigned.get(parent)
            : (graph.depths.get(g.id) + Math.max(0, j) + i) % 4,
      )
    }
    for (const [id, n] of map) n.x = xFor(assigned.get(id))
    let rel = gapRelated(expanded, graph),
      paths = ''
    for (const [key, n] of map)
      for (const dep of G.get(key).depends_on || [])
        if (map.has(dep)) {
          let a = map.get(dep),
            b = n,
            mid = (a.y + b.y) / 2,
            on = rel.has(key) && rel.has(dep)
          paths += `<path data-from="${esc(dep)}" data-to="${esc(key)}" d="M${a.x} ${a.y} L${a.x} ${mid} C${a.x} ${mid - 10},${b.x} ${mid + 10},${b.x} ${mid} L${b.x} ${b.y}" stroke="${on ? 'var(--rail-accent)' : 'var(--rail-edge)'}" stroke-opacity="${expanded && !on ? 0.2 : 0.75}" stroke-width="${on ? 2 : 1}" fill="none"/>`
        }
    for (const [key, n] of map) {
      let target = G.get(key).role === 'target'
      if (key === expanded)
        paths += `<path d="M${n.x} ${n.y}H${w}" stroke="var(--rail-accent)" stroke-width="1.5"/>`
      if (target)
        paths += `<circle cx="${n.x}" cy="${n.y}" r="8" fill="var(--rail-bg)" stroke="var(--rail-accent)"/><path d="M${n.x} ${n.y - 9}v-8 m-3 3 3-3 3 3" fill="none" stroke="var(--rail-accent)"/>`
      paths += `<circle data-node="${esc(key)}" cx="${n.x}" cy="${n.y}" r="${target ? 5 : 3.5}" fill="${rel.has(key) || target ? 'var(--rail-accent)' : 'var(--rail-node)'}"/>`
    }
    rail.style.height = h + 'px'
    svg.style.height = h + 'px'
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    svg.innerHTML = paths
  }
  function expandGap(id) {
    expanded = expanded === id ? null : id
    root.classList.add('rm-expanding')
    clearTimeout(expandTimer)
    expandTimer = setTimeout(() => root.classList.remove('rm-expanding'), 1500)
    let old = window.scrollY
    renderTrack()
    window.scrollTo({ top: old, behavior: 'instant' })
  }
  async function jumpGap(id) {
    try {
      const gap = G.get(id) || (await queries.detail(id))
      if (!hasRoute(gap.map_route)) {
        openGap(id)
        return
      }
      if (currentTrack !== gap.map_route) {
        enterTrack(gap.map_route, id)
        return
      }
      localFilter = 'all'
      localSearch = ''
      expanded = id
      refreshTrack({ focus: id })
    } catch {
      openGap(id)
    }
  }
  listen(root, 'click', (e) => {
    const el = e.target.closest('button,[data-row]')
    if (!el) return
    if (el.dataset.goal && !topic) {
      enterTrack('__goal', endpointId)
      return
    }
    if (el.id === 'back-overview') {
      goOverview()
      return
    }
    if (el.dataset.enter) {
      enterTrack(el.dataset.enter, null, el.dataset.startFilter)
      return
    }
    if (el.dataset.nav) {
      enterTrack(el.dataset.nav)
      return
    }
    if (el.dataset.openGap) {
      openGap(el.dataset.openGap)
      return
    }
    if (el.dataset.gapJump) {
      jumpGap(el.dataset.gapJump)
      return
    }
    if (el.dataset.resultGap) {
      jumpGap(el.dataset.resultGap)
      return
    }
    if (el.dataset.trackPage) {
      trackPage = Number(el.dataset.trackPage)
      refreshTrack()
      return
    }
    if (el.dataset.filter) {
      localFilter = el.dataset.filter
      trackPage = 1
      if (localFilter === 'chain' && !expanded)
        expanded = trackData.gaps.find((g) => g.role === 'target')?.id || trackData.gaps[0]?.id
      refreshTrack({ focus: localFilter === 'chain' ? expanded : null })
      return
    }
    if (el.dataset.view) {
      indexMode = el.dataset.view === 'index'
      renderTrack()
      return
    }
    if (el.dataset.index) {
      expandGap(el.dataset.index)
      return
    }
    if (el.dataset.row) {
      expandGap(el.dataset.row)
      return
    }
  })
  listen(root, 'keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-row]')) {
      e.preventDefault()
      e.target.click()
    }
  })
  // Avoid replacing the input while the user is choosing an IME candidate.
  function searchTrack(e) {
    if (e.target.id !== 'track-search') return
    clearTimeout(trackSearchTimer)
    stopTrack?.()
    if (e.type === 'compositionstart' || e.isComposing) return
    localSearch = e.target.value
    trackPage = 1
    trackSearchTimer = setTimeout(() => refreshTrack(), 250)
  }
  listen(root, 'compositionstart', searchTrack)
  listen(root, 'compositionend', searchTrack)
  listen(root, 'input', searchTrack)
  listen(window, 'hashchange', () => {
    if (model) renderRoute()
  })
  listen(window, 'resize', () => {
    if (currentTrack) drawRail(currentTrack)
  })

  return {
    enterTrack,
    update(next) {
      const first = !model
      model = next
      T = model.byId
      if (first) renderRoute()
      else if (currentTrack && !hasRoute(currentTrack)) goOverview()
    },
    destroy() {
      controller.abort()
      observer?.disconnect()
      currentTrack = null
      stopTrack?.()
      for (const timer of [trackSearchTimer, enterTimer, expandTimer]) clearTimeout(timer)
    },
  }
}
