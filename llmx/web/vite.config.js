/*
 * @Author: Himmeltala
 * @Date: 2026-11-11 14:18:02
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\vite.config.js
 * @Description: 
 */

import { defineToolConfig } from '@toolx/web-shared/vite-preset'

// dev 时代理到 llmx web 的端口（默认 8770），部署时整包由 llmx web 自己发出。
export default defineToolConfig({
  here: import.meta.url,
  outDir: 'dist',
  apiPath: '/api',
  env: 'LLMX_WEB_ORIGIN',
  dedupe: ['vue', 'vuetify'],
})
