import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { clsx } from 'clsx'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronDown,
  ClipboardList,
  Factory,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { initials } from '@/lib/format'
import { ROLE_LABELS } from '@/lib/status'

interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  permission?: string
}

interface NavGroup {
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard:read' }],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Orders', to: '/orders', icon: ShoppingCart, permission: 'orders:read' },
      { label: 'Fulfillment', to: '/fulfillment', icon: Truck, permission: 'fulfillment:read' },
      { label: 'Inventory', to: '/inventory', icon: Boxes, permission: 'inventory:read' },
      { label: 'Transfers', to: '/transfers', icon: ArrowLeftRight, permission: 'transfers:read' },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { label: 'Products', to: '/products', icon: Package, permission: 'products:read' },
      { label: 'Warehouses', to: '/warehouses', icon: Warehouse, permission: 'warehouses:read' },
    ],
  },
  {
    label: 'Partners',
    items: [
      { label: 'Customers', to: '/customers', icon: Users, permission: 'customers:read' },
      { label: 'Suppliers', to: '/suppliers', icon: Factory, permission: 'suppliers:read' },
    ],
  },
  {
    label: 'Procurement',
    items: [
      {
        label: 'Purchase orders',
        to: '/purchase-orders',
        icon: ClipboardList,
        permission: 'purchases:read',
      },
    ],
  },
  {
    label: 'Insights',
    items: [
      { label: 'Reports', to: '/reports', icon: BarChart3, permission: 'reports:read' },
      { label: 'Activity', to: '/activity', icon: History, permission: 'dashboard:read' },
    ],
  },
  {
    label: 'Administration',
    items: [{ label: 'Settings', to: '/settings', icon: Settings }],
  },
]

export function AppShell() {
  const { user, initializing, logout, can } = useAuth()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [userMenu, setUserMenu] = useState(false)

  useEffect(() => {
    if (!initializing && !user) {
      void navigate({ to: '/login', search: { redirect: pathname } })
    }
  }, [initializing, user, navigate, pathname])

  // Close the mobile drawer whenever the route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger, not a dependency read.
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!user) return false
        if (user.role.name === 'admin') return true
        if (item.to === '/settings') return can('settings:read') || can('users:read')
        return !item.permission || can(item.permission)
      }),
    })).filter((group) => group.items.length > 0)
  }, [user, can])

  const allItems = visibleGroups.flatMap((group) => group.items)
  const activeItem = [...allItems]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => (item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)))

  if (initializing || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950">
        <div className="flex size-12 items-center justify-center rounded-xl bg-brand-600 shadow-lg shadow-brand-900/40">
          <Boxes className="size-6 text-white" strokeWidth={1.8} />
        </div>
        <div className="h-1 w-32 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/2 animate-[shimmer_1.2s_infinite] rounded-full bg-brand-400" />
        </div>
        <p className="text-xs font-medium tracking-wide text-slate-500">Loading workspace…</p>
      </div>
    )
  }

  const handleLogout = async () => {
    await logout()
    await navigate({ to: '/login', search: { redirect: undefined } })
  }

  return (
    <div className="min-h-screen bg-surface">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-700 focus:shadow-pop"
      >
        Skip to main content
      </a>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col bg-[#0b1220] transition-transform duration-200 lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-white/[0.06] px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-brand-600 shadow-sm shadow-brand-900/50">
            <Boxes className="size-[18px] text-white" strokeWidth={1.9} />
          </div>
          <div className="leading-none">
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-white">StockFlow</p>
            <p className="mt-1 text-[9.5px] font-medium uppercase tracking-[0.16em] text-slate-500">
              Operations
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="ml-auto rounded-md p-1 text-slate-500 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mx-3 mt-3 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5">
          <Building2 className="size-3.5 shrink-0 text-slate-500" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-medium text-slate-300">Northstar Electronics</p>
            <p className="text-[9.5px] text-slate-500">India · 2 warehouses</p>
          </div>
          <ChevronDown className="size-3 text-slate-600" />
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {visibleGroups.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="mb-1.5 px-3 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
                  const Icon = item.icon
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={clsx('nav-item relative', active && 'nav-item-active')}
                    >
                      <Icon
                        className={clsx(
                          'size-4 shrink-0',
                          active ? 'text-brand-300' : 'text-slate-500',
                        )}
                        strokeWidth={1.8}
                      />
                      <span className="truncate">{item.label}</span>
                      {item.to === '/fulfillment' && (
                        <span className="ml-auto rounded bg-brand-500/20 px-1.5 py-0.5 text-[9px] font-bold text-brand-300">
                          LIVE
                        </span>
                      )}
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/[0.06] p-3">
          <div className="rounded-lg bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <p className="text-[10.5px] font-semibold text-slate-300">Demo workspace</p>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-400">
                Live
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              Seeded with 16 SKUs, live orders and a complete movement ledger.
            </p>
          </div>
          <p className="mt-2.5 px-1 text-[9.5px] text-slate-600">StockFlow v1.0.0 · Postgres</p>
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200/70 bg-white/90 px-4 backdrop-blur-md sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </button>

          <div className="hidden items-center gap-1.5 text-xs text-slate-400 sm:flex">
            <span className="font-medium text-slate-500">Workspace</span>
            <span>/</span>
            <span className="font-semibold text-slate-800">{activeItem?.label ?? 'StockFlow'}</span>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-xs text-slate-400 transition hover:border-slate-300 hover:bg-white hover:text-slate-600"
            >
              <Search className="size-3.5" />
              <span className="hidden sm:inline">Search workspace</span>
              <span className="kbd hidden sm:inline-flex">⌘K</span>
            </button>
            <button
              type="button"
              className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell className="size-4" />
              <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-brand-500 ring-2 ring-white" />
            </button>
            <div className="mx-1 h-5 w-px bg-slate-200" />
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenu((open) => !open)}
                className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition hover:bg-slate-100"
              >
                <span className="flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-[10px] font-bold text-white">
                  {initials(user.full_name)}
                </span>
                <span className="hidden text-left md:block">
                  <span className="block text-[11.5px] font-semibold leading-tight text-slate-800">
                    {user.full_name}
                  </span>
                  <span className="block text-[9.5px] leading-tight text-slate-500">
                    {ROLE_LABELS[user.role.name] ?? user.role.name}
                  </span>
                </span>
                <ChevronDown className="size-3.5 text-slate-400" />
              </button>
              {userMenu && (
                <>
                  <button
                    type="button"
                    aria-label="Close user menu"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setUserMenu(false)}
                  />
                  <div className="absolute right-0 top-11 z-50 w-56 animate-slide-up rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop">
                    <div className="border-b border-slate-100 px-2.5 py-2">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {user.full_name}
                      </p>
                      <p className="truncate text-[10.5px] text-slate-500">{user.email}</p>
                    </div>
                    <Link
                      to="/settings"
                      onClick={() => setUserMenu(false)}
                      className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Settings className="size-3.5" /> Account settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <LogOut className="size-3.5" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1560px] px-4 py-6 sm:px-6 lg:px-8"
        >
          <Outlet />
        </main>
      </div>

      {searchOpen && (
        <SearchPalette
          items={allItems}
          onClose={() => setSearchOpen(false)}
          onNavigate={(to) => {
            setSearchOpen(false)
            void navigate({ to })
          }}
        />
      )}
    </div>
  )
}

function SearchPalette({
  items,
  onClose,
  onNavigate,
}: {
  items: NavItem[]
  onClose: () => void
  onNavigate: (to: string) => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const filtered = items.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setIndex((current) => Math.min(current + 1, filtered.length - 1))
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setIndex((current) => Math.max(current - 1, 0))
      }
      if (event.key === 'Enter' && filtered[index]) onNavigate(filtered[index].to)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [filtered, index, onClose, onNavigate])

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Close command palette"
        className="absolute inset-0 cursor-default bg-slate-950/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg animate-slide-up overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="size-4 text-slate-400" />
          <input
            // biome-ignore lint/a11y/noAutofocus: the palette opens from an explicit user shortcut.
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            placeholder="Jump to a module…"
            className="h-12 flex-1 border-0 bg-transparent text-sm outline-none placeholder:text-slate-400"
          />
          <span className="kbd">ESC</span>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              No modules match “{query}”.
            </p>
          )}
          {filtered.map((item, itemIndex) => {
            const Icon = item.icon
            return (
              <button
                key={item.to}
                type="button"
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={() => onNavigate(item.to)}
                className={clsx(
                  'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm',
                  itemIndex === index ? 'bg-brand-50 text-brand-800' : 'text-slate-600',
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
