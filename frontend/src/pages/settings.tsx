import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  Check,
  Database,
  KeyRound,
  Lock,
  Mail,
  Server,
  Shield,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { PageHeader, SectionCard } from '@/components/layout/page'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, ErrorState, Skeleton } from '@/components/ui/data'
import { Field, Input, SearchInput, Select } from '@/components/ui/input'
import { ConfirmDialog, Modal } from '@/components/ui/modal'
import { API_BASE, ApiError, api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { formatDateTime, initials } from '@/lib/format'
import { useDebouncedValue } from '@/lib/hooks'
import { useRoles, useSystemInfo, useUsers } from '@/lib/queries'
import { ROLE_LABELS } from '@/lib/status'
import { useToast } from '@/lib/toast'
import type { Role, User } from '@/types'

type SettingsTab = 'profile' | 'team' | 'roles' | 'system'

export function SettingsPage() {
  const { can, user } = useAuth()
  const [tab, setTab] = useState<SettingsTab>('profile')
  const canManageUsers = can('users:read')

  const tabs: { id: SettingsTab; label: string; icon: typeof UserRound }[] = [
    { id: 'profile', label: 'My profile', icon: UserRound },
    ...(canManageUsers
      ? [
          { id: 'team' as const, label: 'Team', icon: Users },
          { id: 'roles' as const, label: 'Roles & permissions', icon: Shield },
        ]
      : []),
    { id: 'system', label: 'System', icon: Server },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Your account, team access and the platform configuration behind StockFlow."
        breadcrumb="Administration"
      />

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card">
        {tabs.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[11px] font-semibold transition ${
                tab === item.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'profile' && <ProfileTab />}
      {tab === 'team' && canManageUsers && <TeamTab />}
      {tab === 'roles' && canManageUsers && <RolesTab currentRole={user?.role.name} />}
      {tab === 'system' && <SystemTab />}
    </div>
  )
}

function ProfileTab() {
  const { user, refreshUser } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(user?.full_name ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [profileError, setProfileError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const profile = useMutation({
    mutationFn: () => api.patch<User>('/auth/profile', { full_name: name.trim() }),
    onSuccess: async () => {
      await refreshUser()
      toast.notify('Profile updated', 'success', 'Your display name was saved.')
      setProfileError(null)
    },
    onError: (error) => setProfileError(errorMessage(error)),
  })

  const password = useMutation({
    mutationFn: () =>
      api.post('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      }),
    onSuccess: () => {
      toast.notify('Password changed', 'success', 'Use your new password next time you sign in.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordError(null)
    },
    onError: (error) => setPasswordError(errorMessage(error)),
  })

  const submitProfile = (event: FormEvent) => {
    event.preventDefault()
    setProfileError(null)
    if (name.trim().length < 2) {
      setProfileError('Display name must be at least 2 characters.')
      return
    }
    profile.mutate()
  }

  const submitPassword = (event: FormEvent) => {
    event.preventDefault()
    setPasswordError(null)
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.')
      return
    }
    password.mutate()
  }

  if (!user) return null

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <SectionCard
          title="Account details"
          description="How your identity appears across the workspace."
        >
          <form onSubmit={submitProfile} className="space-y-4">
            <div className="flex items-center gap-4">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg font-bold text-white shadow-sm">
                {initials(user.full_name)}
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{user.full_name}</p>
                <p className="text-xs text-slate-500">{user.email}</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge tone="brand">{ROLE_LABELS[user.role.name] ?? user.role.name}</Badge>
                  {user.is_active && (
                    <Badge tone="success" dot>
                      Active
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Full name" htmlFor="profile-name" required>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  minLength={2}
                  required
                />
              </Field>
              <Field
                label="Email"
                htmlFor="profile-email"
                hint="Email changes are managed by an administrator."
              >
                <Input id="profile-email" value={user.email} disabled />
              </Field>
            </div>
            {profileError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {profileError}
              </div>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                loading={profile.isPending}
                disabled={name.trim() === user.full_name}
              >
                Save profile
              </Button>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          title="Change password"
          description="Passwords are hashed with Argon2 — never stored in plain text."
        >
          <form onSubmit={submitPassword} className="space-y-4">
            <Field label="Current password" htmlFor="current-password" required>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label="New password"
                htmlFor="new-password"
                required
                hint="At least 8 characters."
              >
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </Field>
              <Field label="Confirm new password" htmlFor="confirm-password" required>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </Field>
            </div>
            {passwordError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {passwordError}
              </div>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                loading={password.isPending}
                disabled={!currentPassword || newPassword.length < 8}
              >
                Update password
              </Button>
            </div>
          </form>
        </SectionCard>
      </div>

      <div className="space-y-4">
        <SectionCard title="Account snapshot">
          <div className="space-y-3 text-[11px]">
            <InfoRow label="Role" value={ROLE_LABELS[user.role.name] ?? user.role.name} />
            <InfoRow label="Last sign-in" value={formatDateTime(user.last_login_at)} />
            <InfoRow label="Member since" value={formatDateTime(user.created_at)} />
            <InfoRow label="Account status" value={user.is_active ? 'Active' : 'Deactivated'} />
          </div>
        </SectionCard>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Lock className="size-3.5 text-slate-400" /> Security notes
          </div>
          <ul className="mt-2.5 space-y-2 text-[10.5px] leading-relaxed text-slate-500">
            <li>JWTs are short-lived and required on every API request.</li>
            <li>Role permissions are enforced server-side, not only in this UI.</li>
            <li>Every order, stock and admin change is written to the audit log.</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

function TeamTab() {
  const { can, user } = useAuth()
  const canWrite = can('users:write')
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [deactivateTarget, setDeactivateTarget] = useState<User | null>(null)
  const debouncedSearch = useDebouncedValue(search)
  const roles = useRoles()
  const users = useUsers({
    page: 1,
    page_size: 100,
    q: debouncedSearch || undefined,
    role_id: roleFilter || undefined,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] })
    void queryClient.invalidateQueries({ queryKey: ['activity'] })
  }

  const toggle = useMutation({
    mutationFn: (target: User) =>
      api.patch<User>(`/users/${target.id}`, { is_active: !target.is_active }),
    onSuccess: (_data, target) => {
      toast.notify(
        target.is_active ? 'User deactivated' : 'User reactivated',
        'success',
        target.full_name,
      )
      setDeactivateTarget(null)
      invalidate()
    },
    onError: (error) => toast.notify('Could not update user', 'error', errorMessage(error)),
  })

  const team = users.data?.items ?? []
  const admins = team.filter((member) => member.role.name === 'admin').length
  const active = team.filter((member) => member.is_active).length

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[
          { label: 'Team members', value: users.data?.total ?? 0, icon: Users },
          { label: 'Active accounts (page)', value: active, icon: ShieldCheck },
          { label: 'Administrators (page)', value: admins, icon: Shield },
          { label: 'Roles', value: roles.data?.length ?? 0, icon: KeyRound },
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
            onChange={setSearch}
            placeholder="Search name or email…"
            className="w-full sm:max-w-xs"
          />
          <Select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            className="sm:w-52"
            aria-label="Filter by role"
          >
            <option value="">All roles</option>
            {roles.data?.map((role) => (
              <option key={role.id} value={role.id}>
                {ROLE_LABELS[role.name] ?? role.name}
              </option>
            ))}
          </Select>
          {canWrite && (
            <Button
              size="sm"
              className="sm:ml-auto"
              icon={<UserPlus className="size-3.5" />}
              onClick={() => setCreateOpen(true)}
            >
              Invite user
            </Button>
          )}
        </div>

        {users.isError ? (
          <ErrorState message={errorMessage(users.error)} onRetry={() => void users.refetch()} />
        ) : users.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : team.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left">
              <thead>
                <tr>
                  {['Member', 'Role', 'Status', 'Last sign-in', 'Joined', ''].map(
                    (heading, index) => (
                      <th
                        key={heading}
                        className={`border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 ${
                          index === 5 ? 'text-right' : ''
                        }`}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {team.map((member) => (
                  <tr key={member.id} className="table-row-hover">
                    <td className="border-b border-slate-100 px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700 ring-1 ring-inset ring-brand-100">
                          {initials(member.full_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-semibold text-slate-800">
                            {member.full_name}
                            {member.id === user?.id && (
                              <span className="ml-1 text-[9px] text-slate-400">(you)</span>
                            )}
                          </p>
                          <p className="flex items-center gap-1 truncate text-[10px] text-slate-400">
                            <Mail className="size-2.5" /> {member.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-3">
                      <Badge tone={member.role.name === 'admin' ? 'brand' : 'neutral'}>
                        {ROLE_LABELS[member.role.name] ?? member.role.name}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-4 py-3">
                      {member.is_active ? (
                        <Badge tone="success" dot>
                          Active
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Inactive</Badge>
                      )}
                    </td>
                    <td className="border-b border-slate-100 px-4 py-3 text-[10.5px] text-slate-500">
                      {formatDateTime(member.last_login_at)}
                    </td>
                    <td className="border-b border-slate-100 px-4 py-3 text-[10.5px] text-slate-500">
                      {formatDateTime(member.created_at)}
                    </td>
                    <td className="border-b border-slate-100 px-4 py-3 text-right">
                      {canWrite && member.id !== user?.id ? (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing(member)}
                            className="rounded-lg px-2 py-1 text-[10.5px] font-medium text-brand-600 hover:bg-brand-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeactivateTarget(member)}
                            className={`rounded-lg px-2 py-1 text-[10.5px] font-medium ${
                              member.is_active
                                ? 'text-rose-600 hover:bg-rose-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {member.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No team members match"
            description="Clear filters or invite a new user."
            icon={<Users className="size-5" />}
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                  icon={<UserPlus className="size-3.5" />}
                >
                  Invite user
                </Button>
              ) : undefined
            }
          />
        )}
      </SectionCard>

      {createOpen && (
        <UserFormModal
          open={createOpen}
          roles={roles.data ?? []}
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false)
            invalidate()
          }}
        />
      )}

      {editing && (
        <UserFormModal
          open
          user={editing}
          roles={roles.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            invalidate()
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && toggle.mutate(deactivateTarget)}
        loading={toggle.isPending}
        title={deactivateTarget?.is_active ? 'Deactivate user?' : 'Reactivate user?'}
        description={
          deactivateTarget?.is_active
            ? `${deactivateTarget?.full_name} will no longer be able to sign in. Their historical activity is retained.`
            : `${deactivateTarget?.full_name} will be able to sign in again with their existing password.`
        }
        confirmLabel={deactivateTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        tone={deactivateTarget?.is_active ? 'danger' : 'primary'}
      />
    </div>
  )
}

function UserFormModal({
  open,
  user,
  roles,
  onClose,
  onSaved,
}: {
  open: boolean
  user?: User
  roles: Role[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [password, setPassword] = useState('')
  const [roleId, setRoleId] = useState(
    user ? String(user.role.id) : roles[0] ? String(roles[0].id) : '',
  )
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => {
      if (user) {
        return api.patch<User>(`/users/${user.id}`, {
          full_name: fullName.trim(),
          role_id: Number(roleId),
          ...(password ? { password } : {}),
        })
      }
      return api.post<User>('/users', {
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        role_id: Number(roleId),
      })
    },
    onSuccess: () => {
      toast.notify(user ? 'User updated' : 'User created', 'success', fullName)
      onSaved()
    },
    onError: (caught) => setError(errorMessage(caught)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.')
      return
    }
    if (!user && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    if (!user && password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (user && password && password.length < 8) {
      setError('A new password must be at least 8 characters.')
      return
    }
    mutation.mutate()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={user ? 'Edit team member' : 'Invite team member'}
      description={user ? user.email : 'Create an account with a role-based permission set.'}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button form="user-form" type="submit" loading={mutation.isPending}>
            {user ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="space-y-4">
        <Field label="Full name" htmlFor="user-name" required>
          <Input
            id="user-name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            minLength={2}
            required
          />
        </Field>
        {!user && (
          <Field label="Email" htmlFor="user-email" required>
            <Input
              id="user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@stockflow.dev"
              required
            />
          </Field>
        )}
        <Field
          label={user ? 'New password (optional)' : 'Password'}
          htmlFor="user-password"
          required={!user}
          hint={user ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}
        >
          <Input
            id="user-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            required={!user}
          />
        </Field>
        <Field
          label="Role"
          htmlFor="user-role"
          required
          hint="Permissions are enforced by the API."
        >
          <Select
            id="user-role"
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
            required
          >
            <option value="" disabled>
              Select role
            </option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {ROLE_LABELS[role.name] ?? role.name}
              </option>
            ))}
          </Select>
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

function RolesTab({ currentRole }: { currentRole?: string }) {
  const roles = useRoles()

  if (roles.isError) {
    return (
      <SectionCard>
        <ErrorState message={errorMessage(roles.error)} onRetry={() => void roles.refetch()} />
      </SectionCard>
    )
  }

  if (roles.isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-48 w-full rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(roles.data ?? []).map((role) => (
        <SectionCard
          key={role.id}
          title={ROLE_LABELS[role.name] ?? role.name}
          description={role.description}
          action={role.name === currentRole ? <Badge tone="brand">Your role</Badge> : undefined}
        >
          <div className="flex flex-wrap gap-1.5">
            {role.permissions.map((permission) => (
              <span
                key={permission}
                className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-500 ring-1 ring-inset ring-slate-200"
              >
                <Check className="size-2.5 text-emerald-500" />
                {permission}
              </span>
            ))}
          </div>
          <p className="mt-3 border-t border-slate-100 pt-3 text-[10px] text-slate-400">
            {role.permissions.length} permissions · stored on the role and enforced on every
            request.
          </p>
        </SectionCard>
      ))}
    </div>
  )
}

function SystemTab() {
  const info = useSystemInfo()

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <SectionCard
          title="Platform information"
          description="Runtime configuration exposed by the API."
        >
          {info.isError ? (
            <ErrorState message={errorMessage(info.error)} onRetry={() => void info.refetch()} />
          ) : info.isLoading || !info.data ? (
            <div className="space-y-3">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InfoRow label="Application" value={`${info.data.name} v${info.data.version}`} />
              <InfoRow label="Environment" value={info.data.environment} />
              <InfoRow label="Database" value={info.data.database} />
              <InfoRow label="Authentication" value={info.data.authentication} />
              <InfoRow label="API prefix" value={info.data.api_prefix} />
              <InfoRow
                label="Demo data"
                value={info.data.demo_data_enabled ? 'Enabled' : 'Disabled'}
              />
            </div>
          )}
        </SectionCard>

        {info.data?.demo_data_enabled && (
          <SectionCard title="Demo accounts" description="Seeded users for exploring each role.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Role
                    </th>
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Email
                    </th>
                    <th className="py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Password
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Administrator', 'admin@stockflow.dev', 'Admin@12345'],
                    ['Inventory Manager', 'inventory@stockflow.dev', 'Demo@12345'],
                    ['Warehouse Staff', 'warehouse@stockflow.dev', 'Demo@12345'],
                    ['Order Manager', 'orders@stockflow.dev', 'Demo@12345'],
                    ['Procurement Manager', 'procurement@stockflow.dev', 'Demo@12345'],
                  ].map(([role, email, password]) => (
                    <tr key={email} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 font-medium text-slate-700">{role}</td>
                      <td className="py-2 font-mono text-[10.5px] text-slate-600">{email}</td>
                      <td className="py-2 font-mono text-[10.5px] text-slate-400">{password}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
              Demo credentials are created by the seed script and are intended for portfolio review
              only.
            </p>
          </SectionCard>
        )}
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <BookOpen className="size-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900">API documentation</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Interactive OpenAPI docs are served by FastAPI at the API prefix. Explore every endpoint
            and schema.
          </p>
          <a
            href={`${API_BASE}/docs`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
          >
            Open Swagger UI
          </a>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Database className="size-3.5 text-slate-400" /> Architecture
          </div>
          <ul className="mt-2.5 space-y-2 text-[10.5px] leading-relaxed text-slate-500">
            <li>Modular monolith: FastAPI + SQLAlchemy + PostgreSQL.</li>
            <li>Immutable inventory ledger with row-level locking.</li>
            <li>JWT auth with server-enforced role permissions.</li>
            <li>Dockerised with Alembic migrations on boot.</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
      <p className="text-[9.5px] uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 truncate text-[11.5px] font-semibold capitalize text-slate-800">
        {value}
      </p>
    </div>
  )
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
