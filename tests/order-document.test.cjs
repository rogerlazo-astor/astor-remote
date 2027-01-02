'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),rules=require('../order-document.rules.js');
const context={window:{},Object};vm.runInNewContext(fs.readFileSync(require.resolve('../pruebas/pedido-fixtures.js'),'utf8'),context);
const fixtures=context.window.ASTOR_ORDER_FIXTURES,pick=()=>structuredClone(fixtures.pickup),ship=()=>structuredClone(fixtures.shipping);
test('paquete de retiro generado por SQL: una unidad par y cero flete',()=>{const p=rules.packet(pick());assert(p.ok);assert.equal(p.quantity,1);assert.equal(p.unit,'Par');assert.equal(p.freightCLP,0);assert.equal(p.totalCLP,12345);assert.match(p.mode,/NO DTE/);});
test('paquete envío con flete separado y total exacto',()=>{const p=rules.packet(ship());assert(p.ok);assert.equal(p.priceCLP,13579);assert.equal(p.freightCLP,4500);assert.equal(p.totalCLP,18079);});
for(const [title,change] of [
 ['no documento de orden pagada pero aún no preparada',o=>o.status='paid'],
 ['no documento de orden bloqueada',o=>o.status='held'],
 ['no emisión real DTE',o=>o.documents.mode='real'],
 ['no promesa Fonasa',o=>o.documents.reimbursementGuaranteed=true],
 ['no paciente distinto',o=>o.documents.patientRef='falso'],
 ['no receta distinta',o=>o.documents.rxRef='falso'],
 ['no pedido distinto',o=>o.documents.orderRef='falso'],
 ['no transacción distinta',o=>o.documents.transactionRef='TEST-OTHER'],
 ['no documento de folio real',o=>o.documents.documentRef='123'],
 ['no proveedor sin etiqueta TEST',o=>o.documents.provider='BSale'],
 ['no monto externo distinto',o=>o.documents.externalTotalCLP=1],
 ['no documento exento para venta afecta',o=>o.documents.documentType='TEST-BOLETA-EXENTA'],
 ['no simulación desconocida',o=>o.documents.capture='issued'],
 ['no fecha ausente',o=>delete o.documents.issuedDate],
 ['no unidad falsa',o=>o.documents.quantity=2],
 ['no IVA supuesto',o=>o.quote.taxTreatment='unverified'],
 ['no flete cambiado',o=>o.documents.freightCLP=1],
 ['no total incompatible',o=>o.documents.totalCLP=1],
 ['no monto comprobante no conciliado',o=>o.payment.amountCLP=1],
 ['no QA incompleto',o=>o.quality.finish=false],
 ['no estado clínico real',o=>o.technical.decision='approved'],
 ['no orden sin lote',o=>delete o.production],
 ['no catálogo real',o=>o.quote.catalogVersion='LISTA-REAL']
])test(title,()=>{const o=pick();change(o);assert.equal(rules.packet(o).ok,false);});
