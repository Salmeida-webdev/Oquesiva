import React,{useEffect,useState} from 'react';
import {api,post} from './api';
import {Button,Badge,date} from './ui';
export default function IntegrationTools({kind,flows,notify,canManage}){
 let [rows,setRows]=useState([]),[grants,setGrants]=useState([]),[selected,setSelected]=useState(''),[secret,setSecret]=useState(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const path=kind==='oauth'?'/oauth/clients':kind==='hooks'?'/webhooks':'/schedules';
 async function load(){setLoading(true);try{let r=await api(path);setRows(r);if(kind==='oauth')setGrants(await api('/oauth/grants'));setErr('')}catch(e){setErr(e.message)}finally{setLoading(false)}}
 useEffect(()=>{load()},[kind]);
 async function action(fn){setBusy(true);try{let r=await fn();if(r?.secret||r?.code)setSecret(r);setSelected('');await load();notify('Operação concluída.');return true}catch(e){setErr(e.message);return false}finally{setBusy(false)}}
 async function create(e){e.preventDefault();let f=Object.fromEntries(new FormData(e.currentTarget));if(kind==='schedules')f.interval_ms=Number(f.minutes)*60000;if(await action(()=>post(path,f)))e.target.reset()}
 return <div className="form">
 {canManage&&<form className="form" onSubmit={create}>
 {kind==='oauth'?<><label>Nome da aplicação<input name="name" required/></label><label>URL de retorno HTTPS<input name="redirect" type="url" required/></label></>:<><label>Automação<select name="flow">{flows.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>{kind==='schedules'&&<label>Intervalo em minutos<input name="minutes" type="number" min="1" max="1440" defaultValue="60" required/></label>}</>}
 <Button type="submit" icon="plus" disabled={busy||(!flows.length&&kind!=='oauth')}>Criar {kind==='oauth'?'aplicação':kind==='hooks'?'endpoint':'agendamento'}</Button></form>}
 {secret&&<div className="list-item"><b>Guarde os dados desta operação</b><pre>{JSON.stringify(secret,null,2)}</pre><Button variant="secondary" onClick={()=>setSecret(null)}>Ocultar</Button></div>}
 <h3>{kind==='oauth'?'Aplicações registradas':kind==='hooks'?'Endpoints':'Agendamentos'}</h3>
 {loading?<p role="status">Consultando registros…</p>:rows.length?rows.map(r=><div className="list-item" key={r.id}><div className="resource-name"><b>{r.name||flows.find(f=>f.id===r.flow)?.name||r.id.slice(-8)}</b><small>{kind==='hooks'?'/webhooks/'+r.id:kind==='schedules'?'Intervalo de '+Math.round(r.interval_ms/60000)+' min · Próxima execução '+date(r.next_run):r.redirect}</small></div>
 {kind==='oauth'?<Button variant="secondary" onClick={()=>{setSelected(r.id);setSecret(null)}}>Consentimento</Button>:<><Badge>{r.active?'ativo':'pausada'}</Badge>{canManage&&<Button variant="secondary" onClick={()=>action(()=>api(path+'/'+r.id,{method:'PUT',body:{active:!r.active}}))}>{r.active?'Pausar':'Ativar'}</Button>}</>}
 </div>):<div className="module-guide"><b>{kind==='oauth'?'Nenhuma aplicação registrada':kind==='hooks'?'Nenhum endpoint criado':'Nenhum agendamento ativo'}</b><p>{canManage?'Use o formulário acima para cadastrar o primeiro recurso.':'Solicite a um perfil autorizado o cadastro deste recurso.'}</p></div>}
 {kind==='oauth'&&selected&&<div className="list-item"><p>A aplicação {rows.find(r=>r.id===selected)?.name} solicita leitura de registros.</p><Button disabled={busy} onClick={()=>action(()=>post('/oauth/consent',{client:selected,redirect:rows.find(r=>r.id===selected).redirect,approve:true}))}>Autorizar leitura</Button><Button variant="secondary" onClick={()=>{setSelected('');notify('Consentimento negado.')}}>Negar</Button></div>}
 {kind==='oauth'&&grants.length>0&&<><h3>Consentimentos</h3>{grants.map(g=><div className="list-item" key={g.id}><span>{g.scope} · {g.revoked?'revogado':'autorizado'}</span>{!g.revoked&&<Button variant="secondary" onClick={()=>action(()=>post('/oauth/revoke',{id:g.id}))}>Revogar</Button>}</div>)}</>}
 {err&&<p className="error">{err}</p>}
 </div>
}
