import type { Building } from '@/shared/types/database'
import { foldText } from '@/shared/utils/text'

/**
 * Id de un edificio nuevo que no choca con ninguno de la facultad: dos con
 * nombre parecido («Edificio», «Edificio 2») daban el mismo slug.
 */
export function uniqueBuildingId(
  facultyId: string,
  source: string,
  existing: Pick<Building, 'id'>[],
): string {
  const base = slugify(facultyId, source)
  const taken = new Set(existing.map((b) => b.id))
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

export function slugify(facultyId: string, source: string): string {
  const slug = foldText(source)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `${facultyId}-${slug || Date.now().toString(36)}`
}
