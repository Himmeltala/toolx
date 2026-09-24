#!/usr/bin/env bash

# @Author: Himmeltala
# @Date: 2026-12-13 01:54:34
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \install\deps\pandoc.sh
# @Description: 

# deps: pandoc，Markdown 导出 Word 需要
# 幂等：已经能执行 pandoc 就跳过。
set -euo pipefail

info() { printf '%s\n' "$*"; }
die() { printf '错误: %s\n' "$*" >&2; exit 1; }

if command -v pandoc >/dev/null 2>&1; then
  info 'pandoc 已安装，跳过'
  pandoc --version 2>/dev/null | head -1 || true
  exit 0
fi

sudo_cmd=()
if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || die '需要 root 权限安装 pandoc，但没有 sudo'
  sudo_cmd=(sudo)
fi

if command -v apt-get >/dev/null 2>&1; then
  info '用 apt 安装 pandoc'
  "${sudo_cmd[@]}" env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  "${sudo_cmd[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends pandoc
elif command -v dnf >/dev/null 2>&1; then
  info '用 dnf 安装 pandoc'
  "${sudo_cmd[@]}" dnf install -y pandoc
elif command -v pacman >/dev/null 2>&1; then
  info '用 pacman 安装 pandoc'
  "${sudo_cmd[@]}" pacman -S --needed --noconfirm pandoc-cli
else
  die '没有 apt-get、dnf 或 pacman，请手动安装 pandoc'
fi

command -v pandoc >/dev/null 2>&1 || die '装完仍找不到 pandoc'
pandoc --version 2>/dev/null | head -1
info 'pandoc 安装完成'
