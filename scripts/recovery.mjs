import {localDatabase} from '../server/sqlite.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {definition,templates,demoInput} from '../server/catalog.js';
import {enqueue,drain,one} from '../server/engine.js';
const db=localDatabase();
db.exec(readFileSync(new URL('../migrations/0001_schema.sql',import.meta.url),'utf8'));
const now=Date.now();
db.exec("INSERT INTO orgs VALUES('recovery','Teste','Personalizado',"+now+"); INSERT INTO subscriptions VALUES('recovery','Personalizado',0,'ativo',"+now+"); INSERT INTO connections(id,org,kind,name,env,status) VALUES('erp','recovery','erp','ERP','homologação','indisponível');");
const flow={id:'flow',version:1,definition:JSON.stringify(definition(templates.find(t=>t.name==='Novo pedido para o ERP')||templates[0]))};
for(let i=0;i<1000;i++)await enqueue(db,'recovery',flow,{...demoInput,order_id:'R-'+i},'recovery-'+i);
const start=performance.now();while(await drain(db)){}
const failed=await one(db,"SELECT COUNT(*) n FROM executions WHERE status='aguardando reprocessamento'");
db.exec("UPDATE connections SET status='conectado' WHERE org='recovery'; UPDATE jobs SET due=0 WHERE state='pending';");
let duplicates=0;
for(let i=0;i<500;i++)if((await enqueue(db,'recovery',flow,demoInput,'recovery-'+i)).duplicate)duplicates++;
while(await drain(db)){}
const completed=await one(db,"SELECT COUNT(*) n FROM executions WHERE status='concluída'");
const records=await one(db,'SELECT COUNT(*) n FROM records');
const result={environment:'SQLite local em memória',events:1000,awaiting_retry:failed.n,completed:completed.n,records:records.n,duplicates_detected:duplicates,elapsed_ms:Math.round(performance.now()-start)};
console.log(result);
writeFileSync(new URL('../docs/recuperacao.json',import.meta.url),JSON.stringify(result,null,2));
if(failed.n!==1000||completed.n!==1000||duplicates!==500)process.exitCode=1;
db.close();
