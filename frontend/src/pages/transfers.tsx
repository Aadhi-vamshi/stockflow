import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  MapPin,
  Package,
  Plus,
  Send,
  Trash2,
  Truck,
  Warehouse,
  XCircle,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useMemo, useState } from 'react'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import {
  EmptyState,
  ErrorState,
  Pagination,
  TableSkeleton,
  TableWrapper,
  Td,
  Th,
} from '@/components/ui/data'
import { Field, Input, SearchInput, Select, Textarea } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { TransferStatusBadge } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatDateTime, formatNumber, formatRelative, humanize } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useDashboard, useInventory, useTransfer, useTransfers, useWarehouses } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { Transfer } from '@/types'

const STEPS = ['requested', 'approved', 'in_transit', 'received'] as const

interface TransferLine {
  key: string
  product_id: string
  quantity: string
}

export function TransfersPage() {
  const { can } = useAuth()
  const canWrite = can('transfers:write')
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const transfers = useTransfers({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    status: status || undefined,
    warehouse_id: warehouseId || undefined,
  })
  const warehouses = useWarehouses({ include_inactive: false })
  const dashboard = useDashboard()

  const requested = useTransfers({ page: 1, page_size: 1, status: 'requested' })
  const approved = useTransfers({ page: 1, page_size: 1, status: 'approved' })
  const inTransit = useTransfers({ page: 1, page_size: 1, status: 'in_transit' })
  const received = useTransfers({ page: 1, page_size: 1, status: 'received' })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['transfers'] })
    void queryClient.invalidateQueries({ queryKey: ['transfer'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['movements'] })
    void queryClient.invalidateQueries({ queryKey: ['products'] })
    void queryClient.invalidateQueries({ queryKey: ['activity'] })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Stock transfers"
        description="Move inventory between warehouses with reservation-safe approval, dispatch and receipt."
        breadcrumb="Operations"
        actions={
          canWrite ? (
            <Button icon={<Plus className="size-3.5" />} onClick={() => setCreateOpen(true)}>
              New transfer
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <StatCard
          label="Requested"
          value={formatNumber(requested.data?.total ?? 0)}
          hint="awaiting approval"
          icon={Clock3}
          tone="amber"
          loading={requested.isLoading}
        />
        <StatCard
          label="Approved"
          value={formatNumber(approved.data?.total ?? 0)}
          hint="stock reserved"
          icon={CheckCircle2}
          tone="brand"
          loading={approved.isLoading}
        />
        <StatCard
          label="In transit"
          value={formatNumber(
            inTransit.data?.total ?? dashboard.data?.summary.transfers_in_transit ?? 0,
          )}
          hint="between warehouses"
          icon={Truck}
          tone="sky"
          loading={inTransit.isLoading}
        />
        <StatCard
          label="Received"
          value={formatNumber(received.data?.total ?? 0)}
          hint="completed all-time"
          icon={Package}
          tone="emerald"
          loading={received.isLoading}
        />
      </div>

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value)
              setPage(1)
            }}
            placeholder="Search transfer number or source warehouse…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            className="lg:w-40"
            aria-label="Filter by transfer status"
          >
            <option value="">All statuses</option>
            <option value="requested">Requested</option>
            <option value="approved">Approved</option>
            <option value="in_transit">In transit</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Select
            value={warehouseId}
            onChange={(event) => {
              setWarehouseId(event.target.value)
              setPage(1)
            }}
            className="lg:w-52"
            aria-label="Filter by warehouse"
          >
            <option value="">All warehouses</option>
            {warehouses.data?.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.code} · {warehouse.name}
              </option>
            ))}
          </Select>
          <span className="ml-auto hidden text-[10.5px] text-slate-400 sm:block">
            {transfers.data ? `${formatNumber(transfers.data.total)} transfers` : 'Loading…'}
          </span>
        </div>

        {transfers.isError ? (
          <ErrorState
            message={errorMessage(transfers.error)}
            onRetry={() => void transfers.refetch()}
          />
        ) : transfers.isLoading ? (
          <TableSkeleton rows={7} cols={7} />
        ) : transfers.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Transfer</Th>
                  <Th>Route</Th>
                  <Th align="right">Lines</Th>
                  <Th align="right">Units</Th>
                  <Th>Status</Th>
                  <Th>Created</Th>
                  <Th align="right"></Th>
                </tr>
              </thead>
              <tbody>
                {transfers.data.items.map((transfer) => (
                  <tr key={transfer.id} className="table-row-hover">
                    <Td>
                      <button
                        type="button"
                        onClick={() => setSelectedId(transfer.id)}
                        className="font-mono text-[11.5px] font-semibold text-brand-700 hover:underline"
                      >
                        {transfer.transfer_number}
                      </button>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-medium text-slate-700">
                          {transfer.source_warehouse.code}
                        </span>
                        <ArrowRight className="size-3 text-slate-400" />
                        <span className="font-medium text-slate-700">
                          {transfer.destination_warehouse.code}
                        </span>
                      </div>
                      <p className="text-[9.5px] text-slate-400">
                        {transfer.source_warehouse.city} → {transfer.destination_warehouse.city}
                      </p>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-medium text-slate-700">
                        {transfer.items.length}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {transfer.total_units}
                      </span>
                    </Td>
                    <Td>
                      <TransferStatusBadge status={transfer.status} />
                    </Td>
                    <Td>
                      <span className="text-[10.5px] text-slate-500">
                        {formatRelative(transfer.created_at)}
                      </span>
                    </Td>
                    <Td align="right">
                      <button
                        type="button"
                        onClick={() => setSelectedId(transfer.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium text-brand-600 hover:bg-brand-50"
                      >
                        Open <ArrowRight className="size-3" />
                      </button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
            <Pagination
              page={transfers.data.page}
              pages={transfers.data.pages}
              total={transfers.data.total}
              pageSize={transfers.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No transfers match"
            description="Create a transfer to move stock between warehouses."
            icon={<ArrowLeftRight className="size-5" />}
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                  icon={<Plus className="size-3.5" />}
                >
                  New transfer
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {createOpen && (
        <CreateTransferModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false)
            invalidate()
          }}
        />
      )}

      {selectedId !== null && (
        <TransferDetailModal
          transferId={selectedId}
          canWrite={canWrite}
          onClose={() => setSelectedId(null)}
          onChanged={invalidate}
        />
      )}
    </div>
  )
}

function CreateTransferModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const toast = useToast()
  const warehouses = useWarehouses({ include_inactive: false })
  const [sourceId, setSourceId] = useState('')
  const [destinationId, setDestinationId] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<TransferLine[]>([
    { key: crypto.randomUUID(), product_id: '', quantity: '1' },
  ])
  const [error, setError] = useState<string | null>(null)

  const stock = useInventory({
    warehouse_id: sourceId ? Number(sourceId) : undefined,
    page_size: 100,
    include_zero: false,
    sort: 'product',
  })
  const stockRows = useMemo(
    () => (stock.data?.items ?? []).filter((row) => row.quantity_available > 0),
    [stock.data],
  )

  const mutation = useMutation({
    mutationFn: () =>
      api.post<Transfer>('/transfers', {
        source_warehouse_id: Number(sourceId),
        destination_warehouse_id: Number(destinationId),
        notes,
        items: lines
          .filter((line) => line.product_id)
          .map((line) => ({
            product_id: Number(line.product_id),
            quantity: Number(line.quantity),
          })),
      }),
    onSuccess: (transfer) => {
      toast.notify(
        'Transfer requested',
        'success',
        `${transfer.transfer_number} · awaiting approval`,
      )
      onCreated()
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const updateLine = (key: string, patch: Partial<TransferLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!sourceId || !destinationId) {
      setError('Select a source and destination warehouse.')
      return
    }
    if (sourceId === destinationId) {
      setError('Source and destination warehouses must differ.')
      return
    }
    const valid = lines.filter((line) => line.product_id)
    if (!valid.length) {
      setError('Add at least one product line.')
      return
    }
    if (valid.some((line) => Number(line.quantity) <= 0)) {
      setError('Every line quantity must be greater than zero.')
      return
    }
    mutation.mutate()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New stock transfer"
      description="Approval reserves stock at the source. Dispatch removes it from on-hand, and receipt adds it to the destination."
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="transfer-form" type="submit" loading={mutation.isPending}>
            Request transfer
          </Button>
        </>
      }
    >
      <form id="transfer-form" onSubmit={submit} className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="Source warehouse"
            htmlFor="transfer-source"
            required
            hint="Stock is reserved here on approval."
          >
            <Select
              id="transfer-source"
              value={sourceId}
              onChange={(event) => {
                setSourceId(event.target.value)
                setLines([{ key: crypto.randomUUID(), product_id: '', quantity: '1' }])
              }}
              required
            >
              <option value="" disabled>
                Select source
              </option>
              {warehouses.data?.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} · {warehouse.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Destination warehouse" htmlFor="transfer-destination" required>
            <Select
              id="transfer-destination"
              value={destinationId}
              onChange={(event) => setDestinationId(event.target.value)}
              required
            >
              <option value="" disabled>
                Select destination
              </option>
              {warehouses.data
                ?.filter((warehouse) => String(warehouse.id) !== sourceId)
                .map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-800">Transfer lines</p>
              <p className="text-[10px] text-slate-500">
                {sourceId
                  ? 'Available quantity at the source warehouse is shown per product.'
                  : 'Choose a source warehouse first.'}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Plus className="size-3" />}
              disabled={!sourceId}
              onClick={() =>
                setLines((current) => [
                  ...current,
                  { key: crypto.randomUUID(), product_id: '', quantity: '1' },
                ])
              }
            >
              Add line
            </Button>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50">
                  <th className="px-3 py-2 font-semibold text-slate-500">Product</th>
                  <th className="w-28 px-3 py-2 font-semibold text-slate-500">Quantity</th>
                  <th className="w-28 px-3 py-2 text-right font-semibold text-slate-500">
                    Available
                  </th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const row = stockRows.find((item) => String(item.product_id) === line.product_id)
                  const tooMany = row ? Number(line.quantity) > row.quantity_available : false
                  return (
                    <tr key={line.key} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <Select
                          value={line.product_id}
                          onChange={(event) =>
                            updateLine(line.key, { product_id: event.target.value })
                          }
                          required
                          aria-label="Transfer line product"
                        >
                          <option value="" disabled>
                            {sourceId ? 'Select product' : 'Select a source first'}
                          </option>
                          {stockRows.map((option) => (
                            <option key={option.id} value={option.product_id}>
                              {option.product.sku} · {option.product.name} (
                              {option.quantity_available} available)
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min="1"
                          max={row?.quantity_available}
                          step="1"
                          value={line.quantity}
                          onChange={(event) =>
                            updateLine(line.key, { quantity: event.target.value })
                          }
                          required
                          aria-label="Transfer line quantity"
                        />
                        {tooMany && (
                          <p className="mt-0.5 text-[9.5px] font-medium text-rose-600">
                            Exceeds available stock
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-slate-700">
                        {row ? row.quantity_available : '—'}
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          disabled={lines.length === 1}
                          onClick={() =>
                            setLines((current) =>
                              current.length === 1
                                ? current
                                : current.filter((item) => item.key !== line.key),
                            )
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                          aria-label="Remove line"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <Field label="Notes" htmlFor="transfer-notes">
          <Textarea
            id="transfer-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Reason for transfer, transport details…"
          />
        </Field>

        <div className="flex items-start gap-2 rounded-lg bg-brand-50/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-brand-800">
          <ArrowLeftRight className="mt-0.5 size-3.5 shrink-0 text-brand-500" />
          In-transit stock is removed from the source on-hand immediately at dispatch and only
          appears at the destination once the transfer is received — never double counted.
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  )
}

function TransferDetailModal({
  transferId,
  canWrite,
  onClose,
  onChanged,
}: {
  transferId: number
  canWrite: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const transfer = useTransfer(transferId)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [confirmAction, setConfirmAction] = useState<'approve' | 'dispatch' | 'receive' | null>(
    null,
  )

  const action = useMutation({
    mutationFn: (payload: { path: string; body?: unknown }) =>
      api.post<Transfer>(payload.path, payload.body),
    onSuccess: (updated) => {
      toast.notify(
        'Transfer updated',
        'success',
        `${updated.transfer_number} · ${humanize(updated.status)}`,
      )
      setConfirmAction(null)
      setCancelOpen(false)
      setReason('')
      void queryClient.invalidateQueries({ queryKey: ['transfer', transferId] })
      onChanged()
    },
    onError: (error) => toast.notify('Transfer action failed', 'error', errorMessage(error)),
  })

  const data = transfer.data
  const stepIndex = data ? STEPS.indexOf(data.status as (typeof STEPS)[number]) : -1

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={data?.transfer_number ?? 'Stock transfer'}
        description={
          data
            ? `${data.source_warehouse.name} → ${data.destination_warehouse.name}`
            : 'Loading transfer…'
        }
        size="lg"
        footer={
          data ? (
            <>
              {canWrite && (data.status === 'requested' || data.status === 'approved') && (
                <Button variant="secondary" onClick={() => setCancelOpen(true)}>
                  Cancel transfer
                </Button>
              )}
              {canWrite && data.status === 'requested' && (
                <Button
                  onClick={() => setConfirmAction('approve')}
                  icon={<Check className="size-3.5" />}
                >
                  Approve transfer
                </Button>
              )}
              {canWrite && data.status === 'approved' && (
                <Button
                  onClick={() => setConfirmAction('dispatch')}
                  icon={<Send className="size-3.5" />}
                >
                  Dispatch stock
                </Button>
              )}
              {canWrite && data.status === 'in_transit' && (
                <Button
                  variant="success"
                  onClick={() => setConfirmAction('receive')}
                  icon={<Package className="size-3.5" />}
                >
                  Receive transfer
                </Button>
              )}
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            </>
          ) : undefined
        }
      >
        {transfer.isError ? (
          <ErrorState
            message={errorMessage(transfer.error)}
            onRetry={() => void transfer.refetch()}
          />
        ) : !data ? (
          <TableSkeleton rows={5} cols={3} />
        ) : (
          <div className="space-y-5">
            {data.status === 'cancelled' ? (
              <div className="flex items-center gap-3 rounded-lg border border-rose-100 bg-rose-50/70 px-4 py-3">
                <XCircle className="size-5 text-rose-500" />
                <div>
                  <p className="text-xs font-semibold text-rose-800">Transfer cancelled</p>
                  <p className="text-[10.5px] text-rose-600">
                    {data.cancel_reason || 'No reason recorded'} ·{' '}
                    {formatDateTime(data.cancelled_at)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center">
                {STEPS.map((step, index) => {
                  const completed = index < stepIndex
                  const active = index === stepIndex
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
                      {index < STEPS.length - 1 && (
                        <div className="mx-2 mb-4 h-0.5 flex-1 rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              index < stepIndex ? 'bg-emerald-400' : 'bg-transparent'
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5">
              <div>
                <p className="text-[9px] uppercase tracking-wide text-slate-400">Source</p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
                  {data.source_warehouse.code}
                </p>
                <p className="text-[9.5px] text-slate-400">{data.source_warehouse.city}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wide text-slate-400">Destination</p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
                  {data.destination_warehouse.code}
                </p>
                <p className="text-[9.5px] text-slate-400">{data.destination_warehouse.city}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wide text-slate-400">Units</p>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-800">
                  {data.total_units}
                </p>
                <p className="text-[9.5px] text-slate-400">{data.items.length} lines</p>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="px-3 py-2 font-semibold text-slate-500">Product</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-500">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-800">{item.product.name}</p>
                        <p className="font-mono text-[9.5px] text-slate-400">{item.product.sku}</p>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">
                        {item.quantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.notes && (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5">
                <p className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
                  Notes
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{data.notes}</p>
              </div>
            )}

            <div className="space-y-2 text-[10.5px]">
              <TimelineRow label="Requested" value={formatDateTime(data.created_at)} done />
              <TimelineRow
                label="Approved"
                value={data.approved_at ? formatDateTime(data.approved_at) : 'Pending approval'}
                done={Boolean(data.approved_at)}
              />
              <TimelineRow
                label="Dispatched"
                value={data.dispatched_at ? formatDateTime(data.dispatched_at) : 'Not dispatched'}
                done={Boolean(data.dispatched_at)}
              />
              <TimelineRow
                label="Received"
                value={data.received_at ? formatDateTime(data.received_at) : 'Not received'}
                done={Boolean(data.received_at)}
              />
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[10px] leading-relaxed text-slate-500">
              <MapPin className="mt-0.5 size-3 shrink-0" />
              Approval reserves stock at the source. Dispatch removes it from source on-hand;
              receipt adds it to the destination. Cancelling an approved transfer releases the
              reservation.
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel transfer"
        description="An approved transfer releases its source reservation when cancelled."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCancelOpen(false)}
              disabled={action.isPending}
            >
              Keep transfer
            </Button>
            <Button
              variant="danger"
              loading={action.isPending}
              disabled={reason.trim().length < 3}
              onClick={() =>
                action.mutate({
                  path: `/transfers/${transferId}/cancel`,
                  body: { reason: reason.trim() },
                })
              }
            >
              Cancel transfer
            </Button>
          </>
        }
      >
        <Field
          label="Cancellation reason"
          htmlFor="transfer-cancel"
          required
          hint="Minimum 3 characters."
        >
          <Textarea
            id="transfer-cancel"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Shipment no longer required…"
            autoFocus
          />
        </Field>
      </Modal>

      <Modal
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction === 'approve'
            ? 'Approve transfer?'
            : confirmAction === 'dispatch'
              ? 'Dispatch transfer?'
              : 'Receive transfer?'
        }
        description={
          confirmAction === 'approve'
            ? `Reserve ${data?.total_units ?? 0} units at ${data?.source_warehouse.code ?? 'the source'} for this transfer.`
            : confirmAction === 'dispatch'
              ? `Remove stock from ${data?.source_warehouse.code ?? 'the source'} and mark the transfer in transit.`
              : `Add stock to ${data?.destination_warehouse.code ?? 'the destination'} and complete the transfer.`
        }
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setConfirmAction(null)}
              disabled={action.isPending}
            >
              Cancel
            </Button>
            <Button
              loading={action.isPending}
              onClick={() =>
                confirmAction &&
                action.mutate({
                  path: `/transfers/${transferId}/${confirmAction}`,
                })
              }
            >
              {confirmAction === 'approve'
                ? 'Approve transfer'
                : confirmAction === 'dispatch'
                  ? 'Dispatch'
                  : 'Receive'}
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
          <Warehouse className="size-4 text-slate-400" />
          {data?.transfer_number} · {data?.items.length ?? 0} lines · {data?.total_units ?? 0} units
        </div>
      </Modal>
    </>
  )
}

function TimelineRow({ label, value, done }: { label: string; value: string; done: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      {done ? (
        <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
      ) : (
        <Circle className="size-3.5 shrink-0 text-slate-300" />
      )}
      <span className="w-20 font-medium text-slate-600">{label}</span>
      <span className={done ? 'text-slate-700' : 'text-slate-400'}>{value}</span>
    </div>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
