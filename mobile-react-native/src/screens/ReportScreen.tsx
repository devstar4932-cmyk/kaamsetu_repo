import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { verifyOfficialRules, type VerifyOfficialResponse } from '../api/client';
import {
  isSafeHttpUrl,
  type MobileChecklistEvaluatedItem,
  type MobileLanguage,
  type MobileScheme,
  type MobileUploadedDoc,
} from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import type { MobileGatedFeature } from '../data/monetization';
import type { MobileTabTarget } from './HomeScreen';

interface ReportScreenProps {
  activeScheme: MobileScheme;
  evaluatedChecklist: MobileChecklistEvaluatedItem[];
  uploadedDoc: MobileUploadedDoc | null;
  language: MobileLanguage;
  onNavigateTab: (tab: MobileTabTarget) => void;
  onStartNewCheck: () => void;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  strings: MobileStrings;
}

export function ReportScreen({
  activeScheme,
  evaluatedChecklist,
  uploadedDoc,
  language,
  onNavigateTab,
  onStartNewCheck,
  onCheckFeatureAccess,
  onRecordUsage,
  strings,
}: ReportScreenProps) {
  const [speaking, setSpeaking] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<VerifyOfficialResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    Speech.stop();
    setSpeaking(false);
    setVerified(null);
    setVerifyError(null);
  }, [activeScheme.id]);

  const readyItems = evaluatedChecklist.filter((c) => c.status === 'ready');
  const confirmItems = evaluatedChecklist.filter((c) => c.status === 'needs_confirmation');
  const missingItems = evaluatedChecklist.filter((c) => c.status === 'missing');
  const notCheckedItems = evaluatedChecklist.filter((c) => c.status === 'not_checked');

  const prioritizedSteps = [
    ...missingItems.map((i) => i.nextStepHint),
    ...confirmItems.map((i) => i.nextStepHint),
    ...notCheckedItems.map((i) => i.nextStepHint),
    `Review official guidelines at ${activeScheme.portalLabel}.`,
  ].slice(0, 4);

  const openSafeUrl = (url: string) => {
    if (isSafeHttpUrl(url)) {
      void Linking.openURL(url);
    }
  };

  const handleShare = async () => {
    if (!onCheckFeatureAccess('print_export')) {
      return;
    }
    const lines = [
      `KaamSetu Readiness Report — ${activeScheme.name}`,
      `Status: ${readyItems.length} / ${evaluatedChecklist.length} items ready`,
      `Official portal: ${activeScheme.portalUrl}`,
      `Verified: ${activeScheme.verifiedDate}`,
      '',
      ...evaluatedChecklist.map(
        (c) => `[${c.status.toUpperCase().replace('_', ' ')}] ${c.title}: ${c.detail}`
      ),
      '',
      `${strings.report.nextStepsTitle}:`,
      ...prioritizedSteps.map((step, idx) => `${idx + 1}. ${step}`),
      '',
      'Independent preparation aid — not a government website.',
    ].join('\n');
    await Share.share({ message: lines, title: `${activeScheme.shortName} Readiness Report` });
  };

  const handleListen = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    const text = `Readiness report for ${activeScheme.name}. ${readyItems.length} of ${evaluatedChecklist.length} items ready, ${confirmItems.length} need confirmation, ${missingItems.length} missing. Next steps: ${prioritizedSteps.join(' ')}`;
    setSpeaking(true);
    Speech.speak(text, {
      language: language.bcp47,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const handleVerifyOfficial = async () => {
    if (!onCheckFeatureAccess('official_verify')) {
      return;
    }
    setVerifyError(null);
    setVerifying(true);
    try {
      const res = await verifyOfficialRules({
        schemeName: activeScheme.name,
        portalUrl: activeScheme.portalUrl,
        languageName: language.label,
      });
      setVerified(res);
      onRecordUsage('official_verify');
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to verify rules right now.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.metaTopRow}>
        <Text style={styles.eyebrow}>{activeScheme.stateLabel.toUpperCase()}</Text>
        <Text style={styles.verifiedDateText}>
          {strings.report.verifiedBadge}: {activeScheme.verifiedDate}
        </Text>
      </View>

      <Text style={styles.heading}>
        {strings.report.heading} ({readyItems.length}/{evaluatedChecklist.length})
      </Text>
      <Text style={styles.sub}>{activeScheme.name}</Text>

      {uploadedDoc?.confirmed ? (
        <View style={styles.docConfirmedPill}>
          <Ionicons name="checkmark-circle" size={15} color={COLORS.onSuccessContainer} />
          <Text style={styles.docConfirmedText}>
            Document confirmed: {uploadedDoc.fileName}
          </Text>
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleListen}>
          <Ionicons name={speaking ? 'stop' : 'volume-high'} size={16} color={COLORS.onPrimary} />
          <Text style={styles.primaryBtnText}>
            {speaking ? strings.report.stop : strings.report.listen}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.outlineBtn} onPress={() => void handleShare()}>
          <Ionicons name="share-outline" size={16} color={COLORS.primary} />
          <Text style={styles.outlineBtnText}>{strings.report.share}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.secondaryNavRow}>
        <TouchableOpacity style={styles.secondaryNavBtn} onPress={() => onNavigateTab('intake')}>
          <Ionicons name="create-outline" size={14} color={COLORS.primary} />
          <Text style={styles.secondaryNavText}>{strings.report.editAnswers}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryNavBtn} onPress={() => onNavigateTab('document')}>
          <Ionicons name="document-text-outline" size={14} color={COLORS.primary} />
          <Text style={styles.secondaryNavText}>{strings.report.reviewPaper}</Text>
        </TouchableOpacity>
      </View>

      {/* Prioritized Next Steps */}
      {prioritizedSteps.length > 0 && (
        <View style={styles.nextStepsCard}>
          <Text style={styles.nextStepsTitle}>{strings.report.nextStepsTitle}</Text>
          {prioritizedSteps.map((step, idx) => (
            <View key={idx} style={styles.stepRow}>
              <View style={styles.stepNumBadge}>
                <Text style={styles.stepNumText}>{idx + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Grouped Status Sections */}
      {readyItems.length > 0 && (
        <View style={styles.groupCard}>
          <Text style={[styles.groupHeader, { color: COLORS.onSuccessContainer }]}>
            {strings.report.ready} ({readyItems.length})
          </Text>
          {readyItems.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      )}

      {confirmItems.length > 0 && (
        <View style={styles.groupCard}>
          <Text style={[styles.groupHeader, { color: COLORS.onWarningContainer }]}>
            {strings.report.needsConfirm} ({confirmItems.length})
          </Text>
          {confirmItems.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      )}

      {missingItems.length > 0 && (
        <View style={styles.groupCard}>
          <Text style={[styles.groupHeader, { color: COLORS.onErrorContainer }]}>
            {strings.report.missing} ({missingItems.length})
          </Text>
          {missingItems.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      )}

      {notCheckedItems.length > 0 && (
        <View style={styles.groupCard}>
          <Text style={[styles.groupHeader, { color: COLORS.onSurfaceVariant }]}>
            {strings.report.notChecked} ({notCheckedItems.length})
          </Text>
          {notCheckedItems.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemTitle}>{item.title}</Text>
              <Text style={styles.itemDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Live Official Rules Verification */}
      <View style={styles.verifyCard}>
        <Text style={styles.verifyTitle}>{strings.report.verifyTitle}</Text>
        <Text style={styles.verifySub}>{strings.report.verifySub}</Text>
        <TouchableOpacity
          style={styles.verifyBtn}
          disabled={verifying}
          onPress={() => void handleVerifyOfficial()}
        >
          {verifying ? (
            <ActivityIndicator color={COLORS.onPrimary} size="small" />
          ) : (
            <Text style={styles.verifyBtnText}>{strings.report.verifyBtn}</Text>
          )}
        </TouchableOpacity>
        {verifyError ? <Text style={styles.errorText}>{verifyError}</Text> : null}
        {verified && (
          <View style={styles.verifiedBox}>
            <Text style={styles.verifiedSummary}>{verified.summary}</Text>
            {verified.sources.map((src) => (
              <TouchableOpacity
                key={src.url}
                style={styles.sourceLink}
                onPress={() => openSafeUrl(src.url)}
              >
                <Ionicons name="open-outline" size={14} color={COLORS.primary} />
                <Text style={styles.sourceText} numberOfLines={1}>
                  {src.title || src.url}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={styles.portalBanner}
        onPress={() => openSafeUrl(activeScheme.portalUrl)}
      >
        <Text style={styles.portalBannerText}>
          {strings.report.openPortalPrefix} ({activeScheme.portalLabel})
        </Text>
        <Ionicons name="open-outline" size={16} color={COLORS.primary} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.newCheckBtn} onPress={onStartNewCheck}>
        <Ionicons name="refresh-outline" size={15} color={COLORS.primary} />
        <Text style={styles.newCheckText}>{strings.report.startNewCheck}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  metaTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontSize: 11, fontWeight: '700', color: COLORS.primary, letterSpacing: 0.8 },
  verifiedDateText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  heading: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  sub: { fontSize: 14, color: COLORS.onSurfaceVariant },
  docConfirmedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.successContainer,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  docConfirmedText: { fontSize: 12, fontWeight: '700', color: COLORS.onSuccessContainer },
  actionsRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingVertical: 11,
    borderRadius: RADII.sm,
  },
  primaryBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingVertical: 11,
    borderRadius: RADII.sm,
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  secondaryNavRow: { flexDirection: 'row', gap: 10 },
  secondaryNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingVertical: 9,
    borderRadius: RADII.sm,
  },
  secondaryNavText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  nextStepsCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.primary,
    padding: 15,
    gap: 9,
  },
  nextStepsTitle: { fontSize: 15, fontWeight: '700', color: COLORS.primary },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  stepNumBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  stepText: { flex: 1, fontSize: 12, color: COLORS.onSurface, lineHeight: 18 },
  groupCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 15,
    gap: 10,
  },
  groupHeader: { fontSize: 14, fontWeight: '700' },
  itemRow: {
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.sm,
    padding: 11,
    gap: 3,
  },
  itemTitle: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface },
  itemDetail: { fontSize: 12, color: COLORS.onSurfaceVariant, lineHeight: 17 },
  verifyCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 8,
  },
  verifyTitle: { fontSize: 15, fontWeight: '700', color: COLORS.onSurface },
  verifySub: { fontSize: 12, color: COLORS.onSurfaceVariant, lineHeight: 17 },
  verifyBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  verifyBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  errorText: { fontSize: 12, color: COLORS.error, fontWeight: '600' },
  verifiedBox: {
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.sm,
    padding: 12,
    gap: 6,
    marginTop: 4,
  },
  verifiedSummary: { fontSize: 13, lineHeight: 19, color: COLORS.onSurface },
  sourceLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sourceText: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.primary },
  portalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 14,
  },
  portalBannerText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  newCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  newCheckText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
});
