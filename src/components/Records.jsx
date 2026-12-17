import { useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import {
  ACTIVITY_PAGE_SIZE,
  RECORD_PAGE_SIZE,
  eventTime,
  locale,
  repository,
  strings,
  topic,
  tr,
} from '../js/config.mjs'
import { agentName } from '../js/dom.mjs'
import { fetchPublicJson } from '../api/http.mjs'
import { useNearScreen } from '../hooks'
import { Failure, Loading, Pager, RunLink } from './Common'
import { RecordLinks } from '../content/Introduction'

function Activity({ event }) {
  const date = new Date(typeof event.at === 'number' ? event.at * 1000 : event.at)
  return (
    <li className="activity-item">
      <div className="activity-details">
        <strong>{strings.activities[event.kind] || strings.event}</strong>
        <div className="activity-byline">
          <span>{event.handle || strings.participant}</span>
          <code>{event.lemma_id}</code>
        </div>
      </div>
      <div className="activity-links">
        {Number.isFinite(date.getTime()) && (
          <time dateTime={date.toISOString()}>{eventTime.format(date)}</time>
        )}
        {event.run_id > 0 ? (
          <RunLink key={event.run_id} run={event} />
        ) : (
          event.pr > 0 && (
            <a className="evidence-link" href={repository + '/pull/' + event.pr}>
              {strings.pullRequest} ↗
            </a>
          )
        )}
      </div>
    </li>
  )
}

export function Community({ desk, failed }) {
  const [current, setPage] = useState(1)
  const events = desk?.activities ?? []
  const pages = Math.max(1, Math.ceil(events.length / ACTIVITY_PAGE_SIZE))
  const page = Math.min(pages, current)
  return (
    <section className="section" id="community" aria-labelledby="community-title">
      <div className="section-heading">
        <div>
          <h2 id="community-title">{tr('社区动态', 'Community activity')}</h2>
          <p>
            {tr(
              '查看引理领取、提交和权威 Lean 验证结果。',
              'Follow claims, submissions, and Lean verification results.',
            )}
          </p>
        </div>
        <dl className="desk-counts">
          <div>
            <dt>{tr('活跃会话', 'Active sessions')}</dt>
            <dd id="desk-active">{desk?.active?.toLocaleString(locale) ?? '—'}</dd>
          </div>
          <div>
            <dt>{tr('累计会话', 'Total sessions')}</dt>
            <dd id="desk-sessions">{desk?.sessions?.toLocaleString(locale) ?? '—'}</dd>
          </div>
        </dl>
      </div>
      {failed && (
        <p className="desk-notice" id="desk-notice" role="status">
          {desk ? strings.stale : strings.deskUnavailable}
        </p>
      )}
      <div className="community-grid">
        <section className="community-card" aria-labelledby="activity-title">
          <h3 id="activity-title">{tr('最近动态', 'Recent activity')}</h3>
          <ol className="community-list" id="desk-activity">
            {events.length ? (
              events
                .slice((page - 1) * ACTIVITY_PAGE_SIZE, page * ACTIVITY_PAGE_SIZE)
                .map((event, i) => <Activity key={i} event={event} />)
            ) : (
              <li className="empty-state">{desk ? strings.noActivity : '—'}</li>
            )}
          </ol>
          <Pager
            id="activity"
            label={tr('社区动态分页', 'Activity pages')}
            page={page}
            pages={pages}
            change={setPage}
          />
        </section>
      </div>
    </section>
  )
}

function Manifest({ run }) {
  const [open, setOpen] = useState(false)
  const params = { run: run.run_id, attempt: run.run_attempt }
  const query = useQuery({
    queryKey: ['manifest', topic, params],
    enabled: open && !run.manifest,
    staleTime: Infinity,
    queryFn: ({ signal }) => fetchPublicJson('api/record-manifest?' + new URLSearchParams(params), signal),
  })
  const manifest = run.manifest || query.data?.manifest
  return (
    <details className="manifest" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{strings.manifest}</summary>
      {open &&
        (manifest ? (
          <pre>{JSON.stringify(manifest, null, 2)}</pre>
        ) : query.isError ? (
          <Failure query={query} />
        ) : (
          <Loading />
        ))}
    </details>
  )
}

function Record({ run }) {
  const status = run.verdict === 'ACCEPTED' ? 'accepted' : 'rejected'
  const agent = run.agent
  return (
    <article data-run={run.run_id + '/' + run.run_attempt}>
      <div className="log-entry">
        <div className="log-main">
          <code className="log-id">{run.lemma_id}</code>
          <div className="log-meta">
            <span className="log-note">
              {strings.attempt} {run.run_attempt} · #{run.run_id}
            </span>
            {run.kind && run.kind !== 'prove' && <span className="log-note">{run.kind}</span>}
          </div>
        </div>
        <span className={'verdict verdict-' + status}>{strings[status]}</span>
        <RunLink run={run} />
      </div>
      {agent && (
        <p className="log-note agent-attribution">
          {tr('模型：', 'Model: ')}
          {agentName(agent.model)} · Harness: {agentName(agent.harness)}
          {agent.harness_version && agent.harness_version !== 'unknown' && ' ' + agent.harness_version} ·{' '}
          {agent.source === 'self_reported' ? tr('提交者自报', 'Self-reported') : tr('未记录', 'Unrecorded')}
        </p>
      )}
      {(run.has_manifest || run.manifest) && <Manifest run={run} />}
    </article>
  )
}

export function Records({ latest }) {
  const [ref, visible] = useNearScreen()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['records', topic, page, page === 1 ? latest?.run_id + '/' + latest?.run_attempt : null],
    queryFn: ({ signal }) =>
      fetchPublicJson(
        'api/records?' + new URLSearchParams({ view: 'summary', page, limit: RECORD_PAGE_SIZE }),
        signal,
      ),
    enabled: visible,
    placeholderData: keepPreviousData,
  })
  const { data } = query
  const pages = Math.max(1, data?.pages || Math.ceil((data?.total || 0) / RECORD_PAGE_SIZE))
  return (
    <section className="section" id="records" aria-labelledby="records-title">
      <div className="section-heading">
        <div>
          <h2 id="records-title">{tr('验证日志', 'Verification log')}</h2>
          <p>
            {tr(
              '按运行从新到旧。一次验证尝试只判定它对应的引理。',
              'Newest runs first. Each verification attempt judges only its own lemma.',
            )}
          </p>
        </div>
        <RecordLinks topic={topic} />
      </div>
      <div className="records-card" ref={ref}>
        <h3>{tr('最近核验', 'Recent checks')}</h3>
        <div className="log" id="verification-log" aria-busy={query.isFetching}>
          {query.isError ? (
            <Failure query={query} />
          ) : !data ? (
            <Loading />
          ) : data.results.length ? (
            data.results.map((run) => <Record key={run.run_id + '/' + run.run_attempt} run={run} />)
          ) : (
            <p className="empty-state">{strings.noRecords}</p>
          )}
        </div>
        <Pager
          id="record"
          label={tr('验证日志分页', 'Log pages')}
          page={data?.page || page}
          pages={pages}
          change={setPage}
          busy={query.isFetching}
        />
      </div>
    </section>
  )
}
