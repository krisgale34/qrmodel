import assert from "node:assert/strict";
import QRCode from "qrcode";
import jsQR from "jsqr";
import {
  BUILTIN_VERTICAL_MODELS,
  decodeModelFromQR,
  encodeModelToQR,
  runQRModel,
} from "@qrmodel/core";
import { buildQrSvgData } from "../src/utils/qrSvg";

/**
 * Renders a QR module matrix into an RGBA pixel buffer (with quiet zone & scale)
 * and decodes it optically with `jsQR` — proving physical camera scannability
 * for every single-QR model up to Version 40 (Gomoku 18,749-weight Transformer).
 */
function renderMatrixToRgba(
  value: string,
  ecLevel: "L" | "M" | "Q" | "H",
  scale = 4,
  quietZone = 4
): { data: Uint8ClampedArray; width: number; height: number; version: number } {
  const qr = QRCode.create(value, { errorCorrectionLevel: ecLevel });
  const count = qr.modules.size;
  const totalModules = count + quietZone * 2;
  const width = totalModules * scale;
  const height = totalModules * scale;
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255); // White background + alpha 255

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      const isDark = qr.modules.data[r * count + c];
      if (!isDark) continue;
      const startY = (r + quietZone) * scale;
      const startX = (c + quietZone) * scale;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const idx = ((startY + dy) * width + (startX + dx)) * 4;
          rgba[idx] = 0;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
          rgba[idx + 3] = 255;
        }
      }
    }
  }
  return { data: rgba, width, height, version: qr.version };
}

console.log("=== Optical Pixel-Bitmap QR Generation -> Camera Vision Decode -> Offline Run E2E ===");
for (const model of BUILTIN_VERTICAL_MODELS) {
  const enc = encodeModelToQR(model);
  const svgInfo = buildQrSvgData(enc.qrString, enc.recommendedEcLevel, 4);
  assert.ok(svgInfo.pathD.length > 100, "SVG path must be generated");

  const img = renderMatrixToRgba(enc.qrString, enc.recommendedEcLevel, 4, 4);
  const scanned = jsQR(img.data, img.width, img.height);
  assert.ok(scanned, `Optical jsQR decoder must recognize ${model.id} (QR v${img.version})`);
  assert.equal(scanned.data, enc.qrString, `Optical payload must match ${model.id} bit-for-bit`);

  const decoded = decodeModelFromQR(scanned.data);
  assert.equal(decoded.manifest.id, model.id);

  const sampleInput =
    model.kind === "board-15x15"
      ? { moves: ["H8", "H9", "I8", "G8", "I9", "J8", "G7"], loops: 13 }
      : model.samples?.[0]?.input ?? "Hello world";

  const out = runQRModel(scanned.data, sampleInput);
  assert.ok(out.ok);
  console.log(
    `  [OPTICAL OK] ${model.id.padEnd(22)} | QR v${String(img.version).padStart(2)} (${img.width}x${
      img.height
    }px) -> Scanned & Executed -> ${out.primary} (${out.latencyUs} µs)`
  );
}
