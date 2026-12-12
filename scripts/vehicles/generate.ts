#!/usr/bin/env bun
/**
 * Genera public/data/vehicles.json desde la lista cruda del server
 * (docs/vehiculos/lista-de-vehiculos.csv): una entrada por modelo activo,
 * deduplicada, con modelo/nombre real/handling/tipo/resource.
 *
 * Uso: bun scripts/vehicles/generate.ts [csv] [salida]
 * Por defecto lee docs/vehiculos/lista-de-vehiculos.csv y escribe
 * public/data/vehicles.json (Vite lo copia tal cual al dist).
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { vehiclesFromCsv } from '../../src/lib/vehicles/csv.ts'

const csvPath = resolve(
  process.argv[2] ?? 'docs/vehiculos/lista-de-vehiculos.csv',
)
const outPath = resolve(process.argv[3] ?? 'public/data/vehicles.json')

const vehicles = vehiclesFromCsv(readFileSync(csvPath, 'utf8'))
const file = {
  version: 1,
  generated: new Date().toISOString().slice(0, 10),
  source: 'docs/vehiculos/lista-de-vehiculos.csv',
  total: vehicles.length,
  vehicles,
}
writeFileSync(outPath, JSON.stringify(file, null, 2) + '\n')
console.log(`vehicles.json: ${vehicles.length} modelos -> ${outPath}`)
