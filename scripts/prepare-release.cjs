/* Metadatos y URLs de recursos propios para la publicación de GitHub Pages. */
const fs=require('node:fs'),path=require('node:path');
function prepareRelease(root,build){
 if(!/^[0-9a-f]{40}$/i.test(build||''))throw Error('Falta un identificador válido de publicación.');
 const file=path.join(root,'index.html');let html=fs.readFileSync(file,'utf8');
 const version=html.match(/id="motor-version"[^>]*>[^<]*versión (\d+\.\d+\.\d+)/)?.[1];
 if(!version||!html.includes('name="cimagraf-build"'))throw Error('Faltan los metadatos de versión de la calculadora.');
 html=html.replace(/(<meta name="cimagraf-build" content=")[^"]*(">)/,(_,prefix,end)=>prefix+build+end);
 html=html.replace(/(<(?:script|link)\b[^>]*\b(?:src|href)=)(["'])([^"']+)\2/g,(all,prefix,quote,url)=>{
  if(/^(?:[a-z]+:|\/\/|#)/i.test(url))return all;
  const value=new URL(url.replace(/&amp;/g,'&'),'https://local.invalid/');value.searchParams.set('build',build);
  const originalPath=url.split(/[?#]/)[0];
  return prefix+quote+originalPath+(value.search+value.hash).replace(/&/g,'&amp;')+quote;
 });
 fs.writeFileSync(file,html);
 const release={build,version};fs.writeFileSync(path.join(root,'release.json'),JSON.stringify(release)+'\n');return release;
}
module.exports={prepareRelease};
if(require.main===module)prepareRelease(path.resolve(__dirname,'..'),process.env.GITHUB_SHA);
