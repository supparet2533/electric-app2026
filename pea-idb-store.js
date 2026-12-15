// ============================================================================
// 💾 PEA SMART GRID — HYBRID RAM + INDEXEDDB STORAGE ENGINE v2.4.1 (pea-idb-store.js)
// ซิงค์คีย์ CA + แผนงาน PM + ประวัติวัดโหลดหม้อแปลง + สเกลฟอลต์ 22kV
// รองรับโหมดจำลองสับพ่วง (scada-tie-advisor.js / simSandbox) 100% ทุกขนาดผังข้อมูล
// + อัปเกรดเชิงลึก v2.4.1 (สมบูรณ์ครบทุกจุด):
//   1) Track In-Flight IDB Jobs (inFlightJobMap) for Zero-Loss Pagehide Flush
//   2) Decouple ramTsMap vs physTsMap & Defer Offload Disk-Meta Until IDB Commit
//   3) Tri-State IDB Read ('ok' | 'missing' | 'error') + Auto Late-Hydrate Retry
//   4) Atomic Cross-Tab Read-Modify-Merge on META_TS_KEY (No Lost Tombstones)
//   5) Strict Sandbox Bypass Isolation (corePreloaded) & Tiered Proportional Eviction
// ============================================================================
(function () {
    'use strict';

    const DB_NAME = 'pea_smart_grid_idb_v1';
    const STORE_NAME = 'kv_store';
    const OFFLOAD_MARKER = '__PEA_IDB_OFFLOAD__';
    const META_TS_KEY = '__pea_idb_phys_ts_map__';
    const LAST_CLEAR_SESSION_KEY = '__pea_idb_last_clear_ts__';
    const LEGACY_CA_MIGRATED_KEY = '__pea_idb_ca_migrated_v1__';
    const SYNC_CHANNEL = 'pea_idb_kv_sync_v1';
    const PENDING_PUSH_KEY = 'elec_tech_has_pending_push';
    const ACTIVE_NAV_KEY = 'elec_scada_active_map_nav';
    const BC_INLINE_MAX_CHARS = 4000000;
    const IDB_OPEN_TIMEOUT_MS = 3500;
    const IDB_OP_TIMEOUT_MS = 4000;
    const IDB_HYDRATE_TIMEOUT_MS = 8000;
    const IDB_HARD_SAFETY_CAP_MS = 16000;

    // กำหนดเพดานตัวอักษร UTF-16 ให้สมดุล เหลือพื้นที่ว่างใน localStorage มากกว่า 2.5 MB เสมอสำหรับโทเคนล็อกอิน พิกัดช่าง และดราฟต์
    const OFFLOAD_LIMITS = {
        elec_auto_backup_snapshot: 40000,
        elec_app_auto_backup_snapshot: 40000,
        elec_cloud_group_backups_map: 60000,
        elec_tx_load_records_v1: 180000,
        elec_labeled_places_list: 250000,
        elec_scada_22kv_feeder_calib_v1: 120000,
        elec_kyt_zero_accident_logs_v1: 120000,
        elec_grid_safety_registry_v1: 120000,
        elec_duty_roster_schedules_v1: 120000,
        elec_scada_line_patrol_v1: 120000,
        elec_scada_shift_handover_v1: 120000,
        elec_tech_locations_map: 160000,
        elec_pm_inline_photos_v1: 80000,
        elec_pea_material_catalog_v1: 100000,
        overdue_ca_list: 180000,
        default: 180000
    };

    // ลำดับความสำคัญในการย้ายข้อมูลลง IndexedDB เมื่อพื้นที่ตึง (1 = ย้ายก่อน เช่น Snapshot สำรอง, 4 = คงไว้ท้ายสุด)
    const EVICTION_PRIORITY = {
        elec_auto_backup_snapshot: 1,
        elec_app_auto_backup_snapshot: 1,
        elec_cloud_group_backups_map: 1,
        faultHistory: 2,
        outageHistory: 2,
        elec_deleted_equip_audit_logs: 2,
        overdue_ca_list: 2,
        elec_ca_overdue_list: 2,
        elec_tx_load_records_v1: 2,
        elec_pm_inline_photos_v1: 2,
        elec_scada_22kv_feeder_calib_v1: 2,
        elec_kyt_zero_accident_logs_v1: 2,
        elec_scada_line_patrol_v1: 2,
        elec_scada_shift_handover_v1: 2,
        elec_tech_locations_map: 2,
        elec_pea_material_catalog_v1: 3,
        elec_grid_safety_registry_v1: 3,
        elec_duty_roster_schedules_v1: 3,
        elec_pm_calendar_plans_v1: 3,
        elecReportsComplete_all: 3,
        fault_reports_all: 3,
        elec_labeled_places_list: 4,
        elec_deleted_labeled_places_map: 4
    };

    const DISPOSABLE_QUOTA_KEYS = [
        'elec_sheet_cache_2k',
        'elec_sheet_cache_by_group_v3',
        'elec_resolved_shortlinks_cache_v2',
        'elec_job_shortlink_coords_cache_v1'
    ];

    const EQUIP_KEYS = new Set([
        'elec_labeled_places_list',
        'elec_deleted_labeled_places_map',
        'elec_deleted_equip_audit_logs'
    ]);

    const DYNAMIC_MANAGED_KEY_RE = /^elec_pea_material_(?:catalog|tombstones|kits)_v1(?:__|$)/;

    const MANAGED_KEYS = new Set([
        'elec_labeled_places_list',
        'elec_deleted_labeled_places_map',
        'elec_deleted_equip_audit_logs',
        'elecReportsComplete_all',
        'fault_reports_all',
        'elec_cloud_group_backups_map',
        'elec_app_auto_backup_snapshot',
        'elec_auto_backup_snapshot',
        'faultHistory',
        'outageHistory',
        'overdue_ca_list',
        'elec_ca_overdue_list',
        'elec_pm_calendar_plans_v1',
        'elec_pm_inline_photos_v1',
        'elec_pea_material_catalog_v1',
        'elec_tx_load_records_v1',
        'elec_scada_22kv_feeder_calib_v1',
        'elec_kyt_zero_accident_logs_v1',
        'elec_grid_safety_registry_v1',
        'elec_duty_roster_schedules_v1',
        'elec_scada_line_patrol_v1',
        'elec_scada_shift_handover_v1',
        'elec_tech_locations_map'
    ]);

    function isManagedKey(key) {
        const s = String(key || '');
        if (!s) return false;
        if (MANAGED_KEYS.has(s)) return true;
        if (DYNAMIC_MANAGED_KEY_RE.test(s)) {
            MANAGED_KEYS.add(s);
            return true;
        }
        return false;
    }

    const EMPTY_FALLBACK = {
        elec_labeled_places_list: '[]',
        elec_deleted_labeled_places_map: '{}',
        elec_deleted_equip_audit_logs: '[]',
        elecReportsComplete_all: '[]',
        fault_reports_all: '[]',
        elec_cloud_group_backups_map: '{}',
        elec_app_auto_backup_snapshot: '',
        elec_auto_backup_snapshot: '',
        faultHistory: '[]',
        outageHistory: '[]',
        overdue_ca_list: '[]',
        elec_ca_overdue_list: '[]',
        elec_pm_calendar_plans_v1: '[]',
        elec_pm_inline_photos_v1: '{}',
        elec_pea_material_catalog_v1: '',
        elec_tx_load_records_v1: '[]',
        elec_scada_22kv_feeder_calib_v1: '{}',
        elec_kyt_zero_accident_logs_v1: '[]',
        elec_grid_safety_registry_v1: '[]',
        elec_duty_roster_schedules_v1: '{}',
        elec_scada_line_patrol_v1: '[]',
        elec_scada_shift_handover_v1: '[]',
        elec_tech_locations_map: '{}'
    };

    function getEmptyFallback(key) {
        if (Object.prototype.hasOwnProperty.call(EMPTY_FALLBACK, key)) return EMPTY_FALLBACK[key];
        if (DYNAMIC_MANAGED_KEY_RE.test(String(key || ''))) return '';
        return '[]';
    }

    // 🛡️ เกราะป้องกัน SecurityError กรณีรันใน Cross-Origin Iframe ที่บล็อก 3rd-Party Storage (เช่น AI Studio Preview บนมือถือ)
    (function ensureCrossOriginStorageFallback() {
        const nativeProtoGet = Storage.prototype.getItem;
        const nativeProtoSet = Storage.prototype.setItem;
        const nativeProtoRem = Storage.prototype.removeItem;
        const nativeProtoClr = Storage.prototype.clear;
        const nativeProtoKey = Storage.prototype.key;

        let localOk = false;
        let sessionOk = false;
        try {
            const ls = window.localStorage;
            if (ls) { nativeProtoGet.call(ls, '__pea_probe__'); localOk = true; }
        } catch (e) {}
        try {
            const ss = window.sessionStorage;
            if (ss) { nativeProtoGet.call(ss, '__pea_probe__'); sessionOk = true; }
        } catch (e) {}

        try { void navigator.serviceWorker; } catch (e) {
            try { Object.defineProperty(navigator, 'serviceWorker', { get: () => undefined, configurable: true }); } catch (e2) {}
        }
        try { void window.indexedDB; } catch (e) {
            try { Object.defineProperty(window, 'indexedDB', { get: () => null, configurable: true }); } catch (e2) {}
        }
        try { void window.caches; } catch (e) {
            try { Object.defineProperty(window, 'caches', { get: () => undefined, configurable: true }); } catch (e2) {}
        }

        if (localOk && sessionOk) return;

        const memStores = new WeakMap();
        function createMemStorage() {
            const map = new Map();
            const inst = Object.create(Storage.prototype);
            Object.defineProperty(inst, 'length', {
                get() { return map.size; },
                configurable: true
            });
            memStores.set(inst, map);
            return inst;
        }

        Storage.prototype.getItem = function (k) {
            const m = memStores.get(this);
            if (m) return m.has(String(k)) ? m.get(String(k)) : null;
            return nativeProtoGet.call(this, k);
        };
        Storage.prototype.setItem = function (k, v) {
            const m = memStores.get(this);
            if (m) { m.set(String(k), String(v)); return; }
            return nativeProtoSet.call(this, k, v);
        };
        Storage.prototype.removeItem = function (k) {
            const m = memStores.get(this);
            if (m) { m.delete(String(k)); return; }
            return nativeProtoRem.call(this, k);
        };
        Storage.prototype.clear = function () {
            const m = memStores.get(this);
            if (m) { m.clear(); return; }
            return nativeProtoClr.call(this);
        };
        Storage.prototype.key = function (idx) {
            const m = memStores.get(this);
            if (m) return Array.from(m.keys())[Number(idx) || 0] ?? null;
            return nativeProtoKey.call(this, idx);
        };

        if (!localOk) {
            const memLocal = createMemStorage();
            try { Object.defineProperty(window, 'localStorage', { get: () => memLocal, configurable: true }); } catch (e) {}
        }
        if (!sessionOk) {
            const memSession = createMemStorage();
            try { Object.defineProperty(window, 'sessionStorage', { get: () => memSession, configurable: true }); } catch (e) {}
        }
    })();

    const rawGet = Storage.prototype.getItem;
    const rawSet = Storage.prototype.setItem;
    const rawRem = Storage.prototype.removeItem;
    const rawClr = Storage.prototype.clear;
    const rawKey = Storage.prototype.key;

    // รองรับกรณีบางหน้าวาง shared-core.js ก่อน pea-idb-store.js
    const corePreloaded = Boolean(
        window.PeaCore &&
        typeof window.PeaCore.rawStorageGet === 'function' &&
        typeof window.PeaCore.rawStorageSet === 'function'
    );
    const origCoreRawGet = corePreloaded ? window.PeaCore.rawStorageGet.bind(window.PeaCore) : null;
    const origCoreRawSet = corePreloaded ? window.PeaCore.rawStorageSet.bind(window.PeaCore) : null;

    function safeSessionGet(k) {
        try { return window.sessionStorage.getItem(k); } catch (e) { return null; }
    }
    function safeSessionSet(k, v) {
        try { window.sessionStorage.setItem(k, String(v)); } catch (e) {}
    }

    function physGet(key) {
        return origCoreRawGet ? origCoreRawGet(key) : rawGet.call(window.localStorage, key);
    }

    function physSet(key, val) {
        const sVal = String(val ?? '');
        if (origCoreRawSet) {
            origCoreRawSet(key, sVal);
            if (origCoreRawGet(key) !== sVal) {
                throw new Error('QuotaExceededError');
            }
            return;
        }
        rawSet.call(window.localStorage, key, sVal);
    }

    function physRem(key) {
        rawRem.call(window.localStorage, key);
    }

    function freeDisposableLocalStorageSpace(excludeKey) {
        let freed = 0;
        DISPOSABLE_QUOTA_KEYS.forEach((dk) => {
            if (dk !== excludeKey) {
                try {
                    const ex = physGet(dk);
                    if (ex) {
                        freed += ex.length + dk.length;
                        physRem(dk);
                    }
                } catch (e) {}
            }
        });
        return freed;
    }

    const ramCache = new Map();
    const ramTsMap = new Map();
    const keyVersionMap = new Map();
    const bootPhysicalState = new Map();
    const pendingPreReadyOps = new Map();
    const hydratingOffloadedKeys = new Set();
    const lateRetryPendingKeys = new Set();
    const hydratedKeys = new Set();
    const inFlightJobMap = new Map();
    const dirtyWriteQueue = new Map();
    const externalBackupTimers = new Map();
    const senderId = 'tab_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);

    let physTsMap = {};
    let lastMonotonicTs = 0;
    let clearEpoch = 0;
    let pendingClearPromise = null;
    let dbInst = null;
    let dbOpenPromise = null;
    let isDbReady = false;
    let idbUnavailable = false;
    let isRunningCoreChain = false;
    let isBypassingSandboxWrite = false;
    let bc = null;

    try {
        if ('BroadcastChannel' in window) bc = new BroadcastChannel(SYNC_CHANNEL);
    } catch (e) {}

    function mergePhysTsMaps(baseMap, incomingMap) {
        const out = Object.assign({}, baseMap || {});
        Object.entries(incomingMap || {}).forEach(([k, v]) => {
            if (!k) return;
            const incNum = Number(v) || 0;
            const exNum = Number(out[k]) || 0;
            const incAbs = Math.abs(incNum);
            const exAbs = Math.abs(exNum);
            if (incAbs > exAbs || (incAbs === exAbs && incNum < exNum)) {
                out[k] = incNum;
            }
        });
        return out;
    }

    function reloadPhysTsMapFromDisk() {
        try {
            const parsed = JSON.parse(physGet(META_TS_KEY) || '{}');
            if (parsed && typeof parsed === 'object') {
                physTsMap = mergePhysTsMaps(physTsMap, parsed);
            }
        } catch (e) {}
        return physTsMap;
    }
    reloadPhysTsMapFromDisk();

    function getDiskAbsTs(key) {
        return Math.abs(Number(physTsMap[key]) || 0);
    }

    function getRamAbsTs(key) {
        return Math.abs(Number(ramTsMap.get(key)) || 0);
    }

    function isKeyMarkedDeletedInMeta(key) {
        const ramSigned = Number(ramTsMap.get(key)) || 0;
        if (ramSigned !== 0) return ramSigned < 0;
        return (Number(physTsMap[key]) || 0) < 0;
    }

    function nextWriteTs() {
        lastMonotonicTs = Math.max(Date.now(), lastMonotonicTs + 1);
        return lastMonotonicTs;
    }

    function bumpKeyVersion(key) {
        const nextVer = (keyVersionMap.get(key) || 0) + 1;
        keyVersionMap.set(key, nextVer);
        return nextVer;
    }

    // ผสานข้อมูล META_TS_KEY จากดิสก์ก่อนเขียนทุกครั้ง ป้องกันหลายแท็บเขียนทับเวลาหรือ Tombstone ของกันและกัน
    function savePhysTs(key, signedTs) {
        let diskMap = {};
        try {
            diskMap = JSON.parse(physGet(META_TS_KEY) || '{}') || {};
        } catch (e) {
            diskMap = {};
        }
        physTsMap = mergePhysTsMaps(diskMap, physTsMap);
        const sigNum = Number(signedTs) || 0;
        const prevAbs = Math.abs(Number(physTsMap[key]) || 0);
        const nextAbs = Math.abs(sigNum);
        if (nextAbs > prevAbs || (nextAbs === prevAbs && sigNum <= (Number(physTsMap[key]) || 0))) {
            physTsMap[key] = sigNum;
        }
        if (nextAbs > lastMonotonicTs) lastMonotonicTs = nextAbs;
        const serialized = JSON.stringify(physTsMap);
        try {
            physSet(META_TS_KEY, serialized);
        } catch (e) {
            freeDisposableLocalStorageSpace(META_TS_KEY);
            try { physSet(META_TS_KEY, serialized); } catch (e2) {}
        }
    }

    function isOffloadMarker(val) {
        return typeof val === 'string' && val.startsWith(OFFLOAD_MARKER);
    }

    function parseMarkerTs(val) {
        if (typeof val !== 'string' || !val.startsWith(OFFLOAD_MARKER + ':')) return 0;
        return Number(val.slice(OFFLOAD_MARKER.length + 1)) || 0;
    }

    const CORE_DIRECT_FILTERED_KEYS = new Set(['elecReportsComplete_all', 'fault_reports_all']);

    function shouldOffloadKey(key, valStr) {
        if (!valStr || idbUnavailable) return false;
        if (corePreloaded && CORE_DIRECT_FILTERED_KEYS.has(key) && valStr.length < 1800000) return false;
        const limit = OFFLOAD_LIMITS[key] || (DYNAMIC_MANAGED_KEY_RE.test(String(key || '')) ? 100000 : OFFLOAD_LIMITS.default);
        return valStr.length >= limit;
    }

    function unwrapIdbRecord(rec) {
        if (typeof rec === 'string') return { val: rec, ts: 0 };
        if (rec && typeof rec === 'object' && rec.__peaIdbEnv === 1 && typeof rec.val === 'string') {
            return { val: rec.val, ts: Number(rec.ts) || 0 };
        }
        return null;
    }

    // ค้นหาคีย์พัสดุแยกสาขาแบบไดนามิกที่เคยบันทึกไว้ใน localStorage หรือ META_TS_KEY
    try {
        Object.keys(physTsMap || {}).forEach((k) => { isManagedKey(k); });
        const lsLen = Number(window.localStorage?.length) || 0;
        for (let i = 0; i < lsLen; i++) {
            const k = rawKey.call(window.localStorage, i);
            if (k) isManagedKey(k);
        }
    } catch (e) {}

    // อ่านสถานะเริ่มต้นจาก localStorage เข้า RAM ทันทีที่โหลดสคริปต์ (0ms) โดยแยกเวลาของ RAM ออกจากดิสก์ชัดเจน
    const lastSessionClearTs = Number(safeSessionGet(LAST_CLEAR_SESSION_KEY) || 0) || 0;
    MANAGED_KEYS.forEach((key) => {
        try {
            const physVal = physGet(key);
            const rawMetaTs = Number(physTsMap[key]) || 0;
            bootPhysicalState.set(key, physVal);
            if (isOffloadMarker(physVal) || (physVal === null && rawMetaTs > 0 && rawMetaTs > lastSessionClearTs)) {
                hydratingOffloadedKeys.add(key);
                ramCache.set(key, getEmptyFallback(key));
                ramTsMap.set(key, 0);
            } else if (physVal !== null && rawMetaTs >= 0) {
                ramCache.set(key, physVal);
                ramTsMap.set(key, rawMetaTs);
            } else if (rawMetaTs < 0) {
                ramTsMap.set(key, rawMetaTs);
            }
        } catch (e) {}
    });

    // ========================================================================
    // 1. ชั้นเชื่อมต่อ IndexedDB แบบแยกสถานะ ('ok' | 'missing' | 'error')
    // ========================================================================
    function ensureDbOpen() {
        if (dbInst) return Promise.resolve(dbInst);
        if (idbUnavailable) return Promise.resolve(null);
        if (dbOpenPromise) return dbOpenPromise;
        let hasIdbApi = false;
        try { hasIdbApi = Boolean('indexedDB' in window && window.indexedDB); } catch (e) { hasIdbApi = false; }
        if (!hasIdbApi) {
            idbUnavailable = true;
            return Promise.resolve(null);
        }

        dbOpenPromise = new Promise((resolve) => {
            let settled = false;
            const finish = (val) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                dbOpenPromise = null;
                resolve(val);
            };
            const timer = setTimeout(() => finish(null), IDB_OPEN_TIMEOUT_MS);

            let req;
            try {
                req = indexedDB.open(DB_NAME, 1);
            } catch (e) {
                idbUnavailable = true;
                return finish(null);
            }
            req.onupgradeneeded = (ev) => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
            };
            req.onblocked = () => finish(null);
            req.onerror = () => {
                idbUnavailable = true;
                finish(null);
            };
            req.onsuccess = (ev) => {
                const openedDb = ev.target.result;
                openedDb.onversionchange = () => {
                    try { openedDb.close(); } catch (e) {}
                    if (dbInst === openedDb) dbInst = null;
                };
                openedDb.onclose = () => {
                    if (dbInst === openedDb) dbInst = null;
                };
                if (settled) {
                    try { openedDb.close(); } catch (e) {}
                    return;
                }
                dbInst = openedDb;
                finish(dbInst);
            };
        });
        return dbOpenPromise;
    }

    async function idbPutEnvelope(key, valStr, ts) {
        if (pendingClearPromise) await pendingClearPromise;
        const db = dbInst || await ensureDbOpen();
        if (!db) return false;
        return new Promise((resolve) => {
            let done = false;
            const finish = (ok) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);
            try {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.oncomplete = () => finish(true);
                tx.onerror = () => finish(false);
                tx.onabort = () => finish(false);
                const req = tx.objectStore(STORE_NAME).put({ __peaIdbEnv: 1, ts, val: valStr }, key);
                req.onerror = () => finish(false);
            } catch (e) {
                finish(false);
            }
        });
    }

    async function idbGetEnvelopeDetailed(key) {
        if (pendingClearPromise) await pendingClearPromise;
        const db = dbInst || await ensureDbOpen();
        if (!db) return { status: 'error', env: null };
        return new Promise((resolve) => {
            let done = false;
            const finish = (resObj) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(resObj);
            };
            const timer = setTimeout(() => finish({ status: 'error', env: null }), IDB_OP_TIMEOUT_MS);
            try {
                const tx = db.transaction(STORE_NAME, 'readonly');
                tx.onabort = () => finish({ status: 'error', env: null });
                tx.onerror = () => finish({ status: 'error', env: null });
                const req = tx.objectStore(STORE_NAME).get(key);
                req.onsuccess = () => {
                    if (req.result === undefined || req.result === null) {
                        finish({ status: 'missing', env: null });
                        return;
                    }
                    const unwrapped = unwrapIdbRecord(req.result);
                    finish(unwrapped ? { status: 'ok', env: unwrapped } : { status: 'missing', env: null });
                };
                req.onerror = () => finish({ status: 'error', env: null });
            } catch (e) {
                finish({ status: 'error', env: null });
            }
        });
    }

    async function idbDelete(key) {
        if (pendingClearPromise) await pendingClearPromise;
        const db = dbInst || await ensureDbOpen();
        if (!db) return false;
        return new Promise((resolve) => {
            let done = false;
            const finish = (ok) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);
            try {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.oncomplete = () => finish(true);
                tx.onerror = () => finish(false);
                tx.onabort = () => finish(false);
                tx.objectStore(STORE_NAME).delete(key);
            } catch (e) {
                finish(false);
            }
        });
    }

    function idbClearAll() {
        const runClear = async () => {
            const db = dbInst || await ensureDbOpen();
            if (!db) return false;
            return new Promise((resolve) => {
                let done = false;
                const finish = (ok) => {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    resolve(ok);
                };
                const timer = setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);
                try {
                    const tx = db.transaction(STORE_NAME, 'readwrite');
                    tx.oncomplete = () => finish(true);
                    tx.onerror = () => finish(false);
                    tx.onabort = () => finish(false);
                    tx.objectStore(STORE_NAME).clear();
                } catch (e) {
                    finish(false);
                }
            });
        };
        const p = (pendingClearPromise ? pendingClearPromise.then(runClear) : runClear()).finally(() => {
            if (pendingClearPromise === p) pendingClearPromise = null;
        });
        pendingClearPromise = p;
        return p;
    }

    // ========================================================================
    // 2. ตัวแปลงเวลาไทย GMT+7 แท้, ตัวกรอง Tombstone & การผสานข้อมูลแยกสาขา
    // ========================================================================
    function parseIdbDateMs(val) {
        if (!val || val === true) return 0;
        if (typeof val === 'number') return isNaN(val) ? 0 : val;
        const s = String(val).trim();
        if (!s || s === '-') return 0;
        if (/^\d{10,15}$/.test(s)) {
            const numTs = s.length === 10 ? Number(s) * 1000 : Number(s);
            return (!isNaN(numTs) && numTs > 0) ? numTs : 0;
        }
        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d+))?)?)?/);
        if (th) {
            let d = parseInt(th[1], 10) || 1;
            let m = parseInt(th[2], 10) || 1;
            if (m > 12 && d <= 12) { const tmp = d; d = m; m = tmp; }
            let yr = parseInt(th[3], 10) || 2569;
            if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
            else if (yr > 2400) yr -= 543;
            let hr = parseInt(th[4] || '0', 10);
            if (/\bPM\b/i.test(s) && hr < 12) hr += 12;
            else if (/\bAM\b/i.test(s) && hr === 12) hr = 0;
            const msSub = th[7] ? parseInt((th[7] + '00').substring(0, 3), 10) : 0;
            const ms = Date.UTC(
                yr, m - 1, d,
                hr, parseInt(th[5] || '0', 10), parseInt(th[6] || '0', 10), msSub || 0
            ) - (7 * 3600 * 1000);
            if (!isNaN(ms) && ms > 0) return ms;
        }
        const isoNoTz = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,3}))?)?)?$/);
        if (isoNoTz) {
            let yr2 = parseInt(isoNoTz[1], 10);
            if (yr2 > 2400) yr2 -= 543;
            const msSub2 = isoNoTz[7] ? parseInt((isoNoTz[7] + '00').substring(0, 3), 10) : 0;
            const ms2 = Date.UTC(
                yr2, (parseInt(isoNoTz[2], 10) || 1) - 1, parseInt(isoNoTz[3], 10) || 1,
                parseInt(isoNoTz[4] || '0', 10), parseInt(isoNoTz[5] || '0', 10), parseInt(isoNoTz[6] || '0', 10), msSub2 || 0
            ) - (7 * 3600 * 1000);
            if (!isNaN(ms2) && ms2 > 0) return ms2;
        }
        const ms = new Date(s).getTime();
        return isNaN(ms) ? 0 : ms;
    }

    function getItemRecencyMs(obj) {
        if (!obj || typeof obj !== 'object') return 0;
        return Math.max(
            parseIdbDateMs(obj.updatedAt),
            parseIdbDateMs(obj.editedAt),
            parseIdbDateMs(obj.techReport?.updatedAt),
            parseIdbDateMs(obj.techNav?.updatedAt),
            parseIdbDateMs(obj.reopenedAt),
            parseIdbDateMs(obj.deletedAt),
            parseIdbDateMs(obj.savedAt),
            parseIdbDateMs(obj.createdAt),
            Number(obj.restoredAtMs || 0) || 0,
            Number(obj.createdAtMs || 0) || 0,
            Number(obj.ts || 0) || 0,
            parseIdbDateMs(obj.timestamp),
            parseIdbDateMs(obj.dateTimeSaved)
        );
    }

    function getMapEntryRecencyMs(entryVal) {
        if (entryVal === null || entryVal === undefined) return -1;
        if (typeof entryVal === 'object') return getItemRecencyMs(entryVal);
        if (entryVal === true) return 1;
        return parseIdbDateMs(entryVal);
    }

    function filterDeletedPinsJson(pinsJsonStr, delMapJsonStr) {
        if (!pinsJsonStr || !delMapJsonStr || delMapJsonStr === '{}') return pinsJsonStr;
        try {
            const pins = JSON.parse(pinsJsonStr);
            const delMap = JSON.parse(delMapJsonStr);
            if (!Array.isArray(pins) || !delMap || typeof delMap !== 'object') return pinsJsonStr;
            const filtered = pins.filter((p) => {
                if (!p || !p.id) return false;
                const dIso = delMap[p.id];
                if (!dIso) return true;
                const delMs = parseIdbDateMs(dIso);
                if (delMs <= 0) return false;
                return parseIdbDateMs(p.updatedAt) > delMs;
            });
            return filtered.length !== pins.length ? JSON.stringify(filtered) : pinsJsonStr;
        } catch (e) {
            return pinsJsonStr;
        }
    }

    function filterDeletedJobsJson(jobsJsonStr, isFault) {
        if (!jobsJsonStr) return jobsJsonStr;
        try {
            const delRaw = physGet('elec_deleted_jobs_registry');
            if (!delRaw || delRaw === '{}') return jobsJsonStr;
            const jobs = JSON.parse(jobsJsonStr);
            const delMap = JSON.parse(delRaw);
            if (!Array.isArray(jobs) || !delMap || typeof delMap !== 'object') return jobsJsonStr;
            const filtered = jobs.filter((it) => {
                if (!it || typeof it !== 'object') return false;
                const jk = isFault ? it.timestamp : it.dateTimeSaved;
                if (!jk || !delMap[jk]) return true;
                const delMs = parseIdbDateMs(delMap[jk]);
                if (delMs <= 0) return false;
                const revMs = Math.max(Number(it.restoredAtMs || 0) || 0, parseIdbDateMs(it.editedAt), parseIdbDateMs(it.reopenedAt));
                return revMs > delMs;
            });
            return filtered.length !== jobs.length ? JSON.stringify(filtered) : jobsJsonStr;
        } catch (e) {
            return jobsJsonStr;
        }
    }

    function mergeOffloadedJson(key, idbStr, earlyDeltaStr) {
        if (!earlyDeltaStr || earlyDeltaStr === '[]' || earlyDeltaStr === '{}' || earlyDeltaStr === idbStr) return idbStr;
        try {
            const idbData = JSON.parse(idbStr);
            const ramData = JSON.parse(earlyDeltaStr);
            if (Array.isArray(idbData) && Array.isArray(ramData) && ramData.length > 0) {
                if (idbData.some((x) => typeof x !== 'object' || x === null) || ramData.some((x) => typeof x !== 'object' || x === null)) {
                    return JSON.stringify(Array.from(new Set([...idbData, ...ramData])));
                }
                const map = new Map();
                const getKey = (it) => {
                    const explicitUniqueId = it?.id || it?.recordId || it?.jobId || it?.logId || it?.uid;
                    if (explicitUniqueId) return `id_${explicitUniqueId}`;
                    const timeKey = it?.timestamp || it?.dateTimeSaved;
                    if (timeKey) {
                        const grp = String(it?.ownerGroup || it?.peaGroup || it?.group || '').trim();
                        return grp ? `job_${grp}::${timeKey}` : `job_${timeKey}`;
                    }
                    return `raw_${JSON.stringify(it)}`;
                };
                idbData.forEach((it) => map.set(getKey(it), it));
                ramData.forEach((it) => {
                    const itemKey = getKey(it);
                    const prev = map.get(itemKey);
                    if (!prev || getItemRecencyMs(it) >= getItemRecencyMs(prev)) map.set(itemKey, it);
                });
                return JSON.stringify(Array.from(map.values()));
            }
            if (idbData && typeof idbData === 'object' && !Array.isArray(idbData) && ramData && typeof ramData === 'object' && !Array.isArray(ramData)) {
                const mergedObj = Object.assign({}, idbData);
                Object.entries(ramData).forEach(([k, incVal]) => {
                    if (!k) return;
                    if (!(k in mergedObj)) {
                        mergedObj[k] = incVal;
                        return;
                    }
                    const exVal = mergedObj[k];
                    const incMs = getMapEntryRecencyMs(incVal);
                    const exMs = getMapEntryRecencyMs(exVal);
                    const incDeleted = Boolean(incVal && typeof incVal === 'object' && incVal.deleted);
                    const exDeleted = Boolean(exVal && typeof exVal === 'object' && exVal.deleted);
                    if (incMs > exMs || (incMs === exMs && (incDeleted || !exDeleted))) {
                        mergedObj[k] = incVal;
                    }
                });
                return JSON.stringify(mergedObj);
            }
        } catch (e) {}
        return idbStr;
    }

    // ========================================================================
    // 3. การแจ้งเตือน UI, ซิงค์ข้ามแท็บปลอด Write Storm & กู้คืน BFCache บนมือถือ
    // ========================================================================
    function dispatchSyntheticStorageEvent(key, newVal) {
        let ev = null;
        try {
            ev = new StorageEvent('storage', { key, newValue: newVal, oldValue: null, storageArea: window.localStorage });
        } catch (e1) {
            try {
                ev = new StorageEvent('storage', { key, newValue: newVal, oldValue: null });
            } catch (e2) {}
        }
        if (ev) {
            try { window.dispatchEvent(ev); } catch (e) {}
        }
    }

    function triggerAppRefreshForKeys(keysArr, isInitialBoot = false) {
        if (!keysArr || !keysArr.length) return;
        const simActive = Boolean(window.PeaCore?.simSandbox?.active);

        const notifyKeys = simActive ? keysArr.filter((k) => !EQUIP_KEYS.has(k)) : keysArr;
        const hasEquipUpdate = notifyKeys.some((k) => EQUIP_KEYS.has(k));

        if (hasEquipUpdate) {
            try {
                window.PeaCore?.refreshRamDelPinsIndex?.();
                const parsed = JSON.parse(ramCache.get('elec_labeled_places_list') || '[]');
                window.PeaCore?.refreshRamPinsIndex?.(parsed);
            } catch (e) {}
        }

        const hasCoreNotifier = typeof window.PeaCore?.notifyStorageUpdated === 'function';
        if (notifyKeys.length > 0) {
            if (hasCoreNotifier) {
                window.PeaCore.notifyStorageUpdated(notifyKeys);
            } else {
                notifyKeys.forEach((key) => dispatchSyntheticStorageEvent(key, ramCache.get(key) ?? null));
            }
        }

        if (hasEquipUpdate) {
            window.refreshFaultSourceOptions?.();
            window.onTieAdvisorFeederFilterChange?.();
            if (isInitialBoot) {
                if (physGet('elec_app_logged_in') === 'true' && typeof window.__onScadaRoleUpdated === 'function') {
                    window.__onScadaRoleUpdated();
                } else {
                    window.renderLabeledPlacesList?.(true);
                }
            }
        }

        if (!hasCoreNotifier) {
            if (notifyKeys.some((k) => k === 'elecReportsComplete_all' || k === 'fault_reports_all' || k === 'faultHistory' || k === 'outageHistory')) {
                window.loadFaultHistory?.();
                window.loadOutageHistory?.();
                window.autoFillJobNo?.(false);
                window.renderJobCards?.();
            }
            if (notifyKeys.includes('overdue_ca_list') || notifyKeys.includes('elec_ca_overdue_list')) {
                window.reloadOverdueCaFromStorage?.();
                window.syncCaAndStripBadges?.();
                const rawCa = ramCache.get('overdue_ca_list') || ramCache.get('elec_ca_overdue_list') || '[]';
                try {
                    const cnt = String(JSON.parse(rawCa).length);
                    document.querySelectorAll('#caCountBadge').forEach((el) => { el.textContent = cnt; });
                } catch (e) {}
                window.renderCaModalList?.();
            }
        }
    }

    async function reloadSingleKeyFromIdb(key, minTs = 0, isBootRetry = false) {
        const verBefore = keyVersionMap.get(key) || 0;
        const res = await idbGetEnvelopeDetailed(key);
        if ((keyVersionMap.get(key) || 0) !== verBefore) return false;
        if (res.status !== 'ok' || !res.env) return false;

        const env = res.env;
        const curRamSigned = Number(ramTsMap.get(key)) || 0;
        if (curRamSigned < 0 && env.ts > 0 && env.ts <= Math.abs(curRamSigned)) return false;
        if (minTs && env.ts > 0 && env.ts < minTs) return false;
        if (env.ts > 0 && curRamSigned > 0 && env.ts < curRamSigned) return false;

        let nextVal = env.val;
        if (isBootRetry) {
            if (key === 'elec_labeled_places_list') {
                nextVal = filterDeletedPinsJson(nextVal, ramCache.get('elec_deleted_labeled_places_map'));
            } else if (key === 'elecReportsComplete_all' || key === 'fault_reports_all') {
                nextVal = filterDeletedJobsJson(nextVal, key === 'fault_reports_all');
            }
        }

        const effTs = env.ts || minTs || getDiskAbsTs(key) || Date.now();
        const changed = nextVal !== ramCache.get(key);
        ramTsMap.set(key, effTs);
        if (env.ts && env.ts > getDiskAbsTs(key)) physTsMap[key] = env.ts;
        lateRetryPendingKeys.delete(key);
        hydratingOffloadedKeys.delete(key);

        if (changed) {
            bumpKeyVersion(key);
            ramCache.set(key, nextVal);
            triggerAppRefreshForKeys([key], isBootRetry);
        }
        return true;
    }

    // ดึงซ้ำเบื้องหลังอัตโนมัติกรณีเปิดแอปบนมือถือที่ดิสก์ตื่นช้าจนติด Timeout รอบแรก
    function scheduleLateHydrateRetry(key, attempt = 1) {
        lateRetryPendingKeys.add(key);
        setTimeout(async () => {
            if ((keyVersionMap.get(key) || 0) > 0) {
                lateRetryPendingKeys.delete(key);
                hydratingOffloadedKeys.delete(key);
                return;
            }
            const ok = await reloadSingleKeyFromIdb(key, 0, true);
            if (!ok && attempt < 3 && (keyVersionMap.get(key) || 0) === 0) {
                scheduleLateHydrateRetry(key, attempt + 1);
            } else {
                lateRetryPendingKeys.delete(key);
                hydratingOffloadedKeys.delete(key);
            }
        }, 1200 * attempt);
    }

    function scheduleExternalStorageBackup(key, valStr, diskTsAtEvent) {
        if (!isDbReady || !dbInst || idbUnavailable) return;
        if (externalBackupTimers.has(key)) clearTimeout(externalBackupTimers.get(key));
        const expectedVer = keyVersionMap.get(key) || 0;
        const timer = setTimeout(() => {
            externalBackupTimers.delete(key);
            if ((keyVersionMap.get(key) || 0) !== expectedVer || ramCache.get(key) !== valStr) return;
            reloadPhysTsMapFromDisk();
            if (getDiskAbsTs(key) > diskTsAtEvent) {
                ramTsMap.set(key, getDiskAbsTs(key));
                return;
            }
            const ts = nextWriteTs();
            ramTsMap.set(key, ts);
            savePhysTs(key, ts);
            dirtyWriteQueue.set(key, { op: 'set', valStr, ts, ver: expectedVer, epoch: clearEpoch, offload: shouldOffloadKey(key, valStr) });
            flushKeyWriteQueue(key);
        }, 250);
        externalBackupTimers.set(key, timer);
    }

    window.addEventListener('storage', function (e) {
        if (!e || e.isTrusted === false) return;
        if (e.key === null) {
            clearEpoch++;
            hydratingOffloadedKeys.clear();
            lateRetryPendingKeys.clear();
            dirtyWriteQueue.clear();
            ramCache.clear();
            ramTsMap.clear();
            physTsMap = {};
            return;
        }
        if (e.key === META_TS_KEY && e.newValue) {
            try {
                const incMeta = JSON.parse(e.newValue);
                if (incMeta && typeof incMeta === 'object') {
                    physTsMap = mergePhysTsMaps(physTsMap, incMeta);
                }
            } catch (err) {}
            return;
        }
        if (!isManagedKey(e.key)) return;

        e.stopImmediatePropagation();

        if (isOffloadMarker(e.newValue)) {
            reloadPhysTsMapFromDisk();
            const targetTs = Math.max(getDiskAbsTs(e.key), parseMarkerTs(e.newValue));
            if (!bc) reloadSingleKeyFromIdb(e.key, targetTs, false);
            return;
        }

        if (e.newValue === null) {
            reloadPhysTsMapFromDisk();
            const curPhys = physGet(e.key);
            if (isOffloadMarker(curPhys)) {
                const targetTs = Math.max(getDiskAbsTs(e.key), parseMarkerTs(curPhys));
                if (!bc) reloadSingleKeyFromIdb(e.key, targetTs, false);
                return;
            }
            const rawDiskSigned = Number(physTsMap[e.key]) || 0;
            if (curPhys === null && rawDiskSigned <= 0) {
                const delAbs = Math.abs(rawDiskSigned);
                if (delAbs > 0 && getRamAbsTs(e.key) > delAbs) return;
                bumpKeyVersion(e.key);
                pendingPreReadyOps.delete(e.key);
                lateRetryPendingKeys.delete(e.key);
                hydratingOffloadedKeys.delete(e.key);
                ramTsMap.set(e.key, rawDiskSigned < 0 ? rawDiskSigned : -nextWriteTs());
                if (ramCache.has(e.key)) {
                    ramCache.delete(e.key);
                    triggerAppRefreshForKeys([e.key], false);
                }
            }
            return;
        }

        const diskTsBefore = getDiskAbsTs(e.key);
        reloadPhysTsMapFromDisk();
        const diskTsNow = getDiskAbsTs(e.key);
        const curRamAbs = getRamAbsTs(e.key);

        // หากข้อมูลใน RAM ของแท็บนี้ใหม่กว่าบนดิสก์ (เช่น เพิ่งรับ Offload ผ่าน BroadcastChannel) ห้ามนำสตริงเก่ามาทับ
        if (curRamAbs > 0 && diskTsNow > 0 && diskTsNow < curRamAbs) {
            return;
        }

        if (ramCache.get(e.key) === e.newValue) {
            if (diskTsNow > curRamAbs) ramTsMap.set(e.key, diskTsNow);
            lateRetryPendingKeys.delete(e.key);
            hydratingOffloadedKeys.delete(e.key);
            return;
        }

        bumpKeyVersion(e.key);
        pendingPreReadyOps.delete(e.key);
        lateRetryPendingKeys.delete(e.key);
        hydratingOffloadedKeys.delete(e.key);
        ramCache.set(e.key, e.newValue);
        if (diskTsNow > 0) ramTsMap.set(e.key, diskTsNow);
        triggerAppRefreshForKeys([e.key], false);

        if (diskTsNow <= diskTsBefore) {
            scheduleExternalStorageBackup(e.key, e.newValue, diskTsNow);
        }
    }, true);

    if (bc) {
        bc.onmessage = function (ev) {
            const msg = ev?.data;
            if (!msg || msg.senderId === senderId || !isManagedKey(msg.key)) return;
            const curRamAbs = getRamAbsTs(msg.key);

            if (msg.type === 'IDB_KV_SET') {
                if (msg.ts && curRamAbs > msg.ts) return;
                bumpKeyVersion(msg.key);
                pendingPreReadyOps.delete(msg.key);
                lateRetryPendingKeys.delete(msg.key);
                hydratingOffloadedKeys.delete(msg.key);
                if (msg.ts) {
                    ramTsMap.set(msg.key, msg.ts);
                    if (msg.ts >= getDiskAbsTs(msg.key)) physTsMap[msg.key] = msg.ts;
                }
                if (ramCache.get(msg.key) === msg.valStr) return;
                ramCache.set(msg.key, msg.valStr);
                triggerAppRefreshForKeys([msg.key], false);
            } else if (msg.type === 'IDB_KV_RELOAD') {
                if (msg.ts && curRamAbs > msg.ts) return;
                reloadSingleKeyFromIdb(msg.key, msg.ts || 0, false);
            } else if (msg.type === 'IDB_KV_REM') {
                const remTs = Number(msg.ts) || nextWriteTs();
                if (curRamAbs > remTs) return;
                bumpKeyVersion(msg.key);
                pendingPreReadyOps.delete(msg.key);
                lateRetryPendingKeys.delete(msg.key);
                hydratingOffloadedKeys.delete(msg.key);
                ramTsMap.set(msg.key, -remTs);
                physTsMap[msg.key] = -remTs;
                if (!ramCache.has(msg.key)) return;
                ramCache.delete(msg.key);
                triggerAppRefreshForKeys([msg.key], false);
            }
        };
    }

    // ซิงค์ข้อมูลที่เปลี่ยนไปขณะเพจถูกแช่แข็งใน BFCache บนจอมือถือ โดยเทียบเวลาจริงของ ramTsMap กับดิสก์
    function resyncStaleKeysFromDiskAndIdb() {
        if (!isDbReady) return;
        reloadPhysTsMapFromDisk();
        const changedKeys = [];

        MANAGED_KEYS.forEach((key) => {
            if (dirtyWriteQueue.has(key) || inFlightJobMap.has(key) || pendingPreReadyOps.has(key)) return;
            const rawDiskSigned = Number(physTsMap[key]) || 0;
            const rawRamSigned = Number(ramTsMap.get(key)) || 0;
            const diskAbs = Math.abs(rawDiskSigned);
            const ramAbs = Math.abs(rawRamSigned);
            const curPhys = physGet(key);

            if (rawDiskSigned < 0) {
                if (diskAbs > ramAbs || (diskAbs === ramAbs && ramCache.has(key))) {
                    bumpKeyVersion(key);
                    ramCache.delete(key);
                    ramTsMap.set(key, rawDiskSigned);
                    changedKeys.push(key);
                }
                return;
            }
            if (curPhys === null && rawDiskSigned === 0) {
                if (ramCache.has(key) && rawRamSigned === 0) {
                    bumpKeyVersion(key);
                    ramCache.delete(key);
                    ramTsMap.delete(key);
                    changedKeys.push(key);
                }
                return;
            }
            if (isOffloadMarker(curPhys)) {
                const targetTs = Math.max(rawDiskSigned, parseMarkerTs(curPhys));
                if (targetTs > rawRamSigned || !ramCache.has(key)) {
                    reloadSingleKeyFromIdb(key, targetTs, false);
                }
                return;
            }
            if (typeof curPhys === 'string' && curPhys !== ramCache.get(key)) {
                if (rawDiskSigned > ramAbs || (rawDiskSigned === 0 && ramAbs === 0)) {
                    bumpKeyVersion(key);
                    ramCache.set(key, curPhys);
                    ramTsMap.set(key, rawDiskSigned || nextWriteTs());
                    changedKeys.push(key);
                }
            }
        });

        if (changedKeys.length > 0) {
            triggerAppRefreshForKeys(changedKeys, false);
        }
    }

    // ========================================================================
    // 4. ระบบคิวเขียนลงดิสก์ (inFlightJobMap), อพยพโควตาตามลำดับ & Flush ก่อนปิดเพจ
    // ========================================================================
    function emergencyOffloadHeavyManagedKeys(excludeKey, requiredChars = 65536) {
        const needChars = Math.max(8192, Number(requiredChars) || 65536);
        let freedChars = freeDisposableLocalStorageSpace(excludeKey);
        if (freedChars >= needChars) return freedChars;

        if (idbUnavailable) {
            ['elec_auto_backup_snapshot', 'elec_app_auto_backup_snapshot'].forEach((bk) => {
                if (bk !== excludeKey) {
                    try {
                        const exBk = physGet(bk);
                        if (exBk) {
                            freedChars += exBk.length;
                            physRem(bk);
                        }
                    } catch (e) {}
                }
            });
            return freedChars;
        }

        const candidates = [];
        MANAGED_KEYS.forEach((mk) => {
            if (mk === excludeKey) return;
            if (corePreloaded && CORE_DIRECT_FILTERED_KEYS.has(mk)) return;
            const curPhys = physGet(mk);
            if (!curPhys || isOffloadMarker(curPhys)) return;
            const ramVal = ramCache.has(mk) ? ramCache.get(mk) : curPhys;
            if (ramVal && curPhys.length >= 2000) {
                candidates.push({
                    key: mk,
                    valStr: ramVal,
                    len: curPhys.length,
                    prio: EVICTION_PRIORITY[mk] || 3
                });
            }
        });

        candidates.sort((a, b) => (a.prio - b.prio) || (b.len - a.len));

        const ts = nextWriteTs();
        for (let i = 0; i < candidates.length; i++) {
            if (freedChars >= needChars) break;
            const { key: mk, valStr, len } = candidates[i];
            ramCache.set(mk, valStr);
            ramTsMap.set(mk, ts);
            const ver = bumpKeyVersion(mk);
            const markerVal = bc ? OFFLOAD_MARKER : `${OFFLOAD_MARKER}:${ts}`;
            try {
                physRem(mk);
                physSet(mk, markerVal);
                savePhysTs(mk, ts);
                freedChars += Math.max(0, len - markerVal.length);
            } catch (e) {}
            dirtyWriteQueue.set(mk, { op: 'set', valStr, ts, ver, epoch: clearEpoch, offload: true });
            flushKeyWriteQueue(mk);
        }
        return freedChars;
    }

    async function flushKeyWriteQueue(key) {
        if (inFlightJobMap.has(key)) return;
        inFlightJobMap.set(key, null);
        try {
            while (dirtyWriteQueue.has(key)) {
                const job = dirtyWriteQueue.get(key);
                dirtyWriteQueue.delete(key);
                if (!job || job.epoch !== clearEpoch || (keyVersionMap.get(key) || 0) !== job.ver) continue;

                inFlightJobMap.set(key, job);

                if (job.op === 'del') {
                    await idbDelete(key);
                    inFlightJobMap.set(key, null);
                    continue;
                }

                const ok = await idbPutEnvelope(key, job.valStr, job.ts);
                if (job.epoch !== clearEpoch) {
                    inFlightJobMap.set(key, null);
                    continue;
                }
                if (!ramCache.has(key)) {
                    await idbDelete(key);
                    inFlightJobMap.set(key, null);
                    continue;
                }
                if ((keyVersionMap.get(key) || 0) !== job.ver || dirtyWriteQueue.has(key)) {
                    inFlightJobMap.set(key, null);
                    continue;
                }

                if (ok && job.offload) {
                    const curPhys = physGet(key);
                    const markerVal = bc ? OFFLOAD_MARKER : `${OFFLOAD_MARKER}:${job.ts}`;
                    if (!isOffloadMarker(curPhys) || !bc) {
                        try {
                            physSet(key, markerVal);
                        } catch (e) {
                            emergencyOffloadHeavyManagedKeys(key, markerVal.length + 4096);
                            try {
                                physRem(key);
                                physSet(key, markerVal);
                            } catch (e2) {}
                        }
                    }
                    savePhysTs(key, job.ts);
                    if (bc && job.valStr.length > BC_INLINE_MAX_CHARS) {
                        try { bc.postMessage({ type: 'IDB_KV_RELOAD', key, ts: job.ts, senderId }); } catch (e) {}
                    }
                } else if (!ok && job.offload) {
                    try {
                        physSet(key, job.valStr);
                        savePhysTs(key, job.ts);
                    } catch (e) {
                        emergencyOffloadHeavyManagedKeys(key, job.valStr.length + 8192);
                        try { physSet(key, job.valStr); savePhysTs(key, job.ts); } catch (e2) {}
                    }
                }
                inFlightJobMap.set(key, null);
            }
        } finally {
            inFlightJobMap.delete(key);
            if (dirtyWriteQueue.has(key)) flushKeyWriteQueue(key);
        }
    }

    function persistDirectNoIdbFallback(key, valStr, ts, broadcast = true) {
        const writeTs = ts || nextWriteTs();
        ramTsMap.set(key, writeTs);
        try {
            if (physGet(key) !== valStr) physSet(key, valStr);
            savePhysTs(key, writeTs);
        } catch (quotaErr) {
            emergencyOffloadHeavyManagedKeys(key, valStr.length + 8192);
            try { physSet(key, valStr); savePhysTs(key, writeTs); } catch (e2) {}
        }
        if (broadcast && bc && valStr.length <= BC_INLINE_MAX_CHARS) {
            try { bc.postMessage({ type: 'IDB_KV_SET', key, valStr, ts: writeTs, senderId }); } catch (e) {}
        }
    }

    function persistManagedKeyPhysical(key, valStr, ts, ver, broadcast = true) {
        const writeTs = ts || nextWriteTs();
        ramTsMap.set(key, writeTs);

        if (idbUnavailable) {
            persistDirectNoIdbFallback(key, valStr, writeTs, broadcast);
            return;
        }

        const writeVer = ver || (keyVersionMap.get(key) || bumpKeyVersion(key));
        let offload = shouldOffloadKey(key, valStr);

        // อัปเดต META_TS_KEY บนดิสก์ทันทีเฉพาะเมื่อเขียนลง localStorage สำเร็จแล้วเท่านั้น (ส่วนโหมด Offload จะอัปเดตพร้อม OFFLOAD_MARKER หลังเขียนลง IDB เสร็จ)
        if (!offload) {
            try {
                if (physGet(key) !== valStr) {
                    physSet(key, valStr);
                }
                savePhysTs(key, writeTs);
            } catch (quotaErr) {
                emergencyOffloadHeavyManagedKeys(key, valStr.length + 8192);
                try {
                    physSet(key, valStr);
                    savePhysTs(key, writeTs);
                } catch (e2) {
                    offload = true;
                }
            }
        }

        if (broadcast && bc && valStr.length <= BC_INLINE_MAX_CHARS) {
            try { bc.postMessage({ type: 'IDB_KV_SET', key, valStr, ts: writeTs, senderId }); } catch (e) {}
        }

        dirtyWriteQueue.set(key, { op: 'set', valStr, ts: writeTs, ver: writeVer, epoch: clearEpoch, offload });
        flushKeyWriteQueue(key);
    }

    function enqueueKeyDelete(key, ver, delTs) {
        if (idbUnavailable) return;
        dirtyWriteQueue.set(key, { op: 'del', ts: delTs || nextWriteTs(), ver, epoch: clearEpoch });
        flushKeyWriteQueue(key);
    }

    // กวาดส่งทั้งงานที่กำลังรอเขียนใน inFlightJobMap และใน dirtyWriteQueue ทันทีเมื่อผู้ใช้สลับหรือปิดหน้าจอ
    function emergencyFlushOnPageHide() {
        pendingPreReadyOps.forEach((preOp, key) => {
            if ((keyVersionMap.get(key) || 0) !== preOp.ver) return;
            if (preOp.op === 'del') {
                savePhysTs(key, -preOp.ts);
                try { physRem(key); } catch (e) {}
                return;
            }
            if (preOp.op === 'set' && !isOffloadMarker(bootPhysicalState.get(key))) {
                try {
                    physSet(key, preOp.valStr);
                    savePhysTs(key, preOp.ts);
                } catch (e) {
                    emergencyOffloadHeavyManagedKeys(key, preOp.valStr.length + 8192);
                    try {
                        physSet(key, preOp.valStr);
                        savePhysTs(key, preOp.ts);
                    } catch (e2) {}
                }
            }
        });

        const pendingKeys = new Set([...inFlightJobMap.keys(), ...dirtyWriteQueue.keys()]);
        if (pendingKeys.size === 0) return;

        pendingKeys.forEach((key) => {
            const job = dirtyWriteQueue.get(key) || inFlightJobMap.get(key);
            if (!job || job.epoch !== clearEpoch || (keyVersionMap.get(key) || 0) !== job.ver) return;

            if (dbInst && !idbUnavailable) {
                try {
                    const tx = dbInst.transaction(STORE_NAME, 'readwrite');
                    const store = tx.objectStore(STORE_NAME);
                    if (job.op === 'del') {
                        store.delete(key);
                    } else {
                        store.put({ __peaIdbEnv: 1, ts: job.ts, val: job.valStr }, key);
                        if (job.offload) {
                            const markerVal = bc ? OFFLOAD_MARKER : `${OFFLOAD_MARKER}:${job.ts}`;
                            if (!isOffloadMarker(physGet(key)) || !bc) {
                                try {
                                    physSet(key, markerVal);
                                } catch (e) {
                                    freeDisposableLocalStorageSpace(key);
                                    try { physRem(key); physSet(key, markerVal); } catch (e2) {}
                                }
                            }
                            savePhysTs(key, job.ts);
                        }
                    }
                } catch (e) {
                    if (job.op === 'set' && job.valStr.length < 1500000) {
                        try { physSet(key, job.valStr); savePhysTs(key, job.ts); } catch (e2) {}
                    }
                }
            } else if (job.op === 'set' && job.valStr.length < 1500000) {
                try { physSet(key, job.valStr); savePhysTs(key, job.ts); } catch (e) {}
            }
        });

        dirtyWriteQueue.clear();
    }

    // ========================================================================
    // 5. ดักจับ Storage Prototype รองรับ simSandbox และแยก Bypass ไม่รั่วข้ามโหมด
    // ========================================================================
    const idbGetItemFn = function (key) {
        if (this === window.localStorage) {
            if (key === PENDING_PUSH_KEY && hydratingOffloadedKeys.size > 0) return null;
            if (key === 'elec_labeled_places_list' &&
                (corePreloaded || (Storage.prototype.getItem === idbGetItemFn && window.localStorage.getItem === idbGetItemFn)) &&
                window.PeaCore?.simSandbox?.active &&
                !window.PeaCore.simSandbox.bypassRead &&
                typeof window.PeaCore.simSandbox.workingJson === 'string') {
                return window.PeaCore.simSandbox.workingJson;
            }
            if (corePreloaded && !isRunningCoreChain && CORE_DIRECT_FILTERED_KEYS.has(key)) {
                const ramVal = ramCache.get(key);
                const curPhys = physGet(key);
                if (curPhys !== null && !isOffloadMarker(curPhys) && (!ramCache.has(key) || curPhys === ramVal)) {
                    const filteredOrRaw = rawGet.call(this, key);
                    if (filteredOrRaw !== null && !isOffloadMarker(filteredOrRaw)) return filteredOrRaw;
                }
            }
            if (isManagedKey(key)) {
                if (ramCache.has(key)) return ramCache.get(key);
                if (isKeyMarkedDeletedInMeta(key)) return null;
                const v = physGet(key);
                return isOffloadMarker(v) ? (getEmptyFallback(key) ?? null) : v;
            }
        }
        return rawGet.call(this, key);
    };

    const idbSetItemFn = function (key, value) {
        if (this !== window.localStorage) {
            return rawSet.call(this, key, value);
        }
        if (!isManagedKey(key)) {
            const sVal = String(value ?? '');
            try {
                return rawSet.call(this, key, sVal);
            } catch (quotaErr) {
                emergencyOffloadHeavyManagedKeys(key, sVal.length + 8192);
                return rawSet.call(this, key, sVal);
            }
        }
        if (isDbReady && !hydratedKeys.has(key)) hydratedKeys.add(key);

        let valStr = String(value ?? '');
        if (isOffloadMarker(valStr)) return;

        const isSandboxProtectedPinKey = Boolean(
            key === 'elec_labeled_places_list' &&
            window.PeaCore?.simSandbox?.active &&
            !window.PeaCore.simSandbox.committing
        );

        if (isSandboxProtectedPinKey &&
            !isBypassingSandboxWrite &&
            (corePreloaded || (Storage.prototype.setItem === idbSetItemFn && window.localStorage.setItem === idbSetItemFn))) {
            window.PeaCore.simSandbox.workingJson = valStr;
            return;
        }
        if (hydratingOffloadedKeys.has(key) && (valStr === '[]' || valStr === '{}' || valStr === '')) return;
        if ((key === 'elec_auto_backup_snapshot' || key === 'elec_app_auto_backup_snapshot') && hydratingOffloadedKeys.size > 0) return;

        // กั้นไม่ให้คำสั่ง Bypass เขียนผังจริงรั่วเข้าไปชนตัวดัก simSandbox ของ shared-core กรณีโหลดก่อน
        if (corePreloaded && !isRunningCoreChain && !isBypassingSandboxWrite && !isSandboxProtectedPinKey) {
            isRunningCoreChain = true;
            try {
                if (!shouldOffloadKey(key, valStr)) {
                    rawSet.call(this, key, valStr);
                    const afterSanitize = physGet(key);
                    if (typeof afterSanitize === 'string' && !isOffloadMarker(afterSanitize)) {
                        valStr = afterSanitize;
                    }
                }
            } catch (e) {
                emergencyOffloadHeavyManagedKeys(key, valStr.length + 8192);
            } finally {
                isRunningCoreChain = false;
            }
        }

        if (key === 'overdue_ca_list') {
            try { physSet(LEGACY_CA_MIGRATED_KEY, '1'); } catch (e) {}
            if (ramCache.has('elec_ca_overdue_list') || physGet('elec_ca_overdue_list') !== null) {
                const legVer = bumpKeyVersion('elec_ca_overdue_list');
                const legDelTs = nextWriteTs();
                ramCache.delete('elec_ca_overdue_list');
                ramTsMap.set('elec_ca_overdue_list', -legDelTs);
                savePhysTs('elec_ca_overdue_list', -legDelTs);
                try { physRem('elec_ca_overdue_list'); } catch (e) {}
                if (isDbReady && !idbUnavailable) enqueueKeyDelete('elec_ca_overdue_list', legVer, legDelTs);
            }
        }

        const ts = nextWriteTs();
        const ver = bumpKeyVersion(key);
        lateRetryPendingKeys.delete(key);
        ramCache.set(key, valStr);
        ramTsMap.set(key, ts);

        if (!isDbReady || !hydratedKeys.has(key)) {
            pendingPreReadyOps.set(key, { op: 'set', valStr, ts, ver });
            if (!isOffloadMarker(bootPhysicalState.get(key)) && !shouldOffloadKey(key, valStr)) {
                try {
                    physSet(key, valStr);
                    savePhysTs(key, ts);
                } catch (e) {}
            }
            if (bc && valStr.length <= BC_INLINE_MAX_CHARS) {
                try { bc.postMessage({ type: 'IDB_KV_SET', key, valStr, ts, senderId }); } catch (e) {}
            }
            return;
        }

        hydratingOffloadedKeys.delete(key);
        persistManagedKeyPhysical(key, valStr, ts, ver, true);
    };

    Storage.prototype.getItem = idbGetItemFn;
    Storage.prototype.setItem = idbSetItemFn;

    Storage.prototype.removeItem = function (key) {
        if (this === window.localStorage) {
            if (key === ACTIVE_NAV_KEY && hydratingOffloadedKeys.has('elec_labeled_places_list')) return;
            if (isManagedKey(key)) {
                const delTs = nextWriteTs();
                const ver = bumpKeyVersion(key);
                lateRetryPendingKeys.delete(key);
                hydratingOffloadedKeys.delete(key);
                ramCache.delete(key);
                ramTsMap.set(key, -delTs);
                savePhysTs(key, -delTs);
                if (key === 'overdue_ca_list') {
                    try { physSet(LEGACY_CA_MIGRATED_KEY, '1'); } catch (e) {}
                }
                if (!isDbReady || !hydratedKeys.has(key)) {
                    pendingPreReadyOps.set(key, { op: 'del', ts: delTs, ver });
                } else {
                    enqueueKeyDelete(key, ver, delTs);
                }
                if (bc) { try { bc.postMessage({ type: 'IDB_KV_REM', key, ts: delTs, senderId }); } catch (e) {} }
            }
        }
        return rawRem.call(this, key);
    };

    Storage.prototype.clear = function () {
        if (this === window.localStorage) {
            const clrTs = nextWriteTs();
            clearEpoch++;
            safeSessionSet(LAST_CLEAR_SESSION_KEY, clrTs);
            MANAGED_KEYS.forEach(bumpKeyVersion);
            lateRetryPendingKeys.clear();
            hydratingOffloadedKeys.clear();
            pendingPreReadyOps.clear();
            dirtyWriteQueue.clear();
            ramCache.clear();
            ramTsMap.clear();
            physTsMap = {};
            idbClearAll();
        }
        return rawClr.call(this);
    };

    // ========================================================================
    // 6. การ Hydrate ต้นบูตแบบตรวจสถานะ Tri-State ไม่เขียนค่าว่างทับเมื่อดิสก์ช้า
    // ========================================================================
    async function hydrateAllManagedKeysCore() {
        const bootEpoch = clearEpoch;
        const db = await ensureDbOpen();
        if (bootEpoch !== clearEpoch) return false;

        if (!db) {
            idbUnavailable = true;
            MANAGED_KEYS.forEach((k) => {
                hydratedKeys.add(k);
                const preOp = pendingPreReadyOps.get(k);
                pendingPreReadyOps.delete(k);
                if (preOp?.op === 'set' && (keyVersionMap.get(k) || 0) === preOp.ver) {
                    persistDirectNoIdbFallback(k, preOp.valStr, preOp.ts, false);
                } else if (preOp?.op === 'del' && (keyVersionMap.get(k) || 0) === preOp.ver) {
                    try { physRem(k); } catch (e) {}
                }
            });
            hydratingOffloadedKeys.clear();
            isDbReady = true;
            return false;
        }

        const orderedKeys = [
            'elec_deleted_labeled_places_map',
            ...Array.from(MANAGED_KEYS).filter((k) => k !== 'elec_deleted_labeled_places_map')
        ];
        const resMap = new Map();
        await Promise.all(orderedKeys.map(async (k) => {
            resMap.set(k, await idbGetEnvelopeDetailed(k));
        }));

        if (bootEpoch !== clearEpoch) return false;

        const clearFloorTs = Number(safeSessionGet(LAST_CLEAR_SESSION_KEY) || 0) || 0;
        const updatedKeys = new Set();

        orderedKeys.forEach((key) => {
            const readRes = resMap.get(key) || { status: 'error', env: null };
            const env = readRes.env;
            const bootPhys = bootPhysicalState.get(key);
            const rawBootMetaTs = Number(physTsMap[key]) || 0;
            const latestPreOp = pendingPreReadyOps.get(key);
            const curVer = keyVersionMap.get(key) || 0;

            pendingPreReadyOps.delete(key);
            hydratedKeys.add(key);

            if ((latestPreOp && curVer !== latestPreOp.ver) || (!latestPreOp && curVer > 0)) {
                hydratingOffloadedKeys.delete(key);
                return;
            }

            if (latestPreOp?.op === 'del') {
                hydratingOffloadedKeys.delete(key);
                enqueueKeyDelete(key, latestPreOp.ver, latestPreOp.ts);
                return;
            }

            const deletedBeforeBoot = rawBootMetaTs < 0 && (!env?.ts || env.ts <= Math.abs(rawBootMetaTs));
            const clearedBeforeBoot = bootPhys === null && !rawBootMetaTs && clearFloorTs > 0 && (!env?.ts || env.ts <= clearFloorTs);
            if (!latestPreOp && (deletedBeforeBoot || clearedBeforeBoot)) {
                hydratingOffloadedKeys.delete(key);
                if (env) enqueueKeyDelete(key, bumpKeyVersion(key), Math.abs(rawBootMetaTs) || clearFloorTs);
                return;
            }

            if (isOffloadMarker(bootPhys) || bootPhys === null) {
                if (readRes.status === 'ok' && env && env.val.length > 0) {
                    hydratingOffloadedKeys.delete(key);
                    let merged = latestPreOp?.op === 'set' ? mergeOffloadedJson(key, env.val, latestPreOp.valStr) : env.val;
                    if (key === 'elec_labeled_places_list') {
                        merged = filterDeletedPinsJson(merged, ramCache.get('elec_deleted_labeled_places_map'));
                    } else if (key === 'elecReportsComplete_all' || key === 'fault_reports_all') {
                        merged = filterDeletedJobsJson(merged, key === 'fault_reports_all');
                    }

                    const effTs = latestPreOp?.ts || Math.max(Math.abs(rawBootMetaTs), env.ts || 0) || nextWriteTs();
                    const ver = bumpKeyVersion(key);
                    ramCache.set(key, merged);
                    ramTsMap.set(key, effTs);

                    const wantOffload = shouldOffloadKey(key, merged);
                    const diskMatches = wantOffload ? isOffloadMarker(bootPhys) : (bootPhys === merged);
                    const needSyncDisk = (merged !== env.val) || !diskMatches;

                    if (needSyncDisk) {
                        persistManagedKeyPhysical(key, merged, effTs, ver, Boolean(latestPreOp));
                    } else if (effTs > getDiskAbsTs(key)) {
                        savePhysTs(key, effTs);
                    }
                    updatedKeys.add(key);
                } else if (latestPreOp?.op === 'set') {
                    hydratingOffloadedKeys.delete(key);
                    persistManagedKeyPhysical(key, latestPreOp.valStr, latestPreOp.ts, latestPreOp.ver, true);
                } else if (readRes.status === 'error' && (isOffloadMarker(bootPhys) || rawBootMetaTs > 0)) {
                    // ดิสก์ตอบสนองช้าชั่วคราว: ห้ามเขียน '[]' ทับ OFFLOAD_MARKER และตั้งคิวดึงซ้ำเบื้องหลังอัตโนมัติ
                    scheduleLateHydrateRetry(key, 1);
                } else {
                    hydratingOffloadedKeys.delete(key);
                    if (isOffloadMarker(bootPhys) && readRes.status === 'missing') {
                        const fallbackEmpty = getEmptyFallback(key);
                        const emptyTs = nextWriteTs();
                        ramCache.set(key, fallbackEmpty);
                        ramTsMap.set(key, emptyTs);
                        try { physSet(key, fallbackEmpty); savePhysTs(key, emptyTs); } catch (e) {}
                    }
                }
            } else if (typeof bootPhys === 'string') {
                hydratingOffloadedKeys.delete(key);
                const physTs = Math.max(0, rawBootMetaTs);
                let finalVal = latestPreOp?.op === 'set'
                    ? latestPreOp.valStr
                    : ((readRes.status === 'ok' && env && env.ts > physTs && env.val && env.val !== bootPhys) ? env.val : bootPhys);

                if (key === 'elec_labeled_places_list') {
                    finalVal = filterDeletedPinsJson(finalVal, ramCache.get('elec_deleted_labeled_places_map'));
                } else if (key === 'elecReportsComplete_all' || key === 'fault_reports_all') {
                    finalVal = filterDeletedJobsJson(finalVal, key === 'fault_reports_all');
                }

                const effTs = latestPreOp?.ts || Math.max(physTs, env?.ts || 0) || nextWriteTs();
                const ver = bumpKeyVersion(key);
                ramCache.set(key, finalVal);
                ramTsMap.set(key, effTs);
                if (finalVal !== bootPhys) updatedKeys.add(key);

                if (readRes.status !== 'error' && (!env || env.val !== finalVal || finalVal !== bootPhys || shouldOffloadKey(key, finalVal))) {
                    persistManagedKeyPhysical(key, finalVal, effTs, ver, Boolean(latestPreOp));
                }
            } else {
                hydratingOffloadedKeys.delete(key);
            }
        });

        // ย้ายข้อมูล CA จากคีย์รุ่นเก่าเข้า overdue_ca_list เพียงครั้งเดียวเฉพาะเมื่อยังไม่เคยตั้งค่าคีย์หลักมาก่อน
        const alreadyMigratedCa = physGet(LEGACY_CA_MIGRATED_KEY) === '1';
        const mainCaRead = resMap.get('overdue_ca_list');
        const hadMainCaEver = bootPhysicalState.get('overdue_ca_list') !== null || Boolean(mainCaRead?.env) || mainCaRead?.status === 'error' || isKeyMarkedDeletedInMeta('overdue_ca_list');
        const legacyCa = ramCache.get('elec_ca_overdue_list');
        if (!alreadyMigratedCa && !hadMainCaEver && legacyCa && legacyCa !== '[]') {
            const ts = nextWriteTs(), ver = bumpKeyVersion('overdue_ca_list');
            ramCache.set('overdue_ca_list', legacyCa);
            ramTsMap.set('overdue_ca_list', ts);
            persistManagedKeyPhysical('overdue_ca_list', legacyCa, ts, ver, false);
            try { physSet(LEGACY_CA_MIGRATED_KEY, '1'); } catch (e) {}
            const legVer = bumpKeyVersion('elec_ca_overdue_list');
            ramCache.delete('elec_ca_overdue_list');
            ramTsMap.set('elec_ca_overdue_list', -ts);
            savePhysTs('elec_ca_overdue_list', -ts);
            try { physRem('elec_ca_overdue_list'); } catch (e) {}
            enqueueKeyDelete('elec_ca_overdue_list', legVer, ts);
            updatedKeys.add('overdue_ca_list');
        } else if (hadMainCaEver && !alreadyMigratedCa && mainCaRead?.status !== 'error') {
            try { physSet(LEGACY_CA_MIGRATED_KEY, '1'); } catch (e) {}
        }

        if (lateRetryPendingKeys.size === 0) {
            hydratingOffloadedKeys.clear();
        }
        isDbReady = true;

        if (updatedKeys.size > 0) triggerAppRefreshForKeys(Array.from(updatedKeys), true);
        if (physGet(PENDING_PUSH_KEY) === 'true' && hydratingOffloadedKeys.size === 0) {
            setTimeout(() => window.pushAllJobsToCloud?.(true), 300);
        }
        return true;
    }

    function hydrateAllManagedKeysSafe() {
        let guardTimer = null;
        let safetyCapTimer = null;

        const corePromise = hydrateAllManagedKeysCore()
            .catch(() => false)
            .finally(() => {
                if (guardTimer) clearTimeout(guardTimer);
                MANAGED_KEYS.forEach((k) => hydratedKeys.add(k));
                if (lateRetryPendingKeys.size === 0) {
                    if (safetyCapTimer) clearTimeout(safetyCapTimer);
                    hydratingOffloadedKeys.clear();
                }
                isDbReady = true;
            });

        const timeoutGuard = new Promise((resolve) => {
            guardTimer = setTimeout(() => {
                isDbReady = true;
                resolve(false);
            }, IDB_HYDRATE_TIMEOUT_MS);
        });

        safetyCapTimer = setTimeout(() => {
            MANAGED_KEYS.forEach((k) => hydratedKeys.add(k));
            lateRetryPendingKeys.clear();
            hydratingOffloadedKeys.clear();
            isDbReady = true;
        }, IDB_HARD_SAFETY_CAP_MS);

        return Promise.race([corePromise, timeoutGuard]);
    }

    const readyPromise = hydrateAllManagedKeysSafe();

    // ========================================================================
    // 7. เกราะกั้น Cloud Fetch เฉพาะจุด (ไม่หน่วงแผ่นแผนที่/CDN) & ผูก PeaCore ครบขาอ่าน-เขียน
    // ========================================================================
    function shouldDelayFetchUntilHydrated(input, init) {
        if (isDbReady && hydratingOffloadedKeys.size === 0) return false;
        const method = String(init?.method || (typeof input === 'object' && input?.method) || 'GET').toUpperCase();
        if (method !== 'GET' && method !== 'HEAD') return true;
        const urlStr = typeof input === 'string' ? input : String(input?.url || input || '');
        if (!urlStr) return false;
        if (/script\.google\.com|googleusercontent\.com|\.workers\.dev|[?&]action=/i.test(urlStr)) return true;
        const cfgApi = physGet('elec_cloud_user_api_url') || physGet('elec_cloud_api_url') || '';
        if (cfgApi && urlStr.startsWith(cfgApi.split('?')[0])) return true;
        return false;
    }

    function ensureFetchBootGuarded() {
        if (typeof window.fetch !== 'function' || window.fetch.__peaIdbTopGuard === true) return;
        const prevFetch = window.fetch;
        const bootSafeFetch = function (input, init) {
            if (shouldDelayFetchUntilHydrated(input, init)) {
                const args = arguments;
                return readyPromise.then(() => prevFetch.apply(window, args));
            }
            return prevFetch.apply(window, arguments);
        };
        bootSafeFetch.__peaIdbTopGuard = true;
        window.fetch = bootSafeFetch;
    }
    ensureFetchBootGuarded();

    function attachPostCoreGuards() {
        ensureFetchBootGuarded();

        if (window.PeaCore) {
            if (typeof window.PeaCore.rawStorageGet === 'function' && !window.PeaCore.rawStorageGet.__peaIdbGuarded) {
                const origRawGet = window.PeaCore.rawStorageGet;
                const safeRawGet = function (key) {
                    if (isManagedKey(key)) {
                        if (ramCache.has(key)) return ramCache.get(key);
                        if (isKeyMarkedDeletedInMeta(key)) return null;
                    }
                    const v = origRawGet.call(window.PeaCore, key);
                    return isOffloadMarker(v) ? (getEmptyFallback(key) ?? null) : v;
                };
                safeRawGet.__peaIdbGuarded = true;
                window.PeaCore.rawStorageGet = safeRawGet;
            }

            if (typeof window.PeaCore.rawStorageSet === 'function' && !window.PeaCore.rawStorageSet.__peaIdbGuarded) {
                const origRawSet = window.PeaCore.rawStorageSet;
                const safeRawSet = function (key, val) {
                    if (isManagedKey(key)) {
                        isBypassingSandboxWrite = true;
                        try {
                            idbSetItemFn.call(window.localStorage, key, val);
                        } finally {
                            isBypassingSandboxWrite = false;
                        }
                        return;
                    }
                    const sVal = String(val ?? '');
                    try {
                        origRawSet.call(window.PeaCore, key, sVal);
                    } catch (e) {
                        emergencyOffloadHeavyManagedKeys(key, sVal.length + 8192);
                        origRawSet.call(window.PeaCore, key, sVal);
                    }
                };
                safeRawSet.__peaIdbGuarded = true;
                window.PeaCore.rawStorageSet = safeRawSet;
            }
        }

        if (typeof window.pushAllJobsToCloud === 'function' && !window.pushAllJobsToCloud.__idbGuarded) {
            const origPush = window.pushAllJobsToCloud;
            const guardedPush = async function () {
                if (!isDbReady || hydratingOffloadedKeys.size > 0) await readyPromise;
                return origPush.apply(this, arguments);
            };
            guardedPush.__idbGuarded = true;
            window.pushAllJobsToCloud = guardedPush;
        }
    }

    attachPostCoreGuards();
    setTimeout(attachPostCoreGuards, 0);
    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', attachPostCoreGuards);
    else attachPostCoreGuards();
    window.addEventListener('load', attachPostCoreGuards);

    window.addEventListener('pagehide', emergencyFlushOnPageHide);
    window.addEventListener('pageshow', (ev) => {
        if (ev && ev.persisted) resyncStaleKeysFromDiskAndIdb();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') resyncStaleKeysFromDiskAndIdb();
    });

    // ========================================================================
    // คิวพักรูปถ่ายหน้างานแบบออฟไลน์ใน IndexedDB โดยตรง (ไม่กินโควตา localStorage 5MB)
    // ========================================================================
    const OFFLINE_PHOTO_QUEUE_IDB_KEY = '__pea_offline_photo_queue_v1__';
    const MAX_OFFLINE_QUEUED_PHOTOS = 40;
    let offlinePhotoMemFallback = [];
    let offlinePhotoQueueChain = Promise.resolve();

    async function readOfflinePhotoQueueInternal() {
        const res = await idbGetEnvelopeDetailed(OFFLINE_PHOTO_QUEUE_IDB_KEY);
        if (res.status === 'ok' && res.env && typeof res.env.val === 'string') {
            try {
                const parsed = JSON.parse(res.env.val);
                if (Array.isArray(parsed)) {
                    offlinePhotoMemFallback = parsed;
                    return parsed;
                }
            } catch (e) {}
        }
        return Array.isArray(offlinePhotoMemFallback) ? [...offlinePhotoMemFallback] : [];
    }

    async function writeOfflinePhotoQueueInternal(items) {
        const cleanList = Array.isArray(items) ? items.slice(-MAX_OFFLINE_QUEUED_PHOTOS) : [];
        offlinePhotoMemFallback = cleanList;
        await idbPutEnvelope(OFFLINE_PHOTO_QUEUE_IDB_KEY, JSON.stringify(cleanList), Date.now());
        return cleanList;
    }

    function enqueueOfflinePhotos(entries) {
        const incoming = (Array.isArray(entries) ? entries : [entries])
            .filter((it) => it && typeof it === 'object' && (it.rawBase64 || it.dataUrl) && it.jobKey)
            .map((it) => ({
                ...it,
                rawBase64: String(it.rawBase64 || it.dataUrl || ''),
                queueId: String(it.queueId || it.id || ('oph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)))
            }));
        if (!incoming.length) return Promise.resolve([]);
        const op = offlinePhotoQueueChain.then(async () => {
            const cur = await readOfflinePhotoQueueInternal();
            const existingIds = new Set(cur.map((x) => x && (x.queueId || x.id)).filter(Boolean));
            for (const item of incoming) {
                const qid = item.queueId;
                if (!existingIds.has(qid)) {
                    existingIds.add(qid);
                    cur.push({ ...item, queueId: qid, createdAt: Number(item.createdAt || Date.now()) });
                }
            }
            return writeOfflinePhotoQueueInternal(cur);
        });
        offlinePhotoQueueChain = op.catch(() => {});
        return op;
    }

    function getOfflinePhotoQueue() {
        return offlinePhotoQueueChain.then(() => readOfflinePhotoQueueInternal());
    }

    function removeOfflinePhotosByIds(queueIds) {
        const rmSet = new Set((Array.isArray(queueIds) ? queueIds : [queueIds]).map((x) => String(x || '')).filter(Boolean));
        if (!rmSet.size) return getOfflinePhotoQueue();
        const op = offlinePhotoQueueChain.then(async () => {
            const cur = await readOfflinePhotoQueueInternal();
            const next = cur.filter((x) => x && !rmSet.has(String(x.queueId || x.id || '')));
            return writeOfflinePhotoQueueInternal(next);
        });
        offlinePhotoQueueChain = op.catch(() => {});
        return op;
    }

    window.PeaIdbStore = {
        ready: readyPromise,
        isHydrating: () => !isDbReady || hydratingOffloadedKeys.size > 0,
        getCommittedItem: (key) => {
            if (isManagedKey(key)) {
                if (ramCache.has(key)) return ramCache.get(key);
                if (isKeyMarkedDeletedInMeta(key)) return null;
            }
            const v = physGet(key);
            return isOffloadMarker(v) ? (getEmptyFallback(key) ?? null) : v;
        },
        resyncNow: resyncStaleKeysFromDiskAndIdb,
        enqueueOfflinePhotos,
        getOfflinePhotoQueue,
        removeOfflinePhotosByIds,
        getStats() {
            const report = {};
            MANAGED_KEYS.forEach((k) => {
                const ram = ramCache.get(k) || '';
                const phys = physGet(k);
                const modeLabel = isKeyMarkedDeletedInMeta(k)
                    ? 'Deleted (Tombstone)'
                    : (isOffloadMarker(phys)
                        ? 'IndexedDB (Offloaded)'
                        : (idbUnavailable ? 'LocalStorage Only (IDB Unavailable)' : 'Mirrored (IDB + LocalStorage)'));
                report[k] = {
                    sizeKB: Number((ram.length / 1024).toFixed(1)),
                    mode: modeLabel,
                    ramTs: getRamAbsTs(k),
                    lastUpdatedTs: Math.max(getDiskAbsTs(k), getRamAbsTs(k))
                };
            });
            return report;
        }
    };
})();
// ==================== จบไฟล์ pea-idb-store.js (v2.5.0) ====================
