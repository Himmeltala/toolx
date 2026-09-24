# @Author: Himmeltala
# @Date: 2026-12-06 09:30:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-12 00:00:00
# @FilePath: \lib\exts\idex\tasks-ext\backend\index.py
# @Description: 任务面板后端：列工作区的 npm scripts、Maven 生命周期与 Gradle 任务，起进程并保留输出。

import json
import os
import re
import signal
import subprocess
import threading
import time
from xml.etree import ElementTree

MAX_OUTPUT = 200 * 1024
MAX_RUNS = 8
RUN_TTL = 30 * 60
GRADLE_TTL = 600
GRADLE_TIMEOUT = 90
GRADLE_FALLBACK = ("build", "test", "run", "clean")
MAVEN_PHASES = ("clean", "validate", "compile", "test", "package", "verify", "install")
MAX_MODULES = 20
MAX_GRADLE_TASKS = 200
SKIP_DIRS = {
    ".git", ".svn", ".hg", ".idea", ".vscode", "node_modules",
    "dist", "build", "target", "out", "vendor", "__pycache__",
}

RUNS = {}
RUNS_LOCK = threading.Lock()
GRADLE_CACHE = {}


def _kinds(query):
    raw = (query.get("kinds") or [""])[0]
    wanted = [item.strip() for item in raw.split(",") if item.strip()]
    return set(wanted) if wanted else {"npm", "maven", "gradle"}


def _workspace(handler, query):
    ws_id = (query.get("ws") or [""])[0]
    ws = handler.store.find(ws_id) if ws_id else None
    if ws is None:
        raise ValueError("没有这个工作区")
    root = os.path.realpath(ws["root"])
    if not os.path.isdir(root):
        raise ValueError("工作区目录不在了：%s" % ws["root"])
    return ws_id, root


def _npm_bin():
    return "npm.cmd" if os.name == "nt" else "npm"


def _script_or_sh(path, fallback):
    """包装脚本能直接跑就直接跑；没有执行位时交给 sh，克隆下来常见这种情况。"""
    if os.path.isfile(path):
        return [path] if os.access(path, os.X_OK) else ["sh", path]
    return [fallback]


def _npm_tasks(root):
    """根目录与两层内的 package.json，按脚本名列出。"""
    tasks = []
    for dirpath, dirnames, filenames in os.walk(root):
        rel = os.path.relpath(dirpath, root).replace(os.sep, "/")
        dirnames[:] = sorted(
            name for name in dirnames if name not in SKIP_DIRS and not name.startswith(".")
        )
        depth = 0 if rel == "." else rel.count("/") + 1
        if depth >= 2:
            dirnames[:] = []
        if "package.json" not in filenames:
            continue
        path = os.path.join(dirpath, "package.json")
        try:
            with open(path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            continue
        scripts = data.get("scripts") if isinstance(data, dict) else None
        if not isinstance(scripts, dict):
            continue
        name = str(data.get("name") or "").strip() or (rel if rel != "." else "根目录")
        for script in sorted(str(key) for key in scripts if str(key).strip()):
            tasks.append(
                {
                    "id": "npm|%s|%s" % (rel, script),
                    "kind": "npm",
                    "label": script,
                    "group": name,
                    "dir": "" if rel == "." else rel,
                    "command": [_npm_bin(), "run", script],
                }
            )
    return tasks


def _local(tag):
    return tag.split("}")[-1]


def _maven_poms(root):
    """根 pom 加上 <modules> 声明的子模块，最多两层、封顶 MAX_MODULES。"""
    found = []

    def walk(rel, depth):
        if len(found) >= MAX_MODULES:
            return
        path = os.path.join(root, rel, "pom.xml") if rel else os.path.join(root, "pom.xml")
        if not os.path.isfile(path):
            return
        if rel not in found:
            found.append(rel)
        if depth >= 2:
            return
        try:
            tree = ElementTree.parse(path)
        except (OSError, ElementTree.ParseError):
            return
        for node in tree.getroot().iter():
            if _local(node.tag) != "module" or not node.text:
                continue
            child = os.path.join(rel, node.text.strip()) if rel else node.text.strip()
            walk(child.replace(os.sep, "/"), depth + 1)

    walk("", 0)
    return found


def _maven_name(root, rel):
    path = os.path.join(root, rel, "pom.xml") if rel else os.path.join(root, "pom.xml")
    try:
        tree = ElementTree.parse(path)
    except (OSError, ElementTree.ParseError):
        return rel or "根目录"
    for node in tree.getroot().iter():
        if _local(node.tag) == "artifactId" and node.text:
            return node.text.strip()
    return rel or "根目录"


def _maven_tasks(root):
    poms = _maven_poms(root)
    if not poms:
        return []
    base = _script_or_sh(os.path.join(root, "mvnw"), "mvn.cmd" if os.name == "nt" else "mvn") + ["-B"]
    tasks = []
    for rel in poms:
        command = list(base)
        if rel:
            command.extend(["-f", os.path.join(rel, "pom.xml")])
        group = _maven_name(root, rel)
        for phase in MAVEN_PHASES:
            tasks.append(
                {
                    "id": "maven|%s|%s" % (rel, phase),
                    "kind": "maven",
                    "label": "mvn " + phase,
                    "group": group,
                    "dir": rel,
                    "command": command + [phase],
                }
            )
    return tasks


def _gradle_command(root):
    return _script_or_sh(os.path.join(root, "gradlew"), "gradle.cmd" if os.name == "nt" else "gradle")


def _parse_gradle_tasks(text):
    seen = []
    for line in text.splitlines():
        match = re.match(r"^([A-Za-z][\w-]*)\s+-\s+", line)
        if not match:
            continue
        name = match.group(1)
        if name not in seen:
            seen.append(name)
        if len(seen) >= MAX_GRADLE_TASKS:
            break
    return [name for name in seen if name not in ("tasks", "help", "init", "wrapper")]


def _gradle_tasks(root, refresh=False):
    """任务发现要起 Gradle，默认只回缓存；缓存为空时给常用任务，刷新才真跑。"""
    now = time.time()
    cached = GRADLE_CACHE.get(root)
    if cached and not refresh:
        return cached[1], cached[2]
    has_build = any(
        os.path.isfile(os.path.join(root, name))
        for name in ("build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts")
    )
    if not has_build:
        return [], ""
    if not refresh:
        # 还没刷新过：先给常用任务，别在列清单时去起 Gradle。
        fallback = [
            {
                "id": "gradle|" + name,
                "kind": "gradle",
                "label": name,
                "group": "常用",
                "dir": "",
                "command": _gradle_command(root) + [name, "--console=plain"],
            }
            for name in GRADLE_FALLBACK
        ]
        return fallback, ""
    command = _gradle_command(root) + ["tasks", "--all", "--console=plain"]
    error = ""
    try:
        proc = subprocess.run(
            command,
            cwd=root,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=GRADLE_TIMEOUT,
        )
        names = _parse_gradle_tasks(proc.stdout or "")
        if proc.returncode != 0:
            error = (proc.stderr or proc.stdout or "").strip()[-300:] or "Gradle 任务发现失败"
    except (OSError, subprocess.TimeoutExpired) as exc:
        names = []
        error = "Gradle 任务发现失败：%s" % exc
    if not names:
        names = list(GRADLE_FALLBACK)
    tasks = [
        {
            "id": "gradle|" + name,
            "kind": "gradle",
            "label": name,
            "group": "常用" if name in GRADLE_FALLBACK and error else "Gradle",
            "dir": "",
            "command": _gradle_command(root) + [name, "--console=plain"],
        }
        for name in names
    ]
    GRADLE_CACHE[root] = (now, tasks, error)
    return tasks, error


def _all_tasks(root, kinds, refresh=False):
    tasks = []
    error = ""
    if "npm" in kinds:
        tasks.extend(_npm_tasks(root))
    if "maven" in kinds:
        tasks.extend(_maven_tasks(root))
    if "gradle" in kinds:
        found, error = _gradle_tasks(root, refresh)
        tasks.extend(found)
    return tasks, error


def list_tasks(handler, method, query, body):
    try:
        _, root = _workspace(handler, query)
    except ValueError as exc:
        return {"tasks": [], "error": str(exc)}
    refresh = (query.get("refresh") or [""])[0] == "1"
    found, error = _all_tasks(root, _kinds(query), refresh)
    # 只把清单发给页面；执行的命令留在后端，缓存里的任务也不会被削掉。
    tasks = [{key: value for key, value in task.items() if key != "command"} for task in found]
    return {"tasks": tasks, "error": error}


def _env():
    env = dict(os.environ)
    env.update({"TERM": "dumb", "FORCE_COLOR": "0", "NO_COLOR": "1"})
    return env


def _pump(run):
    stream = run["proc"].stdout
    try:
        while True:
            chunk = stream.readline()
            if not chunk:
                break
            with run["lock"]:
                run["output"] += chunk
                if len(run["output"]) > MAX_OUTPUT:
                    run["output"] = run["output"][-MAX_OUTPUT:]
                    run["truncated"] = True
    except (OSError, ValueError):
        pass
    finally:
        try:
            stream.close()
        except OSError:
            pass
    run["code"] = run["proc"].wait()
    run["ended"] = time.time()


def _prune():
    now = time.time()
    with RUNS_LOCK:
        for run_id, run in list(RUNS.items()):
            if run["proc"].poll() is None:
                continue
            ended = run["ended"] or run["started"]
            if now - ended > RUN_TTL:
                del RUNS[run_id]


def run_task(handler, method, query, body):
    handler._check_write()
    try:
        ws_id, root = _workspace(handler, query)
    except ValueError as exc:
        return {"error": str(exc)}
    task_id = str((body or {}).get("id") or "")
    if not task_id:
        return {"error": "缺少任务 id"}
    refresh = task_id.startswith("gradle|")
    try:
        tasks, _ = _all_tasks(root, _kinds(query), refresh)
    except OSError as exc:
        return {"error": "列举任务出错：%s" % exc}
    task = next((item for item in tasks if item["id"] == task_id), None)
    if task is None:
        return {"error": "任务不在清单里：%s" % task_id}
    _prune()
    with RUNS_LOCK:
        running = sum(1 for run in RUNS.values() if run["proc"].poll() is None)
        if running >= MAX_RUNS:
            return {"error": "同时跑的任务太多，先停掉几项"}
    cwd = os.path.join(root, task["dir"]) if task["dir"] else root
    if not os.path.isdir(cwd):
        return {"error": "任务目录不在了：%s" % task["dir"]}
    try:
        proc = subprocess.Popen(
            task["command"],
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            start_new_session=True,
            env=_env(),
        )
    except OSError as exc:
        return {"error": "起任务失败：%s" % exc}
    run = {
        "id": os.urandom(8).hex(),
        "ws": ws_id,
        "label": "%s · %s" % (task["group"], task["label"]),
        "proc": proc,
        "output": "",
        "truncated": False,
        "code": None,
        "started": time.time(),
        "ended": None,
        "lock": threading.Lock(),
    }
    with RUNS_LOCK:
        RUNS[run["id"]] = run
    threading.Thread(target=_pump, args=(run,), name="idex-task-%s" % run["id"], daemon=True).start()
    return {"id": run["id"], "label": run["label"]}


def pick_run(query, body):
    run_id = str((query.get("id") or [""])[0] or (body or {}).get("id") or "")
    with RUNS_LOCK:
        return RUNS.get(run_id)


def read_log(handler, method, query, body):
    run = pick_run(query, body)
    if run is None:
        return {"error": "没有这个任务运行记录"}
    with run["lock"]:
        output = run["output"]
        truncated = run["truncated"]
    code = run["proc"].poll()
    return {
        "id": run["id"],
        "label": run["label"],
        "state": "running" if code is None else "done",
        "exitCode": code,
        "output": output,
        "truncated": truncated,
    }


def stop_task(handler, method, query, body):
    handler._check_write()
    run = pick_run(query, body)
    if run is None:
        return {"error": "没有这个任务运行记录"}
    proc = run["proc"]
    if proc.poll() is not None:
        return {"ok": True, "state": "done"}

    def kill_later():
        time.sleep(3)
        if proc.poll() is None:
            try:
                proc.kill()
            except OSError:
                pass

    try:
        if os.name != "nt":
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        else:
            proc.terminate()
    except OSError:
        try:
            proc.terminate()
        except OSError:
            pass
    threading.Thread(target=kill_later, daemon=True).start()
    return {"ok": True, "state": "stopping"}


extension = {
    "id": "tasks",
    "apiVersion": 3,
    "contributes": {
        "routes.read": {"tasks/list": list_tasks, "tasks/log": read_log},
        "routes.write": {"tasks/run": run_task, "tasks/stop": stop_task},
    },
}
