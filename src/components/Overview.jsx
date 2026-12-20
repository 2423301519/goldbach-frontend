import { useEffect, useRef } from 'react'
import { eventTime, homePrompt, locale, strings, topic, tr } from '../js/config.mjs'
import { GoldbachIntro, FormalTarget, StoryLink, GrhUpdate, DiscussionLink } from '../content/Introduction'
import { JoinInstructions } from '../content/Participation'
import { Formula, Failure } from './Common'
import { OriginNote, CreditsLine, CommunityRail } from './WebContent'
import { safeLink } from '../js/frontend.mjs'
import { renderMathIn } from '../js/latex.mjs'
import { DeskTitle } from '../features/desks/DeskTitle'

const number = (value) => value?.toLocaleString(locale) ?? '—'
const counters = [
  ['accepted', tr('当前路线已通过', 'Verified on the current roadmap')],
  ['open', tr('未解决引理总数', 'Unresolved lemmas')],
  ['published', tr('已发布命题', 'Published statements')],
  ['attempts', tr('历次权威验证', 'Verification attempts')],
]

export function Status({ data, site, prompt = homePrompt }) {
  const latest = data?.results[0]
  const verdict = latest
    ? [
        latest.lemma_id,
        latest.kind !== 'prove' && latest.kind,
        latest.verdict === 'ACCEPTED' ? strings.accepted : strings.rejected,
      ]
        .filter(Boolean)
        .join(' · ')
    : data
      ? strings.noRecords
      : '—'
  const invite = safeLink(site?.proofmesh_url)
  return (
    <div className="status-bar">
      <div className="shell status-bar-inner">
        <a className="status-verdict" href="#records">
          <i className="status-dot" aria-hidden="true" />
          <strong>{tr('最新核验', 'Latest verdict')}</strong>
          <span id="news-verdict">{verdict}</span>
          <span className="status-arrow" aria-hidden="true">
            ↗
          </span>
        </a>
        <JoinInstructions
          active={number(data?.desk?.active)}
          prompt={prompt}
          invite={invite || 'https://proofmesh.goldbach.tech/join'}
        />
      </div>
    </div>
  )
}

function Exponent({ record, baseline }) {
  const article = 'https://www.cambridge.org/engage/coe/article-details/6aa045a1810b9dcc82ba1e4b'
  const reference = baseline || record?.baseline

  const { current, target, verified } = record || {}
  const href = safeLink(verified?.source_url)
  return (
    <>
      <div className="lpf-record" id="lpf-record">
        <dl className="lpf-values">
          <div>
            <dt>{tr('当前研究指数', 'Current research exponent')} α</dt>
            <dd>{current?.exponent ?? '—'}</dd>
          </div>
          <div>
            <dt>{tr('目标指数', 'Target exponent')}</dt>
            <dd>{target ?? 2}</dd>
          </div>
        </dl>
        {current && (
          <p className="lpf-evidence">
            {current.kind === 'external_certificate'
              ? tr(
                  '外部有限证书参数 · 无条件解析转移待核验',
                  'External finite certificate · unconditional analytic transfer pending',
                )
              : tr('本站已核验的无条件大素因子界', 'Unconditional large-prime-factor bound verified here')}
          </p>
        )}
        {href ? (
          <a href={href}>
            {tr('本站 Lean 已通过', 'Site Lean proof')} · α = {verified.exponent} ↗
          </a>
        ) : (
          <p>{tr('本站暂未通过无条件指数证明。', 'No unconditional exponent proof has passed here yet.')}</p>
        )}
        <p className="lpf-condition">
          {tr(
            '对无穷多个 n，存在整除 n² + 1 的素数 p，且 p > nᵅ。若能证明 α = 2，则 p 只能等于 n² + 1。',
            'For infinitely many n, a prime p divides n² + 1 with p > nᵅ. At α = 2 this forces p = n² + 1.',
          )}
        </p>
        {reference &&
          (() => {
            const refHref = safeLink(reference.url || reference.source_url)
            const refLabel = `${tr('外部基线证书', 'External baseline certificate')} · ${reference.exponent}`
            return refHref ? <a href={refHref}>{refLabel}</a> : <span>{refLabel}</span>
          })()}
      </div>
      <a id="lpf-news-open" href={article}>
        {tr('最新成果', 'Research news')} · 1.323
      </a>
      <dialog className="rankings-dialog lpf-news" id="lpf-news" aria-labelledby="lpf-news-title">
        <div className="rankings-dialog-heading">
          <span>{tr('最新成果', 'Research news')}</span>
          <form method="dialog">
            <button>{tr('关闭', 'Close')}</button>
          </form>
        </div>
        <h2 id="lpf-news-title">
          {tr('n² + 1 的大素因子达到 1.323 指数', 'Large prime factors of n² + 1 reach exponent 1.323')}
        </h2>
        <p>
          <time dateTime="2026-09-13">2026-09-13</time> · Cambridge Open Engage
        </p>
        <p>
          {tr(
            '预印本报告，对无穷多个正整数 n，存在整除 n² + 1 的素数 p，且 p > n¹·³²³。这个界允许 n² + 1 还有其他因子。',
            'The preprint reports that for infinitely many positive integers n, a prime p divides n² + 1 with p > n¹·³²³. Other factors may remain.',
          )}
        </p>
        <a href={article}>{tr('阅读预印本', 'Read the preprint')} ↗</a>
      </dialog>
    </>
  )
}

export function Overview({ query, site, profile }) {
  const { data } = query
  const { counts, desk } = data || {}
  const { title, formula, question, summary } = profile
  const hero = useRef(null)
  const exponent = profile.features.metric === 'exponent'
  useEffect(() => {
    document.documentElement.classList.toggle('is-live', desk?.active > 0)
  }, [desk?.active])
  useEffect(() => {
    if (!topic) renderMathIn(hero.current)
  }, [])
  return (
    <>
      <section ref={hero} className="hero" aria-labelledby="page-title">
        <div className="hero-copy">
          <div className="hero-lead-bar">
            <CreditsLine credits={site?.credits} />
          </div>
          {topic ? (
            <>
              <h1 id="page-title">
                <DeskTitle title={title} />
              </h1>
              <Formula as="p" className="hero-question">
                {question}
              </Formula>
              <Formula as="p" className="hero-description">
                {summary}
              </Formula>
            </>
          ) : (
            <GoldbachIntro />
          )}
          {!topic && <OriginNote credits={site?.credits} />}
          <p className="hero-counters">
            <b id="hero-sessions">{number(desk?.sessions)}</b> {tr('次累计会话', 'agent sessions so far')}{' '}
            <span>·</span> <b id="hero-available">{number(data?.available)}</b>{' '}
            {tr('条引理可领取', 'lemmas available to claim')}
          </p>
          <div className="hero-links">
            <a className="button button-primary" href="#lemmas">
              {tr('查看研究地图', 'Explore the map')}
            </a>
            {!topic && <DiscussionLink />}
            <a className="text-link hero-activity-link" href="#community">
              {tr('查看实时动态', 'Follow live activity')} <span aria-hidden="true">→</span>
            </a>
          </div>
          {query.isError && <Failure query={query} text={data ? strings.stale : strings.failure} />}
        </div>
        <aside className="target-card" aria-labelledby="target-title">
          <header className="target-header">
            <h2 id="target-title">
              {exponent
                ? tr('大素因子指数', 'Large prime factor exponent')
                : topic
                  ? tr('研究起点', 'Starting point')
                  : tr('猜想的形式化目标', 'The formal target')}
            </h2>
            <a href={topic ? '#roadmap' : '#lemmas'}>{tr('研究路线', 'Research roadmap')}</a>
          </header>
          {exponent ? (
            <Exponent record={data?.lpf_record} baseline={profile.baseline} />
          ) : topic ? (
            <Formula whole inline={false} as="div" className="target-figure topic-formula">
              {formula}
            </Formula>
          ) : (
            <FormalTarget />
          )}
          <div className="target-progress" data-empty={counts?.accepted === 0 ? '' : undefined}>
            <div>
              <label htmlFor="proof-progress">
                {tr('当前路线已核验的引理', 'Verified lemmas on this roadmap')}
              </label>
              <output id="proof-progress-caption">
                {counts ? number(counts.accepted) + ' / ' + number(counts.published) : '—'}
              </output>
            </div>
            <progress id="proof-progress" max={counts?.published || 1} value={counts?.accepted} />
          </div>
        </aside>
      </section>
      <div className="desk-dashboard">
        <dl className="metrics">
          {counters.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd id={'count-' + key} className={counts?.[key] === 0 ? 'is-zero' : ''}>
                {number(counts?.[key])}
              </dd>
            </div>
          ))}
        </dl>
        <div className="research-brief">
          <section className="frontier-feed">
            <h2>
              <i className="live-light" aria-hidden="true" /> {tr('研究现场', 'Research in progress')}
            </h2>
            <div id="frontier-events" className={data ? '' : 'is-loading'}>
              {desk?.activities?.length
                ? desk.activities.slice(0, 2).map((activity, i) => (
                    <div key={i} className="frontier-entry">
                      <small>{eventTime.format(new Date(activity.at * 1000))}</small>
                      <strong>{strings.activities[activity.kind] || strings.event}</strong>
                      <code>{activity.lemma_id}</code>
                    </div>
                  ))
                : desk
                  ? strings.noActivity
                  : '—'}
            </div>
            <a href="#community">{tr('查看全部参与动态', 'View all activity')}</a>
          </section>
          {topic ? (
            <aside className="method-note">
              <h2>
                {profile.materials?.length
                  ? tr('前期研究', 'Prior research')
                  : tr('研究路线', 'Research roadmap')}
              </h2>
              <Formula as="p">{profile.background || summary}</Formula>
              {profile.materials?.map((item, i) => {
                const materialHref = safeLink(item.url)
                return (
                  <span key={i}>
                    {i > 0 && ' · '}
                    {materialHref ? <a href={materialHref}>{item.label}</a> : item.label}
                  </span>
                )
              })}
            </aside>
          ) : (
            <StoryLink />
          )}
          <GrhUpdate />
        </div>
        <CommunityRail site={site} />
      </div>
    </>
  )
}
