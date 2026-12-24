<script setup lang="ts">
import { computed, ref } from 'vue'
import { byId, PATH_COLORS } from '../data/characters'
import { dragState, isDragSuppressed, startDrag } from '../composables/useDrag'
import { toast } from '../composables/useFeedback'
import { isNarrow } from '../composables/useViewport'
import { markImgBroken } from '../lib/img'
import { banHit, isAssist, isTrial } from '../lib/rules'
import { exportTeamsImage } from '../lib/exportImage'
import { SLOTS, TEAM_COUNT, TEAM_SIZE } from '../types'
import {
  clearAllTeams,
  openAssistPicker,
  openEi,
  releaseAssist,
  state,
} from '../store'
import TeamCard from './TeamCard.vue'
import UiIcon from './UiIcon.vue'

const exporting = ref(false)

const assist = computed(() => {
  const a = state.mode.assist
  return a && byId(a.id) ? a : null
})
const assistChar = computed(() => (assist.value ? byId(assist.value.id) : null))
const assistBlock = computed(() => (assist.value ? banHit(state, assist.value.id) : ''))
const borrowed = computed(() => {
  const a = assist.value
  if (!a) return false
  return !state.owned[a.id] && !isTrial(state, a.id)
})
const assistPlace = computed(() => {
  const a = assist.value
  if (!a) return null
  for (let ti = 0; ti < state.teams.length; ti++) {
    const si = state.teams[ti].indexOf(a.id)
    if (si >= 0) return { ti, si }
  }
  return null
})

const assistTip = computed(() => {
  const c = assistChar.value
  if (!c) return ''
  let t = `${c.name}（助战）· ${c.path} · ${c.element}`
  if (assistBlock.value) t += ` — 违反本期规则：${assistBlock.value}`
  else if (isNarrow.value) t += ' — 点击更换助战角色；点右侧「几+几」调整星魂与光锥'
  else t += ' — 点击更换助战角色；拖入队伍格子即可上阵；点「几+几」调整'
  return t
})

function onAssistDown(e: PointerEvent) {
  const a = assist.value
  if (!a || isNarrow.value) return
  startDrag(e, { from: 'assist', id: a.id }, { w: 96, h: 64 })
}

function onAssistClick() {
  if (isDragSuppressed()) return
  openAssistPicker()
}

function onRemoveAssist() {
  if (isDragSuppressed()) return
  releaseAssist()
}

async function onExportImage() {
  if (exporting.value) return
  exporting.value = true
  try {
    await exportTeamsImage(state)
    toast(`已导出 ${TEAM_COUNT} 队阵容图`, 'ok')
  } catch (err) {
    toast(`阵容图生成失败：${(err as Error)?.message || err}`, 'error')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <section class="panel teams-panel">
    <header class="panel-head">
      <div>
        <div class="eyebrow">FORMATION · {{ TEAM_COUNT }} TEAMS × {{ TEAM_SIZE }}</div>
        <h2 class="panel-h2">阵容编排<span class="h2-count">{{ SLOTS }}</span></h2>
      </div>
      <p class="panel-note d-only">每队 4 人 · 点击已上阵角色调整星魂与光锥</p>
    </header>

    <div class="assist-zone" :class="{ set: !!assist, violate: !!assistBlock }">
      <div class="assist-label">
        <span class="assist-mark"><UiIcon name="spark" :size="13" /></span>
        <div class="assist-copy">
          <div class="assist-title">助战席位</div>
          <div class="assist-desc">可借用 1 名任意角色 · 默认 6+5 · 不占拥有限制</div>
        </div>
      </div>

      <button v-if="!assist" class="assist-empty" type="button" @click="openAssistPicker">
        <UiIcon name="plus" :size="15" /><span>选择助战角色</span>
      </button>

      <div
        v-else
        class="assist-person"
        :title="assistTip"
        @pointerdown="onAssistDown"
        @click="onAssistClick"
      >
        <div class="ap-art">
          <span class="ap-fallback" aria-hidden="true">{{ assistChar?.name.slice(0, 1) }}</span>
          <img :src="assistChar?.img" :alt="assistChar?.name" draggable="false" @error="markImgBroken" />
        </div>
        <div class="ap-info">
          <div class="ap-name">
            <span class="ap-glyph" :style="{ color: assistChar ? PATH_COLORS[assistChar.path] : undefined }">
              <UiIcon name="spark" :size="11" />
            </span>
            {{ assistChar?.name }}
            <span v-if="borrowed" class="ap-tag">借入</span>
            <span v-else-if="assistChar && isAssist(state, assistChar.id) && state.owned[assistChar.id]" class="ap-tag owned">已拥有</span>
            <span v-if="assistBlock" class="ap-tag warn">本期禁用</span>
          </div>
          <div class="ap-sub">
            {{ assistPlace ? `已上阵 · 第 ${assistPlace.ti + 1} 队 · 第 ${assistPlace.si + 1} 位` : '尚未上阵 · 拖入右侧队伍格子' }}
          </div>
        </div>
        <button
          class="ap-ei"
          type="button"
          :title="`星魂 ${assist?.e} · 光锥叠影 ${assist?.s}（点击调整）`"
          @click.stop="assist && openEi(assist.id, 'assist')"
        >
          {{ assist?.e }}+{{ assist?.s }}
        </button>
        <button class="ap-rm" type="button" aria-label="移除助战角色" title="移除助战角色" @click.stop="onRemoveAssist">
          <UiIcon name="close" :size="14" />
        </button>
      </div>
    </div>

    <div class="teams-grid">
      <TeamCard v-for="ti in TEAM_COUNT" :key="ti" :ti="ti - 1" />
    </div>

    <div v-if="dragState.active" class="drag-banner">
      <UiIcon name="spark" :size="12" />拖到任意队伍格子即可上阵 / 交换位置
    </div>

    <footer class="teams-foot">
      <p class="foot-hint">
        点击已上阵角色可调整<strong>星魂与光锥叠影</strong>；点击空位选人；拖动可换位、跨队交换。
      </p>
      <div class="foot-actions">
        <button class="btn btn-sm" type="button" :disabled="exporting" @click="onExportImage">
          <UiIcon name="image" :size="14" />{{ exporting ? '绘制中…' : '导出阵容图' }}
        </button>
        <button class="btn btn-quiet btn-sm" type="button" @click="clearAllTeams">
          <UiIcon name="trash" :size="13" />清空全部队伍
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.teams-panel {
  padding: 20px 20px 16px;
}

/* 助战席位 */
.assist-zone {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 16px;
  border: 1px solid rgba(232, 197, 134, 0.2);
  background:
    radial-gradient(120% 160% at 0% 50%, rgba(232, 197, 134, 0.12), transparent 55%),
    linear-gradient(90deg, rgba(232, 197, 134, 0.06), rgba(232, 197, 134, 0.01) 60%),
    rgba(7, 11, 23, 0.4);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.assist-zone.set {
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
}
.assist-zone.violate {
  border-color: rgba(255, 125, 140, 0.42);
}
.assist-label {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
  width: 190px;
}
.assist-mark {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #1c1407;
  background: linear-gradient(135deg, #f7e0b0, #cfa25c);
  box-shadow: 0 0 18px -4px rgba(228, 189, 122, 0.55);
  flex: none;
}
.assist-title {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--gold-bright);
  line-height: 1.3;
}
.assist-desc {
  margin-top: 2px;
  font-size: 10.5px;
  line-height: 1.5;
  color: #8a93ab;
}
.assist-empty {
  flex: 1;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-radius: 10px;
  border: 1px dashed rgba(228, 196, 138, 0.34);
  color: var(--gold);
  font-size: 12.5px;
  letter-spacing: 0.02em;
  transition: all 0.2s;
  background: rgba(6, 10, 22, 0.3);
}
.assist-empty:hover {
  border-color: var(--gold-bright);
  background: rgba(228, 189, 122, 0.1);
  color: #fff1d6;
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.07);
}

.assist-person {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 8px 5px 6px;
  border-radius: 11px;
  background: rgba(13, 21, 42, 0.82);
  border: 1px solid rgba(228, 189, 122, 0.28);
  cursor: pointer;
  user-select: none;
  transition: all 0.2s;
}
.assist-person:hover {
  border-color: rgba(228, 189, 122, 0.62);
  background: rgba(20, 30, 56, 0.92);
}
.ap-art {
  width: 42px;
  height: 42px;
  border-radius: 9px;
  overflow: hidden;
  flex: none;
  background: #101a33;
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.ap-fallback {
  display: none;
  position: absolute;
  inset: 0;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.55);
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  pointer-events: none;
}
.ap-art {
  position: relative;
}
.ap-art.img-broken .ap-fallback {
  display: grid;
}
.ap-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}
.ap-info {
  flex: 1;
  min-width: 0;
}
.ap-name {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ap-glyph {
  display: inline-flex;
}
.ap-tag {
  font-size: 9.5px;
  font-weight: 600;
  padding: 1px 5px;
  border-radius: 5px;
  color: #cfe2ff;
  background: rgba(120, 165, 235, 0.16);
  border: 1px solid rgba(120, 165, 235, 0.32);
  line-height: 1.5;
  flex: none;
}
.ap-tag.owned {
  color: #f5d99d;
  background: rgba(228, 189, 122, 0.12);
  border-color: rgba(228, 189, 122, 0.3);
}
.ap-tag.warn {
  color: #ffc3cb;
  background: rgba(255, 125, 140, 0.14);
  border-color: rgba(255, 125, 140, 0.42);
}
.ap-sub {
  margin-top: 2px;
  font-size: 10.5px;
  color: #8a93ab;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ap-ei {
  flex: none;
  padding: 4px 9px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--gold-bright);
  background: rgba(228, 189, 122, 0.1);
  border: 1px solid rgba(228, 189, 122, 0.42);
  transition: all 0.18s;
}
.ap-ei:hover {
  background: rgba(228, 189, 122, 0.24);
  border-color: var(--gold-bright);
  color: #fff5e2;
}
.ap-rm {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #8f99b3;
  transition: all 0.18s;
}
.ap-rm:hover {
  color: #ffc3cb;
  background: rgba(255, 125, 140, 0.14);
}

/* 八队 */
.teams-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(252px, 1fr));
  gap: 12px;
}
.drag-banner {
  margin-top: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  color: var(--gold-bright);
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px dashed rgba(228, 189, 122, 0.4);
  background: rgba(228, 189, 122, 0.06);
}
.teams-foot {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.055);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.foot-hint {
  flex: 1;
  min-width: 200px;
  font-size: 11.5px;
  line-height: 1.65;
  color: #7e88a3;
}
.foot-hint strong {
  color: #c7b48d;
  font-weight: 500;
}
.foot-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

@media (max-width: 980px) {
  .teams-panel {
    padding: 18px 14px 14px;
  }
  .assist-zone {
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px;
  }
  .assist-label {
    width: 100%;
  }
  .assist-desc {
    font-size: 10.5px;
  }
  .assist-empty {
    flex: 1 1 100%;
    height: 40px;
  }
  .assist-person {
    flex: 1 1 100%;
  }
}
@media (max-width: 420px) {
  .teams-grid {
    grid-template-columns: 1fr;
  }
  .foot-actions {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
