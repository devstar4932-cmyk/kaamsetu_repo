import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import type { MobileScheme } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';

export type MobileTabTarget = 'home' | 'schemes' | 'voice' | 'report' | 'document' | 'plans';

interface HomeScreenProps {
  schemes: MobileScheme[];
  activeScheme: MobileScheme;
  hasActiveSession: boolean;
  catalogSource: 'live' | 'offline';
  loadingCatalog: boolean;
  onRetrySync: () => void;
  onSelectScheme: (schemeId: string, destination: 'voice' | 'document' | 'report') => void;
  onClearSession: () => void;
  onNavigateTab: (tab: MobileTabTarget) => void;
  strings: MobileStrings;
}

export function HomeScreen({
  schemes,
  activeScheme,
  hasActiveSession,
  catalogSource,
  loadingCatalog,
  onRetrySync,
  onSelectScheme,
  onClearSession,
  onNavigateTab,
  strings,
}: HomeScreenProps) {
  const readyCount = activeScheme.checklist.filter((c) => c.status === 'ready').length;
  const totalCount = activeScheme.checklist.length;
  const featured = schemes.slice(0, 6);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Live DB Sync Strip */}
      <View style={styles.syncRow}>
        <View style={styles.syncBadge}>
          <Ionicons
            name={catalogSource === 'live' ? 'cloud-done-outline' : 'cloud-offline-outline'}
            size={14}
            color={catalogSource === 'live' ? COLORS.onSuccessContainer : COLORS.onWarningContainer}
          />
          <Text
            style={[
              styles.syncText,
              {
                color:
                  catalogSource === 'live'
                    ? COLORS.onSuccessContainer
                    : COLORS.onWarningContainer,
              },
            ]}
          >
            {catalogSource === 'live'
              ? `${strings.home.liveCatalogBadge} · ${schemes.length}`
              : strings.home.offlineBadge}
          </Text>
        </View>
        {loadingCatalog ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : catalogSource === 'offline' ? (
          <TouchableOpacity onPress={onRetrySync}>
            <Text style={styles.linkText}>{strings.home.retrySync}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Prepare with confidence card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>{strings.home.heroTitle}</Text>
        <Text style={styles.heroSub}>{strings.home.heroSub}</Text>

        <TouchableOpacity
          style={styles.primaryCta}
          activeOpacity={0.85}
          onPress={() => onNavigateTab('voice')}
        >
          <View style={styles.ctaIconWrapPrimary}>
            <Ionicons name="mic" size={20} color={COLORS.onPrimary} />
          </View>
          <View style={styles.ctaTextCol}>
            <Text style={styles.primaryCtaTitle}>{strings.home.askVoiceTitle}</Text>
            <Text style={styles.primaryCtaSub}>{strings.home.askVoiceSub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.onPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryCta}
          activeOpacity={0.85}
          onPress={() => onNavigateTab('document')}
        >
          <View style={styles.ctaIconWrapSoft}>
            <Ionicons name="camera-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={styles.ctaTextCol}>
            <Text style={styles.secondaryCtaTitle}>{strings.home.scanDocTitle}</Text>
            <Text style={styles.secondaryCtaSub}>{strings.home.scanDocSub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.onSurfaceVariant} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryCta}
          activeOpacity={0.85}
          onPress={() => onNavigateTab('schemes')}
        >
          <View style={styles.ctaIconWrapSoft}>
            <Ionicons name="list-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={styles.ctaTextCol}>
            <Text style={styles.secondaryCtaTitle}>{strings.home.browseTitle}</Text>
            <Text style={styles.secondaryCtaSub}>
              {strings.home.browseSub} ({schemes.length})
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.onSurfaceVariant} />
        </TouchableOpacity>
      </View>

      {/* Current Session Card */}
      <View style={styles.sessionCard}>
        {hasActiveSession ? (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.eyebrow}>{strings.home.currentSession}</Text>
              <View style={styles.readyPill}>
                <Text style={styles.readyPillText}>
                  {readyCount} / {totalCount} {strings.home.readyLabel}
                </Text>
              </View>
            </View>
            <Text style={styles.sessionTitle}>{activeScheme.name}</Text>
            <Text style={styles.sessionMeta}>
              {activeScheme.stateLabel} · {activeScheme.portalLabel}
            </Text>
            <View style={styles.sessionActions}>
              <TouchableOpacity
                style={styles.resumeBtn}
                onPress={() => onNavigateTab('report')}
              >
                <Text style={styles.resumeBtnText}>{strings.home.resumeReport}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => onNavigateTab('document')}
              >
                <Text style={styles.outlineBtnText}>{strings.home.scanPaper}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={onClearSession}
              >
                <Text style={styles.outlineBtnText}>Clear</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.eyebrow}>{strings.home.currentSession}</Text>
              <View style={[styles.readyPill, { backgroundColor: COLORS.surfaceLow }]}>
                <Text style={[styles.readyPillText, { color: COLORS.onSurfaceVariant }]}>
                  No scheme selected
                </Text>
              </View>
            </View>
            <Text style={styles.sessionTitle}>No active scheme session</Text>
            <Text style={styles.sessionMeta}>
              Ask by voice across all schemes, or tap a scheme below to begin a checklist.
            </Text>
            <View style={styles.sessionActions}>
              <TouchableOpacity
                style={styles.resumeBtn}
                onPress={() => onNavigateTab('voice')}
              >
                <Text style={styles.resumeBtnText}>{strings.home.askVoiceTitle}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => onNavigateTab('schemes')}
              >
                <Text style={styles.outlineBtnText}>{strings.home.viewAll}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* Featured Schemes from Live DB */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{strings.home.popularSchemes}</Text>
        <TouchableOpacity onPress={() => onNavigateTab('schemes')}>
          <Text style={styles.linkText}>
            {strings.home.viewAll} ({schemes.length})
          </Text>
        </TouchableOpacity>
      </View>

      {featured.map((scheme) => (
        <TouchableOpacity
          key={scheme.id}
          style={styles.schemeRow}
          activeOpacity={0.8}
          onPress={() => onSelectScheme(scheme.id, 'report')}
        >
          <View style={styles.schemeRowBody}>
            <Text
              style={[
                styles.schemeTag,
                { color: scheme.level === 'central' ? COLORS.primary : COLORS.secondary },
              ]}
            >
              {scheme.stateLabel} · {scheme.sector}
            </Text>
            <Text style={styles.schemeName}>{scheme.name}</Text>
            <Text style={styles.schemeSummary} numberOfLines={2}>
              {scheme.summary}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.onSurfaceVariant} />
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 14, paddingBottom: 28 },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  syncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  syncText: { fontSize: 11, fontWeight: '700' },
  heroCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 18,
    gap: 10,
  },
  heroTitle: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  heroSub: { fontSize: 13, lineHeight: 19, color: COLORS.onSurfaceVariant, marginBottom: 4 },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    padding: 14,
    gap: 12,
  },
  ctaIconWrapPrimary: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaIconWrapSoft: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaTextCol: { flex: 1 },
  primaryCtaTitle: { fontSize: 15, fontWeight: '700', color: COLORS.onPrimary },
  primaryCtaSub: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 13,
    gap: 12,
  },
  secondaryCtaTitle: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface },
  secondaryCtaSub: { fontSize: 12, color: COLORS.onSurfaceVariant, marginTop: 2 },
  sessionCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 6,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: COLORS.primary },
  readyPill: {
    backgroundColor: COLORS.successContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  readyPillText: { fontSize: 11, fontWeight: '700', color: COLORS.onSuccessContainer },
  sessionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface, marginTop: 2 },
  sessionMeta: { fontSize: 12, color: COLORS.onSurfaceVariant },
  sessionActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  resumeBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  resumeBtnText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: COLORS.onSurface },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  schemeRow: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  schemeRowBody: { flex: 1, gap: 3 },
  schemeTag: { fontSize: 11, fontWeight: '700' },
  schemeName: { fontSize: 15, fontWeight: '700', color: COLORS.onSurface },
  schemeSummary: { fontSize: 12, color: COLORS.onSurfaceVariant, lineHeight: 17 },
});
