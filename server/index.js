// 生产入口：node server/index.js
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { loadEnvFile } from './env.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')

loadEnvFile(rootDir)

const port = Number(process.env.PORT || process.env.SAIG_PORT || 5222)
const host = process.env.SAIG_HOST || '127.0.0.1'
const envApiKey = (process.env.SAIG_API_KEY || '').trim()

const { server } = createApp({ distDir, envApiKey })

server.listen(port, host, () => {
  const shown = host === '0.0.0.0' || host === '::' ? 'localhost' : host
  console.log(`老街文创图案设计助手已启动：http://${shown}:${port}/`)
  console.log(
    `生图 / 对话服务密钥：${envApiKey ? '已由 .env.local 提供' : '未在服务端配置（可在页面右上角「配置」中填写）'}`,
  )
})

server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`端口 ${port} 已被占用，请关闭占用进程或设置环境变量 SAIG_PORT 后重试。`)
    process.exit(1)
  }
  console.error('服务启动失败：', error?.message || error)
  process.exit(1)
})
