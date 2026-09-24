/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:25:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\tests\csvParse.test.js
 * @Description: CSV 插件的解析：引号、转义与换行。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDelimited } from '../../../lib/exts/idex/csv-ext/src/csv.js'

test('按逗号切行与列，末尾换行不多出一行', () => {
  assert.deepEqual(parseDelimited('a,b\n1,2\n'), [
    ['a', 'b'],
    ['1', '2'],
  ])
})

test('引号里的分隔符与换行不切', () => {
  assert.deepEqual(parseDelimited('a,"b,c",d\n"x\ny",2,3\n'), [
    ['a', 'b,c', 'd'],
    ['x\ny', '2', '3'],
  ])
})

test('转义引号还原，制表符分隔也能用', () => {
  assert.deepEqual(parseDelimited('"say ""hi""",b\n', ','), [['say "hi"', 'b']])
  assert.deepEqual(parseDelimited('a\tb\n1\t2\n', '\t'), [
    ['a', 'b'],
    ['1', '2'],
  ])
})
