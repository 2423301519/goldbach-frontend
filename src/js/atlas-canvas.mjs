import { select, zoom, zoomIdentity, easeCubicInOut } from 'd3'
import { cameraAt, constrainCamera, maxZoom, restoreCamera, saveCamera, zoomCamera } from './atlas-camera.mjs'
import { tr } from './config.mjs'
import { MAP_FLOW_SPEED } from './motion.mjs'
import { findAtlasNode, previewTrace, routeAt, routeLabels } from './atlas-layout.mjs'
import { backgroundPaths, flowPaths, isBridge } from './atlas-links.mjs'

const tau = 2 * Math.PI

// Read the CSS palette only when mounting or switching themes. The canvas
// keeps its own raster caches, so a CSS change alone cannot recolour a frame.
function atlasPalette(canvas) {
  const style = getComputedStyle(canvas)
  const color = (name) => style.getPropertyValue(name).trim()
  const dark = document.documentElement.dataset.theme === 'dark'
  return {
    dark,
    proved: color('--jade'),
    rest: color('--amber'),
    external: color('--lilac'),
    upstream: color('--upstream'),
    downstream: color('--downstream'),
    ink: color('--atlas-ink'),
    paper: color('--atlas-surface'),
    focus: color('--atlas-focus'),
    glow: color('--atlas-glow'),
    wash: dark ? '#031714' : '#fffdf6',
    edge: dark ? '#8ecbb8' : '#558676',
    sector: dark ? '#5bcba6' : '#3c9272',
    route: dark ? '#4ee1ac' : '#85bfa5',
    isolatedSize: dark ? 0.76 : 0.93,
    isolatedOpacity: dark ? 0.58 : 0.78,
    stream: dark
      ? { proved: '#52eac7', rest: '#ffd179', upstream: '#70dbff', downstream: '#ffc160' }
      : { proved: '#109e86', rest: '#ce8729', upstream: '#2999ca', downstream: '#e49929' },
  }
}

const short = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s)

function halo(ctx, x, y, r, color, opacity) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color + '00')
  ctx.fillStyle = g
  ctx.globalAlpha = opacity
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

function curve(ctx, link) {
  ctx.moveTo(link.a.x, link.a.y)
  ctx.quadraticCurveTo(link.x, link.y, link.b.x, link.b.y)
}

function paintLabels(ctx, layout, camera, focus, matches, colors, badges) {
  const { k, x, y } = camera
  if (k < 7 && !focus) return
  const bounds = focus ? layout.room : layout
  const taken = badges.map(({ style }) => ({ x: style.left, y: style.top, w: style.maxWidth / 2 }))
  ctx.save()
  ctx.setTransform(ctx.canvas.width / layout.width, 0, 0, ctx.canvas.height / layout.height, 0, 0)
  ctx.font = '550 13px system-ui, sans-serif'
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.lineWidth = 5
  ctx.strokeStyle = colors.paper
  ctx.globalAlpha = 0.97
  function label(node) {
    const px = node.x * k + x,
      py = node.y * k + y - 12
    if (px < 0 || py < 15 || px > bounds.width || py > bounds.height - 5) return
    const title = branchName(node)
    if (!title) return
    const t = short(title, /[\u4e00-\u9fff]/.test(title) ? 15 : 26)
    const w = ctx.measureText(t).width / 2 + 8
    if (!focus) {
      const route = routeAt(layout, node.x, node.y)
      if (route?.items.length > 1) {
        const dx = Math.abs(px - camera.applyX(route.cx)) + w
        const dy = Math.abs(py - camera.applyY(route.cy) - 4) + 10
        if (Math.hypot(dx, dy) > route.radius * k) return
      }
    }
    if (
      px - w < 0 ||
      px + w > bounds.width ||
      taken.some((r) => Math.abs(r.x - px) < r.w + w && Math.abs(r.y - py) < 30)
    )
      return
    ctx.strokeText(t, px, py)
    ctx.fillText(t, px, py)
    taken.push({ x: px, y: py, w })
  }
  const nodes = focus ? focus.nodes : matches || layout.graph.nodes
  for (const n of nodes) {
    if (taken.length >= badges.length + Math.max(4, Math.round(layout.width / 90))) break
    if (focus && focus.nodes.size > 36 && n !== focus.node && k < 2) continue
    if (!focus && n.spacing * k < 14) continue
    ctx.fillStyle = focus?.node === n ? colors.rest : colors.ink
    label(n)
  }
  ctx.restore()
}

// The conjecture is the only four-pointed star. Its core stays visible
// on the static layer when motion is paused, reduced or off screen.
function star(ctx, { x, y }, reach, color, opacity) {
  ctx.fillStyle = color
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.moveTo(x, y - reach)
  ctx.quadraticCurveTo(x, y, x + reach, y)
  ctx.quadraticCurveTo(x, y, x, y + reach)
  ctx.quadraticCurveTo(x, y, x - reach, y)
  ctx.quadraticCurveTo(x, y, x, y - reach)
  ctx.fill()
}

function background(ctx, sector, k, colors) {
  const { x, y, radius, field } = sector
  const color = field === 'external' ? colors.external : colors.sector
  ctx.save()
  ctx.translate(x, y)
  halo(ctx, 0, 0, radius * 1.4, color, 0.105)
  ctx.lineWidth = 0.72 / k
  ctx.strokeStyle = color
  ctx.globalAlpha = 0.27
  ctx.setLineDash([2 / k, 6 / k])
  ctx.beginPath()
  ctx.arc(0, 0, radius * 1.035, 0, tau)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 0.14
  ctx.beginPath()
  ctx.arc(0, 0, radius * 1.12, -0.4, 3.8)
  ctx.stroke()
  ctx.restore()
}

// Reserve the feathered edge for an individual route being inspected.
function routeEdge(ctx, { cx, cy, radius }, scale) {
  const feather = Math.min(radius * 0.32, 5 / scale)
  return ctx.createRadialGradient(cx, cy, radius - feather, cx, cy, radius + feather * 0.4)
}

function highlightRoute(ctx, route, scale, colors) {
  const { cx, cy, radius } = route
  const edge = colors.sector
  const surface = routeEdge(ctx, route, scale)
  surface.addColorStop(0, edge + '00')
  surface.addColorStop(0.42, edge + '19')
  surface.addColorStop(0.68, edge + (colors.dark ? '99' : '73'))
  surface.addColorStop(1, edge + '00')
  ctx.fillStyle = surface
  ctx.globalAlpha = 1
  const r = radius + 2 / scale
  ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r)
}

// The graph and its highlights are static. Only the gradient overlay moves.
function paint(ctx, layout, camera, view, colors, previewScale = 0) {
  const { width, height, links, graph } = layout
  const { k, x, y } = camera
  const { focus, matches, edges, highlight } = view
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  const inView = (n) =>
    n.x * k + x >= -24 && n.x * k + x <= width + 24 && n.y * k + y >= -24 && n.y * k + y <= height + 24
  // Size the cached drag preview for the destination scale.
  const scale = previewScale || k
  const active = focus?.nodes || matches
  const emphasis = []
  let flowing = []
  if (scale < 3) for (const sector of layout.sectors) background(ctx, sector, scale, colors)
  for (const route of layout.routes) {
    const { cx, cy, radius, field, items } = route
    if (items.length < 6 || !inView({ x: cx, y: cy })) continue
    const dim = active || scale > 5 || (highlight && field !== highlight)
    halo(ctx, cx, cy, radius * 1.6, colors.route, dim ? 0.026 : 0.13)
  }
  if (focus) {
    const route = routeAt(layout, focus.node.x, focus.node.y)
    if (route?.items.length > 1) highlightRoute(ctx, route, scale, colors)
  }
  if (edges) {
    for (const l of links) {
      if (focus) {
        const direct = l.a === focus.node || l.b === focus.node
        if (direct || (view.deep && focus.nodes.has(l.a) && focus.nodes.has(l.b))) {
          const tone = focus.before.has(l.a) && l.a !== focus.node ? 'upstream' : 'downstream'
          emphasis.push({ link: l, tone, direct })
        }
      } else {
        // Avoid a web of unrelated lines crossing an enlarged viewport.
        // Hover and pinned paths still extend to off-screen neighbours.
        if (!inView(l.a) || !inView(l.b)) continue
        if (matches && (!matches.has(l.a) || !matches.has(l.b))) continue
        if (highlight && (l.a.field !== highlight || l.b.field !== highlight)) continue
        flowing.push({ link: l, tone: l.a.state === 'rest' ? 'rest' : 'proved' })
      }
    }
    if (flowing.length) {
      flowing = backgroundPaths(flowing, width)
      ctx.strokeStyle = colors.edge
      // Batch each layer so overlapping paths don't pile up into dark knots.
      const bridgeAlpha = width < 720 ? 0.22 : 0.29
      const localAlpha = flowing.length > 40 ? 0.22 : 0.35
      for (const cross of [false, true]) {
        ctx.lineWidth = (cross ? 0.85 : 0.9) / k
        ctx.globalAlpha = cross ? bridgeAlpha : localAlpha
        ctx.beginPath()
        for (const path of flowing) if (isBridge(path) === cross) curve(ctx, path.link)
        ctx.stroke()
      }
    }
    if (emphasis.length) traceLinks(ctx, emphasis, k, colors, false)
  }
  let starRadius = 0
  for (const n of graph.nodes) {
    if (!inView(n) || (view.linkedOnly && !n.linked)) continue
    const on = (!active || active.has(n)) && (!highlight || n.field === highlight)
    const color = colors[n.state]
    const isolated = !active && !n.linked && scale < 2
    const r = Math.min(5.8, n.size * scale ** 0.78 * (isolated ? colors.isolatedSize : 1)) / scale
    let radius = active && on && active.size < 160 ? Math.max(r, (focus ? 2.7 : 2.25) / scale) : r
    const goal = n === graph.goal && on
    if (goal) {
      radius = Math.min(5.8, 3.2 * scale ** 0.4) / scale
      starRadius = radius
      halo(ctx, n.x, n.y, radius * 6, colors.glow, 0.48)
    } else if (
      on &&
      ((n.input.length + n.output.length >= 6 && scale < 8) ||
        (focus && focus.nodes.size < 160) ||
        (matches && matches.size <= 100))
    ) {
      halo(ctx, n.x, n.y, radius * 5, color, focus ? 0.45 : 0.25)
    }
    ctx.fillStyle = color
    const opacity = isolated ? colors.isolatedOpacity : n.proved ? 0.93 : 1
    ctx.globalAlpha = on ? opacity : 0.085
    ctx.beginPath()
    ctx.arc(n.x, n.y, radius, 0, tau)
    ctx.fill()
    if (goal) {
      star(ctx, n, radius * 2.7, colors.rest, 1)
      star(ctx, n, radius * 0.95, colors.dark ? '#fffdf1' : '#ffdd83', 1)
    } else if (on && ((focus && focus.nodes.size < 48) || scale > 4)) {
      ctx.globalAlpha = 0.65
      ctx.strokeStyle = color
      ctx.lineWidth = 0.75 / scale
      ctx.beginPath()
      ctx.arc(n.x, n.y, radius + 2 / scale, 0, tau)
      ctx.stroke()
    }
  }
  if (focus) {
    paintOrigin(ctx, focus.node, scale, colors)
    ctx.strokeStyle = colors.focus
    ctx.lineWidth = 1.5 / scale
    ctx.globalAlpha = 1
    ctx.beginPath()
    ctx.arc(focus.node.x, focus.node.y, 12 / scale, 0, tau)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  const badges = !previewScale && routeLabels(layout, camera, view)
  if (!previewScale) paintLabels(ctx, layout, camera, focus, matches, colors, badges)
  ctx.restore()
  if (previewScale) return
  // Original propositions and cuts are clickable but never part of the
  // dependency traversal. Only add them to the hit targets for this frame.
  let targets = active
  if (focus) {
    const { node } = focus
    if (node.origin) targets = new Set([...targets, node.origin])
    else if (!node.linked && node.cuts?.length) targets = new Set([...targets, ...node.cuts])
  }
  // Keep pinned dependencies on the static layer, independent of the goal star.
  return { targets, badges, starRadius, lights: focus ? [] : flowPaths(flowing, k, width, false) }
}

// Prefer the side covering the fewest neighbours. Never cover the pointer.
function choosePanel({ width, height }, camera, trace) {
  const margin = Math.min(width * 0.46, 352) + 40
  const centre = camera.applyX(trace.node.x)
  if (centre < margin || centre > width - margin) return centre < width / 2 ? 'right' : 'left'
  let balance = 0
  for (const n of trace.nodes) {
    const [x, y] = camera.apply([n.x, n.y])
    if (x < 0 || x > width || y < 0 || y > height) continue
    const weight = trace.before.get(n) === 1 || trace.after.get(n) === 1 ? 6 : 1
    if (x < margin) balance += weight
    if (x > width - margin) balance -= weight
  }
  return balance === 0 ? (centre < width / 2 ? 'right' : 'left') : balance > 0 ? 'right' : 'left'
}

function branchName(n) {
  return n.route === '__goal'
    ? n.routeTitle
    : (n.text || n.id).replace(/^【[^】]+】|^\[Difficulty:[^\]]+\]|^新路线\s*·[^·]*·\s*/, '').trim()
}

// Label a few direct neighbours on the map. Leader lines start at the real
// points, even when several lemmas are only a few pixels apart.
function labelBranches(ctx, layout, camera, focus, colors) {
  const { width, height } = layout
  if (width < 720) return []
  const { node } = focus
  const [cx, cy] = camera.apply([node.x, node.y])
  const panel = Math.min(width * 0.46, 352) + 34
  const left = focus.panel === 'right' ? 18 : panel
  const right = focus.panel === 'right' ? width - panel : width - 18
  const occupied = [{ x: cx - 34, y: cy, w: 68 }]
  const max = width < 925 ? 2 : 5
  const peers = [...node.input, ...node.output]
  const anchors = peers.map((n) => camera.apply([n.x, n.y]))
  ctx.save()
  ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0)
  ctx.font = '550 13px system-ui,sans-serif'
  ctx.lineWidth = 1
  ctx.textBaseline = 'middle'
  function place(n, color, tag, sign) {
    if (!n || occupied.length > max) return
    const [px, py] = camera.apply([n.x, n.y])
    if (px < left - 12 || px > right + 12 || py < 0 || py > height) return
    const name = branchName(n)
    const title = short(name, /[\u4e00-\u9fff]/.test(name) ? 16 : 26)
    const tagWidth = ctx.measureText(tag).width + 18
    const w = tagWidth + ctx.measureText(title).width + 20
    const side = Math.abs(px - cx) < 48 ? sign : Math.sign(px - cx)
    const above = py < cy ? -1 : 1
    for (const [dx, dy] of [
      [side, above],
      [side, -above],
      [-side, above],
      [-side, -above],
      [side, 2 * above],
      [side, -2 * above],
      [-side, 2 * above],
      [-side, -2 * above],
    ]) {
      const end = px + dx * (Math.abs(dy) * 26 + 12),
        y = py + dy * 48
      const x = dx > 0 ? end : end - w
      if (x < left || x + w > right || y < 24 || y > height - 24) continue
      if (occupied.some((r) => x < r.x + r.w + 8 && x + w + 8 > r.x && Math.abs(y - r.y) < 41)) continue
      if (anchors.some(([u, v]) => u > x - 8 && u < x + w + 8 && Math.abs(y - v) < 23)) continue
      occupied.push({ x, y, w })
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.68
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(end - dx * 11, y)
      ctx.lineTo(end, y)
      ctx.stroke()
      ctx.globalAlpha = 0.96
      ctx.fillStyle = colors.paper
      ctx.beginPath()
      ctx.roundRect(x, y - 15, w, 30, 6)
      ctx.fill()
      ctx.globalAlpha = 0.44
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.fillStyle = color
      ctx.fillText(tag, x + 10, y)
      ctx.fillStyle = colors.ink
      ctx.fillText(title, x + tagWidth + 4, y)
      return
    }
  }
  if (node.origin) place(node.origin, colors.external, tr('原命题', 'Origin'), -1)
  for (let i = 0; i < Math.min(max, Math.max(node.input.length, node.output.length)); i++) {
    place(node.input[i], colors.upstream, tr('前提', 'Input'), -1)
    place(node.output[i], colors.downstream, tr('引用', 'Uses'), 1)
  }
  ctx.restore()
  return occupied.slice(1)
}

function arrowAt(ctx, link, t, k, size) {
  const { a, b, x, y } = link
  const u = 1 - t
  ctx.save()
  ctx.translate(u * u * a.x + 2 * u * t * x + t * t * b.x, u * u * a.y + 2 * u * t * y + t * t * b.y)
  ctx.rotate(Math.atan2(u * (y - a.y) + t * (b.y - y), u * (x - a.x) + t * (b.x - x)))
  ctx.scale(size / k, size / k)
  ctx.beginPath()
  ctx.moveTo(1, 0)
  ctx.lineTo(-0.76, -0.76)
  ctx.lineTo(-0.42, 0)
  ctx.lineTo(-0.76, 0.76)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// Stroke each direction and depth in one pass so coincident dependencies
// don't accumulate into a solid wedge at a heavily cited lemma.
function traceLinks(ctx, paths, k, colors, hover) {
  const busy = paths.length > 44
  for (const direct of [false, true]) {
    for (const tone of ['upstream', 'downstream']) {
      const group = paths.filter((p) => p.direct === direct && p.tone === tone)
      if (!group.length) continue
      ctx.strokeStyle = colors[tone]
      ctx.fillStyle = colors[tone]
      ctx.beginPath()
      for (const { link } of group) curve(ctx, link)
      if (direct && hover && !busy) {
        ctx.lineWidth = 7 / k
        ctx.globalAlpha = 0.1
        ctx.stroke()
      }
      ctx.lineWidth = (direct && !busy ? (hover ? 2 : 1.6) : 1) / k
      ctx.globalAlpha = direct ? (busy ? 0.62 : 0.86) : busy ? 0.16 : 0.46
      ctx.stroke()
      if (group.length > 16 || (!direct && (busy || !hover))) continue
      for (const { link } of group) {
        const length = link.length * k
        if (length > 34) arrowAt(ctx, link, hover ? 0.62 : 1 - 10 / length, k, direct ? 5 : 4)
      }
    }
  }
}

function sourceLine(ctx, from, to, k, color) {
  ctx.save()
  ctx.setLineDash([5 / k, 5 / k])
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6 / k
  ctx.globalAlpha = 0.95
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  ctx.stroke()
  ctx.restore()
}

function paintOrigin(ctx, node, k, colors) {
  const origin = node.origin
  if (origin) {
    sourceLine(ctx, node, origin, k, colors.external)
    mark(ctx, origin, k, colors.external, 5, colors.paper)
  } else if (!node.linked && node.cuts?.length) {
    for (const cut of node.cuts) {
      sourceLine(ctx, cut, node, k, colors.external)
      mark(ctx, cut, k, colors.external, 3)
    }
  }
}

function mark(ctx, n, k, color, r, outline, opacity = 1) {
  if (outline) halo(ctx, n.x, n.y, (r + 12) / k, color, 0.46)
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.arc(n.x, n.y, r / k, 0, tau)
  ctx.fillStyle = color
  ctx.fill()
  if (outline) {
    ctx.strokeStyle = outline
    ctx.lineWidth = 1.5 / k
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(n.x, n.y, (r + 1.5) / k, 0, tau)
    ctx.lineWidth = 1 / k
    ctx.strokeStyle = color
    ctx.stroke()
  }
}

// Cache the preview once per hover, even for very long proof chains.
function paintPreview(ctx, layout, camera, focus, colors) {
  const { k, x, y } = camera
  const { node, paths, before, after, group } = focus
  const busy = paths.length > 44
  ctx.clearRect(0, 0, layout.width, layout.height)
  ctx.save()
  ctx.fillStyle = colors.wash
  ctx.globalAlpha = node.linked || node.origin || node.cuts?.length ? 0.8 : 0.48
  ctx.translate(x, y)
  ctx.scale(k, k)
  // Leave the local route visible underneath the dependency preview.
  if (group) {
    const wash = routeEdge(ctx, group, k)
    wash.addColorStop(0, colors.wash + '80')
    wash.addColorStop(1, colors.wash)
    ctx.fillStyle = wash
  }
  ctx.fillRect(-x / k, -y / k, layout.width / k, layout.height / k)
  if (group) highlightRoute(ctx, group, k, colors)
  paintOrigin(ctx, node, k, colors)
  traceLinks(ctx, paths, k, colors, true)
  for (const [depths, color] of [
    [before, colors.upstream],
    [after, colors.downstream],
  ]) {
    for (const [n, depth] of depths) {
      if (!depth) continue
      mark(
        ctx,
        n,
        k,
        color,
        depth === 1 ? (busy ? 3.2 : 4.6) : busy ? 1.85 : 3.1,
        depth === 1 && !busy ? colors.paper : null,
        busy && depth > 1 ? 0.4 : 1,
      )
    }
  }
  halo(ctx, node.x, node.y, 30 / k, colors.glow, 0.44)
  mark(ctx, node, k, colors.focus, 5)
  ctx.restore()
  return labelBranches(ctx, layout, camera, focus, colors)
}

// Reuse one soft brush per tint across the whole catalogue.
const glows = new Map()
function glow(ctx, x, y, radius, color, alpha) {
  if (!glows.has(color)) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 40
    halo(tile.getContext('2d'), 20, 20, 20, color, 1)
    glows.set(color, tile)
  }
  ctx.globalAlpha = alpha
  ctx.drawImage(glows.get(color), x - radius, y - radius, radius * 2, radius * 2)
}

// The control point is offset perpendicular to the chord. Projecting the
// gradient onto that chord gives the exact Bézier parameter, even on bends.
function paintMotion(ctx, layout, paths, camera, time, highlight, labels, colors, starRadius) {
  const { width, height } = layout
  const { k, x, y } = camera
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  if (labels?.length) {
    ctx.beginPath()
    ctx.rect(-x / k, -y / k, width / k, height / k)
    for (const box of labels) ctx.rect((box.x - x) / k, (box.y - y - 15) / k, box.w / k, 30 / k)
    ctx.clip('evenodd')
  }
  paths.forEach(({ link, tone }, i) => {
    const { a, b, length } = link
    const dx = b.x - a.x,
      dy = b.y - a.y
    const span = Math.min(0.55, 210 / (length * k))
    const period = ((highlight ? 2600 : 4000) + length * k * 4) / MAP_FLOW_SPEED
    const t = ((time / period + i * 0.61803) % 1) * (1 + 2 * span) - span
    const band = () =>
      ctx.createLinearGradient(
        a.x + (t - span) * dx,
        a.y + (t - span) * dy,
        a.x + (t + span) * dx,
        a.y + (t + span) * dy,
      )
    const gradient = band()
    const hue = colors.stream[tone]
    gradient.addColorStop(0, hue + '00')
    gradient.addColorStop(0.2, hue + '36')
    gradient.addColorStop(0.46, hue + 'ec')
    gradient.addColorStop(0.58, colors.dark ? '#f0fff9' : hue)
    gradient.addColorStop(0.76, hue + '72')
    gradient.addColorStop(1, hue + '00')
    ctx.beginPath()
    curve(ctx, link)
    ctx.strokeStyle = gradient
    ctx.lineWidth = (highlight ? 5 : 3.5) / k
    ctx.globalAlpha = colors.dark ? 0.16 : 0.12
    ctx.stroke()
    ctx.lineWidth = (highlight ? 1.7 : 1.2) / k
    ctx.globalAlpha = highlight ? 1 : 0.85
    ctx.stroke()
    if (!colors.dark) {
      const glint = band()
      glint.addColorStop(0.22, '#ffffff00')
      glint.addColorStop(0.56, '#f3fff9')
      glint.addColorStop(0.82, '#ffffff00')
      ctx.strokeStyle = glint
      ctx.lineWidth = 0.5 / k
      ctx.stroke()
    }
  })
  if (starRadius) {
    const goal = layout.graph.goal
    const pulse = (0.5 - 0.5 * Math.cos((tau * time) / 2400)) ** 2
    glow(ctx, goal.x, goal.y, starRadius * (4 + pulse * 3), colors.glow, 0.38 * pulse)
    star(ctx, goal, starRadius * (2.7 + pulse * 0.8), colors.rest, pulse)
    star(ctx, goal, starRadius * (0.95 + pulse * 0.85), '#fffcdd', pulse)
  }
  ctx.restore()
}

function coversViewport(cache, camera, width, height) {
  const k = camera.k / cache.k
  if (k > 4) return false
  if (cache.k === 1) return true
  const x = camera.x - k * cache.x
  const y = camera.y - k * cache.y
  return x <= 0 && y <= 0 && x + k * width >= width && y + k * height >= height
}

export function mountAtlas({ canvas, trails, particles, preview }, layout, initial, callbacks, saved) {
  const { width, height } = layout
  const ratio = Math.min(2, Math.max(width < 720 ? 1.6 : 1, window.devicePixelRatio || 1))
  function context(el, density = ratio) {
    el.width = Math.round(width * density)
    el.height = Math.round(height * density)
    const ctx = el.getContext('2d')
    ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0)
    return ctx
  }
  const ctx = context(canvas)
  const traceLayer = context(trails)
  // Animate the streams and the conjecture without repainting the catalogue.
  const fx = context(particles, Math.min(ratio, 1.25))
  const surface = select(canvas)
  let colors = atlasPalette(canvas)
  let camera = restoreCamera(layout, initial.fit, saved),
    destination,
    view = initial,
    lights = [],
    starRadius = 0,
    targets,
    frame,
    previous = 0,
    moving = false
  let pointed = null,
    indicated = null,
    pendingNode,
    hoverTimer,
    labels = [],
    previewLights = []
  function tick(now) {
    if (now - previous >= 1000 / 35) {
      paintMotion(
        fx,
        layout,
        pointed ? previewLights : lights,
        camera,
        now,
        pointed,
        pointed && labels,
        colors,
        pointed ? 0 : starRadius,
      )
      previous = now
    }
    frame = requestAnimationFrame(tick)
  }
  function syncLights() {
    if (frame != null) {
      cancelAnimationFrame(frame)
      frame = null
      fx.clearRect(0, 0, width, height)
    }
    if (view.motion && !moving && (pointed ? previewLights.length : lights.length || starRadius))
      frame = requestAnimationFrame(tick)
  }
  // Only touch the transparent foreground as the pointer crosses routes.
  function indicate(route, force = false) {
    if (!force && indicated === route) return
    indicated = route
    callbacks.route(route)
    if (pointed) return
    traceLayer.clearRect(0, 0, width, height)
    if (!route) return
    traceLayer.save()
    traceLayer.translate(camera.x, camera.y)
    traceLayer.scale(camera.k, camera.k)
    highlightRoute(traceLayer, route, camera.k, colors)
    traceLayer.restore()
  }
  function pointAt(node, route = null) {
    clearTimeout(hoverTimer)
    pendingNode = null
    if ((pointed?.node ?? null) === node) {
      if (!node) indicate(route)
      return
    }
    if (node) {
      const trace = previewTrace(layout, node)
      trace.group = indicated
      trace.paths = trace.paths.map(({ link, side, depth }) => ({
        link,
        tone: side === 'before' ? 'upstream' : 'downstream',
        direct: depth === 0,
      }))
      trace.panel = choosePanel(layout, camera, trace)
      pointed = trace
      labels = paintPreview(traceLayer, layout, camera, trace, colors)
      previewLights = flowPaths(trace.paths, camera.k, width, true)
      callbacks.hover({ ...trace, point: camera.apply([node.x, node.y]) })
    } else {
      pointed = null
      indicate(route, true)
      callbacks.hover(null)
    }
    syncLights()
  }

  // Keep one viewport-sized texture, regardless of zoom. At high magnification
  // cache a wider area around the camera so pans stay sharp without repainting
  // thousands of links and labels on every device event.
  let buffer, cached, overviewReady, dirty, cameraFrame, searchTimer, pendingClick
  let lastScale = +camera.k.toFixed(3),
    lastScaleTime = 0
  function reportScale(final) {
    const k = +camera.k.toFixed(3)
    if (lastScale === k) return
    const now = performance.now()
    if (!final && lastScale !== 1 && now - lastScaleTime < 100) return
    lastScale = k
    lastScaleTime = now
    callbacks.scale(k)
  }
  function draw() {
    dirty = false
    overviewReady = camera.k === 1 && !camera.x && !camera.y
    const scene = paint(ctx, layout, camera, view, colors)
    callbacks.badges(scene.badges)
    lights = scene.lights
    starRadius = scene.starRadius
    targets = scene.targets
    syncLights()
  }
  function renderCamera() {
    cameraFrame = null
    if (!cached || !coversViewport(cached, camera, width, height)) {
      const k = camera.k <= 4 ? 1 : camera.k / 2
      const [x, y] = camera.invert([width / 2, height / 2])
      cached = k === 1 ? zoomIdentity : zoomIdentity.translate(width / 2 - x * k, height / 2 - y * k).scale(k)
      buffer ??= context(preview)
      if (overviewReady && k === 1) buffer.drawImage(canvas, 0, 0, width, height)
      else paint(buffer, layout, cached, view, colors, k === 1 ? 1 : camera.k)
    }
    const k = camera.k / cached.k
    const x = camera.x - k * cached.x
    const y = camera.y - k * cached.y
    preview.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`
    preview.hidden = false
    canvas.style.opacity = '0'
    reportScale(false)
  }
  const controller = zoom()
    .scaleExtent([view.fit?.min ?? 1, maxZoom])
    .extent(() => {
      const bounds = view.fit ? layout.room : layout
      return [
        [0, 0],
        [bounds.width, bounds.height],
      ]
    })
    .constrain((transform) => constrainCamera(layout, view.fit, transform))
    .filter((e) => {
      // D3 cancels touchmove once a gesture starts. Keep one finger free for
      // page scrolling until a second finger joins or the map is enlarged.
      if (e.type === 'touchstart') return view.full || camera.k > (view.fit?.min ?? 1) || e.touches.length > 1
      if (e.type === 'wheel') return e.ctrlKey || e.metaKey || view.full || document.activeElement === canvas
      return !e.button
    })
    .on('start', () => {
      moving = true
      pointAt(null)
      syncLights()
    })
    .on('zoom', ({ transform }) => {
      if (transform.k === camera.k && transform.x === camera.x && transform.y === camera.y) return
      camera = transform
      dirty = true
      if (cameraFrame == null) cameraFrame = requestAnimationFrame(renderCamera)
    })
    .on('end', () => {
      destination = null
      moving = false
      cancelAnimationFrame(cameraFrame)
      cameraFrame = null
      preview.hidden = true
      canvas.style.opacity = ''
      reportScale(true)
      if (dirty) draw()
      else syncLights()
    })
  surface.call(controller).on('dblclick.zoom', null).property('__zoom', camera)
  callbacks.scale(lastScale)
  draw()

  const themeObserver = new MutationObserver(() => {
    if (colors.dark === (document.documentElement.dataset.theme === 'dark')) return
    colors = atlasPalette(canvas)
    cached = null
    overviewReady = false
    dirty = true
    if (moving) {
      if (cameraFrame == null) cameraFrame = requestAnimationFrame(renderCamera)
      return
    }
    if (pointed) labels = paintPreview(traceLayer, layout, camera, pointed, colors)
    else if (indicated) indicate(indicated, true)
    draw()
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  function fly(target) {
    surface.interrupt()
    destination = null
    if (target.k === camera.k && camera.x === target.x && camera.y === target.y) return
    destination = target
    const dest = view.motion ? surface.transition().duration(660).ease(easeCubicInOut) : surface
    dest.call(controller.transform, target)
  }
  function eventPoint(event) {
    const box = canvas.getBoundingClientRect()
    return [
      ((event.clientX - box.left) * width) / box.width,
      ((event.clientY - box.top) * height) / box.height,
    ]
  }
  function pick(event, hover = false) {
    const [u, v] = eventPoint(event)
    const [x, y] = camera.invert([u, v])
    const radius =
      (event.pointerType === 'touch'
        ? 18
        : hover
          ? Math.min(9, Math.max(3, layout.spacing * camera.k * 0.4))
          : 10) / camera.k
    return findAtlasNode(layout.tree, dirty ? view : { matches: targets }, x, y, radius)
  }
  surface
    .on('pointermove.atlas', (e) => {
      if (moving || e.pointerType === 'touch' || e.buttons) return
      const n = pick(e, true)
      canvas.style.cursor = n ? 'pointer' : 'grab'
      // Keep neighbours clickable without covering the pinned paths or search results.
      if (view.focus || view.searching) return
      // Small movements over the same lemma must not restart the timer.
      if (n && (n === pointed?.node || n === pendingNode)) return
      const [x, y] = n ? [n.x, n.y] : camera.invert(eventPoint(e))
      const route = routeAt(layout, x, y)
      pointAt(null, route?.items.length > 1 && route.field !== 'external' ? route : null)
      if (n) {
        pendingNode = n
        hoverTimer = setTimeout(() => pointAt(n), layout.spacing * camera.k < 14 ? 160 : 75)
      }
    })
    .on('pointerleave.atlas', () => pointAt(null))
    .on('click.atlas', (e) => {
      if (e.defaultPrevented || moving) return
      // Give double-click precedence over picking a dot in a dense region.
      clearTimeout(pendingClick)
      const n = pick(e)
      pendingClick = setTimeout(
        () => {
          if (n) callbacks.pick(n)
          else if (view.focus || view.matches) callbacks.clear()
        },
        e.detail ? 225 : 0,
      )
    })
    .on('dblclick.atlas', (e) => {
      clearTimeout(pendingClick)
      const [x, y] = camera.invert(eventPoint(e))
      const area = view.fit ? layout.room : layout
      fly(
        constrainCamera(
          layout,
          view.fit,
          cameraAt(x, y, Math.min(maxZoom, camera.k * 2.6), area.width / 2, area.height / 2),
        ),
      )
    })
  return {
    update(next) {
      const previous = view
      view = next
      const selectionChanged = previous.matches !== next.matches || previous.focus !== next.focus
      if (selectionChanged) pointAt(null)
      if (
        !selectionChanged &&
        previous.edges === next.edges &&
        previous.highlight === next.highlight &&
        previous.deep === next.deep &&
        previous.linkedOnly === next.linkedOnly
      ) {
        if (previous.motion !== next.motion) syncLights()
        return
      }
      cached = null
      overviewReady = false
      dirty = true
      clearTimeout(searchTimer)
      if (previous.fit !== next.fit) {
        controller.scaleExtent([next.fit?.min ?? 1, maxZoom])
        if (next.fit) fly(next.fit.target)
        else if (next.searching) fly(zoomIdentity)
      }
      if (moving || !dirty) return
      // The result list and hit tests use the latest query immediately.
      // Batch only the expensive redraw of the background during typing.
      if (next.searching && selectionChanged) {
        searchTimer = setTimeout(() => {
          if (dirty && !moving) draw()
        }, 110)
      } else draw()
    },
    snapshot() {
      // A resize may interrupt a button animation before its final frame.
      return saveCamera(layout, view.fit, destination ?? camera)
    },
    zoom(factor) {
      fly(zoomCamera(layout, view.fit, camera, factor))
    },
    reset() {
      fly(zoomIdentity)
    },
    indicate,
    field({ x, y, radius }) {
      const k = Math.max(1.5, Math.min(maxZoom, (0.47 * Math.min(width, height)) / radius))
      fly(constrainCamera(layout, null, cameraAt(x, y, k, width / 2, height / 2)))
    },
    destroy() {
      themeObserver.disconnect()
      clearTimeout(hoverTimer)
      clearTimeout(pendingClick)
      clearTimeout(searchTimer)
      cancelAnimationFrame(cameraFrame)
      preview.hidden = true
      canvas.style.opacity = ''
      controller.on('start', null).on('zoom', null).on('end', null)
      surface.interrupt().on('.zoom', null).on('.atlas', null)
      cancelAnimationFrame(frame)
    },
  }
}
