(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ASTOR_RECEPCION=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const types={'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'},max=10*1024*1024;
 const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
 async function inspectFile(file){
  const extension=types[file?.type];if(!extension||!Number.isFinite(file?.size)||file.size<=0||file.size>max)throw Error('Selecciona una imagen JPG o PNG, o un PDF, de hasta 10 MB.');
  const b=new Uint8Array(await file.slice(0,8).arrayBuffer());
  const signature=extension==='jpg'?[255,216,255]:extension==='png'?[137,80,78,71,13,10,26,10]:[37,80,68,70,45];
  if(!signature.every((x,i)=>b[i]===x))throw Error('El archivo no coincide con el formato declarado.');
  return {extension,mime:file.type};
 }
 function pathFor(row){
  if(!uuid(row?.id)||!uuid(row?.owner_id)||!Object.values(types).includes(row?.extension))throw Error('Referencia de archivo inválida.');
  return row.owner_id+'/'+row.id+'/orden.'+row.extension;
 }
 function canTransition(role,from,to){return role==='patient'&&from==='draft'&&to==='submitted'||role==='reviewer'&&from==='submitted'&&['read','clarify'].includes(to);}
 function createPayload(member,site,extension,consent){
  if(member?.role!=='patient'||!member.active||!uuid(member.reviewer_id)||!['arica','iquique','national'].includes(site)||!Object.values(types).includes(extension)||consent!==true)throw Error('Completa la sede y confirma que usarás un documento ficticio.');
  return {reviewer_id:member.reviewer_id,site,extension,consent_version:'synthetic-pilot-v1'};
 }
 return {types,max,inspectFile,pathFor,canTransition,createPayload};
});
