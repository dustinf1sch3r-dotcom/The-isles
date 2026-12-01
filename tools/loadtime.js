// Load time: node tools/loadtime.js [runs]. Times a new game for each start in headless Chromium (1440x900):
// until the page's script is done, until the second frame is drawn, and until the test hook is seen.
// Headless Chromium draws WebGL in software, so the frame times run well above a laptop's.
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');const runs=+process.argv[2]||5;const prof=process.argv[3];
const T={'.html':'text/html','.js':'text/javascript','.png':'image/png','.json':'application/json'};
const s=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(root,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
(async()=>{await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}/`;const b=await chromium.launch();
for(const start of ['farm','fish','band']){const ts=[],js=[],fr=[];for(let i=0;i<runs;i++){const ctx=await b.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});const pg=await ctx.newPage();await pg.addInitScript(()=>{let v;Object.defineProperty(window,'__isles',{configurable:true,get(){return v},set(x){v=x;window.__readyAt=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>{window.__frameAt=performance.now()}))}})});
let cdp;if(prof&&i==0&&start=='farm'){cdp=await ctx.newCDPSession(pg);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:200});await cdp.send('Profiler.start');}
const t0=Date.now();await pg.goto(base+'?start='+start);await pg.waitForFunction(()=>window.__isles,null,{timeout:60000});await pg.waitForFunction(()=>window.__frameAt,null,{timeout:60000});const m=await pg.evaluate(()=>[window.__readyAt,window.__frameAt]);ts.push(Date.now()-t0);js.push(Math.round(m[0]));fr.push(Math.round(m[1]));
if(cdp){const {profile}=await cdp.send('Profiler.stop');fs.writeFileSync(prof,JSON.stringify(profile));}await ctx.close();}
const med=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];console.log(start,'wait-for-__isles',med(ts),'| script done',med(js),'| 2nd frame shown',med(fr));}
await b.close();s.close();})();
