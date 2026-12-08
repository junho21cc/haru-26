import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const code=readFileSync('sync.js','utf8').replace('window.haruPanel=panel','window.merge=merge;window.haruPanel=panel')
const ctx={window:{addEventListener(){}},document:{addEventListener(){},getElementById(){}},key:'test',localStorage:{getItem(){return null}},setInterval(){},structuredClone,dates:['Day 1'],prompt:()=>null}
vm.runInNewContext(code,ctx)
const merge=(...args)=>structuredClone(ctx.window.merge(...args))
const a={d0:{kg:'90'}},b={d0:{kg:'91'}},c={d0:{kg:'92'}}
assert.deepEqual(merge({},a,{d0:{min:'15'}},false),{d0:{kg:'90',min:'15'}})
assert.deepEqual(merge(a,a,b,false),b)
assert.throws(()=>merge(a,b,c,false),/conflict/)
assert.throws(()=>merge(a,b,c,true),/conflict/)
ctx.prompt=()=>'2'
assert.deepEqual(merge(a,b,c,true),c)
ctx.prompt=()=>'1'
assert.deepEqual(merge(a,b,c,true),b)
assert.deepEqual(merge({plan0:'x'},{},{plan0:'x',plan1:'y'},false),{plan1:'y'})
console.log('7 merge checks passed')
