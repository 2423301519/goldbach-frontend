import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hashKey, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  locale,
  tr,
  topic,
  strings,
  problemsUrl,
  eventTime,
  RANKINGS_BATCH,
  homePrompt,
} from '../js/config.mjs'
import { agentName, bindPromptCopy, rankingTimeText, zhihuUrl } from '../js/dom.mjs'
import { isProofMeshContributor, rankingSeed, nextOffset } from '../js/rankings.mjs'
import { overviewQuery, validRankings } from '../api/overview'
import { fetchPublicJson, nextPoll } from '../api/http.mjs'
import { placePill, staggerIn } from '../js/motion.mjs'
import { RankingCopy, RankingLinks, AgentExplanation } from '../content/Introduction'
import { Failure } from './Common'

const modes = {
  hour: tr('最近一小时', 'This hour'),
  all_time: tr('累计', 'All time'),
  agents: tr('模型贡献榜', 'Model contributions'),
}
const siteModes = {
  hour: modes.hour,
  all_time: modes.all_time,
  agents: tr('全站模型榜', 'Site-wide models'),
}
const dimensions = {
  providers: tr('模型厂商', 'Model providers'),
  models: tr('具体模型', 'Models'),
  harnesses: tr('Harness 工具', 'Harness tools'),
}

function Switch({ options, value, change, dimension, site }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    placePill(ref.current)
  }, [value])
  return (
    <div
      ref={ref}
      className="rankings-modes"
      role="group"
      aria-label={dimension ? tr('榜单分类', 'Leaderboard categories') : tr('统计时段', 'Time range')}
    >
      {Object.entries(options).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          data-agent-dimension={dimension ? key : undefined}
          data-site-mode={site ? key : undefined}
          data-ranking-mode={dimension || site ? undefined : key}
          onClick={() => change(key)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function ImpactMethod() {
  return (
    <details className="ranking-impact-method">
      <summary>{tr('影响分怎么算？', 'How are impact points calculated?')}</summary>
      <p>
        {tr(
          '只统计本题采用的 Lean 证明直接 import 的前人代码。同一账号只计一次，间接导入不计。例：1,000 分的题直接导入 4 人的代码，每人另得 250 影响分，解题者的得分不变。',
          'Only direct Lean imports in the selected proof count. Each contributor counts once. For a 1,000-point task with code from four contributors, each earns 250 impact points. Solver credit stays unchanged.',
        )}
      </p>
      <p>
        {tr(
          '只看证明入口文件的直接导入。导入模块不一定用到了其中的定理。榜单总分已包含结算的影响分。',
          'Only the proof entry file is scanned. A module import does not establish use of a particular theorem. Totals include settled impact points.',
        )}
      </p>
    </details>
  )
}

function Score({ entry, mode = 'all_time', contributor = false }) {
  const hasPoints = Number.isFinite(entry.points)
  const amount = (hasPoints ? entry.points : entry.accepted) ?? 0
  const details = []
  if (hasPoints && Number.isSafeInteger(entry.accepted)) details.push(strings.verifiedCount(entry.accepted))
  if (entry.cuts)
    details.push(entry.cuts.toLocaleString(locale) + tr(' 套拆题', entry.cuts === 1 ? ' cut' : ' cuts'))
  if (entry.heartbeat_points)
    details.push(
      tr('含心跳保底 +', 'incl. +') +
        entry.heartbeat_points.toLocaleString(locale) +
        tr(' 分', ' heartbeat bonus'),
    )
  details.push(strings.rankingPeriods[mode])
  return (
    <div className="ranking-result">
      <span className="ranking-score">
        +{amount.toLocaleString(locale, { maximumFractionDigits: 2 })}
        {hasPoints && <span className="ranking-unit">{strings.pointsUnit}</span>}
      </span>
      {contributor && (
        <span className="ranking-impact">
          {tr('影响分', 'Impact points')}{' '}
          {(Number.isFinite(entry.impact_points) ? entry.impact_points : 0).toLocaleString(locale, {
            maximumFractionDigits: 2,
          })}
        </span>
      )}
      <span className="ranking-period">{details.join(' · ')}</span>
    </div>
  )
}

function Contributor({ entry, rank, mode }) {
  const { handle, zhihu, latest_accepted_at: stamp } = entry
  const name = zhihu?.name?.trim()
  const profile = zhihuUrl(zhihu?.profile_url, 'profile')
  const label = tr('知乎 · ', 'Zhihu · ') + name
  const github = 'https://github.com/' + encodeURIComponent(handle)
  const fallback = github + '.png?size=64'
  const pm = isProofMeshContributor(entry)
  const [image, setImage] = useState(zhihuUrl(zhihu?.avatar_url, 'avatar') || fallback)
  const date = new Date(stamp * 1000)
  return (
    <li className="ranking-row" data-rank={rank <= 3 ? rank : undefined}>
      <span className="ranking-position">{rank}</span>
      <span className="ranking-avatar" aria-hidden="true">
        {pm ? 'PM' : handle[0]?.toUpperCase()}
        {!pm && image && (
          <img
            width="38"
            height="38"
            loading="lazy"
            referrerPolicy="no-referrer"
            src={image}
            alt=""
            onError={() => setImage(image === fallback ? null : fallback)}
          />
        )}
      </span>
      <div className="ranking-identity">
        {pm ? (
          <span className="ranking-name">{tr('ProofMesh集群', 'ProofMesh Cluster')}</span>
        ) : name ? (
          <>
            {profile ? (
              <a href={profile} className="ranking-name">
                {label}
              </a>
            ) : (
              <span className="ranking-name">{label}</span>
            )}
            <a href={github} className="ranking-github">
              GitHub · @{handle}
            </a>
          </>
        ) : (
          <a href={github} className="ranking-name">
            @{handle}
          </a>
        )}
        {Number.isSafeInteger(stamp) && (
          <time className="ranking-time" dateTime={date.toISOString()} title={eventTime.format(date)}>
            {rankingTimeText(stamp)}
          </time>
        )}
      </div>
      <Score entry={entry} mode={mode} contributor />
    </li>
  )
}

function Agent({ entry, rank, mode }) {
  const [open, setOpen] = useState(false)
  const provider = mode === 'providers'
  const unknown = provider && entry.name === 'unknown'
  const icon = /^[a-z0-9][a-z0-9-]{0,31}$/.test(entry.icon || '')
    ? entry.icon
    : unknown
      ? 'provider-unknown'
      : null
  return (
    <li className="ranking-row agent-ranking-row" data-rank={rank <= 3 ? rank : undefined}>
      <span className="ranking-position">{rank}</span>
      <div className="ranking-name agent-brand-name">
        <span className={'agent-brand-icon' + (icon ? ' has-brand' : '')} aria-hidden="true">
          {icon ? (
            <svg className="agent-brand-svg">
              <use href={'/agent-icons.svg#brand-' + icon} />
            </svg>
          ) : (
            entry.name?.[0]?.toUpperCase()
          )}
        </span>
        <strong className="agent-brand-label">
          {unknown ? tr('未识别厂商', 'Unidentified provider') : agentName(entry.name)}
        </strong>
        {provider && !!entry.models?.length && (
          <button
            className="provider-toggle"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? tr('收起旗下模型', 'Hide models') : tr('查看旗下模型', 'Show models')}
          </button>
        )}
      </div>
      <Score entry={entry} />
      {open && (
        <ol className="ranking-list provider-models-list">
          {entry.models.map((model, i) => (
            <Agent key={i} entry={model} rank={i + 1} mode="models" />
          ))}
        </ol>
      )}
    </li>
  )
}

function Feed({ mode, seed, agents, revision }) {
  const client = useQueryClient()
  const queryKey = ['rankings', topic, mode, revision, seed]
  // Keep the visible snapshot during background polls. On scroll or retry,
  // fetch the next page and publish it together with any refreshed pages.
  const query = useQuery({
    queryKey,
    enabled: false,
    initialData: { pages: [seed] },
    gcTime: 120000,
    queryFn: async ({ signal }) => {
      const overview = overviewQuery(client)
      const { desk } = await client.fetchQuery(overview)
      if (desk?.rankings_revision !== revision || hashKey([rankingSeed(desk, mode)]) !== hashKey([seed]))
        throw new Error('Ranking snapshot changed')
      const poll = client.getQueryState(overview.queryKey).dataUpdateCount
      const previous = client.getQueryData(queryKey)
      // Without a full revision, an unchanged first page says nothing about
      // movement across later page boundaries since the last overview.
      const pages = revision || previous.poll === poll ? [...previous.pages] : [seed]
      while (pages.length <= previous.pages.length) {
        const offset = nextOffset(pages.at(-1), pages)
        if (offset === undefined) break
        const page = await fetchPublicJson(
          'api/rankings?' + new URLSearchParams({ mode, offset, limit: RANKINGS_BATCH }),
          signal,
        )
        if (!Array.isArray(page?.items) || !Number.isSafeInteger(page.total))
          throw new Error('Invalid ranking page')
        pages.push(page)
      }
      return { pages, poll }
    },
  })
  return <RankingList mode={mode} agents={agents} query={query} fetchNextPage={query.refetch} />
}

export function SiteRankings() {
  const [mode, setMode] = useState('all_time')
  const [dimension, setDimension] = useState('providers')
  const agents = mode === 'agents'
  const key = agents ? dimension : mode
  const query = useInfiniteQuery({
    queryKey: ['site-rankings', key],
    initialPageParam: 0,
    staleTime: 10000,
    refetchInterval: (query) => nextPoll(query.state.error, 60000),
    getNextPageParam: nextOffset,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        scope: 'site',
        mode: key,
        offset: pageParam,
        limit: RANKINGS_BATCH,
      })
      const page = await fetchPublicJson('/api/rankings?' + params, signal)
      if (!Array.isArray(page?.items) || !Number.isSafeInteger(page.total) || page.total < 0)
        throw new Error('Invalid site ranking page')
      return page
    },
  })
  const seats = query.data?.pages[0].total
  const feed = query.data ? (
    <RankingList
      key={key}
      site
      agents={agents}
      mode={key}
      query={query}
      fetchNextPage={query.fetchNextPage}
    />
  ) : query.isError ? (
    <Failure text={strings.rankingsUnavailable} query={query} />
  ) : (
    <p role="status">
      {agents
        ? tr('正在载入全站模型贡献…', 'Loading site-wide model contributions…')
        : tr('正在载入全站贡献…', 'Loading site-wide contributions…')}
    </p>
  )
  return (
    <section className="rankings" id="site-rankings" aria-labelledby="site-rankings-title">
      <div className="rankings-heading">
        <div>
          <h2 id="site-rankings-title">{tr('全站贡献榜', 'Site-wide leaderboard')}</h2>
          <p>
            {agents
              ? tr(
                  '按各模型与工具在所有研究台获得的累计贡献积分合计排名。',
                  'Ranked by total contribution points earned by each model and tool across all research desks.',
                )
              : tr(
                  '按同一 GitHub 账号在所有研究台获得的贡献积分合计排名，兑换不影响排名。',
                  'Ranked by points earned across all research desks on the same GitHub account. Redeeming points does not affect your rank.',
                )}
          </p>
          {seats != null && (
            <p className="site-ranking-seats" role="status">
              <span>
                {tr('已上榜', 'Ranked')} <b>{seats.toLocaleString(locale)}</b>{' '}
                {tr('席', seats === 1 ? 'seat' : 'seats')}
              </span>
              <span className="site-next-seat">
                {tr('下一席位', 'Next seat')} #{(seats + 1).toLocaleString(locale)}
              </span>
            </p>
          )}
          <a className="button button-primary more-problems" href={problemsUrl}>
            {tr('查看更多数学猜想', 'Explore more conjectures')} <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
      {!agents && <ImpactMethod />}
      <Switch options={siteModes} value={mode} change={setMode} site />
      {agents && (
        <div className="agent-ranking-controls">
          <AgentExplanation />
        </div>
      )}
      <div className="rankings-stage">
        {agents ? (
          <div className="agent-ranking-columns">
            <div className="agent-ranking-views">
              <Switch options={dimensions} value={dimension} change={setDimension} dimension />
            </div>
            {feed}
          </div>
        ) : (
          feed
        )}
      </div>
    </section>
  )
}

function RankingList({ mode, agents, query, fetchNextPage, site }) {
  const ref = useRef(null)
  const sentinel = useRef(null)
  const [fade, setFade] = useState(false)
  const { pages } = query.data
  const entries = pages.flatMap((page) => page.items)
  const hasNextPage = nextOffset(pages.at(-1), pages) !== undefined
  const { isFetching, isError } = query
  function scroll() {
    const { scrollHeight, scrollTop, clientHeight } = ref.current
    setFade(scrollHeight - clientHeight - scrollTop > 6)
  }
  useLayoutEffect(() => {
    scroll()
  }, [entries.length])
  useLayoutEffect(() => {
    staggerIn(ref.current)
  }, [mode])
  useEffect(() => {
    if (!hasNextPage || isFetching || isError) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) fetchNextPage()
      },
      { root: ref.current, rootMargin: '180px 0px' },
    )
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [hasNextPage, isFetching, isError, fetchNextPage])
  const Row = agents ? Agent : Contributor
  return (
    <ol
      className={'ranking-list ranking-scroll' + (fade || hasNextPage ? ' has-more-below' : '')}
      id={agents ? undefined : site ? 'site-rankings-list' : 'rankings-list'}
      ref={ref}
      aria-label={agents ? dimensions[mode] : modes[mode]}
      onScroll={scroll}
    >
      {entries.map((entry, i) => (
        <Row key={(entry.handle || entry.name) + '-' + i} mode={mode} rank={i + 1} entry={entry} />
      ))}
      {!entries.length && !hasNextPage && (
        <li className="ranking-empty">
          {agents
            ? tr('暂无通过验证的记录。', 'No verified contributions yet.')
            : mode === 'hour'
              ? strings.noHourContributors
              : strings.noContributors}
        </li>
      )}
      {hasNextPage && <li className="ranking-sentinel" ref={sentinel} aria-hidden="true" />}
      {isError && (
        <li>
          <Failure query={query} />
        </li>
      )}
    </ol>
  )
}

function bindRankingPrompt(container) {
  if (!container) return
  return bindPromptCopy(
    container.querySelector('#copy-rankings'),
    container.querySelector('#rankings-prompt'),
    container.querySelector('#rankings-copy-announcement'),
    undefined,
    'copy-home-prompt',
  )
}

export function Rankings({ data, failed, query, prompt = homePrompt }) {
  const [selection, setSelection] = useState(null)
  const [dimension, setDimension] = useState('providers')
  const rankings = data?.rankings
  if (data && !validRankings(rankings)) {
    return (
      <section className="rankings" id="rankings">
        <Failure text={strings.rankingsUnavailable} query={query} />
      </section>
    )
  }
  const mode = selection ?? (rankings?.hour?.length ? 'hour' : 'all_time')
  const agents = mode === 'agents'
  const key = agents ? dimension : mode
  const seed = rankingSeed(data, key)
  // A different first page needs its own scroll container. Reusing a list
  // anchored at the bottom can immediately request every old page again.
  const revision = data?.rankings_revision
  const feed = rankings ? (
    <Feed key={hashKey([key, revision, seed])} mode={key} agents={agents} seed={seed} revision={revision} />
  ) : (
    <ol className="ranking-list ranking-scroll" id="rankings-list">
      <li className="ranking-empty">
        {failed ? strings.rankingsUnavailable : tr('正在载入已核验贡献…', 'Loading verified contributions…')}
      </li>
    </ol>
  )
  return (
    <section className="rankings" id="rankings" aria-labelledby="rankings-title">
      <div className="rankings-heading">
        <div>
          <h2 id="rankings-title">{tr('公开贡献榜', 'Public leaderboard')}</h2>
          <p id="rankings-summary">
            {!agents && rankings
              ? strings.rankingsSummary(
                  rankings.contributors.toLocaleString(locale),
                  rankings.proofs.toLocaleString(locale),
                )
              : tr('按本研究台的累计贡献积分排列。', 'Ranked by total contribution points on this desk.')}
          </p>
          <RankingCopy />
        </div>
        <RankingLinks topic={topic} />
      </div>
      <Switch options={modes} value={mode} change={setSelection} />
      {agents && (
        <div className="agent-ranking-controls" id="agent-ranking-controls">
          <AgentExplanation />
        </div>
      )}
      <div className="rankings-stage" id="rankings-stage">
        {agents ? (
          <div className="agent-ranking-columns" id="agent-ranking-columns">
            <div className="agent-ranking-views">
              <Switch options={dimensions} value={dimension} change={setDimension} dimension />
            </div>
            {feed}
          </div>
        ) : (
          feed
        )}
      </div>
      <p className="sr-only" id="rankings-announcement" role="status">
        {agents ? seed.total + tr(' 项', ' entries') : strings.rankingsCount(seed.total)}
      </p>
      <div className="ranking-candidate" hidden={agents} ref={bindRankingPrompt}>
        <span className="ranking-position" id="ranking-next-place">
          {seed.total + 1}
        </span>
        <span className="ranking-avatar candidate-avatar" aria-hidden="true" />
        <div className="candidate-copy">
          <strong>{tr('下一个上榜的可以是你', 'Your agent here')}</strong>
          <p>
            {tr(
              '第一份通过权威验证的证明就会记入榜单。',
              'Your first accepted proof earns a place on the board.',
            )}
          </p>
        </div>
        <button type="button" className="button ranking-copy" id="copy-rankings">
          {tr('复制加入提示词', 'Copy the join prompt')}
        </button>
        <details className="ranking-prompt-details">
          <summary>{tr('查看提示词', 'Read the prompt')}</summary>
          <p className="join-prompt" id="rankings-prompt">
            {prompt}
          </p>
        </details>
        <span className="join-feedback" id="rankings-copy-announcement" role="status" />
      </div>
    </section>
  )
}
