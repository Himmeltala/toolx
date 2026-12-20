# @Author: Himmeltala
# @Date: 2026-12-20 00:00:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-20 00:00:00
# @FilePath: \lib\exts\idex\workspace-watch-ext\backend\gitignore_rules.py
# @Description: 按 .gitignore 规则匹配路径：注释、取反、目录后缀、锚定与通配符。

import re

MAX_RULES = 1000
MAX_PATTERN = 512


def _glob_regex(pattern):
    out = []
    index = 0
    size = len(pattern)
    while index < size:
        char = pattern[index]
        if char == "*":
            if index + 1 < size and pattern[index + 1] == "*":
                end = index + 2
                if end < size and pattern[end] == "/":
                    out.append("(?:.*/)?")
                    index = end + 1
                    continue
                out.append(".*")
                index = end
                continue
            out.append("[^/]*")
            index += 1
            continue
        if char == "?":
            out.append("[^/]")
            index += 1
            continue
        if char == "[":
            end = index + 1
            if end < size and pattern[end] in "!^":
                end += 1
            if end < size and pattern[end] == "]":
                end += 1
            while end < size and pattern[end] != "]":
                end += 1
            if end >= size:
                out.append(r"\[")
                index += 1
                continue
            body = pattern[index + 1:end]
            if body.startswith("!"):
                body = "^" + body[1:]
            elif body.startswith("^"):
                body = r"\^" + body[1:]
            out.append("[" + body + "]")
            index = end + 1
            continue
        if char == "\\" and index + 1 < size:
            out.append(re.escape(pattern[index + 1]))
            index += 2
            continue
        out.append(re.escape(char))
        index += 1
    return "".join(out)


class _Rule:
    __slots__ = ("negated", "dir_only", "anchored", "regex")

    def __init__(self, negated, dir_only, anchored, regex):
        self.negated = negated
        self.dir_only = dir_only
        self.anchored = anchored
        self.regex = regex

    def matches(self, rel, is_dir):
        if self.dir_only and not is_dir:
            return False
        target = rel if self.anchored else rel.rsplit("/", 1)[-1]
        return bool(self.regex.match(target))


def _parse_line(raw):
    line = str(raw).replace("\r", "").replace("\n", "").rstrip()
    if not line:
        return None
    if line.startswith("\\#") or line.startswith("\\!"):
        line = line[1:]
    elif line.startswith("#"):
        return None
    negated = False
    if line.startswith("!"):
        negated = True
        line = line[1:]
    if not line:
        return None
    dir_only = line.endswith("/")
    line = line.rstrip("/")
    if not line:
        return None
    anchored = line.startswith("/") or "/" in line
    if line.startswith("/"):
        line = line[1:]
    if not line:
        return None
    if len(line) > MAX_PATTERN:
        line = line[:MAX_PATTERN]
    try:
        regex = re.compile("^" + _glob_regex(line) + "$")
    except re.error:
        return None
    return _Rule(negated, dir_only, anchored, regex)


class IgnoreRules:
    def __init__(self, text):
        self.rules = []
        lines = text if isinstance(text, (list, tuple)) else str(text or "").splitlines()
        for raw in lines:
            if len(self.rules) >= MAX_RULES:
                break
            rule = _parse_line(raw)
            if rule is not None:
                self.rules.append(rule)

    def _match(self, rel, is_dir):
        ignored = False
        for rule in self.rules:
            if rule.matches(rel, is_dir):
                ignored = not rule.negated
        return ignored

    def ignored(self, path, is_dir=False):
        clean = str(path or "").replace("\\", "/").strip("/")
        if not clean:
            return False
        parts = [item for item in clean.split("/") if item and item != "."]
        if not parts:
            return False
        for index in range(1, len(parts)):
            if self._match("/".join(parts[:index]), True):
                return True
        return self._match("/".join(parts), is_dir)
