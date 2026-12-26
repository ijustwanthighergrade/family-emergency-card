import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// 只在正式建置加入 CSP：開發模式的熱更新需要 WebSocket 與行內 script。
// connect-src 'none' 讓瀏覽器直接擋下 fetch / XHR / WebSocket / sendBeacon。
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

const cspPlugin: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
}

export default defineConfig({
  base: './',
  plugins: [react(), cspPlugin],
  build: { modulePreload: { polyfill: false } },
  test: { include: ['tests/**/*.test.{ts,tsx}'], css: true },
})
