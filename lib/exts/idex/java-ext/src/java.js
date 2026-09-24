/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \lib\exts\idex\java-ext\src\java.js
 * @Description: Java 文件，交给 Eclipse JDT Language Server。
 */

import { java } from '@codemirror/lang-java'

export default {
  id: 'java',
  title: 'Java',
  extensions: ['java'],
  label: () => 'Java',
  server: 'java',
  cmLanguage: () => 'java',
  grammar: () => java(),
  formatOptions() {
    return { tabSize: 4, insertSpaces: true }
  },
}
