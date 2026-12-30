const test=require('node:test');
const assert=require('node:assert/strict');
const {stageChoices,latestCatalog,filterCatalog}=require('../gestion.rules.js');
test('la receta explícita habilita cotización directa pero no pago directo',()=>{
 const choices=stageChoices('Contactado','prescription',true);assert(choices.includes('Cotizado'));assert(!choices.includes('Pago confirmado'));
});
test('la evaluación o modalidad desconocida no puede saltar evaluación coordinada',()=>{
 for(const mode of ['unknown','remote-eval'])assert.deepEqual(stageChoices('Contactado',mode,true),['Contactado','Evaluación coordinada','No concretado']);
});
test('las consultas nuevas y cerradas no cambian etapas indebidamente',()=>{
 assert.deepEqual(stageChoices('Nueva consulta','prescription',false),['Nueva consulta']);
 for(const s of ['Cerrado','No concretado'])assert.deepEqual(stageChoices(s,'prescription',true),[s]);
});
const fixture=[{sku:'X',name:'ÓRTESIS',site:'arica',catalog_version:'A',reference_date:'2026-12-28'},{sku:'X',name:'ÓRTESIS 3D',site:'national',catalog_version:'B',reference_date:'2026-12-30'},{sku:'Y',name:'REALCE',site:'iquique',catalog_version:'B',reference_date:'2026-12-30'}];
test('solo usa versión de referencia más reciente',()=>assert.deepEqual(latestCatalog(fixture),fixture.slice(1)));
test('no muestra catálogo ambiguo, incompleto o duplicado',()=>{
 assert.throws(()=>latestCatalog([]));assert.throws(()=>latestCatalog([...fixture,{...fixture[2],catalog_version:'C'}]));
 assert.throws(()=>latestCatalog([...fixture,fixture[2]]));assert.throws(()=>latestCatalog(Array(500).fill(fixture[0])));
});
test('busca por sede, texto con o sin tilde y SKU',()=>{
 assert.deepEqual(filterCatalog(fixture,'national','ortesis'),[fixture[1]]);
 assert.deepEqual(filterCatalog(fixture,'iquique','y'),[fixture[2]]);
 assert.deepEqual(filterCatalog(fixture,'arica','realce'),[]);
});
const {prepareReferencePayload}=require('../gestion.rules.js');
test('cotizador usa campos mínimos de indicación explícita y descarta identidad',()=>{
 const p=prepareReferencePayload({site:'arica',kind:'traditional',side:'both',confirmed:true,fullName:'SYNTHETIC'});
 assert.equal(p.quantity,2);assert(!('fullName' in p));assert.equal(p.documentType,'prescription');
 assert.equal(p.conflict,false);assert(!('heightMm' in p));
});
test('cotizador no consulta sin confirmación y no convierte realce bilateral o fraccionario',()=>{
 const f={site:'iquique',kind:'heel_lift_only',side:'left',height:'15',confirmed:true};
 assert.equal(prepareReferencePayload(f).heightMm,15);assert.equal(prepareReferencePayload(f).heightRole,'prescribed_heel_lift');
 for(const o of [{confirmed:false},{side:'both'},{height:'15.5'},{height:'0'},{height:'101'},{height:'1e1'},{height:''}])assert.throws(()=>prepareReferencePayload({...f,...o}));
});
