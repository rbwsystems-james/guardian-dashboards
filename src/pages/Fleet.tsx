import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronRight } from '@fortawesome/free-solid-svg-icons'
import { InfoTip } from '../components/Card'
import { DataGrid, TONE, type Column, type Tone } from '../components/DataGrid'
import { Sparkline } from '../components/Sparkline'
import { CONFIG } from '../config'
import {
  fleetStatusFor,
  getDataset,
  getFleetKpis,
  getFleetMachines,
  getFleetOperators,
  getFleetSites,
  type FleetKpis,
  type FleetStats,
  type MachineRow,
  type OperatorRow,
  type SiteFleetRow,
} from '../data/api'
import { LAST_IDX, N_DAYS, fmtUS, idxToDate } from '../dates'
import { num, pct1, pct2, sinceMin } from '../fmt'
import { setFleetDrill, setSort, type DashState, type SortState } from '../state'

type Level = 'operators' | 'sites' | 'machines'

const DEFAULT_SORT: Record<Level, SortState> = {
  operators: { key: 'online', dir: 'asc' },
  sites: { key: 'online', dir: 'asc' },
  machines: { key: 'comms', dir: 'desc' },
}

/** Sortable columns per grid, with the wording used in the "sorted by" line. */
const SORTABLE: Record<Level, Record<string, string>> = {
  operators: { name: 'operator', online: '% online', sites: 'sites', egms: 'EGMs', up: 'online', off: 'offline', avg: 'avg % offline' },
  sites: { name: 'site', online: '% online', region: 'region', egms: 'EGMs', up: 'online', off: 'offline', avg: 'avg % offline' },
  machines: { asset: 'asset ID', game: 'game', validator: 'bill validator', comms: 'last comms', uptime: 'uptime' },
}

const GROUP_WORD: Record<Tone, string> = { green: 'Healthy', amber: 'At risk', red: 'Critical' }
const groupLabel = (s: Pick<FleetStats, 'status' | 'pctOnline'>) => `${GROUP_WORD[s.status]}: ${s.pctOnline == null ? '—' : pct1(100 - s.pctOnline)} offline`

const cmpNum = (a: number | null, b: number | null) => (a ?? -1) - (b ?? -1)

/** % online with a bar. Ticks mark the amber and red boundaries so the colour change is legible. */
function OnlineCell({ pct, tone }: { pct: number | null; tone: Tone }) {
  const t = TONE[tone]
  return (
    <div className="flex items-center gap-2">
      <span className={`w-[50px] text-right font-semibold tabular-nums ${t.ink}`}>{pct == null ? '—' : pct1(pct)}</span>
      <span className="relative h-2 w-24 shrink-0 overflow-hidden rounded-full bg-[#eceef2]" aria-hidden>
        <span className={`absolute inset-y-0 left-0 rounded-full ${t.fill}`} style={{ width: `${pct ?? 0}%` }} />
        {[CONFIG.fleet.RED_OFFLINE_PCT, CONFIG.fleet.AMBER_OFFLINE_PCT].map((off) => (
          <span key={off} className="absolute inset-y-0 w-px bg-white" style={{ left: `${100 - off}%` }} />
        ))}
      </span>
    </div>
  )
}

const OfflineCount = ({ n }: { n: number }) => <span className={n > 0 ? 'font-semibold text-alert-ink' : 'text-faint'}>{num(n)}</span>

/** The row is clickable as a whole; this button is its keyboard stop (Enter bubbles up to the row). */
function NameCell({ name, sub }: { name: string; sub?: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <button type="button" className="truncate rounded text-left font-medium text-ink focus-visible:outline-2 focus-visible:outline-primary group-hover:text-primary">
        {name}
      </button>
      {sub && <span className="truncate text-xs text-faint">{sub}</span>}
    </span>
  )
}

function Crumbs({ items }: { items: { label: string; go?: () => void }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-[13px]">
        {items.map((it, i) => (
          <Fragment key={i}>
            {i > 0 && <FontAwesomeIcon icon={faChevronRight} className="h-2.5 w-2.5 text-faint" aria-hidden />}
            <li>
              {it.go ? (
                <button type="button" onClick={it.go} className="rounded px-1 text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                  {it.label}
                </button>
              ) : (
                <span aria-current="page" className="px-1 font-medium text-ink">
                  {it.label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  )
}

function Legend({ level }: { level: Level }) {
  const { RED_OFFLINE_PCT: red, AMBER_OFFLINE_PCT: amber, OFFLINE_AFTER_MIN: mins } = CONFIG.fleet
  const item = (tone: Tone, text: string) => (
    <span key={text} className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">
      <span className={`flex h-4 w-4 items-center justify-center rounded-sm text-white ${TONE[tone].fill}`}>
        <FontAwesomeIcon icon={TONE[tone].icon} className="h-2.5 w-2.5" aria-hidden />
      </span>
      {text}
    </span>
  )
  return (
    <div className="flex items-center gap-3" role="group" aria-label="Status key">
      {level === 'machines'
        ? [item('green', 'Online'), item('red', `Offline (no comms for ${mins} min+)`)]
        : [item('green', `Up to ${amber}% offline`), item('amber', `Over ${amber}%`), item('red', `Over ${red}%`)]}
    </div>
  )
}

interface GridProps {
  f: DashState['filters']
  p: DashState['resolved']
  sort: SortState
  onSort: (s: SortState) => void
  kpis: FleetKpis
  foot: { tone: Tone; label: string }
}

/** Columns shared by the operator and site grids; each grid places its own extras between them. */
function statColumns<R extends FleetStats>({ p, kpis, foot }: GridProps) {
  const col = {
    online: { key: 'online', label: '% online', width: 'w-[190px]', hint: 'Share of EGMs communicating right now', compare: (a, b) => cmpNum(a.pctOnline, b.pctOnline), render: (r) => <OnlineCell pct={r.pctOnline} tone={r.status} />, footer: <OnlineCell pct={kpis.pctOnline} tone={foot.tone} /> },
    egms: { key: 'egms', label: 'EGMs', width: 'w-[72px]', align: 'right', firstDir: 'desc', compare: (a, b) => a.egms - b.egms, render: (r) => num(r.egms), footer: num(kpis.egms) },
    up: { key: 'up', label: 'Online', width: 'w-[76px]', align: 'right', firstDir: 'desc', compare: (a, b) => a.online - b.online, render: (r) => num(r.online), footer: num(kpis.online) },
    off: { key: 'off', label: 'Offline', width: 'w-[78px]', align: 'right', firstDir: 'desc', compare: (a, b) => a.offline - b.offline, render: (r) => <OfflineCount n={r.offline} />, footer: <OfflineCount n={kpis.offline} /> },
    avg: { key: 'avg', label: 'Avg % offline', width: 'w-[124px]', align: 'right', firstDir: 'desc', hint: `Average share of time offline over ${p.label}`, compare: (a, b) => cmpNum(a.avgOffline, b.avgOffline), render: (r) => (r.avgOffline == null ? '—' : pct1(r.avgOffline)), footer: kpis.avgOffline == null ? '—' : pct1(kpis.avgOffline) },
  } satisfies Record<string, Column<R>>
  return col
}

function OperatorsGrid(props: GridProps & { rows: OperatorRow[] }) {
  const { rows, sort, onSort, kpis, foot } = props
  const c = statColumns<OperatorRow>(props)
  const columns: Column<OperatorRow>[] = [
    { key: 'name', label: 'Operator', compare: (a, b) => a.name.localeCompare(b.name), render: (r) => <NameCell name={r.name} sub={r.company} /> },
    c.online,
    { key: 'sites', label: 'Sites', width: 'w-[64px]', align: 'right', firstDir: 'desc', compare: (a, b) => a.sites - b.sites, render: (r) => num(r.sites), footer: num(kpis.sites) },
    c.egms,
    c.up,
    c.off,
    c.avg,
  ]
  return (
    <DataGrid
      caption="Operators by percentage of EGMs online"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      tone={(r) => r.status}
      toneLabel={groupLabel}
      sort={sort}
      onSort={onSort}
      onRowClick={(r) => setFleetDrill(r.id, null)}
      footer={{ label: 'All operators', tone: foot.tone, toneLabel: foot.label }}
      emptyText="No operators match the current filters"
    />
  )
}

function SitesGrid(props: GridProps & { rows: SiteFleetRow[]; operatorId: number }) {
  const { rows, sort, onSort, foot, operatorId } = props
  const opName = getDataset().operators[operatorId].name
  const c = statColumns<SiteFleetRow>(props)
  const columns: Column<SiteFleetRow>[] = [
    { key: 'name', label: 'Site', compare: (a, b) => a.name.localeCompare(b.name), render: (r) => <NameCell name={r.name} /> },
    c.online,
    { key: 'region', label: 'Region', width: 'w-[120px]', compare: (a, b) => a.region.localeCompare(b.region), render: (r) => <span className="text-muted">{r.region}</span> },
    c.egms,
    c.up,
    c.off,
    c.avg,
  ]
  return (
    <DataGrid
      caption={`Sites of ${opName} by percentage of EGMs online`}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      tone={(r) => r.status}
      toneLabel={groupLabel}
      sort={sort}
      onSort={onSort}
      onRowClick={(r) => setFleetDrill(operatorId, r.id)}
      footer={{ label: `All ${opName} sites`, tone: foot.tone, toneLabel: foot.label }}
      emptyText="No sites match the current filters"
    />
  )
}

function MachinesGrid({ rows, p, sort, onSort, kpis, foot, siteId }: GridProps & { rows: MachineRow[]; siteId: number }) {
  const labels = p.buckets.map((b) => b.label)
  const stamp = (min: number) => `Last comms ${new Date(idxToDate(N_DAYS).getTime() - min * 60_000).toISOString().slice(0, 16).replace('T', ' ')} UTC`
  const columns: Column<MachineRow>[] = [
    { key: 'asset', label: 'Asset ID', width: 'w-[120px]', compare: (a, b) => a.asset.localeCompare(b.asset), render: (r) => <span className="font-medium text-ink">{r.asset}</span> },
    {
      key: 'game',
      label: 'Game',
      compare: (a, b) => a.game.localeCompare(b.game),
      render: (r) => (
        <span title={r.moreGames ? `Main game; ${r.moreGames} more installed` : undefined}>
          {r.game}
          {r.moreGames > 0 && <span className="ml-1 text-xs text-faint">+{r.moreGames}</span>}
        </span>
      ),
    },
    { key: 'validator', label: 'Bill validator', width: 'w-[140px]', compare: (a, b) => a.validator.localeCompare(b.validator), render: (r) => r.validator },
    {
      key: 'comms',
      label: 'Last comms',
      width: 'w-[160px]',
      firstDir: 'desc',
      hint: 'Time since the machine last communicated',
      compare: (a, b) => a.lastCommMin - b.lastCommMin,
      render: (r) => (
        <span title={stamp(r.lastCommMin)} className={r.online ? 'text-muted' : 'font-semibold text-alert-ink'}>
          {r.online ? `${sinceMin(r.lastCommMin)} ago` : `Offline ${sinceMin(r.lastCommMin)}`}
        </span>
      ),
    },
    {
      key: 'uptime',
      label: 'Uptime',
      width: 'w-[84px]',
      align: 'right',
      hint: `Share of time online over ${p.label}`,
      compare: (a, b) => cmpNum(a.uptime, b.uptime),
      render: (r) => (r.uptime == null ? '—' : pct2(r.uptime)),
      footer: kpis.avgOffline == null ? '—' : pct2(100 - kpis.avgOffline),
    },
    { key: 'trend', label: 'Trend', width: 'w-[120px]', hint: `Uptime per period: ${p.trendSubtitle}`, render: (r) => <Sparkline values={r.trend} labels={labels} format={pct2} floor={90} ceil={100} /> },
  ]
  return (
    <DataGrid
      caption={`Machines at ${getDataset().sites[siteId].name}`}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      tone={(r) => (r.online ? 'green' : 'red')}
      toneLabel={(r) => (r.online ? 'Online' : 'Offline')}
      sort={sort}
      onSort={onSort}
      footer={{ label: `${num(rows.length)} ${rows.length === 1 ? 'machine' : 'machines'}`, tone: foot.tone, toneLabel: foot.label }}
      emptyText="No machines at this site"
    />
  )
}

export function Fleet({ state }: { state: DashState }) {
  const { filters: f, resolved: p, fleetOp, fleetSite } = state
  const ds = getDataset()
  const level: Level = fleetSite != null ? 'machines' : fleetOp != null ? 'sites' : 'operators'

  const kpis = getFleetKpis(f, p, fleetOp, fleetSite)
  const footTone = fleetStatusFor(kpis.offline, kpis.egms)
  const foot = { tone: footTone, label: groupLabel({ status: footTone, pctOnline: kpis.pctOnline }) }

  // Use the URL's sort if it names a sortable column of this grid, otherwise the grid's default.
  const sort = state.sort && state.sort.key in SORTABLE[level] ? state.sort : DEFAULT_SORT[level]
  const sortText = `${SORTABLE[level][sort.key]} ${sort.dir === 'asc' ? '↑' : '↓'}`
  const gp: GridProps = { f, p, sort, onSort: setSort, kpis, foot }

  let count: number
  let node: ReactNode
  if (level === 'operators') {
    const rows = getFleetOperators(f, p)
    count = rows.length
    node = <OperatorsGrid {...gp} rows={rows} />
  } else if (level === 'sites') {
    const rows = getFleetSites(f, p, fleetOp!)
    count = rows.length
    node = <SitesGrid {...gp} rows={rows} operatorId={fleetOp!} />
  } else {
    const rows = getFleetMachines(f, p, fleetSite!)
    count = rows.length
    node = <MachinesGrid {...gp} rows={rows} siteId={fleetSite!} />
  }
  const title = level === 'operators' ? 'Operators' : level === 'sites' ? 'Sites' : 'Machines'

  const crumbs = [
    { label: 'All operators', go: level === 'operators' ? undefined : () => setFleetDrill(null, null) },
    ...(fleetOp != null ? [{ label: ds.operators[fleetOp].name, go: level === 'sites' ? undefined : () => setFleetDrill(fleetOp, null) }] : []),
    ...(fleetSite != null ? [{ label: ds.sites[fleetSite].name }] : []),
  ]
  const site = fleetSite != null ? ds.sites[fleetSite] : null

  // After a drill, move focus to the new level's heading and the view to the top (not on first load).
  const heading = useRef<HTMLHeadingElement>(null)
  const mounted = useRef(false)
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    document.querySelector('main')?.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
  }, [level, fleetOp, fleetSite])

  return (
    <section className="rounded-lg border border-line bg-card" data-card="fleet">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-3 pb-2.5 pt-2">
        <div className="min-w-0">
          <Crumbs items={crumbs} />
          <h2 ref={heading} tabIndex={-1} className="mt-1 px-1 text-[16px] font-semibold text-ink outline-none">
            {title}
            <span className="ml-2 text-[13px] font-normal text-muted">
              {count}
              {site ? ` · ${ds.regions[site.regionId].name}, ${site.type}` : ''}
            </span>
          </h2>
          <p className="px-1 text-xs text-muted">
            Status as at {fmtUS(LAST_IDX)} · history {p.label} · sorted by {sortText}
            {level !== 'machines' && ' · click a row to drill in'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Legend level={level} />
          <InfoTip id="sites.grid" />
        </div>
      </header>
      <div key={`${level}-${fleetOp}-${fleetSite}`} className="fleet-in">
        {node}
      </div>
    </section>
  )
}
