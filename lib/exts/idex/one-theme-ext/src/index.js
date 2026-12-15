/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \lib\exts\idex\one-theme-ext\src\index.js
 * @Description: One 主题插件：白昼与黑夜两套界面及编辑器配色。
 */
import { editorAppearance } from './theme.js'

const LIGHT_PALETTE = {
  dark: false,
  bg: '#fafafa',
  fg: '#383a42',
  gutterBg: '#f0f0f1',
  gutterFg: '#696c77',
  border: '#d0d0d1',
  selection: '#4078f240',
  activeLine: '#f0f0f1',
  activeGutter: '#e5e5e6',
  keyword: '#a626a4',
  string: '#50a14f',
  number: '#986801',
  comment: '#a0a1a7',
  function: '#4078f2',
  type: '#c18401',
  operator: '#0184bc',
  link: '#4078f2',
  heading: '#e45649',
  invalid: '#e45649',
}

const DARK_PALETTE = {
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
  type: '#e5c07b',
  operator: '#56b6c2',
  link: '#61afef',
  heading: '#e06c75',
  invalid: '#ffffff',
}

export default {
  id: 'one-theme',
  apiVersion: 3,
  name: 'One 主题',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.themes': [
      {
        id: 'one',
        title: 'One',
        light: {
          colors: {
            background: '#fafafa',
            surface: '#ffffff',
            'surface-variant': '#eaeaeb',
            'on-surface': '#383a42',
            'on-surface-variant': '#696c77',
            primary: '#4078f2',
            'on-primary': '#ffffff',
            secondary: '#a626a4',
            'on-secondary': '#ffffff',
            info: '#0184bc',
            'on-info': '#ffffff',
            success: '#50a14f',
            'on-success': '#ffffff',
            warning: '#986801',
            'on-warning': '#ffffff',
            error: '#e45649',
            'on-error': '#ffffff',
            ready: '#50a14f',
            'on-ready': '#ffffff',
            failed: '#e45649',
            'on-failed': '#ffffff',
            modified: '#986801',
            added: '#50a14f',
            deleted: '#e45649',
            unversioned: '#a0a1a7',
          },
          editor: editorAppearance(LIGHT_PALETTE),
        },
        dark: {
          colors: {
            background: '#21252b',
            surface: '#282c34',
            'surface-variant': '#2c313c',
            'on-surface': '#abb2bf',
            'on-surface-variant': '#7f848e',
            primary: '#61afef',
            'on-primary': '#282c34',
            secondary: '#c678dd',
            'on-secondary': '#282c34',
            info: '#56b6c2',
            'on-info': '#282c34',
            success: '#98c379',
            'on-success': '#282c34',
            warning: '#d19a66',
            'on-warning': '#282c34',
            error: '#e06c75',
            'on-error': '#282c34',
            ready: '#98c379',
            'on-ready': '#282c34',
            failed: '#e06c75',
            'on-failed': '#282c34',
            modified: '#d19a66',
            added: '#98c379',
            deleted: '#e06c75',
            unversioned: '#5c6370',
          },
          editor: editorAppearance(DARK_PALETTE),
        },
      },
    ],
  },
}
