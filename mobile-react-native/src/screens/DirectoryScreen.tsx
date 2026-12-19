import React, { useMemo, useState } from 'react';
import {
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
import { MOBILE_SCHEMES } from '../data/schemes';

interface DirectoryScreenProps {
  onSelectScheme: (schemeId: string, destination: 'voice' | 'document' | 'report') => void;
}

export function DirectoryScreen({ onSelectScheme }: DirectoryScreenProps) {
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<'all' | 'central' | 'state'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOBILE_SCHEMES.filter((s) => {
      if (level !== 'all' && s.level !== level) return false;
      if (q) {
        const hay = `${s.name} ${s.shortName} ${s.stateLabel} ${s.sector} ${s.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [query, level]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Central &amp; State Schemes</Text>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.onSurfaceVariant} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search scheme or State..."
          placeholderTextColor={COLORS.onSurfaceVariant}
        />
      </View>

      <View style={styles.filterRow}>
        {(['all', 'central', 'state'] as const).map((lvl) => (
          <TouchableOpacity
            key={lvl}
            style={[styles.filterPill, level === lvl && styles.filterPillActive]}
            onPress={() => setLevel(lvl)}
          >
            <Text style={[styles.filterText, level === lvl && styles.filterTextActive]}>
              {lvl === 'all' ? 'All Schemes' : lvl === 'central' ? 'Central Govt' : 'State Govt'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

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

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.portalLink}
              onPress={() => void Linking.openURL(scheme.portalUrl)}
            >
              <Text style={styles.portalText}>{scheme.portalLabel}</Text>
              <Ionicons name="open-outline" size={14} color={COLORS.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.prepareBtn}
              onPress={() => onSelectScheme(scheme.id, 'report')}
            >
              <Text style={styles.prepareText}>Prepare now</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  heading: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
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
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
  },
  portalLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  portalText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  prepareBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  prepareText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
});
