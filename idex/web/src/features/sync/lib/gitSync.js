/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\sync\lib\gitSync.js
 * @Description: Git 专有的同步界面数据：拉取方式、分支下拉与切换分支的请求参数，SVN 没有这些。
 */

export const GIT_PULL_MODES = [
  { title: '只快进（推荐）', value: 'ff' },
  { title: '合并', value: 'merge' },
  { title: '变基', value: 'rebase' },
]

// 分支下拉：本地分支直接切，远端分支选中的是从远端新建同名跟踪分支。
export function gitBranchItemsOf(branches) {
  return (branches || []).map((item) => ({
    title: item.remote
      ? `${item.start_point}（远端，新建跟踪分支）`
      : item.current
        ? `${item.name}（当前）`
        : item.name,
    value: item.remote ? `remote:${item.start_point}` : `local:${item.name}`,
  }))
}

export function findGitBranchOf(branches, value) {
  return (branches || []).find(
    (item) => (item.remote ? `remote:${item.start_point}` : `local:${item.name}`) === value,
  )
}

// 切换分支的请求参数：填了名字就新建，否则按下拉选中项走；
// 远端分支只把远端全名留在起点里，本地分支名取去掉远端前缀的那个，
// 不然建出来的是 origin/feature/x 这种带远端前缀的分支。返回 null 表示没选东西。
export function gitCheckoutBodyOf(branches, pick, name) {
  const typed = String(name || '').trim()
  if (typed) return { branch: typed, create: true }
  const found = findGitBranchOf(branches, pick)
  if (!found) return null
  return found.remote
    ? { branch: found.name, start_point: found.start_point }
    : { branch: found.name }
}
