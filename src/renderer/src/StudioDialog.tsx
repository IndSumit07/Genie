import { useLayoutEffect, useRef, type ReactNode } from 'react'

export function StudioDialog({ title, wide, onClose, children }: {
  title: string
  wide?: boolean
  onClose(): void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={ref} className={wide ? 'modal preset-modal' : 'modal'} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}>
    {children}
  </dialog>
}
