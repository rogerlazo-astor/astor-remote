'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('arte original LBM idéntico al archivo suministrado y el icono usa esos mismos bytes',()=>{
 const original=fs.readFileSync(path.join(root,'assets/lbm-logo.jpg'));assert.equal(crypto.createHash('sha256').update(original).digest('hex'),'6de1cacc19bf4625a014c88c7d19ac782cf665e14573c48e1481c841a591e98e');
 const svg=read('icon.svg'),encoded=svg.match(/href="data:image\/jpeg;base64,([^"]+)"/)[1];assert.deepEqual(Buffer.from(encoded,'base64'),original);assert.match(svg,/viewBox="0 0 1127 1127"/);
});
test('identidad LBM en las nueve superficies y en versiones impresas',()=>{
 for(const f of ['index.html','remote.html','gestion.html','recepcion.html','pedido-equipo.html','medicion-piloto.html','pruebas/receta.html','pruebas/reconocimiento.html','pruebas/pedido.html']){const s=read(f);assert.match(s,/class="[^"]*lbm-logo[^"]*"[^>]*src="(?:\.\.\/)?assets\/lbm-logo\.jpg"/,f);assert.match(s,/brand-lbm\.css/,f);}
 for(const f of ['app.js','app.modules.js','production.ui.js','astor.lab.js'])assert.match(read(f),/new URL\('assets\/lbm-logo\.jpg',document.baseURI\)/,f);
 assert.match(read('service-worker.js'),/assets\/lbm-logo\.jpg/);assert.match(read('service-worker.js'),/brand-lbm\.css/);assert.match(read('manifest.webmanifest'),/ASTOR Remote Clinic · LBM/);
});
