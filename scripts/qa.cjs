const {chromium}=require('playwright-core');
(async()=>{let bin=(await import('@sparticuz/chromium')).default;let browser=await chromium.launch({executablePath:await bin.executablePath(),headless:true,args:bin.args});let errors=[];
for(let [width,height] of [[1440,900],[768,1024],[390,844],[320,720]]){
 let page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/',{waitUntil:'networkidle'});
 await page.screenshot({path:'docs/landing-'+width+'.png'});
 let landing=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
 await page.getByRole('button',{name:'Acessar painel'}).first().click();
 await page.getByRole('button',{name:'Entrar no painel'}).click();
 await page.getByText('Visão geral da operação').waitFor({timeout:15000});
 await page.screenshot({path:'docs/painel-'+width+'.png'});
 let panel=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
 console.log({landing,panel});
 await page.close();
}console.log('page errors',errors);await browser.close();if(errors.length)process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
