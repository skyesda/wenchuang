import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteDesignProxy } from './server/designProxy.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiKey = (env.SAIG_API_KEY || '').trim()
  const host = env.SAIG_HOST || '127.0.0.1'
  const port = Number(env.SAIG_PORT || 5222)
  return {
    base: './',
    plugins: [vue(), viteDesignProxy(apiKey)],
    server: { host, port, strictPort: true },
    preview: { host, port, strictPort: true },
  }
})
