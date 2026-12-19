import { useState, useEffect } from 'react';
import {
  Copy,
  Check,
  Pencil,
  Volume2,
  Square,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Printer,
  Globe,
  Loader2,
} from 'lucide-react';
import { formatStr, getLanguageOption, getPageStrings, getStrings } from '../data/languages';
import { apiUrl } from '../utils/apiBase';
import { speakText, stopSpeaking } from '../utils/speech';
import type {
  AppView,
  ChecklistEvaluatedItem,
  GroundedSource,
  SchemeDefinition,
  UploadedDocumentState,
} from '../types';
import { StatusBadge } from './StatusBadge';

import type { GatedFeature } from '../utils/monetization';

interface ReadinessReportViewProps {
  language: string;
  activeScheme: SchemeDefinition;
  evaluatedChecklist: ChecklistEvaluatedItem[];
  uploadedDoc: UploadedDocumentState | null;
  onNavigate: (view: AppView) => void;
  onClearSession: () => void;
  onCheckFeatureAccess: (feature: GatedFeature) => boolean;
  onRecordUsage: (feature: 'official_verify') => void;
}

export function ReadinessReportView({
  language,
  activeScheme,
  evaluatedChecklist,
  uploadedDoc,
  onNavigate,
  onClearSession,
  onCheckFeatureAccess,
  onRecordUsage,
}: ReadinessReportViewProps) {
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifiedSummary, setVerifiedSummary] = useState<string | null>(null);
  const [verifiedSources, setVerifiedSources] = useState<GroundedSource[]>([]);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const t = getStrings(language);
  const p = getPageStrings(language);
  const langOpt = getLanguageOption(language);

  useEffect(() => {
    setVerifiedSummary(null);
    setVerifiedSources([]);
    setVerifyError(null);
  }, [activeScheme.id]);

  const handleVerifyOfficial = async () => {
    if (!onCheckFeatureAccess('official_verify')) {
      return;
    }
    setIsVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch(apiUrl('/api/verify-official'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schemeName: activeScheme.name,
          portalUrl: activeScheme.portalUrl,
          languageName: langOpt.label,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        sources?: GroundedSource[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Could not check official portal updates.');
      }
      setVerifiedSummary(data.summary || null);
      setVerifiedSources(Array.isArray(data.sources) ? data.sources : []);
      onRecordUsage('official_verify');
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to check official rules.');
    } finally {
      setIsVerifying(false);
    }
  };

  const readyItems = evaluatedChecklist.filter((i) => i.status === 'ready');
  const confirmItems = evaluatedChecklist.filter((i) => i.status === 'needs_confirmation');
  const missingItems = evaluatedChecklist.filter((i) => i.status === 'missing');
  const notCheckedItems = evaluatedChecklist.filter((i) => i.status === 'not_checked');

  const prioritizedSteps = [
    ...missingItems.map((i) => i.nextStepHint),
    ...confirmItems.map((i) => i.nextStepHint),
    ...notCheckedItems.map((i) => i.nextStepHint),
    `Review official guidelines at ${activeScheme.portalLabel}.`,
  ].slice(0, 4);

  const reportPlainText = () => {
    const lines = [
      `KaamSetu Application Readiness Report`,
      `Scheme: ${activeScheme.name} (${activeScheme.stateLabel})`,
      `Status: ${readyItems.length} of ${evaluatedChecklist.length} items ready`,
      `Official Portal: ${activeScheme.portalUrl}`,
      `Verified: ${activeScheme.verifiedDate}`,
      '',
      ...evaluatedChecklist.map(
        (i) => `[${i.status.toUpperCase().replace('_', ' ')}] ${i.title} — ${i.detail}`
      ),
      '',
      'Prioritized Next Steps:',
      ...prioritizedSteps.map((s, idx) => `${idx + 1}. ${s}`),
      '',
      'Note: Independent preparation aid only — not a government website.',
    ];
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportPlainText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleListen = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    const speechBody = `${activeScheme.name} readiness report. ${readyItems.length} of ${evaluatedChecklist.length} items are ready. ${confirmItems.length} need confirmation, and ${missingItems.length} are missing. Next steps: ${prioritizedSteps.join(' ')}`;
    const started = speakText(speechBody, language, () => setIsSpeaking(false));
    setIsSpeaking(started);
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column (8 cols) */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {/* Report Summary */}
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-headline text-[26px] sm:text-[28px] leading-[1.2] font-semibold text-on-surface tabular-nums">
              {formatStr(p.reportSummaryTpl, { ready: readyItems.length, total: evaluatedChecklist.length })}
            </h1>
            <button
              type="button"
              onClick={handleListen}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer no-print ks-focus"
            >
              {isSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{p.reportStopReading}</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  <span>{t.listenToReport}</span>
                </>
              )}
            </button>
          </div>
          <p className="text-[15px] text-on-surface-variant leading-relaxed max-w-prose">
            {uploadedDoc?.confirmed ? `${formatStr(p.docConfirmedTpl, { fileName: uploadedDoc.fileName })} ` : ''}
            {confirmItems.length > 0
              ? formatStr(p.reportConfirmSummaryTpl, { count: confirmItems.length })
              : p.reportNoConfirmItems}
            {missingItems.length > 0
              ? formatStr(p.reportMissingSummaryTpl, { count: missingItems.length })
              : '.'}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-2 no-print">
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-lowest border border-outline-variant text-primary text-xs font-semibold hover:bg-surface-low cursor-pointer ks-focus"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.editAnswers}</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer ks-focus"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t.copied : t.copyReport}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!onCheckFeatureAccess('print_export')) return;
                window.print();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-container cursor-pointer ks-focus"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{p.reportPrint}</span>
            </button>
          </div>
        </section>

        {/* Ready Group */}
        {readyItems.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold text-on-surface">{p.reportGroupReady}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-xs font-semibold tabular-nums">
                {readyItems.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {readyItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-semibold text-on-surface">{item.title}</h3>
                    <StatusBadge status="ready" language={language} compact />
                  </div>
                  <p className="text-sm text-on-surface-variant leading-relaxed">{item.detail}</p>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline w-fit pt-1"
                  >
                    <span>{p.officialSource}: {item.sourceLabel}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Needs Confirmation Group */}
        {confirmItems.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold text-on-surface">{p.reportGroupConfirm}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold tabular-nums">
                {confirmItems.length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {confirmItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-semibold text-on-surface leading-snug">
                      {item.title}
                    </h3>
                    <StatusBadge status="needs_confirmation" language={language} compact />
                  </div>
                  <p className="text-sm text-on-surface-variant leading-relaxed">{item.detail}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Missing Group */}
        {missingItems.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold text-on-surface">{p.reportGroupMissing}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container text-xs font-semibold tabular-nums">
                {missingItems.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {missingItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-semibold text-on-surface">{item.title}</h3>
                    <StatusBadge status="missing" language={language} compact />
                  </div>
                  <p className="text-sm text-on-surface-variant leading-relaxed">{item.detail}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Not Checked Group */}
        {notCheckedItems.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold text-on-surface">{p.reportGroupNotChecked}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-variant text-on-surface-variant text-xs font-semibold tabular-nums">
                {notCheckedItems.length}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {notCheckedItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-surface-lowest border border-outline-variant rounded-[16px] p-4 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-semibold text-on-surface">{item.title}</h3>
                    <StatusBadge status="not_checked" language={language} compact />
                  </div>
                  <p className="text-sm text-on-surface-variant leading-relaxed">{item.detail}</p>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Right Column: Prioritized Next Steps (4 cols) */}
      <aside className="lg:col-span-4 lg:sticky lg:top-24 flex flex-col gap-4">
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
          <h2 className="font-headline text-[18px] font-semibold text-on-surface">
            {t.prioritizedSteps}
          </h2>
          <ol className="list-decimal list-inside flex flex-col gap-2.5 text-sm text-on-surface-variant leading-relaxed">
            {prioritizedSteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>

          <div className="pt-3 border-t border-outline-variant flex flex-col gap-2 no-print">
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="w-full py-2.5 px-4 rounded-[10px] bg-surface-low border border-outline-variant text-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-surface-container cursor-pointer ks-focus"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{p.reportRunAgain}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('document')}
              className="w-full py-2.5 px-4 rounded-[10px] bg-surface-lowest border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-low cursor-pointer ks-focus"
            >
              {p.reportUploadReview}
            </button>
            <button
              type="button"
              onClick={onClearSession}
              className="w-full py-2.5 px-4 rounded-[10px] bg-surface-lowest border border-outline-variant text-on-surface-variant text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-surface-low cursor-pointer ks-focus"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{p.reportClearStartNew}</span>
            </button>
          </div>
        </section>

        {/* Grounded Official Rule Check */}
        <section className="bg-surface-low border border-outline-variant rounded-[20px] p-5 flex flex-col gap-3 no-print">
          <div className="flex items-center gap-2 text-primary">
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-on-surface">
              {p.reportVerifyTitle}
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            {p.reportVerifySub}
          </p>

          <button
            type="button"
            disabled={isVerifying}
            onClick={() => void handleVerifyOfficial()}
            className="w-full py-2 px-4 rounded-[10px] bg-primary text-on-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-primary-container disabled:opacity-50 cursor-pointer ks-focus"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>{p.reportCheckingSources}</span>
              </>
            ) : (
              <span>{p.reportCheckUpdates}</span>
            )}
          </button>

          {verifyError && (
            <p className="text-xs font-medium text-on-error-container bg-error-container/50 border border-error/30 rounded-[10px] p-2.5">
              {verifyError}
            </p>
          )}

          {verifiedSummary && (
            <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant">
              <p className="text-xs text-on-surface leading-relaxed">{verifiedSummary}</p>
              {verifiedSources.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {verifiedSources.map((src) => (
                    <li key={src.url}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline break-all"
                      >
                        <span className="truncate max-w-[230px]">{src.title || src.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </aside>
    </main>
  );
}
