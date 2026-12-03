/* Strava summaries use activity-local dates and elapsed duration (including pauses). */
(function(global){
 'use strict';
 const sports={Run:'Course à pied',TrailRun:'Trail',VirtualRun:'Course à pied',Ride:'Vélo',MountainBikeRide:'VTT',GravelRide:'Vélo gravel',VirtualRide:'Vélo virtuel',EBikeRide:'Vélo électrique',EMountainBikeRide:'VTT électrique',WeightTraining:'Musculation',Workout:'Entraînement',Crossfit:'CrossFit',Swim:'Natation',Walk:'Marche',Hike:'Randonnée',Yoga:'Yoga',Pilates:'Pilates',Rowing:'Rameur',VirtualRow:'Rameur',Elliptical:'Elliptique',Soccer:'Football',Tennis:'Tennis',Badminton:'Badminton',StairStepper:'Escaliers'};
 const dayKey=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
 const dateUTC=key=>new Date(key+'T12:00:00Z');
 const shift=(key,days)=>{const d=dateUTC(key);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
 function weekStart(key){const d=dateUTC(key);return shift(key,-((d.getUTCDay()+6)%7))}
 function duration(seconds){const minutes=Math.round(seconds/60);return minutes<1?(seconds>0?'moins d’une min':'0 min'):minutes<60?minutes+' min':Math.floor(minutes/60)+' h'+(minutes%60?' '+String(minutes%60).padStart(2,'0'):'')}
 function summarize(activities,today=dayKey(new Date())) {
  const monday=weekStart(today),weeks=Array.from({length:4},(_,i)=>({start:shift(monday,-7*i),seconds:0,count:0})),seen=new Set();
  const recent=activities.filter(a=>{
   if(seen.has(a.id)||!Number.isFinite(a.duration_seconds)||a.duration_seconds<0||!/^\d{4}-\d{2}-\d{2}T/.test(a.start_date_local||''))return false;
   seen.add(a.id);const day=a.start_date_local.slice(0,10);return day>=weeks[3].start&&day<=today;
  }).sort((a,b)=>b.start_date_local.localeCompare(a.start_date_local)||b.id-a.id);
  for(const a of recent){const w=weeks.find(w=>w.start===weekStart(a.start_date_local.slice(0,10)));if(w){w.seconds+=a.duration_seconds;w.count++}}
  return {weeks,recent:recent.slice(0,8)};
 }
 const formatDate=(key,options)=>dateUTC(key).toLocaleDateString('fr-FR',{...options,timeZone:'UTC'});
 const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let currentUser=null,generation=0,busy=false,result=null,notice='',lastLoad=0;
 let callback='';
 if(global.location?.hash.startsWith('#strava=')){callback=global.location.hash.slice(8);global.history.replaceState({},'',global.location.pathname+global.location.search)}
 const callbackMessages={connected:'Strava est connecté. Vos séances sont maintenant synchronisées.',denied:'La connexion Strava a été annulée.',scope:'Pour afficher toutes vos séances, autorisez la lecture des activités, y compris les activités privées.',expired:'Le lien de connexion a expiré. Recommencez depuis les paramètres.',unavailable:'La connexion Strava n’est pas encore activée.',failed:'Strava n’a pas confirmé la connexion. Réessayez depuis les paramètres.'};
 async function invoke(action){const r=await db.functions.invoke('strava-dev',{body:{action}});if(r.error){let detail;try{detail=await r.error.context?.json()}catch{}throw new Error(detail?.message||'La connexion Strava est indisponible. Réessayez plus tard.')}return r.data}
 function render(){
  if(!global.document)return;
  const settings=document.querySelector('#stravaSettings'),dashboard=document.querySelector('#sportActivity');if(!settings||!dashboard)return;
  const connected=result?.connected===true;
  settings.innerHTML='<p class="eyebrow">VOS APPLICATIONS</p><h2>Strava</h2><p class="muted">Connectez votre compte une fois pour retrouver vos séances sur vos appareils. Vous pouvez retirer cet accès à tout moment.</p><div class="strava-actions"><button type="button" class="strava-connect" '+(busy?'disabled':'')+'>'+(connected?'Reconnecter Strava':'Connecter Strava')+'</button>'+(connected?'<button type="button" class="strava-disconnect" '+(busy?'disabled':'')+'>Déconnecter Strava</button>':'')+'</div><p role="status" class="strava-notice">'+escape(busy?'Synchronisation en cours…':notice||(connected?'Compte Strava connecté.':'Aucun compte Strava connecté.'))+'</p>';
  settings.querySelector('.strava-connect').onclick=()=>run('connect');settings.querySelector('.strava-disconnect')?.addEventListener('click',()=>run('disconnect'));
  let content='<p class="muted">'+escape(busy?'Chargement de vos séances…':notice||'Connectez Strava dans les paramètres pour afficher vos séances et votre temps de sport par semaine.')+'</p>';
  if(connected){
   const stats=summarize(result.activities||[]),max=Math.max(1,...stats.weeks.map(w=>w.seconds));
   content='<div class="sport-weeks">'+stats.weeks.map((w,i)=>'<article class="sport-week '+(!i?'current':'')+'"><span>'+(!i?'Cette semaine':formatDate(w.start,{day:'numeric',month:'short'})+' – '+formatDate(shift(w.start,6),{day:'numeric',month:'short'}))+'</span><strong>'+duration(w.seconds)+'</strong><small>'+w.count+' séance'+(w.count>1?'s':'')+'</small><div class="sport-bar" aria-hidden="true"><i style="width:'+Math.round(w.seconds/max*100)+'%"></i></div></article>').join('')+'</div><h3>Dernières séances</h3>';
   if(!stats.recent.length)content+='<p class="muted">Aucune séance enregistrée dans Strava sur ces quatre semaines.</p>';
   else {
    const days=new Map();for(const a of stats.recent){const key=a.start_date_local.slice(0,10);if(!days.has(key))days.set(key,[]);days.get(key).push(a)}
    content+='<div class="sport-days">'+[...days].map(([day,rows])=>'<div class="sport-day"><h4>'+formatDate(day,{weekday:'long',day:'numeric',month:'short'})+'</h4><ul>'+rows.map(a=>'<li><span>'+escape(sports[a.sport_type]||'Autre sport')+'</span><div class="sport-session-end"><strong>'+duration(a.duration_seconds)+'</strong><a href="https://www.strava.com/activities/'+encodeURIComponent(String(a.id))+'" target="_blank" rel="noopener noreferrer">'+'View on Strava</a></div></li>').join('')+'</ul></div>').join('')+'</div>';
   }
   content+='<p class="muted sport-note">Du lundi au dimanche · Durée totale Strava, pauses comprises · Dates locales des séances. Dernière mise à jour : '+escape(new Date(result.synced_at).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+'.</p>';
  }
  dashboard.innerHTML='<div class="sport-head"><div><p class="eyebrow">MON ACTIVITÉ SPORTIVE</p><h2>Mes séances et mon rythme</h2></div><button type="button" id="sportRefresh" '+(busy?'disabled':'')+'>'+(connected?'Actualiser':'Paramètres Strava')+'</button></div>'+content+'<p class="strava-attribution">Powered by <a href="https://www.strava.com" target="_blank" rel="noopener noreferrer">Strava</a></p>';
  dashboard.querySelector('#sportRefresh').onclick=()=>connected?run('activities'):document.querySelector('[data-view="profile"]').click();
 }
 async function run(action){
  if(!currentUser||busy)return;const version=generation;busy=true;if(action!=='activities')notice='';render();
  try{
   const response=await invoke(action);if(version!==generation)return;
   if(action==='connect'){
    const url=new URL(response.url);if(url.origin!=='https://www.strava.com'||url.pathname!=='/oauth/authorize')throw new Error('Lien de connexion invalide.');global.location.assign(url.href);return;
   }
   if(typeof response.connected!=='boolean'||!Array.isArray(response.activities))throw new Error('Réponse Strava invalide.');
   result=response;lastLoad=Date.now();if(action==='disconnect')notice='Strava est déconnecté. Les séances ne sont plus affichées.';
  }catch(error){if(version===generation){notice=error.message;if(action==='activities')result=null}}
  finally{if(version===generation){busy=false;render()}}
 }
 function setUser(id){if(id===currentUser)return;currentUser=id;generation++;busy=false;result=null;lastLoad=0;notice=callbackMessages[callback]||'';callback='';render();if(id)run('activities')}
 global.evolutionStrava={setUser,summarize,duration,weekStart};
 if(global.document){document.querySelectorAll('[data-view="dashboard"]').forEach(b=>b.addEventListener('click',()=>{if(currentUser&&Date.now()-lastLoad>300000)run('activities')}));setUser(typeof user!=='undefined'?user?.id:null)}
})(typeof window!=='undefined'?window:globalThis);
