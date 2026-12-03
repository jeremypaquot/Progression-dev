const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
test('manifest paths stay in app scope and PNG icons match their declared size',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
  assert.equal(manifest.display,'standalone');
  for(const name of ['id','start_url','scope'])assert.equal(manifest[name],'./');
  assert.ok(manifest.icons.some(icon=>icon.sizes==='192x192'));
  assert.ok(manifest.icons.some(icon=>icon.sizes==='512x512'&&icon.purpose==='maskable'));
  for(const icon of [...manifest.icons,{src:'static/icons/apple-touch-icon.png',sizes:'180x180'}]){
    const png=fs.readFileSync(path.join(root,icon.src)),[w,h]=icon.sizes.split('x').map(Number);
    assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  }
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.match(html,/rel="manifest" href="manifest.webmanifest"/);assert.match(html,/rel="apple-touch-icon"/);
});
function worker(){
  const listeners={},deleted=[],cached=[];let claimCount=0;
  const context=vm.createContext({URL,Response,
    self:{location:{href:'https://example.com/Progression/sw.js'},addEventListener:(name,fn)=>listeners[name]=fn,clients:{claim:async()=>claimCount++}},
    caches:{open:async()=>({addAll:async urls=>cached.push(...urls)}),keys:async()=>['e-volution-pwa-/Progression/-v0','e-volution-pwa-/OtherApp/-v0','unrelated-cache'],delete:async key=>deleted.push(key),match:async()=>new Response('offline')},
    fetch:async()=>{throw new Error('offline')}
  });
  vm.runInContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),context);
  return {listeners,deleted,cached,claimCount:()=>claimCount};
}
test('worker caches only public offline assets and only removes its own older caches',async()=>{
  const s=worker();let pending;
  s.listeners.install({waitUntil:value=>pending=value});await pending;
  assert.ok(s.cached.includes('https://example.com/Progression/offline.html'));
  assert.ok(s.cached.every(url=>url.endsWith('offline.html')||url.includes('/static/icons/')));
  s.listeners.activate({waitUntil:value=>pending=value});await pending;
  assert.deepEqual(s.deleted,['e-volution-pwa-/Progression/-v0']);assert.equal(s.claimCount(),1);
});
test('worker bypasses APIs, writes, app scripts and unrelated sites',()=>{
  const s=worker();let intercepted=0;
  for(const request of [
    {url:'https://example.supabase.co/rest/v1/profiles',method:'GET',mode:'cors'},
    {url:'https://example.com/Progression/rpc',method:'POST',mode:'cors'},
    {url:'https://example.com/OtherApp/',method:'GET',mode:'navigate'},
    {url:'https://example.com/Progression/static/app.js',method:'GET',mode:'cors'}
  ])s.listeners.fetch({request,respondWith:()=>intercepted++});
  assert.equal(intercepted,0);
});
test('offline navigation gets fallback without caching authentication query parameters',async()=>{
  const s=worker();let response;
  s.listeners.fetch({request:{url:'https://example.com/Progression/?code=private-auth-code',method:'GET',mode:'navigate'},respondWith:value=>response=value});
  assert.equal(await (await response).text(),'offline');assert.equal(s.cached.length,0);
});
function ui({ios=false,standalone=false}={}){
  const events={},elements={},registrations=[];
  const node=id=>elements[id]||=( {hidden:true,addEventListener(name,fn){this[name]=fn}} );
  node('#pwaInstallButton').hidden=true;
  const context=vm.createContext({document:{querySelector:node},navigator:{userAgent:ios?'iPhone':'Android',platform:'',maxTouchPoints:0,serviceWorker:{register:async(...args)=>registrations.push(args)}},window:{isSecureContext:true,matchMedia:()=>({matches:standalone,addEventListener(){}}),addEventListener:(name,fn)=>events[name]=fn},console});
  vm.runInContext(fs.readFileSync(path.join(root,'static/pwa.js'),'utf8'),context);
  return {events,elements,registrations};
}
test('iPhone gets Safari steps while an installed app hides the invitation',()=>{
  const iphone=ui({ios:true});assert.equal(iphone.elements['#pwaInstall'].hidden,false);assert.match(iphone.elements['#pwaHelp'].textContent,/Safari.*Partager.*écran d’accueil/);
  const installed=ui({ios:true,standalone:true});assert.equal(installed.elements['#pwaInstall'].hidden,true);
});
test('installation help belongs only to the end of the dashboard',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const dashboard=html.slice(html.indexOf('<section id="dashboard"'),html.indexOf('<section id="entry"'));
  assert.match(dashboard,/<section id="summary"[^>]*><\/section><aside id="pwaInstall"/);
  assert.equal((html.match(/id="pwaInstall"/g)||[]).length,1);
  assert.doesNotMatch(html,/id="pwaDismiss"/);
});
test('Android install prompt requires a tap and is consumed once',async()=>{
  const s=ui();let prompts=0;
  s.events.beforeinstallprompt({preventDefault(){},prompt:async()=>prompts++,userChoice:Promise.resolve({outcome:'accepted'})});
  assert.equal(prompts,0);assert.equal(s.elements['#pwaInstallButton'].hidden,false);
  await s.elements['#pwaInstallButton'].click();await s.elements['#pwaInstallButton'].click();
  assert.equal(prompts,1);assert.equal(s.elements['#pwaInstall'].hidden,true);
  s.events.load();await Promise.resolve();
  assert.equal(s.registrations[0][0],'./sw.js');assert.equal(s.registrations[0][1].scope,'./');
});
