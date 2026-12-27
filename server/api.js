import {id,random,hash,passwordHash,verifyPassword,equal,seal,open,base32,verifyTotp,hmac} from './security.js';
import {roles,roleActions,connectors,plans,templates,blocks,definition,demoInput} from './catalog.js';
import {one,all,run,stmt,validate,enqueue,processJob,drain,mapData} from './engine.js';
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(s,m)=>{throw new HttpError(s,m)};
const parse=(s,f={})=>{try{return JSON.parse(s)}catch{return f}};
const str=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const email=v=>str(v,254).toLowerCase();
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const audit=(db,u,action,detail)=>run(db,'INSERT INTO audit VALUES(?,?,?,?,?,?)',id(),u.org,u.id,action,str(detail,500),Date.now());
const publicUser=u=>({id:u.id,org:u.org,email:u.email,name:u.name,role:u.role,department:u.department,mfa:!!u.mfa});
async function authorize(db,req,action,envName='homologação',value=0){
 let token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
 if(!token)fail(401,'Entre para continuar.');
 let u=await one(db,'SELECT u.*,s.id session_id FROM sessions s JOIN users u ON u.id=s.user WHERE s.id=? AND s.expires>?',await hash(token),Date.now());
 if(!u)fail(401,'Sessão expirada.');
 let actions=roleActions[u.role]||[];if(!actions.includes('*')&&!actions.includes(action))fail(403,'Seu perfil não permite esta ação.');
 let rules=await all(db,'SELECT * FROM policies WHERE org=? AND role=? AND action=?',u.org,u.role,action);
 if(rules.some(r=>(r.department==='*'||r.department===u.department)&&(r.env==='*'||r.env===envName)&&(r.max_value==null||value<=r.max_value)&&!r.allowed))fail(403,'A política de acesso bloqueou esta ação.');
 return u;
}
async function session(db,u,req){let token=random(),now=Date.now();await run(db,'INSERT INTO sessions VALUES(?,?,?,?,?)',await hash(token),u.id,now+8*3600000,str(req.headers.get('User-Agent'),180),now);await audit(db,u,'login','Sessão iniciada');return {token,user:publicUser(u)}}
async function demoSession(db,source,req){
 // Each visitor receives an independent workspace. The public seed remains unchanged.
 let org='demo-session-'+id(),uid=id(),now=Date.now(),suffix='-'+uid+'@session.oquesiva.demo';
 let u={...source,id:uid,org,email:source.role+suffix,mfa:null};
 let name=(await one(db,'SELECT name FROM orgs WHERE id=?',source.org)).name;
 await db.batch([
 stmt(db,'INSERT INTO orgs VALUES(?,?,?,?)',org,name,'Profissional',now),
 stmt(db,'INSERT INTO users(id,org,email,name,role,password,department) VALUES(?,?,?,?,?,?,?)',uid,org,u.email,u.name,u.role,source.password,u.department),
 stmt(db,'INSERT INTO subscriptions VALUES(?,?,?,?,?)',org,'Profissional',0,'ativo',now+30*86400000),
 stmt(db,"INSERT INTO connections(id,org,kind,name,env,status,config) SELECT ?||'-'||kind,?,kind,name,env,status,config FROM connections WHERE org=?",org,org,source.org),
 stmt(db,"INSERT INTO flows(id,org,name,description,status,env,owner,definition,version,updated) SELECT ?||substr(id,length(?)+1),?,name,description,status,env,?,definition,version,updated FROM flows WHERE org=?",org,source.org,org,uid,source.org),
 stmt(db,"INSERT INTO versions(id,org,flow,version,definition,author,created) SELECT ?||substr(id,length(?)+1),?,?||substr(flow,length(?)+1),version,definition,?,created FROM versions WHERE org=?",org,source.org,org,org,source.org,uid,source.org),
 stmt(db,"INSERT INTO executions(id,org,flow,version,definition,dedupe,status,input,output,cursor,created,updated,duration) SELECT ?||substr(id,length(?)+1),?,?||substr(flow,length(?)+1),version,definition,dedupe,status,input,output,cursor,created,updated,duration FROM executions WHERE org=?",org,source.org,org,org,source.org,source.org),
 stmt(db,'INSERT INTO notifications(id,org,title,kind,created) VALUES(?,?,?,?,?)',id(),org,'Espaço demonstrativo individual criado','info',now)
 ]);
 return session(db,u,req);
}
function cors(req,env){let origin=req.headers.get('Origin'),allowed=(env.ALLOWED_ORIGINS||'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s=>s.trim());return {'Access-Control-Allow-Origin':allowed.includes(origin)?origin:'null','Vary':'Origin','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Webhook-Signature','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}
export async function handle(req,env,ctx={}){
 let headers=cors(req,env),respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers}),db=env.DB;
 try{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 let url=new URL(req.url),path=url.pathname.replace(/\/$/,''),method=req.method;
 if(path==='/health')return respond({status:'online',database:!!(await one(db,'SELECT 1 ok'))});
 if(path==='/openapi.json')return respond(openapi);
 let body={};if(['POST','PUT'].includes(method)){let raw=await req.text();if(raw.length>2000000)fail(413,'Arquivo muito grande.');body=req.headers.get('Content-Type')?.includes('application/x-www-form-urlencoded')?Object.fromEntries(new URLSearchParams(raw)):parse(raw,null);if(!body||typeof body!=='object')fail(400,'JSON inválido.')}
 if(path==='/auth/login'&&method==='POST'){
 let u=await one(db,'SELECT * FROM users WHERE email=?',email(body.email));
 if(!u)fail(401,'Credenciais inválidas.');
 if(u.locked>Date.now())fail(429,'Aguarde antes de tentar novamente.');
 if(!await verifyPassword(str(body.password,200),u.password)){
 let n=u.failed+1;await run(db,'UPDATE users SET failed=?,locked=? WHERE id=?',n,n>=5?Date.now()+60000:0,u.id);fail(401,'Credenciais inválidas.');
 }
 if(u.mfa){let secret=await open(u.mfa,env.AUTH_KEY);if(!body.code) return respond({mfaRequired:true});let recovery=parse(u.recovery,[]),h=await hash(str(body.code));let valid=await verifyTotp(secret,str(body.code));if(!valid&&!recovery.includes(h))fail(401,'Código inválido.');if(!valid)await run(db,'UPDATE users SET recovery=? WHERE id=?',JSON.stringify(recovery.filter(x=>x!==h)),u.id)}
 await run(db,'UPDATE users SET failed=0,locked=0 WHERE id=?',u.id);return respond(await (!env.DEDICATED&&['demo','demo-b'].includes(u.org)?demoSession(db,u,req):session(db,u,req)));
 }
 if(path==='/auth/register'&&method==='POST'){
 let em=email(body.email),name=str(body.name),company=str(body.company),pw=str(body.password,200);
 if(!validEmail(em)||em.endsWith('@oquesiva.demo')||!name||!company||pw.length<12)fail(400,'Informe empresa, nome, e-mail e senha com pelo menos 12 caracteres.');
 if(await one(db,'SELECT id FROM users WHERE email=?',em))fail(409,'E-mail já cadastrado.');
 let org=id(),uid=id(),now=Date.now(),u={id:uid,org,email:em,name,role:'admin',department:'Operações'};
 await db.batch([stmt(db,'INSERT INTO orgs VALUES(?,?,?,?)',org,company,'Gratuito',now),stmt(db,'INSERT INTO users(id,org,email,name,role,password,department) VALUES(?,?,?,?,?,?,?)',uid,org,em,name,'admin',await passwordHash(pw),'Operações'),stmt(db,'INSERT INTO subscriptions VALUES(?,?,?,?,?)',org,'Gratuito',0,'ativo',now+30*86400000)]);
 return respond(await session(db,u,req),201);
 }
 if(path==='/oauth/token'&&method==='POST'){
 if(body.grant_type!=='authorization_code')fail(400,'grant_type inválido.');
 let c=await one(db,'SELECT * FROM oauth_clients WHERE id=?',str(body.client_id));
 if(!c||!equal(c.secret_hash,await hash(str(body.client_secret)))||body.redirect_uri!==c.redirect)fail(401,'Cliente inválido.');
 let codeHash=await hash(str(body.code)),token=random();
 let grant=await stmt(db,'UPDATE oauth_grants SET token_hash=?,code_hash=NULL,expires=? WHERE code_hash=? AND client=? AND revoked=0 AND expires>? RETURNING id',await hash(token),Date.now()+3600000,codeHash,c.id,Date.now()).first();
 if(!grant)fail(400,'Código inválido ou expirado.');
 return respond({access_token:(env.WORKSPACE_ID?env.WORKSPACE_ID+'.':'')+token,token_type:'Bearer',expires_in:3600,scope:'records:read'});
 }
 if(path==='/oauth/records'&&method==='GET'){
 let token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
 let g=await one(db,'SELECT * FROM oauth_grants WHERE token_hash=? AND revoked=0 AND expires>?',await hash(token.includes('.')?token.split('.')[1]:token),Date.now());
 if(!g)fail(401,'Token inválido.');
 return respond(await all(db,'SELECT connector,collection,external_id,data,updated FROM records WHERE org=? ORDER BY updated DESC LIMIT 100',g.org));
 }
 if(path.startsWith('/webhooks/')&&method==='POST'){
 let hook=await one(db,'SELECT * FROM webhooks WHERE id=? AND active=1',path.split('/')[2]);if(!hook)fail(404,'Webhook não encontrado.');
 let secret=await open(hook.secret,env.AUTH_KEY),raw=JSON.stringify(body);if(!equal(await hmac(secret,raw),req.headers.get('X-Webhook-Signature')))fail(401,'Assinatura inválida.');
 let flow=await one(db,'SELECT * FROM flows WHERE id=? AND org=?',hook.flow,hook.org);if(!flow)fail(404,'Fluxo não encontrado.');
 let result=await enqueue(db,hook.org,flow,body,'hook:'+hook.id+':'+str(body.event_id||await hash(raw)));await run(db,'INSERT INTO deliveries VALUES(?,?,?,?,?,?,?)',id(),hook.org,hook.id,result.id,202,raw,Date.now());ctx.waitUntil?.(drain(db));return respond(result,202);
 }
 let u=await authorize(db,req,'read');
 if(path==='/auth/me')return respond(publicUser(u));
 if(path==='/auth/logout'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE id=?',u.session_id);return respond({ok:true})}
 if(path==='/auth/sessions'&&method==='GET')return respond(await all(db,'SELECT id,device,created,expires FROM sessions WHERE user=?',u.id));
 if(path==='/auth/sessions/revoke'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE id=? AND user=?',str(body.id),u.id);return respond({ok:true})}
 if(path==='/auth/mfa/setup'&&method==='POST'){
 let secret=base32(crypto.getRandomValues(new Uint8Array(20))),pending=await seal(secret,env.AUTH_KEY);
 return respond({pending,secret,uri:'otpauth://totp/'+encodeURIComponent('Oquesiva:'+u.email)+'?secret='+secret+'&issuer=Oquesiva'});
 }
 if(path==='/auth/mfa/enable'&&method==='POST'){
 let secret=await open(str(body.pending,500),env.AUTH_KEY);if(!await verifyTotp(secret,str(body.code)))fail(400,'Código inválido.');
 let codes=Array.from({length:8},()=>random().slice(0,12));await run(db,'UPDATE users SET mfa=?,recovery=? WHERE id=?',await seal(secret,env.AUTH_KEY),JSON.stringify(await Promise.all(codes.map(hash))),u.id);await audit(db,u,'mfa','Segundo fator ativado');return respond({codes});
 }
 if(path==='/auth/recover'&&method==='POST'){
 // Demo recovery is restricted to the authenticated session.
 await audit(db,u,'recovery','Solicitação de recuperação demonstrativa');return respond({message:'Solicitação registrada. Use seus códigos de recuperação no login.'});
 }
 if(path==='/bootstrap'&&method==='GET'){
 let org=u.org,month=new Date();month.setUTCDate(1);month.setUTCHours(0,0,0,0);
 let [company,flows,connections,executions,stats,subscription,approvals,notifications,logs,users,policies]=await Promise.all([
 one(db,'SELECT * FROM orgs WHERE id=?',org),all(db,'SELECT * FROM flows WHERE org=? ORDER BY updated DESC',org),
 all(db,'SELECT * FROM connections WHERE org=?',org),all(db,'SELECT id,flow,version,status,duration,attempts,created,updated FROM executions WHERE org=? ORDER BY created DESC LIMIT 200',org),
 all(db,'SELECT status,COUNT(*) n FROM executions WHERE org=? AND created>=? GROUP BY status',org,month.getTime()),
 one(db,'SELECT * FROM subscriptions WHERE org=?',org),all(db,'SELECT * FROM approvals WHERE org=? ORDER BY created DESC LIMIT 100',org),
 all(db,'SELECT * FROM notifications WHERE org=? ORDER BY created DESC LIMIT 50',org),all(db,'SELECT * FROM audit WHERE org=? ORDER BY created DESC LIMIT 100',org),
 ['owner','admin'].includes(u.role)?all(db,'SELECT id,email,name,role,department FROM users WHERE org=?',org):[],all(db,'SELECT * FROM policies WHERE org=?',org)
 ]);
 return respond({user:publicUser(u),company,flows:flows.map(f=>({...f,definition:parse(f.definition,[])})),connections,executions,stats,subscription,approvals,notifications,logs,users,policies});
 }
 if(path==='/flows'&&method==='POST'){
 await authorize(db,req,'flow');let def=validate(body.definition||definition()),name=str(body.name);if(!name)fail(400,'Informe o nome.');
 let sub=await one(db,'SELECT * FROM subscriptions WHERE org=?',u.org),limit=(plans.find(p=>p.name===sub?.plan)||plans[0]).flows,n=await one(db,'SELECT COUNT(*) n FROM flows WHERE org=? AND status=?',u.org,'ativa');
 let status=body.status==='ativa'?'ativa':'rascunho';if(status==='ativa'&&n.n>=limit)fail(403,'Limite de fluxos atingido.');
 let fid=id(),now=Date.now(),d=JSON.stringify(def);
 await db.batch([stmt(db,'INSERT INTO flows VALUES(?,?,?,?,?,?,?,?,?,?)',fid,u.org,name,str(body.description,300),status,'homologação',u.id,d,1,now),stmt(db,'INSERT INTO versions VALUES(?,?,?,?,?,?,?)',id(),u.org,fid,1,d,u.id,now)]);await audit(db,u,'flow.create',name);return respond({id:fid},201);
 }
 let fm=path.match(/^\/flows\/([^/]+)(?:\/(run|versions|restore|delete))?$/);
 if(fm){
 let f=await one(db,'SELECT * FROM flows WHERE id=? AND org=?',fm[1],u.org);if(!f)fail(404,'Fluxo não encontrado.');
 if(fm[2]==='versions'&&method==='GET')return respond((await all(db,'SELECT * FROM versions WHERE flow=? AND org=? ORDER BY version DESC',f.id,u.org)).map(v=>({...v,definition:parse(v.definition,[])})));
 if(fm[2]==='run'&&method==='POST'){
 await authorize(db,req,'execute',f.env,Number(body.input?.total_amount)||0);let result=await enqueue(db,u.org,f,body.input||demoInput,str(body.key)||id());
 if(ctx.waitUntil)ctx.waitUntil(drain(db));else await drain(db);return respond(result,202);
 }
 if((method==='PUT'&&!fm[2])||(method==='POST'&&fm[2]==='restore')){
 await authorize(db,req,'flow',f.env);
 let def=body.definition;if(fm[2]==='restore'){let v=await one(db,'SELECT definition FROM versions WHERE flow=? AND org=? AND version=?',f.id,u.org,Number(body.version));if(!v)fail(404,'Versão ausente.');def=parse(v.definition,[])}
 validate(def);let ver=f.version+1,d=JSON.stringify(def),status=body.status||f.status;
 if(status==='ativa'&&f.status!=='ativa'){let sub=await one(db,'SELECT * FROM subscriptions WHERE org=?',u.org),count=await one(db,"SELECT COUNT(*) n FROM flows WHERE org=? AND status='ativa'",u.org);if(count.n>=(plans.find(p=>p.name===sub?.plan)||plans[0]).flows)fail(403,'Limite de fluxos atingido.')}
 await db.batch([stmt(db,'UPDATE flows SET name=?,definition=?,version=?,status=?,updated=? WHERE id=? AND org=? AND version=?',str(body.name)||f.name,d,ver,status==='ativa'?'ativa':'rascunho',Date.now(),f.id,u.org,f.version),stmt(db,'INSERT INTO versions VALUES(?,?,?,?,?,?,?)',id(),u.org,f.id,ver,d,u.id,Date.now())]);await audit(db,u,'flow.update',f.name);return respond({version:ver});
 }
 if(method==='DELETE'&&!fm[2]){await authorize(db,req,'flow');await run(db,"UPDATE flows SET status='arquivada',updated=? WHERE id=? AND org=?",Date.now(),f.id,u.org);await audit(db,u,'flow.archive',f.name);return respond({ok:true})}
 }
 let em=path.match(/^\/executions\/([^/]+)(?:\/(retry|cancel))?$/);
 if(em){let e=await one(db,'SELECT * FROM executions WHERE id=? AND org=?',em[1],u.org);if(!e)fail(404,'Execução não encontrada.');
 if(method==='GET')return respond({...e,input:parse(e.input),output:parse(e.output),definition:parse(e.definition,[]),steps:await all(db,'SELECT * FROM steps WHERE execution=? AND org=? ORDER BY position',e.id,u.org)});
 if(method==='POST'&&em[2]){await authorize(db,req,'execute');if(em[2]==='retry'){await run(db,"UPDATE jobs SET state='pending',due=?,attempts=0,lease=0 WHERE execution=? AND org=? AND state='dead'",Date.now(),e.id,u.org);if(ctx.waitUntil)ctx.waitUntil(drain(db));else await drain(db)}else{await db.batch([stmt(db,"UPDATE jobs SET state='cancelled' WHERE execution=? AND org=? AND state IN ('pending','approval','dead')",e.id,u.org),stmt(db,"UPDATE executions SET status='cancelada' WHERE id=? AND org=? AND status NOT IN ('concluída','em processamento')",e.id,u.org)]);}return respond({ok:true})}
 }
 let am=path.match(/^\/approvals\/([^/]+)$/);
 if(am&&method==='POST'){await authorize(db,req,'flow');let a=await one(db,"SELECT * FROM approvals WHERE id=? AND org=? AND status='pendente'",am[1],u.org);if(!a)fail(404,'Aprovação indisponível.');let yes=body.approve===true;
 await db.batch([stmt(db,'UPDATE approvals SET status=?,reason=?,decided_by=? WHERE id=?',yes?'aprovada':'rejeitada',str(body.reason,300),u.id,a.id),stmt(db,'UPDATE jobs SET state=?,due=? WHERE execution=? AND org=?',yes?'pending':'cancelled',Date.now(),a.execution,u.org),stmt(db,'UPDATE executions SET status=? WHERE id=? AND org=?',yes?'na fila':'cancelada',a.execution,u.org)]);
 if(yes){if(ctx.waitUntil)ctx.waitUntil(drain(db));else await drain(db)}return respond({ok:true})}
 if(path==='/sandbox/scenario'&&method==='POST'){
 await authorize(db,req,'execute');
 let flow=await one(db,"SELECT * FROM flows WHERE org=? AND name='Novo pedido para o ERP' AND status!='arquivada' LIMIT 1",u.org);
 if(!flow)fail(404,'Crie o fluxo Novo pedido para o ERP a partir da biblioteca.');
 let key=id(),received=0,duplicates=0,ids=[];
 for(let i=0;i<100;i++){
  let input={...demoInput,order_id:'PED-'+key.slice(0,8)+'-'+i};
  let r=await enqueue(db,u.org,flow,input,'scenario:'+key+':'+i);received++;ids.push(r.id);
 }
 for(let i=0;i<10;i++){
  let r=await enqueue(db,u.org,flow,{...demoInput,order_id:'PED-'+key.slice(0,8)+'-'+i},'scenario:'+key+':'+i);
  if(r.duplicate)duplicates++;received++;
 }
 await audit(db,u,'sandbox.scenario',key+' · '+received+' eventos');
 if(ctx.waitUntil)ctx.waitUntil(drain(db));else await drain(db);
 return respond({received,queued:ids.length,duplicates,scenario:key},202);
 }
 if(path==='/connections'&&method==='POST'){await authorize(db,req,'connect');let c=connectors.find(c=>c.id===body.kind);if(!c)fail(400,'Conector inválido.');let status=body.status==='indisponível'?'indisponível':'conectado';await run(db,'INSERT INTO connections(id,org,kind,name,env,status) VALUES(?,?,?,?,?,?) ON CONFLICT(org,kind,env) DO UPDATE SET status=excluded.status',id(),u.org,c.id,c.name,'homologação',status);await audit(db,u,'connection',c.name+' '+status);return respond({ok:true})}
 if(path==='/records'&&method==='GET'){let kind=str(url.searchParams.get('connector')),offset=Math.max(0,Number(url.searchParams.get('offset'))||0);return respond(await all(db,'SELECT * FROM records WHERE org=? AND connector=? ORDER BY updated DESC LIMIT 100 OFFSET ?',u.org,kind,offset))}
 if(path==='/import'&&method==='POST'){await authorize(db,req,'import');if(!connectors.some(c=>c.id===body.connector)||!Array.isArray(body.rows)||body.rows.length>1000)fail(400,'Importação inválida.');
 let rows=body.rows,keys=new Set(),duplicates=0,rejected=0,statements=[],backup=[];
 for(const row of rows){let key=str(String(row?.id??row?.codigo??''));if(!key){rejected++;continue}if(keys.has(key)){duplicates++;continue}keys.add(key);
 let old=await one(db,'SELECT * FROM records WHERE org=? AND connector=? AND collection=? AND external_id=?',u.org,body.connector,'importados',key);backup.push({key,old:old||null});
 statements.push(stmt(db,'INSERT INTO records VALUES(?,?,?,?,?,?,?) ON CONFLICT(org,connector,collection,external_id) DO UPDATE SET data=excluded.data,updated=excluded.updated',id(),u.org,body.connector,'importados',key,JSON.stringify(row),Date.now()));}
 for(let i=0;i<statements.length;i+=50)await db.batch(statements.slice(i,i+50));let mid=id();await run(db,'INSERT INTO migrations_log VALUES(?,?,?,?,?)',mid,u.org,'concluída',JSON.stringify({connector:body.connector,backup,duplicates,rejected}),Date.now());return respond({id:mid,imported:keys.size,duplicates,rejected})}
 if(path==='/imports'&&method==='GET')return respond(await all(db,'SELECT id,status,created FROM migrations_log WHERE org=? ORDER BY created DESC',u.org));
 let im=path.match(/^\/imports\/([^/]+)\/undo$/);if(im&&method==='POST'){await authorize(db,req,'import');let m=await one(db,"SELECT * FROM migrations_log WHERE id=? AND org=? AND status='concluída'",im[1],u.org);if(!m)fail(404,'Importação indisponível.');let d=parse(m.data),ss=[];for(let b of d.backup){if(b.old)ss.push(stmt(db,'UPDATE records SET data=?,updated=? WHERE org=? AND connector=? AND collection=? AND external_id=?',b.old.data,Date.now(),u.org,d.connector,'importados',b.key));else ss.push(stmt(db,'DELETE FROM records WHERE org=? AND connector=? AND collection=? AND external_id=?',u.org,d.connector,'importados',b.key))}for(let i=0;i<ss.length;i+=50)await db.batch(ss.slice(i,i+50));await run(db,"UPDATE migrations_log SET status='revertida' WHERE id=?",m.id);return respond({ok:true})}
 if(path==='/billing'&&method==='POST'){await authorize(db,req,'billing');let p=plans.find(p=>p.name===body.plan);if(!p)fail(400,'Plano inválido.');let status=['ativo','suspenso','cancelado'].includes(body.status)?body.status:'ativo';await run(db,'UPDATE subscriptions SET plan=?,status=?,renew=? WHERE org=?',p.name,status,Date.now()+30*86400000,u.org);await audit(db,u,'billing',p.name+' '+status);return respond({ok:true})}
 if(path==='/users'&&method==='POST'){await authorize(db,req,'users');let em=email(body.email),role=str(body.role),pw=str(body.password,200);if(!validEmail(em)||em.endsWith('@oquesiva.demo')||!roles.some(r=>r[0]===role)||pw.length<12)fail(400,'Dados de usuário inválidos.');if(u.org.startsWith('demo')&&!em.endsWith('@example.test'))fail(400,'No espaço demonstrativo, use um e-mail @example.test.');let uid=id();await run(db,'INSERT INTO users(id,org,email,name,role,password,department) VALUES(?,?,?,?,?,?,?)',uid,u.org,em,str(body.name)||em,role,await passwordHash(pw),str(body.department)||'Operações');return respond({ok:true,id:uid,org:u.org},201)}
 if(path==='/policies'&&method==='POST'){await authorize(db,req,'users');if(!roles.some(r=>r[0]===body.role)||!['read','flow','execute','connect','billing','users','import','oauth','webhook','report'].includes(body.action))fail(400,'Política inválida.');await run(db,'INSERT INTO policies VALUES(?,?,?,?,?,?,?,?)',id(),u.org,body.role,str(body.department)||'*',str(body.env)||'*',body.action,body.max_value==null?null:Number(body.max_value),body.allowed?1:0);return respond({ok:true})}
 if(path==='/notifications/read'&&method==='POST'){await run(db,'UPDATE notifications SET seen=1 WHERE org=?',u.org);return respond({ok:true})}
 if(path==='/schedules'&&method==='POST'){await authorize(db,req,'flow');let f=await one(db,'SELECT id FROM flows WHERE id=? AND org=?',str(body.flow),u.org);if(!f)fail(404,'Fluxo inválido.');let ms=Math.max(60000,Math.min(86400000,Number(body.interval_ms)||60000));await run(db,'INSERT INTO schedules VALUES(?,?,?,?,?,?)',id(),u.org,f.id,ms,Date.now()+ms,1);return respond({ok:true})}
 let sch=path.match(/^\/schedules\/([^/]+)$/);
 if(sch&&method==='PUT'){await authorize(db,req,'flow');await run(db,'UPDATE schedules SET active=? WHERE id=? AND org=?',body.active?1:0,sch[1],u.org);return respond({ok:true})}
 if(path==='/schedules'&&method==='GET')return respond(await all(db,'SELECT * FROM schedules WHERE org=?',u.org));
 if(path==='/webhooks'&&method==='POST'){await authorize(db,req,'webhook');let f=await one(db,'SELECT id FROM flows WHERE id=? AND org=?',str(body.flow),u.org);if(!f)fail(404,'Fluxo inválido.');let secret=random(),hid=(env.WORKSPACE_ID?env.WORKSPACE_ID+'.':'')+id();await run(db,'INSERT INTO webhooks VALUES(?,?,?,?,?)',hid,u.org,f.id,await seal(secret,env.AUTH_KEY),1);return respond({id:hid,secret},201)}
 let wh=path.match(/^\/webhooks\/([^/]+)$/);
 if(wh&&method==='PUT'){await authorize(db,req,'webhook');await run(db,'UPDATE webhooks SET active=? WHERE id=? AND org=?',body.active?1:0,wh[1],u.org);return respond({ok:true})}
 if(path==='/webhooks'&&method==='GET')return respond(await all(db,'SELECT id,flow,active FROM webhooks WHERE org=?',u.org));
 if(path==='/oauth/clients'&&method==='POST'){await authorize(db,req,'oauth');let redirect=str(body.redirect,500);let r;try{r=new URL(redirect)}catch{fail(400,'Retorno inválido.')}if(r.protocol!=='https:'&&r.hostname!=='localhost')fail(400,'Use HTTPS.');let secret=random(),cid=(env.WORKSPACE_ID?env.WORKSPACE_ID+'.':'')+id();await run(db,'INSERT INTO oauth_clients VALUES(?,?,?,?,?)',cid,u.org,str(body.name)||'Aplicação',redirect,await hash(secret));return respond({id:cid,secret},201)}
 if(path==='/oauth/consent'&&method==='POST'){await authorize(db,req,'oauth');let c=await one(db,'SELECT * FROM oauth_clients WHERE id=? AND org=?',str(body.client),u.org);if(!c||body.redirect!==c.redirect)fail(400,'Aplicação ou retorno inválido.');if(!body.approve)return respond({denied:true});let code=random();await run(db,'INSERT INTO oauth_grants(id,org,client,user,scope,code_hash,expires) VALUES(?,?,?,?,?,?,?)',id(),u.org,c.id,u.id,'records:read',await hash(code),Date.now()+300000);return respond({code,redirect:c.redirect})}
 if(path==='/oauth/clients'&&method==='GET')return respond(await all(db,'SELECT id,name,redirect FROM oauth_clients WHERE org=?',u.org));
 if(path==='/oauth/grants'&&method==='GET')return respond(await all(db,'SELECT id,client,scope,expires,revoked FROM oauth_grants WHERE org=? AND user=?',u.org,u.id));
 if(path==='/oauth/revoke'&&method==='POST'){await run(db,'UPDATE oauth_grants SET revoked=1 WHERE id=? AND org=? AND user=?',str(body.id),u.org,u.id);return respond({ok:true})}
 fail(404,'Rota não encontrada.');
 }catch(err){return respond({error:err.message||'Erro interno'},err.status||400)}
}
export async function scheduled(env){
 let db=env.DB,now=Date.now();let schedules=await all(db,'SELECT * FROM schedules WHERE active=1 AND next_run<=? LIMIT 20',now);
 for(let s of schedules){let claim=await stmt(db,'UPDATE schedules SET next_run=? WHERE id=? AND next_run=? RETURNING id',now+s.interval_ms,s.id,s.next_run).first();if(!claim)continue;let f=await one(db,'SELECT * FROM flows WHERE id=? AND org=? AND status=?',s.flow,s.org,'ativa');if(f)try{await enqueue(db,s.org,f,demoInput,'schedule:'+s.id+':'+s.next_run)}catch{}}
 return drain(db);
}
const endpointMethods={
 '/health':['get'],'/auth/login':['post'],'/auth/register':['post'],'/auth/logout':['post'],
 '/auth/me':['get'],'/auth/sessions':['get'],'/auth/sessions/revoke':['post'],
 '/auth/mfa/setup':['post'],'/auth/mfa/enable':['post'],'/bootstrap':['get'],
 '/flows':['post'],'/flows/{id}':['put','delete'],'/flows/{id}/run':['post'],
 '/flows/{id}/versions':['get'],'/flows/{id}/restore':['post'],
 '/executions/{id}':['get'],'/executions/{id}/retry':['post'],'/executions/{id}/cancel':['post'],
 '/connections':['post'],'/records':['get'],'/import':['post'],'/imports':['get'],
 '/imports/{id}/undo':['post'],'/billing':['post'],'/users':['post'],'/policies':['post'],
 '/approvals/{id}':['post'],'/schedules':['get','post'],'/schedules/{id}':['put'],
 '/webhooks':['get','post'],'/webhooks/{id}':['post','put'],'/sandbox/scenario':['post'],
 '/oauth/clients':['get','post'],'/oauth/consent':['post'],'/oauth/token':['post'],
 '/oauth/records':['get'],'/oauth/grants':['get'],'/oauth/revoke':['post']
};
export const openapi={
 openapi:'3.1.0',info:{title:'Oquesiva API',version:'1.0.0',description:'API demonstrativa de automação. Dados isolados por espaço de trabalho.'},
 components:{securitySchemes:{bearer:{type:'http',scheme:'bearer'}}},
 paths:Object.fromEntries(Object.entries(endpointMethods).map(([p,methods])=>[p,Object.fromEntries(methods.map(m=>[m,{
  summary:m.toUpperCase()+' '+p,
  ...(!['/health','/auth/login','/auth/register','/oauth/token'].includes(p)?{security:[{bearer:[]}]}:{}),
  ...(p.includes('{id}')?{parameters:[{name:'id',in:'path',required:true,schema:{type:'string'}}]}:{}),
  ...(['post','put'].includes(m)?{requestBody:{content:{'application/json':{schema:{type:'object',additionalProperties:true}}}}}:{}),
  responses:{200:{description:'Operação concluída'},202:{description:'Operação enfileirada'},400:{description:'Requisição inválida'},401:{description:'Autenticação necessária'},403:{description:'Acesso negado'}}
 }]))]))
};
