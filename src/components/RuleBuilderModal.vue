<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CHARACTERS, ELEMENTS, ELEMENT_COLORS, PATHS, PATH_COLORS, byId, rosterCycle } from '../data/characters'
import { toast } from '../composables/useFeedback'
import { markImgBroken } from '../lib/img'
import type { ElementName, PathName } from '../types'
import { applyCustomRule, state, ui } from '../store'
import BaseModal from './BaseModal.vue'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const draft = reactive({
  name: '',
  banEle: '' as ElementName | '',
  banPath: '' as PathName | '',
  elePass: [] as number[],
  pathPass: [] as number[],
  lucky: [] as number[],
  trial: [] as number[],
})
const luckyQ = ref('')
const trialQ = ref('')

/** 草稿规则下是否命中禁用属性 / 命途（不考虑畅行豁免） */
function rawDraftBan(c: { element: string; path: string }): boolean {
  return !!((draft.banEle && c.element === draft.banEle) || (draft.banPath && c.path === draft.banPath))
}

/** 草稿规则下是否「被禁用」：命中禁用属性 / 命途，且不是畅行旅伴 */
function draftBanned(id: number): boolean {
  if (draft.elePass.includes(id) || draft.pathPass.includes(id)) return false
  const c = byId(id)
  return !!c && rawDraftBan(c)
}

/** 禁用 / 畅行变化后，把已不再属于「未被禁用角色」的吉运 / 试用选择移除 */
function prunePicked() {
  const nextLucky = draft.lucky.filter((id) => !draftBanned(id))
  if (nextLucky.length !== draft.lucky.length) draft.lucky = nextLucky
  const nextTrial = draft.trial.filter((id) => !draftBanned(id))
  if (nextTrial.length !== draft.trial.length) draft.trial = nextTrial
}

watch(
  () => ui.ruleBuilderOpen,
  (open) => {
    if (!open) return
    const S = state.mode
    draft.name = S.name || rosterCycle.name
    draft.banEle = S.banEle
    draft.banPath = S.banPath
    draft.elePass = S.banEle ? S.passIds.filter((id) => byId(id)?.element === S.banEle).slice(0, 2) : []
    draft.pathPass = S.banPath ? S.passIds.filter((id) => byId(id)?.path === S.banPath).slice(0, 2) : []
    // 载入当前规则的吉运 / 试用标记；只保留当前未被禁用的角色
    draft.lucky = [...new Set(S.luckyIds.filter((id) => !!byId(id)))].filter((id) => !draftBanned(id))
    draft.trial = [...new Set(S.trial.filter((id) => !!byId(id)))].filter((id) => !draftBanned(id)).slice(0, 4)
    luckyQ.value = ''
    trialQ.value = ''
  },
  { immediate: true },
)

const eleCandidates = computed(() =>
  CHARACTERS.filter((c) => c.element === draft.banEle).sort((a, b) => b.rarity - a.rarity || a.id - b.id),
)
const pathCandidates = computed(() =>
  CHARACTERS.filter((c) => c.path === draft.banPath).sort((a, b) => b.rarity - a.rarity || a.id - b.id),
)
/** 吉运旅伴：从『未被禁用』的角色中选（畅行旅伴不算被禁用），不限人数 */
const luckyCandidates = computed(() =>
  CHARACTERS.filter((c) => !draftBanned(c.id)).sort((a, b) => b.rarity - a.rarity || a.id - b.id),
)
const luckyFiltered = computed(() => {
  const q = luckyQ.value.trim().toLowerCase()
  if (!q) return luckyCandidates.value
  return luckyCandidates.value.filter((c) => c.name.toLowerCase().includes(q))
})
/** 试用角色：同样从『未被禁用』的角色中选，至多 4 名 */
const trialFiltered = computed(() => {
  const q = trialQ.value.trim().toLowerCase()
  if (!q) return luckyCandidates.value
  return luckyCandidates.value.filter((c) => c.name.toLowerCase().includes(q))
})

const passNames = computed(() =>
  [...new Set([...draft.elePass, ...draft.pathPass])].map((id) => byId(id)?.name).filter(Boolean) as string[],
)
const luckyNames = computed(() => draft.lucky.map((id) => byId(id)?.name).filter(Boolean) as string[])
const trialNames = computed(() => draft.trial.map((id) => byId(id)?.name).filter(Boolean) as string[])

const previewName = computed(() => draft.name.trim() || rosterCycle.name)

const previewBan = computed(() => {
  const parts = [
    draft.banEle ? `属性「${draft.banEle}」` : '',
    draft.banPath ? `命途「${draft.banPath}」` : '',
  ].filter(Boolean)
  return parts.length ? `禁用 ${parts.join(' + ')}` : '未选择禁用属性 / 命途（全部角色可用）'
})

function chooseEle(el: ElementName) {
  if (draft.banEle === el) {
    draft.banEle = ''
    draft.elePass = []
  } else {
    draft.banEle = el
    draft.elePass = []
  }
  prunePicked()
}
function choosePath(p: PathName) {
  if (draft.banPath === p) {
    draft.banPath = ''
    draft.pathPass = []
  } else {
    draft.banPath = p
    draft.pathPass = []
  }
  prunePicked()
}
function clearEle() {
  draft.banEle = ''
  draft.elePass = []
  prunePicked()
}
function clearPath() {
  draft.banPath = ''
  draft.pathPass = []
  prunePicked()
}

function togglePass(kind: 'ele' | 'path', id: number) {
  const arr = kind === 'ele' ? draft.elePass : draft.pathPass
  const at = arr.indexOf(id)
  if (at >= 0) {
    arr.splice(at, 1)
    prunePicked()
    return
  }
  if (arr.length >= 2) {
    toast(kind === 'ele' ? '属性畅行角色最多选 2 名' : '命途畅行角色最多选 2 名', 'error')
    return
  }
  arr.push(id)
  prunePicked()
}

function toggleLucky(id: number) {
  const at = draft.lucky.indexOf(id)
  if (at >= 0) draft.lucky.splice(at, 1)
  else draft.lucky.push(id)
}

function toggleTrial(id: number) {
  const at = draft.trial.indexOf(id)
  if (at >= 0) {
    draft.trial.splice(at, 1)
    return
  }
  if (draft.trial.length >= 4) {
    toast('试用角色最多选 4 名', 'error')
    return
  }
  draft.trial.push(id)
}

function resetDraft() {
  draft.banEle = ''
  draft.banPath = ''
  draft.elePass = []
  draft.pathPass = []
  draft.lucky = []
  draft.trial = []
  luckyQ.value = ''
  trialQ.value = ''
}

function save() {
  applyCustomRule({
    name: draft.name,
    banEle: draft.banEle,
    banPath: draft.banPath,
    passIds: [...new Set([...draft.elePass, ...draft.pathPass])],
    luckyIds: [...draft.lucky],
    trialIds: [...draft.trial],
  })
}

function close() {
  ui.ruleBuilderOpen = false
}
</script>

<template>
  <BaseModal
    :open="ui.ruleBuilderOpen"
    title="新建本期规则"
    eyebrow="CUSTOM CYCLE"
    subtitle="每期禁用 1 个属性 + 1 个命途；被禁用角色可各挑至多 2 名「畅行旅伴」；另可从未被禁用角色中指定不限人数的「吉运旅伴」与至多 4 名「试用角色」（固定 0+0）"
    width="700px"
    @close="close"
  >
    <div class="rb-sec rb-name-sec">
      <div class="rb-head">
        <span class="rb-title">规则名称</span>
        <span class="rb-hint">保存后显示在首页规则栏按钮上；最多 16 字</span>
      </div>
      <label class="rb-name-field">
        <UiIcon name="edit" :size="14" />
        <input
          v-model="draft.name"
          type="text"
          maxlength="16"
          placeholder="给本期规则起个名字，如：我的 5.1 规则"
          autocomplete="off"
          spellcheck="false"
        />
        <span class="rb-name-count">{{ draft.name.trim().length }}/16</span>
      </label>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">禁用属性</span>
        <span class="rb-hint">单选，再点一次取消；可不选</span>
      </div>
      <div class="rb-chips">
        <button class="rb-opt" :class="{ on: draft.banEle === '' }" type="button" @click="clearEle">不禁用</button>
        <button
          v-for="el in ELEMENTS"
          :key="el"
          class="rb-opt"
          :class="{ on: draft.banEle === el }"
          :style="{ '--tone': ELEMENT_COLORS[el] }"
          type="button"
          @click="chooseEle(el)"
        >
          <GlyphIcon :name="el" :size="13" />{{ el }}
        </button>
      </div>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">禁用命途</span>
        <span class="rb-hint">单选，再点一次取消；可不选</span>
      </div>
      <div class="rb-chips">
        <button class="rb-opt" :class="{ on: draft.banPath === '' }" type="button" @click="clearPath">不禁用</button>
        <button
          v-for="p in PATHS"
          :key="p"
          class="rb-opt"
          :class="{ on: draft.banPath === p }"
          :style="{ '--tone': PATH_COLORS[p] }"
          type="button"
          @click="choosePath(p)"
        >
          <GlyphIcon :name="p" :size="13" />{{ p }}
        </button>
      </div>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">属性畅行角色</span>
        <span class="rb-hint">从被禁用的属性角色中选，至多 2 名，可不选</span>
        <span class="rb-count">{{ draft.elePass.length }}/2</span>
      </div>
      <div v-if="!draft.banEle" class="rb-empty">先选择禁用属性后，可在这里挑选对应的畅行角色</div>
      <div v-else-if="!eleCandidates.length" class="rb-empty">「{{ draft.banEle }}」属性下暂无角色</div>
      <div v-else class="rb-pool">
        <button
          v-for="c in eleCandidates"
          :key="c.id"
          class="rb-char"
          :class="{
            on: draft.elePass.includes(c.id),
            dis: !draft.elePass.includes(c.id) && draft.elePass.length >= 2,
          }"
          type="button"
          :title="c.name"
          @click="togglePass('ele', c.id)"
        >
          <img :src="c.img" :alt="c.name" loading="lazy" draggable="false" @error="markImgBroken" />
          <span>{{ c.name }}</span>
          <i v-if="draft.elePass.includes(c.id)" class="rb-check"><UiIcon name="check" :size="10" /></i>
        </button>
      </div>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">命途畅行角色</span>
        <span class="rb-hint">从被禁用的命途角色中选，至多 2 名，可不选</span>
        <span class="rb-count">{{ draft.pathPass.length }}/2</span>
      </div>
      <div v-if="!draft.banPath" class="rb-empty">先选择禁用命途后，可在这里挑选对应的畅行角色</div>
      <div v-else-if="!pathCandidates.length" class="rb-empty">「{{ draft.banPath }}」命途下暂无角色</div>
      <div v-else class="rb-pool">
        <button
          v-for="c in pathCandidates"
          :key="c.id"
          class="rb-char"
          :class="{
            on: draft.pathPass.includes(c.id),
            dis: !draft.pathPass.includes(c.id) && draft.pathPass.length >= 2,
          }"
          type="button"
          :title="c.name"
          @click="togglePass('path', c.id)"
        >
          <img :src="c.img" :alt="c.name" loading="lazy" draggable="false" @error="markImgBroken" />
          <span>{{ c.name }}</span>
          <i v-if="draft.pathPass.includes(c.id)" class="rb-check"><UiIcon name="check" :size="10" /></i>
        </button>
      </div>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">吉运旅伴角色</span>
        <span class="rb-hint">从未被禁用的角色中选，人数不限，可不选；仅加「吉运」标记并置顶名册</span>
        <span class="rb-count">已选 {{ draft.lucky.length }} 名</span>
      </div>
      <div class="rb-lucky-tools">
        <div class="rb-search">
          <UiIcon name="search" :size="13" />
          <input v-model="luckyQ" type="text" placeholder="搜索角色名…" autocomplete="off" spellcheck="false" />
          <button v-if="luckyQ" class="rb-search-clear" type="button" aria-label="清空搜索" @click="luckyQ = ''">
            <UiIcon name="close" :size="11" />
          </button>
        </div>
        <span class="rb-pool-note">可选 {{ luckyCandidates.length }} 名</span>
      </div>
      <div v-if="!luckyCandidates.length" class="rb-empty">当前没有被禁用以外的角色可选（可先把禁用角色设为畅行旅伴）</div>
      <div v-else-if="!luckyFiltered.length" class="rb-empty">没有匹配「{{ luckyQ.trim() }}」的角色</div>
      <div v-else class="rb-pool">
        <button
          v-for="c in luckyFiltered"
          :key="c.id"
          class="rb-char lucky"
          :class="{ on: draft.lucky.includes(c.id) }"
          type="button"
          :title="`${c.name} · ${c.path}${c.element}`"
          @click="toggleLucky(c.id)"
        >
          <img :src="c.img" :alt="c.name" loading="lazy" draggable="false" @error="markImgBroken" />
          <span>{{ c.name }}</span>
          <i v-if="draft.lucky.includes(c.id)" class="rb-check"><UiIcon name="check" :size="10" /></i>
        </button>
      </div>
    </div>

    <div class="rb-sec">
      <div class="rb-head">
        <span class="rb-title">试用角色</span>
        <span class="rb-hint">从未被禁用的角色中选，至多 4 名，可不选；带「试用」标记、固定 0+0 并置顶名册</span>
        <span class="rb-count">{{ draft.trial.length }}/4</span>
      </div>
      <div class="rb-lucky-tools">
        <div class="rb-search">
          <UiIcon name="search" :size="13" />
          <input v-model="trialQ" type="text" placeholder="搜索角色名…" autocomplete="off" spellcheck="false" />
          <button v-if="trialQ" class="rb-search-clear" type="button" aria-label="清空搜索" @click="trialQ = ''">
            <UiIcon name="close" :size="11" />
          </button>
        </div>
        <span class="rb-pool-note">可选 {{ luckyCandidates.length }} 名</span>
      </div>
      <div v-if="!luckyCandidates.length" class="rb-empty">当前没有被禁用以外的角色可选（可先把禁用角色设为畅行旅伴）</div>
      <div v-else-if="!trialFiltered.length" class="rb-empty">没有匹配「{{ trialQ.trim() }}」的角色</div>
      <div v-else class="rb-pool">
        <button
          v-for="c in trialFiltered"
          :key="c.id"
          class="rb-char trial"
          :class="{
            on: draft.trial.includes(c.id),
            dis: !draft.trial.includes(c.id) && draft.trial.length >= 4,
          }"
          type="button"
          :title="`${c.name} · ${c.path}${c.element}`"
          @click="toggleTrial(c.id)"
        >
          <img :src="c.img" :alt="c.name" loading="lazy" draggable="false" @error="markImgBroken" />
          <span>{{ c.name }}</span>
          <i v-if="draft.trial.includes(c.id)" class="rb-check"><UiIcon name="check" :size="10" /></i>
        </button>
      </div>
    </div>

    <div class="rb-preview">
      <div class="rb-preview-line">
        <b>规则预览</b>
        <span>{{ previewName }} · {{ previewBan }}</span>
      </div>
      <div class="rb-preview-line">
        畅行角色（不受禁用限制）：
        <span v-if="passNames.length" class="rb-pass-names">{{ passNames.join('、') }}</span>
        <span v-else class="rb-none">未选择</span>
      </div>
      <div class="rb-preview-line">
        吉运角色（名册置顶并带「吉运」标记）：
        <span v-if="luckyNames.length" class="rb-lucky-names">{{ luckyNames.join('、') }}</span>
        <span v-else class="rb-none">未选择</span>
      </div>
      <div class="rb-preview-line">
        试用角色（名册置顶、固定 0+0）：
        <span v-if="trialNames.length" class="rb-trial-names">{{ trialNames.join('、') }}</span>
        <span v-else class="rb-none">未选择</span>
      </div>
      <div class="rb-preview-note">保存后以本页所选的吉运 / 试用为准（原规则标记不保留）；助战角色保留。</div>
    </div>

    <template #footer>
      <button class="btn btn-quiet rb-reset" type="button" @click="resetDraft">清空选择</button>
      <button class="btn btn-quiet" type="button" @click="close">取消</button>
      <button class="btn btn-gold" type="button" @click="save">
        <UiIcon name="check" :size="15" />保存并应用
      </button>
    </template>
  </BaseModal>
</template>

<style scoped>
.rb-sec {
  margin-bottom: 16px;
}
.rb-name-sec {
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.rb-name-field {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 12px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(4, 8, 18, 0.45);
  color: #8d97b1;
  cursor: text;
  transition: border-color 0.18s, color 0.18s;
}
.rb-name-field:hover {
  border-color: rgba(228, 189, 122, 0.35);
}
.rb-name-field:focus-within {
  border-color: rgba(228, 189, 122, 0.62);
  color: var(--gold);
}
.rb-name-field input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-family: var(--font-serif);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.rb-name-field input::placeholder {
  color: #6f7a93;
  font-family: var(--font-sans);
  font-weight: 400;
  letter-spacing: 0;
}
.rb-name-count {
  flex: none;
  font-size: 11px;
  color: #7f89a3;
  font-variant-numeric: tabular-nums;
}
.rb-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 7px;
}
.rb-title {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--ink);
}
.rb-hint {
  font-size: 11px;
  color: #7f89a3;
}
.rb-count {
  margin-left: auto;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--gold);
  font-variant-numeric: tabular-nums;
}
.rb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.rb-opt {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  background: rgba(255, 255, 255, 0.028);
  color: #aeb7cd;
  font-size: 12.5px;
  transition: all 0.18s;
  white-space: nowrap;
}
.rb-opt :deep(.glyph) {
  color: var(--tone, #9aa4bd);
}
.rb-opt:hover {
  border-color: rgba(228, 189, 122, 0.45);
  color: var(--gold-bright);
}
.rb-opt.on {
  border-color: rgba(255, 125, 140, 0.62);
  color: #ffd7dc;
  background: linear-gradient(180deg, rgba(255, 125, 140, 0.2), rgba(255, 125, 140, 0.08));
  box-shadow: inset 0 0 0 1px rgba(255, 125, 140, 0.14);
}
.rb-opt.on:first-child,
.rb-chips .rb-opt.on:nth-child(1) {
  box-shadow: none;
}
.rb-opt.on:not(:has(.glyph)) {
  border-color: rgba(228, 189, 122, 0.55);
  color: var(--gold-bright);
  background: linear-gradient(180deg, rgba(228, 189, 122, 0.18), rgba(228, 189, 122, 0.06));
}
.rb-empty {
  padding: 13px 12px;
  text-align: center;
  font-size: 12px;
  color: #7f89a3;
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  line-height: 1.6;
}
.rb-pool {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 132px;
  overflow-y: auto;
  padding: 8px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  background: rgba(4, 8, 18, 0.42);
}
.rb-char {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px 4px 4px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.035);
  color: #b7c0d5;
  font-size: 12px;
  transition: all 0.16s;
  min-width: 0;
  max-width: 148px;
}
.rb-char img {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  object-fit: cover;
  flex: none;
}
.rb-char span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rb-char:hover:not(.dis) {
  border-color: rgba(228, 189, 122, 0.5);
  color: var(--gold-bright);
}
.rb-char.on {
  border-color: rgba(127, 216, 180, 0.7);
  background: rgba(127, 216, 180, 0.12);
  color: #c4f2e0;
  padding-right: 22px;
}
.rb-char.dis {
  opacity: 0.35;
  cursor: not-allowed;
}
/* 吉运旅伴：用星金以示与畅行（青绿）区分 */
.rb-char.lucky.on {
  border-color: rgba(228, 189, 122, 0.7);
  background: rgba(228, 189, 122, 0.13);
  color: var(--gold-bright);
}
.rb-char.lucky .rb-check {
  background: var(--gold);
  color: #2a1f0a;
}
.rb-lucky-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.rb-search {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  background: rgba(4, 8, 18, 0.42);
  color: #7f89a3;
}
.rb-search:focus-within {
  border-color: rgba(228, 189, 122, 0.5);
  color: var(--gold);
}
.rb-search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: 12px;
}
.rb-search input::placeholder {
  color: #6f7a93;
}
.rb-search-clear {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  color: #9aa4bd;
  background: rgba(255, 255, 255, 0.06);
  flex: none;
}
.rb-search-clear:hover {
  color: var(--gold-bright);
  background: rgba(255, 255, 255, 0.1);
}
.rb-pool-note {
  font-size: 11px;
  color: #7f89a3;
  white-space: nowrap;
  flex: none;
}
.rb-lucky-names {
  color: var(--gold-bright);
  font-weight: 500;
}
.rb-trial-names {
  color: #b5d6ff;
  font-weight: 500;
}
.rb-char.trial.on {
  border-color: rgba(156, 200, 255, 0.7);
  background: rgba(156, 200, 255, 0.13);
  color: #d8eaff;
}
.rb-char.trial .rb-check {
  background: #9cc8ff;
  color: #0b1c33;
}
.rb-check {
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  width: 15px;
  height: 15px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #7fd8b4;
  color: #0a2a20;
}

.rb-preview {
  margin-top: 6px;
  padding: 11px 13px;
  border-radius: 12px;
  border: 1px solid rgba(127, 216, 180, 0.24);
  background: rgba(127, 216, 180, 0.055);
  font-size: 12px;
  line-height: 1.8;
  color: #c6d8d2;
}
.rb-preview-line b {
  color: var(--gold);
  font-weight: 600;
  margin-right: 8px;
}
.rb-pass-names {
  color: #9be6cb;
  font-weight: 500;
}
.rb-none {
  color: #8a93aa;
}
.rb-preview-note {
  font-size: 11px;
  color: #8290a3;
  margin-top: 2px;
}
.rb-reset {
  margin-right: auto;
}

@media (max-width: 640px) {
  .rb-char {
    max-width: 132px;
  }
}
</style>
