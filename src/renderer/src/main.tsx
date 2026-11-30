import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './style.css'
import './theme.css'
document.documentElement.dataset.window = location.hash === '#/picker' ? 'popup' : 'studio'
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error: error.message } }
  render() { return this.state.error ? <div className="fatal"><h1>A little snag.</h1><p>{this.state.error}</p><button onClick={() => location.reload()}>Reload Genie</button></div> : this.props.children }
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>)
