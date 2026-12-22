import { reactive, ref } from 'vue'

export type ToastKind = 'info' | 'ok' | 'error'

export interface ToastItem {
  id: number
  text: string
  kind: ToastKind
}

export const toasts = ref<ToastItem[]>([])
let seq = 0

export function toast(text: string, kind: ToastKind = 'info') {
  const item: ToastItem = { id: ++seq, text, kind }
  toasts.value.push(item)
  window.setTimeout(() => {
    const i = toasts.value.findIndex((t) => t.id === item.id)
    if (i >= 0) toasts.value.splice(i, 1)
  }, 3200)
}

export interface ConfirmOptions {
  eyebrow?: string
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

export const confirmState = reactive({
  open: false,
  options: null as ConfirmOptions | null,
})

let confirmResolver: ((v: boolean) => void) | null = null

export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    confirmResolver = resolve
    confirmState.options = options
    confirmState.open = true
  })
}

export function settleConfirm(value: boolean) {
  confirmState.open = false
  const r = confirmResolver
  confirmResolver = null
  if (r) r(value)
}
