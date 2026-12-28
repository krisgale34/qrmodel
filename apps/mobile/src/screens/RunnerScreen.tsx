import React from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import type { SavedQRModel } from "../storage/vault";
import { GomokuRunner } from "../components/GomokuRunner";
import { TextModelRunner } from "../components/TextModelRunner";
import { COLORS, FONTS } from "../theme";

interface RunnerScreenProps {
  activeModel: SavedQRModel;
  vaultModels: SavedQRModel[];
  isSavedInVault: boolean;
  justScanned: boolean;
  onSaveToVault: (model: SavedQRModel) => void;
  onSelectModel: (model: SavedQRModel) => void;
  onShowQr: (model: SavedQRModel) => void;
}

export const RunnerScreen: React.FC<RunnerScreenProps> = ({
  activeModel,
  vaultModels,
  isSavedInVault,
  justScanned,
  onSaveToVault,
  onSelectModel,
  onShowQr,
}) => {
  const pct = (activeModel.capacityRatio * 100).toFixed(1);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Quick Model Cartridge Switcher */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.cartridgeStrip}>
          {vaultModels.map((m) => {
            const active = m.hash === activeModel.hash;
            return (
              <Pressable
                key={m.hash}
                onPress={() => onSelectModel(m)}
                style={[styles.cartridgePill, active && styles.cartridgePillActive]}
              >
                <Text
                  style={[
                    styles.cartridgePillText,
                    active && styles.cartridgePillTextActive,
                  ]}
                >
                  {m.manifest.kind === "board-15x15" ? "⚫ " : "⚡ "}
                  {m.manifest.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Post-Scan / Local Persistence Banner */}
      {!isSavedInVault ? (
        <View style={styles.unsavedBanner}>
          <View style={styles.unsavedTextCol}>
            <Text style={styles.unsavedTitle}>⚡ 已从二维码离线载入内存并就绪</Text>
            <Text style={styles.unsavedSub}>
              点击右侧按钮将此模型永久保存到本机离线模型库
            </Text>
          </View>
          <Pressable
            onPress={() => onSaveToVault(activeModel)}
            style={styles.saveNowBtn}
          >
            <Text style={styles.saveNowBtnText}>保存到本地</Text>
          </Pressable>
        </View>
      ) : justScanned ? (
        <View style={styles.savedScanBanner}>
          <Text style={styles.savedScanText}>
            ✓ 扫码加载成功，已自动持久化保存至本地离线模型库
          </Text>
        </View>
      ) : null}

      {/* Active Model Cartridge Card */}
      <View style={styles.modelHeaderCard}>
        <View style={styles.headerTopRow}>
          <View style={styles.titleCol}>
            <View style={styles.metaBadges}>
              <View style={styles.kindTag}>
                <Text style={styles.kindTagText}>
                  {activeModel.manifest.kind === "board-15x15"
                    ? "BOARD 15×15"
                    : activeModel.manifest.kind === "json-fn"
                    ? "JSON MICRO-FN"
                    : "TEXT CLASSIFIER"}
                </Text>
              </View>
              <Text style={styles.byteMeta}>
                {activeModel.compressedBytes} B ({pct}% 单码) · #{activeModel.hash}
              </Text>
            </View>
            <Text style={styles.modelTitle}>{activeModel.manifest.name}</Text>
            <Text style={styles.modelDesc}>{activeModel.manifest.desc}</Text>
          </View>

          <Pressable
            onPress={() => onShowQr(activeModel)}
            style={styles.showQrBtn}
            accessibilityRole="button"
          >
            <Text style={styles.showQrIcon}>▣</Text>
            <Text style={styles.showQrLabel}>二维码</Text>
          </Pressable>
        </View>
      </View>

      {/* Dedicated Vertical Runner Body */}
      {activeModel.manifest.kind === "board-15x15" ? (
        <GomokuRunner manifest={activeModel.manifest} qrString={activeModel.qrString} />
      ) : (
        <TextModelRunner manifest={activeModel.manifest} qrString={activeModel.qrString} />
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: 16,
    paddingBottom: 34,
    gap: 12,
  },
  cartridgeStrip: {
    flexDirection: "row",
    gap: 8,
    paddingBottom: 2,
  },
  cartridgePill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  cartridgePillActive: {
    backgroundColor: COLORS.bezel,
    borderColor: COLORS.bezel,
  },
  cartridgePillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  cartridgePillTextActive: {
    color: "#FFFFFF",
  },
  unsavedBanner: {
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1.5,
    borderColor: COLORS.amber,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  unsavedTextCol: {
    flex: 1,
    gap: 2,
  },
  unsavedTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.ink,
  },
  unsavedSub: {
    fontSize: 11,
    color: COLORS.inkSecondary,
  },
  saveNowBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 8,
  },
  saveNowBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  savedScanBanner: {
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  savedScanText: {
    color: COLORS.emerald,
    fontSize: 12,
    fontWeight: "800",
  },
  modelHeaderCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  titleCol: {
    flex: 1,
    gap: 4,
  },
  metaBadges: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  kindTag: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  kindTagText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.ink,
    fontFamily: FONTS.mono,
  },
  byteMeta: {
    fontSize: 11,
    color: COLORS.inkMuted,
    fontFamily: FONTS.mono,
  },
  modelTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.ink,
  },
  modelDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 17,
  },
  showQrBtn: {
    backgroundColor: COLORS.bezel,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 62,
  },
  showQrIcon: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  showQrLabel: {
    color: COLORS.inkMutedOnDark,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
});
