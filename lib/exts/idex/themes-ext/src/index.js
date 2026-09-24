/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 22:30:00
 * @FilePath: \lib\exts\idex\themes-ext\src\index.js
 * @Description: 编辑器配色扩展：四套预设的调色板与 CodeMirror 主题渲染。
 */
import { themeOf } from './theme.js'

// 每套主题给出底色、前景与语法色；字段与 idex 的主题引擎约定一致。
export const THEMES = [
  {
    id: 'github-light',
    title: 'GitHub Light',
    palette: {
      dark: false,
      bg: '#ffffff',
      fg: '#24292f',
      gutterBg: '#f6f8fa',
      gutterFg: '#57606a',
      border: '#d0d7de',
      selection: '#0969da40',
      activeLine: '#f6f8fa',
      activeGutter: '#eaeef2',
      keyword: '#cf222e',
      string: '#0a3069',
      number: '#0550ae',
      comment: '#6e7781',
      function: '#8250df',
      variable: '#953800',
      type: '#0550ae',
      operator: '#24292f',
      link: '#0969da',
      heading: '#0550ae',
      invalid: '#82071e',
    },
  },
  {
    id: 'github-dark',
    title: 'GitHub Dark',
    palette: {
      dark: true,
      bg: '#0d1117',
      fg: '#c9d1d9',
      gutterBg: '#010409',
      gutterFg: '#8b949e',
      border: '#30363d',
      selection: '#3392ff55',
      activeLine: '#161b22',
      activeGutter: '#161b22',
      keyword: '#ff7b72',
      string: '#a5d6ff',
      number: '#79c0ff',
      comment: '#8b949e',
      function: '#d2a8ff',
      variable: '#ffa657',
      type: '#79c0ff',
      operator: '#c9d1d9',
      link: '#58a6ff',
      heading: '#79c0ff',
      invalid: '#f85149',
    },
  },
  {
    id: 'one-dark',
    title: 'One Dark',
    palette: {
      dark: true,
      bg: '#282c34',
      fg: '#abb2bf',
      gutterBg: '#282c34',
      gutterFg: '#5c6370',
      border: '#3e4451',
      selection: '#4a5263',
      activeLine: 'rgba(44, 49, 60, 0.55)',
      activeGutter: '#2c313c',
      keyword: '#c678dd',
      string: '#98c379',
      number: '#d19a66',
      comment: '#5c6370',
      function: '#61afef',
      variable: '#e06c75',
      type: '#e5c07b',
      operator: '#56b6c2',
      link: '#61afef',
      heading: '#e06c75',
      invalid: '#ffffff',
    },
  },
  {
    id: 'dracula',
    title: 'Dracula',
    palette: {
      dark: true,
      bg: '#282a36',
      fg: '#f8f8f2',
      gutterBg: '#282a36',
      gutterFg: '#6272a4',
      border: '#44475a',
      selection: '#51567a',
      activeLine: 'rgba(68, 71, 90, 0.55)',
      activeGutter: '#44475a',
      keyword: '#ff79c6',
      string: '#f1fa8c',
      number: '#bd93f9',
      comment: '#6272a4',
      function: '#50fa7b',
      variable: '#ffb86c',
      type: '#8be9fd',
      operator: '#ff79c6',
      link: '#8be9fd',
      heading: '#bd93f9',
      invalid: '#ff5555',
    },
  },
]

const contributions = THEMES.map((item) => ({ ...item, ...themeOf(item.palette) }))

export default {
  id: 'themes',
  apiVersion: 3,
  name: '编辑器配色',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'editor.themes': contributions,
  },
}
