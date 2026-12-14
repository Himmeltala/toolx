/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 00:10:00
 * @FilePath: \idex\web\src\features\editor\core\themes.js
 * @Description: 编辑器主题入口：跟随界面由 idex 自带，其余配色由插件提供。
 */
import { EditorView } from '@codemirror/view'
import { defaultHighlightStyle } from '@codemirror/language'
import { registeredThemes } from './themeRegistry.js'

// 字体、字号、行高、字重与字间距都由编辑器设置写到根节点。
const SCROLLER_FONT = {
  fontFamily: 'var(--idex-editor-font, var(--toolx-font-mono))',
  fontSize: 'var(--idex-editor-size, var(--toolx-code-size))',
  lineHeight: 'var(--idex-editor-line-height, 1.6)',
  fontWeight: 'var(--idex-editor-weight, normal)',
  letterSpacing: 'var(--idex-editor-letter-spacing, normal)',
}

function foldIconStyle() {
  return {
    '.cm-foldGutter .cm-fold-icon': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '14px',
      height: '14px',
      fontSize: '14px',
      lineHeight: '1',
      opacity: '0.75',
    },
  }
}

function diffTextStyle() {
  return {
    '&.cm-merge-a .cm-changedText, .cm-deletedChunk .cm-deletedText': {
      background: 'rgba(255, 0, 0, 0.2) !important',
    },
    '&.cm-merge-b .cm-changedText': {
      background: 'rgba(155, 185, 85, 0.2) !important',
    },
  }
}

function autoTheme() {
  return [
    EditorView.theme({
      '&': {
        height: '100%',
        color: 'rgb(var(--v-theme-on-surface))',
        backgroundColor: 'rgb(var(--v-theme-surface))',
      },
      '.cm-scroller': SCROLLER_FONT,
      '.cm-lite-minimap': {
        backgroundColor: 'rgba(var(--v-theme-surface), var(--idex-minimap-alpha, 1))',
      },
      '.cm-content': { caretColor: 'rgb(var(--v-theme-on-surface))' },
      '.cm-gutters': {
        backgroundColor: 'rgb(var(--v-theme-surface))',
        color: 'rgb(var(--v-theme-on-surface-variant))',
        borderRight: '1px solid rgba(var(--v-theme-on-surface), 0.08)',
      },
      '.cm-activeLine': { backgroundColor: 'rgba(var(--v-theme-primary), 0.06)' },
      '.cm-activeLineGutter': { backgroundColor: 'rgba(var(--v-theme-primary), 0.06)' },
      '&:has(.cm-selectionBackground) .cm-activeLine': { backgroundColor: 'transparent' },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: 'rgba(var(--v-theme-primary), 0.34)',
      },
      '.cm-tooltip': {
        border: '1px solid rgba(var(--v-theme-on-surface), 0.12)',
        backgroundColor: 'rgb(var(--v-theme-surface))',
      },
      '.cm-panels': {
        backgroundColor: 'rgb(var(--v-theme-surface-variant))',
        color: 'rgb(var(--v-theme-on-surface))',
      },
      '.cm-searchMatch': {
        backgroundColor: 'rgba(var(--v-theme-primary), 0.28)',
        outline: '1px solid rgba(var(--v-theme-primary), 0.55)',
        borderRadius: '2px',
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: 'rgba(var(--v-theme-primary), 0.46)',
      },
      '.cm-selectionMatch': { backgroundColor: 'rgba(var(--v-theme-primary), 0.16)' },
      '.cm-button': {
        backgroundImage: 'none',
        backgroundColor: 'rgb(var(--v-theme-surface))',
        color: 'rgb(var(--v-theme-on-surface))',
        border: '1px solid rgba(var(--v-theme-on-surface), 0.12)',
      },
      ...foldIconStyle(),
      ...diffTextStyle(),
    }),
  ]
}

function themeEntries() {
  return [
    { id: 'auto', title: '跟随界面', build: autoTheme },
    ...registeredThemes().map((item) => ({
      id: item.id,
      title: item.title || item.id,
      build: item.build,
      highlight: item.highlight,
    })),
  ]
}

export function editorThemes() {
  return themeEntries()
}

export function editorThemeOf(id) {
  const list = themeEntries()
  return list.find((item) => item.id === id) || list[0]
}

export function editorThemeExtensions(id) {
  return editorThemeOf(id).build()
}

// 代码地图复用插件给的 HighlightStyle。
export function minimapHighlight(id) {
  const theme = registeredThemes().find((item) => item.id === id)
  return theme && theme.highlight ? theme.highlight : defaultHighlightStyle
}
