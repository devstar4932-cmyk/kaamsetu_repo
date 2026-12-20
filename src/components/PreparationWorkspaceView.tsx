import { useState, useRef, useEffect } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Upload,
  Paperclip,
  Send,
  ExternalLink,
  AlertTriangle,
  ListChecks,
  Loader2,
  Mic,
  Square,
} from 'lucide-react';
import { detectSensitiveNumbers } from '../data/schemes';
import { apiUrl } from '../utils/apiBase';
import { formatStr, getLanguageOption, getPageStrings, getStrings } from '../data/languages';
import {
  isMediaRecorderSupported,
  startAudioRecording,
  transcribeAudioBlob,
  type ActiveAudioRecording,
} from '../utils/audioRecorder';
import type {
  AppView,
  ChatMessage,
  ChecklistEvaluatedItem,
  GovLevel,
  SchemeDefinition,
  UploadedDocumentState,
} from '../types';
import { StatusBadge } from './StatusBadge';

interface PreparationWorkspaceViewProps {
  language: string;
  schemes: SchemeDefinition[];
  activeScheme: SchemeDefinition;
  evaluatedChecklist: ChecklistEvaluatedItem[];
  uploadedDoc: UploadedDocumentState | null;
  chatMessages: ChatMessage[];
  onSelectScheme: (schemeId: string) => void;
  onAddChatMessage: (msg: ChatMessage) => void;
  onNavigate: (view: AppView) => void;
  onLoadSampleDoc: () => void;
  onUpdateFieldValue: (fieldId: string, value: string) => void;
  onDiscardDoc: () => void;
}

export function PreparationWorkspaceView({
  language,
  schemes,
  activeScheme,
  evaluatedChecklist,
  uploadedDoc,
  chatMessages,
  onSelectScheme,
  onAddChatMessage,
  onNavigate,
  onLoadSampleDoc,
  onUpdateFieldValue,
  onDiscardDoc,
}: PreparationWorkspaceViewProps) {
  const [govFilter, setGovFilter] = useState<GovLevel>('all');
  const [composerText, setComposerText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [privacyAlert, setPrivacyAlert] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<ActiveAudioRecording | null>(null);

  const t = getStrings(language);
  const p = getPageStrings(language);
  const langOpt = getLanguageOption(language);

  const visibleSchemes =
    govFilter === 'all' ? schemes : schemes.filter((s) => s.level === govFilter);

  const readyCount = evaluatedChecklist.filter((i) => i.status === 'ready').length;

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chatMessages.length, isSending]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  const toggleComposerVoice = async () => {
    if (isSending || isTranscribing) return;
    if (isRecording) {
      const active = recorderRef.current;
      recorderRef.current = null;
      setIsRecording(false);
      if (!active) return;
      setIsTranscribing(true);
      setChatError(null);
      try {
        const blob = await active.stop();
        const { transcript, privacyWarning } = await transcribeAudioBlob(blob, langOpt.label);
        if (privacyWarning) setPrivacyAlert(privacyWarning);
        if (transcript.trim()) {
          await sendMessage(transcript);
        }
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
      } finally {
        setIsTranscribing(false);
      }
      return;
    }
    if (!isMediaRecorderSupported()) {
      onNavigate('voice');
      return;
    }
    try {
      setChatError(null);
      recorderRef.current = await startAudioRecording();
      setIsRecording(true);
    } catch {
      setChatError('Microphone permission is required for voice input.');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const rawText = (textOverride ?? composerText).trim();
    if (!rawText || isSending) return;

    const piiWarn = detectSensitiveNumbers(rawText);
    if (piiWarn) {
      setPrivacyAlert(piiWarn);
      return;
    }

    setPrivacyAlert(null);
    setChatError(null);
    if (!textOverride) setComposerText('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: rawText,
      timestamp: 'Just now',
    };
    onAddChatMessage(userMsg);
    setIsSending(true);

    try {
      const checklistSummary = evaluatedChecklist
        .map((c) => `${c.title}: ${c.status}`)
        .join('; ');

      const res = await fetch(apiUrl('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: rawText,
          history: chatMessages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          languageName: langOpt.label,
          schemeName: activeScheme.name,
          schemePortal: activeScheme.portalLabel,
          checklistSummary,
        }),
      });
      const rawBody = await res.text();
      let data: { answer?: string; error?: string; privacyWarning?: string | null } = {};
      try {
        data = JSON.parse(rawBody) as typeof data;
      } catch {
        throw new Error(rawBody.trim().slice(0, 180) || `Could not reach assistant (${res.status}).`);
      }
      if (!res.ok) {
        throw new Error(data.error || `Could not reach assistant (${res.status}).`);
      }

      onAddChatMessage({
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.answer || 'Please review the official portal for exact submission rules.',
        timestamp: 'Just now',
        privacyWarning: data.privacyWarning || undefined,
      });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Guided Thread & Document Card (7 cols) */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        <section className="flex flex-col gap-3">
          <h1 className="font-headline text-[26px] sm:text-[28px] leading-[1.22] font-semibold text-on-surface">
            {t.workspaceHeroTitle}
          </h1>
          <p className="text-[15px] text-on-surface-variant leading-relaxed max-w-prose">
            {t.workspaceHeroSub}
          </p>

          {/* Active Scheme Selector Bar */}
          <div className="bg-surface-lowest border border-outline-variant rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-on-surface">
                {p.wsActiveSchemeLabel}
              </span>
              <div
                role="group"
                aria-label="Filter by government level"
                className="inline-flex items-center bg-surface-low rounded-full p-0.5 border border-outline-variant"
              >
                {(
                  [
                    ['all', p.allSchemes],
                    ['central', p.centralGovt],
                    ['state', p.stateGovt],
                  ] as Array<[GovLevel, string]>
                ).map(([lvl, label]) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setGovFilter(lvl)}
                    className={`px-3 py-0.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      govFilter === lvl
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={activeScheme.id}
              onChange={(e) => onSelectScheme(e.target.value)}
              aria-label="Select government scheme"
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-low border border-outline-variant text-sm font-medium text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none cursor-pointer"
            >
              {visibleSchemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.stateLabel} · {s.sector})
                </option>
              ))}
            </select>
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => sendMessage(`Which documents do I need for ${activeScheme.name}?`)}
              className="px-3.5 py-1.5 rounded-full bg-surface-lowest border border-outline-variant text-primary text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer"
            >
              {p.wsPromptDocs}
            </button>
            <button
              type="button"
              onClick={() => sendMessage(`How do I check if my bank account is Aadhaar-seeded for DBT?`)}
              className="px-3.5 py-1.5 rounded-full bg-surface-lowest border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer"
            >
              {p.wsPromptDbt}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="px-3.5 py-1.5 rounded-full bg-surface-lowest border border-outline-variant text-on-surface text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer"
            >
              {p.wsPromptGuided}
            </button>
          </div>
        </section>

        {/* Scheme Guidance Card */}
        <article className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <h2 className="text-[16px] font-semibold text-on-surface">
                {formatStr(p.wsGuidanceTitleTpl, { scheme: activeScheme.shortName })}
              </h2>
            </div>
            <span className="font-mono text-[11px] font-medium text-on-surface-variant shrink-0">
              {activeScheme.verifiedDate}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {activeScheme.summary} {activeScheme.benefitLine}. {p.wsGuidanceNote}
          </p>
        </article>

        {/* Inline Document Extraction Summary Card */}
        <article className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 flex flex-col gap-4">
          <header className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <ClipboardCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col">
                <h2 className="text-[16px] font-semibold text-on-surface">
                  {p.wsConfirmDetailsTitle}
                </h2>
                <p className="text-xs text-on-surface-variant">
                  {uploadedDoc
                    ? `${uploadedDoc.fileName} · ${uploadedDoc.fileSize}`
                    : activeScheme.documentHint}
                </p>
              </div>
            </div>
            {uploadedDoc && (
              <button
                type="button"
                onClick={onDiscardDoc}
                className="text-xs font-semibold text-error hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {p.discardLabel}
              </button>
            )}
          </header>

          {uploadedDoc ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {uploadedDoc.fields.slice(0, 4).map((field) => {
                const lowConf = field.confidence < 0.78 || field.needsCheck;
                return (
                  <label key={field.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-on-surface truncate">
                        {field.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${
                          lowConf
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {field.confidence.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={field.value}
                      onChange={(e) => onUpdateFieldValue(field.id, e.target.value)}
                      className="w-full px-3 py-2 rounded-[10px] bg-surface-lowest border border-outline-variant text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="bg-surface-low border border-dashed border-outline-variant rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-on-surface-variant">
                {p.wsNoDocNote}
              </p>
              <button
                type="button"
                onClick={onLoadSampleDoc}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                {p.wsLoadSample}
              </button>
            </div>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-outline-variant">
            <button
              type="button"
              onClick={() => onNavigate('document')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-surface-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{uploadedDoc ? p.wsReviewFullDoc : p.wsUploadPdfPhoto}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer ks-focus"
            >
              <ListChecks className="w-4 h-4" aria-hidden="true" />
              <span>{t.checkPreparationBtn}</span>
            </button>
          </footer>
        </article>

        {/* Conversational Follow-up Thread */}
        {(chatMessages.length > 0 || isSending || chatError) && (
          <section aria-label="Conversation thread" className="flex flex-col gap-3">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-[16px] px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-primary text-on-primary rounded-br-[4px]'
                      : 'bg-surface-lowest border border-outline-variant text-on-surface rounded-bl-[4px]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.privacyWarning && (
                    <p className="mt-2 text-xs text-warning flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{msg.privacyWarning}</span>
                    </p>
                  )}
                </div>
              </div>
            ))}
            {isSending && (
              <div className="flex justify-start">
                <div className="bg-surface-lowest border border-outline-variant rounded-[16px] px-4 py-3 text-sm text-on-surface-variant inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  <span>{formatStr(p.wsCheckingInTpl, { lang: langOpt.label })}</span>
                </div>
              </div>
            )}
            {chatError && (
              <div className="bg-error-container/50 border border-error/40 text-on-error-container rounded-[12px] px-4 py-3 text-xs font-medium">
                {chatError}
              </div>
            )}
            <div ref={threadEndRef} />
          </section>
        )}

        {/* Privacy Warning Banner */}
        {privacyAlert && (
          <div className="bg-warning-container/60 border border-warning rounded-[12px] px-4 py-2.5 text-xs font-medium text-on-warning-container flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{privacyAlert}</span>
          </div>
        )}

        {/* Composer */}
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-3">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
          >
            <button
              type="button"
              onClick={() => onNavigate('document')}
              aria-label="Upload PDF, JPG, or PNG document"
              className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] bg-surface-lowest border border-outline-variant text-primary hover:bg-surface-low shrink-0 cursor-pointer ks-focus"
            >
              <Paperclip className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void toggleComposerVoice()}
              disabled={isSending || isTranscribing}
              aria-label={isRecording ? 'Stop recording and send voice question' : 'Record voice question'}
              className={`inline-flex items-center justify-center w-10 h-10 rounded-[10px] border shrink-0 cursor-pointer ks-focus transition-colors ${
                isRecording
                  ? 'bg-secondary text-on-secondary border-secondary'
                  : 'bg-surface-lowest border-outline-variant text-primary hover:bg-surface-low'
              }`}
            >
              {isTranscribing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : isRecording ? (
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Mic className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="text"
              value={composerText}
              onChange={(e) => {
                setComposerText(e.target.value);
                if (privacyAlert) setPrivacyAlert(null);
              }}
              placeholder={
                isRecording
                  ? p.wsRecordingStop
                  : isTranscribing
                    ? formatStr(p.voiceTranscribingTpl, { lang: langOpt.label })
                    : t.composerPlaceholder
              }
              aria-label={t.composerPlaceholder}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-[10px] bg-surface-low border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant focus:bg-surface-lowest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSending || isTranscribing || !composerText.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-50 shrink-0 cursor-pointer ks-focus"
            >
              <span>{p.sendLabel}</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>

      {/* Right Column: Sticky Live Deterministic Checklist (5 cols) */}
      <aside className="lg:col-span-5 lg:sticky lg:top-24 flex flex-col gap-4">
        <section className="bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[18px] font-semibold text-on-surface">
              {t.checklistHeading}
            </h2>
            <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold tabular-nums whitespace-nowrap shrink-0">
              {formatStr(p.wsReadyBadgeTpl, { ready: readyCount, total: evaluatedChecklist.length })}
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {evaluatedChecklist.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-[12px] bg-surface-low border border-outline-variant flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-on-surface leading-snug">
                    {item.title}
                  </h3>
                  <StatusBadge status={item.status} language={language} compact />
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2">
            <a
              href={activeScheme.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary text-xs font-semibold hover:underline"
            >
              <span>{p.officialSource}: {activeScheme.portalLabel}</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <span className="text-[11px] font-medium text-on-surface-variant">
              {p.verifiedLabel}
            </span>
          </div>
        </section>
      </aside>
    </main>
  );
}
