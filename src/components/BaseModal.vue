<script lang="ts">
const modalStack: symbol[] = []
</script>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import UiIcon from './UiIcon.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    eyebrow?: string
    subtitle?: string
    width?: string
    zIndex?: number
    /** 固定高度：按卡片行数锁住列表可见高度（默认 2 行），无论列表多少条都不变 */
    rows?: number
  }>(),
  { eyebrow: '', subtitle: '', width: '620px', zIndex: 100, rows: 0 },
)
const pickerCard = true

const emit = defineEmits<{ close: [] }>()
const token = Symbol('modal')

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !props.open) return
  if (modalStack[modalStack.length - 1] !== token) return
  e.stopPropagation()
  emit('close')
}

function unlock() {
  const i = modalStack.indexOf(token)
  if (i >= 0) modalStack.splice(i, 1)
  if (!modalStack.length) document.body.classList.remove('modal-open')
  window.removeEventListener('keydown', onKey)
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      if (!modalStack.includes(token)) modalStack.push(token)
      document.body.classList.add('modal-open')
      window.addEventListener('keydown', onKey)
    } else {
      unlock()
    }
  },
  { immediate: true },
)

onBeforeUnmount(unlock)
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="modal-mask"
        :style="{ zIndex }"
        role="dialog"
        aria-modal="true"
        @click.self="emit('close')"
      >
        <div class="modal-card" :class="{ 'picker-card': pickerCard }" :style="{ width, '--picker-rows': rows }">
          <span class="modal-glow" aria-hidden="true"></span>
          <header class="modal-head">
            <div class="modal-heading">
              <div v-if="eyebrow" class="eyebrow">{{ eyebrow }}</div>
              <h2 class="modal-title">{{ title }}</h2>
              <p v-if="subtitle" class="modal-sub">{{ subtitle }}</p>
            </div>
            <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">
              <UiIcon name="close" :size="18" />
            </button>
          </header>
          <div class="modal-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="modal-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(3, 6, 13, 0.84);
  overflow-y: auto;
}
.modal-card {
  position: relative;
  min-width: 0;
  max-width: 100%;
  max-height: min(88vh, 920px);
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  border: 1px solid rgba(228, 196, 138, 0.24);
  background:
    linear-gradient(180deg, rgba(26, 36, 64, 0.96), rgba(10, 16, 32, 0.98)),
    #0c1326;
  box-shadow: 0 40px 120px -30px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  overflow: hidden;
}
.modal-glow {
  position: absolute;
  top: -140px;
  left: 50%;
  width: 420px;
  height: 220px;
  transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(228, 189, 122, 0.2), transparent 75%);
  pointer-events: none;
}
.modal-head {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 22px 24px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.modal-heading {
  flex: 1;
  min-width: 0;
}
.modal-title {
  margin-top: 5px;
  font-family: var(--font-serif);
  font-size: 23px;
  font-weight: 800;
  letter-spacing: 0.06em;
  line-height: 1.3;
  color: var(--gold-bright);
}
.modal-sub {
  margin-top: 6px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--muted);
}
.modal-close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: var(--ink-dim);
  display: grid;
  place-items: center;
  transition: all 0.2s;
  flex: none;
}
.modal-close:hover {
  color: var(--gold-bright);
  border-color: rgba(228, 189, 122, 0.5);
  background: rgba(228, 189, 122, 0.08);
  transform: rotate(90deg);
}
.modal-body {
  padding: 20px 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
  min-height: 0;
}
.modal-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
  padding: 14px 24px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(6, 10, 22, 0.35);
}
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.22s ease;
}
.modal-enter-active .modal-card,
.modal-leave-active .modal-card {
  transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.22s ease;
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal-card,
.modal-leave-to .modal-card {
  opacity: 0;
  transform: translateY(16px) scale(0.97);
}
@media (max-width: 640px) {
  .modal-mask {
    padding: 12px;
    align-items: flex-end;
  }
  .modal-card {
    max-height: 90vh;
    border-radius: 20px;
  }
  .modal-head {
    padding: 18px 18px 14px;
  }
  .modal-body {
    padding: 16px 18px;
  }
  .modal-foot {
    padding: 12px 18px 16px;
  }
  .modal-title {
    font-size: 20px;
  }
}
</style>
