import { useEffect, useMemo, useRef } from 'react'
import { deskProfile } from '../features/desks/profile'
import { ModuleBoundary } from '../components/ModuleBoundary'
import { lang, strings, topic, tr } from '../js/config.mjs'
import { renderMathIn } from '../js/latex.mjs'
import { initClickTracker, initDesktopChrome, initPromptControls, initStageDialogs } from '../js/chrome.mjs'
import { useFrontend, useInitialAnchor, useOverview, useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { Overview, Status } from '../components/Overview'
import { CommunityBand, CreditsLine } from '../components/WebContent'
import { Loading, Failure } from '../components/Common'
import { Community, Records } from '../components/Records'
import { Rankings, SiteRankings } from '../components/Rankings'
import { Donations } from '../components/Donations'
import { Research } from '../components/Research'
import { Announcement } from '../content/News'
import { Credits, ShareDialog } from '../content/Notices'
import { Contribute } from '../content/Participation'
import { Story } from '../content/Story'
import { TwinPreview } from '../features/desks/TwinPreview'

const homeTitle = tr('数千Agent合作攀登证明强哥德巴赫猜想', 'Goldbach’s Conjecture')
const homeQuestion = tr(
  '每个不小于 4 的偶数，都是两个素数之和吗？',
  'Is every even integer of at least 4 a sum of two primes?',
)

function Board({ site, profile, query, desk }) {
  const graph = useRef(null)
  const { data, isError } = query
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
      <ModuleBoundary version={data} retry={query.refetch}>
        <Status data={data} site={site} prompt={profile.prompt} />
      </ModuleBoundary>
      <main id="main" className="shell">
        {desk.data && desk.isError && (
          <Failure
            query={desk}
            text={tr(
              '研究台资料更新失败，当前显示上次加载的内容。',
              'Showing the previous desk information because the refresh failed.',
            )}
          />
        )}
        <ModuleBoundary version={data} retry={query.refetch}>
          <Overview query={query} site={site} profile={profile} />
        </ModuleBoundary>
        {!topic && <Story />}
        {profile.features.rankings && (
          <ModuleBoundary
            id="rankings"
            version={data?.desk?.rankings}
            retry={query.refetch}
            label={strings.rankingsUnavailable}
          >
            <Rankings prompt={profile.prompt} data={data?.desk} failed={isError} query={query} />
          </ModuleBoundary>
        )}
        {profile.features.rankings && (
          <ModuleBoundary id="site-rankings" version={data} label={strings.rankingsUnavailable}>
            <SiteRankings />
          </ModuleBoundary>
        )}
        {site?.donations && (
          <ModuleBoundary id="donations" version={site.donations}>
            <Donations labels={site.donations} />
          </ModuleBoundary>
        )}
        <Research profile={profile} query={query} map={graph}>
          <ModuleBoundary id="community" version={data?.desk} retry={query.refetch}>
            <Community desk={data?.desk} failed={isError} />
          </ModuleBoundary>
          <ModuleBoundary id="records" version={data?.results}>
            <Records latest={data?.results[0]} />
          </ModuleBoundary>
        </Research>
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
  const unavailable = topic && desk.isError && (!desk.data || desk.error.status === 404)
  const query = useOverview(!topic || (Boolean(desk.data) && !unavailable && !profile.preview))
  const issue =
    unavailable &&
    (desk.error.status === 404
      ? tr('未找到公开研究台。', 'Research desk not found.')
      : tr('研究台暂时无法加载。', 'Research desk unavailable.'))
  useTitle(
    topic ? issue || profile.title : homeTitle,
    topic ? issue || profile.question : profile.question || homeQuestion,
  )
  if (topic && desk.isPending)
    return (
      <main className="shell page-state">
        <Loading />
      </main>
    )
  if (unavailable)
    return (
      <>
        <Navigation />
        <main id="main" className="shell page-state" aria-live="polite">
          <h1>{issue}</h1>
          <div className="contribute-actions">
            <a className="button button-primary" href={'/problems/?lang=' + lang}>
              {tr('返回猜想目录', 'Research problems')}
            </a>
            <button
              className="button"
              type="button"
              onClick={() => desk.refetch()}
              disabled={desk.isFetching}
            >
              {tr('重试', 'Retry')}
            </button>
          </div>
        </main>
      </>
    )
  if (profile.preview) return <TwinPreview profile={profile} site={site.data} />
  return <Board site={site.data} profile={profile} query={query} desk={desk} />
}
