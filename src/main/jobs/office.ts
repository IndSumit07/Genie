import { rename } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { InputFile, Settings } from '../../shared/types'
import { formats } from '../../shared/catalog'
import { run } from './process'

const filters: Record<string, string> = {
  xlsx: 'xlsx:Calc MS Excel 2007 XML', ods: 'ods:calc8',
  csv: 'csv:Text - txt - csv (StarCalc):44,34,76,1',
  pptx: 'pptx:Impress MS PowerPoint 2007 XML', odp: 'odp:impress8'
}
export async function officeJob(file: InputFile, format: string, output: string, settings: Settings, signal: AbortSignal) {
  if (!formats[file.kind].includes(format)) throw new Error('Choose a compatible Office output format.')
  if (!settings.tools.libreoffice) throw new Error('Choose the installed soffice executable in Settings → Local engines.')
  const staging = path.dirname(output)
  const filter = format === 'pdf' ? (file.kind === 'spreadsheet' ? 'pdf:calc_pdf_Export' : 'pdf:impress_pdf_Export') : filters[format]
  const profile = pathToFileURL(path.join(staging, 'office-profile')).href
  await run(settings.tools.libreoffice, [`-env:UserInstallation=${profile}`, '--headless', '--norestore', '--convert-to', filter, '--outdir', staging, file.path], { signal, timeout: 180000 })
  signal.throwIfAborted()
  const generated = path.join(staging, path.parse(file.path).name + '.' + format)
  try { if (generated !== output) await rename(generated, output) }
  catch { throw new Error('LibreOffice could not export this file. Check that it opens in Calc or Impress and is not password protected.') }
}
