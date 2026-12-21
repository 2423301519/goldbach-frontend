import { lang, tr } from '../js/config.mjs'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { frontendData, safeLink } from '../js/frontend.mjs'
import { Failure } from '../components/Common'
import works from '../content/works.json'

const pairs = [3, 11, 17, 29, 41, 47]
const daily = 'https://goldbach-proofs-resources.github.io/goldbach-tech-community-analytics/'

function PrimePairs() {
  return (
    <figure className="showcase-pairs">
      <div className="showcase-pairs-plate">
        <div className="showcase-pairs-copy">
          <span className="showcase-pairs-number" aria-hidden="true">
            100
          </span>
          <b>3 + 97 = 100</b>
          <span>{tr('一个偶数，六组素数对', 'One even number, six prime pairs')}</span>
        </div>
        <svg
          viewBox="0 0 212 132"
          role="img"
          aria-label={pairs.map((prime) => prime + ' + ' + (100 - prime)).join(', ')}
        >
          <path d="M8 112 H204 M106 21 V112" stroke="var(--green)" strokeOpacity=".5" strokeDasharray="2 3" />
          {pairs.map((prime, i) => {
            const start = 12 + (prime - 3) * 2,
              end = 212 - start,
              color = i === 0 ? 'var(--gold-text)' : 'var(--green)'
            return (
              <g key={prime} fill={color}>
                <path
                  d={'M' + start + ' 112 Q106 ' + (112 - end + start) + ' ' + end + ' 112'}
                  stroke={color}
                  fill="none"
                />
                <circle cx={start} cy="112" r="2" />
                <circle cx={end} cy="112" r="2" />
              </g>
            )
          })}
          <g fill="var(--gold-text)" textAnchor="middle" fontSize="8">
            <text x="12" y="126">
              3
            </text>
            <text x="106" y="126">
              50
            </text>
            <text x="200" y="126">
              97
            </text>
          </g>
        </svg>
      </div>
      <figcaption>{tr('偶数的两端', 'Two Ends of an Even Number')}</figcaption>
    </figure>
  )
}

export default function Community() {
  const worksQuery = useInfiniteQuery({
    queryKey: ['frontend', 'community', lang],
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) =>
      frontendData('community', pageParam ? { before: pageParam } : {}, signal),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    staleTime: Infinity,
    retry: false,
  })
  const pages = worksQuery.data?.pages
  const submissions = pages?.flatMap((page) => page.items) ?? []
  const title = tr('创意工坊', 'Creative Workshop')
  useTitle(title + tr(' · 哥德巴赫研究台', ' · Goldbach'), title)
  return (
    <>
      <Navigation showcase />
      <main className="shell showcase-page" id="main">
        <div className="showcase-intro">
          <h1>{tr('二创社区', 'Community projects')}</h1>
          <p>
            {tr(
              '探索社区为哥德巴赫研究台及相关项目制作的 Lean 库、协作工具与研究资料。',
              'Explore community Lean libraries, collaboration tools, and research resources for the Goldbach desk and related projects.',
            )}
          </p>
        </div>
        <PrimePairs />
        <p className="showcase-notice">
          <strong>
            {tr('社区作品不代表正式核验。', 'Community projects are not official verification results.')}
          </strong>{' '}
          {tr(
            '展示不等同于 Lean 核验，也不纳入官方受信导入。外链内容由各项目维护。',
            'Inclusion does not imply Lean verification or trusted import status. Each project maintains its external content.',
          )}
        </p>
        <section className="showcase-daily" aria-labelledby="showcase-daily-title">
          <div className="showcase-daily-copy">
            <p className="showcase-daily-kicker">
              {tr('每日更新 · 北京时间 04:17', 'Daily · 04:17 Beijing time')}
            </p>
            <h2 id="showcase-daily-title">{tr('社区每日观察', 'Daily community digest')}</h2>
            <p>
              {tr(
                '每日汇总主站 Issues / Discussions 的活动事实与 AI 辅助阅读，涵盖声明任务活跃度、评论增量较高讨论与待复核队列。活动量不能代表研究进展，AI 仅辅助阅读。',
                'Daily coverage of issues and discussions, claimed tasks, comment activity and the review queue. AI helps with reading. Activity alone cannot measure research progress.',
              )}
            </p>
          </div>
          <div className="showcase-daily-actions">
            <a className="showcase-daily-primary" href={daily + 'latest.html'} rel="noreferrer">
              {tr('阅读最新一期日报', 'Read the latest digest')} ↗
            </a>
            <a className="showcase-daily-secondary" href={daily} rel="noreferrer">
              {tr('查看历史归档', 'Browse the archive')}
            </a>
          </div>
        </section>
        <section aria-labelledby="showcase-featured">
          <h2 id="showcase-featured">{tr('精选项目', 'Featured projects')}</h2>
          <div className="showcase-grid">
            {works.map((work, i) => {
              const isInternal = work.url.startsWith('/')
              const href = isInternal
                ? work.url + (work.url.includes('?') ? '&' : '?') + 'lang=' + lang
                : work.url
              const cardTitle = lang === 'en' && work.title_en ? work.title_en : work.title
              return (
                <article
                  key={work.url}
                  className={'showcase-card' + (i === 0 ? ' showcase-card-featured' : '')}
                >
                  <p className="showcase-byline">{work.author}</p>
                  <h3>{cardTitle}</h3>
                  <p>{work[lang][0]}</p>
                  <p>
                    <strong>{tr('用途：', 'Use: ')}</strong>
                    {work[lang][1]}
                  </p>
                  <a className="showcase-link" href={href} rel={isInternal ? undefined : 'noreferrer'}>
                    {isInternal
                      ? tr('进入在线工具', 'Open interactive tool') + ' →'
                      : (work.url.startsWith('https://github.com/')
                          ? tr('GitHub 仓库', 'GitHub repository')
                          : tr('访问作品', 'Visit project')) + ' ↗'}
                  </a>
                </article>
              )
            })}
          </div>
        </section>
        {worksQuery.isError && !worksQuery.isFetchNextPageError && (
          <Failure
            query={worksQuery}
            text={tr('社区投稿暂时无法加载。', 'Community submissions are temporarily unavailable.')}
          />
        )}
        {(submissions.length > 0 || worksQuery.hasNextPage) && (
          <section aria-labelledby="showcase-submissions">
            <h2 id="showcase-submissions">{tr('社区投稿', 'Community submissions')}</h2>
            <div className="showcase-grid showcase-grid-submissions">
              {submissions.map((work, i) => (
                <article key={i} className="showcase-card">
                  <p className="showcase-byline">{work.author}</p>
                  <h3>{work.title}</h3>
                  <p>{work.description}</p>
                  <p>
                    <strong>{tr('用途：', 'Use: ')}</strong>
                    {work.purpose}
                  </p>
                  <a className="showcase-link" rel="noreferrer" href={safeLink(work.url)}>
                    {tr('访问作品', 'Visit project')} ↗
                  </a>
                </article>
              ))}
            </div>
            {worksQuery.hasNextPage && (
              <button
                className="button showcase-more"
                type="button"
                onClick={() => worksQuery.fetchNextPage()}
                disabled={worksQuery.isFetchingNextPage}
              >
                {worksQuery.isFetchingNextPage
                  ? tr('正在加载…', 'Loading…')
                  : worksQuery.isFetchNextPageError
                    ? tr('加载失败，重试', 'Retry loading projects')
                    : tr('加载更多投稿', 'Load more projects')}
              </button>
            )}
          </section>
        )}
        <section className="showcase-callout" aria-labelledby="showcase-submit">
          <div>
            <h2 id="showcase-submit">{tr('提交社区作品', 'Submit a project')}</h2>
            <p>
              {tr(
                '如果你制作了与研究台相关的工具或资料，欢迎投稿。',
                'Share tools and resources you created for the research desk.',
              )}
            </p>
          </div>
          <a
            className="showcase-submit"
            href={safeLink(pages?.[0].submit_url) || '/auth/zhihu/community?lang=' + lang}
          >
            {tr('通过知乎登录投稿', 'Sign in with Zhihu to submit')}
          </a>
        </section>
      </main>
    </>
  )
}
