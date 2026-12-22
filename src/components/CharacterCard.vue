<script setup lang="ts">
import { computed } from 'vue'
import { ELEMENT_COLORS, PATH_COLORS } from '../data/characters'
import { isDragSuppressed, startDrag } from '../composables/useDrag'
import { isNarrow } from '../composables/useViewport'
import { markImgBroken } from '../lib/img'
import { blockInfo, fieldedSet, isAssist, isLucky, isPass, isTrial, ownedOrTrial, rosterEiOf } from '../lib/rules'
import { openEi, state, toggleOwn } from '../store'
import type { Character } from '../types'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const props = defineProps<{ char: Character; fielded?: boolean }>()
const c = computed(() => props.char)
const id = computed(() => props.char.id)

const own = computed(() => !!state.owned[id.value])
const trial = computed(() => isTrial(state, id.value))
const pass = computed(() => isPass(state, id.value))
const lucky = computed(() => isLucky(state, id.value))
const asst = computed(() => isAssist(state, id.value))
// 名册始终显示自己的星魂叠影：即使该角色同时被选入助战席位，也不显示助战的临时数值
const es = computed(() => rosterEiOf(state, id.value))
const usable = computed(() => ownedOrTrial(state, id.value))
// 试用角色默认打勾为已拥有；只有手动取消后才会回到「未拥有、仅试用」形态
const trialOnly = computed(() => trial.value && !own.value)
const blk = computed(() => (usable.value ? blockInfo(state, id.value) : null))
// 名册面板统一传入已上阵状态；缺省时再自行计算，避免每张卡重复遍历队伍
const fielded = computed(() => props.fielded ?? fieldedSet(state).has(id.value))
const canDrag = computed(() => usable.value && !blk.value)

const tags = computed(() => {
  const arr: { k: string; label: string }[] = []
  if (fielded.value) arr.push({ k: 'field', label: '已上阵' })
  // 本期试用始终带「试用」标记（默认打勾为已拥有时也显示）
  if (trial.value) arr.push({ k: 'trial', label: '试用' })
  if (asst.value) arr.push({ k: 'assist', label: '助战' })
  if (pass.value) arr.push({ k: 'pass', label: '畅行' })
  if (lucky.value) arr.push({ k: 'lucky', label: '吉运' })
  return arr
})

const tip = computed(() => {
  let t = c.value.name
  if (blk.value) t += ` — ${blk.value.msg}`
  else if (asst.value && !own.value) t += ` — 助战角色（未持有也可上阵，${es.value?.e}+${es.value?.s}，点击阵容中的角色可调整）`
  else if (trialOnly.value) t += ' — 本期试用角色（已取消勾选，仍可上阵，固定 0+0；点击卡片右上角可重新勾选为已拥有）'
  else if (own.value) {
    const trialNote = trial.value ? '（本期试用已默认勾选，星魂 / 叠影固定 0+0）' : ''
    t += asst.value
      ? ` — 正在助战席位（助战 ${state.mode.assist?.e}+${state.mode.assist?.s} 在助战位调整）；这里「几+几」调整你自己的 ${es.value?.e}+${es.value?.s}${trialNote}`
      : ` — 点击卡片切换是否拥有；点击「几+几」调整星魂 / 光锥叠影${trialNote}`
  } else t += ' — 点击标记为已拥有'
  if (fielded.value) t += ' · 已上阵'
  if (canDrag.value && !isNarrow.value) t += ' · 可拖入右侧队伍'
  return t
})

function onPointerDown(e: PointerEvent) {
  if (!canDrag.value || isNarrow.value) return
  startDrag(e, { from: 'pool', id: id.value }, { w: 96, h: 124 })
}

function onCardClick() {
  if (isDragSuppressed()) return
  toggleOwn(id.value)
}
</script>

<template>
  <article
    class="card"
    :class="{
      owned: own,
      fielded,
      usable,
      'is-trial': trialOnly,
      'is-assist': asst,
      blocked: !!blk,
      'can-drag': canDrag,
    }"
    :title="tip"
    @click="onCardClick"
    @pointerdown="onPointerDown"
  >
    <div class="art">
      <span class="art-fallback" aria-hidden="true">{{ c.name.slice(0, 1) }}</span>
      <img :src="c.img" :alt="c.name" draggable="false" loading="lazy" decoding="async" @error="markImgBroken" />
      <div class="art-shade"></div>
      <div class="stars" aria-hidden="true">
        <span v-for="n in c.rarity" :key="n">★</span>
      </div>
      <button
        class="tick"
        type="button"
        :class="{ on: own }"
        :aria-label="own ? '取消拥有' : '标记为已拥有'"
        :title="own ? '取消拥有' : '标记为已拥有'"
        @click.stop="toggleOwn(c.id)"
      >
        <UiIcon v-if="own" name="check" :size="12" />
      </button>

      <div v-if="tags.length" class="status">
        <template v-for="(t, i) in tags" :key="t.k">
          <i v-if="i" class="dot"></i>
          <span :class="`st-${t.k}`">{{ t.label }}</span>
        </template>
      </div>

      <button
        v-if="es"
        class="ei"
        type="button"
        :title="`星魂 ${es.e} · 光锥叠影 ${es.s}（点击调整）`"
        @click.stop="openEi(c.id, own ? 'own' : 'auto')"
      >
        {{ es.e }}+{{ es.s }}
      </button>

      <div v-if="blk" class="blocked-mask">
        <span class="blocked-pill">
          <UiIcon name="alert" :size="11" />
          {{ blk.kind === 'ban' ? '本期禁用' : '形态冲突' }}
        </span>
      </div>
    </div>
    <div class="info">
      <div class="name">{{ c.name }}</div>
      <div class="meta">
        <span :style="{ color: PATH_COLORS[c.path] }">
          <GlyphIcon :name="c.path" :size="12" />{{ c.path }}
        </span>
        <i></i>
        <span :style="{ color: ELEMENT_COLORS[c.element] }">
          <GlyphIcon :name="c.element" :size="12" />{{ c.element }}
        </span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.card {
  position: relative;
  border-radius: 14px;
  background: linear-gradient(180deg, #121b33, #0c1326);
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow: hidden;
  cursor: pointer;
  user-select: none;
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.22s, box-shadow 0.22s, opacity 0.22s;
  touch-action: manipulation;
  -webkit-touch-callout: none;
}
.card:hover {
  transform: translateY(-3px);
  border-color: rgba(232, 197, 134, 0.5);
  box-shadow: 0 16px 30px -18px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(232, 197, 134, 0.14);
  z-index: 2;
}
/* 已拥有：只用品味克制的金色微光，让「未拥有 = 灰暗」形成对比 */
.card.owned {
  border-color: rgba(232, 197, 134, 0.22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
.card.owned:hover {
  box-shadow: 0 16px 30px -18px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(232, 197, 134, 0.18), 0 0 22px -8px rgba(232, 197, 134, 0.4);
}
.card.fielded {
  border-color: rgba(232, 197, 134, 0.36);
}
.card.fielded::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px rgba(232, 197, 134, 0.16);
}
.card.blocked {
  cursor: not-allowed;
}
.card.blocked:hover {
  transform: none;
  border-color: rgba(255, 125, 140, 0.35);
  box-shadow: none;
}
.card.can-drag {
  cursor: grab;
}

.art {
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
}
.art-fallback {
  display: none;
  position: absolute;
  inset: 0;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 40px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.55);
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  pointer-events: none;
}
.art.img-broken .art-fallback {
  display: grid;
}
.art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1), filter 0.3s;
  pointer-events: none;
}
.card:hover .art img {
  transform: scale(1.06);
}
/* 已拥有：立绘保持完整亮度并微微提亮；未拥有：降饱和压暗，让「拥有」一眼可辨 */
.card.owned .art-shade {
  background:
    linear-gradient(180deg, rgba(5, 8, 18, 0.42) 0%, transparent 26%, transparent 58%, rgba(5, 8, 18, 0.9) 100%);
}
.card.owned:not(.fielded):not(.is-assist):not(.is-trial) .art::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px rgba(232, 197, 134, 0.12);
  border-radius: inherit;
}
/* 悬停时立绘 + 信息区一起微微上浮到金色边缘，强化「可点」 */
.card.owned:hover .info .name {
  color: var(--gold-bright);
}
.card:not(.usable) .art img {
  filter: grayscale(0.75) brightness(0.58) contrast(0.95);
  opacity: 0.88;
}
.card:not(.usable):hover .art img {
  filter: grayscale(0.55) brightness(0.72);
}
.card.blocked .art img {
  filter: grayscale(0.5) brightness(0.55);
}

.art-shade {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(5, 8, 18, 0.55) 0%, transparent 28%, transparent 56%, rgba(5, 8, 18, 0.9) 100%);
  pointer-events: none;
}
.stars {
  position: absolute;
  top: 4px;
  left: 6px;
  display: flex;
  gap: 1px;
  font-size: 10px;
  line-height: 1;
  color: #f6d891;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
  pointer-events: none;
}
/* 星级只在悬停时淡入，平时让立绘更干净（仍保留 DOM，无障碍与截图不受影响） */
.card .stars {
  opacity: 0;
  transition: opacity 0.2s ease;
}
.card:hover .stars,
.card:focus-within .stars,
.card.fielded .stars {
  opacity: 1;
}
.tick {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(228, 196, 138, 0.42);
  background: rgba(6, 10, 22, 0.84);
  color: #1a1306;
  display: grid;
  place-items: center;
  transition: all 0.2s;
}
.tick:hover {
  border-color: var(--gold-bright);
  transform: scale(1.08);
}
.tick.on {
  background: linear-gradient(135deg, #f7e0b0, #d6aa62);
  border-color: transparent;
  box-shadow: 0 0 12px rgba(228, 189, 122, 0.55);
}
.status {
  position: absolute;
  left: 7px;
  bottom: 6px;
  right: 48px;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
  pointer-events: none;
}
/* 已上阵 / 助战 这类与当前操作相关的标签常驻显示；
   其余状态标签平时收起，悬停或聚焦时淡入（用 transition 代替 display 切换，避免布局跳动） */
.status span,
.status .dot {
  max-width: 90px;
  overflow: hidden;
  transition: opacity 0.2s ease, max-width 0.2s ease;
}
.status .st-trial,
.status .st-lucky,
.status .st-pass {
  opacity: 0;
  max-width: 0;
}
.card:hover .status .st-trial,
.card:hover .status .st-lucky,
.card:hover .status .st-pass,
.card:focus-within .status .st-trial,
.card:focus-within .status .st-lucky,
.card:focus-within .status .st-pass,
.card.fielded .status .st-field {
  opacity: 1;
  max-width: 90px;
}
/* 已上阵是常驻状态：不需要靠悬停才看到，直接保持可见（上面的覆盖确保它不被隐藏） */
.card.fielded .status .st-field {
  opacity: 1;
  max-width: 90px;
}
.status .dot {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
  flex: none;
  color: #9aa6c4;
}
.st-field {
  color: #c6d4f2;
}
.st-trial {
  color: #f7d894;
}
.st-assist {
  color: #a9d2ff;
}
.st-pass {
  color: #8fe3c6;
}
.st-lucky {
  color: #f6a8cc;
}
.ei {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 2px 5px;
  border-radius: 7px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  color: #f6dc9f;
  background: rgba(7, 11, 23, 0.92);
  border: 1px solid rgba(228, 189, 122, 0.55);
  transition: all 0.18s;
  line-height: 1.35;
}
.ei:hover {
  background: rgba(228, 189, 122, 0.22);
  color: #fff3d8;
  border-color: var(--gold-bright);
}
.blocked-mask {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(8, 9, 20, 0.42);
  pointer-events: none;
}
.blocked-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #ffc3cb;
  background: rgba(57, 13, 22, 0.93);
  border: 1px solid rgba(255, 125, 140, 0.55);
  white-space: nowrap;
}
.info {
  padding: 8px 6px 9px;
  text-align: center;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  background: linear-gradient(180deg, rgba(15, 23, 44, 0.9), rgba(9, 14, 28, 0.95));
}
.name {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ink);
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card:not(.usable) .name {
  color: #8b94ad;
}
.meta {
  margin-top: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--muted);
  white-space: nowrap;
}
.meta span {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.meta span :deep(.glyph) {
  opacity: 0.9;
}
.meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #66718d;
}
</style>
