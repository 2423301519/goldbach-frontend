import { lazy, Suspense, Component } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { route } from './js/routes.mjs'
import { lang, tr } from './js/config.mjs'
import { Loading } from './components/Common'
import './css/site.css'

const pages = {
  desk: lazy(() => import('./pages/Desk')),
  directory: lazy(() => import('./pages/Directory')),
  ratings: lazy(() => import('./pages/Ratings')),
  papers: lazy(() => import('./pages/Papers')),
  settings: lazy(() => import('./pages/Papers')),
  community: lazy(() => import('./pages/Community')),
  changes: lazy(() => import('./pages/Changes')),
  versions: lazy(() => import('./pages/Versions')),
}
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30000, refetchOnWindowFocus: false },
  },
})
if (route.topic) document.body.dataset.problem = route.topic
const Page = pages[route.page]

class PageBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed || !Page)
      return (
        <main className="shell page-state">
          <h1>{tr('页面暂时无法加载', 'Page unavailable')}</h1>
          <button className="button" onClick={() => location.reload()}>
            {tr('重试', 'Retry')}
          </button>
          <a href={'/?lang=' + lang}>{tr('返回首页', 'Home')}</a>
        </main>
      )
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
