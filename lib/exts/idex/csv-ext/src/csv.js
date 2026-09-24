/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:20:00
 * @FilePath: \lib\exts\idex\csv-ext\src\csv.js
 * @Description: CSV/TSV 解析：双引号包裹、转义引号与换行，纯函数。
 */

// 按分隔符切开，处理引号内的分隔符与换行；只读文本，不碰文件系统。
export function parseDelimited(text, delimiter = ',') {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const source = String(text || '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"' && cell === '') {
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
