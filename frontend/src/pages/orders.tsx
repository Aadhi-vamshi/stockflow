import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  CircleDollarSign,
  ClipboardCheck,
  PackageCheck,
  Plus,
  ShoppingCart,
  Trash2,
  Truck,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useMemo, useState } from 'react'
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
import { OrderStatusBadge } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency, formatDate, formatNumber, formatRelative } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import {
  useCustomers,
  useDashboard,
  useInventory,
  useOrders,
  useProducts,
  useWarehouses,
} from '@/lib/queries'
import { useToast } from '@/lib/toast'

interface LineItem {
  key: string
  product_id: string
  quantity: string
}

export function OrdersPage() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [days, setDays] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const debouncedSearch = useDebouncedValue(search)

  const orders = useOrders({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    status: status || undefined,
    warehouse_id: warehouseId || undefined,
    days: days || undefined,
  })
  const warehouses = useWarehouses()
  const dashboard = useDashboard()
  const summary = dashboard.data?.summary

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales orders"
        description="Create, confirm and track customer orders from reservation through delivery."
        breadcrumb="Operations"
        actions={
          can('orders:write') ? (
            <Button icon={<Plus className="size-3.5" />} onClick={() => setCreateOpen(true)}>
              New order
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Open orders"
          value={formatNumber(summary?.pending_orders ?? 0)}
          hint="awaiting confirmation"
          icon={ShoppingCart}
          tone="amber"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Ready to fulfill"
          value={formatNumber(summary?.confirmed_orders ?? 0)}
          hint="confirmed and reserved"
          icon={ClipboardCheck}
          tone="sky"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="In warehouse"
          value={formatNumber((summary?.picking_orders ?? 0) + (summary?.packed_orders ?? 0))}
          hint="picking or packed"
          icon={PackageCheck}
          tone="brand"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Revenue · 30 days"
          value={formatCurrency(summary?.revenue_30d ?? 0)}
          hint={`${summary?.orders_30d ?? 0} orders`}
          icon={CircleDollarSign}
          tone="emerald"
          loading={dashboard.isLoading}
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
            placeholder="Search order, customer or email…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            className="lg:w-40"
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="picking">Picking</option>
            <option value="packed">Packed</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <Select
            value={warehouseId}
            onChange={(event) => {
              setWarehouseId(event.target.value)
              setPage(1)
            }}
            className="lg:w-48"
            aria-label="Filter by warehouse"
          >
            <option value="">All warehouses</option>
            {warehouses.data?.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.code} · {warehouse.name}
              </option>
            ))}
          </Select>
          <Select
            value={days}
            onChange={(event) => {
              setDays(event.target.value)
              setPage(1)
            }}
            className="lg:w-36"
            aria-label="Filter by age"
          >
            <option value="">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </Select>
          <span className="ml-auto hidden text-[10.5px] text-slate-400 sm:block">
            {orders.data ? `${formatNumber(orders.data.total)} orders` : 'Loading…'}
          </span>
        </div>

        {orders.isError ? (
          <ErrorState message={errorMessage(orders.error)} onRetry={() => void orders.refetch()} />
        ) : orders.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : orders.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th>Customer</Th>
                  <Th>Warehouse</Th>
                  <Th align="right">Items</Th>
                  <Th align="right">Total</Th>
                  <Th>Status</Th>
                  <Th>Created</Th>
                  <Th align="right"></Th>
                </tr>
              </thead>
              <tbody>
                {orders.data.items.map((order) => (
                  <tr key={order.id} className="table-row-hover">
                    <Td>
                      <Link
                        to="/orders/$orderId"
                        params={{ orderId: String(order.id) }}
                        className="font-mono text-[11.5px] font-semibold text-brand-700 hover:underline"
                      >
                        {order.order_number}
                      </Link>
                    </Td>
                    <Td>
                      <p className="text-[12.5px] font-medium text-slate-800">
                        {order.customer.name}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {order.customer.company || order.customer.email}
                      </p>
                    </Td>
                    <Td>
                      <p className="text-xs font-medium text-slate-700">{order.warehouse.code}</p>
                      <p className="text-[10px] text-slate-400">{order.warehouse.city}</p>
                    </Td>
                    <Td align="right">
                      <p className="text-xs font-medium text-slate-700">{order.item_count} lines</p>
                      <p className="text-[10px] text-slate-400">{order.total_units} units</p>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatCurrency(order.total_amount)}
                      </span>
                    </Td>
                    <Td>
                      <OrderStatusBadge status={order.status} />
                    </Td>
                    <Td>
                      <p className="text-[11px] font-medium text-slate-600">
                        {formatRelative(order.created_at)}
                      </p>
                      <p className="text-[9.5px] text-slate-400">{formatDate(order.created_at)}</p>
                    </Td>
                    <Td align="right">
                      <Link
                        to="/orders/$orderId"
                        params={{ orderId: String(order.id) }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium text-brand-600 hover:bg-brand-50"
                      >
                        Open <ArrowRight className="size-3" />
                      </Link>
                    </Td>
                  </tr>
                ))}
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
            title="No orders match"
            description="Clear filters or create a new sales order to get started."
            icon={<ShoppingCart className="size-5" />}
            action={
              can('orders:write') ? (
                <Button
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                  icon={<Plus className="size-3.5" />}
                >
                  New order
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {createOpen && (
        <CreateOrderModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(orderId) => {
            setCreateOpen(false)
            void queryClient.invalidateQueries({ queryKey: ['orders'] })
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
            void queryClient.invalidateQueries({ queryKey: ['inventory'] })
            void queryClient.invalidateQueries({ queryKey: ['movements'] })
            void navigate({ to: '/orders/$orderId', params: { orderId: String(orderId) } })
          }}
        />
      )}
    </div>
  )
}

function CreateOrderModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (orderId: number) => void
}) {
  const toast = useToast()
  const customers = useCustomers({ page_size: 100, is_active: true })
  const warehouses = useWarehouses({ include_inactive: false })
  const products = useProducts({ page_size: 100, status: 'active', sort: 'name' })
  const [customerId, setCustomerId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')

  useEffect(() => {
    if (!warehouseId && warehouses.data?.length) {
      setWarehouseId(String(warehouses.data[0].id))
    }
  }, [warehouseId, warehouses.data])
  const [taxRate, setTaxRate] = useState('18')
  const [shippingFee, setShippingFee] = useState('0')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<LineItem[]>([
    { key: crypto.randomUUID(), product_id: '', quantity: '1' },
  ])
  const [error, setError] = useState<string | null>(null)
  const idempotencyKey = useMemo(() => crypto.randomUUID(), [])

  const stock = useInventory({
    warehouse_id: warehouseId || undefined,
    page_size: 100,
    include_zero: true,
  })
  const stockByProduct = useMemo(() => {
    const map = new Map<number, number>()
    stock.data?.items.forEach((row) => {
      map.set(row.product_id, row.quantity_available)
    })
    return map
  }, [stock.data])

  const productById = useMemo(
    () => new Map((products.data?.items ?? []).map((product) => [product.id, product])),
    [products.data],
  )

  const totals = useMemo(() => {
    let subtotal = 0
    for (const line of lines) {
      const product = productById.get(Number(line.product_id))
      if (product) subtotal += product.selling_price * Number(line.quantity || 0)
    }
    const tax = (subtotal * Number(taxRate || 0)) / 100
    const total = subtotal + tax + Number(shippingFee || 0)
    return { subtotal, tax, total }
  }, [lines, productById, taxRate, shippingFee])

  const mutation = useMutation({
    mutationFn: () =>
      api.post<{ id: number; order_number: string }>(
        '/orders',
        {
          customer_id: Number(customerId),
          warehouse_id: Number(warehouseId),
          tax_rate: Number(taxRate || 0),
          shipping_fee: Number(shippingFee || 0),
          notes,
          items: lines
            .filter((line) => line.product_id)
            .map((line) => ({
              product_id: Number(line.product_id),
              quantity: Number(line.quantity),
            })),
        },
        { 'X-Idempotency-Key': idempotencyKey },
      ),
    onSuccess: (order) => {
      toast.notify('Order created', 'success', `${order.order_number} · stock reserved`)
      onCreated(order.id)
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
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

  const updateLine = (key: string, patch: Partial<LineItem>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New sales order"
      description="Reserves stock atomically from the selected warehouse. Duplicate submits are safe."
      size="xl"
      footer={
        <>
          <div className="mr-auto hidden items-center gap-4 text-[11px] text-slate-500 sm:flex">
            <span>
              Subtotal{' '}
              <span className="font-semibold text-slate-700">
                {formatCurrency(totals.subtotal)}
              </span>
            </span>
            <span>
              Total{' '}
              <span className="font-semibold text-slate-900">{formatCurrency(totals.total)}</span>
            </span>
          </div>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="order-form" type="submit" loading={mutation.isPending}>
            Create & reserve
          </Button>
        </>
      }
    >
      <form id="order-form" onSubmit={submit} className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Customer" htmlFor="order-customer" required>
            <Select
              id="order-customer"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
              required
            >
              <option value="" disabled>
                Select customer
              </option>
              {customers.data?.items.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.city || customer.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Fulfilling warehouse"
            htmlFor="order-warehouse"
            required
            hint="Stock is reserved from this location only."
          >
            <Select
              id="order-warehouse"
              value={warehouseId}
              onChange={(event) => {
                setWarehouseId(event.target.value)
                setLines((current) =>
                  current.map((line) => ({ ...line, product_id: '', quantity: '1' })),
                )
              }}
              required
            >
              <option value="" disabled>
                Select warehouse
              </option>
              {warehouses.data
                ?.filter((warehouse) => warehouse.is_active)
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
              <p className="text-xs font-semibold text-slate-800">Order lines</p>
              <p className="text-[10px] text-slate-500">Available quantity is shown per product.</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<Plus className="size-3" />}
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
                  <th className="w-24 px-3 py-2 font-semibold text-slate-500">Qty</th>
                  <th className="w-24 px-3 py-2 text-right font-semibold text-slate-500">Price</th>
                  <th className="w-24 px-3 py-2 text-right font-semibold text-slate-500">Total</th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const product = productById.get(Number(line.product_id))
                  const available = product ? stockByProduct.get(product.id) : undefined
                  return (
                    <tr key={line.key} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <Select
                          value={line.product_id}
                          onChange={(event) =>
                            updateLine(line.key, { product_id: event.target.value })
                          }
                          required
                          aria-label="Order line product"
                        >
                          <option value="" disabled>
                            Select product
                          </option>
                          {products.data?.items.map((option) => {
                            const optionStock = stockByProduct.get(option.id) ?? 0
                            return (
                              <option key={option.id} value={option.id}>
                                {option.sku} · {option.name} ({optionStock} available)
                              </option>
                            )
                          })}
                        </Select>
                        {product && warehouseId && (
                          <p
                            className={`mt-1 text-[9.5px] ${
                              available !== undefined && available < Number(line.quantity)
                                ? 'font-medium text-rose-600'
                                : 'text-slate-400'
                            }`}
                          >
                            {available ?? 0} available at selected warehouse
                          </p>
                        )}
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
                          aria-label="Order line quantity"
                        />
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600">
                        {product ? formatCurrency(product.selling_price) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-800">
                        {product
                          ? formatCurrency(product.selling_price * Number(line.quantity || 0))
                          : '—'}
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setLines((current) =>
                              current.length === 1
                                ? current
                                : current.filter((item) => item.key !== line.key),
                            )
                          }
                          disabled={lines.length === 1}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Field label="Tax rate (%)" htmlFor="order-tax">
            <Input
              id="order-tax"
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
            />
          </Field>
          <Field label="Shipping fee (₹)" htmlFor="order-shipping">
            <Input
              id="order-shipping"
              type="number"
              min="0"
              step="0.01"
              value={shippingFee}
              onChange={(event) => setShippingFee(event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="order-notes" className="sm:col-span-2">
            <Textarea
              id="order-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Delivery instructions, PO reference…"
            />
          </Field>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="ml-auto max-w-xs space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span className="font-medium text-slate-800">{formatCurrency(totals.subtotal)}</span>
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
              <span>Order total</span>
              <span>{formatCurrency(totals.total)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-brand-50/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-brand-800">
          <Truck className="mt-0.5 size-3.5 shrink-0 text-brand-500" />
          Creating this order reserves stock immediately using row-level locks. If two users attempt
          to buy the last unit simultaneously, only one order succeeds.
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
