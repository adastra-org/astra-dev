import { describe, expect, test } from 'bun:test'
import { parseCsv, vehiclesFromCsv } from './csv.ts'
import { filterVehicles, searchVehicles, vehicleCounts } from './query.ts'
import { decodeVehiclesFile, spawnCommandOf } from './types.ts'

const HEADER =
  'model,handling,nombre_real,marca_real,modelo_real,gameName,vehicleMakeName,type,vehicleClass,resource,fuente_nombre,estado,file'

const cell = (v: string): string =>
  /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v

const row = (o: Record<string, string>): string =>
  [
    o.model ?? '',
    o.handling ?? '',
    o.name ?? '',
    o.brand ?? '',
    o.modelo ?? '',
    o.game ?? '',
    o.make ?? '',
    o.type ?? 'VEHICLE_TYPE_CAR',
    o.klass ?? 'VC_SUV',
    o.resource ?? 'Vehiculos',
    o.fuente ?? 'solo codename en vehicles.meta',
    o.estado ?? 'activo',
    o.file ?? 'x/vehicles.meta',
  ]
    .map(cell)
    .join(',')

describe('csv', () => {
  test('parsea comillas, comas y escapes', () => {
    const rows = parseCsv('a,b\n"x, y","dijo ""hola"""')
    expect(rows).toEqual([{ a: 'x, y', b: 'dijo "hola"' }])
  })

  test('deduplica por modelo y gana la mejor fuente', () => {
    const csv = [
      HEADER,
      row({
        model: 'purosangue',
        handling: 'PUROSANGUE',
        name: 'MAI PUROSANGUE',
      }),
      row({
        model: 'Purosangue',
        handling: 'Purosangue',
        name: 'Ford "Puma", ST',
        fuente: 'gameName legible en vehicles.meta',
        resource: 'Pruebas',
      }),
      row({ model: 'viejo', estado: 'no cargado (fxmanifest.lua.bak)' }),
    ].join('\n')
    const vehicles = vehiclesFromCsv(csv)
    expect(vehicles).toHaveLength(1)
    expect(vehicles[0]?.name).toBe('Ford "Puma", ST')
    expect(vehicles[0]?.category).toBe('car')
  })

  test('categorías desde VEHICLE_TYPE_*', () => {
    const csv = [
      HEADER,
      row({ model: 'moto', type: 'VEHICLE_TYPE_BIKE' }),
      row({ model: 'avioneta', type: 'VEHICLE_TYPE_PLANE' }),
      row({ model: 'raro', type: 'VEHICLE_TYPE_X' }),
    ].join('\n')
    // orden alfabético por modelo: avioneta, moto, raro
    expect(vehiclesFromCsv(csv).map((v) => v.category)).toEqual([
      'plane',
      'bike',
      'other',
    ])
  })
})

describe('query', () => {
  const fixtures = decodeVehiclesFile({
    version: 1,
    vehicles: [
      {
        model: 'purosangue',
        name: 'Ferrari Purosangue',
        brand: 'Ferrari',
        gameName: 'Ferrari Purosangue',
        handling: 'PUROSANGUE',
        type: 'VEHICLE_TYPE_CAR',
        category: 'car',
        vehicleClass: 'VC_SUV',
        resource: 'Vehiculos',
      },
      {
        model: '14rnbrt',
        name: 'BMW 14rnbrt',
        brand: 'BMW',
        gameName: '14rnbrt',
        handling: 'BATI',
        type: 'VEHICLE_TYPE_BIKE',
        category: 'bike',
        vehicleClass: 'VC_MOTORCYCLE',
        resource: 'Pruebas',
      },
    ],
  })

  test('busca sin distinguir mayúsculas ni tildes', () => {
    expect(searchVehicles(fixtures, 'PUROSANGUE').map((v) => v.model)).toEqual([
      'purosangue',
    ])
    expect(searchVehicles(fixtures, 'ferrari').map((v) => v.model)).toEqual([
      'purosangue',
    ])
    expect(searchVehicles(fixtures, 'bati').map((v) => v.model)).toEqual([
      '14rnbrt',
    ])
  })

  test('filtra por categoría y resource; counts', () => {
    expect(
      filterVehicles(fixtures, { category: 'bike' }).map((v) => v.model),
    ).toEqual(['14rnbrt'])
    expect(filterVehicles(fixtures, { resource: 'Vehiculos' })).toHaveLength(1)
    const { byCategory, resources } = vehicleCounts(fixtures)
    expect(byCategory.get('car')).toBe(1)
    expect(resources).toEqual(['Pruebas', 'Vehiculos'])
  })

  test('spawnCommandOf arma /car <modelo>', () => {
    expect(spawnCommandOf(fixtures[0]!)).toBe('/car purosangue')
  })

  test('decode descarta entradas sin modelo y normaliza categoría', () => {
    const out = decodeVehiclesFile({
      vehicles: [{ name: 'sin modelo' }, { model: 'x1', category: 'nope' }],
    })
    expect(out).toHaveLength(1)
    expect(out[0]?.name).toBe('x1')
    expect(out[0]?.category).toBe('other')
    expect(() => decodeVehiclesFile({})).toThrow()
  })
})
