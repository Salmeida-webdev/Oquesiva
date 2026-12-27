const base=import.meta.env.VITE_API_URL||(import.meta.env.PROD?'https://oquesiva-api.lmxsds.workers.dev':'/api');
export async function api(path,options={}){
 let token=sessionStorage.getItem('oq-token'),controller=new AbortController();
 let timer=setTimeout(()=>controller.abort(),path==='/auth/login'||path==='/auth/register'?45000:20000);
 try{
 let res=await fetch(base+path,{...options,signal:controller.signal,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers},...(options.body&&typeof options.body!=='string'?{body:JSON.stringify(options.body)}:{})});
 let data=await res.json().catch(()=>({}));
 if(!res.ok){let e=Error(data.error||'Não foi possível concluir a operação.');e.status=res.status;throw e}return data;
 }catch(e){if(e.name==='AbortError')throw Error('A conexão demorou mais que o esperado. Tente novamente.');if(e instanceof TypeError)throw Error('Não foi possível conectar à API. Verifique sua conexão e tente novamente.');throw e}finally{clearTimeout(timer)}
}
export const post=(p,b={})=>api(p,{method:'POST',body:b});
