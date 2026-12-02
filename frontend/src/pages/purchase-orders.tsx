import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Plus,
  ReceiptText,
  Trash2,
  Truck,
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
import { PoStatusBadge } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency, formatDate, formatNumber, todayIso } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import {
  useDashboard,
  useProducts,
  usePurchaseOrders,
  useSuppliers,
  useWarehouses,
} from '@/lib/queries'
import { useToast } from '@/lib/toast'

interface PoLine {
  key: string
  product_id: string
  quantity: string
  unit_cost: string
}

export function PurchaseOrdersPage() {
  const { can } = useAuth()
  const canWrite = can('purchases:write')
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const debouncedSearch = useDebouncedValue(search)

  const orders = usePurchaseOrders({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    status: status || undefined,
    supplier_id: supplierId || undefined,
    warehouse_id: warehouseId || undefined,
  })
  const suppliers = useSuppliers({ page_size: 100, is_active: true })
  const warehouses = useWarehouses()
  const dashboard = useDashboard()
  const summary = dashboard.data?.summary

  const pageValue = orders.data?.items.reduce((sum, po) => sum + po.total_amount, 0) ?? 0
  const pending = orders.data?.items.filter((po) => po.status === 'pending_approval').length ?? 0

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase orders"
        description="Raise, approve and receive supplier orders — receipts land directly in inventory."
        breadcrumb="Procurement"
        actions={
          canWrite ? (
            <Button icon={<Plus className="size-3.5" />} onClick={() => setCreateOpen(true)}>
              New purchase order
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open purchase orders"
          value={formatNumber(summary?.open_purchase_orders ?? 0)}
          hint="draft through partially received"
          icon={ClipboardList}
          tone="brand"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Pending approval"
          value={formatNumber(pending)}
          hint="on this page"
          icon={CalendarClock}
          tone="amber"
          loading={orders.isLoading}
        />
        <StatCard
          label="Page order value"
          value={formatCurrency(pageValue)}
          hint="sum of visible orders"
          icon={ReceiptText}
          tone="emerald"
          loading={orders.isLoading}
        />
        <StatCard
          label="Suppliers"
          value={formatNumber(suppliers.data?.total ?? 0)}
          hint="active vendors"
          icon={Truck}
          tone="sky"
          loading={suppliers.isLoading}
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
            placeholder="Search PO number or supplier…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            className="lg:w-44"
            aria-label="Filter purchase order status"
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_approval">Pending approval</option>
            <option value="approved">Approved</option>
            <option value="partially_received">Partially received</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Select
            value={supplierId}
            onChange={(event) => {
              setSupplierId(event.target.value)
              setPage(1)
            }}
            className="lg:w-48"
            aria-label="Filter by supplier"
          >
            <option value="">All suppliers</option>
            {suppliers.data?.items.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </Select>
          <Select
            value={warehouseId}
            onChange={(event) => {
              setWarehouseId(event.target.value)
              setPage(1)
            }}
            className="lg:w-44"
            aria-label="Filter by warehouse"
          >
            <option value="">All warehouses</option>
            {warehouses.data?.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.code}
              </option>
            ))}
          </Select>
          <span className="ml-auto hidden text-[10.5px] text-slate-400 sm:block">
            {orders.data ? `${orders.data.total} purchase orders` : 'Loading…'}
          </span>
        </div>

        {orders.isError ? (
          <ErrorState message={errorMessage(orders.error)} onRetry={() => void orders.refetch()} />
        ) : orders.isLoading ? (
          <TableSkeleton rows={7} cols={7} />
        ) : orders.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Purchase order</Th>
                  <Th>Supplier</Th>
                  <Th>Warehouse</Th>
                  <Th>Expected</Th>
                  <Th align="right">Progress</Th>
                  <Th align="right">Total</Th>
                  <Th>Status</Th>
                  <Th align="right"></Th>
                </tr>
              </thead>
              <tbody>
                {orders.data.items.map((po) => {
                  const ordered = po.items.reduce((sum, item) => sum + item.quantity_ordered, 0)
                  const received = po.items.reduce((sum, item) => sum + item.quantity_received, 0)
                  return (
                    <tr key={po.id} className="table-row-hover">
                      <Td>
                        <Link
                          to="/purchase-orders/$poId"
                          params={{ poId: String(po.id) }}
                          className="font-mono text-[11.5px] font-semibold text-brand-700 hover:underline"
                        >
                          {po.po_number}
                        </Link>
                        <p className="text-[9.5px] text-slate-400">{formatDate(po.order_date)}</p>
                      </Td>
                      <Td>
                        <p className="text-[12px] font-medium text-slate-800">{po.supplier.name}</p>
                        <p className="font-mono text-[9.5px] text-slate-400">{po.supplier.code}</p>
                      </Td>
                      <Td>
                        <span className="text-xs text-slate-600">{po.warehouse.code}</span>
                      </Td>
                      <Td>
                        <span className="text-[10.5px] text-slate-500">
                          {po.expected_date ? formatDate(po.expected_date) : '—'}
                        </span>
                      </Td>
                      <Td align="right">
                        <p className="text-[10.5px] font-medium text-slate-700">
                          {received}/{ordered} units
                        </p>
                        <div className="ml-auto mt-1 h-1 w-16 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{
                              width: `${ordered ? Math.min(100, (received / ordered) * 100) : 0}%`,
                            }}
                          />
                        </div>
                      </Td>
                      <Td align="right">
                        <span className="text-xs font-semibold text-slate-900">
                          {formatCurrency(po.total_amount)}
                        </span>
                      </Td>
                      <Td>
                        <PoStatusBadge status={po.status} />
                      </Td>
                      <Td align="right">
                        <Link
                          to="/purchase-orders/$poId"
                          params={{ poId: String(po.id) }}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium text-brand-600 hover:bg-brand-50"
                        >
                          Open <ArrowRight className="size-3" />
                        </Link>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </TableWrapper>
            <Pagination
              page={orders.data.page}
              pages={orders.data.pages}
              total={orders.data.total}
              pageSize={orders.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No purchase orders match"
            description="Clear filters or raise a new purchase order for replenishment."
            icon={<ClipboardList className="size-5" />}
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                  icon={<Plus className="size-3.5" />}
                >
                  New purchase order
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {createOpen && (
        <CreatePurchaseOrderModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false)
            void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          }}
        />
      )}
    </div>
  )
}

function CreatePurchaseOrderModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const suppliers = useSuppliers({ page_size: 100, is_active: true })
  const warehouses = useWarehouses({ include_inactive: false })
  const products = useProducts({ page_size: 100, status: 'active', sort: 'name' })
  const [supplierId, setSupplierId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [orderDate, setOrderDate] = useState(todayIso())
  const [expectedDate, setExpectedDate] = useState('')
  const [taxRate, setTaxRate] = useState('18')
  const [shippingFee, setShippingFee] = useState('0')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<PoLine[]>([
    { key: crypto.randomUUID(), product_id: '', quantity: '10', unit_cost: '' },
  ])
  const [error, setError] = useState<string | null>(null)

  const productById = useMemo(
    () => new Map((products.data?.items ?? []).map((product) => [product.id, product])),
    [products.data],
  )

  const totals = useMemo(() => {
    let subtotal = 0
    for (const line of lines) {
      subtotal += Number(line.quantity || 0) * Number(line.unit_cost || 0)
    }
    const tax = (subtotal * Number(taxRate || 0)) / 100
    return { subtotal, tax, total: subtotal + tax + Number(shippingFee || 0) }
  }, [lines, taxRate, shippingFee])

  const mutation = useMutation({
    mutationFn: () =>
      api.post<{ id: number; po_number: string }>('/purchase-orders', {
        supplier_id: Number(supplierId),
        warehouse_id: Number(warehouseId),
        order_date: orderDate,
        expected_date: expectedDate || null,
        tax_rate: Number(taxRate || 0),
        shipping_fee: Number(shippingFee || 0),
        notes,
        items: lines
          .filter((line) => line.product_id)
          .map((line) => ({
            product_id: Number(line.product_id),
            quantity_ordered: Number(line.quantity),
            unit_cost: Number(line.unit_cost || 0),
          })),
      }),
    onSuccess: (po) => {
      toast.notify('Purchase order created', 'success', po.po_number)
      onCreated()
      void navigate({ to: '/purchase-orders/$poId', params: { poId: String(po.id) } })
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!supplierId || !warehouseId) {
      setError('Select a supplier and receiving warehouse.')
      return
    }
    if (!lines.some((line) => line.product_id)) {
      setError('Add at least one product line.')
      return
    }
    mutation.mutate()
  }

  const updateLine = (key: string, patch: Partial<PoLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New purchase order"
      description="Purchase orders start as drafts and require approval before receiving."
      size="xl"
      footer={
        <>
          <div className="mr-auto hidden text-[11px] text-slate-500 sm:block">
            Total{' '}
            <span className="font-semibold text-slate-900">{formatCurrency(totals.total)}</span>
          </div>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="po-form" type="submit" loading={mutation.isPending}>
            Create draft
          </Button>
        </>
      }
    >
      <form id="po-form" onSubmit={submit} className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Supplier" htmlFor="po-supplier" required>
            <Select
              id="po-supplier"
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
              required
            >
              <option value="" disabled>
                Select supplier
              </option>
              {suppliers.data?.items.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name} · {supplier.payment_terms}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Receiving warehouse" htmlFor="po-warehouse" required>
            <Select
              id="po-warehouse"
              value={warehouseId}
              onChange={(event) => setWarehouseId(event.target.value)}
              required
            >
              <option value="" disabled>
                Select warehouse
              </option>
              {warehouses.data?.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} · {warehouse.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Field label="Order date" htmlFor="po-date" required>
            <Input
              id="po-date"
              type="date"
              value={orderDate}
              onChange={(event) => setOrderDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Expected date" htmlFor="po-expected">
            <Input
              id="po-expected"
              type="date"
              value={expectedDate}
              onChange={(event) => setExpectedDate(event.target.value)}
            />
          </Field>
          <Field label="Tax rate (%)" htmlFor="po-tax">
            <Input
              id="po-tax"
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
            />
          </Field>
          <Field label="Shipping fee (₹)" htmlFor="po-shipping">
            <Input
              id="po-shipping"
              type="number"
              min="0"
              step="0.01"
              value={shippingFee}
              onChange={(event) => setShippingFee(event.target.value)}
            />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-800">Order lines</p>
              <p className="text-[10px] text-slate-500">
                Unit cost defaults to the product cost price.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Plus className="size-3" />}
              onClick={() =>
                setLines((current) => [
                  ...current,
                  { key: crypto.randomUUID(), product_id: '', quantity: '10', unit_cost: '' },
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
                  <th className="w-24 px-3 py-2 font-semibold text-slate-500">Qty</th>
                  <th className="w-32 px-3 py-2 font-semibold text-slate-500">Unit cost</th>
                  <th className="w-28 px-3 py-2 text-right font-semibold text-slate-500">
                    Line total
                  </th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  return (
                    <tr key={line.key} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <Select
                          value={line.product_id}
                          onChange={(event) => {
                            const chosen = productById.get(Number(event.target.value))
                            updateLine(line.key, {
                              product_id: event.target.value,
                              unit_cost: chosen ? String(chosen.cost_price) : line.unit_cost,
                            })
                          }}
                          required
                          aria-label="Purchase order line product"
                        >
                          <option value="" disabled>
                            Select product
                          </option>
                          {products.data?.items.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.sku} · {option.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min="1"
                          step="1"
                          value={line.quantity}
                          onChange={(event) =>
                            updateLine(line.key, { quantity: event.target.value })
                          }
                          required
                          aria-label="Purchase order line quantity"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unit_cost}
                          onChange={(event) =>
                            updateLine(line.key, { unit_cost: event.target.value })
                          }
                          required
                          aria-label="Purchase order line unit cost"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-800">
                        {formatCurrency(Number(line.quantity || 0) * Number(line.unit_cost || 0))}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Notes" htmlFor="po-notes">
            <Textarea
              id="po-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Delivery instructions, quote reference…"
            />
          </Field>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-medium text-slate-800">
                  {formatCurrency(totals.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tax ({taxRate || 0}%)</span>
                <span className="font-medium text-slate-800">{formatCurrency(totals.tax)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Shipping</span>
                <span className="font-medium text-slate-800">
                  {formatCurrency(Number(shippingFee || 0))}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-semibold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>
          </div>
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

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
