import React, { useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  Switch,
  StyleSheet,
  Platform,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import jsQR from "jsqr";
import {
  BUILTIN_VERTICAL_MODELS,
  decodeModelFromQR,
  encodeModelToQR,
} from "@qrmodel/core";
import { COLORS, FONTS } from "../theme";

interface ScanScreenProps {
  autoSaveOnScan: boolean;
  onToggleAutoSave: (next: boolean) => void;
  onScannedPayload: (qrPayload: string) => void;
}

export const ScanScreen: React.FC<ScanScreenProps> = ({
  autoSaveOnScan,
  onToggleAutoSave,
  onScannedPayload,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [cameraActive, setCameraActive] = useState(Platform.OS !== "web");
  const [pasteInput, setPasteInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const scanLockRef = useRef<number>(0);

  const handleRawDecode = (raw: string, sourceLabel: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const decoded = decodeModelFromQR(raw);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setStatusMsg(
        `✓ ${sourceLabel}成功解析「${decoded.manifest.name}」(${decoded.compressedBytes} B)`
      );
      onScannedPayload(raw.trim());
    } catch (err) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setErrorMsg(
        err instanceof Error
          ? `无法识别模型二维码：${err.message}`
          : "无法识别该二维码，请确认其为 QRM1: 离线模型二维码"
      );
    }
  };

  const handleCameraBarcode = ({ data }: { data: string }) => {
    const now = Date.now();
    if (now - scanLockRef.current < 1600) return;
    scanLockRef.current = now;
    handleRawDecode(data, "相机扫码");
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (!clip || !clip.trim()) {
        setErrorMsg("剪贴板为空，请先复制 QRM1:... 模型载荷");
        return;
      }
      setPasteInput(clip.trim());
      handleRawDecode(clip.trim(), "剪贴板读取");
    } catch {
      setErrorMsg("读取剪贴板失败，请直接粘贴到下方输入框");
    }
  };

  const handlePickQrImageWeb = () => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const found = jsQR(imageData.data, imageData.width, imageData.height);
          if (found && found.data) {
            handleRawDecode(found.data, "二维码图片识别");
          } else {
            setErrorMsg("未能从该图片中检测出清晰的二维码图案，请尝试更高分辨率截图");
          }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Viewfinder Bezel */}
      <View style={styles.scannerCard}>
        <View style={styles.scannerHeader}>
          <View>
            <Text style={styles.scannerTitle}>离线模型二维码扫描器</Text>
            <Text style={styles.scannerSub}>
              对准任意 QRM1 单张模型二维码，无需联网即刻解压运行
            </Text>
          </View>
          {Platform.OS === "web" && (
            <Pressable
              onPress={() => setCameraActive((v) => !v)}
              style={styles.toggleCamBtn}
            >
              <Text style={styles.toggleCamText}>
                {cameraActive ? "关闭摄像头" : "开启摄像头"}
              </Text>
            </Pressable>
          )}
        </View>

        {cameraActive ? (
          !permission ? (
            <View style={styles.permBox}>
              <Text style={styles.permText}>正在检查相机权限…</Text>
            </View>
          ) : !permission.granted ? (
            <View style={styles.permBox}>
              <Text style={styles.permTitle}>需要相机权限以扫描模型二维码</Text>
              <Text style={styles.permText}>
                所有二维码解码均在设备本地离线完成，不上传任何画面。
              </Text>
              <Pressable onPress={requestPermission} style={styles.grantBtn}>
                <Text style={styles.grantBtnText}>授权开启相机扫码</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.cameraStage}>
              <CameraView
                style={styles.cameraView}
                facing="back"
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={handleCameraBarcode}
              />
              {/* Tactile Corner Reticle Overlay */}
              <View style={styles.reticleOverlay} pointerEvents="none">
                <View style={styles.reticleBox}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
                <Text style={styles.reticleCaption}>将模型二维码置于取景框内自动识别</Text>
              </View>
              {Platform.OS !== "web" && (
                <Pressable
                  onPress={() => setTorch((t) => !t)}
                  style={[styles.torchBtn, torch && styles.torchBtnActive]}
                >
                  <Text style={styles.torchBtnText}>{torch ? "⚡ 补光已开" : "补光灯"}</Text>
                </Pressable>
              )}
            </View>
          )
        ) : (
          <View style={styles.permBox}>
            <Text style={styles.permTitle}>支持相机直扫 / 二维码图片解码 / 载荷直读</Text>
            <Text style={styles.permText}>
              在 iOS 与 Android 真机上默认启用原生后置相机极速扫码；也可直接上传保存的二维码 PNG 图片或粘贴 QRM1 载荷离线加载。
            </Text>
            <View style={styles.webQuickRow}>
              <Pressable onPress={() => setCameraActive(true)} style={styles.grantBtn}>
                <Text style={styles.grantBtnText}>启用摄像头扫码</Text>
              </Pressable>
              {Platform.OS === "web" && (
                <Pressable onPress={handlePickQrImageWeb} style={styles.uploadImgBtn}>
                  <Text style={styles.uploadImgBtnText}>🖼 从图片识别二维码</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {/* Auto-save toggle */}
        <View style={styles.autoSaveRow}>
          <View style={styles.autoSaveTextCol}>
            <Text style={styles.autoSaveLabel}>扫码后自动保存到本地模型库</Text>
            <Text style={styles.autoSaveHint}>
              关闭时扫码也会立即运行，并可在运行页手动点击保存
            </Text>
          </View>
          <Switch
            value={autoSaveOnScan}
            onValueChange={onToggleAutoSave}
            trackColor={{ false: "#44423C", true: COLORS.emerald }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>

      {errorMsg && (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorBannerText}>{errorMsg}</Text>
        </View>
      )}

      {statusMsg && (
        <View style={styles.okBanner}>
          <Text style={styles.okBannerText}>{statusMsg}</Text>
        </View>
      )}

      {/* Paste / Image Decode Fallback */}
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>二维码载荷 / 图片离线解码</Text>
          <View style={styles.inlineBtns}>
            {Platform.OS === "web" && (
              <Pressable onPress={handlePickQrImageWeb} style={styles.miniActionBtn}>
                <Text style={styles.miniActionText}>识别二维码图片</Text>
              </Pressable>
            )}
            <Pressable onPress={handlePasteClipboard} style={styles.miniActionBtn}>
              <Text style={styles.miniActionText}>读取剪贴板</Text>
            </Pressable>
          </View>
        </View>

        <TextInput
          value={pasteInput}
          onChangeText={setPasteInput}
          placeholder="粘贴 QRM1:... 离线二维码编码字符串"
          placeholderTextColor={COLORS.inkMuted}
          multiline
          numberOfLines={3}
          autoCapitalize="characters"
          autoCorrect={false}
          style={styles.payloadInput}
        />

        <Pressable
          onPress={() => handleRawDecode(pasteInput, "载荷解码")}
          disabled={!pasteInput.trim()}
          style={[styles.decodeBtn, !pasteInput.trim() && styles.decodeBtnDisabled]}
        >
          <Text style={styles.decodeBtnText}>⚡ 解码并立即运行模型</Text>
        </Pressable>
      </View>

      {/* Simulator 1-Tap Real QR Scan Loopback */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>真码回环实测（模拟扫码即跑全链路）</Text>
        <Text style={styles.panelDesc}>
          点击下方任意模型，将实时生成其真实 QRM1 Base45 二维码数据帧并执行完整的 CRC-16 校验、Inflate 解压与运行跳转：
        </Text>
        <View style={styles.simChipsWrap}>
          {BUILTIN_VERTICAL_MODELS.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => {
                const enc = encodeModelToQR(m);
                setPasteInput(enc.qrString);
                handleRawDecode(enc.qrString, "模拟扫码");
              }}
              style={styles.simChip}
            >
              <Text style={styles.simChipTitle}>⌖ 扫入 {m.name}</Text>
            </Pressable>
          ))}
        </View>
      </View>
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
  scannerCard: {
    backgroundColor: COLORS.bezel,
    borderRadius: 16,
    padding: 15,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  scannerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  scannerTitle: {
    color: COLORS.inkOnDark,
    fontSize: 17,
    fontWeight: "800",
  },
  scannerSub: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
    marginTop: 2,
  },
  toggleCamBtn: {
    backgroundColor: COLORS.bezelElevated,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  toggleCamText: {
    color: COLORS.inkOnDark,
    fontSize: 11,
    fontWeight: "700",
  },
  cameraStage: {
    height: 290,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#0B0B0A",
    position: "relative",
  },
  cameraView: {
    flex: 1,
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  reticleBox: {
    width: 205,
    height: 205,
    position: "relative",
  },
  corner: {
    position: "absolute",
    width: 26,
    height: 26,
    borderColor: COLORS.accent,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 6,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 6,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 6,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 6,
  },
  reticleCaption: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: "rgba(0,0,0,0.62)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  torchBtn: {
    position: "absolute",
    right: 12,
    bottom: 12,
    backgroundColor: "rgba(22,22,20,0.82)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  torchBtnActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  torchBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  permBox: {
    backgroundColor: COLORS.bezelElevated,
    borderRadius: 12,
    padding: 18,
    alignItems: "center",
    gap: 10,
  },
  permTitle: {
    color: COLORS.inkOnDark,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },
  permText: {
    color: COLORS.inkMutedOnDark,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  webQuickRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: 4,
  },
  grantBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 8,
  },
  grantBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  uploadImgBtn: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 8,
  },
  uploadImgBtnText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  autoSaveRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.bezelBorder,
    gap: 12,
  },
  autoSaveTextCol: {
    flex: 1,
    gap: 2,
  },
  autoSaveLabel: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: "700",
  },
  autoSaveHint: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
  },
  errorBanner: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  errorBannerText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "700",
  },
  okBanner: {
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.emerald,
  },
  okBannerText: {
    color: COLORS.emerald,
    fontSize: 12,
    fontWeight: "700",
  },
  panel: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  panelHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.ink,
  },
  panelDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    lineHeight: 17,
  },
  inlineBtns: {
    flexDirection: "row",
    gap: 8,
  },
  miniActionBtn: {
    backgroundColor: COLORS.surfaceSubtle,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  miniActionText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.ink,
  },
  payloadInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 9,
    padding: 10,
    minHeight: 72,
    fontSize: 12,
    color: COLORS.ink,
    fontFamily: FONTS.mono,
    textAlignVertical: "top",
  },
  decodeBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 12,
    borderRadius: 9,
    alignItems: "center",
  },
  decodeBtnDisabled: {
    opacity: 0.45,
  },
  decodeBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  simChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  simChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
  },
  simChipTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
});
