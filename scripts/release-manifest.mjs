import { createReadStream } from 'node:fs'
import { copyFile, readdir, stat, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..'), directory = path.join(root, 'release')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const artifacts = []
for (const name of (await readdir(directory)).filter(name => name.startsWith(`Genie-${pkg.version}-`) && /-(Setup|Portable)\.exe$/.test(name)).sort()) {
  const file = path.join(directory, name), hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  artifacts.push({ file: name, bytes: (await stat(file)).size, sha256: hash.digest('hex') })
}
if (artifacts.length !== 2) throw new Error('Expected both the Setup and Portable executables before preparing release metadata.')
await writeFile(path.join(directory, 'SHA256SUMS.txt'), artifacts.map(a => `${a.sha256}  ${a.file}`).join('\n') + '\n')
await writeFile(path.join(directory, 'release-info.json'), JSON.stringify({ product: 'Genie', version: pkg.version, platform: 'Windows x64', createdAt: new Date().toISOString(), artifacts }, null, 2) + '\n')
await copyFile(path.join(directory, 'release-info.json'), path.join(root, 'website/src/release-info.json'))
console.log(JSON.stringify(artifacts, null, 2))
