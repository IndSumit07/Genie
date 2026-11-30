import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, Download, FileText, RotateCcw } from 'lucide-react'

const samples = [
  { name: 'Cover', src: '/social.png' },
  { name: 'Charcoal studio', src: '/images/genie-charcoal.png' },
  { name: 'Ivory studio', src: '/images/genie-ivory.png' }
]

export function ImagePdfDemo() {
  const [selected, setSelected] = useState([0, 1])
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const alive = useRef(false)
  const saveLink = useRef<HTMLAnchorElement>(null)
  const stacked = busy || Boolean(url)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  useEffect(() => {
    if (!url) return
    saveLink.current?.focus({ preventScroll: true })
    return () => URL.revokeObjectURL(url)
  }, [url])

  async function createPdf() {
    if (!selected.length || stacked) return
    setBusy(true)
    setError('')
    try {
      const { PDFDocument } = await import('pdf-lib')
      const pdf = await PDFDocument.create()
      for (const index of selected) {
        const response = await fetch(samples[index].src)
        if (!response.ok) throw new Error('Sample unavailable')
        const image = await pdf.embedPng(await response.arrayBuffer())
        const page = pdf.addPage([image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      }
      const bytes = await pdf.save()
      if (alive.current) setUrl(URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })))
    } catch {
      if (alive.current) setError('The sample PDF could not be created. Try again.')
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  return <section className="pdf-demo" aria-labelledby="pdf-demo-title">
    <div>
      <h3 id="pdf-demo-title">Images to one PDF</h3>
      <p>Pick sample images in page order, then save them together.</p>
    </div>
    <div className="pdf-demo-tray" aria-label="Sample images">
      {samples.map((sample, i) => {
        const order = selected.indexOf(i)
        const gathered = stacked && order >= 0
        return <motion.button key={sample.src} type="button" disabled={stacked}
          aria-label={sample.name} aria-pressed={order >= 0}
          className="pdf-demo-image" style={{ zIndex: gathered ? selected.length - order : 0 }}
          animate={{ x: gathered ? `calc(${(1 - i) * 100}% + ${(1 - i) * 8 + order * 5}px)` : 'calc(0% + 0px)', rotate: gathered ? order * 4 - 3 : 0, opacity: stacked && !gathered ? 0 : 1 }}
          transition={{ duration: 0.38, ease: 'easeOut' }}
          onClick={() => setSelected(old => old.includes(i) ? old.filter(n => n !== i) : [...old, i])}>
          <img src={sample.src} alt=""/><span>{sample.name}</span>
          {order >= 0 && <b aria-hidden="true">{order + 1}</b>}
        </motion.button>
      })}
    </div>
    <div className="pdf-demo-actions">
      <span role="status">{url ? <><Check size={15}/>1 PDF · {selected.length} {selected.length === 1 ? 'page' : 'pages'}</> : busy ? 'Creating PDF…' : `${selected.length} selected`}</span>
      {url ? <><a className="button primary" href={url} ref={saveLink} download="Genie samples.pdf"><Download size={15}/>Save PDF</a>
        <button className="icon-button" aria-label="Choose images again" onClick={() => setUrl('')}><RotateCcw size={16}/></button></> :
        <button className="button primary" disabled={busy || !selected.length} onClick={() => void createPdf()}><FileText size={16}/>Create PDF</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}
