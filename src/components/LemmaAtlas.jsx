import '../css/lemma-atlas.css'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  ArrowRight,
  MousePointerClick,
  GitFork,
  ChevronsRight,
  ChevronUp,
  ChevronDown,
  Crosshair,
  Expand,
  Minus,
  Plus,
  Scan,
  Shrink,
  Target,
  Waypoints,
  X,
} from 'lucide-react'
import { lang, locale, topic, tr } from '../js/config.mjs'
import { AtlasVersionError, loadAtlas } from '../js/atlas-data.mjs'
import { AtlasDeltaError, atlasDescriptor } from '../js/atlas-cdn.mjs'
import { atlasGraph, atlasLayout, searchAtlas, traceAtlas } from '../js/atlas-layout.mjs'
import { fitFocus, maxZoom } from '../js/atlas-camera.mjs'
import { mountAtlas } from '../js/atlas-canvas.mjs'
import { localize } from '../js/overview.mjs'
import { usePlotSize } from './RouteGraph'
import { MapFlow } from './MapFlow'
import { Formula } from './Common'

const fmt = (v) => v.toLocaleString(locale)
const labels = {
  proved: tr('已通过', 'Proved'),
  rest: tr('未通过', 'Not proved'),
  external: tr('外部引用', 'External'),
}
const clean = (text) => text.replace(/^【难度[：:][^】]+】|^\[Difficulty:[^\]]+\]/, '').trim()
function caption(n, field) {
  if (n.state === 'external') return labels.external
  if (topic || !field || field === n.routeTitle) return n.routeTitle
  return [field, n.routeTitle].filter(Boolean).join(' · ')
}

function groupCaption(names, route, count = route.items.length) {
  return [names[route.field], route.title, tr(fmt(count) + ' 条引理', fmt(count) + ' lemmas')].join(' · ')
}

function Detail({ focus, field, deep, toggle, openGap, close, pick, compact, short }) {
  const { node } = focus
  const [expanded, setExpanded] = useState(false)
  const info = useRef(null)
  function collapse() {
    setExpanded(false)
    if (compact) info.current.scrollTop = 0
  }
  return (
    <aside
      className="atlas-detail"
      data-expanded={compact && expanded}
      aria-label={tr('选中的引理', 'Pinned lemma')}
    >
      <div className="atlas-summary">
        <span data-status={node.state}>{labels[node.state]}</span>
        <strong title={caption(node, field)}>{caption(node, field)}</strong>
        {compact && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded ? tr('收起引理面板', 'Collapse lemma panel') : tr('展开引理面板', 'Expand lemma panel')
            }
            onClick={() => (expanded ? collapse() : setExpanded(true))}
          >
            {expanded ? <ChevronDown size={19} /> : <ChevronUp size={19} />}
          </button>
        )}
        <button type="button" aria-label={tr('关闭引理', 'Close lemma')} onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="atlas-info" ref={info}>
        {!compact && !short && <code>{node.id}</code>}
        {node.state === 'external' ? (
          <p>
            {tr(
              '其他题库中的前提，未计入本页引理总数。',
              'Referenced outside this catalogue. Excluded from the lemma total.',
            )}
          </p>
        ) : (
          <Formula as="p">{node.text}</Formula>
        )}
        {node.linked ? (
          <PathDiagram trace={focus} />
        ) : (
          <div className="atlas-no-path">{tr('暂无依赖记录', 'No recorded dependencies')}</div>
        )}
        {(compact || short) && <code>{node.id}</code>}
        <Origin node={node} pick={pick} />
        {[
          ['input', tr('依赖的前提', 'Prerequisites')],
          ['output', tr('使用它的引理', 'Used by')],
        ].map(
          ([key, title]) =>
            !!node[key].length && (
              <div className={'atlas-relations ' + key} key={key}>
                <h4>
                  {title} <b>{node[key].length}</b>
                </h4>
                {node[key].map((n) => (
                  <button type="button" key={n.id} title={n.id} onClick={() => pick(n)}>
                    <span>{clean(n.text || n.id)}</span>
                    <ChevronsRight size={14} />
                  </button>
                ))}
              </div>
            ),
        )}
      </div>
      <div className="atlas-actions">
        {!!(node.input.length + node.output.length) && (
          <button
            type="button"
            aria-pressed={deep}
            onClick={() => {
              collapse()
              toggle()
            }}
          >
            <Waypoints size={15} />
            {deep ? tr('直接关联', 'Direct links') : tr('追踪整条链', 'Trace chain')}
          </button>
        )}
        {node.state !== 'external' && (
          <button type="button" onClick={() => openGap(node.id)}>
            {tr('查看详情', 'View details')} <ArrowUpRight size={16} />
          </button>
        )}
      </div>
    </aside>
  )
}

function Matches({ matches, pick, clear }) {
  const [limit, setLimit] = useState(10)
  const items = []
  for (const node of matches) {
    if (items.length >= limit) break
    items.push(node)
  }
  return (
    <div className="atlas-matches" role="region" aria-label={tr('引理搜索结果', 'Lemma results')}>
      <div className="atlas-results-head">
        <span role="status">
          {tr('匹配引理与引用', 'Matching lemmas and references')} · {fmt(matches.size)}
        </span>
        <button type="button" aria-label={tr('关闭搜索结果', 'Close results')} onClick={clear}>
          <X size={18} />
        </button>
      </div>
      {items.map((n) => (
        <button key={n.id} type="button" data-lemma-id={n.id} onClick={() => pick(n)}>
          <span data-status={n.state}>{n.id}</span>
          {n.text !== n.id && <strong>{clean(n.text)}</strong>}
        </button>
      ))}
      {items.length < matches.size && (
        <button type="button" onClick={() => setLimit(limit + 30)}>
          {tr('显示更多', 'Show more')}
        </button>
      )}
      {!items.length && (
        <button type="button" onClick={clear}>
          {tr('清空搜索', 'Clear search')}
        </button>
      )}
    </div>
  )
}

// The main plot keeps its spatial layout. This small, layered view
// separates neighbours that project to the same few pixels or fall off screen.
function FlowSide({ depths, upstream, showFlow }) {
  const layers = []
  const points = new Map()
  for (const [n, depth] of depths) {
    layers[depth] ??= []
    layers[depth].push(n)
  }
  const span = layers.length - 1
  if (!span) return null
  const links = [],
    dots = []
  const sign = upstream ? -1 : 1
  for (const [depth, items] of layers.entries()) {
    const x = Math.round(155 + (sign * depth * 142) / span)
    const spacing = Math.min(28, 68 / Math.max(1, items.length - 1))
    for (const [index, n] of items.entries()) {
      const y = Math.round(44 + (index - (items.length - 1) / 2) * spacing)
      points.set(n, [x, y])
      if (depth) dots.push(`M${x} ${y}h.01`)
    }
  }
  for (const [n, at] of points) {
    for (const next of n.output) {
      if (!points.has(next)) continue
      const [x, y] = at,
        [u, v] = points.get(next)
      const m = (x + u) / 2
      links.push(`M${x} ${y}C${m} ${y} ${m} ${v} ${u} ${v}`)
    }
  }
  const lines = links.join('')
  return (
    <g className={upstream ? 'atlas-up' : 'atlas-down'} fill="none" stroke="currentColor">
      <path d={lines} opacity={links.length > 90 ? 0.31 : 0.68} strokeWidth={links.length > 90 ? 0.8 : 1.3} />
      {showFlow && links.length <= 90 && <MapFlow d={lines} x2={310} />}
      <path
        d={dots.join('')}
        strokeWidth={Math.max(3, Math.min(7, 104 / Math.max(...layers.map((l) => l.length))))}
        strokeLinecap="round"
      />
    </g>
  )
}

const PathDiagram = memo(function PathDiagram({ trace, showFlow = false }) {
  const up = trace.before.size - 1,
    down = trace.after.size - 1
  return (
    <div className="atlas-flow">
      <div className="atlas-flow-head">
        <span className="atlas-up">
          {tr('上游前提', 'Upstream')} <b>{fmt(up)}</b>
        </span>
        <ArrowRight size={14} style={{ visibility: up ? 'visible' : 'hidden' }} />
        <span>{tr('当前引理', 'Current')}</span>
        <ArrowRight size={14} style={{ visibility: down ? 'visible' : 'hidden' }} />
        <span className="atlas-down">
          {tr('下游引用', 'Downstream')} <b>{fmt(down)}</b>
        </span>
      </div>
      <svg viewBox="0 0 310 88" aria-hidden="true">
        <FlowSide depths={trace.before} upstream showFlow={showFlow} />
        <FlowSide depths={trace.after} showFlow={showFlow} />
        <circle cx="155" cy="44" r="10" fill="var(--atlas-surface)" stroke="var(--atlas-focus)" />
        <circle cx="155" cy="44" r="5" fill="var(--atlas-focus)" className="atlas-core" />
      </svg>
    </div>
  )
})

function Origin({ node, pick }) {
  if (!node.origin && !node.cuts?.length) return null
  const from = node.origin
  const text = from
    ? clean(from.text || from.id)
    : tr(`由此拆出 ${node.cuts.length} 条引理`, `${node.cuts.length} derived lemmas`)
  return (
    <div className="atlas-origin">
      <b>{tr('拆题关系', 'Decomposition')}</b>
      {from && pick ? (
        <button type="button" onClick={() => pick(from)}>
          {tr('查看原命题', 'See original')} <ArrowUpRight size={13} />
        </button>
      ) : (
        <span>
          {from && tr('来自 ', 'From ')}
          {text}
        </span>
      )}
    </div>
  )
}

function Hover({ hover, field, width, height }) {
  const {
    node,
    point: [x, y],
    before,
    after,
  } = hover
  const up = before.size - 1,
    down = after.size - 1
  return (
    <>
      <i className="atlas-ring" style={{ left: x, top: y }} />
      <div
        className="atlas-tooltip"
        role="tooltip"
        data-hover-id={node.id}
        data-upstream={up}
        data-downstream={down}
        data-side={hover.panel}
        data-dock={width < 720 ? (y < height / 2 ? 'bottom' : 'top') : undefined}
        data-short={height < 385}
      >
        <div className="atlas-tooltip-tag">
          <span data-status={node.state}>{labels[node.state]}</span>
          <strong>{caption(node, field)}</strong>
        </div>
        <p>{clean(node.text || node.id)}</p>
        {node.linked ? (
          <>
            <PathDiagram trace={hover} showFlow />
            <div className="atlas-direct">
              <span className="atlas-up">
                {tr('直接前提', 'Direct inputs')} {node.input.length}
              </span>
              <span className="atlas-down">
                {tr('直接引用', 'Direct uses')} {node.output.length}
              </span>
            </div>
          </>
        ) : (
          <div className="atlas-no-path">{tr('暂无依赖记录', 'No recorded dependencies')}</div>
        )}
        <Origin node={node} />
        <div className="atlas-hover-hint">
          <MousePointerClick size={14} />
          {tr('单击固定，查看引理详情', 'Click to pin and inspect')}
        </div>
      </div>
    </>
  )
}

function AtlasPlot({ graph, programs, query, setQuery, full, setFull, motion, openGap, updating }) {
  const [plot, width, height] = usePlotSize([0, 0])
  const canvas = useRef(null)
  const trails = useRef(null)
  const sparks = useRef(null)
  const preview = useRef(null)
  const engine = useRef(null)
  const savedCamera = useRef(null)
  const [edges, setEdges] = useState(true)
  const [scale, setScale] = useState(1)
  const [linkedOnly, setLinkedOnly] = useState(false)
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [deep, setDeep] = useState(false)
  const [hover, setHover] = useState(null)
  const [badges, setBadges] = useState([])
  const [route, setRoute] = useState(null)
  const [field, setField] = useState(null)
  const layout = useMemo(() => (width ? atlasLayout(graph, width, height) : null), [graph, width, height])
  const searching = !!query.trim()
  const restricted = linkedOnly && !searching
  const counts = restricted ? graph.connected : graph
  const matches = useMemo(
    () => searchAtlas(graph, query, query.trim() ? 'all' : filter, restricted),
    [graph, query, filter, restricted],
  )
  // A withdrawn selection should not reappear if the ID is later republished.
  if (selected && !graph.byId.has(selected)) {
    setSelected(null)
    setDeep(false)
  }
  const current = searching ? null : graph.byId.get(selected)
  const focus = useMemo(() => traceAtlas(current, deep), [current, deep])
  const fit = useMemo(() => fitFocus(layout, focus), [layout, focus])
  const minScale = fit ? +fit.min.toFixed(3) : 1
  const highlight = scale === 1 && !current && !searching ? field : null
  const view = useMemo(
    () => ({ matches, focus, fit, edges, deep, motion, full, searching, highlight, linkedOnly: restricted }),
    [matches, focus, fit, edges, deep, motion, full, searching, highlight, restricted],
  )
  const pick = (n, expand = false) => {
    setQuery('')
    setHover(null)
    setEdges(true)
    setDeep(expand)
    setFilter('all')
    if (!n.linked) setLinkedOnly(false)
    setSelected(n.id)
  }
  const dismiss = () => {
    setSelected(null)
    setHover(null)
    setQuery('')
    setDeep(false)
    setFilter('all')
    engine.current?.reset()
  }
  const clear = () => {
    dismiss()
    setLinkedOnly(false)
  }

  useLayoutEffect(() => {
    if (!layout) return
    setHover(null)
    setRoute(null)
    const scene = mountAtlas(
      {
        canvas: canvas.current,
        trails: trails.current,
        particles: sparks.current,
        preview: preview.current,
      },
      layout,
      view,
      {
        hover: setHover,
        badges: setBadges,
        route: setRoute,
        scale: setScale,
        pick: (n) => pick(n, true),
        clear: dismiss,
      },
      savedCamera.current,
    )
    engine.current = scene
    return () => {
      savedCamera.current = scene.snapshot()
      scene.destroy()
      engine.current = null
    }
  }, [layout])
  useLayoutEffect(() => {
    engine.current?.update(view)
  }, [view, layout])
  useLayoutEffect(() => {
    if (layout?.compact && focus && !full) {
      // Keep the panel reachable after picking a dot near the top of a short phone.
      plot.current.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [focus?.node.id, layout?.compact, full])
  useEffect(() => {
    const escape = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      if (query || selected) dismiss()
      else if (full) setFull(false)
      else if (scale !== 1 || filter !== 'all' || linkedOnly) clear()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [full, query, selected, filter, scale, linkedOnly])
  const names = topic
    ? { correlation: tr('全部引理', 'All lemmas'), external: labels.external }
    : { ...Object.fromEntries(programs), other: tr('其他方向', 'Other areas'), external: labels.external }
  const shortNames = { ...names }
  if (!topic) {
    if (width < 920) shortNames.grh = tr(width < 355 ? '黎曼' : '黎曼与素数', 'GRH')
    if (width < 500) shortNames.correlation = tr('二元加法', 'Additive')
    if (lang === 'en' && width < 650) {
      shortNames.foundation = 'Primes'
      shortNames.exceptions = 'Exceptions'
    }
  }
  const fullLabel = full ? tr('退出全屏', 'Exit full screen') : tr('全屏查看', 'Full screen')
  return (
    <section className="atlas" data-updating={updating} aria-label={tr('全站引理与依赖', 'Lemma atlas')}>
      <div className="atlas-header">
        <span className="atlas-count">
          <b>{fmt(counts.total)}</b> {tr('条引理', 'lemmas')}
          <i /> <b>{fmt(graph.links.length)}</b> {tr('条依赖', 'links')}
        </span>
        <div className="atlas-buttons">
          {graph.goal && (
            <button
              className="atlas-goal"
              type="button"
              aria-label={tr('追踪主命题', 'Trace conjecture')}
              title={tr('追踪主命题', 'Trace conjecture')}
              onClick={() => pick(graph.goal)}
            >
              <Target size={17} />
              <span>{tr('追踪主命题', 'Trace conjecture')}</span>
              <span className="atlas-short-goal" aria-hidden="true">
                {tr('主命题', 'Goal')}
              </span>
            </button>
          )}
          <button
            type="button"
            aria-pressed={restricted}
            className="atlas-linked"
            aria-label={tr('只看有路径', 'Connected only')}
            title={tr('只看有路径的引理', 'Show only lemmas with dependencies')}
            onClick={() => {
              clear()
              setLinkedOnly(!linkedOnly)
            }}
          >
            <GitFork size={16} />
            <span>{tr('只看有路径', 'Connected only')}</span>
          </button>
          <button
            type="button"
            aria-label={tr('依赖连线', 'Dependency links')}
            title={tr('全图背景连线，悬停仍可追踪路径', 'Background links. Hover paths remain visible.')}
            aria-pressed={edges}
            onClick={() => setEdges(!edges)}
          >
            <Waypoints size={17} />
            <span>{tr('依赖连线', 'Links')}</span>
          </button>
          <button type="button" title={fullLabel} aria-label={fullLabel} onClick={() => setFull(!full)}>
            {full ? <Shrink size={16} /> : <Expand size={16} />}
            <span>{fullLabel}</span>
          </button>
        </div>
      </div>
      <div
        className="atlas-plot"
        data-preview={!!hover}
        data-compact={layout?.compact}
        style={layout ? { '--atlas-panel-size': layout.panel + 'px' } : undefined}
        data-portrait={layout?.portrait}
        ref={plot}
      >
        <canvas
          ref={canvas}
          className="atlas-canvas"
          data-lemmas={graph.total}
          data-edges={graph.links.length}
          tabIndex={0}
          aria-label={tr(
            '全部引理，按斜杠搜索或用加减键缩放',
            'All lemmas. Press slash to search or plus and minus to zoom.',
          )}
          style={{ touchAction: full || scale > minScale ? 'none' : 'pan-y' }}
          onKeyDown={(e) => {
            if (e.key === '+' || e.key === '=') engine.current.zoom(1.8)
            if (e.key === '-') engine.current.zoom(1 / 1.8)
            if (e.key === '0') clear()
          }}
        />
        <div className="atlas-layers" aria-hidden="true">
          <canvas ref={preview} className="atlas-preview" hidden />
          <canvas ref={trails} className="atlas-motion" />
          <canvas ref={sparks} className="atlas-sparks" />
        </div>
        {scale === 1 && !current && layout && (
          <div className="atlas-fields">
            {layout.sectors.map((s) => (
              <button
                className="atlas-field"
                type="button"
                key={s.field}
                data-sector={s.field}
                style={s.label}
                title={names[s.field]}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setField(s.field)
                }}
                onPointerLeave={() => setField(null)}
                onFocus={() => setField(s.field)}
                onBlur={() => setField(null)}
                onClick={() => {
                  setHover(null)
                  setField(null)
                  engine.current.field(s)
                }}
              >
                <strong>{shortNames[s.field]}</strong>
                <span>{fmt(restricted ? s.linked : s.total)}</span>
                <ArrowUpRight size={13} />
              </button>
            ))}
          </div>
        )}
        {scale > 1 &&
          !current &&
          !searching &&
          badges.map(({ route: r, count, style, current: framed }) => {
            const description = groupCaption(names, r, count)
            return (
              <button
                key={r.field + '/' + r.id}
                type="button"
                className="atlas-route"
                data-route={r.id}
                data-sector={r.field}
                disabled={framed}
                style={style}
                title={description}
                aria-label={framed ? description : tr('查看路线 ', 'Inspect route ') + description}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') engine.current.indicate(r)
                }}
                onPointerLeave={() => engine.current.indicate(null)}
                onFocus={() => engine.current.indicate(r)}
                onBlur={() => engine.current?.indicate(null)}
                onClick={() => {
                  engine.current.indicate(null)
                  engine.current.field({ x: r.cx, y: r.cy, radius: r.radius })
                }}
              >
                <strong>{r.title}</strong>
                {style.maxWidth >= 150 && <span>{fmt(count)}</span>}
              </button>
            )
          })}
        {hover && !searching && (
          <Hover hover={hover} field={names[hover.node.field]} width={width} height={height} />
        )}
        {focus && (
          <Detail
            key={current.id}
            field={names[current.field]}
            compact={layout?.compact}
            short={height < 330}
            focus={focus}
            openGap={openGap}
            close={dismiss}
            pick={pick}
            deep={deep}
            toggle={() => {
              setEdges(true)
              setDeep(!deep)
            }}
          />
        )}
      </div>
      <div className="atlas-footer">
        <div className="atlas-key" role="group" aria-label={tr('按状态高亮', 'Highlight by status')}>
          {[
            ['proved', counts.proved],
            ['rest', counts.total - counts.proved],
            ['external', counts.external],
          ].map(
            ([id, count]) =>
              !!count && (
                <button
                  key={id}
                  type="button"
                  data-status={id}
                  aria-pressed={filter === id && !query}
                  onClick={() => {
                    dismiss()
                    setFilter(filter === id ? 'all' : id)
                  }}
                >
                  {labels[id]} <b>{fmt(count)}</b>
                </button>
              ),
          )}
        </div>
        <div className="atlas-tip" data-active={focus || matches || updating ? true : undefined}>
          {updating
            ? tr('地图更新中，当前显示上一版', 'Updating the map. Showing the previous version.')
            : focus
              ? tr('已聚焦', 'In focus') + ' · ' + fmt(focus.nodes.size)
              : matches
                ? tr('已高亮', 'Highlighted') + ' · ' + fmt(matches.size)
                : route
                  ? groupCaption(names, route)
                  : !topic && scale === 1
                    ? tr(
                        '大圈是研究方向，小圈是路线 · 双击放大',
                        'Outer circles group areas, inner circles group routes · Double-click to zoom',
                      )
                    : tr(
                        '点击路线名查看整组 · 悬停引理追踪依赖',
                        'Click a route name to frame the group · Hover a point to trace links',
                      )}
        </div>
        <div className="atlas-zoom">
          <button
            type="button"
            aria-label={tr('缩小', 'Zoom out')}
            onClick={() => engine.current.zoom(1 / 1.8)}
            disabled={scale <= minScale}
          >
            <Minus size={17} />
          </button>
          <span className="atlas-scale">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            aria-label={tr('放大', 'Zoom in')}
            onClick={() => engine.current.zoom(1.8)}
            disabled={scale >= maxZoom}
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            aria-label={tr('回到全图', 'Reset atlas')}
            title={tr('回到全图', 'Reset atlas')}
            onClick={clear}
          >
            <Crosshair size={17} />
          </button>
        </div>
      </div>
      {searching && <Matches key={query} matches={matches} clear={clear} pick={pick} />}
    </section>
  )
}

// Let the publisher finish a 5s cycle. If the edge cached an incomplete
// overview, allow its 30s TTL to expire and one stale-while-updating response.
// Spread the checks across clients and stop until another map loads.
const publicationDelays = [6000, 30000, 6000]

function usePublicationCheck(ready, waiting, active, refresh) {
  const [attempt, setAttempt] = useState(publicationDelays.length)
  const delay = publicationDelays[attempt]
  useEffect(() => {
    if (ready) {
      setAttempt(0)
      return
    }
    if (!waiting || !active || !delay) return
    let timer
    function schedule() {
      clearTimeout(timer)
      if (document.hidden) return
      timer = setTimeout(
        () => {
          setAttempt((n) => n + 1)
          refresh({ cancelRefetch: false })
        },
        delay + Math.random() * 3000,
      )
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [ready, waiting, active, delay, refresh])
}

export function LemmaAtlas({ overviewQuery, programs, visible, openGuide, ...props }) {
  const { data: overview, dataUpdatedAt, refetch: refresh } = overviewQuery
  const [progress, setProgress] = useState(null)
  const [published, setPublished] = useState(null)
  // On first load the verified CDN baseline plus an insertion patch is usable.
  // Once the reader has a map, wait for a complete CDN release before switching.
  const offered = topic ? null : atlasDescriptor(overview)
  const atlas = published && offered?.delta && published.delta !== offered.delta ? null : offered
  const { data, error, isError, refetch, isFetching } = useQuery({
    queryKey: [
      'atlas',
      topic,
      lang,
      overview.catalogue_revision,
      overview.counts.published,
      overview.counts.accepted,
      atlas,
    ],
    // A transient failure can recover on the next successful overview, even
    // when it advertises the same files. Never retry repeatedly on one poll.
    enabled: ({ state }) => {
      if (!visible) return false
      if (topic) return true
      if (!atlas) return false
      if (state.status !== 'error') return true
      return (
        (published !== null || state.error instanceof AtlasDeltaError) && state.errorUpdatedAt < dataUpdatedAt
      )
    },
    queryFn: ({ signal }) =>
      loadAtlas({
        topic,
        lang,
        atlas,
        counts: overview.counts,
        signal,
        onProgress: (a, b) => setProgress([a, b]),
      }),
    staleTime: topic ? 120000 : Infinity,
    retry: (attempt, error) => !!topic && attempt === 0 && error instanceof AtlasVersionError,
  })
  const candidate = useMemo(() => {
    if (!data) return null
    const routes = new Map((overview.tracks || []).map((t) => [t.id, localize(t.title, lang)]))
    routes.set('__goal', tr('强哥德巴赫猜想', 'Strong Goldbach'))
    routes.set('__core', tr('核心主干引理', 'Core lemmas'))
    routes.set('default', tr('未分类路线', 'Unclassified'))
    for (const [k, title] of programs) routes.set('program-' + k, title)
    return { graph: atlasGraph(data, programs, routes, !topic), programs, delta: atlas?.delta }
  }, [data, programs, overview.tracks, atlas?.delta])
  // Commit the graph with its own counts, labels and proof states. A failed
  // or cancelled request must never replace it with a partially updated map.
  useLayoutEffect(() => {
    if (!topic && candidate) setPublished(candidate)
  }, [candidate])
  const unavailable = !topic && (!atlas || !globalThis.crypto?.subtle)
  const waitingForRelease = !topic && !candidate && (!atlas || isError)
  usePublicationCheck(
    !!candidate,
    waitingForRelease,
    visible && !overviewQuery.isFetching && !isFetching,
    refresh,
  )
  const displayed = candidate ?? published
  if (displayed)
    return (
      <AtlasPlot graph={displayed.graph} programs={displayed.programs} updating={!candidate} {...props} />
    )

  if (unavailable || (isError && !isFetching)) {
    const waiting = unavailable || error instanceof AtlasDeltaError
    const message = topic
      ? tr('引理清单暂时无法同步。', 'The catalogue could not be synced.')
      : !globalThis.crypto?.subtle
        ? tr('请使用 HTTPS 打开页面以验证地图文件。', 'Open this page over HTTPS to verify the map files.')
        : waiting
          ? tr('引理地图暂时不可用，请稍后再看。', 'The lemma map is unavailable. Please check back shortly.')
          : tr('引理地图加载失败，请稍后重试。', 'The lemma map could not be loaded. Please try again later.')
    return (
      <div className="atlas atlas-loading" role="alert">
        <Scan size={32} aria-hidden="true" />
        <span>{message}</span>
        <button type="button" onClick={waiting ? openGuide : () => refetch()}>
          {waiting ? tr('查看路线导览', 'Browse routes') : tr('重试', 'Retry')}
        </button>
      </div>
    )
  }
  return (
    <div className="atlas atlas-loading" role="status">
      <Scan size={32} />
      <span>
        {tr('正在载入引理全图', 'Loading the lemma atlas')}{' '}
        {progress ? progress.map(fmt).join(' / ') : fmt(overview.counts.published)}
      </span>
    </div>
  )
}
