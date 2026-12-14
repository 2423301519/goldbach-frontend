import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { lang, tr } from '../js/config.mjs'
import { fetchPublicJson } from '../js/api.mjs'
import { useDebounced } from '../hooks'
import { Failure, Loading } from './Common'
import { cleanMarkup, WebSection, webText } from './WebContent'

function initialPage(panel) {
  const more = panel.querySelector('[data-donations-more]')
  return {
    page: 1,
    html: panel.querySelector('[data-donations-list]').innerHTML,
    empty: panel.querySelector('[data-donations-list]').hidden,
    empty_title: webText(panel, '[data-donations-empty-title]'),
    empty_text: panel.querySelector('[data-donations-empty-text]')?.firstChild?.textContent,
    count_label: webText(panel, '[data-donations-count]'),
    more_label: more?.hidden ? '' : more?.textContent,
  }
}

function Panel({ tab, panel, active }) {
  const [input, setInput] = useState('')
  const q = useDebounced(input.trim())
  const query = useInfiniteQuery({
    queryKey: ['donations', lang, tab, q],
    enabled: active,
    initialData: q ? undefined : { pages: [initialPage(panel)], pageParams: [1] },
    initialPageParam: 1,
    staleTime: Infinity,
    queryFn: ({ pageParam, signal }) =>
      fetchPublicJson(
        '/api/donations?' + new URLSearchParams({ tab, page: pageParam, lang, ...(q ? { q } : {}) }),
        signal,
      ),
    getNextPageParam: (last) => (last.more_label ? last.page + 1 : undefined),
  })
  const pages = query.data?.pages
  const last = pages?.at(-1)
  return (
    <div className="donations-panel" data-donations-panel={tab} hidden={!active}>
      {tab === 'all' && (
        <div className="donations-search">
          <input
            type="search"
            id="donations-q"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={40}
            aria-label={tr('搜索昵称', 'Search nickname')}
            placeholder={tr('搜索昵称', 'Search nickname')}
          />
        </div>
      )}
      <div className="donations-scroll" data-donations-scroll="" key={q}>
        {query.isPending && <Loading />}
        {pages && !last.empty && (
          <ul
            className="donations-feed"
            data-donations-list=""
            dangerouslySetInnerHTML={{ __html: cleanMarkup(pages.map((page) => page.html).join('')) }}
          />
        )}
        {last?.empty && (
          <div className="donations-empty">
            <strong>{last.empty_title}</strong>
            <p>
              {last.empty_text}{' '}
              <a href="https://ifdian.net/a/lifesize">{tr('支持项目', 'Support the project')}</a>
            </p>
          </div>
        )}
        {query.isError && <Failure query={query} />}
      </div>
      <div className="donations-panel-foot">
        <span className="donations-total" data-donations-count="">
          {last?.count_label}
        </span>
        {query.hasNextPage && (
          <button
            type="button"
            className="donations-more"
            data-donations-more=""
            disabled={query.isFetching}
            onClick={() => query.fetchNextPage()}
          >
            {last.more_label}
          </button>
        )}
      </div>
    </div>
  )
}

export function Donations({ root }) {
  const [tab, setTab] = useState('today')
  const section = root?.querySelector('#donations')
  if (!section) return null
  const tabs = [...section.querySelectorAll('[data-donations-tab]')]
  return (
    <section className="donations" id="donations" aria-labelledby="donations-title">
      <WebSection root={section} selector=".donations-head, .donations-usage" />
      <div className="donations-toolbar">
        <div className="donations-tabs" role="group" aria-label={tr('捐赠记录', 'Donation history')}>
          {tabs.map((button) => (
            <button
              type="button"
              key={button.dataset.donationsTab}
              data-donations-tab={button.dataset.donationsTab}
              aria-pressed={button.dataset.donationsTab === tab}
              onClick={() => setTab(button.dataset.donationsTab)}
            >
              {button.textContent}
            </button>
          ))}
        </div>
        <WebSection root={section} selector=".donations-sync" />
      </div>
      {[...section.querySelectorAll('[data-donations-panel]')].map((panel) => {
        const key = panel.dataset.donationsPanel
        return <Panel key={key} panel={panel} tab={key} active={tab === key} />
      })}
      <WebSection root={section} selector=".donations-note" />
    </section>
  )
}
