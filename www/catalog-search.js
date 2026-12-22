/* Public book metadata, with a per-provider deadline. No accounts or keys. */
(function(root){
  'use strict';
  const digits = value => String(value || '').replace(/[\s-]/g,'').toUpperCase();
  function isbnKey(value){
    const isbn=digits(value);
    if(/^97[89]\d{10}$/.test(isbn)) {
      return [...isbn].reduce((n,d,i)=>n+Number(d)*(i%2?3:1),0)%10===0 ? isbn : '';
    }
    if(!/^\d{9}[\dX]$/.test(isbn))return '';
    const check=[...isbn].reduce((n,d,i)=>n+(d==='X'?10:Number(d))*(10-i),0);
    if(check%11!==0)return '';
    const stem='978'+isbn.slice(0,9);
    return stem+(10-[...stem].reduce((n,d,i)=>n+Number(d)*(i%2?3:1),0)%10)%10;
  }
  const net = (host,path,params) => {
    const u=new URL(path,host);
    for(const [k,v] of Object.entries(params||{}))u.searchParams.set(k,v);
    return u;
  };
  const s=v=>typeof v==='string'?v:'';
  const a=v=>Array.isArray(v)?v:[];
  const lang=v=>/^(pt|por)/i.test(v)?'PT':/^(en|eng)/i.test(v)?'EN':s(v).slice(0,2).toUpperCase();
  const coverId=id=>Number.isSafeInteger(id)&&id>0?'https://covers.openlibrary.org/b/id/'+id+'-M.jpg':'';
  const coverURL=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
  const abort=()=>new DOMException('Busca cancelada','AbortError');
  function result(values){return Object.assign({author:'',pages:0,publisher:'',year:'',isbn:'',genre:'',description:'',cover:'',avg:0,language:'',webLink:'',series:''},values)}
  function create({fetcher=globalThis.fetch?.bind(globalThis),timeoutMs=4500,minIntervalMs=1100,isOffline=()=>globalThis.navigator?.onLine===false}={}){
    let nextOL=0;
    async function get(u,signal,{isMissing=false,pace=false}={}){
      if(signal?.aborted)throw abort();
      const ctl=new AbortController();
      let timer;
      const pending=()=>new Promise((_,rej)=>{timer=setTimeout(()=>{ctl.abort();rej(new Error('deadline'))},timeoutMs)});
      let onAbort;
      const cancelled=new Promise((_,rej)=>{onAbort=()=>{ctl.abort();rej(abort())};signal?.addEventListener('abort',onAbort,{once:true})});
      const work=async()=>{
        if(pace){
          // Wait without reserving unused request slots when a user changes query.
          while(nextOL>Date.now()){
            await new Promise(resolve=>setTimeout(resolve,Math.max(0,nextOL-Date.now())));
            if(ctl.signal.aborted)throw abort();
          }
          nextOL=Date.now()+minIntervalMs;
        }
        const r=await fetcher(u.href,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        if(isMissing&&r.status===404)return null;
        if(!r.ok)throw new Error('catalog-http-'+r.status);
        return r.json();
      };
      try{return await Promise.race([work(),pending(),cancelled])}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',onAbort)}
    }
    async function ol(q,isbn,pref,limit,signal){
      const u=net('https://openlibrary.org','/search.json',{q:isbn?'isbn:'+isbn:q,lang:pref==='all'?'pt':pref,limit,
        fields:'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,publisher,language'});
      const d=await get(u,signal,{pace:true});
      if(!Array.isArray(d?.docs))throw Error('openlibrary-payload');
      return d.docs.flatMap(x=>{
        // A work's edition list is unordered. Only an ISBN-filtered hit knows this ISBN.
        const key=s(x.key).replace(/^(OL\d+W)$/,'/works/$1');
        if(!/^\/works\/OL\d+W$/.test(key)||!s(x.title))return [];
        const langs=a(x.language);
        return [result({source:'openlibrary',sourceId:key,title:s(x.title),author:a(x.author_name).slice(0,3).map(s).filter(Boolean).join(', '),
          pages:Number(x.number_of_pages_median)||0,publisher:s(a(x.publisher)[0]),year:Number(x.first_publish_year)||'',
          isbn,cover:coverId(x.cover_i),language:lang(langs.find(l=>lang(l)===pref.toUpperCase())||langs[0]),webLink:'https://openlibrary.org'+key})];
      })
    }
    async function br(isbn,signal){
      const d=await get(net('https://brasilapi.com.br','/api/isbn/v1/'+isbn),signal,{isMissing:true});
      if(d===null)return [];
      if(!s(d?.title))throw Error('brasilapi-payload');
      return [result({source:'brasilapi',sourceId:isbn,title:s(d.title),author:a(d.authors).map(s).filter(Boolean).join(', '),
        pages:Number(d.page_count)||0,publisher:s(d.publisher),year:Number(d.year)||'',isbn,language:'PT',
        genre:a(d.subjects).map(s).filter(Boolean).join(', '),description:s(d.synopsis),cover:coverURL(d.cover_url)})]
    }
    const words=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>1);
    async function cr(q,limit,signal){
      const d=await get(net('https://api.crossref.org','/works',{'query.bibliographic':q,filter:'type:book',rows:Math.min(8,limit)}),signal);
      if(d?.status!=='ok'||!Array.isArray(d.message?.items))throw Error('crossref-payload');
      const seek=words(q).filter(w=>!['de','da','das','do','dos','the','of'].includes(w));
      return d.message.items.flatMap(x=>{
        const title=s(a(x.title)[0]),author=a(x.author).slice(0,3).map(n=>[s(n.given),s(n.family)].filter(Boolean).join(' ')).filter(Boolean).join(', ');
        const pool=new Set(words(title+' '+author));
        // Avoid presenting fuzzy DOI matches as the requested book.
        if(x.type!=='book'||!title||!s(x.DOI)||!seek.length||!seek.every(w=>pool.has(w)))return [];
        return [result({source:'crossref',sourceId:s(x.DOI),title,author,publisher:s(x.publisher),
          year:Number(a(a(x.issued?.['date-parts'])[0])[0])||'',isbn:a(x.ISBN).map(isbnKey).find(Boolean)||'',language:lang(x.language),
          webLink:net('https://doi.org','/'+encodeURIComponent(x.DOI)).href})];
      });
    }
    async function search(query,{limit=12,fast=false,pref='pt',signal}={}){
      if(signal?.aborted)throw abort();
      if(isOffline())return {items:[],status:'offline'};
      const q=String(query||'').trim().slice(0,160);
      limit=Math.min(18,Math.max(1,Number(limit)||12));
      if(q.length<2)return {items:[],status:'empty'};
      const numeric=/^(?:isbn(?:-1[03])?\s*:\s*)?[0-9][\d\s-]*[\dX]$/i.test(q)&&q.replace(/^isbn(?:-1[03])?\s*:\s*/i,'').replace(/[\s-]/g,'').length>=10;
      const isbn=isbnKey(q.replace(/^isbn(?:-1[03])?\s*:\s*/i,''));
      if(numeric&&!isbn)return {items:[],status:'invalid-isbn'};
      const jobs=[ol(q,isbn,pref,limit,signal)];
      if(/^978(?:65|85)/.test(isbn))jobs.push(br(isbn,signal));
      const first=await Promise.allSettled(jobs);
      if(signal?.aborted)throw abort();
      let items=first.flatMap(r=>r.status==='fulfilled'?r.value:[]),failed=first.filter(r=>r.status==='rejected').length, attempted=first.length;
      if(!items.length&&!isbn&&!fast){
        attempted++;
        try{items=await cr(q,limit,signal)}catch{failed++}
        if(signal?.aborted)throw abort();
      }
      return {items,status:items.length?(failed?'partial':'ok'):(failed===attempted?(isOffline()?'offline':'unavailable'):failed?'partial':'empty')};
    }
    return {search};
  }
  function lane(){
    let current=null;
    function cancel(){current?.abort();current=null}
    return {cancel,start(){cancel();const c=new AbortController();current=c;return {signal:c.signal,latest:()=>current===c&&!c.signal.aborted}}};
  }
  root.EPCatalog={create,lane,isbnKey};
  if(typeof module==='object'&&module.exports)module.exports=root.EPCatalog;
})(typeof globalThis==='object'?globalThis:self);
