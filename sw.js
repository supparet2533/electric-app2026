// ============================================================================
// ⚡ PEA SMART GRID — SERVICE WORKER v180 (sw.js)
// เปลี่ยนเฉพาะเลข CACHE_NAME บรรทัดเดียว บังคับอัปเดต HTML/JS ทะลุแคชทุกเครื่องอัตโนมัติ
// + อัปเกรดเชิงลึก v180 (สมบูรณ์ครบทุกจุด):
//   1) Native Response Preservation + 512B Stream Peek (100% V8 JS Bytecode Cache)
//   2) Explicit CORS Fetch for Firebase/CDN/Google Fonts (Caches 200 OK + PDF-Ready)
//   3) Offline-Gated & 350ms-Deferred Tile LRU Promotion (Zero iOS WebKit Grey Tiles)
//   4) Focus-First notificationclick Before navigate() (Preserves User Activation)
//   5) End-to-End Install Timeout + Two-Stage Fetch Timeout (No Mixed-Version Torn JS)
//   6) Strict Main-App Whitelist (index/page2) & Normalized Pretty-URL Tab Matching
//   7) Same-Origin Dynamic API (?action= / /api/) Bypass & Manifest-Only Shell Rule
//   8) Legacy Opaque Poison Filter During Version-Upgrade Install Fallback
//   9) Full FCM snake_case (fcm_options.link) Support & Sanitized Non-Empty Push Tag
// ============================================================================
const CACHE_NAME = 'pea-smart-tools-v290';
const TILE_CACHE_NAME = 'pea-map-tiles-v2';
const FONT_CACHE_NAME = 'pea-fonts-v1';

const MAX_TILE_CACHE_ENTRIES = 300;
const MAX_FONT_CACHE_ENTRIES = 40;
const INSTALL_CONCURRENCY = 4;
const DEFERRED_WARM_CONCURRENCY = 2;
const SHELL_TTFB_TIMEOUT_MS = 4500;
const SHELL_BODY_TIMEOUT_MS = 15000;

// ชั้นที่ 1 (Core Shell): โหลดเฉพาะไฟล์จำเป็นตอนติดตั้ง/อัปเดตเวอร์ชัน เพื่อให้อัปเดตผ่านเน็ตมือถือ 4G อ่อนได้เร็วและเบาลง >60%
const CORE_SHELL_ASSETS = [
    './',
    './index.html',
    './page2.html',
    './outage-map.html',
    './pea-tailwind.css',
    './pea-logo.png',
    './pea-config.js',
    './pea-idb-store.js',
    './shared-core.js',
    './node-balancer.js',
    './main-app.js',
    './duty-roster.js',
    './tech-materials.js',
    './tech-jobs.js',
    './pea-lazy-modules.js',
    './pm-push.js',
    './pea-v282-enhancements.js',
    './pea-live-voice-loader.js',
    './manifest.json',
    './manifest-main.json',
    './icon-main-192.png',
    './icon-tech-192.png',
    'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
    'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
    'https://cdn.jsdelivr.net/npm/mqtt@5.3.4/dist/mqtt.min.js',
    'https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/Sortable.min.js'
];

// ชั้นที่ 2 (Deferred Field Modules): แคชอัตโนมัติเมื่อเปิดใช้งาน และทยอยอุ่นแคชเบื้องหลังหลังล็อกอิน (ไม่บล็อกการติดตั้ง SW)
const DEFERRED_FIELD_ASSETS = [
    './scada-phase-filter.js',
    './scada-grid-ops-core.js',
    './scada-engine.js',
    './pm-calendar.js',
    './pea-group-call.js',
    './scada-fault-locator.js',
    './scada-tie-advisor.js',
    './scada-safety-guard.js',
    './scada-kyt-guard.js',
    './scada-ops-suite.js',
    './meter-form.html',
    './tx-load-form.html',
    './tx-circuit-1.jpg',
    './tx-circuit-2.jpg',
    './icon-main-maskable-192.png',
    './icon-tech-maskable-192.png',
    './icon-main-512.png',
    './icon-main-maskable-512.png',
    './icon-tech-512.png',
    './icon-tech-maskable-512.png'
];

// ชั้นที่ 3 (On-Demand Heavy / Admin / Export): ดาวน์โหลดและแคชเฉพาะเมื่อผู้ใช้กดเรียกฟีเจอร์นั้นจริง (0 KB ตอนติดตั้งและตอนอุ่นแคช)
const ON_DEMAND_HEAVY_ASSETS = [
    './pea-live-voice.js',
    './apps-script-sync.js',
    './firebase-applet-config.json',
    './apps-script/Code.gs',
    './apps-script/PushAlerts.gs',
    './apps-script/appsscript.json',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    'https://unpkg.com/mqtt@5.3.4/dist/mqtt.min.js',
    'https://unpkg.com/sortablejs@1.15.6/Sortable.min.js',
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js@4.4.8/dist/chart.umd.min.js',
    'https://unpkg.com/chart.js@4.4.8/dist/chart.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
    'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js'
];

const APP_SHELL_ASSETS = [
    ...CORE_SHELL_ASSETS,
    ...DEFERRED_FIELD_ASSETS,
    ...ON_DEMAND_HEAVY_ASSETS
];

const REQUIRED_LOCAL_SHELL = new Set([
    './',
    './index.html',
    './page2.html',
    './outage-map.html',
    './pea-tailwind.css',
    './pea-config.js',
    './pea-idb-store.js',
    './shared-core.js',
    './node-balancer.js',
    './main-app.js',
    './duty-roster.js',
    './tech-materials.js',
    './tech-jobs.js',
    './pea-lazy-modules.js',
    './pm-push.js',
    './pea-v282-enhancements.js',
    './pea-live-voice-loader.js'
]);

const STATIC_CDN_HOSTS = [
    'unpkg.com',
    'cdn.jsdelivr.net',
    'cdnjs.cloudflare.com',
    'www.gstatic.com'
];

// โฮสต์ภายนอกที่รองรับ CORS มาตรฐาน (ดึงด้วย mode: 'cors' เพื่อให้ได้ status 200 แท้ ไม่ติด opaque)
const CORS_CAPABLE_EXTERNAL_HOSTS = [
    'unpkg.com',
    'cdn.jsdelivr.net',
    'cdnjs.cloudflare.com',
    'www.gstatic.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com'
];

// อนุญาตโหมดสำรอง no-cors เฉพาะโฮสต์ที่อาจ Redirect ข้ามเวอร์ชันโดยไม่แนบ CORS เท่านั้น
const NO_CORS_ALLOWED_CDN_HOSTS = new Set([]);

const MAP_TILE_HOST_RE = /^(?:(?:mt|khms)\d?\.google\.com|(?:[a-z0-9-]+\.)?tile\.openstreetmap\.org|(?:[a-z0-9-]+\.)?basemaps\.cartocdn\.com|server\.arcgisonline\.com)$/i;

const BYPASS_HOSTS = [
    'workers.dev',
    'script.google.com',
    'script.googleusercontent.com',
    'script.googleapis.com',
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
    'apis.google.com',
    'accounts.google.com',
    'drive.google.com',
    'drive.usercontent.google.com',
    'lh3.googleusercontent.com',
    'generativelanguage.googleapis.com',
    'firebaseinstallations.googleapis.com',
    'fcmregistrations.googleapis.com',
    'firebasedatabase.app',
    'firebaseio.com',
    'connectivitycheck.gstatic.com',
    'clients3.google.com',
    'broker.emqx.io',
    'broker.hivemq.com',
    'mqtt.eclipseprojects.io',
    'router.project-osrm.org',
    'routing.openstreetmap.de',
    'api.microlink.io',
    'api.allorigins.win',
    'unshorten.me',
    'api.codetabs.com',
    'corsproxy.io',
    'open-meteo.com',
    'rainviewer.com',
    'nominatim.openstreetmap.org',
    'overpass-api.de',
    'overpass.kumi.systems',
    'wsrv.nl'
];

const trimmingCaches = new Set();

// ============================================================================
// 1. ฟังก์ชันช่วยเหลือ: คิวโหลด, ตรวจสตรีม 512B ปลอดภาระ RAM & จัดการแคช
// ============================================================================
async function withAbortTimeout(timeoutMs, taskFn) {
    if (typeof AbortController === 'undefined') {
        return taskFn(undefined);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        return await taskFn(ctrl.signal);
    } finally {
        clearTimeout(timer);
    }
}

async function runWithConcurrency(items, limit, workerFn) {
    const list = Array.from(items || []);
    if (!list.length) return;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
        while (cursor < list.length) {
            const idx = cursor++;
            await workerFn(list[idx], idx);
        }
    });
    await Promise.all(workers);
}

function shortTagHash(str) {
    const s = String(str || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

function isCorsCapableExternalHost(hostname) {
    return CORS_CAPABLE_EXTERNAL_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h));
}

async function fetchExternalSmart(req, urlObj, extraInit = {}) {
    if (req.mode === 'cors' || req.mode === 'same-origin') {
        return fetch(req, extraInit);
    }
    if (isCorsCapableExternalHost(urlObj.hostname)) {
        try {
            return await fetch(urlObj.href, {
                mode: 'cors',
                credentials: 'omit',
                ...extraInit
            });
        } catch (err) {
            if (!NO_CORS_ALLOWED_CDN_HOSTS.has(urlObj.hostname)) throw err;
        }
    }
    return fetch(req, extraInit);
}

function isValidAssetResponse(pathname, res, destination = '') {
    if (!res) return false;
    if (res.type === 'opaque') return true;
    if (res.headers.get('content-length') === '0') return false;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isNonHtmlDest = ['script', 'style', 'image', 'font', 'manifest', 'audio', 'video'].includes(destination);
    const isNonHtmlExt = /\.(?:js|mjs|gs|json|webmanifest|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|otf)$/i.test(pathname);
    if ((isNonHtmlDest || isNonHtmlExt) && ct.includes('text/html')) {
        return false;
    }
    if (destination === 'image' && ct && !ct.startsWith('image/') && !ct.includes('octet-stream')) {
        return false;
    }
    return true;
}

function isValidNonHtmlSampleBytes(pathname, sampleUint8, totalReadBytes, destination = '') {
    if (!sampleUint8 || sampleUint8.byteLength === 0) return false;
    try {
        const headSample = new TextDecoder('utf-8')
            .decode(sampleUint8)
            .replace(/^\uFEFF/, '')
            .trimStart();
        if (!headSample && totalReadBytes < 512) return false;
        if (headSample && /^(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(headSample)) {
            return false;
        }
        if (headSample && (/\.(?:json|webmanifest)$/i.test(pathname) || destination === 'manifest') &&
            !headSample.startsWith('{') && !headSample.startsWith('[')) {
            return false;
        }
    } catch (e) {}
    return true;
}

// แง้มอ่านเฉพาะ 512 ไบต์แรกบน clone แล้วปิดสตรีมทันที เพื่อให้ไฟล์ต้นฉบับคงค่า response.url สำหรับ V8 Bytecode Cache
async function peekNonHtmlStreamValid(pathname, res, destination = '') {
    if (!isValidAssetResponse(pathname, res, destination)) return false;
    const clone = res.clone();
    if (!clone.body || typeof clone.body.getReader !== 'function') {
        const buf = await clone.arrayBuffer();
        return isValidShellPayload(pathname, res, buf, destination);
    }
    const reader = clone.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
        while (totalBytes < 512) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
                chunks.push(value);
                totalBytes += value.byteLength;
            }
        }
    } finally {
        reader.cancel().catch(() => {});
    }
    if (totalBytes === 0) return false;
    const sampleLen = Math.min(512, totalBytes);
    const merged = new Uint8Array(sampleLen);
    let offset = 0;
    for (let i = 0; i < chunks.length && offset < sampleLen; i++) {
        const slice = chunks[i].subarray(0, sampleLen - offset);
        merged.set(slice, offset);
        offset += slice.byteLength;
    }
    return isValidNonHtmlSampleBytes(pathname, merged, totalBytes, destination);
}

function isValidShellPayload(pathname, res, buf, destination = '') {
    if (!isValidAssetResponse(pathname, res, destination)) return false;
    if (!buf || buf.byteLength === 0) return false;

    if (/\.(?:js|mjs|gs|css|json|webmanifest)$/i.test(pathname) || ['script', 'style', 'manifest'].includes(destination)) {
        const sample = new Uint8Array(buf, 0, Math.min(512, buf.byteLength));
        return isValidNonHtmlSampleBytes(pathname, sample, buf.byteLength, destination);
    }

    const baseDirPath = self.location.pathname.replace(/[^/]*$/, '');
    const isMainHtml = pathname === baseDirPath ||
                       /(?:^\/$|\/(?:index|page2)(?:\.html)?$|^\.\/$|^\.\/(?:index|page2)(?:\.html)?$)/i.test(pathname);
    const isOutageHtml = /(?:\/outage-map(?:\.html)?$|^\.\/outage-map\.html$)/i.test(pathname);
    const isMeterHtml = /(?:\/meter-form(?:\.html)?$|^\.\/meter-form\.html$)/i.test(pathname);
    const isTxLoadHtml = /(?:\/tx-load-form(?:\.html)?$|^\.\/tx-load-form\.html$)/i.test(pathname);

    if (isMainHtml || isOutageHtml || isMeterHtml || isTxLoadHtml) {
        try {
            const text = new TextDecoder('utf-8').decode(buf);
            if (isMainHtml && !/(?:pea-config|pea-idb-store|shared-core|node-balancer|main-app|duty-roster|tech-jobs|scada-phase-filter|scada-grid-ops-core|scada-engine|scada-fault-locator|scada-tie-advisor|scada-safety-guard|scada-kyt-guard|scada-ops-suite|pm-calendar|pea-lazy-modules|pea-live-voice-loader|pea-live-voice|pea-group-call)\.js/i.test(text)) {
                return false;
            }
            if (isOutageHtml && !text.includes('outageRadarMap')) return false;
            if (isMeterHtml && !/มิเตอร์|html2pdf|shared-core/i.test(text)) return false;
            if (isTxLoadHtml && !text.includes('officialReportSheet')) return false;
        } catch (e) {}
    }
    return true;
}

async function buildCleanResponseFromBuffer(res, preReadBuffer = null) {
    const buf = preReadBuffer !== null ? preReadBuffer : await res.arrayBuffer();
    const cleanHeaders = new Headers(res.headers);
    cleanHeaders.delete('content-encoding');
    cleanHeaders.delete('content-length');
    const bodyPayload = [101, 204, 205, 304].includes(res.status) ? null : buf;
    return new Response(bodyPayload, {
        status: res.status,
        statusText: res.statusText,
        headers: cleanHeaders
    });
}

async function trimCacheEntries(cacheName, maxItems) {
    if (trimmingCaches.has(cacheName)) return;
    trimmingCaches.add(cacheName);
    try {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        if (keys.length > maxItems) {
            const deleteCount = keys.length - maxItems;
            await Promise.all(keys.slice(0, deleteCount).map((k) => cache.delete(k)));
        }
    } catch (e) {
    } finally {
        trimmingCaches.delete(cacheName);
    }
}

// เลื่อนลำดับแผ่นแผนที่ที่ใช้บ่อยไปท้ายคิวหลังวาดภาพเสร็จแล้ว 350ms (งดทำเมื่อออฟไลน์ ป้องกันแผ่นแผนที่แหว่งบน iOS)
async function promoteTileLruEntry(cacheName, req, clonedRes) {
    await new Promise((r) => setTimeout(r, 350));
    if ((self.navigator && self.navigator.onLine === false) || trimmingCaches.has(cacheName)) return;
    trimmingCaches.add(cacheName);
    try {
        const cache = await caches.open(cacheName);
        await cache.delete(req);
        await cache.put(req, clonedRes);
    } catch (e) {
    } finally {
        trimmingCaches.delete(cacheName);
    }
}

// บังคับล็อกเฉพาะ URL ภายใน Origin เดียวกันเท่านั้น ป้องกัน Open Redirect ข้ามโดเมน
function resolveAppTargetUrl(rawUrl) {
    const baseDirPath = self.location.pathname.replace(/[^/]*$/, '');
    const baseDir = self.location.origin + baseDirPath;
    const fallbackHref = new URL('./index.html?openPm=1', baseDir).href;

    let rel = String(rawUrl || './index.html?openPm=1').trim();
    if (!rel || rel.startsWith('//')) return fallbackHref;

    try {
        if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(rel)) {
            const parsedAbs = new URL(rel);
            return parsedAbs.origin === self.location.origin ? parsedAbs.href : fallbackHref;
        }
        if (rel.startsWith('/') && !rel.startsWith(baseDirPath)) {
            rel = './' + rel.replace(/^\/+/, '');
        }
        const resolved = new URL(rel, baseDir);
        return resolved.origin === self.location.origin ? resolved.href : fallbackHref;
    } catch (e) {
        return fallbackHref;
    }
}

function normalizeAppRouteKey(rawUrl) {
    const baseDirPath = self.location.pathname.replace(/[^/]*$/, '');
    try {
        const u = new URL(rawUrl, self.location.origin + baseDirPath);
        if (u.origin !== self.location.origin) return '';
        let p = u.pathname;
        const baseNoSlash = baseDirPath.length > 1 ? baseDirPath.replace(/\/$/, '') : '';
        if (p === baseDirPath || (baseNoSlash && p === baseNoSlash) || p === baseDirPath + 'index' || p === baseDirPath + 'index.html') {
            return (baseDirPath + 'index.html').toLowerCase();
        }
        if (!/\.[a-z0-9]+$/i.test(p) && !p.endsWith('/')) {
            p = p + '.html';
        }
        return p.toLowerCase();
    } catch (e) {
        return '';
    }
}

function isMainAppRouteKey(routeKey) {
    const baseDirLower = self.location.pathname.replace(/[^/]*$/, '').toLowerCase();
    return routeKey === baseDirLower + 'index.html' || routeKey === baseDirLower + 'page2.html';
}

function buildOfflineFallbackResponse() {
    const html = '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ออฟไลน์ — PEA Smart Grid</title><style>body{font-family:sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center}.card{max-width:380px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:24px}button{margin-top:16px;background:#f59e0b;color:#0f172a;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h3>📡 ขณะนี้ไม่มีสัญญาณอินเทอร์เน็ต</h3><p style="font-size:14px;color:#cbd5e1">หน้านี้ยังไม่ได้ถูกบันทึกไว้ในแคชออฟไลน์ กรุณาเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p><button onclick="location.reload()">ลองโหลดใหม่</button></div></body></html>';
    return new Response(html, {
        status: 503,
        statusText: 'Service Unavailable (Offline)',
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
    });
}

// ============================================================================
// 2. ติดตั้งและเปิดใช้งาน Service Worker (คุ้มกัน Timeout ตลอดการอ่านเนื้อไฟล์)
// ============================================================================
async function cacheSingleLocalAssetIntoCache(cache, assetUrl, isRequired) {
    const fetchUrl = `${assetUrl}${assetUrl.includes('?') ? '&' : '?'}_sw=${encodeURIComponent(CACHE_NAME)}`;
    const cleanPath = assetUrl.split('?')[0];
    const resolvedCleanKey = new URL(cleanPath, self.location.href).href;
    const isImageAsset = /\.(?:png|jpe?g|gif|svg|webp|ico)$/i.test(cleanPath);
    const isHtmlAsset = cleanPath === './' || /\.html$/i.test(cleanPath) || cleanPath.endsWith('/');

    try {
        await withAbortTimeout(15000, async (signal) => {
            const res = await fetch(fetchUrl, { cache: 'no-store', signal });
            if (!res || res.status !== 200) {
                if (!isRequired && res && res.status === 404) return;
                throw new Error(`HTTP ${res ? res.status : 'ERR'}: ${assetUrl}`);
            }
            if (res.redirected && res.url && new URL(res.url).origin !== self.location.origin) {
                throw new Error(`Cross-origin redirect blocked: ${assetUrl}`);
            }

            if (isImageAsset) {
                if (!isValidAssetResponse(cleanPath, res, 'image')) {
                    throw new Error(`Invalid image response: ${assetUrl}`);
                }
                const finalImgRes = res.redirected ? await buildCleanResponseFromBuffer(res) : res;
                await cache.put(resolvedCleanKey, finalImgRes);
                return;
            }

            if (!isHtmlAsset && !res.redirected) {
                const validStream = await peekNonHtmlStreamValid(cleanPath, res, '');
                if (!validStream) throw new Error(`Invalid asset stream blocked: ${assetUrl}`);
                await cache.put(resolvedCleanKey, res);
                return;
            }

            const buf = await res.arrayBuffer();
            if (!isValidShellPayload(cleanPath, res, buf, '')) {
                throw new Error(`Invalid payload blocked: ${assetUrl}`);
            }
            const cleanRes = await buildCleanResponseFromBuffer(res, buf);
            await cache.put(resolvedCleanKey, cleanRes);
        });
    } catch (err) {
        if (isRequired) throw err;
        const prevLocal = await caches.match(resolvedCleanKey, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
        if (prevLocal && prevLocal.status === 200) {
            await cache.put(resolvedCleanKey, prevLocal).catch(() => {});
        }
    }
}

let deferredWarmPromise = null;
function warmDeferredFieldCacheInBackground() {
    if (deferredWarmPromise) return deferredWarmPromise;
    if (self.navigator && self.navigator.onLine === false) return Promise.resolve(false);

    deferredWarmPromise = (async () => {
        try {
            const cache = await caches.open(CACHE_NAME);
            await runWithConcurrency(DEFERRED_FIELD_ASSETS, DEFERRED_WARM_CONCURRENCY, async (assetUrl) => {
                if (self.navigator && self.navigator.onLine === false) return;
                const cleanKey = new URL(assetUrl.split('?')[0], self.location.href).href;
                const existing = await cache.match(cleanKey, { ignoreSearch: true, ignoreVary: true }).catch(() => null);
                if (existing && existing.status === 200) return;
                await cacheSingleLocalAssetIntoCache(cache, assetUrl, false);
            });
            return true;
        } catch (e) {
            return false;
        } finally {
            deferredWarmPromise = null;
        }
    })();

    return deferredWarmPromise;
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            try {
                const cache = await caches.open(CACHE_NAME);
                const localCoreAssets = CORE_SHELL_ASSETS.filter((u) => u.startsWith('./'));
                const requiredLocals = localCoreAssets.filter((u) => REQUIRED_LOCAL_SHELL.has(u));
                const optionalLocals = localCoreAssets.filter((u) => !REQUIRED_LOCAL_SHELL.has(u));
                const externalCoreAssets = CORE_SHELL_ASSETS.filter((u) => !u.startsWith('./'));

                // ขั้นที่ 1: โหลดเฉพาะ Core Shell ที่จำเป็นต่อการบูตแอปด้วยคิว 4 เธรด
                await runWithConcurrency(requiredLocals, INSTALL_CONCURRENCY, (u) => cacheSingleLocalAssetIntoCache(cache, u, true));

                // ขั้นที่ 2: โหลด Manifest และไอคอนหลักขนาด 192px สำหรับ PWA
                await runWithConcurrency(optionalLocals, INSTALL_CONCURRENCY, (u) => cacheSingleLocalAssetIntoCache(cache, u, false));

                // ขั้นที่ 3: โหลดไลบรารี CDN หลักชุดเดียว (ไม่โหลดซ้ำสองโฮสต์และไม่ดึงไลบรารีส่งออก PDF/Excel ขนาดใหญ่ตอนอัปเดต)
                await runWithConcurrency(externalCoreAssets, INSTALL_CONCURRENCY, async (assetUrl) => {
                    const cleanPath = assetUrl.split('?')[0];
                    const destHint = /\.css$/i.test(cleanPath) ? 'style' : 'script';
                    let urlObj = null;
                    try { urlObj = new URL(assetUrl); } catch (e) { return; }
                    const hostName = urlObj.hostname;

                    try {
                        const savedOk = await withAbortTimeout(12000, async (signal) => {
                            const fetchOpts = isCorsCapableExternalHost(hostName)
                                ? { mode: 'cors', credentials: 'omit', cache: 'reload', signal }
                                : { cache: 'reload', signal };
                            const res = await fetch(assetUrl, fetchOpts);
                            if (res && res.status === 200) {
                                const valid = res.redirected
                                    ? isValidShellPayload(cleanPath, res, await res.clone().arrayBuffer(), destHint)
                                    : await peekNonHtmlStreamValid(cleanPath, res, destHint);
                                if (!valid) return false;
                                const finalRes = res.redirected ? await buildCleanResponseFromBuffer(res) : res;
                                await cache.put(assetUrl, finalRes).catch(() => {});
                                return true;
                            }
                            return false;
                        });
                        if (savedOk) return;
                    } catch (err) {}

                    const prevCached = await caches.match(assetUrl, { ignoreVary: true }).catch(() => null);
                    if (prevCached && (prevCached.status === 200 || (prevCached.type === 'opaque' && NO_CORS_ALLOWED_CDN_HOSTS.has(hostName)))) {
                        await cache.put(assetUrl, prevCached).catch(() => {});
                        return;
                    }

                    if (NO_CORS_ALLOWED_CDN_HOSTS.has(hostName)) {
                        try {
                            await withAbortTimeout(8000, async (signal) => {
                                const opaqueRes = await fetch(assetUrl, { mode: 'no-cors', cache: 'reload', signal });
                                if (opaqueRes && (opaqueRes.status === 200 || opaqueRes.type === 'opaque')) {
                                    await cache.put(assetUrl, opaqueRes).catch(() => {});
                                }
                            });
                        } catch (e) {}
                    }
                });

                await self.skipWaiting();
            } catch (installErr) {
                await caches.delete(CACHE_NAME).catch(() => {});
                throw installErr;
            }
        })()
    );
});

self.addEventListener('activate', (event) => {
    const keepCaches = new Set([CACHE_NAME, TILE_CACHE_NAME, FONT_CACHE_NAME]);
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.map((key) => (!keepCaches.has(key) ? caches.delete(key) : null))))
            .then(() => Promise.all([
                trimCacheEntries(TILE_CACHE_NAME, MAX_TILE_CACHE_ENTRIES),
                trimCacheEntries(FONT_CACHE_NAME, MAX_FONT_CACHE_ENTRIES)
            ]))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg === 'SKIP_WAITING' || msg?.type === 'SKIP_WAITING') {
        self.skipWaiting();
        return;
    }
    if (msg === 'WARM_DEFERRED_CACHE' || msg?.type === 'WARM_DEFERRED_CACHE') {
        event.waitUntil(warmDeferredFieldCacheInBackground());
    }
});

// ============================================================================
// 3. จัดการคำขอเครือข่าย (Fetch Routing)
// ============================================================================
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    if (req.headers.has('range')) return;
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;

    const url = new URL(req.url);
    if (!url.protocol.startsWith('http')) return;
    if (/\/sw\.js$|\.zip$/i.test(url.pathname)) return;
    if (BYPASS_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))) return;
    // ข้ามคำขอ API / WebSocket ไดนามิกบนโดเมนเดียวกัน และลิงก์เช็กเน็ตของ gstatic
    if (url.searchParams.has('action') || /\/(?:api|ws)(?:\/|$)/i.test(url.pathname)) return;
    if (url.hostname === 'www.gstatic.com' && !/^\/firebasejs\//i.test(url.pathname)) return;

    // ------------------------------------------------------------------------
    // หมวด 1: แผ่นแผนที่ (Cache-First + เลื่อนคิว LRU ปลอดภาพแหว่ง + ข้ามภาพสแกน AI)
    // ------------------------------------------------------------------------
    if (MAP_TILE_HOST_RE.test(url.hostname)) {
        if (url.searchParams.has('_ai') || url.searchParams.get('scale') === '2') return;
        event.respondWith(
            caches.open(TILE_CACHE_NAME).then(async (tileCache) => {
                const cachedTile = await tileCache.match(req, { ignoreVary: true });
                if (cachedTile && !(cachedTile.type === 'opaque' && req.mode === 'cors')) {
                    const canPromoteLru = (!self.navigator || self.navigator.onLine !== false) &&
                                          !trimmingCaches.has(TILE_CACHE_NAME) &&
                                          Math.random() < 0.2;
                    if (canPromoteLru) {
                        const lruCopy = cachedTile.clone();
                        event.waitUntil(promoteTileLruEntry(TILE_CACHE_NAME, req, lruCopy));
                    }
                    return cachedTile;
                }
                try {
                    const res = await fetch(req);
                    if (res && (res.status === 200 || res.type === 'opaque') && isValidAssetResponse(url.pathname, res, 'image')) {
                        const copy = res.clone();
                        event.waitUntil(
                            tileCache.put(req, copy)
                                .then(() => {
                                    if (Math.random() < 0.15) return trimCacheEntries(TILE_CACHE_NAME, MAX_TILE_CACHE_ENTRIES);
                                })
                                .catch(() => {})
                        );
                    }
                    return res;
                } catch (e) {
                    if (cachedTile && !(cachedTile.type === 'opaque' && req.mode === 'cors')) return cachedTile;
                    return Response.error();
                }
            }).catch(() => fetch(req).catch(() => Response.error()))
        );
        return;
    }

    // ------------------------------------------------------------------------
    // หมวด 2: ฟอนต์ไทยและ Google Fonts (ดึงแบบ CORS 200 OK เก็บใน FONT_CACHE_NAME รองรับ PDF)
    // ------------------------------------------------------------------------
    const isGoogleFontCss = url.hostname === 'fonts.googleapis.com';
    const isFontBinary = url.hostname === 'fonts.gstatic.com' ||
                         (url.origin === self.location.origin && /\.(?:woff2?|ttf|otf)$/i.test(url.pathname));

    if (isGoogleFontCss || isFontBinary) {
        event.respondWith(
            caches.open(FONT_CACHE_NAME).then(async (fontCache) => {
                const cachedFont = await fontCache.match(req, { ignoreVary: true });
                if (cachedFont && !(cachedFont.type === 'opaque' && req.mode === 'cors')) {
                    if (isGoogleFontCss || cachedFont.type === 'opaque') {
                        event.waitUntil(
                            fetchExternalSmart(req, url).then(async (fresh) => {
                                if (fresh && fresh.status === 200 && isValidAssetResponse(url.pathname, fresh, isGoogleFontCss ? 'style' : 'font')) {
                                    const cleanFresh = fresh.redirected ? await buildCleanResponseFromBuffer(fresh) : fresh;
                                    await fontCache.put(req, cleanFresh);
                                }
                            }).catch(() => {})
                        );
                    }
                    return cachedFont;
                }
                try {
                    let res = await fetchExternalSmart(req, url);
                    if (res && (res.status === 200 || res.type === 'opaque') && isValidAssetResponse(url.pathname, res, isGoogleFontCss ? 'style' : 'font')) {
                        if (res.redirected && res.type !== 'opaque') {
                            res = await buildCleanResponseFromBuffer(res);
                        }
                        const copy = res.clone();
                        event.waitUntil(
                            fontCache.put(req, copy)
                                .then(() => trimCacheEntries(FONT_CACHE_NAME, MAX_FONT_CACHE_ENTRIES))
                                .catch(() => {})
                        );
                    }
                    return res;
                } catch (err) {
                    if (cachedFont && !(cachedFont.type === 'opaque' && req.mode === 'cors')) return cachedFont;
                    return Response.error();
                }
            }).catch(() => fetch(req).catch(() => Response.error()))
        );
        return;
    }

    // ------------------------------------------------------------------------
    // หมวด 3: ไฟล์ระบบ HTML / JS / CSS / Manifest (Two-Stage Timeout + V8 Bytecode Cache)
    // ------------------------------------------------------------------------
    const baseDirPath = self.location.pathname.replace(/[^/]*$/, '');
    const baseNoSlash = baseDirPath.length > 1 ? baseDirPath.replace(/\/$/, '') : '';

    if (baseNoSlash && url.pathname === baseNoSlash && req.mode === 'navigate') {
        event.respondWith(Response.redirect(url.origin + baseDirPath + url.search + url.hash, 302));
        return;
    }

    const isManifestFile = /\/manifest(?:-[a-z0-9_-]+)?\.json$/i.test(url.pathname) || /\.webmanifest$/i.test(url.pathname);
    const isAppsScriptBundleFile = /\.(?:gs)$/i.test(url.pathname) || /\/apps-script\/appsscript\.json$/i.test(url.pathname);
    const isAppShellFile = url.origin === self.location.origin &&
        (req.mode === 'navigate' || /\.(?:html|js|mjs|css)$/i.test(url.pathname) || isManifestFile || isAppsScriptBundleFile || url.pathname.endsWith('/'));

    if (isAppShellFile) {
        const cleanCacheKey = url.origin + url.pathname;
        const isPage2Route = /\/page2(?:\.html)?$/i.test(url.pathname);
        const isOutageMapRoute = /\/outage-map(?:\.html)?$/i.test(url.pathname);
        const isMeterFormRoute = /\/meter-form(?:\.html)?$/i.test(url.pathname);
        const isTxLoadFormRoute = /\/tx-load-form(?:\.html)?$/i.test(url.pathname);
        const isRootOrIndex = url.pathname === baseDirPath || /\/index(?:\.html)?$/i.test(url.pathname);

        let mirrorKey = '';
        if (isRootOrIndex) {
            mirrorKey = url.origin + (url.pathname === baseDirPath ? baseDirPath + 'index.html' : baseDirPath);
        } else if (isPage2Route) {
            mirrorKey = url.origin + baseDirPath + 'page2.html';
        } else if (isOutageMapRoute) {
            mirrorKey = url.origin + baseDirPath + 'outage-map.html';
        } else if (isMeterFormRoute) {
            mirrorKey = url.origin + baseDirPath + 'meter-form.html';
        } else if (isTxLoadFormRoute) {
            mirrorKey = url.origin + baseDirPath + 'tx-load-form.html';
        }

        event.respondWith(
            (async () => {
                let cache = null;
                let cachedFallback = null;
                try {
                    cache = await caches.open(CACHE_NAME);
                    cachedFallback = await cache.match(cleanCacheKey, { ignoreSearch: true, ignoreVary: true }) ||
                                     await cache.match(req, { ignoreSearch: true, ignoreVary: true }) ||
                                     (mirrorKey ? await cache.match(mirrorKey, { ignoreSearch: true, ignoreVary: true }) : null);
                } catch (e) {}

                const ctrl = cachedFallback && typeof AbortController !== 'undefined' ? new AbortController() : null;
                let timer = ctrl ? setTimeout(() => ctrl.abort(), SHELL_TTFB_TIMEOUT_MS) : null;

                try {
                    let netRes;
                    let verifyPathname = url.pathname;

                    if (req.mode === 'navigate') {
                        netRes = await fetch(req.url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
                        if (netRes && netRes.status === 404 && mirrorKey && mirrorKey !== cleanCacheKey && mirrorKey.endsWith('.html')) {
                            if (timer) {
                                clearTimeout(timer);
                                timer = setTimeout(() => ctrl.abort(), SHELL_TTFB_TIMEOUT_MS);
                            }
                            const htmlFallbackRes = await fetch(mirrorKey + url.search, {
                                cache: 'no-store',
                                signal: ctrl ? ctrl.signal : undefined
                            }).catch(() => null);
                            if (htmlFallbackRes && htmlFallbackRes.ok) {
                                netRes = htmlFallbackRes;
                                verifyPathname = new URL(mirrorKey).pathname;
                            }
                        }
                    } else {
                        const bustUrl = new URL(req.url);
                        bustUrl.searchParams.set('_sw', CACHE_NAME);
                        netRes = await fetch(bustUrl.href, { cache: 'no-cache', signal: ctrl ? ctrl.signal : undefined });
                    }

                    // เมื่อเซิร์ฟเวอร์เริ่มตอบ Header กลับมาแล้ว ให้ขยายเวลาโหลดเนื้อไฟล์ ป้องกันการตัดสายไฟล์ใหญ่กลางคัน
                    if (timer) {
                        clearTimeout(timer);
                        timer = null;
                    }

                    if (netRes && netRes.redirected && netRes.url) {
                        let resUrlObj = null;
                        try { resUrlObj = new URL(netRes.url); } catch (e) {}
                        if (!resUrlObj || resUrlObj.origin !== self.location.origin) {
                            return cachedFallback || (req.mode === 'navigate' ? buildOfflineFallbackResponse() : Response.error());
                        }
                        if (req.mode === 'navigate' && resUrlObj.pathname !== verifyPathname) {
                            const redirectHref = (!resUrlObj.search && url.search)
                                ? (resUrlObj.origin + resUrlObj.pathname + url.search)
                                : resUrlObj.href;
                            return Response.redirect(redirectHref, 302);
                        }
                    }

                    if (netRes && netRes.ok) {
                        const isHtmlDoc = req.mode === 'navigate' || /\.html$/i.test(verifyPathname) || verifyPathname.endsWith('/');
                        let finalRes;

                        if (!isHtmlDoc && !netRes.redirected) {
                            // ตรวจเฉพาะหัวไฟล์ 512B แล้วปลดตัวจับเวลาทันที เพื่อให้เบราว์เซอร์สตรีม Response แท้และสร้าง V8 Bytecode Cache
                            if (ctrl) timer = setTimeout(() => ctrl.abort(), SHELL_BODY_TIMEOUT_MS);
                            const validStream = await peekNonHtmlStreamValid(verifyPathname, netRes, req.destination);
                            if (timer) {
                                clearTimeout(timer);
                                timer = null;
                            }
                            if (!validStream) {
                                return cachedFallback || Response.error();
                            }
                            finalRes = netRes;
                        } else {
                            if (ctrl) timer = setTimeout(() => ctrl.abort(), SHELL_BODY_TIMEOUT_MS);
                            const buf = await netRes.arrayBuffer();
                            if (timer) {
                                clearTimeout(timer);
                                timer = null;
                            }
                            if (!isValidShellPayload(verifyPathname, netRes, buf, req.destination)) {
                                return cachedFallback || (req.mode === 'navigate' ? buildOfflineFallbackResponse() : Response.error());
                            }
                            finalRes = await buildCleanResponseFromBuffer(netRes, buf);
                        }

                        if (cache && finalRes.status === 200) {
                            const copyMain = finalRes.clone();
                            const copyMirror = (mirrorKey && mirrorKey !== cleanCacheKey) ? finalRes.clone() : null;
                            event.waitUntil(
                                Promise.all([
                                    cache.put(cleanCacheKey, copyMain).catch(() => {}),
                                    copyMirror ? cache.put(mirrorKey, copyMirror).catch(() => {}) : null
                                ])
                            );
                        }
                        return finalRes;
                    }

                    if (netRes && (netRes.status >= 500 || netRes.status === 429 || netRes.status === 408 || (netRes.status === 404 && mirrorKey)) && cachedFallback) {
                        return cachedFallback;
                    }
                    return netRes || cachedFallback || (req.mode === 'navigate' ? buildOfflineFallbackResponse() : Response.error());
                } catch (err) {
                    if (timer) clearTimeout(timer);
                    if (cachedFallback) return cachedFallback;
                    if (req.mode === 'navigate' && cache) {
                        const resolveShellHref = (relPath) => new URL(relPath, self.location.href).href;
                        let fallbackPage = null;
                        if (isOutageMapRoute) {
                            fallbackPage = await cache.match(resolveShellHref('./outage-map.html'), { ignoreSearch: true, ignoreVary: true });
                        } else if (isMeterFormRoute) {
                            fallbackPage = await cache.match(resolveShellHref('./meter-form.html'), { ignoreSearch: true, ignoreVary: true });
                        } else if (isTxLoadFormRoute) {
                            fallbackPage = await cache.match(resolveShellHref('./tx-load-form.html'), { ignoreSearch: true, ignoreVary: true });
                        } else if (isPage2Route) {
                            fallbackPage = await cache.match(resolveShellHref('./page2.html'), { ignoreSearch: true, ignoreVary: true });
                        } else if (isRootOrIndex) {
                            fallbackPage = await cache.match(resolveShellHref('./index.html'), { ignoreSearch: true, ignoreVary: true }) ||
                                           await cache.match(resolveShellHref('./'), { ignoreSearch: true, ignoreVary: true });
                        }
                        return fallbackPage || buildOfflineFallbackResponse();
                    }
                    return Response.error();
                }
            })()
        );
        return;
    }

    // ------------------------------------------------------------------------
    // หมวด 4: ไฟล์รูป Static ในเว็บตัวเอง และไลบรารี CDN (ดึง CORS 200 OK สำหรับ Firebase/CDN)
    // ------------------------------------------------------------------------
    const isSameOriginStatic = url.origin === self.location.origin;
    const isStaticCdn = STATIC_CDN_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith('.' + host));
    if (!isSameOriginStatic && !isStaticCdn) return;

    event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
            const exactCached = await cache.match(req, { ignoreSearch: isSameOriginStatic, ignoreVary: true });
            if (exactCached && !(exactCached.type === 'opaque' && req.mode === 'cors')) {
                if (exactCached.type === 'opaque') {
                    event.waitUntil(
                        fetchExternalSmart(req, url).then(async (fresh) => {
                            if (fresh && fresh.status === 200 && isValidAssetResponse(url.pathname, fresh, req.destination)) {
                                const cleanFresh = fresh.redirected ? await buildCleanResponseFromBuffer(fresh) : fresh;
                                await cache.put(req, cleanFresh);
                            } else if (fresh && fresh.type === 'opaque' && NO_CORS_ALLOWED_CDN_HOSTS.has(url.hostname)) {
                                await cache.put(req, fresh);
                            }
                        }).catch(() => {})
                    );
                }
                return exactCached;
            }

            try {
                let res = isSameOriginStatic ? await fetch(req) : await fetchExternalSmart(req, url);
                const canCacheStandard = res && res.status === 200 && isValidAssetResponse(url.pathname, res, req.destination);
                const canCacheOpaque = res && res.type === 'opaque' && (isSameOriginStatic || NO_CORS_ALLOWED_CDN_HOSTS.has(url.hostname));

                if (canCacheStandard || canCacheOpaque) {
                    if (res.redirected && res.type !== 'opaque') {
                        res = await buildCleanResponseFromBuffer(res);
                    }
                    const copy = res.clone();
                    event.waitUntil(cache.put(req, copy).catch(() => {}));
                    return res;
                }

                if (res && (res.status >= 500 || res.status === 429 || res.status === 408) && isSameOriginStatic) {
                    const fallbackStatic = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
                    if (fallbackStatic && !(fallbackStatic.type === 'opaque' && req.mode === 'cors')) return fallbackStatic;
                }
                return res;
            } catch (err) {
                if (exactCached && !(exactCached.type === 'opaque' && req.mode === 'cors')) {
                    return exactCached;
                }
                if (isSameOriginStatic) {
                    const offlineAnyVer = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
                    if (offlineAnyVer && !(offlineAnyVer.type === 'opaque' && req.mode === 'cors')) {
                        return offlineAnyVer;
                    }
                }
                return Response.error();
            }
        }).catch(() => fetch(req).catch(() => Response.error()))
    );
});

// ============================================================================
// 4. ระบบรับแจ้งเตือน Web Push ขณะปิดแอป และจับคู่หน้าต่างเป้าหมายอย่างแม่นยำ
// ============================================================================
function assignNonEmptyPushFields(target, source) {
    if (!source || typeof source !== 'object') return target;
    Object.entries(source).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
            target[k] = v;
        }
    });
    return target;
}

function parsePushEventPayload(event) {
    let raw = {};
    try {
        raw = event.data ? event.data.json() : {};
    } catch (e) {
        return {
            merged: { body: event.data ? event.data.text() : '' },
            rawLink: ''
        };
    }
    if (!raw || typeof raw !== 'object') return { merged: {}, rawLink: '' };

    const merged = {};
    if (!raw.notification && !raw.data && !raw.webpush) {
        assignNonEmptyPushFields(merged, raw);
    }
    assignNonEmptyPushFields(merged, raw.notification);
    assignNonEmptyPushFields(merged, raw.webpush?.notification);
    assignNonEmptyPushFields(merged, raw.data);

    const rawLink = String(
        merged.url ||
        merged.link ||
        raw?.fcmOptions?.link ||
        raw?.fcm_options?.link ||
        raw?.webpush?.fcm_options?.link ||
        merged.click_action ||
        ''
    ).trim();

    return { merged, rawLink };
}

self.addEventListener('push', (event) => {
    const { merged: payload, rawLink } = parsePushEventPayload(event);

    const title = String(payload.title || '🔔 แจ้งเตือนแผนงานบำรุงรักษา (PM)');
    const body = String(payload.body || 'มีแผนงานบำรุงรักษาถึงกำหนด แตะเพื่อเปิดดูรายละเอียด');
    const targetUrl = resolveAppTargetUrl(rawLink || './index.html?openPm=1');
    const iconUrl = resolveAppTargetUrl(payload.icon || './icon-main-192.png');
    const badgeUrl = resolveAppTargetUrl(payload.badge || './icon-main-192.png');

    const itemId = String(payload.id || payload.planId || '').trim();
    const rawTag = String(payload.tag || '').trim();
    const dedupTag = rawTag ||
        (itemId ? `pea-pm-${itemId}` : `pea-pm-${shortTagHash((payload.group || '') + '|' + title + '|' + body)}`);

    const notifData = {
        ...payload,
        url: targetUrl,
        id: itemId,
        group: String(payload.group || '')
    };

    const options = {
        body,
        icon: iconUrl,
        badge: badgeUrl,
        tag: dedupTag,
        renotify: true,
        requireInteraction: true,
        vibrate: [220, 100, 220],
        data: notifData
    };

    event.waitUntil(
        self.registration.showNotification(title, options).catch(() =>
            self.registration.showNotification(title, {
                body,
                tag: dedupTag,
                data: notifData
            }).catch(() => {})
        )
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const baseDir = self.location.origin + self.location.pathname.replace(/[^/]*$/, '');
    const notifData = (event.notification.data && typeof event.notification.data === 'object')
        ? event.notification.data
        : {};
    const targetFullUrl = resolveAppTargetUrl(notifData.url);
    const targetUrlObj = new URL(targetFullUrl);
    const targetRouteKey = normalizeAppRouteKey(targetFullUrl);
    const targetIsMainApp = isMainAppRouteKey(targetRouteKey);
    const shouldOpenPmModal = targetIsMainApp && targetUrlObj.searchParams.get('openPm') === '1';
    const rawTargetJobType = targetUrlObj.searchParams.get('jobType');
    const targetJobType = (rawTargetJobType === 'fault' || rawTargetJobType === 'outage') ? rawTargetJobType : '';

    event.waitUntil(
        (async () => {
            const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }).catch(() => []);
            const appClients = clientList.filter((c) => {
                if (!c.url || !c.url.startsWith(baseDir) || c.frameType === 'nested') return false;
                const clientRouteKey = normalizeAppRouteKey(c.url);
                if (!clientRouteKey) return false;
                return targetIsMainApp ? isMainAppRouteKey(clientRouteKey) : (clientRouteKey === targetRouteKey);
            });
            const exactRouteClients = appClients.filter((c) => normalizeAppRouteKey(c.url) === targetRouteKey);
            const candidatePool = exactRouteClients.length > 0 ? exactRouteClients : appClients;
            const topClient = candidatePool.find((c) => c.focused) ||
                              candidatePool.find((c) => c.visibilityState === 'visible') ||
                              candidatePool[0];

            if (topClient && 'focus' in topClient) {
                try {
                    let activeClient = topClient;
                    // 1) ปลุกหน้าต่างขึ้นหน้าสุดทันทีขณะที่สิทธิ์ User Activation ยังไม่หมดอายุ
                    const focusedClient = await topClient.focus();
                    if (focusedClient) activeClient = focusedClient;

                    // 2) ลิงก์ปฏิทิน PM บนหน้าหลัก: ส่งข้อความปลุกหน้าต่างปฏิทินทันทีโดยไม่ต้องรีโหลดหน้า
                    if (shouldOpenPmModal) {
                        activeClient.postMessage({
                            type: 'OPEN_PM_FROM_PUSH',
                            url: targetFullUrl,
                            data: notifData
                        });
                        return;
                    }

                    // 2.5) หากแท็บปัจจุบันเปิดหน้าช่าง (page2.html) อยู่แล้ว ให้สลับแท็บประเภทงานและดึงงานใหม่ทันทีโดยไม่รีโหลดหน้า
                    if (targetJobType && normalizeAppRouteKey(activeClient.url) === targetRouteKey) {
                        activeClient.postMessage({
                            type: 'SELECT_TECH_JOB_TYPE_FROM_PUSH',
                            jobType: targetJobType,
                            url: targetFullUrl,
                            data: notifData
                        });
                        return;
                    }

                    // 3) หน้าฟอร์มแยกหรือลิงก์พารามิเตอร์อื่น: สั่ง navigate โดยดัก catch แยกไม่ให้เปิดแท็บซ้ำ
                    if (activeClient.url !== targetFullUrl && typeof activeClient.navigate === 'function') {
                        await activeClient.navigate(targetFullUrl).catch(() => null);
                    }
                    return;
                } catch (err) {
                    // หาก focus() ล้มเหลวเพราะแท็บเดิมถูกระบบปฏิบัติการปิดคืนหน่วยความจำไปแล้ว ให้เปิดหน้าต่างใหม่ด้านล่าง
                }
            }

            if (self.clients.openWindow) {
                await self.clients.openWindow(targetFullUrl).catch(() => null);
            }
        })()
    );
});
// ==================== จบไฟล์ sw.js (v180) ====================
