/* Comprueba publicaciones nuevas sin interrumpir los guardados ni borrar el grupo. */
(function(){
'use strict';
const $=id=>document.getElementById(id),panel=$('app-update'),button=$('app-update-button'),status=$('app-update-status');
if(!panel||!button||!status)return;
const build=document.querySelector('meta[name="cimagraf-build"]')?.content||'';
const version=$('motor-version')?.textContent.match(/versión (\d+\.\d+\.\d+)/)?.[1]||'';
let latest=null,inflight=null,applying=false,lastCheck=0;
const knownBuild=/^[0-9a-f]{40}$/i.test(build);
const busy=()=>!!window.CimagrafSaveUI?.isSaving?.()||document.body.classList.contains('printing-summary');
const differs=release=>knownBuild?release.build!==build:release.version!==version;
function render(){
 const pending=latest&&differs(latest);panel.hidden=!pending;if(!pending)return;
 button.disabled=applying||busy();
 if(!applying)status.textContent=busy()?'Hay un guardado en proceso. Podrás actualizar cuando termine.':'Pulsa Actualizar ahora. Conservaremos los datos de este grupo y la configuración de la máquina.';
}
async function check(){
 if(inflight)return inflight;
 inflight=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const url=new URL('release.json',location.href);url.searchParams.set('comprobar',String(Date.now()));
   const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});
   if(!response.ok)return null;const release=await response.json();
   if(!/^[0-9a-f]{40}$/i.test(release?.build||'')||!/^\d+\.\d+\.\d+$/.test(release?.version||''))return null;
   latest=release;lastCheck=Date.now();render();return release;
  }catch(_){return null;}finally{clearTimeout(timer);}
 })();
 try{return await inflight;}finally{inflight=null;}
}
async function apply(){
 if(applying||busy())return;
 applying=true;button.disabled=true;status.textContent='Comprobando la actualización…';
 try{
  const release=await check();
  if(!release)throw Error('No se pudo comprobar la actualización. Revisa la conexión e inténtalo de nuevo.');
  if(!differs(release)){panel.hidden=true;return;}
  if(busy())throw Error('Espera a que termine el guardado y vuelve a pulsar Actualizar ahora.');
  if(!window.CimagrafSaveUI?.checkpointForUpdate)throw Error('No se pudieron proteger los datos. Conserva esta ventana y vuelve a intentarlo.');
  window.CimagrafSaveUI.checkpointForUpdate();
  const url=new URL(location.href);url.searchParams.set('actualizar',release.build);
  status.textContent='Datos conservados. Cargando la nueva versión…';
  location.replace(url.href);
 }catch(error){status.textContent=error.message||'No se pudo actualizar. Tus datos siguen aquí.';}
 finally{applying=false;button.disabled=busy();}
}
button.addEventListener('click',apply);
window.addEventListener('cimagraf-save-state',render);
window.addEventListener('focus',()=>{render();if(Date.now()-lastCheck>10000)check();});
window.addEventListener('online',()=>check());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
setInterval(()=>{render();if(!document.hidden)check();},60000);
window.CimagrafUpdates={check};
check();
})();
