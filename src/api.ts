import liff from '@line/liff'

export type Cycle = 'monthly' | 'yearly'

export type Subscription = {
  id: string
  name: string
  price: number
  currency: string
  cycle: Cycle
  anchor_date?: string
  next_due_date: string
  remind_days: number
  note: string | null
}

export type SubscriptionInput = {
  name: string
  price: number
  currency: string
  cycle: Cycle
  due_date: string
  remind_days: number
  note: string
}

export type Payment = {
  id: string
  subscription_id: string
  due_date: string
  paid_at: string
  price: number
  currency: string
  subscriptions: { name: string } | null
}

export class UnauthorizedError extends Error {}

// ทุกคำขอส่ง ID token ของ LINE ไปให้ Edge Function ตรวจ
async function call<T>(body: object): Promise<T> {
  const res = await fetch(import.meta.env.VITE_API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-line-id-token': liff.getIDToken() ?? '',
    },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (res.status === 401) throw new UnauthorizedError()
  if (!res.ok) throw new Error(data.error ?? 'เกิดข้อผิดพลาด')
  return data
}

export const listSubscriptions = () => call<Subscription[]>({ action: 'list' })
export const createSubscription = (s: SubscriptionInput) =>
  call<Subscription>({ action: 'create', ...s })
export const updateSubscription = (id: string, s: SubscriptionInput) =>
  call<Subscription>({ action: 'update', id, ...s })
export const deleteSubscription = (id: string) => call<{ ok: true }>({ action: 'delete', id })
export const paySubscription = (id: string, dueDate: string) =>
  call<{ paid: boolean }>({ action: 'pay', id, due_date: dueDate })
export const listPayments = () => call<Payment[]>({ action: 'history' })
export const listPaymentsForYear = (year: number) => call<Payment[]>({ action: 'history', year })
