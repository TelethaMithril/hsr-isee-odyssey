<script setup lang="ts">
import { ref } from 'vue'
import BaseModal from './BaseModal.vue'
import UiIcon from './UiIcon.vue'
import { releaseNoticeFor } from '../data/releaseNotices'
import { hasSeenReleaseVersion, markReleaseVersionSeen } from '../lib/releaseNotice'

const props = defineProps<{ version: string }>()
const notice = releaseNoticeFor(props.version)
/** 每个版本第一次打开时展示；关闭（按钮 / Esc / 蒙层 / 右上角）都算已读。 */
const open = ref(!!notice && !hasSeenReleaseVersion(props.version))

function dismiss() {
  if (!open.value) return
  open.value = false
  if (notice) markReleaseVersionSeen(props.version)
}
</script>

<template>
  <BaseModal
    v-if="notice"
    :open="open"
    width="620px"
    eyebrow="ASTRAL EXPRESS · UPDATE LOG"
    :title="notice.title"
    :subtitle="notice.subtitle"
    @close="dismiss"
  >
    <div class="release-notice">
      <section class="notice-hero" aria-label="版本信息">
        <div class="notice-hero-copy">
          <span class="notice-overline"><UiIcon name="spark" :size="10" />新版本已上线</span>
          <div class="notice-version-row">
            <strong class="notice-version">{{ notice.version }}</strong>
            <time class="notice-date" :datetime="notice.date.replace(/\./g, '-')">{{ notice.date }}</time>
          </div>
        </div>
        <div class="notice-art" aria-hidden="true">
          <i class="notice-orbit orbit-one"></i>
          <i class="notice-orbit orbit-two"></i>
          <span class="notice-art-star"><UiIcon name="spark" :size="30" /></span>
          <i class="notice-dot dot-one"></i>
          <i class="notice-dot dot-two"></i>
          <i class="notice-dot dot-three"></i>
        </div>
      </section>

      <div class="notice-list-head" aria-hidden="true">
        <span class="notice-list-kicker">WHAT'S NEW</span>
        <i></i>
        <span class="notice-list-count">本次更新 · {{ notice.items.length }} 项</span>
      </div>
      <ol class="notice-list" aria-label="更新内容">
        <li v-for="(item, index) in notice.items" :key="item.title" class="notice-item">
          <span class="notice-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          <div class="notice-item-copy">
            <div class="notice-item-heading">
              <span class="notice-tag">{{ item.tag }}</span>
              <h3 class="notice-item-title">{{ item.title }}</h3>
            </div>
            <p class="notice-item-desc">{{ item.description }}</p>
          </div>
        </li>
      </ol>
    </div>

    <template #footer>
      <span class="notice-footnote">每个版本仅展示一次</span>
      <button class="btn btn-gold notice-cta" type="button" @click="dismiss">
        <UiIcon name="spark" :size="13" />收下星意，继续奇旅
      </button>
    </template>
  </BaseModal>
</template>

<style scoped>
.release-notice {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* ---------- 版本号主视觉：深空蓝底 + 星轨与四芒星 ---------- */
.notice-hero {
  position: relative;
  isolation: isolate;
  min-height: 146px;
  display: flex;
  align-items: center;
  overflow: hidden;
  padding: 19px 22px;
  border-radius: 16px;
  border: 1px solid rgba(232, 197, 134, 0.24);
  background:
    radial-gradient(120% 155% at 94% 0%, rgba(117, 151, 250, 0.28), transparent 58%),
    linear-gradient(130deg, rgba(46, 62, 111, 0.76), rgba(17, 25, 51, 0.84));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.06),
    inset 0 0 50px rgba(113, 137, 211, 0.08),
    0 18px 32px -28px #000;
}
.notice-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  opacity: 0.38;
  background-image:
    radial-gradient(circle, rgba(255, 246, 220, 0.85) 0 1px, transparent 1.5px),
    radial-gradient(circle, rgba(177, 201, 255, 0.7) 0 1px, transparent 1.4px);
  background-size: 82px 76px, 121px 103px;
  background-position: 12px 18px, 50px 30px;
}
.notice-hero-copy {
  position: relative;
  z-index: 2;
}
.notice-overline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.5;
  letter-spacing: 0.16em;
  color: #d2be96;
}
.notice-overline .uicon {
  color: var(--gold);
  opacity: 0.9;
}
.notice-version-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 13px;
  margin-top: 6px;
}
.notice-version {
  font-family: var(--font-latin);
  font-size: 42px;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: 0.035em;
  color: var(--gold-bright);
  text-shadow: 0 0 28px rgba(232, 197, 134, 0.24);
}
.notice-date {
  padding-left: 13px;
  border-left: 1px solid rgba(232, 197, 134, 0.3);
  font-family: var(--font-latin);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.12em;
  color: #aab5cc;
  white-space: nowrap;
}
.notice-art {
  position: absolute;
  top: 50%;
  right: 6px;
  width: 212px;
  height: 146px;
  z-index: 1;
  transform: translateY(-50%);
  pointer-events: none;
}
.notice-orbit {
  position: absolute;
  left: 50%;
  top: 50%;
  border-radius: 50%;
  border: 1px solid rgba(232, 197, 134, 0.36);
}
.orbit-one {
  width: 186px;
  height: 60px;
  margin: -30px 0 0 -93px;
  transform: rotate(-22deg);
}
.orbit-two {
  width: 146px;
  height: 48px;
  margin: -24px 0 0 -73px;
  transform: rotate(31deg);
  border-color: rgba(163, 190, 255, 0.28);
}
.notice-art-star {
  position: absolute;
  left: 50%;
  top: 50%;
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin: -28px 0 0 -28px;
  color: #f8e1ad;
  filter: drop-shadow(0 0 13px rgba(249, 231, 191, 0.5));
}
.notice-dot {
  position: absolute;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #f3d79e;
  box-shadow: 0 0 10px 1px rgba(243, 215, 158, 0.5);
}
.dot-one {
  left: 27px;
  top: 37px;
}
.dot-two {
  right: 28px;
  bottom: 33px;
  width: 4px;
  height: 4px;
  background: #bfd4ff;
  box-shadow: 0 0 10px 1px rgba(191, 212, 255, 0.45);
}
.dot-three {
  left: 98px;
  top: 15px;
  width: 3px;
  height: 3px;
  opacity: 0.8;
}

/* ---------- 更新内容 ---------- */
.notice-list-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 2px;
}
.notice-list-kicker {
  font-family: var(--font-latin);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.23em;
  color: #c1a46f;
  white-space: nowrap;
}
.notice-list-head > i {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, rgba(232, 197, 134, 0.26), transparent);
}
.notice-list-count {
  font-size: 10.5px;
  line-height: 1.5;
  letter-spacing: 0.04em;
  color: #8995b0;
  white-space: nowrap;
}
.notice-list {
  list-style: none;
  margin: -2px 0 0;
  padding: 0;
}
.notice-item {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  padding: 14px 2px;
}
.notice-item + .notice-item {
  border-top: 1px solid rgba(255, 255, 255, 0.065);
}
.notice-index {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  border: 1px solid rgba(232, 197, 134, 0.3);
  background: linear-gradient(145deg, rgba(232, 197, 134, 0.14), rgba(156, 200, 255, 0.045));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07);
  color: var(--gold-bright);
  font-family: var(--font-latin);
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
}
.notice-item-copy {
  min-width: 0;
}
.notice-item-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px 9px;
}
.notice-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid rgba(232, 197, 134, 0.25);
  background: rgba(232, 197, 134, 0.075);
  color: var(--gold);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.08em;
  line-height: 1;
  white-space: nowrap;
}
.notice-item-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.045em;
  color: var(--ink);
}
.notice-item-desc {
  margin-top: 4px;
  font-size: 12.5px;
  line-height: 1.8;
  letter-spacing: 0.01em;
  color: #98a4be;
  /* 中文按标点换行，不把“4 人”这类数字与单位的组合拆开。 */
  word-break: keep-all;
  overflow-wrap: anywhere;
}
@media (min-width: 641px) {
  .notice-item-desc {
    /* 宽屏的说明只有一两行：两个子句长短均衡，不会留下孤字。 */
    text-wrap: balance;
  }
}

/* ---------- 底部操作 ---------- */
.notice-footnote {
  margin-right: auto;
  font-size: 10.5px;
  letter-spacing: 0.05em;
  color: #7f8ba4;
}
.notice-cta {
  padding: 0 18px;
}

@media (max-width: 640px) {
  .release-notice {
    gap: 14px;
  }
  .notice-hero {
    min-height: 132px;
    padding: 18px 19px;
  }
  .notice-version {
    font-size: 36px;
  }
  .notice-art {
    right: -20px;
    transform: translateY(-50%) scale(0.9);
    opacity: 0.76;
  }
  .notice-item {
    gap: 12px;
    padding: 13px 0;
  }
  .notice-item-title {
    font-size: 15px;
  }
  .notice-item-desc {
    font-size: 12px;
    line-height: 1.75;
  }
}
@media (max-width: 420px) {
  .notice-art {
    right: -58px;
    transform: translateY(-50%) scale(0.84);
    opacity: 0.5;
  }
  .notice-item {
    grid-template-columns: 34px minmax(0, 1fr);
    gap: 11px;
  }
  .notice-index {
    width: 32px;
    height: 32px;
    border-radius: 10px;
    font-size: 11.5px;
  }
  .notice-list-head {
    gap: 7px;
  }
  .notice-list-kicker {
    font-size: 9px;
    letter-spacing: 0.16em;
  }
  .notice-list-count {
    font-size: 10px;
  }
  .notice-footnote {
    flex-basis: 100%;
    margin-right: 0;
    text-align: center;
  }
  .notice-cta {
    width: 100%;
  }
}
</style>
