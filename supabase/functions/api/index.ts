import { db } from '../_shared/db.ts'
import { paymentsForYear } from '../_shared/data.ts'
import { payCycle } from '../_shared/pay.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-line-id-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors })

// ให้ LINE ตรวจ ID token แล้วเช็กว่าเป็นเจ้าของ
async function isOwner(idToken: string | null) {
  if (!idToken) {
    console.log('no LINE ID token in request')
    return false
  }
  const res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST',
    body: new URLSearchParams({
      id_token: idToken,
      client_id: Deno.env.get('LINE_CHANNEL_ID')!,
    }),
  })
  if (!res.ok) {
    console.log('LINE verify failed:', res.status, await res.text())
    return false
  }
  const { sub } = await res.json()
  const ok = sub === Deno.env.get('OWNER_USER_ID')
  if (!ok) console.log('not owner, LINE userId =', sub)
  return ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (!(await isOwner(req.headers.get('x-line-id-token')))) {
    return json({ error: 'unauthorized' }, 401)
  }

  const body = await req.json().catch(() => null)

  if (body?.action === 'list') {
    const { data, error } = await db
      .from('subscriptions')
      .select('*')
      .eq('is_active', true)
      .order('next_due_date')
    return error ? json({ error: error.message }, 500) : json(data)
  }

  if (body?.action === 'create') {
    const { name, price, currency, cycle, due_date, remind_days, note } = body
    const { data, error } = await db
      .from('subscriptions')
      .insert({
        name, price, currency, cycle, remind_days, note,
        anchor_date: due_date,
        next_due_date: due_date,
      })
      .select()
      .single()
    return error ? json({ error: error.message }, 400) : json(data, 201)
  }

  if (body?.action === 'update') {
    const { id, name, price, currency, cycle, due_date, remind_days, note } = body
    const { data: current, error: findError } = await db
      .from('subscriptions').select('next_due_date').eq('id', id).single()
    if (findError) return json({ error: findError.message }, 404)

    const changes: Record<string, unknown> = { name, price, currency, cycle, remind_days, note }
    // เปลี่ยนวันครบกำหนดเมื่อผู้ใช้แก้วันจริง ๆ เท่านั้น จะได้ไม่เสียวันอ้างอิง (เช่นวันที่ 31)
    if (due_date !== current.next_due_date) {
      changes.anchor_date = due_date
      changes.next_due_date = due_date
    }
    const { data, error } = await db
      .from('subscriptions').update(changes).eq('id', id).select().single()
    return error ? json({ error: error.message }, 400) : json(data)
  }

  if (body?.action === 'delete') {
    // ไม่ลบจริง แค่หยุดเตือน ประวัติการจ่ายยังอยู่
    const { error } = await db.from('subscriptions').update({ is_active: false }).eq('id', body.id)
    return error ? json({ error: error.message }, 400) : json({ ok: true })
  }

  if (body?.action === 'pay') {
    try {
      const { paid } = await payCycle(body.id, body.due_date)
      return json({ paid })
    } catch (e) {
      return json({ error: (e as Error).message }, 400)
    }
  }

  if (body?.action === 'history') {
    // ส่ง year มา = เอาทั้งปีตามเวลาไทย (ใช้กับหน้าภาพรวม) ไม่ส่ง = 100 รายการล่าสุด
    const year = Number(body.year)
    if (Number.isInteger(year) && year > 2000) {
      try {
        return json(await paymentsForYear(year))
      } catch (e) {
        return json({ error: (e as Error).message }, 500)
      }
    }

    const { data, error } = await db
      .from('payments')
      .select('id, subscription_id, due_date, paid_at, price, currency, subscriptions(name)')
      .order('paid_at', { ascending: false })
      .limit(100)
    return error ? json({ error: error.message }, 500) : json(data)
  }

  return json({ error: 'unknown action' }, 400)
})