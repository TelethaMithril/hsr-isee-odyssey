<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CHARACTERS, ELEMENTS, ELEMENT_COLORS, PATHS, PATH_COLORS, byId } from '../data/characters'
import { roleTagsOf } from '../data/roleTags'
import { toast } from '../composables/useFeedback'
import { markImgBroken } from '../lib/img'
import {
  banHit,
  blockInfo,
  formGroupOf,
  isAssist,
  isBanned,
  isFeatured,
  isLucky,
  isPass,
  isTrial,
  ownedOrTrial,
  sortForAssist,
  sortForMode,
} from '../lib/rules'
import {
  chooseAssist,
  closePicker,
  pickForSlot,
  pickForTeam,
  state,
  ui,
} from '../store'
import { ROLE_TAGS, type Character, type RoleTag } from '../types'
import BaseModal from './BaseModal.vue'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const query = ref('')
const selected = ref<number[]>([])
/** 弹窗通用筛选：命途 / 属性 / 星级 / 定位（调整阵容、选择角色、选择助战共用一套） */
const pickFilters = reactive({ path: '', ele: '', rarity: '', role: '' as RoleTag | '' })

const open = computed(() => ui.picker.open)
const mode = computed(() => ui.picker.mode)
const targetTi = computed(() => ui.picker.ti)

watch(
  () => ui.picker,
  (p) => {
    if (!p.open) return
    query.value = ''
    selected.value = p.mode === 'team' ? p.initial.slice(0, 4) : []
    pickFilters.path = ''
    pickFilters.ele = ''
    pickFilters.rarity = ''
    pickFilters.role = ''
  },
  { immediate: true },
)

const title = computed(() => {
  if (mode.value === 'assist') return '选择助战角色'
  if (mode.value === 'team') return `第 ${targetTi.value + 1} 队 · 调整阵容`
  return `第 ${targetTi.value + 1} 队 · 第 ${ui.picker.si + 1} 位 · 选择角色`
})

const subtitle = computed(() => {
  if (mode.value === 'assist') return '任意角色均可借用（含已拥有、未拥有）· 选定后默认 6+5 · 本期禁用角色不可助战'
  if (mode.value === 'team') return '选择 1–4 名可使用角色，按点击顺序入队；已在其他队伍的角色会移到本队'
  return '点击角色即可放入该位置；已在队伍中的角色不会重复出现'
})

const teamBlockMsg = (c: Character): string => {
  const ban = banHit(state, c.id)
  if (ban) return `本期禁用了${ban}，该角色不可上阵（畅行旅伴除外）`
  const g = formGroupOf(c.id)
  if (g) {
    for (let ti = 0; ti < state.teams.length; ti++) {
      if (ti === targetTi.value) continue
      for (const x of state.teams[ti]) {
        if (x !== c.id && formGroupOf(x) === g) {
          return `${g}只能上阵一个形态，请先移除「${byId(x)?.name ?? ''}」`
        }
      }
    }
  }
  return ''
}

const pickerBlockMsg = (c: Character): string => {
  if (mode.value === 'assist') {
    const ban = banHit(state, c.id)
    return ban ? `本期禁用了${ban}，该角色不可助战（畅行旅伴除外）` : ''
  }
  if (mode.value === 'team') return teamBlockMsg(c)
  return blockInfo(state, c.id)?.msg ?? ''
}

const hasPickFilter = computed(
  () => !!(query.value.trim() || pickFilters.path || pickFilters.ele || pickFilters.rarity || pickFilters.role),
)

const pool = computed(() => {
  const q = query.value.trim().toLowerCase()
  let base: Character[]
  if (mode.value === 'assist') {
    base = [...CHARACTERS]
  } else {
    base = CHARACTERS.filter((c) => ownedOrTrial(state, c.id))
    if (mode.value === 'slot') {
      const used = new Set<number>()
      state.teams.forEach((t) => t.forEach((id) => used.add(id)))
      base = base.filter((c) => !used.has(c.id))
    }
  }
  // 三个模式统一走同一套筛选（命途 / 属性 / 星级 / 定位）
  base = base.filter((c) => {
    if (pickFilters.path && c.path !== pickFilters.path) return false
    if (pickFilters.ele && c.element !== pickFilters.ele) return false
    if (pickFilters.rarity && `${c.rarity}` !== pickFilters.rarity) return false
    if (pickFilters.role && !roleTagsOf(c.id).includes(pickFilters.role)) return false
    return true
  })
  const sorted = mode.value === 'assist' ? sortForAssist(state, base) : sortForMode(state, base)
  if (!q) return sorted
  return sorted.filter((c) => c.name.toLowerCase().includes(q))
})

const othersCount = computed(() => pool.value.length)

function togglePickFilter(key: 'path' | 'ele' | 'rarity', value: string) {
  pickFilters[key] = pickFilters[key] === value ? '' : value
}

function togglePickRole(role: RoleTag) {
  pickFilters.role = pickFilters.role === role ? '' : role
}

function resetPickFilters() {
  pickFilters.path = ''
  pickFilters.ele = ''
  pickFilters.rarity = ''
  pickFilters.role = ''
  query.value = ''
}

function placeLabel(id: number): string {
  for (let ti = 0; ti < state.teams.length; ti++) {
    if (state.teams[ti].includes(id)) return `第 ${ti + 1} 队`
  }
  return ''
}

function selectedIndex(id: number) {
  return mode.value === 'team' ? selected.value.indexOf(id) : -1
}

function tagsOf(c: Character) {
  const arr: string[] = []
  if (isTrial(state, c.id) && !state.owned[c.id]) arr.push('试用')
  if (isPass(state, c.id)) arr.push('畅行')
  if (isLucky(state, c.id)) arr.push('吉运')
  if (isAssist(state, c.id) && mode.value === 'assist') arr.push('当前助战')
  return arr
}

function tipOf(c: Character) {
  const blk = pickerBlockMsg(c)
  if (blk) return `${c.name} — ${blk}`
  const extra = tagsOf(c)
  return `${c.name}${extra.length ? ' · ' + extra.join(' · ') : ''}`
}

function onPick(c: Character) {
  if (pickerBlockMsg(c)) {
    toast(pickerBlockMsg(c), 'error')
    return
  }
  if (mode.value === 'assist') {
    chooseAssist(c.id)
    return
  }
  if (mode.value === 'slot') {
    pickForSlot(c.id)
    return
  }
  toggleSelect(c)
}

function toggleSelect(c: Character) {
  const id = c.id
  const at = selected.value.indexOf(id)
  if (at >= 0) {
    selected.value.splice(at, 1)
    return
  }
  const msg = teamBlockMsg(c)
  if (msg) {
    toast(msg, 'error')
    return
  }
  const g = formGroupOf(id)
  if (g && selected.value.some((x) => x !== id && formGroupOf(x) === g)) {
    toast(`${g}只能上阵一个形态，请先取消已选中的同形态角色`, 'error')
    return
  }
  if (selected.value.length >= 4) {
    toast('同一队最多 4 人，请先取消已选中的角色', 'error')
    return
  }
  selected.value.push(id)
}

function confirmTeam() {
  if (!selected.value.length) {
    toast('至少选择 1 名角色', 'error')
    return
  }
  pickForTeam(selected.value)
}
</script>

<template>
  <BaseModal
    :open="open"
    :title="title"
    :subtitle="subtitle"
    eyebrow="SELECT CHARACTER"
    width="780px"
    :rows="2"
    class="picker-modal"
    @close="closePicker"
  >
    <div class="picker-search">
      <UiIcon name="search" :size="16" />
      <input v-model="query" type="text" placeholder="搜索角色名…" autocomplete="off" spellcheck="false" />
      <button v-if="query" class="picker-clear" type="button" aria-label="清空搜索" @click="query = ''">
        <UiIcon name="close" :size="13" />
      </button>
      <span class="picker-count">{{ pool.length }} 名可选</span>
    </div>

    <div class="pick-filters">
      <div class="pick-filter-row">
        <span class="pf-label">命途</span>
        <div class="pf-chips">
          <button class="chip" :class="{ on: !pickFilters.path }" type="button" @click="pickFilters.path = ''">全部</button>
          <button
            v-for="pn in PATHS"
            :key="pn"
            class="chip chip-glyph"
            :class="{ on: pickFilters.path === pn }"
            type="button"
            @click="togglePickFilter('path', pn)"
          >
            <GlyphIcon :name="pn" :size="12" />{{ pn }}
          </button>
        </div>
      </div>
      <div class="pick-filter-row">
        <span class="pf-label">属性</span>
        <div class="pf-chips">
          <button class="chip" :class="{ on: !pickFilters.ele }" type="button" @click="pickFilters.ele = ''">全部</button>
          <button
            v-for="el in ELEMENTS"
            :key="el"
            class="chip chip-glyph"
            :class="{ on: pickFilters.ele === el }"
            type="button"
            @click="togglePickFilter('ele', el)"
          >
            <GlyphIcon :name="el" :size="12" />{{ el }}
          </button>
        </div>
      </div>
      <div class="pick-filter-row">
        <span class="pf-label">星级</span>
        <div class="pf-chips">
          <button class="chip" :class="{ on: !pickFilters.rarity }" type="button" @click="pickFilters.rarity = ''">全部</button>
          <button class="chip" :class="{ on: pickFilters.rarity === '5' }" type="button" @click="togglePickFilter('rarity', '5')">
            5<span class="mini-star">★</span>
          </button>
          <button class="chip" :class="{ on: pickFilters.rarity === '4' }" type="button" @click="togglePickFilter('rarity', '4')">
            4<span class="mini-star">★</span>
          </button>
        </div>
      </div>
      <div class="pick-filter-row">
        <span class="pf-label">定位</span>
        <div class="pf-chips">
          <button class="chip" :class="{ on: !pickFilters.role }" type="button" @click="pickFilters.role = ''">全部</button>
          <button
            v-for="role in ROLE_TAGS"
            :key="role"
            class="chip"
            :class="{ on: pickFilters.role === role }"
            type="button"
            @click="togglePickRole(role)"
          >
            {{ role }}
          </button>
          <button v-if="hasPickFilter" class="chip chip-reset" type="button" @click="resetPickFilters">
            <UiIcon name="reset" :size="12" />清空筛选
          </button>
        </div>
      </div>
    </div>

    <div v-if="pool.length" class="pick-grid">
      <button
        v-for="c in pool"
        :key="c.id"
        class="pick"
        :class="{
          on: selectedIndex(c.id) >= 0,
          blocked: !!pickerBlockMsg(c),
          assist: mode === 'assist',
        }"
        type="button"
        :disabled="!!pickerBlockMsg(c)"
        :title="tipOf(c)"
        @click="onPick(c)"
      >
        <div class="pick-art">
          <span class="pick-fallback" aria-hidden="true">{{ c.name.slice(0, 1) }}</span>
          <img :src="c.img" :alt="c.name" draggable="false" loading="lazy" @error="markImgBroken" />
          <span v-if="selectedIndex(c.id) >= 0" class="pick-order">{{ selectedIndex(c.id) + 1 }}</span>
          <span v-if="mode === 'team' && placeLabel(c.id)" class="pick-place">
            {{ placeLabel(c.id) }}
          </span>
          <span v-if="mode === 'assist' && placeLabel(c.id)" class="pick-place is-fielded">
            {{ placeLabel(c.id) }}
          </span>
          <span v-if="isAssist(state, c.id) && mode === 'assist'" class="pick-current">
            <UiIcon name="check" :size="11" />
          </span>
          <span v-if="pickerBlockMsg(c)" class="pick-block">禁</span>
          <div class="pick-shade"></div>
          <span class="pick-stars" aria-hidden="true">{{ '★'.repeat(c.rarity) }}</span>
        </div>
        <div class="pick-name">{{ c.name }}</div>
        <div class="pick-meta">
          <span :style="{ color: PATH_COLORS[c.path] }"><GlyphIcon :name="c.path" :size="11" />{{ c.path }}</span>
          <i></i>
          <span :style="{ color: ELEMENT_COLORS[c.element] }"><GlyphIcon :name="c.element" :size="11" />{{ c.element }}</span>
        </div>
        <div v-if="isFeatured(state, c.id) || isBanned(state, c.id)" class="pick-meta pick-meta-tags">
          <span v-if="isLucky(state, c.id)" class="pm-tag lucky">吉运</span>
          <span v-if="isTrial(state, c.id)" class="pm-tag trial">试用</span>
          <span v-if="isBanned(state, c.id)" class="pm-tag ban">禁用</span>
        </div>
      </button>
    </div>
    <div v-else class="pick-empty">
      <UiIcon name="search" :size="26" />
      <p>
        {{
          mode === 'slot'
            ? '没有可添加的角色（需已拥有 / 本期试用 / 助战，且不在其他队伍）'
            : '没有符合条件的角色'
        }}
      </p>
      <button v-if="hasPickFilter" class="btn btn-sm" type="button" @click="resetPickFilters">
        清空筛选
      </button>
    </div>

    <template #footer>
      <span v-if="mode === 'team'" class="foot-note">已选 {{ selected.length }} / 4</span>
      <span v-else-if="mode === 'assist'" class="foot-note">助战角色可在阵容中拖入队伍 · 点击「几+几」调整星魂与光锥</span>
      <span v-else class="foot-note">共 {{ othersCount }} 名可使用角色</span>
      <button class="btn btn-quiet" type="button" @click="closePicker">取消</button>
      <button v-if="mode === 'team'" class="btn btn-gold" type="button" :disabled="!selected.length" @click="confirmTeam">
        <UiIcon name="check" :size="15" />确定布阵（{{ selected.length }}/4）
      </button>
    </template>
  </BaseModal>
</template>

<style scoped>
.picker-search {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 42px;
  padding: 0 12px 0 14px;
  border-radius: 12px;
  background: rgba(5, 9, 20, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.picker-search:focus-within {
  border-color: rgba(228, 189, 122, 0.52);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.09);
}
.picker-search > :deep(.uicon) {
  color: var(--gold-dim);
  flex: none;
}
.picker-search input {
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  outline: none;
  font-size: 13.5px;
  color: var(--ink);
}
.picker-search input::placeholder {
  color: #5f6a86;
}
.picker-clear {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
}
.picker-clear:hover {
  color: var(--gold-bright);
}
.picker-count {
  flex: none;
  font-size: 11px;
  color: #7d88a2;
  white-space: nowrap;
  padding-left: 8px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
}

/* 网格：高度固定为 2 行卡片（不管列表只有 1 行还是 10 行都不变），超出时内部滚动。
   --pick-row 是单张卡片的高度：上方 1:1 立绘 + 下方姓名/命途/标签 ≈ 0.52 个立绘高 */
.pick-grid {
  --pick-row: calc(var(--pick-col, 130px) * 1.52);
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--pick-col, 130px), 1fr));
  gap: 9px;
  grid-auto-rows: var(--pick-row);
  /* 2 行卡片 + 1 条行间距 + 上下内边距(3+4=7px)，正好露出两行，不露第三行 */
  height: calc(var(--pick-row) * 2 + 9px + 7px);
  overflow-y: auto;
  padding: 3px 6px 4px 2px;
  scrollbar-gutter: stable;
  box-sizing: border-box;
}
.pick-grid > .pick {
  height: var(--pick-row);
  display: flex;
  flex-direction: column;
}
.pick-grid > .pick .pick-art {
  aspect-ratio: auto;
  height: calc(var(--pick-col, 130px));
  flex: none;
}
.pick-grid > .pick .pick-name {
  flex: none;
}
/* 只有 1 行数据时也保持同样的 2 行高度，不塌缩 */
.pick-grid.is-short {
  min-height: calc(var(--pick-row) * 2 + 9px + 8px);
}
.pick {
  position: relative;
  text-align: left;
  border-radius: 12px;
  overflow: hidden;
  background: linear-gradient(180deg, #121b33, #0b1224);
  border: 1px solid rgba(255, 255, 255, 0.07);
  transition: all 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
  padding: 0;
  display: block;
  width: 100%;
}
.pick:hover:not(:disabled) {
  transform: translateY(-2px);
  border-color: rgba(228, 189, 122, 0.55);
  box-shadow: 0 12px 24px -16px rgba(0, 0, 0, 0.95);
}
.pick.on {
  border-color: rgba(228, 189, 122, 0.85);
  box-shadow: 0 0 0 2px rgba(228, 189, 122, 0.22), 0 12px 24px -16px rgba(0, 0, 0, 0.95);
  background: linear-gradient(180deg, #1a2544, #0e172e);
}
.pick.blocked {
  opacity: 0.44;
  cursor: not-allowed;
}
.pick.blocked .pick-art img {
  filter: grayscale(0.7) brightness(0.7);
}
.pick-art {
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: #101a33;
}
.pick-fallback {
  display: none;
  position: absolute;
  inset: 0;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 32px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.55);
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  pointer-events: none;
}
.pick-art.img-broken .pick-fallback {
  display: grid;
}
.pick-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.35s;
}
.pick:hover:not(:disabled) .pick-art img {
  transform: scale(1.06);
}
.pick-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(4, 7, 16, 0.45) 0%, transparent 32%, transparent 70%, rgba(4, 7, 16, 0.55) 100%);
  pointer-events: none;
}
.pick-stars {
  position: absolute;
  left: 5px;
  bottom: 4px;
  font-size: 9px;
  line-height: 1;
  color: #f6d891;
  letter-spacing: 0.5px;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
  pointer-events: none;
}
.pick-order {
  position: absolute;
  top: 5px;
  left: 5px;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 800;
  color: #1c1407;
  background: linear-gradient(135deg, #f9e7c0, #d2a65f);
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45);
  z-index: 2;
}
.pick-place {
  position: absolute;
  top: 5px;
  right: 5px;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #d3def5;
  background: rgba(7, 11, 23, 0.92);
  border: 1px solid rgba(160, 180, 220, 0.28);
  z-index: 1;
}
.pick-place.is-fielded {
  color: #f1d59d;
  border-color: rgba(228, 189, 122, 0.35);
}
.pick-current {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #1c1407;
  background: linear-gradient(135deg, #f9e7c0, #d2a65f);
  z-index: 2;
}
.pick-block {
  position: absolute;
  left: 5px;
  bottom: 5px;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  color: #ffd3d9;
  background: rgba(80, 20, 30, 0.9);
  border: 1px solid rgba(255, 125, 140, 0.55);
  z-index: 2;
}
.pick-name {
  margin-top: 6px;
  padding: 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
  text-align: center;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pick-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 2px 5px 7px;
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
}
.pick-meta span {
  display: inline-flex;
  align-items: center;
  gap: 1px;
}
.pick-meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #5f6a85;
  flex: none;
}
.pick-empty {
  --pick-row: calc(var(--pick-col, 130px) * 1.52);
  margin-top: 14px;
  height: calc(var(--pick-row) * 2 + 9px + 8px);
  box-sizing: border-box;
  padding: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--muted);
  border: 1px dashed rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  text-align: center;
}
.pick-empty p {
  font-size: 12.5px;
  line-height: 1.7;
  max-width: 420px;
}
.foot-note {
  margin-right: auto;
  font-size: 11.5px;
  color: #818ba5;
  line-height: 1.6;
}

@media (max-width: 640px) {
  .pick-grid {
    --pick-col: 96px;
    grid-template-columns: repeat(auto-fill, minmax(var(--pick-col), 1fr));
    gap: 8px;
    max-height: 50vh;
  }
  .foot-note {
    flex-basis: 100%;
  }
  .picker-count {
    display: none;
  }
}
.pick-filters {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.pick-filter-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pf-label {
  flex: none;
  width: 30px;
  font-size: 11px;
  color: #8a93aa;
  letter-spacing: 0.04em;
}
.pf-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}
.chip-reset {
  color: #f3d9a4;
  border-color: rgba(228, 189, 122, 0.35);
  background: rgba(228, 189, 122, 0.08);
  gap: 3px;
}
.pick-meta-tags {
  padding-bottom: 7px;
  gap: 4px;
}
.pm-tag {
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.5;
  padding: 0 5px;
  border-radius: 5px;
  border: 1px solid transparent;
}
.pm-tag.lucky {
  color: #ffc4e1;
  background: rgba(243, 135, 185, 0.14);
  border-color: rgba(243, 135, 185, 0.34);
}
.pm-tag.trial {
  color: #f7d894;
  background: rgba(245, 201, 105, 0.13);
  border-color: rgba(245, 201, 105, 0.32);
}
.pm-tag.ban {
  color: #ffabb5;
  background: rgba(255, 125, 140, 0.13);
  border-color: rgba(255, 125, 140, 0.34);
}
.mini-star {
  font-size: 8px;
  margin-left: 1px;
  vertical-align: 1px;
  opacity: 0.9;
}
@media (max-width: 640px) {
  .pf-label {
    width: 26px;
    font-size: 10.5px;
  }
  .pick-filters {
    padding: 8px;
  }
  .pf-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }
  .pf-chips::-webkit-scrollbar {
    display: none;
  }
  .pf-chips .chip {
    flex: none;
  }
}
</style>
