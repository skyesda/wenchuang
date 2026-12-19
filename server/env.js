// 读取项目根目录的 .env.local（不覆盖已存在的进程环境变量）。
import fs from 'node:fs'
import path from 'node:path'

export function parseEnvText(text) {
  const out = {}
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

export function loadEnvFile(rootDir) {
  const env = {}
  for (const name of ['.env', '.env.local']) {
    const file = path.join(rootDir, name)
    if (!fs.existsSync(file)) continue
    Object.assign(env, parseEnvText(fs.readFileSync(file, 'utf8')))
  }
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value
  }
  return env
}
