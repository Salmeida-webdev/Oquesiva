import {handle,scheduled} from './api.js';
import {hash} from './security.js';
import schema from '../migrations/0001_schema.sql';
import seed from '../migrations/0002_demo.sql';
import {roles} from './catalog.js';
const corsHeaders=origin=>({'Access-Control-Allow-Origin':origin||'null','Vary':'Origin','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Webhook-Signature','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'});
function allowed(req,env){let o=req.headers.get('Origin');return (env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).includes(o)?o:null}
function reply(req,env,data,status=200){return new Response(JSON.stringify(data),{status,headers:corsHeaders(allowed(req,env))})}
function adapter(storage){
 const sql=storage.sql;
 class Statement{
  constructor(text,args=[]){this.text=text;this.args=args}
  bind(...args){return new Statement(this.text,args.map(x=>x===undefined?null:x))}
  execute(){return sql.exec(this.text,...this.args).toArray()}
  async first(){return this.execute()[0]||null}
  async all(){return {results:this.execute()}}
  async run(){this.execute();return {success:true}}
 }
 return {prepare:s=>new Statement(s),async batch(list){return storage.transactionSync(()=>list.map(s=>({results:s.execute(),success:true}))) }};
}
export class Workspace {
 constructor(state,env){this.state=state;this.env=env;this.db=adapter(state.storage)}
 async init(demo){
  let storage=this.state.storage,sql=storage.sql;
  if(sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='_oq_meta'").toArray().length)return;
  storage.transactionSync(()=>{
   for(let s of schema.split(';').map(x=>x.trim()).filter(x=>x&&!x.startsWith('PRAGMA')))sql.exec(s);
   if(demo){
    // Provision the public demonstration dataset into this isolated workspace.
    for(let s of seed.split('\n').filter(Boolean)){
     // Only the first demonstration company is needed in each workspace.
     if(s.includes("'demo-b'")||s.includes("'demo-b-"))continue;
     let prefix='demo-'+this.state.id.toString();
     sql.exec(s.replace(/'(demo(?:-[\w-]+)?)'/g,(_,v)=>"'"+v.replace(/^demo/,prefix)+"'"));
    }
   }
   sql.exec('CREATE TABLE _oq_meta (version INTEGER NOT NULL)');
   sql.exec('INSERT INTO _oq_meta VALUES (1)');
  });
 }
 async directory(req){
  let sql=this.state.storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS directory (email TEXT PRIMARY KEY, workspace TEXT NOT NULL)');
  let b=await req.json(),email=String(b.email||'').trim().toLowerCase();
  if(b.action==='limit'){
   sql.exec('CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL)');
   let now=Date.now(),window=Math.floor(now/600000),key=String(b.key||'');
   sql.exec('DELETE FROM rate_limits WHERE window < ?',window-1);
   let row=sql.exec('INSERT INTO rate_limits VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END, window=excluded.window RETURNING count',key,window).toArray()[0];
   return Response.json({ok:row.count<=30}, {status:row.count<=30?200:429});
  }
  if(b.action==='lookup')return Response.json({workspace:sql.exec('SELECT workspace FROM directory WHERE email=?',email).toArray()[0]?.workspace||null});
  if(b.action==='reserve'){let existing=sql.exec('SELECT workspace FROM directory WHERE email=?',email).toArray()[0];if(existing)return Response.json({error:'E-mail já cadastrado.'},{status:409});sql.exec('INSERT INTO directory VALUES(?,?)',email,b.workspace);return Response.json({ok:true})}
  if(b.action==='release'){sql.exec('DELETE FROM directory WHERE email=? AND workspace=?',email,b.workspace);return Response.json({ok:true})}
  return Response.json({error:'Ação inválida'},{status:400});
 }
 async fetch(req){
  let url=new URL(req.url);
  if(url.pathname==='/_directory')return this.directory(req);
  if(url.pathname==='/_remove-user' && req.method==='POST'){
   let b=await req.json();this.state.storage.sql.exec('DELETE FROM users WHERE id=? AND org=?',String(b.id||''),String(b.org||''));return Response.json({ok:true});
  }
  if(url.pathname==='/_init'){await this.init(url.searchParams.get('demo')==='1');return Response.json({ok:true})}
  let env={...this.env,DB:this.db,DEDICATED:true,WORKSPACE_ID:this.state.id.toString()};
  let response=await handle(req,env,{waitUntil:p=>this.state.waitUntil(p)});
  await this.arm();return response;
 }
 async arm(){
  let sql=this.state.storage.sql;
  try{
   let row=sql.exec("SELECT MIN(due) due FROM jobs WHERE state='pending'").toArray()[0];
   let sch=sql.exec('SELECT MIN(next_run) due FROM schedules WHERE active=1').toArray()[0];
   let times=[row?.due,sch?.due].filter(x=>x!=null);
   if(times.length)await this.state.storage.setAlarm(Math.max(Date.now()+1000,Math.min(...times)));
  }catch{}
 }
 async alarm(){await scheduled({DB:this.db,AUTH_KEY:this.env.AUTH_KEY,DEDICATED:true});await this.arm()}
}
export default {
 async fetch(req,env,ctx){
  let url=new URL(req.url),path=url.pathname;
  if(path.startsWith('/_'))return reply(req,env,{error:'Rota não encontrada.'},404);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:corsHeaders(allowed(req,env))});
  if(path==='/health'||path==='/openapi.json')return handle(req,env,ctx);
  let ns=env.WORKSPACES,dir=ns.get(ns.idFromName('oquesiva-directory'));
  const directory=async body=>dir.fetch('https://internal/_directory',{method:'POST',body:JSON.stringify(body)});
  let wid,token=req.headers.get('Authorization')?.replace(/^Bearer /,'')||'',body;
  if(path==='/auth/login'||path==='/auth/register'){
   if(req.method!=='POST')return reply(req,env,{error:'Método inválido.'},405);
   let ip=req.headers.get('CF-Connecting-IP')||'unknown';
   let limit=await directory({action:'limit',key:await hash(ip)});
   if(!limit.ok)return reply(req,env,{error:'Muitas tentativas. Aguarde alguns minutos.'},429);
   try{body=await req.clone().json()}catch{return reply(req,env,{error:'JSON inválido'},400)}
   let email=String(body.email||'').trim().toLowerCase();
   let demo=path==='/auth/login'&&roles.some(([r])=>email===r+'@oquesiva.demo'||email===r+'-b@oquesiva.demo');
   if(demo){
    if(body.password!=='Oquesiva@Demo2026!')return reply(req,env,{error:'Credenciais inválidas.'},401);
    wid=ns.newUniqueId().toString();
    let stub=ns.get(ns.idFromString(wid));await stub.fetch('https://internal/_init?demo=1',{method:'POST'});
   }else if(path==='/auth/register'){
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.endsWith('@oquesiva.demo')||String(body.password||'').length<12||!body.company||!body.name)return reply(req,env,{error:'Dados de cadastro inválidos.'},400);
    wid=ns.newUniqueId().toString();let reservation=await directory({action:'reserve',email,workspace:wid});if(!reservation.ok)return reply(req,env,await reservation.json(),409);
    await ns.get(ns.idFromString(wid)).fetch('https://internal/_init',{method:'POST'});
   }else{
    let lookup=await (await directory({action:'lookup',email})).json();wid=lookup.workspace;
    if(!wid)return reply(req,env,{error:'Credenciais inválidas.'},401);
   }
  }else if(path.startsWith('/webhooks/'))wid=path.split('/')[2]?.split('.')[0];
  else if(path==='/oauth/token'){try{body=await req.clone().json()}catch{return reply(req,env,{error:'JSON inválido'},400)}wid=String(body.client_id||'').split('.')[0]}
  else wid=token.split('.')[0];
  if(!/^[a-f0-9]{64}$/.test(wid||''))return reply(req,env,{error:'Sessão inválida.'},401);
  let headers=new Headers(req.headers);
  if(token.includes('.'))headers.set('Authorization','Bearer '+token.slice(65));
  // Clone the body before constructing a forwarded request, which transfers its stream.
  let userBody=null;if(path==='/users'&&req.method==='POST'){try{userBody=await req.clone().json()}catch{}}
  let forwarded=new Request(req,{headers});
  let stub=ns.get(ns.idFromString(wid));
  let response=await stub.fetch(forwarded);
  if(path==='/auth/register'&&!response.ok)await directory({action:'release',email:body.email,workspace:wid});
  if(userBody&&response.ok){
   let result=await response.clone().json();
   let reserved=await directory({action:'reserve',email:userBody.email,workspace:wid});
   if(!reserved.ok){
    await stub.fetch('https://internal/_remove-user',{method:'POST',body:JSON.stringify({id:result.id,org:result.org})});
    return reply(req,env,{error:'E-mail já cadastrado.'},409);
   }
  }
  if((path==='/auth/login'||path==='/auth/register')&&response.ok){
   let result=await response.json();if(result.token)result.token=wid+'.'+result.token;
   return reply(req,env,result,response.status);
  }
  return response;
 }
};
