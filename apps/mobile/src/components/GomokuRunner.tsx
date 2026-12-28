import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
  Platform,
} from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
import {
  cellToCoord,
  coordToCell,
  detectFiveInARow,
  movesToPrompt,
  promptToCells,
  runQRModel,
  type LoopedWSPSnapshot,
  type QRModelManifest,
} from "@qrmodel/core";
import { COLORS, FONTS } from "../theme";

interface GomokuRunnerProps {
  manifest: QRModelManifest;
  qrString: string;
}

const BOARD_SIZE = 15;
const STAR_POINTS: Array<[number, number]> = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

export const GomokuRunner: React.FC<GomokuRunnerProps> = ({ manifest, qrString }) => {
  const { width } = useWindowDimensions();
  const [moves, setMoves] = useState<string[]>([]);
  const [humanSide, setHumanSide] = useState<"X" | "O">("X");
  const [confirmMode, setConfirmMode] = useState<boolean>(Platform.OS !== "web");
  const [aimCell, setAimCell] = useState<number | null>(null);
  const [loops, setLoops] = useState<number>(manifest.loops ?? 13);
  const [showInspector, setShowInspector] = useState<boolean>(true);
  const [selectedLoopIdx, setSelectedLoopIdx] = useState<number | null>(null);
  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [lastAiStats, setLastAiStats] = useState<{
    move: string;
    latencyMs: number;
    snapshots: LoopedWSPSnapshot[];
    nonzeroParams?: number;
  } | null>(null);

  const cells = useMemo(() => {
    const prompt = movesToPrompt(moves, BOARD_SIZE);
    return promptToCells(prompt, BOARD_SIZE);
  }, [moves]);

  const winState = useMemo(() => detectFiveInARow(cells, BOARD_SIZE), [cells]);
  const currentTurn: "X" | "O" = moves.length % 2 === 0 ? "X" : "O";
  const isGameOver = Boolean(winState.winner) || moves.length >= 225;

  const boardPx = Math.min(Math.max(width - 36, 280), 430);
  const pad = 22;
  const gridSpan = boardPx - pad * 2;
  const step = gridSpan / (BOARD_SIZE - 1);

  const triggerAiMove = useCallback(
    (currentMoves: string[], loopDepth: number) => {
      setAiThinking(true);
      // Yield 1 frame so UI renders player's stone immediately before synchronous sparse inference
      setTimeout(() => {
        try {
          const res = runQRModel(qrString, {
            moves: currentMoves,
            loops: loopDepth,
            captureSnapshots: true,
          });
          const out = res.output as {
            move: string;
            snapshots?: LoopedWSPSnapshot[];
            stats?: { nonzeroParams: number };
          };
          const aiCoord = out.move;
          const pos = coordToCell(aiCoord, BOARD_SIZE);
          const snaps = out.snapshots ?? [];
          setLastAiStats({
            move: aiCoord,
            latencyMs: res.latencyMs,
            snapshots: snaps,
            nonzeroParams: out.stats?.nonzeroParams,
          });
          setSelectedLoopIdx(snaps.length > 0 ? snaps.length - 1 : null);
          if (pos) {
            const prompt = movesToPrompt(currentMoves, BOARD_SIZE);
            const curCells = promptToCells(prompt, BOARD_SIZE);
            if (curCells[pos.row * BOARD_SIZE + pos.col] === ".") {
              setMoves((prev) => [...prev, aiCoord]);
            }
          }
        } finally {
          setAiThinking(false);
        }
      }, 24);
    },
    [qrString]
  );

  // Reset board if model changes
  useEffect(() => {
    setMoves([]);
    setAimCell(null);
    setLastAiStats(null);
    setSelectedLoopIdx(null);
  }, [qrString]);

  const handleStartNewGame = (nextHumanSide: "X" | "O") => {
    setHumanSide(nextHumanSide);
    setAimCell(null);
    setLastAiStats(null);
    setSelectedLoopIdx(null);
    if (nextHumanSide === "O") {
      setMoves(["H8"]);
    } else {
      setMoves([]);
    }
  };

  const commitHumanMove = (cellIdx: number) => {
    if (aiThinking || isGameOver) return;
    if (cells[cellIdx] !== ".") return;
    const r = Math.floor(cellIdx / BOARD_SIZE);
    const c = cellIdx % BOARD_SIZE;
    const coord = cellToCoord(r, c, BOARD_SIZE);

    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    const nextMoves = [...moves, coord];
    setMoves(nextMoves);
    setAimCell(null);

    const nextCells = promptToCells(movesToPrompt(nextMoves, BOARD_SIZE), BOARD_SIZE);
    const nextWin = detectFiveInARow(nextCells, BOARD_SIZE);
    if (!nextWin.winner && nextMoves.length < 225) {
      triggerAiMove(nextMoves, loops);
    }
  };

  const handleCellTap = (cellIdx: number) => {
    if (aiThinking || isGameOver || cells[cellIdx] !== ".") return;
    if (currentTurn !== humanSide) return;

    if (!confirmMode) {
      commitHumanMove(cellIdx);
      return;
    }
    if (aimCell === cellIdx) {
      commitHumanMove(cellIdx);
    } else {
      setAimCell(cellIdx);
    }
  };

  const handleUndo = () => {
    if (aiThinking || moves.length === 0) return;
    setAimCell(null);
    if (moves.length >= 2 && currentTurn === humanSide) {
      setMoves((prev) => prev.slice(0, -2));
    } else {
      setMoves((prev) => prev.slice(0, -1));
    }
  };

  const handleLoadSample = (sampleStr: string) => {
    const parsed = sampleStr
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => coordToCell(s, BOARD_SIZE) !== null);
    setAimCell(null);
    setMoves(parsed);
    const nextTurn: "X" | "O" = parsed.length % 2 === 0 ? "X" : "O";
    setHumanSide(nextTurn === "X" ? "O" : "X");
    triggerAiMove(parsed, loops);
  };

  const activeSnap: LoopedWSPSnapshot | null = useMemo(() => {
    if (!showInspector || !lastAiStats || lastAiStats.snapshots.length === 0) return null;
    const idx =
      selectedLoopIdx !== null && selectedLoopIdx < lastAiStats.snapshots.length
        ? selectedLoopIdx
        : lastAiStats.snapshots.length - 1;
    return lastAiStats.snapshots[idx];
  }, [showInspector, lastAiStats, selectedLoopIdx]);

  // Top 5 candidate cells from activeSnap for residual heatmap overlay
  const topCandidates = useMemo(() => {
    if (!activeSnap) return [];
    const scored: Array<{ idx: number; score: number }> = [];
    for (let i = 0; i < 225; i++) {
      const sc = activeSnap.finalScores[i];
      if (sc > -100 && cells[i] === ".") {
        scored.push({ idx: i, score: sc });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 5);
  }, [activeSnap, cells]);

  const lastMoveCoord = moves.length > 0 ? moves[moves.length - 1] : null;
  const lastMovePos = lastMoveCoord ? coordToCell(lastMoveCoord, BOARD_SIZE) : null;
  const winSet = useMemo(() => new Set(winState.line), [winState.line]);

  return (
    <View style={styles.wrapper}>
      {/* Status HUD */}
      <View style={styles.hudBar}>
        <View style={styles.statusLeft}>
          <View
            style={[
              styles.turnStone,
              currentTurn === "X" ? styles.stoneBlackDot : styles.stoneWhiteDot,
            ]}
          />
          <Text style={styles.statusTitle}>
            {winState.winner
              ? winState.winner === humanSide
                ? `🎉 你方 (${winState.winner}) 连五获胜！`
                : `⚡ LoopedWSP (${winState.winner}) 连五获胜`
              : aiThinking
              ? `Transformer 循环推理中 (${loops} Loops)…`
              : currentTurn === humanSide
              ? `轮到你落子 (${humanSide === "X" ? "黑棋 X" : "白棋 O"})`
              : "等待 AI 响应…"}
          </Text>
        </View>
        {lastAiStats && (
          <Text style={styles.latencyBadge}>
            AI → {lastAiStats.move} · {lastAiStats.latencyMs.toFixed(1)} ms
          </Text>
        )}
      </View>

      {/* Aim Confirmation Banner (Mobile Anti-Misclick) */}
      {aimCell !== null && !isGameOver && (
        <View style={styles.aimBanner}>
          <Text style={styles.aimText}>
            ⌖ 已瞄准 {cellToCoord(Math.floor(aimCell / 15), aimCell % 15)} · 再次点击交叉点或右侧按钮落子
          </Text>
          <Pressable
            onPress={() => commitHumanMove(aimCell)}
            style={styles.aimConfirmBtn}
          >
            <Text style={styles.aimConfirmText}>确认落子</Text>
          </Pressable>
        </View>
      )}

      {/* 15x15 Kaya-Wood SVG Board + Precision Touch Grid */}
      <View style={[styles.boardOuter, { width: boardPx, height: boardPx }]}>
        <Svg width={boardPx} height={boardPx}>
          <Rect x={0} y={0} width={boardPx} height={boardPx} rx={10} fill={COLORS.kayaWood} />

          {/* Grid Lines & Coordinates */}
          {Array.from({ length: BOARD_SIZE }).map((_, i) => {
            const pos = pad + i * step;
            const colChar = String.fromCharCode(65 + i);
            const rowNum = String(BOARD_SIZE - i);
            return (
              <React.Fragment key={i}>
                <Line
                  x1={pad}
                  y1={pos}
                  x2={boardPx - pad}
                  y2={pos}
                  stroke={COLORS.kayaLine}
                  strokeWidth={i === 0 || i === 14 ? 1.3 : 0.8}
                />
                <Line
                  x1={pos}
                  y1={pad}
                  x2={pos}
                  y2={boardPx - pad}
                  stroke={COLORS.kayaLine}
                  strokeWidth={i === 0 || i === 14 ? 1.3 : 0.8}
                />
                <SvgText
                  x={pos}
                  y={13}
                  fontSize={9}
                  fontWeight="700"
                  fill={COLORS.kayaLine}
                  textAnchor="middle"
                >
                  {colChar}
                </SvgText>
                <SvgText
                  x={10}
                  y={pos + 3}
                  fontSize={8.5}
                  fontWeight="700"
                  fill={COLORS.kayaLine}
                  textAnchor="middle"
                >
                  {rowNum}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* 5 Hoshi Star Points */}
          {STAR_POINTS.map(([r, c]) => (
            <Circle
              key={`star-${r}-${c}`}
              cx={pad + c * step}
              cy={pad + r * step}
              r={2.8}
              fill={COLORS.kayaLine}
            />
          ))}

          {/* Residual Stream Candidate Evaluation Overlay */}
          {showInspector &&
            topCandidates.map((cand, rank) => {
              const r = Math.floor(cand.idx / BOARD_SIZE);
              const c = cand.idx % BOARD_SIZE;
              const cx = pad + c * step;
              const cy = pad + r * step;
              return (
                <Circle
                  key={`cand-${cand.idx}`}
                  cx={cx}
                  cy={cy}
                  r={step * (rank === 0 ? 0.36 : 0.25)}
                  fill={rank === 0 ? "rgba(27, 125, 92, 0.34)" : "rgba(217, 78, 40, 0.22)"}
                  stroke={rank === 0 ? COLORS.emerald : COLORS.accent}
                  strokeWidth={rank === 0 ? 1.5 : 1}
                />
              );
            })}

          {/* Active Counterfactual Root in Loop Snapshot */}
          {activeSnap && activeSnap.activeRoot >= 0 && (
            <Rect
              x={pad + (activeSnap.activeRoot % 15) * step - step * 0.38}
              y={pad + Math.floor(activeSnap.activeRoot / 15) * step - step * 0.38}
              width={step * 0.76}
              height={step * 0.76}
              rx={3}
              fill="none"
              stroke="#1B7D5C"
              strokeWidth={1.6}
            />
          )}

          {/* Placed Stones */}
          {cells.map((stone, idx) => {
            if (stone !== "X" && stone !== "O") return null;
            const r = Math.floor(idx / BOARD_SIZE);
            const c = idx % BOARD_SIZE;
            const cx = pad + c * step;
            const cy = pad + r * step;
            const radius = step * 0.43;
            const isLast = lastMovePos && lastMovePos.row === r && lastMovePos.col === c;
            const isWinStone = winSet.has(idx);

            return (
              <React.Fragment key={`stone-${idx}`}>
                <Circle
                  cx={cx + 0.8}
                  cy={cy + 1.2}
                  r={radius}
                  fill="rgba(0,0,0,0.22)"
                />
                <Circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={stone === "X" ? "#181816" : "#FAF8F2"}
                  stroke={isWinStone ? COLORS.accent : stone === "X" ? "#000000" : "#8E8472"}
                  strokeWidth={isWinStone ? 2.2 : 1}
                />
                {stone === "X" && (
                  <Circle
                    cx={cx - radius * 0.28}
                    cy={cy - radius * 0.28}
                    r={radius * 0.2}
                    fill="rgba(255,255,255,0.26)"
                  />
                )}
                {isLast && (
                  <Circle
                    cx={cx}
                    cy={cy}
                    r={radius * 0.26}
                    fill={COLORS.accent}
                  />
                )}
              </React.Fragment>
            );
          })}

          {/* Mobile Aiming Crosshair */}
          {aimCell !== null && (
            <React.Fragment>
              <Circle
                cx={pad + (aimCell % 15) * step}
                cy={pad + Math.floor(aimCell / 15) * step}
                r={step * 0.42}
                fill="rgba(217, 78, 40, 0.25)"
                stroke={COLORS.accent}
                strokeWidth={2}
              />
            </React.Fragment>
          )}
        </Svg>

        {/* 15x15 Deterministic Touch Grid Overlay */}
        <View
          style={[
            styles.touchGrid,
            {
              left: pad - step / 2,
              top: pad - step / 2,
              width: step * BOARD_SIZE,
              height: step * BOARD_SIZE,
            },
          ]}
        >
          {Array.from({ length: BOARD_SIZE }).map((_, r) => (
            <View key={`row-${r}`} style={[styles.touchRow, { height: step }]}>
              {Array.from({ length: BOARD_SIZE }).map((__, c) => {
                const idx = r * BOARD_SIZE + c;
                const coord = cellToCoord(r, c, BOARD_SIZE);
                return (
                  <Pressable
                    key={coord}
                    onPress={() => handleCellTap(idx)}
                    style={{ width: step, height: step }}
                    accessibilityRole="button"
                    accessibilityLabel={`棋盘交叉点 ${coord}`}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* Primary Game Controls */}
      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => handleStartNewGame("X")}
          style={[styles.ctrlBtn, humanSide === "X" && moves.length === 0 && styles.ctrlBtnActive]}
        >
          <Text
            style={[
              styles.ctrlBtnText,
              humanSide === "X" && moves.length === 0 && styles.ctrlBtnTextActive,
            ]}
          >
            新局·执黑
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleStartNewGame("O")}
          style={[styles.ctrlBtn, humanSide === "O" && styles.ctrlBtnActive]}
        >
          <Text style={[styles.ctrlBtnText, humanSide === "O" && styles.ctrlBtnTextActive]}>
            新局·执白
          </Text>
        </Pressable>

        <Pressable
          onPress={handleUndo}
          disabled={moves.length === 0 || aiThinking}
          style={[styles.ctrlBtn, (moves.length === 0 || aiThinking) && styles.disabled]}
        >
          <Text style={styles.ctrlBtnText}>悔棋</Text>
        </Pressable>

        <Pressable
          onPress={() => !isGameOver && !aiThinking && triggerAiMove(moves, loops)}
          disabled={isGameOver || aiThinking}
          style={[styles.aiStepBtn, (isGameOver || aiThinking) && styles.disabled]}
        >
          <Text style={styles.aiStepBtnText}>⚡ AI 落子</Text>
        </Pressable>
      </View>

      {/* Loop Depth & Touch Mode Toggles */}
      <View style={styles.optionsCard}>
        <View style={styles.optRow}>
          <Text style={styles.optLabel}>循环推理层数 (LoopedWSP):</Text>
          <View style={styles.pillGroup}>
            {[
              [1, "L1 (1-Ply)"],
              [7, "L7 (中盘)"],
              [13, "L13 (3-Ply)"],
            ].map(([val, label]) => {
              const active = loops === val;
              return (
                <Pressable
                  key={String(val)}
                  onPress={() => setLoops(Number(val))}
                  style={[styles.miniPill, active && styles.miniPillActive]}
                >
                  <Text style={[styles.miniPillText, active && styles.miniPillTextActive]}>
                    {String(label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.optRow}>
          <Text style={styles.optLabel}>触控模式 & 战术残局:</Text>
          <View style={styles.pillGroup}>
            <Pressable
              onPress={() => {
                setConfirmMode((v) => !v);
                setAimCell(null);
              }}
              style={[styles.miniPill, confirmMode && styles.miniPillActive]}
            >
              <Text style={[styles.miniPillText, confirmMode && styles.miniPillTextActive]}>
                {confirmMode ? "防误触二次确认" : "单击直接落子"}
              </Text>
            </Pressable>
            {(manifest.samples ?? []).map((s) => (
              <Pressable
                key={s.label}
                onPress={() => handleLoadSample(s.input)}
                style={styles.samplePill}
              >
                <Text style={styles.samplePillText}>棋局: {s.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      {/* LoopedWSP Residual Stream Inspector */}
      {lastAiStats && lastAiStats.snapshots.length > 0 && (
        <View style={styles.inspectorBezel}>
          <View style={styles.inspectorHeader}>
            <Text style={styles.inspectorTitle}>
              残差流循环博弈透视 (18,749 稀疏权重)
            </Text>
            <Pressable onPress={() => setShowInspector((v) => !v)}>
              <Text style={styles.inspectorToggle}>
                {showInspector ? "隐藏热力" : "显示热力"}
              </Text>
            </Pressable>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.loopTimeline}>
              {lastAiStats.snapshots.map((snap, idx) => {
                const selected =
                  (selectedLoopIdx ?? lastAiStats.snapshots.length - 1) === idx;
                return (
                  <Pressable
                    key={snap.loop}
                    onPress={() => {
                      setShowInspector(true);
                      setSelectedLoopIdx(idx);
                    }}
                    style={[styles.loopNode, selected && styles.loopNodeActive]}
                  >
                    <Text style={[styles.loopNodeTitle, selected && styles.loopNodeTextActive]}>
                      L{snap.loop}
                    </Text>
                    <Text style={[styles.loopNodeMove, selected && styles.loopNodeTextActive]}>
                      {snap.move}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {activeSnap && (
            <Text style={styles.inspectorReadout}>
              Loop {activeSnap.loop} [{activeSnap.phaseCode}] → 最优解 {activeSnap.move}
              {activeSnap.activeRoot >= 0
                ? ` · 正在验证候选点 ${cellToCoord(
                    Math.floor(activeSnap.activeRoot / 15),
                    activeSnap.activeRoot % 15
                  )}`
                : " · 搜索收敛"}
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    gap: 12,
    width: "100%",
  },
  hudBar: {
    width: "100%",
    backgroundColor: COLORS.bezel,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  statusLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  turnStone: {
    width: 13,
    height: 13,
    borderRadius: 7,
  },
  stoneBlackDot: {
    backgroundColor: "#222220",
    borderWidth: 1.5,
    borderColor: "#8E8A80",
  },
  stoneWhiteDot: {
    backgroundColor: "#FAF8F2",
    borderWidth: 1,
    borderColor: "#B5B0A4",
  },
  statusTitle: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: "800",
  },
  latencyBadge: {
    color: "#7CE0B8",
    fontSize: 11,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  aimBanner: {
    width: "100%",
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  aimText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  aimConfirmBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 7,
  },
  aimConfirmText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  boardOuter: {
    position: "relative",
    borderRadius: 12,
    borderWidth: 2,
    borderColor: COLORS.kayaWoodBorder,
    overflow: "hidden",
    backgroundColor: COLORS.kayaWood,
  },
  touchGrid: {
    position: "absolute",
    flexDirection: "column",
  },
  touchRow: {
    flexDirection: "row",
  },
  controlsRow: {
    width: "100%",
    flexDirection: "row",
    gap: 8,
  },
  ctrlBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  ctrlBtnActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  ctrlBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  ctrlBtnTextActive: {
    color: "#FFFFFF",
  },
  aiStepBtn: {
    flex: 1.15,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  aiStepBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  disabled: {
    opacity: 0.45,
  },
  optionsCard: {
    width: "100%",
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  optRow: {
    gap: 6,
  },
  optLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  pillGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  miniPillActive: {
    backgroundColor: COLORS.bezel,
    borderColor: COLORS.bezel,
  },
  miniPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSecondary,
  },
  miniPillTextActive: {
    color: "#FFFFFF",
  },
  samplePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amber,
  },
  samplePillText: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.ink,
  },
  inspectorBezel: {
    width: "100%",
    backgroundColor: COLORS.bezel,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  inspectorHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  inspectorTitle: {
    color: COLORS.inkOnDark,
    fontSize: 12,
    fontWeight: "800",
  },
  inspectorToggle: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: "700",
  },
  loopTimeline: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  loopNode: {
    backgroundColor: COLORS.bezelElevated,
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
    alignItems: "center",
    minWidth: 46,
    borderWidth: 1,
    borderColor: COLORS.bezelBorder,
  },
  loopNodeActive: {
    backgroundColor: COLORS.emerald,
    borderColor: COLORS.emerald,
  },
  loopNodeTitle: {
    color: COLORS.inkMutedOnDark,
    fontSize: 10,
    fontWeight: "700",
    fontFamily: FONTS.mono,
  },
  loopNodeMove: {
    color: COLORS.inkOnDark,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: FONTS.mono,
  },
  loopNodeTextActive: {
    color: "#FFFFFF",
  },
  inspectorReadout: {
    color: COLORS.inkMutedOnDark,
    fontSize: 11,
    fontFamily: FONTS.mono,
  },
});
