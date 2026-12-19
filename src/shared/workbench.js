// 工作台布局方案：面板显隐 / 左右位置、检查器分区顺序与显隐，支持多套方案保存与切换。
export const WORKBENCH_STORAGE_KEY = 'saig-workbench-layouts-v1'

export const WORKBENCH_SECTIONS = [
  { key: 'elements', label: '元素' },
  { key: 'layers', label: '图层' },
  { key: 'palette', label: '配色' },
  { key: 'texture', label: '版式与质感' },
  { key: 'copy', label: '标题与文案' },
  { key: 'ai', label: 'AI 智能调整' },
  { key: 'prompt', label: '画面微调' },
  { key: 'download', label: '下载' },
]

export const WORKBENCH_SECTION_KEYS = WORKBENCH_SECTIONS.map((section) => section.key)

const BASE_PANELS = {
  rail: { visible: true, side: 'left' },
  stage: { visible: true, side: 'center' },
  inspector: { visible: true, side: 'right' },
}

export const WORKBENCH_PRESETS = [
  {
    key: 'standard',
    name: '标准三栏',
    hint: '左侧方案、中间画布、右侧属性',
    layout: {
      panels: {
        rail: { visible: true, side: 'left' },
        stage: { visible: true, side: 'center' },
        inspector: { visible: true, side: 'right' },
      },
      sections: { order: [...WORKBENCH_SECTION_KEYS], hidden: [] },
    },
  },
  {
    key: 'focus',
    name: '聚焦画布',
    hint: '隐藏左侧方案栏，把宽度留给画布',
    layout: {
      panels: {
        rail: { visible: false, side: 'left' },
        stage: { visible: true, side: 'center' },
        inspector: { visible: true, side: 'right' },
      },
      sections: { order: [...WORKBENCH_SECTION_KEYS], hidden: [] },
    },
  },
  {
    key: 'wide',
    name: '宽屏双栏',
    hint: '保留方案栏与画布，隐藏右侧属性面板',
    layout: {
      panels: {
        rail: { visible: true, side: 'left' },
        stage: { visible: true, side: 'center' },
        inspector: { visible: false, side: 'right' },
      },
      sections: { order: [...WORKBENCH_SECTION_KEYS], hidden: [] },
    },
  },
]

export function defaultWorkbenchLayout() {
  return sanitizeWorkbenchLayout(WORKBENCH_PRESETS[0].layout)
}

function cleanPanel(panel, base) {
  const src = panel && typeof panel === 'object' ? panel : {}
  const side = src.side === 'right' || src.side === 'left' ? src.side : base.side
  return { visible: src.visible !== false, side }
}

export function sanitizeWorkbenchLayout(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const panelsSrc = src.panels && typeof src.panels === 'object' ? src.panels : {}
  const panels = {
    rail: cleanPanel(panelsSrc.rail, BASE_PANELS.rail),
    stage: {
      visible: panelsSrc.stage?.visible !== false,
      side: 'center',
    },
    inspector: cleanPanel(panelsSrc.inspector, BASE_PANELS.inspector),
  }
  const secSrc = src.sections && typeof src.sections === 'object' ? src.sections : {}
  const orderSrc = Array.isArray(secSrc.order) ? secSrc.order : []
  const order = []
  for (const key of orderSrc) {
    if (WORKBENCH_SECTION_KEYS.includes(key) && !order.includes(key)) order.push(key)
  }
  for (const key of WORKBENCH_SECTION_KEYS) {
    if (!order.includes(key)) order.push(key)
  }
  const hiddenSrc = Array.isArray(secSrc.hidden) ? secSrc.hidden : []
  const hidden = WORKBENCH_SECTION_KEYS.filter((key) => hiddenSrc.includes(key))
  return { panels, sections: { order, hidden } }
}

export function cloneWorkbenchLayout(layout) {
  return JSON.parse(JSON.stringify(sanitizeWorkbenchLayout(layout)))
}

export function findWorkbenchPreset(key) {
  return WORKBENCH_PRESETS.find((preset) => preset.key === key) || null
}

export function loadWorkbenchState(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const fallback = { active: defaultWorkbenchLayout(), schemes: [] }
  if (!storage) return fallback
  try {
    const raw = storage.getItem(WORKBENCH_STORAGE_KEY)
    if (!raw) return fallback
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return fallback
    const schemes = Array.isArray(data.schemes)
      ? data.schemes
          .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim())
          .map((item, index) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `scheme-${index + 1}`,
            name: item.name.trim().slice(0, 20),
            layout: sanitizeWorkbenchLayout(item.layout),
            createdAt: Number(item.createdAt) || 0,
          }))
      : []
    return {
      active: sanitizeWorkbenchLayout(data.active),
      schemes,
    }
  } catch {
    return fallback
  }
}

export function saveWorkbenchState(state, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return false
  try {
    storage.setItem(
      WORKBENCH_STORAGE_KEY,
      JSON.stringify({
        active: sanitizeWorkbenchLayout(state?.active),
        schemes: Array.isArray(state?.schemes) ? state.schemes : [],
      }),
    )
    return true
  } catch {
    return false
  }
}

export function createSchemeId() {
  return `wb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function addWorkbenchScheme(state, name, layout, { id = createSchemeId(), createdAt = Date.now() } = {}) {
  const cleanName = String(name || '')
    .trim()
    .slice(0, 20)
  if (!cleanName) return null
  const scheme = { id, name: cleanName, layout: cloneWorkbenchLayout(layout), createdAt }
  return { active: cloneWorkbenchLayout(state?.active), schemes: [...(state?.schemes || []), scheme] }
}

export function removeWorkbenchScheme(state, id) {
  return {
    active: cloneWorkbenchLayout(state?.active),
    schemes: (state?.schemes || []).filter((item) => item.id !== id),
  }
}

export function applyWorkbenchScheme(state, id) {
  const scheme = (state?.schemes || []).find((item) => item.id === id)
  if (!scheme) return null
  return { active: cloneWorkbenchLayout(scheme.layout), schemes: [...(state?.schemes || [])] }
}
