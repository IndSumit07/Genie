import { FileImage, Layers, Files } from 'lucide-react'
import { motion } from 'motion/react'
import type { InputFile } from '../../shared/types'

export function PdfOutputChoice({ files, combined, onChange }: {
  files: InputFile[]
  combined: boolean
  onChange: (combined: boolean) => void
}) {
  return <fieldset className="pdf-choice">
    <legend>PDF output</legend>
    <div className="format-chips">
      <button type="button" className={`format-chip ${combined ? 'selected' : ''}`} aria-pressed={combined} onClick={() => onChange(true)}><Layers size={15}/>One combined PDF</button>
      <button type="button" className={`format-chip ${combined ? '' : 'selected'}`} aria-pressed={!combined} onClick={() => onChange(false)}><Files size={15}/>Separate PDFs</button>
    </div>
    <div className="pdf-summary">
      <div className="pdf-preview" aria-hidden="true">
        {files.slice(0, 3).map((file, i) => <motion.span key={file.id}
          initial={{ x: i * 16, rotate: 0 }}
          animate={{ x: i * (combined ? 4 : 16), y: combined ? -2 * i : 0, rotate: combined ? -5 + i * 5 : 0 }}
          transition={{ type: 'spring', stiffness: 240, damping: 24 }}>
          {file.mediaUrl ? <img src={file.mediaUrl} alt=""/> : <FileImage size={14}/>}
        </motion.span>)}
      </div>
      <span aria-live="polite">{combined ? `1 PDF · ${files.length} pages in the order shown` : `${files.length} PDFs · one per image`}</span>
    </div>
  </fieldset>
}
