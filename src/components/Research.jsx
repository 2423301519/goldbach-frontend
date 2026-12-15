import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PAGE_SIZE, lang, locale, repository, strings, topic, tr } from '../js/config.mjs'
import { hardFlagSummary, programOf } from '../js/tasks.mjs'
import { taskHref, reportLabel } from '../js/dom.mjs'
import { useQueryClient } from '@tanstack/react-query'
import { mapQueries } from '../api/tasks.mjs'
import { ModuleBoundary } from './ModuleBoundary'
import { mainPrograms } from '../features/desks/profile'
import { createResearchMap } from '../js/research-map.mjs'
import { localize, tracksForMap } from '../js/overview.mjs'
import { useDebounced, useTaskPage } from '../hooks'
import { Badges, Verdict, TaskDialog } from './TaskDialog'
import { Failure, Formula, Loading, RunLink } from './Common'

function MapBoard({ overview, programs, program, select, showMatches, openGap, map }) {
  const client = useQueryClient()
  const element = useRef(null)
  useEffect(() => {
    const graph = createResearchMap(element.current, { queries: mapQueries(client), openGap, showMatches })
    map.current = graph
    return () => {
      graph.destroy()
      map.current = null
    }
  }, [client, openGap, showMatches, map])
  const tracks = overview?.tracks
  const counts = overview?.route_counts
  const published = overview?.counts.published
  useEffect(() => {
    if (tracks) map.current.update(tracksForMap(tracks), counts || {}, published, programs)
  }, [tracks, counts, published, programs, map])
  useEffect(() => {
    map.current.setProgram(program)
  }, [map, program, programs])
  return (
    <div className="research-map-v4" id="research-map-v4" ref={element}>
      <div className="rm-tools" aria-label={tr('研究地图筛选', 'Research map filters')}>
        <input
          id="rm-search"
          type="search"
          aria-label={tr('搜索路线或引理', 'Search routes or lemmas')}
          placeholder={tr('搜索路线或引理', 'Search routes or lemmas')}
        />
        <select id="rm-state" aria-label={tr('状态筛选', 'Filter by status')}>
          <option value="all">{tr('全部', 'All')}</option>
          <option value="open">{tr('仅未通过', 'Not verified')}</option>
          <option value="target">{tr('仅待突破', 'Open targets')}</option>
        </select>
        <div className="map-programs" role="group" aria-label={tr('研究路线', 'Programs')}>
          {[...programs].map(([key, title]) => {
            const counts = overview?.program_counts?.[key]
            return (
              <button
                key={key}
                type="button"
                className={'map-program-button' + (counts?.active ? ' route-active' : '')}
                data-program={key}
                aria-pressed={program === key}
                onClick={() => select(program === key ? '' : key)}
              >
                <Formula as="strong" className="program-name">
                  {title}
                </Formula>
                <span className="program-count">
                  {counts
                    ? strings.programCount(counts.verified, counts.total) +
                      ' · ' +
                      (counts.active || 0) +
                      tr(' 进行中', ' in progress')
                    : '—'}
                </span>
              </button>
            )
          })}
        </div>
        <div className="rm-segments">
          <button type="button" data-direction="vertical" className="active">
            {tr('纵向', 'Vertical')}
          </button>
          <button type="button" data-direction="horizontal">
            {tr('横向', 'Horizontal')}
          </button>
        </div>
        <div className="rm-segments">
          <button type="button" data-cards="compact" className="active">
            {tr('精简', 'Compact')}
          </button>
          <button type="button" data-cards="full">
            {tr('完整', 'Full')}
          </button>
        </div>
      </div>
      <div id="rm-search-results" className="rm-search-results" aria-live="polite" />
      <div id="map-focusbar" className="rm-focusbar" hidden />
      <div id="map-overview">
        <div className="rm-board-frame">
          <section id="rm-board" className="rm-board">
            <svg id="rm-board-svg" className="rm-board-svg" aria-hidden="true" />
            <div className="rm-board-header">
              <div id="rm-goal" className="rm-goal" role="button" tabIndex="0" />
            </div>
            <div id="rm-levels" className="rm-levels" />
          </section>
        </div>
      </div>
      <div id="map-route-view" hidden />
      <span id="map-context" className="sr-only">
        {programs.get(program) || strings.allPrograms}
      </span>
      <button id="map-reset" className="sr-only" type="button" hidden={!program} onClick={() => select('')}>
        {strings.allPrograms}
      </button>
    </div>
  )
}

function LemmaRow({ gap, programs, openGap }) {
  const title = programs.get(programOf(gap, programs))
  return (
    <tr>
      <td>
        <code className="statement-id">{gap.id}</code>
        <button className="statement-link" type="button" onClick={() => openGap(gap.id)}>
          <Formula>{localize(gap.plain_statement, lang) || gap.id}</Formula>
        </button>
        <Badges gap={gap} inline />
        {reportLabel(gap) && <span className="row-context">{reportLabel(gap)}</span>}
        {Number.isSafeInteger(gap.points) && (
          <span className="row-context">
            {gap.points.toLocaleString(locale)} {strings.pointsUnit}
          </span>
        )}
        {title && <span className="row-context">{title}</span>}
      </td>
      <td>
        <Verdict gap={gap} />
      </td>
      <td>{gap.latest ? <RunLink run={gap.latest} label={strings.latestRun} /> : strings.noRun}</td>
    </tr>
  )
}

const states = {
  all: tr('全部', 'All'),
  proved: strings.proved,
  open: tr('未通过', 'Not verified'),
  progress: tr('处理中', 'In progress'),
  available: tr('可领取', 'Available'),
}

function LemmaTable({ programs, filters, update, openGap, disclosure }) {
  const [expanded, setExpanded] = useState(false)
  const q = useDebounced(filters.q.trim().slice(0, 500))
  const query = useTaskPage({ ...filters, q }, expanded)
  const { data } = query
  const page = data?.page ?? filters.page
  const max = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))
  const first = (page - 1) * PAGE_SIZE + 1
  const changePage = (page) => update({ page })
  return (
    <details className="desk-disclosure" ref={disclosure} onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>{tr('展开全站引理总表', 'Browse all lemmas')}</summary>
      <div className="desk">
        <div className="filters">
          <label className="search-field" htmlFor="lemma-search">
            <span>{tr('搜索引理', 'Search lemmas')}</span>
            <input
              id="lemma-search"
              type="search"
              spellCheck={false}
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder={tr('引理编号、关键字或 Lean 命题', 'Lemma ID, keyword or Lean statement')}
            />
          </label>
          <label className="state-field" htmlFor="lemma-state">
            <span>{tr('证明状态', 'Proof status')}</span>
            <select
              id="lemma-state"
              value={filters.state}
              onChange={(e) => update({ state: e.target.value })}
            >
              {Object.entries(states).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <table className="data-table lemma-table">
          <thead>
            <tr>
              <th scope="col">{tr('命题', 'Statement')}</th>
              <th scope="col">{tr('状态', 'Status')}</th>
              <th scope="col">{tr('证据', 'Evidence')}</th>
            </tr>
          </thead>
          <tbody id="lemma-rows" aria-busy={query.isFetching}>
            {data?.gaps.length ? (
              data.gaps.map((gap) => (
                <LemmaRow key={gap.id} gap={gap} programs={programs} openGap={openGap} />
              ))
            ) : (
              <tr>
                <td colSpan="3" className="empty-state">
                  {query.isError ? <Failure query={query} /> : query.isPending ? <Loading /> : strings.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <nav className="pagination" aria-label={tr('页码', 'Pages')}>
          <span id="lemma-page-range" role="status">
            {data?.total ? strings.pageRange(first, first + data.gaps.length - 1, data.total) : ''}
          </span>
          <div className="page-controls">
            <button
              id="lemma-prev"
              type="button"
              disabled={page <= 1 || query.isFetching}
              onClick={() => changePage(page - 1)}
            >
              {tr('上一页', 'Previous')}
            </button>
            <label className="page-jump">
              <span className="sr-only">{tr('页码', 'Page')}</span>
              <select
                id="lemma-page"
                disabled={max === 1}
                value={page}
                onChange={(e) => changePage(Number(e.target.value))}
              >
                {Array.from({ length: max }, (_, i) => (
                  <option value={i + 1} key={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <button
              id="lemma-next"
              type="button"
              disabled={page >= max || query.isFetching}
              onClick={() => changePage(page + 1)}
            >
              {tr('下一页', 'Next')}
            </button>
          </div>
        </nav>
      </div>
    </details>
  )
}

function RoutePanel({ id, title, panel, counts, openGap }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(1)
  const query = useTaskPage({ panel: id, page }, open)
  const data = query.data
  const busy = ['working', 'submitted', 'checking'].filter((key) => counts?.[key])
  return (
    <details
      className={'route-panel' + (busy.length ? ' route-active' : '')}
      id={'track-' + id}
      data-route-panel={id}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        <Formula as="strong">{title}</Formula>
        <span className="route-meta">
          {panel?.meta} {panel?.total}
          {busy.map((key) => ' · ' + counts[key] + ' ' + strings.assignments[key])}
          {counts && ' · ' + counts.proved + tr(' 已核验', ' verified')}
        </span>
      </summary>
      <Formula as="p">{panel?.description}</Formula>
      {panel?.feeds?.length > 0 && (
        <p>
          {tr('用于', 'Feeds into')}{' '}
          {panel.feeds.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}{' '}
            </a>
          ))}
        </p>
      )}
      <div className="roadmap-tasks">
        {open &&
          (query.isError ? (
            <Failure query={query} />
          ) : !data ? (
            <Loading />
          ) : (
            <>
              {data.gaps.map((gap) => {
                const flag = hardFlagSummary(gap)
                return (
                  <a
                    key={gap.id}
                    href={taskHref(gap.id) + '#roadmap'}
                    data-roadmap-task={gap.id}
                    onClick={(e) => {
                      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                        e.preventDefault()
                        openGap(gap.id)
                      }
                    }}
                  >
                    <Formula>{localize(gap.plain_statement, lang)}</Formula>
                    {flag && ' [' + flag.title + ' · ' + flag.reason + ']'}
                  </a>
                )
              })}
              <button type="button" disabled={data.page <= 1} onClick={() => setPage(page - 1)}>
                {tr('上一页', 'Previous')}
              </button>
              <button
                type="button"
                disabled={data.page * PAGE_SIZE >= data.total}
                onClick={() => setPage(page + 1)}
              >
                {tr('下一页', 'Next')}
              </button>
            </>
          ))}
      </div>
    </details>
  )
}

export function Research({ profile, overview, map, children, retry }) {
  const [selected, setSelected] = useState(() => new URLSearchParams(location.search).get('lemma'))
  const [filters, setFilters] = useState({ q: '', state: 'all', program: '', page: 1 })
  const disclosure = useRef(null)
  const programs = useMemo(() => {
    if (!topic) return mainPrograms
    if (profile.programs.size) return profile.programs
    return new Map(Object.keys(overview?.program_counts || {}).map((key) => [key, key]))
  }, [profile.programs, overview?.program_counts])
  const update = useCallback((changes) => setFilters((current) => ({ ...current, page: 1, ...changes })), [])
  if (filters.program && !programs.has(filters.program)) {
    setFilters({ ...filters, program: '', page: 1 })
  }
  const showMatches = useCallback(
    (q) => {
      update({ program: '', q, state: 'all' })
      if (!disclosure.current) return
      disclosure.current.open = true
      disclosure.current.scrollIntoView({ block: 'start' })
    },
    [update],
  )
  return (
    <>
      <section className="section" id="lemmas" aria-labelledby="lemma-title">
        <div className="section-heading">
          <div>
            <h2 id="lemma-title">
              {topic
                ? profile.title + ' · ' + tr('研究地图', 'Research map')
                : tr('哥德巴赫研究地图', 'Goldbach research map')}
            </h2>
            <p>
              {tr(
                '选择一条研究路线、搜索已发布命题，或打开节点查看固定的 Lean 命题和验证证据。',
                'Choose a route, search published statements, or open a node to see its Lean statement and verification evidence.',
              )}
            </p>
          </div>
          {!topic && (
            <div className="heading-links">
              <a className="text-link" href={'/research-changes?lang=' + lang}>
                {tr('研究路线变更记录', 'Research change history')}
              </a>
              <a className="text-link" href={repository + '/blob/main/research/ROADMAP.md'}>
                {tr('查看完整路线', 'Read the full roadmap')} ↗
              </a>
            </div>
          )}
        </div>
        {profile.features.researchMap && (
          <ModuleBoundary version={overview?.tracks} retry={retry}>
            <MapBoard
              overview={overview}
              programs={programs}
              program={filters.program}
              select={(program) => update({ program })}
              map={map}
              openGap={setSelected}
              showMatches={showMatches}
            />
          </ModuleBoundary>
        )}
        <ModuleBoundary version={overview?.catalogue_revision}>
          <LemmaTable
            programs={programs}
            filters={filters}
            update={update}
            disclosure={disclosure}
            openGap={setSelected}
          />
        </ModuleBoundary>
      </section>
      <ModuleBoundary version={selected}>
        <TaskDialog id={selected} onClose={() => setSelected(null)} programs={programs} />
      </ModuleBoundary>
      {children}
      {topic && (
        <section className="section road-section" id="roadmap">
          <div className="section-heading">
            <div>
              <h2>{tr('研究路线', 'Research roadmap')}</h2>
            </div>
          </div>
          <div className="goldbach-tracks">
            <h3>{tr('按子命题领取', 'Choose a proof task')}</h3>
            {[...programs].map(([id, title]) => (
              <RoutePanel
                key={id}
                id={id}
                title={title}
                panel={profile.panels.get(id)}
                counts={overview?.panel_counts?.[id]}
                openGap={setSelected}
              />
            ))}
          </div>
        </section>
      )}
    </>
  )
}
