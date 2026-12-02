import { memo, type CSSProperties } from 'react';
import { BellOff, CheckCheck, CircleCheck, CircleDot } from 'lucide-react';
import type { AlertStatus, Priority } from '../../../shared/types';
import { cn } from '../../lib/cn';
import { customerHue } from '../../lib/customerColor';
import { STATUS_LABEL } from '../../config/filterFields';

/** P1 is filled; the others carry their colour on a soft fill of it. */
const PRIORITY_STYLE: Record<Priority, CSSProperties> = {
  P1: { background: 'var(--p1)', color: 'var(--panel)' },
  P2: { background: 'color-mix(in srgb, var(--p2) 16%, transparent)', color: 'var(--p2)' },
  P3: { background: 'color-mix(in srgb, var(--p3) 14%, transparent)', color: 'var(--p3)' },
  P4: { background: 'color-mix(in srgb, var(--p4) 12%, transparent)', color: 'var(--p4)' },
  P5: { background: 'var(--tile-hover)', color: 'var(--p5)' },
};

/** The priority is always written out (P1..P5); colour only reinforces it. */
export const PriorityBadge = memo(function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className="inline-flex h-5 w-8 flex-none items-center justify-center rounded-full text-label font-semibold tabular-nums"
      style={PRIORITY_STYLE[priority]}
    >
      {priority}
    </span>
  );
});

/** The icon and the word carry the status; the colour repeats it. */
const STATUS_STYLE: Record<AlertStatus, { icon: typeof CircleDot; className: string }> = {
  open: { icon: CircleDot, className: 'chip-crit' },
  acked: { icon: CheckCheck, className: 'chip-info' },
  snoozed: { icon: BellOff, className: 'chip-violet' },
  closed: { icon: CircleCheck, className: 'chip-ok' },
};

export const StatusBadge = memo(function StatusBadge({ status }: { status: AlertStatus }) {
  const { icon: Icon, className } = STATUS_STYLE[status];
  const label = STATUS_LABEL[status];
  return (
    <span className={cn('chip max-w-full shrink', className)}>
      <Icon size={12} strokeWidth={2.25} aria-hidden className="flex-none" />
      <span className="truncate">{label}</span>
    </span>
  );
});

export const CustomerBadge = memo(function CustomerBadge({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('customer-badge', className)} style={{ '--ch': customerHue(name) } as CSSProperties}>
      {name}
    </span>
  );
});

export function TagChip({ tag }: Readonly<{ tag: string }>) {
  return <span className="tag-chip">{tag}</span>;
}
