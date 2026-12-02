import { expect, test } from '@playwright/test'
import {
  apiGet,
  apiLogin,
  createProduct,
  getCategories,
  getInventory,
  getSuppliers,
  getWarehouses,
  findInventory,
  type PurchaseOrder,
} from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Purchase orders', () => {
  test('creates a purchase order in the UI, approves it and receives stock', async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, suppliers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getSuppliers(request, token),
    ])
    expect(suppliers.items.length, 'demo seed must provide suppliers').toBeGreaterThan(0)

    const product = await createProduct(request, token, categories[0].id, '000 E2E Purchase')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]
    const supplier = suppliers.items[0]

    await signInWithToken(page, token)
    await page.goto('/purchase-orders')
    await page.getByRole('button', { name: 'New purchase order' }).first().click()

    const createModal = page.getByRole('dialog', { name: 'New purchase order' })
    await createModal.locator('#po-supplier').selectOption(String(supplier.id))
    await createModal.locator('#po-warehouse').selectOption(String(warehouse.id))
    await createModal.getByLabel('Purchase order line product').selectOption(String(product.id))
    await createModal.getByLabel('Purchase order line quantity').fill('8')
    await createModal
      .locator('#po-notes')
      .fill('E2E replenishment purchase order for warehouse restock')

    await createModal.getByRole('button', { name: 'Create draft' }).click()

    await expect(page).toHaveURL(/\/purchase-orders\/\d+$/)
    const poId = Number(page.url().match(/\/purchase-orders\/(\d+)$/)?.[1])
    expect(Number.isFinite(poId)).toBeTruthy()

    const draft = await apiGet<PurchaseOrder>(request, token, `/purchase-orders/${poId}`)
    expect(draft.status).toBe('draft')
    await expect(page.getByRole('heading', { name: draft.po_number })).toBeVisible()

    await page.getByRole('button', { name: 'Submit for approval' }).click()
    await expect
      .poll(
        async () =>
          (await apiGet<PurchaseOrder>(request, token, `/purchase-orders/${poId}`)).status,
      )
      .toBe('pending_approval')

    await page.getByRole('button', { name: 'Approve order' }).click()
    const approveDialog = page.getByRole('dialog', { name: 'Approve purchase order?' })
    await approveDialog.getByRole('button', { name: 'Approve order' }).click()
    await expect
      .poll(
        async () =>
          (await apiGet<PurchaseOrder>(request, token, `/purchase-orders/${poId}`)).status,
      )
      .toBe('approved')

    await page.getByRole('button', { name: 'Receive stock' }).click()
    const receiveModal = page.getByRole('dialog', { name: 'Receive stock' })
    await receiveModal.getByRole('button', { name: 'Receive all' }).click()
    await receiveModal.getByRole('button', { name: 'Confirm receipt' }).click()
    await expect
      .poll(
        async () =>
          (await apiGet<PurchaseOrder>(request, token, `/purchase-orders/${poId}`)).status,
      )
      .toBe('received')

    const inventory = await getInventory(request, token, product.id, warehouse.id)
    expect(inventory.quantity_on_hand).toBe(8)
  })

  test('cannot receive stock against a draft purchase order', async ({ request }) => {
    const token = await apiLogin(request)
    const [categories, warehouses, suppliers] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
      getSuppliers(request, token),
    ])
    const product = await createProduct(request, token, categories[0].id, '000 E2E Guard4')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]

    const po = await request
      .post('/api/purchase-orders', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          supplier_id: suppliers.items[0].id,
          warehouse_id: warehouse.id,
          tax_rate: 18,
          shipping_fee: 0,
          notes: 'E2E guard4 purchase order',
          items: [{ product_id: product.id, quantity_ordered: 4, unit_cost: 10 }],
        },
      })
      .then((response) => response.json() as Promise<PurchaseOrder>)

    const response = await request.post(`/api/purchase-orders/${po.id}/receive`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { items: [{ item_id: po.items[0].id, quantity: 4 }] },
    })
    expect(response.status()).toBe(409)

    const inventory = await findInventory(request, token, product.id, warehouse.id)
    expect(inventory?.quantity_on_hand ?? 0).toBe(0)
  })
})
