'use strict';
// Real Chromium, synthetic rigid planar rectangle/ruler, no calls outside localhost.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+'/')||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});res.end(fs.readFileSync(p));});
const fixture=Buffer.from('<svg width="600" height="400" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="400" fill="#ddd"/><path d="M20 20H120" stroke="black" stroke-width="4"/><rect x="50" y="155" width="250" height="90" fill="#356d84" stroke="black"/><path d="M50 200 H300 M200 155V245" stroke="white" stroke-width="2"/></svg>');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{},args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-proxy-server'],timeout:15000});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  page.setDefaultTimeout(12000);const errors=[],external=[],dialogs=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE:',e.message)});page.on('dialog',d=>{dialogs.push(d.message());return d.dismiss();});
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||u.protocol==='blob:'||u.protocol==='data:')return r.continue();external.push(u.origin);return r.abort();});
  await page.addInitScript(()=>{Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{throw new DOMException('fixture denial','NotAllowedError')}}});});
  console.log('Local app:',origin);await page.goto(origin+'/index.html');await page.waitForFunction(()=>typeof activeRecord==='function'&&activeRecord()?.id);
  console.log('App initialized');await page.locator('#pgModeSwitch').click();await page.locator('[data-section="medir-foto"]').click();
  assert.equal(await page.locator('#autoSoleCapture').count(),0);
  await page.locator('#openSoleCamera').click();await page.waitForFunction(()=>document.querySelector('#soleCameraStatus').textContent.includes('permiso denegado'));
  await page.locator('#photoGalleryInput').setInputFiles({name:'synthetic-rectangle.svg',mimeType:'image/svg+xml',buffer:fixture});
  await page.waitForFunction(()=>photoMeasure.image?.naturalWidth===600);
  const select=async()=>{await page.locator('#photoTargetFoot').selectOption('left');await page.locator('#photoMeasureView').selectOption('dorsal');for(const id of ['photoFull','photoParallel','photoCoplanar','photoKnown'])await page.locator('#'+id).check();};
  console.log('Image loaded');await select();
  const mark=async(x,y)=>{const canvas=page.locator('#photoMeasureCanvas');await canvas.scrollIntoViewIfNeeded();const p=await page.evaluate(({x,y})=>{const c=els.photoMeasureCanvas,box=imageDrawBox(c,photoMeasure.image),rect=c.getBoundingClientRect();return {x:(box.x+x*box.scale)*rect.width/c.width,y:(box.y+y*box.scale)*rect.height/c.height};},{x,y});await canvas.click({position:p});};
  for(const [x,y] of [[20,20],[120,20],[50,200],[300,200],[200,155],[200,245]])await mark(x,y);
  console.log('Points marked');await page.waitForFunction(()=>!els.applyPhotoMeasures.disabled);
  const estimated=await page.evaluate(()=>currentEstimate());
  assert(estimated.ok);assert(Math.abs(estimated.lengthCm*10-250)<3,'numerical UI fixture only');assert(Math.abs(estimated.widthCm*10-90)<3);
  await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);
  let rotated=await page.evaluate(()=>currentEstimate());assert.equal(rotated.lengthCm,estimated.lengthCm);assert.equal(rotated.widthCm,estimated.widthCm);
  await page.setViewportSize({width:390,height:844});await page.locator('#photoParallel').uncheck();assert(await page.locator('#applyPhotoMeasures').isDisabled());await page.locator('#photoParallel').check();
  await page.locator('#applyPhotoMeasures').click();
  assert(await page.evaluate(()=>activeRecord().measurementEstimates.left.mtt.status==='estimated'&&!activeRecord().fields.leftLengthCm&&!ASTOR_MEASURE.isVerified(activeRecord())));
  await page.locator('[data-section="orden"]').click();await page.locator('[name="clinicalReviewer"]').fill('REVISOR FICTICIO');
  await page.locator('[data-section="medidas"]').click();for(const [id,v] of [['leftLengthCm','25'],['leftMttWidthCm','9'],['rightLengthCm','25.2'],['rightMttWidthCm','9.1']])await page.locator('[name="'+id+'"]').fill(v);
  await page.locator('#measureVerifyLeft').fill('Patrón A independiente');
  await page.locator('#measureVerifyBtn').click();assert(!(await page.evaluate(()=>ASTOR_MEASURE.isVerified(activeRecord()))));
  await page.locator('#measureVerifyRight').fill('Patrón B independiente');await page.locator('#measureVerifyBtn').click();assert(await page.evaluate(()=>ASTOR_MEASURE.isVerified(activeRecord())));
  await page.locator('[name="rightLengthCm"]').fill('25.4');assert(!(await page.evaluate(()=>ASTOR_MEASURE.isVerified(activeRecord()))));
  await page.locator('[data-section="orden"]').click();await page.locator('#astorCopyProductionOrder').click();assert(dialogs.some(s=>s.includes('orden liberada con medidas verificadas')));await page.locator('#astorPrintProductionOrder').click();assert(dialogs.filter(s=>s.includes('orden liberada con medidas verificadas')).length===2);
  await page.locator('[data-section="medir-foto"]').click();await page.locator('#photoMeasureView').selectOption('plantar');assert(await page.locator('#applyPhotoMeasures').isDisabled());
  await page.locator('#newRecordBtn').click();await page.waitForFunction(()=>!photoMeasure.image&&!activeRecord().measurementEstimates);assert(await page.locator('#applyPhotoMeasures').isDisabled());
  await page.locator('[data-section="medir-foto"]').click();
  if(process.env.SCREENSHOT)await page.screenshot({path:process.env.SCREENSHOT,fullPage:true});
  assert.deepEqual(errors,[],'unexpected browser error');assert.deepEqual(external,[],'unexpected external request');
  console.log('PASS: browser fixture, permission denial/gallery fallback, manual only, '+JSON.stringify({lengthErrorMm:estimated.lengthCm*10-250,widthErrorMm:estimated.widthCm*10-90})+', rotation invariance, quality gate, local verification, invalidation, blocking order copy/print and cross-case reset; zero external requests');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
