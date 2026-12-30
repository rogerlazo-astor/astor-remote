const test = require('node:test');
const assert = require('node:assert/strict');
const {quotePrescription} = require('../rx-quote.rules.js');
const now = '2026-12-30T15:00:00Z';
// Precios y códigos ficticios de prueba: nunca catálogo real.
const rx = {documentType:'prescription',heightRole:'prescribed_heel_lift',kind:'heel_lift_only',side:'right',quantity:1,heightMm:15,site:'iquique',readable:true,explicit:true,conflict:false,unmappedInstructions:false};
const row = {site:'iquique',variant:'heel_lift_11_20',source:'astor_catalog',sku:'TEST-1',catalogVersion:'TEST-LIST',sourceDate:'2026-12-30',currency:'CLP',priceStatus:'approved',published:true,taxTreatment:'included',price:12345,approvedAt:'2026-12-30T00:00:00Z',validUntil:'2026-12-31T00:00:00Z'};
test('realce explícito de 1,5 cm normalizado a 15 mm, correspondencia exacta',()=>{const q=quotePrescription(rx,[row],now);assert.equal(q.amountCLP,12345);assert.equal(q.paymentAuthorized,false);assert.equal(q.shippingIncluded,false);assert.equal(q.technicalReviewRequired,true)});
for (const [title,override] of [['prescripción dudosa',{readable:false}],['altura ausente',{heightMm:null}],['sin lateralidad',{side:null}],['altura fuera de catálogo',{heightMm:101}],['altura decimal',{heightMm:10.5}],['instrucción sin mapear',{unmappedInstructions:true}],['sede indefinida',{site:null}],['realce con plantilla completa',{kind:'traditional'}]]) {
  test(title+' no cotiza',()=>assert.equal(quotePrescription({...rx,...override},[row],now).status,'review'));
}
test('no usa precio histórico o vencido',()=>assert.equal(quotePrescription(rx,[{...row,validUntil:'2026-12-15T00:00:00Z'}],now).status,'review'));
test('no usa precio ambiguo ni ausencia de catálogo',()=>{assert.equal(quotePrescription(rx,[row,row],now).status,'review');assert.equal(quotePrescription(rx,[],now).status,'review')});
test('cada borde de rango coincide solo con su variante explícita',()=>{for(const [mm,variant] of [[6,'0_6'],[7,'7_10'],[10,'7_10'],[11,'11_20'],[20,'11_20'],[21,'21_30'],[30,'21_30'],[31,'31_40'],[40,'31_40'],[41,'41_60'],[60,'41_60'],[61,'61_100'],[100,'61_100']]) assert.equal(quotePrescription({...rx,heightMm:mm},[{...row,variant:'heel_lift_'+variant}],now).status,'quoted')});
test('par tradicional explícito identifica un SKU de par, no duplica precio',()=>{const x=quotePrescription({...rx,kind:'traditional',side:'both',quantity:2,heightMm:null,heightRole:null},[{...row,variant:'traditional_pair'}],now);assert.equal(x.amountCLP,row.price)});

test('la cifra de una radiografía no es una prescripción de realce',()=>assert.equal(quotePrescription({...rx,documentType:'diagnostic_report'},[row],now).status,'review'));
test('no confunde 6 mm de cuña medial con realce de talón',()=>assert.equal(quotePrescription({...rx,heightMm:6,heightRole:'medial_wedge'},[{...row,variant:'heel_lift_0_6'}],now).status,'review'));
test('no usa 13 mm de discrepancia descrita como alto de realce',()=>assert.equal(quotePrescription({...rx,heightMm:13,heightRole:'observed_discrepancy'},[row],now).status,'review'));
test('no cotiza automáticamente un documento sin tipo confirmado',()=>assert.equal(quotePrescription({...rx,documentType:null},[row],now).status,'review'));
test('orden genérica queda pendiente de regla comercial del propietario',()=>assert.equal(quotePrescription({...rx,kind:'generic_insole'},[row],now).status,'review'));
test('combinación completa más realce no cae en precio del realce separado',()=>assert.equal(quotePrescription({...rx,kind:'complete_plus_lift'},[row],now).status,'review'));

test('referencia importada conserva precio pero no autoriza publicación ni cobro',()=>{
  const result=quotePrescription(rx,[{...row,priceStatus:'reference',published:false,taxTreatment:'unverified',validUntil:null}],now);
  assert.equal(result.status,'reference');assert.equal(result.amountCLP,12345);
  assert.equal(result.taxIncluded,null);assert.equal(result.customerReady,false);assert.equal(result.paymentAuthorized,false);
  assert.equal(result.sku,'TEST-1');assert.equal(result.catalogVersion,'TEST-LIST');
});
test('no convierte referencia a oferta aunque se modifique publicación',()=>assert.equal(quotePrescription(rx,[{...row,priceStatus:'reference',published:true}],now).status,'review'));
test('no publica catálogo sin tratamiento tributario validado',()=>assert.equal(quotePrescription(rx,[{...row,taxTreatment:'unverified'}],now).status,'review'));
test('no cotiza desde una conexión de Bsale ni un SKU inventado vacío',()=>{
  for(const override of [{source:'bsale'},{sku:''},{sourceDate:'2027-01-01'},{sourceDate:'2026-02-30'},{price:0}])
    assert.equal(quotePrescription(rx,[{...row,...override}],now).status,'review');
});
test('conserva tratamiento exento cuando esté expresamente aprobado',()=>{
  const result=quotePrescription(rx,[{...row,taxTreatment:'exempt'}],now);
  assert.equal(result.status,'quoted');assert.equal(result.taxTreatment,'exempt');
  assert.equal(result.paymentAuthorized,false);
});
test('duplicado inválido no oculta ambigüedad del catálogo',()=>assert.equal(quotePrescription(rx,[row,{...row,price:0}],now).status,'review'));
