import { describe, expect, it } from 'vitest'
import { nextDueDate } from './dates'
import { firstDueDate, parseCommand, type ParsedSubscription } from './parse'

const add = (
  name: string, price: number, currency: string,
  cycle: 'monthly' | 'yearly', day: number, month: number | null = null,
) => ({ kind: 'add', sub: { name, price, currency, cycle, day, month } as ParsedSubscription })

describe('parseCommand: เพิ่มรายการ', () => {
  it.each([
    ['ยูทูป 70 ทุกวันที่ 2 รายเดือน', add('ยูทูป', 70, 'THB', 'monthly', 2)],
    ['ยูทูป 70 ทุกวันที่ 2', add('ยูทูป', 70, 'THB', 'monthly', 2)],
    ['ChatGPT 20 USD ทุกวันที่ 15', add('ChatGPT', 20, 'USD', 'monthly', 15)],
    ['chatgpt 20 usd ทุกวันที่ 15', add('chatgpt', 20, 'USD', 'monthly', 15)],
    ['Office 365 120 ทุกวันที่ 31', add('Office 365', 120, 'THB', 'monthly', 31)],
    ['iCloud 1200 ทุกวันที่ 5 มี.ค. รายปี', add('iCloud', 1200, 'THB', 'yearly', 5, 3)],
    ['iCloud 1,200 บาท ทุกวันที่ 5 มีนาคม รายปี', add('iCloud', 1200, 'THB', 'yearly', 5, 3)],
    ['Spotify 69.99 ทุกวันที่ 10', add('Spotify', 69.99, 'THB', 'monthly', 10)],
    ['  ยูทูป   70\nทุกวันที่   2  ', add('ยูทูป', 70, 'THB', 'monthly', 2)],
    [`${'ก'.repeat(60)} 70 ทุกวันที่ 2`, add('ก'.repeat(60), 70, 'THB', 'monthly', 2)],
    ['Big 9999999 ทุกวันที่ 2', add('Big', 9999999, 'THB', 'monthly', 2)],
  ])('%s', (input, expected) => {
    expect(parseCommand(input)).toEqual(expected)
  })
})

describe('parseCommand: คำสั่งอื่น', () => {
  it.each([
    ['สรุป', 'month'],
    [' สรุปเดือนนี้ ', 'month'],
    ['สรุปปีนี้', 'year'],
  ])('%s -> สรุป %s', (input, period) => {
    expect(parseCommand(input)).toEqual({ kind: 'summary', period })
  })

  it.each([
    'วิธีใช้', 'help', 'HELP',
    'สวัสดี', 'ยูทูป 70', 'ยูทูป ทุกวันที่ 2', '70 ทุกวันที่ 2',
    'ยูทูป 0 ทุกวันที่ 2', 'ยูทูป 70.123 ทุกวันที่ 2', 'ยูทูป 10000000 ทุกวันที่ 2',
    'ยูทูป 70 ทุกวันที่ 0', 'ยูทูป 70 ทุกวันที่ 32', 'ยูทูป 70 XX ทุกวันที่ 2',
    `${'ก'.repeat(61)} 70 ทุกวันที่ 2`,
    'iCloud 1200 ทุกวันที่ 5 รายปี',
    'iCloud 1200 ทุกวันที่ 5 มี.ค. รายเดือน',
    'iCloud 1200 ทุกวันที่ 5 มี.ค.',
    'iCloud 1200 ทุกวันที่ 30 ก.พ. รายปี',
    'iCloud 1200 ทุกวันที่ 31 เม.ย. รายปี',
  ])('%j -> วิธีใช้ ไม่บันทึก', (input) => {
    expect(parseCommand(input)).toEqual({ kind: 'help' })
  })
})

const realDate = (d: string) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d

describe('firstDueDate', () => {
  it.each([
    [{ cycle: 'monthly', day: 2, month: null }, '2026-12-09', '2027-01-02'],
    [{ cycle: 'monthly', day: 2, month: null }, '2026-12-02', '2026-12-02'], // วันนี้ยังไม่ผ่าน
    [{ cycle: 'monthly', day: 15, month: null }, '2026-12-20', '2027-01-15'], // ข้ามปี
    [{ cycle: 'monthly', day: 31, month: null }, '2026-12-20', '2026-12-31'],
    [{ cycle: 'yearly', day: 5, month: 3 }, '2026-12-09', '2027-03-05'],
    [{ cycle: 'yearly', day: 5, month: 3 }, '2026-03-05', '2026-03-05'],
  ] as const)('%j วันนี้ %s -> %s', (sub, today, due) => {
    const r = firstDueDate(sub, today)
    expect(r.due).toBe(due)
    expect(realDate(r.anchor)).toBe(true)
    expect(Number(r.anchor.slice(8))).toBe(sub.day)
  })

  it('วันที่ 31 ตอนกุมภาพันธ์: ครบกำหนดแรกวันที่ 28 แต่รอบถัดไปกลับเป็น 31', () => {
    const r = firstDueDate({ cycle: 'monthly', day: 31, month: null }, '2027-02-10')
    expect(r.due).toBe('2027-02-28')
    expect(Number(r.anchor.slice(8))).toBe(31)
    expect(nextDueDate(r.due, r.anchor, 'monthly')).toBe('2027-03-31')
  })

  it('29 ก.พ. รายปี ตอนปีที่ไม่อธิกสุรทิน: รอบถัดไปเป็น 29 ก.พ. ปีอธิกสุรทิน', () => {
    const r = firstDueDate({ cycle: 'yearly', day: 29, month: 2 }, '2027-01-10')
    expect(r.due).toBe('2027-02-28')
    expect(realDate(r.anchor)).toBe(true)
    expect(Number(r.anchor.slice(8))).toBe(29)
    expect(nextDueDate(r.due, r.anchor, 'yearly')).toBe('2028-02-29')
  })
})
