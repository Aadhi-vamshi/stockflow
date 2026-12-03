import { clsx } from 'clsx'
import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

type ToastKind = 'success' | 'error' | 'info'

interface Toast {
  id: number
  kind: ToastKind
  title: string
  description?: string
}

interface ToastContextValue {
  notify: (title: string, kind?: ToastKind, description?: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

let counter = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback(
    (title: string, kind: ToastKind = 'success', description?: string) => {
      const id = ++counter
      setToasts((current) => [...current.slice(-3), { id, kind, title, description }])
      window.setTimeout(() => dismiss(id), 4500)
    },
    [dismiss],
  )

  const value = useMemo(() => ({ notify }), [notify])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={clsx(
              'pointer-events-auto animate-slide-up rounded-xl border bg-white p-3.5 shadow-pop',
              toast.kind === 'success' && 'border-emerald-200',
              toast.kind === 'error' && 'border-red-200',
              toast.kind === 'info' && 'border-slate-200',
            )}
            role={toast.kind === 'error' ? 'alert' : 'status'}
          >
            <div className="flex items-start gap-3">
              {toast.kind === 'success' && (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              )}
              {toast.kind === 'error' && (
                <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
              )}
              {toast.kind === 'info' && <Info className="mt-0.5 size-4 shrink-0 text-brand-600" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label="Dismiss notification"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
