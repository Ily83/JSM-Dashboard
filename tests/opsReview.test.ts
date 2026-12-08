import { describe, expect, it } from 'vitest';
import type { MaintenancesResponse } from '../shared/opsContext';
import { attentionReasons, confidence, handoverText, maintenanceFor, mappedRunbook } from '../src/lib/opsReview';
import { groupKey } from '../src/lib/alertGroups';
import { sanitizePrefs } from '../src/state/prefs';
import { makeAlert } from './fixtures';
import { META } from './components/helpers';

const now = Date.UTC(2026, 11, 8, 12);

describe('OPS review', () => {
  it('identifies active alerts and excludes closed and snoozed alerts from attention', () => {
    const alert = makeAlert({ id: 'a', createdAt: now - 61 * 60_000 });
    expect(attentionReasons(alert, now, 60)).toEqual(['Unacknowledged', 'Unassigned', 'Over 60m old']);
    expect(attentionReasons({ ...alert, status: 'snoozed' }, now, 60)).toEqual([]);
    expect(attentionReasons({ ...alert, status: 'closed' }, now, 60)).toEqual([]);
    expect(attentionReasons({ ...alert, acknowledged: true, assignee: 'Sam' }, now, 120)).toEqual([]);
  });

  it('reports incomplete and throttled data without implying it is current', () => {
    expect(confidence({ ...META, stale: true, truncated: true, skipped: 2, retryAt: now + 60_000 }, null, now).join(' ')).toMatch(/Stale.*limited.*2 skipped.*Rate limited/i);
    expect(confidence(undefined, null, now)).toEqual(['Not synced']);
    expect(confidence(META, 'Network error', now)).toContain('Stale or unavailable');
  });

  it('matches coverage only by integration and includes uncertainty in handovers', () => {
    const data: MaintenancesResponse = {
      maintenances: [{ id: 'm', teamId: null, teamName: null, status: 'active', description: 'Upgrade', startDate: now, endDate: now + 1000, rules: [] }],
      coverage: [{ integrationName: 'Monitor', maintenanceId: 'm' }],
    };
    const alert = makeAlert({ id: 'a', integrationName: 'monitor', priority: 'P1', summary: 'Disk', url: 'https://example.test/a' });
    expect(maintenanceFor(alert, data)).toHaveLength(1);
    expect(maintenanceFor({ ...alert, integrationName: null }, data)).toHaveLength(0);
    const text = handoverText([alert], { ...META, truncated: true }, null, undefined, true, now, ['Acme']);
    expect(text).toContain('Customer scope: Acme');
    expect(text).toContain('List limited');
    expect(text).toContain('P1 Disk');
    expect(text).toContain('https://example.test/a');
    expect(text).toContain('Unavailable');
  });

  it('uses group mappings before service mappings and rejects unsafe persisted URLs', () => {
    const alert = makeAlert({ id: 'a', service: 'Storage', alias: 'disk' });
    const prefs = sanitizePrefs({ runbooks: [
      { kind: 'service', key: 'storage', url: 'https://wiki.example/service' },
      { kind: 'group', key: groupKey(alert).key, url: 'https://wiki.example/group' },
      { kind: 'service', key: 'bad', url: 'javascript:alert(1)' },
      { kind: 'service', key: 'secret', url: 'https://user:pass@example.com/' },
    ] });
    expect(prefs.runbooks).toHaveLength(2);
    expect(mappedRunbook(alert, prefs.runbooks)).toBe('https://wiki.example/group');
    expect(mappedRunbook({ ...alert, alias: 'DISK' }, prefs.runbooks)).toBe('https://wiki.example/service');
  });
});
