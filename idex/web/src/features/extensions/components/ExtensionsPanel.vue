<!--
 * @Author: Himmeltala
 * @Date: 2026-12-04 16:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 16:30:00
 * @FilePath: \idex\web\src\features\extensions\components\ExtensionsPanel.vue
 * @Description: 插件面板：列出随构建打进来的插件，按本机安装状态启用或停用。
-->
<template>
  <div class="ext-panel">
    <div v-if="state.errors.length" class="ext-errors">
      <p class="ext-errors-title">有插件没能加载</p>
      <p v-for="(error, index) in state.errors" :key="index" class="ext-error mono">
        {{ error.file.split('/').slice(-3).join('/') }}：{{ error.message }}
      </p>
    </div>
    <LoadingState v-if="!state.loaded" hint="正在加载插件…" />
    <EmptyState
      v-else-if="!extensions.catalog.length"
      icon="mdi-puzzle-outline"
      :icon-size="32"
      hint="还没有可用的插件。"
    />
    <template v-else>
      <v-text-field
        v-model="filter"
        density="compact"
        variant="outlined"
        hide-details
        clearable
        placeholder="搜索插件（名称、id 或说明）"
        prepend-inner-icon="mdi-magnify"
      />
      <EmptyState
        v-if="!visible.length"
        icon="mdi-magnify"
        :icon-size="28"
        hint="没有匹配的插件。"
      />
    </template>
    <div class="ext-grid">
      <div v-for="item in visible" :key="item.id" class="ext-row">
      <v-icon size="22" color="primary">mdi-puzzle-outline</v-icon>
      <div class="ext-main">
        <div class="ext-title">
          <span class="ext-name">{{ item.name }}</span>
          <v-chip v-if="extensions.isInstalled(item.id)" size="x-small" variant="flat" color="primary">
            已安装
          </v-chip>
          <v-chip
            v-if="extensions.updated.includes(item.id)"
            size="x-small"
            variant="flat"
            color="info"
            title="插件代码已更新"
          >
            已更新
          </v-chip>
          <span v-if="item.version" class="ext-version mono">v{{ item.version }}</span>
        </div>
        <p class="ext-desc">{{ item.description || '未填写说明。' }}</p>
        <p v-if="item.permissions && item.permissions.length" class="ext-perms">
          <span v-for="perm in item.permissions" :key="perm" class="ext-perm">
            {{ permissionText(perm) }}
          </span>
        </p>
        <p class="ext-id mono">{{ item.id }}</p>
      </div>
      <v-btn
        size="small"
        variant="text"
        color="primary"
        prepend-icon="mdi-book-open-outline"
        @click="openDocs(item)"
      >
        文档
      </v-btn>
      <v-btn
        v-if="extensions.isInstalled(item.id)"
        size="small"
        variant="text"
        color="error"
        @click="extensions.uninstall(item.id)"
      >
        卸载
      </v-btn>
      <v-btn
        v-else
        size="small"
        variant="flat"
        color="primary"
        @click="askInstall(item)"
      >
        安装
      </v-btn>
      </div>
    </div>

    <!-- 安装前把插件声明的权限摊开，确认了才启用。 -->
    <FloatingDialog
      v-model="installAsk.on"
      :initial-width="460"
      :initial-height="420"
      :min-width="380"
      :min-height="300"
      :z-index="3300"
    >
      <template #title>安装「{{ installAsk.name }}」</template>
      <p class="ext-dialog-text">插件代码随 idex 构建提供，安装只是在本机启用它。</p>
      <template v-if="installAsk.permissions.length">
        <p class="ext-dialog-text">它会申请：</p>
        <ul class="ext-dialog-perms">
          <li v-for="perm in installAsk.permissions" :key="perm">{{ permissionText(perm) }}</li>
        </ul>
      </template>
      <p v-else class="ext-dialog-text">没有额外权限声明。</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="installAsk.on = false">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="confirmInstall">安装</v-btn>
      </template>
    </FloatingDialog>

    <!-- 插件自带 README.md，这里直接渲染。 -->
    <FloatingDialog
      v-model="docsAsk.on"
      :initial-width="680"
      :initial-height="560"
      :min-width="420"
      :min-height="320"
      :z-index="3300"
    >
      <template #title>{{ docsAsk.name }}</template>
      <div class="ext-doc" v-html="docsAsk.html" />
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="docsAsk.on = false">关闭</v-btn>
      </template>
    </FloatingDialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { renderMarkdown } from '@toolx/web-shared/markdown'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'
import { useExtensionsStore } from '../../../stores/extensions'
import { extensionState } from '../index.js'

const extensions = useExtensionsStore()
// 加载进度与坏插件原因直接读接入点状态。
const state = extensionState
const filter = ref('')
const installAsk = reactive({ on: false, id: '', name: '', permissions: [] })
const docsAsk = reactive({ on: false, name: '', html: '' })

// 没登记的权限原样显示。
const PERMISSION_TEXT = {
  files: '读写工作区文件',
  network: '访问网络',
  clipboard: '读写剪贴板',
  shell: '执行本机命令',
}

function permissionText(perm) {
  return PERMISSION_TEXT[perm] || perm
}

function askInstall(item) {
  Object.assign(installAsk, {
    on: true,
    id: item.id,
    name: item.name,
    permissions: item.permissions || [],
  })
}

function confirmInstall() {
  extensions.install(installAsk.id)
  installAsk.on = false
}

function openDocs(item) {
  Object.assign(docsAsk, {
    on: true,
    name: item.name,
    html: renderMarkdown(item.readme || '这个插件还没有写 README.md。'),
  })
}

// 清单异步到位后再对比版本。
watch(() => extensions.catalog.length, () => extensions.syncVersions(), { immediate: true })

const visible = computed(() => {
  const query = filter.value.trim().toLowerCase()
  if (!query) return extensions.catalog
  return extensions.catalog.filter((item) =>
    [item.name, item.id, item.description].join(' ').toLowerCase().includes(query),
  )
})
</script>

<style scoped>
.ext-panel {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  overflow: auto;
  padding: 8px 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ext-panel :deep(.v-input) {
  flex: 0 0 auto;
}
.ext-errors {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 8px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-theme-warning), 0.4);
  background: rgba(var(--v-theme-warning), 0.08);
}
.ext-errors-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: rgb(var(--v-theme-warning));
}
.ext-error {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  opacity: 0.8;
  word-break: break-all;
}
.ext-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 100%;
  gap: 8px;
}
@media (max-width: 860px) {
  .ext-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.ext-row {
  height: 100%;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-surface), 0.6);
}
.ext-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ext-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.ext-name {
  font-size: 13px;
  font-weight: 600;
}
.ext-version {
  font-size: 11px;
  opacity: 0.55;
}
.ext-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0.8;
}
.ext-id {
  font-size: 11px;
  opacity: 0.45;
}
.ext-perms {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 2px 0 0;
}
.ext-perm {
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-size: 11px;
  opacity: 0.75;
}
.ext-doc {
  font-size: 13px;
  line-height: 1.7;
}
.ext-doc :deep(h1) {
  margin: 0 0 8px;
  font-size: 18px;
}
.ext-doc :deep(h2) {
  margin: 16px 0 8px;
  font-size: 15px;
}
.ext-doc :deep(h3) {
  margin: 12px 0 4px;
  font-size: 14px;
}
.ext-doc :deep(p),
.ext-doc :deep(ul),
.ext-doc :deep(ol) {
  margin: 0 0 8px;
}
.ext-doc :deep(ul),
.ext-doc :deep(ol) {
  padding-left: 20px;
}
.ext-doc :deep(pre) {
  margin: 0 0 8px;
  padding: 8px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  overflow: auto;
}
.ext-doc :deep(code) {
  font-family: var(--toolx-font-mono);
  font-size: 12px;
}
.ext-doc :deep(table) {
  border-collapse: collapse;
  margin: 0 0 8px;
}
.ext-doc :deep(th),
.ext-doc :deep(td) {
  padding: 4px 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.15);
  text-align: left;
}
.ext-dialog-text {
  margin: 0 0 4px;
  font-size: 13px;
}
.ext-dialog-perms {
  margin: 0 0 4px;
  padding-left: 20px;
  font-size: 13px;
}
</style>
