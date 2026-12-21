import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { lang, tr } from '../js/config.mjs'
import { deskPath } from '../js/routes.mjs'
import { fetchRatingBoard } from '../js/api.mjs'
import { BATTLE_RARITIES, RATING_LABEL_KEYS, RATING_LABELS, ratingSummaryBadge } from '../js/tasks.mjs'
import { safeLink } from '../js/frontend.mjs'
import { useFrontend, useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { CommunityBand } from '../components/WebContent'
import { Failure, Formula, Loading } from '../components/Common'
import { BattleRatingChip, BattleRatingPanel } from '../components/BattleRatingWidgets'
import { RatingLabelChip, StarDisplay, TaskRatingForm } from '../components/RatingWidgets'

const PAGE_SIZE = 24

const STATUS_NAMES = {
  zh: { open: '待证', proved: '已证', refuted: '已证伪', closed: '已关闭' },
  en: { open: 'Open', proved: 'Proved', refuted: 'Refuted', closed: 'Closed' },
}

const ORIGIN_NAMES = {
  zh: { seed: '静态题库', dynamic: '动态发布', cut: '拆题子题' },
  en: { seed: 'Catalogue', dynamic: 'Dynamic', cut: 'Cut subproblem' },
}

function RateDialog({ item, viewer, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (item && !dialog.open) dialog.showModal()
    if (!item && dialog.open) dialog.close()
  }, [item])

  const statement = item
    ? lang === 'zh'
      ? item.plain_zh || item.plain_en
      : item.plain_en || item.plain_zh
    : ''
  const deskHref = item
    ? deskPath(item.desk) + '?lang=' + encodeURIComponent(lang) + '&lemma=' + encodeURIComponent(item.task_id)
    : '/'

  return (
    <dialog
      className="lemma-dialog rating-dialog"
      id="task-rating-dialog"
      ref={ref}
      onClose={onClose}
      aria-labelledby="task-rating-dialog-title"
    >
      <div className="lemma-detail-header">
        <h2 id="task-rating-dialog-title">
          {item
            ? tr(`给题目打分 · ${item.task_id}`, `Rate task · ${item.task_id}`)
            : tr('题目评价', 'Task rating')}
        </h2>
        <form method="dialog">
          <button type="submit">{tr('关闭', 'Close')}</button>
        </form>
      </div>
      <div className="lemma-detail-content">
        {item && (
          <div className="rating-dialog-body">
            <div className="rating-dialog-task">
              <div className="detail-identity">
                <code>{item.task_id}</code>
                <BattleRatingChip rating={item.battle_rating} showPower />
                <span className="rating-meta-pill">
                  {lang === 'zh' ? item.desk_title_zh : item.desk_title_en}
                </span>
                <span className="rating-meta-pill">{STATUS_NAMES[lang][item.status] || item.status}</span>
              </div>
              {statement && <Formula as="h3">{statement}</Formula>}
              <BattleRatingPanel rating={item.battle_rating} />
              <div className="rating-dialog-links">
                <a href={deskHref}>{tr('查看完整 Lean 题面 ↗', 'View full Lean statement ↗')}</a>
                {safeLink(item.source) && (
                  <a href={safeLink(item.source)} target="_blank" rel="noopener noreferrer">
                    {tr('题目来源 ↗', 'Task source ↗')}
                  </a>
                )}
              </div>
            </div>
            <TaskRatingForm
              key={item.task_id}
              taskId={item.task_id}
              initialSummary={item.rating_summary}
              initialMyRating={item.my_rating}
              viewer={viewer}
            />
          </div>
        )}
      </div>
    </dialog>
  )
}

export default function Ratings() {
  const site = useFrontend('site')
  const account = useFrontend('account')
  const heading = tr('题目评价看板', 'Task Ratings Board')
  useTitle(
    heading + tr(' · 哥德巴赫研究台', ' · Goldbach'),
    tr(
      '查看每道题目的 5 星评价分数与评价等级，登录后可参与打分。',
      'Browse 5-star scores and rating labels across tasks; sign in to rate.',
    ),
  )

  const [desk, setDesk] = useState('')
  const [label, setLabel] = useState('all')
  const [status, setStatus] = useState('all')
  const [rarity, setRarity] = useState('all')
  const [sort, setSort] = useState('order')
  const [searchInput, setSearchInput] = useState('')
  const [queryText, setQueryText] = useState('')
  const [page, setPage] = useState(1)
  const [activeItem, setActiveItem] = useState(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setQueryText(searchInput.trim().slice(0, 200))
      setPage(1)
    }, 220)
    return () => clearTimeout(timer)
  }, [searchInput])

  const offset = (page - 1) * PAGE_SIZE
  const boardQuery = useQuery({
    queryKey: ['rating-board', { desk, label, status, rarity, sort, q: queryText, offset, limit: PAGE_SIZE }],
    queryFn: ({ signal }) =>
      fetchRatingBoard(
        {
          desk: desk || undefined,
          label: label !== 'all' ? label : undefined,
          status: status !== 'all' ? status : undefined,
          rarity: rarity !== 'all' ? rarity : undefined,
          sort,
          q: queryText || undefined,
          limit: PAGE_SIZE,
          offset,
        },
        signal,
      ),
    staleTime: 15000,
    placeholderData: (prev) => prev,
  })

  const data = boardQuery.data
  const stats = data?.stats
  const viewer = data?.viewer
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE))
  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages)
  }, [data, page, totalPages])
  const loginUrl =
    account.data?.url || '/auth/zhihu/sponsors?lang=' + encodeURIComponent(lang) + '&entry=home'

  return (
    <>
      <Navigation />
      <main id="main" className="shell ratings-page">
        <header className="ratings-hero">
          <div className="ratings-hero-main">
            <p className="ratings-eyebrow">{tr('人机协同题库质量看板', 'Human + AI Task Quality Board')}</p>
            <h1>{heading}</h1>
            <p className="ratings-lead">
              {tr(
                '按题目顺序浏览全部公开题目的 5 星评价分数与评价等级（暂无评价 / 评价颇多 / 好评如潮 / 褒贬不一 / 差评如潮）。登录后可使用个人账号给任意题目打分并提交 100 字以内非公开反馈。',
                'Browse every public task in order with its 5-star score and rating label. Sign in to submit your own 1–5 star score and optional private feedback (≤100 chars).',
              )}
            </p>
          </div>
          <div className="ratings-hero-auth">
            {viewer?.authenticated ? (
              <div className="ratings-viewer-card is-signed-in">
                <span className="ratings-viewer-tag">{tr('已登录可打分', 'Ready to rate')}</span>
                <strong>{viewer.display_name || viewer.author_handle}</strong>
                <p>
                  {tr(
                    '点击下方任意题目的「打分」按钮即可评分或修改已有评价。',
                    'Click Rate on any task below to submit or update your rating.',
                  )}
                </p>
              </div>
            ) : (
              <div className="ratings-viewer-card">
                <span className="ratings-viewer-tag">{tr('访客浏览模式', 'Guest view')}</span>
                <strong>{tr('登录后开始给题目打分', 'Sign in to rate tasks')}</strong>
                <p>
                  {tr(
                    '未登录可查看全部题目的分数与标签；登录后即可用自己的账号参与评价。',
                    'Everyone can view scores and labels; sign in with your account to submit ratings.',
                  )}
                </p>
                <a className="button button-primary" href={loginUrl}>
                  {tr('登录账号', 'Sign in')}
                </a>
              </div>
            )}
          </div>
        </header>

        {stats && (
          <section className="ratings-kpis" aria-label={tr('评价总览统计', 'Rating overview stats')}>
            <article className="ratings-kpi">
              <span>{tr('收录公开题目', 'Public tasks')}</span>
              <strong>{stats.total_tasks}</strong>
              <small>{tr(`已获评价 ${stats.rated_tasks} 题`, `${stats.rated_tasks} rated`)}</small>
            </article>
            <article className="ratings-kpi">
              <span>{tr('累计评价总数', 'Total ratings')}</span>
              <strong>{stats.total_ratings}</strong>
              <small>
                {tr(
                  `人类 ${stats.human_ratings} · AI ${stats.ai_ratings}`,
                  `Human ${stats.human_ratings} · AI ${stats.ai_ratings}`,
                )}
              </small>
            </article>
            <article className="ratings-kpi">
              <span>{tr('全站综合均分', 'Overall average')}</span>
              <strong>
                {stats.overall_avg_stars != null ? Number(stats.overall_avg_stars).toFixed(2) + ' ★' : '—'}
              </strong>
              <small>{tr('满分 5.00 星', 'Out of 5.00 stars')}</small>
            </article>
            <article className="ratings-kpi">
              <span>{tr('AI 评价接入', 'AI rating tool')}</span>
              <strong>MCP / CLI</strong>
              <small>
                {tr(
                  'goldbach-cli rate · POST /api/v1/mcp (goldbach_rate_task)',
                  'goldbach-cli rate · POST /api/v1/mcp (goldbach_rate_task)',
                )}
              </small>
            </article>
          </section>
        )}

        <section className="ratings-label-strip" aria-label={tr('按评价等级筛选', 'Filter by rating label')}>
          <button
            type="button"
            className={'ratings-pill' + (label === 'all' ? ' is-active' : '')}
            onClick={() => {
              setLabel('all')
              setPage(1)
            }}
          >
            <span>{tr('全部题目', 'All tasks')}</span>
            {stats && <b>{stats.total_tasks}</b>}
          </button>
          {RATING_LABEL_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={'ratings-pill rating-pill-' + key + (label === key ? ' is-active' : '')}
              onClick={() => {
                setLabel(key)
                setPage(1)
              }}
            >
              <span>{RATING_LABELS[key][lang]}</span>
              {stats && <b>{stats.label_counts?.[key] ?? 0}</b>}
            </button>
          ))}
        </section>

        <section className="ratings-controls" aria-label={tr('筛选与排序', 'Filter and sort')}>
          <label className="ratings-search-box">
            <span className="visually-hidden">{tr('搜索题目', 'Search tasks')}</span>
            <input
              type="search"
              value={searchInput}
              placeholder={tr(
                '搜索题号、命题描述、路线或来源…',
                'Search task ID, statement, route, or source…',
              )}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <select
            aria-label={tr('筛选研究台', 'Filter by desk')}
            value={desk}
            onChange={(e) => {
              setDesk(e.target.value)
              setPage(1)
            }}
          >
            <option value="">{tr('全部研究台', 'All research desks')}</option>
            {(data?.desks || []).map((d) => (
              <option key={d.slug} value={d.slug}>
                {lang === 'zh' ? d.title_zh : d.title_en}
              </option>
            ))}
          </select>
          <select
            aria-label={tr('筛选题目状态', 'Filter by task status')}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            <option value="all">{tr('全部状态', 'All statuses')}</option>
            <option value="open">{STATUS_NAMES[lang].open}</option>
            <option value="proved">{STATUS_NAMES[lang].proved}</option>
            <option value="refuted">{STATUS_NAMES[lang].refuted}</option>
            <option value="closed">{STATUS_NAMES[lang].closed}</option>
          </select>
          <select
            aria-label={tr('筛选卡牌等级', 'Filter by card tier')}
            value={rarity}
            onChange={(e) => {
              setRarity(e.target.value)
              setPage(1)
            }}
          >
            <option value="all">{tr('全部卡牌等级', 'All card tiers')}</option>
            {BATTLE_RARITIES.map((tier) => {
              const count = stats?.rarity_counts?.[tier]
              return (
                <option key={tier} value={tier}>
                  {count != null ? `${tier} (${count})` : tier}
                </option>
              )
            })}
          </select>
          <select
            aria-label={tr('排序方式', 'Sort order')}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value)
              setPage(1)
            }}
          >
            <option value="order">{tr('题目顺序（默认）', 'Task order (default)')}</option>
            <option value="power_desc">{tr('战力从高到低', 'Highest battle power')}</option>
            <option value="rating_desc">{tr('评分从高到低', 'Highest rated first')}</option>
            <option value="rating_asc">{tr('评分从低到高', 'Lowest rated first')}</option>
            <option value="count_desc">{tr('评价数从多到少', 'Most rated first')}</option>
            <option value="recent">{tr('最近有评价', 'Recently rated')}</option>
          </select>
        </section>

        {boardQuery.isLoading && !data && <Loading />}
        {boardQuery.isError && <Failure query={boardQuery} />}

        {data && (
          <section className="ratings-board-panel">
            <div className="ratings-board-meta">
              <span>
                {tr(
                  `共匹配 ${data.total} 道题目 · 第 ${page} / ${totalPages} 页`,
                  `${data.total} matching tasks · Page ${page} of ${totalPages}`,
                )}
              </span>
              <span className="ratings-board-note">
                {tr('非公开反馈仅管理员后台可见', 'Private feedback is visible to admins only')}
              </span>
            </div>

            {data.items.length === 0 ? (
              <p className="ratings-empty">
                {tr('当前筛选条件下没有匹配的题目。', 'No tasks match the current filters.')}
              </p>
            ) : (
              <div className="ratings-table-wrap">
                <table className="ratings-table">
                  <thead>
                    <tr>
                      <th className="col-seq">#</th>
                      <th className="col-task">{tr('题目列表', 'Task')}</th>
                      <th className="col-score">{tr('评价分数（5星）', '5-Star Score')}</th>
                      <th className="col-label">{tr('评价等级', 'Verdict')}</th>
                      <th className="col-action">{tr('打分操作', 'Action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => {
                      const info = ratingSummaryBadge(item.rating_summary)
                      const plain =
                        lang === 'zh' ? item.plain_zh || item.plain_en : item.plain_en || item.plain_zh
                      const taskHref =
                        deskPath(item.desk) +
                        '?lang=' +
                        encodeURIComponent(lang) +
                        '&lemma=' +
                        encodeURIComponent(item.task_id)
                      return (
                        <tr key={item.task_id}>
                          <td className="col-seq">
                            <span className="rating-seq-num">{item.order_index}</span>
                          </td>
                          <td className="col-task">
                            <div className="rating-task-head">
                              <BattleRatingChip rating={item.battle_rating} showPower />
                              <a className="rating-task-id" href={taskHref}>
                                <code>{item.task_id}</code>
                              </a>
                              <span className="rating-meta-pill">
                                {lang === 'zh' ? item.desk_title_zh : item.desk_title_en}
                              </span>
                              <span className={'rating-status-dot status-' + item.status}>
                                {STATUS_NAMES[lang][item.status] || item.status}
                              </span>
                              <span className="rating-origin-tag">
                                {ORIGIN_NAMES[lang][item.origin] || item.origin}
                              </span>
                            </div>
                            {plain && (
                              <Formula as="p" className="rating-task-plain">
                                {plain}
                              </Formula>
                            )}
                            <div className="rating-task-sub">
                              {item.route_id && (
                                <span>{tr(`路线：${item.route_id}`, `Route: ${item.route_id}`)}</span>
                              )}
                              {item.source &&
                                (safeLink(item.source) ? (
                                  <a href={safeLink(item.source)} target="_blank" rel="noopener noreferrer">
                                    {tr('来源 ↗', 'Source ↗')}
                                  </a>
                                ) : (
                                  <span>{tr(`来源：${item.source}`, `Source: ${item.source}`)}</span>
                                ))}
                            </div>
                          </td>
                          <td className="col-score">
                            <StarDisplay summary={item.rating_summary} />
                            <div className="rating-split-caption">
                              {info.hasRatings
                                ? tr(
                                    `人类 ${info.humanCount}${info.humanAvg !== null ? ` (${info.humanAvg.toFixed(1)}★)` : ''} · AI ${info.aiCount}${info.aiAvg !== null ? ` (${info.aiAvg.toFixed(1)}★)` : ''}`,
                                    `Human ${info.humanCount}${info.humanAvg !== null ? ` (${info.humanAvg.toFixed(1)}★)` : ''} · AI ${info.aiCount}${info.aiAvg !== null ? ` (${info.aiAvg.toFixed(1)}★)` : ''}`,
                                  )
                                : tr('等待首个评价', 'Awaiting first rating')}
                            </div>
                          </td>
                          <td className="col-label">
                            <RatingLabelChip summary={item.rating_summary} alwaysShow />
                          </td>
                          <td className="col-action">
                            <div className="rating-row-actions">
                              {item.my_rating && (
                                <span className="rating-mine-tag">
                                  {tr(`我评了 ${item.my_rating.stars}★`, `You: ${item.my_rating.stars}★`)}
                                </span>
                              )}
                              <button
                                type="button"
                                className={'button' + (item.my_rating ? '' : ' button-primary')}
                                onClick={() => setActiveItem(item)}
                              >
                                {item.my_rating
                                  ? tr('修改评价', 'Edit rating')
                                  : viewer?.authenticated
                                    ? tr('去打分', 'Rate')
                                    : tr('查看 / 打分', 'View / Rate')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <nav className="table-pager ratings-pager" aria-label={tr('分页导航', 'Pagination')}>
                <button
                  type="button"
                  className="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {tr('上一页', 'Previous')}
                </button>
                <label className="pager-jump">
                  <span>{tr('第', 'Page')}</span>
                  <select
                    aria-label={tr('选择页码', 'Select page')}
                    value={page}
                    onChange={(e) => setPage(Number(e.target.value))}
                  >
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n} / {totalPages}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  {tr('下一页', 'Next')}
                </button>
              </nav>
            )}
          </section>
        )}
      </main>
      <RateDialog item={activeItem} viewer={viewer} onClose={() => setActiveItem(null)} />
      <CommunityBand site={site.data} />
    </>
  )
}
