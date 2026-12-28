import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import {
  MICRO_LANGID_MODEL,
  type QRModelManifest,
} from "@qrmodel/core";
import {
  buildSavedModelEntry,
  deleteModelFromVault,
  loadVaultModels,
  loadVaultSettings,
  restoreBuiltinModels,
  saveVaultSettings,
  upsertModelInVault,
  type SavedQRModel,
} from "./src/storage/vault";
import { VaultScreen } from "./src/screens/VaultScreen";
import { ScanScreen } from "./src/screens/ScanScreen";
import { RunnerScreen } from "./src/screens/RunnerScreen";
import { StudioScreen } from "./src/screens/StudioScreen";
import { QRShareModal } from "./src/components/QRShareModal";
import { COLORS, FONTS } from "./src/theme";

type TabKey = "vault" | "scan" | "runner" | "studio";

export default function App() {
  const [tab, setTab] = useState<TabKey>("vault");
  const [vaultModels, setVaultModels] = useState<SavedQRModel[]>(() => [
    buildSavedModelEntry(MICRO_LANGID_MODEL, "builtin"),
  ]);
  const [activeModel, setActiveModel] = useState<SavedQRModel>(() =>
    buildSavedModelEntry(MICRO_LANGID_MODEL, "builtin")
  );
  const [studioSeed, setStudioSeed] = useState<QRModelManifest | null>(null);
  const [qrModalItem, setQrModalItem] = useState<SavedQRModel | null>(null);
  const [autoSaveOnScan, setAutoSaveOnScan] = useState<boolean>(true);
  const [justScanned, setJustScanned] = useState<boolean>(false);

  useEffect(() => {
    (async () => {
      const [loadedModels, settings] = await Promise.all([
        loadVaultModels(),
        loadVaultSettings(),
      ]);
      setVaultModels(loadedModels);
      if (loadedModels.length > 0) {
        setActiveModel(loadedModels[0]);
      }
      setAutoSaveOnScan(settings.autoSaveOnScan);
    })();
  }, []);

  const isSavedInVault = useMemo(
    () => vaultModels.some((m) => m.hash === activeModel.hash),
    [vaultModels, activeModel.hash]
  );

  const handleToggleAutoSave = async (next: boolean) => {
    setAutoSaveOnScan(next);
    await saveVaultSettings({ autoSaveOnScan: next });
  };

  const handleRunFromVault = (item: SavedQRModel) => {
    setJustScanned(false);
    setActiveModel(item);
    setTab("runner");
  };

  const handleScannedPayload = async (qrPayload: string) => {
    const entry = buildSavedModelEntry(qrPayload, "scanned");
    if (autoSaveOnScan) {
      const { next, entry: saved } = await upsertModelInVault(
        vaultModels,
        qrPayload,
        "scanned"
      );
      setVaultModels(next);
      setActiveModel(saved);
    } else {
      setActiveModel(entry);
    }
    setJustScanned(true);
    setTab("runner");
  };

  const handleSaveTransientModel = async (item: SavedQRModel) => {
    const { next, entry } = await upsertModelInVault(
      vaultModels,
      item.manifest,
      item.source === "builtin" ? "builtin" : "scanned"
    );
    setVaultModels(next);
    setActiveModel(entry);
    setJustScanned(true);
  };

  const handleDeleteModel = async (hash: string) => {
    const next = await deleteModelFromVault(vaultModels, hash);
    setVaultModels(next);
    if (activeModel.hash === hash && next.length > 0) {
      setActiveModel(next[0]);
    }
  };

  const handleRestoreBuiltins = async () => {
    const next = await restoreBuiltinModels(vaultModels);
    setVaultModels(next);
  };

  const handleEditInStudio = (item: SavedQRModel) => {
    setStudioSeed(item.manifest);
    setTab("studio");
  };

  const handleStudioPreviewQr = (manifest: QRModelManifest) => {
    const entry = buildSavedModelEntry(manifest, "studio");
    setQrModalItem(entry);
  };

  const handleStudioSaveAndRun = async (manifest: QRModelManifest) => {
    const { next, entry } = await upsertModelInVault(vaultModels, manifest, "studio");
    setVaultModels(next);
    setActiveModel(entry);
    setJustScanned(false);
    setTab("runner");
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeRoot} edges={["top", "left", "right", "bottom"]}>
        <StatusBar style="dark" />
        <View style={styles.appShell}>
          {/* Top Instrument Brand Bar */}
          <View style={styles.topBar}>
            <View style={styles.brandRow}>
              <View style={styles.logoMark}>
                <Text style={styles.logoMarkText}>QR</Text>
              </View>
              <View>
                <Text style={styles.brandTitle}>QRModel</Text>
                <Text style={styles.brandSub}>单二维码离线垂直微模型运行时 · iOS & Android</Text>
              </View>
            </View>
            <View style={styles.offlinePill}>
              <View style={styles.offlineLed} />
              <Text style={styles.offlinePillText}>OFFLINE</Text>
            </View>
          </View>

          {/* Main Active Screen */}
          <View style={styles.screenArea}>
            {tab === "vault" && (
              <VaultScreen
                models={vaultModels}
                activeHash={activeModel.hash}
                onRunModel={handleRunFromVault}
                onShowQr={(item) => setQrModalItem(item)}
                onEditInStudio={handleEditInStudio}
                onDeleteModel={handleDeleteModel}
                onRestoreBuiltins={handleRestoreBuiltins}
                onGoScan={() => setTab("scan")}
                onGoStudio={() => {
                  setStudioSeed(null);
                  setTab("studio");
                }}
              />
            )}

            {tab === "scan" && (
              <ScanScreen
                autoSaveOnScan={autoSaveOnScan}
                onToggleAutoSave={handleToggleAutoSave}
                onScannedPayload={handleScannedPayload}
              />
            )}

            {tab === "runner" && (
              <RunnerScreen
                activeModel={activeModel}
                vaultModels={vaultModels}
                isSavedInVault={isSavedInVault}
                justScanned={justScanned}
                onSaveToVault={handleSaveTransientModel}
                onSelectModel={(m) => {
                  setJustScanned(false);
                  setActiveModel(m);
                }}
                onShowQr={(item) => setQrModalItem(item)}
              />
            )}

            {tab === "studio" && (
              <StudioScreen
                initialManifest={studioSeed}
                onPreviewQr={handleStudioPreviewQr}
                onSaveAndRun={handleStudioSaveAndRun}
              />
            )}
          </View>

          {/* Tactile Bottom Navigation Bar */}
          <View style={styles.tabBar}>
            {(
              [
                ["vault", "▣", "本地模型库"],
                ["scan", "⌖", "扫码即跑"],
                ["runner", "▶", "运行器"],
                ["studio", "＋", "编码建码"],
              ] as Array<[TabKey, string, string]>
            ).map(([key, glyph, label]) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  style={[styles.tabItem, active && styles.tabItemActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.tabGlyph, active && styles.tabGlyphActive]}>
                    {glyph}
                  </Text>
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Offline Face-to-Face QR Code Modal */}
          <QRShareModal
            visible={qrModalItem !== null}
            item={qrModalItem}
            onClose={() => setQrModalItem(null)}
            onRunModel={handleRunFromVault}
          />
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
  },
  appShell: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? 560 : undefined,
    backgroundColor: COLORS.bg,
    borderLeftWidth: Platform.OS === "web" ? 1 : 0,
    borderRightWidth: Platform.OS === "web" ? 1 : 0,
    borderColor: COLORS.border,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: COLORS.bezel,
    alignItems: "center",
    justifyContent: "center",
  },
  logoMarkText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    fontFamily: FONTS.mono,
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.ink,
    letterSpacing: -0.3,
  },
  brandSub: {
    fontSize: 10.5,
    color: COLORS.inkMuted,
  },
  offlinePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.emeraldSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.emerald,
  },
  offlineLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.emerald,
  },
  offlinePillText: {
    color: COLORS.emerald,
    fontSize: 10,
    fontWeight: "800",
    fontFamily: FONTS.mono,
  },
  screenArea: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 7,
    gap: 6,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabItemActive: {
    backgroundColor: COLORS.bezel,
  },
  tabGlyph: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.inkSecondary,
  },
  tabGlyphActive: {
    color: COLORS.accent,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  tabLabelActive: {
    color: "#FFFFFF",
  },
});
