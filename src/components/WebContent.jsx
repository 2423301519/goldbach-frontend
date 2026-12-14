import { memo, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import DOMPurify from 'dompurify'
import { lang, tr } from '../js/config.mjs'
import { scheduleSponsorMarquee } from '../js/marquee.mjs'

// These fields currently have no equivalent JSON endpoint in goldbach-web.
// Parse in a template so scripts, styles and images from the document never run.
// Only individual sections selected by the calling component can reach the DOM.
export async function loadWebContent(path, signal) {
  const params = new URLSearchParams({ lang })
  const end = new URLSearchParams(location.search).get('end')
  if (path === '/research-changes' && end) params.set('end', end)
  const response = await fetch('/_web' + path + '?' + params, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  })
  if (!response.ok) throw new Error('Supplemental content unavailable')
  const template = document.createElement('template')
  template.innerHTML = await response.text()
  const root = template.content
  root.querySelectorAll('script, style, link, base, iframe, noscript').forEach((node) => node.remove())
  return root
}

export function useWebContent(path) {
  return useQuery({
    queryKey: ['web-content', path, lang],
    queryFn: ({ signal }) => loadWebContent(path, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    enabled: import.meta.env.VITE_WEB_FRAGMENTS !== 'false',
  })
}

export function webText(root, selector) {
  return root?.querySelector(selector)?.textContent.trim() || ''
}

export function formulaText(root, selector) {
  const node = root?.querySelector(selector)
  // The legacy abc desk uses native MathML. textContent would lose its exponent.
  if (node?.querySelector('math msup') && node.textContent.includes('rad')) {
    return String.raw`$c < K_{\varepsilon}\,\mathrm{rad}(abc)^{1+\varepsilon}$`
  }
  return node?.textContent.trim() || ''
}

export function safeLink(url) {
  if (!url) return null
  try {
    const parsed = new URL(url, location.href)
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null
    return parsed.href
  } catch {
    return null
  }
}

export function cleanMarkup(source) {
  return DOMPurify.sanitize(source, {
    USE_PROFILES: { html: true, svg: true },
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'iframe',
      'object',
      'embed',
      'foreignObject',
      'video',
      'audio',
    ],
    FORBID_ATTR: ['style', 'srcset', 'autofocus', 'formaction', 'action'],
    ADD_ATTR: ['target', 'loading', 'decoding', 'referrerpolicy'],
  })
}

export const WebSection = memo(function WebSection({ root, selector, fallback = null }) {
  const nodes = root?.querySelectorAll(selector)
  if (!nodes?.length) return fallback
  return Array.from(nodes, (node, index) => {
    // Keep the original element as a direct grid child. Never copy event attributes.
    const Tag = node.localName
    if (!['aside', 'section', 'main', 'div', 'nav', 'ol', 'a', 'h2', 'p'].includes(Tag)) return null
    return (
      <Tag
        key={index}
        className={node.className}
        id={node.id || undefined}
        aria-label={node.getAttribute('aria-label') || undefined}
        aria-labelledby={node.getAttribute('aria-labelledby') || undefined}
        href={Tag === 'a' ? safeLink(node.getAttribute('href')) : undefined}
        dangerouslySetInnerHTML={{ __html: cleanMarkup(node.innerHTML) }}
      />
    )
  })
})

export function Account({ root }) {
  const account = root?.querySelector('a.account-link')
  return (
    <a
      className="account-link"
      href={safeLink(account?.getAttribute('href')) || '/auth/zhihu/sponsors?lang=' + lang + '&entry=home'}
    >
      {account?.textContent.trim() || tr('知乎登录', 'Zhihu login')}
    </a>
  )
}

export function CommunityBand({ root }) {
  useEffect(() => {
    if (!root) return
    scheduleSponsorMarquee()
    import('../js/discussion.js')
    import('../js/presence.js')
  }, [root])
  return (
    <>
      <WebSection root={root} selector=".community-band" />
      <WebSection root={root} selector=".sponsor-wall" />
    </>
  )
}
