import { useNavigate, useSearch } from '@tanstack/react-router'
import { clsx } from 'clsx'
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Truck,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { usePublicInfo } from '@/lib/queries'

const DEMO_ACCOUNTS = [
  { label: 'Administrator', email: 'admin@stockflow.dev', password: 'Admin@12345' },
  { label: 'Order manager', email: 'orders@stockflow.dev', password: 'Demo@12345' },
  { label: 'Warehouse staff', email: 'warehouse@stockflow.dev', password: 'Demo@12345' },
  { label: 'Procurement', email: 'procurement@stockflow.dev', password: 'Demo@12345' },
]

const SAFE_REDIRECT = /^\/(?![/\\])/

function safeRedirect(value: string | undefined): string {
  return value && SAFE_REDIRECT.test(value) ? value : '/'
}

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { redirect?: string }
  const publicInfo = usePublicInfo()
  const demoEnabled = publicInfo.data?.demo_data_enabled ?? false
  const prefilled = useRef(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (demoEnabled && !prefilled.current) {
      prefilled.current = true
      setEmail(DEMO_ACCOUNTS[0].email)
      setPassword(DEMO_ACCOUNTS[0].password)
    }
  }, [demoEnabled])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login(email.trim(), password)
      const target = safeRedirect(search.redirect)
      await navigate({ to: target })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Unable to sign in. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden w-[54%] flex-col justify-between overflow-hidden bg-[#0b1220] p-10 lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute -right-24 -top-24 size-[420px] rounded-full opacity-30 blur-3xl"
          style={{ background: 'radial-gradient(circle, #4f46e5 0%, transparent 65%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 size-[380px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #0ea5e9 0%, transparent 65%)' }}
        />
        <div className="relative z-10 flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-brand-600 shadow-lg shadow-brand-950/50">
            <Boxes className="size-5 text-white" strokeWidth={1.9} />
          </div>
          <div>
            <p className="text-base font-semibold tracking-tight text-white">StockFlow</p>
            <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-slate-500">
              Inventory & fulfillment
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-slate-300">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Live multi-warehouse operations
          </div>
          <h1 className="text-[38px] font-semibold leading-[1.08] tracking-[-0.03em] text-white xl:text-[44px]">
            Every unit accounted for.
            <span className="block text-slate-500">Every order on time.</span>
          </h1>
          <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-slate-400">
            StockFlow connects inventory, orders, fulfillment and purchasing into one dependable
            operating system — with a movement ledger you can actually audit.
          </p>

          <div className="mt-9 rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-slate-300">Today at a glance</p>
              <span className="text-[9.5px] font-medium text-slate-500">Hyderabad · Bangalore</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {[
                { label: 'Units on hand', value: '2,486', icon: Boxes, tone: 'text-brand-300' },
                {
                  label: 'Ready to ship',
                  value: '38',
                  icon: PackageCheck,
                  tone: 'text-emerald-300',
                },
                { label: 'On-time rate', value: '98.4%', icon: TrendingUp, tone: 'text-sky-300' },
              ].map((metric) => (
                <div key={metric.label} className="rounded-lg bg-white/[0.04] px-3 py-2.5">
                  <metric.icon className={clsx('size-3.5', metric.tone)} />
                  <p className="mt-2 text-lg font-semibold leading-none text-white">
                    {metric.value}
                  </p>
                  <p className="mt-1 text-[9.5px] text-slate-500">{metric.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {[
                {
                  text: 'SO-00031 picked and packed',
                  meta: 'warehouse@stockflow.dev',
                  icon: PackageCheck,
                },
                {
                  text: 'PO-00014 received · 120 units',
                  meta: 'procurement@stockflow.dev',
                  icon: Truck,
                },
                {
                  text: 'TRF-00009 dispatched to BLR-01',
                  meta: 'inventory@stockflow.dev',
                  icon: ArrowRight,
                },
              ].map((event) => (
                <div
                  key={event.text}
                  className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-3 py-2"
                >
                  <event.icon className="size-3 text-slate-500" />
                  <p className="min-w-0 flex-1 truncate text-[10.5px] text-slate-300">
                    {event.text}
                  </p>
                  <p className="hidden text-[9px] text-slate-600 xl:block">{event.meta}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-6 text-[10px] text-slate-600">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5" /> Role-based access
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5" /> Immutable ledger
          </span>
          <span className="flex items-center gap-1.5">
            <Lock className="size-3.5" /> JWT sessions
          </span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[390px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex size-9 items-center justify-center rounded-xl bg-brand-600">
              <Boxes className="size-5 text-white" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-slate-900">StockFlow</p>
              <p className="text-[9.5px] font-medium uppercase tracking-[0.18em] text-slate-400">
                Inventory & fulfillment
              </p>
            </div>
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">
            Welcome back
          </p>
          <h2 className="mt-1 text-[26px] font-semibold tracking-[-0.02em] text-slate-900">
            Sign in to your workspace
          </h2>
          <p className="mt-1.5 text-[13px] text-slate-500">
            {demoEnabled
              ? 'Use your company credentials or a demo account below.'
              : 'Use your company credentials to continue.'}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="email" className="field-label">
                Email address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  placeholder="you@company.com"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="field-label">
                  Password
                </label>
                {demoEnabled && (
                  <span className="text-[10.5px] text-slate-400">Demo environment</span>
                )}
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-10 text-sm shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  placeholder="••••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : null}
              {loading ? 'Signing in…' : 'Sign in'}
              {!loading && <ArrowRight className="size-4" />}
            </button>
          </form>

          {demoEnabled && (
            <div className="mt-7">
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Demo accounts
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => {
                      setEmail(account.email)
                      setPassword(account.password)
                      setError(null)
                    }}
                    className={clsx(
                      'rounded-lg border px-2.5 py-2 text-left transition',
                      email === account.email
                        ? 'border-brand-200 bg-brand-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50',
                    )}
                  >
                    <p className="text-[11px] font-semibold text-slate-800">{account.label}</p>
                    <p className="mt-0.5 truncate text-[9.5px] text-slate-500">{account.email}</p>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-center text-[10px] leading-relaxed text-slate-400">
                Demo password:{' '}
                <span className="font-mono font-medium text-slate-500">Admin@12345</span> /{' '}
                <span className="font-mono font-medium text-slate-500">Demo@12345</span>
              </p>
            </div>
          )}

          <p className="mt-8 text-center text-[10.5px] text-slate-400">
            StockFlow v1.1.0 · {demoEnabled ? 'Fictional demo data' : 'Inventory & fulfillment'}
          </p>
        </div>
      </div>
    </div>
  )
}
