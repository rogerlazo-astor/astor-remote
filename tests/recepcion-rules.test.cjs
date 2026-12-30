'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {inspectFile,pathFor,canTransition,createPayload,max}=require('../recepcion.rules.js');
const make=(bytes,type)=>new Blob([new Uint8Array(bytes)],{type});
const row={owner_id:'a5730000-0000-4000-8000-000000000001',id:'a5731000-0000-4000-8000-000000000001',extension:'pdf'};
test('receta: formatos restringidos y equivalencia extensión/firma',async()=>{
 assert.deepEqual(await inspectFile(make([255,216,255,1],'image/jpeg')),{extension:'jpg',mime:'image/jpeg'});
 assert.equal((await inspectFile(make([137,80,78,71,13,10,26,10],'image/png'))).extension,'png');
 assert.equal((await inspectFile(new Blob(['%PDF-1.7'],{type:'application/pdf'}))).extension,'pdf');
 await assert.rejects(inspectFile(make([1,2,3],'application/pdf')),/formato/);
 await assert.rejects(inspectFile(make([255,216,255],'image/svg+xml')),/Selecciona/);
 await assert.rejects(inspectFile(new Blob([],{type:'image/png'})),/Selecciona/);
 await assert.rejects(inspectFile({type:'application/pdf',size:max+1}),/Selecciona/);
});
test('receta: ruta fija, sin nombre ni ruta externa del documento',()=>{
 assert.equal(pathFor(row),row.owner_id+'/'+row.id+'/orden.pdf');
 assert.throws(()=>pathFor({...row,extension:'../../foo'}));
 assert.throws(()=>pathFor({...row,owner_id:'../'}));
});
test('receta: paciente envia, revisor solo registra lectura/aclaración',()=>{
 assert(canTransition('patient','draft','submitted'));
 assert(!canTransition('patient','submitted','read'));
 assert(!canTransition('reviewer','draft','read'));
 assert(canTransition('reviewer','submitted','read'));
 assert(canTransition('reviewer','submitted','clarify'));
 assert(!canTransition('reviewer','read','clarify'));
});
test('receta: consentimiento de prueba y participante activo, sin datos sensibles',()=>{
 const m={role:'patient',active:true,reviewer_id:row.owner_id};
 assert.deepEqual(createPayload(m,'arica','pdf',true),{reviewer_id:row.owner_id,site:'arica',extension:'pdf',consent_version:'synthetic-pilot-v1'});
 for(const bad of [[m,'arica','pdf',false],[{...m,active:false},'arica','pdf',true],[{...m,role:'reviewer'},'arica','pdf',true],[m,'unknown','pdf',true]])assert.throws(()=>createPayload(...bad));
});
