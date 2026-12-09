// ตรวจข้อความ Flex ว่าไม่เกินข้อจำกัดของ LINE (ใช้ในเทสต์ ไม่ใช้ตอนรันจริง)
import type { FlexMessage } from './flex.ts'

export function checkFlexLimits(msg: FlexMessage): string[] {
  const problems: string[] = []
  if (msg.altText.length > 400) problems.push(`altText ยาว ${msg.altText.length} (สูงสุด 400)`)
  // LINE จำกัดขนาด JSON 50 KB นับเป็นไบต์ (ภาษาไทย 3 ไบต์ต่ออักษร)
  const size = new TextEncoder().encode(JSON.stringify(msg)).length
  if (size >= 50_000) problems.push(`ข้อความใหญ่ ${size} ไบต์ (ต้อง < 50,000)`)

  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    const o = node as Record<string, unknown>

    if (o.type === 'postback' || o.type === 'uri' || o.type === 'message') {
      const label = String(o.label ?? '')
      if (label.length > 20) problems.push(`ป้ายปุ่ม "${label}" ยาวเกิน 20`)
    }
    if (o.type === 'postback') {
      if (String(o.data ?? '').length > 300) problems.push('postback data เกิน 300')
      if (String(o.displayText ?? '').length > 300) problems.push('displayText เกิน 300')
    }
    if (o.type === 'uri' && !String(o.uri ?? '').startsWith('https://')) problems.push(`uri ไม่ใช่ https: ${o.uri}`)
    if (o.type === 'image' && !String(o.url ?? '').startsWith('https://')) problems.push(`รูปไม่ใช่ https: ${o.url}`)

    Object.values(o).forEach(walk)
  }
  walk(msg)
  return problems
}
