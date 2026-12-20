import * as FileSystem from 'expo-file-system';
import type { MobileScheme } from './schemes';
import type {
  MobileDataProviderSource,
  MobileMonetizationConfig,
  MobileSavedDoc,
  MobileSubscriptionState,
  MobileUserContact,
} from './monetization';

const memoryStore = new Map<string, string>();

async function readStoredString(fileName: string): Promise<string | null> {
  try {
    const dir = FileSystem.documentDirectory;
    if (!dir) return memoryStore.get(fileName) ?? null;
    const uri = `${dir}${fileName}`;
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(uri);
  } catch {
    return memoryStore.get(fileName) ?? null;
  }
}

async function writeStoredString(fileName: string, content: string): Promise<void> {
  memoryStore.set(fileName, content);
  try {
    const dir = FileSystem.documentDirectory;
    if (!dir) return;
    await FileSystem.writeAsStringAsync(`${dir}${fileName}`, content);
  } catch {
    // Ignore storage write errors on restricted runtimes
  }
}

async function readStoredJson<T>(fileName: string): Promise<T | null> {
  const raw = await readStoredString(fileName);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeStoredJson(fileName: string, value: unknown): Promise<void> {
  try {
    await writeStoredString(fileName, JSON.stringify(value));
  } catch {
    // Ignore serialization errors
  }
}

export interface MobileCachedCatalogSnapshot {
  cachedAtMs: number;
  syncNonce: string;
  ttlMinutes: number;
  activeSource: MobileDataProviderSource;
  schemes: MobileScheme[];
  config: MobileMonetizationConfig;
}

const CATALOG_CACHE_FILE = 'kaamsetu_catalog_bundle_v1.json';
const SUBSCRIPTION_FILE = 'kaamsetu_subscription_v1.json';
const VAULT_FILE = 'kaamsetu_vault_v1.json';
const ANSWERS_FILE = 'kaamsetu_answers_v1.json';
const CONTACT_FILE = 'kaamsetu_contact_v1.json';
const API_URL_FILE = 'kaamsetu_api_url_v1.txt';

export function loadCachedCatalogSnapshot(): Promise<MobileCachedCatalogSnapshot | null> {
  return readStoredJson<MobileCachedCatalogSnapshot>(CATALOG_CACHE_FILE);
}

export function saveCachedCatalogSnapshot(snapshot: MobileCachedCatalogSnapshot): Promise<void> {
  return writeStoredJson(CATALOG_CACHE_FILE, snapshot);
}

export function loadPersistedSubscription(): Promise<MobileSubscriptionState | null> {
  return readStoredJson<MobileSubscriptionState>(SUBSCRIPTION_FILE);
}

export function savePersistedSubscription(sub: MobileSubscriptionState): Promise<void> {
  return writeStoredJson(SUBSCRIPTION_FILE, sub);
}

export function loadPersistedVaultDocs(): Promise<MobileSavedDoc[] | null> {
  return readStoredJson<MobileSavedDoc[]>(VAULT_FILE);
}

export function savePersistedVaultDocs(docs: MobileSavedDoc[]): Promise<void> {
  return writeStoredJson(VAULT_FILE, docs.slice(0, 30));
}

export function loadPersistedAnswers(): Promise<Record<string, Record<string, number>> | null> {
  return readStoredJson<Record<string, Record<string, number>>>(ANSWERS_FILE);
}

export function savePersistedAnswers(answers: Record<string, Record<string, number>>): Promise<void> {
  return writeStoredJson(ANSWERS_FILE, answers);
}

export function loadPersistedContact(): Promise<MobileUserContact | null> {
  return readStoredJson<MobileUserContact>(CONTACT_FILE);
}

export function savePersistedContact(contact: MobileUserContact): Promise<void> {
  return writeStoredJson(CONTACT_FILE, contact);
}

export function loadPersistedApiBaseUrl(): Promise<string | null> {
  return readStoredString(API_URL_FILE);
}

export function savePersistedApiBaseUrl(url: string): Promise<void> {
  return writeStoredString(API_URL_FILE, url);
}
