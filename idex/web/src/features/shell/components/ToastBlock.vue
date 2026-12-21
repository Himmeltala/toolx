<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\ToastBlock.vue
 * @Description: 全局提示条积木。
-->
<template>
  <ToastHost v-model="snack.on" :text="snack.text" :color="snack.color" />
</template>

<script setup>
import { ToastHost } from '@toolx/web-shared/feedbacks'
import { snack } from '../../../utils/notice'
</script>
