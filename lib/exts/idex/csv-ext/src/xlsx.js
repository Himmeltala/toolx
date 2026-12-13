/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 19:31:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:31:00
 * @FilePath: \lib\exts\idex\csv-ext\src\xlsx.js
 * @Description: 把二维文本写成最简 xlsx：单元格一律按文本存，不猜数字与日期。
 */

// Excel 自己的硬上限；超出只能报错，截断会悄悄改数据。
export const EXCEL_MAX_ROWS = 1048576
export const EXCEL_MAX_COLS = 16384
export const EXCEL_MAX_CELL = 32767

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

// 不压缩（store）就够用：省掉 deflate 依赖，Excel 同样能打开。
function zipStore(entries) {
  const encoder = new TextEncoder()
  const chunks = []
  const central = []
  let offset = 0

  for (const { name, text } of entries) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(text)
    const crc = crc32(data)

    const local = new Uint8Array(30 + nameBytes.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0x0800, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, 0, true)
    localView.setUint16(12, 0x0021, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, data.length, true)
    localView.setUint32(22, data.length, true)
    localView.setUint16(26, nameBytes.length, true)
    localView.setUint16(28, 0, true)
    local.set(nameBytes, 30)

    const header = new Uint8Array(46 + nameBytes.length)
    const headerView = new DataView(header.buffer)
    headerView.setUint32(0, 0x02014b50, true)
    headerView.setUint16(4, 20, true)
    headerView.setUint16(6, 20, true)
    headerView.setUint16(8, 0x0800, true)
    headerView.setUint16(10, 0, true)
    headerView.setUint16(12, 0, true)
    headerView.setUint16(14, 0x0021, true)
    headerView.setUint32(16, crc, true)
    headerView.setUint32(20, data.length, true)
    headerView.setUint32(24, data.length, true)
    headerView.setUint16(28, nameBytes.length, true)
    headerView.setUint16(30, 0, true)
    headerView.setUint16(32, 0, true)
    headerView.setUint16(34, 0, true)
    headerView.setUint16(36, 0, true)
    headerView.setUint32(38, 0, true)
    headerView.setUint32(42, offset, true)
    header.set(nameBytes, 46)

    chunks.push(local, data)
    central.push(header)
    offset += local.length + data.length
  }

  const centralSize = central.reduce((total, item) => total + item.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)

  return new Blob([...chunks, ...central, end], { type: XLSX_MIME })
}

// XML 不吃控制字符；去掉后至少能打开，而不是让整个文件损坏。
function xmlText(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function xmlAttr(value) {
  return xmlText(value).replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

// 1 起算的列号转 Excel 列名：1 -> A，27 -> AA。
function columnName(index) {
  let name = ''
  for (let current = index; current > 0; current = Math.floor((current - 1) / 26)) {
    name = String.fromCharCode(65 + ((current - 1) % 26)) + name
  }
  return name
}

// 工作表名不能带 : \ / ? * [ ]，最长 31 字符；非法字符换成空格。
function sheetNameOf(name) {
  const clean = String(name || '')
    .replace(/[\\/:*?[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^'+|'+$/g, '')
    .trim()
  return (clean || '表格').slice(0, 31)
}

function validate(rows) {
  if (rows.length > EXCEL_MAX_ROWS) {
    throw new Error(`表格有 ${rows.length} 行，超过 Excel 上限 ${EXCEL_MAX_ROWS} 行`)
  }
  for (let row = 0; row < rows.length; row += 1) {
    if (rows[row].length > EXCEL_MAX_COLS) {
      throw new Error(`第 ${row + 1} 行有 ${rows[row].length} 列，超过 Excel 上限 ${EXCEL_MAX_COLS} 列`)
    }
    for (let col = 0; col < rows[row].length; col += 1) {
      const length = String(rows[row][col] ?? '').length
      if (length > EXCEL_MAX_CELL) {
        throw new Error(
          `第 ${row + 1} 行第 ${col + 1} 列有 ${length} 个字符，超过 Excel 单元格上限 ${EXCEL_MAX_CELL}`,
        )
      }
    }
  }
}

function sheetXml(rows) {
  const parts = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
  ]
  rows.forEach((row, rowIndex) => {
    parts.push(`<row r="${rowIndex + 1}">`)
    row.forEach((cell, colIndex) => {
      const text = String(cell ?? '')
      // 空格子直接不写，Excel 读出来仍是空单元格。
      if (!text) return
      parts.push(
        `<c r="${columnName(colIndex + 1)}${rowIndex + 1}" t="inlineStr">`
        + `<is><t xml:space="preserve">${xmlText(text)}</t></is></c>`,
      )
    })
    parts.push('</row>')
  })
  parts.push('</sheetData></worksheet>')
  return parts.join('')
}

/**
 * 把二维字符串数组写成 xlsx 二进制。
 *
 * @param {string[][]} rows 每行的单元格文本；空值按空单元格写。
 * @param {{ sheet?: string }} [options] sheet 为工作表名，非法字符会自动替换。
 * @returns {Blob} MIME 为 xlsx 的文件内容。
 */
export function xlsxBlob(rows, { sheet = '表格' } = {}) {
  validate(rows)
  const sheetPart = sheetXml(rows)
  return zipStore([
    {
      name: '[Content_Types].xml',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        + '</Types>',
    },
    {
      name: '_rels/.rels',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        + '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + `<sheets><sheet name="${xmlAttr(sheetNameOf(sheet))}" sheetId="1" r:id="rId1"/></sheets>`
        + '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        + '</Relationships>',
    },
    { name: 'xl/worksheets/sheet1.xml', text: sheetPart },
  ])
}
