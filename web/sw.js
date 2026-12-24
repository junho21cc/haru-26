// 앱 파일을 기기에 보관해 오프라인에서도 열리게 합니다.
// 온라인이면 항상 새 파일을 먼저 받고, 실패할 때만 보관본을 씁니다.
// FILES에는 web/src의 모든 파일을 넣습니다. 설치 직후 처음 열 때 받은 모듈은 서비스 워커가 아직 보관하지 못해,
// 목록에 없으면 다음 오프라인 실행에서 앱이 열리지 않을 수 있습니다(test/sw.test.js가 확인).
const CACHE = 'haru-v40'
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'src/styles.css', 'src/config.js', 'src/main.js', 'src/state.js',
  'src/data/plan-2027.js', 'src/domain/dates.js', 'src/domain/records.js', 'src/domain/migrate.js', 'src/storage/store.js', 'src/storage/files.js', 'src/domain/receipt.js',
  'src/domain/nutrition.js', 'src/domain/screening.js', 'src/domain/profile.js', 'src/domain/data.js', 'src/domain/life.js', 'src/domain/entities.js', 'src/actions/context.js', 'src/actions/items.js', 'src/actions/environment.js', 'src/actions/food.js', 'src/domain/food.js', 'src/actions/ledger.js', 'src/domain/ledger.js', 'src/ui/money-view.js', 'src/actions/budget.js', 'src/domain/budget.js', 'src/actions/inventory.js', 'src/domain/inventory.js', 'src/ui/inventory-view.js', 'src/domain/equipment.js', 'src/domain/text.js', 'src/domain/exercises.js', 'src/domain/plan.js', 'src/domain/log.js', 'src/domain/stats.js', 'src/domain/progress.js', 'src/domain/recommend.js',
  'src/ui/html.js', 'src/ui/views.js', 'src/ui/profile-view.js', 'src/ui/plan-view.js', 'src/ui/workout-view.js', 'src/ui/food-view.js', 'src/ui/stats-view.js', 'src/domain/report.js', 'src/ui/sync-view.js', 'src/domain/reminders.js', 'src/ui/reminder-view.js', 'src/ui/auth-view.js', 'src/services/sync.js',
  'src/actions/meals.js', 'src/actions/recipes.js', 'src/actions/shopping.js', 'src/domain/coach.js', 'src/domain/insights.js', 'src/domain/meals.js', 'src/domain/recipe.js', 'src/domain/reco-log.js', 'src/domain/recommend-diet.js', 'src/domain/shopping.js', 'src/ui/coach-view.js', 'src/ui/recipe-view.js', 'src/ui/reco-history.js', 'src/ui/recommend-view.js', 'src/ui/shopping-view.js', 'icons/icon-192.png', 'icons/apple-touch-icon.png']

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  // 서버 API 응답(개인 기록)은 기기 캐시에 두지 않습니다.
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) {
      const copy = res.clone()
      caches.open(CACHE).then(c => c.put(e.request, copy))
    }
    return res
  }).catch(() => caches.match(e.request, { ignoreSearch: true })
    .then(hit => hit || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))))
})

// 기록 알림을 누르면 열려 있는 앱으로 돌아가 그 화면을 엽니다. 서버에서 보내는 푸시는 받지 않습니다.
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const app = list.find(c => c.url.startsWith(self.registration.scope))
    if (!app) return self.clients.openWindow('./')
    app.postMessage({ remind: e.notification.data?.id })
    return app.focus()
  }))
})
