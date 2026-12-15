// ============================================================================
// 🛠️⚡ PEA SMART GRID — TECH WORKFORCE & REPAIR JOBS ENGINE v6.9 (tech-jobs.js)
// ระบบจัดการใบงานซ่อม นำทางเรียลไทม์ สั่งปิดงานด้วยเสียง และส่งค่าเข้าใบมิเตอร์อัตโนมัติ (page2.html)
// รองรับ Multi-Node 40 กฟส. + เพดาน 500 ใบงาน (ล็อกงานค้าง 100%) + ซิงค์ล้างยอดงานเสร็จสิ้นเป็น 0
// พาทที่ 1 / 3 : Global State, Strict GMT+7 Time, Meter Form Bridge, Auth, Sound & GPS
// ============================================================================
(function () {
    'use strict';

    const Core = window.PeaCore;
    const MAX_TECH_JOBS_CAP = Number(Core?.MAX_JOBS_PER_TYPE) || 500;
    const TECH_CARDS_PAGE_SIZE = 80; // แบ่งวาดการ์ดทีละ 80 ใบเพื่อให้มือถือลื่นไหลแม้สะสมครบ 500 ใบ

    const VIEWER_LOCK_MSG = '🔒 สิทธิ์ผู้สำรวจ: ดูข้อมูลอย่างเดียว ไม่สามารถเพิ่ม แก้ไข หรือลบข้อมูลได้';
    const LEGACY_GOOGLE_METER_LINK = 'https://docs.google.com/forms/d/e/1FAIpQLSfBsBdIcZRKR5N9I4rCuBLEhIIWIuKCsiUbsa83DmKnNUPZZQ/viewform?pli=1&pli=1';
    const SHORT_URL_COORD_CACHE_KEY = 'elec_job_shortlink_coords_cache_v1';
    const SHORTLINK_MASTER_CACHE_KEY = 'elec_resolved_shortlinks_cache_v2';
    const EQUIP_NAV_STORAGE_KEY = 'elec_active_equip_nav_map_v2';
    const CANCELLED_JOB_NAV_KEY = 'elec_cancelled_job_nav_map';
    const CANCELLED_EQUIP_NAV_KEY = 'elec_cancelled_equip_nav_map';
    const PM_LOC_PREFIX = '__PM_SCHEDULE__';
    const CALIB_LOC_PREFIX = '__FAULT_CALIB__';
    const JOB_RESET_META_PREFIX = Core?.JOB_RESET_META_PREFIX || '__JOB_RESET_META__';
    const DUTY_ROSTER_LOC_PREFIX = '__SYSTEM_DUTY_ROSTER__';
    const GRID_SAFETY_LOC_PREFIX = '__GRID_SAFETY_V1__';
    const KYT_LOC_PREFIX = '__KYT_ZERO_ACCIDENT__';
    const MAT_CATALOG_LOC_PREFIX = '__PEA_MAT_CATALOG__';
    const LINE_PATROL_LOC_PREFIX = '__LINE_PATROL_V1__';
    const SHIFT_HANDOVER_LOC_PREFIX = '__SHIFT_HANDOVER_V1__';
    const BRANCH_PREFS_LOC_PREFIX = '__BRANCH_PREFS_V1__';
    const PHOTO_WATERMARK_PREF_KEY = 'elec_tech_photo_watermark_pref_v1';
    const REPEAT_HOTSPOT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
    const MAX_CANCEL_NAV_AGE_MS = 7 * 24 * 60 * 60 * 1000;
    const MAX_EQUIP_NAV_AGE_MS = 6 * 60 * 60 * 1000;

    const EXTENDED_AREA_COORDS = {
        'บึง': { lat: 13.1361, lon: 101.0322 }, 'บ่อวิน': { lat: 13.0645, lon: 101.1611 },
        'เขาคันทรง': { lat: 13.1165, lon: 101.2144 }, 'หนองขาม': { lat: 13.1189, lon: 100.9856 },
        'สุรศักดิ์': { lat: 13.1592, lon: 100.9581 }, 'ศรีราชา': { lat: 13.1737, lon: 100.9311 },
        'แหลมฉบัง': { lat: 13.0825, lon: 100.9167 }, 'ทุ่งสุขลา': { lat: 13.1058, lon: 100.9242 },
        'บางพระ': { lat: 13.2142, lon: 100.9461 }, 'มาบปู': { lat: 13.0519, lon: 101.1558 },
        'ปลวกแดง': { lat: 12.9736, lon: 101.2153 }, 'มาบยางพร': { lat: 12.9906, lon: 101.1481 },
        'ตาสิทธิ์': { lat: 13.0561, lon: 101.2169 }, 'ละหาร': { lat: 12.9869, lon: 101.2597 }
    };

    // ประกาศตัวแปรสถานะทั้งหมดไว้ต้น IIFE ป้องกัน Temporal Dead Zone (TDZ) 100%
    let authSessionEpoch = 0;
    let lastTechLoginTimestamp = 0;
    let currentEditingJobKey = null;
    let currentEditingJobType = 'outage';
    let cachedCloudJobs = [];
    let hasLoadedCloudBaseline = false;
    let isSyncingNow = false;
    let syncTickCounter = 0;
    let lastIdleHeartbeatWriteMs = 0;
    let lastCloudSyncDoneAtMs = 0;
    let busyRetryTimerId = null;
    let lastObservedTechResetMs = 0;
    let lastRenderedCardsSignature = '';
    let techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;

    let lastPushedPinsSignature = '';
    const dirtyJobKeysForDelta = new Set();
    const runtimeWorkerUrlOverrides = {};
    let pushAllJobsToCloud = async () => false;

    let sharedTechAudioCtx = null;
    let isSoundAlertEnabled = localStorage.getItem('elec_tech_sound_enabled') !== 'false';
    let knownPendingJobKeys = new Set();
    let hasInitializedPendingBaseline = false;

    let isGpsTrackingEnabled = localStorage.getItem('elec_tech_gps_enabled') !== 'false';
    let techGpsIntervalId = null;
    let lastKnownTechCoords = null;
    let activeNavWatchId = null;
    let activeNavJobKey = null;
    let activeNavJobType = 'outage';
    let lastNavCloudPushTime = 0;
    let screenWakeLock = null;
    const recentlyCancelledNavKeys = new Map();
    const shortLinkAttemptMap = new Map();

    let isStoppingEquipNavInternal = false;
    let lastLocalEquipNavStartMs = 0;
    let activeVoiceRecognition = null;
    let autoSubmitVoiceTimer = null;
    let isSubmittingTechReport = false;
    let hasBootstrappedTechJobs = false;
    let modalStagedPhotos = [];
    let initialModalPhotoIds = new Set();
    let xlsxLoadingPromise = null;

    let repairJobsMap = null;
    let repairJobsMarkersLayer = null;
    let repairTechSelfMarker = null;
    let repairMapResizeObserver = null;
    let repairJobMarkersByKey = {};
    let currentlyOpenRepairPopupKey = null;
    let isRepairMapCollapsed = false;
    let isRepairMapFullscreen = false;
    let showRepairJobTooltips = true;
    let lastRepairJobsSignature = '';
    let lastAutoFittedCoordsSig = '';
    let suppressMapAutoFitUntilMs = 0;
    let isUpgradingShortLinks = false;

    // ========================================================================
    // 0. ฟังก์ชันพื้นฐานจัดการเวลา GMT+7, การกรองสาขา & แนบสิทธิ์ Multi-Node
    // ========================================================================
    function markJobDirtyForPush(rawKey) {
        if (rawKey) dirtyJobKeysForDelta.add(String(rawKey));
        localStorage.setItem('elec_tech_has_pending_push', 'true');
        scheduleOfflineQueueBarRefresh();
    }

    function normTechGrp(raw) {
        if (typeof window.normalizePeaGroupName === 'function') return window.normalizePeaGroupName(raw);
        let g = String(raw || '').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.').replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.').replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }

    function isJobVisibleInCurrentTechView(item) {
        if (!item || !canCurrentUserSeeJob(item)) return false;
        if (isCurrentUserAdmin()) {
            const selGrp = normTechGrp(localStorage.getItem('elec_app_current_group') || '');
            if (selGrp) {
                const itemGrp = normTechGrp(getJobGroupName(item) || 'กฟส.บึง') || 'กฟส.บึง';
                return itemGrp === selGrp;
            }
        }
        return true;
    }

    function getStoredTechAuthPair() {
        return {
            authUser: (localStorage.getItem('elec_app_current_user') || '').trim(),
            authToken: (localStorage.getItem('elec_app_session_token') || '').trim()
        };
    }

    function resolveTechApiUrlForBranch(branchOpt = '') {
        const cleanBr = normTechGrp(branchOpt || '');
        const baseApi = getActiveCloudApiUrl(false);
        if (!cleanBr) {
            const myBr = !isCurrentUserAdmin() ? normTechGrp(getCurrentUserGroup() || '') : normTechGrp(localStorage.getItem('elec_app_current_group') || '');
            if (myBr && runtimeWorkerUrlOverrides[myBr]) return runtimeWorkerUrlOverrides[myBr];
            return baseApi;
        }
        if (runtimeWorkerUrlOverrides[cleanBr]) return runtimeWorkerUrlOverrides[cleanBr];
        const cachedWorker = Core.getWorkerUrlForGroupFromCache?.(cleanBr);
        if (cachedWorker && /^https:\/\/script\.google\.com\//i.test(cachedWorker)) {
            return cachedWorker;
        }
        return baseApi;
    }

    function handleCloudNodeRoutingSignals(data, requestedBranch = '') {
        if (!data || typeof data !== 'object') return 'ok';
        if (data.groupNodes && typeof data.groupNodes === 'object') {
            try { localStorage.setItem('elec_group_nodes_map', JSON.stringify(data.groupNodes)); } catch (e) {}
            Core.updateGroupNodesCache?.(data.groupNodes);
            Object.entries(data.groupNodes).forEach(([g, info]) => {
                const ng = normTechGrp(g);
                if (ng && info?.customWebAppUrl) runtimeWorkerUrlOverrides[ng] = String(info.customWebAppUrl).trim();
            });
        }
        if (data.targetApiUrl && /^https:\/\/script\.google\.com\//i.test(data.targetApiUrl)) {
            const br = normTechGrp(requestedBranch || getCurrentUserGroup() || localStorage.getItem('elec_app_current_group') || '');
            if (br) runtimeWorkerUrlOverrides[br] = String(data.targetApiUrl).trim();
        }
        if (data.unauthorized === true) {
            if (localStorage.getItem('elec_app_logged_in') === 'true' && (Date.now() - lastTechLoginTimestamp > 5000)) {
                authSessionEpoch++;
                stopRealtimeGpsWatch();
                ['elec_app_logged_in', 'elec_app_session_token'].forEach(k => localStorage.removeItem(k));
                checkTechAuth();
                showToast('🔒 เซสชันหมดอายุหรือสิทธิ์ถูกเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่');
            }
            return 'unauthorized';
        }
        if (data.wrongNode === true) {
            Core.invalidateSheetCaches?.();
            return 'wrongNode';
        }
        if (data.busy === true || data.code === 'SERVER_BUSY') {
            scheduleShortBusyRetry();
            return 'busy';
        }
        return 'ok';
    }

    function scheduleShortBusyRetry() {
        if (busyRetryTimerId) return;
        busyRetryTimerId = setTimeout(() => {
            busyRetryTimerId = null;
            if (localStorage.getItem('elec_app_logged_in') !== 'true' || !navigator.onLine) return;
            if (localStorage.getItem('elec_tech_has_pending_push') === 'true' && !isViewerRole()) {
                pushAllJobsToCloud(true);
            } else {
                syncJobsFromCloud(true);
            }
        }, 3200 + Math.floor(Math.random() * 1800));
    }

    // แปลงเวลาทุกชนิดให้ยึดเขตเวลาไทย GMT+7 ตรงกับ Code.gs 100% ป้องกันบั๊กเทียบ String ISO ผิดพลาด
    function parseTechDateTimeMs(rawStr) {
        if (!rawStr || rawStr === true) return 0;
        if (typeof rawStr === 'number') return isNaN(rawStr) ? 0 : rawStr;
        const s = String(rawStr).trim();
        if (!s || s === '-') return 0;
        if (/^\d{11,15}$/.test(s)) return Number(s);

        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?(?:\.(\d+))?)?/);
        if (th) {
            let yr = parseInt(th[3], 10) || 2569;
            if (yr > 2400) yr -= 543;
            const msSub = th[7] ? parseInt((th[7] + '00').substring(0, 3), 10) : 0;
            const ms = Date.UTC(
                yr, (parseInt(th[2], 10) || 1) - 1, parseInt(th[1], 10) || 1,
                parseInt(th[4] || '0', 10), parseInt(th[5] || '0', 10), parseInt(th[6] || '0', 10), msSub || 0
            ) - (7 * 3600 * 1000);
            if (!isNaN(ms) && ms > 0) return ms;
        }

        const noTzIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?$/);
        if (noTzIso) {
            let yr2 = parseInt(noTzIso[1], 10);
            if (yr2 > 2400) yr2 -= 543;
            const msPart = noTzIso[7] ? parseInt((noTzIso[7] + '00').substring(0, 3), 10) : 0;
            const ms2 = Date.UTC(
                yr2, (parseInt(noTzIso[2], 10) || 1) - 1, parseInt(noTzIso[3], 10) || 1,
                parseInt(noTzIso[4] || '0', 10), parseInt(noTzIso[5] || '0', 10), parseInt(noTzIso[6] || '0', 10), msPart || 0
            ) - (7 * 3600 * 1000);
            if (!isNaN(ms2) && ms2 > 0) return ms2;
        }

        const t = new Date(s).getTime();
        return isNaN(t) ? 0 : t;
    }

    function isTsAtLeast(tsA, tsB) {
        const msA = parseTechDateTimeMs(tsA);
        const msB = parseTechDateTimeMs(tsB);
        if (msA > 0 || msB > 0) return msA >= msB;
        return String(tsA || '').trim() >= String(tsB || '').trim();
    }

    function isTsAfter(tsA, tsB) {
        const msA = parseTechDateTimeMs(tsA);
        const msB = parseTechDateTimeMs(tsB);
        if (msA > 0 || msB > 0) return msA > msB;
        return String(tsA || '').trim() > String(tsB || '').trim();
    }

    function isSysRegistryLoc(k, loc) {
        const s = String(k || '');
        return !s ||
               s === Core.REGISTRY_LOC_KEY ||
               s.startsWith(PM_LOC_PREFIX) ||
               s.startsWith(CALIB_LOC_PREFIX) ||
               s.startsWith(JOB_RESET_META_PREFIX) ||
               s.startsWith(DUTY_ROSTER_LOC_PREFIX) ||
               s.startsWith(GRID_SAFETY_LOC_PREFIX) ||
               s.startsWith(KYT_LOC_PREFIX) ||
               s.startsWith(MAT_CATALOG_LOC_PREFIX) ||
               s.startsWith(LINE_PATROL_LOC_PREFIX) ||
               s.startsWith(SHIFT_HANDOVER_LOC_PREFIX) ||
               s.startsWith(BRANCH_PREFS_LOC_PREFIX) ||
               Boolean(loc && (loc.isSystemRegistry || loc.isSystemShard));
    }

    function formatBkkTimeThai(epochMs) {
        const d = new Date((Number(epochMs) || Date.now()) + 7 * 3600000);
        return `${String(d.getUTCHours()).padStart(2, '0')}.${String(d.getUTCMinutes()).padStart(2, '0')} น.`;
    }

    function escJsAttr(s) {
        return escapeHtmlStr(
            String(s ?? '')
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/\r/g, '\\r')
                .replace(/\n/g, '\\n')
                .replace(/\u2028/g, '\\u2028')
                .replace(/\u2029/g, '\\u2029')
        );
    }

    function normalizeThaiDateStr(rawStr) {
        const s = String(rawStr || '').trim();
        if (!s || s === '-') return '';
        const firstToken = s.split(/\s+/)[0];
        const slashParts = firstToken.split('/');
        if (slashParts.length === 3) {
            const d = parseInt(slashParts[0], 10), m = parseInt(slashParts[1], 10);
            let y = parseInt(slashParts[2], 10);
            if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y > 0) {
                if (y < 100) y += 2500;
                else if (y < 2400) y += 543;
                return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
            }
        }
        const isoMatch = firstToken.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (isoMatch) {
            let y = parseInt(isoMatch[1], 10);
            const m = parseInt(isoMatch[2], 10), d = parseInt(isoMatch[3], 10);
            if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
                if (y < 2400) y += 543;
                return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
            }
        }
        return firstToken;
    }

    // ========================================================================
    // 📄 เอนจินส่งข้อมูลใบงานช่างเข้าใบรายงานมิเตอร์ชำรุดอัตโนมัติ (meter-form.html)
    // ========================================================================
    function getTechMeterFormBaseUrl() {
        try {
            const saved = String(localStorage.getItem('meter_form_link') || '').trim();
            if (saved && saved !== LEGACY_GOOGLE_METER_LINK && !/^(?:\.\/|\/)?meter-form(?:\.html)?$/i.test(saved)) {
                return saved;
            }
            if (/^https?:$/i.test(window.location.protocol)) {
                const baseDir = window.location.pathname.replace(/[^/]*$/, '');
                return `${window.location.origin}${baseDir}meter-form.html`;
            }
        } catch (e) {}
        return 'meter-form.html';
    }

    function encodeTechBase64UrlJson(obj) {
        try {
            const cleanObj = {};
            Object.entries(obj || {}).forEach(([k, v]) => {
                if (v !== undefined && v !== null) {
                    const s = String(v).trim();
                    if (s && s !== '-') cleanObj[k] = s;
                }
            });
            if (Object.keys(cleanObj).length === 0) return '';
            const bytes = new TextEncoder().encode(JSON.stringify(cleanObj));
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        } catch (e) {
            return '';
        }
    }

    function extractTechMeterMetaFromText(rawStr) {
        if (!rawStr || !String(rawStr).trim()) return { customerName: '', peaNo: '', caNo: '' };
        const s = String(rawStr);
        const mPea = s.match(/(?:มิเตอร์\s*-\s*PEA\s*No\.?|PEA\s*No\.?|หมายเลขมิเตอร์|เลขมิเตอร์|เครื่องวัด)\s*[:：=]?\s*([A-Za-z0-9-]{4,20})/i);
        const mCa = s.match(/(?:หมายเลขผู้ใช้ไฟ(?:ฟ้า)?\s*\(?CA\)?|CA\s*(?:No\.?)?)\s*[:：=]?\s*(\d{9,15})/i) || s.match(/(?:^|[^\d])(02\d{10})(?!\d)/);
        const mCust = s.match(/(?:👤\s*)?(?:ชื่อผู้ใช้ไฟ(?:ฟ้า)?|ชื่อลูกค้า|ผู้ใช้ไฟ(?:ฟ้า)?|ชื่อผู้แจ้ง)\s*[:：=]?\s*([^\r\n]+)/i);
        return {
            peaNo: mPea ? mPea[1].trim() : '',
            caNo: mCa ? mCa[1].trim() : '',
            customerName: mCust ? mCust[1].trim() : ''
        };
    }

    function makeTechShortJobId(dateTimeSaved) {
        const s = String(dateTimeSaved || '').trim();
        if (!s || s === '-') return '';
        const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?(?:\.(\d+))?$/);
        if (m) {
            const numStr = m[1].padStart(2, '0') + m[2].padStart(2, '0') + m[3] +
                m[4].padStart(2, '0') + m[5].padStart(2, '0') + (m[6] || '00').padStart(2, '0');
            const b36 = Number(numStr).toString(36);
            return m[7] ? `${b36}_${Number(m[7]).toString(36)}` : b36;
        }
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return 'k' + (h >>> 0).toString(36);
    }

    function generateRandomTechMeterKey() {
        const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
        const arr = new Uint8Array(6);
        if (window.crypto?.getRandomValues) window.crypto.getRandomValues(arr);
        else for (let i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 256);
        return Array.from(arr, b => chars[b % chars.length]).join('');
    }

    // สร้างรหัสเข้าถึงใบมิเตอร์อัตโนมัติและสั่งซิงค์ขึ้น Cloud ทันทีหากใบงานยังไม่มี meterKey (ป้องกันลิงก์เปิดต่อแล้วติด Forbidden)
    function ensureOutageJobHasMeterKey(jobKey) {
        if (!jobKey || isViewerRole()) return null;
        const list = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]');
        const idx = list.findIndex(i => i?.dateTimeSaved === jobKey);
        if (idx === -1) return null;
        const item = list[idx];
        if (!item.meterKey || item.meterKey === '-') {
            item.meterKey = generateRandomTechMeterKey();
            localStorage.setItem('elecReportsComplete_all', JSON.stringify(list));
            markJobDirtyForPush(jobKey);
            Core.unlockCloudWrite(15000);
            pushAllJobsToCloud(true);
        }
        return item;
    }

    function buildTechMeterFormUrl(item, jobKey, liveOverrides = null, forExternalLine = false) {
        const baseUrl = getTechMeterFormBaseUrl();
        if (!baseUrl || /docs\.google\.com\/forms/i.test(baseUrl)) return baseUrl || 'meter-form.html';
        const cleanBase = baseUrl.split('?')[0];
        const shortId = makeTechShortJobId(jobKey || item?.dateTimeSaved);
        const grp = normTechGrp(getJobGroupName(item) || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const mKey = (item?.meterKey && item.meterKey !== '-') ? String(item.meterKey).trim() : '';
        const keyParam = mKey ? `&k=${encodeURIComponent(mKey)}` : '';

        let grpParam = '';
        if (grp !== 'กฟส.บึง') {
            try {
                const bytes = new TextEncoder().encode(grp);
                let bin = '';
                for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
                grpParam = '&grp=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            } catch (e) {}
        }

        if (liveOverrides && Object.values(liveOverrides).some(v => v && String(v).trim())) {
            const effRep = getEffectiveJobReport(item, jobKey, readClosedReg()) || {};
            const addrMeta = extractTechMeterMetaFromText(item?.address || '');
            const shiftStr = getEffectiveJobShift(item);
            const jobNoStr = (item?.jobNo && item.jobNo !== '-') ? String(item.jobNo).trim() : '';
            let bestGps = liveOverrides.fieldGps || effRep.fieldGps || item?.gps || '';
            if ((!bestGps || bestGps === '-') && isGpsTrackingEnabled && lastKnownTechCoords) {
                bestGps = `https://www.google.com/maps?q=${lastKnownTechCoords.lat.toFixed(6)},${lastKnownTechCoords.lon.toFixed(6)}`;
            }
            const draftObj = {
                office: grp,
                jobLabel: jobNoStr ? `งานที่ ${jobNoStr}${(shiftStr && shiftStr !== 'ไม่ระบุ') ? ' กะ ' + shiftStr : ''}` : '',
                reportDate: getJobDateDisplay(item),
                shift: ['1', '2', '3'].includes(shiftStr) ? shiftStr : '',
                oldPea: item?.peaMeterNo || addrMeta.peaNo || '',
                ca: item?.caNo || addrMeta.caNo || '',
                address: item?.address || '',
                area: item?.area || '',
                phone: item?.phone || '',
                gps: normalizeCoordPairToMapsUrl(bestGps),
                issue: item?.issueType || '',
                realCause: liveOverrides.realCause || effRep.realCause || '',
                actionTaken: liveOverrides.actionTaken || effRep.actionTaken || '',
                customerName: item?.customerName || addrMeta.customerName || '',
                workerName: liveOverrides.inspector || formatTechDisplayName(localStorage.getItem('elec_app_current_user') || '')
            };
            try { localStorage.setItem('pea_meter_live_draft', JSON.stringify(draftObj)); } catch (e) {}
            return shortId ? `${cleanBase}?i=${shortId}${keyParam}${grpParam}&draft=1` : `${cleanBase}?draft=1`;
        }
        const extParam = forExternalLine ? '&openExternalBrowser=1' : '';
        return shortId ? `${cleanBase}?i=${shortId}${keyParam}${grpParam}${extParam}` : cleanBase;
    }

    function openTechMeterFormByKey(key, jobType = 'outage') {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        let item = null;
        if (jobType === 'outage') {
            item = ensureOutageJobHasMeterKey(key);
        } else {
            item = JSON.parse(localStorage.getItem('fault_reports_all') || '[]').find(i => i?.timestamp === key);
        }
        if (!item) { showToast('⚠️ ไม่พบข้อมูลใบงานนี้'); return; }
        window.open(buildTechMeterFormUrl(item, key, null), '_blank');
    }

    function openTechMeterFormFromModal() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        let item = null;
        if (currentEditingJobType === 'outage' && currentEditingJobKey) {
            item = ensureOutageJobHasMeterKey(currentEditingJobKey);
        } else {
            const sk = currentEditingJobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
            item = JSON.parse(localStorage.getItem(sk) || '[]').find(i => (currentEditingJobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === currentEditingJobKey);
        }
        item = item || {};
        const liveOverrides = {
            realCause: (document.getElementById('techCauseInput')?.value || '').trim(),
            actionTaken: composeModalLiveActionTaken(),
            fieldGps: (document.getElementById('techGpsInput')?.value || '').trim(),
            inspector: (document.getElementById('techInspectorInput')?.value || '').trim()
        };
        window.open(buildTechMeterFormUrl(item, currentEditingJobKey, liveOverrides), '_blank');
    }

    function pruneNavCancelMap(rawObj, keepIso = false) {
        if (!rawObj || typeof rawObj !== 'object') return {};
        const now = Date.now();
        const entries = Object.entries(rawObj)
            .map(([k, v]) => {
                const ms = parseTechDateTimeMs(v);
                return [k, v, ms];
            })
            .filter(([k, , ms]) => Boolean(k) && ms > 0 && (now - ms <= MAX_CANCEL_NAV_AGE_MS))
            .sort((a, b) => b[2] - a[2])
            .slice(0, 250)
            .map(([k, v, ms]) => [k, keepIso ? (typeof v === 'string' && v.includes('T') ? v : new Date(ms).toISOString()) : ms]);
        return Object.fromEntries(entries);
    }

    function extractDialablePhone(rawPhone) {
        const s = String(rawPhone || '').trim();
        if (!s || s === '-') return '';
        const thaiMatch = s.match(/(?:\+66|0)(?:[\s-]*\d){8,9}/);
        if (thaiMatch) return thaiMatch[0].replace(/[^\d+]/g, '');
        const hotlineMatch = s.match(/(?:^|\D)(1\d{3})(?!\d)/);
        if (hotlineMatch) return hotlineMatch[1];
        const fallbackMatch = s.match(/\+?\d(?:[\s-]*\d){6,14}/);
        return fallbackMatch ? fallbackMatch[0].replace(/[^\d+]/g, '') : '';
    }

    function normalizeCoordPairToMapsUrl(rawVal) {
        const s = String(rawVal || '').trim();
        if (!s || s === '-') return s;
        if (/^https?:\/\//i.test(s)) return s;
        if (/^(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]+\/maps)/i.test(s)) {
            return 'https://' + s;
        }
        const m = s.match(/(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{3,})[\s,;\/|]*(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{3,})/i) ||
                  s.match(/^(-?\d{1,3}\.\d{3,})\s*(?:,|\s+)\s*\+?(-?\d{1,3}\.\d{3,})$/);
        if (m) {
            const a = parseFloat(m[1]), b = parseFloat(m[2]);
            const lat = (a >= 95 && a <= 108 && b >= 4 && b <= 23) ? b : a;
            const lon = (a >= 95 && a <= 108 && b >= 4 && b <= 23) ? a : b;
            if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
        }
        return s;
    }

    function getEffectiveJobReport(item, jobKey, closedReg) {
        if (item?.techReport && !isAutoGeneratedFakeClosure(item.techReport)) return item.techReport;
        const cRep = jobKey ? closedReg[jobKey] : null;
        if (cRep && !isAutoGeneratedFakeClosure(cRep) && (!item?.reopenedAt || (cRep.updatedAt && isTsAfter(cRep.updatedAt, item.reopenedAt)))) {
            return cRep;
        }
        return null;
    }

    function normalizeThaiSearchStr(raw) {
        return String(raw ?? '').toLowerCase().replace(/เเ/g, 'แ').trim();
    }

    function matchesJobSearchKeyword(item, rep, keyword, catalogOpt = null) {
        const normKw = normalizeThaiSearchStr(keyword);
        if (!normKw) return true;
        const Mat = window.PeaTechMaterials || null;
        const resolvedMatNames = (Mat && rep)
            ? Mat.extractMaterialsAndNoteFromReport(rep, catalogOpt).materials.map(m => `${m.code} ${m.name}`).join(' ')
            : '';
        const extraNames = [
            formatTechDisplayName(item?.workerName || ''),
            formatTechDisplayName(item?.ownerUser || ''),
            formatTechDisplayName(item?.techNav?.techName || ''),
            formatTechDisplayName(rep?.inspector || ''),
            getJobDateDisplay(item),
            resolvedMatNames
        ].join(' ');
        const haystack = normalizeThaiSearchStr(`${JSON.stringify(item || {})} ${rep ? JSON.stringify(rep) : ''} ${extraNames}`);
        const tokens = normKw.split(/\s+/).filter(Boolean);
        return tokens.every(tok => haystack.includes(tok));
    }

    Object.defineProperty(window, 'lastKnownTechCoords', {
        get: () => lastKnownTechCoords,
        set: (val) => { lastKnownTechCoords = val; },
        configurable: true
    });
    Object.defineProperty(window, 'isGpsTrackingEnabled', {
        get: () => isGpsTrackingEnabled,
        configurable: true
    });

    // ========================================================================
    // 1. ระบบล็อกอินหน้าช่าง, สลับสาขาแอดมิน (40 กฟส.) & สถานะออนไลน์
    // ========================================================================
    function syncTechLoginVisibility() {
        const loginEl = document.getElementById('techLoginScreen');
        const isLogged = localStorage.getItem('elec_app_logged_in') === 'true';
        if (loginEl) {
            loginEl.classList.toggle('hidden', isLogged);
            loginEl.style.display = isLogged ? 'none' : 'flex';
        }
        if (!isLogged) {
            const eqBanner = document.getElementById('pea-equip-nav-banner');
            if (eqBanner) eqBanner.style.display = 'none';
            document.getElementById('techAdminBranchBar')?.remove();
        } else if (repairJobsMap) {
            setTimeout(() => repairJobsMap.invalidateSize(), 120);
        }
    }

    function checkTechAuth() {
        syncTechLoginVisibility();
        updateRoleNavigationUI();
        if (typeof updateEquipNavFloatingBanner === 'function') updateEquipNavFloatingBanner();
    }

    function goBackToMainPage() {
        if ((localStorage.getItem('elec_app_current_role') || 'user') === 'tech') {
            showToast('⛔ บัญชีผู้ใช้งานช่าง เข้าใช้งานได้เฉพาะหน้านี้เท่านั้น');
            return;
        }
        window.location.href = 'index.html';
    }

    function getAllKnownBranchesForTechAdmin() {
        const set = new Set(['กฟส.บึง']);
        getParsedUserAccounts().forEach(a => { const g = normTechGrp(getUserGroupName(a.username)); if (g) set.add(g); });
        getValidSystemGroupsSet().forEach(g => { const ng = normTechGrp(g); if (ng) set.add(ng); });
        try {
            const gMap = JSON.parse(localStorage.getItem('elec_group_nodes_map') || '{}');
            Object.keys(gMap || {}).forEach(g => { const ng = normTechGrp(g); if (ng) set.add(ng); });
        } catch (e) {}
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
    }

    function onTechAdminBranchChange(selectedGrp) {
        if (!isCurrentUserAdmin()) return;
        const clean = normTechGrp(selectedGrp || '');
        localStorage.setItem('elec_app_current_group', clean);
        Core.invalidateSheetCaches?.();
        cachedCloudJobs = [];
        hasLoadedCloudBaseline = false;
        knownPendingJobKeys.clear();
        hasInitializedPendingBaseline = false;
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        lastRenderedCardsSignature = '';
        lastRepairJobsSignature = '';
        lastAutoFittedCoordsSig = '';
        syncMaterialCatalogFromLocationsMap();
        renderModalMaterialDropdown();
        renderModalMaterialKitPills();
        if (!document.getElementById('techMaterialCatalogModal')?.classList.contains('hidden')) {
            renderMaterialCatalogList();
        }
        renderJobCards(true);
        syncJobsFromCloud(false);
        showToast(clean ? `🏢 สลับมุมมองหน้าช่างเป็น: ${clean}` : '👑 แสดงข้อมูลรวมทุกสาขาทั้งหมด');
    }

    function injectTechAdminBranchBar() {
        const existing = document.getElementById('techAdminBranchBar');
        if (!isCurrentUserAdmin() || localStorage.getItem('elec_app_logged_in') !== 'true') {
            existing?.remove();
            return;
        }
        const topGradientBox = document.querySelector('#techMainApp .bg-gradient-to-r');
        if (!topGradientBox) return;

        let bar = existing;
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'techAdminBranchBar';
            bar.className = 'mt-2 bg-slate-900/40 border border-amber-300/40 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs';
            topGradientBox.appendChild(bar);
        }

        const groups = getAllKnownBranchesForTechAdmin();
        const curSel = normTechGrp(localStorage.getItem('elec_app_current_group') || '');
        const sig = `${curSel}::${groups.join('|')}`;
        if (bar.dataset.sig !== sig) {
            bar.dataset.sig = sig;
            const opts = `<option value="" ${!curSel ? 'selected' : ''}>👑 มุมมองแอดมิน: รวมทุกสาขาทั้งหมด</option>` +
                groups.map(g => {
                    const ext = Boolean(runtimeWorkerUrlOverrides[g] || Core.getWorkerUrlForGroupFromCache?.(g));
                    return `<option value="${escapeHtmlStr(g)}" ${curSel === g ? 'selected' : ''}>🏢 ${escapeHtmlStr(g)}${ext ? ' (โหนดแยก)' : ''}</option>`;
                }).join('');
            bar.innerHTML = `<span class="text-[11px] font-bold text-amber-200 shrink-0">🏢 สาขา:</span><select id="techAdminBranchSelect" aria-label="เลือกสาขาหน้าช่าง" onchange="onTechAdminBranchChange(this.value)" class="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white text-slate-800 font-bold text-xs border border-amber-300 focus:outline-none">${opts}</select>`;
        }
    }

    function updateRoleNavigationUI() {
        const currentUser = localStorage.getItem('elec_app_current_user') || '';
        const currentRole = localStorage.getItem('elec_app_current_role') || 'user';
        const myGroup = normTechGrp(getCurrentUserGroup());
        const isViewer = isViewerRole();
        const canEditScada = canCurrentUserEditScada();

        if (localStorage.getItem('elec_app_logged_in') === 'true' && currentRole !== 'admin' && myGroup) {
            if (localStorage.getItem('elec_app_current_group') !== myGroup) localStorage.setItem('elec_app_current_group', myGroup);
        }

        document.body.classList.toggle('role-viewer-readonly', isViewer);
        document.body.classList.toggle('role-scada-readonly', !canEditScada);

        if (isViewer) {
            if (!document.getElementById('inspectModal')?.classList.contains('hidden')) {
                closeInspectModal(false);
            }
            if (!document.getElementById('techMaterialCatalogModal')?.classList.contains('hidden')) {
                closeMaterialCatalogModal();
            }
            if (!document.getElementById('monthlyResetArchiveModal')?.classList.contains('hidden')) {
                closeTechResetArchiveModal();
            }
            document.getElementById('matSumManageCatalogBtn')?.classList.add('hidden');
        } else {
            document.getElementById('matSumManageCatalogBtn')?.classList.remove('hidden');
        }

        const backBtn = document.getElementById('backToMainBtn');
        if (backBtn) {
            if (currentRole === 'tech' || Core.isEmbeddedIframe) {
                backBtn.classList.add('hidden'); backBtn.classList.remove('flex');
                if (Core.isEmbeddedIframe) backBtn.style.display = 'none';
            } else {
                backBtn.classList.remove('hidden'); backBtn.classList.add('flex');
            }
        }

        const userBadge = document.getElementById('loggedUserDisplayBadge');
        if (userBadge) {
            if (!currentUser) {
                userBadge.textContent = '';
            } else {
                const matchedAcc = getParsedUserAccounts().find(a => isUsernameMatchingAccount(currentUser, a.username));
                const nameDisplay = matchedAcc?.displayName || getUserBaseId(currentUser) || currentUser;
                const groupTag = (currentRole !== 'admin' && myGroup) ? ` [🏢 ${myGroup}]` : '';
                if (currentRole === 'admin' && nameDisplay.toLowerCase() === 'admin') {
                    userBadge.textContent = '👑 แอดมิน';
                    userBadge.className = 'text-[11px] font-semibold text-slate-500 truncate';
                } else if (isViewer) {
                    userBadge.textContent = `👁️ ผู้สำรวจ (ดูอย่างเดียว): ${nameDisplay}${groupTag}`;
                    userBadge.className = 'text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-0.5 rounded-full truncate';
                } else {
                    const roleName = currentRole === 'admin' ? '👑 แอดมิน' : (currentRole === 'tech' ? '🛠️ ช่าง' : '👷 ผู้ใช้');
                    userBadge.textContent = `${roleName}: ${nameDisplay}${groupTag}`;
                    userBadge.className = 'text-[11px] font-semibold text-slate-500 truncate';
                }
            }
        }
        injectTechAdminBranchBar();
        if (typeof injectTechResetArchiveButton === 'function') injectTechResetArchiveButton();
        updateTechOnlineCountUI();
        if (typeof window.__onScadaRoleUpdated === 'function') window.__onScadaRoleUpdated();
    }

    function injectTechOnlineButton() {
        const headerRight = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
        if (!headerRight) return;
        let btn = document.getElementById('techOnlineUsersBtn');
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button'; btn.id = 'techOnlineUsersBtn'; btn.onclick = openTechOnlineModal;
            btn.className = 'hidden bg-emerald-500/90 hover:bg-emerald-600 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm items-center gap-1';
            btn.title = 'ดูรายชื่อผู้ที่กำลังออนไลน์ (เฉพาะแอดมิน)';
            btn.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-200 animate-ping"></span><span>ออนไลน์ (<span id="techOnlineCountBadge">1</span>)</span>`;
            headerRight.insertBefore(btn, headerRight.firstChild);
        }
        const isAdmin = isCurrentUserAdmin();
        btn.classList.toggle('hidden', !isAdmin); btn.classList.toggle('flex', isAdmin);
        if (!isAdmin) document.getElementById('techOnlineModal')?.classList.add('hidden');
    }

    function updateTechOnlineCountUI() {
        injectTechOnlineButton();
        if (!isCurrentUserAdmin()) return;
        const list = Core.getAccountsOnlineStatusList('📱 หน้าช่าง', Boolean(isGpsTrackingEnabled && lastKnownTechCoords));
        const badge = document.getElementById('techOnlineCountBadge');
        if (badge) badge.textContent = String(list.filter(i => i.isOnline).length);
        const modal = document.getElementById('techOnlineModal');
        if (modal && !modal.classList.contains('hidden')) renderTechOnlineModalList(list);
    }

    function openTechOnlineModal() {
        if (!isCurrentUserAdmin()) {
            showCustomAlert('⛔ เฉพาะแอดมิน (ผู้ดูแลระบบ) เท่านั้นที่สามารถดูสถานะออนไลน์ได้', '🔒 จำกัดสิทธิ์การเข้าถึง');
            return;
        }
        let modal = document.getElementById('techOnlineModal');
        if (!modal) {
            modal = document.createElement('div'); modal.id = 'techOnlineModal';
            modal.className = 'fixed inset-0 bg-slate-900/60 hidden z-[1280] flex items-center justify-center p-3 backdrop-blur-sm';
            modal.innerHTML = `<div class="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh]"><div class="px-4 py-3 bg-gradient-to-r from-teal-700 to-emerald-600 text-white flex justify-between items-center"><h3 class="font-bold text-sm flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-ping"></span><span>สถานะผู้ใช้งานออนไลน์ (เฉพาะ Admin)</span></h3><button type="button" onclick="document.getElementById('techOnlineModal').classList.add('hidden')" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="px-4 py-2 bg-emerald-50 border-b border-emerald-100 flex justify-between items-center text-[11px] text-emerald-800 font-semibold"><span id="techOnlineSummaryText">กำลังตรวจสอบ...</span><button type="button" onclick="syncJobsFromCloud(false)" class="text-teal-700 hover:underline font-bold">🔄 ซิงค์สถานะ</button></div><div id="techOnlineListContainer" class="p-3.5 overflow-y-auto space-y-2 flex-1 bg-slate-50"></div><div class="p-3 bg-white border-t flex justify-end"><button type="button" onclick="document.getElementById('techOnlineModal').classList.add('hidden')" class="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition">ปิดหน้าต่าง</button></div></div>`;
            document.body.appendChild(modal);
        }
        renderTechOnlineModalList();
        modal.classList.remove('hidden');
    }

    function renderTechOnlineModalList(precomputedList) {
        if (!isCurrentUserAdmin()) return;
        const container = document.getElementById('techOnlineListContainer'), summaryEl = document.getElementById('techOnlineSummaryText');
        if (!container) return;
        const list = precomputedList || Core.getAccountsOnlineStatusList('📱 หน้าช่าง', Boolean(isGpsTrackingEnabled && lastKnownTechCoords));
        if (summaryEl) summaryEl.textContent = `🟢 ออนไลน์ขณะนี้ ${list.filter(i => i.isOnline).length} คน (ทั้งหมด ${list.length} บัญชี)`;
        container.innerHTML = list.map(item => {
            const roleIcon = item.role === 'admin' ? '👑' : (item.role === 'tech' ? '🛠️' : (item.role === 'viewer' ? '👁️' : '👷'));
            const statusBadge = item.isOnline
                ? `<span class="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 border border-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>ออนไลน์</span>`
                : `<span class="inline-flex items-center gap-1 bg-slate-100 text-slate-500 border border-slate-200 text-[10px] font-semibold px-2 py-0.5 rounded-full">⚪ ออฟไลน์</span>`;
            const mins = item.lastSeenMs ? Math.max(1, Math.floor(item.diffMs / 60000)) : 0;
            const timeLabel = item.isOnline ? 'ออนไลน์ขณะนี้' : (!item.lastSeenMs ? 'ยังไม่เคยออนไลน์' : (mins < 60 ? `ออฟไลน์เมื่อ ${mins} นาทีที่แล้ว` : (mins < 1440 ? `ออฟไลน์เมื่อ ${Math.floor(mins / 60)} ชม. ที่แล้ว` : `ออนไลน์ล่าสุด ${new Date(item.lastSeenMs).toLocaleDateString('th-TH')}`)));
            return `<div class="p-3 rounded-xl border bg-white shadow-sm flex items-center justify-between gap-2 ${item.isOnline ? 'border-emerald-300 border-l-4 border-l-emerald-500' : 'border-slate-200 opacity-75'}"><div class="min-w-0 flex-1 space-y-0.5"><div class="flex items-center gap-1.5 flex-wrap"><span class="font-bold text-slate-800 text-xs truncate">${roleIcon} ${escapeHtmlStr(item.displayName)}</span>${item.isMe ? `<span class="bg-teal-100 text-teal-800 text-[9px] font-bold px-1.5 py-0.5 rounded">คุณ</span>` : ''}</div><div class="text-[10px] text-slate-500 flex items-center gap-2">${item.isOnline ? `<span class="text-teal-700 font-semibold">${escapeHtmlStr(item.currentPage)}</span>` : ''}${item.role === 'tech' ? `<span>• ${item.hasGps ? '📍 เปิด GPS' : '🚫 ปิด GPS'}</span>` : ''}</div><div class="text-[10px] ${item.isOnline ? 'text-emerald-600 font-semibold' : 'text-slate-400'}">🕒 ${timeLabel}</div></div><div class="shrink-0">${statusBadge}</div></div>`;
        }).join('');
    }

    async function handleTechLogin() {
        const u = document.getElementById('techUsername')?.value.trim() || '';
        const p = document.getElementById('techPassword')?.value.trim() || '';
        const btn = document.getElementById('techLoginBtn');
        if (!u || !p) { showToast('⚠️ กรุณากรอกรหัสพนักงานและรหัสผ่าน'); return; }
        if (btn) { btn.disabled = true; btn.textContent = '⏳ กำลังตรวจสอบรหัสผ่านที่เซิร์ฟเวอร์...'; }
        try {
            ensureTechAudioUnlocked();
            authSessionEpoch++;
            isSyncingNow = false;
            const data = await Core.verifyLoginOnServer(u, p);
            if (data?.status === 'ok' && data.authenticated && data.user) {
                lastTechLoginTimestamp = Date.now();
                handleCloudNodeRoutingSignals(data, data.user.group || '');
                if (document.getElementById('techUsername')) document.getElementById('techUsername').value = '';
                if (document.getElementById('techPassword')) document.getElementById('techPassword').value = '';
                cachedCloudJobs = [];
                hasLoadedCloudBaseline = false;
                techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
                lastRenderedCardsSignature = '';
                lastRepairJobsSignature = '';
                lastAutoFittedCoordsSig = '';
                knownPendingJobKeys.clear();
                hasInitializedPendingBaseline = false;
                checkTechAuth();
                await syncJobsFromCloud(false);
                initTechGpsTracker();
                renderJobCards(true);
                setTimeout(upgradeRepairJobsShortLinks, 800);
                showToast(`🔓 ยินดีต้อนรับคุณ ${formatTechDisplayName(data.user.username)}`);
            } else {
                showToast(data?.message || '❌ รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง');
            }
        } catch (err) {
            showToast('⚠️ ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ตรวจสอบรหัสผ่านได้');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'เข้าสู่ระบบ'; }
        }
    }

    function handleTechLogout() {
        authSessionEpoch++;
        if (busyRetryTimerId) { clearTimeout(busyRetryTimerId); busyRetryTimerId = null; }
        if (typeof window.toggleScadaSimMode === 'function' && Core.simSandbox?.active) window.toggleScadaSimMode(false, true);
        if (isRepairMapFullscreen && typeof toggleRepairJobsMapFullscreen === 'function') toggleRepairJobsMapFullscreen();
        if (typeof window.__stopScadaMapRoute === 'function') { try { window.__stopScadaMapRoute(true); } catch (e) {} }

        // เก็บข้อมูลยืนยันตัวตนก่อนล้าง localStorage เพื่อให้ Beacon ออฟไลน์ผ่านการตรวจสิทธิ์ของ Code.gs
        const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        const wasToken = (localStorage.getItem('elec_app_session_token') || '').trim();
        const curGrp = normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const wasRole = localStorage.getItem('elec_app_current_role') || 'user';
        const wasViewer = isViewerRole();
        const activeLogoutEndpoint = resolveTechApiUrlForBranch(curGrp);

        stopActiveVoiceSession();
        stopRealtimeGpsWatch();
        releaseScreenWakeLockIfIdle(true);
        if (techGpsIntervalId) { clearInterval(techGpsIntervalId); techGpsIntervalId = null; }

        ['elec_app_logged_in', 'elec_app_current_user', 'elec_app_current_group', 'elec_app_current_role', 'elec_app_session_token', 'elec_app_last_active'].forEach(k => localStorage.removeItem(k));
        lastKnownTechCoords = null;
        cachedCloudJobs = [];
        hasLoadedCloudBaseline = false;
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        knownPendingJobKeys.clear();
        hasInitializedPendingBaseline = false;
        lastRenderedCardsSignature = '';
        lastRepairJobsSignature = '';
        lastAutoFittedCoordsSig = '';

        const logoutOnlyLocs = {};
        if (curUser) {
            const locMap = getTechLocationsMap(), nowIso = new Date().toISOString();
            Object.keys(locMap).forEach(k => {
                if (!isSysRegistryLoc(k, locMap[k]) && (isSameTechPerson(k, curUser) || isSameTechPerson(locMap[k]?.username, curUser))) {
                    const offEntry = { ...locMap[k], isOnline: false, gpsDisabled: true, lat: null, lon: null, lastSeenAt: nowIso, updatedAt: nowIso };
                    locMap[k] = offEntry;
                    logoutOnlyLocs[k] = offEntry;
                }
            });
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
        }

        if (typeof updateMyTechMarkerOnRepairMap === 'function') updateMyTechMarkerOnRepairMap();
        checkTechAuth();
        showToast('🔒 ออกจากระบบเรียบร้อยแล้ว');

        if (curUser && wasToken && Object.keys(logoutOnlyLocs).length > 0 && navigator.onLine && !wasViewer && activeLogoutEndpoint) {
            const nowIso = new Date().toISOString();
            const sep = activeLogoutEndpoint.includes('?') ? '&' : '?';
            const targetUrl = `${activeLogoutEndpoint}${sep}group=${encodeURIComponent(curGrp)}&role=${encodeURIComponent(wasRole)}&authUser=${encodeURIComponent(curUser)}&authToken=${encodeURIComponent(wasToken)}`;
            Core.unlockCloudWrite(15000);
            fetch(targetUrl, {
                method: 'POST',
                keepalive: true,
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'patchDelta',
                    group: curGrp,
                    authUser: curUser,
                    authToken: wasToken,
                    ramOnly: true,
                    upsertedJobs: [],
                    removedJobKeys: [],
                    techLocDelta: {
                        id: 'TECH_LOC_REGISTRY',
                        jobType: 'tech_loc',
                        dateTimeSaved: 'TECH_LOC_REGISTRY',
                        techLocations: logoutOnlyLocs,
                        closedJobsMap: {},
                        deletedJobsMap: {},
                        _keepBackups: true,
                        _keepPins: true,
                        _keepDelPins: true,
                        _keepAuditLogs: true,
                        updatedAt: nowIso
                    }
                })
            }).catch(() => {});
        }
    }

    // ========================================================================
    // 2. ระบบเสียงแจ้งเตือนแบบ Shared AudioContext (กันเตือนหลอกจังหวะล็อกอิน & เตือนข้ามหมวด)
    // ========================================================================
    function ensureTechAudioUnlocked() {
        if (Core.isEmbeddedIframe) return null;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!sharedTechAudioCtx || sharedTechAudioCtx.state === 'closed') sharedTechAudioCtx = new AudioCtx();
            if (sharedTechAudioCtx.state === 'suspended') sharedTechAudioCtx.resume().catch(() => {});
            if (sharedTechAudioCtx.state === 'running') ['pointerdown', 'touchstart', 'keydown', 'click'].forEach(ev => window.removeEventListener(ev, ensureTechAudioUnlocked));
            return sharedTechAudioCtx;
        } catch (e) { return null; }
    }
    if (!Core.isEmbeddedIframe) ['pointerdown', 'touchstart', 'keydown', 'click'].forEach(ev => window.addEventListener(ev, ensureTechAudioUnlocked, { passive: true }));

    function updateSoundToggleButtonUI() {
        const btn = document.getElementById('soundAlertToggleBtn');
        if (!btn) return;
        btn.textContent = isSoundAlertEnabled ? '🔔 เสียง: เปิด' : '🔕 เสียง: ปิด';
        btn.className = isSoundAlertEnabled ? 'bg-white/20 hover:bg-white/30 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm' : 'bg-slate-800/50 hover:bg-slate-800/70 text-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm';
    }

    function toggleSoundAlert() {
        ensureTechAudioUnlocked();
        isSoundAlertEnabled = !isSoundAlertEnabled;
        localStorage.setItem('elec_tech_sound_enabled', isSoundAlertEnabled ? 'true' : 'false');
        updateSoundToggleButtonUI();
        if (isSoundAlertEnabled) { playNewJobAlertSound(false); showToast('🔔 เปิดเสียงแจ้งเตือนใบงานใหม่แล้ว'); }
        else showToast('🔕 ปิดเสียงแจ้งเตือนใบงานใหม่แล้ว');
    }

    function playNewJobAlertSound(isCritical = false) {
        if (!isSoundAlertEnabled || Core.isEmbeddedIframe) return;
        try {
            if (navigator.vibrate) navigator.vibrate(isCritical ? [300, 120, 300, 120, 400] : [200, 100, 200]);
            const ctx = ensureTechAudioUnlocked();
            if (!ctx) return;
            const baseT = ctx.currentTime + 0.02;
            const playTone = (freq, startSec, durSec) => {
                const osc = ctx.createOscillator(), gain = ctx.createGain();
                osc.type = isCritical ? 'sawtooth' : 'sine';
                osc.frequency.setValueAtTime(freq, baseT + startSec);
                gain.gain.setValueAtTime(0.18, baseT + startSec);
                gain.gain.exponentialRampToValueAtTime(0.001, baseT + startSec + durSec);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
                osc.start(baseT + startSec); osc.stop(baseT + startSec + durSec);
            };
            if (isCritical) { playTone(880, 0, 0.18); playTone(1174, 0.20, 0.18); playTone(880, 0.40, 0.18); playTone(1318, 0.60, 0.35); }
            else { playTone(659.25, 0, 0.16); playTone(880, 0.18, 0.30); }
        } catch (e) {}
    }

    function checkNewIncomingPendingJobs() {
        if (localStorage.getItem('elec_app_logged_in') !== 'true') return;
        if (!hasInitializedPendingBaseline && !hasLoadedCloudBaseline && navigator.onLine) return;

        const delReg = getDeletedJobsRegistry(), closedReg = readClosedReg();
        const outages = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]');
        const faults = JSON.parse(localStorage.getItem('fault_reports_all') || '[]');
        const currentKeys = new Set();
        let foundNewOutage = false, foundNewFault = false, foundCritical = false;

        outages.forEach(item => {
            const jk = item?.dateTimeSaved;
            if (!jk || delReg[jk] || !isJobVisibleInCurrentTechView(item)) return;
            const rep = getEffectiveJobReport(item, jk, closedReg);
            if (rep && String(rep.status || '').includes('เสร็จสิ้น')) return;
            const k = 'O_' + jk; currentKeys.add(k);
            if (hasInitializedPendingBaseline && !knownPendingJobKeys.has(k)) {
                foundNewOutage = true;
                if (item.priorityLevel === 'critical') foundCritical = true;
            }
        });
        faults.forEach(item => {
            const jk = item?.timestamp;
            if (!jk || delReg[jk] || !isJobVisibleInCurrentTechView(item)) return;
            const rep = getEffectiveJobReport(item, jk, closedReg);
            if (rep && String(rep.status || '').includes('เสร็จสิ้น')) return;
            const k = 'F_' + jk; currentKeys.add(k);
            if (hasInitializedPendingBaseline && !knownPendingJobKeys.has(k)) {
                foundNewFault = true;
                foundCritical = true;
            }
        });

        knownPendingJobKeys = currentKeys;
        if (!hasInitializedPendingBaseline) { hasInitializedPendingBaseline = true; return; }
        if (foundNewOutage || foundNewFault) {
            playNewJobAlertSound(foundCritical);
            const curViewType = document.getElementById('filterJobType')?.value || 'outage';
            if (foundNewFault && curViewType !== 'fault') {
                showToast('🚨 มีใบงานสายส่ง/สถานี (Fault) เข้าใหม่! แตะแถบแจ้งเตือนบนสุดเพื่อดู');
            } else if (foundNewOutage && curViewType !== 'outage') {
                showToast('🔔 มีใบงานไฟดับทั่วไปเข้าใหม่! แตะแถบแจ้งเตือนบนสุดเพื่อดู');
            } else {
                showToast(foundCritical ? '🚨 มีใบงานด่วน/วิกฤต เข้ามาใหม่!' : '🔔 มีใบงานแจ้งซ่อมเข้ามาใหม่!');
            }
        }
    }

    // ========================================================================
    // 3. ระบบติดตามพิกัด GPS, คืนสิทธิ์พักหน้าจอ (WakeLock) & แนะนำช่างใกล้สุด
    // ========================================================================
    function updateGpsToggleButtonUI() {
        const btn = document.getElementById('gpsToggleBtn');
        if (!btn) return;
        btn.textContent = isGpsTrackingEnabled ? '📍 GPS: เปิด' : '🚫 GPS: ปิด';
        btn.className = isGpsTrackingEnabled ? 'bg-white/20 hover:bg-white/30 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm' : 'bg-slate-800/50 hover:bg-slate-800/70 text-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm';
    }

    function clearMyGpsFromLocationsMap() { Core.updateUserOnlineHeartbeat('📱 หน้าช่าง', null, false); }

    function hasAnyActiveMyNavigation() {
        return activeNavWatchId !== null || (typeof getActiveEquipmentNavItems === 'function' && getActiveEquipmentNavItems().some(it => canUserControlNavigation(it.techName)));
    }

    async function requestScreenWakeLock() {
        try {
            if ('wakeLock' in navigator && !screenWakeLock && !document.hidden) {
                screenWakeLock = await navigator.wakeLock.request('screen');
                screenWakeLock.addEventListener('release', () => { screenWakeLock = null; });
            }
        } catch (e) {}
    }

    function releaseScreenWakeLockIfIdle(force = false) {
        if (!screenWakeLock) return;
        if (force || !hasAnyActiveMyNavigation()) {
            const lock = screenWakeLock;
            screenWakeLock = null;
            try { lock.release().catch(() => {}); } catch (e) {}
        }
    }

    async function toggleGpsTracking() {
        isGpsTrackingEnabled = !isGpsTrackingEnabled;
        localStorage.setItem('elec_tech_gps_enabled', isGpsTrackingEnabled ? 'true' : 'false');
        updateGpsToggleButtonUI();
        if (isGpsTrackingEnabled) {
            showToast('📍 เปิดการแชร์พิกัด GPS แล้ว กำลังค้นหาตำแหน่ง...');
            initTechGpsTracker(true);
        } else {
            stopRealtimeGpsWatch();
            releaseScreenWakeLockIfIdle(true);
            if (techGpsIntervalId) { clearInterval(techGpsIntervalId); techGpsIntervalId = null; }
            lastKnownTechCoords = null;
            clearMyGpsFromLocationsMap();
            if (typeof updateMyTechMarkerOnRepairMap === 'function') updateMyTechMarkerOnRepairMap();
            if (typeof window.__onTechGpsUpdated === 'function') window.__onTechGpsUpdated();
            renderJobCards();
            showToast('🚫 ปิดการแชร์พิกัด GPS และล้างตำแหน่งค้างเรียบร้อยแล้ว');
            localStorage.setItem('elec_tech_has_pending_push', 'true');
            Core.unlockCloudWrite(15000);
            await pushAllJobsToCloud(true);
        }
    }

    function recordCurrentTechGpsLocation(lat, lon) {
        const role = localStorage.getItem('elec_app_current_role') || 'user';
        if (!isGpsTrackingEnabled || Core.isEmbeddedIframe || role === 'viewer') return;
        let la = parseFloat(lat), lo = parseFloat(lon);
        if (isNaN(la) || isNaN(lo)) return;
        if (la >= 95 && la <= 108 && lo >= 4 && lo <= 23) { const tmp = la; la = lo; lo = tmp; }
        if (la < 4 || la > 23 || lo < 95 || lo > 108) return;
        lastKnownTechCoords = { lat: la, lon: lo };
        if (role !== 'admin') Core.updateUserOnlineHeartbeat('📱 หน้าช่าง', lastKnownTechCoords, true);
        if (typeof updateMyTechMarkerOnRepairMap === 'function') updateMyTechMarkerOnRepairMap();
        if (typeof window.__onTechGpsUpdated === 'function') window.__onTechGpsUpdated();
    }

    function initTechGpsTracker(showFeedback = false) {
        updateGpsToggleButtonUI();
        if (!isGpsTrackingEnabled || Core.isEmbeddedIframe || isViewerRole()) {
            clearMyGpsFromLocationsMap(); renderJobCards(); return;
        }
        if (!navigator.geolocation) { if (showFeedback) showToast('⚠️ เบราว์เซอร์ของคุณไม่รองรับ GPS'); return; }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                recordCurrentTechGpsLocation(pos.coords.latitude, pos.coords.longitude);
                resumeMyActiveJobNavWatchIfNeeded();
                renderJobCards();
                pushAllJobsToCloud(false);
                if (showFeedback) showToast('🟢 จับพิกัด GPS ปัจจุบันสำเร็จ!');
            },
            () => { if (showFeedback) showToast('⚠️ ไม่สามารถดึงพิกัดได้ กรุณาเปิด Location ในเครื่อง'); },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
        );
        if (techGpsIntervalId) clearInterval(techGpsIntervalId);
        techGpsIntervalId = setInterval(() => {
            if (!isGpsTrackingEnabled || localStorage.getItem('elec_app_logged_in') !== 'true') return;
            navigator.geolocation.getCurrentPosition((pos) => recordCurrentTechGpsLocation(pos.coords.latitude, pos.coords.longitude), () => {}, { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 });
        }, 30000);
        resumeMyActiveJobNavWatchIfNeeded();
    }

    function captureCurrentTechGpsForModal() {
        cancelVoiceAutoSubmit();
        const gpsInput = document.getElementById('techGpsInput');
        if (!navigator.geolocation) { showToast('⚠️ เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS'); return; }
        showToast('⏳ กำลังดึงพิกัด GPS ปัจจุบัน...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude.toFixed(6), lon = pos.coords.longitude.toFixed(6);
                if (isGpsTrackingEnabled) recordCurrentTechGpsLocation(lat, lon);
                if (gpsInput) gpsInput.value = `https://www.google.com/maps?q=${lat},${lon}`;
                showToast(`📍 ดึงพิกัดหน้างานสำเร็จ (${lat}, ${lon})`);
            },
            () => {
                if (lastKnownTechCoords && gpsInput) {
                    const lat = lastKnownTechCoords.lat.toFixed(6), lon = lastKnownTechCoords.lon.toFixed(6);
                    gpsInput.value = `https://www.google.com/maps?q=${lat},${lon}`;
                    showToast(`📍 ใช้พิกัดล่าสุดของเครื่อง (${lat}, ${lon})`);
                } else showToast('❌ ไม่สามารถดึงพิกัดได้ กรุณาเปิด Location ในมือถือ');
            },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
        );
    }

    function extractCoordsFromJob(item, jobKeyOpt) {
        if (!item) return null;
        const jk = jobKeyOpt || item.dateTimeSaved || item.timestamp || '';
        if (jk) {
            try {
                const jobShortCache = JSON.parse(localStorage.getItem(SHORT_URL_COORD_CACHE_KEY) || '{}');
                if (jobShortCache[jk]?.lat && jobShortCache[jk]?.lon) {
                    return { lat: parseFloat(jobShortCache[jk].lat), lon: parseFloat(jobShortCache[jk].lon), isApproxTambon: false };
                }
            } catch (e) {}
        }
        const textBlob = `${item.techReport?.fieldGps || ''} ${item.gps || ''} ${item.location || ''} ${item.address || ''} ${item.area || ''} ${item.weather || ''}`.trim();
        if (!textBlob) return null;

        const direct = deepParseCoords(textBlob, false);
        if (direct) return { lat: parseFloat(direct.lat), lon: parseFloat(direct.lon), isApproxTambon: false };

        const mLbl = textBlob.match(/(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{3,})[\s,;\/|]*(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{3,})/i);
        if (mLbl) {
            let la = parseFloat(mLbl[1]), lo = parseFloat(mLbl[2]);
            if (la >= 95 && la <= 108 && lo >= 4 && lo <= 23) { const t = la; la = lo; lo = t; }
            return { lat: la, lon: lo, isApproxTambon: false };
        }

        const shortMatch = textBlob.match(/(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/[A-Za-z0-9_-]+/i);
        if (shortMatch) {
            try {
                const cleanShort = (/^https?:\/\//i.test(shortMatch[0]) ? shortMatch[0] : 'https://' + shortMatch[0]).split('?')[0];
                const masterCache = JSON.parse(localStorage.getItem(SHORTLINK_MASTER_CACHE_KEY) || '{}');
                if (masterCache[cleanShort]?.lat && masterCache[cleanShort]?.lon) {
                    return { lat: parseFloat(masterCache[cleanShort].lat), lon: parseFloat(masterCache[cleanShort].lon), isApproxTambon: false };
                }
            } catch (e) {}
        }
        for (const [tbName, tbCoord] of Object.entries(EXTENDED_AREA_COORDS)) {
            if (textBlob.includes(tbName)) return { lat: tbCoord.lat, lon: tbCoord.lon, isApproxTambon: true };
        }
        return null;
    }

    function findNearestTechForJob(item) {
        const destCoord = extractCoordsFromJob(item);
        if (!destCoord) return null;
        const jobGroup = normTechGrp(getJobGroupName(item)), locMap = { ...getTechLocationsMap() }, accounts = getParsedUserAccounts();
        const curUser = normalizeUsernameFormat(localStorage.getItem('elec_app_current_user') || ''), curRole = localStorage.getItem('elec_app_current_role') || 'user', nowMs = Date.now();

        if (isGpsTrackingEnabled && lastKnownTechCoords && curUser && curRole !== 'admin' && curRole !== 'viewer' && !Core.isEmbeddedIframe) {
            Object.keys(locMap).forEach(k => {
                if (!isSysRegistryLoc(k, locMap[k]) && (isSameTechPerson(k, curUser) || isSameTechPerson(locMap[k]?.username, curUser))) delete locMap[k];
            });
            locMap[curUser] = { username: curUser, role: curRole, group: normTechGrp(getCurrentUserGroup()), lat: lastKnownTechCoords.lat, lon: lastKnownTechCoords.lon, gpsDisabled: false, isOnline: true, lastSeenAt: new Date().toISOString() };
        }

        const candidates = [];
        Object.entries(locMap).forEach(([k, loc]) => {
            if (isSysRegistryLoc(k, loc) || !loc || loc.isOnline === false || loc.gpsDisabled || isNaN(parseFloat(loc.lat)) || isNaN(parseFloat(loc.lon)) || !loc.username) return;
            if (!isGpsTrackingEnabled && curUser && isSameTechPerson(loc.username, curUser)) return;
            const seenMs = parseTechDateTimeMs(loc.lastSeenAt || loc.updatedAt);
            if (seenMs <= 0 || (nowMs - seenMs) > 180000) return;
            const accMatch = accounts.find(a => isUsernameMatchingAccount(loc.username, a.username));
            const effRole = accMatch ? accMatch.role : (loc.role || 'tech');
            if (effRole === 'viewer' || effRole === 'admin') return;
            const effGroup = normTechGrp(getUserGroupName(loc.username) || loc.group || '');
            if (jobGroup && effGroup && jobGroup !== effGroup) return;
            const roadKm = Math.max(0.2, calcHaversineKm(parseFloat(loc.lat), parseFloat(loc.lon), destCoord.lat, destCoord.lon) * 1.35);
            candidates.push({ username: accMatch ? accMatch.username : loc.username, roadKm, estMin: Math.max(1, Math.round((roadKm / 45) * 60)), isTechRole: effRole === 'tech' });
        });

        const techOnly = candidates.filter(c => c.isTechRole), pool = techOnly.length > 0 ? techOnly : candidates;
        if (pool.length === 0) return null;
        pool.sort((a, b) => a.roadKm - b.roadKm);
        const best = pool[0];
        return { techName: best.username, distanceKm: best.roadKm.toFixed(1), durationMin: best.estMin, hasGps: true, isMe: Boolean(curUser && isSameTechPerson(best.username, curUser)) };
    }

    function calculateInstantRouteFallback(startCoord, destCoord) {
        const straightKm = calcHaversineKm(startCoord.lat, startCoord.lon, destCoord.lat, destCoord.lon);
        if (straightKm <= 0.12) return { distanceKm: '0.0', durationMin: 0, isArrived: true };
        const roadKm = Math.max(0.3, straightKm * 1.35);
        return { distanceKm: roadKm.toFixed(1), durationMin: Math.max(2, Math.round((roadKm / 45) * 60)), isArrived: false };
    }

    async function calculateDrivingRoute(startCoord, destCoord) {
        const straightKm = calcHaversineKm(startCoord.lat, startCoord.lon, destCoord.lat, destCoord.lon);
        if (straightKm <= 0.12) return { distanceKm: '0.0', durationMin: 0, isArrived: true };
        try {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 1800);
            const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${startCoord.lon},${startCoord.lat};${destCoord.lon},${destCoord.lat}?overview=false`, { signal: ctrl.signal });
            clearTimeout(timer);
            if (res.ok) {
                const route = (await res.json())?.routes?.[0];
                if (route) return { distanceKm: Math.max(0.1, route.distance / 1000).toFixed(1), durationMin: Math.max(1, Math.round((route.duration / 60) * 1.15)), isArrived: false };
            }
        } catch (e) {}
        return calculateInstantRouteFallback(startCoord, destCoord);
    }
    // ===== จบพาทที่ 1 / 3 ของไฟล์ tech-jobs.js (v6.9) =====
        // ===== เริ่มพาทที่ 2 / 3 ของไฟล์ tech-jobs.js (v6.9 — วางต่อจากพาทที่ 1) =====
    const dirtyTechLocKeys = new Set();

    function buildAuthedTechRequestUrl(branchOpt = '', includeCacheBust = false) {
        const rawUrl = resolveTechApiUrlForBranch(branchOpt);
        if (!rawUrl) return '';
        const { authUser, authToken } = getStoredTechAuthPair();
        const role = localStorage.getItem('elec_app_current_role') || 'user';
        const grp = isCurrentUserAdmin()
            ? normTechGrp(branchOpt || localStorage.getItem('elec_app_current_group') || '')
            : (normTechGrp(branchOpt || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง');
        try {
            const u = new URL(rawUrl, window.location.origin);
            if (grp) u.searchParams.set('group', grp);
            else u.searchParams.delete('group');
            if (role) u.searchParams.set('role', role);
            if (authUser) u.searchParams.set('authUser', authUser);
            if (authToken) u.searchParams.set('authToken', authToken);
            if (includeCacheBust) u.searchParams.set('t', String(Date.now()));
            return u.toString();
        } catch (e) {
            const sep = rawUrl.includes('?') ? '&' : '?';
            return `${rawUrl}${sep}group=${encodeURIComponent(grp)}${includeCacheBust ? '&t=' + Date.now() : ''}`;
        }
    }

    function stopRealtimeGpsWatch(onlyIfJobKey = null) {
        if (onlyIfJobKey && activeNavJobKey && activeNavJobKey !== onlyIfJobKey) return;
        if (activeNavWatchId !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(activeNavWatchId);
            activeNavWatchId = null;
        }
        activeNavJobKey = null;
        releaseScreenWakeLockIfIdle();
    }

    function verifyActiveJobNavWatchStillValid() {
        if (!activeNavJobKey) return;
        if (localStorage.getItem('elec_app_logged_in') !== 'true' || !isGpsTrackingEnabled) {
            stopRealtimeGpsWatch();
            return;
        }
        const delReg = getDeletedJobsRegistry();
        if (delReg[activeNavJobKey]) { stopRealtimeGpsWatch(); return; }
        const storageKey = activeNavJobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
        const item = JSON.parse(localStorage.getItem(storageKey) || '[]').find(i => (activeNavJobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === activeNavJobKey);
        if (!item) { stopRealtimeGpsWatch(); return; }
        const rep = getEffectiveJobReport(item, activeNavJobKey, readClosedReg());
        const cancelIso = getCancelledJobNavMap()[activeNavJobKey] || item.navCancelledAt || '';
        const navRefTs = item.techNav?.updatedAt || item.techNav?.departTimestamp || 0;
        if (!item.techNav || (rep && String(rep.status || '').includes('เสร็จสิ้น')) || (cancelIso && isTsAtLeast(cancelIso, navRefTs))) {
            stopRealtimeGpsWatch();
        }
    }

    function resumeMyActiveJobNavWatchIfNeeded() {
        if (!isGpsTrackingEnabled || Core.isEmbeddedIframe || isViewerRole() || localStorage.getItem('elec_app_logged_in') !== 'true') return;
        if (typeof getActiveEquipmentNavItems === 'function' && getActiveEquipmentNavItems().some(it => canUserControlNavigation(it.techName))) {
            requestScreenWakeLock();
        }
        verifyActiveJobNavWatchStillValid();
        if (activeNavWatchId !== null) return;
        const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        if (!curUser) return;
        const delReg = getDeletedJobsRegistry(), closedReg = readClosedReg(), now = Date.now();
        for (const [sk, jType] of [['elecReportsComplete_all', 'outage'], ['fault_reports_all', 'fault']]) {
            const list = JSON.parse(localStorage.getItem(sk) || '[]');
            for (const item of list) {
                const jk = jType === 'fault' ? item?.timestamp : item?.dateTimeSaved;
                if (!jk || delReg[jk] || !canCurrentUserSeeJob(item)) continue;
                const rep = getEffectiveJobReport(item, jk, closedReg);
                if (rep && String(rep.status || '').includes('เสร็จสิ้น')) continue;
                if (item.techNav && !item.techNav.isArrived && isSameTechPerson(curUser, item.techNav.techName)) {
                    const depMs = Number(item.techNav.departTimestamp || 0);
                    if (depMs > 0 && (now - depMs > MAX_EQUIP_NAV_AGE_MS)) continue;
                    const dest = extractCoordsFromJob(item, jk);
                    if (dest) { startRealtimeGpsWatch(jk, jType, dest); return; }
                }
            }
        }
    }

    // ========================================================================
    // 4. ระบบนำทางใบงานซ่อมเรียลไทม์ (กัน Clock Skew + Race Condition + ซิงค์ครบ)
    // ========================================================================
    function readClosedReg() {
        if (typeof getClosedReportsRegistry === 'function') return getClosedReportsRegistry();
        if (typeof getClosedJobsRegistry === 'function') return getClosedJobsRegistry();
        try { return JSON.parse(localStorage.getItem('elec_closed_jobs_registry') || '{}'); } catch (e) { return {}; }
    }
    function writeClosedReg(mapObj) {
        if (typeof saveClosedReportsRegistry === 'function') return saveClosedReportsRegistry(mapObj);
        if (typeof syncClosedRegistryObject === 'function') return syncClosedRegistryObject(mapObj);
        localStorage.setItem('elec_closed_jobs_registry', JSON.stringify(mapObj || {}));
    }
    function getCancelledJobNavMap() {
        try { return pruneNavCancelMap(JSON.parse(localStorage.getItem(CANCELLED_JOB_NAV_KEY) || '{}'), true); } catch (e) { return {}; }
    }
    function saveCancelledJobNavMap(m) {
        localStorage.setItem(CANCELLED_JOB_NAV_KEY, JSON.stringify(pruneNavCancelMap(m, true)));
    }

    function clearSyncedFlagsInLocalJobs(pushedSyncMeta) {
        if (!pushedSyncMeta || pushedSyncMeta.size === 0) return;
        ['elecReportsComplete_all', 'fault_reports_all'].forEach(sk => {
            const isF = (sk === 'fault_reports_all'), list = JSON.parse(localStorage.getItem(sk) || '[]');
            let dirty = false;
            list.forEach(it => {
                if (!it) return;
                const snap = pushedSyncMeta.get((isF ? 'F_' : 'O_') + (isF ? it.timestamp : it.dateTimeSaved));
                if (!snap) return;
                if (it.pendingInitialUpload) { delete it.pendingInitialUpload; dirty = true; }
                if (it.techReport?.needsMainSync && (it.techReport.updatedAt || '') === snap.repUpd) { delete it.techReport.needsMainSync; dirty = true; }
                if (it.techNav?.needsMainSync && (it.techNav.updatedAt || '') === snap.navUpd) { delete it.techNav.needsMainSync; dirty = true; }
            });
            if (dirty) localStorage.setItem(sk, JSON.stringify(list));
        });
    }

    function startRealtimeGpsWatch(key, jobType, destCoord) {
        stopRealtimeGpsWatch();
        if (!isGpsTrackingEnabled || !navigator.geolocation || !destCoord) return;
        activeNavJobKey = key; activeNavJobType = jobType;
        requestScreenWakeLock();

        activeNavWatchId = navigator.geolocation.watchPosition(
            async (pos) => {
                if (!isGpsTrackingEnabled || activeNavJobKey !== key) { stopRealtimeGpsWatch(key); return; }
                recordCurrentTechGpsLocation(pos.coords.latitude, pos.coords.longitude);
                const nowMs = Date.now();
                if (!lastKnownTechCoords || nowMs - lastNavCloudPushTime < 8000) return;
                lastNavCloudPushTime = nowMs;

                const routeInfo = await calculateDrivingRoute(lastKnownTechCoords, destCoord);
                if (!isGpsTrackingEnabled || activeNavJobKey !== key) return;

                const storageKey = jobType === 'outage' ? 'elecReportsComplete_all' : 'fault_reports_all';
                const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
                const idx = list.findIndex(i => (jobType === 'outage' ? i.dateTimeSaved : i.timestamp) === key);
                if (idx === -1) { stopRealtimeGpsWatch(key); return; }

                const item = list[idx], closedReg = readClosedReg(), cancelMap = getCancelledJobNavMap();
                const rep = getEffectiveJobReport(item, key, closedReg);
                const cancelIso = cancelMap[key] || item.navCancelledAt || '';
                const curNavRef = item.techNav?.updatedAt || item.techNav?.departTimestamp || 0;
                if (!item.techNav || (rep && String(rep.status || '').includes('เสร็จสิ้น')) || (cancelIso && isTsAtLeast(cancelIso, curNavRef))) {
                    stopRealtimeGpsWatch(key);
                    return;
                }

                const prevNav = item.techNav, prevNavMs = parseTechDateTimeMs(prevNav.updatedAt);
                const finishNowMs = Math.max(Date.now(), prevNavMs + 500);
                const etaMs = finishNowMs + (routeInfo.durationMin * 60000), etaDate = new Date(etaMs);
                const etaTimeStr = `${String(etaDate.getHours()).padStart(2, '0')}.${String(etaDate.getMinutes()).padStart(2, '0')} น.`;

                item.techNav = {
                    ...prevNav, durationMin: routeInfo.durationMin, distanceKm: routeInfo.distanceKm,
                    initialDistanceKm: prevNav.initialDistanceKm || routeInfo.distanceKm, departTimestamp: prevNav.departTimestamp || finishNowMs,
                    etaTimestamp: etaMs, etaTime: routeInfo.isArrived ? 'ถึงจุดเกิดเหตุแล้ว' : etaTimeStr, isArrived: routeInfo.isArrived,
                    techLat: lastKnownTechCoords.lat, techLon: lastKnownTechCoords.lon,
                    statusText: routeInfo.isArrived ? '📍 ถึงจุดเกิดเหตุแล้ว (กำลังตรวจสอบ)' : `อีกประมาณ ${routeInfo.durationMin} นาทีถึง (ถึง ~${etaTimeStr})`,
                    updatedAt: new Date(finishNowMs).toISOString(), needsMainSync: true
                };
                localStorage.setItem(storageKey, JSON.stringify(list));
                markJobDirtyForPush(key);
                updateLiveNavDomElements();
                Core.unlockCloudWrite(25000);
                if (routeInfo.isArrived) { showToast('📍 คุณเดินทางถึงจุดเกิดเหตุแล้ว!'); stopRealtimeGpsWatch(key); }
                await pushAllJobsToCloud(true);
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
        );
    }

    async function handleStartNavigation(key, jobType, gpsLink) {
        const cleanLink = normalizeCoordPairToMapsUrl(gpsLink);
        if (isViewerRole()) {
            if (cleanLink && /^https?:\/\//i.test(cleanLink)) { window.open(cleanLink, '_blank'); showToast('🗺️ เปิดแผนที่ Google Maps (โหมดผู้สำรวจ)'); }
            else showToast(VIEWER_LOCK_MSG);
            return;
        }
        if (isRepairMapFullscreen && typeof toggleRepairJobsMapFullscreen === 'function') toggleRepairJobsMapFullscreen();
        Core.unlockCloudWrite(25000);
        recentlyCancelledNavKeys.delete(key);

        const cancelJobMap = getCancelledJobNavMap();
        const prevCancelIso = cancelJobMap[key] || '';
        if (cancelJobMap[key]) { delete cancelJobMap[key]; saveCancelledJobNavMap(cancelJobMap); }
        const locMap = getTechLocationsMap();
        if (locMap[Core.REGISTRY_LOC_KEY]?.jobCancelMap?.[key]) {
            delete locMap[Core.REGISTRY_LOC_KEY].jobCancelMap[key];
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
        }

        const storageKey = jobType === 'outage' ? 'elecReportsComplete_all' : 'fault_reports_all';
        const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const idx = list.findIndex(i => (jobType === 'outage' ? i.dateTimeSaved : i.timestamp) === key);
        if (idx === -1) { if (cleanLink && /^https?:\/\//i.test(cleanLink)) window.open(cleanLink, '_blank'); return; }

        const item = list[idx];
        const maxPrevRefMs = Math.max(
            parseTechDateTimeMs(prevCancelIso),
            parseTechDateTimeMs(item.navCancelledAt),
            parseTechDateTimeMs(item.techNav?.updatedAt),
            parseTechDateTimeMs(item.techReport?.updatedAt),
            parseTechDateTimeMs(item.reopenedAt)
        );
        cachedCloudJobs.forEach(cj => { if ((cj.jobType === 'fault' ? cj.timestamp : cj.dateTimeSaved) === key) delete cj.navCancelledAt; });

        const loggedInUser = normalizeUsernameFormat(localStorage.getItem('elec_app_current_user') || '') || 'ช่างหน้างาน';
        const myGroup = normTechGrp(getCurrentUserGroup()), now = new Date();
        const safeStartMs = Math.max(now.getTime(), maxPrevRefMs > 0 ? maxPrevRefMs + 2000 : 0);
        const departTimeStr = formatBkkTimeThai(now.getTime());
        const destCoord = extractCoordsFromJob(item, key);
        const hasRealTechGps = Boolean(isGpsTrackingEnabled && lastKnownTechCoords);
        let route = (hasRealTechGps && destCoord)
            ? calculateInstantRouteFallback(lastKnownTechCoords, destCoord)
            : { distanceKm: '5.0', durationMin: 15, isArrived: false };
        if (route.isArrived && (!hasRealTechGps || destCoord?.isApproxTambon)) {
            route = { distanceKm: '1.5', durationMin: 5, isArrived: false };
        }
        const etaMs = safeStartMs + (route.durationMin * 60000);
        const etaTimeStr = formatBkkTimeThai(etaMs);

        item.techNav = {
            durationMin: route.durationMin, initialDurationMin: route.durationMin, distanceKm: route.distanceKm, initialDistanceKm: route.distanceKm,
            departTime: departTimeStr, departTimestamp: safeStartMs, etaTime: etaTimeStr, etaTimestamp: etaMs,
            isArrived: route.isArrived, techName: loggedInUser,
            statusText: route.isArrived ? '📍 ถึงจุดเกิดเหตุแล้ว (กำลังตรวจสอบ)' : `อีกประมาณ ${route.durationMin} นาทีถึง (ถึง ~${etaTimeStr})`,
            updatedAt: new Date(safeStartMs).toISOString(), needsMainSync: true
        };
        delete item.navCancelledAt;
        item.ownerGroup = normTechGrp(getJobGroupName(item) || myGroup || 'กฟส.บึง') || 'กฟส.บึง';

        localStorage.setItem(storageKey, JSON.stringify(list));
        markJobDirtyForPush(key);
        switchStatusTab('traveling');
        const hasValidUrl = Boolean(cleanLink && /^https?:\/\//i.test(cleanLink));
        showToast(hasValidUrl ? '🚗 บันทึกสถานะเดินทางและกำลังเปิด Google Maps...' : '🚗 บันทึกสถานะกำลังเดินทางไปหน้างานแล้ว!');
        if (destCoord && isGpsTrackingEnabled && !route.isArrived) startRealtimeGpsWatch(key, jobType, destCoord);
        if (hasValidUrl) window.open(cleanLink, '_blank');
        await pushAllJobsToCloud(true);
    }

    async function handleCancelNavigation(key, jobType) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        stopRealtimeGpsWatch(key);
        Core.unlockCloudWrite(25000);

        const storageKey = jobType === 'outage' ? 'elecReportsComplete_all' : 'fault_reports_all';
        const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
        const idx = list.findIndex(i => (jobType === 'outage' ? i.dateTimeSaved : i.timestamp) === key);
        if (idx === -1) return;

        const prevNavMs = parseTechDateTimeMs(list[idx]?.techNav?.updatedAt);
        const safeCancelIso = new Date(Math.max(Date.now(), prevNavMs > 0 ? prevNavMs + 2000 : 0)).toISOString();
        recentlyCancelledNavKeys.set(key, { ts: Date.now(), iso: safeCancelIso });

        const cancelMap = getCancelledJobNavMap();
        cancelMap[key] = safeCancelIso;
        saveCancelledJobNavMap(cancelMap);

        delete list[idx].techNav;
        list[idx].navCancelledAt = safeCancelIso;
        localStorage.setItem(storageKey, JSON.stringify(list));
        markJobDirtyForPush(key);
        switchStatusTab('pending');
        showToast("↩️ ยกเลิกการเดินทางแล้ว ย้ายงานกลับไปช่อง 'รอแก้ไข'");
        await pushAllJobsToCloud(true);
    }

    function formatRealtimeNavHtml(nav) {
        if (!nav) return '';
        const nowMs = Date.now(), isGpsFresh = nav.updatedAt && (nowMs - parseTechDateTimeMs(nav.updatedAt) < 45000);
        const liveBadge = isGpsFresh
            ? `<span class="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 text-[9px] font-bold px-1.5 py-0.5 rounded-full"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>GPS สด</span>`
            : `<span class="inline-flex items-center gap-1 bg-blue-100 text-blue-700 text-[9px] font-bold px-1.5 py-0.5 rounded-full">⏱️ เรียลไทม์</span>`;
        const friendlyTech = escapeHtmlStr(formatTechDisplayName(nav.techName || '-'));

        if (nav.isArrived) return `<div class="flex justify-between items-center"><div class="font-bold text-emerald-700">📍 ถึงจุดเกิดเหตุแล้ว (กำลังตรวจสอบหน้างาน)</div>${liveBadge}</div><div class="w-full bg-emerald-200 h-2 rounded-full overflow-hidden my-1"><div class="bg-emerald-600 h-full w-full"></div></div><div class="text-[10px] text-emerald-800">👷 ช่าง: ${friendlyTech} (ออกเดินทาง ${escapeHtmlStr(nav.departTime || '-')})</div>`;
        if (nav.etaTimestamp && nav.departTimestamp) {
            const remainSec = Math.max(0, Math.floor((nav.etaTimestamp - nowMs) / 1000));
            const totalDurSec = Math.max(60, Math.floor((nav.etaTimestamp - nav.departTimestamp) / 1000));
            const elapsedRatio = Math.min(1, Math.max(0.05, 1 - (remainSec / totalDurSec))), progressPct = Math.round(elapsedRatio * 100);
            const initDist = parseFloat(nav.initialDistanceKm || nav.distanceKm || 0), curDist = parseFloat(nav.distanceKm || 0);
            const estRemainDist = isGpsFresh ? curDist.toFixed(1) : Math.max(0.1, initDist * (1 - elapsedRatio * 0.95)).toFixed(1);
            if (remainSec <= 0) return `<div class="flex justify-between items-center"><div class="font-bold text-emerald-700">📍 คาดว่าถึงจุดเกิดเหตุแล้ว (ครบกำหนดเวลา ${escapeHtmlStr(nav.etaTime || '')})</div>${liveBadge}</div><div class="w-full bg-emerald-200 h-2 rounded-full overflow-hidden my-1"><div class="bg-emerald-600 h-full w-full"></div></div><div class="text-[10px] text-blue-800">👷 ช่าง: ${friendlyTech} (ออกเดินทาง ${escapeHtmlStr(nav.departTime || '-')})</div>`;
            return `<div class="flex justify-between items-center gap-1"><div class="font-bold text-blue-700">🚗 กำลังเดินทาง: อีก ${Math.floor(remainSec / 60)} นาที ${String(remainSec % 60).padStart(2, '0')} วินาที (ถึง ~${escapeHtmlStr(nav.etaTime || '-')})</div>${liveBadge}</div><div class="relative w-full bg-blue-200/80 h-2 rounded-full overflow-hidden my-1.5"><div class="bg-gradient-to-r from-blue-500 to-indigo-600 h-full transition-all duration-700" style="width:${progressPct}%"></div></div><div class="flex justify-between items-center text-[10px] text-blue-800"><span>📏 ระยะทางเหลือ: ~${estRemainDist} กม. (${progressPct}%)</span><span>👷 ${friendlyTech} (ออก ${escapeHtmlStr(nav.departTime || '-')})</span></div>`;
        }
        return `<div class="font-bold text-blue-700">🚗 ${escapeHtmlStr(nav.statusText || 'กำลังเดินทาง')}</div><div class="text-[10px] text-blue-800">👷 ช่าง: ${friendlyTech} (ออกเดินทาง ${escapeHtmlStr(nav.departTime || '-')})</div>`;
    }

    function formatJobSlaElapsedInfo(createdMs, nowMs = Date.now()) {
        const startMs = Number(createdMs || 0);
        if (!Number.isFinite(startMs) || startMs <= 0) return null;
        const diffMs = Math.max(0, Number(nowMs || Date.now()) - startMs);
        const totalMins = Math.floor(diffMs / 60000);
        let timeTxt = '';
        if (totalMins < 1) {
            timeTxt = 'เพิ่งรับแจ้ง';
        } else if (totalMins < 60) {
            timeTxt = `${totalMins} นาที`;
        } else if (totalMins < 1440) {
            const hrs = Math.floor(totalMins / 60);
            const rem = totalMins % 60;
            timeTxt = rem > 0 ? `${hrs} ชม. ${rem} นาที` : `${hrs} ชม.`;
        } else {
            const days = Math.floor(totalMins / 1440);
            const remHrs = Math.floor((totalMins % 1440) / 60);
            timeTxt = remHrs > 0 ? `${days} วัน ${remHrs} ชม.` : `${days} วัน`;
        }
        let cls = 'bg-amber-50 text-amber-800 border-amber-300';
        if (totalMins >= 60) {
            cls = 'bg-rose-100 text-rose-800 border-rose-300';
        } else if (totalMins >= 30) {
            cls = 'bg-orange-100 text-orange-900 border-orange-300';
        }
        return {
            totalMins,
            label: `⏱️ รอแก้ไข ${timeTxt}`,
            cls
        };
    }

    function extract12DigitCaNumbers(item) {
        if (!item || typeof item !== 'object') return [];
        const rawBlob = [
            item.ca,
            item.caNo,
            item.caNumber,
            item.formattedText,
            item.address,
            item.area,
            item.note
        ].filter(Boolean).join(' ');
        const matches = rawBlob.match(/\b\d{12}\b/g) || [];
        return Array.from(new Set(matches));
    }

    function detectRepeatOutageHotspot(targetJob, historyJobs, jobType = 'outage', nowMs = Date.now()) {
        if (!targetJob || !Array.isArray(historyJobs) || historyJobs.length < 2) {
            return { isRepeat: false, totalCount7d: 1, priorCount: 0, matchReason: '' };
        }
        const kf = jobType === 'fault' ? 'timestamp' : 'dateTimeSaved';
        const targetKey = String(targetJob[kf] || '').trim();
        const refMs = getJobCreatedTimeMs(targetJob) || Number(nowMs || Date.now());
        const targetBranch = normTechGrp(getJobGroupName(targetJob) || 'กฟส.บึง') || 'กฟส.บึง';

        const targetPhone = jobType === 'outage' ? extractDialablePhone(targetJob.phone) : '';
        const normTargetPhone = targetPhone ? targetPhone.replace(/\D/g, '') : '';
        const validPhone = normTargetPhone.length >= 9 ? normTargetPhone : '';

        const targetCas = jobType === 'outage' ? extract12DigitCaNumbers(targetJob) : [];
        const targetCoord = extractCoordsFromJob(targetJob, targetKey);
        const hasExactCoord = Boolean(targetCoord && !targetCoord.isApproxTambon && Number.isFinite(targetCoord.lat) && Number.isFinite(targetCoord.lon));

        const targetStation = jobType === 'fault' ? String(targetJob.station || '').trim().toLowerCase() : '';
        const targetCircuit = jobType === 'fault' ? String(targetJob.circuit || '').trim().toLowerCase() : '';

        if (!validPhone && targetCas.length === 0 && !hasExactCoord && !(targetCircuit && targetCircuit !== '-')) {
            return { isRepeat: false, totalCount7d: 1, priorCount: 0, matchReason: '' };
        }

        let matchedCount = 0;
        let primaryReason = '';

        for (const cand of historyJobs) {
            if (!cand || typeof cand !== 'object') continue;
            const candKey = String(cand[kf] || '').trim();
            if (!candKey || candKey === targetKey) continue;

            const candBranch = normTechGrp(getJobGroupName(cand) || 'กฟส.บึง') || 'กฟส.บึง';
            if (candBranch !== targetBranch) continue;

            const candMs = getJobCreatedTimeMs(cand);
            if (!candMs || Math.abs(refMs - candMs) > REPEAT_HOTSPOT_WINDOW_MS) continue;
            // นับเฉพาะงานที่เกิดก่อนหน้าหรือเวลาเดียวกันแต่คนละคีย์ รวมถึงรอบ 7 วันล่าสุดของจุดเดิม
            if (candMs > refMs + 60000) continue;

            let reason = '';
            if (jobType === 'fault') {
                const cSt = String(cand.station || '').trim().toLowerCase();
                const cCir = String(cand.circuit || '').trim().toLowerCase();
                if (targetCircuit && targetCircuit !== '-' && cCir === targetCircuit && (!targetStation || !cSt || cSt === targetStation)) {
                    reason = 'วงจรเดิม';
                }
            } else {
                if (validPhone) {
                    const cPh = extractDialablePhone(cand.phone).replace(/\D/g, '');
                    if (cPh && cPh === validPhone) reason = 'เบอร์โทรเดิม';
                }
                if (!reason && targetCas.length > 0) {
                    const cCas = extract12DigitCaNumbers(cand);
                    if (cCas.some(ca => targetCas.includes(ca))) reason = 'เลข CA เดิม';
                }
            }

            if (!reason && hasExactCoord) {
                const cCoord = extractCoordsFromJob(cand, candKey);
                if (cCoord && !cCoord.isApproxTambon && Number.isFinite(cCoord.lat) && Number.isFinite(cCoord.lon)) {
                    const distKm = calcHaversineKm(targetCoord.lat, targetCoord.lon, cCoord.lat, cCoord.lon);
                    if (distKm <= 0.12) {
                        reason = 'พิกัดเดิม ≤120ม.';
                    }
                }
            }

            if (reason) {
                matchedCount++;
                if (!primaryReason) primaryReason = reason;
            }
        }

        if (matchedCount <= 0) {
            return { isRepeat: false, totalCount7d: 1, priorCount: 0, matchReason: '' };
        }
        return {
            isRepeat: true,
            totalCount7d: matchedCount + 1,
            priorCount: matchedCount,
            matchReason: primaryReason
        };
    }

    function updateLiveNavDomElements() {
        const nowMs = Date.now();
        document.querySelectorAll('.realtime-nav-box').forEach(box => {
            const key = box.getAttribute('data-job-key'), jType = box.getAttribute('data-job-type');
            const list = JSON.parse(localStorage.getItem(jType === 'outage' ? 'elecReportsComplete_all' : 'fault_reports_all') || '[]');
            const item = list.find(i => (jType === 'outage' ? i.dateTimeSaved : i.timestamp) === key);
            if (item?.techNav && !(item.techReport && String(item.techReport.status || '').includes('เสร็จสิ้น'))) box.innerHTML = formatRealtimeNavHtml(item.techNav);
        });
        document.querySelectorAll('.live-sla-timer-badge[data-sla-start-ms]').forEach(el => {
            const startMs = Number(el.getAttribute('data-sla-start-ms') || 0);
            const info = formatJobSlaElapsedInfo(startMs, nowMs);
            if (!info) return;
            if (el.textContent !== info.label) el.textContent = info.label;
            const nextCls = `live-sla-timer-badge inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md border whitespace-nowrap ${info.cls}`;
            if (el.className !== nextCls) el.className = nextCls;
        });
    }

    // ========================================================================
    // 5. ระบบซิงค์ใบงานกับ Google Sheets (รองรับเพดาน 500 ใบ + ล็อกงานค้าง 100%)
    // ========================================================================
    function getBkkDatePartsFromEpoch(epochMs = Date.now()) {
        const ms = Number.isFinite(epochMs) ? epochMs : Date.now();
        const bkk = new Date(ms + 7 * 3600 * 1000);
        return {
            year: bkk.getUTCFullYear(),
            month: bkk.getUTCMonth() + 1,
            day: bkk.getUTCDate(),
            hours: bkk.getUTCHours(),
            minutes: bkk.getUTCMinutes()
        };
    }

    function getBkkCalendarTodayIso(epochMs = Date.now()) {
        const Mat = window.PeaTechMaterials || null;
        if (Mat && typeof Mat.getBkkCalendarTodayIso === 'function') {
            return Mat.getBkkCalendarTodayIso(epochMs);
        }
        const p = getBkkDatePartsFromEpoch(epochMs);
        return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
    }

    function getShiftCycleTodayIso(epochMs = Date.now()) {
        const Mat = window.PeaTechMaterials || null;
        if (Mat && typeof Mat.getShiftCycleTodayIso === 'function') {
            return Mat.getShiftCycleTodayIso(epochMs);
        }
        const cyc = new Date((Number.isFinite(epochMs) ? epochMs : Date.now()) + 7 * 3600 * 1000);
        if (cyc.getUTCHours() * 60 + cyc.getUTCMinutes() < 30) cyc.setUTCDate(cyc.getUTCDate() - 1);
        return `${cyc.getUTCFullYear()}-${String(cyc.getUTCMonth() + 1).padStart(2, '0')}-${String(cyc.getUTCDate()).padStart(2, '0')}`;
    }

    function getJobCreatedTimeMs(item) {
        if (!item) return 0;
        if (item.createdAtMs && Number(item.createdAtMs) > 0) return Number(item.createdAtMs);
        if (item.timestamp) { const t = parseTechDateTimeMs(item.timestamp); if (t > 0) return t; }
        if (item.dateTimeSaved) { const d = parseTechDateTimeMs(item.dateTimeSaved); if (d > 0) return d; }
        return 0;
    }

    function rescueFalselyClosedRecentJobs() {
        const cycIso = getShiftCycleTodayIso();
        const calIso = getBkkCalendarTodayIso();
        const toTh = iso => {
            const [y, m, d] = String(iso).split('-');
            return `${d}/${m}/${parseInt(y, 10) + 543}`;
        };
        const cycleThai = toTh(cycIso);
        const calThai = toTh(calIso);
        const closedMap = readClosedReg();
        let mapChanged = false, outagesChanged = false;
        const localOutages = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]');
        localOutages.forEach(item => {
            const dStr = normalizeThaiDateStr((item.reportDate && item.reportDate !== '-') ? item.reportDate : (item.dateTimeSaved || ''));
            if ((dStr === cycleThai || dStr === calThai) && isAutoGeneratedFakeClosure(item.techReport)) {
                delete item.techReport; outagesChanged = true;
                if (closedMap[item.dateTimeSaved] && isAutoGeneratedFakeClosure(closedMap[item.dateTimeSaved])) { delete closedMap[item.dateTimeSaved]; mapChanged = true; }
            }
        });
        Object.keys(closedMap).forEach(k => {
            const normKDate = normalizeThaiDateStr(k);
            if ((normKDate === cycleThai || normKDate === calThai) && isAutoGeneratedFakeClosure(closedMap[k])) { delete closedMap[k]; mapChanged = true; }
        });
        if (outagesChanged) localStorage.setItem('elecReportsComplete_all', JSON.stringify(localOutages));
        if (mapChanged) writeClosedReg(closedMap);
    }

    function getNormalizedReportPhotos(tr) {
        if (!tr || typeof tr !== 'object') return [];
        if (Array.isArray(tr.photos) && tr.photos.length > 0) return tr.photos.filter(p => p && (p.viewUrl || p.thumbUrl || p.pendingDataUrl));
        if (Array.isArray(tr.photoUrls) && tr.photoUrls.length > 0) {
            return tr.photoUrls.filter(Boolean).map(u => {
                const idM = String(u).match(/\/d\/([A-Za-z0-9_-]{15,})|[?&]id=([A-Za-z0-9_-]{15,})/);
                const fid = idM ? (idM[1] || idM[2]) : '';
                return { id: fid, viewUrl: u, thumbUrl: fid ? `https://drive.google.com/thumbnail?id=${fid}&sz=w1000` : u };
            });
        }
        return [];
    }

    function formatTechPhotosTextLines(tr) {
        const urls = getNormalizedReportPhotos(tr).map(p => p.viewUrl).filter(Boolean);
        if (urls.length === 0) return '';
        if (urls.length === 1) return `\n📷 ภาพหน้างาน : ${urls[0]}`;
        return urls.map((u, idx) => `\n📷 ภาพหน้างาน (${idx + 1}) : ${u}`).join('');
    }

    function normalizeJobGpsAndReportText(storageKey, isFault) {
        try {
            const list = JSON.parse(localStorage.getItem(storageKey) || '[]');
            let changed = false;
            list.forEach(item => {
                if (!item) return;
                const cleanGrp = normTechGrp(getJobGroupName(item) || 'กฟส.บึง') || 'กฟส.บึง';
                if (item.ownerGroup !== cleanGrp) { item.ownerGroup = cleanGrp; changed = true; }
                const normGps = normalizeCoordPairToMapsUrl(item.gps);
                if (normGps && normGps !== item.gps) { item.gps = normGps; changed = true; }
                const tr = item.techReport;
                if (tr?.status && tr.status !== 'รอแก้ไข') {
                    if (tr.fieldGps && tr.fieldGps !== '-') {
                        const normFieldGps = normalizeCoordPairToMapsUrl(tr.fieldGps);
                        if (normFieldGps !== tr.fieldGps) { tr.fieldGps = normFieldGps; changed = true; }
                        const edMs = parseTechDateTimeMs(item.editedAt);
                        const trMs = parseTechDateTimeMs(tr.updatedAt);
                        if ((!item.gps || item.gps === '-' || trMs >= edMs) && item.gps !== tr.fieldGps) {
                            item.gps = tr.fieldGps; changed = true;
                        }
                    }
                    const urg = getJobUrgencyInfo(item, isFault ? 'fault' : 'outage');
                    const hdr = !isFault ? `${urg.dot} งานที่ ${item.jobNo || '-'} กะ ${item.shift || '-'} (${item.issueType || '-'})` : `${urg.dot} วงจร ${item.circuit || '-'} สถานี${item.station || '-'} (${item.system || '-'})`;
                    const gpsLine = tr.fieldGps ? `\n📍 พิกัดหน้างาน : ${tr.fieldGps}` : '';
                    const photoLines = formatTechPhotosTextLines(tr);
                    const techText = `--- 🛠️ ผลตรวจสอบหน้างาน ---\n${hdr}\n🚦 สถานะ : ${tr.status}\n🔍 สาเหตุจริง : ${tr.realCause || '-'}\n🛠️ การแก้ไข : ${tr.actionTaken || '-'}\n⏰ เวลาเสร็จ : ${tr.finishTime || '-'}\n👷 ผู้ตรวจสอบ : ${tr.inspector || '-'}${gpsLine}${photoLines}`;
                    const baseText = (item.formattedText || '').split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
                    const full = `${baseText}\n\n${techText}`;
                    if (item.formattedText !== full) { item.formattedText = full; changed = true; }
                } else if (item.formattedText && item.formattedText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---')) {
                    item.formattedText = item.formattedText.split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0]; changed = true;
                }
            });
            if (changed) localStorage.setItem(storageKey, JSON.stringify(list));
        } catch (e) {}
    }

    function pickNewestTimestampStr(candidates) {
        let bestStr = '';
        let bestMs = -1;
        (candidates || []).forEach(c => {
            const s = String(c || '').trim();
            if (!s) return;
            const ms = parseTechDateTimeMs(s);
            if (ms > bestMs || (ms === bestMs && s > bestStr)) {
                bestMs = ms;
                bestStr = s;
            }
        });
        return bestStr;
    }

    function mergeCloudJobsToLocal(cloudJobs, pruneStale = false) {
        Core.cleanReopenedAndCancelledJobsInStorage();
        rescueFalselyClosedRecentJobs();
        const delReg = getDeletedJobsRegistry(), closedMap = readClosedReg(), localJobCancelMap = getCancelledJobNavMap();
        const now = Date.now(), isAdmin = isCurrentUserAdmin();
        const adminSelGrp = isAdmin ? normTechGrp(localStorage.getItem('elec_app_current_group') || '') : '';

        const mergeItem = (existing, cJob) => {
            const normCloud = { ...cJob, ownerGroup: normTechGrp(getJobGroupName(cJob) || 'กฟส.บึง') || 'กฟส.บึง' };
            if (normCloud.techReport && isAutoGeneratedFakeClosure(normCloud.techReport)) delete normCloud.techReport;
            if (!existing) {
                const jk0 = normCloud.jobType === 'fault' ? normCloud.timestamp : normCloud.dateTimeSaved;
                const cIso0 = (jk0 && localJobCancelMap[jk0]) || normCloud.navCancelledAt || '';
                const navRef0 = normCloud.techNav?.updatedAt || normCloud.techNav?.departTimestamp || 0;
                if (cIso0 && normCloud.techNav && (!navRef0 || isTsAtLeast(cIso0, navRef0))) { delete normCloud.techNav; normCloud.navCancelledAt = cIso0; }
                if (normCloud.techReport) delete normCloud.techReport.needsMainSync;
                if (normCloud.techNav) delete normCloud.techNav.needsMainSync;
                delete normCloud.pendingInitialUpload;
                return normCloud;
            }
            if (existing.techReport && isAutoGeneratedFakeClosure(existing.techReport)) delete existing.techReport;

            const jobKey = normCloud.jobType === 'fault' ? normCloud.timestamp : normCloud.dateTimeSaved;
            const cRepNewerOrEq = (!existing.techReport && Boolean(normCloud.techReport)) ||
                (Boolean(normCloud.techReport) && isTsAtLeast(normCloud.techReport.updatedAt, existing.techReport?.updatedAt));
            let bestReport = cRepNewerOrEq ? (normCloud.techReport ? { ...normCloud.techReport } : existing.techReport) : existing.techReport;
            if (cRepNewerOrEq && normCloud.techReport && bestReport) delete bestReport.needsMainSync;
            if (!bestReport && jobKey && closedMap[jobKey] && !isAutoGeneratedFakeClosure(closedMap[jobKey])) bestReport = closedMap[jobKey];

            const latestReopen = pickNewestTimestampStr([normCloud.reopenedAt, existing.reopenedAt]);
            if (latestReopen && (!bestReport?.updatedAt || isTsAfter(latestReopen, bestReport.updatedAt))) {
                bestReport = undefined;
                if (jobKey) delete closedMap[jobKey];
            }

            const recentCancel = jobKey ? recentlyCancelledNavKeys.get(jobKey) : null;
            const regCancelIso = jobKey ? (localJobCancelMap[jobKey] || '') : '';
            let latestCancel = pickNewestTimestampStr([normCloud.navCancelledAt, existing.navCancelledAt, regCancelIso]);
            if (recentCancel && (now - recentCancel.ts < 8000) && (!latestCancel || isTsAfter(recentCancel.iso, latestCancel))) {
                latestCancel = recentCancel.iso;
            }

            const cNavRef = normCloud.techNav?.updatedAt || normCloud.techNav?.departTimestamp || 0;
            const exNavRef = existing.techNav?.updatedAt || existing.techNav?.departTimestamp || 0;
            const cNavNewerOrEq = (!existing.techNav && Boolean(normCloud.techNav)) ||
                (Boolean(normCloud.techNav) && isTsAtLeast(cNavRef, exNavRef));
            let bestNav = cNavNewerOrEq ? (normCloud.techNav ? { ...normCloud.techNav } : existing.techNav) : existing.techNav;
            if (cNavNewerOrEq && normCloud.techNav && bestNav) delete bestNav.needsMainSync;

            const bestNavRef = bestNav ? (bestNav.updatedAt || bestNav.departTimestamp || 0) : 0;
            const isNowDone = Boolean(bestReport && String(bestReport.status || '').includes('เสร็จสิ้น'));
            if (!isNowDone && bestReport && jobKey && closedMap[jobKey] && (!closedMap[jobKey].updatedAt || isTsAtLeast(bestReport.updatedAt, closedMap[jobKey].updatedAt))) {
                delete closedMap[jobKey];
            }
            if (isNowDone || (latestCancel && (!bestNavRef || isTsAtLeast(latestCancel, bestNavRef))) || (bestReport?.updatedAt && (!bestNavRef || isTsAtLeast(bestReport.updatedAt, bestNavRef)))) {
                bestNav = undefined;
                if (jobKey && activeNavJobKey === jobKey) stopRealtimeGpsWatch(jobKey);
            }
            if (isNowDone && jobKey) closedMap[jobKey] = bestReport;

            const baseCore = isTsAfter(existing.editedAt, normCloud.editedAt) ? { ...normCloud, ...existing } : { ...existing, ...normCloud };
            const merged = { ...baseCore, ownerGroup: normTechGrp(getJobGroupName(baseCore) || 'กฟส.บึง') || 'กฟส.บึง', techReport: bestReport, reopenedAt: latestReopen || undefined, navCancelledAt: latestCancel || undefined };
            delete merged.pendingInitialUpload;
            if (!bestReport) delete merged.techReport;
            if (bestNav) merged.techNav = bestNav; else delete merged.techNav;
            return merged;
        };

        const outageMap = new Map(), faultMap = new Map();
        JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]').forEach(i => { if (i?.dateTimeSaved && !delReg[i.dateTimeSaved]) outageMap.set(i.dateTimeSaved, i); });
        JSON.parse(localStorage.getItem('fault_reports_all') || '[]').forEach(i => { if (i?.timestamp && !delReg[i.timestamp]) faultMap.set(i.timestamp, i); });

        const cloudOutKeys = new Set(), cloudFltKeys = new Set();
        (cloudJobs || []).forEach(cj => {
            if (!cj || cj.jobType === 'tech_loc' || !canCurrentUserSeeJob(cj)) return;
            if (cj.jobType === 'fault' && cj.timestamp && !delReg[cj.timestamp]) { cloudFltKeys.add(cj.timestamp); faultMap.set(cj.timestamp, mergeItem(faultMap.get(cj.timestamp), cj)); }
            else if (cj.jobType !== 'fault' && cj.dateTimeSaved && !delReg[cj.dateTimeSaved]) { cloudOutKeys.add(cj.dateTimeSaved); outageMap.set(cj.dateTimeSaved, mergeItem(outageMap.get(cj.dateTimeSaved), cj)); }
        });

        let outages = Array.from(outageMap.values()), faults = Array.from(faultMap.values());
        if (pruneStale) {
            const hasPendingPush = localStorage.getItem('elec_tech_has_pending_push') === 'true';
            outages = outages.filter(o => {
                if (isAdmin && adminSelGrp && normTechGrp(getJobGroupName(o) || 'กฟส.บึง') !== adminSelGrp) return true;
                if (!isAdmin && !canCurrentUserSeeJob(o)) return false;
                return cloudOutKeys.has(o.dateTimeSaved) || Boolean(o.pendingInitialUpload || (hasPendingPush && (o.techReport?.needsMainSync || o.techNav?.needsMainSync || dirtyJobKeysForDelta.has(o.dateTimeSaved))) || (now - getJobCreatedTimeMs(o) < 120000));
            });
            faults = faults.filter(f => {
                if (isAdmin && adminSelGrp && normTechGrp(getJobGroupName(f) || 'กฟส.บึง') !== adminSelGrp) return true;
                if (!isAdmin && !canCurrentUserSeeJob(f)) return false;
                return cloudFltKeys.has(f.timestamp) || Boolean(f.pendingInitialUpload || (hasPendingPush && (f.techReport?.needsMainSync || f.techNav?.needsMainSync || dirtyJobKeysForDelta.has(f.timestamp))) || (now - getJobCreatedTimeMs(f) < 120000));
            });
        }

        writeClosedReg(closedMap);
        const cappedOutages = Core.capJobsListPreservePending
            ? Core.capJobsListPreservePending(outages, false, closedMap, MAX_TECH_JOBS_CAP)
            : outages.sort((a, b) => getJobCreatedTimeMs(b) - getJobCreatedTimeMs(a)).slice(0, MAX_TECH_JOBS_CAP);
        const cappedFaults = Core.capJobsListPreservePending
            ? Core.capJobsListPreservePending(faults, true, closedMap, MAX_TECH_JOBS_CAP)
            : faults.sort((a, b) => getJobCreatedTimeMs(b) - getJobCreatedTimeMs(a)).slice(0, MAX_TECH_JOBS_CAP);

        localStorage.setItem('elecReportsComplete_all', JSON.stringify(cappedOutages));
        localStorage.setItem('fault_reports_all', JSON.stringify(cappedFaults));
        Core.cleanReopenedAndCancelledJobsInStorage();
        normalizeJobGpsAndReportText('elecReportsComplete_all', false);
        normalizeJobGpsAndReportText('fault_reports_all', true);
        verifyActiveJobNavWatchStillValid();
    }

    function computeLocalPinsSignature() {
        return [
            localStorage.getItem('elec_labeled_places_list') || '[]',
            localStorage.getItem('elec_deleted_labeled_places_map') || '{}',
            localStorage.getItem('elec_deleted_equip_audit_logs') || '[]',
            localStorage.getItem('elec_cleared_audit_logs_ts') || '0'
        ].join('||');
    }

    pushAllJobsToCloud = Core.createTrailingAsyncQueue(async function (forceWrite = false) {
        if (localStorage.getItem('elec_app_logged_in') !== 'true' || isViewerRole() || !navigator.onLine) return false;
        const myEpoch = authSessionEpoch;
        const isAdmin = isCurrentUserAdmin();
        const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        const { authUser, authToken } = getStoredTechAuthPair();
        const targetGrp = isAdmin
            ? normTechGrp(localStorage.getItem('elec_app_current_group') || '')
            : (normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง');

        let apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
        if (!apiUrl) return false;

        try {
            Core.cleanReopenedAndCancelledJobsInStorage();
            normalizeJobGpsAndReportText('elecReportsComplete_all', false);
            normalizeJobGpsAndReportText('fault_reports_all', true);

            const delReg = getDeletedJobsRegistry();
            const closedReg = readClosedReg();
            const jobCancelMap = getCancelledJobNavMap();
            const equipCancelMap = getEquipCancelMap();
            const branchForReset = targetGrp || 'กฟส.บึง';
            const resetMeta = Core.getBranchJobResetMeta?.(branchForReset) || null;
            const resetMs = Number(resetMeta?.lastResetAtMs || 0);
            const resetScope = String(resetMeta?.lastScope || 'all').toLowerCase();
            const outageCutoffMs = Core.getEffectiveResetCutoffForType
                ? Core.getEffectiveResetCutoffForType(resetMeta, false)
                : (resetScope !== 'fault' ? resetMs : 0);
            const faultCutoffMs = Core.getEffectiveResetCutoffForType
                ? Core.getEffectiveResetCutoffForType(resetMeta, true)
                : (resetScope !== 'outage' ? resetMs : 0);
            const nowIso = new Date().toISOString();

            const fullLocMap = getTechLocationsMap();
            fullLocMap[Core.REGISTRY_LOC_KEY] = {
                ...(fullLocMap[Core.REGISTRY_LOC_KEY] || {}),
                isSystemRegistry: true,
                jobCancelMap: { ...(fullLocMap[Core.REGISTRY_LOC_KEY]?.jobCancelMap || {}), ...jobCancelMap },
                equipCancelMap: { ...(fullLocMap[Core.REGISTRY_LOC_KEY]?.equipCancelMap || {}), ...equipCancelMap },
                updatedAt: nowIso
            };
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(fullLocMap));

            const upsertedJobs = [];
            const outboundClosedMap = {};
            const pushedSyncMeta = new Map();

            const collectDirty = (storageKey, jType) => {
                const isF = (jType === 'fault');
                const kf = isF ? 'timestamp' : 'dateTimeSaved';
                const arr = JSON.parse(localStorage.getItem(storageKey) || '[]');
                arr.forEach(it => {
                    const rk = it?.[kf];
                    if (!rk || delReg[rk] || !canCurrentUserSeeJob(it)) return;
                    const itemOwnerGrp = normTechGrp(getJobGroupName(it) || targetGrp || 'กฟส.บึง') || 'กฟส.บึง';
                    if (isAdmin && targetGrp && itemOwnerGrp !== targetGrp) return;

                    const isDirty = Boolean(
                        it.pendingInitialUpload ||
                        it.techReport?.needsMainSync ||
                        it.techNav?.needsMainSync ||
                        dirtyJobKeysForDelta.has(rk)
                    );
                    if (!isDirty) return;

                    const itemMeta = (!targetGrp && isAdmin) ? (Core.getBranchJobResetMeta?.(itemOwnerGrp) || null) : resetMeta;
                    const typeCutoffMs = Core.getEffectiveResetCutoffForType
                        ? Core.getEffectiveResetCutoffForType(itemMeta, isF)
                        : (isF ? faultCutoffMs : outageCutoffMs);
                    if (typeCutoffMs > 0) {
                        const chk = isF ? { ...it, jobType: 'fault' } : it;
                        if (Core.isJobCompletedShared?.(chk, closedReg)) {
                            const touchMs = Math.max(
                                getJobCreatedTimeMs(it),
                                parseTechDateTimeMs(it.editedAt),
                                parseTechDateTimeMs(it.reopenedAt),
                                parseTechDateTimeMs(it.techReport?.updatedAt)
                            );
                            if (touchMs > 0 && touchMs < (typeCutoffMs - 1500)) {
                                dirtyJobKeysForDelta.delete(rk);
                                return;
                            }
                        }
                    }

                    const uk = (isF ? 'F_' : 'O_') + rk;
                    pushedSyncMeta.set(uk, {
                        rk,
                        repUpd: it.techReport?.updatedAt || '',
                        navUpd: it.techNav?.updatedAt || ''
                    });
                    const cleanCopy = {
                        ...it,
                        jobType: jType,
                        ownerGroup: itemOwnerGrp
                    };
                    delete cleanCopy.pendingInitialUpload;
                    if (cleanCopy.techReport) {
                        cleanCopy.techReport = { ...cleanCopy.techReport };
                        delete cleanCopy.techReport.needsMainSync;
                        if (String(cleanCopy.techReport.status || '').includes('เสร็จสิ้น')) {
                            outboundClosedMap[rk] = cleanCopy.techReport;
                        }
                    }
                    if (cleanCopy.techNav) {
                        cleanCopy.techNav = { ...cleanCopy.techNav };
                        delete cleanCopy.techNav.needsMainSync;
                    }
                    upsertedJobs.push(cleanCopy);
                });
            };
            collectDirty('elecReportsComplete_all', 'outage');
            collectDirty('fault_reports_all', 'fault');

            const canPushPins = canCurrentUserEditScada() && !Core.simSandbox?.active;
            const curPinsSig = canPushPins ? computeLocalPinsSignature() : '';
            const pinsChanged = Boolean(canPushPins && lastPushedPinsSignature && curPinsSig !== lastPushedPinsSignature);
            const explicitPinsDirty = localStorage.getItem('elec_scada_pins_dirty') === 'true';
            const shouldSendPins = Boolean(canPushPins && (pinsChanged || explicitPinsDirty));

            const isPureHeartbeat = !forceWrite &&
                upsertedJobs.length === 0 &&
                !shouldSendPins &&
                dirtyTechLocKeys.size === 0 &&
                localStorage.getItem('elec_tech_has_pending_push') !== 'true';

            // ส่งเฉพาะพิกัดของตัวเอง + รายการที่เพิ่งสั่งแก้ (รวมถึง Shard รหัสพัสดุสาขาที่เพิ่งแก้)
            const slimTechLocations = {};
            Object.entries(fullLocMap).forEach(([k, v]) => {
                if (!v) return;
                if (dirtyTechLocKeys.has(k)) {
                    slimTechLocations[k] = v;
                    return;
                }
                if (isSysRegistryLoc(k, v)) return;
                if (curUser && (isSameTechPerson(k, curUser) || isSameTechPerson(v.username, curUser))) {
                    slimTechLocations[k] = v;
                }
            });
            if (!isPureHeartbeat) {
                slimTechLocations[Core.REGISTRY_LOC_KEY] = fullLocMap[Core.REGISTRY_LOC_KEY];
            }

            const recentDeletedKeys = isPureHeartbeat ? [] : Object.entries(delReg)
                .filter(([, ts]) => (Date.now() - parseTechDateTimeMs(ts)) < 3600000)
                .slice(0, 120)
                .map(([rk]) => rk);

            const techLocDelta = {
                id: 'TECH_LOC_REGISTRY',
                jobType: 'tech_loc',
                dateTimeSaved: 'TECH_LOC_REGISTRY',
                techLocations: slimTechLocations,
                closedJobsMap: isPureHeartbeat ? {} : outboundClosedMap,
                deletedJobsMap: recentDeletedKeys.length > 0 ? Object.fromEntries(recentDeletedKeys.map(k => [k, delReg[k]])) : {},
                _keepPins: !shouldSendPins,
                _keepDelPins: !shouldSendPins,
                _keepAuditLogs: !shouldSendPins,
                _keepBackups: true,
                updatedAt: nowIso
            };

            const isCleanScadaPinForSync = (p) => {
                if (!p || typeof p !== 'object' || !p.id) return false;
                const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                if (!Number.isFinite(la) || !Number.isFinite(lo) || la < 4.5 || la > 22.5 || lo < 95.5 || lo > 107.5) return false;
                const txt = `${p.name || ''} ${p.note || ''}`;
                if (/%PDF-\d\.|<<\s*\/(?:AP|BS|Type|Subtype|Font|Contents)\b|\b\d+\s+0\s+(?:obj|R)\b|\bendobj\b|\bendstream\b|\/FreeTextTypewriter\b|xmlns:xfa=/i.test(txt)) return false;
                return true;
            };
            const resolvePinBranchForSync = (p) => {
                const rawG = String(p?.ownerGroup || (p?.ownerUser ? getUserGroupName(p.ownerUser) : '') || 'กฟส.บึง').trim();
                return (typeof normalizePeaGroupName === 'function' ? normalizePeaGroupName(rawG) : rawG) || 'กฟส.บึง';
            };

            if (shouldSendPins) {
                const allLocalPins = JSON.parse(localStorage.getItem('elec_labeled_places_list') || '[]');
                const normTarget = (typeof normalizePeaGroupName === 'function' ? normalizePeaGroupName(targetGrp) : String(targetGrp || '').trim()) || 'กฟส.บึง';
                techLocDelta.electricEquipmentPins = Array.isArray(allLocalPins)
                    ? allLocalPins.filter(p => isCleanScadaPinForSync(p) && resolvePinBranchForSync(p) === normTarget)
                    : [];
                techLocDelta.deletedElectricEquipmentMap = JSON.parse(localStorage.getItem('elec_deleted_labeled_places_map') || '{}');
                techLocDelta.deletedEquipAuditLogs = JSON.parse(localStorage.getItem('elec_deleted_equip_audit_logs') || '[]');
                techLocDelta.clearedAuditLogsTimestamp = parseInt(localStorage.getItem('elec_cleared_audit_logs_ts') || '0', 10) || 0;
            }

            if (forceWrite || upsertedJobs.length > 0 || shouldSendPins) Core.unlockCloudWrite(20000);

            const bodyPayloadStr = JSON.stringify({
                action: 'patchDelta',
                group: targetGrp,
                authUser,
                authToken,
                ramOnly: isPureHeartbeat,
                forceSheetWrite: Boolean(forceWrite && (upsertedJobs.length > 0 || shouldSendPins)),
                upsertedJobs,
                removedJobKeys: recentDeletedKeys,
                techLocDelta
            });
            const useKeepalive = Boolean(!shouldSendPins && upsertedJobs.length <= 3 && new Blob([bodyPayloadStr]).size < 55000);

            let res = await fetch(apiUrl, {
                method: 'POST',
                keepalive: useKeepalive,
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyPayloadStr
            });
            let data = await res.json();
            const routeSig = handleCloudNodeRoutingSignals(data, targetGrp);

            if (routeSig === 'wrongNode' && data?.targetApiUrl) {
                apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
                res = await fetch(apiUrl, {
                    method: 'POST',
                    keepalive: useKeepalive,
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyPayloadStr
                });
                data = await res.json();
                handleCloudNodeRoutingSignals(data, targetGrp);
            }

            if (myEpoch === authSessionEpoch && data?.status === 'ok' && !data?.skippedBusyRam && data?.patched !== false) {
                clearSyncedFlagsInLocalJobs(pushedSyncMeta);
                pushedSyncMeta.forEach(meta => dirtyJobKeysForDelta.delete(meta.rk));
                dirtyTechLocKeys.clear();
                if (shouldSendPins) {
                    lastPushedPinsSignature = curPinsSig;
                    localStorage.removeItem('elec_scada_pins_dirty');
                }
                if (dirtyJobKeysForDelta.size === 0 && dirtyTechLocKeys.size === 0) {
                    localStorage.removeItem('elec_tech_has_pending_push');
                }
                scheduleOfflineQueueBarRefresh();
                return true;
            }
            scheduleOfflineQueueBarRefresh();
            return false;
        } catch (err) {
            scheduleOfflineQueueBarRefresh();
            return false;
        }
    });

    async function syncJobsFromCloud(isSilent = true) {
        if (isSyncingNow || localStorage.getItem('elec_app_logged_in') !== 'true') return false;
        const targetGrp = isCurrentUserAdmin()
            ? normTechGrp(localStorage.getItem('elec_app_current_group') || '')
            : (normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง');

        let reqUrl = buildAuthedTechRequestUrl(targetGrp, true);
        if (!reqUrl) return false;

        const statusEl = document.getElementById('cloudStatusText');
        if (!isSilent && statusEl) statusEl.textContent = '⏳ กำลังซิงค์ข้อมูลใบงานล่าสุด...';
        if (!isSilent) Core.forceCloudRead();

        isSyncingNow = true;
        const myEpoch = authSessionEpoch;
        try {
            let res = await fetch(reqUrl, { cache: 'no-store' });
            let data = await res.json();
            if (myEpoch !== authSessionEpoch || localStorage.getItem('elec_app_logged_in') !== 'true') return false;

            const routeSig = handleCloudNodeRoutingSignals(data, targetGrp);
            if (routeSig === 'unauthorized' || routeSig === 'busy') return false;
            if (routeSig === 'wrongNode' && data?.targetApiUrl) {
                reqUrl = buildAuthedTechRequestUrl(targetGrp, true);
                res = await fetch(reqUrl, { cache: 'no-store' });
                data = await res.json();
                if (handleCloudNodeRoutingSignals(data, targetGrp) !== 'ok') return false;
            }

            lastCloudSyncDoneAtMs = Date.now();

            if (Array.isArray(data?.users) && data.users.length > 0) {
                localStorage.setItem('elec_user_accounts', JSON.stringify(data.users.map(parseAccountRecord)));
                updateRoleNavigationUI();
            }

            if (Array.isArray(data?.jobs)) {
                cachedCloudJobs = data.jobs;
                hasLoadedCloudBaseline = true;
                const locEntry = data.jobs.find(j => j && (j.jobType === 'tech_loc' || j.dateTimeSaved === 'TECH_LOC_REGISTRY'));

                if (locEntry) {
                    if (locEntry.deletedJobsMap && typeof locEntry.deletedJobsMap === 'object') {
                        const delReg = { ...getDeletedJobsRegistry(), ...locEntry.deletedJobsMap };
                        Core.rawStorageSet('elec_deleted_jobs_registry', JSON.stringify(delReg));
                    }

                    const cloudJobCancel = locEntry.techLocations?.[Core.REGISTRY_LOC_KEY]?.jobCancelMap;
                    if (cloudJobCancel && typeof cloudJobCancel === 'object') {
                        const mergedJC = { ...getCancelledJobNavMap() };
                        Object.entries(cloudJobCancel).forEach(([jk, iso]) => {
                            if (iso && (!mergedJC[jk] || isTsAfter(iso, mergedJC[jk]))) mergedJC[jk] = iso;
                        });
                        saveCancelledJobNavMap(mergedJC);
                    }
                    const cloudEqCancel = locEntry.techLocations?.[Core.REGISTRY_LOC_KEY]?.equipCancelMap;
                    if (cloudEqCancel && typeof cloudEqCancel === 'object') {
                        const mergedEC = { ...getEquipCancelMap() };
                        Object.entries(cloudEqCancel).forEach(([ek, ts]) => {
                            const nTs = parseTechDateTimeMs(ts);
                            if (nTs > Number(mergedEC[ek] || 0)) mergedEC[ek] = nTs;
                        });
                        saveEquipCancelMap(mergedEC);
                    }

                    if (locEntry.techLocations) {
                        mergeTechLocationsMap(locEntry.techLocations);
                        syncEquipNavFromTechLocations(locEntry.techLocations);
                        syncMaterialCatalogFromLocationsMap(locEntry.techLocations);
                    }

                    const curDelAfterSync = getDeletedJobsRegistry();
                    const activeBranchGrp = targetGrp || normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
                    const resetMetaNow = targetGrp ? (Core.getBranchJobResetMeta?.(activeBranchGrp) || null) : null;
                    const resetMsNow = Number(resetMetaNow?.lastResetAtMs || 0);

                    if (locEntry.closedJobsMap || locEntry.closedReports || resetMsNow > 0) {
                        const mergedClosed = { ...readClosedReg() };
                        const incomingClosed = { ...(locEntry.closedReports || {}), ...(locEntry.closedJobsMap || {}) };
                        Object.entries(incomingClosed).forEach(([ck, repObj]) => {
                            if (!repObj || typeof repObj !== 'object') return;
                            const exRep = mergedClosed[ck];
                            if (!exRep || isTsAtLeast(repObj.updatedAt, exRep.updatedAt)) {
                                mergedClosed[ck] = repObj;
                            }
                        });
                        Object.keys(mergedClosed).forEach(ck => {
                            if (curDelAfterSync[ck]) {
                                delete mergedClosed[ck];
                                return;
                            }
                            if (!incomingClosed[ck] && !data.partialWorkerFailure) {
                                const entryObj = mergedClosed[ck];
                                const entryGrp = normTechGrp(entryObj?.ownerGroup || getUserGroupName(entryObj?.inspector || '') || '');
                                if (!targetGrp && !entryGrp) return;
                                if (targetGrp && entryGrp && entryGrp !== activeBranchGrp) return;
                                const effMeta = targetGrp ? resetMetaNow : (Core.getBranchJobResetMeta?.(entryGrp) || null);
                                const isFKey = entryObj?.jobType ? entryObj.jobType === 'fault' : /^\d{4}-\d{2}-\d{2}T/.test(ck);
                                const ckCutoffMs = Core.getEffectiveResetCutoffForType
                                    ? Core.getEffectiveResetCutoffForType(effMeta, isFKey)
                                    : Number(effMeta?.lastResetAtMs || 0);
                                if (ckCutoffMs > 0) {
                                    const repMs = parseTechDateTimeMs(entryObj?.updatedAt);
                                    if (repMs > 0 && repMs < (ckCutoffMs - 1500) && !dirtyJobKeysForDelta.has(ck)) {
                                        delete mergedClosed[ck];
                                    }
                                }
                            }
                        });
                        writeClosedReg(mergedClosed);
                    }

                    if (locEntry.cloudGroupBackups && typeof locEntry.cloudGroupBackups === 'object') {
                        const prevBk = JSON.parse(localStorage.getItem('elec_cloud_group_backups_map') || '{}');
                        localStorage.setItem('elec_cloud_group_backups_map', JSON.stringify({ ...prevBk, ...locEntry.cloudGroupBackups }));
                    }

                    if (!Core.simSandbox?.active) {
                        const cloudClearedTs = Number(locEntry.clearedAuditLogsTimestamp || 0);
                        const localClearedTs = parseInt(localStorage.getItem('elec_cleared_audit_logs_ts') || '0', 10) || 0;
                        const effClearedTs = Math.max(cloudClearedTs, localClearedTs);
                        if (effClearedTs > localClearedTs) localStorage.setItem('elec_cleared_audit_logs_ts', String(effClearedTs));

                        if (Array.isArray(locEntry.electricEquipmentPins)) {
                            const prevPinsStr = localStorage.getItem('elec_labeled_places_list') || '[]';
                            const delEq = {
                                ...JSON.parse(localStorage.getItem('elec_deleted_labeled_places_map') || '{}'),
                                ...(locEntry.deletedElectricEquipmentMap || {})
                            };
                            localStorage.setItem('elec_deleted_labeled_places_map', JSON.stringify(delEq));

                            const isValidCloudPin = (p) => {
                                if (!p || typeof p !== 'object' || !p.id) return false;
                                const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                                if (!Number.isFinite(la) || !Number.isFinite(lo) || la < 4.5 || la > 22.5 || lo < 95.5 || lo > 107.5) return false;
                                const txt = `${p.name || ''} ${p.note || ''}`;
                                if (/%PDF-\d\.|<<\s*\/(?:AP|BS|Type|Subtype|Font|Contents)\b|\b\d+\s+0\s+(?:obj|R)\b|\bendobj\b|\bendstream\b|\/FreeTextTypewriter\b|xmlns:xfa=/i.test(txt)) return false;
                                return true;
                            };
                            const pMap = new Map();
                            JSON.parse(prevPinsStr).forEach(p => {
                                if (isValidCloudPin(p) && !(delEq[p.id] && parseTechDateTimeMs(p.updatedAt) <= parseTechDateTimeMs(delEq[p.id]))) {
                                    pMap.set(p.id, p);
                                }
                            });
                            locEntry.electricEquipmentPins.forEach(cp => {
                                if (!isValidCloudPin(cp) || (delEq[cp.id] && parseTechDateTimeMs(cp.updatedAt) <= parseTechDateTimeMs(delEq[cp.id]))) return;
                                const ex = pMap.get(cp.id);
                                const cpMs = parseTechDateTimeMs(cp.updatedAt), exMs = ex ? parseTechDateTimeMs(ex.updatedAt) : -1;
                                if (!ex || cpMs > exMs || (cpMs === exMs && JSON.stringify(cp) !== JSON.stringify(ex))) {
                                    pMap.set(cp.id, cp);
                                }
                            });
                            const nextPinsStr = JSON.stringify(Array.from(pMap.values()));
                            if (nextPinsStr !== prevPinsStr) {
                                localStorage.setItem('elec_labeled_places_list', nextPinsStr);
                                if (typeof window.__onScadaPinsSynced === 'function') window.__onScadaPinsSynced();
                            }
                            if (!lastPushedPinsSignature && canCurrentUserEditScada()) {
                                lastPushedPinsSignature = computeLocalPinsSignature();
                            }
                        }

                        if (Array.isArray(locEntry.deletedEquipAuditLogs)) {
                            const logMap = new Map();
                            [...JSON.parse(localStorage.getItem('elec_deleted_equip_audit_logs') || '[]'), ...locEntry.deletedEquipAuditLogs].forEach(l => {
                                if (l?.logId && !(effClearedTs > 0 && parseTechDateTimeMs(l.deletedAt) <= effClearedTs)) {
                                    logMap.set(l.logId, l);
                                }
                            });
                            localStorage.setItem('elec_deleted_equip_audit_logs', JSON.stringify(Array.from(logMap.values())));
                        }
                    } else if (typeof window.__mergeCloudEquipRegistry === 'function') {
                        window.__mergeCloudEquipRegistry(locEntry);
                    }
                }

                mergeCloudJobsToLocal(data.jobs, !data.partialWorkerFailure);
                checkNewIncomingPendingJobs();
                renderJobCards();
                updateEquipNavFloatingBanner();
                updateTechOnlineCountUI();
                setTimeout(upgradeRepairJobsShortLinks, 400);

                if (statusEl) {
                    const tNow = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                    statusEl.textContent = `🟢 ซิงค์ข้อมูลล่าสุดเรียบร้อย (${tNow} น.)`;
                }
                if (!isSilent) showToast('🔄 ซิงค์ใบงานและสถานะล่าสุดสำเร็จ!');

                if (localStorage.getItem('elec_tech_has_pending_push') === 'true' && !isViewerRole()) {
                    setTimeout(() => pushAllJobsToCloud(true), 250);
                }
                return true;
            }
        } catch (err) {
            if (statusEl && !isSilent) statusEl.textContent = '⚠️ ออฟไลน์ / เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (แสดงข้อมูลในเครื่อง)';
            if (!isSilent) showToast('⚠️ ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ในขณะนี้');
        } finally {
            isSyncingNow = false;
        }
        return false;
    }

    // ========================================================================
    // 6. ระบบนำทางไปหมุดอุปกรณ์ไฟฟ้า (Equipment Navigation Sync หน้าช่าง <-> หน้าหลัก)
    // ========================================================================
    function normalizeEquipTechKey(name, grpOpt) {
        const b = getUserBaseId(name);
        const g = normTechGrp(grpOpt || getUserGroupName(name) || getCurrentUserGroup() || 'กฟส.บึง').replace(/\s+/g, '_');
        return b ? `equip_nav_${g}_${b.replace(/\s+/g, '_')}` : `equip_nav_${g}_guest`;
    }

    function getEquipCancelMap() {
        try { return pruneNavCancelMap(JSON.parse(localStorage.getItem(CANCELLED_EQUIP_NAV_KEY) || '{}'), false); } catch (e) { return {}; }
    }
    function saveEquipCancelMap(m) {
        localStorage.setItem(CANCELLED_EQUIP_NAV_KEY, JSON.stringify(pruneNavCancelMap(m, false)));
    }

    function getNavStampMs(nv) {
        if (!nv) return 0;
        return Math.max(Number(nv.departTimestamp || 0) || 0, parseTechDateTimeMs(nv.updatedAt), Number(nv.cancelledAtMs || 0) || 0);
    }

    function syncEquipNavFromTechLocations(locsObj) {
        if (!locsObj || typeof locsObj !== 'object' || isStoppingEquipNavInternal) return;
        if (Date.now() - lastLocalEquipNavStartMs < 4000) return;
        const navMap = JSON.parse(localStorage.getItem(EQUIP_NAV_STORAGE_KEY) || '{}');
        const cancelMap = getEquipCancelMap();
        let changed = false;

        Object.entries(locsObj).forEach(([uK, loc]) => {
            if (isSysRegistryLoc(uK, loc) || !loc?.activeEquipNav) return;
            const incNav = loc.activeEquipNav;
            const nk = incNav.id || normalizeEquipTechKey(incNav.techName || uK, incNav.ownerGroup || loc.group);
            const exNav = navMap[nk];
            const incMs = getNavStampMs(incNav);
            const exMs = getNavStampMs(exNav);
            const cMs = Math.max(Number(cancelMap[nk] || 0), Number(cancelMap[incNav.techName] || 0), Number(incNav.cancelledAtMs || 0));

            if (incNav.isTraveling === false || cMs >= incMs) {
                if (navMap[nk]) { delete navMap[nk]; changed = true; }
                if (cMs > Number(cancelMap[nk] || 0)) { cancelMap[nk] = cMs; saveEquipCancelMap(cancelMap); }
            } else if (!exNav || incMs >= exMs) {
                navMap[nk] = { ...incNav, id: nk };
                changed = true;
            }
        });
        if (changed) localStorage.setItem(EQUIP_NAV_STORAGE_KEY, JSON.stringify(navMap));
    }

    function canUserControlNavigation(techName) {
        if (isViewerRole()) return false;
        if (isCurrentUserAdmin()) return true;
        const curUser = localStorage.getItem('elec_app_current_user') || '';
        return Boolean(curUser && techName && isSameTechPerson(curUser, techName));
    }

    function getActiveEquipmentNavItems() {
        const locMap = getTechLocationsMap();
        const navMap = JSON.parse(localStorage.getItem(EQUIP_NAV_STORAGE_KEY) || '{}');
        const cancelMap = { ...getEquipCancelMap(), ...(locMap[Core.REGISTRY_LOC_KEY]?.equipCancelMap || {}) };
        const myGrp = normTechGrp(getCurrentUserGroup() || 'กฟส.บึง');
        const admin = isCurrentUserAdmin();
        const adminSelGrp = admin ? normTechGrp(localStorage.getItem('elec_app_current_group') || '') : '';
        const now = Date.now();

        Object.entries(locMap).forEach(([uK, obj]) => {
            if (!isSysRegistryLoc(uK, obj) && obj?.activeEquipNav?.isTraveling) {
                const nk = obj.activeEquipNav.id || normalizeEquipTechKey(obj.activeEquipNav.techName || uK, obj.activeEquipNav.ownerGroup || obj.group);
                if (!navMap[nk] || getNavStampMs(obj.activeEquipNav) >= getNavStampMs(navMap[nk])) {
                    navMap[nk] = { ...obj.activeEquipNav, id: nk };
                }
            }
        });

        return Object.values(navMap).filter(n => {
            if (!n || !n.isTraveling) return false;
            const legacyKey = 'equip_nav_' + (getUserBaseId(n.techName || '') || 'guest').replace(/\s+/g, '_');
            const tMs = getNavStampMs(n);
            const cMs = Math.max(Number(cancelMap[n.id] || 0), Number(cancelMap[legacyKey] || 0), Number(cancelMap[n.techName] || 0), Number(n.cancelledAtMs || 0));
            if (cMs >= tMs || (now - tMs > MAX_EQUIP_NAV_AGE_MS)) return false;
            if (admin) return !adminSelGrp || !n.ownerGroup || adminSelGrp === normTechGrp(n.ownerGroup);
            return !myGrp || !n.ownerGroup || myGrp === normTechGrp(n.ownerGroup);
        });
    }

    async function startEquipmentNavigation(pinOrId, placeTitleOpt, latOpt, lonOpt, gpsUrlOpt) {
        let placeId = '', placeTitle = '', destLat = NaN, destLon = NaN, extUrl = '', ownerGrp = '';
        if (pinOrId && typeof pinOrId === 'object') {
            placeId = pinOrId.id || '';
            placeTitle = pinOrId.name || pinOrId.placeTitle || 'หมุดอุปกรณ์ไฟฟ้า';
            destLat = parseFloat(pinOrId.lat);
            destLon = parseFloat(pinOrId.lon);
            ownerGrp = pinOrId.ownerGroup || '';
            extUrl = pinOrId.gpsUrl || (!isNaN(destLat) && !isNaN(destLon) ? `https://www.google.com/maps?q=${destLat.toFixed(6)},${destLon.toFixed(6)}` : '');
        } else {
            placeId = String(pinOrId || '');
            placeTitle = String(placeTitleOpt || 'หมุดอุปกรณ์ไฟฟ้า');
            destLat = parseFloat(latOpt);
            destLon = parseFloat(lonOpt);
            extUrl = gpsUrlOpt || (!isNaN(destLat) && !isNaN(destLon) ? `https://www.google.com/maps?q=${destLat.toFixed(6)},${destLon.toFixed(6)}` : '');
        }

        if (isViewerRole()) {
            if (extUrl) window.open(extUrl, '_blank');
            else showToast(VIEWER_LOCK_MSG);
            return;
        }

        lastLocalEquipNavStartMs = Date.now();
        Core.unlockCloudWrite(20000);
        const curUser = normalizeUsernameFormat(localStorage.getItem('elec_app_current_user') || 'ช่างหน้างาน');
        const grp = normTechGrp(ownerGrp || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const scopedKey = normalizeEquipTechKey(curUser, grp);
        const legacyKey = 'equip_nav_' + (getUserBaseId(curUser) || 'guest').replace(/\s+/g, '_');

        const cancelMap = getEquipCancelMap();
        const prevCancelMs = Math.max(Number(cancelMap[scopedKey] || 0), Number(cancelMap[legacyKey] || 0), Number(cancelMap[curUser] || 0));
        [scopedKey, legacyKey, curUser].forEach(k => delete cancelMap[k]);
        saveEquipCancelMap(cancelMap);

        const now = new Date();
        const safeStartMs = Math.max(now.getTime(), prevCancelMs + 2000);
        const departStr = formatBkkTimeThai(now.getTime());
        let route = { distanceKm: '4.0', durationMin: 10, isArrived: false };
        if (isGpsTrackingEnabled && lastKnownTechCoords && !isNaN(destLat) && !isNaN(destLon)) {
            route = calculateInstantRouteFallback(lastKnownTechCoords, { lat: destLat, lon: destLon });
            if (route.isArrived) route = { distanceKm: '0.5', durationMin: 2, isArrived: false };
        }
        const etaMs = safeStartMs + route.durationMin * 60000;
        const etaStr = formatBkkTimeThai(etaMs);

        const navObj = {
            id: scopedKey,
            placeId,
            placeTitle,
            placeName: placeTitle,
            techName: curUser,
            ownerGroup: grp,
            isTraveling: true,
            destLat: !isNaN(destLat) ? destLat : null,
            destLon: !isNaN(destLon) ? destLon : null,
            distanceKm: route.distanceKm,
            initialDistanceKm: route.distanceKm,
            durationMin: route.durationMin,
            departTime: departStr,
            departTimestamp: safeStartMs,
            etaTime: etaStr,
            etaTimestamp: etaMs,
            isArrived: false,
            updatedAt: new Date(safeStartMs).toISOString()
        };

        const navMap = JSON.parse(localStorage.getItem(EQUIP_NAV_STORAGE_KEY) || '{}');
        navMap[scopedKey] = navObj;
        localStorage.setItem(EQUIP_NAV_STORAGE_KEY, JSON.stringify(navMap));

        const locMap = getTechLocationsMap();
        if (!locMap[curUser]) locMap[curUser] = { username: curUser, group: grp, isOnline: true };
        locMap[curUser].activeEquipNav = navObj;
        locMap[curUser].updatedAt = navObj.updatedAt;
        dirtyTechLocKeys.add(curUser);
        if (locMap[Core.REGISTRY_LOC_KEY]?.equipCancelMap) {
            [scopedKey, legacyKey, curUser].forEach(k => delete locMap[Core.REGISTRY_LOC_KEY].equipCancelMap[k]);
        }
        localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
        localStorage.setItem('elec_tech_has_pending_push', 'true');

        requestScreenWakeLock();
        updateEquipNavFloatingBanner();
        if (extUrl) window.open(extUrl, '_blank');
        showToast(`🚗 เริ่มเดินทางไปอุปกรณ์: ${placeTitle}`);
        await pushAllJobsToCloud(true);
    }

    async function stopEquipmentNavigation(targetKeyOpt, isArrived = true) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        isStoppingEquipNavInternal = true;
        try {
            Core.unlockCloudWrite(20000);
            const curUser = normalizeUsernameFormat(localStorage.getItem('elec_app_current_user') || '');
            const navMap = JSON.parse(localStorage.getItem(EQUIP_NAV_STORAGE_KEY) || '{}');
            const cancelMap = getEquipCancelMap();
            const locMap = getTechLocationsMap();

            const matched = (targetKeyOpt && navMap[targetKeyOpt]) ||
                Object.values(navMap).find(n => n && ((targetKeyOpt && (n.id === targetKeyOpt || isSameTechPerson(n.techName, targetKeyOpt))) || (!targetKeyOpt && isSameTechPerson(n.techName, curUser))));
            const techName = normalizeUsernameFormat(matched?.techName || (targetKeyOpt && !String(targetKeyOpt).startsWith('equip_nav_') ? targetKeyOpt : curUser));
            const grp = normTechGrp(matched?.ownerGroup || getUserGroupName(techName) || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
            const scopedKey = (targetKeyOpt && String(targetKeyOpt).startsWith('equip_nav_')) ? targetKeyOpt : normalizeEquipTechKey(techName, grp);
            const legacyKey = techName ? ('equip_nav_' + (getUserBaseId(techName) || 'guest').replace(/\s+/g, '_')) : '';

            const prevMs = getNavStampMs(matched);
            const safeMs = Math.max(Date.now() + 1000, prevMs + 1000);
            const safeIso = new Date(safeMs).toISOString();

            [targetKeyOpt, techName, scopedKey, legacyKey].filter(Boolean).forEach(k => {
                cancelMap[k] = safeMs;
                delete navMap[k];
            });
            Object.keys(navMap).forEach(k => {
                if (techName && isSameTechPerson(navMap[k]?.techName, techName)) {
                    cancelMap[k] = safeMs;
                    delete navMap[k];
                }
            });

            Object.keys(locMap).forEach(uK => {
                if (isSysRegistryLoc(uK, locMap[uK])) return;
                if ((techName && isSameTechPerson(uK, techName)) || locMap[uK]?.activeEquipNav?.id === scopedKey) {
                    locMap[uK].activeEquipNav = {
                        id: scopedKey,
                        techName: techName || uK,
                        ownerGroup: grp,
                        isTraveling: false,
                        status: isArrived ? 'arrived' : 'cancelled',
                        cancelledAtMs: safeMs,
                        updatedAt: safeIso
                    };
                    locMap[uK].updatedAt = safeIso;
                    dirtyTechLocKeys.add(uK);
                }
            });
            locMap[Core.REGISTRY_LOC_KEY] = {
                ...(locMap[Core.REGISTRY_LOC_KEY] || {}),
                isSystemRegistry: true,
                equipCancelMap: { ...(locMap[Core.REGISTRY_LOC_KEY]?.equipCancelMap || {}), ...cancelMap },
                updatedAt: safeIso
            };

            saveEquipCancelMap(cancelMap);
            localStorage.setItem(EQUIP_NAV_STORAGE_KEY, JSON.stringify(navMap));
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
            localStorage.setItem('elec_tech_has_pending_push', 'true');

            if ((!targetKeyOpt || (curUser && isSameTechPerson(techName, curUser))) && typeof window.__stopScadaMapRoute === 'function') {
                try { window.__stopScadaMapRoute(true); } catch (e) {}
            }
            releaseScreenWakeLockIfIdle();
            updateEquipNavFloatingBanner();
            showToast(isArrived ? '✅ ถึงจุดติดตั้งอุปกรณ์เรียบร้อยแล้ว' : '↩️ ยกเลิกการเดินทางไปอุปกรณ์แล้ว');
            await pushAllJobsToCloud(true);
        } finally {
            isStoppingEquipNavInternal = false;
        }
    }

    function updateEquipNavFloatingBanner() {
        let banner = document.getElementById('pea-equip-nav-banner');
        if (localStorage.getItem('elec_app_logged_in') !== 'true') {
            if (banner) banner.style.display = 'none';
            return;
        }
        const activeList = getActiveEquipmentNavItems();
        if (activeList.length === 0) {
            if (banner) banner.style.display = 'none';
            return;
        }
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'pea-equip-nav-banner';
            banner.className = 'mx-3.5 sm:mx-4 mt-2.5 space-y-2';
            const anchor = document.getElementById('jobCardsContainer');
            if (anchor?.parentElement) anchor.parentElement.insertBefore(banner, anchor);
        }
        banner.style.display = 'block';
        banner.innerHTML = activeList.map(n => {
            const safeId = escJsAttr(n.id || n.techName || '');
            const canCtrl = canUserControlNavigation(n.techName);
            return `<div class="p-3 rounded-xl border-2 border-sky-400 bg-sky-50 shadow-sm text-xs space-y-1.5">
                <div class="flex justify-between items-center gap-2 font-bold text-sky-950">
                    <span class="truncate">⚡ เดินทางไปอุปกรณ์: ${escapeHtmlStr(n.placeTitle || n.placeName || 'อุปกรณ์ไฟฟ้า')}</span>
                    <span class="text-[10px] bg-sky-200/80 text-sky-900 px-2 py-0.5 rounded shrink-0">ถึง ~${escapeHtmlStr(n.etaTime || '-')}</span>
                </div>
                <div class="p-2 bg-white border border-sky-200 rounded-lg text-[11px]">${formatRealtimeNavHtml(n)}</div>
                ${canCtrl ? `<div class="flex justify-end gap-1.5 pt-0.5">
                    <button type="button" onclick="stopEquipmentNavigation('${safeId}', false)" class="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-2.5 py-1 rounded-lg text-[11px] font-bold">❌ ยกเลิกเดินทาง</button>
                    <button type="button" onclick="stopEquipmentNavigation('${safeId}', true)" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-lg text-[11px] font-bold shadow-sm">✅ ถึงอุปกรณ์แล้ว</button>
                </div>` : ''}
            </div>`;
        }).join('');
    }
    // ===== จบพาทที่ 2 / 3 ของไฟล์ tech-jobs.js (v6.9) =====
        // ===== เริ่มพาทที่ 3.1 / 3 ของไฟล์ tech-jobs.js (v6.9 — วางต่อจากพาทที่ 2) =====
    // ========================================================================
    // 7. แผนที่รวมจุดงานซ่อม (Repair Jobs Map) & คลายลิงก์สั้นจัดคิวงานด่วนก่อนเสมอ
    // ========================================================================
    function ensureRepairJobsMapBox() {
        if (Core.isEmbeddedIframe) return null;
        let wrap = document.getElementById('repairJobsMapWrapper');
        if (wrap) return wrap;
        const cardsBox = document.getElementById('jobCardsContainer');
        if (!cardsBox || !cardsBox.parentElement) return null;

        wrap = document.createElement('div');
        wrap.id = 'repairJobsMapWrapper';
        wrap.className = 'mx-3.5 sm:mx-4 mt-2 mb-1 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden';
        wrap.innerHTML = `
            <div class="px-3 py-2 bg-slate-800 text-white flex flex-wrap items-center justify-between gap-1.5 text-xs">
                <div class="font-bold flex items-center gap-1.5">
                    <span>🗺️ แผนที่จุดเกิดเหตุใบงาน</span>
                    <span id="repairMapPinCountBadge" class="bg-teal-500/30 border border-teal-400/40 text-teal-200 text-[10px] px-2 py-0.5 rounded-full">0 จุด</span>
                </div>
                <div class="flex items-center gap-1">
                    <button type="button" id="toggleRepairTooltipsBtn" onclick="toggleRepairJobTooltips()" class="bg-slate-700 hover:bg-slate-600 text-slate-100 px-2 py-1 rounded-lg text-[10px] font-bold">🏷️ ป้ายชื่อ</button>
                    <button type="button" id="toggleRepairMapFullBtn" onclick="toggleRepairJobsMapFullscreen()" class="bg-blue-600 hover:bg-blue-500 text-white px-2 py-1 rounded-lg text-[10px] font-bold">⛶ ขยายเต็มจอ</button>
                    <button type="button" id="toggleRepairMapCollapseBtn" onclick="toggleRepairJobsMapCollapse()" class="bg-slate-700 hover:bg-slate-600 text-slate-200 px-2 py-1 rounded-lg text-[10px] font-bold">🔼 ย่อแผนที่</button>
                </div>
            </div>
            <div id="repairJobsMapCanvas" class="w-full h-56 sm:h-64 bg-slate-100 relative z-10"></div>`;
        cardsBox.parentElement.insertBefore(wrap, cardsBox);
        return wrap;
    }

    function initRepairJobsMap() {
        if (Core.isEmbeddedIframe || typeof L === 'undefined') return null;
        if (repairJobsMap) return repairJobsMap;
        const wrap = ensureRepairJobsMapBox();
        const canvasEl = document.getElementById('repairJobsMapCanvas');
        if (!wrap || !canvasEl) return null;

        isRepairMapCollapsed = localStorage.getItem('elec_repair_map_collapsed') === 'true';
        canvasEl.classList.toggle('hidden', isRepairMapCollapsed);
        const colBtn = document.getElementById('toggleRepairMapCollapseBtn');
        if (colBtn) colBtn.textContent = isRepairMapCollapsed ? '🔽 เปิดแผนที่' : '🔼 ย่อแผนที่';

        repairJobsMap = L.map(canvasEl, { zoomControl: true, attributionControl: false }).setView([13.116, 101.095], 12);
        const street = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 });
        const sat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 20 });
        street.addTo(repairJobsMap);
        L.control.layers({ '🗺️ แผนที่ถนน': street, '🛰️ ดาวเทียม': sat }, null, { position: 'topright' }).addTo(repairJobsMap);
        repairJobsMarkersLayer = L.layerGroup().addTo(repairJobsMap);

        if (typeof ResizeObserver !== 'undefined') {
            repairMapResizeObserver = new ResizeObserver(() => {
                if (repairJobsMap && !isRepairMapCollapsed) repairJobsMap.invalidateSize();
            });
            repairMapResizeObserver.observe(canvasEl);
        }
        updateMyTechMarkerOnRepairMap();
        return repairJobsMap;
    }

    function toggleRepairJobsMapCollapse() {
        isRepairMapCollapsed = !isRepairMapCollapsed;
        localStorage.setItem('elec_repair_map_collapsed', isRepairMapCollapsed ? 'true' : 'false');
        const canvasEl = document.getElementById('repairJobsMapCanvas');
        const btn = document.getElementById('toggleRepairMapCollapseBtn');
        if (canvasEl) canvasEl.classList.toggle('hidden', isRepairMapCollapsed);
        if (btn) btn.textContent = isRepairMapCollapsed ? '🔽 เปิดแผนที่' : '🔼 ย่อแผนที่';
        if (!isRepairMapCollapsed && repairJobsMap) {
            setTimeout(() => { repairJobsMap.invalidateSize(); renderJobCards(true); }, 120);
        }
    }

    function toggleRepairJobsMapFullscreen() {
        const wrap = document.getElementById('repairJobsMapWrapper');
        const canvasEl = document.getElementById('repairJobsMapCanvas');
        const btn = document.getElementById('toggleRepairMapFullBtn');
        if (!wrap || !canvasEl) return;
        if (isRepairMapCollapsed) toggleRepairJobsMapCollapse();

        isRepairMapFullscreen = !isRepairMapFullscreen;
        if (isRepairMapFullscreen) {
            wrap.className = 'fixed inset-0 z-[1050] bg-white flex flex-col m-0 rounded-none';
            canvasEl.className = 'w-full flex-1 bg-slate-100 relative z-10';
            if (btn) btn.textContent = '✕ ย่อกลับ';
        } else {
            wrap.className = 'mx-3.5 sm:mx-4 mt-2 mb-1 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden';
            canvasEl.className = 'w-full h-56 sm:h-64 bg-slate-100 relative z-10';
            if (btn) btn.textContent = '⛶ ขยายเต็มจอ';
        }
        if (repairJobsMap) setTimeout(() => repairJobsMap.invalidateSize(), 150);
    }

    function toggleRepairJobTooltips() {
        showRepairJobTooltips = !showRepairJobTooltips;
        lastRepairJobsSignature = '';
        renderJobCards(true);
    }

    function updateMyTechMarkerOnRepairMap() {
        if (!repairJobsMap || typeof L === 'undefined') return;
        if (!isGpsTrackingEnabled || !lastKnownTechCoords) {
            if (repairTechSelfMarker) { repairJobsMap.removeLayer(repairTechSelfMarker); repairTechSelfMarker = null; }
            return;
        }
        const latlng = [lastKnownTechCoords.lat, lastKnownTechCoords.lon];
        if (!repairTechSelfMarker) {
            const icon = L.divIcon({
                className: '',
                html: `<div style="width:22px;height:22px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 4px rgba(37,99,235,0.32);"></div>`,
                iconSize: [22, 22],
                iconAnchor: [11, 11]
            });
            repairTechSelfMarker = L.marker(latlng, { icon, zIndexOffset: 900 }).addTo(repairJobsMap).bindTooltip('📍 ตำแหน่งของคุณ', { direction: 'top' });
        } else {
            repairTechSelfMarker.setLatLng(latlng);
        }
    }

    function renderRepairJobsOnMap(filteredItems, jobType, closedReg) {
        if (Core.isEmbeddedIframe || typeof L === 'undefined') return;
        const map = initRepairJobsMap();
        if (!map || !repairJobsMarkersLayer || isRepairMapCollapsed) return;

        // จำกัดหมุดบนแผนที่สูงสุด 250 จุดล่าสุดเพื่อไม่ให้แผนที่มือถือหน่วงจังหวะดูแท็บงานเสร็จสิ้น 500 ใบ
        const mapItems = filteredItems.slice(0, 250);
        const sig = JSON.stringify(mapItems.map(it => {
            const jk = jobType === 'fault' ? it.timestamp : it.dateTimeSaved;
            const rep = getEffectiveJobReport(it, jk, closedReg);
            return [jk, it.gps, rep?.status || '', Boolean(it.techNav), showRepairJobTooltips];
        }));
        if (sig === lastRepairJobsSignature) return;
        lastRepairJobsSignature = sig;

        repairJobsMarkersLayer.clearLayers();
        repairJobMarkersByKey = {};
        const boundsPts = [];
        let pinCount = 0;

        mapItems.forEach(item => {
            const jk = jobType === 'fault' ? item.timestamp : item.dateTimeSaved;
            const coord = extractCoordsFromJob(item, jk);
            if (!coord || isNaN(coord.lat) || isNaN(coord.lon)) return;
            pinCount++;
            boundsPts.push([coord.lat, coord.lon]);

            const rep = getEffectiveJobReport(item, jk, closedReg);
            const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
            const isTrav = !isDone && Boolean(item.techNav);
            const urg = getJobUrgencyInfo(item, jobType);
            const bgHex = isDone ? '#10b981' : (isTrav ? '#2563eb' : (urg.level === 'critical' ? '#ef4444' : (urg.level === 'urgent' ? '#f59e0b' : '#0d9488')));
            const shortLbl = jobType === 'outage' ? `#${item.jobNo || '-'}` : (item.circuit || 'TR');
            const safeKey = escJsAttr(jk);
            const navUrl = escJsAttr(rep?.fieldGps || item.gps || `https://www.google.com/maps?q=${coord.lat},${coord.lon}`);

            const icon = L.divIcon({
                className: '',
                html: `<div style="background:${bgHex};color:#fff;font-weight:800;font-size:10px;padding:2px 6px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;text-align:center;">${escapeHtmlStr(shortLbl)}</div>`,
                iconSize: [38, 22],
                iconAnchor: [19, 11]
            });

            const marker = L.marker([coord.lat, coord.lon], { icon });
            if (showRepairJobTooltips) {
                const tipTxt = jobType === 'outage' ? `งาน ${item.jobNo || '-'} (กะ ${getEffectiveJobShift(item)}): ${item.issueType || '-'}` : `${item.circuit || '-'} (${item.station || '-'})`;
                marker.bindTooltip(escapeHtmlStr(tipTxt), { direction: 'top', offset: [0, -10] });
            }
            const meterBtnPopup = (!isViewerRole() && jobType === 'outage')
                ? `<button type="button" onclick="openTechMeterFormByKey('${safeKey}','outage')" style="background:#f3e8ff;color:#6b21a8;border:1px solid #d8b4fe;padding:4px 8px;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;">📄 ใบมิเตอร์</button>`
                : '';
            const inspectBtnPopup = !isViewerRole()
                ? `<button type="button" onclick="openInspectModal('${safeKey}','${jobType}')" style="background:#0d9488;color:#fff;border:0;padding:4px 8px;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;">🛠️ แจ้งผล</button>`
                : '';
            marker.bindPopup(`<div style="font-family:'Prompt',sans-serif;font-size:12px;min-width:190px;line-height:1.45;">
                <div style="font-weight:700;color:#0f172a;">${escapeHtmlStr(jobType === 'outage' ? `งานที่ ${item.jobNo || '-'} (กะ ${getEffectiveJobShift(item)})` : `${item.circuit || '-'} สถานี${item.station || '-'}`)}</div>
                <div style="color:#475569;font-size:11px;margin:2px 0 6px;">${escapeHtmlStr(jobType === 'outage' ? `${item.issueType || '-'} • ${item.area || '-'}` : `${item.cause || '-'} • ${item.reporter || '-'}`)}</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                    <button type="button" onclick="handleStartNavigation('${safeKey}','${jobType}','${navUrl}')" style="background:#2563eb;color:#fff;border:0;padding:4px 8px;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;">🚗 นำทาง</button>
                    ${inspectBtnPopup}
                    ${meterBtnPopup}
                </div>
            </div>`);
            marker.on('popupopen', () => { currentlyOpenRepairPopupKey = jk; });
            repairJobsMarkersLayer.addLayer(marker);
            repairJobMarkersByKey[jk] = marker;
        });

        const badge = document.getElementById('repairMapPinCountBadge');
        if (badge) badge.textContent = `${pinCount} จุด`;

        const coordsSig = JSON.stringify(boundsPts);
        if (boundsPts.length > 0 && coordsSig !== lastAutoFittedCoordsSig && Date.now() > suppressMapAutoFitUntilMs) {
            lastAutoFittedCoordsSig = coordsSig;
            try { map.fitBounds(boundsPts, { padding: [28, 28], maxZoom: 15 }); } catch (e) {}
        }
    }

    function focusJobOnRepairMap(jobKey) {
        if (!jobKey) return;
        if (isRepairMapCollapsed) toggleRepairJobsMapCollapse();
        const marker = repairJobMarkersByKey[jobKey];
        if (repairJobsMap && marker) {
            suppressMapAutoFitUntilMs = Date.now() + 15000;
            document.getElementById('repairJobsMapWrapper')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            repairJobsMap.setView(marker.getLatLng(), Math.max(repairJobsMap.getZoom(), 16));
            marker.openPopup();
        } else {
            showToast('⚠️ ใบงานนี้ยังไม่มีพิกัดตัวเลขบนแผนที่');
        }
    }

    async function upgradeRepairJobsShortLinks() {
        if (isUpgradingShortLinks || !navigator.onLine || typeof resolveGoogleShortLinkUniversal !== 'function') return;
        isUpgradingShortLinks = true;
        try {
            const jobShortCache = JSON.parse(localStorage.getItem(SHORT_URL_COORD_CACHE_KEY) || '{}');
            const closedReg = readClosedReg();
            let cacheDirty = false;

            const prioritizePendingFirst = (list, kf) => {
                const pend = [], done = [];
                (list || []).forEach(it => {
                    const jk = it?.[kf];
                    if (!jk || !isJobVisibleInCurrentTechView(it)) return;
                    const rep = getEffectiveJobReport(it, jk, closedReg);
                    if (rep && String(rep.status || '').includes('เสร็จสิ้น')) done.push([jk, it]);
                    else pend.push([jk, it]);
                });
                return [...pend, ...done];
            };

            const allPairs = [
                ...prioritizePendingFirst(JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]'), 'dateTimeSaved').slice(0, 45),
                ...prioritizePendingFirst(JSON.parse(localStorage.getItem('fault_reports_all') || '[]'), 'timestamp').slice(0, 20)
            ];

            for (const [jk, item] of allPairs) {
                if (!jk || !item || jobShortCache[jk]) continue;
                const raw = `${item.gps || ''} ${item.address || ''}`;
                if (deepParseCoords(raw, false)) continue;
                const m = raw.match(/(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/[A-Za-z0-9_-]+/i);
                if (!m) continue;
                const lastTry = shortLinkAttemptMap.get(jk) || 0;
                if (Date.now() - lastTry < 120000) continue;
                shortLinkAttemptMap.set(jk, Date.now());
                const resolved = await resolveGoogleShortLinkUniversal(m[0]);
                if (resolved?.lat && resolved?.lon) {
                    jobShortCache[jk] = { lat: Number(resolved.lat), lon: Number(resolved.lon), updatedAt: Date.now() };
                    cacheDirty = true;
                }
            }
            if (cacheDirty) {
                localStorage.setItem(SHORT_URL_COORD_CACHE_KEY, JSON.stringify(jobShortCache));
                lastRepairJobsSignature = '';
                renderJobCards(true);
            }
        } catch (e) {
        } finally {
            isUpgradingShortLinks = false;
        }
    }

    // ========================================================================
    // 8. ตัวกรองกะ/วันที่, การ์ดใบงาน (แบ่งหน้าลื่นไหล 500 ใบ) & ตัดยอด Excel
    // ========================================================================
    function getJobDateDisplay(item) {
        if (!item) return '-';
        if (item.reportDate && item.reportDate !== '-') {
            return normalizeThaiDateStr(item.reportDate) || item.reportDate;
        }
        if (item.dateSaved && item.dateSaved !== '-') {
            return normalizeThaiDateStr(item.dateSaved) || item.dateSaved;
        }
        if (item.dateTimeSaved && item.dateTimeSaved !== 'TECH_LOC_REGISTRY') {
            return normalizeThaiDateStr(item.dateTimeSaved) || String(item.dateTimeSaved).split(' ')[0];
        }
        if (item.timestamp) {
            const ms = parseTechDateTimeMs(item.timestamp);
            if (ms > 0) {
                const p = getBkkDatePartsFromEpoch(ms);
                return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year + 543}`;
            }
        }
        return '-';
    }

    function getEffectiveJobShift(item) {
        if (!item) return 'ไม่ระบุ';
        const rawShift = String(item.shift || '').trim();
        if (['1', '2', '3'].includes(rawShift)) return rawShift;

        const timeStr = String(item.time || (item.dateTimeSaved ? String(item.dateTimeSaved).split(/\s+/)[1] : '') || '').trim();
        const tm = timeStr.match(/(\d{1,2})[:.](\d{2})/);
        if (tm) {
            const mins = parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10);
            if (mins >= 30 && mins < 510) return '1';
            if (mins >= 510 && mins < 990) return '2';
            return '3';
        }
        if (item.timestamp) {
            const ms = parseTechDateTimeMs(item.timestamp);
            if (ms > 0) {
                const p = getBkkDatePartsFromEpoch(ms);
                const mins = p.hours * 60 + p.minutes;
                if (mins >= 30 && mins < 510) return '1';
                if (mins >= 510 && mins < 990) return '2';
                return '3';
            }
        }
        return 'ไม่ระบุ';
    }

    function getJobUrgencyInfo(item, jobType) {
        if (jobType === 'fault') {
            return { level: 'critical', dot: '🔴', label: 'เหตุสถานี/สายส่ง', borderCls: 'border-l-rose-500', badgeCls: 'bg-rose-100 text-rose-700 border-rose-200' };
        }
        const p = item?.priorityLevel || '';
        const txt = String(item?.issueType || '').toLowerCase().replace(/เเ/g, 'แ');
        const isCrit = p === 'critical' || ['เสาหัก', 'เสาล้ม', 'ระเบิด', 'ช็อต', 'ช๊อต', 'ประกายไฟ', 'รถชน', 'สายขาด', 'ไหม้', 'หลายหลัง', 'อันตราย', 'ไฟรั่ว', 'ฟิวส์แรงสูง', 'ต้นไม้ล้ม', 'แรงสูง'].some(k => txt.includes(k));
        if (isCrit) return { level: 'critical', dot: '🔴', label: 'วิกฤต/อันตราย', borderCls: 'border-l-rose-500', badgeCls: 'bg-rose-100 text-rose-700 border-rose-200' };
        const isUrg = p === 'urgent' || ['ไฟดับ', 'ไฟตก', 'เสียงดัง', 'กระพริบ', 'กะพริบ', 'สายหย่อน'].some(k => txt.includes(k));
        if (isUrg) return { level: 'urgent', dot: '🟡', label: 'เร่งด่วน', borderCls: 'border-l-amber-500', badgeCls: 'bg-amber-100 text-amber-800 border-amber-200' };
        return { level: 'normal', dot: '🟢', label: 'ปกติ', borderCls: 'border-l-emerald-500', badgeCls: 'bg-emerald-100 text-emerald-700 border-emerald-200' };
    }

    function syncDateFilterButtonsUI() {
        const inp = document.getElementById('filterJobDate');
        const btnToday = document.getElementById('dateBtnToday');
        const btnAll = document.getElementById('dateBtnAll');
        const val = inp?.value || '';
        const isToday = Boolean(val && val === getShiftCycleTodayIso());
        const isAll = !val;
        if (btnToday) {
            btnToday.className = isToday
                ? 'px-3 py-1.5 rounded-xl text-xs font-bold border border-teal-600 bg-teal-600 text-white shadow-sm transition whitespace-nowrap'
                : 'px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition whitespace-nowrap';
        }
        if (btnAll) {
            btnAll.className = isAll
                ? 'px-3 py-1.5 rounded-xl text-xs font-bold border border-teal-600 bg-teal-600 text-white shadow-sm transition whitespace-nowrap'
                : 'px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition whitespace-nowrap';
        }
    }

    function onTechDateInputChanged() {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        syncDateFilterButtonsUI();
        renderJobCards(true);
    }

    function setTechDateFilterToday() {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        const inp = document.getElementById('filterJobDate');
        if (inp) inp.value = getShiftCycleTodayIso();
        syncDateFilterButtonsUI();
        renderJobCards(true);
    }

    function clearTechDateFilter() {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        const inp = document.getElementById('filterJobDate');
        if (inp) inp.value = '';
        syncDateFilterButtonsUI();
        renderJobCards(true);
    }

    function selectShiftFilter(shiftVal) {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        const v = String(shiftVal || 'all');
        const sel = document.getElementById('filterJobShift');
        if (sel && sel.value !== v) sel.value = v;
        ['all', '1', '2', '3'].forEach(k => {
            const pill = document.getElementById('shiftPill-' + k);
            if (!pill) return;
            pill.className = (k === v)
                ? 'py-1.5 px-2 rounded-xl text-[11px] font-bold border transition bg-teal-600 text-white border-teal-600 shadow-sm'
                : 'py-1.5 px-2 rounded-xl text-[11px] font-bold border transition bg-white text-slate-600 border-slate-200 hover:bg-slate-100';
        });
        renderJobCards(true);
    }

    function switchStatusTab(statusVal) {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        const v = String(statusVal || 'pending');
        const sel = document.getElementById('filterJobStatus');
        if (sel && sel.value !== v) sel.value = v;

        const tabMeta = {
            all: { badge: '📋 กำลังแสดง: งานทั้งหมด', cls: 'text-xs font-bold text-slate-700 bg-slate-100 border border-slate-300 px-3 py-1 rounded-full' },
            pending: { badge: '⏳ กำลังแสดง: งานรอแก้ไข', cls: 'text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full' },
            traveling: { badge: '🚗 กำลังแสดง: กำลังเดินทาง', cls: 'text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full' },
            done: { badge: '✅ กำลังแสดง: แก้ไขเสร็จสิ้นแล้ว', cls: 'text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full' }
        };
        const curBadge = document.getElementById('currentViewBadge');
        if (curBadge && tabMeta[v]) {
            curBadge.textContent = tabMeta[v].badge;
            curBadge.className = tabMeta[v].cls;
        }

        const baseBoxCls = {
            all: 'bg-white/15 hover:bg-white/25 backdrop-blur-sm rounded-xl p-2 transition border-2',
            pending: 'bg-rose-500/40 hover:bg-rose-500/50 rounded-xl p-2 transition border-2',
            traveling: 'bg-blue-600/40 hover:bg-blue-600/55 rounded-xl p-2 transition border-2',
            done: 'bg-emerald-900/30 hover:bg-emerald-900/50 rounded-xl p-2 transition border-2'
        };
        ['all', 'pending', 'traveling', 'done'].forEach(k => {
            const box = document.getElementById('tabBox-' + k);
            if (!box) return;
            box.className = `${baseBoxCls[k]} ${k === v ? 'border-amber-300 shadow-md ring-2 ring-amber-300/40' : 'border-transparent'}`;
        });
        renderJobCards(true);
    }

    function switchJobTypeAndPending(targetType) {
        techVisibleCardLimit = TECH_CARDS_PAGE_SIZE;
        const sel = document.getElementById('filterJobType');
        if (sel) sel.value = targetType;
        switchStatusTab('pending');
    }

    function loadMoreTechJobCards() {
        techVisibleCardLimit += TECH_CARDS_PAGE_SIZE;
        renderJobCards(true);
    }

    // ========================================================================
    // 8.5 ปุ่มส่งออก Excel & ล้างยอดงานเสร็จสิ้นเป็น 0 บนหน้าช่าง (เฉพาะสิทธิ์ Admin / User)
    // ========================================================================
    async function ensureTechXlsxLoaded() {
        if (typeof XLSX !== 'undefined') return true;
        if (typeof Core?.ensureXlsxLoaded === 'function') {
            try { if (await Core.ensureXlsxLoaded()) return true; } catch (e) {}
        }
        if (typeof window.ensureXlsxLoaded === 'function' && window.ensureXlsxLoaded !== ensureTechXlsxLoaded) {
            try { if (await window.ensureXlsxLoaded()) return true; } catch (e) {}
        }
        if (xlsxLoadingPromise) return xlsxLoadingPromise;

        const loadScript = (src) => new Promise((resolve) => {
            const s = document.createElement('script');
            const timer = setTimeout(() => { s.onload = s.onerror = null; resolve(false); }, 8000);
            s.src = src;
            s.async = true;
            s.onload = () => { clearTimeout(timer); resolve(typeof XLSX !== 'undefined'); };
            s.onerror = () => { clearTimeout(timer); resolve(false); };
            document.head.appendChild(s);
        });

        xlsxLoadingPromise = (async () => {
            if (await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js')) return true;
            if (await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js')) return true;
            xlsxLoadingPromise = null;
            return false;
        })();
        return xlsxLoadingPromise;
    }

    function injectTechResetArchiveButton() {
        const headerRight = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
        if (!headerRight || Core.isEmbeddedIframe) return;
        let btn = document.getElementById('techResetArchiveBtn');
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'techResetArchiveBtn';
            btn.onclick = () => openTechResetArchiveModal();
            btn.className = 'hidden bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition shadow-sm items-center gap-1';
            btn.title = 'ส่งออกไฟล์ Excel เก็บเข้าเครื่อง และล้างเฉพาะใบงานที่เสร็จสิ้นเป็น 0';
            btn.innerHTML = '🧹 <span>ตัดยอด Excel</span>';
            headerRight.insertBefore(btn, headerRight.firstChild);
        }
        const canReset = localStorage.getItem('elec_app_logged_in') === 'true' && canCurrentUserEditScada() && !isViewerRole();
        btn.classList.toggle('hidden', !canReset);
        btn.classList.toggle('flex', canReset);
    }

    function getTechDefaultResetBranch() {
        const cur = normTechGrp(getCurrentUserGroup() || localStorage.getItem('elec_app_current_group') || '');
        if (cur) return cur;
        return getAllKnownBranchesForTechAdmin()[0] || 'กฟส.บึง';
    }

    function collectTechBranchJobsForReset(branchName) {
        const targetGrp = normTechGrp(branchName || getTechDefaultResetBranch()) || 'กฟส.บึง';
        const delReg = getDeletedJobsRegistry();
        const closedReg = readClosedReg();
        const bkkNow = getBkkDatePartsFromEpoch();
        const curYm = `${bkkNow.year + 543}-${String(bkkNow.month).padStart(2, '0')}`;

        const rawOutages = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]')
            .filter(o => o?.dateTimeSaved && !delReg[o.dateTimeSaved] && normTechGrp(getJobGroupName(o) || 'กฟส.บึง') === targetGrp)
            .sort((a, b) => getJobCreatedTimeMs(b) - getJobCreatedTimeMs(a));
        const rawFaults = JSON.parse(localStorage.getItem('fault_reports_all') || '[]')
            .filter(f => f?.timestamp && !delReg[f.timestamp] && normTechGrp(getJobGroupName(f) || 'กฟส.บึง') === targetGrp)
            .sort((a, b) => getJobCreatedTimeMs(b) - getJobCreatedTimeMs(a));

        const doneOutages = [], pendingOutages = [];
        rawOutages.forEach(o => {
            const rep = getEffectiveJobReport(o, o.dateTimeSaved, closedReg);
            if (rep && String(rep.status || '').includes('เสร็จสิ้น')) doneOutages.push(o);
            else pendingOutages.push(o);
        });

        const doneFaults = [], pendingFaults = [];
        rawFaults.forEach(f => {
            const rep = getEffectiveJobReport(f, f.timestamp, closedReg);
            if (rep && String(rep.status || '').includes('เสร็จสิ้น')) doneFaults.push(f);
            else pendingFaults.push(f);
        });

        return { branch: targetGrp, curYm, closedReg, doneOutages, pendingOutages, doneFaults, pendingFaults };
    }

    async function buildTechArchiveWorkbook(stats, scope = 'all') {
        const safeBranch = stats.branch.replace(/[\\/:*?"<>|\s]+/g, '_');
        const dateStamp = getBkkCalendarTodayIso();
        const filename = `PEA_สรุปตัดยอดใบงาน_${safeBranch}_${stats.curYm}_${dateStamp}.xlsx`;

        const outDone = scope === 'fault' ? [] : stats.doneOutages;
        const fltDone = scope === 'outage' ? [] : stats.doneFaults;

        const Mat = getMatEngine();
        const cat = getActiveMaterialCatalog();
        const calcJobSlaMinutesAndStatus = (jobObj, trObj, jType) => {
            const createdMs = getJobCreatedTimeMs(jobObj);
            const endMs = parseTechDateTimeMs(trObj?.updatedAt);
            const thresholdMin = jType === 'fault' ? 90 : 60;
            if (!createdMs || !endMs || endMs < createdMs) {
                return { minsStr: '-', statusStr: `ไม่ระบุเวลา (เกณฑ์ ≤${thresholdMin}น.)`, minsNum: null, isOver: false };
            }
            const mins = Math.max(1, Math.round((endMs - createdMs) / 60000));
            const isOver = mins > thresholdMin;
            return {
                minsStr: String(mins),
                statusStr: isOver ? `เกินเกณฑ์ SLA (>${thresholdMin}น.)` : `ผ่านเกณฑ์ SLA (≤${thresholdMin}น.)`,
                minsNum: mins,
                isOver
            };
        };

        const outHeaders = ['วันที่บันทึก', 'วันที่แจ้ง', 'งานที่', 'กะ', 'ลักษณะอาการ', 'ผู้ปฏิบัติงาน', 'บริเวณ', 'ที่อยู่', 'เบอร์โทรศัพท์', 'พิกัด GPS', 'สถานะหน้างาน', 'สาเหตุจริง', 'การแก้ไข', 'รายการพัสดุที่ใช้แก้ไข', 'เวลาเสร็จ', 'ระยะเวลาแก้ไข (นาที)', 'สถานะ SLA', 'แจ้งซ้ำ 7 วัน (ครั้ง)', 'ช่างผู้ตรวจสอบ', 'รูปถ่ายหน้างาน (Drive)'];
        const hotspotSummaryRows = [];
        let slaEvaluatedCount = 0;
        let slaPassedCount = 0;

        const outRows = outDone.map(i => {
            const tr = getEffectiveJobReport(i, i.dateTimeSaved, stats.closedReg);
            const pics = getNormalizedReportPhotos(tr).map(p => p.viewUrl).filter(Boolean).join('\n') || '-';
            const extractedMat = Mat ? Mat.extractMaterialsAndNoteFromReport(tr, cat) : { materials: [] };
            const matInline = (Mat && extractedMat.materials.length > 0) ? Mat.formatMaterialsInlineText(extractedMat.materials) : '-';
            const sla = calcJobSlaMinutesAndStatus(i, tr, 'outage');
            if (sla.minsNum !== null) {
                slaEvaluatedCount++;
                if (!sla.isOver) slaPassedCount++;
            }
            const hs = detectRepeatOutageHotspot(i, outDone, 'outage');
            const repCnt = hs?.isRepeat ? hs.totalCount7d : 1;
            if (repCnt >= 2 || sla.isOver) {
                hotspotSummaryRows.push([
                    'รับแจ้งไฟขัดข้อง',
                    getJobDateDisplay(i),
                    `งานที่ ${i.jobNo || '-'} (กะ ${getEffectiveJobShift(i)})`,
                    `${i.area || '-'} ${i.address || ''}`.trim(),
                    tr?.realCause || i.issueType || '-',
                    String(repCnt),
                    hs?.matchReason || '-',
                    sla.minsStr,
                    sla.statusStr
                ]);
            }
            return [
                i.dateTimeSaved?.split(' ')[0] || '', getJobDateDisplay(i), i.jobNo || '-', getEffectiveJobShift(i),
                i.issueType || '-', i.workerName || '-', i.area || '-', i.address || '-', i.phone || '-',
                tr?.fieldGps || i.gps || '-', tr?.status || 'แก้ไขเสร็จสิ้น', tr?.realCause || '-',
                tr?.actionTaken || '-', matInline, tr?.finishTime || '-', sla.minsStr, sla.statusStr, String(repCnt),
                formatTechDisplayName(tr?.inspector || '-'), pics
            ].map(c => String(c ?? ''));
        });

        const fltHeaders = ['วันที่บันทึก', 'เวลา', 'ระบบ', 'วงจร', 'สถานี', 'สภาพอากาศ', 'เหตุ', 'จำนวนครั้ง', 'T/L', 'โชว์เฟส', 'ระยะทาง', 'โซน', 'อุปกรณ์เห็นฟอลต์', 'ปลดอุปกรณ์', 'จ่ายไฟชนอุปกรณ์', 'ผู้แจ้ง', 'พิกัด GPS', 'สถานะหน้างาน', 'สาเหตุจริง', 'การแก้ไข', 'รายการพัสดุที่ใช้แก้ไข', 'เวลาเสร็จ', 'ระยะเวลาแก้ไข (นาที)', 'สถานะ SLA', 'แจ้งซ้ำ 7 วัน (ครั้ง)', 'ช่างผู้ตรวจสอบ', 'รูปถ่ายหน้างาน (Drive)'];
        const fltRows = fltDone.map(i => {
            const tr = getEffectiveJobReport(i, i.timestamp, stats.closedReg);
            const pics = getNormalizedReportPhotos(tr).map(p => p.viewUrl).filter(Boolean).join('\n') || '-';
            const extractedMat = Mat ? Mat.extractMaterialsAndNoteFromReport(tr, cat) : { materials: [] };
            const matInline = (Mat && extractedMat.materials.length > 0) ? Mat.formatMaterialsInlineText(extractedMat.materials) : '-';
            const sla = calcJobSlaMinutesAndStatus(i, tr, 'fault');
            if (sla.minsNum !== null) {
                slaEvaluatedCount++;
                if (!sla.isOver) slaPassedCount++;
            }
            const hs = detectRepeatOutageHotspot(i, fltDone, 'fault');
            const repCnt = hs?.isRepeat ? hs.totalCount7d : 1;
            if (repCnt >= 2 || sla.isOver) {
                hotspotSummaryRows.push([
                    'เหตุสถานี TR/TL',
                    getJobDateDisplay(i),
                    `วงจร ${i.circuit || '-'} สถานี${i.station || '-'}`,
                    i.zone || '-',
                    tr?.realCause || i.cause || '-',
                    String(repCnt),
                    hs?.matchReason || '-',
                    sla.minsStr,
                    sla.statusStr
                ]);
            }
            return [
                getJobDateDisplay(i), i.time || '-', i.system || '-', i.circuit || '-', i.station || '-',
                i.weather || '-', i.cause || '-', i.count || '-', i.tlStatus || '-', i.phase || '-',
                i.distance || '-', i.zone || '-', i.device || '-', i.disconnectDevice || '-', i.powerUpToDevice || '-',
                i.reporter || '-', tr?.fieldGps || i.gps || '-', tr?.status || 'แก้ไขเสร็จสิ้น',
                tr?.realCause || '-', tr?.actionTaken || '-', matInline, tr?.finishTime || '-', sla.minsStr, sla.statusStr, String(repCnt),
                formatTechDisplayName(tr?.inspector || '-'), pics
            ].map(c => String(c ?? ''));
        });

        const pendHeaders = ['ประเภทงานค้าง (ไม่ถูกลบ)', 'รหัสบันทึก', 'วันที่', 'กะ', 'งานที่/วงจร', 'อาการ/เหตุ', 'สถานะปัจจุบัน'];
        const pendRows = [
            ...stats.pendingOutages.map(o => ['รับแจ้งไฟขัดข้อง', o.dateTimeSaved || '-', getJobDateDisplay(o), getEffectiveJobShift(o), o.jobNo || '-', o.issueType || '-', o.techNav ? 'กำลังเดินทาง' : 'รอแก้ไข']),
            ...stats.pendingFaults.map(f => ['เหตุสถานี TR/TL', f.timestamp || '-', getJobDateDisplay(f), '-', `${f.system || ''} ${f.circuit || '-'}`.trim(), f.cause || '-', f.techNav ? 'กำลังเดินทาง' : 'รอแก้ไข'])
        ].map(r => r.map(c => String(c ?? '')));

        if ((await ensureTechXlsxLoaded()) && typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new();
            const slaPassPct = slaEvaluatedCount > 0 ? `${Math.round((slaPassedCount * 100) / slaEvaluatedCount)}% (${slaPassedCount}/${slaEvaluatedCount} ใบงาน)` : '-';
            const sumRows = [
                ['สาขา / หน่วยงาน', stats.branch],
                ['รอบเดือน', stats.curYm],
                ['วันเวลาที่ส่งออก', new Date().toLocaleString('th-TH')],
                ['งานรับแจ้งไฟขัดข้อง (เสร็จสิ้น)', `${outDone.length} รายการ`],
                ['งานเหตุสถานี TR/TL (เสร็จสิ้น)', `${fltDone.length} รายการ`],
                ['อัตราแก้ไขผ่านเกณฑ์ SLA', slaPassPct],
                ['จุดเฝ้าระวังไฟดับซ้ำ 7 วัน / เกิน SLA', `${hotspotSummaryRows.length} รายการ`],
                ['งานค้างรอแก้ไข/เดินทาง (คงไว้ไม่ถูกลบ)', `${pendRows.length} รายการ`]
            ];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['หัวข้อสรุป', 'รายละเอียด'], ...sumRows]), 'สรุปสถิติ');
            if (scope !== 'fault') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([outHeaders, ...outRows]), 'รับแจ้ง_เสร็จสิ้น');
            if (scope !== 'outage') XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([fltHeaders, ...fltRows]), 'TR_TL_เสร็จสิ้น');
            const hsHeaders = ['ประเภทงาน', 'วันที่', 'ใบงาน/วงจร', 'บริเวณ/โซน', 'สาเหตุจริง', 'จำนวนแจ้งซ้ำใน 7 วัน', 'เกณฑ์ที่ตรวจพบซ้ำ', 'ระยะเวลาแก้ไข (นาที)', 'สถานะ SLA'];
            const hsRowsSafe = hotspotSummaryRows.length > 0 ? hotspotSummaryRows : [['-', '-', 'ไม่พบจุดไฟดับซ้ำหรือใบงานเกินเกณฑ์ SLA', '-', '-', '0', '-', '-', '-']];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([hsHeaders, ...hsRowsSafe]), 'สรุปจุดไฟดับซ้ำ_SLA');
            const matSheetAoA = buildArchiveMaterialSheetAoA(outDone, fltDone, stats.closedReg, stats.branch);
            if (matSheetAoA.length > 1) {
                XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matSheetAoA), 'สรุปพัสดุที่ใช้');
            }
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([pendHeaders, ...pendRows]), 'งานค้างยกยอด');
            XLSX.writeFile(wb, filename);
            return { ok: true, filename };
        }

        const csvName = filename.replace(/\.xlsx$/i, '.csv');
        if (typeof Core?.downloadCsvFallback === 'function') {
            if (scope === 'fault') Core.downloadCsvFallback(fltHeaders, fltRows, csvName);
            else Core.downloadCsvFallback(outHeaders, outRows, csvName);
        } else {
            const hdrs = scope === 'fault' ? fltHeaders : outHeaders;
            const rws = scope === 'fault' ? fltRows : outRows;
            const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
            const csvBody = '\uFEFF' + [hdrs.map(esc).join(','), ...rws.map(r => r.map(esc).join(','))].join('\r\n');
            const url = URL.createObjectURL(new Blob([csvBody], { type: 'text/csv;charset=utf-8;' }));
            const a = document.createElement('a');
            a.href = url; a.download = csvName; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
        }
        return { ok: true, filename: csvName };
    }

    function openTechResetArchiveModal() {
        if (isViewerRole() || !canCurrentUserEditScada()) {
            showToast('⛔ เฉพาะแอดมินหรือเจ้าหน้าที่ศูนย์สั่งการเท่านั้นที่ตัดยอดได้');
            return;
        }
        let modal = document.getElementById('monthlyResetArchiveModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'monthlyResetArchiveModal';
            modal.className = 'fixed inset-0 bg-slate-950/65 hidden z-[1460] flex items-center justify-center p-3.5 backdrop-blur-sm';
            modal.onclick = e => { if (e.target === modal) closeTechResetArchiveModal(); };
            modal.innerHTML = `
                <div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
                    <div class="px-4 py-3 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white flex justify-between items-center">
                        <h3 class="font-extrabold text-sm">🧹 ส่งออก Excel &amp; ล้างงานเสร็จสิ้นเป็น 0</h3>
                        <button type="button" onclick="closeTechResetArchiveModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button>
                    </div>
                    <div class="p-4 space-y-3 overflow-y-auto flex-1 bg-slate-50 text-xs">
                        <div id="techResetBranchBox"></div>
                        <div class="grid grid-cols-2 gap-2 text-center">
                            <div class="bg-emerald-50 border-2 border-emerald-300 p-2.5 rounded-2xl">
                                <div class="text-[11px] font-bold text-emerald-800">✅ เสร็จสิ้น (จะถูกล้างเป็น 0)</div>
                                <div id="techResetDoneCount" class="text-2xl font-extrabold text-emerald-700">0</div>
                            </div>
                            <div class="bg-amber-50 border-2 border-amber-300 p-2.5 rounded-2xl">
                                <div class="text-[11px] font-bold text-amber-900">⏳ รอแก้ไข/เดินทาง (เก็บครบ)</div>
                                <div id="techResetPendingCount" class="text-2xl font-extrabold text-amber-700">0</div>
                            </div>
                        </div>
                        <select id="techResetScopeSelect" onchange="refreshTechResetModalStats()" class="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-bold text-slate-800 text-xs focus:outline-none">
                            <option value="all" selected>🧹 ล้างงานเสร็จสิ้นทั้งหมด (รับแจ้งไฟดับ + TR/TL)</option>
                            <option value="outage">📞 ล้างเฉพาะงานรับแจ้งไฟดับที่เสร็จสิ้น</option>
                            <option value="fault">⚡ ล้างเฉพาะงาน TR/TL ที่เสร็จสิ้น</option>
                        </select>
                        <div class="p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 leading-relaxed">
                            🛡️ ระบบจะดาวน์โหลดไฟล์ <b>Excel (.xlsx)</b> ลงเครื่องก่อนเสมอ พร้อมสำรองไฟล์เข้า Google Drive สาขาอัตโนมัติ และ<b>ไม่ลบใบงานที่กำลังรอแก้ไขหรือกำลังเดินทาง</b>
                        </div>
                    </div>
                    <div class="p-3 bg-white border-t flex flex-col gap-2">
                        <button type="button" id="confirmMonthlyResetExportBtn" onclick="executeTechExportAndReset()" class="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow">
                            📊 ส่งออก Excel + ล้างยอดงานเสร็จสิ้นเป็น 0
                        </button>
                        <div class="flex gap-2">
                            <button type="button" id="techExportOnlyBtn" onclick="exportTechArchiveOnly()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-3 rounded-xl text-[11px]">📥 โหลด Excel อย่างเดียว</button>
                            <button type="button" onclick="closeTechResetArchiveModal()" class="bg-slate-100 hover:bg-slate-200 text-slate-500 font-bold py-2 px-4 rounded-xl text-[11px]">ปิด</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const brBox = document.getElementById('techResetBranchBox');
        const initBr = getTechDefaultResetBranch();
        if (brBox) {
            if (isCurrentUserAdmin()) {
                const groups = getAllKnownBranchesForTechAdmin();
                brBox.innerHTML = `<div class="bg-indigo-950 text-white p-2.5 rounded-xl flex items-center justify-between gap-2"><span class="text-amber-300 font-bold shrink-0">🏢 สาขา:</span><select id="techResetBranchSelect" onchange="refreshTechResetModalStats()" class="flex-1 px-2 py-1 rounded-lg bg-white text-slate-900 font-bold text-xs">${groups.map(g => `<option value="${escapeHtmlStr(g)}" ${g === initBr ? 'selected' : ''}>${escapeHtmlStr(g)}</option>`).join('')}</select></div>`;
            } else {
                brBox.innerHTML = `<div class="bg-indigo-950 text-amber-300 font-extrabold px-3 py-2 rounded-xl text-center">🏢 สาขา: ${escapeHtmlStr(initBr)} (เพดาน ${MAX_TECH_JOBS_CAP} ใบ)</div>`;
            }
        }
        refreshTechResetModalStats();
        modal.classList.remove('hidden');
    }

    function closeTechResetArchiveModal() {
        document.getElementById('monthlyResetArchiveModal')?.classList.add('hidden');
    }

    function refreshTechResetModalStats() {
        const br = normTechGrp(document.getElementById('techResetBranchSelect')?.value || getTechDefaultResetBranch());
        const scope = document.getElementById('techResetScopeSelect')?.value || 'all';
        const stats = collectTechBranchJobsForReset(br);
        const doneCnt = scope === 'all' ? (stats.doneOutages.length + stats.doneFaults.length) : (scope === 'outage' ? stats.doneOutages.length : stats.doneFaults.length);
        const pendCnt = stats.pendingOutages.length + stats.pendingFaults.length;

        const dEl = document.getElementById('techResetDoneCount');
        const pEl = document.getElementById('techResetPendingCount');
        const btn = document.getElementById('confirmMonthlyResetExportBtn');
        if (dEl) dEl.textContent = String(doneCnt);
        if (pEl) pEl.textContent = String(pendCnt);
        if (btn) {
            btn.disabled = (doneCnt === 0);
            btn.style.opacity = doneCnt === 0 ? '0.55' : '1';
        }
    }

    async function exportTechArchiveOnly() {
        const btn = document.getElementById('techExportOnlyBtn');
        const origTxt = btn ? btn.textContent : '';
        if (btn) { btn.disabled = true; btn.textContent = '⏳ กำลังสร้างไฟล์...'; }
        try {
            if (navigator.onLine) await syncJobsFromCloud(true);
            const br = normTechGrp(document.getElementById('techResetBranchSelect')?.value || getTechDefaultResetBranch());
            const scope = document.getElementById('techResetScopeSelect')?.value || 'all';
            const stats = collectTechBranchJobsForReset(br);
            const res = await buildTechArchiveWorkbook(stats, scope);
            if (res?.ok) showToast(`📊 ดาวน์โหลดไฟล์ ${res.filename} เรียบร้อย`);
        } catch (err) {
            showCustomAlert(`❌ ไม่สามารถสร้างไฟล์สรุปได้: ${err?.message || err}`, '⚠️ แจ้งเตือน');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = origTxt; }
        }
    }

    async function executeTechExportAndReset() {
        if (isViewerRole() || !canCurrentUserEditScada()) return;
        if (!navigator.onLine) {
            showCustomAlert('⚠️ กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนดำเนินการล้างยอด', '🌐 ต้องใช้อินเทอร์เน็ต');
            return;
        }
        await syncJobsFromCloud(true);
        const br = normTechGrp(document.getElementById('techResetBranchSelect')?.value || getTechDefaultResetBranch());
        const scope = document.getElementById('techResetScopeSelect')?.value || 'all';
        const stats = collectTechBranchJobsForReset(br);
        const doneCnt = scope === 'all' ? (stats.doneOutages.length + stats.doneFaults.length) : (scope === 'outage' ? stats.doneOutages.length : stats.doneFaults.length);
        const pendCnt = stats.pendingOutages.length + stats.pendingFaults.length;

        if (doneCnt <= 0) {
            refreshTechResetModalStats();
            return showToast('ℹ️ ไม่มีใบงานที่เสร็จสิ้นสำหรับล้างยอด');
        }

        showCustomConfirm(
            `ยืนยันส่งออกไฟล์ Excel และล้างเฉพาะใบงานที่เสร็จสิ้น ${doneCnt} ใบ ของ "${br}" ให้เป็น 0 ใช่หรือไม่?\n\n(งานรอแก้ไข/กำลังเดินทางอีก ${pendCnt} ใบ จะอยู่ครบ 100%)`,
            async () => {
                const btn = document.getElementById('confirmMonthlyResetExportBtn');
                const origTxt = btn ? btn.textContent : '';
                if (btn) { btn.disabled = true; btn.textContent = '⏳ กำลังส่งออก Excel & ล้างยอด...'; }
                try {
                    const exp = await buildTechArchiveWorkbook(stats, scope);
                    if (!exp?.ok) throw new Error('สร้างไฟล์ Excel ไม่สำเร็จ');
                    await Core.resetCompletedJobsOnServer({ group: br, scope, monthKey: stats.curYm });
                    closeTechResetArchiveModal();
                    lastRenderedCardsSignature = '';
                    lastRepairJobsSignature = '';
                    renderJobCards(true);
                    showToast('✅ ส่งออก Excel และล้างยอดงานเสร็จสิ้นเป็น 0 เรียบร้อย!');
                } catch (err) {
                    showCustomAlert(`❌ ดำเนินการไม่สำเร็จ: ${err?.message || err}`, '⚠️ แจ้งเตือน');
                } finally {
                    if (btn) { btn.disabled = false; btn.textContent = origTxt; }
                }
            },
            '🧹 ยืนยันตัดยอดใบงาน'
        );
    }

    function openTechPhotoLightbox(imgSrc, driveUrl = '') {
        if (!imgSrc && !driveUrl) return;
        let m = document.getElementById('peaTechPhotoLightbox');
        if (!m) {
            m = document.createElement('div');
            m.id = 'peaTechPhotoLightbox';
            m.className = 'fixed inset-0 z-[1490] hidden bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-3';
            m.onclick = e => { if (e.target === m) m.classList.add('hidden'); };
            document.body.appendChild(m);
        }
        const drvBtn = driveUrl ? `<a href="${escapeHtmlStr(driveUrl)}" target="_blank" rel="noopener noreferrer" class="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs font-extrabold shadow">🔗 เปิดไฟล์เต็มใน Google Drive ↗</a>` : '';
        m.innerHTML = `<div class="max-w-3xl w-full flex flex-col items-center gap-3"><img src="${escapeHtmlStr(imgSrc || driveUrl)}" class="max-h-[78dvh] w-auto max-w-full rounded-2xl shadow-2xl border border-white/20 object-contain bg-slate-900"><div class="flex items-center gap-2">${drvBtn}<button type="button" onclick="document.getElementById('peaTechPhotoLightbox').classList.add('hidden')" class="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-extrabold shadow">✕ ปิดรูปภาพ</button></div></div>`;
        m.classList.remove('hidden');
    }

    function buildCardPhotoStripHtml(rep) {
        const photos = getNormalizedReportPhotos(rep);
        const pendingCnt = Math.max(0, Number(rep?.pendingOfflinePhotos || 0));
        if (!photos.length && !pendingCnt) return '';
        const thumbs = photos.map((p, idx) => {
            const src = p.thumbUrl || p.directUrl || p.viewUrl;
            const alt = escJsAttr(p.directUrl || '');
            return `<button type="button" onclick="openTechPhotoLightbox('${escJsAttr(src)}','${escJsAttr(p.viewUrl || '')}')" class="relative w-14 h-14 rounded-lg overflow-hidden border border-teal-300 shadow-sm shrink-0 bg-slate-900 hover:opacity-90 transition"><img src="${escapeHtmlStr(src)}" loading="lazy" decoding="async" onerror="if(!this.dataset.fb&&'${alt}'){this.dataset.fb='1';this.src='${alt}';}" class="w-full h-full object-cover"><span class="absolute bottom-0 right-0 bg-slate-900/80 text-white text-[9px] font-bold px-1 rounded-tl">#${idx + 1}</span></button>`;
        }).join('');
        const pendingBadge = pendingCnt > 0
            ? `<div class="text-[10px] font-bold text-amber-800 bg-amber-100/90 border border-amber-300 rounded-lg px-2 py-1">📴 พักรูปออฟไลน์ ${pendingCnt} รูป (ระบบจะอัปโหลดขึ้น Google Drive อัตโนมัติเมื่อมีสัญญาณ)</div>`
            : '';
        return `<div class="p-2 bg-teal-50/80 border border-teal-200 rounded-xl space-y-1">${photos.length ? `<div class="text-[10px] font-bold text-teal-800">📷 ภาพถ่ายหน้างาน (${photos.length} รูป):</div><div class="flex items-center gap-1.5 overflow-x-auto">${thumbs}</div>` : ''}${pendingBadge}</div>`;
    }

    function renderCrossTypePendingBanner(otherType, count) {
        let bar = document.getElementById('crossTypePendingAlertBanner');
        if (count <= 0) {
            if (bar) bar.remove();
            return;
        }
        const cardsContainer = document.getElementById('jobCardsContainer');
        if (!cardsContainer?.parentElement) return;
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'crossTypePendingAlertBanner';
            bar.className = 'mx-3.5 sm:mx-4 mt-2';
            cardsContainer.parentElement.insertBefore(bar, cardsContainer);
        }
        const label = otherType === 'fault' ? `🚨 มีงานเหตุสถานี/สายส่ง (TR/TL) รอแก้ไข ${count} รายการ!` : `📞 มีงานรับแจ้งไฟขัดข้องรอแก้ไข ${count} รายการ!`;
        bar.innerHTML = `<button type="button" onclick="switchJobTypeAndPending('${otherType}')" class="w-full p-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 text-white text-xs font-bold shadow flex items-center justify-between gap-2"><span>${label}</span><span class="bg-white/20 px-2.5 py-0.5 rounded-lg text-[11px] shrink-0">สลับไปดู ➔</span></button>`;
    }

    function renderJobCards(forceRender = false) {
        const container = document.getElementById('jobCardsContainer');
        if (!container) return;

        const jobType = document.getElementById('filterJobType')?.value || 'outage';
        const statusFilter = document.getElementById('filterJobStatus')?.value || 'pending';
        const shiftFilter = document.getElementById('filterJobShift')?.value || 'all';
        const sortOrder = document.getElementById('sortJobOrder')?.value || 'shift_job_asc';
        const selIsoDate = document.getElementById('filterJobDate')?.value || '';
        const keyword = normalizeThaiSearchStr(document.getElementById('searchJobKeyword')?.value || '');
        const isViewer = isViewerRole();
        const isAdmin = isCurrentUserAdmin();
        const adminSelBranch = isAdmin ? normTechGrp(localStorage.getItem('elec_app_current_group') || '') : '';
        const activeCatalog = getActiveMaterialCatalog();

        let filterThaiDate = '';
        if (selIsoDate) {
            const [y, m, d] = selIsoDate.split('-');
            if (y && m && d) filterThaiDate = `${d}/${m}/${parseInt(y, 10) + 543}`;
        }

        const delReg = getDeletedJobsRegistry();
        const closedReg = readClosedReg();
        const rawOutages = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]').filter(i => i?.dateTimeSaved && !delReg[i.dateTimeSaved] && isJobVisibleInCurrentTechView(i));
        const rawFaults = JSON.parse(localStorage.getItem('fault_reports_all') || '[]').filter(i => i?.timestamp && !delReg[i.timestamp] && isJobVisibleInCurrentTechView(i));

        const otherList = jobType === 'outage' ? rawFaults : rawOutages;
        const otherKf = jobType === 'outage' ? 'timestamp' : 'dateTimeSaved';
        const otherPendingCount = otherList.filter(it => {
            const r = getEffectiveJobReport(it, it[otherKf], closedReg);
            return !(r && String(r.status || '').includes('เสร็จสิ้น'));
        }).length;
        renderCrossTypePendingBanner(jobType === 'outage' ? 'fault' : 'outage', otherPendingCount);

        const sourceList = jobType === 'fault' ? rawFaults : rawOutages;
        const kf = jobType === 'fault' ? 'timestamp' : 'dateTimeSaved';

        const dateAndKwMatched = sourceList.filter(item => {
            if (filterThaiDate && getJobDateDisplay(item) !== filterThaiDate) return false;
            const rep = getEffectiveJobReport(item, item[kf], closedReg);
            return matchesJobSearchKeyword(item, rep, keyword, activeCatalog);
        });

        let cAll = 0, cPending = 0, cTraveling = 0, cDone = 0;
        const shiftCounts = { all: 0, '1': 0, '2': 0, '3': 0 };

        dateAndKwMatched.forEach(item => {
            const sh = getEffectiveJobShift(item);
            const rep = getEffectiveJobReport(item, item[kf], closedReg);
            const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
            const isTraveling = !isDone && Boolean(item.techNav);
            const stCode = isDone ? 'done' : (isTraveling ? 'traveling' : 'pending');

            if (statusFilter === 'all' || statusFilter === stCode) {
                shiftCounts.all++;
                if (shiftCounts[sh] !== undefined) shiftCounts[sh]++;
            }
            if (shiftFilter === 'all' || sh === shiftFilter) {
                cAll++;
                if (isDone) cDone++;
                else if (isTraveling) cTraveling++;
                else cPending++;
            }
        });

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
        setTxt('countAllJobs', cAll);
        setTxt('countPendingJobs', cPending);
        setTxt('countTravelingJobs', cTraveling);
        setTxt('countDoneJobs', cDone);
        setTxt('countShiftAll', shiftCounts.all);
        setTxt('countShift1', shiftCounts['1']);
        setTxt('countShift2', shiftCounts['2']);
        setTxt('countShift3', shiftCounts['3']);

        const filtered = dateAndKwMatched.filter(item => {
            const sh = getEffectiveJobShift(item);
            if (shiftFilter !== 'all' && sh !== shiftFilter) return false;
            const rep = getEffectiveJobReport(item, item[kf], closedReg);
            const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
            const isTraveling = !isDone && Boolean(item.techNav);
            if (statusFilter === 'pending') return !isDone && !isTraveling;
            if (statusFilter === 'traveling') return isTraveling;
            if (statusFilter === 'done') return isDone;
            return true;
        });

        const parseThaiDateSortNum = dStr => {
            const sp = String(dStr || '').split('/');
            if (sp.length !== 3) return 0;
            return (parseInt(sp[2], 10) || 0) * 10000 + (parseInt(sp[1], 10) || 0) * 100 + (parseInt(sp[0], 10) || 0);
        };

        filtered.sort((a, b) => {
            if (sortOrder === 'time_desc') return getJobCreatedTimeMs(b) - getJobCreatedTimeMs(a);
            if (sortOrder === 'time_asc') return getJobCreatedTimeMs(a) - getJobCreatedTimeMs(b);
            if (sortOrder === 'job_asc') return (parseInt(a.jobNo, 10) || 999999) - (parseInt(b.jobNo, 10) || 999999);
            if (sortOrder === 'job_desc') return (parseInt(b.jobNo, 10) || 0) - (parseInt(a.jobNo, 10) || 0);

            const dDiff = parseThaiDateSortNum(getJobDateDisplay(b)) - parseThaiDateSortNum(getJobDateDisplay(a));
            if (dDiff !== 0) return dDiff;
            const sA = parseInt(getEffectiveJobShift(a), 10) || 9, sB = parseInt(getEffectiveJobShift(b), 10) || 9;
            if (sortOrder === 'shift_job_desc') {
                if (sB !== sA) return sB - sA;
                return (parseInt(b.jobNo, 10) || 0) - (parseInt(a.jobNo, 10) || 0);
            }
            if (sA !== sB) return sA - sB;
            return (parseInt(a.jobNo, 10) || 999999) - (parseInt(b.jobNo, 10) || 999999);
        });

        renderRepairJobsOnMap(filtered, jobType, closedReg);

        const visibleItems = filtered.slice(0, techVisibleCardLimit);

        const matCatRaw = localStorage.getItem('elec_pea_material_catalog_v1') || '';
        const matCatSig = `${matCatRaw.length}:${matCatRaw.slice(-80)}`;

        const renderSig = JSON.stringify({
            jobType, statusFilter, shiftFilter, sortOrder, selIsoDate, keyword, isViewer, isAdmin, adminSelBranch,
            matCatSig,
            limit: techVisibleCardLimit,
            totalFiltered: filtered.length,
            gpsOn: Boolean(isGpsTrackingEnabled && lastKnownTechCoords),
            items: visibleItems.map(it => {
                const jk = it[kf], rep = getEffectiveJobReport(it, jk, closedReg);
                return [jk, it.editedAt || '', rep?.updatedAt || '', rep?.actionTaken || '', it.techNav?.updatedAt || '', it.gps || '', getNormalizedReportPhotos(rep).length, Array.isArray(rep?.materialsUsed) ? rep.materialsUsed.length : 0];
            })
        });
        if (!forceRender && renderSig === lastRenderedCardsSignature) {
            updateLiveNavDomElements();
            return;
        }
        lastRenderedCardsSignature = renderSig;

        if (filtered.length === 0) {
            container.innerHTML = `<div class="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-slate-500 text-xs space-y-1"><div class="text-2xl">📭</div><div class="font-bold">ไม่พบรายการใบงานในหมวดที่เลือก</div></div>`;
            return;
        }

        const cardsHtml = visibleItems.map(item => {
            const jk = item[kf];
            const safeKey = escJsAttr(jk);
            const rep = getEffectiveJobReport(item, jk, closedReg);
            const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
            const isTraveling = !isDone && Boolean(item.techNav);
            const urg = getJobUrgencyInfo(item, jobType);
            const sh = getEffectiveJobShift(item);
            const dateDisp = getJobDateDisplay(item);
            const grpBadge = isAdmin ? `<span class="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-bold">🏢 ${escapeHtmlStr(normTechGrp(getJobGroupName(item) || 'กฟส.บึง'))}</span>` : '';

            const coord = extractCoordsFromJob(item, jk);
            const rawGpsUrl = normalizeCoordPairToMapsUrl(rep?.fieldGps || item.gps || (coord ? `https://www.google.com/maps?q=${coord.lat},${coord.lon}` : ''));
            const safeGpsAttr = escJsAttr(rawGpsUrl);
            const dialPhone = jobType === 'outage' ? extractDialablePhone(item.phone) : '';

            const titleHtml = jobType === 'outage'
                ? `${urg.dot} งานที่ ${escapeHtmlStr(item.jobNo || '-')} (กะ ${escapeHtmlStr(sh)}) — ${escapeHtmlStr(item.issueType || '-')}`
                : `${urg.dot} วงจร ${escapeHtmlStr(item.circuit || '-')} สถานี${escapeHtmlStr(item.station || '-')} (${escapeHtmlStr(item.system || '-')})`;

            const nearTech = (!isDone && !isTraveling) ? findNearestTechForJob(item) : null;
            const nearBanner = nearTech
                ? `<div class="p-2 rounded-xl bg-purple-50 border border-purple-200 text-[11px] text-purple-900 font-semibold flex justify-between items-center"><span>🎯 ช่างใกล้จุดเกิดเหตุ: <b>${escapeHtmlStr(formatTechDisplayName(nearTech.techName))}</b>${nearTech.isMe ? ' (คุณ)' : ''}</span><span class="text-[10px] text-purple-700">~${nearTech.distanceKm} กม. (~${nearTech.durationMin} นาที)</span></div>`
                : '';

            const navBanner = isTraveling
                ? `<div class="realtime-nav-box p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-[11px] space-y-1" data-job-key="${escapeHtmlStr(jk)}" data-job-type="${jobType}">${formatRealtimeNavHtml(item.techNav)}</div>`
                : '';

            const doneBanner = rep
                ? buildCardReportBannerHtml(rep, isDone, activeCatalog)
                : '';

            const photoStripHtml = buildCardPhotoStripHtml(rep);

            const callBtn = dialPhone
                ? `<a href="tel:${escapeHtmlStr(dialPhone)}" class="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1">📞 โทร ${escapeHtmlStr(dialPhone)}</a>`
                : '';

            const mapPinBtn = coord
                ? `<button type="button" onclick="focusJobOnRepairMap('${safeKey}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">📍 ดูจุดบนแผนที่</button>`
                : '';

            const meterBtn = (!isViewer && jobType === 'outage')
                ? `<button type="button" onclick="openTechMeterFormByKey('${safeKey}','outage')" class="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-sm" title="เปิดใบรายงานมิเตอร์ชำรุดพร้อมกรอกข้อมูลอัตโนมัติ">📄 ใบมิเตอร์</button>`
                : '';

            let navActionBtns = '';
            if (!isDone) {
                if (isTraveling) {
                    const extOpen = (rawGpsUrl && /^https?:\/\//i.test(rawGpsUrl))
                        ? `<a href="${escapeHtmlStr(rawGpsUrl)}" target="_blank" rel="noopener noreferrer" class="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-3 rounded-xl text-xs font-bold text-center shadow-sm">🗺️ เปิด Maps นำทาง</a>`
                        : '';
                    const cancelBtn = !isViewer
                        ? `<button type="button" onclick="handleCancelNavigation('${safeKey}','${jobType}')" class="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 py-2 px-3 rounded-xl text-xs font-bold">↩️ ยกเลิกเดินทาง</button>`
                        : '';
                    navActionBtns = `${extOpen}${cancelBtn}`;
                } else {
                    navActionBtns = `<button type="button" onclick="handleStartNavigation('${safeKey}','${jobType}','${safeGpsAttr}')" class="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-3 rounded-xl text-xs font-bold shadow-sm">${isViewer ? '🗺️ เปิดแผนที่' : '🚗 เริ่มเดินทาง & นำทาง'}</button>`;
                }
            }

            const inspectBtn = !isViewer
                ? `<button type="button" onclick="openInspectModal('${safeKey}','${jobType}')" class="flex-1 ${isDone ? 'bg-amber-500 hover:bg-amber-600' : 'bg-teal-600 hover:bg-teal-700'} text-white py-2 px-3 rounded-xl text-xs font-bold shadow-sm">${isDone ? '✏️ แก้ไขผลตรวจ' : '🛠️ แจ้งผลตรวจสอบ'}</button>`
                : '';

            const voiceQuickBtn = (!isDone && !isViewer)
                ? `<button type="button" onclick="quickVoiceCloseJob('${safeKey}','${jobType}', this)" class="bg-rose-600 hover:bg-rose-700 text-white py-2 px-3 rounded-xl text-xs font-bold shadow-sm flex items-center justify-center gap-1 transition">🎙️ พูดปิดงาน</button>`
                : '';

            const reopenBtn = (isDone && !isViewer)
                ? `<button type="button" onclick="reopenClosedJob('${safeKey}','${jobType}')" class="bg-slate-100 hover:bg-rose-50 text-rose-600 border border-rose-200 py-2 px-2.5 rounded-xl text-xs font-bold" title="ย้ายกลับไปงานรอแก้ไข">🔄 เปิดซ้ำ</button>`
                : '';

            const createdMs = getJobCreatedTimeMs(item);
            const slaInfo = !isDone ? formatJobSlaElapsedInfo(createdMs) : null;
            const slaBadgeHtml = slaInfo
                ? `<span class="live-sla-timer-badge inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md border whitespace-nowrap ${slaInfo.cls}" data-sla-start-ms="${createdMs}">${escapeHtmlStr(slaInfo.label)}</span>`
                : '';

            const repeatInfo = detectRepeatOutageHotspot(item, sourceList, jobType);
            const repeatBadgeHtml = repeatInfo.isRepeat
                ? `<span class="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md border bg-rose-50 text-rose-800 border-rose-300 whitespace-nowrap">⚠️ จุดแจ้งซ้ำ ครั้งที่ ${repeatInfo.totalCount7d} ใน 7 วัน (${escapeHtmlStr(repeatInfo.matchReason)})</span>`
                : '';

            const extraInsightsBar = (slaBadgeHtml || repeatBadgeHtml)
                ? `<div class="flex flex-wrap items-center gap-1.5">${repeatBadgeHtml}${slaBadgeHtml}</div>`
                : '';

            return `<div class="bg-white rounded-2xl border border-slate-200 border-l-4 ${urg.borderCls} p-3.5 shadow-sm space-y-2.5">
                <div class="flex justify-between items-start gap-2">
                    <div class="font-bold text-slate-800 text-xs sm:text-sm leading-snug min-w-0 break-words">${titleHtml}</div>
                    <div class="flex items-center gap-1 shrink-0">${grpBadge}<span class="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md whitespace-nowrap">📅 ${escapeHtmlStr(dateDisp)}</span></div>
                </div>
                ${extraInsightsBar}
                <div class="text-xs text-slate-700 whitespace-pre-line break-words [overflow-wrap:anywhere] font-mono bg-slate-50 p-2.5 rounded-xl border border-slate-100">${escapeHtmlStr((item.formattedText || '').split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0])}</div>
                ${nearBanner}
                ${navBanner}
                ${doneBanner}
                ${photoStripHtml}
                <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                    ${callBtn}
                    ${mapPinBtn}
                    ${meterBtn}
                    <button type="button" onclick="copyJobTextFromTech('${safeKey}','${jobType}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-xl text-[11px] font-bold ml-auto">📋 คัดลอก</button>
                </div>
                <div class="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
                    ${voiceQuickBtn}
                    ${navActionBtns}
                    ${inspectBtn}
                    ${reopenBtn}
                </div>
            </div>`;
        }).join('');

        const remainCount = filtered.length - visibleItems.length;
        const loadMoreHtml = remainCount > 0
            ? `<div class="pt-2 pb-4"><button type="button" onclick="loadMoreTechJobCards()" class="w-full py-3 bg-teal-50 hover:bg-teal-100 text-teal-800 border-2 border-teal-300 rounded-2xl text-xs font-extrabold shadow-sm transition">🔽 แสดงใบงานเพิ่มเติมอีก ${Math.min(TECH_CARDS_PAGE_SIZE, remainCount)} รายการ (กำลังแสดง ${visibleItems.length} / ${filtered.length})</button></div>`
            : '';

        container.innerHTML = cardsHtml + loadMoreHtml;
    }

    function copyJobTextFromTech(key, jobType) {
        const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
        const item = JSON.parse(localStorage.getItem(sk) || '[]').find(i => (jobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === key);
        if (item?.formattedText) copyTextToClipboard(item.formattedText, '📋 คัดลอกรายละเอียดใบงานแล้ว!');
    }
    // ===== จบพาทที่ 3.1 / 3 (วางพาทที่ 3.2 ต่อท้ายเพื่อจบไฟล์) =====
        // ===== เริ่มพาทที่ 3.2 / 3 ของไฟล์ tech-jobs.js (v6.9 — วางต่อจากพาทที่ 3.1 จนจบไฟล์) =====
    // ========================================================================
    // 9. โมดอลบันทึกผลตรวจสอบ, ย่อ/อัปโหลด/ลบรูปหน้างานบน Google Drive & พิมพ์ด้วยเสียง
    // ========================================================================
    let currentEditingJobBranch = '';

    function extractPhotoDriveId(photoObj) {
        if (!photoObj || typeof photoObj !== 'object') return '';
        if (photoObj.id && /^[A-Za-z0-9_-]{15,60}$/.test(String(photoObj.id).trim())) {
            return String(photoObj.id).trim();
        }
        const rawUrl = String(photoObj.viewUrl || photoObj.thumbUrl || photoObj.directUrl || '');
        const m = rawUrl.match(/\/d\/([A-Za-z0-9_-]{15,60})|[?&]id=([A-Za-z0-9_-]{15,60})/);
        return m ? (m[1] || m[2] || '') : '';
    }

    async function deletePhotosOnDriveQuietly(fileIds, branchOpt = '') {
        const cleanIds = Array.from(new Set((fileIds || []).map(id => String(id || '').trim()).filter(Boolean)));
        if (cleanIds.length === 0 || isViewerRole() || !navigator.onLine) return;
        const targetGrp = normTechGrp(branchOpt || currentEditingJobBranch || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const { authUser, authToken } = getStoredTechAuthPair();
        let apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
        if (!apiUrl) return;

        const bodyStr = JSON.stringify({
            action: 'deleteJobPhoto',
            group: targetGrp,
            authUser,
            authToken,
            fileIds: cleanIds
        });
        try {
            let res = await fetch(apiUrl, {
                method: 'POST',
                keepalive: true,
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyStr
            });
            let data = await res.json();
            if (handleCloudNodeRoutingSignals(data, targetGrp) === 'wrongNode' && data?.targetApiUrl) {
                apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
                await fetch(apiUrl, {
                    method: 'POST',
                    keepalive: true,
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr
                });
            }
        } catch (e) {}
    }

    function cleanupUnsavedModalPhotos() {
        if (!modalStagedPhotos.length) return;
        const orphanIds = [];
        let targetBr = currentEditingJobBranch;
        modalStagedPhotos.forEach(p => {
            if (!p) return;
            if (p.ownerGroup && !targetBr) targetBr = p.ownerGroup;
            const fid = extractPhotoDriveId(p);
            if (p.uploading) {
                p.aborted = true;
            } else if (fid && !initialModalPhotoIds.has(fid)) {
                orphanIds.push(fid);
            }
        });
        modalStagedPhotos = [];
        if (orphanIds.length > 0) {
            deletePhotosOnDriveQuietly(orphanIds, targetBr);
        }
    }

    // ========================================================================
    // 9.1 ระบบเลือกรหัสพัสดุหลายรายการ, จัดการคลังรหัสพัสดุ & สรุปยอดของที่ใช้ไป
    // ========================================================================
    let modalSelectedMaterials = [];
    let editingCatalogOriginalCode = '';
    let matSummaryPeriod = 'month';
    let hasUserPickedMatSummaryPeriod = false;

    function getMatEngine() {
        return window.PeaTechMaterials || null;
    }

    function getActiveMaterialCatalog() {
        const Mat = getMatEngine();
        if (!Mat) return [];
        const activeBr = getActiveBranchForMaterialCatalog();
        return Mat.loadMaterialCatalog(localStorage, activeBr);
    }

    function getActiveBranchForMaterialCatalog() {
        if (isCurrentUserAdmin()) {
            return normTechGrp(localStorage.getItem('elec_app_current_group') || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        }
        return normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
    }

    function getLocalMaterialCatalogUpdatedAt(branchOpt = '') {
        try {
            const Mat = getMatEngine();
            const br = branchOpt || getActiveBranchForMaterialCatalog();
            const key = (Mat && typeof Mat.getMaterialStorageKey === 'function')
                ? Mat.getMaterialStorageKey(br)
                : 'elec_pea_material_catalog_v1';
            const raw = localStorage.getItem(key);
            if (!raw) return '';
            const parsed = JSON.parse(raw);
            return String(parsed?.updatedAt || '').trim();
        } catch (e) {
            return '';
        }
    }

    function syncMaterialCatalogFromLocationsMap(incomingLocsOpt = null) {
        const Mat = getMatEngine();
        if (!Mat || typeof Mat.mergeMaterialCatalogFromCloudShard !== 'function') return false;
        const activeBr = getActiveBranchForMaterialCatalog();
        const shardKey = `${MAT_CATALOG_LOC_PREFIX}${activeBr}`;
        const sourceMap = (incomingLocsOpt && typeof incomingLocsOpt === 'object') ? incomingLocsOpt : getTechLocationsMap();
        const shardEntry = sourceMap ? sourceMap[shardKey] : null;
        if (!shardEntry) return false;

        const merged = Mat.mergeMaterialCatalogFromCloudShard(shardEntry);
        if (!merged.ok || !Array.isArray(merged.items)) return false;

        const cloudUpd = String(merged.updatedAt || shardEntry.updatedAt || '').trim();
        const localUpd = getLocalMaterialCatalogUpdatedAt(activeBr);
        if (localUpd && cloudUpd && !isTsAfter(cloudUpd, localUpd)) {
            return false;
        }
        try {
            const localTombs = typeof Mat.loadMaterialCatalogTombstones === 'function'
                ? Mat.loadMaterialCatalogTombstones(localStorage, activeBr)
                : { deletedCustomItems: [], deletedCustomKits: [] };
            const cloudDelKitMap = new Map();
            [...(localTombs.deletedCustomKits || []), ...(merged.deletedCustomKits || [])].forEach(t => {
                if (!t || !t.id) return;
                const k = String(t.id).toLowerCase();
                const prev = cloudDelKitMap.get(k);
                if (!prev || (Date.parse(t.updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
                    cloudDelKitMap.set(k, t);
                }
            });
            const cloudDelItemMap = new Map();
            [...(localTombs.deletedCustomItems || []), ...(merged.deletedCustomItems || [])].forEach(t => {
                if (!t || !t.code) return;
                const k = String(t.code).toLowerCase();
                const prev = cloudDelItemMap.get(k);
                if (!prev || (Date.parse(t.updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
                    cloudDelItemMap.set(k, t);
                }
            });

            const existingCustoms = typeof Mat.loadCustomMaterialKits === 'function'
                ? Mat.loadCustomMaterialKits(localStorage, activeBr)
                : [];
            const kitMap = new Map();
            [...existingCustoms, ...(Array.isArray(merged.customKits) ? merged.customKits : [])].forEach(k => {
                if (!k || !k.id) return;
                const lower = String(k.id).toLowerCase();
                const delTomb = cloudDelKitMap.get(lower);
                const kMs = Date.parse(k.updatedAt || '') || 0;
                const dMs = delTomb ? (Date.parse(delTomb.updatedAt || '') || 0) : -1;
                if (delTomb && dMs >= kMs) return;
                const prev = kitMap.get(lower);
                if (!prev || kMs >= (Date.parse(prev.updatedAt || '') || 0)) {
                    kitMap.set(lower, k);
                }
            });

            const filteredMergedItems = merged.items.filter(it => {
                if (!it || it.isDefault) return true;
                const lower = String(it.code || '').toLowerCase();
                return !cloudDelItemMap.has(lower);
            });

            const storageKey = typeof Mat.getMaterialStorageKey === 'function'
                ? Mat.getMaterialStorageKey(activeBr)
                : (Mat.MATERIAL_CATALOG_STORAGE_KEY || 'elec_pea_material_catalog_v1');
            localStorage.setItem(
                storageKey,
                JSON.stringify({
                    version: 2,
                    ownerBranch: activeBr,
                    updatedAt: cloudUpd || new Date().toISOString(),
                    items: filteredMergedItems,
                    customKits: Array.from(kitMap.values()),
                    deletedCustomItems: Array.from(cloudDelItemMap.values()),
                    deletedCustomKits: Array.from(cloudDelKitMap.values())
                })
            );
            renderModalMaterialDropdown();
            renderModalMaterialKitPills();
            if (!document.getElementById('techMaterialCatalogModal')?.classList.contains('hidden')) {
                renderMaterialCatalogList();
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    function pushMaterialCatalogShardNow(itemsOpt = null) {
        const Mat = getMatEngine();
        if (!Mat || isViewerRole() || Core?.simSandbox?.active || typeof Mat.buildMaterialCatalogCloudShard !== 'function') return;
        try {
            const activeBr = getActiveBranchForMaterialCatalog();
            const shardKey = `${MAT_CATALOG_LOC_PREFIX}${activeBr}`;
            const nowIso = getLocalMaterialCatalogUpdatedAt(activeBr) || new Date().toISOString();
            const items = Array.isArray(itemsOpt) ? itemsOpt : getActiveMaterialCatalog();
            const customKits = typeof Mat.loadCustomMaterialKits === 'function'
                ? Mat.loadCustomMaterialKits(localStorage, activeBr)
                : [];
            const tombs = typeof Mat.loadMaterialCatalogTombstones === 'function'
                ? Mat.loadMaterialCatalogTombstones(localStorage, activeBr)
                : null;
            const deltaObj = Mat.buildMaterialCatalogCloudShard(items, nowIso, customKits, tombs);
            const locMap = getTechLocationsMap();
            locMap[shardKey] = {
                name: shardKey,
                username: '',
                group: activeBr,
                isSystemRegistry: true,
                isSystemShard: true,
                isOnline: false,
                gpsDisabled: true,
                lat: null,
                lon: null,
                lastSeenAt: nowIso,
                updatedAt: nowIso,
                recordsJson: JSON.stringify(deltaObj)
            };
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
            dirtyTechLocKeys.add(shardKey);
            localStorage.setItem('elec_tech_has_pending_push', 'true');
            scheduleOfflineQueueBarRefresh();
            pushAllJobsToCloud(true);
        } catch (e) {}
    }

    function persistMaterialCatalog(items, skipCloudPush = false) {
        const Mat = getMatEngine();
        if (!Mat) return null;
        const activeBr = getActiveBranchForMaterialCatalog();
        let res = typeof Mat.saveMaterialCatalogSafe === 'function'
            ? Mat.saveMaterialCatalogSafe(localStorage, items, null, activeBr)
            : { ok: true, items: Mat.saveMaterialCatalog(localStorage, items, activeBr), error: '' };
        if (!res.ok && typeof Core?.cleanTemporaryCacheSafe === 'function') {
            try { Core.cleanTemporaryCacheSafe(); } catch (e) {}
            res = Mat.saveMaterialCatalogSafe(localStorage, items, null, activeBr);
        }
        if (!res.ok) {
            showToast(`⚠️ ${res.error || 'พื้นที่จัดเก็บเต็ม ไม่สามารถบันทึกรหัสพัสดุได้'}`);
            return null;
        }
        renderModalMaterialDropdown();
        renderModalMaterialKitPills();
        renderJobCards(true);

        if (!skipCloudPush) {
            pushMaterialCatalogShardNow(res.items);
        }
        return res.items;
    }

    function renderModalMaterialKitPills() {
        const box = document.getElementById('modalMaterialKitPills');
        const Mat = getMatEngine();
        if (!box || !Mat || typeof Mat.loadMaterialKits !== 'function') return;
        const kits = Mat.loadMaterialKits(localStorage, getActiveBranchForMaterialCatalog());
        const pillsHtml = kits.map(k => {
            const safeId = escJsAttr(k.id);
            const delBtn = !k.isDefault && !isViewerRole()
                ? `<span role="button" tabindex="0" onclick="event.stopPropagation(); removeCustomMaterialKitUI('${safeId}')" title="ลบชุดพัสดุนี้" class="ml-1 text-rose-500 hover:text-rose-700 font-extrabold">×</span>`
                : '';
            return `<button type="button" onclick="applyMaterialKitInInspectModal('${safeId}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-[11px] font-bold shadow-sm transition whitespace-nowrap">${escapeHtmlStr(k.label)}${delBtn}</button>`;
        }).join('');
        const savePresetBtn = !isViewerRole()
            ? `<button type="button" onclick="saveCurrentSelectionAsCustomKit()" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 border border-dashed border-indigo-300 text-[10.5px] font-extrabold transition whitespace-nowrap">➕ บันทึกชุดที่เลือกเป็น Preset</button>`
            : '';
        box.innerHTML = `
            <div class="text-[10.5px] font-bold text-indigo-900/80">🧰 ชุดพัสดุซ่อมด่วน 1-Tap (แตะเพื่อเพิ่มทั้งชุด):</div>
            <div class="flex flex-wrap gap-1.5">${pillsHtml}${savePresetBtn}</div>
        `;
    }

    function applyMaterialKitInInspectModal(kitId) {
        cancelVoiceAutoSubmit();
        const Mat = getMatEngine();
        if (!Mat || typeof Mat.loadMaterialKits !== 'function' || typeof Mat.applyMaterialKitToSelection !== 'function') return;
        const kits = Mat.loadMaterialKits(localStorage, getActiveBranchForMaterialCatalog());
        const kit = kits.find(k => String(k.id) === String(kitId));
        if (!kit) return;
        const applied = Mat.applyMaterialKitToSelection(modalSelectedMaterials, kit, getActiveMaterialCatalog());
        if (applied.ok) {
            modalSelectedMaterials = applied.items;
            renderModalSelectedMaterialsList();
            showToast(`🧰 เพิ่ม ${kit.label} (${kit.items.length} รายการ) แล้ว`);
        }
    }

    function saveCurrentSelectionAsCustomKit() {
        cancelVoiceAutoSubmit();
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const Mat = getMatEngine();
        if (!Mat || typeof Mat.saveCustomMaterialKit !== 'function') return;
        const cleanSel = Mat.normalizeSelectedMaterials(modalSelectedMaterials);
        if (!cleanSel.length) {
            showToast('ℹ️ กรุณาเลือกพัสดุด้านล่างอย่างน้อย 1 รายการก่อนบันทึกเป็นชุด Preset');
            return;
        }
        const rawInputBox = document.getElementById('customKitNamePromptBox');
        if (rawInputBox) {
            rawInputBox.querySelector('input')?.focus();
            return;
        }
        const host = document.getElementById('modalMaterialKitPills');
        if (!host) return;
        const wrap = document.createElement('div');
        wrap.id = 'customKitNamePromptBox';
        wrap.className = 'mt-1.5 p-2 bg-white border border-indigo-300 rounded-xl flex items-center gap-1.5';
        wrap.innerHTML = `
            <input type="text" id="customKitNameDraftInput" placeholder="ตั้งชื่อชุด เช่น ชุดซ่อมสายเมน..." maxlength="45" class="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg">
            <button type="button" onclick="confirmSaveCustomKitName()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded-lg text-[11px] font-extrabold shrink-0">บันทึกชุด</button>
            <button type="button" onclick="document.getElementById('customKitNamePromptBox')?.remove()" class="text-slate-400 hover:text-slate-700 px-1.5 font-bold">✕</button>
        `;
        host.appendChild(wrap);
        document.getElementById('customKitNameDraftInput')?.focus();
    }

    function confirmSaveCustomKitName() {
        const Mat = getMatEngine();
        if (!Mat || typeof Mat.saveCustomMaterialKit !== 'function') return;
        const nameVal = (document.getElementById('customKitNameDraftInput')?.value || '').trim();
        if (!nameVal) {
            showToast('⚠️ กรุณาตั้งชื่อชุดพัสดุ');
            return;
        }
        const res = Mat.saveCustomMaterialKit(localStorage, { label: nameVal, items: modalSelectedMaterials }, getActiveBranchForMaterialCatalog());
        if (!res.ok) {
            showToast(`⚠️ ${res.error || 'บันทึกชุดพัสดุไม่สำเร็จ'}`);
            return;
        }
        document.getElementById('customKitNamePromptBox')?.remove();
        renderModalMaterialKitPills();
        pushMaterialCatalogShardNow(res.items);
        showToast(`✅ บันทึกชุดพัสดุ "${res.kit.label}" ซิงค์เข้าสาขาแล้ว`);
    }

    function removeCustomMaterialKitUI(kitId) {
        cancelVoiceAutoSubmit();
        if (isViewerRole()) return;
        const Mat = getMatEngine();
        if (!Mat || typeof Mat.deleteCustomMaterialKit !== 'function') return;
        const res = Mat.deleteCustomMaterialKit(localStorage, kitId, getActiveBranchForMaterialCatalog());
        if (res.ok) {
            renderModalMaterialKitPills();
            pushMaterialCatalogShardNow(res.items);
            showToast('🗑️ ลบชุดพัสดุที่สร้างเองแล้ว');
        }
    }

    function composeModalLiveActionTaken() {
        const rawNote = (document.getElementById('techActionInput')?.value || '').trim();
        const Mat = getMatEngine();
        if (!Mat) return rawNote;
        return Mat.composeActionTakenWithMaterials(rawNote, modalSelectedMaterials, false);
    }

    function buildCardReportBannerHtml(rep, isDone, catalogOpt = null) {
        const Mat = getMatEngine();
        const cat = Array.isArray(catalogOpt) ? catalogOpt : getActiveMaterialCatalog();
        const extracted = Mat ? Mat.extractMaterialsAndNoteFromReport(rep, cat) : { note: rep?.actionTaken || '', materials: [] };
        const displayNote = extracted.note || (extracted.materials.length > 0 ? 'ดำเนินการแก้ไขและใช้อุปกรณ์พัสดุหน้างาน' : (rep?.actionTaken || '-'));
        const matBadgesHtml = extracted.materials.length > 0
            ? `<div class="pt-1 mt-1 border-t ${isDone ? 'border-emerald-200/80' : 'border-amber-200/80'} space-y-1">
                <div class="font-bold text-[10px] ${isDone ? 'text-emerald-800' : 'text-amber-800'}">📦 พัสดุที่ใช้ (${extracted.materials.length} รายการ):</div>
                <div class="flex flex-wrap gap-1">
                    ${extracted.materials.map(m => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 border ${isDone ? 'border-emerald-300 text-emerald-950' : 'border-amber-300 text-amber-950'} text-[10px] font-semibold shadow-sm"><code class="font-mono font-bold text-indigo-700">${escapeHtmlStr(m.code)}</code><span>${escapeHtmlStr(m.name)}</span><b class="text-indigo-900">×${escapeHtmlStr(Mat ? Mat.formatMaterialQty(m.qty) : String(m.qty))}</b></span>`).join('')}
                </div>
            </div>`
            : '';

        return `<div class="p-2.5 rounded-xl border ${isDone ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'} text-[11px] space-y-0.5">
            <div class="font-bold flex justify-between items-center"><span>${isDone ? '✅' : '🔧'} ${escapeHtmlStr(rep.status)}</span><span class="text-[10px]">⏰ ${escapeHtmlStr(rep.finishTime || '-')}</span></div>
            <div>🔍 สาเหตุจริง: <b>${escapeHtmlStr(rep.realCause || '-')}</b></div>
            <div>🛠️ การแก้ไข: ${escapeHtmlStr(displayNote)}</div>
            ${matBadgesHtml}
            <div class="text-[10px] opacity-80">👷 ผู้ตรวจสอบ: ${escapeHtmlStr(formatTechDisplayName(rep.inspector || '-'))}</div>
        </div>`;
    }

    function buildArchiveMaterialSheetAoA(outDone, fltDone, closedReg, branchName) {
        const Mat = getMatEngine();
        if (!Mat) return [];
        const records = [];
        (outDone || []).forEach(o => {
            const rep = getEffectiveJobReport(o, o.dateTimeSaved, closedReg);
            const ext = Mat.extractMaterialsAndNoteFromReport(rep);
            if (!ext.materials.length) return;
            const dateDisp = getJobDateDisplay(o);
            records.push({
                jobKey: o.dateTimeSaved,
                jobType: 'outage',
                jobLabel: `งานที่ ${o.jobNo || '-'} กะ ${getEffectiveJobShift(o)}`,
                dateDisplay: dateDisp,
                dateIso: Mat.thaiSlashOrAnyDateToIso(dateDisp),
                shift: getEffectiveJobShift(o),
                inspector: formatTechDisplayName(rep?.inspector || '-'),
                branch: branchName,
                materials: ext.materials
            });
        });
        (fltDone || []).forEach(f => {
            const rep = getEffectiveJobReport(f, f.timestamp, closedReg);
            const ext = Mat.extractMaterialsAndNoteFromReport(rep);
            if (!ext.materials.length) return;
            const dateDisp = getJobDateDisplay(f);
            records.push({
                jobKey: f.timestamp,
                jobType: 'fault',
                jobLabel: `วงจร ${f.circuit || '-'} สถานี${f.station || '-'}`,
                dateDisplay: dateDisp,
                dateIso: Mat.thaiSlashOrAnyDateToIso(dateDisp),
                shift: getEffectiveJobShift(f),
                inspector: formatTechDisplayName(rep?.inspector || '-'),
                branch: branchName,
                materials: ext.materials
            });
        });
        const summary = Mat.buildMaterialUsageSummary(records, { period: 'all', branchLabel: branchName }, getActiveMaterialCatalog());
        return [summary.summaryHeaders, ...summary.summaryRows];
    }

    function renderModalMaterialDropdown(preferredCode = '') {
        const sel = document.getElementById('techMatSelectDropdown');
        if (!sel) return;
        const Mat = getMatEngine();
        const searchInp = document.getElementById('techMatSearchInput');
        const clearBtn = document.getElementById('clearTechMatSearchBtn');
        const query = (searchInp?.value || '').trim();
        if (clearBtn) clearBtn.classList.toggle('hidden', !query);

        const catalog = getActiveMaterialCatalog();
        const filtered = Mat ? Mat.filterMaterialCatalog(catalog, query) : catalog;
        const prevVal = preferredCode || sel.value || '';

        if (!filtered.length) {
            sel.innerHTML = `<option value="">-- ไม่พบรหัสพัสดุที่ตรงคำค้น (กด ⚙️ จัดการรหัสพัสดุ เพื่อเพิ่มใหม่) --</option>`;
            return;
        }

        const headerOpt = query
            ? `<option value="" disabled>🔍 พบพัสดุที่ตรงคำค้น ${filtered.length} รายการ</option>`
            : `<option value="">-- แตะเลือกรายการของ / รหัสพัสดุ (${filtered.length} รายการ) --</option>`;

        sel.innerHTML = headerOpt + filtered.map(item =>
            `<option value="${escapeHtmlStr(item.code)}">[${escapeHtmlStr(item.code)}] ${escapeHtmlStr(item.name)}</option>`
        ).join('');

        if (prevVal && filtered.some(it => it.code === prevVal)) {
            sel.value = prevVal;
        } else if (query && filtered.length > 0) {
            sel.value = filtered[0].code;
        } else {
            sel.value = '';
        }
    }

    function onTechMatSearchInput() {
        cancelVoiceAutoSubmit();
        renderModalMaterialDropdown();
    }

    function clearTechMatSearch() {
        cancelVoiceAutoSubmit();
        const inp = document.getElementById('techMatSearchInput');
        if (inp) inp.value = '';
        renderModalMaterialDropdown();
    }

    function adjustDraftMaterialQty(delta) {
        cancelVoiceAutoSubmit();
        const inp = document.getElementById('techMatQtyInput');
        if (!inp) return;
        const cur = parseFloat(inp.value);
        const base = Number.isFinite(cur) && cur > 0 ? cur : 1;
        const next = Math.max(1, Math.round((base + delta) * 100) / 100);
        inp.value = String(next);
    }

    function renderModalSelectedMaterialsList() {
        const Mat = getMatEngine();
        const badge = document.getElementById('techSelectedMatCountBadge');
        const listEl = document.getElementById('techSelectedMaterialsList');
        modalSelectedMaterials = Mat ? Mat.normalizeSelectedMaterials(modalSelectedMaterials) : modalSelectedMaterials;

        if (badge) {
            badge.textContent = `${modalSelectedMaterials.length} รายการ`;
        }
        saveCurrentInspectModalDraft();
        saveCurrentInspectModalDraft();
        if (!listEl) return;

        if (!modalSelectedMaterials.length) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-500 bg-white/75 border border-dashed border-indigo-200 rounded-xl px-3 py-2 text-center">ยังไม่ได้เลือกรายการพัสดุ (เลือกได้หลายตัวเลือก หรือเว้นว่างหากไม่ได้ใช้อุปกรณ์)</div>`;
            return;
        }

        listEl.innerHTML = modalSelectedMaterials.map(m => {
            const safeCodeJs = escJsAttr(m.code);
            const qtyStr = Mat ? Mat.formatMaterialQty(m.qty) : String(m.qty);
            return `<div class="p-2 bg-white border border-indigo-200 rounded-xl shadow-sm flex items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                    <div class="font-mono text-[10px] font-extrabold text-indigo-700">${escapeHtmlStr(m.code)}</div>
                    <div class="text-xs font-bold text-slate-800 break-words leading-snug">${escapeHtmlStr(m.name)}</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" onclick="stepModalMaterialQty('${safeCodeJs}', -1)" aria-label="ลดจำนวน ${escapeHtmlStr(m.name)}" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">−</button>
                    <input type="number" value="${escapeHtmlStr(qtyStr)}" min="0.1" step="any" aria-label="จำนวน ${escapeHtmlStr(m.name)}" onchange="setModalMaterialQty('${safeCodeJs}', this.value)" class="w-14 px-1.5 py-1 text-xs font-extrabold text-center border border-slate-300 rounded-lg bg-slate-50">
                    <button type="button" onclick="stepModalMaterialQty('${safeCodeJs}', 1)" aria-label="เพิ่มจำนวน ${escapeHtmlStr(m.name)}" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">+</button>
                    <button type="button" onclick="removeModalSelectedMaterial('${safeCodeJs}')" aria-label="ลบรายการ ${escapeHtmlStr(m.name)}" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 font-extrabold text-xs transition">✕</button>
                </div>
            </div>`;
        }).join('');
    }

    function addSelectedMaterialToModal() {
        cancelVoiceAutoSubmit();
        const Mat = getMatEngine();
        if (!Mat) return;
        const sel = document.getElementById('techMatSelectDropdown');
        const qtyInp = document.getElementById('techMatQtyInput');
        const code = (sel?.value || '').trim();
        if (!code) {
            showToast('⚠️ กรุณาเลือกรายการของ / รหัสพัสดุก่อนกดเพิ่ม');
            sel?.focus();
            return;
        }
        const qty = Mat.roundMaterialQty(qtyInp?.value);
        if (qty === null) {
            showToast('⚠️ กรุณาระบุจำนวนมากกว่า 0');
            qtyInp?.focus();
            return;
        }
        const catalog = getActiveMaterialCatalog();
        const found = catalog.find(it => it.code.toLowerCase() === code.toLowerCase());
        if (!found) {
            showToast('⚠️ ไม่พบรหัสพัสดุที่เลือกในคลัง');
            return;
        }
        const res = Mat.upsertSelectedMaterial(modalSelectedMaterials, found, qty);
        if (!res.ok) {
            showToast(`⚠️ ${res.error}`);
            return;
        }
        modalSelectedMaterials = res.items;
        if (qtyInp) qtyInp.value = '1';
        renderModalSelectedMaterialsList();
        showToast(`➕ เพิ่ม [${found.code}] ${found.name} × ${Mat.formatMaterialQty(qty)}`);
    }

    function stepModalMaterialQty(code, delta) {
        cancelVoiceAutoSubmit();
        const Mat = getMatEngine();
        if (!Mat) return;
        const target = modalSelectedMaterials.find(it => it.code.toLowerCase() === String(code || '').toLowerCase());
        if (!target) return;
        const nextQty = Math.round((target.qty + delta) * 100) / 100;
        if (nextQty <= 0) {
            modalSelectedMaterials = Mat.removeSelectedMaterial(modalSelectedMaterials, code);
        } else {
            modalSelectedMaterials = Mat.setSelectedMaterialQty(modalSelectedMaterials, code, nextQty);
        }
        renderModalSelectedMaterialsList();
    }

    function setModalMaterialQty(code, rawVal) {
        cancelVoiceAutoSubmit();
        const Mat = getMatEngine();
        if (!Mat) return;
        const parsed = parseFloat(String(rawVal ?? '').trim());
        if (!Number.isFinite(parsed) || parsed <= 0) {
            modalSelectedMaterials = Mat.removeSelectedMaterial(modalSelectedMaterials, code);
            renderModalSelectedMaterialsList();
            showToast('🗑️ นำรายการพัสดุออกเนื่องจากระบุจำนวนเป็น 0');
            return;
        }
        modalSelectedMaterials = Mat.setSelectedMaterialQty(modalSelectedMaterials, code, parsed);
        renderModalSelectedMaterialsList();
    }

    function removeModalSelectedMaterial(code) {
        cancelVoiceAutoSubmit();
        const Mat = getMatEngine();
        if (!Mat) return;
        modalSelectedMaterials = Mat.removeSelectedMaterial(modalSelectedMaterials, code);
        renderModalSelectedMaterialsList();
    }

    // ---- Modal จัดการคลังรหัสพัสดุ (เพิ่ม / แก้ไข / ลบ / คืนค่าเริ่มต้น) ----
    function ensureMaterialCatalogModalCreated() {
        let modal = document.getElementById('techMaterialCatalogModal');
        if (modal) return modal;
        modal = document.createElement('div');
        modal.id = 'techMaterialCatalogModal';
        modal.className = 'fixed inset-0 bg-slate-950/65 hidden z-[1360] flex items-center justify-center p-3 backdrop-blur-sm';
        modal.onclick = e => { if (e.target === modal) closeMaterialCatalogModal(); };
        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh] border border-slate-200">
                <div class="px-4 py-3 bg-gradient-to-r from-indigo-700 to-violet-700 text-white flex justify-between items-center">
                    <h3 class="font-bold text-sm flex items-center gap-1.5">⚙️ จัดการรายการของและรหัสพัสดุ กฟภ.</h3>
                    <button type="button" aria-label="ปิดหน้าต่างจัดการรหัสพัสดุ" onclick="closeMaterialCatalogModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button>
                </div>

                <div class="p-4 space-y-3 overflow-y-auto flex-1 bg-slate-50 text-xs">
                    <div id="matCatFormBox" class="p-3 bg-white border-2 border-indigo-200 rounded-2xl space-y-2.5 shadow-sm">
                        <div class="flex items-center justify-between gap-2">
                            <span id="matCatFormModeLabel" class="font-extrabold text-indigo-900">➕ เพิ่มรายการของ / รหัสพัสดุใหม่</span>
                            <button type="button" id="matCatCancelEditBtn" onclick="cancelEditMaterialCatalogItem()" class="hidden text-[11px] font-bold text-rose-600 hover:underline">✕ ยกเลิกการแก้ไข</button>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-5 gap-2">
                            <div class="sm:col-span-2">
                                <label for="matCatCodeInput" class="block text-[11px] font-bold text-slate-600 mb-0.5">รหัสพัสดุ</label>
                                <input type="text" id="matCatCodeInput" placeholder="เช่น 1-04-003-0015" class="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl">
                            </div>
                            <div class="sm:col-span-3">
                                <label for="matCatNameInput" class="block text-[11px] font-bold text-slate-600 mb-0.5">รายการอุปกรณ์</label>
                                <input type="text" id="matCatNameInput" placeholder="เช่น ฟิวส์แรงสูง 125 แอมป์..." onkeydown="if(event.key==='Enter'){ event.preventDefault(); saveMaterialCatalogForm(); }" class="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl">
                            </div>
                        </div>
                        <button type="button" id="matCatSubmitBtn" onclick="saveMaterialCatalogForm()" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-2 rounded-xl shadow-sm transition text-xs">➕ เพิ่มลงรายการรหัสพัสดุ</button>
                    </div>

                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex-1 min-w-[180px]">
                            <input type="text" id="matCatFilterInput" oninput="renderMaterialCatalogList()" aria-label="ค้นหารหัสพัสดุในคลัง" placeholder="🔍 ค้นหารหัสพัสดุ หรือ ชื่ออุปกรณ์ในคลัง..." class="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl">
                        </div>
                        <div class="flex items-center gap-1.5">
                            <span id="matCatTotalCountBadge" class="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-xl">0 รายการ</span>
                            <button type="button" onclick="confirmRestoreDefaultMaterials()" class="text-[11px] bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-1 rounded-xl font-bold transition">♻️ คืนค่าเริ่มต้น</button>
                        </div>
                    </div>

                    <div id="matCatItemsContainer" class="space-y-1.5 max-h-[42vh] overflow-y-auto pr-0.5"></div>
                </div>

                <div class="p-3 bg-white border-t flex justify-end">
                    <button type="button" onclick="closeMaterialCatalogModal()" class="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold transition">เสร็จสิ้น / ปิดหน้าต่าง</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        return modal;
    }

    function openMaterialCatalogModal() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const modal = ensureMaterialCatalogModalCreated();
        cancelEditMaterialCatalogItem();
        const filterInp = document.getElementById('matCatFilterInput');
        if (filterInp) filterInp.value = '';
        renderMaterialCatalogList();
        modal.classList.remove('hidden');
    }

    function closeMaterialCatalogModal() {
        editingCatalogOriginalCode = '';
        document.getElementById('techMaterialCatalogModal')?.classList.add('hidden');
        renderModalMaterialDropdown();
        renderJobCards(true);
        const sumModal = document.getElementById('techMaterialSummaryModal');
        if (sumModal && !sumModal.classList.contains('hidden')) {
            refreshMaterialSummaryView();
        }
    }

    function startEditMaterialCatalogItem(code) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const catalog = getActiveMaterialCatalog();
        const target = catalog.find(it => it.code.toLowerCase() === String(code || '').toLowerCase());
        if (!target) return;
        editingCatalogOriginalCode = target.code;
        const codeInp = document.getElementById('matCatCodeInput');
        const nameInp = document.getElementById('matCatNameInput');
        const modeLbl = document.getElementById('matCatFormModeLabel');
        const cancelBtn = document.getElementById('matCatCancelEditBtn');
        const submitBtn = document.getElementById('matCatSubmitBtn');

        if (codeInp) codeInp.value = target.code;
        if (nameInp) { nameInp.value = target.name; nameInp.focus(); }
        if (modeLbl) modeLbl.textContent = `✏️ แก้ไขรายการพัสดุ (${target.code})`;
        if (cancelBtn) cancelBtn.classList.remove('hidden');
        if (submitBtn) {
            submitBtn.textContent = '������ บันทึกการแก้ไขรหัสพัสดุ';
            submitBtn.className = 'w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold py-2 rounded-xl shadow-sm transition text-xs';
        }
    }

    function cancelEditMaterialCatalogItem() {
        editingCatalogOriginalCode = '';
        const codeInp = document.getElementById('matCatCodeInput');
        const nameInp = document.getElementById('matCatNameInput');
        const modeLbl = document.getElementById('matCatFormModeLabel');
        const cancelBtn = document.getElementById('matCatCancelEditBtn');
        const submitBtn = document.getElementById('matCatSubmitBtn');

        if (codeInp) codeInp.value = '';
        if (nameInp) nameInp.value = '';
        if (modeLbl) modeLbl.textContent = '➕ เพิ่มรายการของ / รหัสพัสดุใหม่';
        if (cancelBtn) cancelBtn.classList.add('hidden');
        if (submitBtn) {
            submitBtn.textContent = '➕ เพิ่มลงรายการรหัสพัสดุ';
            submitBtn.className = 'w-full bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-2 rounded-xl shadow-sm transition text-xs';
        }
    }

    function saveMaterialCatalogForm() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const Mat = getMatEngine();
        if (!Mat) return;
        const code = (document.getElementById('matCatCodeInput')?.value || '').trim();
        const name = (document.getElementById('matCatNameInput')?.value || '').trim();
        const catalog = getActiveMaterialCatalog();

        if (editingCatalogOriginalCode) {
            const origCode = editingCatalogOriginalCode;
            const res = Mat.updateMaterialCatalogItem(catalog, origCode, { code, name });
            if (!res.ok) {
                showToast(`⚠️ ${res.error}`);
                return;
            }
            if (!persistMaterialCatalog(res.items)) return;
            modalSelectedMaterials = modalSelectedMaterials.map(m =>
                m.code.toLowerCase() === origCode.toLowerCase()
                    ? { ...m, code: res.item.code, name: res.item.name }
                    : m
            );
            renderModalSelectedMaterialsList();
            renderModalMaterialDropdown(res.item.code);
            cancelEditMaterialCatalogItem();
            renderMaterialCatalogList();
            showToast(`✅ อัปเดตรหัสพัสดุ [${res.item.code}] เรียบร้อย`);
        } else {
            const res = Mat.addMaterialCatalogItem(catalog, { code, name });
            if (!res.ok) {
                showToast(`⚠️ ${res.error}`);
                return;
            }
            if (!persistMaterialCatalog(res.items)) return;
            renderModalMaterialDropdown(res.item.code);
            cancelEditMaterialCatalogItem();
            renderMaterialCatalogList();
            showToast(`✅ เพิ่มรหัสพัสดุ [${res.item.code}] ${res.item.name} เรียบร้อย`);
        }
    }

    function removeMaterialCatalogItemUI(code) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const Mat = getMatEngine();
        if (!Mat) return;
        const catalog = getActiveMaterialCatalog();
        const res = Mat.deleteMaterialCatalogItem(catalog, code);
        if (!res.ok) return;
        if (!persistMaterialCatalog(res.items)) return;
        if (editingCatalogOriginalCode && editingCatalogOriginalCode.toLowerCase() === String(code || '').toLowerCase()) {
            cancelEditMaterialCatalogItem();
        }
        renderMaterialCatalogList();
        showToast(`🗑️ ลบรหัสพัสดุ [${res.removed.code}] แล้ว`);
    }

    function confirmRestoreDefaultMaterials() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const Mat = getMatEngine();
        if (!Mat) return;
        showCustomConfirm(
            'ต้องการคืนค่ารายการรหัสพัสดุมาตรฐาน กฟภ. ทั้ง 65 รายการใช่หรือไม่?\n(รายการรหัสพัสดุใหม่ที่คุณเคยเพิ่มเองจะยังคงอยู่ครบ)',
            () => {
                const restored = Mat.restoreDefaultMaterialCatalog(getActiveMaterialCatalog());
                if (!persistMaterialCatalog(restored)) return;
                cancelEditMaterialCatalogItem();
                renderMaterialCatalogList();
                showToast('♻️ คืนค่ารายการรหัสพัสดุมาตรฐานเรียบร้อย');
            },
            '♻️ คืนค่ารหัสพัสดุมาตรฐาน'
        );
    }

    function renderMaterialCatalogList() {
        const container = document.getElementById('matCatItemsContainer');
        const countBadge = document.getElementById('matCatTotalCountBadge');
        if (!container) return;
        const Mat = getMatEngine();
        const catalog = getActiveMaterialCatalog();
        const q = (document.getElementById('matCatFilterInput')?.value || '').trim();
        const filtered = Mat ? Mat.filterMaterialCatalog(catalog, q) : catalog;

        if (countBadge) {
            countBadge.textContent = q ? `พบ ${filtered.length} / ${catalog.length} รายการ` : `ทั้งหมด ${catalog.length} รายการ`;
        }

        if (!filtered.length) {
            container.innerHTML = `<div class="p-6 text-center text-slate-400 bg-white rounded-xl border border-dashed border-slate-300">ไม่พบรายการพัสดุที่ตรงคำค้นหา</div>`;
            return;
        }

        container.innerHTML = filtered.map(item => {
            const safeJs = escJsAttr(item.code);
            const customTag = !item.isDefault
                ? `<span class="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded">เพิ่มใหม่</span>`
                : '';
            return `<div class="p-2.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2 hover:border-indigo-300 transition">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <code class="font-mono text-[11px] font-extrabold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">${escapeHtmlStr(item.code)}</code>
                        ${customTag}
                    </div>
                    <div class="text-xs font-bold text-slate-800 mt-0.5 break-words">${escapeHtmlStr(item.name)}</div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" onclick="startEditMaterialCatalogItem('${safeJs}')" aria-label="แก้ไข ${escapeHtmlStr(item.code)}" class="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold">✏️ แก้ไข</button>
                    <button type="button" onclick="removeMaterialCatalogItemUI('${safeJs}')" aria-label="ลบ ${escapeHtmlStr(item.code)}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 text-[11px] font-bold transition">🗑️ ลบ</button>
                </div>
            </div>`;
        }).join('');
    }

    // ---- Modal สรุปรายการของและรหัสพัสดุที่ใช้ไป (Material Usage Summary) ----
    function collectVisibleMaterialJobRecords() {
        const Mat = getMatEngine();
        if (!Mat) return [];
        const delReg = getDeletedJobsRegistry();
        const closedReg = readClosedReg();
        const records = [];

        const rawOutages = JSON.parse(localStorage.getItem('elecReportsComplete_all') || '[]')
            .filter(i => i?.dateTimeSaved && !delReg[i.dateTimeSaved] && isJobVisibleInCurrentTechView(i));
        rawOutages.forEach(item => {
            const rep = getEffectiveJobReport(item, item.dateTimeSaved, closedReg);
            if (!rep) return;
            const ext = Mat.extractMaterialsAndNoteFromReport(rep);
            if (!ext.materials.length) return;
            const dateDisplay = getJobDateDisplay(item);
            const sh = getEffectiveJobShift(item);
            records.push({
                jobKey: item.dateTimeSaved,
                jobType: 'outage',
                jobLabel: `งานที่ ${item.jobNo || '-'} (กะ ${sh})`,
                dateDisplay,
                dateIso: Mat.thaiSlashOrAnyDateToIso(dateDisplay),
                shift: sh,
                inspector: formatTechDisplayName(rep.inspector || '-'),
                branch: normTechGrp(getJobGroupName(item) || 'กฟส.บึง') || 'กฟส.บึง',
                status: rep.status || '',
                materials: ext.materials
            });
        });

        const rawFaults = JSON.parse(localStorage.getItem('fault_reports_all') || '[]')
            .filter(i => i?.timestamp && !delReg[i.timestamp] && isJobVisibleInCurrentTechView(i));
        rawFaults.forEach(item => {
            const rep = getEffectiveJobReport(item, item.timestamp, closedReg);
            if (!rep) return;
            const ext = Mat.extractMaterialsAndNoteFromReport(rep);
            if (!ext.materials.length) return;
            const dateDisplay = getJobDateDisplay(item);
            const sh = getEffectiveJobShift(item);
            records.push({
                jobKey: item.timestamp,
                jobType: 'fault',
                jobLabel: `วงจร ${item.circuit || '-'} สถานี${item.station || '-'}`,
                dateDisplay,
                dateIso: Mat.thaiSlashOrAnyDateToIso(dateDisplay),
                shift: sh,
                inspector: formatTechDisplayName(rep.inspector || '-'),
                branch: normTechGrp(getJobGroupName(item) || 'กฟส.บึง') || 'กฟส.บึง',
                status: rep.status || '',
                materials: ext.materials
            });
        });

        return records;
    }

    function getCurrentMaterialSummaryBranchLabel() {
        if (isCurrentUserAdmin()) {
            const sel = normTechGrp(localStorage.getItem('elec_app_current_group') || '');
            return sel || 'รวมทุกสาขา';
        }
        return normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
    }

    function ensureMaterialSummaryModalCreated() {
        let modal = document.getElementById('techMaterialSummaryModal');
        if (modal) return modal;
        const todayIso = getShiftCycleTodayIso();
        const curYm = todayIso.slice(0, 7);

        modal = document.createElement('div');
        modal.id = 'techMaterialSummaryModal';
        modal.className = 'fixed inset-0 bg-slate-950/65 hidden z-[1320] flex items-center justify-center p-3 backdrop-blur-sm';
        modal.onclick = e => { if (e.target === modal) closeMaterialSummaryModal(); };
        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh] border border-slate-200">
                <div class="px-4 py-3 bg-gradient-to-r from-emerald-700 to-teal-600 text-white flex justify-between items-center gap-2">
                    <div class="min-w-0">
                        <h3 class="font-bold text-sm flex items-center gap-1.5">📦 สรุปรายการของและรหัสพัสดุที่ใช้ไป</h3>
                        <p id="matSumBranchSubtitle" class="text-[11px] text-emerald-100 truncate">🏢 กฟส.บึง</p>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" id="matSumManageCatalogBtn" onclick="openMaterialCatalogModal()" class="bg-white/20 hover:bg-white/30 text-white px-2.5 py-1 rounded-xl text-[11px] font-bold transition">⚙️ จัดการพัสดุ</button>
                        <button type="button" aria-label="ปิดหน้าต่างสรุปพัสดุที่ใช้" onclick="closeMaterialSummaryModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none px-1">&times;</button>
                    </div>
                </div>

                <div class="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 bg-slate-50 text-xs">
                    <div class="grid grid-cols-5 gap-1 bg-white p-1 rounded-xl border border-slate-200" role="group" aria-label="เลือกช่วงเวลาสรุปพัสดุ">
                        <button type="button" id="matSumTab-today" onclick="setMaterialSummaryPeriod('today')" class="py-1.5 px-1 rounded-lg text-[11px] font-bold transition">วันนี้</button>
                        <button type="button" id="matSumTab-7d" onclick="setMaterialSummaryPeriod('7d')" class="py-1.5 px-1 rounded-lg text-[11px] font-bold transition">7 วัน</button>
                        <button type="button" id="matSumTab-month" onclick="setMaterialSummaryPeriod('month')" class="py-1.5 px-1 rounded-lg text-[11px] font-bold transition">รายเดือน</button>
                        <button type="button" id="matSumTab-custom" onclick="setMaterialSummaryPeriod('custom')" class="py-1.5 px-1 rounded-lg text-[11px] font-bold transition">เลือกวัน</button>
                        <button type="button" id="matSumTab-all" onclick="setMaterialSummaryPeriod('all')" class="py-1.5 px-1 rounded-lg text-[11px] font-bold transition">ทั้งหมด</button>
                    </div>

                    <div id="matSumMonthPickerRow" class="hidden bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                        <label for="matSumMonthInput" class="font-bold text-slate-700 shrink-0">🗓️ เลือกเดือน:</label>
                        <input type="month" id="matSumMonthInput" value="${escapeHtmlStr(curYm)}" onchange="refreshMaterialSummaryView()" class="px-3 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-slate-50">
                    </div>

                    <div id="matSumCustomRangeRow" class="hidden bg-white p-2.5 rounded-xl border border-slate-200 grid grid-cols-2 gap-2">
                        <div>
                            <label for="matSumStartInput" class="block text-[10px] font-bold text-slate-600 mb-0.5">ตั้งแต่วันที่</label>
                            <input type="date" id="matSumStartInput" value="${escapeHtmlStr(todayIso)}" onchange="refreshMaterialSummaryView()" class="w-full px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-slate-50">
                        </div>
                        <div>
                            <label for="matSumEndInput" class="block text-[10px] font-bold text-slate-600 mb-0.5">ถึงวันที่</label>
                            <input type="date" id="matSumEndInput" value="${escapeHtmlStr(todayIso)}" onchange="refreshMaterialSummaryView()" class="w-full px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-slate-50">
                        </div>
                    </div>

                    <div class="grid grid-cols-3 gap-1.5">
                        <select id="matSumJobTypeSelect" aria-label="กรองประเภทงาน" onchange="refreshMaterialSummaryView()" class="min-w-0 px-1.5 py-1.5 text-[11px] font-bold bg-white border border-slate-200 rounded-xl text-slate-700">
                            <option value="all">📋 ทุกประเภท</option>
                            <option value="outage">📞 ไฟขัดข้อง</option>
                            <option value="fault">🚨 สถานี TR/TL</option>
                        </select>
                        <select id="matSumShiftSelect" aria-label="กรองกะปฏิบัติงาน" onchange="refreshMaterialSummaryView()" class="min-w-0 px-1.5 py-1.5 text-[11px] font-bold bg-white border border-slate-200 rounded-xl text-slate-700">
                            <option value="all">🕒 ทุกกะ</option>
                            <option value="1">🌅 กะ 1</option>
                            <option value="2">☀️ กะ 2</option>
                            <option value="3">🌙 กะ 3</option>
                        </select>
                        <select id="matSumSortSelect" aria-label="เรียงลำดับรายการพัสดุ" onchange="refreshMaterialSummaryView()" class="min-w-0 px-1.5 py-1.5 text-[11px] font-bold bg-white border border-slate-200 rounded-xl text-slate-700">
                            <option value="qty_desc">🔥 ใช้มากสุด</option>
                            <option value="code">🔢 เรียงรหัส</option>
                        </select>
                    </div>

                    <input type="text" id="matSumKeywordInput" oninput="refreshMaterialSummaryView()" aria-label="ค้นหารหัสพัสดุในหน้าสรุป" placeholder="🔍 ค้นหารหัสพัสดุ, ชื่ออุปกรณ์, เลขงาน หรือชื่อช่าง..." class="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl">

                    <div class="grid grid-cols-3 gap-2 text-center">
                        <div class="p-2.5 bg-white border border-indigo-200 rounded-xl shadow-sm">
                            <div class="text-[10px] font-bold text-slate-500">ชนิดพัสดุที่ใช้</div>
                            <div id="matSumTotalTypes" class="text-lg font-extrabold text-indigo-700">0</div>
                        </div>
                        <div class="p-2.5 bg-white border border-emerald-200 rounded-xl shadow-sm">
                            <div class="text-[10px] font-bold text-slate-500">จำนวนรวมทั้งหมด</div>
                            <div id="matSumTotalUnits" class="text-lg font-extrabold text-emerald-700">0</div>
                        </div>
                        <div class="p-2.5 bg-white border border-amber-200 rounded-xl shadow-sm">
                            <div class="text-[10px] font-bold text-slate-500">จำนวนใบงาน</div>
                            <div id="matSumTotalJobs" class="text-lg font-extrabold text-amber-700">0</div>
                        </div>
                    </div>

                    <div id="matSumListContainer" class="space-y-2"></div>

                    <details class="bg-white border border-slate-200 rounded-xl p-2.5">
                        <summary class="cursor-pointer font-bold text-slate-700 text-[11px]">📄 ดูตัวอย่างข้อความสรุปสำหรับส่งเบิก / ส่ง LINE</summary>
                        <pre id="matSumPreviewText" class="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono whitespace-pre-wrap break-words text-slate-700 max-h-40 overflow-y-auto"></pre>
                    </details>
                </div>

                <div class="p-3 bg-white border-t grid grid-cols-3 gap-2">
                    <button type="button" onclick="copyMaterialSummaryToClipboard()" class="bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-2.5 px-2 rounded-xl shadow-sm text-xs transition text-center">📋 คัดลอกสรุป</button>
                    <a id="matSumLineShareAnchor" href="https://line.me/R/share?text=" onclick="onMaterialSummaryLineShareClick()" target="_blank" rel="noopener noreferrer" class="bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-2 rounded-xl shadow-sm text-xs transition text-center flex items-center justify-center">💬 ส่งเข้า LINE</a>
                    <button type="button" onclick="exportMaterialSummaryFile()" class="bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold py-2.5 px-2 rounded-xl shadow-sm text-xs transition text-center">📊 ส่งออก Excel</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        return modal;
    }

    function computeCurrentMaterialSummaryPayload() {
        const Mat = getMatEngine();
        if (!Mat) return null;
        const todayIso = getShiftCycleTodayIso();
        const calendarTodayIso = getBkkCalendarTodayIso();
        const records = collectVisibleMaterialJobRecords();
        const filters = {
            period: matSummaryPeriod,
            todayIso,
            calendarTodayIso,
            monthYm: document.getElementById('matSumMonthInput')?.value || calendarTodayIso.slice(0, 7),
            startDateIso: document.getElementById('matSumStartInput')?.value || todayIso,
            endDateIso: document.getElementById('matSumEndInput')?.value || calendarTodayIso,
            jobType: document.getElementById('matSumJobTypeSelect')?.value || 'all',
            shift: document.getElementById('matSumShiftSelect')?.value || 'all',
            sortBy: document.getElementById('matSumSortSelect')?.value || 'qty_desc',
            keyword: document.getElementById('matSumKeywordInput')?.value || '',
            branchLabel: getCurrentMaterialSummaryBranchLabel()
        };
        return Mat.buildMaterialUsageSummary(records, filters, getActiveMaterialCatalog());
    }

    function syncMaterialSummaryPeriodTabsUI() {
        ['today', '7d', 'month', 'custom', 'all'].forEach(p => {
            const btn = document.getElementById('matSumTab-' + p);
            if (!btn) return;
            btn.className = (p === matSummaryPeriod)
                ? 'py-1.5 px-1 rounded-lg text-[11px] font-extrabold bg-emerald-600 text-white shadow-sm transition'
                : 'py-1.5 px-1 rounded-lg text-[11px] font-bold text-slate-600 hover:bg-slate-100 transition';
        });
        document.getElementById('matSumMonthPickerRow')?.classList.toggle('hidden', matSummaryPeriod !== 'month');
        document.getElementById('matSumCustomRangeRow')?.classList.toggle('hidden', matSummaryPeriod !== 'custom');
    }

    function setMaterialSummaryPeriod(period) {
        hasUserPickedMatSummaryPeriod = true;
        matSummaryPeriod = period || 'month';
        syncMaterialSummaryPeriodTabsUI();
        refreshMaterialSummaryView();
    }

    function openMaterialSummaryModal() {
        const modal = ensureMaterialSummaryModalCreated();
        const manageBtn = document.getElementById('matSumManageCatalogBtn');
        if (manageBtn) manageBtn.classList.toggle('hidden', isViewerRole());

        if (!hasUserPickedMatSummaryPeriod) {
            matSummaryPeriod = 'month';
            const monthCheck = computeCurrentMaterialSummaryPayload();
            if (monthCheck && monthCheck.totalTypes === 0) {
                matSummaryPeriod = 'all';
                const allCheck = computeCurrentMaterialSummaryPayload();
                if (!allCheck || allCheck.totalTypes === 0) {
                    matSummaryPeriod = 'month';
                }
            }
        }
        syncMaterialSummaryPeriodTabsUI();
        refreshMaterialSummaryView();
        modal.classList.remove('hidden');
    }

    function closeMaterialSummaryModal() {
        document.getElementById('techMaterialSummaryModal')?.classList.add('hidden');
    }

    function refreshMaterialSummaryView() {
        const Mat = getMatEngine();
        const payload = computeCurrentMaterialSummaryPayload();
        if (!payload || !Mat) return;

        const sub = document.getElementById('matSumBranchSubtitle');
        if (sub) sub.textContent = `🏢 ${payload.branchLabel} • ${payload.periodLabel}`;

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
        setTxt('matSumTotalTypes', payload.totalTypes);
        setTxt('matSumTotalUnits', Mat.formatMaterialQty(payload.totalUnits));
        setTxt('matSumTotalJobs', payload.totalJobs);

        const prevEl = document.getElementById('matSumPreviewText');
        if (prevEl) prevEl.textContent = payload.summaryText;

        const lineAnchor = document.getElementById('matSumLineShareAnchor');
        if (lineAnchor) {
            const safeLine = typeof Mat.buildLineShareSafeText === 'function'
                ? Mat.buildLineShareSafeText(payload.summaryText)
                : { text: payload.summaryText, truncated: false };
            lineAnchor.href = 'https://line.me/R/share?text=' + encodeURIComponent(safeLine.text);
            lineAnchor.dataset.truncated = safeLine.truncated ? '1' : '0';
        }

        const listEl = document.getElementById('matSumListContainer');
        if (!listEl) return;

        if (!payload.items.length) {
            listEl.innerHTML = `<div class="p-8 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-slate-500 space-y-1"><div class="text-2xl">📭</div><div class="font-bold">ยังไม่มีรายการเบิกใช้พัสดุในช่วงเวลาที่เลือก</div><div class="text-[11px] text-slate-400">เมื่อช่างบันทึกผลตรวจสอบพร้อมเลือกรหัสพัสดุ ยอดใช้จะถูกสรุปรวมที่นี่อัตโนมัติ</div></div>`;
            return;
        }

        listEl.innerHTML = payload.items.map((it, idx) => {
            const jobPills = it.jobs.map(j =>
                `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium">${escapeHtmlStr(j.jobLabel)} (${escapeHtmlStr(j.dateDisplay)}): <b class="text-indigo-700">×${escapeHtmlStr(Mat.formatMaterialQty(j.qty))}</b></span>`
            ).join('');

            return `<div class="p-3 bg-white border border-slate-200 rounded-xl shadow-sm space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[10px] font-extrabold bg-slate-800 text-white px-1.5 py-0.5 rounded">#${idx + 1}</span>
                            <code class="font-mono text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">${escapeHtmlStr(it.code)}</code>
                        </div>
                        <div class="text-xs sm:text-sm font-bold text-slate-800 mt-1 break-words">${escapeHtmlStr(it.name)}</div>
                    </div>
                    <div class="text-right shrink-0 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
                        <div class="text-[10px] font-bold text-emerald-700">รวมที่ใช้</div>
                        <div class="text-base font-extrabold text-emerald-800 leading-tight">${escapeHtmlStr(Mat.formatMaterialQty(it.totalQty))}</div>
                        <div class="text-[9px] font-semibold text-emerald-600">${it.jobCount} ใบงาน</div>
                    </div>
                </div>
                <div class="flex flex-wrap gap-1 pt-1 border-t border-slate-100">${jobPills}</div>
            </div>`;
        }).join('');
    }

    function copyMaterialSummaryToClipboard() {
        const payload = computeCurrentMaterialSummaryPayload();
        if (!payload) return;
        copyTextToClipboard(payload.summaryText, '📋 คัดลอกสรุปรายการพัสดุที่ใช้เรียบร้อยแล้ว!');
    }

    function onMaterialSummaryLineShareClick() {
        const lineAnchor = document.getElementById('matSumLineShareAnchor');
        if (lineAnchor?.dataset.truncated === '1') {
            const payload = computeCurrentMaterialSummaryPayload();
            if (payload?.summaryText) {
                copyTextToClipboard(payload.summaryText, '📋 รายการยาวเกินลิงก์ LINE — คัดลอกสรุปฉบับเต็มไว้ในคลิปบอร์ดให้แล้ว!');
            }
        }
    }

    async function exportMaterialSummaryFile() {
        const payload = computeCurrentMaterialSummaryPayload();
        if (!payload || !payload.items.length) {
            showToast('ℹ️ ไม่มีข้อมูลรายการพัสดุในช่วงเวลาที่เลือกสำหรับส่งออก');
            return;
        }
        const safeBr = payload.branchLabel.replace(/[\\/:*?"<>|\s]+/g, '_');
        const dateStamp = getBkkCalendarTodayIso();
        const xlsxFilename = `PEA_สรุปพัสดุที่ใช้_${safeBr}_${dateStamp}.xlsx`;

        if ((await ensureTechXlsxLoaded()) && typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new();
            const metaRows = [
                ['หน่วยงาน / สาขา', payload.branchLabel],
                ['ช่วงเวลาที่สรุป', payload.periodLabel],
                ['จำนวนชนิดพัสดุที่ใช้', `${payload.totalTypes} รายการ`],
                ['จำนวนรวมทั้งหมด', String(payload.totalUnits)],
                ['จำนวนใบงานที่ใช้พัสดุ', `${payload.totalJobs} ใบงาน`],
                ['วันเวลาที่ส่งออก', new Date().toLocaleString('th-TH')]
            ];
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([metaRows[0], ...metaRows.slice(1), [], payload.summaryHeaders, ...payload.summaryRows]), 'สรุปรวมรหัสพัสดุ');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([payload.detailHeaders, ...payload.detailRows]), 'รายละเอียดรายใบงาน');
            XLSX.writeFile(wb, xlsxFilename);
            showToast('📊 ดาวน์โหลดไฟล์ Excel สรุปรายการพัสดุเรียบร้อย!');
            return;
        }

        const csvName = xlsxFilename.replace(/\.xlsx$/i, '.csv');
        const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
        const csvBody = '\uFEFF' + [
            payload.summaryHeaders.map(esc).join(','),
            ...payload.summaryRows.map(r => r.map(esc).join(','))
        ].join('\r\n');
        const url = URL.createObjectURL(new Blob([csvBody], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = csvName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('📊 ดาวน์โหลดไฟล์ CSV สรุปรายการพัสดุเรียบร้อย!');
    }

    function ensureInspectModalExtrasInjected() {
        const modalBody = document.querySelector('#inspectModal .p-4.overflow-y-auto');
        if (!modalBody) return;

        const summaryEl = document.getElementById('modalJobSummary');
        if (summaryEl && !document.getElementById('inspectDraftRestoredBar')) {
            const draftBar = document.createElement('div');
            draftBar.id = 'inspectDraftRestoredBar';
            draftBar.className = 'hidden px-3 py-2 bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-between gap-2 text-[11px] text-amber-950 font-semibold';
            draftBar.innerHTML = '<span>💾 กู้คืนข้อความและพัสดุที่พิมพ์ค้างไว้อัตโนมัติแล้ว</span><button type="button" onclick="discardCurrentInspectModalDraft()" class="shrink-0 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-lg font-extrabold text-[10.5px]">ล้างร่าง</button>';
            summaryEl.insertAdjacentElement('afterend', draftBar);
        }

        const draftInputIds = ['techStatusInput', 'techCauseInput', 'techActionInput', 'techFinishTimeInput', 'techInspectorInput', 'techGpsInput'];
        draftInputIds.forEach(fid => {
            const el = document.getElementById(fid);
            if (el && !el.__peaDraftBound) {
                el.__peaDraftBound = true;
                el.addEventListener('input', saveCurrentInspectModalDraft);
                el.addEventListener('change', saveCurrentInspectModalDraft);
            }
        });

        if (!window.__peaInspectDraftLifecycleBound) {
            window.__peaInspectDraftLifecycleBound = true;
            window.addEventListener('pagehide', saveCurrentInspectModalDraft);
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) saveCurrentInspectModalDraft();
            });
        }

        if (!document.getElementById('modalPhotoUploadSection')) {
            const isWmEnabled = localStorage.getItem(PHOTO_WATERMARK_PREF_KEY) !== 'false';
            const photoWrap = document.createElement('div');
            photoWrap.id = 'modalPhotoUploadSection';
            photoWrap.className = 'p-3 bg-teal-50/70 border border-teal-200 rounded-xl space-y-2';
            photoWrap.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <label class="font-bold text-teal-900 text-xs">📷 รูปถ่ายหน้างาน (บันทึกลง Google Drive)</label>
                    <span id="modalPhotoCountHint" class="text-[10px] text-teal-700 font-semibold">สูงสุด 4 รูป</span>
                </div>
                <label for="inspectPhotoWatermarkToggle" class="flex items-center gap-2 bg-white/85 border border-teal-200 rounded-lg px-2.5 py-1.5 cursor-pointer select-none">
                    <input type="checkbox" id="inspectPhotoWatermarkToggle" class="rounded border-teal-400 text-teal-600 focus:ring-teal-500" ${isWmEnabled ? 'checked' : ''}>
                    <span class="text-[11px] font-semibold text-teal-950">🏷️ ประทับวันเวลา + เลขงาน + พิกัด GPS มุมรูปอัตโนมัติ</span>
                </label>
                <div class="grid grid-cols-2 gap-2">
                    <label class="cursor-pointer bg-teal-600 hover:bg-teal-700 text-white py-2 px-3 rounded-xl text-xs font-bold text-center shadow-sm transition">
                        📷 ถ่ายรูปหน้างาน
                        <input type="file" id="techCameraPhotoInput" accept="image/*" capture="environment" class="hidden">
                    </label>
                    <label class="cursor-pointer bg-white hover:bg-teal-50 text-teal-800 border border-teal-300 py-2 px-3 rounded-xl text-xs font-bold text-center shadow-sm transition">
                        🖼️ เลือกจากอัลบั้ม
                        <input type="file" id="techGalleryPhotoInput" accept="image/*" multiple class="hidden">
                    </label>
                </div>
                <div id="modalPhotoPreviewStrip" class="flex items-center gap-2 overflow-x-auto pt-1"></div>`;
            modalBody.appendChild(photoWrap);

            const wmChk = document.getElementById('inspectPhotoWatermarkToggle');
            wmChk?.addEventListener('change', () => {
                localStorage.setItem(PHOTO_WATERMARK_PREF_KEY, wmChk.checked ? 'true' : 'false');
            });

            const camInp = document.getElementById('techCameraPhotoInput');
            const galInp = document.getElementById('techGalleryPhotoInput');
            camInp?.addEventListener('click', saveCurrentInspectModalDraft);
            galInp?.addEventListener('click', saveCurrentInspectModalDraft);
            camInp?.addEventListener('change', handleModalPhotoFilesSelected);
            galInp?.addEventListener('change', handleModalPhotoFilesSelected);
        }

        if (!document.getElementById('modalMeterFormQuickBox')) {
            const meterWrap = document.createElement('div');
            meterWrap.id = 'modalMeterFormQuickBox';
            meterWrap.className = 'pt-1';
            meterWrap.innerHTML = `
                <button type="button" onclick="cancelVoiceAutoSubmit(); saveCurrentInspectModalDraft(); openTechMeterFormFromModal()" class="w-full bg-purple-50 hover:bg-purple-100 text-purple-800 border-2 border-purple-300 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition">
                    📄 สร้างใบรายงานมิเตอร์ชำรุด (ดึงเลข CA + ที่อยู่ + GPS ให้ลูกค้าเซ็นชื่อ/แชร์ PDF)
                </button>`;
            modalBody.appendChild(meterWrap);
        }
    }

    function drawPhotoWatermarkStampOnCanvas(ctx, w, h, watermarkMeta) {
        if (!ctx || !watermarkMeta || !watermarkMeta.enabled) return;
        const lines = [
            watermarkMeta.headerLine,
            watermarkMeta.dateTimeLine,
            watermarkMeta.gpsLine
        ].map(s => String(s || '').trim()).filter(Boolean);
        if (!lines.length) return;

        const fontPx = Math.max(13, Math.min(26, Math.round(Math.min(w, h) * 0.026)));
        const lineHeight = Math.round(fontPx * 1.38);
        const padX = Math.round(fontPx * 0.8);
        const padY = Math.round(fontPx * 0.6);
        const margin = Math.round(fontPx * 0.75);

        ctx.save();
        ctx.font = `700 ${fontPx}px "Sarabun", "Prompt", sans-serif`;
        let maxTextW = 0;
        for (const ln of lines) {
            const m = ctx.measureText(ln).width;
            if (m > maxTextW) maxTextW = m;
        }
        const boxW = Math.min(w - margin * 2, Math.ceil(maxTextW + padX * 2));
        const boxH = Math.ceil(lines.length * lineHeight + padY * 2 - (lineHeight - fontPx) * 0.35);
        const boxX = margin;
        const boxY = Math.max(margin, h - boxH - margin);
        const radius = Math.max(8, Math.round(fontPx * 0.55));

        ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(boxX, boxY, boxW, boxH, radius);
        } else {
            ctx.rect(boxX, boxY, boxW, boxH);
        }
        ctx.fill();

        ctx.strokeStyle = 'rgba(45, 212, 191, 0.65)';
        ctx.lineWidth = Math.max(1.5, fontPx * 0.08);
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.textBaseline = 'top';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = 3;
        lines.forEach((ln, idx) => {
            ctx.fillText(ln, boxX + padX, boxY + padY + idx * lineHeight, boxW - padX * 2);
        });
        ctx.restore();
    }

    function buildCurrentModalPhotoWatermarkMeta(item, jobOwnerGrp) {
        const chk = document.getElementById('inspectPhotoWatermarkToggle');
        const enabled = chk ? Boolean(chk.checked) : (localStorage.getItem(PHOTO_WATERMARK_PREF_KEY) !== 'false');
        if (!enabled) return { enabled: false };

        const p = getBkkDatePartsFromEpoch(Date.now());
        const dateTimeLine = `🕒 ${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year + 543} ${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')} น.`;
        const titlePart = currentEditingJobType === 'fault'
            ? `วงจร ${item?.circuit || '-'} สถานี${item?.station || '-'}`
            : `งานที่ ${item?.jobNo || '-'} กะ ${getEffectiveJobShift(item)}`;
        const headerLine = `⚡ ${jobOwnerGrp} | ${titlePart}`;

        let coordText = '';
        const gpsInputVal = String(document.getElementById('techGpsInput')?.value || '').trim();
        const gpsMatch = gpsInputVal.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
        if (gpsMatch) {
            coordText = `${parseFloat(gpsMatch[1]).toFixed(6)}, ${parseFloat(gpsMatch[2]).toFixed(6)}`;
        } else if (lastKnownTechCoords && Number.isFinite(lastKnownTechCoords.lat) && Number.isFinite(lastKnownTechCoords.lon)) {
            coordText = `${Number(lastKnownTechCoords.lat).toFixed(6)}, ${Number(lastKnownTechCoords.lon).toFixed(6)}`;
        } else {
            const jobCoord = extractCoordsFromJob(item, currentEditingJobKey);
            if (jobCoord && !jobCoord.isApproxTambon && Number.isFinite(jobCoord.lat) && Number.isFinite(jobCoord.lon)) {
                coordText = `${Number(jobCoord.lat).toFixed(6)}, ${Number(jobCoord.lon).toFixed(6)}`;
            }
        }
        return {
            enabled: true,
            headerLine,
            dateTimeLine,
            gpsLine: coordText ? `📍 GPS: ${coordText}` : ''
        };
    }

    function compressImageFileToJpegBase64(file, maxDim = 1280, quality = 0.80, watermarkMeta = null) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Read file failed'));
            reader.onload = ev => {
                const img = new Image();
                img.onerror = () => reject(new Error('Invalid image'));
                img.onload = () => {
                    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                    if (w > maxDim || h > maxDim) {
                        if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
                        else { w = Math.round((w * maxDim) / h); h = maxDim; }
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w; canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, w, h);
                    ctx.drawImage(img, 0, 0, w, h);
                    if (watermarkMeta && watermarkMeta.enabled) {
                        drawPhotoWatermarkStampOnCanvas(ctx, w, h, watermarkMeta);
                    }
                    const dataUrl = canvas.toDataURL('image/jpeg', quality);
                    resolve({ dataUrl, rawBase64: dataUrl.split(',')[1] || '' });
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    function renderModalPhotoPreviewStrip() {
        const strip = document.getElementById('modalPhotoPreviewStrip');
        const hint = document.getElementById('modalPhotoCountHint');
        if (hint) hint.textContent = `${modalStagedPhotos.length} / 4 รูป`;
        if (!strip) return;
        if (!modalStagedPhotos.length) {
            strip.innerHTML = '';
            return;
        }
        strip.innerHTML = modalStagedPhotos.map(p => {
            const src = p.previewSrc || p.thumbUrl || p.directUrl || p.viewUrl;
            const statusPill = p.uploading
                ? `<span class="bg-amber-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">⏳ อัปโหลด...</span>`
                : (p.error
                    ? `<button type="button" onclick="retryModalPhotoUpload('${escJsAttr(p.localId)}')" class="bg-rose-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">🔄 ลองใหม่</button>`
                    : `<span class="bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">✅ Drive</span>`);
            return `<div class="relative w-20 h-20 rounded-xl overflow-hidden border border-teal-300 bg-slate-900 shrink-0 shadow-sm">
                <img src="${escapeHtmlStr(src)}" onclick="openTechPhotoLightbox('${escJsAttr(src)}','${escJsAttr(p.viewUrl || '')}')" class="w-full h-full object-cover cursor-pointer">
                <button type="button" onclick="removeModalPendingPhoto('${escJsAttr(p.localId)}')" class="absolute top-0.5 right-0.5 bg-slate-900/85 hover:bg-rose-600 text-white w-5 h-5 rounded-full text-[11px] font-bold leading-none">✕</button>
                <div class="absolute bottom-0.5 left-0.5">${statusPill}</div>
            </div>`;
        }).join('');
    }

    async function uploadSingleStagedPhoto(photoEntry) {
        if (!photoEntry || !photoEntry.rawBase64) return;
        photoEntry.uploading = true;
        photoEntry.error = false;
        renderModalPhotoPreviewStrip();
        try {
            Core.unlockCloudWrite(25000);
            const targetGrp = normTechGrp(photoEntry.ownerGroup || currentEditingJobBranch || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
            const { authUser, authToken } = getStoredTechAuthPair();
            let apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
            const payloadStr = JSON.stringify({
                action: 'uploadJobPhoto',
                group: targetGrp,
                authUser,
                authToken,
                jobLabel: photoEntry.jobLabel || 'Job',
                mimeType: 'image/jpeg',
                base64Data: photoEntry.rawBase64
            });

            let res = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: payloadStr
            });
            let data = await res.json();
            const routeSig = handleCloudNodeRoutingSignals(data, targetGrp);
            if (routeSig === 'wrongNode' && data?.targetApiUrl) {
                apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
                res = await fetch(apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: payloadStr
                });
                data = await res.json();
                handleCloudNodeRoutingSignals(data, targetGrp);
            }

            if (data?.status === 'ok' && data.viewUrl) {
                if (photoEntry.aborted) {
                    if (data.fileId) deletePhotosOnDriveQuietly([data.fileId], targetGrp);
                    return;
                }
                photoEntry.id = data.fileId || '';
                photoEntry.viewUrl = data.viewUrl;
                photoEntry.thumbUrl = data.thumbUrl || data.viewUrl;
                photoEntry.directUrl = data.directUrl || '';
                photoEntry.uploading = false;
                photoEntry.error = false;
                delete photoEntry.rawBase64;
            } else {
                throw new Error(data?.message || 'Upload failed');
            }
        } catch (err) {
            if (photoEntry.aborted) return;
            photoEntry.uploading = false;
            photoEntry.error = true;
            showToast('⚠️ อัปโหลดรูปไม่สำเร็จ กดปุ่ม 🔄 บนรูปเพื่อลองใหม่');
        }
        renderModalPhotoPreviewStrip();
    }

    async function handleModalPhotoFilesSelected(event) {
        cancelVoiceAutoSubmit();
        const files = Array.from(event.target?.files || []);
        if (event.target) event.target.value = '';
        if (!files.length) return;

        const remain = 4 - modalStagedPhotos.length;
        if (remain <= 0) {
            showToast('⚠️ แนบรูปได้สูงสุด 4 รูปต่อใบงาน');
            return;
        }
        const selected = files.slice(0, remain);
        const sk = currentEditingJobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
        const item = JSON.parse(localStorage.getItem(sk) || '[]').find(i => (currentEditingJobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === currentEditingJobKey);
        const jobOwnerGrp = normTechGrp(getJobGroupName(item) || currentEditingJobBranch || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const jobLbl = currentEditingJobType === 'fault'
            ? `${item?.circuit || 'TR'}_${item?.station || ''}`
            : `Job${item?.jobNo || '1'}_S${getEffectiveJobShift(item)}`;

        const wmMeta = buildCurrentModalPhotoWatermarkMeta(item, jobOwnerGrp);
        for (const f of selected) {
            try {
                const compressed = await compressImageFileToJpegBase64(f, 1280, 0.80, wmMeta);
                const entry = {
                    localId: 'ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    previewSrc: compressed.dataUrl,
                    rawBase64: compressed.rawBase64,
                    jobLabel: jobLbl,
                    ownerGroup: jobOwnerGrp,
                    uploading: true,
                    aborted: false,
                    error: false
                };
                modalStagedPhotos.push(entry);
                renderModalPhotoPreviewStrip();
                uploadSingleStagedPhoto(entry);
            } catch (e) {
                showToast('❌ ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
            }
        }
    }

    function removeModalPendingPhoto(localId) {
        cancelVoiceAutoSubmit();
        const target = modalStagedPhotos.find(p => p.localId === localId);
        if (target) {
            const fid = extractPhotoDriveId(target);
            if (target.uploading) {
                target.aborted = true;
            } else if (fid && !initialModalPhotoIds.has(fid)) {
                // ลบรูปที่เพิ่งอัปโหลดใหม่ในรอบนี้ออกจาก Drive ทันที (ส่วนรูปเดิมที่เคยบันทึกแล้วจะลบเมื่อกดปุ่มบันทึกผล)
                deletePhotosOnDriveQuietly([fid], target.ownerGroup || currentEditingJobBranch);
            }
        }
        modalStagedPhotos = modalStagedPhotos.filter(p => p.localId !== localId);
        renderModalPhotoPreviewStrip();
    }

    function retryModalPhotoUpload(localId) {
        cancelVoiceAutoSubmit();
        const target = modalStagedPhotos.find(p => p.localId === localId);
        if (target && target.rawBase64) uploadSingleStagedPhoto(target);
    }

    const INSPECT_DRAFTS_STORAGE_KEY = 'elec_tech_inspect_drafts_v1';
    const INSPECT_DRAFT_MAX_AGE_MS = 7 * 86400000;
    const INSPECT_DRAFT_MAX_ENTRIES = 25;
    let isInspectDraftWatchActive = false;

    function readInspectModalDraftsMap() {
        try {
            const parsed = JSON.parse(localStorage.getItem(INSPECT_DRAFTS_STORAGE_KEY) || '{}');
            if (!parsed || typeof parsed !== 'object') return {};
            const now = Date.now();
            const entries = Object.entries(parsed)
                .filter(([k, v]) => k && v && typeof v === 'object' && (now - Number(v.savedAt || 0) <= INSPECT_DRAFT_MAX_AGE_MS))
                .sort((a, b) => Number(b[1]?.savedAt || 0) - Number(a[1]?.savedAt || 0))
                .slice(0, INSPECT_DRAFT_MAX_ENTRIES);
            return Object.fromEntries(entries);
        } catch (e) {
            return {};
        }
    }

    function saveCurrentInspectModalDraft() {
        if (!isInspectDraftWatchActive || !currentEditingJobKey) return;
        const modal = document.getElementById('inspectModal');
        if (!modal || modal.classList.contains('hidden')) return;
        try {
            const Mat = getMatEngine();
            const drafts = readInspectModalDraftsMap();
            drafts[currentEditingJobKey] = {
                jobType: currentEditingJobType || 'outage',
                status: String(document.getElementById('techStatusInput')?.value || ''),
                cause: String(document.getElementById('techCauseInput')?.value || ''),
                action: String(document.getElementById('techActionInput')?.value || ''),
                finishTime: String(document.getElementById('techFinishTimeInput')?.value || ''),
                inspector: String(document.getElementById('techInspectorInput')?.value || ''),
                gps: String(document.getElementById('techGpsInput')?.value || ''),
                materials: Mat ? Mat.normalizeSelectedMaterials(modalSelectedMaterials) : (Array.isArray(modalSelectedMaterials) ? modalSelectedMaterials : []),
                savedAt: Date.now()
            };
            const pruned = Object.entries(drafts)
                .sort((a, b) => Number(b[1]?.savedAt || 0) - Number(a[1]?.savedAt || 0))
                .slice(0, INSPECT_DRAFT_MAX_ENTRIES);
            localStorage.setItem(INSPECT_DRAFTS_STORAGE_KEY, JSON.stringify(Object.fromEntries(pruned)));
        } catch (e) {}
    }

    function clearInspectModalDraft(jobKey) {
        if (!jobKey) return;
        try {
            const drafts = readInspectModalDraftsMap();
            if (drafts[jobKey]) {
                delete drafts[jobKey];
                localStorage.setItem(INSPECT_DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
            }
        } catch (e) {}
        document.getElementById('inspectDraftRestoredBar')?.classList.add('hidden');
    }

    function discardCurrentInspectModalDraft() {
        const key = currentEditingJobKey;
        const jType = currentEditingJobType || 'outage';
        if (!key) return;
        isInspectDraftWatchActive = false;
        clearInspectModalDraft(key);
        openInspectModal(key, jType);
        showToast('🗑️ ล้างร่างข้อความที่พิมพ์ค้างไว้แล้ว');
    }

    window.saveCurrentInspectModalDraft = saveCurrentInspectModalDraft;
    window.discardCurrentInspectModalDraft = discardCurrentInspectModalDraft;

    function openInspectModal(key, jobType = 'outage') {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        if (isRepairMapFullscreen && typeof toggleRepairJobsMapFullscreen === 'function') toggleRepairJobsMapFullscreen();
        ensureInspectModalExtrasInjected();

        isInspectDraftWatchActive = false;
        if (currentEditingJobKey && currentEditingJobKey !== key) {
            cleanupUnsavedModalPhotos();
        }

        currentEditingJobKey = key;
        currentEditingJobType = jobType;
        const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
        const item = JSON.parse(localStorage.getItem(sk) || '[]').find(i => (jobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === key);
        if (!item) return;

        currentEditingJobBranch = normTechGrp(getJobGroupName(item) || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';

        const meterBox = document.getElementById('modalMeterFormQuickBox');
        if (meterBox) meterBox.classList.toggle('hidden', jobType !== 'outage');

        const summaryEl = document.getElementById('modalJobSummary');
        if (summaryEl) {
            summaryEl.innerHTML = jobType === 'outage'
                ? `<div class="font-bold text-slate-800">📋 งานที่ ${escapeHtmlStr(item.jobNo || '-')} (กะ ${escapeHtmlStr(getEffectiveJobShift(item))}) • วันที่ ${escapeHtmlStr(getJobDateDisplay(item))}</div><div>⚡ อาการรับแจ้ง: ${escapeHtmlStr(item.issueType || '-')}</div><div>🗺️ บริเวณ/ที่อยู่: ${escapeHtmlStr(item.area || '-')} ${escapeHtmlStr(item.address || '')}</div>`
                : `<div class="font-bold text-slate-800">⚡ วงจร ${escapeHtmlStr(item.circuit || '-')} สถานี${escapeHtmlStr(item.station || '-')} (${escapeHtmlStr(item.system || '-')})</div><div>🚨 เหตุ: ${escapeHtmlStr(item.cause || '-')} • โชว์เฟส: ${escapeHtmlStr(item.phase || '-')}</div>`;
        }

        const rep = getEffectiveJobReport(item, key, readClosedReg());
        const now = new Date();
        const nowStr = `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')} น.`;
        const defaultInspector = formatTechDisplayName(localStorage.getItem('elec_app_current_user') || '');

        const Mat = getMatEngine();
        const extractedRep = Mat
            ? Mat.extractMaterialsAndNoteFromReport(rep, getActiveMaterialCatalog())
            : { note: (rep?.actionTaken && rep.actionTaken !== '-') ? rep.actionTaken : '', materials: [] };

        const baseStatus = rep?.status || 'แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว)';
        const baseCause = (rep?.realCause && rep.realCause !== '-') ? rep.realCause : '';
        const baseAction = extractedRep.note;
        const baseFinishTime = (rep?.finishTime && rep.finishTime !== '-') ? rep.finishTime : nowStr;
        const baseInspector = (rep?.inspector && rep.inspector !== '-') ? formatTechDisplayName(rep.inspector) : defaultInspector;

        let defaultGps = (rep?.fieldGps && rep.fieldGps !== '-') ? rep.fieldGps : ((item.gps && item.gps !== '-') ? item.gps : '');
        if (!defaultGps && isGpsTrackingEnabled && lastKnownTechCoords) {
            defaultGps = `https://www.google.com/maps?q=${lastKnownTechCoords.lat.toFixed(6)},${lastKnownTechCoords.lon.toFixed(6)}`;
        }

        const repUpdatedMs = parseTechDateTimeMs(rep?.updatedAt) || 0;
        const savedDraft = readInspectModalDraftsMap()[key];
        const hasNewerDraft = Boolean(
            savedDraft &&
            Number(savedDraft.savedAt || 0) > repUpdatedMs &&
            (
                String(savedDraft.cause || '').trim() !== String(baseCause || '').trim() ||
                String(savedDraft.action || '').trim() !== String(baseAction || '').trim() ||
                (savedDraft.status && savedDraft.status !== baseStatus) ||
                JSON.stringify(savedDraft.materials || []) !== JSON.stringify(extractedRep.materials || [])
            )
        );

        document.getElementById('techStatusInput').value = hasNewerDraft && savedDraft.status ? savedDraft.status : baseStatus;
        document.getElementById('techCauseInput').value = hasNewerDraft ? String(savedDraft.cause ?? baseCause) : baseCause;
        document.getElementById('techActionInput').value = hasNewerDraft ? String(savedDraft.action ?? baseAction) : baseAction;
        document.getElementById('techFinishTimeInput').value = hasNewerDraft && savedDraft.finishTime ? String(savedDraft.finishTime) : baseFinishTime;
        document.getElementById('techInspectorInput').value = hasNewerDraft && savedDraft.inspector ? String(savedDraft.inspector) : baseInspector;
        document.getElementById('techGpsInput').value = hasNewerDraft && savedDraft.gps ? String(savedDraft.gps) : defaultGps;

        modalSelectedMaterials = hasNewerDraft && Array.isArray(savedDraft.materials)
            ? (Mat ? Mat.normalizeSelectedMaterials(savedDraft.materials) : savedDraft.materials)
            : extractedRep.materials;
        const matSearchInp = document.getElementById('techMatSearchInput');
        if (matSearchInp) matSearchInp.value = '';
        const matQtyInp = document.getElementById('techMatQtyInput');
        if (matQtyInp) matQtyInp.value = '1';
        renderModalMaterialDropdown();
        renderModalMaterialKitPills();
        renderModalSelectedMaterialsList();
        renderInspectRosterQuickChips(item, jobType);
        renderInspectBatchCloseClusterBox(item, key, jobType);

        const draftBarEl = document.getElementById('inspectDraftRestoredBar');
        if (draftBarEl) draftBarEl.classList.toggle('hidden', !hasNewerDraft);

        const existingPhotos = getNormalizedReportPhotos(rep);
        initialModalPhotoIds = new Set(existingPhotos.map(extractPhotoDriveId).filter(Boolean));
        modalStagedPhotos = existingPhotos.map((p, idx) => ({
            localId: 'existing_' + idx + '_' + Date.now(),
            id: extractPhotoDriveId(p),
            viewUrl: p.viewUrl || '',
            thumbUrl: p.thumbUrl || p.viewUrl || '',
            directUrl: p.directUrl || '',
            previewSrc: p.thumbUrl || p.directUrl || p.viewUrl || '',
            ownerGroup: currentEditingJobBranch,
            uploading: false,
            aborted: false,
            error: false
        }));
        renderModalPhotoPreviewStrip();

        document.getElementById('inspectModal')?.classList.remove('hidden');
        isInspectDraftWatchActive = true;
    }

    function calcDistanceMetersSimple(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = d => (d * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function resolveOnDutyStaffNamesForInspect(item, jobType) {
        const branch = currentEditingJobBranch || normTechGrp(getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
        const jobShift = String(jobType === 'outage' ? getEffectiveJobShift(item) : '').trim();
        const bkk = new Date(Date.now() + 7 * 3600 * 1000);
        const totalMin = bkk.getUTCHours() * 60 + bkk.getUTCMinutes();
        let rtShift = '3';
        if (totalMin >= 30 && totalMin < 510) rtShift = '1';
        else if (totalMin >= 510 && totalMin < 990) rtShift = '2';
        else if (totalMin < 30) bkk.setUTCDate(bkk.getUTCDate() - 1);
        const todayIso = `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
        const targetShift = ['1', '2', '3'].includes(jobShift) ? jobShift : rtShift;

        if (typeof window.getPeaDutyRosterShiftStaffList === 'function') {
            try {
                const res = window.getPeaDutyRosterShiftStaffList(targetShift, todayIso, branch);
                if (res && Array.isArray(res.allNames) && res.allNames.length > 0) {
                    return { shift: targetShift, names: res.allNames, swapNote: res.swapNote || '' };
                }
            } catch (e) {}
        }

        // Fallback: read directly from localStorage or __SYSTEM_DUTY_ROSTER__ shard before duty-roster.js lazy-loads
        try {
            let branchObj = null;
            const localAll = JSON.parse(localStorage.getItem('elec_duty_roster_schedules_v1') || '{}');
            if (localAll && typeof localAll === 'object' && localAll[branch]) {
                branchObj = localAll[branch];
            }
            if (!branchObj) {
                const locMap = getTechLocationsMap();
                const shard = locMap?.[`__SYSTEM_DUTY_ROSTER__${branch}`];
                const rawJson = shard?.recordsJson || shard?.rosterJson || '';
                if (rawJson) branchObj = JSON.parse(rawJson);
            }
            const shObj = branchObj?.days?.[todayIso]?.[targetShift];
            if (shObj && typeof shObj === 'object') {
                const merged = [
                    ...(Array.isArray(shObj.repairNames) ? shObj.repairNames : []),
                    ...(Array.isArray(shObj.eoNames) ? shObj.eoNames : []),
                    ...(Array.isArray(shObj.supervisorNames) ? shObj.supervisorNames : [])
                ].map(n => String(n || '').trim()).filter(Boolean);
                const uniq = Array.from(new Set(merged));
                if (uniq.length > 0) {
                    return { shift: targetShift, names: uniq, swapNote: String(shObj.swapNote || '') };
                }
            }
        } catch (e) {}
        return { shift: targetShift, names: [], swapNote: '' };
    }

    function renderInspectRosterQuickChips(item, jobType) {
        const box = document.getElementById('inspectRosterQuickChips');
        if (!box) return;
        const { shift, names, swapNote } = resolveOnDutyStaffNamesForInspect(item, jobType);
        if (!names.length) {
            box.classList.add('hidden');
            box.innerHTML = '';
            return;
        }
        const chipsHtml = names.map(name => {
            const enc = encodeURIComponent(name);
            return `<button type="button" onclick="toggleInspectRosterNameChip('${enc}')" class="px-2.5 py-1 rounded-lg bg-white hover:bg-violet-100 text-violet-900 border border-violet-300 text-[11px] font-bold shadow-sm transition whitespace-nowrap">👷 ${escapeHtmlStr(name)}</button>`;
        }).join('');
        const swapHtml = swapNote ? `<div class="text-[10.5px] font-bold text-amber-800">🔄 ${escapeHtmlStr(swapNote)}</div>` : '';
        box.innerHTML = `
            <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-extrabold text-violet-950">👷 แตะเลือกชื่อช่างเวรกะ ${escapeHtmlStr(shift)} (ไม่ต้องพิมพ์เอง):</span>
                <button type="button" onclick="if(typeof openPeaDutyRosterModal==='function') openPeaDutyRosterModal('daily')" class="text-[10.5px] font-bold text-violet-700 underline shrink-0">ดูตารางเวร</button>
            </div>
            ${swapHtml}
            <div class="flex flex-wrap gap-1.5">${chipsHtml}</div>
        `;
        box.classList.remove('hidden');
    }

    function toggleInspectRosterNameChip(encodedName) {
        cancelVoiceAutoSubmit();
        let name = '';
        try { name = decodeURIComponent(encodedName).trim(); } catch (e) {}
        if (!name) return;
        const inp = document.getElementById('techInspectorInput');
        if (!inp) return;
        const parts = String(inp.value || '').split(/\s*[\/,]\s*/).map(s => s.trim()).filter(Boolean);
        const existsIdx = parts.findIndex(p => p === name);
        if (existsIdx !== -1) {
            parts.splice(existsIdx, 1);
        } else {
            parts.push(name);
        }
        inp.value = parts.join(' / ');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function findClusterSiblingOpenJobs(targetItem, targetKey, jobType) {
        const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
        const kf = jobType === 'fault' ? 'timestamp' : 'dateTimeSaved';
        let list = [];
        try { list = JSON.parse(localStorage.getItem(sk) || '[]'); } catch (e) {}
        if (!Array.isArray(list) || list.length < 2) return [];

        const closedReg = readClosedReg();
        const delReg = getDeletedJobsRegistry();
        const targetBranch = normTechGrp(getJobGroupName(targetItem) || currentEditingJobBranch || 'กฟส.บึง') || 'กฟส.บึง';
        const targetMs = getJobCreatedTimeMs(targetItem) || Date.now();
        const targetCoord = extractCoordsFromJob(targetItem, targetKey);
        const hasExactCoord = Boolean(targetCoord && !targetCoord.isApproxTambon && Number.isFinite(targetCoord.lat) && Number.isFinite(targetCoord.lon));
        const normArea = String(jobType === 'fault' ? (targetItem.circuit || '') : (targetItem.area || '')).trim().toLowerCase();

        const siblings = [];
        for (const cand of list) {
            if (!cand || typeof cand !== 'object') continue;
            const cKey = String(cand[kf] || '').trim();
            if (!cKey || cKey === targetKey || delReg[cKey]) continue;
            const cBr = normTechGrp(getJobGroupName(cand) || 'กฟส.บึง') || 'กฟส.บึง';
            if (cBr !== targetBranch) continue;

            const rep = getEffectiveJobReport(cand, cKey, closedReg);
            if (rep?.status && String(rep.status).includes('เสร็จสิ้น')) continue;

            const cMs = getJobCreatedTimeMs(cand) || 0;
            const timeDiffMin = cMs > 0 ? Math.abs(targetMs - cMs) / 60000 : 9999;
            let matchBadge = '';

            if (hasExactCoord) {
                const cCoord = extractCoordsFromJob(cand, cKey);
                if (cCoord && !cCoord.isApproxTambon && Number.isFinite(cCoord.lat) && Number.isFinite(cCoord.lon)) {
                    const distM = Math.round(calcDistanceMetersSimple(targetCoord.lat, targetCoord.lon, cCoord.lat, cCoord.lon));
                    if (distM <= 300 && timeDiffMin <= 360) {
                        matchBadge = `ห่าง ${distM} ม.`;
                    }
                }
            }
            if (!matchBadge && normArea && normArea !== '-' && normArea.length >= 2 && timeDiffMin <= 90) {
                const cArea = String(jobType === 'fault' ? (cand.circuit || '') : (cand.area || '')).trim().toLowerCase();
                if (cArea === normArea) {
                    matchBadge = jobType === 'fault' ? 'วงจรเดียวกัน' : 'บริเวณเดียวกัน';
                }
            }

            if (matchBadge) {
                const label = jobType === 'fault'
                    ? `วงจร ${cand.circuit || '-'} (${cand.cause || '-'})`
                    : `งานที่ ${cand.jobNo || '-'} • ${cand.area || '-'} (${cand.issueType || '-'})`;
                siblings.push({ key: cKey, label, matchBadge });
            }
        }
        return siblings.slice(0, 8);
    }

    function renderInspectBatchCloseClusterBox(item, key, jobType) {
        const box = document.getElementById('inspectBatchCloseClusterBox');
        if (!box) return;
        const siblings = findClusterSiblingOpenJobs(item, key, jobType);
        if (!siblings.length) {
            box.classList.add('hidden');
            box.innerHTML = '';
            return;
        }
        const itemsHtml = siblings.map(sib => `
            <label class="flex items-start gap-2 p-2 rounded-lg bg-white border border-amber-200 cursor-pointer hover:bg-amber-50/50">
                <input type="checkbox" class="batch-close-sibling-chk mt-0.5 rounded border-amber-400 text-amber-600" value="${escapeHtmlStr(sib.key)}">
                <span class="text-[11px] text-slate-800 leading-snug flex-1">
                    <b class="text-amber-900">[${escapeHtmlStr(sib.matchBadge)}]</b> ${escapeHtmlStr(sib.label)}
                </span>
            </label>
        `).join('');
        box.innerHTML = `
            <div class="flex items-center justify-between gap-2">
                <div class="text-[11px] font-extrabold text-amber-950">🔗 พบใบงานเหตุใกล้เคียงที่ยังเปิดอยู่ (${siblings.length} ใบ)</div>
                <button type="button" onclick="document.querySelectorAll('#inspectBatchCloseClusterBox .batch-close-sibling-chk').forEach(c => { c.checked = true; })" class="text-[10.5px] font-extrabold text-amber-800 underline shrink-0">เลือกทั้งหมด</button>
            </div>
            <div class="text-[10.5px] text-amber-900/85">ติ๊กใบงานที่เป็นเหตุไฟดับจุดเดียวกัน เพื่อบันทึกผลตรวจและปิดงานพร้อมกันในคลิกเดียว:</div>
            <div class="space-y-1 max-h-36 overflow-y-auto">${itemsHtml}</div>
        `;
        box.classList.remove('hidden');
    }

    function closeInspectModal(isSavedCommit = false) {
        if (!isSavedCommit) {
            saveCurrentInspectModalDraft();
        }
        isInspectDraftWatchActive = false;
        stopActiveVoiceSession();
        if (isSavedCommit !== true) {
            cleanupUnsavedModalPhotos();
        } else {
            if (currentEditingJobKey) clearInspectModalDraft(currentEditingJobKey);
            modalStagedPhotos = [];
        }
        document.getElementById('inspectDraftRestoredBar')?.classList.add('hidden');
        modalSelectedMaterials = [];
        initialModalPhotoIds = new Set();
        document.getElementById('inspectModal')?.classList.add('hidden');
        currentEditingJobKey = null;
        currentEditingJobBranch = '';
    }

    async function submitTechReport(sendToLine = false) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        if (isSubmittingTechReport || !currentEditingJobKey) return;
        if (modalStagedPhotos.some(p => p.uploading)) {
            showToast('⏳ กรุณารออัปโหลดรูปภาพขึ้น Google Drive สักครู่...');
            return;
        }

        isSubmittingTechReport = true;
        try {
            Core.unlockCloudWrite(25000);
            const key = currentEditingJobKey;
            const jobType = currentEditingJobType;
            const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
            const list = JSON.parse(localStorage.getItem(sk) || '[]');
            const idx = list.findIndex(i => (jobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === key);
            if (idx === -1) { closeInspectModal(false); return; }

            const Mat = getMatEngine();
            const rawActionInput = (document.getElementById('techActionInput')?.value || '').trim();
            const cleanMaterials = Mat ? Mat.normalizeSelectedMaterials(modalSelectedMaterials) : [];
            const cleanActionNote = Mat ? Mat.parseMaterialsFromActionString(rawActionInput).note : rawActionInput;
            const status = (document.getElementById('techStatusInput')?.value || 'แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว)').trim();
            const realCause = (document.getElementById('techCauseInput')?.value || '').trim() || 'ตรวจสอบแล้วกระแสไฟปกติ';
            const actionTaken = Mat
                ? Mat.composeActionTakenWithMaterials(cleanActionNote, cleanMaterials, true)
                : (rawActionInput || 'ดำเนินการแก้ไขและจ่ายไฟคืนเรียบร้อย');
            const fieldGps = normalizeCoordPairToMapsUrl((document.getElementById('techGpsInput')?.value || '').trim());
            const now = new Date();
            const finishTime = (document.getElementById('techFinishTimeInput')?.value || '').trim() || `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')} น.`;
            const inspector = (document.getElementById('techInspectorInput')?.value || '').trim() || formatTechDisplayName(localStorage.getItem('elec_app_current_user') || 'ช่างหน้างาน');

            const item = list[idx];
            const jobOwnerGrp = normTechGrp(getJobGroupName(item) || currentEditingJobBranch || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
            item.ownerGroup = jobOwnerGrp;

            const prevMaxMs = Math.max(
                parseTechDateTimeMs(item.techReport?.updatedAt),
                parseTechDateTimeMs(item.techNav?.updatedAt),
                parseTechDateTimeMs(item.reopenedAt)
            );
            const safeIso = new Date(Math.max(Date.now(), prevMaxMs > 0 ? prevMaxMs + 1000 : 0)).toISOString();

            const validPhotos = modalStagedPhotos
                .filter(p => !p.error && !p.aborted && p.viewUrl)
                .map(p => ({ id: extractPhotoDriveId(p), viewUrl: p.viewUrl, thumbUrl: p.thumbUrl || p.viewUrl, directUrl: p.directUrl || '' }));

            // คิวพักรูปถ่ายหน้างานที่ยังอัปโหลดไม่ผ่านขณะอยู่ในจุดอับสัญญาณลง IndexedDB เพื่อซิงค์อัตโนมัติเมื่อออนไลน์
            const offlineQueuedCandidates = modalStagedPhotos
                .filter(p => !p.aborted && !p.viewUrl && p.rawBase64)
                .map(p => ({
                    queueId: String(p.localId || ('oph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
                    jobKey: key,
                    jobType,
                    storageKey: sk,
                    ownerGroup: jobOwnerGrp,
                    jobLabel: p.jobLabel || (jobType === 'fault' ? `${item?.circuit || 'TR'}_${item?.station || ''}` : `Job${item?.jobNo || '1'}`),
                    rawBase64: p.rawBase64,
                    createdAt: Date.now()
                }));
            if (offlineQueuedCandidates.length > 0 && window.PeaIdbStore?.enqueueOfflinePhotos) {
                try {
                    await window.PeaIdbStore.enqueueOfflinePhotos(offlineQueuedCandidates);
                } catch (e) {}
            }

            // ลบรูปเดิมที่ช่างกดถอดออกจากการแก้ไขผลตรวจออกจาก Google Drive อัตโนมัติ
            const keptPhotoIdSet = new Set(validPhotos.map(p => p.id).filter(Boolean));
            const removedSavedPhotoIds = Array.from(initialModalPhotoIds).filter(fid => !keptPhotoIdSet.has(fid));
            if (removedSavedPhotoIds.length > 0) {
                deletePhotosOnDriveQuietly(removedSavedPhotoIds, jobOwnerGrp);
            }

            const prevPendingCnt = Math.max(0, Number(item.techReport?.pendingOfflinePhotos || 0));
            const totalPendingOfflinePhotos = prevPendingCnt + offlineQueuedCandidates.length;

            const rep = {
                status,
                realCause,
                actionTaken,
                actionNote: cleanActionNote,
                materialsUsed: cleanMaterials,
                fieldGps: fieldGps || item.gps || '',
                finishTime,
                inspector,
                ...(validPhotos.length > 0 ? { photos: validPhotos, photoUrls: validPhotos.map(p => p.viewUrl) } : {}),
                ...(totalPendingOfflinePhotos > 0 ? { pendingOfflinePhotos: totalPendingOfflinePhotos } : {}),
                updatedAt: safeIso,
                needsMainSync: true
            };

            const isDone = status.includes('เสร็จสิ้น');
            item.techReport = rep;
            if (fieldGps && fieldGps !== '-') item.gps = fieldGps;

            if (isDone) {
                stopRealtimeGpsWatch(key);
                delete item.techNav;
                delete item.reopenedAt;
                item.navCancelledAt = safeIso;
                const cancelMap = getCancelledJobNavMap();
                cancelMap[key] = safeIso;
                saveCancelledJobNavMap(cancelMap);
                const closedReg = readClosedReg();
                closedReg[key] = { ...rep };
                delete closedReg[key].needsMainSync;
                writeClosedReg(closedReg);
            } else {
                const closedReg = readClosedReg();
                if (closedReg[key]) { delete closedReg[key]; writeClosedReg(closedReg); }
            }

            let baseText = (item.formattedText || '').split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
            if (jobType === 'outage') {
                if (baseText.includes('meter-form.html?')) {
                    if (!item.meterKey || item.meterKey === '-') item.meterKey = generateRandomTechMeterKey();
                    const shortMeterLink = buildTechMeterFormUrl(item, key, null, true);
                    baseText = baseText.replace(/https?:\/\/[^\s]+meter-form\.html\?[^\s]+/g, shortMeterLink);
                } else if (!baseText.includes('ใบแจ้งสับเปลี่ยนมิเตอร์')) {
                    const checkMeterBlob = `${item.issueType || ''} ${realCause} ${actionTaken}`.toLowerCase().replace(/\s+/g, '');
                    if (checkMeterBlob.includes('มิเตอร์') && !['ต่อสายมิเตอร์', 'ต่อมิเตอร์', 'ต่อกลับมิเตอร์', 'ติดมิเตอร์', 'ใส่มิเตอร์'].some(kw => checkMeterBlob.includes(kw))) {
                        if (!item.meterKey || item.meterKey === '-') item.meterKey = generateRandomTechMeterKey();
                        const shortMeterLink = buildTechMeterFormUrl(item, key, null, true);
                        baseText += `\n\n📄***ใบแจ้งสับเปลี่ยนมิเตอร์ชำรุดมิเตอร์***   \n${shortMeterLink}`;
                    }
                }
            }

            const urg = getJobUrgencyInfo(item, jobType);
            const hdr = jobType === 'outage'
                ? `${urg.dot} งานที่ ${item.jobNo || '-'} กะ ${getEffectiveJobShift(item)} (${item.issueType || '-'})`
                : `${urg.dot} วงจร ${item.circuit || '-'} สถานี${item.station || '-'} (${item.system || '-'})`;
            const gpsLine = rep.fieldGps && rep.fieldGps !== '-' ? `\n📍 พิกัดหน้างาน : ${rep.fieldGps}` : '';
            const photoLines = formatTechPhotosTextLines(rep);
            const fullText = `${baseText}\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---\n${hdr}\n🚦 สถานะ : ${status}\n🔍 สาเหตุจริง : ${realCause}\n🛠️ การแก้ไข : ${actionTaken}\n⏰ เวลาเสร็จ : ${finishTime}\n👷 ผู้ตรวจสอบ : ${inspector}${gpsLine}${photoLines}`;
            item.formattedText = fullText;

            // 🔗 Item 14: ปิดงานกลุ่มเดียวกันพร้อมกัน (Batch Close) หากช่างติ๊กใบงานใกล้เคียงไว้
            let batchClosedCount = 0;
            if (isDone) {
                const checkedSibKeys = Array.from(document.querySelectorAll('#inspectBatchCloseClusterBox .batch-close-sibling-chk:checked'))
                    .map(el => String(el.value || '').trim())
                    .filter(k => k && k !== key);
                if (checkedSibKeys.length > 0) {
                    const closedRegBatch = readClosedReg();
                    const cancelMapBatch = getCancelledJobNavMap();
                    for (const sibKey of checkedSibKeys) {
                        const sIdx = list.findIndex(i => (jobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === sibKey);
                        if (sIdx === -1 || !list[sIdx]) continue;
                        const sibItem = list[sIdx];
                        stopRealtimeGpsWatch(sibKey);
                        delete sibItem.techNav;
                        delete sibItem.reopenedAt;
                        sibItem.navCancelledAt = safeIso;
                        cancelMapBatch[sibKey] = safeIso;
                        const sibRep = {
                            ...rep,
                            fieldGps: rep.fieldGps || sibItem.gps || '',
                            updatedAt: safeIso,
                            needsMainSync: true
                        };
                        sibItem.techReport = sibRep;
                        const sibBase = (sibItem.formattedText || '').split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
                        const sibUrg = getJobUrgencyInfo(sibItem, jobType);
                        const sibHdr = jobType === 'outage'
                            ? `${sibUrg.dot} งานที่ ${sibItem.jobNo || '-'} กะ ${getEffectiveJobShift(sibItem)} (${sibItem.issueType || '-'})`
                            : `${sibUrg.dot} วงจร ${sibItem.circuit || '-'} สถานี${sibItem.station || '-'} (${sibItem.system || '-'})`;
                        const sibGpsLine = sibRep.fieldGps && sibRep.fieldGps !== '-' ? `\n📍 พิกัดหน้างาน : ${sibRep.fieldGps}` : '';
                        sibItem.formattedText = `${sibBase}\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---\n${sibHdr}\n🚦 สถานะ : ${status}\n🔍 สาเหตุจริง : ${realCause}\n🛠️ การแก้ไข : ${actionTaken}\n⏰ เวลาเสร็จ : ${finishTime}\n👷 ผู้ตรวจสอบ : ${inspector}${sibGpsLine}${photoLines}`;
                        const cleanClosedCopy = { ...sibRep };
                        delete cleanClosedCopy.needsMainSync;
                        closedRegBatch[sibKey] = cleanClosedCopy;
                        markJobDirtyForPush(sibKey);
                        batchClosedCount++;
                    }
                    if (batchClosedCount > 0) {
                        saveCancelledJobNavMap(cancelMapBatch);
                        writeClosedReg(closedRegBatch);
                    }
                }
            }

            localStorage.setItem(sk, JSON.stringify(list));
            markJobDirtyForPush(key);

            // 📲 Item 5: ยิง Web Push แจ้งกลับศูนย์สั่งการ/ชชง. ทันทีเมื่อช่างปิดงานสำคัญ (งานสถานี TR/TL หรือจุดไฟดับซ้ำ 7 วัน)
            if (isDone && !Core?.simSandbox?.active && navigator.onLine !== false) {
                const hsCheck = detectRepeatOutageHotspot(item, list, jobType);
                if (jobType === 'fault' || (hsCheck && hsCheck.isRepeat && hsCheck.totalCount7d >= 2)) {
                    const createdMs = getJobCreatedTimeMs(item);
                    const slaMins = createdMs > 0 ? Math.max(1, Math.round((Date.now() - createdMs) / 60000)) : 0;
                    triggerJobClosedWebPushQuietly(item, key, jobType, jobOwnerGrp, rep, slaMins);
                }
            }

            closeInspectModal(true);
            renderJobCards(true);
            const batchSuffix = batchClosedCount > 0 ? ` (+ปิดงานกลุ่มเดียวกันอีก ${batchClosedCount} ใบ)` : '';
            const savedMsg = offlineQueuedCandidates.length > 0
                ? `✅ บันทึกผลตรวจแล้ว${batchSuffix} (พักรูปออฟไลน์ ${offlineQueuedCandidates.length} รูป)`
                : `✅ บันทึกผลตรวจสอบและคัดลอกข้อความสำเร็จ!${batchSuffix}`;
            copyTextToClipboard(fullText, savedMsg);
            if (sendToLine) {
                window.open('https://line.me/R/share?text=' + encodeURIComponent(fullText), '_blank');
            }
            await pushAllJobsToCloud(true);
            if (offlineQueuedCandidates.length > 0 && navigator.onLine !== false) {
                setTimeout(() => { flushOfflineTechPhotoQueue(); }, 1500);
            }
        } finally {
            isSubmittingTechReport = false;
        }
    }

    let isFlushingOfflinePhotoQueue = false;
    async function flushOfflineTechPhotoQueue() {
        if (isFlushingOfflinePhotoQueue || navigator.onLine === false) return 0;
        if (localStorage.getItem('elec_app_logged_in') !== 'true' || isViewerRole()) return 0;
        if (!window.PeaIdbStore?.getOfflinePhotoQueue) return 0;

        isFlushingOfflinePhotoQueue = true;
        let uploadedCount = 0;
        try {
            if (window.PeaIdbStore.isHydrating?.()) {
                await window.PeaIdbStore.ready;
            }
            const queue = await window.PeaIdbStore.getOfflinePhotoQueue();
            if (!Array.isArray(queue) || queue.length === 0) return 0;

            const { authUser, authToken } = getStoredTechAuthPair();
            if (!authUser || !authToken) return 0;

            for (const qItem of queue) {
                if (!qItem || !qItem.rawBase64 || !qItem.jobKey) {
                    if (qItem?.queueId) await window.PeaIdbStore.removeOfflinePhotosByIds([qItem.queueId]);
                    continue;
                }
                if (navigator.onLine === false) break;
                try {
                    Core.unlockCloudWrite(25000);
                    const targetGrp = normTechGrp(qItem.ownerGroup || getCurrentUserGroup() || 'กฟส.บึง') || 'กฟส.บึง';
                    let apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
                    const payloadStr = JSON.stringify({
                        action: 'uploadJobPhoto',
                        group: targetGrp,
                        authUser,
                        authToken,
                        jobLabel: qItem.jobLabel || 'OfflineJob',
                        mimeType: 'image/jpeg',
                        base64Data: qItem.rawBase64
                    });
                    let res = await fetch(apiUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: payloadStr
                    });
                    let data = await res.json();
                    const routeSig = handleCloudNodeRoutingSignals(data, targetGrp);
                    if (routeSig === 'wrongNode' && data?.targetApiUrl) {
                        apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
                        res = await fetch(apiUrl, {
                            method: 'POST',
                            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                            body: payloadStr
                        });
                        data = await res.json();
                        handleCloudNodeRoutingSignals(data, targetGrp);
                    }
                    if (data?.status === 'ok' && data.viewUrl) {
                        const sk = qItem.storageKey || (qItem.jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all');
                        const isFault = sk === 'fault_reports_all';
                        const list = JSON.parse(localStorage.getItem(sk) || '[]');
                        const jIdx = list.findIndex(i => (isFault ? i?.timestamp : i?.dateTimeSaved) === qItem.jobKey);
                        const newPhotoObj = {
                            id: data.fileId || '',
                            viewUrl: data.viewUrl,
                            thumbUrl: data.thumbUrl || data.viewUrl,
                            directUrl: data.directUrl || ''
                        };
                        if (jIdx !== -1 && list[jIdx]) {
                            const job = list[jIdx];
                            const curRep = job.techReport || {};
                            const prevPhotos = getNormalizedReportPhotos(curRep);
                            const mergedPhotos = [...prevPhotos, newPhotoObj].slice(0, 4);
                            const nextPending = Math.max(0, Number(curRep.pendingOfflinePhotos || 1) - 1);
                            const nextIso = new Date(Math.max(Date.now(), parseTechDateTimeMs(curRep.updatedAt) + 1000)).toISOString();
                            const updatedRep = {
                                ...curRep,
                                photos: mergedPhotos,
                                photoUrls: mergedPhotos.map(p => p.viewUrl),
                                updatedAt: nextIso,
                                needsMainSync: true
                            };
                            if (nextPending > 0) updatedRep.pendingOfflinePhotos = nextPending;
                            else delete updatedRep.pendingOfflinePhotos;
                            job.techReport = updatedRep;
                            if (typeof job.formattedText === 'string' && job.formattedText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---')) {
                                const stripped = job.formattedText.replace(/\n📷 ภาพถ่ายหน้างาน[\s\S]*$/, '');
                                job.formattedText = stripped + formatTechPhotosTextLines(updatedRep);
                            }
                            localStorage.setItem(sk, JSON.stringify(list));

                            const closedReg = readClosedReg();
                            if (closedReg[qItem.jobKey]) {
                                const cCopy = { ...updatedRep };
                                delete cCopy.needsMainSync;
                                closedReg[qItem.jobKey] = cCopy;
                                writeClosedReg(closedReg);
                            }
                            markJobDirtyForPush(qItem.jobKey);
                        }
                        await window.PeaIdbStore.removeOfflinePhotosByIds([qItem.queueId]);
                        uploadedCount++;
                    }
                } catch (e) {
                    break;
                }
            }

            if (uploadedCount > 0) {
                renderJobCards(true);
                showToast(`☁️ ซิงค์รูปถ่ายออฟไลน์ขึ้นระบบสำเร็จ ${uploadedCount} รูป`);
                await pushAllJobsToCloud(true);
            }
        } finally {
            isFlushingOfflinePhotoQueue = false;
            scheduleOfflineQueueBarRefresh();
        }
        return uploadedCount;
    }
    window.flushOfflineTechPhotoQueue = flushOfflineTechPhotoQueue;

    let offlineQueueRefreshTimer = null;
    function countLocalDirtySyncItems() {
        let dirtyJobsCount = 0;
        const delReg = getDeletedJobsRegistry();
        const scanKey = (storageKey, isF) => {
            try {
                const arr = JSON.parse(localStorage.getItem(storageKey) || '[]');
                arr.forEach(it => {
                    const rk = it?.[isF ? 'timestamp' : 'dateTimeSaved'];
                    if (!rk || delReg[rk] || !canCurrentUserSeeJob(it)) return;
                    if (it.pendingInitialUpload || it.techReport?.needsMainSync || it.techNav?.needsMainSync || dirtyJobKeysForDelta.has(rk)) {
                        dirtyJobsCount++;
                    }
                });
            } catch (e) {}
        };
        scanKey('elecReportsComplete_all', false);
        scanKey('fault_reports_all', true);
        const hasOtherPending = dirtyTechLocKeys.size > 0 || localStorage.getItem('elec_scada_pins_dirty') === 'true';
        return dirtyJobsCount + (hasOtherPending && dirtyJobsCount === 0 ? 1 : 0);
    }

    async function updateTechOfflineSyncQueueBarUI() {
        const bar = document.getElementById('techOfflineSyncQueueBar');
        if (!bar) return;
        if (localStorage.getItem('elec_app_logged_in') !== 'true' || isViewerRole()) {
            bar.classList.add('hidden');
            return;
        }
        let offlinePhotosCount = 0;
        if (window.PeaIdbStore?.getOfflinePhotoQueue) {
            try {
                const q = await window.PeaIdbStore.getOfflinePhotoQueue();
                if (Array.isArray(q)) offlinePhotosCount = q.length;
            } catch (e) {}
        }
        const dirtyItemsCount = countLocalDirtySyncItems();
        const isOffline = navigator.onLine === false;

        if (dirtyItemsCount <= 0 && offlinePhotosCount <= 0) {
            bar.classList.add('hidden');
            return;
        }

        const txtEl = document.getElementById('techOfflineSyncQueueText');
        const dotEl = document.getElementById('techOfflineSyncQueueDot');
        const btnEl = document.getElementById('techOfflineSyncRetryBtn');

        const parts = [];
        if (dirtyItemsCount > 0) parts.push(`${dirtyItemsCount} รายการงาน`);
        if (offlinePhotosCount > 0) parts.push(`${offlinePhotosCount} รูปถ่าย`);
        const summaryStr = parts.join(' + ');

        if (txtEl) {
            txtEl.textContent = isOffline
                ? `📴 ออฟไลน์ — พักคิวรอส่งอัตโนมัติ: ${summaryStr}`
                : `☁️ คิวออฟไลน์รอซิงค์ขึ้นคลาวด์: ${summaryStr}`;
        }
        if (dotEl) {
            dotEl.className = isOffline
                ? 'inline-block w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0'
                : 'inline-block w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0';
        }
        if (btnEl && !btnEl.dataset.busy) {
            btnEl.textContent = isOffline ? '📴 รอสัญญาณเน็ต' : '🔄 ส่งขึ้นคลาวด์ทันที';
        }
        bar.classList.remove('hidden');
    }

    function scheduleOfflineQueueBarRefresh() {
        if (offlineQueueRefreshTimer) clearTimeout(offlineQueueRefreshTimer);
        offlineQueueRefreshTimer = setTimeout(() => {
            offlineQueueRefreshTimer = null;
            updateTechOfflineSyncQueueBarUI();
        }, 120);
    }

    async function retryAllOfflineTechSyncNow() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        if (navigator.onLine === false) {
            showToast('📴 ขณะนี้ยังไม่มีสัญญาณอินเทอร์เน็ต ระบบจะส่งคิวให้อัตโนมัติทันทีที่ออนไลน์');
            updateTechOfflineSyncQueueBarUI();
            return;
        }
        const btn = document.getElementById('techOfflineSyncRetryBtn');
        if (btn) {
            btn.dataset.busy = '1';
            btn.disabled = true;
            btn.textContent = '⏳ กำลังซิงค์...';
        }
        try {
            await flushOfflineTechPhotoQueue();
            await pushAllJobsToCloud(true);
            await syncJobsFromCloud(true);
            await updateTechOfflineSyncQueueBarUI();
            const remainDirty = countLocalDirtySyncItems();
            if (remainDirty === 0) {
                showToast('✅ ส่งข้อมูลคิวออฟไลน์ทั้งหมดขึ้นคลาวด์เรียบร้อยแล้ว!');
            } else {
                showToast('⚠️ ส่งข้อมูลบางส่วนแล้ว กรุณากดลองใหม่อีกครั้งเมื่อสัญญาณเสถียร');
            }
        } finally {
            if (btn) {
                delete btn.dataset.busy;
                btn.disabled = false;
            }
            updateTechOfflineSyncQueueBarUI();
        }
    }

    async function reopenClosedJob(key, jobType = 'outage') {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        showCustomConfirm('ต้องการเปิดใบงานนี้ซ้ำและย้ายกลับไปยังช่อง "รอแก้ไข" ใช่หรือไม่?', async () => {
            Core.unlockCloudWrite(25000);
            const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
            const list = JSON.parse(localStorage.getItem(sk) || '[]');
            const idx = list.findIndex(i => (jobType === 'fault' ? i?.timestamp : i?.dateTimeSaved) === key);
            if (idx === -1) return;

            const item = list[idx];
            const prevRepMs = parseTechDateTimeMs(item.techReport?.updatedAt);
            const reopenIso = new Date(Math.max(Date.now(), prevRepMs > 0 ? prevRepMs + 2000 : 0)).toISOString();

            delete item.techReport;
            delete item.techNav;
            item.reopenedAt = reopenIso;
            item.formattedText = (item.formattedText || '').split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
            localStorage.setItem(sk, JSON.stringify(list));

            const closedReg = readClosedReg();
            if (closedReg[key]) { delete closedReg[key]; writeClosedReg(closedReg); }

            markJobDirtyForPush(key);
            switchStatusTab('pending');
            showToast('🔄 ย้ายใบงานกลับไปช่อง "รอแก้ไข" เรียบร้อยแล้ว');
            await pushAllJobsToCloud(true);
        }, '🔄 ยืนยันการเปิดใบงานซ้ำ');
    }

    function stopActiveVoiceSession() {
        if (autoSubmitVoiceTimer) {
            clearTimeout(autoSubmitVoiceTimer);
            autoSubmitVoiceTimer = null;
        }
        document.getElementById('voiceAutoSaveBanner')?.remove();
        if (activeVoiceRecognition) {
            try { activeVoiceRecognition.stop(); } catch (e) {}
            activeVoiceRecognition = null;
        }
    }

    function startVoice(inputId) {
        cancelVoiceAutoSubmit();
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { showToast('⚠️ เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง'); return; }
        const el = document.getElementById(inputId);
        if (!el) return;

        stopActiveVoiceSession();
        const rec = new SR();
        activeVoiceRecognition = rec;
        rec.lang = 'th-TH';
        rec.onstart = () => showToast('🎙️ กำลังฟัง... พูดได้เลยครับ');
        rec.onresult = e => {
            const txt = e.results[0][0].transcript;
            el.value = el.value ? `${el.value} ${txt}` : txt;
            el.dispatchEvent(new Event('input', { bubbles: true }));
        };
        rec.onerror = () => showToast('❌ รับเสียงไม่สำเร็จ กรุณาลองใหม่');
        rec.onend = () => { if (activeVoiceRecognition === rec) activeVoiceRecognition = null; };
        rec.start();
    }

    function cancelVoiceAutoSubmit() {
        if (autoSubmitVoiceTimer) {
            clearTimeout(autoSubmitVoiceTimer);
            autoSubmitVoiceTimer = null;
        }
        const bar = document.getElementById('voiceAutoSaveBanner');
        if (bar) bar.remove();
    }

    function parseSpokenRepairSummary(spokenText) {
        const clean = String(spokenText || '').trim();
        const presetCauses = [
            [/ฟิวส์แรงต่ำขาด|ฟิวส์ขาด/, 'ฟิวส์แรงต่ำขาด'],
            [/ฟิวส์แรงสูงขาด|ดรอปเอาท์|ดรอปฟิวส์/, 'ฟิวส์แรงสูงขาด (Drop Out Fuse)'],
            [/กิ่งไม้|ต้นไม้/, 'กิ่งไม้แตะสายไฟ / ต้นไม้ล้มทับสาย'],
            [/กระรอก|นก|งู|สัตว์/, 'สัตว์เลื้อยคลาน / นก / กระรอก'],
            [/สายเมน.*หลวม|จุดต่อ.*ช็อต|ขั้วหลวม/, 'สายเมนเข้าบ้านหลวม / ช็อตที่จุดต่อ'],
            [/มิเตอร์ชำรุด|ขั้วมิเตอร์ไหม้|มิเตอร์ไหม้/, 'มิเตอร์ชำรุด / ขั้วมิเตอร์ไหม้'],
            [/เบรกเกอร์|ภายในบ้าน/, 'เบรกเกอร์/อุปกรณ์ภายในบ้านผู้ใช้ไฟชำรุด'],
            [/ไฟปกติ|กระแสไฟปกติ/, 'ตรวจสอบแล้วกระแสไฟปกติ']
        ];

        const actionMatch = clean.match(/(เปลี่ยน|ดำเนินการ|แก้ไข|ตัดกิ่งไม้|ริดกิ่งไม้|สับเปลี่ยน|ต่อสาย|ขันแน่น|พันเทป|ยกเบรกเกอร์|จ่ายไฟ).*/);
        let cause = '';
        let action = '';

        for (const [re, label] of presetCauses) {
            if (re.test(clean)) { cause = label; break; }
        }
        if (actionMatch) {
            action = actionMatch[0].trim();
            if (!cause) cause = clean.slice(0, actionMatch.index).trim();
        }
        if (!cause) cause = clean;
        if (!action) action = `${clean} (ดำเนินการแก้ไขและจ่ายไฟคืนปกติ)`;
        return { cause, action };
    }

    function quickVoiceCloseJob(key, jobType = 'outage', btnEl = null) {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            openInspectModal(key, jobType);
            showToast('⚠️ เบราว์เซอร์ไม่รองรับคำสั่งเสียง กรุณากดไมค์บนแป้นพิมพ์');
            return;
        }

        ensureTechAudioUnlocked();
        stopActiveVoiceSession();
        const origHtml = btnEl ? btnEl.innerHTML : '';
        if (btnEl) {
            btnEl.innerHTML = '🎙️ กำลังฟัง...';
            btnEl.classList.add('animate-pulse', 'ring-2', 'ring-amber-300');
        }

        const rec = new SR();
        activeVoiceRecognition = rec;
        rec.lang = 'th-TH';
        showToast('🎙️ พูดสาเหตุและการแก้ไขได้เลย เช่น "ฟิวส์แรงต่ำขาด เปลี่ยนฟิวส์ 30A จ่ายไฟปกติ"');

        const restoreBtn = () => {
            if (btnEl) {
                btnEl.innerHTML = origHtml || '🎙️ พูดปิดงาน';
                btnEl.classList.remove('animate-pulse', 'ring-2', 'ring-amber-300');
            }
        };

        rec.onresult = e => {
            restoreBtn();
            const transcript = (e.results?.[0]?.[0]?.transcript || '').trim();
            if (!transcript) return;

            openInspectModal(key, jobType);
            const parsed = parseSpokenRepairSummary(transcript);
            const statusEl = document.getElementById('techStatusInput');
            const causeEl = document.getElementById('techCauseInput');
            const actionEl = document.getElementById('techActionInput');
            if (statusEl) statusEl.value = 'แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว)';
            if (causeEl) causeEl.value = parsed.cause;
            if (actionEl) actionEl.value = parsed.action;

            cancelVoiceAutoSubmit();
            const modalRoot = document.getElementById('inspectModal');
            const modalBody = document.querySelector('#inspectModal .p-4.overflow-y-auto');
            if (modalBody) {
                const bar = document.createElement('div');
                bar.id = 'voiceAutoSaveBanner';
                bar.className = 'p-2.5 bg-amber-50 border-2 border-amber-400 rounded-xl text-amber-950 text-xs font-bold flex items-center justify-between gap-2';
                bar.innerHTML = `<span class="min-w-0 truncate">🎙️ "${escapeHtmlStr(transcript)}" — ปิดงานอัตโนมัติใน 3 วิ</span><button type="button" id="cancelVoiceAutoSaveBtn" onclick="cancelVoiceAutoSubmit()" class="bg-amber-600 text-white px-2.5 py-1 rounded-lg text-[11px] shrink-0">⏸️ แก้ไข/แนบรูป</button>`;
                modalBody.insertBefore(bar, modalBody.firstChild);

                // หยุดเวลานับถอยหลังทันทีหากช่างแตะปุ่มใดๆ (รวมปุ่ม GPS / ไมค์ / แนบรูป / ช่องกรอกข้อความ) ในหน้าต่างโมดอล
                (modalRoot || modalBody).querySelectorAll('input, textarea, select, label, button').forEach(inp => {
                    if (inp.id === 'cancelVoiceAutoSaveBtn') return;
                    inp.addEventListener('pointerdown', cancelVoiceAutoSubmit, { once: true });
                    inp.addEventListener('focus', cancelVoiceAutoSubmit, { once: true });
                });
            }

            autoSubmitVoiceTimer = setTimeout(() => {
                cancelVoiceAutoSubmit();
                submitTechReport(false);
            }, 3200);
        };
        rec.onerror = () => { restoreBtn(); showToast('❌ ไม่ได้ยินเสียงพูด กรุณาแตะลองใหม่อีกครั้ง'); };
        rec.onend = () => { restoreBtn(); if (activeVoiceRecognition === rec) activeVoiceRecognition = null; };
        rec.start();
    }

    // ========================================================================
    // 10. ส่งออกฟังก์ชันสู่ Global & เริ่มต้นระบบหน้าช่างอัตโนมัติ (Staggered 40-Group Ready)
    // ========================================================================
    Object.assign(window, {
        handleTechLogin, handleTechLogout, checkTechAuth, goBackToMainPage, updateRoleNavigationUI, onTechAdminBranchChange,
        openTechOnlineModal, toggleGpsTracking, toggleSoundAlert, captureCurrentTechGpsForModal,
        recordCurrentTechGpsLocation, calculateInstantRouteFallback, formatRealtimeNavHtml,
        requestScreenWakeLock, releaseScreenWakeLockIfIdle,
        syncJobsFromCloud, pushAllJobsToCloud, ensureTechXlsxLoaded,
        switchStatusTab, selectShiftFilter, switchJobTypeAndPending,
        onTechDateInputChanged, setTechDateFilterToday, clearTechDateFilter,
        renderJobCards, loadMoreTechJobCards, copyJobTextFromTech,
        openTechResetArchiveModal, closeTechResetArchiveModal, refreshTechResetModalStats, exportTechArchiveOnly, executeTechExportAndReset,
        handleStartNavigation, handleCancelNavigation,
        startEquipmentNavigation, stopEquipmentNavigation, getActiveEquipmentNavItems, updateEquipNavFloatingBanner,
        toggleRepairJobsMapCollapse, toggleRepairJobsMapFullscreen, toggleRepairJobTooltips, focusJobOnRepairMap, extractCoordsFromJob,
        openInspectModal, closeInspectModal, submitTechReport, reopenClosedJob, startVoice,
        quickVoiceCloseJob, cancelVoiceAutoSubmit,
        openTechPhotoLightbox, removeModalPendingPhoto, retryModalPhotoUpload,
        openTechMeterFormByKey, openTechMeterFormFromModal, buildTechMeterFormUrl,
        onTechMatSearchInput, clearTechMatSearch, adjustDraftMaterialQty,
        addSelectedMaterialToModal, stepModalMaterialQty, setModalMaterialQty, removeModalSelectedMaterial,
        openMaterialCatalogModal, closeMaterialCatalogModal, renderMaterialCatalogList,
        saveMaterialCatalogForm, startEditMaterialCatalogItem, cancelEditMaterialCatalogItem,
        removeMaterialCatalogItemUI, confirmRestoreDefaultMaterials,
        openMaterialSummaryModal, closeMaterialSummaryModal, setMaterialSummaryPeriod,
        refreshMaterialSummaryView, copyMaterialSummaryToClipboard, onMaterialSummaryLineShareClick, exportMaterialSummaryFile,
        updateTechOfflineSyncQueueBarUI, retryAllOfflineTechSyncNow,
        saveCurrentInspectModalDraft, discardCurrentInspectModalDraft
    });

    async function triggerJobClosedWebPushQuietly(item, key, jobType, branchGroup, rep, slaMinutes) {
        try {
            const { authUser, authToken } = getStoredTechAuthPair();
            if (!authUser || !authToken) return;
            const targetGrp = normTechGrp(branchGroup || 'กฟส.บึง') || 'กฟส.บึง';
            const apiUrl = buildAuthedTechRequestUrl(targetGrp, false);
            if (!apiUrl) return;
            const titleText = jobType === 'fault'
                ? `วงจร ${item.circuit || '-'} สถานี${item.station || '-'}`
                : `งานที่ ${item.jobNo || '-'} (${item.issueType || 'ไฟขัดข้อง'})`;
            const locText = jobType === 'fault'
                ? String(item.zone || item.cause || '').trim()
                : `${item.area || ''} ${item.address || ''}`.trim();
            await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'notifyJobClosedPush',
                    authUser,
                    authToken,
                    group: targetGrp,
                    branchGroup: targetGrp,
                    jobId: String(key || ''),
                    jobType,
                    title: titleText,
                    locationText: locText,
                    inspector: rep?.inspector || authUser,
                    finishTime: rep?.finishTime || '',
                    slaMinutes: Number(slaMinutes || 0),
                    realCause: rep?.realCause || ''
                })
            });
        } catch (e) {}
    }

    // 📖 Item 13: แบนเนอร์แจ้งเตือนบันทึกส่งต่อเวรจากกะก่อนหน้าที่ยังไม่ได้กดรับทราบ
    function readActiveBranchHandoverLogs() {
        const activeBr = isCurrentUserAdmin()
            ? normTechGrp(localStorage.getItem('elec_app_current_group') || getCurrentUserGroup() || 'กฟส.บึง')
            : normTechGrp(getCurrentUserGroup() || 'กฟส.บึง');
        const map = new Map();
        const ingest = (arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach(it => {
                if (!it || !it.id || it.deleted || it._deleted) return;
                const prev = map.get(it.id);
                if (!prev || (Date.parse(it.updatedAt || '') || 0) >= (Date.parse(prev.updatedAt || '') || 0)) {
                    map.set(it.id, it);
                }
            });
        };
        try {
            ingest(JSON.parse(localStorage.getItem('elec_scada_shift_handover_v1') || '[]'));
        } catch (e) {}
        try {
            const locMap = getTechLocationsMap();
            Object.keys(locMap || {}).forEach(k => {
                if (!k.startsWith('__SHIFT_HANDOVER_V1__')) return;
                const rawJson = locMap[k]?.recordsJson || locMap[k]?.payloadJson || '';
                if (rawJson) ingest(JSON.parse(rawJson));
            });
        } catch (e) {}
        const all = Array.from(map.values());
        const scoped = all
            .filter(r => !activeBr || !r.ownerGroup || normTechGrp(r.ownerGroup) === activeBr)
            .sort((a, b) => (Date.parse(b.createdAt || b.updatedAt || '') || 0) - (Date.parse(a.createdAt || a.updatedAt || '') || 0));
        return { activeBr: activeBr || 'กฟส.บึง', all, scoped };
    }

    let currentAlertHandoverId = '';
    function refreshShiftHandoverAlertBanner() {
        const bar = document.getElementById('techShiftHandoverAlertBar');
        if (!bar) return;
        if (localStorage.getItem('elec_app_logged_in') !== 'true') {
            bar.classList.add('hidden');
            return;
        }
        const { scoped } = readActiveBranchHandoverLogs();
        const latestUnacked = scoped.find(r => !String(r.ackAt || '').trim() && !String(r.ackBy || '').trim());
        if (!latestUnacked) {
            currentAlertHandoverId = '';
            bar.classList.add('hidden');
            return;
        }
        currentAlertHandoverId = String(latestUnacked.id || '');
        const titleEl = document.getElementById('techShiftHandoverAlertTitle');
        const bodyEl = document.getElementById('techShiftHandoverAlertBody');
        if (titleEl) {
            titleEl.textContent = `ส่งต่อเวร ${latestUnacked.shiftLabel || 'กะก่อนหน้า'} (โดย ${latestUnacked.outgoingUser || 'เวรก่อนหน้า'}) — รอกดรับทราบ`;
        }
        if (bodyEl) {
            bodyEl.textContent = String(latestUnacked.note || '').replace(/\s+/g, ' ').trim().slice(0, 240);
        }
        bar.classList.remove('hidden');
    }

    async function acknowledgeShiftHandoverFromTechBar() {
        if (isViewerRole()) { showToast(VIEWER_LOCK_MSG); return; }
        const { activeBr, all, scoped } = readActiveBranchHandoverLogs();
        const target = scoped.find(r => String(r.id) === currentAlertHandoverId) || scoped.find(r => !r.ackAt && !r.ackBy);
        if (!target) {
            refreshShiftHandoverAlertBanner();
            return;
        }
        const nowIso = new Date().toISOString();
        const userDisp = formatTechDisplayName(localStorage.getItem('elec_app_current_user') || 'ช่างเวร');
        const updatedAll = all.map(r => (r && r.id === target.id)
            ? { ...r, ackBy: userDisp, ackAt: nowIso, updatedAt: nowIso }
            : r
        );
        try {
            localStorage.setItem('elec_scada_shift_handover_v1', JSON.stringify(updatedAll.slice(-250)));
            const grp = normTechGrp(target.ownerGroup || activeBr || 'กฟส.บึง') || 'กฟส.บึง';
            const branchSubset = updatedAll.filter(r => r && (!r.ownerGroup || normTechGrp(r.ownerGroup) === grp)).slice(-120);
            const shardKey = `__SHIFT_HANDOVER_V1__${grp}`;
            const locMap = getTechLocationsMap();
            locMap[shardKey] = {
                name: shardKey,
                username: '',
                group: grp,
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
            localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
            dirtyTechLocKeys.add(shardKey);
            localStorage.setItem('elec_tech_has_pending_push', 'true');
            refreshShiftHandoverAlertBanner();
            showToast(`✅ ยืนยันรับทราบเวรต่อจาก ${target.outgoingUser || 'กะก่อนหน้า'} แล้ว`);
            await pushAllJobsToCloud(true);
        } catch (e) {}
    }

    function switchJobTabFromOmnibox(jobType = 'outage') {
        const cleanType = jobType === 'fault' ? 'fault' : 'outage';
        const selType = document.getElementById('filterJobType');
        if (selType) selType.value = cleanType;
        switchStatusTab('all');
    }

    function openInspectModalByRawKey(jobType, rawKey) {
        const cleanType = jobType === 'fault' ? 'fault' : 'outage';
        switchJobTabFromOmnibox(cleanType);
        if (rawKey) openInspectModal(rawKey, cleanType);
    }

    Object.assign(window, {
        switchJobTab: switchJobTabFromOmnibox,
        openInspectModalByRawKey,
        applyMaterialKitInInspectModal,
        saveCurrentSelectionAsCustomKit,
        confirmSaveCustomKitName,
        removeCustomMaterialKitUI,
        toggleInspectRosterNameChip,
        refreshShiftHandoverAlertBanner,
        acknowledgeShiftHandoverFromTechBar,
        __peaTechJobsTestHooks: {
            detectRepeatOutageHotspot,
            formatJobSlaElapsedInfo,
            extract12DigitCaNumbers
        }
    });

    Core.onRealtimeChange(keys => {
        if (keys.some(k => k === 'elecReportsComplete_all' || k === 'fault_reports_all' || k.includes('jobs_registry') || k.includes('cancelled') || k === 'elec_pea_material_catalog_v1')) {
            checkNewIncomingPendingJobs();
            renderJobCards();
            const sumModal = document.getElementById('techMaterialSummaryModal');
            if (sumModal && !sumModal.classList.contains('hidden')) {
                refreshMaterialSummaryView();
            }
        }
        if (keys.some(k => k === 'elec_tech_locations_map' || k.includes('equip_nav') || k === 'elec_scada_shift_handover_v1')) {
            updateEquipNavFloatingBanner();
            updateTechOnlineCountUI();
            syncMaterialCatalogFromLocationsMap();
            refreshShiftHandoverAlertBanner();
            const activeBr = isCurrentUserAdmin()
                ? normTechGrp(localStorage.getItem('elec_app_current_group') || '')
                : normTechGrp(getCurrentUserGroup() || 'กฟส.บึง');
            const curRstMs = Number(Core.getBranchJobResetMeta?.(activeBr || undefined)?.lastResetAtMs || 0);
            if (curRstMs > 0 && curRstMs !== lastObservedTechResetMs) {
                const hadPrevBaseline = (lastObservedTechResetMs > 0);
                lastObservedTechResetMs = curRstMs;
                lastRenderedCardsSignature = '';
                lastRepairJobsSignature = '';
                renderJobCards(true);
                if (hadPrevBaseline && navigator.onLine) {
                    syncJobsFromCloud(true);
                }
            }
        }
        if (keys.includes('elec_user_accounts') || keys.includes('elec_app_current_role') || keys.includes('elec_app_current_group')) {
            updateRoleNavigationUI();
            refreshShiftHandoverAlertBanner();
        }
    });

    function bootstrapTechWorkspace() {
        if (hasBootstrappedTechJobs) return;
        hasBootstrappedTechJobs = true;

        try {
            const savedRoutes = JSON.parse(localStorage.getItem('elec_group_nodes_map') || '{}');
            Object.entries(savedRoutes || {}).forEach(([g, info]) => {
                const ng = normTechGrp(g);
                if (ng && info?.customWebAppUrl) runtimeWorkerUrlOverrides[ng] = String(info.customWebAppUrl).trim();
            });
        } catch (e) {}

        if (localStorage.getItem('meter_form_link') === LEGACY_GOOGLE_METER_LINK) {
            localStorage.setItem('meter_form_link', getTechMeterFormBaseUrl());
        }

        ['searchJobKeyword', 'filterJobType', 'sortJobOrder'].forEach(id => {
            document.getElementById(id)?.addEventListener('input', () => { techVisibleCardLimit = TECH_CARDS_PAGE_SIZE; });
            document.getElementById(id)?.addEventListener('change', () => { techVisibleCardLimit = TECH_CARDS_PAGE_SIZE; });
        });

        updateSoundToggleButtonUI();
        updateGpsToggleButtonUI();
        syncDateFilterButtonsUI();
        checkTechAuth();
        ensureInspectModalExtrasInjected();
        syncMaterialCatalogFromLocationsMap();
        refreshShiftHandoverAlertBanner();

        try {
            const urlParams = new URLSearchParams(window.location.search || '');
            const urlJobType = urlParams.get('jobType');
            if (urlJobType === 'fault' || urlJobType === 'outage') {
                const selType = document.getElementById('filterJobType');
                if (selType) selType.value = urlJobType;
                const selStatus = document.getElementById('filterJobStatus');
                if (selStatus) selStatus.value = 'pending';
            }
        } catch (e) {}

        if (navigator.serviceWorker && typeof navigator.serviceWorker.addEventListener === 'function') {
            navigator.serviceWorker.addEventListener('message', (ev) => {
                const msg = ev?.data;
                if (msg && msg.type === 'SELECT_TECH_JOB_TYPE_FROM_PUSH' && (msg.jobType === 'fault' || msg.jobType === 'outage')) {
                    switchJobTypeAndPending(msg.jobType);
                    if (localStorage.getItem('elec_app_logged_in') === 'true') {
                        syncJobsFromCloud(true);
                    }
                }
            });
        }

        renderJobCards(true);
        scheduleOfflineQueueBarRefresh();

        if (localStorage.getItem('elec_app_logged_in') === 'true') {
            const initBr = isCurrentUserAdmin()
                ? normTechGrp(localStorage.getItem('elec_app_current_group') || '')
                : normTechGrp(getCurrentUserGroup() || 'กฟส.บึง');
            lastObservedTechResetMs = Number(Core.getBranchJobResetMeta?.(initBr || undefined)?.lastResetAtMs || 0);
            initTechGpsTracker(false);
            syncJobsFromCloud(true).then(() => {
                setTimeout(upgradeRepairJobsShortLinks, 600);
                setTimeout(() => { flushOfflineTechPhotoQueue(); }, 1800);
                scheduleOfflineQueueBarRefresh();
                refreshShiftHandoverAlertBanner();
            });
        }

        window.addEventListener('online', () => {
            scheduleOfflineQueueBarRefresh();
            setTimeout(() => {
                flushOfflineTechPhotoQueue();
                pushAllJobsToCloud(true);
            }, 800);
        });
        window.addEventListener('offline', () => {
            scheduleOfflineQueueBarRefresh();
        });

        const isEmbeddedFrameHiddenInParent = () => {
            try {
                const fe = window.frameElement;
                if (!fe) return false;
                if (fe.closest?.('.hidden')) return true;
                const r = fe.getBoundingClientRect?.();
                return Boolean(r && (r.width === 0 || r.height === 0));
            } catch (e) {
                return false;
            }
        };

        // อัปเดตเวลานับถอยหลังการเดินทางสดทุก 1 วินาทีโดยไม่ยิงเครือข่าย (พักอัตโนมัติเมื่อหน้าผังซ่อนอยู่ในพื้นหลัง)
        setInterval(() => {
            if (document.hidden || isEmbeddedFrameHiddenInParent()) return;
            updateLiveNavDomElements();
            if (document.getElementById('pea-equip-nav-banner')?.style.display === 'block') {
                updateEquipNavFloatingBanner();
            }
        }, 1000);

        // ⚡ สุ่มเหลื่อมเวลาซิงค์ชีตสำรอง 18-23 วินาที (พักการยิงซ้ำเมื่อ iframe ผัง SCADA ถูกพับซ่อนอุ่นไว้หลังหน้าหลัก)
        const scheduleNextTechCloudPoll = () => {
            const jitterMs = 18000 + Math.floor(Math.random() * 5000);
            setTimeout(async () => {
                if (!document.hidden && !isEmbeddedFrameHiddenInParent() && localStorage.getItem('elec_app_logged_in') === 'true') {
                    syncTickCounter++;
                    if (!Core.isEmbeddedIframe) {
                        Core.updateUserOnlineHeartbeat('📱 หน้าช่าง', isGpsTrackingEnabled ? lastKnownTechCoords : null, isGpsTrackingEnabled);
                    }
                    await syncJobsFromCloud(true);
                    flushOfflineTechPhotoQueue();
                    if (!Core.isEmbeddedIframe && !isViewerRole() && (Date.now() - lastIdleHeartbeatWriteMs >= 60000)) {
                        lastIdleHeartbeatWriteMs = Date.now();
                        pushAllJobsToCloud(false);
                    }
                }
                scheduleNextTechCloudPoll();
            }, jitterMs);
        };
        scheduleNextTechCloudPoll();

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && !isEmbeddedFrameHiddenInParent() && localStorage.getItem('elec_app_logged_in') === 'true') {
                resumeMyActiveJobNavWatchIfNeeded();
                flushOfflineTechPhotoQueue();
                if (Date.now() - lastCloudSyncDoneAtMs >= 8000) {
                    syncJobsFromCloud(true);
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', bootstrapTechWorkspace);
    } else {
        bootstrapTechWorkspace();
    }
})();
// ==================== จบไฟล์ tech-jobs.js (v6.9) ====================
