// 영수증 사진 저장소. 기록 DB(haru)와 따로 둔 IndexedDB(haru-files)입니다.
// 사진은 이 기기에만 저장하고 서버로 보내지 않습니다(개인정보가 많은 사진을 밖으로 보내지 않기 위해).
// 백업 파일에는 사용자가 "영수증 사진까지 받기"를 눌렀을 때만 넣습니다.
// 기록 DB의 버전을 올리지 않으므로 여러 탭이 열려 있어도 막히지 않습니다.

const DB = 'haru-files', VERSION = 1, STORE = 'receipts'
let opening = null

const done = req => new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error) })

function open() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('no indexedDB'))
  opening ??= new Promise((ok, fail) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'key' }) }
    req.onsuccess = () => ok(req.result)
    req.onerror = () => { opening = null; fail(req.error) }
  })
  return opening
}

async function run(mode, fn) {
  const db = await open()
  const tx = db.transaction(STORE, mode)
  const result = await done(fn(tx.objectStore(STORE)))
  await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => fail(tx.error) })
  return result
}

/** 이 기기에 영수증이 있는 거래 키 목록. 열 수 없으면 null(영수증을 쓸 수 없음) */
export const receiptKeys = () => run('readonly', s => s.getAllKeys()).catch(() => null)
/** { key, blob, at, width, height } */
export const getReceipt = key => run('readonly', s => s.get(key))
export const putReceipt = (key, blob, meta = {}) => run('readwrite', s => s.put({ key, blob, at: new Date().toISOString(), ...meta }))
/** 모든 영수증 [{ key, blob, at, width, height }]. 사진 내용은 필요할 때 디스크에서 읽습니다. */
export const allReceipts = () => run('readonly', s => s.getAll())
export const removeReceipt = key => run('readwrite', s => s.delete(key))
export const clearReceipts = () => run('readwrite', s => s.clear()).catch(() => {})
