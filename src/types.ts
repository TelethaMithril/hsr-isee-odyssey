/** 内置基础命途 / 属性；运行时名册可在此基础上追加新命途与新属性 */
export const BASE_PATHS = ['毁灭', '巡猎', '智识', '同谐', '虚无', '存护', '丰饶', '记忆', '欢愉', '终末'] as const
export const BASE_ELEMENTS = ['物理', '火', '冰', '雷', '风', '量子', '虚数'] as const

/** 配队定位三分类（不是命途）：每个内置角色只有一个定位；缺数据时用空数组表示 */
export const ROLE_TAGS = ['输出', '辅助', '生存'] as const
export type RoleTag = (typeof ROLE_TAGS)[number]

/** 命途 / 属性名称在运行时由名册决定，类型放宽为 string，具体列表见 data/characters.ts 的 PATHS / ELEMENTS */
export type PathName = string
export type ElementName = string

export interface Character {
  id: number
  name: string
  rarity: 4 | 5
  path: PathName
  element: ElementName
  img: string
  /** 常驻五星 / 开拓者：默认视为已拥有 */
  permanent?: boolean
  /** 首次上线日期 YYYY-MM-DD（内置角色来自 data/characters.ts，远端名册可覆盖） */
  released?: string
}

export interface OwnedEntry {
  e: number
  s: number
}

export type OwnedMap = Record<number, OwnedEntry>

export type Assist = { id: number; e: number; s: number }

export interface ModeRules {
  /** 自定义规则名；为空 / 缺省时按当前周期官方名展示 */
  name?: string
  banEle: ElementName | ''
  banPath: PathName | ''
  trial: number[]
  passIds: number[]
  luckyIds: number[]
  assist: Assist | null
}

export interface AppState {
  v: number
  owned: OwnedMap
  teams: number[][]
  mode: ModeRules
  /**
   * 已为这份存档同步过的最大角色 id（含自动并入默认拥有的新角色）。
   * 作用类似参考站的 charMax：远端名册新增角色时，只把 id 大于它的四星 / 常驻自动设为拥有，
   * 避免用户手动取消拥有后被再次加回。旧存档 / 旧分享码没有该字段时按内置最大 id（98）处理。
   */
  knownMaxId: number
  /** 已经被自动勾选过（恢复默认 / 首次进入 / 名册同步）的试用角色 id；手动取消后不再自动加回 */
  knownTrial?: number[]
}

export type ValueSource = 'assist' | 'own' | 'trial'

/** 编辑星魂叠影时的取值来源：auto = 助战 > 已拥有 > 试用；own = 名册里自己的配置；assist = 助战席位的配置 */
export type EiTarget = 'auto' | 'own' | 'assist'

export interface EiValue {
  e: number
  s: number
  src: ValueSource
}

export interface Plan {
  name: string
  code: string
  time: string
}

export const SCHEMA = 4
export const TEAM_COUNT = 8
export const TEAM_SIZE = 4
export const SLOTS = TEAM_COUNT * TEAM_SIZE
/** 星途进度：已上阵达到 24 位即可发车；仍可继续编入到 32 位。 */
export const DEPARTURE_AT = 24
/** 24 位起获得首次吉星赐福，之后每额外编入 4 位 +1，32 位封顶 3 次。 */
export const BLESSING_START = 24
export const BLESSING_STEP = 4
export const MAX_BLESSINGS = 1 + Math.floor((SLOTS - BLESSING_START) / BLESSING_STEP)

/** 已上阵人数对应的吉星赐福次数：24–27 位 1 次，28–31 位 2 次，32 位 3 次（未满 24 位为 0 次）。 */
export function blessingCountAt(fielded: number): number {
  if (fielded < BLESSING_START) return 0
  return Math.min(MAX_BLESSINGS, 1 + Math.floor((fielded - BLESSING_START) / BLESSING_STEP))
}
