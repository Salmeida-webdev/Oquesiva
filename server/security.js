const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const unhex=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
export const id=()=>crypto.randomUUID();
export const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export async function passwordHash(p,salt=random().slice(0,32)){
 const key=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:100000,hash:'SHA-256'},key,256);
 return salt+':'+hex(bits);
}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
export async function verifyPassword(p,h){return typeof h==='string'&&equal(await passwordHash(p,h.split(':')[0]),h)}
async function aes(secret){if(!secret||secret.length<32)throw Error('Chave de criptografia indisponível');return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)),'AES-GCM',false,['encrypt','decrypt'])}
export async function seal(s,secret){let iv=crypto.getRandomValues(new Uint8Array(12));return hex(iv)+':'+hex(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(secret),enc.encode(s)))}
export async function open(s,secret){let [iv,data]=s.split(':');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(iv)},await aes(secret),unhex(data)))}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes){let bits=0,v=0,out='';for(const b of bytes){v=(v<<8)|b;bits+=8;while(bits>=5){out+=alphabet[(v>>>(bits-5))&31];bits-=5}}if(bits)out+=alphabet[(v<<(5-bits))&31];return out}
function from32(s){let bits=0,v=0,out=[];for(const c of s.toUpperCase()){let n=alphabet.indexOf(c);if(n<0)continue;v=(v<<5)|n;bits+=5;if(bits>=8){out.push((v>>>(bits-8))&255);bits-=8}}return new Uint8Array(out)}
export async function totp(s,t=Date.now()){let key=await crypto.subtle.importKey('raw',from32(s),{name:'HMAC',hash:'SHA-1'},false,['sign']);let b=new Uint8Array(8);new DataView(b.buffer).setUint32(4,Math.floor(t/30000));let h=new Uint8Array(await crypto.subtle.sign('HMAC',key,b));let o=h[19]&15;return String(((h[o]&127)<<24|h[o+1]<<16|h[o+2]<<8|h[o+3])%1000000).padStart(6,'0')}
export async function verifyTotp(s,c){for(let d of [-1,0,1])if(equal(await totp(s,Date.now()+d*30000),c))return true;return false}
export async function hmac(s,body){let key=await crypto.subtle.importKey('raw',enc.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,enc.encode(body)))}
