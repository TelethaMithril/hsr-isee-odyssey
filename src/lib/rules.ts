import { CHARACTERS, byId, rosterCycle } from '../data/characters'
import type { AppState, Character, EiTarget, EiValue, ModeRules } from '../types'

/** 所有角色录入 / 默认拥有时的初始配置：星魂 0、光锥叠影 0（未装备专属光锥） */
export function ownDefault(_c: Character) {
  return { e: 0, s: 0 }
}

export function formGroupOf(id: number): '开拓者' | '三月七' | null {
  const c = byId(id)
  if (!c) return null
  if (c.name.startsWith('开拓者')) return '开拓者'
  if (c.name.startsWith('三月七')) return '三月七'
  return null
}

export function isTrial(state: AppState, id: number) {
  return state.mode.trial.includes(id)
}
export function isPass(state: AppState, id: number) {
  return state.mode.passIds.includes(id)
}
export function isLucky(state: AppState, id: number) {
  return state.mode.luckyIds.includes(id)
}
export function isAssist(state: AppState, id: number) {
  return state.mode.assist?.id === id
}

export function assistInfo(state: AppState) {
  const a = state.mode.assist
  return a && byId(a.id) ? a : null
}

export function ownedOrTrial(state: AppState, id: number) {
  return !!state.owned[id] || isTrial(state, id) || isAssist(state, id)
}

/**
 * 角色在当前设定下的星魂 / 叠影：助战 > 已拥有 > 试用（固定 0+0）。
 * target 可显式指定读写来源：
 *   own    —— 名册卡片 / 自己的配置（已拥有时永远取自己，不受助战覆盖）
 *   assist —— 助战席位（正在助战时取助战配置）
 *   auto   —— 队伍格等场景按默认优先级（标有「助战」的格子取助战）
 */
export function eiOf(state: AppState, id: number, target: EiTarget = 'auto'): EiValue | null {
  const a = assistInfo(state)
  const own = state.owned[id]
  // auto / assist：正在助战时助战配置优先
  if (target !== 'own' && a && a.id === id) return { e: a.e, s: a.s, src: 'assist' }
  if (own) return { e: own.e, s: own.s, src: 'own' }
  // 指定 own 但未拥有（或调用方只传了 auto）：回退到助战配置
  if (a && a.id === id) return { e: a.e, s: a.s, src: 'assist' }
  if (isTrial(state, id)) return { e: 0, s: 0, src: 'trial' }
  return null
}

/**
 * 星穹名册卡片使用的数值：已拥有 → 永远显示自己的星魂叠影（即使同时被选进助战席位）；
 * 未拥有但当前是助战 → 显示助战配置；仅试用 → 0+0。
 */
export function rosterEiOf(state: AppState, id: number): EiValue | null {
  const own = state.owned[id]
  if (own) return { e: own.e, s: own.s, src: 'own' }
  const a = assistInfo(state)
  if (a && a.id === id) return { e: a.e, s: a.s, src: 'assist' }
  if (isTrial(state, id)) return { e: 0, s: 0, src: 'trial' }
  return null
}

/** 返回禁用原因文字，空串表示未禁用。畅行旅伴不受禁用影响 */
export function banHit(state: AppState, id: number): string {
  const c = byId(id)
  if (!c) return ''
  if (isPass(state, id)) return ''
  if (state.mode.banEle && c.element === state.mode.banEle) return `属性「${c.element}」`
  if (state.mode.banPath && c.path === state.mode.banPath) return `命途「${c.path}」`
  return ''
}

export function fieldedForm(state: AppState, group: string, exceptId: number): number | null {
  for (const team of state.teams) {
    for (const id of team) {
      if (id !== exceptId && formGroupOf(id) === group) return id
    }
  }
  return null
}

export function formBlocker(state: AppState, id: number): { group: string; name: string } | null {
  const group = formGroupOf(id)
  if (!group) return null
  const other = fieldedForm(state, group, id)
  if (other === null) return null
  return { group, name: byId(other)?.name ?? '' }
}

export interface BlockInfo {
  label: '本期禁用' | '不可上阵'
  kind: 'ban' | 'form'
  msg: string
}

/** 综合上阵校验：本期禁用 / 形态互斥 */
export function blockInfo(state: AppState, id: number): BlockInfo | null {
  const ban = banHit(state, id)
  if (ban) {
    return {
      label: '本期禁用',
      kind: 'ban',
      msg: `本期禁用了${ban}，该角色不可上阵（畅行旅伴除外）`,
    }
  }
  const fb = formBlocker(state, id)
  if (fb) {
    return {
      label: '不可上阵',
      kind: 'form',
      msg: `${fb.group}只能上阵一个形态，请先移除「${fb.name}」`,
    }
  }
  return null
}

export function fieldedSet(state: AppState): Set<number> {
  const s = new Set<number>()
  state.teams.forEach((t) => t.forEach((id) => s.add(id)))
  return s
}

export function totalFielded(state: AppState): number {
  return state.teams.reduce((a, t) => a + t.length, 0)
}

/** 同一角色的多个形态只算 1 个：开拓者各形态、三月七两种形态 */
export function identityOf(id: number): string {
  return formGroupOf(id) ?? `#${id}`
}

export function usableCount(state: AppState): number {
  const seen = new Set<string>()
  CHARACTERS.forEach((c) => {
    if (ownedOrTrial(state, c.id)) seen.add(identityOf(c.id))
  })
  return seen.size
}

/** 首次上线时间戳（毫秒）；缺失 / 非法按 0（最早）处理，保证排序稳定 */
export function releaseTs(c: Character): number {
  const t = c.released ? Date.parse(`${c.released}T00:00:00Z`) : NaN
  return Number.isNaN(t) ? 0 : t
}

/** 同一天 / 同时间戳的角色：五星在前，再按编号升序 */
function byReleaseDesc(a: Character, b: Character): number {
  const d = releaseTs(b) - releaseTs(a)
  if (d) return d
  return b.rarity - a.rarity || a.id - b.id
}

/** 当期被禁用：命中了禁用属性 / 命途，且不是畅行旅伴（禁用的吉运 / 试用仍算在「吉运·试用」最前档） */
export function isBanned(state: AppState, id: number): boolean {
  if (isFeatured(state, id)) return false
  if (isPass(state, id)) return false
  return !!banHit(state, id)
}

/** 「吉运 / 试用」：当期吉运或试用角色（包含已拥有者）——名册与助战列表里排最前 */
export function isFeatured(state: AppState, id: number): boolean {
  return isLucky(state, id) || isTrial(state, id)
}

/**
 * 名册 / 助战列表的展示顺序：
 *   0 吉运 / 试用角色（当期最优先，无论是否拥有、是否禁用）
 *   1 其他角色
 *   2 当期被禁用角色（属性 / 命途命中，且不是畅行旅伴）
 * 同一档内：按首次上线日期倒序（同一天五星在前、再按编号）。
 * 注意：畅行旅伴不受禁用影响，落在「其他角色」档；禁用的吉运 / 试用仍留在最前档。
 * ownedSnapshot 保留参数兼容（名册点击拥有时用快照，不因拥有状态改变排序）。
 */
export function sortForMode(state: AppState, list: Character[], ownedSnapshot?: ReadonlySet<number>): Character[] {
  void ownedSnapshot
  const rankOf = (id: number): number => {
    if (isFeatured(state, id)) return 0
    if (isBanned(state, id)) return 2
    return 1
  }
  return list.slice().sort((a, b) => {
    const r = rankOf(a.id) - rankOf(b.id)
    if (r) return r
    return byReleaseDesc(a, b)
  })
}

/** 助战选择列表：与名册同一套规则（吉运 / 试用最前、禁用最后、档内按上线日期倒序） */
export function sortForAssist(state: AppState, list: Character[]): Character[] {
  return sortForMode(state, list)
}

export function violationsOf(state: AppState): number[] {
  const res: number[] = []
  state.teams.forEach((t) => t.forEach((id) => { if (banHit(state, id)) res.push(id) }))
  return res
}

export function modeSummary(state: AppState): string {
  const S = state.mode
  const parts: string[] = []
  if (S.banEle || S.banPath) {
    parts.push(
      '禁用：' +
        [S.banEle ? `属性「${S.banEle}」` : '', S.banPath ? `命途「${S.banPath}」` : ''].filter(Boolean).join(' + '),
    )
  } else {
    parts.push('当前未启用禁用规则（全部角色可用）')
  }
  if (S.banEle || S.banPath) {
    const banned = CHARACTERS.filter((c) => banHit(state, c.id)).length
    parts.push(`本期禁用 ${banned} 名角色`)
  }
  return parts.join('　·　')
}

/** 仅保留首个出现形态，剔除重复形态（会修改传入数组） */
export function sanitizeForms(teams: number[][]): void {
  const seen = new Set<string>()
  teams.forEach((t) => {
    for (let i = t.length - 1; i >= 0; i--) {
      const g = formGroupOf(t[i])
      if (!g) continue
      if (seen.has(g)) t.splice(i, 1)
      else seen.add(g)
    }
  })
}

export function emptyMode(): ModeRules {
  return { name: '', banEle: '', banPath: '', trial: [], passIds: [], luckyIds: [], assist: null }
}

/** 当前生效周期的规则预设（内置 5.0 或远端名册下发；只含禁用、试用、畅行、吉运，不含助战） */
export function cycleMode(): ModeRules {
  return {
    name: rosterCycle.name,
    banEle: rosterCycle.banEle,
    banPath: rosterCycle.banPath,
    trial: [...rosterCycle.trial],
    passIds: [...rosterCycle.pass],
    luckyIds: [...rosterCycle.lucky],
    assist: null,
  }
}
