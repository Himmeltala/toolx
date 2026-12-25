<!--
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \llmx\web\src\App.vue
 * @Description: llmx 网页看板的外壳：顶栏、左侧菜单与页面路由。
-->

<template>
  <v-app>
    <v-app-bar density="comfortable" flat border="b">
      <v-app-bar-nav-icon title="收起或展开菜单" @click="drawer = !drawer" />
      <v-app-bar-title>
        <span class="title">llmx</span>
      </v-app-bar-title>
      <template #append>
        <AlertBell />
        <v-btn
          :icon="dark ? 'mdi-weather-sunny' : 'mdi-weather-night'"
          :title="dark ? '切到浅色' : '切到深色'"
          variant="text"
          @click="flipTheme"
        />
      </template>
    </v-app-bar>

    <v-navigation-drawer v-model="drawer" :width="navWidth" :elevation="0" class="nav-drawer">
      <div class="nav">
        <div class="nav-body">
          <v-list nav density="compact">
            <v-list-item
              v-for="item in PAGES"
              :key="item.key"
              :to="item.path"
              :prepend-icon="item.icon"
              :title="item.title"
            />
          </v-list>
        </div>
      </div>
    </v-navigation-drawer>

    <v-main>
      <div class="main">
        <SplitHandle
          v-show="drawer"
          axis="x"
          :active="resizing"
          @start="startSplit"
          @reset="resetSplit"
        />
        <div class="main-body">
          <router-view />
        </div>
      </div>
    </v-main>

    <ToastHost v-model="snack.on" :text="snack.text" :color="snack.color" />
  </v-app>
</template>

<script setup>
import { ref, shallowRef } from 'vue'
import { PAGES } from './router'
import AlertBell from './components/AlertBell.vue'
import { useThemeToggle } from '@toolx/web-shared/theme'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { useSplitPane } from '@toolx/web-shared/split'
import { ToastHost } from '@toolx/web-shared/feedbacks'
import { snack } from './composables/notice'
import { rememberTheme } from './plugins/vuetify'

const drawer = ref(true)

// 左侧菜单的宽度随分隔条拖动改变，双击还原；上限按整个窗口算，右侧至少留出正文的宽度。
const viewport = shallowRef(document.documentElement)
const { size: navWidth, resizing, start: startSplit, reset: resetSplit } = useSplitPane({
  area: viewport,
  initial: 200,
  min: 160,
  rightMin: 420,
  persist: 'llmx.nav-width',
})

// 没手动切过深浅色时跟着系统走，系统换主题页面当场跟上。
const { dark, toggle: flipTheme } = useThemeToggle({
  storageKey: 'llmx-theme',
  rememberTheme,
  followSystem: true,
})
</script>

<style scoped>

.nav-drawer {
  transition: transform 0.18s ease, opacity 0.14s ease;
}

.nav-drawer:not(.v-navigation-drawer--active) {
  opacity: 0;
}

.v-main {
  transition: none;
  /* 正文整片用 surface 底色，区域之间只靠线条划分，跟 idex 的面板一个路子。 */
  background: rgb(var(--v-theme-surface));
}

.title {
  font-weight: 700;
}

.nav {
  display: flex;
  height: 100%;
}
.nav-body {
  flex: 1 1 auto;
  min-width: 0;
  overflow-y: auto;
}
.main {
  display: flex;
  align-items: stretch;
  min-height: 0;
}
.main-body {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
</style>
