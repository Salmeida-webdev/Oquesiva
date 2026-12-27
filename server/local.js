import {createServer} from 'node:http';
import {localDatabase,migrate} from './sqlite.js';
import {handle,scheduled} from './api.js';
import {random} from './security.js';
let DB=localDatabase('oquesiva-local.sqlite');migrate(DB);
let env={DB,AUTH_KEY:process.env.AUTH_KEY||'local-only-key-for-oquesiva-development-123456789',ALLOWED_ORIGINS:'http://localhost:5173,http://127.0.0.1:5173'};
let server=createServer(async(req,res)=>{try{
 let chunks=[];for await(const c of req)chunks.push(c);
 let request=new Request('http://localhost:8787'+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
 let r=await handle(request,env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());
 }catch(e){res.writeHead(500);res.end(e.message)}});
server.listen(8787,'127.0.0.1',()=>console.log('API local em http://127.0.0.1:8787'));
setInterval(()=>scheduled(env).catch(console.error),60000).unref();
