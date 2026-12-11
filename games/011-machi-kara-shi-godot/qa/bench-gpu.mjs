// qa/bench-gpu.mjs — frame-time bench of the full town (state city-full) per quality tier, vsync capped vs uncapped.
// Capped headless Chrome paces rAF to the display (16.7 ms), so only the uncapped rows say how much headroom a tier has.
// Each sample = time between two rAF callbacks with a 1-pixel readPixels on Godot's WebGL2 context as a GPU sync point.
// Writes qa/bench.json. Env: UNCAPPED=0 skips the uncapped run; QA_ROOT / QA_PATH / CHROME_BIN as in harness.mjs.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, launchChrome, openPage, UNCAPPED_FLAGS } from './cdp.mjs';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(process.env.QA_ROOT || path.join(GAME, '..', '..'));
const URLPATH = process.env.QA_PATH || `/games/${path.basename(GAME)}/`;
const server = await serve(ROOT), base = `http://127.0.0.1:${server.address().port}${URLPATH}`;
const MEASURE = `new Promise(r=>{const gl=document.getElementById('canvas').getContext('webgl2'),px=new Uint8Array(4),ts=[];let last=-1;const f=()=>{gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);const t=performance.now();if(last>=0)ts.push(t-last);last=t;if(ts.length>=240){ts.sort((a,b)=>a-b);const avg=ts.reduce((a,b)=>a+b,0)/ts.length;const m=window.__qa.metrics();r({frames:ts.length,avgMs:+avg.toFixed(2),p50:+ts[120].toFixed(2),p95:+ts[228].toFixed(2),calls:m.calls,tris:m.triangles})}else requestAnimationFrame(f)};requestAnimationFrame(f)})`;
const out = { generated: new Date().toISOString(), platform: process.platform, engine: 'Godot 4.7.2 Web (single-thread)', rows: [] };
try {
  for (const uncapped of process.env.UNCAPPED === '0' ? [false] : [false, true]) {
    const br = await launchChrome(uncapped ? UNCAPPED_FLAGS : []);
    try {
      for (const tier of ['high', 'low']) for (const [w, h, dpr] of [[1280, 720, 1], [390, 844, 2]]) {
        const errors = [];
        const pg = await openPage(br, `${base}?seed=7&q=${tier}`, { width: w, height: h, mobile: w < 700, dpr, errors });
        if (!out.gl) out.gl = await pg.ev(`(()=>{const gl=document.getElementById('canvas').getContext('webgl2');const e=gl.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown'})()`);
        await pg.ev('window.__qa.setState("city-full").then(()=>1)'); await pg.frames(60);
        const m = await pg.ev(MEASURE);
        out.rows.push({ tier, size: `${w}x${h}@${dpr}`, uncapped, ...m });
        await pg.close();
        console.log(`${uncapped ? 'uncapped' : 'capped  '} ${tier.padEnd(4)} ${w}x${h}@${dpr}: avg ${m.avgMs} ms p95 ${m.p95} ms, ${m.calls} calls`);
      }
    } finally { await br.close(); }
  }
} finally { server.close(); }
const cap = out.rows.filter((r) => !r.uncapped), unc = out.rows.filter((r) => r.uncapped);
out.uncappedDiffers = unc.length > 0 && unc.some((r) => Math.abs(r.p50 - 16.67) > 1.5);
await writeFile(path.join(GAME, 'qa', 'bench.json'), JSON.stringify(out, null, 1));
console.log(`bench: capped p50 ${cap.map((r) => r.p50).join('/')} ms; uncapped p50 ${unc.map((r) => r.p50).join('/')} ms; uncapped differs from 16.67 ms: ${out.uncappedDiffers}`);
if (unc.length && !out.uncappedDiffers) process.exit(3);
