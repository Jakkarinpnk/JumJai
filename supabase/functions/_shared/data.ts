// อ่านข้อมูลที่ใช้คำนวณภาพรวม (ใช้ร่วมกันระหว่าง api ของเว็บกับ webhook ของแชต)
import { db } from './db.ts'
import type { PaymentLike, SubLike } from './overview.ts'

export type PaymentRow = PaymentLike & { id: string; due_date: string }

/** การจ่ายทั้งปี ตามเวลาไทย (+07:00) เรียงจากล่าสุด */
export async function paymentsForYear(year: number): Promise<PaymentRow[]> {
  const { data, error } = await db
    .from('payments')
    .select('id, subscription_id, due_date, paid_at, price, currency, subscriptions(name)')
    .gte('paid_at', `${year}-01-01T00:00:00+07:00`)
    .lt('paid_at', `${year + 1}-01-01T00:00:00+07:00`)
    .order('paid_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data as unknown as PaymentRow[]
}

export async function loadOverviewData(year: number): Promise<{ subs: SubLike[]; payments: PaymentRow[] }> {
  const { data, error } = await db
    .from('subscriptions')
    .select('id, name, price, currency, cycle, anchor_date, next_due_date')
    .eq('is_active', true)
  if (error) throw new Error(error.message)
  return { subs: data as SubLike[], payments: await paymentsForYear(year) }
}
