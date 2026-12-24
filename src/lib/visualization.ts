import type { Alert } from '../../shared/types';

export const CHART_FIELDS = ['priority', 'status', 'customer', 'service', 'source', 'assignee', 'team', 'tag', 'day'] as const;
export type ChartField = (typeof CHART_FIELDS)[number];
export const CHART_TYPES = ['bar', 'donut', 'line'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
export const CHART_MEASURES = ['records', 'occurrences'] as const;
export type ChartMeasure = (typeof CHART_MEASURES)[number];
export const CHART_PERIODS = ['all', '24h', '7d', '30d'] as const;
export type ChartPeriod = (typeof CHART_PERIODS)[number];
export const CHART_PRIORITIES = ['all', 'P1', 'P2', 'P3', 'P4', 'P5'] as const;
export type ChartPriority = (typeof CHART_PRIORITIES)[number];

export interface ChartConfig {
  field: ChartField;
  type: ChartType;
  measure: ChartMeasure;
  period: ChartPeriod;
  priority: ChartPriority;
  query: string;
}

export interface SavedChart extends ChartConfig {
  name: string;
}

export const DEFAULT_CHART: ChartConfig = { field: 'priority', type: 'bar', measure: 'records', period: 'all', priority: 'all', query: '' };

export interface ChartBucket {
  label: string;
  value: number;
  alerts: Alert[];
}

function keys(alert: Alert, field: ChartField): string[] {
  switch (field) {
    case 'priority': return [alert.priority];
    case 'status': return [alert.status];
    case 'customer': return alert.customers.length ? alert.customers : ['(No customer)'];
    case 'service': return [alert.service || '(No service)'];
    case 'source': return [alert.source || '(No source)'];
    case 'assignee': return [alert.assignee || '(Unassigned)'];
    case 'team': {
      const teams = alert.responders.filter((r) => r.type === 'team').map((r) => r.name || r.id);
      return teams.length ? teams : ['(No team)'];
    }
    case 'tag': return alert.tags.length ? alert.tags : ['(No tag)'];
    case 'day': return [new Date(alert.createdAt).toISOString().slice(0, 10)];
  }
}

const PERIOD_DAYS: Record<Exclude<ChartPeriod, 'all'>, number> = { '24h': 1, '7d': 7, '30d': 30 };

/** Whether the chart counts this alert: its priority, its age, and for a chart by day a date that exists. */
function isCharted(alert: Alert, config: ChartConfig, now: number): boolean {
  const { createdAt } = alert;
  if (config.priority !== 'all' && alert.priority !== config.priority) return false;
  if (config.period !== 'all' && (createdAt < now - PERIOD_DAYS[config.period] * 86_400_000 || createdAt > now)) return false;
  return config.field !== 'day' || (Number.isFinite(createdAt) && Math.abs(createdAt) <= 8.64e15);
}

export function chartBuckets(alerts: readonly Alert[], config: ChartConfig, now: number): ChartBucket[] {
  const buckets = new Map<string, ChartBucket>();
  for (const alert of alerts) {
    if (!isCharted(alert, config, now)) continue;
    for (const label of new Set(keys(alert, config.field))) {
      const bucket = buckets.get(label) ?? { label, value: 0, alerts: [] };
      bucket.value += config.measure === 'records' ? 1 : alert.count;
      bucket.alerts.push(alert);
      buckets.set(label, bucket);
    }
  }
  return [...buckets.values()].sort(config.field === 'day'
    ? (a, b) => a.label.localeCompare(b.label)
    : (a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
