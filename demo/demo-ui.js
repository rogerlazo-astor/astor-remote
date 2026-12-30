(()=>{
"use strict";
function restrict(){
 document.querySelectorAll('input[type=file]').forEach(x=>{x.disabled=true;x.title='Archivos reales deshabilitados en esta demostración';});
 for(const id of ['openSoleCamera','autoSoleCapture','captureSolePhoto','importDatabaseBtn','exportDatabaseBtn','exportBtn','printOrderBtn']){
 const x=document.getElementById(id);if(x){x.disabled=true;x.title='Operación deshabilitada en esta demostración';}
 }
}
restrict();
new MutationObserver(restrict).observe(document.body,{subtree:true,childList:true});
document.addEventListener('submit',e=>e.preventDefault(),true);
document.getElementById('demoMeasureSample').addEventListener('click',()=>{
 // Synthetic drawing, not a human foot or clinical measurement.
 const sample='<svg xmlns="http://www.w3.org/2000/svg" width="450" height="650" viewBox="0 0 450 650"><rect width="450" height="650" fill="#f5f8f9"/><text x="20" y="32" font-family="sans-serif" font-size="17" fill="#153c49">Muestra simulada · no clínica</text><path d="M240 580 C198 580 178 541 188 490 L210 380 Q221 340 183 282 Q153 237 155 192 Q149 145 171 115 Q189 87 212 102 Q230 77 252 100 Q270 74 289 98 Q307 97 319 119 Q339 139 335 179 L335 223 Q330 282 302 320 Q281 363 289 427 L310 506 Q317 558 280 575 Z" fill="#dbc1ab" stroke="#7c695d" stroke-width="3"/><line x1="64" y1="150" x2="64" y2="350" stroke="#126e75" stroke-width="5"/><path d="M50 150h28 M50 350h28" stroke="#126e75" stroke-width="4"/><text x="17" y="135" font-family="sans-serif" font-size="16" fill="#126e75">10 cm</text><text x="25" y="620" font-family="sans-serif" font-size="15" fill="#153c49">Marca referencia, talón, punta y ancho.</text></svg>';
 loadPhotoMeasure(new Blob([sample],{type:'image/svg+xml'}));
});
})();
