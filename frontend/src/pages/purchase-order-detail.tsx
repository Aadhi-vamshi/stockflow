import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Factory,
  PackageCheck,
  Send,
  Truck,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { PageHeader, SectionCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, ErrorState, Skeleton } from '@/components/ui/data'
import { Field, Input, Textarea } from '@/components/ui/input'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { PoStatusBadge, ProgressBar } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency, formatDate, formatDateTime, formatNumber, humanize } from '@/lib/format'
import { usePurchaseOrder } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { PurchaseOrder, PurchaseOrderStatus } from '@/types'

const PO_STEPS: PurchaseOrderStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'partially_received',
  'received',
]

export function PurchaseOrderDetailPage() {
  const { poId } = useParams({ strict: false }) as { poId: string }
  const id = Number(poId)
  const { can } = useAuth()
  const canWrite = can('purchases:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const order = usePurchaseOrder(Number.isFinite(id) ? id : null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [approveOpen, setApproveOpen] = useState(false)

  const action = useMutation({
    mutationFn: (payload: { path: string; body?: unknown }) =>
      api.post<PurchaseOrder>(payload.path, payload.body),
    onSuccess: (updated) => {
      toast.notify('Purchase order updated', 'success', updated.po_number)
      setCancelOpen(false)
      setReceiveOpen(false)
      setApproveOpen(false)
      invalidate()
    },
    onError: (error) => toast.notify('Purchase order action failed', 'error', errorMessage(error)),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['purchase-order', id] })
    void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['movements'] })
    void queryClient.invalidateQueries({ queryKey: ['products'] })
    void queryClient.invalidateQueries({ queryKey: ['activity'] })
  }

  if (order.isError) {
    return (
      <div className="space-y-5">
        <PageHeader title="Purchase order" breadcrumb="Procurement" />
        <SectionCard>
          <ErrorState message={errorMessage(order.error)} onRetry={() => void order.refetch()} />
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" onClick={() => void navigate({ to: '/purchase-orders' })}>
              Back to purchase orders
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
  const ordered = data.items.reduce((sum, item) => sum + item.quantity_ordered, 0)
  const received = data.items.reduce((sum, item) => sum + item.quantity_received, 0)
  const outcome = data.status === 'received' ? 3 : data.status === 'partially_received' ? 3 : 2
  const currentStep = PO_STEPS.indexOf(data.status)
  const isClosed = data.status === 'received' || data.status === 'cancelled'

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to="/purchase-orders"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
        >
          <ArrowLeft className="size-3" /> Purchase orders
        </Link>
        <span className="text-[11px] text-slate-400">/</span>
        <span className="font-mono text-[11px] font-semibold text-slate-600">{data.po_number}</span>
      </div>

      <PageHeader
        title={data.po_number}
        description={`${data.supplier.name} · ${data.warehouse.code} · ${formatCurrency(data.total_amount)}`}
        breadcrumb="Purchase order"
        actions={
          <>
            <PoStatusBadge status={data.status} />
            {canWrite && data.status === 'draft' && (
              <Button
                icon={<Send className="size-3.5" />}
                loading={action.isPending}
                onClick={() => action.mutate({ path: `/purchase-orders/${id}/submit` })}
              >
                Submit for approval
              </Button>
            )}
            {canWrite && data.status === 'pending_approval' && (
              <Button
                icon={<ClipboardCheck className="size-3.5" />}
                onClick={() => setApproveOpen(true)}
              >
                Approve order
              </Button>
            )}
            {canWrite && (data.status === 'approved' || data.status === 'partially_received') && (
              <Button
                icon={<PackageCheck className="size-3.5" />}
                onClick={() => setReceiveOpen(true)}
              >
                Receive stock
              </Button>
            )}
            {canWrite && ['draft', 'pending_approval', 'approved'].includes(data.status) && (
              <Button
                variant="secondary"
                icon={<XCircle className="size-3.5" />}
                onClick={() => setCancelOpen(true)}
              >
                Cancel
              </Button>
            )}
          </>
        }
      />

      <SectionCard padded={false}>
        <div className="px-5 py-4">
          {data.status === 'cancelled' ? (
            <div className="flex items-center gap-3 rounded-lg border border-rose-100 bg-rose-50/70 px-4 py-3">
              <XCircle className="size-5 text-rose-500" />
              <div>
                <p className="text-xs font-semibold text-rose-800">Purchase order cancelled</p>
                <p className="text-[10.5px] text-rose-600">
                  {formatDateTime(data.cancelled_at)} · no stock will be received.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center">
              {PO_STEPS.map((step, index) => {
                const completed = index < currentStep || data.status === 'received'
                const active = index === currentStep && data.status !== 'received'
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
                        {humanize(step)}
                      </span>
                    </div>
                    {index < PO_STEPS.length - 1 && (
                      <div className="mx-2 mb-4 h-0.5 flex-1 rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${
                            index < outcome && data.status !== 'cancelled'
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
            description={`${data.items.length} lines · ${formatNumber(ordered)} units ordered`}
            padded={false}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left">
                <thead>
                  <tr>
                    {['Product', 'Ordered', 'Received', 'Unit cost', 'Line total'].map(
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
                  {data.items.map((item) => {
                    const remaining = item.quantity_ordered - item.quantity_received
                    return (
                      <tr key={item.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-3">
                          <p className="text-[12.5px] font-semibold text-slate-800">
                            {item.product.name}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{item.product.sku}</p>
                          {remaining > 0 && data.status !== 'cancelled' && (
                            <p className="mt-0.5 text-[9.5px] text-amber-600">
                              {remaining} outstanding
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-medium text-slate-700">
                          {formatNumber(item.quantity_ordered)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`text-xs font-semibold ${
                              item.quantity_received >= item.quantity_ordered
                                ? 'text-emerald-600'
                                : item.quantity_received > 0
                                  ? 'text-amber-600'
                                  : 'text-slate-400'
                            }`}
                          >
                            {formatNumber(item.quantity_received)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-slate-600">
                          {formatCurrency(item.unit_cost)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-semibold text-slate-900">
                          {formatCurrency(item.line_total)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="ml-auto max-w-xs space-y-1.5 border-t border-slate-100 px-5 py-4 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-medium text-slate-800">{formatCurrency(data.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tax</span>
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

          <SectionCard
            title="Receiving progress"
            description={`${received} of ${ordered} units received`}
          >
            <div className="space-y-3">
              {data.items.map((item) => (
                <div key={item.id}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700">{item.product.name}</span>
                    <span className="text-slate-500">
                      {item.quantity_received}/{item.quantity_ordered}
                    </span>
                  </div>
                  <ProgressBar
                    value={item.quantity_received}
                    max={item.quantity_ordered}
                    tone={item.quantity_received >= item.quantity_ordered ? 'emerald' : 'brand'}
                  />
                </div>
              ))}
            </div>
            {data.status === 'partially_received' && (
              <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2.5 text-[10.5px] text-amber-700">
                This order is partially received. Receive the outstanding balance to close it —
                partially received orders cannot be cancelled.
              </div>
            )}
            {data.status === 'draft' && (
              <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-[10.5px] text-slate-600">
                Submit this draft for approval. Approval unlocks receiving against the destination
                warehouse.
              </div>
            )}
          </SectionCard>

          {data.notes && (
            <SectionCard title="Notes" description="Internal procurement notes">
              <p className="text-xs leading-relaxed text-slate-600">{data.notes}</p>
            </SectionCard>
          )}
        </div>

        <div className="space-y-4">
          <SectionCard title="Supplier" description={data.supplier.code}>
            <div className="flex items-start gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <Factory className="size-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-800">
                  {data.supplier.name}
                </p>
                <p className="text-[10px] text-slate-400">Approved procurement partner</p>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Order summary">
            <div className="space-y-3">
              <SummaryRow
                icon={Building2}
                label="Receiving warehouse"
                value={data.warehouse.name}
                sub={`${data.warehouse.code} · ${data.warehouse.city}`}
              />
              <SummaryRow
                icon={Calendar}
                label="Order date"
                value={formatDate(data.order_date)}
                sub={
                  data.expected_date
                    ? `Expected ${formatDate(data.expected_date)}`
                    : 'No expected date'
                }
              />
              <SummaryRow
                icon={ClipboardList}
                label="Created"
                value={formatDateTime(data.created_at)}
                sub={data.created_by_name ? `by ${data.created_by_name}` : undefined}
              />
              <SummaryRow
                icon={Truck}
                label="Receiving status"
                value={`${received}/${ordered} units`}
                sub={
                  data.status === 'received'
                    ? `Completed ${formatDate(data.completed_at)}`
                    : data.status === 'partially_received'
                      ? 'Balance outstanding'
                      : undefined
                }
              />
            </div>
          </SectionCard>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Procurement controls
            </p>
            <div className="mt-2.5 space-y-2 text-[10.5px] text-slate-500">
              <div className="flex items-center justify-between">
                <span>Approval</span>
                <Badge tone={data.approved_at ? 'success' : 'neutral'}>
                  {data.approved_at ? 'Approved' : 'Not approved'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span>Inventory effect</span>
                <span className="font-medium text-slate-700">
                  {received > 0 ? `${received} units received` : 'None yet'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Order state</span>
                <span className="font-medium text-slate-700">{isClosed ? 'Closed' : 'Open'}</span>
              </div>
            </div>
            <p className="mt-3 border-t border-slate-100 pt-3 text-[10px] leading-relaxed text-slate-400">
              Receiving writes stock receipts to the destination warehouse and increments the
              immutable movement ledger.
            </p>
          </div>
        </div>
      </div>

      <ReceiveModal
        open={receiveOpen}
        order={data}
        loading={action.isPending}
        onClose={() => setReceiveOpen(false)}
        onConfirm={(items, notes) =>
          action.mutate({ path: `/purchase-orders/${id}/receive`, body: { items, notes } })
        }
      />

      <ConfirmDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onConfirm={() => action.mutate({ path: `/purchase-orders/${id}/approve` })}
        loading={action.isPending}
        title="Approve purchase order?"
        description={`Approve ${data.po_number} for ${data.supplier.name}? Approval lets warehouse staff receive stock against this order.`}
        confirmLabel="Approve order"
        tone="primary"
      />

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => action.mutate({ path: `/purchase-orders/${id}/cancel` })}
        loading={action.isPending}
        title="Cancel purchase order?"
        description={`Cancel ${data.po_number}? No stock has been reserved, so this only closes the order. This cannot be undone.`}
        confirmLabel="Cancel order"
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
  icon: typeof Building2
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

function ReceiveModal({
  open,
  order,
  loading,
  onClose,
  onConfirm,
}: {
  open: boolean
  order: PurchaseOrder
  loading: boolean
  onClose: () => void
  onConfirm: (items: { item_id: number; quantity: number }[], notes: string) => void
}) {
  const [quantities, setQuantities] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      order.items.map((item) => [item.id, String(item.quantity_ordered - item.quantity_received)]),
    ),
  )
  const [notes, setNotes] = useState('')

  const lines = order.items.filter((item) => item.quantity_ordered > item.quantity_received)
  const payload = lines
    .map((item) => ({
      item_id: item.id,
      quantity: Math.min(
        item.quantity_ordered - item.quantity_received,
        Math.max(0, Number(quantities[item.id] || 0)),
      ),
    }))
    .filter((item) => item.quantity > 0)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Receive stock"
      description={`${order.po_number} · quantities are added to ${order.warehouse.code}.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm(payload, notes)}
            loading={loading}
            disabled={payload.length === 0}
          >
            Confirm receipt
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <span>Outstanding quantities</span>
          <button
            type="button"
            onClick={() =>
              setQuantities(
                Object.fromEntries(
                  order.items.map((item) => [
                    item.id,
                    String(item.quantity_ordered - item.quantity_received),
                  ]),
                ),
              )
            }
            className="font-semibold text-brand-600 hover:underline"
          >
            Receive all
          </button>
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-3 py-2 font-semibold text-slate-500">Product</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500">Outstanding</th>
                <th className="w-28 px-3 py-2 font-semibold text-slate-500">Receiving</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((item) => {
                const outstanding = item.quantity_ordered - item.quantity_received
                return (
                  <tr key={item.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-800">{item.product.name}</p>
                      <p className="font-mono text-[9.5px] text-slate-400">{item.product.sku}</p>
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-slate-700">
                      {outstanding}
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        min="0"
                        max={outstanding}
                        value={quantities[item.id] ?? '0'}
                        onChange={(event) =>
                          setQuantities((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }))
                        }
                        aria-label={`Quantity to receive for ${item.product.name}`}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Field label="Receiving notes" htmlFor="receive-notes">
          <Textarea
            id="receive-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Goods received note, damage remarks…"
          />
        </Field>
        {payload.length === 0 && (
          <p className="text-[10.5px] text-amber-600">
            Enter at least one quantity greater than zero.
          </p>
        )}
        {payload.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[10.5px] text-emerald-700">
            <CheckCircle2 className="size-3.5" />
            {payload.reduce((sum, item) => sum + item.quantity, 0)} units will be added to{' '}
            {order.warehouse.code}.
          </div>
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
