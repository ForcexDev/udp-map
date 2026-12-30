import type { Polygon } from 'geojson'
import { polygonCentroid } from '@/shared/utils/geometry'
import { length, makeProjection, unit } from '@/shared/utils/indoor/projection'

export interface LabelPlace {
  id: string
  polygon: Polygon
}

export interface LabelCaster extends LabelPlace {
  heightM: number
}

/**
 * Qué nombres quedan detrás de un edificio.
 *
 * MapLibre pinta los textos encima de todo volumen: sin esto, «Casino y Kiosco»
 * aparece escrito sobre el frontis de Ejército 441. Se lanza un rayo desde el
 * suelo del nombre hacia la cámara y se mira si un edificio ajeno lo corta.
 *
 * Usa la posición real de la cámara y no solo su inclinación: de cerca, el
 * ángulo cambia mucho entre el centro y el borde de la pantalla.
 */
export function occludedLabels(
  labels: LabelPlace[],
  casters: LabelCaster[],
  camera: { lng: number; lat: number; altitudeM: number },
): string[] {
  if (!(camera.altitudeM > 0)) return []
  return labels
    .filter((label) => {
      const [lng, lat] = polygonCentroid(label.polygon)
      const plane = makeProjection({ lng, lat })
      const toCamera = plane.toLocal(camera.lng, camera.lat)
      const distance = length(toCamera)
      // Casi en vertical no hay nada que se interponga.
      if (distance < 1) return false
      const dir = unit(toCamera)
      /** Cuántos metros de sombra visual hace cada metro de altura. */
      const reach = distance / camera.altitudeM
      return casters.some((caster) => {
        if (caster.id === label.id) return false
        const ring = (caster.polygon.coordinates[0] ?? []).map((c) => plane.toLocal(c[0], c[1]))
        return ring.slice(1).some((b, i) => {
          const a = ring[i]
          const e = { x: b.x - a.x, y: b.y - a.y }
          const cross = dir.x * e.y - dir.y * e.x
          if (Math.abs(cross) < 1e-9) return false
          const along = (a.x * e.y - a.y * e.x) / cross
          const onEdge = (a.x * dir.y - a.y * dir.x) / cross
          return along > 0 && along < caster.heightM * reach && onEdge >= 0 && onEdge <= 1
        })
      })
    })
    .map((label) => label.id)
}
