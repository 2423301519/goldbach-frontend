import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  Atom,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  LayoutGrid,
  List,
  Network,
  Search,
  Pause,
  Play,
  Orbit,
  Undo2,
} from 'lucide-react'
import { lang, locale, strings, topic, tr } from '../js/config.mjs'
import { filterRoutes, localize, researchMap } from '../js/overview.mjs'
import { useQueryClient } from '@tanstack/react-query'
import { mapQueries } from '../api/tasks.mjs'
import { createRouteView } from '../js/research-map.mjs'
import { BattleRatingChip } from './BattleRatingWidgets'
import { LemmaAtlas } from './LemmaAtlas'
import { MapDirections } from './MapDirections'
import { MapVisual } from './MapFlow'
import { Connectors, VerificationRing, NetworkGraph } from './RouteGraph'
import { useDebounced, useTaskPage } from '../hooks'
import { Failure, Formula, Loading } from './Common'

const ClassicMap = lazy(() => import('./ClassicMap'))
const pageSize = 6
const branchSize = 3
const routeName = (track) => track.title[lang] || track.id
const ordinal = (index) => String(index + 1).padStart(2, '0')

function Stepper({ index, count, change, label }) {
  if (count <= 1) return null
  return (
    <span className="rm-stepper" role="group" aria-label={label}>
      <button
        type="button"
        disabled={!index}
        aria-label={tr('上一页', 'Previous')}
        onClick={() => change(index - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <span>
        {index + 1} / {count}
      </span>
      <button
        type="button"
        disabled={index + 1 >= count}
        aria-label={tr('下一页', 'Next')}
        onClick={() => change(index + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </span>
  )
}

function Directory({ visible, index, choose, focused }) {
  const page = Math.floor(index / pageSize)
  const start = page * pageSize
  const label = tr('路线目录', 'Routes')
  return (
    <nav className="rm-directory" aria-label={label}>
      <div className="rm-directory-head">
        <List size={17} />
        <strong>{label}</strong>
        <span className="rm-total">{visible.length}</span>
        <Stepper
          index={page}
          count={Math.ceil(visible.length / pageSize)}
          label={label}
          change={(next) => choose(visible[next * pageSize].id)}
        />
      </div>
      <div className="rm-entries">
        {visible.slice(start, start + pageSize).map((track, i) => {
          const { verified, total, pct, open_target } = track.counts
          const title = routeName(track)
          return (
            <div className="rm-entry" data-track={track.id} key={track.id}>
              <button
                type="button"
                className="rm-select"
                aria-pressed={focused && start + i === index}
                title={title}
                onClick={() => choose(track.id)}
              >
                <span className="rm-number">{ordinal(start + i)}</span>
                <Formula as="strong">{title}</Formula>
                <span className="rm-entry-progress">
                  <span className="rm-meter" aria-hidden="true">
                    <i style={{ width: pct + '%' }} />
                  </span>
                  {tr('已核验', 'Verified')} {verified} / {total}
                  {open_target > 0 && (
                    <span className="rm-target">
                      {open_target} {tr('待突破', open_target === 1 ? 'target' : 'targets')}
                    </span>
                  )}
                </span>
              </button>
              <button
                className="enter-small"
                type="button"
                data-enter={track.id}
                title={tr('查看引理', 'View lemmas')}
                aria-label={tr('查看引理', 'View lemmas') + ' · ' + title}
              >
                <ArrowRight size={17} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="rm-mobile-picker">
        <select aria-label={label} value={visible[index].id} onChange={(e) => choose(e.target.value)}>
          {visible.map((track, i) => (
            <option value={track.id} key={track.id}>
              {ordinal(i)} · {routeName(track)}
            </option>
          ))}
        </select>
        <Stepper
          index={index}
          count={visible.length}
          label={label}
          change={(next) => choose(visible[next].id)}
        />
      </div>
    </nav>
  )
}

function Neighbors({ ids, byId, follow, incoming = false }) {
  const [page, setPage] = useState(0)
  const [active, setActive] = useState(null)
  const pages = Math.ceil(ids.length / branchSize)
  const index = Math.min(page, Math.max(pages - 1, 0))
  const slice = ids.slice(index * branchSize, (index + 1) * branchSize)
  const label = incoming ? tr('为它提供支持', 'Inputs') : tr('用到它的成果', 'Uses these results')
  return (
    <section className={incoming ? 'rm-branch rm-in' : 'rm-branch rm-out'} aria-label={label}>
      <div className="rm-branch-head">
        <h4>
          {label} <span>{ids.length}</span>
        </h4>
        <Stepper index={index} count={pages} change={setPage} label={label} />
      </div>
      {ids.length ? (
        <div className="rm-nodes">
          <Connectors incoming={incoming} ids={slice} active={active} />
          {slice.map((id) => (
            <div key={id} className="rm-node">
              <button
                type="button"
                data-neighbor={id}
                onMouseEnter={() => setActive(id)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(id)}
                onBlur={() => setActive(null)}
                onClick={() => follow(id)}
                title={routeName(byId.get(id))}
              >
                <Formula>{routeName(byId.get(id))}</Formula>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="rm-no-links">
          {incoming ? tr('暂无上游路线', 'No upstream routes') : tr('暂无下游路线', 'No downstream routes')}
        </p>
      )}
    </section>
  )
}

// Direction shortcuts and graph captions sit below the fold on phones.
function focusGuide(container) {
  requestAnimationFrame(() => {
    const guide = container.current?.querySelector('.rm-current')
    guide?.focus({ preventScroll: true })
    guide?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  })
}

function Guide({ model, current, follow, back, area, motion, home, container }) {
  const { total, open_target } = current.counts
  const navigate = (action) => {
    action()
    focusGuide(container)
  }
  const visit = (id) => navigate(() => follow(id))
  const linked = !!(current.upstream.length || current.feeds.length)
  return (
    <section className="rm-current" aria-labelledby="rm-current-title" tabIndex={-1}>
      <div className="rm-chart-tools">
        {back ? (
          <button type="button" onClick={() => navigate(back)}>
            <Undo2 size={15} />
            {tr('返回上一条', 'Previous route')}
          </button>
        ) : home ? (
          <button type="button" onClick={home}>
            <ChevronLeft size={16} />
            {tr('研究方向', 'Research areas')}
          </button>
        ) : (
          <span>{tr('路线导览', 'Route guide')}</span>
        )}
        <span className="rm-scope">{area || tr('全部方向', 'All areas')}</span>
      </div>
      <div className={'rm-diagram' + (linked ? '' : ' rm-isolated')}>
        {linked && (
          <Neighbors
            key={'in-' + current.id}
            incoming
            ids={current.upstream}
            byId={model.byId}
            follow={visit}
          />
        )}
        <div className="rm-highlight">
          <VerificationRing counts={current.counts} motion={motion} />
          <Formula key={current.id} as="h3" id="rm-current-title" aria-live="polite">
            {routeName(current)}
          </Formula>
          {!linked && <span>{tr('暂无相关路线', 'No related routes yet')}</span>}
        </div>
        {linked && (
          <Neighbors key={'out-' + current.id} ids={current.feeds} byId={model.byId} follow={visit} />
        )}
      </div>
      <div className="rm-brief">
        {current.description[lang] && <Formula as="p">{current.description[lang]}</Formula>}
        <div>
          {open_target > 0 && (
            <button type="button" className="rm-gold-link" data-enter={current.id} data-start-filter="target">
              {tr(`${open_target} 项待突破`, `${open_target} open target${open_target === 1 ? '' : 's'}`)}{' '}
              <ArrowUpRight size={15} />
            </button>
          )}
          <button type="button" data-enter={current.id} className="button rm-light-btn">
            {tr(`查看 ${total} 条引理`, `View ${total} lemmas`)} <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </section>
  )
}

function LemmaMatches({ text, showMatches }) {
  const q = useDebounced(text)
  const query = useTaskPage({ q, limit: 3 }, !!q)
  if (!text || text !== q) return null
  if (!query.data) return query.isError ? <Failure query={query} /> : <Loading />
  const { total, gaps } = query.data
  return (
    <div id="rm-search-results" className="rm-matches" aria-live="polite">
      <strong>
        {tr('匹配引理', 'Matching lemmas')} · {total.toLocaleString(locale)}
      </strong>
      {gaps.map((gap) => (
        <button type="button" key={gap.id} data-result-gap={gap.id} title={gap.id}>
          <BattleRatingChip rating={gap.battle_rating} compact showPower={false} />{' '}
          <Formula>{localize(gap.plain_statement, lang) || gap.id}</Formula>
        </button>
      ))}
      {query.isError && <Failure query={query} text={strings.stale} />}
      {total > gaps.length && (
        <button type="button" onClick={() => showMatches(q)}>
          {tr('查看全部匹配', 'See all matches')} →
        </button>
      )}
    </div>
  )
}

const touchPointer = window.matchMedia('(pointer: coarse)')
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribeMotion(callback) {
  motionPreference.addEventListener('change', callback)
  return () => motionPreference.removeEventListener('change', callback)
}

function useMotion(element) {
  const reduced = useSyncExternalStore(subscribeMotion, () => motionPreference.matches)
  const [paused, setPaused] = useState(false)
  const [onScreen, setOnScreen] = useState(() => !window.IntersectionObserver)
  useEffect(() => {
    if (!window.IntersectionObserver) return
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting))
    observer.observe(element.current.querySelector('#map-overview'))
    return () => observer.disconnect()
  }, [element])
  return { motion: !reduced && !paused && onScreen, paused, setPaused, reduced, onScreen }
}

export default function MapBoard({
  mode,
  setMode,
  overviewQuery,
  profile,
  programs,
  program,
  select,
  showMatches,
  openGap,
  map,
}) {
  const overview = overviewQuery.data
  const element = useRef(null)
  const [state, setState] = useState('all')
  const [query, setQuery] = useState('')
  const { motion, paused, setPaused, reduced, onScreen } = useMotion(element)
  const [chain, setChain] = useState(false)
  const [full, setFull] = useState(false)
  const [atlasQuery, setAtlasQuery] = useState('')
  const [path, setPath] = useState([])

  // Preserve the map's position in the viewport. Rotation can reflow the
  // preceding sections and change the browser's scroll anchor in full screen.
  const returnPosition = useRef(null)
  function toggleFull(next) {
    if (next) returnPosition.current = element.current.getBoundingClientRect().top / window.innerHeight
    setFull(next)
  }
  useLayoutEffect(() => {
    if (full || returnPosition.current === null) return
    const map = element.current
    const overview = map.querySelector('#map-overview')
    const position = returnPosition.current
    returnPosition.current = null
    if (overview.hidden) return
    let restoredY = window.scrollY
    const restore = () => {
      if (overview.hidden || window.scrollY !== restoredY) return
      const delta = map.getBoundingClientRect().top - position * window.innerHeight
      if (Math.abs(delta) > 0.5) window.scrollBy({ top: delta, behavior: 'instant' })
      restoredY = window.scrollY
    }
    restore()
    // Pending reflows can finish after unlocking. Watch only during the exit
    // transition, and never override navigation or a subsequent user scroll.
    const resize = new ResizeObserver(restore)
    resize.observe(document.body)
    const timer = setTimeout(() => resize.disconnect(), 250)
    return () => {
      clearTimeout(timer)
      resize.disconnect()
    }
  }, [full])

  const model = useMemo(
    () => researchMap(overview, programs, profile.routes),
    [overview, programs, profile.routes],
  )
  const visible = useMemo(() => {
    const list = filterRoutes(model.tracks, { program, state, query, lang })
    // Lead with a concrete example for each Goldbach area, if still published.
    const entry = {
      foundation: 'powers',
      grh: 'rh-grh-windows',
      correlation: 'representations',
      exceptions: 'exceptions',
    }
    const first = entry[program] || 'representations'
    if (!topic) list.sort((a, b) => Number(b.id === first) - Number(a.id === first))
    return list
  }, [model, program, state, query])
  const areas = useMemo(
    () =>
      topic
        ? []
        : [...programs].map(([id, title]) => ({
            id,
            title,
            count: model.tracks.filter((t) => t.groups[id]?.total > 0).length,
          })),
    [model, programs],
  )
  const hasIntro = areas.length === 4 && areas.every((area) => area.count)
  // A sparse background overview must not switch an open atlas to the guide.
  const [initialView] = useState(hasIntro ? 'atlas' : 'guide')
  const view = mode || initialView
  const atlas = view === 'atlas'
  const classic = view === 'classic'
  const searchText = atlas ? atlasQuery : query
  const placeholder = atlas
    ? tr('搜索引理编号、命题或路线', 'Find lemma, statement or route')
    : tr('搜索路线或引理', 'Search routes or lemmas')
  const index = Math.max(
    0,
    visible.findIndex((track) => track.id === path.at(-1)?.id),
  )
  const current = visible[index]
  const reset = () => {
    setChain(false)
    select('')
    setState('all')
    setQuery('')
    setPath([])
  }
  const show = (next) => {
    setFull(false)
    setAtlasQuery('')
    if (next === 'intro') reset()
    if (next === 'classic' && !classic) setPath([])
    setChain(false)
    setMode(next)
  }
  const openGuide = () => {
    show('guide')
    focusGuide(element)
  }
  const browse = (filter, field = '') => {
    setQuery('')
    setState(filter)
    select(field)
    setPath([])
    openGuide()
  }
  const inspect = (id) => {
    setPath([{ id }])
    openGuide()
  }
  const focusRoute = (id) => {
    if (id && !visible.some((track) => track.id === id)) reset()
    if (!id) setChain(false)
    setPath(id ? [{ id }] : [])
  }
  const follow = (id) => {
    // Links can lead outside the filtered directory. Save the filters for the return trip.
    const previous = { id: visible[index].id, program, state, query }
    if (!visible.some((track) => track.id === id)) reset()
    setPath([...path.slice(0, -1), previous, { id }])
  }
  const back = () => {
    const previous = path.at(-2)
    if (previous.program !== program) select(previous.program)
    setState(previous.state)
    setQuery(previous.query)
    setPath(path.slice(0, -1))
  }

  const client = useQueryClient()
  useEffect(() => {
    const graph = createRouteView(element.current, {
      queries: mapQueries(client),
      openGap,
      onFocus: (id) => {
        setFull(false)
        setMode('guide')
        setPath([{ id }])
      },
    })
    graph.clearFocus = () => {
      if (!element.current?.querySelector('#map-overview:not([hidden]) :is(.rm-network, .rm-classic)')) return
      setChain(false)
      setPath([])
    }
    map.current = graph
    return () => {
      graph.destroy()
      map.current = null
    }
  }, [client, openGap, map, setMode])
  useEffect(() => {
    map.current.update(model)
  }, [model, map, openGap])

  const filters = (
    <div className="rm-filters">
      <select
        id="rm-state"
        value={state}
        aria-label={tr('状态筛选', 'Filter by status')}
        onChange={(e) => {
          setState(e.target.value)
          setChain(false)
          if (view === 'intro') setMode('guide')
          setPath([])
        }}
      >
        <option value="all">{tr('全部状态', 'All statuses')}</option>
        <option value="open">{tr('有未解决引理', 'Unresolved lemmas')}</option>
        <option value="target">{tr('有待突破目标', 'Open targets')}</option>
      </select>
      {!classic && (
        <select
          className="rm-fields"
          value={program}
          aria-label={tr('研究方向', 'Research area')}
          onChange={(e) => {
            select(e.target.value)
            setChain(false)
            if (view === 'intro') setMode('guide')
            setPath([])
          }}
        >
          <option value="">{tr('全部方向', 'All areas')}</option>
          {[...programs].map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      )}
      {(program || state !== 'all' || query) && (
        <button type="button" id="map-reset" onClick={reset}>
          {tr('重置', 'Reset')}
        </button>
      )}
    </div>
  )

  return (
    <div className="research-map-v4" id="research-map-v4" ref={element}>
      <div id="map-overview" data-visible={onScreen} data-atlas={atlas} data-full={atlas && full}>
        <div className="rm-tools" role="group" aria-label={tr('研究地图筛选', 'Research map filters')}>
          <div className="rm-views" role="group" aria-label={tr('地图视图', 'Map view')}>
            <button type="button" aria-pressed={atlas} onClick={() => show('atlas')}>
              <Atom size={18} />
              {tr('引理全图', 'Atlas')}
            </button>
            {hasIntro && (
              <button type="button" aria-pressed={view === 'intro'} onClick={() => show('intro')}>
                <Orbit size={17} />
                {tr('研究方向', 'Areas')}
              </button>
            )}
            <button type="button" aria-pressed={view === 'guide'} onClick={() => show('guide')}>
              <Compass size={17} />
              {tr('路线导览', 'Guide')}
            </button>
            <button type="button" aria-pressed={view === 'network'} onClick={() => show('network')}>
              <Network size={17} />
              {tr('路线全景图', 'Network')}
            </button>
            <button
              type="button"
              aria-pressed={classic}
              onClick={() => show('classic')}
              aria-label={tr('引理全览', 'Lemma overview')}
              title={tr('旧版研究地图', 'Classic research map')}
            >
              <LayoutGrid size={17} />
              {tr(
                '引理全览',
                <>
                  <span className="rm-overview-long">Lemma overview</span>
                  <span className="rm-overview-short">Lemmas</span>
                </>,
              )}
            </button>
          </div>
          <label className="rm-find">
            <Search size={17} />
            <input
              id="rm-search"
              type="search"
              enterKeyHint="search"
              value={searchText}
              maxLength={500}
              autoComplete="off"
              aria-label={placeholder}
              placeholder={
                atlas && touchPointer.matches ? tr('搜索引理或路线', 'Find lemma or route') : placeholder
              }
              onKeyDown={(e) => {
                if (!atlas || e.nativeEvent.isComposing) return
                const match = element.current.querySelector('.atlas-matches button[data-lemma-id]')
                if (e.key === 'Enter' && match) {
                  e.preventDefault()
                  match.click()
                  if (touchPointer.matches) e.currentTarget.blur()
                }
                if (e.key === 'ArrowDown' && match) {
                  e.preventDefault()
                  match.focus()
                }
              }}
              onChange={(e) => {
                if (atlas) return setAtlasQuery(e.target.value)
                setQuery(e.target.value)
                setChain(false)
                if (view === 'intro') setMode('guide')
                setPath([])
              }}
            />
            {!searchText && <kbd aria-hidden="true">/</kbd>}
          </label>
          {!atlas && !classic && filters}
          {!reduced && (
            <button
              type="button"
              className="rm-motion"
              title={paused ? tr('开启动效', 'Play animation') : tr('暂停动效', 'Pause animation')}
              aria-label={paused ? tr('开启动效', 'Play animation') : tr('暂停动效', 'Pause animation')}
              onClick={() => setPaused(!paused)}
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
        </div>
        {atlas ? (
          <MapVisual motion={motion}>
            <LemmaAtlas
              openGuide={openGuide}
              overviewQuery={overviewQuery}
              programs={programs}
              openGap={openGap}
              motion={motion}
              visible={onScreen}
              query={atlasQuery}
              setQuery={setAtlasQuery}
              full={full}
              setFull={toggleFull}
            />
          </MapVisual>
        ) : (
          <>
            <LemmaMatches text={query.trim()} showMatches={showMatches} />
            {!model.tracks.length ? (
              <p className="rm-empty" role="status">
                {tr('暂无已发布的研究路线。', 'No routes published yet.')}
              </p>
            ) : (
              !visible.length && (
                <div className="rm-empty" role="status">
                  <p>{tr('没有符合条件的路线。', 'No routes match these filters.')}</p>
                  <button type="button" onClick={reset}>
                    {tr('显示全部路线', 'Show all routes')}
                  </button>
                </div>
              )
            )}
            <MapVisual motion={motion} key={view}>
              {classic ? (
                <Suspense fallback={<Loading />}>
                  <ClassicMap
                    filters={filters}
                    model={model}
                    visible={visible}
                    programs={programs}
                    program={program}
                    select={(field) => {
                      select(field)
                      focusRoute(null)
                    }}
                    title={profile.title}
                    total={overview.counts.published}
                    selected={path.at(-1)?.id}
                    choose={focusRoute}
                    chain={chain}
                    setChain={setChain}
                    enter={(id) => map.current.enterTrack(id)}
                  />
                </Suspense>
              ) : view === 'intro' ? (
                <MapDirections
                  areas={areas}
                  model={model}
                  overview={overview}
                  choose={(field) => browse('all', field)}
                  browse={browse}
                />
              ) : (
                current && (
                  <div className="rm-map-split rm-guide">
                    <div className="rm-sky">
                      {view === 'network' ? (
                        <NetworkGraph
                          model={model}
                          visible={visible}
                          selected={path.length ? current.id : null}
                          choose={focusRoute}
                          inspect={inspect}
                          chain={chain}
                          setChain={setChain}
                          motion={motion}
                        />
                      ) : (
                        <Guide
                          container={element}
                          model={model}
                          current={current}
                          area={programs.get(program)}
                          follow={follow}
                          home={hasIntro ? () => show('intro') : null}
                          back={path.length > 1 ? back : null}
                          motion={motion}
                        />
                      )}
                    </div>
                    <Directory
                      focused={view === 'guide' || path.length > 0}
                      visible={visible}
                      index={index}
                      choose={(id) => {
                        setPath([{ id }])
                        setChain(false)
                      }}
                    />
                  </div>
                )
              )}
            </MapVisual>
          </>
        )}
      </div>
      <div id="map-route-view" hidden />
    </div>
  )
}
