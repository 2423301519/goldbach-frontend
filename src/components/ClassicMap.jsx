import '../css/classic-map.css'
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { group } from 'd3'
import { lang, locale, strings, topic, tr } from '../js/config.mjs'
import { routeChains, routeDepths } from '../js/route-graph.mjs'
import { Formula } from './Common'

const palette = { foundation: '#a0c6a1', grh: '#9ab9d7', correlation: '#ebc883', exceptions: '#c4acd7' }
const directionKey = 'goldbach-map-direction'
const narrow = window.matchMedia('(max-width: 640px)')
const wide = window.matchMedia('(min-width: 2400px)')

function subscribeWidth(notify) {
  for (const query of [narrow, wide]) query.addEventListener('change', notify)
  return () => {
    for (const query of [narrow, wide]) query.removeEventListener('change', notify)
  }
}
function savedDirection() {
  try {
    const value = localStorage.getItem(directionKey)
    if (value === 'vertical' || value === 'horizontal') return value
  } catch {}
  return null
}

function ProgramButtons({ model, programs, program, select }) {
  // These buttons filter route groups. A program of the same name in
  // program_counts can refer to a single route instead of the whole area.
  return (
    <div className="map-programs" role="group" aria-label={tr('研究方向', 'Research areas')}>
      {[...programs].map(([id, title]) => {
        let total = 0,
          verified = 0,
          active = 0
        for (const track of model.tracks) {
          const counts = track.groups[id]
          total += counts?.total || 0
          verified += counts?.verified || 0
          active += counts?.progress || 0
        }
        return (
          <button
            key={id}
            type="button"
            data-program={id}
            aria-pressed={program === id}
            title={strings.programCount(verified, total) + ' · ' + active + tr(' 进行中', ' in progress')}
            className={'map-program-button' + (active ? ' route-active' : '')}
            style={{ '--program-tint': palette[id] }}
            onClick={() => select(program === id ? '' : id)}
          >
            <Formula as="strong" className="program-name">
              {title}
            </Formula>
          </button>
        )
      })}
    </div>
  )
}

function Goal({ title, total, model }) {
  return (
    <div className="rm-board-header">
      <div id="rm-goal" className="rm-goal">
        {topic ? (
          <Formula as="strong">{title}</Formula>
        ) : (
          <>
            <button type="button" data-goal="1" className="goal-main">
              <strong>
                {tr(
                  '强哥德巴赫猜想 · 每个偶数 n ≥ 4 可表为 p + q',
                  'Strong Goldbach conjecture · every even n ≥ 4 is p + q',
                )}
              </strong>
              <small>
                {model.tracks.length} {tr('条研究路线', 'research routes')} · {total.toLocaleString(locale)}{' '}
                {tr('条命题', 'statements')}
              </small>
            </button>
            <button type="button" className="goal-core" data-enter="__core">
              {tr('核心主干引理', 'Core lemmas')} ({model.core.total}) ↗
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function viewLabel(total) {
  return tr('查看 ' + total + ' 条引理', 'View ' + total + (total === 1 ? ' lemma' : ' lemmas')) + ' →'
}

function FocusBar({ model, track, follow, chain, toggle, clear }) {
  function neighbors(ids) {
    return (
      ids.length > 0 && (
        <span>
          {ids.slice(0, 3).map((id, i) => (
            <span key={id}>
              {i > 0 && tr('、', ', ')}
              <Formula
                as="button"
                type="button"
                className="flow-focus"
                data-focus={id}
                onClick={() => follow(id)}
              >
                {model.byId.get(id).title[lang] || id}
              </Formula>
            </span>
          ))}
          {ids.length > 3 && tr(' 等 ' + ids.length + ' 条', ' (' + ids.length + ' total)')}
        </span>
      )
    )
  }
  return (
    <div id="map-focusbar" className="rm-focusbar">
      <div className="focus-inner">
        <div className="focus-copy">
          <div className="flowline">
            {neighbors(track.upstream)}
            {track.upstream.length > 0 && ' → '}
            <b>
              {tr('当前路线 · ', 'Current route · ')}
              <Formula>{track.title[lang] || track.id}</Formula>
            </b>
            {track.feeds.length > 0 && ' → '}
            {neighbors(track.feeds)}
          </div>
        </div>
        <div className="focus-actions">
          <button type="button" id="chain-toggle" aria-pressed={chain} onClick={toggle}>
            {chain ? tr('显示全部路线', 'Show all routes') : tr('仅看相关链路', 'Related routes only')}
          </button>
          <button type="button" data-enter={track.id} className="primary">
            {viewLabel(track.counts.total)}
          </button>
          <button type="button" id="clear-focus" onClick={clear}>
            {tr('取消聚焦', 'Clear focus')}
          </button>
        </div>
      </div>
    </div>
  )
}

// Draw from the output edge of the source card, with a short straight
// segment at the destination to keep the arrowhead perpendicular to it.
function connector(from, to, horizontal) {
  const x = from.left + from.width / 2,
    y = from.top + from.height / 2
  const u = to.left + to.width / 2,
    v = to.top + to.height / 2
  if (horizontal) {
    const start = from.right,
      end = to.left - 2
    const bend = end - Math.min(12, Math.max(6, (end - start) * 0.22))
    const dx = Math.max(8, (bend - start) / 2)
    return `M${start} ${y} C${start + dx} ${y},${bend - dx} ${v},${bend} ${v} L${end} ${v}`
  }
  const start = from.top,
    end = to.bottom + 2
  const bend = end + Math.min(12, Math.max(6, (start - end) * 0.22))
  const dy = Math.max(10, (start - bend) / 2)
  return `M${x} ${start} C${x} ${start - dy},${u} ${bend + dy},${u} ${bend} L${u} ${end}`
}

function Connections({ layers, horizontal, chains }) {
  const svg = useRef(null)
  const [paths, setPaths] = useState({ edges: [] })
  useLayoutEffect(() => {
    const host = svg.current.parentElement
    const cards = [...host.querySelectorAll('[data-track]')]
    function measure() {
      if (!host.clientWidth) return
      const nodes = new Map(cards.map((el) => [el.dataset.track, el.getBoundingClientRect()]))
      const edges = []
      for (const [, tracks] of layers)
        for (const { id, feeds } of tracks) {
          for (const next of feeds) {
            if (!nodes.has(next)) continue
            edges.push({ from: id, to: next, d: connector(nodes.get(id), nodes.get(next), horizontal) })
          }
        }
      const rect = svg.current.getBoundingClientRect()
      setPaths({ edges, viewBox: [rect.left, rect.top, rect.width, rect.height].join(' ') })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    for (const card of cards) observer.observe(card)
    measure()
    return () => observer.disconnect()
  }, [layers, horizontal])
  return (
    <svg
      ref={svg}
      id="rm-board-svg"
      className={'rm-board-svg' + (chains ? ' has-active' : '')}
      aria-hidden="true"
      viewBox={paths.viewBox}
    >
      <defs>
        {['mint', 'gold'].map((color) => (
          <marker
            key={color}
            id={'arr-' + color}
            viewBox="0 0 8 8"
            refX="8"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M0 0L8 4L0 8Z" fill={color === 'mint' ? '#a0c6a1' : '#e3c580'} />
          </marker>
        ))}
      </defs>
      {paths.edges.map(({ from, to, d }) => {
        const up = chains?.up.has(from) && chains.up.has(to)
        const down = chains?.down.has(from) && chains.down.has(to)
        return (
          <path
            key={from + ':' + to}
            data-from={from}
            data-to={to}
            className={down ? 'on on-down' : up ? 'on' : ''}
            d={d}
          />
        )
      })}
    </svg>
  )
}

function RouteCard({ track, program, compact, selected, dim, choose, hover, enter }) {
  const { id, title, description, groups } = track
  const counts = program ? groups[program] : track.counts
  const { total, verified = 0, open_target = 0 } = counts
  const area = Object.keys(groups).sort((a, b) => groups[b].total - groups[a].total)[0]
  const style = { '--c': palette[area] || palette.foundation }
  const classes =
    'track ' + (compact ? 'compact' : 'full') + (selected ? ' selected' : '') + (dim ? ' dim' : '')
  return (
    <div
      className={classes}
      data-track={id}
      style={style}
      onMouseEnter={() => hover(id)}
      onMouseLeave={() => hover(null)}
    >
      <button
        type="button"
        className="track-main"
        aria-pressed={selected}
        title={description[lang]}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) hover(id)
        }}
        onBlur={() => hover(null)}
        onClick={(e) => choose(id, e.currentTarget)}
        onDoubleClick={() => enter(id)}
      >
        <span className="track-title">
          <Formula as="strong">{title[lang] || id}</Formula>
          {open_target > 0 && (
            <span className="target-badge">
              {open_target} {tr('待突破', open_target === 1 ? 'open target' : 'open targets')}
            </span>
          )}
        </span>
        {!compact && <Formula className="description">{description[lang]}</Formula>}
        <span className="stats">
          {tr('已核验 / 全部', 'Verified / Total')} · {verified} / {total}
        </span>
        <span className="bar" aria-hidden="true">
          <i style={{ width: (100 * verified) / total + '%' }} />
        </span>
      </button>
      <button type="button" className="enter-small" data-enter={id}>
        {viewLabel(track.counts.total)}
      </button>
    </div>
  )
}

export default function ClassicMap({
  model,
  filters,
  visible,
  programs,
  program,
  select,
  title,
  total,
  selected,
  choose,
  chain,
  setChain,
  enter,
}) {
  const board = useRef(null)
  const anchor = useRef(null)
  const [hover, setHover] = useState(null)
  const [compact, setCompact] = useState(true)
  const [direction, setDirection] = useState(savedDirection)
  const horizontal = useSyncExternalStore(
    subscribeWidth,
    () => !narrow.matches && (direction ? direction === 'horizontal' : wide.matches),
  )
  function orient(value) {
    setDirection(value)
    try {
      localStorage.setItem(directionKey, value)
    } catch {}
  }
  const focused = visible.find((t) => t.id === selected)
  const active = focused?.id || visible.find((t) => t.id === hover)?.id
  const chains = useMemo(() => active && routeChains(model, active), [model, active])
  const subset = chain && focused ? chains : null
  const layers = useMemo(() => {
    const depths = routeDepths(model)
    const tracks = subset ? visible.filter((t) => subset.up.has(t.id) || subset.down.has(t.id)) : visible
    const grouped = group(tracks, (t) => depths.get(t.id))
    for (const cards of grouped.values())
      cards.sort(
        (a, b) =>
          Number(b.id.startsWith('frontier-')) - Number(a.id.startsWith('frontier-')) ||
          a.title[lang].localeCompare(b.title[lang], locale),
      )
    return [...grouped].sort(([a], [b]) => a - b)
  }, [model, visible, subset])
  const focus = (id, button) => {
    // Keep the card under the pointer when the focus bar appears, so
    // the second click of a double-click still hits the same button.
    if (button && id !== selected) anchor.current = { button, top: button.getBoundingClientRect().top }
    setHover(null)
    choose(id)
  }
  useLayoutEffect(() => {
    if (!anchor.current) return
    const { button, top } = anchor.current
    anchor.current = null
    if (button.isConnected) {
      const delta = button.getBoundingClientRect().top - top
      if (Math.abs(delta) > 0.5) window.scrollBy({ top: delta, behavior: 'instant' })
    }
  }, [selected])
  function reveal(id) {
    requestAnimationFrame(() =>
      board.current
        ?.querySelector('[data-track="' + CSS.escape(id) + '"]')
        ?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }),
    )
  }
  return (
    <div className="rm-classic">
      <div className="rm-classic-tools rm-tools">
        <ProgramButtons model={model} programs={programs} program={program} select={select} />
        {filters}
        <div className="rm-segments rm-direction" role="group" aria-label={tr('排列方向', 'Orientation')}>
          {['vertical', 'horizontal'].map((value) => (
            <button
              type="button"
              key={value}
              data-direction={value}
              className={horizontal === (value === 'horizontal') ? 'active' : ''}
              aria-pressed={horizontal === (value === 'horizontal')}
              onClick={() => orient(value)}
            >
              {value === 'vertical' ? tr('纵向', 'Vertical') : tr('横向', 'Horizontal')}
            </button>
          ))}
        </div>
        <div className="rm-segments" role="group" aria-label={tr('卡片内容', 'Card detail')}>
          <button
            type="button"
            data-cards="compact"
            className={compact ? 'active' : ''}
            aria-pressed={compact}
            onClick={() => setCompact(true)}
          >
            {tr('精简', 'Compact')}
          </button>
          <button
            type="button"
            data-cards="full"
            className={!compact ? 'active' : ''}
            aria-pressed={!compact}
            onClick={() => setCompact(false)}
          >
            {tr('完整', 'Full')}
          </button>
        </div>
      </div>
      {focused && (
        <FocusBar
          model={model}
          track={focused}
          chain={chain}
          clear={() => focus(null)}
          toggle={() => {
            setChain(!chain)
            reveal(focused.id)
          }}
          follow={(id) => {
            focus(id)
            reveal(id)
          }}
        />
      )}
      <div className="rm-board-frame">
        <section
          id="rm-board"
          ref={board}
          className={
            'rm-board' + (horizontal ? ' horizontal' : '') + (horizontal && subset ? ' chain-horizontal' : '')
          }
          onClick={(e) => {
            if (focused && !e.target.closest('button,.track')) focus(null)
          }}
        >
          <Connections layers={layers} horizontal={horizontal} chains={chains} />
          <Goal title={title} total={total} model={model} />
          <div id="rm-levels" className="rm-levels">
            {layers.map(([depth, tracks]) => (
              <section key={depth} className="level" data-depth={depth}>
                <h3>
                  {tr('第 ' + (depth + 1) + ' 层', 'Layer ' + (depth + 1))} ·{' '}
                  {depth === 0
                    ? tr('无已登记的下游路线', 'No listed downstream routes')
                    : tr('研究链长度 ', 'Research chain length ') + depth}
                </h3>
                <div className={'grid count-' + Math.min(4, tracks.length)}>
                  {tracks.map((track) => (
                    <RouteCard
                      key={track.id}
                      track={track}
                      program={program}
                      compact={compact}
                      selected={selected === track.id}
                      dim={chains && !chains.up.has(track.id) && !chains.down.has(track.id)}
                      choose={focus}
                      hover={setHover}
                      enter={enter}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
