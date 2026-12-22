<script setup lang="ts">
import { computed } from 'vue'
import { byId } from '../data/characters'
import { dragState, isDragSuppressed, startDrag } from '../composables/useDrag'
import { banHit, eiOf, isAssist, isTrial } from '../lib/rules'
import { clearTeam, openEi, openSlotPicker, openTeamPicker, removeFromSlot, state } from '../store'
import { isNarrow } from '../composables/useViewport'
import { markImgBroken } from '../lib/img'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'
import { ELEMENT_COLORS, PATH_COLORS } from '../data/characters'

const props = defineProps<{ ti: number }>()
const team = computed(() => state.teams[props.ti] ?? [])
const slotIndexes = [0, 1, 2, 3]

function charOf(id: number) {
  return byId(id)
}

function isOverSlot(si: number) {
  return dragState.active && dragState.overKey === `slot:${props.ti}:${si}`
}

function onSlotDown(e: PointerEvent, id: number, si: number) {
  startDrag(e, { from: 'slot', id, ti: props.ti, si }, { w: 76, h: 106 })
}

function onFilledClick(id: number) {
  if (isDragSuppressed()) return
  openEi(id)
}

function onEmptyClick(si: number) {
  if (isDragSuppressed()) return
  if (isNarrow.value) openTeamPicker(props.ti)
  else openSlotPicker(props.ti, si)
}

function onClear() {
  clearTeam(props.ti)
}

function kindOf(id: number) {
  if (isAssist(state, id)) return 'assist'
  if (isTrial(state, id) && !state.owned[id]) return 'trial'
  return ''
}
</script>

<template>
  <article
    class="team-card"
    :class="{ complete: team.length === 4, receiving: dragState.active && dragState.overKey === `team:${ti}` }"
    :data-drop-team="ti"
  >
    <header class="team-head">
      <div class="team-title">
        <span class="team-index">{{ String(ti + 1).padStart(2, '0') }}</span>
        <span class="team-name">第 {{ ti + 1 }} 队</span>
      </div>
      <div class="team-tools">
        <span class="team-count"><b>{{ team.length }}</b>/4</span>
        <button class="team-tool" type="button" title="从名册中挑选 1–4 人整队替换" @click="openTeamPicker(ti)">
          <UiIcon name="edit" :size="13" /><span>换人</span>
        </button>
        <button
          class="team-tool icon-only"
          type="button"
          title="清空本队"
          :disabled="!team.length"
          @click="onClear"
        >
          <UiIcon name="trash" :size="14" />
        </button>
      </div>
    </header>

    <div class="slots">
      <template v-for="si in slotIndexes" :key="si">
        <div
          v-if="team[si] !== undefined"
          class="slot filled"
          :class="{
            violate: !!banHit(state, team[si]),
            'drop-over': isOverSlot(si),
            'is-assist': isAssist(state, team[si]),
          }"
          :data-drop-slot="`${ti}:${si}`"
          :title="`${charOf(team[si])?.name} · ${banHit(state, team[si]) ? '违反本期规则：' + banHit(state, team[si]) : '点击调整星魂与光锥叠影'}`"
          @pointerdown="onSlotDown($event, team[si], si)"
          @click="onFilledClick(team[si])"
        >
          <div class="slot-art">
            <span class="slot-fallback" aria-hidden="true">{{ charOf(team[si])?.name.slice(0, 1) }}</span>
            <img
              :src="charOf(team[si])?.img"
              :alt="charOf(team[si])?.name"
              draggable="false"
              loading="lazy"
              @error="markImgBroken"
            />
            <div class="slot-shade"></div>
            <span class="slot-role" :class="{ leader: si === 0, ban: !!banHit(state, team[si]) }">
              {{ banHit(state, team[si]) ? '违规' : si === 0 ? '队长' : si + 1 }}
            </span>
            <button
              class="slot-rm"
              type="button"
              aria-label="撤下"
              title="撤下"
              @click.stop="removeFromSlot(ti, si)"
            >
              <UiIcon name="close" :size="11" />
            </button>
            <span v-if="kindOf(team[si])" class="slot-kind" :class="kindOf(team[si])">
              {{ kindOf(team[si]) === 'assist' ? '助战' : '试用' }}
            </span>
            <span v-if="eiOf(state, team[si])" class="slot-ei">
              {{ eiOf(state, team[si])?.e }}+{{ eiOf(state, team[si])?.s }}
            </span>
          </div>
          <div class="slot-name">{{ charOf(team[si])?.name }}</div>
        </div>

        <button
          v-else
          class="slot empty"
          :class="{ 'drop-over': isOverSlot(si) }"
          type="button"
          :data-drop-slot="`${ti}:${si}`"
          :title="`第 ${ti + 1} 队 · ${si === 0 ? '队长位' : `第 ${si + 1} 位`} — 点击选择角色`"
          @click="onEmptyClick(si)"
        >
          <span class="slot-plus"><UiIcon name="plus" :size="16" /></span>
          <span class="slot-empty-label">{{ si === 0 ? '队长位' : `第 ${si + 1} 位` }}</span>
        </button>
      </template>
    </div>

    <footer v-if="team.length" class="team-foot-mini">
      <span
        v-for="id in team"
        :key="id"
        class="team-chip"
        :style="{ '--tone': PATH_COLORS[charOf(id)!.path] }"
        :title="`${charOf(id)!.name} · ${charOf(id)!.path} · ${charOf(id)!.element}`"
      >
        <GlyphIcon :name="charOf(id)!.path" :size="11" />
        <i :style="{ background: ELEMENT_COLORS[charOf(id)!.element] }"></i>
      </span>
    </footer>
  </article>
</template>

<style scoped>
.team-card {
  position: relative;
  border-radius: 16px;
  padding: 12px 12px 12px;
  background: linear-gradient(180deg, rgba(16, 25, 48, 0.86), rgba(9, 15, 30, 0.92));
  border: 1px solid rgba(255, 255, 255, 0.07);
  transition: border-color 0.22s, box-shadow 0.22s, transform 0.22s, background 0.22s;
}
.team-card:hover {
  border-color: rgba(228, 189, 122, 0.2);
}
.team-card.complete {
  border-color: rgba(228, 189, 122, 0.32);
  background: linear-gradient(180deg, rgba(22, 31, 56, 0.9), rgba(10, 16, 32, 0.94));
  box-shadow: inset 0 1px 0 rgba(247, 224, 176, 0.08);
}
.team-card.receiving {
  border-color: rgba(228, 189, 122, 0.72);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.12), 0 18px 36px -24px rgba(0, 0, 0, 0.9);
}
.team-card.complete .team-index {
  color: rgba(228, 189, 122, 0.5);
}

.team-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.team-title {
  display: flex;
  align-items: baseline;
  gap: 7px;
  min-width: 0;
}
.team-index {
  font-family: var(--font-latin);
  font-size: 11px;
  letter-spacing: 0.14em;
  color: rgba(228, 189, 122, 0.32);
  transition: color 0.2s;
}
.team-name {
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--ink);
  white-space: nowrap;
}
.team-tools {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 3px;
}
.team-count {
  font-size: 11px;
  color: #77819b;
  font-variant-numeric: tabular-nums;
  margin-right: 3px;
  white-space: nowrap;
}
.team-count b {
  color: var(--gold);
  font-weight: 600;
  font-size: 12px;
}
.team-tool {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 7px;
  border-radius: 8px;
  font-size: 11px;
  color: #8c96b0;
  transition: all 0.18s;
}
.team-tool:hover:not(:disabled) {
  color: var(--gold-bright);
  background: rgba(228, 189, 122, 0.09);
}
.team-tool.icon-only {
  width: 26px;
  padding: 0;
  justify-content: center;
}
.team-tool.icon-only:hover:not(:disabled) {
  color: #ffb3bd;
  background: rgba(255, 125, 140, 0.1);
}
.team-tool:disabled {
  opacity: 0.28;
  cursor: not-allowed;
}

.slots {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px;
}
.slot {
  position: relative;
  border-radius: 10px;
  min-width: 0;
  transition: border-color 0.18s, box-shadow 0.18s, transform 0.18s, background 0.18s;
}
.slot.filled {
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  -webkit-touch-callout: none;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #0a1122;
  overflow: hidden;
}
.slot.filled:hover {
  border-color: rgba(228, 189, 122, 0.55);
  transform: translateY(-2px);
  box-shadow: 0 10px 20px -14px rgba(0, 0, 0, 0.95);
}
.slot.filled.violate {
  border-color: rgba(255, 125, 140, 0.58);
}
.slot.filled.drop-over {
  border-color: var(--gold-bright);
  box-shadow: 0 0 0 2px rgba(228, 189, 122, 0.3);
  transform: translateY(-2px);
}
.slot.filled.is-assist {
  border-color: rgba(148, 197, 255, 0.3);
}
.slot-art {
  position: relative;
  aspect-ratio: 4 / 5;
  overflow: hidden;
  background: radial-gradient(120% 100% at 50% 20%, #213158, #0a1327);
}
.slot-fallback {
  display: none;
  position: absolute;
  inset: 0;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 26px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.55);
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  pointer-events: none;
}
.slot-art.img-broken .slot-fallback {
  display: grid;
}
.slot-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.slot.filled:hover .slot-art img {
  transform: scale(1.06);
}
.slot-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(4, 7, 16, 0.55) 0%, transparent 30%, transparent 55%, rgba(4, 7, 16, 0.88) 100%);
  pointer-events: none;
}
.slot-role {
  position: absolute;
  top: 4px;
  left: 4px;
  padding: 1px 5px;
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #d5def6;
  background: rgba(7, 11, 23, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.1);
  letter-spacing: 0.02em;
  pointer-events: none;
}
.slot-role.leader {
  color: #2a1e08;
  background: linear-gradient(135deg, #f6dfae, #d2a862);
  border-color: transparent;
  font-weight: 700;
}
.slot-role.ban {
  color: #ffd3d9;
  background: rgba(84, 21, 32, 0.86);
  border-color: rgba(255, 125, 140, 0.6);
}
.slot-rm {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #e4e9f7;
  background: rgba(6, 10, 21, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.14);
  opacity: 0;
  transform: scale(0.85);
  transition: all 0.18s;
}
.slot.filled:hover .slot-rm,
.slot.filled:focus-within .slot-rm {
  opacity: 1;
  transform: scale(1);
}
.slot-rm:hover {
  background: rgba(255, 125, 140, 0.85);
  border-color: transparent;
  color: #2a060c;
}
@media (hover: none) {
  .slot-rm {
    opacity: 1;
    transform: none;
  }
}
.slot-kind {
  position: absolute;
  left: 5px;
  bottom: 6px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.02em;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.95);
  pointer-events: none;
}
.slot-kind.trial {
  color: #f7d894;
}
.slot-kind.assist {
  color: #a9d2ff;
}
.slot-ei {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 1px 4px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #f6dc9f;
  background: rgba(7, 11, 23, 0.93);
  border: 1px solid rgba(228, 189, 122, 0.5);
  line-height: 1.4;
  pointer-events: none;
}
.slot-name {
  padding: 5px 2px 6px;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0;
  text-align: center;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: linear-gradient(180deg, rgba(15, 23, 44, 0.9), rgba(9, 14, 28, 0.96));
  line-height: 1.3;
}

.slot.empty {
  aspect-ratio: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 10px 2px;
  border: 1px dashed rgba(228, 196, 138, 0.18);
  background: rgba(9, 15, 30, 0.45);
  color: #6f7b97;
  cursor: pointer;
}
.slot.empty:hover {
  border-color: rgba(228, 189, 122, 0.6);
  background: rgba(228, 189, 122, 0.06);
  color: var(--gold-bright);
}
.slot.empty.drop-over {
  border-color: var(--gold-bright);
  border-style: solid;
  background: rgba(228, 189, 122, 0.12);
  color: var(--gold-bright);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.12) inset;
}
.slot-plus {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  border: 1px solid currentColor;
  opacity: 0.75;
  transition: all 0.18s;
}
.slot.empty:hover .slot-plus {
  transform: rotate(90deg);
  opacity: 1;
}
.slot-empty-label {
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.team-foot-mini {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  min-height: 24px;
}
.team-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 17px;
  padding: 0 5px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.035);
  color: var(--tone, var(--gold));
  font-size: 10px;
}
.team-chip i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  display: inline-block;
}
</style>
