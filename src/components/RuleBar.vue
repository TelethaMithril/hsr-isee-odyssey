<script setup lang="ts">
import { computed } from 'vue'
import { CHARACTERS, ELEMENTS, ELEMENT_COLORS, PATHS, PATH_COLORS, rosterCycle } from '../data/characters'
import { SLOTS } from '../types'
import { banHit, modeSummary, usableCount, violationsOf } from '../lib/rules'
import {
  applyCyclePreset,
  clearBanEle,
  clearBanPath,
  clearRules,
  openRuleBuilder,
  state,
  toggleBanEle,
  toggleBanPath,
  ui,
} from '../store'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const usable = computed(() => usableCount(state))
const bannedCount = computed(() => CHARACTERS.filter((c) => banHit(state, c.id)).length)
const violations = computed(() => violationsOf(state).length)

const footText = computed(() => {
  const extra = usable.value >= SLOTS ? '已够编满六队' : `还差 ${SLOTS - usable.value} 名才够编满六队`
  return `${modeSummary(state)}　·　可使用 ${usable.value} / ${SLOTS}（${extra}）`
})

// 摘要行用更克制的计数：已上阵人数不再重复（星途进度条里已有），这里只留规则相关的
const trialCount = computed(() => state.mode.trial.length)
</script>

<template>
  <section class="panel rule-panel" :class="{ open: ui.rulesOpen }">
    <!-- 第一行：本期星轨摘要，只展示最关键的禁用与数量 -->
    <div class="rule-strip">
      <div class="rule-badge">
        <span class="rb-spark" aria-hidden="true"><UiIcon name="spark" :size="12" /></span>
        <div class="rb-copy">
          <span class="rb-eyebrow">CURRENT CYCLE · 本期星轨</span>
          <span class="rb-name">本期规则</span>
        </div>
      </div>

      <div class="rule-facts">
        <span class="fact" :class="{ none: !state.mode.banEle }" :style="{ '--tone': state.mode.banEle ? ELEMENT_COLORS[state.mode.banEle] : undefined }">
          <template v-if="state.mode.banEle">
            <GlyphIcon :name="state.mode.banEle" :size="14" />禁用属性 <b>{{ state.mode.banEle }}</b>
          </template>
          <template v-else>不限制属性</template>
        </span>
        <i class="fact-sep"></i>
        <span class="fact" :class="{ none: !state.mode.banPath }" :style="{ '--tone': state.mode.banPath ? PATH_COLORS[state.mode.banPath] : undefined }">
          <template v-if="state.mode.banPath">
            <GlyphIcon :name="state.mode.banPath" :size="14" />禁用命途 <b>{{ state.mode.banPath }}</b>
          </template>
          <template v-else>不限制命途</template>
        </span>
        <i class="fact-sep"></i>
        <span class="fact plain" title="本期试用角色数量">试用 <b>{{ trialCount }}</b></span>
        <i class="fact-sep"></i>
        <span class="fact plain" title="本期禁用角色数量">禁用 <b>{{ bannedCount }}</b></span>
      </div>

      <div class="rule-actions">
        <button
          class="btn btn-sm btn-gold-soft"
          type="button"
          :title="`一键套用「${rosterCycle.name}」的禁用、试用、畅行与吉运`"
          @click="applyCyclePreset"
        >
          <UiIcon name="spark" :size="12" />{{ rosterCycle.name }}
        </button>
        <button class="btn btn-sm btn-quiet" type="button" @click="openRuleBuilder">
          <UiIcon name="plus" :size="13" />新建规则
        </button>
        <button
          class="btn btn-sm btn-quiet toggle-btn"
          type="button"
          :aria-expanded="ui.rulesOpen"
          @click="ui.rulesOpen = !ui.rulesOpen"
        >
          {{ ui.rulesOpen ? '收起' : '编辑规则' }}
          <UiIcon name="chevron" :size="14" :class="{ rotated: !ui.rulesOpen }" />
        </button>
      </div>
    </div>

    <Transition name="rule-fold">
      <div v-show="ui.rulesOpen" class="rule-body">
        <div class="rule-row">
          <span class="rule-label"><i>属性</i>禁用属性</span>
          <div class="rule-chips">
            <button class="rule-chip neutral" :class="{ on: state.mode.banEle === '' }" type="button" @click="clearBanEle">
              不禁用
            </button>
            <button
              v-for="el in ELEMENTS"
              :key="el"
              class="rule-chip"
              :class="{ on: state.mode.banEle === el }"
              :style="{ '--tone': ELEMENT_COLORS[el] }"
              type="button"
              :title="state.mode.banEle === el ? `取消禁用「${el}」属性` : `禁用「${el}」属性`"
              @click="toggleBanEle(el)"
            >
              <GlyphIcon :name="el" :size="13" />{{ el }}
            </button>
          </div>
        </div>

        <div class="rule-row">
          <span class="rule-label"><i>命途</i>禁用命途</span>
          <div class="rule-chips">
            <button class="rule-chip neutral" :class="{ on: state.mode.banPath === '' }" type="button" @click="clearBanPath">
              不禁用
            </button>
            <button
              v-for="p in PATHS"
              :key="p"
              class="rule-chip"
              :class="{ on: state.mode.banPath === p }"
              :style="{ '--tone': PATH_COLORS[p] }"
              type="button"
              :title="state.mode.banPath === p ? `取消禁用「${p}」命途` : `禁用「${p}」命途`"
              @click="toggleBanPath(p)"
            >
              <GlyphIcon :name="p" :size="13" />{{ p }}
            </button>
          </div>
        </div>

        <div class="rule-foot">
          <span class="rule-summary"><UiIcon name="info" :size="13" />{{ footText }}</span>
          <span v-if="violations" class="rule-alarm">
            <UiIcon name="alert" :size="13" />有 {{ violations }} 名已上阵角色违反本期规则，请调整或撤下
          </span>
          <span class="rule-legend">畅行不受禁用限制 · 吉运仅作标记 · 试用固定 0+0</span>
          <button class="btn btn-sm btn-quiet rule-clear" type="button" @click="clearRules">
            <UiIcon name="reset" :size="12" />清除规则
          </button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.rule-panel {
  padding: 12px 20px;
  margin-bottom: 14px;
  border-radius: 20px;
  transition: padding 0.22s ease;
}
.rule-panel.open {
  padding: 12px 20px 14px;
}

/* 摘要行 */
.rule-strip {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.rule-badge {
  flex: none;
  display: flex;
  align-items: center;
  gap: 9px;
}
.rb-spark {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #1c1407;
  background: linear-gradient(135deg, #f9e4b6, #cfa25c);
  box-shadow: 0 0 16px -4px rgba(232, 197, 134, 0.6);
  flex: none;
}
.rb-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.rb-eyebrow {
  font-family: var(--font-latin);
  font-size: 8.5px;
  letter-spacing: 0.26em;
  color: #a88c5e;
}
.rb-name {
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: var(--ink);
}
.rule-facts {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding-left: 14px;
  border-left: 1px solid rgba(255, 255, 255, 0.07);
}
.fact {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: #c3cbdd;
  white-space: nowrap;
  line-height: 1.5;
}
.fact b {
  font-weight: 700;
  color: var(--gold-bright);
}
.fact :deep(.glyph) {
  color: var(--tone, var(--gold));
}
.fact.none {
  color: #7f89a3;
}
.fact.plain b {
  color: var(--gold);
  font-variant-numeric: tabular-nums;
}
.fact-sep {
  width: 1px;
  height: 12px;
  background: rgba(255, 255, 255, 0.1);
  flex: none;
}
.rule-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-left: auto;
}
.btn-gold-soft {
  color: #f8dfa6;
  border-color: rgba(232, 197, 134, 0.4);
  background: rgba(232, 197, 134, 0.1);
}
.btn-gold-soft:hover:not(:disabled) {
  border-color: rgba(232, 197, 134, 0.8);
  background: rgba(232, 197, 134, 0.2);
}
.toggle-btn {
  color: var(--gold);
}
.toggle-btn :deep(.uicon) {
  transition: transform 0.22s;
}
.toggle-btn :deep(.uicon.rotated) {
  transform: rotate(-90deg);
}

/* 折叠区 */
.rule-body {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}
.rule-fold-enter-active,
.rule-fold-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.rule-fold-enter-from,
.rule-fold-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.rule-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 8px;
}
.rule-label {
  flex: none;
  width: 82px;
  font-size: 12px;
  color: #9aa4bd;
  display: flex;
  align-items: center;
  gap: 6px;
  line-height: 30px;
  white-space: nowrap;
}
.rule-label i {
  font-style: normal;
  font-size: 10px;
  color: var(--gold-dim);
  border: 1px solid rgba(232, 197, 134, 0.24);
  border-radius: 4px;
  padding: 0 3px;
  line-height: 15px;
  letter-spacing: 0.04em;
}
.rule-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1;
}
.rule-chip {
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
  line-height: 1;
  transition: all 0.18s;
  white-space: nowrap;
}
.rule-chip :deep(.glyph) {
  color: var(--tone, #9aa4bd);
  opacity: 0.92;
}
.rule-chip.neutral:not(.on) {
  color: #7c869f;
  border-color: rgba(255, 255, 255, 0.055);
  background: rgba(255, 255, 255, 0.018);
}
.rule-chip:hover {
  border-color: rgba(255, 125, 140, 0.42);
  color: #ffc9d0;
  background: rgba(255, 125, 140, 0.06);
}
.rule-chip.on {
  border-color: rgba(255, 125, 140, 0.62);
  color: #ffd7dc;
  background: linear-gradient(180deg, rgba(255, 125, 140, 0.2), rgba(255, 125, 140, 0.08));
  box-shadow: inset 0 0 0 1px rgba(255, 125, 140, 0.14), 0 8px 18px -12px rgba(255, 125, 140, 0.5);
}
.rule-chip.on.neutral {
  border-color: rgba(232, 197, 134, 0.55);
  color: var(--gold-bright);
  background: linear-gradient(180deg, rgba(232, 197, 134, 0.18), rgba(232, 197, 134, 0.06));
  box-shadow: inset 0 0 0 1px rgba(232, 197, 134, 0.12);
}
.rule-chip.on.neutral:hover {
  border-color: var(--gold-bright);
  color: #fff3da;
}

.rule-foot {
  margin-top: 11px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 16px;
  font-size: 11.5px;
  line-height: 1.7;
  color: #8d97b1;
}
.rule-summary {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.rule-summary :deep(.uicon) {
  color: var(--gold-dim);
}
.rule-alarm {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #ff9faa;
  padding: 1px 9px;
  border-radius: 999px;
  background: rgba(255, 125, 140, 0.1);
  border: 1px solid rgba(255, 125, 140, 0.3);
}
.rule-legend {
  margin-left: auto;
  color: #6c7792;
  font-size: 11px;
}
.rule-clear {
  color: #8d97b1;
}

@media (max-width: 1100px) {
  .rule-actions {
    margin-left: 0;
  }
}
@media (max-width: 980px) {
  .rule-panel,
  .rule-panel.open {
    padding: 12px 14px;
  }
  .rule-strip {
    gap: 10px;
  }
  .rule-facts {
    flex-basis: 100%;
    order: 3;
    padding-left: 0;
    border-left: none;
    padding-top: 10px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    gap: 6px 10px;
  }
  .rule-actions {
    margin-left: auto;
  }
  .rule-actions .btn-sm {
    padding: 0 9px;
  }
  .rule-row {
    flex-direction: column;
    gap: 5px;
  }
  .rule-label {
    width: auto;
    line-height: 1.4;
  }
  .rule-legend {
    margin-left: 0;
    flex-basis: 100%;
  }
  .rule-clear {
    display: none;
  }
  .rule-chip {
    height: 28px;
    padding: 0 9px;
    font-size: 12px;
  }
}
@media (max-width: 520px) {
  .rule-actions {
    width: 100%;
    margin-left: 0;
  }
  .rule-actions .btn-sm {
    flex: 1;
  }
}
</style>
