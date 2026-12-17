import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { getDataQuality, getHealth, getServices, getSummary, getUsage } from './api.js';
import MetricCard from './components/MetricCard.jsx';

const DailyTrendChart = lazy(() => import('./components/DashboardCharts.jsx').then((module) => ({ default: module.DailyTrendChart })));
const ServiceUsageChart = lazy(() => import('./components/DashboardCharts.jsx').then((module) => ({ default: module.ServiceUsageChart })));

const integerFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });

function summarizeRecords(records) {
  const requests = records.reduce((total, row) => total + row.requests, 0);
  const errors = records.reduce((total, row) => total + row.errors, 0);
  const cost = records.reduce((total, row) => total + row.cost_usd, 0);
  return {
    total_requests: requests,
    total_errors: errors,
    total_net_cost_usd: cost,
    overall_error_rate: requests ? (errors / requests) * 100 : 0,
  };
}

function formatDateLabel(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : 'Something went wrong while loading the dashboard.';
}

function ChartDataTable({ caption, rows, columns, rowKey }) {
  return (
    <details className="mt-3 border-t border-slate-100 pt-3 text-xs">
      <summary className="cursor-pointer font-medium text-slate-600 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-2">
        View chart data table
      </summary>
      <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>{columns.map((column) => <th key={column.label} scope="col" className="px-3 py-2 font-semibold">{column.label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[rowKey]} className="border-t border-slate-100 text-slate-700">
                {columns.map((column) => <td key={column.label} className="px-3 py-2 tabular-nums">{column.value(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function BrandMark() {
  return <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-500 text-white shadow-lg shadow-blue-950/25"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 17V7l5 5 3-3 8 8M4 17h16" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
}

function Sidebar() {
  return (
    <aside className="hidden min-h-screen w-[248px] shrink-0 flex-col bg-[#101a2b] px-5 py-6 text-slate-300 lg:flex">
      <div className="flex items-center gap-3 px-1">
        <BrandMark />
        <div><p className="text-sm font-semibold tracking-wide text-white">Northstar</p><p className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-slate-500">Operations</p></div>
      </div>
      <div className="mt-12">
        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Workspace</p>
        <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-3 text-sm font-medium text-white ring-1 ring-inset ring-white/10">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] text-blue-300" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="11" width="7" height="10" rx="1.5" /><rect x="3" y="14" width="8" height="7" rx="1.5" /></svg>
          Service usage
        </div>
      </div>
      <div className="mt-auto rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <p className="text-xs font-medium text-white">Usage overview</p>
        <p className="mt-1.5 text-xs leading-5 text-slate-400">Requests, errors, and spend across your services.</p>
        <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live dataset</div>
      </div>
    </aside>
  );
}

function FilterPanel({ services, service, setService, startDate, setStartDate, endDate, setEndDate, coverage, onReset }) {
  return (
    <section className="filter-panel" aria-label="Dashboard filters">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-800">Filter the view</p>
          <p className="mt-1 text-xs text-slate-500">KPIs and charts refresh from matching usage records.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:flex xl:items-end">
          <label className="filter-field sm:col-span-2 xl:w-52">
            <span>Service</span>
            <select value={service} onChange={(event) => setService(event.target.value)}>
              <option value="">All services</option>
              {services.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="filter-field xl:w-40">
            <span>From</span>
            <input type="date" value={startDate} min={coverage?.start_date || undefined} max={endDate || coverage?.end_date || undefined} onChange={(event) => setStartDate(event.target.value)} aria-label="Start date" />
          </label>
          <label className="filter-field xl:w-40">
            <span>To</span>
            <input type="date" value={endDate} min={startDate || coverage?.start_date || undefined} max={coverage?.end_date || undefined} onChange={(event) => setEndDate(event.target.value)} aria-label="End date" />
          </label>
          <button className="reset-button sm:col-span-2 xl:mb-px" type="button" onClick={onReset} disabled={!service && !startDate && !endDate}>Reset filters</button>
        </div>
      </div>
    </section>
  );
}

function QualityNote({ quality }) {
  if (!quality) return null;
  const negativeCost = quality.suspicious_cost_records?.[0]?.cost_usd;
  const coverage = quality.missing_date_coverage;
  const serviceGaps = Object.entries(coverage?.by_service || {}).filter(([, item]) => item.missing_date_count > 0);
  const collisions = quality.normalized_service_collisions?.records || [];

  return (
    <section className="quality-note" aria-label="Data quality notes">
      <span className="quality-icon"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" strokeLinecap="round" /></svg></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-700">Data quality</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {quality.duplicate_records} exact duplicate{quality.duplicate_records === 1 ? '' : 's'} excluded · {quality.missing_p95_values} missing latency value{quality.missing_p95_values === 1 ? '' : 's'} retained as null
          {negativeCost !== undefined && <> · Negative cost {currencyFormat.format(negativeCost)} retained in net spend</>}
          {coverage && <> · {coverage.missing_date_count} full-calendar date gap{coverage.missing_date_count === 1 ? '' : 's'} within {coverage.start_date} to {coverage.end_date}</>}
        </p>
        {serviceGaps.length > 0 && (
          <p className="mt-1 text-xs leading-5 text-amber-800">
            Service date gaps: {serviceGaps.slice(0, 3).map(([name, item]) => `${name} (${item.missing_dates.map(formatDateLabel).join(', ')})`).join('; ')}
            {serviceGaps.length > 3 && `; and ${serviceGaps.length - 3} more services`}
          </p>
        )}
        {collisions.slice(0, 3).map((collision) => (
          <p key={`${collision.date}-${collision.service}-${collision.region}`} className="mt-1 text-xs leading-5 text-amber-800">
            Potential name collision kept: {collision.original_service_names.join(' / ')} · {formatDateLabel(collision.date)} · {collision.region}; both records remain in totals.
          </p>
        ))}
        {collisions.length > 3 && <p className="mt-1 text-xs text-amber-800">{collisions.length - 3} more normalized-name collision groups.</p>}
      </div>
    </section>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" aria-live="assertive" aria-atomic="true" className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-8 text-center">
      <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-white text-rose-600 ring-1 ring-rose-200"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 8v5m0 3h.01M4.9 19h14.2a1 1 0 0 0 .9-1.5L13 5a1.2 1.2 0 0 0-2 0L4 17.5a1 1 0 0 0 .9 1.5Z" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
      <h2 className="mt-3 text-sm font-semibold text-rose-900">Couldn’t load dashboard data</h2>
      <p className="mx-auto mt-1 max-w-lg text-sm text-rose-800">{message}. Check that the FastAPI server is running at 127.0.0.1:8000.</p>
      <button type="button" className="mt-4 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800" onClick={onRetry}>Try again</button>
    </div>
  );
}

function ChartCard({ title, subtitle, children, className = '' }) {
  return <section className={`chart-card ${className}`}><div className="mb-4"><h2 className="text-sm font-semibold text-slate-800">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>{children}</section>;
}

export default function App() {
  const [services, setServices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [quality, setQuality] = useState(null);
  const [health, setHealth] = useState(null);
  const [records, setRecords] = useState([]);
  const [count, setCount] = useState(0);
  const [service, setService] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [metadataLoading, setMetadataLoading] = useState(true);
  const [usageLoading, setUsageLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const filtersActive = Boolean(service || startDate || endDate);

  useEffect(() => {
    const controller = new AbortController();
    setMetadataLoading(true);
    setError('');
    Promise.all([
      getHealth(controller.signal),
      getServices(controller.signal),
      getSummary(controller.signal),
      getDataQuality(controller.signal),
    ]).then(([healthData, serviceData, summaryData, qualityData]) => {
      if (healthData.status !== 'ok' || !healthData.data_available) throw new Error(healthData.message || 'The API cannot read the dataset.');
      setHealth(healthData);
      setServices(serviceData.services);
      setSummary(summaryData);
      setQuality(qualityData);
    }).catch((loadError) => {
      if (!controller.signal.aborted) setError(getErrorMessage(loadError));
    }).finally(() => {
      if (!controller.signal.aborted) setMetadataLoading(false);
    });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setUsageLoading(true);
    setError('');
    getUsage({ service, start_date: startDate, end_date: endDate }, controller.signal)
      .then((usageData) => {
        setRecords(usageData.records);
        setCount(usageData.count);
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) setError(getErrorMessage(loadError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setUsageLoading(false);
      });
    return () => controller.abort();
  }, [service, startDate, endDate, reloadKey]);

  const dailyData = useMemo(() => {
    const byDate = new Map();
    records.forEach((row) => {
      const day = byDate.get(row.date) || { date: row.date, dateLabel: formatDateLabel(row.date), requests: 0, errors: 0 };
      day.requests += row.requests;
      day.errors += row.errors;
      byDate.set(row.date, day);
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [records]);

  const serviceData = useMemo(() => {
    const byService = new Map();
    records.forEach((row) => byService.set(row.service, (byService.get(row.service) || 0) + row.requests));
    return [...byService.entries()].map(([name, requests]) => ({ service: name, requests })).sort((a, b) => b.requests - a.requests);
  }, [records]);

  const filteredSummary = useMemo(() => filtersActive ? summarizeRecords(records) : summary, [filtersActive, records, summary]);
  const coverage = quality?.missing_date_coverage;
  const negativeCosts = records.filter((row) => row.cost_usd < 0);
  const busy = metadataLoading || usageLoading;
  const rowsLabel = `${integerFormat.format(count)} ${count === 1 ? 'record' : 'records'}`;

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900">
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <div className="mx-auto max-w-[1500px] px-4 pb-10 pt-5 sm:px-7 sm:pt-7 xl:px-10">
            <header className="mb-7 flex flex-col gap-4 border-b border-slate-200/80 pb-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 lg:hidden"><BrandMark /><div><p className="text-sm font-semibold text-slate-900">Northstar</p><p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Operations</p></div></div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-blue-700">Operations / Usage</p>
                <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-950 sm:text-[1.8rem]">Service usage</h1>
                <p className="mt-1 text-sm text-slate-500">Monitor traffic, errors, and spend across your services.</p>
              </div>
              <div className="flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-sm sm:self-center">
                <span className={`h-2 w-2 rounded-full ${health?.status === 'ok' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                {health?.status === 'ok' ? 'API connected' : metadataLoading ? 'Connecting…' : 'API unavailable'}
              </div>
            </header>

            <div className="space-y-5">
              <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {error ? `Dashboard error: ${error}` : busy ? 'Loading dashboard data.' : `${rowsLabel} loaded.`}
              </p>
              <FilterPanel services={services} service={service} setService={setService} startDate={startDate} setStartDate={setStartDate} endDate={endDate} setEndDate={setEndDate} coverage={coverage} onReset={() => { setService(''); setStartDate(''); setEndDate(''); }} />

              {error ? <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} /> : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div><h2 className="text-sm font-semibold text-slate-800">At a glance</h2><p className="mt-1 text-xs text-slate-500">{filtersActive ? 'Filtered results' : 'All available usage'} · {rowsLabel}</p></div>
                    {negativeCosts.length > 0 && <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">{negativeCosts.length} negative cost {negativeCosts.length === 1 ? 'entry' : 'entries'} included in net spend</span>}
                  </div>
                  <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Usage metrics">
                    <MetricCard label="Total requests" value={filteredSummary ? integerFormat.format(filteredSummary.total_requests) : ''} helper="Across matching service records" kind="requests" tone="blue" loading={busy} />
                    <MetricCard label="Total errors" value={filteredSummary ? integerFormat.format(filteredSummary.total_errors) : ''} helper={filteredSummary ? `${percentFormat.format(filteredSummary.overall_error_rate / 100)} of requests` : ''} kind="errors" tone="rose" loading={busy} />
                    <MetricCard label="Total cost" value={filteredSummary ? currencyFormat.format(filteredSummary.total_net_cost_usd) : ''} helper="Net cost in USD, including adjustments" kind="cost" tone="emerald" loading={busy} />
                  </section>

                  <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(360px,1fr)]" aria-label="Usage charts" aria-busy={usageLoading}>
                    <ChartCard title="Daily usage trend" subtitle="Requests and errors by observed date; each measure uses its own axis.">
                      {usageLoading ? <div className="h-[300px] animate-pulse rounded-xl bg-slate-50" /> : <Suspense fallback={<div className="h-[300px] animate-pulse rounded-xl bg-slate-50" />}><DailyTrendChart data={dailyData} /></Suspense>}
                      {!usageLoading && dailyData.length > 0 && <ChartDataTable caption="Daily request and error totals for the selected records." rows={dailyData} rowKey="date" columns={[{ label: 'Date', value: (row) => row.date }, { label: 'Requests', value: (row) => integerFormat.format(row.requests) }, { label: 'Errors', value: (row) => integerFormat.format(row.errors) }]} />}
                    </ChartCard>
                    <ChartCard title="Usage by service" subtitle="Total requests for each service in the selected view.">
                      {usageLoading ? <div className="h-[300px] animate-pulse rounded-xl bg-slate-50" /> : <Suspense fallback={<div className="h-[300px] animate-pulse rounded-xl bg-slate-50" />}><ServiceUsageChart data={serviceData} /></Suspense>}
                      {!usageLoading && serviceData.length > 0 && <ChartDataTable caption="Request totals for each service in the selected records." rows={serviceData} rowKey="service" columns={[{ label: 'Service', value: (row) => row.service }, { label: 'Requests', value: (row) => integerFormat.format(row.requests) }]} />}
                    </ChartCard>
                  </section>

                  <QualityNote quality={quality} />
                  <p className="px-1 text-[11px] text-slate-400">Data shown from the connected API · dates without records are not added to the charts.</p>
                </>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
