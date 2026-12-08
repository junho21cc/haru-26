import assert from 'node:assert/strict'
import {records,valid} from './api.mjs'
const env={HARU_OWNER_EMAIL:'owner@example.org',DATABASE_URL:'mock'}
const url='https://test.example.org/api/records'
const data={d1:{min:'25',pain:'없음',extra:'-1','time06:30':true},'buy1-0':true,plan0:'test'}
let row
async function run(_,q,[uid,body,rev]){
 assert.equal(uid,'user1')
 if(q.startsWith('SELECT'))return row
 if((q.startsWith('INSERT')&&row)||(q.startsWith('UPDATE')&&Number(rev)!==row?.revision))return
 return row={revision:(row?.revision||0)+1,payload:body}
}
function call(body,headers={},cfg=env){
 return records(new Request(url,{method:body?'PUT':'GET',headers:{'oai-authenticated-user-id':'user1','oai-authenticated-user-email':env.HARU_OWNER_EMAIL,'Content-Type':'application/json',origin:new URL(url).origin,'x-haru-sync':'1',...headers},body:JSON.stringify(body)}),cfg,run)
}
assert.equal((await call(undefined,{},{})).status,503)
assert.equal((await call(undefined,{'oai-authenticated-user-id':''})).status,401)
assert.equal((await call(undefined,{'oai-authenticated-user-email':'visitor@example.org'})).status,403)
assert.equal((await call({revision:0,records:data},{origin:'https://other.example'})).status,403)
assert.equal((await (await call()).json()).revision,0)
assert.equal((await call({revision:0,records:data})).status,200)
assert.equal((await call({revision:0,records:data})).status,409)
assert.deepEqual((await (await call()).json()).records,data)
assert.equal((await call({revision:1,records:data})).status,200)
assert.equal((await call({revision:1,records:data})).status,409)
assert.equal(valid({d1:{min:'<script>'}}),false)
console.log('11 checks passed with mock database')
