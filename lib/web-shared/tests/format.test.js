/*
 * @Author: Himmeltala
 * @Date: 2026-11-14 20:30:17
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\tests\format.test.js
 * @Description: 
 */

// 纯格式化函数测试：不跑浏览器，只验输出口径。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  baseName,
  dirName,
  firstLine,
  formatAgo,
  formatBytes,
  formatCompact,
  formatClock,
  formatTime,
  formatDateTime,
  formatTimestamp,
  startOfWeek,
  formatMoney,
  formatNumber,
  shortPath,
  shortenPath,
} from '../src/utils/commons/format.js'

test('路径：最后一段、目录、去掉开头斜杠', () => {
  assert.equal(baseName('/home/me/project/'), 'project')
  assert.equal(baseName(''), '')
  assert.equal(dirName('/home/me/project/file.js'), '/home/me/project')
  assert.equal(dirName('file.js'), '')
  assert.equal(shortPath('///a/b'), 'a/b')
})

test('长路径从中间省略，短路径不动', () => {
  assert.equal(shortenPath('short'), 'short')
  const text = 'aaaaaaaaaa/bbbbbbbbbb/cccccccccc/dddddddddd'
  const cut = shortenPath(text, 20)
  assert.equal(cut.length, 20)
  assert.ok(cut.includes('…'))
  assert.ok(cut.startsWith('aaa'))
  assert.ok(cut.endsWith('dddd'))
})

test('提交说明只取第一行非空内容', () => {
  assert.equal(firstLine('\n\n  fix: 标题\n正文'), '  fix: 标题')
  assert.equal(firstLine(''), '（没有写提交说明）')
})

test('日期按本地时区显示，可到秒，坏值截断', () => {
  const date = new Date(2026, 0, 2, 3, 4, 5)
  assert.equal(formatDateTime(date.toISOString()), '2026-01-02 03:04')
  assert.equal(formatDateTime(date.toISOString(), true), '2026-01-02 03:04:05')
  assert.equal(formatTimestamp(date.getTime()), '2026-01-02 03:04:05')
  assert.equal(formatTimestamp(date.getTime() / 1000, { unit: 's' }), '2026-01-02 03:04:05')
  assert.equal(formatTimestamp(0, { fallback: '-' }), '-')
  assert.equal(formatClock(date.getTime() / 1000), '03:04:05')
  assert.equal(formatClock(date.getTime(), { unit: 'ms', seconds: false }), '03:04')
  assert.equal(formatTime(new Date(2026, 0, 2)), '2026-01-02')
  assert.equal(formatTime(''), '')
  assert.equal(formatTime(date, 'YYYY-MM-DD_HHmmss'), '2026-01-02_030405')
  assert.equal(formatTime(date, 'YYYY/MM/DD HH:mm'), '2026/01/02 03:04')
  assert.equal(formatTime(date, 'YY-MM-DD HH:mm:ss.SSS'), '26-01-02 03:04:05.000')
  assert.equal(formatTime('garbage'), '')
  assert.equal(formatDateTime(''), '')
  assert.equal(formatDateTime('not-a-date'), 'not-a-date')
})

test('一周从周一开始', () => {
  assert.equal(formatTime(startOfWeek(new Date(2026, 0, 4))), '2025-12-29')
  assert.equal(formatTime(startOfWeek(new Date(2026, 0, 5))), '2026-01-05')
})

test('相对时间按秒级时间戳换算', () => {
  const now = 1_700_000_000_000
  const base = now / 1000
  assert.equal(formatAgo(0, now), '')
  assert.equal(formatAgo(base - 30, now), '30 秒前')
  assert.equal(formatAgo(base - 90, now), '1 分钟前')
  assert.equal(formatAgo(base - 3900, now), '1 小时前')
  assert.equal(formatAgo(base - 90000, now), '1 天前')
  assert.equal(formatAgo(base + 10, now), '0 秒前')
})

test('文件大小默认字节、KB、MB 与现有显示一致', () => {
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1024), '1.0 KB')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(1024 * 1024), '1.00 MB')
  assert.equal(formatBytes(), '0 B')
})

test('文件大小的单位与精度可配', () => {
  assert.equal(
    formatBytes(1536, { units: ['B', 'KiB'], precision: [0, 2], base: 1024 }),
    '1.50 KiB',
  )
})

test('数字、金额与大数缩写保持 llmx 口径', () => {
  assert.equal(formatNumber(1234.6), '1,235')
  assert.equal(formatNumber('x'), '0')
  assert.equal(formatMoney(null), '--')
  assert.equal(formatMoney(12.5), '12.5000')
  assert.equal(formatCompact(999), '999')
  assert.equal(formatCompact(1500), '1,500')
  assert.equal(formatCompact(25_000), '2.5万')
  assert.equal(formatCompact(2_500_000), '250.0万')
  assert.equal(formatCompact(100_000_000), '1.00亿')
  assert.equal(formatCompact(1_000_000_000), '10.00亿')
})
