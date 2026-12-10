import { Loader2 } from 'lucide-react'

// Decorativo por defecto: los botones ya anuncian su estado. Con `label`
// pasa a ser una región de estado para cargas sin otro texto visible.
export function Spinner({ className = '', label }: { className?: string; label?: string }) {
  const icon = <Loader2 className={`animate-spin ${className}`} aria-hidden />
  if (!label) return icon
  return (
    <span role="status" aria-live="polite" className="inline-flex">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  )
}
