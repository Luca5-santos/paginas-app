import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../www/index.html',import.meta.url),'utf8');
const between=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)+start.length));
const sources=between('function logReading(','const LEVELS=')+
 between('function applyProgress(','function reread(')+
 between('function validReadingDay(','function openProgress(')+
 between('function persistLogEdit(','/* ===== estante modular');
const baseBook={id:7,pages:200,readPages:88,percent:44,progressMode:'pages',status:'lendo',reads:[]};
const input={mode:'pages',readPages:35,percent:0,minutes:0,sessionPages:0,date:'2026-12-21'};
const fmtDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function fixture({persistOk=true,goal='pages',book={},reduced=false,today='2026-12-22',minDay='2026-12-15',snapshot,confirmValue=true}={}){
 const data=snapshot??{books:[{...structuredClone(baseBook),...book}],log:[],trash:[],goalDays:{},badges:{},xp:0,bestStreak:0,cache:{},alerts:{badges:false}};
 const events={animations:0,toasts:[],calendar:0,writes:0,confirmations:0,modal:[],undo:null};const el={animate(){events.animations++}};
 const context={data,structuredClone,fmtDate,today:()=>today,minDay:()=>minDay,
   matchMedia(){throw new Error('use window');},
   readingCalendar:{localDay(day,offset=0){const [year,month,n]=day.split('-').map(Number);return new Date(year,month-1,n+offset,12);}},
   uid:()=>10,pctOf:b=>b.percent,checkBadges:()=>[],
   persist(){events.writes++;if(!persistOk){context.data.cache={lost:true};return false;}return true;},
   goalMet:d=>data.log.filter(r=>r.d===d).reduce((n,r)=>n+(goal==='pages'?r.p:r.m),0)>=10,
   toast(text,action){events.toasts.push(text);if(action)events.undo=action.fn;},$(){return el;},
   window:{matchMedia:()=>({matches:reduced}),captureReaderStorageContext:()=>()=>true},
   byId:id=>data.books.find(b=>b.id===id),openProgress:(...args)=>events.modal.push(args),
   confirm(){events.confirmations++;return confirmValue;},openHistory(){},renderAll(){},syncNative(){},
   toTrash(type,item){const tr={id:4,type,item};data.trash.unshift(tr);return tr;},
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

test('Past-reading entry uses yesterday across months and offers paused and finished books',()=>{
 const f=fixture({today:'2026-12-01',minDay:'2026-11-24',book:{status:'lido'}});
 f.data.books.push({...baseBook,id:8,status:'pausado'},{...baseBook,id:9,status:'quero'});
 f.context.openPastProgress();
 assert.equal(f.events.modal[0][1].historyOnly,true);
 assert.equal(f.events.modal[0][1].initialDay,'2026-11-30');
 assert.deepEqual(f.context.readingChoice(true).map(b=>b.id),[7,8]);
 assert.equal(f.run({date:'2026-11-30',sessionPages:12}).saved,true);
 assert.equal(f.data.books[0].status,'lido');assert.equal(f.data.books[0].readPages,88);
});
test('Delete chooses stable reading ID, not a colliding timestamp; undo does not duplicate XP',()=>{
 const f=fixture();f.run({sessionPages:12},'row-a');f.run({sessionPages:12},'row-b');
 f.data.log[0].t=f.data.log[1].t=123;
 assert.equal(f.data.xp,64);
 f.context.delLog(123,'row-b');
 assert.equal(f.events.confirmations,1);
 assert.equal(f.data.log[0].rid,'row-a');assert.equal(f.data.trash[0].item.rid,'row-b');
 assert.equal(f.data.xp,42);assert.equal(f.data.goalDays['2026-12-21'],1);
 const undo=f.events.undo;undo();undo();
 assert.equal(f.data.log.length,2);assert.equal(f.data.trash.length,0);assert.equal(f.data.xp,64);
});
test('Delete honors cancel and rollback; legacy fallback never chooses ambiguous rows',()=>{
 const snap={books:[baseBook],log:[{id:7,t:123,d:'2026-12-21',p:12,m:0}],trash:[],goalDays:{'2026-12-21':1},xp:42,badges:{},cache:{},alerts:{badges:false}};
 for(const options of [{confirmValue:false},{persistOk:false}]){
  const f=fixture({...options,snapshot:structuredClone(snap)});
  f.context.delLog(123);
  assert.equal(JSON.stringify(f.data),JSON.stringify(snap));assert.equal(f.events.undo,null);
 }
 const f=fixture({snapshot:structuredClone(snap)});
 f.data.log.push({...f.data.log[0]});
 f.context.delLog(123);
 assert.equal(f.data.log.length,2);assert.equal(f.events.confirmations,0);
 f.data.log.pop();f.context.delLog(123);
 assert.equal(f.data.log.length,0);assert.equal(f.data.trash.length,1);assert.equal(f.data.xp,0);assert.equal(f.data.goalDays['2026-12-21'],undefined);
});

test('Calendar CTA opens actual form in retroactive mode even when only completed books remain',()=>{
 const f=fixture({today:'2026-12-01',minDay:'2026-11-24',book:{status:'lido'}});
 const qDate={value:'2026-11-30',addEventListener(){}},pInput={disabled:false};
 const pos={hidden:false,querySelectorAll(){return [pInput]}},prior={hidden:true};
 const form={dataset:{},elements:{q_date:qDate,q_book:{},q_sessionPages:{disabled:true}}};
 let markup='';
 Object.assign(f.context,{
  $:id=>({progForm:form,q_position:pos,q_previous:prior})[id],
  openModal(_title,body){markup=body;},
  formDraft:null,esc:String,progLabel:()=>'Page 88',progressFields:()=>'<input name="q_pages">',
 });
 vm.runInContext(between('function openProgress(','function startReading(')+'\nopenPastProgress()',f.context);
 assert.match(markup,/value="2026-11-30" max="2026-11-30"/);
 assert.equal(pos.hidden,true);assert.equal(pInput.disabled,true);
 assert.equal(prior.hidden,false);assert.equal(form.elements.q_sessionPages.disabled,false);
 assert.match(html,/onclick="openPastProgress\(\)">Registrar um dia anterior/);
});
