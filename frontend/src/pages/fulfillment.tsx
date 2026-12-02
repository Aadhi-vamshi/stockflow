import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock3,
  Package,
  PackageCheck,
  RefreshCw,
  Truck,
} from 'lucide-react'
import { useState } from 'react'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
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
import { SearchInput, Select } from '@/components/ui/input'
import { OrderStatusBadge } from '@/components/ui/status-badge'
import { formatRelative } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useFulfillmentQueue, useFulfillmentSummary, useWarehouses } from '@/lib/queries'

const STAGES = [
  { value: 'active', label: 'Active queue', icon: Boxes },
  { value: 'ready', label: 'Ready to pick', icon: PackageCheck },
  { value: 'picking', label: 'Picking', icon: Package },
  { value: 'packed', label: 'Packed', icon: PackageCheck },
  { value: 'shipped', label: 'In transit', icon: Truck },
  { value: 'delivered', label: 'Delivered', icon: CheckCircle2 },
]

export function FulfillmentPage() {
  const [stage, setStage] = useState('active')
  const [warehouseId, setWarehouseId] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebouncedValue(search)
  const warehouses = useWarehouses()
  const summary = useFulfillmentSummary()
  const queue = useFulfillmentQueue({
    stage,
    page,
    page_size: 20,
    warehouse_id: warehouseId || undefined,
    q: debouncedSearch || undefined,
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fulfillment"
        description="The warehouse work queue: pick, pack, ship and confirm delivery."
        breadcrumb="Operations"
        actions={
          <Button
            variant="secondary"
            icon={<RefreshCw className="size-3.5" />}
            onClick={() => {
              void queue.refetch()
              void summary.refetch()
            }}
          >
            Refresh queue
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <StatCard
          label="Ready to pick"
          value={summary.data?.ready_to_pick ?? 0}
          hint="confirmed orders"
          icon={PackageCheck}
          tone="sky"
          loading={summary.isLoading}
        />
        <StatCard
          label="Currently picking"
          value={summary.data?.picking ?? 0}
          hint="on the warehouse floor"
          icon={Package}
          tone="brand"
          loading={summary.isLoading}
        />
        <StatCard
          label="Packed"
          value={summary.data?.packed ?? 0}
          hint="awaiting carrier"
          icon={Boxes}
          tone="amber"
          loading={summary.isLoading}
        />
        <StatCard
          label="In transit"
          value={summary.data?.shipped ?? 0}
          hint="shipments moving"
          icon={Truck}
          tone="emerald"
          loading={summary.isLoading}
        />
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        {STAGES.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                setStage(item.value)
                setPage(1)
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[11px] font-semibold transition ${
                stage === item.value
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

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value)
              setPage(1)
            }}
            placeholder="Search order or customer…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={warehouseId}
            onChange={(event) => {
              setWarehouseId(event.target.value)
              setPage(1)
            }}
            className="lg:w-52"
            aria-label="Filter fulfillment by warehouse"
          >
            <option value="">All warehouses</option>
            {warehouses.data?.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.code} · {warehouse.name}
              </option>
            ))}
          </Select>
          <div className="ml-auto flex items-center gap-2 text-[10.5px] text-slate-400">
            <Clock3 className="size-3" />
            Oldest orders are shown first
          </div>
        </div>

        {queue.isError ? (
          <ErrorState message={errorMessage(queue.error)} onRetry={() => void queue.refetch()} />
        ) : queue.isLoading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : queue.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th>Customer</Th>
                  <Th>Warehouse</Th>
                  <Th align="right">Units</Th>
                  <Th>Status</Th>
                  <Th>Age</Th>
                  <Th align="right">Next step</Th>
                </tr>
              </thead>
              <tbody>
                {queue.data.items.map((order) => (
                  <tr key={order.id} className="table-row-hover">
                    <Td>
                      <Link
                        to="/orders/$orderId"
                        params={{ orderId: String(order.id) }}
                        className="font-mono text-[11.5px] font-semibold text-brand-700 hover:underline"
                      >
                        {order.order_number}
                      </Link>
                      <p className="text-[9.5px] text-slate-400">{order.item_count} lines</p>
                    </Td>
                    <Td>
                      <p className="text-[12px] font-medium text-slate-800">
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
                      <span className="text-xs font-semibold text-slate-900">
                        {order.total_units}
                      </span>
                    </Td>
                    <Td>
                      <OrderStatusBadge status={order.status} />
                    </Td>
                    <Td>
                      <span className="text-[10.5px] text-slate-500">
                        {formatRelative(order.created_at)}
                      </span>
                    </Td>
                    <Td align="right">
                      <Link
                        to="/orders/$orderId"
                        params={{ orderId: String(order.id) }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                          order.status === 'confirmed'
                            ? 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {order.status === 'confirmed'
                          ? 'Start picking'
                          : order.status === 'picking'
                            ? 'Continue picking'
                            : order.status === 'packed'
                              ? 'Ship order'
                              : 'View order'}
                        <ArrowRight className="size-3" />
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
            <Pagination
              page={queue.data.page}
              pages={queue.data.pages}
              total={queue.data.total}
              pageSize={queue.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title={stage === 'active' ? 'The queue is clear' : 'No orders in this stage'}
            description={
              stage === 'active'
                ? 'Confirmed, picking and packed orders will appear here as they move through the warehouse.'
                : 'Try another stage or clear the filters.'
            }
            icon={<PackageCheck className="size-5" />}
          />
        )}
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="Carrier network"
          description="Enabled shipping partners"
          className="lg:col-span-1"
        >
          <div className="flex flex-wrap gap-1.5">
            {(summary.data?.carriers ?? []).map((carrier) => (
              <Badge key={carrier} tone="neutral">
                {carrier}
              </Badge>
            ))}
          </div>
          <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
            Carriers are configured server-side. When an order ships, a shipment record is created
            with a unique shipment number and stock is deducted from the source warehouse.
          </p>
        </SectionCard>
        <SectionCard
          title="In transit"
          description="Awaiting delivery confirmation"
          className="lg:col-span-2"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-2xl font-semibold text-slate-900">{summary.data?.shipped ?? 0}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                orders shipped and not yet delivered
              </p>
            </div>
            <Link to="/orders" className="link inline-flex items-center gap-1 text-xs">
              Track orders <ArrowRight className="size-3" />
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[10.5px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {summary.data?.delivered ?? 0} delivered all-time
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-sky-500" />
              {summary.data?.shipments_in_transit ?? 0} active shipment records
            </span>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'The fulfillment queue could not be loaded.'
}
