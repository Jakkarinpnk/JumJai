import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import liff from '@line/liff'
import { ChartColumn, Check, ChevronDown, ChevronLeft, History, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  createSubscription,
  deleteSubscription,
  listPayments,
  listSubscriptions,
  paySubscription,
  updateSubscription,
  UnauthorizedError,
  type Payment,
  type Subscription,
  type SubscriptionInput,
} from './api'
import { Chip, ConfirmSheet, PawStamp, Toast, type ToastMessage, type Tone } from './ui'
import { Overview } from './OverviewTab'

type Status = 'loading' | 'ready' | 'unauthorized' | 'error'
type Tab = 'add' | 'list' | 'overview' | 'history'

const TABS: { id: Tab; label: string; icon: typeof Plus }[] = [
  { id: 'list', label: 'รายการ', icon: ListChecks },
  { id: 'add', label: 'เพิ่ม', icon: Plus },
  { id: 'overview', label: 'ภาพรวม', icon: ChartColumn },
  { id: 'history', label: 'ประวัติ', icon: History },
]

/* ---------- วันที่และตัวเลข ---------- */

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

const daysUntil = (d: string) =>
  Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`)) / 86_400_000)

const formatDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('th-TH', {
    day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC',
  })

const formatMonth = (iso: string) =>
  new Date(iso).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' })

/** วันที่ตามเวลาไทยของเวลาที่บันทึก (YYYY-MM-DD) */
const bangkokDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })

const monthKey = (iso: string) => bangkokDay(iso).slice(0, 7)

const whole = (n: number) => Math.round(n).toLocaleString('en-US')

const amount = (n: number) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

function dueState(s: Subscription): { tone: Tone; text: string } {
  const n = daysUntil(s.next_due_date)
  if (n < 0) return { tone: 'overdue', text: `เกินกำหนด ${-n} วัน` }
  if (n === 0) return { tone: 'soon', text: 'ครบกำหนดวันนี้' }
  return { tone: n <= s.remind_days ? 'soon' : 'later', text: `อีก ${n} วัน` }
}

/** รวมยอดต่อเดือนแยกตามสกุลเงิน รายปีคิดเฉลี่ยต่อเดือน */
function monthlyTotals(items: Subscription[]) {
  const totals = new Map<string, number>()
  for (const s of items) {
    const perMonth = s.cycle === 'yearly' ? Number(s.price) / 12 : Number(s.price)
    totals.set(s.currency, (totals.get(s.currency) ?? 0) + perMonth)
  }
  return [...totals.entries()].sort(([a], [b]) => (a === 'THB' ? -1 : b === 'THB' ? 1 : a.localeCompare(b)))
}

/* ---------- ฟอร์ม ---------- */

/** ในฟอร์มเก็บตัวเลขเป็นข้อความ จะได้ลบจนว่างแล้วพิมพ์ใหม่ได้ */
type FormState = Omit<SubscriptionInput, 'price' | 'remind_days'> & { price: string; remind_days: string }

const emptyForm = (): FormState => ({
  name: '', price: '', currency: 'THB', cycle: 'monthly', due_date: today(), remind_days: '3', note: '',
})

const toForm = (s: Subscription): FormState => ({
  name: s.name,
  price: String(Number(s.price)),
  currency: s.currency,
  cycle: s.cycle,
  due_date: s.next_due_date,
  remind_days: String(s.remind_days),
  note: s.note ?? '',
})

const fromForm = (f: FormState): SubscriptionInput => ({
  ...f,
  price: Number(f.price),
  remind_days: Number(f.remind_days) || 0,
})

/** สกุลเงินที่ใช้กันบ่อย พิมพ์รหัสอื่นเองได้ */
const CURRENCIES: [string, string][] = [
  ['THB', 'บาทไทย'],
  ['USD', 'ดอลลาร์สหรัฐ'],
  ['EUR', 'ยูโร'],
  ['JPY', 'เยนญี่ปุ่น'],
  ['GBP', 'ปอนด์สเตอร์ลิง'],
  ['CNY', 'หยวนจีน'],
  ['SGD', 'ดอลลาร์สิงคโปร์'],
  ['HKD', 'ดอลลาร์ฮ่องกง'],
  ['KRW', 'วอนเกาหลีใต้'],
  ['TWD', 'ดอลลาร์ไต้หวัน'],
  ['MYR', 'ริงกิตมาเลเซีย'],
  ['AUD', 'ดอลลาร์ออสเตรเลีย'],
  ['CAD', 'ดอลลาร์แคนาดา'],
  ['INR', 'รูปีอินเดีย'],
  ['CHF', 'ฟรังก์สวิส'],
]

const inputClass =
  'h-11 w-full rounded-[10px] border border-line bg-surface px-3 text-ink tabular-nums outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand focus:ring-2 focus:ring-brand/20'

function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[13px] text-ink-2">{label}</span>
      {children}
    </label>
  )
}

function CurrencyField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const options = CURRENCIES.filter(([code, name]) => code.startsWith(query) || name.includes(query))

  function pick(code: string) {
    onChange(code)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="relative">
      <input
        className={`${inputClass} pr-9 uppercase`}
        role="combobox"
        aria-expanded={open}
        aria-controls="currency-list"
        aria-label="สกุลเงิน"
        autoComplete="off"
        maxLength={3}
        required
        pattern="[A-Za-z]{3}"
        value={value}
        onFocus={(e) => {
          setQuery('')
          setOpen(true)
          e.target.select()
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          const code = e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase()
          onChange(code)
          setQuery(code)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && open && query && options[0]) {
            e.preventDefault()
            pick(options[0][0])
          }
        }}
      />
      <button type="button" tabIndex={-1} aria-label="เลือกสกุลเงิน"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { setQuery(''); setOpen((o) => !o) }}
        className="absolute top-0 right-0 flex h-11 w-9 items-center justify-center text-ink-3">
        <ChevronDown size={16} strokeWidth={1.75} />
      </button>

      {open && options.length > 0 && (
        <ul id="currency-list" role="listbox"
          className="absolute top-full right-0 z-20 mt-1 max-h-64 w-60 animate-fade overflow-auto rounded-xl bg-surface p-1 shadow-[0_8px_24px_rgba(15,29,51,0.14)]">
          {options.map(([code, name]) => (
            <li key={code} role="option" aria-selected={code === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(code)}
              className={`flex h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-[14px] transition-colors hover:bg-raised ${
                code === value ? 'text-brand' : 'text-ink'
              }`}>
              <span className="w-10 font-medium">{code}</span>
              <span className={`flex-1 ${code === value ? 'text-brand' : 'text-ink-3'}`}>{name}</span>
              {code === value && <Check size={16} strokeWidth={2} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SubscriptionForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: FormState
  submitLabel: string
  onSubmit: (s: SubscriptionInput) => Promise<void>
}) {
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSubmit(fromForm(form))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl bg-surface p-5 shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
      <Field label="ชื่อ">
        <input className={inputClass} required placeholder="เช่น Netflix" value={form.name}
          onChange={(e) => set('name', e.target.value)} />
      </Field>

      <div className="flex gap-3">
        <Field label="ราคา" className="flex-1">
          <input className={inputClass} type="number" inputMode="decimal" min="0" step="0.01" required
            placeholder="0.00" value={form.price} onChange={(e) => set('price', e.target.value)} />
        </Field>
        <div className="w-32">
          <span className="mb-1.5 block text-[13px] text-ink-2">สกุลเงิน</span>
          <CurrencyField value={form.currency} onChange={(c) => set('currency', c)} />
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-[13px] text-ink-2">รอบการจ่าย</span>
        <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-raised p-1" role="radiogroup">
          {(['monthly', 'yearly'] as const).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={form.cycle === c}
              onClick={() => set('cycle', c)}
              className={`h-9 rounded-md text-[14px] transition-colors duration-150 ${
                form.cycle === c
                  ? 'bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(15,29,51,0.08)]'
                  : 'text-ink-2'
              }`}>
              {c === 'monthly' ? 'รายเดือน' : 'รายปี'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-3">
        <Field label="ครบกำหนด" className="flex-1">
          <input className={inputClass} type="date" required value={form.due_date}
            onChange={(e) => set('due_date', e.target.value)} />
        </Field>
        <Field label="เตือนก่อน" className="w-28">
          <div className="relative">
            <input className={`${inputClass} pr-10`} type="number" inputMode="numeric" min="0" required
              value={form.remind_days} onChange={(e) => set('remind_days', e.target.value)} />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-ink-3">วัน</span>
          </div>
        </Field>
      </div>

      <Field label="หมายเหตุ">
        <input className={inputClass} placeholder="ไม่ใส่ก็ได้" value={form.note}
          onChange={(e) => set('note', e.target.value)} />
      </Field>

      {error && <p className="text-[14px] text-danger">{error}</p>}

      <button disabled={saving}
        className="h-12 w-full rounded-[10px] bg-brand font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-strong active:scale-[0.98] disabled:opacity-60">
        {saving ? 'กำลังบันทึก' : submitLabel}
      </button>
    </form>
  )
}

/* ---------- ยอดต่อเดือน (จุดเด่นของหน้า) ---------- */

function SummaryCard({ items }: { items: Subscription[] }) {
  const totals = monthlyTotals(items)
  const [main, ...others] = totals.length ? totals : [['THB', 0] as [string, number]]
  const overdue = items.filter((s) => daysUntil(s.next_due_date) < 0).length
  const soon = items.filter((s) => {
    const n = daysUntil(s.next_due_date)
    return n >= 0 && n <= 7
  }).length
  const hasYearly = items.some((s) => s.cycle === 'yearly')

  return (
    <section className="animate-rise rounded-2xl bg-brand p-5 text-white">
      <p className="text-[13px] text-white/80">
        ค่าใช้จ่ายต่อเดือน{hasYearly && <span className="text-white/60"> · รายปีคิดเฉลี่ย</span>}
      </p>
      <p className="mt-2 flex items-baseline gap-2 tabular-nums">
        <span className="text-[32px] leading-none font-medium">{whole(main[1])}</span>
        <span className="text-[15px] text-white/80">{main[0]}</span>
      </p>
      {others.length > 0 && (
        <p className="mt-2 text-[13px] text-white/80 tabular-nums">
          {others.map(([c, n]) => `+ ${whole(n)} ${c}`).join('  ')}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-4 text-[13px]">
        {overdue > 0 && (
          <span className="rounded-md bg-white px-2 py-1 text-danger">เกินกำหนด {overdue} รายการ</span>
        )}
        <span className="rounded-md bg-coin px-2 py-1 text-ink">ต้องจ่ายใน 7 วัน {soon} รายการ</span>
        <span className="text-white/70">ทั้งหมด {items.length} รายการ</span>
      </div>
    </section>
  )
}

/* ---------- หน้าเปล่าและหน้าสถานะ ---------- */

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <img src="/logo.png" alt="" width={72} height={72} className="size-18 rounded-full" />
      {children}
    </div>
  )
}

/* ---------- แอป ---------- */

const initialTab = (): Tab => {
  const t = new URLSearchParams(window.location.search).get('tab')
  return t === 'add' || t === 'history' || t === 'overview' ? t : 'list'
}

type Pending = { kind: 'pay' | 'delete'; item: Subscription }

export default function App() {
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState('')
  const [userId, setUserId] = useState('')
  const [tab, setTab] = useState<Tab>(initialTab)
  const [items, setItems] = useState<Subscription[]>([])
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [editing, setEditing] = useState<Subscription | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [version, setVersion] = useState(0)

  const clearToast = useCallback(() => setToast(null), [])
  const closeSheet = useCallback(() => setPending(null), [])

  function fail(e: unknown) {
    if (e instanceof UnauthorizedError) setStatus('unauthorized')
    else setToast({ kind: 'error', text: (e as Error).message })
  }

  async function refresh() {
    setItems(await listSubscriptions())
    setPayments(null) // ให้โหลดประวัติใหม่เมื่อเปิดแท็บ
    setVersion((v) => v + 1) // ให้ภาพรวมโหลดใหม่
  }

  useEffect(() => {
    liff
      .init({ liffId: import.meta.env.VITE_LIFF_ID })
      .then(async () => {
        if (!liff.isLoggedIn()) {
          liff.login()
          return
        }
        setUserId(liff.getDecodedIDToken()?.sub ?? '')
        // ปุ่มใน rich menu ส่ง ?tab=... มา อ่านอีกครั้งหลัง LIFF จัดการ URL เสร็จ
        setTab(initialTab())
        try {
          setItems(await listSubscriptions())
          setStatus('ready')
        } catch (e) {
          if (e instanceof UnauthorizedError) setStatus('unauthorized')
          else {
            setMessage((e as Error).message)
            setStatus('error')
          }
        }
      })
      .catch((e: Error) => {
        setMessage(e.message)
        setStatus('error')
      })
  }, [])

  useEffect(() => {
    if (status === 'ready' && tab === 'history' && payments === null) {
      listPayments().then(setPayments).catch(fail)
    }
  }, [status, tab, payments])

  const historyByMonth = useMemo(() => {
    const groups = new Map<string, Payment[]>()
    for (const p of payments ?? []) {
      const key = monthKey(p.paid_at)
      groups.set(key, [...(groups.get(key) ?? []), p])
    }
    return [...groups.values()]
  }, [payments])

  function show(t: Tab) {
    setTab(t)
    setEditing(null)
  }

  async function confirmPending() {
    if (!pending) return
    const { kind, item } = pending
    setBusy(true)
    try {
      if (kind === 'pay') {
        const { paid } = await paySubscription(item.id, item.next_due_date)
        setToast(paid
          ? { kind: 'paid', text: `จ่าย ${item.name} รอบ ${formatDate(item.next_due_date)} แล้ว` }
          : { kind: 'info', text: `รอบนี้ของ ${item.name} บันทึกไปแล้ว` })
      } else {
        await deleteSubscription(item.id)
        setToast({ kind: 'info', text: `ลบ ${item.name} แล้ว` })
      }
      await refresh()
      setPending(null)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  if (status === 'loading')
    return <Centered><p className="text-ink-3">กำลังโหลด</p></Centered>

  if (status === 'unauthorized')
    return (
      <Centered>
        <h1 className="text-lg font-medium">บัญชีนี้ยังไม่มีสิทธิ์</h1>
        <p className="text-[14px] text-ink-2">ถ้านี่คือบัญชีของคุณ ให้ตั้ง OWNER_USER_ID เป็นค่านี้</p>
        <code className="block w-full break-all rounded-[10px] bg-surface p-3 text-[13px] select-all">{userId}</code>
      </Centered>
    )

  if (status === 'error')
    return (
      <Centered>
        <h1 className="text-lg font-medium">เปิดแอปไม่สำเร็จ</h1>
        <p className="text-[14px] text-danger">{message}</p>
      </Centered>
    )

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      {/* ท้องฟ้ายามเช้า: ฟ้าอ่อนไล่ลงเป็นพื้นหลังของแอป พร้อมวงกลมจางคล้ายเมฆ */}
      <div aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[linear-gradient(180deg,#8fcaf2_0%,#c3e3f8_50%,var(--color-canvas)_100%)]">
        <span className="absolute -top-24 -left-24 size-72 rounded-full bg-white/25" />
        <span className="absolute top-28 -right-16 size-44 rounded-full bg-white/20" />
        <span className="absolute top-52 left-1/3 size-24 rounded-full bg-white/20" />
      </div>

    <div className="relative mx-auto max-w-md pb-24">
      <header className="flex items-center justify-between px-5 pt-5">
        <div className="leading-tight">
          <p className="text-[28px] font-semibold text-brand-strong">JumJai</p>
          <p className="text-[14px] text-ink-2">จำจ่าย ไม่ลืมจ่าย</p>
        </div>
        <img src="/logo.png" alt="" width={112} height={112}
          className="-mr-1 size-28 rounded-full drop-shadow-[0_8px_16px_rgba(23,79,159,0.18)]" />
      </header>

      <nav className="sticky top-0 z-30 px-4 pt-2 pb-3">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/75 p-1 shadow-[0_1px_2px_rgba(15,29,51,0.06)] backdrop-blur-md">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => show(id)} aria-current={tab === id ? 'page' : undefined}
              className={`flex h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-[12px] transition-colors duration-150 ${
                tab === id
                  ? 'bg-surface font-medium text-brand shadow-[0_1px_2px_rgba(15,29,51,0.08)]'
                  : 'text-ink-2 hover:text-ink'
              }`}>
              <Icon size={16} strokeWidth={1.75} />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="space-y-4 px-4 pt-1">
        {tab === 'add' && (
          <SubscriptionForm key={formKey} initial={emptyForm()} submitLabel="บันทึกรายการ"
            onSubmit={async (s) => {
              await createSubscription(s)
              await refresh()
              setToast({ kind: 'info', text: `เพิ่ม ${s.name} แล้ว` })
              setFormKey((k) => k + 1)
            }} />
        )}

        {tab === 'list' && editing && (
          <>
            <button onClick={() => setEditing(null)}
              className="-ml-1 flex h-9 items-center gap-1 rounded-lg pr-2 text-[14px] text-ink-2 transition-colors hover:text-ink">
              <ChevronLeft size={18} strokeWidth={1.75} />
              กลับไปหน้ารายการ
            </button>
            <h1 className="text-[22px] font-medium">แก้ไข {editing.name}</h1>
            <SubscriptionForm initial={toForm(editing)} submitLabel="บันทึกการแก้ไข"
              onSubmit={async (s) => {
                await updateSubscription(editing.id, s)
                await refresh()
                setToast({ kind: 'info', text: `แก้ไข ${s.name} แล้ว` })
                setEditing(null)
              }} />
          </>
        )}

        {tab === 'list' && !editing && (
          <>
            <SummaryCard items={items} />

            {items.length === 0 ? (
              <div className="rounded-2xl bg-surface p-6 text-center">
                <p className="font-medium">ยังไม่มีรายการ</p>
                <p className="mt-1 text-[14px] text-ink-2">เพิ่มค่า subscription ที่ต้องจ่าย แล้ว JumJai จะเตือนตอน 9 โมงเช้า</p>
                <button onClick={() => show('add')}
                  className="mt-4 inline-flex h-11 items-center gap-2 rounded-[10px] bg-brand px-5 font-medium text-white transition-colors hover:bg-brand-strong">
                  <Plus size={16} strokeWidth={2} />
                  เพิ่มรายการแรก
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
                {items.map((s) => {
                  const due = dueState(s)
                  return (
                    <li key={s.id} className="p-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate font-medium">{s.name}</span>
                        <span className="shrink-0 font-medium tabular-nums">
                          {amount(s.price)} <span className="text-[13px] font-normal text-ink-3">{s.currency}</span>
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-3">
                        <span className="text-[13px] text-ink-3 tabular-nums">
                          {formatDate(s.next_due_date)} · {s.cycle === 'monthly' ? 'รายเดือน' : 'รายปี'}
                        </span>
                        <Chip tone={due.tone}>{due.text}</Chip>
                      </div>
                      {s.note && <p className="mt-1 text-[13px] text-ink-3">{s.note}</p>}
                      <div className="mt-3 flex gap-2">
                        <button onClick={() => setPending({ kind: 'pay', item: s })}
                          className={`flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] text-[14px] font-medium transition-[background-color,transform] duration-150 active:scale-[0.98] ${
                            due.tone === 'later'
                              ? 'bg-brand-soft text-brand hover:bg-brand/15'
                              : 'bg-brand text-white hover:bg-brand-strong'
                          }`}>
                          <Check size={16} strokeWidth={2} />
                          จ่ายแล้ว
                        </button>
                        <button onClick={() => setEditing(s)} aria-label={`แก้ไข ${s.name}`}
                          className="flex size-10 items-center justify-center rounded-[10px] bg-raised text-ink-2 transition-colors hover:text-ink">
                          <Pencil size={16} strokeWidth={1.75} />
                        </button>
                        <button onClick={() => setPending({ kind: 'delete', item: s })} aria-label={`ลบ ${s.name}`}
                          className="flex size-10 items-center justify-center rounded-[10px] bg-raised text-ink-2 transition-colors hover:text-danger">
                          <Trash2 size={16} strokeWidth={1.75} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}

        {tab === 'overview' && <Overview items={items} version={version} />}

        {tab === 'history' && (
          payments === null ? (
            <p className="py-8 text-center text-ink-3">กำลังโหลด</p>
          ) : payments.length === 0 ? (
            <div className="rounded-2xl bg-surface p-6 text-center">
              <p className="font-medium">ยังไม่มีประวัติการจ่าย</p>
              <p className="mt-1 text-[14px] text-ink-2">กด "จ่ายแล้ว" ในหน้ารายการหรือในข้อความเตือน แล้วประวัติจะขึ้นที่นี่</p>
            </div>
          ) : (
            historyByMonth.map((group) => {
              const totals = new Map<string, number>()
              for (const p of group) totals.set(p.currency, (totals.get(p.currency) ?? 0) + Number(p.price))
              return (
                <section key={monthKey(group[0].paid_at)} className="animate-rise">
                  <div className="mb-2 flex items-baseline justify-between px-1">
                    <h2 className="font-medium">{formatMonth(group[0].paid_at)}</h2>
                    <span className="text-[13px] text-ink-3 tabular-nums">
                      {[...totals.entries()].map(([c, n]) => `${amount(n)} ${c}`).join(' + ')}
                    </span>
                  </div>
                  <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[0_1px_2px_rgba(15,29,51,0.05)]">
                    {group.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 p-4">
                        <PawStamp size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{p.subscriptions?.name ?? 'รายการที่ลบแล้ว'}</p>
                          <p className="text-[13px] text-ink-3 tabular-nums">
                            รอบ {formatDate(p.due_date)} · จ่าย {formatDate(bangkokDay(p.paid_at))}
                          </p>
                        </div>
                        <span className="shrink-0 font-medium tabular-nums">
                          {amount(p.price)} <span className="text-[13px] font-normal text-ink-3">{p.currency}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })
          )
        )}
      </main>

      {pending && (
        <ConfirmSheet
          title={pending.kind === 'pay' ? `บันทึกว่าจ่าย ${pending.item.name} แล้ว` : `ลบ ${pending.item.name}`}
          detail={pending.kind === 'pay'
            ? `รอบ ${formatDate(pending.item.next_due_date)} · ${amount(pending.item.price)} ${pending.item.currency}`
            : 'ระบบจะหยุดเตือนรายการนี้ ประวัติการจ่ายยังเก็บไว้เหมือนเดิม'}
          confirmLabel={pending.kind === 'pay' ? 'จ่ายแล้ว' : 'ลบรายการ'}
          danger={pending.kind === 'delete'}
          busy={busy}
          onConfirm={confirmPending}
          onClose={closeSheet}
        />
      )}

      {toast && <Toast toast={toast} onDone={clearToast} />}
    </div>
    </div>
  )
}
