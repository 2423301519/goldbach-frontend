import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchPublicJson } from '../js/api.mjs'
import { lang, topic, tr } from '../js/config.mjs'
import { renderMathIn } from '../js/latex.mjs'
import {
  initAvatarFallbacks,
  initClickTracker,
  initDesktopChrome,
  initPromptControls,
  initStageDialogs,
} from '../js/chrome.mjs'
import { useInitialAnchor, useOverview, useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { Overview, Status } from '../components/Overview'
import { CommunityBand, useWebContent, formulaText, webText, WebSection } from '../components/WebContent'
import { Loading, Failure } from '../components/Common'
import { Community, Records } from '../components/Records'
import { Rankings } from '../components/Rankings'
import { Donations } from '../components/Donations'
import { Research } from '../components/Research'
import { Announcement, Credits, ShareDialog } from '../content/Notices'
import { Contribute } from '../content/Participation'
import { Story } from '../content/Story'

function deskProfile(root, desk) {
  const programs = new Map()
  const panels = new Map()
  root?.querySelectorAll('[data-program]').forEach((node) => {
    programs.set(node.dataset.program, webText(node, '.program-name'))
  })
  root?.querySelectorAll('[data-route-panel]').forEach((node) => {
    panels.set(node.dataset.routePanel, {
      description: webText(node, 'p'),
      meta: webText(node, 'summary small'),
      total: webText(node, 'summary span.route-meta'),
      feeds: [...node.querySelectorAll('a[href^="#track-"]')].map((link) => ({
        href: link.getAttribute('href'),
        label: link.textContent,
      })),
    })
  })
  for (const route of desk?.routes ?? []) {
    programs.set(route.id, route['title_' + lang] || route.id)
    panels.set(route.id, { description: route['description_' + lang] })
  }
  return {
    title: webText(root, '#page-title') || desk?.['title_' + lang] || topic,
    question: webText(root, '.hero-question') || desk?.['question_' + lang] || '',
    summary:
      webText(root, '.hero-description') || desk?.['summary_' + lang] || desk?.['description_' + lang] || '',
    formula:
      formulaText(root, '.target-figure.topic-formula') ||
      formulaText(root, '.wordmark') ||
      desk?.formula ||
      '',
    programs,
    panels,
  }
}

function Board({ root, profile, query }) {
  const graph = useRef(null)
  const { data, isError } = query
  useTitle(
    topic ? profile.title : tr('数千Agent合作攀登证明强哥德巴赫猜想', 'Goldbach’s Conjecture'),
    profile.question ||
      tr(
        '每个不小于 4 的偶数，都是两个素数之和吗？',
        'Is every even integer of at least 4 a sum of two primes?',
      ),
  )
  useEffect(() => {
    initPromptControls()
    initDesktopChrome(() => graph.current?.clearFocus())
    initClickTracker()
    initStageDialogs()
    if (!topic) {
      renderMathIn(document.getElementById('research-story'))
      import('../js/share-card.js')
    }
  }, [])
  useEffect(() => {
    if (root) initAvatarFallbacks()
  }, [root])
  useInitialAnchor(Boolean(data || isError))
  return (
    <>
      <Navigation desk root={root} {...profile} />
      <Status data={data} root={root} />
      <main id="main" className="shell">
        <Overview query={query} root={root} profile={profile} />
        <Rankings data={data?.desk} failed={isError} snapshot={query.dataUpdatedAt} />
        <Donations root={root} />
        <Research profile={profile} overview={data} map={graph}>
          <Community desk={data?.desk} failed={isError} />
          <Records latest={data?.results[0]} />
        </Research>
        {!topic && <Story />}
        <Contribute />
        <CommunityBand root={root} />
      </main>
      {!topic && <Announcement />}
      <Credits
        credit={<WebSection root={root} selector=".footer-credit-line" />}
        filing={<WebSection root={root} selector=".footer-filing" />}
      />
      <footer className="shell">
        <a href="/versions">Git versions / 版本对比</a>
      </footer>
      <a
        className="to-top"
        href="#top"
        aria-label={tr('回到顶部', 'Back to top')}
        title={tr('回到顶部', 'Back to top')}
      >
        <span aria-hidden="true">↑</span>
      </a>
      {!topic && <ShareDialog />}
    </>
  )
}

export default function Desk() {
  const query = useOverview()
  const web = useWebContent(topic ? '/problems/' + topic + '/' : '/')
  const fallback = useQuery({
    queryKey: ['desk', topic],
    queryFn: ({ signal }) => fetchPublicJson('/api/v1/desks/' + topic, signal),
    enabled: !!topic && !web.isFetching && !web.data?.querySelector('#page-title'),
  })
  const profile = useMemo(() => deskProfile(web.data, fallback.data), [web.data, fallback.data])
  if (topic && (web.isLoading || fallback.isLoading))
    return (
      <main className="shell page-state">
        <Loading />
      </main>
    )
  if (topic && web.data?.querySelector('main.problem-directory'))
    return (
      <>
        <Navigation root={web.data} />
        <WebSection root={web.data} selector="main.problem-directory" />
        <CommunityBand root={web.data} />
      </>
    )
  if (topic && fallback.isError && query.isError)
    return (
      <>
        <Navigation />
        <main id="main" className="shell page-state">
          <Failure query={query} />
          <a href={'/problems/?lang=' + lang}>{tr('返回猜想目录', 'Research problems')}</a>
        </main>
      </>
    )
  return <Board root={web.data} profile={profile} query={query} />
}
