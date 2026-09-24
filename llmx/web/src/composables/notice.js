/*
 * @Author: Himmeltala
 * @Date: 2026-11-17 00:08:35
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\composables\notice.js
 * @Description: 
 */

// 全局提示条：页面与弹窗共用一条 v-snackbar，反馈不再用占位的 v-alert。
import { useToast } from '@toolx/web-shared/feedbacks'

export const { snack, toast, close } = useToast()
