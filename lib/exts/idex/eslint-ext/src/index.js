/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 10:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 10:10:00
 * @FilePath: \lib\exts\idex\eslint-ext\src\index.js
 * @Description: ESLint 诊断扩展：浏览器内按推荐规则查 JS，结果并入编辑器的波浪线与问题列表。
 */

const EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx']

function supported(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  return dot >= 0 && EXTENSIONS.includes(name.slice(dot).toLowerCase())
}

// 设置仓库按 schema 给默认值，这里不再兜底。
function settingOf(settings, key) {
  return settings.get(key)
}

export default {
  id: 'eslint',
  apiVersion: 3,
  name: 'ESLint 诊断',
  defaultEnabled: true,
  permissions: ['files'],
  settings: {
    category: 'ESLint',
    icon: 'mdi-shield-search',
    schema: [
      {
        key: 'maxKB',
        label: '最大文件大小',
        description: '超过这个大小的文件跳过检查，单位 KB。',
        type: 'int',
        default: 256,
        minimum: 16,
        maximum: 1024,
      },
      {
        key: 'sourceType',
        label: '解析模式',
        description: 'ES 模块还是传统脚本；.cjs 文件固定按 CommonJS 解析。',
        type: 'enum',
        default: 'module',
        choices: [
          { title: 'ES 模块', value: 'module' },
          { title: '脚本', value: 'script' },
        ],
      },
      {
        key: 'jsx',
        label: '允许 JSX',
        description: '不用 JSX 可以关掉，少一种解析分支。',
        type: 'bool',
        default: true,
      },
      {
        key: 'fixOnSave',
        label: '保存时自动修',
        description: '保存前跑一次 ESLint 能自动修的规则；改不了的仍留在诊断里。',
        type: 'bool',
        default: false,
      },
    ],
  },
  contributes: {
    'editor.diagnostics': [
      {
        id: 'eslint',
        async provide(ctx) {
          const path = String(ctx.path || '')
          if (!supported(path)) return []
          const text = String(ctx.text || '')
          const maxKB = Number(settingOf(ctx.settings, 'maxKB'))
          if (text.length > maxKB * 1024) return []
          try {
            // 依赖只在真检查 JS 时才加载，别让扩展登记就拖进整个 ESLint。
            const { lintText } = await import('./lint.js')
            return lintText(text, {
              path,
              sourceType: settingOf(ctx.settings, 'sourceType') === 'script' ? 'script' : 'module',
              jsx: settingOf(ctx.settings, 'jsx') === true,
            })
          } catch (err) {
            console.warn('[idex] ESLint 检查出错', err)
            return []
          }
        },
      },
    ],
    // 保存前只跑能自动修的规则；没改动就返回 null，保留原文。
    'editor.saveHooks': [
      {
        id: 'eslint',
        extensions: EXTENSIONS.map((suffix) => suffix.slice(1)),
        async beforeSave(ctx) {
          const path = String(ctx.path || '')
          if (!supported(path)) return null
          if (settingOf(ctx.settings, 'fixOnSave') !== true) return null
          const text = String(ctx.text || '')
          const maxKB = Number(settingOf(ctx.settings, 'maxKB'))
          if (text.length > maxKB * 1024) return null
          try {
            const { fixText } = await import('./lint.js')
            return fixText(text, {
              path,
              sourceType: settingOf(ctx.settings, 'sourceType') === 'script' ? 'script' : 'module',
              jsx: settingOf(ctx.settings, 'jsx') === true,
            })
          } catch (err) {
            console.warn('[idex] ESLint 自动修出错', err)
            return null
          }
        },
      },
    ],
  },
}
