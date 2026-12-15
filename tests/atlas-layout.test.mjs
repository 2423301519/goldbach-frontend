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

test('lemma spirals have the same radial scale along both axes at every screen shape', () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({
    id: 'row-' + i,
    route: i < 260 ? 'r1' : 'r2',
    program: 'correlation',
    parents: [],
  }))
  const graph = atlasGraph([...sample, ...rows], fields, routes)
  for (const [width, height] of [
    [362, 352],
    [376, 624],
    [830, 233],
    [1371, 508],
  ]) {
    const layout = atlasLayout(graph, width, height)
    const field = layout.sectors.find((s) => s.field === 'correlation')
    for (const route of field.routes.filter((r) => r.items.length > 1)) {
      const distance = (n) => Math.hypot(n.x - route.cx, n.y - route.cy)
      const step = distance(route.items[1])
      assert.ok(step > 0)
      route.items.forEach((n, i) => {
        assert.ok(Math.abs(distance(n) - Math.sqrt(i) * step) < 1e-6)
      })
    }
  }
})

test('full screen and rotation preserve field proportions and the zoomed region', () => {
  const graph = atlasGraph(sample, fields, routes)
  const normal = atlasLayout(graph, 362, 352)
  const field = normal.sectors.find((s) => s.field === 'grh')
  const camera = cameraAt(field.x + 0.1 * field.radius, field.y, 5, normal.width / 2, normal.height / 2)
  const saved = saveCamera(normal, null, camera)
  for (const [width, height] of [
    [376, 624],
    [830, 233],
    [466, 163],
  ]) {
    const full = atlasLayout(graph, width, height)
    const restored = restoreCamera(full, null, saved)
    const grh = full.sectors.find((s) => s.field === 'grh')
    assert.equal(restored.k, camera.k)
    assert.ok(Math.abs(restored.invertX(width / 2) - grh.x - 0.1 * grh.radius) < 1e-6)
    assert.ok(Math.abs(restored.invertY(height / 2) - grh.y) < 1e-6)
    for (const s of full.sectors) {
      for (const route of s.routes) {
        assert.ok(Math.hypot(route.cx - s.x, route.cy - s.y) + route.radius <= s.radius + 1e-6)
      }
    }
  }
})

test('focused zoom keeps the selected lemma visible and returns to the actual fit below 100%', () => {
  const graph = atlasGraph(sample, fields, routes)
  const focus = traceAtlas(graph.goal, true)
  const layout = atlasLayout(graph, 376, 624)
  const fit = fitFocus(layout, focus)
  assert.ok(fit.min < 1)
  assert.equal(saveCamera(layout, fit, fit.target), null)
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
