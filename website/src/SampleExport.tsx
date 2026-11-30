import { useEffect, useRef, useState } from 'react'
import { Check, Download, RotateCcw, SlidersHorizontal } from 'lucide-react'

const types = { WEBP: 'image/webp', JPG: 'image/jpeg', PNG: 'image/png' } as const
type Format = keyof typeof types
type Output = { url: string; size: number; format: Format }
const sample = '/images/genie-charcoal.png'

export function SampleExport() {
  const [format, setFormat] = useState<Format>('WEBP')
  const [busy, setBusy] = useState(false)
  const [output, setOutput] = useState<Output>()
  const [error, setError] = useState('')
  const [quality, setQuality] = useState(82)
  const [options, setOptions] = useState(false)
  const downloadLink = useRef<HTMLAnchorElement>(null)
  const generation = useRef(0)

  useEffect(() => () => { generation.current++ }, [])
  useEffect(() => {
    if (!output) return
    downloadLink.current?.focus({ preventScroll: true })
    return () => URL.revokeObjectURL(output.url)
  }, [output])

  async function convert() {
    const id = ++generation.current
    setBusy(true)
    setError('')
    try {
      const image = new Image()
      image.src = sample
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Image preview unavailable')
      context.drawImage(image, 0, 0)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, types[format], quality / 100))
      if (!blob || blob.type !== types[format]) throw new Error('Encoder unavailable')
      if (generation.current === id) setOutput({ url: URL.createObjectURL(blob), size: blob.size, format })
    } catch {
      if (generation.current === id) setError('Couldn’t export this sample. Try another format.')
    } finally {
      if (generation.current === id) setBusy(false)
    }
  }

  return <div className="mini-body live-sample">
    <div className="sample-source"><img src={sample} alt="Genie studio screenshot sample"/><div><strong>Genie studio.png</strong><small>Try a real sample export</small></div></div>
    {output ? <div className="export-result">
      <p role="status"><Check size={16}/> Export ready · {Math.round(output.size / 1024)} KB</p>
      <a ref={downloadLink} className="button primary" href={output.url} download={`Genie studio.${output.format.toLowerCase()}`}><Download size={16}/>Save {output.format}</a>
      <button className="text-button" onClick={() => setOutput(undefined)}><RotateCcw size={14}/>Try another format</button>
    </div> : <form onSubmit={e => { e.preventDefault(); if (!busy) void convert() }}>
      <fieldset disabled={busy}><legend>Output format</legend>
        <div className="sample-format-row">{(Object.keys(types) as Format[]).map(f =>
          <button type="button" key={f} aria-pressed={f === format} onClick={() => setFormat(f)}>{f === format && <Check size={13}/>} {f}</button>
        )}</div>
        {format !== 'PNG' && <button type="button" className="text-button" aria-expanded={options} onClick={() => setOptions(!options)}><SlidersHorizontal size={14}/>Fine-tune</button>}
        {options && format !== 'PNG' && <label className="sample-quality">Quality <input type="range" min="10" max="100" value={quality} onChange={e => setQuality(Number(e.target.value))}/><output>{quality}%</output></label>}
        <button className="button primary sample-submit" type="submit">{busy ? 'Exporting…' : `Convert sample to ${format}`}<kbd>↵</kbd></button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>}
  </div>
}
