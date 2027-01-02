const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox"]});
 try{
 const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[],requests=[];page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 const click=name=>page.getByRole("button",{name,exact:true}).click();
 const status=async expected=>assert.equal(await page.locator("#state").innerText(),expected);
 const verifyBlock=async expected=>{assert.match(await page.locator("#feedback").innerText(),/Bloqueado/);await status(expected)};
 const open=async()=>{await click("Abrir recepción TEST");await click("Invitar a paciente TEST")};
 const toQuote=async()=>{await click("Paciente");await click("Enviar receta ficticia");await click("Revisor");await click("Marcar receta como leída");await click("Crear cotización TEST")};
 const toAccepted=async()=>{await click("Paciente");await click("Adjuntar ambos patrones ficticios");await click("Revisor");await click("Probar evidencia incompleta");await verifyBlock("Patrones recibidos");await click("Cotejar ambos originales y registrar contraste");await click("Registrar aceptación del total TEST")};
 const toQA=async()=>{await click("Caja");await click("Probar solo comprobante");await verifyBlock("Cotización aceptada");await click("Probar abono parcial");await verifyBlock("Cotización aceptada");await click("Conciliar abono exacto TEST");await click("Laboratorio");await click("Probar originales modificados");await verifyBlock("Pago conciliado");await click("Cotejar originales y liberar pedido");await click("Registrar lote TEST");await click("Calidad")};
 const reset=async()=>{page.once("dialog",d=>d.accept());await click("Reiniciar caso TEST");await status("Inicio cerrado")};
 await page.goto(pathToFileURL(require("node:path").resolve(__dirname,"../pruebas/recorrido-demo.html")).href);
 await status("Inicio cerrado");assert.equal(await page.locator("header img").evaluate(i=>i.complete&&i.naturalWidth>0),true);
 await page.locator("#branch").selectOption("Iquique");assert.match(await page.locator("#branchText").innerText(),/23.456/);
 await click("Paciente");await click("Intentar avanzar sin autorización");await verifyBlock("Inicio cerrado");await click("Administración");await open();
 await click("Pausar nuevos ingresos");await click("Paciente");await click("Enviar receta ficticia");await verifyBlock("Paciente autorizado");await click("Administración");await click("Reabrir recepción");await click("Paciente");await click("Enviar receta ficticia");await click("Revisor");await click("Marcar receta como leída");await click("Administración");await click("Pausar nuevos ingresos");await click("Revisor");await click("Crear cotización TEST");await verifyBlock("Receta leída");await click("Administración");await click("Reabrir recepción");await click("Revisor");await click("Crear cotización TEST");
 await click("Administración");await click("Pausar nuevos ingresos");await toAccepted();await toQA();await click("Registrar QA no conforme");await status("Inmovilizado · TEST");await click("Entrega");assert.equal(await page.getByRole("button",{name:"Preparar documentos de muestra (NO DTE)",exact:true}).count(),0);
 await reset();await page.locator("#branch").selectOption("Arica");assert.match(await page.locator("#branchText").innerText(),/12.345/);
 await open();await toQuote();await toAccepted();await toQA();await click("Aprobar identidad, dimensiones, terminación y embalaje");await click("Entrega");await click("Probar referencia de pago distinta");await verifyBlock("QA aprobado");await click("Preparar documentos de muestra (NO DTE)");await click("Registrar retiro en sede TEST");await click("Confirmar recepción TEST");await status("Entregado");assert.equal(await page.locator(".progress").getAttribute("aria-valuenow"),"100");
 assert.equal(await page.locator("body").evaluate(e=>e.scrollWidth<=window.innerWidth),true);
 if(process.env.DEMO_SCREENSHOT)await page.screenshot({path:process.env.DEMO_SCREENSHOT,fullPage:true});
 await page.reload();await status("Inicio cerrado");assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log("PASS DEMO: flujo 15 pasos, dos sedes, perfil ajeno, pausa, evidencia, pago, QA, documentos, retiro, reinicio, cero red. Solo simulación.");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
