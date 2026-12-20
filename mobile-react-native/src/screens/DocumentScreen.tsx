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
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { extractDocument } from '../api/client';
import type { MobileLanguage, MobileScheme, MobileUploadedDoc } from '../data/schemes';
import type { MobileStrings } from '../data/i18n';
import {
  getMobileDocCategoryLabel,
  hydrateMobileDocFromVault,
  inferMobileDocCategory,
  MOBILE_DOC_CATEGORIES,
  type MobileDocCategory,
  type MobileGatedFeature,
  type MobileSavedDoc,
} from '../data/monetization';

interface DocumentScreenProps {
  activeScheme: MobileScheme;
  uploadedDoc: MobileUploadedDoc | null;
  onUploadedDocChange: (doc: MobileUploadedDoc | null) => void;
  language: MobileLanguage;
  onConfirmToReport: () => void;
  onCheckFeatureAccess: (feature: MobileGatedFeature) => boolean;
  onRecordUsage: (feature: MobileGatedFeature) => void;
  canUseVault: boolean;
  savedDocs: MobileSavedDoc[];
  onSaveToVault: (doc: {
    label: string;
    category: MobileDocCategory;
    uploadedDoc: MobileUploadedDoc;
    scheme: Pick<MobileScheme, 'id' | 'name' | 'shortName'>;
  }) => void;
  onDeleteFromVault: (id: string) => void;
  strings: MobileStrings;
}

export function DocumentScreen({
  activeScheme,
  uploadedDoc,
  onUploadedDocChange,
  language,
  onConfirmToReport,
  onCheckFeatureAccess,
  onRecordUsage,
  canUseVault,
  savedDocs,
  onSaveToVault,
  onDeleteFromVault,
  strings,
}: DocumentScreenProps) {
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vaultLabel, setVaultLabel] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<MobileDocCategory>('identity_other');
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setVaultNotice(null);
    Speech.stop();
    setSpeaking(false);
    if (uploadedDoc) {
      setSelectedCategory(
        inferMobileDocCategory(uploadedDoc.fileName, uploadedDoc.excerptTitle)
      );
    }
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
      const fileName = asset.fileName || 'paper_photo.jpg';
      const mimeType = asset.mimeType || 'image/jpeg';
      const extracted = await extractDocument({
        base64Data: asset.base64!,
        mimeType,
        fileName,
        schemeName: activeScheme.name,
        languageName: language.label,
      });
      const nextDoc: MobileUploadedDoc = {
        fileName,
        fileSize: 'Photo Scan',
        mimeType,
        pagesLabel: '1 page',
        isSample: false,
        excerptTitle: extracted.excerptTitle || 'PAPER EXCERPT',
        excerptLines: extracted.excerptLines || [],
        fields: extracted.fields || [],
        confirmed: false,
        extractedAtLabel: new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      onUploadedDocChange(nextDoc);
      setSelectedCategory(inferMobileDocCategory(fileName, nextDoc.excerptTitle));
      onRecordUsage('document_scan');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read paper photo via backend.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSampleDoc = () => {
    if (!activeScheme.sampleDoc) return;
    setError(null);
    const sample = activeScheme.sampleDoc;
    const nextDoc: MobileUploadedDoc = {
      fileName: sample.fileName,
      fileSize: sample.fileSize,
      mimeType: 'application/pdf',
      pagesLabel: sample.pages,
      isSample: true,
      excerptTitle: sample.excerptTitle,
      excerptLines: [...sample.excerptLines],
      fields: sample.fields.map((f) => ({ ...f })),
      confirmed: false,
      extractedAtLabel: 'Sample extract',
    };
    onUploadedDocChange(nextDoc);
    setSelectedCategory(inferMobileDocCategory(sample.fileName, sample.excerptTitle));
  };

  const updateField = (id: string, value: string) => {
    if (!uploadedDoc) return;
    onUploadedDocChange({
      ...uploadedDoc,
      fields: uploadedDoc.fields.map((f) =>
        f.id === id ? { ...f, value, needsCheck: false } : f
      ),
    });
  };

  const toggleConfirm = () => {
    if (!uploadedDoc) return;
    onUploadedDocChange({
      ...uploadedDoc,
      confirmed: !uploadedDoc.confirmed,
    });
  };

  const handleToggleListen = () => {
    if (!uploadedDoc) return;
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    const text = [
      uploadedDoc.excerptTitle,
      ...uploadedDoc.excerptLines,
      ...uploadedDoc.fields.map((f) => `${f.label}: ${f.value}`),
    ].join('. ');
    setSpeaking(true);
    Speech.speak(text, {
      language: language.bcp47,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const handleSaveVaultPress = () => {
    if (!onCheckFeatureAccess('document_vault')) {
      return;
    }
    if (!uploadedDoc || uploadedDoc.fields.length === 0) {
      setVaultNotice('Scan a paper or load a sample document first before saving.');
      return;
    }
    const cleanLabel = vaultLabel.trim() || `${activeScheme.shortName} Proof`;
    onSaveToVault({
      label: cleanLabel,
      category: selectedCategory,
      uploadedDoc,
      scheme: activeScheme,
    });
    setVaultLabel('');
    setVaultNotice(`Saved "${cleanLabel}" to Document Vault (Zero-PII redacted).`);
  };

  const handleLoadVaultDoc = (doc: MobileSavedDoc) => {
    const hydrated = hydrateMobileDocFromVault(doc);
    onUploadedDocChange(hydrated);
    setSelectedCategory(doc.category);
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

      {activeScheme.sampleDoc && !uploadedDoc ? (
        <TouchableOpacity style={styles.sampleBtn} onPress={handleLoadSampleDoc}>
          <Ionicons name="document-text-outline" size={16} color={COLORS.primary} />
          <Text style={styles.sampleBtnText}>
            {strings.document.trySample} ({activeScheme.sampleDoc.fileName})
          </Text>
        </TouchableOpacity>
      ) : null}

      {loading && (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={COLORS.primary} />
          <Text style={styles.loadingText}>{strings.document.reading}</Text>
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {!uploadedDoc || uploadedDoc.fields.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No document uploaded yet</Text>
          <Text style={styles.sub}>
            Expected proof for {activeScheme.shortName}:{' '}
            {activeScheme.documentHint || 'Identity and eligibility certificate'}. Use Camera Scan,
            Photo Gallery, Try Sample Paper, or load from your Document Vault below.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.excerptCard}>
            <View style={styles.excerptHeaderRow}>
              <Text style={styles.eyebrow}>{uploadedDoc.excerptTitle || strings.document.excerptEyebrow}</Text>
              <View style={styles.excerptActions}>
                <TouchableOpacity style={styles.miniChipBtn} onPress={handleToggleListen}>
                  <Ionicons
                    name={speaking ? 'stop' : 'volume-high-outline'}
                    size={13}
                    color={COLORS.primary}
                  />
                  <Text style={styles.miniChipText}>
                    {speaking ? strings.document.stopExcerpt : strings.document.listenExcerpt}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.miniChipBtn}
                  onPress={() => {
                    Speech.stop();
                    setSpeaking(false);
                    onUploadedDocChange(null);
                  }}
                >
                  <Ionicons name="trash-outline" size={13} color={COLORS.error} />
                  <Text style={[styles.miniChipText, { color: COLORS.error }]}>
                    {strings.document.discardDoc}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            <Text style={styles.fileMetaLine}>
              {uploadedDoc.fileName} · {uploadedDoc.fileSize} · {uploadedDoc.pagesLabel}
            </Text>
            {uploadedDoc.excerptLines.map((line, i) => (
              <Text key={i} style={styles.excerptLine}>
                {line}
              </Text>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{strings.document.reviewTitle}</Text>
            {uploadedDoc.fields.map((field) => {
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
                        {Math.round(field.confidence * 100)}%
                      </Text>
                    </View>
                  </View>
                  <TextInput
                    style={styles.fieldInput}
                    value={field.value}
                    onChangeText={(txt: string) => updateField(field.id, txt)}
                  />
                  {field.helperNote ? (
                    <Text style={styles.helperNote}>{field.helperNote}</Text>
                  ) : null}
                </View>
              );
            })}

            <TouchableOpacity style={styles.checkRow} onPress={toggleConfirm}>
              <Ionicons
                name={uploadedDoc.confirmed ? 'checkbox' : 'square-outline'}
                size={22}
                color={COLORS.primary}
              />
              <Text style={styles.checkLabel}>{strings.document.confirmCheckbox}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmBtn, !uploadedDoc.confirmed && styles.confirmBtnDisabled]}
              disabled={!uploadedDoc.confirmed}
              onPress={onConfirmToReport}
            >
              <Text style={styles.confirmBtnText}>{strings.document.confirmButton}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Subscriber Private Document Vault */}
      <View style={styles.vaultCard}>
        <View style={styles.vaultHeader}>
          <Ionicons
            name={canUseVault ? 'folder-open-outline' : 'lock-closed-outline'}
            size={18}
            color={COLORS.primary}
          />
          <Text style={styles.vaultTitle}>{strings.document.vaultTitle}</Text>
        </View>
        <Text style={styles.vaultSub}>
          {canUseVault
            ? 'Save verified document details once and reuse them across future schemes. Aadhaar, PAN & bank numbers are redacted automatically.'
            : 'Plus & CSC Partner subscribers can store verified document details (Zero-PII) and reuse them in 1 tap on any future scheme.'}
        </Text>

        {canUseVault && uploadedDoc && (
          <>
            <Text style={styles.categoryLabel}>{strings.document.categoryLabel}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryRow}
            >
              {MOBILE_DOC_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[styles.catChip, active && styles.catChipActive]}
                    onPress={() => setSelectedCategory(cat.id)}
                  >
                    <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                      {getMobileDocCategoryLabel(cat.id, language.code)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}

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
                    {getMobileDocCategoryLabel(doc.category, language.code)} · {doc.fields.length}{' '}
                    fields · {doc.savedAtLabel}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.vaultUseBtn}
                  onPress={() => handleLoadVaultDoc(doc)}
                >
                  <Text style={styles.vaultUseBtnText}>{strings.document.loadVault}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onDeleteFromVault(doc.id)}>
                  <Ionicons name="trash-outline" size={16} color={COLORS.error} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.vaultEmptyText}>{strings.document.vaultEmpty}</Text>
        )}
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
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADII.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  sampleBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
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
    gap: 5,
  },
  excerptHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  excerptActions: { flexDirection: 'row', gap: 6 },
  miniChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  miniChipText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  fileMetaLine: { fontSize: 11, color: COLORS.onSurfaceVariant, fontWeight: '600' },
  eyebrow: { fontSize: 11, fontWeight: '700', color: COLORS.primary, flexShrink: 1 },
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
  helperNote: { fontSize: 11, color: COLORS.onSurfaceVariant },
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
  categoryLabel: { fontSize: 11, fontWeight: '700', color: COLORS.onSurfaceVariant },
  categoryRow: { flexDirection: 'row', gap: 6 },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.outlineVariant,
    backgroundColor: COLORS.surfaceLow,
  },
  catChipActive: { backgroundColor: COLORS.primaryTint, borderColor: COLORS.primary },
  catChipText: { fontSize: 11, fontWeight: '600', color: COLORS.onSurfaceVariant },
  catChipTextActive: { color: COLORS.primary, fontWeight: '700' },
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
  vaultEmptyText: { fontSize: 11, color: COLORS.onSurfaceVariant, fontStyle: 'italic' },
});
