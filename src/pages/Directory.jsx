import { useQuery } from '@tanstack/react-query'
import { lang, repository, tr } from '../js/config.mjs'
import { fetchPublicJson } from '../js/api.mjs'
import { deskPath } from '../js/routes.mjs'
import { useTitle } from '../hooks'
import { CommunityBand, useWebContent, formulaText, webText } from '../components/WebContent'
import { Navigation } from '../components/Navigation'
import { Failure, Formula, Loading } from '../components/Common'

function problems(root, desks) {
  const cards = [...(root?.querySelectorAll('a.problem-card') || [])]
    .map((card) => ({
      title: webText(card, 'h2'),
      formula: formulaText(card, '.problem-formula'),
      question: webText(card, 'p'),
      href: new URL(card.getAttribute('href'), location.href),
    }))
    .filter((card) => card.href.origin === location.origin)
  if (cards.length) return cards
  return (desks || [])
    .filter((d) => !d.visibility || d.visibility === 'public')
    .map((d) => ({
      title: d['title_' + lang] || d.slug,
      formula: d.formula || (d.slug === 'goldbach' ? '2n = p + q' : ''),
      question: d['question_' + lang] || d['description_' + lang],
      href: deskPath(d.slug) + '?lang=' + lang + (d.slug === 'goldbach' ? '#lemmas' : '#roadmap'),
    }))
}

export default function Directory() {
  const web = useWebContent('/problems/')
  const { data: root } = web
  const fallback = useQuery({
    queryKey: ['desks'],
    enabled: !web.isFetching && !root?.querySelector('.problem-card'),
    queryFn: ({ signal }) => fetchPublicJson('/api/v1/desks', signal),
  })
  const heading = tr('更多猜想', 'Research problems')
  const platform = tr('数学猜想协作平台', 'Open Conjecture Platform')
  useTitle(heading + ' · ' + platform, platform)
  return (
    <>
      <Navigation root={root} />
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
        {(web.isLoading || fallback.isLoading) && <Loading />}
        {fallback.isError && <Failure query={fallback} />}
        <div className="problem-list">
          {problems(root, fallback.data?.desks).map((card) => (
            <a className="problem-card" key={String(card.href)} href={String(card.href)}>
              <Formula className="problem-formula" whole inline={false}>
                {card.formula}
              </Formula>
              <h2>{card.title}</h2>
              <Formula as="p">{card.question}</Formula>
            </a>
          ))}
        </div>
      </main>
      <CommunityBand root={root} />
    </>
  )
}
