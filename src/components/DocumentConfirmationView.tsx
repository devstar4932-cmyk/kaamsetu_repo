import { useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  Volume2,
  Square,
  ArrowRight,
  Loader2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { formatStr, getLanguageOption, getPageStrings, getStrings } from '../data/languages';
import { apiUrl } from '../utils/apiBase';
import { speakText, stopSpeaking } from '../utils/speech';
import type { AppView, SchemeDefinition, UploadedDocumentState } from '../types';

import type { GatedFeature } from '../utils/monetization';

interface DocumentConfirmationViewProps {
  language: string;
  activeScheme: SchemeDefinition;
  uploadedDoc: UploadedDocumentState | null;
  onSetDoc: (doc: UploadedDocumentState | null) => void;
  onLoadSampleDoc: () => void;
  onUpdateFieldValue: (fieldId: string, value: string) => void;
  onToggleConfirmed: (confirmed: boolean) => void;
  onNavigate: (view: AppView) => void;
  onCheckFeatureAccess: (feature: GatedFeature) => boolean;
  onRecordUsage: (feature: 'document_scan') => void;
}

export function DocumentConfirmationView({
  language,
  activeScheme,
  uploadedDoc,
  onSetDoc,
  onLoadSampleDoc,
  onUpdateFieldValue,
  onToggleConfirmed,
  onNavigate,
  onCheckFeatureAccess,
  onRecordUsage,
}: DocumentConfirmationViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const t = getStrings(language);
  const p = getPageStrings(language);
  const langOpt = getLanguageOption(language);

  const processFile = async (file: File) => {
    setExtractError(null);
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setExtractError('Please upload a PDF, JPG, PNG, or WEBP file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setExtractError('Please upload a file smaller than 8 MB.');
      return;
    }

    if (!onCheckFeatureAccess('document_scan')) {
      return;
    }

    setIsExtracting(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read file locally.'));
        reader.readAsDataURL(file);
      });

      const base64Data = dataUrl.split(',')[1] || '';
      const res = await fetch(apiUrl('/api/extract-document'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data,
          mimeType: file.type,
          fileName: file.name,
          schemeName: activeScheme.name,
          languageName: langOpt.label,
        }),
      });
      const data = (await res.json()) as {
        excerptTitle?: string;
        excerptLines?: string[];
        fields?: UploadedDocumentState['fields'];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Could not extract fields from document.');
      }

      const sizeKB = Math.max(1, Math.round(file.size / 1024));
      onSetDoc({
        fileName: file.name,
        fileSize: sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`,
        mimeType: file.type,
        pagesLabel: file.type === 'application/pdf' ? 'PDF document' : '1 image',
        previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
        isSample: false,
        excerptTitle: data.excerptTitle || 'DOCUMENT EXCERPT',
        excerptLines: data.excerptLines || [],
        fields: data.fields || [],
        confirmed: true,
        extractedAtLabel: 'Uploaded just now',
      });
      onRecordUsage('document_scan');
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Unable to process file.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleListen = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    if (!uploadedDoc) return;
    const summary = uploadedDoc.fields
      .map((f) => `${f.label}: ${f.value || 'blank'}`)
      .join('. ');
    const started = speakText(
      `Here are the details read from ${uploadedDoc.fileName}. ${summary}. Please check any highlighted item.`,
      language,
      () => setIsSpeaking(false)
    );
    setIsSpeaking(started);
  };

  const needsCheckCount = uploadedDoc
    ? uploadedDoc.fields.filter((f) => f.needsCheck || f.confidence < 0.78).length
    : 0;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Left Column: Source Document & Excerpt (5 cols) */}
      <aside className="lg:col-span-5 flex flex-col gap-4">
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`bg-surface-lowest border rounded-[20px] p-5 sm:p-6 flex flex-col gap-4 transition-colors ${
            isDragging ? 'border-primary bg-primary/5' : 'border-outline-variant'
          }`}
        >
          {uploadedDoc ? (
            <>
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-[12px] bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col min-w-0">
                  <h2 className="text-[16px] font-semibold text-on-surface truncate">
                    {uploadedDoc.fileName}
                  </h2>
                  <span className="text-xs font-medium text-on-surface-variant">
                    {uploadedDoc.pagesLabel} · {uploadedDoc.fileSize} · {uploadedDoc.extractedAtLabel}
                  </span>
                </div>
              </div>

              {uploadedDoc.previewUrl && (
                <div className="rounded-[12px] overflow-hidden border border-outline-variant bg-surface-low max-h-56">
                  <img
                    src={uploadedDoc.previewUrl}
                    alt={`Uploaded preview of ${uploadedDoc.fileName}`}
                    className="w-full h-full object-contain max-h-56"
                  />
                </div>
              )}

              <div className="bg-surface-low border border-outline-variant rounded-[12px] p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium text-on-surface-variant">
                    {uploadedDoc.excerptTitle}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold tabular-nums">
                    {formatStr(p.docFieldsReadTpl, { count: uploadedDoc.fields.length })}
                  </span>
                </div>
                <div className="text-xs text-on-surface leading-relaxed flex flex-col gap-0.5">
                  {uploadedDoc.excerptLines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExtracting}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-surface-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{p.docReplaceFile}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    setIsSpeaking(false);
                    onSetDoc(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] bg-surface-lowest text-error border border-outline-variant text-xs font-semibold hover:bg-error-container/30 transition-colors cursor-pointer ks-focus"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{p.discardLabel}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center text-center gap-4 py-6">
              <div className="w-12 h-12 rounded-[14px] bg-primary/10 text-primary flex items-center justify-center">
                {isExtracting ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : (
                  <Upload className="w-6 h-6" aria-hidden="true" />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="text-[16px] font-semibold text-on-surface">
                  {isExtracting ? p.docUploadReading : formatStr(p.docUploadTitleTpl, { scheme: activeScheme.shortName })}
                </h2>
                <p className="text-xs text-on-surface-variant max-w-xs leading-relaxed">
                  {formatStr(p.docUploadHintTpl, { hint: activeScheme.documentHint })}
                </p>
              </div>

              <div className="flex flex-col w-full gap-2">
                <button
                  type="button"
                  disabled={isExtracting}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-4 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer ks-focus"
                >
                  {p.docChooseFile}
                </button>
                <button
                  type="button"
                  disabled={isExtracting}
                  onClick={onLoadSampleDoc}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-surface-low text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer ks-focus"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{formatStr(p.docTrySampleTpl, { file: activeScheme.sampleDoc.fileName })}</span>
                </button>
              </div>
            </div>
          )}

          {extractError && (
            <div className="bg-error-container/50 border border-error/40 rounded-[12px] p-3 text-xs font-medium text-on-error-container flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{extractError}</span>
            </div>
          )}
        </section>
      </aside>

      {/* Right Column: Editable Confirmation Form (7 cols) */}
      <section className="lg:col-span-7 bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-outline-variant">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-[22px] leading-[1.28] font-semibold text-on-surface">
              {t.docFormHeading}
            </h1>
            <p className="text-sm text-on-surface-variant">
              {p.docFixSub}
            </p>
          </div>
          {uploadedDoc && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleListen}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/15 cursor-pointer ks-focus"
              >
                {isSpeaking ? (
                  <>
                    <Square className="w-3 h-3" aria-hidden="true" />
                    <span>{p.stopLabel}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{p.listenLabel}</span>
                  </>
                )}
              </button>
              {needsCheckCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold tabular-nums">
                  {formatStr(p.docCheckBadgeTpl, { count: needsCheckCount })}
                </span>
              )}
            </div>
          )}
        </div>

        {isExtracting ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="flex flex-col gap-2 animate-pulse">
                <div className="h-4 w-32 rounded bg-surface-container" />
                <div className="h-10 w-full rounded-[10px] bg-surface-container" />
              </div>
            ))}
          </div>
        ) : uploadedDoc ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {uploadedDoc.fields.map((field, index) => {
                const flagged = field.needsCheck || field.confidence < 0.78;
                const spanFull = index === 0 || flagged;
                return (
                  <div
                    key={field.id}
                    className={`flex flex-col gap-1.5 ${
                      spanFull ? 'md:col-span-2' : ''
                    } ${
                      flagged
                        ? 'bg-warning-container/25 border border-warning rounded-[14px] p-4'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={`field-${field.id}`}
                        className="text-xs font-semibold text-on-surface"
                      >
                        {field.label}
                      </label>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${
                          flagged
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {flagged
                          ? formatStr(p.docNeedsCheckBadgeTpl, { score: field.confidence.toFixed(2) })
                          : formatStr(p.docVerySureTpl, { page: field.pageRef })}
                      </span>
                    </div>

                    <input
                      id={`field-${field.id}`}
                      type="text"
                      value={field.value}
                      placeholder={field.placeholder || ''}
                      onChange={(e) => onUpdateFieldValue(field.id, e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-[10px] bg-surface-lowest border border-outline-variant text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                    {field.evidence && (
                      <span className="text-[11px] text-on-surface-variant">
                        Evidence: {field.pageRef} — &ldquo;{field.evidence}&rdquo;
                      </span>
                    )}
                    {field.helperNote && (
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        {field.helperNote}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <label className="bg-surface-low border border-outline-variant rounded-[14px] p-4 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={uploadedDoc.confirmed}
                onChange={(e) => onToggleConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-outline-variant text-primary focus:ring-primary"
              />
              <span className="text-sm text-on-surface leading-relaxed">
                {p.docConfirmCheckbox}
              </span>
            </label>
          </>
        ) : (
          <div className="bg-surface-low border border-outline-variant rounded-[16px] p-6 flex flex-col gap-2">
            <h2 className="text-[15px] font-semibold text-on-surface">
              {p.docWaitingTitle}
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {formatStr(p.docWaitingSubTpl, { hint: activeScheme.documentHint })}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline-variant">
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="px-5 py-2.5 rounded-[10px] bg-surface-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
          >
            {p.docBackWorkspace}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer ks-focus"
          >
            <span>{t.docConfirmBtn}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </main>
  );
}
