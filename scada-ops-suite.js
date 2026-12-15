// ============================================================================
// PEA SMART GRID — FIELD OPERATIONS & ENGINEERING SUITE (scada-ops-suite.js)
// 1) ตัวสแกนเช็กเฟสสายแยกผิดปกติ (Phase Continuity Checker) + Auto-Fix
// 2) พิกัดฟิวส์ประจำจุด DF / หม้อแปลง & ตรวจประสานสัมพันธ์ฟิวส์ (Fuse Coordination)
// 3) โหมดปักหมุดจุดเสี่ยงลาดตระเวนสาย / กล้องความร้อน ➔ รวบสร้างแผนดับไฟปฏิทิน PM
// 4) ซ้อนภาพเรดาร์กลุ่มเมฆฝนสดทับแนวสาย 22kV (Live Weather Radar Layer)
// 5) สมุดส่งมอบกะดิจิทัล & เตือนผังจ่ายไฟไม่ปกติ (Shift Handover & Abnormal N.O. Alert)
// ============================================================================
(function () {
    'use strict';

    const STORAGE_KEY_PATROL = 'elec_scada_line_patrol_v1';
    const STORAGE_KEY_HANDOVER = 'elec_scada_shift_handover_v1';
    const STORAGE_KEY_RADAR_PREFS = 'elec_scada_weather_radar_prefs_v1';
    const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
    const SHARD_PREFIX_PATROL = '__LINE_PATROL_V1__';
    const SHARD_PREFIX_HANDOVER = '__SHIFT_HANDOVER_V1__';
    const RAINVIEWER_API_URL = 'https://api.rainviewer.com/public/weather-maps.json';

    const state = {
        auditTab: 'phase', // 'phase' | 'fuse'
        auditSearch: '',
        auditOnlyIssues: false,
        patrolFilterUrgency: 'all',
        patrolFilterStatus: 'open', // 'open' | 'scheduled' | 'all'
        patrolSelectedIds: new Set(),
        patrolLayerVisible: true,
        patrolLayerGroup: null,
        patrolPickActive: false,
        patrolPickHandler: null,
        patrolPendingPhotoDataUrl: '',
        patrolEditingId: '',
        radarActive: false,
        radarOpacity: 0.62,
        radarFrames: [],
        radarHost: 'https://tilecache.rainviewer.com',
        radarFrameIdx: 0,
        radarTileLayer: null,
        radarPlayTimer: null,
        radarLoading: false,
        radarErrorMsg: '',
        radarLastFetchedMs: 0,
        badgeRefreshTimer: null,
        pendingRefreshOnVisible: false
    };

    function isOpsFrameHiddenInParent() {
        try {
            const fe = window.frameElement;
            if (!fe) return false;
            if (fe.closest?.('.hidden')) return true;
            const r = fe.getBoundingClientRect?.();
            return Boolean(r && (r.width === 0 || r.height === 0));
        } catch (e) {
            return false;
        }
    }

    // ------------------------------------------------------------------------
    // Helpers: Safe Escaping, Formatting, User/Branch & Cloud Shard Sync
    // ------------------------------------------------------------------------
    function escHtml(v) {
        return String(v ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escJsAttr(v) {
        return escHtml(
            String(v ?? '')
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/\r/g, '\\r')
                .replace(/\n/g, '\\n')
        );
    }

    function getCore() {
        return window.PeaGridOpsCore || null;
    }

    function getScadaHooks() {
        return window.__peaScadaHooks || window.__peascadaTestHooks || null;
    }

    function getLeafletMap() {
        const hooks = getScadaHooks();
        const st = hooks?.getInternalState?.();
        return st?.leafletMap || null;
    }

    function showToastSafe(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
    }

    function confirmSafe(msg, onYes, title) {
        if (typeof window.showCustomConfirm === 'function') {
            window.showCustomConfirm(msg, onYes, title || 'ยืนยันรายการ');
            return;
        }
        if (typeof onYes === 'function') onYes();
    }

    function isViewerReadOnly() {
        const loggedIn = localStorage.getItem('elec_app_logged_in') === 'true';
        if (!loggedIn) return true;
        if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return true;
        const role = String(localStorage.getItem('elec_app_current_role') || '').toLowerCase();
        return role === 'viewer' || role === 'readonly';
    }

    function canEditScadaSafe() {
        if (isViewerReadOnly()) return false;
        const hooks = getScadaHooks();
        const st = hooks?.getInternalState?.();
        if (st?.simState?.active || window.PeaCore?.simSandbox?.active) return false;
        return true;
    }

    function getCurrentUserDisplay() {
        const raw = String(localStorage.getItem('elec_app_current_user') || 'เจ้าหน้าที่เวร').trim() || 'เจ้าหน้าที่เวร';
        if (typeof window.formatTechDisplayName === 'function') return window.formatTechDisplayName(raw);
        return raw;
    }

    function getActiveBranchGroup() {
        let raw = '';
        if (typeof window.getCurrentUserGroup === 'function') raw = window.getCurrentUserGroup() || '';
        if (!raw) raw = localStorage.getItem('elec_app_current_group') || '';
        if (typeof window.normalizePeaGroupName === 'function') {
            raw = window.normalizePeaGroupName(raw) || raw;
        }
        const clean = String(raw || '').trim();
        if (!clean || clean.toLowerCase() === 'admin' || clean === '__ADMIN_ALL__' || clean.toUpperCase() === 'ALL') {
            return '';
        }
        return clean;
    }

    function getWriteBranchGroup() {
        return getActiveBranchGroup() || 'กฟส.บึง';
    }

    function getTomorrowLocalIso() {
        const bkk = new Date(Date.now() + 7 * 3600 * 1000 + 24 * 3600 * 1000);
        return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
    }

    function formatBkkStamp(isoOrMs) {
        const d = isoOrMs ? new Date(isoOrMs) : new Date();
        if (isNaN(d.getTime())) return '-';
        try {
            return d.toLocaleString('th-TH', {
                timeZone: 'Asia/Bangkok',
                day: '2-digit',
                month: '2-digit',
                year: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }) + ' น.';
        } catch (e) {
            const b = new Date(d.getTime() + 7 * 3600 * 1000);
            return `${String(b.getUTCDate()).padStart(2, '0')}/${String(b.getUTCMonth() + 1).padStart(2, '0')} ${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')} น.`;
        }
    }

    function formatRadarEpochTh(sec) {
        if (!sec) return '--:--';
        const d = new Date(Number(sec) * 1000);
        try {
            return d.toLocaleTimeString('th-TH', {
                timeZone: 'Asia/Bangkok',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }) + ' น.';
        } catch (e) {
            const b = new Date(d.getTime() + 7 * 3600 * 1000);
            return `${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')} น.`;
        }
    }

    function getAllStoredPinsRaw() {
        const hooks = getScadaHooks();
        const st = hooks?.getInternalState?.();
        if (Array.isArray(st?.labeledPlaces) && st.labeledPlaces.length > 0) {
            return st.labeledPlaces;
        }
        try {
            const raw = (typeof window.PeaCore?.rawStorageGet === 'function'
                ? window.PeaCore.rawStorageGet('elec_labeled_places_list')
                : localStorage.getItem('elec_labeled_places_list')) || '[]';
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        } catch (e) {}
        return [];
    }

    function getScopedScadaPins() {
        const list = getAllStoredPinsRaw();
        const grp = getActiveBranchGroup();
        if (!grp) return list.filter(Boolean);
        return list.filter((p) => p && (!p.ownerGroup || String(p.ownerGroup).trim() === grp));
    }

    function getActiveFeederFilter() {
        const hooks = getScadaHooks();
        const st = hooks?.getInternalState?.();
        return String(st?.scadaSettings?.feederFilter || 'ALL').trim().toUpperCase();
    }

    function bumpPinUpdatedIso(pin) {
        const nowMs = Date.now();
        const prevMs = Date.parse(pin?.updatedAt || '') || 0;
        return new Date(Math.max(nowMs, prevMs + 10)).toISOString();
    }

    function getOpsCloudAuthFields() {
        const authUser = String(
            localStorage.getItem('elec_app_current_user') ||
            localStorage.getItem('elec_tech_name') ||
            ''
        ).trim();
        const tokenVal = String(
            localStorage.getItem('elec_app_session_token') ||
            localStorage.getItem('elec_app_auth_token') ||
            localStorage.getItem('elec_tech_session_token') ||
            ''
        ).trim();
        return { authUser, authToken: tokenVal, sessionToken: tokenVal };
    }

    function mergeByIdAndUpdatedAt(listA, listB) {
        const map = new Map();
        const ingest = (arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((it) => {
                if (!it || !it.id) return;
                const prev = map.get(it.id);
                if (!prev) {
                    map.set(it.id, it);
                } else {
                    const tPrev = Date.parse(prev.updatedAt || prev.createdAt || '') || 0;
                    const tNext = Date.parse(it.updatedAt || it.createdAt || '') || 0;
                    const nextDeleted = Boolean(it.deleted || it._deleted);
                    const prevDeleted = Boolean(prev.deleted || prev._deleted);
                    if (tNext > tPrev || (tNext === tPrev && (nextDeleted || !prevDeleted))) {
                        const merged = !nextDeleted
                            ? {
                                ...it,
                                photoDataUrl: it.photoDataUrl || prev.photoDataUrl || '',
                                photoDriveUrl: it.photoDriveUrl || prev.photoDriveUrl || '',
                                photoFileId: it.photoFileId || prev.photoFileId || ''
                            }
                            : it;
                        map.set(it.id, merged);
                    } else if (!prevDeleted) {
                        map.set(it.id, {
                            ...prev,
                            photoDataUrl: prev.photoDataUrl || it.photoDataUrl || '',
                            photoDriveUrl: prev.photoDriveUrl || it.photoDriveUrl || '',
                            photoFileId: prev.photoFileId || it.photoFileId || ''
                        });
                    }
                }
            });
        };
        ingest(listA);
        ingest(listB);
        return Array.from(map.values());
    }

    function readShardedRecords(localStorageKey, shardPrefix) {
        let localArr = [];
        try {
            const parsed = JSON.parse(localStorage.getItem(localStorageKey) || '[]');
            if (Array.isArray(parsed)) localArr = parsed;
        } catch (e) {}

        let cloudArr = [];
        try {
            const locMap = JSON.parse(localStorage.getItem(TECH_LOC_MAP_KEY) || '{}');
            if (locMap && typeof locMap === 'object') {
                Object.keys(locMap).forEach((k) => {
                    if (!k.startsWith(shardPrefix)) return;
                    const entry = locMap[k];
                    const jsonStr = entry?.recordsJson || entry?.payloadJson || '';
                    if (typeof jsonStr === 'string' && jsonStr.trim()) {
                        const arr = JSON.parse(jsonStr);
                        if (Array.isArray(arr)) cloudArr = cloudArr.concat(arr);
                    }
                });
            }
        } catch (e) {}

        return mergeByIdAndUpdatedAt(localArr, cloudArr);
    }

    function resolveBranchCloudUrl(branchGrp) {
        try {
            if (typeof window.getApiUrlForGroup === 'function') {
                const u = window.getApiUrlForGroup(branchGrp);
                if (u) return u;
            }
            if (typeof window.getActiveCloudApiUrl === 'function') {
                const u = window.getActiveCloudApiUrl(false);
                if (u) return u;
            }
        } catch (e) {}
        return localStorage.getItem('elec_cloud_sheet_api_url') || '';
    }

    async function uploadOpsPhotoToDriveIfOnline(dataUrl, branchGrp, jobLabel) {
        if (isViewerReadOnly() || window.PeaCore?.simSandbox?.active || navigator.onLine === false) return null;
        const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!m) return null;
        const auth = getOpsCloudAuthFields();
        if (!auth.authUser || !auth.authToken) return null;
        const safeGrp = String(branchGrp || getWriteBranchGroup()).trim() || 'กฟส.บึง';
        let apiUrl = String(resolveBranchCloudUrl(safeGrp) || '').split('?')[0].trim();
        if (!apiUrl || !apiUrl.includes('script.google.com')) return null;

        const bodyStr = JSON.stringify({
            ...auth,
            action: 'uploadJobPhoto',
            group: safeGrp,
            jobLabel: String(jobLabel || 'ลาดตระเวนสาย').slice(0, 80),
            mimeType: m[1],
            base64Data: m[2]
        });

        for (let hop = 0; hop < 2; hop++) {
            try {
                window.PeaCore?.unlockCloudWrite?.(15000);
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
                const res = await fetch(`${apiUrl}?group=${encodeURIComponent(safeGrp)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr,
                    signal: ctrl ? ctrl.signal : undefined
                });
                if (timer) clearTimeout(timer);
                const json = await res.json().catch(() => null);
                if (json?.wrongNode === true && json?.targetApiUrl && hop === 0) {
                    const redir = String(json.targetApiUrl).split('?')[0].trim();
                    if (redir.includes('script.google.com')) {
                        apiUrl = redir;
                        continue;
                    }
                }
                const driveUrl = String(json?.thumbUrl || json?.viewUrl || json?.directUrl || '').trim();
                if (json?.status === 'ok' && /^https?:\/\//i.test(driveUrl)) {
                    return { driveUrl, fileId: String(json.fileId || '').trim() };
                }
                break;
            } catch (e) {
                break;
            }
        }
        return null;
    }

    const PENDING_OPS_SHARDS_KEY = 'elec_ops_pending_shards_v1';
    let isFlushingPendingOpsShards = false;

    function readPendingOpsShardsMap() {
        try {
            const parsed = JSON.parse(localStorage.getItem(PENDING_OPS_SHARDS_KEY) || '{}');
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function markPendingOpsShard(shardKey, meta) {
        if (!shardKey) return;
        try {
            const map = readPendingOpsShardsMap();
            map[shardKey] = {
                shardKey,
                safeGrp: String(meta?.safeGrp || 'กฟส.บึง').trim() || 'กฟส.บึง',
                localStorageKey: String(meta?.localStorageKey || ''),
                shardPrefix: String(meta?.shardPrefix || ''),
                updatedAt: String(meta?.updatedAt || new Date().toISOString())
            };
            localStorage.setItem(PENDING_OPS_SHARDS_KEY, JSON.stringify(map));
        } catch (e) {}
    }

    function clearPendingOpsShard(shardKey) {
        if (!shardKey) return;
        try {
            const map = readPendingOpsShardsMap();
            if (Object.prototype.hasOwnProperty.call(map, shardKey)) {
                delete map[shardKey];
                if (Object.keys(map).length > 0) {
                    localStorage.setItem(PENDING_OPS_SHARDS_KEY, JSON.stringify(map));
                } else {
                    localStorage.removeItem(PENDING_OPS_SHARDS_KEY);
                }
            }
            if (Object.keys(map).length === 0 && !document.getElementById('techMainApp')) {
                localStorage.removeItem('elec_tech_has_pending_push');
            }
        } catch (e) {}
    }

    // ล้างค่าค้าง elec_tech_has_pending_push บนหน้า index.html ที่อาจติดค้างจากรุ่นก่อนเมื่อไม่มีคิว Ops ค้างอยู่
    try {
        if (!document.getElementById('techMainApp') && Object.keys(readPendingOpsShardsMap()).length === 0) {
            localStorage.removeItem('elec_tech_has_pending_push');
        }
    } catch (e) {}

    async function pushSingleOpsShardToCloud(safeGrp, shardKey, shardPayload) {
        if (isViewerReadOnly() || window.PeaCore?.simSandbox?.active || navigator.onLine === false) return false;
        let apiUrl = String(resolveBranchCloudUrl(safeGrp) || '').split('?')[0].trim();
        if (!apiUrl) return false;

        const nowIso = String(shardPayload?.updatedAt || new Date().toISOString());
        const authFields = getOpsCloudAuthFields();
        const bodyStr = JSON.stringify({
            ...authFields,
            action: 'patchDelta',
            group: safeGrp,
            _pmDirectShardSync: true,
            forceSheetWrite: true,
            upsertedJobs: [],
            removedJobKeys: [],
            techLocDelta: {
                id: 'TECH_LOC_REGISTRY',
                jobType: 'tech_loc',
                dateTimeSaved: 'TECH_LOC_REGISTRY',
                techLocations: { [shardKey]: shardPayload },
                _keepBackups: true,
                _keepPins: true,
                _keepDelPins: true,
                _keepAuditLogs: true,
                updatedAt: nowIso
            }
        });

        for (let hop = 0; hop < 2; hop++) {
            try {
                window.PeaCore?.unlockCloudWrite?.(15000);
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
                const targetEndpoint = apiUrl.includes('?')
                    ? `${apiUrl}&group=${encodeURIComponent(safeGrp)}`
                    : `${apiUrl}?group=${encodeURIComponent(safeGrp)}`;
                const res = await fetch(targetEndpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr,
                    signal: ctrl ? ctrl.signal : undefined
                });
                if (timer) clearTimeout(timer);
                const json = await res.json().catch(() => null);
                if (json?.wrongNode === true && json?.targetApiUrl && hop === 0) {
                    const redir = String(json.targetApiUrl).split('?')[0].trim();
                    if (redir) {
                        apiUrl = redir;
                        continue;
                    }
                }
                if (
                    res.ok &&
                    json &&
                    typeof json === 'object' &&
                    json.status !== 'error' &&
                    json.ok !== false &&
                    json.busy !== true &&
                    json.unauthorized !== true &&
                    json.wrongNode !== true &&
                    json.skippedBusyRam !== true &&
                    json.skippedQuota !== true &&
                    json.patched !== false
                ) {
                    return true;
                }
                break;
            } catch (e) {
                break;
            }
        }
        return false;
    }

    async function flushPendingOpsShards() {
        if (isFlushingPendingOpsShards || isViewerReadOnly() || window.PeaCore?.simSandbox?.active || navigator.onLine === false) {
            return;
        }
        const pendingMap = readPendingOpsShardsMap();
        const keys = Object.keys(pendingMap);
        if (keys.length === 0) return;

        isFlushingPendingOpsShards = true;
        try {
            let locMap = {};
            try {
                locMap = JSON.parse(localStorage.getItem(TECH_LOC_MAP_KEY) || '{}') || {};
            } catch (e) {
                locMap = {};
            }

            for (const shardKey of keys) {
                if (navigator.onLine === false) break;
                const meta = pendingMap[shardKey];
                if (!meta) continue;
                const safeGrp = String(meta.safeGrp || 'กฟส.บึง').trim() || 'กฟส.บึง';
                let shardPayload = locMap[shardKey];
                if (!shardPayload && meta.localStorageKey) {
                    try {
                        const rawArr = JSON.parse(localStorage.getItem(meta.localStorageKey) || '[]');
                        const subset = (Array.isArray(rawArr) ? rawArr : [])
                            .filter((r) => r && (!r.ownerGroup || r.ownerGroup === safeGrp))
                            .slice(-120)
                            .map((r) => {
                                if (!r || typeof r !== 'object' || !r.photoDataUrl) return r;
                                const compact = { ...r, hasPhoto: true };
                                delete compact.photoDataUrl;
                                return compact;
                            });
                        const rebuiltIso = String(meta.updatedAt || new Date().toISOString());
                        shardPayload = {
                            name: shardKey,
                            username: '',
                            group: safeGrp,
                            isSystemRegistry: true,
                            isSystemShard: true,
                            isOnline: false,
                            gpsDisabled: true,
                            lat: null,
                            lon: null,
                            lastSeenAt: rebuiltIso,
                            updatedAt: rebuiltIso,
                            recordsJson: JSON.stringify(subset)
                        };
                    } catch (e) {}
                }
                if (!shardPayload) {
                    clearPendingOpsShard(shardKey);
                    continue;
                }
                const ok = await pushSingleOpsShardToCloud(safeGrp, shardKey, shardPayload);
                if (ok) {
                    clearPendingOpsShard(shardKey);
                }
            }
        } finally {
            isFlushingPendingOpsShards = false;
        }
    }

    async function writeAndSyncShardedRecords(localStorageKey, shardPrefix, allRecords, targetBranchGroup) {
        const trimmed = Array.isArray(allRecords) ? allRecords.slice(-250) : [];
        try {
            localStorage.setItem(localStorageKey, JSON.stringify(trimmed));
        } catch (e) {}

        if (isViewerReadOnly() || window.PeaCore?.simSandbox?.active) return;

        const safeGrp = String(targetBranchGroup || getWriteBranchGroup()).trim() || 'กฟส.บึง';
        // ตัดข้อมูลรูป Base64 ขนาดใหญ่ออกจาก Cloud Shard เพื่อไม่ให้เกินเพดาน 50,000 ตัวอักษรต่อเซลล์ของ Google Sheets (รูปเต็มยังคงอยู่ในเครื่อง)
        const branchSubset = trimmed
            .filter((r) => r && (!r.ownerGroup || r.ownerGroup === safeGrp))
            .slice(-120)
            .map((r) => {
                if (!r || typeof r !== 'object' || !r.photoDataUrl) return r;
                const compact = { ...r, hasPhoto: true };
                delete compact.photoDataUrl;
                return compact;
            });
        const shardKey = shardPrefix + safeGrp;
        const nowIso = new Date().toISOString();
        const shardPayload = {
            name: shardKey,
            username: '',
            group: safeGrp,
            isSystemRegistry: true,
            isSystemShard: true,
            isOnline: false,
            gpsDisabled: true,
            lat: null,
            lon: null,
            lastSeenAt: nowIso,
            updatedAt: nowIso,
            recordsJson: JSON.stringify(branchSubset)
        };

        try {
            const locMap = JSON.parse(localStorage.getItem(TECH_LOC_MAP_KEY) || '{}') || {};
            locMap[shardKey] = shardPayload;
            localStorage.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
        } catch (e) {}

        markPendingOpsShard(shardKey, {
            safeGrp,
            localStorageKey,
            shardPrefix,
            updatedAt: nowIso
        });

        const synced = await pushSingleOpsShardToCloud(safeGrp, shardKey, shardPayload);
        if (synced) {
            clearPendingOpsShard(shardKey);
        }
    }

    function getScopedPatrolDefects(includeDeleted = false) {
        const all = readShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL);
        const grp = getActiveBranchGroup();
        const urgRank = { critical: 0, medium: 1, watch: 2 };
        return all
            .filter((r) => r && (includeDeleted || (!r.deleted && !r._deleted)) && (!grp || !r.ownerGroup || r.ownerGroup === grp))
            .sort((a, b) => {
                const statusA = a.status === 'scheduled' || a.status === 'resolved' ? 1 : 0;
                const statusB = b.status === 'scheduled' || b.status === 'resolved' ? 1 : 0;
                if (statusA !== statusB) return statusA - statusB;
                const rA = urgRank[a.urgency] ?? 1;
                const rB = urgRank[b.urgency] ?? 1;
                if (rA !== rB) return rA - rB;
                return (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0);
            });
    }

    function getScopedHandoverLogs() {
        const all = readShardedRecords(STORAGE_KEY_HANDOVER, SHARD_PREFIX_HANDOVER);
        const grp = getActiveBranchGroup();
        return all
            .filter((r) => r && !r.deleted && !r._deleted && (!grp || !r.ownerGroup || r.ownerGroup === grp))
            .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
    }

    function flyToMapLocation(lat, lon, optPinId = '') {
        const la = Number(lat), lo = Number(lon);
        // ปิดโมดอลชั่วคราวเพื่อให้เห็นตำแหน่งบนผังชัดเจน
        ['peaScadaEngAuditModal', 'peaLinePatrolModal', 'peaShiftHandoverModal'].forEach((id) => {
            document.getElementById(id)?.classList.add('hidden');
        });
        if (typeof window.switchTechMainTab === 'function') {
            window.switchTechMainTab('map');
        }
        setTimeout(() => {
            if (optPinId && typeof window.focusSinglePinOnMap === 'function') {
                window.focusSinglePinOnMap(optPinId);
                return;
            }
            const map = getLeafletMap();
            if (map && isFinite(la) && isFinite(lo)) {
                map.flyTo([la, lo], Math.max(map.getZoom(), 16), { duration: 0.55 });
            }
        }, 120);
    }

    // ------------------------------------------------------------------------
    // Styles & Toolbar / Header Button Injection (page2.html & index.html)
    // ------------------------------------------------------------------------
    function injectSuiteStyles() {
        if (document.getElementById('peaScadaOpsSuiteStyles')) return;
        const st = document.createElement('style');
        st.id = 'peaScadaOpsSuiteStyles';
        st.textContent = `
            .pea-ops-num { font-variant-numeric: tabular-nums; }
            .pea-patrol-map-pin {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 26px;
                height: 26px;
                border-radius: 8px;
                font-size: 13px;
                font-weight: 800;
                color: #ffffff;
                border: 2px solid #ffffff;
                box-shadow: 0 2px 6px rgba(15, 23, 42, 0.45);
                font-family: 'Prompt', sans-serif;
            }
            #labeledInteractiveMap.pea-patrol-pick-cursor {
                cursor: crosshair !important;
            }
            .pea-ops-modal-backdrop {
                z-index: 1470 !important;
                padding: 10px 10px 76px 10px !important;
            }
            .pea-ops-modal-card {
                max-height: calc(100dvh - 90px) !important;
            }
            @media (min-width: 640px) {
                .pea-ops-modal-backdrop {
                    padding: 16px !important;
                }
                .pea-ops-modal-card {
                    max-height: 90dvh !important;
                }
            }
            .pea-ops-close-btn {
                min-width: 44px;
                min-height: 44px;
                border-radius: 12px;
                background: rgba(255, 255, 255, 0.18);
                border: 1px solid rgba(255, 255, 255, 0.28);
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background-color 150ms ease;
            }
            .pea-ops-close-btn:hover {
                background: rgba(255, 255, 255, 0.3);
            }
            /* Line Patrol Modal Colorful Theme */
            .pea-patrol-header {
                background: linear-gradient(135deg, #b45309 0%, #c2410c 52%, #be123c 100%);
                color: #ffffff;
                border-bottom: 1px solid rgba(124, 45, 18, 0.35);
            }
            .pea-patrol-form-pane {
                background: linear-gradient(180deg, #fffbeb 0%, #fff7ed 58%, #ffffff 100%);
            }
            .pea-patrol-list-pane {
                background: linear-gradient(180deg, #f8fafc 0%, #ffffff 48%, #eef2ff 100%);
            }
            .pea-patrol-upload-box {
                background: linear-gradient(135deg, #fffbeb 0%, #ffedd5 55%, #ffe4e6 100%);
                border: 1px solid #fcd34d;
            }
            .pea-patrol-photo-btn {
                min-height: 40px;
                background: linear-gradient(135deg, #ea580c 0%, #e11d48 100%);
                color: #ffffff;
                box-shadow: 0 2px 6px rgba(225, 29, 72, 0.25);
            }
            .pea-patrol-photo-btn:hover {
                filter: brightness(0.94);
            }
            .pea-patrol-save-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #d97706 0%, #ea580c 52%, #e11d48 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(234, 88, 12, 0.28);
            }
            .pea-patrol-save-btn:hover {
                filter: brightness(0.94);
            }
            .pea-patrol-pm-box {
                background: linear-gradient(135deg, #eef2ff 0%, #f5f3ff 55%, #e0f2fe 100%);
                border: 1px solid #c7d2fe;
            }
            .pea-patrol-pm-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
            }
            .pea-patrol-pm-btn:hover {
                filter: brightness(0.94);
            }
            /* Shift Handover Modal Colorful Theme */
            .pea-handover-header {
                background: linear-gradient(135deg, #115e59 0%, #047857 52%, #155e75 100%);
                color: #ffffff;
                border-bottom: 1px solid rgba(19, 78, 74, 0.35);
            }
            .pea-handover-body-bg {
                background: linear-gradient(180deg, #f0fdfa 0%, #ffffff 42%, #f8fafc 100%);
            }
            .pea-handover-normal-box {
                background: linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 52%, #ecfeff 100%);
                border: 1px solid #6ee7b7;
                color: #064e3b;
            }
            .pea-handover-form-box {
                background: linear-gradient(135deg, #f0fdfa 0%, #ecfeff 55%, #f0f9ff 100%);
                border: 1px solid #99f6e4;
            }
            .pea-handover-line-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #06c755 0%, #059669 100%);
                color: #ffffff;
                box-shadow: 0 3px 8px rgba(6, 199, 85, 0.28);
            }
            .pea-handover-line-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-save-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #0d9488 0%, #059669 100%);
                color: #ffffff;
                box-shadow: 0 4px 10px rgba(13, 148, 136, 0.28);
            }
            .pea-handover-save-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-ack-btn {
                min-height: 40px;
                background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
                color: #ffffff;
                box-shadow: 0 2px 6px rgba(234, 88, 12, 0.25);
            }
            .pea-handover-ack-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-footer {
                background: linear-gradient(90deg, #f0fdfa 0%, #f8fafc 50%, #eef2ff 100%);
                border-top: 1px solid #99f6e4;
            }
            .pea-eng-search-input { width: 11rem; }
            @media (min-width: 640px) { .pea-eng-search-input { width: 14rem; } }
            .pea-patrol-split-grid > :not(:first-child) { border-top: 1px solid #fde68a; }
            @media (min-width: 1024px) {
                .pea-patrol-split-grid > :not(:first-child) { border-top: 0; border-left: 1px solid #fde68a; }
            }
            .pea-patrol-list-scroll { max-height: 38vh; }
            .pea-patrol-thumb { width: 48px; height: 48px; }
            .pea-patrol-popup-photo { height: 112px; }
        `;
        document.head.appendChild(st);
    }

    function injectScadaToolbarButtons() {
        const tb = document.getElementById('scadaControlToolbar');
        if (!tb) return;

        const opsSlot = document.getElementById('scadaCatOpsSlot') || tb;
        const safetySlot = document.getElementById('scadaCatSafetySlot') || tb;
        const displaySlot = document.getElementById('scadaCatDisplaySlot') || tb;

        if (!document.getElementById('btnOpenScadaPhaseFuseAudit')) {
            const btnAudit = document.createElement('button');
            btnAudit.type = 'button';
            btnAudit.id = 'btnOpenScadaPhaseFuseAudit';
            btnAudit.className = 'bg-indigo-700 hover:bg-indigo-600 text-white border border-indigo-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
            btnAudit.innerHTML = '<span>🔍 ตรวจเฟส &amp; ฟิวส์</span><span id="scadaAuditAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
            btnAudit.onclick = () => openScadaEngAuditModal('phase');
            opsSlot.appendChild(btnAudit);
        }

        if (!document.getElementById('btnOpenLinePatrolModal')) {
            const btnPatrol = document.createElement('button');
            btnPatrol.type = 'button';
            btnPatrol.id = 'btnOpenLinePatrolModal';
            btnPatrol.className = 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
            btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="scadaPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-950 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
            btnPatrol.onclick = () => openLinePatrolModal();
            opsSlot.appendChild(btnPatrol);
        }

        if (!document.getElementById('btnOpenShiftHandoverModal')) {
            const btnShift = document.createElement('button');
            btnShift.type = 'button';
            btnShift.id = 'btnOpenShiftHandoverModal';
            btnShift.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
            btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="scadaShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
            btnShift.onclick = () => openShiftHandoverModal();
            safetySlot.appendChild(btnShift);
        }

        if (!document.getElementById('btnToggleWeatherRadarLayer')) {
            const btnRadar = document.createElement('button');
            btnRadar.type = 'button';
            btnRadar.id = 'btnToggleWeatherRadarLayer';
            btnRadar.onclick = () => toggleWeatherRadarLayer();
            displaySlot.appendChild(btnRadar);
            syncRadarToolbarButtonUI();
        }

        getScadaHooks()?.organizeScadaToolbarCategories?.();
    }

    function injectIndexHeaderButtons() {
        const headerBtns = document.getElementById('mainHeaderActionBtns');
        if (!headerBtns) return;

        if (!document.getElementById('indexHeaderShiftHandoverBtn')) {
            const btnShift = document.createElement('button');
            btnShift.type = 'button';
            btnShift.id = 'indexHeaderShiftHandoverBtn';
            btnShift.className = 'bg-teal-600/95 hover:bg-teal-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-teal-300/50 whitespace-nowrap shrink-0';
            btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="indexShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
            btnShift.onclick = () => openShiftHandoverModal();
            const pmBtn = document.getElementById('pmMainHeaderBtn');
            if (pmBtn && pmBtn.parentElement === headerBtns) {
                headerBtns.insertBefore(btnShift, pmBtn.nextSibling);
            } else {
                headerBtns.appendChild(btnShift);
            }
        }

        if (!document.getElementById('indexHeaderLinePatrolBtn')) {
            const btnPatrol = document.createElement('button');
            btnPatrol.type = 'button';
            btnPatrol.id = 'indexHeaderLinePatrolBtn';
            btnPatrol.className = 'bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-amber-300/50 whitespace-nowrap shrink-0';
            btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="indexPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
            btnPatrol.onclick = () => openLinePatrolModal();
            const shiftBtn = document.getElementById('indexHeaderShiftHandoverBtn');
            if (shiftBtn && shiftBtn.parentElement === headerBtns) {
                headerBtns.insertBefore(btnPatrol, shiftBtn.nextSibling);
            } else {
                headerBtns.appendChild(btnPatrol);
            }
        }
    }

    function readJobsArraySafe(key) {
        try {
            const raw = (typeof window.PeaCore?.rawStorageGet === 'function'
                ? window.PeaCore.rawStorageGet(key)
                : localStorage.getItem(key)) || '[]';
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            if (typeof window.canCurrentUserSeeJob === 'function') {
                return parsed.filter((j) => j && window.canCurrentUserSeeJob(j));
            }
            return parsed.filter(Boolean);
        } catch (e) {
            return [];
        }
    }

    function readRegistryObjSafe(key) {
        try {
            return JSON.parse(localStorage.getItem(key) || '{}') || {};
        } catch (e) {
            return {};
        }
    }

    function computeCurrentGridSummary() {
        const Core = getCore();
        const pins = getScopedScadaPins();
        const feederFilter = getActiveFeederFilter();
        const patrols = getScopedPatrolDefects(false);
        const handovers = getScopedHandoverLogs();
        if (!Core) {
            return {
                phaseAudit: { totalAnomalies: 0, criticalCount: 0, warningCount: 0, anomalies: [] },
                fuseAudit: { totalIssues: 0, criticalCount: 0, warningCount: 0, totalDfAndTr: 0, taggedCount: 0, untaggedCount: 0, equipments: [], issues: [] },
                gridAbnormal: { isNormalGrid: true, totalAttentionItems: 0, activeLotos: [], abnormalSwitches: [], trippedDevices: [], temporaryOpenWires: [], pendingJobs: [], openUrgentPatrols: [] },
                openPatrolsCount: 0,
                unackedHandover: null
            };
        }
        const phaseAudit = Core.scanPhaseContinuityAnomalies({ pins, feederFilter });
        const fuseAudit = Core.scanFuseCoordinationIssues({ pins, feederFilter });
        const gridAbnormal = Core.analyzeAbnormalGridState({
            pins,
            outageJobs: readJobsArraySafe('elecReportsComplete_all'),
            faultJobs: readJobsArraySafe('fault_reports_all'),
            patrolDefects: patrols,
            closedRegistry: readRegistryObjSafe('elec_closed_jobs_registry'),
            deletedRegistry: readRegistryObjSafe('elec_deleted_jobs_registry')
        });
        const openPatrolsCount = patrols.filter((d) => d.status !== 'scheduled' && d.status !== 'resolved').length;
        const latestHandover = handovers[0] || null;
        const unackedHandover = (latestHandover && !latestHandover.ackAt) ? latestHandover : null;
        return { phaseAudit, fuseAudit, gridAbnormal, openPatrolsCount, unackedHandover };
    }

    function updateLiveOpsBadges() {
        injectScadaToolbarButtons();
        injectIndexHeaderButtons();
        const sum = computeCurrentGridSummary();

        const auditTotal = (sum.phaseAudit?.totalAnomalies || 0) + (sum.fuseAudit?.totalIssues || 0);
        const setBadge = (id, count) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.textContent = String(count);
            el.classList.toggle('hidden', !(count > 0));
        };

        setBadge('scadaAuditAlertCountBadge', auditTotal);
        setBadge('scadaPatrolOpenCountBadge', sum.openPatrolsCount);
        setBadge('indexPatrolOpenCountBadge', sum.openPatrolsCount);

        const shiftAlertCount =
            (sum.gridAbnormal?.activeLotos?.length || 0) +
            (sum.gridAbnormal?.abnormalSwitches?.length || 0) +
            (sum.gridAbnormal?.trippedDevices?.length || 0) +
            (sum.unackedHandover ? 1 : 0);
        setBadge('scadaShiftAlertCountBadge', shiftAlertCount);
        setBadge('indexShiftAlertCountBadge', shiftAlertCount);
    }

    function scheduleLiveOpsBadgesRefresh() {
        if (isOpsFrameHiddenInParent()) {
            state.pendingRefreshOnVisible = true;
            return;
        }
        if (state.badgeRefreshTimer) clearTimeout(state.badgeRefreshTimer);
        state.badgeRefreshTimer = setTimeout(() => {
            if (isOpsFrameHiddenInParent()) {
                state.pendingRefreshOnVisible = true;
                return;
            }
            state.pendingRefreshOnVisible = false;
            updateLiveOpsBadges();
            renderPatrolMarkersOnMap();
        }, 120);
    }

    // ------------------------------------------------------------------------
    // FEATURE 1 & 6: SCADA Engineering Audit Modal (Phase Continuity + Fuse Rating)
    // ------------------------------------------------------------------------
    function ensureEngAuditModalDom() {
        if (document.getElementById('peaScadaEngAuditModal')) return;
        const modal = document.createElement('div');
        modal.id = 'peaScadaEngAuditModal';
        modal.className = 'pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaScadaEngAuditTitle');
        modal.innerHTML = `
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col">
                <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 border-b border-slate-800">
                    <div>
                        <h3 id="peaScadaEngAuditTitle" class="font-bold text-sm">ตรวจสอบความถูกต้องทางวิศวกรรมผัง SCADA (เฟสสายแยก &amp; พิกัดฟิวส์)</h3>
                        <p id="peaScadaEngAuditSubTitle" class="text-[11px] text-slate-300 mt-0.5">สแกนความต่อเนื่องของเฟส A/B/C และพิกัดฟิวส์ DF / หม้อแปลงอัตโนมัติ</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างตรวจสอบผัง" onclick="closeScadaEngAuditModal()" class="text-slate-300 hover:text-white text-xl font-bold leading-none px-1">&times;</button>
                </div>
                <div class="px-4 pt-3 pb-2 bg-slate-50 border-b border-slate-200 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="inline-flex p-1 bg-slate-200/80 rounded-xl gap-1" role="tablist">
                            <button type="button" id="peaEngAuditTabBtn-phase" role="tab" onclick="switchScadaEngAuditTab('phase')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">1. สแกนเฟสสายแยกผิดปกติ</button>
                            <button type="button" id="peaEngAuditTabBtn-fuse" role="tab" onclick="switchScadaEngAuditTab('fuse')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">2. พิกัดฟิวส์ DF &amp; หม้อแปลง</button>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <input type="text" id="peaEngAuditSearchInput" oninput="onScadaEngAuditSearchInput(this.value)" placeholder="ค้นหาชื่อรหัส, วงจร, เบอร์ฟิวส์..." class="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 pea-eng-search-input">
                            <button type="button" onclick="renderScadaEngAuditModalBody()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0">สแกนใหม่</button>
                        </div>
                    </div>
                </div>
                <div id="peaScadaEngAuditBody" class="p-4 overflow-y-auto flex-1 space-y-3 bg-white text-xs"></div>
                <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span class="text-[11px] text-slate-500">การแก้ไขจากหน้าต่างนี้จะอัปเดตลงผัง SCADA และซิงค์ Cloud ของสาขาทันที</span>
                    <button type="button" onclick="closeScadaEngAuditModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl text-xs whitespace-nowrap shrink-0">ปิดหน้าต่าง</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    function openScadaEngAuditModal(tab = 'phase') {
        ensureEngAuditModalDom();
        state.auditTab = tab === 'fuse' ? 'fuse' : 'phase';
        document.getElementById('peaScadaEngAuditModal')?.classList.remove('hidden');
        renderScadaEngAuditModalBody();
    }

    function closeScadaEngAuditModal() {
        document.getElementById('peaScadaEngAuditModal')?.classList.add('hidden');
    }

    function switchScadaEngAuditTab(tab) {
        state.auditTab = tab === 'fuse' ? 'fuse' : 'phase';
        renderScadaEngAuditModalBody();
    }

    function onScadaEngAuditSearchInput(val) {
        state.auditSearch = String(val || '').trim().toLowerCase();
        renderScadaEngAuditModalBody();
    }

    function toggleFuseAuditOnlyIssues() {
        state.auditOnlyIssues = !state.auditOnlyIssues;
        renderScadaEngAuditModalBody();
    }

    async function fixSinglePhaseAnomaly(targetKind, fromId, edgeIdx, pinId, fixPhase) {
        if (!canEditScadaSafe()) {
            showToastSafe('โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้');
            return;
        }
        const ph = String(fixPhase || 'ABC').trim().toUpperCase();
        if (targetKind === 'edge' && typeof window.setScadaEdgePhase === 'function') {
            await window.setScadaEdgePhase(fromId, Number(edgeIdx), ph);
        } else if (targetKind === 'pin' && pinId) {
            const hooks = getScadaHooks();
            if (typeof hooks?.commitPinsUpdate === 'function') {
                await hooks.commitPinsUpdate((pins) => {
                    const tg = pins.find((p) => p && p.id === pinId);
                    if (!tg) return false;
                    if (!tg.scadaNode) tg.scadaNode = { t: 'PIN', st: 'C', col: '#10b981' };
                    if (ph === 'ABC') delete tg.scadaNode.ph;
                    else tg.scadaNode.ph = ph;
                    tg.updatedAt = bumpPinUpdatedIso(tg);
                    return true;
                }, `ปรับเฟสหมุด "${pinId}" เป็น ${ph} เรียบร้อยแล้ว`);
            }
        }
        renderScadaEngAuditModalBody();
        updateLiveOpsBadges();
    }

    async function autoFixAllPhaseAnomalies() {
        if (!canEditScadaSafe()) {
            showToastSafe('โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้');
            return;
        }
        const Core = getCore();
        const hooks = getScadaHooks();
        if (!Core || typeof hooks?.commitPinsUpdate !== 'function') return;

        const res = Core.scanPhaseContinuityAnomalies({
            pins: getScopedScadaPins(),
            feederFilter: getActiveFeederFilter()
        });
        if (!res.anomalies.length) {
            showToastSafe('ไม่พบจุดเฟสสายแยกผิดปกติในผัง');
            return;
        }

        confirmSafe(
            `ยืนยันปรับแก้เฟสสายแยกผิดปกติทั้งหมด ${res.anomalies.length} จุด ให้ตรงตามเฟสต้นซอยโดยอัตโนมัติหรือไม่?`,
            async () => {
                let fixedCount = 0;
                await hooks.commitPinsUpdate((pins) => {
                    const pinMap = new Map(pins.filter(Boolean).map((p) => [p.id, p]));
                    res.anomalies.forEach((a) => {
                        const ph = String(a.suggestedFixPhase || 'ABC').toUpperCase();
                        if (a.targetKind === 'edge') {
                            const p = pinMap.get(a.fromId);
                            const e = p?.scadaLines?.[a.edgeIdx];
                            if (!p || !e) return;
                            if (ph === 'ABC') delete e.ph; else e.ph = ph;
                            p.updatedAt = bumpPinUpdatedIso(p);
                            fixedCount++;
                            const rev = pinMap.get(e.to);
                            if (rev && Array.isArray(rev.scadaLines)) {
                                const eFd = String(e.fd || '').trim().toUpperCase();
                                const eSide = e.side || 0;
                                rev.scadaLines.forEach((rl) => {
                                    if (rl && rl.to === a.fromId && String(rl.fd || '').trim().toUpperCase() === eFd && (rl.side || 0) === eSide) {
                                        if (ph === 'ABC') delete rl.ph; else rl.ph = ph;
                                        rev.updatedAt = bumpPinUpdatedIso(rev);
                                    }
                                });
                            }
                        } else if (a.targetKind === 'pin' && a.pinId) {
                            const tp = pinMap.get(a.pinId);
                            if (!tp) return;
                            if (!tp.scadaNode) tp.scadaNode = { t: 'PIN', st: 'C', col: '#10b981' };
                            if (ph === 'ABC') delete tp.scadaNode.ph; else tp.scadaNode.ph = ph;
                            tp.updatedAt = bumpPinUpdatedIso(tp);
                            fixedCount++;
                        }
                    });
                    return fixedCount > 0;
                }, `ปรับแก้ความต่อเนื่องของเฟสสำเร็จ ${res.anomalies.length} จุด`);
                window.onFaultConstraintChanged?.();
                renderScadaEngAuditModalBody();
                updateLiveOpsBadges();
            },
            'ยืนยันแก้ไขอัตโนมัติทั้งฟีดเดอร์'
        );
    }

    async function saveQuickPinFuseAndKva(pinId, rawFuse, rawKvaOpt) {
        if (!canEditScadaSafe()) {
            showToastSafe('โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้');
            return false;
        }
        const Core = getCore();
        const hooks = getScadaHooks();
        if (typeof hooks?.commitPinsUpdate !== 'function') return false;

        const cleanFuseInput = String(rawFuse ?? '').trim().toUpperCase();
        const parsedFuse = cleanFuseInput ? Core?.parseFuseRating(cleanFuseInput) : null;
        if (cleanFuseInput && !parsedFuse) {
            showToastSafe('รูปแบบพิกัดฟิวส์ไม่ถูกต้อง (ตัวอย่างเช่น 6K, 15K, 25K, 40T)');
            return false;
        }
        const finalFuse = parsedFuse ? parsedFuse.normalized : '';
        const parsedKva = rawKvaOpt !== undefined ? (Core?.parseTransformerKva(rawKvaOpt) || 0) : null;

        let targetName = pinId;
        const ok = await hooks.commitPinsUpdate((pins) => {
            const tg = pins.find((p) => p && p.id === pinId);
            if (!tg) return false;
            targetName = tg.name || pinId;
            if (!tg.scadaNode) {
                tg.scadaNode = { t: 'DF', st: 'C', col: '#10b981' };
            }
            if (finalFuse) tg.scadaNode.fuse = finalFuse;
            else delete tg.scadaNode.fuse;
            if (parsedKva !== null) {
                if (parsedKva > 0) tg.scadaNode.kva = parsedKva;
                else delete tg.scadaNode.kva;
            }
            tg.updatedAt = bumpPinUpdatedIso(tg);
            return true;
        }, finalFuse ? `บันทึกพิกัดฟิวส์ ${finalFuse} ที่ "${targetName}" แล้ว` : `ล้างค่าพิกัดฟิวส์ของ "${targetName}" แล้ว`);

        if (ok) {
            if (!document.getElementById('peaScadaEngAuditModal')?.classList.contains('hidden')) {
                renderScadaEngAuditModalBody();
            }
            updateLiveOpsBadges();
        }
        return ok;
    }

    function renderScadaEngAuditModalBody() {
        const body = document.getElementById('peaScadaEngAuditBody');
        if (!body) return;

        const Core = getCore();
        const pins = getScopedScadaPins();
        const feederFilter = getActiveFeederFilter();
        const branchLabel = getActiveBranchGroup() || 'ทุกสาขา';
        const subTitle = document.getElementById('peaScadaEngAuditSubTitle');
        if (subTitle) {
            subTitle.textContent = `ขอบเขต: ${branchLabel} · วงจร: ${feederFilter === 'ALL' ? 'ทุกวงจร' : feederFilter} · หมุดในผัง ${pins.length} จุด`;
        }

        const phaseAudit = Core ? Core.scanPhaseContinuityAnomalies({ pins, feederFilter }) : { totalScannedEdges: 0, totalAnomalies: 0, criticalCount: 0, warningCount: 0, anomalies: [] };
        const fuseAudit = Core ? Core.scanFuseCoordinationIssues({ pins, feederFilter }) : { totalDfAndTr: 0, taggedCount: 0, untaggedCount: 0, totalIssues: 0, criticalCount: 0, warningCount: 0, equipments: [], issues: [] };

        const tabPhase = document.getElementById('peaEngAuditTabBtn-phase');
        const tabFuse = document.getElementById('peaEngAuditTabBtn-fuse');
        if (tabPhase) {
            const act = state.auditTab === 'phase';
            tabPhase.setAttribute('aria-selected', act ? 'true' : 'false');
            tabPhase.className = `px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${act ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;
            tabPhase.textContent = `1. สแกนเฟสสายแยก (${phaseAudit.totalAnomalies})`;
        }
        if (tabFuse) {
            const act = state.auditTab === 'fuse';
            tabFuse.setAttribute('aria-selected', act ? 'true' : 'false');
            tabFuse.className = `px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${act ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;
            tabFuse.textContent = `2. พิกัดฟิวส์ DF & หม้อแปลง (${fuseAudit.totalIssues > 0 ? `เตือน ${fuseAudit.totalIssues}` : `${fuseAudit.taggedCount}/${fuseAudit.totalDfAndTr}`})`;
        }

        const q = state.auditSearch;

        if (state.auditTab === 'phase') {
            const filtered = phaseAudit.anomalies.filter((a) => {
                if (!q) return true;
                return `${a.fromName} ${a.toName} ${a.feeder} ${a.upstreamPhase} ${a.downstreamPhase} ${a.titleTh}`.toLowerCase().includes(q);
            });

            const summaryStrip = `
                <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                    <div>
                        <div class="text-[11px] text-slate-500">ช่วงสายที่สแกนทั้งหมด</div>
                        <div class="text-base font-extrabold text-slate-900">${phaseAudit.totalScannedEdges} ช่วง</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">เฟสข้ามกัน / เกินต้นซอย</div>
                        <div class="text-base font-extrabold ${phaseAudit.criticalCount > 0 ? 'text-rose-600' : 'text-emerald-600'}">${phaseAudit.criticalCount} จุด</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">ลืมระบุเฟสช่วงต่อท้ายซอย</div>
                        <div class="text-base font-extrabold ${phaseAudit.warningCount > 0 ? 'text-amber-600' : 'text-slate-700'}">${phaseAudit.warningCount} จุด</div>
                    </div>
                </div>
            `;

            if (phaseAudit.anomalies.length === 0) {
                body.innerHTML = `${summaryStrip}
                    <div class="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-1.5">
                        <div class="text-sm font-extrabold text-emerald-800">ความต่อเนื่องของเฟสสายแยกถูกต้องครบถ้วน</div>
                        <div class="text-xs text-emerald-700">ไม่พบจุดที่ต้นซอยเป็นสาย 1–2 เฟส แล้วปลายซอยข้ามเฟสผิดปกติ (พร้อมใช้งานร่วมกับระบบตัดกิ่งค้นหาระยะฟอลต์ทันที)</div>
                    </div>`;
                return;
            }

            const batchFixBar = canEditScadaSafe() ? `
                <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                    <span class="text-indigo-950 font-semibold">พบจุดเฟสไม่สอดคล้องกับต้นซอย ${phaseAudit.anomalies.length} รายการ สามารถกดแก้ทีละจุดหรือปรับอัตโนมัติทั้งฟีดเดอร์</span>
                    <button type="button" onclick="autoFixAllPhaseAnomalies()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0">แก้ไขอัตโนมัติทั้งหมด (${phaseAudit.anomalies.length})</button>
                </div>
            ` : '';

            const rowsHtml = filtered.map((a) => {
                const isCrit = a.severity === 'critical';
                const sFrom = escJsAttr(a.fromId || '');
                const sPin = escJsAttr(a.pinId || '');
                const sFix = escJsAttr(a.suggestedFixPhase || 'ABC');
                return `
                    <div class="p-3 rounded-xl border ${isCrit ? 'border-rose-200 bg-rose-50/40' : 'border-amber-200 bg-amber-50/40'} space-y-2">
                        <div class="flex flex-wrap items-start justify-between gap-2">
                            <div class="space-y-0.5">
                                <div class="font-extrabold text-slate-900">${isCrit ? 'ผิดปกติรุนแรง' : 'ควรตรวจสอบ'} · ${escHtml(a.titleTh)}</div>
                                <div class="text-[11px] text-slate-500">วงจร ${escHtml(a.feeder)} · ต้นทาง ${escHtml(a.fromName)} ➔ ปลายทาง ${escHtml(a.toName)}</div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="flyToScadaAuditTarget(${Number(a.lat)}, ${Number(a.lon)}, '${sPin || sFrom}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                ${canEditScadaSafe() ? `<button type="button" onclick="fixSinglePhaseAnomaly('${a.targetKind}', '${sFrom}', ${Number(a.edgeIdx || 0)}, '${sPin}', '${sFix}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0">แก้เป็นเฟส ${escHtml(a.suggestedFixPhase)}</button>` : ''}
                            </div>
                        </div>
                        <div class="text-[11.5px] text-slate-700 leading-relaxed">${escHtml(a.detailTh)}</div>
                    </div>
                `;
            }).join('');

            body.innerHTML = `${summaryStrip}${batchFixBar}<div class="space-y-2">${rowsHtml || '<div class="text-center text-slate-500 py-4">ไม่พบรายการที่ตรงกับคำค้นหา</div>'}</div>`;
            return;
        }

        // Tab 2: พิกัดฟิวส์ DF / หม้อแปลง & Coordination
        const presetOptions = (Core?.FUSE_LINK_PRESETS || ['6K', '10K', '15K', '25K', '30K', '40K', '50K', '25T', '40T']);
        const filteredIssues = fuseAudit.issues.filter((iss) => {
            if (!q) return true;
            return `${iss.pinName} ${iss.upstreamPinName || ''} ${iss.feeder} ${iss.currentFuse} ${iss.titleTh}`.toLowerCase().includes(q);
        });

        const filteredEquips = fuseAudit.equipments.filter((eq) => {
            if (state.auditOnlyIssues && eq.fuseRaw) return false;
            if (!q) return true;
            return `${eq.name} ${eq.feeder} ${eq.fuseRaw} ${eq.eqType} ${eq.kva || ''}`.toLowerCase().includes(q);
        });

        const fuseSummaryStrip = `
            <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                <div>
                    <div class="text-[11px] text-slate-500">จุด DF &amp; หม้อแปลงที่บันทึกฟิวส์แล้ว</div>
                    <div class="text-base font-extrabold text-slate-900">${fuseAudit.taggedCount} / ${fuseAudit.totalDfAndTr} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">ฟิวส์ลูกใหญ่กว่า/ชนฟิวส์ต้นซอย</div>
                    <div class="text-base font-extrabold ${fuseAudit.criticalCount > 0 ? 'text-rose-600' : 'text-emerald-600'}">${fuseAudit.criticalCount} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">พิกัดฟิวส์ไม่สัมพันธ์กับ kVA</div>
                    <div class="text-base font-extrabold ${fuseAudit.warningCount > 0 ? 'text-amber-600' : 'text-slate-700'}">${fuseAudit.warningCount} จุด</div>
                </div>
            </div>
        `;

        const issuesHtml = filteredIssues.length > 0 ? `
            <div class="space-y-2">
                <div class="font-extrabold text-rose-700 text-xs">แจ้งเตือนประสานสัมพันธ์พิกัดฟิวส์ผิดปกติ (Fuse Coordination Alert)</div>
                ${filteredIssues.map((iss) => {
                    const sPid = escJsAttr(iss.pinId);
                    const sRec = escJsAttr(iss.recommendedFuse || '');
                    return `
                        <div class="p-3 rounded-xl border ${iss.severity === 'critical' ? 'border-rose-200 bg-rose-50/50' : 'border-amber-200 bg-amber-50/50'} space-y-1.5">
                            <div class="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <div class="font-extrabold text-slate-900 pea-ops-num">${escHtml(iss.titleTh)}</div>
                                    <div class="text-[11px] text-slate-500">วงจร ${escHtml(iss.feeder)} · อุปกรณ์ ${escHtml(iss.pinName)}</div>
                                </div>
                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" onclick="flyToScadaAuditTarget(${Number(iss.lat)}, ${Number(iss.lon)}, '${sPid}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                    ${(canEditScadaSafe() && iss.recommendedFuse) ? `<button type="button" onclick="saveQuickPinFuseAndKva('${sPid}', '${sRec}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] pea-ops-num whitespace-nowrap shrink-0">ปรับเป็น ${escHtml(iss.recommendedFuse)}</button>` : ''}
                                </div>
                            </div>
                            <div class="text-[11.5px] text-slate-700">${escHtml(iss.detailTh)}</div>
                        </div>
                    `;
                }).join('')}
            </div>
        ` : (fuseAudit.totalDfAndTr > 0 ? `
            <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 font-semibold">
                ไม่พบจุดที่ใส่ฟิวส์ลูกใหญ่กว่าฟิวส์ต้นซอย หรือพิกัดฟิวส์เกินขนาดหม้อแปลง
            </div>
        ` : '');

        const equipTableHtml = fuseAudit.totalDfAndTr === 0 ? `
            <div class="p-6 text-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                ยังไม่มีหมุดประเภทดร็อปเอาต์ฟิวส์ (DF) หรือหม้อแปลงจำหน่าย (TR) ในขอบเขตที่เลือก
            </div>
        ` : `
            <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-slate-800">ตารางบันทึกพิกัดฟิวส์ลิ้งค์ประจำจุด DF และหม้อแปลง (${filteredEquips.length} จุด)</span>
                    <button type="button" onclick="toggleFuseAuditOnlyIssues()" class="px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 ${state.auditOnlyIssues ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-white border-slate-300 text-slate-700'}">
                        ${state.auditOnlyIssues ? 'แสดงเฉพาะจุดที่ยังไม่ระบุฟิวส์' : 'กรองเฉพาะจุดที่ยังไม่ระบุฟิวส์'}
                    </button>
                </div>
                <div class="border border-slate-200 rounded-xl overflow-hidden">
                    <table class="w-full text-left border-collapse">
                        <thead class="bg-slate-100 text-[11px] text-slate-600 border-b border-slate-200">
                            <tr>
                                <th class="py-2 px-3 font-bold">รหัสอุปกรณ์ / วงจร</th>
                                <th class="py-2 px-2 font-bold text-right">ขนาด kVA</th>
                                <th class="py-2 px-2 font-bold">พิกัดฟิวส์ลิ้งค์</th>
                                <th class="py-2 px-3 font-bold text-right">จัดการ</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 pea-ops-num">
                            ${filteredEquips.slice(0, 80).map((eq) => {
                                const sPid = escJsAttr(eq.pinId);
                                const opts = `<option value="">-- ยังไม่ระบุ --</option>` +
                                    presetOptions.map((f) => `<option value="${f}" ${eq.fuseRaw === f ? 'selected' : ''}>ฟิวส์ ${f}</option>`).join('') +
                                    (eq.fuseRaw && !presetOptions.includes(eq.fuseRaw) ? `<option value="${escHtml(eq.fuseRaw)}" selected>ฟิวส์ ${escHtml(eq.fuseRaw)}</option>` : '');
                                return `
                                    <tr class="hover:bg-slate-50">
                                        <td class="py-2 px-3">
                                            <div class="font-bold text-slate-900">${escHtml(eq.name)}</div>
                                            <div class="text-[10.5px] text-slate-500">${eq.eqType === 'TR' ? 'หม้อแปลง TR' : 'ดร็อปเอาต์ DF'} · วงจร ${escHtml(eq.feeder)} · เฟส ${escHtml(eq.phaseCode)}</div>
                                        </td>
                                        <td class="py-2 px-2 text-right">
                                            ${eq.eqType === 'TR' && canEditScadaSafe()
                                                ? `<select aria-label="ขนาด kVA ของ ${escHtml(eq.name)}" onchange="saveQuickPinFuseAndKva('${sPid}', '${escJsAttr(eq.fuseRaw)}', this.value)" class="px-1.5 py-1 border border-slate-300 rounded-lg text-[11px] bg-white font-semibold text-slate-800">
                                                    <option value="0" ${!eq.kva ? 'selected' : ''}>-</option>
                                                    ${[30, 50, 100, 160, 250, 315, 400, 500, 630, 800, 1000, 1250, 1500, 2000].map((kv) => `<option value="${kv}" ${eq.kva === kv ? 'selected' : ''}>${kv} kVA</option>`).join('')}
                                                   </select>`
                                                : `<span class="text-slate-600">${eq.kva ? `${eq.kva} kVA` : '-'}</span>`}
                                            ${eq.recommendedFuse ? `<div class="text-[10px] text-teal-700">แนะนำ ${escHtml(eq.recommendedFuse)}</div>` : ''}
                                        </td>
                                        <td class="py-2 px-2">
                                            ${canEditScadaSafe()
                                                ? `<select aria-label="พิกัดฟิวส์ของ ${escHtml(eq.name)}" onchange="saveQuickPinFuseAndKva('${sPid}', this.value)" class="px-2 py-1 border ${eq.fuseRaw ? 'border-teal-300 bg-teal-50/50 text-teal-950 font-extrabold' : 'border-amber-300 bg-amber-50/50 text-amber-900 font-semibold'} rounded-lg text-[11px]">${opts}</select>`
                                                : `<span class="font-bold ${eq.fuseRaw ? 'text-teal-800' : 'text-slate-400'}">${escHtml(eq.fuseRaw || 'ยังไม่ระบุ')}</span>`}
                                        </td>
                                        <td class="py-2 px-3 text-right">
                                            <div class="inline-flex items-center gap-1 justify-end">
                                                ${canEditScadaSafe() ? `<button type="button" onclick="openPinMainlineFuseCalcModal('${sPid}', false)" class="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10.5px] whitespace-nowrap shrink-0">🧮 คำนวณ</button>` : ''}
                                                <button type="button" onclick="flyToScadaAuditTarget(${Number(eq.lat)}, ${Number(eq.lon)}, '${sPid}')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูจุด</button>
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        body.innerHTML = `${fuseSummaryStrip}${issuesHtml}${equipTableHtml}`;
    }

    // ------------------------------------------------------------------------
    // FEATURE 2: Line Patrol / Thermography Defect Pinning -> Batch PM Plan
    // ------------------------------------------------------------------------
    function compressPatrolPhotoFile(file) {
        return new Promise((resolve) => {
            if (!file) return resolve('');
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = new Image();
                img.onload = () => {
                    const maxSide = 680;
                    let w = img.width, h = img.height;
                    if (w > maxSide || h > maxSide) {
                        if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
                        else { w = Math.round((w * maxSide) / h); h = maxSide; }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return resolve('');
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', 0.72));
                };
                img.onerror = () => resolve('');
                img.src = String(ev.target?.result || '');
            };
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
        });
    }

    function ensureLinePatrolModalDom() {
        if (document.getElementById('peaLinePatrolModal')) return;
        const modal = document.createElement('div');
        modal.id = 'peaLinePatrolModal';
        modal.className = 'pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaLinePatrolModalTitle');
        modal.innerHTML = `
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-amber-200 flex flex-col">
                <div class="pea-patrol-header px-4 py-3 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 id="peaLinePatrolModalTitle" class="font-extrabold text-sm text-white">โหมดปักหมุดจุดเสี่ยงลาดตระเวนสาย &amp; กล้องความร้อน (Line Patrol ➔ แผนดับไฟ PM)</h3>
                        <p class="text-[11px] text-amber-100 mt-0.5">บันทึกจุดเสี่ยงล่วงหน้า จัดลำดับความเร่งด่วน แล้วรวบหลายหมุดสร้างเป็นแผนดับไฟในปฏิทิน PM ได้ทันที</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างลาดตระเวนสาย" onclick="closeLinePatrolModal()" class="pea-ops-close-btn text-xl font-bold leading-none shrink-0">&times;</button>
                </div>
                <div class="pea-patrol-split-grid grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto text-xs">
                    <div class="pea-patrol-form-pane lg:col-span-5 p-4 space-y-3">
                        <div class="flex items-center justify-between gap-2">
                            <span id="peaPatrolFormHeading" class="font-extrabold text-amber-950 text-xs">บันทึกหมุดจุดเสี่ยงใหม่</span>
                            <button type="button" onclick="resetLinePatrolForm()" class="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 text-[11px] font-bold whitespace-nowrap shrink-0 transition">ล้างฟอร์ม</button>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label for="peaPatrolTypeSelect" class="block font-bold text-amber-950 mb-1">ประเภทจุดเสี่ยง</label>
                                <select id="peaPatrolTypeSelect" onchange="onPatrolTypeSelectChange(this.value)" class="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                                    <option value="tree">กิ่งไม้/ต้นไม้ใกล้สาย 22kV</option>
                                    <option value="thermo">จุดร้อนผิดปกติ (กล้องความร้อน)</option>
                                    <option value="insulator">ลูกถ้วยบิ่น/แตก/รอยแฟลช</option>
                                    <option value="bird_nest">รังนก/สัตว์/เถาวัลย์พาดเสา</option>
                                    <option value="conductor">สายหย่อน/แคลมป์หลวม/จุดต่อ</option>
                                    <option value="arrester_df">ล่อฟ้า/ดร็อปเอาต์ฟิวส์ชำรุด</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaPatrolUrgencySelect" class="block font-bold text-amber-950 mb-1">ระดับความเร่งด่วน</label>
                                <select id="peaPatrolUrgencySelect" class="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                                    <option value="critical">ด่วนมาก (เสี่ยงฟอลต์ทันที)</option>
                                    <option value="medium" selected>ปานกลาง (เก็บในรอบ PM)</option>
                                    <option value="watch">เฝ้าระวังตามรอบตรวจ</option>
                                </select>
                            </div>
                        </div>
                        <div class="grid grid-cols-3 gap-2">
                            <div class="col-span-1">
                                <label for="peaPatrolFeederInput" class="block font-bold text-indigo-950 mb-1">วงจร/ฟีดเดอร์</label>
                                <input type="text" id="peaPatrolFeederInput" placeholder="เช่น BNF05" class="w-full px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white font-bold uppercase text-indigo-950">
                            </div>
                            <div class="col-span-1">
                                <label for="peaPatrolPoleInput" class="block font-bold text-amber-950 mb-1">รหัสเสา / อุปกรณ์</label>
                                <input type="text" id="peaPatrolPoleInput" placeholder="เช่น เสา 14 / DF-09" class="w-full px-2.5 py-1.5 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                            </div>
                            <div class="col-span-1">
                                <label for="peaPatrolTempInput" class="block font-bold text-rose-900 mb-1">อุณหภูมิ (°C)</label>
                                <input type="number" id="peaPatrolTempInput" step="0.1" min="0" max="500" placeholder="เช่น 92.5" class="w-full px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white font-semibold text-rose-900 pea-ops-num">
                            </div>
                        </div>
                        <div>
                            <div class="flex flex-wrap items-center justify-between gap-1 mb-1">
                                <label for="peaPatrolCoordInput" class="font-bold text-amber-950">พิกัดจุดเสี่ยง (Lat, Lon) *</label>
                                <div class="flex flex-wrap items-center gap-1">
                                    <button type="button" onclick="if(window.openUniversalPeaGpsPicker) window.openUniversalPeaGpsPicker({ inputId: 'peaPatrolCoordInput', title: 'เลือกพิกัดจุดเสี่ยงลาดตระเวน' })" class="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white shadow-sm text-[10.5px] font-bold whitespace-nowrap shrink-0 transition">🗺️ เลือกพิกัดในแมป</button>
                                    <button type="button" onclick="fillPatrolCurrentGps()" class="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white shadow-sm text-[10.5px] font-bold whitespace-nowrap shrink-0 transition">ดึง GPS มือถือ</button>
                                    <button type="button" id="btnStartPatrolMapPick" onclick="startPatrolMapPickMode()" class="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition">แตะเลือกบนผัง</button>
                                </div>
                            </div>
                            <input type="text" id="peaPatrolCoordInput" placeholder="เช่น 13.136500, 101.032400" class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono text-slate-800 pea-ops-num">
                            <input type="hidden" id="peaPatrolLinkedPinIdInput" value="">
                        </div>
                        <div>
                            <label for="peaPatrolNoteInput" class="block font-bold text-amber-950 mb-1">อาการที่พบ / รายละเอียดหน้างาน</label>
                            <textarea id="peaPatrolNoteInput" rows="2" placeholder="เช่น กิ่งยูคาลิปตัสพาดใกล้เฟส C ระยะ 30 ซม. ต้องใช้รถกระเช้า..." class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-slate-800"></textarea>
                        </div>
                        <div class="pea-patrol-upload-box flex items-center justify-between gap-2 p-2.5 rounded-xl">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <div id="peaPatrolPhotoPreviewBox" class="w-11 h-11 rounded-lg bg-white border border-amber-300 flex items-center justify-center overflow-hidden shrink-0 text-[10px] font-semibold text-amber-700">ไม่มีรูป</div>
                                <div class="min-w-0">
                                    <div class="font-extrabold text-amber-950 truncate">ถ่ายรูปหน้างาน / ภาพความร้อน</div>
                                    <div id="peaPatrolPhotoStatusText" class="text-[10.5px] text-amber-800 truncate">แนบรูปประกอบให้ทีม PM ดูจุดก่อนเข้าทำ</div>
                                </div>
                            </div>
                            <label class="pea-patrol-photo-btn px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 flex items-center transition">
                                เลือกรูปถ่าย
                                <input type="file" id="peaPatrolPhotoFileInput" accept="image/*" capture="environment" class="hidden" onchange="onPatrolPhotoFileSelected(event)">
                            </label>
                        </div>
                        <button type="button" id="btnSavePatrolDefect" onclick="saveLinePatrolDefect()" class="pea-patrol-save-btn w-full py-2.5 font-extrabold rounded-xl text-xs whitespace-nowrap transition">บันทึกปักหมุดจุดเสี่ยง</button>
                    </div>

                    <div class="pea-patrol-list-pane lg:col-span-7 p-4 flex flex-col justify-between space-y-3">
                        <div class="space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="inline-flex p-1 bg-indigo-50 border border-indigo-200 rounded-xl gap-1">
                                    <button type="button" id="peaPatrolTabOpen" onclick="setPatrolStatusFilter('open')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">รอเข้าแผน PM</button>
                                    <button type="button" id="peaPatrolTabScheduled" onclick="setPatrolStatusFilter('scheduled')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">จัดเข้าแผนแล้ว</button>
                                    <button type="button" id="peaPatrolTabAll" onclick="setPatrolStatusFilter('all')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">ทั้งหมด</button>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <select id="peaPatrolUrgencyFilter" aria-label="กรองความเร่งด่วนจุดเสี่ยง" onchange="setPatrolUrgencyFilter(this.value)" class="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white text-[11px] font-bold text-indigo-950">
                                        <option value="all">ทุกระดับความเร่งด่วน</option>
                                        <option value="critical">เฉพาะด่วนมาก</option>
                                        <option value="medium">ปานกลาง</option>
                                        <option value="watch">เฝ้าระวัง</option>
                                    </select>
                                    <button type="button" id="btnTogglePatrolMapPins" onclick="togglePatrolMapMarkers()" class="px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-bold whitespace-nowrap shrink-0 transition">หมุดบนผัง: เปิด</button>
                                </div>
                            </div>
                            <div class="flex items-center justify-between text-[11px] text-slate-600 px-0.5">
                                <span id="peaPatrolListCountLabel" class="pea-ops-num font-semibold text-slate-700">รายการจุดเสี่ยง 0 จุด</span>
                                <button type="button" onclick="selectAllVisiblePatrolDefects()" class="text-indigo-700 hover:underline font-extrabold whitespace-nowrap">เลือกทั้งหมดในหน้านี้</button>
                            </div>
                            <div id="peaPatrolDefectsListBox" class="pea-patrol-list-scroll space-y-2 overflow-y-auto pr-0.5"></div>
                        </div>

                        <div class="pea-patrol-pm-box p-3.5 rounded-xl space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-1">
                                <span class="font-extrabold text-indigo-950 text-xs">รวบหมุดที่เลือก ➔ สร้างแผนดับไฟในปฏิทิน PM ทันที</span>
                                <span id="peaPatrolSelectedCountBadge" class="pea-ops-num text-[11px] font-extrabold text-indigo-800">เลือกไว้ 0 หมุด</span>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                    <label for="peaPatrolPmDateInput" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">วันที่แผนปฏิบัติงาน PM</label>
                                    <input type="date" id="peaPatrolPmDateInput" value="${getTomorrowLocalIso()}" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800 pea-ops-num">
                                </div>
                                <div>
                                    <label for="peaPatrolPmTimeSelect" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">ช่วงเวลาดับไฟ / ปฏิบัติงาน</label>
                                    <select id="peaPatrolPmTimeSelect" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800">
                                        <option value="09:00 - 12:00 น.">09:00 - 12:00 น.</option>
                                        <option value="13:00 - 16:00 น.">13:00 - 16:00 น.</option>
                                        <option value="08:30 - 16:30 น.">08:30 - 16:30 น. (เต็มวัน)</option>
                                        <option value="09:00 - 15:00 น.">09:00 - 15:00 น.</option>
                                    </select>
                                </div>
                                <div>
                                    <label for="peaPatrolPmSwitchingSelect" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">ลักษณะการดับไฟ</label>
                                    <select id="peaPatrolPmSwitchingSelect" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800">
                                        <option value="need_off">ต้องขอดับไฟปฏิบัติงาน</option>
                                        <option value="hotline">ทีม Hotline (ไม่ดับไฟ)</option>
                                    </select>
                                </div>
                            </div>
                            <button type="button" onclick="batchConvertSelectedPatrolToPmPlan()" class="pea-patrol-pm-btn w-full py-2.5 font-extrabold rounded-xl text-xs whitespace-nowrap transition">สร้างแผนดับไฟในปฏิทิน PM จากหมุดที่เลือก</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    function openLinePatrolModal(prefill = null) {
        ensureLinePatrolModalDom();
        const hasMap = Boolean(getLeafletMap());
        document.getElementById('btnStartPatrolMapPick')?.classList.toggle('hidden', !hasMap);
        document.getElementById('btnTogglePatrolMapPins')?.classList.toggle('hidden', !hasMap);

        if (prefill && typeof prefill === 'object') {
            resetLinePatrolForm();
            if (prefill.lat != null && prefill.lon != null) {
                const cInp = document.getElementById('peaPatrolCoordInput');
                if (cInp) cInp.value = `${Number(prefill.lat).toFixed(6)}, ${Number(prefill.lon).toFixed(6)}`;
            }
            if (prefill.feeder) {
                const fInp = document.getElementById('peaPatrolFeederInput');
                if (fInp) fInp.value = String(prefill.feeder).toUpperCase();
            }
            if (prefill.poleOrEquip) {
                const pInp = document.getElementById('peaPatrolPoleInput');
                if (pInp) pInp.value = String(prefill.poleOrEquip);
            }
            if (prefill.linkedPinId) {
                const lInp = document.getElementById('peaPatrolLinkedPinIdInput');
                if (lInp) lInp.value = String(prefill.linkedPinId);
            }
        }

        document.getElementById('peaLinePatrolModal')?.classList.remove('hidden');
        renderLinePatrolList();
    }

    function openLinePatrolForScadaPin(pinId) {
        const pins = getScopedScadaPins();
        const p = pins.find((x) => x && x.id === pinId);
        getLeafletMap()?.closePopup?.();
        if (!p) {
            openLinePatrolModal();
            return;
        }
        openLinePatrolModal({
            lat: p.lat,
            lon: p.lon,
            feeder: p.scadaNode?.fd || '',
            poleOrEquip: p.name || '',
            linkedPinId: p.id
        });
    }

    function closeLinePatrolModal() {
        document.getElementById('peaLinePatrolModal')?.classList.add('hidden');
    }

    function onPatrolTypeSelectChange(val) {
        if (val === 'thermo') {
            document.getElementById('peaPatrolUrgencySelect').value = 'critical';
            document.getElementById('peaPatrolTempInput')?.focus();
        }
    }

    async function onPatrolPhotoFileSelected(ev) {
        const file = ev?.target?.files?.[0];
        if (!file) return;
        const statusEl = document.getElementById('peaPatrolPhotoStatusText');
        if (statusEl) statusEl.textContent = 'กำลังย่อขนาดรูปถ่าย...';
        const dataUrl = await compressPatrolPhotoFile(file);
        state.patrolPendingPhotoDataUrl = dataUrl;
        const box = document.getElementById('peaPatrolPhotoPreviewBox');
        if (box) {
            box.innerHTML = dataUrl
                ? `<img src="${dataUrl}" alt="รูปจุดเสี่ยงลาดตระเวน" referrerPolicy="no-referrer" class="w-full h-full object-cover">`
                : 'ไม่มีรูป';
        }
        if (statusEl) statusEl.textContent = dataUrl ? 'แนบรูปถ่ายจุดเสี่ยงเรียบร้อยแล้ว' : 'ไม่สามารถอ่านไฟล์รูปได้';
    }

    function resetLinePatrolForm() {
        state.patrolEditingId = '';
        state.patrolPendingPhotoDataUrl = '';
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        setVal('peaPatrolTypeSelect', 'tree');
        setVal('peaPatrolUrgencySelect', 'medium');
        setVal('peaPatrolFeederInput', getActiveFeederFilter() !== 'ALL' ? getActiveFeederFilter() : '');
        setVal('peaPatrolPoleInput', '');
        setVal('peaPatrolTempInput', '');
        setVal('peaPatrolCoordInput', '');
        setVal('peaPatrolLinkedPinIdInput', '');
        setVal('peaPatrolNoteInput', '');
        const fInp = document.getElementById('peaPatrolPhotoFileInput');
        if (fInp) fInp.value = '';
        const box = document.getElementById('peaPatrolPhotoPreviewBox');
        if (box) box.textContent = 'ไม่มีรูป';
        const stTxt = document.getElementById('peaPatrolPhotoStatusText');
        if (stTxt) stTxt.textContent = 'แนบรูปประกอบเพื่อให้ทีมงาน PM ดูจุดก่อนเข้าทำ';
        const head = document.getElementById('peaPatrolFormHeading');
        if (head) head.textContent = 'บันทึกหมุดจุดเสี่ยงใหม่';
    }

    function fillPatrolCurrentGps() {
        if (!navigator.geolocation) {
            showToastSafe('อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS');
            return;
        }
        showToastSafe('กำลังดึงพิกัด GPS ปัจจุบัน...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const cInp = document.getElementById('peaPatrolCoordInput');
                if (cInp) cInp.value = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
                showToastSafe('ดึงพิกัด GPS สำเร็จ');
            },
            () => showToastSafe('ไม่สามารถดึงพิกัด GPS ได้ กรุณากรอกพิกัดหรือแตะเลือกบนผัง'),
            { enableHighAccuracy: true, timeout: 7000 }
        );
    }

    function stopPatrolMapPickMode() {
        state.patrolPickActive = false;
        if (state.patrolPickHandler) {
            try { getLeafletMap()?.off('click', state.patrolPickHandler); } catch (e) {}
            state.patrolPickHandler = null;
        }
        document.getElementById('labeledInteractiveMap')?.classList.remove('pea-patrol-pick-cursor');
        document.getElementById('peaPatrolMapPickBanner')?.remove();
    }

    function startPatrolMapPickMode() {
        const map = getLeafletMap();
        if (!map) {
            showToastSafe('กรุณาเปิดหน้าแผนที่ SCADA เพื่อจิ้มเลือกตำแหน่งบนผัง');
            return;
        }
        stopPatrolMapPickMode();
        closeLinePatrolModal();
        state.patrolPickActive = true;
        const mapEl = document.getElementById('labeledInteractiveMap');
        mapEl?.classList.add('pea-patrol-pick-cursor');

        if (!document.getElementById('peaPatrolMapPickBanner') && mapEl?.parentElement) {
            const banner = document.createElement('div');
            banner.id = 'peaPatrolMapPickBanner';
            banner.className = 'absolute top-3 left-1/2 -translate-x-1/2 z-[520] bg-amber-500 text-slate-950 px-3.5 py-1.5 rounded-xl shadow-lg font-extrabold text-xs flex items-center gap-2';
            banner.innerHTML = `<span>แตะบนแผนที่ผังสายไฟเพื่อปักหมุดจุดเสี่ยงลาดตระเวน</span><button type="button" onclick="cancelPatrolMapPickMode()" class="px-2 py-0.5 bg-slate-900 text-white rounded-lg text-[11px] font-bold">ยกเลิก</button>`;
            if (typeof L !== 'undefined' && L.DomEvent) {
                L.DomEvent.disableClickPropagation(banner);
            }
            mapEl.parentElement.appendChild(banner);
        }

        const onceClick = (ev) => {
            if (!state.patrolPickActive) return;
            stopPatrolMapPickMode();
            const la = ev?.latlng?.lat, lo = ev?.latlng?.lng;
            ensureLinePatrolModalDom();
            if (isFinite(la) && isFinite(lo)) {
                const cInp = document.getElementById('peaPatrolCoordInput');
                if (cInp) cInp.value = `${la.toFixed(6)}, ${lo.toFixed(6)}`;
            }
            document.getElementById('peaLinePatrolModal')?.classList.remove('hidden');
            renderLinePatrolList();
        };
        state.patrolPickHandler = onceClick;
        map.once('click', onceClick);
    }

    function parseLatLonInput(rawStr) {
        const s = String(rawStr || '').trim();
        if (!s) return null;
        if (typeof window.deepParseCoords === 'function') {
            const c = window.deepParseCoords(s);
            if (c && isFinite(c.lat) && isFinite(c.lon)) return { lat: Number(c.lat.toFixed(6)), lon: Number(c.lon.toFixed(6)) };
        }
        const m = s.match(/(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{2,3}\.\d+)/);
        if (!m) return null;
        const la = parseFloat(m[1]), lo = parseFloat(m[2]);
        if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
        return { lat: Number(la.toFixed(6)), lon: Number(lo.toFixed(6)) };
    }

    async function saveLinePatrolDefect() {
        if (isViewerReadOnly()) {
            showToastSafe('บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหมุดจุดเสี่ยงได้');
            return;
        }
        const coordRaw = document.getElementById('peaPatrolCoordInput')?.value || '';
        const coord = parseLatLonInput(coordRaw);
        if (!coord) {
            showToastSafe('กรุณาระบุพิกัดจุดเสี่ยง (Lat, Lon) หรือกดปุ่มดึง GPS / แตะเลือกบนผัง');
            document.getElementById('peaPatrolCoordInput')?.focus();
            return;
        }

        const defectType = document.getElementById('peaPatrolTypeSelect')?.value || 'tree';
        const urgency = document.getElementById('peaPatrolUrgencySelect')?.value || 'medium';
        const feeder = String(document.getElementById('peaPatrolFeederInput')?.value || '').trim().toUpperCase();
        const poleOrEquip = String(document.getElementById('peaPatrolPoleInput')?.value || '').trim();
        const tempVal = parseFloat(document.getElementById('peaPatrolTempInput')?.value || '');
        const note = String(document.getElementById('peaPatrolNoteInput')?.value || '').trim();
        const linkedPinId = String(document.getElementById('peaPatrolLinkedPinIdInput')?.value || '').trim();
        const ownerGroup = getWriteBranchGroup();
        const nowIso = new Date().toISOString();

        const all = readShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL);
        const newId = state.patrolEditingId || ('ptl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
        const idx = all.findIndex((x) => x && x.id === newId);
        const existingRec = idx !== -1 ? all[idx] : null;
        const pendingDataUrl = state.patrolPendingPhotoDataUrl || '';
        const isNewBase64Photo = pendingDataUrl.startsWith('data:image/') && pendingDataUrl !== (existingRec?.photoDataUrl || '');

        const record = {
            id: newId,
            ownerGroup,
            defectType,
            urgency,
            feeder,
            poleOrEquip,
            tempC: isFinite(tempVal) && tempVal > 0 ? Number(tempVal.toFixed(1)) : null,
            lat: coord.lat,
            lon: coord.lon,
            linkedPinId,
            note,
            photoDataUrl: pendingDataUrl,
            photoDriveUrl: !pendingDataUrl ? '' : (isNewBase64Photo ? '' : (existingRec?.photoDriveUrl || '')),
            photoFileId: !pendingDataUrl ? '' : (isNewBase64Photo ? '' : (existingRec?.photoFileId || '')),
            status: existingRec?.status || 'open',
            reportedBy: existingRec?.reportedBy || getCurrentUserDisplay(),
            createdAt: existingRec?.createdAt || nowIso,
            updatedAt: nowIso
        };

        if (idx !== -1) all[idx] = { ...all[idx], ...record };
        else all.push(record);

        state.patrolSelectedIds.add(newId);
        await writeAndSyncShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL, all, ownerGroup);
        resetLinePatrolForm();
        renderLinePatrolList();
        renderPatrolMarkersOnMap();
        updateLiveOpsBadges();
        showToastSafe('บันทึกหมุดจุดเสี่ยงลาดตระเวนสายเรียบร้อยแล้ว');

        if (pendingDataUrl.startsWith('data:image/') && !record.photoDriveUrl && navigator.onLine !== false) {
            uploadOpsPhotoToDriveIfOnline(pendingDataUrl, ownerGroup, `ลาดตระเวน_${feeder || defectType}_${poleOrEquip || newId}`)
                .then(async (uploaded) => {
                    if (!uploaded?.driveUrl) return;
                    const latestAll = readShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL);
                    const tIdx = latestAll.findIndex((x) => x && x.id === newId && !x.deleted && !x._deleted);
                    if (tIdx === -1) return;
                    latestAll[tIdx] = {
                        ...latestAll[tIdx],
                        photoDriveUrl: uploaded.driveUrl,
                        photoFileId: uploaded.fileId || '',
                        updatedAt: new Date().toISOString()
                    };
                    await writeAndSyncShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL, latestAll, ownerGroup);
                    renderLinePatrolList();
                    renderPatrolMarkersOnMap();
                })
                .catch(() => {});
        }
    }

    async function deletePatrolDefect(defectId) {
        if (isViewerReadOnly()) return;
        confirmSafe('ยืนยันลบหมุดจุดเสี่ยงลาดตระเวนรายการนี้หรือไม่?', async () => {
            const all = readShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL);
            const idx = all.findIndex((x) => x && x.id === defectId);
            if (idx === -1) return;
            const grp = all[idx].ownerGroup || getWriteBranchGroup();
            all[idx] = { id: defectId, ownerGroup: grp, deleted: true, _deleted: true, updatedAt: new Date().toISOString() };
            state.patrolSelectedIds.delete(defectId);
            await writeAndSyncShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL, all, grp);
            renderLinePatrolList();
            renderPatrolMarkersOnMap();
            updateLiveOpsBadges();
            showToastSafe('ลบหมุดจุดเสี่ยงเรียบร้อยแล้ว');
        }, 'ยืนยันลบหมุดจุดเสี่ยง');
    }

    function togglePatrolSelectCheckbox(defectId, checked) {
        if (checked) state.patrolSelectedIds.add(defectId);
        else state.patrolSelectedIds.delete(defectId);
        const bdg = document.getElementById('peaPatrolSelectedCountBadge');
        if (bdg) bdg.textContent = `เลือกไว้ ${state.patrolSelectedIds.size} หมุด`;
    }

    function setPatrolStatusFilter(st) {
        state.patrolFilterStatus = st || 'open';
        renderLinePatrolList();
    }

    function setPatrolUrgencyFilter(urg) {
        state.patrolFilterUrgency = urg || 'all';
        renderLinePatrolList();
    }

    function getFilteredPatrolList() {
        return getScopedPatrolDefects(false).filter((d) => {
            if (state.patrolFilterStatus === 'open' && (d.status === 'scheduled' || d.status === 'resolved')) return false;
            if (state.patrolFilterStatus === 'scheduled' && d.status !== 'scheduled') return false;
            if (state.patrolFilterUrgency !== 'all' && d.urgency !== state.patrolFilterUrgency) return false;
            return true;
        });
    }

    function selectAllVisiblePatrolDefects() {
        const visible = getFilteredPatrolList();
        const allSelected = visible.length > 0 && visible.every((d) => state.patrolSelectedIds.has(d.id));
        visible.forEach((d) => {
            if (allSelected) state.patrolSelectedIds.delete(d.id);
            else state.patrolSelectedIds.add(d.id);
        });
        renderLinePatrolList();
    }

    function renderLinePatrolList() {
        const box = document.getElementById('peaPatrolDefectsListBox');
        if (!box) return;
        const Core = getCore();

        ['open', 'scheduled', 'all'].forEach((k) => {
            const btnId = k === 'open' ? 'peaPatrolTabOpen' : (k === 'scheduled' ? 'peaPatrolTabScheduled' : 'peaPatrolTabAll');
            const btn = document.getElementById(btnId);
            if (!btn) return;
            const act = state.patrolFilterStatus === k;
            btn.className = `px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition ${act ? 'bg-indigo-600 text-white shadow-sm' : 'text-indigo-900/75 hover:text-indigo-950 hover:bg-white/70'}`;
        });

        const toggleBtn = document.getElementById('btnTogglePatrolMapPins');
        if (toggleBtn) {
            toggleBtn.textContent = state.patrolLayerVisible ? 'หมุดบนผัง: เปิด' : 'หมุดบนผัง: ซ่อน';
            toggleBtn.className = `px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap shrink-0 transition ${state.patrolLayerVisible ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-slate-100 text-slate-600'}`;
        }

        const list = getFilteredPatrolList();
        // ล้าง id ที่ไม่อยู่แล้วออกจากชุดที่เลือก
        const allActiveIds = new Set(getScopedPatrolDefects(false).map((d) => d.id));
        Array.from(state.patrolSelectedIds).forEach((id) => {
            if (!allActiveIds.has(id)) state.patrolSelectedIds.delete(id);
        });

        const cntLbl = document.getElementById('peaPatrolListCountLabel');
        if (cntLbl) cntLbl.textContent = `รายการจุดเสี่ยง ${list.length} จุด`;
        const selBdg = document.getElementById('peaPatrolSelectedCountBadge');
        if (selBdg) selBdg.textContent = `เลือกไว้ ${state.patrolSelectedIds.size} หมุด`;

        if (list.length === 0) {
            box.innerHTML = `
                <div class="p-6 text-center rounded-xl border border-amber-200 bg-amber-50 text-amber-900 space-y-1">
                    <div class="font-extrabold text-amber-950">ยังไม่มีหมุดจุดเสี่ยงในตัวกรองนี้</div>
                    <div class="text-[11px]">กรอกข้อมูลด้านบน/ซ้าย หรือกด "แตะเลือกบนผัง" เพื่อปักหมุดกิ่งไม้ใกล้สาย ลูกถ้วยบิ่น รังนก หรือจุดร้อนผิดปกติ</div>
                </div>
            `;
            return;
        }

        box.innerHTML = list.map((d) => {
            const tMeta = Core?.PATROL_DEFECT_TYPES?.[d.defectType] || { labelTh: 'จุดเสี่ยงในแนวสาย' };
            const checked = state.patrolSelectedIds.has(d.id);
            const urgText = d.urgency === 'critical' ? 'ด่วนมาก' : (d.urgency === 'medium' ? 'ปานกลาง' : 'เฝ้าระวัง');
            const urgColor = d.urgency === 'critical' ? 'text-rose-700' : (d.urgency === 'medium' ? 'text-amber-800' : 'text-sky-800');
            const cardTone = checked
                ? 'border-indigo-400 bg-indigo-50'
                : (d.urgency === 'critical'
                    ? 'border-rose-200 bg-rose-50'
                    : (d.urgency === 'medium' ? 'border-amber-200 bg-amber-50' : 'border-sky-200 bg-sky-50'));
            const sId = escJsAttr(d.id);
            const photoSrc = d.photoDataUrl || d.photoDriveUrl || '';
            const thumb = photoSrc
                ? `<img src="${escHtml(photoSrc)}" alt="${escHtml(tMeta.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-thumb rounded-lg object-cover border border-amber-200 shrink-0">`
                : '';
            return `
                <div class="p-2.5 rounded-xl border ${cardTone} flex items-start gap-2.5 transition">
                    <input type="checkbox" aria-label="เลือกหมุด ${escHtml(tMeta.labelTh)}" ${checked ? 'checked' : ''} onchange="togglePatrolSelectCheckbox('${sId}', this.checked)" class="mt-1 w-4 h-4 accent-indigo-600 rounded shrink-0">
                    ${thumb}
                    <div class="flex-1 min-w-0 space-y-0.5">
                        <div class="flex flex-wrap items-center justify-between gap-1">
                            <span class="font-extrabold text-slate-900 truncate">${escHtml(tMeta.labelTh)}${d.poleOrEquip ? ` · ${escHtml(d.poleOrEquip)}` : ''}</span>
                            <span class="text-[11px] font-extrabold ${urgColor} pea-ops-num">${urgText}${d.tempC ? ` · ${Number(d.tempC)}°C` : ''}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 pea-ops-num">
                            ${d.feeder ? `วงจร ${escHtml(d.feeder)} · ` : ''}พิกัด ${Number(d.lat).toFixed(5)}, ${Number(d.lon).toFixed(5)} · โดย ${escHtml(d.reportedBy || '-')}
                            ${d.status === 'scheduled' ? ` · จัดเข้าแผน PM (${escHtml(d.pmDate || 'เรียบร้อย')})` : ''}
                        </div>
                        ${d.note ? `<div class="text-[11px] text-slate-800 break-words">${escHtml(d.note)}</div>` : ''}
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">
                        <button type="button" onclick="flyToScadaAuditTarget(${Number(d.lat)}, ${Number(d.lon)}, '${escJsAttr(d.linkedPinId || '')}')" class="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ดูจุด</button>
                        ${!isViewerReadOnly() ? `<button type="button" onclick="deletePatrolDefect('${sId}')" class="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ลบ</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    async function batchConvertSelectedPatrolToPmPlan() {
        if (isViewerReadOnly()) {
            showToastSafe('บัญชีผู้ชม (Viewer) ไม่สามารถสร้างแผน PM ได้');
            return;
        }
        const Core = getCore();
        if (!Core) return;

        const allActive = getScopedPatrolDefects(false);
        const selected = allActive.filter((d) => state.patrolSelectedIds.has(d.id));
        if (selected.length === 0) {
            showToastSafe('กรุณาติ๊กเลือกหมุดจุดเสี่ยงอย่างน้อย 1 จุดเพื่อสร้างแผน PM');
            return;
        }

        const dateIso = document.getElementById('peaPatrolPmDateInput')?.value || getTomorrowLocalIso();
        const timeSlot = document.getElementById('peaPatrolPmTimeSelect')?.value || '09:00 - 12:00 น.';
        const swMode = document.getElementById('peaPatrolPmSwitchingSelect')?.value || 'need_off';

        const draft = Core.aggregatePatrolDefectsToPmDraft(selected, {
            date: dateIso,
            timeSlot,
            requiresOutage: swMode !== 'hotline'
        });
        if (!draft) return;

        const ownerGroup = getWriteBranchGroup();
        let createdPlan = null;

        if (typeof window.createPmPlanFromLinePatrol !== 'function') {
            const lazyLoader = window.ensurePmCalendarLoaded || window.PeaLazyModules?.ensurePmCalendarLoaded;
            if (typeof lazyLoader === 'function') {
                try { await lazyLoader(false); } catch (e) {}
            }
        }

        if (typeof window.createPmPlanFromLinePatrol === 'function') {
            createdPlan = await window.createPmPlanFromLinePatrol({ ...draft, ownerGroup });
        } else {
            // Fallback กรณีโมดูลปฏิทิน PM ยังไม่ได้โหลดในหน้านั้น: เขียนลงโครงสร้าง elec_pm_calendar_plans_v1 โดยตรง
            const nowIso = new Date().toISOString();
            const fallbackRecord = {
                id: 'pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                title: draft.title,
                category: draft.category || 'patrol',
                pinColor: draft.pinColor || 'orange',
                switchingStatus: draft.switchingStatus || 'need_off',
                siteNotifyStatus: 'none',
                equipGroups22kV: [],
                equipGroups115kV: [],
                equipChain22kV: '',
                equipChain115kV: '',
                photoIds: draft.photoIds || [],
                oz: null,
                pub: false,
                pubNote: '',
                pubPlaces: '',
                pubLiveState: '',
                pubLiveEta: '',
                pubLiveAt: '',
                pubLiveNote: '',
                date: draft.date || dateIso,
                timeSlot: draft.timeSlot || timeSlot,
                notifyDaysBefore: draft.notifyDaysBefore || 3,
                repeatMonths: 0,
                alertMode: 'standard',
                customAlertTimes: [],
                alertBaselineAt: nowIso,
                createdAt: nowIso,
                linkedPinId: draft.linkedPinId || '',
                equipCode: draft.equipCode || '',
                feeder: draft.feeder || '',
                note: draft.note || '',
                lat: draft.lat,
                lon: draft.lon,
                gpsLink: draft.gpsLink || '',
                status: 'pending',
                ownerGroup,
                createdBy: getCurrentUserDisplay(),
                updatedBy: getCurrentUserDisplay(),
                updatedAt: nowIso
            };
            try {
                const existingPlans = JSON.parse(localStorage.getItem('elec_pm_calendar_plans_v1') || '[]');
                const arr = Array.isArray(existingPlans) ? existingPlans : [];
                arr.push(fallbackRecord);
                localStorage.setItem('elec_pm_calendar_plans_v1', JSON.stringify(arr));
                createdPlan = fallbackRecord;
            } catch (e) {}
        }

        if (!createdPlan) {
            showToastSafe('ไม่สามารถบันทึกแผน PM ได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน');
            return;
        }

        // อัปเดตสถานะหมุดจุดเสี่ยงที่ถูกรวบเข้าแผน PM แล้ว
        const allStored = readShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL);
        const selSet = new Set(selected.map((d) => d.id));
        const nowIso = new Date().toISOString();
        allStored.forEach((item) => {
            if (item && selSet.has(item.id)) {
                item.status = 'scheduled';
                item.pmPlanId = createdPlan.id;
                item.pmDate = dateIso;
                item.updatedAt = nowIso;
            }
        });
        state.patrolSelectedIds.clear();
        await writeAndSyncShardedRecords(STORAGE_KEY_PATROL, SHARD_PREFIX_PATROL, allStored, ownerGroup);

        renderLinePatrolList();
        renderPatrolMarkersOnMap();
        updateLiveOpsBadges();
        closeLinePatrolModal();
        showToastSafe(`รวบ ${selected.length} หมุดจุดเสี่ยง สร้างเป็นแผน PM วันที่ ${dateIso} สำเร็จ`);

        if (typeof window.openPmCalendarModal === 'function') {
            setTimeout(() => window.openPmCalendarModal(), 160);
        }
    }

    function togglePatrolMapMarkers() {
        state.patrolLayerVisible = !state.patrolLayerVisible;
        renderPatrolMarkersOnMap();
        renderLinePatrolList();
    }

    function renderPatrolMarkersOnMap() {
        const map = getLeafletMap();
        if (!map || typeof L === 'undefined') return;

        if (!state.patrolLayerGroup) {
            state.patrolLayerGroup = L.layerGroup();
        }
        state.patrolLayerGroup.clearLayers();

        if (!state.patrolLayerVisible) {
            if (map.hasLayer(state.patrolLayerGroup)) map.removeLayer(state.patrolLayerGroup);
            return;
        }
        if (!map.hasLayer(state.patrolLayerGroup)) {
            state.patrolLayerGroup.addTo(map);
        }

        const Core = getCore();
        const defects = getScopedPatrolDefects(false).filter((d) => d.status !== 'resolved');
        defects.forEach((d) => {
            const la = Number(d.lat), lo = Number(d.lon);
            if (!isFinite(la) || !isFinite(lo)) return;
            const bg = d.status === 'scheduled'
                ? '#4f46e5'
                : (d.urgency === 'critical' ? '#dc2626' : (d.urgency === 'medium' ? '#d97706' : '#0d9488'));
            const sym = d.defectType === 'thermo' ? '🌡' : (d.defectType === 'tree' ? '🌲' : '⚠');
            const icon = L.divIcon({
                className: '',
                html: `<div class="pea-patrol-map-pin" style="background:${bg};">${sym}</div>`,
                iconSize: [26, 26],
                iconAnchor: [13, 13]
            });
            const tMeta = Core?.PATROL_DEFECT_TYPES?.[d.defectType] || { labelTh: 'จุดเสี่ยงลาดตระเวน' };
            const sId = escJsAttr(d.id);
            const mk = L.marker([la, lo], { icon });
            mk.bindPopup(`
                <div style="font-family:'Prompt',sans-serif;min-width:220px;" class="space-y-1.5 text-xs">
                    <div class="font-extrabold text-slate-900">${escHtml(tMeta.labelTh)}</div>
                    <div class="text-[11px] text-slate-600 pea-ops-num">${d.feeder ? `วงจร ${escHtml(d.feeder)} · ` : ''}${d.poleOrEquip ? `${escHtml(d.poleOrEquip)} · ` : ''}${d.tempC ? `${Number(d.tempC)}°C` : ''}</div>
                    ${d.note ? `<div class="text-[11px] text-slate-700">${escHtml(d.note)}</div>` : ''}
                    ${(d.photoDataUrl || d.photoDriveUrl) ? `<img src="${escHtml(d.photoDataUrl || d.photoDriveUrl)}" alt="${escHtml(tMeta.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-popup-photo w-full object-cover rounded-lg border border-slate-200">` : ''}
                    <div class="pt-1 flex gap-1.5">
                        <button type="button" onclick="openLinePatrolAndSelect('${sId}')" class="flex-1 py-1.5 px-2 bg-indigo-600 text-white rounded-lg font-extrabold text-[10.5px]">จัดเข้าแผนดับไฟ PM</button>
                    </div>
                </div>
            `);
            mk.addTo(state.patrolLayerGroup);
        });
    }

    function openLinePatrolAndSelect(defectId) {
        if (defectId) state.patrolSelectedIds.add(defectId);
        getLeafletMap()?.closePopup?.();
        openLinePatrolModal();
    }

    // ------------------------------------------------------------------------
    // FEATURE 4: Live Weather Radar Layer Overlay on 22kV SCADA Map
    // ------------------------------------------------------------------------
    function loadRadarPrefs() {
        try {
            const p = JSON.parse(localStorage.getItem(STORAGE_KEY_RADAR_PREFS) || '{}');
            if (typeof p?.opacity === 'number' && p.opacity >= 0.2 && p.opacity <= 0.95) {
                state.radarOpacity = p.opacity;
            }
        } catch (e) {}
    }

    function saveRadarPrefs() {
        try {
            localStorage.setItem(STORAGE_KEY_RADAR_PREFS, JSON.stringify({ opacity: state.radarOpacity }));
        } catch (e) {}
    }

    function syncRadarToolbarButtonUI() {
        const btn = document.getElementById('btnToggleWeatherRadarLayer');
        if (!btn) return;
        btn.textContent = state.radarActive ? '🌧️ เรดาร์ฝนสด: เปิด' : '🌧️ เรดาร์ฝนสด: ปิด';
        btn.className = `bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition border whitespace-nowrap shrink-0 ${state.radarActive ? 'text-cyan-300 border-cyan-400/70' : 'text-slate-400 border-slate-600'}`;
    }

    function ensureRadarPane(map) {
        if (!map) return;
        if (!map.getPane('scadaWeatherRadarPane')) {
            const pane = map.createPane('scadaWeatherRadarPane');
            pane.style.zIndex = '355';
            pane.style.pointerEvents = 'none';
        }
    }

    function stopRadarPlayLoop() {
        if (state.radarPlayTimer) {
            clearInterval(state.radarPlayTimer);
            state.radarPlayTimer = null;
        }
    }

    function applyRadarFrameOnMap(frameIndex) {
        const map = getLeafletMap();
        if (!map || !state.radarActive || typeof L === 'undefined') return;
        if (!state.radarFrames.length) return;

        const safeIdx = Math.max(0, Math.min(state.radarFrames.length - 1, Number(frameIndex) || 0));
        state.radarFrameIdx = safeIdx;
        const frame = state.radarFrames[safeIdx];
        if (!frame || !frame.path) return;

        ensureRadarPane(map);
        const tileUrl = `${state.radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;

        if (state.radarTileLayer && state.radarTileLayer.__framePath === frame.path && map.hasLayer(state.radarTileLayer)) {
            state.radarTileLayer.setOpacity(state.radarOpacity);
        } else {
            const nextLayer = L.tileLayer(tileUrl, {
                pane: 'scadaWeatherRadarPane',
                opacity: state.radarOpacity,
                maxNativeZoom: 7,
                maxZoom: 20,
                crossOrigin: true,
                attribution: 'RainViewer'
            });
            nextLayer.__framePath = frame.path;
            nextLayer.addTo(map);
            if (state.radarTileLayer && map.hasLayer(state.radarTileLayer)) {
                map.removeLayer(state.radarTileLayer);
            }
            state.radarTileLayer = nextLayer;
        }
        renderWeatherRadarHudBar();
    }

    async function fetchRainViewerFrames(force = false) {
        if (!force && state.radarFrames.length > 0 && Date.now() - state.radarLastFetchedMs < 180000) {
            return true;
        }
        state.radarLoading = true;
        state.radarErrorMsg = '';
        renderWeatherRadarHudBar();
        try {
            const ctrl = new AbortController();
            const tm = setTimeout(() => ctrl.abort(), 7000);
            const res = await fetch(RAINVIEWER_API_URL, { signal: ctrl.signal, cache: 'no-store' });
            clearTimeout(tm);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const past = Array.isArray(data?.radar?.past) ? data.radar.past : [];
            const nowcast = Array.isArray(data?.radar?.nowcast) ? data.radar.nowcast.slice(0, 2) : [];
            const combined = [
                ...past.map((f) => ({ time: f.time, path: f.path, isForecast: false })),
                ...nowcast.map((f) => ({ time: f.time, path: f.path, isForecast: true }))
            ];
            if (!combined.length) throw new Error('ไม่มีเฟรมเรดาร์');
            state.radarHost = String(data?.host || 'https://tilecache.rainviewer.com').replace(/\/+$/, '');
            state.radarFrames = combined;
            state.radarLastFetchedMs = Date.now();
            // เริ่มที่เฟรมเวลาปัจจุบันล่าสุด (ท้ายสุดของ past)
            state.radarFrameIdx = Math.max(0, past.length - 1);
            state.radarLoading = false;
            return true;
        } catch (err) {
            state.radarLoading = false;
            state.radarErrorMsg = navigator.onLine
                ? 'เซิร์ฟเวอร์เรดาร์เมฆฝนตอบสนองช้า กรุณากดรีเฟรชอีกครั้ง'
                : 'ขณะนี้ออฟไลน์ ไม่สามารถโหลดภาพเรดาร์เมฆฝนสดได้';
            renderWeatherRadarHudBar();
            return false;
        }
    }

    function renderWeatherRadarHudBar() {
        const mapEl = document.getElementById('labeledInteractiveMap');
        let hud = document.getElementById('peaWeatherRadarHudBar');
        if (!state.radarActive || !mapEl?.parentElement) {
            hud?.remove();
            return;
        }
        if (!hud) {
            hud = document.createElement('div');
            hud.id = 'peaWeatherRadarHudBar';
            hud.className = 'absolute top-2.5 right-2.5 z-[440] bg-slate-900/95 text-white px-3 py-2 rounded-xl shadow-xl border border-slate-700 text-[11px] w-72 space-y-1.5';
            if (typeof L !== 'undefined' && L.DomEvent) {
                L.DomEvent.disableClickPropagation(hud);
                L.DomEvent.disableScrollPropagation(hud);
            }
            mapEl.parentElement.appendChild(hud);
        }

        const curFrame = state.radarFrames[state.radarFrameIdx] || null;
        const timeStr = curFrame
            ? `${formatRadarEpochTh(curFrame.time)}${curFrame.isForecast ? ' (พยากรณ์ล่วงหน้า)' : ' (เรดาร์สด)'}`
            : (state.radarLoading ? 'กำลังโหลดเรดาร์...' : 'รอสัญญาณ');

        hud.innerHTML = `
            <div class="flex items-center justify-between gap-2">
                <span class="font-extrabold text-cyan-300">เรดาร์กลุ่มเมฆฝนสด 22kV</span>
                <div class="flex items-center gap-1">
                    <button type="button" aria-label="รีเฟรชเรดาร์ฝน" onclick="refreshWeatherRadarLayer()" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[10px]">รีเฟรช</button>
                    <button type="button" aria-label="ปิดเรดาร์ฝน" onclick="toggleWeatherRadarLayer(false)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-700 text-slate-200 font-bold text-[10px]">ปิด</button>
                </div>
            </div>
            ${state.radarErrorMsg ? `<div class="text-[10.5px] text-amber-300">${escHtml(state.radarErrorMsg)}</div>` : `
                <div class="flex items-center gap-2">
                    <button type="button" onclick="toggleWeatherRadarPlay()" class="px-2 py-0.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[10.5px] whitespace-nowrap shrink-0">${state.radarPlayTimer ? 'หยุดเล่น' : 'เล่นวน'}</button>
                    <input type="range" aria-label="เลื่อนช่วงเวลาเรดาร์ฝน" min="0" max="${Math.max(0, state.radarFrames.length - 1)}" value="${state.radarFrameIdx}" oninput="scrubWeatherRadarFrame(this.value)" class="flex-1 accent-cyan-400">
                    <span class="pea-ops-num text-[10.5px] font-bold text-slate-200 shrink-0">${escHtml(timeStr)}</span>
                </div>
                <div class="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                    <span>ความเข้มเมฆ: <b class="pea-ops-num">${Math.round(state.radarOpacity * 100)}%</b></span>
                    <input type="range" aria-label="ความโปร่งใสเรดาร์ฝน" min="25" max="90" value="${Math.round(state.radarOpacity * 100)}" oninput="setWeatherRadarOpacityPct(this.value)" class="w-28 accent-cyan-400">
                </div>
            `}
        `;
    }

    async function toggleWeatherRadarLayer(forceState) {
        const map = getLeafletMap();
        const next = typeof forceState === 'boolean' ? forceState : !state.radarActive;
        state.radarActive = next;
        syncRadarToolbarButtonUI();

        if (!next) {
            stopRadarPlayLoop();
            if (map && state.radarTileLayer && map.hasLayer(state.radarTileLayer)) {
                map.removeLayer(state.radarTileLayer);
            }
            state.radarTileLayer = null;
            renderWeatherRadarHudBar();
            return false;
        }

        loadRadarPrefs();
        renderWeatherRadarHudBar();
        const ok = await fetchRainViewerFrames(false);
        if (ok && state.radarActive) {
            applyRadarFrameOnMap(state.radarFrameIdx);
        }
        return state.radarActive;
    }

    async function refreshWeatherRadarLayer() {
        const ok = await fetchRainViewerFrames(true);
        if (ok && state.radarActive) applyRadarFrameOnMap(state.radarFrameIdx);
    }

    function scrubWeatherRadarFrame(idxVal) {
        stopRadarPlayLoop();
        applyRadarFrameOnMap(Number(idxVal) || 0);
    }

    function toggleWeatherRadarPlay() {
        if (state.radarPlayTimer) {
            stopRadarPlayLoop();
            renderWeatherRadarHudBar();
            return;
        }
        if (state.radarFrames.length <= 1) return;
        state.radarPlayTimer = setInterval(() => {
            if (!state.radarActive || !getLeafletMap()) {
                stopRadarPlayLoop();
                return;
            }
            const nextIdx = (state.radarFrameIdx + 1) % state.radarFrames.length;
            applyRadarFrameOnMap(nextIdx);
        }, 850);
        renderWeatherRadarHudBar();
    }

    function setWeatherRadarOpacityPct(pctVal) {
        const op = Math.max(0.25, Math.min(0.9, (Number(pctVal) || 62) / 100));
        state.radarOpacity = op;
        saveRadarPrefs();
        if (state.radarTileLayer) state.radarTileLayer.setOpacity(op);
        renderWeatherRadarHudBar();
    }

    // ------------------------------------------------------------------------
    // FEATURE 5: Digital Shift Handover & Abnormal Normal-Open Alert
    // ------------------------------------------------------------------------
    function ensureShiftHandoverModalDom() {
        if (document.getElementById('peaShiftHandoverModal')) return;
        const modal = document.createElement('div');
        modal.id = 'peaShiftHandoverModal';
        modal.className = 'pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaShiftHandoverTitle');
        modal.innerHTML = `
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-teal-200 flex flex-col">
                <div class="pea-handover-header px-4 py-3 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 id="peaShiftHandoverTitle" class="font-extrabold text-sm text-white">สมุดส่งมอบกะดิจิทัล &amp; แจ้งเตือนผังจ่ายไฟไม่ปกติ (Shift Handover &amp; Abnormal N.O. Alert)</h3>
                        <p id="peaShiftHandoverSubTitle" class="text-[11px] text-teal-100 mt-0.5">สรุปป้าย LOTO ค้าง สวิตช์พ่วง N.O. ที่ยังสับจ่ายชั่วคราว และงานค้าง เพื่อให้กะถัดไปกดรับทราบ</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างส่งมอบกะ" onclick="closeShiftHandoverModal()" class="pea-ops-close-btn text-xl font-bold leading-none shrink-0">&times;</button>
                </div>
                <div id="peaShiftHandoverBody" class="pea-handover-body-bg p-4 overflow-y-auto flex-1 space-y-3.5 text-xs"></div>
                <div class="pea-handover-footer px-4 py-2.5 flex items-center justify-between gap-2">
                    <button type="button" id="btnBaselineNormalScadaGrid" onclick="captureCurrentGridAsNormalBaseline()" class="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition">ตั้งผังปัจจุบันเป็นค่าปกติ (Baseline)</button>
                    <button type="button" onclick="closeShiftHandoverModal()" class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs whitespace-nowrap shrink-0 ml-auto transition">ปิดหน้าต่าง</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    function openShiftHandoverModal() {
        ensureShiftHandoverModalDom();
        document.getElementById('btnBaselineNormalScadaGrid')?.classList.toggle('hidden', !canEditScadaSafe());
        document.getElementById('peaShiftHandoverModal')?.classList.remove('hidden');
        renderShiftHandoverModalBody();
    }

    function closeShiftHandoverModal() {
        document.getElementById('peaShiftHandoverModal')?.classList.add('hidden');
    }

    const SHIFT_HANDOVER_SLOTS = [
        'กะดึก (00:30 - 08:30 น.)',
        'กะเช้า (08:30 - 16:30 น.)',
        'กะเย็น (16:30 - 00:30 น.)'
    ];

    function detectCurrentShiftName(nowMs = Date.now()) {
        const bkk = new Date(nowMs + 7 * 3600 * 1000);
        const totalMin = (bkk.getUTCHours() * 60) + bkk.getUTCMinutes();
        if (totalMin >= 30 && totalMin < 510) return SHIFT_HANDOVER_SLOTS[0];
        if (totalMin >= 510 && totalMin < 990) return SHIFT_HANDOVER_SLOTS[1];
        return SHIFT_HANDOVER_SLOTS[2];
    }

    function buildAutoHandoverSummaryText(gridAbnormal) {
        const lines = [];
        if (gridAbnormal.activeLotos.length > 0) {
            lines.push(`ป้าย LOTO ยังไม่ปลด (${gridAbnormal.activeLotos.length} จุด): ${gridAbnormal.activeLotos.map((x) => `${x.name} [${x.reason}]`).join(', ')}`);
        }
        if (gridAbnormal.abnormalSwitches.length > 0) {
            lines.push(`สวิตช์ผิดจากผังปกติ (${gridAbnormal.abnormalSwitches.length} จุด): ${gridAbnormal.abnormalSwitches.map((x) => `${x.name} (${x.badgeTh})`).join(', ')}`);
        }
        if (gridAbnormal.trippedDevices.length > 0) {
            lines.push(`อุปกรณ์ทริป/ฟิวส์ขาดค้าง (${gridAbnormal.trippedDevices.length} จุด): ${gridAbnormal.trippedDevices.map((x) => x.name).join(', ')}`);
        }
        if (gridAbnormal.pendingJobs.length > 0) {
            lines.push(`ใบงานค้างส่งต่อ (${gridAbnormal.pendingJobs.length} งาน): ${gridAbnormal.pendingJobs.slice(0, 4).map((j) => j.title).join(', ')}`);
        }
        if (lines.length === 0) {
            lines.push('ผังวงจรจ่ายไฟ 22kV อยู่ในสภาพปกติ ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง N.O. สับค้าง');
        }
        return lines.join('\n');
    }

    async function captureCurrentGridAsNormalBaseline() {
        if (!canEditScadaSafe()) {
            showToastSafe('โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถบันทึกค่าผังปกติได้');
            return;
        }
        const hooks = getScadaHooks();
        if (typeof hooks?.commitPinsUpdate !== 'function') {
            showToastSafe('กรุณาเปิดหน้าแผนที่ SCADA เพื่อตั้งค่าผังปกติ');
            return;
        }
        confirmSafe(
            'ยืนยันบันทึกสถานะสวิตช์ (สับ N.C. / ปลด N.O.) ทั้งหมดในสาขาปัจจุบันให้เป็น "ค่าผังจ่ายไฟปกติ (Normal Baseline)" หรือไม่?\n(สวิตช์ที่ติดป้าย LOTO หรือทริปอยู่จะถูกข้ามเพื่อความปลอดภัย)',
            async () => {
                const grp = getActiveBranchGroup();
                let count = 0;
                await hooks.commitPinsUpdate((pins) => {
                    pins.forEach((p) => {
                        if (!p || !p.scadaNode) return;
                        if (grp && p.ownerGroup && String(p.ownerGroup).trim() !== grp) return;
                        const t = String(p.scadaNode.t || '').toUpperCase();
                        if (!['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DF'].includes(t)) return;
                        if (p.scadaNode.loto || p.scadaNode.st === 'F') return;
                        p.scadaNode.normSt = p.scadaNode.st === 'O' ? 'O' : 'C';
                        p.updatedAt = bumpPinUpdatedIso(p);
                        count++;
                    });
                    return count > 0;
                }, `บันทึกค่าสถานะผังปกติ (Baseline) สำเร็จ ${count} สวิตช์`);
                renderShiftHandoverModalBody();
                updateLiveOpsBadges();
            },
            'บันทึกค่าผังจ่ายไฟปกติ'
        );
    }

    async function setSingleSwitchNormalBaseline(pinId, normState) {
        if (!canEditScadaSafe()) return;
        const hooks = getScadaHooks();
        if (typeof hooks?.commitPinsUpdate !== 'function') return;
        const cleanNorm = (normState === 'O' || normState === 'C') ? normState : '';
        await hooks.commitPinsUpdate((pins) => {
            const tg = pins.find((p) => p && p.id === pinId);
            if (!tg || !tg.scadaNode) return false;
            if (cleanNorm) tg.scadaNode.normSt = cleanNorm;
            else delete tg.scadaNode.normSt;
            tg.updatedAt = bumpPinUpdatedIso(tg);
            return true;
        }, cleanNorm === 'O' ? 'ตั้งเป็นจุดแบ่งเขตปกติปลด (Normal-Open) แล้ว' : 'ตั้งเป็นสวิตช์ปกติสับ (Normal-Closed) แล้ว');
        renderShiftHandoverModalBody();
        updateLiveOpsBadges();
    }

    async function submitShiftHandoverLog() {
        if (isViewerReadOnly()) {
            showToastSafe('บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกส่งมอบกะได้');
            return;
        }
        const shiftLabel = document.getElementById('peaHandoverShiftSelect')?.value || detectCurrentShiftName();
        const note = String(document.getElementById('peaHandoverNoteTextarea')?.value || '').trim();
        if (!note) {
            showToastSafe('กรุณาระบุรายละเอียดส่งมอบกะ');
            document.getElementById('peaHandoverNoteTextarea')?.focus();
            return;
        }
        const sum = computeCurrentGridSummary();
        const ab = sum.gridAbnormal;
        const ownerGroup = getWriteBranchGroup();
        const nowIso = new Date().toISOString();

        const record = {
            id: 'shf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            ownerGroup,
            shiftLabel,
            outgoingUser: getCurrentUserDisplay(),
            note,
            lotoCount: ab.activeLotos.length,
            abnormalSwitchCount: ab.abnormalSwitches.length,
            pendingJobCount: ab.pendingJobs.length,
            snapshotItems: [
                ...ab.activeLotos.map((x) => `LOTO: ${x.name} (${x.reason})`),
                ...ab.abnormalSwitches.map((x) => `${x.badgeTh}: ${x.name}`),
                ...ab.trippedDevices.map((x) => `ทริปค้าง: ${x.name}`)
            ].slice(0, 15),
            ackBy: '',
            ackAt: '',
            createdAt: nowIso,
            updatedAt: nowIso
        };

        const all = readShardedRecords(STORAGE_KEY_HANDOVER, SHARD_PREFIX_HANDOVER);
        all.push(record);
        await writeAndSyncShardedRecords(STORAGE_KEY_HANDOVER, SHARD_PREFIX_HANDOVER, all, ownerGroup);
        renderShiftHandoverModalBody();
        updateLiveOpsBadges();
        showToastSafe('บันทึกส่งมอบกะเรียบร้อยแล้ว รอกะถัดไปกดรับทราบ');
    }

    async function acknowledgeShiftHandover(handoverId) {
        if (isViewerReadOnly()) {
            showToastSafe('บัญชีผู้ชม (Viewer) ไม่สามารถกดรับมอบกะได้');
            return;
        }
        const all = readShardedRecords(STORAGE_KEY_HANDOVER, SHARD_PREFIX_HANDOVER);
        const idx = all.findIndex((x) => x && x.id === handoverId);
        if (idx === -1) return;
        const nowIso = new Date().toISOString();
        all[idx] = {
            ...all[idx],
            ackBy: getCurrentUserDisplay(),
            ackAt: nowIso,
            updatedAt: nowIso
        };
        const grp = all[idx].ownerGroup || getWriteBranchGroup();
        await writeAndSyncShardedRecords(STORAGE_KEY_HANDOVER, SHARD_PREFIX_HANDOVER, all, grp);
        renderShiftHandoverModalBody();
        updateLiveOpsBadges();
        showToastSafe('ยืนยันรับทราบการรับมอบกะเรียบร้อยแล้ว');
    }

    function copyShiftHandoverToLine() {
        const shiftLabel = document.getElementById('peaHandoverShiftSelect')?.value || detectCurrentShiftName();
        const note = String(document.getElementById('peaHandoverNoteTextarea')?.value || '').trim();
        const grp = getActiveBranchGroup() || 'ทุกสาขา';
        const text = `สรุปส่งมอบกะ (${grp})\nรอบเวร: ${shiftLabel}\nผู้ส่งเวร: ${getCurrentUserDisplay()}\nเวลา: ${formatBkkStamp(Date.now())}\n----------------\n${note}`;
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(() => showToastSafe('คัดลอกข้อความส่งมอบกะสำหรับวางใน LINE แล้ว')).catch(() => {});
        }
    }

    function renderShiftHandoverModalBody() {
        const body = document.getElementById('peaShiftHandoverBody');
        if (!body) return;

        const sum = computeCurrentGridSummary();
        const ab = sum.gridAbnormal;
        const logs = getScopedHandoverLogs();
        const hasMap = Boolean(getLeafletMap());
        const grpLabel = getActiveBranchGroup() || 'ทุกสาขา';

        const subTitle = document.getElementById('peaShiftHandoverSubTitle');
        if (subTitle) {
            subTitle.textContent = `สังกัด: ${grpLabel} · ตรวจสอบสถานะผังจ่ายไฟ ป้าย LOTO และรายการส่งต่อเวรแบบเรียลไทม์`;
        }

        const kpiStrip = `
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pea-ops-num">
                <div class="p-3 rounded-xl border ${ab.activeLotos.length > 0 ? 'bg-rose-50 border-rose-300' : 'bg-emerald-50 border-emerald-200'}">
                    <div class="text-[11px] font-bold ${ab.activeLotos.length > 0 ? 'text-rose-900' : 'text-emerald-900'}">ป้ายล็อก LOTO ค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.activeLotos.length > 0 ? 'text-rose-700' : 'text-emerald-700'}">${ab.activeLotos.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.abnormalSwitches.length > 0 ? 'bg-amber-50 border-amber-300' : 'bg-teal-50 border-teal-200'}">
                    <div class="text-[11px] font-bold ${ab.abnormalSwitches.length > 0 ? 'text-amber-950' : 'text-teal-900'}">สวิตช์พ่วง N.O./N.C. ผิดปกติ</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.abnormalSwitches.length > 0 ? 'text-amber-700' : 'text-teal-700'}">${ab.abnormalSwitches.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.trippedDevices.length > 0 ? 'bg-orange-50 border-orange-300' : 'bg-sky-50 border-sky-200'}">
                    <div class="text-[11px] font-bold ${ab.trippedDevices.length > 0 ? 'text-orange-900' : 'text-sky-900'}">อุปกรณ์ทริป/ฟิวส์ขาดค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.trippedDevices.length > 0 ? 'text-orange-700' : 'text-sky-800'}">${ab.trippedDevices.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.pendingJobs.length > 0 ? 'bg-indigo-50 border-indigo-200' : 'bg-purple-50 border-purple-200'}">
                    <div class="text-[11px] font-bold ${ab.pendingJobs.length > 0 ? 'text-indigo-950' : 'text-purple-900'}">ใบงานซ่อมไฟค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.pendingJobs.length > 0 ? 'text-indigo-700' : 'text-purple-800'}">${ab.pendingJobs.length} งาน</div>
                </div>
            </div>
        `;

        const abnormalCards = [];
        ab.activeLotos.forEach((lt) => {
            abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-rose-300 bg-rose-50 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-rose-950">ป้าย LOTO ยังไม่ปลด · ${escHtml(lt.name)} (${escHtml(lt.feeder)})</div>
                        <div class="text-[11px] text-rose-800 truncate">"${escHtml(lt.reason)}" · ผู้แขวน: ${escHtml(lt.lotoBy)} · ${escHtml(lt.lotoAt)}</div>
                    </div>
                    ${hasMap ? `<button type="button" onclick="flyToScadaAuditTarget(${Number(lt.lat)}, ${Number(lt.lon)}, '${escJsAttr(lt.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-rose-100 text-rose-900 border border-rose-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>` : ''}
                </div>
            `);
        });

        ab.abnormalSwitches.forEach((sw) => {
            abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-amber-300 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-amber-950">${escHtml(sw.badgeTh)} · ${escHtml(sw.name)} (${escHtml(sw.feeder)})</div>
                        <div class="text-[11px] text-amber-900">${escHtml(sw.detailTh)}${sw.swBy !== '-' ? ` · สั่งล่าสุดโดย ${escHtml(sw.swBy)} (${escHtml(sw.swAt)})` : ''}</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${(hasMap && canEditScadaSafe() && sw.kind === 'TIE_PARALLEL_CLOSED') ? `<button type="button" onclick="setSingleSwitchNormalBaseline('${escJsAttr(sw.pinId)}', 'O')" class="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">บันทึกเป็นจุด N.O.</button>` : ''}
                        ${hasMap ? `<button type="button" onclick="flyToScadaAuditTarget(${Number(sw.lat)}, ${Number(sw.lon)}, '${escJsAttr(sw.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-bold text-[11px] whitespace-nowrap transition">ดูบนผัง</button>` : ''}
                    </div>
                </div>
            `);
        });

        ab.trippedDevices.forEach((tr) => {
            abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-orange-300 bg-orange-50 flex items-center justify-between gap-2">
                    <div>
                        <div class="font-extrabold text-orange-900">ทริป/ฟิวส์ขาดค้าง · ${escHtml(tr.name)} (${escHtml(tr.feeder)})</div>
                        <div class="text-[11px] text-orange-900">อัปเดตล่าสุดโดย ${escHtml(tr.swBy)} · ${escHtml(tr.swAt)}</div>
                    </div>
                    ${hasMap ? `<button type="button" onclick="flyToScadaAuditTarget(${Number(tr.lat)}, ${Number(tr.lon)}, '${escJsAttr(tr.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-orange-100 text-orange-900 border border-orange-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>` : ''}
                </div>
            `);
        });

        const gridStatusSection = abnormalCards.length > 0
            ? `<div class="space-y-2"><div class="font-extrabold text-rose-950">รายการผังจ่ายไฟไม่ปกติ &amp; ป้ายความปลอดภัยที่ต้องส่งต่อกะถัดไป</div>${abnormalCards.join('')}</div>`
            : `<div class="pea-handover-normal-box p-3.5 rounded-xl font-bold">ผังวงจรจ่ายไฟอยู่ในสถานะปกติ — ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง (Tie Switch / N.O.) สับจ่ายชั่วคราวค้างอยู่</div>`;

        const defaultShift = detectCurrentShiftName();
        const autoSummary = buildAutoHandoverSummaryText(ab);

        const logsHtml = logs.length === 0
            ? `<div class="p-4 text-center rounded-xl border border-teal-200 bg-teal-50 text-teal-900 font-semibold">ยังไม่มีบันทึกสมุดส่งมอบกะในสังกัดนี้</div>`
            : logs.slice(0, 12).map((lg) => {
                const isAcked = Boolean(lg.ackAt);
                const sHid = escJsAttr(lg.id);
                return `
                    <div class="p-3 rounded-xl border ${isAcked ? 'border-emerald-200 bg-emerald-50' : 'border-amber-300 bg-amber-50'} space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <span class="font-extrabold ${isAcked ? 'text-teal-950' : 'text-amber-950'}">${escHtml(lg.shiftLabel)}</span>
                                <span class="text-slate-600"> · ผู้ส่งเวร ${escHtml(lg.outgoingUser)} · </span>
                                <span class="pea-ops-num text-slate-500">${escHtml(formatBkkStamp(lg.createdAt))}</span>
                            </div>
                            ${isAcked
                                ? `<span class="text-[11px] font-extrabold text-emerald-800 pea-ops-num">รับทราบแล้วโดย ${escHtml(lg.ackBy)} (${escHtml(formatBkkStamp(lg.ackAt))})</span>`
                                : `<button type="button" onclick="acknowledgeShiftHandover('${sHid}')" class="pea-handover-ack-btn px-3 py-1.5 rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0 transition">รับทราบการรับมอบกะ</button>`}
                        </div>
                        <div class="text-slate-800 whitespace-pre-line leading-relaxed">${escHtml(lg.note)}</div>
                    </div>
                `;
            }).join('');

        body.innerHTML = `
            ${kpiStrip}
            ${gridStatusSection}
            <div class="pea-handover-form-box p-3.5 rounded-xl space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-teal-950">ลงบันทึกส่งมอบกะใหม่</span>
                    <select id="peaHandoverShiftSelect" aria-label="เลือกรอบกะส่งมอบงาน" class="px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white font-bold text-teal-950 text-xs">
                        ${SHIFT_HANDOVER_SLOTS.map((sh) => `<option value="${sh}" ${sh === defaultShift ? 'selected' : ''}>${sh}</option>`).join('')}
                    </select>
                </div>
                <textarea id="peaHandoverNoteTextarea" rows="3" class="w-full p-2.5 rounded-xl border border-teal-300 bg-white text-slate-800 leading-relaxed">${escHtml(autoSummary)}</textarea>
                <div class="flex flex-wrap items-center justify-end gap-2">
                    <button type="button" onclick="copyShiftHandoverToLine()" class="pea-handover-line-btn px-3.5 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">คัดลอกส่ง LINE</button>
                    ${!isViewerReadOnly() ? `<button type="button" onclick="submitShiftHandoverLog()" class="pea-handover-save-btn px-4 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">บันทึกส่งมอบกะ</button>` : ''}
                </div>
            </div>
            <div class="space-y-2">
                <div class="font-extrabold text-teal-950">ประวัติสมุดส่งมอบกะล่าสุด</div>
                ${logsHtml}
            </div>
        `;
    }

    // ------------------------------------------------------------------------
    // Enhance SCADA Pin Popup with Fuse Rating Badge, Abnormal N.O. Badge & Patrol Pinning
    // ------------------------------------------------------------------------
    function enhanceScadaPinPopupWithOps(pinId, popupPanelEl) {
        if (!pinId || !popupPanelEl || popupPanelEl.querySelector('.pea-ops-pin-suite-box')) return;
        const Core = getCore();
        if (!Core) return;
        const pins = getScopedScadaPins();
        const pin = pins.find((p) => p && p.id === pinId);
        if (!pin) return;

        const nd = pin.scadaNode || {};
        const eqT = String(nd.t || '').toUpperCase();
        const curSt = String(nd.st || 'C').toUpperCase();
        const normSt = (nd.normSt === 'O' || nd.normSt === 'C') ? nd.normSt : '';
        const fuseRaw = Core.extractPinFuseRaw(pin);
        const kva = Core.extractPinTransformerKva(pin);
        const rec = kva > 0 ? Core.recommendFuseForTransformerKva(kva) : null;
        const sPid = escJsAttr(pin.id);

        const parts = [];

        // แจ้งเตือนสวิตช์ผิดจากผังปกติ N.O. / N.C.
        if (normSt && normSt !== curSt && ['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DF'].includes(eqT)) {
            parts.push(`
                <div class="p-1.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 font-bold text-[10px]">
                    ผิดจากผังปกติ: จุดนี้ตั้งค่าปกติเป็น "${normSt === 'O' ? 'ปลดแบ่งเขต (N.O.)' : 'สับจ่ายไฟ (N.C.)'}" กรุณาอย่าลืมคืนสภาพหลังเสร็จงาน
                </div>
            `);
        }

        // แสดงพิกัดฟิวส์ประจำจุด DF / หม้อแปลงเด่นชัดสำหรับช่างดูบนมือถือตอนกลางคืน + ปุ่มคำนวณหม้อแปลงอัตโนมัติ
        if (eqT === 'DF' || eqT === 'TR' || fuseRaw) {
            const quickFuses = ['6K', '10K', '15K', '25K', '30K', '40K', '50K', '40T'];
            const selOpts = `<option value="">-- ระบุเบอร์ฟิวส์ --</option>` +
                (Core.FUSE_LINK_PRESETS || quickFuses).map((f) => `<option value="${f}" ${fuseRaw === f ? 'selected' : ''}>ฟิวส์ ${f}</option>`).join('') +
                (fuseRaw && !(Core.FUSE_LINK_PRESETS || quickFuses).includes(fuseRaw) ? `<option value="${escHtml(fuseRaw)}" selected>ฟิวส์ ${escHtml(fuseRaw)}</option>` : '');
            const autoSummary = pin?.scadaNode?.autoMainlineFuse && pin?.scadaNode?.autoFuseSummary
                ? String(pin.scadaNode.autoFuseSummary)
                : '';

            parts.push(`
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
                    <div class="flex items-center justify-between gap-1">
                        <span class="font-extrabold text-[10.5px]">พิกัดฟิวส์ลิ้งประจำจุด${kva ? ` (${kva} kVA)` : ''}:</span>
                        <span class="pea-ops-num font-extrabold text-xs ${fuseRaw ? 'text-rose-700' : 'text-slate-500'}">${escHtml(fuseRaw || 'ยังไม่ระบุ')}</span>
                    </div>
                    ${autoSummary ? `<div class="text-[9.5px] text-teal-800 font-semibold pea-ops-num">ปรับตามหม้อแปลงอัตโนมัติ: ${escHtml(autoSummary)}</div>` : ''}
                    ${rec ? `<div class="text-[9.5px] text-teal-800 font-semibold pea-ops-num">เกณฑ์มาตรฐาน ${kva} kVA: แนะนำฟิวส์ ${escHtml(rec.recFuse)}</div>` : ''}
                    ${canEditScadaSafe() ? `
                        <div class="flex items-center gap-1 pt-0.5">
                            <select aria-label="เลือกพิกัดฟิวส์ประจำจุด" onchange="saveQuickPinFuseAndKva('${sPid}', this.value)" class="flex-1 min-w-0 px-2 py-1 rounded bg-white border border-amber-300 font-bold text-[10.5px] text-slate-900">${selOpts}</select>
                            <button type="button" onclick="openPinMainlineFuseCalcModal('${sPid}', false)" class="px-2 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[10px] whitespace-nowrap shrink-0 transition">🧮 คำนวณหม้อแปลง</button>
                        </div>
                    ` : ''}
                </div>
            `);
        }

        // เชื่อมผลตรวจวัดโหลดหม้อแปลง (Overload >= 80% / Unbalance >= 20%) แสดงเตือนบนหมุดแผนที่ + ส่งเข้าแผน PM 1 คลิก
        const matchedTxAlert = findMatchingTxLoadAlertForPin(pin);
        if (matchedTxAlert) {
            const sAlertKey = escJsAttr(matchedTxAlert.key);
            const isCritLoad = Number(matchedTxAlert.loadPct) >= 100 || Number(matchedTxAlert.unbPct) >= 30;
            parts.push(`
                <div class="p-2 rounded-lg border ${isCritLoad ? 'bg-rose-50 border-rose-400 text-rose-950' : 'bg-orange-50 border-orange-300 text-orange-950'} space-y-1">
                    <div class="flex items-center justify-between gap-1 text-[10.5px] font-extrabold">
                        <span>แจ้งเตือนโหลดหม้อแปลง (${escHtml(matchedTxAlert.peaNo || pin.name || '-')})</span>
                        <span class="pea-ops-num">${Number(matchedTxAlert.loadPct || 0).toFixed(1)}% · Unb ${Number(matchedTxAlert.unbPct || 0).toFixed(1)}%</span>
                    </div>
                    <div class="text-[9.5px] opacity-90">${escHtml(matchedTxAlert.reasonTh || 'โหลดสูงหรือเฟสไม่สมดุล ควรตรวจสอบบาลานซ์เฟส')}</div>
                    ${!isViewerReadOnly() ? `
                        <button type="button" onclick="if(window.createPmPlanFromTxAlertKey) window.createPmPlanFromTxAlertKey('${sAlertKey}')" class="w-full py-1 px-2 rounded bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-[10px] transition">
                            📅 ส่งเข้าแผน PM บำรุงรักษาหม้อแปลง
                        </button>
                    ` : ''}
                </div>
            `);
        }

        if (!isViewerReadOnly()) {
            parts.push(`
                <button type="button" onclick="openLinePatrolForScadaPin('${sPid}')" class="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] transition">
                    ปักหมุดจุดเสี่ยงลาดตระเวน / กล้องความร้อน ที่จุดนี้
                </button>
            `);
        }

        if (parts.length > 0) {
            const box = document.createElement('div');
            box.className = 'pea-ops-pin-suite-box space-y-1.5 pt-1';
            box.innerHTML = parts.join('');
            popupPanelEl.appendChild(box);
        }
    }

    // ------------------------------------------------------------------------
    // Bootstrap & Event Listeners
    // ------------------------------------------------------------------------
    function bootstrapScadaOpsSuite() {
        injectSuiteStyles();
        injectScadaToolbarButtons();
        injectIndexHeaderButtons();
        updateLiveOpsBadges();
        setTimeout(() => {
            injectScadaToolbarButtons();
            injectIndexHeaderButtons();
            updateLiveOpsBadges();
            renderPatrolMarkersOnMap();
        }, 450);

        window.addEventListener('storage', (ev) => {
            if (!ev.key || [
                'elec_labeled_places_list',
                STORAGE_KEY_PATROL,
                STORAGE_KEY_HANDOVER,
                TECH_LOC_MAP_KEY,
                'elec_app_current_group'
            ].includes(ev.key)) {
                scheduleLiveOpsBadgesRefresh();
            }
        });

        window.addEventListener('resize', () => {
            if (state.pendingRefreshOnVisible && !isOpsFrameHiddenInParent()) {
                scheduleLiveOpsBadgesRefresh();
            }
        });

        window.addEventListener('online', () => {
            flushPendingOpsShards();
        });
        setTimeout(() => {
            if (navigator.onLine !== false) {
                flushPendingOpsShards();
            }
        }, 2500);

        document.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
                if (state.patrolPickActive) {
                    stopPatrolMapPickMode();
                    return;
                }
                closeScadaEngAuditModal();
                closeLinePatrolModal();
                closeShiftHandoverModal();
                closePinMainlineFuseCalcModal();
            }
        });
    }

    // ------------------------------------------------------------------------
    // FEATURE 5: Mainline 22kV Fuse Calculator for Pin ("พิกัดฟิวส์ลิ้งประจำจุด")
    // Auto-calculates from downstream SCADA TR pins + added transformers & auto-shifts fuse size
    // ------------------------------------------------------------------------
    const TX_KVA_PRESET_OPTIONS = [
        { kva: 30, phase: 1, label: '30 kVA (1 เฟส)' },
        { kva: 50, phase: 3, label: '50 kVA (3 เฟส)' },
        { kva: 100, phase: 3, label: '100 kVA (3 เฟส)' },
        { kva: 160, phase: 3, label: '160 kVA (3 เฟส)' },
        { kva: 250, phase: 3, label: '250 kVA (3 เฟส)' },
        { kva: 315, phase: 3, label: '315 kVA (3 เฟส)' },
        { kva: 400, phase: 3, label: '400 kVA (3 เฟส)' },
        { kva: 500, phase: 3, label: '500 kVA (3 เฟส)' },
        { kva: 630, phase: 3, label: '630 kVA (3 เฟส)' },
        { kva: 800, phase: 3, label: '800 kVA (3 เฟส)' },
        { kva: 1000, phase: 3, label: '1000 kVA (3 เฟส)' },
        { kva: 1250, phase: 3, label: '1250 kVA (3 เฟส)' },
        { kva: 1500, phase: 3, label: '1500 kVA (3 เฟส)' },
        { kva: 2000, phase: 3, label: '2000 kVA (3 เฟส)' },
        { kva: 2500, phase: 3, label: '2500 kVA (3 เฟส)' }
    ];

    const fuseCalcState = {
        pinId: '',
        fromNodeModal: false,
        topoItems: [],
        manualRows: [],
        multiplier: 1.5,
        autoUpgradeOnTopoAdd: true
    };

    function findMatchingTxLoadAlertForPin(pin) {
        if (!pin) return null;
        try {
            const raw = localStorage.getItem('elec_tx_load_alerts_map');
            if (!raw) return null;
            const mapObj = JSON.parse(raw);
            if (!mapObj || typeof mapObj !== 'object') return null;
            const pid = String(pin.id || '').trim();
            if (pid && mapObj[`pin:${pid}`]) return { key: `pin:${pid}`, ...mapObj[`pin:${pid}`] };
            const hay = `${pin.name || ''} ${pin.note || ''} ${pin?.scadaNode?.id || ''}`.toUpperCase();
            for (const [k, rec] of Object.entries(mapObj)) {
                if (!rec || rec.resolved) continue;
                const pea = String(rec.peaNo || '').trim().toUpperCase();
                if (pea && pea.length >= 4 && hay.includes(pea)) {
                    return { key: k, ...rec };
                }
            }
        } catch (e) {}
        return null;
    }

    function ensurePinMainlineFuseModalDom() {
        if (document.getElementById('peaPinMainlineFuseModal')) return;
        const modal = document.createElement('div');
        modal.id = 'peaPinMainlineFuseModal';
        modal.className = 'pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center p-3 backdrop-blur-sm';
        modal.style.zIndex = '10070';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaPinMainlineFuseModalTitle');
        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90dvh] overflow-hidden border border-amber-300 flex flex-col text-xs">
                <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 id="peaPinMainlineFuseModalTitle" class="font-extrabold text-sm truncate">🧮 คำนวณหม้อแปลงหาฟิวส์เมนไลน์ 22kV ประจำจุด</h3>
                        <p id="peaPinMainlineFusePinSubtitle" class="text-[11px] text-amber-200 truncate mt-0.5">-</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างคำนวณฟิวส์" onclick="closePinMainlineFuseCalcModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none px-1.5">&times;</button>
                </div>
                <div class="p-4 space-y-3.5 overflow-y-auto flex-1">
                    <div id="peaPinFuseTopoSection" class="p-3 rounded-xl bg-teal-50/80 border border-teal-200 space-y-1.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-extrabold text-teal-950">หม้อแปลงปลายทางในผัง SCADA ใต้จุดนี้</span>
                            <span id="peaPinFuseTopoCountBadge" class="font-extrabold text-teal-800 pea-ops-num">0 ลูก</span>
                        </div>
                        <div id="peaPinFuseTopoList" class="text-[11px] text-teal-900 space-y-1"></div>
                    </div>

                    <div class="space-y-2">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-extrabold text-slate-800">รายการหม้อแปลงที่จ่ายผ่านจุดนี้ (เพิ่ม/ปรับขนาดได้ทันที)</span>
                            <button type="button" id="btnAddPinFuseTxRow" onclick="addPinFuseCalcTxRow(100, 1)" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[11px] whitespace-nowrap shrink-0 transition">+ เพิ่มหม้อแปลง</button>
                        </div>
                        <div id="peaPinFuseManualRowsWrap" class="space-y-2"></div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                            <label for="peaPinFuseMultInput" class="block font-bold text-slate-700 mb-1">ตัวคูณเผื่อกระแส (Inrush Multiplier)</label>
                            <input type="number" id="peaPinFuseMultInput" step="0.1" min="1.0" max="4.0" value="1.5" oninput="onPinFuseMultiplierChange(this.value)" class="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-900 pea-ops-num">
                        </div>
                        <label class="flex items-start gap-2 cursor-pointer select-none pt-1 sm:pt-4">
                            <input type="checkbox" id="peaPinFuseAutoTopoChk" checked onchange="onPinFuseAutoTopoToggle(this.checked)" class="mt-0.5 w-4 h-4 accent-teal-600 rounded">
                            <span class="text-[11px] font-bold text-slate-800 leading-snug">ขยับขนาดฟิวส์อัตโนมัติเมื่อมีหม้อแปลงเพิ่มในผัง</span>
                        </label>
                    </div>

                    <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2 pea-ops-num">
                        <div class="flex items-center justify-between gap-2">
                            <div>
                                <div class="text-[11px] font-bold text-amber-900">ขนาดฟิวส์เมนไลน์ 22kV ที่คำนวณได้ (Type K)</div>
                                <div id="peaPinFuseSummaryLine" class="text-[11px] text-slate-600 mt-0.5">รวม 0 ลูก (0 kVA) · กระแสรวม 0.00 A</div>
                            </div>
                            <div id="peaPinFuseCalculatedBadge" class="text-2xl font-extrabold text-rose-700 tracking-tight">-</div>
                        </div>
                    </div>
                </div>
                <div class="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                    <button type="button" onclick="closePinMainlineFuseCalcModal()" class="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold">ปิด</button>
                    <button type="button" id="btnApplyPinMainlineFuse" onclick="applyCalculatedMainlineFuseToPin()" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold shadow whitespace-nowrap">✅ ใส่ช่องพิกัดฟิวส์ลิ้งประจำจุด</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    function renderPinFuseManualRowsDom() {
        const wrap = document.getElementById('peaPinFuseManualRowsWrap');
        if (!wrap) return;
        if (fuseCalcState.manualRows.length === 0) {
            wrap.innerHTML = `<div class="p-2.5 rounded-xl border border-dashed border-slate-300 text-center text-slate-500 text-[11px]">ยังไม่มีหม้อแปลงที่ระบุเพิ่ม กดปุ่ม "+ เพิ่มหม้อแปลง" ด้านบนเพื่อคำนวณและขยับขนาดฟิวส์อัตโนมัติ</div>`;
            return;
        }
        wrap.innerHTML = fuseCalcState.manualRows.map((row, idx) => {
            const opts = TX_KVA_PRESET_OPTIONS.map((opt) =>
                `<option value="${opt.kva}:${opt.phase}" ${(Number(row.kva) === opt.kva && Number(row.phase || (opt.kva === 30 ? 1 : 3)) === opt.phase) ? 'selected' : ''}>${opt.label}</option>`
            ).join('');
            return `
                <div class="flex items-center gap-2 p-2 rounded-xl bg-white border border-slate-200">
                    <select aria-label="เลือกขนาดหม้อแปลงแถวที่ ${idx + 1}" onchange="updatePinFuseCalcTxRow(${idx}, 'kvaPhase', this.value)" class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800">
                        ${opts}
                    </select>
                    <div class="flex items-center gap-1 shrink-0">
                        <span class="text-[11px] text-slate-500 font-semibold">จำนวน</span>
                        <input type="number" aria-label="จำนวนหม้อแปลงแถวที่ ${idx + 1}" min="1" max="50" value="${Math.max(1, Number(row.qty) || 1)}" oninput="updatePinFuseCalcTxRow(${idx}, 'qty', this.value)" class="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-extrabold text-slate-900 pea-ops-num">
                        <span class="text-[11px] text-slate-500">ลูก</span>
                    </div>
                    <button type="button" aria-label="ลบหม้อแปลงแถวที่ ${idx + 1}" onclick="removePinFuseCalcTxRow(${idx})" class="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-extrabold shrink-0">✕</button>
                </div>
            `;
        }).join('');
    }

    function computeCurrentModalFuseResult() {
        const Core = getCore();
        const combined = [
            ...fuseCalcState.topoItems,
            ...fuseCalcState.manualRows
        ];
        if (Core?.calculateMainlineFuse22kV) {
            return Core.calculateMainlineFuse22kV(combined, fuseCalcState.multiplier, 'K');
        }
        return { totalKva: 0, totalUnits: 0, fullLoadAmps: 0, inrushAmps: 0, multiplier: fuseCalcState.multiplier || 1.5, fuseCode: '', exceededMax: false };
    }

    function syncCalculatedFuseIntoOpenNodeModal(calcRes) {
        if (!fuseCalcState.fromNodeModal) return;
        const activeModalPinId = document.getElementById('scadaModalPinId')?.value || '';
        if (fuseCalcState.pinId && activeModalPinId && activeModalPinId !== fuseCalcState.pinId) return;
        const fuseInp = document.getElementById('scadaModalFuseInput');
        const hintEl = document.getElementById('scadaModalAutoFuseHint');
        if (fuseInp && calcRes?.fuseCode && !calcRes.exceededMax) {
            fuseInp.value = calcRes.fuseCode;
        }
        if (hintEl) {
            if (calcRes?.fuseCode && !calcRes.exceededMax) {
                const summary = `หม้อแปลง ${calcRes.totalUnits} ลูก (${calcRes.totalKva} kVA, x${calcRes.multiplier}) ➔ ${calcRes.fuseCode}`;
                hintEl.textContent = `⚡ ปรับฟิวส์อัตโนมัติตามหม้อแปลง: ${summary}`;
                hintEl.classList.remove('hidden');
            } else {
                hintEl.classList.add('hidden');
            }
        }
    }

    function recalculatePinMainlineFuseLive() {
        const res = computeCurrentModalFuseResult();
        const badgeEl = document.getElementById('peaPinFuseCalculatedBadge');
        const sumEl = document.getElementById('peaPinFuseSummaryLine');
        const applyBtn = document.getElementById('btnApplyPinMainlineFuse');
        if (badgeEl) {
            badgeEl.textContent = res.totalKva > 0 ? (res.exceededMax ? '> 200K' : res.fuseCode) : '-';
        }
        if (sumEl) {
            const fla = Number(res.fullLoadAmps ?? res.totalCurrentAmp ?? 0);
            const inrush = Number(res.inrushAmps ?? res.inrushCurrentAmp ?? 0);
            sumEl.textContent = res.totalKva > 0
                ? `รวม ${res.totalUnits} ลูก (${res.totalKva.toLocaleString()} kVA) · กระแส ${fla.toFixed(2)} A · เผื่อ x${res.multiplier} = ${inrush.toFixed(2)} A`
                : 'รวม 0 ลูก (0 kVA) · เลือกหรือเพิ่มหม้อแปลงเพื่อคำนวณพิกัดฟิวส์อัตโนมัติ';
        }
        if (applyBtn) {
            applyBtn.disabled = !(res.totalKva > 0 && !res.exceededMax);
            applyBtn.classList.toggle('opacity-50', !(res.totalKva > 0 && !res.exceededMax));
        }
        if (res.totalKva > 0 && !res.exceededMax) {
            syncCalculatedFuseIntoOpenNodeModal(res);
        }
        return res;
    }

    function openPinMainlineFuseCalcModal(pinId, fromNodeModal = false) {
        ensurePinMainlineFuseModalDom();
        const Core = getCore();
        const pins = getAllStoredPinsRaw();
        const effPinId = String(pinId || document.getElementById('scadaModalPinId')?.value || '').trim();
        const targetPin = pins.find((p) => p && String(p.id) === effPinId) || null;
        const nd = targetPin?.scadaNode || {};

        fuseCalcState.pinId = effPinId;
        fuseCalcState.fromNodeModal = Boolean(fromNodeModal);
        fuseCalcState.multiplier = (Number(nd.txCalcMult) >= 1 && Number(nd.txCalcMult) <= 4)
            ? Number(nd.txCalcMult)
            : (parseFloat(localStorage.getItem('fuse_multiplier') || '1.5') || 1.5);
        fuseCalcState.autoUpgradeOnTopoAdd = nd.autoMainlineFuse !== false;

        const topoFound = (effPinId && Core?.collectDownstreamTransformersForPin)
            ? Core.collectDownstreamTransformersForPin(pins, effPinId)
            : [];
        fuseCalcState.topoItems = topoFound;

        if (Array.isArray(nd.txCalcItems) && nd.txCalcItems.length > 0) {
            fuseCalcState.manualRows = nd.txCalcItems.map((it) => ({
                kva: Number(it.kva) || 100,
                phase: Number(it.phase) === 1 ? 1 : (Number(it.kva) === 30 ? 1 : 3),
                qty: Math.max(1, parseInt(it.qty, 10) || 1)
            }));
        } else if (topoFound.length === 0) {
            const modalKva = parseInt(document.getElementById('scadaModalKvaSelect')?.value || '0', 10) || Number(nd.kva) || 100;
            fuseCalcState.manualRows = [{
                kva: modalKva > 0 ? modalKva : 100,
                phase: modalKva === 30 ? 1 : 3,
                qty: 1
            }];
        } else {
            fuseCalcState.manualRows = [];
        }

        const subEl = document.getElementById('peaPinMainlineFusePinSubtitle');
        if (subEl) {
            subEl.textContent = targetPin
                ? `จุดติดตั้ง: ${targetPin.name || targetPin.id} (${nd.fd || 'ไม่ระบุวงจร'})`
                : 'คำนวณขนาดฟิวส์เมนไลน์ 22kV จากโหลดหม้อแปลงรวม';
        }
        const topoBadge = document.getElementById('peaPinFuseTopoCountBadge');
        const topoList = document.getElementById('peaPinFuseTopoList');
        if (topoBadge) topoBadge.textContent = `${topoFound.length} ลูก`;
        if (topoList) {
            topoList.innerHTML = topoFound.length > 0
                ? topoFound.map((t) => `<div class="flex items-center justify-between gap-2 bg-white/80 px-2.5 py-1 rounded-lg border border-teal-200/80"><span class="font-semibold truncate">☋ ${escHtml(t.name)}</span><span class="font-extrabold pea-ops-num shrink-0">${t.kva} kVA (${t.phase} เฟส)</span></div>`).join('')
                : `<div class="text-teal-700/80">ไม่พบหมุด TR ปลายทางที่ลากสายต่อใต้จุดนี้ (สามารถกด "+ เพิ่มหม้อแปลง" ด้านล่างเพื่อคำนวณได้เลย)</div>`;
        }

        const multInp = document.getElementById('peaPinFuseMultInput');
        if (multInp) multInp.value = String(fuseCalcState.multiplier);
        const autoChk = document.getElementById('peaPinFuseAutoTopoChk');
        if (autoChk) autoChk.checked = fuseCalcState.autoUpgradeOnTopoAdd;

        renderPinFuseManualRowsDom();
        recalculatePinMainlineFuseLive();
        document.getElementById('peaPinMainlineFuseModal')?.classList.remove('hidden');
    }

    function closePinMainlineFuseCalcModal() {
        document.getElementById('peaPinMainlineFuseModal')?.classList.add('hidden');
    }

    function addPinFuseCalcTxRow(defaultKva = 100, defaultQty = 1) {
        const kva = Number(defaultKva) || 100;
        fuseCalcState.manualRows.push({
            kva,
            phase: kva === 30 ? 1 : 3,
            qty: Math.max(1, parseInt(defaultQty, 10) || 1)
        });
        renderPinFuseManualRowsDom();
        recalculatePinMainlineFuseLive();
    }

    function removePinFuseCalcTxRow(idx) {
        if (idx >= 0 && idx < fuseCalcState.manualRows.length) {
            fuseCalcState.manualRows.splice(idx, 1);
            renderPinFuseManualRowsDom();
            recalculatePinMainlineFuseLive();
        }
    }

    function updatePinFuseCalcTxRow(idx, field, val) {
        const row = fuseCalcState.manualRows[idx];
        if (!row) return;
        if (field === 'kvaPhase') {
            const [kStr, pStr] = String(val || '100:3').split(':');
            row.kva = Number(kStr) || 100;
            row.phase = Number(pStr) === 1 ? 1 : 3;
        } else if (field === 'qty') {
            row.qty = Math.max(1, Math.min(50, parseInt(val, 10) || 1));
        }
        recalculatePinMainlineFuseLive();
    }

    function onPinFuseMultiplierChange(val) {
        const m = parseFloat(val);
        if (!isNaN(m) && m >= 1.0 && m <= 4.0) {
            fuseCalcState.multiplier = Number(m.toFixed(2));
            recalculatePinMainlineFuseLive();
        }
    }

    function onPinFuseAutoTopoToggle(checked) {
        fuseCalcState.autoUpgradeOnTopoAdd = Boolean(checked);
    }

    async function applyCalculatedMainlineFuseToPin() {
        const res = recalculatePinMainlineFuseLive();
        if (!res || res.totalKva <= 0) {
            showToastSafe('กรุณาเพิ่มหม้อแปลงอย่างน้อย 1 ลูกก่อนนำไปใช้');
            return;
        }
        if (res.exceededMax || !res.fuseCode) {
            showToastSafe('กระแสเกินพิกัดฟิวส์ลิ้ง 200K กรุณาพิจารณาใช้เบรกเกอร์/รีคลอสเซอร์');
            return;
        }

        const summary = `หม้อแปลง ${res.totalUnits} ลูก (${res.totalKva} kVA, x${res.multiplier}) ➔ ${res.fuseCode}`;
        syncCalculatedFuseIntoOpenNodeModal(res);

        const cleanManual = fuseCalcState.manualRows.map((r) => ({
            kva: Number(r.kva) || 100,
            phase: Number(r.phase) === 1 ? 1 : 3,
            qty: Math.max(1, parseInt(r.qty, 10) || 1)
        }));

        if (fuseCalcState.pinId && canEditScadaSafe()) {
            const hooks = getScadaHooks();
            const mutatePin = (pins) => {
                const tg = pins.find((p) => p && String(p.id) === fuseCalcState.pinId);
                if (!tg) return false;
                if (!tg.scadaNode) tg.scadaNode = { t: 'DF', st: 'C', col: '#10b981' };
                tg.scadaNode.fuse = res.fuseCode;
                tg.scadaNode.autoMainlineFuse = Boolean(fuseCalcState.autoUpgradeOnTopoAdd);
                tg.scadaNode.txCalcItems = cleanManual;
                tg.scadaNode.txCalcMult = fuseCalcState.multiplier;
                tg.scadaNode.autoFuseSummary = summary;
                tg.updatedAt = bumpPinUpdatedIso(tg);
                return true;
            };
            if (typeof hooks?.commitPinsUpdate === 'function') {
                await hooks.commitPinsUpdate(mutatePin, `ตั้งค่าพิกัดฟิวส์ลิ้งประจำจุดเป็น ${res.fuseCode} เรียบร้อยแล้ว`);
            } else {
                const pins = getAllStoredPinsRaw();
                if (mutatePin(pins)) {
                    localStorage.setItem('elec_labeled_places_list', JSON.stringify(pins));
                    showToastSafe(`ตั้งค่าพิกัดฟิวส์ลิ้งประจำจุดเป็น ${res.fuseCode} เรียบร้อยแล้ว`);
                }
            }
            renderScadaEngAuditModalBody();
            updateLiveOpsBadges();
        } else {
            showToastSafe(`ใส่ค่าฟิวส์ ${res.fuseCode} ในช่องพิกัดฟิวส์ลิ้งประจำจุดแล้ว`);
        }
        closePinMainlineFuseCalcModal();
    }

    Object.assign(window, {
        openScadaEngAuditModal,
        closeScadaEngAuditModal,
        switchScadaEngAuditTab,
        onScadaEngAuditSearchInput,
        toggleFuseAuditOnlyIssues,
        fixSinglePhaseAnomaly,
        autoFixAllPhaseAnomalies,
        saveQuickPinFuseAndKva,
        renderScadaEngAuditModalBody,
        flyToScadaAuditTarget: flyToMapLocation,
        openLinePatrolModal,
        openLinePatrolForScadaPin,
        openLinePatrolAndSelect,
        closeLinePatrolModal,
        onPatrolTypeSelectChange,
        onPatrolPhotoFileSelected,
        resetLinePatrolForm,
        fillPatrolCurrentGps,
        startPatrolMapPickMode,
        cancelPatrolMapPickMode: stopPatrolMapPickMode,
        saveLinePatrolDefect,
        deletePatrolDefect,
        togglePatrolSelectCheckbox,
        setPatrolStatusFilter,
        setPatrolUrgencyFilter,
        selectAllVisiblePatrolDefects,
        batchConvertSelectedPatrolToPmPlan,
        togglePatrolMapMarkers,
        renderPatrolMarkersOnMap,
        toggleWeatherRadarLayer,
        refreshWeatherRadarLayer,
        scrubWeatherRadarFrame,
        toggleWeatherRadarPlay,
        setWeatherRadarOpacityPct,
        openShiftHandoverModal,
        closeShiftHandoverModal,
        captureCurrentGridAsNormalBaseline,
        setSingleSwitchNormalBaseline,
        submitShiftHandoverLog,
        acknowledgeShiftHandover,
        copyShiftHandoverToLine,
        openPinMainlineFuseCalcModal,
        closePinMainlineFuseCalcModal,
        addPinFuseCalcTxRow,
        removePinFuseCalcTxRow,
        updatePinFuseCalcTxRow,
        onPinFuseMultiplierChange,
        onPinFuseAutoTopoToggle,
        applyCalculatedMainlineFuseToPin,
        __peaOpsEnhancePinPopup: enhanceScadaPinPopupWithOps,
        __peaOpsRefreshAll: scheduleLiveOpsBadgesRefresh
    });

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', bootstrapScadaOpsSuite);
    } else {
        bootstrapScadaOpsSuite();
    }
})();
