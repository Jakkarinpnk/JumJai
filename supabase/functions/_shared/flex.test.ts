import { describe, expect, it } from 'vitest'
import { checkFlexLimits } from './flex-limits'
import { addedMessage, helpMessage, monthBars, paidMessage, reminderMessage, summaryMessage, type FlexMessage, type ReminderItem } from './flex'
import { buildOverview, type PaymentLike, type Period, type SubLike } from './overview'
import { THAI_MONTHS } from './parse'

const item = (i: number, days = 0, name = `Item ${i}`): ReminderItem => ({
  id: `id${i}`, name, price: 100, currency: 'THB', next_due_date: '2026-12-10', days,
})
const json = (m: FlexMessage) => JSON.stringify(m)
const contents = (m: FlexMessage) => m.contents as { type: string; contents: unknown[] }
const count = (s: string, sub: string) => s.split(sub).length - 1

describe('reminderMessage', () => {
  const netflix: ReminderItem = { id: 'u1', name: 'Netflix', price: 419, currency: 'THB', next_due_date: '2026-12-07', days: -2 }
  const spotify: ReminderItem = { id: 'u2', name: 'Spotify', price: 139, currency: 'THB', next_due_date: '2026-12-11', days: 2 }

  it('2 รายการ: ข้อความ สถานะ และปุ่มจ่าย', () => {
    const m = reminderMessage([netflix, spotify])
    expect(m.altText).toBe('ต้องจ่าย 2 รายการ')
    expect(contents(m).type).toBe('bubble')
    const s = json(m)
    for (const t of ['เกินกำหนด 2 วัน', 'อีก 2 วัน', 'pay|u1|2026-12-07', 'pay|u2|2026-12-11', 'จ่าย Netflix แล้ว', 'ต้องจ่าย 2 รายการ']) {
      expect(s).toContain(t)
    }
    expect(s).not.toContain('🔔')
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('6 รายการยังเป็นบับเบิลเดียว, 7 รายการแบ่งเป็น carousel 2 บับเบิล', () => {
    expect(contents(reminderMessage(Array.from({ length: 6 }, (_, i) => item(i)))).type).toBe('bubble')
    const m = reminderMessage(Array.from({ length: 7 }, (_, i) => item(i)))
    expect(contents(m).type).toBe('carousel')
    expect(contents(m).contents).toHaveLength(2)
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('80 รายการ ชื่อยาว 60 ตัวอักษร: ไม่เกินข้อจำกัด LINE และบอกจำนวนที่ถูกตัด', () => {
    const m = reminderMessage(Array.from({ length: 80 }, (_, i) => item(i, -1, 'ก'.repeat(60))))
    expect(contents(m).type).toBe('carousel')
    expect(contents(m).contents.length).toBeLessThanOrEqual(12)
    const s = json(m)
    const hidden = Number(/และอีก (\d+) รายการ/.exec(s)?.[1])
    expect(hidden).toBeGreaterThan(0)
    expect(count(s, '"data":"pay|') + hidden).toBe(80)
    expect(m.altText).toBe('ต้องจ่าย 80 รายการ')
    expect(checkFlexLimits(m)).toEqual([])
  })
})

describe('paidMessage', () => {
  const base = { name: 'Netflix', dueDate: '2026-12-07', next: '2027-01-07', alreadyPaid: false, nextOverdue: false }

  it('จ่ายสำเร็จ: ชื่อ รอบถัดไป และตรา paw', () => {
    const m = paidMessage(base)
    const s = json(m)
    for (const t of ['บันทึกการจ่ายแล้ว', 'Netflix', 'รอบถัดไป', '/paw.png']) expect(s).toContain(t)
    expect(s).not.toContain('รอบนี้บันทึกไปแล้ว')
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('กดซ้ำ: บอกว่าบันทึกไปแล้ว และไม่มีรอบถัดไป', () => {
    const s = json(paidMessage({ ...base, alreadyPaid: true }))
    expect(s).toContain('รอบนี้บันทึกไปแล้ว')
    expect(s).not.toContain('รอบถัดไป')
  })

  it('รอบถัดไปเลยกำหนดแล้ว: บอกให้กดจ่ายต่อที่หน้ารายการ', () => {
    expect(json(paidMessage({ ...base, nextOverdue: true }))).toContain('กดจ่ายต่อได้ที่หน้ารายการทั้งหมด')
  })
})

describe('checkFlexLimits', () => {
  const wrap = (altText: string, action: unknown): FlexMessage => ({
    type: 'flex', altText, contents: { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'button', action }] } },
  })
  const ok = { type: 'postback', label: 'ok', data: 'x', displayText: 'x' }

  it('ผ่านเมื่อไม่เกินข้อจำกัด', () => expect(checkFlexLimits(wrap('a', ok))).toEqual([]))
  it('รายงานป้ายปุ่มเกิน 20', () =>
    expect(checkFlexLimits(wrap('a', { ...ok, label: 'x'.repeat(21) }))).not.toEqual([]))
  it('รายงาน altText เกิน 400', () => expect(checkFlexLimits(wrap('a'.repeat(401), ok))).not.toEqual([]))
  it('รายงานลิงก์ที่ไม่ใช่ https', () =>
    expect(checkFlexLimits(wrap('a', { type: 'uri', label: 'เปิด', uri: 'http://x.com' }))).not.toEqual([]))
  it('นับขนาดเป็นไบต์ (ภาษาไทย 3 ไบต์ต่ออักษร)', () => {
    const big = wrap('a', ok)
    ;(big.contents as { body: { contents: unknown[] } }).body.contents.push({ type: 'text', text: 'ก'.repeat(20_000) })
    expect(JSON.stringify(big).length).toBeLessThan(50_000) // จำนวนอักษรยังไม่เกิน
    expect(checkFlexLimits(big)).not.toEqual([]) // แต่เกินเมื่อนับไบต์
  })
  it('รายงาน postback data เกิน 300', () =>
    expect(checkFlexLimits(wrap('a', { ...ok, data: 'x'.repeat(301) }))).not.toEqual([]))
})

// ---------- Task 5 ----------
const TODAY = '2026-12-09'
const dec: Period = { kind: 'month', year: 2026, month: 12 }
const year: Period = { kind: 'year', year: 2026, month: 1 }
const WEB = 'https://miniapp.line.me/2013050798-sEoVri7c?tab=overview'
const netflix: SubLike = { id: 'a', name: 'Netflix', price: 419, currency: 'THB', cycle: 'monthly', anchor_date: '2026-12-20', next_due_date: '2026-12-20' }
const chatgpt: SubLike = { id: 'b', name: 'ChatGPT', price: 20, currency: 'USD', cycle: 'monthly', anchor_date: '2026-12-15', next_due_date: '2026-12-15' }
const spotifyPaid: PaymentLike = { subscription_id: 'c', paid_at: '2026-12-03T05:00:00Z', price: 139, currency: 'THB', subscriptions: { name: 'Spotify' } }

describe('monthBars', () => {
  it('เดือนว่างสูง 2 เดือนมากสุดสูง 48 ที่เหลือตามสัดส่วน', () => {
    const months = Array.from({ length: 12 }, () => ({ paid: 0, due: 0 }))
    months[1] = { paid: 100, due: 0 }
    months[2] = { paid: 50, due: 150 }
    const bars = monthBars(months)
    expect(bars).toHaveLength(12)
    expect(bars[0]).toBe(2)
    expect(bars[1]).toBe(24)
    expect(bars[2]).toBe(48)
  })
  it('ไม่มีข้อมูลเลยก็ไม่หารศูนย์', () => {
    expect(monthBars(Array.from({ length: 12 }, () => ({ paid: 0, due: 0 })))).toEqual(Array(12).fill(2))
  })
})

describe('summaryMessage', () => {
  it('เดือน: ตัวเลข เปอร์เซ็นต์ รายการ และสกุลอื่น', () => {
    const o = buildOverview(dec, [netflix, chatgpt], [spotifyPaid], TODAY)
    const m = summaryMessage({ period: dec, overview: o, webUrl: WEB })
    const s = json(m)
    for (const t of ['ภาพรวม ธันวาคม 2569', '139', '419', '25%', 'Netflix', 'Spotify', 'ChatGPT', 'USD', 'ดูภาพรวมในเว็บ', WEB]) {
      expect(s).toContain(t)
    }
    expect(THAI_MONTHS.some((mo) => s.includes(mo.short))).toBe(false) // ไม่มีแท่งเดือน
    expect(m.altText).toBe('ภาพรวม ธันวาคม 2569 จ่ายแล้ว 139 THB ยังต้องจ่าย 419 THB')
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('ปี: มีหัวปีและป้ายเดือนย่อครบ 12', () => {
    const o = buildOverview(year, [netflix], [spotifyPaid], TODAY)
    const s = json(summaryMessage({ period: year, overview: o, webUrl: WEB }))
    expect(s).toContain('ภาพรวมปี 2569')
    for (const mo of THAI_MONTHS) expect(s).toContain(mo.short)
  })

  it('ไม่มีรายการเลย: บอกว่ายังไม่มี ไม่ใช่ 0% หรือ NaN', () => {
    const o = buildOverview(dec, [], [], TODAY)
    const m = summaryMessage({ period: dec, overview: o, webUrl: WEB })
    const s = json(m)
    expect(s).toContain('ยังไม่มีรายการในช่วงนี้')
    expect(s).not.toContain('0%')
    expect(s).not.toContain('NaN')
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('มีแต่สกุลอื่น: ไม่ล้ม ไม่มีเปอร์เซ็นต์', () => {
    const o = buildOverview(dec, [chatgpt], [], TODAY)
    const s = json(summaryMessage({ period: dec, overview: o, webUrl: WEB }))
    expect(s).toContain('ChatGPT')
    expect(s).not.toContain('จ่ายไปแล้ว')
    expect(s).not.toContain('NaN')
    expect(s).not.toContain('ยังไม่มีรายการในช่วงนี้')
  })

  it('รายการเยอะ: แสดงสูงสุด 5 อันดับแรก', () => {
    const many = Array.from({ length: 9 }, (_, i): SubLike => ({
      ...netflix, id: `m${i}`, name: `Svc${i}`, price: 100 + i, anchor_date: '2026-12-20', next_due_date: '2026-12-20',
    }))
    const s = json(summaryMessage({ period: dec, overview: buildOverview(dec, many, [], TODAY), webUrl: WEB }))
    expect(count(s, 'Svc')).toBe(5)
    expect(s).toContain('Svc8') // แพงสุด
  })
})

describe('helpMessage', () => {
  it('มีตัวอย่างการพิมพ์และคำสั่งสรุป', () => {
    const m = helpMessage()
    const s = json(m)
    for (const t of ['วิธีใช้', 'ยูทูป 70 ทุกวันที่ 2 รายเดือน', 'ChatGPT 20 USD ทุกวันที่ 15', 'iCloud 1200 ทุกวันที่ 5 มี.ค. รายปี', 'สรุปเดือนนี้', 'สรุปปีนี้']) {
      expect(s).toContain(t)
    }
    expect(checkFlexLimits(m)).toEqual([])
  })
})

describe('addedMessage', () => {
  const base = { id: 'id1', name: 'ยูทูป', price: 70, currency: 'THB', cycle: 'monthly' as const, nextDue: '2027-01-02', editUrl: 'https://miniapp.line.me/2013050798-sEoVri7c?tab=list' }

  it('รายเดือน: สรุปรายการ ปุ่มยกเลิก และปุ่มแก้ไขในเว็บ', () => {
    const m = addedMessage(base)
    const s = json(m)
    for (const t of ['ยูทูป', '70 THB', 'ทุกเดือน', 'undo|id1', 'ยกเลิก', 'แก้ไขในเว็บ', base.editUrl, 'ครบกำหนดถัดไป']) {
      expect(s).toContain(t)
    }
    expect(checkFlexLimits(m)).toEqual([])
  })

  it('รายปี และชื่อยาว 60 ตัวอักษร ผ่านข้อจำกัด', () => {
    const m = addedMessage({ ...base, cycle: 'yearly', name: 'ก'.repeat(60) })
    expect(json(m)).toContain('ทุกปี')
    expect(checkFlexLimits(m)).toEqual([])
  })
})
