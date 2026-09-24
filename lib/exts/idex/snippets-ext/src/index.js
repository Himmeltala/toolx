/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 18:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 18:40:00
 * @FilePath: \lib\exts\idex\snippets-ext\src\index.js
 * @Description: 代码片段补全：按语言返回常用模板，交给编辑器的补全列表。
 */

const SNIPPETS = {
  js: {
    log: 'console.log()',
    fn: 'function name(params) {\n  \n}',
    af: 'const handler = () => {\n  \n}',
    forof: 'for (const item of items) {\n  \n}',
    trycatch: 'try {\n  \n} catch (err) {\n  \n}',
    promise: 'async function run() {\n  \n}',
  },
  vue: {
    vue: '<template>\n  <div></div>\n</template>\n\n<script setup>\n\n</script>\n\n<style scoped>\n</style>',
    tpl: '<template>\n  <div></div>\n</template>',
    scriptsetup: '<script setup>\n\n</script>',
  },
  py: {
    def: 'def name():\n    pass',
    class: 'class Name:\n    def __init__(self):\n        pass',
    ifmain: 'if __name__ == "__main__":\n    main()',
    forin: 'for item in items:\n    pass',
    tryexcept: 'try:\n    pass\nexcept Exception as err:\n    pass',
    withopen: "with open('file', 'r', encoding='utf-8') as handle:\n    pass",
  },
  java: {
    main: 'public static void main(String[] args) {\n    \n}',
    class: 'public class Name {\n    \n}',
    sout: 'System.out.println();',
    trycatch: 'try {\n    \n} catch (Exception err) {\n    \n}',
  },
  sh: {
    func: 'name() {\n  \n}',
    iffi: 'if [ ]; then\n  \nfi',
    fordo: 'for item in "$@"; do\n  \ndone',
  },
  md: {
    table: '| 列 | 列 |\n| --- | --- |\n|  |  |',
    link: '[文字](url)',
    code: '```\n\n```',
  },
}

const LANGUAGE_KEYS = Object.keys(SNIPPETS)
const LANGUAGE_LABELS = {
  js: 'JavaScript / TypeScript',
  vue: 'Vue',
  py: 'Python',
  java: 'Java',
  sh: 'Shell',
  md: 'Markdown',
}
// 一个后缀可能同时用几组片段，比如 .vue 里也写 JS。
const GROUPS = {
  js: ['js'],
  jsx: ['js'],
  mjs: ['js'],
  cjs: ['js'],
  ts: ['js'],
  tsx: ['js'],
  vue: ['vue', 'js'],
  py: ['py'],
  java: ['java'],
  sh: ['sh'],
  bash: ['sh'],
  zsh: ['sh'],
  md: ['md'],
  markdown: ['md'],
}

function groupsOf(path) {
  const name = String(path || '')
  const dot = name.lastIndexOf('.')
  if (dot < 0) return []
  return GROUPS[name.slice(dot + 1).toLowerCase()] || []
}

function enabled(settings, key) {
  return settings.get(key) !== false
}

export default {
  id: 'snippets',
  // 面向 idex 扩展接口第 3 版。
  apiVersion: 3,
  name: '代码片段',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: '代码片段',
    icon: 'mdi-code-braces',
    schema: LANGUAGE_KEYS.map((key) => ({
      key,
      label: `启用 ${LANGUAGE_LABELS[key]}`,
      description: `在 ${LANGUAGE_LABELS[key]} 文件里提供片段补全。`,
      type: 'bool',
      default: true,
    })),
  },
  contributes: {
    'editor.completions': [
      (ctx) => {
        const items = []
        for (const group of groupsOf(ctx.path)) {
          if (!enabled(ctx.settings, group)) continue
          for (const [label, body] of Object.entries(SNIPPETS[group])) {
            items.push({
              label,
              kind: 'snippet',
              detail: '片段',
              documentation: body,
              insertText: body,
            })
          }
        }
        return items
      },
    ],
  },
}
