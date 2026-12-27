import {passwordHash,hash,id} from './security.js';
import {roles,connectors,templates,definition,demoInput} from './catalog.js';
export const demoPassword='Oquesiva@Demo2026!';
const quote=v=>v==null?'NULL':typeof v==='number'?String(v):"'"+String(v).replaceAll("'","''")+"'";
export async function seedSQL(){
 let sql=[],now=Date.now();
 function insert(table,cols,vals){sql.push('INSERT OR IGNORE INTO '+table+'('+cols.join(',')+') VALUES('+vals.map(quote).join(',')+');')}
 for(const [org,name] of [['demo','Operação Atlas'],['demo-b','Núcleo Horizonte']]){
 insert('orgs',['id','name','plan','created'],[org,name,'Profissional',now]);
 insert('subscriptions',['org','plan','credits','status','renew'],[org,'Profissional',0,'ativo',now+30*86400000]);
 for(const [role,label] of roles)insert('users',['id','org','email','name','role','password','department'],[org+'-'+role,org,role+(org==='demo'?'':'-b')+'@oquesiva.demo',label,role,await passwordHash(demoPassword),role==='finance'?'Financeiro':'Operações']);
 for(const c of connectors)insert('connections',['id','org','kind','name','env','status'],[org+'-'+c.id,org,c.id,c.name,'homologação','conectado']);
 for(const [i,t] of templates.entries()){
 let fid=org+'-flow-'+i,def=JSON.stringify(definition(t));
 insert('flows',['id','org','name','description','status','env','owner','definition','version','updated'],[fid,org,t.name,'Integração demonstrativa de '+t.source+' para '+t.target,i<10?'ativa':'rascunho','homologação',org+'-developer',def,1,now-i*3600000]);
 insert('versions',['id','org','flow','version','definition','author','created'],[org+'-ver-'+i,org,fid,1,def,org+'-developer',now]);
 }
 for(let i=0;i<48;i++){
 let t=templates[i%10],eid=org+'-history-'+i,when=now-(i+1)*3600000*3,failed=i%13===0;
 insert('executions',['id','org','flow','version','definition','dedupe','status','input','output','cursor','created','updated','duration'],[eid,org,org+'-flow-'+(i%10),1,JSON.stringify(definition(t)),'history-'+i,failed?'com erro':'concluída',JSON.stringify({...demoInput,order_id:'PED-'+(1042+i)}),JSON.stringify({codigo:'PED-'+(1042+i)}),failed?1:5,when,when,90+(i*31)%340]);
 }
 insert('notifications',['id','org','title','kind','created'],[org+'-notice',org,'Ambiente de demonstração disponível','info',now]);
 }
 return sql.join('\n');
}
if(typeof process!=='undefined'&&process.argv[1]?.endsWith('seed.js')){const fs=await import('node:fs/promises');await fs.writeFile(new URL('../migrations/0002_demo.sql',import.meta.url),await seedSQL())}
