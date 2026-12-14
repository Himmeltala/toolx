/*
 * @Author: Himmeltala
 * @Date: 2026-12-05 00:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 00:10:00
 * @FilePath: \lib\exts\idex\themes-ext\src\theme.js
 * @Description: 调色板到 CodeMirror 主题的渲染：底色、语法高亮、折叠与差异字符样式。
 */
import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const SCROLLER_FONT = {
  fontFamily: 'var(--idex-editor-font, var(--toolx-font-mono))',
  fontSize: 'var(--idex-editor-size, var(--toolx-code-size))',
  lineHeight: 'var(--idex-editor-line-height, 1.6)',
  fontWeight: 'var(--idex-editor-weight, normal)',
  letterSpacing: 'var(--idex-editor-letter-spacing, normal)',
}

function withAlpha(hex, alpha) {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const number = Number.parseInt(full, 16)
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`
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

function chrome(palette) {
  return EditorView.theme(
    {
      '&': { height: '100%', color: palette.fg, backgroundColor: palette.bg },
      '.cm-scroller': SCROLLER_FONT,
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
      ...foldIconStyle(),
      ...diffTextStyle(),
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

export function themeOf(palette) {
  const highlight = highlightStyle(palette)
  return {
    build: () => [chrome(palette), syntaxHighlighting(highlight)],
    highlight,
  }
}
