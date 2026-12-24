import type { AppState, Plan } from '../types'
import { PLANS_KEY, STORAGE_KEY, defaultState, normalizeState } from './state'

function toB64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromB64Url(code: string): string {
  let s = code.replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  const bin = atob(s)
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

/** 紧凑分享载荷：角色只存 id，状态字段缩写 */
export function encodeSharePayload(name: string, s: AppState): string {
  const payload = {
    v: 1,
    n: name || '我的奇旅方案',
    k: s.knownMaxId,
    kt: s.knownTrial ?? [],
    o: Object.keys(s.owned).map((k) => {
      const id = +k
      return [id, s.owned[id].e, s.owned[id].s]
    }),
    t: s.teams.map((t) => t.slice(0, 4)),
    m: {
      nm: s.mode.name ?? '',
      be: s.mode.banEle,
      bp: s.mode.banPath,
      tr: s.mode.trial,
      pa: s.mode.passIds,
      lu: s.mode.luckyIds,
      as: s.mode.assist ? [s.mode.assist.id, s.mode.assist.e, s.mode.assist.s] : null,
    },
  }
  return toB64Url(JSON.stringify(payload))
}

export interface ShareData {
  name: string
  state: AppState
}

export function decodeSharePayload(code: string): ShareData {
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(fromB64Url(code)) as Record<string, unknown>
  } catch {
    throw new Error('分享链接无效或已损坏')
  }
  if (!obj || typeof obj !== 'object') throw new Error('分享链接无效或已损坏')

  const owned: Record<number, { e: number; s: number }> = {}
  if (Array.isArray(obj.o)) {
    ;(obj.o as unknown[]).forEach((row) => {
      if (!Array.isArray(row)) return
      const id = +row[0]
      owned[id] = { e: +row[1], s: +row[2] }
    })
  }
  const m = (obj.m && typeof obj.m === 'object' ? obj.m : {}) as Record<string, unknown>
  let assist: unknown = null
  if (Array.isArray(m.as)) {
    assist = { id: +m.as[0], e: +m.as[1], s: +m.as[2] }
  }
  const state = normalizeState({
    owned,
    teams: obj.t,
    knownMaxId: obj.k,
    knownTrial: obj.kt,
    mode: {
      name: m.nm,
      banEle: m.be,
      banPath: m.bp,
      trial: m.tr,
      passIds: m.pa,
      luckyIds: m.lu,
      assist,
    },
  })
  const name = typeof obj.n === 'string' && obj.n.trim() ? obj.n.trim() : '分享的方案'
  return { name, state }
}

export function buildShareUrl(name: string, s: AppState): string {
  const base = location.origin + location.pathname + location.search
  return `${base}#share=${encodeSharePayload(name, s)}`
}

export function shareCodeFromHash(hash: string): string | null {
  if (!hash.startsWith('#share=')) return null
  const code = hash.slice('#share='.length).split('&')[0]
  return code || null
}

export function loadPlans(): Plan[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PLANS_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((p) => p && typeof p === 'object' && typeof p.name === 'string' && typeof p.code === 'string')
      .map((p) => ({ name: p.name, code: p.code, time: String(p.time || '') }))
  } catch {
    return []
  }
}

export function savePlans(list: Plan[]): boolean {
  try {
    localStorage.setItem(PLANS_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

/**
 * 读取本机存档。首次进入（本机还没有任何存档）时恢复默认：返回默认状态（四星 / 常驻 / 开拓者已拥有，全部 0+0）
 * 并立即写入本机，避免「未保存的新手状态」在之后被当成已存在存档。
 */
export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return normalizeState(JSON.parse(raw))
  } catch {
    /* ignore corrupted storage */
  }
  const fresh = defaultState()
  saveState(fresh)
  return fresh
}

export function saveState(s: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
    return true
  } catch {
    return false
  }
}
