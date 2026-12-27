const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 let bin=(await import('@sparticuz/chromium')).default;
 let browser=await chromium.launch({executablePath:await bin.executablePath(),headless:true,args:bin.args});
 for(let width of [1440,768,390,320]){
  let page=await browser.newPage({viewport:{width,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/',{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'O fluxo conecta. A operação evolui.'}).waitFor();
  await page.screenshot({path:'docs/revisao-landing-'+width+'.png'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.getByRole('button',{name:'Acessar painel'}).first().click();
  await page.getByRole('heading',{name:'Selecione um perfil'}).waitFor();
  assert.equal(await page.locator('.profile-option').count(),7);
  await page.getByRole('button',{name:/Operador/}).click();
  assert.equal(await page.getByLabel('E-mail',{exact:true}).inputValue(),'operator@oquesiva.demo');
  await page.getByRole('button',{name:'Entrar no painel'}).click();
  await page.getByRole('heading',{name:'Visão geral da operação'}).waitFor({timeout:45000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.screenshot({path:'docs/revisao-painel-'+width+'.png'});
  assert.deepEqual(errors,[]);
  console.log('OK',width);await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
