const CACHE='mc-hub-v7.3';
const PUBLIC=['./','./index.html','./site.css?v=7.3','./fast.css?v=7.3','./main.js?v=7.3','./book.js?v=7.3','./staff.js?v=7.3','./staff.css?v=7.3','./reconcile.js?v=7.3','./reconcile.css?v=7.3','./fast.js?v=7.3'].map(x=>new URL(x,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PUBLIC.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('mc-hub-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const r=e.request;
 if(r.method!=='GET')return;
 if(r.mode==='navigate' && PUBLIC.slice(0,2).includes(r.url.split('?')[0])){
  e.respondWith(fetch(r,{cache:'no-store'}).then(response=>{
   if(!response.ok)throw Error();
   return response;
  }).catch(()=>caches.open(CACHE).then(c=>c.match(PUBLIC[0]))));
 }else if(PUBLIC.includes(r.url)){
  e.respondWith(caches.open(CACHE).then(c=>c.match(r)).then(response=>response||fetch(r)));
 }
});
