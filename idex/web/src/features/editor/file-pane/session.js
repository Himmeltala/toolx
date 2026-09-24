/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:50:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\src\features\editor\file-pane\session.js
 * @Description: 文件视图实例号：同一个路径关掉再开时，按行列缓存的结果不能沿用旧实例。
 */

let next = 1

export function nextFileSession() {
  return next++
}
