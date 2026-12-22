<script setup lang="ts">
import { toasts } from '../composables/useFeedback'
import UiIcon from './UiIcon.vue'
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite">
      <TransitionGroup name="toast">
        <div v-for="t in toasts" :key="t.id" class="toast-item" :class="t.kind">
          <UiIcon :name="t.kind === 'ok' ? 'check' : t.kind === 'error' ? 'alert' : 'info'" :size="14" />
          <span>{{ t.text }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  left: 50%;
  bottom: 26px;
  transform: translateX(-50%);
  z-index: 300;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 28px);
  pointer-events: none;
}
body.modal-open .toast-host {
  top: 18px;
  bottom: auto;
}
.toast-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 9px 16px 9px 13px;
  border-radius: 999px;
  font-size: 12.5px;
  line-height: 1.55;
  color: #f0e4cc;
  background: rgba(13, 21, 42, 0.98);
  border: 1px solid rgba(228, 189, 122, 0.45);
  box-shadow: 0 18px 40px -14px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.toast-item :deep(.uicon) {
  flex: none;
  color: var(--gold);
}
.toast-item.ok {
  border-color: rgba(127, 216, 180, 0.5);
  color: #d9f4e9;
}
.toast-item.ok :deep(.uicon) {
  color: #8fe3c3;
}
.toast-item.error {
  border-color: rgba(255, 125, 140, 0.58);
  color: #ffe0e4;
}
.toast-item.error :deep(.uicon) {
  color: #ff9faa;
}
.toast-enter-active,
.toast-leave-active {
  transition: all 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(14px) scale(0.96);
}
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}
.toast-move {
  transition: transform 0.24s ease;
}
</style>
