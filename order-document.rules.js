/* Read-only illustrative document package, synthetic records only. No DTE creation,
 * no real prescription, no transmission and no eligibility promise. */
(function(root,factory){const rules=factory();if(typeof module==='object'&&module.exports)module.exports=rules;else root.ASTOR_ORDER_DOC=rules;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const testRef=v=>typeof v==='string'&&/^TEST-[A-Z0-9][A-Z0-9_-]{1,79}$/.test(v);
 const int=v=>Number.isSafeInteger(v)&&v>=0;
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 function packet(o){
  const d=o?.documents,q=o?.quote,p=o?.payment,qa=o?.quality;
  if(!o||!['docs_ready','dispatched','handed_over','delivered'].includes(o.status)||!d||!q||!p||!qa||
     d.mode!=='synthetic_not_dte'||d.capture!=='manual_external_fixture'||!['TEST-BSALE','TEST-SII','TEST-OTHER'].includes(d.provider)||!['TEST-BOLETA-AFECTA','TEST-FACTURA-AFECTA','TEST-BOLETA-EXENTA','TEST-FACTURA-EXENTA'].includes(d.documentType)||!/^\d{4}-\d{2}-\d{2}$/.test(d.issuedDate||'')||!int(d.externalTotalCLP)||d.externalTotalCLP!==q.totalCLP||(q.taxTreatment==='included'&&!d.documentType.endsWith('AFECTA'))||(q.taxTreatment==='exempt'&&!d.documentType.endsWith('EXENTA'))||d.reimbursementGuaranteed!==false||q.status!=='quote_draft'||!testRef(q.sku)||!testRef(q.catalogVersion)||
     !uuid(o.id)||!uuid(o.patient_id)||!uuid(o.rx_id)||d.orderRef!==o.id||d.patientRef!==o.patient_id||d.rxRef!==o.rx_id||
     d.issuerRef!=='TEST-ISSUER'||![d.issuerRef,d.documentRef,d.certificateRef,p.accountRef,p.transactionRef,d.transactionRef].every(testRef)||
     p.method!=='synthetic_transfer'||p.verifiedAgainst!=='bank_fixture'||d.transactionRef!==p.transactionRef||
     d.sku!==q.sku||!['pair','piece'].includes(q.unit)||d.unit!==q.unit||d.quantity!==1||
     ![q.priceCLP,q.freightCLP,q.totalCLP,d.priceCLP,d.freightCLP,d.totalCLP,p.amountCLP].every(int)||
     q.priceCLP<=0||q.priceCLP+q.freightCLP!==q.totalCLP||p.amountCLP!==q.totalCLP||d.priceCLP!==q.priceCLP||d.freightCLP!==q.freightCLP||d.totalCLP!==q.totalCLP||
     !['pickup','shipping'].includes(q.deliveryMode)||q.deliveryMode!==o.delivery_mode||(q.deliveryMode==='pickup'&&q.freightCLP!==0)||
     !['arica','iquique'].includes(q.originSite)||!['included','exempt'].includes(q.taxTreatment)||
     qa.result!=='pass'||!['identity','dimensions','finish','packaging'].every(k=>qa[k]===true)||
     !o.technical||o.technical.decision!=='approved_synthetic'||!o.release_note||!o.production||
     !/^\d{4}-\d{2}-\d{2}$/.test(p.receivedDate||''))return {ok:false,reason:'Faltan controles o los antecedentes no coinciden. No se genera certificado.'};
  return {ok:true,patient:'PACIENTE FICTICIO',patientRun:'No corresponde a un RUN real',order:o.id,rx:o.rx_id,issuer:'Emisor legal y RUT por confirmar antes de uso real',issuerRef:d.issuerRef,site:q.originSite==='arica'?'Arica':'Iquique',documentRef:d.documentRef,documentType:d.documentType,provider:d.provider,issuedDate:d.issuedDate,certificateRef:d.certificateRef,transactionRef:d.transactionRef,product:'PAR/ARTÍCULO FICTICIO · '+q.sku,unit:q.unit==='pair'?'Par':'Pieza',quantity:d.quantity,priceCLP:q.priceCLP,freightCLP:q.freightCLP,totalCLP:q.totalCLP,tax:q.taxTreatment==='included'?'Incluido (simulación)':'Exento (simulación)',delivery:q.deliveryMode==='pickup'?'Retiro en sede':'Despacho separado',date:p.receivedDate,mode:'MUESTRA · NO DTE · SIN VALIDEZ COMERCIAL NI CLÍNICA'};
 }
 return {packet};
});
