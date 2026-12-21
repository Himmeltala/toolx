<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\SettingsDialogBlock.vue
 * @Description: 设置弹窗积木。
-->
<template>
  <SettingsDialog v-model="shell.settingsOpen" />
</template>

<script setup>
import { useShellStore } from '../../../stores/shell'
import SettingsDialog from '../../settings/components/SettingsDialog.vue'

const shell = useShellStore()
</script>
