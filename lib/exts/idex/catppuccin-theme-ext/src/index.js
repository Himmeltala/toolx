/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \lib\exts\idex\catppuccin-theme-ext\src\index.js
 * @Description: Catppuccin 主题插件：Latte 白昼与 Mocha 黑夜两套界面及编辑器配色。
 */
import { editorAppearance } from './theme.js'

const LIGHT_PALETTE = {
  dark: false,
  bg: '#eff1f5',
  fg: '#4c4f69',
  gutterBg: '#e6e9ef',
  gutterFg: '#6c6f85',
  border: '#bcc0cc',
  selection: '#1e66f540',
  activeLine: '#e6e9ef',
  activeGutter: '#dce0e8',
  keyword: '#8839ef',
  string: '#40a02b',
  number: '#fe640b',
  comment: '#8c8fa1',
  function: '#1e66f5',
  type: '#df8e1d',
  operator: '#04a5e5',
  link: '#1e66f5',
  heading: '#1e66f5',
  invalid: '#d20f39',
}

const DARK_PALETTE = {
  dark: true,
  bg: '#1e1e2e',
  fg: '#cdd6f4',
  gutterBg: '#181825',
  gutterFg: '#a6adc8',
  border: '#313244',
  selection: '#89b4fa40',
  activeLine: '#313244',
  activeGutter: '#313244',
  keyword: '#cba6f7',
  string: '#a6e3a1',
  number: '#fab387',
  comment: '#6c7086',
  function: '#89b4fa',
  type: '#f9e2af',
  operator: '#89dceb',
  link: '#89b4fa',
  heading: '#89b4fa',
  invalid: '#f38ba8',
}

export default {
  id: 'catppuccin-theme',
  apiVersion: 3,
  name: 'Catppuccin 主题',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.themes': [
      {
        id: 'catppuccin',
        title: 'Catppuccin',
        light: {
          colors: {
            background: '#eff1f5',
            surface: '#e6e9ef',
            'surface-variant': '#ccd0da',
            'on-surface': '#4c4f69',
            'on-surface-variant': '#6c6f85',
            primary: '#1e66f5',
            'on-primary': '#ffffff',
            secondary: '#8839ef',
            'on-secondary': '#ffffff',
            info: '#209fb5',
            'on-info': '#ffffff',
            success: '#40a02b',
            'on-success': '#ffffff',
            warning: '#df8e1d',
            'on-warning': '#11111b',
            error: '#d20f39',
            'on-error': '#ffffff',
            ready: '#40a02b',
            'on-ready': '#ffffff',
            failed: '#d20f39',
            'on-failed': '#ffffff',
            modified: '#df8e1d',
            added: '#40a02b',
            deleted: '#d20f39',
            unversioned: '#9ca0b0',
          },
          editor: editorAppearance(LIGHT_PALETTE),
        },
        dark: {
          colors: {
            background: '#11111b',
            surface: '#1e1e2e',
            'surface-variant': '#313244',
            'on-surface': '#cdd6f4',
            'on-surface-variant': '#a6adc8',
            primary: '#89b4fa',
            'on-primary': '#11111b',
            secondary: '#cba6f7',
            'on-secondary': '#11111b',
            info: '#74c7ec',
            'on-info': '#11111b',
            success: '#a6e3a1',
            'on-success': '#11111b',
            warning: '#f9e2af',
            'on-warning': '#11111b',
            error: '#f38ba8',
            'on-error': '#11111b',
            ready: '#a6e3a1',
            'on-ready': '#11111b',
            failed: '#f38ba8',
            'on-failed': '#11111b',
            modified: '#f9e2af',
            added: '#a6e3a1',
            deleted: '#f38ba8',
            unversioned: '#6c7086',
          },
          editor: editorAppearance(DARK_PALETTE),
        },
      },
    ],
  },
}
