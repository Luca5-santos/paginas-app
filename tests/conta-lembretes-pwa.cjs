/* Real service worker/cache activation. No network beyond this local fixture. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {once}=require('node:events');
const {chromium}=require('playwright');
const files=path.resolve(__dirname,'../www');
const nextCache='paginas-20261222-caderno-a-v1';
const previousCache='paginas-20261222-estante-feedback-v3';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'};
(async()=>{
 const service=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  if(pathname==='/qa-cache-bootstrap.html'){res.writeHead(200,{'content-type':'text/html'});return res.end('<!doctype html><title>QA cache</title>')}
  const name=pathname.slice(1)||'index.html';
  if(!/^[a-zA-Z0-9_.-]+$/.test(name)){res.writeHead(404);return res.end()}
  try{
   const body=await fs.readFile(path.join(files,name));
   res.writeHead(200,{'content-type':types[path.extname(name)]||'application/octet-stream','cache-control':'no-store'});
   res.end(body);
  }catch(_){res.writeHead(404);res.end()}
 });
 service.listen(0,'127.0.0.1');await once(service,'listening');
 const origin='http://127.0.0.1:'+service.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.EP_CHROMIUM||undefined,args:['--no-sandbox']});
  const context=await browser.newContext({serviceWorkers:'allow'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();
  await page.goto(origin+'/qa-cache-bootstrap.html');
  await page.evaluate(async cacheName=>{
   const old=await caches.open(cacheName);
   await old.put('/obsolete-fixture',new Response('old'));
  },previousCache);
  await page.goto(origin+'/');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const observed=await page.evaluate(async name=>{
   const active=await caches.open(name);
   return {keys:await caches.keys(),paths:(await active.keys()).map(x=>new URL(x.url).pathname)};
  },nextCache);
  assert.ok(observed.keys.includes(nextCache));
  assert.ok(!observed.keys.includes(previousCache));
  for(const required of ['/','/index.html','/estante-viva.css','/caderno.css','/caderno-estante.css','/caderno.js','/caderno-estante.js','/social.js','/reading-calendar.js','/notification-delivery.js','/catalog-search.js','/account.js','/recovery.js','/auth-config.js'])assert.ok(observed.paths.includes(required),required);
  assert.ok(!observed.paths.includes('/redefinir-senha.html'));
  await context.setOffline(true);
  const result=await page.reload({waitUntil:'domcontentloaded'});
  assert.ok(result?.ok());
  assert.equal(await page.locator('#epContinue').count(),1);
  assert.equal(await page.locator('#epCalendarTitle').textContent(),'Ritmo de leitura');
  assert.equal(await page.locator('#readerApp').evaluate(x=>x.inert),true);
  assert.equal(await page.locator('#readerRecoveryOpen').isDisabled(),true);
  assert.equal(await page.locator('.ca-grid').evaluate(x=>getComputedStyle(x).display),'grid');
  assert.equal(await page.evaluate(()=>fetch('/catalog-search.js').then(r=>r.ok).catch(()=>false)),true);
  assert.equal(await page.evaluate(()=>fetch('/redefinir-senha.html').then(r=>r.ok).catch(()=>false)),false);
  console.log('PWA: cache legado limpo, assets novos e gate anônimo funcionam sem rede; recuperação não armazenada.');
 }finally{if(browser)await browser.close();service.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
