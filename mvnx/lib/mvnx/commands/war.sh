# @Author: Himmeltala
# @Date: 2026-10-15 14:56:01
# @LastEditors: Himmeltala
# @LastEditTime: 2026-12-13 02:16:41
# @FilePath: \mvnx\lib\mvnx\commands\war.sh
# @Description: 

# war 命令的收集函数：把引了 jetty、tomcat、tomcat7 或 cargo 插件的 war 项目拼成对应的 run 记录，目标读 WEBRUN_GOAL。
emit_war_record() {
  local dir=$1 id=$2 agg=$3 rel=$4
  local goal=${WEBRUN_GOAL[$dir]:-}
  [[ -n "$goal" ]] || return 0
  if [[ -n "$rel" ]]; then
    emit_record "$id" "$agg" "$rel" "$goal" \
      "$(relative_to_pwd "$dir")" "mvn -pl $rel $goal"
  else
    emit_record "$id" "$dir" '' "$goal" \
      "$(relative_to_pwd "$dir")" "mvn $goal"
  fi
}

collect_war() {
  each_module is_war_module emit_war_record
}
