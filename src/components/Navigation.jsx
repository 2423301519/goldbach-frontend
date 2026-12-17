import { useEffect, useState } from 'react'
import { Github, Globe, Moon, Sun } from '../content/Icons'
import { lang, repository, topic, tr } from '../js/config.mjs'
import { languageLink } from '../js/routes.mjs'
import { Account } from './WebContent'
import { Formula } from './Common'

const key = 'goldbach-theme'
const modes = ['system', 'light', 'dark']
const labels = tr(['跟随系统', '浅色', '深色'], ['System', 'Light', 'Dark'])

function readMode() {
  try {
    return Math.max(0, modes.indexOf(localStorage.getItem(key)))
  } catch {
    return 0
  }
}

function ThemeToggle() {
  const [mode, setMode] = useState(readMode)
  const next = (mode + 1) % modes.length
  const description = tr(
    '当前主题为' + labels[mode] + '，切换到' + labels[next],
    'Color theme is ' + labels[mode] + '. Switch to ' + labels[next] + '.',
  )
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => {
      const dark = mode === 2 || (mode === 0 && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]').content = dark ? '#121b16' : '#f6f4ef'
    }
    const storage = () => setMode(readMode())
    sync()
    media.addEventListener('change', sync)
    window.addEventListener('storage', storage)
    return () => {
      media.removeEventListener('change', sync)
      window.removeEventListener('storage', storage)
    }
  }, [mode])
  function toggle() {
    try {
      if (next === 0) localStorage.removeItem(key)
      else localStorage.setItem(key, modes[next])
    } catch {}
    setMode(next)
  }
  return (
    <button
      type="button"
      className="theme-toggle util-icon"
      data-theme-toggle=""
      title={description}
      aria-label={description}
      onClick={toggle}
    >
      <Sun />
      <Moon />
      <span data-theme-label="">{labels[mode]}</span>
    </button>
  )
}

export function Navigation({ desk, title, formula, showcase = false, rankings = true }) {
  const [open, setOpen] = useState(false)
  const other = tr('en', 'zh')
  const [href, setHref] = useState(location.href)
  useEffect(() => {
    const sync = () => setHref(location.href)
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    if (!open) return
    const close = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])
  return (
    <>
      <a className="skip" href="#main">
        {tr('跳到正文', 'Skip to content')}
      </a>
      <header className="masthead">
        <div className={'shell ' + (showcase ? 'showcase-nav' : 'masthead-inner')}>
          <a href={desk ? '#top' : '/?lang=' + lang} className="brand">
            {topic ? (
              <Formula whole className="wordmark" aria-hidden="true">
                {formula}
              </Formula>
            ) : (
              <span className="wordmark" aria-hidden="true">
                p + q ?
              </span>
            )}
            <span className="header-title" title={topic ? title : undefined}>
              {topic ? title : tr('哥德巴赫研究台', 'Goldbach Research')}
            </span>
          </a>
          {desk && (
            <nav
              className={'navigation' + (open ? ' expanded' : '')}
              id="site-nav"
              aria-label={tr('页面导航', 'Sections')}
              onClick={() => setOpen(false)}
            >
              <a href="#lemmas">{tr('地图', 'Map')}</a>
              {topic ? (
                <a href="#roadmap">{tr('研究路线', 'Programs')}</a>
              ) : (
                <a href="#research-story">{tr('背景故事', 'Story')}</a>
              )}
              {rankings && <a href="#rankings">{tr('贡献榜', 'Leaderboard')}</a>}
              <a href="#community" data-spy-extra="records">
                {tr('动态与日志', 'Activity & log')}
              </a>
              <a href={tr('#participation', '#contribute')}>{tr('如何加入', 'How to join')}</a>
              {/* Some gateways still serve a legacy landing page at /ratings/. */}
              <a href={'/?view=ratings&lang=' + lang}>{tr('题目评价', 'Ratings')}</a>
              <a href={'/problems/?lang=' + lang}>{tr('更多猜想', 'More problems')}</a>
              <a href={'/community/?lang=' + lang}>{tr('创意工坊', 'Creative Workshop')}</a>
              <a href="https://ci.goldbach.tech/monitor/?tab=worker">
                {tr('实时服务器过题显示', 'Live verification monitor')}
              </a>
            </nav>
          )}
          <div className="masthead-actions">
            {desk && (
              <>
                <button
                  type="button"
                  className="menu-toggle"
                  aria-expanded={open}
                  aria-controls="site-nav"
                  onClick={() => setOpen(!open)}
                >
                  {tr('菜单', 'Menu')}
                </button>
                <a
                  className="mcp-link"
                  href="https://ai4s.dwknowledge.cloud/"
                  aria-label={tr('打开 AI4S MCP 接入页', 'Open the AI4S MCP setup page')}
                >
                  MCP
                </a>
              </>
            )}
            <a
              className="locale util-ghost"
              lang={other}
              href={languageLink(href, other)}
              aria-label={tr('改用英文', 'Switch to Chinese')}
            >
              <Globe />
              {tr('English', '简体中文')}
            </a>
            {desk && (
              <a
                className="repository-link util-icon"
                href={repository}
                aria-label={tr('GitHub 仓库', 'GitHub repository')}
                title="GitHub"
              >
                <Github />
              </a>
            )}
            <ThemeToggle />
            {!showcase && (
              <>
                <span className="masthead-sep" aria-hidden="true" />
                <Account />
              </>
            )}
          </div>
        </div>
      </header>
    </>
  )
}
