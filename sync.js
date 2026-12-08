;(()=>{
 const marker=key+'-neon-v1'
 let stale=false, active=localStorage.getItem(marker)!==null, busy=false, timer, message=active?'동기화 확인 중':'기기 저장만 사용 중', conflict=false
 const clean=data=>Object.fromEntries(Object.entries(data).filter(([k,v])=>!/^d\d+$/.test(k)||Object.keys(v).length))
 const snap=()=>JSON.stringify(clean(db))
 const meta=()=>JSON.parse(localStorage.getItem(marker)||'{"rev":0,"base":{}}')
 function panel(){
  const el=document.getElementById('syncPanel')
  if(!el)return
  el.innerHTML='<div class="card"><b>Neon 기기 동기화</b><p role="status">'+message+'</p><small>같은 계정의 기기끼리 운동·식단·지출·통증 메모를 공유합니다. 가족 요약과 별도입니다.</small><button class="primary wide" id="syncNow">'+(active?'지금 동기화':'동기화 시작')+'</button><button class="soft wide" id="syncBackup">이 기기의 기록 백업</button></div>'
  el.querySelector('#syncNow').disabled=busy
  el.querySelector('#syncNow').onclick=()=>{if(active||confirm('기존 기록과 앞으로 입력할 기록을 내 Neon 데이터베이스에 동기화할까요?'))sync(true)}
  el.querySelector('#syncBackup').onclick=backup
  if(active){
   const off=document.createElement('button');off.className='soft wide';off.textContent='이 기기에서 동기화 중지';off.disabled=busy
   off.onclick=()=>{clearTimeout(timer);localStorage.removeItem(marker);active=false;conflict=false;status('기기 저장만 사용 중 · 서버 기록 유지')};el.firstChild.append(off)
  }
 }
 function status(s){message=s;panel()}
 async function api(doc){
  const res=await fetch('/api/records',{method:doc?'PUT':'GET',headers:{'X-Haru-Sync':'1','Content-Type':'application/json'},body:doc?JSON.stringify(doc):undefined,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)})
  if(!res.ok)throw Error(String(res.status))
  const state=await res.json()
  if(!Number.isSafeInteger(state.revision)||(!doc&&!state.records))throw Error('502')
  return state
 }
 function merge(base,local,remote,ask){
  const out=structuredClone(remote)
  const keys=(a,b)=>new Set([...Object.keys(a),...Object.keys(b)])
  function field(t,k,b,l,r,label){
   if(l===b||l===r)return
   if(r!==b){
    if(!ask)throw Error('conflict')
    const answer=prompt(label+' 값이 달라요. 기기 값은 1, 서버 값은 2를 입력하세요. 취소하면 양쪽 모두 유지합니다.\n기기: '+String(l??'없음').slice(0,90)+'\n서버: '+String(r??'없음').slice(0,90))
    if(answer==='2')return
    if(answer!=='1')throw Error('conflict')
   }
   if(l===undefined)delete t[k];else t[k]=l
  }
  for(const k of keys(base,local)){
   if(/^d\d+$/.test(k)){
    const t=out[k]??={}
    for(const f of keys(base[k]||{},local[k]||{}))field(t,f,base[k]?.[f],local[k]?.[f],remote[k]?.[f],dates[+k.slice(1)]+' · '+f)
   }else field(out,k,base[k],local[k],remote[k],k)
  }
  return clean(out)
 }
 function later(){clearTimeout(timer);timer=setTimeout(()=>sync(false),1200)}
 async function sync(manual){
  if(stale){status('다른 탭에서 수정했어요. 새로고침해 주세요.');return}
  if(busy||(!manual&&(!active||conflict)))return
  busy=true;status('서버와 비교 중…')
  try{
   const before=snap(), local=JSON.parse(before), previous=meta()
   const remote=await api()
   if(previous.rev>remote.revision)throw Error('rollback')
   if(snap()!==before){if(active)later();throw Error('changed')}
   if(stale)throw Error('stale')
   const combined=merge(previous.base,local,remote.records,manual)
   const next=JSON.stringify(combined)
   let rev=remote.revision
   if(next!==JSON.stringify(remote.records))rev=(await api({revision:rev,records:combined})).revision
   if(stale)throw Error('stale')
   const mark=()=>{localStorage.setItem(marker,JSON.stringify({rev,base:combined}));active=true;conflict=false}
   if(snap()!==before){
    const latest=JSON.parse(snap())
    const rebased=merge(local,latest,combined,false)
    localStorage.setItem(key,JSON.stringify(rebased));mark();db=rebased;d=db['d'+i]??={};later();status('추가 입력 저장 대기');return
   }
   if(next!==before){
    localStorage.setItem(key,next);db=combined;d=db['d'+i]??={};render()
   }
   mark();status('동기화 완료 · '+new Date().toLocaleTimeString('ko-KR'))
  }catch(e){
   const reasons={401:'다시 로그인하세요.',403:'소유자만 동기화할 수 있어요.',400:'입력값을 확인하세요.',409:'다른 기기에서 수정했어요. 다시 동기화하세요.',503:'Neon 서버 설정이 필요해요.',404:'동기화 서버가 연결되지 않았어요.',rollback:'서버 버전이 이전보다 낮아 중단했어요.',conflict:'두 기록이 달라요. 지금 동기화를 눌러 선택하세요.',changed:'추가 입력을 확인 중이에요.'}
   conflict=e.message==='conflict'
   status(reasons[e.message]||'연결을 확인하고 다시 시도하세요. 기기 기록은 유지됩니다.')
   if(conflict)toast('분석 메뉴에서 동기화 충돌을 확인하세요.')
  }finally{busy=false;panel()}
 }
 window.addEventListener('storage',e=>{if(e.key===key||e.key===marker){stale=true;clearTimeout(timer);status('다른 탭에서 수정했어요. 새로고침해 주세요.')}})
 window.haruPanel=panel
 window.haruChanged=()=>{if(active&&!conflict){status('기기에 저장됨 · 전송 대기');later()}}
 window.addEventListener('online',()=>sync(false))
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync(false)})
 setInterval(()=>{if(!document.hidden&&!document.activeElement?.matches('input,textarea,select'))sync(false)},90000)
 panel();if(active)sync(false)
})()
