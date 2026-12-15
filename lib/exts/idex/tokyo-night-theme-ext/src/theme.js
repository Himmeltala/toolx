/*
 * @Author: Himmeltala
 * @Date: 2026-12-16 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-16 00:00:00
 * @FilePath: \lib\exts\idex\tokyo-night-theme-ext\src\theme.js
 * @Description: 调色板到 CodeMirror 主题的渲染：底色、语法高亮与选区等配色。
 */
import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

function withAlpha(hex, alpha) {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const number = Number.parseInt(full, 16)
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`
}

function editorTheme(palette) {
  return EditorView.theme(
    {
      '&': { color: palette.fg, backgroundColor: palette.bg },
      '.cm-lite-minimap': {
        backgroundColor: withAlpha(palette.gutterBg, 'var(--idex-minimap-alpha, 1)'),
      },
      '.cm-content': { caretColor: palette.fg },
      '.cm-gutters': {
        backgroundColor: palette.gutterBg,
        color: palette.gutterFg,
        borderRight: `1px solid ${palette.border}`,
      },
      '.cm-activeLine': { backgroundColor: palette.activeLine },
      '.cm-activeLineGutter': { backgroundColor: palette.activeGutter },
      '&:has(.cm-selectionBackground) .cm-activeLine': { backgroundColor: 'transparent' },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-content ::selection': {
        backgroundColor: palette.selection,
      },
      '.cm-tooltip': {
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
      },
      '.cm-panels': { backgroundColor: palette.gutterBg, color: palette.fg },
      '.cm-searchMatch': {
        backgroundColor: withAlpha(palette.link, 0.3),
        outline: `1px solid ${withAlpha(palette.link, 0.55)}`,
        borderRadius: '2px',
      },
      '.cm-searchMatch.cm-searchMatch-selected': {
        backgroundColor: withAlpha(palette.link, 0.5),
      },
      '.cm-selectionMatch': { backgroundColor: withAlpha(palette.link, 0.18) },
      '.cm-button': {
        backgroundImage: 'none',
        backgroundColor: palette.gutterBg,
        color: palette.fg,
        border: `1px solid ${palette.border}`,
      },
    },
    { dark: palette.dark },
  )
}

function highlightStyle(palette) {
  return HighlightStyle.define([
    { tag: tags.keyword, color: palette.keyword },
    {
      tag: [tags.name, tags.deleted, tags.character, tags.propertyName, tags.macroName],
      color: palette.fg,
    },
    { tag: [tags.function(tags.variableName), tags.labelName], color: palette.function },
    { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: palette.number },
    { tag: [tags.definition(tags.name), tags.separator], color: palette.fg },
    {
      tag: [
        tags.typeName,
        tags.className,
        tags.number,
        tags.changed,
        tags.annotation,
        tags.modifier,
        tags.self,
        tags.namespace,
      ],
      color: palette.type,
    },
    {
      tag: [
        tags.operator,
        tags.operatorKeyword,
        tags.url,
        tags.escape,
        tags.regexp,
        tags.link,
        tags.special(tags.string),
      ],
      color: palette.operator,
    },
    { tag: [tags.meta, tags.comment], color: palette.comment },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.link, color: palette.link, textDecoration: 'underline' },
    { tag: tags.heading, fontWeight: 'bold', color: palette.heading },
    { tag: [tags.atom, tags.bool, tags.special(tags.variableName)], color: palette.number },
    { tag: [tags.processingInstruction, tags.string, tags.inserted], color: palette.string },
    { tag: tags.invalid, color: palette.invalid },
  ])
}

export function editorAppearance(palette) {
  const highlight = highlightStyle(palette)
  return {
    build: () => [editorTheme(palette), syntaxHighlighting(highlight)],
    highlight,
  }
}
