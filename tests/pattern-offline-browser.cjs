'use strict';
// Offline artifact: real mobile Chromium file://, no network, no physical camera or clinical precision.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),file=path.join(root,'pruebas/patron-fisico-offline.html');
const pngs=Object.fromEntries(['A','B'].map(k=>[k,fs.readFileSync(path.join(root,'tests/full-stack/fixtures',k==='A'?'left.png':'right.png')).toString('base64')]));
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-gpu'],timeout:20000});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block',acceptDownloads:true});
  page.setDefaultTimeout(12000);let external=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/i.test(r.url()))external.push(r.url())});
  await page.route('http**/*',r=>r.abort());await page.goto(pathToFileURL(file).href);await page.locator('#physicalStatus').waitFor();
  assert.equal(await page.locator('#save').isDisabled(),true);
  async function photo(k,n){
   const b64=await page.evaluate(async({base,n})=>{const im=new Image();im.src='data:image/png;base64,'+base;await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);ctx.fillStyle='rgb('+n*30+',10,50)';ctx.fillRect(580,380,2,2);return c.toDataURL('image/png').split(',')[1];},{base:pngs[k],n});
   return {name:'pattern-'+k+'-'+n+'.png',mimeType:'image/png',buffer:Buffer.from(b64,'base64')};
  }
  const first=await photo('A',1);
  await page.locator('#gallery').setInputFiles(first);await page.waitForFunction(()=>document.querySelector('#fileStatus').textContent.includes('Primero mide'));assert(await page.locator('#marksPanel').isHidden());
  async function physical(k){await page.locator('#pattern').selectOption(k);await page.locator('#reference').fill('100');await page.locator('#actualLength').fill(k==='A'?'250':'252');await page.locator('#actualWidth').fill(k==='A'?'90':'91');}
  async function mark(k){
   const canvas=page.locator('#canvas');
   for(const [x,y] of [[20,20],[120,20],[50,200],[k==='A'?300:302,200],[200,155],[200,k==='A'?245:246]]){
    await canvas.scrollIntoViewIfNeeded();
    const pos=await canvas.evaluate((c,p)=>{const r=c.getBoundingClientRect();return{x:p[0]*r.width/c.width,y:p[1]*r.height/c.height}},[x,y]);await canvas.click({position:pos});
   }
  }
  const quality=async()=>{for(const id of ['qFull','qParallel','qCoplanar','qKnown'])await page.locator('#'+id).check();};
  await physical('A');await page.locator('#gallery').setInputFiles(first);await page.locator('#marksPanel').waitFor();await mark('A');assert(await page.locator('#save').isDisabled());assert.match(await page.locator('#markGuide').textContent(),/cuatro condiciones/);
  await page.locator('#undo').click();assert.match(await page.locator('#markGuide').textContent(),/6\/6/);await page.locator('#resetMarks').click();assert.match(await page.locator('#markGuide').textContent(),/1\/6/);
  await quality();await mark('A');assert(!(await page.locator('#save').isDisabled()));await page.locator('#save').click();assert.match(await page.locator('#progress').textContent(),/1 de 6/);assert(await page.locator('#actualLength').isDisabled());
  await page.locator('#gallery').setInputFiles(first);await page.waitForFunction(()=>document.querySelector('#fileStatus').textContent.includes('misma foto'));assert(await page.locator('#marksPanel').isHidden());
  for(const [k,n] of [['A',2],['A',3],['B',1],['B',2],['B',3]]){
    if(k==='B'&&n===1)await physical('B');
    await page.locator('#gallery').setInputFiles(await photo(k,n));await page.locator('#marksPanel').waitFor();await quality();await mark(k);assert(!(await page.locator('#save').isDisabled()));await page.locator('#save').click();
  }
  assert.match(await page.locator('#progress').textContent(),/6 de 6/);assert.match(await page.locator('#finish').textContent(),/revisión independiente/);
  await page.locator('#device').fill('Chromium fixture');
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);assert.equal(download.suggestedFilename(),'ASTOR_resultados_patron_papel.json');
  const exported=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(exported.mode,'paper-pattern-only');assert.equal(exported.clinicalValidation,false);
  for(const [k,p] of Object.entries(exported.patterns)){assert.equal(p.trials.length,3);for(const r of p.trials){assert.ok(Math.abs(r.lengthErrorMm)<2&&Math.abs(r.widthErrorMm)<2,'synthetic mark placement only');assert.ok(!('_key'in r)&&!('photo'in r)&&r.duplicateCheck==='sha256-local');}}
  assert.ok(!JSON.stringify(exported).includes('pattern-A-1.png')&&!JSON.stringify(exported).includes('data:image'));
  if(process.env.PATTERN_SCREENSHOT)await page.screenshot({path:process.env.PATTERN_SCREENSHOT,fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.setViewportSize({width:844,height:390});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS OFFLINE PATTERN: file:// mobile, real image decode, six distinct synthetic photos, manual quality, duplicate blocking, error calculation, JSON no photos, rotation, zero network. No physical camera or clinical tolerance.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
