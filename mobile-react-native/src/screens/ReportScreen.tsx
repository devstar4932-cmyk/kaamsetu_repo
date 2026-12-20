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
import { isSafeHttpUrl, type MobileLanguage, type MobileScheme } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import type { MobileGatedFeature } from '../data/monetization';

interface ReportScreenProps {
  activeScheme: MobileScheme;
  language: MobileLanguage;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  strings: MobileStrings;
}

export function ReportScreen({
  activeScheme,
  language,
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

  const readyItems = activeScheme.checklist.filter((c) => c.status === 'ready');
  const confirmItems = activeScheme.checklist.filter((c) => c.status === 'needs_confirmation');
  const missingItems = activeScheme.checklist.filter((c) => c.status === 'missing');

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
      `Official portal: ${activeScheme.portalUrl}`,
      '',
      ...activeScheme.checklist.map((c) => `[${c.status.toUpperCase()}] ${c.title}: ${c.detail}`),
      '',
      'Independent preparation aid — not a government website.',
    ].join('\n');
    await Share.share({ message: lines });
  };

  const handleListen = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    const text = `Readiness report for ${activeScheme.name}. ${readyItems.length} ready, ${confirmItems.length} need confirmation, ${missingItems.length} missing.`;
    setSpeaking(true);
    Speech.speak(text, {
      language: language.bcp47,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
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
      <Text style={styles.eyebrow}>{activeScheme.stateLabel.toUpperCase()}</Text>
      <Text style={styles.heading}>{strings.report.heading}</Text>
      <Text style={styles.sub}>{activeScheme.name}</Text>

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

      {/* Live Official Rules Verification via Spring Boot + Google Search Grounding */}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  eyebrow: { fontSize: 11, fontWeight: '700', color: COLORS.primary, letterSpacing: 0.8 },
  heading: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  sub: { fontSize: 14, color: COLORS.onSurfaceVariant },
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
});
