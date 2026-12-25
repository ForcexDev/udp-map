import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────
// Capa de foco de un tutorial: oscurece la pantalla, deja un hueco sobre el
// control que toca usar y bloquea todo lo demás.
//
// Va en un portal a `body` y no dentro de la pantalla: cualquier ancestro con
// `transform`, `filter` o `backdrop-filter` (las hojas y el `glass-hud` los
// usan) crea su propio contexto de apilamiento, y dentro de él ningún z-index
// pasa por encima de un modal hermano. Su z-index queda sobre el de los
// diálogos (4610) y bajo el Toast (99999), que no recibe toques.
//
// No sabe nada del mapa. Recibe una lista de objetivos y destaca el primero
// que exista y se vea; el resto son respaldo. Así, si el botón que se busca
// está deshabilitado o todavía no montó, se destaca lo que lo resuelve.
// ─────────────────────────────────────────────────────────────────────────────

export interface ObjetivoGuia {
  /** Selector CSS; por convención `[data-guia="…"]`. */
  selector: string
  /** Qué tocar ahora, corto: «Toca + para publicar». */
  instruccion: string
  /** Explicación breve de 1 línea para este sub-paso (reemplaza al texto general de la etapa). */
  detalle?: string
  /** Solo se mira: sin poder tocarlo. */
  mirar?: boolean
  /** No oscurecer el resto del mapa (útil mientras el mapa vuela o al mostrar el resultado). */
  sinOscurecer?: boolean
  /** Ubicación de la etiqueta «Toca aquí» respecto al hueco; `'oculto'` evita tapar etiquetas en formularios densos. */
  puntero?: 'auto' | 'arriba' | 'abajo' | 'abajo-derecha' | 'derecha' | 'oculto'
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
  /** Contenido extra al pie de la tarjeta, p. ej. volver a la pantalla real. */
  final?: ReactNode
  /** Partes de la pantalla que se pueden conocer sin salir del flujo. */
  atajos?: AtajoGuia[]
  /**
   * Atributo de los overlays reales que no pueden quedar tapados (avisos de
   * actualización, banners). Mientras exista uno en el DOM la capa se oculta.
   */
  atributoReal?: string
  /** Margen inferior preferido cuando la tarjeta cae abajo (p. ej. sobre la barra de navegación). */
  margenInferior?: number
}

/** Aire alrededor del objetivo, para que el borde no le pise el contenido. */
const AIRE = 8
const MARGEN = 12
const DURACION_VIAJE_MS = 300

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
  final,
  atajos,
  atributoReal = 'data-guia-real',
  margenInferior = MARGEN,
}: GuiaProps) {
  const { t } = useTranslation()
  const reducido = useMovimientoReducido()
  const [atajo, setAtajo] = useState<AtajoGuia | null>(null)
  const efectivos: ObjetivoGuia[] = atajo
    ? [{ selector: atajo.selector, instruccion: atajo.texto, mirar: true }]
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
        // Estar dentro de la ventana no basta: en una lista con scroll (los
        // resultados del buscador) el objetivo puede quedar recortado, y el
        // hueco caería sobre el mapa sin nada que tocar.
        //
        // Solo si de verdad hay algo que se desplace. Un botón fuera de la
        // vista casi siempre es una hoja que todavía está subiendo; ahí el
        // hueco espera a que la hoja llegue.
        //
        // Una sola vez por elemento: si la persona hace scroll de vuelta, no
        // se le pelea el gesto; si la lista se cierra y se reabre, es un
        // elemento nuevo y se vuelve a traer.
        if (lista[i].scroll !== false && ultimoScroll !== el) {
          const lienzo = ancestroConScroll(el)
          const marco = lienzo?.getBoundingClientRect()
          if (lienzo && marco && (r.top < marco.top || r.bottom > marco.bottom)) {
            ultimoScroll = el
            // `scrollBy` y no `scrollIntoView`: este último desplazaba además
            // el contenedor `overflow: hidden` del mapa y lo dejaba corrido.
            lienzo.scrollBy({
              top: r.top - marco.top - (marco.height - r.height) / 2,
              behavior: reducidoRef.current ? 'auto' : 'smooth',
            })
          }
        }
        encontrado = i
        rect = r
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
  //
  // La transición de top/left/width/height se activa solo al cambiar de
  // objetivo. Activa siempre, el hueco iría 300 ms por detrás de una hoja que
  // sube o de un scroll, que se ve como un fantasma persiguiendo al botón.
  const objetivoActual = medida.indice >= 0 ? efectivos[medida.indice] : undefined
  const claveObjetivo = objetivoActual?.selector ?? null
  const [claveAnterior, setClaveAnterior] = useState(claveObjetivo)
  const [viajando, setViajando] = useState(false)
  if (claveObjetivo !== claveAnterior) {
    // Estado derivado durante el render: React descarta este render y repite
    // con el valor nuevo, sin el pasada extra que haría un efecto.
    setClaveAnterior(claveObjetivo)
    setViajando(claveAnterior !== null && claveObjetivo !== null)
  }
  useEffect(() => {
    if (!viajando) return
    const timer = setTimeout(() => setViajando(false), DURACION_VIAJE_MS)
    return () => clearTimeout(timer)
  }, [viajando])

  // Al avanzar de etapa se abandona el atajo: lo que se estaba conociendo ya
  // no es lo que hay que hacer.
  const [indiceAnterior, setIndiceAnterior] = useState(indice)
  if (indice !== indiceAnterior) {
    setIndiceAnterior(indice)
    setAtajo(null)
  }

  const sacudir = () => {
    const el = tarjetaRef.current
    if (!el || reducido || typeof el.animate !== 'function') return
    el.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-8px)' },
        { transform: 'translateX(8px)' },
        { transform: 'translateX(-5px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 360, easing: 'ease-in-out' },
    )
  }

  if (medida.oculta) return null

  const { caja } = medida
  const mirar = objetivoActual?.mirar ?? false
  const sinOscurecer = objetivoActual?.sinOscurecer ?? false
  const instruccion =
    objetivoActual?.instruccion ?? efectivos[0]?.instruccion ?? t('guide.lookAround', 'Mira')
  const detalle = objetivoActual?.detalle ?? texto

  const esUltima = indice === total - 1

  // Elegir el lado con más aire; en la última etapa (sin atajo activo) se
  // prefiere arriba si cabe para dejar visibles el pin, sede, 2D/3D y barra.
  const alto = altoTarjeta || 156
  let posicion: 'arriba' | 'abajo' | 'centro' = 'centro'
  const { vista } = medida
  const espacioArriba = caja ? caja.top - vista.top : 0
  const espacioAbajo = caja ? vista.top + vista.height - (caja.top + caja.height) : 0
  if (caja) {
    const necesita = alto + MARGEN * 2
    if (esUltima && !atajo && espacioArriba >= necesita) {
      posicion = 'arriba'
    } else {
      posicion = espacioArriba >= espacioAbajo ? 'arriba' : 'abajo'
    }
  }

  const margenAbajo =
    posicion === 'abajo' && caja
      ? Math.min(margenInferior, Math.max(MARGEN, espacioAbajo - alto - MARGEN))
      : margenInferior

  const tarjetaTop =
    posicion === 'arriba'
      ? vista.top + MARGEN
      : posicion === 'abajo'
        ? vista.top + vista.height - alto - margenAbajo
        : vista.top + Math.max(MARGEN, (vista.height - alto) / 2)
  const tarjetaBottom = tarjetaTop + alto

  // Etiqueta direccional «Toca aquí» con flecha hacia el hueco, garantizando
  // que nunca se salga del viewport ni se solape con la tarjeta.
  const vw = typeof window === 'undefined' ? 390 : window.innerWidth
  const prefPuntero = objetivoActual?.puntero ?? 'auto'
  const puedePuntero = Boolean(
    caja &&
      !mirar &&
      !sinOscurecer &&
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
      prefPuntero === 'abajo-derecha'
        ? caja.left + caja.width - 52
        : caja.left + caja.width / 2
    const left = Math.max(52, Math.min(vw - 52, baseX))
    const top =
      ladoPuntero === 'arriba'
        ? caja.top - H - GAP
        : caja.top + caja.height + GAP

    // No permitir que salga de la pantalla ni que pise la tarjeta.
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

  const bloquear = (e: React.PointerEvent | React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'pointerdown') sacudir()
  }
  const bloqueador = (estilo: React.CSSProperties, nombre: string) => (
    <div
      key={nombre}
      data-guia-bloqueo={nombre}
      aria-hidden
      className="fixed"
      style={{ ...estilo, pointerEvents: 'auto', transition: transicion }}
      onPointerDown={bloquear}
      onClick={bloquear}
    />
  )

  return createPortal(
    <div className="guia fixed inset-0 z-[5000]" style={{ pointerEvents: 'none' }}>
      {caja ? (
        <>
          {/* Hueco: velo suave (28 % claro / 44 % oscuro), o ninguno si sinOscurecer. */}
          <div
            data-guia-hueco
            className="fixed rounded-[18px]"
            style={{
              top: caja.top,
              left: caja.left,
              width: caja.width,
              height: caja.height,
              boxShadow: sinOscurecer ? 'none' : '0 0 0 200vmax var(--guia-veil)',
              pointerEvents: 'none',
              transition: transicion,
            }}
          >
            {!sinOscurecer && (
              <div className="guia-latido absolute inset-0 rounded-[18px] border-2 border-[var(--guia-red)]" />
            )}
          </div>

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
              {t('guide.tapHere', 'Toca aquí')}
            </div>
          )}

          {/* Cuatro bloqueadores alrededor: solo el hueco recibe toques. */}
          {bloqueador({ top: 0, left: 0, right: 0, height: Math.max(0, caja.top) }, 'arriba')}
          {bloqueador({ top: caja.top + caja.height, left: 0, right: 0, bottom: 0 }, 'abajo')}
          {bloqueador(
            { top: caja.top, left: 0, width: Math.max(0, caja.left), height: caja.height },
            'izquierda',
          )}
          {bloqueador(
            { top: caja.top, left: caja.left + caja.width, right: 0, height: caja.height },
            'derecha',
          )}
          {/* Lo que solo se mira tampoco se toca. */}
          {mirar &&
            bloqueador(
              { top: caja.top, left: caja.left, width: caja.width, height: caja.height },
              'mirar',
            )}
        </>
      ) : (
        <div
          data-guia-bloqueo="todo"
          aria-hidden
          className="fixed inset-0"
          style={{ pointerEvents: 'auto' }}
          onPointerDown={bloquear}
          onClick={bloquear}
        />
      )}

      {/* ── Tarjeta editorial plana (mismo lenguaje que la bienvenida) ── */}
      <div
        ref={tarjetaRef}
        role="dialog"
        aria-label={atajo ? atajo.etiqueta : titulo}
        data-guia-tarjeta
        data-posicion={posicion}
        className="guia-card fixed inset-x-3 mx-auto max-w-md rounded-[24px] border px-5 py-4"
        style={{
          pointerEvents: 'auto',
          // Todo en `top` y relativo a la vista visible: con `bottom` la
          // tarjeta quedaba anclada al borde del layout, debajo del teclado.
          top:
            posicion === 'arriba'
              ? `calc(${vista.top + MARGEN}px + env(safe-area-inset-top, 0px))`
              : posicion === 'abajo'
                ? `calc(${vista.top + vista.height - alto - margenAbajo}px - env(safe-area-inset-bottom, 0px))`
                : vista.top + Math.max(MARGEN, (vista.height - alto) / 2),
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
          key={atajo ? atajo.etiqueta : instruccion}
          aria-live="polite"
          data-guia-instruccion
          className="guia-entra mt-3 text-[1.125rem] font-semibold leading-snug tracking-[-0.025em] text-[var(--guia-ink)]"
        >
          {atajo ? atajo.etiqueta : instruccion}
        </h2>
        <p className="mt-1 max-w-[44ch] text-[13.5px] leading-relaxed text-[var(--guia-muted)]">
          {atajo ? atajo.texto : detalle}
        </p>

        {/* Los atajos «Conoce:» se muestran al final para no distraer a mitad de los pasos. */}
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
                {esUltima ? t('guide.back', 'Volver') : t('guide.continue', 'Seguir')}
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
