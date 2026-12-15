// Transitional adapter for pre-API releases only. Nothing from these inert
// templates is mounted. Extract individual values into the same public schema.
import { lang, topic, tr } from './config.mjs'
import { route, deskPath } from './routes.mjs'
import { fetchPublicJson } from '../api/http.mjs'

function parse(source) {
  const template = document.createElement('template')
  template.innerHTML = source
  return template.content
}
const text = (root, selector) => root?.querySelector(selector)?.textContent.trim() || ''
const link = (root, selector, attribute = 'href') => root?.querySelector(selector)?.getAttribute(attribute)
const list = (root, selector) => Array.from(root?.querySelectorAll(selector) || [])
function formula(root, selector) {
  if (root.querySelector(selector + ' math msup') && text(root, selector).includes('rad'))
    return 'c < K_ε rad(abc)^(1+ε)'
  return text(root, selector)
}

let page
async function legacyPage() {
  const path =
    { community: '/community/', directory: '/problems/', changes: '/research-changes' }[route.page] ||
    deskPath(topic)
  const query = new URLSearchParams({ lang })
  const end = new URLSearchParams(location.search).get('end')
  if (path === '/research-changes' && end !== null) query.set('end', end)
  if (!page)
    page = fetch('/_web' + path + '?' + query, { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      .then(async (response) => {
        if (!response.ok) throw new Error('Legacy page unavailable')
        return parse(await response.text())
      })
      .catch((error) => {
        page = null
        throw error
      })
  return page
}

function site(root) {
  const donations = root.querySelector('#donations')
  const tabs = list(donations, '[data-donations-tab]').map((tab) => [
    tab.dataset.donationsTab,
    tab.textContent,
  ])
  const groups = list(root, '.community-band .band-qr').map((group) => {
    const kind = group.querySelector('.core-qr')
      ? 'core'
      : group.querySelector('.wechat-mark')
        ? 'wechat'
        : 'qq'
    const label = text(group, '.community-title').replace('✦', '').trim()
    return {
      kind,
      label,
      short: label,
      title: label,
      name: text(group, 'p'),
      short_desc: text(group, 'p'),
      intro: text(group, 'small'),
      number: text(group, 'small'),
      validity: text(group, 'small'),
      caption: tr('扫码报名中心组', 'Scan to apply'),
      qr_url:
        link(group, '.community-qr img', 'src') ||
        { core: '/core-team-signup.svg', qq: '/discussion-qr.svg', wechat: '/discussion-wechat-qr.svg' }[
          kind
        ],
    }
  })
  return {
    groups,
    credits: {
      profile_url: link(root, '.colophon-person'),
      avatar_url: link(root, '.author-avatar img', 'src'),
      organization_url: link(root, '.colophon-org'),
      logo_url: link(root, '.coinitiator-logo', 'src'),
      project_url: link(root, '.hero-origin a'),
    },
    proofmesh_url: link(root, '.proofmesh-join a[href^="https://proofmesh.goldbach.tech/join"]'),
    filing: text(root, '.footer-filing'),
    walls: list(root, '.sponsor-wall').map((wall) => ({
      kind: wall.classList.contains('sponsor-wall-sponsor') ? 'sponsor' : 'participant',
      id: wall.id,
      heading: text(wall, 'h2'),
      link: text(wall, '.sponsor-heading a').replace('↗', '').trim(),
      url: link(wall, '.sponsor-heading a'),
      items: list(wall, 'figure').map((card, id) => ({
        id: link(card, 'a', 'data-partner-id')?.replace(/^sponsor_/, '') || id,
        name: text(card, 'figcaption'),
        website: link(card, 'a'),
        logo_url: link(card, 'img', 'src'),
      })),
    })),
    donations: donations && {
      tabs: Object.fromEntries(tabs),
      title: text(donations, 'h2'),
      sub: donations.querySelector('.donations-sub')?.firstChild?.textContent,
      source: text(donations, '.donations-sub a'),
      cta: text(donations, '.donations-cta span:not(.arrow)'),
      url: link(donations, '.donations-cta'),
      usage_title: text(donations, '.donations-usage h3'),
      usage: text(donations, '.donations-usage p'),
      sync: text(donations, '.donations-sync'),
      note: text(donations, '.donations-note'),
      hidden_amount: tr('金额未公开', 'amount private'),
    },
  }
}

function desk(root) {
  const note = root.querySelector('.method-note:not([aria-labelledby])')
  return {
    title: text(root, '#page-title') || topic,
    question: text(root, '.hero-question'),
    summary: text(root, '.hero-description'),
    formula: formula(root, '.topic-formula') || formula(root, '.wordmark'),
    background: text(note, 'p'),
    prompt: text(root, '#agent-prompt'),
    materials: list(note, 'a').map((item) => ({ url: item.getAttribute('href'), label: item.textContent })),
    baseline: { url: link(root, '#lpf-record > a'), exponent: '1.323' },
    routes: list(root, '[data-route-panel]').map((node) => ({
      id: node.dataset.routePanel,
      title: text(node, 'summary strong'),
      description: text(node, 'p'),
      total: parseInt(text(node, 'summary span.route-meta'), 10) || 0,
      refutations: [text(node, 'summary small')].filter(Boolean),
      feeds: list(node, 'a[href^="#track-"]').map((a) => ({
        id: a.getAttribute('href').slice(7),
        title: a.textContent,
      })),
    })),
  }
}

export async function legacyData(resource, params, signal) {
  if (resource === 'donations') {
    const { html, ...page } = await fetchPublicJson('/api/donations?' + params, signal)
    return {
      ...page,
      items: list(parse(html), 'li').map((row) => ({
        name: text(row, '.who strong'),
        initial: text(row, '.avatar'),
        anonymous: !!row.querySelector('.avatar.anon'),
        time: text(row, 'time'),
        subtitle: text(row, '.sub'),
        message: text(row, '.msg'),
        amount: row.querySelector('.amount.hidden') ? null : text(row, '.amount'),
      })),
    }
  }
  const root = await legacyPage()
  if (resource === 'site') return site(root)
  if (resource === 'account') return { label: text(root, '.account-link'), url: link(root, '.account-link') }
  if (resource.startsWith('desks/')) return desk(root)
  if (resource === 'problems')
    return {
      items: list(root, 'a.problem-card').map((node) => {
        const url = new URL(node.getAttribute('href'), location.href)
        return {
          title: text(node, 'h2'),
          question: text(node, 'p'),
          formula: formula(node, '.problem-formula'),
          slug: url.pathname.split('/')[2] || 'goldbach',
          preview: !url.hash,
        }
      }),
    }
  if (resource === 'community')
    return {
      items: list(root, '.showcase-grid-submissions article').map((node) => ({
        title: text(node, 'h3'),
        author: text(node, '.showcase-byline'),
        url: link(node, 'a'),
        description: text(node, 'h3 + p'),
        purpose: text(node, 'h3 + p + p').replace(/^(用途：|Use: )/, ''),
      })),
      submit_url: link(root, '.showcase-submit'),
    }
  const history = {
    items: list(root, 'main ol li').map((node) => ({
      at: text(node, 'time'),
      title: text(node, 'a'),
      url: link(node, 'a'),
      run_url: link(node, 'a:nth-of-type(2)'),
      actor: node.querySelector('a:nth-of-type(2)')?.previousSibling?.textContent.replaceAll('·', '').trim(),
    })),
  }
  for (const anchor of list(root, 'main nav a')) {
    const end = new URL(anchor.getAttribute('href'), location.href).searchParams.get('end')
    history[/上一页|Previous/.test(anchor.textContent) ? 'previous_end' : 'next_end'] = end
  }
  return history
}
