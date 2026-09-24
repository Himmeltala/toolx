# @Author: Himmeltala
# @Date: 2026-09-30 10:42:11
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \mvnx\lib\mvnx\pom.sh
# @Description: 

# pom 扫描与解析：一次调用取出全部 pom 的 id、打包方式、启动插件与子模块，填入各数组，再据此判定可启动模块与聚合根。
# 数组只在主 shell 里填一次，其余文件只读。
readonly SKIP_DIRS=(build .gradle .git .svn node_modules .idea .settings out target dist)
# 一次取出一个 pom 的信息，输出带前缀行：ID（自身 artifactId，不含 parent）、PKG pom、SB、JETTY、TOMCAT、TOMCAT7、CARGO、WEBDIR、MOD（子模块）。
readonly POM_AWK='
BEGIN { open = 0; inparent = 0; inmodules = 0; idval = "" }
{
  line = $0
  while (1) {
    if (open) {
      i = index(line, "-->")
      if (i == 0) { line = ""; break }
      line = substr(line, i + 3)
      open = 0
      continue
    }
    i = index(line, "<!--")
    if (i == 0) break
    rest = substr(line, i + 4)
    j = index(rest, "-->")
    if (j == 0) { line = substr(line, 1, i - 1); open = 1; break }
    line = substr(line, 1, i - 1) substr(rest, j + 3)
  }

  # 只摘掉行内 parent 片段，不能整行 next：parent 与坐标同行时整行跳会丢 artifactId。
  while (1) {
    if (inparent) {
      q = index(line, "</parent>")
      if (q == 0) { line = ""; break }
      line = substr(line, q + 9)
      inparent = 0
      continue
    }
    p = index(line, "<parent>")
    if (p == 0) break
    head = substr(line, 1, p - 1)
    tail = substr(line, p + 8)
    q = index(tail, "</parent>")
    if (q == 0) { line = head; inparent = 1; break }
    line = head substr(tail, q + 9)
  }

  if (idval == "" && match(line, /<artifactId>[^<]*<\/artifactId>/)) {
    idval = substr(line, RSTART + 12, RLENGTH - 25)
  }
  if (line ~ /<packaging>[ \t]*pom[ \t]*<\/packaging>/) print "PKG pom"
  if (line ~ /spring-boot-maven-plugin/) print "SB 1"
  if (line ~ /jetty-maven-plugin/ || line ~ /jetty-ee[0-9]+-maven-plugin/) print "JETTY 1"
  if (line ~ /tomcat-maven-plugin/) print "TOMCAT 1"
  if (line ~ /tomcat7-maven-plugin/) print "TOMCAT7 1"
  if (line ~ /cargo-maven[0-9]+-plugin/) print "CARGO 1"
  # 自定义 web 根目录：jetty 插件的 webAppSourceDirectory 与 war 插件的 warSourceDirectory。
  if (line ~ /<(webAppSourceDirectory|warSourceDirectory)>/) print "WEBDIR 1"

  if (line ~ /<modules>/) inmodules = 1
  if (inmodules) {
    s = line
    while (match(s, /<module>[^<]*<\/module>/)) {
      m = substr(s, RSTART + 8, RLENGTH - 17)
      gsub(/^[ \t\r\n]+/, "", m)
      gsub(/[ \t\r\n]+$/, "", m)
      if (m != "") print "MOD " m
      s = substr(s, RSTART + RLENGTH)
    }
    if (line ~ /<\/modules>/) inmodules = 0
  }

  # 直接依赖的 artifactId：dependencyManagement 里的不算直接依赖，exclusions 里的不是依赖。
  if (line ~ /<dependencyManagement>/) indm = 1
  else if (line ~ /<\/dependencyManagement>/) indm = 0
  else if (line ~ /<exclusions>/) inex = 1
  else if (line ~ /<\/exclusions>/) inex = 0
  else if (line ~ /<dependencies>/) indeps = 1
  else if (line ~ /<\/dependencies>/) indeps = 0
  else if (indeps && !indm && !inex &&
           match(line, /<artifactId>[^<]*<\/artifactId>/))
    print "DEP " substr(line, RSTART + 12, RLENGTH - 25)
}
END { print "ID " idval }
'
scan_poms() {
  local expr=() d
  for d in "${SKIP_DIRS[@]}"; do expr+=(-name "$d" -o); done
  expr+=(-false)
  find "$1" \( "${expr[@]}" \) -prune -o -type f -name pom.xml -print 2>/dev/null
}

# 每个 pom 在扫描中会被反复查询，先统一解析填进数组，之后只读不写。
# 必须在主 shell 里做：can_reach 等在命令替换与进程替换的子 shell 里执行，子 shell 写入随其丢失。
declare -a POM_LIST=()

declare -A POM_MODULES_VAL=()
declare -A POM_ARTIFACT_VAL=()
# 直接依赖的 artifactId（换行分隔），启动前补装依赖模块时用。
declare -A POM_DEPS_VAL=()
# artifactId 反查 pom，便于沿依赖往下走。
declare -A ARTIFACT_POM_VAL=()
declare -A POM_PKG_VAL=()
declare -A POM_SB_VAL=()
declare -A POM_JETTY_VAL=()
declare -A POM_TOMCAT_VAL=()
declare -A POM_TOMCAT7_VAL=()
declare -A POM_CARGO_VAL=()
declare -A POM_WEBDIR_VAL=()
declare -A HAS_MAIN_CLASS=()
declare -A HAS_WEBAPP=()
# war 项目实际执行的目标：jetty 优先，其次 tomcat、tomcat7、cargo。
declare -A WEBRUN_GOAL=()

prepare_scan() {
  local root=$1 pom dump line mods deps aid
  mapfile -t POM_LIST < <(scan_poms "$root" | sort)

  POM_MODULES_VAL=()
  POM_ARTIFACT_VAL=()
  POM_DEPS_VAL=()
  ARTIFACT_POM_VAL=()
  POM_PKG_VAL=()
  POM_SB_VAL=()
  POM_JETTY_VAL=()
  POM_TOMCAT_VAL=()
  POM_TOMCAT7_VAL=()
  POM_CARGO_VAL=()
  POM_WEBDIR_VAL=()
  HAS_MAIN_CLASS=()
  HAS_WEBAPP=()
  WEBRUN_GOAL=()

  for pom in "${POM_LIST[@]}"; do
    dump=$(awk "$POM_AWK" "$pom")
    mods=''
    deps=''
    while IFS= read -r line; do
      case "$line" in
        'ID '*) POM_ARTIFACT_VAL[$pom]="${line#ID }" ;;
        'DEP '*) deps+="${line#DEP }"$'\n' ;;
        'MOD '*) mods+="${line#MOD }"$'\n' ;;
        'PKG '*) POM_PKG_VAL[$pom]=1 ;;
        'SB '*) POM_SB_VAL[$pom]=1 ;;
        'JETTY '*) POM_JETTY_VAL[$pom]=1 ;;
        'TOMCAT '*) POM_TOMCAT_VAL[$pom]=1 ;;
        'TOMCAT7 '*) POM_TOMCAT7_VAL[$pom]=1 ;;
        'CARGO '*) POM_CARGO_VAL[$pom]=1 ;;
        'WEBDIR '*) POM_WEBDIR_VAL[$pom]=1 ;;
      esac
    done <<< "$dump"
    POM_MODULES_VAL[$pom]="${mods%$'\n'}"
    POM_DEPS_VAL[$pom]="${deps%$'\n'}"
    # 同 artifactId 只认第一个 pom，重名时不做猜测。
    aid=${POM_ARTIFACT_VAL[$pom]:-}
    [[ -n "$aid" && -z "${ARTIFACT_POM_VAL[$aid]:-}" ]] && ARTIFACT_POM_VAL[$aid]="$pom"
  done

  # 入口类检查只在模块各自的源码目录里执行，并且只对已通过前两道检查的 pom 执行。
  # 不要对整个扫描根只 grep 一次：家目录或 projs 根下压着 .vscode-server、node_modules 这类大目录，实测更慢。
  local dir
  for pom in "${POM_LIST[@]}"; do
    [[ -n "${POM_SB_VAL[$pom]:-}" ]] || continue
    [[ -n "${POM_PKG_VAL[$pom]:-}" ]] && continue
    dir=$(parent_dir "$pom")
    [[ -d "$dir/src/main/java" ]] || continue
    grep -rql --include='*.java' '@SpringBootApplication' "$dir/src/main/java" 2>/dev/null &&
      HAS_MAIN_CLASS[$dir]=1
  done

  for pom in "${POM_LIST[@]}"; do
    [[ -n "${POM_JETTY_VAL[$pom]:-}${POM_TOMCAT_VAL[$pom]:-}${POM_TOMCAT7_VAL[$pom]:-}${POM_CARGO_VAL[$pom]:-}" ]] || continue
    [[ -n "${POM_PKG_VAL[$pom]:-}" ]] && continue
    dir=$(parent_dir "$pom")
    # 标准 webapp 目录，或插件配置里改过 web 根（webAppSourceDirectory、warSourceDirectory）都算；
    # 两者都没有就不列，插件跑起来也只会报找不到目录。
    if [[ -d "$dir/src/main/webapp" || -n "${POM_WEBDIR_VAL[$pom]:-}" ]]; then
      HAS_WEBAPP[$dir]=1
    else
      continue
    fi
    if [[ -n "${POM_JETTY_VAL[$pom]:-}" ]]; then
      WEBRUN_GOAL[$dir]='jetty:run'
    elif [[ -n "${POM_TOMCAT_VAL[$pom]:-}" ]]; then
      WEBRUN_GOAL[$dir]='tomcat:run'
    elif [[ -n "${POM_TOMCAT7_VAL[$pom]:-}" ]]; then
      WEBRUN_GOAL[$dir]='tomcat7:run'
    else
      WEBRUN_GOAL[$dir]='cargo:run'
    fi
  done
  return 0
}

pom_modules() {
  [[ -n "${POM_MODULES_VAL[$1]:-}" ]] && printf '%s\n' "${POM_MODULES_VAL[$1]}"
  return 0
}

project_artifact_id() {
  printf '%s\n' "${POM_ARTIFACT_VAL[$1]:-}"
  return 0
}

# 从聚合 pom 沿 <modules> 逐层往下，看能否走到目标目录；-pl 接受当前目录起的路径，嵌套模块须递归查找。
can_reach() {
  local agg=$1 target=$2 depth=${3:-0}
  ((depth > 8)) && return 1
  local entry sub
  while IFS= read -r entry; do
    [[ -n "$entry" ]] || continue
    sub=$(normalize_path "$agg/$entry")
    if [[ "$sub" == "$target" ]]; then
      return 0
    elif [[ -f "$sub/pom.xml" && "$target" == "$sub"/* ]]; then
      can_reach "$sub" "$target" $((depth + 1)) && return 0
    fi
  done < <(pom_modules "$agg/pom.xml")
  return 1
}

# 取最外层能走到模块的聚合 pom，更接近手工执行；都走不到就只能进入模块目录执行。
find_aggregator() {
  local target
  target=$(normalize_path "$1")
  local ancestor agg=''
  ancestor=$(parent_dir "$target")
  while [[ -n "$ancestor" && "$ancestor" != "/" ]]; do
    if [[ -f "$ancestor/pom.xml" ]] && can_reach "$ancestor" "$target"; then
      agg=$ancestor
    fi
    ancestor=$(parent_dir "$ancestor")
  done
  [[ -n "$agg" ]] || return 1
  printf '%s\n' "$agg"
}

# 可启动模块的两种判定，参数是 pom 路径与模块目录，命中返回 0；「不是 pom 打包」由 each_module 统一排除。
# Boot 模块：引了 spring-boot-maven-plugin，且入口类在自己源码目录里。
is_boot_module() {
  local pom=$1 dir=$2
  [[ -n "${POM_SB_VAL[$pom]:-}" && -n "${HAS_MAIN_CLASS[$dir]:-}" ]]
}

# war 模块：引了 jetty、tomcat、tomcat7 或 cargo 插件，且模块里有 webapp（标准目录或被插件配置改过）。
is_war_module() {
  local pom=$1 dir=$2
  [[ -n "${POM_JETTY_VAL[$pom]:-}${POM_TOMCAT_VAL[$pom]:-}${POM_TOMCAT7_VAL[$pom]:-}${POM_CARGO_VAL[$pom]:-}" &&
     -n "${HAS_WEBAPP[$dir]:-}" ]]
}

# 遍历全部 pom，命中判定就调用回调 $2，参数依次是模块目录、id、聚合根、-pl 的值。
# 模块走不到任何聚合根时后两个参数为空。
each_module() {
  local pred=$1 cb=$2 pom dir id agg rel
  for pom in "${POM_LIST[@]}"; do
    [[ -n "${POM_PKG_VAL[$pom]:-}" ]] && continue

    dir=$(parent_dir "$pom")
    "$pred" "$pom" "$dir" || continue

    id=$(project_artifact_id "$pom")
    [[ -n "$id" ]] || id=$(basename "$dir")

    if agg=$(find_aggregator "$dir"); then
      rel="${dir#"$agg"/}"
      "$cb" "$dir" "$id" "$agg" "$rel"
    else
      "$cb" "$dir" "$id" '' ''
    fi
  done
  return 0
}
