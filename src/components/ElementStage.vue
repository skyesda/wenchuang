<script setup>
// 可编辑元素舞台：基于 Fabric.js（MIT）把标题、英文名、副标题、印章做成可直接拖动/缩放/旋转的对象。
// 画布坐标统一使用 0–100 的构图百分比，与渲染器、导出与样机共享同一套坐标。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Canvas, FabricText, Group, IText, Rect } from 'fabric'
import { LAYOUT_DEFAULTS, fixFilter, sanitizeLayout } from '../shared/studio.js'
import { buildSnapTargets, clampElementPosition, computeSnap } from '../shared/snap.js'

const props = defineProps({
  artwork: { type: String, default: '' },
  info: { type: Object, default: () => ({}) },
  design: { type: Object, required: true },
})
const emit = defineEmits(['update-layout', 'update-text', 'select'])

const SERIF = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', 'SimSun', serif"
const SANS = "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Hiragino Sans GB', sans-serif"
const SNAP_THRESHOLD = 1.5
const SNAP_GRID = 5
const KEYS = ['title', 'en', 'subtitle', 'seal']

const wrap = ref(null)
const canvasEl = ref(null)
const boxSize = ref(360)
const activeKey = ref('title')
const guides = ref([])

let canvas = null
let resizeObserver = null
let size = 0
let syncing = false
const objects = {}

const palette = computed(() => props.design?.palette || {})
const layout = computed(() => sanitizeLayout(props.design?.layout))
const bgFilter = computed(() => {
  const filter = fixFilter(props.design?.fix)
  return filter === 'none' ? 'none' : filter
})

function round(value, digits = 1) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function clamp(raw, min, max) {
  return Math.min(max, Math.max(min, raw))
}

function textOf(key) {
  if (key === 'title') return props.design?.title || props.info?.key || '老街'
  if (key === 'en') return props.design?.en || props.info?.en || 'OLD STREET'
  if (key === 'subtitle') return props.design?.subtitle || props.info?.line || ''
  return props.design?.seal || '墨'
}

function controlStyle(extra = {}) {
  return {
    cornerColor: '#b4472f',
    cornerStrokeColor: '#fffaf0',
    borderColor: '#b4472f',
    cornerSize: 11,
    transparentCorners: false,
    borderScaleFactor: 1.3,
    padding: 5,
    ...extra,
  }
}

function createText(key, text, baseSize, fill, family, weight) {
  const unit = size / 100
  const obj = new IText(text, {
    originX: 'center',
    originY: 'center',
    left: 0,
    top: 0,
    fontSize: baseSize * unit,
    fill,
    fontFamily: family,
    fontWeight: weight,
    textAlign: 'center',
    editable: true,
    cursorColor: '#b4472f',
    ...controlStyle(),
    lockScalingFlip: true,
  })
  obj.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  obj.set('elKey', key)
  obj.set('elBase', baseSize)
  return obj
}

function createSeal() {
  const unit = size / 100
  const sealSize = 12 * unit
  const rect = new Rect({
    width: sealSize,
    height: sealSize,
    fill: palette.value.accent,
    rx: sealSize * 0.1,
    ry: sealSize * 0.1,
    originX: 'center',
    originY: 'center',
    left: 0,
    top: 0,
    stroke: 'rgba(248, 243, 232, 0.55)',
    strokeWidth: Math.max(1, sealSize * 0.03),
  })
  const label = new FabricText(textOf('seal'), {
    fontSize: sealSize * 0.58,
    fill: palette.value.cream,
    fontFamily: SERIF,
    fontWeight: 900,
    originX: 'center',
    originY: 'center',
    left: 0,
    top: 0,
  })
  const group = new Group([rect, label], {
    originX: 'center',
    originY: 'center',
    left: 0,
    top: 0,
    subTargetCheck: false,
    ...controlStyle(),
  })
  group.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
  group.set('elKey', 'seal')
  group.set('elRect', rect)
  group.set('elLabel', label)
  return group
}

function createObjects() {
  for (const key of Object.keys(objects)) delete objects[key]
  objects.title = createText('title', textOf('title'), 9.5, palette.value.ink, SERIF, 900)
  objects.en = createText('en', textOf('en'), 3.2, palette.value.accent, SANS, 700)
  objects.subtitle = createText('subtitle', textOf('subtitle'), 3.9, palette.value.ink, SANS, 500)
  objects.seal = createSeal()
  for (const key of KEYS) canvas.add(objects[key])
}

function applyText(obj, key) {
  if (!obj) return
  if (key === 'seal') {
    const label = obj.elLabel
    const wants = textOf('seal')
    if (label && label.text !== wants) label.set('text', wants)
    return
  }
  if (obj.isEditing) return
  const wants = textOf(key)
  if (obj.text !== wants) obj.set('text', wants)
}

function syncObject(key, obj) {
  const unit = size / 100
  const conf = layout.value[key] || LAYOUT_DEFAULTS[key]
  if (key === 'seal') {
    const label = obj.elLabel
    if (label) {
      label.set({ fill: palette.value.cream })
      const wants = textOf('seal')
      if (label.text !== wants) label.set('text', wants)
    }
    if (obj.elRect) obj.elRect.set('fill', palette.value.accent)
  } else {
    obj.set('fill', key === 'en' ? palette.value.accent : palette.value.ink)
    applyText(obj, key)
  }
  obj.set({
    left: conf.x * unit,
    top: conf.y * unit,
    scaleX: conf.scale,
    scaleY: conf.scale,
    angle: key === 'seal' ? conf.rotate || 0 : 0,
  })
  obj.setCoords()
}

function applyLayerOrder() {
  if (!canvas) return
  const conf = layout.value
  const desired = KEYS.slice().sort((a, b) => {
    const za = conf[a]?.z ?? LAYOUT_DEFAULTS[a].z
    const zb = conf[b]?.z ?? LAYOUT_DEFAULTS[b].z
    if (za !== zb) return za - zb
    return KEYS.indexOf(a) - KEYS.indexOf(b)
  })
  desired.forEach((key, index) => canvas.moveObjectTo(objects[key], index))
}

function syncAll() {
  if (!canvas || !size) return
  syncing = true
  try {
    for (const key of KEYS) syncObject(key, objects[key])
    applyLayerOrder()
    canvas.requestRenderAll()
  } finally {
    syncing = false
  }
}

function rebuild() {
  if (!canvas) return
  const selected = canvas.getActiveObject()
  const selectedKey = selected?.elKey || ''
  syncing = true
  try {
    canvas.clear()
    createObjects()
    for (const key of KEYS) syncObject(key, objects[key])
    applyLayerOrder()
    if (selectedKey && objects[selectedKey]) canvas.setActiveObject(objects[selectedKey])
    canvas.requestRenderAll()
  } finally {
    syncing = false
  }
}

function hideGuides() {
  if (guides.value.length) guides.value = []
}

function onMoving(event) {
  const obj = event?.target
  if (!obj || syncing) return
  const key = obj.elKey
  if (!key) return
  const unit = size / 100
  const scale = (obj.scaleX + obj.scaleY) / 2 || 1
  const bound = clampElementPosition(obj.left / unit, obj.top / unit, { scale })
  const targets = buildSnapTargets(props.design?.layout, key)
  const snapped = computeSnap({
    x: bound.x,
    y: bound.y,
    xs: targets.xs,
    ys: targets.ys,
    threshold: SNAP_THRESHOLD,
    grid: SNAP_GRID,
  })
  const finalPos = clampElementPosition(snapped.x, snapped.y, { scale })
  obj.set({ left: finalPos.x * unit, top: finalPos.y * unit })
  const nextGuides = []
  if (snapped.snappedX) nextGuides.push({ axis: 'x', value: finalPos.x })
  if (snapped.snappedY) nextGuides.push({ axis: 'y', value: finalPos.y })
  guides.value = nextGuides
  obj.setCoords()
}

function onModified(event) {
  const obj = event?.target
  hideGuides()
  if (!obj || syncing) return
  const key = obj.elKey
  if (!key) return
  const unit = size / 100
  const rawScale = round(clamp((obj.scaleX + obj.scaleY) / 2, 0.6, 1.8), 2)
  const pos = clampElementPosition(obj.left / unit, obj.top / unit, { scale: rawScale })
  const patch = { x: pos.x, y: pos.y, scale: rawScale }
  if (key === 'seal') patch.rotate = Math.round(clamp(obj.angle || 0, -45, 45))
  emit('update-layout', { key, patch })
  // 回写清洗后的坐标，避免越界或旋转后残留
  const conf = { x: pos.x, y: pos.y, scale: rawScale, rotate: patch.rotate || 0 }
  obj.set({
    left: conf.x * unit,
    top: conf.y * unit,
    scaleX: conf.scale,
    scaleY: conf.scale,
    angle: key === 'seal' ? conf.rotate : 0,
  })
  obj.setCoords()
  canvas.requestRenderAll()
}

function onSelection(event) {
  const obj = event?.selected?.[0] || canvas?.getActiveObject()
  if (obj?.elKey) {
    activeKey.value = obj.elKey
    emit('select', obj.elKey)
  }
}

function onSelectionCleared() {
  hideGuides()
}

function onTextChanged(event) {
  const obj = event?.target
  if (!obj?.elKey || syncing) return
  const value = String(obj.text ?? '')
  emit('update-text', { key: obj.elKey, value })
}

function bindCanvasEvents() {
  canvas.on('object:moving', onMoving)
  canvas.on('object:modified', onModified)
  canvas.on('selection:created', onSelection)
  canvas.on('selection:updated', onSelection)
  canvas.on('selection:cleared', onSelectionCleared)
  canvas.on('text:changed', onTextChanged)
}

function measure() {
  if (!wrap.value) return 0
  const width = wrap.value.clientWidth || 360
  return Math.max(240, Math.min(520, Math.floor(width)))
}

function setup() {
  const next = measure()
  if (!next) return
  boxSize.value = next
  if (!canvas) {
    size = next
    canvas = new Canvas(canvasEl.value, {
      width: size,
      height: size,
      selection: true,
      preserveObjectStacking: true,
      stopContextMenu: true,
      fireRightClick: false,
      backgroundColor: undefined,
    })
    bindCanvasEvents()
    createObjects()
    syncAll()
    return
  }
  if (next === size) {
    syncAll()
    return
  }
  size = next
  canvas.setDimensions({ width: size, height: size })
  rebuild()
}

function selectElement(key) {
  if (!canvas || !objects[key]) return
  activeKey.value = key
  canvas.setActiveObject(objects[key])
  canvas.requestRenderAll()
}

function clearSelection() {
  if (!canvas) return
  canvas.discardActiveObject()
  hideGuides()
  canvas.requestRenderAll()
}

function refresh() {
  syncAll()
}

function onWindowKeydown(event) {
  if (event.defaultPrevented) return
  const target = event.target
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
  if (event.key === 'Escape') {
    clearSelection()
    return
  }
  const moves = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  const move = moves[event.key]
  if (!move) return
  const active = canvas?.getActiveObject()
  if (!active?.elKey || active.isEditing) return
  if (event.ctrlKey || event.metaKey || event.altKey) return
  event.preventDefault()
  const key = active.elKey
  const step = event.shiftKey ? 5 : 1
  const conf = layout.value[key]
  const pos = clampElementPosition(conf.x + move[0] * step, conf.y + move[1] * step, { scale: conf.scale })
  emit('update-layout', { key, patch: { x: pos.x, y: pos.y }, merge: 'nudge' })
}

defineExpose({ selectElement, clearSelection, refresh })

const designSig = computed(() =>
  JSON.stringify([
    props.design?.palette,
    props.design?.title,
    props.design?.en,
    props.design?.subtitle,
    props.design?.seal,
    props.design?.layout,
    props.info?.key,
    props.info?.en,
    props.info?.line,
  ]),
)

watch(designSig, () => {
  if (!canvas) return
  // 若选中的对象正在输入文字，只同步其他对象，避免打断输入
  const editing = canvas.getActiveObject()?.isEditing
  if (editing) {
    for (const key of KEYS) {
      if (key !== canvas.getActiveObject()?.elKey) syncObject(key, objects[key])
    }
    applyLayerOrder()
    canvas.requestRenderAll()
    return
  }
  syncAll()
})

onMounted(() => {
  setup()
  window.addEventListener('keydown', onWindowKeydown)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(setup)
    })
    resizeObserver.observe(wrap.value)
  } else {
    window.addEventListener('resize', setup)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeydown)
  if (resizeObserver) resizeObserver.disconnect()
  window.removeEventListener('resize', setup)
  if (canvas) {
    canvas.dispose()
    canvas = null
  }
  for (const key of Object.keys(objects)) delete objects[key]
})
</script>

<template>
  <div ref="wrap" class="element-wrap">
    <div class="element-stage" :style="{ width: `${boxSize}px`, height: `${boxSize}px` }">
      <img
        v-if="artwork"
        class="element-bg"
        :src="artwork"
        alt="图案底图"
        draggable="false"
        :style="{ filter: bgFilter }"
      />
      <canvas ref="canvasEl" class="element-canvas" aria-label="可编辑元素画布：拖动、缩放或旋转文字与印章"></canvas>
      <div
        v-for="(guide, index) in guides"
        :key="`${guide.axis}-${index}`"
        class="snap-guide"
        :class="`axis-${guide.axis}`"
        :style="
          guide.axis === 'x'
            ? { left: `${guide.value}%`, top: '0', height: '100%' }
            : { top: `${guide.value}%`, left: '0' }
        "
        aria-hidden="true"
      ></div>
    </div>
  </div>
</template>

<style scoped>
.element-wrap {
  width: 100%;
  display: flex;
  justify-content: center;
}

.element-stage {
  position: relative;
  flex: 0 0 auto;
  background: var(--canvas-bg);
  box-shadow:
    0 2px 4px var(--shadow),
    0 18px 40px -18px var(--shadow-strong);
  overflow: hidden;
  border-radius: 2px;
  touch-action: none;
}

.element-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
  transition: filter 0.18s ease;
}

.element-canvas {
  position: absolute;
  inset: 0;
}

.snap-guide {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  background: rgba(180, 71, 47, 0.85);
  box-shadow: 0 0 0 1px rgba(251, 245, 231, 0.55);
}

.snap-guide.axis-x {
  width: 1px;
}

.snap-guide.axis-y {
  height: 1px;
}
</style>
