import { useMemo, type ReactNode } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowDown, faArrowUp, faCheck, faCircleExclamation, faTriangleExclamation, faChevronRight } from '@fortawesome/free-solid-svg-icons'
import type { SortState } from '../state'

export type Tone = 'green' | 'amber' | 'red'

/** Colour is never the only signal: each tone also has its own icon and a text label for screen readers. */
export const TONE = {
  green: { fill: 'bg-good', ink: 'text-good-ink', tint: 'bg-good-bg', icon: faCheck },
  amber: { fill: 'bg-warn', ink: 'text-warn-ink', tint: 'bg-warn-bg', icon: faTriangleExclamation },
  red: { fill: 'bg-alert', ink: 'text-alert-ink', tint: 'bg-alert-bg', icon: faCircleExclamation },
} as const

export interface Column<R> {
  key: string
  label: string
  /** Tailwind width class; one column should omit it to take the remaining space. */
  width?: string
  align?: 'left' | 'right'
  /** Ascending comparison. Omit for a column that can't be sorted. */
  compare?: (a: R, b: R) => number
  /** Direction used the first time the column is clicked. */
  firstDir?: 'asc' | 'desc'
  render: (r: R) => ReactNode
  /** Totals row cell. */
  footer?: ReactNode
  hint?: string
}

interface Props<R> {
  /** Accessible name for the table. */
  caption: string
  columns: Column<R>[]
  rows: R[]
  rowKey: (r: R) => string | number
  tone: (r: R) => Tone
  toneLabel: (r: R) => string
  sort: SortState
  onSort: (s: SortState) => void
  /** Makes rows drillable: the whole row is clickable and the first button in it takes keyboard focus. */
  onRowClick?: (r: R) => void
  footer?: { label: string; tone: Tone; toneLabel: string }
  emptyText: string
}

export function StatusCell({ tone, label }: { tone: Tone; label: string }) {
  const t = TONE[tone]
  return (
    <td className={`w-9 border-b border-card text-center text-white ${t.fill}`} title={label}>
      <FontAwesomeIcon icon={t.icon} className="h-3 w-3" aria-hidden />
      <span className="sr-only">{label}</span>
    </td>
  )
}

/** Header cells stick just below the page header, whose height Header.tsx publishes as --hdr-h. */
export function DataGrid<R>({ caption, columns, rows, rowKey, tone, toneLabel, sort, onSort, onRowClick, footer, emptyText }: Props<R>) {
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key && c.compare)
    if (!col) return rows
    const sign = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => sign * col.compare!(a, b))
  }, [rows, columns, sort])

  const click = (c: Column<R>) => onSort({ key: c.key, dir: sort.key === c.key ? (sort.dir === 'asc' ? 'desc' : 'asc') : (c.firstDir ?? 'asc') })
  const drillable = !!onRowClick

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[13px]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="sticky z-10 w-9 border-b border-line bg-card" style={{ top: 'var(--hdr-h, 140px)' }}>
            <span className="sr-only">Status</span>
          </th>
          {columns.map((c) => {
            const active = sort.key === c.key && !!c.compare
            return (
              <th
                key={c.key}
                scope="col"
                aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                className={`sticky z-10 border-b border-line bg-card px-2.5 py-1.5 text-[12px] font-medium text-muted ${c.width ?? ''} ${c.align === 'right' ? 'text-right' : ''}`}
                style={{ top: 'var(--hdr-h, 140px)' }}
                title={c.hint}
              >
                {c.compare ? (
                  <button
                    type="button"
                    onClick={() => click(c)}
                    className={`inline-flex items-center gap-1 rounded px-0.5 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary ${active ? 'text-ink' : ''} ${c.align === 'right' ? 'flex-row-reverse' : ''}`}
                  >
                    {c.label}
                    <FontAwesomeIcon icon={active && sort.dir === 'desc' ? faArrowDown : faArrowUp} className={`h-2.5 w-2.5 ${active ? 'text-primary' : 'text-line'}`} aria-hidden />
                  </button>
                ) : (
                  c.label
                )}
              </th>
            )
          })}
          {drillable && <th className="sticky z-10 w-7 border-b border-line bg-card" style={{ top: 'var(--hdr-h, 140px)' }} />}
        </tr>
      </thead>
      <tbody>
        {sorted.length === 0 && (
          <tr>
            <td colSpan={columns.length + 1 + (drillable ? 1 : 0)} className="px-3 py-10 text-center text-faint">
              {emptyText}
            </td>
          </tr>
        )}
        {sorted.map((r) => (
          <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={`group ${drillable ? 'cursor-pointer' : ''} hover:bg-[#f5f6fa]`}>
            <StatusCell tone={tone(r)} label={toneLabel(r)} />
            {columns.map((c) => (
              <td key={c.key} className={`truncate border-b border-line px-2.5 py-[7px] ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                {c.render(r)}
              </td>
            ))}
            {drillable && (
              <td className="border-b border-line pr-2 text-right text-faint group-hover:text-primary">
                <FontAwesomeIcon icon={faChevronRight} className="h-3 w-3" aria-hidden />
              </td>
            )}
          </tr>
        ))}
      </tbody>
      {footer && sorted.length > 0 && (
        <tfoot>
          <tr className="bg-[#f5f6fa] font-semibold text-ink">
            <StatusCell tone={footer.tone} label={footer.toneLabel} />
            {columns.map((c, i) => (
              <td key={c.key} className={`px-2.5 py-2 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                {i === 0 ? footer.label : c.footer}
              </td>
            ))}
            {drillable && <td />}
          </tr>
        </tfoot>
      )}
    </table>
  )
}
