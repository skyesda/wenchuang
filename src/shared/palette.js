// 参考图取色：全部在浏览器本机完成，不读取网络、不上传图片。
// 思路：把像素量化成若干主色，再按「底色 / 主色 / 强调色 / 辅助色 / 留白」五个版式角色映射，
// 并对主色与底色的对比度做下限约束，保证取出的配色直接可用于稿面文字与线条。

const WHITE = { r: 255, g: 255, b: 255 }
const BLACK = { r: 0, g: 0, b: 0 }

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function rgbToHex({ r, g, b }) {
  const to2 = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')
  return `#${to2(r)}${to2(g)}${to2(b)}`.toUpperCase()
}

export function hexToRgb(hex) {
  const text = String(hex || '').replace('#', '')
  const full =
    text.length === 3
      ? text
          .split('')
          .map((c) => c + c)
          .join('')
      : text.padEnd(6, '0')
  const num = Number.parseInt(full.slice(0, 6), 16) || 0
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 }
}

function mixRgb(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  }
}

function linearize(channel) {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance({ r, g, b }) {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

export function contrastRatio(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function saturation({ r, g, b }) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return max === 0 ? 0 : (max - min) / max
}

function distance(a, b) {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2)
}

function ensureContrast(fg, bg, min) {
  const bgLum = luminance(bg)
  const toward = bgLum > 0.38 ? BLACK : WHITE
  let out = { ...fg }
  let guard = 0
  while (contrastRatio(out, bg) < min && guard < 10) {
    out = mixRgb(out, toward, 0.22)
    guard += 1
  }
  return out
}

/**
 * 从 RGBA 像素数组提取主色并映射为五色版式配色。
 * @param {Uint8ClampedArray|Uint8Array} data 像素数据（RGBA 顺序）
 * @returns {{ palette: {bg:string,ink:string,accent:string,soft:string,cream:string}, swatches: string[] } | null}
 */
export function extractPaletteFromPixels(data) {
  if (!data || data.length < 4) return null

  // 1. 4bit/通道分桶统计，记录每个桶的真实均值与像素数
  const buckets = new Map()
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.count += 1
      bucket.r += r
      bucket.g += g
      bucket.b += b
    } else {
      buckets.set(key, { count: 1, r, g, b })
    }
  }
  if (!buckets.size) return null

  const raw = [...buckets.values()]
    .map((bucket) => ({
      count: bucket.count,
      r: bucket.r / bucket.count,
      g: bucket.g / bucket.count,
      b: bucket.b / bucket.count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 96)

  // 2. 合并相近颜色，保留足够多可区分的主色（含面积较小但鲜亮的强调色）
  const merged = []
  for (const color of raw) {
    const hit = merged.find((item) => distance(item, color) < 42)
    if (!hit) {
      merged.push({ ...color })
      continue
    }
    const total = hit.count + color.count
    hit.r = (hit.r * hit.count + color.r * color.count) / total
    hit.g = (hit.g * hit.count + color.g * color.count) / total
    hit.b = (hit.b * hit.count + color.b * color.count) / total
    hit.count = total
  }
  merged.sort((a, b) => b.count - a.count)
  const candidates = merged.slice(0, 8).map((item) => ({
    r: item.r,
    g: item.g,
    b: item.b,
    count: item.count,
    lum: luminance(item),
    sat: saturation(item),
  }))
  if (!candidates.length) return null

  // 3. 映射为版式角色
  const lightest = candidates.reduce((best, item) => (item.lum > best.lum ? item : best), candidates[0])
  const darkest = candidates.reduce((best, item) => (item.lum < best.lum ? item : best), candidates[0])

  const lightCandidate = candidates.filter((item) => item.lum >= 0.42).sort((a, b) => b.count - a.count)[0]
  const bg = lightCandidate || lightest

  // 主色：浅底取最深色并压暗，深底取最亮色并提亮，保证与底色对比 ≥ 5.5
  const inkBase = luminance(bg) > 0.38 ? darkest : lightest
  const ink = ensureContrast(inkBase, bg, 5.5)

  // 留白：始终是偏亮的卡纸色，并与底色保持轻微区分
  let cream = lightest.lum >= 0.86 ? { ...lightest } : mixRgb(lightest, WHITE, 0.55)
  if (distance(cream, bg) < 22) cream = mixRgb(cream, WHITE, 0.4)

  // 强调色 / 辅助色：从剩余主色里按「饱和 × 频次 × 对比」挑选
  const usedByInk = [bg, inkBase]
  const remaining = candidates.filter((item) => usedByInk.every((ref) => distance(item, ref) >= 34))
  const scored = remaining
    .map((item) => ({
      item,
      score: (0.35 + item.sat) * Math.pow(item.count, 0.3) * Math.min(2.4, contrastRatio(item, bg)),
    }))
    .sort((a, b) => b.score - a.score)

  const accentBase = scored[0]?.item || mixRgb(inkBase, bg, 0.35)
  const accent = ensureContrast(accentBase, bg, 2.4)
  const softBase =
    scored
      .map((entry) => entry.item)
      .find((item) => distance(item, accentBase) >= 38 && distance(item, bg) >= 34 && distance(item, inkBase) >= 34) ||
    candidates.find(
      (item) => distance(item, accentBase) >= 30 && distance(item, bg) >= 30 && distance(item, inkBase) >= 30,
    ) ||
    mixRgb(accentBase, bg, 0.42)

  const palette = {
    bg: rgbToHex(bg),
    ink: rgbToHex(ink),
    accent: rgbToHex(accent),
    soft: rgbToHex(softBase),
    cream: rgbToHex(cream),
  }
  return {
    palette,
    swatches: [palette.bg, palette.ink, palette.accent, palette.soft, palette.cream],
  }
}
