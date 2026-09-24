/*
 * @Author: Himmeltala
 * @Date: 2026-12-01 09:52:39
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\claude\sections.js
 * @Description: 
 */

// 一个工具的功能分区都挂在这里；加功能就是加一项。
import { defineAsyncComponent } from 'vue'

export const CLAUDE_SECTIONS = [
  {
    key: 'profiles',
    title: '配置档',
    icon: 'mdi-file-cog-outline',
    component: defineAsyncComponent(() => import('./widgets/ClaudeProfiles.vue')),
  },
  {
    key: 'memory',
    title: '指令',
    icon: 'mdi-note-text-outline',
    component: defineAsyncComponent(() => import('../shared/widgets/InstructionsEditor.vue')),
    props: { endpoint: '/claude/memory', rootName: 'Claude Code' },
  },
  {
    key: 'sessions',
    title: '会话',
    icon: 'mdi-forum-outline',
    component: defineAsyncComponent(() => import('./widgets/ClaudeSessions.vue')),
  },
  {
    key: 'memories',
    title: '记忆',
    icon: 'mdi-brain',
    component: defineAsyncComponent(() => import('./widgets/ClaudeMemories.vue')),
  },
]
