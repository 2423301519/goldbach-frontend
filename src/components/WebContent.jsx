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
      href={safeLink(data?.url) || '/auth/zhihu/sponsors?lang=' + lang + '&entry=home'}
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

export function CreditsLine({ credits, footer = false }) {
  if (!credits) return null
  const placement = footer ? 'footer_colophon' : 'hero_colophon'
  const name = tr('知乎科学', 'Zhihu Science')
  return (
    <div className={footer ? 'footer-credit-line' : 'hero-colophon'}>
      <div className="colophon-credits">
        <span className="colophon-party">
          <span className="colophon-role">{tr('发起人', 'Initiator')}</span>
          <a
            className="colophon-person"
            href={safeLink(credits.profile_url)}
            target="_blank"
            rel="noopener"
            data-partner-id="zhihu"
            data-placement-id={placement}
            data-destination-id="initiator"
          >
            <span className="author-avatar" aria-hidden="true">
              L
              {safeLink(credits.avatar_url) && (
                <img
                  src={safeLink(credits.avatar_url)}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.hidden = true
                  }}
                />
              )}
            </span>
            <strong>@lifesize</strong>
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
