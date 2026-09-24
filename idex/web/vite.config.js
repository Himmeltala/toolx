/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-26 09:26:41
 * @FilePath: \idex\web\vite.config.js
 * @Description: idex 前端的 Vite 配置，代理接口到本机后端。
 */
import { defineToolConfig } from '@toolx/web-shared/vite-preset'

// 开发时代理到 idex web 的端口（默认 8771，见 ~/.cache/idex/web/runner.log 里的地址）。
export default defineToolConfig({
  here: import.meta.url,
  outDir: 'dist',
  apiPath: '/__idex/api',
  env: 'IDEX_WEB_ORIGIN',
  fallback: 'http://127.0.0.1:8771',
  dedupe: [
    'vue',
    // 插件自带 Vuetify 时也解析到主应用这一份，注入上下文才是同一个。
    'vuetify',
    '@vueuse/core',
    '@xterm/xterm',
    '@xterm/addon-fit',
    'highlight.js',
    // 扩展各自带 CodeMirror 依赖，去重后主题与语言扩展共用一份实例。
    '@codemirror/state',
    '@codemirror/view',
    '@codemirror/language',
    '@codemirror/commands',
    '@codemirror/autocomplete',
    '@codemirror/lint',
    '@codemirror/search',
    '@lezer/highlight',
    '@lezer/common',
    '@lezer/lr',
  ],
})
