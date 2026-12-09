// ตัวตั้งเวลาภายนอกเรียกทุกวันประมาณ 09:00 น. เวลาไทย
import { db } from '../_shared/db.ts'
import { daysBetween, todayInBangkok } from '../_shared/dates.ts'
import { reminderMessage } from '../_shared/flex.ts'
import { push, safeEqual } from '../_shared/line.ts'

type Due = {
  id: string
  name: string
  price: number
  currency: string
  next_due_date: string
  remind_days: number
}

const json = (body: unknown, status = 200) => Response.json(body, { status })

Deno.serve(async (req) => {
  // ตัวตั้งเวลาต้องแนบรหัสลับ
  const secret = Deno.env.get('CRON_SECRET') ?? ''
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) {
    return json({ error: 'unauthorized' }, 401)
  }

  const today = todayInBangkok()

  // กันส่งซ้ำในวันเดียว: จองวันนี้ก่อน ถ้าวันนี้ส่งไปแล้วให้หยุด (ส่งใหม่ได้เฉพาะรอบที่ล้มเหลว)
  const { error: lockError } = await db.from('reminder_runs').insert({ run_date: today, status: 'sending' })
  if (lockError) {
    if (lockError.code !== '23505') return json({ error: lockError.message }, 500)
    const { data: retry } = await db
      .from('reminder_runs')
      .update({ status: 'sending', detail: null })
      .eq('run_date', today)
      .eq('status', 'failed')
      .select()
    if (!retry?.length) return json({ skipped: `already ran on ${today}` })
  }

  const finish = async (status: 'sent' | 'failed', detail: string, httpStatus = 200) => {
    await db.from('reminder_runs').update({ status, detail }).eq('run_date', today)
    return json({ status, detail }, httpStatus)
  }

  try {
    // อ่านฐานข้อมูลทุกครั้ง ช่วยให้โปรเจกต์ไม่ถูกพักเพราะไม่มีการใช้งาน
    const { data, error } = await db
      .from('subscriptions')
      .select('id, name, price, currency, next_due_date, remind_days')
      .eq('is_active', true)
      .order('next_due_date')
    if (error) throw new Error(error.message)

    // เริ่มเตือนก่อนครบกำหนด remind_days วัน และเตือนต่อทุกวันจนกว่าจะจ่าย
    const due = (data as Due[])
      .map((s) => ({ ...s, days: daysBetween(today, s.next_due_date) }))
      .filter((s) => s.days <= s.remind_days)

    // วันที่ไม่มีรายการต้องเตือน ไม่ส่งข้อความ
    if (due.length === 0) return await finish('sent', 'nothing due')

    await push(Deno.env.get('OWNER_USER_ID')!, [reminderMessage(due)])
    return await finish('sent', `${due.length} items`)
  } catch (e) {
    console.log('send reminders failed:', (e as Error).message)
    // ตอบ 500 เพื่อให้ตัวตั้งเวลาส่งอีเมลแจ้งว่าล้มเหลว
    return await finish('failed', (e as Error).message, 500)
  }
})
