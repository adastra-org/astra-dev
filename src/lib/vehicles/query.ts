// Búsqueda y filtros de la sección Vehículos. Puro y sin I/O.

import type { VehicleCategory, VehicleEntry } from './types.ts'

const normalize = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function searchVehicles(
  vehicles: readonly VehicleEntry[],
  query: string,
): VehicleEntry[] {
  const q = normalize(query.trim())
  if (!q) return [...vehicles]
  return vehicles.filter((v) =>
    [v.name, v.model, v.brand, v.gameName, v.handling, v.resource]
      .map(normalize)
      .some((field) => field.includes(q)),
  )
}

export function filterVehicles(
  vehicles: readonly VehicleEntry[],
  opts: { category?: VehicleCategory | null; resource?: string | null },
): VehicleEntry[] {
  return vehicles.filter(
    (v) =>
      (!opts.category || v.category === opts.category) &&
      (!opts.resource || v.resource === opts.resource),
  )
}

export function vehicleCounts(vehicles: readonly VehicleEntry[]): {
  byCategory: Map<VehicleCategory, number>
  resources: string[]
} {
  const byCategory = new Map<VehicleCategory, number>()
  const resources = new Set<string>()
  for (const v of vehicles) {
    byCategory.set(v.category, (byCategory.get(v.category) ?? 0) + 1)
    if (v.resource) resources.add(v.resource)
  }
  return { byCategory, resources: [...resources].sort() }
}
