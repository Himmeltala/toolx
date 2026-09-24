/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 10:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 11:30:00
 * @FilePath: \idex\web\src\features\editor\core\jumpHint.js
 * @Description: 按住 Ctrl 悬浮到可跳转的符号上时画下划线；有没有定义由调用方问语言服务器。
 */
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'
import { symbolAt } from '@toolx/web-shared/text'

// 与 Ctrl 点击跳转取同一个符号：整行文本交给 symbolAt，行列相对行首。
export function hintSymbolAt(doc, pos) {
  if (!Number.isInteger(pos) || pos < 0 || pos > doc.length) return null
  const line = doc.lineAt(pos)
  const symbol = symbolAt(line.text, pos - line.from)
  if (!symbol) return null
  const from = line.from + symbol.character
  return {
    from,
    to: from + symbol.word.length,
    word: symbol.word,
    // symbolAt 只看到这一行，行号用它算不出来，按文档行号取。
    line: line.number - 1,
    character: symbol.character,
  }
}

export function hintRangeAt(doc, pos) {
  const symbol = hintSymbolAt(doc, pos)
  return symbol ? { from: symbol.from, to: symbol.to } : null
}

const hintMark = Decoration.mark({ class: 'cm-jump-hint' })
const setHint = StateEffect.define()

const hintField = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(setHint)) continue
      value = effect.value
        ? Decoration.set([hintMark.range(effect.value.from, effect.value.to)])
        : Decoration.none
    }
    return value
  },
  provide: (field) => EditorView.decorations.from(field),
})

const hintTheme = EditorView.theme({
  '.cm-jump-hint': {
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
    textDecorationThickness: '1px',
    cursor: 'pointer',
  },
})

// 记下指针位置与 Ctrl 按住状态；命中的符号先问 resolve，有定义才画线。
// resolve 为空表示不知道该符号能不能跳，宁可不画。
function hintPlugin(resolve) {
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.view = view
        this.held = false
        this.xy = null
        this.key = ''
        this.seq = 0
        this.timer = 0
        this.current = null
        this.onMove = (event) => {
          this.xy = { x: event.clientX, y: event.clientY }
          if (this.held) this.paint()
        }
        this.onLeave = () => {
          this.xy = null
          this.reset()
        }
        this.onKey = (event) => {
          const held = event.ctrlKey || event.metaKey
          if (held === this.held) return
          this.held = held
          if (held) this.paint()
          else this.reset()
        }
        this.onBlur = () => {
          this.held = false
          this.reset()
        }
        view.dom.addEventListener('mousemove', this.onMove)
        view.dom.addEventListener('mouseleave', this.onLeave)
        window.addEventListener('keydown', this.onKey, true)
        window.addEventListener('keyup', this.onKey, true)
        window.addEventListener('blur', this.onBlur)
      }

      paint() {
        if (!resolve) return
        const pos = this.xy ? this.view.posAtCoords(this.xy) : null
        const symbol = pos == null ? null : hintSymbolAt(this.view.state.doc, pos)
        if (!symbol) {
          this.reset()
          return
        }
        const key = `${symbol.line}:${symbol.character}`
        if (key === this.key) return
        this.key = key
        // 换到新符号时先撤掉旧线，等服务端答复再决定画不画。
        this.clear()
        const seq = ++this.seq
        clearTimeout(this.timer)
        this.timer = setTimeout(async () => {
          let ok = false
          try {
            ok = await resolve(symbol)
          } catch (err) {
            ok = false
          }
          if (seq !== this.seq || !this.held) return
          if (ok) this.apply(symbol)
        }, 80)
      }

      apply(symbol) {
        if (this.current && this.current.from === symbol.from && this.current.to === symbol.to) return
        this.current = { from: symbol.from, to: symbol.to }
        this.view.dispatch({ effects: setHint.of(this.current) })
      }

      clear() {
        if (!this.current) return
        this.current = null
        this.view.dispatch({ effects: setHint.of(null) })
      }

      reset() {
        this.key = ''
        this.seq += 1
        clearTimeout(this.timer)
        this.clear()
      }

      update(update) {
        if (update.docChanged) {
          this.key = ''
          this.current = null
        }
      }

      destroy() {
        clearTimeout(this.timer)
        this.view.dom.removeEventListener('mousemove', this.onMove)
        this.view.dom.removeEventListener('mouseleave', this.onLeave)
        window.removeEventListener('keydown', this.onKey, true)
        window.removeEventListener('keyup', this.onKey, true)
        window.removeEventListener('blur', this.onBlur)
      }
    },
  )
}

export function jumpHintExtension(resolve = null) {
  return [hintField, hintPlugin(resolve), hintTheme]
}
