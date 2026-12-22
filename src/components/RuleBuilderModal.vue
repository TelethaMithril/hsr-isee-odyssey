<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { CHARACTERS, ELEMENTS, ELEMENT_COLORS, PATHS, PATH_COLORS, byId } from '../data/characters'
import { toast } from '../composables/useFeedback'
import { markImgBroken } from '../lib/img'
import type { ElementName, PathName } from '../types'
import { applyCustomRule, state, ui } from '../store'
import BaseModal from './BaseModal.vue'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const draft = reactive({
  banEle: '' as ElementName | '',
  banPath: '' as PathName | '',
  elePass: [] as number[],
  pathPass: [] as number[],
})

watch(
  () => ui.ruleBuilderOpen,
  (open) => {
    if (!open) return
    const S = state.mode
    draft.banEle = S.banEle
    draft.banPath = S.banPath
    draft.elePass = S.banEle ? S.passIds.filter((id) => byId(id)?.element === S.banEle).slice(0, 2) : []
    draft.pathPass = S.banPath ? S.passIds.filter((id) => byId(id)?.path === S.banPath).slice(0, 2) : []
  },
  { immediate: true },
)

const eleCandidates = computed(() =>
  CHARACTERS.filter((c) => c.element === draft.banEle).sort((a, b) => b.rarity - a.rarity || a.id - b.id),
)
const pathCandidates = computed(() =>
  CHARACTERS.filter((c) => c.path === draft.banPath).sort((a, b) => b.rarity - a.rarity || a.id - b.id),
)

const passNames = computed(() =>
  [...new Set([...draft.elePass, ...draft.pathPass])].map((id) => byId(id)?.name).filter(Boolean) as string[],
)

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
}
function choosePath(p: PathName) {
  if (draft.banPath === p) {
    draft.banPath = ''
    draft.pathPass = []
  } else {
    draft.banPath = p
    draft.pathPass = []
  }
}
function clearEle() {
  draft.banEle = ''
  draft.elePass = []
}
function clearPath() {
  draft.banPath = ''
  draft.pathPass = []
}

function togglePass(kind: 'ele' | 'path', id: number) {
  const arr = kind === 'ele' ? draft.elePass : draft.pathPass
  const at = arr.indexOf(id)
  if (at >= 0) {
    arr.splice(at, 1)
    return
  }
  if (arr.length >= 2) {
    toast(kind === 'ele' ? '属性畅行角色最多选 2 名' : '命途畅行角色最多选 2 名', 'error')
    return
  }
  arr.push(id)
}

function resetDraft() {
  draft.banEle = ''
  draft.banPath = ''
  draft.elePass = []
  draft.pathPass = []
}

function save() {
  applyCustomRule({
    banEle: draft.banEle,
    banPath: draft.banPath,
    passIds: [...new Set([...draft.elePass, ...draft.pathPass])],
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
    subtitle="每期禁用 1 个属性 + 1 个命途；可从被禁用的角色中各挑至多 2 名「畅行旅伴」，他们不受禁用限制"
    width="700px"
    @close="close"
  >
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

    <div class="rb-preview">
      <div class="rb-preview-line">
        <b>规则预览</b>
        <span>{{ previewBan }}</span>
      </div>
      <div class="rb-preview-line">
        畅行角色（不受禁用限制）：
        <span v-if="passNames.length" class="rb-pass-names">{{ passNames.join('、') }}</span>
        <span v-else class="rb-none">未选择</span>
      </div>
      <div class="rb-preview-note">保存后会清除原规则带来的试用 / 吉运标记；助战角色保留。</div>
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
