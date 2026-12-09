import { newGame, step, W, H, idx, T, B } from '../game-core.js';
import { informed, makePlanner, MISCONCEPTIONS } from '../agents.mjs';
const seed = +(process.argv[2] || 1), mis = process.argv[3];
const g = newGame(seed), pol = mis ? makePlanner(seed, MISCONCEPTIONS[mis]) : informed(seed);
const every = +(process.argv[4] || 12);
while (!g.over) { pol(g); step(g);
  if (g.month % every === 0 || g.month < 4) { let z = [0,0,0,0,0,0,0,0,0], lv=[0,0,0,0,0], acc=0, trip=0, pw=0;
    for (let i = 0; i < W*H; i++) { z[g.t[i]]++; if (g.t[i]>=2&&g.t[i]<=4){lv[g.lvl[i]]++; acc+=g.access[i]; trip+=g.trip[i]>=0; pw+=g.powered[i];} }
    console.log(g.month, 'pop', g.pop, 'jobs', g.jobs.c, g.jobs.i, 'funds', g.funds, 'valve', Math.round(g.valve.r), Math.round(g.valve.c), Math.round(g.valve.i), 'tiles', z.join(','), 'lv', lv.join(','), 'acc', acc, 'trip', trip, 'pw', pw, g.power.cap+'/'+g.power.need, 'appr', g.approval, g.problems.map(p=>p.k+p.v).join(' ')); } }
if (process.argv[5]) { let s=''; for (let y=0;y<H;y++){for(let x=0;x<W;x++){const i=idx(x,y);s+=g.t[i]?'.=RCIPHpK'[g.t[i]]+'' : ['.','T','~','#'][g.base[i]];}s+='\n';} console.log(s); }
