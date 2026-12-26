import type { PinType } from '@/shared/types/database'

export interface PinShareInput {
  type: PinType
  title: string
  description?: string | null
  typeLabel: string
  categoryName?: string | null
  eventDate?: string | null
  facultyName?: string | null
  floorLabel?: string | null
  roomCode?: string | null
  url: string
}

const MAX_SHARE_DESC = 160

function trimDescription(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  if (clean.length <= MAX_SHARE_DESC) return clean
  return `${clean.slice(0, MAX_SHARE_DESC - 1).trimEnd()}…`
}

/**
 * Quita el primer segmento de `indoorParts` cuando repite el nombre de la
 * facultad (p. ej. "Comunicación y Letras" dentro de "Facultad de Comunicación
 * y Letras" al usar Pisos rápidos).
 */
export function dedupeIndoorParts(
  facultyName: string | null | undefined,
  indoorParts: string[],
): string[] {
  const fac = (facultyName ?? '').trim().toLowerCase()
  if (!fac) return indoorParts
  return indoorParts.filter((part, idx) => {
    if (idx !== 0) return true
    const clean = part.trim().toLowerCase()
    return !(clean === fac || fac.includes(clean))
  })
}

/**
 * Formato limpio y compacto para compartir un pin en WhatsApp, Telegram o
 * portapapeles:
 *
 *   Charla — Democracia en la era de la IA
 *   Facultad de Comunicación y Letras · 14 ene, 09:00 - 16:00
 *   1ra Conferencia de Comunicación Política
 *
 *   https://udp-map.vercel.app/mapa?pin=...
 */
export function buildPinShareText(input: PinShareInput): string {
  const title = input.title.trim()
  const lead = input.categoryName?.trim() || input.typeLabel.trim()
  const headline = `${lead} — ${title}`

  const metaPieces: string[] = []
  const faculty = input.facultyName?.trim()
  if (faculty && faculty.toLowerCase() !== title.toLowerCase()) {
    metaPieces.push(faculty)
  }
  const floor = input.floorLabel?.trim()
  if (floor) metaPieces.push(floor)
  const room = input.roomCode?.trim()
  if (room && room.toLowerCase() !== title.toLowerCase()) metaPieces.push(room)
  const date = input.eventDate?.trim()
  if (date) metaPieces.push(date)

  const description = trimDescription(input.description)

  const bodyLines = [headline]
  if (metaPieces.length > 0) bodyLines.push(metaPieces.join(' · '))
  if (description && description.toLowerCase() !== title.toLowerCase()) {
    bodyLines.push(description)
  }

  return `${bodyLines.join('\n')}\n\n${input.url}`
}
