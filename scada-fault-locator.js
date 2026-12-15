// ============================================================================
// ⚡ PEA SMART GRID — HIGH-PRECISION LINE DISTANCE CALCULATOR v3.6.2 (scada-fault-locator.js)
// ระบบอิมพีแดนซ์ 22kV + คิดสาย UG ในสถานี 150 ม. ทุกวงจร + Hybrid CB/RC ต้นทางจ่ายไฟ
// + อัปเกรดเชิงลึก v3.6.2: Pass-Through Tripped ('F') Devices + Bonus Scoring, Single-Winner
//   Connected Feeder Root, Downstream-Only FI Clamping, Raw-Grid Sandbox Read & Direct Calib Sync
// พาทที่ 1 / 2 : Config, GMT+7 Helpers, 40-Branch Calib Sync, 22kV Symmetrical Physics & Graph Engine
// ============================================================================
(function () {
    'use strict';

    const FAULT_BRIDGE_CH = 'pea_scada_fault_locator_v1';
    const FAULT_PKT_KEY = 'elec_scada_fault_locator_pkt';
    const HANDLED_PKT_SESSION_KEY = 'elec_scada_handled_fault_pkt_ts';
    const FAULT_PREF_KEY = 'elec_scada_22kv_fault_calc_prefs_v3';
    const FEEDER_CALIB_KEY = 'elec_scada_22kv_feeder_calib_v1';
    const CLOUD_CALIB_PREFIX = '__FAULT_CALIB__';
    const STORAGE_KEY_LABELS = 'elec_labeled_places_list';
    const STORAGE_KEY_DELETED = 'elec_deleted_labeled_places_map';
    const STORAGE_KEY_TECH_LOC = 'elec_tech_locations_map';
    const SHORT_LINK_CACHE_KEY = 'elec_resolved_shortlinks_cache_v2';
    const SHORT_URL_REGEX = /(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/[A-Za-z0-9_-]+(?:\?[^\s"'<>]*)?/i;

    const SWITCHABLE_TYPES = new Set(['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DF', 'GEN']);
    const MAIN_TRUNK_ANCHOR_TYPES = new Set(['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'GEN']);

    const DEFAULT_BUS_KV = 22.6; // แรงดันบัสจ่ายไฟจริงเฉลี่ยหน้าสถานีไฟฟ้า กฟภ. (22.5 - 22.8 kV)
    const DEFAULT_STATION_UG_METERS = 150; // สายเคเบิลใต้ดิน (UG 240 ตร.มม.) ภายในสถานีออกสู่ Riser Pole 150 เมตร ทุกวงจรจ่ายไฟ
    const OVERHEAD_SAG_FACTOR = 1.035; // ชดเชยระยะสายตกท้องช้างและช่วงโค้งเสา (+3.5%)
    const UG_SLACK_FACTOR = 1.025; // ชดเชยสายเคเบิลมุดดินขึ้นเสา Riser (+2.5%)

    const PEA_22KV_CABLES = {
        SAC185: { key: 'SAC185', label: 'สายเมนหุ้มฉนวน 185 ตร.มม.', short: 'SAC 185', r1: 0.164, x1: 0.345, r0: 0.312, x0: 1.560, isUg: false },
        AAC185: { key: 'AAC185', label: 'สายเมนเปลือย 185 ตร.มม.', short: 'AAC 185', r1: 0.159, x1: 0.378, r0: 0.307, x0: 1.620, isUg: false },
        SAC120: { key: 'SAC120', label: 'สายขนาด 120 ตร.มม.', short: 'SAC 120', r1: 0.253, x1: 0.362, r0: 0.401, x0: 1.595, isUg: false },
        SAC95:  { key: 'SAC95',  label: 'สายกิ่งหลักหุ้มฉนวน 95 ตร.มม.', short: 'SAC 95', r1: 0.320, x1: 0.372, r0: 0.468, x0: 1.615, isUg: false },
        AAC95:  { key: 'AAC95',  label: 'สายกิ่งหลักเปลือย 95 ตร.มม.', short: 'AAC 95', r1: 0.312, x1: 0.398, r0: 0.460, x0: 1.648, isUg: false },
        SAC50:  { key: 'SAC50',  label: 'สายกิ่งย่อยหุ้มฉนวน 50 ตร.มม.', short: 'SAC 50', r1: 0.603, x1: 0.398, r0: 0.751, x0: 1.665, isUg: false },
        AAC50:  { key: 'AAC50',  label: 'สายกิ่งย่อยเปลือย 50 ตร.มม.', short: 'AAC 50', r1: 0.592, x1: 0.422, r0: 0.740, x0: 1.695, isUg: false },
        SAC35:     { key: 'SAC35',     label: 'สายซอยย่อย 35 ตร.มม.', short: 'SAC 35', r1: 0.868, x1: 0.415, r0: 1.016, x0: 1.710, isUg: false },
        UG240:     { key: 'UG240',     label: 'สายเคเบิลใต้ดิน 22kV 240 ตร.มม.', short: 'UG 240', r1: 0.125, x1: 0.118, r0: 0.395, x0: 0.360, isUg: true },
        AAC400:    { key: 'AAC400',    label: 'สายส่ง 115kV เปลือย 400 ตร.มม. (795 MCM AAC)', short: 'AAC 400 (115kV)', r1: 0.077, x1: 0.372, r0: 0.225, x0: 1.520, isUg: false, is115Kv: true },
        ACSR380:   { key: 'ACSR380',   label: 'สายส่ง 115kV แกนเหล็ก 380 ตร.มม. (795 MCM ACSR)', short: 'ACSR 380 (115kV)', r1: 0.076, x1: 0.378, r0: 0.228, x0: 1.535, isUg: false, is115Kv: true },
        ACSR240:   { key: 'ACSR240',   label: 'สายส่ง 115kV แกนเหล็ก 240 ตร.มม. (477 MCM ACSR)', short: 'ACSR 240 (115kV)', r1: 0.120, x1: 0.392, r0: 0.272, x0: 1.565, isUg: false, is115Kv: true },
        UG400_115: { key: 'UG400_115', label: 'สายเคเบิลใต้ดิน 115kV 400 ตร.มม. (XLPE)', short: 'UG 400 (115kV)', r1: 0.063, x1: 0.135, r0: 0.245, x0: 0.395, isUg: true, is115Kv: true }
    };

    const PEA_SOURCE_BUS_PRESETS = {
        SUB_50MVA:  { label: 'หม้อแปลงสถานี 50 MVA', rs1: 0.05, xs1: 1.48, rs0: 0.06, xs0: 1.42 },
        SUB_25MVA:  { label: 'หม้อแปลงสถานี 25 MVA', rs1: 0.10, xs1: 2.52, rs0: 0.12, xs0: 2.45 },
        SUB_STRONG: { label: 'สถานีขนานหม้อแปลงใหญ่', rs1: 0.03, xs1: 0.96, rs0: 0.04, xs0: 0.95 },
        IDEAL_ZERO: { label: 'ไม่คิดอิมพีแดนซ์สถานี', rs1: 0.01, xs1: 0.15, rs0: 0.02, xs0: 0.25 }
    };

    const DEFAULT_AMP_HINT_TEXT = '💡 กรอกกระแส (A) หรือระยะรีเลย์ (กม.) • คิดรวมสาย UG ในสถานี 150 ม. ให้ทุกวงจรจ่ายไฟอัตโนมัติ';

    const safeSessionGet = (k) => { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } };
    const safeSessionSet = (k, v) => { try { window.sessionStorage.setItem(k, v); } catch (e) {} };
    const escapeRe = (s) => String(s ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escHtml = (s) => String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const escJsAttr = (s) => escHtml(
        String(s ?? '')
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/\r/g, '\\r')
            .replace(/\n/g, '\\n')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029')
    );
    const getSafePostOrigin = () => (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';

    function parseFaultDateMs(rawVal) {
        if (!rawVal || rawVal === true) return 0;
        if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
        const s = String(rawVal).trim();
        if (!s || s === '-') return 0;
        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
        if (th) {
            let d = parseInt(th[1], 10) || 1, m = parseInt(th[2], 10) || 1, yr = parseInt(th[3], 10) || 2569;
            if (m > 12 && d <= 12) { const tmp = d; d = m; m = tmp; }
            if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
            else if (yr > 2400) yr -= 543;
            const ms = Date.UTC(yr, m - 1, d, parseInt(th[4] || '0', 10), parseInt(th[5] || '0', 10), parseInt(th[6] || '0', 10)) - (7 * 3600 * 1000);
            if (!isNaN(ms) && ms > 0) return ms;
        }
        const t = new Date(s).getTime();
        return isNaN(t) ? 0 : t;
    }

    let faultBc = null;
    try { if ('BroadcastChannel' in window) faultBc = new BroadcastChannel(FAULT_BRIDGE_CH); } catch (e) {}

    let capturedMap = null;
    let faultLayerGroup = null;
    let panelOpen = false;
    let calibDrawerOpen = false;
    let lastFaultResult = null;
    let selectedFaultCandidateIdx = 0;
    let lastEditedMetric = 'auto'; // 'km' | 'amp' | 'auto'
    let incomingReporterCoords = null;
    const excludedNotPassIds = new Set();
    let lastActiveScopeKey = '';
    let lastKnownLoggedState = false;
    let activePacketApplySeq = 0;
    let lastHandledPktTs = parseInt(safeSessionGet(HANDLED_PKT_SESSION_KEY) || '0', 10) || 0;
    let lastClearedPktTs = 0;

    // ========================================================================
    // 1. ระบบจัดเก็บค่าตั้งต้น, อิมพีแดนซ์สาย UG สถานี 150 ม. & ซิงค์สเกล 40 กฟส.
    // ========================================================================
    function rawGetFault(key) {
        const Core = window.PeaCore;
        return Core && typeof Core.rawStorageGet === 'function' ? Core.rawStorageGet(key) : localStorage.getItem(key);
    }

    function normGrpRaw(raw) {
        if (typeof window.normalizePeaGroupName === 'function') return window.normalizePeaGroupName(raw) || '';
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }

    function normGrp(raw) {
        return normGrpRaw(raw) || 'กฟส.บึง';
    }

    function getPinOwnerGroup(pin) {
        if (pin?.ownerGroup && String(pin.ownerGroup).trim()) return normGrp(pin.ownerGroup);
        if (pin?.ownerUser && typeof window.getUserGroupName === 'function') {
            const g = window.getUserGroupName(pin.ownerUser);
            if (g) return normGrp(g);
        }
        return 'กฟส.บึง';
    }

    function getCurrentBranchForCalib() {
        let curGrp = '';
        try {
            curGrp = (typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') ||
                     rawGetFault('elec_app_current_group') || '';
        } catch (e) {}
        return normGrp(curGrp);
    }

    function getFaultApiUrlForGroup(groupName) {
        const Core = window.PeaCore;
        const cleanGrp = normGrpRaw(groupName);
        if (cleanGrp) {
            if (typeof window.getApiUrlForGroup === 'function') {
                const u = String(window.getApiUrlForGroup(cleanGrp) || '').trim();
                if (u) return u;
            }
            if (typeof Core?.getWorkerUrlForGroupFromCache === 'function') {
                const w = String(Core.getWorkerUrlForGroupFromCache(cleanGrp) || '').trim();
                if (w) return w;
            }
        }
        return (
            (typeof window.getActiveCloudApiUrl === 'function' ? window.getActiveCloudApiUrl(false) : '') ||
            rawGetFault('elec_cloud_user_api_url') ||
            rawGetFault('elec_cloud_api_url') ||
            window.CLOUD_API_URL ||
            ''
        ).trim();
    }

    function getFaultAuthPayloadFields() {
        const authUser = String(rawGetFault('elec_app_current_user') || '').trim();
        const tokenVal = String(
            rawGetFault('elec_app_session_token') ||
            rawGetFault('elec_app_auth_token') ||
            rawGetFault('elec_tech_session_token') ||
            ''
        ).trim();
        return { authUser, authToken: tokenVal, sessionToken: tokenVal };
    }

    function loadCalcPrefs() {
        const defaults = {
            faultType: 'LL',
            cableKey: 'SAC185',
            sourceKey: 'SUB_50MVA',
            busKv: DEFAULT_BUS_KV,
            rfOhm: 0,
            autoLateral: true,
            stationUg: true
        };
        try {
            const legacy = JSON.parse(localStorage.getItem('elec_scada_22kv_fault_calc_prefs_v1') || '{}') || {};
            const cur = JSON.parse(localStorage.getItem(FAULT_PREF_KEY) || '{}') || {};
            const merged = Object.assign(defaults, legacy, cur);
            if (!PEA_22KV_CABLES[merged.cableKey] || PEA_22KV_CABLES[merged.cableKey].is115Kv) {
                merged.cableKey = 'SAC185';
            }
            merged.rfOhm = 0;
            return merged;
        } catch (e) {
            return defaults;
        }
    }

    function saveCalcPrefs(patch) {
        try {
            const next = Object.assign(loadCalcPrefs(), patch || {});
            delete next.rfOhm;
            localStorage.setItem(FAULT_PREF_KEY, JSON.stringify(next));
        } catch (e) {}
    }

    function getStationExitUgVector(ugMeters = DEFAULT_STATION_UG_METERS) {
        const km = Math.max(0, (Number(ugMeters) || 0) / 1000);
        const ug = PEA_22KV_CABLES.UG240;
        return {
            km,
            meters: Math.round(km * 1000),
            r1: ug.r1 * km,
            x1: ug.x1 * km,
            r0: ug.r0 * km,
            x0: ug.x0 * km
        };
    }

    function computeEffectiveStationUgVector(rootPinId, adjGraph, stationUgEnabled = true) {
        if (!stationUgEnabled) return getStationExitUgVector(0);
        const nbs = (adjGraph && rootPinId && adjGraph.get(rootPinId)) ? adjGraph.get(rootPinId) : [];
        let explicitUgMeters = 0;
        const ugNbs = nbs.filter((nb) => nb.isExplicitUg);
        if (ugNbs.length > 0) {
            const minGroundKm = Math.min(...ugNbs.map((nb) => nb.groundKm ?? nb.lenKm ?? 0));
            explicitUgMeters = Math.round(minGroundKm * 1000);
        }
        const remainMeters = Math.max(0, DEFAULT_STATION_UG_METERS - explicitUgMeters);
        return getStationExitUgVector(remainMeters);
    }

    function loadLocalCalibMap() {
        try { return JSON.parse(localStorage.getItem(FEEDER_CALIB_KEY) || '{}') || {}; }
        catch (e) { return {}; }
    }

    function mergeCalibMaps(mapA, mapB) {
        const merged = Object.assign({}, mapA || {});
        Object.entries(mapB || {}).forEach(([k, inc]) => {
            if (!k || !inc || typeof inc !== 'object') return;
            const ex = merged[k];
            const incMs = parseFaultDateMs(inc.updatedAt);
            const exMs = ex ? parseFaultDateMs(ex.updatedAt) : -1;
            if (!ex || incMs > exMs || (incMs === exMs && inc.deleted && !ex.deleted)) {
                merged[k] = inc;
            }
        });
        return merged;
    }

    function pullCloudCalibIntoLocal() {
        try {
            const locMap = JSON.parse(rawGetFault(STORAGE_KEY_TECH_LOC) || '{}') || {};
            const myScope = getCurrentScopeKey();
            const myBranch = getCurrentBranchForCalib();
            let localMap = loadLocalCalibMap();
            let changed = false;

            Object.entries(locMap).forEach(([k, v]) => {
                if (!k.startsWith(CLOUD_CALIB_PREFIX) || !v?.calibMap || typeof v.calibMap !== 'object') return;
                const shardGrp = normGrpRaw(k.slice(CLOUD_CALIB_PREFIX.length)) || normGrpRaw(v.group) || 'กฟส.บึง';
                if (myScope !== '__ADMIN_ALL__' && shardGrp !== myBranch) return;
                const next = mergeCalibMaps(localMap, v.calibMap);
                if (JSON.stringify(next) !== JSON.stringify(localMap)) {
                    localMap = next;
                    changed = true;
                }
            });

            if (changed) {
                localStorage.setItem(FEEDER_CALIB_KEY, JSON.stringify(localMap));
                const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
                if (srcId && typeof updateCalibBadgeUI === 'function') updateCalibBadgeUI(srcId);
            }
            return localMap;
        } catch (e) {
            return loadLocalCalibMap();
        }
    }

    const PENDING_CALIB_SYNC_KEY = 'elec_pending_sync_fault_calib_v1';

    function readPendingCalibBranches() {
        try {
            const arr = JSON.parse(rawGetFault(PENDING_CALIB_SYNC_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    }

    function markCalibBranchPending(grp) {
        if (!grp) return;
        const set = new Set(readPendingCalibBranches());
        set.add(grp);
        try { localStorage.setItem(PENDING_CALIB_SYNC_KEY, JSON.stringify(Array.from(set))); } catch (e) {}
    }

    function clearCalibBranchPending(grp) {
        const next = readPendingCalibBranches().filter((g) => g !== grp);
        try {
            if (next.length > 0) localStorage.setItem(PENDING_CALIB_SYNC_KEY, JSON.stringify(next));
            else localStorage.removeItem(PENDING_CALIB_SYNC_KEY);
        } catch (e) {}
    }

    function isConfirmedCalibGasSuccess(res, json) {
        if (!res || !res.ok || !json || typeof json !== 'object') return false;
        if (json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true) return false;
        if (json.wrongNode === true || json.skippedBusyRam === true || json.skippedQuota === true || json.patched === false) return false;
        return true;
    }

    async function pushCalibMapToCloud(branchGrp, updatedCalibMap) {
        const Core = window.PeaCore;
        if ((typeof window.isViewerRole === 'function' && window.isViewerRole()) || Core?.simSandbox?.active) return false;
        const targetGrp = normGrp(branchGrp || getCurrentBranchForCalib());
        const regKey = CLOUD_CALIB_PREFIX + targetGrp;
        const nowIso = new Date().toISOString();
        const sourceMap = (updatedCalibMap && typeof updatedCalibMap === 'object') ? updatedCalibMap : loadLocalCalibMap();

        const compactCalib = {};
        const nowMs = Date.now();
        Object.entries(sourceMap || {}).forEach(([k, rec]) => {
            if (!k || !rec || typeof rec !== 'object') return;
            const rMs = parseFaultDateMs(rec.updatedAt);
            if (rec.deleted && rMs > 0 && (nowMs - rMs > 35 * 86400000)) return;
            if (normGrp(rec.ownerGroup || targetGrp) !== targetGrp) return;
            compactCalib[k] = rec;
        });

        const regEntry = {
            isSystemRegistry: true,
            isSystemShard: true,
            username: '',
            group: targetGrp,
            isOnline: false,
            gpsDisabled: true,
            lat: null,
            lon: null,
            calibMap: compactCalib,
            updatedAt: nowIso,
            lastSeenAt: nowIso
        };

        try {
            const locMap = JSON.parse(rawGetFault(STORAGE_KEY_TECH_LOC) || '{}') || {};
            locMap[regKey] = regEntry;
            Core?.unlockCloudWrite?.(20000);
            localStorage.setItem(STORAGE_KEY_TECH_LOC, JSON.stringify(locMap));
        } catch (e) {}

        markCalibBranchPending(targetGrp);
        const apiUrl = getFaultApiUrlForGroup(targetGrp);
        if (!apiUrl || rawGetFault('elec_app_logged_in') !== 'true' || navigator.onLine === false) return false;

        try {
            Core?.unlockCloudWrite?.(20000);
            const bodyStr = JSON.stringify({
                ...getFaultAuthPayloadFields(),
                action: 'patchDelta',
                group: targetGrp,
                _pmDirectShardSync: true,
                forceSheetWrite: true,
                upsertedJobs: [],
                removedJobKeys: [],
                techLocDelta: {
                    id: 'TECH_LOC_REGISTRY',
                    jobType: 'tech_loc',
                    dateTimeSaved: 'TECH_LOC_REGISTRY',
                    techLocations: { [regKey]: regEntry },
                    _keepBackups: true,
                    _keepPins: true,
                    _keepDelPins: true,
                    _keepAuditLogs: true,
                    updatedAt: nowIso
                }
            });
            let res = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyStr
            });
            let json = await res.json().catch(() => null);
            if (json && json.wrongNode && json.targetApiUrl) {
                res = await fetch(String(json.targetApiUrl).trim(), {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr
                });
                json = await res.json().catch(() => null);
            }
            if (isConfirmedCalibGasSuccess(res, json)) {
                clearCalibBranchPending(targetGrp);
                return true;
            }
        } catch (e) {}
        return false;
    }

    async function flushPendingCalibShards() {
        if (navigator.onLine === false || (typeof window.isViewerRole === 'function' && window.isViewerRole()) || window.PeaCore?.simSandbox?.active) return;
        const pending = readPendingCalibBranches();
        if (!pending.length) return;
        const map = loadLocalCalibMap();
        for (const grp of pending) {
            await pushCalibMapToCloud(grp, map);
        }
    }

    window.addEventListener('online', () => { flushPendingCalibShards().catch(() => {}); });
    setTimeout(() => { flushPendingCalibShards().catch(() => {}); }, 5000);

    // ดึงค่าเทียบสเกลประจำวงจร พร้อมสืบทอดค่าจาก CB/RC ต้นวงจรเดียวกันเมื่อเลือกสวิตช์ลูกข่ายกลางสาย
    function getSourceCalibRecord(sourcePinId) {
        if (!sourcePinId) return null;
        const map = pullCloudCalibIntoLocal();
        const pins = getVisibleScadaPins();
        const sp = pins.find((p) => p.id === sourcePinId);
        const ownerGrp = sp ? getPinOwnerGroup(sp) : getCurrentBranchForCalib();
        const makeNameKey = (pinObj) => pinObj?.name ? ('NAME::' + ownerGrp + '::' + String(pinObj.name).trim().toUpperCase()) : '';

        let rec = map[sourcePinId];
        let matchedPin = sp || null;
        if (!rec) {
            const nameKey = makeNameKey(sp);
            if (nameKey && map[nameKey]) rec = map[nameKey];
        }
        if (!rec && sp) {
            const sFd = extractPinFeederCode(sp);
            if (sFd) {
                const parentBrk = pins.find((p) => {
                    if (!p || p.id === sp.id || !isSubstationBreakerOrSourceNode(p)) return false;
                    if (getPinOwnerGroup(p) !== ownerGrp || extractPinFeederCode(p) !== sFd) return false;
                    const pRec = map[p.id] || map[makeNameKey(p)];
                    return Boolean(pRec && !pRec.deleted && typeof pRec.factor === 'number' && !isNaN(pRec.factor));
                });
                if (parentBrk) {
                    rec = map[parentBrk.id] || map[makeNameKey(parentBrk)];
                    matchedPin = parentBrk;
                }
            }
        }
        if (!rec || rec.deleted || typeof rec.factor !== 'number' || isNaN(rec.factor)) return null;
        return {
            factor: Math.max(0.65, Math.min(1.45, rec.factor)),
            refName: rec.refName || '',
            refAmp: rec.refAmp || 0,
            syncedBy: rec.syncedBy || '',
            updatedAt: rec.updatedAt || '',
            calibPinId: matchedPin?.id || sourcePinId,
            inheritedFromName: (matchedPin && sp && matchedPin.id !== sp.id) ? (matchedPin.name || '') : ''
        };
    }

    function saveSourceCalibRecord(sourcePinId, sourcePinObj, recObjOrNull) {
        if (!sourcePinId || window.PeaCore?.simSandbox?.active) return;
        const ownerGrp = sourcePinObj ? getPinOwnerGroup(sourcePinObj) : getCurrentBranchForCalib();
        const nowIso = new Date().toISOString();
        const map = pullCloudCalibIntoLocal();
        const nameKey = sourcePinObj?.name ? ('NAME::' + ownerGrp + '::' + String(sourcePinObj.name).trim().toUpperCase()) : '';

        const entry = recObjOrNull
            ? Object.assign({}, recObjOrNull, { ownerGroup: ownerGrp, deleted: false, updatedAt: nowIso })
            : { ownerGroup: ownerGrp, deleted: true, updatedAt: nowIso };

        map[sourcePinId] = entry;
        if (nameKey) map[nameKey] = entry;

        try { localStorage.setItem(FEEDER_CALIB_KEY, JSON.stringify(map)); } catch (e) {}
        pushCalibMapToCloud(ownerGrp, map);
    }

    // ========================================================================
    // 2. สมการฟิสิกส์ลัดวงจร 22kV แท้ (Symmetrical Components: 3P, LL, LLG, LG)
    // ========================================================================
    function cMul(ar, ai, br, bi) {
        return { r: ar * br - ai * bi, i: ar * bi + ai * br };
    }

    function cDiv(ar, ai, br, bi) {
        const den = br * br + bi * bi;
        if (den < 1e-12) return { r: 0, i: 0 };
        return { r: (ar * br + ai * bi) / den, i: (ai * br - ar * bi) / den };
    }

    function normalizeFaultTypeCode(rawPhaseOrType) {
        const s = String(rawPhaseOrType || '').toUpperCase().trim();
        if (!s) return 'LL';
        if (s === '3P' || s === 'LL' || s === 'LLG' || s === 'LG') return s;
        if (/3\s*เฟส|3\s*P|3\s*Φ|A\s*[-/,]?\s*B\s*[-/,]?\s*C/.test(s)) return '3P';
        if (/(?:ABG|BCG|CAG|ACG)|(?:A\s*[-/,]\s*B|B\s*[-/,]\s*C|C\s*[-/,]\s*A|A\s*[-/,]\s*C)\s*[-/,]\s*[GN]/.test(s)) return 'LLG';
        if (/ช็อต\s*2|2\s*เฟส|ระหว่างเฟส|\b(?:AB|BC|CA)\b|(?:^|[^A-Z])(?:A\s*[-/,]\s*B|B\s*[-/,]\s*C|C\s*[-/,]\s*A)(?![A-Z])/.test(s)) return 'LL';
        if (/ลงดิน|1\s*เฟส|เฟสเดียว|\b(?:EF|AG|BG|CG|AN|BN|CN|EARTH|GROUND)\b|(?:^|[^A-Z])[ABC]\s*[-/,]\s*[GN](?![A-Z])|เฟส\s*[ABC]|(?:^|\s)[ABC](?:\s|$)/.test(s)) return 'LG';
        return 'LL';
    }

    function getFaultTypeLabelThai(ft) {
        if (ft === '3P') return 'ช็อต 3 เฟส (3P)';
        if (ft === 'LLG') return '2 เฟสลงดิน (LLG)';
        if (ft === 'LG') return 'ลงดิน 1 เฟส (LG)';
        return 'ช็อต 2 เฟส (LL)';
    }

    function calcFaultCurrentAtVector(accVec, faultType, srcBus, rfOhm, busKv = DEFAULT_BUS_KV, calFactor = 1.0) {
        const vLL = (Number(busKv) >= 18 && Number(busKv) <= 26 ? Number(busKv) : DEFAULT_BUS_KV) * 1000;
        const vLN = vLL / Math.sqrt(3);
        const scale = (Number(calFactor) >= 0.65 && Number(calFactor) <= 1.45) ? Number(calFactor) : 1.0;
        const rf = Math.max(0, Number(rfOhm) || 0);

        const r1 = srcBus.rs1 + accVec.r1;
        const x1 = srcBus.xs1 + accVec.x1;
        const r0 = srcBus.rs0 + accVec.r0;
        const x0 = srcBus.xs0 + accVec.x0;

        let rawAmp = 99999;
        if (faultType === '3P') {
            const z = Math.hypot(r1 + rf, x1);
            rawAmp = z > 1e-6 ? (vLN / z) : 99999;
        } else if (faultType === 'LL') {
            const zLoop = Math.hypot(2 * r1 + rf, 2 * x1);
            rawAmp = zLoop > 1e-6 ? (vLL / zLoop) : 99999;
        } else if (faultType === 'LLG') {
            const r0g = r0 + 3 * rf;
            const zSumR = r1 + r0g, zSumI = x1 + x0;
            if (zSumR * zSumR + zSumI * zSumI > 1e-10) {
                const numP = cMul(r1, x1, r0g, x0);
                const zp = cDiv(numP.r, numP.i, zSumR, zSumI);
                const i1 = cDiv(vLN, 0, r1 + zp.r, x1 + zp.i);
                const k2 = cDiv(r0g, x0, zSumR, zSumI);
                const k0 = cDiv(r1, x1, zSumR, zSumI);
                const m2 = cMul(i1.r, i1.i, k2.r, k2.i);
                const m0 = cMul(i1.r, i1.i, k0.r, k0.i);
                const i2 = { r: -m2.r, i: -m2.i };
                const i0 = { r: -m0.r, i: -m0.i };

                const SQ3_2 = Math.sqrt(3) / 2;
                const a1 = cMul(-0.5, SQ3_2, i1.r, i1.i);
                const a2_1 = cMul(-0.5, -SQ3_2, i1.r, i1.i);
                const a_2 = cMul(-0.5, SQ3_2, i2.r, i2.i);
                const a2_2 = cMul(-0.5, -SQ3_2, i2.r, i2.i);

                const ibR = a2_1.r + a_2.r + i0.r, ibI = a2_1.i + a_2.i + i0.i;
                const icR = a1.r + a2_2.r + i0.r, icI = a1.i + a2_2.i + i0.i;
                rawAmp = Math.max(Math.hypot(ibR, ibI), Math.hypot(icR, icI));
            }
        } else {
            const zLg = Math.hypot(2 * r1 + r0 + 3 * rf, 2 * x1 + x0);
            rawAmp = zLg > 1e-6 ? ((3 * vLN) / zLg) : 99999;
        }
        return rawAmp * scale;
    }

    function solveUniformDistanceKmFromAmp(ampVal, faultType, cableKey, sourceKey, rfOhm, baseLineVec = null, busKv = DEFAULT_BUS_KV, calFactor = 1.0) {
        const I = parseFloat(ampVal);
        if (isNaN(I) || I <= 0) return { error: 'กรุณาระบุกระแสฟอลต์ (แอมป์) ให้มากกว่า 0' };
        const cab = PEA_22KV_CABLES[cableKey] || PEA_22KV_CABLES.SAC185;
        const src = PEA_SOURCE_BUS_PRESETS[sourceKey] || PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
        const bv = baseLineVec || { r1: 0, x1: 0, r0: 0, x0: 0 };

        const iAtZero = calcFaultCurrentAtVector(bv, faultType, src, rfOhm, busKv, calFactor);
        const maxPossibleAmp = Math.round(iAtZero);
        if (I >= iAtZero) return { km: 0.03, clampedNearBus: true, maxPossibleAmp };

        let lo = 0, hi = 150;
        for (let iter = 0; iter < 32; iter++) {
            const mid = (lo + hi) / 2;
            const vec = {
                r1: bv.r1 + cab.r1 * mid, x1: bv.x1 + cab.x1 * mid,
                r0: bv.r0 + cab.r0 * mid, x0: bv.x0 + cab.x0 * mid
            };
            if (calcFaultCurrentAtVector(vec, faultType, src, rfOhm, busKv, calFactor) > I) lo = mid;
            else hi = mid;
        }
        return { km: Number(Math.max(0.03, (lo + hi) / 2).toFixed(2)), clampedNearBus: false, maxPossibleAmp };
    }

    function estimateImpliedRfOhm(accVecAtPoint, measuredAmp, faultType, srcBus, busKv, calFactor) {
        if (!measuredAmp || measuredAmp <= 0 || !accVecAtPoint) return null;
        const iZeroRf = calcFaultCurrentAtVector(accVecAtPoint, faultType, srcBus, 0, busKv, calFactor);
        if (measuredAmp >= iZeroRf * 0.96) return 0;
        let lo = 0, hi = 80;
        for (let i = 0; i < 26; i++) {
            const mid = (lo + hi) / 2;
            if (calcFaultCurrentAtVector(accVecAtPoint, faultType, srcBus, mid, busKv, calFactor) > measuredAmp) lo = mid;
            else hi = mid;
        }
        return Number(((lo + hi) / 2).toFixed(1));
    }

    // ========================================================================
    // 3. เชื่อมแผนที่ Leaflet & ระบบต้นทาง Hybrid (CB/RC ต้นทาง + แยกวงจรอัตโนมัติ)
    // ========================================================================
    function injectFaultLocatorStyles() {
        if (document.getElementById('peaScadaFaultLocatorCss') || !document.head) return;
        const st = document.createElement('style');
        st.id = 'peaScadaFaultLocatorCss';
        st.textContent = `
            @keyframes peaFaultTargetPulse { 0% { transform: scale(0.85); opacity: 0.95; } 70%, 100% { transform: scale(1.6); opacity: 0; } }
            #labeledInteractiveMap.scada-draw-cursor .leaflet-scadaFaultLocatorPane-pane *,
            #labeledInteractiveMap.scada-move-wire-active .leaflet-scadaFaultLocatorPane-pane *,
            #labeledInteractiveMap.scada-move-pin-active .leaflet-scadaFaultLocatorPane-pane * { pointer-events: none !important; }
            body.role-viewer-readonly .fault-calib-write-only,
            body.scada-sim-active .fault-calib-write-only { display: none !important; }
        `;
        document.head.appendChild(st);
    }

    function attachMapInstance(mapObj) {
        const container = mapObj?.getContainer?.();
        if (!mapObj || container?.id !== 'labeledInteractiveMap') return false;
        if (capturedMap === mapObj && faultLayerGroup && capturedMap.hasLayer?.(faultLayerGroup)) return true;
        capturedMap = mapObj;
        if (!capturedMap.getPane('scadaFaultLocatorPane')) {
            const p = capturedMap.createPane('scadaFaultLocatorPane');
            p.style.zIndex = '635';
        }
        faultLayerGroup = L.layerGroup().addTo(capturedMap);
        if (typeof checkPendingFaultPacket === 'function') checkPendingFaultPacket();
        return true;
    }

    function tryDiscoverExistingMap() {
        if (capturedMap && capturedMap.getContainer?.()?.isConnected) return true;
        for (const m of [window.labeledMap, window.scadaMap, window.equipMap, window.__labeledLeafletMap]) {
            if (attachMapInstance(m)) return true;
        }
        const el = document.getElementById('labeledInteractiveMap');
        if (el) {
            for (const k of Object.keys(el)) {
                const v = el[k];
                if (v && typeof v.createPane === 'function' && typeof v.getContainer === 'function' && attachMapInstance(v)) return true;
            }
        }
        return false;
    }

    function hookLeafletInstance() {
        if (typeof window.L === 'undefined' || !L.Map) return;
        if (!L.Map.__peaFaultHooked) {
            L.Map.__peaFaultHooked = true;
            L.Map.addInitHook(function () { setTimeout(() => attachMapInstance(this), 0); });
            ['invalidateSize', 'setView', 'fitBounds'].forEach((fn) => {
                const orig = L.Map.prototype[fn];
                if (typeof orig !== 'function' || orig.__peaFaultWrapped) return;
                const wrapped = function () { attachMapInstance(this); return orig.apply(this, arguments); };
                wrapped.__peaFaultWrapped = true;
                L.Map.prototype[fn] = wrapped;
            });
        }
        tryDiscoverExistingMap();
    }
    hookLeafletInstance();

    function haversineKm(lat1, lon1, lat2, lon2) {
        if (typeof window.calcHaversineKm === 'function') return window.calcHaversineKm(lat1, lon1, lat2, lon2);
        const R = 6371.0088, toRad = Math.PI / 180;
        const dLat = (lat2 - lat1) * toRad, dLon = (lon2 - lon1) * toRad;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    function copyTextReliableWithFeedback(text, toastMsg, btnEl = null) {
        const showDone = () => {
            window.showToast?.(toastMsg);
            if (btnEl && btnEl.tagName === 'BUTTON') {
                if (!btnEl.dataset.origLabel) btnEl.dataset.origLabel = btnEl.innerHTML;
                btnEl.innerHTML = '✅ คัดลอกแล้ว!';
                clearTimeout(btnEl.__copyFeedbackTimer);
                btnEl.__copyFeedbackTimer = setTimeout(() => {
                    if (btnEl.dataset.origLabel) btnEl.innerHTML = btnEl.dataset.origLabel;
                }, 1700);
            }
        };

        const legacyExecCopy = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            try {
                document.execCommand('copy');
                showDone();
            } catch (e) {
                window.showToast?.('⚠️ คัดลอกอัตโนมัติไม่สำเร็จ กรุณาลองอีกครั้ง');
            }
            document.body.removeChild(ta);
        };

        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(showDone).catch(legacyExecCopy);
        } else {
            legacyExecCopy();
        }
    }

    function openFaultLineShareSafe(text) {
        const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(text);
        const win = window.open(lineUrl, '_blank');
        if (!win && !window.PeaCore?.isEmbeddedIframe) window.location.href = lineUrl;
    }

    function openFaultStreetView(lat, lon) {
        const la = Number(lat), lo = Number(lon);
        if (isNaN(la) || isNaN(lo)) return;
        const svUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)},${lo.toFixed(6)}`;
        window.open(svUrl, '_blank', 'noopener,noreferrer');
    }

    function getCurrentScopeKey() {
        let curGrp = '';
        try {
            curGrp = (typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') ||
                     rawGetFault('elec_app_current_group') || '';
        } catch (e) {}
        const cleanGrp = normGrpRaw(curGrp);
        const isAdminAll = typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin() && !cleanGrp;
        return isAdminAll ? '__ADMIN_ALL__' : (cleanGrp || 'กฟส.บึง');
    }

    // อ่านข้อมูลผังจริงผ่าน rawGetFault เสมอ เพื่อไม่ให้สวิตช์ที่ถูกจำลองปลดในโหมดซ้อมพ่วงไฟ (simSandbox) มาขวางเส้นวัดระยะฟอลต์
    // ยกเว้นกรณีสาขายังไม่มีหมุดผังจริงเลย (0 จุด) และอยู่ในโหมดสาธิต simSandbox ให้ดึงชุดอุปกรณ์สาธิตใน Sandbox มาชี้เป้าจำลองได้
    function getVisibleScadaPins() {
        const Core = window.PeaCore;
        let rawPins = [], delMap = {};
        try { rawPins = JSON.parse(rawGetFault(STORAGE_KEY_LABELS) || '[]'); } catch (e) {}
        try {
            const delRaw = rawGetFault(STORAGE_KEY_DELETED);
            delMap = JSON.parse(delRaw || '{}');
        } catch (e) {}
        const scopeKey = getCurrentScopeKey();
        const filterScoped = (list) => (Array.isArray(list) ? list : []).filter((p) => {
            if (!p?.id || isNaN(parseFloat(p.lat)) || isNaN(parseFloat(p.lon))) return false;
            const delIso = delMap[p.id] || Core?.ramIndex?.delPinsObj?.[p.id];
            if (delIso) {
                const delMs = parseFaultDateMs(delIso);
                const pinMs = parseFaultDateMs(p.updatedAt);
                if (delMs <= 0 || pinMs <= delMs) return false;
            }
            if (scopeKey === '__ADMIN_ALL__') return true;
            return getPinOwnerGroup(p) === scopeKey;
        });
        const realScoped = filterScoped(rawPins);
        if (realScoped.length > 0) return realScoped;
        if (Core?.simSandbox?.active && Core.simSandbox.workingJson) {
            try {
                return filterScoped(JSON.parse(Core.simSandbox.workingJson || '[]'));
            } catch (e) {}
        }
        return [];
    }

    function isNodeTTap(pin, allPins) {
        if (!pin) return false;
        const explicitType = pin.scadaNode?.t;
        if (explicitType && explicitType !== 'TAP' && explicitType !== 'PIN') return false;
        if (explicitType === 'TAP' || pin.isTTap === true) return true;
        if (/^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${pin.name || ''} ${pin.note || ''}`)) return true;
        if (Array.isArray(pin.scadaLines) && pin.scadaLines.some((l) => l && (l._ttapTrunk || l._ttapFromId))) return true;
        return Array.isArray(allPins) && allPins.some((p) => p && p.id !== pin.id && Array.isArray(p.scadaLines) && p.scadaLines.some((l) => l && l.to === pin.id && l._ttapId));
    }

    function extractPinFeederCode(pin) {
        if (!pin) return '';
        const explicitFd = String(pin.scadaNode?.fd || '').trim().replace(/\s+/g, '').toUpperCase();
        if (explicitFd && !/^[-–—]+$/.test(explicitFd) && explicitFd !== 'N/A' && explicitFd !== 'NA' && explicitFd !== 'NONE' && explicitFd !== 'NULL' && explicitFd !== 'ALL') {
            const mExp = explicitFd.match(/\b([A-Z]{2,4}\d{1,2})\b/);
            return mExp ? mExp[1] : explicitFd;
        }
        const m = String(pin.name || '').trim().match(/\b([A-Z]{2,4}\d{1,2})(?:S|VS|VSC|RC|CB|VB|DF|F|-)/i);
        return m ? m[1].toUpperCase() : '';
    }

    // ยึดสัญลักษณ์ ■ เบรกเกอร์ต้นทาง (CB / RC) และ GEN เป็นกลุ่มต้นทางจ่ายไฟ
    function isSubstationBreakerOrSourceNode(pin) {
        if (!pin) return false;
        const eqT = String(pin.scadaNode?.t || 'PIN').toUpperCase();
        if (eqT === 'CB' || eqT === 'RC' || eqT === 'GEN') return true;
        const nm = String(pin.name || '').trim();
        if (/\(\s*(?:CB|RC)\b/i.test(nm)) return true;
        return false;
    }

    function detectSubstationBusbarHubIds(pins, pinMap, fullPhysAdj) {
        const hubIds = new Set();
        pins.forEach((p) => {
            if (!p) return;
            const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
            if (eqT === 'GEN' || /^(?:สฟฟ\.?|สถานีไฟฟ้า)|busbar|\bbus\b/i.test(String(p.name || '').trim())) {
                hubIds.add(p.id);
                return;
            }
            if (isSubstationBreakerOrSourceNode(p)) return;
            const nbs = fullPhysAdj.get(p.id) || [];
            if (nbs.length < 2) return;
            const connectedBreakerFeeders = new Set();
            let breakerCount = 0;
            nbs.forEach((nb) => {
                if ((nb.groundKm ?? nb.lenKm) > 0.65) return;
                const nbP = pinMap.get(nb.toId);
                if (nbP && isSubstationBreakerOrSourceNode(nbP)) {
                    breakerCount++;
                    connectedBreakerFeeders.add(`${getPinOwnerGroup(nbP)}::${extractPinFeederCode(nbP) || nbP.id}`);
                }
            });
            if (breakerCount >= 2 && connectedBreakerFeeders.size >= 2) {
                hubIds.add(p.id);
            }
        });
        return hubIds;
    }

    // คัดผู้ชนะหัววงจรหน้าสถานีเพียง 1 หมุดต่อกลุ่มสายที่เชื่อมถึงกัน (ป้องกัน CB ในสถานีกับหมุด Riser VS-101 บล็อกกันเอง และไม่ให้หมุดลอยได้คะแนนต้นสาย)
    function detectTrueFeederRootIds(pins, pinMap, fullPhysAdj, busbarHubIds) {
        const trueRoots = new Set();
        const hubs = busbarHubIds || new Set();
        const byBranchFeeder = new Map();
        const allBreakers = pins.filter((p) => p && isSubstationBreakerOrSourceNode(p) && String(p.scadaNode?.t || '').toUpperCase() !== 'GEN');

        pins.forEach((p) => {
            if (!p) return;
            if (hubs.has(p.id)) {
                trueRoots.add(p.id);
                return;
            }
            if (!isSubstationBreakerOrSourceNode(p)) return;
            const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
            if (eqT === 'GEN') {
                trueRoots.add(p.id);
                return;
            }
            const fd = extractPinFeederCode(p);
            if (!fd) {
                trueRoots.add(p.id);
                return;
            }
            const bfKey = `${getPinOwnerGroup(p)}::${fd}`;
            if (!byBranchFeeder.has(bfKey)) byBranchFeeder.set(bfKey, []);
            byBranchFeeder.get(bfKey).push(p);
        });

        byBranchFeeder.forEach((groupPins) => {
            if (groupPins.length === 1) {
                trueRoots.add(groupPins[0].id);
                return;
            }

            const groupPinIdSet = new Set(groupPins.map((p) => p.id));
            const assigned = new Set();
            const components = [];

            groupPins.forEach((startPin) => {
                if (assigned.has(startPin.id)) return;
                const startNbs = fullPhysAdj.get(startPin.id) || [];
                if (startNbs.length === 0) {
                    assigned.add(startPin.id);
                    components.push([startPin]);
                    return;
                }
                const compMembers = [];
                const vis = new Set([startPin.id]);
                const q = [startPin.id];
                const srcFd = extractPinFeederCode(startPin);
                const srcGrp = getPinOwnerGroup(startPin);

                while (q.length > 0) {
                    const cur = q.shift();
                    if (groupPinIdSet.has(cur) && !assigned.has(cur)) {
                        assigned.add(cur);
                        const memberPin = pinMap.get(cur);
                        if (memberPin) compMembers.push(memberPin);
                    }
                    (fullPhysAdj.get(cur) || []).forEach((nb) => {
                        if (vis.has(nb.toId) || hubs.has(nb.toId)) return;
                        const nbP = pinMap.get(nb.toId);
                        if (!nbP || getPinOwnerGroup(nbP) !== srcGrp) return;
                        if (isSubstationBreakerOrSourceNode(nbP)) {
                            const nbFd = extractPinFeederCode(nbP);
                            if (nbFd && srcFd && nbFd !== srcFd) return;
                        }
                        vis.add(nb.toId);
                        q.push(nb.toId);
                    });
                }
                if (compMembers.length > 0) components.push(compMembers);
            });

            const wiredComps = components.filter((c) => c.some((p) => (fullPhysAdj.get(p.id) || []).length > 0));
            const targetComps = wiredComps.length > 0 ? wiredComps : [groupPins];

            targetComps.forEach((compPins) => {
                if (compPins.length === 1) {
                    trueRoots.add(compPins[0].id);
                    return;
                }
                const scored = compPins.map((p) => {
                    const pGrp = getPinOwnerGroup(p);
                    const pFd = extractPinFeederCode(p);
                    const nbs = fullPhysAdj.get(p.id) || [];
                    const deg = nbs.length;
                    if (deg === 0) return { p, score: -100, minClusterDist: 999, deg: 99 };

                    const nearHub = nbs.some((nb) => hubs.has(nb.toId) && (nb.groundKm ?? nb.lenKm ?? 0) <= 0.85);
                    let minClusterDist = 999;
                    allBreakers.forEach((other) => {
                        if (other.id === p.id || getPinOwnerGroup(other) !== pGrp) return;
                        if (extractPinFeederCode(other) === pFd) return;
                        const d = haversineKm(Number(p.lat), Number(p.lon), Number(other.lat), Number(other.lon));
                        if (d < minClusterDist) minClusterDist = d;
                    });
                    const nearStationCluster = minClusterDist <= 0.65;
                    const isTrueEndTerminal = deg === 1;
                    const isOpenSw = String(p.scadaNode?.st || 'C').toUpperCase() === 'O';
                    const nm = String(p.name || '');
                    const isExplicitCb = (String(p.scadaNode?.t || '').toUpperCase() === 'CB' && !/VS-|RC-/i.test(nm)) ||
                        /\(\s*CB\b|\b[A-Z]{2,4}\d{0,2}(?:CB|F)-?0*\d+\b/i.test(nm);

                    const score =
                        (nearHub ? 40 : 0) +
                        (isTrueEndTerminal ? 25 : 0) +
                        (nearStationCluster ? 15 : 0) +
                        (isExplicitCb ? 8 : 0) -
                        (isOpenSw ? 12 : 0);

                    return { p, score, minClusterDist, deg };
                });

                scored.sort((a, b) =>
                    (b.score - a.score) ||
                    (a.minClusterDist - b.minClusterDist) ||
                    (a.deg - b.deg) ||
                    String(a.p.name || '').localeCompare(String(b.p.name || ''), 'th')
                );
                trueRoots.add(scored[0].p.id);
            });
        });

        return trueRoots;
    }

    function resolveBranchFeederCode(hubId, firstNextId, edgeFd, pinMap, adj) {
        const explicit = String(edgeFd || '').trim().replace(/\s+/g, '').toUpperCase();
        const mExp = explicit.match(/\b([A-Z]{2,4}\d{1,2})\b/);
        if (mExp) return mExp[1];

        const vis = new Set([hubId, firstNextId]);
        const q = [{ id: firstNextId, depth: 0 }];
        while (q.length > 0) {
            const { id, depth } = q.shift();
            const p = pinMap.get(id);
            const pFd = extractPinFeederCode(p);
            if (pFd) return pFd;
            if (depth >= 8) continue;
            for (const nb of (adj.get(id) || [])) {
                if (vis.has(nb.toId)) continue;
                vis.add(nb.toId);
                const nbEdgeFd = String(nb.fd || '').trim().replace(/\s+/g, '').toUpperCase();
                const mNb = nbEdgeFd.match(/\b([A-Z]{2,4}\d{1,2})\b/);
                if (mNb) return mNb[1];
                q.push({ id: nb.toId, depth: depth + 1 });
            }
        }
        return '';
    }

    function buildTransitHubsAndFeederGate(sourcePinId, pinMap, adj, busbarHubIds) {
        const transitHubIds = new Set();
        const blockedHubExitPairs = new Set();
        const srcPin = pinMap.get(sourcePinId);
        if (!srcPin || !adj.has(sourcePinId)) return { transitHubIds, blockedHubExitPairs };

        const hubs = busbarHubIds || new Set();
        if (hubs.has(sourcePinId)) transitHubIds.add(sourcePinId);

        const isHubOrSource = (id) => {
            const p = pinMap.get(id);
            return hubs.has(id) || isSubstationBreakerOrSourceNode(p);
        };
        const startNbs = adj.get(sourcePinId) || [];
        const hasDirectNonHubExit = startNbs.some((nb) => !isHubOrSource(nb.toId));
        const srcFd = extractPinFeederCode(srcPin);

        if (!hasDirectNonHubExit) {
            const q = [{ id: sourcePinId, distKm: 0 }];
            const vis = new Set([sourcePinId]);
            while (q.length > 0) {
                const cur = q.shift();
                (adj.get(cur.id) || []).forEach((nb) => {
                    if (vis.has(nb.toId)) return;
                    const nextDist = cur.distKm + (nb.groundKm ?? nb.lenKm ?? 0);
                    const nbPin = pinMap.get(nb.toId);
                    const nbFd = extractPinFeederCode(nbPin);
                    const sameOrNeutralFd = !nbFd || !srcFd || nbFd === srcFd;
                    if (nextDist <= 0.85 && (hubs.has(nb.toId) || (isSubstationBreakerOrSourceNode(nbPin) && sameOrNeutralFd))) {
                        vis.add(nb.toId);
                        transitHubIds.add(nb.toId);
                        q.push({ id: nb.toId, distKm: nextDist });
                    }
                });
            }
            if (transitHubIds.size === 0) {
                startNbs.forEach((nb) => {
                    if ((nb.groundKm ?? nb.lenKm ?? 0) <= 0.5 && isHubOrSource(nb.toId)) {
                        transitHubIds.add(nb.toId);
                    }
                });
            }
        }

        if (srcFd && transitHubIds.size > 0) {
            transitHubIds.forEach((hubId) => {
                const outEdges = (adj.get(hubId) || []).filter((nb) => {
                    if (nb.toId === sourcePinId || transitHubIds.has(nb.toId)) return false;
                    return !isSubstationBreakerOrSourceNode(pinMap.get(nb.toId));
                });
                const tagged = outEdges.map((nb) => ({
                    toId: nb.toId,
                    fd: resolveBranchFeederCode(hubId, nb.toId, nb.fd, pinMap, adj)
                }));
                const hasOwnFeederExit = tagged.some((x) => x.fd === srcFd);
                if (hasOwnFeederExit) {
                    tagged.forEach((x) => {
                        if (x.fd && x.fd !== srcFd) {
                            blockedHubExitPairs.add(`${hubId}__${x.toId}`);
                        }
                    });
                }
            });
        }

        return { transitHubIds, blockedHubExitPairs };
    }

    // ========================================================================
    // 4. ประเมินสายกิ่ง 50/95 อัตโนมัติ + ชดเชย X1 สายเคเบิลมุดดิน + กราฟสายส่งแยกสาขา
    // ========================================================================
    function parseExplicitEdgeCable(edgeObj) {
        if (!edgeObj) return null;
        if (edgeObj.cb) {
            const cbKey = String(edgeObj.cb).trim().toUpperCase();
            if (PEA_22KV_CABLES[cbKey]) return PEA_22KV_CABLES[cbKey];
        }
        if (window.PeaGridOpsCore?.resolveEdgeConductorCode) {
            const coreCode = window.PeaGridOpsCore.resolveEdgeConductorCode(edgeObj);
            return (coreCode && PEA_22KV_CABLES[coreCode]) ? PEA_22KV_CABLES[coreCode] : null;
        }
        if (edgeObj.st === 'ug') return PEA_22KV_CABLES.UG240;
        const rawLb = String(edgeObj.lb || '').trim();
        if (!rawLb) return null;
        const hasCableHint = /^(?:35|50|95|120|185|240|380|400)$/i.test(rawLb)
            || /(?:SAC|AAC|AAAC|ACSR|MCM|XLPE|PIC|UG|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายไฟ|สายเมน|สายกิ่ง|สายซอย|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน|มุดดิน|RISER)/i.test(rawLb);
        if (!hasCableHint) return null;
        const lb = rawLb.toUpperCase();
        const isAcsr = /ACSR|แกนเหล็ก/.test(lb);
        const isBare = /AAC|AAAC|เปลือย/.test(lb);
        const isUgWord = /UG|XLPE|เคเบิล|ใต้ดิน|มุดดิน|RISER/.test(lb);
        const hasExplicitConductorContext = (numStr) => {
            if (lb === numStr) return true;
            const blockedAfterRe = new RegExp(`(?:^|[^0-9])${numStr}\\s*(?:KVA|KV|MVA|KW|MW|VOLT|V(?![A-Z])|AMP|A(?![A-Z])|OHM|Ω|\\\/\\s*220|\\\/\\s*230|เมตร|กม\\.|KM|ม\\.(?!ม)|M(?![A-Z0-9]))`, 'i');
            if (blockedAfterRe.test(lb)) return false;
            const blockedBeforeRe = new RegExp(`(?:หม้อแปลง|TR|เสา|ซอย|หมู่|บ้าน|เลขที่|ทางหลวง|ถนน|กม\\.?|KM|เบรกเกอร์|ฟิวส์|FUSE|CT|PT)\\s*[-#:/.]?\\s*${numStr}(?![0-9])`, 'i');
            if (blockedBeforeRe.test(lb)) return false;
            return /(?:AAC|AAAC|ACSR|SAC|XLPE|UG|115\s*KV|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน)/.test(lb);
        };
        if (/(?:^|[^0-9])380(?![0-9])/.test(lb) && hasExplicitConductorContext('380')) return PEA_22KV_CABLES.ACSR380;
        if ((/(?:^|[^0-9])400(?![0-9])/.test(lb) && hasExplicitConductorContext('400')) || (/(?:^|[^0-9])795(?![0-9])/.test(lb) && /MCM/.test(lb))) {
            return isUgWord ? PEA_22KV_CABLES.UG400_115 : (isAcsr ? PEA_22KV_CABLES.ACSR380 : PEA_22KV_CABLES.AAC400);
        }
        if ((/(?:^|[^0-9])240(?![0-9])/.test(lb) && isAcsr) || (/(?:^|[^0-9])477(?![0-9])/.test(lb) && /MCM/.test(lb))) {
            return PEA_22KV_CABLES.ACSR240;
        }
        if (isUgWord || /(?:^|[^0-9])240(?![0-9])/.test(lb)) return PEA_22KV_CABLES.UG240;
        if (/(?:^|[^0-9])35(?![0-9])/.test(lb)) return PEA_22KV_CABLES.SAC35;
        if (/(?:^|[^0-9])50(?![0-9])/.test(lb)) return isBare ? PEA_22KV_CABLES.AAC50 : PEA_22KV_CABLES.SAC50;
        if (/(?:^|[^0-9])95(?![0-9])/.test(lb)) return isBare ? PEA_22KV_CABLES.AAC95 : PEA_22KV_CABLES.SAC95;
        if (/(?:^|[^0-9])120(?![0-9])/.test(lb)) return PEA_22KV_CABLES.SAC120;
        if (/(?:^|[^0-9])185(?![0-9])/.test(lb)) return isBare ? PEA_22KV_CABLES.AAC185 : PEA_22KV_CABLES.SAC185;
        return null;
    }

    function buildCanonicalGeomSig(pts, idA, idB, fdStr) {
        const orderedPts = idA <= idB ? pts : [...pts].reverse();
        const geom = orderedPts.map((pt) => `${pt[0].toFixed(5)},${pt[1].toFixed(5)}`).join(';');
        return `${idA <= idB ? `${idA}__${idB}` : `${idB}__${idA}`}|${String(fdStr || '').toUpperCase()}|${geom}`;
    }

    function inferAutomaticLateralProfiles(pins, pinMap, rawEdges, defaultCableKey, autoLateralEnabled) {
        const fallbackCab = PEA_22KV_CABLES[defaultCableKey] || PEA_22KV_CABLES.SAC185;
        const refX1 = fallbackCab.x1 || 0.345;

        if (!autoLateralEnabled) {
            rawEdges.forEach((re) => {
                re.cabProf = re.explicitCab || fallbackCab;
                re.isAutoLateral = false;
                re.slackFactor = re.cabProf.isUg ? UG_SLACK_FACTOR : 1.0;
                re.elecLenKm = re.groundLenKm * re.slackFactor;
                re.x1Ratio = (re.cabProf.x1 || refX1) / refX1;
                re.relayLenKm = re.elecLenKm * re.x1Ratio;
            });
            return;
        }

        const deg = new Map(), inc = new Map();
        pins.forEach((p) => { deg.set(p.id, 0); inc.set(p.id, []); });
        rawEdges.forEach((re, idx) => {
            deg.set(re.uId, (deg.get(re.uId) || 0) + 1);
            deg.set(re.vId, (deg.get(re.vId) || 0) + 1);
            inc.get(re.uId).push({ idx, nb: re.vId });
            inc.get(re.vId).push({ idx, nb: re.uId });
        });

        const peeledNode = new Set(), peeledEdge = new Set(), leafQ = [];
        pins.forEach((p) => {
            const t = p.scadaNode?.t || 'PIN';
            if ((deg.get(p.id) || 0) <= 1 && !MAIN_TRUNK_ANCHOR_TYPES.has(t)) leafQ.push(p.id);
        });

        const curDeg = new Map(deg);
        while (leafQ.length > 0) {
            const lid = leafQ.shift();
            if (peeledNode.has(lid)) continue;
            const lPin = pinMap.get(lid);
            if (MAIN_TRUNK_ANCHOR_TYPES.has(lPin?.scadaNode?.t || 'PIN')) continue;
            peeledNode.add(lid);
            (inc.get(lid) || []).forEach(({ idx, nb }) => {
                if (peeledEdge.has(idx)) return;
                peeledEdge.add(idx);
                const nd = (curDeg.get(nb) || 1) - 1;
                curDeg.set(nb, nd);
                const nbPin = pinMap.get(nb);
                if (nd <= 1 && !MAIN_TRUNK_ANCHOR_TYPES.has(nbPin?.scadaNode?.t || 'PIN')) leafQ.push(nb);
            });
        }

        const rootSeeds = pins.filter((p) => !peeledNode.has(p.id) || isSubstationBreakerOrSourceNode(p)).map((p) => p.id);
        const vis = new Set(rootSeeds), q = [...rootSeeds];
        const treeChildren = new Map(), behindDfNode = new Set();
        pins.forEach((p) => {
            treeChildren.set(p.id, []);
            if (p.scadaNode?.t === 'DF') behindDfNode.add(p.id);
        });

        const bfsOrder = [];
        while (q.length > 0) {
            const u = q.shift();
            bfsOrder.push(u);
            (inc.get(u) || []).forEach(({ idx, nb }) => {
                if (!peeledEdge.has(idx) || vis.has(nb)) return;
                vis.add(nb);
                if (behindDfNode.has(u) || pinMap.get(nb)?.scadaNode?.t === 'DF') behindDfNode.add(nb);
                treeChildren.get(u).push({ idx, child: nb });
                q.push(nb);
            });
        }

        const maxSubtreeKm = new Map();
        for (let i = bfsOrder.length - 1; i >= 0; i--) {
            const u = bfsOrder[i];
            let best = 0;
            (treeChildren.get(u) || []).forEach(({ idx, child }) => {
                const d = rawEdges[idx].groundLenKm + (maxSubtreeKm.get(child) || 0);
                if (d > best) best = d;
            });
            maxSubtreeKm.set(u, best);
        }

        const busHubPreview = new Set();
        pins.forEach((p) => {
            if ((deg.get(p.id) || 0) >= 3) {
                let brkCnt = 0;
                (inc.get(p.id) || []).forEach(({ nb }) => { if (isSubstationBreakerOrSourceNode(pinMap.get(nb))) brkCnt++; });
                if (brkCnt >= 2) busHubPreview.add(p.id);
            }
        });

        const lateralEdgeAuto = new Map();
        bfsOrder.forEach((u) => {
            const children = treeChildren.get(u) || [];
            if (!children.length) return;
            const uPin = pinMap.get(u);
            const uIsStationOrRc = isSubstationBreakerOrSourceNode(uPin) || busHubPreview.has(u);
            const uIsJunction = !uIsStationOrRc && ((deg.get(u) || 0) >= 3 || isNodeTTap(uPin, pins));
            let longestChildIdx = -1, longestReach = -1;
            children.forEach(({ idx, child }) => {
                const r = rawEdges[idx].groundLenKm + (maxSubtreeKm.get(child) || 0);
                if (r > longestReach) { longestReach = r; longestChildIdx = idx; }
            });

            children.forEach(({ idx, child }) => {
                const re = rawEdges[idx];
                const childPin = pinMap.get(child);
                const spurTotalKm = re.groundLenKm + (maxSubtreeKm.get(child) || 0);
                const isDfBranch = behindDfNode.has(u) || uPin?.scadaNode?.t === 'DF' || childPin?.scadaNode?.t === 'DF';
                const uHasTrunkOut = Array.isArray(uPin?.scadaLines) && uPin.scadaLines.some((l) => l && l._ttapTrunk);
                const isExplicitTap = Boolean((re.edge?._ttapTap || (isNodeTTap(uPin, pins) && uHasTrunkOut && !re.edge?._ttapId)) && !re.edge?._ttapTrunk);

                const isShortSideSpur = uIsJunction && (idx !== longestChildIdx || isExplicitTap) && !re.edge?._ttapTrunk && spurTotalKm <= 2.3;

                if (re.explicitCab && !re.edge?._ttapTrunk && (isDfBranch || uIsJunction || isExplicitTap)) {
                    // หากปากซอยระบุขนาดสายไฟจริงไว้ (เช่น 50 SAC หรือ 35 SAC) ให้สืบทอดลงช่วงปลายซอยที่ยังไม่ได้ระบุขนาดสายโดยอัตโนมัติ
                    const subQ = [{ node: child, inheritedProf: re.explicitCab }];
                    while (subQ.length > 0) {
                        const { node: cur, inheritedProf } = subQ.shift();
                        (treeChildren.get(cur) || []).forEach((sc) => {
                            const childEdgeRec = rawEdges[sc.idx];
                            const nextProf = childEdgeRec?.explicitCab || inheritedProf;
                            if (!childEdgeRec?.explicitCab) lateralEdgeAuto.set(sc.idx, inheritedProf);
                            subQ.push({ node: sc.child, inheritedProf: nextProf });
                        });
                    }
                } else if (isDfBranch || isShortSideSpur) {
                    const autoProf = spurTotalKm <= 1.35 ? PEA_22KV_CABLES.SAC50 : PEA_22KV_CABLES.SAC95;
                    lateralEdgeAuto.set(idx, autoProf);
                    const subQ = [child];
                    while (subQ.length > 0) {
                        const cur = subQ.shift();
                        (treeChildren.get(cur) || []).forEach((sc) => {
                            if (!lateralEdgeAuto.has(sc.idx)) lateralEdgeAuto.set(sc.idx, PEA_22KV_CABLES.SAC50);
                            subQ.push(sc.child);
                        });
                    }
                }
            });
        });

        rawEdges.forEach((re, idx) => {
            const chosen = re.explicitCab || lateralEdgeAuto.get(idx) || fallbackCab;
            re.cabProf = chosen;
            re.isAutoLateral = Boolean(!re.explicitCab && lateralEdgeAuto.has(idx));
            re.behindDf = Boolean(behindDfNode.has(re.uId) || behindDfNode.has(re.vId) || pinMap.get(re.uId)?.scadaNode?.t === 'DF' || pinMap.get(re.vId)?.scadaNode?.t === 'DF');
            re.slackFactor = chosen.isUg ? UG_SLACK_FACTOR : OVERHEAD_SAG_FACTOR;
            re.elecLenKm = re.groundLenKm * re.slackFactor;
            re.x1Ratio = (chosen.x1 || refX1) / refX1;
            re.relayLenKm = re.elecLenKm * re.x1Ratio;
        });
    }

    function buildScadaGraphs(pins, pinMap, stopAtOpenSwitch, cableKey, autoLateralEnabled = true, bypassOpenSet = null) {
        const adj = new Map(), fullPhysAdj = new Map(), rawActiveEdges = [], rawPhysEdges = [];
        const seenPhysGeom = new Set(), seenActiveGeom = new Set();
        const physGeomEdgeMap = new Map(), activeGeomEdgeMap = new Map();
        const PhaseMod = window.PeaScadaPhase || null;
        pins.forEach((p) => { adj.set(p.id, []); fullPhysAdj.set(p.id, []); });

        pins.forEach((p) => {
            const pGrp = getPinOwnerGroup(p);
            (p.scadaLines || []).forEach((e, idx) => {
                const dst = pinMap.get(e?.to);
                if (!dst || dst.id === p.id || getPinOwnerGroup(dst) !== pGrp) return;
                const fwdPts = [[Number(p.lat), Number(p.lon)], ...(e.w || []).map((w) => [Number(w[0]), Number(w[1])]), [Number(dst.lat), Number(dst.lon)]];
                let groundLenKm = 0;
                for (let i = 0; i < fwdPts.length - 1; i++) groundLenKm += haversineKm(fwdPts[i][0], fwdPts[i][1], fwdPts[i + 1][0], fwdPts[i + 1][1]);
                if (groundLenKm <= 0) return;

                const explicitCab = parseExplicitEdgeCable(e);
                const ePhaseMask = PhaseMod ? PhaseMod.getEdgePhaseMask(e) : 7;
                const ePhaseCode = PhaseMod ? PhaseMod.maskToPhaseCode(ePhaseMask) : 'ABC';
                const geomSig = buildCanonicalGeomSig(fwdPts, p.id, dst.id, e.fd);
                if (!seenPhysGeom.has(geomSig)) {
                    seenPhysGeom.add(geomSig);
                    const physRec = { uId: p.id, vId: dst.id, groundLenKm, explicitCab, edge: e, phaseMask: ePhaseMask, phaseCode: ePhaseCode };
                    physGeomEdgeMap.set(geomSig, physRec);
                    rawPhysEdges.push(physRec);
                } else if (ePhaseMask !== 7) {
                    const prevPhys = physGeomEdgeMap.get(geomSig);
                    if (prevPhys) {
                        const mergedPhysMask = (prevPhys.phaseMask & ePhaseMask) || ePhaseMask;
                        prevPhys.phaseMask = mergedPhysMask;
                        prevPhys.phaseCode = PhaseMod ? PhaseMod.maskToPhaseCode(mergedPhysMask) : prevPhys.phaseCode;
                    }
                }

                const isBypassedWire = Boolean(bypassOpenSet && (bypassOpenSet.has(p.id) || bypassOpenSet.has(dst.id)));
                const eSt = String(e.st || '').toUpperCase();
                if (stopAtOpenSwitch && !isBypassedWire && (Boolean(e.off) || e.manualNO === true || eSt === 'O')) return;
                if (seenActiveGeom.has(geomSig)) {
                    const prevRec = activeGeomEdgeMap.get(geomSig);
                    if (prevRec && ePhaseMask !== 7) {
                        const mergedMask = (prevRec.phaseMask & ePhaseMask) || ePhaseMask;
                        prevRec.phaseMask = mergedMask;
                        prevRec.phaseCode = PhaseMod ? PhaseMod.maskToPhaseCode(mergedMask) : prevRec.phaseCode;
                    }
                    return;
                }
                seenActiveGeom.add(geomSig);

                const activeRec = {
                    edgeId: `${p.id}__${idx}`, uId: p.id, vId: dst.id,
                    fwdPts, revPts: [...fwdPts].reverse(),
                    groundLenKm, explicitCab, edge: e,
                    phaseMask: ePhaseMask, phaseCode: ePhaseCode
                };
                activeGeomEdgeMap.set(geomSig, activeRec);
                rawActiveEdges.push(activeRec);
            });
        });

        inferAutomaticLateralProfiles(pins, pinMap, rawPhysEdges, cableKey || 'SAC185', autoLateralEnabled);
        inferAutomaticLateralProfiles(pins, pinMap, rawActiveEdges, cableKey || 'SAC185', autoLateralEnabled);

        rawPhysEdges.forEach((pe) => {
            const eFd = pe.edge?.fd || '';
            const isExplicitUg = Boolean(pe.explicitCab?.isUg);
            fullPhysAdj.get(pe.uId).push({ toId: pe.vId, lenKm: pe.elecLenKm, relayKm: pe.relayLenKm, groundKm: pe.groundLenKm, cabProf: pe.cabProf, fd: eFd, isExplicitUg, phaseMask: pe.phaseMask, phaseCode: pe.phaseCode });
            fullPhysAdj.get(pe.vId).push({ toId: pe.uId, lenKm: pe.elecLenKm, relayKm: pe.relayLenKm, groundKm: pe.groundLenKm, cabProf: pe.cabProf, fd: eFd, isExplicitUg, phaseMask: pe.phaseMask, phaseCode: pe.phaseCode });
        });

        rawActiveEdges.forEach((ae) => {
            const eFd = ae.edge?.fd || '';
            const isExplicitUg = Boolean(ae.explicitCab?.isUg);
            adj.get(ae.uId).push({ edgeId: ae.edgeId, toId: ae.vId, lenKm: ae.elecLenKm, relayKm: ae.relayLenKm, groundKm: ae.groundLenKm, cabProf: ae.cabProf, pts: ae.fwdPts, fd: eFd, isExplicitUg, phaseMask: ae.phaseMask, phaseCode: ae.phaseCode });
            adj.get(ae.vId).push({ edgeId: ae.edgeId, toId: ae.uId, lenKm: ae.elecLenKm, relayKm: ae.relayLenKm, groundKm: ae.groundLenKm, cabProf: ae.cabProf, pts: ae.revPts, fd: eFd, isExplicitUg, phaseMask: ae.phaseMask, phaseCode: ae.phaseCode });
        });

        const busbarHubIds = detectSubstationBusbarHubIds(pins, pinMap, fullPhysAdj);
        const trueRootIds = detectTrueFeederRootIds(pins, pinMap, fullPhysAdj, busbarHubIds);
        return { adj, fullPhysAdj, physicalEdges: rawActiveEdges, busbarHubIds, trueRootIds };
    }

    // ========================================================================
    // 5. เรขาคณิตตัดเส้นสาย, กั้นข้ามวงจร (Cross-Feeder Block) & คิด UG สถานี 150 ม.
    // ========================================================================
    function resolveRealDestinationName(startToId, fromId, pinMap, adj, allPins) {
        const firstPin = pinMap.get(startToId);
        if (!firstPin) return '-';
        if (!isNodeTTap(firstPin, allPins)) return firstPin.name || '-';
        const foundNames = [], vis = new Set([fromId, startToId]), q = [{ id: startToId, depth: 0 }];
        while (q.length > 0 && foundNames.length < 2) {
            const { id, depth } = q.shift();
            if (depth >= 12) continue;
            const cur = pinMap.get(id);
            const trunkTargets = (cur?.scadaLines || []).filter((l) => l?._ttapTrunk && l.to && !vis.has(l.to)).map((l) => l.to);
            const nextIds = trunkTargets.length > 0 ? trunkTargets : (adj.get(id) || []).map((n) => n.toId).filter((nid) => !vis.has(nid));
            for (const nid of nextIds) {
                vis.add(nid);
                const np = pinMap.get(nid);
                if (!np) continue;
                if (!isNodeTTap(np, allPins)) { foundNames.push(np.name); if (foundNames.length >= 2) break; }
                else q.push({ id: nid, depth: depth + 1 });
            }
        }
        return foundNames.length > 0 ? foundNames.join(' / ') : (firstPin.name || '-');
    }

    function slicePolylineUpToGroundKm(pts, targetGroundKm) {
        if (!pts?.length) return { path: [], point: [0, 0] };
        if (pts.length === 1 || targetGroundKm <= 0) return { path: [pts[0]], point: pts[0] };
        const out = [pts[0]];
        let acc = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            const seg = haversineKm(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (acc + seg >= targetGroundKm) {
                const t = seg > 1e-9 ? Math.max(0, Math.min(1, (targetGroundKm - acc) / seg)) : 0;
                const pt = [pts[i][0] + t * (pts[i + 1][0] - pts[i][0]), pts[i][1] + t * (pts[i + 1][1] - pts[i][1])];
                out.push(pt);
                return { path: out, point: pt };
            }
            out.push(pts[i + 1]);
            acc += seg;
        }
        return { path: out, point: pts[pts.length - 1] };
    }

    function slicePolylineBetweenGroundKm(pts, startGroundKm, endGroundKm) {
        if (!pts || pts.length < 2 || endGroundKm <= startGroundKm) return [];
        const pStart = slicePolylineUpToGroundKm(pts, startGroundKm).point;
        const pEnd = slicePolylineUpToGroundKm(pts, endGroundKm).point;
        const out = [pStart];
        let acc = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            acc += haversineKm(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (acc > startGroundKm + 1e-5 && acc < endGroundKm - 1e-5) out.push(pts[i + 1]);
        }
        out.push(pEnd);
        return out;
    }

    function isPassableSameFeederSubBreaker(pin, sourcePin, trueRootIds) {
        if (!pin || !sourcePin || pin.id === sourcePin.id) return false;
        if (!isSubstationBreakerOrSourceNode(pin)) return false;
        if (String(pin.scadaNode?.t || '').toUpperCase() === 'GEN') return false;
        if (trueRootIds && trueRootIds.has(pin.id)) return false;
        const pFd = extractPinFeederCode(pin);
        const sFd = extractPinFeederCode(sourcePin);
        return Boolean(pFd && sFd && pFd === sFd && getPinOwnerGroup(pin) === getPinOwnerGroup(sourcePin));
    }

    // กั้นเฉพาะจุดปลดแบ่งเขต ('O') เท่านั้น ส่วนอุปกรณ์สถานะ 'F' (ทริป/ฟิวส์ขาด) ยอมให้วัดระยะทะลุเข้าไปหาจุดเสียด้านหลังได้
    function isBarrierTerminalNode(pin, sourcePin, stopAtOpenSwitch, bypassOpenSet = null, busbarHubIds = null, transitHubIds = null, trueRootIds = null) {
        if (!pin || !sourcePin || pin.id === sourcePin.id) return false;
        if (transitHubIds && transitHubIds.has(pin.id)) return false;
        if (busbarHubIds && busbarHubIds.has(pin.id)) return true;

        const isBypassed = Boolean(bypassOpenSet && bypassOpenSet.has(pin.id));
        const eqT = String(pin.scadaNode?.t || 'PIN').toUpperCase();
        const st = String(pin.scadaNode?.st || 'C').toUpperCase();

        if (isSubstationBreakerOrSourceNode(pin)) {
            if (isPassableSameFeederSubBreaker(pin, sourcePin, trueRootIds)) {
                return Boolean(stopAtOpenSwitch && !isBypassed && st === 'O');
            }
            return true;
        }
        if (eqT === 'DDE') return !isBypassed;
        if (isBypassed) return false;
        return Boolean(stopAtOpenSwitch && SWITCHABLE_TYPES.has(eqT) && st === 'O');
    }

    function isNodeOnAncestorChain(nodeId, targetAncestorId, parentMap) {
        if (!nodeId || !targetAncestorId) return false;
        if (nodeId === targetAncestorId) return true;
        let cur = nodeId;
        const seen = new Set();
        while (parentMap.has(cur) && !seen.has(cur)) {
            seen.add(cur);
            cur = parentMap.get(cur).prevId;
            if (cur === targetAncestorId) return true;
        }
        return false;
    }

    function hasAnyAncestorInSet(nodeId, targetSet, parentMap) {
        if (!nodeId || !targetSet || targetSet.size === 0) return false;
        if (targetSet.has(nodeId)) return true;
        let cur = nodeId;
        const seen = new Set();
        while (parentMap.has(cur) && !seen.has(cur)) {
            seen.add(cur);
            cur = parentMap.get(cur).prevId;
            if (targetSet.has(cur)) return true;
        }
        return false;
    }

    function collectDownstreamSamplePoints(startNodeId, blockBackNodeId, adj, parentMap, maxNodes = 80) {
        const pts = [];
        const vis = new Set([blockBackNodeId, startNodeId]);
        const q = [startNodeId];
        while (q.length > 0 && vis.size < maxNodes) {
            const u = q.shift();
            (adj.get(u) || []).forEach((nb) => {
                if (vis.has(nb.toId)) return;
                if (parentMap.get(nb.toId)?.prevId !== u) return;
                vis.add(nb.toId);
                if (Array.isArray(nb.pts)) nb.pts.forEach((pt) => pts.push(pt));
                q.push(nb.toId);
            });
        }
        return pts;
    }

    function findNearbyLandmarkPin(lat, lon, pins, excludeRefName) {
        let best = null, bestScore = -Infinity;
        pins.forEach((p) => {
            if (!p || isNodeTTap(p, pins)) return;
            const dKm = haversineKm(lat, lon, Number(p.lat), Number(p.lon));
            if (dKm > 0.18) return;
            const dMeters = Math.round(dKm * 1000);
            if (p.name === excludeRefName && dMeters > 25) return;
            const fullTxt = `${p.name || ''} ${p.note || ''}`;
            const isTx = /\b\d{2}-\d{5,7}\b|\bkva\b|หม้อแปลง|TR\b/i.test(fullTxt);
            const score = (isTx ? 60 : 0) - dMeters * 0.5;
            if (score > bestScore) {
                bestScore = score;
                best = { name: p.name, note: p.note || '', distMeters: dMeters, isTx };
            }
        });
        return best;
    }

    function getRecentActiveOutageReports() {
        const out = [];
        if (incomingReporterCoords && !isNaN(incomingReporterCoords.lat) && !isNaN(incomingReporterCoords.lon)) {
            out.push({ lat: incomingReporterCoords.lat, lon: incomingReporterCoords.lon, label: 'พิกัดแจ้งเหตุในฟอร์ม TR/TL', isPrimary: true });
        }
        let jobs = [], closedReg = {}, delReg = {}, shortCache = {};
        try { jobs = JSON.parse(rawGetFault('elecReportsComplete_all') || '[]'); } catch (e) {}
        try { closedReg = JSON.parse(rawGetFault('elec_closed_jobs_registry') || '{}'); } catch (e) {}
        try { delReg = JSON.parse(rawGetFault('elec_deleted_jobs_registry') || '{}'); } catch (e) {}
        try { shortCache = JSON.parse(rawGetFault(SHORT_LINK_CACHE_KEY) || '{}'); } catch (e) {}
        if (!Array.isArray(jobs)) return out;

        const nowMs = Date.now();
        const MAX_AGE_MS = 14 * 60 * 60 * 1000;
        const parseCoordsFn = window.deepParseCoords || (() => null);

        jobs.forEach((j) => {
            if (!j || (j.dateTimeSaved && delReg[j.dateTimeSaved])) return;
            if (typeof window.canCurrentUserSeeJob === 'function' && !window.canCurrentUserSeeJob(j)) return;

            const rep = j.techReport || (j.dateTimeSaved ? closedReg[j.dateTimeSaved] : null);
            const isClosed = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น') && (!j.reopenedAt || parseFaultDateMs(rep.updatedAt) >= parseFaultDateMs(j.reopenedAt)));
            if (isClosed) return;

            const jobMs = Number(j.createdAtMs || 0) || parseFaultDateMs(j.dateTimeSaved);
            if (jobMs > 0 && Math.abs(nowMs - jobMs) > MAX_AGE_MS) return;

            const rawGps = String(j.gps || '').trim();
            let c = parseCoordsFn(rawGps) || parseCoordsFn(j.address || '');
            if (!c && rawGps) {
                const cleanUrl = rawGps.split('?')[0].replace(/^(?!https?:\/\/)/i, 'https://');
                if (shortCache[cleanUrl]?.lat) c = shortCache[cleanUrl];
            }
            if (c && !isNaN(c.lat) && !isNaN(c.lon)) {
                const desc = [j.issueType, j.area].filter((x) => x && x !== '-').join(' • ') || 'รับแจ้งไฟดับ';
                out.push({ lat: Number(c.lat), lon: Number(c.lon), label: desc, isPrimary: false });
            }
        });
        return out.slice(0, 40);
    }

    function getHistoricalFaultHotspots() {
        const hotspots = [];
        let outJobs = [], fltJobs = [], closedReg = {}, delReg = {}, shortCache = {};
        try { outJobs = JSON.parse(rawGetFault('elecReportsComplete_all') || '[]'); } catch (e) {}
        try { fltJobs = JSON.parse(rawGetFault('fault_reports_all') || '[]'); } catch (e) {}
        try { closedReg = JSON.parse(rawGetFault('elec_closed_jobs_registry') || '{}'); } catch (e) {}
        try { delReg = JSON.parse(rawGetFault('elec_deleted_jobs_registry') || '{}'); } catch (e) {}
        try { shortCache = JSON.parse(rawGetFault(SHORT_LINK_CACHE_KEY) || '{}'); } catch (e) {}

        const parseCoordsFn = window.deepParseCoords || (() => null);
        const mvCauseRe = /ฟิวส์แรงสูง|Drop\s*Out|กิ่งไม้|ต้นไม้|สัตว์|งู|กระรอก|นก|อีกา|ลูกถ้วย|สายขาด|สายแรงสูง|เสาหัก|ฟ้าผ่า/i;
        const nowMs = Date.now();

        [...(Array.isArray(fltJobs) ? fltJobs : []), ...(Array.isArray(outJobs) ? outJobs : [])].forEach((j) => {
            if (!j) return;
            const rk = j.timestamp || j.dateTimeSaved;
            if (rk && delReg[rk]) return;
            if (typeof window.canCurrentUserSeeJob === 'function' && !window.canCurrentUserSeeJob(j)) return;

            const jMs = Number(j.createdAtMs || 0) || parseFaultDateMs(rk);
            if (jMs > 0 && Math.abs(nowMs - jMs) < 2 * 3600000) return;

            const rep = j.techReport || (rk ? closedReg[rk] : null);
            const causeStr = [rep?.realCause, j.reporter, j.issueType, j.cause].filter((x) => x && x !== '-').join(' ');
            if (!j.circuit && !mvCauseRe.test(causeStr)) return;

            const rawGps = String(rep?.fieldGps || j.gps || '').trim();
            let c = parseCoordsFn(rawGps);
            if (!c && rawGps) {
                const cleanUrl = rawGps.split('?')[0].replace(/^(?!https?:\/\/)/i, 'https://');
                if (shortCache[cleanUrl]?.lat) c = shortCache[cleanUrl];
            }
            if (c && !isNaN(c.lat) && !isNaN(c.lon)) {
                const shortCause = (rep?.realCause && rep.realCause !== '-') ? rep.realCause : (j.reporter || j.issueType || 'เหตุแรงสูง');
                hotspots.push({ lat: Number(c.lat), lon: Number(c.lon), cause: String(shortCause).slice(0, 38) });
            }
        });
        return hotspots.slice(0, 80);
    }

    function computeUpstreamFilterAndVector(sourcePinId, pins, pinMap, activeAdj, fullPhysAdj, busbarHubIds = null, transitHubIds = null, stationUgEnabled = true, trueRootIds = null) {
        const zeroVec = { r1: 0, x1: 0, r0: 0, x0: 0 };
        const srcPin = pinMap.get(sourcePinId);
        const hubs = busbarHubIds || new Set();
        const transits = transitHubIds || new Set();
        const roots = trueRootIds || detectTrueFeederRootIds(pins, pinMap, fullPhysAdj, hubs);

        if (!srcPin) {
            return { blockedNodes: new Set(), blockedStartNeighbors: new Set(), upstreamVec: zeroVec, upstreamKm: 0, stationUgKm: 0, parentBrkId: '', parentBrkName: '' };
        }

        const isTrueRootSource = hubs.has(sourcePinId) || (isSubstationBreakerOrSourceNode(srcPin) && roots.has(sourcePinId));

        if (isTrueRootSource) {
            const stUg = computeEffectiveStationUgVector(sourcePinId, fullPhysAdj, stationUgEnabled);
            const blockedNodes = new Set(), blockedStartNeighbors = new Set();
            if (!hubs.has(sourcePinId)) {
                (fullPhysAdj.get(sourcePinId) || []).forEach((nb) => {
                    if (transits.has(nb.toId)) return;
                    const nbP = pinMap.get(nb.toId);
                    if (!nbP) return;
                    if (hubs.has(nb.toId) || (isSubstationBreakerOrSourceNode(nbP) && !isPassableSameFeederSubBreaker(nbP, srcPin, roots))) {
                        blockedNodes.add(nb.toId);
                        blockedStartNeighbors.add(nb.toId);
                    }
                });
            }
            const hasActiveExit = (activeAdj.get(sourcePinId) || []).some((nb) => !blockedStartNeighbors.has(nb.toId));
            if (!hasActiveExit) {
                blockedNodes.clear();
                blockedStartNeighbors.clear();
            }
            return {
                blockedNodes,
                blockedStartNeighbors,
                upstreamVec: { r1: stUg.r1, x1: stUg.x1, r0: stUg.r0, x0: stUg.x0 },
                upstreamKm: 0,
                stationUgKm: stUg.km,
                parentBrkId: '',
                parentBrkName: ''
            };
        }

        const isRootStopNode = (uId, uPin) => hubs.has(uId) || (isSubstationBreakerOrSourceNode(uPin) && roots.has(uId));

        const runDijkstra = (adjGraph, startId, ignoreOpenSw, skipNodeId = null) => {
            const dMap = new Map([[startId, 0]]), vMap = new Map([[startId, { ...zeroVec }]]), vis = new Set(), pq = [{ id: startId, d: 0 }];
            while (pq.length > 0) {
                pq.sort((a, b) => a.d - b.d);
                const { id: u, d: du } = pq.shift();
                if (vis.has(u)) continue;
                vis.add(u);
                if (u !== startId) {
                    const uP = pinMap.get(u), eqT = String(uP?.scadaNode?.t || 'PIN').toUpperCase(), st = String(uP?.scadaNode?.st || 'C').toUpperCase();
                    if (isRootStopNode(u, uP)) continue;
                    if (eqT === 'DDE' || (!ignoreOpenSw && SWITCHABLE_TYPES.has(eqT) && st === 'O')) continue;
                }
                const uVec = vMap.get(u) || zeroVec;
                (adjGraph.get(u) || []).forEach((nb) => {
                    if (nb.toId === skipNodeId) return;
                    const nbP = pinMap.get(nb.toId), nbT = String(nbP?.scadaNode?.t || 'PIN').toUpperCase(), nbSt = String(nbP?.scadaNode?.st || 'C').toUpperCase();
                    if (nbT === 'DDE' || (!ignoreOpenSw && !isRootStopNode(nb.toId, nbP) && SWITCHABLE_TYPES.has(nbT) && nbSt === 'O')) return;
                    const nd = du + nb.lenKm;
                    if (nd < (dMap.get(nb.toId) ?? Infinity)) {
                        dMap.set(nb.toId, nd);
                        const cp = nb.cabProf || PEA_22KV_CABLES.SAC185;
                        vMap.set(nb.toId, {
                            r1: uVec.r1 + cp.r1 * nb.lenKm, x1: uVec.x1 + cp.x1 * nb.lenKm,
                            r0: uVec.r0 + cp.r0 * nb.lenKm, x0: uVec.x0 + cp.x0 * nb.lenKm
                        });
                        pq.push({ id: nb.toId, d: nd });
                    }
                });
            }
            return { dMap, vMap };
        };

        const srcFd = extractPinFeederCode(srcPin);
        const srcGrp = getPinOwnerGroup(srcPin);
        const allPowerSources = pins.filter((p) => p.id !== sourcePinId && getPinOwnerGroup(p) === srcGrp && isRootStopNode(p.id, p));
        const isCompatibleRoot = (b, strictSameFeeder) => {
            const bFd = extractPinFeederCode(b);
            if (strictSameFeeder) return Boolean(srcFd && bFd && bFd === srcFd);
            if (srcFd && bFd && bFd !== srcFd) return false;
            return true;
        };

        let useGraph = activeAdj, ignoreOpen = false;
        let resFromSrc = runDijkstra(useGraph, sourcePinId, false, null);
        let rootPool = allPowerSources.filter((b) => resFromSrc.dMap.has(b.id) && isCompatibleRoot(b, false));

        if (!rootPool.length) {
            rootPool = allPowerSources.filter((b) => resFromSrc.dMap.has(b.id));
        }
        if (!rootPool.length && srcFd) {
            const sameFdRoots = allPowerSources.filter((b) => isCompatibleRoot(b, true));
            if (sameFdRoots.length > 0) {
                useGraph = fullPhysAdj;
                ignoreOpen = true;
                resFromSrc = runDijkstra(useGraph, sourcePinId, true, null);
                rootPool = sameFdRoots.filter((b) => resFromSrc.dMap.has(b.id));
            }
        }
        if (!rootPool.length) {
            const stUgFallback = computeEffectiveStationUgVector(sourcePinId, fullPhysAdj, stationUgEnabled);
            return {
                blockedNodes: new Set(),
                blockedStartNeighbors: new Set(),
                upstreamVec: { r1: stUgFallback.r1, x1: stUgFallback.x1, r0: stUgFallback.r0, x0: stUgFallback.x0 },
                upstreamKm: 0,
                stationUgKm: stUgFallback.km,
                parentBrkId: '',
                parentBrkName: ''
            };
        }

        rootPool.sort((a, b) => {
            const aClosed = String(a.scadaNode?.st || 'C').toUpperCase() !== 'O' ? 1 : 0;
            const bClosed = String(b.scadaNode?.st || 'C').toUpperCase() !== 'O' ? 1 : 0;
            const aFd = (srcFd && extractPinFeederCode(a) === srcFd) ? 1 : 0;
            const bFd = (srcFd && extractPinFeederCode(b) === srcFd) ? 1 : 0;
            return (bFd - aFd) || (bClosed - aClosed) || ((resFromSrc.dMap.get(a.id) ?? Infinity) - (resFromSrc.dMap.get(b.id) ?? Infinity));
        });

        const parentBrk = rootPool[0];
        const stUgRoot = computeEffectiveStationUgVector(parentBrk.id, fullPhysAdj, stationUgEnabled);
        const withSrc = runDijkstra(useGraph, parentBrk.id, ignoreOpen, null);
        const withoutSrc = runDijkstra(useGraph, parentBrk.id, ignoreOpen, sourcePinId);
        const srcDistFromBrk = withSrc.dMap.get(sourcePinId) ?? 0;
        const lineUpVec = withSrc.vMap.get(sourcePinId) || zeroVec;
        const upstreamVec = {
            r1: stUgRoot.r1 + lineUpVec.r1,
            x1: stUgRoot.x1 + lineUpVec.x1,
            r0: stUgRoot.r0 + lineUpVec.r0,
            x0: stUgRoot.x0 + lineUpVec.x0
        };
        const blockedNodes = new Set([parentBrk.id]), blockedStartNeighbors = new Set();

        (useGraph.get(sourcePinId) || []).forEach((nb) => {
            if (transits.has(nb.toId)) return;
            const nbDist = withoutSrc.dMap.get(nb.toId);
            if (nbDist !== undefined && nbDist + nb.lenKm <= srcDistFromBrk + 0.02) {
                blockedStartNeighbors.add(nb.toId);
                blockedNodes.add(nb.toId);
            }
        });
        const hasDownstreamLeft = (activeAdj.get(sourcePinId) || []).some((nb) => !blockedStartNeighbors.has(nb.toId));
        return hasDownstreamLeft
            ? { blockedNodes, blockedStartNeighbors, upstreamVec, upstreamKm: srcDistFromBrk, stationUgKm: stUgRoot.km, parentBrkId: parentBrk.id, parentBrkName: parentBrk.name || '' }
            : { blockedNodes: new Set(), blockedStartNeighbors: new Set(), upstreamVec, upstreamKm: srcDistFromBrk, stationUgKm: stUgRoot.km, parentBrkId: parentBrk.id, parentBrkName: parentBrk.name || '' };
    }

    function findAmpHitDistanceOnSpan(vecStart, cabProfile, spanElecLimitKm, targetAmp, faultType, srcBus, rfOhm, busKv, calFactor, allowClampOrigin) {
        const addSpanVec = (elecKm) => ({
            r1: vecStart.r1 + cabProfile.r1 * elecKm, x1: vecStart.x1 + cabProfile.x1 * elecKm,
            r0: vecStart.r0 + cabProfile.r0 * elecKm, x0: vecStart.x0 + cabProfile.x0 * elecKm
        });
        const iStart = calcFaultCurrentAtVector(vecStart, faultType, srcBus, rfOhm, busKv, calFactor);
        const iEnd = calcFaultCurrentAtVector(addSpanVec(spanElecLimitKm), faultType, srcBus, rfOhm, busKv, calFactor);
        if (targetAmp > iStart) {
            return allowClampOrigin ? { hit: true, deltaElecKm: Math.min(0.02, spanElecLimitKm * 0.5) } : { hit: false, exceedsOriginAmp: iStart };
        }
        if (targetAmp < iEnd) return { hit: false, minAmpAtEnd: iEnd };
        let lo = 0, hi = spanElecLimitKm;
        for (let iter = 0; iter < 26; iter++) {
            const mid = (lo + hi) / 2;
            if (calcFaultCurrentAtVector(addSpanVec(mid), faultType, srcBus, rfOhm, busKv, calFactor) > targetAmp) lo = mid;
            else hi = mid;
        }
        return { hit: true, deltaElecKm: (lo + hi) / 2 };
    }
    // ===== จบพาทที่ 1 / 2 ของไฟล์ scada-fault-locator.js (v3.6.2) =====
        // ===== เริ่มพาทที่ 2 / 2 ของไฟล์ scada-fault-locator.js (v3.6.2 — วางต่อจากพาทที่ 1 / 2 จนจบไฟล์) =====
    // ========================================================================
    // 6. แกนประมวลผลคำนวณระยะสายหลัก + รวมสาย UG สถานี 150 ม. ทั้งโหมดกระแสและรีเลย์
    // ========================================================================
    function collectValidWiredPinIds(pins) {
        const pinById = new Map(pins.map((p) => [p.id, p]));
        const wiredIds = new Set();
        pins.forEach((p) => {
            const pGrp = getPinOwnerGroup(p);
            (p.scadaLines || []).forEach((l) => {
                const dst = l?.to ? pinById.get(l.to) : null;
                if (dst && dst.id !== p.id && getPinOwnerGroup(dst) === pGrp) {
                    wiredIds.add(p.id);
                    wiredIds.add(dst.id);
                }
            });
        });
        return wiredIds;
    }

    function resolveWiredTwinSourcePin(sourcePinId, pins, wiredIds) {
        const rawPin = pins.find((p) => p.id === sourcePinId);
        if (!rawPin || wiredIds.has(sourcePinId)) return rawPin || null;

        const rawGrp = getPinOwnerGroup(rawPin);
        const cleanName = String(rawPin.name || '').trim().toLowerCase();
        const codeMatch = cleanName.match(/\b([a-z]{2,4}\d{1,2}(?:s|cb|rc|vb|vs|vsc|f)-\d+)\b/i);
        const coreCode = codeMatch ? codeMatch[1].toLowerCase() : cleanName;
        const rawFd = extractPinFeederCode(rawPin);

        const wiredCandidates = pins.filter((p) => p.id !== sourcePinId && getPinOwnerGroup(p) === rawGrp && wiredIds.has(p.id) && !isNodeTTap(p, pins));
        const exactTwin = wiredCandidates.find((p) => {
            const pName = String(p.name || '').trim().toLowerCase();
            return pName === cleanName || (coreCode.length >= 4 && pName.includes(coreCode));
        });
        if (exactTwin) return exactTwin;

        if (rawFd) {
            const fdBreakerTwin = wiredCandidates.find((p) => isSubstationBreakerOrSourceNode(p) && extractPinFeederCode(p) === rawFd);
            if (fdBreakerTwin) return fdBreakerTwin;
        }
        return rawPin;
    }

    function traceFaultLocations(sourcePinId, targetKm, tolKm, stopAtOpenSwitch, downstreamOnly, ampCalcCfg = null, filterOpts = {}) {
        const pins = getVisibleScadaPins();
        const wiredIds = collectValidWiredPinIds(pins);
        const resolvedSrcPin = resolveWiredTwinSourcePin(sourcePinId, pins, wiredIds);
        if (!resolvedSrcPin) return { error: 'ไม่พบหมุดต้นทางที่เลือกในผัง' };

        const effectiveSourceId = resolvedSrcPin.id;
        const pinMap = new Map(pins.map((p) => [p.id, p]));
        const srcPin = pinMap.get(effectiveSourceId);

        const autoLateral = filterOpts.autoLateral !== false;
        const stationUg = filterOpts.stationUg !== false;
        const mustPassId = (filterOpts.mustPassId && filterOpts.mustPassId !== effectiveSourceId && pinMap.has(filterOpts.mustPassId)) ? filterOpts.mustPassId : '';
        const bypassIsolateId = (filterOpts.bypassIsolateId && filterOpts.bypassIsolateId !== effectiveSourceId && pinMap.has(filterOpts.bypassIsolateId)) ? filterOpts.bypassIsolateId : '';
        const notPassSet = new Set(Array.from(filterOpts.notPassIds || []).filter((id) => id && id !== effectiveSourceId && id !== mustPassId && pinMap.has(id)));
        const bypassOpenSet = new Set([effectiveSourceId, mustPassId, bypassIsolateId].filter(Boolean));
        const tripStatus = filterOpts.tripStatus || 'AUTO';

        const { adj, fullPhysAdj, physicalEdges, busbarHubIds, trueRootIds } = buildScadaGraphs(pins, pinMap, stopAtOpenSwitch, ampCalcCfg?.cableKey || 'SAC185', autoLateral, bypassOpenSet);
        const { transitHubIds, blockedHubExitPairs } = buildTransitHubsAndFeederGate(effectiveSourceId, pinMap, adj, busbarHubIds);

        if (mustPassId && !busbarHubIds.has(mustPassId)) transitHubIds.add(mustPassId);
        if (bypassIsolateId && !busbarHubIds.has(bypassIsolateId)) transitHubIds.add(bypassIsolateId);

        // กั้นเฉพาะจุดปลดแบ่งเขต ('O') หรือสถานีวงจรอื่น ส่วนอุปกรณ์กลางสายสถานะ 'F' (ทริป/ฟิวส์ขาด) ยอมให้วิ่งทะลุไปหาจุดเสียด้านหลังได้
        const isTraceBarrier = (pinObj) => {
            if (!pinObj || pinObj.id === effectiveSourceId) return false;
            return isBarrierTerminalNode(pinObj, srcPin, stopAtOpenSwitch, bypassOpenSet, busbarHubIds, transitHubIds, trueRootIds);
        };

        const isMidTrippedPin = (p) => {
            if (!p || p.id === effectiveSourceId) return false;
            const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
            const st = String(p.scadaNode?.st || 'C').toUpperCase();
            return SWITCHABLE_TYPES.has(eqT) && st === 'F';
        };

        const lockedFd = filterOpts._lockedFeederCode || '';
        if (lockedFd && !extractPinFeederCode(srcPin)) {
            [effectiveSourceId, ...Array.from(transitHubIds)].forEach((hubId) => {
                const outEdges = (adj.get(hubId) || []).filter((nb) => nb.toId !== effectiveSourceId && !transitHubIds.has(nb.toId));
                const tagged = outEdges.map((nb) => ({
                    toId: nb.toId,
                    fd: resolveBranchFeederCode(hubId, nb.toId, nb.fd, pinMap, adj)
                }));
                if (tagged.some((x) => x.fd === lockedFd)) {
                    tagged.forEach((x) => {
                        if (x.fd && x.fd !== lockedFd) blockedHubExitPairs.add(`${hubId}__${x.toId}`);
                    });
                }
            });
        }

        const startEdges = adj.get(effectiveSourceId) || [];
        if (startEdges.length > 0 && startEdges.every((nb) => isTraceBarrier(pinMap.get(nb.toId)))) {
            const srcFd = extractPinFeederCode(srcPin) || lockedFd;
            startEdges.forEach((nb) => {
                transitHubIds.add(nb.toId);
                if (srcFd) {
                    const outFromNb = (adj.get(nb.toId) || []).filter((x) => x.toId !== effectiveSourceId);
                    const tagged = outFromNb.map((x) => ({ toId: x.toId, fd: resolveBranchFeederCode(nb.toId, x.toId, x.fd, pinMap, adj) }));
                    if (tagged.some((t) => t.fd === srcFd)) {
                        tagged.forEach((t) => { if (t.fd && t.fd !== srcFd) blockedHubExitPairs.add(`${nb.toId}__${t.toId}`); });
                    }
                }
            });
        }

        const upInfo = computeUpstreamFilterAndVector(effectiveSourceId, pins, pinMap, adj, fullPhysAdj, busbarHubIds, transitHubIds, stationUg, trueRootIds);
        const upFilter = downstreamOnly ? upInfo : { blockedNodes: new Set(), blockedStartNeighbors: new Set() };
        const useUpstreamZ = !ampCalcCfg || ampCalcCfg.sourceKey !== 'IDEAL_ZERO';
        const stUgOnlyVec = stationUg ? getStationExitUgVector((upInfo.stationUgKm || 0) * 1000) : { r1: 0, x1: 0, r0: 0, x0: 0 };
        const initVec = useUpstreamZ ? upInfo.upstreamVec : stUgOnlyVec;
        const stationUgMeters = Math.round((upInfo.stationUgKm || 0) * 1000);

        const useMultiCableAmp = Boolean(ampCalcCfg && ampCalcCfg.ampVal > 0 && ampCalcCfg.useAmpSolver !== false);
        const srcBus = ampCalcCfg ? (PEA_SOURCE_BUS_PRESETS[ampCalcCfg.sourceKey] || PEA_SOURCE_BUS_PRESETS.SUB_50MVA) : PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
        const busKv = ampCalcCfg?.busKv || DEFAULT_BUS_KV;
        const calFactor = ampCalcCfg?.calFactor || 1.0;
        const maxOriginAmp = ampCalcCfg ? Math.round(calcFaultCurrentAtVector(initVec, ampCalcCfg.faultType, srcBus, ampCalcCfg.rfOhm, busKv, calFactor)) : 0;
        const allowClampAtRoot = !useUpstreamZ || upInfo.upstreamKm <= 0.05;

        // กรณีเลือกสวิตช์ลูกข่าย (VS/VB/S/DF หรือหมุดย่อย) แล้วกรอกกระแสสูงเกินพิกัดจุดนั้น ให้ถอยกลับไปเริ่มวัดจากต้นทาง CB/RC ของวงจรพร้อมดึงสเกลวงจรต้นทางอัตโนมัติ
        if (useMultiCableAmp && !allowClampAtRoot && ampCalcCfg.ampVal > maxOriginAmp && upInfo.parentBrkId && upInfo.parentBrkId !== effectiveSourceId && !filterOpts._autoSteppedBack) {
            const origFd = extractPinFeederCode(srcPin);
            const parentCalRec = getSourceCalibRecord(upInfo.parentBrkId);
            const steppedAmpCfg = parentCalRec
                ? Object.assign({}, ampCalcCfg, { calFactor: parentCalRec.factor, calRec: parentCalRec })
                : ampCalcCfg;
            const steppedOpts = Object.assign({}, filterOpts, {
                mustPassId: '',
                _autoSteppedBack: true,
                _stepBackTargetId: effectiveSourceId,
                _lockedFeederCode: origFd
            });
            let steppedRes = traceFaultLocations(upInfo.parentBrkId, targetKm, tolKm, stopAtOpenSwitch, true, steppedAmpCfg, steppedOpts);
            if ((!steppedRes || !steppedRes.candidates?.length) && stopAtOpenSwitch) {
                steppedRes = traceFaultLocations(upInfo.parentBrkId, targetKm, tolKm, false, true, steppedAmpCfg, steppedOpts);
            }
            if (steppedRes && !steppedRes.error && steppedRes.candidates?.length > 0) {
                steppedRes.autoSteppedBackInfo = {
                    fromPinId: effectiveSourceId,
                    fromPinName: srcPin.name,
                    fromMaxAmp: maxOriginAmp,
                    toBrkName: steppedRes.srcPin?.name || upInfo.parentBrkName
                };
                return steppedRes;
            }
        }

        // ชดเชยค่ารีแอกแตนซ์ของสาย UG ในสถานี 150 ม. สำหรับโหมดระบุระยะทางจากรีเลย์ (กม.) เฉพาะที่หัววงจรต้นทาง
        const defaultCabKey = ampCalcCfg?.cableKey || document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
        const refCabForRelay = PEA_22KV_CABLES[defaultCabKey] || PEA_22KV_CABLES.SAC185;
        const isRootForRelayUg = busbarHubIds.has(effectiveSourceId) || (isSubstationBreakerOrSourceNode(srcPin) && trueRootIds.has(effectiveSourceId));
        const ugRelayEqKm = (!useMultiCableAmp && stationUg && upInfo.stationUgKm > 0 && isRootForRelayUg)
            ? (upInfo.stationUgKm * (PEA_22KV_CABLES.UG240.x1 / (refCabForRelay.x1 || 0.345)))
            : 0;
        const initRelayKm = (ugRelayEqKm > 0 && targetKm > ugRelayEqKm + 0.02) ? ugRelayEqKm : 0;

        // คัดกรองและตัดกิ่งสายแยกย่อย (A / B / C) ที่ไม่เกี่ยวข้องกับเฟสที่เกิดฟอลต์ออกอัตโนมัติ
        const PhaseMod = window.PeaScadaPhase || null;
        const targetFaultPhases = filterOpts.faultPhases || ampCalcCfg?.faultPhases || 'ALL';
        const effectiveFaultTypeForPhase = ampCalcCfg?.faultType || filterOpts.faultType || 'LL';
        const phasePruning = PhaseMod ? PhaseMod.evaluateGraphPhasePruning({
            sourceId: effectiveSourceId,
            pinMap,
            physicalEdges,
            faultType: effectiveFaultTypeForPhase,
            faultPhases: targetFaultPhases,
            blockedNodes: upFilter.blockedNodes,
            blockedStartNeighbors: upFilter.blockedStartNeighbors,
            blockedHubExitPairs,
            notPassSet,
            isBarrierFn: isTraceBarrier
        }) : null;
        const prunedEdgeIds = phasePruning?.prunedEdgeIds || null;

        const elecDist = new Map([[effectiveSourceId, 0]]);
        const relayDist = new Map([[effectiveSourceId, initRelayKm]]);
        const groundDist = new Map([[effectiveSourceId, 0]]);
        const vecMap = new Map([[effectiveSourceId, { ...initVec }]]);
        const parentMap = new Map();
        const behindDfMap = new Map([[effectiveSourceId, srcPin.scadaNode?.t === 'DF']]);
        const trippedAncestorMap = new Map([[effectiveSourceId, null]]);
        const visited = new Set(), pq = [{ id: effectiveSourceId, cost: 0 }];

        while (pq.length > 0) {
            pq.sort((a, b) => a.cost - b.cost);
            const { id: u } = pq.shift();
            if (visited.has(u)) continue;
            visited.add(u);

            if (u !== effectiveSourceId && notPassSet.has(u)) continue;
            const uPin = pinMap.get(u);
            if (isTraceBarrier(uPin)) continue;

            const uElec = elecDist.get(u) || 0;
            const uRelay = relayDist.get(u) || 0;
            const uGround = groundDist.get(u) || 0;
            const uVec = vecMap.get(u) || initVec;
            const uBehindDf = Boolean(behindDfMap.get(u));
            const uTrippedPin = isMidTrippedPin(uPin) ? uPin : (trippedAncestorMap.get(u) || null);

            (adj.get(u) || []).forEach((nb) => {
                if (prunedEdgeIds && nb.edgeId && prunedEdgeIds.has(nb.edgeId)) return;
                if ((u === effectiveSourceId && upFilter.blockedStartNeighbors.has(nb.toId)) || upFilter.blockedNodes.has(nb.toId)) return;
                if (blockedHubExitPairs.has(`${u}__${nb.toId}`)) return;
                if (isTraceBarrier(pinMap.get(nb.toId))) return;

                const nextElec = uElec + nb.lenKm;
                const nextRelay = uRelay + nb.relayKm;
                const nextCost = useMultiCableAmp ? nextElec : nextRelay;
                const curBest = useMultiCableAmp ? (elecDist.get(nb.toId) ?? Infinity) : (relayDist.get(nb.toId) ?? Infinity);

                if (nextCost < curBest) {
                    elecDist.set(nb.toId, nextElec);
                    relayDist.set(nb.toId, nextRelay);
                    groundDist.set(nb.toId, uGround + nb.groundKm);
                    vecMap.set(nb.toId, {
                        r1: uVec.r1 + nb.cabProf.r1 * nb.lenKm, x1: uVec.x1 + nb.cabProf.x1 * nb.lenKm,
                        r0: uVec.r0 + nb.cabProf.r0 * nb.lenKm, x0: uVec.x0 + nb.cabProf.x0 * nb.lenKm
                    });
                    behindDfMap.set(nb.toId, uBehindDf || pinMap.get(nb.toId)?.scadaNode?.t === 'DF');
                    trippedAncestorMap.set(nb.toId, uTrippedPin);
                    parentMap.set(nb.toId, { prevId: u, segElecKm: nb.lenKm, segRelayKm: nb.relayKm, segGroundKm: nb.groundKm, pts: nb.pts });
                    pq.push({ id: nb.toId, cost: nextCost });
                }
            });
        }

        const tracedSegments = [], rfArcZones = [], rawCandidates = [];
        let maxReachKm = 0, furthestPin = srcPin, minEndFaultAmp = Infinity, exceededMidSwitchAmp = false;
        elecDist.forEach((dVal, pid) => { if (dVal > maxReachKm) { maxReachKm = dVal; furthestPin = pinMap.get(pid) || srcPin; } });

        const evaluateDirectedSpan = (fromId, toId, pts, fullGroundKm, fullElecKm, spanElecLimitKm, edgeRecord) => {
            if (spanElecLimitKm <= 1e-6 || (fromId === effectiveSourceId && upFilter.blockedStartNeighbors.has(toId))) return;
            if (blockedHubExitPairs.has(`${fromId}__${toId}`)) return;

            const dstPin = pinMap.get(toId);
            if (toId !== effectiveSourceId && !transitHubIds.has(toId)) {
                if (busbarHubIds.has(toId)) return;
                if (isSubstationBreakerOrSourceNode(dstPin) && !isPassableSameFeederSubBreaker(dstPin, srcPin, trueRootIds)) return;
            }

            const duElec = elecDist.get(fromId);
            const duRelay = relayDist.get(fromId);
            if (duElec === undefined || duRelay === undefined) return;

            if (notPassSet.size > 0 && hasAnyAncestorInSet(fromId, notPassSet, parentMap)) return;
            const passedMustNode = !mustPassId || isNodeOnAncestorChain(fromId, mustPassId, parentMap);

            const slack = fullGroundKm > 1e-6 ? (fullElecKm / fullGroundKm) : OVERHEAD_SAG_FACTOR;
            const x1Ratio = edgeRecord.x1Ratio || 1.0;
            const spanGroundLimitKm = spanElecLimitKm / slack;
            const spanRelayLimitKm = spanElecLimitKm * x1Ratio;
            const endElecKm = duElec + spanElecLimitKm;
            const endRelayKm = duRelay + spanRelayLimitKm;
            if (endElecKm > maxReachKm) { maxReachKm = endElecKm; furthestPin = dstPin || furthestPin; }
            const spanPts = spanGroundLimitKm < fullGroundKm - 1e-5 ? slicePolylineUpToGroundKm(pts, spanGroundLimitKm).path : pts;

            let hitDeltaElecKm = null;
            if (useMultiCableAmp) {
                const uVec = vecMap.get(fromId) || initVec;
                const ampCheck = findAmpHitDistanceOnSpan(
                    uVec, edgeRecord.cabProf, spanElecLimitKm,
                    ampCalcCfg.ampVal, ampCalcCfg.faultType, srcBus, ampCalcCfg.rfOhm, busKv, calFactor,
                    fromId === effectiveSourceId && allowClampAtRoot
                );
                if (!ampCheck.hit) {
                    if (ampCheck.exceedsOriginAmp && fromId === effectiveSourceId) exceededMidSwitchAmp = true;
                    if (ampCheck.minAmpAtEnd !== undefined) {
                        if (ampCheck.minAmpAtEnd < minEndFaultAmp) minEndFaultAmp = ampCheck.minAmpAtEnd;
                        if (passedMustNode && spanPts.length >= 2) tracedSegments.push(spanPts);
                    }
                    return;
                }
                hitDeltaElecKm = ampCheck.deltaElecKm;

                if (passedMustNode && ampCalcCfg.faultType === 'LG' && (ampCalcCfg.rfOhm || 0) === 0) {
                    const rf2Check = findAmpHitDistanceOnSpan(uVec, edgeRecord.cabProf, spanElecLimitKm, ampCalcCfg.ampVal, 'LG', srcBus, 2.5, busKv, calFactor, false);
                    const startArcG = rf2Check.hit ? (rf2Check.deltaElecKm / slack) : 0;
                    const endArcG = hitDeltaElecKm / slack;
                    if (endArcG - startArcG > 0.04) {
                        const arcPath = slicePolylineBetweenGroundKm(pts, startArcG, endArcG);
                        if (arcPath.length >= 2) rfArcZones.push(arcPath);
                    }
                }
            } else {
                if (endRelayKm < targetKm) {
                    if (passedMustNode && spanPts.length >= 2) tracedSegments.push(spanPts);
                    return;
                }
                if (!(duRelay < targetKm && targetKm <= endRelayKm)) return;
                const hitDeltaRelayKm = targetKm - duRelay;
                hitDeltaElecKm = hitDeltaRelayKm / Math.max(0.15, x1Ratio);
            }

            if (!passedMustNode) return;

            const hitDeltaGroundKm = Math.min(fullGroundKm, hitDeltaElecKm / slack);
            const sliced = slicePolylineUpToGroundKm(pts, hitDeltaGroundKm);
            if (sliced.path.length >= 2) tracedSegments.push(sliced.path);
            const candLat = Number(sliced.point[0].toFixed(6)), candLon = Number(sliced.point[1].toFixed(6));
            if (rawCandidates.some((ex) => haversineKm(ex.lat, ex.lon, candLat, candLon) < 0.001)) return;

            const uVec = vecMap.get(fromId) || initVec;
            const vecAtHit = {
                r1: uVec.r1 + edgeRecord.cabProf.r1 * hitDeltaElecKm,
                x1: uVec.x1 + edgeRecord.cabProf.x1 * hitDeltaElecKm,
                r0: uVec.r0 + edgeRecord.cabProf.r0 * hitDeltaElecKm,
                x0: uVec.x0 + edgeRecord.cabProf.x0 * hitDeltaElecKm
            };

            const fromPinObj = pinMap.get(fromId);
            const activeTrippedPin = (isMidTrippedPin(fromPinObj) && parentMap.get(fromId)?.prevId !== toId)
                ? fromPinObj
                : (trippedAncestorMap.get(fromId) || null);

            let refPin = fromPinObj, refOffsetGroundKm = hitDeltaGroundKm, walkId = fromId, guard = 0;
            while (isNodeTTap(refPin, pins) && parentMap.has(walkId) && guard++ < 40) {
                const pInfo = parentMap.get(walkId);
                refOffsetGroundKm += pInfo.segGroundKm;
                walkId = pInfo.prevId;
                refPin = pinMap.get(walkId) || refPin;
            }

            const effEdgeMask = (phasePruning?.edgeAvailMask?.get(edgeRecord.edgeId)) || edgeRecord.phaseMask || 7;
            const effPhaseCode = PhaseMod ? PhaseMod.maskToPhaseCode(effEdgeMask) : 'ABC';
            const edgePhaseTag = (effPhaseCode !== 'ABC' && PhaseMod) ? ` • ${PhaseMod.getPhaseMeta(effPhaseCode).shortTh}` : '';
            const specTxt = (edgeRecord.edge.lb || (edgeRecord.isAutoLateral ? `${edgeRecord.cabProf.short} (ประเมินสายกิ่ง)` : edgeRecord.cabProf.short)) + edgePhaseTag;
            const isBehindDf = Boolean(behindDfMap.get(fromId) || edgeRecord.behindDf);
            const tolGround = tolKm / slack;
            const refNameStr = refPin ? refPin.name : '-';
            const nearbyLandmark = findNearbyLandmarkPin(candLat, candLon, pins, refNameStr);

            rawCandidates.push({
                lat: candLat, lon: candLon,
                fromId, toId,
                totalActualKm: Number((duElec + hitDeltaElecKm).toFixed(2)),
                totalGroundKm: Number(((groundDist.get(fromId) || 0) + hitDeltaGroundKm).toFixed(2)),
                totalRelayEqKm: Number((duRelay + hitDeltaElecKm * x1Ratio).toFixed(2)),
                refPinName: refNameStr,
                refOffsetMeters: Math.round(refOffsetGroundKm * 1000),
                towardName: resolveRealDestinationName(toId, fromId, pinMap, adj, pins),
                spec: specTxt,
                phaseCode: effPhaseCode,
                isAutoLateral: Boolean(edgeRecord.isAutoLateral),
                isBehindDf,
                trippedPinName: activeTrippedPin ? (activeTrippedPin.name || '') : '',
                vecAtHit,
                nearbyLandmark,
                tolZonePath: tolGround > 0 ? slicePolylineBetweenGroundKm(pts, Math.max(0, hitDeltaGroundKm - tolGround), Math.min(fullGroundKm, hitDeltaGroundKm + tolGround)) : []
            });
        };

        physicalEdges.forEach((er) => {
            if (prunedEdgeIds && prunedEdgeIds.has(er.edgeId)) return;
            if (upFilter.blockedNodes.has(er.uId) || upFilter.blockedNodes.has(er.vId)) return;
            const hasU = elecDist.has(er.uId) && !notPassSet.has(er.uId) && !isTraceBarrier(pinMap.get(er.uId));
            const hasV = elecDist.has(er.vId) && !notPassSet.has(er.vId) && !isTraceBarrier(pinMap.get(er.vId));
            const L = er.elecLenKm;
            if (hasU && hasV) {
                const du = elecDist.get(er.uId), dv = elecDist.get(er.vId);
                const splitFromU = Math.max(0, Math.min(L, (dv - du + L) / 2)), splitFromV = L - splitFromU;
                if (splitFromU > 1e-5) evaluateDirectedSpan(er.uId, er.vId, er.fwdPts, er.groundLenKm, L, splitFromU, er);
                if (splitFromV > 1e-5) evaluateDirectedSpan(er.vId, er.uId, er.revPts, er.groundLenKm, L, splitFromV, er);
            } else if (hasU && !hasV) evaluateDirectedSpan(er.uId, er.vId, er.fwdPts, er.groundLenKm, L, L, er);
            else if (!hasU && hasV) evaluateDirectedSpan(er.vId, er.uId, er.revPts, er.groundLenKm, L, L, er);
        });

        // กรณีระยะคำนวณสั้นกว่าจุดเห็นฟอลต์ (FI) ที่ระบุ ให้บีบโซนไปเริ่มฝั่งท้ายน้ำหลังตัว FI เท่านั้น (ไม่ชี้ถอยหลังกลับสถานี)
        let clampedToMustPass = false;
        if (rawCandidates.length === 0 && mustPassId && elecDist.has(mustPassId) && !notPassSet.has(mustPassId)) {
            const mpPin = pinMap.get(mustPassId);
            const mpElec = elecDist.get(mustPassId) ?? 0;
            const mpParentId = parentMap.get(mustPassId)?.prevId || '';
            const mpOut = (adj.get(mustPassId) || []).filter((nb) => {
                if (prunedEdgeIds && nb.edgeId && prunedEdgeIds.has(nb.edgeId)) return false;
                if (nb.toId === effectiveSourceId || nb.toId === mpParentId) return false;
                if (upFilter.blockedNodes.has(nb.toId) || blockedHubExitPairs.has(`${mustPassId}__${nb.toId}`)) return false;
                if (isNodeOnAncestorChain(mustPassId, nb.toId, parentMap)) return false;
                const nbPin = pinMap.get(nb.toId);
                if (!transitHubIds.has(nb.toId)) {
                    if (busbarHubIds.has(nb.toId)) return false;
                    if (isSubstationBreakerOrSourceNode(nbPin) && !isPassableSameFeederSubBreaker(nbPin, srcPin, trueRootIds)) return false;
                }
                const nbElec = elecDist.get(nb.toId);
                if (nbElec !== undefined && nbElec < mpElec - 1e-4) return false;
                return true;
            });

            if (mpOut.length > 0 && mpPin) {
                clampedToMustPass = true;
                let walkCur = mustPassId, walkGuard = 0;
                while (parentMap.has(walkCur) && walkGuard++ < 200) {
                    const pStep = parentMap.get(walkCur);
                    if (pStep.pts?.length >= 2) tracedSegments.push(pStep.pts);
                    walkCur = pStep.prevId;
                }

                const mpTrippedPin = isMidTrippedPin(mpPin) ? mpPin : (trippedAncestorMap.get(mustPassId) || null);
                const mpVec = vecMap.get(mustPassId) || initVec;

                mpOut.slice(0, 2).forEach((nb) => {
                    const isBracketedByNotPass = notPassSet.has(nb.toId);
                    const stepG = isBracketedByNotPass ? (nb.groundKm * 0.5) : Math.min(0.15, nb.groundKm * 0.5);
                    const segSlack = nb.groundKm > 1e-6 ? (nb.lenKm / nb.groundKm) : OVERHEAD_SAG_FACTOR;
                    const segX1Ratio = nb.lenKm > 1e-6 ? (nb.relayKm / nb.lenKm) : 1.0;
                    const stepElec = stepG * segSlack;
                    const sl = slicePolylineUpToGroundKm(nb.pts, stepG);
                    if (sl.path.length >= 2) tracedSegments.push(sl.path);
                    const candLat = Number(sl.point[0].toFixed(6)), candLon = Number(sl.point[1].toFixed(6));
                    const clampVec = {
                        r1: mpVec.r1 + nb.cabProf.r1 * stepElec,
                        x1: mpVec.x1 + nb.cabProf.x1 * stepElec,
                        r0: mpVec.r0 + nb.cabProf.r0 * stepElec,
                        x0: mpVec.x0 + nb.cabProf.x0 * stepElec
                    };
                    const clampEdgeMask = (phasePruning?.edgeAvailMask?.get(nb.edgeId)) || nb.phaseMask || 7;
                    const clampPhaseCode = PhaseMod ? PhaseMod.maskToPhaseCode(clampEdgeMask) : (nb.phaseCode || 'ABC');
                    const clampPhaseTag = (clampPhaseCode !== 'ABC' && PhaseMod) ? ` • ${PhaseMod.getPhaseMeta(clampPhaseCode).shortTh}` : '';
                    rawCandidates.push({
                        lat: candLat, lon: candLon,
                        fromId: mustPassId, toId: nb.toId,
                        totalActualKm: Number((mpElec + stepElec).toFixed(2)),
                        totalGroundKm: Number(((groundDist.get(mustPassId) || 0) + stepG).toFixed(2)),
                        totalRelayEqKm: Number(((relayDist.get(mustPassId) || 0) + stepElec * segX1Ratio).toFixed(2)),
                        refPinName: mpPin.name,
                        refOffsetMeters: Math.round(stepG * 1000),
                        towardName: resolveRealDestinationName(nb.toId, mustPassId, pinMap, adj, pins),
                        spec: nb.cabProf.short + clampPhaseTag,
                        phaseCode: clampPhaseCode,
                        isAutoLateral: false,
                        isBehindDf: Boolean(behindDfMap.get(mustPassId)),
                        trippedPinName: mpTrippedPin ? (mpTrippedPin.name || '') : '',
                        vecAtHit: clampVec,
                        nearbyLandmark: findNearbyLandmarkPin(candLat, candLon, pins, mpPin.name),
                        tolZonePath: slicePolylineBetweenGroundKm(nb.pts, 0, isBracketedByNotPass ? nb.groundKm : Math.min(nb.groundKm, 0.35)),
                        clampedByFi: true,
                        bracketedPinName: isBracketedByNotPass ? (pinMap.get(nb.toId)?.name || '') : ''
                    });
                });
            }
        }

        const outageReports = getRecentActiveOutageReports();
        const historyHotspots = getHistoricalFaultHotspots();
        const stepBackTargetId = filterOpts._stepBackTargetId || '';

        rawCandidates.forEach((c) => {
            let score = rawCandidates.length === 1 ? 88 : 64;
            const reasons = [];

            if (stepBackTargetId && pinMap.has(stepBackTargetId)) {
                if (isNodeOnAncestorChain(stepBackTargetId, c.toId, parentMap) || isNodeOnAncestorChain(stepBackTargetId, c.fromId, parentMap)) {
                    score += 18;
                    reasons.push(`🎯 อยู่บนแนวสายเมนก่อนถึง ${pinMap.get(stepBackTargetId)?.name || ''}`);
                }
            }

            if (!useMultiCableAmp && ampCalcCfg?.ampVal > 0 && c.vecAtHit) {
                const boltedMaxA = calcFaultCurrentAtVector(c.vecAtHit, ampCalcCfg.faultType, srcBus, 0, busKv, calFactor);
                c.boltedMaxAmp = Math.round(boltedMaxA);
                c.candImpliedRf = estimateImpliedRfOhm(c.vecAtHit, ampCalcCfg.ampVal, ampCalcCfg.faultType, srcBus, busKv, calFactor);
                if (ampCalcCfg.ampVal > boltedMaxA * 1.12) {
                    score -= 26;
                    reasons.push(`⚠️ กระแสจริงสูงกว่าพิกัดลัดวงจรสูงสุดของกิ่งนี้ (~${c.boltedMaxAmp.toLocaleString()} A)`);
                } else {
                    score += 11;
                    reasons.push(`⚡ สอดคล้องพิกัดลัดวงจรของสาย (ช็อตตรงสูงสุด ~${c.boltedMaxAmp.toLocaleString()} A)`);
                }
            }

            if (c.trippedPinName) {
                score += 15;
                reasons.push(`💥 อยู่ท้ายอุปกรณ์สถานะทริป/ฟิวส์ขาด (${c.trippedPinName})`);
            }
            if (phasePruning?.requirement?.isFiltering && c.phaseCode && c.phaseCode !== 'ABC' && PhaseMod) {
                score += 8;
                reasons.push(`⚡ กิ่งสายแยกตรงเฟสที่เกิดเหตุ (${PhaseMod.getPhaseMeta(c.phaseCode).shortTh})`);
            }

            if (mustPassId) {
                score += 14;
                reasons.push(`📟 ผ่านจุดเห็นฟอลต์ (${pinMap.get(mustPassId)?.name || 'FI'})`);
            }
            if (c.bracketedPinName) {
                score += 12;
                reasons.push(`📌 บีบโซนก่อนถึงจุดไฟไม่ผ่าน (${c.bracketedPinName})`);
            } else if (c.clampedByFi) {
                reasons.push('📌 ปรับตำแหน่งเริ่มหลังจุดเห็นฟอลต์จริง');
            }
            if (bypassIsolateId && isNodeOnAncestorChain(c.fromId, bypassIsolateId, parentMap)) {
                score += 12;
                reasons.push(`🔓 อยู่ในโซนหลังสวิตช์ที่สั่งปลด (${pinMap.get(bypassIsolateId)?.name || ''})`);
            }
            if (tripStatus === 'TL') {
                if (!c.isBehindDf && !c.isAutoLateral) {
                    score += 14;
                    reasons.push('⚡ สายเมนหลักสอดคล้องเหตุ T/L');
                } else if (c.isBehindDf && !c.trippedPinName) {
                    score -= 12;
                }
            }

            if (outageReports.length > 0) {
                const dsPts = collectDownstreamSamplePoints(c.toId, c.fromId, adj, parentMap, 60);
                let directHits = 0, downstreamHits = 0, bestReportLabel = '';
                outageReports.forEach((rep) => {
                    const dDirect = haversineKm(c.lat, c.lon, rep.lat, rep.lon);
                    if (dDirect <= 0.70) {
                        directHits += rep.isPrimary ? 2 : 1;
                        if (!bestReportLabel) bestReportLabel = rep.label;
                        return;
                    }
                    for (let i = 0; i < dsPts.length; i += 2) {
                        if (haversineKm(dsPts[i][0], dsPts[i][1], rep.lat, rep.lon) <= 0.55) {
                            downstreamHits++;
                            if (!bestReportLabel) bestReportLabel = rep.label;
                            break;
                        }
                    }
                });
                if (directHits > 0) {
                    score += Math.min(30, 20 + (directHits - 1) * 6);
                    reasons.push(`📞 ใกล้จุดรับแจ้งไฟดับ (${bestReportLabel})`);
                } else if (downstreamHits > 0) {
                    score += Math.min(22, 14 + (downstreamHits - 1) * 4);
                    reasons.push(`📞 มีผู้แจ้งไฟดับปลายสายกิ่งนี้ (${downstreamHits} จุด)`);
                }
            }

            if (historyHotspots.length > 0) {
                const pastHit = historyHotspots.find((h) => haversineKm(c.lat, c.lon, h.lat, h.lon) <= 0.35);
                if (pastHit) {
                    score += 6;
                    reasons.push(`🕘 เคยเกิดเหตุซ้ำบริเวณนี้ (${pastHit.cause})`);
                }
            }

            c.confidencePct = Math.max(18, Math.min(98, Math.round(score)));
            c.reasons = reasons;
        });

        rawCandidates.sort((a, b) => (b.confidencePct - a.confidencePct) || (a.totalActualKm - b.totalActualKm));

        let impliedRfOhm = null;
        if (!useMultiCableAmp && ampCalcCfg?.ampVal > 0 && rawCandidates.length > 0) {
            impliedRfOhm = rawCandidates[0].candImpliedRf ?? estimateImpliedRfOhm(rawCandidates[0].vecAtHit, ampCalcCfg.ampVal, ampCalcCfg.faultType, srcBus, busKv, calFactor);
        }

        return {
            srcPin, redirectedFromUnwired: effectiveSourceId !== sourcePinId,
            targetKm, tolKm, tracedSegments, rfArcZones,
            candidates: rawCandidates, maxReachKm, furthestPin,
            ampCalcCfg, minEndFaultAmp,
            upstreamKm: useUpstreamZ ? upInfo.upstreamKm : 0,
            stationUgMeters,
            exceededMidSwitchAmp, maxOriginAmp,
            mustPassPin: mustPassId ? pinMap.get(mustPassId) : null,
            bypassIsolatePin: bypassIsolateId ? pinMap.get(bypassIsolateId) : null,
            excludedPinsList: Array.from(notPassSet).map((id) => pinMap.get(id)).filter(Boolean),
            clampedToMustPass, impliedRfOhm, distMap: elecDist, vecMap,
            phasePruning
        };
    }

    // ========================================================================
    // 7. การจัดการ UI, ให้ CB/RC ทุกตัวอยู่กลุ่มต้นทางจ่ายไฟ & เทียบสเกลวงจร
    // ========================================================================
    function clearFaultLocatorOverlay() {
        faultLayerGroup?.clearLayers();
        lastFaultResult = null;
        selectedFaultCandidateIdx = 0;
        const resBox = document.getElementById('scadaFaultResultBox');
        if (resBox) { resBox.innerHTML = ''; resBox.classList.add('hidden'); }
    }

    function renderExcludedNotPassChips() {
        const bar = document.getElementById('scadaFaultExcludedChipsBar');
        if (!bar) return;
        if (excludedNotPassIds.size === 0) {
            bar.innerHTML = '';
            bar.classList.add('hidden');
            return;
        }
        const pins = getVisibleScadaPins();
        const pinMap = new Map(pins.map((p) => [p.id, p]));
        const chipsHtml = Array.from(excludedNotPassIds).map((id) => {
            const p = pinMap.get(id);
            if (!p) return '';
            const safeId = escJsAttr(id);
            return `<span class="inline-flex items-center gap-1 bg-rose-950/90 text-rose-200 border border-rose-400/50 px-2 py-0.5 rounded-full text-[10px] font-bold">🚫 ${escHtml(p.name)} <button type="button" onclick="removeFaultExcludedNotPassPin('${safeId}')" class="text-amber-300 hover:text-white font-extrabold ml-0.5">✕</button></span>`;
        }).filter(Boolean);

        if (!chipsHtml.length) {
            excludedNotPassIds.clear();
            bar.innerHTML = '';
            bar.classList.add('hidden');
            return;
        }
        chipsHtml.push(`<button type="button" onclick="clearAllFaultExcludedPins()" class="text-[10px] text-slate-300 hover:text-white underline px-1">ล้างจุดตัดทั้งหมด</button>`);
        bar.innerHTML = chipsHtml.join('');
        bar.classList.remove('hidden');
    }

    function addFaultExcludedNotPassPin(pinId) {
        const sel = document.getElementById('scadaFaultNotPassSelect');
        const id = String(pinId || sel?.value || '').trim();
        if (sel) sel.value = '';
        if (!id) return;
        const mpId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
        if (id === mpId) {
            return window.showToast?.('⚠️ หมุดนี้ถูกเลือกเป็นจุดเห็นฟอลต์อยู่แล้ว ไม่สามารถตั้งเป็นจุดไฟไม่ผ่านซ้ำกันได้');
        }
        excludedNotPassIds.add(id);
        renderExcludedNotPassChips();
        if (lastFaultResult) executeFaultDistanceSearch(0, 'auto');
    }

    function removeFaultExcludedNotPassPin(pinId) {
        excludedNotPassIds.delete(String(pinId || ''));
        renderExcludedNotPassChips();
        if (lastFaultResult) executeFaultDistanceSearch(0, 'auto');
    }

    function clearAllFaultExcludedPins() {
        excludedNotPassIds.clear();
        renderExcludedNotPassChips();
        if (lastFaultResult) executeFaultDistanceSearch(0, 'auto');
    }

    function onFaultConstraintChanged() {
        onFaultAmpParamsChanged(false);
        if (lastFaultResult) executeFaultDistanceSearch(0, 'auto');
    }

    function onFaultTargetPhaseChanged() {
        const PhaseMod = window.PeaScadaPhase;
        const targetSel = document.getElementById('scadaFaultTargetPhaseSelect');
        const typeSel = document.getElementById('scadaFaultPhaseSelect');
        if (PhaseMod && targetSel && typeSel) {
            const normTarget = PhaseMod.normalizeFaultTargetPhases(targetSel.value);
            const synced = PhaseMod.syncFaultTypeWithTargetPhases(typeSel.value, normTarget);
            if (synced?.faultType && typeSel.value !== synced.faultType) typeSel.value = synced.faultType;
        }
        onFaultAmpParamsChanged(Boolean(lastFaultResult));
    }

    function onFaultPhaseTypeChanged() {
        const PhaseMod = window.PeaScadaPhase;
        const targetSel = document.getElementById('scadaFaultTargetPhaseSelect');
        const typeSel = document.getElementById('scadaFaultPhaseSelect');
        if (PhaseMod && targetSel && typeSel) {
            const synced = PhaseMod.syncTargetPhasesWithFaultType(typeSel.value, targetSel.value);
            if (synced?.faultPhases && targetSel.value !== synced.faultPhases) targetSel.value = synced.faultPhases;
        }
        onFaultAmpParamsChanged(true);
    }

    function resetFaultLocatorInputs(silent = false) {
        activePacketApplySeq++;
        lastEditedMetric = 'auto';
        incomingReporterCoords = null;
        excludedNotPassIds.clear();
        renderExcludedNotPassChips();
        try { localStorage.removeItem(FAULT_PKT_KEY); } catch (e) {}

        ['scadaFaultKmInput', 'scadaFaultAmpInput', 'scadaFaultRfInput'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        ['scadaFaultMustPassSelect', 'scadaFaultNotPassSelect', 'scadaFaultBypassIsolateSelect'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const tripSel = document.getElementById('scadaFaultTripModeSelect');
        if (tripSel) tripSel.value = 'AUTO';
        const targetPhSel = document.getElementById('scadaFaultTargetPhaseSelect');
        if (targetPhSel) targetPhSel.value = 'ALL';
        const phSel = document.getElementById('scadaFaultPhaseSelect');
        if (phSel) phSel.value = 'LL';
        const tolSel = document.getElementById('scadaFaultTolSelect');
        if (tolSel) tolSel.value = '0.15';
        saveCalcPrefs({ faultType: 'LL' });

        const hintEl = document.getElementById('scadaFaultAmpCalcBadge');
        if (hintEl) {
            hintEl.textContent = DEFAULT_AMP_HINT_TEXT;
            hintEl.className = 'text-[10.5px] text-slate-400';
        }
        clearFaultLocatorOverlay();
        if (!silent) window.showToast?.('🧹 ล้างค่าคำนวณ ตัวกรอง FI และหมุดคาดการณ์เรียบร้อยแล้ว');
    }

    function clearQuickFaultLocatorFromMainForm(silent = false) {
        ['tab1QuickFaultAmpInput', 'tab1QuickFaultKmInput'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const typeSel = document.getElementById('tab1QuickFaultTypeSelect');
        if (typeSel) typeSel.value = 'AUTO';
        syncMainFormFaultCurrentsToQuickBar();
        try { localStorage.removeItem(FAULT_PKT_KEY); } catch (e) {}

        const clearPkt = { type: 'SCADA_CLEAR_FAULT_LOCATOR', ts: Date.now() };
        try { faultBc?.postMessage(clearPkt); } catch (e) {}
        try { document.getElementById('leftBrowserIframe')?.contentWindow?.postMessage(clearPkt, getSafePostOrigin()); } catch (e) {}
        if (!silent) window.showToast?.('🧹 ล้างค่าระยะฟอลต์เรียบร้อยแล้ว');
    }

    function findMatchingPinByTextHint(hintText, candidatePins) {
        const clean = String(hintText || '').replace(/\(ID[^)]*\)/gi, '').trim().toLowerCase();
        if (clean.length < 2 || !Array.isArray(candidatePins)) return null;
        const exact = candidatePins.find((p) => String(p.name || '').trim().toLowerCase() === clean || String(p.scadaNode?.id || '').trim().toLowerCase() === clean);
        if (exact) return exact;
        const devRe = new RegExp(`(?:^|[^a-z0-9])${escapeRe(clean)}(?![0-9])`, 'i');
        const bHit = candidatePins.find((p) => devRe.test(String(p.name || '').trim()));
        if (bHit) return bHit;
        return candidatePins
            .filter((p) => String(p.name || '').trim().length >= 4)
            .sort((a, b) => String(b.name || '').length - String(a.name || '').length)
            .find((p) => new RegExp(`(?:^|[^a-z0-9])${escapeRe(String(p.name || '').trim())}(?![0-9])`, 'i').test(clean)) || null;
    }

    function populateFilterAndCalibDropdowns(allCandidates, srcId) {
        const mpSel = document.getElementById('scadaFaultMustPassSelect');
        const npSel = document.getElementById('scadaFaultNotPassSelect');
        const isoSel = document.getElementById('scadaFaultBypassIsolateSelect');
        const calRefSel = document.getElementById('scadaCalibRefPinSelect');

        const isGlobal = getCurrentScopeKey() === '__ADMIN_ALL__';
        const srcPinObj = allCandidates.find((p) => p.id === srcId);
        const srcGrp = srcPinObj ? getPinOwnerGroup(srcPinObj) : null;

        const filteredPins = allCandidates.filter((p) => {
            if (p.id === srcId || String(p.scadaNode?.t || '').toUpperCase() === 'GEN') return false;
            if (srcGrp && getPinOwnerGroup(p) !== srcGrp) return false;
            return true;
        });

        const switchOpts = filteredPins.map((p) => {
            const t = p.scadaNode?.t || 'หมุด';
            const st = String(p.scadaNode?.st || 'C').toUpperCase();
            const stTag = st === 'O' ? ' (ปลด O)' : (st === 'F' ? ' (ทริป F)' : '');
            const grpPrefix = (isGlobal && !srcGrp) ? `(${getPinOwnerGroup(p)}) ` : '';
            return `<option value="${escHtml(p.id)}">${escHtml(grpPrefix)}[${escHtml(t)}] ${escHtml(p.name)}${stTag}</option>`;
        }).join('');

        const openSwitchCandidates = filteredPins.filter((p) => SWITCHABLE_TYPES.has(String(p.scadaNode?.t || '').toUpperCase()));
        const isoOpts = openSwitchCandidates.map((p) => {
            const st = String(p.scadaNode?.st || 'C').toUpperCase();
            const stTag = st === 'O' ? '🔓 ปลดอยู่ • ' : (st === 'F' ? '💥 ทริปอยู่ • ' : '');
            return `<option value="${escHtml(p.id)}">${stTag}[${escHtml(p.scadaNode?.t)}] ${escHtml(p.name)}</option>`;
        }).join('');

        if (mpSel && document.activeElement !== mpSel) {
            const prev = mpSel.value;
            const html = `<option value="">🟢 ผ่านจุด/เห็นฟอลต์: ไม่ระบุ</option>${switchOpts}`;
            if (mpSel.__lastHtml !== html) {
                mpSel.innerHTML = html;
                mpSel.__lastHtml = html;
                if (prev && filteredPins.some((p) => p.id === prev)) mpSel.value = prev;
            }
        }
        if (npSel && document.activeElement !== npSel) {
            const html = `<option value="">➕ ตัดจุด FI ปกติ/ไฟไม่ผ่าน (เลือกสะสมได้)...</option>${switchOpts}`;
            if (npSel.__lastHtml !== html) {
                npSel.innerHTML = html;
                npSel.__lastHtml = html;
            }
        }
        if (isoSel && document.activeElement !== isoSel) {
            const prev = isoSel.value;
            const html = `<option value="">🔓 ทะลุสวิตช์เพิ่งปลดแยกโซน: ไม่ระบุ</option>${isoOpts}`;
            if (isoSel.__lastHtml !== html) {
                isoSel.innerHTML = html;
                isoSel.__lastHtml = html;
                if (prev && openSwitchCandidates.some((p) => p.id === prev)) isoSel.value = prev;
            }
        }
        if (calRefSel && document.activeElement !== calRefSel) {
            const prev = calRefSel.value;
            const html = `<option value="">-- เลือกหมุดจุดเกิดเหตุจริงบนสายนี้ --</option>${switchOpts}`;
            if (calRefSel.__lastHtml !== html) {
                calRefSel.innerHTML = html;
                calRefSel.__lastHtml = html;
                if (prev && filteredPins.some((p) => p.id === prev)) calRefSel.value = prev;
            }
        }
        renderExcludedNotPassChips();
        updateCalibBadgeUI(srcId);
    }

    // คงหมุด ■ เบรกเกอร์ต้นทาง (CB / RC) ทุกตัวไว้ในกลุ่มต้นทางบนสุดตามมาตรฐานผังเดิม
    function populateFaultSourceDropdown(preferFeeder = '', preferDevice = '', preferStation = '', preferIsolate = '') {
        const sel = document.getElementById('scadaFaultSourceSelect');
        if (!sel) return { unmatchedDeviceHint: '', matchedMustPassPin: null, matchedIsolatePin: null };
        const hasPrefer = Boolean(preferFeeder || preferDevice || preferStation || preferIsolate);

        if (!hasPrefer && document.activeElement === sel && sel.options.length > 0) {
            return { unmatchedDeviceHint: '', matchedMustPassPin: null, matchedIsolatePin: null };
        }

        const pins = getVisibleScadaPins();
        const isGlobal = getCurrentScopeKey() === '__ADMIN_ALL__';
        const prevVal = sel.value;
        const wiredIds = collectValidWiredPinIds(pins);
        const requireWired = wiredIds.size > 0;

        const sourceBreakers = [], switches = [], wiredPlainPins = [];
        pins.forEach((p) => {
            if (requireWired && !wiredIds.has(p.id)) return;
            const t = String(p.scadaNode?.t || 'PIN').toUpperCase();
            if (t === 'CB' || t === 'RC' || /\(\s*(?:CB|RC)\b/i.test(String(p.name || ''))) {
                sourceBreakers.push(p);
            } else if (['VB', 'VS', 'VSC', 'S', 'DF', 'GEN'].includes(t)) {
                switches.push(p);
            } else if (wiredIds.has(p.id) && !isNodeTTap(p, pins)) {
                wiredPlainPins.push(p);
            }
        });

        const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th');
        sourceBreakers.sort(byName);
        switches.sort(byName);
        wiredPlainPins.sort(byName);

        const grpTag = (p) => isGlobal ? `(${escHtml(getPinOwnerGroup(p))}) ` : '';
        const allCandidates = [...sourceBreakers, ...switches, ...wiredPlainPins];
        const opts = [
            ...sourceBreakers.map((b) => `<option value="${escHtml(b.id)}">■ ${grpTag(b)}[${escHtml(b.scadaNode?.t || 'CB')}] ${escHtml(b.name)}${b.scadaNode?.fd ? ` (${escHtml(b.scadaNode.fd)})` : ''}</option>`),
            ...switches.map((s) => `<option value="${escHtml(s.id)}">${s.scadaNode?.t === 'VB' ? '▣' : '⚡'} ${grpTag(s)}[${escHtml(s.scadaNode?.t)}] ${escHtml(s.name)}</option>`),
            ...wiredPlainPins.map((wp) => `<option value="${escHtml(wp.id)}">📍 ${grpTag(wp)}[หมุด] ${escHtml(wp.name)}</option>`)
        ];
        const nextOptsHtml = opts.length ? opts.join('') : '<option value="">-- ยังไม่มีหมุดที่เชื่อมสายไฟในผัง --</option>';

        if (sel.__lastOptsHtml !== nextOptsHtml || sel.options.length === 0) {
            sel.innerHTML = nextOptsHtml;
            sel.__lastOptsHtml = nextOptsHtml;
            if (prevVal) {
                if (allCandidates.some((p) => p.id === prevVal)) {
                    sel.value = prevVal;
                } else {
                    const twin = resolveWiredTwinSourcePin(prevVal, pins, wiredIds);
                    if (twin && allCandidates.some((p) => p.id === twin.id)) sel.value = twin.id;
                }
            }
        }

        let matchedFeederBreaker = null;
        if (preferFeeder || preferStation) {
            const numM = String(preferFeeder).match(/(\d+)\s*$/), fNum = numM ? parseInt(numM[1], 10) : null;
            const cleanFd = String(preferFeeder).trim().toUpperCase().replace(/\s+/g, '');
            const cleanSt = String(preferStation || '').trim().replace(/\s+/g, '');
            const stPrefixes = [];
            const engSt = (cleanSt.toUpperCase().match(/[A-Z]{2,4}/) || [''])[0];
            if (engSt) stPrefixes.push(engSt);
            if (/บ้านบึง/.test(cleanSt)) stPrefixes.push('BBA', 'BBB', 'BB');
            else if (/บึง1/.test(cleanSt)) stPrefixes.push('BNF', 'BNG', 'BNA', 'BN1');
            else if (/บึง2/.test(cleanSt)) stPrefixes.push('BNB', 'BN2');
            else if (/บึง3/.test(cleanSt)) stPrefixes.push('BNC', 'BN3');
            else if (/บึง4/.test(cleanSt)) stPrefixes.push('BND', 'BN4');
            else if (/^บึง/.test(cleanSt)) stPrefixes.push('BN');
            else if (/บ่อวิน1/.test(cleanSt)) stPrefixes.push('BWA', 'BWF', 'BW1');
            else if (/บ่อวิน2/.test(cleanSt)) stPrefixes.push('BWB', 'BW2');
            else if (/ปิ่นทอง1/.test(cleanSt)) stPrefixes.push('PTA', 'PT1');
            else if (/ปิ่นทอง2/.test(cleanSt)) stPrefixes.push('PTB', 'PT2');
            else if (/ปิ่นทอง3/.test(cleanSt)) stPrefixes.push('PTC', 'PT3');
            else if (/เหมราช1/.test(cleanSt)) stPrefixes.push('HEA', 'HMA', 'HE1', 'HM1');
            else if (/เหมราช2/.test(cleanSt)) stPrefixes.push('HEB', 'HMB', 'HE2', 'HM2');
            else if (/เขาไม้แก้ว/.test(cleanSt)) stPrefixes.push('KMK', 'KMA', 'KM');
            else if (/ปลวกแดง1/.test(cleanSt)) stPrefixes.push('PDA', 'PD1');
            else if (/ปลวกแดง2/.test(cleanSt)) stPrefixes.push('PDB', 'PD2');
            else if (/อีสเทิร์น/.test(cleanSt)) stPrefixes.push('ESC', 'ESB', 'ESA', 'ES');
            else if (/อมตะ/.test(cleanSt)) stPrefixes.push('AMB', 'ACB', 'AMA', 'AC');

            const pool = sourceBreakers.length > 0 ? sourceBreakers : allCandidates;
            const scored = pool.map((b) => {
                const bFd = String(b.scadaNode?.fd || '').toUpperCase().replace(/\s+/g, '');
                const bTxt = `${bFd} ${b.name || ''} ${b.note || ''}`.toUpperCase();
                const bTxtNoSpace = `${b.name || ''}${b.note || ''}`.replace(/\s+/g, '');
                let score = (isSubstationBreakerOrSourceNode(b) ? 25 : 0) + ((bFd && cleanFd && bFd === cleanFd) ? 120 : 0);
                if (fNum !== null) {
                    const fdM = Array.from(bTxt.matchAll(/(?:\b(?!KV)[A-Z]{2,4}\s*F?\s*0*(\d+)|\bF\s*0*(\d+)|วงจร\s*0*(\d+))(?![0-9]|KV)/gi));
                    if (fdM.some((m) => parseInt(m[1] || m[2] || m[3], 10) === fNum)) score += 65;
                    else if (Array.from(bTxt.matchAll(/\b(?:CB|RC)\s*-?\s*0*(\d+)(?![0-9])/gi)).some((m) => parseInt(m[1], 10) === fNum)) score += 45;
                }
                if (stPrefixes.some((px) => bFd.startsWith(px) || String(b.name || '').toUpperCase().startsWith(px) || bTxt.includes(px))) score += 40;
                if (cleanSt && bTxtNoSpace.includes(cleanSt)) score += 30;
                return { b, score };
            }).filter((x) => x.score >= 45).sort((a, b) => b.score - a.score);
            if (scored.length > 0) matchedFeederBreaker = scored[0].b;
        }

        let unmatchedDeviceHint = '';
        let matchedMustPassPin = null;
        const scopedCandidatePool = matchedFeederBreaker
            ? allCandidates.filter((p) => getPinOwnerGroup(p) === getPinOwnerGroup(matchedFeederBreaker))
            : allCandidates;
        const devPin = findMatchingPinByTextHint(preferDevice, scopedCandidatePool) || findMatchingPinByTextHint(preferDevice, allCandidates);
        if (preferDevice && preferDevice.trim().length >= 2 && !devPin) {
            unmatchedDeviceHint = preferDevice.trim();
        }
        const matchedIsolatePin = findMatchingPinByTextHint(preferIsolate, scopedCandidatePool) || findMatchingPinByTextHint(preferIsolate, allCandidates);

        if (devPin && isSubstationBreakerOrSourceNode(devPin) && (!matchedFeederBreaker || (getPinOwnerGroup(devPin) === getPinOwnerGroup(matchedFeederBreaker) && extractPinFeederCode(devPin) === extractPinFeederCode(matchedFeederBreaker)))) {
            sel.value = devPin.id;
        } else if (matchedFeederBreaker) {
            sel.value = matchedFeederBreaker.id;
            if (devPin && devPin.id !== matchedFeederBreaker.id && getPinOwnerGroup(devPin) === getPinOwnerGroup(matchedFeederBreaker)) {
                matchedMustPassPin = devPin;
            }
        } else if (devPin) {
            sel.value = devPin.id;
        } else if (prevVal && allCandidates.some((p) => p.id === prevVal) && sel.value !== prevVal) {
            sel.value = prevVal;
        }

        populateFilterAndCalibDropdowns(allCandidates, sel.value);
        if (matchedMustPassPin) {
            const mpSel = document.getElementById('scadaFaultMustPassSelect');
            if (mpSel) mpSel.value = matchedMustPassPin.id;
        }
        if (matchedIsolatePin && matchedIsolatePin.id !== sel.value) {
            const isoSel = document.getElementById('scadaFaultBypassIsolateSelect');
            if (isoSel) isoSel.value = matchedIsolatePin.id;
        }
        return { unmatchedDeviceHint, matchedMustPassPin, matchedIsolatePin };
    }

    function getSelectedSourceUpstreamQuick(srcId, cableKey, stopOpen, autoLateral, stationUg = true) {
        if (!srcId) return { upstreamVec: { r1: 0, x1: 0, r0: 0, x0: 0 }, upstreamKm: 0, stationUgKm: 0, parentBrkId: '', parentBrkName: '' };
        const pins = getVisibleScadaPins();
        const wiredIds = collectValidWiredPinIds(pins);
        const resolved = resolveWiredTwinSourcePin(srcId, pins, wiredIds);
        if (!resolved) return { upstreamVec: { r1: 0, x1: 0, r0: 0, x0: 0 }, upstreamKm: 0, stationUgKm: 0, parentBrkId: '', parentBrkName: '' };
        const pinMap = new Map(pins.map((p) => [p.id, p]));
        const { adj, fullPhysAdj, busbarHubIds, trueRootIds } = buildScadaGraphs(pins, pinMap, stopOpen, cableKey, autoLateral, new Set([resolved.id]));
        const { transitHubIds } = buildTransitHubsAndFeederGate(resolved.id, pinMap, adj, busbarHubIds);
        return computeUpstreamFilterAndVector(resolved.id, pins, pinMap, adj, fullPhysAdj, busbarHubIds, transitHubIds, stationUg, trueRootIds);
    }

    function readPage2AmpCalcConfig(updateKmPreview = false) {
        const ampRaw = parseFloat(document.getElementById('scadaFaultAmpInput')?.value || '');
        const faultType = document.getElementById('scadaFaultPhaseSelect')?.value || 'LL';
        const rawTargetPh = document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL';
        const faultPhases = window.PeaScadaPhase ? window.PeaScadaPhase.normalizeFaultTargetPhases(rawTargetPh) : 'ALL';
        const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
        const sourceKey = document.getElementById('scadaFaultSubZSelect')?.value || 'SUB_50MVA';
        const busKv = parseFloat(document.getElementById('scadaFaultBusKvSelect')?.value || String(DEFAULT_BUS_KV)) || DEFAULT_BUS_KV;
        const rfOhm = Math.max(0, parseFloat(document.getElementById('scadaFaultRfInput')?.value || '0') || 0);
        const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
        const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
        saveCalcPrefs({ faultType, cableKey, sourceKey, busKv, autoLateral, stationUg });

        const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
        let calRec = getSourceCalibRecord(srcId);

        if (isNaN(ampRaw) || ampRaw <= 0) return null;

        const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
        const upQuick = getSelectedSourceUpstreamQuick(srcId, cableKey, stopOpen, autoLateral, stationUg);
        if (!calRec && upQuick.parentBrkId) {
            calRec = getSourceCalibRecord(upQuick.parentBrkId);
        }
        const calFactor = calRec ? calRec.factor : 1.0;

        const baseVec = sourceKey !== 'IDEAL_ZERO'
            ? upQuick.upstreamVec
            : (stationUg ? getStationExitUgVector((upQuick.stationUgKm || 0) * 1000) : null);

        const solved = solveUniformDistanceKmFromAmp(ampRaw, faultType, cableKey, sourceKey, rfOhm, baseVec, busKv, calFactor);
        if (solved.error) return null;
        const exceedsMidSwitch = Boolean(solved.clampedNearBus && upQuick.upstreamKm > 0.05 && sourceKey !== 'IDEAL_ZERO');

        if (updateKmPreview) {
            const tolSel = document.getElementById('scadaFaultTolSelect');
            if (tolSel && faultType === 'LG' && parseFloat(tolSel.value) < 0.3) tolSel.value = '0.30';
        }
        return {
            ampVal: ampRaw, faultType, faultPhases, cableKey, sourceKey, busKv, rfOhm, calFactor, calRec,
            approxUniformKm: solved.km, clampedNearBus: solved.clampedNearBus,
            exceedsMidSwitch, maxPossibleAmp: solved.maxPossibleAmp,
            upstreamKm: sourceKey !== 'IDEAL_ZERO' ? upQuick.upstreamKm : 0,
            stationUgMeters: Math.round((upQuick.stationUgKm || 0) * 1000),
            parentBrkId: upQuick.parentBrkId || '', parentBrkName: upQuick.parentBrkName || '',
            useAmpSolver: true
        };
    }

    function onFaultKmManualInput() {
        const kmRaw = (document.getElementById('scadaFaultKmInput')?.value || '').trim();
        lastEditedMetric = kmRaw !== '' ? 'km' : 'auto';
        onFaultAmpParamsChanged(false);
    }

    // แยกพารามิเตอร์ triggerSearch เพื่อป้องกันการคำนวณซ้ำซ้อนจังหวะสลับหมุดต้นสายอัตโนมัติ
    function onFaultFilterPinsChanged(triggerSearch = true) {
        const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
        const pins = getVisibleScadaPins();
        const wiredIds = collectValidWiredPinIds(pins);
        const wiredList = wiredIds.size > 0 ? pins.filter((p) => wiredIds.has(p.id)) : pins;
        populateFilterAndCalibDropdowns(wiredList, srcId);
        onFaultAmpParamsChanged(Boolean(triggerSearch !== false && lastFaultResult));
    }

    function onFaultAmpParamsChanged(triggerSearch = false) {
        if (document.activeElement?.id === 'scadaFaultAmpInput') lastEditedMetric = 'amp';
        const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
        updateCalibBadgeUI(srcId);

        const kmTyped = parseFloat(document.getElementById('scadaFaultKmInput')?.value || '');
        const hasKmTyped = !isNaN(kmTyped) && kmTyped > 0;
        const stationUgChk = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
        const uiTargetPhase = window.PeaScadaPhase ? window.PeaScadaPhase.normalizeFaultTargetPhases(document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL') : 'ALL';
        const isExplicitPhaseFilter = uiTargetPhase !== 'ALL' && uiTargetPhase !== 'NONE';
        const phaseFilterNote = isExplicitPhaseFilter
            ? ` • ✂️ คัดเฉพาะกิ่งที่มีเฟส ${uiTargetPhase}`
            : (uiTargetPhase === 'NONE' ? ' • 🔓 ค้นหาทุกซอย' : '');
        saveCalcPrefs({ stationUg: stationUgChk });
        const cfg = readPage2AmpCalcConfig(lastEditedMetric !== 'km' || !hasKmTyped);
        const hintEl = document.getElementById('scadaFaultAmpCalcBadge');

        if (hintEl) {
            if (!cfg && !hasKmTyped) {
                hintEl.textContent = isExplicitPhaseFilter
                    ? `✂️ ตั้งตัวกรองเฟส ${uiTargetPhase} ไว้แล้ว — กรอกกระแสฟอลต์ (แอมป์) หรือระยะรีเลย์ (กม.) เพื่อชี้จุดและตัดกิ่งเฟสอื่นอัตโนมัติ`
                    : DEFAULT_AMP_HINT_TEXT;
                hintEl.className = isExplicitPhaseFilter ? 'text-[10.5px] text-emerald-300 font-bold' : 'text-[10.5px] text-slate-400';
            } else if (!cfg && hasKmTyped) {
                const ugKmNote = stationUgChk ? ` • หักสาย UG ในสถานี ${DEFAULT_STATION_UG_METERS} ม. แล้ว` : '';
                hintEl.textContent = `📏 คำนวณตามระยะรีเลย์ ${kmTyped.toFixed(2)} กม.${ugKmNote}${phaseFilterNote}`;
                hintEl.className = 'text-[10.5px] text-sky-300 font-bold';
            } else if (lastEditedMetric === 'km' && hasKmTyped) {
                const ugNote = cfg.stationUgMeters > 0 ? ` + หัก UG สถานี ${cfg.stationUgMeters} ม.` : '';
                hintEl.textContent = `📏 ใช้ระยะรีเลย์ ${kmTyped.toFixed(2)} กม. (ชดเชย X1${ugNote}) + คานผลกระแส ${cfg.ampVal.toLocaleString()} A${phaseFilterNote}`;
                hintEl.className = 'text-[10.5px] text-sky-300 font-bold';
            } else if (cfg.exceedsMidSwitch) {
                const autoBackTxt = cfg.parentBrkName
                    ? `กด "คำนวณจุด" เพื่อถอยไปเริ่มวัดจากต้นสาย (${cfg.parentBrkName}) อัตโนมัติ`
                    : 'แนะนำเลือก ■ CB/RC ต้นทางจ่ายไฟ';
                hintEl.textContent = `🔄 กระแส ${cfg.ampVal.toLocaleString()} A เกิดฝั่งต้นสายก่อนถึงสวิตช์นี้ (สูงสุดณจุดนี้ ~${cfg.maxPossibleAmp.toLocaleString()} A) • ${autoBackTxt}`;
                hintEl.className = 'text-[10.5px] text-cyan-300 font-bold';
            } else if (cfg.clampedNearBus) {
                hintEl.textContent = `⚡ กระแส ${cfg.ampVal.toLocaleString()} A สูงระดับช่วงออกสถานี/Riser Pole (สูงสุด ~${cfg.maxPossibleAmp.toLocaleString()} A) ➔ เริ่มจากต้นสาย${phaseFilterNote}`;
                hintEl.className = 'text-[10.5px] text-amber-300 font-bold';
            } else {
                const fLabel = getFaultTypeLabelThai(cfg.faultType);
                const ugTag = cfg.stationUgMeters > 0 ? ` • รวม UG สถานี ${cfg.stationUgMeters} ม.` : '';
                const rfTag = cfg.rfOhm > 0 ? ` • หักดิน ${cfg.rfOhm}Ω` : '';
                const calTag = cfg.calRec ? ` • ☁️ สเกลวงจร x${cfg.calFactor.toFixed(2)}` : '';
                const upTxt = cfg.upstreamKm > 0.05 ? ` • รวมสายต้นน้ำ ${cfg.upstreamKm.toFixed(2)} กม.` : '';
                hintEl.textContent = `⚡ ${cfg.ampVal.toLocaleString()} A (${fLabel} @ ${cfg.busKv}kV${ugTag}${rfTag}) ≈ ระยะสายอากาศ ${cfg.approxUniformKm.toFixed(2)} กม.${upTxt}${calTag}${phaseFilterNote}`;
                hintEl.className = 'text-[10.5px] text-emerald-300 font-bold';
            }
        }
        if (triggerSearch && (cfg || hasKmTyped)) executeFaultDistanceSearch(0, lastEditedMetric);
    }

    function updateCalibBadgeUI(srcId) {
        const btn = document.getElementById('btnFaultToggleCalib');
        const statusEl = document.getElementById('scadaCalibStatusText');
        let rec = getSourceCalibRecord(srcId);
        let fallbackParentName = '';
        if (!rec && srcId) {
            const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
            const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
            const autoLat = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
            const upQ = getSelectedSourceUpstreamQuick(srcId, cableKey, stopOpen, autoLat, true);
            if (upQ.parentBrkId) {
                rec = getSourceCalibRecord(upQ.parentBrkId);
                if (rec) fallbackParentName = upQ.parentBrkName || '';
            }
        }
        if (btn) {
            btn.textContent = rec ? `☁️ เทียบสเกลแล้ว (x${rec.factor.toFixed(2)})` : '🎯 เทียบสเกลวงจร';
            btn.className = rec
                ? 'bg-emerald-700 hover:bg-emerald-600 text-white border border-emerald-400 px-2 py-0.5 rounded-lg text-[10.5px] font-extrabold'
                : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-lg text-[10.5px] font-bold';
        }
        if (statusEl) {
            const byTxt = rec?.syncedBy ? ` • โดย ${rec.syncedBy}` : '';
            const inhName = rec?.inheritedFromName || fallbackParentName;
            const inhTxt = inhName ? ` [สืบทอดจากต้นสาย ${inhName}]` : '';
            statusEl.textContent = rec
                ? `✅ ซิงค์สเกลวงจรร่วมทั้งสาขาแล้ว${inhTxt}: ตัวคูณ x${rec.factor.toFixed(3)} (อ้างอิงจุด "${rec.refName}" ที่กระแส ${rec.refAmp} A${byTxt})`
                : 'ℹ️ เลือกหมุดที่เคยเกิดฟอลต์จริงบนสายนี้ + กรอกกระแสที่อ่านได้ ระบบจะจำค่า Z จริงและซิงค์ให้ทุกเครื่องในสาขาอัตโนมัติ';
        }
    }

    function openFaultCalibrateModal(forceState) {
        calibDrawerOpen = typeof forceState === 'boolean' ? forceState : !calibDrawerOpen;
        document.getElementById('scadaFaultCalibDrawer')?.classList.toggle('hidden', !calibDrawerOpen);
        const curAmp = document.getElementById('scadaFaultAmpInput')?.value || '';
        const calAmpEl = document.getElementById('scadaCalibRealAmpInput');
        if (calibDrawerOpen && curAmp && calAmpEl && !calAmpEl.value) calAmpEl.value = curAmp;
    }

    function saveFaultFeederCalibration() {
        if (typeof window.isViewerRole === 'function' && window.isViewerRole()) {
            return window.showToast?.('🔒 สิทธิ์ผู้สำรวจไม่สามารถบันทึกแก้ไขค่าเทียบสเกลได้');
        }
        if (window.PeaCore?.simSandbox?.active) {
            return window.showToast?.('🧪 ไม่สามารถบันทึกค่าเทียบสเกลขณะอยู่ในโหมดจำลองสับ-ปลดได้');
        }
        const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
        const refPinId = document.getElementById('scadaCalibRefPinSelect')?.value || '';
        const realAmp = parseFloat(document.getElementById('scadaCalibRealAmpInput')?.value || '');
        if (!srcId) return window.showToast?.('⚠️ กรุณาเลือกหมุดต้นทาง (CB/RC) ก่อนเทียบสเกล');
        if (!refPinId) return window.showToast?.('⚠️ กรุณาเลือกหมุดจุดเกิดเหตุจริงที่ใช้เทียบสเกล');
        if (isNaN(realAmp) || realAmp <= 50) return window.showToast?.('⚠️ กรุณากรอกกระแสฟอลต์จริง (แอมป์) ให้ถูกต้อง');

        const faultType = document.getElementById('scadaFaultPhaseSelect')?.value || 'LL';
        const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
        const sourceKey = document.getElementById('scadaFaultSubZSelect')?.value || 'SUB_50MVA';
        const busKv = parseFloat(document.getElementById('scadaFaultBusKvSelect')?.value || String(DEFAULT_BUS_KV)) || DEFAULT_BUS_KV;
        const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
        const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;

        const probe = traceFaultLocations(srcId, 999, 0, false, true, {
            ampVal: 0, faultType, cableKey, sourceKey, busKv, rfOhm: 0, calFactor: 1.0, useAmpSolver: false
        }, { autoLateral, stationUg });

        const vecAtRef = probe.vecMap?.get(refPinId);
        if (!vecAtRef) return window.showToast?.('⚠️ หมุดที่เลือกไม่ได้เชื่อมต่อสายไฟถึงต้นทางวงจรนี้');

        const srcBus = PEA_SOURCE_BUS_PRESETS[sourceKey] || PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
        const theoryAmp = calcFaultCurrentAtVector(vecAtRef, faultType, srcBus, 0, busKv, 1.0);
        const rawFactor = realAmp / Math.max(1, theoryAmp);
        if (rawFactor < 0.65 || rawFactor > 1.45) {
            return window.showToast?.(`⚠️ ค่ากระแสต่างจากสเปกสายเกินจริง (ทฤษฎี ~${Math.round(theoryAmp)} A) กรุณาเช็กชนิดฟอลต์หรือมีความต้านทานดินปนอยู่`);
        }

        const pins = getVisibleScadaPins();
        const refPin = pins.find((p) => p.id === refPinId);
        const rawUser = rawGetFault('elec_app_current_user') || '';
        const cleanUser = typeof window.formatTechDisplayName === 'function' ? window.formatTechDisplayName(rawUser) : rawUser;

        const upQ = getSelectedSourceUpstreamQuick(probe.srcPin.id, cableKey, false, autoLateral, stationUg);
        const saveTargetPin = (upQ.parentBrkId && pins.find((p) => p.id === upQ.parentBrkId)) || probe.srcPin;

        saveSourceCalibRecord(saveTargetPin.id, saveTargetPin, {
            factor: Number(rawFactor.toFixed(4)),
            refName: refPin?.name || refPinId,
            refAmp: realAmp,
            syncedBy: cleanUser
        });
        updateCalibBadgeUI(srcId);
        onFaultAmpParamsChanged(true);
        window.showToast?.(`☁️ บันทึกและซิงค์สเกลวงจร (${getPinOwnerGroup(saveTargetPin)}) สำเร็จ (x${rawFactor.toFixed(3)})!`);
    }

    function clearFaultFeederCalibration() {
        if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return;
        if (window.PeaCore?.simSandbox?.active) {
            return window.showToast?.('🧪 ไม่สามารถล้างค่าเทียบสเกลขณะอยู่ในโหมดจำลองสับ-ปลดได้');
        }
        const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
        if (!srcId) return;
        const pins = getVisibleScadaPins();
        let curRec = getSourceCalibRecord(srcId);
        if (!curRec) {
            const upQ = getSelectedSourceUpstreamQuick(srcId, 'SAC185', false, true, true);
            if (upQ.parentBrkId) curRec = getSourceCalibRecord(upQ.parentBrkId);
        }
        const targetId = curRec?.calibPinId || srcId;
        const targetPin = pins.find((p) => p.id === targetId) || pins.find((p) => p.id === srcId);
        saveSourceCalibRecord(targetId, targetPin, null);
        if (targetId !== srcId) {
            const curPin = pins.find((p) => p.id === srcId);
            saveSourceCalibRecord(srcId, curPin, null);
        }
        updateCalibBadgeUI(srcId);
        onFaultAmpParamsChanged(Boolean(lastFaultResult));
        window.showToast?.('🧹 รีเซ็ตค่าเทียบสเกลของวงจรนี้กลับเป็นค่ามาตรฐานแล้ว');
    }

    // ========================================================================
    // 8. การวาดผลลัพธ์บนแผนที่, ปุ่มคัดลอกสำหรับ PC & ปุ่มส่งเข้า LINE
    // ========================================================================
    function navigateToFaultCandidate(idx) {
        const c = lastFaultResult?.candidates?.[idx];
        if (!c) return;
        selectedFaultCandidateIdx = idx;
        const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}&travelmode=driving`;
        if (typeof window.recordEquipmentNavStart === 'function' && !(typeof window.isViewerRole === 'function' && window.isViewerRole())) {
            const startCoord = window.lastKnownTechCoords;
            const route = (startCoord && typeof window.calculateInstantRouteFallback === 'function')
                ? window.calculateInstantRouteFallback(startCoord, { lat: c.lat, lon: c.lon })
                : { distanceKm: '3.0', durationMin: 8, isArrived: false };
            const offTxt = c.refOffsetMeters >= 1000 ? `${(c.refOffsetMeters / 1000).toFixed(2)} กม.` : `${c.refOffsetMeters} ม.`;
            window.recordEquipmentNavStart({
                id: `fault_cand_${idx + 1}`,
                name: `🎯 จุดคาดการณ์ #${idx + 1} (${c.confidencePct}% • เลย ${c.refPinName} ${offTxt})`,
                note: `ระยะสาย ${c.totalActualKm.toFixed(2)} กม. มุ่งหน้า ${c.towardName}`,
                lat: c.lat, lon: c.lon, ownerGroup: lastFaultResult.srcPin ? getPinOwnerGroup(lastFaultResult.srcPin) : ''
            }, route);
        }
        window.open(mapsUrl, '_blank', 'noopener');
    }

    async function executeFaultDistanceSearch(retryCount = 0, modeHint = 'auto') {
        if (!document.getElementById('techMainApp')) return;
        if (window.PeaIdbStore?.isHydrating?.()) await window.PeaIdbStore.ready;
        tryDiscoverExistingMap();
        if (!capturedMap || !faultLayerGroup) {
            if (retryCount >= 12) return window.showToast?.('⚠️ แผนที่ยังไม่พร้อมใช้งาน กรุณาลองอีกครั้ง');
            if (retryCount === 0 && typeof window.switchTechMainTab === 'function') window.switchTechMainTab('map');
            setTimeout(() => executeFaultDistanceSearch(retryCount + 1, modeHint), 250);
            return;
        }

        const sel = document.getElementById('scadaFaultSourceSelect');
        if (sel && (!sel.options.length || !sel.value)) populateFaultSourceDropdown();
        const srcId = sel?.value || '';
        const kmVal = parseFloat(document.getElementById('scadaFaultKmInput')?.value || '');
        const hasKm = !isNaN(kmVal) && kmVal > 0;
        const hasAmp = parseFloat(document.getElementById('scadaFaultAmpInput')?.value || '') > 0;

        const preferKmSolver = (modeHint === 'km' && hasKm) || (modeHint === 'auto' && lastEditedMetric === 'km' && hasKm) || (!hasAmp && hasKm);
        const ampCfg = hasAmp ? readPage2AmpCalcConfig(!preferKmSolver) : null;
        if (ampCfg && preferKmSolver) ampCfg.useAmpSolver = false;

        const tolVal = parseFloat(document.getElementById('scadaFaultTolSelect')?.value || '0.15') || 0;
        const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
        const downstreamOnly = document.getElementById('scadaFaultDownstreamChk')?.checked !== false;
        const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
        const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
        const mustPassId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
        const bypassIsolateId = document.getElementById('scadaFaultBypassIsolateSelect')?.value || '';
        const tripStatus = document.getElementById('scadaFaultTripModeSelect')?.value || 'AUTO';
        const faultPhases = document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL';
        const faultTypeUi = document.getElementById('scadaFaultPhaseSelect')?.value || 'LL';

        const pendingSingleNotPass = document.getElementById('scadaFaultNotPassSelect')?.value || '';
        if (pendingSingleNotPass && pendingSingleNotPass !== mustPassId) {
            excludedNotPassIds.add(pendingSingleNotPass);
            const npEl = document.getElementById('scadaFaultNotPassSelect');
            if (npEl) npEl.value = '';
            renderExcludedNotPassChips();
        }

        if (!srcId) return window.showToast?.('⚠️ กรุณาตั้งค่าหมุด ■ CB/RC หรือลากสายเชื่อมหมุดต้นทางในผังก่อนครับ');
        if (!hasKm && !ampCfg) {
            return window.showToast?.('⚠️ กรุณากรอก "ระยะรีเลย์ (กม.)" หรือ "กระแสฟอลต์ (แอมป์)" อย่างใดอย่างหนึ่งก่อนคำนวณครับ');
        }

        if (document.getElementById('btnToggleScadaLines')?.textContent?.includes('ซ่อน')) window.toggleScadaLinesVisibility?.();
        const allColorBtn = document.getElementById('colorFilterBtn-all');
        if (allColorBtn && !allColorBtn.className.includes('bg-slate-800')) window.selectEquipPinColorFilter?.('all');

        faultLayerGroup.clearLayers();
        const effectiveKm = (!preferKmSolver && ampCfg) ? ampCfg.approxUniformKm : kmVal;
        const res = traceFaultLocations(srcId, effectiveKm, tolVal, stopOpen, downstreamOnly, ampCfg, {
            autoLateral, stationUg, mustPassId, bypassIsolateId, notPassIds: excludedNotPassIds, tripStatus,
            faultPhases, faultType: faultTypeUi
        });
        if (res.error) return window.showToast?.('⚠️ ' + res.error);
        lastFaultResult = res;
        selectedFaultCandidateIdx = 0;
        const activeAmpCfg = res.ampCalcCfg || ampCfg;

        if ((res.redirectedFromUnwired || res.autoSteppedBackInfo) && sel && Array.from(sel.options).some((o) => o.value === res.srcPin.id)) {
            sel.value = res.srcPin.id;
            onFaultFilterPinsChanged(false);
        }
        const fdFilterEl = document.getElementById('scadaFeederFilterSelect');
        const resolvedSrcFd = extractPinFeederCode(res.srcPin);
        if (fdFilterEl && fdFilterEl.value !== 'ALL' && resolvedSrcFd && fdFilterEl.value.trim().toUpperCase() !== resolvedSrcFd) {
            fdFilterEl.value = 'ALL'; window.onScadaFeederFilterChange?.('ALL');
        }

        const bounds = [[Number(res.srcPin.lat), Number(res.srcPin.lon)]];
        if (Array.isArray(res.phasePruning?.prunedSegments)) {
            res.phasePruning.prunedSegments.forEach((pSeg) => {
                const pts = pSeg?.pts || pSeg;
                if (!Array.isArray(pts) || pts.length < 2) return;
                L.polyline(pts, {
                    pane: 'scadaFaultLocatorPane',
                    color: '#64748b',
                    weight: 3,
                    dashArray: '3, 7',
                    opacity: 0.72,
                    interactive: false
                }).addTo(faultLayerGroup);
            });
        }
        res.tracedSegments.forEach((seg) => {
            if (seg.length < 2) return;
            L.polyline(seg, { pane: 'scadaFaultLocatorPane', color: '#f43f5e', weight: 6, opacity: 0.40, interactive: false }).addTo(faultLayerGroup);
            L.polyline(seg, { pane: 'scadaFaultLocatorPane', color: '#fbbf24', weight: 2.6, dashArray: '6, 5', opacity: 0.95, interactive: false }).addTo(faultLayerGroup);
        });

        res.rfArcZones.forEach((arcSeg) => {
            if (arcSeg.length < 2) return;
            L.polyline(arcSeg, { pane: 'scadaFaultLocatorPane', color: '#f97316', weight: 9, dashArray: '4, 8', opacity: 0.45, interactive: false }).addTo(faultLayerGroup);
        });

        res.candidates.forEach((c, idx) => {
            const numLat = Number(c.lat), numLon = Number(c.lon);
            bounds.push([numLat, numLon]);
            const isTopPick = idx === 0 && res.candidates.length > 1;
            const zoneColor = isTopPick ? '#10b981' : '#ef4444';
            if (c.tolZonePath?.length >= 2) {
                L.polyline(c.tolZonePath, { pane: 'scadaFaultLocatorPane', color: zoneColor, weight: 10, opacity: 0.38, interactive: false }).addTo(faultLayerGroup);
            }
            const badgeNo = idx + 1;
            const offsetStr = c.refOffsetMeters >= 1000 ? `${(c.refOffsetMeters / 1000).toFixed(2)} กม.` : `${c.refOffsetMeters} เมตร`;
            const ampTag = (activeAmpCfg && activeAmpCfg.useAmpSolver !== false) ? ` • ${activeAmpCfg.ampVal.toLocaleString()} A` : '';
            const badgeBg = isTopPick ? '#059669' : '#dc2626';
            const badgePrefix = isTopPick ? '⭐' : '🎯';
            const nearHtml = c.nearbyLandmark
                ? `<div class="text-[10.5px] text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-bold">🔎 ใกล้ ${c.nearbyLandmark.isTx ? 'หม้อแปลง ' : ''}${escHtml(c.nearbyLandmark.name)} (~${c.nearbyLandmark.distMeters} ม.)</div>`
                : '';
            const reasonHtml = c.reasons?.length
                ? `<div class="text-[10.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md font-semibold">${c.reasons.map(escHtml).join('<br>')}</div>`
                : '';

            const icon = L.divIcon({
                className: '',
                html: `<div style="position:relative;width:44px;height:40px;display:flex;align-items:center;justify-content:center;"><div style="position:absolute;inset:0;border-radius:9999px;background:${isTopPick ? 'rgba(16,185,129,0.34)' : 'rgba(239,68,68,0.32)'};border:2px solid ${zoneColor};animation:peaFaultTargetPulse 1.2s infinite ease-out;"></div><div style="position:relative;z-index:2;background:${badgeBg};color:#fff;border:2px solid #fde047;border-radius:9999px;padding:1px 6px;font-size:10.5px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.55);">${badgePrefix}#${badgeNo}</div></div>`,
                iconSize: [44, 40], iconAnchor: [22, 20], popupAnchor: [0, -16]
            });
            const candMarker = L.marker([numLat, numLon], { icon, pane: 'scadaFaultLocatorPane' }).addTo(faultLayerGroup).bindPopup(
                `<div style="font-family:'Prompt',sans-serif;min-width:265px;" class="space-y-1.5 text-xs">` +
                `<div style="background:${badgeBg};" class="text-white px-2.5 py-1 rounded-lg font-extrabold flex justify-between items-center gap-2"><span>${badgePrefix} จุดคาดการณ์ #${badgeNo} (${c.confidencePct}%)</span><span>${c.totalActualKm.toFixed(2)} กม.${escHtml(ampTag)}</span></div>` +
                `<div class="font-bold text-slate-800">📍 เลย <u>${escHtml(c.refPinName)}</u> ไป ${offsetStr}</div>` +
                `<div class="text-[11px] text-slate-600">➡️ มุ่งหน้า: <b>${escHtml(c.towardName)}</b> (${escHtml(c.spec)})</div>` +
                nearHtml +
                reasonHtml +
                `<div class="text-[10px] text-slate-400">พิกัด: ${numLat}, ${numLon} (ระยะถนน/ผัง ${c.totalGroundKm.toFixed(2)} กม.${res.stationUgMeters > 0 ? ` • รวมคิด UG สถานี ${res.stationUgMeters} ม.` : ''})</div>` +
                `<div class="pt-1 grid grid-cols-2 gap-1">` +
                `<button type="button" onclick="navigateToFaultCandidate(${idx})" style="background:#2563eb;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">🚗 นำทาง Maps</button>` +
                `<button type="button" onclick="dispatchFaultCandidateToBranchTechs(${idx})" style="background:#7c3aed;color:#fff;padding:5px 6px;border-radius:8px;font-weight:800;font-size:10.5px;white-space:nowrap;">📲 ส่งนำทางช่าง</button>` +
                `<button type="button" onclick="openFaultStreetView(${numLat},${numLon})" style="background:#d97706;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">🛣️ ส่องเสาจริง</button>` +
                `<button type="button" onclick="window.importFaultToTieAdvisor?.(${numLat},${numLon},${idx})" style="background:#0d9488;color:#fff;padding:5px 6px;border-radius:8px;font-weight:800;font-size:10.5px;white-space:nowrap;">🔀 แผนสับพ่วง</button>` +
                `<button type="button" onclick="copyFaultLocatorReport(this)" style="background:#334155;color:#fde047;border:1px solid rgba(251,191,36,0.55);padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">📋 คัดลอก</button>` +
                `<button type="button" onclick="shareFaultLocatorReportToLine()" style="background:#00B900;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">💬 ส่งเข้า LINE</button>` +
                `</div></div>`
            );
            candMarker.on('popupopen', () => { selectedFaultCandidateIdx = idx; });
        });

        const resBox = document.getElementById('scadaFaultResultBox');
        if (resBox) {
            resBox.classList.remove('hidden');
            const diagNotices = [];
            if (res.phasePruning?.requirement?.isFiltering) {
                const pp = res.phasePruning;
                const phDisp = window.PeaScadaPhase?.formatFaultPhaseDisplayTh?.(pp.requirement.faultType, pp.requirement.faultPhases) || pp.requirement.faultPhases;
                if (pp.prunedSpansCount > 0) {
                    const cutPhTxt = pp.prunedPhasesList?.length ? ` (เฟส ${pp.prunedPhasesList.join(', ')})` : '';
                    diagNotices.push(
                        `<div data-testid="fault-phase-pruning-banner" class="px-2.5 py-1.5 bg-emerald-950/60 border border-emerald-400/60 rounded-lg text-[10.5px] text-emerald-100 flex flex-wrap items-center justify-between gap-1">` +
                        `<span>✂️ <b>ตัดซอยสายแยกคนละเฟสอัตโนมัติ [${escHtml(phDisp)}]:</b> ตัดกิ่งสายแยก${escHtml(cutPhTxt)} ออก <b>${pp.prunedBranchesCount} ซอย</b> (${pp.prunedSpansCount} ช่วงสาย • เส้นปะสีเทา)</span>` +
                        `<span class="bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 px-2 py-0.5 rounded-md font-extrabold whitespace-nowrap">🚗 ลดระยะขับรถไล่สาย ${pp.prunedGroundKm.toFixed(2)} กม. (-${pp.savedPct}%)</span>` +
                        `</div>`
                    );
                } else if (pp.requirement.faultPhases !== 'ALL' && pp.requirement.faultPhases !== 'NONE') {
                    diagNotices.push(
                        `<div data-testid="fault-phase-pruning-banner" class="px-2 py-1 bg-slate-800/90 border border-slate-600 rounded-lg text-[10px] text-slate-300">` +
                        `🌿 <b>ตัวกรองเฟส [${escHtml(phDisp)}]:</b> ยังไม่มีกิ่งสายแยกในวงจรนี้ที่ระบุเป็นเฟสอื่น (คลิกเส้นสายแยกบนผังเพื่อติดป้ายเฟส A / B / C ไว้ตัดกิ่งอัตโนมัติได้)` +
                        `</div>`
                    );
                }
            }
            if (res.autoSteppedBackInfo) {
                diagNotices.push(`<div class="px-2 py-1 bg-cyan-950/80 border border-cyan-400/50 rounded-lg text-[10.5px] text-cyan-200">🔄 <b>ถอยกลับต้นสายอัตโนมัติ:</b> กระแส ${activeAmpCfg.ampVal.toLocaleString()} A เกิดก่อนถึงสวิตช์ <b>${escHtml(res.autoSteppedBackInfo.fromPinName)}</b> (~${res.autoSteppedBackInfo.fromMaxAmp.toLocaleString()} A) ระบบจึงเริ่มวัดจากต้นวงจร <b>${escHtml(res.autoSteppedBackInfo.toBrkName)}</b> ให้ทันที</div>`);
            }
            if (res.impliedRfOhm !== null) {
                const rfDesc = res.impliedRfOhm < 0.8
                    ? 'ลัดวงจรโดยตรง (สายขาดช็อตโครง/ลูกถ้วยแตก)'
                    : (res.impliedRfOhm <= 4.0 ? 'ความต้านทานแฝงปานกลาง (กิ่งไม้สด/สัตว์/อาร์ก)' : 'ความต้านทานดินสูง (กิ่งไม้พาดสาย/สายตกพื้นแห้ง)');
                diagNotices.push(`<div class="px-2 py-1 bg-sky-950/75 border border-sky-400/40 rounded-lg text-[10.5px] text-sky-200">🔍 <b>วิเคราะห์ความต้านทานจุดฟอลต์:</b> ประมาณ <b>~${res.impliedRfOhm} Ω</b> — ${escHtml(rfDesc)}</div>`);
            } else if (activeAmpCfg?.faultType === 'LG' && activeAmpCfg.useAmpSolver !== false && (activeAmpCfg.rfOhm || 0) === 0) {
                diagNotices.push(`<div class="px-2 py-1 bg-amber-950/70 border border-amber-400/40 rounded-lg text-[10px] text-amber-200">🟠 <b>ฟอลต์ลงดิน 1 เฟส:</b> เส้นปะสีส้มก่อนถึงจุดหมายคือ<b>โซนเผื่อกิ่งไม้แตะสาย (0–2.5 Ω)</b> แนะนำไล่สายตั้งแต่ต้นเส้นปะสีส้ม</div>`);
            }

            if (res.candidates.length === 0) {
                if (res.exceededMidSwitchAmp) {
                    resBox.innerHTML = `${diagNotices.join('')}<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ กระแส <b>${activeAmpCfg.ampVal.toLocaleString()} A</b> สูงกว่ากระแสลัดวงจรสูงสุด ณ จุด <b>${escHtml(res.srcPin.name)}</b> (~${res.maxOriginAmp.toLocaleString()} A) จุดเกิดเหตุอยู่<b>ฝั่งต้นสายก่อนถึงสวิตช์นี้</b> (แนะนำเปลี่ยนต้นทางเป็น ■ CB/RC)</div>`;
                } else {
                    const endAmpNote = (activeAmpCfg && isFinite(res.minEndFaultAmp)) ? ` (กระแสลัดวงจรต่ำสุดที่ปลายผังคือ ~${Math.round(res.minEndFaultAmp).toLocaleString()} A)` : '';
                    const filterHint = (res.mustPassPin || res.excludedPinsList?.length || res.phasePruning?.prunedSpansCount) ? ' หรือเกิดจากตัวกรองเฟส/จุดผ่าน-ไม่ผ่านที่เลือกไว้' : '';
                    resBox.innerHTML = `${diagNotices.join('')}` + (res.maxReachKm <= 0.001
                        ? `<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ หมุด <b>${escHtml(res.srcPin.name)}</b> ยังไม่ได้ลากเส้นสายไฟเชื่อมเข้าผัง (หากมีหมุดชื่อซ้ำ กรุณาเลือกตัวที่มีรหัสวงจรกำกับ)</div>`
                        : `<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ ไม่พบจุดตรงเงื่อนไขบนแนวสาย (สายยาวสุด ${res.maxReachKm.toFixed(2)} กม. ถึงจุด ${escHtml(res.furthestPin?.name || '-')})${escHtml(endAmpNote + filterHint)}</div>`);
                    if (res.furthestPin) bounds.push([Number(res.furthestPin.lat), Number(res.furthestPin.lon)]);
                }
            } else {
                const ugHeadNote = res.stationUgMeters > 0 ? ` • รวม UG สถานี ${res.stationUgMeters} ม.` : '';
                const upNote = res.upstreamKm > 0.05 ? ` • สายต้นน้ำ ${res.upstreamKm.toFixed(2)} กม.` : '';
                const headTxt = (activeAmpCfg && activeAmpCfg.useAmpSolver !== false)
                    ? `🎯 จัดอันดับ ${res.candidates.length} จุดคาดการณ์ จากกระแส ${activeAmpCfg.ampVal.toLocaleString()} A${ugHeadNote}${upNote}`
                    : `🎯 จัดอันดับ ${res.candidates.length} จุดคาดการณ์ตามระยะรีเลย์ (${effectiveKm.toFixed(2)} กม.${ugHeadNote})`;
                resBox.innerHTML = `${diagNotices.join('')}` +
                    `<div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-rose-200 font-bold">` +
                    `<span class="min-w-0">${escHtml(headTxt)}</span>` +
                    `<div class="flex items-center gap-1 shrink-0 ml-auto">` +
                    `<button type="button" onclick="copyFaultLocatorReport(this)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-400/50 px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow-sm transition">📋 คัดลอก</button>` +
                    `<button type="button" onclick="shareFaultLocatorReportToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow-sm transition">💬 ส่งเข้า LINE</button>` +
                    `</div></div>` +
                    `<div class="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 max-h-32 overflow-y-auto">` +
                    res.candidates.map((c, i) => {
                        const offTxt = c.refOffsetMeters >= 1000 ? `${(c.refOffsetMeters / 1000).toFixed(2)} กม.` : `${c.refOffsetMeters} ม.`;
                        const topCls = (i === 0 && res.candidates.length > 1) ? 'border-emerald-400/80 bg-emerald-950/50' : 'border-rose-400/40 bg-slate-950/90';
                        const nearShort = c.nearbyLandmark ? ` • ใกล้ ${c.nearbyLandmark.name}` : (c.reasons?.[0] ? ` • ${c.reasons[0]}` : '');
                        return `<div class="flex items-center gap-1 rounded-lg border ${topCls} pr-1"><button type="button" onclick="zoomToFaultCandidate(${i})" class="flex-1 min-w-0 text-left px-2 py-1.5 text-[10px] text-white truncate"><b class="${i === 0 ? 'text-emerald-300' : 'text-amber-300'}">${i === 0 && res.candidates.length > 1 ? '⭐' : '#'}${i + 1} [${c.confidencePct}%]</b> เลย ${escHtml(c.refPinName)} (${offTxt}) ➔ ${escHtml(c.towardName)}${escHtml(nearShort)}</button><button type="button" onclick="dispatchFaultCandidateToBranchTechs(${i})" title="ส่งหมุดนำทางขึ้นจอช่างหน้างานทันที" class="shrink-0 bg-purple-600 hover:bg-purple-500 text-white px-1.5 py-1 rounded text-[9.5px] font-extrabold cursor-pointer">📲 นำทางช่าง</button><button type="button" data-fault-cand-idx="${i}" onclick="openFaultStreetView(${Number(c.lat)},${Number(c.lon)})" title="ส่องเสาไฟจริงบน Google Street View" class="shrink-0 bg-amber-600/85 hover:bg-amber-500 text-white px-1.5 py-1 rounded text-[9.5px] font-bold">🛣️</button></div>`;
                    }).join('') + `</div>`;
            }
        }
        if (bounds.length >= 2) capturedMap.fitBounds(bounds, { padding: [42, 42], maxZoom: 16 });
        else if (bounds.length === 1) capturedMap.setView(bounds[0], 16);
    }

    function getFaultLocatorTargetForTie(candIdxOpt = null, candLatOpt = null, candLonOpt = null) {
        const r = lastFaultResult;
        if (!r || !Array.isArray(r.candidates) || r.candidates.length === 0) return null;
        let idx = (typeof candIdxOpt === 'number' && candIdxOpt >= 0 && candIdxOpt < r.candidates.length)
            ? candIdxOpt
            : -1;
        if (idx < 0 && candLatOpt != null && candLonOpt != null && !isNaN(Number(candLatOpt)) && !isNaN(Number(candLonOpt))) {
            const qLat = Number(candLatOpt), qLon = Number(candLonOpt);
            idx = r.candidates.findIndex((c) => Math.abs(Number(c.lat) - qLat) < 1e-4 && Math.abs(Number(c.lon) - qLon) < 1e-4);
        }
        if (idx < 0) {
            idx = (selectedFaultCandidateIdx >= 0 && selectedFaultCandidateIdx < r.candidates.length) ? selectedFaultCandidateIdx : 0;
        }
        const c = r.candidates[idx];
        if (!c) return null;
        const srcPin = r.srcPin || null;
        const fdCode = extractPinFeederCode(srcPin) || '';
        return {
            idx,
            lat: Number(c.lat),
            lon: Number(c.lon),
            fromId: String(c.fromId || ''),
            toId: String(c.toId || ''),
            srcPinId: String(srcPin?.id || ''),
            srcPinName: String(srcPin?.name || ''),
            feederCode: fdCode,
            refPinName: String(c.refPinName || ''),
            towardName: String(c.towardName || ''),
            confidencePct: Number(c.confidencePct || 0)
        };
    }

    function zoomToFaultCandidate(idx) {
        const c = lastFaultResult?.candidates?.[idx];
        if (!c || !capturedMap) return;
        selectedFaultCandidateIdx = idx;
        capturedMap.setView([c.lat, c.lon], 17);
        faultLayerGroup?.eachLayer((ly) => {
            const ll = ly.getLatLng?.();
            if (ll && Math.abs(ll.lat - c.lat) < 1e-5 && Math.abs(ll.lng - c.lon) < 1e-5) ly.openPopup?.();
        });
    }

    async function dispatchFaultCandidateToBranchTechs(idx) {
        if (window.PeaCore?.isViewerRole?.()) {
            window.showToast?.('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถสั่งส่งหมุดนำทางได้');
            return;
        }
        const r = lastFaultResult;
        const c = r?.candidates?.[idx];
        if (!c) {
            window.showToast?.('⚠️ ไม่พบพิกัดจุดคาดการณ์');
            return;
        }
        const lat = Number(c.lat), lon = Number(c.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        const srcBranch = r?.srcPin ? getPinOwnerGroup(r.srcPin) : getCurrentBranchForCalib();
        const offTxt = c.refOffsetMeters >= 1000 ? `${(c.refOffsetMeters / 1000).toFixed(2)} กม.` : `${c.refOffsetMeters} ม.`;
        const navTitle = `🎯 จุดคาดการณ์ฟอลต์ #${idx + 1} (${c.confidencePct}%) เลย ${c.refPinName} ${offTxt} ➔ ${c.towardName}`;
        const placeId = `fault_cand_${Date.now()}_${idx + 1}`;

        if (typeof window.recordEquipmentNavStart === 'function') {
            window.recordEquipmentNavStart(
                { id: placeId, name: navTitle, lat, lon, ownerGroup: srcBranch },
                { distanceKm: (Number(c.totalGroundKm || 1.5)).toFixed(1), durationMin: Math.max(3, Math.round(Number(c.totalGroundKm || 1.5) * 2.5)), isArrived: false }
            );
            window.showToast?.(`📲 ส่งหมุดนำทาง "${navTitle}" ขึ้นแถบนำทางทีมช่าง ${srcBranch} แล้ว!`);
            return;
        }

        try {
            window.PeaCore?.unlockCloudWrite?.(20000);
            const curUser = String(rawGetFault('elec_app_current_user') || 'ศูนย์ควบคุม').trim() || 'ศูนย์ควบคุม';
            const now = new Date();
            const safeMs = now.getTime();
            const departStr = `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')} น.`;
            const durMin = Math.max(3, Math.round(Number(c.totalGroundKm || 2) * 2.5));
            const etaD = new Date(safeMs + durMin * 60000);
            const etaStr = `${String(etaD.getHours()).padStart(2, '0')}.${String(etaD.getMinutes()).padStart(2, '0')} น.`;
            const scopedKey = `equip_nav_${srcBranch}__${curUser.replace(/\s+/g, '_')}`;
            const navObj = {
                id: scopedKey,
                placeId,
                placeTitle: navTitle,
                placeName: navTitle,
                techName: curUser,
                ownerGroup: srcBranch,
                isTraveling: true,
                destLat: lat,
                destLon: lon,
                distanceKm: Number(c.totalGroundKm || 1.5).toFixed(1),
                initialDistanceKm: Number(c.totalGroundKm || 1.5).toFixed(1),
                durationMin: durMin,
                departTime: departStr,
                departTimestamp: safeMs,
                etaTime: etaStr,
                etaTimestamp: etaD.getTime(),
                isArrived: false,
                updatedAt: now.toISOString()
            };
            const navMap = JSON.parse(localStorage.getItem('elec_active_equip_nav_map_v2') || '{}');
            navMap[scopedKey] = navObj;
            localStorage.setItem('elec_active_equip_nav_map_v2', JSON.stringify(navMap));
            const locMap = JSON.parse(localStorage.getItem(STORAGE_KEY_TECH_LOC) || '{}');
            if (!locMap[curUser]) locMap[curUser] = { username: curUser, group: srcBranch, isOnline: true };
            locMap[curUser].activeEquipNav = navObj;
            locMap[curUser].updatedAt = navObj.updatedAt;
            localStorage.setItem(STORAGE_KEY_TECH_LOC, JSON.stringify(locMap));
            window.updateEquipNavFloatingBanner?.();
            if (typeof window.pushAllJobsToCloud === 'function') window.pushAllJobsToCloud(true);
            window.showToast?.(`📲 ส่งหมุดนำทางจุดคาดการณ์ #${idx + 1} ขึ้นกระดานช่าง ${srcBranch} แล้ว!`);
        } catch (e) {
            window.showToast?.('⚠️ ส่งหมุดนำทางไม่สำเร็จ');
        }
    }

    function buildFaultLocatorReportText() {
        if (!lastFaultResult?.candidates?.length) return '';
        const r = lastFaultResult, ac = r.ampCalcCfg;
        const srcBranch = r.srcPin ? getPinOwnerGroup(r.srcPin) : getCurrentBranchForCalib();
        const ugReportTag = r.stationUgMeters > 0 ? ` • รวมสาย UG ในสถานี ${r.stationUgMeters} ม.` : '';
        const metricLine = (ac && ac.useAmpSolver !== false)
            ? `⚡ คำนวณจากกระแส : ${ac.ampVal.toLocaleString()} A (${getFaultTypeLabelThai(ac.faultType)} @ ${ac.busKv}kV${ugReportTag}${ac.rfOhm > 0 ? ` • ดิน ${ac.rfOhm} Ω` : ''})`
            : `📏 ระยะจากรีเลย์ : ${r.targetKm.toFixed(2)} กม. (±${r.tolKm.toFixed(2)} กม.${ugReportTag})${r.impliedRfOhm !== null ? ` • ประเมินความต้านทาน ~${r.impliedRfOhm} Ω` : ''}`;
        const pp = r.phasePruning;
        const phasePruneLine = (pp?.requirement?.isFiltering && pp.prunedSpansCount > 0)
            ? `✂️ ตัดซอยคนละเฟสออก : ${pp.prunedBranchesCount} ซอย${pp.prunedPhasesList?.length ? ` (เฟส ${pp.prunedPhasesList.join(', ')})` : ''} • ลดระยะขับรถไล่สาย ${pp.prunedGroundKm.toFixed(2)} กม. (-${pp.savedPct}%)`
            : '';
        const fiLine = r.mustPassPin ? `📟 ผ่านจุดเห็นฟอลต์ : ${r.mustPassPin.name}` : '';
        const isoLine = r.bypassIsolatePin ? `🔓 โซนหลังสวิตช์ปลด : ${r.bypassIsolatePin.name}` : '';
        const lines = [
            `🎯 รายงานจุดคาดการณ์ตามแนวสาย 22kV (${srcBranch})`,
            `⚡ ต้นทางจ่ายไฟ : ${r.srcPin.name}${r.srcPin.scadaNode?.fd ? ` (${r.srcPin.scadaNode.fd})` : ''}`,
            metricLine,
            phasePruneLine,
            fiLine,
            isoLine,
            `━━━━━━━━━━━━━━━━━━`
        ].filter(Boolean);

        r.candidates.forEach((c, i) => {
            const offTxt = c.refOffsetMeters >= 1000 ? `${(c.refOffsetMeters / 1000).toFixed(2)} กม.` : `${c.refOffsetMeters} เมตร`;
            const rankStar = (i === 0 && r.candidates.length > 1) ? '⭐ แนะนำจุดแรก ' : '';
            const nearTail = c.nearbyLandmark ? `\n   🔎 ใกล้${c.nearbyLandmark.isTx ? 'หม้อแปลง ' : ''}${c.nearbyLandmark.name} (~${c.nearbyLandmark.distMeters} ม.)` : '';
            const reasonTail = c.reasons?.length ? `\n   💡 ${c.reasons.join(' | ')}` : '';
            lines.push(
                `${i + 1}) ${rankStar}[โอกาส ${c.confidencePct}%] เลย ${c.refPinName} ไป ${offTxt} (มุ่งหน้า ${c.towardName} • ${c.spec})${nearTail}${reasonTail}`,
                `   📍 นำทาง: https://www.google.com/maps?q=${c.lat},${c.lon}`,
                `   🛣️ ส่องเสาจริง: https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c.lat},${c.lon}`
            );
        });
        return lines.join('\n');
    }

    function copyFaultLocatorReport(btnEl = null) {
        const msg = buildFaultLocatorReportText();
        if (!msg) return window.showToast?.('⚠️ ยังไม่มีจุดคาดการณ์สำหรับคัดลอก');
        copyTextReliableWithFeedback(msg, '📋 คัดลอกผลและพิกัดแล้ว! (กดวางใน LINE PC ได้เลย)', btnEl);
    }

    function shareFaultLocatorReportToLine() {
        const msg = buildFaultLocatorReportText();
        if (!msg) return window.showToast?.('⚠️ ยังไม่มีจุดคาดการณ์สำหรับส่ง LINE');
        copyTextReliableWithFeedback(msg, '💬 คัดลอกพิกัดและลิงก์ Street View แล้ว กำลังเปิด LINE...');
        openFaultLineShareSafe(msg);
    }

    async function toggleScadaFaultLocatorPanel(forceOpen) {
        if (!document.getElementById('scadaFaultLocatorPanel')) injectPage2ToolbarLocatorUI();
        panelOpen = typeof forceOpen === 'boolean' ? forceOpen : !panelOpen;
        const tiePanelEl = document.getElementById('scadaTieAdvisorPanel');
        if (panelOpen && tiePanelEl && !tiePanelEl.classList.contains('hidden') && typeof window.toggleScadaTieAdvisorPanel === 'function' && !window.toggleScadaTieAdvisorPanel.__isPeaTieLazyStub) {
            await window.toggleScadaTieAdvisorPanel(false);
        }
        document.getElementById('scadaFaultLocatorPanel')?.classList.toggle('hidden', !panelOpen);
        const btn = document.getElementById('btnToggleFaultLocator');
        if (btn) btn.className = panelOpen
            ? 'bg-rose-600 text-white border border-amber-300 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow'
            : 'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
        if (panelOpen) {
            if (window.PeaIdbStore?.isHydrating?.()) await window.PeaIdbStore.ready;
            pullCloudCalibIntoLocal();
            populateFaultSourceDropdown();
        }
        setTimeout(() => capturedMap?.invalidateSize?.(), 60);
    }

    function injectPage2ToolbarLocatorUI() {
        const tb = document.getElementById('scadaControlToolbar');
        if (!tb) return false;
        if (document.getElementById('scadaFaultLocatorPanel')) return true;
        const existingBtn = document.getElementById('btnToggleFaultLocator');
        if (existingBtn) {
            existingBtn.onclick = () => window.toggleScadaFaultLocatorPanel();
        } else {
            const simBtn = document.getElementById('btnToggleScadaSimMode');
            if (simBtn?.parentElement) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btnToggleFaultLocator';
                btn.onclick = () => window.toggleScadaFaultLocatorPanel();
                btn.className = 'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
                btn.innerHTML = '🎯 วัดระยะ/กระแสฟอลต์';
                const tieBtn = document.getElementById('btnToggleTieAdvisor');
                simBtn.parentElement.insertBefore(btn, tieBtn || simBtn);
            }
        }

        const prefs = loadCalcPrefs();
        const cableOpts = Object.entries(PEA_22KV_CABLES).filter(([, v]) => !v.is115Kv).map(([k, v]) => `<option value="${k}"${prefs.cableKey === k ? ' selected' : ''}>${escHtml(v.label)}</option>`).join('');
        const subOpts = Object.entries(PEA_SOURCE_BUS_PRESETS).map(([k, v]) => `<option value="${k}"${prefs.sourceKey === k ? ' selected' : ''}>${escHtml(v.label)}</option>`).join('');
        const busKvOpts = [22.0, 22.4, 22.6, 22.8, 23.0].map((kv) => `<option value="${kv}"${Math.abs(Number(prefs.busKv) - kv) < 0.06 ? ' selected' : ''}>บัส ${kv.toFixed(1)} kV</option>`).join('');

        const pnl = document.createElement('div');
        pnl.id = 'scadaFaultLocatorPanel';
        pnl.className = 'hidden pt-2 border-t border-rose-500/40 space-y-2 text-xs';
        pnl.innerHTML =
            `<div class="p-2.5 rounded-xl bg-gradient-to-r from-rose-950/90 via-slate-900 to-slate-900 border border-rose-400/40 space-y-2">` +
            `<div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">` +
            `<select id="scadaFaultSourceSelect" onchange="onFaultFilterPinsChanged(true)" class="col-span-2 sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-600 text-xs font-bold"></select>` +
            `<input type="number" step="0.01" min="0.05" inputmode="decimal" id="scadaFaultKmInput" placeholder="ระยะรีเลย์ กม. (เช่น 4.35)" oninput="onFaultKmManualInput()" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();executeFaultDistanceSearch(0,'km');}" class="col-span-1 sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-xs font-bold">` +
            `<select id="scadaFaultTolSelect" class="col-span-1 sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold"><option value="0.15">เผื่อ ±150 ม.</option><option value="0.30">เผื่อ ±300 ม.</option><option value="0">จุดเป๊ะ</option></select>` +
            `<div class="col-span-2 sm:col-span-3 flex gap-1"><button type="button" onclick="executeFaultDistanceSearch(0,'auto')" class="flex-1 bg-rose-600 hover:bg-rose-500 text-white py-1.5 px-2 rounded-lg text-[11px] font-extrabold shadow whitespace-nowrap">🔍 คำนวณจุด</button><button type="button" onclick="resetFaultLocatorInputs(false)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-slate-500/60 py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap" title="ล้างค่าที่กรอกและหมุดบนแผนที่">🧹 ล้างค่า</button></div></div>` +

            `<div class="p-2 rounded-lg bg-slate-950/75 border border-amber-400/30 space-y-1.5">` +
            `<div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">` +
            `<input type="number" step="10" min="50" inputmode="numeric" id="scadaFaultAmpInput" aria-label="กระแสฟอลต์ (แอมป์)" placeholder="⚡ กระแสฟอลต์ (A)" oninput="onFaultAmpParamsChanged(false)" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();onFaultAmpParamsChanged(true);}" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-amber-400/50 text-xs font-extrabold placeholder:text-amber-200/50">` +
            `<select id="scadaFaultPhaseSelect" aria-label="ชนิดการลัดวงจร" onchange="onFaultPhaseTypeChanged()" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-[11px] font-bold">` +
            `<option value="LL"${prefs.faultType === 'LL' ? ' selected' : ''}>⚡ ช็อต 2 เฟส (LL)</option>` +
            `<option value="LLG"${prefs.faultType === 'LLG' ? ' selected' : ''}>⚡🌱 2 เฟสลงดิน (LLG)</option>` +
            `<option value="3P"${prefs.faultType === '3P' ? ' selected' : ''}>💥 ช็อต 3 เฟส (3P)</option>` +
            `<option value="LG"${prefs.faultType === 'LG' ? ' selected' : ''}>🌱 ลงดิน 1 เฟส (LG)</option></select>` +
            `<select id="scadaFaultCableSelect" aria-label="สเปกสายเมน" onchange="onFaultAmpParamsChanged(true)" class="col-span-2 sm:col-span-3 px-2 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold">${cableOpts}</select>` +
            `<select id="scadaFaultSubZSelect" aria-label="อิมพีแดนซ์หม้อแปลงสถานี" onchange="onFaultAmpParamsChanged(true)" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold">${subOpts}</select>` +
            `<select id="scadaFaultBusKvSelect" aria-label="แรงดันบัสสถานี" onchange="onFaultAmpParamsChanged(true)" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-cyan-200 border border-slate-600 text-[11px] font-bold">${busKvOpts}</select>` +
            `<div class="col-span-2 sm:col-span-1 flex items-center bg-slate-800 border border-slate-600 rounded-lg px-1.5 py-1.5" title="ความต้านทานดิน/กิ่งไม้ (โอห์ม) ปกติช็อตตรงเว้นว่างเป็น 0">` +
            `<span class="text-[10px] text-amber-200/80 font-bold whitespace-nowrap mr-1">Ω:</span>` +
            `<input type="number" step="0.5" min="0" max="50" id="scadaFaultRfInput" aria-label="ความต้านทานดินโอห์ม" value="" onchange="onFaultAmpParamsChanged(true)" placeholder="0" class="w-full min-w-0 bg-transparent border-0 text-slate-100 text-[11px] font-extrabold text-center focus:outline-none"></div></div>` +

            `<div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center px-2 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40">` +
            `<select id="scadaFaultTargetPhaseSelect" aria-label="เฟสที่เกิดเหตุ (ตัดกิ่งสายแยกคนละเฟส)" onchange="onFaultTargetPhaseChanged()" title="ระบุเฟสที่สถานีแจ้งเหตุเพื่อตัดซอยสายแยกย่อยคนละเฟสออกจากการค้นหาอัตโนมัติ" class="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 text-emerald-300 border border-emerald-400/60 text-[11px] font-extrabold">` +
            `<option value="ALL">🌿 เฟสที่เกิดเหตุ: อัตโนมัติตามชนิดฟอลต์ (ไม่เจาะจง A/B/C)</option>` +
            `<option value="A">🔴 เฟส A ลงดิน (A-G • ตัดซอยกิ่งเฟส B, C ออก)</option>` +
            `<option value="B">🟡 เฟส B ลงดิน (B-G • ตัดซอยกิ่งเฟส A, C ออก)</option>` +
            `<option value="C">🔵 เฟส C ลงดิน (C-G • ตัดซอยกิ่งเฟส A, B ออก)</option>` +
            `<option value="AB">🟠 คู่เฟส A-B (ตัดซอยกิ่ง 1 เฟส / BC / AC ออก)</option>` +
            `<option value="BC">🟢 คู่เฟส B-C (ตัดซอยกิ่ง 1 เฟส / AB / AC ออก)</option>` +
            `<option value="AC">🟣 คู่เฟส A-C (ตัดซอยกิ่ง 1 เฟส / AB / BC ออก)</option>` +
            `<option value="ABC">💥 ครบ 3 เฟส A-B-C (ค้นหาเฉพาะสายหลัก 3 เฟส)</option>` +
            `<option value="NONE">🔓 ปิดการตัดกิ่งตามเฟส (ค้นหาทุกซอย)</option></select>` +
            `<div class="sm:col-span-6 text-[10.5px] text-emerald-200 leading-snug">✂️ <b>ตัดซอยสายแยกคนละเฟสอัตโนมัติ:</b> แตะเส้นสายแยก (T-Tap) บนผังเพื่อบันทึกเฟส A / B / C ประจำซอย ลดระยะขับรถไล่สายเกินครึ่ง</div></div>` +

            `<div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">` +
            `<select id="scadaFaultMustPassSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-3 px-2 py-1 rounded-lg bg-slate-800 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold"><option value="">🟢 ผ่านจุด/เห็นฟอลต์: ไม่ระบุ</option></select>` +
            `<select id="scadaFaultNotPassSelect" onchange="addFaultExcludedNotPassPin(this.value)" class="sm:col-span-4 px-2 py-1 rounded-lg bg-slate-800 text-rose-300 border border-rose-500/40 text-[11px] font-bold"><option value="">➕ ตัดจุด FI ปกติ/ไฟไม่ผ่าน (เลือกสะสมได้)...</option></select>` +
            `<select id="scadaFaultBypassIsolateSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-3 px-2 py-1 rounded-lg bg-slate-800 text-sky-300 border border-sky-500/40 text-[11px] font-bold"><option value="">🔓 ทะลุสวิตช์เพิ่งปลดแยกโซน: ไม่ระบุ</option></select>` +
            `<select id="scadaFaultTripModeSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-2 px-2 py-1 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold"><option value="AUTO">อาการ: อัตโนมัติ</option><option value="TL">🔒 T/L (ล็อกเอาต์)</option><option value="TR">🔄 T/R (ชั่วคราว)</option></select>` +
            `</div>` +
            `<div id="scadaFaultExcludedChipsBar" class="hidden flex flex-wrap items-center gap-1 pt-0.5"></div>` +

            `<div id="scadaFaultAmpCalcBadge" class="text-[10.5px] text-slate-400">${DEFAULT_AMP_HINT_TEXT}</div></div>` +

            `<div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">` +
            `<div class="flex flex-wrap items-center gap-3">` +
            `<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultStopOpenChk" checked onchange="onFaultConstraintChanged()" class="accent-rose-500 rounded"><span>หยุดที่สวิตช์ปลด (Tie)</span></label>` +
            `<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultDownstreamChk" checked onchange="onFaultConstraintChanged()" class="accent-rose-500 rounded"><span>เฉพาะท้ายน้ำ</span></label>` +
            `<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultStationUgChk"${prefs.stationUg !== false ? ' checked' : ''} onchange="onFaultAmpParamsChanged(true)" class="accent-cyan-400 rounded"><span class="text-cyan-200 font-semibold">คิดสาย UG ในสถานี 150 ม. ทุกวงจร</span></label>` +
            `<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultAutoLateralChk"${prefs.autoLateral !== false ? ' checked' : ''} onchange="onFaultAmpParamsChanged(true)" class="accent-emerald-500 rounded"><span>ประเมินสายกิ่ง &amp; สายหย่อน (+3.5%)</span></label>` +
            `</div>` +
            `<button type="button" id="btnFaultToggleCalib" onclick="openFaultCalibrateModal()" class="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-lg text-[10.5px] font-bold">🎯 เทียบสเกลวงจร</button>` +
            `</div>` +

            `<div id="scadaFaultCalibDrawer" class="hidden p-2 rounded-xl bg-slate-950/90 border border-emerald-400/40 space-y-1.5 text-[11px]">` +
            `<div class="font-bold text-emerald-300">☁️ เทียบสเกลค่าอิมพีแดนซ์จริงประจำวงจร (ซิงค์ร่วมกันทุกเครื่องในสาขา)</div>` +
            `<div id="scadaCalibStatusText" class="text-[10px] text-slate-300"></div>` +
            `<div class="fault-calib-write-only grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">` +
            `<select id="scadaCalibRefPinSelect" class="sm:col-span-6 px-2 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-[11px] font-bold"></select>` +
            `<input type="number" step="10" min="50" inputmode="numeric" id="scadaCalibRealAmpInput" placeholder="กระแสที่อ่านได้จริง (A)" class="sm:col-span-3 px-2 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-amber-400/50 text-[11px] font-extrabold">` +
            `<div class="sm:col-span-3 flex gap-1"><button type="button" onclick="saveFaultFeederCalibration()" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold">✅ บันทึกสเกล</button><button type="button" onclick="clearFaultFeederCalibration()" class="bg-slate-700 hover:bg-rose-700 text-slate-200 py-1.5 px-2 rounded-lg text-[10.5px] font-bold">ล้าง</button></div>` +
            `</div></div>` +

            `<div id="scadaFaultResultBox" class="hidden space-y-1"></div></div>`;
        tb.appendChild(pnl);
        return true;
    }

    function refreshFaultSourceOptions() { populateFaultSourceDropdown(); }

    // ========================================================================
    // 9. เชื่อมฟอร์มรายงานเหตุ TR/TL (แท็บ 1 ใน index.html) อ่านกระแส + สวิตช์ปลด + คลายลิงก์สั้น
    // ========================================================================
    function extractTab1AutoCurrentAndType() {
        const phaseVal = (document.getElementById('phaseSelect')?.value || '').trim().toUpperCase();
        const cA = parseFloat(document.getElementById('currA')?.value || '') || 0;
        const cB = parseFloat(document.getElementById('currB')?.value || '') || 0;
        const cC = parseFloat(document.getElementById('currC')?.value || '') || 0;
        const cG = parseFloat(document.getElementById('currG')?.value || '') || 0;

        let faultType = 'LL';
        let faultPhases = 'ALL';
        let autoAmp = 0;
        if (window.PeaScadaPhase?.inferFaultPhaseAndTypeFromCurrents) {
            const inferred = window.PeaScadaPhase.inferFaultPhaseAndTypeFromCurrents({
                phaseVal, currA: cA, currB: cB, currC: cC, currG: cG
            });
            faultType = inferred.faultType || 'LL';
            faultPhases = inferred.faultPhases || 'ALL';
            autoAmp = Math.round(Number(inferred.autoAmp) || 0);
        } else {
            if (phaseVal) {
                faultType = normalizeFaultTypeCode(phaseVal);
            } else {
                const highPhases = [cA, cB, cC].filter((v) => v >= 320).length;
                if (highPhases >= 3) faultType = '3P';
                else if (highPhases === 2) faultType = cG >= 180 ? 'LLG' : 'LL';
                else if (highPhases === 1 || cG >= 150) faultType = 'LG';
            }
            if (faultType === '3P') {
                const vals = [cA, cB, cC].filter((v) => v > 0);
                const maxP = Math.max(0, ...vals);
                const active = vals.filter((v) => v >= maxP * 0.72);
                autoAmp = active.length >= 2 ? Math.round(active.reduce((s, v) => s + v, 0) / active.length) : maxP;
            } else if (faultType === 'LL') {
                const vals = [cA, cB, cC].filter((v) => v > 0).sort((a, b) => b - a);
                autoAmp = (vals.length >= 2 && vals[1] >= vals[0] * 0.65) ? Math.round((vals[0] + vals[1]) / 2) : (vals[0] || 0);
            } else if (faultType === 'LLG') {
                autoAmp = Math.round(Math.max(cA, cB, cC, cG));
            } else {
                autoAmp = Math.round(Math.max(cA, cB, cC, cG));
            }
        }

        const causeVal = (document.getElementById('causeSelect')?.value || '').toUpperCase();
        const tlVal = (document.getElementById('tlSelect')?.value || '').toUpperCase();
        const tripMode = (causeVal === 'T/L' || tlVal === 'T/L') ? 'TL' : (causeVal === 'T/R' ? 'TR' : 'AUTO');

        return { autoAmp: Math.round(autoAmp), faultType, faultPhases, tripMode };
    }

    function syncMainFormFaultCurrentsToQuickBar() {
        const ampInp = document.getElementById('tab1QuickFaultAmpInput');
        const sumEl = document.getElementById('tab1QuickFaultPhaseSummary');
        if (!ampInp && !sumEl) return;
        const { autoAmp, faultType, faultPhases } = extractTab1AutoCurrentAndType();
        const phDisp = (faultPhases !== 'ALL' && window.PeaScadaPhase?.formatFaultPhaseDisplayTh)
            ? window.PeaScadaPhase.formatFaultPhaseDisplayTh(faultType, faultPhases)
            : getFaultTypeLabelThai(faultType);
        if (ampInp) {
            ampInp.placeholder = autoAmp > 0 ? `⚡ อัตโนมัติ ${autoAmp} A (${faultType})` : '⚡ กระแส (แอมป์)';
        }
        if (sumEl) {
            const dz = document.getElementById('distanceZoneField');
            const distKm = (dz && !dz.classList.contains('hidden')) ? parseFloat(document.getElementById('distanceInput')?.value || '') : NaN;
            if (autoAmp > 0 || (!isNaN(distKm) && distKm > 0)) {
                const ampTxt = autoAmp > 0 ? `⚡ ${autoAmp.toLocaleString()} A` : `📏 ${distKm.toFixed(2)} กม.`;
                const pruneTxt = faultPhases !== 'ALL'
                    ? ` • ✂️ ตัดซอยกิ่งคนละเฟสออกอัตโนมัติ`
                    : '';
                sumEl.textContent = `${ampTxt} • ${phDisp}${pruneTxt}`;
                sumEl.className = 'text-[11px] font-bold text-emerald-700 min-w-0 truncate';
            } else if (faultPhases !== 'ALL') {
                sumEl.textContent = `✂️ โชว์เฟส: ${phDisp} — กรอกกระแส A, B, C, G เพื่อชี้จุดและตัดกิ่งเฟสอื่นบนผัง`;
                sumEl.className = 'text-[11px] font-semibold text-indigo-700 min-w-0 truncate';
            } else {
                sumEl.textContent = '🌿 กรอกกระแส A, B, C, G + โชว์เฟส เพื่อชี้จุดและตัดกิ่งสายแยกคนละเฟสบนผัง SCADA';
                sumEl.className = 'text-[11px] font-medium text-slate-600 min-w-0 truncate';
            }
        }
    }

    function handleIncomingLocatorMessage(pkt) {
        if (!pkt || !document.getElementById('techMainApp')) return;
        if (pkt.type === 'SCADA_CLEAR_FAULT_LOCATOR') {
            if (pkt.ts && pkt.ts <= lastClearedPktTs) return;
            lastClearedPktTs = pkt.ts || Date.now();
            resetFaultLocatorInputs(true);
            return;
        }
        if (pkt.type === 'SCADA_LOCATE_FAULT_DISTANCE' || pkt.type === 'PEA_SCADA_FAULT_LOCATOR') {
            applyIncomingFaultPacket(pkt);
        }
    }

    async function applyIncomingFaultPacket(pkt) {
        if (!pkt || (pkt.type !== 'SCADA_LOCATE_FAULT_DISTANCE' && pkt.type !== 'PEA_SCADA_FAULT_LOCATOR') || !document.getElementById('techMainApp')) return;
        if (pkt.ts && pkt.ts <= lastHandledPktTs) return;
        lastHandledPktTs = pkt.ts || Date.now();
        safeSessionSet(HANDLED_PKT_SESSION_KEY, String(lastHandledPktTs));

        incomingReporterCoords = (pkt.reporterCoords && !isNaN(pkt.reporterCoords.lat)) ? pkt.reporterCoords : null;
        const mySeq = ++activePacketApplySeq;
        if (window.PeaIdbStore?.ready) await window.PeaIdbStore.ready;

        for (let attempt = 0; attempt < 25; attempt++) {
            if (mySeq !== activePacketApplySeq) return;
            const loggedIn = rawGetFault('elec_app_logged_in') === 'true';
            if (!loggedIn) { await new Promise((r) => setTimeout(r, 250)); continue; }

            window.switchTechMainTab?.('map');
            tryDiscoverExistingMap();
            if (injectPage2ToolbarLocatorUI() && document.getElementById('scadaFaultKmInput')) {
                if (window.PeaIdbStore?.isHydrating?.()) await window.PeaIdbStore.ready;
                pullCloudCalibIntoLocal();
                await window.toggleScadaFaultLocatorPanel(true);

                excludedNotPassIds.clear();
                renderExcludedNotPassChips();
                ['scadaFaultMustPassSelect', 'scadaFaultBypassIsolateSelect', 'scadaFaultRfInput'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.value = '';
                });

                const matchRes = populateFaultSourceDropdown(pkt.feeder || pkt.circuit || '', pkt.deviceHint || '', pkt.stationHint || '', pkt.isolateHint || '');

                const ampInp = document.getElementById('scadaFaultAmpInput');
                const kmInp = document.getElementById('scadaFaultKmInput');
                const phSel = document.getElementById('scadaFaultPhaseSelect');
                const targetPhSel = document.getElementById('scadaFaultTargetPhaseSelect');
                const tripSel = document.getElementById('scadaFaultTripModeSelect');

                if (pkt.faultType && phSel) phSel.value = normalizeFaultTypeCode(pkt.faultType);
                if (targetPhSel) {
                    const normTarget = window.PeaScadaPhase
                        ? window.PeaScadaPhase.normalizeFaultTargetPhases(pkt.faultPhases || 'ALL')
                        : 'ALL';
                    targetPhSel.value = normTarget;
                    if (normTarget !== 'ALL' && phSel && window.PeaScadaPhase) {
                        const synced = window.PeaScadaPhase.syncFaultTypeWithTargetPhases(phSel.value, normTarget);
                        if (synced?.faultType) phSel.value = synced.faultType;
                    }
                }
                if (pkt.tripMode && tripSel) tripSel.value = pkt.tripMode;

                const hasExplicitKm = Boolean(pkt.hasExplicitRelayKm && Number(pkt.distanceKm) > 0);
                const hasAmp = Number(pkt.faultAmp) > 0;

                if (hasExplicitKm && hasAmp) {
                    lastEditedMetric = 'km';
                    if (kmInp) kmInp.value = String(pkt.distanceKm);
                    if (ampInp) ampInp.value = String(pkt.faultAmp);
                    onFaultAmpParamsChanged(false);
                } else if (hasAmp && ampInp) {
                    lastEditedMetric = 'amp';
                    if (kmInp) kmInp.value = '';
                    ampInp.value = String(pkt.faultAmp);
                    onFaultAmpParamsChanged(false);
                } else if (kmInp && Number(pkt.distanceKm) > 0) {
                    lastEditedMetric = 'km';
                    if (ampInp) ampInp.value = '';
                    kmInp.value = String(pkt.distanceKm);
                    onFaultAmpParamsChanged(false);
                }

                if (matchRes.unmatchedDeviceHint) {
                    window.showToast?.(`⚠️ ไม่พบหมุด "${matchRes.unmatchedDeviceHint}" ในผัง ระบบเริ่มวัดจากต้นวงจรแทน`);
                }
                setTimeout(() => executeFaultDistanceSearch(0, hasExplicitKm ? 'km' : (hasAmp ? 'amp' : 'km')), 150);
                return;
            }
            await new Promise((r) => setTimeout(r, 200));
        }
    }

    function checkPendingFaultPacket() {
        if (!document.getElementById('techMainApp')) return;
        try {
            const pkt = JSON.parse(localStorage.getItem(FAULT_PKT_KEY) || 'null');
            if (pkt && Date.now() - (pkt.ts || 0) < 25000 && pkt.ts > lastHandledPktTs) applyIncomingFaultPacket(pkt);
        } catch (e) {}
    }

    function onQuickFaultKmBarInput(val) {
        const qAmp = document.getElementById('tab1QuickFaultAmpInput');
        if (qAmp && val) qAmp.value = '';
        const dz = document.getElementById('distanceZoneField'), dist115 = document.getElementById('distanceInput');
        if (dz && !dz.classList.contains('hidden') && dist115) dist115.value = val;
    }

    function injectIndexTab1QuickLocatorBar() {
        const currBox = document.getElementById('currentsField');
        if (currBox && !document.getElementById('tab1FaultLocatorQuickBox')) {
            const bar = document.createElement('div');
            bar.id = 'tab1FaultLocatorQuickBox';
            bar.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
            bar.innerHTML =
                `<div id="tab1QuickFaultPhaseSummary" class="text-[11px] font-medium text-slate-600 min-w-0 truncate">🌿 กรอกกระแส A, B, C, G + โชว์เฟส เพื่อชี้จุดและตัดกิ่งสายแยกคนละเฟสบนผัง SCADA</div>` +
                `<button type="button" id="btnTab1LocateFaultOnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>`;
            currBox.appendChild(bar);
        }

        ['phaseSelect', 'currA', 'currB', 'currC', 'currG', 'distanceInput', 'causeSelect', 'tlSelect'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && !el.__peaFaultQuickBound) {
                el.__peaFaultQuickBound = true;
                el.addEventListener('input', syncMainFormFaultCurrentsToQuickBar);
                el.addEventListener('change', syncMainFormFaultCurrentsToQuickBar);
            }
        });
        syncMainFormFaultCurrentsToQuickBar();

        if (typeof window.resetFaultForm === 'function' && !window.resetFaultForm.__faultKmHooked) {
            const origReset = window.resetFaultForm;
            window.resetFaultForm = Object.assign(function () {
                const r = origReset.apply(this, arguments);
                clearQuickFaultLocatorFromMainForm(true);
                return r;
            }, { __faultKmHooked: true });
        }
    }

    async function triggerFaultLocatorFromMainForm() {
        const autoExtracted = extractTab1AutoCurrentAndType();
        const rawQuickAmp = document.getElementById('tab1QuickFaultAmpInput')?.value || '';
        const typedAmp = parseFloat(String(rawQuickAmp).replace(/,/g, '').replace(/[^0-9.]/g, ''));
        const amp = (!isNaN(typedAmp) && typedAmp > 0) ? typedAmp : autoExtracted.autoAmp;

        const dz = document.getElementById('distanceZoneField');
        const dist115Val = (dz && !dz.classList.contains('hidden')) ? (document.getElementById('distanceInput')?.value || '') : '';
        const rawKm = document.getElementById('tab1QuickFaultKmInput')?.value || dist115Val;
        const explicitKm = parseFloat(String(rawKm).replace(/,/g, '.').replace(/[^0-9.]/g, ''));
        const hasExplicitRelayKm = !isNaN(explicitKm) && explicitKm > 0;

        const selMode = document.getElementById('tab1QuickFaultTypeSelect')?.value || 'AUTO';
        const faultType = selMode === 'AUTO' ? autoExtracted.faultType : selMode;
        const faultPhases = selMode === 'AUTO'
            ? autoExtracted.faultPhases
            : (window.PeaScadaPhase ? (window.PeaScadaPhase.syncTargetPhasesWithFaultType(faultType, autoExtracted.faultPhases)?.faultPhases || 'ALL') : 'ALL');

        let km = hasExplicitRelayKm ? explicitKm : 0;
        if (!hasExplicitRelayKm && amp > 0) {
            const prefs = loadCalcPrefs();
            const baseUgVec = prefs.stationUg !== false ? getStationExitUgVector(DEFAULT_STATION_UG_METERS) : null;
            km = solveUniformDistanceKmFromAmp(amp, faultType, prefs.cableKey, prefs.sourceKey, 0, baseUgVec, prefs.busKv || DEFAULT_BUS_KV, 1.0).km || 1.0;
        }
        if (km <= 0 && (!amp || amp <= 0)) {
            return window.showToast?.('⚠️ กรุณากรอกกระแส A, B, C, G หรือระยะทาง (กม.) ก่อนกดดูจุดบนผัง');
        }

        const rawGpsTxt = (document.getElementById('gpsInput')?.value || '').trim();
        let reporterCoords = typeof window.deepParseCoords === 'function' ? window.deepParseCoords(rawGpsTxt) : null;
        if (!reporterCoords && rawGpsTxt && SHORT_URL_REGEX.test(rawGpsTxt) && typeof window.resolveGoogleShortLinkUniversal === 'function') {
            window.showToast?.('⏳ กำลังแปลงลิงก์สั้น Google Maps...');
            try {
                reporterCoords = await Promise.race([
                    window.resolveGoogleShortLinkUniversal(rawGpsTxt),
                    new Promise((resolve) => setTimeout(() => resolve(null), 2200))
                ]);
            } catch (e) {}
        }

        const pkt = {
            type: 'SCADA_LOCATE_FAULT_DISTANCE',
            feeder: document.getElementById('circuitSelect')?.value || '',
            deviceHint: document.getElementById('deviceInput')?.value || '',
            isolateHint: document.getElementById('disconnectDeviceInput')?.value || '',
            stationHint: document.getElementById('stationValue')?.value || '',
            faultAmp: amp > 0 ? amp : 0,
            faultType,
            faultPhases,
            tripMode: autoExtracted.tripMode,
            distanceKm: km,
            hasExplicitRelayKm,
            reporterCoords,
            ts: Date.now()
        };
        try { localStorage.setItem(FAULT_PKT_KEY, JSON.stringify(pkt)); } catch (e) {}
        if (typeof window.openScadaDiagramWorkspace === 'function') window.openScadaDiagramWorkspace();
        else window.open('page2.html?tab=map', '_blank');

        const safeOrigin = getSafePostOrigin();
        setTimeout(() => {
            const ifr = document.getElementById('leftBrowserIframe');
            const sendToFrame = () => {
                try { faultBc?.postMessage(pkt); } catch (e) {}
                try { ifr?.contentWindow?.postMessage(pkt, safeOrigin); } catch (e) {}
            };
            if (ifr) {
                if (ifr.__faultLoadHandler) ifr.removeEventListener('load', ifr.__faultLoadHandler);
                ifr.__faultLoadHandler = () => setTimeout(sendToFrame, 250);
                ifr.addEventListener('load', ifr.__faultLoadHandler, { once: true });
            }
            sendToFrame();
        }, 420);
    }

    function syncAuthScopeState() {
        const curScope = getCurrentScopeKey();
        const isLogged = rawGetFault('elec_app_logged_in') === 'true';
        const scopeChanged = Boolean(lastActiveScopeKey && curScope !== lastActiveScopeKey);
        const loginChanged = (isLogged !== lastKnownLoggedState);

        if (!isLogged || scopeChanged) {
            excludedNotPassIds.clear();
            renderExcludedNotPassChips();
            clearFaultLocatorOverlay();
            if (!isLogged && panelOpen) window.toggleScadaFaultLocatorPanel(false);
        }
        lastActiveScopeKey = curScope;
        lastKnownLoggedState = isLogged;

        if (isLogged) {
            if (scopeChanged || loginChanged) pullCloudCalibIntoLocal();
            const sel = document.getElementById('scadaFaultSourceSelect');
            if (panelOpen && (scopeChanged || loginChanged || !sel?.options?.length)) {
                populateFaultSourceDropdown();
            }
            checkPendingFaultPacket();
        }
    }

    function hookRoleChangeCleanup() {
        if (typeof window.__onScadaRoleUpdated === 'function' && !window.__onScadaRoleUpdated.__faultLocatorHooked) {
            const origRoleUpd = window.__onScadaRoleUpdated;
            window.__onScadaRoleUpdated = Object.assign(function () {
                const ret = origRoleUpd.apply(this, arguments);
                syncAuthScopeState();
                return ret;
            }, { __faultLocatorHooked: true });
        }
    }

    window.addEventListener('message', (ev) => {
        if (window.location.origin && window.location.origin !== 'null' && ev?.origin && ev.origin !== window.location.origin) return;
        handleIncomingLocatorMessage(ev?.data);
    });
    if (faultBc) faultBc.onmessage = (ev) => handleIncomingLocatorMessage(ev?.data);
    window.PeaCore?.onRealtimeChange?.((keys) => {
        if (!Array.isArray(keys)) return;
        if (keys.includes('elec_app_current_group') || keys.includes('elec_app_current_role')) {
            syncAuthScopeState();
            return;
        }
        if (keys.includes(STORAGE_KEY_TECH_LOC)) pullCloudCalibIntoLocal();
        if (panelOpen && (keys.includes(STORAGE_KEY_LABELS) || keys.includes(STORAGE_KEY_DELETED))) {
            populateFaultSourceDropdown();
        }
    });
    window.addEventListener('storage', (ev) => {
        if (ev?.key === STORAGE_KEY_TECH_LOC) pullCloudCalibIntoLocal();
        if (panelOpen && (ev?.key === STORAGE_KEY_LABELS || ev?.key === STORAGE_KEY_DELETED)) {
            populateFaultSourceDropdown();
        }
    });

    Object.assign(window, {
        toggleScadaFaultLocatorPanel, executeFaultDistanceSearch, clearFaultLocatorOverlay,
        openScadaFaultLocatorPanel: () => { injectPage2ToolbarLocatorUI(); return window.toggleScadaFaultLocatorPanel(true); },
        runScadaFaultLocatorSearch: () => { injectPage2ToolbarLocatorUI(); return executeFaultDistanceSearch(0, 'auto'); },
        openScadaFaultLocatorFromTab1: triggerFaultLocatorFromMainForm,
        resetFaultLocatorInputs, clearQuickFaultLocatorFromMainForm,
        zoomToFaultCandidate, navigateToFaultCandidate, dispatchFaultCandidateToBranchTechs, openFaultStreetView,
        buildFaultLocatorReportText, copyFaultLocatorReport, shareFaultLocatorReportToLine,
        triggerFaultLocatorFromMainForm, refreshFaultSourceOptions, onQuickFaultKmBarInput,
        onFaultAmpParamsChanged, onFaultKmManualInput, onFaultFilterPinsChanged, onFaultConstraintChanged,
        onFaultTargetPhaseChanged, onFaultPhaseTypeChanged,
        addFaultExcludedNotPassPin, removeFaultExcludedNotPassPin, clearAllFaultExcludedPins,
        openFaultCalibrateModal, saveFaultFeederCalibration, clearFaultFeederCalibration,
        syncMainFormFaultCurrentsToQuickBar,
        __peaGetFaultLocatorTarget: getFaultLocatorTargetForTie,
        __peaFaultLocatorTestHooks: { traceFaultLocations }
    });

    function initFaultLocatorModule() {
        lastActiveScopeKey = getCurrentScopeKey();
        lastKnownLoggedState = rawGetFault('elec_app_logged_in') === 'true';
        pullCloudCalibIntoLocal();
        injectFaultLocatorStyles(); hookLeafletInstance(); hookRoleChangeCleanup(); injectIndexTab1QuickLocatorBar();
        if (document.getElementById('techMainApp')) {
            if (!injectPage2ToolbarLocatorUI()) {
                const obs = new MutationObserver(() => { hookLeafletInstance(); hookRoleChangeCleanup(); if (injectPage2ToolbarLocatorUI()) obs.disconnect(); });
                obs.observe(document.getElementById('techMainApp'), { childList: true, subtree: true });
            }
            setInterval(() => { hookLeafletInstance(); hookRoleChangeCleanup(); syncAuthScopeState(); }, 2500);
            if (lastKnownLoggedState) checkPendingFaultPacket();
        }
    }

    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', initFaultLocatorModule);
    else initFaultLocatorModule();
})();
// ==================== จบไฟล์ scada-fault-locator.js (v3.6.2) ====================
