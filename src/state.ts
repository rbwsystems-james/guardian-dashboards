import { useMemo, useSyncExternalStore } from 'react'
import { getDataset } from './data/api'
import { EMPTY_FILTERS, pruneFilters, type Filters } from './data/filters'
import { DIM_KEYS, type DimKey } from './data/types'
import { DEFAULT_PERIOD, resolvePeriod, type PeriodMode, type PeriodSel, type ResolvedPeriod } from './periods'

// Period, filters and chart choices live in the hash query so a shared link restores the exact view.

export type Route = 'performance' | 'service' | 'sites'
export type Basis = 'raw' | 'per100'

export interface SortState { key: string; dir: 'asc' | 'desc' }

export interface DashState {
  route: Route
  period: PeriodSel
  resolved: ResolvedPeriod
  filters: Filters
  p7: DimKey
  s7: DimKey
  s3: Basis
  s7basis: Basis
  /** Sites/EGMs drill-down: selected operator and site (a site implies its operator). */
  fleetOp: number | null
  fleetSite: number | null
  /** Sites/EGMs column sort; null = the grid's default. */
  sort: SortState | null
}

const EVENT = 'dashstate'

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  window.addEventListener(EVENT, cb)
  return () => {
    window.removeEventListener('hashchange', cb)
    window.removeEventListener(EVENT, cb)
  }
}
const snapshot = () => window.location.hash

function parseHash(hash: string): { route: Route; q: URLSearchParams } {
  const raw = hash.replace(/^#/, '')
  const [path, query = ''] = raw.split('?')
  const name = path.replace(/^\//, '')
  return { route: name === 'service' || name === 'sites' ? name : 'performance', q: new URLSearchParams(query) }
}

const ids = (v: string | null) => (v ? v.split(',').map(Number).filter((n) => Number.isFinite(n)) : [])
const intOrNull = (v: string | null) => (v != null && /^\d+$/.test(v) ? Number(v) : null)
const oneOf = <T extends string>(v: string | null, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d)

export function useDashState(): DashState {
  const hash = useSyncExternalStore(subscribe, snapshot)
  return useMemo(() => {
    const { route, q } = parseHash(hash)
    const period: PeriodSel = {
      mode: oneOf<PeriodMode>(q.get('mode'), ['week', 'month', 'range'], DEFAULT_PERIOD.mode),
      month: /^\d{4}-\d{2}$/.test(q.get('m') ?? '') ? q.get('m')! : DEFAULT_PERIOD.month,
      week: /^\d{4}-\d{2}-\d{2}$/.test(q.get('w') ?? '') ? q.get('w')! : DEFAULT_PERIOD.week,
      from: /^\d{4}-\d{2}-\d{2}$/.test(q.get('from') ?? '') ? q.get('from')! : DEFAULT_PERIOD.from,
      to: /^\d{4}-\d{2}-\d{2}$/.test(q.get('to') ?? '') ? q.get('to')! : DEFAULT_PERIOD.to,
    }
    const filters = pruneFilters(getDataset(), { ...EMPTY_FILTERS, co: ids(q.get('co')), op: ids(q.get('op')), reg: ids(q.get('reg')), site: ids(q.get('site')) })
    // Drill-down: a site implies its operator; both must still be visible under the Company and Region filters.
    const ds = getDataset()
    let fleetSite = intOrNull(q.get('es'))
    let fleetOp = intOrNull(q.get('eo'))
    if (fleetSite != null && !ds.sites[fleetSite]) fleetSite = null
    if (fleetSite != null) {
      const region = ds.regions[ds.sites[fleetSite].regionId]
      fleetOp = region.operatorId
      if (filters.reg.length && !filters.reg.includes(region.id)) fleetSite = null
    }
    if (fleetOp != null) {
      const op = ds.operators[fleetOp]
      if (!op || (filters.co.length && !filters.co.includes(op.companyId))) {
        fleetOp = null
        fleetSite = null
      }
    }
    const [sortKey, sortDir] = (q.get('sort') ?? '').split(':')
    return {
      route,
      period,
      resolved: resolvePeriod(period),
      filters,
      p7: oneOf(q.get('p7'), DIM_KEYS, 'manufacturer'),
      s7: oneOf(q.get('s7'), DIM_KEYS, 'manufacturer'),
      s3: oneOf<Basis>(q.get('s3'), ['raw', 'per100'], 'raw'),
      s7basis: oneOf<Basis>(q.get('s7b'), ['raw', 'per100'], 'per100'),
      fleetOp,
      fleetSite,
      sort: sortKey && (sortDir === 'asc' || sortDir === 'desc') ? { key: sortKey, dir: sortDir } : null,
    }
  }, [hash])
}

function write(route: Route, q: URLSearchParams, push: boolean) {
  const str = q.toString()
  const url = `#/${route}${str ? `?${str}` : ''}`
  if (push) window.history.pushState(null, '', url)
  else window.history.replaceState(null, '', url)
  window.dispatchEvent(new Event(EVENT))
}

/** Update one or more query params (null removes). `push` adds a history entry so the Back button undoes it. */
export function setParams(patch: Record<string, string | null>, push = false) {
  const { route, q } = parseHash(window.location.hash)
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || v === '') q.delete(k)
    else q.set(k, v)
  }
  write(route, q, push)
}

export function setFilters(f: Filters) {
  const j = (a: number[]) => (a.length ? a.join(',') : null)
  setParams({ co: j(f.co), op: j(f.op), reg: j(f.reg), site: j(f.site) })
}

/** Drill into an operator, a site, or back up to the top. Resets the sort and is undoable with Back. */
export function setFleetDrill(op: number | null, site: number | null) {
  setParams({ eo: op == null ? null : String(op), es: site == null ? null : String(site), sort: null }, true)
}

export function setSort(s: SortState) {
  setParams({ sort: `${s.key}:${s.dir}` })
}

export function navigate(route: Route) {
  const { q } = parseHash(window.location.hash)
  write(route, q, true)
}

export function setPeriod(patch: Partial<PeriodSel>) {
  const map: Record<string, string> = { mode: 'mode', month: 'm', week: 'w', from: 'from', to: 'to' }
  const out: Record<string, string | null> = {}
  for (const [k, v] of Object.entries(patch)) out[map[k]] = v as string
  setParams(out)
}
