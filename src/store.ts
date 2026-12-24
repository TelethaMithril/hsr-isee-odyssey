import { reactive, ref, watch } from 'vue'
import { CHARACTERS, byId, rosterCycle } from './data/characters'
import { refreshRoster, rosterMeta } from './data/roster'
import { registerDropHandler } from './composables/useDrag'
import type { DragPayload, DropTarget } from './composables/useDrag'
import { askConfirm, toast } from './composables/useFeedback'
import {
  banHit,
  blockInfo,
  eiOf,
  cycleMode,
  emptyMode,
  formGroupOf,
  isAssist,
  isTrial,
  ownedOrTrial,
  ownDefault,
  sanitizeForms,
} from './lib/rules'
import { defaultOwned, defaultState, normalizeState } from './lib/state'
import { decodeSharePayload, encodeSharePayload, loadPlans, loadState, savePlans, saveState } from './lib/storage'
import { TEAM_COUNT } from './types'
import type { AppState, EiTarget, ElementName, PathName, Plan } from './types'

export const state = reactive<AppState>(loadState())
export const plans = ref<Plan[]>(loadPlans())

export type PickerMode = 'slot' | 'team' | 'assist'

export interface PickerState {
  open: boolean
  mode: PickerMode
  ti: number
  si: number
  initial: number[]
}

export const ui = reactive({
  picker: { open: false, mode: 'slot', ti: 0, si: 0, initial: [] } as PickerState,
  eiId: null as number | null,
  eiTarget: 'auto' as EiTarget,
  ruleBuilderOpen: false,
  plansOpen: false,
  ocrOpen: false,
  /** 星穹名册的筛选区是否展开（收起时只留搜索框，减少视觉干扰） */
  poolFiltersOpen: true,
})

watch(
  state,
  () => {
    if (!saveState(state)) toast('本地存储写入失败：浏览器可能禁用了存储，或空间已满', 'error')
  },
  { deep: true },
)

export function replaceState(next: AppState) {
  state.v = next.v
  state.owned = next.owned
  state.teams = next.teams
  state.mode = next.mode
  state.knownMaxId = next.knownMaxId
  state.knownTrial = next.knownTrial
}

/* ---------- 拥有 / 星魂叠影 ---------- */

export function removeFromTeams(id: number) {
  state.teams.forEach((t) => {
    const i = t.indexOf(id)
    if (i >= 0) t.splice(i, 1)
  })
}

export function toggleOwn(id: number) {
  const c = byId(id)
  if (!c) return
  if (state.owned[id]) {
    delete state.owned[id]
    if (isTrial(state, id)) {
      // 试用角色默认打勾：记下「已勾选过」，手动取消后刷新不会再次自动勾上；仍是本期试用，仍可上阵
      const seen = Array.isArray(state.knownTrial) ? state.knownTrial : []
      if (!seen.includes(id)) state.knownTrial = [...seen, id]
      toast(`已取消勾选「${c.name}」（本期试用，仍可上阵）`)
    } else {
      if (state.mode.assist?.id !== id) removeFromTeams(id)
      toast(`已取消拥有「${c.name}」`)
    }
  } else {
    state.owned[id] = ownDefault(c)
    toast(`已拥有「${c.name}」 ${state.owned[id].e}+${state.owned[id].s}`, 'ok')
  }
}

export function batchOwn(kind: 'default' | 'all' | 'none') {
  if (kind === 'all') {
    CHARACTERS.forEach((c) => {
      state.owned[c.id] = ownDefault(c)
    })
  } else if (kind === 'none') {
    state.owned = {}
  } else {
    state.owned = defaultOwned()
  }
  state.teams.forEach((t) => {
    for (let i = t.length - 1; i >= 0; i--) {
      const id = t[i]
      if (!state.owned[id] && !isTrial(state, id) && state.mode.assist?.id !== id) t.splice(i, 1)
    }
  })
  const msg =
    kind === 'all'
      ? '已将全部角色设为拥有'
      : kind === 'none'
        ? '已清空拥有角色'
        : `已恢复默认拥有角色（含当期试用）`
  toast(msg, 'ok')
}

export interface OcrImportItem {
  cid: number
  e: number
  s: number
}

/**
 * 截图识别导入：
 *   merge   —— 只添加 / 更新截图里识别到的角色（星魂、光锥叠影都取清单值），其余持有、规则与队伍不变
 *   replace —— 先清空持有，再按截图重建（星魂、叠影取清单值）；不再可用的已上阵角色会被撤下
 */
export function applyOcrImport(items: OcrImportItem[], mode: 'merge' | 'replace') {
  const valid = items.filter((it) => !!byId(it.cid))
  if (!valid.length) {
    toast('没有可导入的角色', 'error')
    return
  }
  if (mode === 'replace') state.owned = {}
  valid.forEach((it) => {
    state.owned[it.cid] = {
      e: Math.min(6, Math.max(0, Math.round(it.e))),
      s: Math.min(5, Math.max(0, Math.round(it.s))),
    }
  })
  // 覆盖导入后，移除队伍里已不可用的角色（仍为试用 / 助战的保留）
  state.teams.forEach((t) => {
    for (let i = t.length - 1; i >= 0; i--) {
      const id = t[i]
      if (!state.owned[id] && !isTrial(state, id) && state.mode.assist?.id !== id) t.splice(i, 1)
    }
  })
  toast(
    mode === 'replace'
      ? `已覆盖导入 ${valid.length} 名角色的持有、星魂与光锥叠影`
      : `已合并导入 ${valid.length} 名角色的星魂与光锥叠影`,
    'ok',
  )
}

/**
 * 打开星魂与光锥编辑器。
 * target：auto = 助战 > 自己的 > 试用；own = 名册里自己的配置；assist = 助战席位的配置。
 */
export function openEi(id: number, target: EiTarget = 'auto') {
  if (!byId(id) || !eiOf(state, id, target)) {
    toast('该角色当前不可用，无法调整星魂与光锥', 'error')
    return
  }
  ui.eiTarget = target
  ui.eiId = id
}

export function closeEi() {
  ui.eiId = null
  ui.eiTarget = 'auto'
}

export function setEi(id: number, e: number, s: number, target: EiTarget = 'auto'): boolean {
  const c = byId(id)
  const info = eiOf(state, id, target)
  if (!c || !info) return false
  if (info.src === 'trial') {
    toast(`「${c.name}」是本期试用角色，固定 0+0，无法调整星魂与光锥`, 'error')
    return false
  }
  const ce = Math.min(6, Math.max(0, Math.round(e)))
  const cs = Math.min(5, Math.max(0, Math.round(s)))
  if (info.src === 'assist' && state.mode.assist) {
    state.mode.assist.e = ce
    state.mode.assist.s = cs
  } else if (state.owned[id]) {
    state.owned[id].e = ce
    state.owned[id].s = cs
  } else {
    return false
  }
  ui.eiId = null
  ui.eiTarget = 'auto'
  if (info.src === 'assist') {
    toast(`「${c.name}」助战配置已设为 ${ce}+${cs}`, 'ok')
  } else if (isAssist(state, id)) {
    toast(`「${c.name}」自己的配置已设为 ${ce}+${cs}，助战席位不受影响`, 'ok')
  } else {
    toast(`「${c.name}」已设为 ${ce}+${cs}`, 'ok')
  }
  return true
}

/* ---------- 本期规则 ---------- */

export function applyCyclePreset() {
  state.mode = { ...cycleMode(), assist: state.mode.assist }
  toast(`已套用「${rosterCycle.name}」`, 'ok')
}

/* ---------- 角色名册在线同步 ---------- */

/** 名册变化后重新规范化当前状态：新四星 / 常驻自动并入拥有，原有持有、队伍与规则保持不变 */
export function reconcileWithRoster() {
  replaceState(normalizeState(state))
}

function sameIdSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(b)
  return a.every((x) => set.has(x))
}

/** 当前规则是否正好是「当期预设」（不含助战）——只有这类规则会跟着名册切到新一期 */
function modeFollowsCycle(): boolean {
  const m = state.mode
  const c = rosterCycle
  return (
    (!m.name || m.name === c.name) &&
    m.banEle === c.banEle &&
    m.banPath === c.banPath &&
    sameIdSet(m.trial, c.trial) &&
    sameIdSet(m.passIds, c.pass) &&
    sameIdSet(m.luckyIds, c.lucky)
  )
}

/**
 * 在线检查名册更新并应用到当前状态。
 * silent = true 用于启动 / 后台轮询：没有更新或检查失败时保持安静；有更新时仍会提示。
 * 若玩家当前用的正是旧一期预设规则，会跟着切到新一期（助战保留）；自定义过规则的不动。
 */
export async function refreshRosterAndState(silent = false) {
  const initialCheck = rosterMeta.checkedAt === 0
  const followsCycle = modeFollowsCycle()
  const res = await refreshRoster()
  if (res.updated) {
    reconcileWithRoster()
    if (followsCycle) state.mode = { ...cycleMode(), assist: state.mode.assist }
    if (res.added > 0) toast(`角色数据已更新至 v${res.version}，新增 ${res.added} 名角色`, 'ok')
    else if (!silent || !initialCheck) toast(`角色数据已更新至 v${res.version}`, 'ok')
  } else if (!silent) {
    if (res.error) toast(`检查更新失败：${res.error}`, 'error')
    else toast('角色数据已是最新', 'ok')
  }
}

export function clearRules() {
  state.mode = { ...emptyMode(), assist: state.mode.assist }
  toast('已清除本期规则，全部角色可用')
}

export function openRuleBuilder() {
  ui.ruleBuilderOpen = true
}

export function applyCustomRule(draft: {
  name: string
  banEle: ElementName | ''
  banPath: PathName | ''
  passIds: number[]
  luckyIds: number[]
  trialIds: number[]
}) {
  const pass = [...new Set(draft.passIds.filter((id) => !!byId(id)))]
  const passSet = new Set(pass)
  // 吉运 / 试用只从未被禁用的角色中生效（命中禁用属性 / 命途且不在畅行名单里的会被剔除）
  const unbanned = (id: number): boolean => {
    const c = byId(id)
    if (!c) return false
    if (passSet.has(id)) return true
    return !((draft.banEle && c.element === draft.banEle) || (draft.banPath && c.path === draft.banPath))
  }
  const lucky = [...new Set(draft.luckyIds)].filter(unbanned)
  const trial = [...new Set(draft.trialIds)].filter(unbanned).slice(0, 4)
  const ruleName = draft.name.trim().slice(0, 16) || rosterCycle.name
  state.mode.name = ruleName
  state.mode.banEle = draft.banEle
  state.mode.banPath = draft.banPath
  state.mode.passIds = pass
  state.mode.trial = trial
  state.mode.luckyIds = lucky
  ui.ruleBuilderOpen = false
  const bits = [draft.banEle ? `属性「${draft.banEle}」` : '', draft.banPath ? `命途「${draft.banPath}」` : ''].filter(Boolean)
  toast(
    `已应用「${ruleName}」：${bits.length ? '禁用 ' + bits.join(' + ') : '不禁用'}${pass.length ? ` · 畅行 ${pass.length} 名` : ''}${
      lucky.length ? ` · 吉运 ${lucky.length} 名` : ''
    }${trial.length ? ` · 试用 ${trial.length} 名` : ''}`,
    'ok',
  )
}

/* ---------- 助战 ---------- */

export function chooseAssist(id: number): boolean {
  const c = byId(id)
  if (!c) return false
  const ban = banHit(state, id)
  if (ban) {
    toast(`本期禁用了${ban}，该角色不可助战（畅行旅伴除外）`, 'error')
    return false
  }
  const old = state.mode.assist
  if (old && old.id !== id && !state.owned[old.id] && !isTrial(state, old.id)) removeFromTeams(old.id)
  state.mode.assist = { id, e: 6, s: 5 }
  ui.picker.open = false
  toast(`助战角色已设定：${c.name} 6+5（点击助战位可调整星魂与光锥）`, 'ok')
  return true
}

export function releaseAssist() {
  const a = state.mode.assist
  if (!a) return
  const c = byId(a.id)
  const own = state.owned[a.id]
  const trial = isTrial(state, a.id)
  // 未拥有且不是试用：助战是它唯一的上阵资格，取消后一并撤下；
  // 自己已拥有（或试用）的：保留在队伍里，数值自动回到自己的（试用为 0+0）
  if (!own && !trial) removeFromTeams(a.id)
  state.mode.assist = null
  if (own) {
    toast(`已取消助战${c ? `「${c.name}」` : ''}，名册已恢复为你的 ${own.e}+${own.s}`, 'ok')
  } else if (trial) {
    toast(`已取消助战${c ? `「${c.name}」` : ''}，恢复为本期试用 0+0`, 'ok')
  } else {
    toast('已移除助战角色')
  }
}

/* ---------- 队伍 ---------- */

export function clearTeam(ti: number) {
  if (!state.teams[ti]?.length) return
  state.teams[ti] = []
  toast(`已清空第 ${ti + 1} 队`)
}

export function removeFromSlot(ti: number, si: number) {
  const t = state.teams[ti]
  if (!t || si < 0 || si >= t.length) return
  t.splice(si, 1)
}

export async function clearAllTeams() {
  if (!state.teams.some((t) => t.length)) {
    toast('当前没有已上阵的角色')
    return
  }
  const ok = await askConfirm({
    eyebrow: 'CLEAR FORMATION',
    title: '清空全部队伍',
    message: `将撤下 ${TEAM_COUNT} 支队伍中的全部角色，但会保留持有、星魂叠影与本期规则。确定继续吗？`,
    confirmText: `清空 ${TEAM_COUNT} 队`,
    danger: true,
  })
  if (!ok) return
  state.teams = Array.from({ length: TEAM_COUNT }, () => [] as number[])
  toast('已清空全部队伍')
}

function insertIntoTeam(ti: number, si: number | null, id: number) {
  const team = state.teams[ti]
  const target = si === null ? team.length : Math.min(si, team.length)
  team.splice(target, 0, id)
  if (team.length > 4) team.length = 4
}

/** 拖拽落点处理：入队 / 同队换位 / 跨队移动与交换 */
export function applyDrop(payload: DragPayload, target: DropTarget) {
  const { ti } = target
  const team = state.teams[ti]
  if (!team) return

  if (payload.from === 'pool' || payload.from === 'assist') {
    const id = payload.id
    if (!ownedOrTrial(state, id)) return
    const blk = blockInfo(state, id)
    if (blk) {
      toast(blk.msg, 'error')
      return
    }
    const wasHere = team.includes(id)
    if (!wasHere && team.length >= 4) {
      toast('该队伍已满 4 人')
      return
    }
    removeFromTeams(id)
    insertIntoTeam(ti, target.si, id)
    return
  }

  if (payload.from === 'slot') {
    const fromTi = payload.ti!
    const fromSi = payload.si!
    if (fromTi === ti && target.si === fromSi) return
    const src = state.teams[fromTi]
    const moved = src[fromSi]
    if (moved === undefined) return
    if (fromTi === ti) {
      if (target.si === null) {
        src.splice(fromSi, 1)
        src.push(moved)
        return
      }
      if (src[target.si] !== undefined) {
        ;[src[fromSi], src[target.si]] = [src[target.si], src[fromSi]]
      } else {
        src.splice(fromSi, 1)
        src.splice(Math.min(target.si, src.length), 0, moved)
      }
      return
    }
    if (target.si === null) {
      if (team.length >= 4) {
        toast('该队伍已满 4 人')
        return
      }
      src.splice(fromSi, 1)
      insertIntoTeam(ti, null, moved)
    } else if (team[target.si] !== undefined) {
      src[fromSi] = team[target.si]
      team[target.si] = moved
    } else {
      src.splice(fromSi, 1)
      insertIntoTeam(ti, target.si, moved)
    }
  }
}

registerDropHandler(applyDrop)

/* ---------- 选人弹窗 ---------- */

export function openSlotPicker(ti: number, si: number) {
  ui.picker = { open: true, mode: 'slot', ti, si, initial: [] }
}

export function openTeamPicker(ti: number) {
  ui.picker = { open: true, mode: 'team', ti, si: 0, initial: state.teams[ti].slice(0, 4) }
}

export function openAssistPicker() {
  ui.picker = { open: true, mode: 'assist', ti: 0, si: 0, initial: [] }
}

export function closePicker() {
  ui.picker.open = false
}

export function pickForSlot(id: number): boolean {
  const { ti, si } = ui.picker
  const c = byId(id)
  if (!c || !ownedOrTrial(state, id)) return false
  const blk = blockInfo(state, id)
  if (blk) {
    toast(blk.msg, 'error')
    return false
  }
  const team = state.teams[ti]
  const wasHere = team.includes(id)
  if (!wasHere && team.length >= 4) {
    toast('该队伍已满 4 人')
    return false
  }
  removeFromTeams(id)
  insertIntoTeam(ti, si, id)
  ui.picker.open = false
  toast(`已将「${c.name}」放入第 ${ti + 1} 队`, 'ok')
  return true
}

export function pickForTeam(ids: number[]): boolean {
  const ti = ui.picker.ti
  const clean: number[] = []
  const groups = new Set<string>()
  for (const raw of ids) {
    const id = +raw
    const c = byId(id)
    if (!c || !ownedOrTrial(state, id)) continue
    const ban = banHit(state, id)
    if (ban) {
      toast(`本期禁用了${ban}，该角色不可上阵（畅行旅伴除外）`, 'error')
      return false
    }
    const g = formGroupOf(id)
    if (g) {
      const otherTeamForm = state.teams.some(
        (t, i) => i !== ti && t.some((x) => x !== id && formGroupOf(x) === g),
      )
      if (otherTeamForm) {
        toast(`${g}只能上阵一个形态，请先从其他队伍移除同形态角色`, 'error')
        return false
      }
      if (groups.has(g)) {
        toast(`${g}只能上阵一个形态，请先取消已选中的同形态角色`, 'error')
        return false
      }
      groups.add(g)
    }
    if (clean.length >= 4) break
    clean.push(id)
  }
  if (!clean.length) {
    toast('至少选择 1 名角色', 'error')
    return false
  }
  clean.forEach((id) => {
    state.teams.forEach((t, i) => {
      if (i === ti) return
      const k = t.indexOf(id)
      if (k >= 0) t.splice(k, 1)
    })
  })
  state.teams[ti] = clean
  sanitizeForms(state.teams)
  ui.picker.open = false
  toast(`第 ${ti + 1} 队已更新为 ${clean.length} 人`, 'ok')
  return true
}

/* ---------- 方案 / 分享 / 导入导出 ---------- */

export async function savePlan(name: string) {
  const nm = name.trim()
  if (!nm) {
    toast('请先输入方案名称')
    return
  }
  const item: Plan = {
    name: nm,
    code: encodeSharePayload(nm, state),
    time: new Date().toLocaleString('zh-CN', { hour12: false }),
  }
  const idx = plans.value.findIndex((p) => p.name === nm)
  if (idx >= 0) {
    const ok = await askConfirm({
      eyebrow: 'OVERWRITE',
      title: '覆盖同名方案',
      message: `已存在名为「${nm}」的方案，要用当前配置覆盖它吗？`,
      confirmText: '覆盖保存',
    })
    if (!ok) return
  }
  if (idx >= 0) plans.value[idx] = item
  else plans.value.unshift(item)
  if (!savePlans(plans.value)) {
    toast('方案保存失败：本地存储不可用', 'error')
    return
  }
  toast(`方案已保存：${nm}`, 'ok')
}

export async function loadPlan(index: number): Promise<boolean> {
  const p = plans.value[index]
  if (!p) return false
  const ok = await askConfirm({
    eyebrow: 'LOAD PLAN',
    title: '载入方案',
    message: `载入「${p.name}」会覆盖当前的角色持有、本期规则与 ${TEAM_COUNT} 队阵容，确定吗？`,
    confirmText: '载入',
  })
  if (!ok) return false
  try {
    const d = decodeSharePayload(p.code)
    replaceState(d.state)
    ui.plansOpen = false
    toast(`已载入方案：${p.name}`, 'ok')
    return true
  } catch {
    toast('方案数据已损坏，无法载入', 'error')
    return false
  }
}

export async function deletePlan(index: number) {
  const p = plans.value[index]
  if (!p) return
  const ok = await askConfirm({
    eyebrow: 'DELETE PLAN',
    title: '删除方案',
    message: `确定删除方案「${p.name}」吗？此操作不可撤销。`,
    confirmText: '删除',
    danger: true,
  })
  if (!ok) return
  plans.value.splice(index, 1)
  savePlans(plans.value)
  toast('方案已删除')
}

export function importConfigJson(text: string): boolean {
  try {
    const data = JSON.parse(text) as Record<string, unknown>
    if (!data || typeof data !== 'object' || (!('owned' in data) && !('teams' in data) && !('mode' in data))) {
      toast('文件格式不正确：不是配队配置文件', 'error')
      return false
    }
    replaceState(normalizeState(data))
    toast('配置已导入', 'ok')
    return true
  } catch {
    toast('文件解析失败：不是有效的 JSON', 'error')
    return false
  }
}

export function importShareData(name: string, next: AppState) {
  replaceState(next)
  toast(`已载入分享方案：${name}`, 'ok')
}

export async function resetAll() {
  const ok = await askConfirm({
    eyebrow: 'RESET ALL',
    title: '重置全部配置',
    message: `将恢复默认配置（四星、常驻、开拓者与当期试用默认拥有，星魂与光锥叠影均为 0+0；助战默认 6+5；5.0 本期规则），并清空 ${TEAM_COUNT} 队阵容。已保存的方案不会被删除。确定重置吗？`,
    confirmText: '确认重置',
    danger: true,
  })
  if (!ok) return
  replaceState(defaultState())
  toast('已重置为默认配置', 'ok')
}
