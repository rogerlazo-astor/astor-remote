/* Pure UI helpers; server remains the authority for transitions and access. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ASTOR_GESTION=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const stages=['Nueva consulta','Contactado','Evaluación coordinada','Cotizado','Pago confirmado','Cerrado','No concretado'];
 function stageChoices(current,carePath,existing){
  if(!stages.includes(current))throw Error('Etapa desconocida');
  const values=[current];
  if(!existing||['Cerrado','No concretado'].includes(current))return values;
  values.push(stages[stages.indexOf(current)+1]);
  if(current==='Contactado'&&carePath==='prescription')values.push('Cotizado');
  if(stages.indexOf(current)<4)values.push('No concretado');
  return values;
 }
 function latestCatalog(data){
  if(!Array.isArray(data)||!data.length)throw Error('No hay referencias disponibles para esta cuenta.');
  if(data.length>=500)throw Error('Catálogo incompleto: solicita actualización al administrador.');
  const latest=data.map(r=>r.reference_date).sort().at(-1);
  const latestRows=data.filter(r=>r.reference_date===latest);
  const versions=new Set(latestRows.map(r=>r.catalog_version));
  if(versions.size!==1||!latest||versions.has(undefined)||versions.has(''))throw Error('Más de una versión o fecha inválida: consulta al administrador.');
  if(new Set(latestRows.map(r=>r.sku)).size!==latestRows.length)throw Error('SKU duplicados: consulta al administrador.');
  return latestRows;
 }
 function filterCatalog(rows,site,query){
  const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const q=normalize(query).trim();
  return rows.filter(r=>(!site||r.site===site)&&normalize([r.name,r.sku,r.variant].join(' ')).includes(q));
 }
 function prepareReferencePayload(input){
  if(!input||input.confirmed!==true)throw Error('Revisa y confirma la indicación antes de consultar.');
  if(!['arica','iquique','national'].includes(input.site)||!['traditional','heel_lift_only','generic_insole','complete_plus_lift','custom_correction'].includes(input.kind)||!['left','right','both'].includes(input.side))throw Error('Completa sede, indicación y lado.');
  const payload={documentType:'prescription',readable:true,explicit:true,conflict:false,unmappedInstructions:false,site:input.site,kind:input.kind,side:input.side,quantity:input.side==='both'?2:1};
  if(input.kind==='heel_lift_only'){
   if(input.side==='both')throw Error('El realce independiente requiere confirmar un solo lado.');
   if(typeof input.height!=='string'||!/^\d+$/.test(input.height)||Number(input.height)<1||Number(input.height)>100)throw Error('Ingresa la altura explícita del realce en milímetros enteros.');
   payload.heightRole='prescribed_heel_lift';payload.heightMm=Number(input.height);
  }
  return payload;
 }
 return {stages,stageChoices,latestCatalog,filterCatalog,prepareReferencePayload};

});
