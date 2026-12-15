import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { arc, easeCubicOut, interpolateNumber, select, zoom, zoomIdentity, zoomTransform } from 'd3'
import { ArrowRight, Maximize, Minus, Plus, Waypoints } from 'lucide-react'
import { lang, tr } from '../js/config.mjs'
import { branchPaths, chainOf, layoutNetwork } from '../js/route-graph.mjs'
import { Formula } from './Common'

export function usePlotSize(initial = [900, 520]) {
  const ref = useRef(null)
  const [size, setSize] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    const measure = () => {
      const w = el.clientWidth,
        h = el.clientHeight
      if (w && h) setSize((prev) => (prev[0] === w && prev[1] === h ? prev : [w, h]))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, ...size]
}

const ring = arc().innerRadius(62).outerRadius(67).cornerRadius(3)
const circle = Math.PI * 2
const fill = (pct) => ring({ startAngle: 0, endAngle: (circle * pct) / 100 })

export function VerificationRing({ counts, motion }) {
  const path = useRef(null)
  const last = useRef(0)
  useLayoutEffect(() => {
    const target = select(path.current)
    const percent = interpolateNumber(last.current, counts.pct)
    if (motion) {
      target
        .transition()
        .duration(680)
        .ease(easeCubicOut)
        .attrTween('d', () => (t) => {
          last.current = percent(t)
          return fill(last.current)
        })
    } else {
      target.attr('d', fill(counts.pct))
      last.current = counts.pct
    }
    return () => target.interrupt()
  }, [counts.pct, motion])
  return (
    <div className="rm-dial">
      <svg viewBox="-78 -78 156 156" aria-hidden="true">
        <circle r="73" strokeDasharray="1 3.59" stroke="currentColor" fill="none" opacity=".55" />
        <path d={fill(100)} fill="var(--dial-track)" />
        <path fill="currentColor" ref={path} />
      </svg>
      <b>
        {counts.pct < 100 ? Math.floor(counts.pct) : 100}
        <small>%</small>
      </b>
      <span>{tr('已核验引理', 'Verified lemmas')}</span>
      <strong>
        {counts.verified} / {counts.total}
      </strong>
    </div>
  )
}

export function Connectors({ ids, incoming, active }) {
  const marker = incoming ? 'rm-in-tip' : 'rm-out-tip'
  return (
    <svg viewBox="0 0 100 300" preserveAspectRatio="none" className="rm-connectors" aria-hidden="true">
      <defs>
        <marker
          id={marker}
          viewBox="0 0 9 9"
          refX="8"
          refY="4.5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M0 0 L9 4.5 L0 9 Z" fill="currentColor" stroke="none" />
        </marker>
      </defs>
      {branchPaths(ids, incoming).map(({ id, d }, i) => (
        <g
          key={id}
          opacity={active && active !== id ? 0.18 : 1}
          style={{ '--delay': (incoming ? i * 0.45 : i * 0.45 + 1.25) + 's' }}
        >
          <path
            d={d}
            vectorEffect="non-scaling-stroke"
            strokeWidth={active === id ? 2.6 : 1.5}
            markerEnd={'url(#' + marker + ')'}
          />
          <path d={d} pathLength="1" className="rm-pulse" vectorEffect="non-scaling-stroke" />
        </g>
      ))}
    </svg>
  )
}

const name = (n) => n.track.title[lang] || n.id

// Label the focus and the largest nearby nodes first. More titles fit as the
// user zooms in. Every full title is also available in the directory.
function labelsFor(nodes, active, related, scale, width, height) {
  const candidates = active ? nodes.filter((n) => related.has(n.id)) : [...nodes]
  const occupied = candidates.map((n) => ({ x: n.x, y: n.y, w: n.r + 2, h: n.r + 2 }))
  candidates.sort((a, b) => Number(b.id === active) - Number(a.id === active) || b.r - a.r)
  const labels = []
  for (const n of candidates) {
    const title = name(n)
    const limit = (lang === 'zh' ? 11 : 21) + (n.id === active ? 6 : 0)
    const text = title.length > limit ? title.slice(0, limit) + '…' : title
    const w = Array.from(text).reduce((sum, c) => sum + (c.charCodeAt(0) < 128 ? 4.3 : 7), 6) / scale
    const h = 10 / scale
    const cx = Math.max(w + 3, Math.min(n.x, width - w - 3))
    const dy = n.r + h + 4 / scale
    const dx = n.r + w + 4 / scale
    const positions = [
      [cx, n.y + dy],
      [cx, n.y - dy],
      [n.x + dx, n.y],
      [n.x - dx, n.y],
    ].filter(([x, y]) => x >= w && x <= width - w && y >= h && y <= height - h)
    const clear = positions.find(
      ([x, y]) => !occupied.some((r) => Math.abs(x - r.x) < w + r.w && Math.abs(y - r.y) < h + r.h),
    )
    const position = clear || (n.id === active && positions[0])
    if (position) {
      const [x, y] = position
      occupied.push({ x, y, w, h })
      labels.push({ x, y, id: n.id, text })
    }
    if (labels.length >= 10 * scale) break
  }
  return labels
}

export function NetworkGraph({ model, visible, selected, choose, inspect, chain, setChain, motion }) {
  const [holder, width, height] = usePlotSize([0, 0])
  const surface = useRef(null)
  const graph = useRef(null)
  const zoomer = useRef(null)
  const [scale, setScale] = useState(1)
  const [hover, setHover] = useState(null)
  const routes = useMemo(() => {
    if (!chain || !selected) return visible
    const reachable = chainOf(model, selected)
    return visible.filter((t) => reachable.has(t.id))
  }, [chain, selected, model, visible])
  const { nodes, links } = useMemo(
    () => (width ? layoutNetwork(routes, width, height) : { nodes: [], links: [] }),
    [routes, width, height],
  )
  const routeIds = routes.map((t) => t.id).join(',')
  const current = model.byId.get(hover || selected)
  const related = new Set(current ? [current.id, ...current.feeds, ...current.upstream] : [])
  const labels = labelsFor(nodes, current?.id, related, scale, width, height)
  useLayoutEffect(() => {
    if (!width) return
    const svg = select(surface.current)
    const layer = select(graph.current)
    const behavior = zoom()
      .extent([
        [0, 0],
        [width, height],
      ])
      .translateExtent([
        [0, 0],
        [width, height],
      ])
      .scaleExtent([1, 4])
      .filter((e) => {
        if (e.type === 'touchstart') return zoomTransform(surface.current).k > 1 || e.touches.length > 1
        return e.type === 'wheel' ? e.ctrlKey || e.metaKey : !e.button
      })
      .on('zoom', ({ transform }) => {
        layer.attr('transform', transform)
        setScale(transform.k)
      })
    zoomer.current = behavior
    svg.call(behavior).on('dblclick.zoom', null).call(behavior.transform, zoomIdentity)
    return () => {
      svg.interrupt().on('.zoom', null)
    }
  }, [width, height, chain, routeIds])
  function resize(factor) {
    const svg = select(surface.current).interrupt()
    const target = motion ? svg.transition().duration(320) : svg
    if (factor) target.call(zoomer.current.scaleBy, factor)
    else target.call(zoomer.current.transform, zoomIdentity)
  }
  const emphasis = current?.id
  return (
    <section className="rm-network" aria-label={tr('路线关系全景图', 'Route network')}>
      <div className="rm-chart-tools">
        <span>
          {nodes.length} {tr('条路线', 'routes')} · {links.length} {tr('条关联', 'links')}
        </span>
        <div className="rm-zoom-buttons">
          <button
            type="button"
            aria-label={tr('放大', 'Zoom in')}
            disabled={scale >= 4}
            onClick={() => resize(1.4)}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            aria-label={tr('缩小', 'Zoom out')}
            disabled={scale <= 1}
            onClick={() => resize(1 / 1.4)}
          >
            <Minus size={16} />
          </button>
          <button type="button" aria-label={tr('复位', 'Reset view')} onClick={() => resize(0)}>
            <Maximize size={15} />
          </button>
        </div>
        <button
          type="button"
          id="chain-toggle"
          disabled={!selected}
          aria-pressed={chain}
          onClick={() => {
            setHover(null)
            setChain(!chain)
          }}
        >
          <Waypoints size={16} />
          {chain ? tr('显示全部路线', 'Show all routes') : tr('仅看相关链路', 'Related routes only')}
        </button>
      </div>
      <div className="rm-network-plot" id="rm-board" ref={holder}>
        <svg
          className="rm-plot"
          ref={surface}
          width="100%"
          height="100%"
          aria-label={tr('点选路线查看关联', 'Select a route to see connections')}
          style={{ touchAction: scale > 1 ? 'none' : 'pan-y' }}
        >
          <defs>
            {['upstream', 'gold'].map((tone) => (
              <marker
                key={tone}
                id={'rm-arrow-' + tone}
                viewBox="0 0 8 8"
                refX="8"
                refY="4"
                markerWidth="5"
                markerHeight="5"
                orient="auto"
              >
                <path d="M0 0L8 4L0 8Z" fill={'var(--' + tone + ')'} />
              </marker>
            ))}
          </defs>
          <g ref={graph}>
            {links.map(({ source: a, target: b }) => {
              const color = a.id === emphasis ? 'gold' : b.id === emphasis ? 'upstream' : null
              const gap = (b.r + 2) / (Math.hypot(a.x - b.x, a.y - b.y) || 1)
              const ends = { x1: a.x, y1: a.y, x2: b.x + (a.x - b.x) * gap, y2: b.y + (a.y - b.y) * gap }
              return (
                <g key={a.id + '>' + b.id} pointerEvents="none">
                  <line
                    data-from={a.id}
                    data-to={b.id}
                    {...ends}
                    className={color ? 'is-linked' : ''}
                    markerEnd={color ? 'url(#rm-arrow-' + color + ')' : undefined}
                    stroke={color ? 'var(--' + color + ')' : 'var(--route-edge)'}
                    opacity={color ? 0.94 : emphasis ? 0.07 : 0.23}
                  />
                  {color && motion && (
                    <line
                      {...ends}
                      pathLength="1"
                      className="rm-pulse"
                      style={{ '--delay': -(a.index % 7) * 0.4 + 's', '--tone': 'var(--' + color + ')' }}
                    />
                  )}
                </g>
              )
            })}
            {nodes.map((n) => {
              const active = emphasis === n.id
              return (
                <g
                  key={n.id}
                  data-track={n.id}
                  tabIndex={0}
                  role="button"
                  aria-label={name(n)}
                  transform={`translate(${n.x},${n.y})`}
                  opacity={emphasis && !related.has(n.id) ? 0.26 : 1}
                  style={{ '--delay': (n.index % 11) * 26 + 'ms' }}
                  className={'rm-star' + (active ? ' is-active' : '')}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible')) setHover(n.id)
                  }}
                  onBlur={() => setHover(null)}
                  onClick={() => {
                    setHover(null)
                    choose(n.id)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      choose(n.id)
                    }
                  }}
                >
                  <title>{name(n)}</title>
                  <circle r={Math.max(10, n.r + 2)} fill="transparent" />
                  {active && <circle r={n.r + 6} stroke="var(--gold)" fill="none" className="rm-halo" />}
                  <circle
                    r={n.r}
                    fill={n.track.counts.open_target ? 'var(--gold)' : 'var(--mint)'}
                    stroke="var(--route-outline)"
                    strokeWidth="1.5"
                  />
                </g>
              )
            })}
            {labels.map(({ id, x, y, text }) => (
              <text
                key={id}
                className={id === emphasis ? 'is-active' : undefined}
                x={x}
                y={y}
                fontSize={13 / scale}
                strokeWidth={4 / scale}
                dy=".32em"
                textAnchor="middle"
              >
                {text}
              </text>
            ))}
          </g>
        </svg>
        <div className="rm-network-key">
          <span>{tr('有待突破目标', 'Open targets')}</span>
          {tr('圆越大，引理越多', 'Size shows lemma count')}
        </div>
      </div>
      <div className="rm-network-caption">
        {current ? (
          <>
            <div>
              <Formula as="strong">{current.title[lang]}</Formula>
              <p>
                <span>
                  {tr('上游', 'Upstream')} {current.upstream.length}
                </span>{' '}
                ·{' '}
                <span>
                  {tr('下游', 'Downstream')} {current.feeds.length}
                </span>
              </p>
            </div>
            <button type="button" className="rm-light-btn" onClick={() => inspect(current.id)}>
              {tr('查看这条路线', 'Inspect route')}
              <ArrowRight size={16} />
            </button>
          </>
        ) : (
          tr('选一个圆点，查看它和其他路线的关系。', 'Select a dot to explore its connections.')
        )}
      </div>
    </section>
  )
}
