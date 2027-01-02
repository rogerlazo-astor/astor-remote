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
 // Pilot must use an explicitly isolated backend. Never inherit cloud sync configuration.
 function pilotConfig(config,origin){
  if(config?.enabled!==true||config?.allowedOrigin!==origin)return null;
  let url;try{url=new URL(config.supabaseUrl);}catch{return null;}
  // Dedicated loopback-only mode for disposable Supabase development/CI.
  if(config.mode==='synthetic-local-ci'){
   let front;try{front=new URL(origin);}catch{return null;}
   if(front.protocol!=='http:'||front.hostname!=='127.0.0.1'||!front.port||front.origin!==origin||url.origin!=='http://127.0.0.1:54321'||url.pathname!=='/'||url.search||url.hash||url.username||url.password||config.allowOCR!==false)return null;
   const k=config.publishableKey;if(typeof k!=='string'||k.length<20)return null;
   let ok=k.startsWith('sb_publishable_');
   if(!ok)try{const raw=k.split('.')[1];const claims=JSON.parse(atob(raw.replace(/-/g,'+').replace(/_/g,'/')));ok=claims.role==='anon';}catch{}
   if(!ok)return null;
   return {supabaseUrl:url.origin,publishableKey:k,allowOCR:false};
  }
  if(config.mode!=='synthetic-staging')return null;
  const production='aimtrvetnzlomcnddumf';
  if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.username||url.password||url.port||!/^([a-z0-9]{20})[.]supabase[.]co$/.test(url.hostname)||url.hostname===production+'.supabase.co')return null;
  if(typeof config.publishableKey!=='string'||!config.publishableKey.startsWith('sb_publishable_')||config.publishableKey.length<20)return null;
  return {supabaseUrl:url.origin,publishableKey:config.publishableKey,allowOCR:config.allowOCR===true};
 }
 function createPayload(member,site,extension,consent){
  if(member?.role!=='patient'||!member.active||!uuid(member.reviewer_id)||!['arica','iquique','national'].includes(site)||!Object.values(types).includes(extension)||consent!==true)throw Error('Completa la sede y confirma que usarás un documento ficticio.');
  return {reviewer_id:member.reviewer_id,site,extension,consent_version:'synthetic-pilot-v1'};
 }
 return {types,max,inspectFile,pathFor,canTransition,createPayload,pilotConfig};
});
