import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Factory,
  History,
  LogIn,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  Truck,
  UserRound,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Skeleton } from '@/components/ui/data'
import { SearchInput, Select } from '@/components/ui/input'
import { formatDate, formatDateTime, formatRelative, humanize } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useActivity } from '@/lib/queries'
import type { ActivityEntry } from '@/types'

const ENTITY_ICONS: Record<string, LucideIcon> = {
  order: ShoppingCart,
  purchase_order: ClipboardList,
  stock_transfer: ArrowLeftRight,
  transfer: ArrowLeftRight,
  product: Package,
  inventory: Boxes,
  user: UserRound,
  supplier: Factory,
  customer: Users,
  shipment: Truck,
  auth: LogIn,
}

const ACTION_TONES: Record<
  string,
  'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'
> = {
  created: 'info',
  updated: 'neutral',
  submitted: 'warning',
  approved: 'brand',
  confirmed: 'success',
  dispatched: 'brand',
  received: 'success',
  shipped: 'info',
  delivered: 'success',
  cancelled: 'danger',
  login: 'neutral',
  logout: 'neutral',
  password_changed: 'warning',
  profile_updated: 'neutral',
}

function entityIcon(entity: string): LucideIcon {
  return ENTITY_ICONS[entity] ?? History
}

function actionTone(
  action: string,
): 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  const verb = action.split('.').pop() ?? action
  return ACTION_TONES[verb] ?? 'brand'
}

export function ActivityPage() {
  const [limit, setLimit] = useState(50)
  const [search, setSearch] = useState('')
  const [entity, setEntity] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const activity = useActivity(limit)

  const entries = useMemo(() => activity.data ?? [], [activity.data])

  const entities = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.entity_type))).sort(),
    [entries],
  )

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (entity && entry.entity_type !== entity) return false
      if (!debouncedSearch) return true
      const needle = debouncedSearch.toLowerCase()
      return (
        entry.action.toLowerCase().includes(needle) ||
        entry.user_email.toLowerCase().includes(needle) ||
        entry.entity_type.toLowerCase().includes(needle) ||
        JSON.stringify(entry.details).toLowerCase().includes(needle)
      )
    })
  }, [entries, entity, debouncedSearch])

  const grouped = useMemo(() => {
    const map = new Map<string, ActivityEntry[]>()
    for (const entry of filtered) {
      const day = entry.created_at.slice(0, 10)
      const bucket = map.get(day)
      if (bucket) bucket.push(entry)
      else map.set(day, [entry])
    }
    return Array.from(map.entries())
  }, [filtered])

  const users = useMemo(() => new Set(entries.map((entry) => entry.user_email)).size, [entries])
  const writes = useMemo(
    () =>
      entries.filter((entry) => !entry.action.includes('login') && !entry.action.includes('logout'))
        .length,
    [entries],
  )
  const latest = entries[0]?.created_at

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity & audit trail"
        description="Every state change across orders, stock, procurement and administration — recorded server-side."
        breadcrumb="Insights"
        actions={
          <Button
            variant="secondary"
            icon={
              <RefreshCw className={activity.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
            }
            onClick={() => void activity.refetch()}
          >
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <StatCard
          label="Events shown"
          value={filtered.length}
          hint="newest first"
          icon={History}
          tone="brand"
          loading={activity.isLoading}
        />
        <StatCard
          label="Active users"
          value={users}
          hint="in this window"
          icon={Users}
          tone="sky"
          loading={activity.isLoading}
        />
        <StatCard
          label="State changes"
          value={writes}
          hint="excluding login activity"
          icon={CheckCircle2}
          tone="emerald"
          loading={activity.isLoading}
        />
        <StatCard
          label="Last event"
          value={latest ? formatRelative(latest) : '—'}
          hint={latest ? formatDateTime(latest) : 'no activity'}
          icon={LogIn}
          tone="amber"
          loading={activity.isLoading}
        />
      </div>

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search action, user or entity…"
            className="w-full sm:max-w-sm"
          />
          <Select
            value={entity}
            onChange={(event) => setEntity(event.target.value)}
            className="sm:w-48"
            aria-label="Filter by entity type"
          >
            <option value="">All entity types</option>
            {entities.map((option) => (
              <option key={option} value={option}>
                {humanize(option)}
              </option>
            ))}
          </Select>
          <Select
            value={String(limit)}
            onChange={(event) => setLimit(Number(event.target.value))}
            className="sm:w-36"
            aria-label="Activity window"
          >
            <option value="25">Last 25 events</option>
            <option value="50">Last 50 events</option>
            <option value="100">Last 100 events</option>
          </Select>
          <span className="sm:ml-auto text-[10.5px] text-slate-400">
            {filtered.length} event{filtered.length === 1 ? '' : 's'}
          </span>
        </div>

        {activity.isError ? (
          <ErrorState
            message={errorMessage(activity.error)}
            onRetry={() => void activity.refetch()}
          />
        ) : activity.isLoading ? (
          <div className="space-y-4 p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="size-8 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
                <Skeleton className="h-3 w-16" />
              </div>
            ))}
          </div>
        ) : grouped.length ? (
          <div className="divide-y divide-slate-100">
            {grouped.map(([day, dayEntries]) => (
              <div key={day}>
                <div className="sticky top-14 z-10 flex items-center gap-2 border-b border-slate-100 bg-slate-50/95 px-5 py-2 backdrop-blur">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                    {formatDate(day)}
                  </span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-400 ring-1 ring-inset ring-slate-200">
                    {dayEntries.length}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {dayEntries.map((entry) => {
                    const Icon = entityIcon(entry.entity_type)
                    const tone = actionTone(entry.action)
                    return (
                      <div
                        key={entry.id}
                        className="flex items-start gap-3 px-5 py-3 transition hover:bg-slate-50/60"
                      >
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Icon className="size-4" strokeWidth={1.8} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[12px] font-semibold text-slate-800">
                              {humanize(entry.action)}
                            </p>
                            <Badge tone={tone}>{humanize(entry.entity_type)}</Badge>
                            {entry.entity_id !== null && (
                              <span className="font-mono text-[9.5px] text-slate-400">
                                #{entry.entity_id}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <UserRound className="size-2.5" /> {entry.user_email}
                            </span>
                            <span>·</span>
                            <span>{formatDateTime(entry.created_at)}</span>
                          </p>
                          {Object.keys(entry.details ?? {}).length > 0 && (
                            <p className="mt-1 line-clamp-2 rounded bg-slate-50 px-2 py-1 font-mono text-[9.5px] leading-relaxed text-slate-500">
                              {Object.entries(entry.details ?? {})
                                .slice(0, 4)
                                .map(([key, value]) => `${key}: ${formatDetail(value)}`)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-slate-400">
                          {formatRelative(entry.created_at)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title={search || entity ? 'No activity matches' : 'No activity yet'}
            description={
              search || entity
                ? 'Clear the filters or widen the event window.'
                : 'Order, inventory and procurement actions will appear here as they happen.'
            }
            icon={search ? <Search className="size-5" /> : <History className="size-5" />}
          />
        )}
      </SectionCard>

      <p className="text-center text-[10px] text-slate-400">
        Audit entries are immutable and written in the same transaction as the business change they
        describe.
      </p>
    </div>
  )
}

function formatDetail(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'The activity feed could not be loaded.'
}
