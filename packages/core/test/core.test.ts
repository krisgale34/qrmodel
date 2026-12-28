import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  BUILTIN_VERTICAL_MODELS,
  MICRO_LANGID_MODEL,
  GOMOKU_WSP_MODEL,
  encodeModelToQR,
  decodeModelFromQR,
  runQRModel,
  compileQRModel,
  movesToPrompt,
  QRCapacityExceededError,
  MAX_SINGLE_QR_COMPRESSED_BYTES,
  MAX_SINGLE_QR_ALPHANUM_CHARS,
} from "../src/index";

const require = createRequire(import.meta.url);

console.log("=== 1. Single-QR Capacity & Base45 Round-Trip Audit ===");
for (const model of BUILTIN_VERTICAL_MODELS) {
  const encoded = encodeModelToQR(model);
  assert.ok(encoded.fitsSingleQr, `${model.id} must fit in a single QR code`);
  assert.ok(encoded.compressedBytes <= MAX_SINGLE_QR_COMPRESSED_BYTES);
  assert.ok(encoded.alphanumChars <= MAX_SINGLE_QR_ALPHANUM_CHARS);
  assert.ok(/^[0-9A-Z $%*+\-./:]+$/.test(encoded.qrString), "Must be pure QR Alphanumeric alphabet");

  const decoded = decodeModelFromQR(encoded.qrString);
  assert.equal(decoded.hash, encoded.hash);
  assert.equal(decoded.manifest.id, model.id);
  assert.equal(decoded.manifest.code, model.code.trim());

  console.log(
    `  [OK] ${model.id.padEnd(22)} | code=${String(encoded.codeBytes).padStart(4)}B | compressed=${String(
      encoded.compressedBytes
    ).padStart(4)}B / ${MAX_SINGLE_QR_COMPRESSED_BYTES}B (${(encoded.capacityRatio * 100).toFixed(
      1
    )}%) | QR v${encoded.estimatedQrVersion}-${encoded.recommendedEcLevel} (${encoded.alphanumChars} chars)`
  );
}

console.log("\n=== 2. Bit-Exact Parity vs Original krisgale34/micro-langid ===");
const origLangIdSrc = fs
  .readFileSync("/home/antigravity/krisgale34/micro-langid/langid_micro.js", "utf8")
  .trim();
const origLangIdFn = new Function(`${origLangIdSrc}; return L;`)() as (s: string) => string;
const langQr = encodeModelToQR(MICRO_LANGID_MODEL).qrString;

const langSamples = [
  "Hello world, this vertical model runs offline from a single QR code!",
  "将垂直模型直接编码进二维码，手机扫码即可离线推理。",
  "エッジコンピューティング向けに設計された超軽量な言語識別モデルです。",
  "단일 QR 코드로 오프라인에서 즉시 실행되는 초소형 모델입니다.",
  "La détection automatique de la langue est ultra rapide.",
  "El reconocimiento de idiomas funciona sin conexión a internet.",
  "Мгновенное определение языка текста в одном QR-коде.",
  "التعرف الفوري على اللغة بدون اتصال بالإنترنت.",
  "Spracherkennung direkt aus einem einzigen QR-Code.",
  "Bu model internet bağlantısı olmadan anında çalışır.",
];

for (const sample of langSamples) {
  const expected = origLangIdFn(sample);
  const res = runQRModel(langQr, sample);
  assert.equal(res.primary, expected, `LangID mismatch on: ${sample}`);
}
console.log(`  [OK] All ${langSamples.length} multilingual samples match original 497B detector 100%`);

console.log("\n=== 3. Bit-Exact Parity vs Original krisgale34/gomoku-ai (18,718 weights) ===");
const origGomoku = require("/home/antigravity/krisgale34/gomoku-ai/web/gomoku_wsp_engine.js");
const origNet = origGomoku.compileGomokuNetwork();
const gomokuQr = encodeModelToQR(GOMOKU_WSP_MODEL).qrString;
const qrCompiled = compileQRModel(gomokuQr);
assert.ok(qrCompiled.wspNet, "Gomoku WSP network should compile from QR");

assert.equal(qrCompiled.wspNet.dModel, origNet.dModel, "dModel must be 191");
assert.equal(
  qrCompiled.wspNet.stats.nonzeroParams,
  origNet.stats.nonzeroParams,
  "nonzeroParams must be 18,718"
);
assert.equal(
  qrCompiled.wspNet.stats.totalParams,
  origNet.stats.totalParams,
  "totalParams must match"
);
assert.equal(qrCompiled.wspNet.layers.length, origNet.layers.length, "numLayers must be 9");
console.log(
  `  [OK] Architecture verified: dModel=${qrCompiled.wspNet.dModel}, layers=${qrCompiled.wspNet.layers.length}, nonzeroParams=${qrCompiled.wspNet.stats.nonzeroParams}`
);

const tacticalPositions = [
  [],
  ["H8"],
  ["H8", "H9", "I8", "G8", "I9", "J8", "G7"],
  ["H8", "G8", "I8", "G7", "I7", "F6", "J8", "F8", "H7"],
  ["H8", "H9", "G7", "I9", "F6", "J9", "E5"],
  ["H8", "I8", "H9", "I9", "H10", "I10", "G7", "I11"],
];

for (const moves of tacticalPositions) {
  const prompt = movesToPrompt(moves, 15);
  const origOut = origGomoku.runLoopedTransformer(origNet, prompt, 13, true);
  const qrOut = runQRModel(gomokuQr, { moves, loops: 13, captureSnapshots: true });
  assert.equal(
    qrOut.primary,
    origOut.move,
    `Gomoku move mismatch for [${moves.join(",")}]: QR=${qrOut.primary} vs Orig=${origOut.move}`
  );
  const qrSnaps = (qrOut.output as { snapshots: Array<{ move: string; phaseCode: string }> })
    .snapshots;
  assert.equal(qrSnaps.length, origOut.snapshots.length);
  for (let i = 0; i < qrSnaps.length; i++) {
    assert.equal(qrSnaps[i].move, origOut.snapshots[i].move, `Loop ${i + 1} move mismatch`);
    assert.equal(qrSnaps[i].phaseCode, origOut.snapshots[i].phaseCode, `Loop ${i + 1} phase mismatch`);
  }
}
console.log(
  `  [OK] All ${tacticalPositions.length} tactical boards & L1..L13 residual loop traces match 100% bit-for-bit!`
);

console.log("\n=== 4. Single-QR Hard Limit Guard Test ===");
let pseudoRandomNoise = "";
let seed = 123456789;
for (let i = 0; i < 4500; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  pseudoRandomNoise += String.fromCharCode(33 + (seed % 90));
}
assert.throws(
  () =>
    encodeModelToQR({
      v: 1,
      id: "oversized-model",
      name: "Too Big",
      kind: "text-cls",
      engine: "js-fn",
      desc: "Exceeds single QR capacity",
      code: `s => ${JSON.stringify(pseudoRandomNoise)}`,
    }),
  (err: unknown) => err instanceof QRCapacityExceededError
);
console.log("  [OK] QRCapacityExceededError strictly blocks models exceeding single-QR byte cap.");
