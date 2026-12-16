import { useMemo, useState } from 'react'
import { arc, linkHorizontal, linkVertical, range } from 'd3'
import {
  ArrowRight,
  ArrowUpRight,
  ChartSpline,
  ChevronRight,
  Combine,
  Flag,
  Layers3,
  RefreshCw,
  ScanSearch,
  Sigma,
  Target,
} from 'lucide-react'
import { locale, tr } from '../js/config.mjs'
import { usePlotSize } from './RouteGraph'
import { MapFlow } from './MapFlow'

const fields = {
  foundation: [Sigma, tr('每个素数在求和中有多重要？', 'How much does each prime contribute?')],
  grh: [ChartSpline, tr('素数在不同区间如何分布？', 'Where do primes occur?')],
  correlation: [Combine, tr('有多少对素数能凑成同一个偶数？', 'How many prime pairs give the same sum?')],
  exceptions: [ScanSearch, tr('哪些偶数可能找不到配对？', 'Can we rule out every exception?')],
}

const TAU = 2 * Math.PI
const pairs = [
  [5, 23],
  [13, 29],
  [7, 11],
  [17, 43],
  [31, 41],
]
const dial = arc().innerRadius(88).outerRadius(90).cornerRadius(1)

function CompassRose() {
  return (
    <svg className="rm-rose" viewBox="-120 -120 240 240" fill="none" aria-hidden="true">
      <circle r="115" stroke="currentColor" opacity=".22" />
      <circle r="98" stroke="currentColor" opacity=".45" />
      {range(96).map((i) => (
        <path
          key={i}
          d={i % 8 ? 'M0 -104v3' : 'M0 -111v10'}
          transform={`rotate(${i * 3.75})`}
          stroke="currentColor"
          strokeWidth={i % 8 ? 0.75 : 1.2}
          opacity={i % 8 ? 0.42 : 0.85}
        />
      ))}
      <g className="rm-orbit">
        {range(4).map((i) => (
          <g key={i} transform={`rotate(${i * 90})`}>
            <path fill="currentColor" d={dial({ startAngle: 0.08, endAngle: TAU / 4 - 0.08 })} />
            <circle r="2.6" cy="-89" fill="currentColor" />
          </g>
        ))}
      </g>
    </svg>
  )
}

// Each thread is one route in that field. A route may belong to more than one field.
function Bundle({ x, y, cx, cy, radius, narrow, count, index }) {
  const lines = useMemo(() => {
    const curve = narrow ? linkVertical() : linkHorizontal()
    const dx = Math.sign(x - cx),
      dy = Math.sign(y - cy)
    const point = (offset) => {
      const angle = (narrow ? 1.08 : 0.62) + offset * 0.43
      const source = narrow ? [x + offset * 11, y - dy * 23] : [x - dx * 30, y - dy * offset * 15]
      return {
        source,
        target: [cx + dx * radius * Math.cos(angle), cy + dy * radius * Math.sin(angle)],
      }
    }
    const center = point(0)
    return {
      strands: range(count).map((i) => curve(point(((i + 0.5) * 2) / count - 1))),
      center: curve(center),
      source: center.source,
      target: center.target,
    }
  }, [x, y, cx, cy, radius, narrow, count])
  return (
    <g className="rm-bundle">
      <g strokeOpacity={Math.min(0.42, 6 / count)}>
        {lines.strands.map((d, i) => (
          <path d={d} strokeWidth=".8" key={i} />
        ))}
      </g>
      <path d={lines.center} opacity=".75" strokeWidth="1.4" />
      <MapFlow
        d={lines.center}
        x1={lines.source[0]}
        y1={lines.source[1]}
        x2={lines.target[0]}
        y2={lines.target[1]}
        color="var(--tone)"
        phase={index * 1.27}
      />
    </g>
  )
}

function DirectionMap({ areas, choose }) {
  const [holder, width, height] = usePlotSize()
  const [highlight, setHighlight] = useState(null)
  const narrow = width < 650
  const diameter = narrow ? 158 : Math.min(256, width * 0.29, height * 0.48)
  const centerY = height * (narrow ? 0.48 : 0.5)
  const points = areas.map((area, i) => ({
    ...area,
    x: width * (i % 2 ? (narrow ? 0.75 : 0.82) : narrow ? 0.25 : 0.18),
    y: height * (narrow ? (i < 2 ? 0.268 : 0.7) : i < 2 ? 0.175 : 0.64),
  }))
  return (
    <div
      className="rm-sky rm-directions"
      ref={holder}
      data-narrow={narrow}
      style={{ '--dial': diameter + 'px', '--center-y': centerY + 'px' }}
    >
      <svg aria-hidden="true" className="rm-sky-lines" width="100%" height="100%">
        <g transform={`translate(${width / 2} ${centerY})`} className="rm-graticule">
          {[-54, -26, 0, 26, 54].map((a) => (
            <ellipse key={a} rx={diameter * 0.88} ry={diameter * 0.35} transform={`rotate(${a})`} />
          ))}
          <circle r={diameter * 0.68} strokeDasharray="1 6" />
        </g>
        {points.map(({ id, x, y, count }, i) => (
          <g key={id} data-field={id} opacity={highlight && highlight !== id ? 0.22 : 1}>
            <Bundle
              x={x}
              y={y}
              cx={width / 2}
              cy={centerY}
              radius={diameter * 0.475}
              count={count}
              index={i}
              narrow={narrow}
            />
          </g>
        ))}
      </svg>
      <button
        type="button"
        className="rm-hub"
        data-goal="1"
        aria-label={tr('查看强哥德巴赫猜想主命题', 'View the Strong Goldbach conjecture')}
      >
        <CompassRose />
        <strong aria-hidden="true">
          <i>p</i> + <i>q</i> = <i>n</i>
        </strong>
        <span>
          {tr('强哥德巴赫猜想', 'Strong Goldbach')} <ArrowUpRight size={13} />
        </span>
      </button>
      {points.map(({ id, title, count, x, y }, i) => {
        const [Icon, question] = fields[id]
        return (
          <button
            key={id}
            className="rm-topic"
            type="button"
            data-field={id}
            data-top={i < 2}
            style={{ left: x, top: y, '--delay': i * 80 + 'ms' }}
            onPointerEnter={() => setHighlight(id)}
            onPointerLeave={() => setHighlight(null)}
            onFocus={() => setHighlight(id)}
            onBlur={() => setHighlight(null)}
            onClick={() => choose(id)}
          >
            <span className="rm-emblem">
              <Icon strokeWidth={1.65} />
            </span>
            <span className="rm-topic-copy">
              <strong>{title}</strong>
              <span>{question}</span>
              <b>
                {count} {tr('条路线', 'routes')} <ChevronRight size={14} />
              </b>
            </span>
          </button>
        )
      })}
      <div className="rm-sky-note">{tr('一条路线可以涉及多个方向', 'A route can span several areas')}</div>
    </div>
  )
}

function GoalCard({ overview, model, browse }) {
  const [example, setExample] = useState(0)
  const [p, q] = pairs[example]
  const { accepted, published } = overview.counts
  const targets = model.tracks.filter((track) => track.counts.open_target > 0).length
  return (
    <article className="rm-question">
      <div className="rm-eyebrow">
        <Target size={17} />
        {tr('要解决的问题', 'The question')}
      </div>
      <h3>
        {tr(
          '每个不小于 4 的偶数，都能写成两个素数之和吗？',
          'Can every even integer of at least 4 be written as the sum of two primes?',
        )}
      </h3>
      <button type="button" className="rm-example" onClick={() => setExample((example + 1) % pairs.length)}>
        <span key={example} aria-live="polite">
          <b>
            {p}
            <small>{tr('素数', 'Prime')}</small>
          </b>{' '}
          +{' '}
          <b>
            {q}
            <small>{tr('素数', 'Prime')}</small>
          </b>{' '}
          ={' '}
          <b>
            {p + q}
            <small>{tr('偶数', 'Even')}</small>
          </b>
        </span>
        <span>
          <RefreshCw size={14} />
          {tr('换个例子', 'Next example')}
        </span>
      </button>
      <div className="rm-verified">
        <span>{tr('已核验引理', 'Verified lemmas')}</span>
        <b>
          {accepted.toLocaleString(locale)} / {published.toLocaleString(locale)}
        </b>
      </div>
      <span className="rm-meter" aria-hidden="true">
        <i style={{ width: (published ? (100 * accepted) / published : 0) + '%' }} />
      </span>
      <p>
        {tr(
          '这里统计已核验的引理。证明需要覆盖每一个不小于 4 的偶数。',
          'The count tracks individual lemmas. A proof must cover every even integer from 4 onward.',
        )}
      </p>
      <div className="rm-shortcuts">
        {targets > 0 && (
          <button type="button" onClick={() => browse('target')}>
            <Flag size={16} />
            {tr('有待突破目标的路线', 'Routes with open targets')} <b>{targets}</b>
            <ChevronRight size={16} />
          </button>
        )}
        {model.core.total > 0 && (
          <button type="button" data-enter="__core">
            <Layers3 size={16} />
            {tr('核心主干引理', 'Core lemmas')} <b>{model.core.total}</b>
            <ChevronRight size={16} />
          </button>
        )}
      </div>
      <button type="button" className="button button-primary" onClick={() => browse('all')}>
        {tr(`浏览全部 ${model.tracks.length} 条路线`, `Explore all ${model.tracks.length} routes`)}{' '}
        <ArrowRight size={18} />
      </button>
    </article>
  )
}

export function MapDirections({ areas, model, overview, choose, browse }) {
  return (
    <div className="rm-map-split rm-intro">
      <DirectionMap areas={areas} choose={choose} />
      <GoalCard model={model} overview={overview} browse={browse} />
    </div>
  )
}
