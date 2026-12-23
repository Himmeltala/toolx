/*
 * @Author: Himmeltala
 * @Date: 2026-12-12 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\utils\vcs.js
 * @Description: 版本控制的能力描述：界面只问能做哪些事，不判断是哪种实现。
 */

// 每种实现各写一份能力表；新增实现只在这里加一项，页面与视图函数不用改。
const CAPABILITIES = {
  git: {
    id: 'git',
    label: 'Git',
    icon: 'mdi-git',
    workspaceLabel: 'Git 仓库',
    managed: true,
    stagingArea: true,
    branches: true,
    refLabels: true,
    commitGraph: true,
    shortHash: true,
    pushState: true,
    remoteLog: true,
    logComplete: false,
    numericParent: false,
    repoScopedPaths: false,
    statusText: { unversioned: '未跟踪' },
  },
  svn: {
    id: 'svn',
    label: 'SVN',
    icon: 'mdi-source-repository',
    workspaceLabel: 'SVN 工作副本',
    managed: true,
    stagingArea: false,
    branches: false,
    refLabels: false,
    commitGraph: false,
    shortHash: false,
    pushState: false,
    remoteLog: false,
    logComplete: true,
    numericParent: true,
    repoScopedPaths: true,
    statusText: {},
  },
  none: {
    id: 'none',
    label: '',
    icon: 'mdi-folder-outline',
    workspaceLabel: '普通目录',
    managed: false,
    stagingArea: false,
    branches: false,
    refLabels: false,
    commitGraph: false,
    shortHash: false,
    pushState: false,
    remoteLog: false,
    logComplete: false,
    numericParent: false,
    repoScopedPaths: false,
    statusText: {},
  },
}

const FALLBACK = CAPABILITIES.none

export function capabilitiesOf(vcs) {
  return CAPABILITIES[vcs] || FALLBACK
}
