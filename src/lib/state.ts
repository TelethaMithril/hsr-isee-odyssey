import { BUILTIN_MAX_ID, CHARACTERS, ELEMENTS, PATHS, byId } from '../data/characters'
import { SCHEMA, TEAM_COUNT, TEAM_SIZE } from '../types'
import type { AppState, ModeRules, OwnedMap } from '../types'
import { cycleMode, emptyMode, ownDefault, sanitizeForms } from './rules'

export const STORAGE_KEY = 'hsr_journey_state_v1'
export const PLANS_KEY = 'hsr_journey_plans_v1'

function clampInt(v: unknown, lo: number, hi: number, def: number): number {
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  if (Number.isNaN(n)) return def
  return Math.min(hi, Math.max(lo, Math.trunc(n)))
}

export function currentMaxCharId(): number {
  return CHARACTERS.reduce((m, c) => Math.max(m, c.id), 0)
}

/**
 * 恢复默认时的拥有集合：四星、常驻、开拓者，以及**当期试用角色**（默认勾选为拥有，星魂 / 叠影仍为 0+0）。
 * 试用角色在名册里保持「试用」标记（按当期规则固定 0+0 显示），拥有后已上阵也不会被撤下。
 */
export function defaultOwned(): OwnedMap {
  const o: OwnedMap = {}
  CHARACTERS.forEach((c) => {
    if (c.permanent || c.rarity === 4) o[c.id] = ownDefault(c)
  })
  cycleMode().trial.forEach((id) => {
    if (byId(id) && !o[id]) o[id] = ownDefault(byId(id)!)
  })
  return o
}

/** 默认状态：四星、常驻、开拓者与当期试用默认拥有（全部 0+0），并预置当前周期规则（内置为 5.0） */
export function defaultState(): AppState {
  const mode = cycleMode()
  return {
    v: SCHEMA,
    owned: defaultOwned(),
    teams: Array.from({ length: TEAM_COUNT }, () => [] as number[]),
    mode,
    knownMaxId: currentMaxCharId(),
    // 恢复默认时当期试用角色已勾选，记下它们，之后手动取消勾选不会被自动加回
    knownTrial: [...mode.trial],
  }
}

function normOwned(raw: unknown): OwnedMap {
  const o: OwnedMap = {}
  if (!raw || typeof raw !== 'object') return o
  const src = raw as Record<string, unknown>
  Object.keys(src).forEach((k) => {
    const id = +k
    const c = byId(id)
    if (!c) return
    const v = src[k]
    if (v === true) {
      o[id] = ownDefault(c)
      return
    }
    if (!v || typeof v !== 'object') return
    const rec = v as Record<string, unknown>
    o[id] = { e: clampInt(rec.e, 0, 6, 0), s: clampInt(rec.s, 0, 5, 0) }
  })
  return o
}

const isEle = (v: unknown): boolean => typeof v === 'string' && ELEMENTS.includes(v)
const isPath = (v: unknown): boolean => typeof v === 'string' && PATHS.includes(v)

function normMode(raw: unknown): ModeRules {
  const m = emptyMode()
  if (!raw || typeof raw !== 'object') return m
  const src = raw as Record<string, unknown>
  if (typeof src.name === 'string') {
    const nm = src.name.trim().slice(0, 16)
    if (nm) m.name = nm
  }
  if (isEle(src.banEle)) m.banEle = src.banEle as string
  if (isPath(src.banPath)) m.banPath = src.banPath as string
  const ids = (a: unknown): number[] =>
    Array.isArray(a) ? [...new Set(a.map((x) => Number(x)).filter((id) => !!byId(id)))] : []
  m.trial = ids(src.trial)
  m.passIds = ids(src.passIds)
  m.luckyIds = ids(src.luckyIds)
  const a = src.assist as Record<string, unknown> | null
  const aid = a && typeof a === 'object' ? Number(a.id) : NaN
  if (a && typeof a === 'object' && byId(aid)) {
    m.assist = {
      id: aid,
      e: clampInt(a.e, 0, 6, 0),
      s: clampInt(a.s, 0, 5, 0),
    }
  }
  return m
}

function normTeams(raw: unknown): number[][] {
  const src = Array.isArray(raw) ? raw : []
  const out: number[][] = []
  for (let i = 0; i < TEAM_COUNT; i++) {
    const row = Array.isArray(src[i]) ? (src[i] as unknown[]) : []
    const t: number[] = []
    row.forEach((x) => {
      const id = Number(x)
      if (!byId(id) || t.length >= TEAM_SIZE || t.includes(id)) return
      t.push(id)
    })
    out.push(t)
  }
  return out
}

/**
 * 版本迁移（只处理带 state.v 且低于当前 SCHEMA 的旧存档 / 旧 JSON 导出；分享码与方案载荷不带 v，视为明确配置不迁移）：
 *   · v2 → v3：四星默认拥有 6+0 迁到 0+0；助战 6+5 迁到 0+0（当时全站默认 0+0）
 *   · v3 → v4：助战席位恢复默认 6+5；仍停在 0+0 的助战迁到 6+5
 */
function migrateLegacyDefaults(owned: OwnedMap, mode: ModeRules, fromVersion: number): void {
  if (fromVersion < 3) {
    Object.keys(owned).forEach((k) => {
      const id = +k
      const c = byId(id)
      const v = owned[id]
      if (c && c.rarity === 4 && v.e === 6 && v.s === 0) owned[id] = { e: 0, s: 0 }
    })
    if (mode.assist && mode.assist.e === 6 && mode.assist.s === 5) {
      mode.assist.e = 0
      mode.assist.s = 0
    }
  }
  // v4：助战席位恢复默认 6+5；上一版里停留 0+0（v3 默认）的助战视为未调整，直接给 6+5
  if (fromVersion < 4 && mode.assist && mode.assist.e === 0 && mode.assist.s === 0) {
    mode.assist.e = 6
    mode.assist.s = 5
  }
}

/**
 * 所有入口（存档 / 导入 / 方案 / 分享链接）统一先过这里：补默认、钳制越界、剔除未知与重复。
 * 名册同步相关：
 *   · knownMaxId 记录这份存档已经见过的最大角色 id；旧存档 / 旧分享码没有它时按内置最大 id（98）处理
 *   · 比 knownMaxId 更新的角色里，四星与常驻（permanent）自动并入「已拥有」并给默认星魂；
 *     用户手动取消拥有后 knownMaxId 不回退，因此不会被再次加回
 *   · 返回值的 knownMaxId 只增不减（避免旧缓存回退时重复触发自动并入）
 */
export function normalizeState(raw: unknown): AppState {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const owned = normOwned(src.owned)
  const mode = normMode(src.mode)
  const teams = normTeams(src.teams)

  // 旧版本存档 / 导出的 JSON 带 state.v（< 3）：把仍停留在旧默认值（四星 6+0、助战 6+5）的项迁到 0+0
  const legacyVersion = typeof src.v === 'number' && Number.isFinite(src.v) ? src.v : null
  if (legacyVersion !== null && legacyVersion < SCHEMA) migrateLegacyDefaults(owned, mode, legacyVersion)

  let prevKnown = BUILTIN_MAX_ID
  if (src.knownMaxId !== undefined && src.knownMaxId !== null) {
    const n = Number(src.knownMaxId)
    if (Number.isFinite(n)) prevKnown = Math.max(0, Math.trunc(n))
  }
  CHARACTERS.forEach((c) => {
    if (c.id > prevKnown && (c.rarity === 4 || c.permanent) && !owned[c.id]) owned[c.id] = ownDefault(c)
  })
  // 当期试用角色默认打勾（已勾选）：旧存档 / 旧分享码里没有勾选的试用角色自动补为拥有（0+0）；
  // 若手动取消过某试用角色的拥有，用 knownTrial 记住，后续加载不再加回。
  const prevTrial = Array.isArray(src.knownTrial) ? src.knownTrial.map((x) => Number(x)).filter((id) => !!byId(id)) : []
  const knownTrial = new Set<number>(prevTrial)
  mode.trial.forEach((id) => {
    if (owned[id]) return
    if (knownTrial.has(id)) return
    const c = byId(id)
    if (c) owned[id] = ownDefault(c)
    knownTrial.add(id)
  })

  sanitizeForms(teams)
  const usable = (id: number) => !!owned[id] || mode.trial.includes(id) || mode.assist?.id === id
  for (let i = 0; i < teams.length; i++) teams[i] = teams[i].filter(usable)
  return { v: SCHEMA, owned, teams, mode, knownMaxId: Math.max(prevKnown, currentMaxCharId()), knownTrial: [...knownTrial] }
}
