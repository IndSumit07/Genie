import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react'
import { ArrowLeftRight, Blocks, CircleHelp, Clock3, Command, Gem, History, Layers3, Minus, PanelTop, Settings2, ShieldCheck, Sparkles, WandSparkles, X, Check, CircleAlert, Bookmark, ListChecks, SlidersHorizontal, ArrowUpRight, HardDrive } from 'lucide-react'
import type { Page, WindowPresentation } from '../../shared/types'
import { useApp, attempt } from './store'
import { Logo } from './components'
import { Convert } from './Convert'
import { Tools } from './Tools'
import { Queue, HistoryPage, Presets } from './Library'
import { SettingsPage } from './Settings'
import { Trim } from './Trim'
import { Welcome } from './Welcome'
const navigation: { page: Page; title: string; icon: typeof Sparkles }[] = [{ page: 'convert', title: 'Convert', icon: ArrowLeftRight }, { page: 'tools', title: 'Magic tools', icon: SlidersHorizontal }, { page: 'queue', title: 'Activity', icon: ListChecks }, { page: 'history', title: 'History', icon: History }, { page: 'presets', title: 'Your presets', icon: Bookmark }]
export function App() {
  const { data, page, presentation, setData, navigate, error, toast } = useApp(), [visible, setVisible] = useState(true)
  const [readingSelection, setReadingSelection] = useState(false)
  const revision = useRef(-1), closing = useRef<number | undefined>(undefined)
  const compact = location.hash === '#/picker', systemReduced = useReducedMotion()
  const dismiss = (): void => { if (revision.current >= 0) void attempt(() => window.api.windowAction('hide', revision.current)) }
  useEffect(() => {
    const present = (next: WindowPresentation): void => {
      if (next.revision <= revision.current) return
      setReadingSelection(!!next.readingSelection); revision.current = next.revision; closing.current = undefined
      useApp.setState({ page: next.page, presentation: next.revision, error: null, toast: null }); setVisible(true)
    }
    const off = window.api.onState(setData), nav = window.api.onNavigate(present), offDismiss = window.api.onDismiss(id => {
      if (id !== revision.current) return
      closing.current = id; setVisible(false)
    })
    void attempt(async () => { setData(await window.api.state()); present(await window.api.windowReady()) })
    const key = (event: KeyboardEvent): void => { if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) { if (useApp.getState().page === 'trim') navigate('convert'); else dismiss() } }
    window.addEventListener('keydown', key)
    return () => { off(); nav(); offDismiss(); window.removeEventListener('keydown', key) }
  }, [])
  useEffect(() => { if (data && revision.current >= 0) void attempt(() => window.api.windowPresented(presentation)) }, [!!data, presentation])
  useEffect(() => { document.documentElement.dataset.reducedMotion = String(data?.settings.reducedMotion ?? false) }, [data?.settings.reducedMotion])
  useEffect(() => {
    if (!data) return
    const media = matchMedia('(prefers-color-scheme: light)')
    const theme = (): void => { document.documentElement.dataset.theme = data.settings.theme === 'system' ? media.matches ? 'light' : 'dark' : data.settings.theme }
    theme(); media.addEventListener('change', theme); return () => media.removeEventListener('change', theme)
  }, [data?.settings.theme])
  if (!data) return <div className="boot"><Logo/><span>Waking up a little magic…</span></div>
  const running = data.jobs.filter(j => ['running', 'queued'].includes(j.status)).length, completed = data.jobs.filter(j => j.status === 'completed').length
  const contents = compact && readingSelection ? <div role="status" className="shortcut-loading"><span aria-hidden="true"/>Reading selected files…</div> : page === 'convert' ? <Convert key={compact ? presentation : 'studio'} compact={compact}/> : page === 'tools' ? <Tools/> : page === 'queue' ? <Queue/> : page === 'history' ? <HistoryPage/> : page === 'presets' ? <Presets/> : page === 'settings' ? <SettingsPage/> : page === 'trim' ? <Trim/> : <Welcome/>
  return <MotionConfig reducedMotion={data.settings.reducedMotion || systemReduced ? 'always' : 'user'}><AnimatePresence onExitComplete={() => { if (closing.current !== undefined) void attempt(() => window.api.windowHidden(closing.current!)) }}>{visible && <motion.div className={`app ${compact ? 'compact' : ''}`} initial={compact ? { opacity: 0, scale: .99, y: 3 } : { opacity: 0 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .995, y: 2 }} transition={{ duration: .12, ease: 'easeOut' }}>
    {!compact && <aside className="sidebar"><div className="brand"><Logo/><span>genie<span className="brand-dot">.</span></span></div><div className="workspace-tag"><HardDrive size={12}/> YOUR OFFLINE FILE STUDIO</div><nav>{navigation.map(({ page: p, title, icon: Icon }) => <button key={p} className={`nav-item ${page === p ? 'active' : ''}`} onClick={() => navigate(p)}>{page === p && <motion.span className="nav-highlight" layoutId="nav" transition={{ type: 'spring', stiffness: 400, damping: 34 }}/>}<Icon size={18} strokeWidth={1.8}/><span>{title}</span>{p === 'queue' && running > 0 && <span className="nav-count">{running}</span>}{p === 'tools' && <span className="new-tag">NEW</span>}</button>)}</nav><div className="sidebar-bottom"><div className="local-note"><div className="local-note-icon"><ShieldCheck size={19}/><span className="online-dot"/></div><strong>Your files stay yours.</strong><p>No uploads. No clouds.<br/>Just a little local magic.</p></div><button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={18}/><span>Settings</span></button><div className="sidebar-footer"><span className="online-dot"/> All systems local <span>v{data.version}</span></div></div></aside>}
    <div className="workspace"><header className="titlebar"><div className="breadcrumb">{compact ? <><Logo small/><strong>genie.</strong></> : <><span>Workspace</span><span className="slash">/</span><strong>{navigation.find(n => n.page === page)?.title || (page === 'trim' ? 'Trim studio' : page === 'welcome' ? 'Welcome' : 'Settings')}</strong></>}</div><div className="window-controls"><span className="offline-pill"><span className="online-dot"/>100% offline</span>{compact && <button aria-label="Open in studio" title="Open in studio" onClick={() => void attempt(() => window.api.openStudio('convert'))}><ArrowUpRight size={17}/></button>}{!compact && <><button aria-label="Minimize" onClick={() => window.api.windowAction('minimize')}><Minus size={15}/></button><button aria-label="Maximize" onClick={() => window.api.windowAction('maximize')}><PanelTop size={13}/></button></>}<button aria-label="Hide to tray" className="close-window" onClick={dismiss}><X size={17}/></button></div></header>
    <main className={`main-content ${page === 'welcome' ? 'welcome-main' : ''}`}><AnimatePresence mode="wait"><motion.div key={page} initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: .18 }}>{contents}</motion.div></AnimatePresence></main>
    {!compact && <footer className="statusbar"><div><span className="online-dot"/>{running ? `${running} job${running > 1 ? 's' : ''} ${data.paused ? '· queue paused' : 'in motion'}` : 'Ready when you are'}<span className="status-divider"/>{completed} file{completed !== 1 ? 's' : ''} transformed</div><span>Made for your flow <Check size={12}/></span></footer>}</div>
    <AnimatePresence>{error && <motion.div className="toast error-toast" role="alert" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><CircleAlert size={19}/><div><strong>A little snag</strong><p>{error}</p></div><button className="icon-button" aria-label="Dismiss error" onClick={() => useApp.setState({ error: null })}><X size={16}/></button></motion.div>}{toast && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><Check size={18}/><span>{toast}</span></motion.div>}</AnimatePresence>
  </motion.div>}</AnimatePresence></MotionConfig>
}
