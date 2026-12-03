// Shared API types mirroring the FastAPI Pydantic schemas.

export type RoleName =
  | 'admin'
  | 'inventory_manager'
  | 'warehouse_staff'
  | 'order_manager'
  | 'procurement_manager'

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'picking'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'

export type TransferStatus = 'requested' | 'approved' | 'in_transit' | 'received' | 'cancelled'

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'partially_received'
  | 'received'
  | 'cancelled'

export type MovementType =
  | 'initial_stock'
  | 'stock_receipt'
  | 'reservation'
  | 'reservation_release'
  | 'shipment'
  | 'transfer_dispatch'
  | 'transfer_receipt'
  | 'damage'
  | 'correction'
  | 'return'

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface Role {
  id: number
  name: RoleName
  description: string
  permissions: string[]
}

export interface User {
  id: number
  email: string
  full_name: string
  role: Role
  is_active: boolean
  last_login_at: string | null
  created_at: string
  updated_at: string
}

export interface Category {
  id: number
  name: string
  description: string
  product_count: number
}

export interface ProductBrief {
  id: number
  sku: string
  name: string
}

export interface Product {
  id: number
  sku: string
  name: string
  description: string
  category: Category
  cost_price: number
  selling_price: number
  unit: string
  is_archived: boolean
  created_at: string
  updated_at: string
  total_on_hand: number
  total_reserved: number
  total_available: number
  warehouse_count: number
  is_low_stock: boolean
}

export interface WarehouseBrief {
  id: number
  code: string
  name: string
  city: string
}

export interface Warehouse extends Omit<WarehouseBrief, 'city'> {
  city: string
  address_line1: string
  address_line2: string
  state: string
  postal_code: string
  country: string
  contact_name: string
  phone: string
  email: string
  is_active: boolean
  created_at: string
  updated_at: string
  sku_count: number
  units_on_hand: number
  units_reserved: number
  low_stock_count: number
  inventory_value: number
}

export interface Inventory {
  id: number
  product_id: number
  warehouse_id: number
  product: ProductBrief
  warehouse: WarehouseBrief
  quantity_on_hand: number
  quantity_reserved: number
  quantity_available: number
  min_stock_level: number
  is_low_stock: boolean
  updated_at: string
}

export interface ProductDetail extends Product {
  stock_levels: Inventory[]
}

export interface Movement {
  id: number
  product_id: number
  warehouse_id: number
  movement_type: MovementType
  quantity: number
  reserved_delta: number
  quantity_after: number
  reference_type: string | null
  reference_id: number | null
  reference_number: string | null
  reason: string | null
  created_at: string
  product: ProductBrief
  warehouse: WarehouseBrief
  user_name: string | null
}

export interface Customer {
  id: number
  code: string
  name: string
  company: string
  email: string
  phone: string
  address_line1: string
  city: string
  state: string
  postal_code: string
  country: string
  notes: string
  is_active: boolean
  created_at: string
  order_count: number
  total_spend: number
}

export interface CustomerBrief {
  id: number
  code: string
  name: string
  company: string
  email: string
  phone: string
}

export interface Supplier {
  id: number
  code: string
  name: string
  contact_name: string
  email: string
  phone: string
  address_line1: string
  city: string
  state: string
  postal_code: string
  country: string
  payment_terms: string
  notes: string
  is_active: boolean
  created_at: string
  purchase_order_count: number
  total_purchases: number
}

export interface SupplierBrief {
  id: number
  code: string
  name: string
}

export interface OrderItem {
  id: number
  product_id: number
  quantity: number
  picked_quantity: number
  unit_price: number
  line_total: number
  product: ProductBrief
}

export interface Shipment {
  id: number
  shipment_number: string
  carrier: string
  tracking_number: string
  status: 'pending' | 'in_transit' | 'delivered'
  notes: string
  shipped_at: string | null
  delivered_at: string | null
}

export interface Order {
  id: number
  order_number: string
  customer: CustomerBrief
  warehouse: WarehouseBrief
  status: OrderStatus
  subtotal: number
  tax_rate: number
  tax_amount: number
  shipping_fee: number
  total_amount: number
  notes: string
  items: OrderItem[]
  shipment: Shipment | null
  created_at: string
  updated_at: string
  confirmed_at: string | null
  packing_started_at: string | null
  packed_at: string | null
  shipped_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  created_by_name: string | null
}

export interface OrderListItem {
  id: number
  order_number: string
  customer: CustomerBrief
  warehouse: WarehouseBrief
  status: OrderStatus
  total_amount: number
  item_count: number
  total_units: number
  created_at: string
  shipped_at: string | null
  delivered_at: string | null
}

export interface PurchaseOrderItem {
  id: number
  product_id: number
  quantity_ordered: number
  quantity_received: number
  unit_cost: number
  line_total: number
  product: ProductBrief
}

export interface PurchaseOrder {
  id: number
  po_number: string
  supplier: SupplierBrief
  warehouse: WarehouseBrief
  status: PurchaseOrderStatus
  order_date: string
  expected_date: string | null
  subtotal: number
  tax_amount: number
  shipping_fee: number
  total_amount: number
  notes: string
  items: PurchaseOrderItem[]
  created_at: string
  approved_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  created_by_name: string | null
}

export interface TransferItem {
  id: number
  product_id: number
  quantity: number
  product: ProductBrief
}

export interface Transfer {
  id: number
  transfer_number: string
  source_warehouse: WarehouseBrief
  destination_warehouse: WarehouseBrief
  status: TransferStatus
  notes: string
  items: TransferItem[]
  created_at: string
  updated_at: string
  approved_at: string | null
  dispatched_at: string | null
  received_at: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  total_units: number
}

export interface DashboardSummary {
  total_products: number
  active_products: number
  archived_products: number
  total_warehouses: number
  active_warehouses: number
  units_on_hand: number
  units_reserved: number
  units_available: number
  inventory_value: number
  retail_value: number
  low_stock_count: number
  pending_orders: number
  confirmed_orders: number
  picking_orders: number
  packed_orders: number
  shipped_orders: number
  orders_today: number
  orders_30d: number
  revenue_30d: number
  open_purchase_orders: number
  customers_count: number
  suppliers_count: number
  transfers_in_transit: number
}

export interface OrderTrendPoint {
  date: string
  orders: number
  revenue: number
}

export interface StatusCount {
  status: string
  count: number
}

export interface WarehousePerformance {
  warehouse_id: number
  code: string
  name: string
  city: string
  orders: number
  units_shipped: number
  revenue: number
  inventory_value: number
  low_stock_count: number
}

export interface LowStockItem {
  product_id: number
  sku: string
  product_name: string
  warehouse_id: number
  warehouse_name: string
  quantity_on_hand: number
  quantity_reserved: number
  quantity_available: number
  min_stock_level: number
  shortage: number
  unit_cost: number
}

export interface TopProduct {
  product_id: number
  sku: string
  name: string
  units_sold: number
  revenue: number
}

export interface Dashboard {
  summary: DashboardSummary
  order_trend: OrderTrendPoint[]
  status_breakdown: StatusCount[]
  warehouse_performance: WarehousePerformance[]
  low_stock: LowStockItem[]
  recent_movements: Movement[]
  recent_orders: OrderListItem[]
  top_products: TopProduct[]
}

export interface ValuationRow {
  product_id: number
  sku: string
  product_name: string
  category: string
  warehouse_id: number
  warehouse_name: string
  quantity_on_hand: number
  quantity_reserved: number
  quantity_available: number
  unit_cost: number
  unit_price: number
  cost_value: number
  retail_value: number
}

export interface ValuationReport {
  rows: ValuationRow[]
  total_units: number
  total_cost_value: number
  total_retail_value: number
  potential_margin: number
}

export interface WarehouseStockRow {
  warehouse_id: number
  code: string
  name: string
  city: string
  sku_count: number
  units_on_hand: number
  units_reserved: number
  units_available: number
  low_stock_count: number
  inventory_value: number
}

export interface OrderVolumeRow {
  period: string
  orders: number
  units: number
  revenue: number
  cancelled: number
}

export interface BestSellerRow {
  product_id: number
  sku: string
  name: string
  category: string
  units_sold: number
  orders: number
  revenue: number
}

export interface PurchaseHistoryRow {
  purchase_order_id: number
  po_number: string
  supplier: string
  warehouse: string
  status: PurchaseOrderStatus
  order_date: string
  units_ordered: number
  units_received: number
  total_amount: number
}

export interface FulfillmentPerformance {
  total_orders: number
  delivered_orders: number
  cancelled_orders: number
  cancelled_rate: number
  avg_confirm_to_ship_hours: number | null
  avg_ship_to_deliver_hours: number | null
  avg_total_cycle_hours: number | null
  shipments_by_carrier: { carrier: string; shipments: number }[]
  status_counts: StatusCount[]
}

export interface WarehousePerformanceRow {
  warehouse_id: number
  code: string
  name: string
  orders: number
  delivered_orders: number
  units_shipped: number
  revenue: number
  avg_ship_hours: number | null
  inventory_value: number
  low_stock_count: number
}

export interface ActivityEntry {
  id: number
  action: string
  entity_type: string
  entity_id: number | null
  user_email: string
  details: Record<string, unknown>
  created_at: string
}

export interface SystemInfo {
  name: string
  version: string
  environment: string
  api_prefix: string
  database: string
  authentication: string
  demo_data_enabled: boolean
  docs_url: string
}

export interface PublicInfo {
  name: string
  version: string
  demo_data_enabled: boolean
}

export interface TokenResponse {
  access_token: string
  token_type: string
  user: User
}
