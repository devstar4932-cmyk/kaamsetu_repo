import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import type {
  MobileChecklistEvaluatedItem,
  MobileScheme,
  MobileUploadedDoc,
} from '../data/schemes';
import type { MobileDataProviderSource } from '../data/monetization';
import type { MobileStrings } from '../data/i18n';

export type MobileTabTarget =
  | 'home'
  | 'schemes'
  | 'intake'
  | 'voice'
  | 'document'
  | 'report'
  | 'plans'
  | 'profile';

interface HomeScreenProps {
  schemes: MobileScheme[];
  activeScheme: MobileScheme;
  evaluatedChecklist: MobileChecklistEvaluatedItem[];
  uploadedDoc: MobileUploadedDoc | null;
  hasActiveSession: boolean;
  catalogSource: 'live' | 'offline';
  activeDataProviderSource: MobileDataProviderSource;
  backendBaseUrl: string;
  loadingCatalog: boolean;
  onRetrySync: () => void;
  onSaveBackendUrl: (url: string) => void;
  onResetBackendUrl: () => void;
  onSelectScheme: (
    schemeId: string,
    destination: 'intake' | 'voice' | 'document' | 'report'
  ) => void;
  onQuickSearch: (query: string) => void;
  onClearSession: () => void;
  onNavigateTab: (tab: MobileTabTarget) => void;
  strings: MobileStrings;
}

function formatProviderSourceLabel(
  catalogSource: 'live' | 'offline',
  provider: MobileDataProviderSource,
  strings: MobileStrings
): string {
  if (catalogSource === 'offline') {
    return strings.home.offlineBadge;
  }
  if (provider === 'postgres_pgvector') return `${strings.home.liveCatalogBadge} · pgvector`;
  if (provider === 'firestore') return `${strings.home.liveCatalogBadge} · Firestore`;
  return `${strings.home.liveCatalogBadge} · Path A`;
}

export function HomeScreen({
  schemes,
  activeScheme,
  evaluatedChecklist,
  uploadedDoc,
  hasActiveSession,
  catalogSource,
  activeDataProviderSource,
  backendBaseUrl,
  loadingCatalog,
  onRetrySync,
  onSaveBackendUrl,
  onResetBackendUrl,
  onSelectScheme,
  onQuickSearch,
  onClearSession,
  onNavigateTab,
  strings,
}: HomeScreenProps) {
  const [quickQuery, setQuickQuery] = useState('');
  const [showServerEditor, setShowServerEditor] = useState(false);
  const [draftUrl, setDraftUrl] = useState(backendBaseUrl);

  const readyCount = evaluatedChecklist.filter((c) => c.status === 'ready').length;
  const totalCount = evaluatedChecklist.length;
  const featured = schemes.slice(0, 6);

  const submitQuickSearch = () => {
    const clean = quickQuery.trim();
    if (!clean) return;
    onQuickSearch(clean);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Live DB Sync & Path A Status Strip */}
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
            {formatProviderSourceLabel(catalogSource, activeDataProviderSource, strings)} ·{' '}
            {schemes.length}
          </Text>
        </View>

        <View style={styles.syncRightRow}>
          {loadingCatalog ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <TouchableOpacity onPress={onRetrySync}>
              <Text style={styles.linkText}>{strings.home.retrySync}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.serverChip}
            onPress={() => {
              setDraftUrl(backendBaseUrl);
              setShowServerEditor((prev) => !prev);
            }}
          >
            <Ionicons name="server-outline" size={12} color={COLORS.primary} />
            <Text style={styles.serverChipText}>{strings.home.backendUrlBtn}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {showServerEditor && (
        <View style={styles.serverEditorCard}>
          <Text style={styles.serverEditorHint}>
            Backend API URL (Express :3000 or Spring Boot :8080, e.g. http://192.168.1.5:3000)
          </Text>
          <TextInput
            style={styles.serverInput}
            value={draftUrl}
            onChangeText={setDraftUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://localhost:3000"
            placeholderTextColor={COLORS.onSurfaceVariant}
          />
          <View style={styles.serverEditorActions}>
            <TouchableOpacity
              style={styles.resumeBtn}
              onPress={() => {
                onSaveBackendUrl(draftUrl);
                setShowServerEditor(false);
              }}
            >
              <Text style={styles.resumeBtnText}>{strings.home.backendUrlSave}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.outlineBtn}
              onPress={() => {
                onResetBackendUrl();
                setShowServerEditor(false);
              }}
            >
              <Text style={styles.outlineBtnText}>{strings.home.backendUrlReset}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Prepare with confidence card */}
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>{strings.home.heroTitle}</Text>
        <Text style={styles.heroSub}>{strings.home.heroSub}</Text>

        {/* Quick Scheme Search Box */}
        <View style={styles.quickSearchWrap}>
          <Ionicons name="search" size={16} color={COLORS.onSurfaceVariant} />
          <TextInput
            style={styles.quickSearchInput}
            value={quickQuery}
            onChangeText={setQuickQuery}
            placeholder={strings.directory.searchPlaceholder}
            placeholderTextColor={COLORS.onSurfaceVariant}
            onSubmitEditing={submitQuickSearch}
          />
          {quickQuery.trim().length > 0 && (
            <TouchableOpacity style={styles.quickGoBtn} onPress={submitQuickSearch}>
              <Ionicons name="arrow-forward" size={15} color={COLORS.onPrimary} />
            </TouchableOpacity>
          )}
        </View>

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
              {uploadedDoc?.confirmed ? ` · Verified (${uploadedDoc.fileName})` : ''}
            </Text>
            <View style={styles.sessionActions}>
              <TouchableOpacity
                style={styles.resumeBtn}
                onPress={() => onNavigateTab('intake')}
              >
                <Text style={styles.resumeBtnText}>{strings.report.editAnswers}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => onNavigateTab('report')}
              >
                <Text style={styles.outlineBtnText}>{strings.home.resumeReport}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.outlineBtn} onPress={onClearSession}>
                <Text style={styles.outlineBtnText}>{strings.home.clearBtn}</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <Text style={styles.eyebrow}>{strings.home.currentSession}</Text>
              <View style={[styles.readyPill, { backgroundColor: COLORS.surfaceLow }]}>
                <Text style={[styles.readyPillText, { color: COLORS.onSurfaceVariant }]}>
                  {strings.home.noSchemeSelected}
                </Text>
              </View>
            </View>
            <Text style={styles.sessionTitle}>{strings.home.noActiveSession}</Text>
            <Text style={styles.sessionMeta}>{strings.home.noActiveSessionSub}</Text>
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

      {/* Featured Schemes from Synced Store */}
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
          onPress={() => onSelectScheme(scheme.id, 'intake')}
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
          <View style={styles.preparePill}>
            <Text style={styles.preparePillText}>{strings.home.prepareBtn}</Text>
          </View>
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
    gap: 8,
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
    flexShrink: 1,
  },
  syncText: { fontSize: 11, fontWeight: '700' },
  syncRightRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  serverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  serverChipText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  serverEditorCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 12,
    gap: 8,
  },
  serverEditorHint: { fontSize: 11, color: COLORS.onSurfaceVariant },
  serverInput: {
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: COLORS.onSurface,
    backgroundColor: COLORS.surfaceLow,
  },
  serverEditorActions: { flexDirection: 'row', gap: 8 },
  heroCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 18,
    gap: 10,
  },
  heroTitle: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  heroSub: { fontSize: 13, lineHeight: 19, color: COLORS.onSurfaceVariant },
  quickSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 2,
  },
  quickSearchInput: { flex: 1, fontSize: 13, color: COLORS.onSurface },
  quickGoBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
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
  sessionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  resumeBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  resumeBtnText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  outlineBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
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
  preparePill: {
    backgroundColor: COLORS.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  preparePillText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
});
