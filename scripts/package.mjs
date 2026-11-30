import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const args = process.argv.slice(2)
const child = spawn(process.execPath, [require.resolve('electron-builder/cli.js'), '--win', ...(args.includes('--dir') ? ['--dir'] : ['nsis', 'portable']), ...args.filter(a => a !== '--dir')], {
  stdio: 'inherit', windowsHide: true,
  env: { ...process.env, ELECTRON_BUILDER_COMPRESSION_LEVEL: process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL || '5' }
})
child.on('error', error => { console.error(error); process.exitCode = 1 })
child.on('close', code => { process.exitCode = code || 0 })
