/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\main.js
 * @Description: idex 前端入口：创建 Vue 应用并注册 Pinia、Vuetify 与日志。
 */
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import DetachedTerminalApp from './DetachedTerminalApp.vue'
import vuetify from './plugins/vuetify'
import { logToServer } from './utils/logs'
import { extensionsReady } from './features/extensions/index.js'
// Roboto 只取拉丁字形，中文由公共样式里的系统字体接住。
import '@fontsource/roboto/latin-400.css'
import '@fontsource/roboto/latin-500.css'
import '@fontsource/roboto/latin-700.css'
// 代码与日志单独用等宽字体，同样只取拉丁字形。
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import '@toolx/web-shared/style.css'
import '@toolx/web-shared/tailwind.css'

// 独立终端窗口只挂终端页面；其余地址照常进主界面。
const detached = new URLSearchParams(window.location.search).has('detached-terminal')
const app = createApp(detached ? DetachedTerminalApp : App)

// 全局错误先挂监听再挂载：首屏渲染期间出的错也要收进服务端日志。
// 资源加载失败只有捕获阶段拿得到，顺便标出是哪个标签、哪个地址。
function resourceError(target) {
  if (!(target instanceof Element)) return ''
  if (target instanceof HTMLScriptElement) return `脚本加载失败：${target.src}`
  if (target instanceof HTMLLinkElement) return `样式加载失败：${target.href}`
  if (target instanceof HTMLImageElement) return `图片加载失败：${target.src}`
  return ''
}

window.addEventListener(
  'error',
  (event) => {
    const message = resourceError(event.target)
    if (message) {
      logToServer('error', message, event.target.outerHTML.slice(0, 500), 'frontend')
      return
    }
    logToServer('error', event.message || '页面脚本出错', event.error?.stack || '', 'frontend')
  },
  true,
)
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  const message = reason && reason.message ? reason.message : String(reason || '未处理的异步错误')
  logToServer('error', message, reason && reason.stack ? reason.stack : '', 'frontend')
})
// Vue 自己接住的组件错误不会再抛到 window，单独记一条，组件与阶段也带上。
app.config.errorHandler = (err, instance, info) => {
  const message = err && err.message ? err.message : String(err || '组件渲染出错')
  const stack = err && err.stack ? err.stack : ''
  logToServer('error', message, `${info || ''}\n${stack}`.trim(), 'frontend')
  console.error(err)
}

// 扩展先加载完：语言分派、配色下拉与文件预览都依赖它们。
await extensionsReady
app.use(createPinia()).use(vuetify).mount('#app')
