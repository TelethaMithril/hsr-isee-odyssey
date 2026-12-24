<script setup lang="ts">
import { computed } from 'vue'
import { CHARACTERS, ELEMENT_COLORS, PATH_COLORS, rosterCycle } from '../data/characters'
import { banHit } from '../lib/rules'
import { applyCyclePreset, clearRules, openRuleBuilder, state } from '../store'
import GlyphIcon from './GlyphIcon.vue'
import UiIcon from './UiIcon.vue'

const bannedCount = computed(() => CHARACTERS.filter((c) => banHit(state, c.id)).length)
const trialCount = computed(() => state.mode.trial.length)
/** 当前规则名：自定义规则用保存的名称，官方预设 / 清除后用当前周期名 */
const ruleName = computed(() => state.mode.name || rosterCycle.name)
const isCustomRule = computed(() => !!state.mode.name && state.mode.name !== rosterCycle.name)
const cycleBtnTitle = computed(() =>
  isCustomRule.value
    ? `当前规则「${ruleName.value}」· 点击套用官方「${rosterCycle.name}」预设`
    : `一键套用「${rosterCycle.name}」的禁用、试用、畅行与吉运`,
)
</script>

<template>
  <section class="panel rule-panel">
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
          class="btn btn-sm btn-gold-soft rule-name-btn"
          :class="{ custom: isCustomRule }"
          type="button"
          :title="cycleBtnTitle"
          @click="applyCyclePreset"
        >
          <UiIcon name="spark" :size="12" />{{ ruleName }}
        </button>
        <button class="btn btn-sm btn-quiet" type="button" @click="openRuleBuilder">
          <UiIcon name="plus" :size="13" />新建规则
        </button>
        <button
          class="btn btn-sm btn-quiet rule-clear-top"
          type="button"
          title="清除本期禁用属性 / 命途、畅行、吉运与试用标记，恢复为全部角色可用"
          @click="clearRules"
        >
          <UiIcon name="reset" :size="12" />清除规则
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rule-panel {
  padding: 12px 20px;
  margin-bottom: 14px;
  border-radius: 20px;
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
.rule-name-btn.custom {
  color: #f3ddb0;
  border-color: rgba(232, 197, 134, 0.55);
  background: linear-gradient(180deg, rgba(232, 197, 134, 0.16), rgba(232, 197, 134, 0.07));
}
.rule-name-btn :deep(.uicon) {
  flex: none;
}
.rule-clear-top {
  color: #9aa4bd;
}
.rule-clear-top:hover:not(:disabled) {
  color: #ffc9d0;
}

@media (max-width: 1100px) {
  .rule-actions {
    margin-left: 0;
  }
}
@media (max-width: 980px) {
  .rule-panel {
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
