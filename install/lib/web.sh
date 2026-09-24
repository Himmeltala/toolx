# @Author: Himmeltala
# @Date: 2026-11-28 21:10:00
# @LastEditors: Himmeltala
# @LastEditTime: 2026-11-28 21:10:00
# @FilePath: \install\lib/web.sh
# @Description: 前端依赖安装与构建：锁文件对不上就重装，再逐个构建。

# node_modules 与锁文件对不上就重装：装完把锁文件另存一份进 node_modules，下次比对。
# npm 自己写的 .package-lock.json 会省掉根条目，不能直接拿来比。
ensure_deps() {
  local dir=$1
  # 第三方扩展可能没带锁文件，那种情况退回 npm install。
  local have_lock=0
  [[ -f "$dir/package-lock.json" ]] && have_lock=1
  if [[ $have_lock -eq 1 && -d "$dir/node_modules" ]] \
    && cmp -s "$dir/package-lock.json" "$dir/node_modules/.idex-lock.json"; then
    return 0
  fi
  info "安装 $dir 的前端依赖"
  if [[ $have_lock -eq 1 ]]; then
    ( cd "$dir" && npm ci --no-audit --no-fund ) || die "安装 $dir 的前端依赖失败"
  else
    ( cd "$dir" && npm install --no-audit --no-fund ) || die "安装 $dir 的前端依赖失败"
  fi
  # 没有依赖的插件不会生成 node_modules，锁副本目录自己补。
  mkdir -p "$dir/node_modules"
  if [[ -f "$dir/package-lock.json" ]]; then
    cp "$dir/package-lock.json" "$dir/node_modules/.idex-lock.json"
  fi
}

# 前端产物不入库，安装时按当前源码重建：文件名不带哈希，重新打包只改同名文件；
# 浏览器端由服务端的 no-cache 保证拿到新版本。
build_web() {
  local dir
  need_cmd node
  need_cmd npm
  # 插件各自带依赖，装在 lib/exts/idex/*-ext；有新的插件目录不用改这里。
  local dirs=(lib/web-shared llmx/web idex/web)
  local ext
  for ext in "$SRC_DIR"/lib/exts/idex/*-ext; do
    [[ -d "$ext" ]] && dirs+=("${ext#"$SRC_DIR"/}")
  done
  # 先把所有目录的依赖装齐再构建：插件是 idex 的构建期依赖，缺 node_modules 会解析不到。
  for dir in "${dirs[@]}"; do
    [[ -d "$SRC_DIR/$dir" ]] || continue
    ensure_deps "$SRC_DIR/$dir"
  done
  for dir in "${dirs[@]}"; do
    [[ -d "$SRC_DIR/$dir" ]] || continue
    info "构建 $dir"
    ( cd "$SRC_DIR/$dir" && npm run build ) || die "构建 $dir 失败"
  done
}

