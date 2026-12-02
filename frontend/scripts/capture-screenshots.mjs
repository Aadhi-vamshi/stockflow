/**
 * Capture real product screenshots from a running StockFlow instance.
 *
 * Usage (backend on 8002 with seeded demo data, frontend on 5174):
 *   node scripts/capture-screenshots.mjs
 *
 * Override with BACKEND_URL / FRONTEND_URL. Output: ../docs/screenshots.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.resolve(here, '../../docs/screenshots')
const backend = process.env.BACKEND_URL ?? 'http://127.0.0.1:8002'
const frontend = process.env.FRONTEND_URL ?? 'http://127.0.0.1:5174'
const email = process.env.DEMO_ADMIN_EMAIL ?? 'admin@stockflow.dev'
const password = process.env.DEMO_ADMIN_PASSWORD ?? 'Admin@12345'

fs.mkdirSync(outDir, { recursive: true })

async function api(pathname) {
  const login = await fetch(`${backend}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!login.ok) throw new Error(`Login failed: ${login.status} ${await login.text()}`)
  const { access_token: token } = await login.json()
  const response = await fetch(`${backend}/api${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`GET ${pathname} failed: ${response.status}`)
  return { token, body: await response.json() }
}

const { token } = await api('/auth/me')
const orders = await api('/orders?page=1&page_size=50')
const order =
  orders.body.items.find((item) => item.status === 'delivered') ?? orders.body.items[0]
const purchaseOrders = await api('/purchase-orders?page=1&page_size=50')
const purchaseOrder =
  purchaseOrders.body.items.find((item) => item.status === 'received') ??
  purchaseOrders.body.items[0]

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
})
await context.addInitScript((value) => {
  window.localStorage.setItem('stockflow.token', value)
}, token)
const page = await context.newPage()

async function capture(name, url, readyText) {
  await page.goto(`${frontend}${url}`, { waitUntil: 'networkidle', timeout: 60_000 })
  if (readyText) {
    await page.getByText(readyText, { exact: false }).first().waitFor({ timeout: 20_000 })
  }
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(outDir, `${name}.png`) })
  console.log(`captured ${name}.png`)
}

await capture('dashboard', '/', 'Order pipeline')
await capture('orders', '/orders', 'Sales orders')
if (order) await capture('order-detail', `/orders/${order.id}`, order.order_number)
await capture('fulfillment', '/fulfillment', 'Fulfillment')
await capture('inventory', '/inventory', 'Stock levels')
await capture('reports', '/reports', 'Order volume')
await capture('transfers', '/transfers', 'Stock transfers')
await capture('purchase-orders', '/purchase-orders', 'Purchase orders')
if (purchaseOrder) {
  await capture(
    'purchase-order-detail',
    `/purchase-orders/${purchaseOrder.id}`,
    purchaseOrder.po_number,
  )
}
await capture('products', '/products', 'Products')
await capture('activity', '/activity', 'Activity & audit trail')
await capture('settings', '/settings', 'Settings')

await browser.close()
console.log(`Screenshots written to ${outDir}`)
