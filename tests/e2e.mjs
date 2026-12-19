// 端到端测试：自动构建并启动生产服务（server/index.js），用 Playwright 驱动 Chromium 走通全流程。
// 真实调用模型服务：生图与对话各请求一次；其余界面流程使用本机生成的测试图案，不重复消耗生图额度。
// 可选环境变量：
//   SAIG_E2E_HEADED=1       显示浏览器窗口
//   SAIG_E2E_PORT=5299      指定测试服务端口
//   CHROME_PATH=...         指定 Chromium / Chrome 可执行文件路径
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { chromium } from 'playwright-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const outDir = path.join(__dirname, '.output')
fs.mkdirSync(outDir, { recursive: true })

const PORT = Number(process.env.SAIG_E2E_PORT || 5299)
const BASE = `http://127.0.0.1:${PORT}/`

function findChrome() {
  const candidates = []
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH)
  const pwRoot = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  if (fs.existsSync(pwRoot)) {
    for (const name of fs.readdirSync(pwRoot).filter((n) => /^chromium-\d+$/.test(n))) {
      candidates.push(path.join(pwRoot, name, 'chrome-win64', 'chrome.exe'))
      candidates.push(path.join(pwRoot, name, 'chrome-win', 'chrome.exe'))
      candidates.push(path.join(pwRoot, name, 'chrome-linux', 'chrome'))
      candidates.push(path.join(pwRoot, name, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
    }
  }
  candidates.push('C:/Program Files/Google/Chrome/Application/chrome.exe')
  candidates.push('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
  return candidates.find((file) => file && fs.existsSync(file)) || ''
}

function buildIfNeeded() {
  const dist = path.join(rootDir, 'dist', 'index.html')
  if (fs.existsSync(dist) && !process.env.SAIG_E2E_REBUILD) return
  console.log('未找到构建产物，先执行 npm run build …')
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) throw new Error('构建失败，无法继续端到端测试')
}

async function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${url}api/design/health`)
      if (res.ok) return await res.json()
    } catch {
      // 服务还在启动
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('生产服务未在预期时间内启动')
}

function startServer() {
  const child = spawn(process.execPath, [path.join(rootDir, 'server', 'index.js')], {
    cwd: rootDir,
    env: { ...process.env, SAIG_HOST: '127.0.0.1', SAIG_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (chunk) => (log += chunk))
  child.stderr.on('data', (chunk) => (log += chunk))
  child.getLog = () => log
  return child
}

const checks = []
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 300) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${String(detail).slice(0, 200)}` : ''}`)
}

const savedFiles = {}
let activeBrowser = null

async function saveDownload(download, filename) {
  const target = path.join(outDir, filename)
  await download.saveAs(target)
  savedFiles[filename] = target
  return target
}

// savedFiles 仅用于排障时定位最近一次下载的文件，保留最后一次运行的结果

async function main() {
  buildIfNeeded()

  const server = startServer()
  try {
    await waitForServer(BASE)
  } catch (error) {
    console.error(server.getLog())
    server.kill()
    throw error
  }
  try {
    await runFlow()
  } finally {
    if (activeBrowser) await activeBrowser.close().catch(() => {})
    server.kill()
  }
}

async function runFlow() {
  const browserPath = findChrome()
  if (!browserPath) throw new Error('未找到 Chromium / Chrome，可通过环境变量 CHROME_PATH 指定')
  const browser = await chromium.launch({ headless: !process.env.SAIG_E2E_HEADED, executablePath: browserPath })
  activeBrowser = browser
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()

  const errors = []
  const badResponses = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`))
  page.on('response', (res) => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url().replace(BASE, '/')}`)
  })

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)

  // ---------- 1. 选主题页 ----------
  const createInfo = await page.evaluate(() => ({
    themeCards: document.querySelectorAll('.theme-card').length,
    heroFacts: Boolean(document.querySelector('.hero-facts')),
    stylesBlock: Boolean(document.querySelector('.create-view .styles')),
    text: document.querySelector('.create-view')?.innerText || '',
  }))
  check(
    '选主题页：3 个常用主题，界面已精简',
    createInfo.themeCards === 3 && !createInfo.heroFacts && !createInfo.stylesBlock,
    `themeCards=${createInfo.themeCards}`,
  )
  await page.locator('.theme-card').first().click()
  const themeValue = await page.locator('#theme-input').inputValue()
  check('选主题页：点选主题卡片填入表单', themeValue === '黎黄陂路', themeValue)
  await page.locator('.point-chip', { hasText: '红砖清水墙' }).click()
  const noteValue = await page.locator('#note-input').inputValue()
  check('选主题页：建筑细节快捷填入', noteValue.includes('红砖清水墙'), noteValue)
  await page.screenshot({ path: path.join(outDir, 'e2e-create.png') })

  // ---------- 2. 右上角配置面板 ----------
  const settingsBtn = page.locator('.site-header .settings-btn')
  check('页头：右上角配置按钮可见', (await settingsBtn.count()) === 1 && (await settingsBtn.isVisible()))
  await settingsBtn.click()
  await page.waitForSelector('.cfg-panel', { timeout: 5000 })
  const cfgCards = await page.locator('.cfg-card').count()
  await page.locator('.cfg-card').nth(0).locator('.cfg-btn', { hasText: '测试连接' }).click()
  await page.waitForSelector('.cfg-card >> nth=0 >> .cfg-result', { timeout: 30000 })
  const imageResult = await page.locator('.cfg-card').nth(0).locator('.cfg-result').innerText()
  const imageOptions = await page.locator('#cfg-image-models option').count()
  check(
    '配置：生图服务测试连接并拉取模型列表',
    cfgCards === 2 && /连接正常/.test(imageResult) && imageOptions > 0,
    `${imageResult} · options=${imageOptions}`,
  )
  await page.locator('.cfg-card').nth(1).locator('.cfg-btn', { hasText: '测试对话' }).click()
  await page.waitForSelector('.cfg-card >> nth=1 >> .cfg-result.block', { timeout: 30000 })
  const chatResult = await page.locator('.cfg-card').nth(1).locator('.cfg-result.block').innerText()
  check('配置：对话模型测试通过', /连接正常/.test(chatResult), chatResult)
  await page.screenshot({ path: path.join(outDir, 'e2e-settings.png') })
  await page.locator('.cfg-foot .cfg-btn.primary').click()
  await page.waitForSelector('.cfg-panel', { state: 'detached', timeout: 5000 })
  check('配置：保存后写入 localStorage', Boolean(await page.evaluate(() => localStorage.getItem('saig-settings-v1'))))

  // 配置错误提示：面板内填入无效密钥
  await settingsBtn.click()
  await page.waitForSelector('.cfg-panel', { timeout: 5000 })
  await page.locator('.cfg-card').nth(1).locator('input[type="password"]').fill('sk-invalid-e2e-key')
  await page.locator('.cfg-card').nth(1).locator('.cfg-btn', { hasText: '测试对话' }).click()
  await page.waitForSelector('.cfg-card >> nth=1 >> .cfg-result.block', { timeout: 30000 })
  const badClass = await page.locator('.cfg-card').nth(1).locator('.cfg-result.block').getAttribute('class')
  check('配置：无效密钥给出失败提示', /bad/.test(badClass || ''))
  await page.locator('.cfg-foot .cfg-btn', { hasText: '恢复默认' }).click()
  await page.waitForTimeout(200)
  await page.locator('.cfg-foot .cfg-btn.primary').click()
  await page.waitForSelector('.cfg-panel', { state: 'detached', timeout: 5000 })

  // ---------- 3. 本机存档种子（使用测试图案，避免重复消耗生图额度） ----------
  await page.evaluate(async () => {
    const drawArt = (variant) => {
      const c = document.createElement('canvas')
      c.width = 720
      c.height = 720
      const x = c.getContext('2d')
      x.fillStyle = ['#F3EBD8', '#2B3F36', '#EFE2C6'][variant]
      x.fillRect(0, 0, 720, 720)
      x.fillStyle = ['#20323C', '#F4EAD4', '#1F3540'][variant]
      x.fillRect(110, 280, 500, 320)
      x.fillStyle = ['#B4472F', '#DCA547', '#CB5438'][variant]
      x.beginPath()
      x.moveTo(90, 280)
      x.lineTo(360, 120)
      x.lineTo(630, 280)
      x.closePath()
      x.fill()
      return c.toDataURL('image/jpeg', 0.86)
    }
    const styles = [
      {
        key: 'woodcut',
        palette: { bg: '#F3EBD8', ink: '#20323C', accent: '#B4472F', soft: '#C79743', cream: '#FBF5E7' },
      },
      { key: 'tile', palette: { bg: '#2B3F36', ink: '#F4EAD4', accent: '#DCA547', soft: '#C66B4D', cream: '#F7EEDB' } },
      {
        key: 'poster',
        palette: { bg: '#EFE2C6', ink: '#1F3540', accent: '#CB5438', soft: '#D6A13F', cream: '#FBF4E2' },
      },
    ]
    const sets = styles.map((s, i) => ({
      key: s.key,
      status: 'done',
      artwork: drawArt(i),
      prompt: 'e2e prompt',
      model: 'qwen-image-3.0-pro',
      generatedAt: new Date().toISOString(),
      source: 'live',
      error: '',
      idea: '',
      keywords: [],
      history: [],
      design: {
        palette: s.palette,
        title: '',
        en: '',
        subtitle: '',
        seal: '墨',
        frame: 'offset',
        texture: 1,
        stampOn: true,
        promptNote: '',
      },
    }))
    const info = {
      key: '黎黄陂路',
      slug: 'lihuangpi',
      en: 'LIHUANGPI ROAD',
      region: '武汉 · 江岸',
      era: '1900 年代起',
      line: '梧桐树影，红砖慢生活',
      subject: '红砖清水墙、拱券门窗、红瓦坡屋顶、梧桐树影',
      noteHint: '红砖',
      points: ['红砖清水墙'],
      references: [],
    }
    const savedAt = new Date().toISOString()
    const project = {
      info,
      note: '红砖清水墙',
      createdAt: savedAt,
      source: 'live',
      archiveId: 'arc_e2e',
      savedAt,
      sets,
    }
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('old-street-design', 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('index')) db.createObjectStore('index', { keyPath: 'id' })
      }
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(['projects', 'index'], 'readwrite')
        tx.objectStore('projects').put({ id: 'arc_e2e', savedAt, project })
        tx.objectStore('index').put({
          id: 'arc_e2e',
          savedAt,
          theme: '黎黄陂路',
          note: '红砖清水墙',
          readyCount: 3,
          totalCount: 3,
          thumb: sets[0].artwork,
        })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
    })
  })

  // 参考图与坏风格包（写入输出目录，供上传测试）
  const refDataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const x = c.getContext('2d')
    x.fillStyle = '#F0E6D2'
    x.fillRect(0, 0, 64, 64)
    x.fillStyle = '#8C2F24'
    x.fillRect(64, 0, 64, 64)
    x.fillStyle = '#D9A441'
    x.fillRect(0, 64, 64, 64)
    x.fillStyle = '#263B45'
    x.fillRect(64, 64, 64, 64)
    return c.toDataURL('image/png')
  })
  const refPath = path.join(outDir, 'e2e-ref-colors.png')
  fs.writeFileSync(refPath, Buffer.from(refDataUrl.split(',')[1], 'base64'))
  const badPackPath = path.join(outDir, 'e2e-bad-pack.json')
  fs.writeFileSync(badPackPath, JSON.stringify({ foo: 'bar' }), 'utf8')

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.archive-item', { timeout: 15000 })
  await page.screenshot({ path: path.join(outDir, 'e2e-create-archive.png') })
  await page.locator('.archive-item', { hasText: '黎黄陂路' }).first().locator('.arc-btn.primary').click()
  await page.waitForSelector('.studio-inspector', { timeout: 15000 })
  await page.waitForTimeout(1600)

  // ---------- 4. 元素编辑（Fabric.js） ----------
  check(
    '工作台：三栏、元素舞台与精简块就绪',
    (await page.locator('.element-stage').count()) === 1 &&
      (await page.locator('.spec-list').count()) === 0 &&
      (await page.locator('.idea-text').count()) === 0,
  )
  const readBefore = await page.locator('.el-readout').innerText()
  await page.locator('.el-nudge button[aria-label="上移"]').click()
  await page.locator('.el-nudge button[aria-label="右移"]').click()
  await page.waitForTimeout(300)
  const readAfter = await page.locator('.el-readout').innerText()
  check('元素：微调按钮更新坐标', /Y 76/.test(readAfter) && /X 52/.test(readAfter), `${readBefore} → ${readAfter}`)
  await page.locator('.el-tab', { hasText: '主标题' }).click()
  await page.waitForTimeout(350)
  const stageRect = await page.evaluate(() => {
    const rect = document.querySelector('.element-stage canvas.upper-canvas').getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  })
  const dragX = stageRect.x + stageRect.w * 0.52
  const dragY = stageRect.y + stageRect.h * 0.76
  await page.mouse.move(dragX, dragY)
  await page.mouse.down()
  await page.mouse.move(dragX - 40, dragY - 30, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const readDragged = await page.locator('.el-readout').innerText()
  check('元素：画布拖动主标题后坐标变化', readDragged !== readAfter, `${readAfter} → ${readDragged}`)
  await page.locator('.el-tab', { hasText: '印章' }).click()
  await page.locator('input[aria-label="印章旋转角度"]').evaluate((el) => {
    el.value = '18'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForTimeout(300)
  check('元素：印章旋转与自定义标记', (await page.locator('.custom-chip').count()) === 1)
  await page.screenshot({ path: path.join(outDir, 'e2e-elements.png') })

  // ---------- 5. AI 文案助手 ----------
  await page.locator('.ai-copy-btn').click()
  await page.waitForSelector('.ai-copy', { timeout: 3000 })
  await page.locator('.ai-copy input').fill('突出梧桐树影与红砖')
  await page.locator('.ai-copy-run').click()
  await page.waitForFunction(
    () => {
      const btn = document.querySelector('.ai-copy-run')
      return btn && !btn.disabled && btn.textContent.includes('生成')
    },
    { timeout: 40000 },
  )
  await page.waitForTimeout(500)
  const copyValues = await page
    .locator('.insp-section .text-field input')
    .evaluateAll((els) => els.map((el) => el.value))
  check(
    'AI 文案助手：生成并填入标题与文案',
    copyValues[0].length > 0 && copyValues[1].length > 0 && copyValues[2].length > 0,
    JSON.stringify(copyValues),
  )

  // ---------- 5B. 桌面端工作台增强：吸附 / 图层 / 历史 / 布局方案 / AI 调整 ----------
  const layerNames = () =>
    page.locator('.layer-row .layer-name').evaluateAll((els) => els.map((el) => el.textContent.replace(/\s+/g, '')))
  const layersBefore = await layerNames()
  check(
    '图层：四类元素按层级列出',
    layersBefore.length === 4 && /^印章/.test(layersBefore[0]) && /^副标题/.test(layersBefore[3]),
    JSON.stringify(layersBefore),
  )
  check('历史：初始状态重做按钮禁用', await page.locator('.hist-btn[aria-label="重做"]').isDisabled())
  await page.locator('.layer-btn[aria-label="置底主标题"]').click()
  await page.waitForTimeout(350)
  const layersMoved = await layerNames()
  check(
    '图层：置底主标题后层级顺序变化',
    /^主标题/.test(layersMoved[3]) && JSON.stringify(layersMoved) !== JSON.stringify(layersBefore),
    JSON.stringify(layersMoved),
  )
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(350)
  const layersUndo = await layerNames()
  const redoEnabled = !(await page.locator('.hist-btn[aria-label="重做"]').isDisabled())
  check(
    '历史：Ctrl+Z 撤销图层调整，重做按钮恢复可用',
    JSON.stringify(layersUndo) === JSON.stringify(layersBefore) && redoEnabled,
    JSON.stringify(layersUndo),
  )
  await page.keyboard.press('Control+Shift+z')
  await page.waitForTimeout(350)
  const layersRedo = await layerNames()
  check('历史：Ctrl+Shift+Z 重做图层调整', JSON.stringify(layersRedo) === JSON.stringify(layersMoved))
  await page.locator('.hist-btn[aria-label="撤销"]').click()
  await page.waitForTimeout(350)
  check('历史：顶栏撤销按钮恢复初始层级', JSON.stringify(await layerNames()) === JSON.stringify(layersBefore))

  // 拖拽吸附与参考线：把主标题拖到画面中心附近，应吸附到中轴并出现参考线
  await page.locator('.el-tab', { hasText: '主标题' }).click()
  await page.waitForTimeout(350)
  const snapRect = await page.evaluate(() => {
    const rect = document.querySelector('.element-stage canvas.upper-canvas').getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  })
  await page.mouse.move(snapRect.x + snapRect.w * 0.45, snapRect.y + snapRect.h * 0.7)
  await page.mouse.down()
  await page.mouse.move(snapRect.x + snapRect.w * 0.5, snapRect.y + snapRect.h * 0.5, { steps: 10 })
  await page.waitForTimeout(180)
  const guideCount = await page.locator('.snap-guide').count()
  await page.mouse.up()
  await page.waitForTimeout(400)
  const snapReadout = await page.locator('.el-readout').innerText()
  check(
    '拖拽：靠近中线自动吸附并显示参考线',
    guideCount > 0 && /X 50/.test(snapReadout) && /Y 50/.test(snapReadout),
    `guides=${guideCount} · ${snapReadout}`,
  )
  await page.locator('.hist-btn[aria-label="撤销"]').click()
  await page.waitForTimeout(400)
  const snapUndoReadout = await page.locator('.el-readout').innerText()
  check('历史：撤销拖拽吸附恢复原坐标', /X 45/.test(snapUndoReadout) && /Y 70/.test(snapUndoReadout), snapUndoReadout)

  // 工作台布局方案：预设、面板显隐与位置、分区显隐与排序、保存/切换/删除
  await page.locator('.wb-btn').click()
  await page.waitForSelector('.wb-panel', { timeout: 3000 })
  const presetCount = await page.locator('.wb-preset').count()
  await page.locator('.wb-preset', { hasText: '聚焦画布' }).click()
  await page.waitForTimeout(350)
  const focusState = {
    rail: await page.locator('.studio-rail').isVisible(),
    stage: await page.locator('.studio-stage').isVisible(),
    insp: await page.locator('.studio-inspector').isVisible(),
    cls: await page.locator('.studio-grid').getAttribute('class'),
  }
  await page.locator('.wb-preset', { hasText: '宽屏双栏' }).click()
  await page.waitForTimeout(350)
  const wideState = {
    rail: await page.locator('.studio-rail').isVisible(),
    insp: await page.locator('.studio-inspector').isVisible(),
    cls: await page.locator('.studio-grid').getAttribute('class'),
  }
  check(
    '布局方案：预设切换面板显隐与双栏排列',
    presetCount === 3 &&
      !focusState.rail &&
      focusState.stage &&
      focusState.insp &&
      /cols-2-insp/.test(focusState.cls || '') &&
      wideState.rail &&
      !wideState.insp &&
      /cols-2-rail/.test(wideState.cls || ''),
    JSON.stringify({ focusState, wideState }),
  )

  await page.locator('.wb-reset').click()
  await page.waitForTimeout(350)
  const restoredPanels =
    (await page.locator('.studio-rail').isVisible()) &&
    (await page.locator('.studio-stage').isVisible()) &&
    (await page.locator('.studio-inspector').isVisible())
  // 自定义分区：隐藏图层、把配色上移两次到最前
  await page.locator('.wb-sec-row', { hasText: '图层' }).locator('input').uncheck()
  await page.locator('.wb-sec-row', { hasText: '配色' }).locator('button[aria-label="上移配色分区"]').click()
  await page.locator('.wb-sec-row', { hasText: '配色' }).locator('button[aria-label="上移配色分区"]').click()
  await page.waitForTimeout(350)
  const hiddenLayer = (await page.locator('.insp-section h3', { hasText: '图层' }).count()) === 0
  await page.locator('.wb-name').fill('专注画布')
  await page.locator('.wb-save').click()
  await page.waitForTimeout(300)
  await page.locator('.wb-reset').click()
  await page.waitForTimeout(300)
  await page.locator('.wb-preset', { hasText: '宽屏双栏' }).click()
  await page.waitForTimeout(300)
  await page.locator('.wb-name').fill('宽屏排版')
  await page.locator('.wb-save').click()
  await page.waitForTimeout(300)
  const savedSchemes = await page.locator('.wb-scheme-item .wb-scheme-name').allInnerTexts()
  const storedLayouts = await page.evaluate(() => {
    const raw = localStorage.getItem('saig-workbench-layouts-v1')
    if (!raw) return null
    return JSON.parse(raw)
  })
  check(
    '布局方案：保存两套自定义方案并写入本地存储',
    restoredPanels &&
      hiddenLayer &&
      savedSchemes.length === 2 &&
      savedSchemes.includes('专注画布') &&
      savedSchemes.includes('宽屏排版') &&
      storedLayouts?.schemes?.length === 2,
    JSON.stringify(savedSchemes),
  )

  await page.locator('.wb-scheme-item', { hasText: '专注画布' }).locator('.wb-scheme-apply').click()
  await page.waitForTimeout(400)
  const schemeA = await page.evaluate(() => {
    const palette = [...document.querySelectorAll('.insp-section')].find((el) =>
      el.querySelector('h3')?.textContent.includes('配色'),
    )
    const elements = [...document.querySelectorAll('.insp-section')].find((el) =>
      el.querySelector('h3')?.textContent.includes('元素'),
    )
    const layers = [...document.querySelectorAll('.insp-section')].find((el) =>
      el.querySelector('h3')?.textContent.includes('图层'),
    )
    return {
      paletteTop: palette ? palette.getBoundingClientRect().top : -1,
      elementsTop: elements ? elements.getBoundingClientRect().top : -1,
      hasLayers: Boolean(layers),
    }
  })
  await page.locator('.wb-scheme-item', { hasText: '宽屏排版' }).locator('.wb-scheme-apply').click()
  await page.waitForTimeout(400)
  const schemeB = {
    insp: await page.locator('.studio-inspector').isVisible(),
    cls: await page.locator('.studio-grid').getAttribute('class'),
  }
  check(
    '布局方案：切换方案恢复分区显隐、排序与面板布局',
    schemeA.paletteTop > 0 &&
      schemeA.paletteTop < schemeA.elementsTop &&
      !schemeA.hasLayers &&
      !schemeB.insp &&
      /cols-2-rail/.test(schemeB.cls || ''),
    JSON.stringify({ schemeA, schemeB }),
  )

  await page.locator('.wb-scheme-item', { hasText: '宽屏排版' }).locator('.wb-scheme-del').click()
  await page.waitForTimeout(250)
  await page.locator('.wb-scheme-item', { hasText: '专注画布' }).locator('.wb-scheme-del').click()
  await page.waitForTimeout(250)
  const afterDelete = await page.locator('.wb-scheme-item').count()
  await page.locator('.wb-reset').click()
  await page.waitForTimeout(300)
  await page.locator('.wb-close').click()
  await page.waitForTimeout(300)
  const backToDefault =
    (await page.locator('.studio-inspector').isVisible()) &&
    /cols-3/.test((await page.locator('.studio-grid').getAttribute('class')) || '') &&
    (await page.locator('.insp-section h3', { hasText: '图层' }).count()) === 1
  check(
    '布局方案：删除方案并恢复默认布局',
    afterDelete === 0 && backToDefault && (await page.locator('.wb-panel').count()) === 0,
  )

  // AI 智能调整：模型返回非法 JSON 时由本地智能兜底，且可撤销
  await page.locator('.layer-row', { hasText: '主标题' }).locator('.layer-name').click()
  await page.waitForTimeout(350)
  const assistBefore = await page.locator('.el-readout').innerText()
  await page.route('**/api/design/chat', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ content: 'not-a-json-reply' }),
    })
  })
  await page.locator('.ai-assist-btn', { hasText: '排版优化' }).click()
  await page.waitForSelector('.ai-assist-log .ai-assist-entry', { timeout: 15000 })
  await page.waitForTimeout(450)
  const assistLog = await page.locator('.ai-assist-log').innerText()
  const assistAfter = await page.locator('.el-readout').innerText()
  check(
    'AI 智能调整：联网失败时本地兜底生效并记录日志',
    /排版优化/.test(assistLog) && /本地智能/.test(assistLog) && assistAfter !== assistBefore,
    `${assistBefore} → ${assistAfter} · ${assistLog.replace(/\s+/g, ' ').slice(0, 120)}`,
  )
  await page.locator('.hist-btn[aria-label="撤销"]').click()
  await page.waitForTimeout(450)
  const assistUndo = await page.locator('.el-readout').innerText()
  check('AI 智能调整：撤销后恢复调整前的元素参数', assistUndo === assistBefore, assistUndo)
  await page.unroute('**/api/design/chat')

  // ---------- 6. 配色 / 取色 / 风格包 ----------
  const hexValues = () => page.locator('.hex-input').evaluateAll((els) => els.map((el) => el.value))
  const beforeHex = await hexValues()
  await page.setInputFiles('input[aria-label="选择参考图取色"]', refPath)
  await page.waitForSelector('.ref-result', { timeout: 8000 })
  await page.waitForTimeout(700)
  const afterHex = await hexValues()
  check(
    '配色：参考图本机取色 5 色并应用',
    (await page.locator('.ref-swatch').count()) === 5 && JSON.stringify(afterHex) !== JSON.stringify(beforeHex),
    afterHex.join(','),
  )
  await page.locator('.ref-undo').click()
  await page.waitForTimeout(400)
  check('配色：取色撤回恢复原配色', JSON.stringify(await hexValues()) === JSON.stringify(beforeHex))

  await page.locator('.preset-tile[title="红砖旧梦"]').click()
  await page.locator('.frame-opt', { hasText: '双线画框' }).click()
  await page.locator('input[aria-label="纸纹强度"]').evaluate((el) => {
    el.value = '1.4'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.locator('.switch').click()
  await page.waitForTimeout(500)
  const exportDesign = {
    hex: await hexValues(),
    frame: (await page.locator('.frame-opt.active').innerText()).trim(),
    title: copyValues[0],
  }
  const [packDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.locator('.tool-btn', { hasText: '导出风格包' }).click(),
  ])
  const packPath = await saveDownload(packDownload, 'e2e-style-pack.json')
  const packRaw = fs.readFileSync(packPath, 'utf8')
  const pack = JSON.parse(packRaw)
  check(
    '风格包：导出包含配色、版式、元素坐标与文案',
    pack.kind === 'saig-style-pack' &&
      pack.design.frame === 'border' &&
      Math.abs(pack.design.texture - 1.4) < 0.001 &&
      pack.design.stampOn === false &&
      pack.design.layout.seal.rotate === 18 &&
      pack.design.layout.title.x !== 50 &&
      pack.design.title === exportDesign.title,
    JSON.stringify({ frame: pack.design.frame, layout: pack.design.layout, title: pack.design.title }).slice(0, 200),
  )
  check('风格包：不含密钥与图片数据', !/SAIG_API_KEY|apiKey|sk-[A-Za-z0-9]|data:image/i.test(packRaw))
  await page.locator('.insp-reset').click()
  await page.waitForTimeout(600)
  await page.setInputFiles('input[aria-label="导入风格包"]', packPath)
  await page.waitForTimeout(700)
  const imported = {
    hex: await hexValues(),
    frame: (await page.locator('.frame-opt.active').innerText()).trim(),
    title: await page.locator('.insp-section .text-field input').first().inputValue(),
  }
  check(
    '风格包：导入还原配色、画框与文案',
    JSON.stringify(imported.hex) === JSON.stringify(exportDesign.hex) &&
      imported.frame === '双线画框' &&
      imported.title === exportDesign.title,
    JSON.stringify(imported),
  )
  await page.setInputFiles('input[aria-label="导入风格包"]', badPackPath)
  await page.waitForTimeout(500)
  const badToast = await page
    .locator('.app-toast')
    .first()
    .innerText({ timeout: 1500 })
    .catch(() => '')
  check(
    '风格包：非法文件提示失败且不破坏设计',
    /风格包内容不完整|读取失败/.test(badToast) &&
      (await page.locator('.insp-section .text-field input').first().inputValue()) === exportDesign.title,
    badToast,
  )

  // ---------- 7. 同步到三套 ----------
  await page.locator('.style-item').nth(1).click()
  await page.waitForTimeout(500)
  await page.locator('.insp-section .text-field input').first().fill('花砖旧事')
  await page.waitForTimeout(300)
  await page.locator('.style-item').nth(0).click()
  await page.waitForTimeout(400)
  await page.locator('.tool-btn', { hasText: '同步到三套' }).click()
  await page.waitForTimeout(800)
  check('同步：三套均带自定义标记', (await page.locator('.custom-dot').count()) === 3)
  await page.locator('.style-item').nth(1).click()
  await page.waitForTimeout(600)
  const tileTitle = await page.locator('.insp-section .text-field input').first().inputValue()
  check(
    '同步：其余套继承视觉系统并保留自有文案',
    tileTitle === '花砖旧事' && JSON.stringify(await hexValues()) === JSON.stringify(exportDesign.hex),
    tileTitle,
  )
  await page.locator('.style-item').nth(0).click()
  await page.waitForTimeout(500)

  // ---------- 8. 视图切换与真实接口 ----------
  await page.locator('.view-tab', { hasText: '明信片' }).click()
  await page.waitForTimeout(1200)
  check(
    '工作台：切到明信片排版稿',
    await page.evaluate(() => Boolean(document.querySelector('.canvas-holder img')?.complete)),
  )
  await page.locator('.view-tab', { hasText: '图案原图' }).click()
  await page.waitForTimeout(600)
  check('工作台：切回原图恢复元素舞台', (await page.locator('.element-stage').count()) === 1)

  // ---------- 8B. 三类商品排版稿编辑回归 ----------
  const readLatestProject = () =>
    page.evaluate(async () => {
      const list = await new Promise((resolve) => {
        const req = indexedDB.open('old-street-design', 1)
        req.onsuccess = () => {
          const db = req.result
          const all = db.transaction('projects', 'readonly').objectStore('projects').getAll()
          all.onsuccess = () => {
            const rows = (all.result || [])
              .map((row) => row.project)
              .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
            db.close()
            resolve(rows)
          }
        }
      })
      return list[0] || null
    })
  const productViews = [
    { name: '明信片', w: 900, h: 619 },
    { name: '帆布袋', w: 900, h: 1016 },
    { name: '冰箱贴', w: 900, h: 691 },
  ]
  await page.locator('.view-tab', { hasText: '帆布袋' }).click()
  let toteReady = true
  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('.canvas-holder img')
        return img && img.complete && img.naturalWidth === 900 && img.naturalHeight === 1016
      },
      { timeout: 15000 },
    )
    .catch(() => {
      toteReady = false
    })
  const toteReadout0 = await page.locator('.el-readout').innerText()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(240)
  const toteReadout1 = await page.locator('.el-readout').innerText()
  check(
    '商品编辑：帆布袋排版稿加载正常且方向键可微调',
    toteReady && toteReadout1 !== toteReadout0,
    `${toteReadout0} -> ${toteReadout1}`,
  )

  const toteSrcBefore = await page.locator('.canvas-holder img').getAttribute('src')
  const titleInput = page.locator('.insp-section .text-field input').first()
  const enInput = page.locator('.en-input')
  await titleInput.fill('梧桐深处有人家')
  await enInput.fill('wutong lane')
  await enInput.blur()
  let totePreviewUpdated = true
  await page
    .waitForFunction(
      (prev) => {
        const img = document.querySelector('.canvas-holder img')
        return img && img.getAttribute('src') !== prev && img.complete
      },
      toteSrcBefore,
      { timeout: 12000 },
    )
    .catch(() => {
      totePreviewUpdated = false
    })
  await page.waitForTimeout(650)
  const savedAfterEdit = await readLatestProject()
  const savedWoodcut = savedAfterEdit?.sets?.find((item) => item.key === 'woodcut')?.design
  check(
    '商品编辑：修改文案后预览刷新并写入存档',
    totePreviewUpdated &&
      (await enInput.inputValue()) === 'WUTONG LANE' &&
      savedWoodcut?.title === '梧桐深处有人家' &&
      savedWoodcut?.en === 'WUTONG LANE',
    `preview=${totePreviewUpdated} saved=${savedWoodcut?.title}/${savedWoodcut?.en}`,
  )

  await titleInput.fill('一二三四五六七八九十十一十二十三')
  const boundaryTitle = await titleInput.inputValue()
  const hexInput = page.locator('.hex-input').first()
  const hexBefore = await hexInput.inputValue()
  await hexInput.fill('zzz')
  await hexInput.press('Enter')
  await hexInput.blur()
  await page.waitForTimeout(200)
  const hexAfter = await hexInput.inputValue()
  check(
    '商品编辑：边界值输入被正确校验（超长截断、非法色值回退）',
    boundaryTitle.length === 12 && hexAfter === hexBefore,
    `titleLen=${boundaryTitle.length} hex=${hexBefore}->${hexAfter}`,
  )

  for (const pv of productViews) {
    await page.locator('.view-tab', { hasText: pv.name }).click()
    let dimsOk = true
    await page
      .waitForFunction(
        ({ w, h }) => {
          const img = document.querySelector('.canvas-holder img')
          return img && img.complete && img.naturalWidth === w && img.naturalHeight === h
        },
        { w: pv.w, h: pv.h },
        { timeout: 15000 },
      )
      .catch(() => {
        dimsOk = false
      })
    await page.locator('.el-tab', { hasText: '印章' }).click()
    const sealReadout0 = await page.locator('.el-readout').innerText()
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(220)
    const sealReadout1 = await page.locator('.el-readout').innerText()
    await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(220)
    check(
      `商品编辑：${pv.name}视图加载与元素微调正常`,
      dimsOk && (await page.locator('.stage-wait').count()) === 0 && sealReadout1 !== sealReadout0,
      `${pv.w}x${pv.h} ${sealReadout0} -> ${sealReadout1}`,
    )
  }

  // 批量编辑：在明信片视图改配色并同步到三套
  await page.locator('.view-tab', { hasText: '明信片' }).click()
  await page.waitForTimeout(300)
  await page.locator('.preset-tile').nth(2).click()
  await page.locator('.tool-btn', { hasText: '同步到三套' }).click()
  await page.waitForTimeout(750)
  const syncedProject = await readLatestProject()
  const syncedPaletteBg = syncedProject?.sets?.map((item) => item.design?.palette?.bg).join(',')
  const syncedTileTitle = syncedProject?.sets?.find((item) => item.key === 'tile')?.design?.title
  check(
    '商品编辑：批量同步配色到三套且保留各自文案',
    Boolean(syncedPaletteBg) && new Set(syncedPaletteBg.split(',')).size === 1 && syncedTileTitle === '花砖旧事',
    `${syncedPaletteBg} | tile=${syncedTileTitle}`,
  )

  // 恢复前面步骤使用的自定义设计，避免影响后续导出检查
  await page.locator('.view-tab', { hasText: '图案原图' }).click()
  await page.waitForTimeout(300)
  await page.setInputFiles('input[aria-label="导入风格包"]', packPath)
  await page.waitForTimeout(700)
  await page.locator('.tool-btn', { hasText: '同步到三套' }).click()
  await page.waitForTimeout(700)
  check(
    '商品编辑：回归检查后恢复自定义设计',
    (await page.locator('.insp-section .text-field input').first().inputValue()) === exportDesign.title &&
      (await page.locator('.frame-opt.active').innerText()).trim() === '双线画框',
  )

  const live = await page.evaluate(async () => {
    const image = await fetch('/api/design/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: '黎黄陂路',
        style: 'woodcut',
        note: '红砖清水墙',
        adjust: '画面更暖一些',
        service: {},
      }),
    })
    const imageData = await image.json().catch(() => null)
    const bad = await fetch('/api/design/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: '黎黄陂路', style: 'woodcut', service: { apiKey: 'sk-invalid-e2e' } }),
    })
    const badData = await bad.json().catch(() => null)
    return {
      imageStatus: image.status,
      hasImage: Boolean(imageData?.dataUrl?.startsWith('data:image/')),
      model: imageData?.model,
      promptLen: imageData?.prompt?.length || 0,
      badStatus: bad.status,
      badError: badData?.error || '',
    }
  })
  check(
    '真实生图：生产服务代理生成成功',
    live.imageStatus === 200 && live.hasImage && live.model === 'qwen-image-3.0-pro' && live.promptLen > 100,
    JSON.stringify(live),
  )
  check(
    '真实生图：无效密钥被拦截且不回显密钥',
    live.badStatus === 503 && /密钥/.test(live.badError) && !live.badError.includes('sk-invalid-e2e'),
    live.badError,
  )

  // ---------- 9. 产品样机与单份导出 ----------
  await page.locator('.bar-primary').click()
  await page.waitForSelector('.products-view', { timeout: 10000 })
  await page.waitForTimeout(1500)
  const productTabs = await page.locator('.products-view .ptab').allInnerTexts()
  check(
    '产品样机：三款产品与样机加载',
    productTabs.length === 3 &&
      (await page.locator('.products-view .mockup-box img').evaluate((img) => img.complete && img.naturalWidth > 0)),
  )
  await page.locator('.products-view .ptab', { hasText: '帆布袋' }).click()
  await page.waitForTimeout(900)
  check('产品样机：切换到帆布袋', (await page.locator('.products-view .studio-inspector h2').innerText()) === '帆布袋')
  await page.locator('.products-view .ptab', { hasText: '明信片' }).click()
  await page.waitForTimeout(700)
  await page.locator('.btn-ink', { hasText: '预览印刷稿' }).click()
  await page.waitForSelector('.modal-panel .sheet img', { timeout: 30000 })
  await page.waitForFunction(
    () => {
      const img = document.querySelector('.modal-panel .sheet img')
      return img && img.complete && img.naturalWidth > 0
    },
    { timeout: 20000 },
  )
  check('产品样机：印刷稿预览弹窗正常', (await page.locator('.modal-panel .guide-trim').count()) === 1)
  await page.locator('.modal-panel .close-btn').click()
  await page.waitForSelector('.modal-panel', { state: 'detached', timeout: 5000 })
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.locator('.export-actions .btn-primary', { hasText: '下载 PDF' }).click(),
  ])
  const pdfPath = await saveDownload(pdfDownload, 'e2e-postcard.pdf')
  const pdfHead = fs.readFileSync(pdfPath).subarray(0, 5).toString('latin1')
  check(
    '产品样机：单份 PDF 印刷稿下载成功',
    pdfHead === '%PDF-' && fs.statSync(pdfPath).size > 50000,
    `${pdfDownload.suggestedFilename()} ${fs.statSync(pdfPath).size}B`,
  )
  await page.screenshot({ path: path.join(outDir, 'e2e-products.png') })

  // ---------- 10. 交付：预检、单文件与整套 ZIP ----------
  await page.locator('.products-view .bar-right .btn-primary').click()
  await page.waitForSelector('.delivery-view', { timeout: 10000 })
  const deliveryBlocks = await page.locator('.delivery-view .deliver-block').count()
  const legacyBlocks = await page.locator('.compliance-grid, .notes-grid, .source-table, .spec-table').count()
  check('交付文件：精简后保留整套包与预检', deliveryBlocks === 2 && legacyBlocks === 0, `blocks=${deliveryBlocks}`)
  await page.locator('.preflight-block .btn-primary').click()
  await page.waitForSelector('.pf-summary', { timeout: 120000 })
  await page.waitForTimeout(400)
  const pfText = await page.locator('.pf-summary').innerText()
  const pfRows = await page.locator('.pf-table-wrap tbody tr').count()
  check(
    '印前预检：9 份稿件全部通过',
    pfText.includes('全部通过') && pfRows === 9,
    `${pfRows} 行 · ${pfText.slice(0, 60)}`,
  )
  await page.screenshot({ path: path.join(outDir, 'e2e-delivery.png') })

  const [pfDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('.pf-actions .btn-line', { hasText: '下载检查单' }).click(),
  ])
  const pfPath = await saveDownload(pfDownload, 'e2e-preflight.txt')
  check('印前预检：检查单可下载且结论为通过', fs.readFileSync(pfPath, 'utf8').includes('全部通过'))

  const [zipDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 180000 }),
    page.locator('.zip-btn').click(),
  ])
  const zipPath = await saveDownload(zipDownload, 'e2e-package.zip')
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath))
  const entries = Object.values(zip.files).filter((f) => !f.dir)
  const pdfCount = entries.filter((f) => /^01_印刷稿_PDF\/.*\.pdf$/.test(f.name)).length
  const patternCount = entries.filter((f) => /^02_图案原图_带AI标识\/.*\.jpg$/.test(f.name)).length
  const names = entries.map((f) => f.name)
  const hasCsv = names.some((n) => /03_素材来源表\.csv$/.test(n))
  const hasNotes = names.some((n) => /04_设计说明\.txt$/.test(n))
  const hasPreflight = names.some((n) => /05_印前预检单\.txt$/.test(n))
  check(
    '整套 ZIP：9 PDF + 3 原图 + 来源表 + 设计说明 + 检查单',
    entries.length === 15 && pdfCount === 9 && patternCount === 3 && hasCsv && hasNotes && hasPreflight,
    `entries=${entries.length} pdf=${pdfCount} pattern=${patternCount}`,
  )

  const notesText = await zip.file(names.find((n) => /04_设计说明\.txt$/.test(n))).async('string')
  const csvText = await zip.file(names.find((n) => /03_素材来源表\.csv$/.test(n))).async('string')
  const preflightText = await zip.file(names.find((n) => /05_印前预检单\.txt$/.test(n))).async('string')
  check(
    '整套 ZIP：说明/来源表记录自定义设计，且无“演示”字样',
    notesText.includes('双线画框') &&
      notesText.includes(exportDesign.title) &&
      csvText.includes('版式与配色自定义') &&
      preflightText.includes('全部通过') &&
      !notesText.includes('演示') &&
      !csvText.includes('演示') &&
      !preflightText.includes('演示'),
    `notes=${notesText.length} csv=${csvText.length}`,
  )
  const apiKey = (fs.readFileSync(path.join(rootDir, '.env.local'), 'utf8').match(/SAIG_API_KEY\s*=\s*(.+)/) ||
    [])[1]?.trim()
  const zipTextBlob = [notesText, csvText, preflightText].join('\n')
  check('整套 ZIP：不含密钥', !(apiKey && zipTextBlob.includes(apiKey)) && !/SAIG_API_KEY\s*=/.test(zipTextBlob))

  // ---------- 11. 主题与手机端 ----------
  const themeBefore = await page.evaluate(() => document.documentElement.dataset.theme)
  await page.locator('.theme-toggle').click()
  await page.waitForTimeout(450)
  const themeAfter = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('saig-theme'),
  }))
  check(
    '主题：切换并记住偏好',
    themeAfter.theme !== themeBefore && themeAfter.stored === themeAfter.theme,
    JSON.stringify(themeAfter),
  )
  await page.locator('.theme-toggle').click()
  await page.waitForTimeout(350)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(600)
  await page.locator('.site-header').scrollIntoViewIfNeeded()
  const mobile = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth
    const rect = document.querySelector('.site-header .settings-btn')?.getBoundingClientRect()
    return { overflow, rect: rect ? { l: Math.round(rect.left), r: Math.round(rect.right) } : null }
  })
  check(
    '手机端：无横向溢出且右上角配置按钮可达',
    mobile.overflow <= 1 && mobile.rect && mobile.rect.l >= 0 && mobile.rect.r <= 390,
    JSON.stringify(mobile),
  )
  await page.locator('.site-header .settings-btn').click()
  await page.waitForSelector('.cfg-panel', { timeout: 5000 })
  await page.waitForTimeout(300)
  const mobileCfgWidth = await page.locator('.cfg-panel').evaluate((el) => Math.round(el.getBoundingClientRect().width))
  check('手机端：配置抽屉全宽', mobileCfgWidth === 390, `width=${mobileCfgWidth}`)
  await page.screenshot({ path: path.join(outDir, 'e2e-mobile-settings.png') })
  await page.locator('.cfg-foot .cfg-btn', { hasText: '取消' }).click()
  await page.waitForSelector('.cfg-panel', { state: 'detached', timeout: 5000 })
  await page.setViewportSize({ width: 1440, height: 900 })

  // ---------- 12. 健康检查与控制台 ----------
  const health = await page.evaluate(async () => (await fetch('/api/design/health')).json())
  check(
    '健康接口：生图与对话均可配置',
    health?.ok === true && health?.configured === true && health?.chatConfigured === true,
    JSON.stringify(health),
  )
  const realErrors = errors.filter(
    (text) => !/Failed to load resource: the server responded with a status of (401|403|502|503)/.test(text),
  )
  check('无控制台错误与页面异常', realErrors.length === 0, realErrors.slice(0, 4).join(' | '))
  const unexpected = badResponses.filter((r) => !/\/api\/design\/(chat|image|models)/.test(r) && !/\/favicon/.test(r))
  check('无意外 4xx / 5xx 请求', unexpected.length === 0, unexpected.slice(0, 4).join(' | '))

  await browser.close()

  const failed = checks.filter((c) => !c.ok)
  fs.writeFileSync(
    path.join(outDir, 'e2e-result.json'),
    JSON.stringify(
      {
        time: new Date().toISOString(),
        base: BASE,
        passed: checks.length - failed.length,
        total: checks.length,
        checks,
        errors,
        badResponses,
      },
      null,
      2,
    ),
    'utf8',
  )
  console.log(`\nSUMMARY ${checks.length - failed.length}/${checks.length} passed`)
  if (failed.length) {
    console.log('FAILED:', failed.map((item) => item.name).join('; '))
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('端到端测试异常终止：', error)
  process.exitCode = 1
})
