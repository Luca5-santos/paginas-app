/* Visual regression for a self-contained, offline Caderno fixture.
 * EP_FIXTURE is the isolated HTML generated from this branch, never a site. */
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {pathToFileURL}=require('node:url');
const fixture=process.env.EP_FIXTURE;
assert(fixture&&fs.existsSync(fixture),'Set EP_FIXTURE to the offline HTML');
(async()=>{
 const engine=process.env.EP_BROWSER||'chromium';
 const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='webkit'?{}:{executablePath:process.env.EP_CHROMIUM});
 try{
 for(const [width,ios] of [[390,false],[1280,false],[320,false],[390,true]]){
  const ctx=await browser.newContext({...(ios?{userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15"}:{}),viewport:{width,height:width===1280?960:844},serviceWorkers:'block',offline:true,reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(fixture).href);
  await page.locator('.ca-current').waitFor({timeout:4500}).catch(()=>assert.fail(JSON.stringify(errors)));
  for(const section of ['home','estante']){
   if(section==='estante'){
    await page.locator('[data-page="estante"]').click();
    await page.locator('#ceThemes [data-theme="0"]').click();
    await page.evaluate(()=>{scrollTo(0,0);document.querySelector('#readerApp>main').scrollTop=0});
   }
   const report=await page.evaluate(()=>{
    const out=[],clip=[],overlap=[];
    const areas=[...document.querySelectorAll('.ca-grid>section,.ce-layout>*,.ep-masthead .nav button,#caWeek time b')].filter(n=>n.offsetWidth);
    for(const n of document.querySelectorAll('.page.active button,.page.active a,.page.active select,.ep-masthead button,.ca-grid>*,.ce-layout>*')){
      const r=n.getBoundingClientRect();if(!r.width||!r.height)continue;
      const label=n.id||n.innerText.slice(0,22)||n.className;
      if(r.left< -1||r.right>innerWidth+1)out.push(label);
      if(n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+3)clip.push(label);
    }
    areas.forEach((n,i)=>areas.slice(i+1).forEach(m=>{
      if(n.contains(m)||m.contains(n))return;
      // In an independently scrolling pane, only the visible scissor rectangle
      // can intersect the fixed navigation. Test the pane itself separately.
      const main=document.querySelector('#readerApp>main');
      if(getComputedStyle(main).overflowY==='auto'&&Boolean(n.closest('nav'))!==Boolean(m.closest('nav'))){
        if(main.getBoundingClientRect().bottom>document.querySelector('.ep-masthead>.nav').getBoundingClientRect().top+1)overlap.push('nav/main');
        return;
      }
      const a=n.getBoundingClientRect(),b=m.getBoundingClientRect();
      if(Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1)overlap.push([n.className,m.className]);
    }));
    return {scroll:document.documentElement.scrollWidth-innerWidth,out,clip,overlap};
   });
   console.log(width,ios?'iOS layout':'web',section,JSON.stringify(report));
   if(ios)assert.equal(await page.locator('.ep-masthead>.nav').evaluate(n=>getComputedStyle(n).position),'fixed');
   if(process.env.EP_SCREENSHOTS)await page.screenshot({path:'EP-A-'+section+'-'+(ios?'ios-390':width)+'.png',fullPage:true,animations:'disabled'});
   if(report.scroll>0||report.out.length||report.clip.length||report.overlap.length)process.exitCode=1;
   if(ios){
    const last=page.locator(section==='home'?'#caExtras summary':'#ceApply');
    await last.focus();
    await last.scrollIntoViewIfNeeded();
    const bottom=await last.evaluate(n=>n.getBoundingClientRect().bottom);
    assert(bottom<=await page.locator('.ep-masthead>.nav').evaluate(n=>n.getBoundingClientRect().top));
   }
   if(section==='home'){
    await page.evaluate(()=>setFs(1.4));
    assert(await page.locator('#caFilters').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await page.evaluate(()=>setFs(1.1));
   }
  }
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

