export type ModelKind = "text-cls" | "board-15x15" | "json-fn";
export type ModelEngine = "js-fn" | "looped-wsp";
export type QREcLevel = "L" | "M" | "Q" | "H";

export interface ModelSample {
  label: string;
  input: string;
}

export interface QRModelManifest {
  /** Protocol version (always 1) */
  v: 1;
  /** Short slug identifier, e.g. "micro-langid" or "gomoku-wsp" */
  id: string;
  /** Display title */
  name: string;
  /** Vertical task kind determining UI & API schema */
  kind: ModelKind;
  /** Underlying deterministic micro-runtime */
  engine: ModelEngine;
  /** Concise one-line functional description */
  desc: string;
  /** Compact model source / weight-space recipe */
  code: string;
  /** Default recurrent loop depth for looped-wsp models */
  loops?: number;
  /** Optional compact label dictionary (code -> display name) */
  labels?: Record<string, string>;
  /** Quick interactive sample inputs */
  samples?: ModelSample[];
}

export interface QRBudgetReport {
  fitsSingleQr: boolean;
  rawJsonBytes: number;
  codeBytes: number;
  compressedBytes: number;
  maxCompressedBytes: number;
  alphanumChars: number;
  maxAlphanumChars: number;
  capacityRatio: number;
  estimatedQrVersion: number;
  recommendedEcLevel: QREcLevel;
  hash: string;
}

export interface QREncodeResult extends QRBudgetReport {
  qrString: string;
  manifest: QRModelManifest;
}

export interface LoopedWSPSnapshot {
  loop: number;
  phaseCode: string;
  move: string;
  bestCol: number;
  bestRow: number;
  activeRoot: number;
  virtualReplyCell: number;
  finalScores: Float32Array;
  sBaseScores: Float32Array;
  pickScores: Float32Array;
  virtualMy: Float32Array;
  virtualOpp: Float32Array;
}

export interface BoardRunInput {
  board?: string;
  moves?: string[];
  loops?: number;
  captureSnapshots?: boolean;
}

export interface ModelRunResult {
  ok: true;
  modelId: string;
  hash: string;
  kind: ModelKind;
  engine: ModelEngine;
  output: unknown;
  /** Formatted primary result string or move coordinate */
  primary: string;
  /** Human-readable mapped label if available */
  displayLabel?: string;
  latencyMs: number;
  latencyUs: number;
  compileMs?: number;
  meta?: Record<string, unknown>;
}
