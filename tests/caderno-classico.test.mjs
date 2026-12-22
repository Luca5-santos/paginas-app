import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import readingCalendar from '../www/reading-calendar.js';

const src = name => readFileSync(new URL('../www/'+name,import.meta.url),'utf8');
const html=src('index.html'), editor=src('caderno-estante.js');
function part(s,start,end){
  const a=s.indexOf(start), b=s.indexOf(end,a+1);
  assert(a>=0&&b>a,start);
  return s.slice(a,b);
}
const library=()=>({
  shelfStyle:{frame:'madeira',wall:'#fafafa',ceModel:'floating'},
  shelves:[{id:'a',tex:'metal',barMode:'solid',ids:[1,2]},{id:'b',tex:'madeira',barMode:'theme',ids:[3]}]
});
function setup(){
  const elements={}, $=id=>elements[id]??={};
  let generation=1, writes=0, undo;
  const ctx=vm.createContext({data:library(),$,window:{captureReaderStorageContext(){
    const gen=generation;return ()=>gen===generation;
  }},TEMPLATES:[['Modelo','','escura','#111','#222','liso']],
  save(){writes++;return true},persist(){writes++;return true},closeModal(){},renderShelves(){},
  toast(label,action){undo=action.fn}});
  vm.runInContext(part(html,'function applyTemplate(','function openShelfStyle('),ctx);
  return {ctx,$,undo:()=>undo(),writes:()=>writes,rotate:()=>generation++};
}
function move(data){
  const [a,b]=data.shelves;
  b.ids.unshift(a.ids.pop());
  a.ids.push('d:planta:123');
  data.shelves.reverse();
}
test('Classic undo restores appearance by ID after moves, decoration and reordering',()=>{
  const f=setup(),d=f.ctx.data,refs=d.shelves.map(s=>s.ids);
  f.ctx.applyTemplate(0);
  assert.equal(d.shelves[0].tex,'escura');
  move(d);
  d.shelfStyle.wall='#333';
  d.shelves.push({id:'new',tex:'metal',ids:[4]});
  f.undo();f.undo();
  assert.equal(f.writes(),2);
  assert.deepEqual(d.shelves.map(s=>s.ids),[[2,3],[1,'d:planta:123'],[4]]);
  assert.equal(d.shelves[1].ids,refs[0]);
  assert.deepEqual(d.shelves.map(s=>s.tex),['madeira','metal','metal']);
  assert.equal(d.shelves[1].barMode,'solid');
  assert.deepEqual(d.shelfStyle,{frame:'madeira',wall:'#333',ceModel:'floating'});
});
test('Classic undo does not recreate removed shelves',()=>{
  const f=setup();f.ctx.applyTemplate(0);f.ctx.data.shelves.shift();f.undo();
  assert.deepEqual(f.ctx.data.shelves,[library().shelves[1]]);
});
test('Classic callback refuses a different account, object or session generation',()=>{
  for(const change of ['account','object','generation']){
    const f=setup();f.ctx.applyTemplate(0);
    const a=f.ctx.data,before=structuredClone(a);
    if(change!=='generation')f.ctx.data=structuredClone(a);
    if(change!=='object')f.rotate();
    f.undo();
    assert.deepEqual(f.ctx.data,before);assert.deepEqual(a,before);assert.equal(f.writes(),1);
  }
});
test('Editor A keeps later moves and clears both committed undo and draft history on account switch',()=>{
  const f=setup(),c=f.ctx;
  // Exercise the actual state transitions and buttons with painting stubbed out.
  vm.runInContext(part(editor,'const styleKeys','function paint(')+
    part(editor,'function preview(',"$('ceThemes').onclick")+
    part(editor,'function commit(','})();'),c);
  const apply=()=>f.$('ceApply').onclick(),undo=()=>f.$('ceUndo').onclick();
  c.preview({wall:'#000'},'escura');apply();move(c.data);undo();
  assert.deepEqual(c.data.shelves.map(s=>s.ids),[[2,3],[1,'d:planta:123']]);
  assert.equal(c.data.shelfStyle.wall,'#fafafa');
  c.preview({wall:'#111'});apply();c.preview({wall:'#222'});c.preview({wall:'#333'});
  const before=structuredClone(c.data),writes=f.writes();
  c.data=structuredClone(c.data);f.rotate();undo();apply();undo();
  assert.deepEqual(c.data,before);assert.equal(f.writes(),writes);
  assert.equal(vm.runInContext('history.length===0&&!draft&&!last',c),true);
});
test('Google newest and its cache exclude future, missing, partial and invalid dates',async()=>{
  const rows=['2027-01-01','2026-12-23','2026','2026-02-30','2026-12-22','2025-06-02'].map((publishedDate,i)=>({
    title:String(i),cover:'x',year:publishedDate.slice(0,4),publishedDate
  }));
  const ctx=vm.createContext({data:{cache:{}},readingCalendar,today:()=> '2026-12-22',
    $:()=>({}),launchCache:[],launchBusy:false,launchAuthors:()=>['Autor'],langParam:()=>'',bookKey:b=>b.title,
    esc:String,coverHTML:()=>'',slim:b=>({title:b.title,year:b.year}),persist(){},fetchGoogle:async()=>rows});
  vm.runInContext(part(html,'function recentCatalogBook(','function openGoal('),ctx);
  await ctx.loadLaunches();
  const titles=()=>Array.from(ctx.launchCache,b=>b.title);
  assert.deepEqual(titles(),['4','5']);
  ctx.data.cache.launch.v.push(rows[0],{year:'2026'});
  await ctx.loadLaunches();assert.deepEqual(titles(),['4','5']);
});
test('Radar uses the dated Record entry only before release, never catalog years',()=>{
  const els={}, $=id=>els[id]??={};
  const ctx=vm.createContext({window:{},$,esc:String});
  vm.runInContext(src('caderno.js'),ctx);
  ctx.window.Caderno.radar('2027-01-11');
  assert.match(els.caRelease.innerHTML,/record\.com\.br.*2027-01-12/);
  assert.match(els.caWriter.innerHTML,/19\/12\/2025/);
  for(const day of ['2027-01-12','2027-01-13']){
    els.caRelease={};ctx.window.Caderno.radar(day);
    assert.match(els.caRelease.textContent,/Sem próximo lançamento/);
    assert.equal(els.caRelease.innerHTML,undefined);
  }
});
