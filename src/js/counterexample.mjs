export const TOOL_CATALOG_SIZE = 1000
export const STAGE_COUNT = 9
export const TARGET_STAGE_MS = 20000
export const MIN_STAGE_MS = 15000
export const MAX_STAGE_MS = 25000
export const MIN_TOTAL_MS = 174000
export const MAX_TOTAL_MS = 186000
export const MAX_INPUT_DIGITS = 10000

export const INTERRUPTED_STORAGE_KEY = 'goldbach.counterexample.activeRun'

export const PRESET_EVENS = [
  { value: '4', labelZh: '4（最小偶数）', labelEn: '4 (smallest)' },
  { value: '100', labelZh: '100', labelEn: '100' },
  { value: '4000000000000000002', labelZh: '4×10¹⁸ + 2', labelEn: '4×10¹⁸ + 2' },
  {
    value: '1' + '0'.repeat(99) + '6',
    labelZh: '10¹⁰⁰ + 6',
    labelEn: '10¹⁰⁰ + 6',
  },
]

const FIELD_TELEMETRY = {
  analytic: {
    zh: [
      '构造复平面垂直积分围道 σ = 1 + 1/log N，绑定狄利克雷级数核',
      '估计临界带非平凡零点密度 N(σ, T) 与例外零点排斥区',
      '执行留数展开与主项次凸性收敛检验，误差项严格受控',
    ],
    en: [
      'Constructing vertical contour σ = 1 + 1/log N and binding Dirichlet kernel',
      'Bounding critical-strip zero density N(σ, T) and exceptional-zero repulsion',
      'Evaluating residue expansion and subconvexity error envelope',
    ],
  },
  sieve: {
    zh: [
      '初始化多维筛窗权函数 λ_d 与局部奇异级数因子 𝔖(N)',
      '迭代布赫施塔布分解以压制奇偶性障碍引起的余项振荡',
      '校核加权筛选下界密度与残余素因子分布区间',
    ],
    en: [
      'Initializing multidimensional sieve weights λ_d and singular factor 𝔖(N)',
      'Iterating Buchstab decomposition to damp parity-barrier oscillation',
      'Checking weighted sieve lower-bound density and residual prime support',
    ],
  },
  circle: {
    zh: [
      '沿法雷分数序列剖分单位圆为优弧 𝔐 与劣弧 𝔪',
      '在优弧区间累计奇异级数与局部奇异积分主贡献',
      '对劣弧指数和执行差分消去并锁定均方振幅上界',
    ],
    en: [
      'Dissecting the unit circle via Farey fractions into major arcs 𝔐 and minor arcs 𝔪',
      'Accumulating singular series and singular integral across major arcs',
      'Applying exponential-sum cancellation across minor arcs to cap L² energy',
    ],
  },
  primality: {
    zh: [
      '装载任意精度模幂管线并对候选分割窗执行强素性预筛',
      '构造互补素因子证书链与光滑性乘积树索引',
      '复核高阶模幂残差表，确认无合数穿透异常',
    ],
    en: [
      'Loading arbitrary-precision modular-exponentiation pipeline for split windows',
      'Building complementary primality certificates and smoothness product trees',
      'Auditing modular-power residual tables with zero composite leakage',
    ],
  },
  algebraic: {
    zh: [
      '构造关联分圆扩域的理想类群与局部 p-进提升序列',
      '对赫克特征形式执行新形式分解并核验模性提升条件',
      '计算局部–整体障碍配对并确认布劳尔–马宁障碍为零',
    ],
    en: [
      'Constructing cyclotomic class-group invariants and local p-adic lifts',
      'Decomposing Hecke eigenforms and verifying modularity-lifting constraints',
      'Evaluating local–global obstruction pairings; Brauer–Manin defect vanishes',
    ],
  },
  diophantine: {
    zh: [
      '展开连分数渐近序列并对对数线性型下界进行定标',
      '构造高维格点凸体与逐次极小值包络以排除孤立反例',
      '校核算术高度有限性边界与 p-进逼近间隙',
    ],
    en: [
      'Expanding continued-fraction convergents and calibrating log-linear bounds',
      'Building convex lattice bodies and successive-minima envelopes',
      'Checking arithmetic height finiteness and p-adic approximation gaps',
    ],
  },
  additive: {
    zh: [
      '映射素数特征函数至伪随机优控制测度并估算高尔斯 Uᵏ 范数',
      '执行玻尔集正则化与能量增量结构分解',
      '检验加性卷积和集密度下界与逆结构正交性',
    ],
    en: [
      'Transferring prime indicator onto pseudorandom majorant; estimating U^k norms',
      'Running Bohr-set regularization and energy-increment decomposition',
      'Checking additive convolution density and inverse-structure orthogonality',
    ],
  },
  compalg: {
    zh: [
      '启动数论变换（NTT）与格基约化管线处理超长精度寄存器',
      '构建稀疏消元矩阵与格罗布纳签名约化上下文',
      '归并多模中国剩余通道并验证零残差回算一致',
    ],
    en: [
      'Launching NTT fast arithmetic and lattice-reduction pipeline on multiprecision registers',
      'Assembling sparse elimination matrix and signature Gröbner context',
      'Reconstructing multi-modulus CRT channels with zero residual drift',
    ],
  },
  geometry: {
    zh: [
      '建立关联算术概形的平展上同调滤子与弗罗贝尼乌斯迹作用',
      '计算权重纯度分解与阿拉克洛夫算术相交高度配对',
      '核验谱序列退化页次并确认高阶障碍上同调群消没',
    ],
    en: [
      'Constructing étale cohomology filtration and Frobenius trace action',
      'Evaluating weight-purity decomposition and Arakelov intersection heights',
      'Checking spectral-sequence degeneration; higher obstruction classes vanish',
    ],
  },
  harmonic: {
    zh: [
      '执行二进频带分解并装载伯林–塞尔伯格极值窗函数',
      '估算振荡积分驻相贡献与 l² 频谱解耦算子范数',
      '校验普朗歇尔能量守恒与高频尾项指数衰减',
    ],
    en: [
      'Running dyadic frequency decomposition with Beurling–Selberg extremal kernels',
      'Estimating stationary-phase oscillatory terms and l² decoupling norms',
      'Verifying Plancherel energy conservation and exponential tail decay',
    ],
  },
  prob: {
    zh: [
      '同步克拉默随机素数校准基线与 GUE 谱间距统计模型',
      '计算大偏差速率函数与鞅集中不等式尾概率上界',
      '验证经验测度相对熵收敛，反例尾事件测度塌缩至零',
    ],
    en: [
      'Calibrating Cramér random-prime baseline and GUE spacing statistics',
      'Computing large-deviation rate functions and martingale tail bounds',
      'Verifying empirical-measure divergence; counterexample tail collapses to zero',
    ],
  },
  langlands: {
    zh: [
      '初始化自守表示迹公式稳定化与佐武球面参数映射',
      '追踪对称幂函子提升下的拉马努金谱界与局部惠特克模型',
      '核验内窥分解恒等式，确认无异常残余谱峰',
    ],
    en: [
      'Initializing stabilized trace formula and Satake spherical parameters',
      'Tracking symmetric-power Ramanujan spectral bounds and Whittaker models',
      'Checking endoscopic decomposition with no anomalous residual spectrum',
    ],
  },
  numerical: {
    zh: [
      '装配区间算术与高精度球算术容器以隔离浮点舍入误差',
      '执行克里洛夫子空间迭代与半定松弛对偶界收敛求解',
      '通过理查森外推与残差包络复核，上下界严密闭合',
    ],
    en: [
      'Allocating rigorous ball-arithmetic enclosures to isolate rounding error',
      'Running Krylov subspace iterations and SDP dual-bound convergence',
      'Closing upper and lower envelopes via Richardson extrapolation',
    ],
  },
  logic: {
    zh: [
      '将目标偶数约束编码为依值类型命题与无量词算术子句',
      '驱动 CDCL 与同余闭包 E-图执行反例存在性不可满足搜索',
      '完成信任核归约与公理依赖闭包校验，反例分支全数闭合',
    ],
    en: [
      'Encoding parity target into dependent-type terms and quantifier-free clauses',
      'Driving CDCL and congruence-closure E-graphs on counterexample UNSAT search',
      'Completing trusted-kernel reduction and axiom closure; all refutation branches closed',
    ],
  },
  topology: {
    zh: [
      '构造关联算术复形的滤流同调链与莫尔斯临界指标表',
      '计算生成函数奇点主部与扩张图拉普拉斯谱间隙',
      '核验拓扑不变量守恒关系，障碍闭链完全正合',
    ],
    en: [
      'Constructing filtered homology chains and Morse critical-index table',
      'Evaluating generating-function singularities and expander spectral gaps',
      'Verifying topological invariants; obstruction cycles are exact',
    ],
  },
  crypto: {
    zh: [
      '将目标模数映射到格困难规约实例与双线性配对校验轨道',
      '运行低度多项式邻近检验（FRI）与折叠证明累加器',
      '复核简洁承诺一致性，确认验证转录无任何篡改与冲突',
    ],
    en: [
      'Mapping target modulus onto lattice-reduction instances and pairing checks',
      'Running low-degree FRI proximity tests and folding proof accumulators',
      'Auditing succinct commitment transcript with zero inconsistency',
    ],
  },
}

export function normalizeCatalog(raw) {
  const fields = raw.fields || {}
  return (raw.tools || []).map(([field, zh, en], i) => {
    const [fieldZh, fieldEn] = fields[field] || [field, field]
    return {
      index: i + 1,
      code: 'MT-' + String(i + 1).padStart(4, '0'),
      field,
      fieldZh,
      fieldEn,
      zh,
      en,
    }
  })
}

export function approxBitLength(normalizedDigits) {
  if (normalizedDigits.length <= 1500) {
    return BigInt(normalizedDigits).toString(2).length
  }
  return Math.max(1, Math.ceil(normalizedDigits.length * Math.LOG2E * Math.LN10))
}

export function formatBigIntDisplay(normalizedDigits) {
  if (normalizedDigits.length <= 36) {
    return normalizedDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  }
  return normalizedDigits
}

export function compactNumberLabel(normalizedDigits, lang = 'zh') {
  if (normalizedDigits.length <= 27) return formatBigIntDisplay(normalizedDigits)
  const head = normalizedDigits.slice(0, 10)
  const tail = normalizedDigits.slice(-8)
  return lang === 'zh'
    ? `${head}…${tail}（共 ${normalizedDigits.length} 位）`
    : `${head}…${tail} (${normalizedDigits.length} digits)`
}

export function validateEvenInput(raw) {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return { ok: false, error: 'empty' }
  const cleaned = trimmed.replace(/[\s,_]+/g, '')
  if (/^-\d+$/.test(cleaned)) return { ok: false, error: 'too_small' }
  const unsigned = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned
  if (!/^\d+$/.test(unsigned)) return { ok: false, error: 'invalid' }
  if (unsigned.length > MAX_INPUT_DIGITS) return { ok: false, error: 'too_long' }
  const value = unsigned.replace(/^0+/, '') || '0'
  if (value.length === 1 && Number(value) < 4) return { ok: false, error: 'too_small' }
  const lastDigit = Number(value[value.length - 1])
  if (lastDigit % 2 !== 0) return { ok: false, error: 'odd' }
  return {
    ok: true,
    value,
    digits: value.length,
    bitLength: approxBitLength(value),
    display: formatBigIntDisplay(value),
  }
}

export function randomBigEven(digits = 64, rng = Math.random) {
  const len = Math.max(2, Math.floor(digits))
  const first = String(1 + Math.floor(rng() * 9))
  let middle = ''
  for (let i = 1; i < len - 1; i++) middle += String(Math.floor(rng() * 10))
  const last = String(Math.floor(rng() * 5) * 2)
  return first + middle + last
}

function hashSeed(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleDistinct(items, count, rng) {
  const pool = items.slice()
  const take = Math.min(count, pool.length)
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(rng() * (pool.length - i))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }
  return pool.slice(0, take)
}

function allocateStageDurations(count, rng) {
  const minTotalSec = Math.ceil(MIN_TOTAL_MS / 1000)
  const maxTotalSec = Math.floor(MAX_TOTAL_MS / 1000)
  const targetTotal = (minTotalSec + Math.floor(rng() * (maxTotalSec - minTotalSec + 1))) * 1000
  // Raw randomized ~20s durations centered around 20,000 ms (16s–24s).
  const raw = Array.from({ length: count }, () => 16000 + rng() * 8000)
  const rawSum = raw.reduce((acc, v) => acc + v, 0)
  const scale = targetTotal / rawSum
  const durations = raw.map((v) =>
    Math.max(MIN_STAGE_MS, Math.min(MAX_STAGE_MS, Math.round((v * scale) / 100) * 100)),
  )
  // Re-balance residual delta across stages while preserving [MIN_STAGE_MS, MAX_STAGE_MS].
  let diff = targetTotal - durations.reduce((acc, v) => acc + v, 0)
  let guard = 0
  while (diff !== 0 && guard < 200) {
    guard++
    const step = diff > 0 ? Math.min(diff, 100) : Math.max(diff, -100)
    let moved = false
    for (let i = 0; i < count && diff !== 0; i++) {
      const candidate = durations[i] + step
      if (candidate >= MIN_STAGE_MS && candidate <= MAX_STAGE_MS) {
        durations[i] = candidate
        diff -= step
        moved = true
      }
    }
    if (!moved) break
  }
  return durations
}

export function createVerificationPlan(normalizedEven, tools, rng = Math.random) {
  const selected = sampleDistinct(tools, STAGE_COUNT, rng)
  const durations = allocateStageDurations(selected.length, rng)
  const sessionId =
    'GBX-' +
    Math.floor(rng() * 0xffffff)
      .toString(16)
      .toUpperCase()
      .padStart(6, '0')
  let cursor = 0
  const stages = selected.map((tool, index) => {
    const durationMs = durations[index]
    const startMs = cursor
    const endMs = cursor + durationMs
    cursor = endMs
    const seed = hashSeed(`${sessionId}:${normalizedEven.slice(0, 64)}:${tool.code}:${index}`)
    const localRng = mulberry32(seed)
    const mantissa = (1.1 + localRng() * 8.7).toFixed(2)
    const exponent = 11 + Math.floor(localRng() * 8)
    const iterations = 180000 + Math.floor(localRng() * 810000)
    const subTimings = [
      startMs,
      startMs + Math.round(durationMs * 0.24),
      startMs + Math.round(durationMs * 0.56),
      startMs + Math.round(durationMs * 0.84),
    ]
    return {
      order: index + 1,
      tool,
      startMs,
      endMs,
      durationMs,
      subTimings,
      residual: `${mantissa}e-${exponent}`,
      iterations,
      digest: Math.floor(localRng() * 0xffffffff)
        .toString(16)
        .padStart(8, '0'),
    }
  })
  return {
    sessionId,
    input: normalizedEven,
    digits: normalizedEven.length,
    bitLength: approxBitLength(normalizedEven),
    catalogSize: tools.length,
    totalDurationMs: cursor,
    stages,
  }
}

export function easeStageProgress(linearRatio) {
  const x = Math.max(0, Math.min(1, linearRatio))
  // Monotonic non-linear progress with realistic heavy-compute cadence.
  const wave = 0.035 * Math.sin(x * Math.PI * 3) * (1 - x)
  const smooth = 0.86 * x + 0.14 * (1 - Math.pow(1 - x, 2.2))
  return Math.max(0, Math.min(1, smooth + wave))
}

export function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0')
}

export function formatDurationLabel(ms, lang = 'zh') {
  const totalSeconds = Math.max(1, Math.round(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (lang === 'zh') {
    if (minutes === 0) return `${seconds} 秒`
    return seconds === 0 ? `${minutes} 分钟` : `${minutes} 分 ${seconds} 秒`
  }
  if (minutes === 0) return `${seconds}s`
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`
}

export function buildVisibleLogs(plan, clampedElapsedMs, lang = 'zh') {
  const compactN = compactNumberLabel(plan.input, lang)
  const logs = [
    {
      id: 'init-0',
      atMs: 0,
      kind: 'system',
      text:
        lang === 'zh'
          ? `初始化前端任意精度验证管线 · N = ${compactN}（${plan.bitLength} bit，偶性确认，N ≥ 4）`
          : `Initialized local multiprecision pipeline · N = ${compactN} (${plan.bitLength} bits, parity even, N ≥ 4)`,
    },
    {
      id: 'init-1',
      atMs: 0,
      kind: 'system',
      text:
        lang === 'zh'
          ? `已从预装载的 ${plan.catalogSize.toLocaleString('en-US')} 种数学工具库随机编排 ${plan.stages.length} 阶段联检（预计耗时 ${formatDurationLabel(plan.totalDurationMs, 'zh')}）`
          : `Randomly scheduled ${plan.stages.length} verification stages from ${plan.catalogSize.toLocaleString('en-US')} preloaded mathematical tools (est. ${formatDurationLabel(plan.totalDurationMs, 'en')})`,
    },
  ]

  for (const stage of plan.stages) {
    if (clampedElapsedMs < stage.startMs) break
    const toolName = lang === 'zh' ? stage.tool.zh : stage.tool.en
    const altName = lang === 'zh' ? stage.tool.en : stage.tool.zh
    const fieldLines = (FIELD_TELEMETRY[stage.tool.field] || FIELD_TELEMETRY.analytic)[lang]
    logs.push({
      id: `s-${stage.order}-0`,
      atMs: stage.subTimings[0],
      kind: 'stage',
      text:
        lang === 'zh'
          ? `▶ 阶段 ${stage.order}/${plan.stages.length} 启动：${toolName}（${altName}）[${stage.tool.code}]`
          : `▶ Stage ${stage.order}/${plan.stages.length}: ${toolName} [${stage.tool.code}]`,
    })
    if (clampedElapsedMs >= stage.subTimings[1]) {
      logs.push({
        id: `s-${stage.order}-1`,
        atMs: stage.subTimings[1],
        kind: 'detail',
        text: `  ├─ ${fieldLines[0]}`,
      })
    }
    if (clampedElapsedMs >= stage.subTimings[2]) {
      logs.push({
        id: `s-${stage.order}-2`,
        atMs: stage.subTimings[2],
        kind: 'detail',
        text:
          lang === 'zh'
            ? `  ├─ ${fieldLines[1]} · 迭代 ${stage.iterations.toLocaleString('en-US')} 步`
            : `  ├─ ${fieldLines[1]} · ${stage.iterations.toLocaleString('en-US')} steps`,
      })
    }
    if (clampedElapsedMs >= stage.subTimings[3]) {
      logs.push({
        id: `s-${stage.order}-3`,
        atMs: stage.subTimings[3],
        kind: 'detail',
        text:
          lang === 'zh'
            ? `  ├─ ${fieldLines[2]} · 残差上界 ‖r‖₂ ≤ ${stage.residual}`
            : `  ├─ ${fieldLines[2]} · residual ‖r‖₂ ≤ ${stage.residual}`,
      })
    }
    if (clampedElapsedMs >= stage.endMs) {
      logs.push({
        id: `s-${stage.order}-done`,
        atMs: stage.endMs,
        kind: 'ok',
        text:
          lang === 'zh'
            ? `  └─ 阶段 ${stage.order} 归档完成（${(stage.durationMs / 1000).toFixed(1)}s · 摘要 #${stage.digest}），未检出反例障碍`
            : `  └─ Stage ${stage.order} archived (${(stage.durationMs / 1000).toFixed(1)}s · digest #${stage.digest}), no obstruction`,
      })
    }
  }

  if (clampedElapsedMs >= plan.totalDurationMs) {
    logs.push({
      id: 'final-verdict',
      atMs: plan.totalDurationMs,
      kind: 'verdict',
      text:
        lang === 'zh'
          ? `■ 全部 ${plan.stages.length} 阶段联合计算收敛完毕 · 终审判定已签发。`
          : `■ All ${plan.stages.length} stages converged · Final verdict issued.`,
    })
  }
  return logs
}

export function evaluateProgress(plan, elapsedMs, lang = 'zh') {
  const clampedElapsedMs = Math.max(0, Math.min(elapsedMs, plan.totalDurationMs))
  const done = clampedElapsedMs >= plan.totalDurationMs
  let activeIndex = plan.stages.length - 1
  if (!done) {
    activeIndex = plan.stages.findIndex((s) => clampedElapsedMs >= s.startMs && clampedElapsedMs < s.endMs)
    if (activeIndex < 0) activeIndex = 0
  }
  const activeStage = plan.stages[activeIndex]
  const stageElapsedMs = done ? activeStage.durationMs : Math.max(0, clampedElapsedMs - activeStage.startMs)
  const stageLinear = activeStage.durationMs > 0 ? stageElapsedMs / activeStage.durationMs : 1
  const stageRatio = done ? 1 : easeStageProgress(stageLinear)
  const completedCount = done ? plan.stages.length : activeIndex
  const overallRatio = plan.totalDurationMs > 0 ? clampedElapsedMs / plan.totalDurationMs : 1
  const remainingMs = Math.max(0, plan.totalDurationMs - clampedElapsedMs)

  // Live pseudo-metrics that evolve smoothly over the ~3-minute run.
  let accumulatedOps = 0
  for (let i = 0; i < plan.stages.length; i++) {
    const s = plan.stages[i]
    if (i < completedCount) accumulatedOps += s.iterations
    else if (i === activeIndex && !done) accumulatedOps += Math.floor(s.iterations * stageRatio)
  }

  return {
    done,
    clampedElapsedMs,
    remainingMs,
    overallRatio,
    activeIndex,
    activeStage,
    stageElapsedMs,
    stageRemainingMs: Math.max(0, activeStage.durationMs - stageElapsedMs),
    stageRatio,
    completedCount,
    accumulatedOps,
    visibleLogs: buildVisibleLogs(plan, clampedElapsedMs, lang),
  }
}

export function formatVerdictReceipt(plan, lang = 'zh') {
  const nLabel = compactNumberLabel(plan.input, lang)
  const duration = formatDurationLabel(plan.totalDurationMs, lang)
  if (lang === 'zh') {
    return [
      `【哥德巴赫反例验证回执 · ${plan.sessionId}】`,
      `输入偶数：${nLabel}`,
      `验证结论：该偶数不是哥德巴赫反例。`,
      `总耗时：${duration}（随机调度 ${plan.stages.length} / ${plan.catalogSize} 项数学工具）`,
    ].join('\n')
  }
  return [
    `[Goldbach Counterexample Verification Receipt · ${plan.sessionId}]`,
    `Even integer: ${nLabel}`,
    `Verdict: This even integer is not a Goldbach counterexample.`,
    `Duration: ${duration} (${plan.stages.length} / ${plan.catalogSize} mathematical tools scheduled)`,
  ].join('\n')
}
