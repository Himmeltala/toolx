/*
 * @Author: Himmeltala
 * @Date: 2026-12-03 14:20:50
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\dsh\sections.js
 * @Description: 
 */

// DeepSeek Harness 的功能分区。
import { defineAsyncComponent } from 'vue'

export const DSH_SECTIONS = [
  {
    key: 'profiles',
    title: '配置档',
    icon: 'mdi-file-cog-outline',
    component: defineAsyncComponent(() => import('./widgets/DshProfiles.vue')),
  },
  {
    key: 'instructions',
    title: '指令',
    icon: 'mdi-note-text-outline',
    component: defineAsyncComponent(() => import('../shared/widgets/InstructionsEditor.vue')),
    props: { endpoint: '/dsh/instructions', rootName: 'DeepSeek Harness' },
  },
  {
    key: 'sessions',
    title: '会话',
    icon: 'mdi-forum-outline',
    component: defineAsyncComponent(() => import('./widgets/DshSessions.vue')),
  },
]
