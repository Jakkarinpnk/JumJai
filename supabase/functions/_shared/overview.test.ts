import { describe, expect, it } from 'vitest'
import { buildOverview, paidPercent, unpaidDates, type PaymentLike, type Period, type SubLike } from './overview'

const TODAY = '2026-12-09'
const dec: Period = { kind: 'month', year: 2026, month: 12 }

const netflix: SubLike = {
  id: 'a', name: 'Netflix', price: 419, currency: 'THB', cycle: 'monthly',
  anchor_date: '2026-12-20', next_due_date: '2026-12-20',
}
const chatgpt: SubLike = {
  id: 'b', name: 'ChatGPT', price: 20, currency: 'USD', cycle: 'monthly',
  anchor_date: '2026-12-15', next_due_date: '2026-12-15',
}
const spotifyPaid: PaymentLike = {
  subscription_id: 'c', paid_at: '2026-12-03T05:00:00Z', price: 139, currency: 'THB',
  subscriptions: { name: 'Spotify' },
}

describe('buildOverview', () => {
  it('เดือนธันวาคม', () => {
    const o = buildOverview(dec, [netflix, chatgpt], [spotifyPaid], TODAY)
    expect(o.paid.get('THB')).toBe(139)
    expect(o.due.get('THB')).toBe(419)
    expect(o.due.get('USD')).toBe(20)
    expect(paidPercent(o)).toBe(25)
    expect(o.items.map((i) => i.currency)).toEqual(['THB', 'THB', 'USD'])
  })

  it('รอบเกินกำหนดนับเข้าช่วงที่มีวันนี้', () => {
    const overdue = { ...netflix, next_due_date: '2026-11-20', anchor_date: '2026-11-20' }
    expect(buildOverview(dec, [overdue], [], TODAY).due.get('THB')).toBe(838)
  })

  it('ไม่มีข้อมูล', () => {
    const o = buildOverview(dec, [], [], TODAY)
    expect(o.paid.size).toBe(0)
    expect(paidPercent(o)).toBeNull()
  })
})

describe('unpaidDates', () => {
  it('ข้ามเดือนสั้นและปีอธิกสุรทินได้ ไม่วนไม่จบ', () => {
    const s: SubLike = {
      id: 'x', name: 'X', price: 1, currency: 'THB', cycle: 'monthly',
      anchor_date: '2028-01-31', next_due_date: '2028-01-31',
    }
    expect(unpaidDates(s, '2028-04-30')).toEqual(['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30'])
  })
})
