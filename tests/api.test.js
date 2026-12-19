import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from '../server/app.js'
import { parseEnvText } from '../server/env.js'
import {
  IMAGE_MODEL,
  PRESET_THEMES,
  PRODUCTS,
  STYLES,
  buildCopy,
  buildImagePrompt,
  defaultDesign,
  designHasChanges,
  designMeta,
  designSignature,
  fixFilter,
  fixHasChanges,
  fixSummary,
  layoutHasChanges,
  layoutSummary,
  mergeLayoutPatch,
  outputNames,
  productMetrics,
  resolveTheme,
  sanitizeDesign,
  sanitizeLayout,
  sanitizeNote,
  sanitizeTheme,
} from '../src/shared/studio.js'
import { defaultSettings, maskKey, sanitizeSettings, servicePayload } from '../src/shared/settings.js'
import { extractPaletteFromPixels, hexToRgb, rgbToHex } from '../src/shared/palette.js'
import { buildSnapTargets, clampElementPosition, computeSnap } from '../src/shared/snap.js'
import { createHistory } from '../src/shared/history.js'
import {
  WORKBENCH_PRESETS,
  WORKBENCH_SECTIONS,
  addWorkbenchScheme,
  applyWorkbenchScheme,
  defaultWorkbenchLayout,
  loadWorkbenchState,
  removeWorkbenchScheme,
  sanitizeWorkbenchLayout,
  saveWorkbenchState,
} from '../src/shared/workbench.js'
import {
  ASSIST_ACTIONS,
  analyzePixels,
  applyAssistPatch,
  describeAssistChanges,
  parseAssistReply,
  planAssist,
  repairFromStats,
} from '../src/shared/assist.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 本地模拟上游模型服务：不联网、不消耗真实额度。 */
function createMockUpstream() {
  const state = { imageCalls: 0, chatCalls: 0, lastPrompt: '' }
  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0]
    const auth = req.headers.authorization || ''
    if (auth === 'Bearer sk-invalid') {
      res.statusCode = 401
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: { message: 'invalid api key sk-invalid-secret' } }))
      return
    }
    if (url === '/v1/models') {
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          data: [{ id: 'qwen-image-3.0-pro' }, { id: 'deepseek-v4.1-flash' }, { id: 'qwen3.8-flash' }],
        }),
      )
      return
    }
    if (url === '/v1/chat/completions' && req.method === 'POST') {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        state.chatCalls += 1
        let body
        try {
          body = JSON.parse(raw)
        } catch {
          body = {}
        }
        if (body.model === 'not-exist-model') {
          res.statusCode = 404
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: { message: 'model not found' } }))
          return
        }
        res.setHeader('Content-Type', 'application/json')
        res.end(
          JSON.stringify({
            model: body.model,
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: '{"title":"黎黄陂路","en":"LIHUANGPI ROAD","subtitle":"梧桐树影"}',
                },
              },
            ],
          }),
        )
      })
      return
    }
    if (url === '/v1/images/generations' && req.method === 'POST') {
      let raw = ''
      req.on('data', (chunk) => (raw += chunk))
      req.on('end', () => {
        state.imageCalls += 1
        let body
        try {
          body = JSON.parse(raw)
        } catch {
          body = {}
        }
        state.lastPrompt = body.prompt || ''
        const port = server.address().port
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ data: [{ url: `http://127.0.0.1:${port}/img.png` }] }))
      })
      return
    }
    if (url === '/img.png') {
      res.setHeader('Content-Type', 'image/png')
      res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]))
      return
    }
    res.statusCode = 404
    res.end('not found')
  })
  return { server, state }
}

let mock = null
let mockBase = ''
let server = null
let base = ''
let distDir = ''

async function api(method, url, body) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(base + url, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  let json
  try {
    json = await res.json()
  } catch {
    json = null
  }
  return { status: res.status, json, res }
}

test.before(async () => {
  mock = createMockUpstream()
  await new Promise((resolve) => {
    mock.server.listen(0, '127.0.0.1', resolve)
  })
  mockBase = `http://127.0.0.1:${mock.server.address().port}/v1`

  // 临时静态目录，避免依赖真实构建产物
  distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saig22-dist-'))
  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true })
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><body><div id="app">老街文创</div></body></html>',
  )
  fs.writeFileSync(path.join(distDir, 'assets', 'index-abc12345.js'), 'console.log("ok")')

  const ctx = createApp({ distDir, envApiKey: 'sk-env-default-key' })
  server = ctx.server
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  base = `http://127.0.0.1:${server.address().port}`
})

test.after(async () => {
  await new Promise((resolve) => server.close(resolve))
  await new Promise((resolve) => mock.server.close(resolve))
  fs.rmSync(distDir, { recursive: true, force: true })
})

test('01 健康接口：服务端密钥生效并返回默认配置', async () => {
  const health = await api('GET', '/api/design/health')
  assert.equal(health.status, 200)
  assert.equal(health.json.ok, true)
  assert.equal(health.json.configured, true)
  assert.equal(health.json.chatConfigured, true)
  assert.equal(health.json.model, IMAGE_MODEL)
  assert.equal(health.json.defaults.imageBase, 'https://llm.markyin.com/v1')
  assert.equal(health.res.headers.get('cache-control'), 'no-store')

  const custom = await api('POST', '/api/design/health', {
    service: { apiKey: '', model: 'qwen-image-2.0-pro' },
    chat: { apiKey: 'sk-chat-only', model: 'deepseek-v4.1-flash' },
  })
  assert.equal(custom.status, 200)
  assert.equal(custom.json.configured, true)
  assert.equal(custom.json.model, 'qwen-image-2.0-pro')
  assert.equal(custom.json.chatModel, 'deepseek-v4.1-flash')
})

test('02 未配置密钥时：健康检查为未配置，生成类接口返回 503 引导', async () => {
  const emptyCtx = createApp({ distDir, envApiKey: '' })
  const emptyServer = emptyCtx.server
  await new Promise((resolve) => emptyServer.listen(0, '127.0.0.1', resolve))
  const emptyBase = `http://127.0.0.1:${emptyServer.address().port}`
  try {
    const health = await (await fetch(`${emptyBase}/api/design/health`)).json()
    assert.equal(health.configured, false)
    assert.equal(health.chatConfigured, false)

    const models = await fetch(`${emptyBase}/api/design/models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service: { baseUrl: mockBase, apiKey: '' } }),
    })
    assert.equal(models.status, 503)
    assert.match((await models.json()).error, /API Key/)

    const image = await fetch(`${emptyBase}/api/design/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: '黎黄陂路', style: 'woodcut', service: { baseUrl: mockBase, apiKey: '' } }),
    })
    assert.equal(image.status, 503)
    assert.match((await image.json()).error, /密钥/)

    // 右上角配置填写的 Key 可以直接使用
    const withKey = await fetch(`${emptyBase}/api/design/models`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service: { baseUrl: mockBase, apiKey: 'sk-user-key' } }),
    })
    assert.equal(withKey.status, 200)
    const data = await withKey.json()
    assert.equal(data.models.length, 3)
    assert.deepEqual(data.image, ['qwen-image-3.0-pro'])
    assert.deepEqual(data.chat, ['deepseek-v4.1-flash', 'qwen3.8-flash'])
  } finally {
    await new Promise((resolve) => emptyServer.close(resolve))
  }
})

test('03 模型列表：区分生图 / 对话模型，非法密钥映射为 503 且不回显密钥', async () => {
  const ok = await api('POST', '/api/design/models', { service: { baseUrl: mockBase } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, true)
  assert.ok(ok.json.image.includes('qwen-image-3.0-pro'))
  assert.ok(ok.json.chat.includes('deepseek-v4.1-flash'))

  const bad = await api('POST', '/api/design/models', { service: { baseUrl: mockBase, apiKey: 'sk-invalid' } })
  assert.equal(bad.status, 503)
  assert.match(bad.json.error, /密钥未通过验证/)
  assert.equal(JSON.stringify(bad.json).includes('sk-invalid'), false)

  const badJson = await api('POST', '/api/design/models', '{not-json')
  assert.equal(badJson.status, 400)
})

test('04 对话接口：返回模型回复，过滤非法消息，错误模型提示更换', async () => {
  const before = mock.state.chatCalls
  const ok = await api('POST', '/api/design/chat', {
    service: { baseUrl: mockBase, model: 'deepseek-v4.1-flash', apiKey: 'sk-user', temperature: 0.4 },
    messages: [
      { role: 'system', content: '提示' },
      { role: 'user', content: '生成文案' },
      { role: 'hacker', content: '非法角色应被忽略' },
      { role: 'assistant', content: 123 },
    ],
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, true)
  assert.equal(ok.json.model, 'deepseek-v4.1-flash')
  assert.match(ok.json.content, /黎黄陂路/)
  assert.equal(mock.state.chatCalls, before + 1)

  const noMessages = await api('POST', '/api/design/chat', { service: { baseUrl: mockBase }, messages: [] })
  assert.equal(noMessages.status, 400)
  assert.match(noMessages.json.error, /缺少对话内容/)

  const missingModel = await api('POST', '/api/design/chat', {
    service: { baseUrl: mockBase, model: 'not-exist-model' },
    messages: [{ role: 'user', content: 'hi' }],
  })
  assert.equal(missingModel.status, 502)
  assert.match(missingModel.json.error, /对话模型不存在/)

  const badKey = await api('POST', '/api/design/chat', {
    service: { baseUrl: mockBase, apiKey: 'sk-invalid' },
    messages: [{ role: 'user', content: 'hi' }],
  })
  assert.equal(badKey.status, 503)
  assert.match(badKey.json.error, /对话模型密钥未通过验证/)
  assert.equal(JSON.stringify(badKey.json).includes('sk-invalid'), false)
})

test('05 生图代理：校验主题与风格，返回图片 DataURL 与提示词', async () => {
  const before = mock.state.imageCalls
  const ok = await api('POST', '/api/design/image', {
    theme: '黎黄陂路',
    style: 'tile',
    note: '红砖清水墙',
    adjust: '画面更暖',
    service: { baseUrl: mockBase, model: 'qwen-image-3.0-pro' },
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.ok, undefined)
  assert.equal(ok.json.model, 'qwen-image-3.0-pro')
  assert.equal(ok.json.theme, '黎黄陂路')
  assert.equal(ok.json.style, 'tile')
  assert.match(ok.json.dataUrl, /^data:image\/png;base64,/)
  assert.equal(mock.state.imageCalls, before + 1)
  assert.match(mock.state.lastPrompt, /黎黄陂路/)
  assert.match(mock.state.lastPrompt, /红砖清水墙/)
  assert.match(mock.state.lastPrompt, /画面更暖/)

  const emptyTheme = await api('POST', '/api/design/image', {
    theme: '   ',
    style: 'woodcut',
    service: { baseUrl: mockBase },
  })
  assert.equal(emptyTheme.status, 400)
  assert.match(emptyTheme.json.error, /主题/)

  const badStyle = await api('POST', '/api/design/image', {
    theme: '黎黄陂路',
    style: 'sketch',
    service: { baseUrl: mockBase },
  })
  assert.equal(badStyle.status, 400)
  assert.match(badStyle.json.error, /风格/)

  const badKey = await api('POST', '/api/design/image', {
    theme: '黎黄陂路',
    style: 'woodcut',
    service: { baseUrl: mockBase, apiKey: 'sk-invalid' },
  })
  assert.equal(badKey.status, 503)
  assert.equal(JSON.stringify(badKey.json).includes('sk-invalid'), false)
})

test('06 未知接口与非法方法返回统一 JSON', async () => {
  const unknown = await api('GET', '/api/design/unknown')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error, '接口不存在')

  const wrongMethod = await api('GET', '/api/design/image')
  assert.equal(wrongMethod.status, 404)

  const otherApi = await api('GET', '/api/other')
  assert.equal(otherApi.status, 404)
})

test('07 静态托管：首页、哈希资源缓存、SPA 回退与目录穿越防护', async () => {
  const index = await fetch(`${base}/`)
  assert.equal(index.status, 200)
  assert.match(index.headers.get('content-type'), /text\/html/)
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff')
  assert.match(await index.text(), /老街文创/)

  const asset = await fetch(`${base}/assets/index-abc12345.js`)
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('content-type'), /text\/javascript/)
  assert.match(asset.headers.get('cache-control'), /immutable/)

  const spa = await fetch(`${base}/some/client/route`)
  assert.equal(spa.status, 200)
  assert.match(await spa.text(), /老街文创/)

  const missingAsset = await fetch(`${base}/assets/missing-12345678.js`)
  assert.equal(missingAsset.status, 404)

  const traversal = await fetch(`${base}/..%2f..%2fpackage.json`)
  assert.ok([400, 404].includes(traversal.status))
  const traversalBody = await traversal.text()
  assert.equal(traversalBody.includes('saig-old-street-design-assistant'), false)
})

test('08 主题与提示词：三套风格提示词均含原貌约束与禁止文字要求', () => {
  assert.equal(PRESET_THEMES.length, 3)
  assert.equal(STYLES.length, 3)
  assert.equal(PRODUCTS.length, 3)
  const bagong = resolveTheme('巴公房子')
  assert.equal(bagong.slug, 'bagong')
  assert.equal(bagong.isPreset, true)
  assert.match(bagong.subject, /三层/)
  const custom = resolveTheme('  汉正街  ')
  assert.equal(custom.key, '汉正街')
  assert.equal(custom.slug, 'custom')
  assert.equal(custom.isPreset, false)
  assert.equal(sanitizeTheme('  <script>老街\n名</script>  '), 'script老街 名/script')
  assert.equal(sanitizeNote('  红砖  清水墙\n ').includes('\n'), false)

  for (const style of STYLES) {
    const prompt = buildImagePrompt({ theme: bagong, styleKey: style.key, note: '红砖清水墙', adjust: '更暖' })
    assert.match(prompt, /巴公房子/)
    assert.match(prompt, /真实原貌/)
    assert.match(prompt, /不得出现任何文字/)
    assert.match(prompt, /红砖清水墙/)
    assert.match(prompt, /更暖/)
    assert.ok(prompt.length > 120)
  }
  assert.equal(buildCopy(bagong, 'tile').keywords.length, 3)
})

test('09 产品尺寸与像素：三款产品 300dpi 出血尺寸准确', () => {
  const postcard = productMetrics(PRODUCTS.find((p) => p.key === 'postcard'))
  assert.deepEqual(postcard, { printW: 154, printH: 106, pxW: 1819, pxH: 1252 })
  const tote = productMetrics(PRODUCTS.find((p) => p.key === 'tote'))
  assert.deepEqual(tote, { printW: 310, printH: 350, pxW: 3661, pxH: 4134 })
  const magnet = productMetrics(PRODUCTS.find((p) => p.key === 'magnet'))
  assert.deepEqual(magnet, { printW: 86, printH: 66, pxW: 1016, pxH: 780 })

  const names = outputNames(resolveTheme('黎黄陂路'), 'woodcut', 'postcard')
  assert.equal(names.pattern, 'lihuangpi_woodcut_pattern_2048.jpg')
  assert.equal(names.pdf, 'lihuangpi_woodcut_postcard_300dpi_bleed.pdf')
  assert.equal(names.png, 'lihuangpi_woodcut_postcard_300dpi_bleed.png')
  assert.equal(outputNames({ key: '汉正街', slug: 'custom' }, 'tile', 'tote').pdf, 'laojie_tile_tote_300dpi_bleed.pdf')
})

test('10 设计模型：清洗文案、配色、纸纹与元素布局，并识别自定义改动', () => {
  const base = defaultDesign('woodcut')
  assert.equal(designHasChanges('woodcut', base), false)
  assert.equal(layoutHasChanges(base.layout), false)

  const design = sanitizeDesign('woodcut', {
    title: '  黎黄陂路太长了一定要被截断的标题  ',
    en: 'lihuangpi road',
    subtitle: '梧桐树影',
    seal: '墨以',
    frame: 'border',
    texture: 5,
    stampOn: false,
    promptNote: '略暖',
    palette: { bg: '#abcdef', ink: 'bad', accent: '#112233' },
    layout: { title: { x: 200, y: 10, scale: 9 }, seal: { x: 80, y: 20, scale: 1, rotate: 99 } },
  })
  assert.equal(Array.from(design.title).length, 12)
  assert.equal(design.en, 'LIHUANGPI ROAD')
  assert.equal(design.subtitle, '梧桐树影')
  assert.equal(design.seal, '墨以')
  assert.equal(design.frame, 'border')
  assert.equal(design.texture, 2)
  assert.equal(design.stampOn, false)
  assert.equal(design.palette.bg, '#ABCDEF')
  assert.equal(design.palette.accent, '#112233')
  assert.equal(design.palette.ink, base.palette.ink)
  assert.equal(design.layout.title.x, 94)
  assert.equal(design.layout.title.y, 10)
  assert.equal(design.layout.title.scale, 1.8)
  assert.equal(design.layout.seal.rotate, 45)
  assert.equal(designHasChanges('woodcut', design), true)
  assert.notEqual(designSignature('woodcut', design), designSignature('woodcut', base))

  const meta = designMeta(resolveTheme('黎黄陂路'), design)
  assert.equal(meta.key, design.title)
  assert.equal(meta.en, 'LIHUANGPI ROAD')
  assert.equal(meta.line, '梧桐树影')

  const fixed = sanitizeLayout({ title: { x: 'abc' } })
  assert.equal(fixed.title.x, 50)
  assert.equal(fixed.title.y, 78)
  assert.equal(fixed.seal.rotate, 0)
})

test('11 用户配置：清洗地址/模型/超时/创意度与密钥回退', () => {
  const base = defaultSettings()
  assert.equal(base.image.model, 'qwen-image-3.0-pro')
  assert.equal(base.chat.apiKey, '')

  const clean = sanitizeSettings({
    image: { baseUrl: 'javascript:alert(1)', model: 'bad model name!!', apiKey: '  sk-abc  ', timeoutSec: 9999 },
    chat: { baseUrl: 'https://a.example/v1///', model: 'glm-5.4', temperature: -3 },
  })
  assert.equal(clean.image.baseUrl, base.image.baseUrl)
  assert.equal(clean.image.model, base.image.model)
  assert.equal(clean.image.apiKey, 'sk-abc')
  assert.equal(clean.image.timeoutSec, 300)
  assert.equal(clean.chat.baseUrl, 'https://a.example/v1')
  assert.equal(clean.chat.model, 'glm-5.4')
  assert.equal(clean.chat.temperature, 0)
  assert.equal(sanitizeSettings(null).image.model, base.image.model)

  const payload = servicePayload({ image: { apiKey: 'sk-image' }, chat: {} }, 'chat')
  assert.equal(payload.apiKey, 'sk-image', '对话 Key 留空时应回退到已填写的生图 Key')
  assert.equal(maskKey('sk-1234567890'), 'sk-••••7890')
  assert.equal(maskKey('short'), '••••••')
})

test('12 参考图取色：四色像素映射为五色版式配色并保证对比度', () => {
  assert.equal(rgbToHex(hexToRgb('#ff0000')), '#FF0000')
  assert.equal(extractPaletteFromPixels(new Uint8Array(4)), null)

  const pixels = new Uint8ClampedArray(256 * 4)
  for (let i = 0; i < 256; i += 1) {
    const [r, g, b] = i < 64 ? [240, 230, 210] : i < 128 ? [140, 47, 36] : i < 192 ? [217, 164, 65] : [38, 59, 69]
    pixels[i * 4] = r
    pixels[i * 4 + 1] = g
    pixels[i * 4 + 2] = b
    pixels[i * 4 + 3] = 255
  }
  const extracted = extractPaletteFromPixels(pixels)
  assert.ok(extracted)
  assert.equal(extracted.swatches.length, 5)
  for (const key of ['bg', 'ink', 'accent', 'soft', 'cream']) {
    assert.match(extracted.palette[key], /^#[0-9A-F]{6}$/)
  }
  assert.notEqual(extracted.palette.bg, extracted.palette.ink)
})

test('13 环境变量解析：忽略注释、去引号且不覆盖进程已有变量', () => {
  const parsed = parseEnvText('# 注释\nSAIG_API_KEY="sk-demo-key"\nSAIG_HOST=0.0.0.0\nEMPTY=\n')
  assert.equal(parsed.SAIG_API_KEY, 'sk-demo-key')
  assert.equal(parsed.SAIG_HOST, '0.0.0.0')
  assert.equal(parsed.EMPTY, '')
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '# 注释'), false)
})

test('14 图层层级与画质修正：z 序清洗、摘要、滤镜与签名稳定', () => {
  const base = defaultDesign('woodcut')
  assert.equal(base.layout.title.z, 3)
  assert.equal(base.layout.seal.z, 4)
  assert.deepEqual(base.fix, { contrast: 1, saturate: 1, smooth: 0 })

  const zClean = sanitizeLayout({
    title: { z: '3.7' },
    en: { z: 99 },
    subtitle: { z: 0 },
    seal: { z: 'bad' },
  })
  assert.equal(zClean.title.z, 4)
  assert.equal(zClean.en.z, 10)
  assert.equal(zClean.subtitle.z, 1)
  assert.equal(zClean.seal.z, 4)

  const reordered = sanitizeLayout({ title: { z: 1 } })
  assert.equal(layoutHasChanges(reordered), true)
  assert.match(layoutSummary(reordered), /主标题.*图层 1/)
  assert.equal(layoutHasChanges(defaultDesign('woodcut').layout), false)

  const fix = sanitizeDesign('woodcut', { fix: { contrast: 9, saturate: 0.1, smooth: -2 } })
  assert.deepEqual(fix.fix, { contrast: 1.25, saturate: 0.7, smooth: 0 })
  assert.equal(fixHasChanges(fix.fix), true)
  assert.equal(fixFilter(defaultDesign('woodcut').fix), 'none')
  assert.equal(fixFilter({ contrast: 1.1, saturate: 1.2, smooth: 0.5 }), 'contrast(1.1) saturate(1.2) blur(0.30px)')
  assert.equal(fixSummary({ contrast: 1.1, saturate: 1.05, smooth: 0.2 }), '对比度 110% / 饱和度 105% / 柔化 20%')

  assert.equal(designHasChanges('woodcut', defaultDesign('woodcut')), false)
  assert.equal(designHasChanges('woodcut', { ...base, fix: { ...base.fix, contrast: 1.1 } }), true)
  // 属性顺序不同但规范化后等价的布局不应误判为自定义
  const shuffled = {
    ...base,
    layout: {
      seal: { ...base.layout.seal },
      subtitle: { ...base.layout.subtitle },
      en: { ...base.layout.en },
      title: { ...base.layout.title },
    },
  }
  assert.equal(designHasChanges('woodcut', shuffled), false)
  assert.equal(designSignature('woodcut', shuffled), designSignature('woodcut', base))
})

test('15 拖拽吸附：参考线吸附、网格吸附、边界限制与目标生成', () => {
  const snapped = computeSnap({ x: 50.6, y: 20, xs: [50], ys: [25], threshold: 1.5 })
  assert.equal(snapped.x, 50)
  assert.equal(snapped.snappedX, true)
  assert.equal(snapped.y, 20)
  assert.equal(snapped.snappedY, false)
  assert.deepEqual(snapped.guides, [{ axis: 'x', value: 50, source: 'guide' }])

  const grid = computeSnap({ x: 44.2, y: 20, xs: [], ys: [], threshold: 1.5, grid: 5 })
  assert.equal(grid.x, 45)
  assert.equal(grid.guides[0].source, 'grid')

  const clamped = computeSnap({ x: 2, y: 120, xs: [], ys: [] })
  assert.deepEqual([clamped.x, clamped.y], [6, 94])
  assert.equal(clamped.guides.length, 0)

  const targets = buildSnapTargets(defaultDesign('woodcut').layout, 'title')
  assert.ok(targets.xs.includes(50) && targets.xs.includes(25) && targets.xs.includes(75))
  assert.ok(targets.xs.includes(88), '应包含其他元素的 X 位置')
  assert.equal(targets.xs.includes(50) && targets.xs.length > 0, true)
  assert.ok(targets.ys.includes(78) === false, '排除当前拖拽元素自身的默认目标')
  assert.ok(targets.ys.includes(86) && targets.ys.includes(12))

  assert.deepEqual(clampElementPosition(-10, 120, { scale: 1 }), { x: 6, y: 94 })
  assert.deepEqual(clampElementPosition(-5, 200, { scale: 1.8 }), { x: 10.8, y: 89.2 })
  assert.deepEqual(clampElementPosition('bad', undefined, { scale: 1 }), { x: 50, y: 50 })
})

test('16 工作台历史栈：合并窗口、撤销重做、分支截断与容量上限', () => {
  const hist = createHistory({ limit: 3, mergeWindow: 900 })
  hist.reset('s0')
  assert.equal(hist.canUndo(), false)
  assert.equal(hist.canRedo(), false)
  assert.equal(hist.undo(), null)

  hist.push('s1a', { mergeKey: 'slider', time: 1000 })
  hist.push('s1b', { mergeKey: 'slider', time: 1500 })
  assert.equal(hist.size(), 2, '同一合并键在窗口内只覆盖最新快照')
  assert.equal(hist.current(), 's1b')

  hist.push('s2', { time: 3000 })
  hist.push('s3', { time: 4000 })
  assert.equal(hist.size(), 3, '超出容量后淘汰最早快照')
  assert.equal(hist.current(), 's3')
  assert.equal(hist.undo(), 's2')
  assert.equal(hist.undo(), 's1b')
  assert.equal(hist.canUndo(), false)

  assert.equal(hist.redo(), 's2')
  hist.push('s2b', { time: 5000 })
  assert.equal(hist.canRedo(), false, '撤销后产生新快照应截断重做分支')
  assert.equal(hist.current(), 's2b')
  assert.equal(hist.undo(), 's2')
  assert.equal(hist.redo(), 's2b')
  assert.equal(hist.redo(), null)
})

test('17 工作台布局方案：清洗、面板预设、多方案保存切换与本地持久化', () => {
  const def = defaultWorkbenchLayout()
  assert.equal(def.panels.rail.visible, true)
  assert.equal(def.panels.stage.side, 'center')
  assert.equal(def.sections.order.length, WORKBENCH_SECTIONS.length)
  assert.deepEqual(def.sections.hidden, [])

  const dirty = sanitizeWorkbenchLayout({
    panels: {
      rail: { visible: false, side: 'right' },
      stage: { visible: false, side: 'right' },
      inspector: { side: 'bad' },
    },
    sections: { order: ['palette', 'unknown', 'palette', 'elements'], hidden: ['layerz', 'copy', 'copy'] },
  })
  assert.deepEqual(dirty.panels, {
    rail: { visible: false, side: 'right' },
    stage: { visible: false, side: 'center' },
    inspector: { visible: true, side: 'right' },
  })
  assert.equal(dirty.sections.order.length, WORKBENCH_SECTIONS.length)
  assert.equal(dirty.sections.order[0], 'palette')
  assert.equal(dirty.sections.order.includes('unknown'), false)
  assert.deepEqual(dirty.sections.hidden, ['copy'])

  assert.equal(WORKBENCH_PRESETS.length, 3)
  const focus = WORKBENCH_PRESETS.find((item) => item.key === 'focus')
  const wide = WORKBENCH_PRESETS.find((item) => item.key === 'wide')
  assert.equal(focus.layout.panels.rail.visible, false)
  assert.equal(wide.layout.panels.inspector.visible, false)
  assert.equal(sanitizeWorkbenchLayout(undefined).panels.rail.visible, true)

  const store = new Map()
  const storage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  }
  const initial = { active: defaultWorkbenchLayout(), schemes: [] }
  const withA = addWorkbenchScheme(initial, '  专注画布  ', focus.layout, { id: 'a', createdAt: 100 })
  assert.equal(withA.schemes.length, 1)
  assert.equal(withA.schemes[0].name, '专注画布')
  assert.equal(addWorkbenchScheme(initial, '   ', focus.layout), null)
  const longName = addWorkbenchScheme(initial, '一二三四五六七八九十一二三四五六七八九十一二三', focus.layout)
  assert.equal(Array.from(longName.schemes[0].name).length, 20)

  const withB = addWorkbenchScheme({ active: focus.layout, schemes: withA.schemes }, '宽屏排版', wide.layout, {
    id: 'b',
  })
  assert.equal(withB.schemes.length, 2)
  assert.equal(saveWorkbenchState(withB, storage), true)
  const loaded = loadWorkbenchState(storage)
  assert.equal(loaded.schemes.length, 2)
  assert.equal(loaded.active.panels.rail.visible, false)
  assert.equal(loaded.schemes[1].name, '宽屏排版')

  const applied = applyWorkbenchScheme(loaded, 'b')
  assert.equal(applied.active.panels.inspector.visible, false)
  assert.equal(applied.schemes.length, 2)
  applied.active.panels.inspector.visible = true
  assert.equal(loaded.schemes[1].layout.panels.inspector.visible, false, '应用方案应返回可独立修改的副本')
  assert.equal(applyWorkbenchScheme(loaded, 'missing'), null)

  const removed = removeWorkbenchScheme(loaded, 'a')
  assert.deepEqual(
    removed.schemes.map((item) => item.id),
    ['b'],
  )
  assert.equal(removeWorkbenchScheme(loaded, 'missing').schemes.length, 2)

  const broken = {
    getItem: () => '{bad json',
    setItem: () => {
      throw new Error('quota exceeded')
    },
  }
  assert.equal(loadWorkbenchState(broken).schemes.length, 0)
  assert.equal(saveWorkbenchState(withB, broken), false)
  assert.equal(saveWorkbenchState(withB, null), false)
  assert.equal(loadWorkbenchState(null).schemes.length, 0)
})

test('18 AI 智能调整：像素分析、五类本地规划、严格 JSON 解析与局部合并', () => {
  assert.deepEqual(
    ASSIST_ACTIONS.map((item) => item.key),
    ['layout', 'align', 'adaptive', 'style', 'repair'],
  )
  assert.deepEqual(analyzePixels(null, 16, 16), {
    luminance: 0,
    contrast: 0,
    saturation: 0,
    noise: 0,
    width: 16,
    height: 16,
  })
  const flat = new Uint8ClampedArray(16 * 16 * 4)
  for (let i = 0; i < 16 * 16; i += 1) {
    flat[i * 4] = 128
    flat[i * 4 + 1] = 128
    flat[i * 4 + 2] = 128
    flat[i * 4 + 3] = 255
  }
  const flatStats = analyzePixels(flat, 16, 16)
  assert.ok(Math.abs(flatStats.luminance - 0.5) < 0.02)
  assert.equal(flatStats.saturation, 0)
  assert.equal(flatStats.contrast, 0)

  const striped = new Uint8ClampedArray(16 * 16 * 4)
  for (let i = 0; i < 16 * 16; i += 1) {
    const dark = i % 2 === 0
    striped[i * 4] = dark ? 20 : 240
    striped[i * 4 + 1] = dark ? 30 : 210
    striped[i * 4 + 2] = dark ? 40 : 190
    striped[i * 4 + 3] = 255
  }
  const stripedStats = analyzePixels(striped, 16, 16)
  assert.ok(stripedStats.saturation > 0.1)
  assert.ok(stripedStats.contrast > 0.1)
  assert.ok(stripedStats.noise > 0.1)

  const base = defaultDesign('woodcut')
  const moved = sanitizeDesign('woodcut', {
    title: '长标题文案测试加长',
    en: 'LONG ENGLISH NAME',
    subtitle: '副标题也有一点长',
    layout: { title: { x: 30, y: 30, z: 1 }, seal: { x: 20, y: 70, rotate: 20 } },
  })
  const layoutPlan = planAssist('layout', 'woodcut', moved, { info: { key: '老街', en: '', line: '' } })
  assert.equal(layoutPlan.next.layout.title.x, 50)
  assert.equal(layoutPlan.next.layout.title.y, 74)
  assert.equal(layoutPlan.next.layout.seal.x, 88)
  assert.match(layoutPlan.summary, /中轴/)
  assert.equal(moved.layout.title.x, 30, '规划不应修改传入设计')

  const alignPlan = planAssist('align', 'woodcut', moved)
  assert.equal(alignPlan.next.layout.title.x, 50)
  assert.equal(alignPlan.next.layout.en.x, 50)
  assert.equal(alignPlan.next.layout.subtitle.x, 50)

  const adaptivePlan = planAssist('adaptive', 'woodcut', moved)
  assert.ok(adaptivePlan.next.layout.title.scale !== base.layout.title.scale)
  assert.match(adaptivePlan.summary, /字号/)

  const stylePlan = planAssist('style', 'woodcut', moved)
  assert.equal(stylePlan.next.frame, 'offset')
  assert.equal(stylePlan.next.texture, 1)
  assert.equal(stylePlan.next.stampOn, true)
  assert.equal(stylePlan.next.layout.title.z, 3)
  assert.equal(stylePlan.next.layout.seal.z, 4)

  const repair = repairFromStats('woodcut', moved, {
    contrast: 0.1,
    saturation: 0.1,
    noise: 0.4,
    luminance: 0.1,
  })
  assert.equal(repair.next.fix.contrast, 1.16)
  assert.equal(repair.next.fix.saturate, 1.18)
  assert.equal(repair.next.fix.smooth, 0.5)
  assert.match(repair.summary, /对比度偏低/)
  assert.match(repair.summary, /噪点偏多/)
  const cleanRepair = repairFromStats('woodcut', base, { contrast: 0.34, saturation: 0.4, noise: 0.05, luminance: 0.5 })
  assert.equal(cleanRepair.summary, '未发现明显瑕疵，已保持当前画面。')
  assert.equal(planAssist('unknown', 'woodcut', base), null)

  assert.equal(parseAssistReply(null), null)
  assert.equal(parseAssistReply('not json'), null)
  assert.equal(parseAssistReply('前言{"patch":{"frame":"border"}}'), null)
  assert.equal(parseAssistReply('{"patch":{"frame":"border"}}后记'), null)
  assert.equal(parseAssistReply('["patch"]'), null)
  assert.equal(parseAssistReply('{"summary":"缺 patch"}'), null)
  assert.equal(parseAssistReply('{"patch":{"unknown":"x"}}'), null)
  const parsed = parseAssistReply(
    JSON.stringify({
      summary: '  调整排版  ',
      patch: { layout: { title: { x: 35 } }, frame: 'border', evil: 'drop-me' },
      extra: true,
    }),
  )
  assert.deepEqual(parsed, { summary: '调整排版', patch: { frame: 'border', layout: { title: { x: 35 } } } })
  assert.equal(
    Array.from(parseAssistReply(`{"summary":"${'a'.repeat(300)}","patch":{"title":"新"}}`).summary).length,
    200,
  )

  const next = applyAssistPatch('woodcut', moved, {
    title: '新标题',
    palette: { ink: '#112233' },
    fix: { contrast: 1.2 },
    layout: { title: { x: 35 } },
    evil: 'ignored',
  })
  assert.equal(next.title, '新标题')
  assert.equal(next.palette.ink, '#112233')
  assert.equal(next.palette.bg, moved.palette.bg)
  assert.equal(next.fix.contrast, 1.2)
  assert.equal(next.fix.saturate, 1)
  assert.equal(next.layout.title.x, 35)
  assert.equal(next.layout.title.y, moved.layout.title.y, '局部布局补丁应保留其他字段')
  assert.equal(next.layout.title.z, moved.layout.title.z)
  assert.equal(next.layout.seal.rotate, 20)
  assert.equal('evil' in next, false)

  const clamped = applyAssistPatch('woodcut', moved, { layout: { title: { x: 500 } }, fix: { smooth: 9 } })
  assert.equal(clamped.layout.title.x, 94)
  assert.equal(clamped.fix.smooth, 1)

  assert.match(describeAssistChanges(moved, next), /更新主标题/)
  assert.match(describeAssistChanges(moved, next), /校准配色/)
  assert.match(describeAssistChanges(moved, next), /移动主标题/)
  assert.equal(describeAssistChanges(base, base), '已确认当前画面无需调整。')
})

test('19 局部布局补丁：按元素深合并，保留未提交属性与其它元素配置', () => {
  const custom = sanitizeLayout({
    title: { x: 20, y: 66, scale: 1.3, z: 4 },
    en: { x: 40, y: 80, scale: 0.9, z: 2 },
    subtitle: { x: 60, y: 90, scale: 1.1, z: 1 },
    seal: { x: 80, y: 20, scale: 1.2, rotate: 18, z: 5 },
  })
  const partial = mergeLayoutPatch(custom, { title: { x: 35 }, seal: { rotate: -10 } })
  assert.equal(partial.title.x, 35)
  assert.equal(partial.title.y, 66)
  assert.equal(partial.title.scale, 1.3)
  assert.equal(partial.title.z, 4)
  assert.equal(partial.en.x, 40)
  assert.equal(partial.subtitle.y, 90)
  assert.equal(partial.seal.x, 80)
  assert.equal(partial.seal.rotate, -10)
  assert.equal(partial.seal.z, 5)

  const clamped = mergeLayoutPatch(custom, { title: { x: 999 }, seal: { rotate: 90 } })
  assert.equal(clamped.title.x, 94)
  assert.equal(clamped.title.y, 66)
  assert.equal(clamped.seal.rotate, 45)

  // 不传布局补丁时不改动原有布局；传入空对象也保留原值
  assert.deepEqual(mergeLayoutPatch(custom, undefined), custom)
  assert.deepEqual(mergeLayoutPatch(custom, {}), custom)
})
