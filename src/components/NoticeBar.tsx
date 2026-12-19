import { ShieldCheck } from 'lucide-react';

interface NoticeBarProps {
  message: string;
  badgeText: string;
}

export function NoticeBar({ message, badgeText }: NoticeBarProps) {
  return (
    <div className="bg-surface-low border-b border-outline-variant no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <p className="text-xs font-medium text-on-surface-variant leading-snug">
            {message}
          </p>
        </div>
        <span className="font-mono text-[11px] font-medium text-on-surface-variant whitespace-nowrap shrink-0">
          {badgeText}
        </span>
      </div>
    </div>
  );
}
