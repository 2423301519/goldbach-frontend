import { quadtree, group, packSiblings, packEnclose } from 'd3'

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
    fields: arrangeFields(nodes),
    byId,
    links,
    connected,
    total: rows.length,
    proved: rows.filter((r) => r.proved).length,
    external: nodes.length - rows.length,
    goal: nodes.find((n) => n.route === '__goal'),
  }
}

// Cache the original golden-angle spirals in field coordinates. Resizing
// scales each whole field, including its clickable route boundaries.
const turn = Math.PI * (3 - Math.sqrt(5))
function arrangeFields(nodes) {
  return [...group(nodes, (n) => n.field)].map(([field, items]) => {
    const routes = [...group(items, (n) => n.route)].map(([id, items]) => ({
      id,
      items,
      title: items[0].routeTitle,
      r: Math.sqrt(items.length) + 0.72,
    }))
    // Pack the main proposition first so it sits near the centre.
    routes.sort(
      (a, b) =>
        Number(b.id === '__goal') - Number(a.id === '__goal') ||
        b.items.length - a.items.length ||
        a.id.localeCompare(b.id),
    )
    packSiblings(routes)
    const disk = packEnclose(routes)
    for (const route of routes) {
      route.u = (route.x - disk.x) / disk.r
      route.v = (route.y - disk.y) / disk.r
      route.r /= disk.r
      route.items.forEach((node, i) => {
        const angle = turn * i
        const radius = Math.sqrt(i) / disk.r
        node.u = route.u + radius * Math.cos(angle)
        node.v = route.v + radius * Math.sin(angle)
      })
    }
    return {
      field,
      routes,
      unit: 1 / disk.r,
      total: items.length,
      linked: items.filter((n) => n.linked).length,
    }
  })
}

// Preserve the original map's geography. Each region reserves a strip for
// its own label, above or below the stars, even on a short landscape phone.
function regions(width, height, portrait, solo, external) {
  const band = Math.min(height * (portrait ? 0.13 : 0.2), width < 720 ? 32 : height < 300 ? 38 : 48)
  const bottomRow = 1 - band / height
  function region(left, top, right, bottom, below = false, labelWidth = width * (right - left)) {
    const size = Math.min(width * (right - left), height * (bottom - top) - band)
    const x = Math.max((width * (right + left)) / 2, labelWidth / 2 - size * 0.4)
    const y = (height * (top + bottom) + (below ? -band : band)) / 2
    const maxWidth = labelWidth - 4
    const label = {
      left: Math.max(labelWidth / 2, x),
      top: y + ((below ? 1 : -1) * (size + band)) / 2,
      maxWidth,
    }
    return { x, y, radius: size / 2, label }
  }
  if (solo)
    return {
      main: region(external ? 0.19 : 0.025, 0, 0.975, external ? bottomRow : 0.97),
      external: region(0.02, 0.42, 0.155, 1, true, Math.min(144, width * 0.32)),
    }
  if (portrait)
    return {
      foundation: region(0.015, 0, 0.3, 0.327, false, width * 0.34),
      grh: region(0.714, 0, 0.95, 0.31, false, width * 0.33),
      external: region(0.43, 0, 0.55, 0.18, false, width * 0.3),
      correlation: region(0.22, 0.182, 0.74, 0.69, false, width * 0.38),
      exceptions: region(0.012, 0.616, 0.34, 1, true, width * 0.43),
      other: region(0.618, 0.585, 0.982, 1, true, width * 0.47),
    }
  const split = height < 300 ? 0.44 : 0.485
  // Keep the external label above the adjacent GRH sphere on tablets.
  const externalBottom = Math.min(bottomRow, split + (band + width * 0.072) / height)
  return {
    foundation: region(0.031, 0, 0.259, split - 0.015, false, width * 0.25),
    correlation: region(0.275, 0.035, 0.705, bottomRow),
    exceptions: region(0.722, 0, 0.952, 0.44, false, width * 0.29),
    external: region(0.033, split, 0.105, externalBottom, false, Math.min(144, width * 0.19)),
    grh: region(0.114, split + band / height, 0.27, 1, true, width * 0.29),
    other: region(0.712, 0.47, 0.952, 1, true),
  }
}

export function atlasLayout(graph, width, height) {
  const portrait = width < height * 1.22
  const solo = graph.fields.length - Number(graph.external > 0) === 1
  const spheres = regions(width, height, portrait, solo, graph.external)
  let area = 0
  const sectors = graph.fields.map(({ routes, unit, ...s }) => {
    const sphere = solo && s.field !== 'external' ? spheres.main : spheres[s.field]
    const { x, y, radius: scale } = sphere
    const step = scale * unit
    const size = Math.min(2.1, Math.max(0.51, step * 0.435))
    area += Math.PI * scale ** 2
    return {
      ...s,
      ...sphere,
      routes: routes.map((route) => {
        const radius = scale * route.r
        route.items.forEach((n, i) => {
          n.x = x + scale * n.u
          n.y = y + scale * n.v
          n.size = size * (0.8 + ((i * 19) % 23) / 52)
          n.spacing = step * Math.sqrt(Math.PI)
        })
        return { ...route, field: s.field, cx: x + scale * route.u, cy: y + scale * route.v, radius }
      }),
    }
  })
  const spacing = Math.sqrt(area / Math.max(1, graph.nodes.length))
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
  return {
    width,
    height,
    spacing,
    tree,
    sectors,
    routes: sectors.flatMap((s) => s.routes).sort((a, b) => b.radius - a.radius),
    links,
    graph,
    portrait,
    compact,
    panel,
    room,
    incoming,
    outgoing,
  }
}

// A route ID can belong to several fields. Hit-test the actual local disk.
export function routeAt(layout, x, y) {
  return layout.routes.find((r) => (x - r.cx) ** 2 + (y - r.cy) ** 2 <= r.radius ** 2)
}

// A label must fit inside both the visible viewport and its own circle.
// Use the shorter chord at the two horizontal edges of the label.
export function routeLabels(layout, { k, x, y }, { focus, matches, searching }) {
  if (k <= 1 || focus || searching) return []
  const { width, height } = layout
  const minimum = width < 720 ? 62 : 92
  const labels = []
  for (const route of layout.routes) {
    const r = route.radius * k
    if (2 * r < minimum) break
    if (!route.title || route.items.length < 2) continue
    const cx = x + route.cx * k,
      cy = y + route.cy * k
    const current = r >= Math.min(width, height) * 0.45 && Math.hypot(cx - width / 2, cy - height / 2) < r
    const top = Math.min(height - 22, Math.max(22, cy - Math.max(0, r - 78) * 0.78))
    const dy = Math.abs(cy - top) + 18
    if (dy >= r) continue
    const half = Math.sqrt(r * r - dy * dy) - 5
    const left = Math.max(6, cx - half),
      right = Math.min(width - 6, cx + half)
    if (right - left < minimum) continue
    const count = matches ? route.items.filter((n) => matches.has(n)).length : route.items.length
    if (!count) continue
    labels.push({
      route,
      count,
      current,
      style: { left: (left + right) / 2, top, maxWidth: Math.min(380, right - left) },
    })
    if (labels.length >= Math.max(4, Math.floor(width / 115))) break
  }
  return labels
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
