function MetricIcon({ kind }) {
  const common = 'h-5 w-5';
  if (kind === 'requests') {
    return <svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" strokeLinecap="round" /><circle cx="18" cy="17" r="2" /></svg>;
  }
  if (kind === 'errors') {
    return <svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3 2.8 19h18.4L12 3Z" strokeLinejoin="round" /><path d="M12 9v4m0 3h.01" strokeLinecap="round" /></svg>;
  }
  return <svg className={common} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18m-13 5h4" strokeLinecap="round" /></svg>;
}

export default function MetricCard({ label, value, helper, kind, tone, loading }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-700 ring-blue-100',
    rose: 'bg-rose-50 text-rose-700 ring-rose-100',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  };

  return (
    <article className="metric-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          {loading ? (
            <div className="mt-3 h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
          ) : (
            <p className="mt-2 text-[1.7rem] font-semibold tracking-tight text-slate-900 sm:text-3xl">{value}</p>
          )}
          <p className="mt-2 text-xs text-slate-500">{loading ? 'Loading latest data…' : helper}</p>
        </div>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${tones[tone]}`}>
          <MetricIcon kind={kind} />
        </span>
      </div>
    </article>
  );
}
