const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const flow=require('../workflow.rules.js');
const measure=require('../measurement.rules.js');
const context={window:{},console};
vm.runInNewContext(fs.readFileSync(require.resolve('../js/engines/fabrication.engine.js'),'utf8'),context);
const engine=context.window.ASTOR_FABRICATION_ENGINE;
function lead(){return {id:'fictitious',code:'TEST-01',fields:{fullName:'Persona ficticia',phone:'000000000',city:'Arica',paymentStatus:'Pendiente'},checks:{},files:{}}}
function file(type){return {type,blob:new Blob(['fixture-not-a-real-patient'],{type})}}
function ready(){
  const r=lead();
  Object.assign(r.fields,{diagnosis:'Caso de demostración',painScale:2,weightKg:75,heightCm:170,leftLengthCm:25,rightLengthCm:25.2,leftMttWidthCm:9,rightMttWidthCm:9.1,consentSignerName:'Persona ficticia',consentDate:'2026-12-30',clinicalDisposition:'Apto remoto',clinicalReviewer:'Profesional de prueba',technicalReviewNotes:'Prueba de flujo únicamente',insoleType:'Soporte total',fabricationFinalAdjustments:'Sin ajustes (prueba)',receptionResponsible:'Recepción ficticia'});
  for(const k of ['consentRemoteEvaluation','consentHealthData','consentPhotosVideos','consentCommunication','consentTerms','qcPhotosSharp','qcFullFoot','qcReferenceVisible','qcCameraParallel','qcBothFeet','qcGaitReady','finalConfirmation','fabricationProposalApproved','receptionFinalConfirmation'])r.checks[k]=true;
  r.files.prescription=file('application/pdf');r.files.gaitVideo=file('video/mp4');
  for(const side of ['left','right'])for(const view of ['Dorsal','Plantar','Medial'])r.files[side+view]=file('image/png');
  assert(measure.verify(r,{reviewer:r.fields.clinicalReviewer,leftSource:'Patrón izquierdo de prueba',rightSource:'Patrón derecho de prueba'}));
  r.checks.fabricationProposalApproved=true;r.checks.receptionFinalConfirmation=true;
  r.fabricationProposal=engine.evaluate(r);
  return r;
}
function paid(){const r=ready();Object.assign(r.fields,{paymentStatus:'Validado',paymentAmount:50000,paymentDate:'2026-12-30',paymentValidator:'Caja ficticia',paymentReference:'TEST-0001'});r.checks.paymentConfirmed=true;return r;}
test('contacto nuevo entra a antecedentes sin pago',()=>{const r=lead();assert.equal(flow.commercialStage(r),'Antecedentes');assert.equal(flow.release(r).ready,false);});
test('datos completos generan una propuesta real del motor histórico',()=>{const r=ready();assert.equal(flow.capture(r).ready,true);assert.ok(r.fabricationProposal.layers.base);assert.equal(flow.review(r).ready,true);assert.equal(flow.commercialStage(r),'Cotización / pago');});
test('archivo vacío o solo metadatos no cuenta como receta',()=>{const r=ready();r.files.prescription={name:'receta.pdf',type:'application/pdf'};assert.equal(flow.capture(r).ready,false);});
test('faltan fotos de un pie, aunque el otro esté completo',()=>{const r=ready();delete r.files.leftMedial;r.files.rightLateral=file('image/png');assert.equal(flow.capture(r).ready,false);});
test('menor requiere adulto responsable',()=>{const r=ready();r.checks.isMinor=true;assert.equal(flow.capture(r).ready,false);});
test('consentimiento sin firma queda bloqueado',()=>{const r=ready();r.fields.consentSignerName='';assert.equal(flow.capture(r).ready,false);});
test('alerta clínica deriva aunque la documentación esté completa',()=>{const r=paid();r.checks.hasWound=true;assert.equal(flow.commercialStage(r),'Derivar presencial');assert.equal(flow.markReleased(r).ok,false);});
test('propuesta no aprobada no entra al laboratorio',()=>{const r=paid();r.checks.fabricationProposalApproved=false;assert.equal(flow.markReleased(r).ok,false);});
test('comprobante recibido no equivale a pago efectivo',()=>{const r=ready();r.files.paymentProof=file('image/png');r.fields.paymentStatus='Comprobante recibido';assert.equal(flow.payment(r).ready,false);assert.equal(flow.markReleased(r).ok,false);});
test('pago validado sin referencia o responsable sigue bloqueado',()=>{const r=paid();r.fields.paymentReference='';assert.equal(flow.markReleased(r).ok,false);});
test('pago conciliado sin revisión de recepción sigue bloqueado',()=>{const r=paid();r.checks.receptionFinalConfirmation=false;assert.equal(flow.commercialStage(r),'Pago confirmado');assert.equal(flow.markReleased(r).ok,false);});
test('liberación única y laboratorio sin saltos ni retrocesos',()=>{const r=paid();assert.equal(flow.markReleased(r).ok,true);assert.equal(flow.markReleased(r).ok,false);assert.equal(flow.commercialStage(r),'Fabricación');assert.equal(flow.labTransition(r,'LEFA').ok,false);r.fields.labTechnician='Técnico ficticio';assert.equal(flow.labTransition(r,'Pulido').ok,false);assert.equal(flow.labTransition(r,'LEFA').ok,true);r.fields.labStage='LEFA';assert.equal(flow.labTransition(r,'Ingreso').ok,false);});
test('flujo completo ficticio: recepción, producción, calidad, despacho y entrega',()=>{
 const r=paid();assert.equal(flow.markReleased(r).ok,true);r.fields.labTechnician='Técnico ficticio';
 for(const stage of flow.STAGES.slice(1,7)){assert.equal(flow.labTransition(r,stage).ok,true);r.fields.labStage=stage;}
 assert.equal(flow.labTransition(r,'Lista para entrega').ok,false);r.checks.labQualityApproved=true;r.fields.labQualityReviewer='Revisor ficticio';assert.equal(flow.labTransition(r,'Lista para entrega').ok,true);r.fields.labStage='Lista para entrega';r.fields.orderStatus='Lista para despacho';
 assert.equal(flow.dispatch(r),false);Object.assign(r.fields,{shippingDate:'2026-12-30',carrier:'Transporte ficticio',trackingCode:'FICT-001'});assert.equal(flow.dispatch(r),true);r.fields.orderStatus='Despachada';assert.equal(flow.commercialStage(r),'Despachada');
 assert.equal(flow.deliver(r),false);r.fields.deliveryDate='2026-12-31';r.checks.deliveryConfirmed=true;assert.equal(flow.deliver(r),true);r.fields.orderStatus='Entregada';r.fields.labStage='Entregada';assert.equal(flow.commercialStage(r),'Entregada');
});
test('reembolso bloquea producción y despacho',()=>{const r=paid();flow.markReleased(r);r.fields.labTechnician='Técnico ficticio';r.fields.paymentStatus='Reembolsado';assert.equal(flow.labTransition(r,'LEFA').ok,false);assert.equal(flow.dispatch(r),false);});
test('test/demo separado de ingresos y conversión',()=>{const a=paid(),b=lead(),d=paid();d.demo=true;assert.deepEqual(flow.summarize([a,b,d]),{count:2,paid:1,revenue:50000,conversion:50});});
test('cerrar como no concretado no oculta una orden pagada',()=>{const r=paid();r.fields.commercialClosed='No concretado';assert.equal(flow.commercialStage(r),'Pago confirmado');});
test('nuevo caso requiere modalidad explícita',()=>{const r=ready();r.fields.carePath='';assert.equal(flow.pathway(r),'');assert.equal(flow.capture(r).ready,false);});
test('modalidad con orden conserva receta legible como requisito',()=>{const r=ready();r.fields.carePath='prescription';delete r.files.prescription;assert.equal(flow.capture(r).ready,false);});
test('evaluación sin orden exige cinco vistas de ambos pies y video',()=>{const r=ready();r.fields.carePath='remote-eval';delete r.files.prescription;assert.equal(flow.capture(r).ready,false);for(const side of ['left','right'])for(const v of ['Lateral','Posterior'])r.files[side+v]=file('image/png');assert.equal(flow.capture(r).ready,true);delete r.files.gaitVideo;assert.equal(flow.capture(r).ready,false);});
test('sin orden, la captura completa no autoriza fabricación sin decisión funcional específica',()=>{const r=paid();r.fields.carePath='remote-eval';delete r.files.prescription;for(const side of ['left','right'])for(const v of ['Lateral','Posterior'])r.files[side+v]=file('image/png');assert.equal(flow.capture(r).ready,true);assert.equal(flow.review(r).ready,false);assert.equal(flow.markReleased(r).ok,false);r.fields.remoteAssessmentNotes='Fundamento ficticio para prueba de reglas';r.checks.remoteAssessmentConfirmed=true;assert.equal(flow.review(r).ready,true);assert.equal(flow.markReleased(r).ok,true);});
test('sin orden con bandera de alerta no se libera ni con decisión documentada',()=>{const r=paid();r.fields.carePath='remote-eval';delete r.files.prescription;for(const side of ['left','right'])for(const v of ['Lateral','Posterior'])r.files[side+v]=file('image/png');r.fields.remoteAssessmentNotes='Prueba';r.checks.remoteAssessmentConfirmed=true;r.checks.hasWound=true;assert.equal(flow.markReleased(r).ok,false);});

test('medidas anotadas o estimadas no bastan para revisión y liberación',()=>{const r=paid();delete r.measurementReview;assert(flow.capture(r).ready);assert(!flow.review(r).ready);assert(!flow.markReleased(r).ok);});
test('cambio de medida invalida instantánea de revisión incluso si una interfaz omite invalidar',()=>{const r=paid();r.fields.leftLengthCm=26;assert(!flow.release(r).ready);assert(!flow.markReleased(r).ok);});
