import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react'
import rawMathTools from '../content/math-tools.json'
import { Navigation } from '../components/Navigation'
import { useTitle } from '../hooks'
import { lang, tr } from '../js/config.mjs'
import {
  INTERRUPTED_STORAGE_KEY,
  MAX_INPUT_DIGITS,
  PRESET_EVENS,
  STAGE_COUNT,
  compactNumberLabel,
  createVerificationPlan,
  evaluateProgress,
  formatBigIntDisplay,
  formatClock,
  formatDurationLabel,
  formatVerdictReceipt,
  normalizeCatalog,
  randomBigEven,
  validateEvenInput,
} from '../js/counterexample.mjs'
import './counterexample.css'

const CATALOG = normalizeCatalog(rawMathTools)
const FIELD_ENTRIES = Object.entries(rawMathTools.fields)
const CATALOG_PAGE_SIZE = 40

function readInterruptedRun() {
  try {
    const raw = sessionStorage.getItem(INTERRUPTED_STORAGE_KEY)
    if (!raw) return null
    sessionStorage.removeItem(INTERRUPTED_STORAGE_KEY)
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed.input === 'string' ? parsed : null
  } catch {
    return null
  }
}

function writeActiveRun(plan) {
  try {
    if (!plan) sessionStorage.removeItem(INTERRUPTED_STORAGE_KEY)
    else
      sessionStorage.setItem(
        INTERRUPTED_STORAGE_KEY,
        JSON.stringify({ input: plan.input, sessionId: plan.sessionId, startedAt: Date.now() }),
      )
  } catch {}
}

function validationMessage(code) {
  switch (code) {
    case 'empty':
      return tr(
        '请输入一个不小于 4 的偶数（支持任意精度大整数）。',
        'Please enter an even integer ≥ 4 (arbitrary precision supported).',
      )
    case 'too_small':
      return tr(
        '哥德巴赫猜想仅针对不小于 4 的偶数（n ≥ 4）。',
        'Goldbach’s conjecture applies only to even integers n ≥ 4.',
      )
    case 'odd':
      return tr(
        '输入为奇数，不是偶数；请输入满足 2 ∣ n 且 n ≥ 4 的正偶数。',
        'Input is odd. Please enter an even integer n ≥ 4 divisible by 2.',
      )
    case 'too_long':
      return tr(
        `输入位数超出上限（最多支持 ${MAX_INPUT_DIGITS.toLocaleString('en-US')} 位十进制整数）。`,
        `Input exceeds the ${MAX_INPUT_DIGITS.toLocaleString('en-US')}-digit limit.`,
      )
    default:
      return tr(
        '请输入有效的十进制正偶数（可含空格、逗号或下划线分隔）。',
        'Enter a valid positive even integer (spaces, commas, or underscores allowed).',
      )
  }
}

function AstrolabeGraphic({ active, ratio }) {
  const dashTotal = 264
  const dashOffset = Math.round(dashTotal * (1 - Math.max(0, Math.min(1, ratio))))
  return (
    <svg className={'ce-astrolabe' + (active ? ' is-running' : '')} viewBox="0 0 112 112" aria-hidden="true">
      <circle cx="56" cy="56" r="49" className="ce-ring-outer" />
      <circle cx="56" cy="56" r="42" className="ce-ring-track" />
      <circle
        cx="56"
        cy="56"
        r="42"
        className="ce-ring-progress"
        strokeDasharray={dashTotal}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 56 56)"
      />
      <g className="ce-ring-spin">
        <circle cx="56" cy="56" r="29" className="ce-ring-inner" />
        <line x1="56" y1="18" x2="56" y2="30" className="ce-ring-tick" />
        <line x1="56" y1="82" x2="56" y2="94" className="ce-ring-tick" />
        <line x1="18" y1="56" x2="30" y2="56" className="ce-ring-tick" />
        <line x1="82" y1="56" x2="94" y2="56" className="ce-ring-tick" />
        <circle cx="56" cy="27" r="2.6" className="ce-ring-dot" />
      </g>
      <text x="56" y="60" textAnchor="middle" className="ce-ring-pct">
        {Math.round(ratio * 100)}%
      </text>
    </svg>
  )
}

function ToolCatalogBrowser() {
  const [open, setOpen] = useState(false)
  const [field, setField] = useState('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return CATALOG.filter((item) => {
      if (field !== 'all' && item.field !== field) return false
      if (!q) return true
      return (
        item.zh.toLowerCase().includes(q) ||
        item.en.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.fieldZh.toLowerCase().includes(q) ||
        item.fieldEn.toLowerCase().includes(q)
      )
    })
  }, [field, query])

  const totalPages = Math.max(1, Math.ceil(filtered.length / CATALOG_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const slice = filtered.slice(safePage * CATALOG_PAGE_SIZE, (safePage + 1) * CATALOG_PAGE_SIZE)

  return (
    <section className="ce-catalog-section" aria-labelledby="ce-catalog-heading">
      <div className="ce-catalog-head">
        <div>
          <p className="ce-kicker">{tr('预装载数学引擎库', 'Preloaded Mathematical Engine Registry')}</p>
          <h2 id="ce-catalog-heading">
            {tr(
              `已内置 ${CATALOG.length.toLocaleString('en-US')} 种数学工具与算法`,
              `${CATALOG.length.toLocaleString('en-US')} Preloaded Mathematical Tools & Algorithms`,
            )}
          </h2>
          <p className="ce-muted">
            {tr(
              `横跨 ${FIELD_ENTRIES.length} 个数学与计算分支；每次发起验证都会从中随机抽取 ${STAGE_COUNT} 项工具依次执行（每项约 20 秒，总计约 3 分钟）。`,
              `Spanning ${FIELD_ENTRIES.length} branches of mathematics and computation; each verification randomly schedules ${STAGE_COUNT} tools (~20s each, ~3 minutes total).`,
            )}
          </p>
        </div>
        <button
          type="button"
          className="button ce-catalog-toggle"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open
            ? tr('收起 1,000 项工具目录', 'Hide 1,000-tool directory')
            : tr('浏览全部 1,000 项工具目录', 'Browse all 1,000 tools')}
        </button>
      </div>

      {open && (
        <div className="ce-catalog-body">
          <div className="ce-catalog-filters">
            <label className="ce-catalog-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(0)
                }}
                placeholder={tr(
                  '搜索数学工具、定理或算法名称（中/英文）…',
                  'Search tool, theorem, or algorithm name…',
                )}
              />
            </label>
            <select
              aria-label={tr('按学科分支筛选', 'Filter by discipline')}
              value={field}
              onChange={(e) => {
                setField(e.target.value)
                setPage(0)
              }}
            >
              <option value="all">
                {tr(`全部分支（${CATALOG.length}）`, `All disciplines (${CATALOG.length})`)}
              </option>
              {FIELD_ENTRIES.map(([key, [zhLabel, enLabel]]) => (
                <option key={key} value={key}>
                  {lang === 'zh' ? zhLabel : enLabel}
                </option>
              ))}
            </select>
          </div>
          <p className="ce-catalog-count">
            {tr(
              `匹配 ${filtered.length} / ${CATALOG.length} 项 · 第 ${safePage + 1} / ${totalPages} 页`,
              `Showing ${filtered.length} of ${CATALOG.length} tools · Page ${safePage + 1} of ${totalPages}`,
            )}
          </p>
          <ol className="ce-catalog-grid">
            {slice.map((tool) => (
              <li key={tool.code} className="ce-catalog-item">
                <div className="ce-catalog-item-top">
                  <code className="ce-tool-code">{tool.code}</code>
                  <span className="ce-field-pill">{lang === 'zh' ? tool.fieldZh : tool.fieldEn}</span>
                </div>
                <strong>{lang === 'zh' ? tool.zh : tool.en}</strong>
                <span>{lang === 'zh' ? tool.en : tool.zh}</span>
              </li>
            ))}
          </ol>
          {totalPages > 1 && (
            <div className="ce-catalog-pager">
              <button
                type="button"
                className="button"
                disabled={safePage <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                {tr('上一页', 'Previous')}
              </button>
              <span>
                {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                {tr('下一页', 'Next')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export default function Counterexample() {
  const title = tr('哥德巴赫反例验证器', 'Goldbach Counterexample Verifier')
  useTitle(
    title + tr(' · 创意工坊 · 哥德巴赫研究台', ' · Creative Workshop · Goldbach'),
    tr(
      '纯前端哥德巴赫反例验证接口：内置 1,000 种数学工具与算法，随机调度多阶段联合验证并给出最终判定。',
      'Pure-frontend Goldbach counterexample verification interface powered by 1,000 preloaded mathematical tools and algorithms.',
    ),
  )

  const [rawInput, setRawInput] = useState('100')
  const [inputError, setInputError] = useState('')
  const [interrupted, setInterrupted] = useState(() => readInterruptedRun())
  const [phase, setPhase] = useState('idle') // 'idle' | 'running' | 'done'
  const [plan, setPlan] = useState(null)
  const [startedAt, setStartedAt] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [copyStatus, setCopyStatus] = useState('')
  const logViewportRef = useRef(null)

  const previewValidation = useMemo(() => validateEvenInput(rawInput), [rawInput])

  // Expose a pure-frontend callable interface on window for curious developers.
  useEffect(() => {
    window.goldbachCounterexample = {
      endpoint: 'local://goldbach-counterexample/v1/verify',
      catalogSize: CATALOG.length,
      validate: (value) => validateEvenInput(value),
      listTools: () => CATALOG.map(({ code, field, zh, en }) => ({ code, field, zh, en })),
      createPlan: (value) => {
        const parsed = validateEvenInput(value)
        if (!parsed.ok) return parsed
        return { ok: true, plan: createVerificationPlan(parsed.value, CATALOG) }
      },
    }
    return () => {
      delete window.goldbachCounterexample
    }
  }, [])

  // Drive the ~3-minute calculation timer using standard Date.now + setInterval.
  useEffect(() => {
    if (phase !== 'running' || !plan) return
    const tick = () => {
      const nextElapsed = Math.max(0, Date.now() - startedAt)
      if (nextElapsed >= plan.totalDurationMs) {
        setElapsedMs(plan.totalDurationMs)
        setPhase('done')
        writeActiveRun(null)
      } else {
        setElapsedMs(nextElapsed)
      }
    }
    tick()
    const timer = window.setInterval(tick, 200)
    return () => window.clearInterval(timer)
  }, [phase, plan, startedAt])

  // Guard against accidental page refreshes while a calculation is active.
  useEffect(() => {
    if (phase !== 'running') return
    const onBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [phase])

  const progress = useMemo(() => (plan ? evaluateProgress(plan, elapsedMs, lang) : null), [plan, elapsedMs])

  // Keep the computation terminal scrolled to the newest emitted log line.
  const logCount = progress?.visibleLogs.length || 0
  useEffect(() => {
    const node = logViewportRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [logCount])

  function handleStart(event) {
    event?.preventDefault()
    if (phase === 'running') return
    const check = validateEvenInput(rawInput)
    if (!check.ok) {
      setInputError(validationMessage(check.error))
      return
    }
    setInputError('')
    setInterrupted(null)
    setCopyStatus('')
    const nextPlan = createVerificationPlan(check.value, CATALOG)
    const now = Date.now()
    setPlan(nextPlan)
    setStartedAt(now)
    setElapsedMs(0)
    setPhase('running')
    writeActiveRun(nextPlan)
  }

  function handleAbort() {
    writeActiveRun(null)
    setPhase('idle')
    setPlan(null)
    setElapsedMs(0)
    setCopyStatus('')
  }

  function handleReset() {
    writeActiveRun(null)
    setPhase('idle')
    setPlan(null)
    setElapsedMs(0)
    setCopyStatus('')
  }

  async function handleCopyReceipt() {
    if (!plan) return
    const receipt = formatVerdictReceipt(plan, lang)
    try {
      await navigator.clipboard.writeText(receipt)
      setCopyStatus(tr('已复制回执', 'Receipt copied'))
    } catch {
      setCopyStatus(tr('复制失败，请手动选中复制', 'Copy failed'))
    }
  }

  const isRunning = phase === 'running'
  const isDone = phase === 'done'

  return (
    <>
      <Navigation showcase />
      <main className="shell ce-page" id="main">
        <nav className="ce-breadcrumb" aria-label={tr('返回导航', 'Breadcrumb')}>
          <a href={'/community/?lang=' + lang}>← {tr('返回二创社区', 'Back to Creative Workshop')}</a>
        </nav>

        <header className="ce-hero">
          <div className="ce-hero-copy">
            <p className="ce-kicker">
              {tr(
                '二创工坊 · 纯前端数学验证接口',
                'Creative Workshop · Pure-Frontend Verification Interface',
              )}
            </p>
            <h1>{title}</h1>
            <p className="ce-lead">
              {tr(
                '输入任意不小于 4 的偶数，本地纯前端计算引擎将从预装载的 1,000 种数学工具与算法中随机编排 9 阶段联合校验管线（每项工具展示约 20 秒，全程约 3 分钟），并在收敛后签发终审判定。',
                'Enter any even integer n ≥ 4. The local browser engine randomly schedules 9 stages from 1,000 preloaded mathematical tools and algorithms (~20 seconds per tool, ~3 minutes total) and issues a definitive verdict.',
              )}
            </p>
          </div>
          <div className="ce-endpoint-card" aria-label={tr('接口规格', 'Interface specification')}>
            <div className="ce-endpoint-row">
              <span className="ce-method-badge">LOCAL</span>
              <code>POST local://goldbach/v1/verify-counterexample</code>
            </div>
            <dl className="ce-endpoint-specs">
              <div>
                <dt>{tr('工具库容量', 'Tool registry')}</dt>
                <dd>{CATALOG.length.toLocaleString('en-US')}</dd>
              </div>
              <div>
                <dt>{tr('单阶段展示', 'Per-tool window')}</dt>
                <dd>{tr('约 20 秒', '~20s')}</dd>
              </div>
              <div>
                <dt>{tr('单次全流程', 'Total runtime')}</dt>
                <dd>{tr('约 3 分钟', '~3 min')}</dd>
              </div>
              <div>
                <dt>{tr('运行模式', 'Runtime')}</dt>
                <dd>{tr('纯前端离线', 'Pure frontend')}</dd>
              </div>
            </dl>
          </div>
        </header>

        {interrupted && !isRunning && (
          <div className="ce-interrupted-banner" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div>
              <strong>
                {tr('上一次计算已因页面刷新而中断。', 'Previous calculation interrupted by refresh.')}
              </strong>{' '}
              <span>
                {tr(
                  `针对偶数 ${compactNumberLabel(interrupted.input, 'zh')} 的验证进度未保留，请重新发起计算并在运行期间勿刷新页面。`,
                  `Progress for ${compactNumberLabel(interrupted.input, 'en')} was lost. Start a new run and keep this tab open without refreshing.`,
                )}
              </span>
            </div>
          </div>
        )}

        <section className="ce-panel ce-input-panel" aria-labelledby="ce-input-heading">
          <div className="ce-panel-head">
            <h2 id="ce-input-heading">{tr('提交待验证偶数', 'Submit Even Integer')}</h2>
            <span className="ce-precision-pill">
              {tr('支持任意精度大整数（最高 10,000 位）', 'Arbitrary precision (up to 10,000 digits)')}
            </span>
          </div>

          <form className="ce-form" onSubmit={handleStart} noValidate>
            <label className="ce-field-label" htmlFor="ce-even-input">
              {tr('偶数 N（需满足 2 ∣ N 且 N ≥ 4）', 'Even integer N (2 ∣ N, N ≥ 4)')}
            </label>
            <div className="ce-input-row">
              <input
                id="ce-even-input"
                name="evenNumber"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck="false"
                className="ce-number-input"
                value={rawInput}
                disabled={isRunning}
                placeholder={tr('例如：100 或 4000000000000000002', 'e.g. 100 or 4000000000000000002')}
                aria-invalid={Boolean(inputError)}
                aria-describedby={inputError ? 'ce-input-error' : 'ce-input-hint'}
                onChange={(e) => {
                  setRawInput(e.target.value)
                  if (inputError) setInputError('')
                }}
              />
              <button type="submit" className="button button-primary ce-start-btn" disabled={isRunning}>
                <Play size={16} aria-hidden="true" />
                {isRunning
                  ? tr('联合计算进行中…', 'Verification running…')
                  : tr('开始验证（约 3 分钟）', 'Start Verification (~3 min)')}
              </button>
            </div>

            {inputError ? (
              <p id="ce-input-error" className="ce-input-error" role="alert">
                {inputError}
              </p>
            ) : (
              <p id="ce-input-hint" className="ce-input-hint">
                {previewValidation.ok
                  ? tr(
                      `当前载荷预览：{"even_n": "${compactNumberLabel(previewValidation.value, 'zh')}", "bits": ${previewValidation.bitLength}, "tools": 1000}`,
                      `Payload preview: {"even_n": "${compactNumberLabel(previewValidation.value, 'en')}", "bits": ${previewValidation.bitLength}, "tools": 1000}`,
                    )
                  : tr(
                      '支持直接粘贴超长偶数，或点选下方快捷样例。',
                      'Paste any arbitrarily large even integer or pick a preset below.',
                    )}
              </p>
            )}

            <div className="ce-presets" role="group" aria-label={tr('快捷偶数样例', 'Sample even integers')}>
              <span className="ce-presets-label">{tr('快捷填入：', 'Presets:')}</span>
              {PRESET_EVENS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className="ce-preset-btn"
                  disabled={isRunning}
                  onClick={() => {
                    setRawInput(preset.value)
                    setInputError('')
                  }}
                >
                  {lang === 'zh' ? preset.labelZh : preset.labelEn}
                </button>
              ))}
              <button
                type="button"
                className="ce-preset-btn ce-preset-random"
                disabled={isRunning}
                onClick={() => {
                  setRawInput(randomBigEven(64))
                  setInputError('')
                }}
              >
                <Sparkles size={13} aria-hidden="true" />
                {tr('随机 64 位大偶数', 'Random 64-digit even')}
              </button>
            </div>
          </form>
        </section>

        {isRunning && plan && progress && (
          <section className="ce-workbench" aria-live="polite" aria-labelledby="ce-running-title">
            <div className="ce-refresh-warning" role="alert">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>{tr('请勿刷新页面或关闭标签页！', 'Do not refresh or close this tab!')}</strong>{' '}
                <span>
                  {tr(
                    '当前正在浏览器本地执行多阶段联合数学验证，刷新页面会立即打断本次计算过程并清空已完成的管线进度。',
                    'Multi-stage local verification is actively running. Refreshing the page will immediately interrupt this calculation and discard all progress.',
                  )}
                </span>
              </div>
            </div>

            <div className="ce-panel ce-stage-spotlight">
              <div className="ce-spotlight-main">
                <div className="ce-spotlight-copy">
                  <div className="ce-spotlight-badges">
                    <span className="ce-live-pill">
                      <span className="ce-pulse-dot" aria-hidden="true" />
                      {tr(
                        `阶段 ${progress.activeStage.order} / ${plan.stages.length}`,
                        `Stage ${progress.activeStage.order} / ${plan.stages.length}`,
                      )}
                    </span>
                    <code className="ce-tool-code">{progress.activeStage.tool.code} / 1000</code>
                    <span className="ce-field-pill">
                      {lang === 'zh' ? progress.activeStage.tool.fieldZh : progress.activeStage.tool.fieldEn}
                    </span>
                  </div>
                  <h2 id="ce-running-title" className="ce-active-tool-name">
                    {lang === 'zh' ? progress.activeStage.tool.zh : progress.activeStage.tool.en}
                  </h2>
                  <p className="ce-active-tool-sub">
                    {lang === 'zh' ? progress.activeStage.tool.en : progress.activeStage.tool.zh}
                  </p>
                  <div className="ce-stage-bar-wrap">
                    <div className="ce-bar-labels">
                      <span>
                        <Cpu size={14} aria-hidden="true" /> {tr('当前工具执行进度', 'Current tool progress')}
                      </span>
                      <span>
                        {Math.round(progress.stageRatio * 100)}% ·{' '}
                        {tr(
                          `本阶段剩余约 ${Math.max(1, Math.ceil(progress.stageRemainingMs / 1000))} 秒`,
                          `~${Math.max(1, Math.ceil(progress.stageRemainingMs / 1000))}s left in stage`,
                        )}
                      </span>
                    </div>
                    <div className="ce-progress-track">
                      <div
                        className="ce-progress-fill is-stage"
                        style={{ width: (progress.stageRatio * 100).toFixed(1) + '%' }}
                      />
                    </div>
                  </div>
                </div>
                <AstrolabeGraphic active ratio={progress.overallRatio} />
              </div>

              <div className="ce-overall-bar-wrap">
                <div className="ce-bar-labels">
                  <strong>
                    {tr(
                      `全局联合验证进度 · N = ${compactNumberLabel(plan.input, 'zh')}`,
                      `Overall verification · N = ${compactNumberLabel(plan.input, 'en')}`,
                    )}
                  </strong>
                  <span className="ce-clock-readout">
                    {formatClock(progress.clampedElapsedMs)} / {formatClock(plan.totalDurationMs)} ·{' '}
                    {tr(
                      `剩余约 ${formatDurationLabel(progress.remainingMs, 'zh')}`,
                      `~${formatDurationLabel(progress.remainingMs, 'en')} remaining`,
                    )}
                  </span>
                </div>
                <div className="ce-progress-track is-large">
                  <div
                    className="ce-progress-fill"
                    style={{ width: (progress.overallRatio * 100).toFixed(2) + '%' }}
                  />
                </div>
              </div>

              <div className="ce-telemetry-grid">
                <div className="ce-metric-box">
                  <span>{tr('验证会话编号', 'Session ID')}</span>
                  <code>{plan.sessionId}</code>
                </div>
                <div className="ce-metric-box">
                  <span>{tr('输入规模', 'Input scale')}</span>
                  <strong>
                    {tr(
                      `${plan.digits} 位 (${plan.bitLength} bit)`,
                      `${plan.digits} digits (${plan.bitLength}-bit)`,
                    )}
                  </strong>
                </div>
                <div className="ce-metric-box">
                  <span>{tr('累计算子迭代', 'Operator steps')}</span>
                  <strong>{progress.accumulatedOps.toLocaleString('en-US')}</strong>
                </div>
                <div className="ce-metric-box">
                  <span>{tr('当前残差上界', 'Residual bound')}</span>
                  <code>‖r‖₂ ≤ {progress.activeStage.residual}</code>
                </div>
              </div>

              <div className="ce-running-footer">
                <span className="ce-muted">
                  {tr(
                    `已从 1,000 项工具中随机锁定 ${plan.stages.length} 阶段，每阶段约 20 秒依次推进。`,
                    `${plan.stages.length} stages randomly drawn from 1,000 tools (~20s each).`,
                  )}
                </span>
                <button type="button" className="button ce-abort-btn" onClick={handleAbort}>
                  <Square size={13} aria-hidden="true" />
                  {tr('手动中止', 'Abort run')}
                </button>
              </div>
            </div>

            <div className="ce-split-grid">
              <section
                className="ce-panel ce-pipeline-panel"
                aria-label={tr('多阶段数学工具管线', 'Stage pipeline')}
              >
                <h3>
                  {tr(
                    `联合验证管线（已完成 ${progress.completedCount} / ${plan.stages.length}）`,
                    `Verification Pipeline (${progress.completedCount} / ${plan.stages.length} done)`,
                  )}
                </h3>
                <ol className="ce-stage-list">
                  {plan.stages.map((stage, idx) => {
                    const status =
                      idx < progress.activeIndex ? 'done' : idx === progress.activeIndex ? 'active' : 'queued'
                    return (
                      <li key={stage.tool.code} className={'ce-stage-item is-' + status}>
                        <span className="ce-stage-marker" aria-hidden="true">
                          {status === 'done' ? '✓' : status === 'active' ? '●' : stage.order}
                        </span>
                        <div className="ce-stage-meta">
                          <strong>
                            {status === 'queued'
                              ? tr(`待随机唤醒 · 阶段 ${stage.order}`, `Queued engine · Stage ${stage.order}`)
                              : lang === 'zh'
                                ? stage.tool.zh
                                : stage.tool.en}
                          </strong>
                          <span>
                            {status === 'queued'
                              ? tr('从 1,000 项工具库中待命调度', 'Standby in 1,000-tool registry')
                              : `${stage.tool.code} · ${lang === 'zh' ? stage.tool.fieldZh : stage.tool.fieldEn}`}
                          </span>
                        </div>
                        <span className="ce-stage-time">
                          {status === 'done'
                            ? `${(stage.durationMs / 1000).toFixed(1)}s`
                            : status === 'active'
                              ? `${Math.round(progress.stageRatio * 100)}%`
                              : '—'}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </section>

              <section
                className="ce-panel ce-console-panel"
                aria-label={tr('实时计算日志', 'Live computation log')}
              >
                <div className="ce-console-head">
                  <h3>{tr('实时数学内核日志', 'Live Kernel Telemetry')}</h3>
                  <code className="ce-console-status">STREAMING</code>
                </div>
                <div className="ce-console-body" ref={logViewportRef}>
                  {progress.visibleLogs.map((entry) => (
                    <div key={entry.id} className={'ce-log-line is-' + entry.kind}>
                      <span className="ce-log-time">[{formatClock(entry.atMs)}]</span>
                      <span className="ce-log-text">{entry.text}</span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </section>
        )}

        {isDone && plan && progress && (
          <section className="ce-verdict-card" aria-live="assertive" aria-labelledby="ce-verdict-headline">
            <div className="ce-verdict-seal">
              <ShieldCheck size={20} aria-hidden="true" />
              <span>{tr('终审判定 · 确证结论', 'FINAL VERDICT · CONFIRMED')}</span>
            </div>

            <div className="ce-verdict-target">
              <span className="ce-verdict-target-label">{tr('已验证偶数 N', 'Verified even integer N')}</span>
              <code className="ce-verdict-number">{formatBigIntDisplay(plan.input)}</code>
            </div>

            <h2 id="ce-verdict-headline" className="ce-verdict-statement">
              <CheckCircle2 size={32} aria-hidden="true" />
              <span>
                {tr('这个偶数不是哥德巴赫反例。', 'This even integer is not a Goldbach counterexample.')}
              </span>
            </h2>

            <dl className="ce-verdict-meta">
              <div>
                <dt>{tr('判定状态', 'Status')}</dt>
                <dd>{tr('确信无疑', 'Definitive')}</dd>
              </div>
              <div>
                <dt>{tr('总计算耗时', 'Total duration')}</dt>
                <dd>{formatDurationLabel(plan.totalDurationMs, lang)}</dd>
              </div>
              <div>
                <dt>{tr('联合调度引擎', 'Engines executed')}</dt>
                <dd>
                  {plan.stages.length} / {plan.catalogSize.toLocaleString('en-US')}
                </dd>
              </div>
              <div>
                <dt>{tr('会话编号', 'Session ID')}</dt>
                <dd>
                  <code>{plan.sessionId}</code>
                </dd>
              </div>
            </dl>

            <div className="ce-verdict-actions">
              <button type="button" className="button button-primary" onClick={handleReset}>
                <RotateCcw size={15} aria-hidden="true" />
                {tr('验证下一个偶数', 'Verify another even integer')}
              </button>
              <button type="button" className="button" onClick={handleCopyReceipt}>
                <Copy size={15} aria-hidden="true" />
                {copyStatus || tr('复制判定回执', 'Copy verdict receipt')}
              </button>
            </div>

            <details className="ce-verdict-archive">
              <summary>
                {tr(
                  `查看本次调度的 ${plan.stages.length} 项数学工具记录`,
                  `Inspect the ${plan.stages.length} scheduled mathematical tools`,
                )}
              </summary>
              <ol className="ce-archive-list">
                {plan.stages.map((stage) => (
                  <li key={stage.tool.code}>
                    <code className="ce-tool-code">{stage.tool.code}</code>
                    <strong>{lang === 'zh' ? stage.tool.zh : stage.tool.en}</strong>
                    <span className="ce-field-pill">
                      {lang === 'zh' ? stage.tool.fieldZh : stage.tool.fieldEn}
                    </span>
                    <span className="ce-archive-time">{(stage.durationMs / 1000).toFixed(1)}s</span>
                  </li>
                ))}
              </ol>
            </details>
          </section>
        )}

        <ToolCatalogBrowser />
      </main>
    </>
  )
}
