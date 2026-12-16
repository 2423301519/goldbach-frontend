import { createContext, useContext, useId } from 'react'
import { MAP_FLOW_SPEED } from '../js/motion.mjs'

const Motion = createContext(false)

export function MapVisual({ motion, children }) {
  return (
    <Motion value={motion}>
      <div className="rm-visual" data-motion={motion}>
        {children}
      </div>
    </Motion>
  )
}

// Move a feathered band along the path's axis. Use explicit coordinates
// because horizontal and vertical SVG lines have zero-area bounding boxes.
export function MapFlow({ d, x1 = 0, y1 = 0, x2 = 100, y2 = 0, phase = 0, color }) {
  const id = useId()
  const motion = useContext(Motion)
  if (!motion) return null
  const dx = x2 - x1,
    dy = y2 - y1
  const path = d ?? `M${x1},${y1}L${x2},${y2}`
  return (
    <g className="rm-flow" color={color} pointerEvents="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset=".4" stopColor="currentColor" />
          <stop offset=".56" stopColor="color-mix(in srgb, currentColor 26%, #ffffec)" />
          <stop offset=".7" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          <animateTransform
            attributeName="gradientTransform"
            type="translate"
            from={`${-dx} ${-dy}`}
            to={`${dx} ${dy}`}
            begin={`${-phase / MAP_FLOW_SPEED}s`}
            dur={`${3.8 / MAP_FLOW_SPEED}s`}
            repeatCount="indefinite"
          />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#${id})`}>
        <path d={path} strokeWidth="3.5" opacity=".13" vectorEffect="non-scaling-stroke" />
        <path d={path} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </g>
    </g>
  )
}
