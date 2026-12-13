/*
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:06:00
 * @FilePath: \lib\web-shared\vite.config.js
 * @Description: web-shared 的库构建配置：组件、工具与主题各出一份 ES 模块与样式。
*/

import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// 共用组件的库构建：Vue、xterm、highlight.js 留给使用方（peerDependencies），样式收进 dist/web-shared.css。
export default defineConfig({
  plugins: [vue()],
  build: {
    lib: {
      // 常规组件走主入口；依赖 highlight.js 的着色与差异视图单独出，谁用谁引。
      entry: {
        index: fileURLToPath(new URL('./src/index.js', import.meta.url)),
        highlight: fileURLToPath(new URL('./src/utils/commons/highlight.js', import.meta.url)),
        diff: fileURLToPath(new URL('./src/components/commons/DiffView/index.js', import.meta.url)),
        metrics: fileURLToPath(new URL('./src/components/commons/Metrics/index.js', import.meta.url)),
        theme: fileURLToPath(new URL('./src/theme.js', import.meta.url)),
        // 纯工具与按类别拆分的轻量组件各走一个入口，只引这些时不会碰到 xterm、echarts。
        format: fileURLToPath(new URL('./src/utils/commons/format.js', import.meta.url)),
        files: fileURLToPath(new URL('./src/utils/commons/file.js', import.meta.url)),
        http: fileURLToPath(new URL('./src/utils/commons/http.js', import.meta.url)),
        toolApi: fileURLToPath(new URL('./src/utils/services/toolApi.js', import.meta.url)),
        logs: fileURLToPath(new URL('./src/utils/commons/logColor.js', import.meta.url)),
        text: fileURLToPath(new URL('./src/utils/commons/codeSymbol.js', import.meta.url)),
        split: fileURLToPath(new URL('./src/composables/commons/useSplitPane.js', import.meta.url)),
        markdown: fileURLToPath(new URL('./src/utils/commons/markdown.js', import.meta.url)),
        editor: fileURLToPath(new URL('./src/components/commons/FileEditor/index.js', import.meta.url)),
        layouts: fileURLToPath(new URL('./src/layouts/index.js', import.meta.url)),
        feedbacks: fileURLToPath(new URL('./src/feedbacks/index.js', import.meta.url)),
      },
      formats: ['es'],
      fileName: (format, name) => `${name}.js`,
    },
    rolldownOptions: {
      external: ['vue', 'vuetify', '@vueuse/core', '@xterm/xterm', '@xterm/addon-fit', /^highlight\.js/, /^echarts/],
      // 分块文件名也固定下来，工具打包时带过去的名字就不再随内容变。
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name][extname]',
      },
    },
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false,
  },
})
