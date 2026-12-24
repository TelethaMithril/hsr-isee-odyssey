<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { byId } from './data/characters'
import { rosterMeta } from './data/roster'
import { askConfirm, toast } from './composables/useFeedback'
import { isNarrow } from './composables/useViewport'
import { downloadConfigJson } from './lib/download'
import { totalFielded, usableCount, violationsOf } from './lib/rules'
import { decodeSharePayload, shareCodeFromHash } from './lib/storage'
import {
  BLESSING_START,
  BLESSING_STEP,
  blessingCountAt,
  DEPARTURE_AT,
  MAX_BLESSINGS,
  SLOTS,
  TEAM_COUNT,
  TEAM_SIZE,
} from './types'
import { importConfigJson, importShareData, refreshRosterAndState, resetAll, state, ui } from './store'
import ConfirmDialog from './components/ConfirmDialog.vue'
import DragGhost from './components/DragGhost.vue'
import EiModal from './components/EiModal.vue'
import PickerModal from './components/PickerModal.vue'
import OcrModal from './components/OcrModal.vue'
import PlansModal from './components/PlansModal.vue'
import PoolPanel from './components/PoolPanel.vue'
import RuleBar from './components/RuleBar.vue'
import RuleBuilderModal from './components/RuleBuilderModal.vue'
import StarfieldBg from './components/StarfieldBg.vue'
import TeamsPanel from './components/TeamsPanel.vue'
import ToastHost from './components/ToastHost.vue'
import UiIcon from './components/UiIcon.vue'
import UpdateAnnouncementModal from './components/UpdateAnnouncementModal.vue'

const appVersion = __APP_VERSION__
const tab = ref<'pool' | 'teams'>('pool')
const fileInput = ref<HTMLInputElement | null>(null)
const moreOpen = ref(false)
const moreWrap = ref<HTMLElement | null>(null)

const fielded = computed(() => totalFielded(state))
const usable = computed(() => usableCount(state))
const violations = computed(() => violationsOf(state).length)
/** 星途进度：以「已上阵 / 32」为列车长帕姆的位置，0–100（CSS 用百分比） */
const progressPct = computed(() => Math.max(0, Math.min(100, (fielded.value / SLOTS) * 100)))
const completeTeams = computed(() => state.teams.filter((t) => t.length === TEAM_SIZE).length)
/** 已上阵达到 24 位即可发车；八队仍可继续编到 32 位。 */
const canDepart = computed(() => fielded.value >= DEPARTURE_AT)
/** 距离可发车还差几个乘客（达到 24 位后为 0）。 */
const remaining = computed(() => Math.max(0, DEPARTURE_AT - fielded.value))
/** 吉星赐福次数：24–27 位 1 次，28–31 位 2 次，32 位 3 次；未满 24 位为 0 次。 */
const blessingCount = computed(() => blessingCountAt(fielded.value))
/** 下一次提升赐福次数的上阵人数；已达上限时为 null。 */
const nextBlessingAt = computed<number | null>(() =>
  blessingCount.value >= MAX_BLESSINGS ? null : BLESSING_START + blessingCount.value * BLESSING_STEP,
)
const nextBlessingGap = computed(() =>
  nextBlessingAt.value === null ? 0 : Math.max(0, nextBlessingAt.value - fielded.value),
)
/** 帕姆气泡里的赐福提示：当前档位与下一档，不再在轨道上单独放数字标记。 */
const blessingHint = computed(() => {
  if (!canDepart.value) return `达到 ${BLESSING_START} 位可获第 1 次吉星赐福`
  if (nextBlessingAt.value === null) return `${MAX_BLESSINGS} 次吉星赐福已全部获得`
  return `已获 ${blessingCount.value} 次吉星赐福 · 再编入 ${nextBlessingGap.value} 位可获第 ${blessingCount.value + 1} 次`
})
const pamSpeech = computed(() => `${pamLine.value} ${blessingHint.value}`)

/** 帕姆在进度条上的落点：在 0–100 之间留一点边距，避免帕姆压到两端文字 */
const pamLeft = computed(() => {
  const margin = 7 // 帕姆半宽占轨道的约 7%
  return margin + ((100 - margin * 2) * progressPct.value) / 100 + '%'
})
/** 每次加减一位乘客时，让帕姆蹦一下（:key 变化会重播动画） */
const hopTick = ref(0)
watch(fielded, (v, old) => {
  if (v !== old) hopTick.value++
})

/** 帕姆的表情状态：达到 24 位可发车 = 欢呼；距发车线 1–4 人 = 期待（挥手）；差距更大 = 平静 */
const pamMood = computed<'ready' | 'waiting' | 'idle'>(() => {
  if (canDepart.value) return 'ready'
  return remaining.value <= 4 ? 'waiting' : 'idle'
})
const PAM_SRC: Record<'ready' | 'waiting' | 'idle', string> = {
  ready: '/pam/pam-ready.png',
  waiting: '/pam/pam-waiting.png',
  idle: '/pam/pam-idle.png',
}
/** 帕姆的台词：达到 24 位可发车 → 星穹列车准备发车帕！；否则 → 还有 N 位乘客即可发车帕 */
const pamLine = computed(() =>
  canDepart.value ? '星穹列车准备发车帕！' : `还有 ${remaining.value} 位乘客即可发车帕`,
)

/** 台词气泡跟着帕姆走；靠近轨道两端时会超出容器，这里计算需要往内推的像素（负值向左、正值向右）和尾巴对齐位置 */
const railEl = ref<HTMLElement | null>(null)
const bubbleEl = ref<HTMLElement | null>(null)
const bubbleShift = ref('0px')
const bubbleTailX = ref<number | string>('50%')

function placeBubble() {
  const rail = railEl.value
  const bubble = bubbleEl.value
  if (!rail || !bubble) return
  const mover = rail.querySelector('.jp-pam-move') as HTMLElement | null
  if (!mover) return
  const railRect = rail.getBoundingClientRect()
  // 吉星赐福与其它统计同组后，轨道独占进度区；气泡只需以轨道宽度为边界避让。
  // 帕姆中心的「静止」位置：left 过渡中位置会暂时不准，所以按目标 left 百分比换算，气泡与帕姆同一时刻出发同一个曲线
  const pct = parseFloat(mover.style.left) || 0
  const center = (railRect.width * pct) / 100
  const bw = bubble.offsetWidth
  // 气泡几乎占满整行时，不再强制留 4px 额外左右边距，否则会被挤出轨道区域。
  const pad = Math.min(4, Math.max(0, (railRect.width - bw) / 2))
  // 气泡基准：中心对齐帕姆（CSS 里 translateX(-50%)）；越界时再额外推回轨道内。
  const left0 = center - bw / 2
  const targetLeft = Math.min(Math.max(left0, pad), Math.max(pad, railRect.width - bw - pad))
  const shift = targetLeft - left0
  bubbleShift.value = Math.round(shift) + 'px'
  // 小尾巴指向帕姆：在气泡内的位置 = 帕姆中心相对气泡左边的距离（夹在圆角内）
  const tailPx = Math.max(16, Math.min(bw - 16, center - targetLeft))
  bubbleTailX.value = tailPx.toFixed(1) + 'px'
}

// 宽度变化 / 进度变化 / 文字变化 / 字体加载完成后重新摆放气泡
let bubbleTimer = 0
function scheduleBubble() {
  window.clearTimeout(bubbleTimer)
  bubbleTimer = window.setTimeout(placeBubble, 0)
}
watch([pamLeft, pamSpeech, hopTick, isNarrow], () => scheduleBubble())

let resizeObs: ResizeObserver | null = null

function setTab(next: 'pool' | 'teams') {
  // 切换视图保持当前滚动位置，不自动回到顶部
  tab.value = next
}

function onExport() {
  moreOpen.value = false
  downloadConfigJson(state)
  toast('配置文件已导出（JSON）', 'ok')
}

function pickFile() {
  moreOpen.value = false
  fileInput.value?.click()
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    importConfigJson(text)
  } catch {
    toast('文件读取失败', 'error')
  }
  input.value = ''
}

function onResetClick() {
  moreOpen.value = false
  void resetAll()
}

function onDocPointerDown(e: PointerEvent) {
  if (!moreOpen.value) return
  const t = e.target as Node | null
  if (moreWrap.value && t && moreWrap.value.contains(t)) return
  moreOpen.value = false
}

watch(moreOpen, (v) => {
  if (v) window.addEventListener('pointerdown', onDocPointerDown, true)
  else window.removeEventListener('pointerdown', onDocPointerDown, true)
})

async function handleIncomingShare() {
  const code = shareCodeFromHash(location.hash)
  if (!code) return
  history.replaceState(null, '', location.pathname + location.search)
  let d
  try {
    d = decodeSharePayload(code)
  } catch (err) {
    toast((err as Error).message || '分享链接无效或已损坏', 'error')
    return
  }
  const m = d.state.mode
  const lines = [
    `· ${Object.keys(d.state.owned).length} 名持有角色`,
    `· ${totalFielded(d.state)} 名已上阵（八队阵容）`,
  ]
  const bits: string[] = []
  if (m.banEle || m.banPath) {
    bits.push(
      '禁用 ' +
        [m.banEle ? `属性「${m.banEle}」` : '', m.banPath ? `命途「${m.banPath}」` : '']
          .filter(Boolean)
          .join(' + '),
    )
  }
  if (m.trial.length) bits.push(`试用 ${m.trial.length} 人`)
  if (m.passIds.length) bits.push(`畅行 ${m.passIds.length} 人`)
  if (m.luckyIds.length) bits.push(`吉运 ${m.luckyIds.length} 人`)
  if (m.assist) bits.push(`助战 ${byId(m.assist.id)?.name ?? ''} ${m.assist.e}+${m.assist.s}`)
  if (bits.length) lines.push(`· 本期规则：${bits.join('、')}`)

  const ok = await askConfirm({
    eyebrow: 'SHARED FORMATION',
    title: `收到分享方案「${d.name}」`,
    message: `${lines.join('\n')}\n\n载入后会在你自己的浏览器里恢复这套持有、规则与配队，不会覆盖你已保存的方案。`,
    confirmText: '载入这份方案',
    cancelText: '暂不载入',
  })
  if (ok) importShareData(d.name, d.state)
}

const sourceLabel = computed(() =>
  rosterMeta.source === 'remote' ? '已在线同步' : rosterMeta.source === 'cache' ? '本地缓存' : '内置数据',
)

const ROSTER_POLL_MS = 20 * 60 * 1000
const ROSTER_STALE_MS = 5 * 60 * 1000
let rosterTimer = 0

function checkRosterIfStale() {
  if (document.hidden || rosterMeta.checking) return
  if (Date.now() - rosterMeta.checkedAt < ROSTER_STALE_MS) return
  void refreshRosterAndState(true)
}

function onVisibility() {
  if (!document.hidden) checkRosterIfStale()
}

function onCheckRoster() {
  void refreshRosterAndState(false)
}

onMounted(() => {
  // 先做首次在线名册检查，再处理分享链接：
  // 否则分享里携带的新角色可能被尚未更新的名册当成未知 id 丢掉
  void refreshRosterAndState(true).then(() => handleIncomingShare())
  // 长时间停留时后台检查：每 20 分钟一次，切回页面且距上次检查超过 5 分钟也会检查
  rosterTimer = window.setInterval(checkRosterIfStale, ROSTER_POLL_MS)
  document.addEventListener('visibilitychange', onVisibility)
  // 气泡跟随帕姆：监听轨道与气泡尺寸变化
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => scheduleBubble())
    if (railEl.value) resizeObs.observe(railEl.value)
    if (bubbleEl.value) resizeObs.observe(bubbleEl.value)
  }
  window.addEventListener('resize', scheduleBubble, { passive: true })
  document.fonts?.ready.then(() => scheduleBubble()).catch(() => {})
  scheduleBubble()
})

onBeforeUnmount(() => {
  window.clearInterval(rosterTimer)
  window.clearTimeout(bubbleTimer)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('resize', scheduleBubble)
  resizeObs?.disconnect()
})
</script>

<template>
  <StarfieldBg />

  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <defs>
              <linearGradient id="emblem-gold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#fff5de" />
                <stop offset="1" stop-color="#c79852" />
              </linearGradient>
              <radialGradient id="emblem-halo" cx="50%" cy="50%" r="50%">
                <stop offset="0" stop-color="rgba(246,218,160,.32)" />
                <stop offset="1" stop-color="rgba(246,218,160,0)" />
              </radialGradient>
            </defs>
            <circle cx="32" cy="32" r="31" fill="url(#emblem-halo)" />
            <circle cx="32" cy="32" r="27" fill="rgba(7,11,23,.55)" stroke="rgba(232,196,128,.34)" stroke-width="1" />
            <!-- 星轨 -->
            <ellipse
              cx="32"
              cy="32"
              rx="30"
              ry="10.5"
              fill="none"
              stroke="rgba(232,196,128,.5)"
              stroke-width="1"
              transform="rotate(-26 32 32)"
              stroke-dasharray="3 3"
            />
            <!-- 四芒星主星 -->
            <path d="M32 7l3.6 21.4L57 32l-21.4 3.6L32 57l-3.6-21.4L7 32l21.4-3.6z" fill="url(#emblem-gold)" />
            <circle cx="32" cy="32" r="3" fill="#fffaf0" />
            <!-- 轨道上的两颗小星 -->
            <circle cx="53" cy="17" r="1.7" fill="#fbe6bb" />
            <circle cx="12" cy="45" r="1.2" fill="#e8c586" opacity=".8" />
          </svg>
        </div>
        <div class="brand-copy">
          <div class="brand-eyebrow">HONKAI: STAR RAIL · ISEE'S ODYSSEY</div>
          <div class="brand-heading">
            <h1 class="brand-title">我见奇旅</h1>
            <span class="brand-sub">配队模拟器</span>
          </div>
          <p class="brand-tagline">
            <span class="tagline-star" aria-hidden="true">✦</span>
            愿此行，终抵群星
            <span class="tagline-star" aria-hidden="true">✦</span>
          </p>
        </div>
      </div>

      <div class="top-actions">
        <button class="btn btn-gold" type="button" @click="ui.plansOpen = true">
          <UiIcon name="share" :size="15" />方案与分享
        </button>
        <button class="btn btn-glass" type="button" title="从米游社角色列表截图导入已有角色" @click="ui.ocrOpen = true">
          <UiIcon name="image" :size="15" /><span class="btn-text">截图导入</span>
        </button>
        <div ref="moreWrap" class="more-wrap">
          <button
            class="btn btn-ghost"
            type="button"
            :aria-expanded="moreOpen"
            aria-haspopup="menu"
            title="导入 / 导出配置文件、重置"
            @click="moreOpen = !moreOpen"
          >
            <UiIcon name="more" :size="16" /><span class="btn-text">更多</span>
          </button>
          <Transition name="more-pop">
            <div v-if="moreOpen" class="more-menu" :class="{ small: isNarrow }" role="menu">
              <button class="more-item" type="button" role="menuitem" @click="onExport">
                <UiIcon name="download" :size="15" />
                <span><b>导出配置</b><small>把持有、规则与队伍存成 JSON</small></span>
              </button>
              <button class="more-item" type="button" role="menuitem" @click="pickFile">
                <UiIcon name="upload" :size="15" />
                <span><b>导入配置</b><small>读取之前导出的 JSON 文件</small></span>
              </button>
              <i class="more-sep"></i>
              <button class="more-item danger" type="button" role="menuitem" @click="onResetClick">
                <UiIcon name="reset" :size="15" />
                <span><b>重置为默认</b><small>恢复默认持有、八队与本期规则</small></span>
              </button>
            </div>
          </Transition>
        </div>
        <input ref="fileInput" class="visually-hidden" type="file" accept="application/json,.json" @change="onFileChange" />
      </div>
    </header>

    <RuleBar />

    <!-- 星途进度条：把关心的三个数字（可用 / 已上阵 / 违规）放到最显眼的位置 -->
    <section class="journey panel" aria-label="本期概况">
      <div class="journey-title">
        <span class="journey-eyebrow">JOURNEY LOG</span>
        <span class="journey-name">星途进度</span>
      </div>
      <div class="journey-stats">
        <div class="jstat">
          <div class="jstat-val">{{ usable }}<span>/ {{ SLOTS }}</span></div>
          <div class="jstat-lab">可使用角色</div>
        </div>
        <i class="jsep"></i>
        <div class="jstat">
          <div class="jstat-val">{{ fielded }}<span>/ {{ SLOTS }}</span></div>
          <div class="jstat-lab">已上阵</div>
        </div>
        <i class="jsep"></i>
        <div class="jstat" :class="{ alarm: violations > 0 }">
          <div class="jstat-val">{{ violations }}</div>
          <div class="jstat-lab">规则违规</div>
        </div>
        <i class="jsep"></i>
        <div class="jstat">
          <div class="jstat-val">{{ completeTeams }}<span>/ {{ TEAM_COUNT }}</span></div>
          <div class="jstat-lab">满编队伍</div>
        </div>
        <i class="jsep"></i>
        <div
          class="jstat jp-blessing"
          role="group"
          :aria-label="`吉星赐福 ${blessingCount} / ${MAX_BLESSINGS} 次`"
          :title="`已上阵 ${fielded} 位：当前拥有 ${blessingCount} / ${MAX_BLESSINGS} 次吉星赐福`"
        >
          <div class="jstat-val jp-blessing-val">{{ blessingCount }}<span>/ {{ MAX_BLESSINGS }}</span></div>
          <div class="jstat-lab">吉星赐福</div>
        </div>
      </div>
      <div class="journey-progress">
        <div class="jp-route">
          <div ref="railEl" class="jp-rail">
            <i class="jp-fill" :style="{ width: progressPct + '%' }"></i>
            <span class="jp-ties" aria-hidden="true"></span>
            <span class="jp-flag start" aria-hidden="true">出发</span>
            <span class="jp-flag end" aria-hidden="true">群星</span>
            <div class="jp-pam-move" :style="{ left: pamLeft }">
              <div
                class="jp-pam"
                :class="`mood-${pamMood}`"
                :key="hopTick"
                :title="pamSpeech"
              >
                <img :src="PAM_SRC[pamMood]" :alt="'列车长帕姆'" draggable="false" />
                <span v-if="canDepart" class="jp-pam-stars" aria-hidden="true">✦ ✦</span>
              </div>
              <p ref="bubbleEl" class="jp-bubble" :class="`mood-${pamMood}`" :style="{ '--tail-x': bubbleTailX, '--bubble-shift': bubbleShift }" role="status" aria-live="polite">
                <span class="jp-bubble-who">帕姆</span>
                <span class="jp-bubble-text">
                  <span class="jp-bubble-main">{{ pamLine }}</span>
                  <span class="jp-bubble-blessing"><i aria-hidden="true">✦</i><span>{{ blessingHint }}</span></span>
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div v-if="isNarrow" class="m-tabs" role="tablist" aria-label="视图切换">
      <button
        class="m-tab"
        :class="{ on: tab === 'pool' }"
        type="button"
        role="tab"
        :aria-selected="tab === 'pool'"
        @click="setTab('pool')"
      >
        <span class="m-tab-icon"><UiIcon name="bookmark" :size="14" /></span>
        星穹名册
        <span class="m-tab-badge">{{ usable }}</span>
      </button>
      <button
        class="m-tab"
        :class="{ on: tab === 'teams' }"
        type="button"
        role="tab"
        :aria-selected="tab === 'teams'"
        @click="setTab('teams')"
      >
        <span class="m-tab-icon"><UiIcon name="spark" :size="14" /></span>
        阵容编排
        <span class="m-tab-badge" :class="{ alarm: violations > 0 }">{{ fielded }}/{{ SLOTS }}</span>
      </button>
    </div>

    <main class="workspace" :data-tab="tab">
      <PoolPanel />
      <TeamsPanel />
    </main>

    <footer class="site-foot">
      <div class="foot-tagline">
        <i></i><UiIcon name="spark" :size="11" /><span>愿此行，终抵群星</span><UiIcon name="spark" :size="11" /><i></i>
      </div>
      <p class="foot-main">《崩坏：星穹铁道》相关素材、角色与游戏内容著作权归米哈游所有。</p>
      <p class="foot-sub">
        本工具为配队模拟器，由b站<a
          class="foot-author"
          href="https://space.bilibili.com/33673482"
          target="_blank"
          rel="noopener noreferrer"
          title="前往 @TelethaW 的哔哩哔哩空间"
          aria-label="@TelethaW 的哔哩哔哩空间"
        ><UiIcon name="spark" :size="10" class="foot-author-star" /><span class="foot-author-handle">@TelethaW</span></a
        >制作，仅供交流参考，非商业用途，与米哈游无关 · 配置只保存在你自己的浏览器里
      </p>
      <div
        class="roster-status"
        :title="
          rosterMeta.error
            ? `最近一次检查失败：${rosterMeta.error}`
            : rosterMeta.updatedAt
              ? `名册更新时间：${rosterMeta.updatedAt}`
              : ''
        "
      >
        <span class="roster-dot" :class="rosterMeta.source" aria-hidden="true"></span>
        <span>角色数据 v{{ rosterMeta.version }} · {{ rosterMeta.count }} 名 · {{ sourceLabel }}</span>
        <span v-if="rosterMeta.error" class="roster-err">· 最近检查失败</span>
        <button class="roster-refresh" type="button" :disabled="rosterMeta.checking" @click="onCheckRoster">
          <UiIcon name="reset" :size="11" :class="{ spinning: rosterMeta.checking }" />{{
            rosterMeta.checking ? '检查中…' : '检查更新'
          }}
        </button>
      </div>
      <p class="foot-latin">ASTRAL EXPRESS · ISEE'S ODYSSEY · {{ appVersion }}</p>
    </footer>
  </div>

  <RuleBuilderModal />
  <PickerModal />
  <EiModal />
  <PlansModal />
  <OcrModal />
  <UpdateAnnouncementModal :version="appVersion" />
  <ConfirmDialog />
  <ToastHost />
  <DragGhost />
</template>

<style scoped>
.shell {
  position: relative;
  z-index: 2;
  width: min(1520px, 100%);
  margin: 0 auto;
  padding: 0 clamp(14px, 2.6vw, 38px);
}

/* ---------- 顶栏 ---------- */
.topbar {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  padding: 26px 0 14px;
  position: relative;
}
.brand {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.brand-mark {
  width: 66px;
  height: 66px;
  flex: none;
  filter: drop-shadow(0 0 20px rgba(232, 196, 128, 0.4));
  animation: emblem-float 7s ease-in-out infinite;
}
.brand-mark svg {
  width: 100%;
  height: 100%;
  display: block;
}
@keyframes emblem-float {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  50% {
    transform: translateY(-3px) rotate(2.5deg);
  }
}
.brand-copy {
  min-width: 0;
}
.brand-eyebrow {
  font-family: var(--font-latin);
  font-size: 9.5px;
  letter-spacing: 0.3em;
  color: #a88c5e;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.brand-heading {
  margin-top: 4px;
  display: flex;
  align-items: baseline;
  gap: 12px;
  line-height: 1.1;
  white-space: nowrap;
}
.brand-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(28px, 3.2vw, 44px);
  font-weight: 800;
  letter-spacing: 0.13em;
  line-height: 1.1;
  background: linear-gradient(180deg, #fffaf0 8%, #f4dca8 52%, #c39450 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 4px 18px rgba(232, 196, 128, 0.18));
  white-space: nowrap;
}
/* 副字独立于渐变文字之外：不再继承 background-clip / 透明色 / 滤镜，保持边缘清晰 */
.brand-sub {
  font-family: var(--font-serif);
  font-size: clamp(11.2px, 1.28vw, 16.8px);
  font-weight: 600;
  letter-spacing: 0.3em;
  line-height: 1.1;
  color: #dcc8a2;
  -webkit-text-fill-color: #dcc8a2;
  padding-left: 13px;
  border-left: 1px solid rgba(232, 196, 128, 0.34);
  white-space: nowrap;
}
.brand-tagline {
  margin-top: 7px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: var(--font-serif);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.22em;
  color: #c3b291;
  line-height: 1.6;
}
.tagline-star {
  font-size: 9px;
  color: #e8c586;
  letter-spacing: 0;
  opacity: 0.85;
  animation: star-breathe 3.6s ease-in-out infinite;
}
.tagline-star:last-child {
  animation-delay: 1.8s;
}
@keyframes star-breathe {
  0%,
  100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}
.top-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.btn-glass {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(232, 200, 142, 0.22);
}
.btn-ghost {
  border-color: transparent;
  background: rgba(255, 255, 255, 0.03);
  color: var(--ink-dim);
}
.btn-ghost:hover:not(:disabled) {
  color: var(--ink);
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.1);
}

/* 更多菜单 */
.more-wrap {
  position: relative;
}
.more-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 60;
  width: 236px;
  padding: 6px;
  border-radius: 14px;
  border: 1px solid rgba(232, 200, 142, 0.22);
  background: linear-gradient(180deg, rgba(22, 32, 58, 0.97), rgba(10, 16, 32, 0.98));
  box-shadow: 0 24px 50px -20px rgba(0, 0, 0, 0.9);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.more-item {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 9px;
  text-align: left;
  color: var(--ink-dim);
  transition: background 0.15s, color 0.15s;
}
.more-item :deep(.uicon) {
  margin-top: 2px;
  color: var(--gold-dim);
  flex: none;
}
.more-item span {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.more-item b {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.4;
}
.more-item small {
  font-size: 10.5px;
  color: #7f89a3;
  line-height: 1.5;
  margin-top: 1px;
}
.more-item:hover {
  background: rgba(232, 197, 134, 0.09);
}
.more-item:hover b {
  color: var(--gold-bright);
}
.more-item.danger b {
  color: #f3b4bc;
}
.more-item.danger :deep(.uicon) {
  color: #e08f9a;
}
.more-item.danger:hover {
  background: rgba(255, 125, 140, 0.1);
}
.more-sep {
  display: block;
  height: 1px;
  margin: 4px 8px;
  background: rgba(255, 255, 255, 0.07);
}
.more-pop-enter-active,
.more-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.more-pop-enter-from,
.more-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

/* ---------- 星途进度条 ---------- */
.journey {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 22px;
  padding: 14px 22px 16px;
  margin-bottom: 14px;
  border-radius: 20px;
  overflow: hidden;
}
.journey::after {
  /* 右端一抹星金光芒 */
  content: '';
  position: absolute;
  right: -60px;
  top: -70px;
  width: 260px;
  height: 200px;
  background: radial-gradient(closest-side, rgba(232, 196, 128, 0.14), transparent 75%);
  pointer-events: none;
}
.journey-title {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-right: 20px;
  border-right: 1px solid rgba(255, 255, 255, 0.07);
}
.journey-eyebrow {
  font-family: var(--font-latin);
  font-size: 9px;
  letter-spacing: 0.28em;
  color: #a88c5e;
}
.journey-name {
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: var(--ink);
}
.journey-stats {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
.jstat {
  text-align: center;
  min-width: 46px;
}
.jstat-val {
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--gold-bright);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.jstat-val span {
  font-family: var(--font-sans);
  font-size: 10.5px;
  font-weight: 400;
  color: #7c86a1;
  margin-left: 3px;
}
.jstat-lab {
  font-size: 10.5px;
  letter-spacing: 0.1em;
  color: #8791aa;
  margin-top: 3px;
  white-space: nowrap;
}
.jstat.alarm .jstat-val {
  color: #ff9aa7;
}
.jsep {
  width: 1px;
  height: 28px;
  background: rgba(255, 255, 255, 0.08);
  flex: none;
}
.journey-progress {
  flex: 1;
  min-width: 180px;
}
.jp-blessing-val {
  white-space: nowrap;
}
.jp-route {
  position: relative;
  flex: 1;
  min-width: 0;
}
.jp-rail {
  position: relative;
  /* 轨道中线在 30px；下方留足两行帕姆气泡的高度，避免被 .journey 的 overflow 裁切 */
  height: 118px;
}
/* 轨道底色：暗色底 + 两条极细的钢轨 */
.jp-rail::before,
.jp-rail::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 1.5px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.12), rgba(255, 236, 196, 0.45) 50%, rgba(255, 255, 255, 0.12));
  pointer-events: none;
}
.jp-rail::before {
  top: calc(30px - 5.5px);
}
.jp-rail::after {
  top: calc(30px + 4px);
}
/* 已行驶部分的暖色进度条 */
.jp-fill {
  position: absolute;
  left: 0;
  top: calc(30px - 5px);
  height: 10px;
  border-radius: 4px;
  background: linear-gradient(90deg, rgba(232, 197, 134, 0.1), rgba(232, 197, 134, 0.32));
  box-shadow: 0 0 12px rgba(232, 197, 134, 0.25);
  pointer-events: none;
  transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}
/* 枕木：用重复渐变画出，并沿行驶方向滚动 */
.jp-ties {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(30px - 7px);
  height: 14px;
  pointer-events: none;
  background-image: repeating-linear-gradient(
    90deg,
    rgba(232, 197, 134, 0.34) 0 3px,
    transparent 3px 16px
  );
  -webkit-mask-image: linear-gradient(90deg, rgba(0, 0, 0, 0.25), #000 30%, #000 70%, rgba(0, 0, 0, 0.25));
  mask-image: linear-gradient(90deg, rgba(0, 0, 0, 0.25), #000 30%, #000 70%, rgba(0, 0, 0, 0.25));
  animation: ties-move 0.9s linear infinite;
}
@keyframes ties-move {
  to {
    background-position-x: -16px;
  }
}
/* 帕姆定位器：按进度左右滑动；气泡是它的子元素，会跟着一起走 */
.jp-pam-move {
  position: absolute;
  top: 30px;
  width: 0;
  height: 0;
  transition: left 0.6s cubic-bezier(0.3, 1.4, 0.5, 1);
  z-index: 3;
  pointer-events: none;
}
/* 轨上的列车长帕姆 */
.jp-pam {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -56%);
  width: 50px;
  height: 50px;
  display: grid;
  place-items: center;
  pointer-events: none;
  filter: drop-shadow(0 3px 5px rgba(0, 0, 0, 0.55));
  animation: pam-hop 0.55s cubic-bezier(0.3, 1.6, 0.5, 1);
}
.jp-pam img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}
.jp-pam::after {
  /* 帕姆脚下的光晕，站在铁轨上 */
  content: '';
  position: absolute;
  left: 50%;
  bottom: -2px;
  width: 34px;
  height: 8px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(closest-side, rgba(255, 214, 140, 0.5), transparent 70%);
  filter: blur(1.5px);
  z-index: -1;
}
/* 达到 24 位可发车时帕姆更兴奋：轻微跳动 + 金色光晕 */
.jp-pam.mood-ready::after {
  width: 42px;
  background: radial-gradient(closest-side, rgba(255, 224, 150, 0.75), transparent 70%);
  animation: pam-glow 1.1s ease-in-out infinite;
}
.jp-pam.mood-ready img {
  animation: pam-cheer 0.9s ease-in-out infinite;
}
@keyframes pam-hop {
  0% {
    transform: translate(-50%, -30%) rotate(-7deg) scale(0.94);
  }
  55% {
    transform: translate(-50%, -74%) rotate(4deg) scale(1.05);
  }
  100% {
    transform: translate(-50%, -52%) rotate(0deg) scale(1);
  }
}
@keyframes pam-cheer {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  50% {
    transform: translateY(-3px) rotate(-3deg);
  }
}
@keyframes pam-glow {
  0%,
  100% {
    opacity: 0.55;
    transform: translateX(-50%) scale(1);
  }
  50% {
    opacity: 1;
    transform: translateX(-50%) scale(1.25);
  }
}
.jp-flag {
  position: absolute;
  top: 30px;
  transform: translateY(-50%);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  color: #6f7b96;
  pointer-events: none;
}
.jp-flag.start {
  left: 0;
  transform: translateY(-50%) translateY(-13px);
}
.jp-flag.end {
  right: 0;
  color: var(--gold-dim);
  transform: translateY(-50%) translateY(-13px);
}
/* 台词气泡：第一行是发车状态，第二行把本次档位与下一次赐福提示融进帕姆的话里。 */
.jp-bubble {
  position: absolute;
  left: 0;
  top: 30px;
  /* 以帕姆所在的定位点为基准：先平移自身一半宽度，再由 --bubble-shift 做边界避让的额外位移 */
  transform: translateX(calc(-50% + var(--bubble-shift, 0px)));
  width: max-content;
  max-width: min(330px, calc(100vw - 58px));
  white-space: normal;
  transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
  display: inline-flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 11px 6px 6px;
  border-radius: 12px;
  border: 1px solid rgba(232, 197, 134, 0.28);
  background: rgba(10, 16, 32, 0.82);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 8px 18px -10px rgba(0, 0, 0, 0.8);
  font-size: 12px;
  line-height: 1.5;
  color: #ccd4e6;
}
.jp-bubble::before {
  content: '';
  position: absolute;
  left: var(--tail-x, 50%);
  top: -5px;
  width: 8px;
  height: 8px;
  transform: translateX(-50%) rotate(45deg);
  background: rgba(10, 16, 32, 0.82);
  border-left: 1px solid rgba(232, 197, 134, 0.28);
  border-top: 1px solid rgba(232, 197, 134, 0.28);
}
.jp-bubble-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.jp-bubble-main {
  display: block;
  overflow-wrap: anywhere;
}
.jp-bubble-blessing {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  color: #c5b284;
  font-size: 10.5px;
  font-weight: 400;
  line-height: 1.5;
  text-shadow: none;
}
.jp-bubble-blessing > span:last-child {
  min-width: 0;
  overflow-wrap: anywhere;
  /* 更窄的屏幕仍要换行时，让两行更均衡，避免只剩一个孤字。 */
  text-wrap: balance;
}
.jp-bubble-blessing i {
  flex: none;
  margin-top: 1px;
  font-style: normal;
  font-size: 9px;
  line-height: 1.45;
  color: #f2ce80;
  text-shadow: 0 0 8px rgba(255, 214, 130, 0.45);
}
.jp-bubble-who {
  flex: none;
  margin-top: 1px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #241a08;
  background: linear-gradient(135deg, #f7e2b4, #d4a960);
}
.jp-bubble.mood-waiting {
  border-color: rgba(232, 197, 134, 0.45);
}
.jp-bubble.mood-ready {
  border-color: rgba(255, 224, 150, 0.65);
  background: rgba(58, 40, 14, 0.88);
}
.jp-bubble.mood-ready::before {
  background: rgba(58, 40, 14, 0.88);
  border-left-color: rgba(255, 224, 150, 0.65);
  border-top-color: rgba(255, 224, 150, 0.65);
}
.jp-bubble.mood-ready .jp-bubble-main {
  font-weight: 700;
  color: var(--gold-bright);
  text-shadow: 0 0 12px rgba(255, 214, 130, 0.5);
}
.jp-bubble.mood-ready .jp-bubble-blessing {
  color: #e8cf9a;
}
/* 可发车后帕姆头顶飘两枚小星 */
.jp-pam-stars {
  position: absolute;
  left: 50%;
  top: -8px;
  transform: translateX(-50%);
  font-size: 9px;
  letter-spacing: 3px;
  color: #ffe6ad;
  text-shadow: 0 0 6px rgba(255, 214, 130, 0.9);
  animation: pam-stars 1.6s ease-in-out infinite;
  pointer-events: none;
}
@keyframes pam-stars {
  0%,
  100% {
    opacity: 0.35;
    transform: translate(-50%, 1px) scale(0.9);
  }
  50% {
    opacity: 1;
    transform: translate(-50%, -3px) scale(1.08);
  }
}

/* 移动端标签 */
.m-tabs {
  display: none;
}

/* ---------- 主工作区 ---------- */
.workspace {
  margin-top: 14px;
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

/* ---------- 页脚 ---------- */
.site-foot {
  padding: 30px 8px 30px;
  text-align: center;
}
.foot-tagline {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--gold);
  font-family: var(--font-serif);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.28em;
  margin-bottom: 12px;
  opacity: 0.9;
}
.foot-tagline i {
  display: block;
  width: 64px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(232, 196, 128, 0.45));
}
.foot-tagline i:last-child {
  background: linear-gradient(90deg, rgba(232, 196, 128, 0.45), transparent);
}
.foot-main {
  font-size: 11.5px;
  color: #7f8aa5;
  line-height: 1.8;
}
.foot-sub {
  font-size: 11px;
  color: #67728c;
  line-height: 1.8;
  margin-top: 2px;
}
/* 页脚作者署名：把 @TelethaW 做成一枚可点击的星金徽记。星芒会呼吸，偶尔有星光掠过；悬停时徽记提亮。 */
.foot-author {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  margin: 0 2px;
  padding: 1px 8px 1px 6px;
  border: 1px solid rgba(232, 197, 134, 0.28);
  border-radius: 999px;
  vertical-align: middle;
  color: var(--gold-bright);
  background:
    radial-gradient(100% 160% at 12% 0%, rgba(255, 234, 186, 0.13), transparent 58%),
    rgba(232, 197, 134, 0.055);
  box-shadow: inset 0 1px 0 rgba(255, 246, 220, 0.07);
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: 0.015em;
  text-decoration: none;
  transform: translateY(-0.5px);
  transition:
    border-color 0.25s ease,
    background 0.25s ease,
    box-shadow 0.25s ease,
    transform 0.25s ease;
}
.foot-author-star,
.foot-author-handle {
  position: relative;
  z-index: 1;
}
.foot-author-star {
  color: var(--gold);
  filter: drop-shadow(0 0 3px rgba(232, 197, 134, 0.45));
  animation: foot-author-breathe 3.8s ease-in-out infinite;
  transition:
    color 0.25s ease,
    transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.4);
}
.foot-author-handle {
  color: inherit;
  font-family: inherit;
  font-weight: 700;
  letter-spacing: 0.025em;
  text-shadow: 0 0 10px rgba(232, 197, 134, 0.28);
  transition: text-shadow 0.25s ease;
}
.foot-author::after {
  content: "";
  position: absolute;
  z-index: 0;
  top: -40%;
  bottom: -40%;
  left: 0;
  width: 42%;
  background: linear-gradient(90deg, transparent, rgba(255, 244, 216, 0.28), transparent);
  pointer-events: none;
  transform: translateX(-220%) skewX(-20deg);
  animation: foot-author-sheen 7s ease-in-out infinite;
}
.foot-author:hover,
.foot-author:focus-visible {
  border-color: rgba(249, 231, 191, 0.58);
  color: #fff7e4;
  background:
    radial-gradient(100% 160% at 12% 0%, rgba(255, 240, 202, 0.2), transparent 58%),
    rgba(232, 197, 134, 0.11);
  box-shadow:
    0 0 16px -7px rgba(232, 197, 134, 0.65),
    inset 0 1px 0 rgba(255, 246, 220, 0.12);
  transform: translateY(-1px);
}
.foot-author:hover .foot-author-star,
.foot-author:focus-visible .foot-author-star {
  color: #fff3d2;
  /* 四芒星转 45° 才看得出“闪了一下”；90° 会因对称而看不出旋转。 */
  transform: rotate(45deg) scale(1.18);
}
.foot-author:hover .foot-author-handle,
.foot-author:focus-visible .foot-author-handle {
  text-shadow: 0 0 12px rgba(249, 231, 191, 0.45);
}
.foot-author:focus-visible {
  outline: 1px solid rgba(249, 231, 191, 0.85);
  outline-offset: 2px;
}
.foot-author:active {
  transform: translateY(0) scale(0.97);
}
@keyframes foot-author-breathe {
  0%,
  100% {
    opacity: 0.78;
    filter: drop-shadow(0 0 2px rgba(232, 197, 134, 0.25));
  }
  50% {
    opacity: 1;
    filter: drop-shadow(0 0 5px rgba(232, 197, 134, 0.75));
  }
}
@keyframes foot-author-sheen {
  0%,
  78% {
    opacity: 0;
    transform: translateX(-220%) skewX(-20deg);
  }
  82% {
    opacity: 1;
  }
  96% {
    opacity: 0.9;
    transform: translateX(360%) skewX(-20deg);
  }
  100% {
    opacity: 0;
    transform: translateX(360%) skewX(-20deg);
  }
}
.roster-status {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.055);
  background: rgba(8, 13, 27, 0.45);
  font-size: 11px;
  line-height: 1.8;
  color: #75809b;
}
.roster-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #7f8aa5;
  box-shadow: 0 0 8px rgba(127, 138, 165, 0.6);
  flex: none;
}
.roster-dot.remote {
  background: #7fd8b4;
  box-shadow: 0 0 8px rgba(127, 216, 180, 0.75);
}
.roster-dot.cache {
  background: #e4bd7a;
  box-shadow: 0 0 8px rgba(232, 197, 134, 0.7);
}
.roster-err {
  color: #ff9faa;
}
.roster-refresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 3px;
  padding: 1px 8px 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(232, 197, 134, 0.22);
  color: #c8b083;
  font-size: 10.5px;
  line-height: 1.6;
  transition: all 0.18s;
}
.roster-refresh:hover:not(:disabled) {
  color: #fff1d6;
  border-color: rgba(232, 197, 134, 0.55);
  background: rgba(232, 197, 134, 0.08);
}
.roster-refresh:disabled {
  opacity: 0.55;
  cursor: default;
}
.spinning {
  animation: roster-spin 1s linear infinite;
}
@keyframes roster-spin {
  to {
    transform: rotate(360deg);
  }
}
.foot-latin {
  margin-top: 10px;
  font-family: var(--font-latin);
  font-size: 9px;
  letter-spacing: 0.32em;
  color: #6f5f45;
}

@media (max-width: 1240px) {
  .workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 980px) {
  .journey-progress {
    flex-basis: 100%;
    min-width: 0;
    order: 5;
  }
  .journey-stats {
    flex: 1;
  }
}
@media (max-width: 520px) {
  .jp-pam {
    width: 40px;
    height: 40px;
  }
  .jp-bubble {
    /* 小屏气泡略微上提；与上方统计行仍留有间距，并停在轨道底边之内。 */
    top: 26px;
    font-size: 11.5px;
    padding: 5px 9px 5px 5px;
  }
  .jp-bubble-blessing {
    font-size: 10px;
  }
}
@media (max-width: 980px) {
  .topbar {
    padding: 18px 0 12px;
    gap: 12px;
  }
  .brand {
    gap: 11px;
  }
  .brand-mark {
    width: 48px;
    height: 48px;
  }
  .brand-eyebrow {
    font-size: 8px;
    letter-spacing: 0.22em;
  }
  .brand-heading {
    gap: 8px;
  }
  .brand-title {
    font-size: 27px;
  }
  .brand-sub {
    font-size: 12px;
    padding-left: 9px;
    letter-spacing: 0.2em;
  }
  .brand-tagline {
    margin-top: 4px;
    font-size: 11px;
    letter-spacing: 0.16em;
  }
  .top-actions {
    margin-left: 0;
    width: 100%;
    gap: 6px;
  }
  .top-actions .btn {
    flex: 1;
    padding: 0 10px;
    height: 36px;
    font-size: 12px;
    gap: 5px;
  }
  .top-actions .btn.btn-gold {
    flex: 1.5;
  }
  .more-wrap {
    flex: 1;
    display: flex;
  }
  .more-wrap > .btn {
    width: 100%;
  }
  .more-menu.small {
    right: 0;
    left: auto;
    top: calc(100% + 6px);
    width: min(220px, calc(100vw - 20px));
    max-width: calc(100vw - 20px);
  }
  .journey {
    gap: 12px;
    padding: 12px 14px 13px;
    margin-bottom: 10px;
  }
  .journey-title {
    padding-right: 12px;
  }
  .journey-name {
    font-size: 14px;
  }
  .journey-eyebrow {
    display: none;
  }
  .journey-stats {
    flex: 1;
    justify-content: space-between;
    gap: 4px;
    flex-wrap: nowrap;
    min-width: 0;
  }
  .jstat {
    min-width: 0;
    flex: 1;
  }
  .journey-progress {
    order: 5;
    flex: 1 1 100%;
    min-width: 0;
  }
  .jstat-val {
    font-size: 19px;
  }
  .jsep {
    height: 22px;
  }
  .m-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: 12px;
    padding: 5px;
    border-radius: 15px;
    background: rgba(9, 15, 30, 0.92);
    border: 1px solid rgba(232, 197, 134, 0.16);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    position: sticky;
    top: 8px;
    z-index: 30;
  }
  .m-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 40px;
    border-radius: 11px;
    color: #8d97b1;
    font-family: var(--font-serif);
    font-size: 14px;
    font-weight: 800;
    letter-spacing: 0.08em;
    transition: all 0.2s;
  }
  .m-tab-icon {
    display: inline-flex;
    opacity: 0.8;
  }
  .m-tab-badge {
    font-family: var(--font-sans);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0;
    padding: 1px 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    color: #b8c1d6;
  }
  .m-tab-badge.alarm {
    background: rgba(255, 125, 140, 0.16);
    color: #ffb3bd;
  }
  .m-tab.on {
    color: #241a08;
    background: linear-gradient(135deg, #f8e3b4, #d3a85f);
    box-shadow: 0 8px 20px -12px rgba(232, 197, 134, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  }
  .m-tab.on .m-tab-badge {
    background: rgba(36, 26, 8, 0.14);
    color: #3b2a0c;
  }
  .workspace {
    margin-top: 10px;
  }
  .workspace[data-tab='pool'] .teams-panel {
    display: none;
  }
  .workspace[data-tab='teams'] .pool-panel {
    display: none;
  }
}
@media (max-width: 520px) {
  .brand-title {
    font-size: 24px;
  }
  .brand-eyebrow {
    display: none;
  }
  .top-actions .btn-text {
    display: none;
  }
  .top-actions .btn {
    flex: 1;
    padding: 0;
  }
  .top-actions .btn.btn-gold {
    flex: 0 0 auto;
    padding: 0 15px;
  }
  .more-menu.small {
    /* 窄屏：宽度跟随视口，右对齐向左展开 */
    width: min(220px, calc(100vw - 28px));
    max-width: calc(100vw - 28px);
    right: 0;
    left: auto;
    top: calc(100% + 6px);
  }
  /* 窄屏上让五项统计（含吉星赐福）独占一行：标题在上，后续的进度轨道仍在下一行。
     不把统计挤在轨道旁，五栏和四条竖线都能保持可读。 */
  .journey-title {
    padding-right: 0;
    border-right: 0;
  }
  .journey-stats {
    flex: 1 1 100%;
    gap: 4px;
  }
  .journey-stats > .jstat {
    /* 以自然内容宽为基准，只把多余空间平均分给五栏，数字和标签不会被压到溢出。 */
    flex: 1 1 auto;
  }
}
@media (max-width: 360px) {
  .journey-stats {
    /* 320px 时两项数字都会变成两位数（如 24/32）；把间隔再收 1px，五个标签仍能完整显示。 */
    gap: 2px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .brand-mark,
  .tagline-star,
  .foot-author-star,
  .foot-author::after {
    animation: none;
  }
  .foot-author,
  .foot-author-star {
    transition: none;
  }
}
</style>
