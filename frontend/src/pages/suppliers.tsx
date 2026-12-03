import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Factory, Mail, MapPin, Pencil, Phone, Plus, Power, ReceiptText, Truck } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { PageHeader, SectionCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import {
  Badge,
  EmptyState,
  ErrorState,
  Pagination,
  TableSkeleton,
  TableWrapper,
  Td,
  Th,
} from '@/components/ui/data'
import { Field, Input, SearchInput, Select, Textarea } from '@/components/ui/input'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useSuppliers } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { Supplier } from '@/types'

interface SupplierForm {
  name: string
  contact_name: string
  email: string
  phone: string
  address_line1: string
  city: string
  state: string
  postal_code: string
  country: string
  payment_terms: string
  notes: string
}

const EMPTY: SupplierForm = {
  name: '',
  contact_name: '',
  email: '',
  phone: '',
  address_line1: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
  payment_terms: 'Net 30',
  notes: '',
}

export function SuppliersPage() {
  const { can } = useAuth()
  const canWrite = can('suppliers:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [toggleTarget, setToggleTarget] = useState<Supplier | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const suppliers = useSuppliers({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    is_active: active === '' ? undefined : active === 'true',
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const toggle = useMutation({
    mutationFn: (supplier: Supplier) =>
      api.patch(`/suppliers/${supplier.id}`, { is_active: !supplier.is_active }),
    onSuccess: (_data, supplier) => {
      toast.notify(
        supplier.is_active ? 'Supplier deactivated' : 'Supplier reactivated',
        'success',
        supplier.name,
      )
      setToggleTarget(null)
      invalidate()
    },
    onError: (error) => toast.notify('Could not update supplier', 'error', errorMessage(error)),
  })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Suppliers"
        description="Vendor relationships, payment terms and procurement history."
        breadcrumb="Partners"
        actions={
          canWrite ? (
            <Button
              icon={<Plus className="size-3.5" />}
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              New supplier
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[
          { label: 'Suppliers', value: suppliers.data?.total ?? 0, icon: Factory },
          {
            label: 'Active vendors (page)',
            value: suppliers.data?.items.filter((supplier) => supplier.is_active).length ?? 0,
            icon: Truck,
          },
          {
            label: 'Purchase orders (page)',
            value:
              suppliers.data?.items.reduce(
                (sum, supplier) => sum + supplier.purchase_order_count,
                0,
              ) ?? 0,
            icon: ReceiptText,
          },
          {
            label: 'Page purchase value',
            value: formatCurrency(
              suppliers.data?.items.reduce((sum, supplier) => sum + supplier.total_purchases, 0) ??
                0,
            ),
            icon: Mail,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-card"
          >
            <div className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
              <stat.icon className="size-4" />
            </div>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {stat.label}
              </p>
              <p className="mt-0.5 text-lg font-semibold leading-none text-slate-900">
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </div>

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value)
              setPage(1)
            }}
            placeholder="Search supplier, code, email or city…"
            className="w-full sm:max-w-sm"
          />
          <Select
            value={active}
            onChange={(event) => {
              setActive(event.target.value)
              setPage(1)
            }}
            className="sm:w-36"
            aria-label="Filter supplier status"
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
          <span className="ml-auto text-[10.5px] text-slate-400">
            {suppliers.data ? `${suppliers.data.total} suppliers` : 'Loading…'}
          </span>
        </div>

        {suppliers.isError ? (
          <ErrorState
            message={errorMessage(suppliers.error)}
            onRetry={() => void suppliers.refetch()}
          />
        ) : suppliers.isLoading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : suppliers.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Supplier</Th>
                  <Th>Contact</Th>
                  <Th>Location</Th>
                  <Th>Terms</Th>
                  <Th align="right">Purchase orders</Th>
                  <Th align="right">Total purchases</Th>
                  <Th>Status</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {suppliers.data.items.map((supplier) => (
                  <tr key={supplier.id} className="table-row-hover">
                    <Td>
                      <div className="flex items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-500 ring-1 ring-inset ring-slate-200">
                          {supplier.name.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-semibold text-slate-800">
                            {supplier.name}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{supplier.code}</p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <p className="text-[11px] font-medium text-slate-600">
                        {supplier.contact_name || '—'}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                        <Mail className="size-2.5" /> {supplier.email}
                      </p>
                      {supplier.phone && (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                          <Phone className="size-2.5" /> {supplier.phone}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <p className="flex items-center gap-1 text-[11px] text-slate-600">
                        <MapPin className="size-3 text-slate-400" />
                        {[supplier.city, supplier.state].filter(Boolean).join(', ') || '—'}
                      </p>
                    </Td>
                    <Td>
                      <Badge tone="neutral">{supplier.payment_terms || '—'}</Badge>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-800">
                        {supplier.purchase_order_count}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatCurrency(supplier.total_purchases)}
                      </span>
                    </Td>
                    <Td>
                      {supplier.is_active ? (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Inactive</Badge>
                      )}
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-1">
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(supplier)
                                setFormOpen(true)
                              }}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label="Edit supplier"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setToggleTarget(supplier)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label={
                                supplier.is_active ? 'Deactivate supplier' : 'Activate supplier'
                              }
                            >
                              <Power className="size-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
            <Pagination
              page={suppliers.data.page}
              pages={suppliers.data.pages}
              total={suppliers.data.total}
              pageSize={suppliers.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No suppliers found"
            description="Add a supplier to start raising purchase orders."
            icon={<Factory className="size-5" />}
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => setFormOpen(true)}
                  icon={<Plus className="size-3.5" />}
                >
                  New supplier
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {formOpen && (
        <SupplierFormModal
          open={formOpen}
          supplier={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            invalidate()
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={() => toggleTarget && toggle.mutate(toggleTarget)}
        loading={toggle.isPending}
        title={toggleTarget?.is_active ? 'Deactivate supplier?' : 'Reactivate supplier?'}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.name} will not be selectable on new purchase orders. Suppliers with open purchase orders cannot be deactivated.`
            : `${toggleTarget?.name} will be available for new purchase orders.`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
      />
    </div>
  )
}

function SupplierFormModal({
  open,
  supplier,
  onClose,
  onSaved,
}: {
  open: boolean
  supplier: Supplier | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<SupplierForm>(() =>
    supplier
      ? {
          name: supplier.name,
          contact_name: supplier.contact_name,
          email: supplier.email,
          phone: supplier.phone,
          address_line1: supplier.address_line1,
          city: supplier.city,
          state: supplier.state,
          postal_code: supplier.postal_code,
          country: supplier.country,
          payment_terms: supplier.payment_terms,
          notes: supplier.notes,
        }
      : EMPTY,
  )
  const [error, setError] = useState<string | null>(null)
  const update = (field: keyof SupplierForm, value: string) =>
    setForm((current) => ({ ...current, [field]: value }))

  const mutation = useMutation({
    mutationFn: () =>
      supplier ? api.patch(`/suppliers/${supplier.id}`, form) : api.post('/suppliers', form),
    onSuccess: () => {
      toast.notify(supplier ? 'Supplier updated' : 'Supplier created', 'success', form.name)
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
      title={supplier ? 'Edit supplier' : 'New supplier'}
      description={supplier ? `${supplier.code} · ${supplier.name}` : 'Add a procurement vendor.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="supplier-form" type="submit" loading={mutation.isPending}>
            {supplier ? 'Save changes' : 'Create supplier'}
          </Button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Supplier name" htmlFor="sup-name" required>
            <Input
              id="sup-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Orbit Components"
              required
              minLength={2}
            />
          </Field>
          <Field label="Contact person" htmlFor="sup-contact">
            <Input
              id="sup-contact"
              value={form.contact_name}
              onChange={(event) => update('contact_name', event.target.value)}
              placeholder="Sales representative"
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Email" htmlFor="sup-email" required>
            <Input
              id="sup-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="sales@supplier.com"
              required
            />
          </Field>
          <Field label="Phone" htmlFor="sup-phone">
            <Input
              id="sup-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="+91 80 4000 1200"
            />
          </Field>
        </div>
        <Field label="Address" htmlFor="sup-address">
          <Input
            id="sup-address"
            value={form.address_line1}
            onChange={(event) => update('address_line1', event.target.value)}
            placeholder="Industrial plot, street, area"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="City" htmlFor="sup-city" className="col-span-2 sm:col-span-1">
            <Input
              id="sup-city"
              value={form.city}
              onChange={(event) => update('city', event.target.value)}
            />
          </Field>
          <Field label="State" htmlFor="sup-state">
            <Input
              id="sup-state"
              value={form.state}
              onChange={(event) => update('state', event.target.value)}
            />
          </Field>
          <Field label="Postal code" htmlFor="sup-postal">
            <Input
              id="sup-postal"
              value={form.postal_code}
              onChange={(event) => update('postal_code', event.target.value)}
            />
          </Field>
          <Field label="Country" htmlFor="sup-country">
            <Select
              id="sup-country"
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Payment terms" htmlFor="sup-terms">
            <Select
              id="sup-terms"
              value={form.payment_terms}
              onChange={(event) => update('payment_terms', event.target.value)}
            >
              <option value="Advance">Advance</option>
              <option value="Net 15">Net 15</option>
              <option value="Net 30">Net 30</option>
              <option value="Net 45">Net 45</option>
              <option value="Net 60">Net 60</option>
            </Select>
          </Field>
          <Field label="Notes" htmlFor="sup-notes">
            <Textarea
              id="sup-notes"
              rows={2}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              placeholder="Lead times, quality terms…"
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
