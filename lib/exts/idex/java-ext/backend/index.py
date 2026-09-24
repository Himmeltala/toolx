# @Author: Himmeltala
# @Date: 2026-12-05 02:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-05 02:00:00
# @FilePath: \lib\exts\idex\java-ext\backend\index.py
# @Description: Java 语言服务器的后端定义。


SERVERS = {
    'java': {
        'title': 'Java',
        'language': 'java',
        'timeout': 60.0,
        'init_timeout': 90.0,
        'command': ('jdtls',),
        'hint': '装 Eclipse JDT LS，把 jdtls 放进 PATH',
        'suffixes': ('.java',),
        'capabilities': {'completion': True, 'formatting': True}
    },
}


def activate(context):
    context["log"]("java 语言服务器已注册")


extension = {
    "id": "java",
    "apiVersion": 3,
    "contributes": {"lsp.servers": SERVERS},
    "activate": activate,
}
