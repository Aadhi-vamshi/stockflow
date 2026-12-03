import {
  Activity,
  BarChart3,
  Boxes,
  CalendarRange,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Download,
  ReceiptText,
  Timer,
  TrendingUp,
  Truck,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { HorizontalBarChart, OrdersBarChart } from '@/components/charts'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import {
  Badge,
  EmptyState,
  ErrorState,
  Skeleton,
  TableSkeleton,
  TableWrapper,
  Td,
  Th,
} from '@/components/ui/data'
import { SearchInput, Select } from '@/components/ui/input'
import { PoStatusBadge } from '@/components/ui/status-badge'
import { ApiError, downloadCsv, qs } from '@/lib/api'
import {
  daysAgoIso,
  formatCompact,
  formatCurrency,
  formatDate,
  formatNumber,
  todayIso,
} from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import {
  useBestSellers,
  useCategories,
  useFulfillmentPerformance,
  useInventoryValuation,
  useOrderVolume,
  usePurchaseHistory,
  useStockByWarehouse,
  useWarehousePerformanceReport,
  useWarehouses,
} from '@/lib/queries'
import { useToast } from '@/lib/toast'

type ReportTab = 'overview' | 'valuation' | 'sellers' | 'purchasing'

const TABS: { id: ReportTab; label: string; icon: typeof BarChart3 }[] = [
  { id: 'overview', label: 'Operations overview', icon: BarChart3 },
  { id: 'valuation', label: 'Inventory valuation', icon: Boxes },
  { id: 'sellers', label: 'Best sellers', icon: TrendingUp },
  { id: 'purchasing', label: 'Purchase history', icon: ReceiptText },
]

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('overview')

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & analytics"
        description="Live operational reporting computed directly from orders, stock and the movement ledger."
        breadcrumb="Insights"
      />

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        {TABS.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[11px] font-semibold transition ${
                tab === item.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'overview' && <OverviewTab />}
      {tab === 'valuation' && <ValuationTab />}
      {tab === 'sellers' && <BestSellersTab />}
      {tab === 'purchasing' && <PurchasingTab />}
    </div>
  )
}

function OverviewTab() {
  const performance = useFulfillmentPerformance()
  const volume = useOrderVolume({ start: daysAgoIso(30), end: todayIso(), granularity: 'day' })
  const warehouses = useWarehousePerformanceReport()
  const stock = useStockByWarehouse()

  const data = performance.data
  const carriers = (data?.shipments_by_carrier ?? []).map((row) => ({
    name: row.carrier,
    value: row.shipments,
  }))
  const totalCarrierShipments = carriers.reduce((sum, row) => sum + row.value, 0)

  return (
    <div className="space-y-5">
      {performance.isError ? (
        <SectionCard>
          <ErrorState
            message={errorMessage(performance.error)}
            onRetry={() => void performance.refetch()}
          />
        </SectionCard>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total orders"
            value={formatNumber(data?.total_orders ?? 0)}
            hint={`${formatNumber(data?.delivered_orders ?? 0)} delivered`}
            icon={ReceiptText}
            tone="brand"
            loading={performance.isLoading}
          />
          <StatCard
            label="Cancelled orders"
            value={formatNumber(data?.cancelled_orders ?? 0)}
            hint={`${(data?.cancelled_rate ?? 0).toFixed(1)}% cancellation rate`}
            icon={Activity}
            tone="rose"
            loading={performance.isLoading}
          />
          <StatCard
            label="Avg confirm → ship"
            value={
              data?.avg_confirm_to_ship_hours != null
                ? `${data.avg_confirm_to_ship_hours.toFixed(1)}h`
                : '—'
            }
            hint="warehouse handling time"
            icon={Timer}
            tone="amber"
            loading={performance.isLoading}
          />
          <StatCard
            label="Avg total cycle"
            value={
              data?.avg_total_cycle_hours != null
                ? `${data.avg_total_cycle_hours.toFixed(1)}h`
                : '—'
            }
            hint="order to delivery"
            icon={Clock3}
            tone="emerald"
            loading={performance.isLoading}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="Order volume"
          description="Daily orders and revenue · last 30 days"
          action={
            <Badge tone="brand" dot>
              Live
            </Badge>
          }
        >
          {volume.isLoading ? (
            <Skeleton className="h-[230px] w-full" />
          ) : volume.data?.length ? (
            <OrdersBarChart
              data={volume.data.map((row) => ({ period: row.period, orders: row.orders }))}
            />
          ) : (
            <EmptyState
              title="No orders in period"
              description="Order volume appears once orders are placed."
            />
          )}
          <div className="mt-3 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4">
            <MiniStat
              label="Orders"
              value={formatNumber(volume.data?.reduce((sum, row) => sum + row.orders, 0) ?? 0)}
            />
            <MiniStat
              label="Units"
              value={formatNumber(volume.data?.reduce((sum, row) => sum + row.units, 0) ?? 0)}
            />
            <MiniStat
              label="Revenue"
              value={formatCompact(volume.data?.reduce((sum, row) => sum + row.revenue, 0) ?? 0)}
            />
          </div>
        </SectionCard>

        <SectionCard title="Shipments by carrier" description="All-time shipment mix">
          {performance.isLoading ? (
            <Skeleton className="h-[230px] w-full" />
          ) : carriers.length ? (
            <>
              <HorizontalBarChart data={carriers} height={210} />
              <div className="mt-2 space-y-1.5">
                {carriers.map((carrier) => (
                  <div key={carrier.name} className="flex items-center gap-2 text-[11px]">
                    <span className="size-1.5 rounded-full bg-brand-500" />
                    <span className="text-slate-500">{carrier.name}</span>
                    <span className="ml-auto font-semibold text-slate-800">
                      {carrier.value}
                      <span className="ml-1 font-normal text-slate-400">
                        {totalCarrierShipments
                          ? `${Math.round((carrier.value / totalCarrierShipments) * 100)}%`
                          : ''}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              title="No shipments yet"
              description="Carrier performance appears after shipping."
              icon={<Truck className="size-5" />}
            />
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard
          className="xl:col-span-2"
          title="Warehouse performance"
          description="Orders, fulfilment speed and stock value by location"
          padded={false}
        >
          {warehouses.isLoading ? (
            <TableSkeleton rows={4} cols={6} />
          ) : warehouses.data?.length ? (
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Warehouse</Th>
                  <Th align="right">Orders</Th>
                  <Th align="right">Delivered</Th>
                  <Th align="right">Units shipped</Th>
                  <Th align="right">Revenue</Th>
                  <Th align="right">Avg ship</Th>
                  <Th align="right">Stock value</Th>
                </tr>
              </thead>
              <tbody>
                {warehouses.data.map((row) => (
                  <tr key={row.warehouse_id} className="border-b border-slate-100 last:border-0">
                    <Td>
                      <p className="text-[12px] font-semibold text-slate-800">{row.name}</p>
                      <p className="font-mono text-[9.5px] text-slate-400">{row.code}</p>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-medium text-slate-700">
                        {formatNumber(row.orders)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs text-slate-600">
                        {formatNumber(row.delivered_orders)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs text-slate-600">
                        {formatNumber(row.units_shipped)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatCompact(row.revenue)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-[10.5px] text-slate-500">
                        {row.avg_ship_hours != null ? `${row.avg_ship_hours.toFixed(1)}h` : '—'}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs text-slate-600">
                        {formatCompact(row.inventory_value)}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
          ) : (
            <EmptyState
              title="No warehouse data"
              description="Add a warehouse to see performance."
            />
          )}
        </SectionCard>

        <SectionCard
          title="Stock by warehouse"
          description="Current distribution of on-hand units"
          padded={false}
        >
          {stock.isLoading ? (
            <TableSkeleton rows={3} cols={2} />
          ) : stock.data?.length ? (
            <div className="divide-y divide-slate-100">
              {stock.data.map((row) => (
                <div key={row.warehouse_id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800">{row.name}</p>
                      <p className="text-[9.5px] text-slate-400">
                        {row.sku_count} SKUs · {formatNumber(row.units_reserved)} reserved
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-900">
                      {formatNumber(row.units_on_hand)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-[9.5px] text-slate-400">
                    <span>{formatCompact(row.inventory_value)} at cost</span>
                    {row.low_stock_count > 0 && (
                      <span className="ml-auto font-medium text-amber-600">
                        {row.low_stock_count} low
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No stock recorded"
              description="Inventory appears once stock is added."
            />
          )}
        </SectionCard>
      </div>
    </div>
  )
}

function ValuationTab() {
  const toast = useToast()
  const warehouses = useWarehouses()
  const categories = useCategories()
  const [warehouseId, setWarehouseId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const [downloading, setDownloading] = useState(false)

  const params = {
    warehouse_id: warehouseId || undefined,
    category_id: categoryId || undefined,
    search: debouncedSearch || undefined,
  }
  const report = useInventoryValuation(params)
  const data = report.data

  const download = async () => {
    setDownloading(true)
    try {
      await downloadCsv(
        `/reports/export/inventory-valuation.csv${qs(params)}`,
        'stockflow-inventory-valuation.csv',
      )
      toast.notify('Valuation export downloaded', 'success')
    } catch (error) {
      toast.notify('Export failed', 'error', errorMessage(error))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Valuation rows"
          value={formatNumber(data?.rows.length ?? 0)}
          hint="product × warehouse"
          icon={Boxes}
          tone="brand"
          loading={report.isLoading}
        />
        <StatCard
          label="Units on hand"
          value={formatNumber(data?.total_units ?? 0)}
          hint="matching filters"
          icon={Boxes}
          tone="sky"
          loading={report.isLoading}
        />
        <StatCard
          label="Cost value"
          value={formatCompact(data?.total_cost_value ?? 0)}
          hint="what the stock cost"
          icon={ReceiptText}
          tone="amber"
          loading={report.isLoading}
        />
        <StatCard
          label="Retail value"
          value={formatCompact(data?.total_retail_value ?? 0)}
          hint={`${formatCompact(data?.potential_margin ?? 0)} potential margin`}
          icon={CircleDollarSign}
          tone="emerald"
          loading={report.isLoading}
        />
      </div>

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search product or SKU…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={warehouseId}
            onChange={(event) => setWarehouseId(event.target.value)}
            className="lg:w-48"
            aria-label="Filter valuation by warehouse"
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
            onChange={(event) => setCategoryId(event.target.value)}
            className="lg:w-44"
            aria-label="Filter valuation by category"
          >
            <option value="">All categories</option>
            {categories.data?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            className="ml-auto"
            icon={<Download className="size-3.5" />}
            loading={downloading}
            onClick={() => void download()}
          >
            Export CSV
          </Button>
        </div>

        {report.isError ? (
          <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />
        ) : report.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : data?.rows.length ? (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Category</Th>
                <Th>Warehouse</Th>
                <Th align="right">On hand</Th>
                <Th align="right">Reserved</Th>
                <Th align="right">Unit cost</Th>
                <Th align="right">Cost value</Th>
                <Th align="right">Retail value</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr
                  key={`${row.product_id}-${row.warehouse_id}`}
                  className="border-b border-slate-100 last:border-0"
                >
                  <Td>
                    <p className="text-[12px] font-semibold text-slate-800">{row.product_name}</p>
                    <p className="font-mono text-[9.5px] text-slate-400">{row.sku}</p>
                  </Td>
                  <Td>
                    <span className="text-[11px] text-slate-600">{row.category}</span>
                  </Td>
                  <Td>
                    <span className="text-[11px] text-slate-600">{row.warehouse_name}</span>
                  </Td>
                  <Td align="right">
                    <span className="text-xs font-medium text-slate-800">
                      {formatNumber(row.quantity_on_hand)}
                    </span>
                  </Td>
                  <Td align="right">
                    <span className="text-xs text-slate-500">
                      {formatNumber(row.quantity_reserved)}
                    </span>
                  </Td>
                  <Td align="right">
                    <span className="text-xs text-slate-600">
                      {formatCurrency(row.unit_cost, true)}
                    </span>
                  </Td>
                  <Td align="right">
                    <span className="text-xs font-semibold text-slate-900">
                      {formatCurrency(row.cost_value)}
                    </span>
                  </Td>
                  <Td align="right">
                    <span className="text-xs text-slate-700">
                      {formatCurrency(row.retail_value)}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        ) : (
          <EmptyState
            title="No valuation rows"
            description="Adjust filters, or add stock to see valuation data."
            icon={<CircleDollarSign className="size-5" />}
          />
        )}
      </SectionCard>
    </div>
  )
}

function BestSellersTab() {
  const toast = useToast()
  const [range, setRange] = useState('90')
  const [downloading, setDownloading] = useState(false)
  const start = daysAgoIso(Number(range))
  const end = todayIso()
  const report = useBestSellers({ start, end, limit: 25 })
  const data = useMemo(() => report.data ?? [], [report.data])

  const download = async () => {
    setDownloading(true)
    try {
      await downloadCsv(
        `/reports/export/best-sellers.csv${qs({ start, end })}`,
        'stockflow-best-sellers.csv',
      )
      toast.notify('Best sellers export downloaded', 'success')
    } catch (error) {
      toast.notify('Export failed', 'error', errorMessage(error))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-5">
      <SectionCard
        title="Top products"
        description={`Ranked by units sold · ${formatDate(start)} → ${formatDate(end)}`}
        action={
          <div className="flex items-center gap-2">
            <Select
              value={range}
              onChange={(event) => setRange(event.target.value)}
              className="w-36"
              aria-label="Best seller range"
            >
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="180">Last 6 months</option>
              <option value="365">Last year</option>
            </Select>
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="size-3.5" />}
              loading={downloading}
              onClick={() => void download()}
            >
              Export
            </Button>
          </div>
        }
      >
        {report.isError ? (
          <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />
        ) : report.isLoading ? (
          <Skeleton className="h-[320px] w-full" />
        ) : data.length ? (
          <>
            <HorizontalBarChart
              data={data.slice(0, 8).map((row) => ({ name: row.name, value: row.units_sold }))}
              height={Math.max(180, Math.min(320, data.slice(0, 8).length * 36))}
            />
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      #
                    </th>
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Product
                    </th>
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Category
                    </th>
                    <th className="py-2 text-right text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Units
                    </th>
                    <th className="py-2 text-right text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Orders
                    </th>
                    <th className="py-2 text-right text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Revenue
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, index) => (
                    <tr key={row.product_id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 pr-2 text-[10px] font-bold text-slate-300">
                        {index + 1}
                      </td>
                      <td className="py-2.5">
                        <p className="font-semibold text-slate-800">{row.name}</p>
                        <p className="font-mono text-[9.5px] text-slate-400">{row.sku}</p>
                      </td>
                      <td className="py-2.5 text-slate-600">{row.category}</td>
                      <td className="py-2.5 text-right font-semibold text-slate-800">
                        {formatNumber(row.units_sold)}
                      </td>
                      <td className="py-2.5 text-right text-slate-600">
                        {formatNumber(row.orders)}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-slate-900">
                        {formatCurrency(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState
            title="No sales in this period"
            description="Try a wider range or place an order."
            icon={<TrendingUp className="size-5" />}
          />
        )}
      </SectionCard>
    </div>
  )
}

function PurchasingTab() {
  const toast = useToast()
  const [status, setStatus] = useState('')
  const [downloading, setDownloading] = useState(false)
  const report = usePurchaseHistory({ status: status || undefined })
  const data = useMemo(() => report.data ?? [], [report.data])

  const totals = useMemo(
    () => ({
      value: data.reduce((sum, row) => sum + row.total_amount, 0),
      received: data.reduce((sum, row) => sum + row.units_received, 0),
      ordered: data.reduce((sum, row) => sum + row.units_ordered, 0),
    }),
    [data],
  )

  const download = async () => {
    setDownloading(true)
    try {
      await downloadCsv(
        `/reports/export/purchase-history.csv${qs({ status: status || undefined })}`,
        'stockflow-purchase-history.csv',
      )
      toast.notify('Purchase history export downloaded', 'success')
    } catch (error) {
      toast.notify('Export failed', 'error', errorMessage(error))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Purchase orders"
          value={formatNumber(data.length)}
          hint="matching filters"
          icon={ReceiptText}
          tone="brand"
          loading={report.isLoading}
        />
        <StatCard
          label="Units received"
          value={formatNumber(totals.received)}
          hint={`of ${formatNumber(totals.ordered)} ordered`}
          icon={CheckCircle2}
          tone="emerald"
          loading={report.isLoading}
        />
        <StatCard
          label="Purchase value"
          value={formatCompact(totals.value)}
          hint="committed across visible orders"
          icon={CircleDollarSign}
          tone="amber"
          loading={report.isLoading}
        />
      </div>

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="sm:w-48"
            aria-label="Filter purchase history"
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_approval">Pending approval</option>
            <option value="approved">Approved</option>
            <option value="partially_received">Partially received</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </Select>
          <span className="text-[10.5px] text-slate-400">
            <CalendarRange className="mr-1 inline size-3" />
            All purchase orders in the system
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="sm:ml-auto"
            icon={<Download className="size-3.5" />}
            loading={downloading}
            onClick={() => void download()}
          >
            Export CSV
          </Button>
        </div>

        {report.isError ? (
          <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />
        ) : report.isLoading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : data.length ? (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Purchase order</Th>
                <Th>Supplier</Th>
                <Th>Warehouse</Th>
                <Th>Order date</Th>
                <Th align="right">Progress</Th>
                <Th>Status</Th>
                <Th align="right">Total</Th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.purchase_order_id} className="border-b border-slate-100 last:border-0">
                  <Td>
                    <span className="font-mono text-[11px] font-semibold text-slate-700">
                      {row.po_number}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-[11.5px] text-slate-700">{row.supplier}</span>
                  </Td>
                  <Td>
                    <span className="text-[11px] text-slate-600">{row.warehouse}</span>
                  </Td>
                  <Td>
                    <span className="text-[10.5px] text-slate-500">
                      {formatDate(row.order_date)}
                    </span>
                  </Td>
                  <Td align="right">
                    <span className="text-[10.5px] font-medium text-slate-700">
                      {formatNumber(row.units_received)}/{formatNumber(row.units_ordered)}
                    </span>
                  </Td>
                  <Td>
                    <PoStatusBadge status={row.status} />
                  </Td>
                  <Td align="right">
                    <span className="text-xs font-semibold text-slate-900">
                      {formatCurrency(row.total_amount)}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        ) : (
          <EmptyState
            title="No purchase orders"
            description="Raise a purchase order to populate procurement history."
            icon={<ReceiptText className="size-5" />}
          />
        )}
      </SectionCard>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-semibold leading-none text-slate-900">{value}</p>
    </div>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
