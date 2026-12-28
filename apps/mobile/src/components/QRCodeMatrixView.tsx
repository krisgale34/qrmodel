import React, { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { QREcLevel } from "@qrmodel/core";
import { buildQrSvgData } from "../utils/qrSvg";
import { COLORS, FONTS } from "../theme";

interface QRCodeMatrixViewProps {
  value: string;
  size?: number;
  ecLevel?: QREcLevel;
  quietZone?: number;
}

export { buildQrSvgData };

export const QRCodeMatrixView: React.FC<QRCodeMatrixViewProps> = ({
  value,
  size = 260,
  ecLevel = "L",
  quietZone = 4,
}) => {
  const computed = useMemo(() => {
    try {
      return { ok: true as const, ...buildQrSvgData(value, ecLevel, quietZone) };
    } catch {
      try {
        return { ok: true as const, ...buildQrSvgData(value, "L", quietZone) };
      } catch (fallbackErr) {
        return {
          ok: false as const,
          error: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
        };
      }
    }
  }, [value, ecLevel, quietZone]);

  if (!computed.ok) {
    return (
      <View style={[styles.errorBox, { width: size, height: size }]}>
        <Text style={styles.errorTitle}>二维码容量超限</Text>
        <Text style={styles.errorDesc}>{computed.error}</Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.frame, { width: size, height: size }]}
      accessibilityLabel={`离线模型二维码 v${computed.version}`}
    >
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${computed.totalSize} ${computed.totalSize}`}
      >
        <Rect x={0} y={0} width={computed.totalSize} height={computed.totalSize} fill="#FFFFFF" />
        <Path d={computed.pathD} fill="#000000" />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  errorBox: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.danger,
    padding: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  errorTitle: {
    color: COLORS.danger,
    fontWeight: "700",
    fontSize: 14,
    marginBottom: 6,
  },
  errorDesc: {
    color: COLORS.inkSecondary,
    fontSize: 12,
    fontFamily: FONTS.mono,
    textAlign: "center",
  },
});
