import { useState, useRef, useEffect } from 'react';
import { Mic, Volume2, Square, Send, Loader2, AlertTriangle, Radio, Lock } from 'lucide-react';
import { detectSensitiveNumbers } from '../data/schemes';
import { apiUrl } from '../utils/apiBase';
import { formatStr, getLanguageOption, getPageStrings, getStrings } from '../data/languages';
import { speakText, stopSpeaking } from '../utils/speech';
import {
  isMediaRecorderSupported,
  startAudioRecording,
  transcribeAudioBlob,
  type ActiveAudioRecording,
} from '../utils/audioRecorder';
import { connectLiveVoiceSession, type LiveVoiceHandle } from '../utils/liveVoiceClient';
import type { AppView, ChecklistEvaluatedItem, SchemeDefinition } from '../types';
import { StatusBadge } from './StatusBadge';

import type { GatedFeature } from '../utils/monetization';

interface VoiceAssistantViewProps {
  language: string;
  activeScheme: SchemeDefinition;
  evaluatedChecklist: ChecklistEvaluatedItem[];
  voiceQueriesUsed: number;
  freeVoiceQueryLimit: number;
  isPaidSubscriber: boolean;
  gateLiveVoice: boolean;
  canUseLiveVoice?: boolean;
  canUseUnlimitedVoice?: boolean;
  liveVoiceRequiredPlan?: 'plus' | 'csc_partner';
  onNavigate: (view: AppView) => void;
  onCheckFeatureAccess: (feature: GatedFeature) => boolean;
  onRecordUsage: (feature: 'voice_query') => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function VoiceAssistantView({
  language,
  activeScheme,
  evaluatedChecklist,
  voiceQueriesUsed,
  freeVoiceQueryLimit,
  isPaidSubscriber,
  gateLiveVoice,
  canUseLiveVoice,
  canUseUnlimitedVoice,
  liveVoiceRequiredPlan,
  onNavigate,
  onCheckFeatureAccess,
  onRecordUsage,
}: VoiceAssistantViewProps) {
  const isHi = language === 'hi';
  const t = getStrings(language);
  const p = getPageStrings(language);
  const langOpt = getLanguageOption(language);
  const remainingFreeVoice = Math.max(0, freeVoiceQueryLimit - voiceQueriesUsed);
  const liveVoiceLocked =
    canUseLiveVoice !== undefined ? !canUseLiveVoice : gateLiveVoice && !isPaidSubscriber;
  const hasUnlimitedVoice = canUseUnlimitedVoice ?? isPaidSubscriber;
  const liveVoicePlanLabel = liveVoiceRequiredPlan === 'csc_partner' ? 'CSC Partner' : 'Plus';

  const [voiceMode, setVoiceMode] = useState<'record' | 'live'>('record');
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [hasCustomConversation, setHasCustomConversation] = useState(false);
  const [transcript, setTranscript] = useState(() =>
    formatStr(p.voiceDefaultTranscriptTpl, { scheme: activeScheme.shortName })
  );
  const [answer, setAnswer] = useState(() =>
    formatStr(p.voiceDefaultAnswerTpl, { scheme: activeScheme.name, lang: langOpt.label })
  );
  const [followUps, setFollowUps] = useState<string[]>([p.voiceQuick1, p.voiceQuick2, p.voiceQuick3]);
  const [typedInput, setTypedInput] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [privacyWarning, setPrivacyWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!hasCustomConversation) {
      setTranscript(formatStr(p.voiceDefaultTranscriptTpl, { scheme: activeScheme.shortName }));
      setAnswer(formatStr(p.voiceDefaultAnswerTpl, { scheme: activeScheme.name, lang: langOpt.label }));
      setFollowUps([p.voiceQuick1, p.voiceQuick2, p.voiceQuick3]);
    }
  }, [language, activeScheme.id, activeScheme.name, activeScheme.shortName, langOpt.label, p, hasCustomConversation]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeRecordingRef = useRef<ActiveAudioRecording | null>(null);
  const liveHandleRef = useRef<LiveVoiceHandle | null>(null);
  const liveConnectAttemptRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordingSeconds(0);
  };

  useEffect(() => {
    return () => {
      stopTimer();
      liveConnectAttemptRef.current += 1;
      recognitionRef.current?.stop();
      activeRecordingRef.current?.cancel();
      liveHandleRef.current?.disconnect();
      stopSpeaking();
    };
  }, []);

  const askQuestion = async (questionText: string) => {
    const clean = questionText.trim();
    if (!clean || isThinking) return;

    const pii = detectSensitiveNumbers(clean);
    if (pii) {
      setPrivacyWarning(pii);
      return;
    }

    if (!onCheckFeatureAccess('voice_query')) {
      return;
    }

    setPrivacyWarning(null);
    setVoiceNotice(null);
    setHasCustomConversation(true);
    setTranscript(clean);
    setIsThinking(true);

    try {
      const checklistSummary = evaluatedChecklist
        .map((c) => `${c.title}: ${c.status}`)
        .join('; ');

      const res = await fetch(apiUrl('/api/voice-ask'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          languageName: langOpt.label,
          schemeName: activeScheme.name,
          schemePortal: activeScheme.portalLabel,
          checklistSummary,
        }),
      });
      const rawText = await res.text();
      let data: {
        answer?: string;
        followUps?: string[];
        privacyWarning?: string | null;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        throw new Error(
          res.ok
            ? 'Received an unexpected response from the backend.'
            : rawText.trim().slice(0, 180) || `Voice service unavailable (${res.status}).`
        );
      }
      if (!res.ok) {
        throw new Error(data.error || `Could not reach voice assistant (${res.status}).`);
      }

      const replyText =
        data.answer || 'Please verify required documents on the official .gov.in portal.';
      setAnswer(replyText);
      if (Array.isArray(data.followUps) && data.followUps.length > 0) {
        setFollowUps(data.followUps);
      }
      if (data.privacyWarning) {
        setPrivacyWarning(data.privacyWarning);
      }
      onRecordUsage('voice_query');
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setIsThinking(false);
    }
  };

  const stopAndTranscribeRecording = async () => {
    const rec = activeRecordingRef.current;
    activeRecordingRef.current = null;
    stopTimer();
    setIsListening(false);
    if (!rec) return;

    setIsTranscribing(true);
    setVoiceNotice(null);
    try {
      const blob = await rec.stop();
      if (blob.size < 400) {
        setVoiceNotice('Recording was too short. Tap the mic, speak your question, and tap again to send.');
        return;
      }
      const { transcript: spokenText, privacyWarning: warn } = await transcribeAudioBlob(
        blob,
        langOpt.label
      );
      if (warn) setPrivacyWarning(warn);
      if (spokenText.trim()) {
        await askQuestion(spokenText);
      } else {
        setVoiceNotice('Could not hear clearly. Please try again or type your question below.');
      }
    } catch (err) {
      setVoiceNotice(
        err instanceof Error
          ? err.message
          : 'Could not transcribe audio. You can type your question below instead.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const startWebSpeechFallback = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Ctor) {
      setVoiceNotice(
        'Microphone recording is not available in this browser. Type your question below or tap a quick question.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = langOpt.bcp47;
      rec.continuous = false;
      rec.interimResults = false;

      rec.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript || '';
        if (spoken.trim()) {
          void askQuestion(spoken);
        }
      };

      rec.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed') {
          setVoiceNotice('Microphone permission was blocked. You can type your question below instead.');
        } else {
          setVoiceNotice('Could not hear clearly. Please try again or type your question.');
        }
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setVoiceNotice('Could not start microphone. Type your question below instead.');
    }
  };

  const toggleLiveVoice = async () => {
    if (liveConnected || liveConnecting) {
      liveConnectAttemptRef.current += 1;
      liveHandleRef.current?.disconnect();
      liveHandleRef.current = null;
      setLiveConnected(false);
      setLiveConnecting(false);
      return;
    }

    if (!onCheckFeatureAccess('live_voice')) {
      return;
    }

    stopSpeaking();
    setIsSpeaking(false);
    setVoiceNotice(null);
    setLiveConnecting(true);
    const attemptId = ++liveConnectAttemptRef.current;

    try {
      const checklistSummary = evaluatedChecklist
        .map((c) => `${c.title}: ${c.status}`)
        .join('; ');
      let liveInBuf = '';
      let liveOutBuf = '';

      const handle = await connectLiveVoiceSession(
        {
          schemeName: activeScheme.name,
          schemePortal: activeScheme.portalLabel,
          languageName: langOpt.label,
          checklistSummary,
        },
        {
          onReady: () => {
            if (liveConnectAttemptRef.current !== attemptId) return;
            setHasCustomConversation(true);
            setLiveConnecting(false);
            setLiveConnected(true);
            setAnswer(`Live Voice connected in ${langOpt.label}. Speak naturally anytime.`);
          },
          onInputTranscript: (chunk) => {
            if (liveConnectAttemptRef.current !== attemptId) return;
            setHasCustomConversation(true);
            liveInBuf = `${liveInBuf} ${chunk}`.trim();
            setTranscript(liveInBuf);
          },
          onOutputTranscript: (chunk) => {
            if (liveConnectAttemptRef.current !== attemptId) return;
            setHasCustomConversation(true);
            liveOutBuf = `${liveOutBuf} ${chunk}`.trim();
            setAnswer(liveOutBuf);
          },
          onError: (msg) => {
            if (liveConnectAttemptRef.current !== attemptId) return;
            setVoiceNotice(msg);
          },
          onClose: () => {
            if (liveConnectAttemptRef.current !== attemptId) return;
            liveHandleRef.current = null;
            setLiveConnected(false);
            setLiveConnecting(false);
          },
        }
      );
      if (liveConnectAttemptRef.current !== attemptId) {
        handle.disconnect();
        return;
      }
      liveHandleRef.current = handle;
    } catch (err) {
      if (liveConnectAttemptRef.current !== attemptId) return;
      setLiveConnecting(false);
      setLiveConnected(false);
      const rawErr = err instanceof Error ? err.message : '';
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceNotice(
          'Microphone permission was denied. Allow microphone access in browser settings or use Record & Ask.'
        );
      } else {
        setVoiceNotice(rawErr || 'Could not start Live Voice session. Try Record & Ask mode.');
      }
    }
  };

  const toggleMic = async () => {
    if (voiceMode === 'live') {
      await toggleLiveVoice();
      return;
    }
    if (isTranscribing || isThinking) return;

    if (isListening) {
      if (activeRecordingRef.current) {
        await stopAndTranscribeRecording();
      } else {
        recognitionRef.current?.stop();
        setIsListening(false);
      }
      return;
    }

    stopSpeaking();
    setIsSpeaking(false);
    setVoiceNotice(null);

    if (isMediaRecorderSupported()) {
      try {
        const rec = await startAudioRecording();
        activeRecordingRef.current = rec;
        setIsListening(true);
        setRecordingSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((prev) => {
            if (prev + 1 >= 20) {
              void stopAndTranscribeRecording();
              return 20;
            }
            return prev + 1;
          });
        }, 1000);
        return;
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setVoiceNotice(
            'Microphone permission was denied. Allow microphone access or type your question below.'
          );
          return;
        }
        // Fall back to browser SpeechRecognition if MediaRecorder fails
      }
    }

    startWebSpeechFallback();
  };

  const handleListenToggle = () => {
    if (isSpeaking || isAudioLoading) {
      stopSpeaking();
      setIsSpeaking(false);
      setIsAudioLoading(false);
      return;
    }
    const started = speakText(
      answer,
      language,
      () => {
        setIsSpeaking(false);
        setIsAudioLoading(false);
      },
      (loading) => setIsAudioLoading(loading)
    );
    setIsSpeaking(started);
  };

  const formattedTime = `0:${String(recordingSeconds).padStart(2, '0')}`;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Mic & Prompts (5 cols) */}
      <section className="lg:col-span-5 bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col items-center text-center gap-5">
        <div
          role="group"
          aria-label="Voice mode"
          className="inline-flex items-center bg-surface-low rounded-full p-0.5 border border-outline-variant"
        >
          <button
            type="button"
            onClick={() => {
              if (liveConnected || liveConnecting) {
                liveConnectAttemptRef.current += 1;
                liveHandleRef.current?.disconnect();
                liveHandleRef.current = null;
                setLiveConnected(false);
                setLiveConnecting(false);
              }
              setVoiceMode('record');
            }}
            className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              voiceMode === 'record'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {p.voiceRecordAsk}
          </button>
          <button
            type="button"
            onClick={() => setVoiceMode('live')}
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              voiceMode === 'live'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {liveVoiceLocked ? (
              <Lock className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Radio className="w-3 h-3" aria-hidden="true" />
            )}
            <span>{p.voiceLiveVoice}</span>
            {liveVoiceLocked && (
              <span
                className={`ml-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-[6px] ${
                  voiceMode === 'live'
                    ? 'bg-white/20 text-on-primary'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {liveVoicePlanLabel}
              </span>
            )}
          </button>
        </div>

        {/* Clear free quota status so citizens always see their included free voice questions */}
        <div className="w-full flex items-center justify-center">
          {hasUnlimitedVoice ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] bg-success-container text-on-success-container text-[11px] font-semibold">
              {isHi
                ? 'असीमित वॉइस सहायता सक्रिय'
                : 'Unlimited voice & chat help active'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] bg-surface-low border border-outline-variant text-on-surface-variant text-[11px] font-semibold">
              {isHi
                ? `मुफ़्त प्लान: इस महीने ${remainingFreeVoice} / ${freeVoiceQueryLimit} वॉइस प्रश्न शेष (रिकॉर्ड करके पूछें)`
                : `Free plan: ${remainingFreeVoice} of ${freeVoiceQueryLimit} voice & chat questions left (Record & Ask)`}
            </span>
          )}
        </div>

        {voiceMode === 'live' && liveVoiceLocked && (
          <div className="w-full bg-warning-container/60 border border-warning/60 rounded-[14px] p-3.5 text-left flex flex-col gap-2">
            <p className="text-xs font-medium text-on-warning-container leading-relaxed">
              {isHi
                ? `हैंड्स-फ़्री लाइव वॉइस कॉल ${liveVoicePlanLabel} की सुविधा है। आपके पास अभी भी "${p.voiceRecordAsk}" में ${remainingFreeVoice} मुफ़्त वॉइस प्रश्न शेष हैं!`
                : `Hands-free Live Voice streaming requires ${liveVoicePlanLabel}. You still have ${remainingFreeVoice} of ${freeVoiceQueryLimit} free voice & chat questions left in "${p.voiceRecordAsk}"!`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setVoiceMode('record')}
                className="px-3 py-1.5 rounded-[8px] bg-primary text-on-primary text-[11px] font-semibold hover:bg-primary-container cursor-pointer"
              >
                {isHi ? 'रिकॉर्ड करके पूछें (मुफ़्त)' : 'Use Record & Ask (Free)'}
              </button>
              <button
                type="button"
                onClick={() => onCheckFeatureAccess('live_voice')}
                className="px-3 py-1.5 rounded-[8px] bg-surface-lowest border border-outline-variant text-on-surface text-[11px] font-semibold hover:bg-surface-low cursor-pointer"
              >
                {isHi ? `${liveVoicePlanLabel} प्लान देखें` : `Upgrade to ${liveVoicePlanLabel}`}
              </button>
            </div>
          </div>
        )}

        <div className="relative flex items-center justify-center">
          {(isListening || liveConnected) && (
            <span
              className="absolute w-32 h-32 rounded-full bg-secondary/25 voice-ring-active pointer-events-none"
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={() => void toggleMic()}
            disabled={isTranscribing || isThinking}
            aria-label={
              voiceMode === 'live'
                ? liveConnected
                  ? 'End live voice call'
                  : 'Start live voice conversation'
                : isListening
                  ? 'Stop recording and ask'
                  : 'Click to record your voice question'
            }
            className={`relative w-28 h-28 rounded-full flex items-center justify-center transition-colors cursor-pointer ks-focus disabled:opacity-70 ${
              isListening || liveConnected
                ? 'bg-secondary text-on-secondary'
                : 'bg-primary text-on-primary hover:bg-primary-container'
            }`}
          >
            {isTranscribing || liveConnecting ? (
              <Loader2 className="w-10 h-10 animate-spin" aria-hidden="true" />
            ) : isListening || liveConnected ? (
              <Square className="w-9 h-9 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="w-10 h-10" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[22px] font-semibold text-on-surface">
            {liveConnecting
              ? p.voiceConnecting
              : liveConnected
                ? formatStr(p.voiceLiveActiveTpl, { lang: langOpt.label })
                : isTranscribing
                  ? formatStr(p.voiceTranscribingTpl, { lang: langOpt.label })
                  : isListening
                    ? formatStr(p.voiceRecordingTpl, { time: formattedTime })
                    : voiceMode === 'live'
                      ? p.voiceStartLive
                      : t.voiceHeading}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t.voiceSub}
          </p>
        </div>

        {/* Typed fallback */}
        <form
          className="w-full flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (typedInput.trim()) {
              const q = typedInput;
              setTypedInput('');
              void askQuestion(q);
            }
          }}
        >
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder={formatStr(p.voiceTypePlaceholderTpl, { lang: langOpt.label })}
            aria-label={formatStr(p.voiceTypePlaceholderTpl, { lang: langOpt.label })}
            className="flex-1 min-w-0 px-3 py-2 rounded-[10px] bg-surface-low border border-outline-variant text-xs text-on-surface placeholder:text-on-surface-variant focus:bg-surface-lowest focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={isThinking || isTranscribing || !typedInput.trim()}
            aria-label={p.sendLabel}
            className="w-9 h-9 rounded-[10px] bg-primary text-on-primary flex items-center justify-center hover:bg-primary-container disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <div className="w-full bg-surface-low border border-outline-variant rounded-[14px] p-4 text-left flex flex-col gap-1">
          <span className="text-xs font-semibold text-primary">{p.voiceYouAsked}</span>
          <p className="text-sm text-on-surface leading-relaxed">&ldquo;{transcript}&rdquo;</p>
        </div>

        <div className="w-full flex flex-col gap-2 text-left">
          <span className="text-xs font-semibold text-on-surface">
            {p.voiceCommonTitle}
          </span>
          {followUps.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void askQuestion(q)}
              className="w-full text-left px-3.5 py-2.5 rounded-[10px] bg-surface-low border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer ks-focus"
            >
              &ldquo;{q}&rdquo;
            </button>
          ))}
        </div>
      </section>

      {/* Right Column: Spoken Answer & Status Cards (7 cols) */}
      <section className="lg:col-span-7 bg-surface-lowest border border-outline-variant rounded-[20px] p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline-variant">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-primary">
              {activeScheme.name} · {activeScheme.stateLabel}
            </span>
            <h2 className="font-headline text-[22px] font-semibold text-on-surface">
              {p.voiceAnswerTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleListenToggle}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors shrink-0 cursor-pointer ks-focus"
          >
            {isAudioLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>{p.voicePreparingAudio}</span>
              </>
            ) : isSpeaking ? (
              <>
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{p.stopLabel}</span>
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <span>{t.listenAnswer}</span>
              </>
            )}
          </button>
        </div>

        {privacyWarning && (
          <div className="bg-warning-container/60 border border-warning rounded-[12px] p-3 text-xs font-medium text-on-warning-container flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{privacyWarning}</span>
          </div>
        )}

        {voiceNotice && (
          <div className="bg-error-container/50 border border-error/40 rounded-[12px] p-3 text-xs font-medium text-on-error-container">
            {voiceNotice}
          </div>
        )}

        {isThinking || isTranscribing ? (
          <div className="flex items-center gap-2.5 text-sm text-on-surface-variant py-2">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>
              {isTranscribing
                ? formatStr(p.voiceTranscribingTpl, { lang: langOpt.label })
                : formatStr(p.wsCheckingInTpl, { lang: langOpt.label })}
            </span>
          </div>
        ) : (
          <p className="text-[16px] text-on-surface leading-relaxed">{answer}</p>
        )}

        {/* Paper Status Cards synced with active session */}
        <div className="grid grid-cols-1 gap-2.5">
          {evaluatedChecklist.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-[14px] bg-surface-low border border-outline-variant flex items-center justify-between gap-3"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-[15px] font-semibold text-on-surface leading-snug">
                  {item.title}
                </span>
                <span className="text-xs font-medium text-on-surface-variant leading-relaxed">
                  {item.detail}
                </span>
              </div>
              <StatusBadge status={item.status} language={language} compact />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-outline-variant">
          <button
            type="button"
            onClick={() => onNavigate('document')}
            className="px-5 py-2.5 rounded-[10px] bg-surface-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-low transition-colors cursor-pointer ks-focus"
          >
            {p.voiceUploadPhoto}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="px-5 py-2.5 rounded-[10px] bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors cursor-pointer ks-focus"
          >
            {p.voiceOpenReport}
          </button>
        </div>
      </section>
    </main>
  );
}
