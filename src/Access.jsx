import React,{useState} from 'react';
import {roles} from '../server/catalog';
import {Brand,Button,Icon} from './ui';
import {post} from './api';
const descriptions={owner:'Gestão da operação',admin:'Equipe e configurações',developer:'Fluxos e integrações',operator:'Execuções',analyst:'Indicadores',auditor:'Rastreabilidade',finance:'Planos e consumo'};
export function ProfilePicker({selected,onSelect,compact=false}){
 return <div className={'profile-grid '+(compact?'compact':'')}>{roles.map(([id,label],i)=><button type="button" key={id} className={'profile-option '+(selected===id?'selected':'')} aria-pressed={selected===id} onClick={()=>onSelect(id)}><span className="profile-number">{String(i+1).padStart(2,'0')}</span><span><b>{label}</b>{!compact&&<small>{descriptions[id]}</small>}</span></button>)}</div>
}
export default function Access({initialRole='owner',onBack,onSuccess,onRegister}){
 const [role,setRole]=useState(initialRole),[email,setEmail]=useState(initialRole+'@oquesiva.demo'),[password,setPassword]=useState('Oquesiva@Demo2026!'),[code,setCode]=useState(''),[mfa,setMfa]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function choose(r){setRole(r);setEmail(r?r+'@oquesiva.demo':'');setPassword(r?'Oquesiva@Demo2026!':'');setError('');setMfa(false);setCode('')}
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{let r=await post('/auth/login',{email,password,...(mfa?{code}:{})});if(r.mfaRequired){setMfa(true);return}onSuccess(r)}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <div className="access-page">
 <header className="access-header"><button onClick={onBack} aria-label="Voltar ao início"><Brand/></button><button className="back-link" onClick={onBack}>← Início</button></header>
 <main className="access-layout">
 <section className="access-intro"><img src="/media/scene-3.webp" alt=""/><div className="access-intro-copy"><span className="eyebrow dark">OQUESIVA / ACESSO</span><h1>Seu espaço<br/><em>de trabalho.</em></h1><p>Integrações, fluxos e operações em um só lugar.</p></div></section>
 <section className="access-form"><div className="access-title"><span className="section-kicker">ACESSO À PLATAFORMA</span><h2>Entrar no painel</h2><p>Selecione um perfil ou informe suas credenciais.</p></div>
 <div className="access-profiles"><div className="section-kicker">PERFIL DE ACESSO</div><ProfilePicker selected={role} onSelect={choose} compact/><label className="compact-profile">Perfil de acesso<select value={role} onChange={e=>choose(e.target.value)}><option value="">Credenciais próprias</option>{roles.map(([id,l])=><option key={id} value={id}>{l}</option>)}</select></label></div>
 <form className="form access-credentials" onSubmit={submit}>
 <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={e=>{setEmail(e.target.value);setRole('')}}/></label>
 <label>Senha<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {mfa&&<label>Código de autenticação<input required value={code} onChange={e=>setCode(e.target.value)}/></label>}
 {error&&<p className="error" role="alert">{error}</p>}
 <div className="access-actions"><Button type="submit" icon="login" disabled={busy}>{busy?'Autenticando…':'Entrar no painel'}</Button><button type="button" className="text-btn" onClick={onRegister}>Cadastrar empresa</button></div>
 </form></section></main>
 <footer className="access-footer">DEMO · Desenvolvido por LMX Soluções Digitais/Segundo Almeida</footer></div>
}
