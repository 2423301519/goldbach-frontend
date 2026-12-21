import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { languageLink, routeFor } from '../src/js/routes.mjs'
import {
  MAX_STAGE_MS,
  MAX_TOTAL_MS,
  MIN_STAGE_MS,
  MIN_TOTAL_MS,
  STAGE_COUNT,
  TOOL_CATALOG_SIZE,
  compactNumberLabel,
  createVerificationPlan,
  evaluateProgress,
  formatVerdictReceipt,
  normalizeCatalog,
  randomBigEven,
  validateEvenInput,
} from '../src/js/counterexample.mjs'

const rawCatalog = JSON.parse(
  readFileSync(new URL('../src/content/math-tools.json', import.meta.url), 'utf8'),
)
const catalog = normalizeCatalog(rawCatalog)

test('counterexample route resolves cleanly under /community/ and preserves language switching', () => {
  assert.deepEqual(routeFor('/community/', '?view=counterexample&lang=zh'), { page: 'counterexample' })
  assert.deepEqual(routeFor('/community/', '?lang=zh'), { page: 'community' })
  assert.equal(
    languageLink('https://www.goldbach.tech/community/?view=counterexample&lang=zh', 'en'),
    '/community/?view=counterexample&lang=en',
  )
})

test('math-tools catalog contains exactly 1,000 unique bilingual mathematical tools', () => {
  assert.equal(catalog.length, TOOL_CATALOG_SIZE)
  assert.equal(catalog.length, 1000)
  const zhNames = new Set()
  const enNames = new Set()
  const codes = new Set()
  for (const item of catalog) {
    assert.ok(rawCatalog.fields[item.field], `Unknown field ${item.field}`)
    assert.ok(item.zh.trim().length > 0)
    assert.ok(item.en.trim().length > 0)
    assert.ok(!zhNames.has(item.zh), `Duplicate zh tool: ${item.zh}`)
    assert.ok(!enNames.has(item.en), `Duplicate en tool: ${item.en}`)
    zhNames.add(item.zh)
    enNames.add(item.en)
    codes.add(item.code)
  }
  assert.equal(zhNames.size, 1000)
  assert.equal(enNames.size, 1000)
  assert.equal(codes.size, 1000)
  assert.equal(catalog[0].code, 'MT-0001')
  assert.equal(catalog[999].code, 'MT-1000')
})

test('even integer validator supports arbitrary precision and rejects odd or too-small inputs', () => {
  assert.deepEqual(validateEvenInput(''), { ok: false, error: 'empty' })
  assert.deepEqual(validateEvenInput('abc'), { ok: false, error: 'invalid' })
  assert.deepEqual(validateEvenInput('3.14'), { ok: false, error: 'invalid' })
  assert.deepEqual(validateEvenInput('-8'), { ok: false, error: 'too_small' })
  assert.deepEqual(validateEvenInput('0'), { ok: false, error: 'too_small' })
  assert.deepEqual(validateEvenInput('2'), { ok: false, error: 'too_small' })
  assert.deepEqual(validateEvenInput('3'), { ok: false, error: 'too_small' })
  assert.deepEqual(validateEvenInput('17'), { ok: false, error: 'odd' })
  assert.deepEqual(validateEvenInput('9999999999999999999999999999999'), { ok: false, error: 'odd' })
  assert.deepEqual(validateEvenInput('2'.repeat(10001)), { ok: false, error: 'too_long' })

  const small = validateEvenInput(' 0004 ')
  assert.equal(small.ok, true)
  assert.equal(small.value, '4')
  assert.equal(small.bitLength, 3)

  const grouped = validateEvenInput('4,000,000,000,000,000,002')
  assert.equal(grouped.ok, true)
  assert.equal(grouped.value, '4000000000000000002')
  assert.equal(grouped.display, '4,000,000,000,000,000,002')

  const huge = validateEvenInput('1' + '0'.repeat(499) + '8')
  assert.equal(huge.ok, true)
  assert.equal(huge.digits, 501)
  assert.match(compactNumberLabel(huge.value, 'zh'), /共 501 位/)

  const generated = randomBigEven(64)
  assert.equal(generated.length, 64)
  assert.equal(validateEvenInput(generated).ok, true)
})

test('verification plans sample distinct tools at ~20s each totaling ~3 minutes and converge cleanly', () => {
  for (let trial = 0; trial < 40; trial++) {
    const plan = createVerificationPlan('4000000000000000002', catalog)
    assert.equal(plan.stages.length, STAGE_COUNT)
    assert.equal(plan.catalogSize, 1000)
    assert.ok(
      plan.totalDurationMs >= MIN_TOTAL_MS && plan.totalDurationMs <= MAX_TOTAL_MS,
      `totalDurationMs out of ~3 min range: ${plan.totalDurationMs}`,
    )
    const pickedCodes = new Set(plan.stages.map((s) => s.tool.code))
    assert.equal(pickedCodes.size, STAGE_COUNT)
    let expectedStart = 0
    for (const stage of plan.stages) {
      assert.equal(stage.startMs, expectedStart)
      assert.ok(
        stage.durationMs >= MIN_STAGE_MS && stage.durationMs <= MAX_STAGE_MS,
        `stage duration out of ~20s window: ${stage.durationMs}`,
      )
      expectedStart = stage.endMs
    }
    assert.equal(expectedStart, plan.totalDurationMs)
  }

  const plan = createVerificationPlan('100', catalog)
  const start = evaluateProgress(plan, 0, 'zh')
  assert.equal(start.done, false)
  assert.equal(start.activeIndex, 0)
  assert.equal(start.completedCount, 0)
  assert.ok(start.visibleLogs.length >= 3)

  const secondStage = evaluateProgress(plan, plan.stages[1].startMs + 1000, 'zh')
  assert.equal(secondStage.done, false)
  assert.equal(secondStage.activeIndex, 1)
  assert.equal(secondStage.completedCount, 1)
  assert.ok(secondStage.visibleLogs.length > start.visibleLogs.length)

  const finished = evaluateProgress(plan, plan.totalDurationMs, 'zh')
  assert.equal(finished.done, true)
  assert.equal(finished.overallRatio, 1)
  assert.equal(finished.remainingMs, 0)
  assert.equal(finished.completedCount, STAGE_COUNT)
  assert.match(finished.visibleLogs.at(-1).text, /终审判定/)

  const receiptZh = formatVerdictReceipt(plan, 'zh')
  assert.match(receiptZh, /该偶数不是哥德巴赫反例。/)
  const receiptEn = formatVerdictReceipt(plan, 'en')
  assert.match(receiptEn, /This even integer is not a Goldbach counterexample\./)
})
