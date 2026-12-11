// qa/shot.mjs — quick look: open one state at one size and save a JPEG (development aid; the harness is qa/harness.mjs).
// node qa/shot.mjs <state> <w>x<h>[@dpr][:mobile] <out.jpg> [query]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, launchChrome, openPage, sleep } from './cdp.mjs';
const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(process.env.QA_ROOT || path.join(GAME, '..', '..'));
const [state = 'title', size = '1280x720', out = '/tmp/shot.jpg', extra = ''] = process.argv.slice(2);
const m = size.match(/(\d+)x(\d+)(?:@([\d.]+))?(:mobile)?/);
const width = +m[1], height = +m[2], dpr = +(m[3] || 1), mobile = !!m[4];
const srv = await serve(ROOT);
const br = await launchChrome();
const errors = [];
const t0 = Date.now();
const pg = await openPage(br, `http://127.0.0.1:${srv.address().port}/games/${path.basename(GAME)}/?q=${process.env.Q || "high"}${extra}`, { width, height, mobile, dpr, errors });
console.log('ready ms', Date.now() - t0);
const snap = await pg.ev(`window.__qa.setState(${JSON.stringify(state)})`);
await pg.frames(20);
await sleep(300);
await pg.shot(out, 88);
console.log(JSON.stringify(snap).slice(0, 400));
console.log('metrics', JSON.stringify(await pg.ev('window.__qa.metrics()')));
console.log('errors', errors.length, errors.slice(0, 8).join('\n'));
await br.close(); srv.close();
