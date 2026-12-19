<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  DESIGN_FRAMES,
  PALETTE_FIELDS,
  PALETTE_PRESETS,
  PRODUCTS,
  STYLES,
  STYLE_BY_KEY,
  TEXTURE_RANGE,
  LAYOUT_FIELDS,
  defaultDesign,
  defaultLayout,
  designHasChanges,
  designSignature,
  layoutHasChanges,
  mergeLayoutPatch,
  sanitizeDesign,
} from '../shared/studio.js'
import { extractPaletteFromPixels } from '../shared/palette.js'
import { triggerDownload } from '../render/export.js'
import { servicePayload } from '../shared/settings.js'
import { createHistory } from '../shared/history.js'
import {
  WORKBENCH_PRESETS,
  WORKBENCH_SECTIONS,
  addWorkbenchScheme,
  applyWorkbenchScheme,
  cloneWorkbenchLayout,
  defaultWorkbenchLayout,
  loadWorkbenchState,
  removeWorkbenchScheme,
  sanitizeWorkbenchLayout,
  saveWorkbenchState,
} from '../shared/workbench.js'
import {
  ASSIST_ACTIONS,
  analyzePixels,
  applyAssistPatch,
  assistSchemaHint,
  describeAssistChanges,
  parseAssistReply,
  planAssist,
} from '../shared/assist.js'
import ElementStage from './ElementStage.vue'

const props = defineProps({
  project: { type: Object, default: null },
  activeStyle: { type: String, default: 'woodcut' },
  previews: { type: Object, default: () => ({}) },
  generation: {
    type: Object,
    default: () => ({ active: false, message: '', currentKey: '', doneCount: 0 }),
  },
  downloading: { type: String, default: '' },
  settings: { type: Object, default: () => null },
})
const emit = defineEmits([
  'select-style',
  'regenerate-all',
  'regenerate-set',
  'restore-version',
  'retry-set',
  'download-pattern',
  'update-design',
  'reset-design',
  'sync-design-all',
  'notify',
  'go-products',
  'go-create',
])

const viewport = ref('art')
const zoom = ref(1)
const lightbox = ref({ open: false, src: '', title: '' })
const draft = reactive({ title: '', en: '', subtitle: '', seal: '', promptNote: '' })
const packInput = ref(null)
const refInput = ref(null)
const refPicking = ref(false)
const refResult = ref(null)
const stageRef = ref(null)
const selectedEl = ref('title')
const aiCopy = reactive({ open: false, busy: false, instruction: '' })
const layoutChanged = computed(() => layoutHasChanges(activeDesign.value.layout))

function nudgeElement(dx, dy) {
  const key = selectedEl.value
  const conf = activeDesign.value.layout[key]
  const layout = JSON.parse(JSON.stringify(activeDesign.value.layout))
  layout[key] = {
    ...conf,
    x: Math.round(Math.min(94, Math.max(6, conf.x + dx)) * 10) / 10,
    y: Math.round(Math.min(94, Math.max(6, conf.y + dy)) * 10) / 10,
  }
  updatePatch({ layout }, { mergeKey: `nudge:${key}` })
}

function setElementScale(value) {
  const key = selectedEl.value
  const layout = JSON.parse(JSON.stringify(activeDesign.value.layout))
  layout[key] = { ...layout[key], scale: value }
  updatePatch({ layout }, { mergeKey: `scale:${key}` })
}

function setSealRotate(value) {
  const layout = JSON.parse(JSON.stringify(activeDesign.value.layout))
  layout.seal = { ...layout.seal, rotate: value }
  updatePatch({ layout }, { mergeKey: 'seal-rotate' })
}

function resetLayout() {
  updatePatch({ layout: defaultLayout() })
  notify('元素位置已复位。')
}

const info = computed(() => props.project?.info || {})
const sets = computed(() => props.project?.sets || [])
const order = computed(() =>
  STYLES.map(
    (style) => sets.value.find((set) => set.key === style.key) || { key: style.key, status: 'waiting', artwork: '' },
  ),
)
const activeSet = computed(() => sets.value.find((set) => set.key === props.activeStyle) || null)
const activeDef = computed(() => STYLE_BY_KEY[props.activeStyle] || STYLES[0])
const activeDesign = computed(() => sanitizeDesign(props.activeStyle, activeSet.value?.design))
const readyCount = computed(() => sets.value.filter((set) => set.artwork).length)
const isGenerating = computed(() => props.generation?.active)
const customized = computed(() => designHasChanges(props.activeStyle, activeDesign.value))

const metaLine = computed(() => [info.value.region, info.value.era].filter(Boolean).join(' · '))

const viewportOptions = computed(() => [
  { key: 'art', label: '图案原图', hint: '带「AI 生成」标识的原始图' },
  ...PRODUCTS.map((product) => ({
    key: product.key,
    label: product.name,
    hint: `成品尺寸 ${product.trim.w}×${product.trim.h}mm`,
  })),
])
const activeProduct = computed(() => PRODUCTS.find((product) => product.key === viewport.value) || null)

const previewKey = computed(() => `${props.activeStyle}:${viewport.value}`)
const stageSrc = computed(() => {
  if (viewport.value === 'art') return activeSet.value?.artwork || ''
  // 商品排版稿只展示真实排版稿，不用方形原图回退，避免画幅错乱
  return props.previews?.[previewKey.value] || ''
})
const stageIsFallback = computed(
  () => viewport.value !== 'art' && Boolean(activeSet.value?.artwork) && !props.previews?.[previewKey.value],
)
const stageCaption = computed(() => {
  if (!activeSet.value?.artwork) return ''
  if (viewport.value === 'art') return `${activeDef.value.cn} · AI 生成图案原图`
  return `${activeDef.value.cn} · ${activeProduct.value?.name || ''}排版稿`
})

function statusText(set) {
  if (props.generation?.active && props.generation.currentKey === set.key)
    return props.generation.message || '正在生成…'
  if (set.status === 'waiting') return '排队中'
  if (set.status === 'pending') return '正在生成…'
  if (set.status === 'error') return '生成失败'
  if (set.artwork) return '已就绪'
  return '待生成'
}

function setHasChanges(set) {
  return Boolean(set?.artwork) && designHasChanges(set.key, set.design)
}

function syncDrafts() {
  const design = activeDesign.value
  draft.title = design.title
  draft.en = design.en
  draft.subtitle = design.subtitle
  draft.seal = design.seal
  draft.promptNote = design.promptNote
}

watch(() => props.activeStyle, syncDrafts, { immediate: true })
watch(() => props.project?.info?.key, syncDrafts)
watch(() => activeSet.value?.artwork, syncDrafts)
watch(
  () => activeSet.value?.design,
  () => {
    // 输入过程中不覆盖本地草稿，失焦时再回填清洗后的值
    const el = document.activeElement
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
    syncDrafts()
  },
  { deep: true },
)

/* ---------- 撤销 / 重做（按风格分别维护历史栈） ---------- */
const historyMap = new Map()
const histState = reactive({ canUndo: false, canRedo: false })

function historyFor(styleKey) {
  if (!historyMap.has(styleKey)) historyMap.set(styleKey, createHistory({ limit: 60 }))
  return historyMap.get(styleKey)
}

function syncHistoryState() {
  const h = historyFor(props.activeStyle)
  histState.canUndo = h.canUndo()
  histState.canRedo = h.canRedo()
}

const currentSignature = computed(() => designSignature(props.activeStyle, activeDesign.value))
watch(
  currentSignature,
  (signature) => {
    const h = historyFor(props.activeStyle)
    if (h.size() === 0 || h.current() !== signature) h.reset(signature)
    syncHistoryState()
  },
  { immediate: true },
)

function mergePatchDesign(base, patch) {
  const src = patch && typeof patch === 'object' ? patch : {}
  return sanitizeDesign(props.activeStyle, {
    ...base,
    ...src,
    palette: { ...base.palette, ...(src.palette || {}) },
    layout: mergeLayoutPatch(base.layout, src.layout),
    fix: { ...base.fix, ...(src.fix || {}) },
  })
}

function updatePatch(patch, options = {}) {
  const styleKey = props.activeStyle
  const beforeSig = designSignature(styleKey, activeDesign.value)
  const afterSig = designSignature(styleKey, mergePatchDesign(activeDesign.value, patch))
  if (afterSig === beforeSig) {
    syncHistoryState()
    return
  }
  const h = historyFor(styleKey)
  if (h.size() === 0 || h.current() !== beforeSig) h.reset(beforeSig)
  h.push(afterSig, { mergeKey: options.mergeKey || '', time: Date.now() })
  emit('update-design', patch)
  syncHistoryState()
}

function applyHistorySnapshot(snapshot) {
  let parsed
  try {
    parsed = JSON.parse(snapshot)
  } catch {
    return false
  }
  const clean = sanitizeDesign(props.activeStyle, parsed)
  emit('update-design', clean)
  nextTick(() => {
    syncDrafts()
    stageRef.value?.refresh?.()
  })
  return true
}

function undo() {
  const h = historyFor(props.activeStyle)
  const snapshot = h.undo()
  if (snapshot === null) {
    syncHistoryState()
    return
  }
  clearRefResult()
  if (applyHistorySnapshot(snapshot)) {
    syncHistoryState()
    notify('已撤销上一步调整。')
  }
}

function redo() {
  const h = historyFor(props.activeStyle)
  const snapshot = h.redo()
  if (snapshot === null) {
    syncHistoryState()
    return
  }
  clearRefResult()
  if (applyHistorySnapshot(snapshot)) {
    syncHistoryState()
    notify('已重做该步调整。')
  }
}

function onDraftInput(key) {
  updatePatch({ [key]: draft[key] }, { mergeKey: `text:${key}` })
}

function onDraftBlur(key) {
  draft[key] = activeDesign.value[key]
}

function setColor(fieldKey, value) {
  updatePatch({ palette: { ...activeDesign.value.palette, [fieldKey]: value } }, { mergeKey: `color:${fieldKey}` })
}

function onHexChange(fieldKey, event) {
  const current = activeDesign.value.palette[fieldKey]
  let raw = String(event.target.value || '').trim()
  if (raw && !raw.startsWith('#')) raw = `#${raw}`
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    raw = `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`
  }
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
    setColor(fieldKey, raw.toUpperCase())
  } else {
    event.target.value = current
  }
}

function applyPreset(preset) {
  clearRefResult()
  updatePatch({ palette: { ...preset.palette } })
}

function paletteMatches(preset) {
  const palette = activeDesign.value.palette
  return Object.keys(preset.palette).every((key) => palette[key] === preset.palette[key].toUpperCase())
}

function resetPalette() {
  clearRefResult()
  updatePatch({ palette: { ...activeDef.value.palette } })
}

function isDefaultPalette() {
  return paletteMatches({ palette: activeDef.value.palette })
}

function toggleStamp() {
  updatePatch({ stampOn: !activeDesign.value.stampOn })
}

function handleResetDesign() {
  clearRefResult()
  if (activeSet.value) updatePatch(defaultDesign(props.activeStyle))
  emit('reset-design')
  nextTick(syncDrafts)
}

function notify(text, err = false) {
  emit('notify', text, err)
}

/* ---------- 参考图取色（仅本机读取，不上传） ---------- */
function clearRefResult() {
  if (refResult.value?.previewUrl) URL.revokeObjectURL(refResult.value.previewUrl)
  refResult.value = null
}

function pickRefImage() {
  if (refPicking.value) return
  refInput.value?.click()
}

function loadRefImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image-decode'))
    img.src = url
  })
}

async function onRefChange(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!/^image\//i.test(file.type || '')) {
    notify('请选择 JPG、PNG 或 WebP 图片。', true)
    return
  }
  if (file.size > 15 * 1024 * 1024) {
    notify('图片超过 15MB，请换一张小一点的。', true)
    return
  }
  refPicking.value = true
  let objectUrl = ''
  try {
    objectUrl = URL.createObjectURL(file)
    const img = await loadRefImage(objectUrl)
    const sw = img.naturalWidth || img.width || 1
    const sh = img.naturalHeight || img.height || 1
    const scale = Math.min(1, 128 / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw * scale))
    canvas.height = Math.max(1, Math.round(sh * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    canvas.width = 0
    canvas.height = 0
    const extracted = extractPaletteFromPixels(pixels)
    if (!extracted) {
      URL.revokeObjectURL(objectUrl)
      notify('这张图里没找到可用颜色，请换一张试试。', true)
      return
    }
    clearRefResult()
    const prevPalette = { ...activeDesign.value.palette }
    refResult.value = { previewUrl: objectUrl, palette: extracted.palette, prevPalette }
    objectUrl = ''
    updatePatch({ palette: { ...extracted.palette } })
    notify('已提取 5 个颜色并应用，可继续微调或撤回。')
  } catch {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    notify('图片读取失败，请换一张 JPG 或 PNG 图片。', true)
  } finally {
    refPicking.value = false
  }
}

function undoRefPalette() {
  const prev = refResult.value?.prevPalette
  if (!prev) return
  updatePatch({ palette: { ...prev } })
  clearRefResult()
  notify('已撤回，恢复取色前的配色。')
}

/* ---------- 风格包导出 / 导入 ---------- */
function exportStylePack() {
  try {
    const design = sanitizeDesign(props.activeStyle, activeDesign.value)
    const pack = {
      schemaVersion: 1,
      kind: 'saig-style-pack',
      app: '老街文创图案设计助手',
      styleKey: props.activeStyle,
      styleName: activeDef.value.cn,
      exportedAt: new Date().toISOString(),
      design,
    }
    const slug = info.value.slug && info.value.slug !== 'custom' ? info.value.slug : 'laojie'
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json;charset=utf-8' })
    triggerDownload(blob, `${slug}_${props.activeStyle}_风格包.json`)
    notify('已开始下载风格包，可导入其他主题或发给同事复用。')
  } catch {
    notify('风格包导出失败，请重试。', true)
  }
}

function pickStylePack() {
  packInput.value?.click()
}

async function onPackChange(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (file.size > 64 * 1024) {
    notify('文件太大（应小于 64KB），请确认是否选对了文件。', true)
    return
  }
  try {
    const text = await file.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      notify('无法读取这个文件，请选择由本工具导出的风格包。', true)
      return
    }
    const source =
      data && typeof data === 'object' ? (data.design && typeof data.design === 'object' ? data.design : data) : null
    const keys = ['palette', 'frame', 'texture', 'title', 'en', 'subtitle', 'seal', 'stampOn', 'promptNote']
    if (!source || !keys.some((key) => key in source)) {
      notify('风格包内容不完整，请重新导出后再试。', true)
      return
    }
    const next = sanitizeDesign(props.activeStyle, source)
    clearRefResult()
    updatePatch(next)
    notify(`已把风格包应用到「${activeDef.value.cn}」，可点「同步到三套」统一整套方案。`)
  } catch {
    notify('导入失败，请重试。', true)
  }
}

function stepZoom(delta) {
  zoom.value = Math.min(2, Math.max(0.5, Math.round((zoom.value + delta) * 10) / 10))
}

function resetZoom() {
  zoom.value = 1
}

function openLightbox() {
  if (!activeSet.value?.artwork) return
  lightbox.value = {
    open: true,
    src: activeSet.value.artwork,
    title: `${info.value.key || '老街'} · ${activeDef.value.cn}图案原图`,
  }
}

function closeLightbox() {
  lightbox.value = { open: false, src: '', title: '' }
}

function canRegenerate() {
  return !isGenerating.value
}

function onKeydown(event) {
  if (event.key === 'Escape' && lightbox.value.open) {
    closeLightbox()
    return
  }
  const target = event.target
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
  const mod = event.ctrlKey || event.metaKey
  if (!mod) {
    // 商品排版稿视图下也可用方向键微调当前选中元素
    if (viewport.value === 'art' || event.altKey) return
    const step = event.shiftKey ? 5 : 1
    const delta = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key]
    if (!delta) return
    event.preventDefault()
    nudgeElement(delta[0], delta[1])
    return
  }
  const key = String(event.key || '').toLowerCase()
  if (key === 'z' && !event.shiftKey) {
    event.preventDefault()
    undo()
  } else if ((key === 'z' && event.shiftKey) || key === 'y') {
    event.preventDefault()
    redo()
  }
}

/* ---------- 可编辑元素（Fabric 舞台回写坐标与文字） ---------- */
function handleLayoutUpdate({ key, patch, merge }) {
  const layout = JSON.parse(JSON.stringify(activeDesign.value.layout))
  layout[key] = { ...layout[key], ...patch }
  updatePatch({ layout }, { mergeKey: merge ? `${merge}:${key}` : '' })
}

function handleTextUpdate({ key, value }) {
  if (key !== 'title' && key !== 'en' && key !== 'subtitle') return
  draft[key] = value
  updatePatch({ [key]: value }, { mergeKey: `text:${key}` })
}

function selectElement(key) {
  selectedEl.value = key
  stageRef.value?.selectElement(key)
}

function onStageSelect(key) {
  selectedEl.value = key
}

/* ---------- AI 文案助手（调用右上角配置的对话模型） ---------- */
function parseAiCopy(text) {
  const raw = String(text || '').trim()
  const match = raw.match(/\{[\s\S]*\}/)
  let data = null
  try {
    data = JSON.parse(match ? match[0] : raw)
  } catch {
    // 返回内容不是合法 JSON 时按失败处理
  }
  if (!data || typeof data !== 'object') return null
  const pick = (value) => (typeof value === 'string' ? value.trim() : '')
  const title = pick(data.title || data['主标题'])
  const en = pick(data.en || data.english || data['英文名'])
  const subtitle = pick(data.subtitle || data['副标题'])
  if (!title && !en && !subtitle) return null
  return { title, en, subtitle }
}

async function generateAiCopy() {
  if (aiCopy.busy) return
  const style = activeDef.value
  if (!props.settings) {
    notify('对话模型未就绪，请先在右上角「配置」中填写。', true)
    return
  }
  aiCopy.busy = true
  try {
    const res = await fetch('/api/design/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: servicePayload(props.settings, 'chat'),
        messages: [
          {
            role: 'system',
            content:
              '你是老街文创图案的文案助手。根据主题和风格，为图案稿面写三行文字：主标题（不超过 12 个汉字，可直接用主题名）、英文名（大写英文，不超过 26 个字符）、副标题（不超过 26 个汉字，点出建筑或街巷特色）。只输出 JSON：{"title":"","en":"","subtitle":""}，不要解释。',
          },
          {
            role: 'user',
            content: `主题：${info.value.key || '老街'}；地区与年代：${metaLine.value || '武汉江岸'}；风格：${style.cn}（${style.desc}）；建筑细节：${props.project?.note || '无'}；补充要求：${aiCopy.instruction.trim() || '无'}`,
          },
        ],
      }),
    })
    let data = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (!res.ok) throw new Error(data?.error || '文案生成失败')
    const parsed = parseAiCopy(data?.content)
    if (!parsed) throw new Error('模型返回的文案格式不对，请重试')
    const patch = {}
    if (parsed.title) patch.title = parsed.title
    if (parsed.en) patch.en = parsed.en
    if (parsed.subtitle) patch.subtitle = parsed.subtitle
    updatePatch(patch)
    if (patch.title) draft.title = parsed.title
    if (patch.en) draft.en = parsed.en.toUpperCase()
    if (patch.subtitle) draft.subtitle = parsed.subtitle
    // 同步回填到画布
    nextTick(() => stageRef.value?.selectElement(selectedEl.value))
    notify('已生成文案并填入稿面，可继续微调。')
  } catch (error) {
    notify(error?.message || '文案生成失败，请稍后在右上角「配置」中检查对话模型。', true)
  } finally {
    aiCopy.busy = false
  }
}

/* ---------- 图层顺序 ---------- */
const layerItems = computed(() => {
  const layout = activeDesign.value.layout
  const keys = LAYOUT_FIELDS.map((field) => field.key)
  const front = keys.slice().sort((a, b) => {
    const za = layout[a].z ?? 1
    const zb = layout[b].z ?? 1
    if (za !== zb) return zb - za
    return keys.indexOf(b) - keys.indexOf(a)
  })
  return front.map((key, index) => ({
    key,
    label: LAYOUT_FIELDS.find((field) => field.key === key)?.label || key,
    z: layout[key].z,
    canUp: index > 0,
    canDown: index < front.length - 1,
    isTop: index === 0,
    isBottom: index === front.length - 1,
  }))
})

function moveLayer(key, action) {
  const layout = JSON.parse(JSON.stringify(activeDesign.value.layout))
  const keys = LAYOUT_FIELDS.map((field) => field.key)
  const stack = keys
    .slice()
    .sort((a, b) => (layout[a].z ?? 1) - (layout[b].z ?? 1) || keys.indexOf(a) - keys.indexOf(b))
  const index = stack.indexOf(key)
  if (index < 0) return
  if (action === 'up') {
    if (index < stack.length - 1) [stack[index], stack[index + 1]] = [stack[index + 1], stack[index]]
  } else if (action === 'down') {
    if (index > 0) [stack[index], stack[index - 1]] = [stack[index - 1], stack[index]]
  } else if (action === 'top') {
    stack.splice(index, 1)
    stack.push(key)
  } else if (action === 'bottom') {
    stack.splice(index, 1)
    stack.unshift(key)
  } else {
    return
  }
  stack.forEach((item, orderIndex) => {
    layout[item].z = orderIndex + 1
  })
  updatePatch({ layout })
}

/* ---------- 工作台布局方案 ---------- */
const wbOpen = ref(false)
const wbName = ref('')
const wbState = reactive(loadWorkbenchState())
const wbLayout = computed(() => sanitizeWorkbenchLayout(wbState.active))
const wbPanels = computed(() => wbLayout.value.panels)
const wbSectionState = computed(() => wbLayout.value.sections)
const wbPanelMeta = [
  { key: 'rail', label: '风格栏' },
  { key: 'stage', label: '画布' },
  { key: 'inspector', label: '属性面板' },
]
const wbSectionMeta = computed(() => {
  const map = new Map(WORKBENCH_SECTIONS.map((section) => [section.key, section]))
  return wbSectionState.value.order.map((key) => map.get(key)).filter(Boolean)
})

function persistWorkbench() {
  saveWorkbenchState({ active: wbState.active, schemes: wbState.schemes })
}

function applyWorkbenchLayout(next) {
  wbState.active = sanitizeWorkbenchLayout(next)
  persistWorkbench()
}

function updateWorkbench(mutator) {
  const next = cloneWorkbenchLayout(wbState.active)
  mutator(next)
  applyWorkbenchLayout(next)
}

function applyWbPreset(preset) {
  applyWorkbenchLayout(preset.layout)
  notify(`已切换工作台布局：${preset.name}。`)
}

function toggleWbPanel(key, visible) {
  updateWorkbench((layout) => {
    layout.panels[key].visible = Boolean(visible)
  })
}

function setWbPanelSide(key, side) {
  if (key === 'stage') return
  updateWorkbench((layout) => {
    layout.panels[key].side = side === 'left' ? 'left' : 'right'
  })
}

function wbSectionOn(key) {
  return !wbSectionState.value.hidden.includes(key)
}

function toggleWbSection(key, visible) {
  updateWorkbench((layout) => {
    if (visible) {
      layout.sections.hidden = layout.sections.hidden.filter((item) => item !== key)
    } else if (!layout.sections.hidden.includes(key)) {
      layout.sections.hidden.push(key)
    }
  })
}

function moveWbSection(key, direction) {
  updateWorkbench((layout) => {
    const list = layout.sections.order
    const index = list.indexOf(key)
    const target = index + direction
    if (index < 0 || target < 0 || target >= list.length) return
    const [item] = list.splice(index, 1)
    list.splice(target, 0, item)
  })
}

function saveWbScheme() {
  const name = wbName.value.trim()
  if (!name) {
    notify('请先输入布局方案名称。', true)
    return
  }
  const next = addWorkbenchScheme({ active: wbState.active, schemes: wbState.schemes }, name, wbState.active)
  if (!next) return
  wbState.schemes = next.schemes
  wbName.value = ''
  persistWorkbench()
  notify(`已保存布局方案「${name}」。`)
}

function applyWbScheme(scheme) {
  const next = applyWorkbenchScheme({ active: wbState.active, schemes: wbState.schemes }, scheme.id)
  if (!next) return
  wbState.active = sanitizeWorkbenchLayout(next.active)
  persistWorkbench()
  notify(`已应用布局方案「${scheme.name}」。`)
}

function deleteWbScheme(scheme) {
  const next = removeWorkbenchScheme({ active: wbState.active, schemes: wbState.schemes }, scheme.id)
  if (!next) return
  wbState.schemes = next.schemes
  persistWorkbench()
  notify(`已删除布局方案「${scheme.name}」。`)
}

function resetWbLayout() {
  applyWorkbenchLayout(defaultWorkbenchLayout())
  notify('已恢复默认工作台布局。')
}

const wbSideCode = computed(() => {
  const panels = wbPanels.value
  return `${panels.rail.side === 'left' ? 'l' : 'r'}${panels.inspector.side === 'left' ? 'l' : 'r'}`
})

const wbGridClass = computed(() => {
  const panels = wbPanels.value
  const hasRail = panels.rail.visible
  const hasStage = panels.stage.visible
  const hasInsp = panels.inspector.visible
  if (hasStage && hasRail && hasInsp) return `cols-3 arr-${wbSideCode.value}`
  if (hasStage && hasRail) return `cols-2-rail${panels.rail.side === 'right' ? ' rail-right' : ''}`
  if (hasStage && hasInsp) return `cols-2-insp${panels.inspector.side === 'left' ? ' insp-left' : ''}`
  if (hasRail && hasInsp)
    return `cols-2-panels${panels.rail.side === 'right' && panels.inspector.side === 'left' ? ' arr-rl' : ''}`
  return 'cols-1'
})

const wbPanelOrder = computed(() => {
  const panels = wbPanels.value
  const hasRail = panels.rail.visible
  const hasStage = panels.stage.visible
  const hasInsp = panels.inspector.visible
  const order = { rail: 1, stage: 2, inspector: 3 }
  if (hasStage && hasRail && hasInsp) {
    const code = wbSideCode.value
    if (code === 'rl') return { inspector: 1, stage: 2, rail: 3 }
    if (code === 'll') return { rail: 1, inspector: 2, stage: 3 }
    if (code === 'rr') return { stage: 1, rail: 2, inspector: 3 }
    return { rail: 1, stage: 2, inspector: 3 }
  }
  if (hasStage && hasRail) {
    return panels.rail.side === 'left' ? { rail: 1, stage: 2, inspector: 3 } : { stage: 1, rail: 2, inspector: 3 }
  }
  if (hasStage && hasInsp) {
    return panels.inspector.side === 'left' ? { inspector: 1, stage: 2, rail: 3 } : { stage: 1, inspector: 2, rail: 3 }
  }
  if (hasRail && hasInsp) {
    return panels.rail.side === 'left' ? { rail: 1, inspector: 2, stage: 3 } : { inspector: 1, rail: 2, stage: 3 }
  }
  return order
})

const wbNoPanels = computed(
  () => !wbPanels.value.rail.visible && !wbPanels.value.stage.visible && !wbPanels.value.inspector.visible,
)

function wbSectionStyle(key) {
  const index = wbSectionState.value.order.indexOf(key)
  return { order: index < 0 ? 0 : index + 1 }
}

/* ---------- AI 智能调整 ---------- */
const assist = reactive({ busy: false, busyAction: '', log: [] })

function pushAssistLog(text, level = 'ok') {
  assist.log.unshift({ text, level, time: Date.now() })
  if (assist.log.length > 6) assist.log.length = 6
}

async function analyzeArtworkPixels(src) {
  if (!src) return null
  try {
    const img = await loadRefImage(src)
    const width = 96
    const height = 96
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height).data
    canvas.width = 0
    canvas.height = 0
    return analyzePixels(pixels, width, height)
  } catch {
    return null
  }
}

async function requestAssistFromModel(action, stats) {
  if (!props.settings) return null
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    const style = activeDef.value
    const res = await fetch('/api/design/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        service: servicePayload(props.settings, 'chat'),
        messages: [
          {
            role: 'system',
            content: `你是老街文创图案工作台的排版与画质助手。当前动作：${action.label}（${action.hint}）。请基于当前设计给出尽量克制、可读性优先的调整。${assistSchemaHint()}`,
          },
          {
            role: 'user',
            content: JSON.stringify({
              action: action.key,
              actionLabel: action.label,
              theme: info.value.key || '',
              style: style.cn,
              design: activeDesign.value,
              info: { key: info.value.key || '', en: info.value.en || '', line: info.value.line || '' },
              stats: stats || null,
            }),
          },
        ],
      }),
    })
    let data = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (!res.ok) return null
    return parseAssistReply(data?.content)
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

async function runAssist(action) {
  if (!action || assist.busy || !ASSIST_ACTIONS.some((item) => item.key === action.key)) return
  assist.busy = true
  assist.busyAction = action.key
  try {
    const before = activeDesign.value
    let stats = null
    if (action.key === 'repair' && activeSet.value?.artwork) {
      stats = await analyzeArtworkPixels(activeSet.value.artwork)
    }
    let next = null
    let summary = ''
    let source = '本地智能'
    const remote = await requestAssistFromModel(action, stats)
    if (remote) {
      next = applyAssistPatch(props.activeStyle, before, remote.patch)
      summary = remote.summary || describeAssistChanges(before, next)
      source = '模型辅助'
    } else {
      const planned = planAssist(action.key, props.activeStyle, before, { info: info.value, stats })
      if (planned) {
        next = planned.next
        summary = planned.summary
      }
    }
    if (!next) {
      pushAssistLog(`${action.label}：未生成可应用的调整，请稍后重试。`, 'warn')
      notify(`${action.label}未产生调整，请稍后重试。`, true)
      return
    }
    const clean = sanitizeDesign(props.activeStyle, next)
    const changed = designSignature(props.activeStyle, clean) !== designSignature(props.activeStyle, before)
    const detail = summary || describeAssistChanges(before, clean)
    if (changed) {
      updatePatch(clean)
      nextTick(() => {
        syncDrafts()
        stageRef.value?.refresh?.()
      })
    }
    const statText =
      action.key === 'repair' && stats
        ? `；底图分析：亮度 ${Math.round(stats.luminance * 100)}%、对比 ${Math.round(stats.contrast * 100)}%、饱和 ${Math.round(stats.saturation * 100)}%、噪点 ${Math.round(stats.noise * 100)}%`
        : ''
    pushAssistLog(`${action.label}·${source}：${detail}${statText}`, changed ? 'ok' : 'warn')
    if (changed) {
      const suffix = props.settings && !remote ? '（模型未返回可用结果，已由本地智能兜底）' : ''
      notify(`${action.label}已应用${suffix}，可随时撤销。`)
    } else {
      notify(`${action.label}：${detail}`)
    }
  } finally {
    assist.busy = false
    assist.busyAction = ''
  }
}

onMounted(() => {
  syncDrafts()
  window.addEventListener('keydown', onKeydown)
  nextTick(() => {
    syncDrafts()
    syncHistoryState()
  })
})
onBeforeUnmount(() => {
  clearRefResult()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section class="patterns-view">
    <div v-if="!project" class="empty-panel">
      <h2>还没有图案方案</h2>
      <p>先在「选主题」里选一条老街或建筑，生成后会在这里显示三套图案。</p>
      <button type="button" class="btn-primary" @click="emit('go-create')">去选主题</button>
    </div>

    <template v-else>
      <div class="studio-shell">
        <!-- 顶部工具条 -->
        <div class="studio-bar">
          <div class="bar-left">
            <span class="bar-kicker">图案设计</span>
            <span class="bar-sep" aria-hidden="true">/</span>
            <strong class="bar-title"
              >{{ activeDef.cn }}<em>{{ activeDef.desc }}</em></strong
            >
            <span v-if="customized" class="custom-chip">已自定义</span>
            <div class="hist-group" role="group" aria-label="编辑历史与布局">
              <button
                type="button"
                class="hist-btn"
                aria-label="撤销"
                title="撤销（Ctrl+Z）"
                :disabled="!histState.canUndo"
                @click="undo"
              >
                ↶
              </button>
              <button
                type="button"
                class="hist-btn"
                aria-label="重做"
                title="重做（Ctrl+Shift+Z）"
                :disabled="!histState.canRedo"
                @click="redo"
              >
                ↷
              </button>
              <button
                type="button"
                class="hist-btn wb-btn"
                :class="{ active: wbOpen }"
                aria-label="布局方案"
                title="工作台布局方案"
                :aria-expanded="wbOpen"
                @click="wbOpen = !wbOpen"
              >
                布局
              </button>
            </div>
          </div>
          <div class="bar-center" role="tablist" aria-label="画布视图">
            <button
              v-for="option in viewportOptions"
              :key="option.key"
              type="button"
              role="tab"
              class="view-tab"
              :class="{ active: viewport === option.key }"
              :aria-selected="viewport === option.key"
              :title="option.hint"
              @click="viewport = option.key"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="bar-right">
            <div v-if="viewport !== 'art'" class="zoom-ctl" role="group" aria-label="画布缩放">
              <button type="button" aria-label="缩小画布" :disabled="zoom <= 0.5" @click="stepZoom(-0.1)">−</button>
              <button type="button" class="zoom-value" title="恢复 100%" @click="resetZoom">
                {{ Math.round(zoom * 100) }}%
              </button>
              <button type="button" aria-label="放大画布" :disabled="zoom >= 2" @click="stepZoom(0.1)">＋</button>
            </div>
            <button type="button" class="bar-btn" :disabled="!activeSet?.artwork" @click="openLightbox">
              查看大图
            </button>
            <button type="button" class="bar-primary" :disabled="!readyCount" @click="emit('go-products')">
              去产品样机
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2.5 8h10M8.5 3.5 13 8l-4.5 4.5"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div v-if="wbOpen" class="wb-panel" role="dialog" aria-label="工作台布局方案">
          <div class="wb-head">
            <div>
              <strong>工作台布局</strong>
              <span class="wb-sub">面板显隐、位置与分区顺序会自动记住，也可以保存多套方案随时切换</span>
            </div>
            <button type="button" class="wb-close" aria-label="关闭布局面板" @click="wbOpen = false">×</button>
          </div>
          <div class="wb-body">
            <div class="wb-block">
              <span class="wb-label">预设布局</span>
              <div class="wb-presets">
                <button
                  v-for="preset in WORKBENCH_PRESETS"
                  :key="preset.key"
                  type="button"
                  class="wb-preset"
                  :title="preset.hint"
                  @click="applyWbPreset(preset)"
                >
                  {{ preset.name }}
                </button>
              </div>
            </div>
            <div class="wb-block">
              <span class="wb-label">面板显隐与位置</span>
              <div class="wb-panel-list">
                <div v-for="panel in wbPanelMeta" :key="panel.key" class="wb-panel-row">
                  <label class="wb-check">
                    <input
                      type="checkbox"
                      :checked="wbPanels[panel.key].visible"
                      @change="toggleWbPanel(panel.key, $event.target.checked)"
                    />
                    {{ panel.label }}
                  </label>
                  <div
                    v-if="panel.key !== 'stage'"
                    class="wb-side-group"
                    role="group"
                    :aria-label="`${panel.label}位置`"
                  >
                    <button
                      type="button"
                      class="wb-side"
                      :class="{ active: wbPanels[panel.key].side === 'left' }"
                      @click="setWbPanelSide(panel.key, 'left')"
                    >
                      左侧
                    </button>
                    <button
                      type="button"
                      class="wb-side"
                      :class="{ active: wbPanels[panel.key].side === 'right' }"
                      @click="setWbPanelSide(panel.key, 'right')"
                    >
                      右侧
                    </button>
                  </div>
                  <span v-else class="wb-side-note">居中</span>
                </div>
              </div>
            </div>
            <div class="wb-block">
              <span class="wb-label">检查器分区</span>
              <div class="wb-sec-list">
                <div v-for="(section, index) in wbSectionMeta" :key="section.key" class="wb-sec-row">
                  <label class="wb-check">
                    <input
                      type="checkbox"
                      :checked="wbSectionOn(section.key)"
                      @change="toggleWbSection(section.key, $event.target.checked)"
                    />
                    {{ section.label }}
                  </label>
                  <div class="wb-sec-ops">
                    <button
                      type="button"
                      class="wb-mini"
                      :aria-label="`上移${section.label}分区`"
                      :disabled="index === 0"
                      @click="moveWbSection(section.key, -1)"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      class="wb-mini"
                      :aria-label="`下移${section.label}分区`"
                      :disabled="index === wbSectionMeta.length - 1"
                      @click="moveWbSection(section.key, 1)"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div class="wb-block">
              <span class="wb-label">保存布局方案</span>
              <div class="wb-save-row">
                <input
                  v-model="wbName"
                  type="text"
                  class="text-input wb-name"
                  maxlength="20"
                  placeholder="如：我的绘图布局"
                  aria-label="布局方案名称"
                  @keydown.enter.prevent="saveWbScheme"
                />
                <button type="button" class="mini-btn primary wb-save" @click="saveWbScheme">保存方案</button>
              </div>
              <ul v-if="wbState.schemes.length" class="wb-scheme-list">
                <li v-for="scheme in wbState.schemes" :key="scheme.id" class="wb-scheme-item">
                  <span class="wb-scheme-name">{{ scheme.name }}</span>
                  <button type="button" class="wb-mini wb-scheme-apply" @click="applyWbScheme(scheme)">应用</button>
                  <button
                    type="button"
                    class="wb-mini wb-scheme-del"
                    :aria-label="`删除${scheme.name}`"
                    @click="deleteWbScheme(scheme)"
                  >
                    删除
                  </button>
                </li>
              </ul>
              <p v-else class="wb-empty-tip">还没有保存的方案，调整面板后起个名字保存即可随时切换。</p>
              <button type="button" class="wb-reset" @click="resetWbLayout">恢复默认布局</button>
            </div>
          </div>
        </div>

        <div v-if="isGenerating" class="progress-banner" role="status" aria-live="polite">
          <div class="pb-head">
            <span class="wait-dot" aria-hidden="true"></span>
            <strong>{{ generation.message || '正在生成图案…' }}</strong>
            <span class="pb-count">已完成 {{ generation.doneCount || 0 }} / 3</span>
          </div>
          <div class="pb-track">
            <i :style="{ width: `${Math.round(((generation.doneCount || 0) / 3) * 100)}%` }"></i>
          </div>
          <p class="pb-hint">
            每套约需 1 分钟，三套依次生成；生成期间可以先调整已完成图案的配色和文案，请保持页面打开。
          </p>
        </div>

        <div class="studio-grid" :class="wbGridClass">
          <div v-if="wbNoPanels" class="wb-blank">所有面板已隐藏，请在顶部「布局方案」中重新显示至少一个面板。</div>
          <!-- 左侧：方案列表 -->
          <aside
            v-show="wbPanels.rail.visible"
            class="studio-rail"
            aria-label="图案方案列表"
            :style="{ '--panel-order': wbPanelOrder.rail }"
          >
            <div class="rail-head">
              <span class="rail-title">三套图案</span>
              <span class="rail-count">{{ readyCount }} / 3 就绪</span>
            </div>

            <div class="style-list">
              <button
                v-for="(style, index) in STYLES"
                :key="style.key"
                type="button"
                class="style-item"
                :class="{
                  active: activeStyle === style.key,
                  error: order[index].status === 'error',
                  pending: order[index].status === 'pending' || order[index].status === 'waiting',
                }"
                @click="emit('select-style', style.key)"
              >
                <span class="style-thumb" :style="{ background: order[index].design?.palette?.bg || style.palette.bg }">
                  <img
                    v-if="order[index].artwork"
                    :src="order[index].artwork"
                    :alt="`${style.cn}缩略图`"
                    loading="lazy"
                  />
                  <span
                    v-else-if="
                      order[index].status === 'pending' || (generation.active && order[index].status === 'waiting')
                    "
                    class="thumb-ring"
                    aria-hidden="true"
                  ></span>
                  <span v-else class="thumb-wait" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
                </span>
                <span class="style-meta">
                  <span class="style-name">
                    {{ style.cn }}
                    <i v-if="setHasChanges(order[index])" class="custom-dot" title="已自定义设计"></i>
                  </span>
                  <span class="style-sub">{{ style.desc }}</span>
                  <span class="style-state" :class="{ ok: order[index].artwork, err: order[index].status === 'error' }">
                    {{ statusText(order[index]) }}
                  </span>
                </span>
              </button>
            </div>

            <div class="rail-theme">
              <span class="rail-sub">当前主题</span>
              <strong>《{{ info.key }}》</strong>
              <p v-if="metaLine" class="rail-line">{{ metaLine }}</p>
              <p v-if="project.note" class="rail-note"><em>保留细节</em>{{ project.note }}</p>
              <p v-else-if="info.subject" class="rail-note"><em>建筑细节</em>{{ info.subject }}</p>
            </div>

            <div class="rail-foot">
              <button type="button" class="rail-btn" :disabled="!canRegenerate()" @click="emit('regenerate-all')">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M13 8a5 5 0 1 1-1.5-3.55M13 2.5v2.6h-2.6"
                    stroke="currentColor"
                    stroke-width="1.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                重新生成三套
              </button>
              <button type="button" class="rail-link" @click="emit('go-create')">更换主题与细节</button>
            </div>
          </aside>

          <!-- 中间：大画布 -->
          <main v-show="wbPanels.stage.visible" class="studio-stage" :style="{ '--panel-order': wbPanelOrder.stage }">
            <div class="stage-frame">
              <div v-if="activeSet?.artwork && viewport === 'art'" class="stage-edit">
                <ElementStage
                  ref="stageRef"
                  :artwork="activeSet.artwork"
                  :info="info"
                  :design="activeDesign"
                  @update-layout="handleLayoutUpdate"
                  @update-text="handleTextUpdate"
                  @select="onStageSelect"
                />
              </div>
              <div v-else-if="activeSet?.artwork" class="stage-canvas" :class="`mode-${viewport}`">
                <div v-if="stageSrc" class="canvas-holder" :style="{ transform: `scale(${zoom})` }">
                  <img :src="stageSrc" :alt="`${info.key} ${activeDef.cn}`" draggable="false" />
                </div>
                <div v-else class="stage-wait" role="status" aria-live="polite">
                  <span class="ring" aria-hidden="true"></span>
                  <span>正在渲染{{ activeProduct?.name || '' }}排版稿…</span>
                </div>
                <span v-if="stageIsFallback && stageSrc" class="stage-tip">正在按新设计重排稿面…</span>
              </div>
              <div v-else class="stage-empty">
                <template v-if="activeSet?.status === 'error'">
                  <span class="empty-mark err" aria-hidden="true">!</span>
                  <strong>这一套没画成</strong>
                  <p>生成没有成功，请稍后重试。</p>
                  <button
                    type="button"
                    class="btn-line"
                    :disabled="isGenerating"
                    @click="emit('retry-set', activeStyle)"
                  >
                    重试这一套
                  </button>
                </template>
                <template
                  v-else-if="isGenerating || activeSet?.status === 'pending' || activeSet?.status === 'waiting'"
                >
                  <span class="ring" aria-hidden="true"></span>
                  <strong>{{ statusText(activeSet || { key: activeStyle }) }}</strong>
                  <p>正在绘制 {{ activeDef.cn }}，完成后会显示在这里。</p>
                </template>
                <template v-else>
                  <span class="empty-mark" aria-hidden="true">◻</span>
                  <strong>这一套还没有生成</strong>
                  <p>可以先点左侧「重新生成三套」，或只生成当前这一套。</p>
                  <button
                    type="button"
                    class="btn-primary"
                    :disabled="isGenerating"
                    @click="emit('regenerate-set', activeStyle)"
                  >
                    生成这一套
                  </button>
                </template>
              </div>
            </div>

            <div class="stage-foot">
              <span class="stage-caption">{{
                viewport === 'art' && activeSet?.artwork
                  ? `${activeDef.cn} · 可直接拖动、缩放、双击改字`
                  : stageCaption || `${activeDef.cn} · ${activeDef.desc}`
              }}</span>
              <span v-if="viewport !== 'art'" class="stage-hint"
                >方向键可微调当前元素，切回「图案原图」可拖拽缩放。</span
              >
            </div>
          </main>

          <!-- 右侧：属性检查器 -->
          <aside
            v-show="wbPanels.inspector.visible"
            class="studio-inspector"
            aria-label="设计属性面板"
            :style="{ '--panel-order': wbPanelOrder.inspector }"
          >
            <div class="insp-head">
              <div>
                <span class="insp-kicker">调整设计</span>
                <h2>{{ activeDef.cn }}</h2>
              </div>
              <button
                type="button"
                class="insp-reset"
                :disabled="!customized"
                title="恢复本套默认设计"
                @click="handleResetDesign"
              >
                恢复默认
              </button>
            </div>

            <div class="insp-tools" role="group" aria-label="套系与风格包">
              <button
                type="button"
                class="tool-btn"
                title="把当前的配色、画框、纸纹和印章用到其余两套，文案保持不变"
                @click="emit('sync-design-all')"
              >
                同步到三套
              </button>
              <button
                type="button"
                class="tool-btn"
                title="把当前的配色、画框、纸纹和文案保存为风格包，方便换主题或交给同事复用"
                @click="exportStylePack"
              >
                导出风格包
              </button>
              <button type="button" class="tool-btn" title="导入风格包并应用到当前这一套" @click="pickStylePack">
                导入风格包
              </button>
              <input
                ref="packInput"
                type="file"
                class="file-hidden"
                accept="application/json,.json"
                aria-label="导入风格包"
                @change="onPackChange"
              />
            </div>

            <div class="insp-sections">
              <!-- 元素（Fabric 舞台） -->
              <section v-if="wbSectionOn('elements')" class="insp-section" :style="wbSectionStyle('elements')">
                <div class="sec-head">
                  <h3>元素</h3>
                  <span class="sec-note">画布上可拖动、缩放、旋转</span>
                </div>
                <div class="el-tabs" role="group" aria-label="选择元素">
                  <button
                    v-for="field in LAYOUT_FIELDS"
                    :key="field.key"
                    type="button"
                    class="el-tab"
                    :class="{ active: selectedEl === field.key }"
                    @click="selectElement(field.key)"
                  >
                    {{ field.label }}
                  </button>
                </div>
                <div
                  class="el-nudge"
                  role="group"
                  :aria-label="`微调${LAYOUT_FIELDS.find((f) => f.key === selectedEl)?.label || ''}位置`"
                >
                  <button type="button" aria-label="上移" @click="nudgeElement(0, -2)">↑</button>
                  <button type="button" aria-label="下移" @click="nudgeElement(0, 2)">↓</button>
                  <button type="button" aria-label="左移" @click="nudgeElement(-2, 0)">←</button>
                  <button type="button" aria-label="右移" @click="nudgeElement(2, 0)">→</button>
                  <span class="el-readout">
                    X {{ activeDesign.layout[selectedEl].x }} · Y {{ activeDesign.layout[selectedEl].y }} ·
                    {{ Math.round(activeDesign.layout[selectedEl].scale * 100) }}%
                  </span>
                </div>
                <div class="el-range-row">
                  <label class="slider-field el-scale">
                    <div class="slider-head">
                      <span class="field-label">大小</span>
                      <em>{{ Math.round(activeDesign.layout[selectedEl].scale * 100) }}%</em>
                    </div>
                    <input
                      type="range"
                      class="range"
                      min="0.6"
                      max="1.8"
                      step="0.05"
                      :value="activeDesign.layout[selectedEl].scale"
                      :aria-label="`${LAYOUT_FIELDS.find((f) => f.key === selectedEl)?.label || ''}大小`"
                      @input="setElementScale(Number($event.target.value))"
                    />
                  </label>
                </div>
                <div v-if="selectedEl === 'seal'" class="slider-field">
                  <div class="slider-head">
                    <span class="field-label">旋转</span>
                    <em>{{ activeDesign.layout.seal.rotate || 0 }}°</em>
                  </div>
                  <input
                    type="range"
                    class="range"
                    min="-45"
                    max="45"
                    step="1"
                    :value="activeDesign.layout.seal.rotate || 0"
                    aria-label="印章旋转角度"
                    @input="setSealRotate(Number($event.target.value))"
                  />
                </div>
                <div class="el-actions">
                  <button type="button" class="mini-btn" :disabled="!layoutChanged" @click="resetLayout">
                    元素复位
                  </button>
                </div>
              </section>

              <!-- 图层顺序 -->
              <section v-if="wbSectionOn('layers')" class="insp-section" :style="wbSectionStyle('layers')">
                <div class="sec-head">
                  <h3>图层</h3>
                  <span class="sec-note">列表上方显示在最前</span>
                </div>
                <ul class="layer-list">
                  <li
                    v-for="item in layerItems"
                    :key="item.key"
                    class="layer-row"
                    :class="{ active: selectedEl === item.key }"
                  >
                    <button type="button" class="layer-name" @click="selectElement(item.key)">
                      {{ item.label }}<em>L{{ item.z }}</em>
                    </button>
                    <div class="layer-ops">
                      <button
                        type="button"
                        class="layer-btn"
                        :aria-label="`上移${item.label}`"
                        :title="`上移${item.label}`"
                        :disabled="item.canUp"
                        @click="moveLayer(item.key, 'up')"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        class="layer-btn"
                        :aria-label="`下移${item.label}`"
                        :title="`下移${item.label}`"
                        :disabled="item.canDown"
                        @click="moveLayer(item.key, 'down')"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        class="layer-btn"
                        :aria-label="`置顶${item.label}`"
                        :disabled="item.isTop"
                        @click="moveLayer(item.key, 'top')"
                      >
                        置顶
                      </button>
                      <button
                        type="button"
                        class="layer-btn"
                        :aria-label="`置底${item.label}`"
                        :disabled="item.isBottom"
                        @click="moveLayer(item.key, 'bottom')"
                      >
                        置底
                      </button>
                    </div>
                  </li>
                </ul>
              </section>

              <!-- 配色 -->
              <section v-if="wbSectionOn('palette')" class="insp-section" :style="wbSectionStyle('palette')">
                <div class="sec-head">
                  <h3>配色</h3>
                  <button type="button" class="sec-action" :disabled="isDefaultPalette()" @click="resetPalette">
                    恢复默认配色
                  </button>
                </div>
                <div class="color-grid">
                  <div v-for="field in PALETTE_FIELDS" :key="field.key" class="color-field" :title="field.hint">
                    <span class="color-dot" :style="{ background: activeDesign.palette[field.key] }">
                      <input
                        type="color"
                        :value="activeDesign.palette[field.key]"
                        :aria-label="`${field.label}颜色`"
                        @input="setColor(field.key, $event.target.value)"
                      />
                    </span>
                    <span class="color-meta">
                      <strong>{{ field.label }}</strong>
                      <input
                        type="text"
                        class="hex-input"
                        :value="activeDesign.palette[field.key]"
                        maxlength="7"
                        spellcheck="false"
                        :aria-label="`${field.label}色值`"
                        @change="onHexChange(field.key, $event)"
                      />
                    </span>
                  </div>
                </div>
                <div class="ref-pick">
                  <div class="ref-pick-row">
                    <button type="button" class="mini-btn ref-btn" :disabled="refPicking" @click="pickRefImage">
                      {{ refPicking ? '正在取色…' : '从参考图取色' }}
                    </button>
                    <span class="ref-tip">本机读取图片，不上传</span>
                    <input
                      ref="refInput"
                      type="file"
                      class="file-hidden"
                      accept="image/*"
                      aria-label="选择参考图取色"
                      @change="onRefChange"
                    />
                  </div>
                  <div v-if="refResult" class="ref-result">
                    <img class="ref-preview" :src="refResult.previewUrl" alt="参考图预览" />
                    <span class="ref-swatches" aria-label="参考图取色结果">
                      <i
                        v-for="field in PALETTE_FIELDS"
                        :key="field.key"
                        class="ref-swatch"
                        :style="{ background: refResult.palette[field.key] }"
                        :title="`${field.label} ${refResult.palette[field.key]}`"
                      ></i>
                    </span>
                    <button type="button" class="ref-undo" @click="undoRefPalette">撤回</button>
                  </div>
                  <p v-if="refResult" class="ref-note">已提取 5 个颜色并应用，可继续微调。</p>
                </div>
                <div class="preset-list" role="group" aria-label="配色预设">
                  <button
                    v-for="preset in PALETTE_PRESETS"
                    :key="preset.key"
                    type="button"
                    class="preset-tile"
                    :class="{ active: paletteMatches(preset) }"
                    :title="preset.name"
                    @click="applyPreset(preset)"
                  >
                    <span class="preset-dots" aria-hidden="true">
                      <i :style="{ background: preset.palette.bg }"></i>
                      <i :style="{ background: preset.palette.ink }"></i>
                      <i :style="{ background: preset.palette.accent }"></i>
                      <i :style="{ background: preset.palette.soft }"></i>
                    </span>
                    <em>{{ preset.name }}</em>
                  </button>
                </div>
              </section>

              <section v-if="wbSectionOn('texture')" class="insp-section" :style="wbSectionStyle('texture')">
                <div class="sec-head">
                  <h3>版式与质感</h3>
                </div>
                <span class="field-label">画框样式</span>
                <div class="frame-grid" role="group" aria-label="画框样式">
                  <button
                    v-for="frame in DESIGN_FRAMES"
                    :key="frame.key"
                    type="button"
                    class="frame-opt"
                    :class="{ active: activeDesign.frame === frame.key }"
                    :title="frame.hint"
                    @click="updatePatch({ frame: frame.key })"
                  >
                    <span class="frame-diagram" :class="frame.key" aria-hidden="true"></span>
                    <span class="frame-name">{{ frame.label }}</span>
                  </button>
                </div>

                <div class="slider-field">
                  <div class="slider-head">
                    <span class="field-label">纸纹强度</span>
                    <em>{{ Math.round(activeDesign.texture * 100) }}%</em>
                  </div>
                  <input
                    type="range"
                    class="range"
                    :min="TEXTURE_RANGE.min"
                    :max="TEXTURE_RANGE.max"
                    :step="TEXTURE_RANGE.step"
                    :value="activeDesign.texture"
                    aria-label="纸纹强度"
                    @input="updatePatch({ texture: Number($event.target.value) }, { mergeKey: 'texture' })"
                  />
                  <div class="range-scale" aria-hidden="true"><span>平滑</span><span>标准</span><span>明显</span></div>
                </div>

                <div class="stamp-row">
                  <div class="stamp-main">
                    <span class="field-label">印章</span>
                    <button
                      type="button"
                      class="switch"
                      role="switch"
                      :aria-checked="activeDesign.stampOn"
                      aria-label="显示角标印章"
                      :class="{ on: activeDesign.stampOn }"
                      @click="toggleStamp"
                    >
                      <i></i>
                    </button>
                  </div>
                  <input
                    v-if="activeDesign.stampOn"
                    v-model="draft.seal"
                    type="text"
                    class="text-input seal-input"
                    maxlength="2"
                    placeholder="墨"
                    aria-label="印章文字（1–2 字）"
                    @input="onDraftInput('seal')"
                    @blur="onDraftBlur('seal')"
                  />
                  <span v-else class="stamp-off">印章已隐藏，「AI 生成」标识仍会保留</span>
                </div>
              </section>

              <!-- 文案 -->
              <section v-if="wbSectionOn('copy')" class="insp-section" :style="wbSectionStyle('copy')">
                <div class="sec-head">
                  <h3>标题与文案</h3>
                  <button
                    type="button"
                    class="sec-action ai-copy-btn"
                    :disabled="aiCopy.busy"
                    @click="aiCopy.open = !aiCopy.open"
                  >
                    {{ aiCopy.busy ? '正在生成…' : aiCopy.open ? '收起' : 'AI 文案助手' }}
                  </button>
                </div>
                <div v-if="aiCopy.open" class="ai-copy">
                  <input
                    v-model="aiCopy.instruction"
                    type="text"
                    class="text-input"
                    maxlength="60"
                    placeholder="可选：如 更文艺、突出梧桐、加一点烟火气"
                    aria-label="AI 文案补充要求"
                    :disabled="aiCopy.busy"
                  />
                  <div class="ai-copy-row">
                    <button
                      type="button"
                      class="mini-btn primary ai-copy-run"
                      :disabled="aiCopy.busy"
                      @click="generateAiCopy"
                    >
                      {{ aiCopy.busy ? '正在起草…' : '生成并填入稿面' }}
                    </button>
                    <span class="ai-copy-tip">使用右上角配置的对话模型</span>
                  </div>
                </div>
                <label class="text-field">
                  <span class="field-label">主标题</span>
                  <input
                    v-model="draft.title"
                    type="text"
                    class="text-input"
                    maxlength="12"
                    :placeholder="info.key || '老街主题'"
                    @input="onDraftInput('title')"
                    @blur="onDraftBlur('title')"
                  />
                </label>
                <label class="text-field">
                  <span class="field-label">英文名</span>
                  <input
                    v-model="draft.en"
                    type="text"
                    class="text-input en-input"
                    maxlength="26"
                    :placeholder="info.en || 'OLD STREET'"
                    spellcheck="false"
                    @input="onDraftInput('en')"
                    @blur="onDraftBlur('en')"
                  />
                </label>
                <label class="text-field">
                  <span class="field-label">副标题</span>
                  <input
                    v-model="draft.subtitle"
                    type="text"
                    class="text-input"
                    maxlength="26"
                    :placeholder="info.line || '老街文案'"
                    @input="onDraftInput('subtitle')"
                    @blur="onDraftBlur('subtitle')"
                  />
                </label>
              </section>

              <!-- AI 智能调整 -->
              <section v-if="wbSectionOn('ai')" class="insp-section" :style="wbSectionStyle('ai')">
                <div class="sec-head">
                  <h3>AI 智能调整</h3>
                  <span class="sec-note">本地分析 · 联网可选</span>
                </div>
                <div class="ai-assist-grid">
                  <button
                    v-for="action in ASSIST_ACTIONS"
                    :key="action.key"
                    type="button"
                    class="mini-btn ai-assist-btn"
                    :class="{ primary: action.key === 'repair' }"
                    :title="action.hint"
                    :disabled="assist.busy || !activeSet?.artwork"
                    @click="runAssist(action)"
                  >
                    {{ assist.busyAction === action.key ? '处理中…' : action.label }}
                  </button>
                </div>
                <p class="ai-assist-tip">
                  一键优化排版、对齐、字号、风格与画质瑕疵；每次调整都会记录为一步，可随时撤销。
                </p>
                <div v-if="assist.log.length" class="ai-assist-log" role="log" aria-label="智能调整记录">
                  <p
                    v-for="(entry, index) in assist.log"
                    :key="entry.time + '-' + index"
                    class="ai-assist-entry"
                    :class="entry.level"
                  >
                    {{ entry.text }}
                  </p>
                </div>
              </section>

              <!-- 画面微调 -->
              <section v-if="wbSectionOn('prompt')" class="insp-section" :style="wbSectionStyle('prompt')">
                <div class="sec-head">
                  <h3>画面微调</h3>
                  <span class="sec-note">重新生成时生效</span>
                </div>
                <textarea
                  v-model="draft.promptNote"
                  class="text-input prompt-input"
                  rows="2"
                  maxlength="60"
                  placeholder="例：屋檐下加一对红灯笼、画面更暖一些"
                  aria-label="画面微调说明"
                  @input="onDraftInput('promptNote')"
                  @blur="onDraftBlur('promptNote')"
                ></textarea>
                <div class="prompt-actions">
                  <button
                    type="button"
                    class="mini-btn primary"
                    :disabled="!canRegenerate() || activeSet?.status === 'pending'"
                    @click="emit('regenerate-set', activeStyle)"
                  >
                    {{ activeSet?.artwork ? '按微调重新生成' : '生成这一套' }}
                  </button>
                  <span v-if="draft.promptNote" class="prompt-tip">会按你的要求重新绘制，并尽量保留原貌</span>
                </div>
              </section>

              <!-- 输出 -->
              <section v-if="wbSectionOn('download')" class="insp-section" :style="wbSectionStyle('download')">
                <div class="sec-head">
                  <h3>下载</h3>
                </div>
                <div class="insp-actions">
                  <button
                    type="button"
                    class="mini-btn"
                    :disabled="!activeSet?.artwork || downloading === activeStyle"
                    @click="emit('download-pattern', activeStyle)"
                  >
                    {{ downloading === activeStyle ? '下载中…' : '下载图案原图' }}
                  </button>
                  <button
                    v-if="activeSet?.history?.length"
                    type="button"
                    class="mini-btn"
                    :disabled="isGenerating"
                    @click="emit('restore-version', activeStyle)"
                  >
                    用回上一版
                  </button>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </div>

      <Teleport to="body">
        <div
          v-if="lightbox.open"
          class="lightbox"
          role="dialog"
          aria-modal="true"
          :aria-label="lightbox.title"
          @click.self="closeLightbox"
        >
          <div class="lightbox-inner">
            <div class="lightbox-head">
              <span>{{ lightbox.title }}</span>
              <button type="button" class="lightbox-close" aria-label="关闭大图" @click="closeLightbox">×</button>
            </div>
            <img :src="lightbox.src" :alt="lightbox.title" />
            <p class="lightbox-note">AI 生成图案 · 印刷成品会保留「AI 生成」标识</p>
          </div>
        </div>
      </Teleport>
    </template>
  </section>
</template>

<style scoped>
.patterns-view {
  max-width: 1560px;
  margin: 0 auto;
  padding: 16px 20px 48px;
}

.empty-panel {
  max-width: 560px;
  margin: 64px auto;
  padding: 44px 36px;
  text-align: center;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.empty-panel h2 {
  font-size: 22px;
  margin-bottom: 10px;
}

.empty-panel p {
  color: var(--muted);
  font-size: 14px;
  margin-bottom: 22px;
}

/* 顶部工具条 */
.studio-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.studio-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 9px 12px 9px 16px;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 1px 0 var(--shadow);
}

.bar-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-shrink: 0;
}

.bar-kicker {
  font-size: 12px;
  color: var(--muted);
  letter-spacing: 0.08em;
}

.bar-sep {
  color: var(--line-strong);
}

.bar-title {
  font-family: var(--serif);
  font-size: 15px;
  color: var(--ink);
  white-space: nowrap;
}

.bar-title em {
  margin-left: 8px;
  font-style: normal;
  font-family: var(--sans);
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
}

.custom-chip {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--brick-soft);
  color: var(--brick);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.bar-center {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: var(--paper-2);
  border-radius: 6px;
  margin: 0 auto;
  overflow-x: auto;
  max-width: 100%;
}

.view-tab {
  padding: 6px 13px;
  border-radius: 4px;
  font-size: 12.5px;
  color: var(--ink-2);
  white-space: nowrap;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.view-tab:hover {
  color: var(--ink);
}

.view-tab.active {
  background: var(--paper-3);
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 1px 2px var(--shadow);
}

.bar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.zoom-ctl {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--paper-3);
  overflow: hidden;
}

.zoom-ctl button {
  width: 28px;
  height: 30px;
  font-size: 14px;
  color: var(--ink-2);
  transition: background 0.15s ease;
}

.zoom-ctl button:hover:not(:disabled) {
  background: var(--paper-2);
}

.zoom-ctl button:disabled {
  opacity: 0.35;
}

.zoom-ctl .zoom-value {
  width: 48px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  border-left: 1px solid var(--line);
  border-right: 1px solid var(--line);
}

.bar-btn {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--paper-3);
  font-size: 12.5px;
  color: var(--ink-2);
  white-space: nowrap;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;
}

.bar-btn:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--ink);
}

.bar-btn:disabled {
  opacity: 0.4;
}

.bar-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: 6px;
  background: var(--brick);
  color: var(--on-accent);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  transition:
    background 0.16s ease,
    transform 0.12s ease;
}

.bar-primary:hover:not(:disabled) {
  background: var(--brick-hover);
}

.bar-primary:disabled {
  opacity: 0.45;
}

/* 生成进度 */
.progress-banner {
  padding: 12px 16px;
  border: 1px solid var(--brick-line);
  border-radius: 8px;
  background: var(--surface-glass);
}

.pb-head {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13px;
}

.pb-head strong {
  font-weight: 600;
  color: var(--ink);
}

.pb-count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  font-size: 12px;
}

.wait-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--brick);
  animation: pulse 1.2s ease-in-out infinite;
}

.pb-track {
  height: 4px;
  margin-top: 9px;
  border-radius: 2px;
  background: var(--ring-track);
  overflow: hidden;
}

.pb-track i {
  display: block;
  height: 100%;
  background: var(--brick);
  transition: width 0.4s ease;
}

.pb-hint {
  margin-top: 8px;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.6;
}

/* 三栏工作区（布局可按方案切换） */
.studio-grid {
  --rail-w: 226px;
  --insp-w: 316px;
  display: grid;
  grid-template-columns: var(--rail-w) minmax(0, 1fr) var(--insp-w);
  gap: 12px;
  align-items: start;
}

.studio-grid.cols-3.arr-lr {
  grid-template-columns: var(--rail-w) minmax(0, 1fr) var(--insp-w);
}

.studio-grid.cols-3.arr-rl {
  grid-template-columns: var(--insp-w) minmax(0, 1fr) var(--rail-w);
}

.studio-grid.cols-3.arr-ll {
  grid-template-columns: var(--rail-w) var(--insp-w) minmax(0, 1fr);
}

.studio-grid.cols-3.arr-rr {
  grid-template-columns: minmax(0, 1fr) var(--rail-w) var(--insp-w);
}

.studio-grid.cols-2-rail {
  grid-template-columns: var(--rail-w) minmax(0, 1fr);
}

.studio-grid.cols-2-rail.rail-right {
  grid-template-columns: minmax(0, 1fr) var(--rail-w);
}

.studio-grid.cols-2-insp {
  grid-template-columns: minmax(0, 1fr) var(--insp-w);
}

.studio-grid.cols-2-insp.insp-left {
  grid-template-columns: var(--insp-w) minmax(0, 1fr);
}

.studio-grid.cols-2-panels {
  grid-template-columns: var(--rail-w) var(--insp-w);
}

.studio-grid.cols-2-panels.arr-rl {
  grid-template-columns: var(--insp-w) var(--rail-w);
}

.studio-grid.cols-1 {
  grid-template-columns: minmax(0, 1fr);
}

.studio-rail {
  order: var(--panel-order, 1);
}

.studio-stage {
  order: var(--panel-order, 2);
}

.studio-inspector {
  order: var(--panel-order, 3);
}

.wb-blank {
  grid-column: 1 / -1;
  padding: 44px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--muted);
  background: var(--paper-3);
  border: 1px dashed var(--line-strong);
  border-radius: 8px;
}

/* 左栏 */
.studio-rail {
  position: sticky;
  top: 74px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 8px;
  max-height: calc(100vh - 88px);
  overflow-y: auto;
}

.rail-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 2px;
}

.rail-title {
  font-family: var(--serif);
  font-size: 14px;
  font-weight: 700;
}

.rail-count {
  font-size: 11.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.style-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.style-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.style-item:hover {
  background: var(--surface-tint);
}

.style-item.active {
  background: var(--surface);
  border-color: var(--line-strong);
  box-shadow: 0 1px 3px var(--shadow);
}

.style-thumb {
  position: relative;
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  flex-shrink: 0;
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid var(--line);
}

.style-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.thumb-wait {
  font-family: var(--serif);
  font-size: 13px;
  color: var(--thumb-muted);
}

.thumb-ring {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--brick-soft);
  border-top-color: var(--brick);
  animation: spin 0.9s linear infinite;
}

.style-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.style-name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--serif);
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
}

.custom-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brick);
}

.style-sub {
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.4;
}

.style-state {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 120px;
}

.style-state.ok {
  color: var(--ok);
}

.style-state.err {
  color: var(--brick);
}

.rail-theme {
  padding: 10px;
  border-radius: 6px;
  background: var(--paper-2);
}

.rail-sub {
  display: block;
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 0.08em;
  margin-bottom: 3px;
}

.rail-theme strong {
  font-family: var(--serif);
  font-size: 14px;
  color: var(--ink);
}

.rail-line {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--muted);
}

.rail-note {
  margin-top: 7px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rail-note em {
  font-style: normal;
  display: inline-block;
  margin-right: 5px;
  padding: 0 4px;
  border-radius: 2px;
  background: var(--brick-soft);
  color: var(--brick);
  font-size: 10.5px;
}

.rail-foot {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rail-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  font-size: 12.5px;
  color: var(--ink);
  background: transparent;
  transition: background 0.15s ease;
}

.rail-btn:hover:not(:disabled) {
  background: var(--paper-2);
}

.rail-btn:disabled {
  opacity: 0.45;
}

.rail-link {
  padding: 4px;
  font-size: 12px;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.rail-link:hover {
  color: var(--ink);
}

/* 中间画布 */
.studio-stage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.stage-frame {
  position: relative;
  border: 1px solid var(--line);
  border-radius: 8px;
  background-color: var(--stage-bg);
  background-image:
    radial-gradient(var(--dot-grid) 1px, transparent 1px),
    radial-gradient(circle at 30% 20%, var(--stage-glow), transparent 55%);
  background-size:
    18px 18px,
    100% 100%;
  overflow: hidden;
}

.stage-canvas {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 500px;
  padding: 28px;
  overflow: auto;
}

.canvas-holder {
  transition: transform 0.16s ease;
  transform-origin: center center;
  will-change: transform;
}

.canvas-holder img {
  display: block;
  max-height: min(62vh, 560px);
  max-width: 100%;
  height: auto;
  width: auto;
  background: var(--canvas-bg);
  box-shadow:
    0 2px 4px var(--shadow),
    0 18px 40px -18px var(--shadow-strong);
  border-radius: 1px;
  user-select: none;
}

.stage-canvas.mode-art .canvas-holder img {
  max-height: min(58vh, 520px);
  aspect-ratio: 1 / 1;
}

.stage-wait {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 420px;
  padding: 24px;
  color: var(--muted);
  font-size: 12.5px;
}

.stage-wait .ring {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid var(--line-strong);
  border-top-color: var(--brick);
}

.stage-tip {
  position: absolute;
  right: 12px;
  bottom: 10px;
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--stage-tip-bg);
  color: var(--stage-tip-text);
  font-size: 11px;
}

.stage-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 500px;
  padding: 40px 24px;
  text-align: center;
}

.stage-empty strong {
  font-family: var(--serif);
  font-size: 16px;
}

.stage-empty p {
  max-width: 320px;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.7;
}

.empty-mark {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--line-strong);
  font-family: var(--serif);
  font-size: 16px;
  color: var(--muted);
}

.empty-mark.err {
  border-color: var(--brick-line);
  color: var(--brick);
}

.stage-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 0 4px;
}

.stage-caption {
  font-size: 12px;
  color: var(--ink-2);
  white-space: nowrap;
}

.stage-hint {
  font-size: 11.5px;
  color: var(--muted);
  text-align: right;
  line-height: 1.5;
}

.stage-edit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 500px;
  padding: 26px;
}

/* 元素编辑 */
.el-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  margin-bottom: 8px;
}

.el-tab {
  height: 28px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--paper-3);
  color: var(--ink-2);
  font-size: 11.5px;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background-color 0.15s ease;
}

.el-tab:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.el-tab.active {
  border-color: var(--brick);
  background: var(--brick);
  color: var(--on-accent);
  font-weight: 600;
}

.el-nudge {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 8px;
}

.el-nudge button {
  width: 28px;
  height: 28px;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  background: var(--paper-3);
  color: var(--ink);
  font-size: 13px;
  line-height: 1;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;
}

.el-nudge button:hover {
  border-color: var(--brick);
  color: var(--brick);
}

.el-readout {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.el-range-row {
  display: flex;
  gap: 8px;
}

.el-scale {
  flex: 1;
  margin-top: 0 !important;
}

.el-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

/* AI 文案助手 */
.ai-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--paper-2);
}

.ai-copy-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ai-copy-tip {
  font-size: 11px;
  color: var(--muted);
}

/* 右侧检查器 */
.studio-inspector {
  position: sticky;
  top: 74px;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 8px;
  max-height: calc(100vh - 88px);
  overflow-y: auto;
}

.insp-head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px 10px;
  background: var(--paper-3);
  border-bottom: 1px solid var(--line);
}

.insp-kicker {
  display: block;
  font-size: 10.5px;
  letter-spacing: 0.1em;
  color: var(--muted);
}

.insp-head h2 {
  font-size: 16px;
  line-height: 1.35;
}

.insp-reset {
  padding: 4px 9px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 11.5px;
  color: var(--ink-2);
  white-space: nowrap;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;
}

.insp-reset:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.insp-reset:disabled {
  opacity: 0.38;
}

.insp-tools {
  display: flex;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-tint);
}

.tool-btn {
  flex: 1;
  min-width: 0;
  padding: 6px 4px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: transparent;
  font-size: 11.5px;
  color: var(--ink-2);
  white-space: nowrap;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

.tool-btn:hover {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.file-hidden {
  display: none;
}

.insp-section {
  padding: 13px 14px 15px;
  border-bottom: 1px solid var(--line);
}

.insp-section:last-child {
  border-bottom: 0;
}

.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 9px;
}

.sec-head h3 {
  font-size: 13.5px;
  letter-spacing: 0.03em;
}

.sec-action {
  font-size: 11.5px;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.sec-action:hover:not(:disabled) {
  color: var(--brick);
}

.sec-action:disabled {
  opacity: 0.38;
}

.sec-note {
  font-size: 11px;
  color: var(--muted);
}

.field-label {
  display: block;
  font-size: 11.5px;
  color: var(--muted);
  letter-spacing: 0.03em;
  margin-bottom: 4px;
}

.color-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.color-field {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}

.color-dot {
  position: relative;
  width: 26px;
  height: 26px;
  border-radius: 4px;
  border: 1px solid var(--line-strong);
  flex-shrink: 0;
  overflow: hidden;
}

.color-dot input[type='color'] {
  position: absolute;
  inset: -6px;
  width: calc(100% + 12px);
  height: calc(100% + 12px);
  opacity: 0;
  cursor: pointer;
  padding: 0;
  border: 0;
}

.color-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.color-meta strong {
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-2);
}

.hex-input {
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 10.5px;
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  color: var(--muted);
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.hex-input:focus {
  outline: none;
  color: var(--ink);
}

.preset-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-top: 9px;
}

.ref-pick {
  margin-top: 9px;
  padding-top: 9px;
  border-top: 1px dashed var(--line);
}

.ref-pick-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ref-btn {
  padding: 5px 9px;
  font-size: 11.5px;
}

.ref-tip {
  font-size: 10.5px;
  color: var(--muted);
}

.ref-result {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
}

.ref-preview {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 3px;
  border: 1px solid var(--line);
}

.ref-swatches {
  display: flex;
  flex: 1;
  min-width: 0;
  height: 18px;
  border-radius: 3px;
  overflow: hidden;
  border: 1px solid var(--line);
}

.ref-swatch {
  flex: 1;
  min-width: 0;
  display: block;
}

.ref-undo {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ref-undo:hover {
  color: var(--brick);
}

.ref-note {
  margin-top: 5px;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--muted);
}

.preset-tile {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: transparent;
  text-align: left;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.preset-tile:hover {
  border-color: var(--line-strong);
}

.preset-tile.active {
  border-color: var(--brick);
  background: var(--brick-tint);
}

.preset-dots {
  display: inline-flex;
  flex-shrink: 0;
  border-radius: 3px;
  overflow: hidden;
  border: 1px solid var(--line-strong);
}

.preset-dots i {
  width: 8px;
  height: 18px;
  display: block;
}

.preset-tile em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.frame-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.frame-opt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 9px 4px 7px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: transparent;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.frame-opt:hover {
  border-color: var(--line-strong);
}

.frame-opt.active {
  border-color: var(--brick);
  background: var(--brick-tint);
}

.frame-diagram {
  position: relative;
  width: 30px;
  height: 30px;
  border: 1px solid var(--ink-2);
  background: var(--frame-bg);
}

.frame-diagram.offset {
  box-shadow: 4px 4px 0 var(--brick);
  margin-right: 3px;
  margin-bottom: 3px;
}

.frame-diagram.border {
  box-shadow:
    inset 0 0 0 3px var(--surface),
    inset 0 0 0 4px var(--brick);
}

.frame-name {
  font-size: 11px;
  color: var(--ink-2);
  white-space: nowrap;
}

.frame-opt.active .frame-name {
  color: var(--brick);
  font-weight: 600;
}

.slider-field {
  margin-top: 12px;
}

.slider-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.slider-head em {
  font-style: normal;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-2);
}

.range {
  width: 100%;
  margin: 5px 0 0;
  accent-color: var(--brick);
  cursor: pointer;
}

.range-scale {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: var(--muted);
}

.stamp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
}

.stamp-main {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stamp-main .field-label {
  margin-bottom: 0;
}

.switch {
  position: relative;
  width: 34px;
  height: 19px;
  border-radius: 999px;
  background: var(--switch-off);
  transition: background 0.18s ease;
}

.switch i {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--switch-knob);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.18s ease;
}

.switch.on {
  background: var(--brick);
}

.switch.on i {
  transform: translateX(15px);
}

.seal-input {
  width: 54px;
  text-align: center;
  font-family: var(--serif);
  font-size: 14px;
  padding: 4px 6px;
}

.stamp-off {
  font-size: 11px;
  color: var(--muted);
}

.text-field {
  display: block;
  margin-bottom: 9px;
}

.text-field:last-child {
  margin-bottom: 0;
}

.text-input {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--surface);
  font-size: 12.5px;
  color: var(--ink);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.text-input::placeholder {
  color: var(--placeholder);
}

.text-input:focus {
  outline: none;
  border-color: var(--brick);
  box-shadow: 0 0 0 2px var(--brick-soft);
}

.en-input {
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: 12px;
}

.prompt-input {
  resize: vertical;
  min-height: 56px;
  line-height: 1.55;
}

.prompt-actions {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.prompt-tip {
  font-size: 10.5px;
  color: var(--muted);
  line-height: 1.4;
}

.mini-btn {
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 5px;
  font-size: 12px;
  color: var(--ink-2);
  background: transparent;
  white-space: nowrap;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}

.mini-btn:hover:not(:disabled) {
  border-color: var(--line-strong);
  background: var(--paper-2);
  color: var(--ink);
}

.mini-btn.primary {
  border-color: var(--brick);
  background: var(--brick);
  color: var(--on-accent);
  font-weight: 600;
}

.mini-btn.primary:hover:not(:disabled) {
  background: var(--brick);
  border-color: var(--brick);
  color: var(--on-accent);
}

.mini-btn:disabled {
  opacity: 0.42;
}

.insp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 11px;
}

/* 大图弹层 */
.lightbox {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--backdrop);
  backdrop-filter: blur(4px);
}

.lightbox-inner {
  max-width: min(920px, 100%);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lightbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  color: var(--lightbox-text);
  font-size: 13px;
  letter-spacing: 0.04em;
}

.lightbox-close {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--lightbox-line);
  color: var(--lightbox-text);
  font-size: 18px;
  line-height: 1;
}

.lightbox-inner img {
  max-width: 100%;
  max-height: calc(100vh - 140px);
  object-fit: contain;
  border-radius: 3px;
  background: var(--canvas-bg);
}

.lightbox-note {
  text-align: center;
  font-size: 11.5px;
  color: var(--lightbox-muted);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.8);
  }
}

/* 历史操作与工作台布局 */
.hist-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  flex-shrink: 0;
}

.hist-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--paper-2);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

.hist-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.hist-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.hist-btn.wb-btn {
  padding: 0 9px;
  white-space: nowrap;
}

.hist-btn.wb-btn.active {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.wb-panel {
  margin-bottom: 12px;
  padding: 12px 14px 14px;
  background: var(--paper-3);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 8px 24px -16px var(--shadow-strong);
}

.wb-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.wb-head strong {
  display: block;
  font-family: var(--serif);
  font-size: 14px;
}

.wb-sub {
  font-size: 11.5px;
  color: var(--muted);
}

.wb-close {
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  border-radius: 50%;
  font-size: 16px;
  line-height: 1;
  color: var(--ink-2);
}

.wb-close:hover {
  background: var(--paper-2);
}

.wb-body {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  padding-top: 12px;
}

.wb-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.wb-label {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--muted);
}

.wb-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wb-preset {
  padding: 5px 9px;
  border: 1px solid var(--line);
  border-radius: 5px;
  font-size: 12px;
  color: var(--ink-2);
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

.wb-preset:hover {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.wb-panel-list,
.wb-sec-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 170px;
  overflow-y: auto;
}

.wb-panel-row,
.wb-sec-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-2);
}

.wb-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  cursor: pointer;
}

.wb-check input {
  accent-color: var(--brick);
}

.wb-side-group,
.wb-sec-ops {
  display: inline-flex;
  gap: 2px;
}

.wb-side,
.wb-mini {
  padding: 2px 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--paper-2);
  font-size: 11px;
  color: var(--ink-2);
  white-space: nowrap;
}

.wb-side:hover,
.wb-mini:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.wb-side.active {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.wb-mini:disabled {
  opacity: 0.35;
}

.wb-side-note {
  font-size: 11px;
  color: var(--muted);
}

.wb-save-row {
  display: flex;
  gap: 6px;
}

.wb-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
}

.wb-save {
  flex-shrink: 0;
}

.wb-scheme-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 132px;
  overflow-y: auto;
}

.wb-scheme-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}

.wb-scheme-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink-2);
}

.wb-empty-tip {
  margin: 0;
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.55;
}

.wb-reset {
  align-self: flex-start;
  font-size: 11.5px;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.wb-reset:hover {
  color: var(--brick);
}

/* 检查器分区、图层与 AI 调整 */
.insp-sections {
  display: flex;
  flex-direction: column;
}

.layer-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.layer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  background: var(--paper-2);
}

.layer-row.active {
  border-color: var(--brick);
  background: var(--brick-tint);
}

.layer-name {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
  color: var(--ink);
}

.layer-name em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--muted);
}

.layer-ops {
  display: inline-flex;
  gap: 3px;
  flex-shrink: 0;
}

.layer-btn {
  padding: 2px 5px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--paper-3);
  font-size: 11px;
  color: var(--ink-2);
  white-space: nowrap;
}

.layer-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.layer-btn:disabled {
  opacity: 0.35;
}

.ai-assist-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.ai-assist-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7px 6px;
}

.ai-assist-tip {
  margin: 7px 0 0;
  font-size: 11px;
  color: var(--muted);
  line-height: 1.55;
}

.ai-assist-log {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 9px;
  padding: 8px 9px;
  max-height: 150px;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--paper-2);
}

.ai-assist-entry {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--ink-2);
}

.ai-assist-entry.warn {
  color: var(--muted);
}

/* 响应式 */
@media (max-width: 1240px) {
  .studio-grid {
    --rail-w: 210px;
    --insp-w: 300px;
  }

  .bar-title em {
    display: none;
  }

  .wb-body {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 1080px) {
  .studio-bar {
    flex-wrap: wrap;
    gap: 10px;
  }

  .bar-center {
    order: 3;
    width: 100%;
    margin: 0;
  }

  .bar-right {
    margin-left: auto;
  }

  .studio-grid[class*='cols-'] {
    grid-template-columns: minmax(0, 1fr) !important;
  }

  .studio-rail,
  .studio-stage,
  .studio-inspector {
    order: 0 !important;
  }

  .studio-rail,
  .studio-inspector {
    position: static;
    max-height: none;
    overflow: visible;
  }

  .style-list {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 2px;
  }

  .style-item {
    flex: 0 0 auto;
    min-width: 158px;
  }

  .rail-theme {
    display: none;
  }

  .rail-foot {
    flex-direction: row;
    align-items: center;
  }

  .rail-btn {
    flex: 1;
  }

  .stage-canvas,
  .stage-edit,
  .stage-empty {
    min-height: 360px;
  }

  .canvas-holder img {
    max-height: min(56vh, 460px);
  }

  .stage-foot {
    flex-direction: column;
    gap: 3px;
  }

  .stage-hint {
    text-align: left;
  }

  .insp-head {
    position: static;
  }
}

@media (max-width: 640px) {
  .patterns-view {
    padding: 10px 12px 96px;
  }

  .studio-bar {
    padding: 10px 12px;
  }

  .bar-left {
    width: 100%;
    flex-wrap: wrap;
  }

  .bar-right {
    width: 100%;
    margin-left: 0;
    flex-wrap: wrap;
  }

  .wb-body {
    grid-template-columns: 1fr;
  }

  .bar-primary {
    margin-left: auto;
  }

  .stage-edit {
    min-height: 300px;
    padding: 14px;
  }

  .stage-canvas {
    min-height: 300px;
    padding: 16px;
  }

  .stage-empty {
    min-height: 300px;
  }

  .color-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .insp-tools {
    gap: 5px;
    padding: 8px 12px;
  }

  .tool-btn {
    font-size: 11px;
    padding: 6px 3px;
  }

  .frame-opt {
    padding: 10px 4px;
  }
}

/* ============ 江城印谱 · 设计工作台 ============ */
.patterns-view {
  padding: 20px 28px 76px;
}

.studio-bar {
  padding: 12px 18px;
  background:
    linear-gradient(180deg, rgba(255, 252, 244, 0.45), transparent 80%),
    var(--paper-3);
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  border-radius: 0;
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.bar-kicker {
  padding: 4px 9px;
  border: 1px solid var(--brick);
  border-radius: 0;
  background: var(--brick);
  color: var(--on-accent);
  font-family: var(--serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.bar-sep {
  color: var(--brick);
  font-family: var(--label);
  opacity: 0.6;
}

.bar-title {
  font-family: var(--serif);
  font-size: 21px;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: var(--ink);
}

.bar-title em {
  margin-left: 10px;
  font-style: normal;
  font-family: var(--sans);
  font-size: 11.5px;
  font-weight: 400;
  letter-spacing: 0.06em;
  color: var(--muted);
}

.custom-chip {
  border: 1px solid var(--brick);
  border-radius: 0;
  background: var(--brick-soft);
  color: var(--brick);
  font-family: var(--serif);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  padding: 2px 6px;
}

.hist-btn {
  border-radius: 0;
  border-color: var(--line-strong);
  background: var(--paper);
  font-family: var(--serif);
}

.hist-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.bar-center {
  gap: 2px;
  padding: 3px;
  background: var(--paper);
  border: 1px solid var(--ink);
  border-radius: 0;
}

.view-tab {
  border-radius: 0;
  padding: 6px 12px;
  font-family: var(--serif);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--ink-2);
}

.view-tab:hover:not(.active) {
  background: var(--brick-tint);
  color: var(--ink);
}

.view-tab.active {
  background: var(--ink);
  color: var(--on-ink);
  font-weight: 700;
}

.zoom-ctl {
  border-radius: 0;
  border-color: var(--line-strong);
  background: var(--paper);
}

.bar-btn {
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background: transparent;
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.bar-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.bar-primary {
  border: 1px solid var(--ink);
  border-radius: 0;
  background: var(--brick);
  color: var(--on-accent);
  font-family: var(--serif);
  font-weight: 700;
  letter-spacing: 0.05em;
  box-shadow: 3px 3px 0 var(--ink);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background 0.16s ease;
}

.bar-primary:hover:not(:disabled) {
  background: var(--brick-hover);
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 var(--ink);
}

.studio-rail,
.studio-inspector {
  background:
    linear-gradient(180deg, rgba(255, 252, 244, 0.35), transparent 140px),
    var(--paper-3);
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--ink);
  border-radius: 0;
  box-shadow: 5px 5px 0 rgba(23, 38, 43, 0.055);
}

.studio-inspector {
  border-top-color: var(--brick);
}

.rail-title,
.insp-head h2 {
  font-weight: 900;
  letter-spacing: 0.06em;
}

.rail-title {
  font-family: var(--serif);
}

.rail-count,
.insp-kicker {
  font-family: var(--label);
  letter-spacing: 0.12em;
  color: var(--brick);
}

.style-item {
  border-radius: 0;
  border-color: var(--line);
  background: var(--paper);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.06);
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    border-color 0.16s ease;
}

.style-item:hover:not(:disabled) {
  border-color: var(--ink);
  transform: translate(-1px, -1px);
  box-shadow: 4px 4px 0 rgba(23, 38, 43, 0.14);
}

.style-item.active {
  border-color: var(--brick);
  background: var(--paper-3);
  box-shadow: 4px 4px 0 var(--brick);
  transform: translate(-1px, -1px);
}

.style-thumb {
  border-radius: 0;
  border: 1px solid var(--ink);
  box-shadow: 2px 2px 0 rgba(23, 38, 43, 0.14);
}

.rail-theme {
  border-radius: 0;
  border: 1px solid var(--line);
  border-left: 3px solid var(--brick);
  background:
    repeating-linear-gradient(135deg, transparent 0 9px, rgba(23, 38, 43, 0.03) 9px 10px),
    var(--paper);
}

.rail-theme strong {
  font-family: var(--serif);
  font-size: 16px;
  font-weight: 900;
  letter-spacing: 0.04em;
}

.rail-btn {
  border-radius: 0;
  border-color: var(--line-strong);
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.rail-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.rail-link {
  font-family: var(--serif);
  letter-spacing: 0.04em;
}

.stage-frame {
  position: relative;
  border: 1px solid var(--line-strong);
  border-radius: 0;
  background:
    radial-gradient(circle at 50% 42%, var(--stage-glow) 0%, transparent 58%),
    repeating-linear-gradient(0deg, transparent 0 39px, rgba(23, 38, 43, 0.042) 39px 40px),
    repeating-linear-gradient(90deg, transparent 0 39px, rgba(23, 38, 43, 0.042) 39px 40px),
    var(--stage-bg);
  box-shadow:
    inset 0 0 0 1px rgba(255, 252, 244, 0.35),
    5px 5px 0 rgba(23, 38, 43, 0.055);
}

.stage-foot {
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.stage-caption {
  color: var(--ink-2);
}

.stage-hint {
  color: var(--muted);
}

.insp-kicker {
  font-size: 9.5px;
  line-height: 1.5;
  letter-spacing: 0.2em;
}

.studio-inspector .insp-head {
  padding-top: 14px;
}

.insp-head h2 {
  font-size: 21px;
}

.insp-reset {
  border-radius: 0;
  border-color: var(--line-strong);
  font-family: var(--serif);
}

.insp-reset:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
}

.insp-tools {
  border-radius: 0;
  background: rgba(255, 251, 242, 0.36);
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.tool-btn {
  border-radius: 0;
  border-color: var(--line-strong);
  font-family: var(--serif);
  letter-spacing: 0.03em;
  background: transparent;
}

.tool-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.sec-head h3 {
  font-family: var(--serif);
  font-weight: 900;
  letter-spacing: 0.08em;
}

.insp-section + .insp-section {
  border-top: 1px solid var(--line);
  padding-top: 14px;
}

.el-tab,
.el-nudge button,
.mini-btn,
.layer-btn,
.layer-row,
.layer-name,
.hex-input,
.frame-opt,
.preset-tile,
.sec-action,
.ai-assist-btn,
.wb-preset,
.wb-mini,
.wb-side,
.wb-close,
.wb-reset,
.text-field input,
.text-field textarea,
.text-input {
  border-radius: 0;
}

.el-tab {
  border-color: var(--line-strong);
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.el-tab.active {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--on-ink);
}

.ai-assist-btn {
  border-color: var(--line-strong);
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.ai-assist-btn:hover:not(:disabled) {
  border-color: var(--brick);
  color: var(--brick);
  background: var(--brick-tint);
}

.layer-row {
  border-color: var(--line);
  background: var(--paper);
}

.layer-row.active {
  border-color: var(--brick);
  background: var(--brick-tint);
}

.layer-name {
  font-family: var(--serif);
  letter-spacing: 0.03em;
}

.preset-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.preset-tile {
  border-color: var(--line);
  background: var(--paper);
}

.preset-tile.active {
  border-color: var(--brick);
  box-shadow: 2px 2px 0 var(--brick);
}

.frame-opt {
  border-color: var(--line);
  background: var(--paper);
}

.frame-opt.active {
  border-color: var(--brick);
  box-shadow: 2px 2px 0 var(--brick);
}

.wb-panel {
  border-radius: 0;
  border-color: var(--ink);
  border-top: 3px solid var(--brick);
  background: var(--paper-3);
  box-shadow: 6px 6px 0 rgba(23, 38, 43, 0.18);
}

.wb-preset,
.wb-mini,
.wb-side {
  border-radius: 0;
}

.wb-name,
.text-input,
.text-field input,
.text-field textarea,
.hex-input {
  border-radius: 0;
  border-color: var(--line-strong);
  background: rgba(255, 251, 242, 0.72);
}

.wb-name:focus,
.text-input:focus,
.text-field input:focus,
.text-field textarea:focus,
.hex-input:focus {
  border-color: var(--brick);
  box-shadow: 2px 2px 0 var(--brick-soft);
}

@media (max-width: 640px) {
  .patterns-view {
    padding: 10px 12px 96px;
  }

  .studio-bar {
    padding: 10px 12px;
  }

  .bar-title {
    font-size: 18px;
  }

  .bar-title em {
    display: block;
    margin-left: 0;
  }
}
</style>
