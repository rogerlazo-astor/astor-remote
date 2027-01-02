// Local UI smoke: fake auth, fake leads, fake catalogue; no network/patient data.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const files={'/gestion.html':'text/html','/gestion.css':'text/css','/gestion.js':'application/javascript','/gestion.rules.js':'application/javascript','/supabase.config.js':'application/javascript','/icon.svg':'image/svg+xml','/assets/lbm-logo.jpg':'image/jpeg','/brand-lbm.css':'text/css'};
const srv=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;if(!files[pathname]){res.writeHead(404);return res.end()}res.writeHead(200,{'content-type':files[pathname]});res.end(fs.readFileSync(path.join(root,pathname.slice(1))))});
const fixtures=[{id:'RX',contact_name:'PRUEBA ORDEN',phone:'000000000',city:'TEST',source:'Web ASTOR Remote',care_path:'prescription',stage:'Contactado',version:2},{id:'NO',contact_name:'PRUEBA EVALUACION',phone:'000000000',city:'TEST',source:'Web ASTOR Remote',care_path:'remote-eval',stage:'Contactado',version:2}];
const prices=[{catalog_version:'TEST',sku:'SKU-1',name:'TRADICIONAL DE PRUEBA',site:'arica',variant:'traditional_pair',price_clp:12345,reference_date:'2026-12-30'},{catalog_version:'TEST',sku:'SKU-2',name:'REALCE DE PRUEBA',site:'iquique',variant:'heel_lift_0_6',price_clp:9876,reference_date:'2026-12-30'},{catalog_version:'TEST',sku:'SKU-3',name:'SERVICIO SIN VALOR',site:'iquique',price_clp:0,reference_date:'2026-12-30'}];
(async()=>{
 await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+srv.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});const errors=[],apiCalls=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===url)return route.continue();
   apiCalls.push({path:u.pathname,method:req.method(), ...(u.pathname.endsWith('/astor_prescription_reference')?{body:req.postDataJSON()}: {})});let body;
   if(u.pathname==='/auth/v1/token')body={access_token:'TEST',expires_in:3600,user:{id:'fake'}};
   else if(u.pathname==='/rest/v1/astor_profiles')body=[{role:'admin'}];
   else if(u.pathname==='/rest/v1/astor_remote_leads')body=fixtures;
   else if(u.pathname==='/rest/v1/astor_catalog_reference')body=prices;
   else if(u.pathname==='/rest/v1/rpc/astor_prescription_reference'){
    const rx=req.postDataJSON().p_rx;
    body=rx.kind==='traditional'?{status:'reference',sku:'SKU-1',productName:'TRADICIONAL DE PRUEBA',amountCLP:12345,catalogVersion:'TEST',sourceDate:'2026-12-30',customerReady:false,paymentAuthorized:false}:{status:'review',reason:'Indicación ambigua'};
   }
   else if(u.pathname==='/auth/v1/logout')body={};
   else return route.abort();
   return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':url},contentType:'application/json',body:JSON.stringify(body)});
  });
  await page.goto(url+'/gestion.html');assert.equal(await page.locator('#dashboard').isVisible(),false);
  await page.locator('[name=email]').fill('fake@example.invalid');await page.locator('[name=password]').fill('FAKE');await page.getByRole('button',{name:'Ingresar'}).click();
  await page.getByRole('heading',{name:'PRUEBA ORDEN'}).waitFor();
  await page.locator('article.lead').filter({hasText:'PRUEBA ORDEN'}).getByRole('button').click();
  assert((await page.locator('#stage option').allTextContents()).includes('Cotizado'));await page.locator('#stage').selectOption('Cotizado');
  assert.equal(await page.locator('[name=quote_amount]').inputValue(),'');
  await page.locator('#carePath').selectOption('remote-eval');assert(!(await page.locator('#stage option').allTextContents()).includes('Cotizado'));
  await page.locator('article.lead').filter({hasText:'PRUEBA EVALUACION'}).getByRole('button').click();assert(!(await page.locator('#stage option').allTextContents()).includes('Cotizado'));
  assert(!apiCalls.some(x=>x.path==='/rest/v1/astor_catalog_reference'));
  await page.locator('#catalogLoad').click();await page.getByText('TRADICIONAL DE PRUEBA',{exact:true}).waitFor();
  assert.equal(await page.locator('.catalog-row').count(),3);assert(await page.getByText('Por confirmar',{exact:true}).isVisible());
  await page.locator('#catalogSite').selectOption('iquique');assert.equal(await page.locator('.catalog-row').count(),2);
  await page.locator('#catalogSearch').fill('SKU-2');assert.equal(await page.locator('.catalog-row').count(),1);
  assert(await page.getByText('REALCE DE PRUEBA',{exact:true}).isVisible());
  assert.equal(await page.locator('[name=quote_amount]').inputValue(),'');
  const result=page.locator('#rxResult');
  await page.locator('#rxSite').selectOption('arica');
  await page.locator('#rxKind').selectOption('traditional');
  await page.locator('#rxSide').selectOption('both');
  await page.locator('#rxCalculate').click();
  await result.getByText('Revisa y confirma la indicación antes de consultar.').waitFor();
  assert(!apiCalls.some(x=>x.path.endsWith('/astor_prescription_reference')));
  await page.locator('#rxConfirmed').check();
  await page.locator('#rxCalculate').click();
  await result.getByText('TRADICIONAL DE PRUEBA',{exact:true}).waitFor();
  assert.equal(apiCalls.filter(x=>x.path.endsWith('/astor_prescription_reference')).length,1);
  assert.deepEqual(apiCalls.find(x=>x.path.endsWith('/astor_prescription_reference')).body,{p_rx:{documentType:'prescription',readable:true,explicit:true,conflict:false,unmappedInstructions:false,site:'arica',kind:'traditional',side:'both',quantity:2}});
  await page.locator('#rxKind').selectOption('generic_insole');assert.equal(await result.isVisible(),false);assert.equal(await page.locator('#rxConfirmed').isChecked(),false);
  await page.locator('#rxConfirmed').check();await page.locator('#rxCalculate').click();await result.getByText('Indicación ambigua').waitFor();
  assert.equal(await page.locator('[name=quote_amount]').inputValue(),'');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile horizontal overflow');
  await page.locator('#logout').click();assert.equal(await page.locator('#dashboard').isVisible(),false);assert.equal(await page.locator('.catalog-row').count(),0);assert.equal(await result.isVisible(),false);assert.equal(await result.textContent(),'');
  assert(!apiCalls.some(x=>x.path==='/rest/v1/astor_remote_leads'&&x.method!=='GET'));assert.deepEqual(errors,[]);
  console.log('PASS: UI route, staff reference search and server lookup, no automatic quote, mobile viewport, logout isolation');
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);srv.close();process.exitCode=1});
