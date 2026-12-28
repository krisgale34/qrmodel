import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import {
  inspectModelBudget,
  runQRModel,
  MAX_SINGLE_QR_COMPRESSED_BYTES,
  type ModelEngine,
  type ModelKind,
  type QRModelManifest,
} from "@qrmodel/core";
import { COLORS, FONTS } from "../theme";

interface StudioScreenProps {
  initialManifest?: QRModelManifest | null;
  onSaveAndRun: (manifest: QRModelManifest) => void;
  onPreviewQr: (manifest: QRModelManifest) => void;
}

const STUDIO_TEMPLATES: Array<{ label: string; manifest: QRModelManifest }> = [
  {
    label: "垃圾短信/诈骗拦截器",
    manifest: {
      v: 1,
      id: "spam-sms-guard",
      name: "SMS 反诈分类器",
      kind: "text-cls",
      engine: "js-fn",
      desc: "离线识别高危刷单、博彩、冒充客服与钓鱼链接短信",
      code: `s=>{const t=String(s).toLowerCase();let r=0,tags=[];for(const[k,re,w]of[["phish_url",/http:\\/\\/|bit\\.ly|t\\.cn|点击链接|复制口令/g,.45],["money_lure",/刷单|返利|免费领|中奖|额度已批|高薪兼职/g,.5],["impersonate",/客服中心|账户冻结|征信修复|安全账户|验证码发给/g,.6]]){const c=(t.match(re)||[]).length;if(c){r+=w;tags.push(k)}}const risk=+Math.min(1,r).toFixed(2);return{label:risk>=.5?"SPAM_HIGH":risk>=.25?"SUSPICIOUS":"CLEAN",risk,tags}}`,
      labels: {
        CLEAN: "CLEAN · 正常短信",
        SUSPICIOUS: "SUSPICIOUS · 可疑提醒",
        SPAM_HIGH: "SPAM_HIGH · 高危诈骗拦截",
      },
      samples: [
        { label: "高危钓鱼", input: "【客服中心】您的账户冻结待解除，请点击链接 http://t.cn/x9a 并输入验证码" },
        { label: "正常通知", input: "顺丰速运：您的快件已到达丰巢智能柜，凭取件码 482910 取件。" },
      ],
    },
  },
  {
    label: "工单紧急度分级",
    manifest: {
      v: 1,
      id: "ticket-triage-micro",
      name: "Ticket 工单定级微模型",
      kind: "text-cls",
      engine: "js-fn",
      desc: "毫秒级判定运维与客服工单优先级（P0 / P1 / P2）",
      code: `s=>{const t=String(s).toLowerCase();if(/宕机|全线崩溃|数据丢失|无法支付|502|outage|down|breach/.test(t))return{label:"P0",slaMin:15};if(/报错|卡死|闪退|延迟高|无法登录|timeout|crash|error/.test(t))return{label:"P1",slaMin:60};return{label:"P2",slaMin:480}}`,
      labels: {
        P0: "P0 · 核心故障 (15m SLA)",
        P1: "P1 · 功能受损 (1h SLA)",
        P2: "P2 · 常规咨询 (8h SLA)",
      },
      samples: [
        { label: "P0 故障", input: "线上收银台出现大面积 502 无法支付，订单全线阻塞！" },
        { label: "P2 咨询", input: "请问企业版发票抬头在哪里修改？" },
      ],
    },
  },
  {
    label: "JSON 字段脱敏提取",
    manifest: {
      v: 1,
      id: "pii-scrubber-micro",
      name: "PII 隐私脱敏微模型",
      kind: "json-fn",
      engine: "js-fn",
      desc: "离线提取并脱敏文本中的手机号、邮箱与身份证号",
      code: `s=>{const raw=String(s),phones=(raw.match(/1[3-9]\\d{9}/g)||[]).length,emails=(raw.match(/[\\w.-]+@[\\w.-]+\\.[a-z]{2,}/gi)||[]).length;const clean=raw.replace(/1([3-9]\\d)\\d{4}(\\d{4})/g,"1$1****$2").replace(/([\\w])([\\w.-]*)(@[\\w.-]+)/g,"$1***$3");return{label:phones+emails>0?"REDACTED":"NO_PII",redactedText:clean,phones,emails}}`,
      samples: [
        { label: "含隐私文本", input: "联系人张伟，手机 13812345678，邮箱 zhangwei@company.com" },
      ],
    },
  },
];

export const StudioScreen: React.FC<StudioScreenProps> = ({
  initialManifest,
  onSaveAndRun,
  onPreviewQr,
}) => {
  const base = initialManifest ?? STUDIO_TEMPLATES[0].manifest;
  const [id, setId] = useState(base.id);
  const [name, setName] = useState(base.name);
  const [kind, setKind] = useState<ModelKind>(base.kind);
  const [engine, setEngine] = useState<ModelEngine>(base.engine);
  const [desc, setDesc] = useState(base.desc);
  const [code, setCode] = useState(base.code);
  const [sampleLabel, setSampleLabel] = useState(base.samples?.[0]?.label ?? "示例");
  const [sampleInput, setSampleInput] = useState(
    base.samples?.[0]?.input ?? "测试输入文本"
  );
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialManifest) return;
    setId(initialManifest.id);
    setName(initialManifest.name);
    setKind(initialManifest.kind);
    setEngine(initialManifest.engine);
    setDesc(initialManifest.desc);
    setCode(initialManifest.code);
    setSampleLabel(initialManifest.samples?.[0]?.label ?? "示例");
    setSampleInput(initialManifest.samples?.[0]?.input ?? "");
    setTestOutput(null);
    setTestError(null);
  }, [initialManifest]);

  const draftManifest: QRModelManifest = useMemo(
    () => ({
      v: 1,
      id: id.trim() || "custom-micro-model",
      name: name.trim() || "未命名垂直微模型",
      kind,
      engine,
      desc: desc.trim() || "自定义单二维码离线垂直微模型",
      code: code.trim(),
      ...(engine === "looped-wsp" ? { loops: 13 } : {}),
      ...(sampleInput.trim()
        ? { samples: [{ label: sampleLabel.trim() || "示例", input: sampleInput }] }
        : {}),
    }),
    [id, name, kind, engine, desc, code, sampleLabel, sampleInput]
  );

  const budget = useMemo(() => inspectModelBudget(draftManifest), [draftManifest]);

  const loadTemplate = (m: QRModelManifest) => {
    setId(m.id);
    setName(m.name);
    setKind(m.kind);
    setEngine(m.engine);
    setDesc(m.desc);
    setCode(m.code);
    setSampleLabel(m.samples?.[0]?.label ?? "示例");
    setSampleInput(m.samples?.[0]?.input ?? "");
    setTestOutput(null);
    setTestError(null);
  };

  const handleDryRun = () => {
    setTestError(null);
    setTestOutput(null);
    try {
      const res = runQRModel(draftManifest, sampleInput);
      setTestOutput(
        `结果: ${res.displayLabel || res.primary} (${res.latencyUs} µs)\n` +
          JSON.stringify(res.output, null, 2)
      );
    } catch (err) {
      setTestError(err instanceof Error ? err.message : String(err));
    }
  };

  const pct = (budget.capacityRatio * 100).toFixed(1);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Live Single-QR Byte Budget Bezel */}
      <View style={styles.budgetBezel}>
        <View style={styles.budgetHeader}>
          <Text style={styles.budgetTitle}>单张静态二维码容量预算 (上限 2,858 B)</Text>
          <View
            style={[
              styles.statusChip,
              {
                backgroundColor: budget.fitsSingleQr ? COLORS.emerald : COLORS.danger,
              },
            ]}
          >
            <Text style={styles.statusChipText}>
              {budget.fitsSingleQr ? `可装入单码 · ${pct}%` : `超出单码极限 · ${pct}%`}
            </Text>
          </View>
        </View>

        <View style={styles.gaugeTrack}>
          <View
            style={[
              styles.gaugeFill,
              {
                width: `${Math.min(100, budget.capacityRatio * 100)}%`,
                backgroundColor: !budget.fitsSingleQr
                  ? COLORS.danger
                  : budget.capacityRatio > 0.88
                  ? COLORS.amber
                  : COLORS.emerald,
              },
            ]}
          />
        </View>

        <View style={styles.metricsRow}>
          <Text style={styles.metricText}>
            压缩后: {budget.compressedBytes} / {MAX_SINGLE_QR_COMPRESSED_BYTES} B
          </Text>
          <Text style={styles.metricText}>
            Base45: {budget.alphanumChars} / 4296 chars
          </Text>
          <Text style={styles.metricText}>
            规格: QR v{budget.estimatedQrVersion}-{budget.recommendedEcLevel}
          </Text>
        </View>

        {!budget.fitsSingleQr && (
          <Text style={styles.overLimitWarn}>
            当前模型压缩后超出单张二维码物理极限（{budget.compressedBytes} B &gt; 2,858 B），请精简代码或示例文本后再生成二维码。
          </Text>
        )}
      </View>

      {/* Starter Templates */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>垂直模型快速模板</Text>
        <View style={styles.tplRow}>
          {STUDIO_TEMPLATES.map((tpl) => (
            <Pressable
              key={tpl.manifest.id}
              onPress={() => loadTemplate(tpl.manifest)}
              style={styles.tplChip}
            >
              <Text style={styles.tplChipText}>{tpl.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Model Metadata & Source Editor */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>模型元信息与推理内核代码</Text>

        <View style={styles.twoCol}>
          <View style={styles.fieldCol}>
            <Text style={styles.label}>模型名称</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              style={styles.input}
              placeholder="例如：SMS 反诈分类器"
              placeholderTextColor={COLORS.inkMuted}
            />
          </View>
          <View style={styles.fieldCol}>
            <Text style={styles.label}>模型 ID (Slug)</Text>
            <TextInput
              value={id}
              onChangeText={setId}
              autoCapitalize="none"
              style={[styles.input, styles.monoInput]}
              placeholder="spam-sms-guard"
              placeholderTextColor={COLORS.inkMuted}
            />
          </View>
        </View>

        <Text style={styles.label}>垂直任务形态</Text>
        <View style={styles.kindRow}>
          {(
            [
              ["text-cls", "js-fn", "文本分类 (text-cls)"],
              ["json-fn", "js-fn", "结构化函数 (json-fn)"],
              ["board-15x15", "looped-wsp", "15×15 棋盘 (LoopedWSP)"],
            ] as Array<[ModelKind, ModelEngine, string]>
          ).map(([k, eng, labelText]) => {
            const active = kind === k && engine === eng;
            return (
              <Pressable
                key={k}
                onPress={() => {
                  setKind(k);
                  setEngine(eng);
                }}
                style={[styles.kindChip, active && styles.kindChipActive]}
              >
                <Text style={[styles.kindChipText, active && styles.kindChipTextActive]}>
                  {labelText}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>一句话描述</Text>
        <TextInput
          value={desc}
          onChangeText={setDesc}
          style={styles.input}
          placeholder="说明该垂直模型的输入输出用途"
          placeholderTextColor={COLORS.inkMuted}
        />

        <Text style={styles.label}>
          微模型函数表达式 ({budget.codeBytes} Bytes Raw)
        </Text>
        <TextInput
          value={code}
          onChangeText={setCode}
          multiline
          numberOfLines={7}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.codeEditor}
          placeholder="s => ({ label: 'OK' })"
          placeholderTextColor={COLORS.inkMutedOnDark}
        />

        <Text style={styles.label}>内置测试输入（随二维码离线携带）</Text>
        <TextInput
          value={sampleInput}
          onChangeText={setSampleInput}
          style={styles.input}
          placeholder="输入一条测试样本或棋谱坐标（如 H8,H9,I8）"
          placeholderTextColor={COLORS.inkMuted}
        />

        {testError && (
          <View style={styles.errBox}>
            <Text style={styles.errText}>校验失败: {testError}</Text>
          </View>
        )}
        {testOutput && (
          <View style={styles.outBox}>
            <Text style={styles.outText}>{testOutput}</Text>
          </View>
        )}

        <View style={styles.actionGroup}>
          <Pressable onPress={handleDryRun} style={styles.testBtn}>
            <Text style={styles.testBtnText}>⚡ 试运行校验</Text>
          </Pressable>

          <Pressable
            onPress={() => onPreviewQr(draftManifest)}
            disabled={!budget.fitsSingleQr}
            style={[styles.qrBtn, !budget.fitsSingleQr && styles.disabledBtn]}
          >
            <Text style={styles.qrBtnText}>▣ 生成模型二维码</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => onSaveAndRun(draftManifest)}
          disabled={!budget.fitsSingleQr}
          style={[styles.saveRunBtn, !budget.fitsSingleQr && styles.disabledBtn]}
        >
          <Text style={styles.saveRunBtnText}>✓ 保存到本地模型库并立即运行</Text>
        </Pressable>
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
  budgetBezel: {
    backgroundColor: COLORS.bezel,
    borderRadius: 16,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  budgetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  budgetTitle: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: "800",
  },
  statusChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusChipText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    fontFamily: FONTS.mono,
  },
  gaugeTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.bezelElevated,
    overflow: "hidden",
  },
  gaugeFill: {
    height: "100%",
    borderRadius: 4,
  },
  metricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  metricText: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
    fontFamily: FONTS.mono,
  },
  overLimitWarn: {
    color: "#FF8B85",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.ink,
  },
  tplRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tplChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  tplChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  fieldCol: {
    flex: 1,
    minWidth: 140,
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.ink,
  },
  monoInput: {
    fontFamily: FONTS.mono,
  },
  kindRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  kindChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  kindChipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  kindChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  kindChipTextActive: {
    color: "#FFFFFF",
  },
  codeEditor: {
    backgroundColor: COLORS.bezel,
    color: "#EAE7DF",
    borderRadius: 10,
    padding: 12,
    minHeight: 135,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: FONTS.mono,
    textAlignVertical: "top",
  },
  errBox: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.danger,
  },
  errText: {
    color: COLORS.danger,
    fontSize: 12,
    fontFamily: FONTS.mono,
  },
  outBox: {
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.emerald,
  },
  outText: {
    color: COLORS.ink,
    fontSize: 12,
    fontFamily: FONTS.mono,
  },
  actionGroup: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  testBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
  },
  testBtnText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  qrBtn: {
    flex: 1.2,
    backgroundColor: COLORS.bezel,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
  },
  qrBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  saveRunBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  saveRunBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  disabledBtn: {
    opacity: 0.4,
  },
});
