/* Real SW upgrade + rollback on a disposable origin with synthetic storage.
 * Use EP_BASE_WWW for a checkout of the previous release's www directory. The service
 * exposes no live Auth settings, external SDK or backend. */
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {chromium}=require('playwright');
const old=process.env.EP_BASE_WWW, next=path.join(__dirname,'../www');
assert(old&&fs.existsSync(path.join(old,'sw.js')),'EP_BASE_WWW is required');
let folder=old;
const server=http.createServer((request,response)=>{
 const name=new URL(request.url,'http://localhost').pathname.slice(1)||'index.html';
 if(!/^[\w.-]+$/.test(name)||!fs.existsSync(path.join(folder,name))){response.writeHead(404);return response.end()}
 const type={html:'text/html;charset=utf-8',js:'text/javascript',css:'text/css',png:'image/png',json:'application/json'}[name.split('.').pop()];
 response.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';img-src 'self' data:;connect-src 'self'"});
 if(['auth-config.js','account.js'].includes(name))return response.end('/* offline */');
 const source=fs.readFileSync(path.join(folder,name));
 response.end(name==='index.html'?source.toString().replace(/<script defer src="https:[^>]*><\/script>/g,''):source);
});
(async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.EP_CHROMIUM});
  const context=await browser.newContext({serviceWorkers:'allow'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const key='reader:fixture:entrepaginas_data';
  let seed=JSON.stringify({schema:10,books:[{id:7,title:'Teste A',readPages:20}],log:[{id:7,d:'2026-12-19',p:20}],shelves:[{id:'s1',ids:[7,'d:🪴:1']}],shelfStyle:{wall:'#d3ddc9',ceModel:'floating',ceTexture:'natural'}});
  await page.goto(origin);
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,seed]);
  let previous;
  for(const version of [old,next,old]){
   folder=version;
   const cache=fs.readFileSync(path.join(folder,'sw.js'),'utf8').match(/const CACHE='([^']+)'/)[1];
   await page.evaluate(async changed=>{
    const r=await navigator.serviceWorker.ready;
    if(changed){
      const takeover=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(),{once:true}));
      await r.update(); await takeover;
    }
   }, !!previous);
   previous=cache;
   await page.waitForFunction(async id=>!!navigator.serviceWorker.controller&&(await caches.keys()).join()===id,cache,{timeout:15000});
   await page.waitForFunction(async()=>navigator.serviceWorker.controller?.state==='activated');
   await context.setOffline(true);
   const result=await page.reload({waitUntil:'domcontentloaded'});
   assert(result.ok());
   assert.equal(await page.locator('#epCalendarTitle').textContent(),fs.readFileSync(path.join(version,'index.html'),'utf8').match(/id="epCalendarTitle"[^>]*>([^<]+)/)[1]);
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),seed);
   // Load through the actual schema normalizer, then exercise persistence.
   const stored=await page.evaluate(k=>{
    storageScope='reader:fixture:';load();renderAll();persist();
    const snapshot=JSON.parse(localStorage.getItem(k));storageScope='';return snapshot;
   },key);
   assert.deepEqual(stored.log,JSON.parse(seed).log);
   assert.deepEqual(stored.shelves[0].ids,[7,'d:🪴:1']);
   assert.equal(stored.books[0].readPages,20);
   assert.equal(stored.shelfStyle.ceModel,'floating');
   assert.equal(stored.shelfStyle.ceTexture,'natural');
   seed=await page.evaluate(k=>localStorage.getItem(k),key);
   console.log(cache,'offline OK, reader state OK');
   await context.setOffline(false);
  }
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

