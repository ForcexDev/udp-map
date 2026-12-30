import { Building2, DoorOpen, GraduationCap, Landmark, MapPin } from 'lucide-react'
import { categoryById } from '@/shared/data/campusData'

export type PlaceBadgeKind =
  | 'faculty'
  | 'building'
  | 'room'
  | 'pin'
  | 'entrance'
  | 'area'
  | 'address'

export interface PlaceBadgeProps {
  kind: PlaceBadgeKind
  categoryId?: string | null
  /** `sm` = 28 px (buscador del mapa), `md` = 32 px (selector de rutas). */
  size?: 'sm' | 'md'
}

/**
 * Insignia de ícono unificada para resultados de búsqueda (`MapSearch` y `EndpointPicker`).
 *
 * - Pines con categoría reconocida usan el mismo SVG y color del marcador en el mapa
 *   (Entrada, Casino, Comida, Biblioteca, Feria, Ping Pong, Sala, etc.).
 * - Facultades llevan `Landmark`, edificios `Building2`, salas `GraduationCap` y
 *   direcciones/áreas `MapPin`.
 */
export function PlaceBadge({ kind, categoryId, size = 'md' }: PlaceBadgeProps) {
  const box = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8'
  const iconPx = size === 'sm' ? 14 : 16

  const cat = categoryId ? categoryById(categoryId) : undefined
  if (cat?.svgPath) {
    return (
      <span
        className={`flex ${box} shrink-0 items-center justify-center rounded-full`}
        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
      >
        <svg
          viewBox="0 0 24 24"
          width={iconPx}
          height={iconPx}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d={cat.svgPath} />
        </svg>
      </span>
    )
  }

  let icon: React.ReactNode
  switch (kind) {
    case 'faculty':
      icon = <Landmark size={iconPx} strokeWidth={1.9} aria-hidden="true" />
      break
    case 'building':
      icon = <Building2 size={iconPx} strokeWidth={1.9} aria-hidden="true" />
      break
    case 'room':
      icon = <GraduationCap size={iconPx} strokeWidth={1.9} aria-hidden="true" />
      break
    case 'entrance':
      icon = <DoorOpen size={iconPx} strokeWidth={1.9} aria-hidden="true" />
      break
    default:
      icon = <MapPin size={iconPx} strokeWidth={1.9} aria-hidden="true" />
      break
  }

  return (
    <span
      className={`flex ${box} shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-700 dark:bg-white/[0.08] dark:text-stone-200`}
    >
      {icon}
    </span>
  )
}
