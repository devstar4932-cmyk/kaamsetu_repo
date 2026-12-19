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
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { extractDocument, type ExtractedField } from '../api/client';
import type { MobileScheme } from '../data/schemes';

interface DocumentScreenProps {
  activeScheme: MobileScheme;
  languageName: string;
  onConfirmToReport: () => void;
}

export function DocumentScreen({
  activeScheme,
  languageName,
  onConfirmToReport,
}: DocumentScreenProps) {
  const [excerptLines, setExcerptLines] = useState<string[]>([
    'Village Form VII-XII (Sample Extract)',
    'District: Pune · Taluka: Shirur',
    'Occupant Name: Ramesh Tukaram Patil · Area: 1.42 Ha',
  ]);
  const [fields, setFields] = useState<ExtractedField[]>([
    { id: 'name', label: 'Applicant / Landholder name', value: 'Ramesh Tukaram Patil', confidence: 0.94, pageRef: 'Page 1', needsCheck: false },
    { id: 'area', label: 'Cultivable area (Ha)', value: '1.42', confidence: 0.89, pageRef: 'Page 1', needsCheck: false },
    { id: 'khata', label: 'Ownership / Khata type', value: 'Joint Khata (#214)', confidence: 0.68, pageRef: 'Page 1', needsCheck: true },
  ]);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickImage = async (fromCamera: boolean) => {
    setError(null);
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Permission is required to scan or pick a paper photo.');
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.75 })
      : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.75 });

    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    setLoading(true);
    try {
      const extracted = await extractDocument({
        base64Data: asset.base64!,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || 'paper_photo.jpg',
        schemeName: activeScheme.name,
        languageName,
      });
      setExcerptLines(extracted.excerptLines || []);
      setFields(extracted.fields || []);
      setConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read paper photo via Spring Boot.');
    } finally {
      setLoading(false);
    }
  };

  const updateField = (id: string, value: string) => {
    setFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, value, needsCheck: false } : f))
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Document Confirmation</Text>
      <Text style={styles.sub}>
        Zero-storage scan for {activeScheme.name}. Photos are discarded immediately after extraction.
      </Text>

      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => void pickImage(true)}>
          <Ionicons name="camera" size={18} color={COLORS.onPrimary} />
          <Text style={styles.actionBtnText}>Camera scan</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtnOutline} onPress={() => void pickImage(false)}>
          <Ionicons name="images-outline" size={18} color={COLORS.primary} />
          <Text style={styles.actionBtnOutlineText}>Photo gallery</Text>
        </TouchableOpacity>
      </View>

      {loading && (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.loadingText}>Reading non-sensitive details...</Text>
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.excerptCard}>
        <Text style={styles.eyebrow}>PAPER EXCERPT (TRANSIENT)</Text>
        {excerptLines.map((line, i) => (
          <Text key={i} style={styles.excerptLine}>
            {line}
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Review &amp; edit extracted details</Text>
        {fields.map((field) => {
          const warn = field.needsCheck || field.confidence < 0.78;
          return (
            <View key={field.id} style={styles.fieldGroup}>
              <View style={styles.fieldHeader}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <View
                  style={[
                    styles.confPill,
                    { backgroundColor: warn ? COLORS.warningContainer : COLORS.successContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.confText,
                      { color: warn ? COLORS.onWarningContainer : COLORS.onSuccessContainer },
                    ]}
                  >
                    {field.confidence.toFixed(2)}
                  </Text>
                </View>
              </View>
              <TextInput
                style={styles.fieldInput}
                value={field.value}
                onChangeText={(txt) => updateField(field.id, txt)}
              />
            </View>
          );
        })}

        <TouchableOpacity
          style={styles.checkRow}
          onPress={() => setConfirmed((prev) => !prev)}
        >
          <Ionicons
            name={confirmed ? 'checkbox' : 'square-outline'}
            size={22}
            color={COLORS.primary}
          />
          <Text style={styles.checkLabel}>
            I checked these details against my original paper.
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.confirmBtn, !confirmed && styles.confirmBtnDisabled]}
          disabled={!confirmed}
          onPress={onConfirmToReport}
        >
          <Text style={styles.confirmBtnText}>Confirm &amp; open readiness report</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.surface },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  heading: { fontSize: 22, fontWeight: '700', color: COLORS.onSurface },
  sub: { fontSize: 13, color: COLORS.onSurfaceVariant, lineHeight: 19 },
  actionRow: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: RADII.sm,
  },
  actionBtnText: { color: COLORS.onPrimary, fontWeight: '700', fontSize: 13 },
  actionBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    paddingVertical: 12,
    borderRadius: RADII.sm,
  },
  actionBtnOutlineText: { color: COLORS.primary, fontWeight: '700', fontSize: 13 },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surfaceLowest,
    padding: 14,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  loadingText: { fontSize: 13, color: COLORS.onSurfaceVariant },
  errorText: { fontSize: 12, color: COLORS.error, fontWeight: '600' },
  excerptCard: {
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 14,
    gap: 4,
  },
  eyebrow: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginBottom: 2 },
  excerptLine: { fontSize: 12, color: COLORS.onSurface, lineHeight: 18 },
  card: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.onSurface },
  fieldGroup: { gap: 5 },
  fieldHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.onSurface },
  confPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADII.pill },
  confText: { fontSize: 11, fontWeight: '700' },
  fieldInput: {
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.onSurface,
    backgroundColor: COLORS.surfaceLowest,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  checkLabel: { flex: 1, fontSize: 13, color: COLORS.onSurface, fontWeight: '600' },
  confirmBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: RADII.sm,
    alignItems: 'center',
  },
  confirmBtnDisabled: { opacity: 0.45 },
  confirmBtnText: { color: COLORS.onPrimary, fontSize: 14, fontWeight: '700' },
});
