// Carga de public/data/vehicles.json (estático, emitido tal cual al dist).
// Caché de módulo con fetch inyectable, mismo patrón que lib/natives/data.ts.

import { decodeVehiclesFile, type VehicleEntry } from './types.ts'

type Fetch = typeof fetch

const base = (): string => import.meta.env?.BASE_URL ?? '/'

export const vehiclesUrl = (): string => `${base()}data/vehicles.json`

let promise: Promise<VehicleEntry[]> | undefined

export function loadVehicles(f: Fetch = fetch): Promise<VehicleEntry[]> {
  promise ??= f(vehiclesUrl())
    .then((r) => {
      if (!r.ok) throw new Error(`vehicles.json: ${r.status}`)
      return r.json()
    })
    .then(decodeVehiclesFile)
    .catch((e: unknown) => {
      promise = undefined // un fallo de red no se queda para siempre
      throw e
    })
  return promise
}
