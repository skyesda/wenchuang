import {
  LAYOUT_DEFAULTS,
  PRODUCT_BY_KEY,
  STYLE_BY_KEY,
  designMeta,
  fixFilter,
  sanitizeDesign,
  sanitizeLayout,
} from '../shared/studio.js'

export const SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif"
export const SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Hiragino Sans GB', sans-serif"

export function rgba(hex, alpha = 1) {
  const value = String(hex || '#000000').replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value.padEnd(6, '0')
  const num = Number.parseInt(full.slice(0, 6), 16)
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (!src.startsWith('data:')) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片加载失败'))
    image.src = src
  })
}

export async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts) return
  try {
    await document.fonts.ready
    const jobs = []
    if (document.fonts.load) {
      jobs.push(document.fonts.load("900 32px 'Noto Serif SC'", '老街纹样'))
      jobs.push(document.fonts.load("700 20px 'Noto Serif SC'", '老街纹样'))
      jobs.push(document.fonts.load("500 16px 'Noto Sans SC'", '老街纹样'))
    }
    await Promise.race([Promise.allSettled(jobs), new Promise((resolve) => setTimeout(resolve, 1500))])
  } catch {
    /* 系统字体缺失时退回默认字体栈，不阻断渲染 */
  }
}

function setFont(ctx, weight, size, family) {
  ctx.font = `${weight} ${size}px ${family}`
}

function measureTracked(ctx, text, tracking = 0) {
  const chars = Array.from(String(text))
  let width = 0
  for (const ch of chars) width += ctx.measureText(ch).width
  return width + Math.max(0, chars.length - 1) * tracking
}

function drawTracked(ctx, text, x, y, { tracking = 0, align = 'left' } = {}) {
  const chars = Array.from(String(text))
  const width = measureTracked(ctx, text, tracking)
  let cursor = x
  if (align === 'center') cursor = x - width / 2
  else if (align === 'right') cursor = x - width
  const previous = ctx.textAlign
  ctx.textAlign = 'left'
  for (const ch of chars) {
    ctx.fillText(ch, cursor, y)
    cursor += ctx.measureText(ch).width + tracking
  }
  ctx.textAlign = previous
  return width
}

function balancedLines(text, count) {
  const chars = Array.from(String(text))
  const perLine = Math.ceil(chars.length / count)
  const lines = []
  for (let i = 0; i < chars.length; i += perLine) lines.push(chars.slice(i, i + perLine).join(''))
  return lines
}

function wrapLines(ctx, text, maxWidth, tracking = 0) {
  const tokens = String(text).split(/\s+/)
  const lines = []
  let current = ''
  const pushLong = (word) => {
    let piece = ''
    for (const ch of Array.from(word)) {
      if (piece && measureTracked(ctx, piece + ch, tracking) > maxWidth) {
        lines.push(piece)
        piece = ch
      } else {
        piece += ch
      }
    }
    current = piece
  }
  for (const token of tokens) {
    const next = current ? `${current} ${token}` : token
    if (measureTracked(ctx, next, tracking) <= maxWidth) {
      current = next
    } else {
      if (current) lines.push(current)
      if (measureTracked(ctx, token, tracking) > maxWidth) pushLong(token)
      else current = token
    }
  }
  if (current) lines.push(current)
  return lines.length ? lines : ['']
}

function isCjk(text) {
  return !/\s/.test(text) && /[\u4e00-\u9fff]/.test(text)
}

function fitHeadline(
  ctx,
  text,
  { maxWidth, maxHeight, maxSize, minSize = 4, maxLines = 2, weight = 900, family = SERIF },
) {
  const safeText = String(text || '').trim() || '老街'
  const cjk = isCjk(safeText)
  const check = (size) => {
    const tracking = cjk ? size * 0.03 : 0
    setFont(ctx, weight, size, family)
    if (cjk) {
      for (let count = 1; count <= maxLines; count += 1) {
        if (Array.from(safeText).length < count) break
        const lines = balancedLines(safeText, count)
        const widest = Math.max(...lines.map((line) => measureTracked(ctx, line, tracking)))
        const lineHeight = size * 1.16
        const height = count * lineHeight - size * 0.16
        if (widest <= maxWidth && height <= maxHeight) return { size, lines, lineHeight, height, tracking }
      }
      return null
    }
    const lines = wrapLines(ctx, safeText, maxWidth, tracking)
    const widest = Math.max(...lines.map((line) => measureTracked(ctx, line, tracking)))
    const lineHeight = size * 1.16
    const height = lines.length * lineHeight - size * 0.16
    if (lines.length <= maxLines && widest <= maxWidth && height <= maxHeight) {
      return { size, lines, lineHeight, height, tracking }
    }
    return null
  }

  if (cjk) {
    let single = null
    for (let size = maxSize; size >= minSize; size -= 0.2) {
      const result = check(size)
      if (result && result.lines.length === 1) {
        single = result
        break
      }
    }
    if (single && single.size >= maxSize * 0.68) return single
    for (let size = maxSize; size >= minSize; size -= 0.2) {
      const result = check(size)
      if (result) return result
    }
  } else {
    for (let size = maxSize; size >= minSize; size -= 0.2) {
      const result = check(size)
      if (result) return result
    }
  }

  const size = minSize
  const tracking = cjk ? size * 0.03 : 0
  setFont(ctx, weight, size, family)
  const lines = cjk
    ? balancedLines(safeText, Math.min(maxLines, Array.from(safeText).length))
    : wrapLines(ctx, safeText, maxWidth, tracking)
  const clipped = lines.slice(0, maxLines)
  const lineHeight = size * 1.16
  return { size, lines: clipped, lineHeight, height: clipped.length * lineHeight - size * 0.16, tracking }
}

function drawHeadline(ctx, text, x, yTop, options) {
  const fit = fitHeadline(ctx, text, options)
  const { align = 'left', color = '#1c262b', family = SERIF, weight = 900 } = options
  setFont(ctx, weight, fit.size, family)
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  fit.lines.forEach((line, index) => {
    const baseline = yTop + fit.size * 0.86 + index * fit.lineHeight
    drawTracked(ctx, line, x, baseline, { tracking: fit.tracking, align })
  })
  return fit
}

function drawLabel(
  ctx,
  text,
  x,
  y,
  { size = 2.4, weight = 500, color = '#6f7268', tracking = 0.4, align = 'left', family = SANS } = {},
) {
  setFont(ctx, weight, size, family)
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  return drawTracked(ctx, text, x, y, { tracking, align })
}

function drawRule(ctx, x1, y1, x2, color, width = 0.3) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y1)
  ctx.stroke()
  ctx.restore()
}

function drawPaperTexture(ctx, w, h, palette, seed = 7, density = 1) {
  const count = Math.round(((w * h) / 900) * 34 * density)
  let state = seed
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
  ctx.save()
  for (let i = 0; i < count; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const r = 0.08 + rand() * 0.32
    const light = rand() > 0.52
    ctx.fillStyle = light ? rgba(palette.cream, 0.22 + rand() * 0.2) : rgba(palette.ink, 0.035 + rand() * 0.055)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  // 细纤维：极淡的短线，避免大色块显得像纯色矢量
  const fibers = Math.round(count / 7)
  ctx.lineWidth = 0.12
  for (let i = 0; i < fibers; i += 1) {
    const x = rand() * w
    const y = rand() * h
    const len = 0.8 + rand() * 2.4
    const angle = rand() * Math.PI
    ctx.strokeStyle = rgba(palette.ink, 0.035)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len)
    ctx.stroke()
  }
  ctx.restore()
}

function drawStamp(ctx, x, y, size, palette, label = '墨') {
  ctx.save()
  ctx.fillStyle = palette.accent
  ctx.beginPath()
  const r = size * 0.1
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + size, y, x + size, y + size, r)
  ctx.arcTo(x + size, y + size, x, y + size, r)
  ctx.arcTo(x, y + size, x, y, r)
  ctx.arcTo(x, y, x + size, y, r)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = rgba(palette.cream, 0.55)
  ctx.lineWidth = Math.max(0.15, size * 0.028)
  ctx.strokeRect(x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8)
  setFont(ctx, 900, size * 0.6, SERIF)
  ctx.fillStyle = palette.cream
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + size / 2, y + size * 0.54)
  ctx.restore()
}

function drawArtwork(ctx, artwork, x, y, size, palette, frame = 'offset', filter = 'none') {
  ctx.save()
  const paint = () => {
    if (filter && filter !== 'none') ctx.filter = filter
    ctx.drawImage(artwork, x, y, size, size)
    ctx.filter = 'none'
  }
  if (frame === 'border') {
    const pad = size * 0.055
    ctx.fillStyle = palette.cream
    ctx.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2)
    ctx.strokeStyle = rgba(palette.accent, 0.9)
    ctx.lineWidth = 0.7
    ctx.strokeRect(x - pad, y - pad, size + pad * 2, size + pad * 2)
    paint()
    ctx.strokeStyle = rgba(palette.ink, 0.78)
    ctx.lineWidth = 0.45
    ctx.strokeRect(x, y, size, size)
    ctx.strokeStyle = rgba(palette.ink, 0.34)
    ctx.lineWidth = 0.25
    ctx.strokeRect(x - pad * 0.52, y - pad * 0.52, size + pad * 1.04, size + pad * 1.04)
    ctx.restore()
    return
  }
  if (frame === 'plain') {
    paint()
    ctx.strokeStyle = rgba(palette.ink, 0.85)
    ctx.lineWidth = 0.45
    ctx.strokeRect(x, y, size, size)
    ctx.restore()
    return
  }
  ctx.fillStyle = palette.accent
  ctx.fillRect(x + size * 0.045, y + size * 0.045, size, size)
  paint()
  ctx.strokeStyle = rgba(palette.ink, 0.85)
  ctx.lineWidth = 0.45
  ctx.strokeRect(x, y, size, size)
  ctx.restore()
}

function drawDiamond(ctx, cx, cy, r, color) {
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(cx, cy - r)
  ctx.lineTo(cx + r, cy)
  ctx.lineTo(cx, cy + r)
  ctx.lineTo(cx - r, cy)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function metaOf(info) {
  if (typeof info === 'string') return { key: info, en: '', line: '' }
  return { key: info?.key || '老街', en: info?.en || '', line: info?.line || '' }
}

// 构图微调：以默认锚点为基准，按画芯方形尺寸换算位移、缩放与旋转
function elementTransform(design, key, unit, x, y) {
  const def = LAYOUT_DEFAULTS[key]
  const item = sanitizeLayout(design?.layout)[key]
  const factor = unit * 0.01
  return {
    x: x + (item.x - def.x) * factor,
    y: y + (item.y - def.y) * factor,
    scale: item.scale,
    rotate: ((item.rotate || 0) * Math.PI) / 180,
  }
}

// 按图层层级 z 升序绘制：同层保持原调用顺序
function queueDraw(design, queue, key, run) {
  const z = sanitizeLayout(design?.layout)[key].z
  queue.push({ z, order: queue.length, run })
}

function flushDraws(queue) {
  queue
    .slice()
    .sort((a, b) => a.z - b.z || a.order - b.order)
    .forEach((item) => item.run())
}

function queueElement(ctx, design, queue, key, unit, x, y, fn) {
  queueDraw(design, queue, key, () => drawElement(ctx, design, key, unit, x, y, fn))
}

function drawElement(ctx, design, key, unit, x, y, fn) {
  const t = elementTransform(design, key, unit, x, y)
  ctx.save()
  ctx.translate(t.x - x, t.y - y)
  if (t.rotate || t.scale !== 1) {
    ctx.translate(x, y)
    if (t.rotate) ctx.rotate(t.rotate)
    if (t.scale !== 1) ctx.scale(t.scale, t.scale)
    ctx.translate(-x, -y)
  }
  const result = fn()
  ctx.restore()
  return result
}

function drawSealElement(ctx, design, unit, x, y, size, palette, label) {
  const cx = x + size / 2
  const cy = y + size / 2
  const t = elementTransform(design, 'seal', unit, cx, cy)
  ctx.save()
  ctx.translate(t.x - cx, t.y - cy)
  if (t.rotate || t.scale !== 1) {
    ctx.translate(cx, cy)
    if (t.rotate) ctx.rotate(t.rotate)
    if (t.scale !== 1) ctx.scale(t.scale, t.scale)
    ctx.translate(-cx, -cy)
  }
  drawStamp(ctx, x, y, size, palette, label)
  ctx.restore()
}

function drawPostcard(ctx, card) {
  const { artwork, info, style, palette, design } = card
  const W = 154
  const H = 106
  const meta = metaOf(info)

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, W, H)
  drawPaperTexture(ctx, W, H, palette, 11, 1.4 * design.texture)

  // 左侧：方形画芯 + 错位砖红底块
  const artX = 13
  const artY = 15
  const artSize = 76
  drawArtwork(ctx, artwork, artX, artY, artSize, palette, design.frame, fixFilter(design.fix))

  // 右侧信息栏
  const colX = 98
  const colW = 48
  const colRight = colX + colW

  drawLabel(ctx, '江岸 · 老街纹样志', colX, 12.6, {
    size: 2.35,
    weight: 600,
    color: rgba(palette.ink, 0.72),
    tracking: 0.42,
  })
  drawLabel(ctx, `纹样志 · ${style.cn}`, colRight, 12.6, {
    size: 2.2,
    weight: 700,
    color: palette.accent,
    tracking: 0.18,
    align: 'right',
  })
  drawRule(ctx, colX, 16.2, colRight, rgba(palette.ink, 0.38), 0.3)

  const queue = []
  const titleOpts = {
    maxWidth: colW,
    maxHeight: 21,
    maxSize: 14.2,
    minSize: 5.5,
    maxLines: 2,
    color: palette.ink,
    weight: 900,
  }
  const titleFit = fitHeadline(ctx, meta.key, titleOpts)
  queueElement(ctx, design, queue, 'title', artSize, colX, 19.8, () =>
    drawHeadline(ctx, meta.key, colX, 19.8, titleOpts),
  )

  let cursorY = 19.8 + titleFit.height + 5.3
  if (meta.en) {
    queueElement(ctx, design, queue, 'en', artSize, colX, cursorY, () =>
      drawLabel(ctx, meta.en, colX, cursorY, { size: 2.3, weight: 600, color: palette.accent, tracking: 0.55 }),
    )
    cursorY += 4.9
  }
  if (meta.line) {
    queueElement(ctx, design, queue, 'subtitle', artSize, colX, cursorY + 0.6, () =>
      drawLabel(ctx, meta.line, colX, cursorY + 0.6, { size: 3.3, weight: 500, color: palette.ink, tracking: 0.16 }),
    )
  }

  // 底部印章与品牌 / AI 标识
  if (design.stampOn) {
    queueDraw(design, queue, 'seal', () =>
      drawSealElement(ctx, design, artSize, colX, 79.4, 10.8, palette, design.seal),
    )
  }
  flushDraws(queue)
  const brandX = design.stampOn ? colX + 13.6 : colX
  drawLabel(ctx, '墨以文化 · 街巷纹样', brandX, 84.6, { size: 2.25, weight: 600, color: palette.ink, tracking: 0.2 })
  drawLabel(ctx, 'AI 生成图案 · 单面印刷', brandX, 89.2, {
    size: 1.95,
    weight: 500,
    color: rgba(palette.ink, 0.62),
    tracking: 0.12,
  })

  // 画芯下方小字：风格名，平衡左下留白
  drawLabel(ctx, `${style.cn} · ${style.desc}`, artX, 98.4, {
    size: 1.9,
    weight: 600,
    color: rgba(palette.ink, 0.55),
    tracking: 0.18,
  })
  drawRule(ctx, artX, 95.4, artX + artSize, rgba(palette.ink, 0.28), 0.24)
}

function drawTote(ctx, card) {
  const { artwork, info, style, palette, design } = card
  const W = 310
  const H = 350
  const meta = metaOf(info)

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, W, H)
  drawPaperTexture(ctx, W, H, palette, 23, 1.15 * design.texture)
  // 帆布织纹：极淡的经纬线
  ctx.save()
  ctx.lineWidth = 0.12
  for (let x = 0; x <= W; x += 2.4) {
    ctx.strokeStyle = rgba(palette.ink, x % 4.8 < 2.4 ? 0.018 : 0.032)
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }
  for (let y = 0; y <= H; y += 2.4) {
    ctx.strokeStyle = rgba(palette.ink, y % 4.8 < 2.4 ? 0.018 : 0.028)
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }
  ctx.restore()

  // 双线边框与四角断口
  ctx.save()
  ctx.strokeStyle = rgba(palette.ink, 0.62)
  ctx.lineWidth = 0.55
  ctx.strokeRect(13, 13, W - 26, H - 26)
  ctx.strokeStyle = rgba(palette.ink, 0.34)
  ctx.lineWidth = 0.3
  ctx.strokeRect(15.6, 15.6, W - 31.2, H - 31.2)
  // 四角小方块，像版尾套准标记
  for (const [cx, cy] of [
    [13, 13],
    [W - 13, 13],
    [13, H - 13],
    [W - 13, H - 13],
  ]) {
    ctx.fillStyle = palette.bg
    ctx.fillRect(cx - 2.2, cy - 2.2, 4.4, 4.4)
    drawDiamond(ctx, cx, cy, 1.25, palette.accent)
  }
  ctx.restore()

  // 顶部信息
  const queue = []
  if (design.stampOn) {
    queueDraw(design, queue, 'seal', () =>
      drawSealElement(ctx, design, 186, 24, 23.6, 8, palette, design.seal),
    )
  }
  drawLabel(ctx, '江岸 · 老街纹样志', design.stampOn ? 36 : 24, 29.4, {
    size: 3.3,
    weight: 600,
    color: rgba(palette.ink, 0.72),
    tracking: 0.72,
  })
  drawLabel(ctx, `${style.cn} · ${style.desc}`, 286, 29.2, {
    size: 2.8,
    weight: 600,
    color: palette.accent,
    tracking: 0.3,
    align: 'right',
  })
  drawRule(ctx, 24, 37, 286, rgba(palette.ink, 0.32), 0.3)

  // 中央画芯 186mm
  const artSize = 186
  const artX = (W - artSize) / 2 - 2
  const artY = 47
  drawArtwork(ctx, artwork, artX, artY, artSize, palette, design.frame, fixFilter(design.fix))

  // 标题与文案
  const titleTop = artY + artSize + 9.5
  const titleOpts = {
    maxWidth: 250,
    maxHeight: 33,
    maxSize: 27,
    minSize: 9,
    maxLines: 1,
    color: palette.ink,
    weight: 900,
    align: 'center',
  }
  const titleFit = fitHeadline(ctx, meta.key, titleOpts)
  queueElement(ctx, design, queue, 'title', artSize, W / 2, titleTop, () =>
    drawHeadline(ctx, meta.key, W / 2, titleTop, titleOpts),
  )
  let cursorY = titleTop + titleFit.height + 5.8
  if (meta.en) {
    queueElement(ctx, design, queue, 'en', artSize, W / 2, cursorY, () =>
      drawLabel(ctx, meta.en, W / 2, cursorY, {
        size: 3.6,
        weight: 600,
        color: palette.accent,
        tracking: 1.15,
        align: 'center',
      }),
    )
    cursorY += 6.6
  }
  // 菱形分隔线
  ctx.save()
  ctx.strokeStyle = rgba(palette.ink, 0.34)
  ctx.lineWidth = 0.26
  ctx.beginPath()
  ctx.moveTo(W / 2 - 38, cursorY - 1.1)
  ctx.lineTo(W / 2 - 4, cursorY - 1.1)
  ctx.moveTo(W / 2 + 4, cursorY - 1.1)
  ctx.lineTo(W / 2 + 38, cursorY - 1.1)
  ctx.stroke()
  ctx.restore()
  drawDiamond(ctx, W / 2, cursorY - 1.1, 1.35, palette.accent)

  if (meta.line) {
    queueElement(ctx, design, queue, 'subtitle', artSize, W / 2, cursorY + 7.4, () =>
      drawLabel(ctx, meta.line, W / 2, cursorY + 7.4, {
        size: 4.2,
        weight: 500,
        color: palette.ink,
        tracking: 0.34,
        align: 'center',
      }),
    )
  }
  flushDraws(queue)

  // 底部品牌与 AI 标识
  drawRule(ctx, 24, 316.2, 286, rgba(palette.ink, 0.26), 0.24)
  drawLabel(ctx, `墨以文化 · 街巷纹样`, 24, 323.2, {
    size: 2.9,
    weight: 600,
    color: rgba(palette.ink, 0.8),
    tracking: 0.34,
  })
  drawLabel(ctx, `《${meta.key}》`, W / 2, 323.2, {
    size: 2.9,
    weight: 500,
    color: rgba(palette.ink, 0.55),
    tracking: 0.3,
    align: 'center',
  })
  drawLabel(ctx, 'AI 生成图案 · 300dpi · 单面印刷', 286, 323.2, {
    size: 2.7,
    weight: 500,
    color: rgba(palette.ink, 0.62),
    tracking: 0.2,
    align: 'right',
  })

  // 画芯右下角小字，标明套系
  const code = `${style.cn} · ${style.desc}`
  drawLabel(ctx, code, artX + artSize, artY - 1.6, {
    size: 2.5,
    weight: 600,
    color: rgba(palette.ink, 0.55),
    tracking: 0.2,
    align: 'right',
  })
}

function drawMagnet(ctx, card) {
  const { artwork, info, style, palette, design } = card
  const W = 86
  const H = 66
  const meta = metaOf(info)

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, W, H)
  drawPaperTexture(ctx, W, H, palette, 37, 1.6 * design.texture)

  // 细边框
  ctx.save()
  ctx.strokeStyle = rgba(palette.ink, 0.4)
  ctx.lineWidth = 0.3
  ctx.strokeRect(5.2, 5.2, W - 10.4, H - 10.4)
  ctx.restore()

  const artSize = 36
  const artX = 9
  const artY = 15
  drawArtwork(ctx, artwork, artX, artY, artSize, palette, design.frame, fixFilter(design.fix))

  const colX = 50.2
  const colW = 27.6
  const colRight = colX + colW

  drawLabel(ctx, `纹样 · ${style.cn}`, colX, 11.6, { size: 1.8, weight: 700, color: palette.accent, tracking: 0.12 })
  drawLabel(ctx, '老街纹样志', colRight, 11.6, {
    size: 1.8,
    weight: 600,
    color: rgba(palette.ink, 0.68),
    tracking: 0.26,
    align: 'right',
  })
  drawRule(ctx, colX, 13.5, colRight, rgba(palette.ink, 0.34), 0.22)

  const queue = []
  const titleOpts = {
    maxWidth: colW,
    maxHeight: 17.6,
    maxSize: 8.4,
    minSize: 3.8,
    maxLines: 2,
    color: palette.ink,
    weight: 900,
  }
  const titleFit = fitHeadline(ctx, meta.key, titleOpts)
  queueElement(ctx, design, queue, 'title', artSize, colX, 15.6, () =>
    drawHeadline(ctx, meta.key, colX, 15.6, titleOpts),
  )
  let cursorY = 15.6 + titleFit.height + 3.9
  if (meta.en) {
    queueElement(ctx, design, queue, 'en', artSize, colX, cursorY, () =>
      drawLabel(ctx, meta.en, colX, cursorY, { size: 1.62, weight: 600, color: palette.accent, tracking: 0.32 }),
    )
    cursorY += 3.4
  }
  if (meta.line) {
    queueElement(ctx, design, queue, 'subtitle', artSize, colX, cursorY, () =>
      drawLabel(ctx, meta.line, colX, cursorY, {
        size: 1.9,
        weight: 500,
        color: rgba(palette.ink, 0.8),
        tracking: 0.08,
      }),
    )
  }

  if (design.stampOn) {
    queueDraw(design, queue, 'seal', () =>
      drawSealElement(ctx, design, artSize, colX, 46.4, 6.6, palette, design.seal),
    )
  }
  flushDraws(queue)
  const stampX = design.stampOn ? colX + 8.1 : colX
  drawLabel(ctx, '墨以文化', stampX, 49.7, { size: 1.72, weight: 600, color: palette.ink, tracking: 0.1 })
  drawLabel(ctx, 'AI 生成图案', stampX, 52.9, {
    size: 1.5,
    weight: 500,
    color: rgba(palette.ink, 0.62),
    tracking: 0.08,
  })

  drawLabel(ctx, style.cn, artX, 58.4, { size: 1.85, weight: 600, color: rgba(palette.ink, 0.62), tracking: 0.2 })
  drawLabel(ctx, '80 × 60 mm', artX + artSize, 58.4, {
    size: 1.62,
    weight: 500,
    color: rgba(palette.ink, 0.5),
    tracking: 0.14,
    align: 'right',
  })
}

export function renderProductCanvas({ artwork, info, styleKey, productKey, scale, design }) {
  const product = PRODUCT_BY_KEY[productKey] || PRODUCT_BY_KEY.postcard
  const style = STYLE_BY_KEY[styleKey] || STYLE_BY_KEY.woodcut
  const resolved = sanitizeDesign(styleKey, design)
  const { printW, printH, pxW, pxH } = {
    printW: product.trim.w + product.bleed * 2,
    printH: product.trim.h + product.bleed * 2,
    pxW: Math.round(((product.trim.w + product.bleed * 2) / 25.4) * product.dpi),
    pxH: Math.round(((product.trim.h + product.bleed * 2) / 25.4) * product.dpi),
  }
  const canvas = document.createElement('canvas')
  canvas.width = scale ? Math.round(printW * scale) : pxW
  canvas.height = scale ? Math.round(printH * scale) : pxH
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const factor = scale || pxW / printW
  ctx.setTransform(factor, 0, 0, factor, 0, 0)

  const card = {
    artwork,
    info: designMeta(info, resolved),
    style,
    palette: resolved.palette,
    design: resolved,
  }
  if (productKey === 'tote') drawTote(ctx, card)
  else if (productKey === 'magnet') drawMagnet(ctx, card)
  else drawPostcard(ctx, card)

  return canvas
}

export function renderPatternCardCanvas({ artwork, info, styleKey, width = 1200, design }) {
  const style = STYLE_BY_KEY[styleKey] || STYLE_BY_KEY.woodcut
  const resolved = sanitizeDesign(styleKey, design)
  const palette = resolved.palette
  const meta = metaOf(designMeta(info, resolved))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = width
  const ctx = canvas.getContext('2d')
  const s = width / 100
  ctx.setTransform(s, 0, 0, s, 0, 0)

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, 100, 100)
  drawPaperTexture(ctx, 100, 100, palette, 53, 1 * resolved.texture)

  const margin = 6
  ctx.save()
  ctx.shadowColor = 'rgba(20, 25, 24, 0.22)'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 1.4
  ctx.fillStyle = palette.cream
  ctx.fillRect(margin, margin, 100 - margin * 2, 100 - margin * 2)
  ctx.restore()
  ctx.filter = fixFilter(resolved.fix)
  ctx.drawImage(artwork, margin + 2.2, margin + 2.2, 100 - margin * 2 - 4.4, 100 - margin * 2 - 4.4)
  ctx.filter = 'none'
  ctx.strokeStyle = rgba(palette.ink, 0.5)
  ctx.lineWidth = 0.35
  ctx.strokeRect(margin + 2.2, margin + 2.2, 100 - margin * 2 - 4.4, 100 - margin * 2 - 4.4)

  ctx.fillStyle = rgba(palette.ink, 0.86)
  ctx.beginPath()
  ctx.roundRect(5, 88.4, 42, 6.4, 1)
  ctx.fill()
  drawLabel(ctx, 'AI 生成 · 墨以街巷纹样', 8, 92.9, { size: 2.5, weight: 600, color: palette.cream, tracking: 0.18 })

  ctx.fillStyle = rgba(palette.cream, 0.94)
  ctx.beginPath()
  ctx.roundRect(62, 88.4, 33, 6.4, 1)
  ctx.fill()
  drawLabel(ctx, `《${meta.key}》${style.cn}`, 95, 92.9, {
    size: 2.5,
    weight: 600,
    color: palette.ink,
    tracking: 0.1,
    align: 'right',
  })
  return canvas
}
