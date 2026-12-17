import { lang, strings } from './config.mjs'
import { element } from './dom.mjs'

export function loadDisclosure(target, request, render) {
  target.setAttribute('aria-busy', 'true')
  const loadingLabel = lang === 'zh' ? '正在加载详情…' : 'Loading details…'
  target.replaceChildren(element('p', loadingLabel, 'detail-context'))
  request()
    .then((data) => {
      if (!target.isConnected) return
      target.removeAttribute('aria-busy')
      render(data)
    })
    .catch(() => {
      if (!target.isConnected) return
      target.removeAttribute('aria-busy')
      const retry = element('button', lang === 'zh' ? '重试' : 'Retry', 'button')
      retry.type = 'button'
      retry.addEventListener('click', () => loadDisclosure(target, request, render))
      target.replaceChildren(element('p', strings.failure, 'detail-context'), retry)
    })
}
