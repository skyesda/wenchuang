// 生产服务：托管 dist/ 静态产物，并在同源 /api/design/* 提供设计服务代理。
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createDesignHandler } from './designProxy.js'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

function resolveStatic(distDir, rawUrl) {
  let pathname = decodeURIComponent((rawUrl || '/').split('?')[0])
  if (pathname.endsWith('/')) pathname += 'index.html'
  const normalized = path.posix.normalize(pathname)
  if (!normalized.startsWith('/')) return null
  const file = path.join(distDir, normalized)
  const root = path.resolve(distDir)
  if (file !== root && !path.resolve(file).startsWith(root + path.sep)) return null
  return file
}

function sendStatic(req, res, distDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end('Method Not Allowed')
    return
  }
  let file = resolveStatic(distDir, req.url)
  if (!file) {
    res.statusCode = 400
    res.end('Bad Request')
    return
  }
  let stat = fs.existsSync(file) ? fs.statSync(file) : null
  if (!stat || stat.isDirectory()) {
    // 单页应用回退：非资源请求统一返回 index.html
    const isAsset = /\.[a-z0-9]+$/i.test(file)
    if (isAsset) {
      res.statusCode = 404
      res.end('Not Found')
      return
    }
    file = path.join(distDir, 'index.html')
    stat = fs.existsSync(file) ? fs.statSync(file) : null
  }
  if (!stat) {
    res.statusCode = 503
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('尚未构建前端产物：请先在项目根目录执行 npm run build。')
    return
  }
  const ext = path.extname(file).toLowerCase()
  const hashed = /[.-][a-z0-9]{8,}\.(js|css|woff2|png|jpg|jpeg|webp|svg)$/i.test(path.basename(file))
  res.statusCode = 200
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
  res.setHeader('Content-Length', stat.size)
  res.setHeader(
    'Cache-Control',
    ext === '.html' ? 'no-cache' : hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  if (ext === '.html') {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  }
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  fs.createReadStream(file).pipe(res)
}

/**
 * 创建可测试的 HTTP 服务。
 * @param {{ distDir: string, envApiKey?: string }} options
 */
export function createApp({ distDir, envApiKey = '' }) {
  const designHandler = createDesignHandler({ envApiKey })
  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0]
    if (url.startsWith('/api/design/')) {
      designHandler(req, res).catch((error) => {
        if (res.writableEnded) return
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ error: '服务内部错误，请稍后重试。' }))
        console.error('[design] 请求处理异常：', error?.message || error)
      })
      return
    }
    if (url.startsWith('/api/')) {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: '接口不存在' }))
      return
    }
    sendStatic(req, res, distDir)
  })
  return { server, distDir }
}
