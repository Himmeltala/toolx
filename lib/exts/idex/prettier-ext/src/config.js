/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 15:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 15:00:00
 * @FilePath: \lib\exts\idex\prettier-ext\src\config.js
 * @Description: 从工作区向上找 Prettier 配置文件，读成格式化选项。
 */
import { parse as parseYaml } from 'yaml'

// 逐级向上找；JS 配置是代码，浏览器不执行，只当作“有配置但读不了”。
const JSON_NAMES = ['.prettierrc', '.prettierrc.json', '.prettierrc.yaml', '.prettierrc.yml']
const JS_NAMES = ['.prettierrc.js', '.prettierrc.cjs', 'prettier.config.js', 'prettier.config.cjs']

function dirOf(path) {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function join(dir, name) {
  return dir ? `${dir}/${name}` : name
}

async function readText(readFile, path) {
  try {
    const data = await readFile(path)
    const text = typeof data === 'string' ? data : data && data.text
    return typeof text === 'string' ? text : null
  } catch (err) {
    return null
  }
}

// .prettierrc 没有扩展名，JSON 读不通再按 YAML 读。
function parseConfig(text, name) {
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return parseYaml(text)
  try {
    return JSON.parse(text)
  } catch (err) {
    return parseYaml(text)
  }
}

async function readPackage(readFile, path) {
  const text = await readText(readFile, path)
  if (text == null) return null
  try {
    const data = JSON.parse(text)
    return data && data.prettier && typeof data.prettier === 'object' ? data.prettier : null
  } catch (err) {
    return null
  }
}

// 返回 { config, path }；jsConfig 表示碰到 JS 配置，调用方应回退语言服务器。
export async function findConfig(readFile, path) {
  if (typeof readFile !== 'function') return { config: null, path: '' }
  let dir = dirOf(String(path || ''))
  while (true) {
    for (const name of JSON_NAMES) {
      const text = await readText(readFile, join(dir, name))
      if (text == null) continue
      try {
        const config = parseConfig(text, name)
        if (config && typeof config === 'object') return { config, path: join(dir, name) }
      } catch (err) {
        // 内容坏了就继续找下一级，别让一份坏配置挡住格式化。
      }
    }
    for (const name of JS_NAMES) {
      const text = await readText(readFile, join(dir, name))
      if (text != null) return { config: null, path: join(dir, name), jsConfig: true }
    }
    const pkg = await readPackage(readFile, join(dir, 'package.json'))
    if (pkg) return { config: pkg, path: join(dir, 'package.json') }
    if (!dir) return { config: null, path: '' }
    dir = dirOf(dir)
  }
}
