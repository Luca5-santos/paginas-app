import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {setImmediate as settle} from 'node:timers/promises';

const source = file => readFileSync(new URL('../www/'+file,import.meta.url),'utf8');

function mural(viewer='A') {
  const edge = (follower_id,following_id) => ({follower_id,following_id});
  const post = (user_id,post_id,text=user_id,quote=true) => ({
    user_id,post_id,content:{text,quote,title:'Livro',author:'Autor',privateNote:'omit'}
  });
  return {
    reader_directory:['mutual','incoming','outgoing','other'].map(user_id=>({user_id,display_name:'Nome '+user_id})),
    reader_follows:[edge(viewer,'mutual'),edge('mutual',viewer),edge('incoming',viewer),
      edge(viewer,'outgoing'),edge('other','mutual')],
    reader_posts:[post('other',1),post('mutual',2),post('incoming',3),post('outgoing',4),
      post(viewer,5),post('mutual',6,'resenha',false),post('mutual',7,'invalido','false')],
    reader_likes:[],reader_comments:[],reader_profiles:{visibility:'private'}
  };
}

// Exercise the actual account and social modules. Only the SDK, timers and DOM are fakes.
function fixture() {
  let listener;
  const elements = new Map(), frames = [], queries = [];
  const state = {rows:mural(),error:null,gate:null};
  const client = {
    auth:{onAuthStateChange(fn){listener=fn}},
    from(table){
      queries.push(table);
      const {rows,error,gate}=state;
      return {
        select(){return this},eq(){return this},order(){return this},limit(){return this},maybeSingle(){return this},
        then(resolve,reject){
          Promise.resolve(gate).then(()=>resolve({data:rows[table],error:error===table?{message:'unavailable'}:null}),reject);
        }
      };
    }
  };
  function $(id){
    if (['readerPeople','feedList'].includes(id)) return null;
    if(!elements.has(id))elements.set(id,{classList:{contains:name=>id==='home'&&name==='active'},
      querySelectorAll:()=>[],reset(){},dataset:{}});
    return elements.get(id);
  }
  const window = {supabase:{createClient:()=>client},addEventListener(){},scrollTo(){}};
  const quotes = relation => JSON.parse(JSON.stringify(window.readerSocial.quotesFor(relation)));
  function renderHome(){frames.push(quotes('friends').map(q=>q.text))}
  window.Caderno={refreshSocial:renderHome};
  const context=vm.createContext({
    window,$,storageScope:'',homeEdit:false,atob,
    document:{body:{classList:{toggle(){},remove(){}}},addEventListener(){}},
    setTimeout(fn,delay){if(delay===0)fn()},setInterval(){},clearTimeout(){},
    load(){},syncNative(){},renderHome,renderAll:renderHome,showPage:renderHome
  });
  for (const file of ['social.js','account.js'])vm.runInContext(source(file),context,{filename:file});
  function login(id,session_id=id){
    const payload=Buffer.from(JSON.stringify({session_id})).toString('base64url');
    listener(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id},access_token:'mock.'+payload+'.none'}:null);
  }
  return {login,state,quotes,frames,queries,refresh:window.readerSocial.refresh};
}

test('Home uses only Mural quotes and respects both directions of a relationship',async()=>{
  const f=fixture();
  f.login('A');
  await settle();
  const reads=f.queries.length;
  assert.deepEqual(f.quotes('friends'),[{text:'mutual',book:'Livro',author:'Autor',sharedBy:'Nome mutual'}]);
  assert.deepEqual(f.quotes('followers').map(q=>q.text).sort(),['incoming','mutual']);
  assert.deepEqual(f.quotes('following').map(q=>q.text).sort(),['mutual','outgoing']);
  assert.deepEqual(f.quotes('unknown'),[]);
  assert.equal(f.queries.length,reads);
  assert.equal(f.queries.filter(t=>t==='reader_posts').length,1);
});

test('A failed Mural refresh removes previously visible quotes and can recover',async()=>{
  const f=fixture();
  f.login('A');
  await settle();
  assert.deepEqual(f.frames.at(-1),['mutual']);
  f.state.error='reader_follows';
  await f.refresh();
  assert.deepEqual(f.quotes('friends'),[]);
  assert.deepEqual(f.frames.at(-1),[]);
  f.state.error=null;
  f.state.rows.reader_follows=[];
  await f.refresh();
  assert.deepEqual(f.quotes('friends'),[]);
  f.state.rows=mural();
  await f.refresh();
  assert.deepEqual(f.frames.at(-1),['mutual']);
});

test('No frame from A survives switching to B, even if B cannot load the Mural',async()=>{
  const f=fixture();
  f.login('A');
  await settle();
  assert.deepEqual(f.frames.at(-1),['mutual']);
  f.frames.length=0;
  f.state.error='reader_posts';
  f.login('B');
  assert.deepEqual(f.quotes('friends'),[]);
  await settle();
  assert.ok(f.frames.length>0);
  assert.deepEqual(f.frames.flat(),[]);
  f.login(null);
  assert.deepEqual(f.quotes('followers'),[]);
});

test('A late response from an earlier login of the same reader is discarded',async()=>{
  const f=fixture();
  let release;
  f.state.gate=new Promise(resolve=>{release=resolve});
  f.login('A','first');
  await settle();
  f.state.gate=null;
  f.state.rows=mural();
  f.state.rows.reader_posts=[];
  f.login('A','second');
  await settle();
  release();
  await settle();
  assert.equal(f.queries.filter(t=>t==='reader_posts').length,2);
  assert.deepEqual(f.quotes('friends'),[]);
  assert.deepEqual(f.frames.flat(),[]);
});

function home(data) {
  const nodes=new Map();
  function $(id) {
    if(!nodes.has(id)) nodes.set(id,{});
    return nodes.get(id);
  }
  const context=vm.createContext({window:{},data,$,qa:()=>[],document:{querySelector:()=>null},
    EPbookCover:()=>'',pctOf:b=>b.percent,bar:()=>''});
  const escapeHelper=source('index.html').match(/^function esc\(.*$/m)[0];
  vm.runInContext(escapeHelper,context);
  vm.runInContext(source('caderno.js'),context);
  return {api:context.window.Caderno,context,$};
}

test('The most recent reading wins over retroactive entries without reordering the library',()=>{
  const data={
    books:[{id:1,status:'lendo',title:'Antigo',next:true},{id:2,status:'lendo',title:'Atual'},
      {id:3,status:'lido',title:'Terminado'}],
    log:[{id:1,d:'2026-12-10',t:20},{id:2,d:'2026-12-20',t:10},{id:3,d:'2026-12-22',t:30}]
  };
  const before=structuredClone(data);
  const {api,$}=home(data);
  api.readings();
  const html=$('epContinue').innerHTML;
  assert.match(html,/Atual[\s\S]*openProgress\(2\)[\s\S]*Antigo/);
  assert.doesNotMatch(html,/Terminado/);
  assert.deepEqual(data,before);
});

test('Private and remote quotations stay separate, escape text and reset with the reader',()=>{
  const {api,context,$}=home({quotes:[{text:'Privada'},{text:'Publicada',published:true}]});
  const body=()=>$('caQuote').innerHTML;
  api.quotes();
  assert.match(body(),/Privada[\s\S]*Só eu/);
  api.next();
  assert.match(body(),/Publicada[\s\S]*Compartilhada no mural/);
  api.filter('friends');
  assert.doesNotMatch(body(),/Privada|Publicada/);
  context.window.readerSocial={quotesFor:()=>[{text:'<img>',book:'<script>',sharedBy:'<b>nome</b>'}]};
  api.refreshSocial();
  assert.match(body(),/&lt;img&gt;[\s\S]*&lt;script&gt;[\s\S]*&lt;b&gt;nome/);
  assert.doesNotMatch(body(),/<img|<script/);
  context.data={quotes:[{text:'Outra conta'}]};
  api.refreshSocial();
  assert.match(body(),/Outra conta/);
  assert.doesNotMatch(body(),/nome|Privada|Publicada/);
  assert.equal($('caOther').hidden,true);
});

test('PWA installs all local Home scripts and styles and bypasses recovery and remote data',async()=>{
  const handlers={},installed=[];
  const origin='https://local.invalid';
  let cacheName;
  vm.runInNewContext(source('sw.js'),{
    URL,location:{origin},
    self:{addEventListener(type,fn){handlers[type]=fn},skipWaiting(){}},
    caches:{async open(name){cacheName=name;return {addAll(paths){installed.push(...paths)}}}}
  });
  let done;
  handlers.install({waitUntil(task){done=task}});
  await done;
  assert.notEqual(cacheName,'paginas-20261222-estante-feedback-v3');
  const local=Array.from(source('index.html').matchAll(/(?:src|href)=["'](\.\/[^"']+\.(?:js|css))["']/g),m=>m[1]);
  for(const script of ['./caderno.js','./caderno-estante.js','./caderno.css','./caderno-estante.css'])assert.ok(local.includes(script),script);
  for(const path of local)assert.ok(installed.includes(path),path);
  for(const path of installed){
    assert.equal(new URL(path,origin).origin,origin);
    assert.doesNotMatch(path,/reset-page|redefinir-senha/);
    if(path!=='./') assert.ok(source(path).length,path);
  }
  for(const path of ['/redefinir-senha','/redefinir-senha.html','/reset-page.js','/reset-page.css','https://remote.invalid/reader_posts']){
    handlers.fetch({request:{method:'GET',url:new URL(path,origin).href},respondWith(){assert.fail(path)}});
  }
});
