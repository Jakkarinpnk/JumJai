// แปลงข้อความที่พิมพ์ใน LINE เป็นคำสั่ง (ไม่ใช้ Deno API เพื่อให้ทดสอบด้วย vitest ได้)
import type { Cycle } from './dates.ts'
import type { PeriodKind } from './overview.ts'

export const THAI_MONTHS: { short: string; full: string }[] = [
  { short: 'ม.ค.', full: 'มกราคม' },
  { short: 'ก.พ.', full: 'กุมภาพันธ์' },
  { short: 'มี.ค.', full: 'มีนาคม' },
  { short: 'เม.ย.', full: 'เมษายน' },
  { short: 'พ.ค.', full: 'พฤษภาคม' },
  { short: 'มิ.ย.', full: 'มิถุนายน' },
  { short: 'ก.ค.', full: 'กรกฎาคม' },
  { short: 'ส.ค.', full: 'สิงหาคม' },
  { short: 'ก.ย.', full: 'กันยายน' },
  { short: 'ต.ค.', full: 'ตุลาคม' },
  { short: 'พ.ย.', full: 'พฤศจิกายน' },
  { short: 'ธ.ค.', full: 'ธันวาคม' },
]

export type ParsedSubscription = {
  name: string
  price: number
  currency: string
  cycle: Cycle
  day: number
  month: number | null
}

export type Command =
  | { kind: 'summary'; period: PeriodKind }
  | { kind: 'help' }
  | { kind: 'add'; sub: ParsedSubscription }

const MAX_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const MAX_PRICE = 9_999_999
const MAX_NAME = 60

const monthNumber = new Map<string, number>()
THAI_MONTHS.forEach((m, i) => {
  monthNumber.set(m.short, i + 1)
  monthNumber.set(m.full, i + 1)
})

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const monthPattern = [...monthNumber.keys()]
  .sort((a, b) => b.length - a.length)
  .map(escapeRe)
  .join('|')

// <ชื่อ> <ราคา> [สกุล] ทุกวันที่ <วัน> [เดือน] [รายเดือน|รายปี]
// ชื่อแบบไม่โลภ: เลขที่ติดกับสกุล/ทุกวันที่ จึงเป็นราคาเสมอ (Office 365 120 -> ชื่อ Office 365)
const ADD_RE = new RegExp(
  `^(.+?) (\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?: ([A-Za-z]{3}|บาท))? ทุกวันที่ (\\d{1,2})(?: (${monthPattern}))?(?: (รายเดือน|รายปี))?$`,
)

function parseAdd(text: string): ParsedSubscription | null {
  const m = ADD_RE.exec(text)
  if (!m) return null
  const [, name, rawPrice, rawCurrency, rawDay, rawMonth, rawCycle] = m

  const priceText = rawPrice.replace(/,/g, '')
  if (/\.\d{3,}/.test(priceText)) return null
  const price = Number(priceText)
  if (!(price > 0) || price > MAX_PRICE) return null

  const nameLength = [...name].length
  if (nameLength < 1 || nameLength > MAX_NAME) return null

  const day = Number(rawDay)
  if (day < 1 || day > 31) return null

  const cycle: Cycle = rawCycle === 'รายปี' ? 'yearly' : 'monthly'
  const month = rawMonth ? monthNumber.get(rawMonth)! : null
  if (cycle === 'yearly' && (month === null || day > MAX_DAYS[month - 1])) return null
  if (cycle === 'monthly' && month !== null) return null

  const currency = !rawCurrency || rawCurrency === 'บาท' ? 'THB' : rawCurrency.toUpperCase()
  return { name, price, currency, cycle, day, month }
}

export function parseCommand(input: string): Command {
  const text = input.normalize('NFC').trim().replace(/\s+/g, ' ')

  if (text === 'สรุป' || text === 'สรุปเดือนนี้') return { kind: 'summary', period: 'month' }
  if (text === 'สรุปปีนี้') return { kind: 'summary', period: 'year' }
  if (/^(วิธีใช้|help)$/i.test(text)) return { kind: 'help' }

  const sub = parseAdd(text)
  return sub ? { kind: 'add', sub } : { kind: 'help' }
}

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const clamped = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`

/**
 * วันครบกำหนดแรก และวันอ้างอิง (anchor) ที่มีวันที่ตรงกับที่พิมพ์เสมอ
 * (nextDueDate ใช้เฉพาะวันที่ของ anchor จึงไม่ติดวันที่ 28 หลังเดือนสั้น)
 */
export function firstDueDate(
  sub: Pick<ParsedSubscription, 'cycle' | 'day' | 'month'>,
  today: string,
): { due: string; anchor: string } {
  const [ty, tm] = today.split('-').map(Number)
  const month = sub.cycle === 'yearly' ? (sub.month ?? tm) : tm

  let y = ty
  let m = month
  let due = clamped(y, m, sub.day)
  if (due < today) {
    if (sub.cycle === 'yearly') y += 1
    else if (m === 12) { y += 1; m = 1 } else m += 1
    due = clamped(y, m, sub.day)
  }

  // หาเดือน (รายเดือน) หรือปี (รายปี) แรกที่มีวันที่นั้นจริง
  let ay = y
  let am = m
  for (let i = 0; i < 12 && lastDay(ay, am) < sub.day; i++) {
    if (sub.cycle === 'yearly') ay += 1
    else if (am === 12) { ay += 1; am = 1 } else am += 1
  }
  return { due, anchor: `${ay}-${pad(am)}-${pad(sub.day)}` }
}
