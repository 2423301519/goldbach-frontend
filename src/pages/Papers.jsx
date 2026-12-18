import { useLayoutEffect, useRef, useState } from 'react'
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
const tiers = {
  EX: ['Exceptional', tr('千禧年级突破', 'Millennium breakthrough')],
  UR: ['Ultra Rare', tr('世纪级突破', 'Breakthrough of the century')],
  SSR: ['Super Special Rare', tr('里程碑式突破', 'Milestone breakthrough')],
  SR: ['Super Rare', tr('顶尖研究成果', 'Outstanding research')],
  R: ['Rare', tr('领域重大突破', 'Major advance in the field')],
  N: ['Normal', tr('重要研究进展', 'Significant progress')],
  C: ['Common', tr('研究进展', 'Research progress')],
  '': ['', tr('暂未评级', 'Unrated')],
}
function StarChart({ level, variant }) {
  const points = Array.from({ length: 12 }, (_, i) =>
    [Math.cos((i * Math.PI) / 6) * 65, Math.sin((i * Math.PI) / 6) * 65].map(Math.round),
  )
  return (
    <svg
      className="paper-chart"
      viewBox="-420 -64 620 128"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
    >
      <g opacity=".65" strokeWidth=".8">
        {[51, 56, 76, 84, 142, 174].map((radius) => (
          <circle key={radius} r={radius} />
        ))}
        <circle r="70" strokeWidth="5" strokeDasharray="1 5.11" />
        <circle r="150" strokeWidth="8" strokeDasharray="1 6.85" />
        {points.map(([x, y], i) => (
          <g key={i}>
            <path d={'M' + x + ' ' + y + 'L' + points[(i + 5) % 12].join(' ')} />
            <circle cx={x} cy={y} r="2.5" fill="currentColor" />
          </g>
        ))}
        <ellipse rx="274" ry="27" transform="rotate(-12)" />
        <ellipse rx="248" ry="54" transform="rotate(16)" />
        <path d="M-430 0H205 M-360 4H-90M90 -4H205" />
      </g>
      <g transform={'rotate(' + (variant % 4) * 11.25 + ')'}>
        <g className="paper-emblem">
          {[0, 90, 180, 270].map((deg) => (
            <g key={deg} transform={'rotate(' + deg + ')'}>
              <path d="M0 -54L10 -15L31 -31L15 -10L54 0L0 0Z" fill="currentColor" strokeWidth="1" />
              <path d="M0 -54L0 -12L10 -15Z M31 -31L9 -9L15 -10Z" fill="var(--sky)" stroke="none" />
            </g>
          ))}
          <path d="M0 -22L17 0L0 22L-17 0Z" fill="var(--sky)" strokeWidth="2" />
          <path d="M0 -14L10 0L0 14L-10 0Z" fill="white" />
        </g>
      </g>
      {Array.from({ length: 24 + level * 6 }, (_, i) => (
        <path
          key={i}
          transform={
            'translate(' +
            (((i * 137) % 615) - 416) +
            ' ' +
            (((i * i * 17 + i * 7) % 127) - 63) +
            ') scale(' +
            (i % 5 === 0 ? 1.5 : 0.3 + (i % 4) * 0.15) +
            ')'
          }
          fill="white"
          stroke="none"
          d="M0 -5L1 -1L4 0L1 1L0 5L-1 1L-4 0L-1 -1Z"
        />
      ))}
    </svg>
  )
}

function Badge({ grade, variant = 0 }) {
  const [full, label] = tiers[grade] || tiers['']
  if (!grade) return <span className="paper-unrated">{label}</span>
  const level = 7 - Object.keys(tiers).indexOf(grade)
  return (
    <div className="paper-badge" title={full}>
      <StarChart level={level} variant={variant} />
      <strong>{grade}</strong>
      <span className="tier-caption">
        <span aria-hidden="true" className="tier-stars">
          {'★'.repeat(level)}
        </span>
        {label}
      </span>
      <span aria-hidden="true" className="tier-english">
        {full}
      </span>
    </div>
  )
}
function GradeSelect({ grade, change, busy }) {
  return (
    <select
      aria-label={tr('论文评级', 'Paper grade')}
      disabled={busy}
      value={grade || ''}
      onChange={(e) => change(e.target.value)}
    >
      {Object.entries(tiers).map(([key, [, label]]) => (
        <option key={key} value={key}>
          {key} {label}
        </option>
      ))}
    </select>
  )
}
const resourceLabels = {
  Lean: tr('证明源码', 'Proof'),
  Reproduction: tr('独立复现', 'Reproduction'),
  Discussion: tr('研究讨论', 'Discussion'),
}
const labels = {
  published: tr('已发布', 'Published'),
  hidden: tr('已隐藏', 'Hidden'),
  deleted: tr('已删除', 'Deleted'),
}
const errors = {
  grade: tr('请在相同评级和置顶状态下排序。', 'Reorder papers with matching grades and pin status.'),
  duplicate: tr('已收录或已邀请，请查看已有记录。', 'Already listed or invited.'),
  profile: tr('请输入知乎数字 UID 或个人主页链接。', 'Enter a numeric Zhihu UID or profile URL.'),
  identity: tr(
    '主页与账号无法唯一匹配，请核对身份。',
    'Cannot match this profile to a unique account. Check the identity.',
  ),
  uid: tr('请填写有效的知乎数字 UID。', 'Enter a valid numeric Zhihu UID.'),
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

function CardExcerpt({ children }) {
  const slot = useRef(null)
  useLayoutEffect(() => {
    const box = slot.current
    const text = box.firstElementChild
    // The flex slot is independent of the clamped text, so fitting never grows a grid row.
    function fit() {
      const height = box.clientHeight
      if (!height) return
      let lines = Math.max(1, Math.floor((height + 0.5) / parseFloat(getComputedStyle(text).lineHeight)))
      text.style.webkitLineClamp = String(lines)
      // Display math and tall inline fractions can occupy more than one line.
      while (lines > 1 && text.offsetHeight > height) {
        text.style.webkitLineClamp = String(--lines)
      }
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [children])
  return (
    <div className="paper-excerpt-slot" ref={slot}>
      <Formula as="p" className="paper-excerpt" inline={false}>
        {children}
      </Formula>
    </div>
  )
}

function Paper({ paper: p, edit, mutate, busy, admin, controls, drop }) {
  const detail = useRef(null)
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
    <article
      className="paper-entry"
      data-grade={p.grade || ''}
      onDragOver={drop ? (e) => e.preventDefault() : undefined}
      onDrop={drop}
    >
      <div className="paper-tools paper-head">
        <Badge grade={p.grade} variant={p.position || 0} />
        {controls}
      </div>
      <div className="paper-tools">
        {p.pinned && <b>{tr('置顶', 'Pinned')}</b>}
        <span className="paper-label">{providers[p.source]}</span>
        <span className="paper-id">
          {p.source === 'github' ? p.external_id.split('/').slice(0, 2).join('/') : p.external_id} {p.version}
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
          <CardExcerpt>{lang === 'zh' && p.abstract_zh ? p.abstract_zh : p.abstract}</CardExcerpt>
          <button className="paper-expand" aria-haspopup="dialog" onClick={() => detail.current.showModal()}>
            {tr('展开摘要', 'Full abstract')}
          </button>
          <dialog ref={detail} className="paper-detail" aria-label={p.title}>
            <form method="dialog">
              <button>{tr('关闭', 'Close')} ×</button>
            </form>
            <h2>
              <Formula>{p.title}</Formula>
            </h2>
            <p className="paper-authors">{p.authors.join(' · ')}</p>
            {lang === 'zh' && p.abstract_zh && (
              <Formula as="p" className="paper-summary" inline={false}>
                {p.abstract_zh}
              </Formula>
            )}
            <Formula as="p" className="paper-summary" inline={false}>
              {p.abstract}
            </Formula>
            <a href={safeLink(p.url)} target="_blank" rel="noreferrer">
              {tr('查看原文', 'Read original')} ↗
            </a>
          </dialog>
        </>
      )}
      <div className="paper-tools paper-links">
        {links.map((url) => (
          <a key={url} href={safeLink(url)} target="_blank" rel="noreferrer">
            {url === p.url ? providers[p.source] : url.includes('zenodo.org') ? 'Zenodo' : 'GitHub'} ↗
          </a>
        ))}
        {p.resources?.map(([name, url]) => (
          <a key={url} href={safeLink(url)} target="_blank" rel="noreferrer">
            {resourceLabels[name] || name} ↗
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
  const [grade, setGrade] = useState(item?.grade || '')
  const [reason, setReason] = useState(item?.grade_reason || '')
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
      grade,
      grade_reason: reason,
      ...Object.fromEntries(
        Object.entries(overrides).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : v]),
      ),
    })
  }
  return (
    <form data-grade={grade} className="paper-entry paper-editor" onSubmit={submit}>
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
      <div className="paper-tools paper-grade-editor">
        <GradeSelect grade={grade} change={setGrade} busy={busy} />
        <Badge grade={grade} />
      </div>
      <label>
        {tr('评级理由（选填，仅管理员可见）', 'Rating note (optional, admins only)')}
        <textarea maxLength={500} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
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
        {preview && item?.kind !== 'research' && (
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
          '填写知乎数字 UID 可立即授权。填写主页链接时，已匹配的账号立即生效。未匹配的邀请保留 7 天，可核对身份后补填 UID。管理员可以管理单位、论文和添加管理员。',
          'A numeric Zhihu UID or a matched profile grants access immediately. Unmatched invites expire in 7 days. Verify the account before adding its UID. Admins can manage organizations, papers and add other admins.',
        )}
      </p>
      <form
        className="paper-tools"
        onSubmit={async (e) => {
          e.preventDefault()
          if (
            confirm(tr('确认授予管理员权限？', 'Grant administrative access?') + '\n' + target.trim()) &&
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
          placeholder={tr('知乎 UID 或主页链接', 'Zhihu UID or profile URL')}
        />
        <button disabled={busy} className="paper-primary">
          {tr('添加管理员', 'Add admin')}
        </button>
      </form>
      {data.members.map((m) => (
        <div className="paper-tools paper-links" key={m.subject}>
          {m.url ? (
            <a href={safeLink(m.url)} target="_blank" rel="noreferrer">
              {name(m.subject)}
            </a>
          ) : (
            <strong>
              {m.name || (m.slot === 'initial' ? 'lifesize' : tr('待首次登录', 'Awaiting first login'))}
            </strong>
          )}
          <span>UID {m.subject}</span>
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
          {tr('待匹配', 'Pending')}
          {data.bindable?.includes(url) && (
            <form
              className="paper-tools"
              onSubmit={async (e) => {
                e.preventDefault()
                const uid = String(new FormData(e.currentTarget).get('uid')).trim()
                if (
                  confirm(
                    tr(
                      '请确认主页属于此 UID。确认后立即授予管理员权限。',
                      'Confirm that this profile belongs to the UID. This grants admin access immediately.',
                    ) +
                      '\n' +
                      url +
                      '\nUID ' +
                      uid,
                  )
                )
                  await mutate({ action: 'invite', target: uid, pending: url })
              }}
            >
              <input
                name="uid"
                aria-label={'UID ' + url}
                placeholder={tr('补填知乎 UID', 'Enter Zhihu UID')}
                inputMode="numeric"
                pattern="[1-9][0-9]{0,19}"
                required
              />
              <button className="paper-primary" disabled={busy}>
                {tr('确认授权', 'Grant access')}
              </button>
            </form>
          )}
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
  const grid = useRef(null)
  const managing = Boolean(edit)
  useLayoutEffect(() => {
    if (managing || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    const deck = grid.current
    const bounds = deck.getBoundingClientRect()
    const cards = Array.from(deck.children)
      .map((card) => ({ card, rect: card.getBoundingClientRect() }))
      .filter(({ rect }) => rect.top < window.innerHeight && rect.bottom > 0)
    if (!cards.length) return

    // Deal from a shared stack near the top of the first visible row.
    const origin = bounds.left + bounds.width / 2
    cards.forEach(({ card, rect }, index) => {
      card.style.setProperty('--deal-x', origin - rect.left - rect.width / 2 + 'px')
      card.style.setProperty('--deal-y', cards[0].rect.top - rect.top - 54 + 'px')
      card.style.setProperty('--deal-delay', Math.min(index, 6) * 95 + 'ms')
      card.classList.add('paper-deal')
    })
    const events = new AbortController()
    function finish() {
      events.abort()
      window.clearTimeout(timer)
      cards.forEach(({ card }) => {
        card.classList.remove('paper-deal')
        for (const key of ['--deal-x', '--deal-y', '--deal-delay']) card.style.removeProperty(key)
      })
    }
    const timer = window.setTimeout(finish, 1320)
    for (const event of ['focusin', 'pointerdown', 'resize']) {
      window.addEventListener(event, finish, { signal: events.signal })
    }
    return finish
  }, [managing])

  const [q, setQ] = useState('')
  const [src, setSrc] = useState('')
  const [page, setPage] = useState(0)
  const [tier, setTier] = useState('all')
  const [latest, setLatest] = useState(false)
  const matches = papers.filter(
    (p) =>
      (tier === 'all' || (p.grade || '') === tier) &&
      (!src ||
        p.source === src ||
        [...(p.related || []), ...(p.resources || []).map((r) => r[1])].some((url) =>
          url.includes(src + '.'),
        )) &&
      [
        p.title,
        ...p.authors,
        p.external_id,
        p.abstract_zh || '',
        ...(p.related || []),
        ...(p.resources || []).map((r) => r[1]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  if (latest) matches.sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''))
  function shift(from, to) {
    if (!from || !to || busy || from === to) return
    mutate({
      action: 'reorder',
      id: from.id,
      revision: from.revision,
      target: to.id,
      target_revision: to.revision,
    })
  }
  function tools(p) {
    const group = matches.filter((x) => x.grade === p.grade && x.pinned === p.pinned)
    const i = group.indexOf(p)
    return (
      <div className="paper-tools paper-controls">
        <GradeSelect
          grade={p.grade}
          busy={busy}
          change={(grade) =>
            mutate({
              action: 'save',
              grade,
              id: p.id,
              revision: p.revision,
              pinned: Number(p.pinned),
              status: p.status,
            })
          }
        />
        {!latest && (
          <>
            <span
              draggable={!busy}
              className="paper-grip"
              title={tr('拖动调整同级顺序', 'Drag to reorder peers')}
              onDragStart={(e) => e.dataTransfer.setData('application/x-paper-id', p.id)}
            >
              ⠿
            </span>
            <button disabled={busy || !i} onClick={() => shift(p, group[i - 1])}>
              ↑ {tr('上移', 'Up')}
            </button>
            <button disabled={busy || i === group.length - 1} onClick={() => shift(p, group[i + 1])}>
              ↓ {tr('下移', 'Down')}
            </button>
          </>
        )}
      </div>
    )
  }
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / 12) - 1))
  function move(to) {
    setPage(to)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <div className="tier-bar" aria-label={tr('评级筛选', 'Grade filters')}>
        {['all', ...Object.keys(tiers)].map((g) => (
          <button
            key={g}
            data-grade={g}
            title={tiers[g]?.join(' · ')}
            aria-pressed={tier === g}
            onClick={() => {
              setTier(g)
              setPage(0)
            }}
          >
            {g === 'all' ? tr('全部', 'All') : g || tiers[''][1]}
          </button>
        ))}
        <button
          className="paper-order"
          aria-pressed={latest}
          onClick={() => {
            setLatest(!latest)
            setPage(0)
          }}
        >
          {latest ? tr('最新发表 ↓', 'Newest ↓') : tr('评级优先 ↓', 'Grade ↓')}
        </button>
      </div>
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
      <div className="paper-grid" ref={grid}>
        {matches.slice(current * 12, current * 12 + 12).map((p) => (
          <Paper
            key={p.id}
            paper={p}
            controls={edit && tools(p)}
            drop={
              edit && !latest
                ? (e) => {
                    e.preventDefault()
                    shift(
                      papers.find((x) => x.id === e.dataTransfer.getData('application/x-paper-id')),
                      p,
                    )
                  }
                : undefined
            }
            {...{ admin, edit, mutate, busy }}
          />
        ))}
      </div>
      {matches.length > 12 && (
        <div className="paper-tools paper-pages">
          <button disabled={!current} onClick={() => move(current - 1)}>
            {tr('上一页', 'Previous')}
          </button>
          {current + 1} / {Math.ceil(matches.length / 12)}
          <button disabled={(current + 1) * 12 >= matches.length} onClick={() => move(current + 1)}>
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
        setMessage(
          fields.action !== 'invite'
            ? tr('已保存', 'Saved')
            : result.granted
              ? tr(
                  '管理员权限已生效，刷新页面即可使用。',
                  'Access granted. Refresh to use administrator tools.',
                )
              : tr(
                  '尚未匹配到账号，请在下方待匹配记录中补填知乎 UID。',
                  'No account matched. Enter the Zhihu UID in the pending row below.',
                ),
        )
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
  const title = manage ? tr('设置', 'Settings') : tr('科研成果', 'Research Results')
  useTitle(title + ' · Goldbach', title)
  return (
    <>
      <Navigation />
      <main id="main" className="shell paper-library">
        <a href={manage ? publicPage : '/?lang=' + lang}>
          ← {manage ? tr('科研成果', 'Research Results') : tr('返回首页', 'Home')}
        </a>
        <h1>{title}</h1>
        {manage ? (
          <Settings />
        ) : (
          <>
            <p>
              {tr(
                '浏览论文、预印本与形式化证明。评级由社区管理员评定，仅供参考，不代表同行评审或获奖。',
                'Explore papers, preprints and formal proofs. Community ratings do not imply peer review or awards.',
              )}
            </p>
            <PublicLibrary />
          </>
        )}
      </main>
    </>
  )
}
