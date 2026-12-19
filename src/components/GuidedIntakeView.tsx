import { useState, useEffect } from 'react';
import { HelpCircle, CheckCircle2, Circle } from 'lucide-react';
import { formatStr, getPageStrings } from '../data/languages';
import type { AppView, SchemeDefinition } from '../types';

interface GuidedIntakeViewProps {
  language: string;
  activeScheme: SchemeDefinition;
  answers: Record<string, number>;
  onAnswerChange: (questionId: string, optionIndex: number) => void;
  onNavigate: (view: AppView) => void;
}

export function GuidedIntakeView({
  language,
  activeScheme,
  answers,
  onAnswerChange,
  onNavigate,
}: GuidedIntakeViewProps) {
  const p = getPageStrings(language);
  const questions = activeScheme.questions;
  const [currentIndex, setCurrentIndex] = useState(0);

  // Reset step when scheme changes
  useEffect(() => {
    setCurrentIndex(0);
  }, [activeScheme.id]);

  const q = questions[Math.min(currentIndex, questions.length - 1)];
  const selectedOption = answers[q.id];
  const progressPct = Math.round(((currentIndex + 1) / questions.length) * 100);

  const handleNext = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      onNavigate('report');
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) setCurrentIndex((i) => i - 1);
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Active Question Card (7 cols) */}
      <section className="lg:col-span-7 bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
              {activeScheme.shortName} · {activeScheme.stateLabel}
            </span>
            <span className="font-mono text-xs font-medium text-on-surface-variant tabular-nums">
              {formatStr(p.intakeQuestionTpl, { current: currentIndex + 1, total: questions.length })}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-150 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline text-[22px] leading-[1.3] font-semibold text-on-surface text-balance">
            {q.title}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {q.subtitle}
          </p>
        </div>

        {/* Radio Option Cards */}
        <div role="radiogroup" aria-label={q.title} className="flex flex-col gap-2.5">
          {q.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            return (
              <button
                key={opt.label}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onAnswerChange(q.id, idx)}
                className={`w-full text-left p-4 rounded-[16px] border flex items-start justify-between gap-3 transition-colors cursor-pointer ks-focus ${
                  isSelected
                    ? 'border-primary bg-primary/10'
                    : 'border-outline-variant bg-surface-lowest hover:bg-surface-low'
                }`}
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-semibold text-on-surface leading-snug">
                    {opt.label}
                  </span>
                  <span className="text-xs font-medium text-on-surface-variant">
                    {opt.hint}
                  </span>
                </div>
                {isSelected ? (
                  <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Circle className="w-5 h-5 text-on-surface-variant/60 shrink-0 mt-0.5" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Why We Ask */}
        <div className="bg-surface-low border border-outline-variant rounded-[12px] p-3 flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs font-medium text-on-surface-variant leading-relaxed">
            {q.why}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline-variant">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className="px-5 py-2.5 rounded-[10px] bg-surface-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-low disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer ks-focus"
          >
            {p.intakePrev}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleNext}
              className="px-3.5 py-2.5 rounded-[10px] text-on-surface-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
            >
              {p.intakeSkip}
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer ks-focus"
            >
              {currentIndex === questions.length - 1 ? p.intakeGenerate : p.intakeNext}
            </button>
          </div>
        </div>
      </section>

      {/* Right Column: Live Preparation Snapshot (5 cols) */}
      <aside className="lg:col-span-5 flex flex-col gap-4">
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              {p.intakeSnapshotTitle}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold whitespace-nowrap shrink-0">
              {p.intakeInProgress}
            </span>
          </div>

          <ul className="flex flex-col gap-2">
            {questions.map((item, idx) => {
              const isCurrent = idx === currentIndex;
              const chosenIdx = answers[item.id];
              const isAnswered = chosenIdx !== undefined;
              const answerSummary = isAnswered ? item.options[chosenIdx].label : p.intakePending;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-[12px] border transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-primary/10 border-primary'
                        : isAnswered
                        ? 'bg-surface-low border-outline-variant hover:bg-surface-container'
                        : 'bg-surface-lowest border-outline-variant hover:bg-surface-low'
                    }`}
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-on-surface truncate">
                        {item.shortLabel}
                      </span>
                      <span className="text-[11px] font-medium text-on-surface-variant truncate">
                        {answerSummary}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                        isCurrent
                          ? 'bg-primary/15 text-primary'
                          : isAnswered
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {isCurrent ? p.intakeCurrent : isAnswered ? p.intakeAnswered : p.intakeNextBadge}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-outline-variant flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-on-surface-variant">
              {p.intakeHaveDoc}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('document')}
              className="px-3 py-1.5 rounded-[10px] bg-surface-low border border-outline-variant text-primary text-xs font-semibold hover:bg-surface-container whitespace-nowrap shrink-0 cursor-pointer ks-focus"
            >
              {p.intakeUploadPhoto}
            </button>
          </div>
        </section>
      </aside>
    </main>
  );
}
