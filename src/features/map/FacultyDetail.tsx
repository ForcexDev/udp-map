import { localizedName } from '@/shared/utils/localized'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X, Share2, Clock, Plus, MapPin, Layers, ArrowUpDown, Navigation } from 'lucide-react'
import type { Pin } from '@/shared/types/database'
import { useUIStore } from '@/shared/stores/uiStore'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import {
  endpointFromArea,
  endpointFromBuilding,
  endpointFromFaculty,
} from '@/shared/utils/routing/endpoints'
import type { NavEndpoint } from '@/shared/utils/routing/types'
import {
  CAMPUSES,
  FACULTIES,
  categoryById,
  EVENT_COLOR,
  PLACE_COLOR,
} from '@/shared/data/campusData'
import { udpAddresses } from '@/shared/data/udpAddresses'
import { expiryState } from '@/shared/utils/expiry'
import { eventPhase } from '@/shared/utils/eventState'
import {
  compareHorizontalFloor,
  formatFloorRange,
  pinVisibleOnFloor,
} from '@/shared/utils/floorVisibility'
import { polygonCentroid } from '@/shared/utils/geometry'
import { relativeTime, relativeTimeKey } from '@/shared/utils/datetime'
import { usePins } from '@/features/pins/usePins'
import { buildingAt, facultyLevels, floorsOf, useMapping } from '@/features/mapping/useMapping'
import { BUILDING_COLOR, floorName, isCoreKind } from '@/features/mapping/areaStyles'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import { useSheetState } from '@/shared/ui/sheetState'
import { PlaceGallery, PlaceGalleryEditButton } from '@/features/places/PlaceGallery'
import type { PlaceOwner } from '@/features/places/placePhotos'
import { IconButton } from '@/shared/ui/Button'

// ─────────────────────────────────────────────────────────────────────────────
// La ÚNICA ficha de contenido del mapa: los posts de una facultad.
//
// Antes cada edificio y cada área tenían la suya, una tarjeta compacta que casi
// siempre decía "Nada publicado aquí todavía". Repartir así el contenido de una
// facultad entre cuatro fichas hace que ninguna tenga nada: los posts son de la
// facultad, y el edificio es una forma de mirarlos, no un contenedor aparte.
//
// Así que hay una ficha, y dentro una fila de lugares para acotar. Se entra por
// donde se tocó —un edificio abre la ficha con ese edificio ya elegido— y desde
// ahí se ve el resto sin cerrar nada.
//
// ── Por qué SECCIONES y no una lista ordenada ────────────────────────────────
//
// Los tres tipos no comparten la misma noción de tiempo, así que no existe un
// "ordenar por más reciente" que sirva para los tres a la vez:
//
//   reporte  efímero y urgente; se muere solo. Manda la recencia.
//   evento   futuro. Ordenarlo por fecha de CREACIÓN no dice nada: lo que
//            importa es cuándo empieza.
//   lugar    permanente. No tiene recencia; un baño no es más nuevo que otro.
//
// Mezclados en una sola lista por fecha, los lugares quedan enterrados al
// fondo para siempre y los eventos salen en desorden. Por eso van en tres
// bloques con su propio criterio, en orden de urgencia. El orden mismo explica
// la diferencia entre los tipos, y así no hace falta un filtro por tipo que le
// pida al usuario aprender algo antes de entender la pantalla.
//
// Las tarjetas: con foto manda la imagen, con texto blanco encima; sin foto,
// superficie cálida neutra con el icono de la categoría en su color y punto
// indicador semántico limpio.
// ─────────────────────────────────────────────────────────────────────────────

const UNIT_FALLBACK = { minute: 'min', hour: 'h', day: 'd' } as const

function pinColor(pin: Pin): string {
  if (pin.category_id) return categoryById(pin.category_id)?.color ?? '#64748b'
  if (pin.type === 'place') return PLACE_COLOR
  if (pin.type === 'event') return EVENT_COLOR
  return '#64748b'
}

interface PlaceOption {
  kind: 'building' | 'area'
  id: string
  name: string
}

/**
 * Cómo se ordenan los REPORTES. Eventos y lugares no lo usan: un evento va
 * siempre por fecha de inicio y un lugar siempre alfabético, y ofrecer un orden
 * que no les aplica sería un control que miente.
 */
type SortMode = 'recent' | 'confirmed'

/**
 * La portada. Vive en su propio componente porque `useSheetState()` solo se
 * puede leer DENTRO de la hoja, y quien la monta es `FacultyDetail`.
 *
 * Al expandirse se pliega a cero: a pantalla completa una foto de 128 px se
 * come justo el sitio de lo que se vino a leer, y el nombre de la facultad ya
 * está en la cabecera de abajo, así que no se pierde nada.
 */
function FacultyHero({
  owner,
  fallbackImage,
}: {
  owner: PlaceOwner
  fallbackImage: string | null
}) {
  const { isExpanded, isPeek, isDesktop } = useSheetState()
  // En ESCRITORIO no se pliega nunca. En TELÉFONO se pliega tanto al expandir
  // (para dar sitio a las tarjetas) como en `peek` (para que asomen título y
  // selector de pisos en vez de solo una franja de foto).
  return (
    <PlaceGallery
      owner={owner}
      fallbackImage={fallbackImage}
      collapsed={(isExpanded || isPeek) && !isDesktop}
    />
  )
}

export function FacultyDetail() {
  const { t, i18n } = useTranslation()
  const selectedFacultyId = useUIStore((s) => s.selectedFacultyId)
  const selectFaculty = useUIStore((s) => s.selectFaculty)
  const selectPin = useUIStore((s) => s.selectPin)
  const showToast = useUIStore((s) => s.showToast)
  const startPickingLocation = useUIStore((s) => s.startPickingLocation)
  const placeFocus = useUIStore((s) => s.placeFocus)
  // La planta es UN solo dato compartido con el selector vertical del mapa:
  // aquí no hay copia local. Tocar el chip de abajo mueve el selector de la
  // derecha y al revés, y al cerrar la ficha el mapa se queda donde lo dejaste.
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const setActiveFloor = useUIStore((s) => s.setActiveFloor)
  const setActiveMappingFaculty = useUIStore((s) => s.setActiveMappingFaculty)
  const setFocusedBuilding = useUIStore((s) => s.setFocusedBuilding)
  const viewMode = useUIStore((s) => s.viewMode)
  const { pins } = usePins()
  const { mapping } = useMapping()

  /** `null` = todos los lugares de la facultad. */
  const [place, setPlace] = useState<PlaceOption | null>(null)
  const [sort, setSort] = useState<SortMode>('recent')

  const faculty = FACULTIES.find((f) => f.id === selectedFacultyId)

  // Los lugares que se pueden elegir: los edificios de la facultad y sus áreas
  // exteriores reales (patio, cancha…). Las áreas de interior no entran —serían
  // veinte chips para acotar lo mismo que ya acota su edificio— y los núcleos
  // verticales (escaleras y ascensores) tampoco: son circulación, no recintos
  // para listar publicaciones.
  const places = useMemo<PlaceOption[]>(() => {
    if (!selectedFacultyId) return []
    const buildings = mapping.buildings
      .filter((b) => b.faculty_id === selectedFacultyId)
      .map<PlaceOption>((b) => ({ kind: 'building', id: b.id, name: b.short_name || b.name }))
    const outdoor = mapping.areas
      .filter(
        (a) =>
          a.faculty_id === selectedFacultyId && a.building_id === null && !isCoreKind(a.kind),
      )
      .map<PlaceOption>((a) => ({ kind: 'area', id: a.id, name: a.name }))
    return [...buildings, ...outdoor]
  }, [mapping, selectedFacultyId])

  // Se entra por donde se tocó. Un área de interior (o un núcleo vertical) no
  // tiene chip propio, así que enfoca su edificio si cae dentro de uno.
  useEffect(() => {
    if (!placeFocus) {
      setPlace(null)
      return
    }
    if (placeFocus.kind === 'building') {
      setPlace(places.find((p) => p.kind === 'building' && p.id === placeFocus.id) ?? null)
      return
    }
    const area = mapping.areas.find((a) => a.id === placeFocus.id)
    if (area && isCoreKind(area.kind)) {
      const [lng, lat] = polygonCentroid(area.polygon)
      const host = buildingAt(
        mapping.buildings.filter((b) => b.faculty_id === selectedFacultyId),
        lng,
        lat,
      )
      setPlace(host ? (places.find((p) => p.kind === 'building' && p.id === host.id) ?? null) : null)
      return
    }
    const target = area?.building_id
      ? places.find((p) => p.kind === 'building' && p.id === area.building_id)
      : places.find((p) => p.kind === 'area' && p.id === placeFocus.id)
    setPlace(target ?? null)
  }, [placeFocus, places, mapping.areas, mapping.buildings, selectedFacultyId])

  // Ya NO se excluyen los `place`. Estaban fuera del feed con un `type !==
  // 'place'`, así que los lugares que añade la administración —y los reportes
  // que ascienden a lugar al verificarse— desaparecían de la ficha en cuanto
  // dejaban de ser reportes. Que un post se vuelva permanente no es motivo
  // para dejar de enseñarlo; es motivo para enseñarlo en otro sitio.
  const facultyPins = useMemo(
    () =>
      pins.filter(
        (p) =>
          p.faculty_id === selectedFacultyId &&
          // La misma regla que usan los marcadores del mapa, para que la ficha
          // y el mapa nunca discrepen sobre qué hay en la planta que se mira.
          pinVisibleOnFloor(p, activeFacultyId, activeFloor),
      ),
    [pins, selectedFacultyId, activeFacultyId, activeFloor],
  )

  // Edificios de esta facultad para respaldo geométrico si un pin perdió
  // `building_id` (p. ej. al borrar y retrazar un edificio como Casino y Kiosco).
  const facultyBuildings = useMemo(
    () => mapping.buildings.filter((b) => b.faculty_id === selectedFacultyId),
    [mapping.buildings, selectedFacultyId],
  )

  const buildingOfPin = (p: Pin): string | null =>
    p.building_id ?? buildingAt(facultyBuildings, p.lng, p.lat)?.id ?? null

  const availableLevels = useMemo(() => {
    if (!selectedFacultyId) return []
    const raw =
      place?.kind === 'building'
        ? floorsOf(mapping.floors, place.id).map((f) => ({
            level: f.level,
            label: f.label,
            buildings: 1,
          }))
        : facultyLevels(mapping, selectedFacultyId)
    return [...raw].sort((a, b) => compareHorizontalFloor(a.level, b.level))
  }, [selectedFacultyId, place, mapping])

  const countAt = (option: PlaceOption) =>
    facultyPins.filter((p) =>
      option.kind === 'building' ? buildingOfPin(p) === option.id : p.area_id === option.id,
    ).length

  const visiblePins = place
    ? facultyPins.filter((p) =>
        place.kind === 'building' ? buildingOfPin(p) === place.id : p.area_id === place.id,
      )
    : facultyPins

  const sections = useMemo(() => {
    const now = Date.now()

    const reports = visiblePins
      .filter((p) => p.type === 'report')
      .sort((a, b) =>
        sort === 'confirmed'
          ? b.votes_up - a.votes_up
          : new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )

    // En curso primero, y el resto por cuándo empieza. Un evento sin fecha no
    // puede competir por posición, así que va al final.
    const events = visiblePins
      .filter((p) => p.type === 'event')
      .sort((a, b) => {
        const liveA = eventPhase(a.starts_at, a.ends_at, now) === 'live'
        const liveB = eventPhase(b.starts_at, b.ends_at, now) === 'live'
        if (liveA !== liveB) return liveA ? -1 : 1
        const startA = a.starts_at ? new Date(a.starts_at).getTime() : Infinity
        const startB = b.starts_at ? new Date(b.starts_at).getTime() : Infinity
        return startA - startB
      })

    const places_ = visiblePins
      .filter((p) => p.type === 'place')
      .sort((a, b) => a.title.localeCompare(b.title))

    return { reports, events, places: places_ }
  }, [visiblePins, sort])

  if (!selectedFacultyId || !faculty) return null

  // El chip manda: si estás mirando el Patio, la portada es la del Patio. Un
  // área sin fotos no hereda las de la facultad, igual que un edificio: enseñar
  // la fachada de la facultad sobre la ficha del Patio es una foto que miente
  // sobre lo que estás mirando.
  const galleryOwner: PlaceOwner = place
    ? { kind: place.kind, id: place.id }
    : { kind: 'faculty', id: faculty.id }

  const floorLabel =
    activeFloor !== null && activeFacultyId === selectedFacultyId
      ? floorName(activeFloor, mapping.floors.find((f) => f.level === activeFloor)?.label ?? null)
      : null

  const campus = CAMPUSES.find((c) => c.id === faculty.campus_id)?.name
  const facultyAddress = udpAddresses.find((a) => a.faculty === faculty.id)
  const subtitleParts = [campus, place?.name, floorLabel].filter(Boolean)
  const contextualSubtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'Campus UDP'

  /** `Edificio · Piso 2`, para saber de un vistazo dónde cae cada post. */
  const whereOf = (pin: Pin): string => {
    const parts: string[] = []
    const building = pin.building_id
      ? mapping.buildings.find((b) => b.id === pin.building_id)
      : undefined
    if (building) parts.push(building.short_name || building.name)
    if (pin.floor !== null) {
      const formatted = formatFloorRange(pin.floor, pin.floor_to, (lvl) => {
        const level = mapping.floors.find(
          (f) => f.building_id === pin.building_id && f.level === lvl,
        )
        return floorName(lvl, level?.label ?? null)
      })
      if (formatted) parts.push(formatted)
    }
    return parts.join(' · ')
  }

  const handleDirections = () => {
    const facultyLabel = localizedName(faculty, i18n.language)
    let dest: NavEndpoint = endpointFromFaculty(faculty, facultyLabel, campus)
    if (place?.kind === 'building') {
      const bldg = mapping.buildings.find((b) => b.id === place.id)
      if (bldg) dest = endpointFromBuilding(bldg, facultyLabel)
    } else if (place?.kind === 'area') {
      const area = mapping.areas.find((a) => a.id === place.id)
      if (area) dest = endpointFromArea(area, facultyLabel)
    } else if (placeFocus?.kind === 'area') {
      const area = mapping.areas.find((a) => a.id === placeFocus.id)
      if (area) dest = endpointFromArea(area, facultyLabel)
    }
    selectFaculty(null)
    useNavigationStore.getState().openDirectionsTo(dest)
  }

  const handleShare = async () => {
    const url = `${window.location.origin}/mapa?faculty=${faculty.id}`
    const text = `${localizedName(faculty, i18n.language)} — UDP Map`
    try {
      if (navigator.share) {
        await navigator.share({ title: localizedName(faculty, i18n.language), text, url })
      } else {
        await navigator.clipboard.writeText(url)
        showToast(t('common.copied', 'Enlace copiado al portapapeles'))
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        navigator.clipboard.writeText(url)
        showToast(t('common.copied', 'Enlace copiado al portapapeles'))
      }
    }
  }

  const renderCard = (pin: Pin) => {
    const photo = pin.pin_photos?.[0]
    const category = pin.category_id ? categoryById(pin.category_id) : undefined
    const color = pinColor(pin)
    const expiry = expiryState(pin.expires_at, pin.is_permanent)
    const when = pin.expires_at ? relativeTime(pin.expires_at) : null
    const where = whereOf(pin)

    return (
      <button
        key={pin.id}
        type="button"
        onClick={() => selectPin(pin.id)}
        title={pin.title}
        className={
          photo
            ? 'group relative flex aspect-square w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-[#E6E0D5] bg-card text-left transition-all hover:border-stone-400 dark:border-white/[0.07] dark:hover:border-white/20'
            : 'group relative flex aspect-square w-full cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E0D5] bg-card p-3.5 text-left transition-all hover:bg-[#F4F0E8] dark:border-white/[0.07] dark:hover:bg-[#252A37]'
        }
      >
        {photo ? (
          <>
            <img
              src={photo.url}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-3">
              <p className="line-clamp-2 text-xs font-bold leading-tight text-white drop-shadow-md">
                {pin.title}
              </p>
              {where && (
                <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold tabular-nums text-white/80">
                  <Layers size={10} className="shrink-0" />
                  <span className="truncate">{where}</span>
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex w-full items-start justify-between">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: color }}
              >
                {category?.svgPath ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
                    <path d={category.svgPath} />
                  </svg>
                ) : (
                  <MapPin size={17} strokeWidth={2.4} />
                )}
              </span>

              {pin.room_code && (
                <span className="shrink-0 rounded-lg border border-[#F2D0CE] bg-[#FBECEB] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#B02330] dark:border-[#D93846]/30 dark:bg-[#D93846]/15 dark:text-rose-300">
                  {pin.room_code}
                </span>
              )}
            </div>

            <div className="min-w-0">
              <p className="line-clamp-2 text-xs font-bold leading-tight text-stone-900 dark:text-stone-100">
                {pin.title}
              </p>
              <div className="mt-1 flex min-w-0 flex-col gap-0.5">
                {where && (
                  <span className="flex min-w-0 items-center gap-1 text-[10px] font-medium tabular-nums text-stone-500 dark:text-stone-400">
                    <Layers size={10} className="shrink-0" />
                    <span className="truncate">{where}</span>
                  </span>
                )}
                {when && expiry.status !== 'permanent' && (
                  <span
                    className={`flex items-center gap-1 text-[10px] font-medium tabular-nums ${
                      expiry.status === 'fading'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    <Clock size={10} className="shrink-0" />
                    {t(relativeTimeKey(when), {
                      defaultValue: `{{n}} ${UNIT_FALLBACK[when.unit]}`,
                      n: when.value,
                    })}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </button>
    )
  }

  /**
   * Una sección con su acento semántico.
   */
  const renderSection = (
    key: string,
    label: string,
    hint: string,
    accent: string,
    items: Pin[],
    trailing?: React.ReactNode,
  ) => {
    if (items.length === 0) return null
    return (
      <div key={key} className="pt-4 first:pt-0">
        <div className="mb-2.5 flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
          <span className="text-xs font-bold text-stone-900 dark:text-stone-100">{label}</span>
          <span className="truncate text-xs font-medium text-stone-500 dark:text-stone-400">
            · {hint}
          </span>
          {trailing}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{items.map(renderCard)}</div>
      </div>
    )
  }

  const selectedBuilding =
    place?.kind === 'building' ? facultyBuildings.find((b) => b.id === place.id) ?? null : null
  const floorAccent = selectedBuilding ? (selectedBuilding.color ?? BUILDING_COLOR) : '#D41F2D'
  const effectiveFloor = activeFacultyId === selectedFacultyId ? activeFloor : null

  const handleSelectFloor = (level: number | null) => {
    if (level === null) {
      if (activeFacultyId === selectedFacultyId) setActiveFloor(null)
      return
    }
    if (activeFacultyId === selectedFacultyId) {
      setActiveFloor(activeFloor === level ? null : level)
    } else {
      setActiveMappingFaculty(selectedFacultyId, level)
    }
  }

  const handleSelectPlace = (next: PlaceOption | null) => {
    setPlace(next)
    if (viewMode === '3d') {
      setFocusedBuilding(next?.kind === 'building' ? next.id : null)
    }
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640

  return (
    <DraggableBottomSheet
      key={`${selectedFacultyId}-${viewMode}`}
      isOpen={true}
      onClose={() => selectFaculty(null)}
      ariaLabel={localizedName(faculty, i18n.language)}
      className="!p-0"
      // En móvil 3D abre en vista baja (`peek`) para ver el edificio arriba y
      // arrastrar hacia arriba cuando se quieran revisar las publicaciones.
      peekRatio={0.26}
      initialStop={isMobile && viewMode === '3d' ? 'peek' : undefined}
    >
      {/* Sin `h-full` ni scroll propio: la hoja ya tiene el suyo, y anidar dos
          recortaba la última fila de tarjetas contra un alto que no era el que
          se estaba desplazando. */}
      <div className="flex w-full flex-col">
        {/* La galería sigue al chip: acotar por un edificio cambia la portada
            a la de ESE edificio. Un área exterior no tiene galería propia, así
            que se queda con la de la facultad. */}
        <FacultyHero
          owner={galleryOwner}
          fallbackImage={galleryOwner.kind === 'faculty' ? faculty.image : null}
        />

        {/* Cabecera pegajosa con arquitectura de 2 filas desahogadas */}
        <div className="sticky top-0 z-10 glass-hud border-b border-warm">
          {/* Fila 1: subtítulo + acciones; el nombre baja a ancho completo para no truncarse */}
          <div className="flex shrink-0 flex-col gap-1 px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-stone-500 dark:text-stone-400">
                {contextualSubtitle}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <PlaceGalleryEditButton owner={galleryOwner} />
                <IconButton
                  onClick={() => {
                    selectFaculty(null)
                    startPickingLocation()
                  }}
                  aria-label={t('pin.create', 'Publicar')}
                  title={t('pin.create', 'Publicar')}
                  variant="subtle"
                  shape="square"
                  size="sm"
                >
                  <Plus size={16} aria-hidden />
                </IconButton>
                <IconButton
                  onClick={handleDirections}
                  aria-label={t('pin.directions', 'Cómo llegar')}
                  title={t('pin.directions', 'Cómo llegar')}
                  variant="subtle"
                  shape="square"
                  size="sm"
                >
                  <Navigation size={15} aria-hidden />
                </IconButton>
                <IconButton
                  onClick={handleShare}
                  aria-label={t('common.share', 'Compartir')}
                  title={t('common.share', 'Compartir')}
                  variant="subtle"
                  shape="square"
                  size="sm"
                >
                  <Share2 size={15} aria-hidden />
                </IconButton>
                <IconButton
                  onClick={() => selectFaculty(null)}
                  aria-label={t('common.close', 'Cerrar')}
                  title={t('common.close', 'Cerrar')}
                  variant="subtle"
                  shape="square"
                  size="sm"
                >
                  <X size={16} aria-hidden />
                </IconButton>
              </div>
            </div>
            <h2 className="text-[17px] font-bold leading-snug tracking-tight text-stone-900 sm:text-xl dark:text-stone-100">
              {localizedName(faculty, i18n.language)}
            </h2>
            {facultyAddress && (
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
                <span className="font-medium text-stone-600 dark:text-stone-300">
                  {facultyAddress.street}
                </span>
                {facultyAddress.access?.secondary?.length ? (
                  <span>
                    ·{' '}
                    {facultyAddress.access.kind === 'double'
                      ? t('map.doubleAccess', 'Doble acceso:')
                      : t('map.connectedAccess', 'Conexión:')}{' '}
                    {facultyAddress.access.secondary.join(', ')}
                  </span>
                ) : null}
              </p>
            )}
          </div>

          {/* Fila 2: Selector rápido de pisos en 2D (o cuando IndoorTopBar no está arriba) */}
          {availableLevels.length > 0 &&
            (viewMode === '2d' || activeFacultyId !== selectedFacultyId) && (
            <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto px-5 pb-2.5">
              <button
                type="button"
                onClick={() => handleSelectFloor(null)}
                aria-pressed={effectiveFloor === null}
                className={`shrink-0 cursor-pointer rounded-xl px-3 py-1 text-xs font-bold transition-colors ${
                  effectiveFloor === null
                    ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                    : 'bg-subtle text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                {t('indoor.allFloors', 'Todo')}
              </button>
              {availableLevels.map((lvl) => {
                const isActive = effectiveFloor === lvl.level
                const short = lvl.level < 0 ? `S${Math.abs(lvl.level)}` : `P${lvl.level}`
                return (
                  <button
                    key={lvl.level}
                    type="button"
                    onClick={() => handleSelectFloor(lvl.level)}
                    aria-pressed={isActive}
                    title={floorName(lvl.level, lvl.label)}
                    style={isActive ? { backgroundColor: floorAccent } : undefined}
                    className={`shrink-0 cursor-pointer rounded-xl px-2.5 py-1 text-xs font-bold tabular-nums transition-colors ${
                      isActive
                        ? 'text-white shadow-xs'
                        : 'bg-subtle text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    {short}
                  </button>
                )
              })}
            </div>
          )}

          {/* Fila 3: Chips de edificio / área exterior */}
          {places.length > 0 && (
            <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-5 pb-3">
              <button
                type="button"
                onClick={() => handleSelectPlace(null)}
                aria-pressed={place === null}
                className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  place === null
                    ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                    : 'bg-subtle text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                {t('faculty.allPlaces', 'Todos')} · {facultyPins.length}
              </button>
              {places.map((option) => {
                const isActive = place?.kind === option.kind && place.id === option.id
                return (
                  <button
                    key={`${option.kind}:${option.id}`}
                    type="button"
                    onClick={() => handleSelectPlace(isActive ? null : option)}
                    aria-pressed={isActive}
                    title={option.name}
                    className={`shrink-0 cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                        : 'bg-subtle text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    {option.name} · {countAt(option)}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="p-5">
          {visiblePins.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-3 text-center">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {t('faculty.empty', 'No hay publicaciones activas aquí.')}
              </p>
              <button
                type="button"
                onClick={() => {
                  selectFaculty(null)
                  startPickingLocation()
                }}
                className="flex cursor-pointer items-center gap-2 rounded-2xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 ui-press"
              >
                <Plus size={15} strokeWidth={2.5} />
                {t('faculty.publishHere', 'Publicar algo aquí')}
              </button>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-[#E5DEC9]/60 dark:divide-white/[0.07]">
              {renderSection(
                'reports',
                t('faculty.sectionNow', 'Ahora'),
                sort === 'confirmed'
                  ? t('faculty.sortConfirmed', 'más confirmados')
                  : t('faculty.sortRecent', 'más recientes'),
                '#F59E0B',
                sections.reports,
                sections.reports.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setSort(sort === 'recent' ? 'confirmed' : 'recent')}
                    className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-subtle px-2.5 py-1 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-white/15"
                  >
                    <ArrowUpDown size={12} strokeWidth={2.2} />
                    {sort === 'confirmed'
                      ? t('faculty.sortConfirmedShort', 'Confirmados')
                      : t('faculty.sortRecentShort', 'Recientes')}
                  </button>
                ) : undefined,
              )}
              {renderSection(
                'events',
                t('faculty.sectionNext', 'Próximo'),
                t('faculty.sortByStart', 'por fecha de inicio'),
                '#10B981',
                sections.events,
              )}
              {renderSection(
                'places',
                t('faculty.sectionHere', 'En este lugar'),
                t('faculty.permanent', 'permanentes'),
                '#0EA5E9',
                sections.places,
              )}
            </div>
          )}
        </div>
      </div>
    </DraggableBottomSheet>
  )
}
