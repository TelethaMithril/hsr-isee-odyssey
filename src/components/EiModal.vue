<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ELEMENT_COLORS, PATH_COLORS, byId } from '../data/characters'
import { markImgBroken } from '../lib/img'
import { eiOf, isAssist as inAssistSlot } from '../lib/rules'
import { closeEi, setEi, state, ui } from '../store'
import BaseModal from './BaseModal.vue'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const open = computed(() => ui.eiId !== null)
const c = computed(() => (ui.eiId !== null ? byId(ui.eiId) : undefined))
const info = computed(() => (ui.eiId !== null ? eiOf(state, ui.eiId, ui.eiTarget) : null))
const locked = computed(() => info.value?.src === 'trial')
const isAssist = computed(() => info.value?.src === 'assist')
const borrowed = computed(() => {
  if (!c.value || !isAssist.value) return false
  return !state.owned[c.value.id]
})
/** 已拥有、正在助战席位，但当前打开编辑的是名册里自己的配置 */
const editingOwnDuringAssist = computed(
  () => !!c.value && info.value?.src === 'own' && inAssistSlot(state, c.value.id),
)

const e = ref(0)
const s = ref(0)

watch(
  () => ui.eiId,
  (id) => {
    if (id === null) return
    const v = eiOf(state, id, ui.eiTarget)
    e.value = v ? v.e : 0
    s.value = v ? v.s : 0
  },
  { immediate: true },
)

const basePresets = [
  { label: '0+0', e: 0, s: 0, tip: '0 星魂 · 未装备专属光锥' },
  { label: '0+1', e: 0, s: 1, tip: '0 星魂 · 叠影 1 阶专属光锥' },
  { label: '1+1', e: 1, s: 1, tip: '1 星魂 · 叠影 1 阶专属光锥' },
  { label: '2+1', e: 2, s: 1, tip: '2 星魂 · 叠影 1 阶专属光锥' },
  { label: '6+1', e: 6, s: 1, tip: '6 星魂 · 叠影 1 阶专属光锥' },
  { label: '6+5', e: 6, s: 5, tip: '6 星魂 · 满叠影专属光锥' },
]

const ePips = [0, 1, 2, 3, 4, 5, 6]
const sPips = [0, 1, 2, 3, 4, 5]

const sourceText = computed(() => {
  if (!info.value) return ''
  if (info.value.src === 'trial') return '本期试用'
  if (info.value.src === 'assist') return borrowed.value ? '助战 · 借入' : '助战 · 已拥有'
  return '已拥有'
})

function applyPreset(p: { e: number; s: number }) {
  if (locked.value) return
  e.value = p.e
  s.value = p.s
}

function save() {
  if (ui.eiId === null || locked.value) return
  setEi(ui.eiId, e.value, s.value, ui.eiTarget)
}
</script>

<template>
  <BaseModal
    :open="open"
    :title="c ? `${c.name} · 星魂与光锥` : '星魂与光锥'"
    eyebrow="EIDOLON & LIGHT CONE"
    width="640px"
    @close="closeEi"
  >
    <template v-if="c && info">
      <div class="ei-profile">
        <div class="ei-avatar" :class="{ assist: isAssist }">
          <span class="ei-avatar-fb" aria-hidden="true">{{ c.name.slice(0, 1) }}</span>
          <img :src="c.img" :alt="c.name" draggable="false" @error="markImgBroken" />
        </div>
        <div class="ei-who">
          <div class="ei-name">{{ c.name }}</div>
          <div class="ei-tags">
            <span class="ei-tag" :style="{ color: PATH_COLORS[c.path], borderColor: PATH_COLORS[c.path] + '55' }">
              <GlyphIcon :name="c.path" :size="12" />{{ c.path }}
            </span>
            <span class="ei-tag" :style="{ color: ELEMENT_COLORS[c.element], borderColor: ELEMENT_COLORS[c.element] + '55' }">
              <GlyphIcon :name="c.element" :size="12" />{{ c.element }}
            </span>
            <span class="ei-source" :class="info.src">{{ sourceText }}</span>
          </div>
        </div>
        <div class="ei-readout" aria-live="polite">
          <div class="ei-value">{{ e }}<span>+</span>{{ s }}</div>
          <div class="ei-value-sub">星魂 {{ e }} · 光锥叠影 {{ s }}</div>
        </div>
      </div>

      <div v-if="locked" class="ei-notice">
        <UiIcon name="info" :size="15" />
        <span>试用角色固定为 <b>0+0</b>，无法调整星魂与光锥（默认已勾选为拥有；取消勾选后仍是本期试用，仍可上阵）。</span>
      </div>
      <div v-else-if="isAssist" class="ei-notice soft">
        <UiIcon name="spark" :size="14" />
        <span v-if="borrowed">助战角色独立计算星魂与叠影，不会改动你原有持有的配置。</span>
        <span v-else>当前编辑的是<b>助战配置</b>（默认 6+5），取消助战后名册与队伍会恢复为你自己的 {{ state.owned[c.id]?.e }}+{{ state.owned[c.id]?.s }}。</span>
      </div>
      <div v-else-if="editingOwnDuringAssist" class="ei-notice soft">
        <UiIcon name="spark" :size="14" />
        <span>当前编辑的是<b>你自己的星魂与叠影</b>；该角色同时在助战席位，助战配置（{{ state.mode.assist?.e }}+{{ state.mode.assist?.s }}）请在助战位点击「几+几」单独调整。</span>
      </div>

      <div class="ei-presets">
        <span class="ei-presets-label">常用档位</span>
        <div class="ei-preset-list">
          <button
            v-for="p in basePresets"
            :key="p.label"
            class="ei-preset"
            :class="{ on: e === p.e && s === p.s }"
            type="button"
            :disabled="locked"
            :title="p.tip"
            @click="applyPreset(p)"
          >
            {{ p.label }}
          </button>
        </div>
      </div>

      <div class="ei-rows" :class="{ locked }">
        <div class="ei-row">
          <div class="ei-row-label">
            <span class="ei-row-name">星魂</span>
            <span class="ei-row-en">EIDOLON</span>
            <span class="ei-row-hint">0 = 未解锁星魂</span>
          </div>
          <div class="pips">
            <button
              v-for="n in ePips"
              :key="n"
              class="pip"
              :class="{ strong: n === e, soft: n < e, zero: n === 0 }"
              type="button"
              :disabled="locked"
              :aria-label="`星魂 ${n}`"
              :title="`星魂 ${n}${n === 0 ? '（未解锁）' : ''}`"
              @click="e = n"
            >
              <span>{{ n }}</span>
            </button>
          </div>
        </div>

        <div class="ei-row">
          <div class="ei-row-label">
            <span class="ei-row-name">光锥叠影</span>
            <span class="ei-row-en">SUPERIMPOSITION</span>
            <span class="ei-row-hint">0 = 未装备专属光锥 · 1–5 = 叠影阶数</span>
          </div>
          <div class="pips pips-s">
            <button
              v-for="n in sPips"
              :key="n"
              class="pip s"
              :class="{ strong: n === s, soft: n < s, zero: n === 0 }"
              type="button"
              :disabled="locked"
              :aria-label="`叠影 ${n}`"
              :title="`光锥叠影 ${n}${n === 0 ? '（未装备专属光锥）' : ''}`"
              @click="s = n"
            >
              <span>{{ n }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="ei-explain">
        <div class="ei-explain-item"><b>0+0</b><span>0 星魂 · 无专属光锥</span></div>
        <div class="ei-explain-item"><b>0+1</b><span>0 星魂 · 叠影 1 阶光锥</span></div>
        <div class="ei-explain-item"><b>6+1</b><span>6 星魂 · 叠影 1 阶光锥</span></div>
      </div>
    </template>

    <template #footer>
      <template v-if="locked">
        <button class="btn btn-gold" type="button" @click="closeEi">知道了</button>
      </template>
      <template v-else>
        <button class="btn btn-quiet" type="button" @click="closeEi">取消</button>
        <button class="btn btn-gold" type="button" @click="save">
          <UiIcon name="check" :size="15" />保存为 {{ e }}+{{ s }}
        </button>
      </template>
    </template>
  </BaseModal>
</template>

<style scoped>
.ei-profile {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border-radius: 16px;
  background:
    radial-gradient(420px 120px at 0% 0%, rgba(228, 189, 122, 0.13), transparent 70%),
    rgba(6, 10, 22, 0.52);
  border: 1px solid rgba(228, 189, 122, 0.18);
}
.ei-avatar {
  position: relative;
  width: 74px;
  height: 74px;
  border-radius: 16px;
  overflow: hidden;
  flex: none;
  border: 1px solid rgba(228, 189, 122, 0.55);
  box-shadow: 0 0 0 4px rgba(228, 189, 122, 0.07), 0 12px 24px -12px rgba(0, 0, 0, 0.9);
  background: #101a33;
}
.ei-avatar.assist {
  border-color: rgba(148, 197, 255, 0.65);
  box-shadow: 0 0 0 4px rgba(148, 197, 255, 0.08);
}
.ei-avatar-fb {
  display: none;
  position: absolute;
  inset: 0;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 30px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.55);
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  pointer-events: none;
}
.ei-avatar.img-broken .ei-avatar-fb {
  display: grid;
}
.ei-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.ei-who {
  flex: 1;
  min-width: 0;
}
.ei-name {
  font-family: var(--font-serif);
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--ink);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ei-tags {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.ei-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid;
  background: rgba(255, 255, 255, 0.03);
  line-height: 1.5;
}
.ei-source {
  font-size: 10.5px;
  padding: 2px 8px;
  border-radius: 999px;
  color: #d8c29a;
  background: rgba(228, 189, 122, 0.1);
  border: 1px solid rgba(228, 189, 122, 0.26);
  line-height: 1.5;
}
.ei-source.trial {
  color: #f5d894;
  background: rgba(245, 216, 148, 0.1);
  border-color: rgba(245, 216, 148, 0.32);
}
.ei-source.assist {
  color: #b9d9ff;
  background: rgba(148, 197, 255, 0.1);
  border-color: rgba(148, 197, 255, 0.34);
}
.ei-readout {
  flex: none;
  text-align: right;
  padding-left: 12px;
}
.ei-value {
  font-family: var(--font-serif);
  font-size: 38px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.02em;
  color: var(--gold-bright);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 24px rgba(228, 189, 122, 0.35);
  white-space: nowrap;
}
.ei-value span {
  font-size: 24px;
  color: var(--gold-dim);
  margin: 0 2px;
  vertical-align: 3px;
}
.ei-value-sub {
  margin-top: 6px;
  font-size: 10.5px;
  color: #8b95ae;
  white-space: nowrap;
}

.ei-notice {
  margin-top: 12px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 12px;
  line-height: 1.7;
  color: #ffd0d6;
  background: rgba(255, 125, 140, 0.08);
  border: 1px solid rgba(255, 125, 140, 0.26);
}
.ei-notice :deep(.uicon) {
  margin-top: 2px;
  flex: none;
}
.ei-notice b {
  color: #fff1d1;
  font-weight: 600;
}
.ei-notice.soft {
  color: #c5dcfa;
  background: rgba(148, 197, 255, 0.07);
  border-color: rgba(148, 197, 255, 0.24);
}

.ei-presets {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ei-presets-label {
  font-size: 11px;
  letter-spacing: 0.12em;
  color: #7e88a3;
  flex: none;
}
.ei-preset-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.ei-preset {
  padding: 5px 12px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.03);
  color: #bcc5da;
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  transition: all 0.18s;
  line-height: 1.4;
}
.ei-preset:hover:not(:disabled) {
  border-color: rgba(228, 189, 122, 0.55);
  color: var(--gold-bright);
  background: rgba(228, 189, 122, 0.09);
}
.ei-preset.on {
  border-color: rgba(228, 189, 122, 0.75);
  color: #221908;
  background: linear-gradient(135deg, #f6dfae, #d4a961);
  box-shadow: 0 6px 16px -10px rgba(228, 189, 122, 0.8);
}
.ei-preset:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.ei-rows {
  margin-top: 14px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(6, 10, 22, 0.45);
  padding: 4px 16px;
}
.ei-rows.locked {
  opacity: 0.55;
}
.ei-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0;
  flex-wrap: wrap;
}
.ei-row + .ei-row {
  border-top: 1px solid rgba(255, 255, 255, 0.055);
}
.ei-row-label {
  width: 132px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.ei-row-name {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--ink);
  line-height: 1.4;
}
.ei-row-en {
  font-family: var(--font-latin);
  font-size: 8.5px;
  letter-spacing: 0.18em;
  color: var(--gold-dim);
  line-height: 1.5;
}
.ei-row-hint {
  font-size: 10.5px;
  color: #75809b;
  line-height: 1.5;
  margin-top: 1px;
}

.pips {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  position: relative;
  flex-wrap: wrap;
}
.pip {
  position: relative;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.035);
  color: #8f99b3;
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  display: grid;
  place-items: center;
  transition: all 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
  flex: none;
  line-height: 1;
}
.pip span {
  position: relative;
  z-index: 1;
}
.pip:hover:not(:disabled) {
  border-color: rgba(228, 189, 122, 0.65);
  color: var(--gold-bright);
  transform: translateY(-1px);
}
.pip.soft {
  background: linear-gradient(180deg, rgba(228, 189, 122, 0.3), rgba(228, 189, 122, 0.14));
  border-color: rgba(228, 189, 122, 0.5);
  color: #f4e0b8;
}
.pip.strong {
  background: linear-gradient(135deg, #f9e7c0, #d2a65f);
  border-color: #f9e7c0;
  color: #211706;
  box-shadow: 6px 0 16px -4px rgba(228, 189, 122, 0.65), 0 0 0 3px rgba(228, 189, 122, 0.14);
  font-weight: 700;
}
.pip.zero.strong {
  background: rgba(228, 189, 122, 0.12);
  color: var(--gold-bright);
  border-color: rgba(228, 189, 122, 0.75);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.12);
}
.pip:disabled {
  cursor: not-allowed;
}
.pips-s .pip.s {
  border-radius: 9px;
  transform: rotate(45deg);
  width: 30px;
  height: 30px;
  margin: 0 2px;
}
.pips-s .pip.s span {
  transform: rotate(-45deg);
}
.pips-s .pip.s:hover:not(:disabled) {
  transform: rotate(45deg) translate(-1px, -1px);
}
.pips-s .pip.s.strong {
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.14), 0 0 18px rgba(228, 189, 122, 0.4);
}
.pips-s .pip.s.zero.strong {
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.12);
}
.pips-s {
  padding-left: 4px;
}

.ei-explain {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  padding: 0 2px;
}
.ei-explain-item {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 11px;
  color: #7c86a1;
  line-height: 1.6;
}
.ei-explain-item b {
  color: var(--gold);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .ei-profile {
    gap: 11px;
    padding: 12px;
  }
  .ei-avatar {
    width: 58px;
    height: 58px;
    border-radius: 13px;
  }
  .ei-name {
    font-size: 18px;
  }
  .ei-value {
    font-size: 30px;
  }
  .ei-value span {
    font-size: 20px;
  }
  .ei-value-sub {
    font-size: 10px;
  }
  .ei-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .ei-row-label {
    width: auto;
  }
  .pips {
    width: 100%;
    gap: 7px;
  }
  .pip {
    width: 32px;
    height: 32px;
  }
  .pips-s .pip.s {
    width: 28px;
    height: 28px;
  }
}
</style>
