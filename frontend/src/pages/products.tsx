import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  Edit3,
  FolderTree,
  MoreHorizontal,
  PackagePlus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { PageHeader, SectionCard } from '@/components/layout/page'
import { Button, IconButton } from '@/components/ui/button'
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
import { StockLevelBadge } from '@/components/ui/status-badge'
import { ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatCurrency, formatDate, formatNumber } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useCategories, useProduct, useProducts } from '@/lib/queries'
import { useToast } from '@/lib/toast'
import type { Category, Product, ProductDetail } from '@/types'

interface ProductFormState {
  sku: string
  name: string
  description: string
  category_id: string
  cost_price: string
  selling_price: string
  unit: string
}

const EMPTY_FORM: ProductFormState = {
  sku: '',
  name: '',
  description: '',
  category_id: '',
  cost_price: '',
  selling_price: '',
  unit: 'unit',
}

export function ProductsPage() {
  const { can } = useAuth()
  const canWrite = can('products:write')
  const toast = useToast()
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [status, setStatus] = useState('active')
  const [lowStock, setLowStock] = useState(false)
  const [sort, setSort] = useState('name')
  const debouncedSearch = useDebouncedValue(search)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null)

  const params = {
    page,
    page_size: 20,
    q: debouncedSearch || undefined,
    category_id: categoryId || undefined,
    status,
    low_stock: lowStock,
    sort,
  }
  const products = useProducts(params)
  const categories = useCategories()
  const detail = useProduct(selectedId)

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (product: Product) => {
    setEditing(product)
    setFormOpen(true)
    setSelectedId(null)
  }

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['products'] })
    void queryClient.invalidateQueries({ queryKey: ['product'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
  }

  const archive = useMutation({
    mutationFn: (product: Product) =>
      api.post(`/products/${product.id}/${product.is_archived ? 'restore' : 'archive'}`),
    onSuccess: (_data, product) => {
      toast.notify(
        product.is_archived ? 'Product restored' : 'Product archived',
        'success',
        `${product.sku} · ${product.name}`,
      )
      setArchiveTarget(null)
      setSelectedId(null)
      invalidate()
    },
    onError: (error) => toast.notify('Could not update product', 'error', errorMessage(error)),
  })

  const activeFilters = Boolean(search || categoryId || status !== 'active' || lowStock)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Products"
        description="The sellable catalogue, pricing and live availability across every warehouse."
        breadcrumb="Catalogue"
        actions={
          <>
            <Button
              variant="secondary"
              icon={<FolderTree className="size-3.5" />}
              onClick={() => setCategoryOpen(true)}
            >
              Categories
            </Button>
            {canWrite && (
              <Button icon={<PackagePlus className="size-3.5" />} onClick={openCreate}>
                New product
              </Button>
            )}
          </>
        }
      />

      <SectionCard padded={false}>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 px-4 py-3 lg:flex-row lg:items-center">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value)
              setPage(1)
            }}
            placeholder="Search by product name or SKU…"
            className="w-full lg:max-w-xs"
          />
          <Select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value)
              setPage(1)
            }}
            className="lg:w-44"
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            {categories.data?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            className="lg:w-36"
            aria-label="Filter by status"
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All statuses</option>
          </Select>
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="lg:w-40"
            aria-label="Sort products"
          >
            <option value="name">Sort: Name</option>
            <option value="sku">Sort: SKU</option>
            <option value="price">Sort: Price</option>
            <option value="created">Sort: Newest</option>
          </Select>
          <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={lowStock}
              onChange={(event) => {
                setLowStock(event.target.checked)
                setPage(1)
              }}
              className="size-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Low stock only
          </label>
          {activeFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setCategoryId('')
                setStatus('active')
                setLowStock(false)
                setPage(1)
              }}
              className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <X className="size-3" /> Clear
            </button>
          )}
          <div className="ml-auto hidden items-center gap-1.5 text-[10.5px] text-slate-400 lg:flex">
            <Search className="size-3" />
            {products.data ? `${products.data.total} products` : 'Loading…'}
          </div>
        </div>

        {products.isError ? (
          <ErrorState
            message={errorMessage(products.error)}
            onRetry={() => void products.refetch()}
          />
        ) : products.isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : products.data?.items.length ? (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th>Category</Th>
                  <Th align="right">On hand</Th>
                  <Th align="right">Available</Th>
                  <Th>Stock health</Th>
                  <Th align="right">Selling price</Th>
                  <Th>Status</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {products.data.items.map((product) => (
                  <tr key={product.id} className="table-row-hover">
                    <Td>
                      <button
                        type="button"
                        onClick={() => setSelectedId(product.id)}
                        className="group flex items-center gap-3 text-left"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-50 to-slate-100 text-[10px] font-bold text-slate-500 ring-1 ring-inset ring-slate-200">
                          {product.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <span className="block text-[12.5px] font-semibold text-slate-800 group-hover:text-brand-700">
                            {product.name}
                          </span>
                          <span className="block font-mono text-[10px] text-slate-400">
                            {product.sku}
                          </span>
                        </span>
                      </button>
                    </Td>
                    <Td>
                      <span className="text-xs text-slate-600">{product.category.name}</span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-medium text-slate-700">
                        {formatNumber(product.total_on_hand)}
                      </span>
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatNumber(product.total_available)}
                      </span>
                      {product.total_reserved > 0 && (
                        <span className="block text-[9.5px] text-slate-400">
                          {product.total_reserved} reserved
                        </span>
                      )}
                    </Td>
                    <Td>
                      <StockLevelBadge
                        available={product.total_available}
                        minimum={0}
                        lowStock={product.is_low_stock}
                      />
                      {product.warehouse_count > 0 && (
                        <span className="mt-0.5 block text-[9.5px] text-slate-400">
                          {product.warehouse_count} warehouse
                          {product.warehouse_count === 1 ? '' : 's'}
                        </span>
                      )}
                    </Td>
                    <Td align="right">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatCurrency(product.selling_price)}
                      </span>
                      <span className="block text-[9.5px] text-slate-400">
                        Cost {formatCurrency(product.cost_price)}
                      </span>
                    </Td>
                    <Td>
                      {product.is_archived ? (
                        <Badge tone="neutral">Archived</Badge>
                      ) : (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      )}
                    </Td>
                    <Td align="right">
                      <div className="flex items-center justify-end gap-0.5">
                        <IconButton
                          label="View product"
                          icon={<MoreHorizontal className="size-4" />}
                          onClick={() => setSelectedId(product.id)}
                        />
                        {canWrite && (
                          <IconButton
                            label="Edit product"
                            icon={<Edit3 className="size-3.5" />}
                            onClick={() => openEdit(product)}
                          />
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
            <Pagination
              page={products.data.page}
              pages={products.data.pages}
              total={products.data.total}
              pageSize={products.data.page_size}
              onPageChange={setPage}
            />
          </>
        ) : (
          <EmptyState
            title="No products match your filters"
            description="Try clearing the filters or add a new product to the catalogue."
            action={
              canWrite ? (
                <Button size="sm" onClick={openCreate} icon={<PackagePlus className="size-3.5" />}>
                  New product
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {formOpen && (
        <ProductFormModal
          open={formOpen}
          product={editing}
          categories={categories.data ?? []}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false)
            invalidate()
          }}
        />
      )}

      <ProductDetailModal
        product={detail.data}
        loading={detail.isLoading}
        canWrite={canWrite}
        onClose={() => setSelectedId(null)}
        onEdit={(product) => openEdit(product)}
        onArchive={(product) => setArchiveTarget(product)}
      />

      <CategoriesModal
        open={categoryOpen}
        categories={categories.data ?? []}
        canWrite={can('categories:write')}
        onClose={() => setCategoryOpen(false)}
        onChanged={() => {
          void queryClient.invalidateQueries({ queryKey: ['categories'] })
          void queryClient.invalidateQueries({ queryKey: ['products'] })
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archive.mutate(archiveTarget)}
        loading={archive.isPending}
        title={archiveTarget?.is_archived ? 'Restore product?' : 'Archive product?'}
        description={
          archiveTarget?.is_archived
            ? `${archiveTarget?.name} will be available again in the active catalogue and order picker.`
            : `${archiveTarget?.name} will be hidden from the active catalogue. Existing stock and historical orders are preserved.`
        }
        confirmLabel={archiveTarget?.is_archived ? 'Restore product' : 'Archive product'}
        tone={archiveTarget?.is_archived ? 'primary' : 'danger'}
      />
    </div>
  )
}

function ProductFormModal({
  open,
  product,
  categories,
  onClose,
  onSaved,
}: {
  open: boolean
  product: Product | null
  categories: Category[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [form, setForm] = useState<ProductFormState>(() =>
    product
      ? {
          sku: product.sku,
          name: product.name,
          description: product.description,
          category_id: String(product.category.id),
          cost_price: String(product.cost_price),
          selling_price: String(product.selling_price),
          unit: product.unit,
        }
      : { ...EMPTY_FORM, category_id: categories[0] ? String(categories[0].id) : '' },
  )
  const [error, setError] = useState<string | null>(null)

  const update = (field: keyof ProductFormState, value: string) =>
    setForm((current) => ({ ...current, [field]: value }))

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        sku: form.sku.trim(),
        name: form.name.trim(),
        description: form.description,
        category_id: Number(form.category_id),
        cost_price: Number(form.cost_price || 0),
        selling_price: Number(form.selling_price || 0),
        unit: form.unit.trim() || 'unit',
      }
      return product
        ? api.patch(`/products/${product.id}`, payload)
        : api.post('/products', payload)
    },
    onSuccess: () => {
      toast.notify(product ? 'Product updated' : 'Product created', 'success', form.name)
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
      title={product ? 'Edit product' : 'New product'}
      description={
        product ? `${product.sku} · ${product.name}` : 'Add a sellable item to your catalogue.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="product-form" type="submit" loading={mutation.isPending}>
            {product ? 'Save changes' : 'Create product'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="SKU"
            htmlFor="sku"
            required
            hint="Unique stock keeping unit, e.g. NB-14P-001"
          >
            <Input
              id="sku"
              value={form.sku}
              onChange={(event) => update('sku', event.target.value.toUpperCase())}
              placeholder="NB-14P-001"
              required
              minLength={2}
            />
          </Field>
          <Field label="Product name" htmlFor="name" required>
            <Input
              id="name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Notebook Pro 14"
              required
              minLength={2}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Category" htmlFor="category" required>
            <Select
              id="category"
              value={form.category_id}
              onChange={(event) => update('category_id', event.target.value)}
              required
            >
              <option value="" disabled>
                Select category
              </option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit of measure" htmlFor="unit" required>
            <Input
              id="unit"
              value={form.unit}
              onChange={(event) => update('unit', event.target.value)}
              placeholder="unit / pack / box"
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Cost price (₹)" htmlFor="cost" required>
            <Input
              id="cost"
              type="number"
              min="0"
              step="0.01"
              value={form.cost_price}
              onChange={(event) => update('cost_price', event.target.value)}
              placeholder="0.00"
              required
            />
          </Field>
          <Field
            label="Selling price (₹)"
            htmlFor="price"
            required
            hint="Must be greater than zero"
          >
            <Input
              id="price"
              type="number"
              min="0.01"
              step="0.01"
              value={form.selling_price}
              onChange={(event) => update('selling_price', event.target.value)}
              placeholder="0.00"
              required
            />
          </Field>
        </div>
        <Field label="Description" htmlFor="description">
          <Textarea
            id="description"
            rows={3}
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
            placeholder="Specifications, packaging details or internal notes…"
          />
        </Field>
        {form.cost_price && form.selling_price && (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
            Unit margin:{' '}
            <span className="font-semibold text-emerald-700">
              {formatCurrency(Number(form.selling_price) - Number(form.cost_price))}
            </span>{' '}
            (
            {Number(form.selling_price) > 0
              ? Math.round(
                  ((Number(form.selling_price) - Number(form.cost_price)) /
                    Number(form.selling_price)) *
                    100,
                )
              : 0}
            %)
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
      </form>
    </Modal>
  )
}

function ProductDetailModal({
  product,
  loading,
  canWrite,
  onClose,
  onEdit,
  onArchive,
}: {
  product: ProductDetail | undefined
  loading: boolean
  canWrite: boolean
  onClose: () => void
  onEdit: (product: Product) => void
  onArchive: (product: Product) => void
}) {
  const open = loading || Boolean(product)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product?.name ?? 'Product detail'}
      description={product ? `${product.sku} · ${product.category.name}` : 'Loading product…'}
      size="lg"
      footer={
        product ? (
          <>
            {canWrite && (
              <Button
                variant="secondary"
                onClick={() => onArchive(product)}
                icon={
                  product.is_archived ? (
                    <RotateCcw className="size-3.5" />
                  ) : (
                    <Archive className="size-3.5" />
                  )
                }
              >
                {product.is_archived ? 'Restore' : 'Archive'}
              </Button>
            )}
            {canWrite && (
              <Button onClick={() => onEdit(product)} icon={<Edit3 className="size-3.5" />}>
                Edit product
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {!product ? (
        <div className="space-y-3">
          <TableSkeleton rows={4} cols={3} />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'On hand', value: formatNumber(product.total_on_hand) },
              { label: 'Reserved', value: formatNumber(product.total_reserved) },
              { label: 'Available', value: formatNumber(product.total_available) },
              { label: 'Warehouses', value: formatNumber(product.warehouse_count) },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5"
              >
                <p className="text-[9.5px] uppercase tracking-wide text-slate-400">{item.label}</p>
                <p className="mt-1 text-lg font-semibold leading-none text-slate-900">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-100 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Pricing
              </p>
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cost price</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrency(product.cost_price)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Selling price</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrency(product.selling_price)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-1.5">
                  <span className="text-slate-500">Unit margin</span>
                  <span className="font-semibold text-emerald-700">
                    {formatCurrency(product.selling_price - product.cost_price)}
                  </span>
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Details
              </p>
              <div className="mt-2 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Unit</span>
                  <span className="truncate font-medium text-slate-800">{product.unit}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Created</span>
                  <span className="font-medium text-slate-800">
                    {formatDate(product.created_at)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Status</span>
                  {product.is_archived ? (
                    <Badge tone="neutral">Archived</Badge>
                  ) : (
                    <Badge tone="success" dot>
                      Active
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </div>

          {product.description && (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Description
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{product.description}</p>
            </div>
          )}

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Stock by warehouse
            </p>
            {product.stock_levels.length ? (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="px-3 py-2 font-semibold text-slate-500">Warehouse</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-500">On hand</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-500">
                        Reserved
                      </th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-500">
                        Available
                      </th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-500">Minimum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {product.stock_levels.map((level) => (
                      <tr key={level.id} className="border-t border-slate-100">
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-800">{level.warehouse.name}</p>
                          <p className="text-[10px] text-slate-400">{level.warehouse.code}</p>
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-slate-700">
                          {level.quantity_on_hand}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-600">
                          {level.quantity_reserved}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {level.quantity_available}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-500">
                          {level.min_stock_level}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                No stock has been recorded for this product yet.
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

function CategoriesModal({
  open,
  categories,
  canWrite,
  onClose,
  onChanged,
}: {
  open: boolean
  categories: Category[]
  canWrite: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [editing, setEditing] = useState<Category | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)

  const save = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/categories/${editing.id}`, { name: name.trim(), description })
        : api.post('/categories', { name: name.trim(), description }),
    onSuccess: () => {
      toast.notify(editing ? 'Category updated' : 'Category created', 'success', name)
      setName('')
      setDescription('')
      setEditing(null)
      onChanged()
    },
    onError: (error) => toast.notify('Could not save category', 'error', errorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: (category: Category) => api.delete(`/categories/${category.id}`),
    onSuccess: (_data, category) => {
      toast.notify('Category deleted', 'success', category.name)
      setDeleteTarget(null)
      onChanged()
    },
    onError: (error) => toast.notify('Category cannot be deleted', 'error', errorMessage(error)),
  })

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Product categories"
        description="Organise the catalogue for reporting and filtering."
        size="lg"
      >
        <div className="grid gap-5 sm:grid-cols-5">
          <div className="sm:col-span-3">
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="px-3 py-2 font-semibold text-slate-500">Category</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-500">Products</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <p className="font-medium text-slate-800">{category.name}</p>
                        {category.description && (
                          <p className="truncate text-[10px] text-slate-400">
                            {category.description}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600">
                        {category.product_count}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => {
                              setEditing(category)
                              setName(category.name)
                              setDescription(category.description)
                            }}
                            className="rounded px-1.5 py-0.5 text-[10.5px] font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-40"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => setDeleteTarget(category)}
                            className="rounded px-1.5 py-0.5 text-[10.5px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {categories.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-xs text-slate-500">
                        No categories yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="sm:col-span-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5">
              <p className="text-xs font-semibold text-slate-800">
                {editing ? 'Edit category' : 'Add category'}
              </p>
              <div className="mt-3 space-y-3">
                <Field label="Name" htmlFor="category-name" required>
                  <Input
                    id="category-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Networking"
                    disabled={!canWrite}
                  />
                </Field>
                <Field label="Description" htmlFor="category-description">
                  <Textarea
                    id="category-description"
                    rows={2}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    disabled={!canWrite}
                    placeholder="Optional"
                  />
                </Field>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={!canWrite || name.trim().length < 2}
                    loading={save.isPending}
                    onClick={() => save.mutate()}
                  >
                    {editing ? 'Save' : 'Add category'}
                  </Button>
                  {editing && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(null)
                        setName('')
                        setDescription('')
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget)}
        loading={remove.isPending}
        title="Delete category?"
        description={`Delete “${deleteTarget?.name}”? Categories with products cannot be deleted.`}
        confirmLabel="Delete category"
      />
    </>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
