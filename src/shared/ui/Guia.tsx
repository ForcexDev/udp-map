import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, X } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────
// Capa guía no bloqueante del tutorial: rodea el control sugerido con un anillo
// suave sin oscurecer el mapa ni impedir tocar el resto de la interfaz.
//
// Va en un portal a `body` y no dentro de la pantalla: cualquier ancestro con
// `transform`, `filter` o `backdrop-filter` (las hojas y el `glass-hud` los
// usan) crea su propio contexto de apilamiento, y dentro de él ningún z-index
// pasa por encima de un modal hermano. Su z-index queda sobre el de los
// diálogos (4610) y bajo el Toast (99999), que no recibe toques.
//
// No sabe nada del mapa. Recibe una lista de objetivos y señala el primero que
// exista y se vea; el resto son respaldo.
// ─────────────────────────────────────────────────────────────────────────────

export interface ObjetivoGuia {
  /** Selector CSS; por convención `[data-guia="…"]`. */
  selector: string
  /** Acción sugerida en corto, mostrada como pista junto al paso («Toca el buscador»). */
  instruccion: string
  /** Título claro y natural del sub-paso (si se omite, usa el título de la etapa). */
  encabezado?: string
  /** Explicación humana y concisa del sub-paso (si se omite, usa el texto de la etapa). */
  detalle?: string
  /** Solo señal visual sin etiqueta «Toca aquí» (salvo que se indique `etiquetaPuntero`). */
  mirar?: boolean
  /** No dibujar anillo sobre el mapa entero (p. ej. al volar o en el cierre). */
  sinAnillo?: boolean
  /** Texto breve opcional en la etiqueta direccional junto al anillo (por defecto «Toca aquí»). */
  etiquetaPuntero?: string
  /** Ubicación de la etiqueta direccional respecto al anillo; `'oculto'` evita tapar etiquetas en formularios/listas. */
  puntero?: 'auto' | 'arriba' | 'abajo' | 'abajo-derecha' | 'derecha' | 'oculto'
  /** Posición preferida de la tarjeta cuando el objetivo vive en una hoja inferior (en móvil despeja la hoja). */
  posicionPreferida?: 'arriba' | 'abajo' | 'arriba-movil'
  /**
   * `false` si no hay que hacer scroll para traerlo a la vista. Un marcador de
   * MapLibre fuera del viewport no se arregla con scrollIntoView: desplazaría
   * el contenedor del mapa, que tiene overflow hidden. Fuera de la vista se
   * salta al siguiente objetivo.
   */
  scroll?: boolean
}

export interface AtajoGuia {
  etiqueta: string
  selector: string
  texto: string
}

interface GuiaProps {
  /** Etapa actual, 0-based. */
  indice: number
  total: number
  titulo: string
  texto: string
  objetivos: ObjetivoGuia[]
  onSalir: () => void
  /** Permite saltar la etapa actual sin quedar trabado si no se quiere ejecutar el gesto. */
  onSaltar?: () => void
  /** Contenido extra al pie de la tarjeta, p. ej. volver a la pantalla real. */
  final?: ReactNode
  /** Partes de la pantalla que se pueden ubicar al cierre sin salir de la práctica. */
  atajos?: AtajoGuia[]
  /**
   * Atributo de los overlays reales que no pueden quedar tapados (avisos de
   * actualización, banners). Mientras exista uno en el DOM la capa se oculta.
   */
  atributoReal?: string
  /** Margen inferior preferido cuando la tarjeta cae abajo (p. ej. sobre la barra de navegación). */
  margenInferior?: number
  /** Informa el espacio superior ocupado por la tarjeta (px) cuando se posiciona arriba. */
  onReservaSuperior?: (px: number) => void
}

/** Aire alrededor del objetivo, para que el anillo no le pise el borde. */
const AIRE = 6
const MARGEN = 12
const DURACION_VIAJE_MS = 260

interface Caja {
  top: number
  left: number
  width: number
  height: number
}

interface Medida {
  oculta: boolean
  /** Índice del objetivo encontrado, o -1. */
  indice: number
  caja: Caja | null
  /**
   * Parte visible de la pantalla. Con el teclado abierto en el teléfono es
   * más baja que `innerHeight` y puede empezar más abajo: la tarjeta tiene
   * que caer ahí, no detrás del teclado.
   */
  vista: { top: number; height: number }
}

function vistaActual(): Medida['vista'] {
  const vv = window.visualViewport
  return vv
    ? { top: Math.round(vv.offsetTop), height: Math.round(vv.height) }
    : { top: 0, height: window.innerHeight }
}

const MEDIDA_VACIA: Medida = {
  oculta: false,
  indice: -1,
  caja: null,
  vista: { top: 0, height: typeof window === 'undefined' ? 0 : window.innerHeight },
}

/** El ancestro que se desplaza de verdad (auto/scroll y con contenido de sobra). */
function ancestroConScroll(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) {
      return p
    }
  }
  return null
}

function suscribirMovimiento(oyente: () => void) {
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  mq?.addEventListener?.('change', oyente)
  return () => mq?.removeEventListener?.('change', oyente)
}

function useMovimientoReducido(): boolean {
  return useSyncExternalStore(
    suscribirMovimiento,
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    () => false,
  )
}

export function Guia({
  indice,
  total,
  titulo,
  texto,
  objetivos,
  onSalir,
  onSaltar,
  final,
  atajos,
  atributoReal = 'data-guia-real',
  margenInferior = MARGEN,
  onReservaSuperior,
}: GuiaProps) {
  const { t } = useTranslation()
  const reducido = useMovimientoReducido()
  const [atajo, setAtajo] = useState<AtajoGuia | null>(null)
  const efectivos: ObjetivoGuia[] = atajo
    ? [{ selector: atajo.selector, instruccion: atajo.etiqueta, detalle: atajo.texto, mirar: true }]
    : objetivos

  const [medida, setMedida] = useState<Medida>(MEDIDA_VACIA)
  const tarjetaRef = useRef<HTMLDivElement>(null)
  const [altoTarjeta, setAltoTarjeta] = useState(0)

  // El loop lee los objetivos de un ref: reiniciarlo en cada render (cada
  // toque cambia la lista) perdería el frame y la memoria del último scroll.
  const objetivosRef = useRef(efectivos)
  const reducidoRef = useRef(reducido)
  useLayoutEffect(() => {
    objetivosRef.current = efectivos
    reducidoRef.current = reducido
  })

  // ── Medición: un frame tras otro ──
  //
  // requestAnimationFrame y no eventos: el objetivo se mueve sin avisar
  // (hojas que suben, el mapa que vuela, marcadores que MapLibre recoloca). Se
  // escribe estado solo si cambian los números redondeados, así que un frame
  // quieto no re-renderiza nada.
  useEffect(() => {
    let frame = 0
    let ultima = ''
    let ultimoScroll: Element | null = null

    const medir = () => {
      const oculta = document.querySelector(`[${atributoReal}]`) !== null
      const lista = objetivosRef.current
      let encontrado = -1
      let rect: DOMRect | null = null

      for (let i = 0; i < lista.length; i += 1) {
        const el = document.querySelector(lista[i].selector)
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        const fuera =
          r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth
        if (fuera && lista[i].scroll === false) continue
        // Estar dentro de la ventana no basta: en una lista con scroll el
        // objetivo puede quedar recortado o fuera del contenedor. Ajustamos una
        // sola vez de golpe (sin smooth, para que el anillo no persiga al texto)
        // y, si sigue fuera del área visible de la lista, no dibujamos el anillo.
        const lienzo = lista[i].scroll !== false ? ancestroConScroll(el) : null
        const marco = lienzo?.getBoundingClientRect() ?? null
        let efectivo = r
        if (lienzo && marco) {
          if (ultimoScroll !== el && (r.top < marco.top || r.bottom > marco.bottom)) {
            ultimoScroll = el
            lienzo.scrollBy({
              top: r.top - marco.top - (marco.height - r.height) / 2,
              behavior: 'auto',
            })
            efectivo = el.getBoundingClientRect()
          }
          if (efectivo.bottom <= marco.top + 4 || efectivo.top >= marco.bottom - 4) {
            continue
          }
          const top = Math.max(efectivo.top, marco.top)
          const bottom = Math.min(efectivo.bottom, marco.bottom)
          efectivo = new DOMRect(efectivo.left, top, efectivo.width, Math.max(0, bottom - top))
        }
        encontrado = i
        rect = efectivo
        break
      }

      const caja: Caja | null = rect
        ? {
            top: Math.round(rect.top - AIRE),
            left: Math.round(rect.left - AIRE),
            width: Math.round(rect.width + AIRE * 2),
            height: Math.round(rect.height + AIRE * 2),
          }
        : null
      const vista = vistaActual()
      const firma =
        `${vista.top}|${vista.height}|` +
        (caja
          ? `${oculta}|${encontrado}|${caja.top}|${caja.left}|${caja.width}|${caja.height}`
          : `${oculta}|-1`)
      if (firma !== ultima) {
        ultima = firma
        setMedida({ oculta, indice: encontrado, caja, vista })
      }
      frame = requestAnimationFrame(medir)
    }

    frame = requestAnimationFrame(medir)
    return () => cancelAnimationFrame(frame)
  }, [atributoReal])

  // ── Alto de la tarjeta, para decidir si va arriba o abajo ──
  useEffect(() => {
    const el = tarjetaRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setAltoTarjeta(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [medida.oculta])

  // ── Viaje entre objetivos ──
  const objetivoActual = medida.indice >= 0 ? efectivos[medida.indice] : undefined
  const claveObjetivo = objetivoActual?.selector ?? null
  const [claveAnterior, setClaveAnterior] = useState(claveObjetivo)
  const [viajando, setViajando] = useState(false)
  if (claveObjetivo !== claveAnterior) {
    setClaveAnterior(claveObjetivo)
    setViajando(claveAnterior !== null && claveObjetivo !== null)
  }
  useEffect(() => {
    if (!viajando) return
    const timer = setTimeout(() => setViajando(false), DURACION_VIAJE_MS)
    return () => clearTimeout(timer)
  }, [viajando])

  // Al avanzar de etapa se limpia el atajo elegido en la tarjeta.
  const [indiceAnterior, setIndiceAnterior] = useState(indice)
  if (indice !== indiceAnterior) {
    setIndiceAnterior(indice)
    setAtajo(null)
  }

  const { caja, vista } = medida
  const objetivoActualVisible = !medida.oculta ? objetivoActual : undefined
  const mirar = objetivoActualVisible?.mirar ?? false
  const sinAnillo = objetivoActualVisible?.sinAnillo ?? false
  const instruccion =
    objetivoActualVisible?.instruccion ?? efectivos[0]?.instruccion ?? t('guide.lookAround', 'Mira')
  const encabezado = atajo ? atajo.etiqueta : (objetivoActualVisible?.encabezado ?? titulo)
  const detalle = atajo ? atajo.texto : (objetivoActualVisible?.detalle ?? texto)
  const esUltima = indice === total - 1

  // Elegir el lado con más aire; sin objetivo visible va abajo despejando el
  // mapa, y en el cierre (sin atajo) se prefiere arriba para dejar visibles el
  // pin, sede, 2D/3D y barra inferior.
  const vw = typeof window === 'undefined' ? 390 : window.innerWidth
  const alto = altoTarjeta || 168
  let posicion: 'arriba' | 'abajo' = 'abajo'
  const espacioArriba = caja ? caja.top - vista.top : 0
  const espacioAbajo = caja ? vista.top + vista.height - (caja.top + caja.height) : 0
  const prefPosicion = objetivoActualVisible?.posicionPreferida
  if (caja) {
    const necesita = alto + MARGEN * 2
    if (prefPosicion === 'arriba' || (prefPosicion === 'arriba-movil' && vw < 640)) {
      posicion = 'arriba'
    } else if (prefPosicion === 'abajo') {
      posicion = 'abajo'
    } else if (esUltima && !atajo && espacioArriba >= necesita) {
      posicion = 'arriba'
    } else if (sinAnillo) {
      posicion = esUltima ? 'arriba' : 'abajo'
    } else {
      posicion = espacioArriba >= espacioAbajo ? 'arriba' : 'abajo'
    }
  } else if (esUltima) {
    posicion = 'arriba'
  }

  // Notificamos la reserva real cuando la tarjeta va arriba para que hojas o
  // formularios móviles nunca suban por debajo de ella en pantallas bajas.
  useEffect(() => {
    if (!onReservaSuperior) return
    onReservaSuperior(
      !medida.oculta && posicion === 'arriba' && altoTarjeta > 0
        ? MARGEN + altoTarjeta + MARGEN
        : 0,
    )
  }, [onReservaSuperior, medida.oculta, posicion, altoTarjeta])

  if (medida.oculta) return null

  const margenAbajo =
    posicion === 'abajo' && caja && !sinAnillo
      ? Math.min(margenInferior, Math.max(MARGEN, espacioAbajo - alto - MARGEN))
      : margenInferior

  const tarjetaTop =
    posicion === 'arriba' ? vista.top + MARGEN : vista.top + vista.height - alto - margenAbajo
  const tarjetaBottom = tarjetaTop + alto

  // Etiqueta direccional con flecha hacia el objetivo, garantizando que nunca
  // se salga del viewport ni pise la tarjeta.
  const prefPuntero = objetivoActual?.puntero ?? 'auto'
  const etiquetaPuntero = objetivoActual?.etiquetaPuntero
  const puedePuntero = Boolean(
    caja &&
      (!mirar || etiquetaPuntero) &&
      !sinAnillo &&
      prefPuntero !== 'oculto' &&
      caja.height < vista.height * 0.45,
  )

  let ladoPuntero: 'arriba' | 'abajo' | 'derecha' =
    prefPuntero === 'arriba' || prefPuntero === 'abajo' || prefPuntero === 'derecha'
      ? prefPuntero
      : prefPuntero === 'abajo-derecha'
        ? 'abajo'
        : posicion === 'arriba'
          ? 'arriba'
          : 'abajo'

  if (puedePuntero && caja && ladoPuntero === 'derecha' && caja.left + caja.width + 92 > vw) {
    ladoPuntero = espacioAbajo >= espacioArriba ? 'abajo' : 'arriba'
  }

  const estiloPuntero = (() => {
    if (!puedePuntero || !caja) return null
    const H = 26
    const GAP = 10
    if (ladoPuntero === 'derecha') {
      const top = Math.max(
        vista.top + MARGEN + H / 2,
        Math.min(vista.top + vista.height - MARGEN - H / 2, caja.top + caja.height / 2),
      )
      const pTop = top - H / 2
      if (pTop < tarjetaBottom + 4 && pTop + H > tarjetaTop - 4) return null
      return {
        top,
        left: caja.left + caja.width + GAP,
        transform: 'translateY(-50%)',
      }
    }

    const baseX =
      prefPuntero === 'abajo-derecha' ? caja.left + caja.width - 52 : caja.left + caja.width / 2
    const left = Math.max(52, Math.min(vw - 52, baseX))
    const top = ladoPuntero === 'arriba' ? caja.top - H - GAP : caja.top + caja.height + GAP

    if (top < vista.top + 4 || top + H > vista.top + vista.height - 4) return null
    if (top < tarjetaBottom + 4 && top + H > tarjetaTop - 4) return null

    return {
      top,
      left,
      transform: 'translateX(-50%)',
    }
  })()

  const transicion =
    viajando && !reducido
      ? `top ${DURACION_VIAJE_MS}ms ease, left ${DURACION_VIAJE_MS}ms ease, width ${DURACION_VIAJE_MS}ms ease, height ${DURACION_VIAJE_MS}ms ease`
      : 'none'

  return createPortal(
    <div className="guia fixed inset-0 z-[5000]" style={{ pointerEvents: 'none' }}>
      {/* Anillo suave sobre el control sugerido: sin velo oscuro ni bloqueadores. */}
      {caja && !sinAnillo && (
        <div
          data-guia-hueco
          aria-hidden
          className="fixed rounded-[18px]"
          style={{
            top: caja.top,
            left: caja.left,
            width: caja.width,
            height: caja.height,
            pointerEvents: 'none',
            transition: transicion,
          }}
        >
          <div className="guia-latido absolute inset-0 rounded-[18px] border-2 border-[var(--guia-red)]" />
        </div>
      )}

      {estiloPuntero && (
        <div
          key={claveObjetivo}
          data-guia-puntero
          data-lado={ladoPuntero}
          aria-hidden
          className="guia-beacon fixed flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap"
          style={{
            ...estiloPuntero,
            pointerEvents: 'none',
            transition: transicion,
          }}
        >
          {etiquetaPuntero ?? t('guide.tapHere', 'Toca aquí')}
        </div>
      )}

      {/* ── Tarjeta guía flotante (mismo lenguaje editorial que la bienvenida) ── */}
      <div
        ref={tarjetaRef}
        role="region"
        aria-label={encabezado}
        data-guia-tarjeta
        data-posicion={posicion}
        className="guia-card fixed inset-x-3 mx-auto max-w-md rounded-[24px] border px-4 py-3.5 sm:px-5 sm:py-4"
        style={{
          pointerEvents: 'auto',
          top:
            posicion === 'arriba'
              ? `calc(${vista.top + MARGEN}px + env(safe-area-inset-top, 0px))`
              : `calc(${vista.top + vista.height - alto - margenAbajo}px - env(safe-area-inset-bottom, 0px))`,
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div
            className="flex items-center gap-2"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={indice + 1}
          >
            <div className="flex items-center gap-1.5" aria-hidden>
              {Array.from({ length: total }, (_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                    i === indice
                      ? 'w-5 bg-[var(--guia-red)]'
                      : i < indice
                        ? 'w-1.5 bg-[var(--guia-ink)]'
                        : 'w-1.5 bg-[var(--guia-shade)]'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--guia-muted)]">
              {t('guide.stepShort', '{{n}} / {{total}}', { n: indice + 1, total })}
            </span>
          </div>

          <button
            type="button"
            onClick={onSalir}
            data-guia-salir
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-[var(--guia-muted)] transition-colors hover:text-[var(--guia-ink)]"
          >
            <X size={13} aria-hidden />
            {t('guide.exit', 'Salir')}
          </button>
        </div>

        <h2
          key={encabezado}
          aria-live="polite"
          className="guia-entra mt-2.5 text-[1.0625rem] font-semibold leading-snug tracking-[-0.025em] text-[var(--guia-ink)]"
        >
          {encabezado}
        </h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--guia-muted)]">{detalle}</p>

        {/* Pista de acción sugerida + opción de omitir el paso sin trabarse. */}
        {!esUltima && !atajo && (
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--guia-shade)] pt-2.5">
            <span
              data-guia-instruccion
              className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[var(--guia-ink)]"
            >
              <span
                aria-hidden
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--guia-red)]"
              />
              <span className="truncate">{instruccion}</span>
            </span>

            {onSaltar && (
              <button
                type="button"
                data-guia-saltar
                onClick={onSaltar}
                className="flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--guia-muted)] transition-colors hover:text-[var(--guia-ink)]"
              >
                {t('guide.skipStep', 'Omitir paso')}
                <ArrowRight size={13} aria-hidden />
              </button>
            )}
          </div>
        )}

        {/* Atajos interactivos al cierre: destacan cada control real sin bloquearlo. */}
        {atajos && atajos.length > 0 && esUltima && (
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--guia-shade)] pt-3">
            <span className="text-[11px] font-semibold text-[var(--guia-muted)]">
              {t('guide.discover', 'Conoce:')}
            </span>
            {atajos.map((a) => (
              <button
                key={a.selector}
                type="button"
                aria-pressed={atajo?.selector === a.selector}
                onClick={() => setAtajo(atajo?.selector === a.selector ? null : a)}
                className={`ui-press cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
                  atajo?.selector === a.selector
                    ? 'bg-[var(--guia-ink)] text-[var(--guia-paper)]'
                    : 'bg-[var(--guia-shade)]/70 text-[var(--guia-ink)]'
                }`}
              >
                {a.etiqueta}
              </button>
            ))}
            {atajo && (
              <button
                type="button"
                onClick={() => setAtajo(null)}
                className="ml-auto cursor-pointer text-[11.5px] font-semibold text-[var(--guia-red)]"
              >
                {t('guide.back', 'Volver')}
              </button>
            )}
          </div>
        )}

        {esUltima && final && <div className="mt-3.5">{final}</div>}
      </div>
    </div>,
    document.body,
  )
}
