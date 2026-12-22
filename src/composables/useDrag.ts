import { reactive } from 'vue'

export interface DragPayload {
  from: 'pool' | 'slot' | 'assist'
  id: number
  ti?: number
  si?: number
}

export interface DropTarget {
  ti: number
  si: number | null
}

type DropHandler = (payload: DragPayload, target: DropTarget) => void

let dropHandler: DropHandler | null = null

export function registerDropHandler(fn: DropHandler) {
  dropHandler = fn
}

export const dragState = reactive({
  active: false,
  x: 0,
  y: 0,
  w: 96,
  h: 116,
  payload: null as DragPayload | null,
  overKey: '' as string,
})

interface Pending {
  payload: DragPayload
  sx: number
  sy: number
  pointerId: number
  isTouch: boolean
  timer: number | null
  w: number
  h: number
}

let pending: Pending | null = null
let suppressUntil = 0
let scrollRaf = 0

const DRAG_DELAY = 220
const MOVE_TOL = 7
const SCROLL_EDGE = 88
const SCROLL_MAX = 15

function stopAutoScroll() {
  if (scrollRaf) {
    window.cancelAnimationFrame(scrollRaf)
    scrollRaf = 0
  }
}

/** 拖到视口上下边缘时自动滚动页面，便于把角色拖到屏幕外的队伍 */
function autoScrollTick() {
  scrollRaf = 0
  if (!dragState.active) return
  const h = window.innerHeight
  let dy = 0
  if (dragState.y < SCROLL_EDGE) dy = -Math.ceil(((SCROLL_EDGE - dragState.y) / SCROLL_EDGE) * SCROLL_MAX)
  else if (dragState.y > h - SCROLL_EDGE) dy = Math.ceil(((dragState.y - (h - SCROLL_EDGE)) / SCROLL_EDGE) * SCROLL_MAX)
  if (!dy) return
  const before = window.scrollY
  window.scrollBy({ top: dy, behavior: 'instant' as ScrollBehavior })
  if (window.scrollY !== before) {
    updateOver(dragState.x, dragState.y)
    scrollRaf = window.requestAnimationFrame(autoScrollTick)
  }
}

function ensureAutoScroll() {
  if (!scrollRaf) scrollRaf = window.requestAnimationFrame(autoScrollTick)
}

function clearPending() {
  if (pending?.timer) window.clearTimeout(pending.timer)
  pending = null
}

function begin(x: number, y: number) {
  if (!pending) return
  if (pending.timer) {
    window.clearTimeout(pending.timer)
    pending.timer = null
  }
  dragState.active = true
  dragState.payload = pending.payload
  dragState.w = pending.w
  dragState.h = pending.h
  dragState.x = x
  dragState.y = y
  dragState.overKey = ''
  document.body.classList.add('is-dragging')
  try {
    navigator.vibrate?.(8)
  } catch {
    /* ignore */
  }
  updateOver(x, y)
  ensureAutoScroll()
}

function updateOver(x: number, y: number) {
  const el = document.elementFromPoint(x, y)
  const slotEl = el?.closest?.('[data-drop-slot]') as HTMLElement | null
  if (slotEl) {
    dragState.overKey = `slot:${slotEl.dataset.dropSlot}`
    return
  }
  const teamEl = el?.closest?.('[data-drop-team]') as HTMLElement | null
  if (teamEl) {
    dragState.overKey = `team:${teamEl.dataset.dropTeam}`
    return
  }
  dragState.overKey = ''
}

function finish() {
  stopAutoScroll()
  const payload = dragState.payload
  const key = dragState.overKey
  dragState.active = false
  dragState.payload = null
  dragState.overKey = ''
  document.body.classList.remove('is-dragging')
  clearPending()
  suppressUntil = performance.now() + 380
  if (!payload || !key) return
  if (key.startsWith('slot:')) {
    const [, t, s] = key.split(':')
    dropHandler?.(payload, { ti: +t, si: +s })
  } else if (key.startsWith('team:')) {
    const t = key.slice('team:'.length)
    dropHandler?.(payload, { ti: +t, si: null })
  }
}

function onPointerMove(e: PointerEvent) {
  if (!pending || e.pointerId !== pending.pointerId) return
  if (!dragState.active) {
    const dx = e.clientX - pending.sx
    const dy = e.clientY - pending.sy
    if (pending.isTouch) {
      if (Math.hypot(dx, dy) > 10) clearPending()
      return
    }
    if (Math.hypot(dx, dy) < MOVE_TOL) return
    begin(e.clientX, e.clientY)
  }
  if (dragState.active) {
    if (e.cancelable) e.preventDefault()
    dragState.x = e.clientX
    dragState.y = e.clientY
    updateOver(e.clientX, e.clientY)
    ensureAutoScroll()
  }
}

function onPointerUp(e: PointerEvent) {
  if (!pending || e.pointerId !== pending.pointerId) return
  if (dragState.active) finish()
  else clearPending()
}

function onPointerCancel(e: PointerEvent) {
  if (!pending || e.pointerId !== pending.pointerId) return
  stopAutoScroll()
  clearPending()
  dragState.active = false
  dragState.payload = null
  dragState.overKey = ''
  document.body.classList.remove('is-dragging')
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
}

/** 在可拖拽元素的 pointerdown 中调用；按钮等交互控件会跳过 */
export function startDrag(e: PointerEvent, payload: DragPayload, size?: { w: number; h: number }) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const target = e.target as HTMLElement | null
  if (target?.closest?.('button, a, input, .no-drag')) return
  clearPending()
  pending = {
    payload,
    sx: e.clientX,
    sy: e.clientY,
    pointerId: e.pointerId,
    isTouch: e.pointerType !== 'mouse',
    timer: null,
    w: size?.w ?? 92,
    h: size?.h ?? 112,
  }
  if (pending.isTouch) {
    pending.timer = window.setTimeout(() => {
      if (pending) begin(pending.sx, pending.sy)
    }, DRAG_DELAY)
  }
}

export function isDragSuppressed(): boolean {
  return performance.now() < suppressUntil
}

export function isDraggingNow(): boolean {
  return dragState.active
}
