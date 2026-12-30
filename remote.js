(() => {
  'use strict';
  const branches={arica:'56969025969',iquique:'56954915594'};
  const label=document.querySelector('#selectedPath');
  document.querySelectorAll('[data-path]').forEach(link=>link.addEventListener('click',()=>{
    const withRx=link.dataset.path==='prescription';
    label.textContent=withRx?'Seleccionaste atención con orden médica. Escoge tu equipo para cotizar y coordinar.':'Seleccionaste atención sin orden médica. Escoge tu equipo para consultar por la evaluación remota.';
    const message=withRx?'Hola ASTOR, tengo una orden médica y quisiera cotizar plantillas a distancia. [ASTOR REMOTE]':'Hola ASTOR, quisiera orientación para una evaluación de plantillas a distancia sin orden médica. [ASTOR REMOTE]';
    for(const [id,number] of Object.entries(branches))document.getElementById(id).href='https://wa.me/'+number+'?text='+encodeURIComponent(message);
  }));
})();
