import { useState } from 'react'
import { Archive, AudioLines, ChevronDown, FileImage, FileText, Film, FolderClock, Presentation, ScanText, Search, Sheet, Sparkles } from 'lucide-react'
import './directory.css'

const entries = [
  { name: 'Video', icon: Film, input: 'MP4, MKV, WebM, MOV, AVI, M4V, WMV, MPEG, MPG, TS', output: 'MP4, MKV, WebM, MOV, AVI, GIF, MP3, M4A, WAV, AAC, FLAC, OGG, Opus', tools: 'Trim, join clips, compress to a target size, crop, rotate, capture frames, extract audio, extract embedded subtitles as SRT or VTT, or burn in SRT subtitles.', engine: 'Bundled FFmpeg. Audio extraction requires an audio track.' },
  { name: 'Audio', icon: AudioLines, input: 'MP3, M4A, WAV, AAC, FLAC, OGG, Opus, AIFF, WMA', output: 'MP3, WAV, M4A, AAC, FLAC, OGG, Opus', tools: 'Trim, merge tracks, normalize volume, change playback speed, edit title, artist and album, or attach cover art.', engine: 'Bundled FFmpeg. Cover art is available for MP3, M4A and FLAC.' },
  { name: 'Images', icon: FileImage, input: 'PNG, JPG, JPEG, WebP, AVIF, TIF, TIFF, GIF, BMP, HEIC, SVG', output: 'PNG, JPEG, WebP, AVIF, TIFF, PDF', tools: 'Resize, change quality, remove metadata, crop, rotate, or add a text watermark. Create one ordered PDF or a separate PDF per image.', engine: 'Bundled image engines. Input support depends on the image codec.' },
  { name: 'PDFs & scanned pages', icon: ScanText, input: 'PDF', output: 'PDF, PNG, JPEG, TXT, Markdown, HTML, DOCX', tools: 'Merge PDFs, extract a page range, optimize PDF objects, export page images or extract embedded text. Use Read scanned pages for OCR on image-only documents.', engine: 'Scanned-page OCR uses an installed Windows OCR language. DOCX export requires Pandoc.' },
  { name: 'Documents', icon: FileText, input: 'TXT, MD, Markdown, HTML, HTM, DOCX, DOC, RTF, ODT, EPUB, SRT, VTT', output: 'PDF, DOCX, Markdown, HTML, TXT', tools: 'Render notes as PDFs, export HTML and Markdown, or convert supported word-processing documents.', engine: 'Text, Markdown and HTML have built-in paths. Advanced pairs depend on Pandoc or LibreOffice and the source format.' },
  { name: 'Spreadsheets', icon: Sheet, input: 'XLS, XLSX, ODS, CSV', output: 'XLSX, ODS, CSV, PDF', tools: 'Exchange workbooks between Excel and Calc, save a print-ready PDF or export the first worksheet as CSV values.', engine: 'Optional LibreOffice Calc. Select soffice.exe in Settings → Local engines.' },
  { name: 'Presentations', icon: Presentation, input: 'PPT, PPTX, ODP', output: 'PPTX, ODP, PDF', tools: 'Convert between editable PowerPoint and Impress slides, or share a fixed-layout PDF of the deck.', engine: 'Optional LibreOffice Impress. Uses the same soffice.exe setting as Calc.' },
  { name: 'Archives & file names', icon: Archive, input: 'Any file for packing or batch rename. Archive extraction depends on the bundled 7-Zip engine.', output: 'ZIP, 7Z, TAR, extracted files, renamed copies', tools: 'Pack a selection, extract an archive, or create renamed copies with the original name and a sequence number.', engine: 'Bundled archive tools. Originals stay in place.' },
  { name: 'Local AI', icon: Sparkles, input: 'Video, audio or images, depending on the tool', output: 'TXT, SRT, PNG', tools: 'Transcribe speech, remove an image background or upscale an image.', engine: 'Install Whisper and a speech model, rembg with a cached model, or Real-ESRGAN with its models.' },
  { name: 'Workflow', icon: FolderClock, input: 'Explorer selections and files added in the studio', output: 'Files in your selected destination', tools: 'Use Ctrl + Alt + C, save presets, run batch jobs, pause the queue, retry jobs from history or register a local conversion plugin.', engine: 'Built into Genie. Plugins use the local executable you configure.' }
]

export function Directory() {
  const [query, setQuery] = useState('')
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = entries.filter(({ name, input, output, tools, engine }) => {
    const text = [name, input, output, tools, engine].join(' ').toLowerCase()
    return terms.every(term => text.includes(term))
  })
  return <section id="directory" className="section-shell section-space directory" aria-labelledby="directory-title">
    <div className="section-heading split"><div><p className="section-label">FORMAT DIRECTORY</p><h2 id="directory-title">What can I do<br/>with this file?</h2></div>
      <label className="directory-search"><Search size={19}/><span className="sr-only">Search formats and tools</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Try CSV, OCR or trim"/></label></div>
    <p className="directory-count" role="status">{results.length} of {entries.length} groups</p>
    {results.map(entry => <details key={entry.name} className="directory-row"><summary><entry.icon size={22}/><span>{entry.name}</span><ChevronDown size={18}/></summary>
      <div className="directory-body"><p>{entry.tools}</p><dl><dt>Open</dt><dd>{entry.input}</dd><dt>Save</dt><dd>{entry.output}</dd><dt>Engine</dt><dd>{entry.engine}</dd></dl></div></details>)}
    {!results.length && <button className="button secondary" onClick={() => setQuery('')}>Clear search</button>}
  </section>
}

export function Films() {
  const [film, setFilm] = useState('launch')
  return <section className="section-shell section-space" id="films" aria-labelledby="films-title">
    <div className="section-heading split"><div><p className="section-label">WATCH GENIE</p><h2 id="films-title">From selection<br/>to finished file.</h2></div>
      <div className="theme-segment" aria-label="Film selection">{[['launch','Launch film'],['walkthrough','Tool walkthrough']].map(([value,label]) => <button key={value} aria-pressed={film===value} onClick={() => setFilm(value)}>{label}</button>)}</div></div>
    <video key={film} className="genie-film" controls playsInline preload="none" poster={'/films/'+film+'.jpg'} aria-label={film==='launch'?'Genie launch film':'Genie tool walkthrough'}>
      <source src={'/films/'+film+'.mp4'} type="video/mp4"/><track kind="captions" srcLang="en" label="English" src={'/films/'+film+'.vtt'}/>
    </video>
  </section>
}
