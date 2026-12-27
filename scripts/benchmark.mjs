import {localDatabase} from '../server/sqlite.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {definition,templates,demoInput} from '../server/catalog.js';
import {enqueue,drain,one} from '../server/engine.js';
const schema=readFileSync(new URL('../migrations/0001_schema.sql',import.meta.url),'utf8');
let results=[];
for(let n of [100,1000,5000,10000]){
 let db=localDatabase();db.exec(schema);let now=Date.now(),def=JSON.stringify(definition(templates[0]));
 db.exec("INSERT INTO orgs VALUES('bench','Teste','Personalizado',"+now+"); INSERT INTO subscriptions VALUES('bench','Personalizado',0,'ativo',"+now+");");
 let flow={id:'flow',version:1,definition:def};
 let t=performance.now();
 for(let i=0;i<n;i++)await enqueue(db,'bench',flow,{...demoInput,order_id:'P-'+i},'event-'+i);
 let receivedMs=performance.now()-t;
 let duplicates=0;for(let i=0;i<Math.min(n,500);i++){let r=await enqueue(db,'bench',flow,demoInput,'event-'+i);if(r.duplicate)duplicates++}
 let processStart=performance.now();while(await drain(db)){}
 let elapsed=performance.now()-processStart,done=await one(db,"SELECT COUNT(*) n FROM executions WHERE status='concluída'"),records=await one(db,'SELECT COUNT(*) n FROM records');
 results.push({events:n,completed:done.n,records:records.n,duplicates,enqueue_ms:Math.round(receivedMs),process_ms:Math.round(elapsed),events_per_second:Math.round(n/(elapsed/1000)),memory_mb:Math.round(process.memoryUsage().rss/1048576)});
 db.close();console.log(results.at(-1));
}
writeFileSync(new URL('../docs/benchmark.json',import.meta.url),JSON.stringify({date:new Date().toISOString(),environment:'Node.js SQLite em memória, execução sequencial local',results},null,2));
