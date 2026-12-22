/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 09:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 09:30:00
 * @FilePath: \idex\web\src\features\browse\lib\browseDrop.js
 * @Description: 从系统资源管理器拖进来的东西：目录一层层摊平成「目录 + 文件」清单，供上传用。
 */

// 浏览器只给一个目录句柄，里面的文件要自己一层层读出来。
// 条数与深度都设上限：误拖一个巨型目录（或指向工作副本的软链接）时不至于把浏览器读死。
export const MAX_DROP_FILES = 2000
const MAX_DROP_DEPTH = 24

export function joinRel(parent, name) {
  const head = String(parent || '').replace(/\/+$/, '')
  const tail = String(name || '').replace(/^\/+/, '')
  if (!head) return tail
  return tail ? `${head}/${tail}` : head
}

// 拖进来的候选项：能拿到目录句柄的走句柄，拿不到（老浏览器、非文件项）就退回浏览器给的 File。
export function dropSources(dataTransfer) {
  const items = [...((dataTransfer && dataTransfer.items) || [])].filter(
    (item) => item && item.kind === 'file',
  )
  const entries = []
  const files = []
  for (const item of items) {
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
    if (entry) {
      entries.push(entry)
      continue
    }
    const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
    if (file) files.push({ dir: '', name: file.name, file })
  }
  // 一个句柄都没有时才整体回落到 dataTransfer.files：拖的确实是文件，行为与从前一致。
  if (!entries.length && !files.length) {
    for (const file of (dataTransfer && dataTransfer.files) || []) {
      files.push({ dir: '', name: file.name, file })
    }
  }
  return { entries, files }
}

// readEntries 一次最多给一批，读到空批才算读完；一口气读完才不会漏掉后面的文件。
// 中途读不动了就把已经拿到的交出去：一颗读不了的目录不该毁掉整次拖拽。
function readAllEntries(reader) {
  return new Promise((resolve) => {
    const all = []
    const step = () => {
      reader.readEntries(
        (batch) => {
          if (!batch || !batch.length) {
            resolve(all)
            return
          }
          all.push(...batch)
          step()
        },
        () => resolve(all),
      )
    }
    step()
  })
}

function entryFile(entry) {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject)
  })
}

/*
 * 把一次拖拽摊平成上传要用的清单：
 *   files：[{ dir, name, file }]，dir 是相对拖拽落点的路径，空串表示就落在落点目录里。
 *   dirs： 拖进来的目录（不含落点目录本身），空目录也留着，上传前一并建出来。
 *   truncated：文件太多或层级太深被截断了，调用方提示一句。
 */
export async function readDrop(dataTransfer, { maxFiles = MAX_DROP_FILES, maxDepth = MAX_DROP_DEPTH } = {}) {
  const { entries, files } = dropSources(dataTransfer)
  const picked = [...files]
  const dirs = []
  const seen = new Set()
  let truncated = false

  async function walk(entry, prefix, depth) {
    if (truncated) return
    if (depth > maxDepth) {
      truncated = true
      return
    }
    if (entry.isDirectory) {
      const dir = joinRel(prefix, entry.name)
      if (!seen.has(dir)) {
        seen.add(dir)
        dirs.push(dir)
      }
      if (typeof entry.createReader !== 'function') return
      let children = []
      try {
        children = await readAllEntries(entry.createReader())
      } catch {
        // 连目录都打不开（权限、被拔走的盘）：这一层按空的处理，继续读别的。
        return
      }
      for (const child of children) await walk(child, dir, depth + 1)
      return
    }
    if (!entry.isFile) return
    if (picked.length >= maxFiles) {
      truncated = true
      return
    }
    try {
      picked.push({ dir: prefix, name: entry.name, file: await entryFile(entry) })
    } catch {
      // 读不出来的单个文件跳过，别为一颗坏文件中断整次上传。
    }
  }

  for (const entry of entries) await walk(entry, '', 0)
  return { files: picked, dirs, truncated }
}

/*
 * 拖进来的目录里，哪些需要自己建：整棵子树一个文件都没有的，才要显式建；
 * 有文件的目录在传第一个文件时由服务端顺带建出来。
 * 只回最外面那层：建的时候带上上级，里面空的子层一起就有了。
 */
export function emptyDropDirs(files, dirs) {
  const list = [...new Set((dirs || []).map(String))].filter(Boolean)
  const used = (files || []).map((item) => String((item && item.dir) || ''))
  const isEmpty = (dir) => !used.some((one) => one === dir || one.startsWith(`${dir}/`))
  const known = new Set(list)
  return list.filter((dir) => {
    if (!isEmpty(dir)) return false
    const parent = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : ''
    return !(parent && known.has(parent) && isEmpty(parent))
  })
}
