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
const exampleButton=document.getElementById('demoMeasureSample');
exampleButton.textContent='Cargar foto de ejemplo';
exampleButton.addEventListener('click',()=>{
 const image=new Image();image.onload=()=>{
   const canvas=document.createElement('canvas');canvas.width=540;canvas.height=520;const ctx=canvas.getContext('2d');
   ctx.fillStyle='#f4f8f8';ctx.fillRect(0,0,540,520);
   // Crop the first (dorsal view) tile; use a separate artificial scale for the arithmetic exercise.
   ctx.drawImage(image,0,0,image.width/3,image.height/2,122,35,440,440);
   ctx.fillStyle='#123943';ctx.font='bold 17px sans-serif';ctx.fillText('Foto ilustrativa · no clínica',14,23);
   ctx.strokeStyle='#087c80';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(65,165);ctx.lineTo(65,325);ctx.moveTo(53,165);ctx.lineTo(77,165);ctx.moveTo(53,325);ctx.lineTo(77,325);ctx.stroke();
   ctx.fillStyle='#087c80';ctx.font='14px sans-serif';ctx.fillText('10 cm',18,151);ctx.fillText('simulados',18,348);
   ctx.font='14px sans-serif';ctx.fillStyle='#123943';ctx.fillText('Solo prueba del cálculo. No usar para fabricar.',15,504);
   canvas.toBlob(blob=>{if(blob)loadPhotoMeasure(blob);},'image/png');
 };
 image.onerror=()=>{document.getElementById('calibrationStatus').textContent='No se pudo cargar la foto de ejemplo.'};
 image.src='assets/foot-views.jpg';
});
})();
