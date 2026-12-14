import { tr, repository } from '../js/config.mjs'
import { useTitle } from '../hooks'
import { Navigation } from '../components/Navigation'
import { useWebContent, WebSection } from '../components/WebContent'
import { Failure, Loading } from '../components/Common'

export default function Changes() {
  const title = tr('研究路线变更记录', 'Research change history')
  useTitle(title, title)
  const web = useWebContent('/research-changes')
  return (
    <>
      <Navigation />
      <main className="shell changes" id="main">
        <h1>{title}</h1>
        {web.isLoading ? (
          <Loading />
        ) : web.isError ? (
          <Failure query={web} />
        ) : !web.data ? (
          <a href={repository + '/commits/main/research/'}>GitHub ↗</a>
        ) : (
          <WebSection
            root={web.data}
            selector="main > ol, main > nav:has(a)"
            fallback={<p>{tr('尚无自动发布记录。', 'No automated releases yet.')}</p>}
          />
        )}
      </main>
    </>
  )
}
