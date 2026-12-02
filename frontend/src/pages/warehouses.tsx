import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  CheckCircle2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Power,
  ShieldCheck,
  Warehouse as WarehouseIcon,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useMemo, useState } from 'react'
import { PageHeader, SectionCard, StatCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Skeleton } from '@/components/ui/data'
import { Field, Input, SearchInput, Select } from '@/components/ui/input'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { ProgressBar } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCompact, formatCurrency, formatNumber } from '@/lib/format'
import { useWarehouses } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { Warehouse } from '@/types'

interface WarehouseForm {
  code: string
  name: string
  address_line1: string
  address_line2: string
  city: string
  state: string
  postal_code: string
  country: string
  contact_name: string
  phone: string
  email: string
}

const EMPTY: WarehouseForm = {
  code: '',
  name: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
  contact_name: '',
  phone: '',
  email: '',
}

export function WarehousesPage() {
  const { can } = useAuth()
  const canWrite = can('warehouses:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Warehouse | null>(null)
  const [toggleTarget, setToggleTarget] = useState<Warehouse | null>(null)

  const warehouses = useWarehouses({ include_inactive: true })

  const filtered = useMemo(() => {
    const rows = warehouses.data ?? []
    return rows.filter((warehouse) => {
      if (!showInactive && !warehouse.is_active) return false
      if (!search) return true
      const needle = search.toLowerCase()
      return (
        warehouse.name.toLowerCase().includes(needle) ||
        warehouse.code.toLowerCase().includes(needle) ||
        warehouse.city.toLowerCase().includes(needle)
      )
    })
  }, [warehouses.data, search, showInactive])

  const totals = useMemo(() => {
    const rows = warehouses.data ?? []
    return {
      active: rows.filter((warehouse) => warehouse.is_active).length,
      units: rows.reduce((sum, warehouse) => sum + warehouse.units_on_hand, 0),
      value: rows.reduce((sum, warehouse) => sum + warehouse.inventory_value, 0),
      low: rows.reduce((sum, warehouse) => sum + warehouse.low_stock_count, 0),
    }
  }, [warehouses.data])

  const toggle = useMutation({
    mutationFn: (warehouse: Warehouse) =>
      api.patch(`/warehouses/${warehouse.id}`, { is_active: !warehouse.is_active }),
    onSuccess: (_data, warehouse) => {
      toast.notify(
        warehouse.is_active ? 'Warehouse deactivated' : 'Warehouse reactivated',
        'success',
        warehouse.name,
      )
      setToggleTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['warehouses'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (error) => toast.notify('Could not update warehouse', 'error', errorMessage(error)),
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Warehouses"
        description="Physical locations, contact details and live stock distribution across the network."
        breadcrumb="Catalogue"
        actions={
          canWrite ? (
            <Button
              icon={<Plus className="size-3.5" />}
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              New warehouse
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active warehouses"
          value={totals.active}
          hint={`${warehouses.data?.length ?? 0} total locations`}
          icon={Building2}
          tone="brand"
          loading={warehouses.isLoading}
        />
        <StatCard
          label="Units stored"
          value={formatNumber(totals.units)}
          hint="on hand across network"
          icon={Package}
          tone="sky"
          loading={warehouses.isLoading}
        />
        <StatCard
          label="Network stock value"
          value={formatCompact(totals.value)}
          hint="at cost"
          icon={ShieldCheck}
          tone="emerald"
          loading={warehouses.isLoading}
        />
        <StatCard
          label="Low stock alerts"
          value={formatNumber(totals.low)}
          hint="across all locations"
          icon={MapPin}
          tone="amber"
          loading={warehouses.isLoading}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search warehouses by name, code or city…"
          className="sm:max-w-sm"
        />
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(event) => setShowInactive(event.target.checked)}
            className="size-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Show inactive
        </label>
        <span className="text-[10.5px] text-slate-400">
          {filtered.length} location{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {warehouses.isError ? (
        <SectionCard>
          <ErrorState
            message={errorMessage(warehouses.error)}
            onRetry={() => void warehouses.refetch()}
          />
        </SectionCard>
      ) : warehouses.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((index) => (
            <Skeleton key={index} className="h-72 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((warehouse) => (
            <div
              key={warehouse.id}
              className={`group overflow-hidden rounded-xl border bg-white shadow-card transition hover:shadow-pop ${
                warehouse.is_active ? 'border-slate-200/80' : 'border-slate-200/60 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <WarehouseIcon className="size-5" strokeWidth={1.7} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-sm font-semibold text-slate-900">
                        {warehouse.name}
                      </h2>
                      {warehouse.is_active ? (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Inactive</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[10.5px] text-slate-400">
                      {warehouse.code}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                      <MapPin className="size-3" />
                      {warehouse.address_line1}, {warehouse.city} {warehouse.postal_code}
                    </p>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(warehouse)
                        setFormOpen(true)
                      }}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      aria-label="Edit warehouse"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToggleTarget(warehouse)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      aria-label={
                        warehouse.is_active ? 'Deactivate warehouse' : 'Activate warehouse'
                      }
                    >
                      <Power className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
                {[
                  { label: 'SKUs', value: formatNumber(warehouse.sku_count) },
                  { label: 'On hand', value: formatNumber(warehouse.units_on_hand) },
                  { label: 'Reserved', value: formatNumber(warehouse.units_reserved) },
                  { label: 'Value', value: formatCompact(warehouse.inventory_value) },
                ].map((stat) => (
                  <div key={stat.label}>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                      {stat.label}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-900">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="px-5 py-3.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-slate-500">Stock health</span>
                  {warehouse.low_stock_count > 0 ? (
                    <span className="font-semibold text-amber-600">
                      {warehouse.low_stock_count} low stock
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 font-semibold text-emerald-600">
                      <CheckCircle2 className="size-3" /> All healthy
                    </span>
                  )}
                </div>
                <ProgressBar
                  className="mt-1.5"
                  value={warehouse.units_on_hand - warehouse.units_reserved}
                  max={Math.max(warehouse.units_on_hand, 1)}
                  tone={warehouse.low_stock_count > 0 ? 'amber' : 'emerald'}
                />
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[10.5px] text-slate-500">
                  <span>
                    Contact:{' '}
                    <span className="font-medium text-slate-700">
                      {warehouse.contact_name || '—'}
                    </span>
                  </span>
                  <span>
                    Phone:{' '}
                    <span className="font-medium text-slate-700">{warehouse.phone || '—'}</span>
                  </span>
                  <span className="truncate">
                    Email:{' '}
                    <span className="font-medium text-slate-700">{warehouse.email || '—'}</span>
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                  <p className="text-[9.5px] text-slate-400">
                    {warehouse.units_on_hand - warehouse.units_reserved} units available ·{' '}
                    {formatCurrency(warehouse.inventory_value)} at cost
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(warehouse)
                      setFormOpen(true)
                    }}
                    className="link text-[10.5px]"
                    disabled={!canWrite}
                  >
                    Manage
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <SectionCard>
          <EmptyState
            title="No warehouses match"
            description="Clear the search or include inactive locations."
            icon={<WarehouseIcon className="size-5" />}
          />
        </SectionCard>
      )}

      {formOpen && (
        <WarehouseFormModal
          open={formOpen}
          warehouse={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            void queryClient.invalidateQueries({ queryKey: ['warehouses'] })
            void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => toggleTarget && toggle.mutate(toggleTarget)}
        loading={toggle.isPending}
        title={toggleTarget?.is_active ? 'Deactivate warehouse?' : 'Reactivate warehouse?'}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.name} will stop appearing in order and transfer pickers. Warehouses holding stock cannot be deactivated.`
            : `${toggleTarget?.name} will be available again for orders, purchasing and transfers.`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
      />
    </div>
  )
}

function WarehouseFormModal({
  open,
  warehouse,
  onClose,
  onSaved,
}: {
  open: boolean
  warehouse: Warehouse | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<WarehouseForm>(() =>
    warehouse
      ? {
          code: warehouse.code,
          name: warehouse.name,
          address_line1: warehouse.address_line1,
          address_line2: warehouse.address_line2,
          city: warehouse.city,
          state: warehouse.state,
          postal_code: warehouse.postal_code,
          country: warehouse.country,
          contact_name: warehouse.contact_name,
          phone: warehouse.phone,
          email: warehouse.email,
        }
      : EMPTY,
  )
  const [error, setError] = useState<string | null>(null)

  const update = (field: keyof WarehouseForm, value: string) =>
    setForm((current) => ({ ...current, [field]: value }))

  const mutation = useMutation({
    mutationFn: () =>
      warehouse ? api.patch(`/warehouses/${warehouse.id}`, form) : api.post('/warehouses', form),
    onSuccess: () => {
      toast.notify(warehouse ? 'Warehouse updated' : 'Warehouse created', 'success', form.name)
      onSaved()
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    mutation.mutate()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={warehouse ? 'Edit warehouse' : 'New warehouse'}
      description={
        warehouse ? `${warehouse.code} · ${warehouse.name}` : 'Add a physical stocking location.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="warehouse-form" type="submit" loading={mutation.isPending}>
            {warehouse ? 'Save changes' : 'Create warehouse'}
          </Button>
        </>
      }
    >
      <form id="warehouse-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Code" htmlFor="wh-code" required>
            <Input
              id="wh-code"
              value={form.code}
              onChange={(event) => update('code', event.target.value.toUpperCase())}
              placeholder="HYD-01"
              required
              minLength={2}
            />
          </Field>
          <Field label="Warehouse name" htmlFor="wh-name" required className="sm:col-span-2">
            <Input
              id="wh-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Hyderabad Distribution Hub"
              required
              minLength={2}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Address line 1" htmlFor="wh-address1" required className="sm:col-span-2">
            <Input
              id="wh-address1"
              value={form.address_line1}
              onChange={(event) => update('address_line1', event.target.value)}
              placeholder="Plot 42, Industrial Estate"
              required
              minLength={3}
            />
          </Field>
          <Field label="Address line 2" htmlFor="wh-address2" className="sm:col-span-2">
            <Input
              id="wh-address2"
              value={form.address_line2}
              onChange={(event) => update('address_line2', event.target.value)}
              placeholder="Optional"
            />
          </Field>
          <Field label="City" htmlFor="wh-city" required>
            <Input
              id="wh-city"
              value={form.city}
              onChange={(event) => update('city', event.target.value)}
              required
              minLength={2}
            />
          </Field>
          <Field label="State" htmlFor="wh-state" required>
            <Input
              id="wh-state"
              value={form.state}
              onChange={(event) => update('state', event.target.value)}
              required
              minLength={2}
            />
          </Field>
          <Field label="Postal code" htmlFor="wh-postal" required>
            <Input
              id="wh-postal"
              value={form.postal_code}
              onChange={(event) => update('postal_code', event.target.value)}
              required
              minLength={3}
            />
          </Field>
          <Field label="Country" htmlFor="wh-country" required>
            <Select
              id="wh-country"
              value={form.country}
              onChange={(event) => update('country', event.target.value)}
            >
              <option value="India">India</option>
              <option value="Singapore">Singapore</option>
              <option value="United Arab Emirates">United Arab Emirates</option>
              <option value="United Kingdom">United Kingdom</option>
              <option value="United States">United States</option>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Contact name" htmlFor="wh-contact">
            <Input
              id="wh-contact"
              value={form.contact_name}
              onChange={(event) => update('contact_name', event.target.value)}
              placeholder="Operations lead"
            />
          </Field>
          <Field label="Phone" htmlFor="wh-phone">
            <Input
              id="wh-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="+91 40 4000 1200"
            />
          </Field>
          <Field label="Email" htmlFor="wh-email">
            <Input
              id="wh-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="hub@company.com"
            />
          </Field>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
