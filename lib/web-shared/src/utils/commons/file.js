/*
 * @Author: Himmeltala
 * @Date: 2026-12-13 20:06:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:06:00
 * @FilePath: \lib\web-shared\src\utils\commons\file.js
 * @Description: 浏览器里的文件输出：Blob 下载、Blob 转 base64；不碰文件系统。
 */

/** 触发浏览器下载；下载开始后再释放 URL，立即释放部分浏览器会拿到空文件。 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Blob 转 base64；分块拼字符串，大文件不会一次展开成参数。 */
export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(text)
}
