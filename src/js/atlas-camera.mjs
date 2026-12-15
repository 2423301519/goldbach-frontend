import { zoomIdentity } from 'd3'

export const maxZoom = 64
const clamp = (n, min, max) => Math.max(min, Math.min(n, max))

export function cameraAt(x, y, k, cx, cy) {
  return zoomIdentity.translate(cx - x * k, cy - y * k).scale(k)
}

// The panel occludes part of the drawing surface. Fit the neighbourhood
// inside the remaining rectangle, including the labels and the origin ring.
export function fitFocus(layout, focus) {
  if (!focus || !layout) return null
  const { width, height } = layout.room
  const { node, nodes } = focus
  const origins = node.origin ? [node.origin] : !node.linked ? node.cuts : []
  let left = node.x,
    right = node.x,
    top = node.y,
    bottom = node.y
  for (const p of [...nodes, ...origins]) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
  }
  const k = Math.min(
    layout.compact ? 12 : 6,
    (width - Math.min(62, width * 0.2)) / (right - left),
    (height - Math.min(54, height * 0.32)) / (bottom - top),
  )
  const target = cameraAt((left + right) / 2, (top + bottom) / 2, k, width / 2, height / 2)
  // Capture coordinates by value. A subsequent layout repositions the nodes.
  return { id: node.id, x: node.x, y: node.y, target, min: Math.min(1, k) }
}

export function constrainCamera(layout, fit, camera) {
  const { k, x, y } = camera
  if (fit && k <= fit.target.k && fit.target.k <= 1) return fit.target
  if (!fit && k <= 1) return zoomIdentity
  // Allow an edge node to be centred when a panel is open. Otherwise stay
  // within the map and never pan past its boundaries at the overview scale.
  const cx = fit ? layout.room.width / 2 : 0
  const cy = fit ? layout.room.height / 2 : 0
  const dx = clamp(x, (fit ? cx : layout.width) - layout.width * k, cx)
  const dy = clamp(y, (fit ? cy : layout.height) - layout.height * k, cy)
  return dx === x && dy === y ? camera : zoomIdentity.translate(dx, dy).scale(k)
}

export function zoomCamera(layout, fit, camera, factor) {
  const { width, height } = fit ? layout.room : layout
  let cx = width / 2,
    cy = height / 2
  if (fit) {
    const px = camera.applyX(fit.x),
      py = camera.applyY(fit.y)
    if (px >= 0 && px <= width && py >= 0 && py <= height) {
      cx = px
      cy = py
    }
  }
  const k = clamp(camera.k * factor, fit?.min ?? 1, maxZoom)
  return constrainCamera(layout, fit, cameraAt(camera.invertX(cx), camera.invertY(cy), k, cx, cy))
}

// Preserve an inspected field across portrait/landscape reflow. Its centre
// and radii are immutable even after the shared graph nodes move.
export function saveCamera(layout, fit, camera) {
  const { k } = camera
  if (fit) {
    if (k === fit.target.k && camera.x === fit.target.x && camera.y === fit.target.y) return null
    return {
      k,
      id: fit.id,
      x: camera.applyX(fit.x) / layout.room.width,
      y: camera.applyY(fit.y) / layout.room.height,
    }
  }
  if (k <= 1) return null
  const x = camera.invertX(layout.width / 2),
    y = camera.invertY(layout.height / 2)
  let closest = 1.25
  let anchor = { k, x: x / layout.width, y: y / layout.height }
  for (const sector of layout.sectors) {
    const u = (x - sector.x) / sector.radius,
      v = (y - sector.y) / sector.radius
    const distance = Math.hypot(u, v)
    if (distance < closest) {
      closest = distance
      anchor = { k, field: sector.field, x: u, y: v }
    }
  }
  return anchor
}

export function restoreCamera(layout, fit, saved) {
  if (fit) {
    if (saved?.id !== fit.id || saved.k < fit.min) return fit.target
    return constrainCamera(
      layout,
      fit,
      cameraAt(fit.x, fit.y, saved.k, saved.x * layout.room.width, saved.y * layout.room.height),
    )
  }
  if (!saved || saved.id) return zoomIdentity
  const sector = layout.sectors.find((s) => s.field === saved.field)
  if (saved.field && !sector) return zoomIdentity
  const x = sector ? sector.x + sector.radius * saved.x : layout.width * saved.x
  const y = sector ? sector.y + sector.radius * saved.y : layout.height * saved.y
  return constrainCamera(layout, null, cameraAt(x, y, saved.k, layout.width / 2, layout.height / 2))
}
