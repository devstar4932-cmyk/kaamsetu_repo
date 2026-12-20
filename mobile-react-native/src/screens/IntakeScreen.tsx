import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import type { MobileScheme } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import type { MobileTabTarget } from './HomeScreen';

interface IntakeScreenProps {
  activeScheme: MobileScheme;
  answers: Record<string, number>;
  onAnswerChange: (questionId: string, optionIndex: number) => void;
  onNavigateTab: (tab: MobileTabTarget) => void;
  strings: MobileStrings;
}

export function IntakeScreen({
  activeScheme,
  answers,
  onAnswerChange,
  onNavigateTab,
  strings,
}: IntakeScreenProps) {
  const questions = activeScheme.questions;
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    setCurrentIndex(0);
  }, [activeScheme.id]);

  if (!questions || questions.length === 0) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.questionTitle}>{activeScheme.name}</Text>
          <Text style={styles.questionSub}>{activeScheme.summary}</Text>
          <TouchableOpacity style={styles.nextBtn} onPress={() => onNavigateTab('report')}>
            <Text style={styles.nextBtnText}>{strings.intake.generateReport}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  const safeIndex = Math.min(currentIndex, questions.length - 1);
  const q = questions[safeIndex];
  const selectedOption = answers[q.id];
  const progressPct = Math.round(((safeIndex + 1) / questions.length) * 100);
  const questionLabel = strings.intake.questionOfTpl
    .replace('{current}', String(safeIndex + 1))
    .replace('{total}', String(questions.length));

  const handleNext = () => {
    if (safeIndex < questions.length - 1) {
      setCurrentIndex(safeIndex + 1);
    } else {
      onNavigateTab('report');
    }
  };

  const handlePrev = () => {
    if (safeIndex > 0) {
      setCurrentIndex(safeIndex - 1);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Active Question Card */}
      <View style={styles.card}>
        <View style={styles.metaRow}>
          <View style={styles.schemePill}>
            <Text style={styles.schemePillText} numberOfLines={1}>
              {activeScheme.shortName} · {activeScheme.stateLabel}
            </Text>
          </View>
          <Text style={styles.stepCounter}>{questionLabel}</Text>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>

        <Text style={styles.questionTitle}>{q.title}</Text>
        <Text style={styles.questionSub}>{q.subtitle}</Text>

        {/* Option Radio Cards */}
        <View style={styles.optionsList}>
          {q.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            return (
              <TouchableOpacity
                key={`${q.id}_${idx}`}
                style={[styles.optionCard, isSelected && styles.optionCardSelected]}
                activeOpacity={0.8}
                onPress={() => onAnswerChange(q.id, idx)}
              >
                <View style={styles.optionTextCol}>
                  <Text style={styles.optionLabel}>{opt.label}</Text>
                  {opt.hint ? <Text style={styles.optionHint}>{opt.hint}</Text> : null}
                </View>
                <Ionicons
                  name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={isSelected ? COLORS.primary : COLORS.onSurfaceVariant}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Why We Ask */}
        <View style={styles.whyBox}>
          <Ionicons name="help-circle-outline" size={17} color={COLORS.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.whyLabel}>{strings.intake.whyWeAsk}</Text>
            <Text style={styles.whyText}>{q.why}</Text>
          </View>
        </View>

        {/* Footer Buttons */}
        <View style={styles.footerRow}>
          <TouchableOpacity
            style={[styles.prevBtn, safeIndex === 0 && styles.disabledBtn]}
            disabled={safeIndex === 0}
            onPress={handlePrev}
          >
            <Text style={styles.prevBtnText}>{strings.intake.previous}</Text>
          </TouchableOpacity>

          <View style={styles.rightActions}>
            <TouchableOpacity style={styles.skipBtn} onPress={handleNext}>
              <Text style={styles.skipBtnText}>{strings.intake.skip}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.nextBtn} onPress={handleNext}>
              <Text style={styles.nextBtnText}>
                {safeIndex === questions.length - 1
                  ? strings.intake.generateReport
                  : strings.intake.next}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Live Preparation Snapshot Card */}
      <View style={styles.card}>
        <View style={styles.metaRow}>
          <Text style={styles.snapshotHeading}>{strings.intake.snapshotTitle}</Text>
          <View style={styles.schemePill}>
            <Text style={styles.schemePillText}>{strings.intake.inProgress}</Text>
          </View>
        </View>

        <View style={styles.snapshotList}>
          {questions.map((item, idx) => {
            const isCurrent = idx === safeIndex;
            const chosenIdx = answers[item.id];
            const isAnswered = chosenIdx !== undefined && Boolean(item.options[chosenIdx]);
            const answerSummary = isAnswered ? item.options[chosenIdx].label : strings.intake.pending;

            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.snapshotRow,
                  isCurrent
                    ? styles.snapshotRowCurrent
                    : isAnswered
                      ? styles.snapshotRowAnswered
                      : null,
                ]}
                onPress={() => setCurrentIndex(idx)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.snapshotTitle} numberOfLines={1}>
                    {item.shortLabel}
                  </Text>
                  <Text style={styles.snapshotSub} numberOfLines={1}>
                    {answerSummary}
                  </Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    isCurrent
                      ? styles.badgeCurrent
                      : isAnswered
                        ? styles.badgeAnswered
                        : styles.badgePending,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusBadgeText,
                      isCurrent
                        ? { color: COLORS.primary }
                        : isAnswered
                          ? { color: COLORS.onSuccessContainer }
                          : { color: COLORS.onSurfaceVariant },
                    ]}
                  >
                    {isCurrent
                      ? strings.intake.current
                      : isAnswered
                        ? strings.intake.answered
                        : strings.intake.nextBadge}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.uploadHintRow}>
          <Text style={styles.uploadHintText}>{strings.intake.haveDoc}</Text>
          <TouchableOpacity
            style={styles.uploadHintBtn}
            onPress={() => onNavigateTab('document')}
          >
            <Ionicons name="camera-outline" size={14} color={COLORS.primary} />
            <Text style={styles.uploadHintBtnText}>{strings.intake.uploadDocBtn}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 14, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  schemePill: {
    backgroundColor: COLORS.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    flexShrink: 1,
  },
  schemePillText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  stepCounter: { fontSize: 12, fontWeight: '700', color: COLORS.onSurfaceVariant },
  progressTrack: {
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceContainer,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primary,
  },
  questionTitle: { fontSize: 19, fontWeight: '700', color: COLORS.onSurface, lineHeight: 25 },
  questionSub: { fontSize: 13, color: COLORS.onSurfaceVariant, lineHeight: 19 },
  optionsList: { gap: 9 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLowest,
    padding: 14,
  },
  optionCardSelected: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    backgroundColor: COLORS.primaryTint,
  },
  optionTextCol: { flex: 1, gap: 2 },
  optionLabel: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface },
  optionHint: { fontSize: 12, color: COLORS.onSurfaceVariant, lineHeight: 17 },
  whyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.md,
    padding: 12,
  },
  whyLabel: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginBottom: 2 },
  whyText: { fontSize: 12, color: COLORS.onSurfaceVariant, lineHeight: 17 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    gap: 8,
  },
  prevBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLowest,
  },
  disabledBtn: { opacity: 0.4 },
  prevBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  rightActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skipBtn: { paddingHorizontal: 10, paddingVertical: 10 },
  skipBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.onSurfaceVariant },
  nextBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.sm,
  },
  nextBtnText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  snapshotHeading: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
  snapshotList: { gap: 8 },
  snapshotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLowest,
    padding: 11,
  },
  snapshotRowCurrent: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  snapshotRowAnswered: {
    backgroundColor: COLORS.surfaceLow,
  },
  snapshotTitle: { fontSize: 13, fontWeight: '700', color: COLORS.onSurface },
  snapshotSub: { fontSize: 11, color: COLORS.onSurfaceVariant, marginTop: 2 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: RADII.pill },
  badgeCurrent: { backgroundColor: COLORS.primaryTint },
  badgeAnswered: { backgroundColor: COLORS.successContainer },
  badgePending: { backgroundColor: COLORS.surfaceContainer },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  uploadHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    gap: 8,
  },
  uploadHintText: { fontSize: 12, color: COLORS.onSurfaceVariant, flex: 1 },
  uploadHintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  uploadHintBtnText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
});
