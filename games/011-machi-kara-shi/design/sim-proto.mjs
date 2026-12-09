// Prototype runner: informed vs random vs misconception agents, plus rule ablations (010 proto pattern).
import { playEpisode, resultOf, P } from '../game-core.js';
import { informed, randomPolicy, makePlanner, MISCONCEPTIONS } from '../agents.mjs';
const seeds = (process.argv[2] || '1,2,3,4,5,6,7,8').split(',').map(Number);
const run = (name, mk, opts = {}) => {
  const rs = seeds.map((s) => { const g = playEpisode(s, mk(s), opts); return { ...resultOf(g), g }; });
  const avg = (f) => Math.round(rs.reduce((a, b) => a + f(b), 0) / rs.length);
  const cities = rs.filter((x) => x.city).length;
  console.log(name.padEnd(16), 'pop', String(avg((x) => x.pop)).padStart(6), 'city', `${cities}/${rs.length}`, 'appr', avg((x) => x.approval),
    'funds', avg((x) => x.funds), 'ranks', rs.map((x) => x.rank).join(''), 'cityYr', rs.map((x) => x.cityYear ?? '-').join(','));
  return rs;
};
run('informed', informed);
run('random', randomPolicy);
for (const [k, v] of Object.entries(MISCONCEPTIONS)) run('mis:' + k, (s) => makePlanner(s, v));
run('abl:noWind', informed, { noWind: true });
run('abl:noWind+up', (s) => makePlanner(s, MISCONCEPTIONS.upwindIndustry), { noWind: true });
