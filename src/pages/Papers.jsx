import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigation } from '../components/Navigation'
import { Formula, Loading } from '../components/Common'
import { lang, tr } from '../js/config.mjs'
import { route } from '../js/routes.mjs'
import { safeLink } from '../js/frontend.mjs'
import { useFrontend, useTitle } from '../hooks'
import './papers.css'

const endpoint = '/auth/zhihu/sponsors/library'
const settings = '/?view=settings&lang=' + lang
const publicPage = '/?view=papers&lang=' + lang
const units = '/auth/zhihu/sponsors?lang=' + lang
const providers = { arxiv: 'arXiv', hexagon: 'Hexagon', zenodo: 'Zenodo', github: 'GitHub' }
const labels = {
  published: tr('已发布', 'Published'),
  hidden: tr('已隐藏', 'Hidden'),
  deleted: tr('已删除', 'Deleted'),
}
const errors = {
  duplicate: tr('已收录或已邀请，请查看已有记录。', 'Already listed or invited.'),
  profile: tr('请输入知乎个人主页链接或主页 ID。', 'Enter a Zhihu profile link or slug.'),
  link: tr('无法解析。请检查来源、编号或稍后重试。', 'Check the source and identifier or try again later.'),
  stale: tr('记录已更新，请刷新后重试。', 'This record changed. Reload to continue.'),
  admin: tr('请使用管理员账号登录。', 'Sign in as an administrator.'),
  csrf: tr('登录状态已更新，请刷新页面。', 'Reload to renew your session.'),
}
async function request(fields) {
  const response = await fetch(endpoint + '?lang=' + lang, {
    cache: 'no-store',
    ...(fields ? { method: 'POST', body: new URLSearchParams(fields) } : {}),
  })
  const data = await response.json()
  if (!response.ok)
    throw new Error(errors[data.error] || tr('操作失败，请刷新重试。', 'Please reload and retry.'))
  return data
}

function Paper({ paper: p, edit, mutate, busy, admin }) {
  const [open, setOpen] = useState(false)
  const [copy, setCopy] = useState('')
  async function cite() {
    const key = p.source + p.external_id.replace(/[^a-zA-Z0-9]/g, '')
    const ref =
      [
        '@misc{' + key,
        '  title = {' + p.title + '}',
        '  author = {' + p.authors.join(' and ') + '}',
        p.published_at && '  year = {' + p.published_at.slice(0, 4) + '}',
        p.doi && '  doi = {' + p.doi + '}',
        '  url = {' + p.url + '}',
      ]
        .filter(Boolean)
        .join(',\n') + '\n}'
    try {
      await navigator.clipboard.writeText(ref)
      setCopy(tr('已复制', 'Copied'))
    } catch {
      setCopy(tr('复制失败', 'Copy failed'))
    }
  }
  const links = [p.url, ...(p.related || [])]
  return (
    <article className="paper-entry">
      <div className="paper-tools">
        {p.pinned && <b>{tr('置顶', 'Pinned')}</b>}
        <span className="paper-label">{providers[p.source]}</span>
        <span>
          {p.external_id} {p.version}
        </span>
        <time>{p.published_at}</time>
        {p.source_status && p.source_status !== 'published' && <span>{p.source_status}</span>}
        {p.status && <b>{labels[p.status]}</b>}
      </div>
      <h2>
        <a href={safeLink(p.url)} target="_blank" rel="noreferrer">
          <Formula>{p.title}</Formula>
        </a>
      </h2>
      <p className="paper-authors">{p.authors.join(' · ')}</p>
      {p.abstract && (
        <>
          <Formula as="p" className={'paper-summary' + (open ? '' : ' collapsed')} inline={false}>
            {p.abstract}
          </Formula>
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? tr('收起摘要', 'Collapse') : tr('展开摘要', 'Full abstract')}
          </button>
        </>
      )}
      <div className="paper-tools paper-links">
        {links.map((url) => (
          <a key={url} href={safeLink(url)} target="_blank" rel="noreferrer">
            {url === p.url ? providers[p.source] : url.includes('zenodo.org') ? 'Zenodo' : 'GitHub'} ↗
          </a>
        ))}
        {p.pdf && (
          <a href={safeLink(p.pdf)} target="_blank" rel="noreferrer">
            PDF ↗
          </a>
        )}
        <button onClick={cite}>{copy || tr('复制引用', 'Copy BibTeX')}</button>
        {admin && !edit && (
          <a href={settings + '&tab=papers&id=' + encodeURIComponent(p.id)}>{tr('编辑', 'Edit')}</a>
        )}
        {edit && (
          <>
            <button onClick={() => edit(p)}>{tr('编辑', 'Edit')}</button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  p.status === 'deleted' ||
                  confirm(tr('删除这篇论文？可从论文设置恢复。', 'Delete this paper? It can be restored.'))
                )
                  mutate({
                    action: 'save',
                    id: p.id,
                    revision: p.revision,
                    pinned: Number(p.pinned),
                    status: p.status === 'deleted' ? 'hidden' : 'deleted',
                  })
              }}
            >
              {p.status === 'deleted' ? tr('恢复', 'Restore') : tr('删除', 'Delete')}
            </button>
          </>
        )}
      </div>
    </article>
  )
}

function Editor({ item, mutate, busy, close }) {
  const [url, setUrl] = useState(item?.url || '')
  const [preview, setPreview] = useState(item)
  const [refresh, setRefresh] = useState(false)
  const [overrides, setOverrides] = useState(item?.overrides || {})
  const [pin, setPin] = useState(!!item?.pinned)
  const [hidden, setHidden] = useState(item?.status !== 'published' && !!item)
  async function parse() {
    const data = await mutate({ action: 'preview', url })
    if (data) {
      setPreview(data.paper)
      setRefresh(true)
    }
  }
  function submit(e) {
    e.preventDefault()
    if (!preview) return parse()
    mutate({
      action: 'save',
      ...(refresh ? { url } : {}),
      ...(item ? { id: item.id, revision: item.revision } : {}),
      status: hidden ? 'hidden' : 'published',
      pinned: Number(pin),
      ...Object.fromEntries(
        Object.entries(overrides).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : v]),
      ),
    })
  }
  return (
    <form className="paper-entry paper-editor" onSubmit={submit}>
      <h2>{item ? tr('编辑论文', 'Edit paper') : tr('添加论文', 'Add paper')}</h2>
      <label>
        {tr('论文链接（必填）', 'Paper URL (required)')}
        <input
          type="url"
          required
          value={url}
          disabled={busy}
          placeholder="https://arxiv.org/abs/…"
          onChange={(e) => {
            setUrl(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <small>arXiv · Hexagon · Zenodo · GitHub</small>
      {preview && (
        <>
          <h3>{preview.title}</h3>
          <p>
            {preview.authors.join(' · ')} · {preview.published_at} {preview.version}
          </p>
          <Formula as="p">{preview.abstract}</Formula>
          <details>
            <summary>{tr('手动修订（留空沿用来源内容）', 'Overrides (leave blank for original)')}</summary>
            {['title', 'authors', 'abstract'].map((key, i) => (
              <label key={key}>
                {tr(['标题', '作者，每行一位', '摘要'], ['Title', 'Authors, one per line', 'Abstract'])[i]}
                <textarea
                  rows={i === 2 ? 6 : 2}
                  placeholder={String(preview[key] || '')}
                  value={Array.isArray(overrides[key]) ? overrides[key].join('\n') : overrides[key] || ''}
                  onChange={(e) => setOverrides({ ...overrides, [key]: e.target.value })}
                />
              </label>
            ))}
          </details>
          <label>
            <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />{' '}
            {tr('置顶', 'Pin')}
          </label>
          <label>
            <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />{' '}
            {tr('隐藏', 'Hide')}
          </label>
        </>
      )}
      <div className="paper-tools">
        <button disabled={busy} className="paper-primary">
          {busy ? tr('处理中…', 'Working…') : preview ? tr('确认保存', 'Save') : tr('自动解析', 'Preview')}
        </button>
        {preview && (
          <button type="button" disabled={busy} onClick={parse}>
            {tr('重新解析', 'Refresh metadata')}
          </button>
        )}
        <button type="button" disabled={busy} onClick={close}>
          {tr('取消', 'Cancel')}
        </button>
      </div>
    </form>
  )
}

function Members({ data, mutate, busy }) {
  const [target, setTarget] = useState('')
  const root = data.role === 'root'
  const name = (id) => data.members.find((m) => m.subject === id)?.name || id
  return (
    <section className="paper-entry">
      <h2>{tr('管理员设置', 'Administrators')}</h2>
      <p>
        {tr(
          '填写知乎主页链接或主页 ID。邀请有效期 7 天，对方用对应知乎账号重新登录后生效。管理员可管理单位、论文并邀请其他管理员。',
          'Invites expire in 7 days and activate at the next matching Zhihu sign-in. Admins can manage organizations, papers and invitations.',
        )}
      </p>
      <form
        className="paper-tools"
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            confirm(tr('确认授予该知乎账号管理员权限？', 'Grant administrative access?')) &&
            (await mutate({ action: 'invite', target }))
          )
            setTarget('')
        }}
      >
        <input
          aria-label="Zhihu"
          required
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="https://www.zhihu.com/people/…"
        />
        <button disabled={busy} className="paper-primary">
          {tr('添加管理员', 'Invite admin')}
        </button>
      </form>
      {data.members.map((m) => (
        <div className="paper-tools paper-links" key={m.subject}>
          <a href={safeLink(m.url)} target="_blank" rel="noreferrer">
            {m.name || (m.slot === 'initial' ? 'lifesize' : m.subject)}
          </a>
          {m.slot === 'initial' ? tr('根管理员', 'Root') : tr('管理员', 'Admin')}
          {m.added_by && m.added_by !== m.subject && (
            <span>
              {tr('邀请人 ', 'Invited by ')}
              {name(m.added_by)}
            </span>
          )}
          {root && !m.slot && (
            <button
              disabled={busy}
              onClick={() =>
                confirm(tr('确认撤销管理员权限？', 'Revoke administrator access?')) &&
                mutate({ action: 'revoke', target: m.subject })
              }
            >
              {tr('移除', 'Revoke')}
            </button>
          )}
        </div>
      ))}
      {data.invites.map((url) => (
        <div className="paper-tools paper-links" key={url}>
          <a href={safeLink(url)}>{url}</a>
          {tr('待激活', 'Pending')}
          {root && (
            <button disabled={busy} onClick={() => mutate({ action: 'cancel', target: url })}>
              {tr('撤销邀请', 'Cancel invite')}
            </button>
          )}
        </div>
      ))}
      {root && (
        <details>
          <summary>{tr('最近操作', 'Recent activity')}</summary>
          {data.logs.map(([actor, action, key, at], i) => (
            <p key={i}>
              {new Date(at * 1000).toLocaleString()} · {name(actor)} · {action} · {key}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}

function Catalogue({ papers, admin, edit, mutate, busy }) {
  const [q, setQ] = useState('')
  const [src, setSrc] = useState('')
  const [page, setPage] = useState(0)
  const matches = papers.filter(
    (p) =>
      (!src || p.source === src || p.related?.some((url) => url.includes(src + '.'))) &&
      [p.title, ...p.authors, p.external_id, ...(p.related || [])]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / 10) - 1))
  function move(to) {
    setPage(to)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <div className="paper-tools paper-filter">
        <input
          type="search"
          placeholder={tr('搜索论文标题、作者或编号', 'Search by title, author or identifier')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
          }}
        />
        <select
          aria-label={tr('来源', 'Source')}
          value={src}
          onChange={(e) => {
            setSrc(e.target.value)
            setPage(0)
          }}
        >
          <option value="">{tr('全部来源', 'All sources')}</option>
          {Object.entries(providers).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {admin &&
          (edit ? (
            <button className="paper-primary" onClick={() => edit(null)}>
              {tr('添加论文', 'Add paper')}
            </button>
          ) : (
            <a href={settings + '&tab=papers'}>{tr('论文设置', 'Manage papers')}</a>
          ))}
      </div>
      {!matches.length && <p>{tr('没有符合条件的论文。', 'No matching papers.')}</p>}
      {matches.slice(current * 10, current * 10 + 10).map((p) => (
        <Paper key={p.id} paper={p} {...{ admin, edit, mutate, busy }} />
      ))}
      {matches.length > 10 && (
        <div className="paper-tools paper-pages">
          <button disabled={!current} onClick={() => move(current - 1)}>
            {tr('上一页', 'Previous')}
          </button>
          {current + 1} / {Math.ceil(matches.length / 10)}
          <button disabled={(current + 1) * 10 >= matches.length} onClick={() => move(current + 1)}>
            {tr('下一页', 'Next')}
          </button>
        </div>
      )}
    </>
  )
}

function Settings() {
  const query = new URLSearchParams(location.search)
  const tab = query.get('tab')
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['library-admin'],
    queryFn: () => request(),
    retry: false,
    gcTime: 0,
  })
  const [editing, setEditing] = useState(query.get('id'))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  function edit(p) {
    setEditing(p?.id || 'new')
    setMessage('')
    window.scrollTo(0, 0)
  }
  async function mutate(fields) {
    setMessage('')
    setBusy(true)
    try {
      const result = await request({ ...fields, csrf: data.csrf })
      if (fields.action !== 'preview') {
        await refetch()
        setEditing(null)
        setMessage(tr('已保存', 'Saved'))
      }
      return result
    } catch (e) {
      setMessage(e.message)
      window.scrollTo(0, 0)
    } finally {
      setBusy(false)
    }
  }
  if (isPending) return <Loading />
  if (error) return <a href={units}>{error.message}</a>
  return (
    <>
      <div className="paper-tools paper-filter">
        {[
          [units, tr('参与单位和赞助单位设置', 'Organizations and sponsors')],
          [settings + '&tab=papers', tr('论文设置', 'Manage papers')],
          [settings + '&tab=members', tr('管理员设置', 'Administrators')],
        ].map(([url, text]) => (
          <a key={url} className={tab && url.endsWith('=' + tab) ? 'paper-primary' : ''} href={url}>
            {text} ›
          </a>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      {tab === 'members' ? (
        <Members {...{ data, mutate, busy }} />
      ) : tab === 'papers' ? (
        editing ? (
          <Editor
            item={data.papers.find((p) => p.id === editing)}
            {...{ mutate, busy }}
            close={() => {
              setEditing(null)
              setMessage('')
            }}
          />
        ) : (
          <Catalogue papers={data.papers} admin {...{ mutate, busy, edit }} />
        )
      ) : (
        <a href={units}>{tr('账号绑定与退出登录', 'Linked accounts and sign out')}</a>
      )}
    </>
  )
}

function PublicLibrary() {
  const list = useFrontend('papers')
  const account = useFrontend('account')
  if (list.isPending) return <Loading />
  if (list.isError)
    return <button onClick={() => list.refetch()}>{tr('加载失败，点击重试', 'Failed to load. Retry')}</button>
  return <Catalogue papers={list.data.papers} admin={account.data?.admin} />
}

export default function Papers() {
  const manage = route.page === 'settings'
  const title = manage ? tr('设置', 'Settings') : tr('论文列表', 'Papers')
  useTitle(title + ' · Goldbach', title)
  return (
    <>
      <Navigation />
      <main id="main" className="shell paper-library">
        <a href={manage ? publicPage : '/?lang=' + lang}>
          ← {manage ? tr('论文列表', 'Papers') : tr('返回首页', 'Home')}
        </a>
        <h1>{title}</h1>
        {manage ? (
          <Settings />
        ) : (
          <>
            <p>
              {tr(
                '浏览研究成果、预印本与形式化证明。收录不代表已通过同行评审。',
                'Explore research, preprints and formal proofs. Inclusion does not imply peer review.',
              )}
            </p>
            <PublicLibrary />
          </>
        )}
      </main>
    </>
  )
}
