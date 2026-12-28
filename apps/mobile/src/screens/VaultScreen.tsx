import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  Platform,
} from "react-native";
import type { SavedQRModel } from "../storage/vault";
import { COLORS, FONTS } from "../theme";

type FilterCategory = "all" | "board" | "text" | "custom";

interface VaultScreenProps {
  models: SavedQRModel[];
  activeHash?: string;
  onRunModel: (item: SavedQRModel) => void;
  onShowQr: (item: SavedQRModel) => void;
  onEditInStudio: (item: SavedQRModel) => void;
  onDeleteModel: (hash: string) => void;
  onRestoreBuiltins: () => void;
  onGoScan: () => void;
  onGoStudio: () => void;
}

export const VaultScreen: React.FC<VaultScreenProps> = ({
  models,
  activeHash,
  onRunModel,
  onShowQr,
  onEditInStudio,
  onDeleteModel,
  onRestoreBuiltins,
  onGoScan,
  onGoStudio,
}) => {
  const [filter, setFilter] = useState<FilterCategory>("all");

  const filtered = useMemo(() => {
    return models.filter((m) => {
      if (filter === "board") return m.manifest.kind === "board-15x15";
      if (filter === "text") return m.manifest.kind !== "board-15x15";
      if (filter === "custom") return m.source !== "builtin";
      return true;
    });
  }, [models, filter]);

  const confirmDelete = (item: SavedQRModel) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(`确定从本地删除「${item.manifest.name}」吗？`)) {
        onDeleteModel(item.hash);
      }
      return;
    }
    Alert.alert(
      "删除本地模型",
      `确定从设备本地模型库移除「${item.manifest.name}」？`,
      [
        { text: "取消", style: "cancel" },
        { text: "删除", style: "destructive", onPress: () => onDeleteModel(item.hash) },
      ]
    );
  };

  const totalCompressedBytes = useMemo(
    () => models.reduce((acc, item) => acc + item.compressedBytes, 0),
    [models]
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Instrument Summary Header */}
      <View style={styles.heroBezel}>
        <View style={styles.heroTopRow}>
          <View style={styles.ledBadge}>
            <View style={styles.ledDot} />
            <Text style={styles.ledText}>100% 离线本地模型库</Text>
          </View>
          <Text style={styles.heroTelemetry}>
            {models.length} 款模型 · {(totalCompressedBytes / 1024).toFixed(1)} KB
          </Text>
        </View>
        <Text style={styles.heroTitle}>单码即模型，扫码直接跑</Text>
        <Text style={styles.heroDesc}>
          每款垂直微模型（语种识别、循环 Transformer 五子棋、意图分流等）完整编码于单张静态二维码内（≤2,858 B），零网络依赖，支持跨设备离线互扫与本地持久化。
        </Text>
        <View style={styles.heroActions}>
          <Pressable onPress={onGoScan} style={styles.scanCtaBtn}>
            <Text style={styles.scanCtaText}>⌖ 扫码直接运行</Text>
          </Pressable>
          <Pressable onPress={onGoStudio} style={styles.studioCtaBtn}>
            <Text style={styles.studioCtaText}>＋ 编码新模型</Text>
          </Pressable>
        </View>
      </View>

      {/* Filter Bar */}
      <View style={styles.filterRow}>
        {(
          [
            ["all", `全部 (${models.length})`],
            ["board", "棋类博弈"],
            ["text", "文本分类"],
            ["custom", "扫码/自建"],
          ] as Array<[FilterCategory, string]>
        ).map(([key, label]) => {
          const active = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => setFilter(key)}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Model Cards */}
      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>当前分类下暂无模型</Text>
          <Text style={styles.emptyDesc}>
            可通过「扫码即跑」扫描他人的模型二维码保存，或在「编码建码」中自建垂直微模型。
          </Text>
          <Pressable onPress={onRestoreBuiltins} style={styles.restoreBtn}>
            <Text style={styles.restoreBtnText}>恢复预置垂直模型</Text>
          </Pressable>
        </View>
      ) : (
        filtered.map((item) => {
          const isBoard = item.manifest.kind === "board-15x15";
          const isRunning = item.hash === activeHash;
          const pct = (item.capacityRatio * 100).toFixed(1);

          return (
            <View
              key={item.hash}
              style={[styles.card, isRunning && styles.cardActive]}
            >
              <View style={styles.cardTop}>
                <View style={styles.badgeGroup}>
                  <View style={[styles.domainBadge, isBoard ? styles.boardBadge : styles.textBadge]}>
                    <Text style={styles.domainBadgeText}>
                      {isBoard ? "15×15 棋盘" : "文本微模型"}
                    </Text>
                  </View>
                  <View style={styles.engineBadge}>
                    <Text style={styles.engineBadgeText}>
                      {item.manifest.engine === "looped-wsp" ? "LoopedWSP" : "JS-Micro"}
                    </Text>
                  </View>
                  {item.source !== "builtin" && (
                    <View style={styles.sourceBadge}>
                      <Text style={styles.sourceBadgeText}>
                        {item.source === "scanned" ? "扫码保存" : "自建编码"}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={styles.hashCode}>#{item.hash}</Text>
              </View>

              <Text style={styles.cardTitle}>{item.manifest.name}</Text>
              <Text style={styles.cardDesc}>{item.manifest.desc}</Text>

              {/* Single-QR Byte Budget Mini Gauge */}
              <View style={styles.budgetRow}>
                <View style={styles.budgetLabelRow}>
                  <Text style={styles.budgetText}>
                    单码体积: {item.compressedBytes} B / {item.maxCompressedBytes} B ({pct}%)
                  </Text>
                  <Text style={styles.budgetText}>
                    QR v{item.estimatedQrVersion}-{item.recommendedEcLevel}
                  </Text>
                </View>
                <View style={styles.budgetBarBg}>
                  <View
                    style={[
                      styles.budgetBarFill,
                      {
                        width: `${Math.min(100, item.capacityRatio * 100)}%`,
                        backgroundColor:
                          item.capacityRatio > 0.9 ? COLORS.amber : COLORS.emerald,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Card Action Strip */}
              <View style={styles.cardActions}>
                <Pressable
                  onPress={() => onRunModel(item)}
                  style={styles.runBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.runBtnText}>▶ 立即运行</Text>
                </Pressable>

                <Pressable
                  onPress={() => onShowQr(item)}
                  style={styles.qrBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.qrBtnText}>▣ 模型二维码</Text>
                </Pressable>

                <Pressable
                  onPress={() => onEditInStudio(item)}
                  style={styles.iconBtn}
                  accessibilityLabel="克隆到编码器"
                >
                  <Text style={styles.iconBtnText}>编辑</Text>
                </Pressable>

                <Pressable
                  onPress={() => confirmDelete(item)}
                  style={styles.deleteBtn}
                  accessibilityLabel="删除本地模型"
                >
                  <Text style={styles.deleteBtnText}>删除</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}

      {models.length < 5 && (
        <Pressable onPress={onRestoreBuiltins} style={styles.footerRestoreBtn}>
          <Text style={styles.footerRestoreText}>↻ 一键补全预置 5 款垂直微模型</Text>
        </Pressable>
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
    paddingBottom: 32,
    gap: 14,
  },
  heroBezel: {
    backgroundColor: COLORS.bezel,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  ledBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.bezelElevated,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  ledDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.emerald,
  },
  ledText: {
    color: COLORS.inkOnDark,
    fontSize: 11,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  heroTelemetry: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
    fontFamily: FONTS.mono,
  },
  heroTitle: {
    color: COLORS.inkOnDark,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  heroDesc: {
    color: COLORS.inkMutedOnDark,
    fontSize: 12,
    lineHeight: 18,
  },
  heroActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  scanCtaBtn: {
    flex: 1,
    backgroundColor: COLORS.accent,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
  },
  scanCtaText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  studioCtaBtn: {
    flex: 1,
    backgroundColor: COLORS.bezelElevated,
    paddingVertical: 11,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
    alignItems: "center",
  },
  studioCtaText: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: "700",
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterPillActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  filterPillTextActive: {
    color: "#FFFFFF",
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  cardActive: {
    borderColor: COLORS.accent,
    borderWidth: 1.5,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  badgeGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  domainBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  boardBadge: {
    backgroundColor: COLORS.amberSoft,
  },
  textBadge: {
    backgroundColor: COLORS.emeraldSoft,
  },
  domainBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
  },
  engineBadge: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  engineBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.inkSecondary,
    fontFamily: FONTS.mono,
  },
  sourceBadge: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  sourceBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.accent,
  },
  hashCode: {
    fontSize: 11,
    color: COLORS.inkMuted,
    fontFamily: FONTS.mono,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.ink,
  },
  cardDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 18,
  },
  budgetRow: {
    backgroundColor: COLORS.bg,
    borderRadius: 8,
    padding: 9,
    gap: 6,
  },
  budgetLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  budgetText: {
    fontSize: 11,
    color: COLORS.inkSecondary,
    fontFamily: FONTS.mono,
  },
  budgetBarBg: {
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.surfaceSubtle,
    overflow: "hidden",
  },
  budgetBarFill: {
    height: "100%",
    borderRadius: 3,
  },
  cardActions: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    flexWrap: "wrap",
  },
  runBtn: {
    flex: 1.3,
    minWidth: 105,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  runBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  qrBtn: {
    flex: 1.2,
    minWidth: 100,
    backgroundColor: COLORS.bezel,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  qrBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  iconBtn: {
    paddingVertical: 10,
    paddingHorizontal: 11,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  iconBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  deleteBtn: {
    paddingVertical: 10,
    paddingHorizontal: 11,
    borderRadius: 8,
    backgroundColor: COLORS.dangerSoft,
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.danger,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.ink,
  },
  emptyDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    textAlign: "center",
    lineHeight: 18,
  },
  restoreBtn: {
    marginTop: 6,
    backgroundColor: COLORS.bezel,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  restoreBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  footerRestoreBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: "center",
  },
  footerRestoreText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
});
