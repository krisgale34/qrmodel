import type { LoopedWSPSnapshot } from "./types";

export interface Sparse2D {
  rows: number;
  cols: number;
  nnz: number;
  rowPtr: Int32Array;
  c: Int32Array;
  v: Float64Array;
}

export interface HeadSpec {
  dk: number;
  dv: number;
  mask: string;
}

export interface WSPLayer {
  heads: HeadSpec[];
  Wq: Sparse2D | null;
  Wk: Sparse2D | null;
  Wv: Sparse2D | null;
  Wo: Sparse2D | null;
  d_ff: number;
  W1: Sparse2D;
  b1: Float64Array;
  W2: Sparse2D;
  b2: Float64Array;
}

export interface LoopedWSPNetwork {
  boardSize: number;
  dModel: number;
  dims: Record<string, number>;
  alphabet: string[];
  emb0: Float64Array;
  emb1: Float64Array;
  layers: WSPLayer[];
  W_out: Sparse2D;
  b_out: Float64Array;
  stats: {
    totalParams: number;
    nonzeroParams: number;
    numLayers: number;
  };
}

export function makeSparse2D(
  rows: number,
  cols: number,
  triplets: Array<[number, number, number]>
): Sparse2D {
  const map = new Map<number, number>();
  for (let i = 0; i < triplets.length; i++) {
    const [r, c, v] = triplets[i];
    if (v === 0) continue;
    const key = r * cols + c;
    map.set(key, (map.get(key) || 0) + v);
  }
  const rowBuckets: Array<Array<[number, number]>> = Array.from({ length: rows }, () => []);
  let nnz = 0;
  for (const [key, val] of map.entries()) {
    if (val !== 0) {
      const r = Math.floor(key / cols);
      const c = key - r * cols;
      rowBuckets[r].push([c, val]);
      nnz++;
    }
  }
  const rowPtr = new Int32Array(rows + 1);
  const cArr = new Int32Array(nnz);
  const vArr = new Float64Array(nnz);
  let ptr = 0;
  for (let r = 0; r < rows; r++) {
    rowPtr[r] = ptr;
    const bucket = rowBuckets[r];
    bucket.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < bucket.length; k++) {
      cArr[ptr] = bucket[k][0];
      vArr[ptr] = bucket[k][1];
      ptr++;
    }
  }
  rowPtr[rows] = ptr;
  return { rows, cols, nnz, rowPtr, c: cArr, v: vArr };
}

export class Dims {
  idx: Record<string, number> = {};
  names: string[] = [];
  scratchNonneg: number[] = [];
  scratchSigned: number[] = [];

  alloc(name: string, scratch: "nonneg" | "signed" | null = null): number {
    const i = this.names.length;
    this.idx[name] = i;
    this.names.push(name);
    if (scratch === "nonneg") this.scratchNonneg.push(i);
    else if (scratch === "signed") this.scratchSigned.push(i);
    return i;
  }

  allocMany(names: string[], scratch: "nonneg" | "signed" | null = null): void {
    for (const n of names) this.alloc(n, scratch);
  }

  get dModel(): number {
    return this.names.length;
  }
}

export type WeightMap = Record<number, number>;

export class MLPBuilder {
  dModel: number;
  units: Array<{
    inPairs: Array<[number, number]>;
    bias: number;
    outPairs: Array<[number, number]>;
  }> = [];

  constructor(dModel: number) {
    this.dModel = dModel;
  }

  addRelu(inObj: WeightMap, bias: number, outObj: WeightMap): this {
    const inPairs: Array<[number, number]> = [];
    for (const [k, v] of Object.entries(inObj)) {
      if (v !== 0) inPairs.push([Number(k), Number(v)]);
    }
    const outPairs: Array<[number, number]> = [];
    for (const [k, v] of Object.entries(outObj)) {
      if (v !== 0) outPairs.push([Number(k), Number(v)]);
    }
    if (outPairs.length > 0) {
      this.units.push({ inPairs, bias: Number(bias), outPairs });
    }
    return this;
  }

  clearNonneg(dim: number): this {
    return this.addRelu({ [dim]: 1.0 }, 0.0, { [dim]: -1.0 });
  }

  clearSigned(dim: number): this {
    this.addRelu({ [dim]: 1.0 }, 0.0, { [dim]: -1.0 });
    return this.addRelu({ [dim]: -1.0 }, 0.0, { [dim]: 1.0 });
  }

  addStep05(exprObj: WeightMap, k: number, outObj: WeightMap, extraBias = 0.0): this {
    const bHi = extraBias - (k - 0.75);
    const bLo = extraBias - (k - 0.25);
    const outPos: WeightMap = {};
    const outNeg: WeightMap = {};
    for (const [d, w] of Object.entries(outObj)) {
      outPos[Number(d)] = 2.0 * w;
      outNeg[Number(d)] = -2.0 * w;
    }
    this.addRelu(exprObj, bHi, outPos);
    return this.addRelu(exprObj, bLo, outNeg);
  }

  addGeInt05(exprObj: WeightMap, targetK: number, forbidObj: WeightMap, outObj: WeightMap): this {
    const comb: WeightMap = { ...exprObj };
    for (const [d, w] of Object.entries(forbidObj)) {
      const k = Number(d);
      comb[k] = (comb[k] || 0) - 10.0 * w;
    }
    return this.addStep05(comb, targetK, outObj);
  }

  addEqInt05(exprObj: WeightMap, targetK: number, forbidObj: WeightMap, outObj: WeightMap): this {
    const comb: WeightMap = { ...exprObj };
    for (const [d, w] of Object.entries(forbidObj)) {
      const k = Number(d);
      comb[k] = (comb[k] || 0) - 10.0 * w;
    }
    this.addStep05(comb, targetK, outObj);
    const negOut: WeightMap = {};
    for (const [d, w] of Object.entries(outObj)) negOut[Number(d)] = -w;
    return this.addStep05(comb, targetK + 1, negOut);
  }

  addGatedNonneg(
    valObj: WeightMap,
    gateObj: WeightMap,
    outObj: WeightMap,
    valBias = 0.0,
    gateTarget = 1,
    M = 256.0
  ): this {
    const inD: WeightMap = { ...valObj };
    for (const [d, w] of Object.entries(gateObj)) {
      const k = Number(d);
      inD[k] = (inD[k] || 0) + M * w;
    }
    return this.addRelu(inD, valBias - M * gateTarget, outObj);
  }

  addGatedSigned(
    valObj: WeightMap,
    gateObj: WeightMap,
    outObj: WeightMap,
    valBias = 0.0,
    gateTarget = 1,
    M = 256.0
  ): this {
    const posIn: WeightMap = { ...valObj };
    const negIn: WeightMap = {};
    for (const [d, w] of Object.entries(valObj)) negIn[Number(d)] = -w;
    for (const [d, w] of Object.entries(gateObj)) {
      const k = Number(d);
      posIn[k] = (posIn[k] || 0) + M * w;
      negIn[k] = (negIn[k] || 0) + M * w;
    }
    this.addRelu(posIn, valBias - M * gateTarget, outObj);
    const negOut: WeightMap = {};
    for (const [d, w] of Object.entries(outObj)) negOut[Number(d)] = -w;
    return this.addRelu(negIn, -valBias - M * gateTarget, negOut);
  }

  // Compact aliases for single-QR weight-space recipes
  r = this.addRelu.bind(this);
  s = this.addStep05.bind(this);
  ge = this.addGeInt05.bind(this);
  eq = this.addEqInt05.bind(this);
  gn = this.addGatedNonneg.bind(this);
  gs = this.addGatedSigned.bind(this);
  cn = this.clearNonneg.bind(this);
  cs = this.clearSigned.bind(this);

  build(): {
    d_ff: number;
    W1: Sparse2D;
    b1: Float64Array;
    W2: Sparse2D;
    b2: Float64Array;
  } {
    const dModel = this.dModel;
    if (this.units.length === 0) {
      return {
        d_ff: 1,
        W1: makeSparse2D(dModel, 1, []),
        b1: new Float64Array(1),
        W2: makeSparse2D(1, dModel, []),
        b2: new Float64Array(dModel),
      };
    }
    const dFf = this.units.length;
    const t1: Array<[number, number, number]> = [];
    const b1 = new Float64Array(dFf);
    const t2: Array<[number, number, number]> = [];
    const b2 = new Float64Array(dModel);
    for (let m = 0; m < dFf; m++) {
      const u = this.units[m];
      b1[m] = u.bias;
      for (const [r, v] of u.inPairs) t1.push([r, m, v]);
      for (const [c, v] of u.outPairs) t2.push([m, c, v]);
    }
    return {
      d_ff: dFf,
      W1: makeSparse2D(dModel, dFf, t1),
      b1,
      W2: makeSparse2D(dFf, dModel, t2),
      b2,
    };
  }
}

export interface RawHeadDef {
  dk: number;
  dv: number;
  mask: string;
  tq: Array<[number, number, number]>;
  tk: Array<[number, number, number]>;
  tv: Array<[number, number, number]>;
  to: Array<[number, number, number]>;
}

/**
 * Universal 2D Board Weight-Space Programming Context.
 * Pre-provides standard 2D coordinate embeddings, quadratic shift-attention heads,
 * and coordinate readout so vertical board models fit inside a single static QR code.
 */
export function createGrid2DWSP(boardSize = 15) {
  const stride = boardSize + 1;
  const D = new Dims();
  D.allocMany([
    "ONE", "IS_CELL", "IS_SINK", "IS_OUT0", "IS_OUT1",
    "ROW", "COL", "R2C2", "TIE_PRIOR", "IS_X", "IS_O",
  ]);
  const I = D.idx;
  const layers: WSPLayer[] = [];

  function mlp(): MLPBuilder {
    return new MLPBuilder(D.dModel);
  }

  function sh(
    dr: number,
    dc: number,
    valueMap: Array<[number | null, number]>,
    sinkValues: number[],
    beta = 36.0
  ): RawHeadDef {
    const dk = 4;
    const dv = valueMap.length;
    const scaleK = beta * Math.sqrt(dk);
    const tq: Array<[number, number, number]> = [
      [I.ROW, 0, 2.0],
      [I.ONE, 0, 2.0 * dr],
      [I.COL, 1, 2.0],
      [I.ONE, 1, 2.0 * dc],
      [I.R2C2, 2, -1.0],
      [I.ROW, 2, -2.0 * dr],
      [I.COL, 2, -2.0 * dc],
      [I.ONE, 2, -(dr * dr + dc * dc)],
      [I.ONE, 3, 1.0],
    ];
    const tk: Array<[number, number, number]> = [
      [I.ROW, 0, scaleK],
      [I.COL, 1, scaleK],
      [I.IS_CELL, 2, scaleK],
      [I.R2C2, 3, -scaleK],
      [I.ONE, 3, -10.0 * scaleK],
      [I.IS_CELL, 3, 10.0 * scaleK],
      [I.IS_SINK, 3, 9.5 * scaleK],
    ];
    const tv: Array<[number, number, number]> = [];
    const to: Array<[number, number, number]> = [];
    for (let vIdx = 0; vIdx < dv; vIdx++) {
      const [srcDim, dstDim] = valueMap[vIdx];
      if (srcDim !== null) tv.push([srcDim, vIdx, 1.0]);
      if (sinkValues[vIdx] !== 0) tv.push([I.IS_SINK, vIdx, sinkValues[vIdx]]);
      to.push([vIdx, dstDim, 1.0]);
    }
    return { dk, dv, mask: "none", tq, tk, tv, to };
  }

  function ph(headsList: RawHeadDef[] | null) {
    if (!headsList || headsList.length === 0) return null;
    const dModel = D.dModel;
    let qOff = 0;
    let vOff = 0;
    const tq: Array<[number, number, number]> = [];
    const tk: Array<[number, number, number]> = [];
    const tv: Array<[number, number, number]> = [];
    const to: Array<[number, number, number]> = [];
    const heads: HeadSpec[] = [];
    for (const h of headsList) {
      heads.push({ dk: h.dk, dv: h.dv, mask: h.mask });
      for (const [r, c, v] of h.tq) tq.push([r, qOff + c, v]);
      for (const [r, c, v] of h.tk) tk.push([r, qOff + c, v]);
      for (const [r, c, v] of h.tv) tv.push([r, vOff + c, v]);
      for (const [r, c, v] of h.to) to.push([vOff + r, c, v]);
      qOff += h.dk;
      vOff += h.dv;
    }
    return {
      heads,
      Wq: makeSparse2D(dModel, qOff, tq),
      Wk: makeSparse2D(dModel, qOff, tk),
      Wv: makeSparse2D(dModel, vOff, tv),
      Wo: makeSparse2D(vOff, dModel, to),
    };
  }

  function al(headsPack: ReturnType<typeof ph>, mlpBuilder?: MLPBuilder) {
    const built = (mlpBuilder || mlp()).build();
    layers.push({
      heads: headsPack ? headsPack.heads : [],
      Wq: headsPack ? headsPack.Wq : null,
      Wk: headsPack ? headsPack.Wk : null,
      Wv: headsPack ? headsPack.Wv : null,
      Wo: headsPack ? headsPack.Wo : null,
      ...built,
    });
  }

  function finish(bestColDim: number, bestRowDim: number): LoopedWSPNetwork {
    const dModel = D.dModel;
    const emb0 = new Float64Array(128 * dModel);
    emb0["X".charCodeAt(0) * dModel + I.IS_X] = 1.0;
    emb0["x".charCodeAt(0) * dModel + I.IS_X] = 1.0;
    emb0["O".charCodeAt(0) * dModel + I.IS_O] = 1.0;
    emb0["o".charCodeAt(0) * dModel + I.IS_O] = 1.0;

    const emb1 = new Float64Array(256 * dModel);
    for (let p = 0; p < 256; p++) emb1[p * dModel + I.ONE] = 1.0;
    emb1[0 * dModel + I.IS_OUT0] = 1.0;
    emb1[1 * dModel + I.IS_OUT1] = 1.0;
    emb1[boardSize * dModel + I.IS_SINK] = 1.0;

    const center = Math.floor(boardSize / 2);
    const cellsOrder: Array<[number, number]> = [];
    for (let r = 0; r < boardSize; r++) {
      for (let c = 0; c < boardSize; c++) cellsOrder.push([r, c]);
    }
    cellsOrder.sort((a, b) => {
      const da = (a[0] - center) ** 2 + (a[1] - center) ** 2;
      const db = (b[0] - center) ** 2 + (b[1] - center) ** 2;
      if (da !== db) return da - db;
      if (a[0] !== b[0]) return a[0] - b[0];
      return a[1] - b[1];
    });
    const rankMap = new Map<number, number>();
    cellsOrder.forEach(([r, c], rk) => rankMap.set(r * boardSize + c, rk));

    for (let r = 0; r < boardSize; r++) {
      for (let c = 0; c < boardSize; c++) {
        const p = r * stride + c;
        emb1[p * dModel + I.IS_CELL] = 1.0;
        emb1[p * dModel + I.ROW] = r;
        emb1[p * dModel + I.COL] = c;
        emb1[p * dModel + I.R2C2] = r * r + c * c;
        emb1[p * dModel + I.TIE_PRIOR] = 0.5 - 0.002 * (rankMap.get(r * boardSize + c) ?? 0);
      }
    }

    const alphabet = [""];
    for (let c = 0; c < boardSize; c++) alphabet.push(String.fromCharCode(65 + c));
    for (let r = 0; r < boardSize; r++) alphabet.push(String(boardSize - r));

    const tOut: Array<[number, number, number]> = [
      [I.IS_OUT0, 0, -600.0],
      [I.IS_OUT1, 0, -600.0],
    ];
    const bOut = new Float64Array(alphabet.length);
    bOut[0] = 100.0;
    for (let c = 0; c < boardSize; c++) {
      const idx = 1 + c;
      bOut[idx] = -500.0;
      tOut.push([I.IS_OUT0, idx, 500.0 - c * c]);
      tOut.push([bestColDim, idx, 2.0 * c]);
    }
    for (let r = 0; r < boardSize; r++) {
      const idx = 1 + boardSize + r;
      bOut[idx] = -500.0;
      tOut.push([I.IS_OUT1, idx, 500.0 - r * r]);
      tOut.push([bestRowDim, idx, 2.0 * r]);
    }
    const W_out = makeSparse2D(dModel, alphabet.length, tOut);

    const numCells = boardSize * boardSize;
    let totalParams = 128 * dModel + 256 * dModel + dModel * alphabet.length + alphabet.length;
    let nonzeroParams = 4 + 256 + 3 + numCells * 5 + W_out.nnz + bOut.length;
    for (const L of layers) {
      totalParams += dModel * L.d_ff + L.d_ff + L.d_ff * dModel + dModel;
      nonzeroParams += L.W1.nnz + L.W2.nnz;
      for (let i = 0; i < L.b1.length; i++) if (L.b1[i] !== 0) nonzeroParams++;
      if (L.Wq && L.Wk && L.Wv && L.Wo) {
        totalParams += 2 * dModel * L.Wq.cols + dModel * L.Wv.cols + L.Wo.rows * dModel;
        nonzeroParams += L.Wq.nnz + L.Wk.nnz + L.Wv.nnz + L.Wo.nnz;
      }
    }

    return {
      boardSize,
      dModel,
      dims: I,
      alphabet,
      emb0,
      emb1,
      layers,
      W_out,
      b_out: bOut,
      stats: { totalParams, nonzeroParams, numLayers: layers.length },
    };
  }

  function gmax(
    tk: Array<[number, number]>,
    tvDims: number[],
    toDims: number[]
  ): RawHeadDef {
    return {
      dk: 1,
      dv: tvDims.length,
      mask: "none",
      tq: [[I.ONE, 0, 1.0]],
      tk: tk.map(([d, w]) => [d, 0, w]),
      tv: tvDims.map((d, idx) => [d, idx, 1.0]),
      to: toDims.map((d, idx) => [idx, d, 1.0]),
    };
  }

  function allocRays(radius = 4) {
    const offs: number[] = [];
    for (let k = -radius; k <= radius; k++) if (k !== 0) offs.push(k);
    const rn = (a: number, o: number, k: number) => `R${a}_${o}_${k}`;
    for (let a = 0; a < 4; a++) {
      for (const o of offs) {
        for (let k = 0; k < 3; k++) D.alloc(rn(a, o, k), "nonneg");
      }
    }
    const rd = (a: number, o: number, k: number) => I[rn(a, o, k)];
    const buildHeads = (myDim: number, oppDim: number) => {
      const h1: RawHeadDef[] = [];
      const h2: RawHeadDef[] = [];
      const axes: Array<[number, number]> = [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
      ];
      for (let a = 0; a < 4; a++) {
        const [dr, dc] = axes[a];
        for (const s of [-1, 1]) {
          h1.push(
            sh(
              s * dr,
              s * dc,
              [
                [myDim, rd(a, s, 0)],
                [oppDim, rd(a, s, 1)],
                [null, rd(a, s, 2)],
              ],
              [0, 0, 1]
            )
          );
          h2.push(
            sh(
              2 * s * dr,
              2 * s * dc,
              [
                [myDim, rd(a, 2 * s, 0)],
                [oppDim, rd(a, 2 * s, 1)],
                [null, rd(a, 2 * s, 2)],
                [rd(a, s, 0), rd(a, 3 * s, 0)],
                [rd(a, s, 1), rd(a, 3 * s, 1)],
                [rd(a, s, 2), rd(a, 3 * s, 2)],
              ],
              [0, 0, 1, 0, 0, 1]
            ),
            sh(
              4 * s * dr,
              4 * s * dc,
              [
                [myDim, rd(a, 4 * s, 0)],
                [oppDim, rd(a, 4 * s, 1)],
                [null, rd(a, 4 * s, 2)],
              ],
              [0, 0, 1]
            )
          );
        }
      }
      return { h1, h2 };
    };
    return { rd, offs, buildHeads };
  }

  return {
    D,
    I,
    AXES: [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ] as Array<[number, number]>,
    OFFSETS: [-4, -3, -2, -1, 1, 2, 3, 4],
    mlp,
    sh,
    ph,
    al,
    gmax,
    allocRays,
    finish,
    makeSparse2D,
  };
}

export function tokenizeWSP(text: string): Array<[number, number]> {
  const out = new Array<[number, number]>(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i] = [code < 0 ? 0 : code > 127 ? 127 : code, i > 255 ? 255 : i];
  }
  return out;
}

function sparseMatmul(
  X: Float64Array,
  n: number,
  inCols: number,
  W: Sparse2D,
  bias: Float64Array | null = null
): Float64Array {
  const outCols = W.cols;
  const Y = new Float64Array(n * outCols);
  if (bias) {
    for (let i = 0; i < n; i++) Y.set(bias, i * outCols);
  }
  const { rowPtr, c: cArr, v: vArr, rows } = W;
  for (let i = 0; i < n; i++) {
    const xBase = i * inCols;
    const yBase = i * outCols;
    for (let r = 0; r < rows; r++) {
      const xv = X[xBase + r];
      if (xv === 0.0) continue;
      const end = rowPtr[r + 1];
      for (let idx = rowPtr[r]; idx < end; idx++) {
        Y[yBase + cArr[idx]] += xv * vArr[idx];
      }
    }
  }
  return Y;
}

function sparseMatmulAdd(
  H: Float64Array,
  X: Float64Array,
  n: number,
  inCols: number,
  W: Sparse2D
): void {
  const outCols = W.cols;
  const { rowPtr, c: cArr, v: vArr, rows } = W;
  for (let i = 0; i < n; i++) {
    const xBase = i * inCols;
    const hBase = i * outCols;
    for (let r = 0; r < rows; r++) {
      const xv = X[xBase + r];
      if (xv === 0.0) continue;
      const end = rowPtr[r + 1];
      for (let idx = rowPtr[r]; idx < end; idx++) {
        H[hBase + cArr[idx]] += xv * vArr[idx];
      }
    }
  }
}

function floatArraysEqual(a: Float64Array | null, b: Float64Array | null): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function decodeLogits(net: LoopedWSPNetwork, h: Float64Array, n: number): string {
  const logits = sparseMatmul(h, n, net.dModel, net.W_out, net.b_out);
  const A = net.alphabet.length;
  let res = "";
  for (let i = 0; i < n; i++) {
    const base = i * A;
    let bestIdx = 0;
    let bestVal = logits[base];
    for (let a = 1; a < A; a++) {
      const val = logits[base + a];
      if (val > bestVal) {
        bestVal = val;
        bestIdx = a;
      }
    }
    res += net.alphabet[bestIdx];
  }
  return res;
}

export function runLoopedTransformer(
  net: LoopedWSPNetwork,
  text: string,
  R = 13,
  captureSnapshots = false
): {
  move: string;
  elapsedMs: number;
  snapshots: LoopedWSPSnapshot[];
} {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const tokens = tokenizeWSP(text);
  const n = tokens.length;
  const d = net.dModel;
  const D = net.dims;
  const bSize = net.boardSize || 15;
  const stride = bSize + 1;
  const numCells = bSize * bSize;

  const h = new Float64Array(n * d);
  for (let i = 0; i < n; i++) {
    const [t0i, t1i] = tokens[i];
    const base = i * d;
    const e0Base = t0i * d;
    const e1Base = t1i * d;
    for (let k = 0; k < d; k++) {
      h[base + k] = net.emb0[e0Base + k] + net.emb1[e1Base + k];
    }
  }

  const snapshots: LoopedWSPSnapshot[] = [];
  const scoresBuf = new Float64Array(n);
  const activeIdx = new Int32Array(n);
  const attnMemo = new Array<{
    Q: Float64Array;
    K: Float64Array;
    heads: number[][][];
  } | null>(net.layers.length).fill(null);

  const canSnapshot =
    captureSnapshots &&
    D.CUR_MY !== undefined &&
    D.FINAL_SCORE !== undefined &&
    D.BEST_COL !== undefined;

  for (let loop = 0; loop < R; loop++) {
    let loopVirtualMy: Float32Array = new Float32Array(0);
    let loopVirtualOpp: Float32Array = new Float32Array(0);
    let loopPickScores: Float32Array = new Float32Array(0);
    let loopActiveRoot = -1;
    let phaseCode = "PH0";

    for (let lIdx = 0; lIdx < net.layers.length; lIdx++) {
      const L = net.layers[lIdx];

      if (L.heads.length > 0 && L.Wq && L.Wk && L.Wv && L.Wo) {
        const sk = L.Wq.cols;
        const sv = L.Wv.cols;
        const Q = sparseMatmul(h, n, d, L.Wq);
        const K = sparseMatmul(h, n, d, L.Wk);
        const V = sparseMatmul(h, n, d, L.Wv);
        const attnOut = new Float64Array(n * sv);

        const memo = attnMemo[lIdx];
        if (memo && floatArraysEqual(Q, memo.Q) && floatArraysEqual(K, memo.K)) {
          let v0 = 0;
          for (let hIdx = 0; hIdx < L.heads.length; hIdx++) {
            const dv = L.heads[hIdx].dv;
            const headRows = memo.heads[hIdx];
            for (let i = 0; i < n; i++) {
              const outBase = i * sv + v0;
              const pairs = headRows[i];
              for (let p = 0; p < pairs.length; p += 2) {
                const vjBase = pairs[p] * sv + v0;
                const w = pairs[p + 1];
                for (let u = 0; u < dv; u++) attnOut[outBase + u] += w * V[vjBase + u];
              }
            }
            v0 += dv;
          }
        } else {
          const savedHeads = new Array<number[][]>(L.heads.length);
          let q0 = 0;
          let v0 = 0;
          for (let hIdx = 0; hIdx < L.heads.length; hIdx++) {
            const dk = L.heads[hIdx].dk;
            const dv = L.heads[hIdx].dv;
            const invSqrtDk = 1.0 / Math.sqrt(dk);

            if (dk === 1) {
              const qConst = Q[q0];
              let isConst = true;
              for (let i = 1; i < n; i++) {
                if (Q[i * sk + q0] !== qConst) {
                  isConst = false;
                  break;
                }
              }
              if (isConst) {
                let maxS = -Infinity;
                for (let j = 0; j < n; j++) {
                  const s = qConst * K[j * sk + q0];
                  scoresBuf[j] = s;
                  if (s > maxS) maxS = s;
                }
                let sumExp = 0.0;
                let nAct = 0;
                for (let j = 0; j < n; j++) {
                  const diff = scoresBuf[j] - maxS;
                  if (diff > -38.0) {
                    const e = diff === 0.0 ? 1.0 : Math.exp(diff);
                    scoresBuf[j] = e;
                    sumExp += e;
                    activeIdx[nAct++] = j;
                  }
                }
                const invSum = 1.0 / sumExp;
                const rowOut = new Float64Array(dv);
                const sharedPairs: number[] = [];
                for (let a = 0; a < nAct; a++) {
                  const j = activeIdx[a];
                  const w = scoresBuf[j] * invSum;
                  sharedPairs.push(j, w);
                  const vjBase = j * sv + v0;
                  for (let u = 0; u < dv; u++) rowOut[u] += w * V[vjBase + u];
                }
                savedHeads[hIdx] = new Array(n).fill(sharedPairs);
                for (let i = 0; i < n; i++) {
                  const outBase = i * sv + v0;
                  for (let u = 0; u < dv; u++) attnOut[outBase + u] = rowOut[u];
                }
                q0 += dk;
                v0 += dv;
                continue;
              }
            }

            const headRows = new Array<number[]>(n);
            for (let i = 0; i < n; i++) {
              const qiBase = i * sk + q0;
              let maxS = -Infinity;
              if (dk === 4) {
                const q0v = Q[qiBase];
                const q1v = Q[qiBase + 1];
                const q2v = Q[qiBase + 2];
                const q3v = Q[qiBase + 3];
                for (let j = 0; j < n; j++) {
                  const kj = j * sk + q0;
                  const s =
                    (q0v * K[kj] + q1v * K[kj + 1] + q2v * K[kj + 2] + q3v * K[kj + 3]) * 0.5;
                  scoresBuf[j] = s;
                  if (s > maxS) maxS = s;
                }
              } else {
                for (let j = 0; j < n; j++) {
                  const kjBase = j * sk + q0;
                  let dot = 0.0;
                  for (let u = 0; u < dk; u++) dot += Q[qiBase + u] * K[kjBase + u];
                  const s = dot * invSqrtDk;
                  scoresBuf[j] = s;
                  if (s > maxS) maxS = s;
                }
              }
              let sumExp = 0.0;
              let nAct = 0;
              for (let j = 0; j < n; j++) {
                const diff = scoresBuf[j] - maxS;
                if (diff > -38.0) {
                  const e = diff === 0.0 ? 1.0 : Math.exp(diff);
                  scoresBuf[j] = e;
                  sumExp += e;
                  activeIdx[nAct++] = j;
                }
              }
              const invSum = 1.0 / sumExp;
              const outBase = i * sv + v0;
              const pairs: number[] = [];
              for (let a = 0; a < nAct; a++) {
                const j = activeIdx[a];
                const w = scoresBuf[j] * invSum;
                pairs.push(j, w);
                const vjBase = j * sv + v0;
                for (let u = 0; u < dv; u++) {
                  attnOut[outBase + u] += w * V[vjBase + u];
                }
              }
              headRows[i] = pairs;
            }
            savedHeads[hIdx] = headRows;
            q0 += dk;
            v0 += dv;
          }
          attnMemo[lIdx] = { Q, K, heads: savedHeads };
        }
        sparseMatmulAdd(h, attnOut, n, sv, L.Wo);
      }

      const pre = sparseMatmul(h, n, d, L.W1, L.b1);
      for (let idx = 0; idx < pre.length; idx++) {
        if (pre[idx] < 0.0) pre[idx] = 0.0;
      }
      sparseMatmulAdd(h, pre, n, L.d_ff, L.W2);

      if (canSnapshot && lIdx === 4) {
        loopVirtualMy = new Float32Array(numCells);
        loopVirtualOpp = new Float32Array(numCells);
        loopPickScores = new Float32Array(numCells);
        const ph1 = h[D.PH1] > 0.5;
        const ph2 = h[D.PH2] > 0.5;
        const halt = h[D.PH_HALT] > 0.5;
        phaseCode = halt ? "HALT" : !ph1 && !ph2 ? "PH0" : ph1 ? "PH1" : "PH2";

        for (let r = 0; r < bSize; r++) {
          for (let c = 0; c < bSize; c++) {
            const p = r * stride + c;
            const cellIdx = r * bSize + c;
            const base = p * d;
            loopVirtualMy[cellIdx] = h[base + D.CUR_MY];
            loopVirtualOpp[cellIdx] = h[base + D.CUR_OPP];
            loopPickScores[cellIdx] = h[base + D.CUR_PICK_SCORE];
            if (h[base + D.ACTIVE_ROOT] > 0.5) loopActiveRoot = cellIdx;
          }
        }
      }
    }

    if (canSnapshot) {
      const finalScores = new Float32Array(numCells);
      const sBaseScores = new Float32Array(numCells);
      let virtualReplyCell = -1;
      for (let r = 0; r < bSize; r++) {
        for (let c = 0; c < bSize; c++) {
          const p = r * stride + c;
          const cellIdx = r * bSize + c;
          const base = p * d;
          finalScores[cellIdx] = h[base + D.FINAL_SCORE];
          sBaseScores[cellIdx] = h[base + D.S_BASE];
          if (h[base + D.PICKED_CUR] > 0.5) virtualReplyCell = cellIdx;
        }
      }
      const move = decodeLogits(net, h, n);
      snapshots.push({
        loop: loop + 1,
        phaseCode,
        move,
        bestCol: Math.round(h[0 * d + D.BEST_COL]),
        bestRow: Math.round(h[1 * d + D.BEST_ROW]),
        activeRoot: loopActiveRoot,
        virtualReplyCell,
        finalScores,
        sBaseScores,
        pickScores: loopPickScores,
        virtualMy: loopVirtualMy,
        virtualOpp: loopVirtualOpp,
      });
    }
  }

  const move =
    snapshots.length > 0 ? snapshots[snapshots.length - 1].move : decodeLogits(net, h, n);
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return { move, elapsedMs: now - t0, snapshots };
}

// --- 15x15 Gomoku Board Utilities ---

export function coordToCell(coord: string, boardSize = 15): { row: number; col: number } | null {
  const m = coord.trim().toUpperCase().match(/^([A-O])(\d{1,2})$/);
  if (!m) return null;
  const col = m[1].charCodeAt(0) - 65;
  const num = Number(m[2]);
  const row = boardSize - num;
  if (col < 0 || col >= boardSize || row < 0 || row >= boardSize) return null;
  return { row, col };
}

export function cellToCoord(row: number, col: number, boardSize = 15): string {
  return `${String.fromCharCode(65 + col)}${boardSize - row}`;
}

export function cellsToPrompt(cells: string[] | Uint8Array, boardSize = 15): string {
  const rows: string[] = [];
  for (let r = 0; r < boardSize; r++) {
    let line = "";
    for (let c = 0; c < boardSize; c++) {
      const v = cells[r * boardSize + c];
      if (v === "X" || v === 1) line += "X";
      else if (v === "O" || v === 2) line += "O";
      else line += ".";
    }
    rows.push(line);
  }
  return rows.join("\n");
}

export function promptToCells(prompt: string, boardSize = 15): string[] {
  const lines = prompt
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[.XOo]{15}$/i.test(l));
  const cells = new Array<string>(boardSize * boardSize).fill(".");
  for (let r = 0; r < Math.min(boardSize, lines.length); r++) {
    for (let c = 0; c < boardSize; c++) {
      const ch = lines[r][c].toUpperCase();
      cells[r * boardSize + c] = ch === "X" || ch === "O" ? ch : ".";
    }
  }
  return cells;
}

export function movesToPrompt(moves: string[], boardSize = 15): string {
  const cells = new Array<string>(boardSize * boardSize).fill(".");
  let turn: "X" | "O" = "X";
  for (const mv of moves) {
    const pos = coordToCell(mv, boardSize);
    if (!pos) continue;
    const idx = pos.row * boardSize + pos.col;
    if (cells[idx] === ".") {
      cells[idx] = turn;
      turn = turn === "X" ? "O" : "X";
    }
  }
  return cellsToPrompt(cells, boardSize);
}

export function detectFiveInARow(
  cells: string[],
  boardSize = 15
): { winner: "X" | "O" | null; line: number[] } {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < boardSize; r++) {
    for (let c = 0; c < boardSize; c++) {
      const p = cells[r * boardSize + c];
      if (p !== "X" && p !== "O") continue;
      for (const [dr, dc] of dirs) {
        const line = [r * boardSize + c];
        for (let k = 1; k < 5; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) break;
          if (cells[nr * boardSize + nc] !== p) break;
          line.push(nr * boardSize + nc);
        }
        if (line.length === 5) {
          return { winner: p, line };
        }
      }
    }
  }
  return { winner: null, line: [] };
}
