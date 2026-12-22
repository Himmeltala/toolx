# @Author: Himmeltala
# @Date: 2026-11-28 09:40:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-22 21:25:36
# @FilePath: \idex\src\idex\web\settings_schema.py
# @Description: 设置登记表：每一项的键、类型、默认值、范围与界面元数据，读写与校验都由它派生。

"""加一项设置只改这里；默认值、归一化、载荷与前端控件都由登记表派生。settings.json 存扁平键值：{"version": 2, "values": {...}}。"""

# 搜索默认跳过的目录：依赖、缓存与构建产物，列出来也翻不动。
SEARCH_IGNORE_DEFAULTS = [".git", ".svn", ".hg", "node_modules", "__pycache__", "dist", "build", "target"]
DIR_LIST_MAX = 50
DIR_LIST_LEN = 80

# 资源管理器文件变动监听：轮询展开目录的快照，不占内核 watch。
# 默认跳过依赖、缓存与构建产物；版本库目录要留着，用它的元数据叫醒版本核对。
WATCH_DEFAULTS = {
    "explorer.watch.enabled": True,
    "explorer.watch.interval": 1000,
    "explorer.watch.max_interval": 5000,
    "explorer.watch.max_entries": 20000,
    "explorer.watch.max_dirs": 2000,
    "explorer.watch.ignore": ["node_modules", "__pycache__", "dist", "build", "target"],
}

# 查看限制：超过上限的文件或文本默认不直接打开，页面只给下载或截断提示。
VIEW_DEFAULTS = {
    "explorer.view.preview_max_kb": 512,
    "explorer.view.diff_max_kb": 2048,
    "explorer.view.wide_line": 2000,
}

# 快捷键：空串表示停用。
SHORTCUT_DEFAULTS = {
    "save": "Ctrl+S",
    "commit": "Ctrl+Enter",
    "browseSearch": "Ctrl+Shift+E",
    "browseContentSearch": "Ctrl+Shift+F",
    "quickOpen": "Ctrl+P",
    "workspaceSwitcher": "Ctrl+Shift+Space",
    "gotoLine": "Ctrl+G",
    "outline": "Ctrl+Shift+O",
    "problems": "Ctrl+Shift+M",
    "hover": "Ctrl+I",
    "editorFind": "Ctrl+F",
    "complete": "Ctrl+Space",
    "format": "Shift+Alt+F",
    "rename": "F2",
    "terminalToggle": "Ctrl+`",
    "terminalNew": "Ctrl+Shift+`",
    "terminalClose": "Ctrl+Alt+W",
}

# 终端外观：字体空着表示跟随代码字体，字号 0 表示跟随代码字号。
TERMINAL_DEFAULTS = {
    "font_family": (
        "'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC', "
        "'PingFang SC', 'Microsoft YaHei', sans-serif"
    ),
    "font_size": 14,
    "line_height": 1.15,
    "font_weight": "normal",
    "letter_spacing": 0,
    "cursor_style": "block",
    "cursor_blink": True,
    "scrollback": 5000,
}
# 编辑器字体：与终端分开存，改编辑器不影响终端。
EDITOR_FONT_DEFAULTS = {
    "font_family": (
        "'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC', "
        "'PingFang SC', 'Microsoft YaHei', sans-serif"
    ),
    "font_size": 14,
    "line_height": 1.6,
    "font_weight": "normal",
    "letter_spacing": 0,
}

# 全局动画方案：预设一套手感，速度再整体缩放。
ANIMATION_PRESET_LABELS = (
    ("none", "无"),
    ("quick", "快速"),
    ("standard", "标准"),
    ("spring", "弹性"),
    ("soft", "柔和"),
)

# 顶栏各块的显示开关：五个指标各自一个，运行服务、深浅色各一个。
# runs 只筛顶栏运行服务菜单里的动作类型，默认三类都显示。
HEADER_METRICS = ("cpu", "memory", "disk", "download", "upload")
HEADER_RUN_TYPES = ("start", "package", "install")

# 指标与动作类型的中文名，界面与设置页共用。
HEADER_METRIC_LABELS = {
    "cpu": "CPU",
    "memory": "内存",
    "disk": "磁盘",
    "download": "下载速度",
    "upload": "上传速度",
}
HEADER_RUN_LABELS = {"start": "启动", "package": "打包", "install": "安装"}

WEIGHT_LABELS = (("normal", "常规"), ("500", "中等"), ("bold", "加粗"))
CURSOR_LABELS = (("block", "方块"), ("bar", "竖线"), ("underline", "下划线"))


def app_theme_choices():
    """内置主题由核心提供，其余界面主题由已启用的主题插件贡献。"""
    try:
        from extension_host import EXTENSION_HOST

        extra = EXTENSION_HOST.choices_for("ui.theme")
    except Exception:
        extra = []
    return (("idex", "idex 内置"), *extra)


def icon_theme_choices() -> tuple:
    """内置图标由核心提供，其余主题由已启用的图标插件贡献。"""
    try:
        from extension_host import EXTENSION_HOST

        extra = EXTENSION_HOST.choices_for("ui.icon_theme")
    except Exception:
        extra = []
    return (("icons", "idex 内置"), *extra)


def layout_choices() -> tuple:
    """内置布局由核心提供，其余布局由已启用的布局插件贡献。"""
    try:
        from extension_host import EXTENSION_HOST

        extra = EXTENSION_HOST.choices_for("ui.layout")
    except Exception:
        extra = []
    return (("default", "idex 内置"), *extra)


class Setting:
    """一项设置：默认值与界面元数据从这里读，清洗按 type 与范围做；不用 dataclass，测试加载器按路径建模块会让它反查 sys.modules 失败。"""

    __slots__ = (
        "key", "type", "default", "label", "description", "group", "section", "order",
        "minimum", "maximum", "step", "decimals", "max_length",
        "zero_as_default", "choices", "renderer", "clean",
    )

    def __init__(
        self,
        key,
        type,
        default,
        label,
        description="",
        group="",
        section="",
        order=0,
        minimum=None,
        maximum=None,
        step=None,
        decimals=0,
        max_length=0,
        zero_as_default=False,
        choices=(),
        renderer="",
        clean=None,
    ):
        self.key = key
        self.type = type
        self.default = default
        self.label = label
        self.description = description
        self.group = group
        self.section = section
        self.order = order
        self.minimum = minimum
        self.maximum = maximum
        self.step = step
        self.decimals = decimals
        self.max_length = max_length
        self.zero_as_default = zero_as_default
        self.choices = choices
        self.renderer = renderer
        self.clean = clean

    def schema(self):
        """给前端的元数据；None 的字段不出现，省得页面判断。"""
        out = {
            "key": self.key,
            "type": self.type,
            "label": self.label,
            "description": self.description,
            "group": self.group,
            "section": self.section,
            "order": self.order,
            "default": self.default,
        }
        for name in ("minimum", "maximum", "step"):
            value = getattr(self, name)
            if value is not None:
                out[name] = value
        for name in ("decimals", "max_length"):
            value = getattr(self, name)
            if value:
                out[name] = value
        choices = self.choices() if callable(self.choices) else self.choices
        if choices:
            out["choices"] = [{"value": value, "title": title} for value, title in choices]
        if self.renderer:
            out["renderer"] = self.renderer
        return out


def _clean_dir_list(value):
    """只收目录名：去空白、去重，带路径分隔符的条目丢掉，数量与长度都设上限。"""
    names = []
    for item in value if isinstance(value, (list, tuple)) else []:
        name = str(item).strip()
        if not name or name in (".", "..") or "/" in name or "\\" in name:
            continue
        if len(name) > DIR_LIST_LEN or name in names:
            continue
        names.append(name)
        if len(names) >= DIR_LIST_MAX:
            break
    return names


def _clean_shortcuts(value):
    """快捷键按登记表收：未知项丢掉，写坏的值退回默认，空串表示停用。"""
    out = dict(SHORTCUT_DEFAULTS)
    if not isinstance(value, dict):
        return out
    for key in SHORTCUT_DEFAULTS:
        item = value.get(key)
        if not isinstance(item, str):
            continue
        text = " ".join(item.split())
        out[key] = text if len(text) <= 40 else SHORTCUT_DEFAULTS[key]
    return out


def _clean_app_theme(value):
    """界面主题 id 只收核心与插件当前登记过的，认不出回落到内置主题。"""
    if not isinstance(value, str):
        return "idex"
    text = value.strip()[:64]
    allowed = {item[0] for item in app_theme_choices()}
    return text if text in allowed else "idex"


def _clean_app_layout(value):
    """布局 id 只收核心与插件当前登记过的，认不出回落到内置布局。"""
    if not isinstance(value, str):
        return "default"
    text = value.strip()[:64]
    allowed = {item[0] for item in layout_choices()}
    return text if text in allowed else "default"


def _setting(key, type_, default, label, **kwargs):
    return Setting(key=key, type=type_, default=default, label=label, **kwargs)


SETTINGS = (
    # 界面
    _setting("ui.theme", "enum", "idex", "界面主题",
             description="整套界面主题，白昼与黑夜各用主题对应的界面、代码配色与样式；候选来自已启用的主题插件。",
             group="界面", section="外观", order=10, choices=app_theme_choices,
             clean=_clean_app_theme),
    _setting("ui.layout", "enum", "default", "界面布局",
             description="整套界面布局，决定顶栏、侧栏、正文与 Dock 如何排布；候选来自已启用的布局插件。",
             group="界面", section="外观", order=11, choices=layout_choices,
             clean=_clean_app_layout),
    _setting("ui.icon_theme", "enum", "icons", "文件图标主题",
             description="资源管理器与变更面板的图标主题；候选来自已启用的图标插件。",
             group="界面", section="外观", order=12, choices=icon_theme_choices),
    _setting("ui.animation.preset", "enum", "standard", "动画方案",
             description="面板、对话框、提示条与右键菜单都按这一套走。",
             group="界面", section="动画", order=20, choices=ANIMATION_PRESET_LABELS,
             renderer="animation-preview"),
    _setting("ui.animation.speed", "float", 1, "速度", description="0.5 慢一半，2 快一倍。",
             group="界面", section="动画", order=21, minimum=0.5, maximum=2, decimals=2, step=0.1),
    _setting("ui.log.line_style", "enum", "default", "时间线线条",
             description="提交记录里分叉处的连线画法：平滑用曲线收口，默认画直线。",
             group="界面", section="提交记录", order=30, choices=(("default", "默认"), ("smooth", "平滑"))),
    _setting("ui.log.line_curve", "int", 16, "圆润程度",
             description="平滑模式下分叉曲线占用的高度，单位像素；只在平滑时生效。",
             group="界面", section="提交记录", order=31, minimum=4, maximum=24),
    # 编辑器
    _setting("editor.font_family", "str", EDITOR_FONT_DEFAULTS["font_family"], "字体",
             description="跟 CSS 的 font-family 一样，逗号分隔字体名；只影响编辑器，不影响终端。",
             group="编辑器", section="字体", order=40, max_length=300),
    _setting("editor.font_size", "float", 14, "字号", description="像素值，任意数字。",
             group="编辑器", section="字体", order=41,
             minimum=4, maximum=48, decimals=1, zero_as_default=True),
    _setting("editor.line_height", "float", 1.6, "行高", description="倍数，例如 1.6。",
             group="编辑器", section="字体", order=42,
             minimum=1.0, maximum=3.0, decimals=2, step=0.05),
    _setting("editor.font_weight", "enum", "normal", "字重",
             group="编辑器", section="字体", order=43, choices=WEIGHT_LABELS),
    _setting("editor.letter_spacing", "float", 0, "字间距",
             description="像素，可为负数；中文与符号挤在一起时加一点。",
             group="编辑器", section="字体", order=44,
             minimum=-2, maximum=5, decimals=2, step=0.5),
    _setting("editor.minimap", "bool", False, "代码地图",
             description="在编辑器右侧显示当前文件的缩略图，点击可快速跳转。",
             group="编辑器", section="代码地图", order=50),
    _setting("editor.minimap_opacity", "int", 100, "代码地图背景透明度",
             description="百分比：0 全透明，100 为原来的不透明底色；只在开着代码地图时生效。",
             group="编辑器", section="代码地图", order=51,
             minimum=0, maximum=100),
    _setting("editor.minimap_width", "int", 72, "代码地图宽度",
             description="像素：只在开着代码地图时生效。",
             group="编辑器", section="代码地图", order=52,
             minimum=40, maximum=200),
    _setting("editor.minimap_text_opacity", "int", 100, "代码地图文字透明度",
             description="百分比：0 完全看不见文字，100 为正常着色；只在开着代码地图时生效。",
             group="编辑器", section="代码地图", order=53,
             minimum=0, maximum=100),
    _setting("editor.minimap_row", "int", 3, "代码地图行高",
             description="每行文字压成几像素；越大缩略图越长，只在开着代码地图时生效。",
             group="编辑器", section="代码地图", order=54,
             minimum=1, maximum=8),
    _setting("editor.minimap_syntax", "bool", True, "代码地图语法着色",
             description="按编辑器主题给缩略图文字上色；关掉只画单色轮廓。",
             group="编辑器", section="代码地图", order=55),
    # 终端
    _setting("terminal.font_family", "str", TERMINAL_DEFAULTS["font_family"], "字体",
             description="跟 CSS 的 font-family 一样，逗号分隔字体名；留空用应用默认等宽字体。",
             group="终端", section="字体", order=60, max_length=300),
    _setting("terminal.font_size", "float", 14, "字号", description="像素值，任意数字。",
             group="终端", section="字体", order=61,
             minimum=4, maximum=48, decimals=1, zero_as_default=True),
    _setting("terminal.line_height", "float", 1.15, "行高", description="倍数，例如 1.15。",
             group="终端", section="字体", order=62,
             minimum=0.8, maximum=2.0, decimals=2, step=0.05),
    _setting("terminal.font_weight", "enum", "normal", "字重",
             group="终端", section="字体", order=63, choices=WEIGHT_LABELS),
    _setting("terminal.letter_spacing", "float", 0, "字间距",
             description="像素，可为负数；中文与符号挤在一起时加一点。",
             group="终端", section="字体", order=64,
             minimum=-2, maximum=5, decimals=2, step=0.5),
    _setting("terminal.cursor_style", "enum", "block", "光标样式",
             group="终端", section="光标", order=70, choices=CURSOR_LABELS),
    _setting("terminal.cursor_blink", "bool", True, "光标闪烁",
             group="终端", section="光标", order=71),
    _setting("terminal.scrollback", "int", 5000, "回滚行数",
             description="终端能往回翻多少行，范围 1000–100000。",
             group="终端", section="输出", order=80, minimum=1000, maximum=100000),
    # 顶栏
    *(
        _setting(f"header.metrics.{name}", "bool", True, HEADER_METRIC_LABELS[name],
                 group="顶栏", section="指标", order=90 + index)
        for index, name in enumerate(HEADER_METRICS)
    ),
    *(
        _setting(f"header.runs.{name}", "bool", True, HEADER_RUN_LABELS[name],
                 description="只在顶栏的运行服务菜单里筛选，不影响引擎页签的表格。",
                 group="顶栏", section="服务类型", order=100 + index)
        for index, name in enumerate(HEADER_RUN_TYPES)
    ),
    _setting("header.services", "bool", True, "运行服务",
             description="顶栏的运行中服务列表，点开可启动、停止服务。",
             group="顶栏", section="入口", order=110),
    _setting("header.theme", "bool", True, "深浅色切换",
             description="顶栏右侧的明暗主题按钮。",
             group="顶栏", section="入口", order=111),
    # 资源管理器
    _setting("explorer.auto_reveal", "bool", True, "自动定位当前文件",
             description="打开或切换文件时，左侧资源管理器自动展开所在目录并滚动到当前激活的文件；关掉后只高亮，不自动定位。",
             group="资源管理器", section="导航", order=120),
    _setting("explorer.watch.enabled", "bool", WATCH_DEFAULTS["explorer.watch.enabled"], "自动监听文件变动",
             description="关闭后不再轮询比对目录，目录树只在重新进入或刷新时读取。",
             group="资源管理器", section="文件变动", order=130),
    _setting("explorer.watch.interval", "int", WATCH_DEFAULTS["explorer.watch.interval"], "监听间隔",
             description="两次目录快照比对的间隔，单位毫秒；越小越及时，也越耗 CPU。",
             group="资源管理器", section="文件变动", order=131,
             minimum=200, maximum=10000, step=100),
    _setting("explorer.watch.max_interval", "int", WATCH_DEFAULTS["explorer.watch.max_interval"], "最大退避间隔",
             description="单轮扫描较慢时按耗时拉长间隔，最多到这个值，单位毫秒；比监听间隔小时按监听间隔算。",
             group="资源管理器", section="文件变动", order=132,
             minimum=200, maximum=60000, step=100),
    _setting("explorer.watch.ignore", "dir_list", list(WATCH_DEFAULTS["explorer.watch.ignore"]), "忽略的目录",
             description="一行一个目录名，按名字匹配任意层级；这些目录不参与变动比对，目录树仍可展开查看。",
             group="资源管理器", section="文件变动", order=133, clean=_clean_dir_list),
    _setting("explorer.watch.max_entries", "int", WATCH_DEFAULTS["explorer.watch.max_entries"], "单轮扫描条目上限",
             description="一轮最多比对的子项数；超过就当作不知道具体位置，让页面整棵展开树重读一次。",
             group="资源管理器", section="文件变动", order=134,
             minimum=1000, maximum=200000, step=1000),
    _setting("explorer.watch.max_dirs", "int", WATCH_DEFAULTS["explorer.watch.max_dirs"], "最多比对目录层数",
             description="一个工作区最多登记多少层展开过的目录参与比对；最早登记的层超出后不再自动刷新。",
             group="资源管理器", section="文件变动", order=135,
             minimum=100, maximum=20000, step=100),
    _setting("explorer.search.ignore", "dir_list", list(SEARCH_IGNORE_DEFAULTS), "跳过的目录",
             description="一行一个目录名，按名字匹配任意层级；留空则不跳过。",
             group="资源管理器", section="搜索", order=140, clean=_clean_dir_list),
    _setting("explorer.view.preview_max_kb", "int", VIEW_DEFAULTS["explorer.view.preview_max_kb"], "预览文件大小上限",
             description="超过这个大小的文件不打开预览，内容搜索与代码索引也跳过，单位 KB。",
             group="资源管理器", section="查看限制", order=150,
             minimum=1, maximum=1024 * 1024, step=16),
    _setting("explorer.view.diff_max_kb", "int", VIEW_DEFAULTS["explorer.view.diff_max_kb"], "差异文本上限",
             description="差异与原始版本超过这个长度只显示前面部分，单位 KB。",
             group="资源管理器", section="查看限制", order=151,
             minimum=1, maximum=1024 * 1024, step=64),
    _setting("explorer.view.wide_line", "int", VIEW_DEFAULTS["explorer.view.wide_line"], "差异单行长度上限",
             description="单行超过这个字符数的文件默认不加载差异，点“加载差异”仍可查看。",
             group="资源管理器", section="查看限制", order=152,
             minimum=1, maximum=1024 * 1024, step=100),
    # 快捷键：整组一个控件，保存时整份校验。
    _setting("shortcuts", "json", dict(SHORTCUT_DEFAULTS), "快捷键",
             description="点一下再按新组合；Esc 取消，Backspace 清除。",
             group="快捷键", order=160, renderer="shortcuts", clean=_clean_shortcuts),
)
SETTINGS_BY_KEY = {item.key: item for item in SETTINGS}

LEGACY_KEYS = {
    "search.ignore": "explorer.search.ignore",
    "watch.enabled": "explorer.watch.enabled",
    "watch.interval": "explorer.watch.interval",
    "watch.max_interval": "explorer.watch.max_interval",
    "watch.ignore": "explorer.watch.ignore",
    "watch.max_entries": "explorer.watch.max_entries",
    "watch.max_dirs": "explorer.watch.max_dirs",
    "view.preview_max_kb": "explorer.view.preview_max_kb",
    "view.diff_max_kb": "explorer.view.diff_max_kb",
    "view.wide_line": "explorer.view.wide_line",
    "animation.preset": "ui.animation.preset",
    "animation.speed": "ui.animation.speed",
    "log.line_style": "ui.log.line_style",
    "log.line_curve": "ui.log.line_curve",
}


def migrate_stored(stored):
    """旧键搬到新键；新键已经存在时以新键为准，旧键不再保留。"""
    if not isinstance(stored, dict):
        return {}
    out = {}
    for key, value in stored.items():
        mapped = LEGACY_KEYS.get(key)
        if mapped:
            if mapped not in stored and mapped not in out:
                out[mapped] = value
            continue
        out[key] = value
    return out


def _copy(value):
    if isinstance(value, dict):
        return {key: _copy(item) for key, item in value.items()}
    if isinstance(value, list):
        return list(value)
    return value


def _stored(document):
    """从 settings.json 取 values 表；写坏的结构一律当空，全部回默认。"""
    values = document.get("values") if isinstance(document, dict) else None
    return values if isinstance(values, dict) else {}


def _clean_number(setting, value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return setting.default
    number = float(value)
    if setting.zero_as_default and number <= 0:
        number = float(setting.default)
    if setting.minimum is not None:
        number = max(setting.minimum, number)
    if setting.maximum is not None:
        number = min(setting.maximum, number)
    if setting.type == "int":
        return int(round(number))
    return round(number, setting.decimals)


def clean_value(setting, value):
    """按登记表归一化一个值；写坏的类型一律退回默认，业务口径不变。"""
    if setting.clean is not None:
        return setting.clean(value)
    if setting.type == "bool":
        return bool(value)
    if setting.type in ("int", "float"):
        return _clean_number(setting, value)
    if setting.type == "enum":
        choices = setting.choices() if callable(setting.choices) else setting.choices
        allowed = [choice[0] for choice in choices]
        return value if value in allowed else setting.default
    if setting.type == "str":
        if not isinstance(value, str):
            return setting.default
        text = " ".join(value.split())
        if setting.max_length:
            text = text[: setting.max_length]
        return text or setting.default
    if setting.type == "dir_list":
        return _clean_dir_list(value)
    return setting.default


EXTENSION_PREFIX = "extension."


def is_extension_key(key):
    return isinstance(key, str) and key.startswith(EXTENSION_PREFIX) and len(key) > len(EXTENSION_PREFIX)


def clean_extension_value(value):
    """插件设置的类型由插件前端声明，服务端只收能原样存盘的标量或字符串列表。"""
    if isinstance(value, bool) or isinstance(value, (int, float)):
        return True, value
    if isinstance(value, str):
        return (True, value) if len(value) <= 20000 else (False, None)
    if isinstance(value, list) and len(value) <= 200:
        if all(isinstance(item, str) and len(item) <= 1000 for item in value):
            return True, list(value)
    return False, None


def values_flat(document):
    """从存储取出扁平值：登记过的键一个不少，缺的与写坏的都按默认；插件键原样带回。"""
    stored = migrate_stored(_stored(document))
    out = {}
    for setting in SETTINGS:
        raw = stored.get(setting.key)
        out[setting.key] = _copy(setting.default) if raw is None else clean_value(setting, raw)
    for key, raw in stored.items():
        if not is_extension_key(key):
            continue
        ok, value = clean_extension_value(raw)
        if ok:
            out[key] = value
    return out


def defaults_flat():
    return {setting.key: _copy(setting.default) for setting in SETTINGS}


def schema_payload():
    return [setting.schema() for setting in SETTINGS]
