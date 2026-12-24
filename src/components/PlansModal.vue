<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { downloadConfigJson } from '../lib/download'
import { toast } from '../composables/useFeedback'
import { totalFielded } from '../lib/rules'
import { buildShareUrl, decodeSharePayload } from '../lib/storage'
import { deletePlan, loadPlan, plans, savePlan, state, ui } from '../store'
import BaseModal from './BaseModal.vue'
import UiIcon from './UiIcon.vue'

const name = ref('我的奇旅方案')
const nameInput = ref<HTMLInputElement | null>(null)

const open = computed(() => ui.plansOpen)
const shareLink = computed(() => buildShareUrl(name.value.trim() || '我的奇旅方案', state))

watch(
  () => ui.plansOpen,
  async (isOpen) => {
    if (!isOpen) return
    await nextTick()
    nameInput.value?.focus()
  },
)

function close() {
  ui.plansOpen = false
}

function selectAll(e: FocusEvent) {
  ;(e.target as HTMLInputElement).select()
}

async function onSave() {
  await savePlan(name.value)
}

function planMeta(code: string): string {
  try {
    const d = decodeSharePayload(code)
    return `${Object.keys(d.state.owned).length} 名角色 · 已上阵 ${totalFielded(d.state)} 人`
  } catch {
    return '数据异常'
  }
}

function exportJson() {
  downloadConfigJson(state)
  toast('配置文件已导出（JSON）', 'ok')
}

async function copyLink() {
  const text = shareLink.value
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    toast('分享链接已复制，发给朋友即可', 'ok')
  } catch {
    toast('复制失败，请手动选中链接复制', 'error')
  }
}

function onLoad(i: number) {
  void loadPlan(i)
}

function onDelete(i: number) {
  void deletePlan(i)
}
</script>

<template>
  <BaseModal
    :open="open"
    title="方案与分享"
    eyebrow="ARCHIVE & SHARE"
    subtitle="保存多套配队方案；一条链接，就能把持有角色、星魂叠影、本期规则与六队阵容一起带给朋友"
    width="740px"
    @close="close"
  >
    <section class="share-card">
      <div class="share-top">
        <label class="share-label" for="plan-name">方案名称</label>
        <button class="btn btn-gold btn-sm" type="button" @click="onSave">
          <UiIcon name="bookmark" :size="13" />保存为方案
        </button>
      </div>
      <input
        id="plan-name"
        ref="nameInput"
        v-model="name"
        class="field"
        type="text"
        maxlength="24"
        placeholder="给方案起个名字，如：我的满配角色"
        autocomplete="off"
      />

      <div class="link-row">
        <div class="link-box">
          <span class="link-tag">#share</span>
          <input :value="shareLink" type="text" readonly aria-label="分享链接" @focus="selectAll" />
        </div>
        <button class="btn btn-gold" type="button" @click="copyLink">
          <UiIcon name="copy" :size="14" />复制链接
        </button>
      </div>
      <p class="share-hint">
        链接包含：持有角色与星魂 / 光锥叠影 · 本期规则（名称、禁用、试用、畅行、吉运、助战）· 六队阵容与站位。好友打开后会先看到确认弹窗；载入只覆盖当前配置，不会动他保存的方案。
      </p>
    </section>

    <section class="plans-sec">
      <div class="plans-head">
        <h3>已保存的方案</h3>
        <span class="plans-count">{{ plans.length }} 套</span>
      </div>
      <div v-if="!plans.length" class="plans-empty">
        <UiIcon name="bookmark" :size="20" />
        <span>还没有保存的方案。在上方起个名字，点击「保存为方案」即可。</span>
      </div>
      <div v-else class="plan-list">
        <div v-for="(p, i) in plans" :key="p.name + p.time" class="plan-row">
          <div class="plan-info">
            <div class="plan-name">{{ p.name }}</div>
            <div class="plan-meta">{{ planMeta(p.code) }}<i></i>{{ p.time }}</div>
          </div>
          <button class="btn btn-sm" type="button" @click="onLoad(i)">
            <UiIcon name="download" :size="13" />载入
          </button>
          <button class="plan-del" type="button" :aria-label="`删除方案 ${p.name}`" title="删除方案" @click="onDelete(i)">
            <UiIcon name="trash" :size="14" />
          </button>
        </div>
      </div>
    </section>

    <template #footer>
      <button class="btn btn-quiet foot-left" type="button" @click="exportJson">
        <UiIcon name="download" :size="14" />导出 JSON 配置
      </button>
      <button class="btn" type="button" @click="close">关闭</button>
    </template>
  </BaseModal>
</template>

<style scoped>
.share-card {
  padding: 15px 16px 14px;
  border-radius: 16px;
  border: 1px solid rgba(228, 189, 122, 0.2);
  background:
    radial-gradient(420px 120px at 100% 0%, rgba(228, 189, 122, 0.1), transparent 70%),
    rgba(6, 10, 22, 0.42);
}
.share-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}
.share-label {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--ink);
}
.link-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.link-box {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  background: rgba(4, 8, 18, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.075);
}
.link-tag {
  flex: none;
  font-family: var(--font-latin);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--gold);
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(228, 189, 122, 0.12);
  border: 1px solid rgba(228, 189, 122, 0.3);
}
.link-box input {
  flex: 1;
  min-width: 0;
  height: 100%;
  background: none;
  border: none;
  outline: none;
  font-size: 11.5px;
  color: #e4cfa5;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  text-overflow: ellipsis;
}
.share-hint {
  margin-top: 10px;
  font-size: 11px;
  line-height: 1.75;
  color: #8490aa;
}

.plans-sec {
  margin-top: 18px;
}
.plans-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.plans-head h3 {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--ink);
}
.plans-count {
  font-size: 11px;
  color: var(--gold-dim);
}
.plans-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 14px;
  border-radius: 12px;
  border: 1px dashed rgba(255, 255, 255, 0.12);
  color: #7f89a3;
  font-size: 12px;
  line-height: 1.6;
}
.plans-empty :deep(.uicon) {
  flex: none;
  color: var(--gold-dim);
}
.plan-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 3px;
}
.plan-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 10px 9px 13px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.028);
  border: 1px solid rgba(255, 255, 255, 0.065);
  transition: border-color 0.18s, background 0.18s;
}
.plan-row:hover {
  border-color: rgba(228, 189, 122, 0.3);
  background: rgba(228, 189, 122, 0.04);
}
.plan-info {
  flex: 1;
  min-width: 0;
}
.plan-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-meta {
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  color: #7d88a2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #566078;
  flex: none;
}
.plan-del {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #7c869f;
  transition: all 0.18s;
}
.plan-del:hover {
  color: #ffb3bd;
  background: rgba(255, 125, 140, 0.12);
}
.foot-left {
  margin-right: auto;
}

@media (max-width: 640px) {
  .link-row {
    flex-direction: column;
    align-items: stretch;
  }
  .link-row .btn {
    width: 100%;
  }
  .foot-left {
    margin-right: 0;
  }
}
</style>
