import { CheckCircle2, AlertTriangle, AlertCircle, HelpCircle } from 'lucide-react';
import type { ReadinessStatus } from '../types';

interface StatusBadgeProps {
  status: ReadinessStatus;
  compact?: boolean;
}

const STATUS_CONFIG: Record<
  ReadinessStatus,
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  ready: {
    label: 'Ready',
    className: 'bg-success-container text-on-success-container',
    icon: CheckCircle2,
  },
  needs_confirmation: {
    label: 'Needs confirmation',
    className: 'bg-warning-container text-on-warning-container',
    icon: AlertTriangle,
  },
  missing: {
    label: 'Missing',
    className: 'bg-error-container text-on-error-container',
    icon: AlertCircle,
  },
  not_checked: {
    label: 'Not checked',
    className: 'bg-surface-variant text-on-surface-variant',
    icon: HelpCircle,
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      } ${cfg.className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
