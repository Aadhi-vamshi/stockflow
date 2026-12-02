import { expect, type APIRequestContext } from '@playwright/test'

export const ADMIN_EMAIL = 'admin@stockflow.dev'
export const ADMIN_PASSWORD = 'Admin@12345'
export const API_PREFIX = '/api'

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface Warehouse {
  id: number
  code: string
  name: string
  is_active: boolean
}

export interface Category {
  id: number
  name: string
}

export interface Customer {
  id: number
  name: string
  email: string
}

export interface Supplier {
  id: number
  name: string
  email: string
}

export interface Product {
  id: number
  sku: string
  name: string
  category: Category
  selling_price: number
  cost_price: number
}

export interface InventoryRow {
  id: number
  product_id: number
  warehouse_id: number
  quantity_on_hand: number
  quantity_reserved: number
  quantity_available: number
}

export interface OrderItem {
  id: number
  product_id: number
  quantity: number
  picked_quantity: number
}

export interface Order {
  id: number
  order_number: string
  status: string
  items: OrderItem[]
}

export interface Transfer {
  id: number
  transfer_number: string
  status: string
  notes: string
  total_units: number
}

export interface PurchaseOrder {
  id: number
  po_number: string
  status: string
  items: { id: number; quantity_ordered: number; quantity_received: number }[]
}

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase()
}

export async function apiLogin(
  request: APIRequestContext,
  email = ADMIN_EMAIL,
  password = ADMIN_PASSWORD,
): Promise<string> {
  const response = await request.post(`${API_PREFIX}/auth/login`, {
    data: { email, password },
  })
  const body = await response.text()
  expect(response.status(), `login failed: ${body}`).toBe(200)
  return JSON.parse(body).access_token as string
}

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` }
}

export async function apiGet<T>(
  request: APIRequestContext,
  token: string,
  path: string,
): Promise<T> {
  const response = await request.get(`${API_PREFIX}${path}`, { headers: authHeaders(token) })
  const body = await response.text()
  expect(response.ok(), `GET ${path} failed (${response.status()}): ${body}`).toBeTruthy()
  return JSON.parse(body) as T
}

export async function apiPost<T>(
  request: APIRequestContext,
  token: string,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await request.post(`${API_PREFIX}${path}`, {
    headers: authHeaders(token),
    data,
  })
  const body = await response.text()
  expect(response.ok(), `POST ${path} failed (${response.status()}): ${body}`).toBeTruthy()
  return JSON.parse(body) as T
}

export async function getWarehouses(request: APIRequestContext, token: string) {
  return apiGet<Warehouse[]>(request, token, '/warehouses')
}

export async function getCategories(request: APIRequestContext, token: string) {
  return apiGet<Category[]>(request, token, '/categories')
}

export async function getCustomers(request: APIRequestContext, token: string) {
  return apiGet<Page<Customer>>(request, token, '/customers?page=1&page_size=100')
}

export async function getSuppliers(request: APIRequestContext, token: string) {
  return apiGet<Page<Supplier>>(request, token, '/suppliers?page=1&page_size=100')
}

export async function createProduct(
  request: APIRequestContext,
  token: string,
  categoryId: number,
  label = 'E2E Product',
): Promise<Product> {
  const suffix = uniqueSuffix()
  return apiPost<Product>(request, token, '/products', {
    sku: `E2E-${suffix}`,
    name: `${label} ${suffix}`,
    description: 'Created by the Playwright suite.',
    category_id: categoryId,
    cost_price: 25,
    selling_price: 49,
    unit: 'unit',
  })
}

export async function adjustStock(
  request: APIRequestContext,
  token: string,
  productId: number,
  warehouseId: number,
  quantity: number,
  reason = 'E2E stock setup',
) {
  return apiPost<InventoryRow>(request, token, '/inventory/adjust', {
    product_id: productId,
    warehouse_id: warehouseId,
    movement_type: 'initial_stock',
    quantity,
    reason,
    min_stock_level: 1,
  })
}

export async function getInventory(
  request: APIRequestContext,
  token: string,
  productId: number,
  warehouseId: number,
): Promise<InventoryRow> {
  const row = await findInventory(request, token, productId, warehouseId)
  expect(row, `inventory row for product ${productId} in warehouse ${warehouseId}`).toBeTruthy()
  return row as InventoryRow
}

export async function findInventory(
  request: APIRequestContext,
  token: string,
  productId: number,
  warehouseId: number,
): Promise<InventoryRow | undefined> {
  const page = await apiGet<Page<InventoryRow>>(
    request,
    token,
    `/inventory?page=1&page_size=100&include_zero=true&warehouse_id=${warehouseId}`,
  )
  return page.items.find((item) => item.product_id === productId)
}

export async function createOrder(
  request: APIRequestContext,
  token: string,
  customerId: number,
  warehouseId: number,
  productId: number,
  quantity: number,
  notes = 'E2E order',
): Promise<Order> {
  return apiPost<Order>(request, token, '/orders', {
    customer_id: customerId,
    warehouse_id: warehouseId,
    items: [{ product_id: productId, quantity }],
    notes,
    tax_rate: 18,
    shipping_fee: 0,
  })
}

export async function getOrder(request: APIRequestContext, token: string, orderId: number) {
  return apiGet<Order>(request, token, `/orders/${orderId}`)
}

export async function createTransfer(
  request: APIRequestContext,
  token: string,
  sourceWarehouseId: number,
  destinationWarehouseId: number,
  productId: number,
  quantity: number,
  notes: string,
): Promise<Transfer> {
  return apiPost<Transfer>(request, token, '/transfers', {
    source_warehouse_id: sourceWarehouseId,
    destination_warehouse_id: destinationWarehouseId,
    notes,
    items: [{ product_id: productId, quantity }],
  })
}

export async function createPurchaseOrder(
  request: APIRequestContext,
  token: string,
  supplierId: number,
  warehouseId: number,
  productId: number,
  quantity: number,
  unitCost = 20,
): Promise<PurchaseOrder> {
  return apiPost<PurchaseOrder>(request, token, '/purchase-orders', {
    supplier_id: supplierId,
    warehouse_id: warehouseId,
    notes: 'E2E purchase order',
    tax_rate: 18,
    shipping_fee: 0,
    items: [{ product_id: productId, quantity_ordered: quantity, unit_cost: unitCost }],
  })
}
