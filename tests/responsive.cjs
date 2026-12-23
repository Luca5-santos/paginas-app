// Offline only. Serve the actual styles and scripts, with no account SDK or backend.
const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
const origin='https://fixture.invalid/';
const html=read('index.html').replace(/<script defer[^>]*><\/script>/g,'');
async function check(page,stage,w,h,android){
 await page.setViewportSize({width:w,height:h});
 const top=android?(h>w?32:0):0, side=android&&w>h?36:0, bottom=android?22:0;
 const issues=await page.evaluate(async({stage,w,h,top,side,bottom})=>{
  const root=document.documentElement,q=s=>document.querySelector(s),fail=[];
  for(const [key,value] of Object.entries({top,bottom,left:side,right:side}))root.style.setProperty('--ca-'+key,value+'px');
  scrollTo(0,0);
  await document.fonts.ready;
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const scope=q({login:'#readerGate',home:'#home',modal:'#sheet',shelf:'#estante'}[stage]);
  if(!scope.offsetWidth||innerWidth!==w||root.scrollWidth>w+1||document.body.scrollWidth>w+1||scope.scrollWidth>scope.clientWidth+1)
   fail.push(['width',innerWidth,root.scrollWidth,scope.scrollWidth,scope.clientWidth]);
  const app=stage==='home'||stage==='shelf';
  if(app){
   const header=q('.ep-top').getBoundingClientRect(),nav=q('.ep-masthead .nav').getBoundingClientRect();
   if(header.top<top-1||nav.top<top-1||nav.bottom>q('#readerApp>main').getBoundingClientRect().top+1||nav.bottom>=h)
    fail.push(['nav',header.top,nav.top,nav.bottom]);
  }
  if(stage==='modal'){
   const s=scope.getBoundingClientRect();
   if(s.top<top-1||s.bottom>h-bottom+1)fail.push(['modal',s.top,s.bottom]);
  }
  const els=[...scope.querySelectorAll('button,select,input,textarea,a')];
  if(app)els.push(...document.querySelectorAll('.ep-masthead button'));
  for(const el of els){
   const r=el.getBoundingClientRect();
   if(!r.width||!r.height||el.closest('[hidden]'))continue;
   if(r.left<side-1||r.right>w-side+1||el.matches('button')&&el.scrollWidth>el.clientWidth+2)
    fail.push([el.id||el.className,r.left,r.right,el.scrollWidth,el.clientWidth]);
   if(w<980&&el.matches('input:not([type=checkbox],[type=radio],[type=color],[type=range]),select,textarea')&&parseFloat(getComputedStyle(el).fontSize)<16)fail.push(['font',el.name]);
  }
  return fail;
 },{stage,w,h,top,side,bottom});
 assert.deepEqual(issues,[],JSON.stringify({stage,w,h,android,issues}));
}
(async()=>{
 const browser=await (process.env.EP_BROWSER==='webkit'?webkit:chromium).launch(process.env.EP_BROWSER==='webkit'?{}:{executablePath:process.env.EP_CHROMIUM});
 try{
 for(const android of [false,true]){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:android,hasTouch:android,serviceWorkers:'block',reducedMotion:'reduce'});
  if(android)await context.addInitScript(()=>window.Capacitor={getPlatform:()=>'android',isNativePlatform:()=>true,Plugins:{}});
  await context.route('**/*',r=>{
   const u=r.request().url(),f=u.slice(origin.length);
   if(!u.startsWith(origin))return r.abort();
   if(!f)return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(!/^[\w.-]+\.(js|css)$/.test(f)||/auth-config|account|social|recovery|sw\.js/.test(f))return r.abort();
   return r.fulfill({body:read(f),contentType:f.endsWith('js')?'application/javascript':'text/css'});
  });
  const p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));await p.goto(origin);
  assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('android')),android);
  const sweep=async stage=>{
   for(const [w,h] of [[320,568],[375,812],[390,844],[414,896],[430,932]]){
    await check(p,stage,w,h,android);await check(p,stage,h,w,android);
   }
   if(!android)await check(p,stage,1280,960,false);
   await check(p,stage,390,844,android);
   console.log(android?'Android mock':'web',stage,'OK');
  };
  await sweep('login');
  await p.evaluate(()=>{
   document.body.classList.add('reader-signed-in');
   document.querySelector('#readerApp').inert=false;
   storageScope='reader:fixture:';
   localStorage.setItem(storageScope+'entrepaginas_data',JSON.stringify({schema:10,books:[{id:7,title:'Livro de ensaio',pages:158,readPages:61,status:'lendo'}],log:[],shelves:[{id:'s1',name:'Minha prateleira',ids:[7]}]}));
   load();renderAll();showPage('home');
  });
  await sweep('home');
  await p.locator('#epContinue .ca-primary').click({timeout:3500});
  await sweep('modal');
  await p.locator('[name=q_pages]').focus();
  await p.evaluate(()=>{
   Object.defineProperty(visualViewport,'height',{configurable:true,value:410});
   visualViewport.dispatchEvent(new Event('resize'));
  });
  const box=await p.locator('#sheet').boundingBox();
  assert.ok(box.y>=0 && box.y+box.height<=411);
  const field=p.locator('[name=q_pages]');
  await field.evaluate(el=>el.scrollIntoView({block:'center'}));
  const input=await field.boundingBox();
  assert.ok(input.y>=box.y && input.y+input.height<=box.y+box.height+1);
  await p.keyboard.press('Tab');
  assert.ok(await p.evaluate(()=>!!document.activeElement.closest('#sheet')));
  await p.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))});
  await p.locator('#sheet .close').click();
  await p.locator('.nav [data-page=estante]').click();
  await p.locator('#ceThemes [data-theme="0"]').click();
  await sweep('shelf');
  assert.equal(await p.evaluate(()=>data.books[0].readPages),61);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
