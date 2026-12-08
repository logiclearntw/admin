/**
 * 樂知學 管理中心 - Service Worker (sw.js)
 * 確保 PWA Standalone 完整安裝資格，同時確保後台所有 API 與頁面皆即時向伺服器請求最新資料
 */

const CACHE_NAME = 'logic-admin-shell-v1';
const STATIC_ASSETS = [
    '/css/admin.css',
    '/manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(STATIC_ASSETS).catch(() => {});
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    // 跳過 Supabase 與跨網域請求，確保認證與資料庫寫入 100% 即時連線
    if (url.origin !== self.location.origin) return;

    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req).catch(() => {
                return new Response(
                    '<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>網路連線中斷</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f7fa;font-family:sans-serif;color:#263238;padding:20px;text-align:center;}.box{background:#fff;border:1px solid #e3e8ed;border-radius:18px;padding:36px 28px;max-width:360px;box-shadow:0 6px 20px rgba(28,45,64,.08);}h1{font-size:20px;margin:0 0 8px;}p{font-size:14px;color:#60717d;margin:0 0 20px;line-height:1.6;}button{background:#0b76d1;color:#fff;border:none;border-radius:10px;padding:10px 22px;font-size:14px;font-weight:700;cursor:pointer;}</style></head><body><div class="box"><h1>目前無網路連線</h1><p>樂知學管理中心需要網際網路連線才能驗證身分與同步資料庫，請檢查連線後重試。</p><button onclick="location.reload()">重新連線</button></div></body></html>',
                    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                );
            })
        );
        return;
    }

    event.respondWith(
        fetch(req).catch(() => caches.match(req))
    );
});