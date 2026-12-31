import { CAMPUSES } from '@/shared/data/campusData'
import { udpAddresses, type CampusAddress } from '@/shared/data/udpAddresses'
import type { Building, Faculty } from '@/shared/types/database'
import { foldText } from '@/shared/utils/text'
import { localizedName } from '@/shared/utils/localized'

export function normalizePlace(value: string) {
  const text = foldText(value)
    .replace(/\b([a-z])\.\s*([a-z])\.\s*([a-z])\b/g, '$1$2$3')
    .replace(/\b(?:avenida|avda|av|calle|nro|numero|n[°º]|n(?=\s*\d))(?=[^a-z]|$)/g, ' ')
    .replace(/\bejercito\s+libertador\b/g, 'ejercito')
    .replace(/\brodriguez\s+sur\b/g, 'rodriguez')
    .replace(/\bbelgrano\s*432\b/g, 'vergara 432')
    .replace(/\bsalas\b/g, 'sala')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return text || (/^(av|avda|avenida)\.?$/i.test(value.trim()) ? 'av' : '')
}

// Los anexos como V432-SE se buscan también por «Vergara 432 SE».
// El prefijo solo amplía la búsqueda. El destino siempre es la huella propia.
function buildingAddress(b: Building) {
  const code = b.short_name?.toUpperCase().match(/^([A-Z]\d+)-.+/)?.[1]
  if (!code) return
  return udpAddresses.find(
    (a) => (a.parent ?? a.faculty) === b.faculty_id && a.aliases.includes(code),
  )
}

function buildingLabels(b: Building) {
  const address = buildingAddress(b)
  const expanded = address && b.short_name ? b.short_name.replace(/^[^-]+/, address.street) : ''
  return [b.name, b.short_name || '', ...b.aliases, expanded].filter(Boolean)
}

function findBuilding(entry: CampusAddress, buildings: Building[]) {
  // Solo una coincidencia inequívoca permite centrar una huella. Una sigla
  // de facultad o un prefijo como E278 no identifica por sí solo un ala.
  const keys = [
    normalizePlace(entry.street),
    ...entry.aliases.filter((a) => /^[A-Z]\d+$/.test(a)).map(normalizePlace),
  ]
  const matches = buildings.filter(
    (b) =>
      (!entry.parent || b.faculty_id === entry.parent) &&
      buildingLabels(b).some((label) => keys.includes(normalizePlace(label))),
  )
  return matches.length === 1 ? matches[0] : undefined
}

export interface PlaceResult {
  title: string
  address: string
  campus: string
  faculty?: Faculty
  building?: Building
  byAddress: boolean
  score: number
}

export function searchPlaces(
  faculties: Faculty[],
  buildings: Building[],
  raw: string,
  language: string,
  scope: 'map' | 'faculties' = 'map',
) {
  const q = normalizePlace(raw)
  const words = q.split(' ').filter((w) => w !== 'udp')
  if (raw.trim() && !q) return []
  const results: PlaceResult[] = []
  const used = new Set<string>()
  // «FIC» también aparece dentro de «oficina» y «edificio».
  const matchesWords = (value: string) =>
    words.every((word) =>
      /^[a-z]{1,3}$/.test(word) ? (' ' + value).includes(' ' + word) : value.includes(word),
    )

  function add(entry: CampusAddress | undefined, faculty?: Faculty, building?: Building) {
    const parent = faculties.find((f) => f.id === (entry?.parent ?? building?.faculty_id))
    const campus =
      CAMPUSES.find(
        (c) => c.id === (faculty?.campus_id ?? parent?.campus_id ?? entry?.campus ?? 'ejercito'),
      )?.name ?? ''
    const title = faculty ? localizedName(faculty, language) : (entry?.unit ?? building?.name ?? '')
    const street = entry?.street ?? (building && buildingAddress(building)?.street) ?? ''
    const labels = [
      title,
      entry?.unit,
      street,
      ...(entry?.aliases ?? []),
      faculty?.name,
      faculty?.name_en,
      ...(building ? buildingLabels(building) : []),
    ]
      .filter((s): s is string => !!s)
      .map(normalizePlace)
    const normalizedStreet = normalizePlace(street)
    const compact = normalizedStreet.replaceAll(' ', '')
    const number = street.split(' ').at(-1)
    const exactAddress = !!q && (q === number || q.replaceAll(' ', '') === compact)
    // Conserva también la forma larga para buscar por «Libertador» o «Sur».
    const streetLabels = [normalizedStreet, foldText(street), compact]
    const context = normalizePlace(
      [
        campus,
        parent?.name,
        parent?.name_en,
        entry?.parent && udpAddresses.find((a) => a.faculty === entry.parent)?.aliases.join(' '),
        campus.includes('Huechuraba') ? '' : 'Santiago Centro',
      ].join(' '),
    )
    const haystack = [...labels, ...streetLabels, context].join(' ')
    if (q && !exactAddress && !matchesWords(haystack)) return
    const byAddress =
      !!entry && (exactAddress || (q.length >= 2 && streetLabels.some((s) => s.includes(q))))
    let score = 3
    if (!q || exactAddress || labels.includes(q)) score = 0
    else if (byAddress || labels.some((l) => l.startsWith(q))) score = 1
    else if (labels.some((l) => l.includes(q))) score = 2
    results.push({
      title,
      address: street || (parent ? localizedName(parent, language) : ''),
      campus,
      faculty,
      building,
      byAddress,
      score,
    })
  }

  for (const f of faculties) {
    add(
      udpAddresses.find((a) => a.faculty === f.id),
      f,
    )
  }
  if (scope === 'faculties' && q) {
    // La ficha sigue siendo única. Al buscar por un acceso secundario
    // (`parent` o `access.secondary`), mostramos y copiamos la dirección encontrada.
    // En empate gana la principal.
    for (const entry of udpAddresses) {
      if (entry.parent) {
        const owner = faculties.find((f) => f.id === entry.parent)
        if (owner) add(entry, owner)
      }
      if (entry.faculty && entry.access?.secondary?.length) {
        const owner = faculties.find((f) => f.id === entry.faculty)
        if (!owner) continue
        for (const secStreet of entry.access.secondary) {
          add({ ...entry, street: secStreet, aliases: [] }, owner)
        }
      }
    }
    results.sort((a, b) => a.score - b.score || Number(b.byAddress) - Number(a.byAddress))
    return results.filter((r, i) => results.findIndex((other) => other.faculty === r.faculty) === i)
  }
  if (!q) return results.sort((a, b) => a.title.localeCompare(b.title, 'es'))
  // Accesos secundarios reales por otra calle (p. ej. Biblioteca por Ejército 333,
  // Salud por Ejército 278 o Grajales 1727, FAE por La Rinconada 4750): se indexan
  // si coinciden por calle/número y no tienen ya una entrada `unit` propia.
  for (const entry of udpAddresses) {
    if (!entry.faculty || !entry.access?.secondary?.length) continue
    const owner = faculties.find((f) => f.id === entry.faculty)
    if (!owner) continue
    for (const secStreet of entry.access.secondary) {
      const hasUnit = udpAddresses.some(
        (u) =>
          u.unit &&
          u.parent === owner.id &&
          normalizePlace(u.street) === normalizePlace(secStreet),
      )
      if (hasUnit) continue
      const normSec = normalizePlace(secStreet)
      const secMatch =
        normSec.includes(q) ||
        foldText(secStreet).includes(q) ||
        normSec.replaceAll(' ', '').includes(q.replaceAll(' ', '')) ||
        secStreet.split(' ').at(-1) === q
      if (!secMatch) continue
      const alreadySame = results.some(
        (r) => r.faculty?.id === owner.id && normalizePlace(r.address) === normSec,
      )
      if (!alreadySame) {
        add({ ...entry, street: secStreet, aliases: [] }, owner)
      }
    }
  }
  for (const entry of udpAddresses) {
    if (!entry.unit) continue
    const building = findBuilding(entry, buildings)
    if (building) used.add(building.id)
    add(entry, undefined, building)
  }
  if (q.length >= 2) {
    for (const b of buildings) {
      if (used.has(b.id)) continue
      const primary = udpAddresses.find((a) => a.faculty === b.faculty_id)
      if (
        primary &&
        results.some((r) => r.faculty?.id === b.faculty_id) &&
        findBuilding(primary, [b])
      )
        continue
      const labels = buildingLabels(b).map(normalizePlace).join(' ')
      if (!matchesWords(labels)) continue
      add(undefined, undefined, b)
    }
  }
  return results.sort(
    (a, b) =>
      a.score - b.score ||
      Number(b.byAddress) - Number(a.byAddress) ||
      (a.byAddress ? a.address.localeCompare(b.address, 'es', { numeric: true }) : 0) ||
      Number(!!(b.faculty || b.building)) - Number(!!(a.faculty || a.building)) ||
      a.title.localeCompare(b.title, 'es'),
  )
}
