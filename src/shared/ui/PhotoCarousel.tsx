import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────
// El carrusel de fotos, con su visor a pantalla completa.
//
// Estaba escrito dentro de `PinDetail` y ahora lo comparten la ficha de pin y
// la de facultad. Aparte del reúso, la extracción arregla dos cosas que solo se
// notan al haber dos en pantalla:
//
//   • El contenedor de scroll se buscaba por `getElementById('pin-photos-
//     scroll')`. Con dos carruseles montados, las flechas del segundo movían
//     el primero. Ahora es un ref.
//   • El visor a pantalla completa vivía suelto en `PinDetail`; aquí viaja con
//     el carrusel, así que quien lo use lo tiene sin cablear nada.
//
// El visor va por PORTAL a `document.body`, y eso no es opcional. Los dos sitios
// que usan el carrusel lo montan dentro de `DraggableBottomSheet`, que es un
// `motion.aside` con `transform` para animarse. Un ancestro con `transform` se
// convierte en el bloque contenedor de los `position: fixed` que lleva dentro,
// así que un `fixed inset-0` se ancla a la HOJA y no a la ventana: el visor
// salía recortado dentro del panel en vez de a pantalla completa. En
// `PinDetail` no se notaba porque allí el visor era hermano de la hoja, no hijo.
// ─────────────────────────────────────────────────────────────────────────────

export interface CarouselPhoto {
  id: string
  url: string
}

interface PhotoCarouselProps {
  photos: CarouselPhoto[]
  /** Alto del carrusel. Por defecto el de la ficha de pin. */
  className?: string
  /** Esquina superior derecha, para acciones del dueño del contenido. */
  action?: React.ReactNode
}

export function PhotoCarousel({
  photos,
  className = 'h-[220px] sm:h-[260px]',
  action,
}: PhotoCarouselProps) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const lightboxRef = useRef<HTMLDivElement>(null)
  const initialLightboxIndexRef = useRef(0)

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false)
    // Sincroniza el carrusel de la ficha con la foto donde quedó quien deslizó.
    const el = scrollRef.current
    if (el && el.clientWidth > 0) {
      el.scrollLeft = lightboxIndex * el.clientWidth
      setIndex(lightboxIndex)
    }
  }, [lightboxIndex])

  const goToLightboxPhoto = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(photos.length - 1, nextIndex))
      setLightboxIndex(clamped)
      const el = lightboxRef.current
      if (el && el.clientWidth > 0) {
        el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' })
      }
    },
    [photos.length],
  )

  // Al abrir el visor, posiciona inmediatamente en la foto tocada sin salto animado.
  useEffect(() => {
    if (!lightboxOpen) return
    const el = lightboxRef.current
    if (el && el.clientWidth > 0) {
      el.scrollLeft = initialLightboxIndexRef.current * el.clientWidth
    }
  }, [lightboxOpen])

  // Atajos de teclado en pantalla completa: Escape cierra, flechas navegan.
  useEffect(() => {
    if (!lightboxOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeLightbox()
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        e.preventDefault()
        goToLightboxPhoto(lightboxIndex - 1)
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        e.preventDefault()
        goToLightboxPhoto(lightboxIndex + 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightboxOpen, lightboxIndex, photos.length, closeLightbox, goToLightboxPhoto])

  if (photos.length === 0) return null

  const scrollBy = (delta: number) =>
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' })

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (el.clientWidth === 0) return
    setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }

  const onLightboxScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (el.clientWidth === 0) return
    const next = Math.max(
      0,
      Math.min(photos.length - 1, Math.round(el.scrollLeft / el.clientWidth)),
    )
    setLightboxIndex(next)
  }

  const openLightboxAt = (i: number) => {
    initialLightboxIndexRef.current = i
    setLightboxIndex(i)
    setLightboxOpen(true)
  }

  return (
    <>
      <div className={`group relative overflow-hidden rounded-xl ${className}`}>
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                scrollBy(-250)
              }}
              className="absolute left-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-black/50 p-2 text-white opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 sm:block cursor-pointer"
              aria-label={t('pin.prevPhoto', 'Foto anterior')}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                scrollBy(250)
              }}
              className="absolute right-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-black/50 p-2 text-white opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 sm:block cursor-pointer"
              aria-label={t('pin.nextPhoto', 'Foto siguiente')}
            >
              <ChevronRight size={20} />
            </button>

            <div className="absolute right-3 top-3 z-10 rounded-full bg-black/50 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-white backdrop-blur-md">
              {index + 1} / {photos.length}
            </div>

            <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5">
              {photos.map((ph, i) => (
                <span
                  key={ph.id}
                  className={`h-1.5 rounded-full transition-all ${
                    i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60'
                  }`}
                />
              ))}
            </div>
          </>
        )}

        {action && <div className="absolute left-3 top-3 z-10">{action}</div>}

        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto bg-neutral-100 dark:bg-neutral-900"
        >
          {photos.map((ph, i) => (
            <img
              key={ph.id}
              src={ph.url}
              alt=""
              // La primera se pide ya: es la que está a la vista al abrir la
              // ficha, y con `lazy` el navegador la deja para después y se veía
              // el hueco gris un instante. Las demás están fuera de pantalla
              // hasta que alguien desliza, así que ahí sí conviene aplazarlas.
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchPriority={i === 0 ? 'high' : 'auto'}
              decoding="async"
              onClick={() => openLightboxAt(i)}
              className="h-full w-full flex-none shrink-0 cursor-pointer snap-center object-cover"
            />
          ))}
        </div>
      </div>

      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[4000] flex items-center justify-center bg-black/92 backdrop-blur-xs"
            onClick={closeLightbox}
            role="dialog"
            aria-modal="true"
            aria-label={t('pin.photos', 'Fotos')}
          >
            {photos.length > 1 && (
              <div className="pointer-events-none absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-20 rounded-full bg-white/12 px-3 py-1.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                {lightboxIndex + 1} / {photos.length}
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                closeLightbox()
              }}
              aria-label={t('common.close', 'Cerrar')}
              className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-colors hover:bg-white/20"
            >
              <X size={22} />
            </button>

            {photos.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={lightboxIndex === 0}
                  onClick={(e) => {
                    e.stopPropagation()
                    goToLightboxPhoto(lightboxIndex - 1)
                  }}
                  aria-label={t('pin.prevPhoto', 'Foto anterior')}
                  className="absolute left-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-all hover:bg-white/20 disabled:pointer-events-none disabled:opacity-25 sm:flex"
                >
                  <ChevronLeft size={24} />
                </button>
                <button
                  type="button"
                  disabled={lightboxIndex === photos.length - 1}
                  onClick={(e) => {
                    e.stopPropagation()
                    goToLightboxPhoto(lightboxIndex + 1)
                  }}
                  aria-label={t('pin.nextPhoto', 'Foto siguiente')}
                  className="absolute right-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-all hover:bg-white/20 disabled:pointer-events-none disabled:opacity-25 sm:flex"
                >
                  <ChevronRight size={24} />
                </button>
              </>
            )}

            {/* Galería horizontal con snap nativo: deslizar en móvil cambia de foto con inercia real. */}
            <div
              ref={lightboxRef}
              onScroll={onLightboxScroll}
              className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
            >
              {photos.map((ph) => (
                <div
                  key={ph.id}
                  className="flex h-full w-full flex-none shrink-0 snap-center items-center justify-center p-4 sm:px-16 sm:py-14"
                >
                  <img
                    src={ph.url}
                    alt=""
                    onClick={(e) => e.stopPropagation()}
                    className="max-h-full max-w-full select-none rounded-lg object-contain"
                  />
                </div>
              ))}
            </div>

            {photos.length > 1 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/45 px-3 py-2 backdrop-blur-md"
              >
                {photos.map((ph, i) => (
                  <button
                    key={ph.id}
                    type="button"
                    aria-label={`${i + 1} / ${photos.length}`}
                    aria-current={i === lightboxIndex ? 'true' : undefined}
                    onClick={() => goToLightboxPhoto(i)}
                    className={`h-2 cursor-pointer rounded-full transition-all ${
                      i === lightboxIndex ? 'w-5 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
