/*
 * @Author: Himmeltala
 * @Date: 2026-12-22 22:06:36
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 01:15:00
 * @FilePath: \idex\web\tests\notifications.test.js
 * @Description: 统一通知与进度状态机的回归测试：级别、进度合并、取消与收尾。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import {
  applyProgressPatch,
  clampPercent,
  defaultTimeout,
  normalizeLevel,
} from '../src/features/notifications/lib/model.js'
import { useNotificationsStore } from '../src/stores/notifications.js'

function freshStore() {
  setActivePinia(createPinia())
  const store = useNotificationsStore()
  return store
}

test('级别别名与默认超时', () => {
  assert.equal(normalizeLevel('primary'), 'success')
  assert.equal(normalizeLevel('failed'), 'error')
  assert.equal(normalizeLevel('未知'), 'info')
  assert.equal(defaultTimeout('error'), 0)
  assert.equal(defaultTimeout('warning'), 7000)
  assert.equal(defaultTimeout('success'), 4500)
})

test('进度补丁合并百分比、阶段文字与字节', () => {
  assert.equal(clampPercent(-1), 0)
  assert.equal(clampPercent(120), 100)
  assert.equal(clampPercent('x'), 0)

  const next = applyProgressPatch(
    { percent: 0, indeterminate: true, message: '准备', detail: '' },
    { loaded: 25, total: 100, message: '上传 a.txt', detail: '25 B / 100 B' },
  )
  assert.equal(next.percent, 25)
  assert.equal(next.message, '上传 a.txt')
  assert.equal(next.detail, '25 B / 100 B')
  assert.equal(next.indeterminate, true)

  const updated = applyProgressPatch(next, { percent: 60, indeterminate: false })
  assert.equal(updated.percent, 60)
  assert.equal(updated.indeterminate, false)
  assert.equal(applyProgressPatch(updated, 80).percent, 80)
})

test('普通消息按级别设置超时，关闭后移除并清计时器', async () => {
  const store = freshStore()
  const errorId = store.pushMessage({ message: '失败', level: 'error' })
  const infoId = store.pushMessage({ message: '完成', level: 'success' })
  const errorItem = store.items.find((item) => item.id === errorId)
  const infoItem = store.items.find((item) => item.id === infoId)
  assert.equal(errorItem.timeout, 0)
  assert.equal(infoItem.timeout, 4500)

  store.close(errorId)
  assert.equal(store.items.some((item) => item.id === errorId), false)

  store.close(infoId)
  const quickId = store.pushMessage({ message: '很快消失', level: 'info', timeout: 5 })
  await new Promise((resolve) => setTimeout(resolve, 25))
  assert.equal(store.items.some((item) => item.id === quickId), false)
  store.clear()
})

test('相同通知合并并累计数量', () => {
  const store = freshStore()
  const first = store.pushMessage({ message: '已保存', level: 'success' })
  const second = store.pushMessage({ message: '已保存', level: 'success' })
  assert.equal(second, first)
  assert.equal(store.items.length, 1)
  assert.equal(store.items[0].count, 2)

  store.pushMessage({ message: '已保存', level: 'success', detail: '不同详情' })
  assert.equal(store.items.length, 2)
  assert.equal(store.items[0].count, 2)
  assert.equal(store.items[1].count, 1)
  store.clear()
})

test('进度任务更新、订阅变化并能请求取消', () => {
  const store = freshStore()
  const handle = store.startProgress({ title: '上传', cancellable: true })
  const changes = []
  const cancels = []
  const off = handle.onChange((snapshot) => changes.push(snapshot))
  handle.onCancel((reason) => cancels.push(reason))

  assert.equal(handle.state, 'running')
  handle.report({ message: '上传 a.txt', loaded: 5, total: 10 })
  assert.equal(handle.snapshot.percent, 50)
  assert.equal(handle.snapshot.message, '上传 a.txt')
  assert.equal(changes.at(-1).message, '上传 a.txt')

  assert.equal(store.cancelProgress(handle.id, '不要了'), true)
  assert.equal(handle.state, 'cancelling')
  assert.equal(handle.signal.aborted, true)
  assert.deepEqual(cancels, ['不要了'])
  assert.equal(handle.cancel(), false)

  handle.cancelled({ message: '已取消上传' })
  assert.equal(handle.state, 'cancelled')
  assert.equal(handle.snapshot.message, '已取消上传')
  assert.equal(handle.snapshot.level, 'info')
  off()
  store.clear()
})

test('不可取消的进度不会响应取消请求，完成与失败各有结果', () => {
  const store = freshStore()
  const fixed = store.startProgress({ title: '固定进度', cancellable: false })
  assert.equal(store.cancelProgress(fixed.id), false)
  fixed.done({ message: '处理完成' })
  assert.equal(fixed.state, 'done')
  assert.equal(fixed.snapshot.percent, 100)
  assert.equal(fixed.snapshot.level, 'success')

  const failed = store.startProgress({ title: '会失败' })
  failed.fail(new Error('磁盘满了'))
  assert.equal(failed.state, 'failed')
  assert.equal(failed.snapshot.message, '磁盘满了')
  assert.equal(failed.snapshot.level, 'error')
  assert.equal(failed.snapshot.timeout, 0)
  store.clear()
})
