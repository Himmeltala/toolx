<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\OverlaysBlock.vue
 * @Description: 全局浮层积木：把提示条、设置、命令面板与快速打开拼成一组。
-->
<template>
  <ToastBlock />
  <SettingsDialogBlock />
  <CommandPaletteBlock />
  <QuickOpenBlock />
</template>

<script setup>
import ToastBlock from './ToastBlock.vue'
import SettingsDialogBlock from './SettingsDialogBlock.vue'
import CommandPaletteBlock from './CommandPaletteBlock.vue'
import QuickOpenBlock from './QuickOpenBlock.vue'
</script>
