import { lang, strings } from './config.mjs'
import { closedClaimLabel } from './dom.mjs'

export function programOf(gap, programs = new Map()) {
  return (
    [gap.route_id, gap.track, gap.program].find((key) => programs.has(key)) ||
    gap.route_id ||
    gap.track ||
    'unclassified'
  )
}

export function assigned(gap) {
  return !gap.proved && Object.hasOwn(strings.assignments, gap.assignment)
}

export function gapStatus(gap) {
  if (gap.refutation) {
    const verified = gap.refutation.status === 'verified'
    const label =
      lang === 'zh' ? (verified ? '已证伪' : '反证待核验') : verified ? 'Refuted' : 'Refutation under review'
    return { label, kind: 'occupied', style: 'in-progress' }
  }
  if (gap.resolved && !gap.proved)
    return { label: lang === 'zh' ? '已解决' : 'Resolved', kind: 'verified', style: 'accepted' }
  if (gap.proved) return { label: strings.proved, kind: 'verified', style: 'accepted' }
  if (gap.claims_closed) return { label: closedClaimLabel(gap), kind: 'closed', style: '' }
  if (assigned(gap)) {
    return { label: strings.assignments[gap.assignment], kind: 'occupied', style: 'in-progress' }
  }
  return { label: strings.open, kind: 'available', style: '' }
}

export function canClaim(gap) {
  if (gap.claims_closed) return false
  if (gap.reward_pool?.closes_at) return Date.now() < gap.reward_pool.closes_at * 1000
  return !gap.refutation && !gap.proved && !gap.resolved && (!assigned(gap) || gap.parallel === true)
}

export function challengeOnlySummary(gap) {
  if (!gap?.challenge_only || gap.claims_closed) return null
  return {
    badge: lang === 'zh' ? '核心挑战' : 'Challenge',
    title:
      lang === 'zh' ? '核心开放难题 · 仅按 ID 主动挑战' : 'Open research challenge · claim explicitly by ID',
  }
}

export function hardFlagSummary(gap) {
  const hf = gap?.hard_flag
  if (!hf || typeof hf !== 'object') return null
  const pending = Boolean(hf.pending_review || hf.status === 'pending_review')
  const title =
    lang === 'zh'
      ? hf.label || (pending ? '超难题（待审核）' : '超难题')
      : hf.label_en || (pending ? 'Ultra-Hard (Pending Review)' : 'Ultra-Hard')
  const badge = lang === 'zh' ? '超难题' : 'Ultra-Hard'
  const pendingBadge = pending ? (lang === 'zh' ? '待审核' : 'Pending Review') : ''
  const reason = String(hf.reason_short || '').trim()
  const by = String(hf.flagged_by || '').trim()
  const model = String(hf.model || '').trim()
  const metaParts = []
  if (reason) metaParts.push(reason)
  if (by) metaParts.push('@' + by)
  if (model) metaParts.push(model)
  return {
    pending,
    title,
    badge,
    pendingBadge,
    reason,
    by,
    model,
    metaText: metaParts.join(' · '),
  }
}

export function canHardFlag(gap) {
  return Boolean(
    gap && !gap.hard_flag && !gap.proved && !gap.resolved && !gap.refutation && !gap.claims_closed,
  )
}

export const RATING_FEEDBACK_MAX_CHARS = 100

export const RATING_LABELS = {
  none: { zh: '暂无评价', en: 'No ratings yet' },
  well_reviewed: { zh: '评价颇多', en: 'Well Reviewed' },
  overwhelmingly_positive: { zh: '好评如潮', en: 'Overwhelmingly Positive' },
  mixed: { zh: '褒贬不一', en: 'Mixed' },
  overwhelmingly_negative: { zh: '差评如潮', en: 'Overwhelmingly Negative' },
}

export const RATING_LABEL_KEYS = [
  'overwhelmingly_positive',
  'well_reviewed',
  'mixed',
  'overwhelmingly_negative',
  'none',
]

export function normalizeFeedbackInput(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
}

export function feedbackCharLength(raw) {
  return Array.from(normalizeFeedbackInput(raw)).length
}

export function ratingSummaryBadge(gapOrSummary) {
  const summary =
    gapOrSummary && typeof gapOrSummary === 'object' && 'rating_summary' in gapOrSummary
      ? gapOrSummary.rating_summary
      : gapOrSummary
  const count = Number(summary?.rating_count || 0)
  const key =
    count > 0 && summary?.label_key && Object.hasOwn(RATING_LABELS, summary.label_key)
      ? summary.label_key
      : 'none'
  const fallback = RATING_LABELS[key]
  const label =
    lang === 'zh'
      ? (count > 0 && summary?.label_zh) || fallback.zh
      : (count > 0 && summary?.label_en) || fallback.en
  const parseFinite = (value) =>
    value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null
  const avgStars = count > 0 ? parseFinite(summary?.avg_stars) : null
  const humanCount = Number(summary?.human_count || 0)
  const aiCount = Number(summary?.ai_count || 0)
  const humanAvg = humanCount > 0 ? parseFinite(summary?.human_avg_stars) : null
  const aiAvg = aiCount > 0 ? parseFinite(summary?.ai_avg_stars) : null
  const shortText = avgStars !== null ? `★ ${avgStars.toFixed(1)} (${count})` : ''
  const parts = [label]
  if (avgStars !== null) {
    parts.push(
      lang === 'zh'
        ? `均分 ${avgStars.toFixed(2)} / 5（共 ${count} 条：人类 ${humanCount} · AI ${aiCount}）`
        : `Avg ${avgStars.toFixed(2)} / 5 (${count} total: ${humanCount} human · ${aiCount} AI)`,
    )
  }
  return {
    key,
    label,
    hasRatings: count > 0,
    count,
    avgStars,
    humanCount,
    aiCount,
    humanAvg,
    aiAvg,
    shortText,
    title: parts.join(' · '),
  }
}

export const BATTLE_RARITIES = ['UR', 'SSR', 'SR', 'R', 'N']

export const BATTLE_RARITY_LABELS = {
  UR: { zh: 'UR · 传世', en: 'UR · Ultra Rare' },
  SSR: { zh: 'SSR · 稀有', en: 'SSR · Super Special' },
  SR: { zh: 'SR · 精良', en: 'SR · Super Rare' },
  R: { zh: 'R · 常规', en: 'R · Rare' },
  N: { zh: 'N · 基础', en: 'N · Normal' },
}

export function battleRatingSummary(gapOrRating) {
  const raw =
    gapOrRating && typeof gapOrRating === 'object' && 'battle_rating' in gapOrRating
      ? gapOrRating.battle_rating
      : gapOrRating
  if (!raw || typeof raw !== 'object') return null
  const rarity = String(raw.rarity || '')
    .trim()
    .toUpperCase()
  if (!BATTLE_RARITIES.includes(rarity)) return null
  const toInt = (value) =>
    value != null &&
    value !== '' &&
    typeof value !== 'boolean' &&
    !Array.isArray(value) &&
    Number.isFinite(Number(value))
      ? Math.round(Number(value))
      : null
  const power = toInt(raw.power)
  const livePower = toInt(raw.live_power) ?? power
  const liveRarityRaw = String(raw.live_rarity || rarity)
    .trim()
    .toUpperCase()
  const liveRarity = BATTLE_RARITIES.includes(liveRarityRaw) ? liveRarityRaw : rarity
  const projected = Boolean(raw.projected)
  const rawDims = raw.dims && typeof raw.dims === 'object' ? raw.dims : null
  const dims = rawDims
    ? {
        M: toInt(rawDims.M),
        L: toInt(rawDims.L),
        I: toInt(rawDims.I),
        E: toInt(rawDims.E),
        T: toInt(rawDims.T),
      }
    : null
  const dimsText =
    dims && ['M', 'L', 'I', 'E', 'T'].every((k) => dims[k] !== null)
      ? `M ${dims.M} / L ${dims.L} / I ${dims.I} / E ${dims.E} / T ${dims.T}`
      : ''
  const label = BATTLE_RARITY_LABELS[rarity][lang] || rarity
  const powerPart = power !== null ? (lang === 'zh' ? `战力 ${power}` : `Power ${power}`) : ''
  let title
  if (projected) {
    title =
      lang === 'zh'
        ? `攻克可开 ${rarity} 卡${power !== null ? ` · 预计战力 ${power}` : ''}${livePower !== null && livePower !== power ? `（当前态 ${livePower}）` : ''}${dimsText ? ` · ${dimsText}` : ''}`
        : `Unlocks ${rarity} card${power !== null ? ` · Card power ${power}` : ''}${livePower !== null && livePower !== power ? ` (live ${livePower})` : ''}${dimsText ? ` · ${dimsText}` : ''}`
  } else {
    title =
      lang === 'zh'
        ? `${rarity} 级卡牌${powerPart ? ` · 综合${powerPart}` : ''}${dimsText ? ` · ${dimsText}` : ''}`
        : `${rarity} card${powerPart ? ` · ${powerPart}` : ''}${dimsText ? ` · ${dimsText}` : ''}`
  }
  return {
    rarity,
    power,
    liveRarity,
    livePower,
    projected,
    dims,
    label,
    shortText: power !== null ? `${rarity} ${power}` : rarity,
    title,
    ruleVersion: String(raw.rule_version || ''),
  }
}
