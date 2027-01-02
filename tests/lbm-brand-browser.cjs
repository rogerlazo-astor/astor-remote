'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webmanifest':'application/manifest+json'};
const srv=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+'/')||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});res.end(fs.readFileSync(p));});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port;const browser=await chromium.launch({...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{},args:['--no-sandbox','--disable-gpu','--no-proxy-server'],timeout:15000});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,serviceWorkers:'block'});const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===url||u.protocol==='blob:'||u.protocol==='data:')return r.continue();external.push(u.origin);return r.abort()});
  for(const f of ['index.html','remote.html','gestion.html','recepcion.html','pedido-equipo.html','medicion-piloto.html','pruebas/receta.html','pruebas/reconocimiento.html','pruebas/pedido.html']){
   await page.goto(url+'/'+f);await page.locator('img.lbm-logo:visible').first().waitFor();
   await page.waitForFunction(()=>[...document.querySelectorAll('img.lbm-logo')].filter(x=>x.getBoundingClientRect().width>0).every(x=>x.complete&&x.naturalWidth===2048&&x.naturalHeight===1127));
   const actual=await page.locator('img.lbm-logo:visible').first().evaluate(el=>{let r=el.getBoundingClientRect();return {w:r.width,h:r.height}});assert(actual.w>=75&&actual.w/actual.h>1.65&&actual.w/actual.h<2.05,f+JSON.stringify(actual));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),f+' horizontal overflow');
   if(f==='index.html'&&process.env.BRAND_SCREENSHOTS)await page.screenshot({path:process.env.BRAND_SCREENSHOTS+'-'+width+'.png',fullPage:false});
   if(f==='pruebas/pedido.html'&&width===1280&&process.env.BRAND_PDF) {await page.locator('#shipping').click();await page.emulateMedia({media:'print'});await page.pdf({path:process.env.BRAND_PDF,format:'A4',preferCSSPageSize:true,printBackground:true});}
  }
  // Load the new PWA mark as SVG image, not as a network-dependent wrapper.
  const mark=await page.evaluate(async()=>{const i=new Image();i.src='/icon.svg';await i.decode();const c=document.createElement('canvas');c.width=512;c.height=512;const ctx=c.getContext('2d');ctx.drawImage(i,0,0);const d=ctx.getImageData(0,0,512,512).data;let blue=0,green=0;for(let j=0;j<d.length;j+=4){if(d[j+2]>d[j]+40&&d[j+2]>d[j+1]+20)blue++;if(d[j+1]>d[j]+50&&d[j+1]>d[j+2]+45)green++;}return {blue,green,w:i.naturalWidth,h:i.naturalHeight};});assert(mark.w===512&&mark.h===512&&mark.blue>10000&&mark.green>10000,JSON.stringify(mark));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await page.close();
 }console.log('PASS: nueve vistas, logo exacto, móvil/escritorio, icono LBM y cero peticiones externas');
}finally{await browser.close();srv.close();}})().catch(e=>{console.error(e);srv.close();process.exitCode=1});
