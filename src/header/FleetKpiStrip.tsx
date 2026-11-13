import { getFleetKpis } from '../data/api'
import { num, pct1, sinceMin } from '../fmt'
import { pctChange } from '../metrics'
import type { DashState } from '../state'
import { Change, KpiTile } from './KpiStrip'

const aside = (text: string) => <span className="whitespace-nowrap text-xs text-muted">{text}</span>

/** Headline fleet figures for whatever the Sites/EGMs grid is showing (all operators, one operator, or one site). */
export function FleetKpiStrip({ state }: { state: DashState }) {
  const k = getFleetKpis(state.filters, state.resolved, state.fleetOp, state.fleetSite)
  return (
    <div className="grid grid-cols-5 gap-3">
      <KpiTile id="fleet.online" label="EGMs online" value={k.pctOnline == null ? '—' : pct1(k.pctOnline)} aside={aside(`${num(k.online)} of ${num(k.egms)}`)} />
      <KpiTile id="fleet.offline" label="EGMs offline" value={num(k.offline)} aside={aside(k.pctOnline == null ? '' : `${pct1(100 - k.pctOnline)} of EGMs`)} />
      <KpiTile id="fleet.sites" label="Sites affected" value={num(k.sitesAffected)} aside={aside(`of ${num(k.sites)} ${k.sites === 1 ? 'site' : 'sites'}`)} />
      <KpiTile id="fleet.longest" label="Longest offline" value={k.longestOfflineMin == null ? '—' : sinceMin(k.longestOfflineMin)} aside={aside(k.longestAsset ?? '')} />
      <KpiTile
        id="fleet.avg"
        label="Avg % offline"
        hint="Average over the selected period; change vs the previous equivalent period"
        value={k.avgOffline == null ? '—' : pct1(k.avgOffline)}
        aside={<Change change={pctChange(k.avgOffline, k.prevAvgOffline)} upIsGood={false} />}
      />
    </div>
  )
}
