/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 00:28:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 00:33:18
 * @FilePath: \lib\web-shared\src\utils\commons\image.js
 * @Description: 把页面里的 SVG 转成透明背景 PNG，供右键菜单下载与复制
 */

function imageSize(svg) {
  const box = svg.viewBox && svg.viewBox.baseVal
  if (box && box.width && box.height) return { width: box.width, height: box.height }
  const rect = svg.getBoundingClientRect()
  return { width: rect.width || 800, height: rect.height || 600 }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图表转图片失败'))
    image.src = url
  })
}

// 画布不铺底色，PNG 自带透明通道；scale 控制导出倍率。
export async function svgToPngBlob(svg, scale = 2) {
  const { width, height } = imageSize(svg)
  const clone = svg.cloneNode(true)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  // 页面上的 max-width 会把图按容器缩窄，导出时按原始尺寸画。
  clone.style.maxWidth = ''
  const text = new XMLSerializer().serializeToString(clone)
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG 导出失败'))), 'image/png')
  })
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 下载开始后再释放，立即释放部分浏览器会拿到空文件。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 图片剪贴板只在安全上下文可用；HTTP 页面拿不到 Clipboard API，
// execCommand 只能写引用图片的 HTML，系统剪贴板里没有 image/png。
export async function copyImageBlob(blob) {
  if (!window.isSecureContext || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前是 HTTP 页面，浏览器不允许写图片剪贴板；改用 HTTPS 或 localhost 打开')
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
}
