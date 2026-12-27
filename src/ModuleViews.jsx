import React,{useEffect,useState} from 'react';
import {api,post} from './api';
import {Badge,Button,date,fmt} from './ui';
import {roles,roleActions,plans} from '../server/catalog';
import IntegrationTools from './IntegrationTools';
export function ModuleLead({kicker,title,description,image}){
 return <section className="module-lead"><div><span className="section-kicker">{kicker}</span><h1>{title}</h1><p>{description}</p></div>{image&&<img src={'/media/'+image} alt="" loading="lazy"/>}</section>
}
function Stats({items}){return <div className="module-stats">{items.map(([label,value,sub])=><div key={label}><small>{label}</small><strong>{value}</strong>{sub&&<span>{sub}</span>}</div>)}</div>}
function useResource(path,revision){
 const [state,setState]=useState({loading:true}),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setState({loading:true});api(path).then(rows=>{if(live)setState({rows})}).catch(e=>{if(live)setState({error:e.message})});return()=>{live=false}},[path,revision,retry]);
 return {...state,reload:()=>setRetry(n=>n+1)};
}
function ResourceState({resource,children}){if(resource.loading)return <p role="status">Consultando registros…</p>;if(resource.error)return <div className="resource-error"><p role="alert">{resource.error}</p><Button variant="secondary" onClick={resource.reload}>Tentar novamente</Button></div>;return children(resource.rows||[])}
export function WebhookView({flows,canManage,notify}){
 return <div className="module-stack"><ModuleLead kicker="INTEGRAÇÃO / EVENTOS" title="Webhooks" description="Receba eventos assinados e encaminhe cada chamada para um fluxo." image="flow-10.webp"/>
 <div className="module-guide"><b>Como funciona</b><p>Crie um endpoint associado a um fluxo. Guarde a chave retornada e assine o JSON compactado com HMAC SHA-256 no cabeçalho X-Webhook-Signature.</p><code>POST /webhooks/&#123;endpoint&#125;</code></div>
 <section className="panel"><h2>Endpoints do espaço</h2><IntegrationTools kind="hooks" flows={flows} canManage={canManage} notify={notify}/></section></div>
}
export function ImportView({canManage,onNew,revision,act}){
 const resource=useResource('/imports',revision);
 return <div className="module-stack"><ModuleLead kicker="DADOS / ENTRADA" title="Importações" description="Valide arquivos e acompanhe o histórico de cargas do espaço." image="flow-06.webp"/>
 <div className="module-guide"><b>Preparar uma carga</b><p>Envie CSV, Excel ou JSON com até 1.000 registros. Cada linha precisa de um campo id ou codigo. Registros repetidos no arquivo são ignorados.</p>{canManage&&<Button icon="upload" onClick={onNew}>Nova importação</Button>}</div>
 <section className="panel"><h2>Histórico de cargas</h2><ResourceState resource={resource}>{rows=><div className="resource-list">{rows.length?rows.map(r=><article key={r.id}><div><b>Carga {r.id.slice(0,8)}</b><small>{date(r.created)}</small></div><Badge>{r.status}</Badge>{canManage&&r.status==='concluída'&&<Button variant="secondary" onClick={()=>act(()=>post('/imports/'+r.id+'/undo'),'Importação revertida.')}>Reverter</Button>}</article>):<p>Nenhuma carga registrada. Use Nova importação para iniciar uma carga.</p>}</div>}</ResourceState></section></div>
}
export function SecurityView({user,logs,setupMfa,act,revision}){
 const sessions=useResource('/auth/sessions',revision);
 return <div className="module-stack"><ModuleLead kicker="GOVERNANÇA / SEGURANÇA" title="Segurança" description="Proteja sua conta e acompanhe os acessos ao espaço de trabalho." image="flow-03.webp"/>
 <Stats items={[['Segundo fator',user.mfa?'Ativo':'Inativo','Autenticação da conta'],['Perfil',roles.find(r=>r[0]===user.role)?.[1]||user.role,'Permissões da sessão'],['Eventos recentes',fmt(logs.length),'Auditoria carregada']]}/>
 <section className="panel"><h2>Autenticação multifator</h2><p>Configure um aplicativo autenticador e guarde os códigos de recuperação gerados.</p><Button onClick={setupMfa}>Configurar MFA</Button></section>
 <section className="panel"><h2>Sessões ativas</h2><ResourceState resource={sessions}>{rows=><div className="resource-list">{rows.length?rows.map(s=><article key={s.id}><div><b>{s.device||'Navegador'}</b><small>Início {date(s.created)} · Expira {date(s.expires)}</small></div><Button variant="secondary" onClick={async()=>{await act(()=>post('/auth/sessions/revoke',{id:s.id}),'Sessão encerrada.');sessions.reload()}}>Encerrar</Button></article>):<p>Nenhuma sessão encontrada.</p>}</div>}</ResourceState></section>
 <section className="panel"><h2>Trilha de auditoria</h2><div className="resource-list">{logs.slice(0,12).map(l=><article key={l.id}><div><b>{l.action}</b><small>{l.detail} · {date(l.created)}</small></div></article>)}{!logs.length&&<p>Os eventos de acesso e alteração aparecerão aqui.</p>}</div></section></div>
}
export function DocumentationView({flows,can,notify}){
 const [tab,setTab]=useState('API');
 let base=import.meta.env.VITE_API_URL||'/api';
 async function copy(){try{await navigator.clipboard.writeText('GET '+base+'/health');notify('Endereço copiado.')}catch{notify('Não foi possível copiar.')}} 
 return <div className="module-stack"><ModuleLead kicker="DESENVOLVIMENTO / REFERÊNCIA" title="Documentação" description="Consulte a API e gerencie recursos de integração do espaço." image="scene-2.webp"/>
 <div className="tabs">{['API','Agendamentos','OAuth'].map(t=><button key={t} className={tab===t?'active':''} onClick={()=>setTab(t)}>{t}</button>)}</div>
 {tab==='API'?<><section className="panel"><h2>Referência OpenAPI</h2><p>O contrato descreve os endpoints, métodos e requisitos de autenticação da API.</p><div className="action-row"><a className="btn primary" href={base+'/openapi.json'} target="_blank" rel="noreferrer">Abrir contrato JSON ↗</a><Button variant="secondary" onClick={copy}>Copiar endpoint de saúde</Button></div><pre>GET {base}/health</pre></section>
 <div className="module-guide"><b>Autenticação</b><p>Endpoints protegidos recebem o token de sessão no cabeçalho Authorization: Bearer. O token é emitido em POST /auth/login.</p></div></>:<section className="panel"><h2>{tab}</h2><IntegrationTools kind={tab==='OAuth'?'oauth':'schedules'} flows={flows} canManage={can(tab==='OAuth'?'oauth':'flow')} notify={notify}/></section>}</div>
}
export function TeamContext({user,users,policies}){
 const [role,setRole]=useState(user.role);
 const labels={read:'Consulta',flow:'Gestão de fluxos',execute:'Execução',connect:'Conectores',billing:'Planos',users:'Equipe',import:'Importação',oauth:'OAuth',webhook:'Webhooks',report:'Relatórios'};
 let allowed=roleActions[role]||[];
 return <section className="panel module-stack"><div className="panel-head"><div><h2>Permissões por perfil</h2><p>Consulte as ações disponíveis e as políticas adicionais.</p></div><select aria-label="Perfil para consultar permissões" value={role} onChange={e=>setRole(e.target.value)}>{roles.map(([r,l])=><option key={r} value={r}>{l}</option>)}</select></div>
 <div className="permission-grid">{Object.entries(labels).map(([k,l])=><div key={k}><span>{l}</span><Badge tone={allowed.includes('*')||allowed.includes(k)?'green':'amber'}>{allowed.includes('*')||allowed.includes(k)?'permitido':'restrito'}</Badge></div>)}</div><small>{policies.filter(p=>p.role===role).length} políticas adicionais para este perfil.</small></section>
}
export function PlanContext({plan,monthly,subscription}){
 return <section className="panel module-stack"><h2>Uso da franquia</h2><p>Consumo mensal contabilizado no espaço de trabalho.</p><div className="plan-meter"><i style={{width:Math.min(100,monthly/(plan.limit+(subscription?.credits||0))*100)+'%'}}/></div><small>{fmt(monthly)} de {fmt(plan.limit+(subscription?.credits||0))} execuções</small>
 <div className="permission-grid">{plans.map(p=><div key={p.name}><span>{p.name}</span><b>{fmt(p.limit)} exec./mês</b></div>)}</div></section>
}
export function ApprovalGuide({approvals,flows,canExecute,run,go}){
 const example=flows.find(f=>f.name==='Aprovação de pedidos');
 return <><Stats items={[['Pendentes',fmt(approvals.filter(a=>a.status==='pendente').length)],['Aprovadas',fmt(approvals.filter(a=>a.status==='aprovada').length)],['Rejeitadas',fmt(approvals.filter(a=>a.status==='rejeitada').length)]]}/>
 {!approvals.length&&<div className="module-guide"><b>Como gerar uma solicitação</b><p>Execute um fluxo com uma etapa de aprovação. A decisão fica registrada e o fluxo continua após a autorização.</p><div className="action-row">{example&&canExecute&&<Button onClick={()=>run(example)}>Executar fluxo de aprovação</Button>}<Button variant="secondary" onClick={()=>go('Automações')}>Ver automações</Button></div></div>}</>
}
export function ExecutionContext({executions}){
 return <Stats items={[['Carregadas',fmt(executions.length),'Últimos registros'],['Concluídas',fmt(executions.filter(e=>e.status==='concluída').length)],['Com erro',fmt(executions.filter(e=>e.status==='com erro').length)],['Em andamento',fmt(executions.filter(e=>!['concluída','com erro','cancelada'].includes(e.status)).length)]]}/>
}
