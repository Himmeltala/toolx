<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderThemeBlock.vue
 * @Description: 顶栏深浅色开关积木：按顶栏设置决定是否显示。
-->
<template>
  <v-btn
    v-if="header.theme"
    :icon="dark ? 'mdi-weather-sunny' : 'mdi-weather-night'"
    variant="text"
    title="切换深浅色"
    @click="toggleTheme"
  />
</template>

<script setup>
import { useThemeToggle } from '@toolx/web-shared/theme'
import { rememberTheme } from '../../../plugins/vuetify'
import { useHeaderSettings } from '../../settings/composables/useSettings'

const { dark, toggle: toggleTheme } = useThemeToggle({ rememberTheme })
const header = useHeaderSettings()
</script>
