export const roles = [
 ['owner','Proprietário'],['admin','Administrador'],['developer','Desenvolvedor'],['operator','Operador'],['analyst','Analista'],['auditor','Auditor'],['finance','Financeiro']
];
export const connectors = [
 ['loja-a','Loja virtual A','Pedidos, clientes e pagamentos','commerce'],
 ['loja-b','Loja virtual B','Catálogo e cancelamentos','commerce'],
 ['erp','ERP','Vendas, estoque e faturamento','business'],
 ['crm','CRM','Contatos e oportunidades','business'],
 ['financeiro','Financeiro','Receitas e recebimentos','finance'],
 ['transportadora','Transportadora','Fretes e rastreamento','logistics'],
 ['planilhas','Planilhas','Importação e atualização','data'],
 ['database','Banco interno','Registros autorizados','data'],
 ['email','E-mail','Caixa de mensagens local','message'],
 ['whatsapp','WhatsApp','Avisos internos simulados','message'],
 ['webhook','Webhooks','Recepção de eventos próprios','message'],
 ['rest','API REST interna','Serviços autorizados','data']
].map(([id,name,description,category])=>({id,name,description,category}));
export const plans = [
 {name:'Gratuito',limit:100,flows:3,price:0},{name:'Inicial',limit:2000,flows:15,price:49},{name:'Profissional',limit:10000,flows:50,price:149},{name:'Empresarial',limit:50000,flows:200,price:399},{name:'Personalizado',limit:100000,flows:500,price:null}
];
export const blocks = [
 ['trigger','Gatilho'],['http','API interna'],['condition','Condição'],['filter','Filtro'],['transform','Transformação'],['map','Mapeamento'],['loop','Repetição'],['wait','Espera'],['schedule','Agendamento'],['approval','Aprovação'],['notify','Notificação'],['aggregate','Agregação'],['error','Tratamento de erro'],['end','Encerramento']
];
export const templates = [
 ['Novo pedido para o ERP','loja-a','erp','pedidos','vendas'],
 ['Novo cliente para o CRM','loja-a','crm','clientes','contatos'],
 ['Pagamento para o financeiro','loja-a','financeiro','pagamentos','recebimentos'],
 ['Baixa de estoque por venda','erp','erp','vendas','movimentos'],
 ['Reposição de estoque','erp','erp','estoque','compras'],
 ['Pedido para transportadora','erp','transportadora','vendas','fretes'],
 ['Aviso de rastreamento','transportadora','email','entregas','mensagens'],
 ['Devolução de estoque','loja-b','erp','cancelamentos','movimentos'],
 ['Distribuição de leads','crm','crm','leads','oportunidades'],
 ['Importação de produtos','planilhas','erp','produtos','produtos'],
 ['Migração de clientes','loja-a','loja-b','clientes','clientes'],
 ['Sincronização de preços','erp','loja-a','produtos','produtos'],
 ['Relatório de vendas','erp','database','vendas','relatorios'],
 ['Aprovação de pedidos','loja-a','erp','pedidos','vendas'],
 ['Aviso financeiro','financeiro','whatsapp','recebimentos','mensagens']
].map(([name,source,target,from,to],i)=>({id:'tpl-'+i,name,source,target,from,to,category:['Comércio','Relacionamento','Financeiro','Operações'][i%4]}));
export function definition(t=templates[0]) {
 return [
 {id:'start',type:'trigger',config:{event:'manual'}},
 {id:'mapping',type:'map',config:{fields:[{from:'customer_name',to:'nome_cliente',op:'trim'},{from:'order_id',to:'codigo',op:'copy'},{from:'total_amount',to:'valor',op:'number'}]}},
 ...(t.id==='tpl-13'?[{id:'approval',type:'approval',config:{}}]:[]),
 {id:'write',type:'http',config:{connector:t.target,collection:t.to}},
 {id:'finish',type:'end',config:{}}
 ];
}
export const demoInput = {customer_name:'Marina Costa',customer_email:'marina@example.test',order_id:'PED-1042',total_amount:349.9,payment_status:'aprovado'};
export const roleActions = {
 owner:['*'],admin:['*'],developer:['read','flow','execute','connect','webhook','import','oauth'],operator:['read','execute'],analyst:['read','report'],auditor:['read','report'],finance:['read','billing','report']
};
