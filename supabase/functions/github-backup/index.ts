const ADMIN_USER_ID="46e0ea28-dd26-4903-9b4d-2fce19145292";
const REPOSITORY="jeremypaquot/Porgression-svg";
const APP_ORIGIN="https://jeremypaquot.github.io";

// The handler receives only the caller's session. Backup data and the GitHub
// credential are read on the server and never accepted from the browser.
export function createBackupHandler({env,fetchImpl=fetch,randomUUID=()=>crypto.randomUUID()}){
  return async request=>{
    const origin=request.headers.get("Origin");
    const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",...(origin===APP_ORIGIN?{"Access-Control-Allow-Origin":origin}:{}),"Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
    const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
    const fail=(status,message)=>reply(status,{ok:false,message});
    if(origin&&origin!==APP_ORIGIN)return fail(403,"Origine non autorisée.");
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
    if(request.method!=="POST")return fail(405,"Méthode non autorisée.");
    const authorization=request.headers.get("Authorization");
    if(!/^Bearer\s+\S+$/i.test(authorization||""))return fail(401,"Reconnecte-toi à E-Volution avant de sauvegarder.");
    try{
      const supabaseUrl=env("SUPABASE_URL");
      const keys=JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS")||"{}");
      const publishableKey=keys.default||env("SUPABASE_ANON_KEY");
      if(!supabaseUrl||!publishableKey)return fail(503,"La sauvegarde automatique n’est pas encore activée côté serveur.");
      const supabaseHeaders={apikey:publishableKey,Authorization:authorization};
      const auth=await fetchImpl(supabaseUrl+"/auth/v1/user",{headers:supabaseHeaders,signal:AbortSignal.timeout(30000)});
      if(!auth.ok)return fail(401,"Reconnecte-toi à E-Volution avant de sauvegarder.");
      const user=await auth.json();
      if(user.id!==ADMIN_USER_ID)return fail(403,"Cette sauvegarde est réservée au compte administrateur.");
      const token=env("GITHUB_BACKUP_TOKEN");
      if(!token)return fail(503,"La sauvegarde automatique n’est pas encore activée côté serveur.");
      const githubHeaders={Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2026-03-10"};
      const githubUrl="https://api.github.com/repos/"+REPOSITORY;
      const repository=await fetchImpl(githubUrl,{headers:githubHeaders,signal:AbortSignal.timeout(30000)});
      if(!repository.ok)return fail(502,"Le serveur n’a pas accès au dépôt GitHub. Son autorisation doit être vérifiée.");
      const metadata=await repository.json();
      if(metadata.private!==true||metadata.full_name?.toLowerCase()!==REPOSITORY.toLowerCase())return fail(409,"Le dépôt de sauvegarde doit rester privé.");
      // Use the administrator's JWT, so the existing RPC also checks auth.uid().
      const snapshot=await fetchImpl(supabaseUrl+"/rest/v1/rpc/create_manual_backup",{method:"POST",headers:{...supabaseHeaders,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(30000)});
      if(!snapshot.ok)return fail(502,"Impossible de créer l’instantané des données. Réessaie plus tard.");
      const backup=await snapshot.json();
      if(!backup||!Number.isFinite(Date.parse(backup.created_at))||!Array.isArray(backup.profiles)||!Array.isArray(backup.measurements))return fail(502,"Le contenu de la sauvegarde est invalide.");
      const payload={version:1,created_at:backup.created_at,profiles:backup.profiles,measurements:backup.measurements};
      const bytes=new TextEncoder().encode(JSON.stringify(payload,null,2));
      // Leave headroom for Base64 and the Edge Function memory limit.
      if(bytes.length>20*1024*1024)return fail(413,"La sauvegarde est trop volumineuse pour l’envoi direct. Utilise le téléchargement manuel.");
      let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
      const stamp=new Date(payload.created_at).toISOString().replace(/[:.]/g,"-");
      const path="sauvegardes/e-volution-sauvegarde-"+stamp+"-"+randomUUID()+".json";
      const upload=await fetchImpl(githubUrl+"/contents/"+path,{method:"PUT",headers:{...githubHeaders,"Content-Type":"application/json"},body:JSON.stringify({message:"Sauvegarde E-Volution du "+payload.created_at,content:btoa(binary)}),signal:AbortSignal.timeout(30000)});
      if(upload.status!==201)return fail(502,"GitHub n’a pas confirmé la sauvegarde. Vérifie le dépôt avant de réessayer.");
      return reply(200,{ok:true,path,created_at:payload.created_at});
    }catch(error){
      return fail(502,error?.name==="TimeoutError"?"Le délai de sauvegarde est dépassé. Vérifie le dépôt avant de réessayer.":"Le service de sauvegarde est indisponible. Vérifie le dépôt avant de réessayer.");
    }
  };
}

if(typeof Deno!=="undefined")Deno.serve(createBackupHandler({env:name=>Deno.env.get(name)}));
