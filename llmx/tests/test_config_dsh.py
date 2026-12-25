# @Author: Himmeltala
# @Date: 2026-12-03 14:20:50
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \llmx\tests\test_config_dsh.py
# @Description: 

"""DeepSeek Harness 的路径配置。
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "commons"))
sys.path.insert(0, str(REPO / "lib" / "py-shared" / "services"))
sys.path.insert(0, str(REPO / "llmx" / "src"))

from llmx import config as llmx_config


class DshConfigTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.home = Path(self._tmp.name)
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("LLMX_")}
        self.env.update({"HOME": str(self.home), "XDG_CACHE_HOME": str(self.home / "cache")})
        self.env.pop("DSH_HOME", None)
        patcher = mock.patch.dict(os.environ, self.env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_defaults_to_home_dot_dsh(self):
        config = llmx_config.load()
        self.assertEqual(config.paths.dsh_home, self.home / ".dsh")
        self.assertEqual(config.paths.dsh_agents, self.home / ".dsh" / "AGENTS.md")
        self.assertEqual(config.paths.dsh_sessions, self.home / ".dsh" / "sessions")
        self.assertEqual(config.paths.dsh_profiles, self.home / ".dsh" / "profiles")

    def test_dsh_home_moves_all_paths(self):
        harness = self.home / "harness"
        with mock.patch.dict(os.environ, {"DSH_HOME": str(harness)}):
            config = llmx_config.load()
        self.assertEqual(config.paths.dsh_home, harness)
        self.assertEqual(config.paths.dsh_agents, harness / "AGENTS.md")
        self.assertEqual(config.paths.dsh_sessions, harness / "sessions")
        self.assertEqual(config.paths.dsh_profiles, harness / "profiles")

    def test_explicit_overrides_win(self):
        rules = self.home / "rules.md"
        logs = self.home / "logs"
        profiles = self.home / "profiles"
        with mock.patch.dict(
            os.environ,
            {
                "DSH_HOME": str(self.home / "harness"),
                "LLMX_DSH_AGENTS": str(rules),
                "LLMX_DSH_SESSIONS": str(logs),
                "LLMX_DSH_PROFILES": str(profiles),
            },
        ):
            config = llmx_config.load()
        self.assertEqual(config.paths.dsh_agents, rules)
        self.assertEqual(config.paths.dsh_sessions, logs)
        self.assertEqual(config.paths.dsh_profiles, profiles)


if __name__ == "__main__":
    unittest.main(verbosity=2)
