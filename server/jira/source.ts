import { HISTORY_MAX_OFFSET, HISTORY_PAGE_SIZE } from '../../shared/history';
import type { AlertDetail, ExtractionRules, HistoryResponse } from '../../shared/types';
import type { JiraConfig } from '../config';
import type { CustomerMap } from '../customerMap';
import { log } from '../logger';
import type { AlertSource, HistoryPage, SourceSnapshot } from '../services/source';
import { JiraApiError, JiraClient, MAX_OFFSET_PLUS_SIZE, MAX_PAGE_SIZE, type AlertPage } from './client';
import { mapAlert, toListItem, toTime, type MapContext } from './mapper';
import type { RawAlert } from './schemas';
import type { JiraOperations } from './operations';

/**
 * Synchronises alerts from Jira with as few requests as possible.
 *
 * The list endpoint has no "changed since" filter (the documented search
 * fields include createdAt and lastOccurredAt but not updatedAt), so true
 * delta queries are not possible. Instead there are two kinds of run:
 *
 *   Full sync   (first run, then every JIRA_FULL_SYNC_MINUTES)
 *     - all open alerts (JIRA_OPEN_QUERY), newest first, up to JIRA_MAX_ALERTS
 *     - closed alerts (JIRA_CLOSED_QUERY) created within the lookback window
 *     - team names, to label responders
 *
 *   Light sync  (every other run)
 *     - open alerts only
 *     - alerts that were open last time and are missing now are fetched one
 *       by one (Get alert) to learn their new state
 *     - closed alerts are carried over from the cache
 *
 * Per-alert detail (description, extra properties) is cached by alert id and
 * `updatedAt`, so an unchanged alert is never fetched twice.
 */

const MAX_DISAPPEARED_LOOKUPS = 40;
/** Closed alerts whose details are read per run in "auto" mode, after the open ones. */
const CLOSED_ENRICH_PER_SYNC = 10;

/** An alert as Get alert returned it, and the `updatedAt` its list entry had when it was read. */
interface ReadAlert {
  alert: RawAlert;
  listedAs: string | null | undefined;
}

/**
 * Whether an alert read with Get alert is at least as recent as a list entry:
 * read after the list showed this entry, or read at the same or a later version.
 */
function readIsCurrent(read: ReadAlert, listed: RawAlert): boolean {
  if (read.listedAs === listed.updatedAt || read.alert.updatedAt === listed.updatedAt) return true;
  const readAt = toTime(read.alert.updatedAt);
  const listedAt = toTime(listed.updatedAt);
  return readAt !== null && listedAt !== null && readAt >= listedAt;
}

interface FetchResult {
  raws: RawAlert[];
  total: number | null;
  skipped: number;
}

/** Adds the alerts of one page by id and returns how many items it skipped. */
function collectPage(byId: Map<string, RawAlert>, page: AlertPage): number {
  for (const raw of page.alerts) byId.set(raw.id, raw);
  return page.skipped;
}

/** Offsets of the pages after the first one, up to `wanted` alerts and the API's offset limit. */
function laterOffsets(pageSize: number, wanted: number): number[] {
  const offsets: number[] = [];
  for (let offset = pageSize; offset < wanted && offset + pageSize < MAX_OFFSET_PLUS_SIZE; offset += pageSize) {
    offsets.push(offset);
  }
  return offsets;
}

export class JiraSource implements AlertSource {
  readonly mode = 'live' as const;
  private lastFullAt = 0;
  private readonly teamNames: Map<string, string> = new Map();
  private readonly directoryNames = new Map<string, string>();
  /** Alerts read with Get alert, by id: description, extra properties and the authoritative state. */
  private readonly details = new Map<string, ReadAlert>();
  /** `updatedAt` of each alert's latest list entry. */
  private readonly listedAs = new Map<string, string | null | undefined>();
  private readonly reportedStale = new Set<string>();
  private readonly ctx: MapContext;

  constructor(
    private readonly config: JiraConfig,
    rules: ExtractionRules,
    private readonly client: JiraClient = new JiraClient(config),
    customerMap: CustomerMap | null = null,
    private readonly directory?: Pick<JiraOperations, 'teams' | 'schedules' | 'escalations'>,
  ) {
    const template = config.alertUrlTemplate;
    this.ctx = {
      rules,
      teamNames: this.teamNames,
      directoryNames: this.directoryNames,
      ...(customerMap ? { customersForEntity: (entity: string | null) => customerMap.lookup(entity) } : {}),
      alertUrl: (id) =>
        template.replaceAll('{siteUrl}', config.siteUrl).replaceAll('{id}', encodeURIComponent(id)),
    };
  }

  async sync(previous: SourceSnapshot | null): Promise<SourceSnapshot> {
    const now = Date.now();
    const full = !previous || now - this.lastFullAt >= this.config.fullSyncMinutes * 60_000;
    const requestsBefore = this.client.requestCount;
    const limitedBefore = this.client.rateLimitedCount;
    const headersBefore = this.client.rateLimitHeaderCount;
    const usage = () => ({
      kind: full ? 'full' : 'light',
      auth: this.client.authMode,
      requestsPerSecond: this.config.requestsPerSecond,
      requests: this.client.requestCount - requestsBefore,
      rateLimited: this.client.rateLimitedCount - limitedBefore,
      rateLimitHeaders: this.client.rateLimitHeaderCount - headersBefore,
      ms: Date.now() - now,
    });

    try {
      const snapshot = full ? await this.fullSync(previous, now) : await this.lightSync(previous, now);
      await this.enrich(snapshot.alerts);
      if (full) this.lastFullAt = now;
      this.pruneDetailCache(snapshot.alerts);
      log.info('jira sync complete', { ...usage(), alerts: snapshot.alerts.size, skipped: snapshot.skipped });
      return snapshot;
    } catch (error) {
      log.warn('jira sync request totals', usage());
      throw error;
    }
  }

  async loadDetail(id: string): Promise<AlertDetail | null> {
    try {
      const raw = await this.client.getAlert(id);
      if (raw.responders?.some(r => r.type === 'schedule' || r.type === 'escalation')) await this.resolveResponders([raw]);
      this.rememberDetail(raw);
      return mapAlert(raw, this.ctx, true);
    } catch (error) {
      if (error instanceof JiraApiError && error.kind === 'not_found') return null;
      throw error;
    }
  }

  async loadHistory({ from, until, offset, background }: HistoryPage): Promise<HistoryResponse> {
    const page = await this.client.listAlerts({
      query: this.query(`createdAt >= ${from} AND createdAt < ${until}`),
      offset,
      size: HISTORY_PAGE_SIZE,
      background,
    });
    if (this.directory && !this.teamNames.size && page.alerts.some(a => a.responders?.some(r => r.type === 'team'))) await this.refreshTeams();
    const total = page.total ?? 0;
    const more = page.hasNext || total > offset + HISTORY_PAGE_SIZE;
    const atLimit = offset >= HISTORY_MAX_OFFSET;
    return {
      alerts: page.alerts.map((raw) => {
        const detail = mapAlert(raw, this.ctx);
        return { ...toListItem(detail), historyFields: { tags: detail.rawTags, properties: detail.detailLoaded ? detail.extraProperties : null } };
      }),
      hasNext: more && !atLimit,
      truncated: total > HISTORY_MAX_OFFSET + HISTORY_PAGE_SIZE || (more && atLimit),
      skipped: page.skipped,
    };
  }

  private async fullSync(previous: SourceSnapshot | null, now: number): Promise<SourceSnapshot> {
    await this.refreshTeams();
    const lookbackStart = now - this.config.closedLookbackHours * 3_600_000;
    const wantClosed = this.config.maxClosedAlerts > 0 && this.config.closedLookbackHours > 0;

    const [open, closed] = await Promise.all([
      this.fetchAll(this.query(this.config.openQuery), this.config.maxOpenAlerts),
      wantClosed
        ? this.fetchAll(this.query(`createdAt > ${lookbackStart} AND (${this.config.closedQuery})`), this.config.maxClosedAlerts)
        : Promise.resolve<FetchResult>({ raws: [], total: 0, skipped: 0 }),
    ]);
    await this.resolveResponders([...open.raws, ...closed.raws], true);

    const alerts = new Map<string, AlertDetail>();
    for (const raw of closed.raws) alerts.set(raw.id, this.map(raw, true));
    for (const raw of open.raws) alerts.set(raw.id, this.map(raw, true));
    // Alerts created before the lookback window but closed recently are not
    // returned by the query above; keep the ones this process already knows.
    this.carryOverClosed(previous, alerts, lookbackStart);

    return {
      alerts,
      truncated: (open.total ?? 0) > this.config.maxOpenAlerts,
      skipped: open.skipped + closed.skipped,
    };
  }

  private async lightSync(previous: SourceSnapshot, now: number): Promise<SourceSnapshot> {
    const open = await this.fetchAll(this.query(this.config.openQuery), this.config.maxOpenAlerts);
    await this.resolveResponders(open.raws);
    const truncated = (open.total ?? 0) > this.config.maxOpenAlerts;

    const alerts = new Map<string, AlertDetail>();
    for (const raw of open.raws) alerts.set(raw.id, this.map(raw));

    // Alerts that left the open list were most likely closed. When the list is
    // truncated, absence proves nothing, so they are simply dropped.
    const disappeared = truncated
      ? []
      : [...previous.alerts.values()].filter((a) => a.status !== 'closed' && !alerts.has(a.id));
    if (disappeared.length > MAX_DISAPPEARED_LOOKUPS) {
      log.info('many alerts left the open list, running a full sync instead', { count: disappeared.length });
      return this.fullSync(previous, now);
    }
    await Promise.all(
      disappeared.map(async (alert) => {
        try {
          const detail = await this.loadDetail(alert.id);
          if (detail) alerts.set(detail.id, detail);
        } catch {
          alerts.set(alert.id, alert); // keep the last known state; retried next run
        }
      }),
    );

    this.carryOverClosed(previous, alerts, now - this.config.closedLookbackHours * 3_600_000);
    return { alerts, truncated, skipped: open.skipped };
  }

  private carryOverClosed(previous: SourceSnapshot | null, into: Map<string, AlertDetail>, lookbackStart: number): void {
    if (!previous) return;
    for (const alert of previous.alerts.values()) {
      if (alert.status !== 'closed' || into.has(alert.id)) continue;
      if ((alert.closeTime ?? alert.updatedAt) >= lookbackStart) into.set(alert.id, alert);
    }
  }

  /**
   * Fetches description and extra properties for alerts whose list entry did
   * not include them. Bounded per run, so a large backlog is filled in over
   * several runs instead of in one burst of requests.
   */
  private async enrich(alerts: Map<string, AlertDetail>): Promise<void> {
    const mode = this.config.enrichDetails;
    if (mode === 'never' || this.config.enrichMaxPerSync === 0) return;
    const budget = this.config.enrichMaxPerSync;
    const missing = [...alerts.values()].filter((a) => !a.detailLoaded).sort((a, b) => b.createdAt - a.createdAt);
    const open = missing.filter((a) => a.status !== 'closed');
    const closed = missing.filter((a) => a.status === 'closed');
    // Open alerts first. In "auto" mode a few closed ones per run as well, so
    // an alert closed before its details were read still gets its service
    // and customers from extra properties; once read, they are cached.
    const closedShare = mode === 'always' ? budget : Math.min(CLOSED_ENRICH_PER_SYNC, Math.max(0, budget - open.length));
    const candidates = [...open.slice(0, budget), ...closed.slice(0, closedShare)].slice(0, budget);
    if (candidates.length === 0) return;

    // Two at a time: enrichment is background work and must leave room in
    // Jira's rate limit for the list requests and for user actions.
    let stop = false;
    let next = 0;
    const worker = async () => {
      while (!stop && next < candidates.length) {
        const alert = candidates[next++];
        try {
          const detail = await this.loadDetail(alert.id);
          if (detail) alerts.set(detail.id, detail);
        } catch (error) {
          // Back off for this run as soon as Jira pushes back.
          if (error instanceof JiraApiError && error.kind !== 'not_found') stop = true;
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }

  /** Reads every page of a query, up to `limit` alerts. */
  private async fetchAll(query: string, limit: number): Promise<FetchResult> {
    const byId = new Map<string, RawAlert>();
    const pageSize = Math.min(MAX_PAGE_SIZE, limit);

    const first = await this.client.listAlerts({ query, offset: 0, size: pageSize });
    let skipped = collectPage(byId, first);
    if (!first.hasNext) return { raws: [...byId.values()], total: first.total, skipped };

    const offsets = laterOffsets(pageSize, Math.min(limit, first.total ?? limit));
    const laterSkipped =
      first.total === null
        ? await this.fetchPagesInOrder(query, offsets, pageSize, byId)
        : await this.fetchPagesConcurrently(query, offsets, pageSize, byId);
    skipped += laterSkipped;
    return { raws: [...byId.values()].slice(0, limit), total: first.total, skipped };
  }

  /**
   * Total is known: remaining pages can be requested concurrently (the
   * client caps concurrency). Returns the number of skipped items.
   */
  private async fetchPagesConcurrently(query: string, offsets: number[], size: number, byId: Map<string, RawAlert>): Promise<number> {
    const pages = await Promise.all(offsets.map((offset) => this.client.listAlerts({ query, offset, size })));
    let skipped = 0;
    for (const page of pages) skipped += collectPage(byId, page);
    return skipped;
  }

  /** Total is unknown: one page after the other until the last. Returns the number of skipped items. */
  private async fetchPagesInOrder(query: string, offsets: number[], size: number, byId: Map<string, RawAlert>): Promise<number> {
    let skipped = 0;
    for (const offset of offsets) {
      const page = await this.client.listAlerts({ query, offset, size });
      skipped += collectPage(byId, page);
      if (!page.hasNext) break;
    }
    return skipped;
  }

  private query(base: string): string {
    return this.config.alertQuery ? `(${this.config.alertQuery}) AND ${base}` : base;
  }

  /**
   * Maps a list entry. The list comes from Jira's alert search, which can be
   * behind the alert itself: alerts acknowledged in Jira were listed as open
   * again after a duplicate event. So an alert already read with Get alert at
   * the same or a later version (`updatedAt`) is shown as Get alert answered;
   * a newer list entry is shown, then read again by the next enrichment.
   * On a full sync (`recheck`) a disagreement is read again as well, in case
   * Jira changed the alert without a new `updatedAt`.
   */
  private map(raw: RawAlert, recheck = false): AlertDetail {
    this.listedAs.set(raw.id, raw.updatedAt);
    const read = this.details.get(raw.id);
    if (!read) return mapAlert(raw, this.ctx);
    const cached = read.alert;
    if (readIsCurrent(read, raw)) {
      const shown = mapAlert(cached, this.ctx, true);
      return this.listDisagrees(raw, cached) && recheck ? { ...shown, detailLoaded: false } : shown;
    }
    // The alert changed since it was read (acknowledged, closed...). Extra
    // properties rarely change: keep showing them until they are read again.
    const merged = {
      ...raw,
      extraProperties: raw.extraProperties ?? cached.extraProperties ?? {},
      description: raw.description ?? cached.description,
      actions: raw.actions ?? cached.actions,
    };
    return { ...mapAlert(merged, this.ctx, false), detailLoaded: false };
  }

  /** Whether the list disagrees with the alert on its state; logged once per alert version. */
  private listDisagrees(listed: RawAlert, alert: RawAlert): boolean {
    const state = (a: RawAlert) => `${a.status ?? 'none'}/${a.acknowledged === true ? 'ack' : 'unack'}${a.snoozed === true ? '/snoozed' : ''}`;
    if (state(listed) === state(alert)) return false;
    const key = `${alert.id}@${alert.updatedAt ?? ''}`;
    if (this.reportedStale.has(key)) return true;
    if (this.reportedStale.size > 500) this.reportedStale.clear();
    this.reportedStale.add(key);
    log.info('jira alert list is behind the alert, showing the alert', {
      alert: alert.tinyId ?? alert.id,
      list: state(listed),
      alertState: state(alert),
      count: alert.count ?? 'none',
    });
    return true;
  }

  private rememberDetail(raw: RawAlert): void {
    this.details.set(raw.id, { alert: raw, listedAs: this.listedAs.get(raw.id) });
  }

  private pruneDetailCache(alerts: Map<string, AlertDetail>): void {
    for (const id of this.details.keys()) if (!alerts.has(id)) this.details.delete(id);
    for (const id of this.listedAs.keys()) if (!alerts.has(id)) this.listedAs.delete(id);
  }

  /** Team names label responders. Failure is not fatal: ids are shown instead. */
  private async refreshTeams(): Promise<void> {
    try {
      const names = this.directory ? new Map((await this.directory.teams()).map(t => [t.id, t.name])) : await this.client.listTeams();
      this.teamNames.clear();
      for (const [id, name] of names) this.teamNames.set(id, name);
    } catch (error) {
      log.warn('could not load team names; responders are shown without names', {
        status: error instanceof JiraApiError ? (error.status ?? 'none') : 'none',
      });
    }
  }

  /** Reuses picker caches and limits team lookups; unresolved or restricted responders retain their IDs. */
  private async resolveResponders(alerts: RawAlert[], refresh = false): Promise<void> {
    if (!this.directory) return;
    const directory = this.directory;
    const schedules = alerts.some(a => a.responders?.some(r => r.type === 'schedule' && (refresh || !this.directoryNames.has(`schedule:${r.id}`))));
    const escalations = alerts.filter(a => a.responders?.some(r => r.type === 'escalation' && (refresh || !this.directoryNames.has(`escalation:${r.id}`))));
    const teams = new Set(escalations.flatMap(a => (a.responders ?? []).filter(r => r.type === 'team').map(r => r.id)));
    // Standalone escalation responders don't carry their owning team in the alert.
    if (escalations.some(a => !a.responders?.some(r => r.type === 'team'))) {
      for (const id of this.teamNames.keys()) {
        if (teams.size >= 8) break;
        teams.add(id);
      }
    }
    const reads = [...teams].slice(0, 8).map(async id => {
      for (const e of await directory.escalations(id)) this.directoryNames.set(`escalation:${e.id}`, e.name);
    });
    if (schedules) reads.push((async () => {
      for (const s of await directory.schedules()) this.directoryNames.set(`schedule:${s.id}`, s.name);
    })());
    await Promise.allSettled(reads);
  }
}
