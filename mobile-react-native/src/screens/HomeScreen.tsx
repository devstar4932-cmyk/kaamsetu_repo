import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { MOBILE_SCHEMES, type MobileScheme } from '../data/schemes';

interface HomeScreenProps {
  activeScheme: MobileScheme;
  onSelectScheme: (schemeId: string, destination: 'voice' | 'document' | 'report') => void;
  onNavigateTab: (tab: 'home' | 'schemes' | 'voice' | 'report' | 'document') => void;
}

export function HomeScreen({ activeScheme, onSelectScheme, onNavigateTab }: HomeScreenProps) {
  const readyCount = activeScheme.checklist.filter((c) => c.status === 'ready').length;
  const totalCount = activeScheme.checklist.length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Prepare with confidence card (reproduces Home_Hub__Native_.html) */}
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Prepare with confidence</Text>
        <Text style={styles.heroSub}>
          Speak in your language, upload a paper photo, or browse Central &amp; State schemes before visiting a CSC or portal.
        </Text>

        <TouchableOpacity
          style={styles.primaryCta}
          activeOpacity={0.85}
          onPress={() => onNavigateTab('voice')}
        >
          <View style={styles.ctaIconWrapPrimary}>
            <Ionicons name="mic" size={20} color={COLORS.onPrimary} />
          </View>
          <View style={styles.ctaTextCol}>
            <Text style={styles.primaryCtaTitle}>Ask by voice (Speak)</Text>
            <Text style={styles.primaryCtaSub}>22+ Indian languages · Listen to answer</Text>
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
            <Text style={styles.secondaryCtaTitle}>Scan or upload paper photo</Text>
            <Text style={styles.secondaryCtaSub}>Check if 7/12, income, or ration card is ready</Text>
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
            <Text style={styles.secondaryCtaTitle}>Browse Central &amp; State schemes</Text>
            <Text style={styles.secondaryCtaSub}>All-India official portal links &amp; checklists</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.onSurfaceVariant} />
        </TouchableOpacity>
      </View>

      {/* Current Session Resume Card */}
      <View style={styles.sessionCard}>
        <View style={styles.rowBetween}>
          <Text style={styles.eyebrow}>CURRENT SESSION</Text>
          <View style={styles.readyPill}>
            <Text style={styles.readyPillText}>
              {readyCount} / {totalCount} Ready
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
            <Text style={styles.resumeBtnText}>Resume report</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.outlineBtn}
            onPress={() => onNavigateTab('document')}
          >
            <Text style={styles.outlineBtnText}>Scan paper</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Popular Schemes */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Popular schemes</Text>
        <TouchableOpacity onPress={() => onNavigateTab('schemes')}>
          <Text style={styles.linkText}>View all</Text>
        </TouchableOpacity>
      </View>

      {MOBILE_SCHEMES.map((scheme) => (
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
