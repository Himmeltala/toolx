<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:23:03
 * @FilePath: \llmx\web\src\views\settings\shared\widgets\InstructionsEditor.vue
 * @Description: 各工具全局指令文件的只读与编辑入口。
-->

<template>
  <div class="memory">
    <div class="panel">
      <div v-if="loaded && (!info.writable || !info.exists)" class="bar">
        <v-chip v-if="loaded && !info.writable" size="x-small" variant="tonal">只读</v-chip>
        <v-spacer />
        <span v-if="loaded && !info.exists" class="hint">文件还不存在，保存时新建。</span>
      </div>
      <div class="editor">
        <FileEditor
          ref="editorRef"
          :root-name="rootName"
          :loader="loadFile"
          :saver="saveFile"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { toast } from '../../../../composables/notice'
import { FileEditor } from '@toolx/web-shared/editor'
import { get, post } from '../../../../composables/useApi'

// 各工具的全局指令只是路径不同：接口前缀与编辑器左上角的名字由分区配置传入。
const props = defineProps({
  endpoint: { type: String, required: true },
  rootName: { type: String, required: true },
})

const info = ref({ path: '', exists: false, text: '', size: 0, writable: true })
const loaded = ref(false)
const error = ref('')
watch(error, (text) => text && toast(text, 'error'))
const editorRef = ref(null)

function loadFile() {
  return Promise.resolve(info.value)
}

async function saveFile(target, text) {
  const data = await post(props.endpoint, { text })
  info.value = { ...info.value, text, size: data.size, exists: true }
  return data
}

onMounted(async () => {
  try {
    info.value = await get(props.endpoint)
    await editorRef.value?.open(info.value.path)
  } catch (err) {
    error.value = err.message
  } finally {
    loaded.value = true
  }
})
</script>

<style scoped>
.memory {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
}

.editor {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}

.panel {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0.5rem;
}

.hint {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
