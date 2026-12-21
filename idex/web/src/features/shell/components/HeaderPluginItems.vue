<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderPluginItems.vue
 * @Description: 顶栏插件图标区：按 order 渲染 header.items 贡献点。
-->
<template>
  <component
    :is="item.component"
    v-for="item in items"
    :key="item.key"
    :services="item.services"
    :settings="item.settings"
  />
</template>

<script setup>
import { computed } from 'vue'
import { extensionHost } from '../../extensions/index.js'
import { extensionServicesFor } from '../../extensions/lib/services.js'
import { lazyComponentOf } from '../../extensions/lib/lazyComponent.js'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'

const extensions = useExtensionsStore()
const settings = useSettingsStore()

const items = computed(() =>
  extensionHost
    .contributions('header.items', extensions.installed)
    .filter(({ value }) => value && typeof value.id === 'string' && typeof value.load === 'function')
    .map(({ extension, value }) => ({
      key: `${extension.id}.${value.id}`,
      order: Number.isFinite(Number(value.order)) ? Number(value.order) : 0,
      component: lazyComponentOf(value.load),
      services: extensionServicesFor(extension.id),
      settings: settings.settingsFor(extension.id),
    }))
    .filter((item) => item.component)
    .sort((left, right) => left.order - right.order || left.key.localeCompare(right.key)),
)
</script>
