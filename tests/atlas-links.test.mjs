import assert from 'node:assert/strict'
import test from 'node:test'
import { backgroundPaths, flowPaths } from '../src/js/atlas-links.mjs'

function paths(from, to, count, length = 120) {
  return Array.from({ length: count }, (_, i) => {
    const id = `${from}-${to}-${i}`
    const a = { id: id + '-a', field: from, x: 0, y: i * 8 }
    const b = { id: id + '-b', field: to, x: length, y: i * 8 }
    // Opposite directions share the same pair budget.
    return { link: i % 2 ? { a: b, b: a, length } : { a, b, length }, tone: 'proved' }
  })
}

const fields = ['foundation', 'correlation', 'exceptions', 'grh', 'other', 'external']
const pairs = fields.flatMap((a, i) => fields.slice(i + 1).map((b) => [a, b]))
// The weakest connection is also the most distant.
const groups = pairs.map(([a, b], i) => paths(a, b, 1 + i * 3, 900 - i * 50))
const local = paths('foundation', 'foundation', 70)

for (const [width, localCap, bridgeCap, flowCap, focusCap] of [
  [1440, 42, 30, 10, 16],
  [390, 16, 18, 5, 8],
]) {
  test(`background links at ${width}px cover all field pairs and favour stronger ones`, () => {
    const input = [...local, ...groups.flat()]
    const selected = backgroundPaths(input, width)
    assert.deepEqual(backgroundPaths(input, width), selected)
    const used = new Set(selected)
    assert.equal(used.size, selected.length)
    assert.ok(selected.every((p) => input.includes(p)))
    assert.equal(local.filter((p) => used.has(p)).length, localCap)
    assert.equal(selected.length, localCap + bridgeCap)
    const counts = groups.map((g) => g.filter((p) => used.has(p)).length)
    assert.ok(counts.every((count) => count >= 1 && count <= 5))
    assert.deepEqual(
      counts,
      counts.toSorted((a, b) => a - b),
    )
  })

  test(`flow at ${width}px prioritises distinct bridges and fills spare slots locally`, () => {
    const bridges = backgroundPaths(groups.flat(), width)
    const lit = flowPaths([...local, ...bridges], 1, width, false)
    assert.equal(lit.length, flowCap)
    assert.ok(groups.slice(-flowCap).every((group) => group.some((path) => lit.includes(path))))
    const [short] = paths('grh', 'other', 1, width < 720 ? 28 : 50)
    const mixed = flowPaths([...local, short, ...groups[0]], 1, width, false)
    assert.equal(mixed.length, flowCap)
    assert.ok(mixed.includes(groups[0][0]))
    assert.equal(mixed.filter((p) => local.includes(p)).length, flowCap - 1)
    assert.deepEqual(flowPaths([short], 1.1, width, false), [short])

    const trace = paths('grh', 'other', 20, 28)
    assert.equal(flowPaths(trace, 1, width, true).length, 0)
    assert.equal(flowPaths(trace, 1.5, width, true).length, focusCap)
    assert.equal(flowPaths(trace, 1.5, width, false).length, width < 720 ? flowCap : 0)
  })
}

test('nearby fields retain flow priority on phones without lighting short local links', () => {
  const between = paths('correlation', 'other', 1, 46)
  const within = paths('other', 'other', 1, 46)
  const candidates = [...within, ...between]
  assert.deepEqual(flowPaths(candidates, 1, 362, false), between)
  assert.deepEqual(flowPaths(candidates, 1, 1371, false), [])
})

test('unspent budget never repeats scarce links or exceeds five per pair', () => {
  const abundant = groups.at(-1)
  const scarce = [...groups[0], ...groups[1], ...local.slice(0, 2)]
  const selected = backgroundPaths([...scarce, ...abundant], 1440)
  assert.ok(scarce.every((p) => selected.includes(p)))
  const representatives = selected.filter((p) => abundant.includes(p))
  assert.equal(representatives.length, 5)
  assert.notEqual(representatives[0].link.a.field, representatives[1].link.a.field)
  assert.equal(selected.length, scarce.length + 5)
})
