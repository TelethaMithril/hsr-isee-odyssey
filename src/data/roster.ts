import { reactive } from 'vue'
import {
  BUILTIN_CHARACTERS,
  BUILTIN_CYCLE,
  BUILTIN_ELEMENT_COLORS,
  BUILTIN_PATH_COLORS,
  CHARACTERS,
  CHAR_BY_ID,
  ELEMENTS,
  ELEMENT_COLORS,
  PATHS,
  PATH_COLORS,
  fallbackTone,
  resolveNamesToIds,
  rosterCycle,
} from './characters'
import type { CycleState } from './characters'
import type { Character } from '../types'
import { BASE_ELEMENTS, BASE_PATHS } from '../types'

export const ROSTER_CACHE_KEY = 'hsr_journey_roster_cache_v1'

const FETCH_TIMEOUT = 5000
const MAX_CHARS = 500
const MAX_LIST = 200

/* ---------- 远端 roster.json 格式 ---------- */
export interface RemoteCycle {
  name?: string
  banEle?: string
  banPath?: string
  trial?: (number | string)[]
  pass?: (number | string)[]
  lucky?: (number | string)[]
}

export interface RemoteRoster {
  /** 必填，非负整数；内容有变化时必须递增 */
  version: number
  updatedAt?: string
  /** 新增或覆盖的角色（也可下发完整名单）；与服务端内置底表按 id 合并 */
  characters?: Character[]
  /** 新命途 / 新属性（追加到内置列表之后） */
  paths?: string[]
  elements?: string[]
  pathColors?: Record<string, string>
  elementColors?: Record<string, string>
  /** 本期规则；不传则沿用内置 5.0 规则 */
  cycle?: RemoteCycle
}

export type RosterSource = 'builtin' | 'cache' | 'remote'

export const rosterMeta = reactive({
  version: 0,
  source: 'builtin' as RosterSource,
  count: CHARACTERS.length,
  cycleName: rosterCycle.name,
  updatedAt: '',
  checkedAt: 0,
  checking: false,
  error: '',
})

/* ---------- 校验（失败一律回退，不带病应用） ---------- */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)

type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string }

function parseCharacter(raw: unknown, index: number): ParseResult<Character> {
  const at = `characters[${index}]`
  if (!isObj(raw)) return { ok: false, error: `${at} 必须是对象` }
  const id = Number(raw.id)
  if (!Number.isInteger(id) || id < 0 || id > 999999) return { ok: false, error: `${at}.id 必须是非负整数` }
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!name || name.length > 40) return { ok: false, error: `${at}.name 不能为空且不超过 40 字` }
  const rarity = Number(raw.rarity)
  if (rarity !== 4 && rarity !== 5) return { ok: false, error: `${at}.rarity 只能是 4 或 5` }
  const path = typeof raw.path === 'string' ? raw.path.trim() : ''
  if (!path || path.length > 16) return { ok: false, error: `${at}.path 不能为空且不超过 16 字` }
  const element = typeof raw.element === 'string' ? raw.element.trim() : ''
  if (!element || element.length > 16) return { ok: false, error: `${at}.element 不能为空且不超过 16 字` }
  let img = `/avatars/${id}.png`
  if (raw.img !== undefined && raw.img !== null && raw.img !== '') {
    const s = typeof raw.img === 'string' ? raw.img.trim() : ''
    if (!s || s.length > 400 || !(s.startsWith('/') || s.startsWith('http://') || s.startsWith('https://'))) {
      return { ok: false, error: `${at}.img 只能是以 / 或 http(s):// 开头的地址` }
    }
    img = s
  }
  const char: Character = { id, name, rarity: rarity as 4 | 5, path, element, img }
  if (raw.permanent === true) char.permanent = true
  if (raw.released !== undefined && raw.released !== null && raw.released !== '') {
    const s = typeof raw.released === 'string' ? raw.released.trim() : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false, error: `${at}.released 必须是 YYYY-MM-DD` }
    char.released = s
  }
  return { ok: true, data: char }
}

function parseNameList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: string[] = []
  for (const x of raw.slice(0, MAX_LIST)) {
    if (typeof x !== 'string') continue
    const s = x.trim()
    if (s && s.length <= 16 && !out.includes(s)) out.push(s)
  }
  return out
}

function parseColorMap(raw: unknown): Record<string, string> | undefined {
  if (!isObj(raw)) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw).slice(0, MAX_LIST)) {
    if (k && k.length <= 16 && isHex(v)) out[k] = v
  }
  return out
}

function parseCycleKeys(raw: unknown): (number | string)[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) return []
  const out: (number | string)[] = []
  for (const x of raw.slice(0, MAX_LIST)) {
    if (typeof x === 'number' && Number.isInteger(x) && x >= 0) out.push(x)
    else if (typeof x === 'string') {
      const s = x.trim()
      if (s && s.length <= 40) out.push(s)
    }
  }
  return out
}

export function parseRemoteRoster(raw: unknown): ParseResult<RemoteRoster> {
  if (!isObj(raw)) return { ok: false, error: '名册文件不是 JSON 对象' }
  const version = Number(raw.version)
  if (!Number.isInteger(version) || version < 0) return { ok: false, error: '缺少有效的 version（非负整数）' }
  const out: RemoteRoster = { version }
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) out.updatedAt = raw.updatedAt.trim().slice(0, 40)

  if (raw.characters !== undefined) {
    if (!Array.isArray(raw.characters)) return { ok: false, error: 'characters 必须是数组' }
    if (raw.characters.length > MAX_CHARS) return { ok: false, error: `characters 不能超过 ${MAX_CHARS} 条` }
    const seen = new Set<number>()
    const chars: Character[] = []
    for (let i = 0; i < raw.characters.length; i++) {
      const r = parseCharacter(raw.characters[i], i)
      if (!r.ok) return r
      if (seen.has(r.data.id)) return { ok: false, error: `characters 中 id ${r.data.id} 重复` }
      seen.add(r.data.id)
      chars.push(r.data)
    }
    out.characters = chars
  }

  const paths = parseNameList(raw.paths)
  if (paths) out.paths = paths
  const elements = parseNameList(raw.elements)
  if (elements) out.elements = elements
  const pathColors = parseColorMap(raw.pathColors)
  if (pathColors) out.pathColors = pathColors
  const elementColors = parseColorMap(raw.elementColors)
  if (elementColors) out.elementColors = elementColors

  if (raw.cycle !== undefined) {
    if (!isObj(raw.cycle)) return { ok: false, error: 'cycle 必须是对象' }
    const c = raw.cycle
    const rc: RemoteCycle = {}
    if (typeof c.name === 'string' && c.name.trim()) rc.name = c.name.trim().slice(0, 24)
    for (const key of ['banEle', 'banPath'] as const) {
      if (typeof c[key] === 'string') {
        const s = (c[key] as string).trim()
        if (s.length > 16) return { ok: false, error: `cycle.${key} 过长` }
        rc[key] = s
      }
    }
    const trial = parseCycleKeys(c.trial)
    if (trial) rc.trial = trial
    const pass = parseCycleKeys(c.pass)
    if (pass) rc.pass = pass
    const lucky = parseCycleKeys(c.lucky)
    if (lucky) rc.lucky = lucky
    out.cycle = rc
  }

  return { ok: true, data: out }
}

/* ---------- 合并并原地更新响应式数据 ---------- */
function replaceRecord(target: Record<string, string>, next: Record<string, string>) {
  for (const k of Object.keys(target)) delete target[k]
  for (const [k, v] of Object.entries(next)) target[k] = v
}

function uniqueAppend(base: readonly string[], extra: string[], fromChars: string[]): string[] {
  const out: string[] = []
  const push = (s: string) => {
    const v = s.trim()
    if (v && !out.includes(v)) out.push(v)
  }
  base.forEach(push)
  extra.forEach(push)
  fromChars.forEach(push)
  return out
}

function resolveCycle(remote: RemoteCycle | undefined, merged: Character[], allPaths: string[], allElements: string[]): CycleState {
  if (!remote) {
    return {
      name: BUILTIN_CYCLE.name,
      banEle: BUILTIN_CYCLE.banEle,
      banPath: BUILTIN_CYCLE.banPath,
      trial: [...BUILTIN_CYCLE.trial],
      pass: [...BUILTIN_CYCLE.pass],
      lucky: [...BUILTIN_CYCLE.lucky],
    }
  }
  const valid = new Set(merged.map((c) => c.id))
  const resolve = (arr: (number | string)[] | undefined): number[] => {
    const out: number[] = []
    for (const x of arr ?? []) {
      const id = typeof x === 'number' ? x : resolveNamesToIds([x], merged)[0]
      if (id !== undefined && valid.has(id) && !out.includes(id)) out.push(id)
    }
    return out
  }
  const banEle = remote.banEle && allElements.includes(remote.banEle) ? remote.banEle : ''
  const banPath = remote.banPath && allPaths.includes(remote.banPath) ? remote.banPath : ''
  return {
    name: remote.name?.trim() || '本期规则',
    banEle,
    banPath,
    trial: resolve(remote.trial),
    pass: resolve(remote.pass),
    lucky: resolve(remote.lucky),
  }
}

const BUILTIN_MAP = new Map(BUILTIN_CHARACTERS.map((c) => [c.id, c] as const))

function sameCharacter(a: Character, b: Character): boolean {
  return (
    a.name === b.name &&
    a.rarity === b.rarity &&
    a.path === b.path &&
    a.element === b.element &&
    a.img === b.img &&
    !!a.permanent === !!b.permanent &&
    (a.released ?? '') === (b.released ?? '')
  )
}

/** 相对内置底表新增或被修改过的角色（远端差异） */
function isRemoteExtra(c: Character): boolean {
  const base = BUILTIN_MAP.get(c.id)
  return !base || !sameCharacter(base, c)
}

/**
 * 以「内置底表 + 已同步的远端差异 + 本次远端数据」为基准重建所有响应式容器。
 * 名册是累积的：之前版本同步过、本次文件没提到的远端角色继续保留，
 * 避免新版 roster.json 漏写旧角色时角色被意外下架；同一 id 以本次数据为准。
 */
export function applyRemoteRoster(data: RemoteRoster, source: RosterSource): void {
  const map = new Map<number, Character>()
  BUILTIN_CHARACTERS.forEach((c) => map.set(c.id, { ...c }))
  const mentioned = new Set((data.characters ?? []).map((c) => c.id))
  CHARACTERS.forEach((c) => {
    if (!mentioned.has(c.id) && isRemoteExtra(c)) map.set(c.id, { ...c })
  })
  ;(data.characters ?? []).forEach((c) => map.set(c.id, { ...c }))
  const merged = [...map.values()].sort((a, b) => a.id - b.id)

  const allPaths = uniqueAppend(BASE_PATHS, data.paths ?? [], merged.map((c) => c.path))
  const allElements = uniqueAppend(BASE_ELEMENTS, data.elements ?? [], merged.map((c) => c.element))

  const pathColors: Record<string, string> = {}
  allPaths.forEach((p) => {
    pathColors[p] = isHex(data.pathColors?.[p]) ? data.pathColors![p] : (BUILTIN_PATH_COLORS[p] ?? fallbackTone(p))
  })
  const elementColors: Record<string, string> = {}
  allElements.forEach((el) => {
    elementColors[el] = isHex(data.elementColors?.[el]) ? data.elementColors![el] : (BUILTIN_ELEMENT_COLORS[el] ?? fallbackTone(el))
  })

  const cycle = resolveCycle(data.cycle, merged, allPaths, allElements)

  CHARACTERS.splice(0, CHARACTERS.length, ...merged)
  const idMap = CHAR_BY_ID as unknown as Record<string, Character>
  for (const k of Object.keys(idMap)) delete idMap[k]
  merged.forEach((c) => {
    CHAR_BY_ID[c.id] = c
  })
  PATHS.splice(0, PATHS.length, ...allPaths)
  ELEMENTS.splice(0, ELEMENTS.length, ...allElements)
  replaceRecord(PATH_COLORS, pathColors)
  replaceRecord(ELEMENT_COLORS, elementColors)

  rosterCycle.name = cycle.name
  rosterCycle.banEle = cycle.banEle
  rosterCycle.banPath = cycle.banPath
  rosterCycle.trial = cycle.trial
  rosterCycle.pass = cycle.pass
  rosterCycle.lucky = cycle.lucky

  rosterMeta.version = data.version
  rosterMeta.source = source
  rosterMeta.count = merged.length
  rosterMeta.cycleName = cycle.name
  rosterMeta.updatedAt = data.updatedAt ?? ''
  rosterMeta.error = ''
}

/* ---------- 地址 / 缓存 / 拉取 ---------- */
export function resolveRosterUrl(): string {
  const w = window as unknown as { __HSR_ROSTER_URL__?: unknown }
  if (typeof w.__HSR_ROSTER_URL__ === 'string' && w.__HSR_ROSTER_URL__.trim()) return w.__HSR_ROSTER_URL__.trim()
  const meta = document.querySelector('meta[name="roster-url"]')?.getAttribute('content')?.trim()
  if (meta) return meta
  const env = (import.meta.env.VITE_ROSTER_URL as string | undefined)?.trim()
  if (env) return env
  return '/roster.json'
}

interface RosterCache {
  url: string
  savedAt: number
  data: RemoteRoster
}

function readCache(url: string): RemoteRoster | null {
  try {
    const raw = localStorage.getItem(ROSTER_CACHE_KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as Partial<RosterCache>
    if (!c || c.url !== url || !c.data) return null
    const parsed = parseRemoteRoster(c.data)
    return parsed.ok ? parsed.data : null
  } catch {
    return null
  }
}

function writeCache(url: string, data: RemoteRoster) {
  // 缓存写入「合并后的有效远端差异」，下次启动只靠这一份缓存也能完整还原
  const extras = CHARACTERS.filter(isRemoteExtra).map((c) => ({ ...c }))
  const snapshot: RemoteRoster = { ...data, characters: extras }
  try {
    localStorage.setItem(ROSTER_CACHE_KEY, JSON.stringify({ url, savedAt: Date.now(), data: snapshot } satisfies RosterCache))
  } catch {
    /* 空间不足或存储被禁用时忽略，内存里的数据仍然有效 */
  }
}

/** 启动时同步执行：只读本地缓存（不联网），让首屏直接用上次同步到的名册 */
export function bootstrapRosterFromCache(): void {
  const url = resolveRosterUrl()
  const cached = readCache(url)
  if (cached) applyRemoteRoster(cached, 'cache')
}

type FetchResult = { ok: true; data: RemoteRoster } | { ok: false; error: string }

async function fetchRemote(url: string): Promise<FetchResult> {
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), FETCH_TIMEOUT)
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    let raw: unknown
    try {
      raw = await res.json()
    } catch {
      return { ok: false, error: '返回内容不是有效 JSON' }
    }
    const parsed = parseRemoteRoster(raw)
    return parsed.ok ? { ok: true, data: parsed.data } : { ok: false, error: parsed.error }
  } catch (err) {
    return { ok: false, error: (err as Error)?.name === 'AbortError' ? '请求超时' : '网络不可用' }
  } finally {
    window.clearTimeout(timer)
  }
}

export interface RefreshResult {
  updated: boolean
  added: number
  error: string
  version: number
}

/**
 * 在线检查并应用新名册。
 * 规则：服务端 version 更高 → 应用并写入缓存；version 相同 → 视为已是最新（改内容必须递增 version）；
 * 服务端版本更低（例如缓存来自更新的版本）→ 忽略，不回退；请求失败 → 保留当前数据并记录 error。
 */
export async function refreshRoster(): Promise<RefreshResult> {
  const url = resolveRosterUrl()
  if (rosterMeta.checking) return { updated: false, added: 0, error: '', version: rosterMeta.version }
  const beforeVersion = rosterMeta.version
  const beforeCount = rosterMeta.count
  rosterMeta.checking = true
  const res = await fetchRemote(url)
  rosterMeta.checking = false
  rosterMeta.checkedAt = Date.now()

  if (!res.ok) {
    rosterMeta.error = res.error
    return { updated: false, added: 0, error: res.error, version: beforeVersion }
  }
  const data = res.data
  // 服务端比本地缓存还旧：不回退，也不把来源标成“已在线同步”
  if (data.version < beforeVersion) {
    rosterMeta.error = ''
    return { updated: false, added: 0, error: '', version: beforeVersion }
  }
  if (data.version === beforeVersion) {
    rosterMeta.error = ''
    if (rosterMeta.source === 'cache') rosterMeta.source = 'remote'
    return { updated: false, added: 0, error: '', version: beforeVersion }
  }
  applyRemoteRoster(data, 'remote')
  writeCache(url, data)
  return { updated: true, added: Math.max(0, rosterMeta.count - beforeCount), error: '', version: rosterMeta.version }
}
