import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
  Platform,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import QRCode from "qrcode";
import type { SavedQRModel } from "../storage/vault";
import { QRCodeMatrixView } from "./QRCodeMatrixView";
import { COLORS, FONTS } from "../theme";

interface QRShareModalProps {
  visible: boolean;
  item: SavedQRModel | null;
  onClose: () => void;
  onRunModel?: (item: SavedQRModel) => void;
}

export const QRShareModal: React.FC<QRShareModalProps> = ({
  visible,
  item,
  onClose,
  onRunModel,
}) => {
  const { width } = useWindowDimensions();
  const [copied, setCopied] = useState(false);
  const [highDensityExpand, setHighDensityExpand] = useState(false);
  const [downloadedPng, setDownloadedPng] = useState(false);

  if (!item) return null;

  const isDense = item.estimatedQrVersion >= 32;
  const maxCardWidth = Math.min(width - 24, 460);
  const qrSize = highDensityExpand
    ? Math.min(width - 16, 440)
    : Math.min(maxCardWidth - 40, 320);

  const handleCopyPayload = async () => {
    await Clipboard.setStringAsync(item.qrString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPngWeb = async () => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    try {
      const dataUrl = await QRCode.toDataURL(item.qrString, {
        errorCorrectionLevel: item.recommendedEcLevel,
        margin: 4,
        scale: 6,
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${item.manifest.id}-qrm1.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setDownloadedPng(true);
      setTimeout(() => setDownloadedPng(false), 2000);
    } catch {
      // Ignore if canvas unavailable
    }
  };

  const pct = (item.capacityRatio * 100).toFixed(1);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { width: highDensityExpand ? width - 8 : maxCardWidth }]}>
          <ScrollView contentContainerStyle={styles.scrollInner} bounces={false}>
            <View style={styles.headerRow}>
              <View style={styles.titleBlock}>
                <View style={styles.tagRow}>
                  <View style={styles.kindTag}>
                    <Text style={styles.kindTagText}>
                      {item.manifest.kind === "board-15x15" ? "15×15 棋盘模型" : "垂直文本微模型"}
                    </Text>
                  </View>
                  <Text style={styles.hashText}>#{item.hash}</Text>
                </View>
                <Text style={styles.title}>{item.manifest.name}</Text>
                <Text style={styles.subtitle}>{item.manifest.desc}</Text>
              </View>
              <Pressable
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="关闭二维码弹窗"
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </Pressable>
            </View>

            <View style={styles.qrStage}>
              <QRCodeMatrixView
                value={item.qrString}
                size={qrSize}
                ecLevel={item.recommendedEcLevel}
                quietZone={4}
              />
            </View>

            <View style={styles.telemetryBox}>
              <View style={styles.telemetryHeader}>
                <Text style={styles.telemetryLabel}>单码离线载荷容量 (QRM1 · Base45)</Text>
                <Text style={styles.telemetryValue}>
                  {item.compressedBytes} B / {item.maxCompressedBytes} B ({pct}%)
                </Text>
              </View>
              <View style={styles.meterTrack}>
                <View
                  style={[
                    styles.meterFill,
                    {
                      width: `${Math.min(100, item.capacityRatio * 100)}%`,
                      backgroundColor:
                        item.capacityRatio > 0.9 ? COLORS.amber : COLORS.emerald,
                    },
                  ]}
                />
              </View>
              <View style={styles.metaGrid}>
                <Text style={styles.metaItem}>
                  规格: QR v{item.estimatedQrVersion}-{item.recommendedEcLevel}
                </Text>
                <Text style={styles.metaItem}>字符: {item.alphanumChars} / 4296</Text>
                <Text style={styles.metaItem}>校验: CRC-16</Text>
              </View>
            </View>

            <Text style={styles.offlineHint}>
              100% 离线自包含模型码：另一部 iOS / Android 设备打开「扫码即跑」对准上方二维码，无需联网即可直接加载推理并保存到本地。
              {isDense ? "（高密度矩阵建议点击下方「全宽放大」提升对焦速度）" : ""}
            </Text>

            <View style={styles.actionsRow}>
              <Pressable
                onPress={() => setHighDensityExpand((v) => !v)}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>
                  {highDensityExpand ? "标准尺寸" : "全宽放大"}
                </Text>
              </Pressable>

              <Pressable onPress={handleCopyPayload} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>
                  {copied ? "✓ 已复制载荷" : "复制 QRM1 码"}
                </Text>
              </Pressable>

              {Platform.OS === "web" && (
                <Pressable onPress={handleDownloadPngWeb} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryBtnText}>
                    {downloadedPng ? "✓ 已保存图片" : "保存 PNG"}
                  </Text>
                </Pressable>
              )}
            </View>

            {onRunModel && (
              <Pressable
                onPress={() => {
                  onClose();
                  onRunModel(item);
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>▶ 直接在此设备运行该模型</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(18, 18, 16, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    maxHeight: "94%",
    overflow: "hidden",
  },
  scrollInner: {
    padding: 18,
    gap: 14,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    gap: 4,
  },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  kindTag: {
    backgroundColor: COLORS.bezel,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  kindTagText: {
    color: COLORS.inkOnDark,
    fontSize: 11,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  hashText: {
    color: COLORS.inkMuted,
    fontSize: 11,
    fontFamily: FONTS.mono,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 17,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.ink,
  },
  qrStage: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  telemetryBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  telemetryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
  },
  telemetryLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  telemetryValue: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.ink,
    fontFamily: FONTS.mono,
  },
  meterTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceSubtle,
    overflow: "hidden",
  },
  meterFill: {
    height: "100%",
    borderRadius: 4,
  },
  metaGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  metaItem: {
    fontSize: 11,
    color: COLORS.inkMuted,
    fontFamily: FONTS.mono,
  },
  offlineHint: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  secondaryBtn: {
    flex: 1,
    minWidth: 100,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  primaryBtn: {
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: COLORS.accent,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
