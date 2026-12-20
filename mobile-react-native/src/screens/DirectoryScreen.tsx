import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { isSafeHttpUrl, type MobileScheme } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import { discoverScheme, vectorSearchSchemes } from '../api/client';

interface DirectoryScreenProps {
  schemes: MobileScheme[];
  loadingCatalog: boolean;
  onRefreshCatalog: () => void;
  onSelectScheme: (schemeId: string, destination: 'voice' | 'document' | 'report') => void;
  onSchemeDiscovered?: (scheme: MobileScheme) => void;
  onCheckFeatureAccess?: (feature: 'scheme_discovery') => boolean;
  strings: MobileStrings;
}

export function DirectoryScreen({
  schemes,
  loadingCatalog,
  onRefreshCatalog,
  onSelectScheme,
  onSchemeDiscovered,
  onCheckFeatureAccess,
  strings,
}: DirectoryScreenProps) {
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | 'central' | 'state'>('all');
  const [vectorHits, setVectorHits] = useState<MobileScheme[] | null>(null);
  const [searchingVector, setSearchingVector] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoveredInfo, setDiscoveredInfo] = useState<{
    scheme: MobileScheme;
    sources: Array<{ url: string; title?: string }>;
  } | null>(null);

  // Debounced zero-token Vector DB search against Spring Boot GET /api/vectors/search
  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setVectorHits(null);
      setSearchingVector(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setSearchingVector(true);
      void vectorSearchSchemes(clean, 15)
        .then((res) => {
          if (!cancelled) {
            setVectorHits(res.hits.length > 0 ? res.hits.map((h) => h.scheme) : null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setVectorHits(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearchingVector(false);
          }
        });
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const filtered = useMemo(() => {
    const baseList = vectorHits ?? schemes;
    const q = query.trim().toLowerCase();
    return baseList.filter((s) => {
      if (level !== 'all' && s.level !== level) return false;
      if (q && !vectorHits) {
        const hay = `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.summary} ${s.benefitLine || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schemes, vectorHits, query, level]);

  const openPortal = (url: string) => {
    if (isSafeHttpUrl(url)) {
      void Linking.openURL(url);
    }
  };

  const handleDiscoverMissing = async () => {
    const clean = query.trim();
    if (clean.length < 3 || discovering) return;
    if (onCheckFeatureAccess && !onCheckFeatureAccess('scheme_discovery')) {
      return;
    }
    setDiscovering(true);
    setDiscoverError(null);
    setDiscoveredInfo(null);
    try {
      const res = await discoverScheme({ query: clean });
      setDiscoveredInfo(res);
      setVectorHits(null);
      onSchemeDiscovered?.(res.scheme);
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : 'Unable to discover scheme right now.'
      );
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>{strings.directory.heading}</Text>
        <TouchableOpacity style={styles.refreshBtn} onPress={onRefreshCatalog}>
          {loadingCatalog ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <>
              <Ionicons name="refresh" size={14} color={COLORS.primary} />
              <Text style={styles.refreshText}>{strings.directory.refresh}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.onSurfaceVariant} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder={strings.directory.searchPlaceholder}
          placeholderTextColor={COLORS.onSurfaceVariant}
        />
        {searchingVector ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : query.length > 0 ? (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={COLORS.onSurfaceVariant} />
          </TouchableOpacity>
        ) : null}
      </View>

      {vectorHits && query.trim().length >= 2 && (
        <View style={styles.vectorBanner}>
          <Ionicons name="sparkles-outline" size={14} color={COLORS.primary} />
          <Text style={styles.vectorText}>
            {strings.directory.vectorBadge} ({filtered.length})
          </Text>
        </View>
      )}

      <View style={styles.filterRow}>
        {(['all', 'central', 'state'] as const).map((lvl) => (
          <TouchableOpacity
            key={lvl}
            style={[styles.filterPill, level === lvl && styles.filterPillActive]}
            onPress={() => setLevel(lvl)}
          >
            <Text style={[styles.filterText, level === lvl && styles.filterTextActive]}>
              {lvl === 'all'
                ? strings.directory.all
                : lvl === 'central'
                  ? strings.directory.central
                  : strings.directory.state}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {discoverError ? <Text style={styles.discoverError}>{discoverError}</Text> : null}

      {discoveredInfo ? (
        <View style={styles.discoveredCard}>
          <Text style={styles.discoveredEyebrow}>FOUND LIVE &amp; SYNCED TO DB</Text>
          <Text style={styles.discoveredTitle}>{discoveredInfo.scheme.name}</Text>
          <Text style={styles.discoveredSub}>
            {discoveredInfo.scheme.stateLabel} · {discoveredInfo.scheme.sector}
          </Text>
          <View style={styles.discoveredActions}>
            <TouchableOpacity
              style={styles.prepareBtn}
              onPress={() => onSelectScheme(discoveredInfo.scheme.id, 'report')}
            >
              <Text style={styles.prepareText}>{strings.directory.prepareNow}</Text>
            </TouchableOpacity>
            {discoveredInfo.sources.slice(0, 2).map((src) =>
              isSafeHttpUrl(src.url) ? (
                <TouchableOpacity
                  key={src.url}
                  style={styles.sourceChip}
                  onPress={() => openPortal(src.url)}
                >
                  <Ionicons name="open-outline" size={12} color={COLORS.primary} />
                  <Text style={styles.sourceChipText} numberOfLines={1}>
                    {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                  </Text>
                </TouchableOpacity>
              ) : null
            )}
          </View>
        </View>
      ) : null}

      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{strings.directory.emptyState}</Text>
          {query.trim().length >= 3 ? (
            <TouchableOpacity
              style={[styles.discoverBtn, discovering && styles.discoverBtnDisabled]}
              disabled={discovering}
              onPress={() => void handleDiscoverMissing()}
            >
              {discovering ? (
                <ActivityIndicator size="small" color={COLORS.onPrimary} />
              ) : (
                <Ionicons name="globe-outline" size={16} color={COLORS.onPrimary} />
              )}
              <Text style={styles.discoverBtnText}>
                {discovering
                  ? 'Searching official portals...'
                  : `Search "${query.trim()}" live with AI & add`}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <>
          {query.trim().length >= 3 && !discoveredInfo ? (
            <TouchableOpacity
              style={styles.discoverInlineBar}
              disabled={discovering}
              onPress={() => void handleDiscoverMissing()}
            >
              {discovering ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Ionicons name="sparkles-outline" size={15} color={COLORS.primary} />
              )}
              <Text style={styles.discoverInlineText}>
                {discovering
                  ? 'Searching official portals with AI...'
                  : `Not seeing "${query.trim()}"? Search live with AI & sync to DB`}
              </Text>
            </TouchableOpacity>
          ) : null}
          {filtered.map((scheme) => (
          <View key={scheme.id} style={styles.card}>
            <Text
              style={[
                styles.meta,
                { color: scheme.level === 'central' ? COLORS.primary : COLORS.secondary },
              ]}
            >
              {scheme.stateLabel} · {scheme.sector}
            </Text>
            <Text style={styles.name}>{scheme.name}</Text>
            <Text style={styles.summary}>{scheme.summary}</Text>
            {scheme.benefitLine ? (
              <Text style={styles.benefit}>{scheme.benefitLine}</Text>
            ) : null}

            <View style={styles.footer}>
              <TouchableOpacity
                style={styles.portalLink}
                onPress={() => openPortal(scheme.portalUrl)}
              >
                <Text style={styles.portalText} numberOfLines={1}>
                  {scheme.portalLabel}
                </Text>
                <Ionicons name="open-outline" size={14} color={COLORS.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.prepareBtn}
                onPress={() => onSelectScheme(scheme.id, 'report')}
              >
                <Text style={styles.prepareText}>{strings.directory.prepareNow}</Text>
              </TouchableOpacity>
            </View>
          </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 21, fontWeight: '700', color: COLORS.onSurface, flex: 1 },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  refreshText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.onSurface },
  vectorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  vectorText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  filterPillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterText: { fontSize: 12, fontWeight: '700', color: COLORS.onSurfaceVariant },
  filterTextActive: { color: COLORS.onPrimary },
  emptyCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  emptyText: { fontSize: 13, color: COLORS.onSurfaceVariant, textAlign: 'center' },
  discoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  discoverBtnDisabled: { opacity: 0.6 },
  discoverBtnText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  discoverInlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  discoverInlineText: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.primary },
  discoverError: { fontSize: 12, fontWeight: '600', color: COLORS.error },
  discoveredCard: {
    backgroundColor: COLORS.successContainer,
    borderRadius: RADII.card,
    padding: 14,
    gap: 6,
  },
  discoveredEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.onSuccessContainer,
    letterSpacing: 0.6,
  },
  discoveredTitle: { fontSize: 15, fontWeight: '700', color: COLORS.onSurface },
  discoveredSub: { fontSize: 12, color: COLORS.onSurfaceVariant },
  discoveredActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 180,
  },
  sourceChipText: { fontSize: 11, fontWeight: '600', color: COLORS.primary },
  card: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 6,
  },
  meta: { fontSize: 11, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
  summary: { fontSize: 13, lineHeight: 19, color: COLORS.onSurfaceVariant },
  benefit: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    gap: 8,
  },
  portalLink: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  portalText: { fontSize: 12, fontWeight: '700', color: COLORS.primary, flexShrink: 1 },
  prepareBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  prepareText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
});
