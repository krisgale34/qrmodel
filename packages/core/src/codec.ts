import { deflateSync, inflateSync, strToU8, strFromU8 } from "fflate";
import { base45Encode, base45Decode, crc16, fnv1aHex, estimateQrParams } from "./base45";
import type {
  QRModelManifest,
  QRBudgetReport,
  QREncodeResult,
  ModelKind,
  ModelEngine,
} from "./types";

export const QRM1_PREFIX = "QRM1:";
/** Maximum ISO/IEC 18004 Version 40-L Alphanumeric characters in a single QR code */
export const MAX_SINGLE_QR_ALPHANUM_CHARS = 4296;
/** Maximum compressed payload bytes (excluding 2-byte CRC16) that fit in 4,296 Base45 chars with "QRM1:" prefix */
export const MAX_SINGLE_QR_COMPRESSED_BYTES = 2858;

export class QRCapacityExceededError extends Error {
  readonly compressedBytes: number;
  readonly maxCompressedBytes: number;
  readonly alphanumChars: number;
  readonly maxAlphanumChars: number;

  constructor(report: QRBudgetReport) {
    super(
      `Model exceeds single-QR physical capacity: ${report.compressedBytes} B compressed (${report.alphanumChars} chars) > limit ${report.maxCompressedBytes} B (${report.maxAlphanumChars} chars). Trim model weights/code to fit a single offline QR code.`
    );
    this.name = "QRCapacityExceededError";
    this.compressedBytes = report.compressedBytes;
    this.maxCompressedBytes = report.maxCompressedBytes;
    this.alphanumChars = report.alphanumChars;
    this.maxAlphanumChars = report.maxAlphanumChars;
  }
}

interface WireEnvelope {
  v: 1;
  i: string;
  n: string;
  k: ModelKind;
  e: ModelEngine;
  d: string;
  c: string;
  r?: number;
  l?: Record<string, string>;
  s?: Array<[string, string]>;
}

function toWire(m: QRModelManifest): WireEnvelope {
  const wire: WireEnvelope = {
    v: 1,
    i: m.id.trim(),
    n: m.name.trim(),
    k: m.kind,
    e: m.engine,
    d: m.desc.trim(),
    c: m.code.trim(),
  };
  if (m.loops && m.loops > 0) wire.r = m.loops;
  if (m.labels && Object.keys(m.labels).length > 0) wire.l = m.labels;
  if (m.samples && m.samples.length > 0) {
    wire.s = m.samples.map((s) => [s.label, s.input]);
  }
  return wire;
}

function fromWire(w: WireEnvelope): QRModelManifest {
  if (!w || w.v !== 1 || typeof w.c !== "string" || !w.i || !w.k || !w.e) {
    throw new Error("Invalid QRM1 manifest structure");
  }
  return {
    v: 1,
    id: String(w.i),
    name: String(w.n || w.i),
    kind: w.k,
    engine: w.e,
    desc: String(w.d || ""),
    code: String(w.c),
    ...(w.r ? { loops: Number(w.r) } : {}),
    ...(w.l ? { labels: w.l } : {}),
    ...(Array.isArray(w.s)
      ? { samples: w.s.map(([label, input]) => ({ label: String(label), input: String(input) })) }
      : {}),
  };
}

function packCompressedFrame(manifest: QRModelManifest): {
  rawBytes: Uint8Array;
  compressed: Uint8Array;
  framed: Uint8Array;
  qrString: string;
  hash: string;
} {
  const wireJson = JSON.stringify(toWire(manifest));
  const rawBytes = strToU8(wireJson);
  const compressed = deflateSync(rawBytes, { level: 9 });
  const sum = crc16(compressed);
  const framed = new Uint8Array(compressed.length + 2);
  framed.set(compressed, 0);
  framed[compressed.length] = (sum >> 8) & 0xff;
  framed[compressed.length + 1] = sum & 0xff;
  const qrString = QRM1_PREFIX + base45Encode(framed);
  const hash = fnv1aHex(rawBytes);
  return { rawBytes, compressed, framed, qrString, hash };
}

/**
 * Inspect exact single-QR byte & alphanumeric budget without throwing when over limit.
 */
export function inspectModelBudget(manifest: QRModelManifest): QRBudgetReport {
  const { rawBytes, compressed, qrString, hash } = packCompressedFrame(manifest);
  const codeBytes = strToU8(manifest.code.trim()).length;
  const compressedBytes = compressed.length;
  const alphanumChars = qrString.length;
  const fitsSingleQr =
    alphanumChars <= MAX_SINGLE_QR_ALPHANUM_CHARS &&
    compressedBytes <= MAX_SINGLE_QR_COMPRESSED_BYTES;
  const { version, ecLevel } = estimateQrParams(alphanumChars);

  return {
    fitsSingleQr,
    rawJsonBytes: rawBytes.length,
    codeBytes,
    compressedBytes,
    maxCompressedBytes: MAX_SINGLE_QR_COMPRESSED_BYTES,
    alphanumChars,
    maxAlphanumChars: MAX_SINGLE_QR_ALPHANUM_CHARS,
    capacityRatio: Number((compressedBytes / MAX_SINGLE_QR_COMPRESSED_BYTES).toFixed(4)),
    estimatedQrVersion: version,
    recommendedEcLevel: ecLevel,
    hash,
  };
}

/**
 * Encode a vertical micro-model into a single self-contained offline QR payload (`QRM1:...`).
 * Strictly enforces the single-QR physical capacity limit.
 */
export function encodeModelToQR(manifest: QRModelManifest): QREncodeResult {
  const { rawBytes, compressed, qrString, hash } = packCompressedFrame(manifest);
  const codeBytes = strToU8(manifest.code.trim()).length;
  const compressedBytes = compressed.length;
  const alphanumChars = qrString.length;
  const fitsSingleQr =
    alphanumChars <= MAX_SINGLE_QR_ALPHANUM_CHARS &&
    compressedBytes <= MAX_SINGLE_QR_COMPRESSED_BYTES;
  const { version, ecLevel } = estimateQrParams(alphanumChars);

  const report: QRBudgetReport = {
    fitsSingleQr,
    rawJsonBytes: rawBytes.length,
    codeBytes,
    compressedBytes,
    maxCompressedBytes: MAX_SINGLE_QR_COMPRESSED_BYTES,
    alphanumChars,
    maxAlphanumChars: MAX_SINGLE_QR_ALPHANUM_CHARS,
    capacityRatio: Number((compressedBytes / MAX_SINGLE_QR_COMPRESSED_BYTES).toFixed(4)),
    estimatedQrVersion: version,
    recommendedEcLevel: ecLevel,
    hash,
  };

  if (!fitsSingleQr) {
    throw new QRCapacityExceededError(report);
  }

  return {
    ...report,
    qrString,
    manifest,
  };
}

/**
 * Decode & verify a scanned `QRM1:...` offline QR payload back into a vertical model manifest.
 */
export function decodeModelFromQR(qrInput: string): {
  manifest: QRModelManifest;
  hash: string;
  compressedBytes: number;
} {
  const trimmed = qrInput.trim();
  // Note: Base45 is uppercase alphanumeric; normalize accidental lowercase prefix
  const normalized = trimmed.startsWith("qrm1:")
    ? QRM1_PREFIX + trimmed.slice(5).toUpperCase()
    : trimmed;

  if (!normalized.startsWith(QRM1_PREFIX)) {
    throw new Error("Unrecognized QR format: expected 'QRM1:' offline model payload");
  }
  if (normalized.length > MAX_SINGLE_QR_ALPHANUM_CHARS) {
    throw new Error(
      `QR payload length (${normalized.length}) exceeds single-QR limit (${MAX_SINGLE_QR_ALPHANUM_CHARS})`
    );
  }

  const body = normalized.slice(QRM1_PREFIX.length);
  const framed = base45Decode(body);
  if (framed.length < 4) {
    throw new Error("Truncated QRM1 frame");
  }

  const compressed = framed.subarray(0, framed.length - 2);
  const expectedCrc = (framed[framed.length - 2] << 8) | framed[framed.length - 1];
  const actualCrc = crc16(compressed);
  if (expectedCrc !== actualCrc) {
    throw new Error(
      `QRM1 CRC-16 checksum mismatch (expected 0x${expectedCrc.toString(16)}, got 0x${actualCrc.toString(16)})`
    );
  }

  const rawBytes = inflateSync(compressed);
  const jsonStr = strFromU8(rawBytes);
  const parsed = JSON.parse(jsonStr) as WireEnvelope;
  const manifest = fromWire(parsed);
  const hash = fnv1aHex(strToU8(JSON.stringify(toWire(manifest))));

  return {
    manifest,
    hash,
    compressedBytes: compressed.length,
  };
}
