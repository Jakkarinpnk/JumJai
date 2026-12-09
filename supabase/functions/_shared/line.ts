// เครื่องมือคุยกับ LINE Messaging API
import type { FlexMessage } from './flex.ts'

/** เทียบสตริงแบบใช้เวลาเท่ากันเสมอ กันการเดาทีละตัวอักษร */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** ตรวจว่าคำขอมาจาก LINE จริง (ลายเซ็น HMAC-SHA256 ด้วย channel secret) */
export async function validSignature(body: string, signature: string | null) {
  const secret = Deno.env.get('LINE_CHANNEL_SECRET') ?? ''
  if (!signature || !secret) return false
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body)))
  return safeEqual(btoa(String.fromCharCode(...mac)), signature)
}

async function callLine(path: string, payload: unknown) {
  const res = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN') ?? ''}`,
    },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`LINE ${path} failed: ${res.status} ${await res.text()}`)
}

/** ตอบกลับข้อความ (ไม่นับโควตา) */
export const reply = (replyToken: string, messages: unknown[]) =>
  callLine('reply', { replyToken, messages })

/** ส่งข้อความหาเจ้าของ (นับโควตา 1 ข้อความ) */
export const push = (to: string, messages: unknown[]) => callLine('push', { to, messages })

export const text = (t: string) => ({ type: 'text', text: t })

const QUICK_REPLY_LABELS = ['สรุปเดือนนี้', 'สรุปปีนี้', 'วิธีใช้']

/** แนบปุ่มลัดใต้ข้อความ แตะแล้วส่งคำสั่งนั้นให้เอง */
export const withQuickReplies = (msg: FlexMessage): FlexMessage => ({
  ...msg,
  quickReply: {
    items: QUICK_REPLY_LABELS.map((label) => ({
      type: 'action',
      action: { type: 'message', label, text: label },
    })),
  },
})

/** ลิงก์เปิด MINI App (ระบุแท็บได้) */
export const webUrl = (tab?: string) => {
  const base = Deno.env.get('LIFF_URL') ?? 'https://miniapp.line.me/2013050798-sEoVri7c'
  return tab ? `${base}?tab=${tab}` : base
}
