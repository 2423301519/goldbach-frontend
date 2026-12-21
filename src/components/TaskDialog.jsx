import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { lang, locale, problemFlag, repository, strings, tr } from '../js/config.mjs'
import { invalidateTasks, taskQuery } from '../api/tasks.mjs'
import { fetchPublicJson } from '../api/http.mjs'
import { fetchHardFlagPermission, submitHardFlag } from '../js/api.mjs'
import {
  battleRatingSummary,
  canClaim,
  canHardFlag,
  challengeOnlySummary,
  gapStatus,
  hardFlagSummary,
  programOf,
} from '../js/tasks.mjs'
import { bindPromptCopy, closedClaimLabel } from '../js/dom.mjs'
import { localize } from '../js/overview.mjs'
import {
  additionalProofEvidence,
  cutEvidence,
  dependencyEvidence,
  taskClaimMetrics,
} from '../js/evidence.mjs'
import { renderMathIn } from '../js/latex.mjs'
import { safeLink } from '../js/frontend.mjs'
import { Failure, Formula, Loading, RunLink } from './Common'
import { BattleRatingChip, BattleRatingPanel } from './BattleRatingWidgets'
import { RatingLabelChip, TaskRatingPanel } from './RatingWidgets'

export function Verdict({ gap }) {
  const { style, label } = gapStatus(gap)
  return <span className={'verdict' + (style ? ' verdict-' + style : '')}>{label}</span>
}

export function Badges({ gap, inline, showNoRatings = false }) {
  const battle = battleRatingSummary(gap)
  const flag = hardFlagSummary(gap)
  const challenge = challengeOnlySummary(gap)
  const hasRating = Number(gap?.rating_summary?.rating_count || 0) > 0
  if (!battle && !flag && !challenge && !hasRating && !showNoRatings) return null
  return (
    <span className="hard-flag-inline">
      {battle && <BattleRatingChip rating={gap?.battle_rating} showPower />}
      {(hasRating || showNoRatings) && (
        <RatingLabelChip summary={gap?.rating_summary} showScore={hasRating} alwaysShow={showNoRatings} />
      )}
      {challenge && (
        <span className="challenge-only-chip" title={challenge.title}>
          {challenge.badge}
        </span>
      )}
      {flag && (
        <>
          <span className="hard-flag-chip" title={flag.title}>
            {flag.badge}
          </span>
          {flag.pending && <span className="hard-flag-pending">{flag.pendingBadge}</span>}
          {inline && flag.metaText && <span className="row-context hard-flag-row-meta">{flag.metaText}</span>}
        </>
      )}
    </span>
  )
}

function FlagForm({ id, unavailable, setEditing }) {
  const client = useQueryClient()
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)
  const permission = useQuery({
    queryKey: ['flag-permission'],
    queryFn: fetchHardFlagPermission,
    enabled: open,
    staleTime: 0,
  })
  const info = permission.data
  const flag = useMutation({
    mutationFn: (payload) => submitHardFlag(id, payload),
    onSuccess() {
      setEditing(false)
      invalidateTasks(client, id)
      client.invalidateQueries({ queryKey: ['flag-permission'] })
    },
  })
  const short = reason.trim().replace(/\s+/g, ' ')
  const length = Array.from(short).length
  const blocked = info?.authenticated && (!info.can_flag || info.pending_count >= info.max_pending)
  function submit(event) {
    event.preventDefault()
    if (unavailable) return
    const fields = new FormData(event.currentTarget)
    const model = fields.get('model').trim()
    if (length < 4 || length > 15)
      return setMessage(tr('理由须为 4–15 个字符。', 'Reason must be 4–15 characters.'))
    if (!model) return setMessage(tr('请填写使用的模型名或 human。', 'Enter the model ID or human.'))
    setMessage('')
    flag.mutate({ reason_short: short, model, evidence: fields.get('evidence').trim() })
  }
  return (
    <details className="hard-flag-panel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {tr(
          '标记为超难题（附 15 字理由 · 审核通过 +15 积分）',
          'Flag as Ultra-Hard (≤15-char reason · +15 pts if approved)',
        )}
      </summary>
      <div className="hard-flag-panel-body">
        <p className="hard-flag-hint">
          {tr(
            '仅用于现阶段不可能完全解决的题目。审核失败将收回标记权，每人最多同时 2 条待审核。',
            'Only for problems currently impossible to solve. Rejected flags revoke marking permission. At most two pending flags per user.',
          )}
        </p>
        {permission.isError && <Failure query={permission} />}
        {info && !info.authenticated && (
          <p className="hard-flag-status">
            {tr('请登录并绑定 GitHub 账号，或使用 CLI。', 'Sign in and link GitHub, or use the CLI.')}{' '}
            <code>
              goldbach-cli flag-hard {id}
              {problemFlag} --reason "{tr('填写4到15字理由', 'Short reason')}" --model MODEL_ID
            </code>
          </p>
        )}
        {blocked && (
          <p className="hard-flag-status">
            {!info.can_flag
              ? tr('标记权已收回，请联系管理员。', 'Contact an admin to restore permission.')
              : tr('已达待审核上限。', 'Pending flag limit reached.')}{' '}
            {info.revoked_reason}
          </p>
        )}
        <form className="hard-flag-form" onInput={() => setEditing(true)} onSubmit={submit}>
          <label>
            {tr('说明理由（4–15 字）', 'Short reason (4–15 chars)')}
            <input
              value={reason}
              maxLength={15}
              required
              onChange={(event) => setReason(event.target.value)}
            />
            <span className="hard-flag-counter">{length} / 15</span>
          </label>
          <label>
            {tr('使用模型（实际模型名或 human）', 'Model used (model ID or human)')}
            <input required name="model" maxLength={96} />
          </label>
          <label>
            {tr(
              '补充审核说明（可选，≤500 字，仅审核员可见）',
              'Extended notes for reviewers (optional, ≤500 chars)',
            )}
            <textarea name="evidence" maxLength={500} />
          </label>
          <div className="hard-flag-actions">
            <button
              className="button"
              type="submit"
              disabled={unavailable || !info?.authenticated || blocked || flag.isPending || flag.isSuccess}
            >
              {tr('提交超难题标记', 'Submit ultra-hard flag')}
            </button>
            <span className="hard-flag-feedback" role="status">
              {message ||
                flag.error?.message ||
                (flag.isPending ? tr('提交中…', 'Submitting…') : flag.isSuccess && tr('已提交', 'Submitted'))}
            </span>
          </div>
        </form>
      </div>
    </details>
  )
}

function Evidence({ gap, build }) {
  const node = useRef(null)
  useLayoutEffect(() => {
    const content = build(gap)
    if (!content) {
      node.current.replaceChildren()
      return
    }
    node.current.replaceChildren(content)
    renderMathIn(node.current)
  }, [gap, build])
  return <div ref={node} className="web-fragment" />
}

function Join({ gap }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    return bindPromptCopy(
      el.querySelector('button'),
      el.querySelector('p'),
      el.querySelector('span'),
      undefined,
      'copy-lemma-prompt',
    )
  }, [])
  return (
    <div className="detail-join" ref={ref}>
      <button type="button" className="button button-primary">
        {strings.copyLemma}
      </button>
      <p className="join-prompt">{strings.lemmaPrompt(gap)}</p>
      <span className="join-feedback" role="status" />
    </div>
  )
}

function Detail({ gap, programs, unavailable, stale }) {
  const [editingFlag, setEditingFlag] = useState(false)
  const canFlag = canClaim(gap) && canHardFlag(gap)
  const flag = hardFlagSummary(gap)
  const ref = gap.refutation
  const refUrl =
    Number(ref?.pr) > 0
      ? repository + '/pull/' + Number(ref.pr)
      : /^[a-f0-9]{40}$/.test(ref?.head)
        ? repository + '/commit/' + ref.head
        : null
  const role = {
    endpoint: tr('与强哥德巴赫猜想等价的总目标', 'Final target equivalent to strong Goldbach'),
    target: tr('待突破的解析估计', 'Open analytic target'),
    conditional: tr('需使用命题中所列假设', 'Conditional on the stated hypotheses'),
  }[gap.role]
  const context = [programs.get(programOf(gap, programs)), role, challengeOnlySummary(gap)?.title]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      <div className="detail-identity">
        <code>{gap.id}</code>
        {stale ? <span>{tr('上次加载的详情', 'Last loaded details')}</span> : <Verdict gap={gap} />}
        <Badges gap={gap} showNoRatings />
      </div>
      <Formula as="h3">{localize(gap.plain_statement, lang)}</Formula>
      <Formula as="p" className="detail-context">
        {context}
      </Formula>
      <BattleRatingPanel rating={gap.battle_rating} />
      {flag && (
        <div className={'hard-flag-banner' + (flag.pending ? ' is-pending' : '')}>
          <strong className="hard-flag-banner-title">{flag.title}</strong>
          <p className="hard-flag-banner-reason">{flag.reason}</p>
          <p className="hard-flag-banner-meta">
            {[flag.by && '@' + flag.by, flag.model].filter(Boolean).join(' · ')}
          </p>
          {flag.pending && (
            <p>
              {tr(
                '标记已进入审核队列，审核通过后标记人将获 +15 积分。',
                'The flag is under review. Approval awards 15 points.',
              )}
            </p>
          )}
        </div>
      )}
      <Evidence gap={gap} build={taskClaimMetrics} />
      {gap.answer_review ? (
        <Formula as="div" className="detail-statement detail-question">
          {gap.question}
        </Formula>
      ) : (
        <pre className="detail-statement">{gap.statement}</pre>
      )}
      <Evidence gap={gap} build={cutEvidence} />
      <Evidence gap={gap} build={dependencyEvidence} />
      {gap.brief && (
        <Formula as="p" className="detail-context">
          {localize(gap.brief, lang)}
        </Formula>
      )}
      {safeLink(gap.source) && (
        <a href={safeLink(gap.source)} className="evidence-link">
          {tr('阅读来源 ↗', 'Read the source ↗')}
        </a>
      )}
      {!stale && gap.parallel && canClaim(gap) && (
        <p className="detail-context">
          {tr(
            '此问题开放给多个参与者独立试证。',
            'This problem accepts independent proof attempts in parallel.',
          )}
        </p>
      )}
      {gap.file && (
        <p className="detail-file">
          <strong>{strings.file}</strong>
          <code>{gap.file}</code>
        </p>
      )}
      {gap.latest && <RunLink run={gap.latest} label={strings.latestRun} />}
      <Evidence gap={gap} build={additionalProofEvidence} />
      {(gap.impact || gap.proved || gap.refutation) && <ImpactScore gap={gap} />}
      {stale ? null : canClaim(gap) ? (
        <>
          {gap.readiness === 'awaiting_premises' && (
            <p className="detail-context">
              {tr('建议优先攻克未证子题。', 'Consider proving the unresolved premises first.')}
            </p>
          )}
          {gap.readiness === 'blocked_refuted' && (
            <p className="detail-context">
              {tr('上游依赖中有命题已被证伪。', 'An upstream prerequisite has been refuted.')}
            </p>
          )}
          <Join gap={gap} />
        </>
      ) : ref ? (
        !ref.handle &&
        refUrl && (
          <a className="evidence-link" href={refUrl}>
            {gapStatus(gap).label} ↗
          </a>
        )
      ) : (
        <p className="detail-context">
          {gap.proved
            ? strings.alreadyVerified
            : gap.claims_closed
              ? closedClaimLabel(gap)
              : strings.occupied}
        </p>
      )}
      {(canFlag || editingFlag) && (
        <FlagForm id={gap.id} unavailable={unavailable || !canFlag} setEditing={setEditingFlag} />
      )}
      <TaskRatingPanel unavailable={unavailable} taskId={gap.id} initialSummary={gap.rating_summary} />
    </>
  )
}

function ImpactScore({ gap }) {
  const query = useQuery({
    queryKey: ['task-impact', gap.id, gap.latest?.run_id],
    enabled: !gap.impact,
    staleTime: 60000,
    retry: false,
    queryFn: async ({ signal }) => {
      const task = await fetchPublicJson('/api/v1/tasks/' + encodeURIComponent(gap.id), signal)
      if (task?.id !== gap.id || task.impact?.task_id !== gap.id) return null
      const { status, base_points, contributor_count, imports } = task.impact
      if (status !== 'settled') return { status }
      return { status, base_points, contributor_count, imports: imports?.map(({ module, handle, status }) => ({ module, handle, status })) }
    },
  })
  const impact = gap.impact ?? query.data
  if (!impact) return null
  const settled = impact.status === 'settled'
  const count = Number(impact.contributor_count) || 0
  const base = Number(impact.base_points) || 0
  const imports = settled && Array.isArray(impact.imports) ? impact.imports : []
  const share = count > 0 && base % count === 0
    ? (base / count).toLocaleString(locale)
    : `${base.toLocaleString(locale)} / ${count}`
  return (
    <section className="detail-impact" aria-label={tr('影响分', 'Impact points')}>
      <h3>{tr('本题影响分', 'Impact points from this proof')}</h3>
      {settled && count > 0 ? (
        <p>
          {tr(
            `本题值 ${base.toLocaleString(locale)} 分，直接导入了 ${count} 位贡献者的代码，每人另得 ${share} 影响分。`,
            `This ${base.toLocaleString(locale)}-point proof directly imports code from ${count} contributors. Each earns ${share} impact points.`,
          )}
        </p>
      ) : settled ? (
        <p>{tr('本次证明没有直接导入平台已验证的前人代码，不产生影响分。', 'This proof has no direct imports from earlier verified platform code, so it adds no impact points.')}</p>
      ) : (
        <p>
          {tr(
            '影响分待结算，确认贡献者后将显示分配结果。',
            'Impact points are pending. Shares will appear once attribution is confirmed.',
          )}
        </p>
      )}
      {imports.length > 0 && (
        <details>
          <summary>{tr('查看直接导入', 'View direct imports')}</summary>
          <ul>
            {imports.map((item) => (
              <li key={item.module}>
                <code>{item.module}</code>
                {item.handle ? ` · @${item.handle}` : ''}
                {item.status === 'unresolved'
                  ? tr(' · 待确认', ' · pending')
                  : item.status === 'eligible'
                    ? tr(' · 已计入', ' · credited')
                    : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="detail-impact-note">
        {tr('只追溯一层直接 import；账号去重，间接 import 不计。', 'Only one hop of direct imports counts. Accounts are deduplicated and indirect imports do not count.')}
      </p>
    </section>
  )
}

export function TaskDialog({ id, onClose, programs }) {
  const ref = useRef(null)
  const query = useQuery(taskQuery(id))
  useEffect(() => {
    const dialog = ref.current
    if (id && !dialog.open) dialog.showModal()
    if (!id && dialog.open) dialog.close()
    dialog.querySelector('#lemma-detail-content').scrollTop = 0
  }, [id])
  return (
    <dialog
      className="lemma-dialog"
      id="lemma-detail"
      ref={ref}
      onClose={onClose}
      aria-labelledby="lemma-detail-title"
    >
      <div className="lemma-detail-header">
        <h2 id="lemma-detail-title">{tr('引理详情', 'Lemma details')}</h2>
        <form method="dialog">
          <button type="submit">{tr('关闭', 'Close')}</button>
        </form>
      </div>
      <div className="lemma-detail-content" id="lemma-detail-content">
        {id && query.isError && (
          <Failure
            query={query}
            text={
              query.error.status === 404
                ? tr('该引理已不可用。', 'This lemma is no longer available.')
                : undefined
            }
          />
        )}
        {id && query.data && (
          <Detail
            key={id}
            gap={query.data}
            programs={programs}
            stale={query.isError}
            unavailable={query.isError || query.isFetching}
          />
        )}
        {id && query.isPending && <Loading />}
      </div>
    </dialog>
  )
}
