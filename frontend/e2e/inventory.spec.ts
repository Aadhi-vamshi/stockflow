import { expect, test } from '@playwright/test'
import {
  adjustStock,
  apiLogin,
  createProduct,
  getCategories,
  getInventory,
  getWarehouses,
} from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Inventory ledger', () => {
  test('records a manual stock adjustment through the UI and updates on-hand', async ({
    page,
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
    ])
    expect(warehouses.length, 'demo seed must provide at least one warehouse').toBeGreaterThan(0)

    const product = await createProduct(request, token, categories[0].id, '000 E2E Stock')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]

    await signInWithToken(page, token)
    await page.goto('/inventory')

    await page.getByRole('button', { name: 'Adjust stock' }).first().click()
    const modal = page.getByRole('dialog')
    await expect(modal.getByRole('heading', { name: 'Adjust stock' })).toBeVisible()

    await modal.locator('#adjust-product').selectOption(String(product.id))
    await modal.locator('#adjust-warehouse').selectOption(String(warehouse.id))
    await modal.locator('#adjust-type').selectOption('stock_receipt')
    await modal.locator('#adjust-quantity').fill('7')
    await modal.locator('#adjust-min').fill('3')
    await modal
      .locator('#adjust-reason')
      .fill('E2E cycle count: verified seven units on the shelf')

    await modal.getByRole('button', { name: 'Record adjustment' }).click()

    await expect(page.getByText('Stock adjusted')).toBeVisible()
    await expect(modal).toBeHidden()

    const inventory = await getInventory(request, token, product.id, warehouse.id)
    expect(inventory.quantity_on_hand).toBe(7)
    expect(inventory.quantity_available).toBe(7)

    await page.getByPlaceholder('Search product or SKU…').fill(product.sku)
    await expect(page.getByText(product.sku, { exact: false }).first()).toBeVisible()
  })

  test('rejects a negative adjustment that would drive stock below zero', async ({
    request,
  }) => {
    const token = await apiLogin(request)
    const [categories, warehouses] = await Promise.all([
      getCategories(request, token),
      getWarehouses(request, token),
    ])
    const product = await createProduct(request, token, categories[0].id, '000 E2E Guard')
    const warehouse = warehouses.find((item) => item.is_active) ?? warehouses[0]

    await adjustStock(request, token, product.id, warehouse.id, 2, 'E2E guard setup')

    const response = await request.post('/api/inventory/adjust', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        product_id: product.id,
        warehouse_id: warehouse.id,
        movement_type: 'damage',
        quantity: -5,
        reason: 'E2E over-damage attempt',
      },
    })

    expect(response.status()).toBe(409)
    const body = await response.json()
    expect(body.code).toBe('negative_stock')

    const inventory = await getInventory(request, token, product.id, warehouse.id)
    expect(inventory.quantity_on_hand).toBe(2)
  })
})
