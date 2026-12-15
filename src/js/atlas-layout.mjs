import { packEnclose, packSiblings, quadtree, group } from 'd3'

// One node per catalogue ID, even when multiple routes use the same lemma.
// References into other desks have no local verdict and are kept separate.
export function atlasGraph(rows, programs, routes, primary = true) {
  const byId = new Map()
  for (const row of rows) {
    const field = primary ? (programs.has(row.program) ? row.program : 'other') : 'correlation'
    const routeTitle = routes.get(row.route) || row.route
    byId.set(row.id, {
      ...row,
      field,
      routeTitle,
      state: row.proved ? 'proved' : 'rest',
      input: [],
      output: [],
      cuts: [],
      search: [row.id, row.text, routeTitle, row.route, row.program, programs.get(row.program)]
        .join(' ')
        .toLowerCase(),
    })
  }
  const links = []
  for (const row of rows) {
    const to = byId.get(row.id)
    // The authoring root of a cut can be several reductions away. Never
    // include it in the proof traversal unless it is an explicit dependency.
    const origin = byId.get(row.originId)
    if (origin?.cuts && origin !== to) {
      to.origin = origin
      origin.cuts.push(to)
    }
    for (const id of new Set(row.parents)) {
      if (!byId.has(id))
        byId.set(id, {
          id,
          field: 'external',
          route: 'external',
          state: 'external',
          text: id,
          search: id.toLowerCase(),
          input: [],
          output: [],
        })
      const from = byId.get(id)
      from.output.push(to)
      to.input.push(from)
      links.push({ from, to })
    }
  }
  const nodes = [...byId.values()]
  const connected = { total: 0, proved: 0, external: 0 }
  for (const node of nodes) {
    node.linked = !!(node.input.length || node.output.length)
    if (!node.linked) continue
    if (node.state === 'external') connected.external++
    else {
      connected.total++
      if (node.proved) connected.proved++
    }
  }
  return {
    nodes,
    byId,
    links,
    connected,
    total: rows.length,
    proved: rows.filter((r) => r.proved).length,
    external: nodes.length - rows.length,
    goal: nodes.find((n) => n.route === '__goal'),
  }
}

// Coordinates are fractions of the plot, excluding the control bars.
// The central area holds over half the catalogue. Small fields get extra space
// so their points and titles remain usable at the initial scale.
const wide = {
  correlation: [0.49, 0.535, 0.215, 0.407, -1],
  foundation: [0.145, 0.256, 0.114, 0.178, -1],
  grh: [0.192, 0.717, 0.079, 0.137, 1],
  exceptions: [0.837, 0.254, 0.115, 0.18, -1],
  other: [0.816, 0.705, 0.137, 0.204, 1],
  external: [0.069, 0.666, 0.036, 0.066, 1],
}
const tall = {
  correlation: [0.5, 0.5, 0.405, 0.229, -1],
  foundation: [0.225, 0.155, 0.169, 0.094, -1],
  grh: [0.745, 0.15, 0.122, 0.071, -1],
  exceptions: [0.235, 0.817, 0.175, 0.105, 1],
  other: [0.765, 0.81, 0.194, 0.115, 1],
  external: [0.85, 0.254, 0.044, 0.029, 1],
}

const turn = Math.PI * (3 - Math.sqrt(5))
function placeField(field, nodes, bounds, width, height) {
  const [cx, cy, rx, ry, side] = bounds
  const x = width * cx,
    y = height * cy
  // Fit a circle in the available box. Use one scale for the packed
  // route centres, the lemma points inside them and the drawn boundary.
  const radius = Math.min(rx * width, ry * height)
  const routes = [...group(nodes, (n) => n.route)].map(([id, items]) => ({
    id,
    items,
    r: Math.sqrt(items.length) + 0.72,
  }))
  routes.sort((a, b) => b.r - a.r || a.id.localeCompare(b.id))
  packSiblings(routes)
  const disk = packEnclose(routes)
  const spacing = radius / disk.r
  for (const cluster of routes) {
    cluster.cx = x + (cluster.x - disk.x) * spacing
    cluster.cy = y + (cluster.y - disk.y) * spacing
    cluster.radius = spacing * cluster.r
    cluster.title = cluster.items[0].routeTitle
    cluster.items.forEach((n, i) => {
      const angle = turn * i
      const rad = spacing * Math.sqrt(i)
      n.x = cluster.cx + rad * Math.cos(angle)
      n.y = cluster.cy + rad * Math.sin(angle)
      n.size = Math.min(2.1, Math.max(0.51, spacing * 0.435)) * (0.8 + ((i * 19) % 23) / 52)
    })
  }
  const offset = Math.max(16, Math.min(width < 540 ? 16 : 21, height * 0.051))
  const labelY = Math.max(offset, Math.min(height - offset, y + side * (radius + offset)))
  return {
    field,
    x,
    y,
    radius,
    side,
    labelY,
    routes,
    linked: nodes.filter((n) => n.linked).length,
    total: nodes.length,
  }
}

export function atlasLayout(graph, width, height) {
  const groups = group(graph.nodes, (n) => n.field)
  const portrait = width < height * 1.22
  const boxes = portrait ? tall : wide
  const solo = groups.size - Number(groups.has('external')) === 1
  const sectors = [...groups].map(([key, nodes]) => {
    let box = boxes[key]
    if (solo && key !== 'external') box = [0.5, 0.53, 0.36, 0.395, -1]
    if (solo && key === 'external')
      box = portrait ? [0.84, 0.916, 0.05, 0.032, 1] : [0.08, 0.7, 0.05, 0.09, 1]
    return placeField(key, nodes, box, width, height)
  })
  // Keep the external label clear of the nearest row as the plot changes shape.
  const external = sectors.find((s) => s.field === 'external')
  if (external && !solo) {
    const neighbour = sectors.find((s) => s.field === (portrait ? 'correlation' : 'grh'))
    if (neighbour && Math.abs(neighbour.labelY - external.labelY) < 36) {
      external.labelY = portrait ? neighbour.labelY + 36 : height * 0.47
    }
  }
  const tree = quadtree(
    graph.nodes,
    (n) => n.x,
    (n) => n.y,
  )
  // A shallow signed bend separates opposing links and leaves the endpoints
  // exact. Animation follows the same quadratic Bézier as the stroke.
  const links = graph.links.map(({ from: a, to: b }, i) => {
    const dx = b.x - a.x,
      dy = b.y - a.y
    const bend = 0.055 + ((i * 13) % 9) * 0.008
    return {
      a,
      b,
      x: (a.x + b.x) / 2 - dy * bend,
      y: (a.y + b.y) / 2 + dx * bend,
      length: Math.hypot(dx, dy),
    }
  })
  const incoming = group(links, (link) => link.b)
  const outgoing = group(links, (link) => link.a)
  // Keep the pinned panel below the graph on narrow screens. Short,
  // landscape screens have room for a side panel instead.
  const compact = width < 720 && (width < 400 || height > 320)
  const panel = Math.round(
    compact ? Math.min(282, height * 0.52) : Math.min(width * 0.49, 336, Math.max(240, width * 0.36)),
  )
  const room = compact ? { width, height: height - panel } : { width: width - panel - 20, height }
  return { width, height, tree, sectors, links, graph, portrait, compact, panel, room, incoming, outgoing }
}

// Restrict hit tests to nearby quadtree leaves even when a filter matches
// thousands of lemmas. Pinned nodes take priority over unhighlighted ones.
export function findAtlasNode(tree, { focus, matches }, x, y, radius) {
  const subset = focus?.nodes || matches
  if (!subset) return tree.find(x, y, radius)
  let nearest,
    best = radius ** 2
  tree.visit((quad, x0, y0, x1, y1) => {
    if (x0 > x + radius || x1 < x - radius || y0 > y + radius || y1 < y - radius) return true
    if (quad.length) return false
    for (let leaf = quad; leaf; leaf = leaf.next) {
      const n = leaf.data
      if (!subset.has(n)) continue
      const distance = (x - n.x) ** 2 + (y - n.y) ** 2
      if (distance < best) {
        best = distance
        nearest = n
      }
    }
  })
  return nearest || (matches ? undefined : tree.find(x, y, radius))
}

export function traceAtlas(node, deep) {
  if (!node) return null
  function walk(key) {
    // Breadth-first distances place a shared premise in its nearest layer.
    const depths = new Map([[node, 0]])
    for (const [at, depth] of depths) {
      if (!deep && depth) continue
      for (const next of at[key]) {
        if (!depths.has(next)) depths.set(next, depth + 1)
      }
    }
    return depths
  }
  const before = walk('input')
  const after = walk('output')
  return { node, before, after, nodes: new Set([...before.keys(), ...after.keys()]) }
}

// Keep the two traversals independent: a branch that shares an input is not
// a descendant. No full-catalogue scan on pointer movement.
export function previewTrace(layout, node) {
  const focus = traceAtlas(node, true)
  const paths = []
  const used = new Set()
  for (const [side, index] of [
    ['before', layout.incoming],
    ['after', layout.outgoing],
  ]) {
    for (const [at, depth] of focus[side]) {
      for (const link of index.get(at) || []) {
        if (used.has(link)) continue
        used.add(link)
        paths.push({ link, side, depth })
      }
    }
  }
  return { ...focus, paths }
}

export function searchAtlas(graph, value, state = 'all', linkedOnly = false) {
  const q = value.trim().toLowerCase()
  if (!q && state === 'all' && !linkedOnly) return null
  const nodes = graph.nodes.filter(
    (n) =>
      (!linkedOnly || n.linked) && (state === 'all' || n.state === state) && (!q || n.search.includes(q)),
  )
  if (q) {
    const exact = nodes.findIndex((n) => n.id.toLowerCase() === q)
    if (exact > 0) nodes.unshift(...nodes.splice(exact, 1))
  }
  return new Set(nodes)
}
