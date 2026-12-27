import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ShoppingBag,Boxes,Users,Wallet,Truck,Sheet,Database,Mail,MessageCircle,Webhook,Braces} from 'lucide-react';
import {Resvg} from '@resvg/resvg-js';
import {writeFileSync} from 'node:fs';
const icons={'loja-a':ShoppingBag,'loja-b':ShoppingBag,erp:Boxes,crm:Users,financeiro:Wallet,transportadora:Truck,planilhas:Sheet,database:Database,email:Mail,whatsapp:MessageCircle,webhook:Webhook,rest:Braces};
for(let [name,C] of Object.entries(icons)){let svg=renderToStaticMarkup(React.createElement(C,{size:96,color:'#174d45',strokeWidth:1.8}));writeFileSync('public/icons/'+name+'.png',new Resvg(svg).render().asPng())}
