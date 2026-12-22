/**
 * 米游社「角色列表」截图识别（纯浏览器本地，无外部依赖）
 *
 * 流程：
 *   1. 卡片网格检测：按浅色截图上的“彩色 / 深色墨迹”投影找出 3 列（或单卡）卡片区域
 *   2. 角色识别：两级头像模板匹配
 *        · 粗筛：24×38 灰度特征（LCN）在 99 个头像 + 8 个时装头像模板上滑窗，取前 8 个候选角色
 *        · 精排：40×64 灰度特征只对候选角色（含其时装模板）再滑窗，得到最终角色与置信度
 *   3. 星魂识别：裁出卡片右上角「✳ 数字」区域，按连通域取最右侧数字字形，
 *      与运行时用站内字体渲染出的 0–6 数字模板比对
 *   4. 光锥识别：卡片右侧信息栏先判断是否佩戴光锥（未佩戴为沙漏占位，无彩色与深色墨迹），
 *      再数底部金色星级（3 / 4 / 5 星）；5 星时读取左侧圆形徽章里的罗马数字 I–V 作为叠影 1–5，
 *      4 星及以下（含未佩戴）按规则叠影记 0
 *   5. 置信度分级：高置信「已确认」；偏低「待确认」；无法匹配「未识别」
 *
 * 识别只读取用户选择的本地图片，不上传任何数据。
 */
import { CHARACTERS, byId } from '../data/characters'

export type OcrStatus = 'ok' | 'check' | 'unknown'

export type ConeKind = 'none' | 'five' | 'four' | 'low' | 'unknown'

export interface OcrCardResult {
  row: number
  col: number
  /** 卡片立绘缩略图（dataURL） */
  thumb: string
  cid: number | null
  name: string
  skin: string
  status: OcrStatus
  score: number
  margin: number
  e: number
  eScore: number
  eMargin: number
  eFail: boolean
  /** 光锥叠影：0 = 未佩戴 / 四星及以下；1–5 = 五星光锥叠影阶数 */
  s: number
  /** 光锥识别结果：none 未佩戴 / five 五星 / four 四星 / low 三星 / unknown 无法判断 */
  cone: ConeKind
  /** 光锥星级行识别到的星数（3–5；未识别为 0） */
  coneStars: number
  /** 五星光锥徽章上的罗马数字（I–V；未识别或非五星为空） */
  coneRoman: string
  /** 光锥或叠影数字未识别，已按 0 处理，需要人工核对 */
  sFail: boolean
  /** 精排前 5 候选（诊断 / 自动改选时用） */
  top: { cid: number; name: string; score: number }[]
}

export interface OcrProgress {
  done: number
  total: number
  text: string
}

export interface RecognizeOptions {
  onProgress?: (p: OcrProgress) => void
  shouldCancel?: () => boolean
}

export class OcrCancelledError extends Error {
  constructor() {
    super('已取消识别')
    this.name = 'OcrCancelledError'
  }
}

/* ---------- 阈值 ---------- */
const MIN_SCORE = 0.3
const MIN_MARGIN = 0.035
/** 常规「已确认」阈值：匹配度够高且与第二名拉开距离 */
const OK_SCORE = 0.45
const OK_MARGIN = 0.14
/**
 * 时装卡判定：时装模板是游戏内 3D 渲染，截图里是扁平立绘，绝对分数比常规头像低（多在 0.40–0.50），
 * 容易卡在常规「已确认」门槛（0.45）之下被判成「待确认」。
 * 但时装模板和其它角色的相似度远低于常规头像，命中时头部优势明显，所以满足以下条件视为确定命中：
 *   · 命中最新时装模板（a）或次新视角（b）
 *   · 匹配度 ≥ SKIN_OK_SCORE
 *   · 与第二名的距离 ≥ SKIN_OK_MARGIN，且第二名分数 ≤ SKIN_RIVAL_MAX
 */
const SKIN_OK_SCORE = 0.4
const SKIN_OK_MARGIN = 0.06
const SKIN_RIVAL_MAX = 0.41
const EVAL_SCORE = 0.55
const EVAL_MARGIN = 0.04

/* ---------- 光锥布局（以 355×296 的角色卡为基准，运行时按 cell 缩放） ---------- */
const CARD_H = 296
/** 卡片内信息栏的分界：立绘右侧 x=185 之后是白色信息栏 */
const PANEL_X = 185
const ROMAN_VALUE: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5 }

/* ---------- 特征配置（与调参基准保持一致） ---------- */
interface MatchConfig {
  W: number
  H: number
  scales: number[]
  r: number
}

const COARSE: MatchConfig = { W: 24, H: 38, scales: [13, 15, 17, 19], r: 2 }
const FINE: MatchConfig = { W: 40, H: 64, scales: [26, 30, 34, 38], r: 2 }
/** 兜底特征：更小的特征图，立绘占整卡比重更大；只用默认头像（时装沿用 FINE 结果） */
const ALT: MatchConfig = { W: 32, H: 50, scales: [21, 24, 27, 30], r: 2 }
const DIGIT_W = 24
const DIGIT_H = 32
/** 粗筛取前 N 名进入精排（偏小的四星角色容易被挤出前 8，放宽到 12） */
const SHORTLIST_N = 12

interface Template {
  id: number
  S: number
  off: Int32Array
  tc: Float32Array
  invL: number
  invVar: number
  kind: 'avatar' | 'skin'
  skin: string
  /** 时装模板的视角（a / b / c），普通头像为空 */
  view: string
}

interface DigitTemplate {
  d: number
  arr: Float32Array
}

interface OcrEngine {
  sig: string
  coarse: Record<number, Template[]>
  fine: Record<number, Template[]>
  /** 可疑卡兜底用的更小尺寸特征（能相对放大立绘占比，缓解整卡特征相似） */
  alt: Record<number, Template[]>
  digits: DigitTemplate[]
}

interface SkinManifestItem {
  c: number
  name: string
  skin: string
  img: string
}

/** 从模板文件名取视角字母（skin-03-a.png → a）；取不到视为 a（最新时装） */
function viewOfSkinImg(img: string): string {
  return /-([abc])\.png$/i.exec(img)?.[1]?.toLowerCase() ?? 'a'
}

/* ---------- 基础图像工具 ---------- */
function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D')
  return ctx
}

function loadImageEl(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image()
    im.decoding = 'async'
    try {
      const abs = new URL(src, location.href)
      if (abs.origin !== location.origin) im.crossOrigin = 'anonymous'
    } catch {
      /* ignore */
    }
    im.onload = () => resolve(im)
    im.onerror = () => resolve(null)
    im.src = src
  })
}

function lcn(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const out = new Float32Array(w * h)
  const stride = w + 1
  const I = new Float64Array(stride * (h + 1))
  const I2 = new Float64Array(stride * (h + 1))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x]
      const p = (y + 1) * stride + x + 1
      I[p] = v + I[y * stride + x + 1] + I[(y + 1) * stride + x] - I[y * stride + x]
      I2[p] = v * v + I2[y * stride + x + 1] + I2[(y + 1) * stride + x] - I2[y * stride + x]
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r)
      const y0 = Math.max(0, y - r)
      const x1 = Math.min(w - 1, x + r)
      const y1 = Math.min(h - 1, y + r)
      const n = (x1 - x0 + 1) * (y1 - y0 + 1)
      const s =
        I[(y1 + 1) * stride + x1 + 1] - I[y0 * stride + x1 + 1] - I[(y1 + 1) * stride + x0] + I[y0 * stride + x0]
      const s2 =
        I2[(y1 + 1) * stride + x1 + 1] - I2[y0 * stride + x1 + 1] - I2[(y1 + 1) * stride + x0] + I2[y0 * stride + x0]
      const m = s / n
      const v = Math.max(0, s2 / n - m * m)
      out[y * w + x] = (a[y * w + x] - m) / Math.sqrt(v + 0.003)
    }
  }
  return out
}

function grayFromRgba(data: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]) / 255
  }
  return out
}

/* ---------- 模板匹配 ---------- */
function mkTemplate(
  id: number,
  kind: 'avatar' | 'skin',
  skin: string,
  view: string,
  S: number,
  W: number,
  positions: number[],
  vals: number[],
): Template | null {
  const L = vals.length
  if (L < 16) return null
  let mean = 0
  for (let i = 0; i < L; i++) mean += vals[i]
  mean /= L
  const tc = new Float32Array(L)
  let vt = 0
  for (let i = 0; i < L; i++) {
    tc[i] = vals[i] - mean
    vt += tc[i] * tc[i]
  }
  vt /= L
  if (vt < 1e-5) return null
  const off = new Int32Array(L)
  for (let k = 0; k < L; k++) {
    const p = positions[k]
    off[k] = ((p / S) | 0) * W + (p % S)
  }
  return { id, S, off, tc, invL: 1 / L, invVar: 1 / Math.sqrt(vt), kind, skin, view }
}

interface RankedMatch {
  id: number
  score: number
  kind: 'avatar' | 'skin'
  skin: string
  view: string
}

function matchTemplate(feat: Float32Array, W: number, H: number, t: Template): number {
  const S = t.S
  const off = t.off
  const tc = t.tc
  const L = t.off.length
  const invL = t.invL
  const invVar = t.invVar
  let best = -2
  for (let y = 0; y + S <= H; y++) {
    const row = y * W
    for (let x = 0; x + S <= W; x++) {
      let s1 = 0
      let s2 = 0
      let sct = 0
      const base = row + x
      for (let k = 0; k < L; k++) {
        const v = feat[base + off[k]]
        s1 += v
        s2 += v * v
        sct += v * tc[k]
      }
      const m = s1 * invL
      const vc = s2 * invL - m * m
      if (vc < 0.0008) continue
      const sc = (sct * invL * invVar) / Math.sqrt(vc)
      if (sc > best) best = sc
    }
  }
  return best
}

function matchSet(
  feat: Float32Array,
  cfg: MatchConfig,
  set: Record<number, Template[]>,
  onlyIds?: Set<number>,
  allowKinds?: Set<'avatar' | 'skin'>,
): RankedMatch[] {
  const best = new Map<number, RankedMatch>()
  for (const S of cfg.scales) {
    const list = set[S]
    if (!list) continue
    for (const t of list) {
      if (onlyIds && !onlyIds.has(t.id)) continue
      if (allowKinds && !allowKinds.has(t.kind)) continue
      const sc = matchTemplate(feat, cfg.W, cfg.H, t)
      const cur = best.get(t.id)
      if (!cur || sc > cur.score) best.set(t.id, { id: t.id, score: sc, kind: t.kind, skin: t.skin, view: t.view })
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score)
}

/* ---------- 参照模板构建 ---------- */
const DIGIT_FONTS: [string, number][] = [
  ['Noto Sans SC', 400],
  ['Noto Sans SC', 500],
  ['Noto Sans SC', 700],
  ['PingFang SC', 400],
  ['Microsoft YaHei', 400],
  ['Microsoft YaHei', 700],
  ['Arial', 400],
  ['Arial', 700],
  ['Segoe UI', 400],
  ['Segoe UI', 600],
  ['sans-serif', 400],
  ['sans-serif', 700],
]

function buildDigitTemplates(): DigitTemplate[] {
  const c = makeCanvas(140, 160)
  const ctx = ctx2d(c)
  const out: DigitTemplate[] = []
  for (const [font, weight] of DIGIT_FONTS) {
    for (let d = 0; d <= 6; d++) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.fillStyle = '#000'
      ctx.textBaseline = 'alphabetic'
      ctx.font = `${weight} 110px "${font}", sans-serif`
      ctx.fillText(String(d), 20, 128)
      const img = ctx.getImageData(0, 0, c.width, c.height).data
      const W = c.width
      const H = c.height
      const ink = new Float32Array(W * H)
      let minx = W
      let maxx = 0
      let miny = H
      let maxy = 0
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4
          const g = (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]) / 255
          const v = 1 - g
          ink[y * W + x] = v
          if (v > 0.25) {
            if (x < minx) minx = x
            if (x > maxx) maxx = x
            if (y < miny) miny = y
            if (y > maxy) maxy = y
          }
        }
      }
      const bw = maxx - minx + 1
      const bh = maxy - miny + 1
      if (bw < 2 || bh < 4) continue
      const arr = new Float32Array(DIGIT_W * DIGIT_H)
      for (let ty = 0; ty < DIGIT_H; ty++) {
        for (let tx = 0; tx < DIGIT_W; tx++) {
          const sx0 = minx + (tx * bw) / DIGIT_W
          const sx1 = minx + ((tx + 1) * bw) / DIGIT_W
          const sy0 = miny + (ty * bh) / DIGIT_H
          const sy1 = miny + ((ty + 1) * bh) / DIGIT_H
          let s = 0
          let ws = 0
          for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
            for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
              const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0)
              const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
              const w = Math.max(0, wx) * Math.max(0, wy)
              if (w <= 0) continue
              s += w * ink[sy * W + sx]
              ws += w
            }
          }
          arr[ty * DIGIT_W + tx] = ws ? s / ws : 0
        }
      }
      let m = 0
      for (const v of arr) m += v
      m /= arr.length
      let n = 0
      for (let i = 0; i < arr.length; i++) {
        arr[i] -= m
        n += arr[i] * arr[i]
      }
      n = Math.sqrt(n) || 1
      for (let i = 0; i < arr.length; i++) arr[i] /= n
      out.push({ d, arr })
    }
  }
  return out
}

type TemplateSource = { id: number; kind: 'avatar' | 'skin'; skin: string; view: string; img: HTMLImageElement }

/** 兜底特征只收默认头像（时装模板已在精排里参与，且扁平化程度更高不适合再缩） */
function buildAltSources(sources: TemplateSource[]): TemplateSource[] {
  return sources.filter((s) => s.kind === 'avatar')
}

function buildTemplatesForCfg(cfg: MatchConfig, sources: TemplateSource[]): Record<number, Template[]> {
  const result: Record<number, Template[]> = {}
  const c = makeCanvas(1, 1)
  const ctx = ctx2d(c)
  for (const S of cfg.scales) {
    c.width = S
    c.height = S
    const list: Template[] = []
    for (const src of sources) {
      try {
        ctx.clearRect(0, 0, S, S)
        ctx.drawImage(src.img, 0, 0, S, S)
        const data = ctx.getImageData(0, 0, S, S).data
        const pos: number[] = []
        const vals: number[] = []
        for (let i = 0; i < S * S; i++) {
          const r = data[i * 4]
          const g = data[i * 4 + 1]
          const b = data[i * 4 + 2]
          const a = data[i * 4 + 3] / 255
          const gray = (0.299 * r + 0.587 * g + 0.114 * b) / 255
          if (src.kind === 'avatar') {
            if (a < 0.4) continue
          } else if (gray >= 0.9) {
            continue
          }
          pos.push(i)
          vals.push(gray)
        }
        const t = mkTemplate(src.id, src.kind, src.skin, src.view, S, cfg.W, pos, vals)
        if (t) list.push(t)
      } catch {
        /* 跨域污染或坏图：跳过该模板，不影响其余角色识别 */
      }
    }
    result[S] = list
  }
  return result
}

let engineCache: OcrEngine | null = null
let engineBuilding: Promise<OcrEngine> | null = null
let engineBuildingSig = ''

function rosterSignature(): string {
  return CHARACTERS.map((c) => `${c.id}:${c.img}`).join('|')
}

async function buildEngine(sig: string): Promise<OcrEngine> {
  try {
    await document.fonts?.ready
  } catch {
    /* ignore */
  }
  for (const [font, weight] of DIGIT_FONTS) {
    try {
      await document.fonts?.load(`${weight} 110px "${font}"`, '0123456')
    } catch {
      /* 系统没有该字体时忽略 */
    }
  }

  const sources: TemplateSource[] = []
  await Promise.all(
    CHARACTERS.map(async (ch) => {
      const img = await loadImageEl(ch.img)
      if (img) sources.push({ id: ch.id, kind: 'avatar', skin: '', view: '', img })
    }),
  )
  try {
    const res = await fetch('/recog/skins.json', { cache: 'force-cache' })
    if (res.ok) {
      const list = (await res.json()) as SkinManifestItem[]
      await Promise.all(
        list.map(async (s) => {
          if (!byId(s.c)) return
          const img = await loadImageEl(s.img)
          if (img) sources.push({ id: s.c, kind: 'skin', skin: s.skin, view: viewOfSkinImg(s.img), img })
        }),
      )
    }
  } catch {
    /* 没有时装清单时只识别默认头像 */
  }

  const altSources: TemplateSource[] = buildAltSources(sources)
  return {
    sig,
    coarse: buildTemplatesForCfg(COARSE, sources),
    fine: buildTemplatesForCfg(FINE, sources),
    alt: buildTemplatesForCfg(ALT, altSources),
    digits: buildDigitTemplates(),
  }
}

export async function getOcrEngine(): Promise<OcrEngine> {
  const sig = rosterSignature()
  if (engineCache && engineCache.sig === sig) return engineCache
  if (engineBuilding && engineBuildingSig === sig) return engineBuilding
  engineBuildingSig = sig
  engineBuilding = buildEngine(sig)
    .then((eng) => {
      engineCache = eng
      return eng
    })
    .catch((err) => {
      engineBuilding = null
      throw err
    })
  return engineBuilding
}

/* ---------- 网格检测 ---------- */
export interface GridCell {
  row: number
  col: number
  /** 立绘区域（卡片左侧立绘裁切框） */
  x: number
  y: number
  w: number
  h: number
}

export interface GridResult {
  rows: { y: number; h: number }[]
  cols: { x: number; w: number }[]
  cells: GridCell[]
}

/**
 * 检测浅色角色列表截图的卡片网格。
 * 思路：按饱和度 / 亮度得到“墨迹”像素 → 行投影得到卡片行（过滤页眉页脚等矮带）→
 * 行内列投影得到立绘列 → 逐格检查墨迹占比确定该位置是否真的有卡（最后一行可不满列）。
 */

export function detectCardGrid(rgba: Uint8ClampedArray | Uint8Array, W: number, H: number): GridResult {
  // 单张完整角色卡裁剪图（含右侧等级 / 星魂栏）：宽高比约 355:296，直接按单卡处理，
  // 避免把右侧信息栏误判成第二张卡
  const ratio = W / H
  // 单张完整角色卡：宽高比约 355:296(1.20)；紧贴立绘的卡片裁切约 232:371(0.63)～0.75 也按单卡处理
  if (W >= 160 && H >= 140 && ratio >= 0.58 && ratio <= 1.33) {
    const w = Math.max(1, Math.min(W, Math.round((H * 185) / 296)))
    return {
      rows: [{ y: 0, h: H }],
      cols: [{ x: 0, w }],
      cells: [{ row: 0, col: 0, x: 0, y: 0, w, h: H }],
    }
  }

  const ink = new Uint8Array(W * H)
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    const r = rgba[j]
    const g = rgba[j + 1]
    const b = rgba[j + 2]
    const mx = Math.max(r, g, b)
    const mn = Math.min(r, g, b)
    const sat = mx === 0 ? 0 : (mx - mn) / mx
    const lum = (r + g + b) / 765
    if (sat > 0.2 || lum < 0.6) ink[i] = 1
  }

  // 行投影
  const rp = new Uint32Array(H)
  for (let y = 0; y < H; y++) {
    let c = 0
    const base = y * W
    for (let x = 0; x < W; x++) c += ink[base + x]
    rp[y] = c
  }
  const rowThr = Math.max(8, Math.round(W * 0.055))
  const rawRows: { y: number; h: number }[] = []
  let start = -1
  for (let y = 0; y <= H; y++) {
    const on = y < H && rp[y] >= rowThr
    if (on) {
      if (start < 0) start = y
    } else if (start >= 0) {
      rawRows.push({ y: start, h: y - start })
      start = -1
    }
  }
  let minRowH = Math.max(36, Math.round(W * 0.14))
  let rows = rawRows.filter((r) => r.h >= minRowH)
  if (!rows.length) {
    // 退化情况：可能是紧凑裁切的单卡图或排版不同，放宽一次
    minRowH = Math.max(30, Math.round(W * 0.09))
    rows = rawRows.filter((r) => r.h >= minRowH)
  }
  if (!rows.length) {
    // 整张图当作单卡区域再尝试一次列投影
    rows = [{ y: 0, h: H }]
  }
  const rowsTotal = rows.reduce((s, r) => s + r.h, 0)

  // 列投影（只在候选行内）
  const cp = new Uint32Array(W)
  for (const row of rows) {
    for (let y = row.y; y < row.y + row.h; y++) {
      const base = y * W
      for (let x = 0; x < W; x++) cp[x] += ink[base + x]
    }
  }
  const colThr = Math.max(6, Math.round(rowsTotal * 0.22))
  let cols: { x: number; w: number }[] = []
  start = -1
  for (let x = 0; x <= W; x++) {
    const on = x < W && cp[x] >= colThr
    if (on) {
      if (start < 0) start = x
    } else if (start >= 0) {
      cols.push({ x: start, w: x - start })
      start = -1
    }
  }
  cols = cols.filter((c) => c.w >= Math.max(16, Math.round(W * 0.05)))
  if (!cols.length) {
    throw new Error('未识别到角色卡片，请使用米游社「角色列表」浅色截图（三列卡片）或单张角色卡裁剪图')
  }

  // 逐格检查是否真的有卡
  const cells: GridCell[] = []
  rows.forEach((row, ri) => {
    const checkH = Math.max(1, Math.round(row.h * 0.85))
    cols.forEach((col, ci) => {
      let cnt = 0
      for (let y = row.y; y < Math.min(H, row.y + checkH); y++) {
        const base = y * W
        for (let x = col.x; x < Math.min(W, col.x + col.w); x++) cnt += ink[base + x]
      }
      const frac = cnt / (col.w * checkH)
      if (frac < 0.22) return
      const x = Math.max(0, col.x - 1)
      const w = Math.min(W - x, col.w + 2)
      cells.push({ row: ri, col: ci, x, y: row.y, w, h: Math.min(H - row.y, row.h) })
    })
  })
  if (!cells.length) {
    throw new Error('未识别到角色卡片，请确认截图包含完整的米游社角色列表')
  }
  cells.sort((a, b) => a.row - b.row || a.col - b.col)
  return { rows, cols, cells }
}

/* ---------- 星魂数字识别 ---------- */
interface EidolonRead {
  e: number
  score: number
  margin: number
  fail: boolean
}

function readEidolon(
  gray: Float32Array,
  W: number,
  H: number,
  cell: GridCell,
  digits: DigitTemplate[],
): EidolonRead {
  const fail0: EidolonRead = { e: 0, score: 0, margin: 0, fail: true }
  const cardH = cell.h
  const cardW = cardH * (355 / 296)
  const x0 = Math.max(0, Math.round(cell.x + cardW * 0.87))
  const x1 = Math.min(W, Math.round(cell.x + cardW * 0.998))
  const y0 = Math.max(0, Math.round(cell.y + cardH * 0.128))
  const y1 = Math.min(H, Math.round(cell.y + cardH * 0.3))
  const w = x1 - x0
  const h = y1 - y0
  if (w < 10 || h < 10) return fail0

  // 二值化 + 8 邻域连通域
  const bin = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (gray[(y0 + y) * W + (x0 + x)] < 0.66) bin[y * w + x] = 1
    }
  }
  const lab = new Int32Array(w * h).fill(-1)
  interface Comp {
    minx: number
    maxx: number
    miny: number
    maxy: number
    cnt: number
  }
  const comps: Comp[] = []
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (!bin[i] || lab[i] >= 0) continue
    const id = comps.length
    lab[i] = id
    stack.push(i)
    let minx = w
    let maxx = 0
    let miny = h
    let maxy = 0
    let cnt = 0
    while (stack.length) {
      const p = stack.pop()!
      const px = p % w
      const py = (p - px) / w
      cnt++
      if (px < minx) minx = px
      if (px > maxx) maxx = px
      if (py < miny) miny = py
      if (py > maxy) maxy = py
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const nx = px + dx
          const ny = py + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const ni = ny * w + nx
          if (bin[ni] && lab[ni] < 0) {
            lab[ni] = id
            stack.push(ni)
          }
        }
      }
    }
    comps.push({ minx, maxx, miny, maxy, cnt })
  }
  const scale = cardH / 296
  const minGlyphH = Math.max(6, Math.round(11 * scale))
  const minCnt = Math.max(6, Math.round(20 * scale * scale))
  const maxW = Math.max(8, Math.round(cardW * 0.075))
  const glyphs = comps
    .filter((o) => o.maxy - o.miny + 1 >= minGlyphH && o.cnt >= minCnt && o.maxx - o.minx + 1 <= maxW)
    .sort((a, b) => a.minx - b.minx)
  if (!glyphs.length) return fail0
  const g = glyphs[glyphs.length - 1]
  const gx0 = x0 + g.minx
  const gx1 = x0 + g.maxx
  const gy0 = y0 + g.miny
  const gy1 = y0 + g.maxy
  const bw = gx1 - gx0 + 1
  const bh = gy1 - gy0 + 1

  // 重采样到 24×32，反色（亮 = 墨水）
  const arr = new Float32Array(DIGIT_W * DIGIT_H)
  for (let ty = 0; ty < DIGIT_H; ty++) {
    for (let tx = 0; tx < DIGIT_W; tx++) {
      const sx0 = gx0 + (tx * bw) / DIGIT_W
      const sx1 = gx0 + ((tx + 1) * bw) / DIGIT_W
      const sy0 = gy0 + (ty * bh) / DIGIT_H
      const sy1 = gy0 + ((ty + 1) * bh) / DIGIT_H
      let s = 0
      let ws = 0
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0)
          const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
          const ww = Math.max(0, wx) * Math.max(0, wy)
          if (ww <= 0) continue
          s += ww * (1 - gray[sy * W + sx])
          ws += ww
        }
      }
      arr[ty * DIGIT_W + tx] = ws ? s / ws : 0
    }
  }
  let m = 0
  for (const v of arr) m += v
  m /= arr.length
  let n = 0
  for (let i = 0; i < arr.length; i++) {
    arr[i] -= m
    n += arr[i] * arr[i]
  }
  n = Math.sqrt(n) || 1
  for (let i = 0; i < arr.length; i++) arr[i] /= n

  const byDigit = new Float64Array(7).fill(-2)
  for (const t of digits) {
    let s = 0
    const a = t.arr
    for (let i = 0; i < arr.length; i++) s += arr[i] * a[i]
    if (s > byDigit[t.d]) byDigit[t.d] = s
  }
  const ranked = Array.from(byDigit, (score, d) => ({ d, score })).sort((a, b) => b.score - a.score)
  let score = ranked[0].score
  let margin = score - ranked[1].score
  let bestDigit = ranked[0].d
  let fail = !(score >= EVAL_SCORE && margin >= EVAL_MARGIN)
  // 模板余弦分不够确定时（如 5 vs 3、6 vs 0 的模板分几乎打平，或截图字号偏小时 6 只有 0.62），
  // 用二值墨迹结构补判：glyph 的墨迹位置（归一化后 >0）与模板的墨迹位置（同样 >0）
  // 做“较小集合上的重合率”（重合像素 / 两者墨迹像素数的较小值），取重合率最高的数字。
  // 两种口径（连续余弦 + 二值重合）互相印证后再定：重合率第一名与第二名要拉开差距。
  if (fail && score >= 0.5) {
    const inkOf = (v: Float32Array) => {
      const out = new Uint8Array(768)
      for (let i = 0; i < 768; i++) if (v[i] > 0.02) out[i] = 1
      return out
    }
    const gi = inkOf(arr)
    let gSum = 0
    for (let i = 0; i < 768; i++) gSum += gi[i]
    const ov: number[] = new Array(7).fill(-1)
    for (const t of digits) {
      const ti = inkOf(t.arr)
      let inter = 0
      let tSum = 0
      for (let i = 0; i < 768; i++) {
        tSum += ti[i]
        if (ti[i] && gi[i]) inter++
      }
      const denom = Math.min(gSum, tSum) || 1
      const r = inter / denom
      if (r > ov[t.d]) ov[t.d] = r
    }
    const ranked2 = Array.from(ov, (r, d) => ({ d, r })).sort((a, b) => b.r - a.r)
    if (ranked2[0].r - ranked2[1].r >= 0.06) {
      bestDigit = ranked2[0].d
      score = ranked2[0].r
      margin = ranked2[0].r - ranked2[1].r
      fail = false
    }
  }
  if (fail) return fail0
  return { e: bestDigit, score, margin, fail: false }
}

/* ---------- 光锥与叠影识别 ---------- */
interface LightConeRead {
  s: number
  cone: ConeKind
  stars: number
  roman: string
  fail: boolean
}

interface BoxComp {
  area: number
  minx: number
  maxx: number
  miny: number
  maxy: number
}

/** 8 邻域连通域（输入为二值掩码；坐标相对区域左上角） */
function connectedBoxes(mask: Uint8Array, w: number, h: number): BoxComp[] {
  const lab = new Int32Array(w * h).fill(-1)
  const comps: BoxComp[] = []
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i] >= 0) continue
    const id = comps.length
    lab[i] = id
    stack.push(i)
    let minx = w
    let maxx = 0
    let miny = h
    let maxy = 0
    let area = 0
    while (stack.length) {
      const p = stack.pop()!
      const px = p % w
      const py = (p - px) / w
      area++
      if (px < minx) minx = px
      if (px > maxx) maxx = px
      if (py < miny) miny = py
      if (py > maxy) maxy = py
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const nx = px + dx
          const ny = py + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const ni = ny * w + nx
          if (mask[ni] && lab[ni] < 0) {
            lab[ni] = id
            stack.push(ni)
          }
        }
      }
    }
    comps.push({ area, minx, maxx, miny, maxy })
  }
  return comps
}

/**
 * 根据徽章里的字形判断罗马数字：
 *   I / V 为单字形（V 明显更宽）；II 为两个窄字形；IV 为一个窄 I + 一个宽 V；III 为三个窄字形。
 * 只接受 I–V，其余一律返回空字符串交给人工核对。
 */
function classifyRoman(comps: BoxComp[]): string {
  const ratios = comps.map((c) => (c.maxx - c.minx + 1) / (c.maxy - c.miny + 1)).sort((a, b) => a - b)
  if (ratios.length === 1) return ratios[0] > 0.55 ? 'V' : 'I'
  if (ratios.length === 2) return ratios[0] <= 0.58 && ratios[1] > 0.6 ? 'IV' : 'II'
  if (ratios.length === 3) return ratios.every((r) => r <= 0.62) ? 'III' : ''
  return ''
}

/**
 * 读取卡片右侧信息栏的光锥信息。
 *   · 未佩戴：光锥区只有浅灰沙漏占位，几乎没有彩色 / 深色墨迹 → 叠影 0
 *   · 已佩戴：数底部金色星标，3 / 4 星（含更低）按规则叠影记 0；5 星再读徽章罗马数字 I–V → 1–5
 *   · 任何一步无法确定：叠影按 0 处理并标记 fail，由清单提示核对（可在下拉里手动改）
 */
function readLightCone(
  rgba: Uint8ClampedArray | Uint8Array,
  gray: Float32Array,
  W: number,
  H: number,
  cell: GridCell,
): LightConeRead {
  const scale = Math.max(0.25, cell.h / CARD_H)
  // 信息栏左缘（卡片 x=185）对应立绘墨迹右缘 cell.x + cell.w
  const edgeX = cell.x + cell.w
  const cx = (fx: number) => edgeX + (fx - PANEL_X) * scale
  const cy = (fy: number) => cell.y + fy * scale

  /* 1. 是否佩戴光锥：信息栏中部（徽章下方到星级上方）的墨迹统计 */
  const px0 = Math.max(0, Math.round(cx(206)))
  const px1 = Math.min(W, Math.round(cx(350)))
  const py0 = Math.max(0, Math.round(cy(114)))
  const py1 = Math.min(H, Math.round(cy(247)))
  let ink = 0
  let colored = 0
  let dark = 0
  for (let y = py0; y < py1; y++) {
    for (let x = px0; x < px1; x++) {
      const i = (y * W + x) * 4
      const r = rgba[i]
      const g = rgba[i + 1]
      const b = rgba[i + 2]
      const mx = Math.max(r, g, b)
      const mn = Math.min(r, g, b)
      const sat = mx === 0 ? 0 : (mx - mn) / mx
      const lum = (r + g + b) / 765
      // 跳过白色信息栏底；剩下的就是光锥立绘或未佩戴的沙漏占位
      if (lum > 0.955 && sat < 0.06) continue
      ink++
      if (sat > 0.18) colored++
      if (lum < 0.5) dark++
    }
  }
  const satFrac = ink > 0 ? colored / ink : 0
  const darkFrac = ink > 0 ? dark / ink : 0
  // 未佩戴时两者均为 0；已佩戴的彩色 / 深色光锥至少在 0.15 / 0.02 以上
  if (ink === 0 || (satFrac < 0.04 && darkFrac < 0.015)) {
    return { s: 0, cone: 'none', stars: 0, roman: '', fail: false }
  }

  /* 2. 星级行：数金色四芒星（正常为 3–5 颗） */
  const sx0 = Math.max(0, Math.round(cx(202)))
  const sx1 = Math.min(W, Math.round(cx(338)))
  const sy0 = Math.max(0, Math.round(cy(245)))
  const sy1 = Math.min(H, Math.round(cy(272)))
  const sw = sx1 - sx0
  const sh = sy1 - sy0
  let stars = 0
  if (sw > 4 && sh > 4) {
    const mask = new Uint8Array(sw * sh)
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = ((sy0 + y) * W + sx0 + x) * 4
        const r = rgba[i]
        const g = rgba[i + 1]
        const b = rgba[i + 2]
        const mx = Math.max(r, g, b)
        const mn = Math.min(r, g, b)
        const sat = mx === 0 ? 0 : (mx - mn) / mx
        if (sat > 0.16 && r > 185 && g > 120 && b < 225 && r - b > 30 && g - b > 10 && r >= g - 5) {
          mask[y * sw + x] = 1
        }
      }
    }
    const minSide = 7 * scale
    const maxSide = 21 * scale
    const minArea = Math.max(6, 36 * scale * scale)
    const boxes = connectedBoxes(mask, sw, sh)
    for (const c of boxes) {
      const bw = c.maxx - c.minx + 1
      const bh = c.maxy - c.miny + 1
      const fyTop = 245 + c.miny / scale
      const fyBot = 245 + (c.maxy + 1) / scale
      if (bw >= minSide && bw <= maxSide && bh >= minSide && bh <= maxSide && c.area >= minArea && fyTop >= 246 && fyBot <= 269.5) {
        stars++
      }
    }
  }
  if (stars === 4) return { s: 0, cone: 'four', stars, roman: '', fail: false }
  if (stars === 3) return { s: 0, cone: 'low', stars, roman: '', fail: false }
  if (stars !== 5) return { s: 0, cone: 'unknown', stars, roman: '', fail: true }

  /* 3. 五星光锥：读左侧圆形徽章里的罗马数字（区域固定在等级栏下方、光锥立绘左侧） */
  const rx0 = Math.max(0, Math.round(cx(197)))
  const rx1 = Math.min(W, Math.round(cx(237)))
  const ry0 = Math.max(0, Math.round(cy(110)))
  const ry1 = Math.min(H, Math.round(cy(157)))
  const rw = rx1 - rx0
  const rh = ry1 - ry0
  if (rw <= 4 || rh <= 4) return { s: 0, cone: 'five', stars, roman: '', fail: true }
  const dmask = new Uint8Array(rw * rh)
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      if (gray[(ry0 + y) * W + rx0 + x] < 0.62) dmask[y * rw + x] = 1
    }
  }
  const glyphs = connectedBoxes(dmask, rw, rh)
    .filter((c) => {
      const bw = c.maxx - c.minx + 1
      const bh = c.maxy - c.miny + 1
      return c.area >= Math.max(4, 10 * scale * scale) && bh >= 5 * scale && bw <= 24 * scale && bw >= 1.5 * scale
    })
    .sort((a, b) => a.minx - b.minx)
  const roman = classifyRoman(glyphs)
  if (!roman) return { s: 0, cone: 'five', stars, roman: '', fail: true }
  return { s: ROMAN_VALUE[roman], cone: 'five', stars, roman, fail: false }
}

/* ---------- 单张截图识别 ---------- */
interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file)
      return { source: bmp, width: bmp.width, height: bmp.height }
    } catch {
      /* 退回 <img> 解码 */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const im = await loadImageEl(url)
    if (!im) throw new Error('图片读取失败，请换一张截图重试')
    return { source: im, width: im.naturalWidth, height: im.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

const MAX_PIXELS = 22_000_000

export interface RecognizeResult {
  cards: OcrCardResult[]
  width: number
  height: number
  scaled: boolean
}

export async function recognizeScreenshot(
  file: Blob,
  opts: RecognizeOptions = {},
): Promise<RecognizeResult> {
  const progress = opts.onProgress ?? (() => undefined)
  const cancelled = () => !!opts.shouldCancel?.()

  progress({ done: 0, total: 1, text: '正在准备参照图库…' })
  const eng = await getOcrEngine()
  if (cancelled()) throw new OcrCancelledError()

  progress({ done: 0, total: 4, text: '正在读取截图…' })
  const decoded = await decodeImage(file)
  if (!decoded.width || !decoded.height) throw new Error('图片尺寸无效')
  let W = decoded.width
  let H = decoded.height
  let scaled = false
  if (W * H > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (W * H))
    W = Math.max(1, Math.round(W * k))
    H = Math.max(1, Math.round(H * k))
    scaled = true
  }
  const full = makeCanvas(W, H)
  const fctx = ctx2d(full)
  fctx.imageSmoothingEnabled = true
  fctx.imageSmoothingQuality = 'high'
  fctx.drawImage(decoded.source, 0, 0, W, H)
  if (typeof ImageBitmap !== 'undefined' && decoded.source instanceof ImageBitmap) decoded.source.close()
  if (cancelled()) throw new OcrCancelledError()

  const imageData = fctx.getImageData(0, 0, W, H)
  const rgba = imageData.data
  const gray = grayFromRgba(rgba, W, H)

  progress({ done: 1, total: 4, text: '正在定位卡片…' })
  await new Promise<void>((r) => setTimeout(r, 0))
  const grid = detectCardGrid(rgba, W, H)
  const total = grid.cells.length
  if (cancelled()) throw new OcrCancelledError()

  const coarseCanvas = makeCanvas(COARSE.W, COARSE.H)
  const cctx = ctx2d(coarseCanvas)
  const fineCanvas = makeCanvas(FINE.W, FINE.H)
  const xctx = ctx2d(fineCanvas)
  const altCanvas = makeCanvas(ALT.W, ALT.H)
  const actx = ctx2d(altCanvas)
  const thumbCanvas = makeCanvas(96, Math.round((96 * (296 / 185))))
  const tctx = ctx2d(thumbCanvas)

  const feature = (ctx: CanvasRenderingContext2D, cfg: MatchConfig, cell: GridCell): Float32Array => {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.clearRect(0, 0, cfg.W, cfg.H)
    ctx.drawImage(full, cell.x, cell.y, cell.w, cell.h, 0, 0, cfg.W, cfg.H)
    const d = ctx.getImageData(0, 0, cfg.W, cfg.H).data
    return lcn(grayFromRgba(d, cfg.W, cfg.H), cfg.W, cfg.H, cfg.r)
  }

  const cards: OcrCardResult[] = []
  for (let i = 0; i < total; i++) {
    if (cancelled()) throw new OcrCancelledError()
    const cell = grid.cells[i]

    // 粗筛 → 精排
    const coarseRank = matchSet(feature(cctx, COARSE, cell), COARSE, eng.coarse)
    const shortlist = new Set(coarseRank.slice(0, SHORTLIST_N).map((r) => r.id))
    const fineRank = matchSet(feature(xctx, FINE, cell), FINE, eng.fine, shortlist)
    let top = fineRank[0]
    let second = fineRank[1]
    let score = top?.score ?? 0
    let margin = top ? score - (second?.score ?? -1) : 0

    // 常规阈值没到「已确认」的卡：多半是头像扁平、整卡背景占比重的小四星互相撞分。
    // 用更小的特征（立绘占比更大、区分度更好）复测一次，两组结果一致才算数：
    //   · 两组特征都明确指向同一角色 → 升级为已确认
    //   · 两组特征分歧或都不够明显 → 保持待确认，交给人工核对改选
    // （时装卡由下面的规则单独处理，不在这里升级）
    let upgraded = false
    if (top && score >= MIN_SCORE && margin >= MIN_MARGIN && !(score >= OK_SCORE && margin >= OK_MARGIN)) {
      const altRank = matchSet(feature(actx, ALT, cell), ALT, eng.alt, shortlist)
      const altTop = altRank[0]
      const altSecond = altRank[1]
      const altScore = altTop?.score ?? 0
      const altMargin = altTop ? altScore - (altSecond?.score ?? -1) : 0
      const altClear = !!altTop && altScore >= OK_SCORE && altMargin >= OK_MARGIN - 0.03
      const fineClear = score >= OK_SCORE && margin >= OK_MARGIN
      if (altTop && altTop.id === top.id && altClear && fineClear) {
        score = Math.max(score, altScore)
        margin = Math.max(margin, altMargin)
        upgraded = true
      }
    }

    let status: OcrStatus
    let cid: number | null
    if (!top || score < MIN_SCORE || margin < MIN_MARGIN) {
      status = 'unknown'
      cid = null
    } else if (score >= OK_SCORE && margin >= OK_MARGIN) {
      status = 'ok'
      cid = top.id
    } else if (upgraded) {
      status = 'ok'
      cid = top.id
    } else if (
      top &&
      top.kind === 'skin' &&
      (top.view === 'a' || top.view === 'b') &&
      score >= SKIN_OK_SCORE &&
      margin >= SKIN_OK_MARGIN &&
      (second?.score ?? 0) <= SKIN_RIVAL_MAX
    ) {
      // 时装卡：模板是 3D 渲染、截图是扁平立绘，绝对分数天然偏低；
      // 但「命中时装模板 + 与其它角色拉开距离」已经是足够确定的信号，直接已确认
      status = 'ok'
      cid = top.id
    } else {
      status = 'check'
      cid = top.id
    }
    const eid = readEidolon(gray, W, H, cell, eng.digits)
    const cone = readLightCone(rgba, gray, W, H, cell)
    if ((eid.fail || cone.fail) && status === 'ok') status = 'check'

    // 缩略图（尽量保持卡片立绘比例）
    let thumb = ''
    try {
      const tw = thumbCanvas.width
      const th = thumbCanvas.height
      tctx.imageSmoothingEnabled = true
      tctx.imageSmoothingQuality = 'high'
      tctx.clearRect(0, 0, tw, th)
      tctx.drawImage(full, cell.x, cell.y, cell.w, cell.h, 0, 0, tw, th)
      thumb = thumbCanvas.toDataURL('image/jpeg', 0.82)
    } catch {
      thumb = ''
    }

    const ch = cid !== null ? byId(cid) : undefined
    const top5 = fineRank.slice(0, 5).map((r) => ({ cid: r.id, name: byId(r.id)?.name ?? '', score: r.score }))
    cards.push({
      row: cell.row,
      col: cell.col,
      thumb,
      cid,
      name: ch?.name ?? '',
      skin: cid !== null && top?.kind === 'skin' ? top.skin : '',
      status,
      score,
      margin,
      e: eid.e,
      eScore: eid.score,
      eMargin: eid.margin,
      eFail: eid.fail,
      s: cone.s,
      cone: cone.cone,
      coneStars: cone.stars,
      coneRoman: cone.roman,
      sFail: cone.fail,
      top: top5,
    })

    progress({ done: i + 1, total, text: `正在比对角色 ${i + 1} / ${total}` })
    // 让出主线程，保证进度条和取消按钮可以响应
    await new Promise<void>((r) => setTimeout(r, 0))
  }

  return { cards, width: decoded.width, height: decoded.height, scaled }
}
