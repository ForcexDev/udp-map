import { createPortal } from 'react-dom'
import { useUIStore } from '@/shared/stores/uiStore'
import { Info } from 'lucide-react'

export function Toast() {
  const toast = useUIStore((s) => s.toast)
  const action = useUIStore((s) => s.toastAction)
  const clearToast = useUIStore((s) => s.clearToast)
  if (!toast) return null

  return createPortal(
    <div
      className="pointer-events-none fixed left-0 right-0 z-[99999] flex justify-center px-4 animate-fade-down"
      style={
        action
          ? { bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }
          : { top: 'calc(1.25rem + env(safe-area-inset-top, 0px))' }
      }
    >
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-sheet/95 text-stone-900 border border-warm dark:text-stone-100 backdrop-blur-md px-4 py-3 text-xs sm:text-sm font-semibold premium-shadow shadow-xl max-w-md w-auto"
      >
        <Info size={18} className="flex-shrink-0 text-brand" aria-hidden />
        <span className="leading-snug">{toast}</span>
        {action && (
          <button
            type="button"
            onClick={() => {
              clearToast()
              action.onClick()
            }}
            className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-dark"
          >
            {action.label}
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
