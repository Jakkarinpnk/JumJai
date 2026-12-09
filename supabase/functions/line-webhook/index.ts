// รับเหตุการณ์จาก LINE: ปุ่มในการ์ด (จ่ายแล้ว, ยกเลิก) และข้อความที่เจ้าของพิมพ์มา
import { daysBetween, todayInBangkok } from '../_shared/dates.ts'
import { loadOverviewData } from '../_shared/data.ts'
import {
  addedMessage,
  formatDate,
  type FlexMessage,
  helpMessage,
  noticeMessage,
  paidMessage,
  summaryMessage,
} from '../_shared/flex.ts'
import { reply, validSignature, webUrl, withQuickReplies } from '../_shared/line.ts'
import { buildOverview, currentPeriod } from '../_shared/overview.ts'
import { parseCommand } from '../_shared/parse.ts'
import { payCycle } from '../_shared/pay.ts'
import { addSubscription, undoSubscription } from '../_shared/subs.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/

// data ของปุ่มมีรูปแบบ pay|<id ของรายการ>|<วันครบกำหนดของรอบที่จ่าย>
async function handlePay(data: string): Promise<FlexMessage> {
  const [, id, dueDate] = data.split('|')
  if (!UUID.test(id ?? '') || !DATE.test(dueDate ?? '')) {
    return noticeMessage('บันทึกไม่สำเร็จ', 'ปุ่มนี้ใช้ไม่ได้แล้ว กดจ่ายที่หน้ารายการทั้งหมดได้เลย')
  }
  const { paid, name, next } = await payCycle(id, dueDate)
  return paidMessage({
    name,
    dueDate,
    next,
    alreadyPaid: !paid,
    // ค้างหลายรอบ ต้องกดทีละรอบ
    nextOverdue: paid && daysBetween(todayInBangkok(), next) < 0,
  })
}

// data ของปุ่มยกเลิกมีรูปแบบ undo|<id ของรายการ>
async function handleUndo(data: string): Promise<FlexMessage> {
  const [, id] = data.split('|')
  if (!UUID.test(id ?? '')) return noticeMessage('ไม่พบรายการ', 'อาจถูกยกเลิกไปแล้ว')

  const { result, name } = await undoSubscription(id)
  if (result === 'undone') return noticeMessage(`ยกเลิก ${name} แล้ว`, 'หยุดเตือนรายการนี้แล้ว')
  if (result === 'has_payments') return noticeMessage('ยกเลิกไม่ได้', 'รายการนี้มีประวัติการจ่ายแล้ว แก้ไขได้ที่เว็บ')
  return noticeMessage('ไม่พบรายการ', 'อาจถูกยกเลิกไปแล้ว')
}

async function handleText(input: string): Promise<FlexMessage> {
  const command = parseCommand(input)

  if (command.kind === 'summary') {
    const period = currentPeriod(command.period)
    const { subs, payments } = await loadOverviewData(period.year)
    return summaryMessage({ period, overview: buildOverview(period, subs, payments), webUrl: webUrl('overview') })
  }

  if (command.kind === 'add') {
    const { sub } = command
    const added = await addSubscription(sub, todayInBangkok())
    if (added.duplicate) {
      return noticeMessage(`มี ${sub.name} อยู่แล้ว`, `ครบกำหนดถัดไป ${formatDate(added.due)}`)
    }
    return addedMessage({
      id: added.id,
      name: sub.name,
      price: sub.price,
      currency: sub.currency,
      cycle: sub.cycle,
      nextDue: added.due,
      editUrl: webUrl('list'),
    })
  }

  return helpMessage()
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok')

  const body = await req.text()
  if (!(await validSignature(body, req.headers.get('x-line-signature')))) {
    console.log('invalid signature')
    return new Response('invalid signature', { status: 401 })
  }

  const owner = Deno.env.get('OWNER_USER_ID')
  const { events = [] } = JSON.parse(body)

  for (const event of events) {
    const userId = event.source?.userId
    // บัญชีอื่นทำอะไรไม่ได้เลย
    if (userId !== owner || !event.replyToken) {
      console.log('ignored event', event.type, 'from', userId)
      continue
    }

    try {
      let message: FlexMessage | null = null
      const data: string = event.postback?.data ?? ''

      if (event.type === 'postback' && data.startsWith('pay|')) {
        message = await handlePay(data)
      } else if (event.type === 'postback' && data.startsWith('undo|')) {
        message = await handleUndo(data)
      } else if (event.type === 'message') {
        const content = event.message?.type === 'text' ? await handleText(event.message.text) : helpMessage()
        message = withQuickReplies(content)
      }

      if (message) await reply(event.replyToken, [message])
    } catch (e) {
      console.log('handle event failed:', (e as Error).message)
      await reply(event.replyToken, [noticeMessage('บันทึกไม่สำเร็จ', 'ลองใหม่อีกครั้ง หรือทำที่หน้าเว็บ')])
        .catch(() => {})
    }
  }

  // ตอบ 200 เสมอเมื่อลายเซ็นถูก ไม่อย่างนั้น LINE จะถือว่า webhook เสีย
  return new Response('ok')
})
