import type { Maintenance, MaintenancesResponse } from '../../shared/opsContext';
import type { Alert, SyncMeta } from '../../shared/types';
import { sameRunbookKey, type RunbookMapping } from '../state/prefs';
import { groupKey } from './alertGroups';

export function mappedRunbook(alert: Alert, mappings: readonly RunbookMapping[]): string | null {
  const group = groupKey(alert).key;
  const service = alert.service?.trim();
  return mappings.find((m) => m.kind === 'group' && sameRunbookKey('group', m.key, group))?.url
    ?? mappings.find((m) => m.kind === 'service' && service && sameRunbookKey('service', m.key, service))?.url
    ?? null;
}

export function attentionReasons(alert: Alert, now: number, minutes: number): string[] {
  if (alert.status === 'closed' || alert.status === 'snoozed') return [];
  const reasons = [];
  if (!alert.acknowledged) reasons.push('Unacknowledged');
  if (!alert.assignee) reasons.push('Unassigned');
  if (now - alert.createdAt >= minutes * 60_000) reasons.push(`Over ${minutes}m old`);
  return reasons;
}

export function confidence(meta: SyncMeta | undefined, requestError: string | null, now: number): string[] {
  const issues: string[] = [];
  if (!meta?.lastSyncAt) issues.push('Not synced');
  if (meta?.stale || requestError) issues.push('Stale or unavailable');
  if (meta?.truncated) issues.push('List limited');
  if (meta?.skipped) issues.push(`${meta.skipped} skipped`);
  if (meta?.retryAt && meta.retryAt > now) issues.push(`Rate limited until ${new Date(meta.retryAt).toLocaleString()}`);
  return issues;
}

export function maintenanceFor(alert: Alert, data: MaintenancesResponse | undefined): Maintenance[] {
  if (!data || !alert.integrationName) return [];
  const ids = new Set(data.coverage.filter((c) => c.integrationName.toLowerCase() === alert.integrationName?.toLowerCase()).map((c) => c.maintenanceId));
  return data.maintenances.filter((m) => ids.has(m.id));
}

function alertLine(alert: Alert): string {
  return [`- ${alert.priority} ${alert.summary}`, alert.status, alert.assignee ?? 'unassigned', alert.customers.join(', '), alert.url]
    .filter(Boolean).join(' | ');
}

function maintenanceLine(m: Maintenance): string {
  const start = m.startDate ? new Date(m.startDate).toLocaleString() : 'start unknown';
  const end = m.endDate ? new Date(m.endDate).toLocaleString() : 'end unknown';
  return `- ${m.status}: ${m.description || 'Untitled'} | ${m.teamName ?? 'global'} | ${start} – ${end}`;
}

function maintenanceLines(data: MaintenancesResponse | undefined, failed: boolean): string[] {
  if (failed) return ['- Unavailable'];
  if (!data) return ['- Not loaded'];
  return data.maintenances.length ? data.maintenances.map(maintenanceLine) : ['- None'];
}

export function handoverText(
  alerts: readonly Alert[], meta: SyncMeta | undefined, requestError: string | null,
  maintenance: MaintenancesResponse | undefined, maintenanceError: boolean, now: number, scope: readonly string[],
): string {
  const active = alerts.filter((a) => a.status !== 'closed');
  const important = active.filter((a) => a.priority === 'P1' || a.priority === 'P2' || !a.assignee);
  const snoozed = active.filter((a) => a.status === 'snoozed').sort((a, b) => (a.snoozedUntil ?? Infinity) - (b.snoozedUntil ?? Infinity));
  const lastSync = meta?.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString() : 'unknown';
  return [
    `OPS handover — ${new Date(now).toLocaleString()}`,
    `Customer scope: ${scope.length ? scope.join(', ') : 'All customers'}`,
    [`Last successful sync: ${lastSync}`, confidence(meta, requestError, now).join(', ')].filter(Boolean).join(' | '),
    '',
    `P1/P2 or unassigned (${important.length})`,
    ...(important.length ? important.map(alertLine) : ['- None']),
    '',
    `Snoozed (${snoozed.length})`,
    ...(snoozed.length ? snoozed.map((a) => `${alertLine(a)} | until ${a.snoozedUntil ? new Date(a.snoozedUntil).toLocaleString() : 'unknown'}`) : ['- None']),
    '',
    'Maintenance (all teams)',
    ...maintenanceLines(maintenance, maintenanceError),
    '',
    'Operator notes:',
  ].join('\n');
}
