/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 18:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 18:20:00
 * @FilePath: \lib\exts\idex\formatters-ext\src\index.js
 * @Description: SQL 与 XML 格式化扩展：按设置格式化，排在 Prettier 与语言服务器之前。
 */

const SQL_EXTENSIONS = ['sql', 'ddl', 'dml']
const XML_EXTENSIONS = ['xml', 'xsd', 'xsl', 'xslt', 'wsdl', 'svg']

function settingOf(ctx, key, fallback) {
  const value = ctx.settings.get(key)
  return value === undefined ? fallback : value
}

function tabSizeOf(ctx) {
  const value = Number(settingOf(ctx, 'tabWidth', 2))
  return Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 1), 8) : 2
}

async function formatSql(ctx) {
  const { format } = await import('sql-formatter')
  return format(String(ctx.text ?? ''), {
    language: String(settingOf(ctx, 'sqlDialect', 'sql')),
    keywordCase: String(settingOf(ctx, 'keywordCase', 'upper')),
    tabWidth: tabSizeOf(ctx),
    useTabs: false,
    linesBetweenQueries: 1,
  })
}

async function formatXml(ctx) {
  const { default: formatXml } = await import('xml-formatter')
  return formatXml(String(ctx.text ?? ''), {
    indentation: ' '.repeat(tabSizeOf(ctx)),
    collapseContent: settingOf(ctx, 'xmlCollapse', true) === true,
    lineSeparator: '\n',
    whiteSpaceAtEndOfSelfclosingTag: true,
    throwOnFailure: true,
  })
}

function failed(ctx, err, label) {
  const message = err && err.message ? err.message : `${label} 格式化失败`
  if (ctx.services && typeof ctx.services.notify === 'function') {
    ctx.services.notify(message, 'error')
  }
  return null
}

export default {
  id: 'formatters',
  // 面向 idex 扩展接口第 3 版。
  apiVersion: 3,
  name: 'SQL / XML 格式化',
  defaultEnabled: true,
  permissions: [],
  settings: {
    category: '格式化',
    icon: 'mdi-format-align-left',
    schema: [
      {
        key: 'sqlDialect',
        label: 'SQL 方言',
        description: '按数据库方言解析关键字与引号。',
        type: 'enum',
        default: 'sql',
        choices: [
          { title: '通用 SQL', value: 'sql' },
          { title: 'MySQL', value: 'mysql' },
          { title: 'PostgreSQL', value: 'postgresql' },
          { title: 'SQLite', value: 'sqlite' },
          { title: 'MariaDB', value: 'mariadb' },
          { title: 'Oracle PL/SQL', value: 'plsql' },
          { title: 'BigQuery', value: 'bigquery' },
          { title: 'Hive', value: 'hive' },
          { title: 'Spark', value: 'spark' },
          { title: 'Snowflake', value: 'snowflake' },
          { title: 'DB2', value: 'db2' },
        ],
      },
      {
        key: 'keywordCase',
        label: '关键字大小写',
        description: 'SQL 关键字统一成大写、小写或保持原样。',
        type: 'enum',
        default: 'upper',
        choices: [
          { title: '大写', value: 'upper' },
          { title: '小写', value: 'lower' },
          { title: '保持原样', value: 'preserve' },
        ],
      },
      {
        key: 'tabWidth',
        label: '缩进宽度',
        description: 'SQL 与 XML 格式化都按这个宽度缩进。',
        type: 'int',
        default: 2,
        minimum: 1,
        maximum: 8,
      },
      {
        key: 'xmlCollapse',
        label: 'XML 折叠纯文本内容',
        description: '只有一个文本子节点的元素排成一行，短 XML 更紧凑。',
        type: 'bool',
        default: true,
      },
    ],
  },
  contributes: {
    'editor.formatters': [
      {
        id: 'sql',
        extensions: SQL_EXTENSIONS,
        async format(ctx) {
          try {
            return await formatSql(ctx)
          } catch (err) {
            return failed(ctx, err, 'SQL')
          }
        },
      },
      {
        id: 'xml',
        extensions: XML_EXTENSIONS,
        async format(ctx) {
          try {
            return await formatXml(ctx)
          } catch (err) {
            return failed(ctx, err, 'XML')
          }
        },
      },
    ],
  },
}
