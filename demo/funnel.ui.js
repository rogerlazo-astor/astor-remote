/* ASTOR Remote: commercial queue for staff. No patient data collected on the public landing. */
(function(){
  "use strict";
  const q=s=>document.querySelector(s);
  const esc=s=>escapeHtml(s??"");
  const fmt=v=>new Intl.NumberFormat("es-CL",{style:"currency",currency:"CLP",maximumFractionDigits:0}).format(v||0);
  const sections={"Sin contacto":"ficha","Antecedentes":"ficha","Revisión profesional":"orden","Derivar presencial":"orden","Cotización / pago":"orden","Pago confirmado":"recepcion-lab","Fabricación":"laboratorio","Despachada":"orden","Entregada":"orden","No concretado":"ficha"};
  function localDate(){return new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santiago"});}
  function nav(s){q('.nav-item[data-section="'+s+'"]')?.click();}
  function render(){
    const list=q("#funnelRows");if(!list||typeof state==="undefined")return;
    const existing=state.records.filter(r=>(r.fields?.fullName||r.fields?.phone||r.demo||String(r.code||"").startsWith("DEMO-")));
    const real=existing.filter(r=>!r.demo&&!String(r.code||"").startsWith("DEMO-"));
    const stats=ASTOR_FLOW.summarize(real);
    q("#funnelTotal").textContent=String(stats.count);
    q("#funnelPaid").textContent=String(stats.paid);
    q("#funnelRevenue").textContent=fmt(stats.revenue);
    q("#funnelConversion").textContent=stats.count?stats.conversion+"%":"—";
    const filter=q("#funnelFilter").value,term=q("#funnelSearch").value.toLowerCase().trim(),today=localDate();
    const rows=existing.filter(r=>{
      const f=r.fields||{},stage=ASTOR_FLOW.commercialStage(r);
      const due=f.leadFollowUpDate&&f.leadFollowUpDate<=today&&stage!=="No concretado";
      return (filter==="Todos"||(filter==="Seguimiento pendiente"?due:stage===filter))&&(!term||[r.code,f.fullName,f.city,f.leadSource].join(" ").toLowerCase().includes(term));
    }).sort((a,b)=>String(a.fields?.leadFollowUpDate||"9999").localeCompare(String(b.fields?.leadFollowUpDate||"9999"))||String(b.createdAt).localeCompare(String(a.createdAt)));
    q("#funnelCount").textContent=rows.length+" casos";
    list.replaceChildren();
    if(!rows.length){const p=document.createElement("p");p.className="empty-board";p.textContent="Sin casos para este filtro. Registra el contacto cuando llegue una consulta.";list.append(p);return;}
    rows.forEach(r=>{
      const f=r.fields||{},stage=ASTOR_FLOW.commercialStage(r);
      const demo=Boolean(r.demo||String(r.code||"").startsWith("DEMO-"));
      const due=f.leadFollowUpDate&&f.leadFollowUpDate<=today&&stage!=="No concretado";
      const row=document.createElement("article");row.className="funnel-card"+(due?" due":"");
      row.innerHTML='<div class="funnel-head"><div><strong>'+esc(f.fullName||"Sin nombre")+(demo?' <small>DEMO</small>':"")+'</strong><p>'+esc(r.code)+' · '+esc(f.city||"Ciudad pendiente")+' · '+esc(f.leadSource||"Origen sin registrar")+'</p></div><span class="funnel-stage">'+esc(stage)+'</span></div><p class="funnel-next">'+esc(ASTOR_FLOW.nextAction(r))+'</p><div class="funnel-meta"><span>'+esc(f.leadFollowUpDate?"Seguimiento: "+f.leadFollowUpDate:"Sin seguimiento agendado")+'</span><span>'+esc(ASTOR_FLOW.payment(r).ready?"Conciliado: "+fmt(Number(f.paymentAmount)):f.paymentAmount?"Cotización: "+fmt(Number(f.paymentAmount)):"Sin cotización")+'</span></div><div class="funnel-action"><button type="button" class="primary-btn" data-act="open">Abrir siguiente paso</button><button type="button" class="ghost-btn" data-act="follow">Seguimiento</button><button type="button" class="ghost-btn" data-act="script">Copiar mensaje</button></div>';
      row.querySelector('[data-act="open"]').onclick=async()=>{await selectRecord(r.id);nav(sections[stage]||"ficha");};
      row.querySelector('[data-act="follow"]').onclick=async()=>{await selectRecord(r.id);nav("ficha");q('[name="leadFollowUpDate"]')?.focus();};
      row.querySelector('[data-act="script"]').onclick=async()=>{
        const name=String(f.fullName||"").split(" ")[0]||"hola";
        const messages={
          "Derivar presencial":"Gracias por consultarnos. El equipo recomienda coordinar una atención presencial para revisar adecuadamente tu solicitud.",
          "Cotización / pago":"Tu solicitud está en revisión comercial. Podemos confirmar contigo la cotización y el medio de pago antes de iniciar fabricación.",
          "Fabricación":"Te contactamos de ASTOR para mantenerte al tanto de tu solicitud. Te avisaremos una vez esté lista y revisada.",
          "Despachada":"¿Recibiste tu envío? Estamos disponibles para coordinar el seguimiento.",
          "Entregada":"Queremos coordinar tu control de adaptación. ¿Qué horario te acomoda?",
          "No concretado":"Gracias por considerar ASTOR. Si deseas retomar tu solicitud, estamos disponibles."
        };
        await copyTextToClipboard("Hola "+name+", somos ASTOR. "+(messages[stage]||"Gracias por consultar por plantillas a distancia. ¿Podemos coordinar el siguiente paso de tu solicitud?"));
        alert("Mensaje copiado. Envíalo únicamente al contacto autorizado; no se ha enviado automáticamente.");
      };
      list.append(row);
    });
  }
  function init(){
    q("#funnelSearch")?.addEventListener("input",render);
    q("#funnelFilter")?.addEventListener("change",render);
    q("#funnelNew")?.addEventListener("click",async()=>{await newClinicalRecord();nav("ficha");q('[name="fullName"]')?.focus();});
    q('[data-section="embudo"]')?.addEventListener("click",render);
    window.addEventListener("astor:records",render);
    render();
  }
  window.ASTOR_FUNNEL={render};
  init();
})();
