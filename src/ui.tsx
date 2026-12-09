import { useEffect, type ReactNode } from 'react'

/** ตราประทับอุ้งเท้าแมวพร้อมเครื่องหมายถูก ใช้กับ "จ่ายแล้ว" เท่านั้น */
export function PawStamp({ size = 32, animate = false }: { size?: number; animate?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`shrink-0 -rotate-[8deg] text-brand ${animate ? 'animate-stamp' : ''}`}
    >
      <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="0.75" strokeDasharray="1.5 2" />
      <g fill="currentColor">
        <ellipse cx="10.6" cy="13.2" rx="1.9" ry="2.3" />
        <ellipse cx="14.2" cy="10.4" rx="2" ry="2.4" />
        <ellipse cx="18.2" cy="10.4" rx="2" ry="2.4" />
        <ellipse cx="21.6" cy="13.4" rx="1.9" ry="2.3" />
        <path d="M16 14.6c3.3 0 6 2.6 6 5.3 0 2-1.6 3.1-3.4 3.1-1 0-1.7-.4-2.6-.4s-1.6.4-2.6.4c-1.8 0-3.4-1.1-3.4-3.1 0-2.7 2.7-5.3 6-5.3Z" />
      </g>
      <path d="m13.4 19.4 1.8 1.8 3.4-3.6" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export type Tone = 'overdue' | 'soon' | 'later'

const chipStyles: Record<Tone, string> = {
  overdue: 'bg-danger-soft text-danger',
  soon: 'bg-coin-soft text-coin-ink',
  later: 'bg-raised text-ink-2',
}

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[13px] leading-none ${chipStyles[tone]}`}>
      {tone !== 'later' && (
        <span className={`size-1.5 rounded-full ${tone === 'overdue' ? 'bg-danger' : 'bg-coin'}`} />
      )}
      {children}
    </span>
  )
}

/** ป๊อปอัปยืนยันกลางจอ แทน confirm() ของเบราว์เซอร์ ปรับตามขนาดจอและขอบที่มีรอยเว้า */
export function ConfirmSheet({
  title,
  detail,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string
  detail: string
  confirmLabel: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
    >
      <button aria-label="ปิด" onClick={onClose} className="absolute inset-0 animate-fade bg-ink/40" />
      <div className="relative max-h-full w-full max-w-xs animate-pop overflow-y-auto rounded-2xl bg-surface p-6 text-center shadow-[0_16px_48px_rgba(15,29,51,0.28)] sm:max-w-sm">
        <h2 className="text-lg font-medium break-words">{title}</h2>
        <p className="mt-1 break-words text-ink-2 tabular-nums">{detail}</p>
        <div className="mt-6 flex gap-3">
          <button
            onClick={onClose}
            className="h-12 flex-1 rounded-[10px] bg-raised font-medium text-ink transition-colors duration-150 active:scale-[0.98]"
          >
            ยกเลิก
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className={`h-12 flex-1 rounded-[10px] font-medium text-white transition-[background-color,transform] duration-150 active:scale-[0.98] disabled:opacity-60 ${
              danger ? 'bg-danger' : 'bg-brand hover:bg-brand-strong'
            }`}
          >
            {busy ? 'กำลังบันทึก' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export type ToastMessage = { text: string; kind: 'paid' | 'info' | 'error' }

export function Toast({ toast, onDone }: { toast: ToastMessage; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2800)
    return () => clearTimeout(t)
  }, [toast, onDone])

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
      <div
        role="status"
        className={`flex animate-rise items-center gap-3 rounded-xl px-4 py-3 text-[14px] shadow-[0_8px_24px_rgba(15,29,51,0.18)] ${
          toast.kind === 'error' ? 'bg-danger text-white' : 'bg-ink text-white'
        }`}
      >
        {toast.kind === 'paid' && (
          <span className="flex size-8 items-center justify-center rounded-full bg-white">
            <PawStamp size={26} animate />
          </span>
        )}
        {toast.text}
      </div>
    </div>
  )
}
