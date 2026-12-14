// Apply language and theme before the first paint, including on deep links.
(() => {
  const root = document.documentElement
  const lang = new URLSearchParams(location.search).get('lang')
  root.lang = (lang === 'zh' || (lang !== 'en' && navigator.language.startsWith('zh'))) ? 'zh-CN' : 'en'
  let mode
  try { mode = localStorage.getItem('goldbach-theme') } catch {}
  root.dataset.theme = mode === 'dark' || mode === 'light'
    ? mode : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
})()
