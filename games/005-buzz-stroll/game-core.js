// game-core.js — deterministic rules for 「ミルフィのバズさんぽ」. No DOM, no three.js.
// Fixed 60 Hz step so the jump feel is identical on every machine (platformer skill, feel-tuning §1).
//
// Feel numbers come from gamedev-skills/awesome-gamedev-agent-skills (article vol.2 ②):
//   genres/platformer   : coyote 0.1 s, jump buffer 0.12 s, apex 0.35 s, fall gravity x1.5–2.0,
//                         release-cut variable height, air control 0.65x, top speed in ~0.1 s,
//                         half-step integrator, "consume buffer+coyote so no second jump from coyote".
//   disciplines/game-feel: hit-stop / shake are raised as events; render layer applies them.
export const TICK = 1 / 60;
export const ROUND_TIME = 150;
export const ARENA_R = 15;

export const FEEL = {
  topSpeed: 4.4, accel: 44, decel: 52, airControl: 0.65,
  jumpHeight: 1.15, timeToApex: 0.36, fallMul: 1.7, releaseCut: 0.5,
  djumpHeight: 0.85, coyote: 0.1, buffer: 0.12,
};
FEEL.gravity = 2 * FEEL.jumpHeight / (FEEL.timeToApex ** 2);
FEEL.jumpV = 2 * FEEL.jumpHeight / FEEL.timeToApex;
FEEL.djumpV = Math.sqrt(2 * FEEL.gravity * FEEL.djumpHeight);

export const RULES = {
  heartsInField: 16, highChance: 0.4, goldChance: 0.06,
  heartValue: { low: 1, high: 3, gold: 10, drop: 1 },
  likesPerHeart: 10,
  spotLife: 14, spotRadius: 1.35, comboStep: 0.5, comboMax: 3.5, bigStock: 15, bigMul: 1.5,
  flameStart: 2, flameMax: 5, flameEvery: 35, flameSpeed: 1.5, flameChase: 2.25, chaseRange: 5.5, chaseStock: 8,
  hitRadius: 0.72, hitHeight: 0.85, invuln: 1.6, dropLife: 6, knock: 6,
  pickupR: 0.85, bodyH: 1.75,
  // v2 (Sakurai: risk and reward placed right next to each other, in proportion)
  stompR: 0.9, stompLo: 0.3, stompHi: 1.35, stompBounce: 0.92, stun: 5, stompBonus: 2,
  riskR: 3.0, riskMul: 1.3, clearR: 3.5, clearStun: 1.4,
};

// Level: circle colliders. h = top height (Infinity = wall). Platforms can be stood on.
export const LEVEL = {
  solids: [
    { x: 0, z: 0, r: 2.35, h: 0.62, name: 'fountain' },
    { x: 0, z: 0, r: 0.45, h: 2.2, name: 'fountain-pillar' },
    { x: 7.2, z: -6.0, r: 1.6, h: 0.55, name: 'bed-a' },
    { x: -7.6, z: -5.2, r: 1.6, h: 0.55, name: 'bed-b' },
    { x: -6.5, z: 7.3, r: 1.5, h: 0.95, name: 'bed-c' },
    { x: 10.6, z: 4.2, r: 0.55, h: Infinity, name: 'tree-1' },
    { x: -11.2, z: 1.5, r: 0.55, h: Infinity, name: 'tree-2' },
    { x: 3.2, z: 11.0, r: 0.55, h: Infinity, name: 'tree-3' },
    { x: 5.4, z: 6.4, r: 0.75, h: 0.48, name: 'bench-1' },
    { x: -3.0, z: -9.6, r: 0.75, h: 0.48, name: 'bench-2' },
  ],
  spots: [
    { x: 0, z: 3.6, name: '中継塔前' },
    { x: 7.2, z: -3.4, name: '精製区画' },
    { x: -9.2, z: -2.6, name: '西ヤード' },
    { x: -4.2, z: 8.6, name: '荷揚げ台' },
    { x: 8.8, z: 6.8, name: '東パイロン' },
    { x: 1.0, z: -11.0, name: '南ゲート' },
    { x: -1.2, z: -6.4, name: '資材置き場' },
  ],
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rankFor(likes) {
  if (likes >= 6000) return { id: 'S', title: '神バズ', line: 'タイムラインがミルフィで埋まった！' };
  if (likes >= 3800) return { id: 'A', title: 'トレンド入り', line: 'おすすめ欄の常連になったよ' };
  if (likes >= 2000) return { id: 'B', title: 'プチバズ', line: '通知がちょっと止まらない' };
  if (likes >= 800) return { id: 'C', title: 'じわバズ', line: 'じわじわ伸びてる…！' };
  return { id: 'D', title: 'ひっそり垢', line: 'まずはフォロワー10人から' };
}
export const RANK_STEPS = [800, 2000, 3800, 6000];
/** Next rank goal (Sakurai: hang the goal right in front of the player — "あと○"). null at the top rank. */
export function nextRank(likes) {
  for (const need of RANK_STEPS) if (likes < need) return { at: need, need: need - likes, title: rankFor(need).title, id: rankFor(need).id };
  return null;
}

function groundHeightAt(x, z, y) {
  // highest platform top under (x,z) that the body is above (with a small step tolerance)
  let g = 0;
  for (const s of LEVEL.solids) {
    if (s.h === Infinity) continue;
    const dx = x - s.x, dz = z - s.z;
    if (dx * dx + dz * dz <= s.r * s.r && y >= s.h - 0.08 && s.h > g) g = s.h;
  }
  return g;
}

export function createGame(seed = 1) {
  const rng = mulberry32(seed);
  const g = {
    seed, rng, t: 0, timeLeft: ROUND_TIME, over: false, started: false,
    player: {
      x: 0, y: 0, z: 6, vx: 0, vy: 0, vz: 0, yaw: Math.PI, grounded: true,
      sinceGround: 0, sinceJumpPress: 99, jumpHeld: false, rising: false, airJumps: 1,
      invuln: 0, stock: 0,
    },
    likes: 0, posts: 0, combo: 0, maxCombo: 0, bestPost: 0, hits: 0, collected: 0, stomps: 0, stompChain: 0, riskyPosts: 0,
    hearts: [], spot: null, spotIndex: -1, flames: [], nextFlameAt: RULES.flameEvery,
    events: [], warned: { 30: false, 10: false }, idSeq: 1,
  };
  for (let i = 0; i < RULES.heartsInField; i++) spawnHeart(g);
  for (let i = 0; i < RULES.flameStart; i++) spawnFlame(g);
  newSpot(g, 0); // first spot right in front of the start: the fun shows up in seconds (Sakurai: 遅さは罪)
  return g;
}

function freePoint(g, minR = 2.8, maxR = ARENA_R - 1.2, clear = 0.9) {
  for (let tries = 0; tries < 40; tries++) {
    const a = g.rng() * Math.PI * 2, r = minR + Math.sqrt(g.rng()) * (maxR - minR);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    let ok = true;
    for (const s of LEVEL.solids) {
      const dx = x - s.x, dz = z - s.z, rr = s.r + clear;
      if (s.h === Infinity && dx * dx + dz * dz < rr * rr) { ok = false; break; }
    }
    if (ok) return { x, z };
  }
  return { x: 0, z: 6 };
}

function spawnHeart(g) {
  const p = freePoint(g);
  const roll = g.rng();
  let kind = 'low', y = 0.75;
  if (roll < RULES.goldChance) { kind = 'gold'; y = 2.9 + g.rng() * 0.4; }
  else if (roll < RULES.goldChance + RULES.highChance) { kind = 'high'; y = 2.2 + g.rng() * 0.5; }
  y += groundHeightAt(p.x, p.z, 99);
  g.hearts.push({ id: g.idSeq++, kind, x: p.x, y, z: p.z, life: Infinity, phase: g.rng() * 6.28 });
}

function spawnFlame(g) {
  const p = freePoint(g, 5, ARENA_R - 2);
  const w = freePoint(g, 2, ARENA_R - 2);
  g.flames.push({ id: g.idSeq++, x: p.x, z: p.z, tx: w.x, tz: w.z, chasing: false, stun: 0, phase: g.rng() * 6.28 });
}

function newSpot(g, force) {
  let i = force;
  if (i == null) do { i = Math.floor(g.rng() * LEVEL.spots.length); } while (i === g.spotIndex);
  g.spotIndex = i;
  const s = LEVEL.spots[i];
  g.spot = { x: s.x, z: s.z, name: s.name, life: RULES.spotLife, max: RULES.spotLife };
}

export function multiplierFor(combo, stock) {
  let m = Math.min(RULES.comboMax, 1 + combo * RULES.comboStep);
  if (stock >= RULES.bigStock) m *= RULES.bigMul;
  return m;
}

/** input: { mx, mz } world-space desired direction (|m|<=1), jump: boolean held */
export function step(g, input) {
  const ev = g.events;
  if (g.over) return;
  const dt = TICK, P = g.player;
  g.t += dt; g.timeLeft = Math.max(0, ROUND_TIME - g.t);

  // --- jump input edges (buffer) ---
  const held = !!input.jump;
  if (held && !P.jumpHeld) P.sinceJumpPress = 0; else P.sinceJumpPress += dt;
  if (!held && P.jumpHeld && P.rising && P.vy > 0) { P.vy *= FEEL.releaseCut; P.rising = false; } // release cut
  P.jumpHeld = held;

  // --- horizontal: accelerate toward desired velocity ---
  let mx = input.mx || 0, mz = input.mz || 0;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const tvx = mx * FEEL.topSpeed, tvz = mz * FEEL.topSpeed;
  const ctrl = P.grounded ? 1 : FEEL.airControl;
  const rate = (ml > 0.05 ? FEEL.accel : FEEL.decel) * ctrl * dt;
  let dvx = tvx - P.vx, dvz = tvz - P.vz;
  const dl = Math.hypot(dvx, dvz);
  if (dl > rate) { dvx *= rate / dl; dvz *= rate / dl; }
  P.vx += dvx; P.vz += dvz;
  if (ml > 0.05) P.yaw = Math.atan2(mx, mz);

  // --- jump / double jump ---
  if (P.grounded) P.sinceGround = 0; else P.sinceGround += dt;
  if (P.sinceJumpPress <= FEEL.buffer) {
    if (P.grounded || P.sinceGround <= FEEL.coyote) {
      P.vy = FEEL.jumpV; P.grounded = false; P.rising = held; P.sinceGround = 99; P.sinceJumpPress = 99;
      ev.push({ type: 'jump', x: P.x, y: P.y, z: P.z });
      if (!held) { P.vy *= FEEL.releaseCut; } // buffered press already released: short hop
    } else if (P.airJumps > 0) {
      P.vy = FEEL.djumpV; P.airJumps--; P.rising = held; P.sinceJumpPress = 99;
      ev.push({ type: 'djump', x: P.x, y: P.y, z: P.z });
    }
  }

  // --- vertical: half-step integrator, asymmetric gravity ---
  const gr = FEEL.gravity * (P.vy < 0 ? FEEL.fallMul : 1);
  if (!P.grounded) P.vy -= 0.5 * gr * dt;
  P.x += P.vx * dt; P.z += P.vz * dt; P.y += P.vy * dt;
  if (!P.grounded) P.vy -= 0.5 * gr * dt;

  // --- collisions: walls & platform sides ---
  for (const s of LEVEL.solids) {
    if (s.h !== Infinity && P.y >= s.h - 0.08) continue;
    const dx = P.x - s.x, dz = P.z - s.z, rr = s.r + 0.32, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) {
      const d = Math.sqrt(d2), push = (rr - d) / d;
      P.x += dx * push; P.z += dz * push;
      const nx = dx / d, nz = dz / d, vn = P.vx * nx + P.vz * nz;
      if (vn < 0) { P.vx -= vn * nx; P.vz -= vn * nz; }
    }
  }
  const pr = Math.hypot(P.x, P.z);
  if (pr > ARENA_R - 0.4) { const k = (ARENA_R - 0.4) / pr; P.x *= k; P.z *= k; }

  // --- ground ---
  const gh = groundHeightAt(P.x, P.z, P.y);
  if (P.y <= gh && P.vy <= 0) {
    if (!P.grounded) ev.push({ type: 'land', x: P.x, y: gh, z: P.z, impact: -P.vy });
    P.y = gh; P.vy = 0; P.grounded = true; P.airJumps = 1; P.rising = false; g.stompChain = 0;
  } else if (P.grounded && P.y > gh + 0.05) {
    P.grounded = false; // walked off a ledge -> coyote window starts
  } else if (P.grounded) P.y = gh;
  if (P.vy <= 0) P.rising = false;

  if (P.invuln > 0) P.invuln -= dt;

  // --- hearts ---
  for (let i = g.hearts.length - 1; i >= 0; i--) {
    const h = g.hearts[i];
    if (h.life !== Infinity) { h.life -= dt; if (h.life <= 0) { g.hearts.splice(i, 1); continue; } }
    const dx = h.x - P.x, dz = h.z - P.z;
    if (dx * dx + dz * dz < RULES.pickupR * RULES.pickupR && h.y > P.y - 0.25 && h.y < P.y + RULES.bodyH + 0.35) {
      const v = RULES.heartValue[h.kind];
      P.stock += v; g.collected++;
      ev.push({ type: 'pickup', kind: h.kind, value: v, x: h.x, y: h.y, z: h.z, stock: P.stock });
      g.hearts.splice(i, 1);
    }
  }
  let fieldCount = 0;
  for (const h of g.hearts) if (h.life === Infinity) fieldCount++;
  while (fieldCount < RULES.heartsInField) { spawnHeart(g); fieldCount++; }

  // --- spot ---
  const S = g.spot;
  S.life -= dt;
  const sdx = P.x - S.x, sdz = P.z - S.z;
  const inSpot = sdx * sdx + sdz * sdz < RULES.spotRadius * RULES.spotRadius && P.grounded;
  if (inSpot && P.stock > 0) {
    // risky post: a live drone within riskR makes the post worth more (ヒヤヒヤ投稿)
    let risky = false;
    for (const f of g.flames) if (!(f.stun > 0) && Math.hypot(f.x - P.x, f.z - P.z) < RULES.riskR) { risky = true; break; }
    const mult = multiplierFor(g.combo, P.stock) * (risky ? RULES.riskMul : 1);
    const likes = Math.round(P.stock * RULES.likesPerHeart * mult);
    if (risky) g.riskyPosts++;
    // release: posting blows nearby drones back and stuns them (ギュッとしてパッと解消)
    for (const f of g.flames) {
      const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz);
      if (d < RULES.clearR) { const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0; f.x = P.x + nx * RULES.clearR; f.z = P.z + nz * RULES.clearR; f.stun = Math.max(f.stun, RULES.clearStun); }
    }
    g.likes += likes; g.posts++; g.combo++; g.maxCombo = Math.max(g.maxCombo, g.combo);
    g.bestPost = Math.max(g.bestPost, likes);
    ev.push({ type: 'post', likes, mult, risky, stock: P.stock, big: P.stock >= RULES.bigStock, combo: g.combo, name: S.name, x: S.x, z: S.z });
    P.stock = 0;
    newSpot(g);
  } else if (S.life <= 0) {
    ev.push({ type: 'spotExpire', lostCombo: g.combo, x: S.x, z: S.z });
    g.combo = 0;
    newSpot(g);
  }

  // --- flames (炎上くん) ---
  if (g.t >= g.nextFlameAt && g.flames.length < RULES.flameMax) { spawnFlame(g); g.nextFlameAt += RULES.flameEvery; ev.push({ type: 'flameSpawn' }); }
  for (const f of g.flames) {
    const pdx = P.x - f.x, pdz = P.z - f.z, pd = Math.hypot(pdx, pdz);
    if (f.stun > 0) { f.stun -= dt; f.chasing = false; continue; }
    // stomp: falling onto a drone knocks it out and bounces her up (Mario-style risk/reward)
    const fy = groundHeightAt(f.x, f.z, 0);
    if (!P.grounded && P.vy < 0 && pd < RULES.stompR && P.y > fy + RULES.stompLo && P.y < fy + RULES.stompHi) {
      f.stun = RULES.stun; f.chasing = false;
      P.vy = FEEL.jumpV * RULES.stompBounce; P.airJumps = 1; P.rising = false; P.invuln = Math.max(P.invuln, 0.25);
      g.stompChain++; g.stomps++;
      const bonus = RULES.stompBonus * g.stompChain;
      P.stock += bonus;
      ev.push({ type: 'stomp', x: f.x, y: fy + 0.6, z: f.z, bonus, chain: g.stompChain, stock: P.stock });
      continue;
    }
    f.chasing = P.stock >= RULES.chaseStock && pd < RULES.chaseRange && P.invuln <= 0;
    let tx = f.tx - f.x, tz = f.tz - f.z, sp = RULES.flameSpeed;
    if (f.chasing) { tx = pdx; tz = pdz; sp = RULES.flameChase; }
    const tl = Math.hypot(tx, tz);
    if (!f.chasing && tl < 0.5) { const w = freePoint(g, 2, ARENA_R - 2); f.tx = w.x; f.tz = w.z; }
    else if (tl > 1e-6) { f.x += tx / tl * sp * dt; f.z += tz / tl * sp * dt; }
    for (const s of LEVEL.solids) { // flames slide around solids
      const dx = f.x - s.x, dz = f.z - s.z, rr = s.r + 0.4, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2), k = (rr - d) / d; f.x += dx * k; f.z += dz * k; }
    }
    if (pd < RULES.hitRadius && P.y < RULES.hitHeight + groundHeightAt(f.x, f.z, 0) && P.invuln <= 0) {
      const lost = Math.ceil(P.stock / 2);
      P.stock -= lost; P.invuln = RULES.invuln; g.hits++;
      const kl = pd > 1e-4 ? pd : 1;
      P.vx = pdx / kl * RULES.knock; P.vz = pdz / kl * RULES.knock;
      if (P.grounded) { P.vy = 4; P.grounded = false; }
      const drops = Math.min(8, lost);
      for (let k = 0; k < drops; k++) {
        const a = (k / Math.max(1, drops)) * Math.PI * 2 + g.rng();
        const r = 1.6 + g.rng() * 1.6;
        let x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
        const rr = Math.hypot(x, z); if (rr > ARENA_R - 1) { x *= (ARENA_R - 1) / rr; z *= (ARENA_R - 1) / rr; }
        g.hearts.push({ id: g.idSeq++, kind: 'drop', x, y: 0.7 + groundHeightAt(x, z, 99), z, life: RULES.dropLife, phase: g.rng() * 6.28, fromX: P.x, fromZ: P.z });
      }
      ev.push({ type: 'hit', lost, drops, x: P.x, y: P.y, z: P.z });
    }
  }

  // --- time ---
  for (const w of [30, 10]) if (!g.warned[w] && g.timeLeft <= w) { g.warned[w] = true; ev.push({ type: 'warn', left: w }); }
  if (g.timeLeft <= 0) { g.over = true; ev.push({ type: 'end', likes: g.likes, rank: rankFor(g.likes) }); }
}

export function drainEvents(g) { const e = g.events; g.events = []; return e; }

/** Simple autopilot used by the playtest and the headless check: grab hearts, post when stocked, dodge flames. */
export function botInput(g, out = { mx: 0, mz: 0, jump: false }) {
  const P = g.player;
  let tx, tz, wantJump = false;
  const goPost = P.stock >= 6 || (P.stock > 0 && g.spot.life < 5);
  if (goPost) { tx = g.spot.x; tz = g.spot.z; }
  else {
    let best = null, bd = 1e9;
    for (const h of g.hearts) {
      const d = Math.hypot(h.x - P.x, h.z - P.z) + (h.kind === 'gold' ? 4 : 0);
      if (d < bd) { bd = d; best = h; }
    }
    if (best) { tx = best.x; tz = best.z; if (bd < 1.4 && best.y > P.y + 1.9) wantJump = true; }
    else { tx = g.spot.x; tz = g.spot.z; }
  }
  let mx = tx - P.x, mz = tz - P.z;
  for (const f of g.flames) {
    const dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz);
    if (d < 2.2) { mx += dx / d * 3; mz += dz / d * 3; if (d < 1.3) wantJump = true; }
  }
  const l = Math.hypot(mx, mz);
  out.mx = l > 0.15 ? mx / l : 0; out.mz = l > 0.15 ? mz / l : 0;
  // hold jump for a full jump, and a second press for the double jump near the apex
  if (wantJump) out.jump = P.grounded ? true : (P.vy < 0.5 && P.airJumps > 0 ? !out.jump : out.jump);
  else out.jump = false;
  return out;
}
