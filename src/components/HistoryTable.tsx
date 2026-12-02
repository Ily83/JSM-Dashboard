import type { Alert } from '../../shared/types';
import { formatUtcDayTime } from '../lib/historyAnalysis';
import { PriorityBadge, StatusBadge } from './ui/badges';

export function HistoryTable({ alerts }: Readonly<{ alerts: Alert[] }>) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full text-left text-table">
        <thead className="label sticky top-0 bg-panel">
          <tr>
            <th scope="col" className="px-3 py-2">Created (UTC)</th>
            <th scope="col" className="px-3 py-2">Priority</th>
            <th scope="col" className="px-3 py-2">Status</th>
            <th scope="col" className="px-3 py-2">Customers</th>
            <th scope="col" className="px-3 py-2">Tags</th>
            <th scope="col" className="px-3 py-2">Summary</th>
          </tr>
        </thead>
        <tbody>
          {alerts.map((alert) => (
            <tr key={alert.id} className="border-t border-line hover:bg-tile">
              <td className="whitespace-nowrap px-3 py-2 text-caption tabular-nums">{formatUtcDayTime(alert.createdAt)}</td>
              <td className="px-3 py-2"><PriorityBadge priority={alert.priority} /></td>
              <td className="px-3 py-2"><StatusBadge status={alert.status} /></td>
              <td className="px-3 py-2 text-caption text-muted">{alert.customers.join(', ') || '—'}</td>
              <td className="max-w-60 px-3 py-2 text-caption text-muted">{alert.tags.join(', ') || '—'}</td>
              <td className="w-full min-w-48 px-3 py-2">
                {alert.url ? <a href={alert.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">{alert.summary}</a> : alert.summary}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
