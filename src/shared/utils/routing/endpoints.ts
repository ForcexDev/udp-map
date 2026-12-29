import type { Area, Building, Faculty, Pin } from '@/shared/types/database'
import { polygonCentroid } from '@/shared/utils/geometry'
import type { NavEndpoint } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Constructores livianos de `NavEndpoint` para puntos de entrada UI
// (`PinDetail`, `FacultyDetail`, `MapPage`).
//
// Vive aislado de `graphBuilder.ts` y `router.ts` para que las vistas de `/mapa`
// puedan abrir indicaciones sin arrastrar el motor de ruteo al bundle inicial.
// ─────────────────────────────────────────────────────────────────────────────

export function endpointFromPin(
  pin: Pin,
  subtitle?: string,
): Extract<NavEndpoint, { kind: 'pin' }> {
  return {
    kind: 'pin',
    pinId: pin.id,
    label: pin.title,
    subtitle: subtitle || undefined,
    lat: pin.lat,
    lng: pin.lng,
    facultyId: pin.faculty_id,
    buildingId: pin.building_id,
    floor: pin.floor,
    floorTo: pin.floor_to ?? null,
    roomCode: pin.room_code,
    categoryId: pin.category_id,
    areaId: pin.area_id,
  }
}

export function endpointFromFaculty(
  faculty: Faculty,
  label?: string,
  subtitle?: string,
): Extract<NavEndpoint, { kind: 'faculty' }> {
  return {
    kind: 'faculty',
    facultyId: faculty.id,
    label: label ?? faculty.name,
    subtitle: subtitle || undefined,
    lat: faculty.lat,
    lng: faculty.lng,
  }
}

export function endpointFromBuilding(
  building: Building,
  subtitle?: string,
): Extract<NavEndpoint, { kind: 'building' }> {
  const [lng, lat] = polygonCentroid(building.footprint)
  return {
    kind: 'building',
    buildingId: building.id,
    facultyId: building.faculty_id,
    label: building.name,
    subtitle: subtitle || undefined,
    lat,
    lng,
  }
}

export function endpointFromArea(
  area: Area,
  subtitle?: string,
): Extract<NavEndpoint, { kind: 'area' }> {
  const [lng, lat] = polygonCentroid(area.polygon)
  return {
    kind: 'area',
    areaId: area.id,
    facultyId: area.faculty_id,
    buildingId: area.building_id,
    floor: area.floor,
    label: area.name,
    subtitle: subtitle || undefined,
    lat,
    lng,
  }
}
