import assert from 'node:assert/strict';
const {chromium,webkit}=await import(process.env.EP_PLAYWRIGHT_MODULE||'playwright');
const base=process.env.EP_TEST_ORIGIN||'http://127.0.0.1:8459';
const engine=process.env.EP_BROWSER||'chromium';
const b=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'&&process.env.EP_CHROMIUM?{executablePath:process.env.EP_CHROMIUM}:{})});
const context=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
const p=await context.newPage(), errors=[], calls=[];
p.on('pageerror',e=>errors.push(e.message));
let offline=false;
await p.addInitScript(()=>Object.defineProperty(navigator,'onLine',{get:()=>window.__testOnline!==false}));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const json=(rt,data,status=200)=>rt.fulfill({status,contentType:'application/json; charset=UTF-8',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)}).catch(()=>{});
await context.route('**/*',async rt=>{
 const u=new URL(rt.request().url()); if(u.origin===base)return rt.continue();
 if(u.hostname==='openlibrary.org'&&u.pathname==='/search.json'){
  const q=u.searchParams.get('q');const lang=u.searchParams.get('lang');calls.push([u.hostname,q,lang]);
  if(q==='Troca idioma'&&lang==='pt')await sleep(2450);
  if(q==='Lento')await sleep(2450);
  if(q==='Só Crossref'||q?.startsWith('isbn:'))return json(rt,{},429);
  if(q==='Sem retorno')return json(rt,{docs:[]});
  return json(rt,{docs:[{key:'/works/OL42W',title:q==='Troca idioma'?q+' '+lang:q,author_name:['Autora Teste'],cover_i:42,language:['por']}]});
 }
 if(u.hostname==='brasilapi.com.br'){calls.push([u.hostname,u.pathname]);return json(rt,{title:'ISBN Fictício Brasileiro',authors:['Autora Brasil']})}
 if(u.hostname==='api.crossref.org'){
  const q=u.searchParams.get('query.bibliographic');calls.push([u.hostname,q]);
  return json(rt,{status:'ok',message:{items:q==='Só Crossref'?[{type:'book',DOI:'10.1000/ficticio',title:[q]}]:[]}});
 }
 if(u.hostname==='covers.openlibrary.org')return rt.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="140"/>'}).catch(()=>{});
 return rt.abort();
});
try{
 await p.goto(base);
 await p.evaluate(()=>openBook());
 const input=p.locator('#modalBookSearch'), box=p.locator('#modalCatalogResults');
 await input.fill('Lento');await p.waitForFunction(()=>document.querySelector('#modalCatalogResults')?.textContent.includes('Buscando'));
 await input.fill('Rápido');await box.getByText('Rápido',{exact:true}).waitFor();
 await sleep(1400); assert.equal(await box.getByText('Lento',{exact:true}).count(),0);
 assert.equal(await box.locator('img').getAttribute('referrerpolicy'),'no-referrer');
 assert.equal(await box.locator('img').getAttribute('src'),'https://covers.openlibrary.org/b/id/42-M.jpg');
 await box.getByText('Rápido',{exact:true}).click();assert.equal(await p.locator('#bookForm [name=title]').inputValue(),'Rápido');
 await input.fill('978-85-359-1484-9');await input.press('Enter');
 await box.getByText('ISBN Fictício Brasileiro',{exact:true}).waitFor();
 assert.match(await box.innerText(),/Alguns catálogos/);
 await input.fill('Só Crossref');await input.press('Enter');
 await box.getByText('Só Crossref',{exact:true}).waitFor();
 assert.match(await box.innerText(),/Crossref · Sem capa/);
 await input.fill('Sem retorno');await input.press('Enter');
 await box.getByText(/Nenhum livro encontrado/).waitFor();
 await p.evaluate(()=>{window.__testOnline=false});
 await input.fill('Sem rede');await input.press('Enter');
 await box.getByText(/Você está sem internet/).waitFor();
 assert(!calls.some(([,q])=>q==='Sem rede'));assert.equal(await p.locator('#bookForm [name=title]').inputValue(),'Rápido');
 await p.evaluate(()=>{window.__testOnline=true;closeModal();showPage('descobrir');setSearchLang('pt')});
 const full=p.locator('#searchResults');
 assert.match(await p.locator('#descobrir .notice').last().innerText(),/Open Library, BrasilAPI para ISBN brasileiro e Crossref/);
 await p.evaluate(()=>{document.querySelector('#searchInput').value='Troca idioma';searchBooks()});
 await p.waitForFunction(()=>document.querySelector('#searchResults')?.textContent.includes('Buscando'));
 for(let i=0;i<30&&!calls.some(([,q,l])=>q==='Troca idioma'&&l==='pt');i++)await sleep(100);
 assert(calls.some(([,q,l])=>q==='Troca idioma'&&l==='pt'));
 await p.evaluate(()=>document.querySelector('.lang-chip[data-l=en]').click());await full.getByText('Troca idioma en',{exact:true}).waitFor({state:'attached'});
 await sleep(1500);assert.equal(await full.getByText('Troca idioma pt',{exact:true}).count(),0);
 assert.equal(await full.locator('img').getAttribute('referrerpolicy'),'no-referrer');
 assert.match(await p.evaluate(()=>{showPage('config');return document.querySelector('#config').textContent}),/Recomendações e lançamentos são separados e ainda usam Google Books/);
 await p.waitForTimeout(100);
 assert.deepEqual(errors,[]);
 console.log(engine+': debounce/cancelamento, capa, seleção, BrasilAPI sob 429, Crossref, vazio/offline e formulário sem perda validados');
}finally{await b.close()}
