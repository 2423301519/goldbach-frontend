import { memo, useEffect } from 'react'
import { lang, tr } from '../js/config.mjs'
import { safeLink } from '../js/frontend.mjs'
import { scheduleSponsorMarquee } from '../js/marquee.mjs'
import { useFrontend } from '../hooks'

export function Account() {
  const { data } = useFrontend('account')
  const label = data?.label || tr('知乎登录', 'Zhihu login')
  if (data?.url === null) return <span>{label}</span>
  return (
    <a
      className="account-link"
      href={
        data?.admin
          ? '/?view=settings&lang=' + lang
          : safeLink(data?.url) || '/auth/zhihu/sponsors?lang=' + lang + '&entry=home'
      }
      title={data?.name}
    >
      {data?.name &&
        (safeLink(data.avatar_url) ? (
          <img referrerPolicy="no-referrer" src={safeLink(data.avatar_url)} width="30" height="30" alt="" />
        ) : (
          <b aria-hidden="true">{data.name[0]}</b>
        ))}
      {label}
    </a>
  )
}

function TeamWordmark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 107 13"
      width="214"
      height="26"
      role="img"
      aria-label="OurGoldbachProofs"
    >
      <title>OurGoldbachProofs</title>
      <rect width="107" height="13" rx="3" fill="#0b3431" />
      <rect
        x=".45"
        y=".45"
        width="106.1"
        height="12.1"
        rx="2.6"
        fill="none"
        stroke="#dbb669"
        strokeWidth=".45"
      />
      <path
        fill="#fff2d6"
        d="M5 3h3v1h-3zM5 9h3v1h-3zM4 4h2v5h-2zM7 4h2v5h-2zM10 5h2v4h-2zM13 5h2v4h-2zM11 9h4v1h-4zM16 5h2v1h-2zM16 7h2v3h-2zM19 5h1v1h-1zM16 6h3v1h-3z"
      />
      <path
        fill="#ffcf75"
        d="M23 3h4v1h-4zM23 9h4v1h-4zM22 4h2v5h-2zM25 6h2v1h-2zM26 7h1v2h-1zM29 5h3v1h-3zM29 9h3v1h-3zM28 6h2v3h-2zM31 6h2v3h-2zM34 3h2v6h-2zM35 9h2v1h-2zM41 3h2v2h-2zM41 6h2v3h-2zM39 5h4v1h-4zM39 9h4v1h-4zM38 6h2v3h-2zM44 3h2v2h-2zM44 6h2v3h-2zM44 5h4v1h-4zM44 9h4v1h-4zM47 6h2v3h-2zM51 5h3v1h-3zM53 6h2v1h-2zM53 8h2v1h-2zM51 7h4v1h-4zM51 9h4v1h-4zM50 8h2v1h-2zM57 5h4v1h-4zM57 9h4v1h-4zM56 6h2v3h-2zM62 3h2v2h-2zM62 6h2v4h-2zM62 5h4v1h-4zM65 6h2v4h-2z"
      />
      <path
        fill="#fff2d6"
        d="M69 3h4v1h-4zM69 6h4v1h-4zM69 4h2v2h-2zM69 7h2v3h-2zM72 4h2v2h-2zM75 5h2v1h-2zM75 7h2v3h-2zM78 5h1v1h-1zM75 6h3v1h-3zM81 5h3v1h-3zM81 9h3v1h-3zM80 6h2v3h-2zM83 6h2v3h-2zM87 5h3v1h-3zM87 9h3v1h-3zM86 6h2v3h-2zM89 6h2v3h-2zM94 3h3v1h-3zM93 4h2v1h-2zM93 6h2v4h-2zM92 5h4v1h-4zM99 5h4v1h-4zM98 6h2v1h-2zM99 7h3v1h-3zM101 8h2v1h-2zM98 9h4v1h-4z"
      />
    </svg>
  )
}

export function CreditsLine({ credits, footer = false }) {
  if (!credits) return null
  const placement = footer ? 'footer_colophon' : 'hero_colophon'
  const name = tr('知乎科学', 'Zhihu Science')
  return (
    <div className={footer ? 'footer-credit-line' : 'hero-colophon'}>
      <div className="colophon-credits">
        <span className="colophon-party">
          <span className="colophon-role">{tr('发起团队:', 'Founding team:')}</span>
          <a
            className="colophon-person"
            href="https://github.com/OurGoldbachProofs"
            target="_blank"
            rel="noopener"
          >
            <TeamWordmark />
          </a>
        </span>
        <span className="colophon-sep" aria-hidden="true" />
        <span className="colophon-party colophon-party-co">
          <span className="colophon-role">{tr('联合发起：', 'Co-initiator:')}</span>
          <a
            className="colophon-org"
            href={safeLink(credits.organization_url)}
            target="_blank"
            rel="noopener ugc nofollow"
            data-partner-id="zhihu"
            data-placement-id={placement}
            data-destination-id="science"
          >
            {safeLink(credits.logo_url) ? (
              <img className="coinitiator-logo" src={safeLink(credits.logo_url)} alt={name} />
            ) : (
              <strong>{name}</strong>
            )}
          </a>
        </span>
      </div>
    </div>
  )
}

export function OriginNote({ credits }) {
  if (!credits?.project_url) return null
  return (
    <div className="hero-origin">
      <p>
        {tr(
          '这项活动由知乎答主 @lifesize 在 AI4S 讨论社群「知乎研 Club」发起，与知乎科学共同推动。',
          'Zhihu creator @lifesize launched this effort in the Zhihu AI4S community with Zhihu Science.',
        )}
      </p>
      <p>
        {tr(
          '知乎科学持续支持研究者交流、公开讨论和成果传播。',
          'Zhihu Science supports collaboration, public discussion and sharing milestones. ',
        )}
        <a
          href={safeLink(credits.project_url)}
          target="_blank"
          rel="noopener"
          data-partner-id="zhihu"
          data-placement-id="hero_origin"
          data-destination-id="ai_works"
        >
          {tr('知乎 AI Works 入口', 'Zhihu AI Works')} ↗
        </a>
      </p>
    </div>
  )
}

function Presence() {
  return (
    <details className="presence-widget presence-footer" data-endpoint="/api/presence">
      <summary>
        <strong className="presence-heading">{tr('研究台实时统计', 'Live desk stats')}</strong>
        <span className="presence-items">
          <span>
            <i aria-hidden="true" />
            {tr('在线访客', 'Visitors')} <b data-count="visitors">—</b>
          </span>
          <span>
            {tr('在研 Agent', 'Agents')} <b data-count="agents">—</b>
          </span>
          <span>
            {tr('累计浏览', 'Views')} <b data-count="page_views">—</b>
          </span>
          <span>
            {tr('独立 IP', 'Unique IPs')} <b data-count="unique_ips">—</b>
          </span>
        </span>
      </summary>
      <p>
        {tr(
          '在线访客统计最近 90 秒可见的页面，多个标签页合并计数。每份有效且尚未提交的研究任务计为一个在研 Agent，每 30 秒更新。',
          'Online visitors have a visible tab in the last 90 seconds. Each active, unsubmitted research lease counts as one agent. Updates every 30 seconds.',
        )}
      </p>
    </details>
  )
}

function Group({ group, rail }) {
  const core = group.kind === 'core'
  const label = core ? group.title : group.label
  const icon = core ? (
    <span className="core-mark" aria-hidden="true">
      ✦
    </span>
  ) : (
    group.kind === 'wechat' && <img className="wechat-mark" src="/wechat.svg" width="22" height="22" alt="" />
  )
  const content = (
    <>
      <div className="community-copy">
        <strong className="community-title">
          {icon}
          {label}
        </strong>
        <p>{core ? group.short_desc : group.name}</p>
        <small>{core ? (rail ? group.caption : group.intro) : group.validity || group.number}</small>
      </div>
      <div className={'community-qr ' + (core ? 'core-qr' : 'discussion-code')}>
        <img
          src={safeLink(group.qr_url)}
          alt={group.alt || group.caption || label}
          loading={rail ? 'eager' : 'lazy'}
        />
      </div>
    </>
  )
  if (!rail) return <div className="community-band-cell band-qr">{content}</div>
  return (
    <details
      className="community-item"
      id={core ? 'core-team' : group.kind + '-discussion'}
      open
      aria-label={group.name || label}
    >
      <summary className="community-summary">
        {icon}
        <span>{group.short || label}</span>
        <i aria-hidden="true" />
      </summary>
      <div className="community-item-body">{content}</div>
    </details>
  )
}

export const CommunityRail = memo(function CommunityRail({ site }) {
  if (!site) return null
  return (
    <aside
      className="hero-community desk-rail"
      aria-label={tr('研究台统计与社区交流', 'Research desk stats and community')}
    >
      <div className="desk-rail-stats">
        <Presence />
      </div>
      <div className="desk-rail-items">
        {site.groups.map((group) => (
          <Group key={group.kind} group={group} rail />
        ))}
      </div>
    </aside>
  )
})

function Wall({ wall }) {
  return (
    <section className={'shell sponsor-wall sponsor-wall-' + wall.kind} id={wall.id}>
      <div className="sponsor-heading">
        <h2>{wall.heading}</h2>
        <a className="text-link" href={safeLink(wall.url)}>
          {wall.link} ↗
        </a>
      </div>
      {wall.items.length > 0 && (
        <div className="sponsor-grid">
          {wall.items.map((item) => {
            const website = safeLink(item.website)
            const image = (
              <img
                src={safeLink(item.logo_url)}
                loading="lazy"
                decoding="async"
                alt={website ? item.name : ''}
              />
            )
            const zhihu = item.name === '知乎科学'
            return (
              <figure key={item.id}>
                {website ? (
                  <a
                    href={website}
                    target="_blank"
                    rel="noopener ugc nofollow"
                    data-partner-id={zhihu ? 'zhihu' : 'sponsor_' + item.id}
                    data-placement-id={'wall_' + wall.kind}
                    data-destination-id={zhihu ? 'science' : 'website'}
                  >
                    {image}
                  </a>
                ) : (
                  image
                )}
                <figcaption>{item.name}</figcaption>
              </figure>
            )
          })}
        </div>
      )}
    </section>
  )
}

export const CommunityBand = memo(function CommunityBand({ site, inline = false }) {
  useEffect(() => {
    if (!site) return
    scheduleSponsorMarquee()
    import('../js/discussion.js')
    import('../js/presence.js')
  }, [site])
  if (!site) return null
  return (
    <>
      <aside
        className={'community-band ' + (inline ? 'community-band-inline' : 'shell')}
        aria-label={tr('研究台动态与社区交流', 'Research desk stats and community')}
      >
        <div className="community-band-cell band-stats">
          <Presence />
        </div>
        {site.groups.map((group) => (
          <Group key={group.kind} group={group} />
        ))}
      </aside>
      {site.walls.map((wall) => (
        <Wall key={wall.id} wall={wall} />
      ))}
    </>
  )
})
