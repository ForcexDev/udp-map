import type { PinType } from '@/shared/types/database'

export interface PinShareInput {
  type: PinType
  title: string
  description?: string | null
  typeLabel: string
  categoryName?: string | null
  eventDate?: string | null
  locationParts?: string[]
  roomCode?: string | null
  ctaLabel: string
}

const MAX_SHARE_DESC = 180

function trimDescription(raw: string | null | undefined): string | null {
  if (!raw) return null
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  if (clean.length <= MAX_SHARE_DESC) return clean
  return `${clean.slice(0, MAX_SHARE_DESC - 1).trimEnd()}…`
}

/**
 * Construye el texto al compartir un pin (WhatsApp, Telegram, portapapeles).
 *
 * `navigator.share({ title, text, url })` en Android/WhatsApp suele ignorar
 * `title` y concatenar solo `text + " " + url`. Incluir el tipo/categoría
 * («Evento · Feria», «Lugar · Biblioteca»), el título, la fecha/ubicación, la
 * descripción y un cierre «Ver en UDP Map:» evita mensajes sin título o con el
 * enlace pegado al final de la descripción.
 */
export function buildPinShareText(input: PinShareInput): string {
  const title = input.title.trim()
  const header = input.categoryName ? `${input.typeLabel} · ${input.categoryName}` : input.typeLabel

  const locationPieces: string[] = []
  for (const part of input.locationParts ?? []) {
    const clean = part.trim()
    if (!clean) continue
    // Evita repetir el nombre cuando el pin se llama igual que la facultad.
    if (clean.toLowerCase() === title.toLowerCase()) continue
    if (!locationPieces.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      locationPieces.push(clean)
    }
  }
  if (input.roomCode?.trim()) {
    const code = input.roomCode.trim()
    if (!locationPieces.some((p) => p.toLowerCase() === code.toLowerCase())) {
      locationPieces.push(code)
    }
  }

  const metaPieces = [input.eventDate?.trim() || null, ...locationPieces].filter(Boolean)
  const description = trimDescription(input.description)

  const lines = [header, title]
  if (metaPieces.length > 0) lines.push(metaPieces.join(' · '))
  if (description) lines.push(description)
  lines.push(input.ctaLabel)

  return lines.join('\n')
}
