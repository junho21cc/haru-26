// 기기 저장소. IndexedDB를 쓰고, 열 수 없으면 localStorage(haru-v2)를 씁니다.
// 저장 데이터: days(날짜별 하루 기록), kv의 meta(그 밖의 사용자 값), plans(운동 계획 버전), sys(스키마 버전과 이전 정보),
// sync(서버 동기화 상태: 보낼 작업, 필드별 기준 버전, 충돌. 이 기기에만 해당),
// items(엔티티 문서 { key: '{종류}:{id}', fields }. 버전 2에서 추가, domain/entities.js).
// 이전 형식 localStorage(haru26-v1)는 읽기만 하고 지우지 않습니다. 되돌리기용 원본입니다.

const DB_NAME = 'haru'
const DB_VERSION = 2
const FALLBACK_KEY = 'haru-v2'

const done = req => new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error) })
const finished = tx => new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => fail(tx.error) })

/**
 * 버전을 올릴 때 다른 탭이 예전 버전으로 열어 두고 있으면 'blocked'가 옵니다.
 * 이때 localStorage로 바꾸면 기존 기록이 없는 것처럼 보이고 새 기록이 따로 쌓이므로, 알리고 계속 기다립니다.
 * 다른 탭이 닫히면 이어서 열립니다.
 */
function openIdb({ onBlocked = () => {}, onVersionChange = () => {} } = {}) {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    // 앞선 열기 요청이 기다리는 중이면 'blocked' 없이 줄을 섭니다. 오래 걸리면 같은 안내를 띄웁니다.
    const slow = setTimeout(onBlocked, 3000)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' })
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      // 버전 2: 기존 저장소는 그대로 두고 items만 더합니다.
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'key' })
    }
    req.onsuccess = () => {
      clearTimeout(slow)
      const db = req.result
      // 다음에 새 버전이 열리려 하면 이 탭이 막지 않도록 연결을 닫습니다.
      db.onversionchange = () => { db.close(); onVersionChange() }
      ok(db)
    }
    req.onerror = () => { clearTimeout(slow); fail(req.error) }
    req.onblocked = () => onBlocked()
  })
}

function idbBackend(db) {
  return {
    kind: 'indexeddb',
    async load() {
      const tx = db.transaction(['days', 'kv', 'items'])
      const [rows, items, meta, plans, sys, sync] = await Promise.all([
        done(tx.objectStore('days').getAll()),
        done(tx.objectStore('items').getAll()),
        done(tx.objectStore('kv').get('meta')),
        done(tx.objectStore('kv').get('plans')),
        done(tx.objectStore('kv').get('sys')),
        done(tx.objectStore('kv').get('sync')),
      ])
      if (!sys) return null
      return { days: Object.fromEntries(rows.map(r => [r.date, r.values])), items: Object.fromEntries(items.map(r => [r.key, r.fields])), meta: meta || {}, plans: plans || [], sys, sync: sync || null }
    },
    async putDay(date, values) {
      const tx = db.transaction('days', 'readwrite')
      Object.keys(values).length ? tx.objectStore('days').put({ date, values }) : tx.objectStore('days').delete(date)
      await finished(tx)
    },
    async putItem(key, fields) {
      const tx = db.transaction('items', 'readwrite')
      tx.objectStore('items').put({ key, fields })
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
    async replaceAll({ days, meta, plans = [], items = {}, sys }) {
      const tx = db.transaction(['days', 'kv', 'items'], 'readwrite')
      const ds = tx.objectStore('days'), kv = tx.objectStore('kv'), is = tx.objectStore('items')
      ds.clear()
      for (const [date, values] of Object.entries(days)) if (Object.keys(values).length) ds.put({ date, values })
      is.clear()
      for (const [key, fields] of Object.entries(items)) is.put({ key, fields })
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
    async load() { const d = read(); return d && { plans: [], items: {}, sync: null, ...d } },
    async putDay(date, values) {
      const data = read()
      if (Object.keys(values).length) data.days[date] = values; else delete data.days[date]
      write(data)
    },
    async putItem(key, fields) { const data = read(); (data.items ??= {})[key] = fields; write(data) },
    async putMeta(meta) { const data = read(); data.meta = meta; write(data) },
    async putPlans(plans) { const data = read(); data.plans = plans; write(data) },
    async putSync(sync) { const data = read(); data.sync = sync; write(data) },
    async replaceAll(data) { write({ ...data, sync: read()?.sync ?? null }) },
  }
}

/**
 * 저장소를 엽니다. onStatus('saving' | 'saved' | 'error')로 저장 상태를 알립니다.
 * events.onBlocked: 다른 탭 때문에 저장소를 새 버전으로 열지 못하고 기다리는 중
 * events.onVersionChange: 다른 탭이 새 버전을 열려고 해서 이 탭의 연결을 닫음(다시 불러와야 함)
 * 쓰기는 순서대로 처리해 늦게 시작한 저장이 먼저 끝나 값을 덮지 않게 합니다.
 */
export async function openStore(onStatus = () => {}, events = {}) {
  let backend
  try {
    if (!('indexedDB' in globalThis)) throw new Error('no indexedDB')
    backend = idbBackend(await openIdb(events))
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
    putItem: (key, fields) => run(() => backend.putItem(key, structuredClone(fields))),
    putMeta: meta => run(() => backend.putMeta(structuredClone(meta))),
    putPlans: plans => run(() => backend.putPlans(structuredClone(plans))),
    putSync: sync => run(() => backend.putSync(structuredClone(sync))),
    replaceAll: data => run(() => backend.replaceAll(structuredClone(data))),
  }
}
