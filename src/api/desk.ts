type Link = { id: string; title: string }
type Route = Link & { description: string; total: number; refutations?: string[]; feeds?: Link[] }
export type Desk = {
  slug: string
  title?: string
  routes?: Route[]
  formula?: string
  prompt?: string
  preview?: boolean
  features?: { rankings?: boolean; researchMap?: boolean; metric?: string }
}

function validRoute(route: Route) {
  if (!route?.id || typeof route.title !== 'string') return false
  if (route.refutations != null && !Array.isArray(route.refutations)) return false
  return route.feeds == null || (Array.isArray(route.feeds) && route.feeds.every((feed) => !!feed?.id))
}

export function readDesk(slug: string, data: Desk): Desk {
  const routes = data?.routes ?? []
  if (data?.slug !== slug || !Array.isArray(routes) || !routes.every(validRoute)) {
    throw new Error('Invalid desk metadata')
  }
  return data
}
