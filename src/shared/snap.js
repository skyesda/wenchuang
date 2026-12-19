// 拖拽吸附：纯函数实现，供画布舞台与单元测试共用。
// 坐标统一采用 0–100 的构图坐标系（与 studio.js 的 layout 一致）。
import { LAYOUT_DEFAULTS, sanitizeLayout } from './studio.js'

export const SNAP_DEFAULTS = { threshold: 1.5, grid: 0, min: 6, max: 94 }

function clampTo(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function snapAxis(value, targets, threshold, grid, min, max) {
  let best = null
  for (const target of targets) {
    if (!Number.isFinite(target)) continue
    const diff = Math.abs(value - target)
    if (diff <= threshold && (!best || diff < best.diff)) {
      best = { value: target, diff, source: 'guide' }
    }
  }
  if (grid > 0) {
    const rounded = Math.round(value / grid) * grid
    const diff = Math.abs(value - rounded)
    if (diff <= threshold && (!best || diff < best.diff)) {
      best = { value: clampTo(rounded, min, max), diff, source: 'grid' }
    }
  }
  return best
}

/**
 * 计算拖拽中的吸附结果。
 * @param {object} input { x, y, xs, ys, threshold, grid, min, max }
 * @returns {{x:number,y:number,snappedX:boolean,snappedY:boolean,guides:Array<{axis:'x'|'y',value:number,source:string}>}}
 */
export function computeSnap({
  x,
  y,
  xs = [],
  ys = [],
  threshold = SNAP_DEFAULTS.threshold,
  grid = SNAP_DEFAULTS.grid,
  min = SNAP_DEFAULTS.min,
  max = SNAP_DEFAULTS.max,
} = {}) {
  const safeX = Number.isFinite(Number(x)) ? Number(x) : 50
  const safeY = Number.isFinite(Number(y)) ? Number(y) : 50
  const snapX = snapAxis(safeX, xs, threshold, grid, min, max)
  const snapY = snapAxis(safeY, ys, threshold, grid, min, max)
  const outX = Math.round(clampTo(snapX ? snapX.value : safeX, min, max) * 10) / 10
  const outY = Math.round(clampTo(snapY ? snapY.value : safeY, min, max) * 10) / 10
  const guides = []
  if (snapX) guides.push({ axis: 'x', value: outX, source: snapX.source })
  if (snapY) guides.push({ axis: 'y', value: outY, source: snapY.source })
  return { x: outX, y: outY, snappedX: Boolean(snapX), snappedY: Boolean(snapY), guides }
}

/**
 * 根据画布中心、其他元素位置与默认锚点生成吸附目标线。
 */
export function buildSnapTargets(layout, excludeKey = '', { anchors = true } = {}) {
  const xs = [50]
  const ys = [50]
  const clean = sanitizeLayout(layout)
  for (const key of Object.keys(clean)) {
    if (key === excludeKey) continue
    xs.push(clean[key].x)
    ys.push(clean[key].y)
  }
  if (anchors) {
    for (const key of Object.keys(LAYOUT_DEFAULTS)) {
      if (key === excludeKey) continue
      xs.push(LAYOUT_DEFAULTS[key].x)
      ys.push(LAYOUT_DEFAULTS[key].y)
    }
    xs.push(25, 75)
    ys.push(25, 75)
  }
  return { xs: [...new Set(xs)], ys: [...new Set(ys)] }
}

/**
 * 元素拖拽边界校验：考虑缩放后仍把元素中心限制在安全区内。
 */
export function clampElementPosition(x, y, { scale = 1, min = SNAP_DEFAULTS.min, max = SNAP_DEFAULTS.max } = {}) {
  const margin = Math.max(0, (Math.max(0.6, Math.min(1.8, scale)) - 1) * 6)
  const lo = Math.min(50, min + margin)
  const hi = Math.max(50, max - margin)
  return {
    x: Math.round(clampTo(Number.isFinite(Number(x)) ? Number(x) : 50, lo, hi) * 10) / 10,
    y: Math.round(clampTo(Number.isFinite(Number(y)) ? Number(y) : 50, lo, hi) * 10) / 10,
  }
}
