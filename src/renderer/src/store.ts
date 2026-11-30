import { create } from 'zustand'
import type { AppState, Page } from '../../shared/types'
let toastTimer: ReturnType<typeof setTimeout> | undefined
interface UIState { data: AppState | null; page: Page; presentation: number; error: string | null; toast: string | null; setData(data: AppState): void; navigate(page: Page): void; fail(error: unknown): void; notify(text: string): void }
export const useApp = create<UIState>(set => ({ data: null, page: 'convert', presentation: 0, error: null, toast: null, setData: data => set({ data }), navigate: page => {
  if (location.hash === '#/picker' && page !== 'convert') { void attempt(() => window.api.openStudio(page)); return }
  set({ page, error: null })
}, fail: error => set({ error: String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }), notify: toast => { clearTimeout(toastTimer); set({ toast }); toastTimer = setTimeout(() => set({ toast: null }), 3500) } }))
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> { try { return await fn() } catch (error) { useApp.getState().fail(error); return undefined } }
