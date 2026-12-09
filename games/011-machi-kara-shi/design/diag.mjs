import { newGame, step, W, H, idx, T, localEval } from '../game-core.js';
import { informed } from '../agents.mjs';
const seed = +(process.argv[2] || 2); const g = newGame(seed), pol = informed(seed);
while (!g.over) { pol(g); step(g);
  if (g.month % 24 === 0) { const st = { R: [], C: [], I: [] };
    for (let i = 0; i < W * H; i++) { const k = { 2: 'R', 3: 'C', 4: 'I' }[g.t[i]]; if (!k) continue; st[k].push({ l: g.lvl[i], lv: g.lv[i], pol: g.pol[i], cr: g.crime[i], trip: g.trip[i], ev: localEval(g, i), pw: g.powered[i] }); }
    const f = (a, k) => a.length ? Math.round(a.reduce((s, o) => s + o[k], 0) / a.length) : '-';
    console.log(g.month, 'pop', g.pop, 'funds', g.funds, 'pw', g.power.cap + '/' + g.power.need, 'V', Math.round(g.valve.r), Math.round(g.valve.c), Math.round(g.valve.i), 'last', JSON.stringify(g.lastYear && { i: g.lastYear.income, u: g.lastYear.upkeep }));
    for (const k of ['R', 'C', 'I']) console.log('  ', k, st[k].length, 'lvl', f(st[k], 'l'), 'lv', f(st[k], 'lv'), 'pol', f(st[k], 'pol'), 'crime', f(st[k], 'cr'), 'trip', f(st[k], 'trip'), 'eval', f(st[k], 'ev'), 'unpw', st[k].filter(o => !o.pw).length);
  } }
