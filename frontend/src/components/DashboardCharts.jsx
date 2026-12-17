import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const numberFormat = new Intl.NumberFormat('en-US');
const shortFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

function ChartTooltip({ active, payload, label, kind }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="chart-tooltip">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      {payload.map((item) => (
        <p key={item.dataKey} className="flex items-center justify-between gap-6 text-sm text-slate-700">
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />{item.name}</span>
          <span className="font-semibold tabular-nums">{numberFormat.format(item.value)}{kind === 'trend' && item.dataKey === 'errors' ? ' errors' : ''}</span>
        </p>
      ))}
    </div>
  );
}

function EmptyChart({ message }) {
  return <div className="grid h-[300px] place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center text-sm text-slate-500">{message}</div>;
}

export function DailyTrendChart({ data }) {
  if (!data.length) return <EmptyChart message="No usage records match these filters." />;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={data} margin={{ top: 12, right: 4, bottom: 2, left: 0 }}>
        <CartesianGrid vertical={false} stroke="#e8edf4" strokeDasharray="3 3" />
        <XAxis dataKey="dateLabel" tickLine={false} axisLine={false} tick={{ fill: '#8491a4', fontSize: 11 }} minTickGap={28} />
        <YAxis yAxisId="requests" tickLine={false} axisLine={false} tick={{ fill: '#8491a4', fontSize: 11 }} tickFormatter={(value) => shortFormat.format(value)} width={48} />
        <YAxis yAxisId="errors" orientation="right" tickLine={false} axisLine={false} tick={{ fill: '#8491a4', fontSize: 11 }} tickFormatter={(value) => shortFormat.format(value)} width={42} />
        <Tooltip content={<ChartTooltip kind="trend" />} />
        <Legend verticalAlign="top" align="right" iconType="circle" iconSize={8} wrapperStyle={{ paddingBottom: 16, fontSize: 12 }} />
        <Bar yAxisId="requests" dataKey="requests" name="Requests" fill="#4169e1" radius={[4, 4, 0, 0]} maxBarSize={22} />
        <Line yAxisId="errors" type="monotone" dataKey="errors" name="Errors" stroke="#ec735f" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function ServiceUsageChart({ data }) {
  if (!data.length) return <EmptyChart message="No service totals to display." />;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }} barCategoryGap={12}>
        <CartesianGrid horizontal={false} stroke="#e8edf4" strokeDasharray="3 3" />
        <XAxis type="number" tickLine={false} axisLine={false} tick={{ fill: '#8491a4', fontSize: 11 }} tickFormatter={(value) => shortFormat.format(value)} />
        <YAxis type="category" dataKey="service" tickLine={false} axisLine={false} tick={{ fill: '#637187', fontSize: 11 }} width={108} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f5f7fb' }} />
        <Bar dataKey="requests" name="Requests" fill="#20a890" radius={[0, 5, 5, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
