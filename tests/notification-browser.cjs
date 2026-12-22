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
  for(const width of [390,1280]){
   const context=await browser.newContext({ viewport:{width,height:900}, serviceWorkers:'block', timezoneId:'America/Sao_Paulo',reducedMotion:width===320?'reduce':'no-preference' });
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.endsWith('/supabase.js'))return route.fulfill({contentType:'text/javascript',body:mock});
    if(url.origin!==site)return route.fulfill({status:200,contentType:'application/json',body:'{}'});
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
       shelves:[{id:'s'+id,name:'Prateleira '+id,kind:'misto',ids:[1]}],
       daily:{type:'pages',amount:10},log:id==='A'?[{d:'2026-12-21',id:1,p:10,m:0,t:1}]:[]}));
    };
    seed('A','Livro sintético A',10);seed('B','Livro sintético B',0);
   },DAY);
   await page.addInitScript(native=>{
     const calls=window.noticeFixture={display:'denied', requests:0, schedule:0, test:0,cancel:[], pending:[{id:1000},{id:777}], fail:false};
     class FakeNotification{
       static get permission(){return calls.display}
       static async requestPermission(){calls.requests++;calls.display='granted';return calls.display}
       constructor(){if(calls.fail)throw Error('fixture reject');calls.test++}
     }
     window.Notification=FakeNotification;
     if(native)window.Capacitor={
      getPlatform:()=> 'android',isNativePlatform:()=>true,
      Plugins:{LocalNotifications:{
       checkPermissions:async()=>({display:calls.display}),areEnabled:async()=>({value:calls.display==='granted'}),
       requestPermissions:async()=>{calls.requests++;calls.display='granted';return {display:calls.display}},
       getPending:async()=>({notifications:calls.pending.slice()}),
       cancel:async({notifications})=>{for(const {id} of notifications){calls.cancel.push(id);calls.pending=calls.pending.filter(p=>p.id!==id)}},
       schedule:async({notifications})=>{
        if(calls.fail)throw Error('fixture reject');
        calls.schedule++;calls.pending=notifications.map(x=>({id:x.id})).concat(calls.pending.filter(p=>!notifications.some(x=>x.id===p.id)));
        calls.test+=notifications.filter(x=>x.id===990).length;
        return {notifications:notifications.map(x=>({id:x.id}))};
       }
      }}
     };
   },width===390);
   await page.goto(site);
   const signIn=async id=>{
    await page.locator('#readerEmail').fill(id+'@example.test');
    await page.locator('#readerPassword').fill('synthetic-test-only');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByRole('heading',{name:'Ofensivas de leitura'}).waitFor();
   };
   await signIn('a');
   await page.locator('[data-page=perfil]').click();
   await page.getByRole('button',{name:'Personalizar, notificações, alertas e dados'}).click();
   const pref=page.getByRole('checkbox',{name:'Lembrete diário de leitura',exact:true});
   const permission=page.locator('#notificationPermissionStatus');
   await page.waitForFunction(()=>document.querySelector('#notificationPermissionStatus').textContent.includes('negada'));
   await page.locator('label.switch:has(#notificationPreference)').click();
   assert.equal(await pref.isChecked(),true);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('reader:A:entrepaginas_data')).notif.on),true);
   await page.getByRole('button',{name:'Enviar notificação de teste'}).click();
   await page.waitForFunction(()=>document.querySelector('#notificationTestStatus').textContent.includes('negada'));
   assert.equal(await page.evaluate(()=>noticeFixture.requests),0);
   assert.equal(await page.evaluate(()=>noticeFixture.test),0);
   if(width===390){
    await page.waitForFunction(()=>noticeFixture.cancel.includes(1000));
    assert.equal(await page.evaluate(()=>noticeFixture.cancel.includes(777)),false);
    assert.equal(await page.evaluate(()=>noticeFixture.schedule),0);
   }
   await page.evaluate(()=>{noticeFixture.display=window.Capacitor?'prompt':'default';document.dispatchEvent(new Event('visibilitychange'))});
   await page.waitForFunction(()=>document.querySelector('#notificationPermissionStatus').textContent.includes('ainda não concedida'));
   await page.getByRole('button',{name:'Permitir notificações'}).click();
   await page.waitForFunction(()=>document.querySelector('#notificationPermissionStatus').textContent.includes('aparelho permite solicitar'));
   assert.equal(await page.evaluate(()=>noticeFixture.requests),1);
   await page.evaluate(()=>{noticeFixture.fail=true});
   await page.getByRole('button',{name:'Enviar notificação de teste'}).click();
   await page.waitForFunction(()=>document.querySelector('#notificationTestStatus').textContent.includes('não aceitou'));
   assert.equal(await page.evaluate(()=>noticeFixture.test),0);
   await page.evaluate(()=>{noticeFixture.fail=false});
   await page.getByRole('button',{name:'Enviar notificação de teste'}).click();
   await page.waitForFunction(()=>document.querySelector('#notificationTestStatus').textContent.startsWith('Teste solicitado'));
   assert.equal(await page.evaluate(()=>noticeFixture.test),1);
   if(width===390){
    await page.waitForFunction(()=>document.querySelector('#notificationScheduleStatus').textContent.includes('não confirma a entrega'));
    assert.equal(await page.evaluate(()=>noticeFixture.pending.some(x=>x.id===777)),true);
   }
   await page.clock.setFixedTime(new Date('2026-12-22T23:00:00Z'));
   if(width===390){
    const priorSchedule=await page.evaluate(()=>noticeFixture.schedule);
    await page.evaluate(()=>{
     data.notif.time='23:30';data.notif.repeat=60;data.notif.days=[false,false,true,false,false,false,false];
     data.frozen[today()]=1;data.alerts.streak=true;syncNative();
    });
    await page.waitForFunction(seq=>noticeFixture.schedule>seq&&noticeFixture.pending.some(x=>x.id===1000)&&noticeFixture.pending.some(x=>x.id===1070),priorSchedule);
    assert.equal(await page.evaluate(()=>noticeFixture.pending.some(x=>x.id===900||x.id===1001||x.id===1071)),false);
   }else{
    const before=await page.evaluate(()=>noticeFixture.test);
    await page.evaluate(async()=>{data.notif.on=false;data.alerts.streak=true;data.frozen[today()]=1;await reminderTick();data.notif.on=true});
    assert.equal(await page.evaluate(()=>noticeFixture.test),before);
   }
   const beforeRevoke=await page.evaluate(()=>noticeFixture.schedule);
   await page.evaluate(()=>{noticeFixture.display='denied';document.dispatchEvent(new Event('visibilitychange'))});
   await page.waitForFunction(()=>document.querySelector('#notificationPermissionStatus').textContent.includes('negada'));
   assert.equal(await pref.isChecked(),true);
   if(width===390){
    await page.waitForFunction(()=>!noticeFixture.pending.some(x=>x.id===990||x.id===900||x.id>=1000&&x.id<1140));
    assert.equal(await page.evaluate(()=>noticeFixture.schedule),beforeRevoke);
    assert.equal(await page.evaluate(()=>noticeFixture.pending.some(x=>x.id===777)),true);
   }
   await page.evaluate(()=>{
    if(window.Capacitor){noticeFixture.plugin=window.Capacitor.Plugins.LocalNotifications;delete window.Capacitor.Plugins.LocalNotifications;}
    else Object.defineProperty(window,'Notification',{configurable:true,writable:true,value:undefined});
    document.dispatchEvent(new Event('visibilitychange'));
   });
   await page.waitForFunction(()=>document.querySelector('#notificationPermissionStatus').textContent.includes('indisponível'));
   await page.getByRole('button',{name:'Enviar notificação de teste'}).click();
   await page.waitForFunction(()=>document.querySelector('#notificationTestStatus').textContent.includes('indisponível'));
   assert.equal(await pref.isChecked(),true);
   if(width===390){
    await page.evaluate(()=>{window.Capacitor.Plugins.LocalNotifications=noticeFixture.plugin;noticeFixture.display='granted';document.dispatchEvent(new Event('visibilitychange'));});
    await page.waitForFunction(()=>noticeFixture.pending.some(x=>x.id===1000));
    await page.locator('[data-page=perfil]').click();
    await page.locator('#readerAccount').click();
    await page.locator('#syncExit').click();
    await page.getByRole('button',{name:'Entrar',exact:true}).waitFor();
    await page.waitForFunction(()=>!noticeFixture.pending.some(x=>x.id===1000));
    assert.equal(await page.evaluate(()=>noticeFixture.pending.some(x=>x.id===777)),true);
   }
   assert.deepEqual(errors,[]);
   console.log((width===390?'Android simulado':'Web simulada')+': preferência independente, permissão, falha/sucesso do teste e sem falso envio');
   await context.close();
  }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
