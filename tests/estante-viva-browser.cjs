/* Real Chromium against repo-local HTML, synthetic sessions, no external traffic. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const src = path.resolve(__dirname, '../www');
const site = 'http://ep.test';
const DAY = '2026-12-22';
const mock = `window.supabase={createClient(){let cb;return {
 auth:{onAuthStateChange(fn){cb=fn;fn('INITIAL_SESSION',null)},async signInWithPassword({email}){return{data:{session:{user:{id:email.startsWith('a')?'A':'B',email}}}}},async signOut(){cb('SIGNED_OUT',null);return {error:null}}},
 from(){const result={data:null,error:{message:'Offline fixture'}};const q={then(resolve){resolve(result)}};for(const method of ['select','eq','insert','delete','limit','order','maybeSingle','single'])q[method]=()=>q;return q}
}}};`;
(async () => {
 const browser = await chromium.launch({ executablePath: process.env.EP_CHROMIUM || undefined, args:['--no-sandbox'] });
 try {
  for(const width of [320,390,1280]){
   const context=await browser.newContext({ viewport:{width,height:900}, serviceWorkers:'block', timezoneId:'America/Sao_Paulo',reducedMotion:width===320?'reduce':'no-preference' });
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.endsWith('/supabase.js'))return route.fulfill({contentType:'text/javascript',body:mock});
    if(url.hostname==='openlibrary.org'&&url.pathname==='/search.json'&&url.searchParams.get('q')==='Atlas Fixture')
     return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({docs:[{key:'/works/OL42W',title:'Atlas Fixture',author_name:['Autora de teste'],language:['por']}]})});
    if(url.origin!==site)return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{}'});
    const name=url.pathname.slice(1)||'index.html';
    if(!/^[a-zA-Z0-9_.-]+$/.test(name))return route.abort();
    const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json'}[path.extname(name)]||'application/octet-stream';
    try{await route.fulfill({contentType:mime,body:await fs.readFile(path.join(src,name))})}catch{await route.fulfill({status:404,body:''})}
   });
   const page=await context.newPage(),errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.clock.setFixedTime(new Date('2026-12-22T13:00:00Z'));
   await page.addInitScript(day=>{
    const seed=(id,title,p)=>{
      localStorage.setItem('reader:'+id+':entrepaginas_data',JSON.stringify({schema:10,
       books:[{id:1,title,pages:100,readPages:p,percent:p,status:'lendo',progressMode:'pages'}],
       shelves:[{id:'s'+id,name:'Prateleira '+id,kind:'misto',ids:[1,'d:🪴:123']}],
       daily:{type:'pages',amount:10},log:id==='A'?[{d:'2026-12-21',id:1,p:10,m:0,t:1}]:[]}));
    };
    seed('A','Livro sintético A',10);seed('B','Livro sintético B',0);
   },DAY);
   await page.goto(site);
   const signIn=async id=>{
    await page.locator('#readerEmail').fill(id+'@example.test');
    await page.locator('#readerPassword').fill('synthetic-test-only');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByRole('heading',{name:'Ritmo de leitura'}).waitFor();
   };
   await signIn('a');
   assert.match(await page.locator('#epContinue').innerText(),/Livro sintético A/);
   const dims=await page.evaluate(()=>({actual:document.documentElement.scrollWidth, width:innerWidth, nav:document.querySelector('.ep-masthead>.nav').getBoundingClientRect().top, main:document.querySelector('main').getBoundingClientRect().top}));
   assert.ok(dims.actual<=dims.width+1,JSON.stringify(dims));
   assert.ok(dims.nav<dims.main);
   assert.equal(await page.locator('[data-page=home]').getAttribute('aria-current'),'page');
   assert.equal(await page.locator('#epCalendarToggle').getAttribute('aria-expanded'),'false');
   await page.getByRole('button',{name:'Abrir calendário'}).click();
   await page.getByRole('button',{name:'Mês anterior'}).click();
   assert.match(await page.locator('#epMonth').textContent(),/novembro/);
   const collapse=page.getByRole('button',{name:'Recolher calendário'});
   await collapse.click();
   assert.equal(await page.locator('#epCalendarToggle').getAttribute('aria-expanded'),'false');
   assert.equal(await page.locator('#epGrid').isVisible(),false);
   assert.equal(await page.locator('#epCalendar').getByRole('button',{name:'Ajustar meta',exact:true}).isVisible(),true);
   assert.equal(await page.getByRole('button',{name:'Registrar um dia anterior'}).isVisible(),true);
   await page.locator('[data-page=leituras]').focus();
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('[data-page=leituras]').getAttribute('aria-current'),'page');
   await page.locator('[data-page=home]').focus();
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('#epCalendarToggle').getAttribute('aria-expanded'),'false');
   await page.getByRole('button',{name:'Abrir calendário'}).click();
   assert.match(await page.locator('#epMonth').textContent(),/novembro/);
   await page.getByRole('button',{name:'Próximo mês'}).click();
   assert.match(await page.locator('#epMonth').textContent(),/dezembro/);
   if(width===1280){
    await page.clock.setFixedTime(new Date('2026-12-22T23:00:00Z'));
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      EPclock();
    });
    assert.equal(await page.locator('.ep-animate-risk').count(),0);
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:false});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForSelector('.ep-animate-risk');
    assert.match(await page.locator('#epSignal').textContent(),/Dá tempo/);
    await page.waitForSelector('.ep-animate-risk',{state:'detached'});
    await page.evaluate(()=>{EPclock(true);document.dispatchEvent(new Event('visibilitychange'))});
    assert.equal(await page.locator('.ep-animate-risk').count(),0);
    await page.locator('[data-page=leituras]').click();
    await page.clock.setFixedTime(new Date('2026-12-23T03:02:00Z'));
    await page.evaluate(()=>EPclock());
    assert.equal(await page.locator('.ep-animate-lost').count(),0);
    await page.locator('[data-page=home]').click();
    await page.waitForSelector('.ep-animate-lost');
    assert.match(await page.locator('#epSignal').textContent(),/anterior terminou/);
    await page.waitForSelector('.ep-animate-lost',{state:'detached'});
    await page.locator('[data-page=leituras]').click();
    await page.locator('[data-page=home]').click();
    assert.equal(await page.locator('.ep-animate-lost').count(),0);
    await page.clock.setFixedTime(new Date('2026-12-22T13:00:00Z'));
    await page.evaluate(()=>EPclock());
   }
   await page.locator('.ep-continue').getByRole('button',{name:'Registrar leitura'}).click();
   await page.locator('#progForm').getByRole('button',{name:'Registrar',exact:true}).click();
   assert.equal(await page.locator('#progForm').isVisible(),true);
   const snapshot=()=>page.evaluate(()=>JSON.stringify({book:data.books[0],log:data.log,xp:data.xp,goalDays:data.goalDays,badges:data.badges,best:data.bestStreak,stored:appStorage.getItem(KEY)}));
   const beforeQuota=await snapshot();
   await page.evaluate(()=>{
    window.fixtureStorageSet=appStorage.setItem;
    appStorage.setItem=()=>{throw new DOMException('Fixture quota denied','QuotaExceededError')};
   });
   await page.locator('#progForm [name=q_pages]').fill('100');
   await page.locator('#progForm').getByRole('button',{name:'Registrar',exact:true}).click();
   await page.getByRole('status').filter({hasText:'Não foi possível salvar no aparelho'}).waitFor();
   assert.equal(await page.locator('#progForm [name=q_pages]').inputValue(),'100');
   assert.equal(await snapshot(),beforeQuota);
   assert.equal(await page.locator('.ep-animate-registered').count(),0);
   await page.evaluate(()=>{appStorage.setItem=window.fixtureStorageSet;delete window.fixtureStorageSet});
   await page.locator('#progForm [name=q_pages]').fill('16');
   await page.locator('#progForm').getByRole('button',{name:'Registrar',exact:true}).click();
   await page.locator('#toast').filter({hasText:'+6 páginas registradas'}).waitFor();
   assert.equal(await page.locator('#epGrid .ep-read[aria-current=date]').count(),1);
   if(width===320)assert.equal(await page.locator('#toast').evaluate(el=>el.getAnimations().length),0);
   await page.locator('.ep-continue').getByRole('button',{name:'Registrar leitura'}).click();
   await page.locator('#progForm [name=q_pages]').fill('21');
   await page.locator('#progForm').getByRole('button',{name:'Registrar',exact:true}).click();
   await page.waitForSelector('#epGrid .ep-goal[aria-current=date]');
   assert.equal(await page.locator('#epGrid li[aria-current=date]').count(),1);
   await page.waitForFunction(()=>!modalOpen&&!histPushed);
   await page.getByRole('button',{name:'Recolher calendário'}).click();
   await page.locator('#epCalendar').getByRole('button',{name:'Registrar um dia anterior'}).click();
   assert.equal(await page.locator('#progForm [name=q_date]').inputValue(),'2026-12-21');
   assert.equal(await page.locator('#q_position').isVisible(),false);
   const beforeRetro=await page.evaluate(()=>({position:byId(1).readPages,count:data.log.filter(x=>x.d==='2026-12-21').length}));
   await page.locator('#progForm [name=q_sessionPages]').fill('3');
   await page.locator('#progForm').getByRole('button',{name:'Registrar',exact:true}).click();
   await page.waitForFunction(()=>!modalOpen&&!histPushed);
   await page.locator('#toast').filter({hasText:'Leitura registrada em'}).waitFor();
   assert.equal(await page.locator('#epCalendarToggle').getAttribute('aria-expanded'),'false');
   assert.equal(await page.evaluate(()=>byId(1).readPages),beforeRetro.position);
   assert.equal(await page.evaluate(()=>data.log.filter(x=>x.d==='2026-12-21').length),beforeRetro.count+1);
   await page.getByRole('button',{name:'Abrir calendário'}).click();
   await page.locator('[data-page=perfil]').click();
   if(width===320)assert.equal(await page.evaluate(()=>Boolean(epPageMotion)),false);
   else assert.equal(await page.evaluate(()=>epPageMotion?.effect.getTiming().duration),160);
   await page.getByRole('button',{name:'Personalizar cantinho'}).click();
   await page.getByRole('button',{name:'Sálvia'}).click();
   assert.equal(await page.locator('#wallForm [name=pattern]').inputValue(),'ripado');
   assert.equal(await page.locator('#wallForm [name=wall]').inputValue(),'#dce5d0');
   await page.locator('#wallForm [name=wall]').fill('#d9b377');
   await page.locator('#wallForm button[type=submit], #wallForm button:not([type])').last().click();
   await page.waitForFunction(()=>!modalOpen&&!histPushed&&getComputedStyle(document.querySelector('#profileShelf')).backgroundColor==='rgb(217, 179, 119)');
   if(process.env.EP_SCREENSHOTS&&width!==320)await page.screenshot({path:path.join(process.env.EP_SCREENSHOTS,'Estante-Viva-Integrada-'+width+'.png'),fullPage:false});
   assert.ok(await page.locator('#profileName').isVisible());
   assert.ok(await page.locator('#readerAccount').isVisible());
   if(width<980)assert.ok(await page.locator('#readerAccount').evaluate(e=>e.getBoundingClientRect().height)>=44);
   assert.equal(await page.locator('#profileShelf').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(217, 179, 119)');
   const profileStyle=page.locator('#perfil').getByRole('button',{name:'Personalizar cantinho'});
   await profileStyle.focus();
   await page.keyboard.press('Enter');
   await page.getByRole('button',{name:'Argila',exact:true}).click();
   await page.locator('#wallForm button:not([type])').last().click();
   await page.waitForFunction(()=>!modalOpen&&!histPushed);
   assert.equal(await page.locator('#perfil').evaluate(e=>e.classList.contains('active')),true);
   assert.equal(await page.locator('#profileShelf').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(234, 208, 186)');
   assert.ok(await profileStyle.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
   await page.locator('[data-page=estante]').click();
   const shelfState=()=>page.evaluate(()=>{
    const stored=JSON.parse(appStorage.getItem(KEY));
    const state=d=>({wall:d.shelfStyle.wall,frame:d.shelfStyle.frame,
     shelves:d.shelves.map(s=>({id:s.id,ids:s.ids,tex:s.tex,barMode:s.barMode}))});
    return {memory:state(data),disk:state(stored)};
   });
   const baseline=await shelfState();
   assert.deepEqual(baseline.memory.shelves[0].ids,[1,'d:🪴:123']);
   const bosque=page.locator('#ceThemes').getByRole('button',{name:'Bosque',exact:true});
   await bosque.focus();
   await page.keyboard.press('Enter');
   assert.equal(await page.locator('#ceBadge').isVisible(),true);
   assert.equal(await page.locator('#shelfWall').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(211, 221, 201)');
   assert.equal(await page.locator('#profileShelf').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(234, 208, 186)');
   assert.deepEqual(await shelfState(),baseline);
   await page.locator('#ceCancel').click();
   assert.equal(await page.locator('#ceBadge').isVisible(),false);
   assert.deepEqual(await shelfState(),baseline);
   await bosque.click();
   await page.evaluate(()=>{
    window.fixtureStorageSet=appStorage.setItem;
    appStorage.setItem=()=>{throw new DOMException('Fixture quota denied','QuotaExceededError')};
   });
   await page.locator('#ceApply').click();
   assert.deepEqual(await shelfState(),baseline);
   assert.equal(await page.locator('#ceApply').isEnabled(),true);
   await page.evaluate(()=>{appStorage.setItem=window.fixtureStorageSet;delete window.fixtureStorageSet});
   await page.locator('#ceApply').click();
   const applied=await shelfState();
   assert.deepEqual(applied.disk,applied.memory);
   assert.equal(applied.disk.wall,'#d3ddc9');
   assert.deepEqual(applied.disk.shelves[0].ids,baseline.memory.shelves[0].ids);
   assert.equal(await page.locator('#profileShelf').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(211, 221, 201)');
   await page.locator('#ceUndo').click();
   assert.deepEqual(await shelfState(),baseline);
   await bosque.click();
   await page.locator('[data-page=home]').click();
   await page.locator('[data-page=perfil]').click();
   assert.equal(await page.locator('#profileShelf').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(234, 208, 186)');

   assert.equal(await page.getByText(/Nome, avatar e @usuário ainda podem aparecer na busca/).isVisible(),true);
   await page.getByRole('button',{name:'Personalizar, notificações, alertas e dados'}).click();
   assert.equal(await page.getByText(/A limpeza local, quando disponível, só afeta dados sem conta/).isVisible(),true);
   assert.equal(await page.getByRole('button',{name:'Limpar dados locais'}).count(),0);
   const saved=await page.evaluate(()=>localStorage.getItem('reader:A:entrepaginas_data'));
   await page.locator('#readerSignOut').click();
   await signIn('b');
   await page.locator('[data-page=estante]').click();
   assert.equal(await page.locator('#ceApply').isDisabled(),true);
   assert.equal(await page.locator('#ceUndo').isDisabled(),true);
   await page.locator('[data-page=home]').click();
   await page.getByRole('button',{name:'Buscar livros'}).click();
   await page.locator('#searchInput').fill('Atlas Fixture');
   await page.locator('#searchInput').press('Enter');
   await page.locator('#searchResults').getByText('Atlas Fixture',{exact:true}).waitFor();
   await page.locator('[data-page=home]').click();
   assert.doesNotMatch(await page.locator('#epContinue').innerText(),/Livro sintético A/);
   assert.match(await page.locator('#epContinue').innerText(),/Livro sintético B/);
   assert.equal(await page.locator('#epGrid .ep-goal[aria-current=date]').count(),0);
   assert.equal(await page.evaluate(()=>localStorage.getItem('reader:A:entrepaginas_data')),saved);
   assert.deepEqual(errors,[]);
   console.log(width+'px: login sintético, menu, calendário, registro, personalização e troca de conta OK');
   await context.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
