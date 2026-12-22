/*
 * @Author: Himmeltala
 * @Date: 2026-12-04 22:07:32
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:17:44
 * @FilePath: \lib\exts\idex\extension-api.d.ts
 * @Description: idex 插件接口类型：贡献点、上下文与宿主契约。
 */

// idex 插件接口（第 3 版）。插件默认导出一个 Extension 对象。

export interface ExtensionThemeState {
  dark: boolean
  name: string
  colors: Record<string, string>
}

export interface ExtensionUi {
  // 弹层层级：Dock 面板、右键菜单、浮层对话框。
  zIndex: { dock: number; menu: number; dialog: number }
  theme: {
    // 当前主题快照：深浅色、主题名与调色板。
    current: () => ExtensionThemeState
    // 换主题或深浅色时回调；返回退订函数。
    onChange: (callback: (state: ExtensionThemeState) => void) => () => void
    // 切换深浅色，与顶栏开关共用记忆。
    toggle: () => void
    // 指定深浅色：'light' 或 'dark'。
    set: (mode: 'light' | 'dark') => void
  }
  // 往页面注入全局样式，供第三方组件库覆盖与主题桥接；返回清理函数。
  injectStyle: (css: string) => () => void
}

export interface EditorPosition {
  // 行号从 1 起。
  line: number
  // 列从 0 起。
  character: number
}

export interface EditorRange {
  from: EditorPosition
  // 省略时是插入点。
  to?: EditorPosition
}

export interface EditorSelection {
  path: string
  from: EditorPosition
  to: EditorPosition
  text: string
}

export interface WorkspaceInfo {
  id: string
  root: string
  alias: string
  vcs: string
}

export interface ExtensionCommandInfo {
  id: string
  label: string
  description?: string
}

export interface ExtensionEventApi {
  on(name: string, callback: (payload: unknown) => void): () => void
  once(name: string, callback: (payload: unknown) => void): () => void
  // 只给插件用：只能发 ext.<插件 id>.* 命名空间的事件。
  emit?(name: string, payload?: unknown): number
}

export type NotificationLevel = 'info' | 'success' | 'warning' | 'error'

export interface NotificationAction {
  id?: string
  label: string
  icon?: string
  kind?: 'default' | 'danger'
  keepOpen?: boolean
  run: (ctx: { id: string; close: () => void; notification: NotificationOptions }) => unknown
}

export interface NotificationOptions {
  id?: string
  level?: NotificationLevel
  title?: string
  message?: string
  detail?: string
  timeout?: number
  source?: { kind?: string; id?: string } | string
  actions?: NotificationAction[]
}

export interface ProgressPatch {
  message?: string
  detail?: string
  percent?: number
  loaded?: number
  total?: number
  indeterminate?: boolean
}

export interface ProgressOptions {
  id?: string
  title?: string
  message?: string
  detail?: string
  percent?: number
  loaded?: number
  total?: number
  indeterminate?: boolean
  cancellable?: boolean
  source?: { kind?: string; id?: string } | string
}

export interface ProgressDoneOptions {
  level?: NotificationLevel
  title?: string
  message?: string
  detail?: string
  percent?: number
  timeout?: number
  actions?: NotificationAction[]
}

export interface ProgressSnapshot {
  id: string
  kind: 'progress'
  state: 'running' | 'cancelling' | 'done' | 'failed' | 'cancelled'
  level: NotificationLevel
  title: string
  message: string
  detail: string
  percent: number
  indeterminate: boolean
  cancellable: boolean
  actions: NotificationAction[]
  timeout: number
}

export interface ProgressHandle {
  id: string
  readonly signal: AbortSignal
  readonly state: string
  readonly snapshot: ProgressSnapshot | null
  update(patch: number | ProgressPatch): ProgressHandle
  report(patch: number | ProgressPatch): ProgressHandle
  cancel(reason?: string): boolean
  onCancel(listener: (reason?: string) => void): () => void
  onChange(listener: (snapshot: ProgressSnapshot | null) => void): () => void
  done(options?: string | ProgressDoneOptions): void
  fail(error: unknown, options?: ProgressDoneOptions): void
  cancelled(options?: string | ProgressDoneOptions): void
  close(): void
}

export interface ProgressService {
  start(options?: string | ProgressOptions): ProgressHandle
}

export interface ExtensionServices {
  // 发一条全局通知；传字符串时第二项是级别或颜色，传对象时可带动作按钮。
  notify?: (input: string | NotificationOptions, color?: string) => string
  // 运行带进度通知的任务；可监听取消信号，取消按钮在右下角通知里。
  progress?: ProgressService
  // 在资源管理器里按行打开文件。
  openFile?: (path: string, line?: number) => void
  // 工作区快照、切换与登记操作；布局插件自己画侧栏时用。
  workspace?: {
    current: () => WorkspaceInfo | null
    list: () => WorkspaceInfo[]
    // 切到登记过的工作区并激活版本管理页；id 不存在时返回 false。
    select: (id: string) => boolean
    refresh: () => Promise<void>
    add: (root: string) => Promise<void>
    scan: (root: string) => Promise<void>
    remove: (id: string) => Promise<void>
    removeMany: (ids: string[]) => Promise<void>
    groups: () => unknown[]
    setGroups: (nodes: unknown[]) => Promise<void>
  }
  // 编辑器入口：当前活动文件、打开文件、选区与文本替换。
  editor?: {
    active: () => string
    open: (path: string, line?: number) => void
    // 当前编辑器选区；没开编辑器或当前视图不支持时为 null。
    selection: () => EditorSelection | null
    // 替换区间文本；返回是否应用。行号 1 起、列 0 起。
    applyEdit: (range: EditorRange, text: string) => boolean
  }
  // 命令互调：id 与命令面板里看到的一致。
  commands?: {
    list: () => ExtensionCommandInfo[]
    execute: (id: string, args?: Record<string, unknown>) => unknown
  }
  // 终端入口：按工作区与目录新开一个终端并展开 Dock。
  terminal?: { open: (options: { wsId?: string; dir?: string }) => void }
  // 宿主设置只读入口；插件自己的设置在 context.settings。
  settings?: { host: { get: (key: string) => unknown } }
  // 事件总线：宿主事件与 ext.<id>.* 自定义事件。
  events?: ExtensionEventApi
  // 后端插件主动推来的事件，键是「<插件 id>:<事件名>」。
  backend?: { on: (key: string, callback: (payload: unknown) => void) => () => void }
  // 插件界面桥接；组件里用 settings、services 两个 prop 拿同一份。
  ui?: ExtensionUi
  // 布局外壳控制：布局插件替换积木或自己画外壳时用。
  layout?: {
    sidebar: {
      isOpen: () => boolean
      open: () => void
      close: () => void
      toggle: () => void
      onChange: (callback: (open: boolean) => void) => () => void
    }
    settings: { open: () => void; close: () => void }
    commandPalette: { open: () => void; close: () => void }
    quickOpen: { open: () => void; close: () => void }
    workspaceSwitcher: { open: () => void; close: () => void }
    dock: {
      isOpen: () => boolean
      current: () => string
      show: (id?: string) => void
      toggle: (id?: string) => void
      close: () => void
      onChange: (callback: (open: boolean, view: string) => void) => () => void
    }
  }
  [key: string]: unknown
}

export interface ExtensionContext {
  wsId?: string
  path?: string
  // 部分宿主按需取值，只有实际读到 ctx.text 时才拼整份文本。
  text?: string
  // 当前文档长度；装饰提供者据此判断大小上限时不用读 ctx.text。
  textLength?: number
  // 行号从 1 起；装饰提供者拿到的是光标所在行。
  line?: number
  character?: number
  trigger?: string
  // 工作区符号查询词。
  query?: string
  // 磁盘上的换行风格（`LF` / `CRLF`）；只有状态栏条目拿得到。
  newline?: string
  settings: { get(key: string): unknown }
  services: ExtensionServices
}

/**
 * 资源管理器右键菜单拿到的上下文。
 */
export interface ExplorerContext extends ExtensionContext {
  // 右键节点的文件名。
  name: string
  isDir: boolean
  // 当前多选的相对路径。
  selected: string[]
}

export interface SettingRow {
  key: string
  label?: string
  description?: string
  type: 'bool' | 'int' | 'float' | 'string' | 'enum' | 'dir_list'
  default: unknown
  choices?: { title: string; value: string }[]
  minimum?: number
  maximum?: number
  // 'workspace' 时每个工作区各存一份。
  scope?: 'workspace'
  // 'textarea' 用多行输入；'cron' 用周期构建控件，值为 5 段 Cron 表达式。
  renderer?: 'textarea' | 'cron'
}

export interface MenuItem {
  id: string
  label: string
  icon?: string
  // 右侧提示文字，例如快捷键。
  hint?: string
  // 同一插件内的排序，小的在前。
  order?: number
  when?: (ctx: ExtensionContext) => boolean
  disabled?: boolean | ((ctx: ExtensionContext) => boolean)
  run: (ctx: ExtensionContext) => void
  // 子菜单。
  children?: MenuItem[]
}

export interface Formatter {
  id: string
  extensions?: string[]
  test?: (path: string) => boolean
  format: (ctx: ExtensionContext) => string | null | Promise<string | null>
}

export interface DockView {
  id: string
  title: string
  icon?: string
  placement?: 'bottom' | 'top' | 'left' | 'right'
  available?: (ws: unknown) => boolean
  // 组件拿 wsId、services（notify、progress、openFile 等）与 settings（本插件的设置入口）。
  load: () => Promise<unknown>
}

export interface LanguageHandler {
  id: string
  title?: string
  extensions: string[]
  server?: string | null
  label?: (path: string) => string
  cmLanguage?: (path: string) => string
  // 返回 CodeMirror 语言插件；给了就不再走 cmLanguage 的内置映射。
  grammar?: (path: string) => unknown
  formatOptions?: (path: string) => { tabSize?: number; insertSpaces?: boolean }
}

export interface AppThemeEditor {
  // 返回 CodeMirror 扩展数组（主题、语法高亮等）；省略变体的 editor 时编辑器跟随界面色变量。
  build: () => unknown[]
  // 代码地图复用的 HighlightStyle；省略时用默认高亮。
  highlight?: unknown
}

export interface AppThemeVariant {
  // 覆盖 Vuetify 语义色与 idex 业务色；键名见文档，值写 CSS 颜色。
  colors?: Record<string, string>
  // 覆盖 Vuetify 主题变量，例如 high-emphasis-opacity。
  variables?: Record<string, string | number>
  // 任意自定义 CSS 变量，写到 document.documentElement.style。
  vars?: Record<string, string>
  // 该模式下注入的任意全局 CSS；可用 :root[data-idex-theme][data-idex-scheme] 限定作用域。
  css?: string
  // 该模式的编辑器配色与语法高亮，由主题插件直接提供。
  editor?: AppThemeEditor
}

export interface AppTheme {
  id: string
  title: string
  light: AppThemeVariant
  dark: AppThemeVariant
}


/**
 * 布局插件组件拿到的积木表，每项都是宿主提供的独立组件，直接渲染即可：
 * 整体积木：header 顶栏、sidebar 工作副本侧栏、content 正文、dock 浮动 Dock、dockPanel 流内 Dock、overlays 全局浮层。
 * 顶栏零件：headerNav 侧栏开关、headerBrand 品牌、headerPlugins 插件项、
 * headerServices 运行服务、headerMetrics 性能指标、headerTheme 深浅色开关。
 * 浮层零件：toast 提示条、settingsDialog 设置弹窗、commandPalette 命令面板、quickOpen 快速打开、workspaceSwitcher 工作副本切换。
 * sidebar 可选 prop：handleSide（'left' | 'right'）、initialWidth、minWidth、rightMin、storageKey、
 * areaSelector（默认量最近的 [data-idex-layout-area] 容器，找不到用父元素）。
 * dock 与 dockPanel 可选 prop：viewIds（只列出这些视图 id 并按此顺序排；不传用全部可用视图）。
 * dockPanel 另有 barPosition（'top' | 'bottom' | 'left' | 'right'）、autoOpen 与 panelSize（展开时沿主轴占用的 CSS 尺寸）。
 * content 可选 prop：emptyIcon、emptyTitle、emptyHint，自定义没有工作副本时的空状态。
 */
export interface LayoutContribution {
  id: string
  title: string
  // 组件接收 blocks、services 与 settings 三个 prop；一个布局插件只贡献一项。
  load: () => Promise<{ default: unknown }>
}

export interface ViewerView {
  id: string
  // 预览时切回源码的按钮文字。
  label?: string
  // raw 取原文件地址，preview 取后端转换后的预览地址。
  source?: 'raw' | 'preview'
  extensions?: string[]
  test?: (path: string) => boolean
  // 组件拿 url、name、path、size、settings（本插件的设置入口）与 services 几个 prop。
  load: () => Promise<unknown>
  // 文件页签右键菜单里的文档级动作，比如导出；和 FileHandler.actions 同一份形状。
  actions?: FileHandlerAction[]
}

export interface FilePosition {
  line: number
  character: number
}

// 视图位置状态：可 JSON 序列化的普通对象，形状由插件自定，宿主不解释内容。
// 宿主按工作区和文件路径随浏览会话保存，切走工作区或刷新后重新打开时原样传回。
export type FileViewState = Record<string, unknown>

export interface FileHandlerViewApi {
  locate?: (line: number, column?: number) => void
  resetScroll?: () => void
  getViewState?: () => FileViewState | null
  restoreViewState?: (state: FileViewState) => void
  selection?: () => {
    path: string
    from: FilePosition
    to: FilePosition
    text: string
  } | null
  applyEdit?: (range: { from: FilePosition; to?: FilePosition }, text: string) => boolean
}

// 交给插件视图的只读上下文；要写回文本走 modelValue/update:modelValue。
export interface FileHandlerEditorContext {
  settings: Record<string, unknown>
  viewProps: Record<string, unknown>
  // 行号（从 1 起）-> error / warning / info，语言服务与插件诊断的结果。
  markers: Record<number, string>
  canDefine: ((ctx: unknown) => unknown) | null
}

export interface FileHandlerActionContext {
  // 当前草稿，包含未保存的修改；动作声明 needsText: false 时不读，这里是 undefined。
  text: string | undefined
  path: string
  // 文件所在工作区；要后端按路径读文件的动作靠它定位。
  wsId: string
  editor: FileHandlerEditorContext
}

export interface FileHandlerAction {
  id: string
  title: string
  icon?: string
  // 默认 true；处理二进制文件时关掉，免得宿主先把整份文件当文本读一遍。
  needsText?: boolean
  // 文件页签右键菜单里的平铺动作；抛出的错误由宿主统一提示。
  run: (ctx: FileHandlerActionContext) => void | Promise<void>
}

export interface FileHandlerMode {
  id: string
  title: string
  icon?: string
  // 组件 prop：modelValue、path、markers、editor（FileHandlerEditorContext）、
  // register（收 locate/resetScroll/getViewState/restoreViewState/selection/applyEdit）。
  // 事件：update:modelValue 回写；edit、caret、symbol、menu、rename、hover、
  // hover-end、diffhunk 与代码编辑器同名同载荷，宿主统一补 path 后转给插件与语言服务。
  load: () => Promise<unknown>
}

// 可编辑文件类型：核心只负责文件头、草稿、保存与视图切换，怎么显示由这里给。
export interface FileHandler {
  id: string
  title?: string
  // extensions 与 test 至少写一个。
  extensions?: string[]
  test?: (path: string) => boolean
  // 必须是 modes 里的 id；不写就用第一项。
  defaultMode?: string
  // 必须包含 source 模式；其它视图由插件自由增加。
  modes: FileHandlerMode[]
  // 文件页签右键菜单里的文档级动作，比如导出；按声明顺序排列。
  actions?: FileHandlerAction[]
}

export interface IconRule {
  icon: string
  color?: string
}

export interface IconResolveState {
  dir: boolean
  open: boolean
}

export interface IconSet {
  names?: Record<string, IconRule>
  extensions?: Record<string, IconRule>
  // 目录图标：open / closed 是通用样子；names 按目录名特判，命中优先，可以是固定图标，
  // 也可以分 open / closed。都不写就回落内置文件夹图标。
  folders?: {
    open?: IconRule
    closed?: IconRule
    names?: Record<string, IconRule | { open?: IconRule; closed?: IconRule }>
  }
  default?: IconRule
  // 自定义解析；目录与展开状态在 state 里。返空时回落上面几张表与共享库。
  resolve?: (name: string, state: IconResolveState) => IconRule | null | undefined
}

export interface HeaderItem {
  id: string
  // 数值小的排前面，缺省 0。
  order?: number
  // 组件拿 services（插件能力）与 settings（本插件设置入口）两个 prop。
  load: () => Promise<unknown>
}

export interface StatusbarItem {
  id: string
  // 文案；给函数时按当前文件上下文实时取值，返回空串就不显示。
  text?: string | ((ctx: ExtensionContext) => string)
  // 悬停提示；同样可以给函数。
  title?: string | ((ctx: ExtensionContext) => string)
  icon?: string
  // 要自己画整块界面时给组件插槽；给了就不用 text / icon。
  component?: ComponentSlot
  run: (ctx: ExtensionContext) => void
}

export interface Command {
  id: string
  label: string
  description?: string
  icon?: string
  run: (ctx: ExtensionContext) => void
}

export interface Keybinding {
  // 插件内部的命令 id。
  command: string
  // 形如 'Ctrl+Alt+K'。
  key: string
}

/**
 * 保存前改写文本；返回空表示这次不接。
 */
export interface SaveHook {
  id: string
  // 按文件后缀认领；不写就接所有文件。
  extensions?: string[]
  test?: (path: string) => boolean
  // 返回新文本即改写，返回空表示不动。
  beforeSave?: (ctx: ExtensionContext) => string | null | Promise<string | null>
  afterSave?: (ctx: ExtensionContext) => void | Promise<void>
}

/**
 * 资源管理器右键菜单项：跑的时候拿当前节点与多选。
 */
export interface ExplorerMenuItem {
  id: string
  label: string
  icon?: string
  hint?: string
  extensions?: string[]
  test?: (path: string) => boolean
  when?: (ctx: ExplorerContext) => boolean
  disabled?: boolean | ((ctx: ExtensionContext) => boolean)
  run: (ctx: ExplorerContext) => void | Promise<void>
}

/**
 * 插件 UI 插槽：宿主只给定位、层级、挂载点与主题变量，界面由插件组件自己画。
 * 组件拿 `props`；加载器相同就复用同一个异步组件。
 */
export interface ComponentSlot {
  load: () => Promise<{ default: unknown }>
  props?: Record<string, unknown>
}

/**
 * 悬停卡片就是组件插槽。
 */
export type DecorationHover = ComponentSlot

export interface DecorationLine {
  // 行号从 1 起。
  line: number
  class?: string
  style?: string
  title?: string
  // 行尾追加的一段文字，像 blame 那样。
  text?: string
  // 结构化悬停卡片；给了就不再用 title。
  hover?: DecorationHover
}

export interface DecorationMark {
  // 行号从 1 起，列从 0 起；to 缺省到行尾。
  line: number
  from?: number
  to?: number
  class?: string
  style?: string
  title?: string
}

export interface DecorationGutter {
  line: number
  text?: string
  class?: string
  style?: string
  title?: string
  hover?: DecorationHover
}

export interface DecorationSet {
  lines?: DecorationLine[]
  marks?: DecorationMark[]
  gutter?: DecorationGutter[]
}

export interface WorkspaceSymbol {
  name: string
  // 工作副本相对路径。
  path: string
  // 行从 0 起。
  line?: number
  character?: number
  kind?: string
  container?: string
}

export interface WorkspaceTab {
  id: string
  title: string
  icon?: string
  // 数值小的排前面，缺省 100 排在内置页签后面。
  order?: number
  // 当前工作区是否显示这个页签；不写就一直显示。
  available?: (ws: WorkspaceInfo) => boolean
  // 组件拿 ws（当前工作区）、services 与 settings 三个 prop。
  load: () => Promise<unknown>
}

export interface Extension {
  id: string
  // 必须等于当前宿主接口版本 3。
  apiVersion: number
  name?: string
  defaultEnabled?: boolean
  permissions?: ('files' | 'network' | 'clipboard' | 'shell' | string)[]
  settings?: {
    // 设置弹窗左侧「插件」下的分类路径：字符串一层，数组可嵌套任意层；缺省用插件名。
    category?: string | string[]
    icon?: string
    // 绑定语言服务器 id；分类自动带启用、命令、参数、初始化选项与环境变量五项。
    server?: string
    schema: SettingRow[]
  }
  contributes?: {
    'editor.menus'?: MenuItem[]
    'editor.formatters'?: Formatter[]
    'editor.completions'?: ((ctx: ExtensionContext) => unknown)[]
    'editor.hovers'?: ((ctx: ExtensionContext) => string | null | Promise<string | null>)[]
    'editor.diagnostics'?: ((ctx: ExtensionContext) => unknown[] | Promise<unknown[]>)[]
    'editor.decorations'?: ((ctx: ExtensionContext) => DecorationSet | null | Promise<DecorationSet | null>)[]
    'editor.saveHooks'?: SaveHook[]
    'explorer.menus'?: ExplorerMenuItem[]
    'workspace.symbols'?: ((ctx: ExtensionContext) => WorkspaceSymbol[] | Promise<WorkspaceSymbol[]>)[]
    'workspace.tabs'?: WorkspaceTab[]
    'editor.languages'?: LanguageHandler[]
    // 一个主题插件只贡献一套界面主题，数组只能放一项。
    'ui.themes'?: [AppTheme]
    // 一个布局插件只贡献一套布局，数组只能放一项。
    'ui.layouts'?: [LayoutContribution]
    'editor.viewers'?: ViewerView[]
    'editor.fileHandlers'?: FileHandler[]
    'ui.fileIcons'?: IconSet[]
    'dock.views'?: DockView[]
    'statusbar.items'?: StatusbarItem[]
    'header.items'?: HeaderItem[]
    commands?: Command[]
    keybindings?: Keybinding[]
  }
  // 可选：返回的函数在卸载或重载前调用。
  activate?: (context: {
    extension: Extension
    settings: ExtensionContext['settings']
    // 与视图组件拿到的是同一份能力，事件按插件 id 包了命名空间。
    services: ExtensionServices
    // 清理函数登记处；卸载或停用时统一执行。
    subscriptions: { add: (fn: () => void) => void }
    log: (...args: unknown[]) => void
  }) => (() => void) | void
}
