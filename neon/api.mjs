// Only for a Sites Worker behind the authenticated Sites gateway.
const reply = (status, data) => Response.json(data, {
  status, headers: {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'}
})
const read = 'SELECT revision,payload,updated_at FROM public.haru26_records WHERE owner_id=$1'
const create = 'INSERT INTO public.haru26_records(owner_id,revision,payload) VALUES ($1,1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING revision,updated_at'
const update = 'UPDATE public.haru26_records SET payload=$2::jsonb, revision=revision+1, updated_at=now() WHERE owner_id=$1 AND revision=$3::integer RETURNING revision,updated_at'
async function sql(url, query, params) {
  const u = new URL(url)
  if (!['postgres:','postgresql:'].includes(u.protocol) || !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(u.hostname)) throw Error()
  const result = await fetch('https://'+u.hostname.replace(/-pooler\./,'.')+'/sql', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json','Neon-Connection-String':url,'Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},
    body:JSON.stringify({query,params})
  })
  if (!result.ok) throw Error()
  const {rows} = await result.json()
  if (!Array.isArray(rows)) throw Error()
  return rows[0]
}
export function valid(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  return Object.entries(data).every(([k,v])=>{
    if (/^plan[0-5]$/.test(k)) return typeof v==='string' && v.length<=4000
    if (/^buy\d{1,2}-\d{1,2}$/.test(k)) return typeof v==='boolean'
    if (!/^d\d{1,3}$/.test(k)||+k.slice(1)>181||!v||typeof v!=='object'||Array.isArray(v)) return false
    return Object.entries(v).every(([name,s])=>{
      if(!/^[a-zA-Z][a-zA-Z0-9:]{0,36}$/.test(name)||['constructor','prototype'].includes(name))return false
      if(['pain','memo'].includes(name))return typeof s==='string'&&s.length<=4000
      if(name==='extra')return /^(-1|[0-7])$/.test(String(s))
      return typeof s==='boolean'||(typeof s==='string'&&s.length<32&&/^(?:\d+(?:\.\d+)?|\.\d+)?$/.test(s))
    })
  })
}
export async function records(req,env,run=sql) {
  const uid=req.headers.get('oai-authenticated-user-id')
  const email=req.headers.get('oai-authenticated-user-email')
  if(!uid||!email)return reply(401,{})
  if(!env.HARU_OWNER_EMAIL||!env.DATABASE_URL)return reply(503,{})
  if(email.toLowerCase()!==env.HARU_OWNER_EMAIL.toLowerCase())return reply(403,{})
  if(req.headers.get('x-haru-sync')!=='1')return reply(403,{})
  try{
    if(req.method==='GET'){
      const row=await run(env.DATABASE_URL,read,[uid])
      if(!row)return reply(200,{revision:0,records:{}})
      const data=typeof row.payload==='string'?JSON.parse(row.payload):row.payload
      if(!valid(data))throw Error()
      return reply(200,{revision:Number(row.revision),records:data,updated:row.updated_at})
    }
    if(req.method!=='PUT')return reply(405,{})
    if(req.headers.get('origin')!==new URL(req.url).origin)return reply(403,{})
    if(!req.headers.get('content-type')?.startsWith('application/json'))return reply(415,{})
    if(Number(req.headers.get('content-length'))>1500000)return reply(413,{})
    const body=await req.text()
    if(body.length>1500000)return reply(413,{})
    let doc
    try{doc=JSON.parse(body)}catch{return reply(400,{})}
    const {revision,records}=doc||{}
    if(!Number.isSafeInteger(revision)||revision<0||!valid(records))return reply(400,{})
    const params=[uid,JSON.stringify(records)]
    if(revision)params.push(String(revision))
    const row=await run(env.DATABASE_URL,revision?update:create,params)
    return row?reply(200,{revision:Number(row.revision),updated:row.updated_at}):reply(409,{})
  }catch{return reply(502,{})}
}
