/* ASTOR Remote — geometric pilot only. No anatomical detection, clinical precision
 * or server authorization. All distances use original image pixels, not display pixels. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.ASTOR_MEASURE=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const sides=['left','right'], axes=['LengthCm','MttWidthCm','HeelWidthCm'];
 const fields=sides.flatMap(side=>axes.map(axis=>side+axis));
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 function pointInImage(p,w,h){return !!p&&finite(p.x)&&finite(p.y)&&p.x>=0&&p.y>=0&&p.x<=w&&p.y<=h;}
 function toImagePoint(p,box,w,h){
  if(!box||!finite(box.scale)||box.scale<=0||!p)return null;
  const q={x:(p.x-box.x)/box.scale,y:(p.y-box.y)/box.scale};
  return pointInImage(q,w,h)?q:null;
 }
 function estimate({points,imageWidth,imageHeight,referenceCm,view,side,widthKind,quality}={}){
  if(!sides.includes(side)||!['mtt','heel'].includes(widthKind))return {ok:false,reason:'Selecciona el pie y el tipo de ancho.'};
  if(view!=='dorsal')return {ok:false,reason:'Solo la fotografía desde arriba con referencia coplanar permite una estimación. La plantar es visual.'};
  if(!quality?.full||!quality?.parallel||!quality?.coplanar||!quality?.known)return {ok:false,reason:'Confirma referencia conocida, mismo plano, foto perpendicular y pie completo.'};
  if(!finite(imageWidth)||!finite(imageHeight)||imageWidth<=0||imageHeight<=0||!finite(referenceCm)||referenceCm<=0)return {ok:false,reason:'Referencia o tamaño de imagen inválidos.'};
  for(const key of ['calibration','length','width']){
   if(!Array.isArray(points?.[key])||points[key].length!==2||!points[key].every(p=>pointInImage(p,imageWidth,imageHeight)))return {ok:false,reason:'Marca dos puntos válidos por referencia, largo y ancho.'};
  }
  const px=dist(...points.calibration),len=dist(...points.length),width=dist(...points.width);
  // 20 px is a numerical input-quality guard, NOT a clinical tolerance.
  if(px<20||len<=0||width<=0||width>=len)return {ok:false,reason:'Referencia demasiado corta en píxeles o puntos ambiguos; repite la marca.'};
  const cmPerPx=referenceCm/px, lengthCm=len*cmPerPx,widthCm=width*cmPerPx;
  if(!finite(lengthCm)||!finite(widthCm)||Math.round(widthCm*10)<=0||Math.round(lengthCm*10)<=Math.round(widthCm*10))return {ok:false,reason:'Resultado no interpretable; repite la toma.'};
  return {ok:true,side,widthKind,lengthCm,widthCm,referenceCm,referencePx:px,cmPerPx,method:'photo-two-point-orientative',view,imageWidth,imageHeight,points:Object.fromEntries(['calibration','length','width'].map(k=>[k,points[k].map(p=>({x:p.x,y:p.y}))])),quality:{full:true,parallel:true,coplanar:true,known:true}};
 }
 function frameQuality(data){
  if(!data?.length||data.length%4!==0)return 'unavailable';
  let sum=0,sq=0;
  for(let i=0;i<data.length;i+=4){const v=(data[i]+data[i+1]+data[i+2])/3;sum+=v;sq+=v*v;}
  const n=data.length/4,m=sum/n,v=sq/n-m*m;
  return m>35&&m<230&&v>280?'contrast':'adjust';
 }
 function values(r){
  const f=r?.fields||{},v={};
  for(const key of fields){const raw=f[key];v[key]=raw==null||String(raw).trim()===''?null:Number(raw);}
  for(const side of sides){
   const l=v[side+'LengthCm'],w=v[side+'MttWidthCm'],h=v[side+'HeelWidthCm'];
   if(!finite(l)||!finite(w)||l<=0||w<=0||w>=l||(h!==null&&(!finite(h)||h<=0||h>=l)))return null;
  }
  return v;
 }
 const revision=r=>Number.isSafeInteger(r?.measurementRevision)&&r.measurementRevision>=0?r.measurementRevision:0;
 function invalidate(r){
  r.measurementRevision=revision(r)+1;delete r.measurementReview;
  r.checks=r.checks||{};r.checks.fabricationProposalApproved=false;r.checks.receptionFinalConfirmation=false;
 }
 function saveEstimate(r,result,{source,photoId,now=new Date().toISOString()}={}){
  if(!r||!result?.ok||!sides.includes(result.side)||!['mtt','heel'].includes(result.widthKind)||!source||!photoId)return false;
  if(!finite(result.lengthCm)||!finite(result.widthCm)||result.widthCm<=0||result.widthCm>=result.lengthCm)return false;
  invalidate(r); r.measurementEstimates=r.measurementEstimates||{};
  r.measurementEstimates[result.side] ||= {};
  r.measurementEstimates[result.side][result.widthKind]={...result,status:'estimated',source,photoId,revision:revision(r),at:now};
  return true; // NEVER populates manufacturing or verified measurement fields.
 }
 function verify(r,{reviewer,leftSource,rightSource,now=new Date().toISOString()}={}){
  const v=values(r);
  if(!v||![reviewer,leftSource,rightSource].every(s=>typeof s==='string'&&s.trim().length>0)||reviewer.trim()!==String(r?.fields?.clinicalReviewer||'').trim())return false;
  r.measurementReview={status:'verified-local-pilot',reviewer:reviewer.trim(),sources:{left:leftSource.trim(),right:rightSource.trim()},values:v,revision:revision(r),at:now};
  r.checks=r.checks||{};r.checks.fabricationProposalApproved=false;r.checks.receptionFinalConfirmation=false;
  return true;
 }
 function isVerified(r){
  const a=r?.measurementReview,v=values(r);
  return !!(a&&v&&a.status==='verified-local-pilot'&&a.revision===revision(r)&&typeof a.reviewer==='string'&&a.reviewer.trim()&&a.reviewer===String(r?.fields?.clinicalReviewer||'').trim()&&typeof a.sources?.left==='string'&&a.sources.left.trim()&&typeof a.sources?.right==='string'&&a.sources.right.trim()&&fields.every(k=>a.values?.[k]===v[k]));
 }
 return {fields,toImagePoint,pointInImage,estimate,frameQuality,values,invalidate,saveEstimate,verify,isVerified};
});
