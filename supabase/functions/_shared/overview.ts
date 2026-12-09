// คำนวณภาพรวมรายเดือน/รายปี (ไม่ยุ่งกับหน้าจอ ทดสอบแยกได้)
import { type Cycle, nextDueDate, todayInBangkok } from './dates.ts'

/** ส่วนของรายการที่สูตรสรุปต้องใช้ (Subscription ของเว็บเข้ากันได้ตามโครงสร้าง) */
export type SubLike = {
  id: string
  name: string
  price: number
  currency: string
  cycle: Cycle
  anchor_date?: string | null
  next_due_date: string
}

/** ส่วนของการจ่ายที่สูตรสรุปต้องใช้ (Payment ของเว็บเข้ากันได้ตามโครงสร้าง) */
export type PaymentLike = {
  subscription_id: string
  paid_at: string
  price: number
  currency: string
  subscriptions: { name: string } | null
}

export type PeriodKind = 'month' | 'year'
export type Period = { kind: PeriodKind; year: number; month: number } // month: 1-12

export type Totals = Map<string, number> // สกุลเงิน -> ยอด

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

export function periodRange(p: Period): [string, string] {
  if (p.kind === 'year') return [`${p.year}-01-01`, `${p.year}-12-31`]
  return [`${p.year}-${pad(p.month)}-01`, `${p.year}-${pad(p.month)}-${pad(lastDay(p.year, p.month))}`]
}

export function shiftPeriod(p: Period, step: number): Period {
  if (p.kind === 'year') return { ...p, year: p.year + step }
  const total = p.year * 12 + (p.month - 1) + step
  return { ...p, year: Math.floor(total / 12), month: (total % 12) + 1 }
}

export function currentPeriod(kind: PeriodKind = 'month'): Period {
  const [y, m] = todayInBangkok().split('-').map(Number)
  return { kind, year: y, month: m }
}

/** วันที่ตามเวลาไทยของเวลาที่กดจ่าย */
export const paidDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

const add = (t: Totals, currency: string, n: number) => t.set(currency, (t.get(currency) ?? 0) + n)

/**
 * วันครบกำหนดที่ยังไม่ได้จ่ายของรายการหนึ่ง ตั้งแต่รอบปัจจุบันจนถึง until
 * รอบที่เลยกำหนดแล้วยังนับอยู่ เพราะยังไม่ได้กดจ่าย
 */
export function unpaidDates(s: SubLike, until: string): string[] {
  const dates: string[] = []
  let d = s.next_due_date
  for (let i = 0; d <= until && i < 400; i++) {
    dates.push(d)
    d = nextDueDate(d, s.anchor_date ?? s.next_due_date, s.cycle as Cycle)
  }
  return dates
}

/**
 * รอบที่ยังต้องจ่ายในช่วง [start, end]
 * รอบที่เลยกำหนดไปก่อนช่วงนี้ ให้นับเข้าช่วงที่มี "วันนี้" อยู่ (เพราะยังค้างจ่ายอยู่ตอนนี้)
 */
function dueInRange(s: SubLike, start: string, end: string, today: string) {
  const containsToday = start <= today && today <= end
  return unpaidDates(s, end).filter((d) => d >= start || (containsToday && d < start))
}

export type ItemRow = { key: string; name: string; currency: string; paid: number; due: number }

export type Overview = {
  paid: Totals
  due: Totals
  /** ยอดบาทรายเดือนของทั้งปี (index 0 = ม.ค.) */
  months: { paid: number; due: number }[]
  items: ItemRow[]
}

export function buildOverview(
  p: Period,
  subs: SubLike[],
  payments: PaymentLike[],
  today = todayInBangkok(),
): Overview {
  const [start, end] = periodRange(p)
  const paid: Totals = new Map()
  const due: Totals = new Map()
  const rows = new Map<string, ItemRow>()
  const row = (key: string, name: string, currency: string) => {
    const k = `${key}|${currency}`
    if (!rows.has(k)) rows.set(k, { key: k, name, currency, paid: 0, due: 0 })
    return rows.get(k)!
  }

  for (const pay of payments) {
    const day = paidDay(pay.paid_at)
    if (day < start || day > end) continue
    add(paid, pay.currency, Number(pay.price))
    row(pay.subscription_id, pay.subscriptions?.name ?? 'รายการที่ลบแล้ว', pay.currency).paid += Number(pay.price)
  }

  for (const s of subs) {
    const n = dueInRange(s, start, end, today).length
    if (n === 0) continue
    add(due, s.currency, n * Number(s.price))
    row(s.id, s.name, s.currency).due += n * Number(s.price)
  }

  // กราฟทั้งปี นับเฉพาะบาท
  const months = Array.from({ length: 12 }, () => ({ paid: 0, due: 0 }))
  for (const pay of payments) {
    const day = paidDay(pay.paid_at)
    if (pay.currency !== 'THB' || !day.startsWith(`${p.year}-`)) continue
    months[Number(day.slice(5, 7)) - 1].paid += Number(pay.price)
  }
  for (const s of subs) {
    if (s.currency !== 'THB') continue
    for (let m = 1; m <= 12; m++) {
      const [ms, me] = periodRange({ kind: 'month', year: p.year, month: m })
      months[m - 1].due += dueInRange(s, ms, me, today).length * Number(s.price)
    }
  }

  const items = [...rows.values()]
    .filter((r) => r.paid + r.due > 0)
    .sort((a, b) => (a.currency === b.currency ? b.paid + b.due - (a.paid + a.due) : a.currency === 'THB' ? -1 : 1))

  return { paid, due, months, items }
}

/** สัดส่วนที่จ่ายแล้วของยอดบาททั้งหมด (จ่ายแล้ว + ยังต้องจ่าย) คืน null เมื่อไม่มียอดบาทเลย */
export function paidPercent(o: Overview): number | null {
  const paid = o.paid.get('THB') ?? 0
  const total = paid + (o.due.get('THB') ?? 0)
  return total > 0 ? Math.round((paid / total) * 100) : null
}
