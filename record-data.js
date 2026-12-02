/* El rótulo y Excel parten del mismo resultado, sin recalcular ni redondear los kg. */
(function(scope){
'use strict';
const headers=['Fecha','Hora','Máquina','Registro','OP','Bobina','Lote','SAP','Material','Gramaje (g/m²)','Ancho (mm)','Inicio (kg)','Producción (kg)','Descuentos (kg)','Saldo (kg)','Devolución final (kg)','Metros','Lonjas (kg)','Sobrante papel (kg)','Proceso (kg)','Motivo lonjas','Área involucrada','Descripción del rótulo','PDF','Modo','Clave registro'];
const numericColumns=[9,10,11,12,13,14,15,16,17,18,19];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function dateParts(created){
 const date=new Date(created);if(!Number.isFinite(date.getTime()))throw Error('La fecha del registro no es válida.');
 return {date:new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',day:'2-digit',month:'2-digit',year:'numeric'}).format(date),time:new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date)};
}
function movements(r){
 const rows=[];
 for(const bobbin of r.usedRolls){
  const moves=r.details.filter(d=>d.bobina===bobbin.id);
  let opening=bobbin.initial;
  const entries=moves.length?moves:[{op:r.sourceOps[0]?.id||'—',productiveKg:0,processKg:0,metros:0,saldo:bobbin.left}];
  entries.forEach((move,index)=>{
   const first=index===0,last=index===entries.length-1;
   const retired=first?Number(bobbin.retired||0):0,core=(r.deductionAllocation==='start-end'?last:first)?Number(bobbin.corePaper||0):0;
   const process=Number(move.processKg||0),production=Number(move.productiveKg??move.kg??0),deductions=process+retired+core;
   if(Math.abs(opening-production-deductions-move.saldo)>1e-6)throw Error('El movimiento de '+bobbin.id+' no concilia.');
   rows.push({bobbin,op:move.op,opening,production,process,retired,core,deductions,meters:move.metros||0,balance:move.saldo,final:last?bobbin.left:0,last,first});
   opening=move.saldo;
  });
 }
 return rows;
}
// Texto literal: preserva ceros iniciales e impide fórmulas al escribir valores externos.
const excelText=value=>{const s=String(value??'');return /^[=+\-@]/.test(s)?"'"+s:s;};
function rows(r,created,jobId,pdfUrl=''){
 const stamp=dateParts(created);
 return movements(r).map((m,i)=>{
  const b=m.bobbin;
  return [stamp.date,stamp.time,r.machine,r.recordId||r.group,m.op,b.id,b.lot,b.sap,r.paper,r.gsm,b.width,m.opening,m.production,m.deductions,m.balance,m.final,m.meters,m.retired,m.core,m.process,m.first?(b.problems||[]).join('; '):'',m.first?(b.areas||[]).join('; '):'',b.description||'',pdfUrl,r.runMode==='production'?'PRODUCCIÓN':'PRUEBA',jobId+':'+(i+1)].map((v,index)=>numericColumns.includes(index)?Number(v):excelText(v));
 });
}
function missing(r){return r.loads.find(b=>b.isPlantBalance!==true&&(!String(b.lot??'').trim()||!String(b.sap??'').trim()));}
const bobbinName=b=>b.id+(b.isPlantBalance?' (saldo anterior)':'');
function labelHTML(r,created,logo=''){
 const stamp=dateParts(created),returned=r.usedRolls.filter(b=>b.left>1e-8);
 const nf=value=>new Intl.NumberFormat('es-PE',{minimumFractionDigits:1,maximumFractionDigits:1}).format(value);
 return returned.map(b=>{
  const ops=[...new Set(r.details.filter(m=>m.bobina===b.id).map(m=>m.op))];
  if(!ops.length&&r.sourceOps[0])ops.push(r.sourceOps[0].id);
  const lot=esc(b.lot),sap=esc(b.sap),description=esc(b.description||'');
  const compact=(ops.join(' / ').length>38||String(b.description||'').length>70||String(b.sap).length>25||String(b.lot).length>30)?' label-compact':'';
  return '<article class="bobbin-label'+compact+'"><div class="label-top">'+(logo.startsWith('data:image/png;base64,')?'<img class="label-logo" alt="Cimagraf" src="'+esc(logo)+'">':'')+'<div class="label-machine">'+esc(r.machine)+' · '+esc(bobbinName(b))+'</div></div>'
   +'<div class="label-body">'+(!b.isPlantBalance||sap?'<p class="label-caption">CÓDIGO SAP</p><p class="label-sap">'+sap+'</p>':'')
   +'<p class="label-material">'+esc(r.paper.toUpperCase())+' · '+esc(r.gsm)+' g/m²</p>'
   +'<p class="label-width">ANCHO: '+esc(b.width)+' mm</p>'
   +(description?'<div class="label-description"><span>Descripción adicional</span><strong>'+description+'</strong></div>':'')
   +'<p class="label-op">OP: '+esc(ops.join(' / '))+'</p>'
   +(!b.isPlantBalance||lot?'<p class="label-lot">LOTE: '+lot+'</p>':'')
   +'<p class="label-weight">'+nf(b.left)+' kg</p>'
   +'<p class="label-date">FECHA: '+stamp.date+'</p></div><small>Peso neto de papel calculado · '+esc(r.recordId||r.group||'')+'</small></article>';
 }).join('');
}
// Comparación del grupo completo; no modifica el consumo ni el saldo.
function materialTotals(r){
 const loads=r.loads||[];
 const plantBalance=loads[0]?.isPlantBalance?Number(loads[0].initial):0;
 const available=loads.reduce((sum,b)=>sum+Number(b.initial),0);
 const dispatched=available-plantBalance;
 const consumed=Number(r.total)+Number(r.totalScrap);
 return {dispatched,plantBalance,available,consumed};
}
function comparison(r){
 const raw=r?.warehouseExpectedKg;
 if(raw===undefined||raw===null||String(raw).trim()==='')return null;
 const expected=Number(raw),actual=Number(r.saldo);
 if(!Number.isFinite(expected)||expected<0||!Number.isFinite(actual))return null;
 if(r.comparisonMethod==='consumption'){
  const totals=materialTotals(r),assigned=totals.dispatched-expected;
  if(!r.loads?.length||Object.values(totals).some(v=>!Number.isFinite(v)||v<0)||assigned<0)return null;
  const delta=assigned-totals.consumed,kg=Math.abs(delta)<1e-8?0:delta;
  return {expected,actual,...totals,assigned,kg,percent:assigned>0?kg/assigned*100:null,status:kg>0?'Ahorro':kg<0?'Exceso de consumo':'Sin ahorro'};
 }
 const delta=actual-expected,kg=Math.abs(delta)<1e-8?0:delta;
 // Los pendientes anteriores conservan su base original al reintentar.
 if(r.comparisonBasis!=='assigned')return {expected,actual,kg,percent:expected>0?kg/expected*100:null,status:kg>0?'Ahorro':kg<0?'Mayor consumo':'Sin diferencia'};
 const dispatched=(r.loads||[]).reduce((total,b)=>total+Number(b.initial),0),assigned=dispatched-expected;
 if(!r.loads?.length||!Number.isFinite(dispatched)||dispatched<0||assigned<0)return null;
 return {expected,actual,dispatched,assigned,kg,percent:assigned>0?kg/assigned*100:null,status:kg>0?'Ahorro':kg<0?'Mayor consumo':'Sin diferencia'};
}
function comparisonHTML(r,details=true){
 const c=comparison(r);if(!c)return '';
 const nf=v=>new Intl.NumberFormat('es-PE',{minimumFractionDigits:1,maximumFractionDigits:1}).format(v);
 const assigned=r.comparisonBasis==='assigned';
 const base=assigned?'Ahorro ÷ kg asignados × 100.':'Diferencia respecto a la devolución prevista por Almacén.';
 const noPercent=assigned?'Los kg asignados son 0: no se calcula un porcentaje sobre cero.':'Almacén indica 0 kg: no se calcula un porcentaje sobre cero.';
 const consumption=r.comparisonMethod==='consumption'&&details?'<p>Saldo de planta adicional: <strong>'+nf(c.plantBalance)+' kg</strong> · Consumo total: <strong>'+nf(c.consumed)+' kg</strong></p>':'';
 const figures=assigned&&details?'<p>Despacho: <strong>'+nf(c.dispatched)+' kg</strong> · Devolución prevista: <strong>'+nf(c.expected)+' kg</strong> · Asignado: <strong>'+nf(c.assigned)+' kg</strong></p>':!assigned?'<p>Devolución prevista: <strong>'+nf(c.expected)+' kg</strong></p>':'';
 const highlight=details?'<strong class="comparison-value">'+c.status+': '+nf(Math.abs(c.kg))+' kg · '+(c.percent===null?'Porcentaje no disponible':nf(Math.abs(c.percent))+' %')+'</strong>':'<div class="comparison-focus"><span class="comparison-state">'+c.status+'</span><div class="comparison-numbers"><strong class="comparison-value">'+nf(Math.abs(c.kg))+' <small>kg</small></strong><strong class="comparison-percent">'+(c.percent===null?'—':nf(Math.abs(c.percent)))+' <small>%</small></strong></div></div>';
 return '<section class="warehouse-comparison '+(c.kg>0?'saving':c.kg<0?'overuse':'equal')+'"><h3>Comparación con Almacén · todo el grupo</h3>'+figures+consumption+'<p>Saldo calculado: <strong>'+nf(c.actual)+' kg</strong></p>'+highlight+'<p class="comparison-note">'+(c.percent===null?noPercent:base+(r.comparisonMethod==='consumption'?' El consumo incluye el papel utilizado del saldo de planta.':' Más saldo significa menos papel consumido.'))+'</p></section>';
}
const comparisonHeaders=['Fecha','Hora','Máquina','Registro','OP del grupo','Devolución prevista (kg)','Saldo calculado (kg)','Diferencia (kg)','Diferencia (%)','Resultado','Clave registro','Despacho total (kg)','Kg asignados','Base del porcentaje'];
function comparisonRow(r,created,jobId){
 const c=comparison(r);if(!c)return null;const stamp=dateParts(created);
 return [stamp.date,stamp.time,excelText(r.machine),excelText(r.recordId||r.group),excelText([...new Set(r.sourceOps.map(o=>o.id))].join(' / ')),c.expected,c.actual,c.kg,c.percent??'',c.status,jobId,c.dispatched??'',c.assigned??'',r.comparisonBasis==='assigned'?'Kg asignados':'Devolución prevista'];
}

const localHeaders=[...headers,'Ahorro (kg)','Ahorro (%)','Total despachado (kg)','Kg asignados'];
function localRows(r,created,jobId,pdfUrl=''){
 const c=r.savingsInRegister?comparison(r):null;
 const dispatched=materialTotals(r).dispatched;
 const assigned=Number.isFinite(dispatched)&&dispatched>=0&&r.warehouseExpectedKg!=null&&String(r.warehouseExpectedKg).trim()!==''?dispatched-Number(r.warehouseExpectedKg):NaN;
 return rows(r,created,jobId,pdfUrl).map((row,index)=>[...row,index===0&&c?c.kg:'',index===0&&c?(c.percent??''):'',
  index===0&&r.loads?.length&&Number.isFinite(dispatched)&&dispatched>=0?dispatched:'',
  index===0&&Number.isFinite(assigned)&&assigned>=0&&assigned<=dispatched?assigned:'']);
}

function filename(r,extension='pdf'){
 const clean=value=>String(value??'').replace(/["*:<>?\/\\|#%\u0000-\u001f]/g,'-').trim().replace(/[. ]+$/g,'');
 const ops=Array.from([...new Set(r.sourceOps.map(o=>clean(o.id)))].join('_')).slice(0,130).join('').replace(/[. ]+$/g,'');
 return ops+'_'+clean(r.machine).replace(/\s+/g,'').toUpperCase()+'.'+extension;
}
scope.CimagrafRecord={bobbinName,materialTotals,localHeaders,localRows,comparison,comparisonHTML,comparisonHeaders,comparisonRow,headers,numericColumns,dateParts,movements,rows,missing,labelHTML,filename};
})(typeof window==='undefined'?module.exports:window);
