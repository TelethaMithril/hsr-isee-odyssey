<script setup lang="ts">
import { computed } from 'vue'
import { confirmState, settleConfirm } from '../composables/useFeedback'
import BaseModal from './BaseModal.vue'

const opts = computed(() => confirmState.options)
</script>

<template>
  <BaseModal
    :open="confirmState.open"
    :title="opts?.title || '请确认'"
    :eyebrow="opts?.eyebrow || 'CONFIRM'"
    width="480px"
    :z-index="140"
    @close="settleConfirm(false)"
  >
    <p class="confirm-msg">{{ opts?.message }}</p>
    <template #footer>
      <button class="btn btn-quiet" type="button" @click="settleConfirm(false)">
        {{ opts?.cancelText || '取消' }}
      </button>
      <button
        class="btn"
        :class="opts?.danger ? 'btn-danger-solid' : 'btn-gold'"
        type="button"
        @click="settleConfirm(true)"
      >
        {{ opts?.confirmText || '确定' }}
      </button>
    </template>
  </BaseModal>
</template>

<style scoped>
.confirm-msg {
  font-size: 13.5px;
  line-height: 1.85;
  color: #c6cde0;
  white-space: pre-line;
}
.btn-danger-solid {
  background: linear-gradient(135deg, #f08a95, #c85566);
  border-color: transparent;
  color: #26070c;
  font-weight: 700;
  box-shadow: 0 10px 24px -14px rgba(240, 138, 149, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}
.btn-danger-solid:hover:not(:disabled) {
  background: linear-gradient(135deg, #ffa3ad, #d96477);
  color: #1f0509;
  border-color: transparent;
}
</style>
