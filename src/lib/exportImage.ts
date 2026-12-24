import { byId } from '../data/characters'
import type { AppState } from '../types'
import { SLOTS, TEAM_COUNT, TEAM_SIZE } from '../types'
import { banHit, eiOf, isAssist, isTrial, modeSummary, totalFielded, usableCount } from './rules'

const SERIF = '"Noto Serif SC", "Noto Serif SC B", "Source Han Serif SC", "Songti SC", "SimSun", serif'
const SANS = '"Noto Sans SC", "Noto Sans SC B", "PingFang SC", "Microsoft YaHei", sans-serif'
const LATIN = '"Cinzel", "Noto Serif SC", serif'

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.arcTo(x + w, y, x + w, y + rad, rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad)
  ctx.lineTo(x + rad, y + h)
  ctx.arcTo(x, y + h, x, y + h - rad, rad)
  ctx.lineTo(x, y + rad)
  ctx.arcTo(x, y, x + rad, y, rad)
  ctx.closePath()
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => resolve(null)
    im.src = src
  })
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  px: number,
  weight: number,
  family: string,
) {
  let p = px
  for (;;) {
    ctx.font = `${weight} ${p}px ${family}`
    if (p <= 11 || ctx.measureText(text).width <= maxW) break
    p -= 1
  }
  return p
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function drawSpark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const inner = r * 0.24
  ctx.beginPath()
  ctx.moveTo(cx, cy - r)
  ctx.lineTo(cx + inner, cy - inner)
  ctx.lineTo(cx + r, cy)
  ctx.lineTo(cx + inner, cy + inner)
  ctx.lineTo(cx, cy + r)
  ctx.lineTo(cx - inner, cy + inner)
  ctx.lineTo(cx - r, cy)
  ctx.lineTo(cx - inner, cy - inner)
  ctx.closePath()
}

/* 导出图没有交互，把页脚署名画成一枚静态的星金徽记，与页面页脚同款。 */
function authorBadgeMetrics(ctx: CanvasRenderingContext2D, h: number) {
  const font = `700 15.5px ${SANS}`
  ctx.save()
  ctx.font = font
  const textW = ctx.measureText('@TelethaW').width
  ctx.restore()
  const padL = 13
  const padR = 15
  const gap = 7
  const starR = h * 0.255
  return {
    w: Math.ceil(padL + padR + gap + starR * 2 + textW),
    starR,
    starX: padL + starR,
    textX: padL + starR * 2 + gap,
  }
}

function drawAuthorBadge(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  const font = `700 15.5px ${SANS}`
  const { w, starR, starX, textX } = authorBadgeMetrics(ctx, h)
  const cy = y + h / 2

  ctx.save()
  // 徽记外缘的一圈淡金辉光。
  ctx.save()
  ctx.shadowColor = 'rgba(232, 197, 134, 0.34)'
  ctx.shadowBlur = 16
  rr(ctx, x, y, w, h, h / 2)
  ctx.fillStyle = 'rgba(232, 197, 134, 0.12)'
  ctx.fill()
  ctx.restore()

  // 与页面徽记呼应的星金渐变，左上角带一点柔光。
  ctx.save()
  rr(ctx, x, y, w, h, h / 2)
  ctx.clip()
  const tint = ctx.createLinearGradient(x, y, x + w, y + h)
  tint.addColorStop(0, 'rgba(255, 234, 186, 0.2)')
  tint.addColorStop(0.5, 'rgba(232, 197, 134, 0.1)')
  tint.addColorStop(1, 'rgba(156, 200, 255, 0.085)')
  ctx.fillStyle = tint
  ctx.fillRect(x, y, w, h)
  const gloss = ctx.createLinearGradient(0, y, 0, y + h)
  gloss.addColorStop(0, 'rgba(255, 247, 225, 0.12)')
  gloss.addColorStop(0.45, 'rgba(255, 247, 225, 0)')
  ctx.fillStyle = gloss
  ctx.fillRect(x, y, w, h)
  ctx.restore()

  rr(ctx, x, y, w, h, h / 2)
  ctx.strokeStyle = 'rgba(249, 231, 191, 0.48)'
  ctx.lineWidth = 1.35
  ctx.stroke()

  // 四芒星放在徽记最亮的呼吸帧。
  ctx.save()
  ctx.shadowColor = 'rgba(249, 213, 145, 0.95)'
  ctx.shadowBlur = 10
  drawSpark(ctx, x + starX, cy, starR)
  ctx.fillStyle = '#f3d596'
  ctx.fill()
  ctx.restore()

  const word = ctx.createLinearGradient(x + textX, 0, x + w - 15, 0)
  word.addColorStop(0, '#ead2a1')
  word.addColorStop(0.5, '#fff4db')
  word.addColorStop(1, '#f5dba6')
  ctx.font = font
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = word
  ctx.fillText('@TelethaW', x + textX, cy + 0.5)
  ctx.restore()
}

function drawStars(ctx: CanvasRenderingContext2D, w: number, h: number) {
  let seed = 20261221
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 190; i++) {
    const x = rnd() * w
    const y = rnd() * h
    const r = 0.5 + rnd() * 1.5
    const a = 0.12 + rnd() * 0.5
    const warm = i % 6 === 0
    ctx.beginPath()
    ctx.fillStyle = warm ? `rgba(244, 217, 164, ${a.toFixed(3)})` : `rgba(214, 226, 255, ${a.toFixed(3)})`
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    if (i % 23 === 0) {
      ctx.strokeStyle = `rgba(244, 217, 164, ${(a * 0.5).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x - r * 6, y)
      ctx.lineTo(x + r * 6, y)
      ctx.moveTo(x, y - r * 6)
      ctx.lineTo(x, y + r * 6)
      ctx.stroke()
    }
  }
}

export async function exportTeamsImage(state: AppState): Promise<void> {
  try {
    await document.fonts?.ready
  } catch {
    /* ignore */
  }

  const PAD = 56
  const GAP = 20
  const COLS = 2
  const ROWS = Math.ceil(TEAM_COUNT / COLS)
  const W = 1600
  const TW = (W - PAD * 2 - GAP) / COLS
  const TP = 18
  const SLOT_GAP = 10
  const HEAD = 34
  const AV = (TW - TP * 2 - SLOT_GAP * 3) / 4
  const NAME = 34
  const TH = TP * 2 + HEAD + 12 + AV + NAME
  const TOP = 206
  const ROW_GAP = 20
  const FOOT = 108
  const H = TOP + TH * ROWS + ROW_GAP * (ROWS - 1) + FOOT
  const SC = 2

  const cv = document.createElement('canvas')
  cv.width = W * SC
  cv.height = H * SC
  const ctx = cv.getContext('2d')
  if (!ctx) throw new Error('当前浏览器不支持 Canvas')
  ctx.scale(SC, SC)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.textBaseline = 'alphabetic'

  /* 背景 */
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0a1024')
  bg.addColorStop(0.5, '#070c1a')
  bg.addColorStop(1, '#050810')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  let glow = ctx.createRadialGradient(W * 0.12, -80, 20, W * 0.12, -80, 760)
  glow.addColorStop(0, 'rgba(228, 189, 122, 0.2)')
  glow.addColorStop(1, 'rgba(228, 189, 122, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, 620)
  glow = ctx.createRadialGradient(W * 0.96, -40, 20, W * 0.96, -40, 720)
  glow.addColorStop(0, 'rgba(92, 128, 220, 0.24)')
  glow.addColorStop(1, 'rgba(92, 128, 220, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, 620)
  glow = ctx.createRadialGradient(W * 0.5, H + 60, 20, W * 0.5, H + 60, 720)
  glow.addColorStop(0, 'rgba(112, 82, 180, 0.16)')
  glow.addColorStop(1, 'rgba(112, 82, 180, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, H - 520, W, 520)
  drawStars(ctx, W, H)

  /* 页眉 */
  ctx.textAlign = 'left'
  ctx.fillStyle = '#b79a6a'
  ctx.font = `600 13px ${LATIN}`
  try {
    ;(ctx as unknown as { letterSpacing: string }).letterSpacing = '3px'
  } catch {
    /* ignore */
  }
  ctx.fillText('HONKAI: STAR RAIL · ISEE\'S ODYSSEY', PAD, PAD + 4)
  try {
    ;(ctx as unknown as { letterSpacing: string }).letterSpacing = '0px'
  } catch {
    /* ignore */
  }

  const titleGrad = ctx.createLinearGradient(PAD, 70, PAD + 600, 150)
  titleGrad.addColorStop(0, '#fff7e8')
  titleGrad.addColorStop(0.55, '#f0d49b')
  titleGrad.addColorStop(1, '#bd9150')
  ctx.fillStyle = titleGrad
  ctx.font = `800 48px ${SERIF}`
  ctx.fillText(`我见奇旅 · ${TEAM_COUNT} 队阵容`, PAD, 132)

  const now = new Date()
  ctx.textAlign = 'right'
  ctx.fillStyle = '#8894b0'
  ctx.font = `500 18px ${SANS}`
  ctx.fillText(
    `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())} 导出`,
    W - PAD,
    104,
  )
  ctx.fillStyle = '#5f6c8d'
  ctx.font = `500 15px ${SANS}`
  ctx.fillText('我见奇旅 · 配队模拟器', W - PAD, 132)

  ctx.textAlign = 'left'
  ctx.fillStyle = '#a9b6d8'
  ctx.font = `500 19px ${SANS}`
  const summary = `${modeSummary(state)}　·　可使用 ${usableCount(state)}/${SLOTS}　·　已上阵 ${totalFielded(state)}/${SLOTS}`
  ctx.fillText(summary, PAD, 174)

  const line = ctx.createLinearGradient(PAD, 0, W - PAD, 0)
  line.addColorStop(0, 'rgba(228, 189, 122, 0.55)')
  line.addColorStop(0.4, 'rgba(228, 189, 122, 0.14)')
  line.addColorStop(1, 'rgba(228, 189, 122, 0)')
  ctx.fillStyle = line
  ctx.fillRect(PAD, 190, W - PAD * 2, 1.5)

  /* 预载头像 */
  const ids = new Set<number>()
  state.teams.forEach((t) => t.forEach((id) => ids.add(id)))
  const imgs: Record<number, HTMLImageElement | null> = {}
  await Promise.all(
    [...ids].map(async (id) => {
      const c = byId(id)
      imgs[id] = c ? await loadImage(c.img) : null
    }),
  )

  /* 八队 */
  for (let i = 0; i < TEAM_COUNT; i++) {
    const team = state.teams[i] || []
    const col = i % COLS
    const row = Math.floor(i / COLS)
    const x = PAD + col * (TW + GAP)
    const y = TOP + row * (TH + ROW_GAP)
    const complete = team.length === TEAM_SIZE

    ctx.save()
    rr(ctx, x, y, TW, TH, 18)
    ctx.fillStyle = complete ? 'rgba(20, 30, 55, 0.92)' : 'rgba(14, 22, 43, 0.86)'
    ctx.fill()
    ctx.strokeStyle = complete ? 'rgba(228, 189, 122, 0.38)' : 'rgba(228, 189, 122, 0.16)'
    ctx.lineWidth = complete ? 1.8 : 1.2
    ctx.stroke()

    const topLine = ctx.createLinearGradient(x + 24, 0, x + TW - 24, 0)
    topLine.addColorStop(0, 'rgba(246, 220, 159, 0)')
    topLine.addColorStop(0.5, complete ? 'rgba(246, 220, 159, 0.55)' : 'rgba(246, 220, 159, 0.24)')
    topLine.addColorStop(1, 'rgba(246, 220, 159, 0)')
    ctx.fillStyle = topLine
    ctx.fillRect(x + 24, y + 1, TW - 48, 1)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#f3d596'
    ctx.font = `800 24px ${SERIF}`
    ctx.fillText(`第 ${i + 1} 队`, x + TP, y + TP + 23)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#8d9bc0'
    ctx.font = `600 18px ${SANS}`
    ctx.fillText(`${team.length} / ${TEAM_SIZE}`, x + TW - TP, y + TP + 22)

    for (let j = 0; j < TEAM_SIZE; j++) {
      const sx = x + TP + j * (AV + SLOT_GAP)
      const sy = y + TP + HEAD + 12
      const id = team[j]
      if (id === undefined || !byId(id)) {
        ctx.save()
        rr(ctx, sx, sy, AV, AV + NAME, 12)
        ctx.fillStyle = 'rgba(8, 14, 28, 0.55)'
        ctx.fill()
        ctx.setLineDash([7, 6])
        ctx.strokeStyle = 'rgba(228, 189, 122, 0.2)'
        ctx.lineWidth = 1.4
        ctx.stroke()
        ctx.restore()
        ctx.textAlign = 'center'
        ctx.fillStyle = '#526185'
        ctx.font = `500 18px ${SANS}`
        ctx.fillText('空', sx + AV / 2, sy + (AV + NAME) / 2 + 6)
        continue
      }

      const c = byId(id)!
      const bad = !!banHit(state, id)
      const es = eiOf(state, id) || { e: 0, s: 0 }
      ctx.save()
      rr(ctx, sx, sy, AV, AV + NAME, 12)
      ctx.fillStyle = '#0d162b'
      ctx.fill()
      ctx.clip()
      const im = imgs[id]
      if (im) {
        ctx.drawImage(im, sx, sy, AV, AV)
      } else {
        ctx.fillStyle = '#1c2a4a'
        ctx.fillRect(sx, sy, AV, AV)
        ctx.textAlign = 'center'
        ctx.fillStyle = '#7c8fb8'
        ctx.font = `700 44px ${SERIF}`
        ctx.fillText(c.name.slice(0, 1), sx + AV / 2, sy + AV / 2 + 14)
      }
      const shade = ctx.createLinearGradient(0, sy + AV - 46, 0, sy + AV + 4)
      shade.addColorStop(0, 'rgba(9, 15, 30, 0)')
      shade.addColorStop(0.6, 'rgba(9, 15, 30, 0.72)')
      shade.addColorStop(1, 'rgba(9, 15, 30, 0.95)')
      ctx.fillStyle = shade
      ctx.fillRect(sx, sy + AV - 46, AV, 50)
      ctx.restore()

      rr(ctx, sx, sy, AV, AV + NAME, 12)
      ctx.strokeStyle = bad ? 'rgba(255, 125, 140, 0.8)' : 'rgba(255, 255, 255, 0.1)'
      ctx.lineWidth = bad ? 2.4 : 1.2
      ctx.stroke()

      // 左上：队长 / 违规
      if (bad || j === 0) {
        const label = bad ? '违规' : '队长'
        ctx.font = `700 15px ${SANS}`
        const tw = Math.ceil(ctx.measureText(label).width) + 16
        rr(ctx, sx + 7, sy + 7, tw, 24, 6)
        if (bad) {
          ctx.fillStyle = 'rgba(96, 22, 34, 0.92)'
          ctx.fill()
          ctx.strokeStyle = 'rgba(255, 125, 140, 0.65)'
          ctx.lineWidth = 1
          ctx.stroke()
          ctx.fillStyle = '#ffd3d9'
        } else {
          ctx.fillStyle = '#f0d09a'
          ctx.fill()
          ctx.fillStyle = '#241a08'
        }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, sx + 7 + tw / 2, sy + 7 + 12.5)
        ctx.textBaseline = 'alphabetic'
      }

      // 右上：星魂 + 叠影
      const eTxt = `${es.e}+${es.s}`
      ctx.font = `700 19px ${SANS}`
      const bw = Math.ceil(ctx.measureText(eTxt).width) + 18
      const bh = 28
      const bx = sx + AV - bw - 7
      const by = sy + 7
      rr(ctx, bx, by, bw, bh, 8)
      ctx.fillStyle = 'rgba(6, 10, 22, 0.88)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(246, 220, 159, 0.75)'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#f6dc9f'
      ctx.fillText(eTxt, bx + bw / 2, by + bh / 2 + 1)
      ctx.textBaseline = 'alphabetic'

      // 左下：试用 / 助战
      const kind = isAssist(state, id) ? '助战' : isTrial(state, id) && !state.owned[id] ? '试用' : ''
      if (kind) {
        ctx.textAlign = 'left'
        ctx.font = `700 15px ${SANS}`
        if (kind === '助战') {
          ctx.fillStyle = '#a9d2ff'
        } else {
          ctx.fillStyle = '#f7d894'
        }
        ctx.fillText(kind, sx + 9, sy + AV - 9)
      }

      // 名字
      ctx.textAlign = 'center'
      ctx.fillStyle = bad ? '#ffc3cb' : '#eef1f8'
      fitFont(ctx, c.name, AV - 14, 18, 600, SANS)
      ctx.fillText(c.name, sx + AV / 2, sy + AV + NAME - 10)
    }
    ctx.restore()
  }

  /* 页脚 */
  const footY = TOP + TH * ROWS + ROW_GAP * (ROWS - 1)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'
  ctx.fillRect(PAD, footY + 24, W - PAD * 2, 1)

  // 署名居中排成一行：普通说明文字 → 星金徽记 → 说明文字。
  const creditFont = `500 15px ${SANS}`
  const creditBaseline = footY + 60
  const creditBefore = '由「我见奇旅 · 配队模拟器」生成 · 由b站'
  const creditAfter = '制作 · 非商业用途 · 角色素材版权归米哈游所有'
  const badgeH = 30
  const badgeGap = 10
  const { w: badgeW } = authorBadgeMetrics(ctx, badgeH)
  ctx.font = creditFont
  const beforeW = ctx.measureText(creditBefore).width
  const afterW = ctx.measureText(creditAfter).width
  const totalCreditW = beforeW + badgeGap + badgeW + badgeGap + afterW
  let creditX = Math.round((W - totalCreditW) / 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#74809d'
  ctx.fillText(creditBefore, creditX, creditBaseline)
  creditX += beforeW + badgeGap
  drawAuthorBadge(ctx, Math.round(creditX), creditBaseline - 21, badgeH)
  creditX += badgeW + badgeGap
  ctx.font = creditFont
  ctx.fillStyle = '#74809d'
  ctx.fillText(creditAfter, Math.round(creditX), creditBaseline)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#9a835c'
  ctx.font = `600 12px ${LATIN}`
  ctx.fillText('ASTRAL EXPRESS · ISEE\'S ODYSSEY', W / 2, footY + 94)

  const blob = await new Promise<Blob>((resolve, reject) => {
    if (!cv.toBlob) {
      reject(new Error('当前浏览器不支持导出图片'))
      return
    }
    cv.toBlob((b) => (b ? resolve(b) : reject(new Error('图片编码失败'))), 'image/png')
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `我见奇旅${TEAM_COUNT}队阵容_${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}
