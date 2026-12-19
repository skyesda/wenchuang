// 用户自配置项：仅保存在当前浏览器的 localStorage，随请求发给本地服务端代理，不写入源码或构建产物。
const STORAGE_KEY = 'saig-settings-v1'

export const DEFAULT_IMAGE_BASE = 'https://llm.markyin.com/v1'
export const DEFAULT_IMAGE_MODEL = 'qwen-image-3.0-pro'
export const DEFAULT_CHAT_BASE = 'https://llm.markyin.com/v1'
export const DEFAULT_CHAT_MODEL = 'deepseek-v4.1-flash'

export function defaultSettings() {
  return {
    image: { baseUrl: DEFAULT_IMAGE_BASE, model: DEFAULT_IMAGE_MODEL, apiKey: '', timeoutSec: 200 },
    chat: { baseUrl: DEFAULT_CHAT_BASE, model: DEFAULT_CHAT_MODEL, apiKey: '', temperature: 0.7 },
  }
}

function cleanBase(raw, fallback) {
  const text = String(raw || '')
    .trim()
    .replace(/\/+$/, '')
  if (!text) return fallback
  try {
    const url = new URL(text)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback
    return text.replace(/\/+$/, '')
  } catch {
    return fallback
  }
}

function cleanModel(raw, fallback) {
  const text = String(raw || '').trim()
  return /^[A-Za-z0-9._:/-]{1,80}$/.test(text) ? text : fallback
}

function cleanKey(raw) {
  return String(raw || '')
    .trim()
    .slice(0, 300)
}

export function sanitizeSettings(raw) {
  const base = defaultSettings()
  const src = raw && typeof raw === 'object' ? raw : {}
  const img = src.image && typeof src.image === 'object' ? src.image : {}
  const chat = src.chat && typeof src.chat === 'object' ? src.chat : {}
  const timeout = Number(img.timeoutSec)
  const temperature = Number(chat.temperature)
  return {
    image: {
      baseUrl: cleanBase(img.baseUrl, base.image.baseUrl),
      model: cleanModel(img.model, base.image.model),
      apiKey: cleanKey(img.apiKey),
      timeoutSec: Number.isFinite(timeout) ? Math.min(300, Math.max(20, Math.round(timeout))) : base.image.timeoutSec,
    },
    chat: {
      baseUrl: cleanBase(chat.baseUrl, base.chat.baseUrl),
      model: cleanModel(chat.model, base.chat.model),
      apiKey: cleanKey(chat.apiKey),
      temperature: Number.isFinite(temperature)
        ? Math.min(1.5, Math.max(0, Math.round(temperature * 10) / 10))
        : base.chat.temperature,
    },
  }
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings()
    return sanitizeSettings(JSON.parse(raw))
  } catch {
    return defaultSettings()
  }
}

export function saveSettings(settings) {
  const clean = sanitizeSettings(settings)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}

export function resetSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 忽略 */
  }
  return defaultSettings()
}

export function servicePayload(settings, kind) {
  const clean = sanitizeSettings(settings)
  if (kind === 'image') {
    const s = clean.image
    return { baseUrl: s.baseUrl, model: s.model, apiKey: s.apiKey, timeoutSec: s.timeoutSec }
  }
  const s = clean.chat
  return {
    baseUrl: s.baseUrl,
    model: s.model,
    apiKey: s.apiKey || clean.image.apiKey,
    temperature: s.temperature,
  }
}

export function maskKey(key) {
  const text = String(key || '')
  if (!text) return ''
  if (text.length <= 8) return '••••••'
  return `${text.slice(0, 3)}••••${text.slice(-4)}`
}

export { STORAGE_KEY }
