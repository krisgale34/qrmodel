import type { QREcLevel } from "./types";

/**
 * RFC 9285 Base45 Alphabet — matches the exact 45-character ISO/IEC 18004
 * QR Code Alphanumeric Mode character set so `QRM1:<base45>` encodes at
 * 5.5 bits/char (up to 4,296 chars = 2,860 compressed binary bytes in 1 QR!).
 */
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const DECODE_MAP = new Int16Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) {
  DECODE_MAP[ALPHABET.charCodeAt(i)] = i;
}

export function base45Encode(bytes: Uint8Array): string {
  const out: string[] = [];
  const len = bytes.length;
  let i = 0;
  while (i + 1 < len) {
    const n = (bytes[i] << 8) | bytes[i + 1];
    const e = Math.floor(n / (45 * 45));
    const rem = n % (45 * 45);
    const d = Math.floor(rem / 45);
    const c = rem % 45;
    out.push(ALPHABET[c], ALPHABET[d], ALPHABET[e]);
    i += 2;
  }
  if (i < len) {
    const n = bytes[i];
    const d = Math.floor(n / 45);
    const c = n % 45;
    out.push(ALPHABET[c], ALPHABET[d]);
  }
  return out.join("");
}

export function base45Decode(str: string): Uint8Array {
  const len = str.length;
  if (len % 3 === 1) {
    throw new Error("Invalid Base45 length (remainder 1 is not permitted by RFC 9285)");
  }
  const vals = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const code = str.charCodeAt(i);
    const v = code < 128 ? DECODE_MAP[code] : -1;
    if (v < 0) {
      throw new Error(`Invalid Base45 character at index ${i}: ${JSON.stringify(str[i])}`);
    }
    vals[i] = v;
  }

  const outLen = Math.floor(len / 3) * 2 + (len % 3 === 2 ? 1 : 0);
  const out = new Uint8Array(outLen);
  let r = 0;
  let w = 0;
  while (r + 2 < len) {
    const n = vals[r] + vals[r + 1] * 45 + vals[r + 2] * 45 * 45;
    if (n > 0xffff) {
      throw new Error("Base45 triplet overflow (> 65535)");
    }
    out[w++] = (n >> 8) & 0xff;
    out[w++] = n & 0xff;
    r += 3;
  }
  if (r < len) {
    const n = vals[r] + vals[r + 1] * 45;
    if (n > 0xff) {
      throw new Error("Base45 pair overflow (> 255)");
    }
    out[w++] = n;
  }
  return out;
}

/** CRC-16/CCITT-FALSE for fast offline QR frame integrity verification */
export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** Deterministic 32-bit FNV-1a hash as 8-char lowercase hex string */
export function fnv1aHex(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * ISO/IEC 18004 QR Code Alphanumeric character capacities for Versions 1..40
 * across Error Correction Levels L (7%), M (15%), Q (25%), H (30%).
 */
const QR_ALPHANUM_CAP_L = [
  25, 47, 77, 114, 154, 195, 224, 279, 335, 395,
  468, 535, 619, 667, 758, 854, 938, 1046, 1153, 1249,
  1352, 1460, 1588, 1704, 1853, 1990, 2132, 2223, 2369, 2520,
  2677, 2840, 3009, 3183, 3351, 3537, 3729, 3927, 4087, 4296,
];

const QR_MAX_ALPHANUM_BY_EC: Record<QREcLevel, number> = {
  H: 1852,
  Q: 2420,
  M: 3391,
  L: 4296,
};

export function estimateQrParams(alphanumChars: number): {
  version: number;
  ecLevel: QREcLevel;
} {
  let ecLevel: QREcLevel = "L";
  if (alphanumChars <= 800) ecLevel = "H";
  else if (alphanumChars <= 1600) ecLevel = "Q";
  else if (alphanumChars <= 2800) ecLevel = "M";
  else if (alphanumChars <= QR_MAX_ALPHANUM_BY_EC.L) ecLevel = "L";

  const scale = ecLevel === "H" ? 2.3 : ecLevel === "Q" ? 1.75 : ecLevel === "M" ? 1.26 : 1.0;
  const effectiveChars = Math.min(4296, Math.ceil(alphanumChars * scale));
  for (let v = 0; v < QR_ALPHANUM_CAP_L.length; v++) {
    if (QR_ALPHANUM_CAP_L[v] >= effectiveChars) {
      return { version: v + 1, ecLevel };
    }
  }
  return { version: 40, ecLevel: "L" };
}
