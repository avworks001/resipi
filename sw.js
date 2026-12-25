const V='resipi-1.3',Q='?v=1.3';
const SHELL=['./','index.html','style.css'+Q,'config.js'+Q,'parse.js'+Q,'app.js'+Q,'gcash_qr.png','manifest.json','icon-192.png','icon-512.png'];
// always ask the server for app files, never the browser's own older copy
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('resipi-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin===location.origin){
    if(u.pathname.endsWith('version.json'))return;
    e.respondWith(fetch(r.url,{cache:'no-cache'}).then(res=>{if(res.ok){const c=res.clone();e.waitUntil(caches.open(V).then(x=>x.put(r.url,c)))}return res}).catch(()=>caches.open(V).then(c=>c.match(r.url).then(m=>m||(r.mode==='navigate'?c.match('index.html'):undefined)||Response.error()))));
  }else if(/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host)){
    e.respondWith(caches.open(V).then(c=>c.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const k=res.clone();e.waitUntil(c.put(r,k))}return res}))));
  }
});
