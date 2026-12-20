import React, { useEffect, useState } from 'react';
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
import type { MobileStrings } from '../data/i18n';
import type { MobileGatedFeature } from '../data/monetization';

export interface MobileSavedDoc {
  id: string;
  label: string;
  schemeName: string;
  excerptLines: string[];
  fields: ExtractedField[];
  savedAtLabel: string;
}

interface DocumentScreenProps {
  activeScheme: MobileScheme;
  languageName: string;
  onConfirmToReport: () => void;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  canUseVault: boolean;
  savedDocs: MobileSavedDoc[];
  onSaveToVault: (doc: {
    label: string;
    schemeName: string;
    excerptLines: string[];
    fields: ExtractedField[];
  }) => void;
  onDeleteFromVault: (id: string) => void;
  strings: MobileStrings;
}

function getInitialExcerpt(scheme: MobileScheme): string[] {
  if (scheme.sampleDoc?.excerptLines?.length) {
    return scheme.sampleDoc.excerptLines;
  }
  return [
    `${scheme.name} — Sample Document`,
    `Expected proof: ${scheme.documentHint || 'Identity & eligibility proof'}`,
    `Official portal: ${scheme.portalLabel}`,
  ];
}

function getInitialFields(scheme: MobileScheme): ExtractedField[] {
  if (scheme.sampleDoc?.fields?.length) {
    return scheme.sampleDoc.fields.map((f) => ({ ...f }));
  }
  return [
    {
      id: 'applicant_name',
      label: 'Applicant name',
      value: 'Sample Applicant',
      confidence: 0.9,
      pageRef: 'Page 1',
      needsCheck: false,
    },
    {
      id: 'doc_type',
      label: 'Document proof type',
      value: scheme.documentHint || 'Supporting Certificate',
      confidence: 0.75,
      pageRef: 'Page 1',
      needsCheck: true,
    },
  ];
}

export function DocumentScreen({
  activeScheme,
  languageName,
  onConfirmToReport,
  onCheckFeatureAccess,
  onRecordUsage,
  canUseVault,
  savedDocs,
  onSaveToVault,
  onDeleteFromVault,
  strings,
}: DocumentScreenProps) {
  const [excerptLines, setExcerptLines] = useState<string[]>(() => getInitialExcerpt(activeScheme));
  const [fields, setFields] = useState<ExtractedField[]>(() => getInitialFields(activeScheme));
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vaultLabel, setVaultLabel] = useState('');
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);

  // Dynamically hydrate sample excerpt and fields whenever active scheme changes
  useEffect(() => {
    setExcerptLines(getInitialExcerpt(activeScheme));
    setFields(getInitialFields(activeScheme));
    setConfirmed(false);
    setError(null);
  }, [activeScheme.id]);

  const pickImage = async (fromCamera: boolean) => {
    if (!onCheckFeatureAccess('document_scan')) {
      return;
    }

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
      onRecordUsage('document_scan');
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

  const handleSaveVaultPress = () => {
    if (!onCheckFeatureAccess('document_vault')) {
      return;
    }
    const cleanLabel = vaultLabel.trim() || `${activeScheme.shortName} Proof`;
    onSaveToVault({
      label: cleanLabel,
      schemeName: activeScheme.shortName,
      excerptLines,
      fields,
    });
    setVaultLabel('');
    setVaultNotice(`Saved "${cleanLabel}" to Document Vault (Zero-PII redacted).`);
  };

  const handleLoadVaultDoc = (doc: MobileSavedDoc) => {
    setExcerptLines(doc.excerptLines);
    setFields(doc.fields.map((f) => ({ ...f })));
    setConfirmed(false);
    setVaultNotice(`Loaded "${doc.label}" from your Document Vault.`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.document.heading}</Text>
      <Text style={styles.sub}>
        {strings.document.subPrefix} {activeScheme.name}.
      </Text>

      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => void pickImage(true)}>
          <Ionicons name="camera" size={18} color={COLORS.onPrimary} />
          <Text style={styles.actionBtnText}>{strings.document.cameraScan}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtnOutline} onPress={() => void pickImage(false)}>
          <Ionicons name="images-outline" size={18} color={COLORS.primary} />
          <Text style={styles.actionBtnOutlineText}>{strings.document.photoGallery}</Text>
        </TouchableOpacity>
      </View>

      {loading && (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.loadingText}>{strings.document.reading}</Text>
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.excerptCard}>
        <Text style={styles.eyebrow}>{strings.document.excerptEyebrow}</Text>
        {excerptLines.map((line, i) => (
          <Text key={i} style={styles.excerptLine}>
            {line}
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{strings.document.reviewTitle}</Text>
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
                onChangeText={(txt: string) => updateField(field.id, txt)}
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
          <Text style={styles.checkLabel}>{strings.document.confirmCheckbox}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.confirmBtn, !confirmed && styles.confirmBtnDisabled]}
          disabled={!confirmed}
          onPress={onConfirmToReport}
        >
          <Text style={styles.confirmBtnText}>{strings.document.confirmButton}</Text>
        </TouchableOpacity>
      </View>

      {/* Subscriber Private Document Vault */}
      <View style={styles.vaultCard}>
        <View style={styles.vaultHeader}>
          <Ionicons
            name={canUseVault ? 'folder-open-outline' : 'lock-closed-outline'}
            size={18}
            color={COLORS.primary}
          />
          <Text style={styles.vaultTitle}>Document Vault (Save for Future Schemes)</Text>
        </View>
        <Text style={styles.vaultSub}>
          {canUseVault
            ? 'Save verified document details once and reuse them across future schemes. Aadhaar, PAN & bank numbers are redacted automatically.'
            : 'Plus & CSC Partner subscribers can store verified document details (Zero-PII) and reuse them in 1 tap on any future scheme.'}
        </Text>

        {canUseVault ? (
          <View style={styles.vaultSaveRow}>
            <TextInput
              style={styles.vaultInput}
              value={vaultLabel}
              onChangeText={setVaultLabel}
              placeholder={`Label (e.g. ${activeScheme.shortName} Proof)`}
              placeholderTextColor={COLORS.onSurfaceVariant}
            />
            <TouchableOpacity style={styles.vaultSaveBtn} onPress={handleSaveVaultPress}>
              <Text style={styles.vaultSaveBtnText}>Save</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.vaultUpgradeBtn} onPress={handleSaveVaultPress}>
            <Ionicons name="sparkles-outline" size={15} color={COLORS.onPrimary} />
            <Text style={styles.vaultUpgradeText}>Save to Document Vault · Upgrade to Plus</Text>
          </TouchableOpacity>
        )}

        {vaultNotice ? <Text style={styles.vaultNotice}>{vaultNotice}</Text> : null}

        {savedDocs.length > 0 ? (
          <View style={styles.vaultList}>
            {savedDocs.map((doc) => (
              <View key={doc.id} style={styles.vaultItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.vaultItemTitle}>{doc.label}</Text>
                  <Text style={styles.vaultItemMeta}>
                    {doc.fields.length} fields · {doc.savedAtLabel}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.vaultUseBtn}
                  onPress={() => handleLoadVaultDoc(doc)}
                >
                  <Text style={styles.vaultUseBtnText}>Use</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onDeleteFromVault(doc.id)}>
                  <Ionicons name="trash-outline" size={16} color={COLORS.error} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}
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
  vaultCard: {
    backgroundColor: COLORS.surfaceLowest,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    padding: 16,
    gap: 10,
  },
  vaultHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vaultTitle: { fontSize: 14, fontWeight: '700', color: COLORS.onSurface, flex: 1 },
  vaultSub: { fontSize: 12, lineHeight: 17, color: COLORS.onSurfaceVariant },
  vaultSaveRow: { flexDirection: 'row', gap: 8 },
  vaultInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.onSurface,
    backgroundColor: COLORS.surfaceLow,
  },
  vaultSaveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  vaultSaveBtnText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  vaultUpgradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  vaultUpgradeText: { color: COLORS.onPrimary, fontSize: 12, fontWeight: '700' },
  vaultNotice: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
  vaultList: { gap: 8, marginTop: 4 },
  vaultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceLow,
    borderRadius: RADII.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
  },
  vaultItemTitle: { fontSize: 13, fontWeight: '700', color: COLORS.onSurface },
  vaultItemMeta: { fontSize: 11, color: COLORS.onSurfaceVariant },
  vaultUseBtn: {
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  vaultUseBtnText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
});
