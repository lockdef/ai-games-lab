// Ghost rival: a recorded run replayed beside the live one (Mario Kart time-trial / Trackmania medal ghosts).
// Pure logic, no three.js, so playtest.mjs can check it. Position stream at 10 Hz (cheap, no determinism needed).
import { createGame, step, botInput, drainEvents, TICK } from './game-core.js';

export const GHOST_HZ = 10;
const EVERY = Math.round(1 / TICK / GHOST_HZ); // ticks per sample

/** progress = metres since the start line, monotonically increasing across laps */
export const progressOf = g => g.p.s;

export function createRecorder() { return { n: 0, t: [], s: [], d: [], yaw: [], laps: [] }; }
export function record(rec, g) {
  if (g.phase !== 'race') return;
  if (rec.n++ % EVERY) return;
  rec.t.push(+g.raceT.toFixed(3)); rec.s.push(+g.p.s.toFixed(2)); rec.d.push(+g.p.d.toFixed(2)); rec.yaw.push(+g.p.yaw.toFixed(3));
}
export function finishRecording(rec, g, kind = 'pb') {
  return { v: 1, kind, time: +g.raceT.toFixed(3), laps: g.laps.map(x => +x.toFixed(3)), t: rec.t, s: rec.s, d: rec.d, yaw: rec.yaw };
}

/** ghost pose at race time t (linear interpolation) */
export function poseAt(gh, t) {
  const T = gh.t, n = T.length; if (!n) return null;
  if (t <= T[0]) return { s: gh.s[0], d: gh.d[0], yaw: gh.yaw[0], done: false };
  if (t >= T[n - 1]) return { s: gh.s[n - 1], d: gh.d[n - 1], yaw: gh.yaw[n - 1], done: true };
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
  const f = (t - T[lo]) / (T[hi] - T[lo] || 1);
  return { s: gh.s[lo] + (gh.s[hi] - gh.s[lo]) * f, d: gh.d[lo] + (gh.d[hi] - gh.d[lo]) * f, yaw: gh.yaw[lo] + (gh.yaw[hi] - gh.yaw[lo]) * f, done: false };
}
/** the ghost's race time when it reached progress s → live gap = raceT - timeAt(s) (negative = ahead of the ghost) */
export function timeAt(gh, s) {
  const S = gh.s, n = S.length; if (!n || s <= S[0]) return 0;
  if (s >= S[n - 1]) return gh.t[n - 1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
  const f = (s - S[lo]) / (S[hi] - S[lo] || 1);
  return gh.t[lo] + (gh.t[hi] - gh.t[lo]) * f;
}

/** staff ghost: the AUTO driver's deterministic run (≈ gold pace), offered before the player has a best */
export function staffGhost(seed = 1, track) {
  const g = createGame(seed, track), rec = createRecorder();
  for (let i = 0; i < 60 * 240 && !g.over; i++) { step(g, botInput(g)); drainEvents(g); record(rec, g); }
  return finishRecording(rec, g, 'staff');
}

const KEY = 'skycarve.ghost.v1';
export function loadBest(store = globalThis.localStorage) { try { const g = JSON.parse(store?.getItem(KEY) || 'null'); return g && g.v === 1 && g.t?.length ? g : null; } catch { return null; } }
export function saveBest(gh, store = globalThis.localStorage) { try { store?.setItem(KEY, JSON.stringify(gh)); } catch { /* quota / private mode */ } }
