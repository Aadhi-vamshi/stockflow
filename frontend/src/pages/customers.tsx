import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2, Mail, MapPin, Pencil, Phone, Plus, Power, UserRound, Users } from 'lucide-react'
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
import { formatCurrency, formatDate } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useCustomers } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { Customer } from '@/types'

interface CustomerForm {
  name: string
  company: string
  email: string
  phone: string
  address_line1: string
  city: string
  state: string
  postal_code: string
  country: string
  notes: string
}

const EMPTY: CustomerForm = {
  name: '',
  company: '',
  email: '',
  phone: '',
  address_line1: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
  notes: '',
}

export function CustomersPage() {
  const { can } = useAuth()
  const canWrite = can('customers:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [toggleTarget, setToggleTarget] = useState<Customer | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const customers = useCustomers({
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    is_active: active === '' ? undefined : active === 'true',
  })

  const toggle = useMutation({
    mutationFn: (customer: Customer) =>
      api.patch(`/customers/${customer.id}`, { is_active: !customer.is_active }),
    onSuccess: (_data, customer) => {
      toast.notify(
        customer.is_active ? 'Customer deactivated' : 'Customer reactivated',
        'success',
        customer.name,
      )
      setToggleTarget(null)
      invalidate()
    },
    onError: (error) => toast.notify('Could not update customer', 'error', errorMessage(error)),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['customers'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customers"
        description="The customer book, contact details and lifetime order value."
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
              New customer
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[
          { label: 'Customers', value: customers.data?.total ?? 0, icon: Users },
          {
            label: 'Repeat buyers (page)',
            value: customers.data?.items.filter((customer) => customer.order_count > 1).length ?? 0,
            icon: UserRound,
          },
          {
            label: 'Have ordered (page)',
            value: customers.data?.items.filter((customer) => customer.order_count > 0).length ?? 0,
            icon: Building2,
          },
          {
            label: 'Page lifetime value',
            value: formatCurrency(
              customers.data?.items.reduce((sum, customer) => sum + customer.total_spend, 0) ?? 0,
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
            placeholder="Search name, company, email or code…"
            className="w-full sm:max-w-sm"
          />
          <Select
            value={active}
            onChange={(event) => {
              setActive(event.target.value)
              setPage(1)
            }}
            className="sm:w-36"
            aria-label="Filter customer status"
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
          <span className="ml-auto text-[10.5px] text-slate-400">
            {customers.data ? `${customers.data.total} customers` : 'Loading…'}
          </span>
        </div>

        {customers.isError ? (
          <ErrorState
            message={errorMessage(customers.error)}
            onRetry={() => void customers.refetch()}
          />
        ) : customers.isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : customers.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Customer</Th>
                  <Th>Contact</Th>
                  <Th>Location</Th>
                  <Th align="right">Orders</Th>
                  <Th align="right">Lifetime value</Th>
                  <Th>Since</Th>
                  <Th>Status</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {customers.data.items.map((customer) => (
                  <tr key={customer.id} className="table-row-hover">
                    <Td>
                      <div className="flex items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-50 to-brand-100 text-[10px] font-bold text-brand-700 ring-1 ring-inset ring-brand-100">
                          {customer.name.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-semibold text-slate-800">
                            {customer.name}
                          </p>
                          <p className="truncate text-[10px] text-slate-400">
                            {customer.company || customer.code}
                          </p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <p className="flex items-center gap-1 text-[11px] text-slate-600">
                        <Mail className="size-3 text-slate-400" /> {customer.email}
                      </p>
                      {customer.phone && (
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                          <Phone className="size-2.5" /> {customer.phone}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <p className="flex items-center gap-1 text-[11px] text-slate-600">
                        <MapPin className="size-3 text-slate-400" />
                        {[customer.city, customer.state].filter(Boolean).join(', ') || '—'}
                      </p>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-800">
                        {customer.order_count}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatCurrency(customer.total_spend)}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-[10.5px] text-slate-500">
                        {formatDate(customer.created_at)}
                      </span>
                    </Td>
                    <Td>
                      {customer.is_active ? (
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
                                setEditing(customer)
                                setFormOpen(true)
                              }}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label="Edit customer"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setToggleTarget(customer)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              aria-label={
                                customer.is_active ? 'Deactivate customer' : 'Activate customer'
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
              page={customers.data.page}
              pages={customers.data.pages}
              total={customers.data.total}
              pageSize={customers.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No customers found"
            description="Add your first customer to start creating sales orders."
            icon={<Users className="size-5" />}
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => setFormOpen(true)}
                  icon={<Plus className="size-3.5" />}
                >
                  New customer
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {formOpen && (
        <CustomerFormModal
          open={formOpen}
          customer={editing}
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
        title={toggleTarget?.is_active ? 'Deactivate customer?' : 'Reactivate customer?'}
        description={
          toggleTarget?.is_active
            ? `${toggleTarget?.name} will no longer be selectable on new orders. Customers with open orders cannot be deactivated.`
            : `${toggleTarget?.name} will be available again for new sales orders.`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
      />
    </div>
  )
}

function CustomerFormModal({
  open,
  customer,
  onClose,
  onSaved,
}: {
  open: boolean
  customer: Customer | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<CustomerForm>(() =>
    customer
      ? {
          name: customer.name,
          company: customer.company,
          email: customer.email,
          phone: customer.phone,
          address_line1: customer.address_line1,
          city: customer.city,
          state: customer.state,
          postal_code: customer.postal_code,
          country: customer.country,
          notes: customer.notes,
        }
      : EMPTY,
  )
  const [error, setError] = useState<string | null>(null)
  const update = (field: keyof CustomerForm, value: string) =>
    setForm((current) => ({ ...current, [field]: value }))

  const mutation = useMutation({
    mutationFn: () =>
      customer ? api.patch(`/customers/${customer.id}`, form) : api.post('/customers', form),
    onSuccess: () => {
      toast.notify(customer ? 'Customer updated' : 'Customer created', 'success', form.name)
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
      title={customer ? 'Edit customer' : 'New customer'}
      description={
        customer ? `${customer.code} · ${customer.name}` : 'Add a buyer to your customer book.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="customer-form" type="submit" loading={mutation.isPending}>
            {customer ? 'Save changes' : 'Create customer'}
          </Button>
        </>
      }
    >
      <form id="customer-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Customer name" htmlFor="cust-name" required>
            <Input
              id="cust-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Ananya Retail"
              required
              minLength={2}
            />
          </Field>
          <Field label="Company" htmlFor="cust-company">
            <Input
              id="cust-company"
              value={form.company}
              onChange={(event) => update('company', event.target.value)}
              placeholder="Ananya Retail Pvt Ltd"
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Email" htmlFor="cust-email" required>
            <Input
              id="cust-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="orders@company.com"
              required
            />
          </Field>
          <Field label="Phone" htmlFor="cust-phone">
            <Input
              id="cust-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="+91 98 4000 1234"
            />
          </Field>
        </div>
        <Field label="Address" htmlFor="cust-address">
          <Input
            id="cust-address"
            value={form.address_line1}
            onChange={(event) => update('address_line1', event.target.value)}
            placeholder="Street, building, area"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="City" htmlFor="cust-city" className="col-span-2 sm:col-span-1">
            <Input
              id="cust-city"
              value={form.city}
              onChange={(event) => update('city', event.target.value)}
            />
          </Field>
          <Field label="State" htmlFor="cust-state">
            <Input
              id="cust-state"
              value={form.state}
              onChange={(event) => update('state', event.target.value)}
            />
          </Field>
          <Field label="Postal code" htmlFor="cust-postal">
            <Input
              id="cust-postal"
              value={form.postal_code}
              onChange={(event) => update('postal_code', event.target.value)}
            />
          </Field>
          <Field label="Country" htmlFor="cust-country">
            <Select
              id="cust-country"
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
        <Field label="Notes" htmlFor="cust-notes">
          <Textarea
            id="cust-notes"
            rows={2}
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
            placeholder="Account terms, delivery preferences…"
          />
        </Field>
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
