import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

// AI 离线 WebView 包专用构建（APP/assets/ai 的唯一来源）。
// 与主站 vite.config.js 刻意分化：
// - 无 PWA 插件（WebView 离线资产不需要 Service Worker）
// - mode 固定 webview：不加载 .env.production（其 CSP script-src 'self' 会拦内联引导脚本）
// - '@/router' 别名到轻量替身：主站全量路由表不进离线包（core.js/fileRequest.js 的 import 由此满足）
// - 产物先落 temp/webview-ai-dist，由 build-webview-ai.bat 转移到 APP assets（负责人口径）
const env = loadEnv('webview', process.cwd(), '')

export default defineConfig({
  mode: 'webview',
  // root 指向入口目录：index.html 落在产物根部（./assets 相对路径才成立）
  root: resolve(__dirname, 'webview-ai'),
  envDir: __dirname,
  plugins: [vue()],
  // 绝对 base：页面经 SPA 兜底挂在 /ai、/ai/model-settings 等任意深度路由下，
  // 相对 './' 会随 document URL 深度解析错（mermaid 动态 chunk 同症）；
  // 绝对路径与 WebViewAssetLoader 的 /assets/ 挂载点一一对应。
  base: '/assets/ai/',
  publicDir: false,
  resolve: {
    alias: [
      { find: '@/router', replacement: resolve(__dirname, 'webview-ai/router-stub.js') },
      { find: '@', replacement: resolve(__dirname, 'src') },
    ],
  },
  define: {
    'import.meta.env.VITE_APP_DEMO': JSON.stringify('false'),
  },
  build: {
    target: 'es2018',
    outDir: resolve(__dirname, '../temp/webview-ai-dist'),
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      input: resolve(__dirname, 'webview-ai/index.html'),
    },
    // 产物根部即 index.html（root=webview-ai 时 vite 不再保留输入子目录）
  },
})