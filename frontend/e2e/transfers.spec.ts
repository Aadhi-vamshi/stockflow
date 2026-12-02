import { expect, test } from '@playwright/test'
import {
  adjustStock,
  apiGet,
  apiLogin,
  apiPost,
  createProduct,
  getCategories,
  getInventory,
  getWarehouses,
  type Transfer,
} from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Stock transfers', () => {
  test('requests, approves, dispatches and receives a transfer through the UI', async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
    ])
    const active = warehouses.filter((item) => item.is_active)
    expect(active.length, 'demo seed must provide two active warehouses').toBeGreaterThan(1)

    const [source, destination] = active
    const product = await createProduct(request, token, categories[0].id, '000 E2E Transfer')
    await adjustStock(request, token, product.id, source.id, 12, 'E2E transfer setup')

    await signInWithToken(page, token)
    await page.goto('/transfers')
    await page.getByRole('button', { name: 'New transfer' }).first().click()

    const createModal = page.getByRole('dialog', { name: 'New stock transfer' })
    await createModal.locator('#transfer-source').selectOption(String(source.id))
    await createModal.locator('#transfer-destination').selectOption(String(destination.id))
    await createModal.getByLabel('Transfer line product').selectOption(String(product.id))
    await createModal.getByLabel('Transfer line quantity').fill('5')
    await createModal
      .locator('#transfer-notes')
      .fill('E2E replenishment movement between warehouses')

    const [createResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/transfers') && response.request().method() === 'POST',
      ),
      createModal.getByRole('button', { name: 'Request transfer' }).click(),
    ])
    expect(createResponse.status()).toBe(201)
    const transfer = (await createResponse.json()) as Transfer
    expect(transfer.status).toBe('requested')

    await expect(createModal).toBeHidden()
    await page.getByRole('button', { name: transfer.transfer_number }).click()

    const detail = page.getByRole('dialog', { name: transfer.transfer_number })
    await expect(detail).toBeVisible()

    await detail.getByRole('button', { name: 'Approve transfer' }).click()
    const approveDialog = page.getByRole('dialog', { name: 'Approve transfer?' })
    await approveDialog.getByRole('button', { name: 'Approve transfer' }).click()
    await expect
      .poll(async () => (await apiGet<Transfer>(request, token, `/transfers/${transfer.id}`)).status)
      .toBe('approved')

    await detail.getByRole('button', { name: 'Dispatch stock' }).click()
    const dispatchDialog = page.getByRole('dialog', { name: 'Dispatch transfer?' })
    await dispatchDialog.getByRole('button', { name: 'Dispatch', exact: true }).click()
    await expect
      .poll(async () => (await apiGet<Transfer>(request, token, `/transfers/${transfer.id}`)).status)
      .toBe('in_transit')

    await detail.getByRole('button', { name: 'Receive transfer' }).click()
    const receiveDialog = page.getByRole('dialog', { name: 'Receive transfer?' })
    await receiveDialog.getByRole('button', { name: 'Receive', exact: true }).click()
    await expect
      .poll(async () => (await apiGet<Transfer>(request, token, `/transfers/${transfer.id}`)).status)
      .toBe('received')

    const atSource = await getInventory(request, token, product.id, source.id)
    const atDestination = await getInventory(request, token, product.id, destination.id)
    expect(atSource.quantity_on_hand).toBe(7)
    expect(atDestination.quantity_on_hand).toBe(5)
  })

  test('cannot dispatch a transfer before it is approved', async ({ request }) => {
    const token = await apiLogin(request)
    const [categories, warehouses] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
    ])
    const active = warehouses.filter((item) => item.is_active)
    const [source, destination] = active
    const product = await createProduct(request, token, categories[0].id, '000 E2E Guard3')
    await adjustStock(request, token, product.id, source.id, 3, 'E2E guard3 setup')

    const transfer = await apiPost<Transfer>(request, token, '/transfers', {
      source_warehouse_id: source.id,
      destination_warehouse_id: destination.id,
      notes: 'E2E guard3 transfer',
      items: [{ product_id: product.id, quantity: 2 }],
    })

    const response = await request.post(`/api/transfers/${transfer.id}/dispatch`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    expect(response.status()).toBe(409)

    const unchanged = await getInventory(request, token, product.id, source.id)
    expect(unchanged.quantity_on_hand).toBe(3)
  })
})
