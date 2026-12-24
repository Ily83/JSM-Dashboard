import { useMemo, useState } from 'react';
import type { Alert, SyncMeta } from '../../shared/types';
import { formatRelative } from '../lib/format';
import { searchText } from '../lib/filterEngine';
import { useNow } from '../lib/now';
import { confidence } from '../lib/opsReview';
import { compileQuery } from '../lib/query';
import { useStore } from '../lib/store';
import { chartBuckets, DEFAULT_CHART, type ChartBucket, type ChartConfig, type ChartField, type ChartMeasure, type ChartPeriod, type ChartPriority, type ChartType } from '../lib/visualization';
import { patchPrefs, prefsStore } from '../state/prefs';
import { DetailPanel } from './DetailPanel';

const FIELD_LABELS: Record<ChartField, string> = {
  priority: 'Priority', status: 'Status', customer: 'Customer', service: 'Service', source: 'Source',
  assignee: 'Assignee', team: 'Team', tag: 'Tag', day: 'Created day (UTC)',
};
/** The colours of a donut are tokens in index.css. They start again after the last one. */
const SERIES = 12;
const seriesColor = (i: number) => `var(--series-${(i % SERIES) + 1})`;

function Chart({ buckets, type }: Readonly<{ buckets: ChartBucket[]; type: ChartType }>) {
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const total = buckets.reduce((sum, b) => sum + b.value, 0);
  if (!buckets.length) return <p className="text-muted">No matching alerts.</p>;
  if (type === 'bar') return <div className="grid gap-2" aria-label="Bar chart">
    {buckets.map((b) => <div key={b.label} className="grid grid-cols-[minmax(5rem,12rem)_minmax(4rem,1fr)_auto] items-center gap-2 text-caption">
      <span className="truncate" title={b.label}>{b.label}</span>
      <span className="h-4 rounded-sm bg-accent" style={{ width: `${100 * b.value / max}%` }} />
      <span className="tabular-nums">{b.value.toLocaleString()}</span>
    </div>)}
  </div>;
  if (type === 'donut') {
    let offset = 0;
    return <div className="flex flex-wrap items-center gap-4" aria-label="Donut chart">
      <svg viewBox="0 0 42 42" width="180" height="180" role="img" aria-label="Chart proportions">
        {buckets.map((b, i) => {
          const share = total ? 100 * b.value / total : 0;
          const start = offset;
          offset += share;
          return <circle key={b.label} cx="21" cy="21" r="15.9155" fill="none" style={{ stroke: seriesColor(i) }}
            strokeWidth="7" strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={25 - start}><title>{b.label}: {b.value}</title></circle>;
        })}
      </svg>
      <ul className="grid gap-1 text-caption">{buckets.map((b, i) => <li key={b.label}>
        <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ backgroundColor: seriesColor(i) }} />
        {b.label}: {b.value.toLocaleString()}
      </li>)}</ul>
    </div>;
  }
  const first = Date.parse(`${buckets[0].label}T00:00:00Z`);
  const last = Date.parse(`${buckets.at(-1)!.label}T00:00:00Z`);
  const x = (label: string) => first === last ? 50 : 5 + 90 * (Date.parse(`${label}T00:00:00Z`) - first) / (last - first);
  const y = (value: number) => 90 - 80 * value / max;
  return <div aria-label="Line chart">
    <svg viewBox="0 0 100 100" className="h-48 w-full" preserveAspectRatio="none" role="img" aria-label="Alerts by creation day">
      <polyline fill="none" stroke="currentColor" strokeWidth="0.8" vectorEffect="non-scaling-stroke"
        points={buckets.map((b) => `${x(b.label)},${y(b.value)}`).join(' ')} />
      {buckets.map((b) => <circle key={b.label} cx={x(b.label)} cy={y(b.value)} r="1.2" fill="currentColor"><title>{b.label}: {b.value}</title></circle>)}
    </svg>
    <div className="flex justify-between text-caption text-muted"><span>{buckets[0].label}</span><span>{buckets.at(-1)!.label}</span></div>
  </div>;
}

export function Visualizations({ alerts, meta, requestError, ready, scope }: Readonly<{
  alerts: Alert[]; meta: SyncMeta | undefined; requestError: string | null; ready: boolean; scope: string[];
}>) {
  const prefs = useStore(prefsStore);
  const now = useNow();
  const [config, setConfig] = useState<ChartConfig>(DEFAULT_CHART);
  const [name, setName] = useState('');
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState('');
  const query = useMemo(() => compileQuery(config.query, { now, searchText }), [config.query, now]);
  const buckets = useMemo(() => {
    if (!query.ok) return [];
    return chartBuckets(query.predicate ? alerts.filter(query.predicate) : alerts, config, now);
  }, [alerts, config, now, query]);
  const shown = config.field === 'day' ? buckets.slice(-30) : buckets.slice(0, 12);
  const selected = buckets.find((b) => b.label === selectedBucket);
  const issues = confidence(meta, requestError, now);
  const update = (patch: Partial<ChartConfig>) => { setConfig((old) => ({ ...old, ...patch })); setSelectedBucket(null); };
  return <div className="relative flex min-h-0 flex-1 gap-3">
    <main className="card min-h-0 min-w-0 flex-1 overflow-y-auto p-3">
      <div className="flex flex-wrap items-center gap-3 text-caption text-muted">
        <span>{meta?.lastSyncAt ? `Synced ${formatRelative(meta.lastSyncAt, now)}` : 'Not synced'}</span>
        {issues.map((issue) => <span className="font-semibold text-warn" key={issue}>{issue}</span>)}
        <span>{scope.length ? `Customers: ${scope.join(', ')}` : 'All customers'}</span>
      </div>
      {!ready ? <p className="mt-3 text-muted">{requestError ?? 'Loading alerts…'}</p> : <>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-caption">
            <span>Filter alerts</span>
            <input className="field" placeholder="status:open" maxLength={1000} value={config.query}
              onChange={(e) => update({ query: e.target.value })} aria-invalid={!query.ok} />
          </label>
          <label className="grid gap-1 text-caption">
            <span>Group by</span>
            <select className="field" value={config.field} onChange={(e) => {
              const field = e.target.value as ChartField;
              update({ field, type: config.type === 'line' && field !== 'day' ? 'bar' : config.type });
            }}>{Object.entries(FIELD_LABELS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select>
          </label>
          <label className="grid gap-1 text-caption">
            <span>Chart</span>
            <select className="field" value={config.type} onChange={(e) => {
              const type = e.target.value as ChartType;
              update({ type, ...(type === 'line' ? { field: 'day' } : {}) });
            }}><option value="bar">Bar</option><option value="donut">Donut</option><option value="line">Line by day</option></select>
          </label>
          <label className="grid gap-1 text-caption">
            <span>Measure</span>
            <select className="field" value={config.measure} onChange={(e) => update({ measure: e.target.value as ChartMeasure })}>
              <option value="records">Alert records</option><option value="occurrences">Occurrences</option>
            </select>
          </label>
          <label className="grid gap-1 text-caption">
            <span>Created</span>
            <select className="field" value={config.period} onChange={(e) => update({ period: e.target.value as ChartPeriod })}>
              <option value="all">All loaded</option><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option>
            </select>
          </label>
          <label className="grid gap-1 text-caption">
            <span>Priority</span>
            <select className="field" value={config.priority} onChange={(e) => update({ priority: e.target.value as ChartPriority })}>
              {['all', 'P1', 'P2', 'P3', 'P4', 'P5'].map((value) => <option key={value} value={value}>{value === 'all' ? 'All' : value}</option>)}
            </select>
          </label>
        </div>
        {!query.ok && <p role="alert" className="mt-1 text-caption text-warn">{query.error}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input className="field" aria-label="Chart name" placeholder="Chart name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="button" className="btn btn-sm" onClick={() => {
            const trimmed = name.trim();
            if (!trimmed) { setSaveMessage('Enter a chart name.'); return; }
            const rest = prefs.charts.filter((c) => c.name.toLowerCase() !== trimmed.toLowerCase());
            if (rest.length >= 20) { setSaveMessage('Maximum 20 charts.'); return; }
            patchPrefs({ charts: [...rest, { ...config, name: trimmed }] });
            setSaveMessage('Saved');
          }}>Save chart</button>
          <select className="field" aria-label="Saved charts" value="" onChange={(e) => {
            const saved = prefs.charts[Number(e.target.value)];
            if (saved) { const { name: savedName, ...chart } = saved; setConfig(chart); setName(savedName); setSelectedBucket(null); setSaveMessage(''); }
          }}><option value="">Open saved chart…</option>{prefs.charts.map((chart, i) => <option key={chart.name} value={i}>{chart.name}</option>)}</select>
          {prefs.charts.some((c) => c.name.toLowerCase() === name.trim().toLowerCase()) && <button type="button" className="btn btn-sm" onClick={() => {
            patchPrefs({ charts: prefs.charts.filter((c) => c.name.toLowerCase() !== name.trim().toLowerCase()) });
            setSaveMessage('Removed');
          }}>Remove saved chart</button>}
          <output className="text-caption text-muted">{saveMessage}</output>
        </div>
        <div className="my-3 text-caption text-muted">
          Loaded alerts by creation date, not historical status. {config.type === 'line' && 'Days without loaded records are not plotted. '}
          {['customer', 'tag', 'team'].includes(config.field) && 'Alerts may appear in multiple groups. '}
          {buckets.length > shown.length && `Showing ${shown.length} of ${buckets.length} groups.`}
        </div>
        <Chart buckets={shown} type={config.type} />
        {buckets.length > 0 && <div className="mt-4 overflow-auto">
          <table className="w-full text-left text-body">
            <thead><tr className="text-caption text-muted"><th className="p-2">{FIELD_LABELS[config.field]}</th><th className="p-2">{config.measure === 'records' ? 'Records' : 'Occurrences'}</th></tr></thead>
            <tbody>{buckets.map((b) => <tr key={b.label} className="border-t border-line"><td className="p-2">
              <button type="button" className="text-accent hover:underline" onClick={() => setSelectedBucket(selectedBucket === b.label ? null : b.label)}>{b.label}</button>
            </td><td className="p-2 tabular-nums">{b.value.toLocaleString()}</td></tr>)}</tbody>
          </table>
        </div>}
        {selected && <section className="mt-3 border-t border-line">
          <h2 className="py-2 font-semibold">{selected.label} · {selected.alerts.length} alerts</h2>
          <ul className="divide-y divide-line">{selected.alerts.map((a) => <li key={a.id}>
            <button type="button" className="w-full px-2 py-2 text-left hover:bg-hover" onClick={() => setSelectedAlert(a.id)}>{a.priority} · {a.summary}</button>
          </li>)}</ul>
        </section>}
      </>}
    </main>
    {selectedAlert && <DetailPanel key={selectedAlert} alert={alerts.find((a) => a.id === selectedAlert) ?? null} alertId={selectedAlert} onClose={() => setSelectedAlert(null)} />}
  </div>;
}
