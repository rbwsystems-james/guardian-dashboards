import { describe, expect, it } from 'vitest'
import { CONFIG } from '../config'
import { sinceMin } from '../fmt'
import { resolvePeriod, DEFAULT_PERIOD } from '../periods'
import { getFleetKpis, getFleetMachines, getFleetOperators, getFleetSites } from './api'
import { EMPTY_FILTERS } from './filters'

const p = resolvePeriod(DEFAULT_PERIOD)

describe('fleet status', () => {
  const ops = getFleetOperators(EMPTY_FILTERS, p)

  it('covers every operator and rolls up consistently to the fleet', () => {
    const k = getFleetKpis(EMPTY_FILTERS, p, null, null)
    expect(ops.length).toBe(4)
    expect(ops.reduce((a, o) => a + o.egms, 0)).toBe(k.egms)
    expect(ops.reduce((a, o) => a + o.offline, 0)).toBe(k.offline)
    for (const o of ops) {
      expect(o.online + o.offline).toBe(o.egms)
      const sites = getFleetSites(EMPTY_FILTERS, p, o.id)
      expect(sites.length).toBe(o.sites)
      expect(sites.reduce((a, s) => a + s.egms, 0)).toBe(o.egms)
      expect(sites.reduce((a, s) => a + s.offline, 0)).toBe(o.offline)
    }
  })

  it('shows a spread of statuses, led by the worst operator', () => {
    const worst = [...ops].sort((a, b) => a.pctOnline! - b.pctOnline!)[0]
    expect(worst.status).toBe('red')
    expect(ops.some((o) => o.status === 'amber')).toBe(true)
    expect(ops.some((o) => o.status === 'green')).toBe(true)
  })

  it('lists machines whose online flag follows the comms threshold', () => {
    const site = getFleetSites(EMPTY_FILTERS, p, ops[0].id)[0]
    const machines = getFleetMachines(EMPTY_FILTERS, p, site.id)
    expect(machines.length).toBe(site.egms)
    for (const m of machines) {
      expect(m.online).toBe(m.lastCommMin < CONFIG.fleet.OFFLINE_AFTER_MIN)
      expect(m.trend.length).toBe(p.buckets.length)
      expect(m.uptime == null || (m.uptime >= 0 && m.uptime <= 100)).toBe(true)
    }
    expect(machines.filter((m) => !m.online).length).toBe(site.offline)
  })

  it('formats elapsed time', () => {
    expect(sinceMin(0.4)).toBe('<1 min')
    expect(sinceMin(42)).toBe('42 min')
    expect(sinceMin(185)).toBe('3 h 5 min')
    expect(sinceMin(2 * 1440 + 4 * 60 + 10)).toBe('2 d 4 h')
  })
})
