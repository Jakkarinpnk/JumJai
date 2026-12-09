export type Cycle = 'monthly' | 'yearly'

/** คืนวันครบกำหนดรอบถัดไป (รูปแบบ YYYY-MM-DD) */
export function nextDueDate(currentDue: string, anchorDate: string, cycle: Cycle): string {
  const [year, month] = currentDue.split('-').map(Number)
  const anchorDay = Number(anchorDate.split('-')[2])

  // นับเดือนต่อเนื่อง จะได้ไม่ต้องจัดการข้ามปีเอง
  const total = year * 12 + (month - 1) + (cycle === 'monthly' ? 1 : 12)
  const y = Math.floor(total / 12)
  const m = (total % 12) + 1

  // วันที่ 0 ของเดือนถัดไป = วันสุดท้ายของเดือนนี้
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const d = Math.min(anchorDay, lastDay)

  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
/** วันนี้ตามเวลาไทย (รูปแบบ YYYY-MM-DD) */
export function todayInBangkok(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
}

/** จำนวนวันจาก from ถึง to (ติดลบ = to อยู่ก่อน from) */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}
