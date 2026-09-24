# @Author: Himmeltala
# @Date: 2026-11-26 09:29:54
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-26 09:29:54
# @FilePath: \idex\tests\test_node_engine.py
# @Description: Node 引擎状态解析与版本发现的回归测试。

import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "idex"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "lib" / "py-shared" / "services"))
from engines.node import engine, runs, runtime, state

class NodeEngineTest(unittest.TestCase):
    def test_modules_own_their_symbols(self):
        for name in ("State", "NodeStore", "CustomStore", "state_payload", "build_artifact"):
            self.assertTrue(hasattr(state, name), name)
        self.assertTrue(hasattr(runs, "Engine"))
        self.assertTrue(hasattr(runtime, "discover_nodes"))
        self.assertTrue(hasattr(engine, "NodeService"))


if __name__ == "__main__":
    unittest.main()
