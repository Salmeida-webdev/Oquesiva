import {id} from './security.js';
import {blocks,connectors,plans} from './catalog.js';
export const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
export const one=(db,sql,...args)=>stmt(db,sql,...args).first();
export const all=async(db,sql,...args)=>(await stmt(db,sql,...args).all()).results||[];
export const run=(db,sql,...args)=>stmt(db,sql,...args).run();
export function validate(nodes){
 if(!Array.isArray(nodes)||nodes.length<2||nodes.length>50)throw Error('O fluxo precisa de 2 a 50 etapas.');
 if(nodes[0].type!=='trigger'||nodes.at(-1).type!=='end')throw Error('Inicie com gatilho e termine com encerramento.');
 let ids=new Set();for(const n of nodes){if(!n||typeof n.id!=='string'||ids.has(n.id)||!blocks.some(b=>b[0]===n.type))throw Error('Etapa inválida ou repetida.');ids.add(n.id);if(n.type==='http'&&!connectors.some(c=>c.id===n.config?.connector))throw Error('Conector inválido.');if(n.type==='map'&&(!Array.isArray(n.config?.fields)||n.config.fields.length>40))throw Error('Mapeamento inválido.')}
 return nodes;
}
export function mapData(data,fields){let out={};for(const f of fields){if(!/^[\w-]{1,80}$/.test(f.to)||['__proto__','constructor','prototype'].includes(f.to))throw Error('Campo de destino inválido');let v=Object.hasOwn(data||{},f.from)?data[f.from]:undefined;if(v==null||v==='')v=f.default??'';if(f.required&&v==='')throw Error('Campo obrigatório: '+f.from);switch(f.op){case 'trim':v=String(v).trim();break;case 'number':v=Number(v);if(!Number.isFinite(v))throw Error('Número inválido');break;case 'upper':v=String(v).toUpperCase();break;case 'lower':v=String(v).toLowerCase();break;case 'date':v=new Date(v).toISOString();break;case 'phone':v=String(v).replace(/\D/g,'');break;}out[f.to]=v}return out}
export async function enqueue(db,org,flow,input,key){
 validate(JSON.parse(flow.definition));let now=Date.now(),eid=id(),jid=id();let plan=await one(db,'SELECT * FROM subscriptions WHERE org=?',org);
 let limit=(plans.find(p=>p.name===plan?.plan)||plans[0]).limit+(plan?.credits||0);
 let month=new Date(now);month.setUTCDate(1);month.setUTCHours(0,0,0,0);
 let count=await one(db,'SELECT COUNT(*) n FROM executions WHERE org=? AND created>=?',org,month.getTime());
 let existing=await one(db,'SELECT id,status FROM executions WHERE org=? AND dedupe=?',org,key);if(existing)return {...existing,duplicate:true};
 if(plan?.status==='suspenso'||plan?.status==='cancelado'||count.n>=limit)throw Error('Franquia de execução indisponível.');
 try{await db.batch([
 stmt(db,'INSERT INTO executions(id,org,flow,version,definition,dedupe,status,input,output,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',eid,org,flow.id,flow.version,flow.definition,key,'na fila',JSON.stringify(input),JSON.stringify(input),now,now),
 stmt(db,'INSERT INTO jobs(id,org,execution,due,state) VALUES(?,?,?,?,?)',jid,org,eid,now,'pending')
 ])}catch(e){let dup=await one(db,'SELECT id,status FROM executions WHERE org=? AND dedupe=?',org,key);if(dup)return {...dup,duplicate:true};throw e}
 return {id:eid,status:'na fila'};
}
export async function processJob(db,jobId){
 let now=Date.now();let claim=await stmt(db,"UPDATE jobs SET state='running',lease=?,attempts=attempts+1 WHERE id=? AND ((state='pending' AND due<=?) OR (state='running' AND lease<?)) RETURNING *",now+60000,jobId,now,now).first();if(!claim)return;
 let e=await one(db,'SELECT * FROM executions WHERE id=? AND org=?',claim.execution,claim.org);if(!e)return;
 let nodes=JSON.parse(e.definition),data=JSON.parse(e.output||e.input),cursor=e.cursor,start=Date.now();
 try{
 await run(db,"UPDATE executions SET status='em processamento',attempts=?,updated=? WHERE id=?",claim.attempts,Date.now(),e.id);
 for(;cursor<nodes.length;cursor++){
  let n=nodes[cursor],t=Date.now(),before=JSON.stringify(data),c=n.config||{},stop=false,extra=[];
  if(n.type==='map')data=mapData(data,c.fields);
  if(n.type==='transform')data=mapData(data,c.fields||[]);
  if(n.type==='condition'||n.type==='filter'){let match=String(data?.[c.field]??'')===String(c.equals??'');if(!match)stop=true}
  if(n.type==='loop'){if(!Array.isArray(data))throw Error('Repetição exige uma lista');if(data.length>100)throw Error('Limite de 100 itens')}
  if(n.type==='aggregate'&&Array.isArray(data))data={items:data,count:data.length};
  if(n.type==='http'||n.type==='notify'){
   let connector=n.type==='notify'?'email':c.connector,collection=n.type==='notify'?'mensagens':(c.collection||'registros');
   let con=await one(db,'SELECT status FROM connections WHERE org=? AND kind=? AND env=?',e.org,connector,c.env||'homologação');
   if(con&&con.status!=='conectado')throw Error('Conector indisponível: '+connector);
   let items=Array.isArray(data)?data:[data];
   for(let i=0;i<items.length;i++){let external=String(items[i]?.codigo||items[i]?.order_id||e.id+'-'+i);extra.push(stmt(db,'INSERT INTO records(id,org,connector,collection,external_id,data,updated) VALUES(?,?,?,?,?,?,?) ON CONFLICT(org,connector,collection,external_id) DO UPDATE SET data=excluded.data,updated=excluded.updated',id(),e.org,connector,collection,external,JSON.stringify(items[i]),Date.now()))}
  }
  if(n.type==='approval'||n.type==='wait'||n.type==='schedule'){
   let approval=n.type==='approval';let due=Date.now()+Math.min(86400000,Math.max(1000,Number(c.ms)||1000));
   if(approval)extra.push(stmt(db,'INSERT OR IGNORE INTO approvals(id,org,execution,requester,status,created) VALUES(?,?,?,?,?,?)',id(),e.org,e.id,'motor','pendente',Date.now()));
   extra.push(stmt(db,'UPDATE executions SET cursor=?,output=?,status=?,updated=?,duration=duration+? WHERE id=?',cursor+1,JSON.stringify(data),approval?'aguardando aprovação':'pausada',Date.now(),Date.now()-start,e.id));
   extra.push(stmt(db,'UPDATE jobs SET state=?,due=?,lease=0 WHERE id=?',approval?'approval':'pending',due,claim.id));
   await db.batch(extra);return;
  }
  if(n.type==='error'&&c.fail)throw Error('Falha simulada');
  let output=JSON.stringify(data);
  extra.push(stmt(db,'INSERT OR IGNORE INTO steps(id,org,execution,position,type,input,output,duration,created) VALUES(?,?,?,?,?,?,?,?,?)',id(),e.org,e.id,cursor,n.type,before,output,Date.now()-t,Date.now()));
  extra.push(stmt(db,'UPDATE executions SET cursor=?,output=?,updated=? WHERE id=?',cursor+1,output,Date.now(),e.id));
  await db.batch(extra);if(stop)break;
 }
 await db.batch([stmt(db,"UPDATE executions SET status='concluída',duration=duration+?,updated=? WHERE id=?",Date.now()-start,Date.now(),e.id),stmt(db,"UPDATE jobs SET state='done',lease=0 WHERE id=?",claim.id)]);
 }catch(err){
 let retry=claim.attempts<4;let delay=[10000,30000,120000][claim.attempts-1]||120000;
 await db.batch([stmt(db,'UPDATE executions SET status=?,updated=?,duration=duration+? WHERE id=?',retry?'aguardando reprocessamento':'com erro',Date.now(),Date.now()-start,e.id),stmt(db,'UPDATE jobs SET state=?,due=?,lease=0 WHERE id=?',retry?'pending':'dead',Date.now()+delay,claim.id),stmt(db,'INSERT INTO notifications(id,org,title,kind,created) VALUES(?,?,?,?,?)',id(),e.org,String(err.message).slice(0,200),'erro',Date.now())]);
 }
}
export async function drain(db){let jobs=await all(db,"SELECT id FROM jobs WHERE (state='pending' AND due<=?) OR (state='running' AND lease<?) ORDER BY due LIMIT 10",Date.now(),Date.now());for(const j of jobs)await processJob(db,j.id);return jobs.length}
