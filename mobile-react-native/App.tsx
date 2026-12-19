import React, { useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from './src/theme';
import { MOBILE_LANGUAGES, MOBILE_SCHEMES } from './src/data/schemes';
import { HomeScreen } from './src/screens/HomeScreen';
import { DirectoryScreen } from './src/screens/DirectoryScreen';
import { VoiceScreen } from './src/screens/VoiceScreen';
import { DocumentScreen } from './src/screens/DocumentScreen';
import { ReportScreen } from './src/screens/ReportScreen';

type MobileRoute = 'home' | 'schemes' | 'voice' | 'document' | 'report';

export default function App() {
  const [route, setRoute] = useState<MobileRoute>('home');
  const [schemeId, setSchemeId] = useState(MOBILE_SCHEMES[0].id);
  const [langIndex, setLangIndex] = useState(0);

  const activeScheme = useMemo(
    () => MOBILE_SCHEMES.find((s) => s.id === schemeId) ?? MOBILE_SCHEMES[0],
    [schemeId]
  );
  const activeLanguage = MOBILE_LANGUAGES[langIndex];

  const handleSelectScheme = (id: string, destination: 'voice' | 'document' | 'report') => {
    setSchemeId(id);
    setRoute(destination);
  };

  const cycleLanguage = () => {
    setLangIndex((prev) => (prev + 1) % MOBILE_LANGUAGES.length);
  };

  const tabs: Array<{ key: MobileRoute; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { key: 'home', label: 'Home', icon: 'home-outline' },
    { key: 'schemes', label: 'Schemes', icon: 'grid-outline' },
    { key: 'voice', label: 'Voice', icon: 'mic-outline' },
    { key: 'report', label: 'Report', icon: 'document-text-outline' },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />

      {/* Top Sticky App Bar */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.brand} onPress={() => setRoute('home')}>
          <View style={styles.logoMark}>
            <Text style={styles.logoText}>KS</Text>
          </View>
          <View>
            <Text style={styles.brandTitle}>KaamSetu</Text>
            <Text style={styles.brandSub}>Central &amp; State Schemes</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.langPill} onPress={cycleLanguage}>
          <Ionicons name="language" size={15} color={COLORS.primary} />
          <Text style={styles.langText}>{activeLanguage.native}</Text>
        </TouchableOpacity>
      </View>

      {/* Independent AI Assistant Notice Bar */}
      <View style={styles.noticeBar}>
        <Text style={styles.noticeText}>
          Independent AI assistant — not a government app. Never asks for Aadhaar, bank numbers, or OTPs.
        </Text>
      </View>

      {/* Active Screen */}
      <View style={styles.body}>
        {route === 'home' && (
          <HomeScreen
            activeScheme={activeScheme}
            onSelectScheme={handleSelectScheme}
            onNavigateTab={setRoute}
          />
        )}
        {route === 'schemes' && <DirectoryScreen onSelectScheme={handleSelectScheme} />}
        {route === 'voice' && (
          <VoiceScreen activeScheme={activeScheme} language={activeLanguage} />
        )}
        {route === 'document' && (
          <DocumentScreen
            activeScheme={activeScheme}
            languageName={activeLanguage.label}
            onConfirmToReport={() => setRoute('report')}
          />
        )}
        {route === 'report' && (
          <ReportScreen activeScheme={activeScheme} language={activeLanguage} />
        )}
      </View>

      {/* Fixed 4-Tab Bottom Navigation Bar */}
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const active = route === tab.key || (tab.key === 'report' && route === 'document');
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setRoute(tab.key)}
            >
              <Ionicons
                name={tab.icon}
                size={21}
                color={active ? COLORS.primary : COLORS.onSurfaceVariant}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surfaceLowest },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: COLORS.onPrimary, fontSize: 13, fontWeight: '800' },
  brandTitle: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  brandSub: { fontSize: 11, color: COLORS.onSurfaceVariant },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceLow,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  langText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  noticeBar: {
    backgroundColor: COLORS.surfaceLow,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.outlineVariant,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  noticeText: { fontSize: 11, color: COLORS.onSurfaceVariant, lineHeight: 15 },
  body: { flex: 1, backgroundColor: COLORS.surface },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: COLORS.outlineVariant,
    paddingVertical: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  tabLabelActive: { color: COLORS.primary, fontWeight: '700' },
});
