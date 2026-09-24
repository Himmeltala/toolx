# @Author: Himmeltala
# @Date: 2026-11-16 11:32:33
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\src\llmx\__main__.py
# @Description: 

"""支持 python3 -m llmx，供 bin/llmx 的 shell 入口调用。
"""

import sys

from .cli import main

sys.exit(main())
