// 深度 AI 辅助调整：排版优化、对齐校准、尺寸自适应、风格统一、瑕疵修复。
// 所有本地规划函数均为纯函数，可直接单测；联网时由组件调用对话模型并对返回 JSON 严格校验。
import {
  FIX_DEFAULTS,
  LAYOUT_DEFAULTS,
  LAYOUT_FIELDS,
  STYLES,
  STYLE_BY_KEY,
  defaultDesign,
  sanitizeDesign,
  sanitizeLayout,
} from './studio.js'

export const ASSIST_ACTIONS = [
  { key: 'layout', label: '排版优化', hint: '均衡文字与印章位置，适配当前主题' },
  { key: 'align', label: '对齐校准', hint: '统一中轴与等间距，贴齐安全边' },
  { key: 'adaptive', label: '尺寸自适应', hint: '按文案长度自动调整各级字号' },
  { key: 'style', label: '风格统一', hint: '统一画框、纸纹、印章与画质参数' },
  { key: 'repair', label: '瑕疵修复', hint: '分析底图对比度、饱和度与噪点并自动修正' },
]

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function round2(value) {
  return Math.round(value * 100) / 100
}

function textLen(value) {
  return Array.from(String(value || '').trim()).length
}

function baseOf(styleKey, design) {
  return sanitizeDesign(styleKey, design)
}

function optLayout(styleKey, design, info) {
  const base = baseOf(styleKey, design)
  const titleText = base.title || info?.key || '老街'
  const enText = base.en || info?.en || ''
  const subText = base.subtitle || info?.line || ''
  const titleScale = round2(clamp(1.18 - textLen(titleText) * 0.035, 0.78, 1.12))
  const enScale = enText ? round2(clamp(1.08 - Math.max(0, textLen(enText) - 10) * 0.014, 0.72, 1.08)) : 1
  const subScale = subText ? round2(clamp(1.1 - Math.max(0, textLen(subText) - 12) * 0.022, 0.75, 1.1)) : 1
  const titleY = 74
  const enY = round1(Math.min(94, titleY + 7.2 * titleScale))
  const subY = round1(Math.min(94, enY + (enText ? 6.2 : 5.4)))
  const layout = sanitizeLayout({
    title: { x: 50, y: titleY, scale: titleScale, z: LAYOUT_DEFAULTS.title.z },
    en: { x: 50, y: enY, scale: enScale, z: LAYOUT_DEFAULTS.en.z },
    subtitle: { x: 50, y: subY, scale: subScale, z: LAYOUT_DEFAULTS.subtitle.z },
    seal: { x: 88, y: 12, scale: 1, rotate: 0, z: LAYOUT_DEFAULTS.seal.z },
  })
  return {
    next: sanitizeDesign(styleKey, { ...base, layout }),
    summary: '已重排三行文字的中轴与行距，并把印章归位到右上角。',
  }
}

function alignLayout(styleKey, design) {
  const base = baseOf(styleKey, design)
  const src = base.layout
  const startY = round1(clamp(src.title.y, 66, 78))
  const gap = round1(clamp((92 - startY) / 2, 5.2, 7.6))
  const sealSideX = src.seal.x >= 50 ? 88 : 12
  const sealSideY = src.seal.y <= 50 ? 12 : 88
  const layout = sanitizeLayout({
    title: { ...src.title, x: 50, y: startY },
    en: { ...src.en, x: 50, y: round1(Math.min(92, startY + gap)) },
    subtitle: { ...src.subtitle, x: 50, y: round1(Math.min(94, startY + gap * 2)) },
    seal: { ...src.seal, x: sealSideX, y: sealSideY },
  })
  return {
    next: sanitizeDesign(styleKey, { ...base, layout }),
    summary: '已把三行文字校准到中轴并按等间距排布，印章贴齐安全边。',
  }
}

function adaptiveSizes(styleKey, design, info) {
  const base = baseOf(styleKey, design)
  const titleText = base.title || info?.key || '老街'
  const enText = base.en || info?.en || ''
  const subText = base.subtitle || info?.line || ''
  const titleScale = round2(clamp(1.25 - textLen(titleText) * 0.04, 0.72, 1.25))
  const enScale = enText ? round2(clamp(1.16 - Math.max(0, textLen(enText) - 8) * 0.016, 0.68, 1.16)) : 1
  const subScale = subText ? round2(clamp(1.18 - Math.max(0, textLen(subText) - 10) * 0.025, 0.7, 1.18)) : 1
  const src = base.layout
  const titleY = round1(clamp(src.title.y, 58, 80))
  const enY = round1(clamp(Math.max(src.en.y, titleY + 6.4 * titleScale), 6, 92))
  const subY = round1(clamp(Math.max(src.subtitle.y, enY + 5.4 * enScale), 6, 94))
  const layout = sanitizeLayout({
    title: { ...src.title, y: titleY, scale: titleScale },
    en: { ...src.en, y: enY, scale: enScale },
    subtitle: { ...src.subtitle, y: subY, scale: subScale },
    seal: { ...src.seal, scale: round2(clamp(src.seal.scale, 0.85, 1.15)) },
  })
  return {
    next: sanitizeDesign(styleKey, { ...base, layout }),
    summary: '已按各级文案长度自适应调整字号，并同步拉开行距避免重叠。',
  }
}

function unifyStyle(styleKey, design) {
  const base = baseOf(styleKey, design)
  const style = STYLE_BY_KEY[styleKey] || STYLES[0]
  const layout = sanitizeLayout(base.layout)
  for (const { key } of LAYOUT_FIELDS) {
    layout[key].z = LAYOUT_DEFAULTS[key].z
  }
  const next = sanitizeDesign(styleKey, {
    ...base,
    palette: { ...style.palette, ...base.palette },
    frame: 'offset',
    texture: 1,
    stampOn: true,
    fix: { contrast: 1.04, saturate: 1.02, smooth: 0.12 },
    layout,
  })
  return {
    next,
    summary: '已统一画框、纸纹、印章开关与画质参数，并规范图层顺序。',
  }
}

/**
 * 纯像素分析：输入 RGBA 数组，输出亮度、对比度、饱和度与噪点指标（0–1 量级）。
 */
export function analyzePixels(pixels, width, height) {
  const total = Math.max(0, Math.floor(width) * Math.floor(height))
  if (!pixels || !pixels.length || !total) {
    return { luminance: 0, contrast: 0, saturation: 0, noise: 0, width: width || 0, height: height || 0 }
  }
  const step = Math.max(1, Math.floor(total / 40000))
  let sumL = 0
  let sumL2 = 0
  let sumS = 0
  let count = 0
  for (let index = 0; index < total; index += step) {
    const p = index * 4
    const r = pixels[p] || 0
    const g = pixels[p + 1] || 0
    const b = pixels[p + 2] || 0
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const sat = max === 0 ? 0 : (max - min) / max
    sumL += lum
    sumL2 += lum * lum
    sumS += sat
    count += 1
  }
  const meanL = count ? sumL / count : 0
  const variance = count ? Math.max(0, sumL2 / count - meanL * meanL) : 0
  const contrast = Math.sqrt(variance)
  const saturation = count ? sumS / count : 0
  let noiseSum = 0
  let noiseCount = 0
  const w = Math.floor(width)
  for (let index = 0; index + 1 < total; index += step) {
    if ((index + 1) % w === 0) continue
    const p = index * 4
    const q = (index + 1) * 4
    const l1 = (0.299 * (pixels[p] || 0) + 0.587 * (pixels[p + 1] || 0) + 0.114 * (pixels[p + 2] || 0)) / 255
    const l2 = (0.299 * (pixels[q] || 0) + 0.587 * (pixels[q + 1] || 0) + 0.114 * (pixels[q + 2] || 0)) / 255
    noiseSum += Math.abs(l1 - l2)
    noiseCount += 1
  }
  const noise = noiseCount ? noiseSum / noiseCount : 0
  return {
    luminance: round2(meanL),
    contrast: round2(contrast),
    saturation: round2(saturation),
    noise: round2(noise),
    width: Math.floor(width),
    height: Math.floor(height),
  }
}

/**
 * 根据图像统计与元素状态生成瑕疵修复方案。
 */
export function repairFromStats(styleKey, design, stats = {}) {
  const base = baseOf(styleKey, design)
  const fix = { ...base.fix }
  const notes = []
  const contrast = Number(stats?.contrast)
  const saturation = Number(stats?.saturation)
  const noise = Number(stats?.noise)
  const luminance = Number(stats?.luminance)
  if (Number.isFinite(contrast)) {
    if (contrast > 0 && contrast < 0.24) {
      fix.contrast = 1.16
      notes.push('底图对比度偏低，已提升对比度')
    } else if (contrast > 0.46) {
      fix.contrast = 0.92
      notes.push('底图对比度过强，已柔化反差')
    }
  }
  if (Number.isFinite(saturation)) {
    if (saturation > 0 && saturation < 0.22) {
      fix.saturate = 1.18
      notes.push('底图饱和度偏低，已增强色彩')
    } else if (saturation > 0.7) {
      fix.saturate = 0.9
      notes.push('底图色彩过艳，已降低饱和度')
    }
  }
  if (Number.isFinite(noise) && noise > 0.16) {
    fix.smooth = noise > 0.28 ? 0.5 : 0.25
    notes.push('底图噪点偏多，已做轻度柔化')
  }
  if (Number.isFinite(luminance) && luminance > 0 && luminance < 0.2) {
    fix.contrast = Math.max(fix.contrast, 1.1)
    notes.push('底图偏暗，已提高反差')
  }
  const src = base.layout
  const layout = {}
  let moved = false
  for (const key of Object.keys(src)) {
    const item = { ...src[key] }
    const nx = clamp(item.x, 6, 94)
    const ny = clamp(item.y, 6, 94)
    if (nx !== item.x || ny !== item.y) moved = true
    item.x = nx
    item.y = ny
    if (!Number.isInteger(item.z) || item.z < 1 || item.z > 10) {
      item.z = LAYOUT_DEFAULTS[key].z
      moved = true
    }
    layout[key] = item
  }
  if (moved) notes.push('已把越界或层级异常的元素拉回安全区')
  if (!notes.length) notes.push('未发现明显瑕疵，已保持当前画面。')
  return {
    next: sanitizeDesign(styleKey, { ...base, layout: sanitizeLayout(layout), fix }),
    summary: notes.join('；'),
  }
}

/**
 * 本地规划入口：五个智能调整动作的统一调度。
 */
export function planAssist(action, styleKey, design, { info = {}, stats = null } = {}) {
  if (action === 'layout') return optLayout(styleKey, design, info)
  if (action === 'align') return alignLayout(styleKey, design)
  if (action === 'adaptive') return adaptiveSizes(styleKey, design, info)
  if (action === 'style') return unifyStyle(styleKey, design)
  if (action === 'repair') return repairFromStats(styleKey, design, stats || {})
  return null
}

/**
 * 严格解析对话模型返回：必须是纯 JSON 对象，且包含白名单字段的 patch。
 */
export function parseAssistReply(text) {
  if (typeof text !== 'string') return null
  const raw = text.trim()
  if (!raw || raw[0] !== '{' || raw[raw.length - 1] !== '}') return null
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  if (!data.patch || typeof data.patch !== 'object' || Array.isArray(data.patch)) return null
  const allowed = ['title', 'en', 'subtitle', 'seal', 'frame', 'texture', 'stampOn', 'palette', 'layout', 'fix']
  const patch = {}
  for (const key of allowed) {
    if (key in data.patch) patch[key] = data.patch[key]
  }
  if (!Object.keys(patch).length) return null
  const summary = typeof data.summary === 'string' ? data.summary.trim().slice(0, 200) : ''
  return { summary, patch }
}

/**
 * 把模型返回的局部 patch 合并进当前设计并统一清洗校验。
 */
export function applyAssistPatch(styleKey, design, patch) {
  const base = baseOf(styleKey, design)
  const src = patch && typeof patch === 'object' ? patch : {}
  const merged = { ...base }
  for (const key of ['title', 'en', 'subtitle', 'seal', 'frame', 'texture', 'stampOn']) {
    if (key in src) merged[key] = src[key]
  }
  if (src.palette && typeof src.palette === 'object') {
    merged.palette = { ...base.palette, ...src.palette }
  }
  if (src.layout && typeof src.layout === 'object') {
    const layout = {}
    for (const { key } of LAYOUT_FIELDS) {
      const prev = base.layout[key]
      const patchItem = src.layout[key] && typeof src.layout[key] === 'object' ? src.layout[key] : {}
      layout[key] = { ...prev, ...patchItem }
    }
    merged.layout = layout
  }
  if (src.fix && typeof src.fix === 'object') {
    merged.fix = { ...base.fix, ...src.fix }
  }
  return sanitizeDesign(styleKey, merged)
}

/**
 * 生成变更说明，供 AI 调整日志展示。
 */
export function describeAssistChanges(before, after) {
  const a = sanitizeDesign('woodcut', before)
  const b = sanitizeDesign('woodcut', after)
  if (JSON.stringify(a) === JSON.stringify(b)) return '已确认当前画面无需调整。'
  const parts = []
  for (const field of [
    ['title', '主标题'],
    ['en', '英文名'],
    ['subtitle', '副标题'],
    ['seal', '印章文字'],
  ]) {
    if (a[field[0]] !== b[field[0]]) parts.push(`更新${field[1]}`)
  }
  if (a.frame !== b.frame) parts.push('调整画框')
  if (a.texture !== b.texture) parts.push('调整纸纹')
  if (a.stampOn !== b.stampOn) parts.push(b.stampOn ? '显示印章' : '隐藏印章')
  if (JSON.stringify(a.palette) !== JSON.stringify(b.palette)) parts.push('校准配色')
  if (JSON.stringify(a.fix) !== JSON.stringify(b.fix)) parts.push('校准画质')
  for (const { key, label } of LAYOUT_FIELDS) {
    const x = a.layout[key]
    const y = b.layout[key]
    if (x.x !== y.x || x.y !== y.y) parts.push(`移动${label}`)
    if (x.scale !== y.scale) parts.push(`缩放${label}`)
    if (x.z !== y.z) parts.push(`调整${label}层级`)
  }
  if (!parts.length) return '已应用智能调整。'
  return `已完成：${parts.join('、')}。`
}

export function defaultAssistStats() {
  return { luminance: 0.5, contrast: 0.3, saturation: 0.45, noise: 0.05 }
}

export function assistFix(fix) {
  return { ...FIX_DEFAULTS, ...(fix || {}) }
}

export function assistSchemaHint() {
  return '只输出 JSON：{"summary":"一句话说明","patch":{"layout":{"title":{"x":50,"y":74,"scale":1,"z":3},"en":{},"subtitle":{},"seal":{"x":88,"y":12,"scale":1,"rotate":0,"z":4}},"palette":{},"fix":{"contrast":1,"saturate":1,"smooth":0},"frame":"offset|border|plain","texture":0-2,"stampOn":true,"title":"","en":"","subtitle":"","seal":""}}，不要输出解释或代码块。'
}

export function assistBaseDesign(styleKey) {
  return defaultDesign(styleKey)
}
