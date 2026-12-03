import { clsx } from 'clsx'
import { Badge } from '@/components/ui/data'
import { ORDER_STATUS, PO_STATUS, TRANSFER_STATUS } from '@/lib/status'
import type { OrderStatus, PurchaseOrderStatus, TransferStatus } from '@/types'

export function OrderStatusBadge({ status }: { status: OrderStatus | string }) {
  const meta = ORDER_STATUS[status as OrderStatus] ?? { label: status, tone: 'neutral' as const }
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function TransferStatusBadge({ status }: { status: TransferStatus | string }) {
  const meta = TRANSFER_STATUS[status as TransferStatus] ?? {
    label: status,
    tone: 'neutral' as const,
  }
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function PoStatusBadge({ status }: { status: PurchaseOrderStatus | string }) {
  const meta = PO_STATUS[status as PurchaseOrderStatus] ?? {
    label: status,
    tone: 'neutral' as const,
  }
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function StockLevelBadge({
  available,
  minimum,
  lowStock,
}: {
  available: number
  minimum: number
  lowStock?: boolean
}) {
  const isLow = lowStock ?? (minimum > 0 && available <= minimum)
  if (isLow) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <span className="size-1.5 rounded-full bg-amber-500" />
        Low stock
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
      <span className="size-1.5 rounded-full bg-emerald-500" />
      Healthy
    </span>
  )
}

export function ProgressBar({
  value,
  max,
  tone = 'brand',
  className,
}: {
  value: number
  max: number
  tone?: 'brand' | 'amber' | 'emerald' | 'red'
  className?: string
}) {
  const percent = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100))
  const colours = {
    brand: 'bg-brand-500',
    amber: 'bg-amber-500',
    emerald: 'bg-emerald-500',
    red: 'bg-red-500',
  }
  return (
    <div className={clsx('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <div
        className={clsx('h-full rounded-full transition-all', colours[tone])}
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}
