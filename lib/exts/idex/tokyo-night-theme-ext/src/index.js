/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \lib\exts\idex\tokyo-night-theme-ext\src\index.js
 * @Description: Tokyo Night 主题插件：Day 白昼与 Night 黑夜两套界面及编辑器配色。
 */
import { editorAppearance } from './theme.js'

const LIGHT_PALETTE = {
  dark: false,
  bg: '#e1e2e7',
  fg: '#3760bf',
  gutterBg: '#d5d6db',
  gutterFg: '#848cb5',
  border: '#c4c8da',
  selection: '#2e7de940',
  activeLine: '#d5d6db',
  activeGutter: '#c4c8da',
  keyword: '#9854f1',
  string: '#587539',
  number: '#b15c00',
  comment: '#848cb5',
  function: '#2e7de9',
  type: '#007197',
  operator: '#007197',
  link: '#2e7de9',
  heading: '#2e7de9',
  invalid: '#f52a65',
}

const DARK_PALETTE = {
  dark: true,
  bg: '#1a1b26',
  fg: '#c0caf5',
  gutterBg: '#16161e',
  gutterFg: '#565f89',
  border: '#292e42',
  selection: '#7aa2f740',
  activeLine: '#292e42',
  activeGutter: '#292e42',
  keyword: '#bb9af7',
  string: '#9ece6a',
  number: '#ff9e64',
  comment: '#565f89',
  function: '#7aa2f7',
  type: '#2ac3de',
  operator: '#89ddff',
  link: '#7dcfff',
  heading: '#7aa2f7',
  invalid: '#f7768e',
}

export default {
  id: 'tokyo-night-theme',
  apiVersion: 3,
  name: 'Tokyo Night 主题',
  defaultEnabled: true,
  permissions: [],
  contributes: {
    'ui.themes': [
      {
        id: 'tokyo-night',
        title: 'Tokyo Night',
        light: {
          colors: {
            background: '#e1e2e7',
            surface: '#ffffff',
            'surface-variant': '#d5d6db',
            'on-surface': '#3760bf',
            'on-surface-variant': '#6172b0',
            primary: '#2e7de9',
            'on-primary': '#ffffff',
            secondary: '#9854f1',
            'on-secondary': '#ffffff',
            info: '#007197',
            'on-info': '#ffffff',
            success: '#587539',
            'on-success': '#ffffff',
            warning: '#8c6c3e',
            'on-warning': '#ffffff',
            error: '#f52a65',
            'on-error': '#ffffff',
            ready: '#587539',
            'on-ready': '#ffffff',
            failed: '#f52a65',
            'on-failed': '#ffffff',
            modified: '#8c6c3e',
            added: '#587539',
            deleted: '#f52a65',
            unversioned: '#848cb5',
          },
          editor: editorAppearance(LIGHT_PALETTE),
        },
        dark: {
          colors: {
            background: '#1a1b26',
            surface: '#16161e',
            'surface-variant': '#292e42',
            'on-surface': '#c0caf5',
            'on-surface-variant': '#a9b1d6',
            primary: '#7aa2f7',
            'on-primary': '#16161e',
            secondary: '#bb9af7',
            'on-secondary': '#16161e',
            info: '#7dcfff',
            'on-info': '#16161e',
            success: '#9ece6a',
            'on-success': '#16161e',
            warning: '#e0af68',
            'on-warning': '#16161e',
            error: '#f7768e',
            'on-error': '#16161e',
            ready: '#9ece6a',
            'on-ready': '#16161e',
            failed: '#f7768e',
            'on-failed': '#16161e',
            modified: '#e0af68',
            added: '#9ece6a',
            deleted: '#f7768e',
            unversioned: '#565f89',
          },
          editor: editorAppearance(DARK_PALETTE),
        },
      },
    ],
  },
}
