import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CircleDollarSign,
  Clock3,
  PackageCheck,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Truck,
  Warehouse,
} from 'lucide-react'
import { RevenueAreaChart, StatusDonut } from '@/components/charts'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Skeleton, TableSkeleton } from '@/components/ui/data'
import { OrderStatusBadge, ProgressBar } from '@/components/ui/status-badge'
import { useAuth } from '@/lib/auth'
import {
  formatCompact,
  formatCurrency,
  formatDate,
  formatNumber,
  formatRelative,
  humanize,
} from '@/lib/format'
import { useDashboard } from '@/lib/queries'
import { MOVEMENT_LABELS } from '@/lib/status'

export function DashboardPage() {
  const { user } = useAuth()
  const { data, isLoading, isError, refetch, isFetching } = useDashboard()

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const firstName = user?.full_name.split(' ')[0] ?? 'there'

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Operations overview"
          description="Live operational health across your network."
        />
        <SectionCard>
          <ErrorState
            message="The dashboard could not be loaded. Ensure the API is running and try again."
            onRetry={() => void refetch()}
          />
        </SectionCard>
      </div>
    )
  }

  const summary = data?.summary
  const openOrders = summary
    ? summary.pending_orders +
      summary.confirmed_orders +
      summary.picking_orders +
      summary.packed_orders
    : 0

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={`${formatDate(new Date().toISOString())} · Here is what is happening across Hyderabad and Bangalore today.`}
        breadcrumb="Overview"
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              icon={<RefreshCw className={isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />}
              onClick={() => void refetch()}
            >
              Refresh
            </Button>
            <Link to="/orders">
              <Button icon={<ShoppingCart className="size-3.5" />}>New order</Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Inventory value"
          value={summary ? formatCompact(summary.inventory_value) : '—'}
          hint={`${formatNumber(summary?.units_on_hand ?? 0)} units on hand`}
          icon={CircleDollarSign}
          tone="brand"
          loading={isLoading}
        />
        <StatCard
          label="Available to sell"
          value={summary ? formatNumber(summary.units_available) : '—'}
          hint={`${formatNumber(summary?.units_reserved ?? 0)} units reserved`}
          icon={Boxes}
          tone="sky"
          loading={isLoading}
        />
        <StatCard
          label="Open orders"
          value={summary ? formatNumber(openOrders) : '—'}
          hint={`${summary?.pending_orders ?? 0} awaiting confirmation`}
          icon={ShoppingCart}
          tone="amber"
          loading={isLoading}
        />
        <StatCard
          label="Revenue · last 30 days"
          value={summary ? formatCompact(summary.revenue_30d) : '—'}
          hint={`${formatNumber(summary?.orders_30d ?? 0)} orders in period`}
          icon={TrendingUp}
          tone="emerald"
          loading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="Revenue & order cadence"
          description="Last 14 days across all warehouses"
          action={
            <Badge tone="brand" dot>
              Live data
            </Badge>
          }
        >
          {isLoading ? (
            <Skeleton className="h-[260px] w-full" />
          ) : (
            <RevenueAreaChart data={data?.order_trend ?? []} />
          )}
          <div className="mt-3 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4">
            <MiniStat
              label="Orders today"
              value={formatNumber(summary?.orders_today ?? 0)}
              hint="since midnight"
            />
            <MiniStat
              label="In fulfillment"
              value={formatNumber(
                (summary?.confirmed_orders ?? 0) +
                  (summary?.picking_orders ?? 0) +
                  (summary?.packed_orders ?? 0),
              )}
              hint="confirmed → packed"
            />
            <MiniStat
              label="In transit"
              value={formatNumber(
                (summary?.shipped_orders ?? 0) + (summary?.transfers_in_transit ?? 0),
              )}
              hint="shipments + transfers"
            />
          </div>
        </SectionCard>

        <SectionCard title="Order pipeline" description="Distribution by current status">
          {isLoading ? (
            <Skeleton className="mx-auto h-[220px] w-full" />
          ) : (
            <>
              <div className="relative">
                <StatusDonut data={data?.status_breakdown ?? []} />
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-[22px] font-semibold leading-none text-slate-900">
                    {data?.status_breakdown.reduce((acc, row) => acc + row.count, 0) ?? 0}
                  </p>
                  <p className="mt-1 text-[10px] font-medium text-slate-400">total orders</p>
                </div>
              </div>
              <div className="mt-2 space-y-1.5">
                {(data?.status_breakdown ?? []).map((row) => (
                  <div key={row.status} className="flex items-center gap-2 text-[11px]">
                    <span
                      className="size-1.5 rounded-full"
                      style={{
                        background:
                          row.status === 'delivered'
                            ? '#10b981'
                            : row.status === 'pending'
                              ? '#f59e0b'
                              : row.status === 'cancelled'
                                ? '#ef4444'
                                : row.status === 'shipped'
                                  ? '#3b82f6'
                                  : '#6366f1',
                      }}
                    />
                    <span className="capitalize text-slate-500">{row.status}</span>
                    <span className="ml-auto font-semibold text-slate-800">{row.count}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          padded={false}
          title="Recent orders"
          description="Newest activity from the sales desk"
          action={
            <Link to="/orders" className="link inline-flex items-center gap-1 text-xs">
              View all <ArrowRight className="size-3" />
            </Link>
          }
        >
          {isLoading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : data?.recent_orders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left">
                <thead>
                  <tr>
                    {['Order', 'Customer', 'Warehouse', 'Status', 'Total'].map((heading) => (
                      <th
                        key={heading}
                        className="border-b border-slate-200 bg-slate-50/60 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.recent_orders.map((order) => (
                    <tr key={order.id} className="table-row-hover">
                      <td className="border-b border-slate-100 px-4 py-3">
                        <Link
                          to="/orders/$orderId"
                          params={{ orderId: String(order.id) }}
                          className="font-mono text-[11.5px] font-semibold text-brand-700 hover:underline"
                        >
                          {order.order_number}
                        </Link>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {formatRelative(order.created_at)}
                        </p>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3">
                        <p className="text-[12.5px] font-medium text-slate-800">
                          {order.customer.name}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {order.customer.company || order.customer.email}
                        </p>
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3 text-xs text-slate-600">
                        {order.warehouse.code}
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="border-b border-slate-100 px-4 py-3 text-right text-xs font-semibold text-slate-900">
                        {formatCurrency(order.total_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No orders yet"
              description="Create your first sales order to see it here."
            />
          )}
        </SectionCard>

        <SectionCard
          padded={false}
          title="Low stock attention"
          description="At or below minimum level"
          action={
            <Link to="/inventory" className="link inline-flex items-center gap-1 text-xs">
              Inventory <ArrowRight className="size-3" />
            </Link>
          }
        >
          {isLoading ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : data?.low_stock.length ? (
            <div className="divide-y divide-slate-100">
              {data.low_stock.slice(0, 4).map((item) => (
                <div key={`${item.product_id}-${item.warehouse_id}`} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {item.product_name}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {item.sku} · {item.warehouse_name}
                      </p>
                    </div>
                    <Badge tone="warning">{item.shortage} short</Badge>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <ProgressBar
                      value={item.quantity_available}
                      max={Math.max(item.min_stock_level, 1)}
                      tone={item.quantity_available <= 0 ? 'red' : 'amber'}
                      className="flex-1"
                    />
                    <span className="text-[10px] font-medium text-slate-500">
                      {item.quantity_available}/{item.min_stock_level}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center px-4 py-10 text-center">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <CheckIcon />
              </div>
              <p className="mt-2.5 text-xs font-semibold text-slate-800">All stock is healthy</p>
              <p className="mt-0.5 text-[10.5px] text-slate-500">
                No SKU is at or below its minimum.
              </p>
            </div>
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard
          title="Warehouse performance"
          description="Orders, revenue and stock value by location"
          className="xl:col-span-2"
          padded={false}
        >
          {isLoading ? (
            <TableSkeleton rows={3} cols={5} />
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.warehouse_performance.map((warehouse) => (
                <div
                  key={warehouse.warehouse_id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <Warehouse className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {warehouse.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {warehouse.code} · {warehouse.city}
                      </p>
                    </div>
                  </div>
                  <div className="grid flex-1 grid-cols-3 gap-2 sm:max-w-xs">
                    <div>
                      <p className="text-[9.5px] uppercase tracking-wide text-slate-400">Orders</p>
                      <p className="text-xs font-semibold text-slate-800">{warehouse.orders}</p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase tracking-wide text-slate-400">Shipped</p>
                      <p className="text-xs font-semibold text-slate-800">
                        {formatNumber(warehouse.units_shipped)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase tracking-wide text-slate-400">Value</p>
                      <p className="text-xs font-semibold text-slate-800">
                        {formatCompact(warehouse.inventory_value)}
                      </p>
                    </div>
                  </div>
                  {warehouse.low_stock_count > 0 ? (
                    <Badge tone="warning" dot>
                      {warehouse.low_stock_count} low
                    </Badge>
                  ) : (
                    <Badge tone="success" dot>
                      Healthy
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Top products" description="By units sold · last 30 days" padded={false}>
          {isLoading ? (
            <TableSkeleton rows={4} cols={2} />
          ) : data?.top_products.length ? (
            <div className="divide-y divide-slate-100">
              {data.top_products.slice(0, 5).map((product, index) => (
                <div key={product.product_id} className="flex items-center gap-3 px-5 py-3">
                  <span className="w-4 text-[10px] font-bold text-slate-300">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800">{product.name}</p>
                    <p className="text-[10px] text-slate-400">{product.sku}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-slate-800">{product.units_sold}</p>
                    <p className="text-[10px] text-slate-400">{formatCompact(product.revenue)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No sales in period"
              description="Best sellers appear once orders are placed."
            />
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard
          title="Fulfillment snapshot"
          description="Work waiting on the warehouse floor"
          action={
            <Link to="/fulfillment" className="link inline-flex items-center gap-1 text-xs">
              Open queue <ArrowRight className="size-3" />
            </Link>
          }
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              {
                label: 'Ready to pick',
                value: summary?.confirmed_orders ?? 0,
                icon: PackageCheck,
                tone: 'text-sky-600 bg-sky-50',
              },
              {
                label: 'Picking',
                value: summary?.picking_orders ?? 0,
                icon: Boxes,
                tone: 'text-brand-600 bg-brand-50',
              },
              {
                label: 'Packed',
                value: summary?.packed_orders ?? 0,
                icon: PackageCheck,
                tone: 'text-violet-600 bg-violet-50',
              },
              {
                label: 'In transit',
                value: summary?.shipped_orders ?? 0,
                icon: Truck,
                tone: 'text-emerald-600 bg-emerald-50',
              },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-slate-100 p-3">
                <div className={`flex size-7 items-center justify-center rounded-md ${item.tone}`}>
                  <item.icon className="size-3.5" />
                </div>
                <p className="mt-2 text-lg font-semibold leading-none text-slate-900">
                  {item.value}
                </p>
                <p className="mt-1 text-[10px] text-slate-500">{item.label}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
            <div className="flex items-center gap-2 text-[11px] text-slate-600">
              <Clock3 className="size-3.5 text-slate-400" />
              Revenue in period
            </div>
            <span className="text-xs font-semibold text-slate-900">
              {formatCurrency(summary?.revenue_30d ?? 0)}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          title="Recent stock movements"
          description="The immutable ledger, newest first"
          padded={false}
          action={
            <Link to="/inventory" className="link inline-flex items-center gap-1 text-xs">
              Ledger <ArrowRight className="size-3" />
            </Link>
          }
        >
          {isLoading ? (
            <TableSkeleton rows={4} cols={3} />
          ) : data?.recent_movements.length ? (
            <div className="divide-y divide-slate-100">
              {data.recent_movements.slice(0, 6).map((movement) => (
                <div key={movement.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      movement.quantity > 0
                        ? 'bg-emerald-50 text-emerald-600'
                        : movement.quantity < 0
                          ? 'bg-rose-50 text-rose-600'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {movement.quantity > 0 ? '+' : ''}
                    {movement.quantity}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-medium text-slate-800">
                      {movement.product.name}
                    </p>
                    <p className="text-[9.5px] text-slate-400">
                      {MOVEMENT_LABELS[movement.movement_type] ?? humanize(movement.movement_type)}{' '}
                      · {movement.warehouse.code} · {formatRelative(movement.created_at)}
                    </p>
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">
                    {movement.quantity_after} on hand
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No movements yet" description="Stock changes will appear here." />
          )}
        </SectionCard>
      </div>

      <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-white/60 px-4 py-3 text-[10.5px] text-slate-400 sm:flex-row sm:items-center">
        <span className="flex items-center gap-1.5">
          <AlertTriangle className="size-3.5" />
          Data refreshes automatically. All figures come from live database aggregates — no static
          demo values.
        </span>
        <span className="flex items-center gap-1.5 font-medium text-slate-500">
          <ArrowUpRight className="size-3.5" />
          {summary?.customers_count ?? 0} customers · {summary?.suppliers_count ?? 0} suppliers
        </span>
      </div>
    </div>
  )
}

function MiniStat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-semibold leading-none text-slate-900">{value}</p>
      <p className="mt-1 text-[10px] text-slate-400">{hint}</p>
    </div>
  )
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="size-4"
      aria-hidden="true"
    >
      <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
