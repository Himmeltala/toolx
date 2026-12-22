/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 02:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\tests\extensionEvents.test.js
 * @Description: 插件事件总线、插件命名空间与 activate 清理的回归。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { emitEvent, onEvent, onceEvent } from '../src/features/extensions/lib/events.js'
import {
  clearExtensionServices,
  extensionServicesFor,
  setExtensionServices,
} from '../src/features/extensions/lib/services.js'
import { EXTENSION_API, createExtensionHost } from '../src/features/extensions/lib/host.js'

test('事件总线：退订后不再收到，回调抛错不影响其他订阅者', () => {
  const seen = []
  const offBad = onEvent('demo.event', () => {
    throw new Error('boom')
  })
  const offGood = onEvent('demo.event', (payload) => seen.push(payload))
  emitEvent('demo.event', { n: 1 })
  assert.deepEqual(seen, [{ n: 1 }])
  offBad()
  offGood()
  emitEvent('demo.event', { n: 2 })
  assert.deepEqual(seen, [{ n: 1 }])
})

test('once 只触发一次', () => {
  const seen = []
  onceEvent('demo.once', (payload) => seen.push(payload))
  emitEvent('demo.once', 'a')
  emitEvent('demo.once', 'b')
  assert.deepEqual(seen, ['a'])
})

test('插件只能发自己命名空间的事件', () => {
  const own = []
  const foreign = []
  const host = []
  const offOwn = onEvent('ext.a.ping', (payload) => own.push(payload))
  const offForeign = onEvent('ext.b.ping', (payload) => foreign.push(payload))
  const offHost = onEvent('file.saved', (payload) => host.push(payload))

  const scoped = extensionServicesFor('a')
  scoped.events.emit('ext.a.ping', { n: 1 })
  scoped.events.emit('ext.b.ping', { n: 2 })
  scoped.events.emit('file.saved', { path: 'x' })

  assert.deepEqual(own, [{ n: 1 }])
  assert.deepEqual(foreign, [])
  assert.deepEqual(host, [])
  offOwn()
  offForeign()
  offHost()
})

test('插件调用通知与进度时自动带上插件来源', () => {
  const notified = []
  const started = []
  setExtensionServices({
    notify: (input) => {
      notified.push(input)
      return 'id'
    },
    progress: {
      start: (options) => {
        started.push(options)
        return { id: 'p' }
      },
    },
  })
  const scoped = extensionServicesFor('demo')
  scoped.notify('出了点问题', 'error')
  scoped.notify({ message: '完成', level: 'success' })
  scoped.progress.start({ title: '处理中' })
  assert.deepEqual(notified, [
    { message: '出了点问题', level: 'error', source: { kind: 'plugin', id: 'demo' } },
    { message: '完成', level: 'success', source: { kind: 'plugin', id: 'demo' } },
  ])
  assert.deepEqual(started, [{ title: '处理中', source: { kind: 'plugin', id: 'demo' } }])
  clearExtensionServices()
})

test('activate 拿到 services 与 dispose bag，停用时一起清理', () => {
  setExtensionServices({ notify: () => {} })
  const host = createExtensionHost([], { settingsFor: () => ({ get: () => undefined }) })
  let context = null
  let returned = 0
  let subscribed = 0
  host.setExtensions([
    {
      id: 'demo',
      apiVersion: EXTENSION_API,
      activate(ctx) {
        context = ctx
        ctx.subscriptions.add(() => {
          subscribed += 1
        })
        return () => {
          returned += 1
        }
      },
    },
  ])
  host.reactivate()
  assert.equal(typeof context.services.notify, 'function')
  assert.equal(typeof context.services.events.on, 'function')
  assert.equal(typeof context.log, 'function')

  host.setEnabled([])
  assert.equal(returned, 1)
  assert.equal(subscribed, 1)
  clearExtensionServices()
})
