/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 10:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 12:55:00
 * @FilePath: \lib\exts\idex\eslint-ext\src\lint.js
 * @Description: 浏览器内 ESLint：用打包好的 Linter 按推荐规则查或修一段 JS 文本。
 */

import { Linter } from 'eslint-linter-browserify'
import js from '@eslint/js'
import globals from 'globals'

let linter = null

function linterOf() {
  if (!linter) linter = new Linter()
  return linter
}

// 只认纯 JS 文本；Vue 单文件与 TS 要另配解析器，交给语言服务器。
export function supportedExtension(path) {
  return ['.js', '.mjs', '.cjs', '.jsx'].includes(
    String(path || '').slice(String(path || '').lastIndexOf('.')).toLowerCase(),
  )
}

function configOf(path, { sourceType = 'module', jsx = true } = {}) {
  const filename = String(path).split('/').pop() || 'file.js'
  return {
    filename,
    config: {
      // 平铺配置要显式列出认领的后缀，否则 .jsx 找不到匹配的配置。
      files: ['**/*.js', '**/*.mjs', '**/*.cjs', '**/*.jsx'],
      languageOptions: {
        ecmaVersion: 'latest',
        // .cjs 文件按 CommonJS 解析，其余跟随设置。
        sourceType: filename.endsWith('.cjs') ? 'commonjs' : sourceType,
        globals: { ...globals.browser, ...globals.node, ...globals.es2021 },
        parserOptions: { ecmaFeatures: { jsx: !!jsx } },
      },
      rules: js.configs.recommended.rules,
    },
  }
}

export function lintText(text, options = {}) {
  const { filename, config } = configOf(options.path || '', options)
  return linterOf()
    .verify(String(text ?? ''), [config], { filename })
    .map((item) => ({
      line: Math.max(0, (item.line || 1) - 1),
      character: Math.max(0, (item.column || 1) - 1),
      severity: item.severity === 2 ? 'error' : 'warning',
      message: item.ruleId ? `${item.message} (${item.ruleId})` : item.message,
      source: 'eslint',
    }))
}

// 能自动修的规则就地修掉；一条都没修返回 null，调用方保留原文。
export function fixText(text, options = {}) {
  const { filename, config } = configOf(options.path || '', options)
  const result = linterOf().verifyAndFix(String(text ?? ''), [config], { filename })
  return result && result.fixed ? String(result.output ?? '') : null
}
