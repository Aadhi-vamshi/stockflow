import type { OrderStatus, PurchaseOrderStatus, TransferStatus } from '@/types'

export type Tone = 'neutral' | 'info' | 'brand' | 'warning' | 'success' | 'danger'

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone; hint: string }> = {
  pending: { label: 'Pending', tone: 'warning', hint: 'Awaiting confirmation' },
  confirmed: { label: 'Confirmed', tone: 'info', hint: 'Ready to pick' },
  picking: { label: 'Picking', tone: 'brand', hint: 'Being picked in the warehouse' },
  packed: { label: 'Packed', tone: 'brand', hint: 'Packed and ready to ship' },
  shipped: { label: 'Shipped', tone: 'info', hint: 'In transit to the customer' },
  delivered: { label: 'Delivered', tone: 'success', hint: 'Delivered successfully' },
  cancelled: { label: 'Cancelled', tone: 'danger', hint: 'Reservation released' },
}

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; tone: Tone }> = {
  requested: { label: 'Requested', tone: 'warning' },
  approved: { label: 'Approved', tone: 'info' },
  in_transit: { label: 'In transit', tone: 'brand' },
  received: { label: 'Received', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
}

export const PO_STATUS: Record<PurchaseOrderStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  pending_approval: { label: 'Pending approval', tone: 'warning' },
  approved: { label: 'Approved', tone: 'info' },
  partially_received: { label: 'Partially received', tone: 'brand' },
  received: { label: 'Received', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
}

export const MOVEMENT_LABELS: Record<string, string> = {
  initial_stock: 'Initial stock',
  stock_receipt: 'Stock receipt',
  reservation: 'Reservation',
  reservation_release: 'Reservation release',
  shipment: 'Shipment',
  transfer_dispatch: 'Transfer dispatch',
  transfer_receipt: 'Transfer receipt',
  damage: 'Damage',
  correction: 'Correction',
  return: 'Customer return',
}

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  inventory_manager: 'Inventory Manager',
  warehouse_staff: 'Warehouse Staff',
  order_manager: 'Order Manager',
  procurement_manager: 'Procurement Manager',
}

export const ORDER_STEPS: OrderStatus[] = [
  'pending',
  'confirmed',
  'picking',
  'packed',
  'shipped',
  'delivered',
]

export const CARRIERS = [
  'Blue Dart',
  'Delhivery',
  'DTDC',
  'Ecom Express',
  'FedEx',
  'India Post',
  'XpressBees',
]
