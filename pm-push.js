// ============================================================================
// 📲 PEA SMART GRID — FIREBASE WEB PUSH CLIENT MODULE v1.3.4 (pm-push.js)
// ผูกเครื่องรับแจ้งเตือนแม้ปัดปิดแอป + ปลอดการชนกับ IndexedDB / โหมดซ้อม SCADA 100%
// โปรเจกต์: SamSrikacha (samsrikacha-da210)
// + อัปเกรดเชิงลึก v1.3.4 (เชื่อมสมบูรณ์กับ sw.js v180, PushAlerts.gs v2.2, Code.gs v6.9.4):
//   1) Pretty-URL /page2 (No .html) Target Routing Parity Across All Push Hooks
//   2) Trusted wrongNode Auto-Reroute + Cross-GAS Deployment Migration Cleanup (localNodeOnly)
//   3) Thai Unauthorized & SERVER_BUSY Retry Preservation in Unregister Queue
//   4) Exact Offline-Cached Icon Path Parity + Deduped Foreground Toast Channel
// ============================================================================
(function () {
    'use strict';

    // 1. ค่า Config ของโปรเจกต์ samsrikacha-da210 (Public Web Config)
    const FIREBASE_WEB_CONFIG = {
        apiKey: "AIzaSyCarWjdeay4cNJJ9PYYPcpL0dcznDbDDbU",
        authDomain: "samsrikacha-da210.firebaseapp.com",
        projectId: "samsrikacha-da210",
        storageBucket: "samsrikacha-da210.firebasestorage.app",
        messagingSenderId: "590526339452",
        appId: "1:590526339452:web:bfd057319595709f1e2cf9"
    };

    // 2. Web Push Public Certificate Key Pair (VAPID Key)
    const FIREBASE_VAPID_PUBLIC_KEY = "BOBDNQzpcQGdg3cCu4oSfjnSJc2P-LAoPFqEmlIwJSf8lUqnxxuKyA7aGbiCulbSuJ4nY8imwZKWEBAnmG0UuPI";

    const PUSH_TOKEN_KEY = 'elec_pm_fcm_token_v1';
    const PUSH_TOKEN_GRP_KEY = 'elec_pm_fcm_group_v1';
    const PUSH_TOKEN_API_KEY = 'elec_pm_fcm_api_url_v1';
    const PUSH_CONNECTING_KEY = 'elec_pm_fcm_connecting_ts_v1';
    const PENDING_UNREG_KEY = 'elec_pm_fcm_pending_unreg_v1';
    const PENDING_OPEN_PM_SESSION_KEY = 'elec_pm_pending_open_after_login_v1';
    const SYNC_LEASE_KEY = 'elec_pm_push_sync_lease_v1';
    const SAVED_SCHED_SIG_LEGACY_KEY = 'elec_pm_push_sched_sig_v1';
    const SAVED_SCHED_SIG_MAP_KEY = 'elec_pm_push_sched_sig_map_v2';
    const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
    const PM_TOMBSTONES_KEY = 'elec_pm_tombstones_v1';
    const PM_SYNC_CHANNEL = 'pea_pm_live_sync_v1';

    const MAX_PUSH_SCHEDULE_ITEMS = 55;
    const MAX_PUSH_JSON_BYTES = 7500; // กันทะลุเพดาน 9 KB (9,216 Bytes) ของ PropertiesService ใน GAS
    const SW_READY_TIMEOUT_MS = 10000;
    const FCM_TOKEN_TIMEOUT_MS = 15000;
    const SCRIPT_LOAD_TIMEOUT_MS = 15000;
    const POST_GAS_TIMEOUT_MS = 18000;
    const SYNC_LEASE_TTL_MS = 20000;
    const FG_DEDUP_WINDOW_MS = 8000;
    const MAX_SYNC_BACKOFF_RETRIES = 5;
    const MAX_UNREG_ATTEMPTS = 5;
    const MAX_UNREG_AGE_MS = 3 * 86400000;
    const MAX_MAINT_COOLDOWN_MS = 10 * 60 * 1000;

    function detectInternalSubframePush() {
        if (window.self === window.top) return false;
        try {
            const sp = new URLSearchParams(window.location.search || '');
            if (sp.get('dock') === '1' || sp.get('subframe') === '1') return true;
        } catch (e) {}
        try {
            const fe = window.frameElement;
            if (fe) {
                const fid = String(fe.id || '').trim().toLowerCase();
                if (
                    fid === 'leftbrowseriframe' ||
                    fid === 'peavoicesubtooliframe' ||
                    fid === 'pealivepublicradariframe' ||
                    fe.hasAttribute('data-pea-subframe')
                ) {
                    return true;
                }
            }
        } catch (e) {
            return false;
        }
        try {
            const pDoc = window.parent && window.parent !== window.self ? window.parent.document : null;
            if (pDoc && (pDoc.getElementById('mainAppContent') || pDoc.getElementById('leftBrowserDock') || pDoc.getElementById('leftBrowserIframe'))) {
                return true;
            }
        } catch (e) {
            return false;
        }
        return false;
    }

    const isEmbeddedFrame = (window.PeaCore && typeof window.PeaCore.isEmbeddedIframe === 'boolean')
        ? window.PeaCore.isEmbeddedIframe
        : detectInternalSubframePush();
    const clientTabId = 'pmpush_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const scriptPromises = new Map();
    const recentFgNotifMap = new Map();
    const learnedWrongNodeRedirects = new Map();

    let fcmMessagingInstance = null;
    let foregroundListenerAttached = false;
    let bgSessionInitStarted = false;
    let isTokenMaintInFlight = false;
    let bgInitFailCount = 0;
    let bgInitCooldownUntil = 0;
    let rebindFailCount = 0;
    let rebindCooldownUntil = 0;
    let lastRebindTargetKey = '';
    let syncDebounceTimer = null;
    let syncRetryTimer = null;
    let syncRetryCount = 0;
    let isSyncInFlight = false;
    let pendingSyncAfterFlight = false;
    let pendingSyncForce = false;
    let pendingSyncAllowEmbedded = false;
    let deferredSyncDuringSim = false;
    let isEnablingPush = false;
    let isRebindingBranch = false;
    let isUnregisteringToken = false;
    let isUpdatingBtnDom = false;
    let pendingOpenPmOnLogin = false;
    let wasLoggedInSession = false;
    let lastKnownBangkokDay = 0;
    let lastActiveAuthSnapshot = null;
    let lastBoundTokenSnapshot = null;
    let openPmPollTimer = null;
    let permBtnObserver = null;
    let observedPermBtnEl = null;
    let pmBc = null;

    // ========================================================================
    // 1. ตัวช่วยอ่าน-เขียนปลอดภัย, Hash ย่อขนาด, เวลาไทย GMT+7 & แยกโหนด 40 กฟส.
    // ========================================================================
    function rawGetPush(key) {
        try {
            const Core = window.PeaCore;
            return Core && typeof Core.rawStorageGet === 'function'
                ? Core.rawStorageGet(key)
                : localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    function safeLocalSet(key, val) {
        try {
            localStorage.setItem(key, String(val ?? ''));
            return true;
        } catch (e) {
            return false;
        }
    }

    function safeLocalRemove(key) {
        try {
            localStorage.removeItem(key);
        } catch (e) {}
    }

    function safeSessionGet(key) {
        try { return window.sessionStorage.getItem(key); } catch (e) { return null; }
    }

    function safeSessionSet(key, val) {
        try { window.sessionStorage.setItem(key, String(val ?? '')); } catch (e) {}
    }

    function safeSessionRemove(key) {
        try { window.sessionStorage.removeItem(key); } catch (e) {}
    }

    function notifyMsg(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
        else console.log('[PM-Push]', msg);
    }

    // รองรับทั้งพาธเต็ม /page2.html และ Pretty URL /page2 ให้ตรงกับ sw.js (v180)
    function getCurrentPmPageTargetUrl() {
        return /(?:^|\/)page2(?:\.html)?$/i.test(location.pathname)
            ? './page2.html?openPm=1'
            : './index.html?openPm=1';
    }

    function extractGasDeploymentId(urlStr) {
        const m = String(urlStr || '').trim().match(/\/s\/([a-zA-Z0-9_-]{20,})(?:\/|$)/i);
        return m ? m[1] : '';
    }

    // คืน true เฉพาะกรณีที่ทั้งสองลิงก์เป็น Google Apps Script คนละ Deployment ID จริง
    // (ไม่กระทบกรณีสลับลิงก์ระหว่าง Cloudflare Worker Proxy กับ GAS โหนดเดิม)
    function areDifferentGasDeployments(urlA, urlB) {
        const idA = extractGasDeploymentId(urlA);
        const idB = extractGasDeploymentId(urlB);
        return Boolean(idA && idB && idA !== idB);
    }

    // ป้องกันการส่งต่อข้อมูลยืนยันตัวตนไปยังโดเมนแปลกปลอมเมื่อได้รับสัญญาณ wrongNode
    function isTrustedPushBackendUrl(urlStr) {
        const s = String(urlStr || '').trim();
        if (!s || s.length > 500) return false;
        return /^https:\/\/(?:script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[a-zA-Z0-9_-]{20,}|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.workers\.dev(?:\/|$))/i.test(s);
    }

    function withTimeout(promise, ms, timeoutMsg) {
        let timer = null;
        const tPromise = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(timeoutMsg || 'การเชื่อมต่อใช้เวลานานเกินกำหนด')), ms);
        });
        return Promise.race([promise, tPromise]).finally(() => {
            if (timer) clearTimeout(timer);
        });
    }

    function isNetworkTimeoutOrOfflineError(err) {
        if (navigator.onLine === false) return true;
        const msg = String(err?.message || err || '').toLowerCase();
        return /timeout|เกินเวลา|นานเกินกำหนด|network|failed to fetch|load failed|abort/i.test(msg);
    }

    function calcMaintCooldownMs(failCount) {
        const step = Math.max(0, Math.min(6, (Number(failCount) || 1) - 1));
        return Math.min(MAX_MAINT_COOLDOWN_MS, 15000 * Math.pow(2, step));
    }

    function resetMaintCooldowns() {
        bgInitFailCount = 0;
        bgInitCooldownUntil = 0;
        rebindFailCount = 0;
        rebindCooldownUntil = 0;
    }

    function cyrb53Hash(str, seed = 0) {
        const s = String(str ?? '');
        let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
        for (let i = 0; i < s.length; i++) {
            const ch = s.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
    }

    function buildCompactScheduleSig(grp, todayDays, apiUrl, strippedArr) {
        const jsonStr = JSON.stringify(strippedArr || []);
        const hA = cyrb53Hash(jsonStr, 0);
        const hB = cyrb53Hash(jsonStr, 7);
        const uHash = cyrb53Hash(String(apiUrl || '').split('?')[0], 3);
        return `${grp}|${todayDays}|${uHash}|${strippedArr.length}:${jsonStr.length}:${hA}${hB}`;
    }

    function isBackendResponseOk(data) {
        if (!data || typeof data !== 'object') return false;
        if (data.ok === false || data.status === 'error' || data.skippedViewer || data.wrongNode || data.busy) return false;
        return data.ok === true || data.status === 'ok';
    }

    function extractBackendError(data, fallbackMsg) {
        return String(data?.error || data?.message || data?.detail || fallbackMsg || 'เซิร์ฟเวอร์ปฏิเสธคำขอ');
    }

    function normPushGrpRaw(raw) {
        if (typeof window.normalizePeaGroupName === 'function') {
            const norm = window.normalizePeaGroupName(raw) || '';
            if (!norm || norm.toLowerCase() === 'admin' || norm.toUpperCase() === 'ALL' || norm === '__ADMIN_ALL__') return '';
            return norm;
        }
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }

    function normPushGrp(raw) {
        return normPushGrpRaw(raw) || 'กฟส.บึง';
    }

    function extractItemOwnerGroup(item) {
        return normPushGrp(item?.ownerGroup || item?.peaGroup || item?.group || '');
    }

    function isViewerOnly() {
        if (typeof window.isViewerRole === 'function') return Boolean(window.isViewerRole());
        return String(rawGetPush('elec_app_current_role') || '').trim() === 'viewer';
    }

    function isAdminAllBranchesMode() {
        const rawStored = String(rawGetPush('elec_app_current_group') || '').trim();
        const explicitGrp = normPushGrpRaw(rawStored);
        return typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin() && !explicitGrp;
    }

    // คืนชื่อสาขาเฉพาะเมื่อผู้ใช้เลือกสังกัดสาขาไว้จริงเท่านั้น (ไม่ดึงค่าเริ่มต้น 'กฟส.บึง' ตอนแอดมินเปิดมุมมองรวม ALL)
    function getExplicitActiveBranch() {
        if (isAdminAllBranchesMode()) return '';
        const rawStored = String(rawGetPush('elec_app_current_group') || '').trim();
        const normStored = normPushGrpRaw(rawStored);
        if (normStored) return normStored;
        if (/^(all|admin|__admin_all__)$/i.test(rawStored)) return '';
        if (typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin()) return '';
        const fnGrp = typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '';
        return normPushGrpRaw(fnGrp);
    }

    function getUserGroupForTokenBinding() {
        const explicit = getExplicitActiveBranch();
        if (explicit) return explicit;
        const savedTokGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || '');
        if (savedTokGrp) return savedTokGrp;
        const lastPmGrp = normPushGrpRaw(rawGetPush('elec_pm_last_group_v1') || '');
        if (lastPmGrp) return lastPmGrp;
        const lastLoggedGrp = normPushGrpRaw(rawGetPush('elec_last_logged_group_name') || '');
        if (lastLoggedGrp) return lastLoggedGrp;
        return 'กฟส.บึง';
    }

    function getPinOwnerGroup(pin) {
        const direct = normPushGrpRaw(pin?.ownerGroup || pin?.peaGroup || pin?.group || '');
        if (direct) return direct;
        if (pin?.ownerUser && typeof window.getUserGroupName === 'function') {
            const g = window.getUserGroupName(pin.ownerUser);
            if (normPushGrpRaw(g)) return normPushGrpRaw(g);
        }
        return 'กฟส.บึง';
    }

    function getCloudUrlForGroup(groupName) {
        const Core = window.PeaCore;
        const cleanGrp = normPushGrpRaw(groupName);
        let candidate = '';

        if (cleanGrp) {
            if (typeof window.getApiUrlForGroup === 'function') {
                const u = String(window.getApiUrlForGroup(cleanGrp) || '').trim();
                if (u) candidate = u;
            }
            if (!candidate && typeof Core?.getWorkerUrlForGroupFromCache === 'function') {
                const w = String(Core.getWorkerUrlForGroupFromCache(cleanGrp) || '').trim();
                if (w) candidate = w;
            }
        }

        if (!candidate) {
            candidate = String(
                (typeof window.getActiveCloudApiUrl === 'function' ? window.getActiveCloudApiUrl(false) : '') ||
                rawGetPush('elec_pm_last_api_url_v1') ||
                rawGetPush('elec_cloud_user_api_url') ||
                rawGetPush('elec_cloud_api_url') ||
                window.CLOUD_API_URL ||
                ''
            ).trim();
        }

        if (cleanGrp && candidate) {
            const redirected = learnedWrongNodeRedirects.get(`${cleanGrp}|${candidate}`);
            if (redirected) return redirected;
        }
        return candidate;
    }

    function getPushAuthPayloadFields(authOverride = null) {
        if (authOverride && (authOverride.authUser || authOverride.authToken)) {
            return {
                authUser: authOverride.authUser || '',
                authToken: authOverride.authToken || '',
                sessionToken: authOverride.sessionToken || authOverride.authToken || '',
                _pmDirectShardSync: true
            };
        }
        const authUser = String(rawGetPush('elec_app_current_user') || '').trim();
        const tokenVal = String(
            rawGetPush('elec_app_session_token') ||
            rawGetPush('elec_app_auth_token') ||
            rawGetPush('elec_tech_session_token') ||
            ''
        ).trim();
        return {
            authUser,
            authToken: tokenVal,
            sessionToken: tokenVal,
            _pmDirectShardSync: true
        };
    }

    function refreshCachedSnapshots() {
        if (rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly()) {
            const snap = getPushAuthPayloadFields();
            if (snap.authUser || snap.authToken) {
                lastActiveAuthSnapshot = snap;
            }
        }
        const tok = String(rawGetPush(PUSH_TOKEN_KEY) || '').trim();
        if (tok) {
            const grp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || '') || getUserGroupForTokenBinding();
            const apiUrl = String(rawGetPush(PUSH_TOKEN_API_KEY) || getCloudUrlForGroup(grp) || '').trim();
            lastBoundTokenSnapshot = { token: tok, group: grp, apiUrl };
        }
    }

    async function postToGas(payload, targetGroupOverride = '', explicitUrlOverride = '', authOverride = null, useUnloadBeacon = false, allowWrongNodeRetry = true) {
        const targetGrp = normPushGrpRaw(targetGroupOverride || payload?.group || '');
        const apiUrl = String(explicitUrlOverride || getCloudUrlForGroup(targetGrp)).trim();
        if (!apiUrl) throw new Error('ไม่พบลิงก์เซิร์ฟเวอร์หลังบ้านของสาขา');

        window.PeaCore?.unlockCloudWrite?.(15000);
        const bodyStr = JSON.stringify({
            ...getPushAuthPayloadFields(authOverride),
            ...payload
        });

        // จังหวะปิดหรือรีโหลดเพจขณะ Logout ใช้ sendBeacon เป็นด่านหน้าเพื่อให้เบราว์เซอร์ส่งผ่าน Redirect ของ GAS จนจบ
        if (useUnloadBeacon && typeof navigator.sendBeacon === 'function' && bodyStr.length < 60000) {
            try {
                const queued = navigator.sendBeacon(apiUrl, new Blob([bodyStr], { type: 'text/plain;charset=utf-8' }));
                if (queued) return { data: { ok: true, status: 'ok', beaconQueued: true }, apiUrl };
            } catch (e) {}
        }

        const controller = (typeof AbortController !== 'undefined' && !useUnloadBeacon) ? new AbortController() : null;
        const abortTimer = controller ? setTimeout(() => controller.abort(), POST_GAS_TIMEOUT_MS) : null;

        let data = null;
        try {
            const fetchOpts = {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyStr
            };
            if (controller) fetchOpts.signal = controller.signal;
            if (useUnloadBeacon && bodyStr.length < 60000) fetchOpts.keepalive = true;

            const res = await fetch(apiUrl, fetchOpts);
            data = await res.json().catch(() => null);
            if (!data) throw new Error(`เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ${res.status})`);
        } catch (err) {
            if (err?.name === 'AbortError') {
                throw new Error('เซิร์ฟเวอร์ตอบสนองช้าเกินกำหนด กรุณาลองใหม่อีกครั้ง');
            }
            throw err;
        } finally {
            if (abortTimer) clearTimeout(abortTimer);
        }

        // สลับโหนดอัตโนมัติทันทีเมื่อ Code.gs / PushAlerts.gs แจ้ง wrongNode พร้อมชี้เป้า targetApiUrl
        if (allowWrongNodeRetry && !useUnloadBeacon && data?.wrongNode && data.targetApiUrl) {
            const nextNodeUrl = String(data.targetApiUrl).trim();
            if (nextNodeUrl && nextNodeUrl !== apiUrl && isTrustedPushBackendUrl(nextNodeUrl)) {
                if (targetGrp) {
                    learnedWrongNodeRedirects.set(`${targetGrp}|${apiUrl}`, nextNodeUrl);
                    if (learnedWrongNodeRedirects.size > 60) {
                        const firstKey = learnedWrongNodeRedirects.keys().next().value;
                        if (firstKey) learnedWrongNodeRedirects.delete(firstKey);
                    }
                }
                return postToGas(payload, targetGrp, nextNodeUrl, authOverride, false, false);
            }
        }

        return { data, apiUrl };
    }

    // ========================================================================
    // 2. ตัวแปลงวันเวลาอิง GMT+7 แท้ (รองรับ ISO UTC '...Z' จาก Google Sheets)
    // ========================================================================
    function parseExplicitTzIsoMs(str) {
        const s = String(str || '').trim();
        const m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|([+-])(\d{2}):?(\d{2}))$/i);
        if (!m) return null;
        let yr = parseInt(m[1], 10);
        if (yr > 2400) yr -= 543;
        const mo = parseInt(m[2], 10), da = parseInt(m[3], 10);
        if (!formatValidYmdOrEmpty(yr, mo, da)) return null;
        const hh = parseInt(m[4], 10), mm = parseInt(m[5], 10), ss = parseInt(m[6] || '0', 10);
        if (hh > 23 || mm > 59 || ss > 59) return null;
        const msSub = m[7] ? (parseInt((m[7] + '00').slice(0, 3), 10) || 0) : 0;
        let utcMs = Date.UTC(yr, mo - 1, da, hh, mm, ss, msSub);
        if (m[8].toUpperCase() !== 'Z') {
            const sign = m[9] === '-' ? -1 : 1;
            const offsetMin = parseInt(m[10], 10) * 60 + parseInt(m[11], 10);
            utcMs -= sign * offsetMin * 60000;
        }
        return isNaN(utcMs) ? null : utcMs;
    }

    function parsePushDateMs(rawVal) {
        if (!rawVal || rawVal === true) return 0;
        if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
        const s = String(rawVal).trim();
        if (!s || s === '-') return 0;
        if (/^\d{10,15}$/.test(s)) {
            const n = s.length === 10 ? Number(s) * 1000 : Number(s);
            return (!isNaN(n) && n > 0) ? n : 0;
        }

        const tzMs = parseExplicitTzIsoMs(s);
        if (tzMs !== null) return tzMs > 0 ? tzMs : 0;

        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,6}))?)?)?/);
        if (th) {
            let d = parseInt(th[1], 10) || 1, m = parseInt(th[2], 10) || 1, yr = parseInt(th[3], 10) || 2569;
            if (m > 12 && d <= 12) { const tmp = d; d = m; m = tmp; }
            if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
            else if (yr > 2400) yr -= 543;
            const msSub = th[7] ? (parseInt((th[7] + '00').slice(0, 3), 10) || 0) : 0;
            const ms = Date.UTC(yr, m - 1, d, parseInt(th[4] || '0', 10), parseInt(th[5] || '0', 10), parseInt(th[6] || '0', 10), msSub) - (7 * 3600 * 1000);
            if (!isNaN(ms) && ms > 0) return ms;
        }

        const isoNoTz = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,6}))?)?)?$/);
        if (isoNoTz) {
            let yr2 = parseInt(isoNoTz[1], 10);
            if (yr2 > 2400) yr2 -= 543;
            const msSub2 = isoNoTz[7] ? (parseInt((isoNoTz[7] + '00').slice(0, 3), 10) || 0) : 0;
            const ms2 = Date.UTC(yr2, (parseInt(isoNoTz[2], 10) || 1) - 1, parseInt(isoNoTz[3], 10) || 1, parseInt(isoNoTz[4] || '0', 10), parseInt(isoNoTz[5] || '0', 10), parseInt(isoNoTz[6] || '0', 10), msSub2) - (7 * 3600 * 1000);
            if (!isNaN(ms2) && ms2 > 0) return ms2;
        }

        const t = new Date(s).getTime();
        return isNaN(t) ? 0 : t;
    }

    function formatValidYmdOrEmpty(yr, mo, da) {
        if (!yr || mo < 1 || mo > 12 || da < 1 || da > 31) return '';
        const chk = new Date(Date.UTC(yr, mo - 1, da));
        if (chk.getUTCFullYear() !== yr || (chk.getUTCMonth() + 1) !== mo || chk.getUTCDate() !== da) {
            return '';
        }
        return `${String(yr).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }

    function normalizeToIsoYmd(rawDate) {
        const s = String(rawDate || '').trim();
        if (!s) return '';

        // หากเป็นสตริงที่มีโซนเวลาชัดเจน เช่น "2026-11-29T17:00:00.000Z" ให้แปลงเป็นวันตามเวลาไทย GMT+7 ก่อน
        const tzMs = parseExplicitTzIsoMs(s);
        if (tzMs !== null) {
            const bkk = new Date(tzMs + 7 * 3600 * 1000);
            return formatValidYmdOrEmpty(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, bkk.getUTCDate());
        }

        const isoM = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (isoM) {
            let yr = parseInt(isoM[1], 10);
            const mo = parseInt(isoM[2], 10);
            const da = parseInt(isoM[3], 10);
            if (yr > 2400) yr -= 543;
            return formatValidYmdOrEmpty(yr, mo, da);
        }
        const thM = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)/);
        if (thM) {
            let da = parseInt(thM[1], 10);
            let mo = parseInt(thM[2], 10);
            let yr = parseInt(thM[3], 10);
            if (mo > 12 && da <= 12) { const tmp = da; da = mo; mo = tmp; }
            if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
            else if (yr > 2400) yr -= 543;
            return formatValidYmdOrEmpty(yr, mo, da);
        }
        return '';
    }

    // คืนเฉพาะรูปแบบมาตรฐาน "HH:mm", "YYYY-MM-DDTHH:mm" หรือ "YYYY-MM-DD" ตามเวลาไทย GMT+7
    function normalizeCustomAlertTimeStr(rawCt) {
        const s = String(rawCt || '').trim();
        if (!s) return '';

        const timeOnly = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?$/);
        if (timeOnly) {
            const hh = parseInt(timeOnly[1], 10);
            const mm = parseInt(timeOnly[2], 10);
            if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
                return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            }
            return '';
        }

        const tzMs = parseExplicitTzIsoMs(s);
        if (tzMs !== null) {
            const bkk = new Date(tzMs + 7 * 3600 * 1000);
            const ymd = formatValidYmdOrEmpty(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, bkk.getUTCDate());
            if (!ymd) return '';
            const hh = String(bkk.getUTCHours()).padStart(2, '0');
            const mm = String(bkk.getUTCMinutes()).padStart(2, '0');
            return `${ymd}T${hh}:${mm}`;
        }

        const isoFull = s.match(/^(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})(?:[T,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
        if (isoFull) {
            const ymd = normalizeToIsoYmd(isoFull[1]);
            if (!ymd) return '';
            if (isoFull[2] !== undefined && isoFull[3] !== undefined) {
                const hh = parseInt(isoFull[2], 10);
                const mm = parseInt(isoFull[3], 10);
                if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
                return `${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            }
            return ymd;
        }

        const thFull = s.match(/^(\d{1,2}[\/\-]\d{1,2}[\/\-](?:\d{4}|\d{2}))(?:[T,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
        if (thFull) {
            const ymd = normalizeToIsoYmd(thFull[1]);
            if (!ymd) return '';
            if (thFull[2] !== undefined && thFull[3] !== undefined) {
                const hh = parseInt(thFull[2], 10);
                const mm = parseInt(thFull[3], 10);
                if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
                return `${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            }
            return ymd;
        }

        return '';
    }

    function getTodayBangkokEpochDays() {
        const bkk = new Date(Date.now() + 7 * 3600 * 1000);
        return Math.floor(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), bkk.getUTCDate()) / 86400000);
    }

    function ymdToEpochDays(ymdStr) {
        const m = String(ymdStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
    }

    function utf8ByteLength(str) {
        const s = String(str ?? '');
        if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
        try { return unescape(encodeURIComponent(s)).length; } catch (e) { return s.length * 3; }
    }

    // ========================================================================
    // 3. ตรวจสอบ Service Worker เฉพาะโฟลเดอร์แอป & โหลด Firebase Messaging SDK
    // ========================================================================
    async function ensureAppServiceWorkerRegistration() {
        const expectedSwUrl = new URL('./sw.js', location.href);
        const expectedScope = new URL('./', location.href).href;

        let reg = await navigator.serviceWorker.getRegistration(expectedScope).catch(() => null);
        const currentScript = reg?.active?.scriptURL || reg?.waiting?.scriptURL || reg?.installing?.scriptURL || '';
        let scriptMatches = false;
        if (currentScript) {
            try { scriptMatches = new URL(currentScript).pathname === expectedSwUrl.pathname; } catch (e) {}
        }

        if (!reg || reg.scope !== expectedScope || !scriptMatches) {
            reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
        }

        if (reg.active && reg.active.state === 'activated') return reg;

        const waitActivation = new Promise((resolve, reject) => {
            const worker = reg.installing || reg.waiting;
            if (!worker) {
                navigator.serviceWorker.ready.then(resolve).catch(reject);
                return;
            }
            const onState = () => {
                if (worker.state === 'activated') {
                    worker.removeEventListener('statechange', onState);
                    resolve(reg);
                } else if (worker.state === 'redundant') {
                    worker.removeEventListener('statechange', onState);
                    navigator.serviceWorker.ready.then(resolve).catch(reject);
                }
            };
            worker.addEventListener('statechange', onState);
        });

        return withTimeout(waitActivation, SW_READY_TIMEOUT_MS, 'Service Worker ยังไม่พร้อมทำงาน กรุณารีเฟรชหน้าเว็บ');
    }

    // ตัดท่อรับ Push ระดับเบราว์เซอร์ทันทีโดยไม่ง้อการโหลด Firebase SDK (ทำงานได้แม้ตอนออฟไลน์)
    async function unsubscribeBrowserPushEndpoint() {
        if (!('serviceWorker' in navigator)) return;
        try {
            const expectedScope = new URL('./', location.href).href;
            const reg = await navigator.serviceWorker.getRegistration(expectedScope).catch(() => null) ||
                        await navigator.serviceWorker.getRegistration().catch(() => null);
            const sub = await reg?.pushManager?.getSubscription().catch(() => null);
            if (sub) await sub.unsubscribe().catch(() => {});
        } catch (e) {}
    }

    function loadScriptOnce(src, isReadyFn) {
        if (typeof isReadyFn === 'function' && isReadyFn()) return Promise.resolve(true);
        if (scriptPromises.has(src)) return scriptPromises.get(src);

        const p = new Promise((resolve, reject) => {
            let settled = false;
            const finishOk = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(true);
            };
            const finishErr = (msg) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                scriptPromises.delete(src);
                reject(new Error(msg));
            };
            const timer = setTimeout(() => {
                finishErr('หมดเวลาโหลดไลบรารี Firebase กรุณาเช็กสัญญาณอินเทอร์เน็ต');
            }, SCRIPT_LOAD_TIMEOUT_MS);

            const existing = document.querySelector(`script[src="${src}"]`);
            if (existing) {
                if (typeof isReadyFn === 'function' ? isReadyFn() : Boolean(window.firebase)) {
                    return finishOk();
                }
                existing.addEventListener('load', finishOk, { once: true });
                existing.addEventListener('error', () => {
                    existing.remove();
                    finishErr('โหลดไลบรารี Firebase ไม่สำเร็จ กรุณาเช็กอินเทอร์เน็ต');
                }, { once: true });
                return;
            }

            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = finishOk;
            s.onerror = () => {
                s.remove();
                finishErr('โหลดไลบรารี Firebase ไม่สำเร็จ กรุณาเช็กอินเทอร์เน็ต');
            };
            document.head.appendChild(s);
        });
        scriptPromises.set(src, p);
        return p;
    }

    function showDedupedForegroundToast(title, body, dedupTag) {
        const cleanTitle = String(title || '📅 แจ้งเตือนแผนงาน PM').trim();
        const cleanBody = String(body || '').trim();
        const cleanTag = String(dedupTag || ('pea-pm-' + getTodayBangkokEpochDays())).trim();
        const nowMs = Date.now();
        const sigKey = `${cleanTag}|${cleanTitle}|${cleanBody}`;
        const prevShownMs = recentFgNotifMap.get(sigKey) || 0;
        if (nowMs - prevShownMs < FG_DEDUP_WINDOW_MS) return false;

        recentFgNotifMap.set(sigKey, nowMs);
        if (recentFgNotifMap.size > 40) {
            recentFgNotifMap.forEach((ts, k) => { if (nowMs - ts > 60000) recentFgNotifMap.delete(k); });
        }
        notifyMsg(`🔔 ${cleanTitle}${cleanBody ? ' — ' + cleanBody : ''}`);
        return true;
    }

    function attachForegroundPushHandler(messaging) {
        if (!messaging || foregroundListenerAttached || typeof messaging.onMessage !== 'function') return;
        foregroundListenerAttached = true;
        messaging.onMessage((payload) => {
            const title = payload?.notification?.title || payload?.data?.title || '📅 แจ้งเตือนแผนงาน PM';
            const body = payload?.notification?.body || payload?.data?.body || '';
            const dedupTag = String(
                payload?.data?.tag ||
                payload?.notification?.tag ||
                ('pea-pm-' + (payload?.data?.id || payload?.data?.planId || getTodayBangkokEpochDays()))
            ).trim();

            if (!showDedupedForegroundToast(title, body, dedupTag)) return;

            if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
                const targetUrl = payload?.data?.url || getCurrentPmPageTargetUrl();
                ensureAppServiceWorkerRegistration().then(async (reg) => {
                    if (typeof reg.getNotifications === 'function') {
                        const shown = await reg.getNotifications({ tag: dedupTag }).catch(() => []);
                        const justShownBySw = Array.isArray(shown) && shown.some((n) =>
                            String(n.body || '') === body && Math.abs(Date.now() - (Number(n.timestamp) || 0)) < FG_DEDUP_WINDOW_MS
                        );
                        if (justShownBySw) return;
                    }
                    // ใช้พาธ './icon-main-192.png' ให้ตรงกับคีย์แคชออฟไลน์ใน sw.js (v180) 100%
                    await reg.showNotification(title, {
                        body,
                        icon: './icon-main-192.png',
                        badge: './icon-main-192.png',
                        tag: dedupTag,
                        renotify: true,
                        data: { ...(payload?.data || {}), url: targetUrl }
                    });
                }).catch(() => {});
            }
        });
    }

    async function ensureFirebaseMessaging() {
        if (fcmMessagingInstance) return fcmMessagingInstance;
        await loadScriptOnce(
            'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
            () => Boolean(window.firebase && typeof window.firebase.initializeApp === 'function')
        );
        await loadScriptOnce(
            'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js',
            () => Boolean(window.firebase && typeof window.firebase.messaging === 'function')
        );
        if (typeof window.firebase.messaging.isSupported === 'function' && !window.firebase.messaging.isSupported()) {
            throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Push (กรุณาเปิดผ่าน Chrome / Safari หรือเพิ่มลงหน้าจอโฮม)');
        }
        if (!(window.firebase?.apps || []).some((a) => a && a.name === '[DEFAULT]')) {
            window.firebase.initializeApp(FIREBASE_WEB_CONFIG);
        }
        fcmMessagingInstance = window.firebase.messaging();
        attachForegroundPushHandler(fcmMessagingInstance);
        return fcmMessagingInstance;
    }

    // ========================================================================
    // 4. ระบบคัดกรองตารางแจ้งเตือน, Cross-Tab Lease Lock & Exponential Backoff
    // ========================================================================
    function writeSyncLease() {
        safeLocalSet(SYNC_LEASE_KEY, JSON.stringify({ holder: clientTabId, until: Date.now() + SYNC_LEASE_TTL_MS }));
    }

    function acquireSyncLease(forceClaim = false) {
        const now = Date.now();
        if (!forceClaim) {
            try {
                const cur = JSON.parse(rawGetPush(SYNC_LEASE_KEY) || 'null');
                if (cur && cur.holder && cur.holder !== clientTabId && Number(cur.until) > now) {
                    return false;
                }
            } catch (e) {}
        }
        writeSyncLease();
        return true;
    }

    function releaseSyncLease() {
        try {
            const cur = JSON.parse(rawGetPush(SYNC_LEASE_KEY) || 'null');
            if (!cur || cur.holder === clientTabId) safeLocalRemove(SYNC_LEASE_KEY);
        } catch (e) {
            safeLocalRemove(SYNC_LEASE_KEY);
        }
    }

    function loadSyncedSigMap() {
        let map = {};
        try {
            map = JSON.parse(rawGetPush(SAVED_SCHED_SIG_MAP_KEY) || '{}') || {};
            if (typeof map !== 'object' || Array.isArray(map)) map = {};
        } catch (e) {
            map = {};
        }
        return map;
    }

    function saveSyncedSigForGroup(grp, sig) {
        const map = loadSyncedSigMap();
        map[grp] = sig;
        safeLocalSet(SAVED_SCHED_SIG_MAP_KEY, JSON.stringify(map));
        safeLocalRemove(SAVED_SCHED_SIG_LEGACY_KEY);
    }

    function loadPmTombstoneMap() {
        const out = new Map();
        try {
            const parsed = JSON.parse(rawGetPush(PM_TOMBSTONES_KEY) || '{}');
            if (Array.isArray(parsed)) {
                parsed.forEach((it) => {
                    if (!it) return;
                    if (typeof it === 'string') out.set(it, 0);
                    else if (it.id) out.set(String(it.id), parsePushDateMs(it.deletedAt || it.updatedAt || it.ts));
                });
            } else if (parsed && typeof parsed === 'object') {
                Object.entries(parsed).forEach(([id, val]) => {
                    if (!id) return;
                    const ms = (val && typeof val === 'object')
                        ? parsePushDateMs(val.deletedAt || val.updatedAt || val.ts)
                        : parsePushDateMs(val);
                    out.set(id, ms);
                });
            }
        } catch (e) {}
        return out;
    }

    function calcAlertPriorityScore(item, todayDays) {
        const evDays = ymdToEpochDays(item.date);
        if (evDays === null) return null;
        const daysUntilEvent = evDays - todayDays;
        const notifyBefore = Math.max(0, Math.min(60, Number(item.notifyDaysBefore ?? 3) || 0));

        let hasCustomToday = false;
        let minCustomFutureOffset = null;
        let hasTimeOnlyCustom = false;

        if (Array.isArray(item.customAlertTimes)) {
            item.customAlertTimes.forEach((ct) => {
                const s = String(ct || '').trim();
                if (!s) return;
                if (/^\d{2}:\d{2}$/.test(s)) {
                    hasTimeOnlyCustom = true;
                    return;
                }
                const ymd = normalizeToIsoYmd(s);
                if (!ymd) return;
                const cDays = ymdToEpochDays(ymd);
                if (cDays === null) return;
                const diff = cDays - todayDays;
                if (diff === 0) {
                    hasCustomToday = true;
                } else if (diff > 0 && (minCustomFutureOffset === null || diff < minCustomFutureOffset)) {
                    minCustomFutureOffset = diff;
                }
            });
        }

        if (item.alertMode === 'custom_only' && !hasTimeOnlyCustom) {
            if (!hasCustomToday && minCustomFutureOffset === null) return null;
        } else if (daysUntilEvent < 0 && !hasCustomToday && minCustomFutureOffset === null) {
            return null;
        }

        const usesEventWindow = (item.alertMode !== 'custom_only' && item.alertMode !== 'off') || hasTimeOnlyCustom;
        const windowStartOffset = usesEventWindow ? (daysUntilEvent - notifyBefore) : null;

        const isActiveToday =
            hasCustomToday ||
            (windowStartOffset !== null && windowStartOffset <= 0 && daysUntilEvent >= 0);

        if (isActiveToday) {
            return Math.max(0, daysUntilEvent) * 0.01;
        }

        const futureOffsets = [windowStartOffset, minCustomFutureOffset].filter((v) => v !== null && v > 0);
        if (futureOffsets.length > 0) {
            return 10 + Math.min(...futureOffsets);
        }
        if (usesEventWindow && daysUntilEvent >= 0) {
            return 10 + daysUntilEvent;
        }
        return null;
    }

    function buildStrippedScheduleForGroup(targetGrp, rawPlans, scadaPins, delPinsMap, pmTombstones, includeScadaDue, todayDays) {
        const byId = new Map();

        const putCandidate = (entry, score, recencyMs) => {
            const prev = byId.get(entry.id);
            if (!prev || recencyMs > prev.recencyMs || (recencyMs === prev.recencyMs && score < prev.score)) {
                byId.set(entry.id, { entry, score, recencyMs });
            }
        };

        rawPlans.forEach((p) => {
            if (!p || !p.id || p.pmDeleted || p.deleted || p.status === 'done') return;
            if (extractItemOwnerGroup(p) !== targetGrp) return;

            const strId = String(p.id);
            const pMs = parsePushDateMs(p.updatedAt || p.createdAt);
            if (pmTombstones.has(strId)) {
                const tMs = pmTombstones.get(strId) || 0;
                if (tMs <= 0 || pMs <= tMs) return;
            }

            const isoDate = normalizeToIsoYmd(p.date);
            if (!isoDate) return;

            const cTimes = Array.isArray(p.customAlertTimes)
                ? Array.from(new Set(p.customAlertTimes.map(normalizeCustomAlertTimeStr).filter(Boolean))).slice(0, 10)
                : [];
            const mode = p.alertMode || (cTimes.length > 0 ? 'both' : 'standard');
            if (mode === 'off' || (mode === 'custom_only' && cTimes.length === 0)) return;

            const entry = {
                id: strId,
                date: isoDate,
                notifyDaysBefore: Math.max(0, Math.min(60, Number(p.notifyDaysBefore ?? 3) || 0)),
                alertMode: mode,
                customAlertTimes: cTimes,
                status: p.status || 'pending',
                pmDeleted: false
            };
            const score = calcAlertPriorityScore(entry, todayDays);
            if (score !== null) putCandidate(entry, score, pMs);
        });

        if (includeScadaDue) {
            const Core = window.PeaCore;
            scadaPins.forEach((p) => {
                if (!p?.id || !p.dueDate || p.deleted || p.pmDeleted || p.status === 'done' || p.dueDone || p.dueCompleted) return;
                const pinMs = parsePushDateMs(p.updatedAt);
                const delIso = delPinsMap[p.id] || Core?.ramIndex?.delPinsObj?.[p.id];
                if (delIso) {
                    const delMs = parsePushDateMs(delIso);
                    if (delMs <= 0 || pinMs <= delMs) return;
                }
                const dueEntryId = 'scada_due_' + p.id;
                if (pmTombstones.has(dueEntryId)) {
                    const tMs = pmTombstones.get(dueEntryId) || 0;
                    if (tMs <= 0 || pinMs <= tMs) return;
                }
                if (getPinOwnerGroup(p) !== targetGrp) return;

                const isoDue = normalizeToIsoYmd(p.dueDate);
                if (!isoDue) return;

                const entry = {
                    id: dueEntryId,
                    date: isoDue,
                    notifyDaysBefore: 3,
                    alertMode: 'standard',
                    customAlertTimes: [],
                    status: 'pending',
                    pmDeleted: false
                };
                const score = calcAlertPriorityScore(entry, todayDays);
                if (score !== null) putCandidate(entry, score, pinMs);
            });
        }

        const candidates = Array.from(byId.values());
        candidates.sort((a, b) => (a.score - b.score) || String(a.entry.id).localeCompare(String(b.entry.id)));

        const selected = [];
        for (let i = 0; i < candidates.length && selected.length < MAX_PUSH_SCHEDULE_ITEMS; i++) {
            selected.push(candidates[i].entry);
            if (utf8ByteLength(JSON.stringify(selected)) > MAX_PUSH_JSON_BYTES) {
                selected.pop();
                break;
            }
        }

        selected.sort((a, b) => String(a.id).localeCompare(String(b.id)));
        return selected;
    }

    function scheduleSyncBackoffRetry() {
        if (isEmbeddedFrame || syncRetryCount >= MAX_SYNC_BACKOFF_RETRIES) return;
        if (syncRetryTimer) clearTimeout(syncRetryTimer);
        const baseDelay = Math.min(60000, 3500 * Math.pow(2, syncRetryCount));
        const jitter = Math.floor(Math.random() * 1200);
        syncRetryCount++;
        syncRetryTimer = setTimeout(() => {
            syncRetryTimer = null;
            if (navigator.onLine !== false && rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly()) {
                syncStrippedScheduleToBackend(false, false);
            }
        }, baseDelay + jitter);
    }

    async function syncStrippedScheduleToBackend(force = false, allowEmbedded = false) {
        if ((isEmbeddedFrame && !allowEmbedded) || navigator.onLine === false) return;
        if (rawGetPush('elec_app_logged_in') !== 'true' || isViewerOnly()) return;
        if (window.PeaCore?.simSandbox?.active) {
            deferredSyncDuringSim = true;
            return;
        }
        if (isSyncInFlight) {
            pendingSyncAfterFlight = true;
            if (force) pendingSyncForce = true;
            if (allowEmbedded) pendingSyncAllowEmbedded = true;
            return;
        }

        if (!acquireSyncLease(Boolean(force))) {
            if (!isEmbeddedFrame || allowEmbedded) {
                scheduleDebouncedPushSync(false, 2500 + Math.floor(Math.random() * 600), false, allowEmbedded);
            }
            return;
        }

        if (syncRetryTimer) {
            clearTimeout(syncRetryTimer);
            syncRetryTimer = null;
        }

        isSyncInFlight = true;
        let anyShardFailed = false;
        try {
            if (window.PeaIdbStore?.ready) {
                try { await window.PeaIdbStore.ready; } catch (e) {}
            }
            if (window.PeaIdbStore?.isHydrating?.() || window.PeaCore?.simSandbox?.active) {
                if (window.PeaCore?.simSandbox?.active) deferredSyncDuringSim = true;
                else pendingSyncAfterFlight = true;
                return;
            }

            refreshCachedSnapshots();

            let rawPlans = [], scadaPins = [], delPinsMap = {};
            try { rawPlans = JSON.parse(rawGetPush(PM_STORAGE_KEY) || '[]'); } catch (e) {}
            if (!Array.isArray(rawPlans)) rawPlans = [];

            const includeScadaDue = rawGetPush('elec_pm_show_scada_due_pins') !== 'false';
            if (includeScadaDue) {
                try { scadaPins = JSON.parse(rawGetPush('elec_labeled_places_list') || '[]'); } catch (e) {}
                try { delPinsMap = JSON.parse(rawGetPush('elec_deleted_labeled_places_map') || '{}'); } catch (e) {}
                if (!Array.isArray(scadaPins)) scadaPins = [];
                if (!delPinsMap || typeof delPinsMap !== 'object') delPinsMap = {};
            }

            const pmTombstones = loadPmTombstoneMap();
            const todayDays = getTodayBangkokEpochDays();
            lastKnownBangkokDay = todayDays;
            const initialSigMap = loadSyncedSigMap();

            const targetGroups = new Set();
            const adminGlobal = isAdminAllBranchesMode();
            const boundGrp = getUserGroupForTokenBinding();

            if (adminGlobal) {
                targetGroups.add(boundGrp);
                rawPlans.forEach((p) => {
                    if (p && p.id && !p.pmDeleted && !p.deleted && p.status !== 'done') {
                        targetGroups.add(extractItemOwnerGroup(p));
                    }
                });
                if (includeScadaDue) {
                    scadaPins.forEach((p) => {
                        if (p?.id && p.dueDate && !p.deleted && !p.pmDeleted && p.status !== 'done') {
                            targetGroups.add(getPinOwnerGroup(p));
                        }
                    });
                }
                Object.keys(initialSigMap).forEach((g) => {
                    const cg = normPushGrpRaw(g);
                    if (cg) targetGroups.add(cg);
                });
            } else {
                targetGroups.add(boundGrp);
            }

            for (const grp of targetGroups) {
                if (navigator.onLine === false || window.PeaCore?.simSandbox?.active) break;
                const grpApiUrl = getCloudUrlForGroup(grp);
                if (!grpApiUrl) continue;

                const stripped = buildStrippedScheduleForGroup(grp, rawPlans, scadaPins, delPinsMap, pmTombstones, includeScadaDue, todayDays);
                const sig = buildCompactScheduleSig(grp, todayDays, grpApiUrl, stripped);

                const latestSigMap = loadSyncedSigMap();
                if (!force && latestSigMap[grp] === sig) continue;
                if (adminGlobal && stripped.length === 0 && !latestSigMap[grp] && grp !== boundGrp) {
                    continue;
                }

                writeSyncLease();

                try {
                    const { data, apiUrl: usedApiUrl } = await postToGas(
                        { action: 'pmPushSyncSchedule', group: grp, schedule: stripped },
                        grp,
                        grpApiUrl
                    );
                    if (isBackendResponseOk(data)) {
                        const finalSig = (usedApiUrl && usedApiUrl !== grpApiUrl)
                            ? buildCompactScheduleSig(grp, todayDays, usedApiUrl, stripped)
                            : sig;
                        saveSyncedSigForGroup(grp, finalSig);
                    } else {
                        anyShardFailed = true;
                    }
                } catch (e) {
                    anyShardFailed = true;
                }
            }

            if (!anyShardFailed) {
                syncRetryCount = 0;
            }
        } finally {
            isSyncInFlight = false;
            releaseSyncLease();
            if (pendingSyncAfterFlight) {
                const nextForce = pendingSyncForce;
                const nextAllowEmb = pendingSyncAllowEmbedded;
                pendingSyncAfterFlight = false;
                pendingSyncForce = false;
                pendingSyncAllowEmbedded = false;
                scheduleDebouncedPushSync(nextForce, 650, false, nextAllowEmb);
            } else if (anyShardFailed && navigator.onLine !== false) {
                scheduleSyncBackoffRetry();
            }
        }
    }

    function scheduleDebouncedPushSync(force = false, delayMs = 0, resetBackoff = true, allowEmbedded = false) {
        if (isEmbeddedFrame && !allowEmbedded) return;
        if (resetBackoff) syncRetryCount = 0;
        if (window.PeaCore?.simSandbox?.active) {
            deferredSyncDuringSim = true;
            return;
        }
        if (force) pendingSyncForce = true;
        if (allowEmbedded) pendingSyncAllowEmbedded = true;
        if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
        const waitMs = delayMs > 0 ? delayMs : (1400 + Math.floor(Math.random() * 850));
        syncDebounceTimer = setTimeout(() => {
            const useForce = pendingSyncForce || force;
            const useAllowEmb = pendingSyncAllowEmbedded || allowEmbedded;
            pendingSyncForce = false;
            pendingSyncAllowEmbedded = false;
            syncStrippedScheduleToBackend(useForce, useAllowEmb);
        }, waitMs);
    }

    // ========================================================================
    // 5. การถอนรหัสปลอดภัย (Zero-Secret Queue + sendBeacon) & ตัวล็อกคิว Cooldown
    // ========================================================================
    // เก็บเฉพาะข้อมูลรหัสแจ้งเตือนเพื่อรอส่งซ้ำ ไม่บันทึก authToken / sessionToken ทิ้งค้างใน localStorage เด็ดขาด
    function queuePendingUnregisterRecord(token, group, apiUrl, prevAttempts = 0, createdAt = 0, busyAttempts = 0) {
        if (!token) return;
        safeLocalSet(PENDING_UNREG_KEY, JSON.stringify({
            token,
            group: group || '',
            apiUrl: apiUrl || '',
            attempts: prevAttempts,
            busyAttempts: busyAttempts,
            createdAt: createdAt || Date.now()
        }));
    }

    async function flushPendingUnregisterIfAny() {
        if (isEmbeddedFrame || navigator.onLine === false || isUnregisteringToken) return;
        let pending = null;
        try { pending = JSON.parse(rawGetPush(PENDING_UNREG_KEY) || 'null'); } catch (e) {}
        if (!pending || !pending.token) {
            if (pending) safeLocalRemove(PENDING_UNREG_KEY);
            return;
        }

        const ageMs = Date.now() - (Number(pending.createdAt) || 0);
        const attempts = Number(pending.attempts) || 0;
        const busyAttempts = Number(pending.busyAttempts) || 0;
        if ((pending.createdAt && ageMs > MAX_UNREG_AGE_MS) || attempts >= MAX_UNREG_ATTEMPTS || busyAttempts >= 18 || !pending.apiUrl) {
            safeLocalRemove(PENDING_UNREG_KEY);
            return;
        }

        const isLoggedNonViewer = rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly();

        isUnregisteringToken = true;
        try {
            const { data, apiUrl: usedUrl } = await postToGas(
                { action: 'pmPushUnregister', token: pending.token, group: pending.group || '' },
                pending.group || '',
                pending.apiUrl || ''
            );
            const errTxt = extractBackendError(data, '');
            const isUnauth = Boolean(data?.unauthorized) || /unauthorized|forbidden|สิทธิ์|เข้าสู่ระบบ/i.test(errTxt);
            const isServerBusy = Boolean(data?.busy || data?.code === 'SERVER_BUSY');

            if (isBackendResponseOk(data) || /not\s*found|invalid\s*token/i.test(errTxt)) {
                safeLocalRemove(PENDING_UNREG_KEY);
            } else if (isUnauth && !isLoggedNonViewer) {
                // รอส่งซ้ำเมื่อมีผู้ใช้ล็อกอินเข้าระบบรอบถัดไปโดยไม่นับตัดโควตา attempts
                queuePendingUnregisterRecord(pending.token, pending.group, usedUrl || pending.apiUrl, attempts, pending.createdAt, busyAttempts);
            } else if (isServerBusy) {
                // กรณีเซิร์ฟเวอร์คิวเต็มชั่วคราว แยกตัวนับ busyAttempts ต่างหากไม่ให้เสียโควตาหลัก
                queuePendingUnregisterRecord(pending.token, pending.group, usedUrl || pending.apiUrl, attempts, pending.createdAt, busyAttempts + 1);
            } else {
                queuePendingUnregisterRecord(pending.token, pending.group, usedUrl || pending.apiUrl, attempts + 1, pending.createdAt, busyAttempts);
            }
        } catch (e) {
            queuePendingUnregisterRecord(pending.token, pending.group, pending.apiUrl, attempts + 1, pending.createdAt || Date.now(), busyAttempts);
        } finally {
            isUnregisteringToken = false;
        }
    }

    async function unregisterAndClearLocalToken(reasonAuthSnapshot = null, useUnloadBeacon = false, tokenSnapFallback = null) {
        const snap = tokenSnapFallback || lastBoundTokenSnapshot;
        const savedToken = String(rawGetPush(PUSH_TOKEN_KEY) || snap?.token || '').trim();
        const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || snap?.group || '');
        const savedApiUrl = String(
            rawGetPush(PUSH_TOKEN_API_KEY) ||
            snap?.apiUrl ||
            (savedGrp ? getCloudUrlForGroup(savedGrp) : '')
        ).trim();

        lastBoundTokenSnapshot = null;
        safeLocalRemove(PUSH_TOKEN_KEY);
        safeLocalRemove(PUSH_TOKEN_GRP_KEY);
        safeLocalRemove(PUSH_TOKEN_API_KEY);
        bgSessionInitStarted = false;
        resetMaintCooldowns();
        updatePushBtnUI();

        // ตัด PushSubscription ที่ฝั่งเบราว์เซอร์ทันทีเพื่อให้หยุดรับแจ้งเตือนแม้ขณะออฟไลน์
        unsubscribeBrowserPushEndpoint();
        if (fcmMessagingInstance && typeof fcmMessagingInstance.deleteToken === 'function') {
            fcmMessagingInstance.deleteToken().catch(() => {});
        }

        const authToUse = reasonAuthSnapshot || lastActiveAuthSnapshot;
        if (rawGetPush('elec_app_logged_in') !== 'true') {
            lastActiveAuthSnapshot = null;
        }

        if (!savedToken || isEmbeddedFrame) return;

        queuePendingUnregisterRecord(savedToken, savedGrp, savedApiUrl, 0, Date.now(), 0);
        if (navigator.onLine === false || !savedApiUrl) return;

        isUnregisteringToken = true;
        try {
            const { data } = await postToGas(
                { action: 'pmPushUnregister', token: savedToken, group: savedGrp },
                savedGrp,
                savedApiUrl,
                authToUse,
                useUnloadBeacon
            );
            if (isBackendResponseOk(data) && !data.beaconQueued) {
                safeLocalRemove(PENDING_UNREG_KEY);
            }
        } catch (e) {
            // คงคิวปลอดความลับไว้ส่งซ้ำรอบถัดไป
        } finally {
            isUnregisteringToken = false;
        }
    }

    // ย้ายสาขาหรืออัปเดต URL โหนดภายใต้ Mutex เดียวกัน พร้อมล้างโหนดเก่าเฉพาะเมื่อย้ายข้ามโหนดจริง
    async function rebindTokenToNewBranch(savedToken, oldGrp, newGrp, forceUrlRefresh = false) {
        if (!savedToken || !newGrp) return;
        if (!forceUrlRefresh && oldGrp === newGrp) return;
        if (isEnablingPush || isTokenMaintInFlight || isRebindingBranch || isUnregisteringToken) return;
        if (!('Notification' in window) || Notification.permission !== 'granted' || navigator.onLine === false) return;

        const targetShardUrl = getCloudUrlForGroup(newGrp);
        if (!targetShardUrl) return;

        const targetKey = `${newGrp}|${targetShardUrl}`;
        if (targetKey !== lastRebindTargetKey) {
            lastRebindTargetKey = targetKey;
            rebindFailCount = 0;
            rebindCooldownUntil = 0;
        }
        if (Date.now() < rebindCooldownUntil) return;

        isRebindingBranch = true;
        isTokenMaintInFlight = true;
        const prevShardUrl = rawGetPush(PUSH_TOKEN_API_KEY) || (oldGrp ? getCloudUrlForGroup(oldGrp) : '');
        const pageFile = getCurrentPmPageTargetUrl();

        try {
            const { data, apiUrl } = await postToGas(
                {
                    action: 'pmPushRegister',
                    token: savedToken,
                    group: newGrp,
                    prevGroup: (oldGrp && oldGrp !== newGrp) ? oldGrp : '',
                    pageUrl: pageFile
                },
                newGrp,
                targetShardUrl
            );
            if (isBackendResponseOk(data)) {
                rebindFailCount = 0;
                rebindCooldownUntil = 0;
                safeLocalSet(PUSH_TOKEN_GRP_KEY, newGrp);
                safeLocalSet(PUSH_TOKEN_API_KEY, apiUrl);
                refreshCachedSnapshots();

                const shouldUnregPrevShard = Boolean(
                    oldGrp &&
                    prevShardUrl &&
                    prevShardUrl !== apiUrl &&
                    (oldGrp !== newGrp || areDifferentGasDeployments(prevShardUrl, apiUrl))
                );
                if (shouldUnregPrevShard) {
                    await postToGas(
                        { action: 'pmPushUnregister', token: savedToken, group: oldGrp, localNodeOnly: true },
                        oldGrp,
                        prevShardUrl,
                        null,
                        false,
                        false
                    ).catch(() => {});
                }
                scheduleDebouncedPushSync(false, 650, true, false);
            } else {
                rebindFailCount = Math.min(6, rebindFailCount + 1);
                rebindCooldownUntil = Date.now() + calcMaintCooldownMs(rebindFailCount);
            }
        } catch (e) {
            rebindFailCount = Math.min(6, rebindFailCount + 1);
            rebindCooldownUntil = Date.now() + calcMaintCooldownMs(rebindFailCount);
        } finally {
            isRebindingBranch = false;
            isTokenMaintInFlight = false;
        }
    }

    async function initExistingBoundPushSession() {
        if (isEmbeddedFrame || bgSessionInitStarted || isEnablingPush || isTokenMaintInFlight || isUnregisteringToken) return;
        if (Date.now() < bgInitCooldownUntil) return;
        if (rawGetPush('elec_app_logged_in') !== 'true' || isViewerOnly() || navigator.onLine === false) return;

        const savedToken = rawGetPush(PUSH_TOKEN_KEY);
        if (!savedToken || !('Notification' in window) || !('serviceWorker' in navigator)) return;

        if (Notification.permission === 'denied') {
            await unregisterAndClearLocalToken(lastActiveAuthSnapshot, false);
            return;
        }
        if (Notification.permission !== 'granted') return;

        bgSessionInitStarted = true;
        isTokenMaintInFlight = true;
        try {
            const swReg = await ensureAppServiceWorkerRegistration();
            const messaging = await ensureFirebaseMessaging();

            let freshToken = '';
            let tokenErr = null;
            try {
                freshToken = await withTimeout(
                    messaging.getToken({
                        vapidKey: FIREBASE_VAPID_PUBLIC_KEY,
                        serviceWorkerRegistration: swReg
                    }),
                    FCM_TOKEN_TIMEOUT_MS,
                    'ดึงรหัส Token เบื้องหลังเกินเวลา'
                );
            } catch (err) {
                tokenErr = err;
            }

            if (!freshToken && tokenErr && !isNetworkTimeoutOrOfflineError(tokenErr)) {
                const activeSub = await swReg.pushManager?.getSubscription().catch(() => null);
                if (!activeSub) {
                    await unregisterAndClearLocalToken(lastActiveAuthSnapshot, false);
                    notifyMsg('⚠️ สิทธิ์แจ้งเตือนพื้นหลังหมดอายุจากระบบเครื่อง กรุณากดปุ่ม "เปิดแจ้งเตือน" เพื่อเชื่อมต่อใหม่');
                    return;
                }
            }

            if (!freshToken) {
                bgSessionInitStarted = false;
                bgInitFailCount = Math.min(6, bgInitFailCount + 1);
                bgInitCooldownUntil = Date.now() + calcMaintCooldownMs(bgInitFailCount);
                return;
            }
            // หากผู้ใช้กด Logout, สลับเป็น Viewer หรือเริ่มผูกเครื่องใหม่ระหว่างรอ getToken ให้หยุดทันที
            if (isEnablingPush || isUnregisteringToken || rawGetPush('elec_app_logged_in') !== 'true' || isViewerOnly() || !rawGetPush(PUSH_TOKEN_KEY)) {
                bgSessionInitStarted = false;
                return;
            }

            const explicitCurGrp = getExplicitActiveBranch();
            const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || '');
            const targetGrp = explicitCurGrp || savedGrp || getUserGroupForTokenBinding();
            const curApiUrl = getCloudUrlForGroup(targetGrp);
            const savedApiUrl = rawGetPush(PUSH_TOKEN_API_KEY) || '';
            const pageFile = getCurrentPmPageTargetUrl();

            const tokenRotated = freshToken !== savedToken;
            const branchChanged = Boolean(explicitCurGrp && savedGrp !== explicitCurGrp);
            const urlChanged = Boolean(curApiUrl && savedApiUrl !== curApiUrl);

            if (tokenRotated || branchChanged || urlChanged) {
                const { data, apiUrl } = await postToGas(
                    {
                        action: 'pmPushRegister',
                        token: freshToken,
                        group: targetGrp,
                        prevGroup: (savedGrp && savedGrp !== targetGrp) ? savedGrp : '',
                        pageUrl: pageFile
                    },
                    targetGrp,
                    curApiUrl
                );
                if (isBackendResponseOk(data)) {
                    bgInitFailCount = 0;
                    bgInitCooldownUntil = 0;
                    safeLocalSet(PUSH_TOKEN_KEY, freshToken);
                    safeLocalSet(PUSH_TOKEN_GRP_KEY, targetGrp);
                    safeLocalSet(PUSH_TOKEN_API_KEY, apiUrl);
                    refreshCachedSnapshots();

                    if (tokenRotated) {
                        const unregOldNodeOnly = Boolean(savedApiUrl && savedApiUrl !== apiUrl);
                        await postToGas(
                            { action: 'pmPushUnregister', token: savedToken, group: savedGrp || targetGrp, localNodeOnly: unregOldNodeOnly },
                            savedGrp || targetGrp,
                            savedApiUrl || apiUrl,
                            null,
                            false,
                            !unregOldNodeOnly
                        ).catch(() => {});
                    } else if (savedApiUrl && savedApiUrl !== apiUrl && ((branchChanged && savedGrp) || areDifferentGasDeployments(savedApiUrl, apiUrl))) {
                        await postToGas(
                            { action: 'pmPushUnregister', token: freshToken, group: savedGrp || targetGrp, localNodeOnly: true },
                            savedGrp || targetGrp,
                            savedApiUrl,
                            null,
                            false,
                            false
                        ).catch(() => {});
                    }
                    updatePushBtnUI();
                } else {
                    bgSessionInitStarted = false;
                    bgInitFailCount = Math.min(6, bgInitFailCount + 1);
                    bgInitCooldownUntil = Date.now() + calcMaintCooldownMs(bgInitFailCount);
                }
            } else {
                bgInitFailCount = 0;
                bgInitCooldownUntil = 0;
                refreshCachedSnapshots();
            }
        } catch (e) {
            bgSessionInitStarted = false;
            bgInitFailCount = Math.min(6, bgInitFailCount + 1);
            bgInitCooldownUntil = Date.now() + calcMaintCooldownMs(bgInitFailCount);
        } finally {
            isTokenMaintInFlight = false;
        }
    }

    async function enableBackgroundPushAlerts() {
        if (isEnablingPush) return;
        if (isViewerOnly()) {
            notifyMsg('🔒 บัญชีผู้สำรวจไม่สามารถผูกระบบแจ้งเตือนขณะปิดแอปหลังบ้านได้');
            return;
        }
        if (window.PeaCore?.simSandbox?.active) {
            notifyMsg('🧪 กรุณาออกจากโหมดซ้อมสับ-ปลดก่อนตั้งค่าผูกเครื่องรับแจ้งเตือน');
            return;
        }
        if (isEmbeddedFrame && window.top && window.top !== window.self) {
            try {
                if (typeof window.top.enableBackgroundPushAlerts === 'function') {
                    return window.top.enableBackgroundPushAlerts();
                }
            } catch (e) {}
        }
        if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
            notifyMsg('⚠️ บน iPhone กรุณากดปุ่มแชร์ -> "เพิ่มไปยังหน้าจอโฮม" ก่อนเปิดแจ้งเตือนครับ');
            return;
        }
        if (Notification.permission === 'denied') {
            notifyMsg('🚫 เบราว์เซอร์บล็อกแจ้งเตือนไว้ กรุณากดรูปแม่กุญแจบนแถบ URL แล้วเปลี่ยน "การแจ้งเตือน" เป็น "อนุญาต"');
            return;
        }

        isEnablingPush = true;
        resetMaintCooldowns();
        safeLocalSet(PUSH_CONNECTING_KEY, String(Date.now()));
        updatePushBtnUI();

        try {
            notifyMsg('⏳ กำลังเปิดระบบแจ้งเตือนขณะปิดแอป...');
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') {
                notifyMsg(perm === 'denied'
                    ? '🚫 การแจ้งเตือนถูกบล็อก กรุณาปลดบล็อกที่ไอคอนแม่กุญแจบนแถบ URL'
                    : '⚠️ กรุณากดอนุญาตการแจ้งเตือนในเบราว์เซอร์');
                return;
            }

            const swReg = await ensureAppServiceWorkerRegistration();
            const messaging = await ensureFirebaseMessaging();

            let token = '';
            try {
                token = await withTimeout(
                    messaging.getToken({
                        vapidKey: FIREBASE_VAPID_PUBLIC_KEY,
                        serviceWorkerRegistration: swReg
                    }),
                    FCM_TOKEN_TIMEOUT_MS,
                    'หมดเวลาขอรหัส FCM Token กรุณาลองอีกครั้ง'
                );
            } catch (tokErr) {
                try {
                    const oldSub = await swReg.pushManager?.getSubscription();
                    if (oldSub) await oldSub.unsubscribe();
                } catch (e) {}
                await messaging.deleteToken().catch(() => {});
                token = await withTimeout(
                    messaging.getToken({
                        vapidKey: FIREBASE_VAPID_PUBLIC_KEY,
                        serviceWorkerRegistration: swReg
                    }),
                    FCM_TOKEN_TIMEOUT_MS,
                    'หมดเวลาขอรหัส FCM Token รอบที่สอง กรุณาเช็กอินเทอร์เน็ต'
                );
            }

            if (!token) throw new Error('ไม่ได้รับรหัส FCM Token จากระบบ');

            const grp = getUserGroupForTokenBinding();
            const prevTok = rawGetPush(PUSH_TOKEN_KEY) || '';
            const prevGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || '');
            const prevShardUrl = rawGetPush(PUSH_TOKEN_API_KEY) || '';
            const pageFile = getCurrentPmPageTargetUrl();

            const { data: regRes, apiUrl: boundApiUrl } = await postToGas(
                {
                    action: 'pmPushRegister',
                    token,
                    group: grp,
                    prevGroup: (prevGrp && prevGrp !== grp) ? prevGrp : '',
                    pageUrl: pageFile
                },
                grp
            );
            if (!isBackendResponseOk(regRes)) {
                throw new Error(extractBackendError(regRes, 'บันทึก Token หลังบ้านไม่สำเร็จ'));
            }

            if (prevTok && prevTok !== token) {
                const unregOldOnly = Boolean(prevShardUrl && prevShardUrl !== boundApiUrl);
                await postToGas(
                    { action: 'pmPushUnregister', token: prevTok, group: prevGrp || grp, localNodeOnly: unregOldOnly },
                    prevGrp || grp,
                    prevShardUrl || boundApiUrl,
                    null,
                    false,
                    !unregOldOnly
                ).catch(() => {});
            } else if (prevShardUrl && prevShardUrl !== boundApiUrl && ((prevGrp && prevGrp !== grp) || areDifferentGasDeployments(prevShardUrl, boundApiUrl))) {
                await postToGas(
                    { action: 'pmPushUnregister', token, group: prevGrp || grp, localNodeOnly: true },
                    prevGrp || grp,
                    prevShardUrl,
                    null,
                    false,
                    false
                ).catch(() => {});
            }

            safeLocalRemove(PENDING_UNREG_KEY);
            safeLocalSet(PUSH_TOKEN_KEY, token);
            safeLocalSet(PUSH_TOKEN_GRP_KEY, grp);
            safeLocalSet(PUSH_TOKEN_API_KEY, boundApiUrl);
            bgSessionInitStarted = true;
            refreshCachedSnapshots();

            // อนุญาตให้ส่งตารางขึ้นหลังบ้านได้ทันทีแม้ผู้ใช้กดผูกเครื่องจากภายในกรอบ Iframe เดี่ยว
            await syncStrippedScheduleToBackend(true, true);

            const { data: testRes } = await postToGas({ action: 'pmPushTest', token, group: grp, pageUrl: pageFile }, grp, boundApiUrl);
            if (isBackendResponseOk(testRes)) {
                notifyMsg('✅ เปิดแจ้งเตือนแม้ปิดแอปสำเร็จ! (ส่งแจ้งเตือนทดสอบเข้าเครื่องแล้ว)');
            } else {
                notifyMsg('⚠️ ผูกเครื่องแล้ว แต่ส่งทดสอบไม่ผ่าน: ' + extractBackendError(testRes, 'ตรวจสอบ FIREBASE_SERVICE_ACCOUNT_JSON ใน Apps Script'));
            }
        } catch (err) {
            console.error('FCM Push Setup Error:', err);
            notifyMsg('❌ เปิดแจ้งเตือนไม่สำเร็จ: ' + (err?.message || err));
        } finally {
            isEnablingPush = false;
            safeLocalRemove(PUSH_CONNECTING_KEY);
            updatePushBtnUI();
        }
    }

    // ========================================================================
    // 6. จัดการปุ่ม UI (ซิงค์สถานะทั้งหน้าหลักและ Iframe) & เปิดปฏิทินเมื่อพร้อม (?openPm=1)
    // ========================================================================
    function isConnectingAcrossFrames() {
        if (isEnablingPush) return true;
        const ts = Number(rawGetPush(PUSH_CONNECTING_KEY) || 0);
        return ts > 0 && (Date.now() - ts) < 25000;
    }

    function hookOpenPmModalButtonSync() {
        if (typeof window.openPmCalendarModal === 'function' && !window.openPmCalendarModal.__pushUiHooked) {
            const origOpen = window.openPmCalendarModal;
            window.openPmCalendarModal = Object.assign(function () {
                const res = origOpen.apply(this, arguments);
                updatePushBtnUI();
                return res;
            }, { __pushUiHooked: true });
        }
    }

    function attachPermBtnObserver(permBtn) {
        if (!permBtn || typeof MutationObserver === 'undefined') return;
        if (observedPermBtnEl === permBtn) return;
        if (permBtnObserver) {
            try { permBtnObserver.disconnect(); } catch (e) {}
            permBtnObserver = null;
        }
        observedPermBtnEl = permBtn;
        permBtnObserver = new MutationObserver(() => {
            if (isUpdatingBtnDom || isEnablingPush) return;
            updatePushBtnUI();
        });
        permBtnObserver.observe(permBtn, { childList: true, characterData: true, subtree: true });
    }

    function updatePushBtnUI() {
        window.requestPmBrowserNotificationPermission = enableBackgroundPushAlerts;
        window.enablePeaBackgroundPushAlerts = enableBackgroundPushAlerts;
        hookOpenPmModalButtonSync();
        if (isUpdatingBtnDom) return;

        const btnEntries = [
            { el: document.getElementById('pmNotifPermBtn'), isHeader: false },
            { el: document.getElementById('techHeaderPushPermBtn'), isHeader: true },
            { el: document.getElementById('mainHeaderPushPermBtn'), isHeader: true }
        ].filter(x => Boolean(x.el));
        if (!btnEntries.length) return;

        const pmModalBtn = document.getElementById('pmNotifPermBtn');
        if (pmModalBtn) attachPermBtnObserver(pmModalBtn);

        const viewer = isViewerOnly();
        const connectingNow = isConnectingAcrossFrames();
        const savedToken = rawGetPush(PUSH_TOKEN_KEY);
        const permState = ('Notification' in window) ? Notification.permission : 'default';
        const granted = permState === 'granted';

        isUpdatingBtnDom = true;
        try {
            btnEntries.forEach(({ el, isHeader }) => {
                el.classList.toggle('hidden', viewer);
                if (viewer) return;

                el.onclick = () => enableBackgroundPushAlerts();
                el.disabled = connectingNow;

                const padCls = isHeader
                    ? 'px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 whitespace-nowrap cursor-pointer'
                    : 'px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow-sm';

                if (connectingNow) {
                    const busyText = '⏳ กำลังเชื่อมต่อ...';
                    const busyCls = `bg-amber-400/80 text-slate-950 ${padCls} opacity-80`;
                    if (el.textContent !== busyText) el.textContent = busyText;
                    if (el.className !== busyCls) el.className = busyCls;
                    return;
                }

                let targetText = isHeader ? '📲 แจ้งเตือนปิดแอป' : '📲 เปิดแจ้งเตือน (แม้ปิดแอป)';
                let targetCls = `bg-amber-400 hover:bg-amber-300 text-slate-950 ${padCls}`;

                if (savedToken && granted) {
                    targetText = isHeader ? '📲 แจ้งเตือน: เปิด' : '📲 แจ้งเตือนปิดแอป: เปิดแล้ว';
                    targetCls = `bg-emerald-500/95 hover:bg-emerald-600 text-white border border-emerald-200/60 ${padCls}`;
                } else if (permState === 'denied') {
                    targetText = isHeader ? '🚫 แจ้งเตือนถูกบล็อก' : '🚫 แจ้งเตือนถูกบล็อก (แตะดูวิธีแก้)';
                    targetCls = `bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-300/60 ${padCls}`;
                }

                if (el.textContent !== targetText) el.textContent = targetText;
                if (el.className !== targetCls) el.className = targetCls;
            });
        } finally {
            isUpdatingBtnDom = false;
        }
    }

    function cleanOpenPmQueryParam() {
        if (!location.search.includes('openPm=')) return;
        try {
            const cleanUrl = new URL(location.href);
            cleanUrl.searchParams.delete('openPm');
            history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } catch (e) {}
    }

    function hasPendingOpenPmAfterLogin() {
        if (pendingOpenPmOnLogin) return true;
        const savedTs = Number(safeSessionGet(PENDING_OPEN_PM_SESSION_KEY) || 0);
        if (savedTs > 0 && (Date.now() - savedTs) < 15 * 60 * 1000) return true;
        if (savedTs > 0) safeSessionRemove(PENDING_OPEN_PM_SESSION_KEY);
        return false;
    }

    function clearPendingOpenPmAfterLogin() {
        pendingOpenPmOnLogin = false;
        safeSessionRemove(PENDING_OPEN_PM_SESSION_KEY);
    }

    async function triggerOpenPmFromNotification() {
        if (window.PeaIdbStore?.ready) {
            try { await Promise.race([window.PeaIdbStore.ready, new Promise((r) => setTimeout(r, 2500))]); } catch (e) {}
        }

        if (rawGetPush('elec_app_logged_in') !== 'true') {
            pendingOpenPmOnLogin = true;
            safeSessionSet(PENDING_OPEN_PM_SESSION_KEY, String(Date.now()));
            cleanOpenPmQueryParam();
            notifyMsg('🔐 กรุณาเข้าสู่ระบบเพื่อเปิดปฏิทินแผนงาน PM');
            return;
        }

        clearPendingOpenPmAfterLogin();
        if (openPmPollTimer) {
            clearInterval(openPmPollTimer);
            openPmPollTimer = null;
        }

        if (typeof window.openPmCalendarModal === 'function') {
            cleanOpenPmQueryParam();
            window.openPmCalendarModal();
            return;
        }

        const startedAt = Date.now();
        openPmPollTimer = setInterval(() => {
            if (typeof window.openPmCalendarModal === 'function') {
                clearInterval(openPmPollTimer);
                openPmPollTimer = null;
                cleanOpenPmQueryParam();
                window.openPmCalendarModal();
            } else if (Date.now() - startedAt > 12000) {
                clearInterval(openPmPollTimer);
                openPmPollTimer = null;
                cleanOpenPmQueryParam();
            }
        }, 200);
    }

    // ดักการเปลี่ยนแปลงตารางเวลาและสถานะบัญชีผู้ใช้ผ่านระบบ Event มาตรฐาน
    const WATCHED_SCHED_KEYS = new Set([
        PM_STORAGE_KEY,
        PM_TOMBSTONES_KEY,
        'elec_labeled_places_list',
        'elec_deleted_labeled_places_map',
        'elec_pm_show_scada_due_pins'
    ]);

    window.PeaCore?.onRealtimeChange?.((keys) => {
        if (!Array.isArray(keys)) return;
        if (keys.some((k) => WATCHED_SCHED_KEYS.has(k))) {
            scheduleDebouncedPushSync();
        }
        if (keys.includes('elec_app_logged_in') || keys.includes('elec_app_current_role') || keys.includes('elec_app_current_group') || keys.includes(PUSH_TOKEN_KEY)) {
            refreshCachedSnapshots();
            updatePushBtnUI();
        }
    });

    window.addEventListener('storage', (e) => {
        if (e?.key && WATCHED_SCHED_KEYS.has(e.key)) scheduleDebouncedPushSync();
        if (e?.key === PUSH_TOKEN_KEY) {
            if (!e.newValue) lastBoundTokenSnapshot = null;
            else refreshCachedSnapshots();
        }
        if (!e?.key || [PUSH_TOKEN_KEY, PUSH_CONNECTING_KEY, 'elec_app_logged_in', 'elec_app_current_role', 'elec_app_current_group'].includes(e.key)) {
            updatePushBtnUI();
        }

        // รองรับทั้งกรณีแท็บอื่นลบ elec_app_logged_in และกรณีสั่ง localStorage.clear() (e.key === null) ตอนล็อกเอาต์
        const clearedWhileLogged = e?.key === null && wasLoggedInSession && rawGetPush('elec_app_logged_in') !== 'true';
        const explicitLogoutKey = e?.key === 'elec_app_logged_in' && e.oldValue === 'true' && e.newValue !== 'true';
        if (!isEmbeddedFrame && (clearedWhileLogged || explicitLogoutKey)) {
            const snapBeforeClear = lastBoundTokenSnapshot;
            wasLoggedInSession = false;
            if ((rawGetPush(PUSH_TOKEN_KEY) || snapBeforeClear?.token) && !isEnablingPush && !isUnregisteringToken) {
                unregisterAndClearLocalToken(lastActiveAuthSnapshot, false, snapBeforeClear);
            }
        }
    });

    window.addEventListener('message', (e) => {
        if (e?.data?.type === 'PM_PLANS_SYNC') scheduleDebouncedPushSync();
    });

    window.addEventListener('online', () => {
        if (isEmbeddedFrame) return;
        resetMaintCooldowns();
        flushPendingUnregisterIfAny();
        if (rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly()) {
            initExistingBoundPushSession();
            scheduleDebouncedPushSync(false, 900, true, false);
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (isEmbeddedFrame || document.visibilityState !== 'visible') return;
        updatePushBtnUI();
        if (navigator.onLine !== false && rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly()) {
            scheduleDebouncedPushSync(false, 950, false, false);
        }
    });

    // ดักจับจังหวะกดปุ่มออกจากระบบ (Logout) แม้โค้ดหลักสั่ง localStorage.clear() ตามด้วย location.reload() ทันที
    window.addEventListener('pagehide', () => {
        if (isEnablingPush) safeLocalRemove(PUSH_CONNECTING_KEY);
        if (isEmbeddedFrame) return;
        const stillLogged = rawGetPush('elec_app_logged_in') === 'true';
        const hasTokenToRevoke = Boolean(rawGetPush(PUSH_TOKEN_KEY) || lastBoundTokenSnapshot?.token);
        if (wasLoggedInSession && !stillLogged && hasTokenToRevoke && !isUnregisteringToken) {
            wasLoggedInSession = false;
            unregisterAndClearLocalToken(lastActiveAuthSnapshot, true, lastBoundTokenSnapshot);
        }
    });

    try {
        if ('BroadcastChannel' in window && !isEmbeddedFrame) {
            pmBc = new BroadcastChannel(PM_SYNC_CHANNEL);
            pmBc.onmessage = (e) => { if (e?.data?.type === 'PM_PLANS_SYNC') scheduleDebouncedPushSync(); };
        }
    } catch (e) {}

    try {
        if (window.self === window.top && 'serviceWorker' in navigator && navigator.serviceWorker && !isEmbeddedFrame) {
            navigator.serviceWorker.addEventListener('message', (ev) => {
                if (ev.data?.type === 'OPEN_PM_FROM_PUSH') {
                    triggerOpenPmFromNotification();
                } else if (ev.data?.type === 'PM_PUSH_FOREGROUND_TOAST') {
                    showDedupedForegroundToast(ev.data.title, ev.data.body, ev.data.tag);
                }
            });
        }
    } catch (e) {}

    function bootPmPushClient() {
        window.requestPmBrowserNotificationPermission = enableBackgroundPushAlerts;
        updatePushBtnUI();

        if (isEmbeddedFrame) {
            setInterval(updatePushBtnUI, 2500);
            return;
        }

        const hasOpenPmParam = new URLSearchParams(location.search).get('openPm') === '1';
        wasLoggedInSession = rawGetPush('elec_app_logged_in') === 'true';
        let wasViewer = isViewerOnly();
        lastKnownBangkokDay = getTodayBangkokEpochDays();
        refreshCachedSnapshots();

        if (hasOpenPmParam || (wasLoggedInSession && hasPendingOpenPmAfterLogin())) {
            setTimeout(() => triggerOpenPmFromNotification(), 350);
        } else {
            setTimeout(updatePushBtnUI, 1000);
        }

        setTimeout(() => {
            flushPendingUnregisterIfAny();
            if (rawGetPush('elec_app_logged_in') === 'true' && !isViewerOnly()) {
                initExistingBoundPushSession();
                syncStrippedScheduleToBackend(false, false);
            }
        }, 4200);

        setInterval(() => {
            updatePushBtnUI();
            const nowLogged = rawGetPush('elec_app_logged_in') === 'true';
            const nowViewer = isViewerOnly();

            if (nowLogged && !nowViewer) {
                refreshCachedSnapshots();
            }

            // ถอนรหัสแจ้งเตือนทันทีเมื่อล็อกเอาต์จริง (รวมกรณี localStorage.clear()), ลดสิทธิ์เป็น Viewer หรือบล็อกสิทธิ์ในเบราว์เซอร์
            const activeOrCachedTok = rawGetPush(PUSH_TOKEN_KEY) || lastBoundTokenSnapshot?.token || '';
            if (activeOrCachedTok && !isEnablingPush && !isUnregisteringToken) {
                const transitionedToLogout = wasLoggedInSession && !nowLogged;
                const downgradedToViewer = nowLogged && nowViewer;
                const browserRevoked = ('Notification' in window) && Notification.permission === 'denied';
                if (transitionedToLogout || downgradedToViewer || browserRevoked) {
                    unregisterAndClearLocalToken(lastActiveAuthSnapshot, false, lastBoundTokenSnapshot);
                }
            }

            if (nowLogged && hasPendingOpenPmAfterLogin()) {
                clearPendingOpenPmAfterLogin();
                setTimeout(() => triggerOpenPmFromNotification(), 250);
            }

            if (deferredSyncDuringSim && !window.PeaCore?.simSandbox?.active && nowLogged && !nowViewer) {
                deferredSyncDuringSim = false;
                scheduleDebouncedPushSync(false, 600, true, false);
            }

            if (nowLogged && !nowViewer) {
                if (!wasLoggedInSession || wasViewer) {
                    resetMaintCooldowns();
                    initExistingBoundPushSession();
                    scheduleDebouncedPushSync(false, 800, true, false);
                }

                const curBkkDay = getTodayBangkokEpochDays();
                if (lastKnownBangkokDay > 0 && curBkkDay !== lastKnownBangkokDay) {
                    lastKnownBangkokDay = curBkkDay;
                    scheduleDebouncedPushSync(false, 1200, true, false);
                }

                const activeTok = rawGetPush(PUSH_TOKEN_KEY);
                const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY) || '');
                const savedApiUrl = rawGetPush(PUSH_TOKEN_API_KEY) || '';
                const explicitCurGrp = getExplicitActiveBranch();
                const notifGranted = ('Notification' in window) && Notification.permission === 'granted';

                // แยกคิวชัดเจน: หากยังไม่เคยปลุกเซสชันให้รัน initExistingBoundPushSession ก่อน เมื่อปลุกแล้วจึงค่อยเช็กย้ายสาขา/URL
                if (activeTok && notifGranted && navigator.onLine !== false) {
                    if (!bgSessionInitStarted) {
                        initExistingBoundPushSession();
                    } else if (explicitCurGrp && savedGrp !== explicitCurGrp) {
                        rebindTokenToNewBranch(activeTok, savedGrp, explicitCurGrp, false);
                    } else {
                        const targetGrp = explicitCurGrp || savedGrp;
                        const curShardUrl = targetGrp ? getCloudUrlForGroup(targetGrp) : '';
                        if (targetGrp && curShardUrl && savedApiUrl && savedApiUrl !== curShardUrl) {
                            rebindTokenToNewBranch(activeTok, targetGrp, targetGrp, true);
                        }
                    }
                }
            }

            wasLoggedInSession = nowLogged;
            wasViewer = nowViewer;
        }, 3000);
    }

    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', bootPmPushClient);
    else bootPmPushClient();

    Object.assign(window, {
        enableBackgroundPushAlerts,
        requestPmBrowserNotificationPermission: enableBackgroundPushAlerts,
        syncPmPushScheduleNow: () => {
            if (isEmbeddedFrame && window.top && window.top !== window.self) {
                try {
                    if (typeof window.top.syncPmPushScheduleNow === 'function') {
                        return window.top.syncPmPushScheduleNow();
                    }
                } catch (e) {}
            }
            return syncStrippedScheduleToBackend(true, true);
        },
        updatePmPushButtonUI: updatePushBtnUI
    });
})();
// ==================== จบไฟล์ pm-push.js (v1.3.4) ====================
