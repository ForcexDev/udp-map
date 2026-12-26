import { useEffect, useRef, useState } from 'react'
import { Check, Clock, X } from 'lucide-react'

interface CustomTimePickerProps {
  /** 'HH:mm', o cadena vacía si aún no hay hora. */
  value: string
  onChange: (value: string) => void
  label: string
  placeholder?: string
  /** Ofrece "sin hora" — para una hora de término opcional. */
  clearable?: boolean
  /** Hora de referencia ('HH:mm') para centrar la lista cuando el campo está vacío. */
  referenceTime?: string
  error?: boolean
  align?: 'left' | 'right'
}

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

/** Conserva un minuto guardado que no caiga en la rejilla de 5 (p. ej. 10:07). */
function minuteOptions(current: string): string[] {
  if (!current || MINUTES.includes(current)) return MINUTES
  return [...MINUTES, current].sort()
}

/**
 * Interpreta una hora escrita a mano (`930`, `1115`, `9:30`, `14`, `09.15`) en
 * formato estricto `HH:mm`. Devuelve `null` si no representa una hora válida.
 */
export function parseTypedTime(raw: string): string | null {
  const clean = raw.trim().replace(/[.,;\s]+/g, ':')
  if (!clean) return ''

  let h: number
  let m: number

  if (clean.includes(':')) {
    const parts = clean.split(':')
    if (parts.length !== 2) return null
    if (!/^\d{1,2}$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1])) return null
    h = Number(parts[0])
    m = Number(parts[1])
  } else if (/^\d{1,2}$/.test(clean)) {
    h = Number(clean)
    m = 0
  } else if (/^\d{3}$/.test(clean)) {
    h = Number(clean.slice(0, 1))
    m = Number(clean.slice(1))
  } else if (/^\d{4}$/.test(clean)) {
    h = Number(clean.slice(0, 2))
    m = Number(clean.slice(2))
  } else {
    return null
  }

  if (h < 0 || h > 23 || m < 0 || m > 59) return null
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const COLUMN = 'flex-1 max-h-[168px] overflow-y-auto hide-scrollbar flex flex-col gap-0.5 pr-0.5'
const OPTION =
  'h-8 shrink-0 rounded-xl text-xs font-semibold tabular-nums transition-all cursor-pointer'

/**
 * Selector de hora editable a mano y con panel desplegable propio.
 *
 * Permite escribir directo (`11:15`, `1115`, `930`) para cargar programas
 * largos rápido en móvil o escritorio, y conserva el botón de reloj para elegir
 * con toques sin depender de `<input type="time">` nativo.
 */
export function CustomTimePicker({
  value,
  onChange,
  label,
  placeholder = '--:--',
  clearable = false,
  referenceTime,
  error = false,
  align = 'left',
}: CustomTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [isFocused, setIsFocused] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const hourRef = useRef<HTMLButtonElement>(null)
  const minuteRef = useRef<HTMLButtonElement>(null)

  const [hour = '', minute = ''] = value ? value.split(':') : []
  const [refHour = '09'] = (referenceTime || '09:00').split(':')
  const scrollTargetHour = hour || refHour

  useEffect(() => {
    if (!isFocused) setDraft(value)
  }, [value, isFocused])

  useEffect(() => {
    if (!isOpen) return

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  // Al abrir el panel, centra la lista en la hora actual o de referencia en vez
  // de obligar a scrollear desde las 00:00.
  useEffect(() => {
    if (!isOpen) return
    hourRef.current?.scrollIntoView({ block: 'center' })
    minuteRef.current?.scrollIntoView({ block: 'center' })
  }, [isOpen])

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) {
      if (clearable) {
        onChange('')
        setDraft('')
      } else {
        setDraft(value)
      }
      return
    }
    const parsed = parseTypedTime(trimmed)
    if (parsed !== null) {
      onChange(parsed)
      setDraft(parsed)
    } else {
      setDraft(value)
    }
  }

  const handleInputChange = (raw: string) => {
    // Solo dígitos y separadores de hora; evita caracteres sueltos accidentales.
    const sanitized = raw.replace(/[^\d:.,]/g, '').slice(0, 5)
    setDraft(sanitized)
    if (!sanitized) {
      if (clearable) onChange('')
      return
    }
    // Actualiza en vivo cuando ya tiene 4 dígitos (`1130`) o `HH:mm` completo (`11:30`).
    if (/^\d{2}:\d{2}$/.test(sanitized)) {
      const parsed = parseTypedTime(sanitized)
      if (parsed) onChange(parsed)
    } else if (/^\d{4}$/.test(sanitized)) {
      const parsed = parseTypedTime(sanitized)
      if (parsed) {
        onChange(parsed)
        setDraft(parsed)
      }
    }
  }

  const pickHour = (h: string) => {
    const next = `${h}:${minute || '00'}`
    onChange(next)
    setDraft(next)
  }
  const pickMinute = (m: string) => {
    const next = `${hour || refHour}:${m}`
    onChange(next)
    setDraft(next)
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex w-full items-center gap-1.5 rounded-2xl border px-3 py-2 text-sm font-semibold shadow-xs transition-all ${
          error
            ? 'border-rose-500 bg-rose-50/50 text-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
            : isOpen || isFocused
              ? 'border-brand bg-card ring-4 ring-[#C22B38]/10'
              : 'border-[#E6E0D5] bg-card hover:bg-[#FAF8F5] dark:border-white/[0.07] dark:hover:bg-[#252A37]'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label={label}
          aria-expanded={isOpen}
          className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-lg text-stone-400 transition-colors hover:bg-subtle"
        >
          <Clock size={14} className={value ? 'text-brand' : 'text-stone-400'} />
        </button>

        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          placeholder={placeholder}
          value={draft}
          onFocus={(e) => {
            setIsFocused(true)
            e.currentTarget.select()
          }}
          onBlur={() => {
            setIsFocused(false)
            commitDraft(draft)
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitDraft(draft)
              setIsOpen(false)
              e.currentTarget.blur()
            } else if (e.key === 'Escape') {
              setDraft(value)
              setIsOpen(false)
              e.currentTarget.blur()
            }
          }}
          className="w-full min-w-0 bg-transparent py-0.5 text-sm font-bold tabular-nums text-stone-900 outline-none placeholder:font-semibold placeholder:text-stone-400 dark:text-stone-100 dark:placeholder:text-stone-500"
        />

        {clearable && draft && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('')
              setDraft('')
            }}
            aria-label="Sin hora"
            className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-full text-stone-400 hover:bg-subtle hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full z-50 mt-2 w-[188px] animate-scale-in rounded-2xl border border-[#E6E0D5] bg-card p-3 premium-shadow dark:border-white/[0.09]`}
        >
          <div className="mb-2 flex gap-2 text-center text-xs font-semibold text-stone-400 dark:text-stone-500">
            <span className="flex-1">Hora</span>
            <span className="flex-1">Min</span>
          </div>

          <div className="flex gap-2">
            <div className={COLUMN}>
              {HOURS.map((h) => {
                const selected = h === hour
                return (
                  <button
                    key={h}
                    ref={h === scrollTargetHour ? hourRef : undefined}
                    type="button"
                    onClick={() => pickHour(h)}
                    className={`${OPTION} ${
                      selected
                        ? 'bg-brand font-bold text-white shadow-xs'
                        : 'text-stone-800 hover:bg-subtle dark:text-stone-200'
                    }`}
                  >
                    {h}
                  </button>
                )
              })}
            </div>

            <div className={COLUMN}>
              {minuteOptions(minute).map((m) => {
                const selected = m === minute
                return (
                  <button
                    key={m}
                    ref={selected ? minuteRef : undefined}
                    type="button"
                    onClick={() => pickMinute(m)}
                    className={`${OPTION} ${
                      selected
                        ? 'bg-brand font-bold text-white shadow-xs'
                        : 'text-stone-800 hover:bg-subtle dark:text-stone-200'
                    }`}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-[#E6E0D5] pt-3 dark:border-white/[0.07]">
            {clearable && (
              <button
                type="button"
                onClick={() => {
                  onChange('')
                  setDraft('')
                  setIsOpen(false)
                }}
                className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-subtle py-1.5 text-xs font-semibold text-stone-600 transition-colors hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-white/[0.12]"
              >
                <X size={12} /> Sin hora
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl bg-brand py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#A82430] dark:hover:bg-[#C22B38] shadow-xs"
            >
              <Check size={12} /> Listo
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
