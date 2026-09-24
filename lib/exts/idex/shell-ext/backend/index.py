# @Author: Himmeltala
# @Date: 2026-12-05 02:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 02:00:00
# @FilePath: \lib\exts\idex\shell-ext\backend\index.py
# @Description: Shell 语言服务器的后端定义。


SERVERS = {
    'shell': {
        'title': 'Shell',
        'language': 'shellscript',
        'command': ('bash-language-server', 'start'),
        'hint': 'npm i -g bash-language-server',
        'suffixes': ('.sh', '.bash', '.zsh'),
        'capabilities': {'completion': True, 'formatting': False}
    },
}


def activate(context):
    context["log"]("shell 语言服务器已注册")


extension = {
    "id": "shell",
    "apiVersion": 3,
    "contributes": {"lsp.servers": SERVERS},
    "activate": activate,
}
