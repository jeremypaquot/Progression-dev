// Deployed separately from production. All credentials stay on the server.
export function createStravaHandler({env,fetchImpl=fetch,now=()=>Date.now(),randomUUID=()=>crypto.randomUUID()}) {
 return async request=>{
  const appUrl=env('STRAVA_APP_URL'),supabase=env('SUPABASE_URL');
  let app;
  try {app=new URL(appUrl);if(app.protocol!=='https:'||app.search||app.hash||app.username||app.password)throw Error();} catch {return new Response(JSON.stringify({message:'La connexion Strava n’est pas encore activée.'}),{status:503,headers:{'Content-Type':'application/json'}});}
  const origin=request.headers.get('Origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS',...(origin===app.origin?{'Access-Control-Allow-Origin':origin}:{})};
  const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
  const redirect=status=>new Response(null,{status:303,headers:{Location:app.href+'#strava='+status,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
  let release=null;
  try {
   if(origin&&origin!==app.origin)return reply(403,{message:'Origine non autorisée.'});
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
   const serviceKey=env('SUPABASE_SERVICE_ROLE_KEY'),clientId=env('STRAVA_CLIENT_ID'),clientSecret=env('STRAVA_CLIENT_SECRET');
   if(!supabase||!serviceKey||!clientId||!clientSecret) return request.method==='GET'?redirect('unavailable'):reply(503,{message:'La connexion Strava n’est pas encore activée.'});
   const api=async(url,options={})=>fetchImpl(url,{...options,signal:AbortSignal.timeout(20000)});
   const rest=async(resource,method='GET',body)=>{
    const r=await api(supabase+'/rest/v1/'+resource,{method,headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)})});
    if(!r.ok)fail(503,'Le service Strava est temporairement indisponible.');
    return r.status===204?[]:r.json();
   };
   const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
   const token=async body=>{
    const r=await api('https://www.strava.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,...body}).toString()});
    if(!r.ok)fail(r.status===429?429:502,r.status===429?'Strava reçoit trop de demandes. Réessayez dans quelques minutes.':'Strava n’a pas confirmé la connexion. Reconnectez Strava depuis les paramètres.');
    const t=await r.json();if(!t.access_token||!t.refresh_token||!Number.isFinite(t.expires_at))fail(502,'Réponse Strava invalide.');return t;
   };
   const acquire=async uid=>{
    const rows=await rest('strava_connections?user_id=eq.'+uid);
    if(!rows.length)return null;
    const id=randomUUID();
    const locked=await rest('strava_connections?user_id=eq.'+uid+'&lock_until=lt.'+encodeURIComponent(new Date(now()).toISOString()),'PATCH',{lock_id:id,lock_until:new Date(now()+600000).toISOString()});
    if(!locked.length)fail(409,'Une synchronisation Strava est déjà en cours. Réessayez dans un instant.');
    release=()=>rest('strava_connections?user_id=eq.'+uid+'&lock_id=eq.'+id,'PATCH',{lock_id:null,lock_until:'1970-01-01T00:00:00Z'});
    return locked[0];
   };
   if(request.method==='GET') {
    const url=new URL(request.url),state=url.searchParams.get('state');
    if(!state||!/^[a-f0-9-]{72}$/.test(state))return redirect('expired');
    const rows=await rest('strava_oauth_states?state_hash=eq.'+await digest(state),'DELETE');
    const pending=rows[0];if(!pending||Date.parse(pending.expires_at)<=now())return redirect('expired');
    if(url.searchParams.has('error'))return redirect('denied');
    const scopes=(url.searchParams.get('scope')||'').split(/[ ,]+/);
    if(!scopes.includes('activity:read_all'))return redirect('scope');
    const code=url.searchParams.get('code');if(!code||code.length>1000)return redirect('failed');
    const existing=await acquire(pending.user_id);
    const t=await token({grant_type:'authorization_code',code});
    if(!Number.isSafeInteger(t.athlete?.id))return redirect('failed');
    const record={access_token:t.access_token,refresh_token:t.refresh_token,expires_at:t.expires_at,athlete_id:t.athlete.id};
    if(existing)await rest('strava_connections?user_id=eq.'+pending.user_id+'&lock_id=eq.'+existing.lock_id,'PATCH',record);
    else await rest('strava_connections','POST',{user_id:pending.user_id,...record});
    return redirect('connected');
   }
   if(request.method!=='POST')return reply(405,{message:'Méthode non autorisée.'});
   const authorization=request.headers.get('Authorization');
   if(!/^Bearer +\S+$/i.test(authorization||''))return reply(401,{message:'Reconnectez-vous à E-Volution.'});
   const keys=JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}'),publicKey=keys.default||env('SUPABASE_ANON_KEY');
   const auth=await api(supabase+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:authorization}});
   if(!auth.ok)return reply(401,{message:'Reconnectez-vous à E-Volution.'});
   const user=await auth.json();if(!/^[a-f0-9-]{36}$/.test(user.id||''))return reply(401,{message:'Session invalide.'});
   let body;try{body=await request.json()}catch{return reply(400,{message:'Demande invalide.'})}
   if(body.action==='connect') {
    const state=randomUUID()+randomUUID();
    await rest('strava_oauth_states?user_id=eq.'+user.id,'DELETE');
    await rest('strava_oauth_states?expires_at=lt.'+encodeURIComponent(new Date(now()).toISOString()),'DELETE');
    await rest('strava_oauth_states','POST',{state_hash:await digest(state),user_id:user.id,expires_at:new Date(now()+600000).toISOString()});
    const url=new URL('https://www.strava.com/oauth/authorize');
    url.search=new URLSearchParams({client_id:clientId,redirect_uri:supabase+'/functions/v1/strava-dev',response_type:'code',approval_prompt:'auto',scope:'activity:read_all',state}).toString();
    return reply(200,{url:url.href});
   }
   if(!['activities','disconnect'].includes(body.action))return reply(400,{message:'Action inconnue.'});
   const connection=await acquire(user.id);
   if(!connection)return reply(200,{connected:false,activities:[]});
   if(connection.expires_at<=Math.floor(now()/1000)+60){
    const t=await token({grant_type:'refresh_token',refresh_token:connection.refresh_token});
    Object.assign(connection,{access_token:t.access_token,refresh_token:t.refresh_token,expires_at:t.expires_at});
    await rest('strava_connections?user_id=eq.'+user.id+'&lock_id=eq.'+connection.lock_id,'PATCH',{access_token:t.access_token,refresh_token:t.refresh_token,expires_at:t.expires_at});
   }
   if(body.action==='disconnect') {
    const r=await api('https://www.strava.com/oauth/deauthorize',{method:'POST',headers:{Authorization:'Bearer '+connection.access_token}});
    if(!r.ok&&r.status!==401)fail(502,'Strava n’a pas confirmé la déconnexion. Réessayez.');
    await rest('strava_connections?user_id=eq.'+user.id+'&lock_id=eq.'+connection.lock_id,'DELETE');
    return reply(200,{connected:false,activities:[]});
   }
   const activities=new Map(),after=Math.floor(now()/1000)-35*86400;
   for(let page=1;page<=20;page++) {
    const r=await api('https://www.strava.com/api/v3/athlete/activities?after='+after+'&per_page=200&page='+page,{headers:{Authorization:'Bearer '+connection.access_token}});
    if(r.status===401)fail(401,'La connexion Strava a expiré. Reconnectez Strava depuis les paramètres.');
    if(r.status===429)fail(429,'Limite Strava atteinte. Réessayez dans quelques minutes.');
    if(!r.ok)fail(502,'Impossible de récupérer les séances Strava. Réessayez plus tard.');
    const rows=await r.json();if(!Array.isArray(rows))fail(502,'Réponse Strava invalide.');
    for(const a of rows){
     if(!Number.isSafeInteger(a.id)||!/^\d{4}-\d{2}-\d{2}T/.test(a.start_date_local)||!Number.isFinite(a.elapsed_time)||a.elapsed_time<0)continue;
     activities.set(a.id,{id:a.id,sport_type:String(a.sport_type||a.type||'Workout').slice(0,80),start_date_local:a.start_date_local,duration_seconds:a.elapsed_time});
    }
    if(rows.length<200)break;
    if(page===20)fail(502,'Trop de séances pour un bilan complet. Réessayez plus tard.');
   }
   return reply(200,{connected:true,activities:[...activities.values()],synced_at:new Date(now()).toISOString()});
  } catch(error) {
   if(request.method==='GET')return redirect('failed');
   return reply(error.status||502,{message:error.status?error.message:'La synchronisation Strava est indisponible. Réessayez.'});
  } finally {if(release)try{await release()}catch{/* The lease also expires automatically. */}}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createStravaHandler({env:name=>Deno.env.get(name)}));
