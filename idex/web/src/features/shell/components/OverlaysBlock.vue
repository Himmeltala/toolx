<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:03:48
 * @FilePath: \idex\web\src\features\shell\components\OverlaysBlock.vue
 * @Description: 全局浮层积木：把通知、设置、命令面板、快速打开、工作副本切换与功能圆盘拼成一组。
-->
<template>
  <ToastBlock />
  <SettingsDialogBlock />
  <CommandPaletteBlock />
  <QuickOpenBlock />
  <WorkspaceSwitcherBlock />
  <DockWheel />
</template>

<script setup>
import ToastBlock from './ToastBlock.vue'
import SettingsDialogBlock from './SettingsDialogBlock.vue'
import CommandPaletteBlock from './CommandPaletteBlock.vue'
import QuickOpenBlock from './QuickOpenBlock.vue'
import WorkspaceSwitcherBlock from './WorkspaceSwitcherBlock.vue'
import DockWheel from '../../dock/components/DockWheel.vue'
</script>
