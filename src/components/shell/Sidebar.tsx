import {
  BookOpen,
  Braces,
  Car,
  ChevronDown,
  House,
  Milestone,
  Orbit,
  Wrench,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { NAV, type NavIcon } from '@/config/nav'
import { docs } from '@/lib/docs'
import { displayDoc } from '@/lib/docs-query'
import { useLang } from '@/lib/use-lang'
import { groups } from '@/lib/natives/groups'
import pkg from '../../../package.json'

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  docs: BookOpen,
  natives: Braces,
  vehiculos: Car,
  tools: Wrench,
  roadmap: Milestone,
}

// Los docs importados (FiveM) son cientos: el sidebar lista los del equipo; los demás, por el índice.
const teamDocs = docs.filter((d) => !d.origin)

type Section = 'docs' | 'natives'
const COLLAPSED_KEY = 'astra-dev:sidebar-collapsed'

function readCollapsed(): Record<Section, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '{}')
    return { docs: raw?.docs === true, natives: raw?.natives === true }
  } catch {
    return { docs: false, natives: false }
  }
}

interface Props {
  open: boolean
  onClose: () => void
}

export function Sidebar({ open, onClose }: Props) {
  const { pathname } = useLocation()
  const { lang, tr } = useLang()
  const sortedDocs = useMemo(
    () =>
      teamDocs
        .map((d) => ({ slug: d.slug, title: displayDoc(d, lang).title }))
        .sort((a, b) => a.title.localeCompare(b.title, lang)),
    [lang],
  )
  const inNatives = pathname.startsWith('/natives')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggle = (section: Section) => {
    const next = { ...collapsed, [section]: !collapsed[section] }
    setCollapsed(next)
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
    } catch {
      // Sin almacenamiento: el estado vale solo para esta visita.
    }
  }
  return (
    <>
      {open && (
        <button
          type="button"
          aria-label={tr('shell.closeMenu')}
          onClick={onClose}
          className="bg-brand-dark/70 fixed inset-0 z-30 lg:hidden"
        />
      )}
      <aside
        id="sidebar"
        aria-label={tr('shell.mainNav')}
        className={[
          'bg-surface-sunken border-border fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r',
          'transition-[transform,visibility] duration-(--duration-panel) ease-out motion-reduce:transition-none',
          'lg:sticky lg:top-0 lg:h-svh lg:translate-x-0',
          open ? 'translate-x-0' : 'invisible -translate-x-full lg:visible',
        ].join(' ')}
      >
        <div className="flex h-14 shrink-0 items-center justify-between px-4">
          <Link
            to="/"
            className="font-heading flex items-center gap-2 text-sm font-bold tracking-tight"
          >
            <Orbit className="text-accent size-5" aria-hidden="true" />
            Astra Dev
          </Link>
          <button
            type="button"
            aria-label={tr('shell.closeMenu')}
            onClick={onClose}
            className="text-ink-muted hover:bg-surface-raised hover:text-ink -mr-2 grid size-11 place-items-center rounded-md lg:hidden"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3">
          <ul className="flex flex-col gap-1">
            {NAV.map((item) => {
              const Icon = ICONS[item.icon]
              return (
                <li key={item.to}>
                  <div className="flex items-center gap-1">
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onClose}
                      className={({ isActive }) =>
                        [
                          'text-label flex min-h-11 items-center gap-3 rounded-md px-3 transition-colors duration-(--duration-fast) lg:min-h-10',
                          isActive
                            ? 'bg-surface-raised text-ink'
                            : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                        ].join(' ')
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={`size-4 shrink-0 ${isActive ? 'text-accent' : ''}`}
                            aria-hidden="true"
                          />
                          {tr(item.label)}
                        </>
                      )}
                    </NavLink>
                    {(item.icon === 'natives' || item.icon === 'docs') &&
                      (item.icon === 'docs' || inNatives) && (
                        <button
                          type="button"
                          onClick={() => toggle(item.icon as Section)}
                          aria-expanded={!collapsed[item.icon as Section]}
                          aria-controls={`sidebar-${item.icon}`}
                          aria-label={tr(
                            collapsed[item.icon as Section]
                              ? 'shell.expandSection'
                              : 'shell.collapseSection',
                            { section: tr(item.label) },
                          )}
                          className="text-ink-muted hover:bg-surface-raised hover:text-ink grid size-11 shrink-0 place-items-center rounded-md lg:size-10"
                        >
                          <ChevronDown
                            className={`size-4 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${
                              collapsed[item.icon as Section]
                                ? '-rotate-90'
                                : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                  </div>
                  {item.icon === 'natives' &&
                    inNatives &&
                    !collapsed.natives && (
                      <ul
                        id="sidebar-natives"
                        aria-label={tr('shell.namespaces')}
                        className="mt-1 mb-2 ml-4 flex flex-col gap-0.5"
                      >
                        {groups.map((g) => (
                          <li key={g.id}>
                            <NavLink
                              to={`/natives/ns/${g.id}`}
                              onClick={onClose}
                              className={({ isActive }) =>
                                [
                                  'text-body-sm flex min-h-11 items-center justify-between gap-2 rounded-md px-3 transition-colors duration-(--duration-fast) lg:min-h-8',
                                  isActive
                                    ? 'bg-surface-raised text-ink'
                                    : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                                ].join(' ')
                              }
                            >
                              <span className="truncate">{g.label}</span>
                              <span className="text-data text-ink-subtle">
                                {g.count}
                              </span>
                            </NavLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  {item.icon === 'docs' && !collapsed.docs && (
                    <ul
                      id="sidebar-docs"
                      aria-label={tr('shell.docs')}
                      className="mt-1 mb-2 ml-4 flex flex-col gap-0.5"
                    >
                      {sortedDocs.map((d) => (
                        <li key={d.slug}>
                          <NavLink
                            to={`/docs/${d.slug}`}
                            onClick={onClose}
                            className={({ isActive }) =>
                              [
                                'text-body-sm flex min-h-11 items-center rounded-md px-3 transition-colors duration-(--duration-fast) lg:min-h-8',
                                isActive
                                  ? 'bg-surface-raised text-ink'
                                  : 'text-ink-muted hover:bg-surface-raised hover:text-ink',
                              ].join(' ')
                            }
                          >
                            {d.title}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="text-caption text-ink-subtle px-4 py-4">
          <span className="text-data">v{pkg.version}</span>
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          Ad Astra
        </div>
      </aside>
    </>
  )
}
