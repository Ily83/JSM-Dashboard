import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Alert, AlertDetail, SyncMeta } from '../../shared/types';
import { useMaintenances } from '../api/opsContext';
import { rankRecurring } from '../lib/historyBreakdowns';
import { formatAbsolute, formatRelative } from '../lib/format';
import { useNow } from '../lib/now';
import { attentionReasons, confidence, handoverText, maintenanceFor, mappedRunbook } from '../lib/opsReview';
import { useStore } from '../lib/store';
import { patchPrefs, prefsStore } from '../state/prefs';
import { DetailPanel } from './DetailPanel';
import { findRunbook } from './ui/Linkify';

type Tab = 'attention' | 'handover' | 'noise' | 'runbooks' | 'maintenance';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'attention', label: 'Attention' },
  { id: 'handover', label: 'Handover' },
  { id: 'noise', label: 'Noise' },
  { id: 'runbooks', label: 'Runbooks' },
  { id: 'maintenance', label: 'Maintenance' },
];

interface Props {
  alerts: Alert[];
  meta: SyncMeta | undefined;
  requestError: string | null;
  ready: boolean;
  scope: string[];
}

function AlertRows({ alerts, onSelect, extra }: Readonly<{
  alerts: readonly Alert[];
  onSelect: (id: string) => void;
  extra: (alert: Alert) => string;
}>) {
  if (!alerts.length) return <p className="p-3 text-muted">No matching alerts.</p>;
  return (
    <ul className="divide-y divide-line">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <button type="button" className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left hover:bg-hover" onClick={() => onSelect(alert.id)}>
            <span className="font-semibold">{alert.priority}</span>
            <span className="min-w-40 flex-1 break-words">{alert.summary}</span>
            <span className="text-caption text-muted">{extra(alert)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OpsReview({ alerts, meta, requestError, ready, scope }: Readonly<Props>) {
  const [tab, setTab] = useState<Tab>('attention');
  const [selected, setSelected] = useState<string | null>(null);
  const [pickedGroup, setPickedGroup] = useState<string | null>(null);
  const [handover, setHandover] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const prefs = useStore(prefsStore);
  const queryClient = useQueryClient();
  const [ageInput, setAgeInput] = useState(String(prefs.attentionMinutes));
  const now = useNow();
  const maintenances = useMaintenances(tab === 'handover' || tab === 'maintenance');
  const maintenanceData = maintenances.isError ? undefined : maintenances.data;
  const active = useMemo(() => alerts.filter((a) => a.status !== 'closed'), [alerts]);
  const attention = useMemo(() => active.filter((a) => attentionReasons(a, now, prefs.attentionMinutes).length > 0)
    .sort((a, b) => a.priority.localeCompare(b.priority) || a.createdAt - b.createdAt), [active, now, prefs.attentionMinutes]);
  const groups = useMemo(() => rankRecurring(alerts, false).filter((g) => g.records > 1 || g.occurrences > 1), [alerts]);
  const picked = groups.find((g) => g.key === pickedGroup);
  const snoozed = useMemo(() => active.filter((a) => a.status === 'snoozed')
    .sort((a, b) => (a.snoozedUntil ?? Infinity) - (b.snoozedUntil ?? Infinity)), [active]);
  const covered = useMemo(() => active.filter((a) => maintenanceFor(a, maintenanceData).length > 0), [active, maintenanceData]);
  const issues = confidence(meta, requestError, now);
  const selectedAlert = alerts.find((a) => a.id === selected) ?? null;

  return (
    <div className="relative flex min-h-0 flex-1 gap-3">
      <main className="card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex border-b border-line p-2">
          <div className="seg" role="tablist" aria-label="OPS review">
            {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
              className="seg-item" onClick={() => { setTab(item.id); setSelected(null); }}>{item.label}</button>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 text-caption text-muted">
          <span>{meta?.lastSyncAt ? `Synced ${formatRelative(meta.lastSyncAt, now)}` : 'Not synced'}</span>
          {issues.map((issue) => <span key={issue} className="font-semibold text-warn">{issue}</span>)}
          <span>{scope.length ? `Customers: ${scope.join(', ')}` : 'All customers'}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel">
          {!ready ? <p className="p-3 text-muted">{requestError ?? 'Loading alerts…'}</p> : (
            <>
              {tab === 'attention' && <>
                <div className="flex flex-wrap items-center gap-2 p-3">
                  <strong>{attention.length} need attention</strong>
                  <label className="ml-auto flex items-center gap-2 text-caption">
                    <span>Age warning</span>
                    <input type="number" min="1" max="10080" aria-label="Age warning in minutes" className="field w-20"
                      value={ageInput} onChange={(e) => {
                        setAgeInput(e.target.value);
                        const value = Number(e.target.value);
                        if (Number.isInteger(value) && value >= 1 && value <= 10080) patchPrefs({ attentionMinutes: value });
                      }} onBlur={() => setAgeInput(String(prefsStore.get().attentionMinutes))} /> min
                  </label>
                  <span className="text-caption text-muted">Not an SLA</span>
                </div>
                <AlertRows alerts={attention} onSelect={setSelected} extra={(a) => attentionReasons(a, now, prefs.attentionMinutes).join(' · ')} />
              </>}
              {tab === 'handover' && <div className="grid gap-3 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn btn-primary" onClick={() => {
                    setHandover(handoverText(alerts, meta, requestError, maintenanceData, maintenances.isError, Date.now(), scope));
                    setCopyStatus('');
                  }}>Generate handover</button>
                  <button type="button" className="btn" disabled={!handover} onClick={() => {
                    void navigator.clipboard.writeText(handover).then(() => setCopyStatus('Copied'), () => setCopyStatus('Copy failed; select the text.'));
                  }}>Copy</button>
                  <output className="text-caption text-muted">{copyStatus}</output>
                  <span className="text-caption text-muted">Review before sharing; may contain customer details.</span>
                </div>
                <textarea aria-label="Handover draft" rows={18} value={handover} onChange={(e) => setHandover(e.target.value)}
                  placeholder="Generate a handover, then add your notes." className="field w-full font-mono" />
              </div>}
              {tab === 'noise' && <>
                <div className="flex flex-wrap items-center gap-3 p-3">
                  <strong>Repeated alerts ({groups.length})</strong><span className="text-caption text-muted">Loaded alerts only · records / occurrences</span>
                  <a href="#/history" className="ml-auto text-accent hover:underline">History analysis</a>
                </div>
                {groups.length === 0 && <p className="px-3 text-muted">No repeated groups.</p>}
                <ul className="divide-y divide-line">
                  {groups.map((group) => <li key={group.key}>
                    <button type="button" className="flex w-full flex-wrap gap-x-3 gap-y-1 px-3 py-2 text-left hover:bg-hover"
                      aria-expanded={pickedGroup === group.key} onClick={() => setPickedGroup(pickedGroup === group.key ? null : group.key)}>
                      <span className="min-w-40 flex-1">{group.label}</span><span>{group.records} / {group.occurrences}</span>
                      <span className="text-caption text-muted">{group.customers.join(', ') || 'No customer'} · {[...new Set(group.alerts.map((a) => a.service).filter(Boolean))].join(', ') || 'No service'}</span>
                    </button>
                    {picked?.key === group.key && <AlertRows alerts={picked.alerts} onSelect={setSelected} extra={(a) => `${a.status} · ${a.source}`} />}
                  </li>)}
                </ul>
              </>}
              {tab === 'runbooks' && <>
                <div className="p-3"><strong>Runbook coverage</strong><span className="ml-2 text-caption text-muted">Unknown until alert details are checked.</span></div>
                <AlertRows alerts={active} onSelect={setSelected} extra={(a) => {
                  if (mappedRunbook(a, prefs.runbooks)) return 'Mapped';
                  const detail = queryClient.getQueryData<AlertDetail>(['alert', a.id, a.updatedAt]);
                  if (detail?.detailLoaded) return findRunbook(detail.extraProperties, detail.description) ? 'Detected' : 'Missing';
                  if (a.historyFields?.properties && findRunbook(a.historyFields.properties, null)) return 'In list properties';
                  return 'Check alert';
                }} />
              </>}
              {tab === 'maintenance' && <>
                <div className="p-3"><strong>Maintenance</strong>
                  {maintenances.isPending && <span className="ml-2 text-caption text-muted">Loading…</span>}
                  {maintenances.isError && <span className="ml-2 text-caption text-warn">Unavailable</span>}
                </div>
                {maintenanceData && <ul className="divide-y divide-line">
                  {maintenanceData.maintenances.length === 0 && <li className="px-3 text-muted">No active or planned windows.</li>}
                  {maintenanceData.maintenances.map((m) => <li key={`${m.teamId ?? 'global'}:${m.id}`} className="px-3 py-2">
                    <strong>{m.description || 'Untitled'}</strong> <span className="text-caption text-muted">{m.status} · {m.teamName ?? 'global'} · {m.startDate ? formatAbsolute(m.startDate) : 'start unknown'} – {m.endDate ? formatAbsolute(m.endDate) : 'end unknown'}</span>
                  </li>)}
                </ul>}
                <h2 className="border-t border-line p-3 font-semibold">Snoozed ({snoozed.length})</h2>
                <AlertRows alerts={snoozed} onSelect={setSelected} extra={(a) => a.snoozedUntil ? `Until ${formatAbsolute(a.snoozedUntil)}` : 'End unknown'} />
                {maintenanceData && <>
                  <h2 className="border-t border-line p-3 font-semibold">Possible coverage ({covered.length}) <span className="text-caption font-normal text-muted">Integration name only</span></h2>
                  <AlertRows alerts={covered} onSelect={setSelected} extra={(a) => maintenanceFor(a, maintenanceData).map((m) => m.description || 'Untitled').join(', ')} />
                </>}
              </>}
            </>
          )}
        </div>
      </main>
      {selected && <DetailPanel key={selected} alert={selectedAlert} alertId={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
