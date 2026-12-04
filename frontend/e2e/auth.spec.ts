import { expect, test } from '@playwright/test'
import { ADMIN_EMAIL, ADMIN_PASSWORD } from './support/api'
import { loginViaUi } from './support/auth'

test.describe('Authentication', () => {
  test('redirects unauthenticated visitors to the login page', async ({ page }) => {
    await page.goto('/orders')
    await expect(page).toHaveURL(/\/login/)
    await expect(
      page.getByRole('heading', { name: 'Sign in to your workspace' }),
    ).toBeVisible()
  })

  test('rejects invalid credentials without leaving the login page', async ({ page }) => {
    await page.goto('/login')
    await page.locator('#email').fill(ADMIN_EMAIL)
    await page.locator('#password').fill('DefinitelyWrong@1')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page.getByText('Incorrect email or password')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('signs in, restores the session and signs out', async ({ page }) => {
    await loginViaUi(page)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(
      page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }),
    ).toBeVisible()

    await page.getByRole('button', { name: /Aarav Mehta/ }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login/)

    await page.goto('/inventory')
    await expect(page).toHaveURL(/\/login/)
  })

  test('accepts the documented demo password', async ({ page }) => {
    await loginViaUi(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await expect(page.getByText('Inventory value')).toBeVisible()
  })
})
