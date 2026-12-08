import { describe, expect, it } from 'vitest';
import { chartBuckets, DEFAULT_CHART } from '../src/lib/visualization';
import { sanitizePrefs } from '../src/state/prefs';
import { makeAlert } from './fixtures';

const now = Date.UTC(2026, 11, 8, 12);

describe('visualization aggregation', () => {
  it('counts unique membership per alert and distinguishes records from occurrences', () => {
    const alerts = [
      makeAlert({ id: 'a', customers: ['Acme', 'Acme', 'Globex'], count: 4, createdAt: now }),
      makeAlert({ id: 'b', customers: ['Acme'], count: 2, createdAt: now }),
    ];
    const records = chartBuckets(alerts, { ...DEFAULT_CHART, field: 'customer' }, now);
    expect(records.map((b) => [b.label, b.value])).toEqual([['Acme', 2], ['Globex', 1]]);
    const occurrences = chartBuckets(alerts, { ...DEFAULT_CHART, field: 'customer', measure: 'occurrences' }, now);
    expect(occurrences.map((b) => [b.label, b.value])).toEqual([['Acme', 6], ['Globex', 4]]);
  });

  it('filters by priority and creation window and groups in UTC', () => {
    const alerts = [
      makeAlert({ id: 'a', priority: 'P1', createdAt: now - 1000 }),
      makeAlert({ id: 'b', priority: 'P1', createdAt: now - 2 * 86_400_000 }),
      makeAlert({ id: 'c', priority: 'P2', createdAt: now }),
      makeAlert({ id: 'd', priority: 'P1', createdAt: now + 1000 }),
    ];
    const rows = chartBuckets(alerts, { ...DEFAULT_CHART, field: 'day', type: 'line', priority: 'P1', period: '24h' }, now);
    expect(rows.map((b) => [b.label, b.value, b.alerts[0].id])).toEqual([['2026-12-08', 1, 'a']]);
  });

  it('validates saved chart definitions on import', () => {
    const prefs = sanitizePrefs({ charts: [
      { ...DEFAULT_CHART, name: 'Priority' },
      { ...DEFAULT_CHART, name: 'Invalid', type: 'line' },
      { ...DEFAULT_CHART, name: 'Invalid', field: 'anything' },
    ] });
    expect(prefs.charts).toEqual([{ ...DEFAULT_CHART, name: 'Priority' }]);
  });
});
