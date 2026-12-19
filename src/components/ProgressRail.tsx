import { Check } from 'lucide-react';
import type { AppView } from '../types';
import { getStrings } from '../data/languages';

interface ProgressRailProps {
  currentStep: 1 | 2 | 3 | 4;
  language: string;
  onNavigate?: (view: AppView) => void;
}

export function ProgressRail({ currentStep, language, onNavigate }: ProgressRailProps) {
  const t = getStrings(language);
  const steps: Array<{ num: 1 | 2 | 3 | 4; label: string; view: AppView }> = [
    { num: 1, label: t.stepUnderstand, view: 'home' },
    { num: 2, label: t.stepDetails, view: 'intake' },
    { num: 3, label: t.stepReview, view: 'document' },
    { num: 4, label: t.stepChecklist, view: 'report' },
  ];

  return (
    <nav aria-label="Preparation progress" className="hidden lg:flex items-center gap-3">
      {steps.map((step, idx) => {
        const done = step.num < currentStep;
        const active = step.num === currentStep;
        return (
          <div key={step.num} className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate?.(step.view)}
              aria-current={active ? 'step' : undefined}
              className="flex items-center gap-1.5 group cursor-pointer focus-visible:outline-none ks-focus rounded-md px-1 py-0.5"
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums shrink-0 ${
                  done
                    ? 'bg-success-container text-on-success-container'
                    : active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : step.num}
              </span>
              <span
                className={`text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'text-primary'
                    : done
                    ? 'text-on-surface group-hover:text-primary'
                    : 'text-on-surface-variant group-hover:text-on-surface'
                }`}
              >
                {step.label}
              </span>
            </button>
            {idx < steps.length - 1 && (
              <span className="w-5 h-px bg-outline-variant shrink-0" aria-hidden="true" />
            )}
          </div>
        );
      })}
    </nav>
  );
}
