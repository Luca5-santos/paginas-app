import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../www/index.html',import.meta.url),'utf8');
const between=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)+start.length));
const sources=between('function logReading(','const LEVELS=')+
 between('function applyProgress(','function reread(')+
 between('function validReadingDay(','function openProgress(');
const baseBook={id:7,pages:200,readPages:88,percent:44,progressMode:'pages',status:'lendo',reads:[]};
const input={mode:'pages',readPages:35,percent:0,minutes:0,sessionPages:0,date:'2026-12-21'};
const fmtDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function fixture({persistOk=true,goal='pages',book={},reduced=false,today='2026-12-22',minDay='2026-12-15',snapshot}={}){
 const data=snapshot??{books:[{...structuredClone(baseBook),...book}],log:[],goalDays:{},badges:{},xp:0,bestStreak:0,cache:{},alerts:{badges:false}};
 const events={animations:0,toasts:[],calendar:0,writes:0};const el={animate(){events.animations++}};
 const context={data,structuredClone,fmtDate,today:()=>today,minDay:()=>minDay,
   matchMedia(){throw new Error('use window');},
   readingCalendar:{localDay(day){const [year,month,n]=day.split('-').map(Number);return new Date(year,month-1,n,12);}},
   uid:()=>10,pctOf:b=>b.percent,checkBadges:()=>[],
   persist(){events.writes++;if(!persistOk){context.data.cache={lost:true};return false;}return true;},
   goalMet:d=>data.log.filter(r=>r.d===d).reduce((n,r)=>n+(goal==='pages'?r.p:r.m),0)>=10,
   toast(text){events.toasts.push(text)},$(){return el;},window:{matchMedia:()=>({matches:reduced})},
   EPrenderCalendar(){events.calendar++},epDayLabel:{format:fmtDate},epReadingDate:null,epMonthAnchor:null};
 vm.runInNewContext(sources,context);
 return {context,data,events,run(r={},id='synthetic-event-1'){return context.commitQuickReading(data.books[0],{...input,...r},id);}};
}
test('Earlier session explicitly records quantity without lowering or completing current progress',()=>{
 const f=fixture();
 const r=f.run({sessionPages:12});
 assert.equal(r.saved,true);assert.equal(r.finished,false);
 assert.equal(f.data.books[0].readPages,88);assert.equal(f.data.books[0].percent,44);
 assert.equal(f.data.log[0].d,'2026-12-21');assert.equal(f.data.log[0].p,12);
 assert.equal(f.data.goalDays['2026-12-21'],1);assert.equal(f.data.xp,42);
});
test('Earlier session can count minutes without inferring pages; a lower page alone is insufficient',()=>{
 const f=fixture({goal:'minutes'});
 assert.match(f.run().error,/Informe quantas páginas/);assert.equal(f.events.writes,0);
 assert.equal(f.run({minutes:20}).saved,true);assert.equal(f.data.log[0].p,0);assert.equal(f.data.log[0].m,20);
 assert.equal(f.data.books[0].readPages,88);assert.equal(f.data.goalDays['2026-12-21'],1);assert.equal(f.data.xp,30);
});
test('Invalid, missing, future and out-of-window days never fall back to today',()=>{
 const f=fixture({today:'2026-03-03',minDay:'2026-02-24'});
 for(const date of ['', '2026-02-30','2026-03-04','2026-02-23','2026-3-02'])assert.match(f.run({date,minutes:20}).error,/data válida/);
 assert.equal(f.data.log.length,0);assert.equal(f.events.writes,0);
});
test('Repeated form and same event from a second copy cannot add XP or goal day twice',()=>{
 const f=fixture();
 f.run({sessionPages:12},'one');f.run({sessionPages:12},'one');
 assert.equal(f.data.log.length,1);assert.equal(f.data.xp,42);
 const peer=fixture({snapshot:JSON.parse(JSON.stringify(f.data))});
 peer.run({sessionPages:12},'one');
 assert.equal(peer.data.log.length,1);assert.equal(peer.data.xp,42);
 peer.run({sessionPages:10},'another-explicit-session');
 assert.equal(peer.data.log.length,2);assert.equal(peer.data.xp,62);assert.equal(Object.keys(peer.data.goalDays).length,1);
});
test('Failed persistence rolls back progress, XP, log, goal and cache',()=>{
 const f=fixture({persistOk:false});const before=JSON.stringify(f.data);
 assert.equal(f.run({sessionPages:10}).saved,undefined);
 assert.equal(JSON.stringify(f.data),before);assert.equal(f.events.animations,0);
});
test('Current position can advance or finish, unknown percentage does not fabricate pages',()=>{
 const f=fixture();assert.equal(f.run({date:'2026-12-22',readPages:200}).finished,true);
 assert.equal(f.data.log[0].p,112);assert.equal(f.data.books[0].finishedAt,'2026-12-22');
 const g=fixture({book:{pages:0,readPages:0,percent:20,progressMode:'percent'}});
 assert.match(g.run({date:'2026-12-22',mode:'percent',percent:30}).error,/minutos/);
 assert.equal(g.run({date:'2026-12-22',mode:'percent',percent:30,minutes:15}).saved,true);
 assert.equal(g.data.log[0].p,0);assert.equal(g.data.books[0].percent,30);
});
test('Success gives immediate date-specific feedback and one animation; reduced motion keeps text',()=>{
 for(const reduced of [false,true]){
  const f=fixture({reduced}),r=f.run({sessionPages:10});
  f.context.showQuickReadingFeedback(r);
  assert.equal(f.events.calendar,1);assert.equal(f.context.epReadingDate,'2026-12-21');
  assert.equal(fmtDate(f.context.epMonthAnchor),'2026-12-21');
  assert.equal(f.events.toasts.length,1);assert.match(f.events.toasts[0],/2026-12-21/);
  assert.equal(f.events.animations,reduced?0:1);
 }
});
