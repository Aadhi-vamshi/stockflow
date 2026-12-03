import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock3,
  CreditCard,
  Package,
  PackageCheck,
  Printer,
  Ship,
  Truck,
  User as UserIcon,
  Warehouse,
  XCircle,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader, SectionCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Skeleton, TableSkeleton } from '@/components/ui/data'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { OrderStatusBadge, ProgressBar } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency, formatDateTime, formatRelative, humanize } from '@/lib/format'
import { useOrder, useOrderTimeline } from '@/lib/queries'
import { CARRIERS, ORDER_STEPS } from '@/lib/status'
import { useToast } from '@/lib/toast'
import type { Order } from '@/types'

const CANCELLABLE = ['pending', 'confirmed', 'picking', 'packed']

export function OrderDetailPage() {
  const { orderId } = useParams({ strict: false }) as { orderId: string }
  const id = Number(orderId)
  const { can } = useAuth()
  const canWrite = can('orders:write')
  const canFulfill = can('fulfillment:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const order = useOrder(Number.isFinite(id) ? id : null)
  const timeline = useOrderTimeline(Number.isFinite(id) ? id : null)

  const [cancelOpen, setCancelOpen] = useState(false)
  const [shipOpen, setShipOpen] = useState(false)
  const [pickOpen, setPickOpen] = useState(false)
  const [deliverOpen, setDeliverOpen] = useState(false)

  const action = useMutation({
    mutationFn: (payload: { path: string; body?: unknown }) =>
      api.post<Order>(payload.path, payload.body),
    onSuccess: (updated) => {
      toast.notify('Order updated', 'success', updated.order_number)
      setCancelOpen(false)
      setShipOpen(false)
      setPickOpen(false)
      setDeliverOpen(false)
      invalidate()
    },
    onError: (error) => toast.notify('Order action failed', 'error', errorMessage(error)),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['order', id] })
    void queryClient.invalidateQueries({ queryKey: ['order-timeline', id] })
    void queryClient.invalidateQueries({ queryKey: ['orders'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['movements'] })
    void queryClient.invalidateQueries({ queryKey: ['fulfillment-queue'] })
    void queryClient.invalidateQueries({ queryKey: ['fulfillment-summary'] })
    void queryClient.invalidateQueries({ queryKey: ['activity'] })
  }

  const confirm = () =>
    action.mutate({ path: `/orders/${id}/status`, body: { status: 'confirmed' } })

  if (order.isError) {
    return (
      <div className="space-y-5">
        <PageHeader title="Order detail" breadcrumb="Operations" />
        <SectionCard>
          <ErrorState message={errorMessage(order.error)} onRetry={() => void order.refetch()} />
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" onClick={() => void navigate({ to: '/orders' })}>
              Back to orders
            </Button>
          </div>
        </SectionCard>
      </div>
    )
  }

  if (order.isLoading || !order.data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 xl:grid-cols-3">
          <Skeleton className="h-96 xl:col-span-2" />
          <Skeleton className="h-96" />
        </div>
      </div>
    )
  }

  const data = order.data
  const currentStep = ORDER_STEPS.indexOf(data.status)
  const isCancelled = data.status === 'cancelled'
  const totalUnits = data.items.reduce((sum, item) => sum + item.quantity, 0)
  const pickedUnits = data.items.reduce((sum, item) => sum + item.picked_quantity, 0)
  const allPicked = data.items.every((item) => item.picked_quantity === item.quantity)
  const nextAction = getNextAction(data)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
        >
          <ArrowLeft className="size-3" /> Orders
        </Link>
        <span className="text-[11px] text-slate-400">/</span>
        <span className="font-mono text-[11px] font-semibold text-slate-600">
          {data.order_number}
        </span>
      </div>

      <PageHeader
        title={data.order_number}
        description={`${data.customer.name} · ${totalUnits} units · ${formatCurrency(data.total_amount)}`}
        breadcrumb="Sales order"
        actions={
          <>
            <OrderStatusBadge status={data.status} />
            {canWrite && data.status === 'pending' && (
              <Button
                onClick={confirm}
                loading={action.isPending}
                icon={<Check className="size-3.5" />}
              >
                Confirm order
              </Button>
            )}
            {canFulfill && (data.status === 'confirmed' || data.status === 'picking') && (
              <Button
                onClick={() => setPickOpen(true)}
                icon={<PackageCheck className="size-3.5" />}
              >
                {data.status === 'confirmed' ? 'Start picking' : 'Update picking'}
              </Button>
            )}
            {canFulfill && data.status === 'picking' && allPicked && (
              <Button
                variant="success"
                icon={<PackageCheck className="size-3.5" />}
                onClick={() => action.mutate({ path: `/fulfillment/orders/${id}/pack` })}
              >
                Pack order
              </Button>
            )}
            {canFulfill && data.status === 'packed' && (
              <Button onClick={() => setShipOpen(true)} icon={<Truck className="size-3.5" />}>
                Ship order
              </Button>
            )}
            {canFulfill && data.status === 'shipped' && (
              <Button
                variant="success"
                icon={<CheckCircle2 className="size-3.5" />}
                onClick={() => setDeliverOpen(true)}
              >
                Mark delivered
              </Button>
            )}
            {canWrite && CANCELLABLE.includes(data.status) && (
              <Button
                variant="secondary"
                onClick={() => setCancelOpen(true)}
                icon={<XCircle className="size-3.5" />}
              >
                Cancel
              </Button>
            )}
          </>
        }
      />

      <SectionCard padded={false}>
        <div className="px-5 py-4">
          {isCancelled ? (
            <div className="flex items-center gap-3 rounded-lg border border-rose-100 bg-rose-50/70 px-4 py-3">
              <XCircle className="size-5 text-rose-500" />
              <div>
                <p className="text-xs font-semibold text-rose-800">Order cancelled</p>
                <p className="text-[10.5px] text-rose-600">
                  {data.cancel_reason || 'No reason recorded'} · {formatDateTime(data.cancelled_at)}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center">
              {ORDER_STEPS.map((step, index) => {
                const completed = index < currentStep || data.status === 'delivered'
                const active = index === currentStep && data.status !== 'delivered'
                return (
                  <div key={step} className="flex flex-1 items-center last:flex-none">
                    <div className="flex flex-col items-center gap-1.5">
                      <span
                        className={`flex size-6 items-center justify-center rounded-full border text-[10px] font-bold ${
                          completed
                            ? 'border-emerald-200 bg-emerald-500 text-white'
                            : active
                              ? 'border-brand-200 bg-brand-600 text-white'
                              : 'border-slate-200 bg-white text-slate-400'
                        }`}
                      >
                        {completed ? <Check className="size-3" /> : index + 1}
                      </span>
                      <span
                        className={`whitespace-nowrap text-[9.5px] font-medium capitalize ${
                          active
                            ? 'text-brand-700'
                            : completed
                              ? 'text-slate-600'
                              : 'text-slate-400'
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                    {index < ORDER_STEPS.length - 1 && (
                      <div className="mx-2 mb-4 h-0.5 flex-1 rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${
                            index < currentStep || data.status === 'delivered'
                              ? 'bg-emerald-400'
                              : 'bg-transparent'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <SectionCard
            title="Order lines"
            description={`${data.items.length} lines · ${totalUnits} units`}
            padded={false}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left">
                <thead>
                  <tr>
                    {['Product', 'Ordered', 'Picked', 'Unit price', 'Line total'].map(
                      (heading, index) => (
                        <th
                          key={heading}
                          className={`border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 ${
                            index > 0 ? 'text-right' : ''
                          }`}
                        >
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-4 py-3">
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {item.product.name}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">{item.product.sku}</p>
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium text-slate-700">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`text-xs font-semibold ${
                            item.picked_quantity === item.quantity
                              ? 'text-emerald-600'
                              : item.picked_quantity > 0
                                ? 'text-amber-600'
                                : 'text-slate-400'
                          }`}
                        >
                          {item.picked_quantity}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-600">
                        {formatCurrency(item.unit_price)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold text-slate-900">
                        {formatCurrency(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ml-auto max-w-xs space-y-1.5 border-t border-slate-100 px-5 py-4 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-medium text-slate-800">{formatCurrency(data.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tax ({data.tax_rate}%)</span>
                <span className="font-medium text-slate-800">
                  {formatCurrency(data.tax_amount)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Shipping</span>
                <span className="font-medium text-slate-800">
                  {formatCurrency(data.shipping_fee)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-semibold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(data.total_amount)}</span>
              </div>
            </div>
          </SectionCard>

          {(data.status === 'picking' ||
            data.status === 'packed' ||
            data.status === 'shipped' ||
            data.status === 'delivered') && (
            <SectionCard
              title="Picking progress"
              description={`${pickedUnits} of ${totalUnits} units picked`}
            >
              <div className="space-y-3">
                {data.items.map((item) => (
                  <div key={item.id}>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-700">{item.product.name}</span>
                      <span className="text-slate-500">
                        {item.picked_quantity}/{item.quantity}
                      </span>
                    </div>
                    <ProgressBar
                      value={item.picked_quantity}
                      max={item.quantity}
                      tone={item.picked_quantity === item.quantity ? 'emerald' : 'amber'}
                    />
                  </div>
                ))}
              </div>
              {data.status === 'picking' && !allPicked && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[10.5px] text-amber-700">
                  Every line must be fully picked before the order can be packed.
                </p>
              )}
            </SectionCard>
          )}

          {data.shipment && (
            <SectionCard
              title="Shipment"
              description={data.shipment.shipment_number}
              action={
                <Badge tone={data.shipment.status === 'delivered' ? 'success' : 'info'} dot>
                  {humanize(data.shipment.status)}
                </Badge>
              }
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-400">Carrier</p>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {data.shipment.carrier}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-400">
                    Tracking number
                  </p>
                  <p className="mt-1 font-mono text-xs font-semibold text-slate-800">
                    {data.shipment.tracking_number || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-400">Shipped</p>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {formatDateTime(data.shipment.shipped_at)}
                  </p>
                </div>
              </div>
              {data.shipment.notes && (
                <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  {data.shipment.notes}
                </p>
              )}
            </SectionCard>
          )}

          <SectionCard
            title="Activity timeline"
            description="Server-recorded audit events for this order"
            padded={false}
          >
            {timeline.isLoading ? (
              <TableSkeleton rows={4} cols={2} />
            ) : timeline.data?.length ? (
              <div className="px-5 py-4">
                <div className="relative space-y-4 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-slate-200">
                  {timeline.data.map((entry, index) => (
                    <div key={`${entry.action}-${index}`} className="relative flex gap-3 pl-0.5">
                      <span className="relative z-10 mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400">
                        <Clock3 className="size-2.5" />
                      </span>
                      <div className="min-w-0 flex-1 pb-1">
                        <p className="text-[11.5px] font-medium text-slate-800">
                          {humanize(entry.action)}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {entry.user_email} · {formatRelative(entry.created_at)} ·{' '}
                          {formatDateTime(entry.created_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title="No audit events yet"
                description="Order actions will appear here."
              />
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Next action" description={nextAction.description}>
            <div className="flex items-start gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <nextAction.icon className="size-4" />
              </div>
              <div className="flex-1">
                <p className="text-xs font-semibold text-slate-800">{nextAction.title}</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                  {nextAction.hint}
                </p>
              </div>
            </div>
            <div className="mt-4">
              {nextAction.action === 'confirm' && canWrite && (
                <Button className="w-full" onClick={confirm} loading={action.isPending}>
                  Confirm order
                </Button>
              )}
              {nextAction.action === 'pick' && canFulfill && (
                <Button className="w-full" onClick={() => setPickOpen(true)}>
                  {data.status === 'confirmed' ? 'Start picking' : 'Update picking'}
                </Button>
              )}
              {nextAction.action === 'pack' && canFulfill && (
                <Button
                  className="w-full"
                  onClick={() => action.mutate({ path: `/fulfillment/orders/${id}/pack` })}
                  loading={action.isPending}
                >
                  Pack order
                </Button>
              )}
              {nextAction.action === 'ship' && canFulfill && (
                <Button className="w-full" onClick={() => setShipOpen(true)}>
                  Ship order
                </Button>
              )}
              {nextAction.action === 'deliver' && canFulfill && (
                <Button variant="success" className="w-full" onClick={() => setDeliverOpen(true)}>
                  Mark delivered
                </Button>
              )}
              {nextAction.action === 'done' && (
                <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="size-3.5" /> This order is complete.
                </div>
              )}
              {nextAction.action === 'cancelled' && (
                <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-[11px] font-medium text-slate-600">
                  <XCircle className="size-3.5" /> Reservation released. No further action.
                </div>
              )}
            </div>
            <div className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-3 text-[10px] leading-relaxed text-slate-400">
              <Printer className="mt-0.5 size-3 shrink-0" />
              Server-side state machine enforces every transition. Invalid actions are rejected with
              a conflict, even if triggered outside this UI.
            </div>
          </SectionCard>

          <SectionCard title="Order summary">
            <div className="space-y-3">
              <SummaryRow
                icon={UserIcon}
                label="Customer"
                value={data.customer.name}
                sub={data.customer.company || data.customer.email}
              />
              <SummaryRow
                icon={Warehouse}
                label="Warehouse"
                value={data.warehouse.name}
                sub={`${data.warehouse.code} · ${data.warehouse.city}`}
              />
              <SummaryRow
                icon={Calendar}
                label="Created"
                value={formatDateTime(data.created_at)}
                sub={data.created_by_name ? `by ${data.created_by_name}` : undefined}
              />
              <SummaryRow
                icon={CreditCard}
                label="Order value"
                value={formatCurrency(data.total_amount)}
                sub={`${totalUnits} units ordered`}
              />
              <SummaryRow
                icon={Package}
                label="Fulfillment"
                value={`${pickedUnits}/${totalUnits} units picked`}
                sub={data.status === 'packed' ? 'Packed and awaiting shipment' : undefined}
              />
            </div>
            {data.notes && (
              <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5">
                <p className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                  Notes
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{data.notes}</p>
              </div>
            )}
          </SectionCard>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Fulfillment controls
            </p>
            <div className="mt-2.5 space-y-2 text-[10.5px] text-slate-500">
              <div className="flex items-center justify-between">
                <span>Reservation</span>
                <Badge
                  tone={
                    ['pending', 'confirmed', 'picking', 'packed'].includes(data.status)
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {['pending', 'confirmed', 'picking', 'packed'].includes(data.status)
                    ? 'Held'
                    : 'Released'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span>Inventory effect</span>
                <span className="font-medium text-slate-700">
                  {data.status === 'delivered' || data.status === 'shipped'
                    ? 'Deducted'
                    : data.status === 'cancelled'
                      ? 'Restored'
                      : 'Reserved only'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Shipment</span>
                <span className="font-medium text-slate-700">
                  {data.shipment ? data.shipment.carrier : 'Not created'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <CancelOrderModal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        loading={action.isPending}
        onConfirm={(reason) => action.mutate({ path: `/orders/${id}/cancel`, body: { reason } })}
      />

      <ShipOrderModal
        open={shipOpen}
        onClose={() => setShipOpen(false)}
        loading={action.isPending}
        onConfirm={(payload) =>
          action.mutate({ path: `/fulfillment/orders/${id}/ship`, body: payload })
        }
      />

      {pickOpen && (
        <PickOrderModal
          open
          order={data}
          onClose={() => setPickOpen(false)}
          onConfirm={(items, complete) =>
            action.mutate({
              path: `/fulfillment/orders/${id}/pick`,
              body: { items, complete },
            })
          }
          loading={action.isPending}
        />
      )}

      <ConfirmDialog
        open={deliverOpen}
        onClose={() => setDeliverOpen(false)}
        onConfirm={() => action.mutate({ path: `/fulfillment/orders/${id}/deliver`, body: {} })}
        loading={action.isPending}
        title="Mark order delivered?"
        description="This confirms the shipment reached the customer. The order becomes read-only and stock was already deducted at shipment."
        confirmLabel="Mark delivered"
        tone="primary"
      />
    </div>
  )
}

function SummaryRow({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof UserIcon
  label: string
  value: string
  sub?: string
}) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
      <div className="min-w-0">
        <p className="text-[9.5px] uppercase tracking-wide text-slate-400">{label}</p>
        <p className="truncate text-[11.5px] font-semibold text-slate-800">{value}</p>
        {sub && <p className="truncate text-[9.5px] text-slate-400">{sub}</p>}
      </div>
    </div>
  )
}

function getNextAction(order: Order) {
  switch (order.status) {
    case 'pending':
      return {
        action: 'confirm',
        title: 'Confirm this order',
        description: 'Reserved stock is held until confirmation.',
        hint: 'Confirmation unlocks warehouse picking and records the confirmation timestamp.',
        icon: ClipboardCheck,
      }
    case 'confirmed':
      return {
        action: 'pick',
        title: 'Pick the order',
        description: 'Stock is reserved and ready on the floor.',
        hint: 'Record picked quantities. Packing is enabled once every line is complete.',
        icon: PackageCheck,
      }
    case 'picking':
      return order.items.every((item) => item.picked_quantity === item.quantity)
        ? {
            action: 'pack',
            title: 'Pack the order',
            description: 'All lines are fully picked.',
            hint: 'Packing finalises the warehouse work and readies the order for a carrier.',
            icon: Package,
          }
        : {
            action: 'pick',
            title: 'Finish picking',
            description: 'Some order lines are still incomplete.',
            hint: 'Every line must reach its ordered quantity before packing is allowed.',
            icon: PackageCheck,
          }
    case 'packed':
      return {
        action: 'ship',
        title: 'Ship the order',
        description: 'Packed and waiting for a carrier.',
        hint: 'Shipping creates a shipment and deducts on-hand stock from the warehouse.',
        icon: Truck,
      }
    case 'shipped':
      return {
        action: 'deliver',
        title: 'Confirm delivery',
        description: 'This shipment is in transit.',
        hint: 'Marking delivered closes the order and updates fulfillment performance metrics.',
        icon: Ship,
      }
    case 'delivered':
      return {
        action: 'done',
        title: 'Order complete',
        description: 'Delivered successfully.',
        hint: 'No further fulfilment actions are available for this order.',
        icon: CheckCircle2,
      }
    case 'cancelled':
      return {
        action: 'cancelled',
        title: 'Order cancelled',
        description: 'Stock reservations were released.',
        hint: 'Cancelled orders are retained for audit and reporting.',
        icon: XCircle,
      }
    default:
      return {
        action: 'done',
        title: 'No action available',
        description: '',
        hint: '',
        icon: Circle,
      }
  }
}

function CancelOrderModal({
  open,
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
  loading: boolean
}) {
  const [reason, setReason] = useState('')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cancel order"
      description="Reserved stock will be released immediately. This cannot be undone."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Keep order
          </Button>
          <Button
            variant="danger"
            onClick={() => onConfirm(reason)}
            loading={loading}
            disabled={reason.trim().length < 3}
          >
            Cancel order
          </Button>
        </>
      }
    >
      <Field
        label="Cancellation reason"
        htmlFor="cancel-reason"
        required
        hint="Minimum 3 characters. Stored in the audit trail."
      >
        <Textarea
          id="cancel-reason"
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Customer requested cancellation…"
          autoFocus
        />
      </Field>
    </Modal>
  )
}

function ShipOrderModal({
  open,
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean
  onClose: () => void
  onConfirm: (payload: { carrier: string; tracking_number: string; notes: string }) => void
  loading: boolean
}) {
  const [carrier, setCarrier] = useState(CARRIERS[0])
  const [tracking, setTracking] = useState('')
  const [notes, setNotes] = useState('')

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ship order"
      description="Creates a shipment, deducts on-hand stock and moves the order to shipped."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm({ carrier, tracking_number: tracking, notes })}
            loading={loading}
          >
            Create shipment
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Carrier" htmlFor="ship-carrier" required>
          <Select
            id="ship-carrier"
            value={carrier}
            onChange={(event) => setCarrier(event.target.value)}
          >
            {CARRIERS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Tracking number"
          htmlFor="ship-tracking"
          hint="Optional — can be added by the carrier later."
        >
          <Input
            id="ship-tracking"
            value={tracking}
            onChange={(event) => setTracking(event.target.value)}
            placeholder="AWB / consignment number"
          />
        </Field>
        <Field label="Shipment notes" htmlFor="ship-notes">
          <Textarea
            id="ship-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Packaging or handover notes…"
          />
        </Field>
      </div>
    </Modal>
  )
}

function PickOrderModal({
  open,
  order,
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean
  order: Order
  onClose: () => void
  onConfirm: (
    items: { order_item_id: number; picked_quantity: number }[],
    complete: boolean,
  ) => void
  loading: boolean
}) {
  const [quantities, setQuantities] = useState<Record<number, string>>(() =>
    Object.fromEntries(order.items.map((item) => [item.id, String(item.picked_quantity)])),
  )
  const allComplete = useMemo(
    () => order.items.every((item) => Number(quantities[item.id] ?? 0) === item.quantity),
    [order.items, quantities],
  )
  const payload = () =>
    order.items.map((item) => ({
      order_item_id: item.id,
      picked_quantity: Math.min(item.quantity, Math.max(0, Number(quantities[item.id] || 0))),
    }))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pick order"
      description={`${order.order_number} · record picked quantities per line.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="secondary" onClick={() => onConfirm(payload(), false)} loading={loading}>
            Save progress
          </Button>
          <Button
            onClick={() => onConfirm(payload(), true)}
            loading={loading}
            disabled={!allComplete}
          >
            Complete picking & pack
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <span>Picked quantities</span>
          <button
            type="button"
            onClick={() =>
              setQuantities(
                Object.fromEntries(order.items.map((item) => [item.id, String(item.quantity)])),
              )
            }
            className="font-semibold text-brand-600 hover:underline"
          >
            Pick all
          </button>
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-3 py-2 font-semibold text-slate-500">Product</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500">Ordered</th>
                <th className="w-28 px-3 py-2 font-semibold text-slate-500">Picked</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <p className="font-medium text-slate-800">{item.product.name}</p>
                    <p className="font-mono text-[9.5px] text-slate-400">{item.product.sku}</p>
                  </td>
                  <td className="px-3 py-2 text-right font-medium text-slate-700">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min="0"
                      max={item.quantity}
                      value={quantities[item.id] ?? '0'}
                      onChange={(event) =>
                        setQuantities((current) => ({ ...current, [item.id]: event.target.value }))
                      }
                      aria-label={`Picked quantity for ${item.product.name}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!allComplete && (
          <p className="text-[10.5px] text-amber-600">
            Complete picking is only available when every line is fully picked.
          </p>
        )}
      </div>
    </Modal>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
