(()=>{'use strict';const $=s=>document.querySelector(s),data=window.ASTOR_ORDER_FIXTURES,clp=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
function go(mode){
 const order=data[mode],result=window.ASTOR_ORDER_DOC.packet(order);$('#pickup').setAttribute('aria-pressed',mode==='pickup');$('#shipping').setAttribute('aria-pressed',mode==='shipping');
 $('#certificate').hidden=!result.ok;$('#print').disabled=!result.ok;$('#status').textContent=result.ok?'Paquete de prueba coherente. No válido para trámites reales.':result.reason;$('#timeline').replaceChildren();
 if(!result.ok)return;
 for(const text of ['Receta revisada','Cotización exacta','Medidas revisadas (simulación)','Aceptación registrada','Pago conciliado (simulación)','Orden y lote de prueba','Control de calidad','Documentos coherentes',result.delivery,'Entrega confirmada']){const li=document.createElement('li');li.textContent=text;$('#timeline').append(li);}
 $('#mode').textContent=result.mode;const rows=$('#certRows');rows.replaceChildren();
 for(const [label,value] of [['Paciente',result.patient],['RUN',result.patientRun],['Emisor',result.issuer],['Referencia emisor',result.issuerRef],['Sede',result.site],['Fecha de compra simulada',result.date],['N.º pedido',result.order],['Orden médica · referencia',result.rx],['Sistema emisor simulado',result.provider],['Tipo de documento simulado',result.documentType],['Fecha documento simulado',result.issuedDate],['Folio externo simulado',result.documentRef],['Certificado de muestra',result.certificateRef],['Referencia transacción',result.transactionRef],['Tratamiento tributario',result.tax],['Entrega',result.delivery]]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;rows.append(dt,dd);}
 const lines=$('#lineItems');lines.replaceChildren();for(const values of [[result.product+' · '+result.unit,result.quantity,clp.format(result.priceCLP)],['Flete separado','—',clp.format(result.freightCLP)]]){const tr=document.createElement('tr');for(const value of values){const td=document.createElement('td');td.textContent=value;tr.append(td);}lines.append(tr);}
 $('#total').textContent=clp.format(result.totalCLP);
}
$('#pickup').addEventListener('click',()=>go('pickup'));$('#shipping').addEventListener('click',()=>go('shipping'));$('#print').addEventListener('click',()=>window.print());go('pickup');
})();
