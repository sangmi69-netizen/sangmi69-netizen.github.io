/* 악보 자동 넘김 보면대 — 오프라인 캐시 (Service Worker)
   한 번 열어 둔 기기에서는 인터넷이 없어도 앱이 열립니다.
   유튜브 반주만 인터넷이 필요합니다(외부 요청은 건드리지 않습니다).

   2026-12-05 (v4)
   · 앱 화면(HTML)은 언제나 네트워크에서 먼저, 캐시는 '오프라인일 때만'.
     브라우저 HTTP 캐시도 쓰지 않습니다(cache: 'no-store') — ?v= 를 붙이지 않고
     열어도 새로 배포한 화면이 바로 뜹니다.
   · 새 버전이 설치되면 기다리지 않고 바로 활성화(skipWaiting)하고,
     이미 열려 있는 화면도 새 워커로 넘깁니다(clients.claim).
     화면 쪽(index.html)이 그 순간 한 번 새로 고칩니다.
   · 활성화할 때 이전 버전 캐시(v1·v2·v3…)는 모두 지웁니다.
*/
const VER = 'v4';
const CACHE = 'stand-offline-' + VER;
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

/* 설치: 새 파일을 받아 새 캐시에 넣습니다. 예전 캐시는 activate에서 정리합니다. */
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async url => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (e) { /* 없는 파일은 건너뜀 */ }
    }));
    await self.skipWaiting();
  })());
});

/* 활성화: 이전 버전 캐시 전부 삭제 + 열려 있는 화면을 새 워커로 넘김 */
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
function saveShell(res) {
  try {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
    caches.open(CACHE).then(c => c.put('./', res.clone())).catch(() => {});
  } catch (e) {}
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;          // 유튜브·구글 폰트 등 외부는 그대로
  if (url.pathname.indexOf('/stand/') === -1 && !url.pathname.endsWith('/stand')) return;

  /* --- 화면(HTML) 요청: 무조건 네트워크 우선, 캐시는 오프라인 때만 --- */
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // 브라우저 HTTP 캐시를 건너뛰고 서버에서 바로 받습니다.
        const res = await fetch(new Request(req.url, {
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'follow'
        }));
        if (res && res.ok) {
          saveShell(res);
          return res;
        }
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

  /* --- '캐시 쓰지 마라'고 요청한 것은 그대로 네트워크로(새 화면 확인용) --- */
  if (req.cache === 'no-store') {
    event.respondWith(fetch(req).catch(() => new Response('', { status: 504, statusText: 'offline' })));
    return;
  }

  /* --- 그 밖의 같은 사이트 파일: 캐시 먼저 주고 뒤에서 새 버전으로 갱신 --- */
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: false });
    if (cached) {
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

/* 페이지에서 '지금 새 버전으로 바꿔 달라'고 할 때 */
self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'skip-waiting') { self.skipWaiting(); return; }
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
