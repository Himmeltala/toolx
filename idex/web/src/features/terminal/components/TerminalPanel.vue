<!--
 * @Author: Himmeltala
 * @Date: 2026-11-25 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\terminal\components\TerminalPanel.vue
 * @Description: 终端视图内容：只渲染各终端自己的 xterm，组与终端导航在标题栏。
-->
<template>
  <div class="terminal-panel">
    <div class="term-body">
      <!-- 每个终端常驻在自己的位置上，只切显隐；display 来回切会让 xterm 重排画布。 -->
      <div
        v-for="item in items"
        :key="item.key"
        class="term-slot"
        :class="{ active: item.key === activeKey }"
      >
        <TerminalView :session="item" :active="item.key === activeKey" />
        <EmptyState
          v-if="item.status === 'error'"
          class="term-error"
          icon="mdi-alert-circle-outline"
          :icon-size="40"
          title="终端打不开"
          :hint="item.error || '终端出错了'"
        />
      </div>
      <EmptyState
        v-if="!items.length"
        icon="mdi-console"
        :icon-size="44"
        title="还没有终端"
        :hint="wsId ? '点上面的 + 新建一个。' : '选一个工作副本，或在上面的终端组里点 + 新建。'"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, watch } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import { useTerminalsStore } from '../../../stores/terminals'
import TerminalView from './TerminalView.vue'

const props = defineProps({
  wsId: { type: String, default: '' },
})

const store = useTerminalsStore()
// 显示哪一组：查看组还有终端就看它，否则回到当前工作区的第一组。
// 这里只读不写，写回交给 watcher，避免在计算属性里改状态。
const shownId = computed(() => {
  const view = store.viewGroupId
  if (store.list(view).length) return view
  return store.firstGroup(props.wsId)?.id || ''
})
const items = computed(() => (shownId.value ? store.list(shownId.value) : []))
const activeKey = computed(() => (shownId.value ? store.activeSlot(shownId.value)?.key || '' : ''))

watch(shownId, async (id) => {
  if (!id) return
  if (store.viewGroupId !== id) store.setView(id)
  // 切到一组本地还没有的（比如刷新后换工作区），同样先接服务端会话。
  if (!store.list(id).length) await store.restore(store.wsOf(id))
})

// 刷新后本地是空的，先把服务端还活着的会话接回来；
// 只有从来没开过终端（哪个工作区都没有）才自动建一个，其余等用户点 +。
// 当前没选中工作副本也照常挂载：工作副本移出列表后终端组还在，不能连面板一起收掉。
onMounted(async () => {
  // 查看组可能属于别的工作区；先按组找回工作区再恢复会话。
  const view = store.viewGroupId
  const viewWs = store.wsOf(view)
  if (viewWs) await store.restore(viewWs)
  if (view && store.list(view).length) return
  if (!props.wsId) return
  if (viewWs !== props.wsId) await store.restore(props.wsId)
  const own = store.firstGroup(props.wsId)
  if (own) {
    store.setView(own.id)
    return
  }
  store.setView('')
  // 头一回打开、且哪都没有终端才自动建；之后一律等用户点 +。
  store.bootstrap(props.wsId)
})

</script>

<style scoped>
.terminal-panel {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.term-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.term-slot {
  position: absolute;
  inset: 0;
  display: flex;
  visibility: hidden;
}
.term-slot.active {
  visibility: visible;
}
.term-error {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: rgb(var(--v-theme-surface));
}
</style>
