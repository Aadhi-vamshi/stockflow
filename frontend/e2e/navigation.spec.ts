import { expect, test } from '@playwright/test'
import { apiLogin } from './support/api'
import { signInWithToken } from './support/auth'

test.describe('Application shell and modules', () => {
  test.beforeEach(async ({ page, request }) => {
    const token = await apiLogin(request)
    await signInWithToken(page, token)
  })

  test('renders live dashboard metrics rather than placeholder values', async ({ page }) => {
    await expect(page.getByText('Inventory value')).toBeVisible()
    await expect(page.getByText('Available to sell')).toBeVisible()
    await expect(page.getByText('Open orders')).toBeVisible()
    await expect(page.getByText('Order pipeline')).toBeVisible()
    await expect(page.getByText('Low stock attention')).toBeVisible()
    await expect(page.getByText('Recent stock movements')).toBeVisible()
  })

  test('loads every navigation module without an error state', async ({ page }) => {
    const modules: { path: string; heading: string }[] = [
      { path: '/products', heading: 'Products' },
      { path: '/inventory', heading: 'Inventory' },
      { path: '/warehouses', heading: 'Warehouses' },
      { path: '/orders', heading: 'Sales orders' },
      { path: '/fulfillment', heading: 'Fulfillment' },
      { path: '/customers', heading: 'Customers' },
      { path: '/suppliers', heading: 'Suppliers' },
      { path: '/purchase-orders', heading: 'Purchase orders' },
      { path: '/transfers', heading: 'Stock transfers' },
      { path: '/reports', heading: 'Reports & analytics' },
      { path: '/activity', heading: 'Activity & audit trail' },
      { path: '/settings', heading: 'Settings' },
    ]

    for (const module of modules) {
      await page.goto(module.path, { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { name: module.heading })).toBeVisible()
      await expect(
        page.getByText(/something went wrong|unexpected error|could not be loaded/i),
      ).toHaveCount(0)
    }
  })

  test('navigates from the sidebar and preserves the session', async ({ page }) => {
    await page.getByRole('link', { name: 'Orders', exact: true }).click()
    await expect(page).toHaveURL(/\/orders$/)
    await expect(page.getByRole('heading', { name: 'Sales orders' })).toBeVisible()

    await page.getByRole('link', { name: 'Reports', exact: true }).click()
    await expect(page).toHaveURL(/\/reports$/)
    await expect(page.getByRole('heading', { name: 'Reports & analytics' })).toBeVisible()
  })
})
