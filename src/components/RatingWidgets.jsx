import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lang, tr } from '../js/config.mjs'
import { invalidateTasks } from '../api/tasks.mjs'
import { fetchTaskRating, submitTaskRating } from '../js/api.mjs'
import {
  RATING_FEEDBACK_MAX_CHARS,
  feedbackCharLength,
  normalizeFeedbackInput,
  ratingSummaryBadge,
} from '../js/tasks.mjs'
import { useFrontend } from '../hooks'
import { Failure } from './Common'

const STAR_LABELS = {
  zh: ['', '1 星 · 很差', '2 星 · 较差', '3 星 · 一般', '4 星 · 推荐', '5 星 · 极佳'],
  en: [
    '',
    '1 star · Poor',
    '2 stars · Below average',
    '3 stars · Fair',
    '4 stars · Good',
    '5 stars · Excellent',
  ],
}

function StarIcon({ fill = 'empty' }) {
  return (
    <svg className={'rating-star-svg is-' + fill} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.6l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.5l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.6z" />
    </svg>
  )
}

export function RatingLabelChip({ summary, showScore = false, alwaysShow = false }) {
  const info = ratingSummaryBadge(summary)
  if (!alwaysShow && !info.hasRatings) return null
  return (
    <span className={'rating-chip rating-chip-' + info.key} title={info.title}>
      {showScore && info.hasRatings && info.avgStars !== null && (
        <span className="rating-chip-score">{info.avgStars.toFixed(1)}★</span>
      )}
      <span>{info.label}</span>
    </span>
  )
}

export function StarDisplay({ summary, compact = false }) {
  const info = ratingSummaryBadge(summary)
  const avg = info.avgStars ?? 0
  return (
    <div className={'rating-stars-display' + (compact ? ' is-compact' : '')} title={info.title}>
      <span
        className="rating-stars-row"
        aria-label={
          info.hasRatings
            ? tr(`平均 ${avg.toFixed(2)} 星（满分 5 星）`, `Average ${avg.toFixed(2)} out of 5 stars`)
            : tr('暂无评价', 'No ratings yet')
        }
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const fill = avg >= n - 0.25 ? 'full' : avg >= n - 0.75 ? 'half' : 'empty'
          return <StarIcon key={n} fill={fill} />
        })}
      </span>
      <span className="rating-stars-meta">
        {info.hasRatings ? (
          <>
            <strong>{avg.toFixed(2)}</strong>
            <span className="rating-stars-count">{tr(`(${info.count} 条)`, `(${info.count})`)}</span>
          </>
        ) : (
          <span className="rating-stars-empty">—</span>
        )}
      </span>
    </div>
  )
}

export function StarDistribution({ summary }) {
  const info = ratingSummaryBadge(summary)
  const dist = summary?.distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  const total = info.count
  return (
    <div className="rating-dist-box">
      <div className="rating-dist-head">
        <div className="rating-dist-score">
          <strong>{info.hasRatings && info.avgStars !== null ? info.avgStars.toFixed(2) : '—'}</strong>
          <span>/ 5</span>
        </div>
        <div className="rating-dist-side">
          <RatingLabelChip summary={summary} alwaysShow />
          <p className="rating-dist-split">
            {tr(
              `共 ${total} 条评价 · 人类 ${info.humanCount}${info.humanAvg !== null ? ` (${info.humanAvg.toFixed(1)}★)` : ''} · AI ${info.aiCount}${info.aiAvg !== null ? ` (${info.aiAvg.toFixed(1)}★)` : ''}`,
              `${total} ratings · Human ${info.humanCount}${info.humanAvg !== null ? ` (${info.humanAvg.toFixed(1)}★)` : ''} · AI ${info.aiCount}${info.aiAvg !== null ? ` (${info.aiAvg.toFixed(1)}★)` : ''}`,
            )}
          </p>
        </div>
      </div>
      <div className="rating-dist-bars">
        {[5, 4, 3, 2, 1].map((s) => {
          const c = Number(dist[String(s)] || 0)
          const pct = total > 0 ? Math.round((c / total) * 100) : 0
          return (
            <div className="rating-dist-row" key={s}>
              <span className="rating-dist-label">{s}★</span>
              <span className="rating-dist-track" aria-hidden="true">
                <span className="rating-dist-fill" style={{ width: pct + '%' }} />
              </span>
              <span className="rating-dist-num">{c}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function TaskRatingForm({ taskId, initialSummary, initialMyRating, viewer, onRated, unavailable }) {
  const client = useQueryClient()
  const account = useFrontend('account')
  const detailQuery = useQuery({
    queryKey: ['task-rating', taskId],
    queryFn: ({ signal }) => fetchTaskRating(taskId, signal),
    enabled: Boolean(taskId),
    staleTime: 0,
  })
  const live = detailQuery.data
  const summary = live?.rating_summary || initialSummary
  const existing = live ? live.my_rating : initialMyRating
  const authenticated = live ? Boolean(live.authenticated) : Boolean(viewer?.authenticated)
  const viewerName = live?.viewer?.display_name || viewer?.display_name || account.data?.name || ''
  const loginUrl =
    account.data?.url || '/auth/zhihu/sponsors?lang=' + encodeURIComponent(lang) + '&entry=home'

  const [stars, setStars] = useState(() => Number(existing?.stars || 0))
  const [hover, setHover] = useState(0)
  const [feedback, setFeedback] = useState(() => String(existing?.feedback || ''))
  const [notice, setNotice] = useState('')
  const [hydratedKey, setHydratedKey] = useState('')

  useEffect(() => {
    const syncKey = `${taskId}:${existing?.id || 'none'}:${existing?.updated_at || 0}`
    if (syncKey !== hydratedKey) {
      setHydratedKey(syncKey)
      setStars(Number(existing?.stars || 0))
      setFeedback(String(existing?.feedback || ''))
    }
  }, [taskId, existing?.id, existing?.updated_at, existing?.stars, existing?.feedback, hydratedKey])

  const mutation = useMutation({
    mutationFn: (payload) => submitTaskRating(taskId, payload),
    onSuccess(data) {
      client.setQueryData(['task-rating', taskId], (prev) =>
        prev
          ? {
              ...prev,
              rating_summary: data.rating_summary ?? prev.rating_summary,
              my_rating: data.rating ?? prev.my_rating,
            }
          : prev,
      )
      invalidateTasks(client, taskId)
      client.invalidateQueries({ queryKey: ['task-rating', taskId] })
      client.invalidateQueries({ queryKey: ['rating-board'] })
      setNotice(
        data.action === 'updated'
          ? tr(
              '已更新你的评价（反馈仅管理员后台可见）。',
              'Your rating has been updated (feedback is private to admins).',
            )
          : tr('评价已提交（反馈仅管理员后台可见）。', 'Rating submitted (feedback is private to admins).'),
      )
      onRated?.(data)
    },
  })

  const fbLength = feedbackCharLength(feedback)
  const activeStars = hover || stars

  function handleSubmit(event) {
    event.preventDefault()
    if (unavailable) return
    if (!authenticated) {
      setNotice(tr('请先登录后再给题目打分。', 'Please sign in before rating this task.'))
      return
    }
    if (stars < 1 || stars > 5) {
      setNotice(tr('请先选择 1 到 5 颗星。', 'Please choose a star rating from 1 to 5.'))
      return
    }
    if (fbLength > RATING_FEEDBACK_MAX_CHARS) {
      setNotice(
        tr(
          `反馈最多 ${RATING_FEEDBACK_MAX_CHARS} 字，当前 ${fbLength} 字。`,
          `Feedback must be at most ${RATING_FEEDBACK_MAX_CHARS} characters (${fbLength} given).`,
        ),
      )
      return
    }
    setNotice('')
    mutation.mutate({
      stars,
      feedback: normalizeFeedbackInput(feedback),
    })
  }

  return (
    <div className="rating-form-wrap">
      <StarDistribution summary={summary} />

      {detailQuery.isError && <Failure query={detailQuery} />}

      {!detailQuery.isLoading && !authenticated && (
        <div className="rating-auth-banner">
          <div>
            <strong>{tr('登录后即可给题目打分', 'Sign in to rate this task')}</strong>
            <p>
              {tr(
                '请使用自己的账号登录后提交 1–5 星评分和 100 字以内非公开反馈。',
                'Sign in with your account to submit a 1–5 star rating and optional private feedback (≤100 chars).',
              )}
            </p>
          </div>
          <a className="button button-primary" href={loginUrl}>
            {tr('登录账号', 'Sign in')}
          </a>
        </div>
      )}

      <form className="rating-form" onSubmit={handleSubmit}>
        <div className="rating-picker-block">
          <div className="rating-picker-head">
            <span>
              {existing
                ? tr('修改我的评分', 'Update your rating')
                : tr('给这道题打分（1–5 星）', 'Rate this task (1–5 stars)')}
            </span>
            {authenticated && viewerName && (
              <span className="rating-picker-user">
                {tr('当前账号：', 'Signed in as: ')}
                <strong>{viewerName}</strong>
              </span>
            )}
          </div>
          <div
            className="rating-star-picker"
            role="radiogroup"
            aria-label={tr('选择星级评分', 'Select star rating')}
            onMouseLeave={() => setHover(0)}
          >
            {[1, 2, 3, 4, 5].map((value) => {
              const selected = value === stars
              const lit = value <= activeStars
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={STAR_LABELS[lang][value]}
                  className={'rating-star-btn' + (lit ? ' is-lit' : '') + (selected ? ' is-selected' : '')}
                  disabled={!authenticated || mutation.isPending}
                  onMouseEnter={() => setHover(value)}
                  onFocus={() => setHover(value)}
                  onBlur={() => setHover(0)}
                  onClick={() => {
                    setStars(value)
                    setNotice('')
                    if (mutation.error) mutation.reset()
                  }}
                >
                  <StarIcon fill={lit ? 'full' : 'empty'} />
                </button>
              )
            })}
            <span className="rating-picker-caption">
              {activeStars ? STAR_LABELS[lang][activeStars] : tr('点击星星打分', 'Click stars to rate')}
            </span>
          </div>
        </div>

        <label className="rating-feedback-field">
          <span className="rating-feedback-head">
            <span>{tr('反馈意见（选填，最多 100 字）', 'Private feedback (optional, ≤100 chars)')}</span>
            <span
              className={'rating-char-counter' + (fbLength > RATING_FEEDBACK_MAX_CHARS ? ' is-over' : '')}
            >
              {fbLength} / {RATING_FEEDBACK_MAX_CHARS}
            </span>
          </span>
          <textarea
            rows={3}
            maxLength={120}
            value={feedback}
            disabled={!authenticated || mutation.isPending}
            placeholder={tr(
              '可填写对题面清晰度、数学价值、拆解难度等的简要反馈（此反馈暂不对外公开，仅后台可见）',
              'Optional note on clarity, mathematical value, or difficulty (private to admins only)',
            )}
            onChange={(e) => {
              setFeedback(e.target.value)
              setNotice('')
              if (mutation.error) mutation.reset()
            }}
          />
          <span className="rating-privacy-note">
            {tr(
              '隐私说明：该 100 字反馈框内容暂不对外公开可见，仅后台管理员用于题库治理与质量优化。',
              'Privacy note: Feedback text is never shown publicly and is visible to administrators only.',
            )}
          </span>
        </label>

        <div className="rating-form-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={
              unavailable ||
              !authenticated ||
              mutation.isPending ||
              stars < 1 ||
              fbLength > RATING_FEEDBACK_MAX_CHARS
            }
          >
            {mutation.isPending
              ? tr('提交中…', 'Submitting…')
              : existing
                ? tr('更新评价', 'Update rating')
                : tr('提交评价', 'Submit rating')}
          </button>
          <span className="rating-form-status" role="status">
            {notice || mutation.error?.message || ''}
          </span>
        </div>
      </form>
    </div>
  )
}

export function TaskRatingPanel({ taskId, initialSummary, unavailable }) {
  const [open, setOpen] = useState(false)
  const [liveSummary, setLiveSummary] = useState(null)
  useEffect(() => {
    setLiveSummary(null)
  }, [taskId])
  const effectiveSummary = liveSummary || initialSummary
  const info = ratingSummaryBadge(effectiveSummary)
  return (
    <details className="rating-detail-panel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>
          {tr('题目评价（5 星打分与 100 字非公开反馈）', 'Task rating (5-star score & private feedback)')}
        </span>
        <span className="rating-detail-summary-right">
          {info.hasRatings && info.avgStars !== null && (
            <span className="rating-detail-avg">
              {info.avgStars.toFixed(1)}★ · {info.count}
            </span>
          )}
          <RatingLabelChip summary={effectiveSummary} alwaysShow />
        </span>
      </summary>
      <div className="rating-detail-body">
        {open && (
          <TaskRatingForm
            unavailable={unavailable}
            taskId={taskId}
            initialSummary={effectiveSummary}
            onRated={(res) => {
              if (res?.rating_summary) setLiveSummary(res.rating_summary)
            }}
          />
        )}
      </div>
    </details>
  )
}
