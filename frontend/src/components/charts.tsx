import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCompact, formatCurrency, formatDate, formatNumber } from '@/lib/format'

const AXIS = { fontSize: 10.5, fill: '#94a3b8' }
const GRID = '#f1f5f9'

const STATUS_COLOURS: Record<string, string> = {
  pending: '#f59e0b',
  confirmed: '#0ea5e9',
  picking: '#6366f1',
  packed: '#8b5cf6',
  shipped: '#3b82f6',
  delivered: '#10b981',
  cancelled: '#ef4444',
}

function ChartTooltip({
  active,
  payload,
  label,
  money = false,
}: {
  active?: boolean
  payload?: { name?: string | number; value?: number | string; color?: string }[]
  label?: string
  money?: boolean
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-pop">
      {label && (
        <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
          {label}
        </p>
      )}
      {payload.map((entry) => (
        <div key={String(entry.name)} className="flex items-center gap-2 text-xs">
          <span className="size-1.5 rounded-full" style={{ background: entry.color }} />
          <span className="capitalize text-slate-500">{String(entry.name)}</span>
          <span className="ml-auto font-semibold text-slate-900">
            {money
              ? formatCurrency(Number(entry.value))
              : Number(entry.value).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  )
}

export function RevenueAreaChart({
  data,
  height = 260,
}: {
  data: { date: string; orders: number; revenue: number }[]
  height?: number
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: -12 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity={0.28} />
            <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          tickFormatter={(value: string) => formatDate(value).slice(0, 6)}
          minTickGap={24}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          tickFormatter={(value: number) => formatCompact(value)}
          width={58}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload?.map((item) => ({
                name: item.name,
                value: item.value as number,
                color: item.color,
              }))}
              label={label ? formatDate(label as string) : undefined}
              money
            />
          )}
        />
        <Area
          type="monotone"
          dataKey="revenue"
          name="Revenue"
          stroke="#6366f1"
          strokeWidth={2}
          fill="url(#revenueFill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function OrdersBarChart({
  data,
  height = 220,
}: {
  data: { period?: string; date?: string; orders: number }[]
  height?: number
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: -22 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey={(row: { period?: string; date?: string }) => row.period ?? row.date ?? ''}
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          tickFormatter={(value: string) => formatDate(value).slice(0, 6)}
          minTickGap={24}
        />
        <YAxis tickLine={false} axisLine={false} tick={AXIS} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: '#f8fafc' }}
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload?.map((item) => ({
                name: item.name,
                value: item.value as number,
                color: item.color,
              }))}
              label={label ? formatDate(label as string) : undefined}
            />
          )}
        />
        <Bar dataKey="orders" name="Orders" fill="#4f46e5" radius={[4, 4, 0, 0]} maxBarSize={26} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function StatusDonut({
  data,
  height = 220,
}: {
  data: { status: string; count: number }[]
  height?: number
}) {
  const rows = data.filter((row) => row.count > 0)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={rows}
          dataKey="count"
          nameKey="status"
          innerRadius={54}
          outerRadius={78}
          paddingAngle={2}
          strokeWidth={0}
        >
          {rows.map((row) => (
            <Cell key={row.status} fill={STATUS_COLOURS[row.status] ?? '#94a3b8'} />
          ))}
        </Pie>
        <Tooltip
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload?.map((item) => ({
                name: item.name,
                value: item.value as number,
                color: (item.payload as { fill?: string })?.fill,
              }))}
            />
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function HorizontalBarChart({
  data,
  height = 240,
  color = '#6366f1',
  valueFormatter = formatNumber,
}: {
  data: { name: string; value: number }[]
  height?: number
  color?: string
  valueFormatter?: (value: number) => string
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 18, bottom: 0, left: 4 }}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis
          type="number"
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          allowDecimals={false}
          tickFormatter={valueFormatter}
        />
        <YAxis
          type="category"
          dataKey="name"
          tickLine={false}
          axisLine={false}
          tick={{ ...AXIS, fontSize: 11 }}
          width={120}
        />
        <Tooltip
          cursor={{ fill: '#f8fafc' }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload?.map((item) => ({
                name: item.name,
                value: item.value as number,
                color,
              }))}
            />
          )}
        />
        <Bar dataKey="value" name="Value" fill={color} radius={[0, 4, 4, 0]} maxBarSize={20} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TrendLine({
  data,
  dataKey = 'value',
  height = 60,
  color = '#4f46e5',
}: {
  data: Record<string, unknown>[]
  dataKey?: string
  height?: number
  color?: string
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data}>
        <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.8} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  )
}

export { STATUS_COLOURS }
