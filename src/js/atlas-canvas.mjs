import { select, zoom, zoomIdentity, easeCubicInOut } from 'd3'
import { cameraAt, constrainCamera, maxZoom, restoreCamera, saveCamera, zoomCamera } from './atlas-camera.mjs'
import { tr } from './config.mjs'
import { findAtlasNode, previewTrace } from './atlas-layout.mjs'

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
    sector: dark ? '#5bcba6' : '#3c9272',
    route: dark ? '#4ee1ac' : '#85bfa5',
    edge: dark ? '#a4e9d5' : '#1e5a4a',
    spark: dark ? '#fbfff0' : '#103c34',
    isolatedSize: dark ? 0.76 : 0.93,
    isolatedOpacity: dark ? 0.58 : 0.78,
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

function curve(ctx, link) {
  ctx.moveTo(link.a.x, link.a.y)
  ctx.quadraticCurveTo(link.x, link.y, link.b.x, link.b.y)
}

function paintLabels(ctx, layout, camera, focus, matches, colors) {
  const { k, x, y } = camera
  if (k < 1.01 && !focus) return
  const bounds = focus ? layout.room : layout
  const taken = []
  ctx.save()
  ctx.setTransform(ctx.canvas.width / layout.width, 0, 0, ctx.canvas.height / layout.height, 0, 0)
  ctx.font = '550 13px system-ui, sans-serif'
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.lineWidth = 5
  ctx.strokeStyle = colors.paper
  ctx.globalAlpha = 0.97
  function label(node, title, dy) {
    const px = node.x * k + x,
      py = node.y * k + y + dy
    if (px < 0 || py < 15 || px > bounds.width || py > bounds.height - 5) return
    if (title === null && node.id) title = branchName(node)
    if (!title) return
    const t = short(title, /[\u4e00-\u9fff]/.test(title) ? 15 : 26)
    const w = ctx.measureText(t).width / 2 + 8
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
  if (k < 7 && !focus) {
    ctx.fillStyle = colors.ink
    const routes = layout.sectors.flatMap((s) => s.routes).sort((a, b) => b.radius - a.radius)
    for (const r of routes) {
      if (taken.length >= Math.max(5, Math.round(layout.width / 78))) break
      if (r.radius * k < 26 || (matches && !r.items.some((n) => matches.has(n)))) continue
      label({ x: r.cx, y: r.cy }, r.title, 4)
    }
  } else {
    const nodes = focus ? focus.nodes : matches || layout.graph.nodes
    for (const n of nodes) {
      if (!focus && taken.length > 25) break
      if (focus && focus.nodes.size > 36 && n !== focus.node && k < 2) continue
      ctx.fillStyle = focus?.node === n ? colors.rest : colors.ink
      label(n, null, -12)
    }
  }
  ctx.restore()
}

// A static layer for the complete graph, a separate layer for travel along
// edges. Pointer motion never re-renders thousands of React components.
function paint(ctx, layout, camera, view, colors, previewScale = 0) {
  const { width, height, sectors, links, graph } = layout
  const { k, x, y } = camera
  const { focus, matches, edges } = view
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  const inView = (n) =>
    n.x * k + x >= -20 && n.x * k + x <= width + 20 && n.y * k + y >= -20 && n.y * k + y <= height + 20
  const active = focus?.nodes || matches
  const emphasis = []
  const flowing = []
  if (k < 3) for (const s of sectors) background(ctx, s, k, colors)
  for (const s of sectors)
    for (const r of s.routes) {
      if (r.items.length < 6 || !inView({ x: r.cx, y: r.cy })) continue
      halo(ctx, r.cx, r.cy, r.radius * 1.6, colors.route, active || k > 5 ? 0.026 : 0.13)
    }
  if (edges) {
    ctx.strokeStyle = colors.edge
    ctx.lineWidth = 0.65 / k
    ctx.globalAlpha = active ? 0.022 : Math.min(0.135, 0.044 * Math.sqrt(k))
    ctx.beginPath()
    for (const l of links) {
      if (
        (l.a.x * k + x < 0 && l.b.x * k + x < 0) ||
        (l.a.y * k + y < 0 && l.b.y * k + y < 0) ||
        (l.a.x * k + x > width && l.b.x * k + x > width) ||
        (l.a.y * k + y > height && l.b.y * k + y > height)
      )
        continue
      if (
        focus &&
        (l.a === focus.node ||
          l.b === focus.node ||
          (view.deep && focus.nodes.has(l.a) && focus.nodes.has(l.b)))
      ) {
        emphasis.push(l)
      } else {
        curve(ctx, l)
        if (!focus && (!matches || (matches.has(l.a) && matches.has(l.b))) && l.length * k > 30)
          flowing.push(l)
      }
    }
    ctx.stroke()
    // Bring out a few long, real inter-area links against the dense local mesh.
    if (!active && k < 2.8) {
      ctx.lineWidth = 0.83 / k
      ctx.globalAlpha = 0.25
      const bridges = flowing.filter((l) => l.a.field !== l.b.field)
      const step = Math.max(1, Math.ceil(bridges.length / (width < 720 ? 14 : 38)))
      for (let i = 0; i < bridges.length; i += step) {
        ctx.strokeStyle = i % 3 ? colors.proved : colors.rest
        ctx.beginPath()
        curve(ctx, bridges[i])
        ctx.stroke()
      }
    }
    for (const l of emphasis) {
      const isDirect = l.a === focus.node || l.b === focus.node
      ctx.strokeStyle = focus.before.has(l.a) && l.a !== focus.node ? colors.upstream : colors.downstream
      ctx.globalAlpha = isDirect ? 0.82 : 0.36
      ctx.lineWidth = (isDirect && emphasis.length < 36 ? 1.55 : 1) / k
      ctx.beginPath()
      curve(ctx, l)
      ctx.stroke()
      if (isDirect && emphasis.length < 40 && l.length * k > 26) {
        const a = Math.atan2(l.b.y - l.y, l.b.x - l.x)
        ctx.save()
        ctx.translate(l.b.x, l.b.y)
        ctx.rotate(a)
        ctx.beginPath()
        ctx.moveTo(-14 / k, -3 / k)
        ctx.lineTo(-7 / k, 0)
        ctx.lineTo(-14 / k, 3 / k)
        ctx.stroke()
        ctx.restore()
      }
    }
  }
  // The cached region is wider than the screen. Size markers for the
  // on-screen scale, so they don't jump in size when a drag ends.
  const sizeScale = previewScale || k
  for (const n of graph.nodes) {
    if (!inView(n) || (view.linkedOnly && !n.linked)) continue
    const on = !active || active.has(n)
    const color = colors[n.state]
    const isolated = !active && !n.linked && sizeScale < 2
    const r = Math.min(5.8, n.size * sizeScale ** 0.78 * (isolated ? colors.isolatedSize : 1)) / sizeScale
    const radius = active && on && active.size < 160 ? Math.max(r, (focus ? 2.7 : 2.25) / sizeScale) : r
    if (
      on &&
      ((n.input.length + n.output.length >= 6 && sizeScale < 8) ||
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
    if (on && ((focus && focus.nodes.size < 48) || sizeScale > 4)) {
      ctx.globalAlpha = 0.65
      ctx.strokeStyle = color
      ctx.lineWidth = 0.75 / sizeScale
      ctx.beginPath()
      ctx.arc(n.x, n.y, radius + 2 / sizeScale, 0, tau)
      ctx.stroke()
    }
  }
  if (focus) paintOrigin(ctx, focus.node, sizeScale, colors)
  if (focus) {
    ctx.strokeStyle = colors.focus
    ctx.lineWidth = 1.5 / sizeScale
    ctx.globalAlpha = 1
    ctx.beginPath()
    ctx.arc(focus.node.x, focus.node.y, 12 / sizeScale, 0, tau)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  if (!previewScale) paintLabels(ctx, layout, camera, focus, matches, colors)
  ctx.restore()
  if (previewScale) return
  // Moving lights follow actual dependencies, including cross-field links.
  const paths = focus ? emphasis : flowing
  const stride = Math.max(1, Math.ceil(paths.length / (width < 720 ? 26 : focus ? 48 : 72)))
  return paths.filter((l, i) => !(i % stride))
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

function mark(ctx, n, k, color, r, outline) {
  if (outline) halo(ctx, n.x, n.y, (r + 12) / k, color, 0.46)
  ctx.globalAlpha = 1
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

// Cache the glow, depth hierarchy and direction arrows once per hover. Only
// the small light trails need animation, including for very long proof chains.
function paintPreview(ctx, layout, camera, focus, colors) {
  const { k, x, y } = camera
  const { node, paths, before, after } = focus
  const busy = paths.length > 70
  ctx.clearRect(0, 0, layout.width, layout.height)
  ctx.save()
  ctx.fillStyle = colors.wash
  ctx.globalAlpha = node.linked || node.origin || node.cuts?.length ? 0.8 : 0.48
  ctx.fillRect(0, 0, layout.width, layout.height)
  ctx.translate(x, y)
  ctx.scale(k, k)
  paintOrigin(ctx, node, k, colors)
  // A dimmer mesh behind the solid immediate arcs preserves multi-hop context.
  for (const direct of [false, true]) {
    for (const { link, side, depth } of paths) {
      if (direct !== (depth === 0)) continue
      const color = side === 'before' ? colors.upstream : colors.downstream
      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.beginPath()
      curve(ctx, link)
      if (direct && !busy) {
        ctx.lineWidth = 7 / k
        ctx.globalAlpha = 0.135
        ctx.stroke()
      }
      ctx.lineWidth = (direct ? (busy ? 1.35 : 2.25) : busy ? 0.85 : 1.35) / k
      ctx.globalAlpha = direct ? 0.97 : busy ? 0.25 : 0.68
      ctx.stroke()
      if (link.length * k > 34 && (direct || !busy)) {
        ctx.globalAlpha = direct ? 1 : 0.85
        arrowAt(ctx, link, 0.62, k, direct ? 6 : 4.5)
      }
    }
  }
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
      )
    }
  }
  halo(ctx, node.x, node.y, 30 / k, colors.glow, 0.44)
  mark(ctx, node, k, colors.focus, 5)
  ctx.restore()
  return labelBranches(ctx, layout, camera, focus, colors)
}

// The same glow colours recur on every frame. Rasterize each only once.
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

function sparks(ctx, layout, paths, camera, time, highlight, preview, colors) {
  const { width, height } = layout
  const { k, x, y } = camera
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  // Keep travelling lights behind the text of callouts.
  if (preview?.length) {
    ctx.beginPath()
    ctx.rect(-x / k, -y / k, width / k, height / k)
    for (const box of preview) ctx.rect((box.x - x) / k, (box.y - y - 15) / k, box.w / k, 30 / k)
    ctx.clip('evenodd')
  }
  ctx.lineWidth = (highlight ? 2.5 : width < 720 ? 1.12 : 1.65) / k
  ctx.lineCap = 'round'
  paths.forEach((path, i) => {
    const l = preview ? path.link : path
    // A pulse travels towards the current node, then out along its descendants.
    const t = preview
      ? (time / 1750 + (i % 3) * 0.08 + (path.side === 'before' ? path.depth : -path.depth) * 0.23 + 10) % 1
      : (time / (3200 + 191 * (i % 14)) + i * 0.61803) % 1
    const point = (f) => [
      (1 - f) ** 2 * l.a.x + 2 * (1 - f) * f * l.x + f * f * l.b.x,
      (1 - f) ** 2 * l.a.y + 2 * (1 - f) * f * l.y + f * f * l.b.y,
    ]
    const [px, py] = point(t)
    if (px * k + x < -10 || px * k + x > width + 10 || py * k + y < -10 || py * k + y > height + 10) return
    const a = Math.sin(Math.PI * t)
    const hue = preview
      ? path.side === 'before'
        ? colors.upstream
        : colors.downstream
      : i % 4
        ? colors.proved
        : colors.rest
    glow(ctx, px, py, (preview ? 11 : 7) / k, hue, a * (preview ? 0.85 : 0.52))
    ctx.strokeStyle = colors.spark
    ctx.globalAlpha = a * 0.98
    const tail = Math.min(0.11, (width < 720 ? 4 : 7) / (l.length * k))
    ctx.beginPath()
    ctx.moveTo(...point(Math.max(0, t - tail)))
    ctx.lineTo(px, py)
    ctx.stroke()
    ctx.beginPath()
    ctx.globalAlpha = a * 0.32
    ctx.moveTo(...point(Math.max(0, t - tail * 3)))
    ctx.lineTo(px, py)
    ctx.stroke()
  })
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
  // Only the small, moving lights need to be composited every frame.
  const fx = context(particles, Math.min(ratio, 1.25))
  const surface = select(canvas)
  let colors = atlasPalette(canvas)
  let camera = restoreCamera(layout, initial.fit, saved),
    destination,
    view = initial,
    lights = [],
    frame,
    previous = 0,
    moving = false
  let pointed = null,
    pendingNode,
    hoverTimer,
    labels = [],
    previewLights = []
  function tick(now) {
    if (now - previous >= 1000 / 35) {
      sparks(
        fx,
        layout,
        pointed ? previewLights : lights,
        camera,
        now,
        view.focus || pointed,
        pointed && labels,
        colors,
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
    if (view.motion && !moving && (pointed ? previewLights : lights).length)
      frame = requestAnimationFrame(tick)
  }
  function pointAt(node) {
    clearTimeout(hoverTimer)
    pendingNode = null
    if ((pointed?.node ?? null) === node) return
    if (node) {
      const trace = previewTrace(layout, node)
      trace.panel = choosePanel(layout, camera, trace)
      pointed = trace
      labels = paintPreview(traceLayer, layout, camera, trace, colors)
      const stride = Math.max(1, Math.ceil(trace.paths.length / 72))
      previewLights = trace.paths.filter((p, i) => i % stride === 0)
      callbacks.hover({ ...trace, point: camera.apply([node.x, node.y]) })
    } else {
      pointed = null
      traceLayer.clearRect(0, 0, width, height)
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
    lights = paint(ctx, layout, camera, view, colors)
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
  function pick(event) {
    const [u, v] = eventPoint(event)
    const [x, y] = camera.invert([u, v])
    const radius = (event.pointerType === 'touch' ? 18 : 10) / camera.k
    return findAtlasNode(layout.tree, view, x, y, radius)
  }
  surface
    .on('pointermove.atlas', (e) => {
      if (moving || e.pointerType === 'touch' || e.buttons) return
      const n = pick(e)
      canvas.style.cursor = n ? 'pointer' : 'grab'
      // Small movements over the same lemma must not restart the timer.
      if (n && (n === pointed?.node || n === pendingNode)) return
      pointAt(null)
      if (n) {
        pendingNode = n
        hoverTimer = setTimeout(() => pointAt(n), 75)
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
    field(sector) {
      const k = Math.max(1, Math.min(20, (0.45 * Math.min(width, height)) / sector.radius))
      fly(constrainCamera(layout, null, cameraAt(sector.x, sector.y, k, width / 2, height / 2)))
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
