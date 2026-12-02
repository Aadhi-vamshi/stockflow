import { expect, test } from '@playwright/test'
import {
  adjustStock,
  apiLogin,
  apiPost,
  createOrder,
  createProduct,
  getCategories,
  getCustomers,
  getInventory,
  getOrder,
  getWarehouses,
} from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Fulfillment lifecycle', () => {
  test('picks, packs, ships and delivers an order, deducting stock exactly once', async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, customers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getCustomers(request, token),
    ])
    const product = await createProduct(request, token, categories[0].id, '000 E2E Fulfil')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]
    await adjustStock(request, token, product.id, warehouse.id, 20, 'E2E fulfillment setup')

    const order = await createOrder(
      request,
      token,
      customers.items[0].id,
      warehouse.id,
      product.id,
      5,
      'E2E fulfillment order',
    )
    await apiPost(request, token, `/orders/${order.id}/status`, { status: 'confirmed' })

    await signInWithToken(page, token)
    await page.goto(`/orders/${order.id}`)
    await expect(page.getByRole('heading', { name: order.order_number })).toBeVisible()

    await page.getByRole('button', { name: 'Start picking' }).first().click()
    const pickModal = page.getByRole('dialog', { name: 'Pick order' })
    await pickModal.getByRole('button', { name: 'Pick all' }).click()
    await pickModal.getByRole('button', { name: 'Complete picking & pack' }).click()

    await expect
      .poll(async () => (await getOrder(request, token, order.id)).status)
      .toBe('packed')
    await expect(page.getByRole('button', { name: 'Ship order' }).first()).toBeVisible()

    await page.getByRole('button', { name: 'Ship order' }).first().click()
    const shipModal = page.getByRole('dialog', { name: 'Ship order' })
    await shipModal.getByRole('button', { name: 'Create shipment' }).click()

    await expect
      .poll(async () => (await getOrder(request, token, order.id)).status)
      .toBe('shipped')

    const shipped = await getInventory(request, token, product.id, warehouse.id)
    expect(shipped.quantity_on_hand).toBe(15)
    expect(shipped.quantity_reserved).toBe(0)

    await page.getByRole('button', { name: 'Mark delivered' }).first().click()
    const deliverModal = page.getByRole('dialog', { name: 'Mark order delivered?' })
    await deliverModal.getByRole('button', { name: 'Mark delivered' }).click()

    await expect
      .poll(async () => (await getOrder(request, token, order.id)).status)
      .toBe('delivered')
    await expect(page.getByText('Delivered').first()).toBeVisible()

    const delivered = await getInventory(request, token, product.id, warehouse.id)
    expect(delivered.quantity_on_hand).toBe(15)
  })

  test('blocks shipping an order that has not been fully picked', async ({ request }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, customers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getCustomers(request, token),
    ])
    const product = await createProduct(request, token, categories[0].id, '000 E2E Guard2')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]
    await adjustStock(request, token, product.id, warehouse.id, 5, 'E2E guard2 setup')
    const order = await createOrder(
      request,
      token,
      customers.items[0].id,
      warehouse.id,
      product.id,
      2,
      'E2E guard2 order',
    )
    await apiPost(request, token, `/orders/${order.id}/status`, { status: 'confirmed' })

    const response = await request.post(`/api/fulfillment/orders/${order.id}/ship`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { carrier: 'BlueDart' },
    })
    expect(response.status()).toBe(409)
    const body = await response.json()
    expect(body.code).toBe('invalid_transition')

    const unchanged = await getOrder(request, token, order.id)
    expect(unchanged.status).toBe('confirmed')
  })
})
