import { useEffect, useRef, type ReactNode } from 'react'
import { TrashIcon } from '../components/icons'

/** The drawing editor's window: a bar with Delete and Done, then the canvas or an error. */
export function DrawingFrame({
  error,
  busy,
  onDone,
  onDelete,
  children
}: {
  error?: string
  busy?: boolean
  onDone: () => void
  onDelete?: () => void
  children?: ReactNode
}): React.JSX.Element {
  const doneButton = useRef<HTMLButtonElement>(null)

  // Without a canvas nothing else here takes focus, and Escape is the way out.
  useEffect(() => {
    if (!error) return
    doneButton.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onDone()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [error, onDone])

  return (
    <div className="drawing-overlay" role="dialog" aria-modal="true" aria-label="Drawing">
      <div className="drawing-bar drag-region">
        <span className="drawing-title">Drawing</span>
        <div className="drawing-actions no-drag">
          {onDelete && (
            <button
              className="icon-button drawing-delete"
              aria-label="Delete drawing"
              title="Delete drawing"
              disabled={busy}
              onClick={onDelete}
            >
              <TrashIcon size={18} />
            </button>
          )}
          <button
            ref={doneButton}
            className="button-primary drawing-done"
            disabled={busy}
            onClick={onDone}
          >
            Done
          </button>
        </div>
      </div>
      <div className="drawing-canvas">
        {error ? <div className="drawing-error">{error}</div> : children}
      </div>
    </div>
  )
}
