import { lang, repository, tr } from '../js/config.mjs'
import { deskPath } from '../js/routes.mjs'
import { formulaText } from '../js/frontend.mjs'
import { useFrontend, useTitle } from '../hooks'
import { CommunityBand } from '../components/WebContent'
import { Navigation } from '../components/Navigation'
import { Failure, Formula, Loading } from '../components/Common'
import { getDeskTitle } from '../features/desks/profile'
import { DeskTitle } from '../features/desks/DeskTitle'

export default function Directory() {
  const site = useFrontend('site')
  const problems = useFrontend('problems')
  const heading = tr('更多猜想', 'Research problems')
  const platform = tr('数学猜想协作平台', 'Open Conjecture Platform')
  useTitle(tr('研究问题 · 开放猜想平台', 'Research problems · Open Conjecture Platform'), platform)
  return (
    <>
      <Navigation />
      <main id="main" className="shell problem-directory">
        <div className="platform-credit">
          <img src="/goldbach-icon.svg" width="38" height="38" alt="" />
          <strong>{platform}</strong>
        </div>
        <h1>{heading}</h1>
        <p>
          {tr(
            '数学家可以担任研究管理员，制定路线、拆分引理和审阅命题。选一道感兴趣的猜想，把参与提示词交给自己的 Agent，就可以从一条引理开始。',
            'Mathematicians can lead a research desk, plan its roadmap and review statements. Choose a problem and give its joining prompt to your agent to start with one lemma.',
          )}
        </p>
        <a href={repository}>GitHub ↗</a>
        {problems.isLoading && <Loading />}
        {problems.isError && <Failure query={problems} />}
        <div className="problem-list">
          {problems.data?.items.map((card) => {
            const hash = card.preview ? '' : card.slug === 'goldbach' ? '#lemmas' : '#roadmap'
            return (
              <a className="problem-card" key={card.slug} href={deskPath(card.slug) + '?lang=' + lang + hash}>
                <Formula className="problem-formula" whole inline={false}>
                  {formulaText(card.formula)}
                </Formula>
                <h2>
                  <DeskTitle title={getDeskTitle(card)} />
                </h2>
                <Formula as="p">{card.question}</Formula>
              </a>
            )
          })}
        </div>
      </main>
      <CommunityBand site={site.data} />
    </>
  )
}
