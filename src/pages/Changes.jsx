import { lang, tr } from '../js/config.mjs'
import { useFrontend, useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { safeLink } from '../js/frontend.mjs'
import { Failure, Loading } from '../components/Common'

export default function Changes() {
  const title = tr('研究路线变更记录', 'Research change history')
  useTitle(title, title)
  const end = new URLSearchParams(location.search).get('end')
  const history = useFrontend('research-changes', end === null ? {} : { end })
  const data = history.data
  const href = (end) => '?' + new URLSearchParams({ lang, end })
  return (
    <>
      <Navigation />
      <main className="shell changes" id="main">
        <h1>{title}</h1>
        {history.isLoading ? (
          <Loading />
        ) : history.isError ? (
          <Failure query={history} />
        ) : (
          <>
            {data.items.length ? (
              <ol>
                {data.items.map((item, i) => (
                  <li key={i}>
                    <time>{item.at}</time> · <a href={safeLink(item.url)}>{item.title}</a>
                    {item.run_url && (
                      <>
                        {' '}
                        · {item.actor} · <a href={safeLink(item.run_url)}>CI</a>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p>{tr('尚无自动发布记录。', 'No automated releases yet.')}</p>
            )}
            <nav>
              {data.previous_end != null && <a href={href(data.previous_end)}>{tr('上一页', 'Previous')}</a>}
              {data.next_end != null && <a href={href(data.next_end)}>{tr('下一页', 'Next')}</a>}
            </nav>
          </>
        )}
      </main>
    </>
  )
}
