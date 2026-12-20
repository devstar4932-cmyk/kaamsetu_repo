import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { voiceAsk } from '../api/client';
import type { MobileLanguage, MobileScheme } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import type { MobileGatedFeature } from '../data/monetization';

interface VoiceScreenProps {
  activeScheme: MobileScheme;
  language: MobileLanguage;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  strings: MobileStrings;
}

export function VoiceScreen({
  activeScheme,
  language,
  onCheckFeatureAccess,
  onRecordUsage,
  strings,
}: VoiceScreenProps) {
  const [question, setQuestion] = useState('');
  const [transcript, setTranscript] = useState(
    `What papers are missing for ${activeScheme.shortName}, and is my bank link ready?`
  );
  const [answer, setAnswer] = useState(
    `Tap a quick question or ask in ${language.label} to get spoken-friendly guidance from the Spring Boot KaamSetu backend.`
  );
  const [answerSource, setAnswerSource] = useState<string | null>(null);
  const [followUps, setFollowUps] = useState<string[]>([
    `What papers are needed for ${activeScheme.shortName}?`,
    'How do I check if my bank is Aadhaar-seeded for DBT?',
  ]);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset prompts cleanly when scheme or language switches
  useEffect(() => {
    Speech.stop();
    setSpeaking(false);
    setError(null);
    setAnswerSource(null);
    setTranscript(`What papers are needed for ${activeScheme.shortName}?`);
    setAnswer(
      `Tap a quick question or ask in ${language.label} for ${activeScheme.name}.`
    );
    setFollowUps([
      `What papers are needed for ${activeScheme.shortName}?`,
      `What is the official portal for ${activeScheme.shortName}?`,
    ]);
  }, [activeScheme.id, language.code]);

  const ask = async (qText: string) => {
    const clean = qText.trim();
    if (!clean || loading) return;
    if (!onCheckFeatureAccess('voice_query')) {
      return;
    }

    setError(null);
    setTranscript(clean);
    setLoading(true);
    try {
      const checklistSummary = activeScheme.checklist
        .map((c) => `${c.title}: ${c.status}`)
        .join('; ');
      const res = await voiceAsk({
        question: clean,
        languageName: language.label,
        schemeName: activeScheme.name,
        schemePortal: activeScheme.portalLabel,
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
      setError(err instanceof Error ? err.message : 'Unable to reach Spring Boot backend.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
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
    return {
      bg: COLORS.warningContainer,
      fg: COLORS.onWarningContainer,
      label: strings.voice.statusConfirm,
    };
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Mic CTA Hero */}
      <View style={styles.micCard}>
        <TouchableOpacity
          style={styles.micCircle}
          activeOpacity={0.85}
          onPress={() => void ask(question.trim() || followUps[0])}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.onPrimary} size="large" />
          ) : (
            <Ionicons name="mic" size={38} color={COLORS.onPrimary} />
          )}
        </TouchableOpacity>
        <Text style={styles.micTitle}>
          {strings.voice.tapMicPrefix} {language.native}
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
            {strings.voice.answerHeading} ({activeScheme.shortName})
          </Text>
          <TouchableOpacity style={styles.listenBtn} onPress={toggleSpeak}>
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

        <View style={styles.statusList}>
          {activeScheme.checklist.map((item) => {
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
  micTitle: { fontSize: 18, fontWeight: '700', color: COLORS.onSurface },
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
