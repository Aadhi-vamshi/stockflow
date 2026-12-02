import { expect, test } from '@playwright/test'
import {
  adjustStock,
  apiLogin,
  createProduct,
  getCategories,
  getCustomers,
  getInventory,
  getOrder,
  getWarehouses,
} from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Sales orders', () => {
  test('creates an order in the UI, reserves stock, confirms and cancels it', async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, customers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getCustomers(request, token),
    ])
    expect(customers.items.length, 'demo seed must provide customers').toBeGreaterThan(0)

    const product = await createProduct(request, token, categories[0].id, '000 E2E Order')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]
    const customer = customers.items[0]
    await adjustStock(request, token, product.id, warehouse.id, 30, 'E2E order stock setup')

    await signInWithToken(page, token)
    await page.goto('/orders')
    await page.getByRole('button', { name: 'New order' }).first().click()

    const modal = page.getByRole('dialog', { name: 'New sales order' })
    await expect(modal).toBeVisible()
    await modal.locator('#order-customer').selectOption(String(customer.id))
    await modal.locator('#order-warehouse').selectOption(String(warehouse.id))
    await modal.getByLabel('Order line product').selectOption(String(product.id))
    await modal.getByLabel('Order line quantity').fill('4')
    await modal.getByRole('button', { name: 'Create & reserve' }).click()

    await expect(page).toHaveURL(/\/orders\/\d+$/)
    const orderId = Number(page.url().match(/\/orders\/(\d+)$/)?.[1])
    expect(Number.isFinite(orderId)).toBeTruthy()

    const created = await getOrder(request, token, orderId)
    expect(created.status).toBe('pending')
    expect(created.items[0].quantity).toBe(4)

    const reserved = await getInventory(request, token, product.id, warehouse.id)
    expect(reserved.quantity_reserved).toBe(4)
    expect(reserved.quantity_available).toBe(26)

    await page.getByRole('button', { name: 'Confirm order' }).first().click()
    await expect
      .poll(async () => (await getOrder(request, token, orderId)).status)
      .toBe('confirmed')

    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click()
    const cancelModal = page.getByRole('dialog', { name: 'Cancel order' })
    await cancelModal
      .locator('#cancel-reason')
      .fill('E2E: customer changed their mind before dispatch')
    await cancelModal.getByRole('button', { name: 'Cancel order' }).click()

    await expect
      .poll(async () => (await getOrder(request, token, orderId)).status)
      .toBe('cancelled')
    await expect(page.getByText('Order cancelled').first()).toBeVisible()

    const released = await getInventory(request, token, product.id, warehouse.id)
    expect(released.quantity_reserved).toBe(0)
    expect(released.quantity_available).toBe(30)
  })

  test('refuses to reserve more stock than is available', async ({ request }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, customers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getCustomers(request, token),
    ])
    const product = await createProduct(request, token, categories[0].id, '000 E2E Short')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]
    await adjustStock(request, token, product.id, warehouse.id, 2, 'E2E short stock setup')

    const response = await request.post('/api/orders', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        customer_id: customers.items[0].id,
        warehouse_id: warehouse.id,
        items: [{ product_id: product.id, quantity: 99 }],
        tax_rate: 18,
        shipping_fee: 0,
      },
    })

    expect(response.status()).toBe(409)
    const body = await response.json()
    expect(body.code).toBe('insufficient_stock')
    expect(body.details.requested).toBe(99)
    expect(body.details.available).toBe(2)

    const inventory = await getInventory(request, token, product.id, warehouse.id)
    expect(inventory.quantity_reserved).toBe(0)
  })
})
