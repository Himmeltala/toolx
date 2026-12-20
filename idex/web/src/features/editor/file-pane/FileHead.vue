<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:19:44
 * @FilePath: \idex\web\src\features\editor\file-pane\FileHead.vue
 * @Description: 文件头：操作按钮。
-->
<template>
  <div class="file-head">
    <div class="spacer" />
    <slot name="actions" />
  </div>
</template>

<style scoped>
.file-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 34px;
  padding: 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.spacer {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
