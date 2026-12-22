import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {create,lane,isbnKey}=createRequire(import.meta.url)('../www/catalog-search.js');
const OL={docs:[{key:'/works/OL12W',title:'Livro Fictício',author_name:['Autora Fictícia'],cover_i:42,language:['por']}]};
const response=(value,status=200)=>({ok:status>=200&&status<300,status,json:async()=>value});
function setup(handler,extra={}){
  const calls=[];
  const client=create({minIntervalMs:0,timeoutMs:120,fetcher:async (url,init)=>{const u=new URL(url);calls.push(u);assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');return handler(u,init)},...extra});
  return {calls,client};
}
test('autocomplete no Google, with author, language preference and checked HTTPS cover',async()=>{
  const {client,calls}=setup(()=>response(OL));const r=await client.search('Autora Fictícia',{fast:true});
  assert.equal(r.status,'ok');assert.equal(r.items[0].author,'Autora Fictícia');
  assert.equal(r.items[0].cover,'https://covers.openlibrary.org/b/id/42-M.jpg');
  assert.equal(calls.length,1);assert.equal(calls[0].hostname,'openlibrary.org');assert.equal(calls[0].searchParams.get('lang'),'pt');
});
test('national ISBN returns results even if Open Library responds 429; remote cover URLs validated',async()=>{
  const {client,calls}=setup(u=>u.hostname==='openlibrary.org'?response({},429):response({title:'Livro Nacional Fictício',cover_url:'javascript:bad'}));
  const r=await client.search('978-85-359-1484-9');
  assert.equal(r.status,'partial');assert.equal(r.items[0].source,'brasilapi');assert.equal(r.items[0].cover,'');
  assert.equal(calls[0].searchParams.get('q'),'isbn:9788535914849');assert.equal(calls[1].pathname,'/api/isbn/v1/9788535914849');
});
test('ISBN-10 with X normalizes; non-Brazilian ISBN never sent to BrasilAPI; bad checksum stays local',async()=>{
  assert.equal(isbnKey('0-8044-2957-X'),'9780804429573');
  const {client,calls}=setup(()=>response(OL));assert.equal((await client.search('isbn:0-8044-2957-X')).items[0].isbn,'9780804429573');
  assert.equal((await client.search('9788535914840')).status,'invalid-isbn');assert.deepEqual(calls.map(u=>u.hostname),['openlibrary.org']);
});
test('empty vs partial vs unavailable vs offline',async()=>{
  const olEmpty=response({docs:[]}),crEmpty=response({status:'ok',message:{items:[]}});
  const {client}=setup(u=>u.hostname==='openlibrary.org'?olEmpty:crEmpty);
  assert.equal((await client.search('inexistente')).status,'empty');
  const partial=setup(u=>u.hostname==='openlibrary.org'?response({},429):crEmpty).client;
  assert.equal((await partial.search('inexistente')).status,'partial');
  const down=setup(()=>response({},429)).client;
  assert.equal((await down.search('inexistente')).status,'unavailable');
  const off=setup(()=>assert.fail('offline must not call any API'),{isOffline:()=>true}).client;
  assert.equal((await off.search('inexistente')).status,'offline');
});
test('404 from national ISBN is no match, not network failure',async()=>{
  const {client}=setup(u=>u.hostname==='openlibrary.org'?response({docs:[]}):response({},404));
  assert.equal((await client.search('9788535914849')).status,'empty');
});
test('explicit fallback with strict match, excludes nonbooks and shows no fabricated covers',async()=>{
  const {calls,client}=setup(u=>u.hostname==='openlibrary.org'?response({},503):response({status:'ok',message:{items:[
    {type:'book',DOI:'10.1000/ficticio',title:['Referência Fictícia']},
    {type:'book',DOI:'10.1000/outra',title:['Referência Incorreta']},
    {type:'book-chapter',DOI:'10.1000/cap',title:['Referência Fictícia']}]}}));
  const r=await client.search('referencia ficticia');assert.deepEqual(r.items.map(x=>x.sourceId),['10.1000/ficticio']);
  assert.equal(r.items[0].cover,'');assert.equal(calls[1].searchParams.get('filter'),'type:book');
});
test('provider timeout includes parsing and yields fallback',async()=>{
  const {client}=setup(u=>u.hostname==='openlibrary.org'?{ok:true,json:()=>new Promise(()=>{})}:response({status:'ok',message:{items:[]}}),{timeoutMs:25});
  assert.equal((await client.search('ausente')).status,'partial');
});
test('latest lane cancels obsolete request even if fetch ignores AbortSignal',async()=>{
  const {client}=setup(()=>new Promise(()=>{}),{timeoutMs:2000});
  const l=lane(),old=l.start(),p=client.search('antigo',{signal:old.signal});
  const n=l.start();await assert.rejects(p,{name:'AbortError'});assert.equal(old.latest(),false);assert.equal(n.latest(),true);
});
