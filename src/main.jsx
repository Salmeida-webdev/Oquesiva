import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Landing from './Landing';
import Workspace from './Workspace';
import Access from './Access';
import {api,post} from './api';
import {Dialog,Button,Brand} from './ui';
import './style.css';
import './identity.css';

const storedUser=()=>{try{return sessionStorage.getItem('oq-token')?JSON.parse(sessionStorage.getItem('oq-user')||'null'):null}catch{return null}};
function App(){
 const [user,setUser]=useState(storedUser),[route,setRoute]=useState(location.hash.startsWith('#/acesso')?'access':'home'),[role,setRole]=useState('owner'),[register,setRegister]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 function notify(m){setNotice(m);setTimeout(()=>setNotice(''),4000)}
 function navigate(to){history.pushState({},'',to==='access'?'#/acesso':location.pathname+location.search);setRoute(to);window.scrollTo(0,0)}
 useEffect(()=>{const pop=()=>{setRoute(location.hash.startsWith('#/acesso')?'access':'home');window.scrollTo(0,0)};addEventListener('popstate',pop);return()=>removeEventListener('popstate',pop)},[]);
 useEffect(()=>{if(!sessionStorage.getItem('oq-token'))return;let alive=true;api('/auth/me').then(u=>{if(alive){setUser(u);sessionStorage.setItem('oq-user',JSON.stringify(u))}}).catch(e=>{if(alive&&e.status===401){sessionStorage.removeItem('oq-token');sessionStorage.removeItem('oq-user');setUser(null);navigate('access');notify('Sessão expirada. Entre novamente.')}});return()=>{alive=false}},[]);
 function openAccess(r){setRole(typeof r==='string'?r:'owner');navigate('access')}
 function success(r){sessionStorage.setItem('oq-token',r.token);sessionStorage.setItem('oq-user',JSON.stringify(r.user));setUser(r.user);setRegister(false);navigate('home');notify('Acesso autorizado.')}
 async function logout(){let pending=post('/auth/logout').catch(()=>{});sessionStorage.removeItem('oq-token');sessionStorage.removeItem('oq-user');setUser(null);openAccess('owner');await pending}
 async function submitRegister(e){e.preventDefault();setBusy(true);setError('');let f=new FormData(e.currentTarget);try{success(await post('/auth/register',Object.fromEntries(f)))}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <>{user?<Workspace user={user} logout={logout} notify={notify}/>:route==='access'?<Access key={role} initialRole={role} onBack={()=>navigate('home')} onSuccess={success} onRegister={()=>{setError('');setRegister(true)}}/>:<Landing openLogin={openAccess} openRegister={()=>{setError('');setRegister(true)}}/>}
 {register&&<Dialog title="Cadastrar empresa" subtitle="Crie um espaço de trabalho independente." onClose={()=>setRegister(false)}><form className="form" onSubmit={submitRegister}><label>Empresa<input name="company" required/></label><label>Nome<input name="name" required/></label><label>E-mail<input name="email" type="email" required/></label><label>Senha (mínimo 12 caracteres)<input name="password" type="password" minLength={12} required/></label>{error&&<p className="error" role="alert">{error}</p>}<Button type="submit" disabled={busy}>{busy?'Criando espaço…':'Criar espaço'}</Button></form></Dialog>}
 {notice&&<div className="toast" role="status">{notice}</div>}</>
}
createRoot(document.getElementById('root')).render(<App/>);
