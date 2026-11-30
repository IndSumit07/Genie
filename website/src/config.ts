import manifest from './release-info.json'

function publicUrl(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}

function edition(name: 'Setup' | 'Portable', configuredUrl: string | undefined) {
  const item = manifest.artifacts.find(artifact => artifact.file.endsWith(`-${name}.exe`))
  if (!item) throw new Error(`Missing ${name} in the desktop release manifest`)
  const githubReleases = 'https://github.com/IndSumit07/Genie/releases/download/'
  const configured = publicUrl(configuredUrl)
  const url = configured?.startsWith(githubReleases)
    ? `${githubReleases}v${manifest.version}/${item.file}`
    : configured
  return {
    name,
    file: item.file,
    size: `${(item.bytes / 1_000_000).toFixed(1)} MB`,
    hash: item.sha256,
    url: url ?? (import.meta.env.DEV ? `/downloads/${item.file}` : undefined)
  }
}

export const release = {
  version: manifest.version,
  setup: edition('Setup', import.meta.env.VITE_SETUP_URL),
  portable: edition('Portable', import.meta.env.VITE_PORTABLE_URL),
  site: publicUrl(import.meta.env.VITE_SITE_URL)
}
