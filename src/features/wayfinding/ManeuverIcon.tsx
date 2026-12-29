import type { SVGProps } from 'react'
import type { MilestoneKind, RouteStage, RouteStepIcon } from '@/shared/utils/routing'

// ─────────────────────────────────────────────────────────────────────────────
// Biblioteca SVG geométrica para maniobras e hitos de navegación.
//
// Todos los íconos comparten rejilla 24×24, extremos redondeados y peso de
// trazo consistente para leerse igual de nítidos a 14 px («Luego»), 18 px
// (lista de pasos) y 28 px (banner activo). Cero emojis como sistema de íconos.
// ─────────────────────────────────────────────────────────────────────────────

export type ManeuverIconName =
  | RouteStepIcon
  | MilestoneKind
  | RouteStage['kind']
  | 'stairs'
  | 'building'
  | 'crosswalk'
  | 'warning'

export interface ManeuverIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  icon: ManeuverIconName
  size?: number
  strokeWidth?: number
}

function resolveIcon(source: ManeuverIconName): Exclude<ManeuverIconName, 'origin' | 'destination' | 'outdoor' | 'indoor' | 'vertical'> {
  switch (source) {
    case 'origin':
      return 'depart'
    case 'destination':
      return 'arrive'
    case 'outdoor':
      return 'straight'
    case 'indoor':
      return 'building'
    case 'vertical':
      return 'stairs'
    default:
      return source
  }
}

export function ManeuverIcon({
  icon,
  size = 20,
  strokeWidth = 2.25,
  className = '',
  ...rest
}: ManeuverIconProps) {
  const canonical = resolveIcon(icon)
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className: `shrink-0 ${className}`.trim(),
    ...rest,
  }

  switch (canonical) {
    case 'straight':
      return (
        <svg {...common}>
          <path d="M12 19V5" />
          <path d="M7.5 9.5 12 5l4.5 4.5" />
        </svg>
      )

    case 'slight-left':
      return (
        <svg {...common}>
          <path d="M15 19v-5.5a3 3 0 0 0-.88-2.12L8 5.25" />
          <path d="M8 10.5V5.25h5.25" />
        </svg>
      )

    case 'slight-right':
      return (
        <svg {...common}>
          <path d="M9 19v-5.5a3 3 0 0 1 .88-2.12L16 5.25" />
          <path d="M16 10.5V5.25h-5.25" />
        </svg>
      )

    case 'left':
      return (
        <svg {...common}>
          <path d="M16 19v-7a3 3 0 0 0-3-3H5" />
          <path d="M9.5 4.5 5 9l4.5 4.5" />
        </svg>
      )

    case 'right':
      return (
        <svg {...common}>
          <path d="M8 19v-7a3 3 0 0 1 3-3h8" />
          <path d="M14.5 4.5 19 9l-4.5 4.5" />
        </svg>
      )

    case 'uturn':
      return (
        <svg {...common}>
          <path d="M16 19V9a4 4 0 0 0-8 0v8" />
          <path d="M4.5 13.5 8 17l3.5-3.5" />
        </svg>
      )

    case 'depart':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 3.5v3" />
          <path d="M12 17.5v3" />
          <path d="M3.5 12h3" />
          <path d="M17.5 12h3" />
        </svg>
      )

    case 'arrive':
      return (
        <svg {...common}>
          <path d="M12 20.5s6.5-5.6 6.5-11A6.5 6.5 0 1 0 5.5 9.5c0 5.4 6.5 11 6.5 11Z" />
          <path d="m9.25 9.75 1.85 1.85 3.65-3.65" />
        </svg>
      )

    case 'entrance':
      return (
        <svg {...common}>
          <path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5" />
          <path d="M3.5 12h11" />
          <path d="m11 8.5 3.5 3.5-3.5 3.5" />
        </svg>
      )

    case 'exit':
      return (
        <svg {...common}>
          <path d="M11 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5" />
          <path d="M10 12h10.5" />
          <path d="m17 8.5 3.5 3.5-3.5 3.5" />
        </svg>
      )

    case 'ramp':
      return (
        <svg {...common}>
          <path d="M3.5 18.5h17" />
          <path d="M4.5 15.5 19.5 7.5" />
          <path d="M15 6.75 19.5 7.5 18 11.75" />
        </svg>
      )

    case 'elevator':
      return (
        <svg {...common}>
          <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
          <path d="m9.5 10 2.5-2.75L14.5 10" />
          <path d="m9.5 14 2.5 2.75L14.5 14" />
        </svg>
      )

    case 'stairs':
    case 'stairs-up':
      return (
        <svg {...common}>
          <path d="M4 19h4v-4h4v-4h4V7h4" />
          <path d="M5 10.5 10.5 5" />
          <path d="M6.5 5h4v4" />
        </svg>
      )

    case 'stairs-down':
      return (
        <svg {...common}>
          <path d="M4 19h4v-4h4v-4h4V7h4" />
          <path d="M10.5 5 5 10.5" />
          <path d="M9 10.5H5v-4" />
        </svg>
      )

    case 'building':
      return (
        <svg {...common}>
          <path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V20" />
          <path d="M3.5 20h17" />
          <path d="M9.5 8.5h.01M14.5 8.5h.01M9.5 12.5h.01M14.5 12.5h.01" />
          <path d="M10.5 20v-4h3v4" />
        </svg>
      )

    case 'courtyard':
      return (
        <svg {...common}>
          <path d="M12 19v-5" />
          <path d="M12 14a4.5 4.5 0 1 0-4.2-6.1A3.5 3.5 0 0 0 8.5 14h7a3.25 3.25 0 0 0 .5-6.46A4.5 4.5 0 0 0 12 14Z" />
          <path d="M5 19h14" />
        </svg>
      )

    case 'crossing':
    case 'crosswalk':
      return (
        <svg {...common}>
          <path d="M4.5 7h3M10.5 7h3M16.5 7h3" />
          <path d="M4.5 12h3M10.5 12h3M16.5 12h3" />
          <path d="M4.5 17h3M10.5 17h3M16.5 17h3" />
        </svg>
      )

    case 'warning':
      return (
        <svg {...common}>
          <path d="M10.45 4.6 3.3 17.2A1.75 1.75 0 0 0 4.82 19.8h14.36a1.75 1.75 0 0 0 1.52-2.6L13.55 4.6a1.75 1.75 0 0 0-3.1 0Z" />
          <path d="M12 9.5v4" />
          <path d="M12 16.5h.01" />
        </svg>
      )
  }
}
