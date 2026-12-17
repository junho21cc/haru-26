// 기기 저장소. IndexedDB를 쓰고, 열 수 없으면 localStorage(haru-v2)를 씁니다.
// 저장 데이터: days(날짜별 하루 기록), kv의 meta(그 밖의 사용자 값), plans(운동 계획 버전), sys(스키마 버전과 이전 정보),
// sync(서버 동기화 상태: 보낼 작업, 필드별 기준 버전, 충돌. 이 기기에만 해당).
// 이전 형식 localStorage(haru26-v1)는 읽기만 하고 지우지 않습니다. 되돌리기용 원본입니다.

const DB_NAME = 'haru'
const DB_VERSION = 1
const FALLBACK_KEY = 'haru-v2'

const done = req => new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error) })
const finished = tx => new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => fail(tx.error) })

function openIdb() {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' })
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
    }
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
    req.onblocked = () => fail(new Error('blocked'))
  })
}

function idbBackend(db) {
  return {
    kind: 'indexeddb',
    async load() {
      const tx = db.transaction(['days', 'kv'])
      const [rows, meta, plans, sys, sync] = await Promise.all([
        done(tx.objectStore('days').getAll()),
        done(tx.objectStore('kv').get('meta')),
        done(tx.objectStore('kv').get('plans')),
        done(tx.objectStore('kv').get('sys')),
        done(tx.objectStore('kv').get('sync')),
      ])
      if (!sys) return null
      return { days: Object.fromEntries(rows.map(r => [r.date, r.values])), meta: meta || {}, plans: plans || [], sys, sync: sync || null }
    },
    async putDay(date, values) {
      const tx = db.transaction('days', 'readwrite')
      Object.keys(values).length ? tx.objectStore('days').put({ date, values }) : tx.objectStore('days').delete(date)
      await finished(tx)
    },
    async putMeta(meta) {
      const tx = db.transaction('kv', 'readwrite')
      tx.objectStore('kv').put(meta, 'meta')
      await finished(tx)
    },
    async putPlans(plans) {
      const tx = db.transaction('kv', 'readwrite')
      tx.objectStore('kv').put(plans, 'plans')
      await finished(tx)
    },
    async putSync(sync) {
      const tx = db.transaction('kv', 'readwrite')
      tx.objectStore('kv').put(sync, 'sync')
      await finished(tx)
    },
    /** 한 트랜잭션으로 전체를 바꿉니다. 실패하면 아무것도 바뀌지 않습니다. */
    async replaceAll({ days, meta, plans = [], sys }) {
      const tx = db.transaction(['days', 'kv'], 'readwrite')
      const ds = tx.objectStore('days'), kv = tx.objectStore('kv')
      ds.clear()
      for (const [date, values] of Object.entries(days)) if (Object.keys(values).length) ds.put({ date, values })
      kv.put(meta, 'meta')
      kv.put(plans, 'plans')
      kv.put(sys, 'sys')
      await finished(tx)
    },
  }
}

function localBackend() {
  const read = () => JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null')
  const write = data => localStorage.setItem(FALLBACK_KEY, JSON.stringify(data))
  return {
    kind: 'localstorage',
    async load() { const d = read(); return d && { plans: [], sync: null, ...d } },
    async putDay(date, values) {
      const data = read()
      if (Object.keys(values).length) data.days[date] = values; else delete data.days[date]
      write(data)
    },
    async putMeta(meta) { const data = read(); data.meta = meta; write(data) },
    async putPlans(plans) { const data = read(); data.plans = plans; write(data) },
    async putSync(sync) { const data = read(); data.sync = sync; write(data) },
    async replaceAll(data) { write({ ...data, sync: read()?.sync ?? null }) },
  }
}

/**
 * 저장소를 엽니다. onStatus('saving' | 'saved' | 'error')로 저장 상태를 알립니다.
 * 쓰기는 순서대로 처리해 늦게 시작한 저장이 먼저 끝나 값을 덮지 않게 합니다.
 */
export async function openStore(onStatus = () => {}) {
  let backend
  try {
    if (!('indexedDB' in globalThis)) throw new Error('no indexedDB')
    backend = idbBackend(await openIdb())
  } catch {
    backend = localBackend()
  }
  let queue = Promise.resolve(), pending = 0
  const run = fn => {
    pending++
    onStatus('saving')
    const p = queue.then(fn)
    queue = p.then(() => {
      if (--pending === 0) onStatus('saved')
    }, err => {
      pending--
      onStatus('error', err)
      throw err
    })
    queue = queue.catch(() => {})
    return p
  }
  return {
    kind: backend.kind,
    load: () => backend.load(),
    putDay: (date, values) => run(() => backend.putDay(date, structuredClone(values))),
    putMeta: meta => run(() => backend.putMeta(structuredClone(meta))),
    putPlans: plans => run(() => backend.putPlans(structuredClone(plans))),
    putSync: sync => run(() => backend.putSync(structuredClone(sync))),
    replaceAll: data => run(() => backend.replaceAll(structuredClone(data))),
  }
}
