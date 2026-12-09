import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { listPaymentsForYear, type Payment, type Subscription } from './api'
import {
  buildOverview,
  currentPeriod,
  shiftPeriod,
  type Period,
  type PeriodKind,
  type Totals,
} from './overview'

const whole = (n: number) => Math.round(n).toLocaleString('en-US')

const MONTHS_SHORT = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2026, i, 1)).toLocaleDateString('th-TH', { month: 'short', timeZone: 'UTC' }),
)

function periodLabel(p: Period, long = false) {
  const be = p.year + 543
  if (p.kind === 'year') return `ปี ${be}`
  const name = new Date(Date.UTC(p.year, p.month - 1, 1)).toLocaleDateString('th-TH', {
    month: long ? 'long' : 'short', timeZone: 'UTC',
  })
  return `${name} ${be}`
}

/** ยอดบาทเป็นตัวหลัก สกุลอื่นต่อท้ายเป็นข้อความเล็ก */
const thb = (t: Totals) => t.get('THB') ?? 0
const others = (t: Totals) =>
  [...t.entries()].filter(([c, n]) => c !== 'THB' && n > 0).map(([c, n]) => `${whole(n)} ${c}`)

export function Overview({ items, version }: { items: Subscription[]; version: number }) {
  const [period, setPeriod] = useState<Period>(() => currentPeriod('month'))
  const [payments, setPayments] = useState<Record<number, Payment[]>>({})
  const [error, setError] = useState('')
  const loaded = payments[period.year]

  useEffect(() => {
    setPayments({}) // มีการจ่ายใหม่ ให้โหลดใหม่
  }, [version])

  useEffect(() => {
    if (loaded) return
    let cancelled = false
    listPaymentsForYear(period.year)
      .then((rows) => !cancelled && setPayments((p) => ({ ...p, [period.year]: rows })))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => { cancelled = true }
  }, [period.year, loaded])

  const data = useMemo(() => buildOverview(period, items, loaded ?? []), [period, items, loaded])
  const paid = thb(data.paid)
  const due = thb(data.due)
  const share = paid + due > 0 ? paid / (paid + due) : 0
  const extra = [...others(data.paid).map((t) => `จ่ายแล้ว ${t}`), ...others(data.due).map((t) => `ค้าง ${t}`)]
  const maxBar = Math.max(1, ...data.months.map((m) => m.paid + m.due))
  const now = currentPeriod()

  const setKind = (kind: PeriodKind) => setPeriod((p) => ({ ...p, kind }))

  return (
    <div className="space-y-4">
      {/* เลือกช่วงเวลา */}
      <div className="flex items-center gap-2">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface/70 p-1" role="radiogroup">
          {(['month', 'year'] as const).map((k) => (
            <button key={k} role="radio" aria-checked={period.kind === k} onClick={() => setKind(k)}
              className={`h-8 rounded-lg px-3 text-[14px] transition-colors duration-150 ${
                period.kind === k ? 'bg-surface font-medium text-brand shadow-[0_1px_2px_rgba(15,29,51,0.08)]' : 'text-ink-2'
              }`}>
              {k === 'month' ? 'รายเดือน' : 'รายปี'}
            </button>
          ))}
        </div>
        <div className="ml-auto flex h-10 items-center rounded-xl bg-surface shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
          <button aria-label="ก่อนหน้า" onClick={() => setPeriod((p) => shiftPeriod(p, -1))}
            className="flex size-10 items-center justify-center text-ink-2 transition-colors hover:text-ink">
            <ChevronLeft size={18} strokeWidth={1.75} />
          </button>
          <span className="min-w-20 text-center text-[14px] font-medium tabular-nums">{periodLabel(period)}</span>
          <button aria-label="ถัดไป" onClick={() => setPeriod((p) => shiftPeriod(p, 1))}
            className="flex size-10 items-center justify-center text-ink-2 transition-colors hover:text-ink">
            <ChevronRight size={18} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {error && <p className="rounded-xl bg-danger-soft p-3 text-[14px] text-danger">{error}</p>}

      {/* การ์ดหลัก */}
      <section className="animate-rise rounded-2xl bg-brand p-5 text-white">
        <p className="text-[13px] text-white/80">ภาพรวม {periodLabel(period, true)}</p>
        <div className="mt-3 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[13px] text-white/80">จ่ายแล้ว</p>
            <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[30px] leading-none font-medium">{whole(paid)}</span>
              <span className="text-[13px] text-white/80">THB</span>
            </p>
          </div>
          <div>
            <p className="text-[13px] text-white/80">ยังต้องจ่าย</p>
            <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[30px] leading-none font-medium text-coin">{whole(due)}</span>
              <span className="text-[13px] text-white/80">THB</span>
            </p>
          </div>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-coin" aria-hidden="true">
          <div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
        </div>
        <p className="mt-2 text-[13px] text-white/80 tabular-nums">
          {paid + due > 0 ? `จ่ายไปแล้ว ${Math.round(share * 100)}% ของทั้ง${period.kind === 'month' ? 'เดือน' : 'ปี'}` : 'ช่วงนี้ไม่มีค่าใช้จ่าย'}
        </p>
        {extra.length > 0 && <p className="mt-1 text-[13px] text-white/70 tabular-nums">{extra.join(' · ')}</p>}
      </section>

      {/* กราฟรายเดือนทั้งปี */}
      <section className="rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
        <div className="flex items-baseline justify-between">
          <h2 className="font-medium">ค่าใช้จ่ายรายเดือน ปี {period.year + 543}</h2>
          <span className="text-[12px] text-ink-3">THB</span>
        </div>
        <div className="mt-2 flex gap-4 text-[12px] text-ink-2">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" />จ่ายแล้ว</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-coin" />ยังต้องจ่าย</span>
        </div>

        <div className="mt-4 flex h-40 items-end gap-1.5">
          {data.months.map((m, i) => {
            const selected = period.kind === 'month' ? period.month === i + 1 : period.year === now.year && now.month === i + 1
            const dim = period.kind === 'month' && !selected
            const total = m.paid + m.due
            return (
              <button key={i} onClick={() => setPeriod({ kind: 'month', year: period.year, month: i + 1 })}
                aria-label={`${MONTHS_SHORT[i]} จ่ายแล้ว ${whole(m.paid)} ยังต้องจ่าย ${whole(m.due)} บาท`}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
                {selected && total > 0 && (
                  <span className="text-[11px] font-medium text-ink tabular-nums">{whole(total)}</span>
                )}
                <span className="flex w-full flex-col justify-end overflow-hidden rounded-md bg-raised/60"
                  style={{ height: `${Math.max(total / maxBar, total > 0 ? 0.04 : 0.02) * 100}%` }}>
                  <span className={`w-full ${dim ? 'bg-coin/40' : 'bg-coin'}`} style={{ height: `${total ? (m.due / total) * 100 : 0}%` }} />
                  <span className={`w-full ${dim ? 'bg-brand/30' : 'bg-brand'}`} style={{ height: `${total ? (m.paid / total) * 100 : 0}%` }} />
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-2 flex gap-1.5">
          {MONTHS_SHORT.map((label, i) => (
            <span key={label} className={`flex-1 text-center text-[11px] ${
              period.kind === 'month' && period.month === i + 1 ? 'font-medium text-brand' : 'text-ink-3'
            }`}>
              {label}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-ink-3">แตะแท่งเพื่อดูเดือนนั้น{others(data.paid).length + others(data.due).length > 0 ? ' · กราฟนับเฉพาะรายการที่เป็นบาท' : ''}</p>
      </section>

      {/* แยกตามรายการ */}
      <section className="rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
        <h2 className="font-medium">แยกตามรายการ · {periodLabel(period)}</h2>
        {data.items.length === 0 ? (
          <p className="mt-3 text-[14px] text-ink-3">ช่วงนี้ไม่มีรายการ</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {data.items.map((r) => {
              const max = Math.max(...data.items.filter((x) => x.currency === r.currency).map((x) => x.paid + x.due))
              const total = r.paid + r.due
              return (
                <li key={r.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate">{r.name}</span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {whole(total)} <span className="text-[13px] font-normal text-ink-3">{r.currency}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-raised" style={{ width: `${(total / max) * 100}%` }}>
                    <span className="h-full bg-brand" style={{ width: `${(r.paid / total) * 100}%` }} />
                    <span className="h-full bg-coin" style={{ width: `${(r.due / total) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-[12px] text-ink-3 tabular-nums">
                    {[r.paid > 0 && `จ่ายแล้ว ${whole(r.paid)}`, r.due > 0 && `ยังต้องจ่าย ${whole(r.due)}`].filter(Boolean).join(' · ')}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
