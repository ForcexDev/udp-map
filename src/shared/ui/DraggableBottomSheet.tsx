import { useEffect, useState, useRef } from 'react'
import type { ReactNode, Ref } from 'react'
import { SheetStateContext } from './sheetState'

/** De más escondido a más abierto. El orden IMPORTA: arrastrar mueve un paso. */
type SheetStop = 'peek' | 'compact' | 'expanded'

interface DraggableBottomSheetProps {
  children: ReactNode
  isOpen: boolean
  onClose: () => void
  className?: string
  ariaLabel?: string
  /** Fracción opcional del alto disponible para un tercer punto de anclaje bajo. */
  peekRatio?: number
  /** Punto inicial opcional (por defecto `expanded` en escritorio y `compact` en móvil). */
  initialStop?: SheetStop
  /** Espacio mínimo libre arriba de la hoja (por defecto 72 px). */
  topOffset?: number
  /** Si es `false`, arrastrar hacia abajo asienta en el punto más bajo sin cerrar. */
  dismissible?: boolean
  /** Ref opcional al contenedor visible de la hoja para medir su altura real. */
  sheetRef?: Ref<HTMLDivElement>
}

export function DraggableBottomSheet({
  children,
  isOpen,
  onClose,
  className = '',
  ariaLabel,
  peekRatio,
  initialStop,
  topOffset = 72,
  dismissible = true,
  sheetRef,
}: DraggableBottomSheetProps) {
  const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 640 : false
  const [stop, setStop] = useState<SheetStop>(initialStop ?? (isDesktop ? 'expanded' : 'compact'))
  // Desplazamiento del dedo mientras arrastra; `null` cuando no hay arrastre.
  // Durante el arrastre la transición CSS se apaga para que la hoja siga al dedo.
  const [dragOffset, setDragOffset] = useState<number | null>(null)
  const dragRef = useRef<{ startY: number; samples: { y: number; t: number }[] } | null>(null)
  // La hoja monta escondida y sube al siguiente frame: sin ese frame intermedio
  // el navegador no ve el cambio de posición y no anima la entrada.
  const [entered, setEntered] = useState(false)

  // Get the parent container's height instead of window to avoid bottom nav bar overlap,
  // but use window.innerHeight as an initial fallback to prevent full-screen flash on first render.
  const [maxSheetHeight, setMaxSheetHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight - topOffset : 0,
  )
  const [compactSheetHeight, setCompactSheetHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight * 0.35 : 0,
  )
  const [peekSheetHeight, setPeekSheetHeight] = useState(() =>
    typeof window !== 'undefined' && peekRatio ? window.innerHeight * peekRatio : 0,
  )
  const containerRef = useRef<HTMLElement>(null)

  const [sheetHeight, setSheetHeight] = useState(0)
  const innerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updateDimensions = () => {
      // Saltar ancestros sin caja propia (p. ej. `display: contents` con clientHeight === 0).
      let el = containerRef.current?.parentElement ?? null
      while (el && el.clientHeight === 0) el = el.parentElement
      const h = el && el.clientHeight > 0 ? el.clientHeight : window.innerHeight
      setMaxSheetHeight(Math.max(180, h - topOffset))
      setCompactSheetHeight(h * 0.36)
      if (peekRatio) setPeekSheetHeight(h * peekRatio)
    }

    updateDimensions()

    const parentObserver = new ResizeObserver(updateDimensions)
    let obsTarget = containerRef.current?.parentElement ?? null
    while (obsTarget && obsTarget.clientHeight === 0) obsTarget = obsTarget.parentElement
    if (obsTarget) parentObserver.observe(obsTarget)
    window.addEventListener('resize', updateDimensions)

    return () => {
      parentObserver.disconnect()
      window.removeEventListener('resize', updateDimensions)
    }
  }, [peekRatio, topOffset])

  // Measure the actual height of the sheet to avoid empty space
  useEffect(() => {
    const el = innerRef.current
    if (!el) return
    const sync = () => {
      const h = el.getBoundingClientRect().height
      if (h > 0) setSheetHeight(h)
    }
    sync()
    const sheetObserver = new ResizeObserver((entries) => {
      const h = entries[0].borderBoxSize?.[0]?.blockSize || entries[0].contentRect.height
      if (h > 0) setSheetHeight(h)
    })
    sheetObserver.observe(el)
    return () => sheetObserver.disconnect()
  }, [])

  // Sincronizar `stop` si el padre cambia `initialStop` (ej. cambio entre ruta y handoff externo).
  useEffect(() => {
    if (initialStop) setStop(initialStop)
  }, [initialStop])

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const expandedY = 0
  const measured = sheetHeight || maxSheetHeight
  const compactY = Math.max(0, measured - compactSheetHeight)
  const peekY = Math.max(0, measured - peekSheetHeight)

  const stops: SheetStop[] = peekRatio ? ['peek', 'compact', 'expanded'] : ['compact', 'expanded']
  const yOf: Record<SheetStop, number> = { peek: peekY, compact: compactY, expanded: expandedY }
  const isExpanded = stop === 'expanded'
  const isPeek = stop === 'peek'

  /** Un paso hacia arriba o hacia abajo. Desde el más bajo, hacia abajo, cierra salvo si `!dismissible`. */
  const step = (direction: 1 | -1) => {
    const index = stops.indexOf(stop)
    const next = index + direction
    if (next < 0) {
      if (dismissible) onClose()
      else setStop(stops[0])
      return
    }
    setStop(stops[Math.min(next, stops.length - 1)])
  }

  const VELOCITY_THRESHOLD = 180 // px/s
  const OFFSET_THRESHOLD = 56 // px

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startY: e.clientY, samples: [{ y: e.clientY, t: e.timeStamp }] }
    setDragOffset(0)
  }

  const handleBodyDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    // Cuando la hoja está plegada en móvil, permitir arrastrar desde cualquier
    // zona libre del cuerpo (sin interferir con botones, enlaces o inputs).
    if (isExpanded || isDesktop) {
      e.stopPropagation()
      return
    }
    const target = e.target as HTMLElement | null
    if (target?.closest('button, a, input, select, textarea, [role="button"]')) return
    handleDragStart(e)
  }

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    drag.samples.push({ y: e.clientY, t: e.timeStamp })
    // Solo los últimos ~100 ms cuentan para la velocidad del gesto.
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0].t > 100) drag.samples.shift()
    setDragOffset(e.clientY - drag.startY)
  }

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    setDragOffset(null)
    const offset = e.clientY - drag.startY
    const first = drag.samples[0]
    const dt = (e.timeStamp - first.t) / 1000
    const velocity = dt > 0 ? (e.clientY - first.y) / dt : 0

    if (velocity > VELOCITY_THRESHOLD || offset > OFFSET_THRESHOLD) {
      step(-1)
    } else if (velocity < -VELOCITY_THRESHOLD || offset < -OFFSET_THRESHOLD) {
      step(1)
    }
    // Un arrastre que no llega al umbral no cambia de punto: la hoja vuelve
    // sola al que estaba. Antes se decidía por el signo del desplazamiento, y
    // un roce de dos píxeles al scrollear la plegaba.
  }

  const hiddenY = measured + 100
  // Usar siempre `yOf[stop]` una vez montado: empujar con un fallback fijo de
  // 500–600 px dejaba tarjetas bajas completamente fuera del viewport móvil.
  const restY = !isOpen || !entered ? hiddenY : yOf[stop]
  let y = restY
  if (dragOffset !== null) {
    y = restY + dragOffset
    // Por encima del expandido cede poco, como un tope elástico.
    if (y < expandedY) y = expandedY + (y - expandedY) * 0.15
    // Si no se puede descartar arrastrando, también frena elásticamente bajo el punto mínimo.
    const floorY = yOf[stops[0]]
    if (!dismissible && y > floorY) y = floorY + (y - floorY) * 0.15
  }

  const assignInnerRef = (node: HTMLDivElement | null) => {
    innerRef.current = node
    if (!sheetRef) return
    if (typeof sheetRef === 'function') sheetRef(node)
    else (sheetRef as { current: HTMLDivElement | null }).current = node
  }

  return (
    <aside
      ref={containerRef}
      aria-label={ariaLabel}
      aria-hidden={!isOpen || undefined}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[400px] ${className}`}
      style={{
        height: 'auto',
        transform: `translateY(${y}px)`,
        transition: dragOffset === null ? 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)' : 'none',
        maxHeight: maxSheetHeight || '100%',
        // `pan-x` y no `none`. Con `none` el navegador desactiva TODO gesto
        // táctil dentro de la hoja, y eso se llevaba por delante el
        // desplazamiento horizontal de los chips de edificio: en el teléfono no
        // había forma de llegar al último. `touch-action` de un ancestro no se
        // puede reactivar desde dentro —se aplica la intersección—, así que
        // tiene que aflojarse aquí.
        //
        // Sigue bloqueando el gesto VERTICAL, que es lo que se quería evitar:
        // que arrastrar la hoja plegada mueva la página por detrás.
        touchAction: !isExpanded ? 'pan-x' : 'auto',
      }}
    >
      <div
        ref={assignInnerRef}
        className="pointer-events-auto w-full flex flex-col rounded-t-[32px] border-t border-warm bg-sheet shadow-[0_-14px_38px_rgba(28,25,23,0.10)] sm:rounded-[32px] sm:border overflow-hidden max-h-full"
      >
        {/* Drag Handle */}
        <div
          className="w-full flex justify-center pt-3 pb-3 flex-shrink-0 cursor-grab active:cursor-grabbing touch-none"
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
        >
          <div className="w-12 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700 pointer-events-none" />
        </div>

        {/* Content wrapper */}
        <div
          className={`flex-1 no-scrollbar ${!isExpanded && !isDesktop ? 'overflow-hidden touch-pan-x' : 'overflow-y-auto overscroll-contain'}`}
          onPointerDown={handleBodyDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
        >
          <SheetStateContext.Provider
            value={{ isExpanded, isPeek, isDesktop, expand: () => setStop('expanded') }}
          >
            {children}
          </SheetStateContext.Provider>
        </div>
      </div>
    </aside>
  )
}
