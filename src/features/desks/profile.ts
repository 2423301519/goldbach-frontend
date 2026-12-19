import { tr } from '../../js/config.mjs'
import { formulaText } from '../../js/frontend.mjs'

import type { Desk } from '../../api/desk'

export const mainPrograms = new Map([
  ['foundation', tr('素数权重', 'Prime weights')],
  ['grh', tr('黎曼猜想与素数分布', 'GRH & prime distribution')],
  ['correlation', tr('二元加法相关', 'Binary correlations')],
  ['exceptions', tr('例外集合', 'Exceptional sets')],
])

// Existing API responses don't need to opt into capabilities they already have.
const metrics = new Map([['quadratic-primes', 'exponent']])

export function getDeskTitle({ title, slug }: Pick<Desk, 'title' | 'slug'>) {
  return (typeof title === 'string' && title.trim()) || slug
}

export function deskProfile(desk?: Desk) {
  const programs = new Map<string, string>()
  const panels = new Map<
    string,
    { description: string; total: string; meta?: string; feeds: { href: string; label: string }[] }
  >()
  for (const route of desk?.routes ?? []) {
    programs.set(route.id, route.title)
    panels.set(route.id, {
      description: route.description,
      total: route.total + tr(' 题', route.total === 1 ? ' task' : ' tasks'),
      meta: route.refutations?.join(' · '),
      feeds: (route.feeds ?? []).map((item) => ({ href: '#track-' + item.id, label: item.title })),
    })
  }
  return {
    ...desk,
    title: desk && getDeskTitle(desk),
    formula: formulaText(desk?.formula),
    programs,
    panels,
    features: {
      rankings: desk?.features?.rankings !== false,
      researchMap: desk?.features?.researchMap !== false,
      metric: desk?.features?.metric ?? metrics.get(desk?.slug ?? ''),
    },
    prompt: import.meta.env.VITE_PUBLIC_SITE ? undefined : desk?.prompt || undefined,
  }
}
