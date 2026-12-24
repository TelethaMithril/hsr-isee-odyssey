<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CHARACTERS, ELEMENTS, PATHS } from '../data/characters'
import { roleTagsOf } from '../data/roleTags'
import { fieldedSet, ownedOrTrial, sortForMode } from '../lib/rules'
import { batchOwn, state, ui } from '../store'
import { ROLE_TAGS, type Character, type RoleTag } from '../types'
import CharacterCard from './CharacterCard.vue'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const q = ref('')
const filters = reactive({
  path: '',
  ele: '',
  rarity: '',
  role: '' as RoleTag | '',
  use: '',
})

const query = computed(() => q.value.trim().toLowerCase())

// 每张卡是否显示只做纯判断：搜索 / 筛选只切换显隐，不卸载重建 99 张卡片组件
function matches(c: Character) {
  if (query.value && !c.name.toLowerCase().includes(query.value)) return false
  if (filters.path && c.path !== filters.path) return false
  if (filters.ele && c.element !== filters.ele) return false
  if (filters.rarity && `${c.rarity}` !== filters.rarity) return false
  if (filters.role && !roleTagsOf(c.id).includes(filters.role)) return false
  if (filters.use === 'usable' && !ownedOrTrial(state, c.id)) return false
  if (filters.use === 'unusable' && ownedOrTrial(state, c.id)) return false
  return true
}

// 排序用的拥有快照：点击卡片只改实际拥有，不立刻重排（避免卡片跳动导致找不到 / 拖不到）；
// 整份持有被替换（批量操作、导入、载入方案、重置）或切换筛选条件时才刷新快照。
// 搜索输入不重排，避免每敲一个字都移动 99 张卡片。
const ownedBasis = ref<Set<number>>(new Set(Object.keys(state.owned).map((k) => +k)))
function refreshBasis() {
  ownedBasis.value = new Set(Object.keys(state.owned).map((k) => +k))
}
watch(() => state.owned, refreshBasis)
watch([() => filters.path, () => filters.ele, () => filters.rarity, () => filters.role, () => filters.use], refreshBasis)

// 已上阵集合只算一次，传给每张卡片，避免 99 张卡各自遍历八支队伍
const placed = computed(() => fieldedSet(state))

// 排序后的完整名册（不随搜索 / 筛选变化而增删成员），筛选只决定显隐
const ordered = computed(() => {
  const set = placed.value
  const sorted = sortForMode(state, CHARACTERS, ownedBasis.value)
  return sorted.filter((c) => !set.has(c.id)).concat(sorted.filter((c) => set.has(c.id)))
})

const visibleList = computed(() => ordered.value.filter(matches))

const hasFilter = computed(() => !!(q.value.trim() || filters.path || filters.ele || filters.rarity || filters.role || filters.use))
const ownedCount = computed(() => Object.keys(state.owned).length)

/** 筛选生效的维度数（用来在折叠按钮上提示） */
const activeFilterCount = computed(
  () => [q.value.trim(), filters.path, filters.ele, filters.rarity, filters.role, filters.use].filter(Boolean).length,
)

function resetFilters() {
  q.value = ''
  filters.path = ''
  filters.ele = ''
  filters.rarity = ''
  filters.role = ''
  filters.use = ''
}

function toggle(key: 'path' | 'ele' | 'rarity', value: string) {
  filters[key] = filters[key] === value ? '' : value
}
function toggleRole(role: RoleTag) {
  filters.role = filters.role === role ? '' : role
}
</script>

<template>
  <section class="panel pool-panel">
    <header class="panel-head">
      <div>
        <div class="eyebrow">ASTRAL ROSTER</div>
        <h2 class="panel-h2">星穹名册<span class="h2-count">{{ CHARACTERS.length }}</span></h2>
      </div>
      <p class="panel-note d-only">点击卡片切换「已拥有」 · 拖入右侧队伍上阵</p>
    </header>

    <!-- 第一层：搜索 + 状态切换（最常用的两件事放在最显眼处） -->
    <div class="search-row">
      <div class="search-box">
        <UiIcon name="search" :size="16" />
        <input v-model="q" type="text" placeholder="搜索角色名…" autocomplete="off" spellcheck="false" />
        <button v-if="q" class="search-clear" type="button" aria-label="清空搜索" @click="q = ''">
          <UiIcon name="close" :size="13" />
        </button>
      </div>
      <div class="seg" role="group" aria-label="按可用状态筛选">
        <button class="seg-btn" :class="{ on: !filters.use }" type="button" @click="filters.use = ''">全部</button>
        <button class="seg-btn" :class="{ on: filters.use === 'usable' }" type="button" @click="filters.use = 'usable'">
          可使用
        </button>
        <button class="seg-btn" :class="{ on: filters.use === 'unusable' }" type="button" @click="filters.use = 'unusable'">
          未拥有
        </button>
      </div>
      <button
        class="btn btn-sm filter-toggle"
        :class="{ on: ui.poolFiltersOpen || activeFilterCount > 0 }"
        type="button"
        :aria-expanded="ui.poolFiltersOpen"
        aria-controls="pool-advanced-filters"
        title="展开命途、属性、星级、定位的高级筛选"
        @click="ui.poolFiltersOpen = !ui.poolFiltersOpen"
      >
        <UiIcon name="sliders" :size="14" />筛选
        <i v-if="activeFilterCount" class="ft-count">{{ activeFilterCount }}</i>
        <UiIcon name="chevron" :size="13" :class="{ rotated: !ui.poolFiltersOpen }" />
      </button>
    </div>

    <!-- 第二层：高级筛选（默认收起，减少视觉干扰） -->
    <Transition name="filter-fold">
      <div v-show="ui.poolFiltersOpen" id="pool-advanced-filters" class="filters">
        <div class="fgroup">
          <span class="fg-label">命途</span>
          <div class="fg-chips">
            <button class="chip" :class="{ on: !filters.path }" type="button" @click="filters.path = ''">全部</button>
            <button
              v-for="p in PATHS"
              :key="p"
              class="chip chip-glyph"
              :class="{ on: filters.path === p }"
              type="button"
              @click="toggle('path', p)"
            >
              <GlyphIcon :name="p" :size="12" />{{ p }}
            </button>
          </div>
        </div>
        <div class="fgroup">
          <span class="fg-label">属性</span>
          <div class="fg-chips">
            <button class="chip" :class="{ on: !filters.ele }" type="button" @click="filters.ele = ''">全部</button>
            <button
              v-for="el in ELEMENTS"
              :key="el"
              class="chip chip-glyph"
              :class="{ on: filters.ele === el }"
              type="button"
              @click="toggle('ele', el)"
            >
              <GlyphIcon :name="el" :size="12" />{{ el }}
            </button>
          </div>
        </div>
        <div class="fgroup">
          <span class="fg-label">星级</span>
          <div class="fg-chips">
            <button class="chip" :class="{ on: !filters.rarity }" type="button" @click="filters.rarity = ''">全部</button>
            <button class="chip" :class="{ on: filters.rarity === '5' }" type="button" @click="toggle('rarity', '5')">
              5<span class="mini-star">★</span>
            </button>
            <button class="chip" :class="{ on: filters.rarity === '4' }" type="button" @click="toggle('rarity', '4')">
              4<span class="mini-star">★</span>
            </button>
          </div>
        </div>
        <div class="fgroup">
          <span class="fg-label">定位</span>
          <div class="fg-chips">
            <button class="chip" :class="{ on: !filters.role }" type="button" @click="filters.role = ''">全部</button>
            <button
              v-for="role in ROLE_TAGS"
              :key="role"
              class="chip"
              :class="{ on: filters.role === role }"
              type="button"
              @click="toggleRole(role)"
            >
              {{ role }}
            </button>
            <span v-if="hasFilter" class="fg-sep" aria-hidden="true"></span>
            <button v-if="hasFilter" class="chip chip-reset" type="button" @click="resetFilters">
              <UiIcon name="reset" :size="11" />清空筛选
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 第三层：快捷操作收成一行文字按钮，避免抢卡片的风头 -->
    <div class="batch-row">
      <span class="batch-count">
        显示 <b>{{ visibleList.length }}</b> 名<i></i>已拥有 <b>{{ ownedCount }}</b> 名
      </span>
      <span class="batch-actions">
        <button class="batch-btn" type="button" title="四星、常驻、开拓者与当期试用已拥有；星魂与光锥叠影默认 0+0" @click="batchOwn('default')">
          恢复默认
        </button>
        <button class="batch-btn" type="button" @click="batchOwn('all')">全选拥有</button>
        <button class="batch-btn danger" type="button" @click="batchOwn('none')">清空拥有</button>
      </span>
    </div>

    <div v-show="visibleList.length" class="grid-wrap">
      <div class="card-grid">
        <CharacterCard
          v-for="c in ordered"
          v-show="matches(c)"
          :key="c.id"
          :char="c"
          :fielded="placed.has(c.id)"
        />
      </div>
      <span class="grid-fade" aria-hidden="true"></span>
    </div>
    <div v-if="!visibleList.length" class="pool-empty">
      <UiIcon name="search" :size="26" />
      <p>没有符合条件的角色</p>
      <button class="btn btn-sm" type="button" @click="resetFilters">清空筛选条件</button>
    </div>

    <p class="m-only pool-mobile-hint">
      点卡片切换是否拥有 · 点「几+几」调整星魂与光锥 · 上阵请切到「阵容编排」
    </p>
  </section>
</template>

<style scoped>
.pool-panel {
  padding: 20px 20px 16px;
}

/* ---------- 搜索行 ---------- */
.search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  flex-wrap: wrap;
}
.search-box {
  position: relative;
  flex: 1 1 220px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  padding: 0 12px 0 14px;
  border-radius: 12px;
  background: rgba(4, 8, 18, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.07);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.search-box:focus-within {
  border-color: rgba(232, 197, 134, 0.52);
  box-shadow: 0 0 0 3px rgba(232, 197, 134, 0.09);
}
.search-box > :deep(.uicon) {
  color: var(--gold-dim);
  flex: none;
}
.search-box input {
  flex: 1;
  min-width: 0;
  height: 100%;
  background: none;
  border: none;
  outline: none;
  font-size: 13.5px;
  color: var(--ink);
}
.search-box input::placeholder {
  color: #5f6a86;
}
.search-clear {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  transition: all 0.2s;
}
.search-clear:hover {
  color: var(--gold-bright);
  background: rgba(232, 197, 134, 0.14);
}

/* 分段切换：全部 / 可使用 / 未拥有 */
.seg {
  flex: none;
  display: inline-flex;
  height: 42px;
  padding: 3px;
  border-radius: 12px;
  background: rgba(4, 8, 18, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.07);
  gap: 2px;
}
.seg-btn {
  padding: 0 12px;
  border-radius: 9px;
  font-size: 12.5px;
  color: #9aa4bd;
  white-space: nowrap;
  transition: all 0.16s;
}
.seg-btn:hover {
  color: var(--ink);
}
.seg-btn.on {
  color: #241a08;
  font-weight: 600;
  background: linear-gradient(135deg, #f7e2b4, #d4a960);
  box-shadow: 0 6px 14px -8px rgba(232, 197, 134, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.45);
}

.filter-toggle {
  height: 42px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(4, 8, 18, 0.66);
  color: var(--ink-dim);
  gap: 6px;
}
.filter-toggle.on {
  color: var(--gold-bright);
  border-color: rgba(232, 197, 134, 0.36);
  background: rgba(232, 197, 134, 0.08);
}
.filter-toggle :deep(.uicon) {
  transition: transform 0.22s;
}
.filter-toggle :deep(.uicon.rotated) {
  transform: rotate(-90deg);
}
.ft-count {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  font-style: normal;
  color: #241a08;
  background: #e8c586;
}

/* ---------- 高级筛选 ---------- */
.filters {
  margin-top: 10px;
  padding: 12px 14px 10px;
  border-radius: 14px;
  background: rgba(4, 8, 18, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.055);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.filter-fold-enter-active,
.filter-fold-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.filter-fold-enter-from,
.filter-fold-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.fgroup {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.fg-label {
  flex: none;
  width: 38px;
  padding-top: 5px;
  font-size: 11px;
  letter-spacing: 0.12em;
  color: #7e88a3;
  white-space: nowrap;
}
.fg-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
}
.fg-sep {
  width: 1px;
  height: 16px;
  margin: 0 4px 0 7px;
  background: rgba(255, 255, 255, 0.1);
}
.chip-reset {
  color: #e8c586;
  background: rgba(232, 197, 134, 0.08);
}
.mini-star {
  font-size: 9px;
  color: #f3d38e;
  margin-left: -1px;
  transform: translateY(-1px);
  display: inline-block;
}

/* ---------- 快捷操作行 ---------- */
.batch-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.055);
}
.batch-count {
  font-size: 11.5px;
  color: #7e88a3;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.batch-count b {
  color: var(--gold);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.batch-count i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #5c6782;
  margin: 0 2px;
}
.batch-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.batch-btn {
  font-size: 12px;
  color: #8f9ab4;
  padding: 4px 8px;
  border-radius: 8px;
  transition: all 0.18s;
}
.batch-btn:hover {
  color: var(--gold-bright);
  background: rgba(232, 197, 134, 0.09);
}
.batch-btn.danger:hover {
  color: #ffb3bd;
  background: rgba(255, 125, 140, 0.1);
}

/* ---------- 卡片网格 ---------- */
.grid-wrap {
  position: relative;
  margin-top: 12px;
}
.grid-fade {
  display: none;
  position: absolute;
  left: 0;
  right: 6px;
  bottom: 0;
  height: 40px;
  pointer-events: none;
  background: linear-gradient(180deg, transparent, rgba(9, 15, 30, 0.95));
  border-radius: 0 0 12px 12px;
}
@media (min-width: 981px) {
  .grid-fade {
    display: block;
  }
}
.card-grid {
  margin-top: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(106px, 1fr));
  gap: 10px;
  max-height: clamp(470px, 62vh, 700px);
  overflow-y: auto;
  overflow-x: hidden;
  padding: 4px 6px 10px 2px;
  margin-right: -4px;
  scrollbar-gutter: stable;
}
.pool-empty {
  margin-top: 16px;
  padding: 54px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  border: 1px dashed rgba(255, 255, 255, 0.1);
  border-radius: 16px;
}
.pool-empty p {
  font-size: 13px;
}
.pool-mobile-hint {
  display: none;
  margin-top: 10px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--muted);
}

@media (max-width: 980px) {
  .pool-panel {
    padding: 16px 14px 14px;
  }
  .search-row {
    gap: 6px;
  }
  .search-box {
    flex: 1 1 100%;
    height: 40px;
  }
  .seg {
    height: 38px;
    flex: 1;
  }
  .seg-btn {
    flex: 1;
    padding: 0 6px;
  }
  .filter-toggle {
    height: 38px;
  }
  .filters {
    padding: 10px 10px 8px;
  }
  .card-grid {
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 9px;
    max-height: none;
    overflow: visible;
    padding: 2px 0 4px;
    margin-right: 0;
  }
  .pool-mobile-hint {
    display: block;
  }
  .fgroup {
    align-items: center;
    min-width: 0;
  }
  .fg-label {
    width: 34px;
    font-size: 10.5px;
    padding-top: 0;
  }
  .fg-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    flex: 1;
    min-width: 0;
    padding: 2px 2px 3px;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .fg-chips::-webkit-scrollbar {
    display: none;
  }
  .chip {
    flex: none;
    height: 28px;
  }
  .fg-sep,
  .chip-reset {
    flex: none;
  }
  .batch-btn {
    padding: 4px 6px;
  }
}
@media (max-width: 520px) {
  .card-grid {
    grid-template-columns: repeat(auto-fill, minmax(90px, 1fr));
    gap: 8px;
  }
  .batch-actions {
    margin-left: 0;
    width: 100%;
  }
  .batch-btn {
    flex: 1;
    text-align: center;
    padding: 6px 4px;
  }
}
</style>
