// Build a single-file local copy with no web server or package installation.
import {readFileSync,writeFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {createHash} from 'node:crypto'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const data=file=>'data:image/svg+xml;base64,'+Buffer.from(read(file)).toString('base64')
const digest=value=>"'sha256-"+createHash('sha256').update(value).digest('base64')+"'"
const css=read('style.css').replace('layers.svg',data('layers.svg'))
function source(name) {
  const s=read(name+'.mjs').replace("get('lang')==='tr'","get('lang')!=='en'").replace(/^import \{([^}]+)\} from '\.\/(\w+)\.mjs'/gm,(_,keys,id)=>
    'const {'+keys.replace(' as ',': ')+'} = mod_'+id)
  const names=[...s.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(m=>m[1])
  return 'const mod_'+name+'=(()=>{\n'+s.replace(/^export /gm,'')+'\nreturn {'+names.join(',')+'}\n})();\n'
}
const js=['rpc','model','consensus','validators','app'].map(source).join('')
if(/<\/script/i.test(js)||/<\/style/i.test(css)) throw Error('Unexpected HTML in source')
new Script(js) // Syntax check only, without executing the bundle.
const html=read('index.html').replace('mark.svg',data('mark.svg'))
  .replace('lang="en"','lang="tr"')
  .replace("script-src 'self'; style-src 'self';",'script-src '+digest(js)+'; style-src '+digest(css)+'; img-src data:;')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="app.mjs"></script>','')
  .replace('</body>',()=>'<script>'+js+'</script></body>')
  .replace(/<a class="outline"[^>]*id="source"[^>]*>[^<]*<\/a>/,'')
writeFileSync(new URL('../GenLayer-Explorer.html',import.meta.url),html,{flag:process.argv.includes('--replace')?'w':'wx'})
