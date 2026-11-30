import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import sharp from 'sharp'
const require = createRequire(import.meta.url)
const root = path.resolve(import.meta.dirname, '..')
await fs.mkdir(path.join(root, 'resources/bin'), { recursive: true })
await fs.mkdir(path.join(root, 'resources/icons'), { recursive: true })
await fs.mkdir(path.join(root, 'resources/licenses'), { recursive: true })
const binaries = { ffmpeg: require('ffmpeg-static'), ffprobe: require('ffprobe-static').path, '7za': require('7zip-bin').path7za }
for (const [name, source] of Object.entries(binaries)) {
  await fs.copyFile(source, path.join(root, `resources/bin/${name}.exe`))
  console.log(`Prepared ${name}`)
}
const svg = `<svg width="256" height="256" viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg"><rect x="8" y="8" width="240" height="240" rx="58" fill="#c29a83"/><g transform="translate(32 32) scale(8)" fill="none" stroke="#302b27" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z" fill="#302b27" fill-opacity=".08"/><path d="M14 3v6h6M8 12h7l-2-2m2 2-2 2M16 17H9l2-2m-2 2 2 2"/></g></svg>`
const png = await sharp(Buffer.from(svg)).png().toBuffer()
await fs.writeFile(path.join(root, 'resources/icons/icon.svg'), svg)
await fs.writeFile(path.join(root, 'resources/icons/icon.png'), png)
await sharp(Buffer.from(svg)).resize(32, 32).png().toFile(path.join(root, 'resources/icons/tray.png'))
const busySvg = svg.replace('</svg>', '<circle cx="204" cy="205" r="44" fill="#222220"/><circle cx="204" cy="205" r="32" fill="#a3b295"/></svg>')
await sharp(Buffer.from(busySvg)).resize(32, 32).png().toFile(path.join(root, 'resources/icons/tray-busy.png'))
const icoHeader = Buffer.alloc(22); icoHeader.writeUInt16LE(1, 2); icoHeader.writeUInt16LE(1, 4); icoHeader.writeUInt16LE(1, 10); icoHeader.writeUInt16LE(32, 12); icoHeader.writeUInt32LE(png.length, 14); icoHeader.writeUInt32LE(22, 18)
await fs.writeFile(path.join(root, 'resources/icons/icon.ico'), Buffer.concat([icoHeader, png]))
for (const name of ['ffmpeg-static', 'ffprobe-static', '7zip-bin', 'electron', 'sharp', 'better-sqlite3', 'pdf-lib', 'pdfjs-dist']) {
  for (const license of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'COPYING.GPLv3', 'ffmpeg.exe.LICENSE', 'ffmpeg.exe.README']) {
    try { await fs.copyFile(path.join(root, 'node_modules', name, license), path.join(root, 'resources/licenses', `${name}-${license.replaceAll('.', '-')}.txt`)) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}
console.log('Prepared Genie icons and bundled notices.')
