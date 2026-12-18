import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cameraAt,
  constrainCamera,
  fitFocus,
  restoreCamera,
  saveCamera,
  zoomCamera,
} from '../src/js/atlas-camera.mjs'
import {
  atlasGraph,
  atlasLayout,
  findAtlasNode,
  previewTrace,
  routeAt,
  routeLabels,
  searchAtlas,
  traceAtlas,
} from '../src/js/atlas-layout.mjs'

const fields = new Map([
  ['foundation', '素数权重'],
  ['correlation', '二元加法相关'],
  ['grh', '黎曼'],
  ['exceptions', '例外集合'],
])
const routes = new Map([
  ['__goal', '主命题'],
  ['r1', '路线一'],
])
const sample = [
  ['goal', 'correlation', '__goal', ['input', 'external', 'external']],
  ['input', 'foundation', 'r1', ['first', 'loop']],
  ['first', 'grh', 'r1', []],
  ['loop', 'exceptions', 'r2', ['input']],
  ['different', 'alternative', 'unlisted', ['first', 'external']],
  ['isolated', 'alternative', 'none', []],
].map(([id, program, route, parents], i) => ({
  id,
  program,
  route,
  parents,
  text: 'Test ' + id,
  proved: i === 1,
}))

test('the full atlas retains disconnected and unlisted lemmas and shares external references', () => {
  const model = atlasGraph(sample, fields, routes)
  assert.equal(model.total, 6)
  assert.equal(model.nodes.length, 7)
  assert.equal(model.links.length, 7)
  assert.equal(model.proved, 1)
  assert.equal(model.external, 1)
  assert.equal(model.goal.id, 'goal')
  assert.equal(model.byId.get('different').field, 'other')
  assert.deepEqual(
    model.byId.get('external').output.map((n) => n.id),
    ['goal', 'different'],
  )
  const ids = (nodes) => [...nodes].map((n) => n.id)
  assert.deepEqual(ids(searchAtlas(model, '路线一')), ['input', 'first'])
  assert.deepEqual(ids(searchAtlas(model, 'TEST Isolated')), ['isolated'])
  assert.deepEqual(ids(searchAtlas(model, '', 'proved')), ['input'])
  assert.deepEqual(ids(searchAtlas(model, '', 'external')), ['external'])
  assert.deepEqual(ids(traceAtlas(model.goal, false).nodes), ['goal', 'input', 'external'])
  const chain = traceAtlas(model.goal, true)
  assert.deepEqual(new Set(ids(chain.nodes)), new Set(['goal', 'input', 'external', 'first', 'loop']))
  assert.equal(traceAtlas(model.byId.get('isolated'), true).nodes.size, 1)
})

test('a portrait or landscape layout keeps every ID individually addressable', () => {
  const before = structuredClone(sample)
  const model = atlasGraph(sample, fields, routes)
  for (const [width, height] of [
    [292, 450],
    [1400, 510],
    [1000, 960],
  ]) {
    const layout = atlasLayout(model, width, height)
    assert.equal(
      layout.sectors.reduce((n, s) => n + s.total, 0),
      model.nodes.length,
    )
    for (const node of model.nodes) {
      assert.ok(node.x > 0 && node.y > 0 && node.x < width && node.y < height)
      assert.equal(layout.tree.find(node.x, node.y), node)
    }
  }
  assert.deepEqual(before, sample)
})

test('each research area occupies a separate sphere with an adjacent label', () => {
  const model = atlasGraph(sample, fields, routes)
  for (const [width, height] of [
    [292, 337],
    [376, 623],
    [554, 162],
    [1371, 567],
  ]) {
    const { sectors } = atlasLayout(model, width, height)
    assert.equal(sectors.length, 6)
    for (const { field, x, y, radius, label } of sectors) {
      assert.ok(radius > 0 && radius <= Math.min(x, width - x, y, height - y))
      assert.ok(Math.abs(label.left - x) <= radius)
      assert.ok(Math.abs(label.top - y) > radius)
      for (const n of model.nodes) {
        const inside = Math.hypot(n.x - x, n.y - y) < radius
        assert.equal(inside, n.field === field)
      }
      for (const other of sectors) {
        if (field === other.field) continue
        assert.ok(Math.hypot(x - other.x, y - other.y) > radius + other.radius)
      }
    }
  }
})

test('adding lemmas to one field leaves the other spheres in place', () => {
  const graph = atlasGraph(sample, fields, routes)
  const larger = atlasGraph([...sample, { ...sample[1], id: 'extra' }], fields, routes)
  for (const n of graph.nodes) {
    if (n.field === 'foundation') continue
    const updated = larger.byId.get(n.id)
    assert.deepEqual([n.u, n.v], [updated.u, updated.v])
  }
})

test('hover resolves indirect ancestors and descendants without following sibling branches', () => {
  const graph = atlasGraph(
    [
      ...sample,
      { id: 'end', program: 'grh', route: 'r1', parents: ['goal'] },
      { id: 'start', program: 'grh', route: 'r2', parents: [] },
      { id: 'cut', program: 'grh', route: 'r2', parents: [], originId: 'input' },
    ],
    fields,
    routes,
  )
  const layout = atlasLayout(graph, 1150, 510)
  const input = graph.byId.get('input')
  const view = previewTrace(layout, input)
  assert.equal(view.before.get(graph.byId.get('first')), 1)
  assert.equal(view.after.get(graph.byId.get('end')), 2)
  assert.equal(view.nodes.has(graph.byId.get('different')), false)
  assert.equal(view.nodes.has(graph.byId.get('external')), false)
  assert.equal(new Set(view.paths.map((p) => p.link)).size, view.paths.length)
  assert.ok(view.paths.some((p) => p.side === 'after' && p.depth === 1 && p.link.b.id === 'end'))
  const cut = graph.byId.get('cut')
  assert.equal(cut.origin, input)
  assert.deepEqual(input.cuts, [cut])
  assert.equal(previewTrace(layout, cut).paths.length, 0)
  assert.equal(input.input.includes(cut), false)
  const visible = searchAtlas(graph, '', 'all', true)
  assert.equal(visible.has(cut), false)
  assert.equal(visible.has(graph.byId.get('isolated')), false)
  assert.equal(visible.size, graph.connected.total + graph.connected.external)
  assert.ok(visible.has(graph.byId.get('external')))
})

test('filtered hit testing stays local and gives pinned nodes priority', () => {
  const graph = atlasGraph(sample, fields, routes)
  const { tree } = atlasLayout(graph, 1000, 500)
  const { goal, byId } = graph
  const pinned = byId.get('input')
  const matches = new Set([pinned])
  const atGoal = (view, radius) => findAtlasNode(tree, view, goal.x, goal.y, radius)
  assert.equal(atGoal({}, 1), goal)
  assert.equal(atGoal({ matches }, 1), undefined)
  assert.equal(atGoal({ matches }, 1000), pinned)
  const focus = { nodes: matches }
  assert.equal(atGoal({ focus }, 1), goal)
  assert.equal(atGoal({ focus }, 1000), pinned)
  const overlapping = { x: pinned.x, y: pinned.y }
  tree.add(overlapping)
  assert.equal(findAtlasNode(tree, { matches }, pinned.x, pinned.y, 1), pinned)
})

test('exact IDs remain first in search without reordering other matches', () => {
  const graph = atlasGraph(
    ['input-a', 'input-b', 'input', 'input-c'].map((id) => ({ ...sample[0], id, parents: [] })),
    fields,
    routes,
  )
  assert.deepEqual(
    [...searchAtlas(graph, 'INPUT')].map((n) => n.id),
    ['input', 'input-a', 'input-b', 'input-c'],
  )
})

test('stars keep unique route membership and hit targets across reflow and verdict changes', () => {
  const rows = Array.from({ length: 9109 }, (_, i) => ({
    id: 'star-' + i,
    // Reuse each route ID in both fields.
    route: 'route-' + (i % 47),
    program: i % 3 ? 'correlation' : 'foundation',
    parents: i ? ['star-' + (i - 1)] : ['external'],
    proved: i % 2 === 0,
  }))
  const graph = atlasGraph(rows, fields, routes)
  const changed = atlasGraph(
    rows.map((n) => ({ ...n, proved: !n.proved })),
    fields,
    routes,
  )
  const coords = (model) => model.nodes.map((n) => [n.u, n.v])
  assert.deepEqual(coords(graph), coords(changed))
  const membership = new Map(graph.nodes.map((n) => [n.id, [n.field, n.route]]))
  for (const [width, height] of [
    [362, 351],
    [1380, 570],
  ]) {
    const layout = atlasLayout(graph, width, height)
    assert.equal(layout.tree.size(), rows.length + 1)
    for (const n of graph.nodes) {
      assert.ok(n.x > 0 && n.x < width && n.y > 0 && n.y < height)
      assert.equal(findAtlasNode(layout.tree, {}, n.x, n.y, 1), n)
    }
    const target = graph.byId.get('star-4502')
    const matches = searchAtlas(graph, target.id)
    assert.equal(findAtlasNode(layout.tree, { matches }, target.x, target.y, 10), target)
    const unplaced = new Map(membership)
    for (const s of layout.sectors) {
      for (const [i, r] of s.routes.entries()) {
        assert.ok(Math.hypot(r.cx - s.x, r.cy - s.y) + r.radius <= s.radius + 1e-6)
        for (const other of s.routes.slice(i + 1)) {
          const distance = Math.hypot(r.cx - other.cx, r.cy - other.cy)
          assert.ok(distance + 1e-6 >= r.radius + other.radius, `${r.id} overlaps ${other.id} in ${s.field}`)
        }
        for (const n of r.items) {
          assert.deepEqual(unplaced.get(n.id), [s.field, r.id])
          unplaced.delete(n.id)
          assert.ok(Math.hypot(n.x - r.cx, n.y - r.cy) < r.radius)
          assert.equal(routeAt(layout, n.x, n.y), r)
        }
      }
    }
    assert.equal(unplaced.size, 0)
  }
})

test('route captions stay inside their own visible disk through deep zoom and panning', () => {
  const model = atlasGraph(
    Array.from({ length: 900 }, (_, i) => ({
      ...sample[2],
      id: String(i),
      route: 'r' + (i % 5),
    })),
    fields,
    routes,
  )
  for (const [width, height] of [
    [362, 351],
    [1371, 567],
  ]) {
    const layout = atlasLayout(model, width, height)
    assert.deepEqual(routeLabels(layout, { k: 1, x: 0, y: 0 }, {}), [])
    const target = layout.routes[0]
    for (const k of [2, 8, 24]) {
      const camera = cameraAt(target.cx, target.cy, k, width * 0.26, height / 2)
      const labels = routeLabels(layout, camera, {})
      assert.ok(labels.some(({ route }) => route === target))
      for (const { route, style } of labels) {
        for (const dx of [-style.maxWidth / 2, style.maxWidth / 2]) {
          for (const dy of [-18, 18]) {
            const x = style.left + dx,
              y = style.top + dy
            assert.ok(x >= 0 && x <= width && y >= 0 && y <= height)
            assert.equal(routeAt(layout, ...camera.invert([x, y])), route)
          }
        }
      }
    }
  }
})

test('route disks use the original golden-angle spacing and point sizes at every aspect ratio', () => {
  const rows = Array.from({ length: 800 }, (_, i) => ({
    id: 'row-' + i,
    route: i < 560 ? 'r1' : 'r2',
    program: 'correlation',
    parents: [],
  }))
  const model = atlasGraph([...sample, ...rows], fields, routes)
  for (const [width, height] of [
    [362, 352],
    [376, 624],
    [830, 233],
    [1371, 508],
  ]) {
    const layout = atlasLayout(model, width, height)
    const field = layout.sectors.find((s) => s.field === 'correlation')
    assert.equal(field.routes[0].items[0], model.goal)
    for (const { items, cx, cy, radius } of field.routes) {
      const step = radius / (Math.sqrt(items.length) + 0.72)
      const base = Math.min(2.1, Math.max(0.51, 0.435 * step))
      items.forEach((n, i) => {
        const angle = Math.PI * (3 - Math.sqrt(5)) * i
        assert.ok(Math.abs(n.x - cx - step * Math.sqrt(i) * Math.cos(angle)) < 1e-6)
        assert.ok(Math.abs(n.y - cy - step * Math.sqrt(i) * Math.sin(angle)) < 1e-6)
        assert.ok(Math.abs(n.size - base * (0.8 + ((i * 19) % 23) / 52)) < 1e-6)
      })
    }
  }
})

test('full screen and rotation keep the same part of the sphere centred', () => {
  const graph = atlasGraph(sample, fields, routes)
  const normal = atlasLayout(graph, 362, 352)
  const anchor = graph.byId.get('input')
  const camera = cameraAt(anchor.x, anchor.y, 5, normal.width / 2, normal.height / 2)
  const saved = saveCamera(normal, null, camera)
  for (const [width, height] of [
    [376, 624],
    [830, 233],
    [466, 163],
  ]) {
    const full = atlasLayout(graph, width, height)
    const restored = restoreCamera(full, null, saved)
    assert.equal(restored.k, camera.k)
    assert.ok(Math.abs(restored.invertX(width / 2) - anchor.x) < 1e-6)
    assert.ok(Math.abs(restored.invertY(height / 2) - anchor.y) < 1e-6)
    assert.deepEqual(saveCamera(full, null, restoreCamera(full, null, null)), null)
  }
})

test('same-size atlas updates keep the pinned lemma at its current zoom and screen position', () => {
  const graph = atlasGraph(sample, fields, routes)
  const layout = atlasLayout(graph, 376, 624)
  const fit = fitFocus(layout, traceAtlas(graph.goal, true))
  // A new sibling moves the selected dot, and changing its dependencies changes its auto-fit.
  const next = atlasGraph(
    [{ ...sample[0], id: 'sibling', parents: [] }, { ...sample[0], parents: [] }, ...sample.slice(1)],
    fields,
    routes,
  )
  const updated = atlasLayout(next, layout.width, layout.height)
  const nextFit = fitFocus(updated, traceAtlas(next.byId.get('goal'), true))
  assert.notEqual(nextFit.x, fit.x)
  assert.ok(fit.target.k < nextFit.min)
  for (const camera of [fit.target, zoomCamera(layout, fit, fit.target, 4).translate(5, -3)]) {
    const restored = restoreCamera(updated, nextFit, saveCamera(layout, fit, camera))
    assert.equal(restored.k, camera.k)
    assert.ok(Math.abs(restored.applyX(nextFit.x) - camera.applyX(fit.x)) < 1e-6)
    assert.ok(Math.abs(restored.applyY(nextFit.y) - camera.applyY(fit.y)) < 1e-6)
  }
  const elsewhere = cameraAt(45, 75, 8, 150, 140)
  assert.deepEqual(restoreCamera(updated, nextFit, saveCamera(layout, fit, elsewhere)), elsewhere)
})

test('a refreshed atlas keeps the viewport when unpinned or the selected lemma disappears', () => {
  const graph = atlasGraph(sample, fields, routes)
  const layout = atlasLayout(graph, 1371, 567)
  const fit = fitFocus(layout, traceAtlas(graph.goal, true))
  const camera = cameraAt(fit.x, fit.y, 4, 550, 300)
  const reduced = atlasGraph(sample.slice(1), fields, routes)
  const next = atlasLayout(reduced, layout.width, layout.height)
  for (const selection of [null, fit]) {
    const saved = saveCamera(layout, selection, camera)
    assert.deepEqual(restoreCamera(next, null, saved), camera)
  }
})

test('focused zoom keeps the selected lemma visible and returns to the actual fit below 100%', () => {
  const graph = atlasGraph(sample, fields, routes)
  const focus = traceAtlas(graph.goal, true)
  const layout = atlasLayout(graph, 376, 624)
  const fit = fitFocus(layout, focus)
  assert.ok(fit.min < 1)
  const fitted = saveCamera(layout, fit, fit.target)
  for (const n of focus.nodes) {
    assert.ok(fit.target.applyX(n.x) > 0 && fit.target.applyX(n.x) < layout.room.width)
    assert.ok(fit.target.applyY(n.y) > 0 && fit.target.applyY(n.y) < layout.room.height)
  }
  let camera = fit.target
  for (let i = 0; i < 3; i++) {
    camera = zoomCamera(layout, fit, camera, 1.8)
    assert.ok(Math.abs(camera.applyX(fit.x) - fit.target.applyX(fit.x)) < 1e-6)
    assert.ok(Math.abs(camera.applyY(fit.y) - fit.target.applyY(fit.y)) < 1e-6)
  }
  assert.deepEqual(zoomCamera(layout, fit, camera, 0.01), fit.target)
  assert.deepEqual(constrainCamera(layout, fit, fit.target.translate(20, 30)), fit.target)
  // Reflow mutates the same graph, as it does before React runs cleanup.
  const rotated = atlasLayout(graph, 830, 233)
  const nextFit = fitFocus(rotated, focus)
  assert.deepEqual(restoreCamera(rotated, nextFit, fitted), nextFit.target)
  const restored = restoreCamera(rotated, nextFit, saveCamera(layout, fit, camera))
  assert.equal(restored.k, camera.k)
  assert.ok(
    Math.abs(restored.applyX(nextFit.x) / rotated.room.width - camera.applyX(fit.x) / layout.room.width) <
      1e-6,
  )
  assert.ok(
    Math.abs(restored.applyY(nextFit.y) / rotated.room.height - camera.applyY(fit.y) / layout.room.height) <
      1e-6,
  )
})
