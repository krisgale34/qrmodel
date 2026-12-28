import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
} from "react-native";
import {
  runQRModel,
  type ModelRunResult,
  type QRModelManifest,
} from "@qrmodel/core";
import { COLORS, FONTS } from "../theme";

interface TextModelRunnerProps {
  manifest: QRModelManifest;
  qrString: string;
}

interface HistoryRecord {
  id: string;
  input: string;
  primary: string;
  label: string;
  latencyUs: number;
}

export const TextModelRunner: React.FC<TextModelRunnerProps> = ({
  manifest,
  qrString,
}) => {
  const defaultInput = manifest.samples?.[0]?.input ?? "";
  const [inputText, setInputText] = useState<string>(defaultInput);
  const [history, setHistory] = useState<HistoryRecord[]>([]);

  useEffect(() => {
    const first = manifest.samples?.[0]?.input ?? "";
    setInputText(first);
    setHistory([]);
  }, [qrString, manifest]);

  const liveResult: { ok: true; data: ModelRunResult } | { ok: false; error: string } =
    useMemo(() => {
      try {
        const res = runQRModel(qrString, inputText);
        return { ok: true, data: res };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }, [qrString, inputText]);

  const recordRunToHistory = () => {
    if (!liveResult.ok || !inputText.trim()) return;
    const r = liveResult.data;
    setHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        input: inputText.trim(),
        primary: r.primary,
        label: r.displayLabel ?? r.primary,
        latencyUs: r.latencyUs,
      },
      ...prev.slice(0, 5),
    ]);
  };

  const numericScore = useMemo(() => {
    if (!liveResult.ok) return null;
    const out = liveResult.data.output;
    if (!out || typeof out !== "object") return null;
    const rec = out as Record<string, unknown>;
    if (typeof rec.confidence === "number") {
      return { label: "置信度 Confidence", ratio: rec.confidence, display: `${(rec.confidence * 100).toFixed(0)}%`, tone: COLORS.emerald };
    }
    if (typeof rec.riskScore === "number") {
      return {
        label: "风险分 Risk Score",
        ratio: rec.riskScore,
        display: rec.riskScore.toFixed(2),
        tone: rec.riskScore >= 0.55 ? COLORS.danger : rec.riskScore >= 0.25 ? COLORS.amber : COLORS.emerald,
      };
    }
    if (typeof rec.risk === "number") {
      return {
        label: "诈骗风险值 Risk",
        ratio: rec.risk,
        display: rec.risk.toFixed(2),
        tone: rec.risk >= 0.5 ? COLORS.danger : COLORS.emerald,
      };
    }
    if (typeof rec.score === "number") {
      const normalized = (rec.score + 1) / 2;
      return {
        label: "情感极性分 Polarity",
        ratio: normalized,
        display: rec.score > 0 ? `+${rec.score}` : String(rec.score),
        tone: rec.score >= 0.2 ? COLORS.emerald : rec.score <= -0.2 ? COLORS.danger : COLORS.amber,
      };
    }
    return null;
  }, [liveResult]);

  return (
    <View style={styles.wrapper}>
      {/* Sample Chips */}
      {manifest.samples && manifest.samples.length > 0 && (
        <View style={styles.samplesBlock}>
          <Text style={styles.samplesCaption}>内置测试样本（点击即刻离线推理）：</Text>
          <View style={styles.samplesRow}>
            {manifest.samples.map((s, idx) => (
              <Pressable
                key={`${s.label}-${idx}`}
                onPress={() => setInputText(s.input)}
                style={[
                  styles.sampleChip,
                  inputText === s.input && styles.sampleChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.sampleChipText,
                    inputText === s.input && styles.sampleChipTextActive,
                  ]}
                >
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* Input Box */}
      <View style={styles.inputCard}>
        <View style={styles.inputHeader}>
          <Text style={styles.inputTitle}>实时输入文本</Text>
          <View style={styles.inputActions}>
            {inputText.length > 0 && (
              <Pressable onPress={() => setInputText("")} style={styles.clearBtn}>
                <Text style={styles.clearBtnText}>清空</Text>
              </Pressable>
            )}
            <Pressable onPress={recordRunToHistory} style={styles.logBtn}>
              <Text style={styles.logBtnText}>记录快照</Text>
            </Pressable>
          </View>
        </View>

        <TextInput
          value={inputText}
          onChangeText={setInputText}
          multiline
          numberOfLines={4}
          placeholder="输入任意文本，离线微模型将在每次击键时于微秒内返回推理结果…"
          placeholderTextColor={COLORS.inkMuted}
          style={styles.textInput}
        />
      </View>

      {/* Live Output Instrument Bezel */}
      {liveResult.ok ? (
        <View style={styles.resultBezel}>
          <View style={styles.resultTopRow}>
            <View style={styles.offlineTag}>
              <View style={styles.greenDot} />
              <Text style={styles.offlineTagText}>OFFLINE V8/HERMES · 0 网络请求</Text>
            </View>
            <Text style={styles.latencyText}>{liveResult.data.latencyUs} µs</Text>
          </View>

          <View style={styles.verdictBox}>
            <Text style={styles.verdictCode}>{liveResult.data.primary}</Text>
            {liveResult.data.displayLabel &&
              liveResult.data.displayLabel !== liveResult.data.primary && (
                <Text style={styles.verdictLabel}>{liveResult.data.displayLabel}</Text>
              )}
          </View>

          {numericScore && (
            <View style={styles.scoreMeterBlock}>
              <View style={styles.scoreMeterHeader}>
                <Text style={styles.scoreMeterLabel}>{numericScore.label}</Text>
                <Text style={styles.scoreMeterVal}>{numericScore.display}</Text>
              </View>
              <View style={styles.scoreTrack}>
                <View
                  style={[
                    styles.scoreFill,
                    {
                      width: `${Math.max(4, Math.min(100, numericScore.ratio * 100))}%`,
                      backgroundColor: numericScore.tone,
                    },
                  ]}
                />
              </View>
            </View>
          )}

          <View style={styles.jsonBox}>
            <Text style={styles.jsonCaption}>STRUCTURED OUTPUT</Text>
            <Text style={styles.jsonCode}>
              {JSON.stringify(liveResult.data.output, null, 2)}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>模型推理异常</Text>
          <Text style={styles.errorMsg}>{liveResult.error}</Text>
        </View>
      )}

      {/* Supported Label Reference (e.g. 20 Languages for Micro-LangID) */}
      {manifest.labels && Object.keys(manifest.labels).length > 0 && (
        <View style={styles.labelsCard}>
          <Text style={styles.labelsTitle}>
            该垂直模型支持的分类标签 ({Object.keys(manifest.labels).length} 类)
          </Text>
          <View style={styles.labelsGrid}>
            {Object.entries(manifest.labels).map(([code, name]) => {
              const matched = liveResult.ok && liveResult.data.primary === code;
              return (
                <View
                  key={code}
                  style={[styles.labelTag, matched && styles.labelTagMatched]}
                >
                  <Text style={[styles.labelCode, matched && styles.labelTextMatched]}>
                    {code}
                  </Text>
                  <Text style={[styles.labelName, matched && styles.labelTextMatched]}>
                    {name}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Recorded History */}
      {history.length > 0 && (
        <View style={styles.labelsCard}>
          <Text style={styles.labelsTitle}>本次会话离线推理记录</Text>
          {history.map((h) => (
            <Pressable
              key={h.id}
              onPress={() => setInputText(h.input)}
              style={styles.historyRow}
            >
              <View style={styles.historyBadge}>
                <Text style={styles.historyBadgeText}>{h.label}</Text>
              </View>
              <Text numberOfLines={1} style={styles.historyInput}>
                {h.input}
              </Text>
              <Text style={styles.historyUs}>{h.latencyUs}µs</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: 12,
    width: "100%",
  },
  samplesBlock: {
    gap: 6,
  },
  samplesCaption: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  samplesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sampleChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  sampleChipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  sampleChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  sampleChipTextActive: {
    color: "#FFFFFF",
  },
  inputCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  inputHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  inputTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.ink,
  },
  inputActions: {
    flexDirection: "row",
    gap: 8,
  },
  clearBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceSubtle,
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  logBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: COLORS.accentSoft,
  },
  logBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.accent,
  },
  textInput: {
    backgroundColor: COLORS.bg,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 11,
    minHeight: 86,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.ink,
    textAlignVertical: "top",
  },
  resultBezel: {
    backgroundColor: COLORS.bezel,
    borderRadius: 15,
    padding: 15,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  resultTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  offlineTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.emerald,
  },
  offlineTagText: {
    color: COLORS.inkMutedOnDark,
    fontSize: 10,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  latencyText: {
    color: "#7CE0B8",
    fontSize: 12,
    fontWeight: "800",
    fontFamily: FONTS.mono,
  },
  verdictBox: {
    backgroundColor: COLORS.bezelElevated,
    borderRadius: 10,
    padding: 13,
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  verdictCode: {
    color: "#FFFFFF",
    fontSize: 26,
    fontWeight: "900",
    fontFamily: FONTS.mono,
  },
  verdictLabel: {
    color: "#F3B659",
    fontSize: 16,
    fontWeight: "800",
  },
  scoreMeterBlock: {
    gap: 6,
  },
  scoreMeterHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  scoreMeterLabel: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
    fontFamily: FONTS.mono,
  },
  scoreMeterVal: {
    color: COLORS.inkOnDark,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: FONTS.mono,
  },
  scoreTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.bezelElevated,
    overflow: "hidden",
  },
  scoreFill: {
    height: "100%",
    borderRadius: 4,
  },
  jsonBox: {
    backgroundColor: "#10100E",
    borderRadius: 9,
    padding: 11,
    gap: 4,
  },
  jsonCaption: {
    color: COLORS.inkMutedOnDark,
    fontSize: 9.5,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  jsonCode: {
    color: "#D8D5CC",
    fontSize: 12,
    lineHeight: 17,
    fontFamily: FONTS.mono,
  },
  errorCard: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.danger,
    gap: 4,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "800",
  },
  errorMsg: {
    color: COLORS.ink,
    fontSize: 12,
    fontFamily: FONTS.mono,
  },
  labelsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  labelsTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.inkSecondary,
  },
  labelsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  labelTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  labelTagMatched: {
    backgroundColor: COLORS.emerald,
    borderColor: COLORS.emerald,
  },
  labelCode: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.ink,
    fontFamily: FONTS.mono,
  },
  labelName: {
    fontSize: 11,
    color: COLORS.inkSecondary,
  },
  labelTextMatched: {
    color: "#FFFFFF",
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.bg,
  },
  historyBadge: {
    backgroundColor: COLORS.bezel,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  historyBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  historyInput: {
    flex: 1,
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  historyUs: {
    fontSize: 10,
    color: COLORS.inkMuted,
    fontFamily: FONTS.mono,
  },
});
