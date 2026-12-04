const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {CimagrafRegistry:registry}=require('../machine-registry.js');
const {calculate}=require('./excel-fixture.cjs');
function storage(){const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
function ui({local=storage(),session=storage(),failure='',query='',hold=false,sharePoint=false,localMode=false,authorized=new Set(),savedFolders=new Set(),allowRenewal=true}={}){
 const nodes={},handlers={},events={},document={getElementById:id=>node(id),createElement:tag=>({tag,textContent:'',children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=[...items];}})};const routes=[];let folderPicks=0,renewals=0,connections=0,saves=0,resets=0,prints=0,restores=0,pdfSaves=0,lastSaved,release,fail=failure;
 const node=id=>nodes[id]??={value:'',hidden:false,disabled:false,inert:false,open:false,textContent:'',classList:{toggle(name,on){this[name]=on;}},addEventListener:(kind,fn)=>handlers[id+':'+kind]=fn,replaceChildren(){this.children=[];},append(...items){this.children=(this.children||[]).concat(items);},removeAttribute(k){delete this[k];},showModal(){this.open=true;},close(){this.open=false;}};
 let snapshot={result:JSON.parse(JSON.stringify(calculate())),ops:[{id:'D13924'}],rolls:[],paper:'Bond',gsm:75,width:480,group:'PRUEBA · KIRIN 1C - 01'};
 const targets=[];
 const window={addEventListener:(name,fn)=>events[name]=fn,CimagrafRegistry:registry,CimagrafSharePointDestination:sharePoint?{}:null,CimagrafLocalMode:localMode,
  CimagrafLocalStore:{choose:async key=>{folderPicks++;savedFolders.add(key);authorized.add(key);return 'Bobinas';},savedFolder:async key=>savedFolders.has(key)||authorized.has(key)?{name:'Bobinas',key,queryPermission:async()=>authorized.has(key)?'granted':'prompt'}:null,restoreFolderAccess:async folder=>{renewals++;if(!allowRenewal)throw Error('La carpeta sigue guardada.');authorized.add(folder.key);return folder.name;},prepareProduction:async key=>{if(!authorized.has(key))throw Error('Primero elige la carpeta.');return 1;},connect:async()=>({}),create:options=>window.CimagrafExcelStore.create(options)},
  CimagrafArchive:{refresh(){},preflight:()=>true,snapshot:()=>structuredClone(snapshot),reportHTML:()=>'<article>Rótulo</article>',restore:s=>{restores++;snapshot=structuredClone(s);},reset(){resets++;window.CimagrafProduction.reset();},print(){prints++;}},
  CimagrafCloud:{connect:async(kind,machine,target)=>{routes.push([kind,machine]);targets.push(target);connections++;if(fail==='auth')throw Error('Sin acceso');if(fail&&typeof fail==='object')throw fail;return {request:async()=>({value:[]}),destination:{drive:'d',id:'root'}};}},
  CimagrafReportPDF:{render:async()=>new ArrayBuffer(1)},
  CimagrafExcelStore:{create:({remember,onWrite})=>({savePDF:async j=>{onWrite();pdfSaves++;lastSaved=structuredClone(j);if(fail==='pdfpartial'){j.pdfStarted=true;remember(j);throw Error('PDF sin confirmar');}j.saved=true;j.lockReleased=true;j.pdfUrl='https://empresa.sharepoint.com/pdf';remember(j);},save:async j=>{onWrite();saves++;lastSaved=structuredClone(j);if(fail==='partial'){j.plan={start:2};remember(j);throw Error('Conexión interrumpida');}if(hold)await new Promise(resolve=>{release=resolve;});j.saved=true;j.lockReleased=true;j.excelUrl='https://empresa.sharepoint.com/libro';remember(j);}})}
 };
 const context={window,document,localStorage:local,sessionStorage:session,crypto:require('node:crypto').webcrypto,navigator:{},URL,location:{hash:query,search:''},console};
 vm.createContext(context);for(const file of ['production.js','cloud-excel.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
 return {folderStats:()=>({folderPicks,renewals}),window,local,session,node,events,routes,targets,choose:machine=>{node('machine-select').value=machine;handlers['machine-select:change']();},click:id=>{if(id==='local-folder')return new Promise(resolve=>setImmediate(resolve)).then(()=>handlers[id+':click']());const result=handlers[id+':click']();if(id==='multi-register'&&handlers['excel-review-confirm:click'])return Promise.resolve(result).then(()=>handlers['excel-review-confirm:click']());return result;},openReview:()=>handlers['multi-register:click'](),fail:value=>fail=value,finish:()=>release?.(),edit:fn=>{fn(snapshot);handlers['multi-root:input']();},snapshot:()=>structuredClone(snapshot),lastSaved:()=>lastSaved,stats:()=>({connections,saves,resets,prints,restores,pdfSaves}),settle:async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));}};
}
test('Un clic guarda; siguiente grupo incrementa pruebas y desbloquea el editor',async()=>{
 const f=ui();f.choose('kirin-1c');await f.click('multi-register');
 assert.equal(f.stats().saves,1);assert.equal(f.node('cloud-next').hidden,true);assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-edit').hidden,true);
 await f.click('multi-register');assert.equal(f.stats().saves,1);
 await f.click('multi-save-pdf');assert.equal(f.node('cloud-next').hidden,false);
 f.click('cloud-next');assert.equal(f.stats().resets,1);assert.equal(f.node('multi-editor').inert,false);assert.equal(f.local.getItem('cimagraf-excel-pending-v1'),null);
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 02');
});
test('Error antes de guardar permite reintentar la revisión congelada sin gastar ID',async()=>{
 const f=ui({failure:'auth'});f.choose('kirin-4c');await f.click('multi-register');
 assert.equal(f.stats().saves,0);assert.equal(f.node('cloud-edit').hidden,true);assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-retry').hidden,false);
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 4C - 01');
});
test('Fallo parcial conserva grupo y número; reintento confirma una sola vez',async()=>{
 const f=ui({failure:'partial'});f.choose('kirin-1c');await f.click('multi-register');
 assert.equal(f.node('cloud-edit').hidden,true);assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-next').hidden,true);assert.equal(f.node('cloud-retry').hidden,false);
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 01');
 f.fail('');await f.click('cloud-retry');assert.equal(f.node('cloud-next').hidden,true);assert.equal(f.node('cloud-retry').hidden,true);
});
test('Un pendiente antiguo con reserva termina ambos guardados en OneDrive tras habilitar SharePoint',async()=>{
 const old=ui({failure:'partial'});old.choose('kirin-1c');await old.click('multi-register');
 const pending=JSON.parse(old.local.getItem('cimagraf-excel-pending-v1'));delete pending.cloudTarget;
 old.local.setItem('cimagraf-excel-pending-v1',JSON.stringify(pending));
 const next=ui({local:old.local,sharePoint:true});
 await next.click('cloud-retry');await next.click('multi-save-pdf');next.click('cloud-next');
 await next.click('multi-register');
 assert.deepEqual(next.targets,['onedrive','onedrive','sharepoint']);
});
test('Excel y PDF nuevos en SharePoint conservan el destino de su grupo',async()=>{
 const f=ui({sharePoint:true});f.choose('kirin-4c');
 assert.match(f.node('multi-save-pdf').textContent,/SharePoint/);
 await f.click('multi-save-pdf');await f.click('multi-register');
 assert.deepEqual(f.targets,['sharepoint','sharepoint']);
 assert.equal(f.node('cloud-next').hidden,false);
});
test('Cerrar y abrir conserva un pendiente y lo restaura sin otro guardado automático',async()=>{
 const first=ui({failure:'partial'});first.choose('kirin-1c');await first.click('multi-register');
 const next=ui({local:first.local});assert.equal(next.stats().restores,1);assert.equal(next.stats().saves,0);assert.equal(next.node('multi-root').inert,false);
 await next.click('cloud-retry');assert.equal(next.node('cloud-next').hidden,true);
});
test('Retorno del inicio de sesión completa el guardado solicitado',async()=>{
 const first=ui({failure:'auth'});first.choose('kirin-1c');await first.click('multi-register');
 const next=ui({local:first.local,query:'#code=simulado'});await next.settle();assert.equal(next.stats().saves,1);assert.equal(next.node('cloud-next').hidden,true);
});
test('Recuperación conserva el intento de numeración más reciente de la sesión',()=>{
 const local=storage(),session=storage(),draft={id:'same-id',machine:'kirin-1c',mode:'production',number:1,sent:false};
 local.setItem('cimagraf-machine-v1',JSON.stringify({machine:'kirin-1c',production:true}));
 local.setItem('cimagraf-excel-pending-v1',JSON.stringify({draft}));session.setItem('cimagraf-registration-v1',JSON.stringify({...draft,attempt:7}));
 const f=ui({local,session});assert.equal(f.window.CimagrafProduction.state().attempt,7);
});
test('Producción: activa sin consumir un ID; guarda una vez y continúa el contador',async()=>{
 const original=registry.create;let reserves=0;
 registry.create=()=>({open:async()=>'/control',next:async()=>3,reserve:async(_,key)=>{reserves++;return {number:3,recordId:registry.recordId(key,3)};}});
 try{
  const f=ui();f.choose('kirin-4c');await f.click('machine-start-confirm-button');
  assert.equal(f.node('machine-start').hidden,true);assert.equal(reserves,0);assert.equal(f.window.CimagrafProduction.metadata().recordId,'KIRIN 4C - 03');
  await f.click('multi-register');assert.equal(reserves,1);await f.click('multi-save-pdf');f.click('cloud-next');assert.equal(f.window.CimagrafProduction.metadata().recordId,'KIRIN 4C - 04');
 }finally{registry.create=original;}
});

test('PDF independiente no guarda Excel ni avanza el ID; conserva editor',async()=>{
 const f=ui();f.choose('kirin-1c');await f.click('multi-save-pdf');
 assert.equal(f.stats().saves,0);assert.equal(f.node('multi-root').inert,false);assert.equal(JSON.parse(f.local.getItem('cimagraf-excel-pending-v1')).kind,'pdf');
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 01');
 await f.click('multi-register');assert.equal(f.stats().saves,1);
});
test('Excel primero, PDF después: conserva recibo de Excel y siguiente grupo',async()=>{
 const f=ui();f.choose('kirin-4c');await f.click('multi-register');await f.click('multi-save-pdf');
 assert.equal(f.stats().saves,1);assert.equal(f.node('cloud-next').hidden,false);assert.equal(f.node('multi-root').inert,false);
 f.click('cloud-next');assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 4C - 02');
});

test('Error de Microsoft muestra detalle sin perder el grupo; el reintento exitoso lo oculta',async()=>{
 const error=Object.assign(Error('Microsoft no confirmó la operación (invalidRequest).'),{details:{step:'Abrir la carpeta',status:400,code:'invalidRequest',microsoftMessage:'ObjectHandle is Invalid',requestId:'referencia-123'}});
 const f=ui({failure:error});f.choose('kirin-1c');await f.click('multi-register');
 assert.equal(f.node('cloud-error-details').hidden,false);assert.match(f.node('cloud-error-info').textContent,/ObjectHandle is Invalid/);assert.match(f.node('cloud-error-info').textContent,/referencia-123/);
 assert.ok(f.local.getItem('cimagraf-excel-pending-v1'));assert.equal(f.node('cloud-edit').hidden,true);assert.equal(f.node('multi-editor').inert,true);
 f.fail('');await f.click('cloud-retry');assert.equal(f.node('cloud-error-details').hidden,true);assert.equal(f.node('cloud-next').hidden,true);
});

test('Tras confirmar el Excel, la conexión fallida deja el grupo bloqueado y permite reintentar',async()=>{
 const f=ui({failure:'auth'});f.choose('kirin-1c');await f.click('multi-register');
 const pending=JSON.parse(f.local.getItem('cimagraf-excel-pending-v1'));
 assert.equal(pending.excelConfirmed,true);assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-edit').hidden,true);
 f.fail('');await f.click('cloud-retry');
 assert.equal(f.lastSaved().snapshot.ops[0].id,'D13924');assert.equal(f.lastSaved().id,pending.id);assert.equal(f.stats().saves,1);
 assert.equal(f.node('multi-editor').inert,true);
});
test('Recargar después de corregir conserva incluso campos incompletos y deja editar',async()=>{
 const first=ui({failure:'auth'});first.choose('kirin-4c');await first.click('multi-register');
 first.edit(s=>{s.ops[0].id='D-PENDIENTE';s.ops[0].copies='';s.result=null;});
 const next=ui({local:first.local});
 assert.equal(next.snapshot().ops[0].id,'D-PENDIENTE');assert.equal(next.snapshot().ops[0].copies,'');
 assert.equal(next.node('multi-root').inert,false);assert.equal(next.stats().saves,0);
});
test('Pendiente de conexión de una versión anterior se recupera editable sin consumir otro ID',()=>{
 const local=storage(),draft={id:'same-id',machine:'kirin-1c',mode:'test',number:4,sent:false};
 local.setItem('cimagraf-excel-pending-v1',JSON.stringify({id:'same-id-excel',kind:'excel',draft,snapshot:{result:calculate(),ops:[{id:'D13924'}]}}));
 const f=ui({local});assert.equal(f.node('multi-root').inert,false);assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 04');
 assert.equal(JSON.parse(local.getItem('cimagraf-excel-pending-v1')).editing,true);
});
test('PDF fallido antes de escribir permite corregir y guardar PDF sin registrar Excel',async()=>{
 const f=ui({failure:'auth'});f.choose('kirin-1c');await f.click('multi-save-pdf');
 assert.equal(f.node('multi-root').inert,false);
 f.edit(s=>{s.result.loads[0].lot='LOTE-CORREGIDO';});f.fail('');await f.click('multi-save-pdf');
 assert.equal(f.lastSaved().snapshot.result.loads[0].lot,'LOTE-CORREGIDO');assert.equal(f.stats().pdfSaves,1);assert.equal(f.stats().saves,0);
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 01');
});
test('La ventana de revisión permite volver a corregir antes de confirmar; al confirmar bloquea',async()=>{
 const f=ui();f.choose('kirin-1c');f.openReview();
 assert.equal(f.node('excel-review').open,true);assert.equal(f.stats().saves,0);assert.equal(f.local.getItem('cimagraf-excel-pending-v1'),null);
 f.click('excel-review-cancel');assert.equal(f.node('excel-review').open,false);assert.equal(f.node('multi-editor').inert,false);
 f.openReview();await f.click('excel-review-confirm');
 assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-edit').hidden,true);assert.equal(f.stats().saves,1);
 f.fail('partial');await f.click('cloud-retry');
 assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-edit').hidden,true);
});
test('PDF fallido después de confirmar Excel conserva la instantánea y mantiene bloqueado el grupo',async()=>{
 const f=ui();f.choose('kirin-1c');await f.click('multi-register');f.fail('auth');await f.click('multi-save-pdf');
 assert.equal(f.node('multi-editor').inert,true);assert.equal(f.node('cloud-edit').hidden,true);
 f.fail('');await f.click('cloud-retry');assert.equal(f.stats().saves,1);assert.equal(f.node('cloud-next').hidden,false);
});

test('Una escritura parcial nunca bloquea los campos; editar no modifica las filas pendientes',async()=>{
 const f=ui({failure:'partial'});f.choose('kirin-1c');await f.click('multi-register');
 const pending=JSON.parse(f.local.getItem('cimagraf-excel-pending-v1'));
 f.click('cloud-edit');f.edit(s=>{s.ops[0].id='BORRADOR-NUEVO';s.result=null;});
 assert.equal(f.node('multi-root').inert,false);assert.equal(f.window.CimagrafSaveUI.blocked(),true);
 assert.deepEqual(JSON.parse(f.local.getItem('cimagraf-excel-pending-v1')).snapshot,pending.snapshot);
 const next=ui({local:f.local,session:f.session});
 assert.equal(next.node('multi-root').inert,false);assert.equal(next.snapshot().ops[0].id,'BORRADOR-NUEVO');
 next.fail('');await next.click('cloud-retry');assert.equal(next.lastSaved().snapshot.ops[0].id,'D13924');
 await next.click('multi-save-pdf');
 assert.match(next.node('cloud-next').textContent,/nuevo registro/);
 next.click('cloud-next');assert.equal(next.snapshot().ops[0].id,'BORRADOR-NUEVO');
 assert.equal(next.window.CimagrafProduction.metadata().recordId,'PRUEBA · KIRIN 1C - 02');
 assert.equal(next.stats().saves,1);
});
test('Mientras Microsoft responde, se puede escribir y se conserva la versión enviada por separado',async()=>{
 const f=ui({hold:true});f.choose('kirin-1c');const saving=f.click('multi-register');await f.settle();
 assert.equal(f.node('multi-root').inert,false);assert.equal(f.node('machine-select').disabled,true);
 f.edit(s=>{s.ops[0].id='CAMBIO-DURANTE-GUARDADO';});
 assert.equal(f.lastSaved().snapshot.ops[0].id,'D13924');f.finish();await saving;
 assert.equal(f.node('multi-root').inert,false);assert.equal(f.snapshot().ops[0].id,'CAMBIO-DURANTE-GUARDADO');
 assert.match(f.node('cloud-status').textContent,/borrador/);
});
test('PDF iniciado sin confirmar mantiene editable el formulario y conserva el intento original',async()=>{
 const f=ui({failure:'pdfpartial'});f.choose('kirin-1c');await f.click('multi-save-pdf');
 const before=JSON.parse(f.local.getItem('cimagraf-excel-pending-v1'));
 f.click('cloud-edit');f.edit(s=>{s.ops[0].id='PDF-CORREGIDO';});
 assert.equal(f.node('multi-root').inert,false);assert.equal(f.node('cloud-edit').hidden,false);
 assert.deepEqual(JSON.parse(f.local.getItem('cimagraf-excel-pending-v1')).snapshot,before.snapshot);
 const restored=ui({local:f.local,session:f.session});assert.equal(restored.snapshot().ops[0].id,'PDF-CORREGIDO');assert.equal(restored.node('multi-root').inert,false);
});
test('Editar durante un pendiente no permite asignarlo a otra máquina',async()=>{
 const f=ui({failure:'partial'});f.choose('kirin-1c');await f.click('multi-register');f.choose('kirin-4c');
 assert.equal(f.window.CimagrafProduction.metadata().machineKey,'kirin-1c');assert.equal(f.node('machine-select').disabled,true);
 assert.equal(f.node('multi-root').inert,false);
});

test('Terminar en otra pestaña conserva el borrador local y permite seguir rellenando',async()=>{
 const f=ui({failure:'partial'});f.choose('kirin-1c');await f.click('multi-register');
 f.edit(s=>{s.ops[0].id='CAMBIO-LOCAL';});
 const oldValue=f.local.getItem('cimagraf-excel-pending-v1');f.local.removeItem('cimagraf-excel-pending-v1');
 f.events.storage({key:'cimagraf-excel-pending-v1',oldValue,newValue:null});
 assert.equal(f.node('multi-root').inert,false);assert.equal(f.snapshot().ops[0].id,'CAMBIO-LOCAL');
 const reloaded=ui({local:f.local,session:f.session});assert.equal(reloaded.snapshot().ops[0].id,'CAMBIO-LOCAL');assert.equal(reloaded.node('multi-root').inert,false);
});

for(const machine of ['kirin-1c','kirin-4c']){
 test('Los mismos dos botones usan la ruta de '+machine,async()=>{
  const f=ui();f.choose(machine);await f.click('multi-register');await f.click('multi-save-pdf');
  assert.deepEqual(f.routes,[['excel',machine],['pdf',machine]]);
  assert.equal(f.stats().saves,1);assert.equal(f.stats().pdfSaves,1);
  assert.equal(JSON.parse(f.local.getItem('cimagraf-excel-pending-v1')).naming,1);
 });
}

test('PDF primero: persiste al reabrir, el Excel usa los datos confirmados y ambos habilitan siguiente',async()=>{
 const f=ui();f.choose('kirin-4c');await f.click('multi-save-pdf');
 assert.equal(f.node('multi-save-pdf').classList['save-confirmed'],true);
 assert.equal(f.node('multi-register').classList['save-confirmed'],false);
 assert.equal(f.node('cloud-next').hidden,true);f.click('cloud-next');assert.equal(f.stats().resets,0);
 f.edit(s=>{s.ops[0].id='OTRA-OP';s.result.sourceOps[0].id='OTRA-OP';});
 const g=ui({local:f.local,session:f.session});
 assert.equal(g.node('multi-save-pdf').classList['save-confirmed'],true);
 await g.click('multi-register');
 assert.equal(g.lastSaved().snapshot.ops[0].id,'D13924');
 assert.equal(g.node('multi-register').classList['save-confirmed'],true);
 assert.equal(g.node('multi-save-pdf').classList['save-confirmed'],true);
 assert.equal(g.node('cloud-next').hidden,false);
});

test('El progreso espera la confirmación y no marca 100% en un fallo de PDF',async()=>{
 const f=ui({hold:true});f.choose('kirin-1c');
 const pending=f.click('multi-register');await f.settle();
 assert.equal(f.node('save-progress-bar').value,60);
 assert.match(f.node('save-progress-label').textContent,/Excel/);
 f.finish();await pending;
 assert.equal(f.node('save-progress-bar').value,100);
 f.fail('pdfpartial');await f.click('multi-save-pdf');
 assert.equal(f.node('save-progress-bar').value,60);
 assert.equal(f.node('save-progress').classList['is-error'],true);
 f.fail('');await f.click('cloud-retry');
 assert.equal(f.node('save-progress-bar').value,100);
 assert.match(f.node('save-progress-label').textContent,/PDF/);
 f.click('cloud-next');assert.equal(f.node('save-progress').hidden,true);
});

test('Modo local no conecta a Microsoft ni consume pendientes de OneDrive',async()=>{
 const local=storage();
 local.setItem('cimagraf-excel-pending-v1',JSON.stringify({id:'registro-en-nube'}));
 const f=ui({local,localMode:true});f.choose('kirin-1c');
 assert.equal(f.node('multi-save-pdf').textContent,'Guardar PDF');
 assert.match(f.window.CimagrafProduction.metadata().recordId,/PRUEBA/);
 await f.click('local-folder');
 await f.click('multi-register');await f.click('multi-save-pdf');
 assert.equal(f.stats().connections,0);
 assert.equal(f.node('cloud-next').hidden,false);
 f.click('cloud-next');
 assert.equal(JSON.parse(local.getItem('cimagraf-excel-pending-v1')).id,'registro-en-nube');
 assert.match(f.window.CimagrafProduction.metadata().recordId,/02$/);
});

test('Elegir carpeta se oculta con permiso vigente y vuelve a aparecer si se revoca',async()=>{
 const authorized=new Set(), f=ui({localMode:true,authorized});
 f.choose('kirin-1c');await f.settle();
 assert.equal(f.node('local-folder').hidden,false);
 await f.click('local-folder');await f.settle();
 assert.equal(f.node('local-folder').hidden,true);
 const next=ui({localMode:true,local:f.local,session:f.session,authorized});await next.settle();
 assert.equal(next.node('local-folder').hidden,true);
 authorized.clear();await next.events.focus();
 assert.equal(next.node('local-folder').hidden,false);
});

test('La producción local espera al cierre de la prueba, fija la máquina e inicia su propio contador',async()=>{
 const f=ui({localMode:true});f.choose('kirin-1c');await f.click('local-folder');
 await f.click('multi-register');
 assert.equal(f.lastSaved().draft.localPhase,'test');
 assert.equal(f.node('machine-start').disabled,true);
 await f.click('machine-start-confirm-button');
 assert.equal(f.window.CimagrafProduction.metadata().runMode,'test');
 await f.click('multi-save-pdf');
 f.click('cloud-next');
 await f.click('machine-start-confirm-button');
 assert.equal(f.node('machine-start').hidden,true);
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'KIRIN 1C - 01');
 f.choose('kirin-4c');assert.equal(f.window.CimagrafProduction.metadata().machineKey,'kirin-1c');
 await f.click('multi-register');assert.equal(f.lastSaved().draft.localPhase,'production');
 await f.click('multi-save-pdf');f.click('cloud-next');
 assert.equal(f.window.CimagrafProduction.metadata().recordId,'KIRIN 1C - 02');
 const reload=ui({local:f.local,session:f.session,localMode:true});assert.equal(reload.node('machine-start').hidden,true);
 assert.equal(reload.window.CimagrafProduction.metadata().recordId,'KIRIN 1C - 02');
});

test('Actualizar conserva un grupo todavía sin enviar, con sus datos incompletos',()=>{
 const f=ui({localMode:true});f.choose('kirin-1c');f.edit(s=>{s.ops[0].id='OP-SIN-TERMINAR';s.warehouseExpected='123';});
 assert(f.window.CimagrafSaveUI.checkpointForUpdate());
 const reload=ui({localMode:true,local:f.local,session:f.session});assert.equal(reload.snapshot().ops[0].id,'OP-SIN-TERMINAR');assert.equal(reload.snapshot().warehouseExpected,'123');assert.equal(reload.stats().saves,0);
});
test('Actualizar respeta el guardado en curso y conserva recibos sin crear un nuevo grupo',async()=>{
 const f=ui({localMode:true,hold:true});f.choose('kirin-1c');const saving=f.click('multi-register');await f.settle();assert(f.window.CimagrafSaveUI.isSaving());assert.throws(()=>f.window.CimagrafSaveUI.checkpointForUpdate(),/termine el guardado/);
 f.finish();await saving;const key='cimagraf-excel-pending-v1-local',before=f.local.getItem(key);assert(f.window.CimagrafSaveUI.checkpointForUpdate());assert.equal(f.local.getItem(key),before);assert.equal(f.local.getItem('cimagraf-editor-copy-v1-local'),null);
 const reload=ui({localMode:true,local:f.local,session:f.session});assert.equal(reload.stats().saves,0);assert.equal(reload.node('cloud-next').hidden,true);
});

test('Al recargar, una carpeta registrada sin permiso se restaura sin volver a elegirla',async()=>{
 const f=ui({localMode:true});
 f.choose('kirin-1c');await f.click('local-folder');await f.settle();
 assert.deepEqual(f.folderStats(),{folderPicks:1,renewals:0});
 const reload=ui({localMode:true,local:f.local,session:f.session,savedFolders:new Set(['kirin-1c'])});await reload.settle();
 assert.equal(reload.node('local-folder').textContent,'Restaurar acceso a la carpeta');
 assert.equal(reload.node('local-folder').hidden,false);
 await reload.click('local-folder');await reload.settle();
 assert.deepEqual(reload.folderStats(),{folderPicks:0,renewals:1});
 assert.equal(reload.node('local-folder').hidden,true);
});

test('Rechazar el permiso conserva la carpeta guardada y nunca abre el selector',async()=>{
 const f=ui({localMode:true,savedFolders:new Set(['kirin-4c']),allowRenewal:false});
 f.choose('kirin-4c');await f.settle();await f.click('local-folder');await f.settle();
 assert.deepEqual(f.folderStats(),{folderPicks:0,renewals:1});
 assert.equal(f.node('local-folder').textContent,'Restaurar acceso a la carpeta');
 assert.match(f.node('cloud-status').textContent,/sigue guardada/);
});
