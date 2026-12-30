// Versión de la aplicación: SemVer en package.json más el commit del build.
//
// `package.json` es la única fuente del número. Antes se mostraba
// MAJOR.MINOR+COMMITS, pero Vercel clona con historial corto y el contador salía
// siempre +10: dos despliegues distintos parecían el mismo. El SHA no depende del
// historial, así que identifica el build aunque el número no cambie.
//
// Estas funciones son puras: las usa vite.config.ts en Node y las prueba Vitest.

/** SemVer 2.0 con prerelease opcional (1.0.0, 1.0.0-alpha.1, 1.0.0-rc.2). */
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/

export function isSemver(version: string): boolean {
  return SEMVER.test(version)
}

/**
 * Incrementa en +1 el número de patch conservando el sufijo prerelease si existe
 * (`0.9.0-alpha` → `0.9.1-alpha`, `1.2.3` → `1.2.4`).
 */
export function bumpPatchVersion(version: string): string {
  const match = SEMVER.exec(version)
  if (!match) {
    throw new Error(`Versión no válida para bump de patch: "${version}"`)
  }
  const [, major, minor, patch, prerelease] = match
  const next = `${major}.${minor}.${Number(patch) + 1}`
  return prerelease ? `${next}-${prerelease}` : next
}

/**
 * Etiqueta visible: `1.0.0-alpha.1+a1b2c3d`. Es la notación de metadatos de
 * build de SemVer, así que la cadena completa sigue siendo una versión válida.
 */
export function formatAppVersion(version: string, commit: string | null): string {
  return commit ? `${version}+${commit}` : version
}

/** Versión sin metadato de commit (`1.0.0-alpha.2+abc1234` → `1.0.0-alpha.2`). */
export function shortAppVersion(version: string): string {
  const plus = version.indexOf('+')
  return plus === -1 ? version : version.slice(0, plus)
}

export interface ReleaseNoteEntry {
  title: string
  version: string | null
  date: string | null
  items: string[]
}

/**
 * Parsea todas las secciones `## ...` de `docs/CHANGELOG.md` para la vista
 * «Notas de versión» en Ajustes y desde el aviso de actualización.
 */
export function parseChangelog(changelog: string): ReleaseNoteEntry[] {
  const entries: ReleaseNoteEntry[] = []
  let current: ReleaseNoteEntry | null = null

  for (const line of changelog.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const raw = line.slice(3).trim()
      const sepIdx = raw.indexOf('—')
      const title = (sepIdx === -1 ? raw : raw.slice(0, sepIdx)).trim()
      const date = sepIdx === -1 ? null : raw.slice(sepIdx + 1).trim() || null
      current = {
        title,
        version: headingVersion(line),
        date,
        items: [],
      }
      entries.push(current)
      continue
    }
    if (!current) continue
    const match = /^\s*-\s+(.*\S)\s*$/.exec(line)
    if (match) current.items.push(match[1])
  }

  return entries.filter((e) => e.items.length > 0)
}

/**
 * Puntos de la sección `## <versión>` del CHANGELOG. Solo esa sección llega al
 * aviso de actualización; antes se leían todos los guiones del archivo y el aviso
 * repetía novedades de versiones viejas.
 */
export function changelogSection(changelog: string, version: string): string[] | null {
  const lines = changelog.split(/\r?\n/)
  const start = lines.findIndex((line) => headingVersion(line) === version)
  if (start === -1) return null

  const items: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break
    const match = /^\s*-\s+(.*\S)\s*$/.exec(line)
    if (match) items.push(match[1])
  }
  return items
}

/** Versión de un encabezado `## 1.0.0-alpha.1 — 2026-11-18`, o null. */
export function headingVersion(line: string): string | null {
  const match = /^##\s+(\S+)/.exec(line)
  return match && isSemver(match[1]) ? match[1] : null
}
