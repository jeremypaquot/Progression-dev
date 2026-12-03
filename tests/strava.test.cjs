const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const root=path.join(__dirname,'..');
const clientSource=fs.readFileSync(path.join(root,'static/strava.js'),'utf8');
const backendSource=fs.readFileSync(path.join(root,'supabase/functions/strava-dev/index.ts'),'utf8');
const uid='11111111-1111-4111-8111-111111111111';
const now=Date.parse('2026-12-03T12:00:00Z');
function summary(){const c=vm.createContext({});vm.runInContext(clientSource,c);return c.evolutionStrava}
function activity(id,date,seconds=1800,sport='Run'){return {id,start_date_local:date+'T10:00:00Z',duration_seconds:seconds,sport_type:sport}}
test('Monday boundaries, Sunday, year changes and daylight savings use activity-local dates',()=>{
 const s=summary();assert.equal(s.weekStart('2027-01-03'),'2026-12-28');assert.equal(s.weekStart('2026-03-29'),'2026-03-23');assert.equal(s.weekStart('2026-03-30'),'2026-03-30');
 const r=s.summarize([activity(1,'2026-11-30',2700),activity(2,'2026-11-30',3600,'WeightTraining'),activity(3,'2026-11-29',1200),activity(4,'2026-12-04'),activity(5,'2026-10-01')],'2026-12-03');
 assert.equal(r.weeks[0].seconds,6300);assert.equal(r.weeks[0].count,2);assert.equal(r.weeks[1].seconds,1200);assert.equal(r.recent.length,3);assert.equal(s.duration(6300),'1 h 45');
});
test('empty weeks, duplicates, invalid durations and latest eight sessions',()=>{
 const s=summary(),a=activity(1,'2026-12-01');const r=s.summarize([a,a,{...a,id:2,duration_seconds:-1},{...a,id:3,start_date_local:null}],'2026-12-03');assert.equal(r.weeks[0].count,1);assert.equal(r.weeks[3].seconds,0);
 assert.equal(s.summarize(Array.from({length:12},(_,i)=>activity(i,'2026-12-01')),'2026-12-03').recent.length,8);assert.equal(s.duration(0),'0 min');assert.equal(s.duration(30),'1 min');assert.equal(s.duration(3600),'1 h');
});
function fixture(options={}){
 const calls=[],writes=[];let connection=options.noConnection?null:{user_id:uid,athlete_id:99,access_token:'access-private',refresh_token:'refresh-private',expires_at:Math.floor(now/1000)+(options.expired?-10:3600),lock_id:null,lock_until:'1970-01-01T00:00:00Z'};let stateRow=null;
 const envValues={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-secret',SUPABASE_ANON_KEY:'publishable',STRAVA_CLIENT_ID:'123',STRAVA_CLIENT_SECRET:'strava-secret',STRAVA_APP_URL:'https://example.com/Progression-dev/',...options.env};
 const fetchImpl=async(url,init={})=>{
  const u=new URL(url),method=init.method||'GET',body=init.body?Object.fromEntries(new URLSearchParams(init.body)):null;calls.push({url,method,init});
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  if(u.pathname==='/auth/v1/user')return json(options.badAuth?{}:{id:uid},options.badAuth?401:200);
  if(u.pathname.startsWith('/rest/v1/')){
   assert.equal(init.headers.apikey,'server-secret');const table=u.pathname.split('/').at(-1);const value=init.body?JSON.parse(init.body):null;
   if(table==='strava_oauth_states'){
    if(method==='POST'){stateRow=value;return json([value])}
    if(method==='DELETE'){if(u.searchParams.has('state_hash')){const row=stateRow?.state_hash===u.searchParams.get('state_hash').slice(3)?stateRow:null;stateRow=null;return json(row?[row]:[])}stateRow=null;return json([])}
   }
   assert.equal(table,'strava_connections');assert.equal(u.searchParams.get('user_id')||('eq.'+value?.user_id),'eq.'+uid);
   if(method==='GET')return json(connection?[connection]:[]);
   if(method==='PATCH'){
    if(u.searchParams.has('lock_until')&&options.locked)return json([]);
    writes.push(value);if(!connection||u.searchParams.has('lock_id')&&u.searchParams.get('lock_id')!=='eq.'+connection.lock_id)return json([]);
    connection={...connection,...value};return json([connection]);
   }
   if(method==='POST'){connection=value;return json([value],201)}
   if(method==='DELETE'){connection=null;return json([])}
  }
  if(u.pathname==='/oauth/token'){
   assert.equal(body.client_secret,'strava-secret');return json(options.tokenFailure?{}:{access_token:'new-access',refresh_token:'rotated-refresh',expires_at:Math.floor(now/1000)+3600,athlete:{id:99}},options.tokenFailure?400:200);
  }
  if(u.pathname==='/oauth/deauthorize')return json({},options.revokeFailure?500:200);
  if(u.pathname==='/api/v3/athlete/activities'){
   if(options.rateLimit)return json({},429);
   const rows=options.pages?.[Number(u.searchParams.get('page'))-1]||[];
   return json(rows.map(a=>({id:a.id,sport_type:a.sport_type,start_date_local:a.start_date_local,elapsed_time:a.duration_seconds,name:'private activity',map:{polyline:'private-route'}})));
  }
  throw Error('Unexpected request '+url);
 };
 const c=vm.createContext({Request,Response,URL,URLSearchParams,AbortSignal,TextEncoder,crypto:webcrypto});vm.runInContext(backendSource.replace('export function','function'),c);
 const handler=c.createStravaHandler({env:name=>envValues[name],fetchImpl,now:()=>now,randomUUID:()=>webcrypto.randomUUID()});
 const post=(action,headers={Authorization:'Bearer session',Origin:'https://example.com'})=>handler(new Request('https://test.supabase.co/functions/v1/strava-dev',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({action})}));
 return {handler,post,calls,writes,getConnection:()=>connection,getState:()=>stateRow};
}
test('missing sessions and invalid auth are rejected before private data is read',async()=>{
 for(const f of [fixture(),fixture({badAuth:true})]){const r=await f.post('activities',f.calls.length?undefined:{});assert.equal(r.status,401);assert.equal(f.calls.filter(x=>x.url.includes('/rest/')).length,0)}
 const f=fixture({badAuth:true});assert.equal((await f.post('activities')).status,401);assert.equal(f.calls.length,1);
});
test('CORS, unsupported methods and configuration errors do not disclose secrets',async()=>{
 const f=fixture();assert.equal((await f.post('connect',{Origin:'https://evil.example',Authorization:'Bearer session'})).status,403);assert.equal(f.calls.length,0);
 const options=await f.handler(new Request('https://test.supabase.co/functions/v1/strava-dev',{method:'OPTIONS',headers:{Origin:'https://example.com'}}));assert.equal(options.status,204);assert.equal(options.headers.get('Access-Control-Allow-Origin'),'https://example.com');
 const r=await fixture({env:{STRAVA_CLIENT_SECRET:''}}).post('connect');assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/server-secret|strava-secret/);
});
test('OAuth state is hashed, bound to authenticated user, short-lived and consumed once',async()=>{
 const f=fixture({noConnection:true}),r=await f.post('connect');const url=new URL((await r.json()).url),state=url.searchParams.get('state');
 assert.equal(url.origin,'https://www.strava.com');assert.equal(url.searchParams.get('scope'),'activity:read_all');assert.equal(f.getState().user_id,uid);assert.notEqual(f.getState().state_hash,state);assert.equal(Date.parse(f.getState().expires_at)-now,600000);
 const callback='https://test.supabase.co/functions/v1/strava-dev?'+new URLSearchParams({state,code:'one-use',scope:'read,activity:read_all'});
 const response=await f.handler(new Request(callback));assert.equal(response.status,303);assert.equal(response.headers.get('Location'),'https://example.com/Progression-dev/#strava=connected');assert.equal(f.getConnection().refresh_token,'rotated-refresh');assert.equal((await f.handler(new Request(callback))).headers.get('Location'),'https://example.com/Progression-dev/#strava=expired');
});
test('refused permissions and forged OAuth state never exchange a code',async()=>{
 for(const params of [{error:'access_denied'},{code:'x',scope:'read'}]){const f=fixture();const state=new URL((await (await f.post('connect')).json()).url).searchParams.get('state');const r=await f.handler(new Request('https://test.supabase.co/functions/v1/strava-dev?'+new URLSearchParams({state,...params})));assert.match(r.headers.get('Location'),/#strava=(denied|scope)$/);assert.equal(f.calls.filter(x=>x.url.includes('/oauth/token')).length,0)}
 const f=fixture();await f.handler(new Request('https://test.supabase.co/functions/v1/strava-dev?state=bad&code=x'));assert.equal(f.calls.length,0);
});
test('expired access is refreshed once and rotated credentials are saved only server-side',async()=>{
 const f=fixture({expired:true,pages:[[activity(1,'2026-12-01',3600)]]}),r=await f.post('activities'),body=await r.json();assert.equal(r.status,200);assert.equal(body.connected,true);assert.equal(body.activities[0].duration_seconds,3600);assert.equal(f.getConnection().refresh_token,'rotated-refresh');assert.equal(f.calls.filter(x=>x.url.includes('/oauth/token')).length,1);assert.doesNotMatch(JSON.stringify(body),/token|secret|private|polyline/);assert.equal(f.getConnection().lock_id,null);
});
test('pagination includes all sessions, deduplicates IDs and handles empty account',async()=>{
 const first=Array.from({length:200},(_,i)=>activity(i,'2026-12-01',60));const f=fixture({pages:[first,[first[0],activity(201,'2026-12-01',120)]]});const body=await (await f.post('activities')).json();assert.equal(body.activities.length,201);assert.equal(body.activities.reduce((sum,a)=>sum+a.duration_seconds,0),12120);
 assert.deepEqual((await (await fixture({noConnection:true}).post('activities')).json()).activities,[]);
});
test('rate limits, refresh failure and concurrent calls never produce false totals',async()=>{
 for(const options of [{rateLimit:true},{expired:true,tokenFailure:true},{locked:true}]){const f=fixture(options),r=await f.post('activities');assert.ok(r.status>=400);const body=await r.json();assert.equal(body.activities,undefined);assert.doesNotMatch(JSON.stringify(body),/access-private|refresh-private|server-secret/)}
});
test('disconnect revokes Strava then removes credentials, failures retain connection for retry',async()=>{
 const f=fixture();assert.equal((await f.post('disconnect')).status,200);assert.equal(f.getConnection(),null);assert.ok(f.calls.some(x=>x.url.endsWith('/oauth/deauthorize')));
 const failed=fixture({revokeFailure:true});assert.equal((await failed.post('disconnect')).status,502);assert.ok(failed.getConnection());
});
test('tokens are inaccessible to browser roles and widget is directly before recap',()=>{
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/20261203120000_strava.sql'),'utf8');assert.equal((sql.match(/enable row level security/g)||[]).length,2);assert.equal((sql.match(/revoke all .* from public, anon, authenticated/g)||[]).length,2);
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.match(html,/id="sportActivity"[^>]*><\/section><section id="summary"/);assert.doesNotMatch(html,/static\/strava.js/);assert.doesNotMatch(clientSource,/client_secret|refresh_token|service_role/);
});

function browserClient(){
 const buttons=new Map();const button=key=>{if(!buttons.has(key))buttons.set(key,{onclick:null,addEventListener:(event,fn)=>buttons.get(key).onclick=fn});return buttons.get(key)};
 const elements=new Map(['#stravaSettings','#sportActivity'].map(key=>[key,{innerHTML:'',querySelector:selector=>button(key+selector)}]));const pending=[];
 const c=vm.createContext({URL,Date,document:{querySelector:key=>elements.get(key),querySelectorAll:()=>[]},db:{functions:{invoke:(name,options)=>new Promise(resolve=>pending.push({action:options.body.action,resolve}))}}});
 vm.runInContext(clientSource,c);return {client:c.evolutionStrava,pending,buttons,elements};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const payload=(activities=[])=>({data:{connected:true,activities,synced_at:'2026-12-03T12:00:00Z'}});
test('account switches and logout never show another user’s pending Strava result',async()=>{
 const s=browserClient();s.client.setUser('A');assert.equal(s.pending.length,1);s.client.setUser('B');assert.equal(s.pending.length,2);
 s.pending[1].resolve(payload([activity(20,'2026-12-03',60,'Run')]));await tick();
 s.pending[0].resolve(payload([activity(10,'2026-12-03',3600,'WeightTraining')]));await tick();
 const html=s.elements.get('#sportActivity').innerHTML;assert.match(html,/Course à pied/);assert.doesNotMatch(html,/Musculation/);
 s.client.setUser(null);assert.doesNotMatch(s.elements.get('#sportActivity').innerHTML,/Course à pied|View on Strava/);
});
test('double click does not fetch twice and failures do not display a false zero week',async()=>{
 const s=browserClient();s.client.setUser('A');s.pending[0].resolve(payload([]));await tick();
 assert.match(s.elements.get('#sportActivity').innerHTML,/Aucune séance/);
 s.buttons.get('#sportActivity#sportRefresh').onclick();s.buttons.get('#sportActivity#sportRefresh').onclick();assert.equal(s.pending.length,2);
 s.pending[1].resolve({error:{context:{json:async()=>({message:'Limite Strava atteinte.'})}}});await tick();
 assert.match(s.elements.get('#sportActivity').innerHTML,/Limite Strava/);assert.doesNotMatch(s.elements.get('#sportActivity').innerHTML,/sport-week|0 min/);
});
