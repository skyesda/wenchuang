<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import SiteHeader from './components/SiteHeader.vue'
import CreateView from './components/CreateView.vue'
import PatternsView from './components/PatternsView.vue'
import ProductsView from './components/ProductsView.vue'
import DeliveryView from './components/DeliveryView.vue'
import PrintPreviewModal from './components/PrintPreviewModal.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import { loadSettings, saveSettings, servicePayload } from './shared/settings.js'
import {
  IMAGE_ENDPOINT,
  IMAGE_MODEL,
  PRODUCTS,
  STYLES,
  STYLE_BY_KEY,
  STYLE_KEYS,
  buildCopy,
  defaultDesign,
  designSignature,
  mergeLayoutPatch,
  resolveTheme,
  sanitizeDesign,
  sanitizeNote,
  sanitizeTheme,
} from './shared/studio.js'
import { ensureFonts, loadImage } from './render/renderer.js'
import {
  downloadDesignNotes,
  downloadFullPackage,
  downloadPatternOriginal,
  downloadProductPdf,
  downloadProductPng,
  downloadSourceCsv,
  makePreviewUrl,
  triggerDownload,
} from './render/export.js'
import { deleteProject, listProjects, loadProject, saveProject } from './shared/archive.js'
import { buildPreflightText, projectSignature, runPreflight } from './render/preflight.js'

const view = ref('create')
const health = reactive({ loading: true, configured: false, model: '' })
const project = ref(null)
const activeStyle = ref('woodcut')
const previews = reactive({})
const previewSrc = {}
const exporting = ref('')
const downloading = ref('')
const generation = reactive({ active: false, message: '', currentKey: '', doneCount: 0 })
const packProgress = reactive({ active: false, percent: 0, label: '', done: 0, total: 0 })
const toast = reactive({ show: false, text: '', err: false })
let toastTimer = 0
let modalToken = 0
const previewModal = reactive({ open: false, loading: false, url: '', productKey: 'postcard' })
const archive = reactive({ items: [], loading: true, available: true, busyId: '' })
const preflight = reactive({
  running: false,
  percent: 0,
  label: '',
  done: 0,
  total: 0,
  report: null,
  stale: false,
})
let preflightToken = 0
const settings = ref(loadSettings())
const settingsOpen = ref(false)
const THEME_KEY = 'saig-theme'
const theme = ref(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
let themeTimer = 0

function applyTheme(next, persist = true) {
  const value = next === 'dark' ? 'dark' : 'light'
  theme.value = value
  document.documentElement.dataset.theme = value
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', value === 'dark' ? '#11171a' : '#f2ecdf')
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, value)
    } catch {
      /* 无法写入时仅本次生效 */
    }
  }
}

function toggleTheme() {
  const root = document.documentElement
  root.classList.add('theme-transition')
  window.clearTimeout(themeTimer)
  themeTimer = window.setTimeout(() => root.classList.remove('theme-transition'), 320)
  applyTheme(theme.value === 'dark' ? 'light' : 'dark')
}

const hasProject = computed(() => Boolean(project.value?.sets?.some((set) => set.artwork)))
const createLoading = computed(() => generation.active)
const initialTheme = computed(() => project.value?.info?.key || '')
const initialNote = computed(() => project.value?.note || '')

function showToast(text, err = false) {
  toast.text = text
  toast.err = Boolean(err)
  toast.show = true
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(
    () => {
      toast.show = false
    },
    err ? 5200 : 3800,
  )
}

async function checkHealth() {
  try {
    const res = await fetch('/api/design/health', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        service: servicePayload(settings.value, 'image'),
        chat: servicePayload(settings.value, 'chat'),
      }),
    })
    const data = await res.json()
    health.configured = Boolean(data?.configured)
    health.model = data?.model || ''
  } catch {
    health.configured = false
  } finally {
    health.loading = false
  }
}

function openSettings() {
  settingsOpen.value = true
}

function closeSettings() {
  settingsOpen.value = false
}

async function handleSaveSettings(next) {
  const ok = saveSettings(next)
  settings.value = loadSettings()
  settingsOpen.value = false
  await checkHealth()
  showToast(
    ok
      ? '配置已保存，新的生图与对话服务立即生效。'
      : '配置已在本次使用中生效，但浏览器不允许本地保存，刷新后需重新填写。',
    !ok,
  )
}

function makeSet(key, info) {
  const copy = buildCopy(info, key)
  return {
    key,
    status: 'waiting',
    artwork: '',
    prompt: '',
    model: IMAGE_MODEL,
    generatedAt: '',
    source: '',
    error: '',
    idea: copy.idea,
    keywords: copy.keywords,
    history: [],
    design: defaultDesign(key),
  }
}

async function ensurePreviewsForSet(styleKey) {
  const proj = project.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  const src = set?.artwork
  if (!proj || !src) return
  const sig = `${src}|${designSignature(styleKey, set.design)}`
  if (previewSrc[styleKey] === sig) return
  previewSrc[styleKey] = sig
  try {
    const img = await loadImage(src)
    await ensureFonts()
    for (const product of PRODUCTS) {
      if (project.value !== proj || previewSrc[styleKey] !== sig) return
      const key = `${styleKey}:${product.key}`
      previews[key] = makePreviewUrl({
        artwork: img,
        info: proj.info,
        styleKey,
        productKey: product.key,
        mode: 'mockup',
        design: set.design,
      })
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    }
  } catch (error) {
    console.error('样机预览生成失败', error)
    if (previewSrc[styleKey] === sig) delete previewSrc[styleKey]
    window.setTimeout(() => {
      const current = project.value?.sets?.find((item) => item.key === styleKey)
      if (project.value === proj && current?.artwork === src) ensurePreviewsForSet(styleKey)
    }, 900)
  }
}

const DESIGN_JOURNAL_KEY = 'saig-design-journal-v1'

function readDesignJournal() {
  try {
    const raw = localStorage.getItem(DESIGN_JOURNAL_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || !data.id || !data.sets) return null
    return data
  } catch {
    return null
  }
}

// 设计改动同步写入小型本地日志，页面瞬间刷新/关闭时也能在下次打开时恢复最新设计
function writeDesignJournal(proj) {
  if (!proj?.archiveId) return
  try {
    const sets = {}
    for (const set of proj.sets || []) {
      if (set?.artwork) sets[set.key] = sanitizeDesign(set.key, set.design)
    }
    if (!Object.keys(sets).length) return
    localStorage.setItem(
      DESIGN_JOURNAL_KEY,
      JSON.stringify({ id: proj.archiveId, savedAt: new Date().toISOString(), sets }),
    )
  } catch {
    /* 本地日志不可用时仍依赖 IndexedDB 存档 */
  }
}

function clearDesignJournal(id) {
  try {
    const journal = readDesignJournal()
    if (!journal || !id || journal.id === id) localStorage.removeItem(DESIGN_JOURNAL_KEY)
  } catch {
    /* ignore */
  }
}

let designTimer = 0
let designDirty = false
const pendingDesignKeys = new Set()

function flushPreviewSync() {
  const list = [...pendingDesignKeys]
  pendingDesignKeys.clear()
  for (const key of list) ensurePreviewsForSet(key)
}

function cancelDesignTimer() {
  if (!designTimer) return false
  window.clearTimeout(designTimer)
  designTimer = 0
  return true
}

function scheduleDesignSync(keys, delay = 180) {
  for (const key of keys) pendingDesignKeys.add(key)
  designDirty = true
  window.clearTimeout(designTimer)
  designTimer = window.setTimeout(() => {
    designTimer = 0
    flushPreviewSync()
    persistProject()
  }, delay)
}

// 页面切后台或关闭前立即落盘，避免防抖窗口内的修改丢失
function flushDesignOnHide(renderPreview = true) {
  if (!designTimer && !designDirty) return
  const hadPending = cancelDesignTimer()
  if (hadPending && renderPreview) flushPreviewSync()
  else pendingDesignKeys.clear()
  persistProject()
}

function handlePageHide() {
  flushDesignOnHide(false)
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') flushDesignOnHide(true)
}

function handleUpdateDesign(patch) {
  const styleKey = activeStyle.value
  const proj = project.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  if (!set || !patch) return
  const base = sanitizeDesign(styleKey, set.design)
  const next = sanitizeDesign(styleKey, {
    ...base,
    ...patch,
    palette: { ...base.palette, ...(patch.palette || {}) },
    layout: mergeLayoutPatch(base.layout, patch.layout),
    fix: { ...base.fix, ...(patch.fix || {}) },
  })
  if (JSON.stringify(next) === JSON.stringify(base)) return
  set.design = next
  writeDesignJournal(proj)
  delete previewSrc[styleKey]
  scheduleDesignSync([styleKey])
}

function handleResetDesign() {
  const styleKey = activeStyle.value
  const proj = project.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  if (!set) return
  set.design = defaultDesign(styleKey)
  writeDesignJournal(proj)
  delete previewSrc[styleKey]
  scheduleDesignSync([styleKey], 60)
  showToast('已恢复本套默认设置。')
}

// 把当前套的「视觉系统」（配色 / 画框 / 纸纹 / 印章）同步到其余两套，各自文案保留
function handleSyncDesignToAll() {
  const proj = project.value
  const styleKey = activeStyle.value
  const baseSet = proj?.sets?.find((item) => item.key === styleKey)
  if (!proj || !baseSet) return
  const base = sanitizeDesign(styleKey, baseSet.design)
  const visual = {
    palette: { ...base.palette },
    frame: base.frame,
    texture: base.texture,
    stampOn: base.stampOn,
    layout: JSON.parse(JSON.stringify(base.layout)),
    fix: { ...base.fix },
  }
  const changedKeys = []
  for (const set of proj.sets || []) {
    if (set.key === styleKey) continue
    const current = sanitizeDesign(set.key, set.design)
    const next = sanitizeDesign(set.key, {
      ...current,
      ...visual,
      palette: { ...visual.palette },
      layout: JSON.parse(JSON.stringify(visual.layout)),
    })
    if (JSON.stringify(next) === JSON.stringify(current)) continue
    set.design = next
    delete previewSrc[set.key]
    for (const product of PRODUCTS) delete previews[`${set.key}:${product.key}`]
    changedKeys.push(set.key)
  }
  if (!changedKeys.length) {
    showToast('其余两套已与当前一致。')
    return
  }
  writeDesignJournal(proj)
  scheduleDesignSync([styleKey, ...changedKeys])
  showToast('已把配色、画框、纸纹、印章与元素位置同步到其余两套。')
}

async function handleGenerate({ theme, note }) {
  if (createLoading.value) return
  const cleanTheme = sanitizeTheme(theme)
  const cleanNote = sanitizeNote(note)
  if (!cleanTheme) {
    showToast('请先填写或选择一个老街或建筑主题。', true)
    return
  }
  const info = resolveTheme(cleanTheme)
  if (!health.configured) {
    showToast('图片生成暂不可用，请稍后重试或联系管理员。', true)
    return
  }
  await runLive({ info, note: cleanNote, keys: [...STYLE_KEYS] })
}

async function runLive({ info, note, keys }) {
  const existing = project.value
  const reuse = Boolean(existing && existing.info?.key === info.key && (existing.note || '') === note)
  let nextProject
  if (reuse) {
    nextProject = {
      ...existing,
      info: { ...existing.info, ...info, note },
      note,
      sets: existing.sets.map((set) => ({
        ...set,
        history: Array.isArray(set.history) ? [...set.history] : [],
      })),
    }
  } else {
    nextProject = {
      info: { ...info, note },
      note,
      createdAt: new Date().toISOString(),
      source: 'live',
      sets: STYLES.map((style) => makeSet(style.key, info)),
    }
  }
  if (!reuse && project.value !== nextProject) resetPreflight()
  project.value = nextProject
  const live = project.value
  view.value = 'patterns'
  window.scrollTo({ top: 0, behavior: 'auto' })

  generation.active = true
  generation.doneCount = 0
  generation.currentKey = keys[0]
  generation.message = '正在准备三套图案…'
  let failed = 0
  let doneThis = 0

  for (const key of keys) {
    const style = STYLE_BY_KEY[key] || STYLES[0]
    const liveSet = live.sets.find((set) => set.key === key)
    if (!liveSet) continue
    const hadArt = Boolean(liveSet.artwork)
    liveSet.status = 'pending'
    liveSet.error = ''
    generation.currentKey = key
    generation.message = `正在生成「${style.cn}」…`
    try {
      const adjust = sanitizeDesign(key, liveSet.design).promptNote
      const res = await fetch(IMAGE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme: info.key,
          style: key,
          note,
          adjust,
          service: servicePayload(settings.value, 'image'),
        }),
      })
      let data = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      if (!res.ok) throw new Error(data?.error || '图片生成失败')
      if (!data?.dataUrl) throw new Error('没有收到图片')

      // 覆盖前保留上一版图案，供“用回上一版”恢复
      if (liveSet.artwork) {
        liveSet.history = [
          {
            artwork: liveSet.artwork,
            prompt: liveSet.prompt || '',
            model: liveSet.model || IMAGE_MODEL,
            generatedAt: liveSet.generatedAt || '',
            source: liveSet.source || 'live',
          },
          ...(liveSet.history || []).slice(0, 1),
        ].slice(0, 1)
      }

      liveSet.artwork = data.dataUrl
      liveSet.prompt = data.prompt || ''
      liveSet.model = data.model || IMAGE_MODEL
      liveSet.generatedAt = data.generatedAt || new Date().toISOString()
      liveSet.source = 'live'
      liveSet.status = 'done'
      liveSet.error = ''

      // 让新稿的样机预览重新渲染
      delete previewSrc[key]
      for (const product of PRODUCTS) delete previews[`${key}:${product.key}`]

      const allLive = live.sets.every((set) => set.source === 'live')
      live.source = allLive ? 'live' : existing?.source || 'live'

      const currentSet = live.sets.find((set) => set.key === activeStyle.value)
      if (!currentSet?.artwork) activeStyle.value = key
      ensurePreviewsForSet(key)
      await persistProject()
    } catch (error) {
      failed += 1
      console.error('图案生成失败', error)
      const msg = error?.message || ''
      if (hadArt) {
        liveSet.status = 'done'
        liveSet.error = ''
        showToast(`${style.cn} 重绘失败，已保留旧稿，请稍后重试。`, true)
      } else {
        liveSet.status = 'error'
        liveSet.error = msg
        showToast(`${style.cn} 生成失败，请稍后重试。`, true)
      }
    }
    doneThis += 1
    generation.doneCount = doneThis
    await new Promise((resolve) => window.setTimeout(resolve, 0))
  }

  generation.active = false
  generation.currentKey = ''
  generation.message = ''

  if (failed === 0) {
    showToast(`《${info.key}》${keys.length === 3 ? '三套图案' : '图案'}已生成，可去产品样机查看。`)
  } else if (failed < keys.length) {
    showToast(`已完成 ${keys.length - failed} 套，其余失败的可以单独重试。`, true)
  } else {
    showToast('这次生成没有成功，请检查网络后重试。', true)
  }
  ensurePreviewsForSet(activeStyle.value)
}

async function regenerateAll() {
  if (generation.active || !project.value) return
  if (!health.configured) {
    showToast('图片生成暂不可用，请稍后重试或联系管理员。', true)
    return
  }
  await runLive({ info: project.value.info, note: project.value.note || '', keys: [...STYLE_KEYS] })
}

async function regenerateSet(styleKey) {
  if (generation.active || !project.value) return
  if (!health.configured) {
    showToast('图片生成暂不可用，请稍后重试或联系管理员。', true)
    return
  }
  await runLive({ info: project.value.info, note: project.value.note || '', keys: [styleKey] })
}

function retrySet(styleKey) {
  return regenerateSet(styleKey)
}

function handleSelectStyle(styleKey) {
  activeStyle.value = styleKey
  ensurePreviewsForSet(styleKey)
}

watch(activeStyle, (value) => {
  ensurePreviewsForSet(value)
})

const projectSig = computed(() => projectSignature(project.value))

watch(projectSig, (sig) => {
  if (preflight.running) {
    preflightToken += 1
    preflight.running = false
    preflight.percent = 0
    preflight.label = ''
  }
  if (preflight.report && preflight.report.signature !== sig) {
    preflight.stale = true
  }
})

function resetPreflight() {
  preflightToken += 1
  preflight.running = false
  preflight.percent = 0
  preflight.label = ''
  preflight.done = 0
  preflight.total = 0
  preflight.report = null
  preflight.stale = false
}

function validPreflightReport() {
  const report = preflight.report
  if (!report || preflight.stale) return null
  if (report.signature !== projectSig.value) return null
  return report
}

function archiveSlug(proj) {
  const slug = proj?.info?.slug
  return slug && slug !== 'custom' ? slug : 'laojie'
}

async function loadArchive() {
  archive.loading = true
  try {
    const items = await listProjects()
    archive.items = items
    archive.available = true
  } catch (error) {
    console.warn('本机存档不可用，已降级为不保存', error)
    archive.items = []
    archive.available = false
  } finally {
    archive.loading = false
  }
}

let persistRunning = false
let persistAgain = false

async function persistProject() {
  persistAgain = true
  if (persistRunning) return
  persistRunning = true
  try {
    while (persistAgain) {
      persistAgain = false
      const proj = project.value
      if (!proj || !proj.sets?.some((set) => set?.artwork)) break
      if (!archive.available) break
      try {
        // 先固定存档 id，连续保存复用同一份记录，避免并发写入产生重复存档
        if (!proj.archiveId) {
          proj.archiveId = `arc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
        }
        const entry = await saveProject(proj)
        if (!entry) continue
        if (project.value === proj) proj.savedAt = entry.savedAt
        archive.items = await listProjects()
        if (!persistAgain) {
          designDirty = false
          clearDesignJournal(proj.archiveId)
        }
      } catch (error) {
        console.warn('本机存档写入失败，已降级为不保存', error)
        archive.available = false
        break
      }
    }
  } finally {
    persistRunning = false
  }
}

async function handleOpenArchive(id) {
  if (generation.active || archive.busyId) return
  archive.busyId = id
  await new Promise((resolve) => window.setTimeout(resolve, 30))
  try {
    const data = await loadProject(id)
    if (!data) {
      showToast('这条保存记录已不存在，已刷新列表。', true)
      await loadArchive()
      return
    }
    closePreview()
    for (const key of Object.keys(previews)) delete previews[key]
    for (const key of Object.keys(previewSrc)) delete previewSrc[key]
    resetPreflight()
    const sets = Array.isArray(data.sets)
      ? data.sets.map((set) => ({
          ...set,
          history: Array.isArray(set.history) ? [...set.history] : [],
          design: sanitizeDesign(set.key, set.design),
        }))
      : []
    // 合并尚未落盘的最新设计日志，避免刚编辑完就刷新导致改动丢失
    const journal = readDesignJournal()
    let journalApplied = false
    if (journal && data.archiveId && journal.id === data.archiveId) {
      for (const set of sets) {
        const savedDesign = journal.sets?.[set.key]
        if (!savedDesign) continue
        const clean = sanitizeDesign(set.key, savedDesign)
        if (JSON.stringify(clean) !== JSON.stringify(set.design)) {
          set.design = clean
          journalApplied = true
        }
      }
    }
    project.value = { ...data, info: { ...(data.info || {}) }, sets }
    const firstReady = sets.find((set) => set?.artwork)
    activeStyle.value = firstReady?.key || 'woodcut'
    view.value = firstReady ? 'patterns' : 'create'
    window.scrollTo({ top: 0, behavior: 'auto' })
    if (firstReady) {
      ensurePreviewsForSet(activeStyle.value)
      if (journalApplied) scheduleDesignSync(Object.keys(journal.sets || {}), 120)
      showToast(`已打开《${data.info?.key || '老街'}》，可以继续调整或下载文件。`)
    }
  } catch (error) {
    console.error('打开存档失败', error)
    showToast('打开失败，请重试。', true)
  } finally {
    archive.busyId = ''
  }
}

async function handleDeleteArchive(id) {
  if (archive.busyId) return
  archive.busyId = id
  try {
    await deleteProject(id)
    clearDesignJournal(id)
    const proj = project.value
    if (proj && proj.archiveId === id) {
      proj.archiveId = ''
      proj.savedAt = ''
    }
    archive.items = await listProjects()
    showToast('已删除这条保存记录。')
  } catch (error) {
    console.error('删除存档失败', error)
    showToast('删除失败，请重试。', true)
  } finally {
    archive.busyId = ''
  }
}

async function handleRestoreVersion(styleKey) {
  if (generation.active || !project.value) return
  const set = project.value.sets?.find((item) => item.key === styleKey)
  const prev = set?.history?.[0]
  if (!set || !prev?.artwork) return
  set.history = [
    {
      artwork: set.artwork,
      prompt: set.prompt || '',
      model: set.model || IMAGE_MODEL,
      generatedAt: set.generatedAt || '',
      source: set.source || 'live',
    },
    ...(set.history || []).slice(1),
  ].slice(0, 1)
  set.artwork = prev.artwork
  set.prompt = prev.prompt || ''
  set.model = prev.model || IMAGE_MODEL
  set.generatedAt = prev.generatedAt || ''
  set.source = prev.source || 'live'
  set.status = 'done'
  set.error = ''
  delete previewSrc[styleKey]
  for (const product of PRODUCTS) delete previews[`${styleKey}:${product.key}`]
  ensurePreviewsForSet(styleKey)
  await persistProject()
  showToast('已换回上一版图案，样机与下载文件会同步更新；改动后请重新检查。')
}

async function handleRunPreflight() {
  const proj = project.value
  if (!proj || preflight.running || packProgress.active) return
  const allReady = STYLES.every((style) => proj.sets?.find((set) => set.key === style.key)?.artwork)
  if (!allReady) {
    showToast('三套图案都完成后才能检查。', true)
    return
  }
  preflightToken += 1
  const token = preflightToken
  const sig = projectSignature(proj)
  preflight.running = true
  preflight.stale = false
  preflight.report = null
  preflight.percent = 0
  preflight.done = 0
  preflight.total = STYLES.length * PRODUCTS.length
  preflight.label = '正在准备检查…'
  try {
    const report = await runPreflight(proj, (progress) => {
      if (token !== preflightToken) return
      if (typeof progress?.percent === 'number') preflight.percent = progress.percent
      if (progress?.label) preflight.label = progress.label
      if (typeof progress?.done === 'number') preflight.done = progress.done
      if (typeof progress?.total === 'number') preflight.total = progress.total
    })
    if (token !== preflightToken || project.value !== proj || projectSignature(proj) !== sig) {
      if (token === preflightToken) {
        preflight.running = false
        preflight.label = ''
        preflight.stale = true
      }
      return
    }
    report.signature = sig
    preflight.report = report
    preflight.stale = false
    preflight.running = false
    preflight.percent = 100
    preflight.label = ''
    if (report.passed) {
      showToast(`检查完成：${report.total} 份文件全部通过，可以打样了。`)
    } else {
      showToast(`检查完成：有 ${report.total - report.passedCount} 份未通过，请查看下表。`, true)
    }
  } catch (error) {
    console.error('印前预检失败', error)
    if (token === preflightToken) {
      preflight.running = false
      preflight.label = ''
    }
    showToast('检查失败，请稍后重试。', true)
  }
}

function handleDownloadPreflight() {
  const report = validPreflightReport()
  if (!report || !project.value) {
    showToast('请先完成检查，再下载检查单。', true)
    return
  }
  try {
    const blob = new Blob([`\ufeff${buildPreflightText(report, project.value)}`], {
      type: 'text/plain;charset=utf-8',
    })
    triggerDownload(blob, `${archiveSlug(project.value)}_印前预检单.txt`)
    showToast('已开始下载检查单。')
  } catch (error) {
    console.error('预检单导出失败', error)
    showToast('检查单下载失败，请重试。', true)
  }
}

function navigate(key) {
  if ((key === 'products' || key === 'delivery') && !hasProject.value) {
    showToast('先生成图案，再查看产品样机和下载文件。', true)
    return
  }
  if (key === 'products' && project.value) {
    const current = project.value.sets?.find((set) => set.key === activeStyle.value)
    if (!current?.artwork) {
      const firstReady = project.value.sets?.find((set) => set.artwork)
      if (firstReady) activeStyle.value = firstReady.key
    }
    ensurePreviewsForSet(activeStyle.value)
  }
  view.value = key
  window.scrollTo({ top: 0, behavior: 'auto' })
}

async function exportProduct(kind, productKey, styleKey = activeStyle.value) {
  if (exporting.value) return
  const proj = project.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  if (!set?.artwork) {
    showToast('这一套还没有图案，无法下载。', true)
    return
  }
  exporting.value = `${styleKey}:${productKey}:${kind}`
  await new Promise((resolve) => window.setTimeout(resolve, 60))
  try {
    if (kind === 'pdf') await downloadProductPdf({ set, info: proj.info, productKey })
    else await downloadProductPng({ set, info: proj.info, productKey })
    const product = PRODUCTS.find((item) => item.key === productKey)
    showToast(
      `已开始下载「${STYLE_BY_KEY[styleKey]?.cn || ''} · ${product?.name || ''}」${kind === 'pdf' ? '印刷稿' : '图片'}。`,
    )
  } catch (error) {
    console.error('产品导出失败', error)
    showToast('导出失败，请稍后重试。手机端导出大图时请保持页面在前台。', true)
  } finally {
    exporting.value = ''
  }
}

async function handleDownloadPattern(styleKey) {
  if (downloading.value) return
  const proj = project.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  if (!set?.artwork) {
    showToast('这一套还没有图案，无法下载。', true)
    return
  }
  downloading.value = `${styleKey}:pattern`
  await new Promise((resolve) => window.setTimeout(resolve, 50))
  try {
    await downloadPatternOriginal({ set, info: proj.info })
    showToast(`已开始下载「${STYLE_BY_KEY[styleKey]?.cn || ''}」图案原图。`)
  } catch (error) {
    console.error('图案原图导出失败', error)
    showToast('图案原图下载失败，请稍后重试。', true)
  } finally {
    downloading.value = ''
  }
}

async function handleExportCsv() {
  if (exporting.value || !project.value) return
  exporting.value = 'csv'
  await new Promise((resolve) => window.setTimeout(resolve, 50))
  try {
    const proj = project.value
    const snapshot = { ...proj, info: { ...proj.info }, sets: proj.sets.map((set) => ({ ...set })) }
    downloadSourceCsv(snapshot)
    showToast('已开始下载素材来源表。')
  } catch (error) {
    console.error('来源表导出失败', error)
    showToast('素材来源表下载失败，请稍后重试。', true)
  } finally {
    exporting.value = ''
  }
}

async function handleExportNotes() {
  if (exporting.value || !project.value) return
  exporting.value = 'notes'
  await new Promise((resolve) => window.setTimeout(resolve, 50))
  try {
    const proj = project.value
    const snapshot = { ...proj, info: { ...proj.info }, sets: proj.sets.map((set) => ({ ...set })) }
    downloadDesignNotes(snapshot)
    showToast('已开始下载设计说明。')
  } catch (error) {
    console.error('设计说明导出失败', error)
    showToast('设计说明下载失败，请稍后重试。', true)
  } finally {
    exporting.value = ''
  }
}

async function handleExportPackage() {
  if (packProgress.active) return
  const proj = project.value
  const allReady = proj && STYLES.every((style) => proj.sets?.find((set) => set.key === style.key)?.artwork)
  if (!allReady) {
    showToast('三套图案都完成后才能打包整套文件。', true)
    return
  }
  packProgress.active = true
  packProgress.percent = 0
  packProgress.label = '正在整理文件…'
  packProgress.done = 0
  packProgress.total = 0
  const snapshot = { ...proj, info: { ...proj.info }, sets: proj.sets.map((set) => ({ ...set })) }
  const report = validPreflightReport()
  const options = report ? { preflightText: buildPreflightText(report, proj) } : {}
  try {
    await downloadFullPackage(
      snapshot,
      (progress) => {
        if (typeof progress?.percent === 'number') packProgress.percent = progress.percent
        if (progress?.label) packProgress.label = progress.label
        if (typeof progress?.done === 'number') packProgress.done = progress.done
        if (typeof progress?.total === 'number') packProgress.total = progress.total
      },
      options,
    )
    showToast(report ? '整套文件已打包完成，已附上检查单，开始下载。' : '整套文件已打包完成，开始下载。')
  } catch (error) {
    console.error('交付包打包失败', error)
    showToast('打包失败，请稍后重试。', true)
  } finally {
    packProgress.active = false
    packProgress.percent = 0
    packProgress.label = ''
  }
}

async function openPreview(productKey) {
  const proj = project.value
  const styleKey = activeStyle.value
  const set = proj?.sets?.find((item) => item.key === styleKey)
  if (!set?.artwork) {
    showToast('这一套还没有图案，不能预览印刷稿。', true)
    return
  }
  modalToken += 1
  const token = modalToken
  previewModal.open = true
  previewModal.loading = true
  previewModal.url = ''
  previewModal.productKey = productKey
  try {
    const img = await loadImage(set.artwork)
    await ensureFonts()
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    if (token !== modalToken) return
    const url = makePreviewUrl({
      artwork: img,
      info: proj.info,
      styleKey,
      productKey,
      mode: 'flat',
      design: set.design,
    })
    if (token !== modalToken) return
    previewModal.url = url
    previewModal.loading = false
  } catch (error) {
    console.error('印刷稿预览失败', error)
    if (token !== modalToken) return
    previewModal.loading = false
    previewModal.open = false
    showToast('预览生成失败，请稍后重试。', true)
  }
}

function closePreview() {
  modalToken += 1
  previewModal.open = false
  previewModal.loading = false
  previewModal.url = ''
}

onMounted(() => {
  applyTheme(theme.value, false)
  checkHealth()
  loadArchive()
  window.addEventListener('pagehide', handlePageHide)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('pagehide', handlePageHide)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div class="app-shell">
    <SiteHeader
      :view="view"
      :health="health"
      :has-project="hasProject"
      :project-title="project?.info?.key || ''"
      :theme="theme"
      @navigate="navigate"
      @toggle-theme="toggleTheme"
      @open-settings="openSettings"
    />

    <main class="app-main">
      <CreateView
        v-if="view === 'create'"
        :health="health"
        :loading="createLoading"
        :initial-theme="initialTheme"
        :initial-note="initialNote"
        :archive="archive"
        @generate="handleGenerate"
        @open-archive="handleOpenArchive"
        @delete-archive="handleDeleteArchive"
        @go-patterns="navigate('patterns')"
      />

      <PatternsView
        v-else-if="view === 'patterns'"
        :project="project"
        :active-style="activeStyle"
        :previews="previews"
        :generation="generation"
        :downloading="downloading"
        :settings="settings"
        @select-style="handleSelectStyle"
        @regenerate-all="regenerateAll"
        @regenerate-set="regenerateSet"
        @retry-set="retrySet"
        @restore-version="handleRestoreVersion"
        @download-pattern="handleDownloadPattern"
        @update-design="handleUpdateDesign"
        @reset-design="handleResetDesign"
        @sync-design-all="handleSyncDesignToAll"
        @notify="(text, err) => showToast(text, Boolean(err))"
        @go-products="navigate('products')"
        @go-create="navigate('create')"
      />

      <ProductsView
        v-else-if="view === 'products'"
        :project="project"
        :active-style="activeStyle"
        :previews="previews"
        :exporting="exporting"
        @select-style="handleSelectStyle"
        @open-preview="openPreview"
        @download-pdf="(productKey) => exportProduct('pdf', productKey)"
        @download-png="(productKey) => exportProduct('png', productKey)"
        @go-patterns="navigate('patterns')"
        @go-delivery="navigate('delivery')"
        @go-create="navigate('create')"
      />

      <DeliveryView
        v-else
        :project="project"
        :packaging="packProgress"
        :exporting="exporting"
        :preflight="preflight"
        @run-preflight="handleRunPreflight"
        @download-preflight="handleDownloadPreflight"
        @download-package="handleExportPackage"
        @download-csv="handleExportCsv"
        @download-notes="handleExportNotes"
        @go-products="navigate('products')"
        @go-patterns="navigate('patterns')"
        @go-create="navigate('create')"
      />
    </main>

    <PrintPreviewModal
      :open="previewModal.open"
      :preview-url="previewModal.url"
      :loading="previewModal.loading"
      :style-key="activeStyle"
      :product-key="previewModal.productKey"
      :info="project?.info || {}"
      :exporting="exporting"
      @close="closePreview"
      @download-pdf="exportProduct('pdf', previewModal.productKey)"
      @download-png="exportProduct('png', previewModal.productKey)"
    />

    <SettingsPanel
      :open="settingsOpen"
      :settings="settings"
      :health="health"
      @close="closeSettings"
      @save="handleSaveSettings"
      @notify="(text) => showToast(text)"
    />

    <Transition name="toast">
      <div v-if="toast.show" class="app-toast" :class="{ err: toast.err }" role="status" aria-live="polite">
        {{ toast.text }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-main {
  flex: 1;
  min-width: 0;
}

.app-toast {
  position: fixed;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%);
  z-index: 130;
  max-width: min(560px, calc(100vw - 32px));
  padding: 11px 18px;
  border-radius: 4px;
  background: var(--toast-bg);
  color: var(--toast-text);
  font-size: 13px;
  line-height: 1.65;
  letter-spacing: 0.02em;
  box-shadow: 0 16px 34px -14px var(--shadow-strong);
  text-align: center;
  pointer-events: none;
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.app-toast.err {
  background: var(--toast-err-bg);
  color: var(--toast-err-text);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

@media (max-width: 860px) {
  .app-toast {
    bottom: calc(76px + env(safe-area-inset-bottom));
    font-size: 12.5px;
    padding: 10px 14px;
  }
}
</style>
