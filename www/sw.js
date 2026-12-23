const CACHE='paginas-20261222-caderno-a-v2';
const ASSETS=['./','./index.html','./manifest.json','./icon.png','./account.js','./estante-viva.css','./caderno.js','./caderno.css','./caderno-estante.js','./caderno-estante.css','./reading-calendar.js','./notification-delivery.js','./catalog-search.js','./auth-config.js','./recovery.js','./social.js','./apple-touch-icon.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin||/\/redefinir-senha(?:\.html)?$/.test(u.pathname)||u.pathname.endsWith('/reset-page.js')||u.pathname.endsWith('/reset-page.css'))return; // catálogos online passam direto
  e.respondWith(fetch(r).then(res=>{const copy=res.clone();caches.open(CACHE).then(c=>c.put(r,copy));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./index.html'))));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l){if('focus' in c)return c.focus()}return self.clients.openWindow('./index.html')}));
});
