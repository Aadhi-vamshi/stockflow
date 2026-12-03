import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, qs } from '@/lib/api'
import type {
  ActivityEntry,
  BestSellerRow,
  Category,
  Customer,
  Dashboard,
  FulfillmentPerformance,
  Inventory,
  LowStockItem,
  Movement,
  Order,
  OrderListItem,
  OrderVolumeRow,
  Page,
  Product,
  ProductDetail,
  PublicInfo,
  PurchaseHistoryRow,
  PurchaseOrder,
  Role,
  Supplier,
  SystemInfo,
  Transfer,
  User,
  ValuationReport,
  Warehouse,
  WarehousePerformanceRow,
  WarehouseStockRow,
} from '@/types'

type Params = Record<string, string | number | boolean | null | undefined>

function listKey(name: string, params: Params = {}) {
  return [name, params] as const
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<Dashboard>('/dashboard'),
    staleTime: 20_000,
  })
}

export function useProducts(params: Params = {}) {
  return useQuery({
    queryKey: listKey('products', params),
    queryFn: () => api.get<Page<Product>>(`/products${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useProduct(id: number | null) {
  return useQuery({
    queryKey: ['product', id],
    queryFn: () => api.get<ProductDetail>(`/products/${id}`),
    enabled: id !== null,
  })
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories'),
    staleTime: 60_000,
  })
}

export function useWarehouses(params: Params = { include_inactive: true }) {
  return useQuery({
    queryKey: listKey('warehouses', params),
    queryFn: () => api.get<Warehouse[]>(`/warehouses${qs(params)}`),
    staleTime: 30_000,
  })
}

export function useInventory(params: Params = {}) {
  return useQuery({
    queryKey: listKey('inventory', params),
    queryFn: () => api.get<Page<Inventory>>(`/inventory${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useMovements(params: Params = {}) {
  return useQuery({
    queryKey: listKey('movements', params),
    queryFn: () => api.get<Page<Movement>>(`/movements${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useCustomers(params: Params = {}) {
  return useQuery({
    queryKey: listKey('customers', params),
    queryFn: () => api.get<Page<Customer>>(`/customers${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useSuppliers(params: Params = {}) {
  return useQuery({
    queryKey: listKey('suppliers', params),
    queryFn: () => api.get<Page<Supplier>>(`/suppliers${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useOrders(params: Params = {}) {
  return useQuery({
    queryKey: listKey('orders', params),
    queryFn: () => api.get<Page<OrderListItem>>(`/orders${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useOrder(id: number | null) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get<Order>(`/orders/${id}`),
    enabled: id !== null,
  })
}

export function useOrderTimeline(id: number | null) {
  return useQuery({
    queryKey: ['order-timeline', id],
    queryFn: () =>
      api.get<
        {
          action: string
          user_email: string
          details: Record<string, unknown>
          created_at: string
        }[]
      >(`/orders/${id}/timeline`),
    enabled: id !== null,
  })
}

export function useFulfillmentQueue(params: Params = {}) {
  return useQuery({
    queryKey: listKey('fulfillment-queue', params),
    queryFn: () => api.get<Page<OrderListItem>>(`/fulfillment/queue${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useFulfillmentSummary() {
  return useQuery({
    queryKey: ['fulfillment-summary'],
    queryFn: () =>
      api.get<{
        ready_to_pick: number
        picking: number
        packed: number
        shipped: number
        delivered: number
        shipments_in_transit: number
        carriers: string[]
      }>('/fulfillment/summary'),
    staleTime: 20_000,
  })
}

export function usePurchaseOrders(params: Params = {}) {
  return useQuery({
    queryKey: listKey('purchase-orders', params),
    queryFn: () => api.get<Page<PurchaseOrder>>(`/purchase-orders${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function usePurchaseOrder(id: number | null) {
  return useQuery({
    queryKey: ['purchase-order', id],
    queryFn: () => api.get<PurchaseOrder>(`/purchase-orders/${id}`),
    enabled: id !== null,
  })
}

export function useTransfers(params: Params = {}) {
  return useQuery({
    queryKey: listKey('transfers', params),
    queryFn: () => api.get<Page<Transfer>>(`/transfers${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useTransfer(id: number | null) {
  return useQuery({
    queryKey: ['transfer', id],
    queryFn: () => api.get<Transfer>(`/transfers/${id}`),
    enabled: id !== null,
  })
}

export function useActivity(limit = 50) {
  return useQuery({
    queryKey: ['activity', limit],
    queryFn: () => api.get<ActivityEntry[]>(`/activity${qs({ limit })}`),
    staleTime: 20_000,
  })
}

export function useRoles() {
  return useQuery({
    queryKey: ['roles'],
    queryFn: () => api.get<Role[]>('/roles'),
    staleTime: 300_000,
  })
}

export function useUsers(params: Params = {}) {
  return useQuery({
    queryKey: listKey('users', params),
    queryFn: () => api.get<Page<User>>(`/users${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useSystemInfo() {
  return useQuery({
    queryKey: ['system-info'],
    queryFn: () => api.get<SystemInfo>('/system/info'),
    staleTime: 300_000,
  })
}

export function usePublicInfo() {
  return useQuery({
    queryKey: ['system-public'],
    queryFn: () => api.get<PublicInfo>('/system/public'),
    staleTime: 300_000,
    retry: false,
  })
}

export function useInventoryValuation(params: Params = {}) {
  return useQuery({
    queryKey: listKey('report-valuation', params),
    queryFn: () => api.get<ValuationReport>(`/reports/inventory-valuation${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useLowStockReport(params: Params = {}) {
  return useQuery({
    queryKey: listKey('report-low-stock', params),
    queryFn: () => api.get<LowStockItem[]>(`/reports/low-stock${qs(params)}`),
  })
}

export function useStockByWarehouse() {
  return useQuery({
    queryKey: ['report-stock-by-warehouse'],
    queryFn: () => api.get<WarehouseStockRow[]>('/reports/stock-by-warehouse'),
    staleTime: 30_000,
  })
}

export function useOrderVolume(params: Params = {}) {
  return useQuery({
    queryKey: listKey('report-order-volume', params),
    queryFn: () => api.get<OrderVolumeRow[]>(`/reports/order-volume${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useBestSellers(params: Params = {}) {
  return useQuery({
    queryKey: listKey('report-best-sellers', params),
    queryFn: () => api.get<BestSellerRow[]>(`/reports/best-sellers${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function usePurchaseHistory(params: Params = {}) {
  return useQuery({
    queryKey: listKey('report-purchase-history', params),
    queryFn: () => api.get<PurchaseHistoryRow[]>(`/reports/purchase-history${qs(params)}`),
    placeholderData: keepPreviousData,
  })
}

export function useFulfillmentPerformance() {
  return useQuery({
    queryKey: ['report-fulfillment-performance'],
    queryFn: () => api.get<FulfillmentPerformance>('/reports/fulfillment-performance'),
    staleTime: 30_000,
  })
}

export function useWarehousePerformanceReport() {
  return useQuery({
    queryKey: ['report-warehouse-performance'],
    queryFn: () => api.get<WarehousePerformanceRow[]>('/reports/warehouse-performance'),
    staleTime: 30_000,
  })
}
