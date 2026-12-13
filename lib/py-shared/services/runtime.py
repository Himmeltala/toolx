# @Author: Himmeltala
# @Date: 2026-11-14 20:58:46
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 20:20:00
# @FilePath: \lib\py-shared\services\runtime.py
# @Description: 网页进程的启动骨架：检查打包目录、起监听、打印就绪行与信号处理。

import signal
import threading
import webbrowser
from pathlib import Path

from web import WebServer, guess_host, is_any, log


def check_static(path):
    """页面目录必须已经打包；缺 index.html 时打一行日志并返回 None。"""
    static = Path(path).resolve()
    if not (static / "index.html").is_file():
        log("缺 %s/index.html，前端还没打包" % static)
        return None
    return static


def start_streams(*streams):
    """状态与指标各一条后台线程，页面开几个都共用这一份。"""
    for stream in streams:
        stream.start()


def serve(
    handler,
    host,
    port,
    ready=None,
    title=None,
    open_browser=False,
    on_ready=None,
    cleanup=None,
    label="网页",
):
    """绑定端口并一直服务。

    ready 是给 bash 认的就绪行前缀；on_ready(url, port) 给调用方自己打地址；
    cleanup 在绑定失败与服务结束时都会调用，用来停后台线程或收子进程。
    """
    try:
        httpd = WebServer((host, port), handler)
    except OSError as exc:
        log("%s：端口 %s 用不了：%s" % (label, port, exc))
        if cleanup is not None:
            cleanup()
        return 1
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    addr = guess_host() if is_any(host) else host
    url = "http://%s:%d/" % (addr, port)

    # 端口填 0 时这里报的是真正用上的那个，bash 守着这一行等它就绪。
    if ready:
        print("%s %s:%d" % (ready, addr, port), flush=True)
    if title:
        log("%s：%s" % (title, url))
    if on_ready is not None:
        on_ready(url, port)

    # 连按两次 Ctrl+C 时第二个信号会在第一个处理函数打印途中重入，
    # 同一个 stderr 写两次会抛 reentrant call；第一次收到后直接忽略后续信号。
    closing = False

    def shutdown(signum, frame):
        nonlocal closing
        if closing:
            return
        closing = True
        log("收到信号 %d，退出" % signum)
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)

    if open_browser:
        timer = threading.Timer(0.5, webbrowser.open, args=(url,))
        timer.daemon = True
        timer.start()
    try:
        httpd.serve_forever()
    finally:
        httpd.server_close()
        if cleanup is not None:
            cleanup()
    return 0
