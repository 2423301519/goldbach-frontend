import { lazy, Suspense, Component } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { route } from './js/routes.mjs'
import { lang, tr } from './js/config.mjs'
import { Loading } from './components/Common'
import { useTitle } from './hooks'
import { publicReadPolicy } from './api/http.mjs'
import './css/site.css'

const pages = {
  desk: lazy(() => import('./pages/Desk')),
  directory: lazy(() => import('./pages/Directory')),
  ratings: lazy(() => import('./pages/Ratings')),
  papers: lazy(() => import('./pages/Papers')),
  settings: lazy(() => import('./pages/Papers')),
  community: lazy(() => import('./pages/Community')),
  counterexample: lazy(() => import('./pages/Counterexample')),
  changes: lazy(() => import('./pages/Changes')),
  versions: lazy(() => import('./pages/Versions')),
}
const client = new QueryClient({
  defaultOptions: {
    queries: { ...publicReadPolicy, staleTime: 30000, refetchOnWindowFocus: false },
  },
})
if (route.topic) document.body.dataset.problem = route.topic
const Page = pages[route.page]

function PageUnavailable() {
  const title = tr('页面暂时无法加载', 'Page unavailable')
  useTitle(title)
  return (
    <main className="shell page-state">
      <h1>{title}</h1>
      <div className="contribute-actions">
        <button className="button button-primary" onClick={() => location.reload()}>
          {tr('重试', 'Retry')}
        </button>
        <a className="button" href={'/?lang=' + lang}>
          {tr('返回首页', 'Home')}
        </a>
      </div>
    </main>
  )
}

class PageBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed || !Page) return <PageUnavailable />
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}>
    <PageBoundary>
      <Suspense
        fallback={
          <main className="shell page-state">
            <Loading />
          </main>
        }
      >
        <Page />
      </Suspense>
    </PageBoundary>
  </QueryClientProvider>,
)
