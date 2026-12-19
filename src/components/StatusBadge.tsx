import { CheckCircle2, AlertTriangle, AlertCircle, HelpCircle } from 'lucide-react';
import { getPageStrings } from '../data/languages';
import type { ReadinessStatus } from '../types';

interface StatusBadgeProps {
  status: ReadinessStatus;
  language?: string;
  compact?: boolean;
}

const STATUS_STYLE: Record<
  ReadinessStatus,
  { className: string; icon: typeof CheckCircle2 }
> = {
  ready: {
    className: 'bg-success-container text-on-success-container',
    icon: CheckCircle2,
  },
  needs_confirmation: {
    className: 'bg-warning-container text-on-warning-container',
    icon: AlertTriangle,
  },
  missing: {
    className: 'bg-error-container text-on-error-container',
    icon: AlertCircle,
  },
  not_checked: {
    className: 'bg-surface-variant text-on-surface-variant',
    icon: HelpCircle,
  },
};

export function StatusBadge({ status, language = 'en', compact = false }: StatusBadgeProps) {
  const p = getPageStrings(language);
  const labels: Record<ReadinessStatus, string> = {
    ready: p.statusReady,
    needs_confirmation: p.statusNeedsConfirmation,
    missing: p.statusMissing,
    not_checked: p.statusNotChecked,
  };
  const cfg = STATUS_STYLE[status];
  const Icon = cfg.icon;
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      } ${cfg.className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{labels[status]}</span>
    </span>
  );
}
