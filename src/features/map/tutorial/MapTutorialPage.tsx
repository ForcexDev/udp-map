import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Bell,
  ChevronDown,
  MapPin,
  Menu,
  Navigation,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react'
import type { Campus, Pin } from '@/shared/types/database'
import { CAMPUSES, CATEGORIES, categoryById } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { localizedName } from '@/shared/utils/localized'
import { BottomNav } from '@/shared/ui/BottomNav'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import { Guia, type AtajoGuia } from '@/shared/ui/Guia'
import { IconButton } from '@/shared/ui/Button'
import { PhotoCarousel } from '@/shared/ui/PhotoCarousel'
import { SectionLabel } from '@/shared/ui/SectionLabel'
import { PinBadges } from '@/features/pins/PinBadges'
import { floorName } from '@/features/mapping/areaStyles'
import { searchPlaces } from '../placeSearch'
import { DEFAULT_ZOOM } from '../mapConfig'
import { PracticeMap, type PracticeMapHandle } from './PracticeMap'
import {
  CATEGORIAS_FORMULARIO,
  CATEGORIA_PRACTICA,
  FACULTAD_PRACTICA,
  PIN_EJEMPLO_ID,
  PIN_NUEVO_ID,
  pinNuevo,
  pinesEnFacultad,
  pinesPractica,
} from './practiceData'
import { ESTADO_INICIAL, GUIA, etapaActual, etapas, objetivos, sel } from './etapas'
import type { EstadoPractica } from './etapas'

// ─────────────────────────────────────────────────────────────────────────────
// /mapa/tutorial — práctica viva y no bloqueante de la pantalla del mapa.
//
// Es un entorno de práctica aislado: pines locales, 2D/3D real, cambio de sede
// real, buscador fiel a `MapSearch` y ficha fiel a `PinDetail` (reutilizando
// `PinBadges` y `PhotoCarousel`). No llama a Supabase ni escribe en ningún
// store compartido (`uiStore`, `filterStore`, `pins/demoStore`).
//
// La ruta va fuera de `Layout` para no montar el Sidebar, los avisos ni el
// botón + real; la barra inferior es el mismo `BottomNav` en modo práctica.
// ─────────────────────────────────────────────────────────────────────────────

const TITULO_POR_DEFECTO = 'Sala libre en el 3er piso'

const VOTE_SEGMENT =
  'flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-bold transition-colors cursor-pointer'
const VOTE_INACTIVE =
  'text-stone-600 hover:bg-[#F4F0E8] dark:text-stone-300 dark:hover:bg-white/[0.05]'
const LIKE_ACTIVE = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
const DISLIKE_ACTIVE = 'bg-[#FBECEB] text-[#B02330] dark:bg-[#D93846]/20 dark:text-rose-300'
const CIRCLE_ACTIVE =
  'border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
const CIRCLE_INACTIVE =
  'border-[#E6E0D5] bg-card text-stone-600 hover:bg-[#F4F0E8] dark:border-white/[0.07] dark:text-stone-300 dark:hover:bg-white/[0.05]'

export function MapTutorialPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const faculties = useFaculties()
  const mapaRef = useRef<PracticeMapHandle>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const alignedFacultyRef = useRef<string | null>(null)

  const [e, setE] = useState<EstadoPractica>(ESTADO_INICIAL)
  const actualizar = useCallback(
    (cambios: Partial<EstadoPractica>) => setE((prev) => ({ ...prev, ...cambios })),
    [],
  )
  const [titulo, setTitulo] = useState(TITULO_POR_DEFECTO)
  const [tipoPin, setTipoPin] = useState<'place' | 'event' | 'report'>('report')
  const [categoriaElegida, setCategoriaElegida] = useState<string>(CATEGORIA_PRACTICA)
  const [pines, setPines] = useState<Pin[]>(pinesPractica)
  const [campusId, setCampusId] = useState<Campus['id']>('ejercito')
  const [campusAbierto, setCampusAbierto] = useState(false)
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d')
  const [facultadActivaId, setFacultadActivaId] = useState<string>(FACULTAD_PRACTICA)
  const [previewHud, setPreviewHud] = useState<'avisos' | 'menu' | null>(null)
  const [votoPin, setVotoPin] = useState<Record<string, -1 | 0 | 1>>({})
  const [favoritos, setFavoritos] = useState<Record<string, boolean>>({})
  const [avisoAccion, setAvisoAccion] = useState<'ruta' | 'compartir' | null>(null)
  const [reservaSuperior, setReservaSuperior] = useState(0)

  const blurSearch = useCallback(() => {
    searchInputRef.current?.blur()
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur()
    }
  }, [])

  // Cuando llegan los perímetros de Supabase, reubicamos los pines iniciales
  // dentro del polígono real de la facultad activa para que ninguno caiga en la calle.
  const activeFacultyPoly = faculties.find((f) => f.id === facultadActivaId)?.polygon ?? null
  useEffect(() => {
    if (!activeFacultyPoly) return
    const key = `${facultadActivaId}|${activeFacultyPoly.coordinates[0]?.length ?? 0}`
    if (alignedFacultyRef.current === key) return
    const fac = faculties.find((f) => f.id === facultadActivaId)
    if (!fac) return
    alignedFacultyRef.current = key
    setPines((prev) => pinesEnFacultad(prev, fac))
  }, [faculties, facultadActivaId, activeFacultyPoly])

  const categoriasOrdenadas = useMemo(
    () =>
      [...CATEGORIAS_FORMULARIO].sort((a, b) =>
        (localizedName(categoryById(a), i18n.language) || a).localeCompare(
          localizedName(categoryById(b), i18n.language) || b,
          i18n.language,
        ),
      ),
    [i18n.language],
  )

  // Mismo candado de scroll que `Layout` (esta ruta no lo monta).
  useEffect(() => {
    const fijar = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0)
    }
    window.addEventListener('scroll', fijar, { passive: true })
    return () => window.removeEventListener('scroll', fijar)
  }, [])

  const nombre = (id: string) => localizedName(categoryById(id), i18n.language) || id
  const facultadSugerida = faculties.find((f) => f.id === FACULTAD_PRACTICA)
  const nombreFacultadSugerida = facultadSugerida
    ? localizedName(facultadSugerida, i18n.language)
    : FACULTAD_PRACTICA
  const facultadActiva = faculties.find((f) => f.id === facultadActivaId) ?? facultadSugerida
  const nombreFacultadActiva = facultadActiva
    ? localizedName(facultadActiva, i18n.language)
    : nombreFacultadSugerida

  const pinEjemplo = pines.find((p) => p.id === PIN_EJEMPLO_ID)
  const pinAbierto = pines.find((p) => p.id === e.pinAbiertoId) ?? null

  const pinesVisibles = useMemo(
    () => (e.filtroCategoria ? pines.filter((p) => p.category_id === e.filtroCategoria) : pines),
    [pines, e.filtroCategoria],
  )

  // Mismo motor `searchPlaces` que `MapSearch.tsx` (direcciones reales + campus).
  const resultados = useMemo(
    () => searchPlaces(faculties, [], '', i18n.language, 'faculties'),
    [faculties, i18n.language],
  )

  const guiaDePin = useCallback(
    (pin: Pin) =>
      pin.id === PIN_EJEMPLO_ID
        ? GUIA.pinEjemplo
        : pin.id === PIN_NUEVO_ID
          ? GUIA.pinNuevo
          : undefined,
    [],
  )

  const nombreSede = (id: Campus['id']) =>
    id === 'ejercito'
      ? t('mapTutorial.campusCentro', 'Centro')
      : id === 'republica'
        ? t('mapTutorial.campusRepublica', 'República')
        : t('mapTutorial.campusHuechuraba', 'Huechuraba')

  // ── Acciones de la práctica ──
  const elegirFacultad = (id: string) => {
    blurSearch()
    const f = faculties.find((x) => x.id === id)
    setPreviewHud(null)
    setCampusAbierto(false)
    if (f) {
      setCampusId(f.campus_id)
      setFacultadActivaId(f.id)
      alignedFacultyRef.current = f.polygon
        ? `${f.id}|${f.polygon.coordinates[0]?.length ?? 0}`
        : null
      setPines((prev) => pinesEnFacultad(prev, f))
      mapaRef.current?.flyTo(f.lat, f.lng, 17.6)
    }
    actualizar({ buscadorAbierto: false, facultadEncontrada: true })
  }

  const elegirSede = (id: Campus['id']) => {
    blurSearch()
    setCampusId(id)
    setCampusAbierto(false)
    setPreviewHud(null)
    const campus = CAMPUSES.find((c) => c.id === id)
    if (campus) mapaRef.current?.flyTo(campus.lat, campus.lng, DEFAULT_ZOOM)
  }

  const abrirPin = (id: string) => {
    blurSearch()
    setPreviewHud(null)
    setCampusAbierto(false)
    setAvisoAccion(null)
    actualizar({ buscadorAbierto: false, pinAbiertoId: id, pinVisto: true })
  }
  const cerrarPin = () => {
    blurSearch()
    setAvisoAccion(null)
    actualizar({ pinAbiertoId: null })
  }
  const empezarPublicar = () => {
    blurSearch()
    setPreviewHud(null)
    setCampusAbierto(false)
    actualizar({
      ubicando: true,
      pinAbiertoId: null,
      buscadorAbierto: false,
      filtrosAbiertos: false,
    })
  }
  const confirmarUbicacion = () => {
    setTipoPin('report')
    actualizar({ ubicando: false, formularioAbierto: true })
  }
  const cancelarFormulario = () => actualizar({ formularioAbierto: false, categoriaBorrador: null })
  const publicar = () => {
    const centro = mapaRef.current?.getCenter()
    if (!centro || !e.categoriaBorrador) return
    const nuevo = pinNuevo(
      centro.lat,
      centro.lng,
      e.categoriaBorrador,
      titulo.trim() || TITULO_POR_DEFECTO,
      tipoPin,
    )
    setCategoriaElegida(e.categoriaBorrador)
    setPines((prev) => [...prev.filter((p) => p.id !== PIN_NUEVO_ID), nuevo])
    actualizar({ formularioAbierto: false, publicado: true })
  }
  const salir = () => {
    blurSearch()
    navigate('/mapa')
  }

  // Omitir paso: avanza directo a la siguiente etapa dejando el estado limpio.
  const saltarEtapa = () => {
    blurSearch()
    setPreviewHud(null)
    setCampusAbierto(false)
    setAvisoAccion(null)
    switch (etapaActual(e)) {
      case 0:
        elegirFacultad(FACULTAD_PRACTICA)
        break
      case 1:
        actualizar({ pinAbiertoId: null, pinVisto: true })
        break
      case 2: {
        const centro = mapaRef.current?.getCenter()
        if (centro && !pines.some((p) => p.id === PIN_NUEVO_ID)) {
          const nuevo = pinNuevo(
            centro.lat,
            centro.lng,
            CATEGORIA_PRACTICA,
            titulo.trim() || TITULO_POR_DEFECTO,
            tipoPin,
          )
          setPines((prev) => [...prev, nuevo])
        }
        actualizar({
          ubicando: false,
          formularioAbierto: false,
          categoriaBorrador: CATEGORIA_PRACTICA,
          publicado: true,
        })
        break
      }
      case 3:
        actualizar({ filtrosAbiertos: false, filtroCategoria: categoriaElegida })
        break
      default:
        break
    }
  }

  // Escape cierra lo de más arriba.
  useEffect(() => {
    const alTeclear = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      blurSearch()
      setPreviewHud(null)
      setCampusAbierto(false)
      setE((prev) => {
        if (prev.formularioAbierto) return { ...prev, formularioAbierto: false }
        if (prev.ubicando) return { ...prev, ubicando: false }
        if (prev.pinAbiertoId) return { ...prev, pinAbiertoId: null }
        if (prev.filtrosAbiertos) return { ...prev, filtrosAbiertos: false }
        if (prev.buscadorAbierto) return { ...prev, buscadorAbierto: false }
        return prev
      })
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [blurSearch])

  // ── Guía ──
  const lista = etapas(t)
  const indice = etapaActual(e)
  const etapa = lista[indice]
  const objetivosAhora = objetivos(e, t, {
    facultad: nombreFacultadSugerida,
    pin: pinEjemplo?.title ?? '',
    categoria: nombre(categoriaElegida),
    confirmar: t('pin.confirmLocation', 'Confirmar ubicación'),
    publicar: t('pin.submit', 'Publicar'),
    filtros: t('filters.title', 'Filtros'),
  })
  const atajos: AtajoGuia[] = [
    {
      etiqueta: t('mapTutorial.shortcutAlerts', 'Avisos'),
      selector: sel(GUIA.avisos),
      texto: t(
        'mapTutorial.shortcutAlertsText',
        'Toca la campana: allí llegan respuestas, avisos de eventos y alertas del campus.',
      ),
    },
    {
      etiqueta: t('mapTutorial.shortcutMenu', 'Menú y ajustes'),
      selector: sel(GUIA.menu),
      texto: t(
        'mapTutorial.shortcutMenuText',
        'Toca el menú: allí cambias idioma, tema oscuro, ves las facultades y puedes repetir este tutorial.',
      ),
    },
    {
      etiqueta: t('mapTutorial.shortcutCampus', 'Cambiar sede'),
      selector: sel(GUIA.sede),
      texto: t(
        'mapTutorial.shortcutCampusText',
        'Pruébalo ahora: salta directo entre Centro, República y Huechuraba.',
      ),
    },
    {
      etiqueta: t('mapTutorial.shortcutView', 'Vista 2D / 3D'),
      selector: sel(GUIA.vista),
      texto: t(
        'mapTutorial.shortcutViewText',
        'Pruébalo ahora: inclina el mapa en 3D para distinguir los edificios.',
      ),
    },
  ]

  const hudVisible = !e.ubicando && !e.formularioAbierto
  const controlesInferiores = hudVisible && !pinAbierto

  const votoActual = pinAbierto ? (votoPin[pinAbierto.id] ?? 0) : 0
  const esFavorito = pinAbierto ? Boolean(favoritos[pinAbierto.id]) : false
  const fotosPin = pinAbierto?.pin_photos ?? []
  const isCompactWidth = typeof window !== 'undefined' ? window.innerWidth < 640 : true
  // Piso de seguridad inicial en el primer frame mientras ResizeObserver mide la tarjeta.
  const topOffsetHoja = isCompactWidth ? Math.max(212, reservaSuperior) : 72

  return (
    <div className="app-shell w-full flex flex-col overflow-hidden">
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div className="relative h-full w-full overflow-hidden">
          <PracticeMap
            ref={mapaRef}
            pins={pinesVisibles}
            selectedId={e.pinAbiertoId}
            viewMode={viewMode}
            onPinClick={abrirPin}
            guiaDePin={guiaDePin}
          />

          {/* ── HUD superior (espejo fiel de MapPage + MapSearch) ── */}
          {hudVisible && (
            <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none px-3 pb-3 pt-safe-hud sm:px-5 sm:pb-5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2.5 w-full pointer-events-auto">
                {/* Buscador fiel a MapSearch.tsx; sin teclado móvil para evitar saltos de viewport */}
                <div
                  className="relative z-50 min-w-0 flex-1 sm:max-w-md"
                  onBlur={(ev) => {
                    if (!ev.currentTarget.contains(ev.relatedTarget)) {
                      actualizar({ buscadorAbierto: false })
                    }
                  }}
                >
                  <div
                    data-guia={GUIA.buscador}
                    onClick={() => {
                      setPreviewHud(null)
                      setCampusAbierto(false)
                      if (!e.buscadorAbierto) {
                        actualizar({ buscadorAbierto: true, pinAbiertoId: null })
                      }
                    }}
                    className="flex h-11 w-full items-center gap-2.5 rounded-2xl px-3.5 glass-hud premium-shadow cursor-pointer"
                  >
                    <Search
                      size={17}
                      aria-hidden
                      className="shrink-0 text-stone-500 dark:text-stone-400"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      role="combobox"
                      readOnly
                      inputMode="none"
                      autoComplete="off"
                      aria-autocomplete="list"
                      aria-expanded={e.buscadorAbierto}
                      value=""
                      onChange={() => {}}
                      onFocus={() => {
                        setPreviewHud(null)
                        setCampusAbierto(false)
                        actualizar({ buscadorAbierto: true, pinAbiertoId: null })
                      }}
                      placeholder={t('map.searchAll', 'Sala, facultad o dirección')}
                      aria-label={t('map.searchAll', 'Sala, facultad o dirección')}
                      className="min-w-0 flex-1 truncate bg-transparent text-[13px] sm:text-sm font-medium text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400 outline-none cursor-pointer"
                    />
                    {e.buscadorAbierto && (
                      <button
                        type="button"
                        aria-label={t('common.close', 'Cerrar')}
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={(ev) => {
                          ev.stopPropagation()
                          blurSearch()
                          actualizar({ buscadorAbierto: false })
                        }}
                        className="-mr-2 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-stone-500 dark:text-stone-400"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    )}
                  </div>

                  {e.buscadorAbierto && (
                    <div
                      role="listbox"
                      aria-label={t('map.searchAll', 'Sala, facultad o dirección')}
                      onMouseDown={(ev) => ev.preventDefault()}
                      className="absolute left-0 top-[52px] w-[calc(100vw-1.5rem)] sm:w-full max-h-[min(46dvh,355px)] overflow-y-auto overscroll-contain rounded-2xl border border-warm bg-white dark:bg-[#191d25] premium-shadow p-1.5 no-scrollbar"
                    >
                      {resultados.map(({ faculty, title, address, campus, byAddress }) => {
                        if (!faculty) return null
                        const subtitle = [byAddress ? title : address, !byAddress && campus]
                          .filter(Boolean)
                          .join(' · ')
                        return (
                          <button
                            key={faculty.id}
                            type="button"
                            role="option"
                            aria-selected={false}
                            data-guia={
                              faculty.id === FACULTAD_PRACTICA ? GUIA.resultadoFacultad : undefined
                            }
                            onClick={() => elegirFacultad(faculty.id)}
                            className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer hover:bg-stone-100 dark:hover:bg-white/5"
                          >
                            <MapPin
                              size={17}
                              strokeWidth={1.7}
                              aria-hidden
                              className="shrink-0 text-stone-500 dark:text-stone-400"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-semibold leading-snug text-stone-900 dark:text-stone-100">
                                {byAddress ? address : title}
                              </span>
                              {subtitle && (
                                <span className="mt-0.5 block text-xs leading-snug text-stone-600 dark:text-stone-400">
                                  {subtitle}
                                </span>
                              )}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Campana de Avisos + Menú con vista previa interactiva */}
                <div className="relative flex items-center gap-2.5 flex-shrink-0 z-40">
                  <button
                    type="button"
                    data-guia={GUIA.avisos}
                    aria-label={t('sidebar.notifications', 'Notificaciones')}
                    aria-expanded={previewHud === 'avisos'}
                    onClick={() => {
                      blurSearch()
                      setCampusAbierto(false)
                      setPreviewHud((p) => (p === 'avisos' ? null : 'avisos'))
                    }}
                    className="relative w-11 h-11 rounded-2xl glass-hud premium-shadow flex items-center justify-center ui-press flex-shrink-0 cursor-pointer"
                  >
                    <Bell
                      size={18}
                      aria-hidden
                      className="text-stone-700 dark:text-stone-300"
                      strokeWidth={2.2}
                    />
                  </button>
                  <button
                    type="button"
                    data-guia={GUIA.menu}
                    aria-label={t('sidebar.open', 'Abrir menú')}
                    aria-expanded={previewHud === 'menu'}
                    onClick={() => {
                      blurSearch()
                      setCampusAbierto(false)
                      setPreviewHud((p) => (p === 'menu' ? null : 'menu'))
                    }}
                    className="w-11 h-11 rounded-2xl glass-hud premium-shadow flex items-center justify-center ui-press flex-shrink-0 cursor-pointer"
                  >
                    <Menu
                      size={18}
                      aria-hidden
                      className="text-stone-700 dark:text-stone-300"
                      strokeWidth={2.5}
                    />
                  </button>

                  {previewHud && (
                    <div
                      role="status"
                      className="absolute right-0 top-[52px] z-50 w-72 rounded-2xl border border-warm bg-white dark:bg-[#191d25] p-3.5 premium-shadow animate-scale-in"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          {previewHud === 'avisos'
                            ? t('mapTutorial.shortcutAlerts', 'Avisos')
                            : t('mapTutorial.shortcutMenu', 'Menú y ajustes')}
                        </p>
                        <button
                          type="button"
                          aria-label={t('common.close', 'Cerrar')}
                          onClick={() => setPreviewHud(null)}
                          className="-mr-1 -mt-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                        {previewHud === 'avisos'
                          ? t(
                              'mapTutorial.alertsPopover',
                              'Aquí ves respuestas a tus pines, recordatorios de eventos y avisos del equipo.',
                            )
                          : t(
                              'mapTutorial.menuPopover',
                              'Desde el menú accedes a Lugares con direcciones copiables, tema claro/oscuro, idioma y este tutorial.',
                            )}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* ── Filtros de práctica (mismo aspecto que FiltersPanel) ── */}
              <div className="pointer-events-auto self-start relative z-20">
                {!e.filtrosAbiertos ? (
                  <button
                    type="button"
                    data-guia={GUIA.filtros}
                    aria-expanded={false}
                    onClick={() => {
                      blurSearch()
                      setPreviewHud(null)
                      setCampusAbierto(false)
                      actualizar({
                        filtrosAbiertos: true,
                        pinAbiertoId: null,
                        buscadorAbierto: false,
                      })
                    }}
                    className="glass-hud flex h-10 items-center gap-2 rounded-2xl px-4 text-xs font-semibold premium-shadow ui-press text-stone-700 dark:text-stone-300 cursor-pointer"
                  >
                    <SlidersHorizontal size={15} aria-hidden="true" />
                    {t('filters.title', 'Filtros')}
                    {e.filtroCategoria && (
                      <span aria-hidden="true" className="ml-0.5 h-2 w-2 rounded-full bg-brand" />
                    )}
                  </button>
                ) : (
                  <div className="glass-hud w-72 rounded-[24px] p-4.5 premium-shadow animate-scale-in border border-warm">
                    <div className="mb-4 flex items-center justify-between">
                      <h2 className="text-sm font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        {t('filters.title')}
                      </h2>
                      <IconButton
                        data-guia={GUIA.cerrarFiltros}
                        onClick={() => actualizar({ filtrosAbiertos: false })}
                        aria-label={t('common.close')}
                        variant="subtle"
                        size="sm"
                      >
                        <X size={16} aria-hidden="true" />
                      </IconButton>
                    </div>
                    <SectionLabel as="p" variant="filter">
                      {t('filters.category')}
                    </SectionLabel>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        aria-pressed={e.filtroCategoria === null}
                        onClick={() => actualizar({ filtroCategoria: null })}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                          e.filtroCategoria === null
                            ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                            : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                        }`}
                      >
                        {t('filters.allCategories')}
                      </button>
                      {categoriasOrdenadas.map((id) => {
                        const c = categoryById(id)
                        const activa = e.filtroCategoria === id
                        return (
                          <button
                            key={id}
                            type="button"
                            data-guia={id === categoriaElegida ? GUIA.filtroCategoria : undefined}
                            aria-pressed={activa}
                            onClick={() => actualizar({ filtroCategoria: id })}
                            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                              activa
                                ? 'text-white shadow-sm'
                                : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                            }`}
                            style={activa ? { background: c?.color } : {}}
                          >
                            {c?.svgPath && (
                              <svg
                                viewBox="0 0 24 24"
                                width="14"
                                height="14"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d={c.svgPath} />
                              </svg>
                            )}
                            {nombre(id)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Modo ubicar (gota roja real y mapa 100 % arrastrable) ── */}
          {e.ubicando && (
            <>
              <div className="absolute inset-0 z-[500] pointer-events-none flex items-center justify-center">
                <div className="relative flex flex-col items-center -mt-[38px]">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 28 38"
                    width="28"
                    height="38"
                    className="reticle-float drop-shadow-[0_6px_12px_rgba(28,25,23,0.28)]"
                  >
                    <path
                      d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9 11.4 21.1 12 21.7a.7.7 0 0 0 1 0c.6-.6 12-12.7 12-21.7C26.5 7.1 20.9 1.5 14 1.5Z"
                      fill="#d1232a"
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    <circle cx="14" cy="14" r="4.2" fill="#fff" />
                  </svg>
                  <div className="relative -mt-0.5 h-1.5 w-4">
                    <div className="absolute inset-0 rounded-full bg-[#d1232a] opacity-30" />
                    <div className="absolute inset-[-3px] rounded-full bg-[#d1232a] reticle-pulse-ring" />
                  </div>
                </div>
              </div>

              <div className="absolute bottom-4 left-3 right-3 z-30 animate-fade-up sm:left-auto sm:right-4 sm:w-96">
                <div className="glass-hud p-5 rounded-[28px] premium-shadow border border-warm flex flex-col gap-4">
                  <div className="flex flex-col">
                    <span className="text-[15px] font-bold text-stone-900 dark:text-stone-100 tracking-tight">
                      {t('pin.pickLocationTitle', 'Ubica el pin')}
                    </span>
                    <span className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-0.5">
                      {t('pin.pickLocationHint', 'Mueve el mapa para ajustar la ubicación')}
                    </span>
                  </div>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => actualizar({ ubicando: false })}
                      className="ui-press flex-1 h-11 bg-subtle text-stone-700 dark:text-stone-300 rounded-2xl font-semibold text-xs cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      data-guia={GUIA.confirmarUbicacion}
                      onClick={confirmarUbicacion}
                      className="flex-[2] h-11 bg-brand text-white shadow-xs rounded-2xl font-semibold text-xs ui-press flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {t('pin.confirmLocation', 'Confirmar ubicación')}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ── Formulario de práctica (espejo vivo de CreatePinModal) ── */}
          {e.formularioAbierto && (
            <div
              className="absolute bottom-4 left-3 right-3 z-30 animate-fade-up sm:left-auto sm:right-4 sm:w-96"
              style={
                isCompactWidth && reservaSuperior > 0
                  ? { maxHeight: `calc(100% - ${reservaSuperior + 16}px)` }
                  : undefined
              }
            >
              <div className="glass-hud p-5 rounded-[28px] premium-shadow border border-warm flex flex-col gap-4 max-h-full overflow-y-auto overscroll-contain no-scrollbar">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-base font-bold text-stone-900 dark:text-stone-100 tracking-tight">
                    {t('pin.createTitle', 'Nuevo pin')}
                  </span>
                  <IconButton
                    onClick={cancelarFormulario}
                    aria-label={t('common.close')}
                    variant="subtle"
                    shape="square"
                    size="sm"
                  >
                    <X size={16} aria-hidden="true" />
                  </IconButton>
                </div>

                {/* Pestañas reales Lugar · Evento · Reporte (100 % clickeables) */}
                <div className="space-y-1.5">
                  <div className="flex rounded-2xl bg-subtle p-1 gap-1">
                    {(['place', 'event', 'report'] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={tipoPin === v}
                        onClick={() => setTipoPin(v)}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center ${
                          tipoPin === v
                            ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        {v === 'place'
                          ? t('pin.typePlace', 'Lugar')
                          : v === 'event'
                            ? t('pin.typeEvent', 'Evento')
                            : t('pin.typeReport', 'Reporte')}
                      </button>
                    ))}
                  </div>
                  <p className="ml-0.5 text-[11.5px] leading-snug text-stone-500 dark:text-stone-400">
                    {tipoPin === 'place'
                      ? t(
                          'mapTutorial.typeHintPlace',
                          'Visible 30 días mientras un moderador lo verifica; luego pasa a permanente.',
                        )
                      : tipoPin === 'event'
                        ? t(
                            'mapTutorial.typeHintEvent',
                            'Aparece en la agenda de Eventos con horario y asistencia (RSVP).',
                          )
                        : t(
                            'mapTutorial.typeHintReport',
                            'Aviso temporal para cosas del momento; vence solo para mantener el mapa limpio.',
                          )}
                  </p>
                </div>

                {/* Título al estilo de CreatePinModal */}
                <label className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
                    <Sparkles size={14} className="text-brand" strokeWidth={2.2} aria-hidden />
                    {t('pin.title', 'Título')}
                  </span>
                  <input
                    type="text"
                    value={titulo}
                    onChange={(ev) => setTitulo(ev.target.value)}
                    className="w-full bg-transparent text-base font-bold text-stone-900 outline-none tracking-tight dark:text-stone-100"
                  />
                  <span className="h-0.5 w-full rounded-full bg-warm overflow-hidden block">
                    <span
                      className={`block h-full bg-brand transition-all duration-300 ${titulo.trim() ? 'w-full' : 'w-0'}`}
                    />
                  </span>
                </label>

                {/* Categorías en mosaico de íconos (cualquiera es elegible) */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    {t('pin.category', 'Categoría')}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {categoriasOrdenadas.map((id) => {
                      const c = categoryById(id)
                      const activa = e.categoriaBorrador === id
                      return (
                        <button
                          key={id}
                          type="button"
                          data-guia={id === CATEGORIA_PRACTICA ? GUIA.categoria : undefined}
                          aria-pressed={activa}
                          onClick={() => actualizar({ categoriaBorrador: id })}
                          className={`ui-press flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-all cursor-pointer ${
                            activa
                              ? 'shadow-xs'
                              : 'bg-card border-[#E6E0D5] dark:border-white/[0.07] hover:border-stone-400'
                          }`}
                          style={
                            activa && c
                              ? {
                                  borderColor: c.color,
                                  backgroundColor: `color-mix(in srgb, ${c.color} 8%, transparent)`,
                                }
                              : {}
                          }
                        >
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                              activa
                                ? 'text-white shadow-xs'
                                : 'bg-subtle text-stone-500 dark:text-stone-400'
                            }`}
                            style={activa && c ? { backgroundColor: c.color } : {}}
                          >
                            {c?.svgPath && (
                              <svg
                                viewBox="0 0 24 24"
                                width="18"
                                height="18"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d={c.svgPath} />
                              </svg>
                            )}
                          </div>
                          <span
                            className={`text-[11px] font-semibold leading-tight text-center ${
                              !activa && 'text-stone-700 dark:text-stone-300'
                            }`}
                            style={activa && c ? { color: c.color } : {}}
                          >
                            {nombre(id)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  data-guia={GUIA.enviarPublicacion}
                  onClick={publicar}
                  disabled={!e.categoriaBorrador}
                  className="h-11 bg-brand text-white shadow-xs rounded-2xl font-semibold text-sm ui-press disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  {t('pin.submit', 'Publicar')}
                </button>
              </div>
            </div>
          )}

          {/* ── Sede y 2D/3D: 100 % funcionales en la práctica (igual que MapPage) ── */}
          {controlesInferiores && (
            <>
              <div className="absolute bottom-5 left-3 sm:left-4 z-30">
                <div className="relative">
                  <button
                    type="button"
                    data-guia={GUIA.sede}
                    aria-expanded={campusAbierto}
                    onClick={() => {
                      blurSearch()
                      setPreviewHud(null)
                      setCampusAbierto((v) => !v)
                    }}
                    className="ui-press flex h-10 items-center gap-2 glass-hud px-3.5 rounded-2xl premium-shadow border border-warm text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-white/[0.06]"
                  >
                    <span>
                      {t('mapTutorial.campusPrefix', 'Sede:')} {nombreSede(campusId)}
                    </span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className={`transition-transform duration-200 ${campusAbierto ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {campusAbierto && (
                    <>
                      <div
                        aria-hidden
                        className="fixed inset-0 z-40"
                        onClick={() => setCampusAbierto(false)}
                      />
                      <div className="absolute bottom-full mb-2 left-0 z-50 w-44 glass-hud p-1.5 rounded-2xl premium-shadow border border-warm flex flex-col gap-1 animate-scale-in">
                        {CAMPUSES.map((c) => {
                          const isActive = campusId === c.id
                          return (
                            <button
                              key={c.id}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() => elegirSede(c.id)}
                              className={`ui-press w-full text-left px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                                isActive
                                  ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-[#FAF8F5] dark:hover:bg-white/[0.05]'
                              }`}
                            >
                              {nombreSede(c.id)}
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="absolute bottom-5 right-3 sm:right-4 z-30">
                <div
                  data-guia={GUIA.vista}
                  className="flex items-center gap-1 glass-hud p-1 rounded-2xl premium-shadow border border-warm"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === '2d'}
                    onClick={() => {
                      blurSearch()
                      setViewMode('2d')
                    }}
                    className={`ui-press h-8 px-3.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      viewMode === '2d'
                        ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                        : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    2D
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === '3d'}
                    onClick={() => {
                      blurSearch()
                      setViewMode('3d')
                    }}
                    className={`ui-press h-8 px-3.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      viewMode === '3d'
                        ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                        : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    3D
                  </button>
                </div>
              </div>
            </>
          )}

          {/* ── Ficha de práctica (espejo 1:1 de PinDetail con PinBadges y PhotoCarousel) ── */}
          {pinAbierto && (
            <DraggableBottomSheet
              isOpen
              onClose={cerrarPin}
              ariaLabel={pinAbierto.title}
              initialStop="expanded"
              topOffset={topOffsetHoja}
            >
              <div data-guia={GUIA.ficha} className="flex flex-col px-5 pb-6 pt-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <h2 className="text-xl font-bold leading-snug tracking-tight text-stone-900 sm:text-2xl dark:text-stone-100">
                    {pinAbierto.title}
                  </h2>
                  <IconButton
                    data-guia={GUIA.cerrarFicha}
                    onClick={cerrarPin}
                    aria-label={t('common.close', 'Cerrar')}
                    variant="subtle"
                    shape="square"
                  >
                    <X size={18} aria-hidden="true" />
                  </IconButton>
                </div>

                {/* Misma fila real de PinBadges; el tutorial rodea «Expira en…» */}
                <PinBadges pin={pinAbierto} expiryGuiaAttr={GUIA.temporal} />

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  <div className="flex items-center gap-1.5">
                    <MapPin size={14} className="shrink-0 text-brand" aria-hidden />
                    <span>{nombreFacultadActiva}</span>
                    {pinAbierto.floor != null && (
                      <span className="text-stone-500 dark:text-stone-400">
                        · {floorName(pinAbierto.floor, null)}
                      </span>
                    )}
                  </div>
                </div>

                {pinAbierto.description && (
                  <div className="mt-4 rounded-2xl border border-[#E6E0D5] bg-card p-3.5 dark:border-white/[0.07]">
                    <h3 className="mb-1 text-xs font-semibold text-stone-500 dark:text-stone-400">
                      {t('pin.description', 'Descripción')}
                    </h3>
                    <p className="text-sm font-normal leading-relaxed text-stone-800 dark:text-stone-200">
                      {pinAbierto.description}
                    </p>
                  </div>
                )}

                {fotosPin.length > 0 && (
                  <div className="mt-3.5">
                    <PhotoCarousel photos={fotosPin} className="h-[144px] sm:h-[210px]" />
                  </div>
                )}

                {/* Fila real de votos + favorito + compartir */}
                <div className="mt-4 flex items-center gap-2">
                  <div
                    role="group"
                    aria-label={t('pin.voteGroup', 'Votar si es útil')}
                    className="flex h-10 flex-1 items-stretch overflow-hidden rounded-2xl border border-[#E6E0D5] bg-card shadow-xs dark:border-white/[0.07]"
                  >
                    <button
                      type="button"
                      aria-label={t('pin.useful', 'Útil')}
                      aria-pressed={votoActual === 1}
                      onClick={() =>
                        setVotoPin((prev) => ({
                          ...prev,
                          [pinAbierto.id]: votoActual === 1 ? 0 : 1,
                        }))
                      }
                      className={`${VOTE_SEGMENT} ${votoActual === 1 ? LIKE_ACTIVE : VOTE_INACTIVE}`}
                    >
                      <ThumbsUp size={14} strokeWidth={2.2} aria-hidden />
                      <span className="tabular-nums">
                        {pinAbierto.votes_up + (votoActual === 1 ? 1 : 0)}
                      </span>
                    </button>
                    <div aria-hidden="true" className="w-px bg-[#E6E0D5] dark:bg-white/[0.07]" />
                    <button
                      type="button"
                      aria-label={t('pin.notUseful', 'No útil')}
                      aria-pressed={votoActual === -1}
                      onClick={() =>
                        setVotoPin((prev) => ({
                          ...prev,
                          [pinAbierto.id]: votoActual === -1 ? 0 : -1,
                        }))
                      }
                      className={`${VOTE_SEGMENT} ${votoActual === -1 ? DISLIKE_ACTIVE : VOTE_INACTIVE}`}
                    >
                      <ThumbsDown size={14} strokeWidth={2.2} aria-hidden />
                      <span className="tabular-nums">
                        {pinAbierto.votes_down + (votoActual === -1 ? 1 : 0)}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-label={t('pin.favorite', 'Favorito')}
                    aria-pressed={esFavorito}
                    onClick={() =>
                      setFavoritos((prev) => ({
                        ...prev,
                        [pinAbierto.id]: !esFavorito,
                      }))
                    }
                    className={`ui-press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-xs transition-colors ${
                      esFavorito ? CIRCLE_ACTIVE : CIRCLE_INACTIVE
                    }`}
                  >
                    <Star
                      size={16}
                      fill={esFavorito ? '#F5B400' : 'none'}
                      strokeWidth={esFavorito ? 1.5 : 2}
                      aria-hidden
                    />
                  </button>

                  <button
                    type="button"
                    aria-label={t('pin.share', 'Compartir')}
                    onClick={() => setAvisoAccion((v) => (v === 'compartir' ? null : 'compartir'))}
                    className={`ui-press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-xs transition-colors ${CIRCLE_INACTIVE}`}
                  >
                    <Share2 size={16} strokeWidth={2} aria-hidden />
                  </button>
                </div>

                {/* Botón CTA prominente idéntico a PinDetail */}
                <button
                  type="button"
                  onClick={() => setAvisoAccion((v) => (v === 'ruta' ? null : 'ruta'))}
                  className="ui-press mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:opacity-95"
                >
                  <Navigation size={15} strokeWidth={2.2} aria-hidden />
                  <span>{t('pin.directions', 'Cómo llegar')}</span>
                </button>

                {avisoAccion && (
                  <p className="mt-2.5 rounded-xl bg-subtle px-3 py-2 text-xs text-stone-700 dark:text-stone-300">
                    {avisoAccion === 'ruta'
                      ? t(
                          'mapTutorial.routePreviewHint',
                          'En el mapa real te guía a pie (o sin escaleras) desde tu ubicación o facultad hasta la entrada.',
                        )
                      : t(
                          'mapTutorial.sharePreviewHint',
                          'En el mapa real copia el enlace directo para compartir este pin con quien quieras.',
                        )}
                  </p>
                )}
              </div>
            </DraggableBottomSheet>
          )}
        </div>
      </main>

      <BottomNav practice onCreate={empezarPublicar} />

      <Guia
        indice={indice}
        total={lista.length}
        titulo={etapa.titulo}
        texto={etapa.texto}
        objetivos={objetivosAhora}
        atajos={atajos}
        margenInferior={74}
        onReservaSuperior={setReservaSuperior}
        onSalir={salir}
        onSaltar={indice < lista.length - 1 ? saltarEtapa : undefined}
        final={
          <button
            type="button"
            data-guia-volver
            onClick={salir}
            className="guia-cta ui-press h-11 w-full rounded-full text-sm font-semibold cursor-pointer"
          >
            {t('mapTutorial.goToMap', 'Ir al mapa')}
          </button>
        }
      />
    </div>
  )
}

// Las categorías de práctica deben existir en el catálogo: si alguien renombra
// una, la etapa quedaría apuntando a un chip que no se pinta.
if (import.meta.env.DEV) {
  for (const id of CATEGORIAS_FORMULARIO) {
    if (!CATEGORIES.some((c) => c.id === id)) console.warn(`[tutorial] categoría ${id} no existe`)
  }
}
