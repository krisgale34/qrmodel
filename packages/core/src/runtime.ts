import { decodeModelFromQR, encodeModelToQR, QRM1_PREFIX } from "./codec";
import {
  createGrid2DWSP,
  runLoopedTransformer,
  movesToPrompt,
  promptToCells,
  cellsToPrompt,
  coordToCell,
  detectFiveInARow,
  type LoopedWSPNetwork,
} from "./wsp";
import type { BoardRunInput, ModelRunResult, QRModelManifest } from "./types";

interface CompiledEntry {
  hash: string;
  manifest: QRModelManifest;
  compileMs: number;
  jsFn?: (input: unknown) => unknown;
  wspNet?: LoopedWSPNetwork;
}

const COMPILED_CACHE = new Map<string, CompiledEntry>();

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Compile a QRModelManifest in a clean scope and cache by content hash.
 */
export function compileQRModel(manifestOrQr: QRModelManifest | string): CompiledEntry {
  const resolved =
    typeof manifestOrQr === "string"
      ? decodeModelFromQR(manifestOrQr)
      : (() => {
          const enc = encodeModelToQR(manifestOrQr);
          return { manifest: manifestOrQr, hash: enc.hash };
        })();

  const cached = COMPILED_CACHE.get(resolved.hash);
  if (cached) return cached;

  const t0 = nowMs();
  const { manifest, hash } = resolved;

  if (manifest.engine === "js-fn") {
    // Evaluate pure micro-model expression with shadowed dangerous globals
    const factory = new Function(
      "fetch",
      "XMLHttpRequest",
      "WebSocket",
      "process",
      `const __fn = (${manifest.code}); return __fn;`
    );
    const fn = factory(undefined, undefined, undefined, undefined) as (
      x: unknown
    ) => unknown;
    if (typeof fn !== "function") {
      throw new Error(`Model '${manifest.id}' did not evaluate to a callable function`);
    }
    const entry: CompiledEntry = {
      hash,
      manifest,
      compileMs: Number((nowMs() - t0).toFixed(3)),
      jsFn: fn,
    };
    COMPILED_CACHE.set(hash, entry);
    return entry;
  }

  if (manifest.engine === "looped-wsp") {
    const builderFactory = new Function(
      "fetch",
      "process",
      `"use strict"; const __build = (${manifest.code}); return __build;`
    );
    const buildFn = builderFactory(undefined, undefined) as (
      ctx: ReturnType<typeof createGrid2DWSP>
    ) => LoopedWSPNetwork;
    if (typeof buildFn !== "function") {
      throw new Error(`LoopedWSP model '${manifest.id}' did not evaluate to a builder function`);
    }
    const wspNet = buildFn(createGrid2DWSP(15));
    const entry: CompiledEntry = {
      hash,
      manifest,
      compileMs: Number((nowMs() - t0).toFixed(3)),
      wspNet,
    };
    COMPILED_CACHE.set(hash, entry);
    return entry;
  }

  throw new Error(`Unsupported model engine: ${String(manifest.engine)}`);
}

function normalizeBoardRunInput(raw: unknown, defaultLoops = 13): {
  prompt: string;
  cells: string[];
  loops: number;
  captureSnapshots: boolean;
} {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.includes("\n") && /^[.XOo\r\n ]+$/.test(trimmed)) {
      const cells = promptToCells(trimmed, 15);
      return { prompt: cellsToPrompt(cells, 15), cells, loops: defaultLoops, captureSnapshots: false };
    }
    const moveList = trimmed
      ? trimmed
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const prompt = movesToPrompt(moveList, 15);
    return { prompt, cells: promptToCells(prompt, 15), loops: defaultLoops, captureSnapshots: false };
  }

  if (raw && typeof raw === "object") {
    const obj = raw as BoardRunInput & { input?: unknown; text?: unknown };
    if (obj.input !== undefined && !obj.board && !obj.moves) {
      return normalizeBoardRunInput(obj.input, obj.loops ?? defaultLoops);
    }
    if (obj.text !== undefined && !obj.board && !obj.moves) {
      return normalizeBoardRunInput(obj.text, obj.loops ?? defaultLoops);
    }
    const loops = Math.max(1, Math.min(25, Number(obj.loops || defaultLoops)));
    const captureSnapshots = Boolean(obj.captureSnapshots);
    if (Array.isArray(obj.moves)) {
      const prompt = movesToPrompt(obj.moves.map(String), 15);
      return { prompt, cells: promptToCells(prompt, 15), loops, captureSnapshots };
    }
    if (typeof obj.board === "string") {
      const cells = promptToCells(obj.board, 15);
      return { prompt: cellsToPrompt(cells, 15), cells, loops, captureSnapshots };
    }
  }

  const emptyCells = new Array<string>(225).fill(".");
  return {
    prompt: cellsToPrompt(emptyCells, 15),
    cells: emptyCells,
    loops: defaultLoops,
    captureSnapshots: false,
  };
}

/**
 * Execute any vertical micro-model (either from a `QRM1:...` QR payload or manifest).
 */
export function runQRModel(
  manifestOrQr: QRModelManifest | string,
  input: unknown,
  options?: { loops?: number; captureSnapshots?: boolean }
): ModelRunResult {
  const entry = compileQRModel(manifestOrQr);
  const { manifest, hash, compileMs } = entry;
  const t0 = nowMs();

  if (manifest.engine === "looped-wsp" && entry.wspNet) {
    const mergedInput =
      options && (options.loops !== undefined || options.captureSnapshots !== undefined)
        ? typeof input === "object" && input !== null
          ? { ...(input as Record<string, unknown>), ...options }
          : { input, ...options }
        : input;

    const { prompt, cells, loops, captureSnapshots } = normalizeBoardRunInput(
      mergedInput,
      manifest.loops ?? 13
    );

    let xCount = 0;
    let oCount = 0;
    for (const c of cells) {
      if (c === "X") xCount++;
      else if (c === "O") oCount++;
    }
    const nextPlayer: "X" | "O" = xCount <= oCount ? "X" : "O";
    const winCheck = detectFiveInARow(cells, 15);

    const { move, elapsedMs, snapshots } = runLoopedTransformer(
      entry.wspNet,
      prompt,
      loops,
      captureSnapshots
    );
    const pos = coordToCell(move, 15);
    const latencyMs = Number(elapsedMs.toFixed(3));
    const latencyUs = Number((elapsedMs * 1000).toFixed(1));

    return {
      ok: true,
      modelId: manifest.id,
      hash,
      kind: manifest.kind,
      engine: manifest.engine,
      primary: move,
      displayLabel: `${nextPlayer === "X" ? "Black (X)" : "White (O)"} → ${move}`,
      output: {
        move,
        row: pos?.row ?? -1,
        col: pos?.col ?? -1,
        nextPlayer,
        stonesOnBoard: xCount + oCount,
        loops,
        existingWinner: winCheck.winner,
        winningLine: winCheck.line,
        stats: entry.wspNet.stats,
        ...(captureSnapshots ? { snapshots } : {}),
      },
      latencyMs,
      latencyUs,
      compileMs,
    };
  }

  // js-fn execution
  const normalizedText =
    typeof input === "string"
      ? input
      : input && typeof input === "object" && "text" in (input as Record<string, unknown>)
      ? String((input as Record<string, unknown>).text ?? "")
      : input && typeof input === "object" && "input" in (input as Record<string, unknown>)
      ? (input as Record<string, unknown>).input
      : manifest.kind === "text-cls"
      ? String(input ?? "")
      : input;

  const rawOut = entry.jsFn!(normalizedText);
  const elapsedMs = nowMs() - t0;
  const latencyMs = Number(elapsedMs.toFixed(4));
  const latencyUs = Number((elapsedMs * 1000).toFixed(2));

  let primary = "";
  let displayLabel: string | undefined;

  if (typeof rawOut === "string") {
    primary = rawOut;
    displayLabel = manifest.labels?.[rawOut] ?? rawOut;
  } else if (rawOut && typeof rawOut === "object") {
    const rec = rawOut as Record<string, unknown>;
    const keyCandidate =
      rec.label ?? rec.intent ?? rec.verdict ?? rec.polarity ?? rec.lang ?? rec.code;
    primary = keyCandidate !== undefined ? String(keyCandidate) : JSON.stringify(rawOut);
    displayLabel = manifest.labels?.[primary] ?? primary;
  } else {
    primary = String(rawOut);
  }

  return {
    ok: true,
    modelId: manifest.id,
    hash,
    kind: manifest.kind,
    engine: manifest.engine,
    primary,
    displayLabel,
    output:
      typeof rawOut === "string" && manifest.labels?.[rawOut]
        ? { code: rawOut, label: manifest.labels[rawOut] }
        : rawOut,
    latencyMs,
    latencyUs,
    compileMs,
  };
}

export function isQRModelPayload(str: string): boolean {
  const t = str.trim();
  return t.startsWith(QRM1_PREFIX) || t.startsWith("qrm1:");
}
