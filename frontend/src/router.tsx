import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from '@tanstack/react-router'
import { AppShell } from '@/components/layout/app-shell'
import { getToken } from '@/lib/api'
import { queryClient } from '@/lib/query-client'
import { ActivityPage } from '@/pages/activity'
import { CustomersPage } from '@/pages/customers'
import { DashboardPage } from '@/pages/dashboard'
import { FulfillmentPage } from '@/pages/fulfillment'
import { InventoryPage } from '@/pages/inventory'
import { LoginPage } from '@/pages/login'
import { OrderDetailPage } from '@/pages/order-detail'
import { OrdersPage } from '@/pages/orders'
import { ProductsPage } from '@/pages/products'
import { PurchaseOrderDetailPage } from '@/pages/purchase-order-detail'
import { PurchaseOrdersPage } from '@/pages/purchase-orders'
import { ReportsPage } from '@/pages/reports'
import { SettingsPage } from '@/pages/settings'
import { SuppliersPage } from '@/pages/suppliers'
import { TransfersPage } from '@/pages/transfers'
import { WarehousesPage } from '@/pages/warehouses'

interface RouterContext {
  queryClient: QueryClient
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => <Outlet />,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  component: LoginPage,
})

const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  beforeLoad: ({ location }) => {
    if (!getToken()) {
      throw redirect({ to: '/login', search: { redirect: location.href } })
    }
  },
  component: AppShell,
})

const dashboardRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/',
  component: DashboardPage,
})
const productsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/products',
  component: ProductsPage,
})
const inventoryRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/inventory',
  component: InventoryPage,
})
const warehousesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/warehouses',
  component: WarehousesPage,
})
const ordersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/orders',
  component: OrdersPage,
})
const orderDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/orders/$orderId',
  component: OrderDetailPage,
})
const fulfillmentRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/fulfillment',
  component: FulfillmentPage,
})
const customersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/customers',
  component: CustomersPage,
})
const suppliersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/suppliers',
  component: SuppliersPage,
})
const purchaseOrdersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/purchase-orders',
  component: PurchaseOrdersPage,
})
const purchaseOrderDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/purchase-orders/$poId',
  component: PurchaseOrderDetailPage,
})
const transfersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/transfers',
  component: TransfersPage,
})
const reportsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/reports',
  component: ReportsPage,
})
const activityRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/activity',
  component: ActivityPage,
})
const settingsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/settings',
  component: SettingsPage,
})

const routeTree = rootRoute.addChildren([
  loginRoute,
  authenticatedRoute.addChildren([
    dashboardRoute,
    productsRoute,
    inventoryRoute,
    warehousesRoute,
    ordersRoute,
    orderDetailRoute,
    fulfillmentRoute,
    customersRoute,
    suppliersRoute,
    purchaseOrdersRoute,
    purchaseOrderDetailRoute,
    transfersRoute,
    reportsRoute,
    activityRoute,
    settingsRoute,
  ]),
])

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
