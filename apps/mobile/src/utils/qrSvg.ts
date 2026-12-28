import QRCode from "qrcode";
import type { QREcLevel } from "@qrmodel/core";

/**
 * Generates an ISO/IEC 18004 QR matrix offline (automatically utilizing
 * Alphanumeric Mode for `QRM1:...` Base45 payloads up to 4,296 chars / V40-L)
 * and merges horizontal runs into a single SVG `<Path d="..." />` string for 60fps rendering.
 */
export function buildQrSvgData(
  value: string,
  ecLevel: QREcLevel = "L",
  quietZone = 4
): {
  moduleCount: number;
  totalSize: number;
  pathD: string;
  version: number;
} {
  const qr = QRCode.create(value, {
    errorCorrectionLevel: ecLevel,
  });
  const count = qr.modules.size;
  const data = qr.modules.data;
  const totalSize = count + quietZone * 2;

  const chunks: string[] = [];
  for (let r = 0; r < count; r++) {
    const rowOffset = r * count;
    let c = 0;
    while (c < count) {
      if (data[rowOffset + c]) {
        let run = 1;
        while (c + run < count && data[rowOffset + c + run]) {
          run++;
        }
        chunks.push(`M${c + quietZone} ${r + quietZone}h${run}v1h-${run}z`);
        c += run;
      } else {
        c++;
      }
    }
  }

  return {
    moduleCount: count,
    totalSize,
    pathD: chunks.join(""),
    version: qr.version,
  };
}
