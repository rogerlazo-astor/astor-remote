/**
 * ASTOR UPDATE 003
 * Orden visual de producción + integración con Fabrication Engine.
 */
(function () {
  "use strict";

  function rec() {
    return typeof activeRecord === "function" ? activeRecord() : null;
  }

  function esc(value = "") {
    if (typeof escapeHtml === "function") return escapeHtml(value);
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[char]);
  }

  function ensureEngine() {
    if (!window.ASTOR_FABRICATION_ENGINE) {
      alert("El motor de fabricación no está cargado.");
      return false;
    }
    return true;
  }

  function proposal() {
    const record = rec();
    if (!record || !ensureEngine()) return null;
    return window.ASTOR_FABRICATION_ENGINE.evaluate(record);
  }

  function injectProductionPanel() {
    const orderSection = document.querySelector("#orden");
    if (!orderSection || document.querySelector("#astorProductionPanel")) return;

    const panel = document.createElement("section");
    panel.id = "astorProductionPanel";
    panel.className = "astor-production-panel";
    panel.innerHTML = `
      <div class="astor-production-head">
        <div>
          <p class="eyebrow">ASTOR FABRICATION ENGINE</p>
          <h3>Orden visual de producción</h3>
          <p>Propuesta preliminar editable y pendiente de validación profesional.</p>
        </div>
        <div class="astor-production-actions">
          <button id="astorGenerateProposal" class="primary-btn" type="button">
            Generar propuesta
          </button>
          <button id="astorCopyProductionOrder" class="ghost-btn" type="button">
            Copiar orden
          </button>
          <button id="astorPrintProductionOrder" class="ghost-btn" type="button">
            Imprimir
          </button>
        </div>
      </div>

      <div id="astorProductionAlert" class="astor-production-alert" hidden></div>

      <div class="astor-layer-grid">
        <article class="astor-layer-card">
          <span class="astor-layer-number">1</span>
          <h4>Base</h4>
          <div class="astor-field-row">
            <span>Material</span><strong id="astorBaseMaterial">—</strong>
          </div>
          <div class="astor-field-row">
            <span>Densidad</span><strong id="astorBaseDensity">—</strong>
          </div>
          <div class="astor-field-row">
            <span>Espesor</span><strong id="astorBaseThickness">—</strong>
          </div>
        </article>

        <article class="astor-layer-card">
          <span class="astor-layer-number">2</span>
          <h4>Estructura</h4>
          <div class="astor-field-row">
            <span>Material</span><strong id="astorStructureMaterial">—</strong>
          </div>
          <div class="astor-field-row">
            <span>Extensión</span><strong id="astorStructureExtension">—</strong>
          </div>
          <div class="astor-field-row">
            <span>Función</span><strong id="astorStructureNotes">—</strong>
          </div>
        </article>

        <article class="astor-layer-card">
          <span class="astor-layer-number">3</span>
          <h4>Correcciones</h4>
          <div id="astorCorrectionsList" class="astor-chip-list">
            <span class="astor-empty-chip">Sin propuesta</span>
          </div>
          <h5>Descargas</h5>
          <div id="astorUnloadsList" class="astor-chip-list">
            <span class="astor-empty-chip">Sin propuesta</span>
          </div>
        </article>

        <article class="astor-layer-card">
          <span class="astor-layer-number">4</span>
          <h4>Top cover</h4>
          <div class="astor-field-row">
            <span>Material</span><strong id="astorTopMaterial">—</strong>
          </div>
          <div class="astor-field-row">
            <span>Espesor</span><strong id="astorTopThickness">—</strong>
          </div>
          <h5>Complementos</h5>
          <div id="astorTopExtras" class="astor-chip-list">
            <span class="astor-empty-chip">Sin complementos</span>
          </div>
        </article>
      </div>

      <div class="astor-production-bottom-grid">
        <article class="astor-summary-card">
          <h4>Geometría y refuerzos</h4>
          <div class="astor-field-row"><span>Copa de talón</span><strong id="astorHeelCup">—</strong></div>
          <div class="astor-field-row"><span>Perfil de arco</span><strong id="astorArchProfile">—</strong></div>
          <div id="astorReinforcements" class="astor-chip-list"></div>
        </article>

        <article class="astor-summary-card">
          <h4>Observaciones de fabricación</h4>
          <ul id="astorManufacturingNotes" class="astor-production-list">
            <li>Genera la propuesta para visualizar las indicaciones.</li>
          </ul>
        </article>

        <article class="astor-summary-card">
          <h4>Fundamento clínico</h4>
          <ul id="astorRationale" class="astor-production-list">
            <li>Pendiente.</li>
          </ul>
        </article>
      </div>

      <fieldset class="astor-validation-box">
        <legend>Validación profesional</legend>
        <label>
          <input type="checkbox" name="fabricationProposalApproved">
          Apruebo la propuesta técnica para fabricación.
        </label>
        <label>
          Ajustes finales
          <textarea name="fabricationFinalAdjustments" rows="5"
            placeholder="Registrar cambios manuales antes de liberar la orden."></textarea>
        </label>
        <button id="astorReleaseProductionOrder" class="primary-btn" type="button">
          Liberar orden a producción
        </button>
      </fieldset>
    `;

    orderSection.appendChild(panel);

    document.querySelector("#astorGenerateProposal")
      ?.addEventListener("click", renderProposal);

    document.querySelector("#astorCopyProductionOrder")
      ?.addEventListener("click", copyOrder);

    document.querySelector("#astorPrintProductionOrder")
      ?.addEventListener("click", printOrder);

    document.querySelector("#astorReleaseProductionOrder")
      ?.addEventListener("click", releaseOrder);

    document.querySelector('[name="fabricationProposalApproved"]')
      ?.addEventListener("change", persistValidation);

    document.querySelector('[name="fabricationFinalAdjustments"]')
      ?.addEventListener("input", persistValidation);
  }

  function renderChips(containerId, values, emptyText) {
    const container = document.querySelector(containerId);
    if (!container) return;

    container.innerHTML = values?.length
      ? values.map((value) => `<span class="astor-production-chip">${esc(value)}</span>`).join("")
      : `<span class="astor-empty-chip">${esc(emptyText)}</span>`;
  }

  function renderList(containerId, values, emptyText) {
    const container = document.querySelector(containerId);
    if (!container) return;

    container.innerHTML = values?.length
      ? values.map((value) => `<li>${esc(value)}</li>`).join("")
      : `<li>${esc(emptyText)}</li>`;
  }

  function renderProposal() {
    const record = rec();
    if (!record) {
      alert("Primero crea o selecciona un caso.");
      return;
    }

    if(ASTOR_FLOW.released(record)){alert("Orden liberada: no regenerar propuesta.");return;}
    const data = proposal();
    if (!data) return;
    record.checks.fabricationProposalApproved=false;
    const approved=document.querySelector('[name="fabricationProposalApproved"]');if(approved)approved.checked=false;
    showProposal(data);
    record.fabricationProposal = data;
    if (typeof addHistoryEvent === "function") addHistoryEvent("Propuesta generada · revisar y aprobar", "Propuesta preliminar registrada.");
    if (typeof persistActive === "function") persistActive();
  }

  function showProposal(data) {

    document.querySelector("#astorBaseMaterial").textContent =
      data.layers.base.material;
    document.querySelector("#astorBaseDensity").textContent =
      `${data.layers.base.shoreA} Shore A`;
    document.querySelector("#astorBaseThickness").textContent =
      `${data.layers.base.thicknessMm} mm`;

    document.querySelector("#astorStructureMaterial").textContent =
      data.layers.structure.material;
    document.querySelector("#astorStructureExtension").textContent =
      data.layers.structure.extension;
    document.querySelector("#astorStructureNotes").textContent =
      data.layers.structure.notes;

    document.querySelector("#astorTopMaterial").textContent =
      data.layers.topCover.material;
    document.querySelector("#astorTopThickness").textContent =
      data.layers.topCover.thicknessMm
        ? `${data.layers.topCover.thicknessMm} mm`
        : "Según diseño";

    document.querySelector("#astorHeelCup").textContent = data.heelCup;
    document.querySelector("#astorArchProfile").textContent = data.archProfile;

    renderChips("#astorCorrectionsList", data.layers.corrections, "Sin propuesta");
    renderChips("#astorUnloadsList", data.unloads, "Sin propuesta");
    renderChips("#astorTopExtras", data.layers.topCover.additionalMaterials, "Sin complementos");
    renderChips("#astorReinforcements", data.reinforcements, "Sin refuerzos");
    renderList("#astorManufacturingNotes", data.manufacturingNotes, "Sin observaciones");
    renderList("#astorRationale", data.rationale, "Sin fundamentos automáticos");

    const alertBox = document.querySelector("#astorProductionAlert");
    if (alertBox) {
      if (data.alerts.length) {
        alertBox.hidden = false;
        alertBox.innerHTML = `
          <strong>Alertas clínicas</strong>
          <ul>${data.alerts.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
        `;
      } else {
        alertBox.hidden = true;
        alertBox.innerHTML = "";
      }
    }

  }

  function loadSavedProposal() {
    const record = rec();
    if (!record) return;

    const approved = document.querySelector('[name="fabricationProposalApproved"]');
    const adjustments = document.querySelector('[name="fabricationFinalAdjustments"]');

    if (approved) approved.checked = Boolean(record.checks?.fabricationProposalApproved);
    if (adjustments) adjustments.value = record.fields?.fabricationFinalAdjustments || "";

    if (record.fabricationProposal) showProposal(record.fabricationProposal);
    else {
      for(const id of ["astorBaseMaterial","astorBaseDensity","astorBaseThickness","astorStructureMaterial","astorStructureExtension","astorStructureNotes","astorTopMaterial","astorTopThickness","astorHeelCup","astorArchProfile","astorCorrectionsList","astorUnloadsList","astorTopExtras","astorReinforcements","astorManufacturingNotes","astorRationale"]){
        const el=document.getElementById(id);if(el)el.textContent="Sin propuesta";
      }
      const box=document.getElementById("astorProductionAlert");if(box){box.hidden=true;box.textContent="";}
    }
  }

  function persistValidation() {
    const record = rec();
    if (!record || ASTOR_FLOW.released(record)) return;

    record.checks = record.checks || {};
    record.fields = record.fields || {};

    const approved = document.querySelector('[name="fabricationProposalApproved"]');
    if(approved?.checked&&!window.ASTOR_MEASURE?.isVerified(record)){
      approved.checked=false;
      alert("Verifica las medidas de ambos pies antes de aprobar la propuesta.");
    }
    record.checks.fabricationProposalApproved=Boolean(approved?.checked);

    record.fields.fabricationFinalAdjustments =
      document.querySelector('[name="fabricationFinalAdjustments"]')?.value || "";

    if (typeof scheduleSave === "function") scheduleSave();
  }

  async function copyOrder() {
    const record = rec();
    if (!record || !ensureEngine()) {
      if (!record) alert("Primero crea o selecciona un caso.");
      return;
    }

    if(!ASTOR_FLOW.released(record)||!ASTOR_FLOW.release(record).ready){
      alert("Solo se puede copiar o imprimir una orden liberada con medidas verificadas y aprobación vigente.");
      return;
    }

    const text = window.ASTOR_FABRICATION_ENGINE.formatOrder(
      record,
      record.fabricationProposal || proposal()
    );

    if (typeof copyTextToClipboard === "function") {
      await copyTextToClipboard(text);
    } else {
      await navigator.clipboard.writeText(text);
    }

    alert("Orden de fabricación copiada.");
  }

  function printOrder() {
    const record = rec();
    if (!record || !ensureEngine()) {
      if (!record) alert("Primero crea o selecciona un caso.");
      return;
    }

    if(!ASTOR_FLOW.released(record)||!ASTOR_FLOW.release(record).ready){
      alert("Solo se puede copiar o imprimir una orden liberada con medidas verificadas y aprobación vigente.");
      return;
    }

    const text = window.ASTOR_FABRICATION_ENGINE.formatOrder(
      record,
      record.fabricationProposal || proposal()
    );

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Permite ventanas emergentes para imprimir la orden.");
      return;
    }

    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8">
        <title>Orden ${esc(record.code)}</title>
        <style>
          body{font-family:Arial,sans-serif;margin:30px;color:#17384c}
          h1{margin:0;color:#0c5674}
          pre{white-space:pre-wrap;font:15px/1.5 Arial,sans-serif}
          .box{border:1px solid #b8cbd5;border-radius:14px;padding:22px;margin-top:20px}
          footer{margin-top:28px;border-top:1px solid #ccd9df;padding-top:12px;font-size:12px}
        </style>
      </head>
      <body>
        <img src="${esc(new URL('assets/lbm-logo.jpg',document.baseURI).href)}" alt="Laboratorio de Biomecánica de la Marcha (LBM)" style="display:block;width:165px;max-width:100%;height:auto;margin:0 0 7px;object-fit:contain">
        <h1>ASTOR Remote Clinic</h1>
        <p>Orden liberada · piloto local sin autorización de servidor</p>
        <div class="box"><pre>${esc(text)}</pre></div>
        <footer>Uso exclusivo de prueba; no autoriza fabricación clínica real.</footer>
        <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
      </body>
      </html>
    `);

    printWindow.document.close();
  }

  function releaseOrder() {
    const record=rec();
    if(!record)return alert("Selecciona un caso.");
    persistValidation();
    if(ASTOR_FLOW.released(record))return alert("Orden ya liberada.");
    const missing=[...ASTOR_FLOW.review(record).missing,...ASTOR_FLOW.payment(record).missing];
    if(missing.length){alert("No se puede liberar: "+missing.join("; "));return;}
    document.querySelector('.nav-item[data-section="recepcion-lab"]')?.click();
    alert("La liberación debe confirmarse en Recepción LAB con responsable.");
  }

  function observeRecordChange() {
    const title = document.querySelector("#activePatientTitle");
    if (!title || typeof MutationObserver === "undefined") return;

    new MutationObserver(() => {
      setTimeout(loadSavedProposal, 80);
    }).observe(title, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function init() {
    injectProductionPanel();
    observeRecordChange();
    setTimeout(loadSavedProposal, 400);
  }

  init();
})();

