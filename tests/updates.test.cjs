const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),os=require('node:os');
const source=fs.readFileSync(path.join(__dirname,'../updates.js'),'utf8');
function app(){
 const current='a'.repeat(40),next='b'.repeat(40),handlers={},events={},docEvents={},nodes={};
 let release={build:current,version:'5.1.35'},offline=false,saving=false,checkpointError=false,checks=0,snapshots=0,navigation=null,poll;
 const node=id=>nodes[id]??={hidden:true,disabled:false,textContent:id==='motor-version'?'Calculadora · versión 5.1.35':'',addEventListener:(type,fn)=>handlers[id+':'+type]=fn};
 const window={addEventListener:(name,fn)=>events[name]=fn,CimagrafSaveUI:{isSaving:()=>saving,checkpointForUpdate:()=>{if(checkpointError)throw Error('No se pudo conservar el grupo.');snapshots++;}}};
 const document={hidden:false,getElementById:node,querySelector:()=>({content:current}),body:{classList:{contains:()=>false}},addEventListener:(name,fn)=>docEvents[name]=fn};
 const location={href:'https://richard21ps.github.io/cimagraf-consumo-bobinas/?prueba=local',replace:url=>navigation=url};
 const requests=[];
 vm.runInNewContext(source,{window,document,location,URL,AbortController,setTimeout:()=>1,clearTimeout(){},setInterval:fn=>poll=fn,fetch:async(url,options)=>{checks++;requests.push({url:String(url),options});if(offline)throw Error('Sin conexión');return {ok:true,json:async()=>release};}});
 return {window,node,events,document,current,next,requests,release:v=>release=v,offline:v=>offline=v,saving:v=>saving=v,checkpointError:()=>checkpointError=true,click:()=>handlers['app-update-button:click'](),poll:()=>poll(),check:()=>window.CimagrafUpdates.check(),stats:()=>({checks,snapshots,navigation}),settle:async()=>{for(let i=0;i<15;i++)await Promise.resolve();}};
}
test('Detecta un commit nuevo incluso si conserva el mismo número de versión',async()=>{
 const f=app();await f.settle();assert(f.node('app-update').hidden);
 f.release({build:f.next,version:'5.1.35'});await f.check();assert(!f.node('app-update').hidden);assert(!f.node('app-update-button').disabled);
 assert.equal(f.requests[0].options.cache,'no-store');assert.equal(f.requests[0].options.credentials,'omit');
 await f.click();assert.equal(f.stats().snapshots,1);const url=new URL(f.stats().navigation);assert.equal(url.searchParams.get('actualizar'),f.next);assert.equal(url.searchParams.get('prueba'),'local');
});
test('Nunca recarga mientras se guarda; permite actualizar al terminar',async()=>{
 const f=app();await f.settle();f.release({build:f.next,version:'5.1.36'});await f.check();f.saving(true);f.events['cimagraf-save-state']();assert(f.node('app-update-button').disabled);await f.click();assert.equal(f.stats().navigation,null);assert.equal(f.stats().snapshots,0);
 f.saving(false);f.events['cimagraf-save-state']();assert(!f.node('app-update-button').disabled);await f.click();assert(f.stats().navigation);
});
test('Sin conexión, manifest inválido o fallo al conservar el borrador no se recarga',async()=>{
 const f=app();await f.settle();f.release({build:f.next,version:'5.1.36'});await f.check();f.offline(true);await f.click();assert.equal(f.stats().navigation,null);assert.match(f.node('app-update-status').textContent,/conexión/);assert.equal(f.stats().snapshots,0);
 f.offline(false);f.release({build:'http://otro-sitio',version:'5.1.36'});await f.click();assert.equal(f.stats().navigation,null);
 f.release({build:f.next,version:'5.1.36'});f.checkpointError();await f.click();assert.equal(f.stats().navigation,null);assert.match(f.node('app-update-status').textContent,/conservar/);
});
test('Verifica al volver a la ventana y no consulta periódicamente una pestaña oculta',async()=>{
 const f=app();await f.settle();const before=f.stats().checks;f.document.hidden=true;f.poll();await f.settle();assert.equal(f.stats().checks,before);
 f.document.hidden=false;f.release({build:f.next,version:'5.1.36'});await f.events.online();await f.settle();assert(!f.node('app-update').hidden);
});
test('La publicación genera un identificador común y renueva URLs de JS y CSS locales',()=>{
 const {prepareRelease}=require('../scripts/prepare-release.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'cimagraf-release-'));
 try{
  fs.writeFileSync(path.join(dir,'index.html'),'<meta name="cimagraf-build" content="__CIMAGRAF_BUILD__"><p id="motor-version">versión 5.1.35</p><script src="app.js?v=old"></script><link rel="stylesheet" href="app.css"><script src="https://cdn.example/lib.js"></script>');
  const build='1'.repeat(40);prepareRelease(dir,build);let html=fs.readFileSync(path.join(dir,'index.html'),'utf8');assert(html.includes('content="'+build+'"'));assert(html.includes('app.js?v=old&amp;build='+build));assert(html.includes('app.css?build='+build));assert(html.includes('https://cdn.example/lib.js'));assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'release.json'),'utf8')).build,build);
  prepareRelease(dir,'2'.repeat(40));html=fs.readFileSync(path.join(dir,'index.html'),'utf8');assert(!html.includes(build));assert.equal((html.match(/build=/g)||[]).length,2);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
