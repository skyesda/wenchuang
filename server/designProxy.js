// 设计服务代理：把浏览器发来的生图 / 对话 / 模型列表请求转发到 OpenAI 兼容接口。
// 密钥优先使用请求中由右上角「配置」面板传来的值，留空时回退到服务端环境变量 SAIG_API_KEY。
import {
  IMAGE_ENDPOINT,
  IMAGE_MODEL,
  buildImagePrompt,
  resolveTheme,
  sanitizeNote,
  sanitizeTheme,
} from '../src/shared/studio.js'

export const API_BASE = 'https://llm.markyin.com/v1'
export const CHAT_MODEL = 'deepseek-v4.1-flash'

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 400000) {
        reject(new Error('请求内容过大'))
        req.destroy()
      }
    })
    req.on('end', () => resolve(raw))
    req.on('error', reject)
  })
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function cleanBase(raw, fallback) {
  const text = String(raw || '')
    .trim()
    .replace(/\/+$/, '')
  if (!text) return fallback
  try {
    const url = new URL(text)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback
    return text
  } catch {
    return fallback
  }
}

function cleanKey(raw, fallback) {
  return String(raw || '').trim() || fallback
}

function cleanModel(raw, fallback) {
  const text = String(raw || '').trim()
  return /^[A-Za-z0-9._:/-]{1,80}$/.test(text) ? text : fallback
}

function cleanTimeout(raw, fallback = 200) {
  const num = Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.min(300, Math.max(20, Math.round(num)))
}

function scrub(text, key) {
  let out = String(text || '').slice(0, 300)
  if (key && key.length > 6) out = out.split(key).join('***')
  return out
}

function isImageModel(id) {
  return /(image|img|dall|flux|stable|sdxl|sd3|midjourney|seedream|kolors|recraft|ideogram)/i.test(id)
}

async function fetchModels({ base, key, timeoutMs = 20000 }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: controller.signal,
    })
    const text = await response.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
    if (!response.ok) {
      const error = new Error(data?.error?.message || data?.message || `服务返回 ${response.status}`)
      error.status = response.status
      throw error
    }
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : []
    const ids = list.map((item) => (typeof item === 'string' ? item : item?.id || item?.name || '')).filter(Boolean)
    return ids
  } finally {
    clearTimeout(timer)
  }
}

async function requestImage({ base, apiKey, model, prompt, timeoutMs, signal: outer }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  if (outer) outer.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        stream: false,
        response_format: 'url',
      }),
      signal: controller.signal,
    })
    const text = await response.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
    if (!response.ok) {
      const error = new Error(scrub(data?.error?.message || data?.message || `模型服务返回 ${response.status}`, apiKey))
      error.status = response.status
      throw error
    }
    const url = data?.data?.[0]?.url || data?.data?.[0]?.b64_json
    if (!url) {
      const error = new Error('模型没有返回图片，请稍后重试。')
      error.status = 502
      throw error
    }
    if (url.startsWith('data:')) return url
    const imageRes = await fetch(url, { signal: controller.signal })
    if (!imageRes.ok) {
      const error = new Error('图片下载失败，请稍后重试。')
      error.status = 502
      throw error
    }
    const buffer = Buffer.from(await imageRes.arrayBuffer())
    const type = imageRes.headers.get('content-type') || 'image/png'
    return `data:${type.startsWith('image/') ? type : 'image/png'};base64,${buffer.toString('base64')}`
  } finally {
    clearTimeout(timer)
    if (outer) outer.removeEventListener('abort', onAbort)
  }
}

async function requestChat({ base, apiKey, model, messages, temperature, timeoutMs = 60000 }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: Number.isFinite(temperature) ? Math.min(1.5, Math.max(0, temperature)) : 0.7,
        stream: false,
      }),
      signal: controller.signal,
    })
    const text = await response.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
    if (!response.ok) {
      const error = new Error(scrub(data?.error?.message || data?.message || `对话服务返回 ${response.status}`, apiKey))
      error.status = response.status
      throw error
    }
    const content = data?.choices?.[0]?.message?.content
    const out = Array.isArray(content)
      ? content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('')
      : String(content || '')
    if (!out.trim()) {
      const error = new Error('对话模型没有返回内容，请稍后重试。')
      error.status = 502
      throw error
    }
    return { content: out.trim(), model: data?.model || model }
  } finally {
    clearTimeout(timer)
  }
}

async function readJsonPayload(req, res) {
  try {
    const raw = await readBody(req)
    return raw ? JSON.parse(raw) : {}
  } catch {
    sendJson(res, 400, { error: '请求格式不正确。' })
    return null
  }
}

/**
 * 创建设计服务处理器。
 * @param {{ envApiKey?: string }} options
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => Promise<void>}
 */
export function createDesignHandler({ envApiKey = '' } = {}) {
  const handler = async (req, res, next) => {
    const url = (req.url || '').split('?')[0]
    if (!url.startsWith('/api/design/')) {
      if (next) next()
      else sendJson(res, 404, { error: '接口不存在' })
      return
    }

    if (url === '/api/design/health' && (req.method === 'GET' || req.method === 'POST')) {
      let payload = {}
      if (req.method === 'POST') {
        try {
          const raw = await readBody(req)
          payload = raw ? JSON.parse(raw) : {}
        } catch {
          payload = {}
        }
      }
      const img = payload.service || {}
      const chat = payload.chat || {}
      const imageKey = cleanKey(img.apiKey, envApiKey)
      const chatKey = cleanKey(chat.apiKey, imageKey)
      sendJson(res, 200, {
        ok: true,
        configured: Boolean(imageKey),
        chatConfigured: Boolean(chatKey),
        model: cleanModel(img.model, IMAGE_MODEL),
        chatModel: cleanModel(chat.model, CHAT_MODEL),
        defaults: {
          imageBase: API_BASE,
          imageModel: IMAGE_MODEL,
          chatBase: API_BASE,
          chatModel: CHAT_MODEL,
        },
      })
      return
    }

    if (url === '/api/design/models' && req.method === 'POST') {
      const payload = await readJsonPayload(req, res)
      if (!payload) return
      const svc = payload.service || {}
      const base = cleanBase(svc.baseUrl, API_BASE)
      const key = cleanKey(svc.apiKey, envApiKey)
      if (!key) {
        sendJson(res, 503, { error: '尚未配置 API Key，请在右上角「配置」中填写。' })
        return
      }
      try {
        const ids = await fetchModels({ base, key })
        sendJson(res, 200, {
          ok: true,
          models: ids,
          image: ids.filter(isImageModel),
          chat: ids.filter((id) => !isImageModel(id)),
        })
      } catch (error) {
        if (error?.name === 'AbortError') {
          sendJson(res, 504, { error: '连接服务超时，请检查服务地址或网络。' })
          return
        }
        const status = error?.status
        if (status === 401 || status === 403) {
          sendJson(res, 503, { error: '密钥未通过验证，请在右上角「配置」中检查 API Key。' })
          return
        }
        sendJson(res, 502, { error: scrub(error?.message || '无法连接到模型服务，请检查服务地址。', key) })
      }
      return
    }

    if (url === '/api/design/chat' && req.method === 'POST') {
      const payload = await readJsonPayload(req, res)
      if (!payload) return
      const svc = payload.service || {}
      const base = cleanBase(svc.baseUrl, API_BASE)
      const key = cleanKey(svc.apiKey, envApiKey)
      const model = cleanModel(svc.model, CHAT_MODEL)
      if (!key) {
        sendJson(res, 503, { error: '尚未配置对话模型密钥，请在右上角「配置」中填写。' })
        return
      }
      const messages = Array.isArray(payload.messages)
        ? payload.messages
            .filter(
              (item) => item && ['system', 'user', 'assistant'].includes(item.role) && typeof item.content === 'string',
            )
            .slice(-20)
            .map((item) => ({ role: item.role, content: item.content.slice(0, 4000) }))
        : []
      if (!messages.length) {
        sendJson(res, 400, { error: '缺少对话内容。' })
        return
      }
      try {
        const result = await requestChat({
          base,
          apiKey: key,
          model,
          messages,
          temperature: Number(svc.temperature),
        })
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        if (error?.name === 'AbortError') {
          sendJson(res, 504, { error: '对话模型响应超时，请稍后重试。' })
          return
        }
        const status = error?.status
        if (status === 401 || status === 403) {
          sendJson(res, 503, { error: '对话模型密钥未通过验证，请在右上角「配置」中检查。' })
          return
        }
        if (status === 429) {
          sendJson(res, 429, { error: '对话模型繁忙，请稍等片刻后重试。' })
          return
        }
        if (status === 404) {
          sendJson(res, 502, { error: '对话模型不存在，请在右上角「配置」中更换模型。' })
          return
        }
        sendJson(res, 502, { error: scrub(error?.message || '对话请求失败，请稍后重试。', key) })
      }
      return
    }

    if (url === IMAGE_ENDPOINT && req.method === 'POST') {
      const payload = await readJsonPayload(req, res)
      if (!payload) return
      const svc = payload.service || {}
      const base = cleanBase(svc.baseUrl, API_BASE)
      const apiKey = cleanKey(svc.apiKey, envApiKey)
      const model = cleanModel(svc.model, IMAGE_MODEL)
      const timeoutSec = cleanTimeout(svc.timeoutSec, 200)
      if (!apiKey) {
        sendJson(res, 503, { error: '尚未配置生图服务密钥，请在右上角「配置」中填写 API Key。' })
        return
      }
      const theme = sanitizeTheme(payload.theme)
      const style = String(payload.style || 'woodcut')
      const note = sanitizeNote(payload.note)
      const adjust = String(payload.adjust || '')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, 60)
      if (!theme) {
        sendJson(res, 400, { error: '请先填写一个老街或建筑主题。' })
        return
      }
      if (!['woodcut', 'tile', 'poster'].includes(style)) {
        sendJson(res, 400, { error: '未知的图案风格。' })
        return
      }

      const info = { ...resolveTheme(theme), note }
      const prompt = buildImagePrompt({ theme: info, styleKey: style, note, adjust })
      const outer = new AbortController()
      const onClose = () => outer.abort()
      req.on('close', onClose)
      let lastError = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const dataUrl = await requestImage({
            base,
            apiKey,
            model,
            prompt,
            timeoutMs: timeoutSec * 1000,
            signal: outer.signal,
          })
          req.off('close', onClose)
          sendJson(res, 200, {
            dataUrl,
            model,
            prompt,
            theme: info.key,
            style,
            generatedAt: new Date().toISOString(),
          })
          return
        } catch (error) {
          lastError = error
          const status = error?.status
          const retriable = error?.name === 'AbortError' || !status || status === 429 || status >= 500
          if (attempt === 0 && retriable && error?.name !== 'AbortError' && !res.writableEnded) {
            await new Promise((resolve) => setTimeout(resolve, 1200))
            continue
          }
          break
        }
      }
      req.off('close', onClose)
      if (res.writableEnded) return
      if (lastError?.name === 'AbortError') {
        sendJson(res, 504, { error: '模型响应超时，请稍后在图案方案页重试这一套，或在右上角「配置」中调大超时。' })
        return
      }
      const status = lastError?.status
      if (status === 401 || status === 403) {
        sendJson(res, 503, { error: '生图服务密钥未通过验证，请在右上角「配置」中检查 API Key。' })
        return
      }
      if (status === 429) {
        sendJson(res, 429, { error: '模型服务繁忙，请稍等片刻后重试。' })
        return
      }
      if (status === 404) {
        sendJson(res, 502, { error: '生图模型不存在，请在右上角「配置」中更换模型。' })
        return
      }
      sendJson(res, 502, { error: scrub(lastError?.message || '图片生成失败，请稍后重试。', apiKey) })
      return
    }

    sendJson(res, 404, { error: '接口不存在' })
  }
  return handler
}

/** Vite 插件：在开发与预览服务器上挂载同一套设计服务代理。 */
export function viteDesignProxy(envApiKey) {
  const handler = createDesignHandler({ envApiKey })
  return {
    name: 'saig-design-proxy',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}
