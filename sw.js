const ROOT=new URL('./',self.location.href);
const PREFIX='e-volution-pwa-'+ROOT.pathname+'-';
const CACHE=PREFIX+'v1';
const OFFLINE=new URL('offline.html',ROOT).href;
const PUBLIC_ASSETS=['offline.html','static/icons/icon-192.png','static/icons/icon-512.png','static/icons/icon-maskable-512.png','static/icons/apple-touch-icon.png'].map(path=>new URL(path,ROOT).href);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(PUBLIC_ASSETS)));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  // Auth, measurements, backups and every cross-origin API call stay online.
  // Never cache navigation URLs: they may carry sign-in or password-reset codes.
  if(request.method!=='GET'||url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname))return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=>await caches.match(OFFLINE)||new Response('Connexion Internet nécessaire pour ouvrir E-Volution.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
  }else if(PUBLIC_ASSETS.includes(url.href)){
    event.respondWith(caches.match(request).then(cached=>cached||fetch(request)));
  }
});
