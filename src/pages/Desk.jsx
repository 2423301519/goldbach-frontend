import { useEffect, useMemo, useRef } from 'react'
import { formulaText } from '../js/frontend.mjs'
import { lang, topic, tr } from '../js/config.mjs'
import { renderMathIn } from '../js/latex.mjs'
import { initClickTracker, initDesktopChrome, initPromptControls, initStageDialogs } from '../js/chrome.mjs'
import { useFrontend, useInitialAnchor, useOverview, useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { Overview, Status } from '../components/Overview'
import { CommunityBand, CreditsLine } from '../components/WebContent'
import { Loading, Failure } from '../components/Common'
import { Community, Records } from '../components/Records'
import { Rankings } from '../components/Rankings'
import { Donations } from '../components/Donations'
import { Research } from '../components/Research'
import { Announcement } from '../content/News'
import { Credits, ShareDialog } from '../content/Notices'
import { Contribute } from '../content/Participation'
import { Story } from '../content/Story'

function deskProfile(desk) {
  const programs = new Map()
  const panels = new Map()
  for (const route of desk?.routes ?? []) {
    programs.set(route.id, route.title)
    panels.set(route.id, {
      description: route.description,
      total: route.total + tr(' 题', ' tasks'),
      meta: route.refutations?.join(' · '),
      feeds: route.feeds.map((item) => ({ href: '#track-' + item.id, label: item.title })),
    })
  }
  return {
    ...desk,
    formula: formulaText(desk?.formula),
    programs,
    panels,
    prompt: import.meta.env.VITE_PUBLIC_SITE ? undefined : desk?.prompt || undefined,
  }
}

function TwinPreview({ profile, site }) {
  return (
    <>
      <Navigation title={profile.title} formula={profile.formula} />
      <main className="shell problem-directory" id="main">
        <span className="problem-formula">{profile.formula}</span>
        <h1>{profile.title}</h1>
        <p>
          {profile.question} {profile.examples}
        </p>
        <section>
          <h2>{profile.history}</h2>
          <p>
            {profile.chen}{' '}
            <a href="https://doi.org/10.1142/9789812776600_0021">{tr('陈景润原论文', 'Chen’s paper')}</a>
          </p>
          <p>
            {profile.zhang}{' '}
            <a href="https://doi.org/10.4007/annals.2014.179.3.7">{tr('张益唐原论文', 'Zhang’s paper')}</a>
          </p>
        </section>
        <section>
          <h2>{profile.status}</h2>
          <p>{profile.route}</p>
          <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/2388">{profile.proposal}</a>
        </section>
      </main>
      <CommunityBand site={site} />
    </>
  )
}

function Board({ site, profile, query }) {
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
    }
    import('../js/share-card.js')
  }, [])
  useInitialAnchor(Boolean(data || isError))
  return (
    <>
      <Navigation desk title={profile.title} formula={profile.formula} />
      <Status data={data} site={site} prompt={profile.prompt} />
      <main id="main" className="shell">
        <Overview query={query} site={site} profile={profile} />
        <Rankings prompt={profile.prompt} data={data?.desk} failed={isError} snapshot={query.dataUpdatedAt} />
        {site?.donations && <Donations labels={site.donations} />}
        <Research profile={profile} overview={data} map={graph}>
          <Community desk={data?.desk} failed={isError} />
          <Records latest={data?.results[0]} />
        </Research>
        {!topic && <Story />}
        <Contribute />
        <CommunityBand site={site} inline />
      </main>
      {!topic && <Announcement />}
      <Credits
        credit={<CreditsLine credits={site?.credits} footer />}
        filing={
          site?.filing && (
            <div className="footer-filing">
              <a href="https://beian.miit.gov.cn/">{site.filing}</a>
            </div>
          )
        }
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
      <ShareDialog />
    </>
  )
}

export default function Desk() {
  const site = useFrontend('site')
  const desk = useFrontend('desks/' + (topic || 'goldbach'))
  const profile = useMemo(() => deskProfile(desk.data), [desk.data])
  const query = useOverview(!topic || (desk.isSuccess && !profile.preview))
  if (topic && desk.isPending)
    return (
      <main className="shell page-state">
        <Loading />
      </main>
    )
  if (topic && desk.isError)
    return (
      <>
        <Navigation />
        <main id="main" className="shell page-state">
          <Failure
            query={desk}
            text={
              desk.error.status === 404 ? tr('未找到公开研究台。', 'Research desk not found.') : undefined
            }
          />
          <a href={'/problems/?lang=' + lang}>{tr('返回猜想目录', 'Research problems')}</a>
        </main>
      </>
    )
  if (profile.preview) return <TwinPreview profile={profile} site={site.data} />
  return <Board site={site.data} profile={profile} query={query} />
}
