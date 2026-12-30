import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {FIXTURES} from '../supabase/functions/astor-ocr-pilot/fixtures.mjs';
import {schema,normalizeExtraction,decodeResponse,buildRequest,MODEL} from '../supabase/functions/astor-ocr-pilot/ocr.mjs';
const pair={documentType:'prescription',kind:'traditional',side:'both',quantity:2,readable:true,explicit:true,conflict:false,unmappedInstructions:false,heightRole:null,heightValue:null,heightUnit:null};
const lift={...pair,kind:'heel_lift_only',side:'right',quantity:1,heightRole:'prescribed_heel_lift',heightValue:1.5,heightUnit:'cm'};
test('par requiere confirmación, no pago',()=>{let r=normalizeExtraction(pair,'arica');assert.equal(r.status,'needs_confirmation');assert.equal(r.rx.quantity,2);assert.equal(r.paymentAuthorized,false);assert.equal(r.customerReady,false)});
test('1,5 cm normaliza a 15 mm sin modificar la lateralidad',()=>{let r=normalizeExtraction(lift,'iquique');assert.equal(r.rx.heightMm,15);assert.equal(r.rx.side,'right');assert.equal(r.extraction.heightValue,1.5)});
for(const [name,x,site] of [
 ['genérica',{...pair,kind:'generic_insole'}],['borrosa',{...pair,readable:false}],['ambigua',{...pair,explicit:false}],['conflictos',{...pair,conflict:true}],['adicionales',{...pair,unmappedInstructions:true}],['informe',{...pair,documentType:'diagnostic_report'}],['cantidad ausente',{...pair,quantity:null}],['lado ausente',{...pair,side:'unknown'}],['cantidad incongruente',{...pair,quantity:1}],['realce de ambos pies',{...lift,side:'both'}],['discrepancia no prescrita',{...lift,heightRole:'observed_discrepancy'}],['unidad ausente',{...lift,heightUnit:null}],['altura no entera',{...lift,heightValue:1.55}],['altura imposible',{...lift,heightValue:11}],['altura negativa',{...lift,heightValue:-2}],['dato extra',{...pair,patient:'test'}],['campo ausente',Object.fromEntries(Object.entries(pair).filter(([k])=>k!=='side'))],['tipo falso',{...pair,readable:'true'}],['precio inventado',{...pair,price:30000}],['tarifa nacional',pair,'national']
])test(name+' queda en revisión',()=>assert.equal(normalizeExtraction(x,site||'arica').status,'review'));
test('respuesta completa se analiza',()=>assert.equal(decodeResponse({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(pair)}]}]},'arica').status,'needs_confirmation'));
for(const x of [{status:'incomplete',output:[]},{status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]},{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{bad'}]}]}])test('rechazo de respuesta no interpretable',()=>assert.equal(decodeResponse(x,'arica').status,'review'));
for(const [id,f] of Object.entries(FIXTURES))test('archivo oficial y petición restringida: '+id,()=>{
 assert.equal(createHash('sha256').update(Buffer.from(f.base64,'base64')).digest('hex'),f.sha256);
 const r=buildRequest(f);assert.equal(r.model,MODEL);assert.equal(r.store,false);assert.equal(r.text.format.strict,true);assert.equal(r.text.format.schema,schema);assert.equal(r.text.format.schema.additionalProperties,false);assert.ok(r.max_output_tokens<=900);
 assert.equal(r.input[0].content[1].type,f.mime==='application/pdf'?'input_file':'input_image');
 assert.ok((r.input[0].content[1].file_data||r.input[0].content[1].image_url).endsWith(f.base64));assert.equal(r.tools,undefined);
});
