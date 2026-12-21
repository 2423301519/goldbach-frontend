import { tr } from '../js/config.mjs'
import { battleRatingSummary } from '../js/tasks.mjs'

const DIM_META = [
  { key: 'M', zh: '数学难度', en: 'Math' },
  { key: 'L', zh: 'Lean 负担', en: 'Lean' },
  { key: 'I', zh: '研究影响', en: 'Impact' },
  { key: 'E', zh: '核验成熟', en: 'Evidence' },
  { key: 'T', zh: '近期可攻', en: 'Tractable' },
]

export function BattleRatingChip({ rating, showPower = true, compact = false }) {
  const info = battleRatingSummary(rating)
  if (!info) return null
  return (
    <span
      className={
        'battle-tier-chip battle-tier-' +
        info.rarity +
        (compact ? ' is-compact' : '') +
        (info.projected ? ' is-projected' : '')
      }
      title={info.title}
      data-battle-rarity={info.rarity}
    >
      <span className="battle-tier-code">{info.rarity}</span>
      {showPower && info.power !== null && <span className="battle-tier-power">{info.power}</span>}
    </span>
  )
}

export function BattleRatingPanel({ rating }) {
  const info = battleRatingSummary(rating)
  if (!info) return null
  const hasDims = Boolean(info.dims && DIM_META.every((d) => info.dims[d.key] !== null))
  return (
    <section
      className={'battle-panel battle-panel-' + info.rarity}
      aria-label={tr('五维战力与卡牌等级', 'Five-dimensional battle rating')}
    >
      <div className="battle-panel-head">
        <div className="battle-panel-lead">
          <BattleRatingChip rating={rating} showPower={false} />
          <strong className="battle-panel-power">
            {info.power !== null
              ? tr(`综合战力 ${info.power}`, `Battle power ${info.power}`)
              : info.label}
          </strong>
          {info.projected && (
            <span className="battle-panel-tag">
              {tr('攻克即解锁此卡', 'Unlocks on proof')}
            </span>
          )}
        </div>
        <span className="battle-panel-meta">
          {info.projected && info.livePower !== null && info.livePower !== info.power
            ? tr(`当前态 ${info.liveRarity} · ${info.livePower}`, `Live ${info.liveRarity} · ${info.livePower}`)
            : tr('五维战力评级 v1.1', '5D Battle Rubric v1.1')}
        </span>
      </div>
      {hasDims && (
        <div className="battle-dims-grid">
          {DIM_META.map((dim) => {
            const val = Math.max(0, Math.min(100, info.dims[dim.key]))
            return (
              <div className="battle-dim-cell" key={dim.key}>
                <div className="battle-dim-top">
                  <span className="battle-dim-key">{dim.key}</span>
                  <span className="battle-dim-name">{tr(dim.zh, dim.en)}</span>
                  <strong className="battle-dim-val">{val}</strong>
                </div>
                <span className="battle-dim-bar" aria-hidden="true">
                  <span className="battle-dim-fill" style={{ width: val + '%' }} />
                </span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
