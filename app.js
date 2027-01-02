const DB_NAME = 'astor-remote-pilot-20261230';
const DB_VERSION = 1;
const STORE = 'records';

const footViews = [
  ['leftDorsal', 'Pie izquierdo', 'Vista dorsal'],
  ['leftPlantar', 'Pie izquierdo', 'Vista plantar'],
  ['leftMedial', 'Pie izquierdo', 'Vista medial'],
  ['leftLateral', 'Pie izquierdo', 'Vista lateral'],
  ['leftPosterior', 'Pie izquierdo', 'Vista posterior'],
  ['rightDorsal', 'Pie derecho', 'Vista dorsal'],
  ['rightPlantar', 'Pie derecho', 'Vista plantar'],
  ['rightMedial', 'Pie derecho', 'Vista medial'],
  ['rightLateral', 'Pie derecho', 'Vista lateral'],
  ['rightPosterior', 'Pie derecho', 'Vista posterior']
];

const state = {
  db: null,
  records: [],
  activeId: null,
  savingTimers: new Map(),
  orderFilter: 'todos'
};

const photoMeasure = {
  image: null,
  mode: 'calibration',
  points: {
    calibration: [],
    length: [],
    width: []
  },
  scaleCmPerPx: null, caseId: null, photoId: null, source: null, sourceSide: null, sourceView: null, loadToken: 0
};

const soleCamera = {
  stream: null,
  detectTimer: null,
  openToken: 0
};

const els = {
  form: document.querySelector('#recordForm'),
  table: document.querySelector('#patientsTable'),
  search: document.querySelector('#searchInput'),
  activeTitle: document.querySelector('#activePatientTitle'),
  recordCode: document.querySelector('#recordCode'),
  saveState: document.querySelector('#saveState'),
  footGrid: document.querySelector('#footPhotoGrid'),
  footTemplate: document.querySelector('#footPhotoTemplate'),
  prescriptionInput: document.querySelector('#prescriptionInput'),
  prescriptionPreview: document.querySelector('#prescriptionPreview'),
  gaitVideoInput: document.querySelector('#gaitVideoInput'),
  gaitVideoPreview: document.querySelector('#gaitVideoPreview'),
  paymentProofInput: document.querySelector('#paymentProofInput'),
  paymentProofPreview: document.querySelector('#paymentProofPreview'),
  photoMeasureInput: document.querySelector('#photoMeasureInput'),
  photoMeasureCanvas: document.querySelector('#photoMeasureCanvas'),
  photoMeasureEmpty: document.querySelector('#photoMeasureEmpty'),
  calibrationPreset: document.querySelector('#calibrationPreset'),
  calibrationCm: document.querySelector('#calibrationCm'),
  setCalibrationMode: document.querySelector('#setCalibrationMode'),
  setLengthMode: document.querySelector('#setLengthMode'),
  setWidthMode: document.querySelector('#setWidthMode'),
  undoPhotoPoint: document.querySelector('#undoPhotoPoint'),
  clearPhotoMeasure: document.querySelector('#clearPhotoMeasure'),
  calibrationStatus: document.querySelector('#calibrationStatus'),
  photoLengthResult: document.querySelector('#photoLengthResult'),
  photoWidthResult: document.querySelector('#photoWidthResult'),
  photoTargetFoot: document.querySelector('#photoTargetFoot'),
  photoWidthField: document.querySelector('#photoWidthField'),
  applyPhotoMeasures: document.querySelector('#applyPhotoMeasures'),
  summaryMeasure: document.querySelector('#summaryMeasure'),
  remoteReadiness: document.querySelector('#remoteReadiness'),
  soleCameraVideo: document.querySelector('#soleCameraVideo'),
  openSoleCamera: document.querySelector('#openSoleCamera'),
  captureSolePhoto: document.querySelector('#captureSolePhoto'),
  closeSoleCamera: document.querySelector('#closeSoleCamera'),
  soleCameraStatus: document.querySelector('#soleCameraStatus')
};

function openDb() {
  if(window.ASTOR_DEMO_ONLY)return Promise.resolve({demo:true});
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function tx(mode = 'readonly') {
  return state.db.transaction(STORE, mode).objectStore(STORE);
}

function getAllRecords() {
  if(window.ASTOR_DEMO_ONLY)return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const request = tx().getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveRecord(record) {
  if(window.ASTOR_DEMO_ONLY)return Promise.resolve(record);
  return new Promise((resolve, reject) => {
    const transaction = state.db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(record);
    transaction.oncomplete = () => resolve(record);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('Guardado cancelado'));
  });
}

function createRecord() {
  const now = new Date(),id=crypto.randomUUID();
  return {
    id,
    demo: window.ASTOR_DEMO_ONLY===true,
    code: `${window.ASTOR_DEMO_ONLY?"DEMO":"PO"}-${now.getFullYear()}-${id.slice(0,8).toUpperCase()}`,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    fields: {
      paymentStatus: 'Pendiente',
      orderStatus: 'Ingreso',
      carePath: ''
    },
    checks: {},
    files: {}
  };
}

function activeRecord() {
  return state.records.find(record => record.id === state.activeId) || null;
}

function setSaveState(text) {
  els.saveState.textContent = text;
}

async function persistRecordLocal(record) {
  if(!record) return;
  clearTimeout(state.savingTimers.get(record.id));state.savingTimers.delete(record.id);
  record.updatedAt = new Date().toISOString();
  setSaveState('Guardando');
  try {
    await saveRecord(record);
    const at=state.records.findIndex(r=>r.id===record.id);
    if(at<0)state.records.unshift(record);else state.records[at]=record;
    setSaveState('Guardado local');
    renderAll();
  } catch(error){
    setSaveState('Error al guardar');
    console.error('ASTOR local save',error);
    throw error;
  }
}
async function persistActive(){return persistRecordLocal(activeRecord());}
function scheduleSave(){
  const record=activeRecord();if(!record)return;
  clearTimeout(state.savingTimers.get(record.id));
  state.savingTimers.set(record.id,setTimeout(()=>persistRecordLocal(record).catch(()=>{}),350));
}
async function flushPending(){
  const items=state.records.filter(r=>state.savingTimers.has(r.id));
  await Promise.all(items.map(persistRecordLocal));
}
async function selectRecord(id){
  await flushPending();
  if(!state.records.some(r=>r.id===id))return;
  state.activeId=id;loadActiveIntoUi();renderAll();
}
async function newClinicalRecord(){
  await flushPending();
  const record=createRecord();
  state.records.unshift(record);state.activeId=record.id;
  await persistRecordLocal(record);loadActiveIntoUi();renderAll();
  return record;
}

function bindNavigation() {
  document.querySelectorAll('.nav-item').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
      document.querySelectorAll('.view').forEach(view => view.classList.remove('active-view'));
      button.classList.add('active');
      document.getElementById(button.dataset.section).classList.add('active-view');
    });
  });
}

function renderPatients() {
  const query = els.search.value.trim().toLowerCase();
  const rows = state.records
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter(record => {
      const text = [
        record.code,
        record.fields.fullName,
        record.fields.documentId,
        record.fields.phone,
        record.fields.city
      ].join(' ').toLowerCase();
      return text.includes(query);
    });

  els.table.innerHTML = rows.map(record => {
    const selected = record.id === state.activeId ? ' class="selected"' : '';
    const date = new Date(record.createdAt).toLocaleDateString('es-CL');
    const shipping = record.fields.carrier || 'Sin definir';
    return `
      <tr data-id="${record.id}"${selected}>
        <td>${escapeHtml(record.code)}</td>
        <td>${escapeHtml(record.fields.fullName || 'Sin nombre')}</td>
        <td>${escapeHtml(record.fields.city || 'Sin ciudad')}</td>
        <td>${statusBadge(record.fields.orderStatus || 'Ingreso')}</td>
        <td>${escapeHtml(shipping)}</td>
        <td>${date}</td>
      </tr>
    `;
  }).join('');

  els.table.querySelectorAll('tr').forEach(row => {
    row.addEventListener('click', () => selectRecord(row.dataset.id));
  });
}

function statusBadge(status) {
  const ok = ['Despachada', 'Entregada', 'Validado'].includes(status);
  const warn = ['Pendiente', 'Ingreso', 'En revision'].includes(status);
  const cls = ok ? ' ok' : warn ? ' warn' : '';
  return `<span class="badge${cls}">${escapeHtml(status)}</span>`;
}

function bindForm() {
  const operational = new Set(['leadSource','leadFollowUpDate','leadLastContactDate','leadOwner','commercialClosed','leadNotes','shippingDate','trackingCode','trackingUrl','deliveryDate','deliveryConfirmed','carrier','address','commune','region','country','internalNotes','labPriority','receptionLabNotes','receptionResponsible','receptionFinalConfirmation','labQualityApproved','labQualityReviewer','labTechnician']);
  const payment = new Set(['paymentStatus','paymentAmount','paymentDate','paymentValidator','paymentReference','paymentConfirmed','paymentMethod']);
  document.querySelectorAll('input[name], select[name], textarea[name]').forEach(input => {
    const eventName = input.type === 'checkbox' || input.tagName === 'SELECT' ? 'change' : 'input';
    input.addEventListener(eventName, () => {
      const record = activeRecord();if(!record)return;
      const name=input.name,isCheck=input.type==='checkbox',map=isCheck?record.checks:record.fields;
      const prior=map[name],value=isCheck?input.checked:input.value;
      if(input.readOnly||name==='orderStatus')return;
      if(ASTOR_FLOW.released(record)&&!operational.has(name)&&!(name==='paymentStatus'&&value==='Reembolsado')){
        if(isCheck)input.checked=Boolean(prior);else input.value=prior||'';
        alert('La orden ya fue liberada. Los datos de aprobación y pago quedan bloqueados; solicita revisión del responsable.');return;
      }
      map[name]=value;
      if(prior!==value&&!isCheck&&(ASTOR_MEASURE.fields.includes(name)||name==='clinicalReviewer')){
        ASTOR_MEASURE.invalidate(record);updateMeasurementReview(record);
        const confirmed=document.querySelector('[name="receptionFinalConfirmation"]');if(confirmed)confirmed.checked=false;
        const approved=document.querySelector('[name="fabricationProposalApproved"]');if(approved)approved.checked=false;
      }
      if(payment.has(name)&&name!=='paymentStatus'&&record.fields.paymentStatus==='Validado'){
        record.fields.paymentStatus='Pendiente';record.checks.paymentConfirmed=false;
        document.querySelector('[name="paymentStatus"]').value='Pendiente';
        document.querySelector('[name="paymentConfirmed"]').checked=false;
      }
      if(name==='paymentStatus'&&value==='Validado'&&(!ASTOR_FLOW.payment(record).ready||!ASTOR_FLOW.review(record).ready)){
        map[name]=prior||'Pendiente';input.value=map[name];
        alert('Primero completa la aprobación clínica y la conciliación del pago (monto, fecha, responsable, referencia y confirmación).');return;
      }
      if(!operational.has(name)&&!payment.has(name)&&name!=='fabricationProposalApproved'&&record.checks.fabricationProposalApproved){
        record.checks.fabricationProposalApproved=false;
        const approved=document.querySelector('[name="fabricationProposalApproved"]');if(approved)approved.checked=false;
      }
      if(name==='clinicalDisposition'&&value==='Derivar presencial')record.fields.orderStatus='Derivar presencial';
      if(name==='carePath'&&prior!==value){
        record.checks.remoteAssessmentConfirmed=false;record.fields.clinicalDisposition='';
        document.querySelector('[name="remoteAssessmentConfirmed"]').checked=false;
        document.querySelector('[name="clinicalDisposition"]').value='';
        if(record.fields.paymentStatus==='Validado'){
          record.fields.paymentStatus='Pendiente';record.checks.paymentConfirmed=false;
          document.querySelector('[name="paymentStatus"]').value='Pendiente';
          document.querySelector('[name="paymentConfirmed"]').checked=false;
        }
      }
      if(name==='carrier'){const display=document.querySelector('[name="dispatchCarrierDisplay"]');if(display)display.value=value;}
      updateHeader(record);renderSummary();scheduleSave();
    });
  });
}

function loadActiveIntoUi() {
  const record = activeRecord();
  if(photoMeasure.caseId!==record?.id){resetPhotoMeasure(record?.id);closeSoleCamera();}
  updateMeasurementReview(record);
  document.querySelectorAll('input[name], select[name], textarea[name]').forEach(input => {
    if (!record) {
      if (input.type === 'checkbox') input.checked = false;
      else input.value = '';
      return;
    }
    if (input.type === 'checkbox') input.checked = Boolean(record.checks[input.name]);
    else input.value = input.name==='dispatchCarrierDisplay' ? (record.fields.carrier||'') : input.name==='carePath'?ASTOR_FLOW.pathway(record):(record.fields[input.name] || '');

  });

  document.querySelectorAll('input[type=file]').forEach(input=>input.value='');
  updateHeader(record);
  renderMediaPreviews();
  renderSummary();
}

function updateHeader(record) {
  const name=record?.fields.fullName||'Sin paciente seleccionado';
  const code=`Codigo: ${record?.code||'nuevo'}`;
  if(els.activeTitle.textContent!==name)els.activeTitle.textContent=name;
  if(els.recordCode.textContent!==code)els.recordCode.textContent=code;
}

function renderSummary() {
  const record = activeRecord();
  if (!record) return;
  const photoCount = footViews.filter(([key]) => record.files[key]).length;
  const hasMeasure = Boolean(
    record.fields.leftLengthCm ||
    record.fields.rightLengthCm ||
    record.fields.leftMttWidthCm ||
    record.fields.rightMttWidthCm
  );
  const qualityChecks = [
    'qcPhotosSharp',
    'qcFullFoot',
    'qcReferenceVisible',
    'qcCameraParallel',
    'qcBothFeet',
    'qcGaitReady'
  ];
  const completedQuality = qualityChecks.filter(key => record.checks[key]).length;
  const carePath=ASTOR_FLOW.pathway(record);
  document.querySelector('#summaryPrescription').textContent = record.files.prescription ? 'Cargada' : carePath==='remote-eval'?'Sin orden · evaluación':'Pendiente';
  document.querySelector('#prescriptionRequirement').textContent=carePath==='remote-eval'?'Opcional en evaluación funcional sin orden previa.':'Adjunta una fotografía o PDF legible de la indicación médica.';
  document.querySelector('#remoteAssessmentBox').hidden=carePath!=='remote-eval';
  document.querySelector('#summaryPhotos').textContent = `${photoCount} / ${footViews.length}`;
  if (els.summaryMeasure) els.summaryMeasure.textContent = ASTOR_MEASURE.isVerified(record) ? 'Verificadas (piloto local)' : hasMeasure ? 'Anotadas · por verificar' : 'Pendiente';
  document.querySelector('#summaryVideo').textContent = record.files.gaitVideo ? 'Cargado' : 'Pendiente';
  document.querySelector('#summaryPayment').textContent = record.fields.paymentStatus || 'Pendiente';
  document.querySelector('#summaryShipping').textContent = record.fields.trackingCode || record.fields.carrier || 'Pendiente';
  if (els.remoteReadiness) {
    const capture=ASTOR_FLOW.capture(record),ready=capture.ready;
    els.remoteReadiness.textContent = ready ? 'Listo para revisión' : `${capture.percent}% antecedentes completos`;
    els.remoteReadiness.classList.toggle('ok', ready);
    els.remoteReadiness.classList.toggle('warn', !ready);
  }
  renderProDashboard();
  renderCaseHistory();
}

function buildFootCards() {
  els.footGrid.innerHTML = '';
  footViews.forEach(([key, foot, view]) => {
    const fragment = els.footTemplate.content.cloneNode(true);
    const card = fragment.querySelector('.upload-card');
    const input = fragment.querySelector('input');
    card.dataset.fileKey = key;
    fragment.querySelector('h4').textContent = foot;
    fragment.querySelector('span').textContent = view;
    input.addEventListener('change', event => handleFile(key, event.target.files[0]));
    els.footGrid.append(fragment);
  });
}

async function handleFile(key, file) {
  if(window.ASTOR_DEMO_ONLY)return;
  const record = activeRecord();
  if (!record || !file) return;
  if(ASTOR_FLOW.released(record)){alert('La orden fue liberada; solicita revisión antes de cambiar archivos.');return;}
  if(file.size<=0||file.size>50*1024*1024){alert('Archivo vacío o superior a 50 MB.');return;}
  const allowed=key==='gaitVideo'?/^video\//:['prescription','paymentProof','imagingReport','imagingImage'].includes(key)?/^(image\/|application\/pdf$)/:/^image\//;
  if(!allowed.test(file.type)){alert('Tipo de archivo no permitido para este campo.');return;}
  if(key==='paymentProof'){record.fields.paymentStatus='Comprobante recibido';record.checks.paymentConfirmed=false;}
  else {record.checks.fabricationProposalApproved=false;const approved=document.querySelector('[name="fabricationProposalApproved"]');if(approved)approved.checked=false;}
  if(/^(left|right)(Dorsal|Plantar|Medial|Lateral|Posterior)$/.test(key)){ASTOR_MEASURE.invalidate(record);const side=key.startsWith('left')?'left':'right';if(record.measurementEstimates)delete record.measurementEstimates[side];updateMeasurementReview(record);if(photoMeasure.caseId===record.id)resetPhotoMeasure(record.id);}
  record.files[key] = {
    name: file.name,
    type: file.type,
    size: file.size,
    updatedAt: new Date().toISOString(),
    blob: file
  };
  await persistRecordLocal(record);
  if(activeRecord()?.id===record.id){renderMediaPreviews();const payment=document.querySelector('[name="paymentStatus"]');if(payment)payment.value=record.fields.paymentStatus||'Pendiente';const confirmed=document.querySelector('[name="paymentConfirmed"]');if(confirmed)confirmed.checked=!!record.checks.paymentConfirmed;}
}

function renderMediaPreviews() {
  const record = activeRecord();
  renderPreview(els.prescriptionPreview, record?.files.prescription);
  renderPreview(els.paymentProofPreview, record?.files.paymentProof);
  renderVideo(els.gaitVideoPreview, record?.files.gaitVideo);
  document.querySelectorAll('.upload-card[data-file-key]').forEach(card => {
    const key = card.dataset.fileKey;
    renderPreview(card.querySelector('.preview-zone'), record?.files[key]);
  });
}

function renderPreview(container, fileRecord) {
  cleanupObjectUrl(container);
  if (!fileRecord) {
    container.textContent = 'Sin archivo';
    return;
  }
  if (fileRecord.type?.startsWith('image/') && fileRecord.blob instanceof Blob) {
    const url = URL.createObjectURL(fileRecord.blob);
    container.dataset.url = url;
    container.innerHTML = `<img alt="${escapeHtml(fileRecord.name)}" src="${url}">`;
    return;
  }
  container.innerHTML = `<div class="file-pill">${escapeHtml(fileRecord.name)}</div>`;
}

function renderVideo(container, fileRecord) {
  cleanupObjectUrl(container);
  if (!fileRecord) {
    container.textContent = 'Sin video';
    return;
  }
  if(!(fileRecord.blob instanceof Blob)){container.textContent='Archivo no disponible localmente';return;}
  const url = URL.createObjectURL(fileRecord.blob);
  container.dataset.url = url;
  container.innerHTML = `<video controls playsinline src="${url}"></video>`;
}

function cleanupObjectUrl(container) {
  if (container.dataset.url) {
    URL.revokeObjectURL(container.dataset.url);
    delete container.dataset.url;
  }
}

function bindFiles() {
  els.prescriptionInput.addEventListener('change', event => handleFile('prescription', event.target.files[0]));
  for(const [key,id] of [['imagingReport','imagingReportInput'],['imagingImage','imagingImageInput']]){
    document.getElementById(id)?.addEventListener('change',event=>handleFile(key,event.target.files[0]));
  }
  els.gaitVideoInput.addEventListener('change', event => handleFile('gaitVideo', event.target.files[0]));
  els.paymentProofInput.addEventListener('change', event => handleFile('paymentProof', event.target.files[0]));
}

function renderAll() {
  renderPatients();
  renderSummary();
  renderOrdersBoard();
  window.dispatchEvent(new CustomEvent("astor:records"));
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function exportActiveRecord() {
  const record = activeRecord();
  if (!record) return;
  const clean = {
    ...record,
    files: Object.fromEntries(Object.entries(record.files).map(([key, file]) => [key, {
      name: file.name,
      type: file.type,
      size: file.size,
      updatedAt: file.updatedAt
    }]))
  };
  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${record.code}-ficha-plantillas.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function getCaseReadiness(record = activeRecord()) {
  return ASTOR_FLOW.capture(record);
}

function getOrderStage(record) {
  const stage=ASTOR_FLOW.commercialStage(record);
  if(['Despachada','Entregada'].includes(stage))return 'despacho';
  if(stage==='Fabricación')return 'fabricacion';
  if(stage==='Cotización / pago')return 'pago';
  if(['Sin contacto','Antecedentes','Derivar presencial','No concretado'].includes(stage))return 'faltantes';
  return 'revision';
}
function getNextAction(record){return ASTOR_FLOW.nextAction(record);}

function renderOrdersBoard() {
  const board = document.querySelector('#ordersBoard');
  if (!board) return;

  const rows = state.records
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter(record => state.orderFilter === 'todos' || getOrderStage(record) === state.orderFilter);

  const opsNew = document.querySelector('#opsNew');
  const opsMissing = document.querySelector('#opsMissing');
  const opsPaid = document.querySelector('#opsPaid');
  const opsShip = document.querySelector('#opsShip');
  if (opsNew) opsNew.textContent = state.records.filter(record => (record.fields.orderStatus || 'Ingreso') === 'Ingreso').length;
  if (opsMissing) opsMissing.textContent = state.records.filter(record => !getCaseReadiness(record).ready).length;
  if (opsPaid) opsPaid.textContent = state.records.filter(record => ASTOR_FLOW.payment(record).ready).length;
  if (opsShip) opsShip.textContent = state.records.filter(record => record.fields.orderStatus === 'Lista para despacho').length;

  if (!rows.length) {
    board.innerHTML = '<p class="empty-board">No hay pedidos para este filtro.</p>';
    return;
  }

  board.innerHTML = rows.map(record => {
    const readiness = getCaseReadiness(record);
    const stage = getOrderStage(record);
    const date = new Date(record.createdAt).toLocaleDateString('es-CL');
    const payment = record.fields.paymentStatus || 'Pendiente';
    const status = record.fields.orderStatus || 'Ingreso';
    const patient = record.fields.fullName || 'Sin nombre';
    const city = record.fields.city || 'Sin ciudad';
    return `
      <article class="order-card ${stage}" data-order-id="${record.id}">
        <div class="order-card-head">
          <div>
            <strong>${escapeHtml(record.code)}</strong>
            <h4>${escapeHtml(patient)}</h4>
            <p>${escapeHtml(city)} - ${date}</p>
          </div>
          <span class="order-score">${readiness.percent}%</span>
        </div>
        <div class="order-badges">
          <span>${escapeHtml(status)}</span>
          <span>${escapeHtml(payment)}</span>
          <span>${escapeHtml(stage)}</span>
        </div>
        <p class="next-action">${escapeHtml(getNextAction(record))}</p>
        <div class="order-progress"><span style="width:${readiness.percent}%"></span></div>
        <button class="ghost-btn open-order-btn" type="button" data-open-order="${record.id}">Abrir caso</button>
      </article>
    `;
  }).join('');

  board.querySelectorAll('[data-open-order]').forEach(button => {
    button.addEventListener('click', async () => {
      await selectRecord(button.dataset.openOrder);
      document.querySelector('.nav-item[data-section="ficha"]')?.click();
    });
  });
}

function addHistoryEvent(title, detail = '') {
  const record = activeRecord();
  if (!record) return;
  record.history = record.history || [];
  record.history.unshift({
    title,
    detail,
    at: new Date().toISOString()
  });
  record.history = record.history.slice(0, 20);
  renderCaseHistory();
  scheduleSave();
}

function renderCaseHistory() {
  const container = document.querySelector('#caseHistory');
  if (!container) return;
  const record = activeRecord();
  const history = record?.history || [];
  if (!history.length) {
    container.innerHTML = '<p>No hay eventos registrados todavia.</p>';
    return;
  }
  container.innerHTML = history.map(item => {
    const date = new Date(item.at).toLocaleString('es-CL');
    return `
      <article>
        <strong>${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(date)}</span>
        ${item.detail ? `<p>${escapeHtml(item.detail)}</p>` : ''}
      </article>
    `;
  }).join('');
}

function renderProDashboard() {
  const quality = getCaseReadiness();
  const score = document.querySelector('#proQualityScore');
  const scan = document.querySelector('.pro-scan');
  if (score) score.textContent = `${quality.percent}%`;
  if (scan) {
    scan.style.background = `conic-gradient(var(--tech-mint) ${quality.percent * 3.6}deg, rgba(255,255,255,.12) 0deg), rgba(255,255,255,.08)`;
  }
  const kpiPatients = document.querySelector('#kpiPatients');
  const kpiReady = document.querySelector('#kpiReady');
  const kpiProduction = document.querySelector('#kpiProduction');
  if (kpiPatients) kpiPatients.textContent = state.records.length;
  if (kpiReady) {
    kpiReady.textContent = state.records.filter(record => getCaseReadiness(record).ready).length;
  }
  if (kpiProduction) {
    kpiProduction.textContent = state.records.filter(record => ['En fabricacion', 'Lista para despacho', 'Despachada'].includes(record.fields.orderStatus)).length;
  }
}

function validateActiveRecord() {
  const result = getCaseReadiness();
  const message = result.ready
    ? 'Antecedentes completos; falta aprobación profesional, conciliación y recepción antes de fabricar.'
    : `Faltantes para dejar la ficha lista:\n- ${result.missing.join('\n- ')}`;
  alert(message);
  addHistoryEvent(result.ready ? 'Ficha validada' : 'Validacion con faltantes', result.ready ? 'Caso listo para revision tecnica.' : result.missing.join(', '));
}

function buildPatientRequestMessage(record = activeRecord()) {
  if (!record) return '';
  const result = getCaseReadiness(record);
  const name = record.fields.fullName || 'paciente';
  const missing = result.missing.length ? result.missing.join(', ') : 'no hay faltantes';
  return [
    `Hola ${name}, somos Astor Biomecanica.`,
    'Estamos revisando tu solicitud de plantillas ortopedicas a distancia.',
    `Para completar la evaluacion necesitamos: ${missing}.`,
    'Idealmente enviar fotos con buena luz, pie completo visible, regla o tarjeta de referencia, ambos pies y video caminando si hay dolor al caminar.',
    'Gracias.'
  ].join('\n');
}

function buildPaymentMessage(record = activeRecord()) {
  if (!record || !ASTOR_FLOW.review(record).ready || !(Number(record.fields.paymentAmount)>0)) return '';
  const name = record.fields.fullName || 'paciente';
  const amount = record.fields.paymentAmount ? `$${Number(record.fields.paymentAmount).toLocaleString('es-CL')}` : 'monto pendiente de confirmar';
  const method = record.fields.paymentMethod || 'Transferencia';
  return [
    `Hola ${name}, somos Astor Biomecanica.`,
    `Tu solicitud de plantillas ortopedicas a distancia esta registrada con el codigo ${record.code}.`,
    `Medio de pago: ${method}.`,
    `Monto: ${amount}.`,
    'Cuando realices el pago, envia el comprobante para validar la orden y pasar a fabricacion.',
    'Gracias.'
  ].join('\n');
}

async function copyTextToClipboard(text) {
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
}

async function copyWhatsAppMessage() {
  const text = buildPatientRequestMessage();
  await copyTextToClipboard(text);
  addHistoryEvent('Mensaje copiado', 'Solicitud de antecedentes/fotos enviada a portapapeles.');
  alert('Mensaje copiado para WhatsApp o correo.');
}

async function copyPaymentMessage() {
  const text = buildPaymentMessage();
  if(!text){alert('Primero completa aprobación clínica y monto de cotización.');return;}
  await copyTextToClipboard(text);
  addHistoryEvent('Mensaje de pago copiado', 'Solicitud de pago enviada a portapapeles.');
  alert('Mensaje de pago copiado.');
}

function exportDatabase() {
  const clean = state.records.map(record => ({
    ...record,
    files: Object.fromEntries(Object.entries(record.files || {}).map(([key, file]) => [key, {
      name: file.name,
      type: file.type,
      size: file.size,
      updatedAt: file.updatedAt
    }]))
  }));
  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `base-plantillas-astor-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function printManufacturingOrder() {
  const record = activeRecord();
  if(!record||!ASTOR_FLOW.released(record)||!ASTOR_FLOW.release(record).ready){alert('Solo se imprime una orden final liberada con pago y aprobación vigentes.');return;}

  const esc = escapeHtml;
  const date = new Date().toLocaleDateString('es-CL');
  const f = record.fields || {};

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Orden ${esc(record.code)}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:Arial,sans-serif;color:#17384c;margin:28px 34px;line-height:1.5;font-size:14px}
  header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #00a6a6;padding-bottom:14px;margin-bottom:20px}
  h1{font-size:20px;margin:0 0 2px;color:#11384f}
  h2{font-size:15px;color:#11384f;border-bottom:1px solid #cbd9e2;padding-bottom:6px;margin:20px 0 10px}
  .code{font-size:22px;font-weight:800;color:#007a9c;letter-spacing:.5px}
  table{width:100%;border-collapse:collapse;margin-bottom:16px}
  td{padding:7px 8px;border-bottom:1px solid #dbe5eb;vertical-align:top}
  td:first-child{color:#607b8e;width:38%;font-weight:600}
  .badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#e7f7f1;color:#146b50}
  .note{background:#f5f9fb;border-left:3px solid #00a6a6;padding:10px 14px;border-radius:0 8px 8px 0;font-size:13px;color:#2a4d60}
  footer{margin-top:28px;border-top:1px solid #cbd9e2;padding-top:10px;font-size:11px;color:#8099a6;display:flex;justify-content:space-between}
  @media print{body{margin:12mm 14mm}.no-print{display:none}}
</style>
</head>
<body>
<header>
  <div>
    <img src="${esc(new URL('assets/lbm-logo.jpg',document.baseURI).href)}" alt="Laboratorio de Biomecánica de la Marcha (LBM)" style="display:block;width:165px;max-width:100%;height:auto;margin:0 0 7px;object-fit:contain">
    <h1>Orden de Fabricación</h1>
    <p style="margin:0;font-size:13px;color:#607b8e">ASTOR Remote Clinic · Plantillas Ortopédicas</p>
  </div>
  <div style="text-align:right">
    <div class="code">${esc(record.code)}</div>
    <div style="font-size:12px;color:#607b8e;margin-top:4px">${date}</div>
  </div>
</header>

<h2>Datos del paciente</h2>
<table>
  <tr><td>Nombre</td><td>${esc(f.fullName || '—')}</td></tr>
  <tr><td>Teléfono / WhatsApp</td><td>${esc(f.phone || '—')}</td></tr>
  <tr><td>Ciudad / despacho</td><td>${esc(f.city || '—')}</td></tr>
  <tr><td>Diagnóstico</td><td>${esc(f.diagnosis || f.mainPainArea || '—')}</td></tr>
</table>

<h2>Medidas verificadas en piloto local</h2>
<p>Responsable: ${esc(record.measurementReview.reviewer)} · revisión ${esc(record.measurementReview.at)}. No constituye autorización del servidor.</p>
<table>
  <tr><td>Largo pie izquierdo</td><td>${esc(f.leftLengthCm || '—')} cm</td></tr>
  <tr><td>Largo pie derecho</td><td>${esc(f.rightLengthCm || '—')} cm</td></tr>
  <tr><td>Ancho MTT izquierdo</td><td>${esc(f.leftMttWidthCm || '—')} cm</td></tr>
  <tr><td>Ancho MTT derecho</td><td>${esc(f.rightMttWidthCm || '—')} cm</td></tr>
  <tr><td>Ancho talón izquierdo</td><td>${esc(f.leftHeelWidthCm || '—')} cm</td></tr>
  <tr><td>Ancho talón derecho</td><td>${esc(f.rightHeelWidthCm || '—')} cm</td></tr>
  <tr><td>Talla calzado izquierdo</td><td>${esc(f.leftShoeSize || '—')}</td></tr>
  <tr><td>Talla calzado derecho</td><td>${esc(f.rightShoeSize || '—')}</td></tr>
</table>

<h2>Especificaciones de fabricación</h2>
<table>
  <tr><td>Tipo de órtesis / plantilla</td><td>${esc(f.insoleType || 'Por definir')}</td></tr>
  <tr><td>Material base</td><td>${esc(f.baseMaterial || 'Por definir')}</td></tr>
  <tr><td>Cobertura superior</td><td>${esc(f.topCover || 'Por definir')}</td></tr>
  <tr><td>Correcciones / modificaciones</td><td>${esc(f.corrections || f.technicalNotes || 'Ver notas')}</td></tr>
  <tr><td>Indicacióm médica</td><td>${esc(f.medicalIndication || '—')}</td></tr>
</table>

<h2>Estado y despacho</h2>
<table>
  <tr><td>Estado de la orden</td><td><span class="badge">${esc(f.orderStatus || 'Ingreso')}</span></td></tr>
  <tr><td>Pago</td><td>${esc(f.paymentStatus || 'Pendiente')}</td></tr>
  <tr><td>Fecha de fabricación</td><td>${esc(f.manufacturingDate || '—')}</td></tr>
  <tr><td>Fecha de despacho</td><td>${esc(f.shippingDate || '—')}</td></tr>
  <tr><td>Transportista</td><td>${esc(f.carrier || '—')}</td></tr>
  <tr><td>Código de seguimiento</td><td>${esc(f.trackingCode || f.trackingUrl || '—')}</td></tr>
</table>

${f.technicalReviewNotes ? `<h2>Revisión técnica</h2><div class="note">${esc(f.technicalReviewNotes)}</div>` : ''}
${f.internalNotes ? `<h2>Notas internas</h2><div class="note">${esc(f.internalNotes)}</div>` : ''}

<footer>
  <span>ASTOR Remote Clinic · ${date}</span>
  <span>Código: ${esc(record.code)} · Autorización pendiente de profesional responsable</span>
</footer>

<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),400))<\/script>
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) { alert('Permite ventanas emergentes para imprimir la orden.'); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
  addHistoryEvent('Orden de fabricación impresa', `Código ${record.code}`);
}

async function importDatabase() {
  if(window.ASTOR_DEMO_ONLY)return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = JSON.parse(text);
      if (!Array.isArray(imported)) throw new Error('El archivo no es una lista de casos.');

      const valid = imported.filter(item => item?.id && item?.code && item.fields && item.checks);
      if (!valid.length) throw new Error('No se encontraron casos válidos en el archivo.');

      const confirmMsg = `Se importarán ${valid.length} caso(s).\n\nLos casos existentes con el mismo ID serán sobreescritos.\n¿Continuar?`;
      if (!confirm(confirmMsg)) return;

      await flushPending();
      for (const record of valid) {
        record.files = record.files || {};
        // Los blobs no se guardan en JSON — se dejan vacíos
        for (const key of Object.keys(record.files)) {
          if (record.files[key]) delete record.files[key].blob;
        }
        ASTOR_MEASURE.invalidate(record);delete record.measurementEstimates;record.checks.fabricationProposalApproved=false;record.checks.paymentConfirmed=false;record.fields.paymentStatus='Pendiente';record.fields.orderStatus='Información faltante';delete record.fields.sentToProductionAt;delete record.fields.productionReleasedAt;delete record.fields.labStage;
        await saveRecord(record);
      }

      state.records = await getAllRecords();
      resetPhotoMeasure(activeRecord()?.id);closeSoleCamera();loadActiveIntoUi();
      renderAll();
      addHistoryEvent('Base importada', `${valid.length} caso(s) restaurados desde ${file.name}.`);
      alert(`✓ ${valid.length} caso(s) importados correctamente.\n\nNota: los archivos adjuntos (fotos, videos, recetas) no se restauran desde el JSON — solo los datos del formulario.`);
    } catch (err) {
      alert(`Error al importar: ${err.message}`);
    }
  });
  input.click();
}

function buildShippingMessage(record = activeRecord()) {
  if (!record) return '';
  const name = record.fields.fullName || 'paciente';
  const tracking = record.fields.trackingCode || record.fields.trackingUrl || null;
  const carrier = record.fields.carrier || 'el servicio de envío';
  const date = record.fields.shippingDate
    ? new Date(record.fields.shippingDate + 'T12:00:00').toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })
    : 'en los próximos días';
  return [
    `Hola ${name}, somos Astor Biomecánica.`,
    `¡Tu plantilla ortopédica ya fue despachada!`,
    `Tu número de orden es ${record.code}.`,
    `Enviamos a través de ${carrier}, despacho estimado: ${date}.`,
    tracking ? `Código de seguimiento: ${tracking}` : '',
    `Ante cualquier consulta estamos a tu disposición.`,
    `¡Que te mejore mucho!`
  ].filter(Boolean).join('\n');
}

function buildPostDeliveryMessage(record = activeRecord()) {
  if (!record) return '';
  const name = record.fields.fullName || 'paciente';
  return [
    `Hola ${name}, somos Astor Biomecánica.`,
    `Esperamos que hayas recibido tu plantilla ortopédica en perfectas condiciones.`,
    `Para un mejor resultado, recuerda:`,
    `· Úsala de forma progresiva los primeros días.`,
    `· Cualquier molestia inusual nos la cuentas para ajustar.`,
    `· Recomendamos control a las 4 semanas.`,
    `¿Pudiste recibirla bien? Nos avisas para cerrar tu caso.`,
    `¡Gracias por confiar en Astor Biomecánica!`
  ].join('\n');
}

async function createDemoRecord() {
  if (!confirm('Se creará un caso de ejemplo con datos ficticios para explorar la app.\n¿Continuar?')) return;

  const now = new Date();
  const demo = {
    demo: true,
    id: crypto.randomUUID(),
    code: `DEMO-${String(now.getTime()).slice(-5)}`,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    history: [
      { title: 'Caso creado', detail: 'Caso de demostración generado automáticamente.', at: now.toISOString() }
    ],
    checks: {
      consentRemoteEvaluation: true,
      consentHealthData: true,
      consentPhotosVideos: true,
      consentCommunication: true,
      consentTerms: true,
      qcPhotosSharp: true,
      qcFullFoot: true,
      qcReferenceVisible: true,
      qcCameraParallel: true,
      qcBothFeet: true,
      qcGaitReady: true,
    },
    files: {},
    fields: {
      carePath: 'remote-eval',
      fullName: 'CASO FICTICIO ASTOR',
      documentId: 'DEMO',
      phone: 'DEMO',
      email: 'demo@example.invalid',
      city: 'Santiago',
      occupation: 'Profesora',
      weightKg: '72',
      heightCm: '163',
      bmiValue: '27.1',
      bmiClassification: 'Sobrepeso',
      diagnosis: 'Fascitis plantar bilateral con pie plano flexible grado II',
      mainPainArea: 'Talón y arco plantar bilateral',
      painScale: '6',
      activityLevel: 'Moderado',
      footwearType: 'Zapatos cerrados con taco bajo',
      functionalGoal: 'Reducir dolor al caminar más de 30 minutos',
      medicalIndication: 'Plantilla ortopédica con soporte de arco y descarga de talón',
      evaluationNotes: 'Paciente con sobrepeso, trabajo de pie 6h/día. Dolor matutino fuerte al levantarse.',
      consentDate: now.toISOString().slice(0, 10),
      leftLengthCm: '24.5',
      rightLengthCm: '24.3',
      leftMttWidthCm: '9.2',
      rightMttWidthCm: '9.1',
      leftHeelWidthCm: '6.8',
      rightHeelWidthCm: '6.7',
      leftShoeSize: '38',
      rightShoeSize: '38',
      leftArch: 'Plano',
      rightArch: 'Plano',
      insoleType: 'Plantilla de soporte total con cuña de pronación',
      baseMaterial: 'EVA 45° + capa de memoria',
      topCover: 'Poron 3mm',
      corrections: 'Cuña varo 4° bilateral, alza de talón 6mm, descarga metatarsal',
      medicalIndication: 'Soporte plantar completo con control de pronación',
      paymentMethod: 'Transferencia bancaria',
      paymentAmount: '65000',
      paymentStatus: 'Pendiente',
      orderStatus: 'Ingreso',
      manufacturingDate: new Date(now.getTime() + 3 * 86400000).toISOString().slice(0, 10),
    }
  };

  await flushPending();
  state.records.unshift(demo);
  await saveRecord(demo);
  state.activeId = demo.id;
  loadActiveIntoUi();
  renderAll();
  addHistoryEvent('Caso de ejemplo cargado', 'Caso ficticio · DEMO · datos ficticios para exploración.');
  alert(`✓ Caso de ejemplo creado: ${demo.code}\n\nExplora las secciones del menú lateral para ver todas las funciones.\nLos datos son ficticios — puedes eliminarlo cuando termines.`);
}

function bindProEnhancements() {
  document.querySelectorAll('[data-goto]').forEach(button => {
    button.addEventListener('click', () => {
      const section = button.dataset.goto;
      document.querySelector(`.nav-item[data-section="${section}"]`)?.click();
    });
  });
  document.querySelector('#validateReadyBtn')?.addEventListener('click', validateActiveRecord);
  document.querySelector('#validateReadyBtnAlt')?.addEventListener('click', validateActiveRecord);
  document.querySelector('#copyWhatsAppBtn')?.addEventListener('click', copyWhatsAppMessage);
  document.querySelector('#copyOrderMsgBtn')?.addEventListener('click', copyWhatsAppMessage);
  document.querySelector('#copyPaymentMsgBtn')?.addEventListener('click', copyPaymentMessage);
  document.querySelector('#exportDatabaseBtn')?.addEventListener('click', exportDatabase);
  document.querySelector('#importDatabaseBtn')?.addEventListener('click', importDatabase);
  document.querySelector('#printOrderBtn')?.addEventListener('click', printManufacturingOrder);
  document.querySelector('#markDispatchBtn')?.addEventListener('click', async()=>{
    const r=activeRecord();if(!r||r.fields.orderStatus!=='Lista para despacho'||!ASTOR_FLOW.dispatch(r)){alert('Falta una orden aprobada y liberada, calidad, fecha y transportista/código de seguimiento.');return;}
    r.fields.orderStatus='Despachada';r.fields.dispatchRecordedAt=new Date().toISOString();
    addHistoryEvent('Despacho registrado','Seguimiento '+r.fields.trackingCode);await persistActive();document.querySelector('[name="orderStatus"]').value='Despachada';
  });
  document.querySelector('#markDeliveryBtn')?.addEventListener('click', async()=>{
    const r=activeRecord();if(!r||!ASTOR_FLOW.deliver(r)){alert('Primero registra despacho, fecha de entrega y confirmación del receptor.');return;}
    r.fields.orderStatus='Entregada';r.fields.labStage='Entregada';r.fields.labCompletedAt=new Date().toISOString();
    addHistoryEvent('Entrega confirmada','Programar control de adaptación');await persistActive();document.querySelector('[name="orderStatus"]').value='Entregada';
  });
  document.querySelector('#copyShippingMsgBtn')?.addEventListener('click', async () => {
    const text = buildShippingMessage();
    if (!text) { alert('Primero selecciona un caso.'); return; }
    await copyTextToClipboard(text);
    addHistoryEvent('Mensaje de despacho copiado', 'Confirmación de envío al portapapeles.');
    alert('Mensaje de despacho copiado.');
  });
  document.querySelector('#copyPostDeliveryMsgBtn')?.addEventListener('click', async () => {
    const text = buildPostDeliveryMessage();
    if (!text) { alert('Primero selecciona un caso.'); return; }
    await copyTextToClipboard(text);
    addHistoryEvent('Mensaje post-entrega copiado', 'Seguimiento post-entrega al portapapeles.');
    alert('Mensaje post-entrega copiado.');
  });
  document.querySelector('#addReviewNoteBtn')?.addEventListener('click', () => {
    const detail = prompt('Nota tecnica para este caso:');
    if (detail) addHistoryEvent('Nota tecnica', detail);
  });
  document.querySelectorAll('[data-order-filter]').forEach(button => {
    button.addEventListener('click', () => {
      state.orderFilter = button.dataset.orderFilter;
      document.querySelectorAll('[data-order-filter]').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      renderOrdersBoard();
    });
  });
}

function updateMeasurementReview(record) {
  const status=document.querySelector('#measureVerifiedStatus'),summary=document.querySelector('#measureEstimateSummary');
  if(!status||!summary)return;
  const ok=ASTOR_MEASURE.isVerified(record);
  status.textContent=ok?'Verificadas por '+record.measurementReview.reviewer+' · piloto local.':'Pendientes de verificación profesional.';
  const entries=Object.entries(record?.measurementEstimates||{}).flatMap(([side,byWidth])=>Object.entries(byWidth).map(([kind,e])=> (side==='left'?'Izquierdo':'Derecho')+' · '+(kind==='heel'?'talón':'antepié')+': '+e.lengthCm.toFixed(1)+' × '+e.widthCm.toFixed(1)+' cm (estimado, '+e.source+')'));
  summary.textContent=entries.length?entries.join(' | '):'Sin estimaciones fotográficas.';
  const patientSummary=document.querySelector('#patientEstimateSummary');if(patientSummary)patientSummary.textContent=summary.textContent;
  document.querySelector('#measureVerifyLeft').value=ok?record.measurementReview.sources.left:'';
  document.querySelector('#measureVerifyRight').value=ok?record.measurementReview.sources.right:'';
}
const photoQualityIds=['photoFull','photoParallel','photoCoplanar','photoKnown'];
function resetPhotoQuality(){for(const id of photoQualityIds){const el=document.getElementById(id);if(el)el.checked=false;}}
function photoQuality(){return {full:document.querySelector('#photoFull').checked,parallel:document.querySelector('#photoParallel').checked,coplanar:document.querySelector('#photoCoplanar').checked,known:document.querySelector('#photoKnown').checked};}
function photoView(){return document.querySelector('#photoMeasureView').value;}
function resetPhotoMeasure(caseId) {
  photoMeasure.loadToken++;photoMeasure.image=null;photoMeasure.caseId=caseId||null;photoMeasure.photoId=null;photoMeasure.source=null;photoMeasure.sourceSide=null;photoMeasure.sourceView=null;
  photoMeasure.points={calibration:[],length:[],width:[]};photoMeasure.scaleCmPerPx=null;photoMeasure.mode='calibration';
  if(els.photoMeasureEmpty)els.photoMeasureEmpty.hidden=false;
  if(els.photoTargetFoot)els.photoTargetFoot.value='';
  const view=document.querySelector('#photoMeasureView');if(view)view.value='';
  resetPhotoQuality();updatePhotoScaleAndResults();renderPhotoMeasure();
}
function setPhotoMeasureMode(mode) {
  photoMeasure.mode=mode;
  const labels={calibration:'Marca dos puntos de la referencia.',length:'Marca talón y punta del dedo más largo.',width:'Marca los dos extremos del ancho a medir.'};
  els.calibrationStatus.textContent=labels[mode];
}
function setMeasureImage(image,{source,side='',view='',caseId,token}) {
  if(caseId!==activeRecord()?.id||token!==photoMeasure.loadToken)return;
  if(!(image.naturalWidth>0&&image.naturalHeight>0)){els.calibrationStatus.textContent='Imagen inválida.';return;}
  photoMeasure.image=image;photoMeasure.photoId=crypto.randomUUID();photoMeasure.source=source;photoMeasure.sourceSide=side||null;photoMeasure.sourceView=view||null;
  els.photoTargetFoot.value=side;document.querySelector('#photoMeasureView').value=view;
  els.photoMeasureEmpty.hidden=true;
  resizePhotoCanvas();updatePhotoScaleAndResults();renderPhotoMeasure();setPhotoMeasureMode('calibration');
}
function loadPhotoMeasure(file,{side='',view='',source='archivo local'}={}) {
  if(!file||window.ASTOR_DEMO_ONLY)return;
  const caseId=activeRecord()?.id;resetPhotoMeasure(caseId);
  if(!caseId||!/^image\//.test(file.type)||file.size<=0||file.size>50*1024*1024){els.calibrationStatus.textContent='Elige una imagen válida de hasta 50 MB.';return;}
  const token=photoMeasure.loadToken,image=new Image(),url=URL.createObjectURL(file);
  image.onload=()=>{URL.revokeObjectURL(url);setMeasureImage(image,{source,side,view,caseId,token});};
  image.onerror=()=>{URL.revokeObjectURL(url);if(token===photoMeasure.loadToken)els.calibrationStatus.textContent='No se pudo leer la imagen. Elige otra.';};
  image.src=url;
}
function resizePhotoCanvas() {
  const canvas=els.photoMeasureCanvas;if(!canvas)return;
  const box=canvas.getBoundingClientRect(),ratio=window.devicePixelRatio||1;
  if(box.width>0&&box.height>0){canvas.width=Math.max(1,Math.round(box.width*ratio));canvas.height=Math.max(1,Math.round(box.height*ratio));}
}
function imageDrawBox(canvas,image){
  const scale=Math.min(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);
  const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
  return {x:(canvas.width-width)/2,y:(canvas.height-height)/2,width,height,scale};
}
function canvasPoint(event){
  const canvas=els.photoMeasureCanvas,rect=canvas.getBoundingClientRect();
  return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};
}
function addPhotoPoint(event){
  if(!photoMeasure.image||photoMeasure.caseId!==activeRecord()?.id)return;
  const image=photoMeasure.image,box=imageDrawBox(els.photoMeasureCanvas,image);
  const point=ASTOR_MEASURE.toImagePoint(canvasPoint(event),box,image.naturalWidth,image.naturalHeight);
  if(!point){els.calibrationStatus.textContent='Marca dentro de la fotografía, no en el borde oscuro.';return;}
  const list=photoMeasure.points[photoMeasure.mode];list.push(point);if(list.length>2)list.shift();
  updatePhotoScaleAndResults();renderPhotoMeasure();advancePhotoMeasureMode();
}
function currentEstimate(){
  const image=photoMeasure.image;
  if(!image)return {ok:false,reason:'Primero carga una fotografía.'};
  const side=els.photoTargetFoot.value,view=photoView();
  if(photoMeasure.caseId!==activeRecord()?.id||
    (photoMeasure.sourceSide&&photoMeasure.sourceSide!==side)||
    (photoMeasure.sourceView&&photoMeasure.sourceView!==view))return {ok:false,reason:'La imagen no corresponde a este caso, lado o vista. Repite la toma.'};
  return ASTOR_MEASURE.estimate({points:photoMeasure.points,imageWidth:image.naturalWidth,imageHeight:image.naturalHeight,referenceCm:Number(els.calibrationCm.value),view,side,widthKind:els.photoWidthField.value,quality:photoQuality()});
}
function updatePhotoScaleAndResults(){
  const result=currentEstimate();
  els.photoLengthResult.textContent=result.ok?result.lengthCm.toFixed(1)+' cm (estimado)':'-- cm';
  els.photoWidthResult.textContent=result.ok?result.widthCm.toFixed(1)+' cm (estimado)':'-- cm';
  els.calibrationStatus.textContent=result.ok?'Estimación geométrica. Falta verificación profesional.':result.reason;
  els.applyPhotoMeasures.disabled=!result.ok;
}
function renderPhotoMeasure(){
  const canvas=els.photoMeasureCanvas;if(!canvas)return;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#0f1418';ctx.fillRect(0,0,canvas.width,canvas.height);
  if(!photoMeasure.image)return;
  const box=imageDrawBox(canvas,photoMeasure.image);
  ctx.drawImage(photoMeasure.image,box.x,box.y,box.width,box.height);
  drawPhotoPair(ctx,'calibration','#d7663f','REF',box);
  drawPhotoPair(ctx,'length','#2d7a62','LARGO',box);
  drawPhotoPair(ctx,'width','#3f6fd7','ANCHO',box);
}
function drawPhotoPair(ctx,key,color,label,box){
  const points=photoMeasure.points[key].map(p=>({x:box.x+p.x*box.scale,y:box.y+p.y*box.scale}));
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=4;
  points.forEach(point=>{ctx.beginPath();ctx.arc(point.x,point.y,8,0,Math.PI*2);ctx.fill();});
  if(points.length===2){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);ctx.lineTo(points[1].x,points[1].y);ctx.stroke();ctx.font='700 24px Arial';ctx.fillText(label,(points[0].x+points[1].x)/2+10,(points[0].y+points[1].y)/2-10);}
}
function clearPhotoMeasurePoints(){
  photoMeasure.points={calibration:[],length:[],width:[]};photoMeasure.mode='calibration';
  updatePhotoScaleAndResults();renderPhotoMeasure();
}
function undoPhotoPoint(){
  const current=photoMeasure.points[photoMeasure.mode];
  if(current.length)current.pop();
  else if(photoMeasure.mode==='width'&&photoMeasure.points.length.length){photoMeasure.mode='length';photoMeasure.points.length.pop();}
  else if(photoMeasure.mode==='length'&&photoMeasure.points.calibration.length){photoMeasure.mode='calibration';photoMeasure.points.calibration.pop();}
  updatePhotoScaleAndResults();renderPhotoMeasure();
}
function advancePhotoMeasureMode(){
  if(photoMeasure.mode==='calibration'&&photoMeasure.points.calibration.length===2)setPhotoMeasureMode('length');
  else if(photoMeasure.mode==='length'&&photoMeasure.points.length.length===2)setPhotoMeasureMode('width');
}
function applyPhotoMeasuresToRecord(){
  const record=activeRecord(),result=currentEstimate();
  if(!record||ASTOR_FLOW.released(record)||!result.ok)return;
  if(!ASTOR_MEASURE.saveEstimate(record,result,{source:photoMeasure.source,photoId:photoMeasure.photoId}))return;
  loadActiveIntoUi();scheduleSave();
  els.calibrationStatus.textContent='Guardada como estimación. No se cambiaron las medidas verificadas ni las medidas anotadas.';
}
function bindPhotoMeasure(){
  els.photoMeasureInput?.addEventListener('change',event=>loadPhotoMeasure(event.target.files[0]));
  document.querySelector('#photoGalleryInput')?.addEventListener('change',event=>loadPhotoMeasure(event.target.files[0]));
  els.photoMeasureCanvas?.addEventListener('click',addPhotoPoint);
  els.calibrationPreset?.addEventListener('change',()=>{if(els.calibrationPreset.value!=='custom')els.calibrationCm.value=els.calibrationPreset.value;document.querySelector('#photoKnown').checked=false;updatePhotoScaleAndResults();});
  els.calibrationCm?.addEventListener('input',()=>{els.calibrationPreset.value='custom';document.querySelector('#photoKnown').checked=false;updatePhotoScaleAndResults();});
  for(const id of photoQualityIds)document.getElementById(id)?.addEventListener('change',updatePhotoScaleAndResults);
  for(const el of [els.photoTargetFoot,document.querySelector('#photoMeasureView')])el?.addEventListener('change',()=>{resetPhotoQuality();clearPhotoMeasurePoints();});
  els.photoWidthField?.addEventListener('change',()=>{photoMeasure.points.width=[];updatePhotoScaleAndResults();renderPhotoMeasure();});
  els.setCalibrationMode?.addEventListener('click',()=>setPhotoMeasureMode('calibration'));
  els.setLengthMode?.addEventListener('click',()=>setPhotoMeasureMode('length'));
  els.setWidthMode?.addEventListener('click',()=>setPhotoMeasureMode('width'));
  els.undoPhotoPoint?.addEventListener('click',undoPhotoPoint);
  els.clearPhotoMeasure?.addEventListener('click',clearPhotoMeasurePoints);
  els.applyPhotoMeasures?.addEventListener('click',applyPhotoMeasuresToRecord);
  document.querySelector('#measureVerifyBtn')?.addEventListener('click',()=>{
    const r=activeRecord(),status=document.querySelector('#measureVerifiedStatus');
    if(!r||ASTOR_FLOW.released(r)||document.body.classList.contains('patient-mode'))return;
    if(!ASTOR_MEASURE.verify(r,{reviewer:r.fields.clinicalReviewer,leftSource:document.querySelector('#measureVerifyLeft').value,rightSource:document.querySelector('#measureVerifyRight').value})){
      status.textContent='Completa medidas de ambos pies, profesional responsable y fuente independiente de cada pie.';return;
    }
    loadActiveIntoUi();scheduleSave();
  });
  const redraw=()=>{if(photoMeasure.image){resizePhotoCanvas();renderPhotoMeasure();updatePhotoScaleAndResults();}};
  window.addEventListener('resize',redraw);
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(redraw).observe(els.photoMeasureCanvas);
}
async function openSoleCamera(){
  if(window.ASTOR_DEMO_ONLY)return;
  if(!navigator.mediaDevices?.getUserMedia){setSoleCameraStatus('Cámara no disponible. Puedes elegir una fotografía.');return;}
  closeSoleCamera();const token=soleCamera.openToken,caseId=activeRecord()?.id;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false});
    if(token!==soleCamera.openToken||caseId!==activeRecord()?.id){stream.getTracks().forEach(t=>t.stop());return;}
    soleCamera.stream=stream;els.soleCameraVideo.srcObject=stream;await els.soleCameraVideo.play();
    if(token!==soleCamera.openToken)return;
    setSoleCameraStatus('Alinea visualmente la planta. Captura manual.');startSoleDetection();
  }catch(error){if(token!==soleCamera.openToken)return;closeSoleCamera();setSoleCameraStatus('Cámara no disponible o permiso denegado. Elige una fotografía.');}
}
function closeSoleCamera(){
  soleCamera.openToken++;stopSoleDetection();
  if(soleCamera.stream){soleCamera.stream.getTracks().forEach(t=>t.stop());soleCamera.stream=null;}
  if(els.soleCameraVideo)els.soleCameraVideo.srcObject=null;
  setSoleCameraStatus('Cámara cerrada');
}
function setSoleCameraStatus(text){if(els.soleCameraStatus)els.soleCameraStatus.textContent=text;}
function startSoleDetection(){stopSoleDetection();soleCamera.detectTimer=window.setInterval(analyzeSoleFrame,650);}
function stopSoleDetection(){if(soleCamera.detectTimer){window.clearInterval(soleCamera.detectTimer);soleCamera.detectTimer=null;}}
function analyzeSoleFrame(){
  const video=els.soleCameraVideo;if(!video||video.readyState<2)return;
  const sample=document.createElement('canvas');sample.width=96;sample.height=96;
  const ctx=sample.getContext('2d');
  try{ctx.drawImage(video,0,0,96,96);
    const status=ASTOR_MEASURE.frameQuality(ctx.getImageData(0,0,96,96).data);
    setSoleCameraStatus(status==='contrast'?'Luz y contraste suficientes para revisar visualmente. No se detectan pies. Captura manual.':'Revisa la iluminación y el encuadre. Captura manual.');
  }catch{setSoleCameraStatus('Vista previa sin indicador de luz. Captura manual.');}
}
function captureSolePhoto(){
  const video=els.soleCameraVideo,caseId=activeRecord()?.id;
  if(!video||!soleCamera.stream||video.readyState<2||!video.videoWidth||!video.videoHeight){setSoleCameraStatus('Abre la cámara antes de capturar.');return;}
  const capture=document.createElement('canvas');capture.width=video.videoWidth;capture.height=video.videoHeight;
  capture.getContext('2d').drawImage(video,0,0);
  resetPhotoMeasure(caseId);const token=photoMeasure.loadToken,image=new Image();
  image.onload=()=>{setMeasureImage(image,{source:'captura plantar visual',view:'plantar',caseId,token});if(token===photoMeasure.loadToken)setSoleCameraStatus('Captura plantar visual. No es apta para calibrar.');};
  image.src=capture.toDataURL('image/jpeg',.92);closeSoleCamera();
}
function bindSoleCamera(){
  els.openSoleCamera?.addEventListener('click',openSoleCamera);
  els.closeSoleCamera?.addEventListener('click',closeSoleCamera);
  els.captureSolePhoto?.addEventListener('click',captureSolePhoto);
  window.addEventListener('pagehide',closeSoleCamera);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)closeSoleCamera();});
  document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.section!=='medir-foto')closeSoleCamera();}));
}

async function init() {
  state.db = await openDb();
  state.records = await getAllRecords();
  if (!state.records.length) {
    const record = createRecord();
    await saveRecord(record);
    state.records = [record];
  }
  state.activeId = state.records[0].id;

  buildFootCards();
  bindNavigation();
  bindForm();
  bindFiles();
  bindPhotoMeasure();
  bindSoleCamera();
  bindProEnhancements();

  document.querySelector('#newRecordBtn').addEventListener('click', newClinicalRecord);
  for(const button of document.querySelectorAll('[data-care-path]')){
    button.addEventListener('click',async()=>{
      button.disabled=true;
      try{
        const r=await newClinicalRecord();r.fields.carePath=button.dataset.carePath;
        if(window.ASTOR_DEMO_ONLY){r.demo=true;r.fields.fullName='CASO FICTICIO ASTOR';r.fields.phone='DEMO';r.fields.city='Ciudad ficticia';}
        await persistRecordLocal(r);loadActiveIntoUi();
        document.querySelector('.nav-item[data-section="ficha"]').click();
      }finally{button.disabled=false;}
    });
  }



  document.querySelector('#exportBtn').addEventListener('click', exportActiveRecord);
  document.querySelector('#demoRecordBtn')?.addEventListener('click', createDemoRecord);
  els.search.addEventListener('input', renderPatients);

  if (!window.ASTOR_DEMO_ONLY && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }

  loadActiveIntoUi();
  renderAll();
  renderProDashboard();
  renderCaseHistory();
}

init().catch(error => {
  console.error(error);
  setSaveState('Error al iniciar');
});

