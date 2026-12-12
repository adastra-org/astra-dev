// CSV (docs/vehiculos/lista-de-vehiculos.csv, versión cruda sin deduplicar) →
// entradas únicas por modelo para public/data/vehicles.json. Puro: texto entra,
// entradas salen. La deduplicación replica el criterio de la lista publicada:
// gana la definición con mejor fuente de nombre real; ante empate, el resource
// principal (Vehiculos) antes que las copias de prueba.

import type { VehicleCategory, VehicleEntry } from './types.ts'

type Row = Record<string, string>

export function parseCsv(text: string): Row[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
      continue
    }
    if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      field = ''
      rows.push(row)
      row = []
    } else {
      field += c
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''))
  if (!head) return []
  return body.map((cells) =>
    Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])),
  )
}

export function categoryOf(type: string): VehicleCategory {
  switch (type) {
    case 'VEHICLE_TYPE_CAR':
      return 'car'
    case 'VEHICLE_TYPE_BIKE':
      return 'bike'
    case 'VEHICLE_TYPE_PLANE':
      return 'plane'
    case 'VEHICLE_TYPE_BOAT':
      return 'boat'
    case 'VEHICLE_TYPE_HELI':
      return 'heli'
    case 'VEHICLE_TYPE_TRAIN':
      return 'train'
    case 'VEHICLE_TYPE_TRAILER':
      return 'trailer'
    case 'VEHICLE_TYPE_QUADBIKE':
      return 'quad'
    case 'VEHICLE_TYPE_AMPHIBIOUS_AUTOMOBILE':
      return 'amphibious'
    default:
      return 'other'
  }
}

const SOURCE_RANK: Record<string, number> = {
  'textentry (vehicle_names.lua/names.lua, no cargado)': 0,
  'gameName legible en vehicles.meta': 1,
  'gameName distinto del modelName en vehicles.meta': 2,
  'solo codename en vehicles.meta': 3,
}

const RESOURCE_RANK: Record<string, number> = {
  Vehiculos: 0,
  Facciones: 1,
  Nuevos: 2,
  uwuautos: 3,
  Pruebas: 4,
}

function rankOf(row: Row): number {
  return SOURCE_RANK[row.fuente_nombre ?? ''] ?? 9
}
function resourceRankOf(row: Row): number {
  return RESOURCE_RANK[row.resource ?? ''] ?? 9
}

export function vehiclesFromCsv(text: string): VehicleEntry[] {
  const byModel = new Map<string, Row>()
  for (const row of parseCsv(text)) {
    if (row.estado !== 'activo' || !row.model) continue
    const key = row.model.toLowerCase()
    const current = byModel.get(key)
    if (!current) {
      byModel.set(key, row)
      continue
    }
    const better =
      rankOf(row) < rankOf(current) ||
      (rankOf(row) === rankOf(current) &&
        (resourceRankOf(row) < resourceRankOf(current) ||
          (resourceRankOf(row) === resourceRankOf(current) &&
            (row.file ?? '').localeCompare(current.file ?? '') < 0)))
    if (better) byModel.set(key, row)
  }
  return [...byModel.values()]
    .map((row) => ({
      model: row.model as string,
      name: row.nombre_real || (row.model as string),
      brand: row.marca_real ?? '',
      gameName: row.gameName ?? '',
      handling: row.handling ?? '',
      type: row.type ?? '',
      category: categoryOf(row.type ?? ''),
      vehicleClass: row.vehicleClass ?? '',
      resource: row.resource ?? '',
    }))
    .sort((a, b) => a.model.toLowerCase().localeCompare(b.model.toLowerCase()))
}
