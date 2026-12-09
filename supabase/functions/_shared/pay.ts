import { db } from './db.ts'
import { type Cycle, nextDueDate } from './dates.ts'

/**
 * จ่ายรอบ dueDate ของรายการ id
 * paid = false แปลว่ารอบนี้จ่ายไปแล้ว (กดซ้ำ) หรือรายการถูกลบแล้ว
 */
export async function payCycle(id: string, dueDate: string) {
  const { data: sub, error } = await db
    .from('subscriptions')
    .select('name, anchor_date, cycle')
    .eq('id', id)
    .single()
  if (error) throw new Error(error.message)

  const next = nextDueDate(dueDate, sub.anchor_date, sub.cycle as Cycle)
  const { data: paid, error: payError } = await db.rpc('pay_subscription', {
    p_id: id,
    p_due: dueDate,
    p_next: next,
  })
  if (payError) throw new Error(payError.message)

  return { paid: paid as boolean, name: sub.name as string, next }
}
