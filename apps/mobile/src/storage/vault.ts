import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  BUILTIN_VERTICAL_MODELS,
  decodeModelFromQR,
  encodeModelToQR,
  type QREcLevel,
  type QRModelManifest,
} from "@qrmodel/core";

const VAULT_STORAGE_KEY = "@qrmodel/vault/v1";
const SETTINGS_STORAGE_KEY = "@qrmodel/settings/v1";

export type ModelSource = "builtin" | "scanned" | "studio";

export interface SavedQRModel {
  hash: string;
  manifest: QRModelManifest;
  qrString: string;
  compressedBytes: number;
  maxCompressedBytes: number;
  alphanumChars: number;
  capacityRatio: number;
  estimatedQrVersion: number;
  recommendedEcLevel: QREcLevel;
  source: ModelSource;
  savedAt: number;
}

export interface VaultSettings {
  autoSaveOnScan: boolean;
}

export function buildSavedModelEntry(
  manifestOrQr: QRModelManifest | string,
  source: ModelSource,
  savedAt = Date.now()
): SavedQRModel {
  const manifest =
    typeof manifestOrQr === "string" ? decodeModelFromQR(manifestOrQr).manifest : manifestOrQr;
  const encoded = encodeModelToQR(manifest);
  return {
    hash: encoded.hash,
    manifest: encoded.manifest,
    qrString: encoded.qrString,
    compressedBytes: encoded.compressedBytes,
    maxCompressedBytes: encoded.maxCompressedBytes,
    alphanumChars: encoded.alphanumChars,
    capacityRatio: encoded.capacityRatio,
    estimatedQrVersion: encoded.estimatedQrVersion,
    recommendedEcLevel: encoded.recommendedEcLevel,
    source,
    savedAt,
  };
}

function buildInitialSeedModels(): SavedQRModel[] {
  const now = Date.now();
  return BUILTIN_VERTICAL_MODELS.map((m, idx) =>
    buildSavedModelEntry(m, "builtin", now - idx * 1000)
  );
}

export async function loadVaultModels(): Promise<SavedQRModel[]> {
  try {
    const raw = await AsyncStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) {
      const seeded = buildInitialSeedModels();
      await AsyncStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as SavedQRModel[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const seeded = buildInitialSeedModels();
      await AsyncStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return parsed;
  } catch {
    return buildInitialSeedModels();
  }
}

export async function persistVaultModels(models: SavedQRModel[]): Promise<void> {
  await AsyncStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(models));
}

export async function upsertModelInVault(
  current: SavedQRModel[],
  manifestOrQr: QRModelManifest | string,
  source: ModelSource
): Promise<{ next: SavedQRModel[]; entry: SavedQRModel; isNew: boolean }> {
  const entry = buildSavedModelEntry(manifestOrQr, source);
  const existingIdx = current.findIndex(
    (item) => item.hash === entry.hash || item.manifest.id === entry.manifest.id
  );
  let next: SavedQRModel[];
  let isNew = true;
  if (existingIdx >= 0) {
    isNew = current[existingIdx].hash !== entry.hash;
    next = [...current];
    next[existingIdx] = entry;
  } else {
    next = [entry, ...current];
  }
  await persistVaultModels(next);
  return { next, entry, isNew };
}

export async function deleteModelFromVault(
  current: SavedQRModel[],
  hash: string
): Promise<SavedQRModel[]> {
  const next = current.filter((m) => m.hash !== hash);
  await persistVaultModels(next);
  return next;
}

export async function restoreBuiltinModels(current: SavedQRModel[]): Promise<SavedQRModel[]> {
  const seeds = buildInitialSeedModels();
  const customOnly = current.filter(
    (item) => !seeds.some((s) => s.manifest.id === item.manifest.id || s.hash === item.hash)
  );
  const next = [...customOnly, ...seeds];
  await persistVaultModels(next);
  return next;
}

export async function loadVaultSettings(): Promise<VaultSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { autoSaveOnScan: true };
    const parsed = JSON.parse(raw) as Partial<VaultSettings>;
    return {
      autoSaveOnScan: parsed.autoSaveOnScan ?? true,
    };
  } catch {
    return { autoSaveOnScan: true };
  }
}

export async function saveVaultSettings(settings: VaultSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}
