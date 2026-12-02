// rubiks-two-phase-solver 闂?a two-phase (Kociemba) Rubik's Cube solver for make.fun's
// rubiks-cube-solver-01 bounty. Node 22 runs this file as TypeScript by stripping its types, so
// it is plain JavaScript with annotations. No dependencies, no network, no clock: every search is
// bounded by a node count, so two executions of a set write the same bytes.
//
// Conventions are the kit checker's (program/scorer/checker/cube.mjs, cubejs 1.3.2's cubie
// model): the facelet string is Kociemba's 54 letters, faces U R F D L B, and a move is a face
// letter, optionally with 2 for a half turn or ' for a counter-clockwise quarter turn, all in the
// half-turn metric. Each instance's answer goes to <output>/<id>/solution.txt.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ------------------------------------------------------------------ cubie model

const FACES = 'URFDLB';
const fl = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;

const CORNER_FACELET: number[][] = [
  [fl('U', 9), fl('R', 1), fl('F', 3)], [fl('U', 7), fl('F', 1), fl('L', 3)],
  [fl('U', 1), fl('L', 1), fl('B', 3)], [fl('U', 3), fl('B', 1), fl('R', 3)],
  [fl('D', 3), fl('F', 9), fl('R', 7)], [fl('D', 1), fl('L', 9), fl('F', 7)],
  [fl('D', 7), fl('B', 9), fl('L', 7)], [fl('D', 9), fl('R', 9), fl('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [fl('U', 6), fl('R', 2)], [fl('U', 8), fl('F', 2)], [fl('U', 4), fl('L', 2)], [fl('U', 2), fl('B', 2)],
  [fl('D', 6), fl('R', 8)], [fl('D', 2), fl('F', 8)], [fl('D', 4), fl('L', 8)], [fl('D', 8), fl('B', 8)],
  [fl('F', 6), fl('R', 4)], [fl('F', 4), fl('L', 6)], [fl('B', 6), fl('L', 4)], [fl('B', 4), fl('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

interface Move { cp: number[]; co: number[]; ep: number[]; eo: number[] }

// The six face turns U R F D L B (the checker's BASIC table).
const BASIC: Move[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

/** The 18 moves, indexed face * 3 + quarter-turns - 1. */
const MOVES: Move[] = (() => {
  const out: Move[] = [];
  for (let face = 0; face < 6; face++) {
    const one = BASIC[face];
    let cur: Move = one;
    for (let p = 0; p < 3; p++) {
      out.push(cur);
      const cp = new Array<number>(8), co = new Array<number>(8);
      const ep = new Array<number>(12), eo = new Array<number>(12);
      for (let to = 0; to < 8; to++) { cp[to] = cur.cp[one.cp[to]]; co[to] = (cur.co[one.cp[to]] + one.co[to]) % 3; }
      for (let to = 0; to < 12; to++) { ep[to] = cur.ep[one.ep[to]]; eo[to] = (cur.eo[one.ep[to]] + one.eo[to]) % 2; }
      cur = { cp, co, ep, eo };
    }
  }
  return out;
})();

const faceOf = (m: number): number => (m / 3) | 0;
const OPPOSITE = [3, 4, 5, 0, 1, 2];
const SUFFIX = ['', '2', "'"];
const MOVE_NAME: string[] = (() => {
  const out: string[] = [];
  for (let m = 0; m < 18; m++) out.push(FACES[faceOf(m)] + SUFFIX[m % 3]);
  return out;
})();

/** The ten moves that keep a cube in G1 = <U, D, R2, F2, L2, B2>. */
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];

interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[] }

function fromFacelets(s: string): Cubie | null {
  if (s.length !== 54) return null;
  const cp = new Array<number>(8).fill(-1), co = new Array<number>(8).fill(0);
  const ep = new Array<number>(12).fill(-1), eo = new Array<number>(12).fill(0);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    for (; ori < 3; ori++) {
      const c = s[CORNER_FACELET[i][ori]];
      if (c === 'U' || c === 'D') break;
    }
    if (ori === 3) return null;
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    for (let j = 0; j < 8; j++) {
      if (CORNER_COLOR[j][1] === c1 && CORNER_COLOR[j][2] === c2) { cp[i] = j; co[i] = ori % 3; break; }
    }
    if (cp[i] < 0) return null;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    for (let j = 0; j < 12; j++) {
      if (EDGE_COLOR[j][0] === a && EDGE_COLOR[j][1] === b) { ep[i] = j; eo[i] = 0; break; }
      if (EDGE_COLOR[j][1] === a && EDGE_COLOR[j][0] === b) { ep[i] = j; eo[i] = 1; break; }
    }
    if (ep[i] < 0) return null;
  }
  return { cp, co, ep, eo };
}

// ------------------------------------------------------------------ coordinates

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM = 40320, N_SPERM = 24;

const FACT: number[] = [1];
for (let i = 1; i <= 10; i++) FACT.push(FACT[i - 1] * i);
const POP = new Uint8Array(256);
for (let i = 1; i < 256; i++) POP[i] = POP[i >> 1] + (i & 1);

/** Lehmer rank of a permutation of 0..n-1, by masks: 0 is the identity. */
function permRank(p: number[], n: number): number {
  let r = 0, mask = 0;
  for (let i = 0; i < n; i++) {
    const c = p[i];
    // Ciphers smaller than c that are not used yet: c candidates, minus those already placed.
    r += (c - POP[mask & ((1 << c) - 1)]) * FACT[n - 1 - i];
    mask |= 1 << c;
  }
  return r;
}

function permUnrank(rank: number, n: number, out: number[]): void {
  let r = rank, mask = 0;
  const all = (1 << n) - 1;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let idx = (r / f) | 0;
    r -= idx * f;
    let c = 0, seen = 0;
    while (true) {
      if ((mask & (1 << c)) === 0) {
        if (seen === idx) break;
        seen++;
      }
      c++;
    }
    out[i] = c;
    mask |= 1 << c;
    if (mask === all) break;
  }
}

const SLICE_RANK = new Int16Array(20736).fill(-1);
const SLICE_POS = new Int8Array(N_SLICE * 4);
(() => {
  let idx = 0;
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) for (let d = c + 1; d < 12; d++) {
    // Ranked backwards, so the solved cube's slice (the last four edges in place) is rank 0.
    const rank = N_SLICE - 1 - idx;
    SLICE_RANK[((a * 12 + b) * 12 + c) * 12 + d] = rank;
    SLICE_POS[rank * 4] = a; SLICE_POS[rank * 4 + 1] = b; SLICE_POS[rank * 4 + 2] = c; SLICE_POS[rank * 4 + 3] = d;
    idx++;
  }
})();

const twistOf = (co: number[]): number => {
  let r = 0;
  for (let i = 0; i < 7; i++) r = r * 3 + co[i];
  return r;
};
const flipOf = (eo: number[]): number => {
  let r = 0;
  for (let i = 0; i < 11; i++) r = r * 2 + eo[i];
  return r;
};
const sliceOf = (ep: number[]): number => {
  let a = -1, b = -1, c = -1, d = -1;
  for (let i = 0; i < 12; i++) {
    if (ep[i] < 8) continue;
    if (a < 0) a = i; else if (b < 0) b = i; else if (c < 0) c = i; else d = i;
  }
  return SLICE_RANK[((a * 12 + b) * 12 + c) * 12 + d];
};

// ------------------------------------------------------------------ move tables

const twistMove = new Uint16Array(N_TWIST * 18);
const flipMove = new Uint16Array(N_FLIP * 18);
const sliceMove = new Uint16Array(N_SLICE * 18);
const cpermMove = new Uint16Array(N_PERM * 18);
const epermMove = new Uint16Array(N_PERM * 18);
const spermMove = new Uint16Array(N_SPERM * 18);

function buildMoveTables(): void {
  const scratch = new Array<number>(12);

  for (let t = 0; t < N_TWIST; t++) {
    let r = t, sum = 0;
    const co = new Array<number>(8);
    for (let i = 6; i >= 0; i--) { co[i] = r % 3; r = (r / 3) | 0; sum += co[i]; }
    co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      let v = 0;
      for (let i = 0; i < 7; i++) v = v * 3 + ((co[mv.cp[i]] + mv.co[i]) % 3);
      twistMove[t * 18 + m] = v;
    }
  }

  for (let f2 = 0; f2 < N_FLIP; f2++) {
    let r = f2, sum = 0;
    const eo = new Array<number>(12);
    for (let i = 10; i >= 0; i--) { eo[i] = r % 2; r = (r / 2) | 0; sum += eo[i]; }
    eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      let v = 0;
      for (let i = 0; i < 11; i++) v = v * 2 + ((eo[mv.ep[i]] + mv.eo[i]) % 2);
      flipMove[f2 * 18 + m] = v;
    }
  }

  for (let s = 0; s < N_SLICE; s++) {
    const epS = new Array<number>(12).fill(0);
    const isSlice = new Uint8Array(12);
    for (let k = 0; k < 4; k++) isSlice[SLICE_POS[s * 4 + k]] = 1;
    let next = 0, si = 0;
    for (let i = 0; i < 12; i++) epS[i] = isSlice[i] === 1 ? 8 + si++ : next++;
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 12; i++) scratch[i] = epS[mv.ep[i]];
      sliceMove[s * 18 + m] = sliceOf(scratch);
    }
  }

  for (let p = 0; p < N_PERM; p++) {
    permUnrank(p, 8, scratch);
    const cp = scratch.slice(0, 8);
    const ep = cp.slice(0, 8);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 8; i++) scratch[i] = cp[mv.cp[i]];
      cpermMove[p * 18 + m] = permRank(scratch.slice(0, 8), 8);
      for (let i = 0; i < 8; i++) scratch[i] = ep[mv.ep[i]];
      epermMove[p * 18 + m] = permRank(scratch.slice(0, 8), 8);
    }
  }

  for (let p = 0; p < N_SPERM; p++) {
    permUnrank(p, 4, scratch);
    const sp = scratch.slice(0, 4);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 4; i++) scratch[i] = sp[mv.ep[8 + i] - 8];
      spermMove[p * 18 + m] = permRank(scratch.slice(0, 4), 4);
    }
  }
}

// ------------------------------------------------------------------ pruning tables

function buildPruning(sizeA: number, sizeB: number, moveA: Uint16Array, moveB: Uint16Array, moves: number[]): Uint8Array {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  const nm = moves.length;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur] + 1;
    const a = (cur / sizeB) | 0;
    const b = cur - a * sizeB;
    for (let k = 0; k < nm; k++) {
      const m = moves[k];
      const ni = moveA[a * 18 + m] * sizeB + moveB[b * 18 + m];
      if (dist[ni] === 255) { dist[ni] = d; queue[tail++] = ni; }
    }
  }
  return dist;
}

let p1a: Uint8Array; // twist + slice
let p1b: Uint8Array; // flip + slice
let p2a: Uint8Array; // corner permutation + slice-edge permutation
let p2b: Uint8Array; // UD-edge permutation + slice-edge permutation

const ALL_MOVES: number[] = Array.from({ length: 18 }, (_, i) => i);

function initTables(): void {
  buildMoveTables();
  p1a = buildPruning(N_TWIST, N_SLICE, twistMove, sliceMove, ALL_MOVES);
  p1b = buildPruning(N_FLIP, N_SLICE, flipMove, sliceMove, ALL_MOVES);
  p2a = buildPruning(N_PERM, N_SPERM, cpermMove, spermMove, P2_MOVES);
  p2b = buildPruning(N_PERM, N_SPERM, epermMove, spermMove, P2_MOVES);
}

// ------------------------------------------------------------------ search

// Two separate budgets: phase-1 enumeration and phase-2 completion never eat each other's, so a
// phase-2 search is never cut off by the phase-1 work that led to it. Both count nodes, never the
// clock, so every run makes the same choices.
let nodes1 = 0;
let nodes2 = 0;
let layerLimit1 = 0;
let p2Limit = 0;
let layerStop1 = false;
let p2Stop = false;

const p1Path: number[] = [];
const p2Path: number[] = [];

/** Where a phase-1 solution left the cube, for phase 2 to finish. */
let g1cp = 0, g1ep = 0, g1sp = 0;
let startCube: Cubie = { cp: [], co: [], ep: [], eo: [] };

interface Solution { moves: number[]; length: number }
let best: Solution | null = null;
/** The total length the current phase-1 enumeration is trying to beat. */
let targetL = 0;
let improvementFound = false;

function phase2(cp: number, ep: number, sp: number, maxDepth: number): number[] | null {
  const lower = Math.max(p2a[cp * N_SPERM + sp], p2b[ep * N_SPERM + sp]);
  for (let d = lower; d <= maxDepth; d++) {
    p2Path.length = 0;
    p2Stop = false;
    if (dfs2(cp, ep, sp, d, -1)) {
      // A search cut off by the budget never found a solution: report nothing, never a half one.
      return p2Stop ? null : p2Path.slice();
    }
    if (p2Stop) return null;
  }
  return null;
}

function dfs2(cp: number, ep: number, sp: number, depth: number, lastFace: number): boolean {
  if (p2Stop) return true;
  if (++nodes2 > p2Limit) { p2Stop = true; return true; }
  if (Math.max(p2a[cp * N_SPERM + sp], p2b[ep * N_SPERM + sp]) > depth) return false;
  if (depth === 0) return cp === 0 && ep === 0 && sp === 0;
  for (let k = 0; k < 10; k++) {
    const m = P2_MOVES[k];
    const face = faceOf(m);
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === OPPOSITE[lastFace] && face < lastFace) continue;
    p2Path.push(m);
    if (dfs2(cpermMove[cp * 18 + m], epermMove[ep * 18 + m], spermMove[sp * 18 + m], depth - 1, face)) return true;
    p2Path.pop();
  }
  return false;
}

/** Try the phase-1 solution on the stack as a total solution no longer than the current target. */
function consider(): void {
  const d1 = p1Path.length;
  if (d1 >= targetL) return; // phase 2 always takes at least one move
  const limit = Math.min(18, targetL - d1); // no phase-2 completion needs more than 18

  // Replay the phase-1 path on the cube itself: the permutation coordinates are meaningful only
  // once the cube is in G1, so they are read from the replayed state, never tracked through moves
  // that leave G1.
  replayInto(startCube, p1Path);
  for (let i = 0; i < 8; i++) g1c[i] = buf.ep[i];
  for (let i = 0; i < 4; i++) g1s[i] = buf.ep[8 + i] - 8;
  g1cp = permRank(buf.cp, 8);
  g1ep = permRank(g1c, 8);
  g1sp = permRank(g1s, 4);

  // Many phase-1 paths lead to the same G1 state; once one has failed under a limit, every
  // smaller limit fails too, and the target only shrinks, so the state is skipped from then on.
  const key = (g1cp * 40320 + g1ep) * 24 + g1sp;
  if (tried.has(key)) return;

  const p2 = phase2(g1cp, g1ep, g1sp, limit);
  if (p2 === null) { tried.add(key); return; }
  const total = p1Path.concat(p2);
  if (total.length > targetL) { tried.add(key); return; }
  if (best === null || total.length < best.length) {
    best = { moves: total, length: total.length };
    improvementFound = true;
  }
}

const buf: Cubie = { cp: new Array<number>(8), co: new Array<number>(8), ep: new Array<number>(12), eo: new Array<number>(12) };
const tmp: Cubie = { cp: new Array<number>(8), co: new Array<number>(8), ep: new Array<number>(12), eo: new Array<number>(12) };
const g1c: number[] = new Array<number>(8);
const g1s: number[] = new Array<number>(4);
let tried: Set<number> = new Set<number>();

/** The cube after the given moves, applied in order, written into `buf` (no allocation per move). */
function replayInto(cube: Cubie, moves: number[]): void {
  for (let i = 0; i < 8; i++) { buf.cp[i] = cube.cp[i]; buf.co[i] = cube.co[i]; }
  for (let i = 0; i < 12; i++) { buf.ep[i] = cube.ep[i]; buf.eo[i] = cube.eo[i]; }
  for (let m = 0; m < moves.length; m++) {
    const mv = MOVES[moves[m]];
    for (let i = 0; i < 8; i++) { tmp.cp[i] = buf.cp[mv.cp[i]]; tmp.co[i] = (buf.co[mv.cp[i]] + mv.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { tmp.ep[i] = buf.ep[mv.ep[i]]; tmp.eo[i] = (buf.eo[mv.ep[i]] + mv.eo[i]) % 2; }
    for (let i = 0; i < 8; i++) { buf.cp[i] = tmp.cp[i]; buf.co[i] = tmp.co[i]; }
    for (let i = 0; i < 12; i++) { buf.ep[i] = tmp.ep[i]; buf.eo[i] = tmp.eo[i]; }
  }
}

/** The order the six faces are tried in at the current phase-1 depth. */
const faceOrder: number[] = [0, 1, 2, 3, 4, 5];

/** Enumerate phase-1 solutions of exactly `depth` moves, over (twist, flip, slice) alone. */
function dfs1(t: number, f2: number, s: number, depth: number, lastFace: number): void {
  if (layerStop1 || improvementFound) return;
  if (++nodes1 > layerLimit1) { layerStop1 = true; return; }
  if (Math.max(p1a[t * N_SLICE + s], p1b[f2 * N_SLICE + s]) > depth) return;
  if (depth === 0) {
    if (t === 0 && f2 === 0 && s === 0) consider();
    return;
  }
  for (let fo = 0; fo < 6; fo++) {
    const face = faceOrder[fo];
    if (face === lastFace) continue;
    if (lastFace >= 0 && face === OPPOSITE[lastFace] && face < lastFace) continue;
    for (let p = 0; p < 3; p++) {
      const k = face * 3 + p;
      p1Path.push(k);
      dfs1(twistMove[t * 18 + k], flipMove[f2 * 18 + k], sliceMove[s * 18 + k], depth - 1, face);
      p1Path.pop();
      if (layerStop1 || improvementFound) return;
    }
  }
}

function solveCube(cube: Cubie, budget: number): number[] {
  const t0 = twistOf(cube.co), f0 = flipOf(cube.eo), s0 = sliceOf(cube.ep);
  startCube = cube;
  best = null;
  nodes1 = 0;
  nodes2 = 0;
  tried = new Set<number>();
  p2Limit = Math.max(3_000_000, Math.floor(budget * 0.5));

  const MAX_D1 = 14;
  const perDepth = Math.max(200_000, Math.floor(budget / 8));

  // Step 1: any solution at all, so no instance is ever left unanswered: the first phase-1
  // solution found, in deepening order, completed by phase 2.
  targetL = 40;
  improvementFound = false;
  for (let fo = 0; fo < 6; fo++) faceOrder[fo] = fo;
  for (let d1 = 0; d1 <= MAX_D1 && best === null; d1++) {
    layerLimit1 = Math.min(budget, nodes1 + perDepth * 4);
    layerStop1 = false;
    p1Path.length = 0;
    dfs1(t0, f0, s0, d1, -1);
    if (nodes1 >= budget) break;
  }

  // Step 2: shorten it. For each target one move under the best so far, look for a phase-1
  // solution whose phase-2 completion fits the target; the first hit lowers the target again.
  // A target gets several rounds, each trying the faces in another order and each phase-1 depth
  // with its own slice of the budget, so a depth cut short in one round is reached in the next;
  // a G1 state that already failed is never searched twice. Nodes, never the clock, bound all of
  // it: the run is byte-for-byte repeatable.
  while (best !== null) {
    if (best.length <= 1 || nodes1 >= budget) break;
    targetL = best.length - 1;
    improvementFound = false;
    for (let round = 0; round < 6 && !improvementFound && nodes1 < budget; round++) {
      for (let d1 = 0; d1 < targetL && !improvementFound; d1++) {
        if (nodes1 >= budget) break;
        for (let fo = 0; fo < 6; fo++) faceOrder[fo] = (fo + d1 + round) % 6;
        layerLimit1 = Math.min(budget, nodes1 + perDepth);
        layerStop1 = false;
        p1Path.length = 0;
        dfs1(t0, f0, s0, d1, -1);
        if (nodes1 >= budget) break;
      }
    }
    if (!improvementFound) break;
  }

  return best === null ? [] : best.moves;
}

// ------------------------------------------------------------------ main

function main(): void {
  const started = Date.now();
  initTables();
  if (process.env.MAKEFUN_DEBUG) process.stderr.write(`tables ${Date.now() - started} ms\n`);
  // One wall budget covers the whole set, so the node budget is split by the number of instances:
  // however many a set holds, the work stays the same in total and the wall stay bounded. This
  // entry was rejected once for running past the wall on the final set: a budget per instance is
  // not bounded work, a budget per set is.
  const TOTAL_NODE_BUDGET = 120_000_000;
  const ids = readdirSync(INPUT_DIR).sort();
  const perCube = Math.max(4_000_000, Math.floor(TOTAL_NODE_BUDGET / Math.max(1, ids.length)));
  for (const id of ids) {
    const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    const cube = fromFacelets(text);
    const moves = cube === null ? [] : solveCube(cube, perCube);
    if (process.env.MAKEFUN_DEBUG) process.stderr.write(`${id}: ${moves.length} moves, ${nodes1} phase-1 nodes, ${nodes2} phase-2 nodes\n`);
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map((m) => MOVE_NAME[m]).join(' ') + '\n');
  }
  if (process.env.MAKEFUN_DEBUG) process.stderr.write(`total ${Date.now() - started} ms\n`);
}

main();















