import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
export async function smoke({front,backend,users,mail,password,fixtureMap}){
 const chrome=process.env.CHROMIUM_PATH||'/usr/bin/google-chrome';
 const browser=await chromium.launch({executablePath:chrome,args:['--no-sandbox','--disable-gpu','--no-proxy-server']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),bad=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===front||u.origin===backend||['blob:','data:'].includes(u.protocol)){
  if(u.pathname.startsWith('/functions/')&&u.pathname!=='/functions/v1/astor-trusted-verify'){bad.push('OCR');return route.abort()}return route.continue()}
  bad.push('external');return route.abort()});
 await page.goto(front);
 assert(await page.getByRole('heading',{name:'Entrenamiento conectado'}).isVisible());
 for(const path of ['/supabase.config.js','/app.js','/gestion.html','/supabase/functions/astor-ocr-pilot/fixtures.mjs','/status.env'])assert.equal((await fetch(front+path)).status,404);
 const config=await (await fetch(front+'/recepcion.config.js')).text();assert(config.includes('"allowOCR":false')&&!config.includes(password)&&!config.includes('service_role'));
 assert.equal((await fetch(front,{headers:{Origin:'https://outside.example'}})).status,403);
 const loginUI=async role=>{await page.locator('[name=email]').fill(mail(role));await page.locator('[name=password]').fill(password);await page.locator('#signin button').click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Acceso autorizado.');};
 const logout=async()=>{await page.locator('#logout').click();await page.locator('#signin').waitFor()};
 const go=async(path,role)=>{await page.goto(front+path);await loginUI(role)};
 await go('/recepcion.html','patient');assert(await page.locator('#uploadForm').isHidden());await logout();
 await go('/pedido-equipo.html','admin');assert((await page.locator('#admissionState').textContent()).includes('Pausada'));
 await page.locator('#admissionAction').selectOption('admit');await page.locator('#admissionTarget').fill(users.patient);await page.locator('#admissionConfirm').check();await page.locator('#admissionForm button').click();await page.waitForFunction(id=>document.querySelector('#admissionList').textContent.includes(id),users.patient);
 await page.locator('#admissionAction').selectOption('open');await page.locator('#admissionConfirm').check();await page.locator('#admissionForm button').click();await page.waitForFunction(()=>document.querySelector('#admissionState').textContent.includes('Abierta'));await logout();
 await go('/recepcion.html','patient2');assert(await page.locator('#uploadForm').isHidden());await logout();
 await go('/recepcion.html','patient');await page.locator('#site').selectOption('arica');await page.locator('#file').setInputFiles({name:'receta-test.png',mimeType:'image/png',buffer:fixtureMap['/fixture/receta.png']});await page.locator('#consent').check();await page.locator('#send').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Orden enviada.'));await logout();
 await go('/recepcion.html','reviewer2');assert.equal(await page.locator('#reviewRows .row').count(),0);await logout();
 await go('/recepcion.html','reviewer');const row=page.locator('#reviewRows .row').filter({hasText:'Recibida · pendiente de revisión'});assert.equal(await row.count(),1);await row.getByRole('button',{name:'Abrir documento'}).click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Documento disponible para revisión.');assert(await page.locator('#reviewImage').evaluate(im=>im.naturalWidth>0));assert(await page.locator('#ocrPanel').isHidden());await page.locator('#reviewConfirm').check();await page.locator('#read').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Revisión registrada.'));await logout();
 await go('/pedido-equipo.html','reviewer');const candidate=page.locator('#rx option:not([value=""])');assert.equal(await candidate.count(),1);await page.locator('#rx').selectOption(await candidate.first().getAttribute('value'));for(const r of ['cashier','lab','qa','dispatch'])await page.locator('#'+r).selectOption(users[r]);await page.locator('#rxConfirmed').check();await page.locator('#create button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#orderTitle').textContent.includes('Cotizado'));await logout();
 await go('/medicion-piloto.html','patient');const order=page.locator('#order option:not([value=""])');assert.equal(await order.count(),1);const id=await order.first().getAttribute('value');await page.locator('#order').selectOption(id);await page.locator('#capturePanel').waitFor();
 for(const side of ['left','right']){
  await page.locator('#'+side+'Gallery').setInputFiles({name:side+'.png',mimeType:'image/png',buffer:fixtureMap['/fixture/'+(side==='left'?'izquierdo':'derecho')+'.png']});await page.waitForFunction(s=>document.querySelector('#'+s+'Result').textContent.startsWith('Marca'),side);await page.locator('#'+side+'Ref').fill('10');await page.locator('#'+side+'Quality').check();
  const canvas=page.locator('#'+side+'Canvas');
  for(const [x,y] of [[20,20],[120,20],[50,200],[side==='left'?300:302,200],[200,155],[200,side==='left'?245:246]]){
   await canvas.scrollIntoViewIfNeeded();const pos=await canvas.evaluate((c,p)=>{const r=c.getBoundingClientRect();return{x:p[0]*r.width/c.width,y:p[1]*r.height/c.height}},[x,y]);await canvas.click({position:pos});
  }
  await page.waitForFunction(s=>document.querySelector('#'+s+'Result').textContent.includes('Estimación orientativa'),side);
 }
 await page.locator('#confirm').check();await page.locator('#send').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Evidencia enviada'));await logout();
 const select=async role=>{await go('/pedido-equipo.html',role);const item=page.locator('#orders .queue-order').filter({hasText:'Pedido '+id.slice(0,8)});assert.equal(await item.count(),1,role);await item.getByRole('button',{name:'Abrir'}).click();await page.locator('#detail').waitFor()};
 const next=async(expected,checks=[])=>{for(const k of [...checks,'confirmed'])await page.locator('#actionPanel input[name="'+k+'"]').check();await page.locator('#actionPanel form button[type=submit]').click();await page.waitForFunction(t=>document.querySelector('#orderTitle').textContent.includes(t),expected);};
 await select('reviewer');await page.locator('#actionPanel .measure-proof-grid img').first().waitFor();
 for(const [k,val] of [['leftL','25'],['leftW','9'],['rightL','25.2'],['rightW','9.1'],['leftSource','TEST-REGLE-LEFT'],['rightSource','TEST-REGLE-RIGHT']])await page.locator('#actionPanel input[name="'+k+'"]').fill(val);
 await next('Revisado (ficticio)');await next('Aceptado');await logout();
 await select('cashier');await next('Pago conciliado',['bank']);await logout();
 await go('/pedido-equipo.html','admin');await page.locator('#admissionAction').selectOption('pause');await page.locator('#admissionConfirm').check();await page.locator('#admissionForm button').click();await page.waitForFunction(()=>document.querySelector('#admissionState').textContent.includes('Pausada'));await logout();
 await select('lab');await next('Liberado');await next('Fabricación de prueba');await logout();
 await select('qa');await next('QA conforme',['identity','dimensions','finish','packaging']);await logout();
 await select('dispatch');await page.locator('#actionPanel select[name=provider]').selectOption('TEST-BSALE');await page.locator('#actionPanel select[name=documentType]').selectOption('TEST-BOLETA-AFECTA');await page.locator('#actionPanel input[name=documentRef]').fill('TEST-FOLIO-01');const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());await page.locator('#actionPanel input[name=issuedDate]').fill(day);await page.locator('#actionPanel input[name=externalTotalCLP]').fill('1');await page.locator('#actionPanel input[name=documentChecked]').check();await page.locator('#actionPanel input[name=confirmed]').check();await page.locator('#actionPanel form button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Operación bloqueada'));assert((await page.locator('#orderTitle').textContent()).includes('QA conforme'));await page.locator('#actionPanel input[name=externalTotalCLP]').fill('12345');await next('Documentos preparados',['documentChecked']);assert((await page.locator('#orderSummary').textContent()).includes('TEST-BSALE / TEST-BOLETA-AFECTA / TEST-FOLIO-01'));await next('Retirado');await next('Entrega confirmada');await logout();
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 console.log('PASS INTERACTIVE DEMO: actual UI with real local Auth/Storage/PostgREST/Edge, admission closed, 2nd patient and reviewer blocked, receipt through confirmed pickup; zero hosted calls or OCR.');
 }finally{await browser.close()}
}
