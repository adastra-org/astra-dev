// Datos de vehículos del server (JSON estático en public/data/vehicles.json,
// generado desde docs/vehiculos/lista-de-vehiculos.csv por scripts/vehicles/generate.ts).

export type VehicleCategory =
  | 'car'
  | 'bike'
  | 'plane'
  | 'boat'
  | 'heli'
  | 'train'
  | 'trailer'
  | 'quad'
  | 'amphibious'
  | 'other'

export interface VehicleEntry {
  /** Nombre de modelo FiveM (modelName): lo que va en /car <model>. */
  model: string
  /** Nombre real derivado del meta (marca + modelo legible); puede ser el codename. */
  name: string
  brand: string
  gameName: string
  handling: string
  /** VEHICLE_TYPE_* crudo del vehicles.meta. */
  type: string
  category: VehicleCategory
  vehicleClass: string
  resource: string
}

export interface VehiclesFile {
  version: 1
  generated: string
  source: string
  total: number
  vehicles: VehicleEntry[]
}

export const spawnCommandOf = (v: VehicleEntry): string => `/car ${v.model}`

const CATEGORIES: readonly VehicleCategory[] = [
  'car',
  'bike',
  'plane',
  'boat',
  'heli',
  'train',
  'trailer',
  'quad',
  'amphibious',
  'other',
]

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export function decodeVehiclesFile(raw: unknown): VehicleEntry[] {
  if (!isRecord(raw) || !Array.isArray(raw.vehicles)) {
    throw new Error('vehicles.json: se esperaba { vehicles: [...] }')
  }
  const out: VehicleEntry[] = []
  for (const item of raw.vehicles) {
    if (!isRecord(item)) continue
    const model = str(item.model)
    if (!model) continue
    const category = str(item.category) as VehicleCategory
    out.push({
      model,
      name: str(item.name) || model,
      brand: str(item.brand),
      gameName: str(item.gameName),
      handling: str(item.handling),
      type: str(item.type),
      category: CATEGORIES.includes(category) ? category : 'other',
      vehicleClass: str(item.vehicleClass),
      resource: str(item.resource),
    })
  }
  return out
}
