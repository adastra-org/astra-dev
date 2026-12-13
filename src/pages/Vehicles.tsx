import { Check, Copy, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/doc/PageHeader'
import type { MessageKey } from '@/lib/i18n'
import { useLang } from '@/lib/use-lang'
import { loadVehicles } from '@/lib/vehicles/data'
import {
  filterVehicles,
  searchVehicles,
  vehicleCounts,
} from '@/lib/vehicles/query'
import {
  spawnCommandOf,
  type VehicleCategory,
  type VehicleEntry,
} from '@/lib/vehicles/types'
import { useTitle } from '@/lib/title'

const SHOW = 200

const TYPE_LABELS: Record<VehicleCategory, MessageKey> = {
  car: 'vehicles.type.car',
  bike: 'vehicles.type.bike',
  plane: 'vehicles.type.plane',
  boat: 'vehicles.type.boat',
  heli: 'vehicles.type.heli',
  train: 'vehicles.type.train',
  trailer: 'vehicles.type.trailer',
  quad: 'vehicles.type.quad',
  amphibious: 'vehicles.type.amphibious',
  other: 'vehicles.type.other',
}

const CATEGORIES = Object.keys(TYPE_LABELS) as VehicleCategory[]

function CopyButton({ text, label }: { text: string; label: string }) {
  const { tr } = useLang()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Sin permiso de portapapeles: el texto sigue seleccionable.
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`${tr('vehicles.copy')}: ${text}`}
      className="text-ink-muted hover:bg-surface-raised hover:text-ink grid size-11 shrink-0 place-items-center rounded-md"
    >
      {copied ? (
        <Check className="text-accent size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
      <span className="sr-only">{copied ? tr('vehicles.copied') : label}</span>
    </button>
  )
}

function VehicleRow({ vehicle }: { vehicle: VehicleEntry }) {
  const { tr } = useLang()
  const command = spawnCommandOf(vehicle)
  return (
    <li className="border-border bg-surface-raised flex flex-col gap-2 rounded-md border px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-label text-ink">{vehicle.name}</span>
        <span className="text-body-sm text-ink-subtle">
          {tr(TYPE_LABELS[vehicle.category])}
          {vehicle.brand ? ` · ${vehicle.brand}` : ''}
          {vehicle.resource ? ` · ${vehicle.resource}` : ''}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <span className="text-ink-subtle text-body-sm w-20 shrink-0">
            {tr('vehicles.model')}
          </span>
          <code className="text-data text-ink [overflow-wrap:anywhere]">
            {vehicle.model}
          </code>
          <CopyButton text={vehicle.model} label={tr('vehicles.copy')} />
        </div>
        {vehicle.handling && (
          <div className="flex items-center gap-1">
            <span className="text-ink-subtle text-body-sm w-20 shrink-0">
              {tr('vehicles.handling')}
            </span>
            <code className="text-data text-ink [overflow-wrap:anywhere]">
              {vehicle.handling}
            </code>
            <CopyButton text={vehicle.handling} label={tr('vehicles.copy')} />
          </div>
        )}
        <div className="flex items-center gap-1">
          <span className="text-ink-subtle text-body-sm w-20 shrink-0">
            {tr('vehicles.spawn')}
          </span>
          <code className="text-data text-accent [overflow-wrap:anywhere]">
            {command}
          </code>
          <CopyButton text={command} label={tr('vehicles.copy')} />
        </div>
      </div>
    </li>
  )
}

type Loaded = { vehicles: VehicleEntry[] } | { error: true } | null

export default function Vehicles() {
  const { lang, tr } = useLang()
  useTitle(tr('vehicles.title'))
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<VehicleCategory | ''>('')
  const [resource, setResource] = useState('')
  const [loaded, setLoaded] = useState<Loaded>(null)

  useEffect(() => {
    let live = true
    loadVehicles()
      .then((vehicles) => live && setLoaded({ vehicles }))
      .catch(() => live && setLoaded({ error: true }))
    return () => {
      live = false
    }
  }, [])

  const all = loaded && 'vehicles' in loaded ? loaded.vehicles : []
  const { byCategory, resources } = vehicleCounts(all)
  const filtered = filterVehicles(searchVehicles(all, query), {
    category: category || null,
    resource: resource || null,
  })
  const shown = filtered.slice(0, SHOW)
  const selectClass =
    'text-body text-ink bg-surface-sunken border-border-strong min-h-11 rounded-md border px-3'

  return (
    <>
      <PageHeader
        eyebrow={tr('vehicles.eyebrow')}
        title={tr('vehicles.title')}
        lead={tr('vehicles.lead', { total: all.length.toLocaleString(lang) })}
      />

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-56 flex-col gap-1">
              <label htmlFor="vehicles-filter" className="sr-only">
                {tr('vehicles.filterLabel')}
              </label>
              <div className="relative">
                <Search
                  className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="vehicles-filter"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tr('vehicles.filterPlaceholder')}
                  autoComplete="off"
                  spellCheck={false}
                  className="bg-surface-sunken border-border-strong text-body text-ink placeholder:text-ink-subtle min-h-11 w-full rounded-md border pr-3 pl-10"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="vehicles-type"
                className="text-body-sm text-ink-muted"
              >
                {tr('vehicles.typeLabel')}
              </label>
              <select
                id="vehicles-type"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as VehicleCategory | '')
                }
                className={selectClass}
              >
                <option value="">{tr('vehicles.allTypes')}</option>
                {CATEGORIES.filter((c) => byCategory.has(c)).map((c) => (
                  <option key={c} value={c}>
                    {tr(TYPE_LABELS[c])} ({byCategory.get(c)})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="vehicles-resource"
                className="text-body-sm text-ink-muted"
              >
                {tr('vehicles.resourceLabel')}
              </label>
              <select
                id="vehicles-resource"
                value={resource}
                onChange={(e) => setResource(e.target.value)}
                className={selectClass}
              >
                <option value="">{tr('vehicles.allResources')}</option>
                {resources.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-body-sm text-ink-muted" role="status">
            {loaded && 'error' in loaded
              ? tr('vehicles.loadError')
              : !loaded
                ? tr('vehicles.loading')
                : filtered.length === 0
                  ? tr('vehicles.empty', { query: query.trim() })
                  : tr('vehicles.showing', {
                      n: shown.length.toLocaleString(lang),
                      total: filtered.length.toLocaleString(lang),
                    })}
          </p>
        </div>

        <p className="text-body-sm text-ink-muted max-w-prose">
          {tr('vehicles.spawnNote')}
        </p>

        {shown.length > 0 && (
          <ul className="flex max-w-3xl flex-col gap-2">
            {shown.map((v) => (
              <VehicleRow key={v.model.toLowerCase()} vehicle={v} />
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
