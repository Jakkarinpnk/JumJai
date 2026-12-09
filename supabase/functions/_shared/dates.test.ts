import { describe, expect, it } from 'vitest'
import { daysBetween, nextDueDate, todayInBangkok } from './dates'

describe('nextDueDate', () => {
  it.each([
    ['2026-12-07', '2026-12-07', 'monthly', '2027-01-07'], // ข้ามปี
    ['2027-01-31', '2027-01-31', 'monthly', '2027-02-28'], // เดือนสั้น
    ['2027-02-28', '2027-01-31', 'monthly', '2027-03-31'], // กลับมาวันที่ 31
    ['2028-01-31', '2028-01-31', 'monthly', '2028-02-29'], // ปีอธิกสุรทิน
    ['2027-03-31', '2027-01-31', 'monthly', '2027-04-30'],
    ['2026-12-12', '2026-12-12', 'yearly', '2027-12-12'],
    ['2028-02-29', '2028-02-29', 'yearly', '2029-02-28'],
    ['2031-02-28', '2028-02-29', 'yearly', '2032-02-29'],
  ] as const)('%s (อ้างอิง %s, %s) -> %s', (due, anchor, cycle, expected) => {
    expect(nextDueDate(due, anchor, cycle)).toBe(expected)
  })
})
describe('daysBetween', () => {
  it('นับข้ามเดือนและปี', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
    expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
  })
})

describe('todayInBangkok', () => {
  it('ใช้เวลาไทย ไม่ใช่ UTC', () => {
    // 02:00 UTC ของ 31 ธ.ค. = 09:00 ในไทย
    expect(todayInBangkok(new Date('2026-12-31T02:00:00Z'))).toBe('2026-12-31')
    // 18:00 UTC ของ 31 ธ.ค. = ตีหนึ่งของ 1 ม.ค. ในไทย
    expect(todayInBangkok(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01')
  })
})
