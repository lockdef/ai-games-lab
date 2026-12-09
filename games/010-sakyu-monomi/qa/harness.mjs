// qa/harness.mjs — zero-dependency raw-CDP evidence harness for 「砂丘物見」.
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, mkdtemp, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const gameDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(gameDir,'../..'), GAME='/games/010-sakyu-monomi/index.html';
const chromeBin=process.env.CHROME_BIN||(existsSync('/opt/google/chrome/chrome')?'/opt/google/chrome/chrome':'/usr/bin/google-chrome');
const evidenceRoot=path.join(gameDir,'qa','evidence'), runId='run-'+new Date().toISOString().replace(/[:.]/g,'-'), outDir=path.join(evidenceRoot,runId);
const states=['title','plan','plan-ghost','season','tally','result-win','result-loss','notebook'];
const MIME=new Map([['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.mjs','text/javascript; charset=utf-8'],['.css','text/css; charset=utf-8'],['.json','application/json'],['.png','image/png'],['.jpg','image/jpeg'],['.ogg','audio/ogg'],['.m4a','audio/mp4'],['.woff2','font/woff2'],['.glb','model/gltf-binary'],['.txt','text/plain; charset=utf-8']]);
function serveStatic(){const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://local');let file=path.normalize(decodeURIComponent(url.pathname));const full=path.join(root,file);if(!full.startsWith(root))throw 0;const data=await readFile(full);res.writeHead(200,{'content-type':MIME.get(path.extname(full))||'application/octet-stream','content-length':data.length});res.end(data)}catch{res.writeHead(404);res.end('not found')}});return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)))}
class CDP{constructor(url){this.ws=new WebSocket(url);this.seq=0;this.pending=new Map();this.listeners=new Map();this.opened=new Promise((res,rej)=>{this.ws.addEventListener('open',res,{once:true});this.ws.addEventListener('error',rej,{once:true})});this.ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&this.pending.has(m.id)){const p=this.pending.get(m.id);this.pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result)}else if(m.method)for(const f of this.listeners.get(m.method)||[])f(m.params,m.sessionId)})}on(m,f){if(!this.listeners.has(m))this.listeners.set(m,[]);this.listeners.get(m).push(f)}async send(method,params={},sessionId){await this.opened;const id=++this.seq;this.ws.send(JSON.stringify({id,method,params,sessionId}));return new Promise((res,rej)=>this.pending.set(id,{resolve:res,reject:rej}))}close(){try{this.ws.close()}catch{}}}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,timeout,label){const end=Date.now()+timeout;let last;while(Date.now()<end){last=await fn();if(last)return last;await sleep(120)}throw new Error('timeout waiting for '+label+(last?': '+last:''))}
const layoutCheckSource=`(()=>{const vw=innerWidth,vh=innerHeight;const visible=el=>{if(!(el instanceof Element)||['SCRIPT','STYLE','CANVAS'].includes(el.tagName))return false;const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0)return false;const r=el.getBoundingClientRect();return r.width>2&&r.height>2};const els=[...document.querySelectorAll('body *')].filter(el=>visible(el)&&!el.children.length&&[...el.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim())).map(el=>({el,text:el.textContent.trim().replace(/\\s+/g,' ').slice(0,24),r:el.getBoundingClientRect()}));const outside=[],overlap=[];for(const a of els)if(a.r.left<-1||a.r.top<-1||a.r.right>vw+1||a.r.bottom>vh+1)outside.push(a.text+'@'+[a.r.left,a.r.top,a.r.right,a.r.bottom].map(v=>Math.round(v)).join(','));const cont=(a,b)=>a.el.contains(b.el)||b.el.contains(a.el);for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(cont(a,b))continue;const x=Math.max(0,Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)),y=Math.max(0,Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)),area=x*y,sm=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);if(area/Math.max(1,sm)>.14)overlap.push(a.text+' / '+b.text)}return{outside,overlap,count:els.length,viewport:[vw,vh]}})()`;
function diffDetailed(a,b){if(!a||!b||a.data.length!==b.data.length)return{share:0,changed:0,pixels:0};let ch=0;for(let i=0;i<a.data.length;i+=3){if(Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]))>=18)ch++}const n=a.data.length/3;return{share:ch/n,changed:ch,pixels:n}}
function lab(rgb){let[r,g,b]=rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});const x=(r*.4124+g*.3576+b*.1805)/.95047,y=(r*.2126+g*.7152+b*.0722),z=(r*.0193+g*.1192+b*.9505)/1.08883;const f=t=>t>.008856?t**(1/3):7.787*t+16/116;return[116*y**.3333-16,500*(f(x)-f(y)),200*(f(y)-f(z))]}
// palette read from the game's palette.js so new constants (sandDusk, skyTop) are counted (010 r3: hard-coded list drifted)
const {PALETTE_LIST}=await import(new URL('../palette.js',import.meta.url));
const PAL=[...PALETTE_LIST.map(h=>lab([1,3,5].map(i=>parseInt(h.slice(i,i+2),16))))];
function paletteShare(det){const plabs=PAL;let good=0,n=0;for(let i=0;i<det.data.length;i+=3){const l=lab([det.data[i],det.data[i+1],det.data[i+2]]);let best=1e9;for(const p of plabs){const d=(l[0]-p[0])**2+(l[1]-p[1])**2+(l[2]-p[2])**2;if(d<best)best=d}if(Math.sqrt(best)<=12)good++;n++}return{share:good/n,good,pixels:n}}
async function main(){
 if(!existsSync(chromeBin))throw new Error('Chrome not found '+chromeBin);
 await mkdir(evidenceRoot,{recursive:true});for(const ent of await readdir(evidenceRoot,{withFileTypes:true}).catch(()=>[]))if(ent.isDirectory()&&ent.name.startsWith('run-'))await rm(path.join(evidenceRoot,ent.name),{recursive:true,force:true});await mkdir(outDir,{recursive:true});
 const server=await serveStatic(),appPort=server.address().port,debugPort=20000+Math.floor(Math.random()*20000),userDir=await mkdtemp(path.join(os.tmpdir(),'sakyu-chrome-'));
 const env={...process.env};delete env.DISPLAY;
 const chrome=spawn(chromeBin,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--use-gl=angle','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--disable-crash-reporter','--disable-breakpad','--mute-audio','--hide-scrollbars','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${userDir}`,'about:blank'],{env,stdio:['ignore','ignore','pipe']});
 let chromeErr='',chromeExited=false;chrome.stderr.on('data',d=>chromeErr+=d);chrome.on('exit',()=>chromeExited=true);
 const errors=[],captures=[],modeReports={};let perf=null,perfMobile=null,recTest=null,audioDecode=null,notext=null,envApi=null,inputD=null,inputM=null,resultDiff=0;
 let cdp;
 try{
  await waitFor(async()=>{try{return await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r=>r.json())}catch{return null}},10000,'Chrome endpoint');
  const version=await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r=>r.json());cdp=new CDP(version.webSocketDebuggerUrl);await cdp.opened;
  cdp.on('Runtime.consoleAPICalled',p=>{if(p.type==='error')errors.push(p.args?.map(a=>a.value??a.description??'').join(' ')||'console error')});cdp.on('Runtime.exceptionThrown',p=>errors.push(p.exceptionDetails?.exception?.description||p.exceptionDetails?.text||'exception'));cdp.on('Log.entryAdded',p=>{if(p.entry?.level==='error'&&!/favicon/.test(p.entry?.text||''))errors.push(p.entry.text||'log error')});
  async function openMode(mode,width,height,mobile,q,extra=''){
   const{targetId}=await cdp.send('Target.createTarget',{url:'about:blank'});const{sessionId}=await cdp.send('Target.attachToTarget',{targetId,flatten:true});
   await cdp.send('Page.enable',{},sessionId);await cdp.send('Runtime.enable',{},sessionId);await cdp.send('Log.enable',{},sessionId);await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile},sessionId);if(mobile)await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5},sessionId);
   const evaluate=async expression=>{const r=await cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
   await cdp.send('Page.navigate',{url:`http://127.0.0.1:${appPort}${GAME}?seed=7&q=${q}${extra}`},sessionId);await waitFor(()=>evaluate('!!(window.__game&&window.__game.ready&&window.__qa)').catch(()=>false),30000,mode+' ready');
   return{mode,width,height,mobile,targetId,sessionId,evaluate};
  }
  async function activate(ctx){await cdp.send('Target.activateTarget',{targetId:ctx.targetId}).catch(()=>{})}
  async function captureState(ctx,state){
   await activate(ctx);await ctx.evaluate(`window.__qa.setState(${JSON.stringify(state)})`);await ctx.evaluate('window.__qa.setPausedForScreenshot(true)');await ctx.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
   const pixels=await ctx.evaluate('window.__qa.capturePixels()'),layout=await ctx.evaluate(layoutCheckSource),snap=await ctx.evaluate('window.__qa.snapshot()'),pal=paletteShare(await ctx.evaluate('window.__qa.captureDetailed(10)'));
   const shot=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:78},ctx.sessionId);const image=`${ctx.mode}-${state}.jpg`;await writeFile(path.join(outDir,image),Buffer.from(shot.data,'base64'));
   const size=(await stat(path.join(outDir,image))).size,pixelOk=pixels.mean>12&&pixels.mean<245&&pixels.stddev>7&&pixels.colored>.12,layoutOk=layout.outside.length===0&&layout.overlap.length===0;
   const report={pixelOk,layoutOk,pixels,layout,snap,palette:pal,size};captures.push({mode:ctx.mode,state,report,image});(modeReports[ctx.mode]??={captures:{}}).captures[state]=report;return report;
  }
  async function key(ctx,type,code,keyName,text=''){const vk=code==='Space'?32:code==='Enter'?13:code==='KeyR'?82:code==='KeyM'?77:0;await cdp.send('Input.dispatchKeyEvent',{type,code,key:keyName,text,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk},ctx.sessionId)}
  async function click(ctx,x,y){await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},ctx.sessionId);await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},ctx.sessionId);await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1},ctx.sessionId)}
  async function tap(ctx,x,y){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]},ctx.sessionId);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},ctx.sessionId)}
  const desktop=await openMode('desktop',1280,720,false,'high'),mobile=await openMode('mobile',390,844,true,'low');
  // Input: keyboard reaches plan and season, restart R returns to a fresh plan quickly; touch starts and places.
  await activate(desktop);await desktop.evaluate('window.__qa.setState("title");window.__qa.setPausedForScreenshot(false)');
  await key(desktop,'rawKeyDown','Enter','Enter');await key(desktop,'keyUp','Enter','Enter');await sleep(150);const dPlan=(await desktop.evaluate('window.__qa.snapshot()')).phase==='plan';
  await key(desktop,'rawKeyDown','Space',' ',' ');await key(desktop,'keyUp','Space',' ',' ');await sleep(150);const dSeason=(await desktop.evaluate('window.__qa.snapshot()')).phase==='season';
  await desktop.evaluate('window.__qa.setState("result-win")');await key(desktop,'rawKeyDown','KeyR','r');await key(desktop,'keyUp','KeyR','r');await sleep(120);const restart=(await desktop.evaluate('window.__qa.snapshot()')).phase==='plan';
  await key(desktop,'rawKeyDown','KeyM','m');await key(desktop,'keyUp','KeyM','m');await sleep(80);const muted=(await desktop.evaluate('window.__qa.snapshot()')).muted===true;await key(desktop,'rawKeyDown','KeyM','m');await key(desktop,'keyUp','KeyM','m');
  inputD={ok:dPlan&&dSeason&&restart,started:dPlan,season:dSeason,restart,muted};
  await activate(mobile);await mobile.evaluate('window.__qa.setState("title");window.__qa.setPausedForScreenshot(false)');
  const rb=await mobile.evaluate(`(()=>{const r=document.getElementById('startBtn').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);await tap(mobile,rb.x,rb.y);await sleep(160);const mPlan=(await mobile.evaluate('window.__qa.snapshot()')).phase==='plan';
  const before=(await mobile.evaluate('window.__qa.snapshot()')).counts.placed;let placed=false;
  let preview=false;for(const yy of [430,470,510,390]){await tap(mobile,195,yy);await sleep(100);const p1=(await mobile.evaluate('window.__qa.snapshot()')).counts.placed;await tap(mobile,195,yy);await sleep(100);const now=(await mobile.evaluate('window.__qa.snapshot()')).counts.placed;if(now>before){preview=p1===before;placed=true;break}}
  inputM={ok:mPlan&&placed&&preview,started:mPlan,placed,previewFirstTap:preview};
  // Captures.
  for(const st of states)await captureState(desktop,st);for(const st of states)await captureState(mobile,st);
  resultDiff=+spawnSync('python3',[path.join(gameDir,'qa','imgdiff.py'),path.join(outDir,'desktop-result-win.jpg'),path.join(outDir,'desktop-result-loss.jpg')],{encoding:'utf8'}).stdout.trim()||0;
  // No-text scan and action pixel response.
  await activate(desktop);await desktop.evaluate('window.__qa.setPausedForScreenshot(false)');await desktop.evaluate('window.__qa.hideTextCss()');
  const marks=await desktop.evaluate(`(()=>[...document.querySelectorAll('[data-ga-action]')].filter(el=>el.offsetParent!==null).map(el=>{const r=el.getBoundingClientRect();const svg=el.querySelector('svg');return{id:el.dataset.gaAction,mark:el.dataset.mark,visible:r.width>=40&&r.height>=40&&!!svg,stroke:svg?.querySelector('[stroke]')?.getAttribute('stroke')||''}}))()`);
  async function detail(){await sleep(300);return desktop.evaluate('window.__qa.captureDetailed(8)')}
  const actionRows=[];
  async function measureAction(name,setup,trigger){
   await setup();const a=await desktop.evaluate('window.__qa.captureDetailed(8)');await trigger();const b=await detail();const d=diffDetailed(a,b);actionRows.push({name,...d,ok:d.share>=.001});return d.share>=.001;
  }
  await measureAction('rotate',async()=>{await desktop.evaluate('window.__qa.setState("plan-ghost")')},async()=>{await key(desktop,'rawKeyDown','KeyR','r');await key(desktop,'keyUp','KeyR','r')});
  await measureAction('place-fence',async()=>{await desktop.evaluate('window.__qa.setState("plan-ghost")')},async()=>{const s=await desktop.evaluate('window.__qa.snapshot()');const p=await desktop.evaluate(`window.__qa.cellScreen(${s.hoverCell.x+3},${s.hoverCell.y})`);await click(desktop,p.x,p.y)});
  await measureAction('plant',async()=>{await desktop.evaluate('window.__qa.setState("plan")');const bb=await desktop.evaluate(`(()=>{const r=document.getElementById('toolPlant').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);await click(desktop,bb.x,bb.y)},async()=>{const a=await desktop.evaluate('window.__env.legalActions().find(a=>a.type==="plant"&&a.x>8&&a.x<30&&a.y>8&&a.y<24)');const p=await desktop.evaluate(`window.__qa.cellScreen(${a.x},${a.y})`);await click(desktop,p.x,p.y)});
  await measureAction('wait-wind',async()=>{await desktop.evaluate('window.__qa.setState("plan")')},async()=>{const bb=await desktop.evaluate(`(()=>{const r=document.getElementById('goBtn').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);await click(desktop,bb.x,bb.y)});
  await desktop.evaluate('window.__qa.unhideTextCss()');
  notext={marks,actions:actionRows,resultDiff,ok:marks.length>0&&marks.every(m=>m.visible&&m.mark&&m.stroke)&&actionRows.every(r=>r.ok)&&resultDiff>=.01};
  // Performance in live season state.
  await activate(desktop);await desktop.evaluate('window.__qa.setState("season");window.__qa.setPausedForScreenshot(false)');await desktop.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=90)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');perf=await desktop.evaluate('window.__qa.metrics()');perf.budget={calls:90,triangles:300000};perf.ok=perf.calls<90&&perf.triangles<300000;
  await activate(mobile);await mobile.evaluate('window.__qa.setState("season");window.__qa.setPausedForScreenshot(false)');await mobile.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=90)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');perfMobile=await mobile.evaluate('window.__qa.metrics()');perfMobile.budget={calls:60,triangles:150000};perfMobile.ok=perfMobile.calls<60&&perfMobile.triangles<150000;
  // Browser env API.
  envApi=await desktop.evaluate(`(()=>{const a=window.__env.reset(7);const l=window.__env.legalActions();const r=window.__env.step('go');const s=window.__env.status();return{reset:!!a,legal:l.length>500,step:!!r.obs,status:s.done===false||s.done===true,hash:!!s.hash,ok:!!a&&l.length>500&&!!r.obs&&!!s.hash}})()`);
  // Audio files decode in both formats.
  audioDecode=await desktop.evaluate(`(async()=>{const names=['fence','rotate','plant','gust','wind_loop','sand_hiss','slump','shovel','clapper','pencil','result_good','result_bad','bgm_plan','bgm_wind'];const AC=window.AudioContext||window.webkitAudioContext;const ctx=new AC();const rows=[];for(const ext of ['ogg','m4a'])for(const n of names){try{const r=await fetch('sound/'+n+'.'+ext);if(!r.ok)throw new Error('HTTP');const b=await ctx.decodeAudioData(await r.arrayBuffer());rows.push({file:n+'.'+ext,ok:b.duration>.03,duration:b.duration})}catch(e){rows.push({file:n+'.'+ext,ok:false})}}ctx.close?.().catch(()=>{});return rows})()`);audioDecode.ok=audioDecode.length===28&&audioDecode.every(r=>r.ok);
  for(const ctx of[desktop,mobile])await cdp.send('Target.closeTarget',{targetId:ctx.targetId}).catch(()=>{});
  // Record mode and seam transients.
  const rec=await openMode('record',640,360,false,'low','&record=30&bot=1');
  recTest=JSON.parse(await rec.evaluate(`(async()=>{await window.__rec.begin();window.__rec.start();const rows=[];let last;for(let i=0;i<420;i++){last=window.__rec.step(true);rows.push({filmed:last.filmed,tc:last.transientCount,film:last.film,phase:last.phase})}const seams=window.__rec.seams.slice();const seamRows=window.__rec.seamInfo.slice();return{has:!!window.__rec,keys:Object.keys(window.__rec||{}),last,rows:rows.length,seams,seamRows,names:[...new Set(window.__rec.audioLog.map(x=>x.call+':'+(x.name||x.music||'')))],log:window.__rec.audioLog.length,phase:last&&last.phase,music:window.__rec.audioLog.filter(x=>x.call==='scene').map(x=>x.music)}})().then(o=>JSON.stringify(o))`));
  recTest.ok=!!(recTest.last&&recTest.log>10&&recTest.seams.length>0&&recTest.seamRows.length>0&&recTest.seamRows.every(r=>r.stale===0)&&recTest.names.some(n=>n.startsWith('play:clapper'))&&recTest.names.some(n=>n.startsWith('scene'))&&recTest.music.some(Boolean));
  await cdp.send('Target.closeTarget',{targetId:rec.targetId}).catch(()=>{});
 }finally{if(cdp)cdp.close();if(!chromeExited)chrome.kill('SIGKILL');server.close();await rm(userDir,{recursive:true,force:true}).catch(()=>{})}
 const manifest={runId,created:new Date().toISOString(),captures,perf,perfMobile,recTest,audioDecode,notext,envApi,errors,input:{desktop:inputD,mobile:inputM},resultDiff};
 await writeFile(path.join(outDir,'evidence.json'),JSON.stringify(manifest,null,2));
 const get=(m,st)=>modeReports[m]?.captures?.[st],capOK=(m,st)=>{const r=get(m,st);return!!(r&&r.pixelOk&&r.layoutOk&&r.size<=200000)},pair=st=>capOK('desktop',st)&&capOK('mobile',st);
 const rows=[],add=(id,verdict,evidence,how,guess)=>rows.push({id,verdict,evidence,how,guess});
 const noErr=errors.length===0;
 add('R01',noErr?'built':'broken','evidence.json errors','console exception/errorを監視','最終的な肉眼レビューは未確認');
 add('R02',pair('title')?'built':'broken','desktop-title.jpg/mobile-title.jpg','両サイズで題字・開始button・画素・layout','書体の美しさは未確認');
 add('R03',pair('plan')&&pair('plan-ghost')?'built':'broken','desktop-plan-ghost.jpg/mobile-plan-ghost.jpg','予報・道具・ghost・風下ハッチを実コア状態で撮影','ハッチの読みやすさは未確認');
 add('R04',pair('season')?'built':'broken','desktop-season.jpg/mobile-season.jpg','季節再生状態・早送り/飛ばす・砂面変化を撮影','砂の速度感は未確認');
 add('R05',pair('tally')?'built':'broken','desktop-tally.jpg/mobile-tally.jpg','資産別 tally と popup を撮影','計数音の気持ちよさは未確認');
 add('R06',pair('result-win')&&pair('result-loss')&&resultDiff>=.01?'built':'broken','desktop-result-win.jpg/desktop-result-loss.jpg','優/可の実コア状態と画面差 '+resultDiff.toFixed(3),'判定文言の妥当性は未確認');
 add('R07',inputD?.ok&&inputM?.ok?'built':'broken','evidence.json input','CDP key/touchがtitle→plan、season、restart、配置へ到達','実機タッチは未確認');
 add('R08',perf?.ok&&perfMobile?.ok?'built':'broken','evidence.json perf',`HIGH calls=${perf?.calls},tris=${perf?.triangles}; LOW calls=${perfMobile?.calls},tris=${perfMobile?.triangles}`,'SwiftShaderではなく実機GPUは未確認');
 add('R09',recTest?.ok?'built':'broken','evidence.json recTest',`record hooks log=${recTest?.log},seams=${recTest?.seams?.join('/')}`,'動画としての編集感は未確認');
 add('R10',audioDecode?.ok?'built':'broken','evidence.json audioDecode','ogg/m4a 28件をdecodeAudioData','音量バランスは人の耳では未確認');
 add('R11',notext?.ok?'built':'broken','evidence.json notext',`marks=${notext?.marks?.length},actions=${notext?.actions?.map(a=>a.name+':'+a.share.toFixed(3)).join(',')},result=${resultDiff.toFixed(3)}`,'アイコン造形の美感は未確認');
 add('R12',envApi?.ok?'built':'broken','evidence.json envApi','window.__env reset/legalActions/step/status','学習環境としての長期訓練は未確認');
 add('R13',states.every(pair)?'built':'broken','desktop/mobile JPEG','8状態×2サイズ・200KB以下・非空白・layout','構図の最終判断は未確認');
 add('R14',captures.every(c=>c.report.palette.share>=.8)?'built':'broken','evidence.json palette','canvas非UI画素のΔE12以内共有率を全状態で計測','写真としての色味は未確認');
 add('R15','未確認','qa/evidence/'+runId,'美的判断は機械検査できない','Journeyらしさ・Genshin級の仕上がりは人の目では未確認');
 const counts=rows.reduce((a,r)=>(a[r.verdict]=(a[r.verdict]||0)+1,a),{}),fail=rows.filter(r=>r.verdict==='broken'||r.verdict==='missing');
 let md=`# 検証ハーネス引き継ぎカード\n\nrunId: \`${runId}\`\n\n| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |\n|---|---|---|---|---|\n`;
 for(const r of rows)md+=`| ${r.id} | ${r.verdict} | ${r.evidence} | ${r.how} | ${r.guess} |\n`;
 md+=`\n## 集計\n\n- built: ${counts.built||0}\n- missing: ${counts.missing||0}\n- broken: ${counts.broken||0}\n- 未確認: ${counts['未確認']||0}\n\n## 性能\n\n- HIGH draw calls: ${perf?.calls??'不明'} / budget < 90\n- HIGH triangles: ${perf?.triangles??'不明'} / budget < 300k\n- LOW draw calls: ${perfMobile?.calls??'不明'} / budget < 60\n- LOW triangles: ${perfMobile?.triangles??'不明'} / budget < 150k\n\nまだ人は遊んでいません。\n`;
 await writeFile(path.join(gameDir,'qa','handoff.md'),md);
 console.log(`harness evidence: qa/evidence/${runId}`);console.log(`verdicts built=${counts.built||0} broken=${counts.broken||0} 未確認=${counts['未確認']||0}; perf high=${perf?.calls}/${perf?.triangles} low=${perfMobile?.calls}/${perfMobile?.triangles}`);
 if(fail.length){console.error('BROKEN/MISSING: '+fail.map(r=>r.id).join(', '));process.exit(3)}
}
main().catch(e=>{console.error('QA HARNESS FAILED:',e?.stack||e);process.exit(2)});
