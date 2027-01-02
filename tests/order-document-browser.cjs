'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.jpg':'image/jpeg'};
const srv=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+'/')||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});res.end(fs.readFileSync(p));});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+srv.address().port;const browser=await chromium.launch({...process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{},args:['--no-sandbox','--disable-gpu','--no-proxy-server'],timeout:15000});
 try{const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{if(new URL(r.request().url()).origin===url)return r.continue();external.push(r.request().url());return r.abort()});
 await page.goto(url+'/pruebas/pedido.html');await page.locator('#certificate').waitFor({state:'visible'});assert.match(await page.locator('#total').textContent(),/12[.\s]345/);assert.match(await page.locator('#mode').textContent(),/NO DTE/);assert.equal(await page.locator('#timeline li').count(),10);
 await page.locator('#shipping').click();assert.match(await page.locator('#total').textContent(),/18[.\s]079/);assert.match(await page.locator('#lineItems').textContent(),/4[.\s]500/);assert.equal(await page.locator('#shipping').getAttribute('aria-pressed'),'true');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile horizontal overflow');
 if(process.env.ORDER_SCREENSHOT)await page.screenshot({path:process.env.ORDER_SCREENSHOT,fullPage:true});
 if(process.env.ORDER_PDF){await page.emulateMedia({media:'print'});await page.pdf({path:process.env.ORDER_PDF,format:'A4',preferCSSPageSize:true,printBackground:true});}
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS: visor de documentación sintética, retiro/despacho, flete total, móvil, cero solicitudes externas.');
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);srv.close();process.exitCode=1});
