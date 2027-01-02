/* ASTOR Remote — reglas conservadoras del piloto, sujetas a validación profesional.
 * Local UI rules are not authorization rules; never trust client input on a server. */
(function(root,factory){
  const rules=factory(typeof module==="object"&&module.exports?require("./measurement.rules.js"):root.ASTOR_MEASURE);
  if(typeof module==="object"&&module.exports)module.exports=rules;
  else root.ASTOR_FLOW=rules;
})(typeof globalThis!=="undefined"?globalThis:this,function(measure){
  "use strict";
  const CONSENT=["consentRemoteEvaluation","consentHealthData","consentPhotosVideos","consentCommunication","consentTerms"];
  const QUALITY=["qcPhotosSharp","qcFullFoot","qcReferenceVisible","qcCameraParallel","qcBothFeet","qcGaitReady"];
  const VIEWS=["Dorsal","Plantar","Medial","Lateral","Posterior"];
  const STAGES=["Ingreso","LEFA","Realces","Pulido","Top Cover","Logo","Control de calidad","Lista para entrega","Entregada"];
  const POS=x=>String(x??"").trim()!==""&&Number.isFinite(Number(x))&&Number(x)>0;
  const TEXT=x=>String(x??"").trim().length>0;
  const DATE=x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x||"")) && !Number.isNaN(Date.parse(x));
  const F=r=>r?.fields||{}, C=r=>r?.checks||{}, M=r=>r?.files||{};
  const file=(r,key,pattern)=>{const a=M(r)[key];return Boolean(a&&a.blob&&Number(a.blob.size)>0&&pattern.test(a.type||a.blob.type||""));};
  function photoCount(r,side){return VIEWS.filter(v=>file(r,side+v,/^image\//)).length;}
  function pathway(r){
    const f=F(r);
    if(f.carePath==="prescription"||f.carePath==="remote-eval")return f.carePath;
    if(!Object.prototype.hasOwnProperty.call(f,"carePath")&&file(r,"prescription",/^(image\/|application\/pdf$)/))return "prescription";
    return "";
  }
  function capture(r){
    const f=F(r),c=C(r),path=pathway(r),minimum=path==="remote-eval"?5:3;
    const measures=["leftLengthCm","rightLengthCm","leftMttWidthCm","rightMttWidthCm"];
    const items=[
      ["Nombre, teléfono y ciudad",TEXT(f.fullName)&&TEXT(f.phone)&&TEXT(f.city)],
      ["Motivo de consulta",TEXT(f.diagnosis)],
      ["Consentimiento firmado y fecha",CONSENT.every(k=>c[k]===true)&&TEXT(f.consentSignerName)&&DATE(f.consentDate)&&(!c.isMinor||(TEXT(f.guardianName)&&TEXT(f.guardianPhone)))],
      ["Elegir modalidad de atención",Boolean(path)],
      ...(path==="remote-eval"?[]:[["Receta médica adjunta",file(r,"prescription",/^(image\/|application\/pdf$)/)]]),
      [path==="remote-eval"?"Cinco vistas de cada pie":"Tres imágenes como mínimo de cada pie",photoCount(r,"left")>=minimum&&photoCount(r,"right")>=minimum],
      ["Largo y ancho de ambos pies",measures.every(k=>POS(f[k]))&&Number(f.leftMttWidthCm)<Number(f.leftLengthCm)&&Number(f.rightMttWidthCm)<Number(f.rightLengthCm)],
      ["Video de marcha adjunto",file(r,"gaitVideo",/^video\//)],
      ["Controles de calidad de captura",QUALITY.every(k=>c[k]===true)],
      ["Confirmación final de antecedentes",c.finalConfirmation===true],
    ];
    const missing=items.filter(i=>!i[1]).map(i=>i[0]);
    return {ready:missing.length===0,percent:Math.round(100*(items.length-missing.length)/items.length),missing,photoCount:photoCount(r,"left")+photoCount(r,"right"),qualityCount:QUALITY.filter(k=>c[k]).length};
  }
  function needsInPerson(r){const c=C(r),f=F(r);return c.hasWound===true||c.redFlagNeuropathy===true||c.redFlagRecentInjury===true||Number(f.painScale)>=8||f.clinicalDisposition==="Derivar presencial";}
  function review(r){
    const f=F(r),c=C(r),missing=[];
    if(!capture(r).ready)missing.push("Antecedentes clínicos completos");
    if(!measure?.isVerified(r))missing.push("Medidas de ambos pies verificadas independientemente por el profesional");
    if(needsInPerson(r))missing.push("Evaluación presencial requerida para el piloto");
    if(f.clinicalDisposition!=="Apto remoto"||!TEXT(f.clinicalReviewer)||!TEXT(f.technicalReviewNotes))missing.push("Revisión y decisión clínica documentada");
    if(pathway(r)==="remote-eval"&&(!TEXT(f.remoteAssessmentNotes)||c.remoteAssessmentConfirmed!==true))missing.push("Evaluación funcional sin orden: fundamento, alcance y decisión profesional documentados");
    if(!TEXT(f.insoleType)||!r?.fabricationProposal?.layers||c.fabricationProposalApproved!==true)missing.push("Propuesta técnica revisada y aprobada");
    if(!TEXT(f.fabricationFinalAdjustments))missing.push("Ajustes finales o constancia de que no se requieren");
    return {ready:missing.length===0,missing};
  }
  function payment(r){
    const f=F(r),c=C(r);
    const ready=f.paymentStatus==="Validado"&&POS(f.paymentAmount)&&DATE(f.paymentDate)&&TEXT(f.paymentValidator)&&TEXT(f.paymentReference)&&c.paymentConfirmed===true;
    return {ready,missing:ready?[]:["Pago conciliado: monto, fecha, referencia, responsable y confirmación"]};
  }
  function release(r){
    const f=F(r),c=C(r);
    const missing=[...review(r).missing,...payment(r).missing];
    if(!TEXT(f.receptionResponsible)||c.receptionFinalConfirmation!==true)missing.push("Recepción LAB: responsable y confirmación final");
    return {ready:missing.length===0,missing};
  }
  function released(r){return TEXT(F(r).sentToProductionAt||F(r).productionReleasedAt);}
  function markReleased(r,now=new Date().toISOString()){
    if(released(r))return {ok:false,missing:["Orden ya liberada; no duplicar"]};
    const result=release(r);if(!result.ready)return {ok:false,missing:result.missing};
    r.fields.labStage="Ingreso";r.fields.orderStatus="En fabricación";
    r.fields.sentToProductionAt=now;r.fields.productionReleasedAt=now;
    return {ok:true,missing:[]};
  }
  function labTransition(r,next){
    const f=F(r),current=f.labStage||"Ingreso";
    if(!released(r))return {ok:false,message:"Solo se procesa una orden liberada."};
    if(!payment(r).ready||!release(r).ready)return {ok:false,message:"Orden bloqueada: revisar antecedentes, aprobación y pago."};
    const i=STAGES.indexOf(current),j=STAGES.indexOf(next);
    if(j<0||i<0||j!==i+1)return {ok:false,message:"Avanza una etapa a la vez. Las correcciones requieren revisión del responsable."};
    if(!TEXT(f.labTechnician))return {ok:false,message:"Selecciona al técnico responsable."};
    if(next==="Lista para entrega"&&(!C(r).labQualityApproved||!TEXT(f.labQualityReviewer)))return {ok:false,message:"Falta el control de calidad y su responsable."};
    if(next==="Entregada"&&f.orderStatus!=="Despachada")return {ok:false,message:"Primero registrar despacho y seguimiento."};
    return {ok:true};
  }
  function dispatch(r){
    const f=F(r);
    return released(r)&&release(r).ready&&f.labStage==="Lista para entrega"&&C(r).labQualityApproved===true&&TEXT(f.labQualityReviewer)&&DATE(f.shippingDate)&&TEXT(f.carrier)&&TEXT(f.trackingCode);
  }
  function deliver(r){return F(r).orderStatus==="Despachada"&&dispatch(r)&&DATE(F(r).deliveryDate)&&C(r).deliveryConfirmed===true;}
  function commercialStage(r){
    const f=F(r);
    if(f.commercialClosed==="No concretado"&&!released(r)&&!payment(r).ready)return "No concretado";
    if(f.orderStatus==="Entregada"&&released(r))return "Entregada";
    if(f.orderStatus==="Despachada"&&released(r))return "Despachada";
    if(released(r))return "Fabricación";
    if(needsInPerson(r))return "Derivar presencial";
    if(!TEXT(f.fullName)||!TEXT(f.phone))return "Sin contacto";
    if(!capture(r).ready)return "Antecedentes";
    if(!review(r).ready)return "Revisión profesional";
    if(!payment(r).ready)return "Cotización / pago";
    return "Pago confirmado";
  }
  function nextAction(r){
    return ({
      "Sin contacto":"Completar contacto",
      "Antecedentes":"Guiar captura y consentimiento",
      "Revisión profesional":"Revisión del profesional ASTOR",
      "Derivar presencial":"Contactar y coordinar evaluación presencial",
      "Cotización / pago":POS(F(r).paymentAmount)?"Confirmar cotización y conciliar pago":"Preparar cotización",
      "Pago confirmado":"Validar recepción y liberar orden",
      "Fabricación":F(r).labStage==="Lista para entrega"?"Registrar despacho":"Avanzar laboratorio / calidad",
      "Despachada":"Confirmar recepción",
      "Entregada":"Agendar seguimiento",
      "No concretado":"Cerrar seguimiento",
    })[commercialStage(r)];
  }
  function summarize(records){
    const valid=records.filter(r=>!r.demo&&!String(r.code||"").startsWith("DEMO-")&&TEXT(F(r).fullName)&&TEXT(F(r).phone));
    const paid=valid.filter(r=>payment(r).ready);
    return {count:valid.length,paid:paid.length,revenue:paid.reduce((a,r)=>a+Number(F(r).paymentAmount),0),conversion:valid.length?Math.round(100*paid.length/valid.length):0};
  }
  return {pathway,capture,review,payment,release,released,markReleased,labTransition,dispatch,deliver,commercialStage,nextAction,summarize,needsInPerson,STAGES};
});
