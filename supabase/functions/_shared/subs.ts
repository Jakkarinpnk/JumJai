// เพิ่ม/ยกเลิกรายการจากแชต LINE
import { db } from './db.ts'
import { firstDueDate, type ParsedSubscription } from './parse.ts'

const DEFAULT_REMIND_DAYS = 3

/** สร้างรายการใหม่ ถ้ามีรายการที่ใช้งานอยู่และเหมือนกันทุกอย่างแล้ว ไม่สร้างซ้ำ (กันส่งข้อความซ้ำ) */
export async function addSubscription(
  sub: ParsedSubscription,
  today: string,
): Promise<{ id: string; duplicate: boolean; due: string }> {
  const { due, anchor } = firstDueDate(sub, today)

  const { data: existing, error: findError } = await db
    .from('subscriptions')
    .select('id, next_due_date')
    .eq('is_active', true)
    .eq('name', sub.name)
    .eq('price', sub.price)
    .eq('currency', sub.currency)
    .eq('cycle', sub.cycle)
    .eq('next_due_date', due)
    .limit(1)
  if (findError) throw new Error(findError.message)
  if (existing && existing.length > 0) {
    return { id: existing[0].id as string, duplicate: true, due: existing[0].next_due_date as string }
  }

  const { data, error } = await db
    .from('subscriptions')
    .insert({
      name: sub.name,
      price: sub.price,
      currency: sub.currency,
      cycle: sub.cycle,
      anchor_date: anchor,
      next_due_date: due,
      remind_days: DEFAULT_REMIND_DAYS,
      note: '',
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  return { id: data.id as string, duplicate: false, due }
}

/** ยกเลิก (หยุดเตือน) ได้เฉพาะรายการที่ยังไม่เคยมีประวัติการจ่าย */
export async function undoSubscription(
  id: string,
): Promise<{ result: 'undone' | 'has_payments' | 'not_found'; name?: string }> {
  const { data: sub, error } = await db
    .from('subscriptions')
    .select('name, is_active')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!sub || !sub.is_active) return { result: 'not_found' }

  const { count, error: countError } = await db
    .from('payments')
    .select('id', { count: 'exact', head: true })
    .eq('subscription_id', id)
  if (countError) throw new Error(countError.message)
  if ((count ?? 0) > 0) return { result: 'has_payments', name: sub.name as string }

  const { error: updateError } = await db.from('subscriptions').update({ is_active: false }).eq('id', id)
  if (updateError) throw new Error(updateError.message)
  return { result: 'undone', name: sub.name as string }
}
