const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
// Ejecuta la función de producción, sin mantener una copia del motor.
const start = html.indexOf('function validate(', html.indexOf('const EPS='));
const source = html.slice(start, html.indexOf('\nfunction table(', start));
const removalSource=html.slice(html.indexOf('function coreTareFor('),start);
function calculate(meters, bobbins, paper='Otro papel', gsm=70, machine='') {
  // Estos escenarios fijan el METRAJE TOTAL para aislar la regresión de masa y
  // asignación. Las pruebas process.test.cjs verifican producción y extras por separado.
  const splices=Math.max(meters.length,bobbins.length);
  const context = {ops: meters.map((m,i)=>({id:'OP'+i,books:m-20*(1+(i===meters.length-1?splices-meters.length:0)),copies:1,advance:1000,setupBooks:0,calibration:false,stops:0})),
    rolls: bobbins.map(([kg,width,scrap=0,coreGross=0,coreTare=''],i)=>({id:'Bobina '+(i+1),kg,width,scrap,coreGross,coreTare})),
    $: id=>({value:id==='multi-gsm'?String(gsm):paper}), numeric:Number,
    nf:String,machine};
  vm.createContext(context);
  return vm.runInContext(removalSource+source+';validate(machine)',context);
}
function near(actual, expected) {assert.ok(Math.abs(actual-expected)<1e-7, `${actual} != ${expected}`);}
let count=0;
function test(name, run) {run(); count++; console.log('OK '+name);}
test('Una OP / una bobina: papel retirado una vez',()=>{const r=calculate([1000],[[200,1000,10]]);near(r.total,70);near(r.saldo,120);near(r.totalScrap,10);});
test('Varias OP / una bobina',()=>{const r=calculate([400,600],[[200,1000,10]]);near(r.sums[0].kg,28);near(r.sums[1].kg,42);near(r.saldo,120);});
test('Una OP / varias bobinas con anchos distintos',()=>{const r=calculate([2000],[[75,1000,5],[200,500,10]]);near(r.total,105);near(r.loads[0].left,0);near(r.loads[1].left,155);near(r.totalScrap,15);});
test('Varias OP / varias bobinas con anchos distintos',()=>{const r=calculate([600,1400],[[75,1000,5],[200,500,10]]);near(r.sums[0].kg,42);near(r.sums[1].kg,63);near(r.saldo,155);assert.equal(r.details.length,3);});
test('Saldo cero permitido',()=>{const r=calculate([1000],[[80,1000,10]]);near(r.saldo,0);assert.ok(r.saldo>=0);});
test('Saldo 100 permitido',()=>{const r=calculate([1000],[[180,1000,10]]);near(r.saldo,100);assert.ok(r.saldo>=0);});
test('Saldo inferior a 100 se conserva y permite',()=>{const r=calculate([1000],[[179,1000,10]]);near(r.saldo,99);assert.ok(!Object.hasOwn(r,'returnViolations'));});
test('Material insuficiente',()=>assert.throws(()=>calculate([1001],[[80,1000,10]]),/Material insuficiente/));
test('Merma superior al peso',()=>assert.throws(()=>calculate([1000],[[80,1000,81]]),/no pued.*superar/));
test('Merma negativa',()=>assert.throws(()=>calculate([1000],[[200,1000,-1]]),/mayor o igual/));
test('Bobina no utilizada no suma devolución',()=>{const r=calculate([1000],[[200,1000,10],[300,500]]);near(r.saldo,120);assert.equal(r.usedRolls.length,1);});
test('Balance de masa y metraje por movimiento',()=>{const r=calculate([600,1400],[[75,1000,5],[200,500,10]]);for(const b of r.usedRolls)near(b.initial,b.scrap+b.used+b.left);near(r.details.reduce((s,d)=>s+d.metros,0),2000);});
assert.match(html, /<details id="multi-calculation-details" class="multi-calculation-details">/);
assert.ok(html.indexOf('id="multi-register"')>html.indexOf('</details>',html.indexOf('id="multi-calculation-details"')));
test('Tres bobinas: dos agotadas y una con saldo',()=>{const r=calculate([3000],[[75,1000,5],[45,500,10],[200,700,10]]);near(r.loads[0].left,0);near(r.loads[1].left,0);near(r.loads[2].left,141);near(r.saldo,141);near(r.total,154);});
const renderStart=html.indexOf('function renderRollUsage(r){');
const renderSource=html.slice(renderStart,html.indexOf('\nfunction show(){',renderStart));
const numberFormatSource=html.match(/const nf=x=>[^;]+;/)[0];
function render(r){const targets={};const rolls=r?r.loads:[{}];const context={$:id=>id==='multi-paper'?{value:'Otro papel'}:targets[id]??(targets[id]={innerHTML:''}),rolls,EPS:1e-8,numeric:x=>x===''?NaN:Number(x),escapeHtml:s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),r};vm.createContext(context);vm.runInContext(numberFormatSource+removalSource+renderSource+';renderRollUsage(r)',context);return Object.values(targets).map(t=>t.innerHTML).join('');}

test('Gráfico: saldos reales de las tres bobinas',()=>{const output=render(calculate([3000],[[75,1000,5],[45,500,10],[200,700,10]]));assert.equal((output.match(/usage-empty/g)||[]).length,2);assert.match(output,/141[.]0 <small>kg/);assert.match(output,/lonjas, sobrante neto y proceso 10[.]0 kg/);assert.match(output,/Saldo/);assert.match(output,/Producción/);});
test('Gráfico: bobina sin utilizar y saldo pequeño sin bloqueo',()=>{const output=render(calculate([1000],[[179,1000,10],[300,500]]));assert.doesNotMatch(output,/Envío bloqueado|REVISAR/);assert.match(output,/Disponible/);assert.match(output,/300[.]0 <small>kg/);assert.match(output,/No suma a la devolución/);});
test('Gráfico: datos pendientes no muestran saldos anteriores',()=>assert.match(render(null),/Por calcular/));
test('Sintaxis de ambos scripts',()=>{for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);});
assert.doesNotMatch(html,/id="multi-total-(meters|consumption|scrap)"/);
test('Redondeo visual a un decimal conserva saldo real sin mínimo',()=>{const r=calculate([1000],[[180.04,1000,10.05]]);near(r.saldo,99.99);assert.ok(!Object.hasOwn(r,'returnViolations'));assert.match(render(r),/100[.]0 <small>kg/);assert.match(render(r),/CON SALDO/);});
test('Resumen de bobinas bajo el total, fuera de las filas de entrada',()=>{assert.match(html,/id="multi-roll-usage"/);assert.doesNotMatch(html,/class="bobbin-visual"/);assert.ok(html.indexOf('id="multi-roll-usage"')>html.indexOf('id="multi-delivery"'));assert.ok(html.indexOf('id="multi-roll-usage"')<html.indexOf('id="multi-delivery-status"'));});

const printStart=html.indexOf('function buildPrintSummary(r,stamp,archived=false){');
const printSource=html.slice(printStart,html.indexOf('function preparePrintSummary(){',printStart));
const tableStart=html.indexOf('function table(headers,rows){',html.indexOf('const EPS='));
const tableSource=html.slice(tableStart,html.indexOf('function renderRollUsage(r){',tableStart));
function printReport(r){const c={r,escapeHtml:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')};vm.createContext(c);return vm.runInContext(numberFormatSource+tableSource+printSource+";buildPrintSummary(r,'Fecha de prueba')",c);}
test('Impresión: varias OP comparten bobina sin duplicar saldo final',()=>{const r=calculate([400,600],[[200,1000,10]]);const output=printReport(r);assert.match(output,/26[.]6/);assert.match(output,/40[.]6/);assert.match(output,/162[.]0/);assert.match(output,/TOTAL A ENTREGAR AL ALMACÉN <strong>120[.]0 kg/);});
test('Impresión: OP que usa varias bobinas incluye agotadas y saldo final',()=>{const output=printReport(calculate([2000],[[75,1000,5],[200,500,10]]));assert.match(output,/Bobina 1/);assert.match(output,/Bobina 2/);assert.match(output,/TOTAL A ENTREGAR AL ALMACÉN <strong>155[.]0 kg/);});
test('Impresión: separa bobinas sin utilizar de la devolución y escapa identificadores',()=>{const r=calculate([1000],[[200,1000,10],[300,500]]);r.group='<img src=x>';r.details[0].op='<script>';const output=printReport(r);assert.doesNotMatch(output.split('class="print-bobbin-lots"')[0],/Bobina 2/);assert.doesNotMatch(output,/<img src=x>|<script>/);assert.match(output,/&lt;script&gt;/);});
test('Impresión disponible fuera del desglose, sin enviar a Forms',()=>{assert.ok(html.indexOf('id="multi-print"')<html.indexOf('id="multi-calculation-details"'));const listener=html.slice(html.indexOf("$('multi-print').addEventListener"),html.indexOf("window.addEventListener('beforeprint'"));assert.match(listener,/window[.]print/);assert.doesNotMatch(listener,/forms|fetch|submit/);});
test('Sin mensajes ni controles de devolución mínima en cálculo, gráfica o impresión',()=>{assert.doesNotMatch(html,/MIN_RETURN_PER_BOBINA|returnViolations|100 kg|Envío bloqueado: cada bobina/);const output=printReport(calculate([1000],[[179,1000,10]]));assert.match(output,/TOTAL A ENTREGAR AL ALMACÉN <strong>99[.]0 kg/);assert.doesNotMatch(output,/print-review/);});
test('Logo PNG integrado e idéntico en calculadora e impresión',()=>{const logo=html.match(/class="brand-logo" src="(data:image\/png;base64,[^"]+)"/)[1];const printed=printReport(calculate([1000],[[179,1000,10]]));assert.ok(printed.includes('class="print-logo" src="'+logo+'"'));assert.equal(Buffer.from(logo.split(',')[1],'base64').subarray(1,4).toString(),'PNG');});

test('Sobrante con tuco: resta solo papel y suma retiro una vez',()=>{const r=calculate([1000],[[200,1000,10,25,5]]);near(r.loads[0].corePaper,20);near(r.totalScrap,30);near(r.saldo,100);near(r.loads[0].initial,r.loads[0].used+r.loads[0].scrap+r.loads[0].left);assert.match(render(r),/Descuentos/);assert.match(render(r),/31[.]4 <small>kg/);});
test('Sobrante sin tara: saldo pendiente, nunca se inventa el cartón',()=>{assert.throws(()=>calculate([1000],[[200,1000,10,25,'']]),/Saldo pendiente/);const targets={};const c={rolls:[{id:'Bobina 1',scrap:10,coreGross:25,coreTare:''}],r:null,$:id=>id==='multi-paper'?{value:'Otro papel'}:targets[id]??(targets[id]={innerHTML:''}),numeric:x=>x===''?NaN:Number(x),escapeHtml:String,EPS:1e-8};vm.createContext(c);vm.runInContext(numberFormatSource+removalSource+renderSource+';renderRollUsage(r)',c);const output=targets['multi-roll-usage'].innerHTML;assert.match(output,/FALTA TARA/);assert.match(output,/35[.]0 <small>kg/);assert.match(output,/incluye cartón/);assert.match(output,/Saldo <b>— kg/);});
test('Tara no puede superar sobrante y suma no supera peso disponible',()=>{assert.throws(()=>calculate([1000],[[200,1000,10,25,26]]),/tuco vacío/);assert.throws(()=>calculate([1000],[[100,1000,50,80,5]]),/no pueden superar/);});
test('Sobrantes y anchos distintos conservan metraje y masa',()=>{const r=calculate([600,1400],[[80,1000,5,10,5],[200,500,10,20,5]]);near(r.loads[0].left,0);near(r.loads[1].left,140);near(r.total,105);near(r.totalScrap,35);for(const b of r.usedRolls)near(b.initial,b.used+b.scrap+b.left);});
test('Impresión destaca ancho junto a material y gramaje',()=>{const r=calculate([2000],[[75,1000,5],[200,500,10]]);const output=printReport(r);assert.match(output,/print-material-strip/);assert.match(output,/ANCHO/);assert.match(output,/Varios anchos/);assert.match(output,/1,000[.]0 mm/);assert.match(output,/500[.]0 mm/);assert.doesNotMatch(output,/<th>Ancho \(mm\)<\/th>/);});
const materialStart=html.indexOf('function sortMaterialEntries(');
const materialSource=html.slice(materialStart,html.indexOf('function updateCatalog(',materialStart));
test('Materiales: Bond, Book Cream y gramajes de menor a mayor',()=>{const c={entries:[{name:'Book Cream',gsm:90},{name:'Bond',gsm:120},{name:'Bond',gsm:60},{name:'Book Cream',gsm:70},{name:'Couche',gsm:150}]};vm.createContext(c);const ordered=vm.runInContext(materialSource+';sortMaterialEntries(entries)',c);assert.equal(ordered.map(e=>e.name+':'+e.gsm).join('|'),'Bond:60|Bond:120|Book Cream:70|Book Cream:90|Couche:150');});

test('Tara Bond: referencia 480 mm y proporción por ancho',()=>{for(const [width,tare] of [[480,.990],[240,.495],[960,1.980]]){const r=calculate([100],[[200,width,10,25]],'Bond');near(r.loads[0].coreTare,tare);near(r.loads[0].corePaper,25-tare);near(r.saldo,200-10-25+tare-100*width*70/1e6);}});
test('Tara Book Cream: todos los gramajes y tipos por ancho',()=>{for(const paper of ['Book Cream','Book Cream 70','Book Cream Premium'])for(const gsm of [60,70,90,120])for(const [width,tare] of [[640,1.702],[320,.851],[480,1.2765]]){const r=calculate([100],[[200,width,10,25]],paper,gsm);near(r.loads[0].coreTare,tare);near(r.totalScrap,35-tare);}});
test('Sin sobrante no descuenta tara; tara automática prevalece sobre dato viejo',()=>{near(calculate([100],[[200,480,0,0]],'Bond').loads[0].coreTare,0);near(calculate([100],[[200,480,0,10,99]],'Bond').loads[0].coreTare,.990);});
test('Sobrante menor que tara se rechaza; tuco vacío deja cero papel',()=>{assert.throws(()=>calculate([100],[[200,480,0,.5]],'Bond'),/debe ser igual o mayor/);near(calculate([100],[[200,480,0,.990]],'Bond').loads[0].corePaper,0);});
test('Tara y retiros con varias OP y anchos conservan masa',()=>{const r=calculate([600,1400],[[80,1000,5,10],[200,500,10,20]],'Book Cream');for(const b of r.loads)near(b.initial,b.used+b.retired+b.corePaper+b.left);near(r.details.reduce((s,d)=>s+d.metros,0),2000);assert.match(printReport(r),/TOTAL A ENTREGAR/);});

const noteStart=html.indexOf('function coreTareControls(');
const noteSource=html.slice(noteStart,html.indexOf('function redraw(){',noteStart));
test('La tara automática no muestra un aviso; sin referencia se pide el peso manual',()=>{const note={innerHTML:'',hidden:false,querySelector:()=>null};const roll={width:480,coreGross:25};let paper='Bond';const c={rolls:[roll],root:{querySelector:()=>note},$:()=>({value:paper}),numeric:Number,field:label=>label};vm.createContext(c);vm.runInContext(removalSource+noteSource+';refreshCoreTareNotes()',c);assert.equal(note.hidden,true);assert.equal(note.innerHTML,'');paper='Otro papel';vm.runInContext('refreshCoreTareNotes()',c);assert.equal(note.hidden,false);assert.match(note.innerHTML,/Tuco vacío/);roll.coreGross=0;vm.runInContext('refreshCoreTareNotes()',c);assert.equal(note.hidden,true);});

test('Impresión compacta muestra descuentos y saldo sin parámetros ni motivos',()=>{const r=calculate([1000],[[200,1000,10]]);r.usedRolls[0].problems=['<Daño>'];r.usedRolls[0].areas=['Almacén'];const output=printReport(r);assert.doesNotMatch(output,/Motivos de las lonjas|Áreas involucradas|Parámetros por OP|Libros set up|Copias/);assert.match(output,/Descuentos/);assert.equal(r.usedRolls[0].problems[0],'<Daño>');near(r.saldo,120);});


test('Resumen incluye máquina e ID sin cambiar kg ni tablas',()=>{const r=calculate([1000],[[200,1000,10]]);r.machine='Kirin 4C';r.recordId='KIRIN 4C-0001';const out=printReport(r);assert.match(out,/Máquina: Kirin 4C/);assert.match(out,/Registro: KIRIN 4C-0001/);assert.match(out,/TOTAL A ENTREGAR AL ALMACÉN <strong>120[.]0 kg/);});

console.log(`${count} pruebas correctas y estructura del desglose verificada.`);

test('Las lonjas no generan motivos ni áreas automáticamente en ninguna máquina',()=>{
 for(const machine of ['kirin-1c','kirin-4c']){
  const r=calculate([1000],[[200,1000,10]],'Otro papel',70,machine);
  assert.equal(r.loads[0].problems.length,0);assert.equal(r.loads[0].areas.length,0);
  near(r.loads[0].retired,10);
 }
});

test('La rueda no modifica campos numéricos enfocados y permite desplazar el resto de la página',()=>{
 const start=html.indexOf("document.addEventListener('wheel'");
 const source=html.slice(start,html.indexOf("root.addEventListener('input'",start));
 let handler,options;const input={},document={activeElement:input,addEventListener:(type,fn,config)=>{assert.equal(type,'wheel');handler=fn;options=config;}};
 vm.runInNewContext(source,{document});let blocked=0;
 handler({target:{closest:()=>input},preventDefault:()=>blocked++});assert.equal(blocked,1);
 document.activeElement={};handler({target:{closest:()=>input},preventDefault:()=>blocked++});assert.equal(blocked,1);
 handler({target:{closest:()=>null},preventDefault:()=>blocked++});assert.equal(blocked,1);
 assert.equal(options.passive,false);assert.equal(options.capture,true);
});
test('Las filas de bobinas ya no construyen motivos ni áreas de lonjas',()=>{
 const start=html.indexOf('function rollHTML('),end=html.indexOf('function redraw(){',start);
 const source=html.slice(start,end);
 assert.doesNotMatch(source,/problemControls|roll-problems|data-area|data-problem/);
 assert.match(source,/Lonjas \(kg\)/);
});
const cancelStart=html.indexOf('function blankOp()'),cancelEnd=html.indexOf('\nfunction rollHTML(',cancelStart);
const cancelSource=html.slice(cancelStart,cancelEnd);
test('Cancelar OP limpia solo su fila y la deja fuera del grupo guardable',()=>{
 const ops=[{id:'D-CANCELADA',books:'500',copies:'92',advance:'200',setupBooks:'2',calibration:true,stops:'4'},{id:'D-SE-CONSERVA',books:'250',copies:'80',advance:'180',setupBooks:'0',calibration:false,stops:'0'}];
 let approved=true,prompt='',dirty=0,redraws=0,scheduled=0,persisted=0,focused=0;
 const context={ops,window:{CimagrafSaveUI:{isSaving:()=>false,blocked:()=>false},confirm:text=>{prompt=text;return approved;}},$:(id)=>({textContent:'',hidden:true}),markDirty:()=>dirty++,redraw:()=>redraws++,scheduleAuto:()=>scheduled++,root:{dispatchEvent:()=>persisted++,querySelector:()=>({focus:()=>focused++})},Event:class{constructor(type,options){this.type=type;this.bubbles=options.bubbles;}}};
 vm.createContext(context);
 const cancelled=vm.runInContext(cancelSource+';cancelOp(0)',context);
 assert.equal(cancelled,true);assert.equal(ops.length,2);assert.equal(ops[0].id,'');assert.equal(ops[0].books,'');assert.equal(ops[1].id,'D-SE-CONSERVA');
 assert.equal(vm.runInContext('opHasData(ops[0])',context),false);assert.match(prompt,/no aparecerá en el cálculo, Excel ni PDF/);
 assert.equal(dirty,1);assert.equal(redraws,1);assert.equal(scheduled,1);assert.equal(persisted,1);assert.equal(focused,1);
 assert.doesNotMatch(html,/data-cancel-op=/);assert.match(html,/id="cancel-op-open"/);assert.match(html,/Cancelar OP/);
 approved=false;const prior=JSON.stringify(ops),second=vm.runInContext('cancelOp(1)',context);assert.equal(second,false);assert.equal(JSON.stringify(ops),prior);
});
test('Cancelar OP se bloquea si ya empezó o se confirmó un guardado',()=>{
 const ops=[{id:'D123',books:'500',copies:'92',advance:'200',setupBooks:'0',calibration:false,stops:'0'}];let confirms=0;
 const context={ops,window:{CimagrafSaveUI:{isSaving:()=>false,blocked:()=>true},confirm:()=>{confirms++;return true;}},$:()=>({textContent:'',hidden:true}),markDirty(){},redraw(){},scheduleAuto(){},root:{dispatchEvent(){},querySelector(){return null;}},Event:class{}};
 vm.createContext(context);assert.equal(vm.runInContext(cancelSource+';cancelOp(0)',context),false);assert.equal(ops[0].id,'D123');assert.equal(confirms,0);
});

test('Cancelar OP se ubica junto a Configurar equipo y permite elegir entre varias OP',()=>{
 const toolbar=html.slice(html.indexOf('<section class="machine-toolbar"'),html.indexOf('<div class="multi-layout"'));
 assert.match(toolbar,/id="cancel-op-open"/);assert.match(toolbar,/id="machine-setup"/);
 const source=html.slice(html.indexOf('function openCancelOp(){'),html.indexOf('function rollHTML('));
 const targets={};let shown=0,focused=0,cancelled=[];
 const ops=[{id:'D1'},{id:''},{id:'D3'}];
 const context={ops,window:{CimagrafSaveUI:{isSaving:()=>false,blocked:()=>false}},$:id=>targets[id]??(targets[id]={innerHTML:'',showModal(){shown++;},focus(){focused++;}}),opHasData:o=>!!o.id,escapeHtml:String,cancelOp:i=>cancelled.push(i)};
 vm.createContext(context);vm.runInContext(source+';openCancelOp()',context);
 assert.equal(shown,1);assert.equal(focused,1);assert.match(targets['cancel-op-select'].innerHTML,/value="0">OP 1 · D1/);assert.match(targets['cancel-op-select'].innerHTML,/value="2">OP 3 · D3/);assert.doesNotMatch(targets['cancel-op-select'].innerHTML,/value="1"/);assert.equal(cancelled.length,0);
 ops[0].id='';vm.runInContext('openCancelOp()',context);assert.deepEqual(cancelled,[2]);
 ops[2].id='';vm.runInContext('openCancelOp()',context);assert.match(targets['multi-error'].textContent,/No hay una OP/);
 context.window.CimagrafSaveUI.blocked=()=>true;ops[0].id='D1';vm.runInContext('openCancelOp()',context);assert.match(targets['multi-error'].textContent,/guardado iniciado o confirmado/);assert.equal(cancelled.length,1);
});
