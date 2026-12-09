// ตัวสร้างการ์ด Flex ของ JumJai (ฟังก์ชันล้วน ไม่ใช้ Deno API)
import { type Overview, type Period, paidPercent } from './overview.ts'
import { THAI_MONTHS } from './parse.ts'

export const ASSET_BASE = 'https://xvfjmhwrhjovkbndnqql.supabase.co/storage/v1/object/public/flex'

export const COLOR = {
  brand: '#1e63c8',
  brandStrong: '#174f9f',
  brandSoft: '#e6effb',
  coin: '#f5b91e',
  coinSoft: '#fff4d1',
  coinInk: '#7a5000',
  danger: '#c4320a',
  dangerSoft: '#fdecea',
  ink: '#0f1d33',
  ink2: '#44526a',
  ink3: '#66728a',
  surface: '#ffffff',
}

export type FlexMessage = { type: 'flex'; altText: string; contents: unknown; quickReply?: unknown }

export type ReminderItem = {
  id: string
  name: string
  price: number
  currency: string
  next_due_date: string
  /** จำนวนวันถึงวันครบกำหนด ติดลบ = เลยกำหนดแล้ว */
  days: number
}

/** วันที่แบบไทย เช่น 7 ธ.ค. 69 */
export const formatDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC',
  })

/** ยอดรวมแบบปัดเป็นจำนวนเต็ม เหมือนแท็บภาพรวม */
export const money = (n: number, currency: string) =>
  `${Math.round(n).toLocaleString('en-US')} ${currency}`

/** ราคาของรายการเดียว แสดงทศนิยมตามจริง */
export const exactMoney = (n: number, currency: string) =>
  `${Number(n).toLocaleString('en-US')} ${currency}`

const text = (t: string, o: Record<string, unknown> = {}) => ({ type: 'text', text: t, wrap: true, ...o })

const chip = (label: string, bg: string, color: string) => ({
  type: 'box',
  layout: 'vertical',
  flex: 0,
  backgroundColor: bg,
  cornerRadius: '6px',
  paddingTop: '3px',
  paddingBottom: '3px',
  paddingStart: '8px',
  paddingEnd: '8px',
  contents: [text(label, { size: 'xs', color, wrap: false })],
})

const brandHeader = (title: string) => ({
  type: 'box',
  layout: 'horizontal',
  backgroundColor: COLOR.brand,
  paddingAll: '14px',
  spacing: 'md',
  alignItems: 'center',
  contents: [
    { type: 'image', url: `${ASSET_BASE}/logo.png`, size: '36px', aspectRatio: '1:1', flex: 0 },
    text(title, { color: COLOR.surface, weight: 'bold', size: 'md', flex: 1 }),
  ],
})

function status(days: number) {
  if (days < 0) return chip(`เกินกำหนด ${-days} วัน`, COLOR.dangerSoft, COLOR.danger)
  return chip(days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${days} วัน`, COLOR.coinSoft, COLOR.coinInk)
}

const row = (s: ReminderItem) => ({
  type: 'box',
  layout: 'vertical',
  spacing: 'sm',
  contents: [
    text(s.name, { weight: 'bold', color: COLOR.ink }),
    {
      type: 'box',
      layout: 'horizontal',
      spacing: 'md',
      alignItems: 'center',
      contents: [text(exactMoney(s.price, s.currency), { size: 'sm', color: COLOR.ink2, flex: 0, wrap: false }), status(s.days)],
    },
    {
      type: 'button',
      style: 'primary',
      color: COLOR.brand,
      height: 'sm',
      action: {
        type: 'postback',
        label: 'จ่ายแล้ว',
        data: `pay|${s.id}|${s.next_due_date}`,
        displayText: `จ่าย ${s.name} แล้ว`,
      },
    },
  ],
})

const PER_BUBBLE = 6
const MAX_BUBBLES = 12
// LINE จำกัดขนาด JSON 50 KB (นับไบต์) เผื่อส่วนห่อและบรรทัด "และอีก N รายการ" ไว้
const MAX_BYTES = 44_000
const byteLength = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length

/** ข้อความเตือน: รายการเกิน 6 แบ่งเป็นการ์ดเลื่อนข้าง ถ้าเกินที่ LINE รับไหวจะบอกจำนวนที่ตัดออก */
export function reminderMessage(items: ReminderItem[]): FlexMessage {
  const title = `ต้องจ่าย ${items.length} รายการ`

  const chunks: ReminderItem[][] = []
  let bytes = 0
  for (let i = 0; i < items.length && chunks.length < MAX_BUBBLES; i += PER_BUBBLE) {
    const chunk = items.slice(i, i + PER_BUBBLE)
    const size = byteLength(chunk.map(row))
    if (chunks.length > 0 && bytes + size > MAX_BYTES) break
    chunks.push(chunk)
    bytes += size
  }
  const hidden = items.length - chunks.reduce((n, c) => n + c.length, 0)

  const bubbles = chunks.map((chunk, i) => ({
    type: 'bubble',
    header: brandHeader(chunks.length > 1 ? `${title} (${i + 1}/${chunks.length})` : title),
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'lg',
      paddingAll: '16px',
      contents: [
        ...chunk.map(row),
        ...(hidden > 0 && i === chunks.length - 1
          ? [text(`และอีก ${hidden} รายการ ดูได้ที่หน้ารายการทั้งหมด`, { size: 'sm', color: COLOR.ink3 })]
          : []),
      ],
    },
  }))

  return {
    type: 'flex',
    altText: title,
    contents: bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles },
  }
}

/** การ์ดเล็กที่มีตราอุ้งเท้า ใช้เป็นฐานของข้อความตอบสั้น ๆ */
function stampCard(altText: string, lines: unknown[], footer?: unknown): FlexMessage {
  return {
    type: 'flex',
    altText: altText.slice(0, 400),
    contents: {
      type: 'bubble',
      size: 'kilo',
      body: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'lg',
        paddingAll: '16px',
        alignItems: 'center',
        contents: [
          { type: 'image', url: `${ASSET_BASE}/paw.png`, size: '48px', aspectRatio: '1:1', flex: 0 },
          { type: 'box', layout: 'vertical', spacing: 'xs', flex: 1, contents: lines },
        ],
      },
      ...(footer ? { footer } : {}),
    },
  }
}

export function paidMessage(r: {
  name: string
  dueDate: string
  next: string
  alreadyPaid: boolean
  nextOverdue: boolean
}): FlexMessage {
  const title = r.alreadyPaid ? 'รอบนี้บันทึกไปแล้ว' : 'บันทึกการจ่ายแล้ว'
  const lines = [
    text(title, { weight: 'bold', color: COLOR.brand }),
    text(r.name, { weight: 'bold', color: COLOR.ink }),
    text(`รอบ ${formatDate(r.dueDate)}`, { size: 'sm', color: COLOR.ink2 }),
  ]
  if (!r.alreadyPaid) {
    lines.push(text(`รอบถัดไป ${formatDate(r.next)}`, { size: 'sm', color: COLOR.ink2 }))
    if (r.nextOverdue) {
      lines.push(text('รอบถัดไปก็เลยกำหนดแล้ว กดจ่ายต่อได้ที่หน้ารายการทั้งหมด', { size: 'sm', color: COLOR.danger }))
    }
  }
  return stampCard(`${title} ${r.name}`, lines)
}

/** การ์ดเล็กสำหรับข้อความตอบสั้น ๆ (ซ้ำ ยกเลิก ผิดพลาด) */
export function noticeMessage(title: string, body: string): FlexMessage {
  return stampCard(`${title} ${body}`, [
    text(title, { weight: 'bold', color: COLOR.ink }),
    text(body, { size: 'sm', color: COLOR.ink2 }),
  ])
}

/** ความสูงแท่งกราฟรายเดือน (px) เดือนว่างได้ 2 เดือนมากสุดได้ 48 */
export function monthBars(months: { paid: number; due: number }[]): number[] {
  const totals = months.map((m) => m.paid + m.due)
  const max = Math.max(0, ...totals)
  return totals.map((t) => (max === 0 ? 2 : Math.max(2, Math.round((t / max) * 48))))
}

const figure = (label: string, value: string, color: string) => ({
  type: 'box',
  layout: 'vertical',
  flex: 1,
  spacing: 'xs',
  contents: [text(label, { size: 'xs', color: COLOR.ink3 }), text(value, { size: 'lg', weight: 'bold', color, wrap: false })],
})

const listRow = (name: string, amount: string) => ({
  type: 'box',
  layout: 'horizontal',
  spacing: 'md',
  contents: [
    text(name, { size: 'sm', color: COLOR.ink, flex: 1 }),
    text(amount, { size: 'sm', color: COLOR.ink2, align: 'end', flex: 0, wrap: false }),
  ],
})

const sectionLabel = (t: string) => text(t, { size: 'xs', color: COLOR.ink3, margin: 'md' })

function yearBars(overview: Overview) {
  const bars = monthBars(overview.months)
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'xs',
    alignItems: 'flex-end',
    margin: 'md',
    contents: bars.map((h, i) => ({
      type: 'box',
      layout: 'vertical',
      flex: 1,
      spacing: 'xs',
      alignItems: 'center',
      contents: [
        { type: 'box', layout: 'vertical', width: '100%', height: `${h}px`, backgroundColor: COLOR.brand, cornerRadius: '2px', contents: [] },
        text(THAI_MONTHS[i].short, { size: 'xxs', color: COLOR.ink3, wrap: false, align: 'center' }),
      ],
    })),
  }
}

/** การ์ดสรุป ตัวเลขมาจาก buildOverview ตัวเดียวกับแท็บภาพรวมในเว็บ */
export function summaryMessage(r: { period: Period; overview: Overview; webUrl: string }): FlexMessage {
  const { period, overview } = r
  const buddhist = period.year + 543
  const label = period.kind === 'year' ? `ปี ${buddhist}` : `${THAI_MONTHS[period.month - 1].full} ${buddhist}`
  const title = `ภาพรวม${period.kind === 'year' ? '' : ' '}${label}`

  const paid = overview.paid.get('THB') ?? 0
  const due = overview.due.get('THB') ?? 0
  const percent = paidPercent(overview)
  const empty = overview.paid.size === 0 && overview.due.size === 0
  const thbItems = overview.items.filter((i) => i.currency === 'THB').slice(0, 5)
  const otherItems = overview.items.filter((i) => i.currency !== 'THB').slice(0, 3)

  const body: unknown[] = []
  if (empty) {
    body.push(text('ยังไม่มีรายการในช่วงนี้', { color: COLOR.ink2 }))
  } else {
    if (percent !== null) {
      body.push({
        type: 'box',
        layout: 'horizontal',
        spacing: 'md',
        contents: [figure('จ่ายแล้ว', money(paid, 'THB'), COLOR.brand), figure('ยังต้องจ่าย', money(due, 'THB'), COLOR.coinInk)],
      })
      body.push({
        type: 'box',
        layout: 'horizontal',
        backgroundColor: COLOR.brandSoft,
        cornerRadius: '4px',
        height: '8px',
        margin: 'md',
        contents: percent > 0
          ? [{ type: 'box', layout: 'vertical', width: `${percent}%`, backgroundColor: COLOR.brand, cornerRadius: '4px', contents: [] }]
          : [],
      })
      body.push(text(`จ่ายไปแล้ว ${percent}%`, { size: 'xs', color: COLOR.ink2 }))
    }
    if (period.kind === 'year') body.push(yearBars(overview))
    if (thbItems.length > 0) {
      body.push(sectionLabel('รายการที่แพงที่สุด'))
      body.push(...thbItems.map((i) => listRow(i.name, money(i.paid + i.due, 'THB'))))
    }
    if (otherItems.length > 0) {
      body.push(sectionLabel('สกุลอื่น (นับแยก)'))
      body.push(...otherItems.map((i) => listRow(i.name, money(i.paid + i.due, i.currency))))
    }
  }

  return {
    type: 'flex',
    altText: empty ? `${title} ยังไม่มีรายการ` : `${title} จ่ายแล้ว ${money(paid, 'THB')} ยังต้องจ่าย ${money(due, 'THB')}`,
    contents: {
      type: 'bubble',
      header: brandHeader(title),
      body: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px', contents: body },
      footer: {
        type: 'box',
        layout: 'vertical',
        contents: [{
          type: 'button', style: 'primary', color: COLOR.brand, height: 'sm',
          action: { type: 'uri', label: 'ดูภาพรวมในเว็บ', uri: r.webUrl },
        }],
      },
    },
  }
}

const example = (t: string) => ({
  type: 'box',
  layout: 'vertical',
  backgroundColor: COLOR.brandSoft,
  cornerRadius: '8px',
  paddingAll: '10px',
  contents: [text(t, { size: 'sm', color: COLOR.ink })],
})

export function helpMessage(): FlexMessage {
  return {
    type: 'flex',
    altText: 'วิธีใช้ JumJai',
    contents: {
      type: 'bubble',
      header: brandHeader('วิธีใช้'),
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        paddingAll: '16px',
        contents: [
          text('เพิ่มรายการ พิมพ์ตามรูปแบบนี้', { size: 'sm', color: COLOR.ink2 }),
          example('ยูทูป 70 ทุกวันที่ 2 รายเดือน'),
          example('ChatGPT 20 USD ทุกวันที่ 15'),
          example('iCloud 1200 ทุกวันที่ 5 มี.ค. รายปี'),
          text('ไม่ใส่สกุลเงินจะเป็นบาท ไม่ใส่รอบจะเป็นรายเดือน รายปีต้องใส่เดือนด้วย', { size: 'xs', color: COLOR.ink3 }),
          sectionLabel('ดูสรุป พิมพ์'),
          example('สรุปเดือนนี้'),
          example('สรุปปีนี้'),
        ],
      },
    },
  }
}

export function addedMessage(r: {
  id: string
  name: string
  price: number
  currency: string
  cycle: 'monthly' | 'yearly'
  nextDue: string
  editUrl: string
}): FlexMessage {
  const lines = [
    text('เพิ่มรายการแล้ว', { weight: 'bold', color: COLOR.brand }),
    text(r.name, { weight: 'bold', color: COLOR.ink }),
    text(`${exactMoney(r.price, r.currency)} · ${r.cycle === 'monthly' ? 'ทุกเดือน' : 'ทุกปี'}`, { size: 'sm', color: COLOR.ink2 }),
    text(`ครบกำหนดถัดไป ${formatDate(r.nextDue)}`, { size: 'sm', color: COLOR.ink2 }),
  ]
  const footer = {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    contents: [
      {
        type: 'button', style: 'secondary', height: 'sm', flex: 1,
        action: { type: 'postback', label: 'ยกเลิก', data: `undo|${r.id}`, displayText: `ยกเลิก ${r.name}` },
      },
      {
        type: 'button', style: 'primary', color: COLOR.brand, height: 'sm', flex: 1,
        action: { type: 'uri', label: 'แก้ไขในเว็บ', uri: r.editUrl },
      },
    ],
  }
  return stampCard(`เพิ่ม ${r.name} แล้ว`, lines, footer)
}
