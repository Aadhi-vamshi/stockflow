import { clsx } from 'clsx'
import { ArrowDownRight, ArrowUpRight, type LucideIcon, Minus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, Skeleton } from '@/components/ui/data'

export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: string
  description?: string
  actions?: ReactNode
  breadcrumb?: string
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {breadcrumb && (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {breadcrumb}
          </p>
        )}
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-slate-500">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  delta,
  tone = 'brand',
  loading = false,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: LucideIcon
  delta?: number | null
  tone?: 'brand' | 'emerald' | 'amber' | 'rose' | 'sky' | 'slate'
  loading?: boolean
}) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600 ring-brand-100',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    rose: 'bg-rose-50 text-rose-600 ring-rose-100',
    sky: 'bg-sky-50 text-sky-600 ring-sky-100',
    slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  }

  return (
    <Card className="group relative overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium text-slate-500">{label}</p>
          {loading ? (
            <Skeleton className="mt-2.5 h-7 w-24" />
          ) : (
            <p className="mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em] text-slate-900">
              {value}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={clsx(
              'flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset',
              tones[tone],
            )}
          >
            <Icon className="size-[18px]" strokeWidth={1.9} />
          </div>
        )}
      </div>
      <div className="mt-3 flex min-h-4 items-center gap-1.5 text-[11px]">
        {typeof delta === 'number' && (
          <span
            className={clsx(
              'inline-flex items-center gap-0.5 font-semibold',
              delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-rose-600' : 'text-slate-500',
            )}
          >
            {delta > 0 ? (
              <ArrowUpRight className="size-3" />
            ) : delta < 0 ? (
              <ArrowDownRight className="size-3" />
            ) : (
              <Minus className="size-3" />
            )}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        {hint && <span className="truncate text-slate-400">{hint}</span>}
      </div>
    </Card>
  )
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  padded = true,
}: {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  padded?: boolean
}) {
  return (
    <Card padded={false} className={clsx('overflow-hidden', className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div>
            {title && <h2 className="text-[13.5px] font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={clsx(padded && 'p-5', bodyClassName)}>{children}</div>
    </Card>
  )
}

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={clsx(
        'flex flex-col gap-2 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function InlineMetric({
  label,
  value,
  tone,
}: {
  label: string
  value: ReactNode
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'brand'
}) {
  return (
    <div>
      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
      <p
        className={clsx(
          'mt-1 text-sm font-semibold',
          tone === 'success' && 'text-emerald-600',
          tone === 'warning' && 'text-amber-600',
          tone === 'danger' && 'text-rose-600',
          tone === 'brand' && 'text-brand-600',
          (!tone || tone === 'default') && 'text-slate-900',
        )}
      >
        {value}
      </p>
    </div>
  )
}

export function DetailList({
  items,
  columns = 2,
}: {
  items: { label: string; value: ReactNode }[]
  columns?: 1 | 2 | 3
}) {
  return (
    <dl
      className={clsx(
        'grid gap-x-6 gap-y-4',
        columns === 1 && 'grid-cols-1',
        columns === 2 && 'grid-cols-1 sm:grid-cols-2',
        columns === 3 && 'grid-cols-1 sm:grid-cols-3',
      )}
    >
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-[11px] font-medium text-slate-500">{item.label}</dt>
          <dd className="mt-0.5 text-[13px] font-medium text-slate-900">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
