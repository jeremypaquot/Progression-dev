const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../static/app.js'),'utf8');
const backupSource=source.slice(source.indexOf('let backupBusy='),source.indexOf('function renderProfile()'));
function client(){
  const elements=new Map(),notices=[],downloads=[],calls=[];
  const element=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false});return elements.get(id)};
  const context=vm.createContext({user:{id:'admin'},ADMIN_USER_ID:'admin',$:element,
    document:{querySelectorAll:()=>[element('#manualBackup'),element('#githubBackup')],createElement:()=>({click(){downloads.push(this.download)}})},
    db:{functions:{invoke:async(name,options)=>{calls.push({name,options});return {data:{ok:true,path:'sauvegardes/e-volution-sauvegarde-example.json'}}}},rpc:async()=>({data:{created_at:'2026-12-01T14:00:00Z',profiles:[],measurements:[]}})},
    message:(id,text,kind)=>notices.push({text,kind}),Blob,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:fn=>fn()});
  vm.runInContext(backupSource,context);
  return {context,elements,notices,downloads,calls,run:code=>vm.runInContext(code,context)};
}
test('one click calls server without a GitHub form, credential or browser upload',async()=>{
  const s=client();s.run('renderBackup()');
  const html=s.elements.get('#adminBackup').innerHTML;
  assert.ok(html.indexOf('id="manualBackup"')<html.indexOf('id="githubBackup"'));
  assert.doesNotMatch(html,/<form|<input|jeton|Connecter et sauvegarder/i);
  await s.elements.get('#githubBackup').onclick();
  assert.equal(s.calls.length,1);assert.equal(s.calls[0].name,'github-backup');
  assert.equal(JSON.stringify(s.calls[0].options),'{"body":{}}');
  assert.equal(s.downloads.length,0);assert.match(s.notices.at(-1).text,/JSON sauvegardé/);
  assert.doesNotMatch(source,/githubBackupToken|githubBackupRequest|api\.github\.com|personal-access-tokens/);
});
test('double click and non-administrator do not start extra work',async()=>{
  const s=client();await Promise.all([s.run('createGithubBackup()'),s.run('createGithubBackup()')]);
  assert.equal(s.calls.length,1);s.run('user={id:"other"};renderBackup()');await s.run('createGithubBackup()');
  assert.equal(s.calls.length,1);assert.equal(s.elements.get('#adminBackup').hidden,true);
});
test('server errors restore buttons and explain missing setup without requesting a token',async()=>{
  const s=client();s.context.db.functions.invoke=async()=>({error:{context:{json:async()=>({message:'La sauvegarde automatique n’est pas encore activée côté serveur.'})}}});
  await s.run('createGithubBackup()');assert.equal(s.run('backupBusy'),false);
  assert.equal(s.elements.get('#githubBackup').disabled,false);assert.equal(s.notices.at(-1).kind,'error');
  assert.match(s.notices.at(-1).text,/côté serveur/);
});
test('no false success when server reply is malformed or session ends',async()=>{
  const s=client();s.context.db.functions.invoke=async()=>({data:{ok:false}});
  await s.run('createGithubBackup()');assert.match(s.notices.at(-1).text,/pas été confirmée/);
  s.context.db.functions.invoke=async()=>{s.run('user=null');return {data:{ok:true,path:'sauvegardes/e-volution-sauvegarde-example.json'}}};
  await s.run('createGithubBackup()');assert.doesNotMatch(s.notices.at(-1).text,/JSON sauvegardé/);
});
test('manual download still works and handles errors',async()=>{
  const s=client();await s.run('createManualBackup()');
  assert.deepEqual(s.downloads,['e-volution-sauvegarde-2026-12-01T14-00-00-000Z.json']);assert.equal(s.calls.length,0);
  s.context.db.rpc=async()=>{throw new Error('Connexion coupée')};await s.run('createManualBackup()');
  assert.equal(s.run('backupBusy'),false);assert.match(s.notices.at(-1).text,/Connexion coupée/);
});

const serverSource=fs.readFileSync(path.join(__dirname,'../supabase/functions/github-backup/index.ts'),'utf8');
const handlerModule=import('data:text/javascript;base64,'+Buffer.from(serverSource).toString('base64'));
async function server({userId='46e0ea28-dd26-4903-9b4d-2fce19145292',isPrivate=true,secret='server-only-secret',uploadStatus=201,authStatus=200,rpcStatus=200}={}){
  const {createBackupHandler}=await handlerModule,calls=[];
  const backup={created_at:'2026-12-01T14:00:00Z',profiles:[{display_name:'Jérémy 🏃'}],measurements:[{weight:80}]};
  const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEYS:'{"default":"public-key"}',GITHUB_BACKUP_TOKEN:secret};
  const handler=createBackupHandler({env:name=>env[name],randomUUID:()=> 'unique-id',fetchImpl:async(url,options)=>{
    calls.push({url,options});
    if(url.endsWith('/auth/v1/user'))return Response.json({id:userId},{status:authStatus});
    if(url.endsWith('/rest/v1/rpc/create_manual_backup'))return Response.json(backup,{status:rpcStatus});
    if(url.includes('/contents/'))return Response.json({},{status:uploadStatus});
    return Response.json({private:isPrivate,full_name:'jeremypaquot/Porgression-svg'});
  }});
  const request=(options={})=>new Request('https://example.supabase.co/functions/v1/github-backup',{method:'POST',headers:{Origin:'https://jeremypaquot.github.io',Authorization:'Bearer user-session'},...options});
  return {handler,request,calls,backup};
}
test('server uploads exact UTF-8 snapshot and returns only confirmation',async()=>{
  const s=await server(),response=await s.handler(s.request()),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.ok,true);assert.match(body.path,/^sauvegardes\/e-volution-sauvegarde-.*unique-id.json$/);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://jeremypaquot.github.io');
  const upload=s.calls.at(-1),payload=JSON.parse(upload.options.body);
  assert.equal(upload.options.headers.Authorization,'Bearer server-only-secret');
  assert.deepEqual(JSON.parse(Buffer.from(payload.content,'base64').toString('utf8')),{version:1,...s.backup});
  assert.equal(s.calls.find(call=>call.url.includes('/rpc/')).options.headers.Authorization,'Bearer user-session');
  assert.equal(payload.sha,undefined);assert.equal(payload.branch,undefined);
  assert.doesNotMatch(JSON.stringify(body),/server-only-secret|user-session|profiles|measurements/);
});
test('server rejects missing or invalid sessions and non-admin callers before GitHub or data access',async()=>{
  const s=await server();assert.equal((await s.handler(s.request({headers:{}}))).status,401);assert.equal(s.calls.length,0);
  const invalid=await server({authStatus:401});assert.equal((await invalid.handler(invalid.request())).status,401);assert.equal(invalid.calls.length,1);
  const other=await server({userId:'other'});assert.equal((await other.handler(other.request())).status,403);assert.equal(other.calls.length,1);
});
test('server handles CORS preflight and refuses other origins and HTTP methods',async()=>{
  const s=await server();assert.equal((await s.handler(s.request({method:'OPTIONS'}))).status,204);
  assert.equal((await s.handler(s.request({method:'GET'}))).status,405);
  assert.equal((await s.handler(s.request({headers:{Origin:'https://other.example',Authorization:'Bearer user-session'}}))).status,403);
  assert.equal(s.calls.length,0);
});
test('server requires private destination and configured secret before creating snapshot',async()=>{
  const publicRepo=await server({isPrivate:false});assert.equal((await publicRepo.handler(publicRepo.request())).status,409);assert.equal(publicRepo.calls.length,2);
  const missing=await server({secret:''});assert.equal((await missing.handler(missing.request())).status,503);assert.equal(missing.calls.length,1);
});
test('server does not upload a failed snapshot or claim success after GitHub rejection',async()=>{
  const failed=await server({rpcStatus:403});assert.equal((await failed.handler(failed.request())).status,502);assert.equal(failed.calls.length,3);
  const rejected=await server({uploadStatus:403});const response=await rejected.handler(rejected.request());
  assert.equal(response.status,502);assert.equal((await response.json()).ok,false);
});
