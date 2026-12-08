import {readFileSync as read, mkdirSync,writeFileSync} from 'node:fs'
const files=Object.fromEntries(['index.html','config.js','data.js','app.js','sync.js'].map(name=>['/'+name,read(name,'utf8')]))
const code=read('neon/api.mjs','utf8')+'\nconst assets='+JSON.stringify(files)+`
export default {async fetch(req,env){
  const path=new URL(req.url).pathname
  if(path==='/api/records') return records(req,env)
  const name=path==='/'?'/index.html':path
  if(!Object.hasOwn(assets,name))return new Response('Not found',{status:404})
  return new Response(assets[name],{headers:{'Content-Type':name.endsWith('html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8','Cache-Control':'private, no-cache'}})
}}`
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',code)
