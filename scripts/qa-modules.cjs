const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const bin=(await import('@sparticuz/chromium')).default,browser=await chromium.launch({executablePath:await bin.executablePath(),headless:true,args:bin.args});
 for(const [width,height] of [[1440,900],[1366,768],[390,844],[320,568],[844,390]]){
  const page=await browser.newPage({viewport:{width,height}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/',{waitUntil:'networkidle'});
  await page.getByRole('button',{name:'Acessar painel'}).first().click();
  await page.getByRole('heading',{name:'Entrar no painel'}).waitFor();
  const bounds=await page.evaluate(()=>({h:innerHeight,w:innerWidth,sh:document.documentElement.scrollHeight,sw:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('.access-page input,.access-page button,.access-page select')].filter(e=>getComputedStyle(e).display!=='none'&&e.getClientRects().length).map(e=>({text:e.textContent.slice(0,20)||e.type,top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}));
  assert.equal(bounds.sh,height,JSON.stringify(bounds));assert.equal(bounds.sw,width);
  for(const c of bounds.controls)assert.ok(c.top>=0&&c.bottom<=height+1&&c.left>=0&&c.right<=width+1,JSON.stringify({width,height,c}));
  await page.screenshot({path:'docs/acesso-'+width+'x'+height+'.png'});
  await page.getByRole('button',{name:'Entrar no painel'}).click();
  await page.getByRole('heading',{name:'Visão geral da operação'}).waitFor({timeout:45000});
  if(width===1440){
   const names=['Automações','Conectores','Execuções','Aprovações','Webhooks','Importações','Relatórios','Equipe e acesso','Planos e consumo','Segurança','Sandbox','Documentação'];
   for(const name of names){
    await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
    await page.locator('main h1').first().waitFor();
    await page.waitForTimeout(250);
    const bad=await page.evaluate(()=>[...document.querySelectorAll('main img')].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src));
    assert.deepEqual(bad,[],name);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name);
    console.log('Módulo OK',name);
   }
   await page.getByRole('button',{name:'Agendamentos',exact:true}).click();
   await page.getByRole('heading',{name:'Agendamentos',level:2}).waitFor();
   await page.getByRole('button',{name:'OAuth',exact:true}).click();
   await page.getByRole('heading',{name:'OAuth',level:2}).waitFor();
  }
  assert.deepEqual(errors,[]);console.log('Acesso OK',width,height);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
