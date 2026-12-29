import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { areaAt, buildingAt, useMapping } from '@/features/mapping/useMapping'
import { floorName } from '@/features/mapping/areaStyles'
import { facultyIdAt, useFaculties } from '@/shared/data/facultyStore'
import { currentMap } from '@/shared/lib/mapInstance'
import { useUIStore } from '@/shared/stores/uiStore'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { localizedName } from '@/shared/utils/localized'
import type { NavEndpoint } from '@/shared/utils/routing'

// ─────────────────────────────────────────────────────────────────────────────
// Modo «Elegir en el mapa» (`MapEndpointReticle`).
//
// Retícula en gota al centro del viewport que detecta en vivo el edificio,
// área y facultad reales bajo el centro (respetando `polygon: null`, sin
// inventar contornos) y permite confirmar con un toque.
// ─────────────────────────────────────────────────────────────────────────────

export interface MapEndpointReticleProps {
  field: 'origin' | 'destination'
  onConfirm: (endpoint: NavEndpoint) => void
  onCancel: () => void
}

interface DetectedSpot {
  lat: number
  lng: number
  label: string
  subtitle: string
  facultyId: string | null
  buildingId: string | null
  floor: number | null
}

export function MapEndpointReticle({ field, onConfirm, onCancel }: MapEndpointReticleProps) {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const { mapping } = useMapping()
  const activeFloor = useUIStore((s) => s.activeFloor)

  const resolveAt = useCallback(
    (lng: number, lat: number): DetectedSpot => {
      const building = buildingAt(mapping.buildings, lng, lat)
      const detectedFloor = building ? (activeFloor ?? building.default_floor ?? GROUND_LEVEL) : null
      const area = areaAt(mapping.areas, lng, lat, detectedFloor)
      const facId = building?.faculty_id ?? area?.faculty_id ?? facultyIdAt(lat, lng)
      const faculty = facId ? faculties.find((f) => f.id === facId) : undefined

      const floorLabel =
        building && detectedFloor !== null
          ? floorName(
              detectedFloor,
              mapping.floors.find(
                (f) => f.building_id === building.id && f.level === detectedFloor,
              )?.label ?? null,
            )
          : null

      if (area && area.name.trim() !== '' && area.name !== 'Sin definir') {
        const sub = [
          building?.short_name || building?.name,
          floorLabel,
          !building && faculty ? localizedName(faculty, i18n.language) : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return {
          lat,
          lng,
          label: area.name,
          subtitle: sub,
          facultyId: facId,
          buildingId: building?.id ?? area.building_id,
          floor: detectedFloor,
        }
      }

      if (building) {
        const sub = [floorLabel, faculty ? localizedName(faculty, i18n.language) : null]
          .filter(Boolean)
          .join(' · ')
        return {
          lat,
          lng,
          label: building.name,
          subtitle: sub,
          facultyId: building.faculty_id,
          buildingId: building.id,
          floor: detectedFloor,
        }
      }

      if (faculty) {
        return {
          lat,
          lng,
          label: localizedName(faculty, i18n.language),
          subtitle: t('wayfinder.exteriorLabel', 'Exterior'),
          facultyId: faculty.id,
          buildingId: null,
          floor: null,
        }
      }

      return {
        lat,
        lng,
        label: t('wayfinder.mapPoint', 'Punto en el mapa'),
        subtitle: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        facultyId: null,
        buildingId: null,
        floor: null,
      }
    },
    [mapping.buildings, mapping.areas, mapping.floors, activeFloor, faculties, i18n.language, t],
  )

  const [spot, setSpot] = useState<DetectedSpot>(() => {
    const center = currentMap()?.getCenter()
    if (center) return resolveAt(center.lng, center.lat)
    return resolveAt(-70.66105, -33.45276)
  })

  useEffect(() => {
    const map = currentMap()
    if (!map) return
    const sync = () => {
      const c = map.getCenter()
      setSpot(resolveAt(c.lng, c.lat))
    }
    sync()
    map.on('move', sync)
    map.on('moveend', sync)
    return () => {
      map.off('move', sync)
      map.off('moveend', sync)
    }
  }, [resolveAt])

  const isOrigin = field === 'origin'
  const pinHex = isOrigin ? '#2563EB' : '#C22B38'

  const handleConfirm = () => {
    onConfirm({
      kind: 'coord',
      label: spot.label,
      subtitle: spot.subtitle,
      lat: spot.lat,
      lng: spot.lng,
      facultyId: spot.facultyId,
      buildingId: spot.buildingId,
      floor: spot.floor,
    })
  }

  return (
    <>
      {/* Retícula central fija: la persona mueve el mapa por debajo */}
      <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
        <div className="relative -mt-[38px] flex flex-col items-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 28 38"
            width="28"
            height="38"
            className="reticle-float drop-shadow-[0_6px_12px_rgba(28,25,23,0.28)]"
          >
            <path
              d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9 11.4 21.1 12 21.7a.7.7 0 0 0 1 0c.6-.6 12-12.7 12-21.7C26.5 7.1 20.9 1.5 14 1.5Z"
              fill={pinHex}
              stroke="#ffffff"
              strokeWidth="2"
            />
            <circle cx="14" cy="14" r="4.2" fill="#ffffff" />
          </svg>
          <div className="relative -mt-0.5 h-1.5 w-4">
            <div
              className="absolute inset-0 rounded-full opacity-30"
              style={{ backgroundColor: pinHex }}
            />
            <div
              className="reticle-pulse-ring absolute inset-[-3px] rounded-full"
              style={{ backgroundColor: pinHex }}
            />
          </div>
        </div>
      </div>

      {/* Tarjeta inferior de confirmación */}
      <div className="pointer-events-auto absolute bottom-4 inset-x-3 z-30 animate-fade-up sm:left-4 sm:right-auto sm:w-[380px]">
        <div className="nav-card flex flex-col gap-3.5 rounded-[24px] p-4 shadow-[0_14px_36px_rgba(25,26,32,0.16)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-semibold tracking-tight ${
                    isOrigin ? 'text-[var(--nav-blue)]' : 'text-[var(--nav-red)]'
                  }`}
                >
                  {isOrigin
                    ? t('wayfinder.reticleOriginTitle', 'Punto de partida')
                    : t('wayfinder.reticleDestTitle', 'Punto de destino')}
                </span>
                {spot.floor !== null && (
                  <span className="text-[11px] font-medium tabular-nums text-[var(--nav-quiet)]">
                    · {spot.floor < 0 ? `S${Math.abs(spot.floor)}` : `P${spot.floor}`}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-[15px] font-semibold tracking-tight text-[var(--nav-ink)]">
                {spot.label}
              </p>
              <p className="mt-0.5 truncate text-xs text-[var(--nav-quiet)]">
                {spot.subtitle ||
                  t(
                    'wayfinder.reticleHint',
                    'Mueve el mapa bajo el marcador para fijar el punto exacto',
                  )}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="nav-surface flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full text-xs font-semibold hover:bg-[var(--nav-wash)]"
            >
              {t('common.cancel', 'Cancelar')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className={`nav-btn-primary flex h-10 flex-[2] cursor-pointer items-center justify-center text-xs ${
                isOrigin ? '!bg-[#2563EB]' : ''
              }`}
            >
              {t('wayfinder.reticleConfirm', 'Confirmar punto')}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
