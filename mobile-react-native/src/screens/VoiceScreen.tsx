import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import {
  mintVoiceToken,
  resolveMobileWsUrl,
  synthesizeSpeech,
  transcribeAudio,
  voiceAsk,
} from '../api/client';
import {
  detectMobileSensitiveNumbers,
  type MobileChecklistEvaluatedItem,
  type MobileLanguage,
  type MobileScheme,
} from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import type { MobileGatedFeature } from '../data/monetization';

interface VoiceScreenProps {
  schemes: MobileScheme[];
  activeScheme: MobileScheme;
  evaluatedChecklist: MobileChecklistEvaluatedItem[];
  hasExplicitScheme: boolean;
  sessionVersion: number;
  language: MobileLanguage;
  canUseLiveVoice: boolean;
  onSelectVoiceScheme: (schemeId: string) => void;
  onClearSession: () => void;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  strings: MobileStrings;
}

export function VoiceScreen({
  schemes,
  activeScheme,
  evaluatedChecklist,
  hasExplicitScheme,
  sessionVersion,
  language,
  canUseLiveVoice,
  onSelectVoiceScheme,
  onClearSession,
  onCheckFeatureAccess,
  onRecordUsage,
  strings,
}: VoiceScreenProps) {
  const isGeneralMode = !hasExplicitScheme;
  const getDefaultTranscript = (general: boolean) =>
    general
      ? 'Which Central or State government schemes fit my profile, and what documents are needed?'
      : `What papers are missing for ${activeScheme.shortName}, and is my bank link ready?`;
  const getDefaultAnswer = (general: boolean) =>
    general
      ? `Tap the mic or type your state, age, occupation, or question in ${language.label} — KaamSetu searches across all Central and State schemes instead of locking to a single scheme.`
      : `Tap the mic to speak in ${language.label} for ${activeScheme.name}.`;
  const getDefaultFollowUps = (general: boolean) =>
    general
      ? [
          'Which Central & State schemes fit a graduate or job seeker in my state?',
          'How do I check if my bank is Aadhaar-seeded for DBT?',
        ]
      : [
          `What papers are needed for ${activeScheme.shortName}?`,
          `What is the official portal for ${activeScheme.shortName}?`,
        ];

  const [voiceMode, setVoiceMode] = useState<'record' | 'live'>('record');
  const [question, setQuestion] = useState('');
  const [hasCustomConversation, setHasCustomConversation] = useState(false);
  const [transcript, setTranscript] = useState(() => getDefaultTranscript(isGeneralMode));
  const [answer, setAnswer] = useState(() => getDefaultAnswer(isGeneralMode));
  const [answerSource, setAnswerSource] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<string[]>(() => getDefaultFollowUps(isGeneralMode));
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const soundRef = useRef<Audio.Sound | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const lastSessionVersionRef = useRef<number>(sessionVersion);

  const stopPlayback = async () => {
    Speech.stop();
    if (soundRef.current) {
      try {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
      } catch {
        // Ignore sound cleanup errors
      }
      soundRef.current = null;
    }
    setSpeaking(false);
  };

  const closeLiveSocket = () => {
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'Client disconnected');
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }
    setLiveConnected(false);
    setLiveConnecting(false);
  };

  const resetLocalState = (forceGeneral: boolean) => {
    void stopPlayback();
    closeLiveSocket();
    if (recordingRef.current) {
      void recordingRef.current.stopAndUnloadAsync().catch(() => {});
      recordingRef.current = null;
      setRecording(null);
    }
    setQuestion('');
    setError(null);
    setAnswerSource(null);
    setHasCustomConversation(false);
    setTranscript(getDefaultTranscript(forceGeneral));
    setAnswer(getDefaultAnswer(forceGeneral));
    setFollowUps(getDefaultFollowUps(forceGeneral));
  };

  useEffect(() => {
    return () => {
      void stopPlayback();
      closeLiveSocket();
      if (recordingRef.current) {
        void recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (sessionVersion !== lastSessionVersionRef.current) {
      lastSessionVersionRef.current = sessionVersion;
      resetLocalState(isGeneralMode);
    }
  }, [sessionVersion, isGeneralMode]);

  useEffect(() => {
    if (!hasCustomConversation) {
      setTranscript(getDefaultTranscript(isGeneralMode));
      setAnswer(getDefaultAnswer(isGeneralMode));
      setFollowUps(getDefaultFollowUps(isGeneralMode));
    }
  }, [isGeneralMode, activeScheme.id, language.code, hasCustomConversation]);

  const ask = async (qText: string) => {
    const clean = qText.trim();
    if (!clean || loading) return;

    const pii = detectMobileSensitiveNumbers(clean);
    if (pii) {
      setError(pii);
      return;
    }

    if (voiceMode === 'live' && liveConnected && wsRef.current?.readyState === WebSocket.OPEN) {
      setHasCustomConversation(true);
      setTranscript(clean);
      setError(null);
      wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
      return;
    }

    if (!onCheckFeatureAccess('voice_query')) {
      return;
    }

    setError(null);
    setHasCustomConversation(true);
    setTranscript(clean);
    setLoading(true);
    try {
      const checklistSummary = isGeneralMode
        ? ''
        : evaluatedChecklist.map((c) => `${c.title}: ${c.status}`).join('; ');
      const res = await voiceAsk({
        question: clean,
        languageName: language.label,
        schemeName: isGeneralMode ? 'General Central & State Schemes' : activeScheme.name,
        schemePortal: isGeneralMode ? 'india.gov.in' : activeScheme.portalLabel,
        checklistSummary,
      });
      setAnswer(res.answer);
      setAnswerSource(res.source ?? null);
      if (res.followUps?.length) {
        setFollowUps(res.followUps);
      }
      if (res.privacyWarning) {
        setError(res.privacyWarning);
      }
      onRecordUsage('voice_query');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach KaamSetu backend.');
    } finally {
      setLoading(false);
    }
  };

  const toggleLiveVoice = async () => {
    if (liveConnected || liveConnecting) {
      closeLiveSocket();
      return;
    }
    if (!onCheckFeatureAccess('live_voice')) {
      return;
    }
    await stopPlayback();
    setError(null);
    setLiveConnecting(true);

    try {
      const minted = await mintVoiceToken({
        languageName: language.label,
        schemeName: isGeneralMode ? 'General Central & State Schemes' : activeScheme.name,
        schemePortal: isGeneralMode ? 'india.gov.in' : activeScheme.portalLabel,
      });
      const url = resolveMobileWsUrl(
        `${minted.wsPath || '/ws/live'}?token=${encodeURIComponent(minted.token)}`
      );
      const ws = new WebSocket(url);
      wsRef.current = ws;

      let ready = false;
      let errReported = false;
      let outBuf = '';

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            ready?: boolean;
            text?: string;
            outputTranscript?: string;
            inputTranscript?: string;
            message?: string;
            error?: string;
          };
          if ((msg.ready || msg.type === 'ready') && !ready) {
            ready = true;
            setLiveConnecting(false);
            setLiveConnected(true);
            setAnswer(
              `Live Voice connected in ${language.label}. Send a question below or use Record & Ask to speak by mic.`
            );
          }
          if (msg.error || msg.type === 'error') {
            errReported = true;
            setError(msg.error || msg.message || 'Live Voice error.');
            if (!ready) closeLiveSocket();
            return;
          }
          const inTx = msg.inputTranscript || (msg.type === 'input_transcript' ? msg.text : undefined);
          if (inTx) setTranscript(inTx);
          const outTx =
            msg.outputTranscript || (msg.type === 'output_transcript' ? msg.text : undefined);
          if (outTx) {
            outBuf = `${outBuf} ${outTx}`.trim();
            setAnswer(outBuf);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        if (!errReported) {
          errReported = true;
          setError('Live Voice WebSocket connection failed. Use Record & Ask mode.');
        }
        closeLiveSocket();
      };

      ws.onclose = (ev) => {
        if (!errReported && (!ready || (ev.code !== 1000 && ev.code !== 1005))) {
          setError(
            ev.reason ||
              `Live Voice closed unexpectedly (code ${ev.code || 1006}). Try Record & Ask.`
          );
        }
        closeLiveSocket();
      };
    } catch (err) {
      closeLiveSocket();
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start Live Voice session. Try Record & Ask.'
      );
    }
  };

  const handleMicPress = async () => {
    if (voiceMode === 'live') {
      await toggleLiveVoice();
      return;
    }
    if (loading || transcribing) return;

    if (recording) {
      setRecording(null);
      recordingRef.current = null;
      setTranscribing(true);
      setError(null);
      try {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        if (!uri) {
          setError('No audio file recorded. Tap the mic and speak clearly.');
          return;
        }
        const audioBase64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const mimeType = uri.endsWith('.m4a') || uri.endsWith('.mp4') ? 'audio/mp4' : 'audio/webm';
        const tx = await transcribeAudio({
          audioBase64,
          mimeType,
          languageName: language.label,
        });
        if (tx.privacyWarning) {
          setError(tx.privacyWarning);
        }
        if (tx.transcript?.trim()) {
          await ask(tx.transcript);
        } else {
          setError('Could not hear speech clearly. Please try again or type below.');
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to transcribe audio. Type your question below.'
        );
      } finally {
        setTranscribing(false);
      }
      return;
    }

    try {
      await stopPlayback();
      setError(null);
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        setError('Microphone permission denied. Allow mic access in device Settings or type below.');
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording: created } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = created;
      setRecording(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone capture unavailable. You can type your question below.'
      );
    }
  };

  const toggleSpeak = async () => {
    if (speaking) {
      await stopPlayback();
      return;
    }
    setSpeaking(true);
    try {
      const tts = await synthesizeSpeech({ text: answer, language: language.bcp47 });
      if (tts.audioBase64 && FileSystem.cacheDirectory) {
        const outUri = `${FileSystem.cacheDirectory}kaamsetu_tts_${Date.now()}.wav`;
        await FileSystem.writeAsStringAsync(outUri, tts.audioBase64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
        });
        const { sound } = await Audio.Sound.createAsync(
          { uri: outUri },
          { shouldPlay: true },
          (status) => {
            if (status.isLoaded && status.didJustFinish) {
              void stopPlayback();
            }
          }
        );
        soundRef.current = sound;
        return;
      }
    } catch {
      // Fallback to native Speech API if offline or TTS unavailable
    }

    Speech.speak(answer, {
      language: language.bcp47,
      rate: 0.94,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const badgeColors = (status: string) => {
    if (status === 'ready') {
      return {
        bg: COLORS.successContainer,
        fg: COLORS.onSuccessContainer,
        label: strings.voice.statusReady,
      };
    }
    if (status === 'missing') {
      return {
        bg: COLORS.errorContainer,
        fg: COLORS.onErrorContainer,
        label: strings.voice.statusMissing,
      };
    }
    if (status === 'not_checked') {
      return {
        bg: COLORS.surfaceContainer,
        fg: COLORS.onSurfaceVariant,
        label: strings.voice.statusNotChecked,
      };
    }
    return {
      bg: COLORS.warningContainer,
      fg: COLORS.onWarningContainer,
      label: strings.voice.statusConfirm,
    };
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Mode Toggle + Clear Session */}
      <View style={styles.topControlsRow}>
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeChip, voiceMode === 'record' && styles.modeChipActive]}
            onPress={() => {
              closeLiveSocket();
              setVoiceMode('record');
            }}
          >
            <Text style={[styles.modeChipText, voiceMode === 'record' && styles.modeChipTextActive]}>
              Record &amp; Ask
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeChip, voiceMode === 'live' && styles.modeChipActive]}
            onPress={() => setVoiceMode('live')}
          >
            <Ionicons
              name={canUseLiveVoice ? 'radio-outline' : 'lock-closed-outline'}
              size={13}
              color={voiceMode === 'live' ? COLORS.onPrimary : COLORS.onSurfaceVariant}
            />
            <Text style={[styles.modeChipText, voiceMode === 'live' && styles.modeChipTextActive]}>
              Live Voice
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.clearBtn}
          onPress={() => {
            resetLocalState(true);
            onClearSession();
          }}
        >
          <Ionicons name="refresh-outline" size={14} color={COLORS.primary} />
          <Text style={styles.clearBtnText}>{strings.home.clearBtn}</Text>
        </TouchableOpacity>
      </View>

      {/* Scheme Scope Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scopeRow}>
        <TouchableOpacity
          style={[styles.scopeChip, isGeneralMode && styles.scopeChipActive]}
          onPress={() => {
            closeLiveSocket();
            setHasCustomConversation(false);
            onSelectVoiceScheme('general');
          }}
        >
          <Text style={[styles.scopeChipText, isGeneralMode && styles.scopeChipTextActive]}>
            All Schemes (General)
          </Text>
        </TouchableOpacity>
        {schemes.slice(0, 8).map((s) => {
          const active = !isGeneralMode && s.id === activeScheme.id;
          return (
            <TouchableOpacity
              key={s.id}
              style={[styles.scopeChip, active && styles.scopeChipActive]}
              onPress={() => {
                closeLiveSocket();
                setHasCustomConversation(false);
                onSelectVoiceScheme(s.id);
              }}
            >
              <Text style={[styles.scopeChipText, active && styles.scopeChipTextActive]}>
                {s.shortName}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Mic CTA Hero */}
      <View style={styles.micCard}>
        <TouchableOpacity
          style={[
            styles.micCircle,
            (Boolean(recording) || liveConnected) && styles.micCircleActive,
          ]}
          activeOpacity={0.85}
          onPress={() => void handleMicPress()}
        >
          {loading || transcribing || liveConnecting ? (
            <ActivityIndicator color={COLORS.onPrimary} size="large" />
          ) : recording || liveConnected ? (
            <Ionicons name="stop" size={34} color={COLORS.onPrimary} />
          ) : (
            <Ionicons name="mic" size={38} color={COLORS.onPrimary} />
          )}
        </TouchableOpacity>
        <Text style={styles.micTitle}>
          {recording
            ? 'Listening... Tap to stop & ask'
            : transcribing
              ? `Transcribing in ${language.native}...`
              : liveConnected
                ? `Live Voice Connected (${language.native})`
                : `${strings.voice.tapMicPrefix} ${language.native}`}
        </Text>
        <Text style={styles.micSub}>{strings.voice.micSub}</Text>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={question}
            onChangeText={setQuestion}
            placeholder={`${strings.voice.askPlaceholderPrefix} (${language.native})...`}
            placeholderTextColor={COLORS.onSurfaceVariant}
            onSubmitEditing={() => {
              const q = question;
              setQuestion('');
              void ask(q);
            }}
          />
          <TouchableOpacity
            style={styles.sendBtn}
            onPress={() => {
              const q = question;
              setQuestion('');
              void ask(q);
            }}
          >
            <Ionicons name="send" size={16} color={COLORS.onPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Transcript */}
      <View style={styles.transcriptBox}>
        <Text style={styles.eyebrow}>{strings.voice.youAsked}</Text>
        <Text style={styles.transcriptText}>&ldquo;{transcript}&rdquo;</Text>
      </View>

      {/* Spoken Answer + Listen */}
      <View style={styles.answerCard}>
        <View style={styles.rowBetween}>
          <Text style={styles.answerHeading}>
            {strings.voice.answerHeading} ({isGeneralMode ? 'All Schemes' : activeScheme.shortName})
          </Text>
          <TouchableOpacity style={styles.listenBtn} onPress={() => void toggleSpeak()}>
            <Ionicons name={speaking ? 'stop' : 'volume-high'} size={15} color={COLORS.onPrimary} />
            <Text style={styles.listenText}>
              {speaking ? strings.voice.stop : strings.voice.listen}
            </Text>
          </TouchableOpacity>
        </View>
        {answerSource === 'vector-db' && (
          <View style={styles.vectorPill}>
            <Ionicons name="flash-outline" size={13} color={COLORS.primary} />
            <Text style={styles.vectorPillText}>{strings.voice.vectorZeroToken}</Text>
          </View>
        )}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Text style={styles.answerBody}>{answer}</Text>

        {isGeneralMode ? (
          <View style={styles.statusRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>General Scheme Discovery Mode</Text>
              <Text style={styles.statusDetail}>
                Covers all Central &amp; State schemes. Tap a scheme above anytime to see its evaluated paper checklist.
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.statusList}>
            {evaluatedChecklist.map((item) => {
              const c = badgeColors(item.status);
              return (
                <View key={item.id} style={styles.statusRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.statusTitle}>{item.title}</Text>
                    <Text style={styles.statusDetail}>{item.detail}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: c.bg }]}>
                    <Text style={[styles.badgeText, { color: c.fg }]}>{c.label}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Quick Chips */}
      <View style={styles.chipsWrap}>
        <Text style={styles.chipsLabel}>{strings.voice.quickQuestions}</Text>
        {followUps.map((q) => (
          <TouchableOpacity key={q} style={styles.chip} onPress={() => void ask(q)}>
            <Text style={styles.chipText}>&ldquo;{q}&rdquo;</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 14, paddingBottom: 28 },
  topControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  clearBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  scopeRow: { flexDirection: 'row', gap: 6, paddingBottom: 2 },
  scopeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  scopeChipActive: {
    backgroundColor: COLORS.primaryTint,
    borderColor: COLORS.primary,
  },
  scopeChipText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  scopeChipTextActive: { color: COLORS.primary, fontWeight: '700' },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 3,
    gap: 4,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  modeChipActive: { backgroundColor: COLORS.primary },
  modeChipText: { fontSize: 12, fontWeight: '700', color: COLORS.onSurfaceVariant },
  modeChipTextActive: { color: COLORS.onPrimary },
  micCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  micCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircleActive: {
    backgroundColor: COLORS.secondary,
  },
  micTitle: { fontSize: 18, fontWeight: '700', color: COLORS.onSurface, textAlign: 'center' },
  micSub: { fontSize: 12, color: COLORS.onSurfaceVariant, textAlign: 'center', lineHeight: 17 },
  inputRow: { flexDirection: 'row', width: '100%', gap: 8, marginTop: 4 },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 13,
    color: COLORS.onSurface,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptBox: {
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 14,
    gap: 4,
  },
  eyebrow: { fontSize: 11, fontWeight: '700', color: COLORS.primary, letterSpacing: 0.6 },
  transcriptText: { fontSize: 14, color: COLORS.onSurface, lineHeight: 20 },
  answerCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  answerHeading: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface, flex: 1 },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  listenText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  vectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  vectorPillText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  errorText: { fontSize: 12, color: COLORS.error, fontWeight: '600' },
  answerBody: { fontSize: 14, lineHeight: 21, color: COLORS.onSurface },
  statusList: { gap: 8, marginTop: 4 },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
    gap: 10,
  },
  statusTitle: { fontSize: 13, fontWeight: '700', color: COLORS.onSurface },
  statusDetail: { fontSize: 11, color: COLORS.onSurfaceVariant, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  badgeText: { fontSize: 11, fontWeight: '700' },
  chipsWrap: { gap: 8 },
  chipsLabel: { fontSize: 12, fontWeight: '700', color: COLORS.onSurface },
  chip: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: COLORS.onSurface },
});
