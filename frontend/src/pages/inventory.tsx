import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Download,
  History,
  Layers,
  PackagePlus,
  SlidersHorizontal,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button, IconButton } from '@/components/ui/button'
import {
  Badge,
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
import { ProgressBar, StockLevelBadge } from '@/components/ui/status-badge'
import { ApiError, api, downloadCsv, qs } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatDateTime, formatNumber, formatRelative, humanize } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import {
  useCategories,
  useDashboard,
  useInventory,
  useMovements,
  useProducts,
  useWarehouses,
} from '@/lib/queries'
import { MOVEMENT_LABELS } from '@/lib/status'
import { useToast } from '@/lib/toast'
import type { Inventory } from '@/types'

const MANUAL_TYPES = ['initial_stock', 'stock_receipt', 'damage', 'correction', 'return'] as const
const LEDGER_TYPES = [
  'initial_stock',
  'stock_receipt',
  'reservation',
  'reservation_release',
  'shipment',
  'transfer_dispatch',
  'transfer_receipt',
  'damage',
  'correction',
  'return',
]

export function InventoryPage() {
  const { can } = useAuth()
  const canWrite = can('inventory:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'stock' | 'ledger'>('stock')

  const dashboard = useDashboard()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [lowStock, setLowStock] = useState(false)
  const [includeZero, setIncludeZero] = useState(false)
  const [sort, setSort] = useState('product')
  const debouncedSearch = useDebouncedValue(search)

  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustTarget, setAdjustTarget] = useState<Inventory | null>(null)
  const [minTarget, setMinTarget] = useState<Inventory | null>(null)

  const [ledgerPage, setLedgerPage] = useState(1)
  const [ledgerSearch, setLedgerSearch] = useState('')
  const [ledgerType, setLedgerType] = useState('')
  const [ledgerWarehouse, setLedgerWarehouse] = useState('')
  const [ledgerDays, setLedgerDays] = useState('30')
  const debouncedLedgerSearch = useDebouncedValue(ledgerSearch)

  const warehouses = useWarehouses()
  const categories = useCategories()
  const inventory = useInventory({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    warehouse_id: warehouseId || undefined,
    category_id: categoryId || undefined,
    low_stock: lowStock,
    include_zero: includeZero,
    sort,
  })
  const movements = useMovements({
    page: ledgerPage,
    page_size: 25,
    q: debouncedLedgerSearch || undefined,
    movement_type: ledgerType || undefined,
    warehouse_id: ledgerWarehouse || undefined,
    days: ledgerDays || undefined,
  })

  const summary = dashboard.data?.summary

  const ledgerExportParams = qs({
    days: ledgerDays || undefined,
    movement_type: ledgerType || undefined,
    warehouse_id: ledgerWarehouse || undefined,
    q: debouncedLedgerSearch || undefined,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['movements'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['products'] })
    void queryClient.invalidateQueries({ queryKey: ['product'] })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory"
        description="On-hand quantities, reservations and the append-only movement ledger."
        breadcrumb="Operations"
        actions={
          <>
            {can('reports:read') && (
              <Button
                variant="secondary"
                icon={<Download className="size-3.5" />}
                onClick={() =>
                  void downloadCsv(
                    `/reports/export/movements.csv${ledgerExportParams}`,
                    'stockflow-movements.csv',
                  )
                    .then(() => toast.notify('Ledger export started', 'info'))
                    .catch((error) => toast.notify('Export failed', 'error', errorMessage(error)))
                }
              >
                Export ledger
              </Button>
            )}
            {canWrite && (
              <Button
                icon={<PackagePlus className="size-3.5" />}
                onClick={() => {
                  setAdjustTarget(null)
                  setAdjustOpen(true)
                }}
              >
                Adjust stock
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Units on hand"
          value={formatNumber(summary?.units_on_hand ?? 0)}
          hint="across all warehouses"
          icon={Boxes}
          tone="brand"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Reserved"
          value={formatNumber(summary?.units_reserved ?? 0)}
          hint="committed to open orders"
          icon={Layers}
          tone="amber"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Available"
          value={formatNumber(summary?.units_available ?? 0)}
          hint="free to sell or transfer"
          icon={ArrowUpFromLine}
          tone="emerald"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Low stock alerts"
          value={formatNumber(summary?.low_stock_count ?? 0)}
          hint="at or below minimum"
          icon={SlidersHorizontal}
          tone="rose"
          loading={dashboard.isLoading}
        />
      </div>

      <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        <TabButton active={tab === 'stock'} onClick={() => setTab('stock')} icon={Boxes}>
          Stock levels
        </TabButton>
        <TabButton active={tab === 'ledger'} onClick={() => setTab('ledger')} icon={History}>
          Movement ledger
        </TabButton>
      </div>

      {tab === 'stock' ? (
        <SectionCard padded={false}>
          <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
            <SearchInput
              value={search}
              onChange={(value) => {
                setSearch(value)
                setPage(1)
              }}
              placeholder="Search product or SKU…"
              className="w-full lg:max-w-xs"
            />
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
                  {warehouse.code} · {warehouse.name}
                </option>
              ))}
            </Select>
            <Select
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value)
                setPage(1)
              }}
              className="lg:w-40"
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {categories.data?.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <Select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="lg:w-40"
              aria-label="Sort stock"
            >
              <option value="product">Sort: Product</option>
              <option value="available">Sort: Available</option>
              <option value="on_hand">Sort: On hand</option>
              <option value="value">Sort: Value</option>
            </Select>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={lowStock}
                onChange={(event) => {
                  setLowStock(event.target.checked)
                  setPage(1)
                }}
                className="size-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Low stock
            </label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={includeZero}
                onChange={(event) => {
                  setIncludeZero(event.target.checked)
                  setPage(1)
                }}
                className="size-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Show zero
            </label>
          </div>

          {inventory.isError ? (
            <ErrorState
              message={errorMessage(inventory.error)}
              onRetry={() => void inventory.refetch()}
            />
          ) : inventory.isLoading ? (
            <TableSkeleton rows={8} cols={6} />
          ) : inventory.data?.items.length ? (
            <>
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Product</Th>
                    <Th>Warehouse</Th>
                    <Th align="right">On hand</Th>
                    <Th align="right">Reserved</Th>
                    <Th align="right">Available</Th>
                    <Th>Minimum</Th>
                    <Th>Status</Th>
                    <Th align="right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.data.items.map((row) => (
                    <tr key={row.id} className="table-row-hover">
                      <Td>
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {row.product.name}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">{row.product.sku}</p>
                      </Td>
                      <Td>
                        <p className="text-xs font-medium text-slate-700">{row.warehouse.code}</p>
                        <p className="text-[10px] text-slate-400">{row.warehouse.city}</p>
                      </Td>
                      <Td align="right">
                        <span className="text-xs font-semibold text-slate-900">
                          {row.quantity_on_hand}
                        </span>
                      </Td>
                      <Td align="right">
                        <span className="text-xs text-slate-600">{row.quantity_reserved}</span>
                      </Td>
                      <Td align="right">
                        <span className="text-xs font-semibold text-slate-900">
                          {row.quantity_available}
                        </span>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="w-6 text-xs text-slate-600">{row.min_stock_level}</span>
                          <ProgressBar
                            value={row.quantity_available}
                            max={Math.max(row.min_stock_level, row.quantity_available, 1)}
                            tone={row.is_low_stock ? 'amber' : 'emerald'}
                            className="w-16"
                          />
                        </div>
                      </Td>
                      <Td>
                        <StockLevelBadge
                          available={row.quantity_available}
                          minimum={row.min_stock_level}
                        />
                      </Td>
                      <Td align="right">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => setMinTarget(row)}
                            className="rounded px-1.5 py-1 text-[10.5px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            disabled={!canWrite}
                          >
                            Min
                          </button>
                          {canWrite && (
                            <IconButton
                              label="Adjust stock"
                              icon={<PackagePlus className="size-3.5" />}
                              onClick={() => {
                                setAdjustTarget(row)
                                setAdjustOpen(true)
                              }}
                            />
                          )}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
              <Pagination
                page={inventory.data.page}
                pages={inventory.data.pages}
                total={inventory.data.total}
                pageSize={inventory.data.page_size}
                onPageChange={setPage}
              />
            </>
          ) : (
            <EmptyState
              title="No inventory records"
              description="Adjust stock or receive a purchase order to create stock levels."
            />
          )}
        </SectionCard>
      ) : (
        <SectionCard padded={false}>
          <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
            <SearchInput
              value={ledgerSearch}
              onChange={(value) => {
                setLedgerSearch(value)
                setLedgerPage(1)
              }}
              placeholder="Search product, SKU or reference…"
              className="w-full lg:max-w-xs"
            />
            <Select
              value={ledgerType}
              onChange={(event) => {
                setLedgerType(event.target.value)
                setLedgerPage(1)
              }}
              className="lg:w-48"
              aria-label="Filter by movement type"
            >
              <option value="">All movement types</option>
              {LEDGER_TYPES.map((type) => (
                <option key={type} value={type}>
                  {MOVEMENT_LABELS[type] ?? humanize(type)}
                </option>
              ))}
            </Select>
            <Select
              value={ledgerWarehouse}
              onChange={(event) => {
                setLedgerWarehouse(event.target.value)
                setLedgerPage(1)
              }}
              className="lg:w-44"
              aria-label="Filter ledger by warehouse"
            >
              <option value="">All warehouses</option>
              {warehouses.data?.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} · {warehouse.name}
                </option>
              ))}
            </Select>
            <Select
              value={ledgerDays}
              onChange={(event) => {
                setLedgerDays(event.target.value)
                setLedgerPage(1)
              }}
              className="lg:w-36"
              aria-label="Ledger date range"
            >
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="365">Last year</option>
            </Select>
            <div className="ml-auto flex items-center gap-2 text-[10.5px] text-slate-400">
              <Badge tone="neutral">Append-only</Badge>
              {movements.data ? `${formatNumber(movements.data.total)} entries` : 'Loading…'}
            </div>
          </div>

          {movements.isError ? (
            <ErrorState
              message={errorMessage(movements.error)}
              onRetry={() => void movements.refetch()}
            />
          ) : movements.isLoading ? (
            <TableSkeleton rows={8} cols={7} />
          ) : movements.data?.items.length ? (
            <>
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>When</Th>
                    <Th>Product</Th>
                    <Th>Warehouse</Th>
                    <Th>Movement</Th>
                    <Th align="right">Qty change</Th>
                    <Th align="right">Reserved</Th>
                    <Th align="right">On hand after</Th>
                    <Th>Reference</Th>
                    <Th>User</Th>
                  </tr>
                </thead>
                <tbody>
                  {movements.data.items.map((movement) => (
                    <tr key={movement.id} className="table-row-hover">
                      <Td>
                        <p className="whitespace-nowrap text-[11px] font-medium text-slate-700">
                          {formatRelative(movement.created_at)}
                        </p>
                        <p className="whitespace-nowrap text-[9.5px] text-slate-400">
                          {formatDateTime(movement.created_at)}
                        </p>
                      </Td>
                      <Td>
                        <p className="text-[12px] font-medium text-slate-800">
                          {movement.product.name}
                        </p>
                        <p className="font-mono text-[9.5px] text-slate-400">
                          {movement.product.sku}
                        </p>
                      </Td>
                      <Td>
                        <span className="text-xs text-slate-600">{movement.warehouse.code}</span>
                      </Td>
                      <Td>
                        <Badge
                          tone={
                            movement.quantity > 0
                              ? 'success'
                              : movement.quantity < 0
                                ? 'danger'
                                : 'info'
                          }
                        >
                          {MOVEMENT_LABELS[movement.movement_type] ??
                            humanize(movement.movement_type)}
                        </Badge>
                      </Td>
                      <Td align="right">
                        <span
                          className={`text-xs font-semibold ${
                            movement.quantity > 0
                              ? 'text-emerald-600'
                              : movement.quantity < 0
                                ? 'text-rose-600'
                                : 'text-slate-400'
                          }`}
                        >
                          {movement.quantity > 0 ? '+' : ''}
                          {movement.quantity}
                        </span>
                      </Td>
                      <Td align="right">
                        <span
                          className={`text-xs ${
                            movement.reserved_delta > 0
                              ? 'text-amber-600'
                              : movement.reserved_delta < 0
                                ? 'text-emerald-600'
                                : 'text-slate-400'
                          }`}
                        >
                          {movement.reserved_delta > 0 ? '+' : ''}
                          {movement.reserved_delta}
                        </span>
                      </Td>
                      <Td align="right">
                        <span className="text-xs font-semibold text-slate-900">
                          {movement.quantity_after}
                        </span>
                      </Td>
                      <Td>
                        {movement.reference_number ? (
                          <>
                            <p className="font-mono text-[10.5px] font-medium text-slate-700">
                              {movement.reference_number}
                            </p>
                            <p className="text-[9.5px] capitalize text-slate-400">
                              {movement.reference_type?.replace(/_/g, ' ')}
                            </p>
                          </>
                        ) : (
                          <span className="text-[10.5px] capitalize text-slate-400">
                            {movement.reference_type?.replace(/_/g, ' ') ?? 'Adjustment'}
                          </span>
                        )}
                      </Td>
                      <Td>
                        <span className="text-[10.5px] text-slate-500">
                          {movement.user_name ?? 'System'}
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
              <Pagination
                page={movements.data.page}
                pages={movements.data.pages}
                total={movements.data.total}
                pageSize={movements.data.page_size}
                onPageChange={setLedgerPage}
              />
            </>
          ) : (
            <EmptyState
              title="No movements in this period"
              description="Adjust the filters or widen the date range to inspect older ledger entries."
            />
          )}
        </SectionCard>
      )}

      {adjustOpen && (
        <AdjustStockModal
          open={adjustOpen}
          target={adjustTarget}
          onClose={() => setAdjustOpen(false)}
          onSaved={() => {
            setAdjustOpen(false)
            invalidate()
          }}
        />
      )}

      {minTarget && (
        <MinStockModal
          target={minTarget}
          onClose={() => setMinTarget(null)}
          onSaved={() => {
            setMinTarget(null)
            invalidate()
          }}
        />
      )}
    </div>
  )
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean
  onClick: () => void
  icon: typeof Boxes
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
        active
          ? 'bg-slate-900 text-white shadow-sm'
          : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
      }`}
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  )
}

function AdjustStockModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean
  target: Inventory | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const products = useProducts({ page_size: 100, status: 'active', sort: 'name' })
  const warehouses = useWarehouses({ include_inactive: false })
  const [productId, setProductId] = useState(target ? String(target.product_id) : '')
  const [warehouseId, setWarehouseId] = useState(target ? String(target.warehouse_id) : '')
  const [type, setType] = useState('stock_receipt')
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [minStock, setMinStock] = useState(target ? String(target.min_stock_level) : '')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => {
      const magnitude = Math.abs(Number(quantity))
      return api.post('/inventory/adjust', {
        product_id: Number(productId),
        warehouse_id: Number(warehouseId),
        movement_type: type,
        quantity: direction === 'in' ? magnitude : -magnitude,
        reason: reason.trim(),
        min_stock_level: minStock === '' ? undefined : Number(minStock),
      })
    },
    onSuccess: () => {
      toast.notify('Stock adjusted', 'success', 'The movement was recorded in the ledger.')
      onSaved()
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    mutation.mutate()
  }

  const selectedProduct = products.data?.items.find((product) => String(product.id) === productId)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjust stock"
      description="Every adjustment creates an immutable ledger entry."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="adjust-form" type="submit" loading={mutation.isPending}>
            Record adjustment
          </Button>
        </>
      }
    >
      <form id="adjust-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Product" htmlFor="adjust-product" required>
            <Select
              id="adjust-product"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              required
            >
              <option value="" disabled>
                Select product
              </option>
              {products.data?.items.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} · {product.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Warehouse" htmlFor="adjust-warehouse" required>
            <Select
              id="adjust-warehouse"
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Movement type" htmlFor="adjust-type" required>
            <Select
              id="adjust-type"
              value={type}
              onChange={(event) => {
                const next = event.target.value
                setType(next)
                if (next === 'damage') setDirection('out')
                else if (next !== 'correction') setDirection('in')
              }}
            >
              {MANUAL_TYPES.map((typeOption) => (
                <option key={typeOption} value={typeOption}>
                  {MOVEMENT_LABELS[typeOption] ?? humanize(typeOption)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Direction" htmlFor="adjust-direction">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('in')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition ${
                  direction === 'in'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <ArrowDownToLine className="size-3.5" /> Increase
              </button>
              <button
                type="button"
                onClick={() => setDirection('out')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition ${
                  direction === 'out'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <ArrowUpFromLine className="size-3.5" /> Decrease
              </button>
            </div>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="Quantity"
            htmlFor="adjust-quantity"
            required
            hint="Positive units. Direction sets the sign."
          >
            <Input
              id="adjust-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="0"
              required
            />
          </Field>
          <Field label="Minimum stock level" htmlFor="adjust-min" hint="Optional reorder threshold">
            <Input
              id="adjust-min"
              type="number"
              min="0"
              step="1"
              value={minStock}
              onChange={(event) => setMinStock(event.target.value)}
              placeholder="Leave unchanged"
            />
          </Field>
        </div>

        <Field
          label="Reason"
          htmlFor="adjust-reason"
          required
          hint="Minimum 3 characters — visible in the audit trail."
        >
          <Textarea
            id="adjust-reason"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Cycle count correction, damaged in transit, customer return…"
            required
            minLength={3}
          />
        </Field>

        {selectedProduct && quantity && (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
            Recording{' '}
            <span className="font-semibold text-slate-900">
              {direction === 'in' ? '+' : '−'}
              {Math.abs(Number(quantity))}
            </span>{' '}
            units of {selectedProduct.name}. This entry cannot be edited or deleted.
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  )
}

function MinStockModal({
  target,
  onClose,
  onSaved,
}: {
  target: Inventory
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [value, setValue] = useState(String(target.min_stock_level))
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: () => api.patch(`/inventory/${target.id}`, { min_stock_level: Number(value) }),
    onSuccess: () => {
      toast.notify('Minimum stock updated', 'success', target.product.name)
      onSaved()
    },
    onError: (caught) => toast.notify('Could not update minimum', 'error', errorMessage(caught)),
  })

  const submit = () => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Enter a whole number of zero or more.')
      return
    }
    setError(null)
    mutation.mutate()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Reorder threshold"
      description={`${target.product.name} · ${target.warehouse.code}`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} loading={mutation.isPending}>
            Save threshold
          </Button>
        </>
      }
    >
      <Field
        label="Minimum stock level"
        htmlFor="min-stock"
        hint="Alerts trigger when available stock is at or below this number."
        error={error ?? undefined}
      >
        <Input
          id="min-stock"
          type="number"
          min="0"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoFocus
        />
      </Field>
      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-center">
        <div>
          <p className="text-[9.5px] uppercase tracking-wide text-slate-400">On hand</p>
          <p className="text-sm font-semibold text-slate-900">{target.quantity_on_hand}</p>
        </div>
        <div>
          <p className="text-[9.5px] uppercase tracking-wide text-slate-400">Reserved</p>
          <p className="text-sm font-semibold text-slate-900">{target.quantity_reserved}</p>
        </div>
        <div>
          <p className="text-[9.5px] uppercase tracking-wide text-slate-400">Available</p>
          <p className="text-sm font-semibold text-brand-700">{target.quantity_available}</p>
        </div>
      </div>
    </Modal>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
