import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const root=resolve('dist');
let html=await readFile(resolve(root,'index.html'),'utf8');
const scripts=[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g)];
if(!scripts.length)throw Error('Nenhum script de entrada encontrado.');
let hashes=[];
for(const tag of scripts){
 const src=tag[1];if(!/^\/assets\/[\w.-]+\.js$/.test(src))throw Error('Script inesperado: '+src);
 const bytes=await readFile(resolve(root,'.'+src));
 const hash='sha384-'+createHash('sha384').update(bytes).digest('base64');
 hashes.push("'"+hash+"'");
 html=html.replace(tag[0],tag[0].replace('<script','<script integrity="'+hash+'" crossorigin="anonymous"'));
}
if(/<script\b(?![^>]*\bsrc=)/i.test(html))throw Error('Script inline não autorizado.');
const csp=["default-src 'self'","script-src "+hashes.join(' ')+" 'strict-dynamic' 'self'","style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","font-src 'self' data:","connect-src 'self' https://oquesiva-api.lmxsds.workers.dev","object-src 'none'","base-uri 'self'","frame-src 'none'","frame-ancestors 'none'","form-action 'self'"].join('; ');
await writeFile(resolve(root,'index.html'),html);
await writeFile(resolve(root,'_headers'),`/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
/
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/media/*
  Cache-Control: public, max-age=86400
`);
console.log('CSP e integridade dos scripts geradas.');
