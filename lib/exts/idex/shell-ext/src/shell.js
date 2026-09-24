/*
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:05:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \lib\exts\idex\shell-ext\src\shell.js
 * @Description: Shell 脚本，交给 bash-language-server。
 */

import { StreamLanguage } from '@codemirror/language'
import { shell } from '@codemirror/legacy-modes/mode/shell'

export default {
  id: 'shell',
  title: 'Shell',
  extensions: ['sh', 'bash', 'zsh'],
  label: () => 'Shell',
  server: 'shell',
  cmLanguage: () => 'shell',
  grammar: () => StreamLanguage.define(shell),
  formatOptions() {
    return { tabSize: 4, insertSpaces: true }
  },
}
