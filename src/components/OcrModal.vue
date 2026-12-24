<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { askConfirm } from '../composables/useFeedback'
import { CHARACTERS, ELEMENT_COLORS, PATH_COLORS } from '../data/characters'
import { roleTagsOf } from '../data/roleTags'
import { OcrCancelledError, recognizeScreenshot } from '../lib/ocr'
import type { OcrCardResult } from '../lib/ocr'
import { applyOcrImport, state, ui } from '../store'
import { ROLE_TAGS, type Character, type RoleTag } from '../types'
import BaseModal from './BaseModal.vue'
import UiIcon from './UiIcon.vue'

interface OcrItem extends OcrCardResult {
  key: number
  include: boolean
  manual: boolean
  sManual: boolean
}

interface RunningJob {
  cancelled: boolean
}

const open = computed(() => ui.ocrOpen)
const items = ref<OcrItem[]>([])
const busy = ref(false)
const errorMsg = ref('')
const mode = ref<'merge' | 'replace'>('merge')
const dragOver = ref(false)
const note = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const pickInput = ref<HTMLInputElement | null>(null)
const pickIndex = ref<number | null>(null)
const pickQuery = ref('')
const pickRole = ref<RoleTag | ''>('')
const progress = reactive({ done: 0, total: 0, text: '' })

let keySeq = 0
let runToken = 0
let currentJob: RunningJob | null = null

const totalStat = computed(() => {
  let ok = 0
  let check = 0
  let unknown = 0
  for (const it of items.value) {
    if (it.manual) continue
    if (it.status === 'ok') ok++
    else if (it.status === 'check') check++
    else unknown++
  }
  return { total: items.value.length, ok, check, unknown }
})
const chosen = computed(() => items.value.filter((it) => it.include && it.cid !== null))
const coneStat = computed(() => {
  let five = 0
  let other = 0
  let none = 0
  let pending = 0
  for (const it of items.value) {
    if (it.cone === 'five') five++
    else if (it.cone === 'four' || it.cone === 'low') other++
    else if (it.cone === 'none') none++
    if (it.sFail) pending++
  }
  return { five, other, none, pending }
})
const percent = computed(() => (progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0))

const pickCurrent = computed(() => (pickIndex.value !== null ? (items.value[pickIndex.value] ?? null) : null))
const pickTitle = computed(() => {
  const it = pickCurrent.value
  return it ? `改选角色 · 第 ${it.row + 1} 行 第 ${it.col + 1} 列` : '改选角色'
})
const pickSubtitle = computed(() => {
  const it = pickCurrent.value
  if (!it) return ''
  if (it.cid === null) return '原识别结果无法匹配参照库，请手动选择截图里对应的角色'
  return `当前识别为「${it.name}」，点击下方角色即可改选`
})
const pickList = computed(() => {
  const q = pickQuery.value.trim().toLowerCase()
  const role = pickRole.value
  return CHARACTERS.filter(
    (c) => (!q || c.name.toLowerCase().includes(q)) && (!role || roleTagsOf(c.id).includes(role)),
  ).sort(
    (a, b) =>
      Number(!!state.owned[b.id]) - Number(!!state.owned[a.id]) || b.rarity - a.rarity || a.id - b.id,
  )
})
const hasPickFilter = computed(() => !!(pickQuery.value.trim() || pickRole.value))

function togglePickRole(role: RoleTag) {
  pickRole.value = pickRole.value === role ? '' : role
}

function resetPickFilters() {
  pickQuery.value = ''
  pickRole.value = ''
}

function badgeOf(it: OcrItem): { t: string; k: string } {
  if (it.manual) return { t: '手动指定', k: 'manual' }
  if (it.status === 'ok') return { t: '已确认', k: 'ok' }
  if (it.status === 'check') return { t: '待确认', k: 'check' }
  return { t: '未识别', k: 'unknown' }
}

function coneLabel(it: OcrItem): string {
  if (it.sManual) {
    const kind =
      it.cone === 'five'
        ? '五星'
        : it.cone === 'four'
          ? '四星'
          : it.cone === 'low'
            ? `${it.coneStars || 3} 星`
            : it.cone === 'none'
              ? '未佩戴'
              : '光锥'
    return `${kind} · 手动叠影 ${it.s}`
  }
  if (it.cone === 'none') return '未佩戴（叠影 0）'
  if (it.cone === 'five') {
    return it.sFail || !it.coneRoman ? '五星 · 叠影未识别（按 0）' : `五星 · 叠影 ${it.coneRoman}（${it.s}）`
  }
  if (it.cone === 'four') return '四星 · 按规则叠影 0'
  if (it.cone === 'low') return `${it.coneStars || 3} 星 · 按规则叠影 0`
  return '光锥未能识别（按 0）'
}

function resetAll() {
  runToken++
  if (currentJob) {
    currentJob.cancelled = true
    currentJob = null
  }
  items.value = []
  busy.value = false
  errorMsg.value = ''
  mode.value = 'merge'
  dragOver.value = false
  note.value = ''
  pickIndex.value = null
  pickQuery.value = ''
  pickRole.value = ''
  progress.done = 0
  progress.total = 0
  progress.text = ''
}

function close() {
  ui.ocrOpen = false
}

function cancelProcessing(silent = false) {
  runToken++
  if (currentJob) {
    currentJob.cancelled = true
    currentJob = null
  }
  busy.value = false
  progress.done = 0
  progress.total = 0
  progress.text = ''
  if (!silent && !items.value.length) errorMsg.value = ''
}

watch(open, (v) => {
  if (v) resetAll()
  else cancelProcessing(true)
  if (v) {
    void nextTick(() => {
      /* 让弹窗过渡开始时输入框处于可交互状态 */
    })
  }
})

function openFileDialog() {
  if (busy.value) return
  errorMsg.value = ''
  fileInput.value?.click()
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const files = input.files
  if (files && files.length) void handleFiles(files)
  input.value = ''
}

async function handleFiles(list: FileList | File[]) {
  const files = Array.from(list).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name))
  if (!files.length) {
    errorMsg.value = '请选择图片文件（PNG / JPG / WebP）'
    return
  }
  if (busy.value) return
  const token = ++runToken
  const job: RunningJob = { cancelled: false }
  currentJob = job
  busy.value = true
  errorMsg.value = ''
  note.value = ''
  progress.done = 0
  progress.total = 0
  progress.text = files.length > 1 ? `准备识别 ${files.length} 张截图…` : '准备识别…'

  const incoming: OcrItem[] = []
  try {
    for (let fi = 0; fi < files.length; fi++) {
      const prefix = files.length > 1 ? `第 ${fi + 1}/${files.length} 张 · ` : ''
      const res = await recognizeScreenshot(files[fi], {
        shouldCancel: () => job.cancelled || token !== runToken,
        onProgress: (p) => {
          if (token !== runToken) return
          progress.done = p.done
          progress.total = p.total
          progress.text = prefix + p.text
        },
      })
      if (job.cancelled || token !== runToken) throw new OcrCancelledError()
      for (const c of res.cards) {
        incoming.push({ ...c, key: ++keySeq, include: true, manual: false, sManual: false })
      }
    }
    if (token !== runToken) return

    // 合并去重：同一个角色只保留第一次出现的那条（保留用户已做的修改）
    const seen = new Set<number>()
    items.value.forEach((it) => {
      if (it.cid !== null) seen.add(it.cid)
    })
    let dup = 0
    let added = 0
    for (const it of incoming) {
      if (it.cid !== null && seen.has(it.cid)) {
        dup++
        continue
      }
      if (it.cid !== null) seen.add(it.cid)
      items.value.push(it)
      added++
    }
    const bits: string[] = []
    if (files.length > 1) bits.push(`已读取 ${files.length} 张截图`)
    if (dup > 0) bits.push(`自动合并 ${dup} 张重复卡片`)
    if (added === 0 && dup > 0) bits.push('没有新增角色')
    note.value = bits.join(' · ')
    if (items.value.length > 0) errorMsg.value = ''
  } catch (err) {
    if (token !== runToken) return
    if (err instanceof OcrCancelledError || (err as Error)?.name === 'OcrCancelledError') {
      /* 用户取消：保留已有结果 */
    } else {
      errorMsg.value = (err as Error)?.message || '识别失败，请换一张截图重试'
    }
  } finally {
    if (token === runToken) {
      busy.value = false
      if (currentJob === job) currentJob = null
    }
  }
}

function onDrop(e: DragEvent) {
  dragOver.value = false
  if (busy.value) return
  const files = e.dataTransfer?.files
  if (files && files.length) void handleFiles(files)
}

function onDragOver(e: DragEvent) {
  if (busy.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  dragOver.value = true
}

function onDragLeave(e: DragEvent) {
  const cur = e.currentTarget as HTMLElement | null
  const related = e.relatedTarget as Node | null
  if (cur && related && cur.contains(related)) return
  dragOver.value = false
}

function onPaste(e: ClipboardEvent) {
  if (!ui.ocrOpen || busy.value || pickIndex.value !== null) return
  const picked: File[] = []
  const files = e.clipboardData?.files
  if (files && files.length) {
    for (const f of Array.from(files)) if (f.type.startsWith('image/')) picked.push(f)
  }
  if (!picked.length && e.clipboardData?.items) {
    for (const it of Array.from(e.clipboardData.items)) {
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile()
        if (f) picked.push(f)
      }
    }
  }
  if (!picked.length) return
  e.preventDefault()
  void handleFiles(picked)
}

function selectAll(v: boolean) {
  items.value.forEach((it) => {
    it.include = v
  })
}

function onEidSelect(it: OcrItem, e: Event) {
  const v = Number((e.target as HTMLSelectElement).value)
  if (Number.isFinite(v)) it.e = Math.min(6, Math.max(0, Math.round(v)))
}

function onSupSelect(it: OcrItem, e: Event) {
  const v = Number((e.target as HTMLSelectElement).value)
  if (!Number.isFinite(v)) return
  it.s = Math.min(5, Math.max(0, Math.round(v)))
  it.sManual = true
  // 手动选过叠影后不再提示“数字未识别”
  it.sFail = false
}

function openPick(i: number) {
  if (busy.value) return
  pickIndex.value = i
  pickQuery.value = ''
  pickRole.value = ''
  void nextTick(() => pickInput.value?.focus())
}

function chooseCharacter(c: Character) {
  const it = pickCurrent.value
  if (!it) return
  // 改选后角色已经人工确定：状态记为已确认（不再显示「未识别 / 待确认」），徽标显示「手动指定」
  it.cid = c.id
  it.name = c.name
  it.status = 'ok'
  it.manual = true
  it.skin = ''
  it.include = true
  pickIndex.value = null
}

function clearPick() {
  const it = pickCurrent.value
  if (!it) return
  it.cid = null
  it.name = ''
  it.skin = ''
  it.manual = false
  it.status = 'unknown'
  pickIndex.value = null
}

function hideImg(e: Event) {
  const el = e.currentTarget as HTMLImageElement | null
  if (el) el.style.visibility = 'hidden'
}

async function apply() {
  const list = chosen.value
  if (!list.length) return
  if (mode.value === 'replace') {
    const ok = await askConfirm({
      eyebrow: 'OVERWRITE IMPORT',
      title: '覆盖导入',
      message: `将清空当前持有角色（${Object.keys(state.owned).length} 名），只保留截图里勾选的 ${list.length} 名角色：星魂与光锥叠影按清单写入（未佩戴、四星及以下叠影为 0）。\n不在截图里的已上阵角色会被撤下，已保存的方案不受影响。确定覆盖吗？`,
      confirmText: '覆盖导入',
      danger: true,
    })
    if (!ok || !ui.ocrOpen) return
  }
  applyOcrImport(
    list.map((it) => ({ cid: it.cid as number, e: it.e, s: it.s })),
    mode.value,
  )
  ui.ocrOpen = false
}

onMounted(() => {
  window.addEventListener('paste', onPaste)
})
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste)
  runToken++
  if (currentJob) currentJob.cancelled = true
})
</script>

<template>
  <BaseModal
    :open="open"
    title="从米游社截图导入"
    eyebrow="SCREENSHOT IMPORT"
    subtitle="上传米游社「已解锁角色」列表截图，在浏览器本地识别角色、星魂与光锥叠影（五星读罗马数字，四星及以下记 0）；核对后合并或覆盖写入持有列表。"
    width="860px"
    @close="close"
  >
    <input ref="fileInput" class="visually-hidden" type="file" accept="image/*" multiple @change="onFileChange" />

    <!-- 识别中 -->
    <div v-if="busy" class="ocr-busy">
      <div class="ocr-orbit" aria-hidden="true">
        <span class="ocr-orbit-star"><UiIcon name="spark" :size="18" /></span>
      </div>
      <div class="ocr-busy-title">正在识别截图</div>
      <div class="ocr-busy-text">{{ progress.text || '准备中…' }}</div>
      <div class="ocr-bar" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
        <i :style="{ width: percent + '%' }"></i>
      </div>
      <div class="ocr-busy-sub">
        {{ progress.total ? `${progress.done} / ${progress.total} · ${percent}%` : '正在载入参照图库与截图' }}
      </div>
      <p class="ocr-busy-note">全程在本机浏览器完成，截图不会上传；长截图需要数秒，请稍候。</p>
    </div>

    <template v-else>
      <!-- 上传 / 拖入 / 粘贴区 -->
      <div
        class="ocr-drop"
        :class="{ compact: items.length > 0, over: dragOver }"
        role="button"
        tabindex="0"
        :aria-label="items.length ? '继续添加截图' : '选择、拖入或粘贴截图'"
        @click="openFileDialog"
        @keydown.enter.prevent="openFileDialog"
        @keydown.space.prevent="openFileDialog"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <template v-if="!items.length">
          <div class="ocr-drop-icon"><UiIcon name="image" :size="26" /></div>
          <b>点击选择 / 拖入 / 直接粘贴（Ctrl+V）截图</b>
          <span>支持米游社「已解锁角色」列表长截图（浅色三列）、单张角色卡裁剪图；同时识别星魂与光锥叠影，可连续添加多张并自动去重</span>
          <small>识别全程在本机浏览器完成，截图不会上传；首次使用会载入头像参照库</small>
        </template>
        <span v-else class="ocr-drop-mini"><UiIcon name="plus" :size="13" />继续添加截图（点击 / 拖入 / 粘贴）</span>
      </div>

      <!-- 新手引导 -->
      <div v-if="!items.length" class="ocr-guide">
        <div><b>1</b><span>米游社 → 崩铁 → 点击已解锁角色 → 查看详情</span></div>
        <div><b>2</b><span>右上角分享 → 保存图片（或直接使用长截图）</span></div>
        <div>
          <b>3</b>
          <span>上传后核对清单：<i class="ocr-dot ok"></i>已确认 · <i class="ocr-dot check"></i>待确认 · <i class="ocr-dot unknown"></i>未识别；星魂与光锥叠影均可用右侧下拉修改</span>
        </div>
      </div>

      <div v-if="errorMsg" class="ocr-msg" role="alert">
        <UiIcon name="alert" :size="15" /><span>{{ errorMsg }}</span>
      </div>

      <!-- 识别结果 -->
      <template v-if="items.length">
        <div class="ocr-top">
          <div class="ocr-sum">
            <span>共 <b>{{ totalStat.total }}</b> 张</span>
            <i class="ocr-sep"></i>
            <span class="ok">已确认 {{ totalStat.ok }}</span>
            <span v-if="totalStat.check" class="check">待确认 {{ totalStat.check }}</span>
            <span v-if="totalStat.unknown" class="unknown">未识别 {{ totalStat.unknown }}</span>
            <i class="ocr-sep"></i>
            <span>已勾选 <b>{{ chosen.length }}</b></span>
            <i class="ocr-sep"></i>
            <span class="ocr-cone-sum">
              光锥 五星 <b>{{ coneStat.five }}</b> · 四星及以下 <b>{{ coneStat.other }}</b> · 未佩戴
              <b>{{ coneStat.none }}</b>
              <template v-if="coneStat.pending"> · <b class="check">待核对 {{ coneStat.pending }}</b></template>
            </span>
            <span v-if="note" class="ocr-note">{{ note }}</span>
          </div>
          <div class="ocr-top-actions">
            <button class="btn btn-quiet btn-sm" type="button" @click="selectAll(true)">全选</button>
            <button class="btn btn-quiet btn-sm" type="button" @click="selectAll(false)">全不选</button>
          </div>
        </div>

        <div class="ocr-list">
          <div
            v-for="(it, i) in items"
            :key="it.key"
            class="ocr-item"
            :class="[it.cid === null ? 'unknown' : it.manual ? 'manual' : it.status, { off: !it.include }]"
          >
            <label class="ocr-check" :title="it.include ? '取消导入此角色' : '导入此角色'">
              <input v-model="it.include" type="checkbox" :aria-label="`是否导入 ${it.name || '该角色'}`" />
              <span class="ocr-box"><UiIcon name="check" :size="11" /></span>
            </label>

            <button class="ocr-thumb" type="button" :aria-label="`${it.name || '未识别角色'} 的卡片缩略图`" @click="openPick(i)">
              <img v-if="it.thumb" :src="it.thumb" alt="" draggable="false" />
              <span v-else class="ocr-thumb-empty">{{ (it.name || '?').slice(0, 1) }}</span>
            </button>

            <div class="ocr-info">
              <div class="ocr-nm">
                <button
                  class="ocr-name"
                  :class="{ empty: it.cid === null }"
                  type="button"
                  title="点击改选角色"
                  @click="openPick(i)"
                >
                  {{ it.cid === null ? '选择角色…' : it.name }}
                </button>
                <span v-if="it.skin" class="ocr-skin">时装 · {{ it.skin }}</span>
                <span class="ocr-badge" :class="badgeOf(it).k">
                  <UiIcon v-if="badgeOf(it).k === 'ok'" name="check" :size="10" />{{ badgeOf(it).t }}
                </span>
              </div>
              <div class="ocr-sub">
                <template v-if="it.cid === null">无法匹配参照库，请点击角色名手动选择，或取消勾选</template>
                <template v-else>第 {{ it.row + 1 }} 行 第 {{ it.col + 1 }} 列 · 匹配度 {{ Math.round(Math.max(0, it.score) * 100) }}%</template>
                <span class="ocr-cone" :class="`is-${it.cone}`">
                  <template v-if="it.cid !== null"> · </template>光锥：{{ coneLabel(it) }}
                </span>
                <template v-if="it.eFail"> · 星魂数字未识别，已按 0 处理，请核对</template>
                <template v-if="it.sFail"> · 叠影数字未识别，已按 0 处理，请核对</template>
              </div>
            </div>

            <div class="ocr-nums">
              <label class="ocr-e" :title="`修改「${it.name || '该角色'}」的星魂（0–6）`">
                <span>星魂</span>
                <select :value="it.e" :aria-label="`${it.name || '该角色'} 的星魂`" @change="onEidSelect(it, $event)">
                  <option v-for="n in 7" :key="n" :value="n - 1">{{ n - 1 }}</option>
                </select>
              </label>
              <label class="ocr-e ocr-s" :title="`修改「${it.name || '该角色'}」的光锥叠影（0–5；0 = 未佩戴或四星及以下）`">
                <span>叠影</span>
                <select :value="it.s" :aria-label="`${it.name || '该角色'} 的光锥叠影`" @change="onSupSelect(it, $event)">
                  <option v-for="n in 6" :key="n" :value="n - 1">{{ n - 1 }}</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        <p class="ocr-mode-hint">
          <template v-if="mode === 'merge'">合并导入：按清单写入截图里角色的星魂与光锥叠影（未佩戴、四星及以下叠影为 0），其余角色、规则与队伍保持不变。</template>
          <template v-else>覆盖导入：先清空现有持有，仅保留截图里勾选的角色（星魂与光锥叠影按清单写入），不在截图里的已上阵角色会被撤下。</template>
        </p>
      </template>
    </template>

    <template #footer>
      <template v-if="!busy && items.length">
        <div class="ocr-foot">
          <span class="ocr-foot-label">导入方式</span>
          <div class="ocr-modes" role="group" aria-label="导入方式">
            <button
              type="button"
              class="ocr-mode"
              :class="{ on: mode === 'merge' }"
              title="按清单添加 / 更新截图里角色的星魂与光锥叠影，其余角色保持不变"
              @click="mode = 'merge'"
            >
              合并导入
            </button>
            <button
              type="button"
              class="ocr-mode"
              :class="{ on: mode === 'replace' }"
              title="先清空当前持有角色，再按截图清单重建星魂与光锥叠影"
              @click="mode = 'replace'"
            >
              覆盖导入
            </button>
          </div>
        </div>
        <button class="btn btn-quiet" type="button" @click="close">取消</button>
        <button class="btn btn-gold" type="button" :disabled="!chosen.length" @click="apply">
          <UiIcon name="check" :size="15" />确认导入（{{ chosen.length }}）
        </button>
      </template>
      <button v-else-if="busy" class="btn" type="button" @click="cancelProcessing(false)">取消识别</button>
      <button v-else class="btn" type="button" @click="close">关闭</button>
    </template>
  </BaseModal>

  <!-- 改选角色 -->
  <BaseModal
    :open="pickIndex !== null"
    :title="pickTitle"
    eyebrow="CHOOSE CHARACTER"
    :subtitle="pickSubtitle"
    width="740px"
    :z-index="130"
    @close="pickIndex = null"
  >
    <div class="ocr-search">
      <UiIcon name="search" :size="16" />
      <input ref="pickInput" v-model="pickQuery" type="text" placeholder="搜索角色名…" autocomplete="off" spellcheck="false" />
      <button v-if="pickQuery" class="ocr-search-clear" type="button" aria-label="清空搜索" @click="pickQuery = ''">
        <UiIcon name="close" :size="13" />
      </button>
      <span class="ocr-search-count">{{ pickList.length }} 名</span>
    </div>

    <div class="ocr-role-row" role="group" aria-label="按定位筛选">
      <span class="ocr-role-label">定位</span>
      <div class="ocr-role-chips">
        <button class="chip" :class="{ on: !pickRole }" type="button" @click="pickRole = ''">全部</button>
        <button
          v-for="role in ROLE_TAGS"
          :key="role"
          class="chip"
          :class="{ on: pickRole === role }"
          type="button"
          @click="togglePickRole(role)"
        >
          {{ role }}
        </button>
        <button v-if="hasPickFilter" class="chip ocr-chip-reset" type="button" @click="resetPickFilters">
          <UiIcon name="reset" :size="11" />清空筛选
        </button>
      </div>
    </div>

    <div v-if="pickList.length" class="ocr-pick-grid">
      <button
        v-for="c in pickList"
        :key="c.id"
        type="button"
        class="ocr-pick"
        :class="{ on: pickCurrent && pickCurrent.cid === c.id, owned: !!state.owned[c.id] }"
        :title="c.name"
        @click="chooseCharacter(c)"
      >
        <div class="ocr-pick-art">
          <img :src="c.img" :alt="c.name" loading="lazy" draggable="false" @error="hideImg" />
          <span v-if="pickCurrent && pickCurrent.cid === c.id" class="ocr-pick-check"><UiIcon name="check" :size="11" /></span>
          <span v-if="state.owned[c.id]" class="ocr-pick-owned">已拥有</span>
        </div>
        <div class="ocr-pick-name">{{ c.name }}</div>
        <div class="ocr-pick-meta">
          <span :style="{ color: PATH_COLORS[c.path] }">{{ c.path }}</span>
          <i></i>
          <span :style="{ color: ELEMENT_COLORS[c.element] }">{{ c.element }}</span>
        </div>
      </button>
    </div>
    <div v-else class="ocr-pick-empty">
      <UiIcon name="search" :size="24" />
      <p>没有符合条件的角色</p>
      <button v-if="hasPickFilter" class="btn btn-sm" type="button" @click="resetPickFilters">
        {{ pickRole ? '清空筛选' : '清空搜索' }}
      </button>
    </div>

    <template #footer>
      <button
        class="btn btn-quiet ocr-pick-clear-btn"
        type="button"
        :disabled="!pickCurrent || pickCurrent.cid === null"
        @click="clearPick"
      >
        设为未识别
      </button>
      <button class="btn" type="button" @click="pickIndex = null">取消</button>
    </template>
  </BaseModal>
</template>

<style scoped>
/* ---------- 上传区 ---------- */
.ocr-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 26px 18px 24px;
  border-radius: 16px;
  border: 1.5px dashed rgba(228, 196, 138, 0.34);
  background:
    radial-gradient(420px 160px at 50% 0%, rgba(228, 189, 122, 0.08), transparent 70%),
    rgba(8, 13, 27, 0.5);
  color: #8a95af;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
  outline: none;
}
.ocr-drop:hover,
.ocr-drop:focus-visible,
.ocr-drop.over {
  border-color: rgba(228, 189, 122, 0.85);
  background:
    radial-gradient(420px 160px at 50% 0%, rgba(228, 189, 122, 0.14), transparent 70%),
    rgba(228, 189, 122, 0.055);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.09);
}
.ocr-drop-icon {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--gold-bright);
  background: rgba(228, 189, 122, 0.1);
  border: 1px solid rgba(228, 189, 122, 0.38);
  margin-bottom: 3px;
}
.ocr-drop b {
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--gold-bright);
  line-height: 1.5;
}
.ocr-drop span {
  font-size: 12px;
  line-height: 1.7;
  color: #9aa4bd;
  max-width: 560px;
}
.ocr-drop small {
  font-size: 11px;
  color: #74809a;
  line-height: 1.6;
}
.ocr-drop.compact {
  padding: 9px 12px;
  margin-bottom: 10px;
}
.ocr-drop-mini {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px !important;
  color: var(--gold) !important;
  font-weight: 600;
  line-height: 1.5 !important;
}

.ocr-guide {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.ocr-guide > div {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 11.5px;
  line-height: 1.7;
  color: #8f9ab3;
}
.ocr-guide b {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  color: #211706;
  background: linear-gradient(135deg, #f3d9a4, #cfa15c);
}
.ocr-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin: 0 2px 1px 4px;
  vertical-align: middle;
}
.ocr-dot.ok {
  background: #7fd8b4;
}
.ocr-dot.check {
  background: #f5c969;
}
.ocr-dot.unknown {
  background: #ff8a98;
}

.ocr-msg {
  margin-top: 12px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 12px;
  line-height: 1.7;
  color: #ffd0d6;
  background: rgba(255, 125, 140, 0.08);
  border: 1px solid rgba(255, 125, 140, 0.3);
}
.ocr-msg :deep(.uicon) {
  flex: none;
  margin-top: 2px;
}

/* ---------- 识别中 ---------- */
.ocr-busy {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 26px 12px 22px;
  text-align: center;
}
.ocr-orbit {
  position: relative;
  width: 74px;
  height: 74px;
  border-radius: 50%;
  border: 1px solid rgba(228, 189, 122, 0.18);
  display: grid;
  place-items: center;
  margin-bottom: 14px;
}
.ocr-orbit::before {
  content: '';
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 1.5px solid transparent;
  border-top-color: var(--gold-bright);
  border-right-color: rgba(228, 189, 122, 0.45);
  animation: ocr-spin 1.15s linear infinite;
}
.ocr-orbit-star {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #211706;
  background: linear-gradient(135deg, #f8e3b4, #cfa15c);
  box-shadow: 0 0 22px -4px rgba(228, 189, 122, 0.65);
  animation: ocr-pulse 1.8s ease-in-out infinite;
}
@keyframes ocr-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes ocr-pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.06);
  }
}
.ocr-busy-title {
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--gold-bright);
  line-height: 1.4;
}
.ocr-busy-text {
  margin-top: 5px;
  font-size: 12.5px;
  color: #a7b1c9;
  line-height: 1.6;
  min-height: 20px;
}
.ocr-bar {
  margin-top: 14px;
  width: min(420px, 88%);
  height: 7px;
  border-radius: 5px;
  overflow: hidden;
  background: rgba(4, 8, 18, 0.8);
  border: 1px solid rgba(228, 189, 122, 0.16);
}
.ocr-bar i {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: linear-gradient(90deg, #c99a55, #f6dfae);
  transition: width 0.16s linear;
}
.ocr-busy-sub {
  margin-top: 7px;
  font-size: 11px;
  color: #7d89a3;
  font-variant-numeric: tabular-nums;
}
.ocr-busy-note {
  margin-top: 14px;
  font-size: 11px;
  color: #6f7b96;
  line-height: 1.7;
  max-width: 420px;
}

/* ---------- 结果列表 ---------- */
.ocr-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.ocr-sum {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 8px;
  font-size: 11.5px;
  color: #8994ad;
  line-height: 1.7;
}
.ocr-sum b {
  color: var(--gold);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.ocr-sum .ok {
  color: #8fe3c3;
}
.ocr-sum .check {
  color: #f5c969;
}
.ocr-sum .unknown {
  color: #ff9faa;
}
.ocr-sep {
  width: 1px;
  height: 11px;
  background: rgba(255, 255, 255, 0.12);
}
.ocr-note {
  color: #b9a37b;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(228, 189, 122, 0.08);
  border: 1px solid rgba(228, 189, 122, 0.2);
  font-size: 10.5px;
}
.ocr-top-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.ocr-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: min(54vh, 520px);
  overflow-y: auto;
  padding: 2px 5px 4px 1px;
  scrollbar-gutter: stable;
}
.ocr-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 9px 6px 8px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.026);
  border: 1px solid rgba(255, 255, 255, 0.065);
  transition: background 0.18s, border-color 0.18s, opacity 0.18s;
}
.ocr-item:hover {
  background: rgba(255, 255, 255, 0.045);
  border-color: rgba(228, 189, 122, 0.22);
}
.ocr-item.check {
  border-color: rgba(245, 201, 105, 0.34);
}
.ocr-item.unknown {
  border-color: rgba(255, 125, 140, 0.42);
  background: rgba(255, 125, 140, 0.045);
}
.ocr-item.manual {
  border-color: rgba(148, 197, 255, 0.4);
  background: rgba(148, 197, 255, 0.045);
}
.ocr-item.off {
  opacity: 0.46;
}

.ocr-check {
  position: relative;
  flex: none;
  width: 20px;
  height: 20px;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.ocr-check input {
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
  cursor: pointer;
}
.ocr-box {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 1px solid rgba(228, 196, 138, 0.38);
  background: rgba(5, 9, 20, 0.6);
  display: grid;
  place-items: center;
  color: #211706;
  transition: all 0.16s;
}
.ocr-check input:checked + .ocr-box {
  background: linear-gradient(135deg, #f6dfae, #d2a65f);
  border-color: transparent;
  box-shadow: 0 0 10px rgba(228, 189, 122, 0.35);
}
.ocr-check input:focus-visible + .ocr-box {
  outline: 2px solid rgba(233, 201, 146, 0.75);
  outline-offset: 2px;
}
.ocr-box :deep(.uicon) {
  opacity: 0;
  transition: opacity 0.14s;
}
.ocr-check input:checked + .ocr-box :deep(.uicon) {
  opacity: 1;
}

.ocr-thumb {
  flex: none;
  width: 44px;
  height: 70px;
  border-radius: 8px;
  overflow: hidden;
  background: radial-gradient(120% 100% at 50% 20%, #22325a, #0c152a);
  border: 1px solid rgba(255, 255, 255, 0.09);
  padding: 0;
  cursor: pointer;
  transition: border-color 0.18s, transform 0.18s;
}
.ocr-thumb:hover {
  border-color: rgba(228, 189, 122, 0.6);
  transform: translateY(-1px);
}
.ocr-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ocr-thumb-empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 800;
  color: rgba(228, 189, 122, 0.6);
}

.ocr-info {
  flex: 1;
  min-width: 0;
}
.ocr-nm {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  min-width: 0;
}
.ocr-name {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: var(--ink);
  line-height: 1.45;
  padding: 1px 5px 1px 4px;
  margin-left: -4px;
  border-radius: 6px;
  text-align: left;
  transition: background 0.16s, color 0.16s;
}
.ocr-name:hover {
  background: rgba(228, 189, 122, 0.1);
  color: var(--gold-bright);
}
.ocr-name::after {
  content: '✎';
  font-family: var(--font-sans);
  font-size: 9.5px;
  font-weight: 400;
  color: #8c96af;
  margin-left: 4px;
  vertical-align: 1px;
}
.ocr-name.empty {
  color: #ff9faa;
  font-weight: 700;
}
.ocr-name.empty::after {
  color: #d78791;
}
.ocr-skin {
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 5px;
  background: #332b52;
  color: #d5c6ff;
  border: 1px solid #59498a;
  line-height: 1.5;
  white-space: nowrap;
}
.ocr-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 5px;
  line-height: 1.5;
  white-space: nowrap;
}
.ocr-badge.ok {
  color: #8fe7c6;
  background: rgba(127, 216, 180, 0.13);
  border: 1px solid rgba(127, 216, 180, 0.32);
}
.ocr-badge.check {
  color: #f6d381;
  background: rgba(245, 201, 105, 0.13);
  border: 1px solid rgba(245, 201, 105, 0.36);
}
.ocr-badge.unknown {
  color: #ffabb5;
  background: rgba(255, 125, 140, 0.13);
  border: 1px solid rgba(255, 125, 140, 0.36);
}
.ocr-badge.manual {
  color: #b6d8ff;
  background: rgba(148, 197, 255, 0.13);
  border: 1px solid rgba(148, 197, 255, 0.36);
}
.ocr-sub {
  margin-top: 2px;
  font-size: 10.5px;
  line-height: 1.55;
  color: #7f8aa4;
}
.ocr-item.unknown .ocr-sub {
  color: #d69aa2;
}

.ocr-nums {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: 6px;
}
.ocr-e {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  color: #7e89a3;
  line-height: 1.4;
  cursor: pointer;
}
.ocr-e.ocr-s span {
  color: #b9a37b;
}
.ocr-cone.is-five {
  color: #f0cf8c;
}
.ocr-cone.is-four,
.ocr-cone.is-low {
  color: #b8c6df;
}
.ocr-cone.is-none {
  color: #8793ad;
}
.ocr-cone.is-unknown {
  color: #f4b3bd;
}
.ocr-cone-sum {
  color: #8994ad;
}
.ocr-e select {
  appearance: none;
  -webkit-appearance: none;
  width: 54px;
  height: 34px;
  padding: 0 20px 0 10px;
  border-radius: 9px;
  border: 1px solid rgba(228, 189, 122, 0.32);
  background:
    linear-gradient(45deg, transparent 50%, #c8a76a 50%) calc(100% - 13px) 14px / 5px 5px no-repeat,
    linear-gradient(135deg, #c8a76a 50%, transparent 50%) calc(100% - 8px) 14px / 5px 5px no-repeat,
    rgba(6, 10, 22, 0.72);
  color: var(--gold-bright);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
  outline: none;
  cursor: pointer;
  transition: border-color 0.18s, box-shadow 0.18s;
}
.ocr-e select:hover,
.ocr-e select:focus-visible {
  border-color: rgba(228, 189, 122, 0.75);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.1);
}
.ocr-e select option {
  background: #111a30;
  color: #f1eee6;
}

.ocr-mode-hint {
  margin-top: 9px;
  font-size: 11px;
  line-height: 1.7;
  color: #7f8aa4;
}

/* ---------- 页脚 ---------- */
.ocr-foot {
  margin-right: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ocr-foot-label {
  font-size: 11px;
  color: #818ba5;
  white-space: nowrap;
}
.ocr-modes {
  display: inline-flex;
  padding: 3px;
  gap: 3px;
  border-radius: 10px;
  background: rgba(5, 9, 20, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.ocr-mode {
  height: 26px;
  padding: 0 11px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 500;
  color: #939eb7;
  transition: all 0.16s;
  line-height: 1;
  white-space: nowrap;
}
.ocr-mode:hover {
  color: var(--ink);
}
.ocr-mode.on {
  color: #221908;
  font-weight: 700;
  background: linear-gradient(135deg, #f6dfae, #d2a65f);
  box-shadow: 0 4px 12px -8px rgba(228, 189, 122, 0.9);
}

/* ---------- 改选角色 ---------- */
.ocr-search {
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
.ocr-search:focus-within {
  border-color: rgba(228, 189, 122, 0.52);
  box-shadow: 0 0 0 3px rgba(228, 189, 122, 0.09);
}
.ocr-search > :deep(.uicon) {
  color: var(--gold-dim);
  flex: none;
}
.ocr-search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  background: none;
  border: none;
  outline: none;
  font-size: 13.5px;
  color: var(--ink);
}
.ocr-search input::placeholder {
  color: #5f6a86;
}
.ocr-search-clear {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
}
.ocr-search-clear:hover {
  color: var(--gold-bright);
}
.ocr-search-count {
  flex: none;
  font-size: 11px;
  color: #7d88a2;
  padding-left: 8px;
  border-left: 1px solid rgba(255, 255, 255, 0.08);
  white-space: nowrap;
}
.ocr-role-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  margin-top: 9px;
  padding: 8px 11px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.ocr-role-label {
  flex: none;
  width: 30px;
  padding-top: 5px;
  font-size: 11px;
  color: #8a93aa;
  letter-spacing: 0.04em;
}
.ocr-role-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}
.ocr-chip-reset {
  color: #f3d9a4;
  border-color: rgba(228, 189, 122, 0.35);
  background: rgba(228, 189, 122, 0.08);
  gap: 3px;
}
.ocr-pick-grid {
  margin-top: 13px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 8px;
  max-height: min(50vh, 460px);
  overflow-y: auto;
  padding: 3px 6px 4px 2px;
  scrollbar-gutter: stable;
}
.ocr-pick {
  position: relative;
  border-radius: 11px;
  overflow: hidden;
  background: linear-gradient(180deg, #121b33, #0b1224);
  border: 1px solid rgba(255, 255, 255, 0.07);
  padding: 0;
  text-align: left;
  transition: border-color 0.18s, transform 0.18s, box-shadow 0.18s;
}
.ocr-pick:hover {
  transform: translateY(-2px);
  border-color: rgba(228, 189, 122, 0.55);
  box-shadow: 0 12px 24px -16px rgba(0, 0, 0, 0.95);
}
.ocr-pick.on {
  border-color: rgba(228, 189, 122, 0.85);
  box-shadow: 0 0 0 2px rgba(228, 189, 122, 0.22);
}
.ocr-pick-art {
  position: relative;
  aspect-ratio: 1 / 1;
  background: #101a33;
  overflow: hidden;
}
.ocr-pick-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ocr-pick-check {
  position: absolute;
  top: 5px;
  left: 5px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #211706;
  background: linear-gradient(135deg, #f6dfae, #d2a65f);
  z-index: 2;
}
.ocr-pick-owned {
  position: absolute;
  top: 5px;
  right: 5px;
  padding: 1px 5px;
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #f5d99d;
  background: rgba(7, 11, 23, 0.92);
  border: 1px solid rgba(228, 189, 122, 0.36);
}
.ocr-pick-name {
  margin-top: 5px;
  padding: 0 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
  text-align: center;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ocr-pick-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 2px 4px 7px;
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}
.ocr-pick-meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #5f6a85;
}
.ocr-pick-empty {
  margin-top: 13px;
  padding: 40px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
  border: 1px dashed rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  color: var(--muted);
  font-size: 12.5px;
}
.ocr-pick-clear-btn {
  margin-right: auto;
}

@media (max-width: 640px) {
  .ocr-drop {
    padding: 18px 12px 16px;
  }
  .ocr-drop b {
    font-size: 14px;
  }
  .ocr-list {
    max-height: 46vh;
  }
  .ocr-item {
    gap: 7px;
    padding: 6px 7px;
  }
  .ocr-thumb {
    width: 38px;
    height: 60px;
  }
  .ocr-name {
    font-size: 13px;
  }
  .ocr-nums {
    gap: 4px;
  }
  .ocr-e select {
    width: 45px;
    padding: 0 15px 0 6px;
    background-position:
      calc(100% - 10px) 14px,
      calc(100% - 5px) 14px;
  }
  .ocr-foot {
    flex: 1 1 100%;
  }
  .ocr-mode-hint {
    font-size: 10.5px;
  }
  .ocr-pick-grid {
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 7px;
    max-height: 48vh;
  }
  .ocr-search-count {
    display: none;
  }
  .ocr-role-row {
    align-items: center;
    padding: 8px;
  }
  .ocr-role-label {
    width: 26px;
    padding-top: 0;
    font-size: 10.5px;
  }
  .ocr-role-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }
  .ocr-role-chips::-webkit-scrollbar {
    display: none;
  }
  .ocr-role-chips .chip {
    flex: none;
  }
  .ocr-guide {
    padding: 10px 11px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ocr-orbit::before,
  .ocr-orbit-star {
    animation: none;
  }
}
</style>
