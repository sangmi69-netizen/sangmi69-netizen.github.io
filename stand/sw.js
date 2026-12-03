/* 악보 자동 넘김 보면대 — 오프라인 캐시 (Service Worker)
   한 번 열어 둔 기기에서는 인터넷이 없어도 앱이 열립니다.
   유튜브 반주만 인터넷이 필요합니다(외부 요청은 건드리지 않습니다). */
const CACHE = 'stand-offline-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './vendor/pdf.min.mjs',
  './vendor/pdf.worker.min.mjs',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './icon-180.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const url of ASSETS) {
      try { await cache.add(new Request(url, { cache: 'reload' })); } catch (e) { /* 없는 파일은 건너뜀 */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function offlinePage() {
  return caches.open(CACHE).then(c => c.match('./index.html').then(r => r || c.match('./')));
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;          // 유튜브·구글 폰트 등 외부는 그대로
  if (url.pathname.indexOf('/stand/') === -1 && !url.pathname.endsWith('/stand')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const isAppShell = url.pathname.endsWith('/stand/') || url.pathname.endsWith('/stand/index.html') || url.pathname === '/stand';
      try {
        const res = await fetch(req);
        if (res && res.ok && isAppShell) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
          return res;
        }
        if (res && res.ok) return res;
        const cached = await offlinePage();
        if (cached) return cached;
        return res;
      } catch (e) {
        const cached = await offlinePage();
        if (cached) return cached;
        return new Response('오프라인 저장본이 아직 없습니다. 인터넷이 될 때 한 번 열어 주세요.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: false });
    if (cached) {
      // 뒤에서 조용히 새 버전으로 갱신
      fetch(req).then(res => {
        if (res && res.ok && res.type === 'basic') caches.open(CACHE).then(c => c.put(req, res)).catch(() => {});
      }).catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (e) {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});

/* 페이지에서 오프라인 저장 상태를 물어볼 때 */
self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type !== 'offline-status') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const out = {};
    for (const url of ASSETS) {
      const res = await cache.match(url);
      out[url] = res ? Number(res.headers.get('content-length') || 1) : 0;
    }
    const html = await cache.match('./index.html');
    const report = {
      cache: CACHE,
      have: Object.keys(out).filter(k => out[k] > 0),
      missing: Object.keys(out).filter(k => !out[k]),
      htmlBytes: html ? (await html.clone().blob()).size : 0
    };
    if (event.source && event.source.postMessage) event.source.postMessage({ type: 'offline-status', report });
  })());
});
