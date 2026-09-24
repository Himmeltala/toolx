# @Author: Himmeltala
# @Date: 2026-12-05 02:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 02:00:00
# @FilePath: \lib\exts\idex\vue-ext\backend\index.py
# @Description: Vue 语言服务器的后端定义。


SERVERS = {
    'vue': {
        'title': 'Vue',
        'language': 'vue',
        'command': ('vue-language-server', '--stdio'),
        'hint': 'Vue 要 Node、TypeScript 5、@vue/typescript-plugin、@vue/language-server 与 typescript-language-server',
        'uses_bridge': True,
        'suffixes': ('.vue'),
        'capabilities': {'completion': True, 'formatting': True}
    },
}


def activate(context):
    context["log"]("vue 语言服务器已注册")


extension = {
    "id": "vue",
    "apiVersion": 3,
    "contributes": {"lsp.servers": SERVERS},
    "activate": activate,
}
