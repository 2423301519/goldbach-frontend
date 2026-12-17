import {
  extent,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  hierarchy,
  linkHorizontal,
  rank,
  scaleLinear,
  scaleSqrt,
  tree,
} from 'd3'

// Two small trees share the selected route. Their roots sit on opposite sides of
// the progress dial, and their leaves align with the rows of the route list.
export function branchPaths(ids, incoming) {
  if (!ids.length) return []
  const root = hierarchy({ children: ids.map((id) => ({ id })) })
  const leaves = tree().size([300, 100])(root).leaves()
  const curve = linkHorizontal()
  return leaves.map(({ x, data }) => {
    const port = 150 + (x - 150) * 0.29
    return { id: data.id, d: curve({ source: [0, incoming ? x : port], target: [100, incoming ? port : x] }) }
  })
}

// Keep ancestors and descendants separate so a shared input doesn't pull in
// other branches. The real catalogue includes directed cycles.
export function routeChains(model, id) {
  const visit = (field) => {
    const seen = new Set(),
      pending = [id]
    while (pending.length) {
      const key = pending.pop()
      if (seen.has(key)) continue
      seen.add(key)
      pending.push(...(model.byId.get(key)?.[field] || []))
    }
    return seen
  }
  return { up: visit('upstream'), down: visit('feeds') }
}

export function chainOf(model, id) {
  const { up, down } = routeChains(model, id)
  return new Set([...up, ...down])
}

// The classic board counts levels back from the terminal routes. Keep
// catalogue order when breaking cycles and assign levels before filtering.
export function routeDepths(model) {
  const depths = new Map()
  const visiting = new Set()
  function depth(id) {
    if (depths.has(id)) return depths.get(id)
    if (visiting.has(id)) return 0
    visiting.add(id)
    let value = 0
    for (const next of model.byId.get(id).feeds) value = Math.max(value, 1 + depth(next))
    visiting.delete(id)
    depths.set(id, value)
    return value
  }
  for (const { id } of model.tracks) depth(id)
  return depths
}

// D3 mutates links and node positions. Never give it the live query objects.
// Settle once so zooming, hovering, and selecting never disturb other routes.
export function layoutNetwork(tracks, width, height) {
  const ids = new Set(tracks.map((t) => t.id))
  const links = tracks.flatMap((t) =>
    t.feeds.filter((id) => ids.has(id)).map((id) => ({ source: t.id, target: id })),
  )
  const narrow = width < 600
  const size = scaleSqrt([0, Math.max(1, ...tracks.map((t) => t.counts.total))], narrow ? [4, 11] : [5, 16])
  const nodes = tracks.map((t) => ({ id: t.id, track: t, r: size(t.counts.total) }))
  const h = height - 100
  const simulation = forceSimulation(nodes)
    .force('repel', forceManyBody().strength(-95))
    .force(
      'links',
      forceLink(links)
        .id((d) => d.id)
        .distance(64)
        .strength(0.19),
    )
    .force('x', forceX(0).strength((0.07 * h) / width))
    .force('y', forceY(0).strength((0.07 * width) / h))
    .force(
      'clearance',
      forceCollide((d) => d.r + 5),
    )
    .stop()
  simulation.tick(155)
  // Mix rank and distance to keep a handful of isolated routes from
  // squeezing the connected component into the middle of the viewport.
  function spread(axis, low, high) {
    const positions = nodes.map((n) => n[axis])
    const ranks = rank(positions)
    const distance = scaleLinear(extent(positions), [low, high])
    const percentile = scaleLinear([0, nodes.length - 1], [low, high])
    nodes.forEach((n, i) => {
      n[axis] = 0.32 * distance(positions[i]) + 0.68 * percentile(ranks[i])
      n.vx = n.vy = 0
    })
  }
  spread('x', narrow ? 20 : 39, width - (narrow ? 20 : 39))
  spread('y', 33, height - 64)
  const separate = forceSimulation(nodes)
    .force('avoid', forceCollide((d) => d.r + (narrow ? 4 : 8)).iterations(3))
    .stop()
  for (let i = 0; i < 16; i++) {
    separate.tick()
    for (const n of nodes) {
      n.x = Math.max(n.r + 7, Math.min(width - n.r - 7, n.x))
      n.y = Math.max(n.r + 16, Math.min(height - n.r - 40, n.y))
    }
  }
  return { nodes, links }
}
