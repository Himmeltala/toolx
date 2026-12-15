/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \lib\exts\idex\github-theme-ext\src\index.js
 * @Description: GitHub 主题插件：白昼与黑夜两套界面及编辑器配色。
 */
import { editorAppearance } from './theme.js'

const LIGHT_PALETTE = {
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
  type: '#0550ae',
  operator: '#24292f',
  link: '#0969da',
  heading: '#0550ae',
  invalid: '#82071e',
}

const DARK_PALETTE = {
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
  type: '#79c0ff',
  operator: '#c9d1d9',
  link: '#58a6ff',
  heading: '#79c0ff',
  invalid: '#f85149',
}

export default {
  id: 'github-theme',
  apiVersion: 3,
  name: 'GitHub 主题',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.themes': [
      {
        id: 'github',
        title: 'GitHub',
        light: {
          colors: {
            background: '#f6f8fa',
            surface: '#ffffff',
            'surface-variant': '#eaeef2',
            'on-surface': '#24292f',
            'on-surface-variant': '#57606a',
            primary: '#0969da',
            'on-primary': '#ffffff',
            secondary: '#57606a',
            'on-secondary': '#ffffff',
            info: '#0969da',
            'on-info': '#ffffff',
            success: '#1a7f37',
            'on-success': '#ffffff',
            warning: '#9a6700',
            'on-warning': '#ffffff',
            error: '#cf222e',
            'on-error': '#ffffff',
            ready: '#1a7f37',
            'on-ready': '#ffffff',
            failed: '#cf222e',
            'on-failed': '#ffffff',
            modified: '#9a6700',
            added: '#1a7f37',
            deleted: '#cf222e',
            unversioned: '#6e7781',
          },
          editor: editorAppearance(LIGHT_PALETTE),
        },
        dark: {
          colors: {
            background: '#010409',
            surface: '#0d1117',
            'surface-variant': '#161b22',
            'on-surface': '#c9d1d9',
            'on-surface-variant': '#8b949e',
            primary: '#58a6ff',
            'on-primary': '#0d1117',
            secondary: '#8b949e',
            'on-secondary': '#0d1117',
            info: '#58a6ff',
            'on-info': '#0d1117',
            success: '#3fb950',
            'on-success': '#0d1117',
            warning: '#d29922',
            'on-warning': '#0d1117',
            error: '#f85149',
            'on-error': '#0d1117',
            ready: '#3fb950',
            'on-ready': '#0d1117',
            failed: '#f85149',
            'on-failed': '#0d1117',
            modified: '#d29922',
            added: '#3fb950',
            deleted: '#f85149',
            unversioned: '#8b949e',
          },
          editor: editorAppearance(DARK_PALETTE),
        },
      },
    ],
  },
}
