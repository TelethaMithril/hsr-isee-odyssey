<script setup lang="ts">
/**
 * 主题背景：愿此行，终抵群星
 *
 * 画面从远到近：
 *   1. 深空底色：由 CSS 的静止渐变提供（不随帧重绘）
 *   2. 星云：几团柔和的星尘气团，预渲染成贴图后按极慢的周期呼吸
 *   3. （已移除铁轨）星空为主，流星不时划过
 *   4. 星点：三层视差，远近不同的亮度与漂移速度，偶尔有星芒闪烁
 *   5. 流星：低频划过，带细长尾迹
 *   6. 前景：极淡的星尘粒子，拉近层次感
 *
 * 性能取舍（用户允许为美观牺牲一部分性能）：这里不再限帧 30fps、DPR 上限放到 2，
 * 但所有元素都用预渲染贴图 + drawImage，弹窗打开或页面隐藏时仍会暂停。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

interface Star {
  x: number
  y: number
  r: number
  a: number
  tw: number
  ph: number
  drift: number
  warm: boolean
  flare: boolean
  depth: number
}

interface Meteor {
  x: number
  y: number
  vx: number
  vy: number
  born: number
  life: number
  len: number
}

interface Dust {
  x: number
  y: number
  r: number
  a: number
  vx: number
  vy: number
  ph: number
}

interface Sprites {
  coreWarm: HTMLCanvasElement
  coreCool: HTMLCanvasElement
  flareWarm: HTMLCanvasElement
  flareCool: HTMLCanvasElement
  nebulaGold: HTMLCanvasElement
  nebulaBlue: HTMLCanvasElement
  nebulaViolet: HTMLCanvasElement
  dust: HTMLCanvasElement
}

const WARM_RGB = '248, 222, 172'
const COOL_RGB = '214, 228, 255'
const DRAW_INTERVAL = 1000 / 45
const MAX_DPR = 2

const canvas = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let stars: Star[] = []
let dusts: Dust[] = []
let meteors: Meteor[] = []
let sprites: Sprites | null = null
let w = 0
let h = 0
let dpr = 1
let nextMeteor = 1200
const reduce = ref(false)
let lastDraw = -1e9
let resizeTimer = 0
let t0 = 0

function makeCoreSprite(rgb: string): HTMLCanvasElement {
  const size = 32
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, `rgba(${rgb}, 1)`)
  grad.addColorStop(0.2, `rgba(${rgb}, 0.96)`)
  grad.addColorStop(0.44, `rgba(${rgb}, 0.4)`)
  grad.addColorStop(0.74, `rgba(${rgb}, 0.09)`)
  grad.addColorStop(1, `rgba(${rgb}, 0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

function makeFlareSprite(rgb: string): HTMLCanvasElement {
  const size = 96
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  g.translate(size / 2, size / 2)
  const line = (x0: number, y0: number, x1: number, y1: number, lw: number) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1)
    grad.addColorStop(0, `rgba(${rgb}, 0)`)
    grad.addColorStop(0.5, `rgba(${rgb}, 1)`)
    grad.addColorStop(1, `rgba(${rgb}, 0)`)
    g.strokeStyle = grad
    g.lineWidth = lw
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
  }
  // 主十字星芒 + 一条更细的斜向长芒，更像星穹里的星标
  line(-44, 0, 44, 0, 1.6)
  line(0, -44, 0, 44, 1.6)
  g.save()
  g.rotate(Math.PI / 4)
  line(-20, 0, 20, 0, 0.8)
  line(0, -20, 0, 20, 0.8)
  g.restore()
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 8)
  core.addColorStop(0, `rgba(${rgb}, 1)`)
  core.addColorStop(0.45, `rgba(${rgb}, 0.55)`)
  core.addColorStop(1, `rgba(${rgb}, 0)`)
  g.fillStyle = core
  g.beginPath()
  g.arc(0, 0, 8, 0, Math.PI * 2)
  g.fill()
  return c
}

function makeNebulaSprite(stops: [number, string][]): HTMLCanvasElement {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  const grad = g.createRadialGradient(128, 128, 4, 128, 128, 128)
  for (const [p, col] of stops) grad.addColorStop(p, col)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  // 叠几团偏移的小气团，让星云边缘不规则、更像真实的星云而不是一个圆
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.7
    const dist = 34 + (i % 3) * 18
    const px = 128 + Math.cos(a) * dist
    const py = 128 + Math.sin(a) * dist * 0.8
    const rr = 46 + (i % 4) * 16
    const sub = g.createRadialGradient(px, py, 0, px, py, rr)
    sub.addColorStop(0, stops[1][1])
    sub.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = sub
    g.beginPath()
    g.arc(px, py, rr, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

function makeDustSprite(): HTMLCanvasElement {
  const size = 24
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  const grad = g.createRadialGradient(12, 12, 0, 12, 12, 12)
  grad.addColorStop(0, 'rgba(255, 236, 200, 0.95)')
  grad.addColorStop(0.5, 'rgba(255, 220, 170, 0.35)')
  grad.addColorStop(1, 'rgba(255, 220, 170, 0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

function ensureSprites() {
  if (sprites) return
  sprites = {
    coreWarm: makeCoreSprite(WARM_RGB),
    coreCool: makeCoreSprite(COOL_RGB),
    flareWarm: makeFlareSprite(WARM_RGB),
    flareCool: makeFlareSprite(COOL_RGB),
    nebulaGold: makeNebulaSprite([
      [0, 'rgba(246, 198, 118, 0.5)'],
      [0.35, 'rgba(214, 140, 70, 0.2)'],
      [0.7, 'rgba(120, 70, 40, 0.06)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]),
    nebulaBlue: makeNebulaSprite([
      [0, 'rgba(110, 150, 240, 0.42)'],
      [0.4, 'rgba(70, 100, 200, 0.18)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]),
    nebulaViolet: makeNebulaSprite([
      [0, 'rgba(170, 120, 230, 0.36)'],
      [0.45, 'rgba(110, 70, 190, 0.14)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]),
    dust: makeDustSprite(),
  }
}

function buildStars() {
  const count = Math.max(70, Math.min(260, Math.floor((w * h) / 7200)))
  stars = Array.from({ length: count }, (_, i) => {
    const depth = i % 3 // 0 最远 2 最近
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      r: (0.4 + Math.random() * 1.1) * (depth === 2 ? 1.35 : 1),
      a: (0.3 + Math.random() * 0.55) * (depth === 0 ? 0.75 : 1),
      tw: 0.0004 + Math.random() * 0.0012,
      ph: Math.random() * Math.PI * 2,
      drift: (0.6 + Math.random() * 1.4) * (0.6 + depth * 0.5),
      warm: i % 5 === 0,
      flare: i % 13 === 0,
      depth,
    }
  })
}

function buildDust() {
  const count = Math.max(12, Math.min(46, Math.floor((w * h) / 38000)))
  dusts = Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.6 + Math.random() * 3.4,
    a: 0.1 + Math.random() * 0.22,
    vx: (Math.random() - 0.5) * 0.011,
    vy: (Math.random() - 0.5) * 0.007 - 0.003,
    ph: Math.random() * Math.PI * 2,
  }))
}

function resizeNow() {
  const cv = canvas.value
  if (!cv) return
  w = window.innerWidth
  h = window.innerHeight
  dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  cv.width = Math.max(1, Math.floor(w * dpr))
  cv.height = Math.max(1, Math.floor(h * dpr))
  cv.style.width = `${w}px`
  cv.style.height = `${h}px`
  ctx = cv.getContext('2d')
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  meteors = []
  buildStars()
  buildDust()
  if (reduce.value) draw(t0 + 40)
  else lastDraw = -1e9
}

function onResize() {
  window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(resizeNow, 140)
}

function drawNebula(t: number) {
  if (!ctx || !sprites) return
  // 三团星云：位置、缩放、透明度随时间极慢变化，营造「星海流动」的感觉
  const layer = (
    spr: HTMLCanvasElement,
    cx: number,
    cy: number,
    size: number,
    alpha: number,
    period: number,
    ph: number,
    spin: number,
  ) => {
    const k = Math.sin(t / period + ph)
    const k2 = Math.cos(t / (period * 1.7) + ph)
    ctx!.save()
    ctx!.translate(cx + k2 * 18, cy + k * 14)
    ctx!.rotate(spin + k2 * 0.08)
    ctx!.globalAlpha = alpha * (0.82 + 0.18 * k)
    ctx!.drawImage(spr, -size / 2, -size / 2, size, size)
    ctx!.restore()
  }
  layer(sprites.nebulaBlue, w * 0.86, h * 0.08, Math.max(w, 900) * 0.72, 0.82, 52000, 0.4, 0.2)
  layer(sprites.nebulaViolet, w * 0.52, h * 1.02, Math.max(w, 900) * 0.86, 0.66, 68000, 2.1, -0.3)
  layer(sprites.nebulaGold, w * 0.06, h * 0.62, Math.max(w, 900) * 0.7, 0.6, 47000, 4.2, 0.6)
  layer(sprites.nebulaGold, w * 0.72, h * 0.78, Math.max(w, 900) * 0.42, 0.4, 61000, 1.2, 1.4)
}

function draw(t: number) {
  if (!ctx || !sprites) return
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, w, h)

  drawNebula(t)

  // 星点
  for (const s of stars) {
    const twinkle = 0.62 + 0.38 * Math.sin(t * s.tw + s.ph)
    const alpha = Math.min(1, s.a * twinkle)
    let y = (s.y - t * 0.0021 * s.drift) % h
    if (y < 0) y += h
    const size = s.r * 7 * (s.depth === 2 ? 1.5 : 1)
    ctx.globalAlpha = alpha
    ctx.drawImage(s.warm ? sprites.coreWarm : sprites.coreCool, s.x - size / 2, y - size / 2, size, size)
    if (s.flare) {
      const fs = s.r * 16 * (s.depth === 2 ? 1.6 : 1)
      ctx.globalAlpha = Math.min(1, alpha * 0.55)
      ctx.drawImage(s.warm ? sprites.flareWarm : sprites.flareCool, s.x - fs / 2, y - fs / 2, fs, fs)
    }
  }

  // 前景星尘
  for (const d of dusts) {
    d.x += d.vx
    d.y += d.vy
    if (d.x < -20) d.x = w + 20
    if (d.x > w + 20) d.x = -20
    if (d.y < -20) d.y = h + 20
    if (d.y > h + 20) d.y = -20
    const a = d.a * (0.6 + 0.4 * Math.sin(t * 0.0008 + d.ph))
    const sz = d.r * 6
    ctx.globalAlpha = a
    ctx.drawImage(sprites.dust, d.x - sz / 2, d.y - sz / 2, sz, sz)
  }
  ctx.globalAlpha = 1

  if (reduce.value) return

  // 流星
  if (t > nextMeteor) {
    const fromLeft = Math.random() > 0.3
    meteors.push({
      x: fromLeft ? -60 : w * (0.2 + Math.random() * 0.7),
      y: h * (0.03 + Math.random() * 0.34),
      vx: 0.42 + Math.random() * 0.3,
      vy: 0.17 + Math.random() * 0.12,
      born: t,
      life: 1200 + Math.random() * 700,
      len: 150 + Math.random() * 120,
    })
    nextMeteor = t + 3500 + Math.random() * 3500
  }
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i]
    const age = t - m.born
    if (age > m.life) {
      meteors.splice(i, 1)
      continue
    }
    const p = age / m.life
    const fade = Math.sin(Math.PI * p)
    const x = m.x + m.vx * age
    const y = m.y + m.vy * age
    const k = 0.4 + p
    const tailX = x - m.vx * m.len * k
    const tailY = y - m.vy * m.len * k
    const g = ctx.createLinearGradient(tailX, tailY, x, y)
    g.addColorStop(0, 'rgba(255, 232, 190, 0)')
    g.addColorStop(0.72, `rgba(255, 228, 176, ${(0.5 * fade).toFixed(3)})`)
    g.addColorStop(1, `rgba(255, 250, 236, ${(0.96 * fade).toFixed(3)})`)
    ctx.strokeStyle = g
    ctx.lineWidth = 1.9
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(tailX, tailY)
    ctx.lineTo(x, y)
    ctx.stroke()
    // 流星头的小光晕
    const hg = ctx.createRadialGradient(x, y, 0, x, y, 7)
    hg.addColorStop(0, `rgba(255, 246, 220, ${(0.9 * fade).toFixed(3)})`)
    hg.addColorStop(1, 'rgba(255, 246, 220, 0)')
    ctx.fillStyle = hg
    ctx.beginPath()
    ctx.arc(x, y, 7, 0, Math.PI * 2)
    ctx.fill()
  }
}

function frame(t: number) {
  raf = window.requestAnimationFrame(frame)
  if (!t0) t0 = t
  if (t - lastDraw < DRAW_INTERVAL) return
  if (document.hidden || document.body.classList.contains('modal-open')) return
  lastDraw = t
  draw(t - t0)
}

onMounted(() => {
  reduce.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ensureSprites()
  resizeNow()
  window.addEventListener('resize', onResize, { passive: true })
  if (!reduce.value) raf = window.requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
  window.cancelAnimationFrame(raf)
  window.clearTimeout(resizeTimer)
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="cosmos" aria-hidden="true">
    <canvas ref="canvas" class="cosmos-canvas"></canvas>
    <div class="cosmos-vignette"></div>
  </div>
</template>

<style scoped>
.cosmos {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
.cosmos-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
/* 四角压暗，让中心内容更聚焦；顶部留一点点暖色天光 */
.cosmos-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(120% 90% at 50% 0%, rgba(255, 220, 160, 0.06), transparent 55%),
    radial-gradient(130% 110% at 50% 45%, transparent 60%, rgba(2, 4, 10, 0.42) 100%);
}
</style>
