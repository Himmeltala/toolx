/*
 * @Author: Himmeltala
 * @Date: 2026-11-13 23:44:05
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\components\commons\Metrics\palette.js
 * @Description: 
 */

// 指标线条与提示框的配色，跟随深浅色切换。
export const METRIC_COLORS = {
  light: {
    cpu: '#2563eb',
    mem: '#0d9488',
    disk: '#b45309',
    down: '#7c3aed',
    up: '#db2777',
    tip: '#ffffff',
    tipText: '#1d2129',
  },
  dark: {
    cpu: '#60a5fa',
    mem: '#2dd4bf',
    disk: '#fbbf24',
    down: '#a78bfa',
    up: '#f472b6',
    tip: '#262a30',
    tipText: '#e5e7eb',
  },
}
