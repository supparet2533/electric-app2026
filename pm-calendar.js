// ============================================================================
// 📅⏰📷📡 PEA SMART GRID — MAINTENANCE SCHEDULE, PHOTO, RADAR & ALERT ENGINE v7.8 (pm-calendar.js)
// ระบบปฏิทินแผนงานบำรุงรักษา + แนบรูป 3 รูป + โซนเรดาร์ & ดูดชื่อสถานที่แจ้งดับไฟ FB/LINE
// + อัปเกรดเชิงลึก v7.8: Strict GMT+7 Time, 40-Branch Worker Routing & Admin Scope Guard,
//   Branch-Isolated Fetch Interceptor, Zombie-Proof Tombstones, Hardened Attr Escape & Real Vision Models
// พาทที่ 1 / 6 : Config, GMT+7 Helpers, 40-Branch Scope, Zombie-Proof Cloud Shard & Cross-Tab Sync
// ============================================================================
(function () {
    'use strict';

    const Core = window.PeaCore;
    const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
    const PM_ACK_LOG_KEY = 'elec_pm_alert_ack_log_v2';
    const PM_SOUND_KEY = 'elec_pm_alert_sound_enabled';
    const PM_REPEAT_EVERY_MIN_KEY = 'elec_pm_repeat_alert_every_min';
    const PM_SHOW_SCADA_DUE_KEY = 'elec_pm_show_scada_due_pins';
    const PM_SHOW_MAP_PINS_KEY = 'elec_pm_show_pins_on_map';
    const PM_MAP_FILTER_MODE_KEY = 'elec_pm_map_pin_filter_mode';
    const PM_LOC_PREFIX = '__PM_SCHEDULE__';
    const PM_SYNC_CHANNEL = 'pea_pm_live_sync_v1';

    const PM_LAST_GROUP_KEY = 'elec_pm_last_group_v1';
    const PM_LAST_USER_KEY = 'elec_pm_last_user_v1';
    const PM_LAST_ROLE_KEY = 'elec_pm_last_role_v1';
    const PM_LAST_API_URL_KEY = 'elec_pm_last_api_url_v1';
    const PM_HAS_SESSION_HISTORY_KEY = 'elec_pm_has_session_history_v1';

    const DEFAULT_STANDARD_ALERT_TIMES = ['00:00', '07:00'];
    const MAX_TOMBSTONE_AGE_MS = 35 * 24 * 60 * 60 * 1000;
    const MAX_DONE_CLOUD_AGE_MS = 60 * 24 * 60 * 60 * 1000;
    const MAX_TOMBSTONE_SYNC_ITEMS = 150;
    const MAX_CLOUD_SYNC_ITEMS = 60;
    const MAX_SHARD_JSON_CHARS = 38000;

    // ค่ากำหนดสำหรับระบบแนบรูปประกอบแผนงาน PM (สูงสุด 3 รูปต่อแผนงาน + ระบบสำรองซิงค์ผ่าน Google Sheets อัตโนมัติเมื่อ Drive API ถูกจำกัดสิทธิ์)
    const MAX_PM_PHOTOS = 3;
    const PM_PHOTO_MAX_DIM = 1280;
    const PM_PHOTO_QUALITY = 0.80;
    const PM_INLINE_PHOTO_STORE_KEY = 'elec_pm_inline_photos_v1';
    const PM_CLOUD_INLINE_MAX_DIM = 560;
    const PM_CLOUD_INLINE_QUALITY = 0.60;
    const PM_CLOUD_INLINE_BUDGET_CHARS = 210000;
    const PM_LOCAL_INLINE_MAX_ITEMS = 30;

    const THAI_MONTHS = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const THAI_DAYS_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

    const PM_CATEGORIES = {
        tree: { key: 'tree', icon: '🌳', name: 'ตัดรอนกิ่งไม้ใกล้แนวสาย', pillCls: 'bg-emerald-100 text-emerald-800 border-emerald-300', barBg: '#10b981', defaultColor: 'emerald' },
        scada: { key: 'scada', icon: '⚡', name: 'ตรวจสวิตช์ / อุปกรณ์ SCADA', pillCls: 'bg-sky-100 text-sky-800 border-sky-300', barBg: '#0284c7', defaultColor: 'sky' },
        tr: { key: 'tr', icon: '🔌', name: 'บำรุงรักษาหม้อแปลง / โหลด', pillCls: 'bg-amber-100 text-amber-900 border-amber-300', barBg: '#f59e0b', defaultColor: 'amber' },
        thermo: { key: 'thermo', icon: '🔥', name: 'ส่องกล้องความร้อน (Thermo)', pillCls: 'bg-rose-100 text-rose-800 border-rose-300', barBg: '#e11d48', defaultColor: 'rose' },
        hotline: { key: 'hotline', icon: '🦺', name: 'HOTLINE เข้าทำงาน', pillCls: 'bg-orange-100 text-orange-900 border-orange-300', barBg: '#ea580c', defaultColor: 'orange' },
        patrol: { key: 'patrol', icon: '🛠️', name: 'แผนดับไฟปฏิบัติงาน / อื่นๆ', pillCls: 'bg-purple-100 text-purple-800 border-purple-300', barBg: '#7c3aed', defaultColor: 'purple' }
    };

    const PM_PIN_COLORS = {
        auto: { key: 'auto', label: 'ตามประเภท', hex: null, grad: null },
        emerald: { key: 'emerald', label: '🟢 เขียว', hex: '#10b981', grad: 'linear-gradient(135deg,#10b981,#047857)' },
        sky: { key: 'sky', label: '🔵 ฟ้า', hex: '#0284c7', grad: 'linear-gradient(135deg,#38bdf8,#0369a1)' },
        amber: { key: 'amber', label: '🟡 เหลืองทอง', hex: '#f59e0b', grad: 'linear-gradient(135deg,#fbbf24,#d97706)' },
        orange: { key: 'orange', label: '🟠 ส้ม', hex: '#ea580c', grad: 'linear-gradient(135deg,#fb923c,#c2410c)' },
        rose: { key: 'rose', label: '🔴 แดง', hex: '#e11d48', grad: 'linear-gradient(135deg,#f43f5e,#be123c)' },
        purple: { key: 'purple', label: '🟣 ม่วง', hex: '#7c3aed', grad: 'linear-gradient(135deg,#a855f7,#6d28d9)' }
    };

    // ========================================================================
    // 1. Safe Cross-Page Wrappers, Strict GMT+7 Time & 40-Branch Helpers
    // ========================================================================
    function getBangkokNowParts(dateOrMs = Date.now()) {
        const rawMs = dateOrMs instanceof Date ? dateOrMs.getTime() : (typeof dateOrMs === 'number' ? dateOrMs : new Date(dateOrMs).getTime());
        const validMs = isNaN(rawMs) ? Date.now() : rawMs;
        const bkk = new Date(validMs + 7 * 3600 * 1000);
        const year = bkk.getUTCFullYear();
        const month = bkk.getUTCMonth();
        const day = bkk.getUTCDate();
        const hours = bkk.getUTCHours();
        const minutes = bkk.getUTCMinutes();
        const seconds = bkk.getUTCSeconds();
        const dayOfWeek = bkk.getUTCDay();
        const isoDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
        return { year, month, day, hours, minutes, seconds, dayOfWeek, isoDate, hhmm };
    }

    function toLocalIsoDate(dateOrMs = Date.now()) {
        return getBangkokNowParts(dateOrMs).isoDate;
    }
    function getTodayIso() {
        return getBangkokNowParts(Date.now()).isoDate;
    }

    function normalizePmDateIso(raw) {
        const s = String(raw || '').trim();
        if (!s || s === '-') return '';
        let y = 0, m = 0, d = 0;
        const isoM = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (isoM) {
            y = parseInt(isoM[1], 10); m = parseInt(isoM[2], 10); d = parseInt(isoM[3], 10);
            if (y > 2400) y -= 543;
        } else {
            const thM = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
            if (!thM) return '';
            d = parseInt(thM[1], 10); m = parseInt(thM[2], 10); y = parseInt(thM[3], 10);
            if (y > 2400) y -= 543;
            if (m > 12 && d <= 12) { const tmp = d; d = m; m = tmp; }
        }
        if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return '';
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (m - 1) || dt.getUTCDate() !== d) return '';
        return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    const initBkk = getBangkokNowParts(Date.now());
    let pmPlans = [];
    let viewYear = initBkk.year;
    let viewMonth = initBkk.month;
    let selectedDateIso = initBkk.isoDate;
    let editingPlanId = null;
    let currentFilterStatus = 'day';
    let calendarLeftViewMode = 'grid';
    let isTechStripCollapsed = false;
    let lastRenderedTechStripSig = '';

    let tempFormCustomTimes = [];
    let lastActivePopupAckTokens = [];
    let lastActivePopupDateIso = '';
    let isPopupOpenedByForcePreview = false;
    const firedAlertTokensInSession = new Set();
    let lastRepeatAlertMinuteKey = '';

    let tempFormPhotoIds = [];
    let originalEditingPhotoIds = [];
    let sessionModalUploadedIds = [];
    let isUploadingModalPhotos = false;
    let tempQuickPhotoIds = [];
    let isUploadingQuickPhotos = false;
    const pmPhotoBlobCache = new Map();
    const pmInlineDataUrlMap = new Map();
    const pmCloudSyncDataUrlMap = new Map();
    const driveApiBlockedGroupsInSession = new Set();
    const pendingVaultFetchSet = new Set();
    let hasLoadedStoredInlinePhotos = false;
    let lightboxActiveObjectUrl = '';
    let lightboxPhotoIds = [];
    let lightboxActiveIdx = 0;
    let lightboxSourcePlanId = '';
    let pendingShareFilesPayload = null;
    let pendingShareObjectUrls = [];
    let isSharingToLineBusy = false;

    function rawGet(key) {
        try {
            return Core && typeof Core.rawStorageGet === 'function' ? Core.rawStorageGet(key) : localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }
    function rawSet(key, val) {
        try {
            if (Core && typeof Core.rawStorageSet === 'function') {
                Core.rawStorageSet(key, String(val));
                return true;
            }
            localStorage.setItem(key, String(val));
            return true;
        } catch (e) {
            return false;
        }
    }

    let isPmSoundEnabled = rawGet(PM_SOUND_KEY) !== 'false';
    let isPmRepeatEveryMin = rawGet(PM_REPEAT_EVERY_MIN_KEY) !== 'false';
    let showScadaDuePins = rawGet(PM_SHOW_SCADA_DUE_KEY) !== 'false';
    let showPmPinsOnMaps = rawGet(PM_SHOW_MAP_PINS_KEY) !== 'false';
    let pmMapFilterMode = rawGet(PM_MAP_FILTER_MODE_KEY) || 'pending';
    let isSyncingPmInternal = false;
    let lastCheckedAlertMinuteKey = '';

    let scadaMapRef = null, scadaPmLayer = null, scadaPmMarkersById = {};
    let repairMapRef = null, repairPmLayer = null, repairPmMarkersById = {};
    let calendarMapInstance = null, calendarPmLayer = null, calendarPmMarkersById = {};
    let formMiniMap = null, formMiniMarker = null, isFormMiniMapOpen = false;
    let formScadaPinsLayer = null, formScadaChainLayer = null;
    let formMiniScadaCanvasRenderer = null, formMiniZoomAnimTimer = null;
    let formMiniMapPickTarget = '22kV'; // '22kV' | '115kV' | 'coord'
    let activeEquipGroupIdxByVolt = { '22kV': 0, '115kV': 0 };
    let tempEquipGroups22kV = [{ circuit: '', devices: ['', ''], pinIds: ['', ''] }];
    let tempEquipGroups115kV = [{ circuit: '', devices: ['', ''], pinIds: ['', ''] }];
    let autoPulledCoordPinId = '';
    let stashedPmSimReturnState = null;
    let pmPinDropModeActive = false, pmPinMoveTargetId = null, leafletLoadPromise = null;
    let pmLineSummaryMode = 'day'; // 'day' | 'week' | 'month'
    let pmLineSummaryDayIso = '';
    let pmLineSummaryWeekStartIso = '';
    let pmLineSummaryYear = 0;
    let pmLineSummaryMonth = 0;
    let pmLineSummaryIncludeDone = false;
    let pmLineSummaryLastCount = 0;
    let pmLineSummaryLastAutoText = '';

    let pmBroadcast = null;
    try { if ('BroadcastChannel' in window) pmBroadcast = new BroadcastChannel(PM_SYNC_CHANNEL); } catch (e) {}
    try {
        if (window.self === window.top && 'serviceWorker' in navigator && navigator.serviceWorker) {
            navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.update())).catch(() => {});
        }
    } catch (e) {}
    function safeEscHtml(str) {
        if (typeof window.escapeHtmlStr === 'function') return window.escapeHtmlStr(str);
        return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function escPmJsAttr(s) {
        return safeEscHtml(
            String(s ?? '')
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/\r/g, '\\r')
                .replace(/\n/g, '\\n')
                .replace(/\u2028/g, '\\u2028')
                .replace(/\u2029/g, '\\u2029')
        );
    }
    function safeToast(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
    }
    function safeIsViewer() {
        if (typeof window.isViewerRole === 'function') return Boolean(window.isViewerRole());
        return (rawGet('elec_app_current_role') || '').trim() === 'viewer';
    }
    function safeIsAdmin() {
        if (typeof window.isCurrentUserAdmin === 'function') return Boolean(window.isCurrentUserAdmin());
        return (rawGet('elec_app_current_role') || '').trim() === 'admin';
    }
    function safeCanEditScada() {
        if (typeof window.canCurrentUserEditScada === 'function') return Boolean(window.canCurrentUserEditScada());
        return !safeIsViewer();
    }
    function safeGetLocMap() {
        if (typeof window.getTechLocationsMap === 'function') return window.getTechLocationsMap() || {};
        try { return JSON.parse(rawGet('elec_tech_locations_map') || '{}') || {}; } catch (e) { return {}; }
    }
    function safeFormatTechName(rawName) {
        if (typeof window.formatTechDisplayName === 'function') return window.formatTechDisplayName(rawName);
        return String(rawName || 'ผู้ปฏิบัติงาน').trim() || 'ผู้ปฏิบัติงาน';
    }
    function safeConfirm(msg, onOk, title = 'ยืนยันการทำรายการ') {
        if (typeof window.showCustomConfirm === 'function') return window.showCustomConfirm(msg, onOk, title);
        if (window.confirm(msg) && typeof onOk === 'function') onOk();
    }
    function safeAlert(msg, title = 'แจ้งเตือน') {
        if (typeof window.showCustomAlert === 'function') return window.showCustomAlert(msg, title);
        window.alert(msg);
    }
    function openExternalUrlSafePm(url, allowLocationFallback = true) {
        if (!url) return null;
        let win = null;
        try { win = window.open(url, '_blank'); } catch (e) { win = null; }
        if (win) {
            try { win.opener = null; } catch (e) {}
            return win;
        }
        if (allowLocationFallback && !(Core && Core.isEmbeddedIframe)) {
            window.location.href = url;
        }
        return null;
    }

    function normPmGrpRaw(raw) {
        if (typeof window.normalizePeaGroupName === 'function') return window.normalizePeaGroupName(raw) || '';
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }
    function normPmGrp(raw) {
        return normPmGrpRaw(raw) || 'กฟส.บึง';
    }

    function normalizePmPhotoIds(rawObjOrArr) {
        const arr = Array.isArray(rawObjOrArr)
            ? rawObjOrArr
            : (Array.isArray(rawObjOrArr?.photoIds) ? rawObjOrArr.photoIds : (Array.isArray(rawObjOrArr?.ph) ? rawObjOrArr.ph : []));
        const seen = new Set();
        const out = [];
        arr.forEach(id => {
            const clean = String(id || '').trim();
            if (/^[a-zA-Z0-9_-]{15,65}$/.test(clean) && !seen.has(clean)) {
                seen.add(clean);
                if (out.length < MAX_PM_PHOTOS) out.push(clean);
            }
        });
        return out;
    }
    function isInlinePmPhotoId(fileId) {
        return /^pmimg_[a-zA-Z0-9_-]{8,58}$/.test(String(fileId || '').trim());
    }
    function isSheetVaultPmPhotoId(fileId) {
        return /^shph_[a-zA-Z0-9_-]{8,58}$/.test(String(fileId || '').trim());
    }
    function isEmbeddedDataPmPhotoId(fileId) {
        return isInlinePmPhotoId(fileId) || isSheetVaultPmPhotoId(fileId);
    }
    function isValidImageDataUrlPm(val) {
        if (typeof val !== 'string') return false;
        const s = val.trim();
        return s.length > 40 && /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(s);
    }
    function loadStoredInlinePmPhotos(forceReload = false) {
        if (hasLoadedStoredInlinePhotos && !forceReload) return;
        hasLoadedStoredInlinePhotos = true;
        try {
            const parsed = JSON.parse(rawGet(PM_INLINE_PHOTO_STORE_KEY) || '{}');
            if (parsed && typeof parsed === 'object') {
                Object.keys(parsed).forEach(fid => {
                    if (!isEmbeddedDataPmPhotoId(fid)) return;
                    const rec = parsed[fid];
                    const hd = typeof rec === 'string' ? rec : String(rec?.hd || rec?.sm || '').trim();
                    const sm = typeof rec === 'string' ? rec : String(rec?.sm || rec?.hd || '').trim();
                    if (isValidImageDataUrlPm(hd) && !pmInlineDataUrlMap.has(fid)) pmInlineDataUrlMap.set(fid, hd);
                    if (isValidImageDataUrlPm(sm) && !pmCloudSyncDataUrlMap.has(fid)) pmCloudSyncDataUrlMap.set(fid, sm);
                });
            }
        } catch (e) {}
    }
    function collectActiveReferencedInlinePhotoIdsPm() {
        const refs = new Set();
        (Array.isArray(tempFormPhotoIds) ? tempFormPhotoIds : []).forEach(id => { if (isEmbeddedDataPmPhotoId(id)) refs.add(id); });
        (Array.isArray(tempQuickPhotoIds) ? tempQuickPhotoIds : []).forEach(id => { if (isEmbeddedDataPmPhotoId(id)) refs.add(id); });
        (Array.isArray(pmPlans) ? pmPlans : []).forEach(p => {
            if (!p || p.pmDeleted) return;
            normalizePmPhotoIds(p).forEach(id => { if (isEmbeddedDataPmPhotoId(id)) refs.add(id); });
        });
        return refs;
    }
    function persistStoredInlinePmPhotos() {
        loadStoredInlinePmPhotos(false);
        const activeRefs = collectActiveReferencedInlinePhotoIdsPm();
        const allIds = Array.from(new Set([...pmInlineDataUrlMap.keys(), ...pmCloudSyncDataUrlMap.keys()]))
            .filter(isEmbeddedDataPmPhotoId);
        const prioritized = [
            ...allIds.filter(id => activeRefs.has(id)),
            ...allIds.filter(id => !activeRefs.has(id))
        ].slice(0, PM_LOCAL_INLINE_MAX_ITEMS);

        const buildPayload = (useCompactOnly, limitCnt) => {
            const out = {};
            prioritized.slice(0, limitCnt).forEach(fid => {
                const hd = pmInlineDataUrlMap.get(fid) || pmCloudSyncDataUrlMap.get(fid) || '';
                const sm = pmCloudSyncDataUrlMap.get(fid) || hd;
                if (!isValidImageDataUrlPm(hd) && !isValidImageDataUrlPm(sm)) return;
                out[fid] = useCompactOnly ? (sm || hd) : { hd: hd || sm, sm: sm || hd };
            });
            return JSON.stringify(out);
        };

        if (rawSet(PM_INLINE_PHOTO_STORE_KEY, buildPayload(false, prioritized.length))) return true;
        if (rawSet(PM_INLINE_PHOTO_STORE_KEY, buildPayload(true, prioritized.length))) return true;
        return rawSet(PM_INLINE_PHOTO_STORE_KEY, buildPayload(true, Math.min(12, prioritized.length)));
    }
    function rememberInlinePmPhotoData(fileId, hdDataUrl, cloudCompactDataUrl = '', blobOpt = null) {
        const fid = String(fileId || '').trim();
        if (!isEmbeddedDataPmPhotoId(fid)) return;
        loadStoredInlinePmPhotos(false);
        const cleanHd = isValidImageDataUrlPm(hdDataUrl) ? hdDataUrl.trim() : '';
        const cleanSm = isValidImageDataUrlPm(cloudCompactDataUrl) ? cloudCompactDataUrl.trim() : cleanHd;
        if (cleanHd) pmInlineDataUrlMap.set(fid, cleanHd);
        if (cleanSm) pmCloudSyncDataUrlMap.set(fid, cleanSm);
        if (blobOpt) rememberPmPhotoBlob(fid, blobOpt);
        persistStoredInlinePmPhotos();
    }
    function refreshRenderedEmbeddedPhotoElementsPm(fileId) {
        const fid = String(fileId || '').trim();
        if (!fid || typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
        const src = pmInlineDataUrlMap.get(fid) || pmCloudSyncDataUrlMap.get(fid) || '';
        if (!isValidImageDataUrlPm(src)) return;
        try {
            document.querySelectorAll('img[data-pm-fid]').forEach(img => {
                if (img && img.getAttribute('data-pm-fid') === fid) img.src = src;
            });
            const lbModal = document.getElementById('pmPhotoLightboxModal');
            if (lbModal && !lbModal.classList.contains('hidden') && lightboxPhotoIds[lightboxActiveIdx] === fid) {
                refreshPmLightboxView();
            }
        } catch (e) {}
    }
    function ingestIncomingPmInlinePhotosMap(inlineMap, persist = true) {
        if (!inlineMap || typeof inlineMap !== 'object') return false;
        loadStoredInlinePmPhotos(false);
        let changed = false;
        Object.keys(inlineMap).forEach(rawId => {
            const fid = String(rawId || '').trim();
            if (!isEmbeddedDataPmPhotoId(fid)) return;
            const val = inlineMap[rawId];
            const dUrl = typeof val === 'string' ? val.trim() : String(val?.sm || val?.hd || '').trim();
            if (!isValidImageDataUrlPm(dUrl)) return;
            if (!pmCloudSyncDataUrlMap.has(fid)) {
                pmCloudSyncDataUrlMap.set(fid, dUrl);
                changed = true;
            }
            if (!pmInlineDataUrlMap.has(fid)) {
                pmInlineDataUrlMap.set(fid, dUrl);
                changed = true;
                refreshRenderedEmbeddedPhotoElementsPm(fid);
            }
        });
        if (changed && persist) persistStoredInlinePmPhotos();
        return changed;
    }
    function exportReferencedInlinePhotosForPlans(plansObjOrArr, existingInlineMapOpt = null) {
        loadStoredInlinePmPhotos(false);
        if (existingInlineMapOpt && typeof existingInlineMapOpt === 'object') {
            ingestIncomingPmInlinePhotosMap(existingInlineMapOpt, false);
        }
        const plansList = Array.isArray(plansObjOrArr)
            ? plansObjOrArr
            : (plansObjOrArr && typeof plansObjOrArr === 'object' ? Object.values(plansObjOrArr) : []);
        const activeOrdered = plansList
            .filter(p => p && !p.pmDeleted)
            .sort((a, b) => {
                const rkA = a.status === 'done' ? 1 : 0;
                const rkB = b.status === 'done' ? 1 : 0;
                if (rkA !== rkB) return rkA - rkB;
                return (new Date(b.updatedAt || 0).getTime() || 0) - (new Date(a.updatedAt || 0).getTime() || 0);
            });
        const out = {};
        let usedChars = 0;
        for (const p of activeOrdered) {
            const pIds = normalizePmPhotoIds(p);
            for (const fid of pIds) {
                if (!isInlinePmPhotoId(fid) || out[fid]) continue;
                const dUrl = pmCloudSyncDataUrlMap.get(fid) || pmInlineDataUrlMap.get(fid) || existingInlineMapOpt?.[fid] || '';
                if (!isValidImageDataUrlPm(dUrl)) continue;
                if (usedChars + dUrl.length + fid.length + 8 > PM_CLOUD_INLINE_BUDGET_CHARS && Object.keys(out).length >= MAX_PM_PHOTOS) {
                    continue;
                }
                out[fid] = dUrl;
                usedChars += dUrl.length + fid.length + 8;
            }
        }
        return out;
    }
    function ensureSheetVaultPhotoLoadedPm(fileId, ownerGroupOpt = null) {
        const fid = String(fileId || '').trim();
        if (!isSheetVaultPmPhotoId(fid) || pendingVaultFetchSet.has(fid)) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        pendingVaultFetchSet.add(fid);
        Promise.resolve().then(async () => {
            try {
                const targetGrp = normPmGrp(ownerGroupOpt || getActivePmGroup());
                const gasRes = await postPmGasAction({ action: 'getJobPhotoBase64', group: targetGrp, fileIds: [fid] }, targetGrp);
                if (gasRes && Array.isArray(gasRes.files)) {
                    gasRes.files.forEach(f => {
                        if (f?.fileId && f.base64Data) {
                            const mime = String(f.mimeType || 'image/jpeg').trim() || 'image/jpeg';
                            const rawB64 = String(f.base64Data).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
                            const dUrl = `data:${mime};base64,${rawB64}`;
                            const b = base64ToBlobPm(rawB64, mime);
                            rememberInlinePmPhotoData(f.fileId, dUrl, dUrl, b);
                            refreshRenderedEmbeddedPhotoElementsPm(f.fileId);
                        }
                    });
                }
            } catch (e) {}
            finally { pendingVaultFetchSet.delete(fid); }
        });
    }
    function resolveInlineOrVaultPhotoSrc(fileId) {
        const fid = String(fileId || '').trim();
        loadStoredInlinePmPhotos(false);
        const direct = pmInlineDataUrlMap.get(fid) || pmCloudSyncDataUrlMap.get(fid);
        if (isValidImageDataUrlPm(direct)) return direct;
        try {
            const locMap = safeGetLocMap();
            for (const k of Object.keys(locMap || {})) {
                if (!k.startsWith(PM_LOC_PREFIX)) continue;
                const cand = locMap[k]?.pmInlinePhotosMap?.[fid];
                if (isValidImageDataUrlPm(cand)) {
                    pmCloudSyncDataUrlMap.set(fid, cand);
                    pmInlineDataUrlMap.set(fid, cand);
                    return cand;
                }
            }
        } catch (e) {}
        if (isSheetVaultPmPhotoId(fid)) {
            ensureSheetVaultPhotoLoadedPm(fid);
        }
        return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    }
    function getPmPhotoThumbUrl(fileId, size = 400) {
        if (isEmbeddedDataPmPhotoId(fileId)) return resolveInlineOrVaultPhotoSrc(fileId);
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${size}`;
    }
    function getPmPhotoDirectUrl(fileId, size = 1280) {
        if (isEmbeddedDataPmPhotoId(fileId)) return resolveInlineOrVaultPhotoSrc(fileId);
        return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${size}`;
    }
    function getPmPhotoDriveViewUrl(fileId) {
        if (isEmbeddedDataPmPhotoId(fileId)) return resolveInlineOrVaultPhotoSrc(fileId);
        return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
    }
    function rememberPmPhotoBlob(fileId, blob) {
        if (!fileId || !blob) return;
        if (pmPhotoBlobCache.has(fileId)) pmPhotoBlobCache.delete(fileId);
        pmPhotoBlobCache.set(fileId, blob);
        if (pmPhotoBlobCache.size > 24) {
            const oldestKey = pmPhotoBlobCache.keys().next().value;
            if (oldestKey) pmPhotoBlobCache.delete(oldestKey);
        }
    }

    function getActivePmCloudUrl() {
        return (
            (typeof window.getActiveCloudApiUrl === 'function' ? window.getActiveCloudApiUrl(false) : '') ||
            rawGet(PM_LAST_API_URL_KEY) ||
            rawGet('elec_cloud_user_api_url') ||
            rawGet('elec_cloud_api_url') ||
            window.CLOUD_API_URL ||
            ''
        ).trim();
    }

    // คืนลิงก์ Worker Node ประจำสาขา กฟส. โดยตรง (รองรับสถาปัตยกรรมแยก 40 โหนด)
    function getPmApiUrlForGroup(groupName) {
        const cleanGrp = normPmGrpRaw(groupName);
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
        return getActivePmCloudUrl();
    }

    function isMobileFileSharePreferred() {
        if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
            return false;
        }
        const ua = navigator.userAgent || '';
        if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
        if (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1) return true;
        return false;
    }

    function normalizeTimeHHMM(rawStr) {
        if (!rawStr) return '';
        const m = String(rawStr).trim().replace(/\./g, ':').match(/^(\d{1,2})\s*:\s*(\d{1,2})/);
        if (!m) return '';
        const hh = parseInt(m[1], 10), mm = parseInt(m[2], 10);
        if (isNaN(hh) || isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    function timeHHMMToMinutes(hhmm) {
        const clean = normalizeTimeHHMM(hhmm);
        if (!clean) return -1;
        const [h, m] = clean.split(':').map(Number);
        return h * 60 + m;
    }
    function parseIsoToMidnightMs(isoStr) {
        const clean = normalizePmDateIso(isoStr);
        if (!clean) return NaN;
        const [y, m, d] = clean.split('-').map(Number);
        return Date.UTC(y, m - 1, d, 0, 0, 0, 0) - (7 * 3600 * 1000);
    }
    function getMinuteFloorIso(dateOrMs = Date.now()) {
        const ms = dateOrMs instanceof Date ? dateOrMs.getTime() : (typeof dateOrMs === 'number' ? dateOrMs : new Date(dateOrMs).getTime());
        const validMs = isNaN(ms) ? Date.now() : ms;
        return new Date(Math.floor(validMs / 60000) * 60000).toISOString();
    }
    function isSlotBeforePlanBaseline(item, dateIso, slotHHMM) {
        if (!item || item.isScadaPinDue) return false;
        const rawBase = item.alertBaselineAt || item.createdAt || '';
        if (!rawBase) return false;
        const baseMs = new Date(rawBase).getTime();
        if (isNaN(baseMs)) return false;
        const mins = timeHHMMToMinutes(slotHHMM);
        const dayStartMs = parseIsoToMidnightMs(dateIso);
        if (mins < 0 || isNaN(dayStartMs)) return false;
        const slotMs = dayStartMs + (mins * 60000);
        const baseFloorMs = Math.floor(baseMs / 60000) * 60000;
        return slotMs < baseFloorMs;
    }
    function normalizeCustomTimesArray(arr) {
        if (!Array.isArray(arr)) return [];
        const set = new Set();
        arr.forEach(t => { const clean = normalizeTimeHHMM(t); if (clean) set.add(clean); });
        return Array.from(set).sort((a, b) => timeHHMMToMinutes(a) - timeHHMMToMinutes(b));
    }
    function getPlanEffectiveAlertConfig(item) {
        const customTimes = normalizeCustomTimesArray(item?.customAlertTimes || []);
        const rawMode = item?.alertMode || (customTimes.length > 0 ? 'both' : 'standard');
        if (rawMode === 'off') return { mode: 'off', customTimes, allTimes: [], badgeLabel: '🔕 ปิดเตือน' };
        if (rawMode === 'custom_only') return { mode: 'custom_only', customTimes, allTimes: customTimes, badgeLabel: customTimes.length > 0 ? `⏰ เตือน ${customTimes.join(', ')} น.` : '🔕 ยังไม่ระบุเวลา' };
        if (rawMode === 'both') {
            const combined = normalizeCustomTimesArray([...DEFAULT_STANDARD_ALERT_TIMES, ...customTimes]);
            return { mode: 'both', customTimes, allTimes: combined, badgeLabel: customTimes.length > 0 ? `🔔 ปกติ + ⏰ ${customTimes.join(', ')} น.` : '🔔 00:00, 07:00 น.' };
        }
        return { mode: 'standard', customTimes, allTimes: [...DEFAULT_STANDARD_ALERT_TIMES], badgeLabel: '🔔 00:00, 07:00 น.' };
    }

    function isUserCurrentlyLoggedIn() { return rawGet('elec_app_logged_in') === 'true'; }
    function rememberActiveAuthForLoggedOutAlerts() {
        if (!isUserCurrentlyLoggedIn()) return;
        const curUser = (rawGet('elec_app_current_user') || '').trim();
        const curRole = (rawGet('elec_app_current_role') || 'user').trim();
        const curGrp = normPmGrpRaw((typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') || rawGet('elec_app_current_group') || '');
        const apiUrl = getPmApiUrlForGroup(curGrp);
        rawSet(PM_HAS_SESSION_HISTORY_KEY, 'true');
        if (curUser) rawSet(PM_LAST_USER_KEY, curUser);
        if (curRole) rawSet(PM_LAST_ROLE_KEY, curRole);
        rawSet(PM_LAST_GROUP_KEY, curGrp);
        if (apiUrl) rawSet(PM_LAST_API_URL_KEY, apiUrl);
    }
    function hasRememberedPmSession() {
        if (isUserCurrentlyLoggedIn() || rawGet(PM_HAS_SESSION_HISTORY_KEY) === 'true') return true;
        if (rawGet(PM_LAST_GROUP_KEY) || rawGet('elec_last_logged_group_name')) return true;
        try { return JSON.parse(rawGet(PM_STORAGE_KEY) || '[]').some(p => p && !p.pmDeleted); } catch (e) { return false; }
    }
    function getEffectiveRoleAndExplicitGroup() {
        if (isUserCurrentlyLoggedIn()) {
            return {
                role: (rawGet('elec_app_current_role') || 'user').trim(),
                explicitGroup: normPmGrpRaw((typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') || rawGet('elec_app_current_group') || '')
            };
        }
        return {
            role: (rawGet(PM_LAST_ROLE_KEY) || 'user').trim(),
            explicitGroup: normPmGrpRaw(rawGet(PM_LAST_GROUP_KEY) || rawGet('elec_last_logged_group_name') || '')
        };
    }

    function isPmAdminGlobalScope() {
        const { role, explicitGroup } = getEffectiveRoleAndExplicitGroup();
        return role === 'admin' && !explicitGroup;
    }
    function getActivePmGroup() {
        const { explicitGroup } = getEffectiveRoleAndExplicitGroup();
        return explicitGroup || 'กฟส.บึง';
    }
    function getActivePmScopeLabel() {
        return isPmAdminGlobalScope() ? 'ทุกสาขา (Admin ส่วนกลาง)' : getActivePmGroup();
    }

    function getAllKnownPmBranches() {
        const set = new Set(['กฟส.บึง']);
        if (typeof window.getValidSystemGroupsSet === 'function') {
            window.getValidSystemGroupsSet().forEach(g => { const ng = normPmGrpRaw(g); if (ng) set.add(ng); });
        }
        if (typeof window.getParsedUserAccounts === 'function') {
            window.getParsedUserAccounts().forEach(a => {
                const ug = typeof window.getUserGroupName === 'function' ? window.getUserGroupName(a?.username) : '';
                const ng = normPmGrpRaw(ug);
                if (ng) set.add(ng);
            });
        }
        pmPlans.forEach(p => { const ng = normPmGrpRaw(p?.ownerGroup); if (ng) set.add(ng); });
        try {
            JSON.parse(rawGet('elec_labeled_places_list') || '[]').forEach(p => {
                const ng = normPmGrpRaw(p?.ownerGroup);
                if (ng) set.add(ng);
            });
        } catch (e) {}
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
    }

    // ป้องกันแอดมินในมุมมอง "รวมทุกสาขา" เผลอปักแผนงานใหม่เข้าผิดสาขา
    function requirePmTargetBranchForAdmin(actionLabel = 'ปักหมุดแผนงานใหม่') {
        if (!isPmAdminGlobalScope()) return true;
        const branches = getAllKnownPmBranches();
        if (branches.length <= 1) return true;
        safeAlert(
            `⚠️ คุณกำลังอยู่ในมุมมอง "👑 รวมทุกสาขาทั้งหมด"\nกรุณาเลือกสาขา กฟส. เป้าหมายจากช่องเลือกสาขาด้านบนก่อน${actionLabel} เพื่อป้องกันแผนงานไปปะปนกับสาขาอื่น`,
            '🏢 กรุณาเลือกสาขาเป้าหมาย'
        );
        const sel = document.getElementById('pmModalAdminBranchSelect') || document.getElementById('scadaMapAdminBranchSelect') || document.getElementById('techAdminBranchSelect');
        sel?.focus();
        return false;
    }

    function ensureLeafletReady() {
        if (typeof L !== 'undefined' && L.map) return Promise.resolve(true);
        if (leafletLoadPromise) return leafletLoadPromise;
        leafletLoadPromise = new Promise((resolve) => {
            if (!document.querySelector('link[href*="leaflet.css"]')) {
                const link = document.createElement('link'); link.rel = 'stylesheet';
                link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
                link.onerror = function() { this.onerror = null; this.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; };
                document.head.appendChild(link);
            }
            const tryLoadJs = (url, fallbackUrl) => {
                const script = document.createElement('script');
                script.src = url;
                script.onload = () => { if (typeof bindLeafletMapHooks === 'function') bindLeafletMapHooks(); resolve(true); };
                script.onerror = () => {
                    if (fallbackUrl) return tryLoadJs(fallbackUrl, '');
                    leafletLoadPromise = null;
                    resolve(false);
                };
                document.head.appendChild(script);
            };
            tryLoadJs('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
        });
        return leafletLoadPromise;
    }

    function calcDaysUntil(targetIso, baseIso = getTodayIso()) {
        const tMs = parseIsoToMidnightMs(targetIso), bMs = parseIsoToMidnightMs(baseIso);
        return (isNaN(tMs) || isNaN(bMs)) ? 99999 : Math.round((tMs - bMs) / 86400000);
    }
    function addMonthsToIsoDate(isoStr, monthsToAdd) {
        const clean = normalizePmDateIso(isoStr);
        if (!clean) return getTodayIso();
        const [y, m, d] = clean.split('-').map(Number);
        const totalMonths = (y * 12) + (m - 1) + Number(monthsToAdd || 0);
        const targetYear = Math.floor(totalMonths / 12), targetMonthIdx = ((totalMonths % 12) + 12) % 12;
        const maxDay = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
        return `${String(targetYear).padStart(4, '0')}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`;
    }
    function addDaysToIsoDate(isoStr, daysDelta) {
        const clean = normalizePmDateIso(isoStr) || getTodayIso();
        const [y, m, d] = clean.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d + Number(daysDelta || 0)));
        return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }
    function getMondayOfIsoWeek(isoStr) {
        const clean = normalizePmDateIso(isoStr) || getTodayIso();
        const [y, m, d] = clean.split('-').map(Number);
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return addDaysToIsoDate(clean, dow === 0 ? -6 : (1 - dow));
    }
    function formatThaiDateFull(isoStr) {
        const clean = normalizePmDateIso(isoStr);
        if (!clean) return isoStr || '-';
        const [y, m, d] = clean.split('-').map(Number);
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return (!y || !m || !d) ? isoStr : `${THAI_DAYS_SHORT[dow] || ''} ${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
    }
    function formatThaiDateShort(isoStr) {
        const clean = normalizePmDateIso(isoStr);
        if (!clean) return isoStr || '-';
        const [y, m, d] = clean.split('-').map(Number);
        return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y + 543}`;
    }
    function formatThaiDayMonthShort(isoStr) {
        const clean = normalizePmDateIso(isoStr);
        if (!clean) return '';
        const [, m, d] = clean.split('-').map(Number);
        return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
    }

    function canManagePmSchedule() {
        return isUserCurrentlyLoggedIn() && !safeIsViewer() && safeCanEditScada() && !(Core?.simSandbox?.active);
    }
    function canCompletePmTask() {
        return isUserCurrentlyLoggedIn() && !safeIsViewer() && !(Core?.simSandbox?.active);
    }
    function canSeePmPlan(plan) {
        if (!plan || plan.pmDeleted) return false;
        if (isPmAdminGlobalScope()) return true;
        return normPmGrp(plan.ownerGroup || 'กฟส.บึง') === getActivePmGroup();
    }
    function getCategoryMeta(catKey) { return PM_CATEGORIES[catKey] || PM_CATEGORIES.scada; }
    function getPlanPinVisualTheme(item) {
        const cat = getCategoryMeta(item?.category);
        const chosenKey = (item?.pinColor && PM_PIN_COLORS[item.pinColor] && item.pinColor !== 'auto') ? item.pinColor : cat.defaultColor;
        const cMeta = PM_PIN_COLORS[chosenKey] || PM_PIN_COLORS.sky;
        return { icon: cat.icon, catName: cat.name, hex: cMeta.hex, grad: cMeta.grad };
    }

    // ========================================================================
    // 2. จัดการคลังแผนงาน & บีบอัด Shard รายสาขา (กัน Zombie Tombstone ฟื้นคืนชีพ)
    // ========================================================================
    function normalizePmOutageZone(rawZone) {
        if (!rawZone || typeof rawZone !== 'object') return null;
        if (rawZone.t === 'c' && Array.isArray(rawZone.c) && rawZone.c.length >= 2) {
            const la = parseFloat(rawZone.c[0]), lo = parseFloat(rawZone.c[1]), r = Math.round(Number(rawZone.r) || 0);
            if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && r >= 20 && r <= 20000) {
                return { t: 'c', c: [Number(la.toFixed(5)), Number(lo.toFixed(5))], r };
            }
        }
        if (rawZone.t === 'p' && Array.isArray(rawZone.p)) {
            const pts = rawZone.p
                .filter(pt => Array.isArray(pt) && pt.length >= 2 && !isNaN(parseFloat(pt[0])) && !isNaN(parseFloat(pt[1])))
                .slice(0, 30)
                .map(pt => [Number(parseFloat(pt[0]).toFixed(5)), Number(parseFloat(pt[1]).toFixed(5))]);
            if (pts.length >= 3) return { t: 'p', p: pts };
        }
        return null;
    }

    function normalizePmPrepStatus(rawVal) {
        const txt = String(rawVal ?? '').trim().toLowerCase();
        if (!txt || txt === 'none' || txt === 'clear' || txt === '-') return '';
        if (txt === 'done' || txt === 'd' || txt.includes('ทำสวิชชิ่งดับไฟแล้ว') || txt.includes('แจ้งดับไฟหน้างานแล้ว')) return 'done';
        if (txt === 'pending' || txt === 'p' || txt.includes('รอทำสวิชชิ่งดับไฟ') || txt.includes('รอแจ้งดับไฟหน้างาน')) return 'pending';
        return '';
    }

    function getPmSwitchingStatusLabel(code) {
        const st = normalizePmPrepStatus(code);
        return st === 'done' ? 'ทำสวิชชิ่งดับไฟแล้ว' : (st === 'pending' ? 'รอทำสวิชชิ่งดับไฟ' : '');
    }

    function getPmSiteNotifyStatusLabel(code) {
        const st = normalizePmPrepStatus(code);
        return st === 'done' ? 'แจ้งดับไฟหน้างานแล้ว' : (st === 'pending' ? 'รอแจ้งดับไฟหน้างาน' : '');
    }

    function formatPmPrepSummaryText(item) {
        if (!item) return '';
        const swLbl = getPmSwitchingStatusLabel(item.switchingStatus ?? item.sws);
        const snLbl = getPmSiteNotifyStatusLabel(item.siteNotifyStatus ?? item.sns);
        return [swLbl, snLbl].filter(Boolean).join(' | ');
    }

    function buildPmPrepStatusBadgesHtml(item, allowQuickToggle = false) {
        if (!item) return '';
        const sw = normalizePmPrepStatus(item.switchingStatus ?? item.sws);
        const sn = normalizePmPrepStatus(item.siteNotifyStatus ?? item.sns);
        if (!sw && !sn) return '';
        const safeId = escPmJsAttr(item.id);
        if (!allowQuickToggle) {
            const parts = [];
            if (sw === 'done') parts.push(`<span class="text-emerald-700 font-bold">✅ ทำสวิชชิ่งดับไฟแล้ว</span>`);
            else if (sw === 'pending') parts.push(`<span class="text-amber-700 font-bold">⏳ รอทำสวิชชิ่งดับไฟ</span>`);
            if (sn === 'done') parts.push(`<span class="text-emerald-700 font-bold">📢 แจ้งดับไฟหน้างานแล้ว</span>`);
            else if (sn === 'pending') parts.push(`<span class="text-amber-700 font-bold">⏳ รอแจ้งดับไฟหน้างาน</span>`);
            return `<div class="flex flex-wrap items-center gap-1.5 text-[11px]">${parts.join('<span class="text-slate-300" aria-hidden="true">·</span>')}</div>`;
        }
        const btns = [];
        if (sw) {
            const cls = sw === 'done'
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300';
            const lbl = sw === 'done' ? '✅ ทำสวิชชิ่งดับไฟแล้ว' : '⏳ รอทำสวิชชิ่งดับไฟ';
            btns.push(`<button type="button" onclick="quickCyclePmPrepStatus('${safeId}', 'switchingStatus')" title="แตะเพื่อสลับสถานะสวิชชิ่งดับไฟ" class="border ${cls} px-2 py-0.5 rounded-lg text-[10.5px] font-bold transition whitespace-nowrap">${lbl}</button>`);
        }
        if (sn) {
            const cls = sn === 'done'
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300';
            const lbl = sn === 'done' ? '📢 แจ้งดับไฟหน้างานแล้ว' : '⏳ รอแจ้งดับไฟหน้างาน';
            btns.push(`<button type="button" onclick="quickCyclePmPrepStatus('${safeId}', 'siteNotifyStatus')" title="แตะเพื่อสลับสถานะแจ้งดับไฟหน้างาน" class="border ${cls} px-2 py-0.5 rounded-lg text-[10.5px] font-bold transition whitespace-nowrap">${lbl}</button>`);
        }
        return `<div class="flex flex-wrap items-center gap-1.5 pt-0.5">${btns.join('')}</div>`;
    }

    const SCADA_SWITCHABLE_SET_PM = new Set(['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DF', 'GEN']);

    function normalizePmEquipChain(rawVal, maxItems = 20) {
        let parts = [];
        if (Array.isArray(rawVal)) {
            parts = rawVal;
        } else if (typeof rawVal === 'string') {
            const trimmed = rawVal.trim().replace(/^ระบบ\s*(?:22|115)\s*kv\s*(?:ไฟดับจาก\s*)?/i, '');
            if (!trimmed) return [];
            parts = /(?:ถึง|->|→|➔)/.test(trimmed)
                ? trimmed.split(/\s*(?:ถึง|->|→|➔|;|\|)\s*/g)
                : trimmed.split(/\s*(?:,|;|\|)\s*/g);
        } else {
            return [];
        }
        const out = [];
        for (const entry of parts) {
            const clean = String(entry ?? '').trim().replace(/^[,;|]+|[,;|]+$/g, '').slice(0, 80).trim();
            if (!clean) continue;
            if (out.length > 0 && out[out.length - 1].toLowerCase() === clean.toLowerCase()) continue;
            out.push(clean);
            if (out.length >= maxItems) break;
        }
        return out;
    }

    function formatPmEquipChainText(voltage, rawChain) {
        const v = String(voltage || '22kV').includes('115') ? '115kV' : '22kV';
        const chain = normalizePmEquipChain(rawChain);
        if (!chain.length) return '';
        return `ระบบ${v} ไฟดับจาก ${chain.join(' ถึง ')}`;
    }

    function normalizePmCircuitOutageGroups(rawGroups, legacyChain = null, legacyFeeder = '', maxGroups = 10) {
        const out = [];
        if (Array.isArray(rawGroups)) {
            for (const entry of rawGroups) {
                if (!entry || typeof entry !== 'object') continue;
                const circuit = String(entry.circuit ?? entry.c ?? '')
                    .trim()
                    .replace(/^(?:\d+\.\s*)?วงจร\s*/i, '')
                    .slice(0, 50)
                    .trim()
                    .toUpperCase();
                const rawDevs = entry.devices ?? entry.d;
                const rawPids = entry.pinIds ?? entry.p;
                if (Array.isArray(rawDevs)) {
                    const pidArr = Array.isArray(rawPids) ? rawPids : [];
                    const devices = [];
                    const pinIds = [];
                    for (let i = 0; i < rawDevs.length; i++) {
                        const clean = String(rawDevs[i] ?? '')
                            .trim()
                            .replace(/^[,;|]+|[,;|]+$/g, '')
                            .slice(0, 80)
                            .trim();
                        if (!clean) continue;
                        const pid = String(pidArr[i] ?? '').trim().slice(0, 80);
                        const prevIdx = devices.length - 1;
                        if (
                            prevIdx >= 0
                            && devices[prevIdx].toLowerCase() === clean.toLowerCase()
                            && (!pid || !pinIds[prevIdx] || pinIds[prevIdx] === pid)
                        ) {
                            continue;
                        }
                        devices.push(clean);
                        pinIds.push(pid);
                        if (devices.length >= 20) break;
                    }
                    if (!circuit && devices.length === 0) continue;
                    out.push(pinIds.some(Boolean) ? { circuit, devices, pinIds } : { circuit, devices });
                } else {
                    const devices = normalizePmEquipChain(rawDevs, 20);
                    if (!circuit && devices.length === 0) continue;
                    out.push({ circuit, devices });
                }
                if (out.length >= maxGroups) break;
            }
        }
        if (out.length > 0) return out;
        const fbDevices = normalizePmEquipChain(legacyChain, 20);
        const fbCircuit = String(legacyFeeder || '').trim().replace(/^(?:\d+\.\s*)?วงจร\s*/i, '').slice(0, 50).trim().toUpperCase();
        if (fbDevices.length > 0) {
            return [{ circuit: fbCircuit, devices: fbDevices }];
        }
        return [];
    }

    function formatPmCircuitGroupLine(group, index1Based = 1) {
        if (!group || typeof group !== 'object') return '';
        const idx = Math.max(1, Math.floor(Number(index1Based) || 1));
        const norm = normalizePmCircuitOutageGroups([group])[0];
        const circuit = String(norm?.circuit ?? group.circuit ?? group.c ?? '').trim().replace(/^(?:\d+\.\s*)?วงจร\s*/i, '').trim();
        const devices = norm ? norm.devices : normalizePmEquipChain(group.devices ?? group.d);
        if (!circuit && !devices.length) return '';
        if (circuit && devices.length > 0) return `${idx}.วงจร ${circuit} ไฟดับจาก ${devices.join(' ถึง ')}`;
        if (circuit) return `${idx}.วงจร ${circuit}`;
        return `${idx}.ไฟดับจาก ${devices.join(' ถึง ')}`;
    }

    function formatPmVoltageCircuitGroupsBlock(voltage, rawGroups, separator = '\n') {
        const v = String(voltage || '22kV').includes('115') ? '115kV' : '22kV';
        const groups = normalizePmCircuitOutageGroups(rawGroups);
        const lines = groups.map((g, idx) => formatPmCircuitGroupLine(g, idx + 1)).filter(Boolean);
        if (!lines.length) return '';
        return `ระบบ${v}${separator}${lines.join(separator)}`;
    }

    function flattenDevicesFromPmGroups(groups) {
        const seen = new Set();
        const out = [];
        normalizePmCircuitOutageGroups(groups).forEach(g => {
            (g.devices || []).forEach(code => {
                const key = code.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    out.push(code);
                }
            });
        });
        return out;
    }

    function collectUniqueCircuitsFromPmGroups(groups22, groups115) {
        const seen = new Set();
        const out = [];
        [...normalizePmCircuitOutageGroups(groups22), ...normalizePmCircuitOutageGroups(groups115)].forEach(g => {
            const c = String(g.circuit || '').trim().toUpperCase();
            if (c && !seen.has(c)) {
                seen.add(c);
                out.push(c);
            }
        });
        return out;
    }

    function classifyScadaPinVoltagePm(pin) {
        if (!pin) return '22kV';
        const hay = `${pin.name || ''} ${pin.scadaNode?.id || ''} ${pin.scadaNode?.fd || ''} ${pin.scadaNode?.lk || ''}`;
        return /\b115\s*kv\b|(?:^|[\s\-_/(])115[\-_/A-Za-z0-9]|สายส่ง\s*115|สถานี\s*115/i.test(hay) ? '115kV' : '22kV';
    }

    function parseLegacyVoltageSegmentToGroupsPm(segText) {
        const cleanSeg = String(segText || '').trim().replace(/^ระบบ\s*(?:22|115)\s*kv\s*/i, '').trim();
        if (!cleanSeg) return [];
        const numberedChunks = cleanSeg.split(/\s*(?:\n|;|(?=\b\d+\.\s*(?:วงจร|ไฟดับจาก)))\s*/g).map(s => s.trim()).filter(Boolean);
        const parsed = [];
        numberedChunks.forEach(chunk => {
            const m = chunk.match(/^(?:\d+\.\s*)?(?:วงจร\s*([^\s]+(?:\s+[^\s]+)?)\s+)?ไฟดับจาก\s+(.+)$/i);
            if (m) {
                const c = String(m[1] || '').trim().toUpperCase();
                const d = normalizePmEquipChain(m[2]);
                if (c || d.length) parsed.push({ circuit: c, devices: d });
            } else {
                const mCirOnly = chunk.match(/^(?:\d+\.\s*)?วงจร\s+(.+)$/i);
                if (mCirOnly) parsed.push({ circuit: String(mCirOnly[1] || '').trim().toUpperCase(), devices: [] });
                else {
                    const d = normalizePmEquipChain(chunk);
                    if (d.length) parsed.push({ circuit: '', devices: d });
                }
            }
        });
        return parsed;
    }

    function getPlanEquipChains(item) {
        if (!item) {
            return { groups22: [], groups115: [], lines22: [], lines115: [], block22: '', block115: '', chain22: [], chain115: [], txt22: '', txt115: '', legacyOnly: '' };
        }
        const rawFeeder = String(item.feeder || '').trim();
        const isFeeder115 = /115/.test(rawFeeder);
        const rawEq22 = normalizePmEquipChain(item.equipChain22kV ?? item.eq22);
        const rawEq115 = normalizePmEquipChain(item.equipChain115kV ?? item.eq115);

        let groups22 = normalizePmCircuitOutageGroups(
            item.equipGroups22kV ?? item.eqg22,
            rawEq22,
            (!isFeeder115 && !rawEq115.length && !rawFeeder.includes(',')) ? rawFeeder : ''
        );
        let groups115 = normalizePmCircuitOutageGroups(
            item.equipGroups115kV ?? item.eqg115,
            rawEq115,
            (isFeeder115 && !rawEq22.length && !rawFeeder.includes(',')) ? rawFeeder : ''
        );

        let legacyOnly = '';
        const rawEq = String(item.equipCode || '').trim();
        if (!groups22.length && !groups115.length && rawEq) {
            if (/ระบบ\s*22\s*kv|ระบบ\s*115\s*kv/i.test(rawEq)) {
                rawEq.split('|').forEach(seg => {
                    const s = seg.trim();
                    if (/^ระบบ\s*115\s*kv/i.test(s)) groups115 = parseLegacyVoltageSegmentToGroupsPm(s);
                    else if (/^ระบบ\s*22\s*kv/i.test(s)) groups22 = parseLegacyVoltageSegmentToGroupsPm(s);
                });
            } else {
                legacyOnly = rawEq;
            }
        }

        const branchGrpForHeal = item.ownerGroup ? normPmGrp(item.ownerGroup) : null;
        groups22 = healPmCircuitGroupsDisplayLabelsPm(groups22, branchGrpForHeal);
        groups115 = healPmCircuitGroupsDisplayLabelsPm(groups115, branchGrpForHeal);

        const chain22 = flattenDevicesFromPmGroups(groups22);
        const chain115 = flattenDevicesFromPmGroups(groups115);
        const lines22 = groups22.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean);
        const lines115 = groups115.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean);
        const block22 = lines22.length ? `ระบบ22kV\n${lines22.join('\n')}` : '';
        const block115 = lines115.length ? `ระบบ115kV\n${lines115.join('\n')}` : '';
        const txt22 = lines22.length ? `ระบบ22kV ${lines22.join(' ; ')}` : formatPmEquipChainText('22kV', chain22);
        const txt115 = lines115.length ? `ระบบ115kV ${lines115.join(' ; ')}` : formatPmEquipChainText('115kV', chain115);
        return { groups22, groups115, lines22, lines115, block22, block115, chain22, chain115, txt22, txt115, legacyOnly };
    }

    function formatPmAllEquipSummaryText(item) {
        const { txt22, txt115, legacyOnly } = getPlanEquipChains(item);
        const combined = [txt22, txt115].filter(Boolean).join(' | ');
        return combined || legacyOnly || '';
    }

    function hasAnyPmScadaOutageEquip(item) {
        if (!item) return false;
        const { groups22, groups115, chain22, chain115, legacyOnly } = getPlanEquipChains(item);
        return Boolean(groups22.length > 0 || groups115.length > 0 || chain22.length > 0 || chain115.length > 0 || legacyOnly || item.linkedPinId);
    }

    function buildPmEquipOutageDisplayHtml(item, opts = {}) {
        if (!item) return '';
        const { lines22, lines115, legacyOnly } = getPlanEquipChains(item);
        const hasAny = Boolean(lines22.length || lines115.length || legacyOnly || item.linkedPinId);
        if (!hasAny) return '';
        const safeId = escPmJsAttr(item.id);
        const blocks = [];
        if (lines22.length) {
            blocks.push(`<div class="space-y-0.5"><div class="text-[11px] font-extrabold text-teal-900">⚡ ระบบ22kV</div>${lines22.map(ln => `<div class="pl-2.5 text-[11px] font-bold text-teal-800 break-words tabular-nums">${safeEscHtml(ln)}</div>`).join('')}</div>`);
        }
        if (lines115.length) {
            blocks.push(`<div class="space-y-0.5"><div class="text-[11px] font-extrabold text-indigo-900">⚡ ระบบ115kV</div>${lines115.map(ln => `<div class="pl-2.5 text-[11px] font-bold text-indigo-800 break-words tabular-nums">${safeEscHtml(ln)}</div>`).join('')}</div>`);
        }
        if (!lines22.length && !lines115.length && legacyOnly) {
            const fdTxt = item.feeder ? ` <span class="text-slate-500 font-semibold">(วงจร ${safeEscHtml(item.feeder)})</span>` : '';
            blocks.push(`<div class="text-[11px] font-bold text-teal-800 break-words">⚡ อุปกรณ์: ${safeEscHtml(legacyOnly)}${fdTxt}</div>`);
        }
        const simBtn = opts.showSimBtn
            ? `<div class="pt-0.5"><button type="button" onclick="openPmPlanInScadaSimulation('${safeId}')" class="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold transition whitespace-nowrap">🧪 ดูจุดไฟดับในผังสกาด้าจำลอง</button></div>`
            : '';
        return `<div class="${opts.compact ? 'space-y-1' : 'space-y-1.5 bg-teal-50/55 border border-teal-200/80 rounded-xl px-2.5 py-1.5'}">${blocks.join('')}${simBtn}</div>`;
    }

    function sanitizePmLiveFieldPart(raw, maxLen = 80) {
        return String(raw ?? '')
            .replace(/[\r\n\t|]+/g, ' ')
            .replace(/\[+/g, '(')
            .replace(/\]+/g, ')')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, maxLen);
    }

    function normalizePmEtaTimeText(raw) {
        const s = String(raw ?? '').replace(/\s*น\.?\s*$/g, '').trim();
        const m = s.match(/^(\d{1,2})[:.](\d{2})$/);
        if (!m) return '';
        const hh = Number(m[1]), mm = Number(m[2]);
        if (hh < 0 || hh > 24 || mm < 0 || mm > 59 || (hh === 24 && mm > 0)) return '';
        return `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
    }

    function encodePmPublicLiveStatusTag(statusObj, basePublicTitle, maxTotalLen = 180) {
        const cleanBase = String(basePublicTitle || '').replace(/^\[\[PLS:(?:(?!\]\]).)*\]\]\s*/i, '').trim();
        const st = String(statusObj?.state || '').toLowerCase();
        if (st !== 'working' && st !== 'delayed' && st !== 'restored') {
            return cleanBase.slice(0, maxTotalLen);
        }
        const eta = st === 'delayed' ? normalizePmEtaTimeText(statusObj?.eta) : '';
        const at = sanitizePmLiveFieldPart(statusObj?.at, 12);
        const note = sanitizePmLiveFieldPart(statusObj?.note, 65);
        const prefix = `[[PLS:${st}|${eta}|${at}|${note}]] `;
        const avail = Math.max(12, maxTotalLen - prefix.length);
        return `${prefix}${(cleanBase || 'แผนดับไฟปฏิบัติงาน').slice(0, avail)}`.trim();
    }

    function parsePmPublicLiveStatusFromTitle(rawTitle, explicitPls = null) {
        let cleanText = String(rawTitle ?? '').trim();
        let liveStatus = null;
        let hadTag = false;
        const m = cleanText.match(/^\[\[PLS:(working|delayed|restored)\|([^|]*)\|([^|]*)\|((?:(?!\]\]).)*)\]\]\s*/i);
        if (m) {
            hadTag = true;
            cleanText = cleanText.slice(m[0].length).trim();
            liveStatus = {
                state: m[1].toLowerCase(),
                eta: normalizePmEtaTimeText(m[2]) || sanitizePmLiveFieldPart(m[2], 12),
                at: sanitizePmLiveFieldPart(m[3], 12),
                note: sanitizePmLiveFieldPart(m[4], 90)
            };
        }
        if (explicitPls && typeof explicitPls === 'object') {
            const rawState = String(explicitPls.state ?? explicitPls.s ?? '').toLowerCase();
            if (rawState === 'working' || rawState === 'delayed' || rawState === 'restored') {
                liveStatus = {
                    state: rawState,
                    eta: normalizePmEtaTimeText(explicitPls.eta ?? explicitPls.e) || sanitizePmLiveFieldPart(explicitPls.eta ?? explicitPls.e, 12),
                    at: sanitizePmLiveFieldPart(explicitPls.at ?? explicitPls.a, 12),
                    note: sanitizePmLiveFieldPart(explicitPls.note ?? explicitPls.n, 90)
                };
            }
        }
        return { cleanText, liveStatus, hadTag };
    }

    function getPmLiveRadarBadgeHtml(item) {
        if (!item || item.status === 'done' || !item.pub || !item.oz) return '';
        const st = String(item.pubLiveState || '').toLowerCase();
        if (st === 'restored') {
            return `<span class="bg-emerald-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded">⚡ จ่ายไฟคืนแล้ว${item.pubLiveAt ? ` (${safeEscHtml(item.pubLiveAt)} น.)` : ''}</span>`;
        }
        if (st === 'delayed') {
            return `<span class="bg-amber-500 text-slate-950 text-[10px] font-extrabold px-1.5 py-0.5 rounded">⏳ ขยายเวลา${item.pubLiveEta ? ` → ${safeEscHtml(item.pubLiveEta)} น.` : ''}</span>`;
        }
        if (st === 'working') {
            return `<span class="bg-rose-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded">🔧 กำลังปฏิบัติงานสด</span>`;
        }
        return '';
    }

    function slimPlanForCloud(p, grp) {
        if (!p || !p.id) return null;
        if (p.pmDeleted) return { id: p.id, ownerGroup: grp, pmDeleted: true, updatedAt: p.updatedAt };
        const cleanOz = normalizePmOutageZone(p.oz);
        const isPubActive = Boolean(p.pub && cleanOz);
        const cleanDate = normalizePmDateIso(p.date) || p.date || '';
        const isArchivedDone = (p.status === 'done' && calcDaysUntil(cleanDate) < 0);
        const out = {
            id: p.id, title: p.title || '', category: p.category || 'scada',
            date: cleanDate, status: p.status || 'pending',
            ownerGroup: grp, updatedAt: p.updatedAt
        };
        if (p.pinColor && p.pinColor !== 'auto') out.pinColor = p.pinColor;
        const swSt = normalizePmPrepStatus(p.switchingStatus ?? p.sws);
        if (swSt) out.sws = swSt === 'done' ? 'd' : 'p';
        const snSt = normalizePmPrepStatus(p.siteNotifyStatus ?? p.sns);
        if (snSt) out.sns = snSt === 'done' ? 'd' : 'p';
        if (isPubActive || (p.timeSlot && p.timeSlot !== '09.00-12.00')) {
            out.timeSlot = p.timeSlot || '09.00-12.00';
        }
        const cleanRt = normalizePmEtaTimeText(p.restoredTime ?? p.rt);
        if (cleanRt) out.rt = cleanRt;
        if (Number(p.notifyDaysBefore ?? 3) !== 3) out.notifyDaysBefore = Number(p.notifyDaysBefore);
        if (Number(p.repeatMonths || 0) > 0) out.repeatMonths = Number(p.repeatMonths);
        const cTimes = normalizeCustomTimesArray(p.customAlertTimes || []);
        if (cTimes.length > 0) out.customAlertTimes = cTimes;
        if ((p.alertMode && p.alertMode !== 'standard') || (p.alertMode === 'standard' && cTimes.length > 0)) {
            out.alertMode = p.alertMode;
        }
        if (p.alertBaselineAt) out.alertBaselineAt = p.alertBaselineAt;
        if (p.createdAt) out.createdAt = p.createdAt;
        if (p.linkedPinId) out.linkedPinId = p.linkedPinId;
        const parsedEq = getPlanEquipChains(p);
        if (parsedEq.groups22.length > 0) {
            out.eqg22 = parsedEq.groups22.map(g => (Array.isArray(g.pinIds) && g.pinIds.some(Boolean))
                ? { c: g.circuit, d: g.devices, p: g.pinIds }
                : { c: g.circuit, d: g.devices });
        }
        if (parsedEq.groups115.length > 0) {
            out.eqg115 = parsedEq.groups115.map(g => (Array.isArray(g.pinIds) && g.pinIds.some(Boolean))
                ? { c: g.circuit, d: g.devices, p: g.pinIds }
                : { c: g.circuit, d: g.devices });
        }
        const eq22 = parsedEq.chain22;
        const eq115 = parsedEq.chain115;
        if (eq22.length > 0) out.eq22 = eq22;
        if (eq115.length > 0) out.eq115 = eq115;
        const derivedEqCode = [parsedEq.txt22, parsedEq.txt115].filter(Boolean).join(' | ') || String(p.equipCode || '').trim();
        if (derivedEqCode) out.equipCode = derivedEqCode.slice(0, 320);
        const groupFeeders = collectUniqueCircuitsFromPmGroups(parsedEq.groups22, parsedEq.groups115).join(', ');
        const finalFeeder = groupFeeders || String(p.feeder || '').trim();
        if (finalFeeder) out.feeder = finalFeeder.slice(0, 120);
        if (p.note) out.note = String(p.note).slice(0, 300);
        const pIds = normalizePmPhotoIds(p);
        if (pIds.length > 0) out.ph = pIds;
        if (cleanOz && !isArchivedDone) out.oz = cleanOz;
        out.pub = (isPubActive && !isArchivedDone) ? 1 : 0;
        const cleanPubNote = String(p.pubNote || '').replace(/^\[\[PLS:(?:(?!\]\]).)*\]\]\s*/i, '').trim();
        const liveSt = String(p.pubLiveState || '').toLowerCase() || (p.status === 'done' && !isArchivedDone ? 'restored' : '');
        const hasValidLive = (liveSt === 'working' || liveSt === 'delayed' || liveSt === 'restored');
        if (!isArchivedDone && hasValidLive) {
            const liveEta = liveSt === 'delayed' ? normalizePmEtaTimeText(p.pubLiveEta) : '';
            const liveAt = sanitizePmLiveFieldPart(p.pubLiveAt || (liveSt === 'restored' ? cleanRt : ''), 12);
            const liveNote = sanitizePmLiveFieldPart(p.pubLiveNote, 65);
            out.pls = { s: liveSt, e: liveEta, a: liveAt, n: liveNote };
            out.hasPbn = cleanPubNote ? 1 : 0;
            if (isPubActive && !isArchivedDone) {
                out.pbn = encodePmPublicLiveStatusTag(
                    { state: liveSt, eta: liveEta, at: liveAt, note: liveNote },
                    cleanPubNote || p.title || 'แผนดับไฟปฏิบัติงาน',
                    180
                );
            } else if (cleanPubNote) {
                out.pbn = cleanPubNote.slice(0, 180);
            }
        } else if (cleanPubNote && !isArchivedDone) {
            out.pbn = cleanPubNote.slice(0, 180);
        }
        if (p.pubPlaces && !isArchivedDone) out.pbp = String(p.pubPlaces).slice(0, 900);
        const slimCoord = normalizeValidPmLatLonPairSync(p.lat, p.lon);
        if (slimCoord) {
            out.lat = slimCoord.lat;
            out.lon = slimCoord.lon;
        } else if (p.gpsLink) out.gpsLink = p.gpsLink;
        if (p.completedAt) out.completedAt = p.completedAt;
        if (p.completedBy) out.completedBy = p.completedBy;
        if (p.spawnedNextCycle) out.spawnedNextCycle = true;
        if (p.createdBy) out.createdBy = p.createdBy;
        if (p.updatedBy) out.updatedBy = p.updatedBy;
        return out;
    }

    function expandPlanDefaults(raw) {
        if (!raw || !raw.id) return null;
        const grp = normPmGrp(raw.ownerGroup || 'กฟส.บึง');
        if (raw.pmDeleted) return { id: raw.id, ownerGroup: grp, pmDeleted: true, updatedAt: raw.updatedAt };
        const expCoord = normalizeValidPmLatLonPairSync(raw.lat, raw.lon);
        const hasCoord = Boolean(expCoord);
        const lat = hasCoord ? expCoord.lat : null;
        const lon = hasCoord ? expCoord.lon : null;
        const cTimes = normalizeCustomTimesArray(raw.customAlertTimes || []);
        const photoIds = normalizePmPhotoIds(raw);
        const oz = normalizePmOutageZone(raw.oz);
        const pub = Boolean((raw.pub === 1 || raw.pub === true) && oz);
        const parsedPls = parsePmPublicLiveStatusFromTitle(raw.pubNote ?? raw.pbn ?? '', raw.pls);
        let pubNote = '';
        if (raw.pubNote !== undefined) {
            pubNote = String(raw.pubNote || '').replace(/^\[\[PLS:(?:(?!\]\]).)*\]\]\s*/i, '').trim();
        } else if (raw.hasPbn === 0) {
            pubNote = '';
        } else {
            pubNote = parsedPls.hadTag ? parsedPls.cleanText : String(raw.pbn ?? '').trim();
        }
        const pubLiveState = String(raw.pubLiveState ?? parsedPls.liveStatus?.state ?? '').toLowerCase();
        const validLiveState = (pubLiveState === 'working' || pubLiveState === 'delayed' || pubLiveState === 'restored') ? pubLiveState : '';
        const pubLiveEta = validLiveState === 'delayed' ? (normalizePmEtaTimeText(raw.pubLiveEta ?? parsedPls.liveStatus?.eta) || '') : '';
        const pubLiveAt = validLiveState ? sanitizePmLiveFieldPart(raw.pubLiveAt ?? parsedPls.liveStatus?.at, 12) : '';
        const pubLiveNote = validLiveState ? sanitizePmLiveFieldPart(raw.pubLiveNote ?? parsedPls.liveStatus?.note, 90) : '';
        const pubPlaces = String(raw.pubPlaces ?? raw.pbp ?? '').trim();
        const switchingStatus = normalizePmPrepStatus(raw.switchingStatus ?? raw.sws);
        const siteNotifyStatus = normalizePmPrepStatus(raw.siteNotifyStatus ?? raw.sns);
        const parsedEq = getPlanEquipChains(raw);
        const equipGroups22kV = parsedEq.groups22;
        const equipGroups115kV = parsedEq.groups115;
        const equipChain22kV = parsedEq.chain22;
        const equipChain115kV = parsedEq.chain115;
        const derivedEqCode = [parsedEq.txt22, parsedEq.txt115].filter(Boolean).join(' | ');
        const derivedFeeder = collectUniqueCircuitsFromPmGroups(equipGroups22kV, equipGroups115kV).join(', ') || raw.feeder || '';
        const normDate = normalizePmDateIso(raw.date) || String(raw.date || '').trim();
        const restoredTime = normalizePmEtaTimeText(raw.restoredTime ?? raw.rt);
        const cleanedRaw = { ...raw };
        delete cleanedRaw.ph;
        delete cleanedRaw.pbn;
        delete cleanedRaw.pbp;
        delete cleanedRaw.pls;
        delete cleanedRaw.hasPbn;
        delete cleanedRaw.sws;
        delete cleanedRaw.sns;
        delete cleanedRaw.eq22;
        delete cleanedRaw.eq115;
        delete cleanedRaw.eqg22;
        delete cleanedRaw.eqg115;
        delete cleanedRaw.rt;
        return {
            ...cleanedRaw,
            date: normDate,
            photoIds, oz, pub, pubNote, pubPlaces,
            pubLiveState: validLiveState, pubLiveEta, pubLiveAt, pubLiveNote,
            switchingStatus, siteNotifyStatus,
            equipGroups22kV, equipGroups115kV,
            equipChain22kV, equipChain115kV,
            pinColor: raw.pinColor || 'auto',
            timeSlot: raw.timeSlot || '09.00-12.00',
            restoredTime,
            notifyDaysBefore: Number(raw.notifyDaysBefore ?? 3),
            repeatMonths: Number(raw.repeatMonths ?? 0),
            alertMode: raw.alertMode || (cTimes.length > 0 ? 'both' : 'standard'),
            customAlertTimes: cTimes,
            equipCode: derivedEqCode || raw.equipCode || '',
            feeder: derivedFeeder,
            note: raw.note || '',
            lat, lon,
            gpsLink: hasCoord ? `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}` : (raw.gpsLink || ''),
            status: raw.status || 'pending',
            ownerGroup: grp
        };
    }

    function prunePmPlansArray(rawArr) {
        if (!Array.isArray(rawArr)) return [];
        const now = Date.now(), byId = new Map();
        rawArr.forEach(rawItem => {
            let item = null;
            try { item = expandPlanDefaults(rawItem); } catch (e) { item = null; }
            if (!item) return;
            const updMs = new Date(item.updatedAt || 0).getTime() || 0;
            if (item.pmDeleted && updMs > 0 && (now - updMs > MAX_TOMBSTONE_AGE_MS)) return;
            const ex = byId.get(item.id);
            const exMs = ex ? (new Date(ex.updatedAt || 0).getTime() || 0) : -1;
            if (!ex || updMs > exMs || (updMs === exMs && item.pmDeleted && !ex.pmDeleted)) {
                byId.set(item.id, item);
            }
        });
        return Array.from(byId.values()).sort((a, b) =>
            (a.pmDeleted !== b.pmDeleted ? (a.pmDeleted ? 1 : -1) : 0) ||
            String(a.date || '').localeCompare(String(b.date || '')) ||
            String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''))
        );
    }

    function loadPmPlansFromStorage() {
        try { pmPlans = prunePmPlansArray(JSON.parse(rawGet(PM_STORAGE_KEY) || '[]')); } catch (e) { pmPlans = []; }
        return pmPlans;
    }

    // แยกเก็บ Tombstones (สูงสุด 150 รายการ / 35 วัน) ออกจากโควตาแผนปกติ 60 รายการ ป้องกันแผนที่ลบแล้วฟื้นคืนชีพ 100%
    function selectPrioritizedCloudEntries(entriesArr, grp) {
        const now = Date.now();
        const valid = entriesArr.filter(([, p]) => {
            if (!p?.id) return false;
            const updMs = new Date(p.updatedAt || 0).getTime() || 0;
            if (p.pmDeleted) return updMs <= 0 || (now - updMs) <= MAX_TOMBSTONE_AGE_MS;
            if (p.status === 'done') {
                const dMs = parseIsoToMidnightMs(p.date);
                return isNaN(dMs) || (now - dMs) <= MAX_DONE_CLOUD_AGE_MS;
            }
            return true;
        });

        const allTombstones = valid
            .filter(([, p]) => p.pmDeleted)
            .sort((a, b) => (new Date(b[1].updatedAt || 0).getTime() || 0) - (new Date(a[1].updatedAt || 0).getTime() || 0))
            .slice(0, MAX_TOMBSTONE_SYNC_ITEMS);

        const activePending = valid
            .filter(([, p]) => !p.pmDeleted && p.status !== 'done')
            .sort((a, b) => Math.abs(calcDaysUntil(a[1].date)) - Math.abs(calcDaysUntil(b[1].date)));

        const recentDone = valid
            .filter(([, p]) => !p.pmDeleted && p.status === 'done')
            .sort((a, b) => (new Date(b[1].updatedAt || 0).getTime() || 0) - (new Date(a[1].updatedAt || 0).getTime() || 0));

        const seenIds = new Set();
        const activeSelected = [];
        for (const pair of [...activePending, ...recentDone]) {
            if (!seenIds.has(pair[0])) {
                seenIds.add(pair[0]);
                activeSelected.push(pair);
                if (activeSelected.length >= MAX_CLOUD_SYNC_ITEMS) break;
            }
        }

        const slimmed = [];
        let charBudget = 0;

        for (const [id, item] of allTombstones) {
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            const slim = slimPlanForCloud(item, grp);
            if (!slim) continue;
            const len = JSON.stringify(slim).length + id.length + 6;
            if (charBudget + len > 16000) break;
            charBudget += len;
            slimmed.push([id, slim]);
        }

        for (const [id, item] of activeSelected) {
            const slim = slimPlanForCloud(item, grp);
            if (!slim) continue;
            const len = JSON.stringify(slim).length + id.length + 6;
            if (charBudget + len > MAX_SHARD_JSON_CHARS && slimmed.length >= 15) break;
            charBudget += len;
            slimmed.push([id, slim]);
        }
        return slimmed;
    }

    function buildCloudCarrierMapForGroup(groupName) {
        const targetGrp = normPmGrp(groupName);
        const pairs = pmPlans
            .filter(p => normPmGrp(p.ownerGroup || 'กฟส.บึง') === targetGrp)
            .map(p => [p.id, p]);
        return Object.fromEntries(selectPrioritizedCloudEntries(pairs, targetGrp));
    }

    // เขียน Shard แผนงาน PM แยกตามสาขาอย่างเคร่งครัด ไม่ยัด Shard สาขาอื่นข้ามไปปะปนในโหนดแยก
    function writePmShardsIntoLocMap(locMapObj, targetGroupOnly = null) {
        if (!pmPlans.length) loadPmPlansFromStorage();
        const locMap = { ...(locMapObj || safeGetLocMap()) };
        const explicitTargetGrp = normPmGrpRaw(targetGroupOnly);
        const groups = new Set();

        if (explicitTargetGrp) {
            groups.add(explicitTargetGrp);
            Object.keys(locMap).forEach(k => {
                if (k.startsWith(PM_LOC_PREFIX) && k !== (PM_LOC_PREFIX + explicitTargetGrp)) {
                    delete locMap[k];
                }
            });
        } else if (!isPmAdminGlobalScope()) {
            const myGrp = getActivePmGroup();
            groups.add(myGrp);
            Object.keys(locMap).forEach(k => {
                if (k.startsWith(PM_LOC_PREFIX) && k !== (PM_LOC_PREFIX + myGrp)) {
                    delete locMap[k];
                }
            });
        } else {
            pmPlans.forEach(p => {
                const ng = normPmGrpRaw(p?.ownerGroup);
                if (!ng) return;
                const hasExtWorker = Boolean(Core?.getWorkerUrlForGroupFromCache?.(ng));
                if (!hasExtWorker) groups.add(ng);
            });
            Object.keys(locMap).forEach(k => {
                if (!k.startsWith(PM_LOC_PREFIX)) return;
                const g = normPmGrpRaw(k.slice(PM_LOC_PREFIX.length));
                if (g && Core?.getWorkerUrlForGroupFromCache?.(g)) delete locMap[k];
            });
        }

        const fallbackLocMap = safeGetLocMap() || {};
        const fallbackIso = new Date().toISOString();
        groups.forEach(grp => {
            if (!grp) return;
            const shardKey = PM_LOC_PREFIX + grp;
            const exShard = locMap[shardKey] || fallbackLocMap[shardKey];
            const combinedShard = { ...(fallbackLocMap[shardKey]?.pmPlansMap || {}), ...(locMap[shardKey]?.pmPlansMap || {}) };
            const combinedInlinePhotos = {
                ...(fallbackLocMap[shardKey]?.pmInlinePhotosMap || {}),
                ...(locMap[shardKey]?.pmInlinePhotosMap || {})
            };

            pmPlans.forEach(p => {
                if (!p?.id || normPmGrp(p.ownerGroup || 'กฟส.บึง') !== grp) return;
                const ex = combinedShard[p.id];
                const pMs = new Date(p.updatedAt || 0).getTime() || 0;
                const exMs = ex ? (new Date(ex.updatedAt || 0).getTime() || 0) : -1;
                if (!ex || pMs > exMs || (pMs === exMs && (p.pmDeleted || !ex.pmDeleted))) {
                    combinedShard[p.id] = p;
                }
            });

            const trimmedEntries = selectPrioritizedCloudEntries(Object.entries(combinedShard), grp);
            if (trimmedEntries.length === 0 && !exShard && !hasPendingPmCloudSync) return;

            const nextPlansMap = Object.fromEntries(trimmedEntries);
            const nextInlinePhotosMap = exportReferencedInlinePhotosForPlans(nextPlansMap, combinedInlinePhotos);
            const prevMapSig = JSON.stringify(exShard?.pmPlansMap || {}) + '::' + JSON.stringify(exShard?.pmInlinePhotosMap || {});
            const nextMapSig = JSON.stringify(nextPlansMap) + '::' + JSON.stringify(nextInlinePhotosMap);
            const prevShardMs = new Date(exShard?.updatedAt || 0).getTime() || 0;
            let maxUpdMs = prevShardMs;
            trimmedEntries.forEach(([, p]) => {
                const t = new Date(p.updatedAt || 0).getTime() || 0;
                if (t > maxUpdMs) maxUpdMs = t;
            });
            if (nextMapSig !== prevMapSig) {
                maxUpdMs = Math.max(Date.now(), maxUpdMs, prevShardMs + 500);
            }
            const shardIso = maxUpdMs > 0 ? new Date(maxUpdMs).toISOString() : fallbackIso;

            locMap[shardKey] = {
                isSystemRegistry: true, username: '', group: grp, isOnline: false, gpsDisabled: true,
                lat: null, lon: null, pmPlansMap: nextPlansMap,
                ...(Object.keys(nextInlinePhotosMap).length > 0 ? { pmInlinePhotosMap: nextInlinePhotosMap } : {}),
                lastSeenAt: shardIso, updatedAt: shardIso
            };
        });
        return locMap;
    }

    // ========================================================================
    // 2.2 ซิงค์ข้ามแท็บ / Iframe / Cloud พร้อมล็อก targetOrigin ปลอดภัย
    // ========================================================================
    function mergeIncomingPmItems(incomingArr, triggerAlertCheck = true) {
        if (!Array.isArray(incomingArr) || incomingArr.length === 0) return false;
        const memBeforeSig = JSON.stringify(pmPlans);
        loadPmPlansFromStorage();
        const storageBeforeSig = JSON.stringify(pmPlans);
        const merged = prunePmPlansArray([...pmPlans, ...incomingArr]);
        const mergedSig = JSON.stringify(merged);
        pmPlans = merged;
        if (mergedSig !== storageBeforeSig) {
            rawSet(PM_STORAGE_KEY, mergedSig);
        }
        if (mergedSig !== memBeforeSig || mergedSig !== storageBeforeSig) {
            if (typeof refreshPmAllViews === 'function') refreshPmAllViews();
            if (triggerAlertCheck && typeof checkAndTriggerScheduledPmAlerts === 'function') checkAndTriggerScheduledPmAlerts(false);
            return true;
        }
        return false;
    }

    async function pullPmPlansWhileLoggedOut() {
        if (isUserCurrentlyLoggedIn()) return false;
        const authFields = getPmAuthPayloadFields();
        if (!authFields.sessionToken) return false;
        const { role, explicitGroup } = getEffectiveRoleAndExplicitGroup();
        const targetGrp = explicitGroup || getActivePmGroup();
        const baseApiUrl = getPmApiUrlForGroup(targetGrp);
        if (!baseApiUrl) return false;
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
        try {
            if (Core && typeof Core.forceCloudRead === 'function') Core.forceCloudRead();
            const sep = baseApiUrl.includes('?') ? '&' : '?';
            const authQs = `${authFields.authUser ? `&authUser=${encodeURIComponent(authFields.authUser)}` : ''}&sessionToken=${encodeURIComponent(authFields.sessionToken)}`;
            const res = await _origFetchForPm(`${baseApiUrl}${sep}group=${encodeURIComponent(targetGrp)}&role=${encodeURIComponent(role)}${authQs}&t=${Date.now()}`, {
                cache: 'no-store', signal: ctrl ? ctrl.signal : undefined
            });
            const data = await res.json();
            const locReg = Array.isArray(data?.jobs) ? data.jobs.find(j => j && j.jobType === 'tech_loc') : null;
            if (!locReg?.techLocations) return false;
            const cloudItems = [];
            Object.keys(locReg.techLocations).forEach(k => {
                if (k.startsWith(PM_LOC_PREFIX)) {
                    if (locReg.techLocations[k]?.pmInlinePhotosMap) {
                        ingestIncomingPmInlinePhotosMap(locReg.techLocations[k].pmInlinePhotosMap);
                    }
                    if (locReg.techLocations[k]?.pmPlansMap) {
                        Object.values(locReg.techLocations[k].pmPlansMap).forEach(it => { if (it?.id) cloudItems.push(it); });
                    }
                }
            });
            return mergeIncomingPmItems(cloudItems, false);
        } catch (e) { return false; }
        finally { if (timer) clearTimeout(timer); }
    }

    function broadcastPmLocalInstant(requestParentCloudPush = false, touchedGroupsArr = null) {
        const inlinePhotosSnap = exportReferencedInlinePhotosForPlans(pmPlans);
        const pkt = {
            type: 'PM_PLANS_SYNC',
            plans: pmPlans,
            ...(Object.keys(inlinePhotosSnap).length > 0 ? { inlinePhotos: inlinePhotosSnap } : {}),
            pushCloudFromIframe: Boolean(requestParentCloudPush),
            touchedGroups: Array.isArray(touchedGroupsArr) ? touchedGroupsArr : null,
            ts: Date.now()
        };
        const safeOrigin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
        try { pmBroadcast?.postMessage(pkt); } catch (e) {}
        try {
            if (Core?.isEmbeddedIframe && window.parent && window.parent !== window) window.parent.postMessage(pkt, safeOrigin);
            document.getElementById('leftBrowserIframe')?.contentWindow?.postMessage(pkt, safeOrigin);
        } catch (e) {}
    }

    if (pmBroadcast) pmBroadcast.onmessage = (e) => {
        if (e.data?.type === 'PM_PLANS_SYNC') {
            if (e.data.inlinePhotos) ingestIncomingPmInlinePhotosMap(e.data.inlinePhotos);
            if (Array.isArray(e.data.plans)) mergeIncomingPmItems(e.data.plans);
        }
    };
    window.addEventListener('message', (e) => {
        if (!e || e.data?.type !== 'PM_PLANS_SYNC' || !Array.isArray(e.data.plans)) return;
        const myOrigin = window.location.origin || '';
        if (myOrigin && myOrigin !== 'null' && e.origin && e.origin !== myOrigin) return;
        const leftIframeWin = document.getElementById('leftBrowserIframe')?.contentWindow || null;
        const isTrustedFrameSource = (e.source === window || e.source === window.parent || (leftIframeWin && e.source === leftIframeWin));
        if (!isTrustedFrameSource) return;
        if (e.data.inlinePhotos) ingestIncomingPmInlinePhotosMap(e.data.inlinePhotos);
        mergeIncomingPmItems(e.data.plans);
        if (e.data.pushCloudFromIframe && !(Core && Core.isEmbeddedIframe) && typeof savePmPlansAndSync === 'function') {
            savePmPlansAndSync(true, e.data.touchedGroups || null);
        }
    });
    window.addEventListener('storage', (e) => {
        if (e.key === PM_INLINE_PHOTO_STORE_KEY && e.newValue) {
            loadStoredInlinePmPhotos(true);
            if (typeof refreshPmAllViews === 'function') refreshPmAllViews();
        } else if (e.key === PM_STORAGE_KEY && e.newValue) {
            try { mergeIncomingPmItems(JSON.parse(e.newValue)); } catch (err) {}
        }
    });
    // ===== จบพาทที่ 1 / 6 ของไฟล์ pm-calendar.js (v7.8) =====
        // ===== เริ่มพาทที่ 2 / 6 ของไฟล์ pm-calendar.js (v7.8 — วางต่อจากพาทที่ 1 / 6) =====
    // ========================================================================
    // 2.3 ตัวดักซิงค์คลาวด์แยกสาขา, เอนจินรูปภาพ PM โหนดแยก & ระบบแจ้งเตือนเวลาไทย GMT+7
    // ========================================================================
    let inFlightGasCount = 0;
    let pendingPmSyncSeq = 0;
    let ackedPmSyncSeq = 0;
    let hasPendingPmCloudSync = false;
    const pendingTouchedGroupsSet = new Set();
    let fallbackCloudTimer = null;

    const _origFetchForPm = window.fetch;
    window.fetch = async function (input, init) {
        const urlStr = typeof input === 'string' ? input : (input?.url || '');
        const isGas = urlStr.includes('script.google.com');
        let didAttachPmWrite = false;
        let attachedSyncSeq = 0;
        let attachedGroup = '';

        if (isGas && init && init.method === 'POST' && typeof init.body === 'string' && (isUserCurrentlyLoggedIn() || hasPendingPmCloudSync)) {
            if (init.body.includes('"saveJobs"') || init.body.includes('"patchDelta"')) {
                try {
                    const bodyObj = JSON.parse(init.body);
                    if (!bodyObj._pmDirectShardSync) {
                        loadPmPlansFromStorage();
                        const reqGrp = normPmGrpRaw(bodyObj.group || '');
                        const effGrp = reqGrp || (!isPmAdminGlobalScope() ? getActivePmGroup() : '');

                        if (bodyObj.action === 'saveJobs' && Array.isArray(bodyObj.jobs)) {
                            let targetReg = bodyObj.jobs.find(j => j && j.jobType === 'tech_loc');
                            if (!targetReg) {
                                const baseLoc = effGrp ? {} : safeGetLocMap();
                                targetReg = { id: 'TECH_LOC_REGISTRY', jobType: 'tech_loc', dateTimeSaved: 'TECH_LOC_REGISTRY', techLocations: writePmShardsIntoLocMap(baseLoc, effGrp || null), _keepBackups: true, _keepPins: true, _keepDelPins: true, _keepAuditLogs: true, updatedAt: new Date().toISOString() };
                                bodyObj.jobs.push(targetReg);
                            } else {
                                targetReg.techLocations = writePmShardsIntoLocMap(targetReg.techLocations || {}, effGrp || null);
                            }
                            const nextBodyStr = JSON.stringify(bodyObj);
                            init = { ...init, body: nextBodyStr, ...(init.keepalive && new Blob([nextBodyStr]).size > 55000 ? { keepalive: false } : {}) };
                            didAttachPmWrite = true;
                            attachedSyncSeq = pendingPmSyncSeq;
                            attachedGroup = effGrp;
                        } else if (bodyObj.action === 'patchDelta') {
                            const hasExistingLocMap = Boolean(bodyObj.techLocDelta && bodyObj.techLocDelta.techLocations && typeof bodyObj.techLocDelta.techLocations === 'object');
                            const deltaHasPmKey = hasExistingLocMap && Object.keys(bodyObj.techLocDelta.techLocations).some(k => k.startsWith(PM_LOC_PREFIX));
                            if (hasExistingLocMap && (deltaHasPmKey || (hasPendingPmCloudSync && (!effGrp || !pendingTouchedGroupsSet.size || pendingTouchedGroupsSet.has(effGrp))))) {
                                bodyObj.techLocDelta.techLocations = writePmShardsIntoLocMap(bodyObj.techLocDelta.techLocations, effGrp || null);
                                const nextBodyStr = JSON.stringify(bodyObj);
                                init = { ...init, body: nextBodyStr, ...(init.keepalive && new Blob([nextBodyStr]).size > 55000 ? { keepalive: false } : {}) };
                                didAttachPmWrite = true;
                                attachedSyncSeq = pendingPmSyncSeq;
                                attachedGroup = effGrp;
                            } else if (!bodyObj.techLocDelta && hasPendingPmCloudSync && effGrp && (!pendingTouchedGroupsSet.size || pendingTouchedGroupsSet.has(effGrp))) {
                                // แนบเฉพาะคีย์ __PM_SCHEDULE__ ของสาขาเป้าหมายเท่านั้น ไม่ดึงพิกัดช่างหรือแผนสาขาอื่นมาปน
                                bodyObj.techLocDelta = {
                                    id: 'TECH_LOC_REGISTRY',
                                    jobType: 'tech_loc',
                                    dateTimeSaved: 'TECH_LOC_REGISTRY',
                                    techLocations: writePmShardsIntoLocMap({}, effGrp),
                                    _keepBackups: true,
                                    _keepPins: true,
                                    _keepDelPins: true,
                                    _keepAuditLogs: true,
                                    updatedAt: new Date().toISOString()
                                };
                                const nextBodyStr = JSON.stringify(bodyObj);
                                init = { ...init, body: nextBodyStr, ...(init.keepalive && new Blob([nextBodyStr]).size > 55000 ? { keepalive: false } : {}) };
                                didAttachPmWrite = true;
                                attachedSyncSeq = pendingPmSyncSeq;
                                attachedGroup = effGrp;
                            }
                        }
                    }
                } catch (e) {}
            }
        }
        if (isGas) inFlightGasCount++;
        try {
            const response = await _origFetchForPm.call(this, input, init);
            if (didAttachPmWrite && response && (response.ok || response.type === 'opaque')) {
                let gasWriteOk = true;
                if (response.ok) {
                    try {
                        const rj = await response.clone().json();
                        if (rj && (rj.status === 'error' || rj.result === 'error' || rj.ok === false || rj.wrongNode || rj.skippedBusyRam || rj.skippedQuota || rj.skippedViewer || rj.patched === false)) {
                            gasWriteOk = false;
                        }
                    } catch (e) {}
                }
                if (gasWriteOk) {
                    if (attachedGroup) pendingTouchedGroupsSet.delete(attachedGroup);
                    if (pendingTouchedGroupsSet.size === 0 && attachedSyncSeq > ackedPmSyncSeq) {
                        ackedPmSyncSeq = attachedSyncSeq;
                    }
                    hasPendingPmCloudSync = pendingTouchedGroupsSet.size > 0 || (ackedPmSyncSeq < pendingPmSyncSeq);
                }
            }
            if (isGas && (!init || !init.method || init.method.toUpperCase() === 'GET')) {
                try {
                    const data = await response.clone().json();
                    const locReg = Array.isArray(data?.jobs) ? data.jobs.find(j => j && j.jobType === 'tech_loc') : null;
                    if (locReg?.techLocations) {
                        const cloudItems = [];
                        Object.keys(locReg.techLocations).forEach(k => {
                            if (k.startsWith(PM_LOC_PREFIX)) {
                                if (locReg.techLocations[k]?.pmInlinePhotosMap) {
                                    ingestIncomingPmInlinePhotosMap(locReg.techLocations[k].pmInlinePhotosMap);
                                }
                                if (locReg.techLocations[k]?.pmPlansMap) {
                                    Object.values(locReg.techLocations[k].pmPlansMap).forEach(it => { if (it?.id) cloudItems.push(it); });
                                }
                            }
                        });
                        if (cloudItems.length > 0) mergeIncomingPmItems(cloudItems);
                    }
                } catch (e) {}
            }
            return response;
        } finally {
            if (isGas) inFlightGasCount = Math.max(0, inFlightGasCount - 1);
        }
    };

    // ========================================================================
    // 2.4 เอนจินจัดการรูปภาพแผนงาน PM (ย่อรูป <canvas>, อัปโหลดเข้าโหนดสาขา, สำรองผ่านชีตเมื่อ Drive API ปิดสิทธิ์, ลบรูปเก่า & แชร์ LINE)
    // ========================================================================
    function getPmAuthPayloadFields() {
        const authUser = (rawGet('elec_app_current_user') || rawGet(PM_LAST_USER_KEY) || '').trim();
        const tokenVal = (
            rawGet('elec_app_session_token') ||
            rawGet('elec_app_auth_token') ||
            rawGet('elec_tech_session_token') ||
            ''
        ).trim();
        return { authUser, authToken: tokenVal, sessionToken: tokenVal };
    }

    async function postPmGasAction(payload, targetGroupOpt = null) {
        const effGrp = normPmGrp(targetGroupOpt || payload?.group || getActivePmGroup());
        let apiUrl = getPmApiUrlForGroup(effGrp);
        if (!apiUrl || !apiUrl.includes('script.google.com')) {
            throw new Error('ไม่พบลิงก์ Google Apps Script สำหรับจัดการรูปภาพ');
        }
        if (Core?.unlockCloudWrite) Core.unlockCloudWrite(20000);
        const authFields = getPmAuthPayloadFields();
        const bodyStr = JSON.stringify({
            ...authFields,
            group: effGrp,
            ...payload
        });
        let res = await _origFetchForPm(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: bodyStr
        });
        let data = await res.json().catch(() => null);
        if (data && data.wrongNode && data.targetApiUrl && String(data.targetApiUrl).includes('script.google.com')) {
            try {
                if (data.groupNodes && typeof Core?.ingestGroupNodesFromCloud === 'function') {
                    Core.ingestGroupNodesFromCloud(data.groupNodes);
                }
            } catch (e) {}
            apiUrl = String(data.targetApiUrl).trim();
            res = await _origFetchForPm(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyStr
            });
            data = await res.json().catch(() => null);
        }
        if (!data) throw new Error(`เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ${res.status})`);
        return data;
    }

    function loadImageElementFromFile(file) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            let objUrl = '';
            try { objUrl = URL.createObjectURL(file); } catch (e) {}
            if (objUrl) {
                img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
                img.onerror = () => {
                    URL.revokeObjectURL(objUrl);
                    const reader = new FileReader();
                    reader.onload = ev => {
                        const img2 = new Image();
                        img2.onload = () => resolve(img2);
                        img2.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
                        img2.src = ev.target.result;
                    };
                    reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
                    reader.readAsDataURL(file);
                };
                img.src = objUrl;
            } else {
                const reader = new FileReader();
                reader.onload = ev => {
                    img.onload = () => resolve(img);
                    img.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
                    img.src = ev.target.result;
                };
                reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
                reader.readAsDataURL(file);
            }
        });
    }

    async function compressImageFileForPm(file) {
        if (!file || !String(file.type || '').startsWith('image/')) {
            throw new Error('กรุณาเลือกเฉพาะไฟล์รูปภาพเท่านั้น');
        }
        const img = await loadImageElementFromFile(file);
        const origW = img.naturalWidth || img.width || 800;
        const origH = img.naturalHeight || img.height || 600;
        let w = origW;
        let h = origH;
        if (w > PM_PHOTO_MAX_DIM || h > PM_PHOTO_MAX_DIM) {
            const ratio = Math.min(PM_PHOTO_MAX_DIM / w, PM_PHOTO_MAX_DIM / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const dataUrl = canvas.toDataURL('image/jpeg', PM_PHOTO_QUALITY);
        const blob = await new Promise(res => {
            if (typeof canvas.toBlob === 'function') {
                canvas.toBlob(b => res(b), 'image/jpeg', PM_PHOTO_QUALITY);
            } else {
                res(null);
            }
        });

        let smW = origW;
        let smH = origH;
        if (smW > PM_CLOUD_INLINE_MAX_DIM || smH > PM_CLOUD_INLINE_MAX_DIM) {
            const smRatio = Math.min(PM_CLOUD_INLINE_MAX_DIM / smW, PM_CLOUD_INLINE_MAX_DIM / smH);
            smW = Math.max(1, Math.round(smW * smRatio));
            smH = Math.max(1, Math.round(smH * smRatio));
        }
        const smCanvas = document.createElement('canvas');
        smCanvas.width = smW;
        smCanvas.height = smH;
        const smCtx = smCanvas.getContext('2d');
        smCtx.fillStyle = '#ffffff';
        smCtx.fillRect(0, 0, smW, smH);
        smCtx.drawImage(img, 0, 0, smW, smH);
        const smJpeg = smCanvas.toDataURL('image/jpeg', PM_CLOUD_INLINE_QUALITY);
        let cloudDataUrl = smJpeg;
        try {
            const smWebp = smCanvas.toDataURL('image/webp', PM_CLOUD_INLINE_QUALITY);
            if (smWebp && smWebp.startsWith('data:image/webp') && smWebp.length < smJpeg.length) {
                cloudDataUrl = smWebp;
            }
        } catch (e) {}

        return { dataUrl, cloudDataUrl, blob };
    }

    function isDriveApiPermissionErrorMsgPm(msgStr) {
        return /API:\s*drive|drive\.googleapis|DriveApp|สิทธิ์ถูกปฏิเสธ.*drive|Permission denied.*drive/i.test(String(msgStr || ''));
    }

    async function uploadSinglePmPhotoFile(file, labelHint = 'PM', ownerGroupOpt = null) {
        const { dataUrl, cloudDataUrl, blob } = await compressImageFileForPm(file);
        const cleanHint = String(labelHint || 'Plan').replace(/[\\/:*?"<>|#%\r\n]+/g, '_').slice(0, 28).trim() || 'Plan';
        const targetGrp = normPmGrp(ownerGroupOpt || getActivePmGroup());
        const apiUrl = getPmApiUrlForGroup(targetGrp);
        const canTryGasUpload = Boolean(
            (typeof navigator === 'undefined' || navigator.onLine !== false) &&
            apiUrl &&
            apiUrl.includes('script.google.com') &&
            !driveApiBlockedGroupsInSession.has(targetGrp)
        );

        if (canTryGasUpload) {
            try {
                const res = await postPmGasAction({
                    action: 'uploadJobPhoto',
                    group: targetGrp,
                    jobLabel: `PM_${cleanHint}`,
                    mimeType: 'image/jpeg',
                    base64Data: dataUrl
                }, targetGrp);
                if (res && res.status !== 'error' && res.ok !== false && res.fileId) {
                    const cleanFid = String(res.fileId).trim();
                    const finalBlob = blob || base64ToBlobPm(dataUrl, 'image/jpeg');
                    if (isEmbeddedDataPmPhotoId(cleanFid)) {
                        rememberInlinePmPhotoData(cleanFid, dataUrl, cloudDataUrl, finalBlob);
                    } else if (finalBlob) {
                        rememberPmPhotoBlob(cleanFid, finalBlob);
                    }
                    return cleanFid;
                }
                if (isDriveApiPermissionErrorMsgPm(res?.message)) {
                    driveApiBlockedGroupsInSession.add(targetGrp);
                }
            } catch (gasErr) {
                if (isDriveApiPermissionErrorMsgPm(gasErr?.message || gasErr)) {
                    driveApiBlockedGroupsInSession.add(targetGrp);
                }
            }
        }

        // Fallback อัตโนมัติเมื่อโปรเจ็กต์ GCP ปิดสิทธิ์ Google Drive API หรือออฟไลน์: เก็บภาพคมชัดในเครื่องและซิงค์ขึ้นคลาวด์ผ่าน Google Sheets โดยตรง
        const inlineId = 'pmimg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
        const fallbackBlob = blob || base64ToBlobPm(dataUrl, 'image/jpeg');
        rememberInlinePmPhotoData(inlineId, dataUrl, cloudDataUrl, fallbackBlob);
        return inlineId;
    }

    function trashUnusedPmPhotoIdsInBackground(candidateIds, ownerGroupOpt = null) {
        const ids = normalizePmPhotoIds(candidateIds);
        if (!ids.length || !isUserCurrentlyLoggedIn() || safeIsViewer()) return;
        loadPmPlansFromStorage();
        const stillUsed = new Set();
        pmPlans.forEach(p => {
            if (p && !p.pmDeleted) normalizePmPhotoIds(p).forEach(fid => stillUsed.add(fid));
        });
        try {
            const locMap = safeGetLocMap();
            Object.keys(locMap).forEach(k => {
                if (!k.startsWith(PM_LOC_PREFIX)) return;
                const pMap = locMap[k]?.pmPlansMap;
                if (!pMap || typeof pMap !== 'object') return;
                Object.values(pMap).forEach(p => {
                    if (p && !p.pmDeleted) normalizePmPhotoIds(p).forEach(fid => stillUsed.add(fid));
                });
            });
        } catch (e) {}
        const unusedIds = ids.filter(fid => !stillUsed.has(fid));
        if (!unusedIds.length) return;
        unusedIds.forEach(fid => pmPhotoBlobCache.delete(fid));
        const unusedInline = unusedIds.filter(isInlinePmPhotoId);
        if (unusedInline.length > 0) {
            unusedInline.forEach(fid => {
                pmInlineDataUrlMap.delete(fid);
                pmCloudSyncDataUrlMap.delete(fid);
            });
            persistStoredInlinePmPhotos();
        }
        const remoteUnusedIds = unusedIds.filter(fid => !isInlinePmPhotoId(fid));
        if (!remoteUnusedIds.length) return;
        const targetGrp = normPmGrp(ownerGroupOpt || getActivePmGroup());
        postPmGasAction({ action: 'deleteJobPhoto', group: targetGrp, fileIds: remoteUnusedIds }, targetGrp).catch(() => {});
    }

    function base64ToBlobPm(b64Str, mimeType = 'image/jpeg') {
        const rawStr = String(b64Str || '').trim();
        const mimeMatch = rawStr.match(/^data:([^;,]+);base64,/i);
        const effMime = (mimeMatch && mimeMatch[1]) ? mimeMatch[1].toLowerCase() : mimeType;
        let clean = rawStr.replace(/^data:[^,]+,/, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        const mod = clean.length % 4;
        if (mod > 0) clean += '='.repeat(4 - mod);
        const bin = atob(clean);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: effMime });
    }

    async function fetchPmPhotoFilesForShare(photoIds, ownerGroupOpt = null) {
        const cleanIds = normalizePmPhotoIds(photoIds);
        if (!cleanIds.length) return [];
        loadStoredInlinePmPhotos(false);

        const blobById = new Map();
        const missingIds = [];
        cleanIds.forEach(fid => {
            if (pmPhotoBlobCache.has(fid)) {
                blobById.set(fid, pmPhotoBlobCache.get(fid));
                return;
            }
            if (isEmbeddedDataPmPhotoId(fid)) {
                const inlineSrc = pmInlineDataUrlMap.get(fid) || pmCloudSyncDataUrlMap.get(fid) || '';
                if (isValidImageDataUrlPm(inlineSrc)) {
                    const b = base64ToBlobPm(inlineSrc);
                    rememberPmPhotoBlob(fid, b);
                    blobById.set(fid, b);
                    return;
                }
            }
            if (!isInlinePmPhotoId(fid)) missingIds.push(fid);
        });

        if (missingIds.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            try {
                const targetGrp = normPmGrp(ownerGroupOpt || getActivePmGroup());
                const gasRes = await postPmGasAction({ action: 'getJobPhotoBase64', group: targetGrp, fileIds: missingIds }, targetGrp);
                if (gasRes && Array.isArray(gasRes.files)) {
                    gasRes.files.forEach(f => {
                        if (f?.fileId && f.base64Data) {
                            const mime = f.mimeType || 'image/jpeg';
                            const b = base64ToBlobPm(f.base64Data, mime);
                            rememberPmPhotoBlob(f.fileId, b);
                            if (isSheetVaultPmPhotoId(f.fileId)) {
                                const rawB64 = String(f.base64Data).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
                                const dUrl = `data:${mime};base64,${rawB64}`;
                                rememberInlinePmPhotoData(f.fileId, dUrl, dUrl, b);
                            }
                            blobById.set(f.fileId, b);
                        }
                    });
                }
            } catch (e) {}
        }

        const stillMissing = cleanIds.filter(fid => !blobById.has(fid) && !isEmbeddedDataPmPhotoId(fid));
        if (stillMissing.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            await Promise.all(stillMissing.map(async fid => {
                for (const url of [getPmPhotoDirectUrl(fid, 1280), getPmPhotoThumbUrl(fid, 1000)]) {
                    try {
                        const r = await _origFetchForPm(url, { mode: 'cors', credentials: 'omit' });
                        if (r.ok) {
                            const b = await r.blob();
                            if (b && b.size > 0 && String(b.type || '').startsWith('image/')) {
                                rememberPmPhotoBlob(fid, b);
                                blobById.set(fid, b);
                                break;
                            }
                        }
                    } catch (e) {}
                }
            }));
        }

        const files = [];
        cleanIds.forEach((fid, idx) => {
            const b = blobById.get(fid);
            if (!b) return;
            const ext = String(b.type || '').includes('png') ? 'png' : (String(b.type || '').includes('webp') ? 'webp' : 'jpg');
            try {
                files.push(new File([b], `PEA_PM_${idx + 1}.${ext}`, { type: b.type || 'image/jpeg' }));
            } catch (e) {}
        });
        return files;
    }

    function buildPmPhotoStripHtml(item, sizeMode = 'card') {
        const pIds = normalizePmPhotoIds(item);
        if (!pIds.length) return '';
        const safePlanId = escPmJsAttr(item.id || '');
        const boxCls = sizeMode === 'popup'
            ? 'w-14 h-14 rounded-lg'
            : (sizeMode === 'banner' ? 'w-11 h-11 rounded-lg' : 'w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-xl');
        const thumbs = pIds.map((fid, idx) => {
            const safeFid = safeEscHtml(fid);
            const thumbSrc = safeEscHtml(getPmPhotoThumbUrl(fid, 400));
            const fallbackSrc = safeEscHtml(getPmPhotoDirectUrl(fid, 800));
            return `<button type="button" onclick="event.stopPropagation(); openPmPhotoLightbox('${safePlanId}', ${idx})" title="แตะเพื่อขยายดูรูปที่ ${idx + 1}/${pIds.length}" class="relative ${boxCls} overflow-hidden border border-slate-300 bg-slate-100 shrink-0 group shadow-sm hover:ring-2 hover:ring-indigo-500 transition"><img data-pm-fid="${safeFid}" src="${thumbSrc}" loading="lazy" onerror="if(!this.dataset.fbk){this.dataset.fbk='1';this.src='${fallbackSrc}';}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"><span class="absolute bottom-0.5 right-0.5 bg-slate-900/80 text-white text-[8.5px] font-extrabold px-1 rounded">${idx + 1}/${pIds.length}</span></button>`;
        }).join('');
        return `<div class="flex items-center gap-1.5 overflow-x-auto py-0.5">${thumbs}</div>`;
    }

    // ส่งอัปเดตเฉพาะคีย์ __PM_SCHEDULE__<สาขา> ไปยัง Worker Node ของแต่ละสาขาโดยตรง (ปลอดภัยทั้งโหนดเดี่ยวและ 40 กฟส.)
    async function pushPmShardsDirectToGroups(groupsInput, targetSeq) {
        if (!navigator.onLine || safeIsViewer() || (Core?.simSandbox?.active)) return false;
        const targetGroups = [];
        (Array.isArray(groupsInput) ? groupsInput : Array.from(groupsInput || [])).forEach(g => {
            const ng = normPmGrpRaw(g);
            if (ng && !targetGroups.includes(ng)) targetGroups.push(ng);
        });
        if (targetGroups.length === 0 && !isPmAdminGlobalScope()) {
            targetGroups.push(getActivePmGroup());
        }
        if (targetGroups.length === 0) return false;

        loadPmPlansFromStorage();
        let allOk = true;
        let hydratedFromRemote = false;

        for (const grp of targetGroups) {
            const apiUrl = getPmApiUrlForGroup(grp);
            if (!apiUrl || !apiUrl.includes('script.google.com')) { allOk = false; continue; }
            inFlightGasCount++;
            try {
                if (Core?.unlockCloudWrite) Core.unlockCloudWrite(20000);

                // หากแอดมินสั่งแก้จากมุมมองรวมทุกสาขา ให้ดึง Shard เดิมบนโหนดสาขานั้นมารวมก่อนกันแผนที่ยังไม่ได้โหลดหาย
                if (isPmAdminGlobalScope()) {
                    Core?.forceCloudRead?.();
                    const sep = apiUrl.includes('?') ? '&' : '?';
                    const authFields = getPmAuthPayloadFields();
                    const authQs = `${authFields.authUser ? `&authUser=${encodeURIComponent(authFields.authUser)}` : ''}${authFields.sessionToken ? `&sessionToken=${encodeURIComponent(authFields.sessionToken)}` : ''}&role=admin`;
                    const preRes = await _origFetchForPm(`${apiUrl}${sep}group=${encodeURIComponent(grp)}${authQs}&t=${Date.now()}`, { cache: 'no-store' });
                    const preData = await preRes.json().catch(() => null);
                    if (preData?.status === 'ok' && Array.isArray(preData.jobs)) {
                        const rLoc = preData.jobs.find(j => j && j.jobType === 'tech_loc');
                        const rShard = rLoc?.techLocations?.[PM_LOC_PREFIX + grp];
                        if (rShard?.pmInlinePhotosMap) {
                            ingestIncomingPmInlinePhotosMap(rShard.pmInlinePhotosMap);
                        }
                        const rMap = rShard?.pmPlansMap;
                        if (rMap && typeof rMap === 'object') {
                            const rItems = Object.values(rMap).filter(it => it && it.id);
                            if (rItems.length > 0) {
                                const beforeSig = JSON.stringify(pmPlans);
                                pmPlans = prunePmPlansArray([...rItems, ...pmPlans]);
                                if (JSON.stringify(pmPlans) !== beforeSig) hydratedFromRemote = true;
                            }
                        }
                    } else {
                        allOk = false;
                        continue;
                    }
                }

                const singleGroupShardMap = writePmShardsIntoLocMap({}, grp);
                const res = await _origFetchForPm(apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({
                        ...getPmAuthPayloadFields(),
                        _pmDirectShardSync: true,
                        action: 'patchDelta',
                        group: grp,
                        forceSheetWrite: true,
                        upsertedJobs: [],
                        removedJobKeys: [],
                        techLocDelta: {
                            id: 'TECH_LOC_REGISTRY',
                            jobType: 'tech_loc',
                            dateTimeSaved: 'TECH_LOC_REGISTRY',
                            techLocations: singleGroupShardMap,
                            _keepBackups: true,
                            _keepPins: true,
                            _keepDelPins: true,
                            _keepAuditLogs: true,
                            updatedAt: new Date().toISOString()
                        }
                    })
                });
                const rj = await res.json().catch(() => null);
                const ok = Boolean(rj && rj.status !== 'error' && rj.result !== 'error' && rj.ok !== false && !rj.wrongNode && !rj.skippedBusyRam && !rj.skippedQuota && !rj.skippedViewer && rj.patched !== false);
                if (ok) pendingTouchedGroupsSet.delete(grp);
                else allOk = false;
            } catch (e) {
                allOk = false;
            } finally {
                inFlightGasCount = Math.max(0, inFlightGasCount - 1);
            }
        }

        if (hydratedFromRemote) {
            rawSet(PM_STORAGE_KEY, JSON.stringify(pmPlans));
            if (typeof refreshPmAllViews === 'function') refreshPmAllViews();
        }
        if (allOk && pendingTouchedGroupsSet.size === 0) {
            if (targetSeq > ackedPmSyncSeq) ackedPmSyncSeq = targetSeq;
            hasPendingPmCloudSync = ackedPmSyncSeq < pendingPmSyncSeq;
            Core?.invalidateSheetCaches?.();
        }
        return allOk;
    }

    async function savePmPlansAndSync(pushCloud = true, touchedGroupsOpt = null) {
        rememberActiveAuthForLoggedOutAlerts();
        pmPlans = prunePmPlansArray(pmPlans);
        rawSet(PM_STORAGE_KEY, JSON.stringify(pmPlans));
        try {
            Object.keys(sessionStorage).forEach(k => {
                if (k.startsWith('pea_pub_plans_')) sessionStorage.removeItem(k);
            });
        } catch (e) {}

        const targetGroups = [];
        if (touchedGroupsOpt) {
            (Array.isArray(touchedGroupsOpt) ? touchedGroupsOpt : Array.from(touchedGroupsOpt)).forEach(g => {
                const ng = normPmGrpRaw(g);
                if (ng && !targetGroups.includes(ng)) targetGroups.push(ng);
            });
        }
        if (targetGroups.length === 0 && !isPmAdminGlobalScope()) {
            targetGroups.push(getActivePmGroup());
        }

        const isEmbed = Boolean(Core && Core.isEmbeddedIframe);
        broadcastPmLocalInstant(isEmbed && pushCloud, targetGroups);

        isSyncingPmInternal = true;
        try {
            const locMapScope = !isPmAdminGlobalScope() ? getActivePmGroup() : null;
            const syncedLocMap = writePmShardsIntoLocMap(safeGetLocMap(), locMapScope);
            if (Core?.unlockCloudWrite) Core.unlockCloudWrite(20000);
            rawSet('elec_tech_locations_map', JSON.stringify(syncedLocMap));
        } finally { isSyncingPmInternal = false; }

        if (typeof refreshPmAllViews === 'function') refreshPmAllViews();
        checkAndTriggerScheduledPmAlerts(false);

        if (pushCloud && !isEmbed) {
            const targetSeq = ++pendingPmSyncSeq;
            targetGroups.forEach(g => pendingTouchedGroupsSet.add(g));
            hasPendingPmCloudSync = true;
            if (Core?.unlockCloudWrite) Core.unlockCloudWrite(20000);

            if (fallbackCloudTimer) clearTimeout(fallbackCloudTimer);
            const runFallbackCheck = async (attempt = 0) => {
                if ((ackedPmSyncSeq >= targetSeq && pendingTouchedGroupsSet.size === 0) || !hasPendingPmCloudSync || !navigator.onLine) return;
                if (inFlightGasCount > 0 && attempt < 3) {
                    fallbackCloudTimer = setTimeout(() => runFallbackCheck(attempt + 1), 2200);
                    return;
                }
                const remainGroups = pendingTouchedGroupsSet.size > 0 ? Array.from(pendingTouchedGroupsSet) : targetGroups;
                const ok = await pushPmShardsDirectToGroups(remainGroups, targetSeq);
                if (!ok && attempt < 4) {
                    fallbackCloudTimer = setTimeout(() => runFallbackCheck(attempt + 1), 5500);
                }
            };

            // หากแอดมินอยู่ในมุมมองรวมทุกสาขา หรือหน้าเพจไม่มีฟังก์ชันซิงค์หลัก ให้ยิงตรงเข้า Worker Node ของสาขาที่แก้ไขทันที พร้อม Retry อัตโนมัติ
            const hasHostPushFn = typeof window.pushAllJobsToCloud === 'function' || typeof window.syncJobsWithFieldPage === 'function';
            if (isPmAdminGlobalScope() || !hasHostPushFn) {
                const directOk = await pushPmShardsDirectToGroups(targetGroups.length ? targetGroups : Array.from(pendingTouchedGroupsSet), targetSeq);
                if (!directOk) {
                    fallbackCloudTimer = setTimeout(() => runFallbackCheck(1), 5500);
                }
                return;
            }

            if (typeof window.pushAllJobsToCloud === 'function') {
                window.pushAllJobsToCloud(true);
            } else if (typeof window.syncJobsWithFieldPage === 'function') {
                window.syncJobsWithFieldPage();
            }

            fallbackCloudTimer = setTimeout(() => runFallbackCheck(0), 4200);
        }
    }

    function syncPmPlansFromLocationsMap() {
        if (isSyncingPmInternal) return false;
        const locMap = safeGetLocMap(), incomingList = [];
        Object.keys(locMap).forEach(k => {
            if (k.startsWith(PM_LOC_PREFIX)) {
                if (locMap[k]?.pmInlinePhotosMap) {
                    ingestIncomingPmInlinePhotosMap(locMap[k].pmInlinePhotosMap);
                }
                if (locMap[k]?.pmPlansMap) {
                    Object.values(locMap[k].pmPlansMap).forEach(item => { if (item?.id) incomingList.push(item); });
                }
            }
        });
        return mergeIncomingPmItems(incomingList);
    }

    function getVirtualScadaDueItems() {
        if (!showScadaDuePins) return [];
        try {
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const isGlobal = isPmAdminGlobalScope();
            const activeGrp = getActivePmGroup();
            return pins.map(p => {
                if (!p?.id || !p.dueDate) return null;
                const cleanDueIso = normalizePmDateIso(p.dueDate);
                if (!cleanDueIso) return null;
                const delIso = delMap[p.id];
                if (delIso) {
                    const delMs = new Date(delIso).getTime() || 0;
                    const updMs = new Date(p.updatedAt || 0).getTime() || 0;
                    if (delMs <= 0 || updMs <= delMs) return null;
                }
                const pinGrp = normPmGrp(p.ownerGroup || 'กฟส.บึง');
                if (!isGlobal && pinGrp !== activeGrp) return null;
                const pLat = parseFloat(p.lat), pLon = parseFloat(p.lon);
                const hasPinCoord = !isNaN(pLat) && !isNaN(pLon) && Math.abs(pLat) <= 90 && Math.abs(pLon) <= 180;
                return {
                    id: 'scada_due_' + p.id, isScadaPinDue: true, linkedPinId: p.id, photoIds: [], pubPlaces: '',
                    title: `ครบกำหนดหมุด: ${p.name}`, category: 'scada', pinColor: 'auto',
                    alertMode: 'standard', customAlertTimes: [],
                    date: cleanDueIso, timeSlot: '08.30 น.', notifyDaysBefore: 3,
                    equipCode: p.name || '', feeder: p.scadaNode?.fd || '', note: p.note || 'ตั้งเตือนวันครบกำหนดจากผังอุปกรณ์ไฟฟ้า',
                    lat: hasPinCoord ? pLat : null, lon: hasPinCoord ? pLon : null,
                    gpsLink: hasPinCoord ? `https://www.google.com/maps?q=${pLat.toFixed(6)},${pLon.toFixed(6)}` : '',
                    ownerGroup: pinGrp, status: 'pending'
                };
            }).filter(Boolean);
        } catch (e) { return []; }
    }

    function getAllVisibleCalendarItems() {
        loadPmPlansFromStorage();
        return [...pmPlans.filter(canSeePmPlan), ...getVirtualScadaDueItems()].sort((a, b) =>
            (a.status !== b.status ? (a.status === 'done' ? 1 : -1) : 0) ||
            String(a.date || '').localeCompare(String(b.date || '')) || String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''))
        );
    }

    function getPlottablePmMapPins(forExternalMap = true) {
        const todayIso = getTodayIso();
        return getAllVisibleCalendarItems().filter(item => {
            if ((item.isScadaPinDue && forExternalMap) || item.status === 'done') return false;
            if (!normalizeValidPmLatLonPairSync(item.lat, item.lon)) return false;
            return pmMapFilterMode === 'alert' ? calcDaysUntil(item.date, todayIso) <= Number(item.notifyDaysBefore ?? 3) : true;
        });
    }

    function getActiveCalendarMapPinItems() {
        return getAllVisibleCalendarItems().filter(item =>
            item.status !== 'done' && Boolean(normalizeValidPmLatLonPairSync(item.lat, item.lon))
        );
    }

    // ========================================================================
    // 3. เอนจินแจ้งเตือนรายแผนงาน (เวลาไทย GMT+7 + ซิงค์ Ack แยกสาขาเจ้าของแผนงาน)
    // ========================================================================
    function getAlertCandidatesForToday() {
        const todayIso = getTodayIso();
        return getAllVisibleCalendarItems()
            .filter(item => item.status !== 'done' && item.date)
            .map(item => {
                const daysLeft = calcDaysUntil(item.date, todayIso);
                const warnDays = Number(item.notifyDaysBefore ?? 3);
                const alertLevel = daysLeft < 0 ? 'overdue' : (daysLeft === 0 ? 'today' : (daysLeft <= warnDays ? 'upcoming' : null));
                return alertLevel ? { ...item, daysLeft, alertLevel } : null;
            })
            .filter(Boolean)
            .sort((a, b) => a.daysLeft - b.daysLeft);
    }

    function getAckLogMap() { try { return JSON.parse(rawGet(PM_ACK_LOG_KEY) || '{}'); } catch (e) { return {}; } }
    function getDailyAckBucketKey(dateIso = getTodayIso(), groupOpt = null) {
        const who = (rawGet('elec_app_current_user') || rawGet(PM_LAST_USER_KEY) || 'station').trim();
        const grp = normPmGrp(groupOpt || getActivePmGroup());
        return `${who}__${grp}__${dateIso}`;
    }
    function getEffectiveAckedSetForDate(dateIso = getTodayIso(), groupOpt = null) {
        const ackMap = getAckLogMap();
        const grp = normPmGrp(groupOpt || getActivePmGroup());
        return new Set([
            ...(ackMap[getDailyAckBucketKey(dateIso, grp)] || []),
            ...(ackMap[`__GRP__${grp}__${dateIso}`] || [])
        ]);
    }

    function hasAnyUnackedActiveAlertNow() {
        const candidates = getAlertCandidatesForToday();
        if (candidates.length === 0) return false;
        const bkk = getBangkokNowParts(Date.now());
        const curMin = bkk.hours * 60 + bkk.minutes, todayIso = bkk.isoDate;
        return candidates.some(item => {
            const cfg = getPlanEffectiveAlertConfig(item);
            if (cfg.mode === 'off' || cfg.allTimes.length === 0) return false;
            const ackedSet = getEffectiveAckedSetForDate(todayIso, item.ownerGroup);
            return cfg.allTimes.some(t => timeHHMMToMinutes(t) <= curMin && !isSlotBeforePlanBaseline(item, todayIso, t) && !ackedSet.has(`${item.id}@${t}`));
        });
    }

    function preAckPastSlotsForPlanToday(planObj) {
        if (!planObj?.id) return;
        const bkk = getBangkokNowParts(Date.now());
        const curMin = bkk.hours * 60 + bkk.minutes, todayIso = bkk.isoDate;
        const pastSlots = getPlanEffectiveAlertConfig(planObj).allTimes.filter(t => timeHHMMToMinutes(t) < curMin);
        if (pastSlots.length === 0) return;
        const planGrp = normPmGrp(planObj.ownerGroup || getActivePmGroup());
        const ackMap = getAckLogMap(), bKey = getDailyAckBucketKey(todayIso, planGrp), gKey = `__GRP__${planGrp}__${todayIso}`;
        const setB = new Set(ackMap[bKey] || []), setG = new Set(ackMap[gKey] || []);
        pastSlots.forEach(t => { const tok = `${planObj.id}@${t}`; setB.add(tok); setG.add(tok); firedAlertTokensInSession.add(`${todayIso}__${tok}`); });
        ackMap[bKey] = Array.from(setB); ackMap[gKey] = Array.from(setG);
        rawSet(PM_ACK_LOG_KEY, JSON.stringify(ackMap));
    }

    function pruneAckLogMapByDatePm(ackMapObj, todayIsoStr) {
        const out = {};
        const todayStartMs = parseIsoToMidnightMs(todayIsoStr);
        const entries = [];
        Object.keys(ackMapObj || {}).forEach(k => {
            const val = ackMapObj[k];
            if (!Array.isArray(val)) return;
            const m = k.match(/__(\d{4}-\d{2}-\d{2})$/);
            const dIso = m ? normalizePmDateIso(m[1]) : '';
            if (dIso && !isNaN(todayStartMs)) {
                const kStartMs = parseIsoToMidnightMs(dIso);
                if (!isNaN(kStartMs) && Math.round((todayStartMs - kStartMs) / 86400000) > 14) return;
            }
            entries.push({ k, dIso: dIso || '0000-00-00', val });
        });
        if (entries.length > 400) {
            entries.sort((a, b) => a.dIso.localeCompare(b.dIso));
            entries.splice(0, entries.length - 400);
        }
        entries.forEach(e => { out[e.k] = e.val; });
        return out;
    }

    function acknowledgeCurrentPmAlertRound() {
        const realTodayIso = getTodayIso(), ackDateIso = lastActivePopupDateIso || realTodayIso, ackMap = getAckLogMap();
        lastActivePopupAckTokens.forEach(entry => {
            const tok = typeof entry === 'string' ? entry : entry?.tok;
            const grp = normPmGrp((typeof entry === 'object' && entry?.grp) ? entry.grp : getActivePmGroup());
            if (!tok) return;
            const bKey = getDailyAckBucketKey(ackDateIso, grp), gKey = `__GRP__${grp}__${ackDateIso}`;
            const setB = new Set(ackMap[bKey] || []), setG = new Set(ackMap[gKey] || []);
            setB.add(tok); setG.add(tok);
            ackMap[bKey] = Array.from(setB);
            ackMap[gKey] = Array.from(setG);
            firedAlertTokensInSession.add(`${ackDateIso}__${tok}`);
        });
        const prunedAckMap = pruneAckLogMapByDatePm(ackMap, realTodayIso);
        isPopupOpenedByForcePreview = false; lastActivePopupDateIso = '';
        document.getElementById('pmAlertPopupModal')?.classList.add('hidden');
        rawSet(PM_ACK_LOG_KEY, JSON.stringify(prunedAckMap));
        safeToast('✅ รับทราบการแจ้งเตือนแผนงานรอบนี้แล้ว (หยุดเสียงเตือนซ้ำ)');
        if (ackDateIso !== realTodayIso) setTimeout(() => checkAndTriggerScheduledPmAlerts(false), 150);
    }

    let sharedPmAudioCtx = null;
    function hasBrowserUserGesturePm() {
        try {
            if (navigator && navigator.userActivation) {
                return Boolean(navigator.userActivation.hasBeenActive);
            }
        } catch (e) {}
        return true;
    }
    function schedulePmChimeOscillators(ctx, isRepeatWave) {
        if (!ctx || ctx.state !== 'running') return;
        const baseT = ctx.currentTime + 0.02, notes = isRepeatWave ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5] : [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator(), gain = ctx.createGain(), startT = baseT + idx * 0.14;
            osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, startT);
            gain.gain.setValueAtTime(0.18, startT); gain.gain.exponentialRampToValueAtTime(0.001, startT + 0.28);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
            osc.start(startT); osc.stop(startT + 0.28);
        });
    }
    function ensurePmAudioUnlocked(fromGesture = false) {
        if (Core && Core.isEmbeddedIframe) return null;
        const gestureReady = Boolean(fromGesture && (typeof fromGesture === 'boolean' || typeof fromGesture === 'object')) || hasBrowserUserGesturePm();
        if (!gestureReady && !sharedPmAudioCtx) return null;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!sharedPmAudioCtx || sharedPmAudioCtx.state === 'closed') sharedPmAudioCtx = new AudioCtx();
            if (sharedPmAudioCtx.state === 'suspended' && gestureReady) sharedPmAudioCtx.resume().catch(() => {});
            if (sharedPmAudioCtx.state === 'running') ['pointerdown', 'touchstart', 'keydown', 'click'].forEach(ev => window.removeEventListener(ev, ensurePmAudioUnlocked));
            return sharedPmAudioCtx;
        } catch (e) { return null; }
    }
    if (!(Core && Core.isEmbeddedIframe)) ['pointerdown', 'touchstart', 'keydown', 'click'].forEach(ev => window.addEventListener(ev, ensurePmAudioUnlocked, { passive: true }));

    function nextPmUpdatedIso(prevIso, extraOffsetMs = 200) {
        const prevMs = prevIso ? (new Date(prevIso).getTime() || 0) : 0;
        return new Date(Math.max(Date.now(), prevMs > 0 ? prevMs + extraOffsetMs : 0)).toISOString();
    }

    function playPmAlertChime(isRepeatWave = false) {
        if (!isPmSoundEnabled || (Core && Core.isEmbeddedIframe)) return;
        try {
            const canAct = hasBrowserUserGesturePm();
            if (canAct && typeof navigator.vibrate === 'function') {
                navigator.vibrate(isRepeatWave ? [250, 100, 250, 100, 320] : [220, 100, 220]);
            }
            const ctx = ensurePmAudioUnlocked(false);
            if (!ctx) return;
            if (ctx.state === 'running') {
                schedulePmChimeOscillators(ctx, isRepeatWave);
            } else if (ctx.state === 'suspended' && canAct) {
                ctx.resume().then(() => {
                    if (ctx.state === 'running') schedulePmChimeOscillators(ctx, isRepeatWave);
                }).catch(() => {});
            }
        } catch (e) {}
    }

    async function fireCornerSystemNotification(roundTitle, list, tagSuffix) {
        if ((Core && Core.isEmbeddedIframe) || !('Notification' in window) || Notification.permission !== 'granted') return;
        const opts = {
            body: `🏢 ${getActivePmScopeLabel()}: แจ้งเตือน ${list.length} งาน\n• ${list.slice(0, 2).map(c => `${c.title}${c.latestSlot ? ` (${c.latestSlot} น.)` : ''}`).join('\n• ')}`,
            tag: 'pea-pm-alert-' + tagSuffix, renotify: true, requireInteraction: true
        };
        try { const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null; if (reg?.showNotification) return await reg.showNotification(roundTitle, opts); } catch (e) {}
        try { const n = new Notification(roundTitle, opts); n.onclick = () => { window.focus(); if (isUserCurrentlyLoggedIn() && typeof _safeOpenPmCalendarModal === 'function') _safeOpenPmCalendarModal(); n.close(); }; } catch (e) {}
    }

    function checkAndTriggerScheduledPmAlerts(forceShow = false) {
        rememberActiveAuthForLoggedOutAlerts();
        if ((Core && Core.isEmbeddedIframe) || !hasRememberedPmSession()) return;
        const bkk = getBangkokNowParts(Date.now());
        const curMin = bkk.hours * 60 + bkk.minutes, todayIso = bkk.isoDate;
        if (lastActivePopupDateIso && lastActivePopupDateIso !== todayIso && !isPopupOpenedByForcePreview) {
            lastActivePopupDateIso = ''; lastActivePopupAckTokens = [];
            document.getElementById('pmAlertPopupModal')?.classList.add('hidden');
        }
        const allCandidates = getAlertCandidatesForToday();
        if (typeof updatePmHeaderBadgesAndStrip === 'function' && isUserCurrentlyLoggedIn()) updatePmHeaderBadgesAndStrip(allCandidates);
        if (allCandidates.length === 0) return;

        const curMinKey = `${todayIso}_${bkk.hhmm}`;
        const triggeredItems = [], tokensToAck = [], newlyFiredSlots = [], allUnackedSlots = [];
        let hasNewlyReachedSlot = false;

        allCandidates.forEach(item => {
            const cfg = getPlanEffectiveAlertConfig(item);
            if (!forceShow && (cfg.mode === 'off' || cfg.allTimes.length === 0)) return;
            const itemGrp = normPmGrp(item.ownerGroup || getActivePmGroup());
            const ackedSet = getEffectiveAckedSetForDate(todayIso, itemGrp);
            const reached = cfg.allTimes.filter(t => timeHHMMToMinutes(t) <= curMin && (forceShow || !isSlotBeforePlanBaseline(item, todayIso, t)));
            const unacked = reached.filter(t => !ackedSet.has(`${item.id}@${t}`));
            if (forceShow || unacked.length > 0) {
                unacked.forEach(t => {
                    allUnackedSlots.push(t);
                    const sessionKey = `${todayIso}__${item.id}@${t}`;
                    if (!firedAlertTokensInSession.has(sessionKey)) { firedAlertTokensInSession.add(sessionKey); hasNewlyReachedSlot = true; newlyFiredSlots.push(t); }
                });
                reached.forEach(t => tokensToAck.push({ tok: `${item.id}@${t}`, grp: itemGrp }));
                triggeredItems.push({ ...item, latestSlot: unacked[unacked.length - 1] || reached[reached.length - 1] || cfg.allTimes[0] || '' });
            }
        });

        if (triggeredItems.length === 0) return;
        const shouldRepeatThisMinute = isPmRepeatEveryMin && (allUnackedSlots.length > 0) && (lastRepeatAlertMinuteKey !== curMinKey);
        if (!forceShow && !hasNewlyReachedSlot && !shouldRepeatThisMinute) return;

        isPopupOpenedByForcePreview = Boolean(forceShow && !hasNewlyReachedSlot && allUnackedSlots.length === 0);
        lastRepeatAlertMinuteKey = curMinKey; lastActivePopupAckTokens = tokensToAck; lastActivePopupDateIso = todayIso;

        const isRepeatWave = !forceShow && !hasNewlyReachedSlot && shouldRepeatThisMinute;
        const sortedNew = normalizeCustomTimesArray(newlyFiredSlots), sortedUnacked = normalizeCustomTimesArray(allUnackedSlots);
        const topSlot = sortedNew[sortedNew.length - 1] || sortedUnacked[sortedUnacked.length - 1] || triggeredItems[0]?.latestSlot || '';
        const baseRoundTitle = topSlot === '00:00' ? '🌙 แจ้งเตือนแผนงานบำรุงรักษารอบเที่ยงคืน (00.00 น.)'
            : (topSlot === '07:00' ? '🌅 แจ้งเตือนแผนงานบำรุงรักษารอบเช้า (07.00 น.)' : (topSlot ? `⏰ แจ้งเตือนตามเวลาแผนงาน (${topSlot} น.)` : '🔔 แจ้งเตือนแผนงานบำรุงรักษา (PM)'));
        const roundTitle = isRepeatWave ? `🔁 [เตือนซ้ำ] ${baseRoundTitle}` : baseRoundTitle;

        playPmAlertChime(isRepeatWave);
        fireCornerSystemNotification(roundTitle, triggeredItems, `${todayIso}_${topSlot || 'pm'}`);
        if (typeof showPmAlertSummaryModal === 'function') showPmAlertSummaryModal(roundTitle, triggeredItems);
    }
    // ===== จบพาทที่ 2 / 6 ของไฟล์ pm-calendar.js (v7.8) =====
        // ===== เริ่มพาทที่ 3 / 6 ของไฟล์ pm-calendar.js (v7.8 — วางต่อจากพาทที่ 2 / 6) =====
    // ========================================================================
    // 4. สไตล์ชีต, แถบเครื่องมือผัง SCADA, แบนเนอร์หน้าช่าง & บอลลูนหมุดพร้อมปุ่มโพสต์ FB/LINE
    // ========================================================================
    let isQuickInlineBoxVisible = false;
    let desktopModalWidthMode = '80vw';

    function injectPmCalendarStyles() {
        if (document.getElementById('peaPmCalendarStyles')) return;
        const st = document.createElement('style');
        st.id = 'peaPmCalendarStyles';
        st.textContent = `
            #toast { z-index: 1500 !important; }
            #customAlertModal, #customConfirmModal, #customPromptModal { z-index: 1480 !important; }
            #pmCalendarModal h3 { flex-wrap: wrap !important; row-gap: 0.25rem !important; }
            #pmHeaderGroupBadge { white-space: nowrap !important; flex-shrink: 0 !important; }
            .pm-day-cell { min-height: 60px; transition: all 0.15s ease; }

            /* ขยายหน้าปฏิทินและฟอร์มแผน PM เต็มจอมือถือชิดขอบ 100% (ไร้ขอบมืดรอบนอก) */
            @media (max-width: 639px) {
                #pmCalendarModal,
                #pmPlanFormModal {
                    padding: 0 !important;
                    align-items: stretch !important;
                }
                #pmCalendarModal .pm-calendar-dialog,
                #pmPlanFormModal > div {
                    width: 100% !important;
                    max-width: 100% !important;
                    height: 100vh !important;
                    height: 100dvh !important;
                    max-height: 100vh !important;
                    max-height: 100dvh !important;
                    border-radius: 0 !important;
                    border: 0 !important;
                    box-shadow: none !important;
                }
                #pmCalendarModal .pm-calendar-dialog > div:first-child,
                #pmPlanFormModal > div > div:first-child {
                    padding-top: max(0.75rem, env(safe-area-inset-top)) !important;
                    padding-left: 0.85rem !important;
                    padding-right: 0.85rem !important;
                }
                #pmPlanFormModal > div > div:last-child {
                    padding-bottom: max(0.75rem, env(safe-area-inset-bottom)) !important;
                }
                #pmCalendarModal .pm-desktop-split {
                    padding: 0 0 max(0.75rem, env(safe-area-inset-bottom)) 0 !important;
                    gap: 0.5rem !important;
                }
                #pmCalendarModal .pm-desktop-split > div {
                    border-radius: 0 !important;
                    border-left: 0 !important;
                    border-right: 0 !important;
                    padding: 0.75rem 0.6rem !important;
                    box-shadow: none !important;
                }
                #pmSelectedDayTasksContainer {
                    max-height: none !important;
                    overflow-y: visible !important;
                }
            }

            @media (min-width: 640px) {
                .pm-day-cell { min-height: 76px; }
                #pmPlanFormModal > div { max-width: 42rem !important; }
            }
            @media (min-width: 1024px) {
                #pmCalendarModal .pm-calendar-dialog { width: var(--pm-desktop-w, 80vw) !important; max-width: var(--pm-desktop-w, 80vw) !important; min-height: 86dvh; }
                #pmCalendarModal .pm-desktop-split { grid-template-columns: minmax(0, 65fr) minmax(0, 35fr) !important; }
                #pmPlanFormModal > div { width: min(90vw, 1180px) !important; max-width: min(90vw, 1180px) !important; max-height: 94dvh !important; }
                .pm-day-cell { min-height: 94px; padding: 6px !important; }
            }
            #pmPlanFormModal > div > div:first-child,
            #pmPlanFormModal > div > div:last-child {
                flex-shrink: 0 !important;
            }
            #pmPlanFormScrollBody {
                flex: 1 1 0% !important;
                min-height: 0 !important;
                overflow-y: auto !important;
                -webkit-overflow-scrolling: touch;
            }
            #pmPlanFormModal #pmNoteInput {
                display: block !important;
                width: 100% !important;
                min-width: 100% !important;
                min-height: 120px !important;
                font-size: 14px !important;
                line-height: 1.65 !important;
                font-weight: 500 !important;
                color: #0f172a !important;
                -webkit-text-fill-color: #0f172a !important;
                background-color: #ffffff !important;
                border: 1.5px solid #cbd5e1 !important;
                border-radius: 0.75rem !important;
                padding: 0.65rem 0.85rem !important;
                resize: vertical !important;
                overflow-y: auto !important;
                box-sizing: border-box !important;
            }
            #pmPlanFormModal #pmNoteInput::placeholder {
                color: #94a3b8 !important;
                -webkit-text-fill-color: #94a3b8 !important;
                opacity: 1 !important;
            }
            #pmPlanFormModal #pmNoteInput:focus {
                border-color: #2563eb !important;
                box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16) !important;
                outline: none !important;
            }
            #pmPlanFormModal #pmScadaPicker22kV,
            #pmPlanFormModal #pmScadaPicker115kV {
                display: block !important;
                width: 100% !important;
                max-width: 100% !important;
                min-width: 0 !important;
                box-sizing: border-box !important;
                overflow: hidden !important;
                text-overflow: ellipsis !important;
                white-space: nowrap !important;
            }
            .pm-day-cell:hover { background-color: #f0f9ff; border-color: #60a5fa; }
            .pm-day-selected { background-color: #eff6ff !important; border-color: #2563eb !important; box-shadow: inset 0 0 0 1.5px #2563eb; }
            .pm-badge-pulse { animation: pmPulseGlow 1.8s infinite ease-in-out; }
            @keyframes pmPulseGlow { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
            .pm-plan-pin-wrap { position: relative; width: 34px; height: 40px; display: flex; flex-direction: column; align-items: center; }
            .leaflet-marker-icon.pm-plan-marker-zero { width: 0 !important; height: 0 !important; margin: 0 !important; background: transparent !important; border: 0 !important; pointer-events: none !important; overflow: visible !important; }
            .pm-plan-pin-wrap.pm-plan-pin-floating { position: absolute; z-index: 2; pointer-events: auto !important; cursor: pointer; user-select: none; -webkit-user-select: none; transition: transform 0.14s ease; }
            .pm-plan-pin-wrap.pm-plan-pin-floating:hover { transform: scale(1.07); }
            .pm-plan-pin-stem { position: absolute; z-index: 1; overflow: visible; pointer-events: none !important; }
            .pm-popup-operate-bar { background: #f0fdf4; border: 1px solid #86efac; border-radius: 0.65rem; padding: 6px 8px; margin-top: 4px; }
            .pm-popup-operate-title { font-size: 10.5px; font-weight: 800; color: #065f46; margin-bottom: 4px; line-height: 1.3; }
            .pm-popup-operate-list { display: flex; flex-wrap: wrap; gap: 4px; }
            .pm-popup-operate-chip { display: inline-flex; align-items: center; gap: 3px; padding: 3px 7px; border-radius: 0.5rem; font-size: 10.5px; font-weight: 800; border: 1px solid #0d9488; background: #ffffff; color: #0f766e; cursor: pointer; line-height: 1.25; box-shadow: 0 1px 2px rgba(15,23,42,0.08); transition: background 0.15s ease, color 0.15s ease; }
            .pm-popup-operate-chip:hover { background: #ccfbf1; color: #115e59; }
            .pm-popup-operate-chip.is-colocated { background: #0f766e; color: #ffffff; border-color: #115e59; }
            .pm-popup-operate-chip.is-colocated:hover { background: #115e59; }
            .pm-plan-pin-head { position: relative; z-index: 2; width: 30px; height: 30px; border-radius: 10px 10px 10px 3px; transform: rotate(-45deg); border: 2.5px solid #ffffff; box-shadow: 0 4px 10px rgba(15,23,42,0.45); display: flex; align-items: center; justify-content: center; }
            .pm-plan-pin-head > span { transform: rotate(45deg); font-size: 15px; line-height: 1; }
            .pm-plan-pin-date { position: absolute; top: -9px; right: -12px; z-index: 4; background: #0f172a; color: #fde047; border: 1.5px solid #ffffff; border-radius: 9999px; padding: 0 4px; font-size: 8.5px; font-weight: 800; line-height: 13px; white-space: nowrap; box-shadow: 0 2px 5px rgba(0,0,0,0.4); }
            .pm-plan-pin-cam { position: absolute; bottom: 5px; left: -5px; z-index: 4; background: #4f46e5; color: #ffffff; border: 1.5px solid #ffffff; border-radius: 9999px; width: 15px; height: 15px; font-size: 8.5px; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 4px rgba(0,0,0,0.35); }
            .pm-plan-pin-pulse { position: absolute; top: -3px; left: -1px; width: 36px; height: 36px; border-radius: 9999px; animation: pmPinRingWave 1.7s infinite ease-out; pointer-events: none; z-index: 1; }
            @keyframes pmPinRingWave { 0% { transform: scale(0.8); opacity: 0.9; } 100% { transform: scale(1.65); opacity: 0; } }
            .pm-plan-pin-moving .pm-plan-pin-head { box-shadow: 0 0 0 4px #22d3ee, 0 6px 14px rgba(0,0,0,0.5) !important; }
            .pm-plan-tooltip { background: rgba(15,23,42,0.93) !important; color: #f8fafc !important; border: 1.5px solid #818cf8 !important; border-radius: 0.5rem !important; padding: 2px 7px !important; font-family: 'Prompt',sans-serif !important; font-size: 10.5px !important; font-weight: 700 !important; }
            .pm-pin-drop-active-map { cursor: crosshair !important; }
            #labeledInteractiveMap.pm-pin-drop-active-map .leaflet-scadaUnifiedLinesPane-pane,
            #labeledInteractiveMap.pm-pin-drop-active-map .leaflet-scadaUnifiedLinesPane-pane *,
            #labeledInteractiveMap.pm-pin-drop-active-map .leaflet-overlay-pane svg,
            #labeledInteractiveMap.pm-pin-drop-active-map .leaflet-overlay-pane canvas,
            #repairJobsMapCanvas.pm-pin-drop-active-map .leaflet-overlay-pane svg,
            #repairJobsMapCanvas.pm-pin-drop-active-map .leaflet-overlay-pane canvas,
            #repairJobsLeafletMap.pm-pin-drop-active-map .leaflet-overlay-pane svg,
            #repairJobsLeafletMap.pm-pin-drop-active-map .leaflet-overlay-pane canvas { pointer-events: none !important; }
            body.role-viewer-readonly .pm-edit-only, body.scada-sim-active .pm-edit-only { display: none !important; }
        `;
        document.head.appendChild(st);
    }

    function setPmDesktopModalWidth(widthVal) {
        desktopModalWidthMode = widthVal || '80vw';
        const dlg = document.querySelector('#pmCalendarModal .pm-calendar-dialog');
        if (dlg) dlg.style.setProperty('--pm-desktop-w', desktopModalWidthMode);
        ['65vw', '80vw', '95vw'].forEach(w => {
            const btn = document.getElementById('pmDesktopWBtn-' + w);
            if (btn) btn.className = w === desktopModalWidthMode ? 'px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold text-[10px]' : 'px-2 py-0.5 rounded text-blue-100 hover:bg-white/15 font-semibold text-[10px]';
        });
        if (calendarLeftViewMode === 'map') setTimeout(() => calendarMapInstance?.invalidateSize(), 120);
    }

    function injectPmButtonsIntoScadaToolbar() {
        const scadaBar = document.getElementById('scadaControlToolbar');
        const rightGroup = scadaBar?.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child');
        if (!rightGroup) return;
        if (!document.getElementById('btnTogglePmMapPins')) {
            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button'; toggleBtn.id = 'btnTogglePmMapPins';
            toggleBtn.onclick = () => toggleShowPmPinsOnMaps();
            rightGroup.insertBefore(toggleBtn, rightGroup.firstChild);
        }
        if (!document.getElementById('btnDropNewPmPinOnScada')) {
            const dropBtn = document.createElement('button');
            dropBtn.type = 'button'; dropBtn.id = 'btnDropNewPmPinOnScada';
            dropBtn.onclick = () => togglePmPinDropMode(undefined, 'scada');
            rightGroup.insertBefore(dropBtn, document.getElementById('btnTogglePmMapPins').nextSibling);
        }
        ['btnToggleScadaDrawMode', 'btnToggleWireMoveMode', 'btnTogglePinMoveMode', 'btnToggleScadaSimMode'].forEach(id => {
            const b = document.getElementById(id);
            if (b && !b.__pmCancelBound) { b.__pmCancelBound = true; b.addEventListener('click', () => { if (pmPinDropModeActive || pmPinMoveTargetId) cancelPmMapInteractiveModes(); }); }
        });
        updateScadaToolbarPmButtonsUI();
    }

    function updateScadaToolbarPmButtonsUI() {
        const pinCount = getPlottablePmMapPins(true).length, toggleBtn = document.getElementById('btnTogglePmMapPins');
        if (toggleBtn) {
            const nextToggleTxt = showPmPinsOnMaps ? `📅 หมุดแผน (${pinCount})` : '📅 หมุดแผน: ซ่อน';
            const nextToggleCls = showPmPinsOnMaps ? 'bg-indigo-700 hover:bg-indigo-600 text-indigo-100 border border-indigo-400/60 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition' : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-600 px-2.5 py-1 rounded-xl text-[11px] font-bold transition';
            if (toggleBtn.textContent !== nextToggleTxt) toggleBtn.textContent = nextToggleTxt;
            if (toggleBtn.className !== nextToggleCls) toggleBtn.className = nextToggleCls;
        }
        const dropBtn = document.getElementById('btnDropNewPmPinOnScada');
        if (dropBtn) {
            const nextDropDisp = canManagePmSchedule() ? '' : 'none';
            const nextDropTxt = pmPinDropModeActive ? '❌ ยกเลิกปักแผน' : '📍 ปักหมุดแผน';
            const nextDropCls = pmPinDropModeActive ? 'pm-edit-only bg-amber-400 text-slate-950 border border-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow animate-pulse' : 'pm-edit-only bg-indigo-500 hover:bg-indigo-400 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition';
            if (dropBtn.style.display !== nextDropDisp) dropBtn.style.display = nextDropDisp;
            if (dropBtn.textContent !== nextDropTxt) dropBtn.textContent = nextDropTxt;
            if (dropBtn.className !== nextDropCls) dropBtn.className = nextDropCls;
        }
    }

    function injectPmHeaderButtonsAndStrip() {
        const mainHeaderGrp = document.getElementById('mainHeaderActionBtns') ||
            document.querySelector('button[onclick="openBackupModal()"]')?.parentElement ||
            document.querySelector('#mainAppContent > div:not(#leftLogoPanel) > .bg-gradient-to-r .flex.items-center.gap-1\\.5.shrink-0');
        if (mainHeaderGrp) {
            let btn = document.getElementById('pmMainHeaderBtn');
            if (!btn) {
                btn = document.createElement('button');
                btn.type = 'button'; btn.id = 'pmMainHeaderBtn';
                btn.className = 'bg-indigo-500/95 hover:bg-indigo-600 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-indigo-300/50';
                btn.innerHTML = `📅 <span>ปฏิทินแผน PM</span><span id="pmMainAlertCountBadge" class="hidden bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-full">0</span>`;
            }
            btn.onclick = () => _safeOpenPmCalendarModal();
            if (btn.parentElement !== mainHeaderGrp) {
                const backupBtn = mainHeaderGrp.querySelector('button[onclick="openBackupModal()"]');
                if (backupBtn) mainHeaderGrp.insertBefore(btn, backupBtn); else mainHeaderGrp.appendChild(btn);
            }
        }
        const techHeaderGrp = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
        if (techHeaderGrp && !document.getElementById('pmTechHeaderBtn')) {
            const btn = document.createElement('button');
            btn.type = 'button'; btn.id = 'pmTechHeaderBtn'; btn.onclick = () => _safeOpenPmCalendarModal();
            btn.className = 'bg-indigo-500/90 hover:bg-indigo-600 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-indigo-300/40';
            btn.innerHTML = `📅 <span>แผน PM</span><span id="pmTechAlertCountBadge" class="hidden bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-full">0</span>`;
            techHeaderGrp.insertBefore(btn, techHeaderGrp.firstChild);
        }
        const jobCardsEl = document.getElementById('jobCardsContainer');
        if (jobCardsEl?.parentElement && !document.getElementById('pmTechQueueBannerWrap')) {
            const wrap = document.createElement('div');
            wrap.id = 'pmTechQueueBannerWrap'; wrap.className = 'hidden px-4 pt-2 pb-1';
            jobCardsEl.parentElement.insertBefore(wrap, document.getElementById('repairJobsMapWrapper') || document.getElementById('repairJobsMapSection') || jobCardsEl);
        }
        injectPmButtonsIntoScadaToolbar();
    }

    function togglePmTechStripCollapse() { isTechStripCollapsed = !isTechStripCollapsed; lastRenderedTechStripSig = ''; updatePmHeaderBadgesAndStrip(); }

    function updatePmHeaderBadgesAndStrip(preCandidates = null) {
        injectPmHeaderButtonsAndStrip();
        const candidates = preCandidates || getAlertCandidatesForToday(), urgentCnt = candidates.filter(c => c.daysLeft <= 0).length;
        ['pmMainAlertCountBadge', 'pmTechAlertCountBadge'].forEach(id => {
            const el = document.getElementById(id); if (!el) return;
            if (candidates.length > 0 && isUserCurrentlyLoggedIn()) { el.textContent = String(candidates.length); el.className = `${urgentCnt > 0 ? 'bg-rose-500 pm-badge-pulse' : 'bg-amber-400 text-slate-950'} text-[10px] font-extrabold px-1.5 rounded-full shadow`; el.classList.remove('hidden'); }
            else el.classList.add('hidden');
        });
        const stripWrap = document.getElementById('pmTechQueueBannerWrap'); if (!stripWrap) return;
        if (candidates.length === 0 || !isUserCurrentlyLoggedIn()) {
            if (!stripWrap.classList.contains('hidden') || stripWrap.innerHTML !== '') { stripWrap.classList.add('hidden'); stripWrap.innerHTML = ''; }
            lastRenderedTechStripSig = ''; return;
        }
        stripWrap.classList.remove('hidden');
        const allowDone = canCompletePmTask(), allowEditStrip = canManagePmSchedule();
        const isGlobal = isPmAdminGlobalScope();
        const rowsHtml = isTechStripCollapsed ? '' : `<div class="p-2.5 space-y-1.5 bg-white max-h-56 overflow-y-auto">${candidates.slice(0, 6).map(item => {
            const cat = getCategoryMeta(item.category), alCfg = getPlanEffectiveAlertConfig(item), safeId = escPmJsAttr(item.id), hasCoord = Boolean(normalizeValidPmLatLonPairSync(item.lat, item.lon)), hasNav = hasCoord || Boolean(resolvePmSummaryLocationUrl(item)), pCount = normalizePmPhotoIds(item).length;
            const grpTag = isGlobal ? `<span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded">🏢 ${safeEscHtml(normPmGrp(item.ownerGroup))}</span>` : '';
            const badge = item.daysLeft < 0 ? `<span class="bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-extrabold px-1.5 py-0.5 rounded">เลย ${Math.abs(item.daysLeft)} วัน</span>` : (item.daysLeft === 0 ? `<span class="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-1.5 py-0.5 rounded">📌 วันนี้</span>` : `<span class="bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold px-1.5 py-0.5 rounded">อีก ${item.daysLeft} วัน</span>`);
            const prepHtml = buildPmPrepStatusBadgesHtml(item, !item.isScadaPinDue && (allowEditStrip || allowDone));
            const equipStripHtml = buildPmEquipOutageDisplayHtml(item, { compact: true, showSimBtn: false });
            const hasScadaSim = hasAnyPmScadaOutageEquip(item);
            return `<div class="p-2 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"><div class="min-w-0 flex-1 space-y-1"><div class="flex items-center gap-1.5 flex-wrap">${grpTag}${badge}<span class="font-bold text-slate-800 truncate">${cat.icon} ${safeEscHtml(item.title)}</span><span class="text-[10px] text-indigo-700 font-semibold">${safeEscHtml(alCfg.badgeLabel)}</span></div>${prepHtml}${equipStripHtml}${pCount > 0 ? buildPmPhotoStripHtml(item, 'banner') : ''}</div><div class="flex items-center gap-1 shrink-0 flex-wrap">${hasScadaSim ? `<button type="button" onclick="openPmPlanInScadaSimulation('${safeId}')" class="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-2 py-1 rounded-lg text-[10px] font-extrabold">🧪 ผังจำลอง</button>` : ''}${pCount > 0 ? `<button type="button" onclick="openPmPhotoLightbox('${safeId}', 0)" class="bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 px-2 py-1 rounded-lg text-[10px] font-bold">🖼️ รูป (${pCount})</button>` : ''}${hasCoord ? `<button type="button" onclick="focusPmPlanPinOnMap('${safeId}')" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg text-[10px] font-bold">📍 ดูหมุด</button>` : ''}${hasNav ? `<button type="button" onclick="navigatePmPlanGps('${safeId}')" class="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">🗺️ นำทาง</button>` : ''}${(!item.isScadaPinDue && allowDone) ? `<button type="button" onclick="togglePmPlanCompleteStatus('${safeId}')" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded-lg text-[10px] font-bold">✅ เสร็จ</button>` : ''}</div></div>`;
        }).join('')}</div>`;
        const nextBannerHtml = `<div class="rounded-2xl border-2 border-indigo-400/80 overflow-hidden shadow-sm bg-white"><div class="bg-gradient-to-r from-indigo-900 via-blue-900 to-teal-800 px-3 py-2 text-white flex items-center justify-between gap-2"><div onclick="openPmCalendarModal()" class="cursor-pointer flex items-center gap-1.5 min-w-0 flex-1"><span>📅</span><span class="text-xs font-extrabold truncate">หมุดแผนบำรุงรักษา (PM): แจ้งเตือน ${candidates.length} รายการ</span></div><div class="flex items-center gap-1 shrink-0"><button type="button" onclick="openPmCalendarModal()" class="bg-white/20 hover:bg-white/30 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">ปฏิทิน/แมพ</button><button type="button" onclick="togglePmTechStripCollapse()" class="bg-white/15 hover:bg-white/25 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">${isTechStripCollapsed ? '🔽 ขยาย' : '🔼 ย่อ'}</button></div></div>${rowsHtml}</div>`;
        if (nextBannerHtml !== lastRenderedTechStripSig || stripWrap.innerHTML === '') { stripWrap.innerHTML = nextBannerHtml; lastRenderedTechStripSig = nextBannerHtml; }
    }

    // ========================================================================
    // 5. เอนจินวาด "หมุดแผนงาน" บนแผนที่ (พร้อมรูปตัวอย่างและปุ่มคัดลอกโพสต์แจ้งไฟดับ)
    // ========================================================================
    const PM_OFFSET_CANDIDATES = [
        { dx: 38, dy: 26 },
        { dx: -48, dy: 26 },
        { dx: 0, dy: 42 },
        { dx: 64, dy: 16 },
        { dx: -72, dy: 16 },
        { dx: 38, dy: 58 },
        { dx: -48, dy: 58 },
        { dx: 0, dy: 74 }
    ];

    let cachedMapScopeScadaPinsPm = {
        rawPinsStr: null,
        rawDelStr: null,
        liveArrayRef: null,
        scopeKey: '',
        result: []
    };

    function getAllMapScopeScadaPinsPm() {
        try {
            const isGlobal = isPmAdminGlobalScope();
            const activeGrp = getActivePmGroup();
            const scopeKey = isGlobal ? '__ALL__' : activeGrp;

            const scadaInternal = typeof window.__peascadaTestHooks?.getInternalState === 'function'
                ? window.__peascadaTestHooks.getInternalState()
                : null;
            if (scadaInternal && Array.isArray(scadaInternal.labeledPlaces) && scadaInternal.labeledPlaces.length > 0) {
                if (cachedMapScopeScadaPinsPm.liveArrayRef === scadaInternal.labeledPlaces && cachedMapScopeScadaPinsPm.scopeKey === scopeKey) {
                    return cachedMapScopeScadaPinsPm.result;
                }
                const filteredLive = scadaInternal.labeledPlaces.filter(p => {
                    if (!p?.id) return false;
                    const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                    if (isNaN(la) || isNaN(lo)) return false;
                    return isGlobal || normPmGrp(p.ownerGroup || 'กฟส.บึง') === activeGrp;
                });
                cachedMapScopeScadaPinsPm = {
                    rawPinsStr: null,
                    rawDelStr: null,
                    liveArrayRef: scadaInternal.labeledPlaces,
                    scopeKey,
                    result: filteredLive
                };
                return filteredLive;
            }

            const rawPinsStr = rawGet('elec_labeled_places_list') || '[]';
            const rawDelStr = rawGet('elec_deleted_labeled_places_map') || '{}';
            if (
                cachedMapScopeScadaPinsPm.liveArrayRef === null &&
                cachedMapScopeScadaPinsPm.rawPinsStr === rawPinsStr &&
                cachedMapScopeScadaPinsPm.rawDelStr === rawDelStr &&
                cachedMapScopeScadaPinsPm.scopeKey === scopeKey
            ) {
                return cachedMapScopeScadaPinsPm.result;
            }

            const pins = JSON.parse(rawPinsStr);
            const delMap = JSON.parse(rawDelStr);
            const filtered = pins.filter(p => {
                if (!p?.id) return false;
                const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                if (isNaN(la) || isNaN(lo)) return false;
                const delIso = delMap[p.id];
                if (delIso) {
                    const delMs = new Date(delIso).getTime() || 0;
                    const updMs = new Date(p.updatedAt || 0).getTime() || 0;
                    if (delMs <= 0 || updMs <= delMs) return false;
                }
                return isGlobal || normPmGrp(p.ownerGroup || 'กฟส.บึง') === activeGrp;
            });
            cachedMapScopeScadaPinsPm = {
                rawPinsStr,
                rawDelStr,
                liveArrayRef: null,
                scopeKey,
                result: filtered
            };
            return filtered;
        } catch (e) {
            return [];
        }
    }

    function calcRectOverlapAreaPm(a, b) {
        const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        if (ox <= 0) return 0;
        const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
        return oy > 0 ? ox * oy : 0;
    }

    function buildPmVisualBoxForOffsetPm(ptX, ptY, dx, dy) {
        if (dx === 0 && dy === 0) {
            return { minX: ptX - 19, maxX: ptX + 29, minY: ptY - 43, maxY: ptY + 6, cx: ptX, cy: ptY - 18 };
        }
        return {
            minX: ptX + dx - 19,
            maxX: ptX + dx + 29,
            minY: ptY + dy - 27,
            maxY: ptY + dy + 22,
            cx: ptX + dx,
            cy: ptY + dy
        };
    }

    function computePmMarkerPixelOffsets(pmItems, scadaPins, projectLatLonFn = null) {
        const offsetMap = new Map();
        const items = Array.isArray(pmItems) ? pmItems : [];
        if (!items.length) return offsetMap;
        const project = typeof projectLatLonFn === 'function'
            ? projectLatLonFn
            : (lat, lon) => ({ x: Number(lon) * 44965, y: -Number(lat) * 46058 });

        const scadaPts = (Array.isArray(scadaPins) ? scadaPins : []).map(p => {
            const la = parseFloat(p.lat), lo = parseFloat(p.lon);
            if (isNaN(la) || isNaN(lo)) return null;
            const pt = project(la, lo);
            if (!pt || !isFinite(pt.x) || !isFinite(pt.y)) return null;
            const rawT = String(p.scadaNode?.t || '').trim().toUpperCase();
            const rawNm = String(p.name || '').trim();
            const isUnnamedTap = rawT === 'TAP' && (!rawNm || /^(?:•\s*)?t-tap$/i.test(rawNm));
            return { id: String(p.id), x: pt.x, y: pt.y, lat: la, lon: lo, hasTopTooltip: !isUnnamedTap };
        }).filter(Boolean);

        const scadaById = new Map(scadaPts.map(s => [s.id, s]));
        const placedPmBoxes = [];

        const scoreBoxPenalty = (box) => {
            let penalty = 0;
            for (let i = 0; i < scadaPts.length; i++) {
                const s = scadaPts[i];
                if (Math.abs(box.cx - s.x) > 130 || Math.abs(box.cy - s.y) > 130) continue;
                const iconBox = { minX: s.x - 18, maxX: s.x + 18, minY: s.y - 14, maxY: s.y + 14 };
                const iconArea = calcRectOverlapAreaPm(box, iconBox);
                if (iconArea > 0) penalty += 10000 + iconArea;
                if (s.hasTopTooltip) {
                    const tipBox = { minX: s.x - 56, maxX: s.x + 56, minY: s.y - 48, maxY: s.y - 16 };
                    const tipArea = calcRectOverlapAreaPm(box, tipBox);
                    if (tipArea > 0) penalty += 2500 + tipArea;
                }
            }
            for (let j = 0; j < placedPmBoxes.length; j++) {
                const prevArea = calcRectOverlapAreaPm(box, placedPmBoxes[j]);
                if (prevArea > 0) penalty += 5000 + prevArea;
            }
            return penalty;
        };

        for (const item of items) {
            if (!item || !item.id) continue;
            const la = parseFloat(item.lat), lo = parseFloat(item.lon);
            if (isNaN(la) || isNaN(lo)) continue;
            const pt = project(la, lo);
            if (!pt || !isFinite(pt.x) || !isFinite(pt.y)) {
                offsetMap.set(String(item.id), { dx: 0, dy: 0 });
                continue;
            }

            const linkedScada = item.linkedPinId ? scadaById.get(String(item.linkedPinId)) : null;
            const forceOffsetForLinked = Boolean(linkedScada && Math.hypot(linkedScada.x - pt.x, linkedScada.y - pt.y) <= 28);

            let chosen = { dx: 0, dy: 0 };
            let chosenBox = buildPmVisualBoxForOffsetPm(pt.x, pt.y, 0, 0);
            const zeroPenalty = forceOffsetForLinked ? 10000 : scoreBoxPenalty(chosenBox);

            if (zeroPenalty > 0) {
                let bestPenalty = Infinity;
                for (let c = 0; c < PM_OFFSET_CANDIDATES.length; c++) {
                    const cand = PM_OFFSET_CANDIDATES[c];
                    const candBox = buildPmVisualBoxForOffsetPm(pt.x, pt.y, cand.dx, cand.dy);
                    const pen = scoreBoxPenalty(candBox);
                    if (pen < bestPenalty) {
                        bestPenalty = pen;
                        chosen = { dx: cand.dx, dy: cand.dy };
                        chosenBox = candBox;
                        if (pen === 0) break;
                    }
                }
            }

            placedPmBoxes.push(chosenBox);
            offsetMap.set(String(item.id), chosen);
        }
        return offsetMap;
    }

    function sanitizeScadaPinIdForFocusPm(rawId) {
        const s = String(rawId || '').trim();
        if (!s) return '';
        if (/^eqp_[A-Za-z0-9_-]{1,48}$/.test(s)) return s;
        if (/^[A-Za-z0-9_-]{1,36}$/.test(s)) return 'eqp_' + s;
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        const asciiPart = s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
        return `eqp_${asciiPart ? asciiPart + '_' : ''}${(h >>> 0).toString(36)}`;
    }

    function resolvePmRelatedOperateScadaPins(item) {
        if (!item) return [];
        const branchPins = getVisibleBranchScadaPinsPm(item.ownerGroup || getActivePmGroup());
        if (!branchPins.length) return [];
        const receivingFdMap = computePinReceivingFeederMapPm(branchPins);
        const byId = new Map();
        branchPins.forEach(p => {
            if (!p?.id) return;
            byId.set(String(p.id), p);
            const normPid = sanitizeScadaPinIdForFocusPm(p.id);
            if (normPid) byId.set(normPid, p);
        });
        const out = [];
        const seen = new Set();

        const pushEntry = (pin, isColocated = false) => {
            if (!pin || !pin.id) return;
            const normPid = sanitizeScadaPinIdForFocusPm(pin.id) || String(pin.id);
            if (seen.has(normPid)) return;
            const rawT = String(pin.scadaNode?.t || '').trim().toUpperCase();
            const rawNm = String(pin.name || '').trim();
            if (!isColocated && rawT === 'TAP' && (!rawNm || /^(?:•\s*)?t-tap$/i.test(rawNm))) return;
            seen.add(normPid);
            const code = getScadaPinDisplayCodePm(pin, branchPins, receivingFdMap) || rawNm || pin.id;
            const st = String(pin.scadaNode?.st || 'C').trim().toUpperCase();
            const statusDot = !pin.scadaNode ? '📍' : (st === 'O' ? '🔴' : (st === 'F' ? '⚠️' : '🟢'));
            out.push({ pin, pinId: normPid, code, statusDot, isColocated: Boolean(isColocated) });
        };

        if (item.linkedPinId) {
            const linkedMatch = byId.get(String(item.linkedPinId)) || byId.get(sanitizeScadaPinIdForFocusPm(item.linkedPinId));
            if (linkedMatch) pushEntry(linkedMatch, true);
        }

        const baseLat = parseFloat(item.lat), baseLon = parseFloat(item.lon);
        if (!isNaN(baseLat) && !isNaN(baseLon)) {
            const nearby = branchPins
                .map(p => {
                    const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                    if (isNaN(la) || isNaN(lo)) return null;
                    const dist = Math.hypot(la - baseLat, lo - baseLon);
                    return dist <= 0.00032 ? { p, dist } : null;
                })
                .filter(Boolean)
                .sort((a, b) => a.dist - b.dist);
            nearby.forEach(entry => pushEntry(entry.p, true));
        }

        const { groups22, groups115, legacyOnly } = getPlanEquipChains(item);
        [...groups22, ...groups115].forEach(g => {
            const matched = matchBranchScadaPinsByChainPm(branchPins, g.devices, g.pinIds, g.circuit);
            matched.forEach(p => { if (out.length < 8) pushEntry(p, false); });
        });
        if (!groups22.length && !groups115.length && legacyOnly) {
            matchBranchScadaPinsByChainPm(branchPins, legacyOnly, null, item.feeder || '').forEach(p => {
                if (out.length < 8) pushEntry(p, false);
            });
        }
        return out.slice(0, 8);
    }

    function openScadaEquipOperateFromPm(pinId, ev = null) {
        if (ev) {
            if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
            if (typeof ev.preventDefault === 'function') ev.preventDefault();
        }
        const cleanId = String(pinId || '').trim();
        if (!cleanId) return;
        if (!isUserCurrentlyLoggedIn()) { safeToast('🔐 กรุณาเข้าสู่ระบบก่อนสั่งการอุปกรณ์'); return; }
        isPopupOpenedByForcePreview = false;
        document.getElementById('pmAlertPopupModal')?.classList.add('hidden');
        closePmCalendarModal();
        const triggerFocusScadaPin = () => {
            if (typeof window.focusSinglePinOnMap !== 'function') return;
            const normId = sanitizeScadaPinIdForFocusPm(cleanId);
            window.focusSinglePinOnMap(normId || cleanId);
            if (normId && normId !== cleanId && !(scadaMapRef && scadaMapRef._popup && scadaMapRef.hasLayer(scadaMapRef._popup))) {
                window.focusSinglePinOnMap(cleanId);
            }
        };
        setTimeout(() => {
            scadaMapRef?.closePopup();
            const mapWrapEl = document.getElementById('labeledInteractiveMap');
            const needTabSwitch = typeof window.switchTechMainTab === 'function' && (!mapWrapEl || mapWrapEl.offsetParent === null);
            if (needTabSwitch) {
                window.switchTechMainTab('map');
                setTimeout(triggerFocusScadaPin, 180);
                return;
            }
            triggerFocusScadaPin();
        }, 25);
    }

    function buildPmPlanMarkerIcon(item, isMovingThis = false, offsetDx = 0, offsetDy = 0) {
        const vis = getPlanPinVisualTheme(item), daysLeft = calcDaysUntil(item.date, getTodayIso()), isUrgent = item.status !== 'done' && daysLeft <= 0;
        const hasPhotos = normalizePmPhotoIds(item).length > 0;
        const pulseHtml = isUrgent ? `<div class="pm-plan-pin-pulse" style="background:${daysLeft < 0 ? 'rgba(225,29,72,0.58)' : 'rgba(245,158,11,0.58)'};"></div>` : '';
        const camBadge = hasPhotos ? `<div class="pm-plan-pin-cam">📷</div>` : '';
        const dimStyle = item.status === 'done' ? 'opacity:0.55;filter:grayscale(0.5);' : '';
        if (isMovingThis) {
            return L.divIcon({
                className: 'pm-plan-pin-moving',
                html: `<div class="pm-plan-pin-wrap" style="${dimStyle}">${pulseHtml}<div class="pm-plan-pin-date">${safeEscHtml(formatThaiDayMonthShort(item.date))}</div>${camBadge}<div class="pm-plan-pin-head" style="background:${vis.grad};"><span>${vis.icon}</span></div></div>`,
                iconSize: [34, 40],
                iconAnchor: [17, 34],
                popupAnchor: [0, -32]
            });
        }
        const dx = Math.round(Number(offsetDx) || 0), dy = Math.round(Number(offsetDy) || 0);
        const hasOffset = dx !== 0 || dy !== 0;
        const wrapLeft = hasOffset ? (dx - 17) : -17;
        const wrapTop = hasOffset ? (dy - 18) : -34;
        let stemSvg = '';
        if (hasOffset) {
            const pad = 6;
            const minX = Math.min(0, dx) - pad, minY = Math.min(0, dy) - pad;
            const w = Math.abs(dx) + pad * 2, h = Math.abs(dy) + pad * 2;
            const x0 = 0 - minX, y0 = 0 - minY, x1 = dx - minX, y1 = dy - minY;
            const strokeHex = sanitizeCssColorPm(vis.hex, '#7c3aed');
            stemSvg = `<svg class="pm-plan-pin-stem" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="left:${minX}px;top:${minY}px;"><line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="#ffffff" stroke-width="3.2" stroke-dasharray="3 3" stroke-linecap="round" opacity="0.88"/><line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${strokeHex}" stroke-width="1.8" stroke-dasharray="3 3" stroke-linecap="round"/><circle cx="${x0}" cy="${y0}" r="3" fill="none" stroke="${strokeHex}" stroke-width="1.5" opacity="0.85"/></svg>`;
        }
        const popY = hasOffset ? (dy - 22) : -32;
        return L.divIcon({
            className: 'pm-plan-marker-zero',
            html: `${stemSvg}<div class="pm-plan-pin-wrap pm-plan-pin-floating" style="left:${wrapLeft}px;top:${wrapTop}px;${dimStyle}">${pulseHtml}<div class="pm-plan-pin-date">${safeEscHtml(formatThaiDayMonthShort(item.date))}</div>${camBadge}<div class="pm-plan-pin-head" style="background:${vis.grad};"><span>${vis.icon}</span></div></div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            popupAnchor: [dx, popY]
        });
    }

    function buildPmPlanPopupHtml(item) {
        const vis = getPlanPinVisualTheme(item), alCfg = getPlanEffectiveAlertConfig(item), daysLeft = calcDaysUntil(item.date, getTodayIso()), isDone = item.status === 'done', safeId = escPmJsAttr(item.id);
        const pCount = normalizePmPhotoIds(item).length;
        const ownerGrp = normPmGrp(item.ownerGroup || getActivePmGroup());
        const statusTag = isDone ? '<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">✅ เสร็จสิ้นแล้ว</span>' : (daysLeft < 0 ? `<span class="bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">🚨 เลยกำหนด ${Math.abs(daysLeft)} วัน</span>` : (daysLeft === 0 ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">📌 กำหนดวันนี้</span>' : `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-2 py-0.5 rounded-full">🗓️ อีก ${daysLeft} วัน</span>`));
        const allowEdit = !item.isScadaPinDue && canManagePmSchedule(), allowDone = !item.isScadaPinDue && canCompletePmTask();
        const prepPopupHtml = buildPmPrepStatusBadgesHtml(item, allowEdit || allowDone);
        const equipPopupHtml = buildPmEquipOutageDisplayHtml(item, { compact: false, showSimBtn: isUserCurrentlyLoggedIn() });
        const relatedScadaPins = (isUserCurrentlyLoggedIn() && typeof window.focusSinglePinOnMap === 'function')
            ? resolvePmRelatedOperateScadaPins(item)
            : [];
        const quickOperateHtml = relatedScadaPins.length > 0
            ? `<div class="pm-popup-operate-bar"><div class="pm-popup-operate-title">🎛️ กดสั่งการสวิตช์/อุปกรณ์ (Operate):</div><div class="pm-popup-operate-list">${relatedScadaPins.map(entry => `<button type="button" class="pm-popup-operate-chip ${entry.isColocated ? 'is-colocated' : ''}" onclick="openScadaEquipOperateFromPm('${escPmJsAttr(entry.pinId)}', event)" title="เปิดหน้าต่างสั่งการอุปกรณ์ ${safeEscHtml(entry.code)}">${entry.statusDot} ${entry.isColocated ? 'จุดนี้: ' : ''}${safeEscHtml(entry.code)}</button>`).join('')}</div></div>`
            : '';
        const photoStripHtml = pCount > 0 ? `<div class="pt-1">${buildPmPhotoStripHtml(item, 'popup')}</div>` : '';
        const pubZoneTag = (!isDone && ((item.pub && item.oz) || item.pubPlaces))
            ? `<div class="pt-0.5 space-y-1">${(item.pub && item.oz) ? '<div class="text-[10.5px] font-extrabold text-rose-600">📡 เปิดเรดาร์แจ้งดับไฟประชาชนแล้ว</div>' : ''}${item.pubPlaces ? `<div class="text-[10px] text-slate-600 bg-rose-50 border border-rose-200 rounded px-1.5 py-1">🏘️ <b>พื้นที่:</b> ${safeEscHtml(item.pubPlaces)}</div>` : ''}<button type="button" onclick="openPmPublicAnnounceModal('${safeId}')" style="background:#e11d48;color:#fff;padding:5px 8px;border-radius:8px;font-weight:800;font-size:10.5px;width:100%;">📢 คัดลอกโพสต์แจ้งไฟดับ (LINE / FB)</button></div>`
            : '';
        const lineBtnLabel = pCount > 0 ? `💬 ส่ง LINE + ${pCount} รูป` : '💬 แชร์ LINE';
        return `<div style="font-family:'Prompt',sans-serif;min-width:250px;" class="space-y-1.5 text-xs"><div class="flex items-center justify-between gap-1 flex-wrap"><span class="px-2 py-0.5 rounded text-white text-[10px] font-extrabold" style="background:${vis.hex}">${vis.icon} หมุดแผน PM (${safeEscHtml(ownerGrp)})</span>${statusTag}</div><div class="font-extrabold text-slate-900 text-sm break-words pt-0.5">${safeEscHtml(item.title)}</div>${prepPopupHtml}${quickOperateHtml}<div class="text-[11px] text-slate-600 space-y-1"><div>📅 <b>วันที่:</b> ${formatThaiDateFull(item.date)} (${safeEscHtml(item.timeSlot || '-')})</div><div>⏰ <b>เวลาเตือน:</b> <span class="text-indigo-700 font-bold">${safeEscHtml(alCfg.badgeLabel)}</span></div>${equipPopupHtml}${item.note ? `<div>📝 <b>รายละเอียด:</b> ${safeEscHtml(item.note)}</div>` : ''}${pubZoneTag}</div>${photoStripHtml}<div class="pt-1.5 border-t border-slate-200 grid grid-cols-2 gap-1"><button type="button" onclick="navigatePmPlanGps('${safeId}')" style="background:#2563eb;color:#fff;padding:5px 8px;border-radius:8px;font-weight:700;font-size:11px;">🗺️ นำทาง Maps</button><button type="button" onclick="shareSinglePmPlanToLine('${safeId}')" style="background:#00B900;color:#fff;padding:5px 8px;border-radius:8px;font-weight:700;font-size:11px;">${lineBtnLabel}</button>${allowDone ? `<button type="button" onclick="togglePmPlanCompleteStatus('${safeId}')" class="col-span-2" style="background:${isDone ? '#64748b' : '#059669'};color:#fff;padding:5px 8px;border-radius:8px;font-weight:800;font-size:11px;">${isDone ? '↩️ คืนสถานะรอดำเนินการ' : '✅ บันทึกดำเนินงานเสร็จสิ้น'}</button>` : ''}${allowEdit ? `<button type="button" onclick="openPmPlanFormModal('${safeId}')" style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:4px 8px;border-radius:8px;font-weight:700;font-size:10.5px;">✏️ แก้ไข/รูปภาพ</button><button type="button" onclick="startMovePmPlanPinOnMap('${safeId}')" style="background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;padding:4px 8px;border-radius:8px;font-weight:700;font-size:10.5px;">📍 ย้ายจุดหมุด</button>` : ''}</div></div>`;
    }

    function renderPmPinsOnTargetMap(mapInstance, layerGroup, storeObj, forExternalMap = true, zoomOnly = false) {
        if (!mapInstance || !layerGroup || typeof L === 'undefined') return;
        if (forExternalMap && !showPmPinsOnMaps) { layerGroup.clearLayers(); Object.keys(storeObj).forEach(k => delete storeObj[k]); return; }
        const items = forExternalMap ? getPlottablePmMapPins(true) : getActiveCalendarMapPinItems();
        const activeIds = new Set(), todayIso = getTodayIso();
        const isScadaTargetMap = Boolean(forExternalMap && mapInstance === scadaMapRef);
        const allScadaPins = isScadaTargetMap ? getAllMapScopeScadaPinsPm() : [];

        let useAvoidCull = false, vSouth = -90, vNorth = 90, vWest = -180, vEast = 180;
        if (isScadaTargetMap && typeof mapInstance.getBounds === 'function') {
            const rawB = mapInstance.getBounds();
            const padB = (rawB && typeof rawB.pad === 'function') ? rawB.pad(0.35) : rawB;
            if (padB && typeof padB.getSouth === 'function' && typeof padB.getNorth === 'function' && typeof padB.getWest === 'function' && typeof padB.getEast === 'function') {
                const s = Number(padB.getSouth()), n = Number(padB.getNorth()), w = Number(padB.getWest()), e = Number(padB.getEast());
                if (isFinite(s) && isFinite(n) && isFinite(w) && isFinite(e) && n > s && e >= w) {
                    useAvoidCull = true;
                    vSouth = s; vNorth = n; vWest = w; vEast = e;
                }
            }
        }

        const scadaPinsForAvoid = useAvoidCull
            ? allScadaPins.filter(p => {
                const la = Number(p.lat), lo = Number(p.lon);
                return la >= vSouth && la <= vNorth && lo >= vWest && lo <= vEast;
            })
            : allScadaPins;

        const itemsForAvoid = useAvoidCull
            ? items.filter(it => {
                const la = Number(it.lat), lo = Number(it.lon);
                return la >= vSouth && la <= vNorth && lo >= vWest && lo <= vEast;
            })
            : items;

        const canProjectPixels = Boolean(typeof mapInstance.latLngToLayerPoint === 'function' && (mapInstance.getContainer?.()?.clientWidth || 0) > 0);
        const projectFn = canProjectPixels
            ? (la, lo) => mapInstance.latLngToLayerPoint([la, lo])
            : null;
        const pixelOffsetsById = computePmMarkerPixelOffsets(itemsForAvoid, scadaPinsForAvoid, projectFn);

        items.forEach(item => {
            const baseLat = parseFloat(item.lat), baseLon = parseFloat(item.lon);
            if (isNaN(baseLat) || isNaN(baseLon)) return;
            activeIds.add(item.id);
            const existing = storeObj[item.id];
            const isMoving = (pmPinMoveTargetId === item.id) && canManagePmSchedule(), vis = getPlanPinVisualTheme(item);
            const fallbackOff = (useAvoidCull && existing && existing._pmLastOffset) ? existing._pmLastOffset : { dx: 0, dy: 0 };
            const off = isMoving ? { dx: 0, dy: 0 } : (pixelOffsetsById.get(String(item.id)) || fallbackOff);
            const hasOffset = off.dx !== 0 || off.dy !== 0;
            const tipOffsetPt = [off.dx, hasOffset ? (off.dy - 24) : -32];
            const zOffset = isMoving ? 950 : (isScadaTargetMap ? -120 : 760);
            const photoSig = normalizePmPhotoIds(item).join(',');
            const iconSig = `${item.status}|${item.date}|${vis.grad}|${vis.icon}|${calcDaysUntil(item.date, todayIso)}|${isMoving ? 1 : 0}|${photoSig}|${item.ownerGroup || ''}|${off.dx},${off.dy}`;

            if (existing && Boolean(existing._pmIsMoving) === isMoving) {
                const prevLL = existing.getLatLng();
                if (Math.abs(prevLL.lat - baseLat) > 1e-7 || Math.abs(prevLL.lng - baseLon) > 1e-7) existing.setLatLng([baseLat, baseLon]);
                if (existing.options?.zIndexOffset !== zOffset && typeof existing.setZIndexOffset === 'function') existing.setZIndexOffset(zOffset);
                existing._pmLastOffset = off;
                if (existing._pmIconSig !== iconSig) {
                    existing.setIcon(buildPmPlanMarkerIcon(item, isMoving, off.dx, off.dy));
                    existing._pmIconSig = iconSig;
                    const tp = existing.getTooltip?.();
                    if (tp) { tp.options.offset = L.point(tipOffsetPt[0], tipOffsetPt[1]); if (existing.isTooltipOpen?.()) tp.update?.(); }
                    if (existing.isPopupOpen?.()) existing.getPopup?.()?.update?.();
                }
                if (zoomOnly) return;
                const tipHtml = `${vis.icon} ${safeEscHtml(item.title)} (${formatThaiDayMonthShort(item.date)})`;
                const popupHtml = buildPmPlanPopupHtml(item);
                if (existing._pmTipHtml !== tipHtml) { existing.setTooltipContent(tipHtml); existing._pmTipHtml = tipHtml; }
                if (existing._pmPopupHtml !== popupHtml) { existing.setPopupContent(popupHtml); existing._pmPopupHtml = popupHtml; }
                return;
            }
            if (existing) { layerGroup.removeLayer(existing); delete storeObj[item.id]; }
            const tipHtml = `${vis.icon} ${safeEscHtml(item.title)} (${formatThaiDayMonthShort(item.date)})`;
            const popupHtml = buildPmPlanPopupHtml(item);
            const marker = L.marker([baseLat, baseLon], { icon: buildPmPlanMarkerIcon(item, isMoving, off.dx, off.dy), draggable: isMoving, zIndexOffset: zOffset });
            marker._pmIsMoving = isMoving; marker._pmIconSig = iconSig; marker._pmLastOffset = off; marker._pmTipHtml = tipHtml; marker._pmPopupHtml = popupHtml;
            marker.bindTooltip(tipHtml, { direction: 'top', offset: tipOffsetPt, className: 'pm-plan-tooltip' });
            marker.bindPopup(popupHtml);
            if (isMoving) marker.on('dragend', ev => { const ll = ev.target.getLatLng(); commitMovedPmPlanPinLocation(item.id, ll.lat, ll.lng); });
            marker.addTo(layerGroup); storeObj[item.id] = marker;
        });
        Object.keys(storeObj).forEach(id => { if (!activeIds.has(id)) { layerGroup.removeLayer(storeObj[id]); delete storeObj[id]; } });
    }

    function renderAllExternalPmMapLayers() {
        discoverExistingLeafletMaps(); injectPmButtonsIntoScadaToolbar(); updateScadaToolbarPmButtonsUI();
        if (scadaMapRef && scadaPmLayer) renderPmPinsOnTargetMap(scadaMapRef, scadaPmLayer, scadaPmMarkersById, true);
        if (repairMapRef && repairPmLayer) renderPmPinsOnTargetMap(repairMapRef, repairPmLayer, repairPmMarkersById, true);
        if (calendarMapInstance && calendarPmLayer) {
            renderPmPinsOnTargetMap(calendarMapInstance, calendarPmLayer, calendarPmMarkersById, false);
            if (typeof renderZonesOnCalendarEmbeddedMap === 'function') renderZonesOnCalendarEmbeddedMap();
        }
    }
    function toggleShowPmPinsOnMaps() { showPmPinsOnMaps = !showPmPinsOnMaps; rawSet(PM_SHOW_MAP_PINS_KEY, String(showPmPinsOnMaps)); renderAllExternalPmMapLayers(); safeToast(showPmPinsOnMaps ? '📅 แสดงหมุดแผนงานบนแผนที่แล้ว' : '🚫 ซ่อนหมุดแผนงานชั่วคราว'); }
    function cyclePmMapFilterMode() { pmMapFilterMode = pmMapFilterMode === 'pending' ? 'alert' : 'pending'; rawSet(PM_MAP_FILTER_MODE_KEY, pmMapFilterMode); renderAllExternalPmMapLayers(); }

    function updatePinDropBannerOnMaps() {
        document.querySelectorAll('.pm-pin-drop-banner').forEach(el => el.remove());
        const isMove = Boolean(pmPinMoveTargetId), isAny = pmPinDropModeActive || isMove;
        ['labeledInteractiveMap', 'pmCalendarEmbeddedMap'].forEach(id => document.getElementById(id)?.classList.toggle('pm-pin-drop-active-map', isAny));
        ['repairJobsMapCanvas', 'repairJobsLeafletMap'].forEach(id => document.getElementById(id)?.classList.toggle('pm-pin-drop-active-map', isMove));
        updateScadaToolbarPmButtonsUI();
        const calDropBtn = document.getElementById('btnCalMapDropPin');
        if (calDropBtn) { calDropBtn.textContent = pmPinDropModeActive ? '❌ ยกเลิกปักหมุด' : '📍 จิ้มปักหมุดแผนใหม่'; calDropBtn.className = pmPinDropModeActive ? 'pointer-events-auto bg-amber-400 text-slate-950 border border-white px-3 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg animate-pulse' : 'pm-edit-only pointer-events-auto bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg'; }
        if (!isAny) return;
        const msg = isMove ? '📍 โหมดย้ายหมุดแผนงาน: ลากหมุด หรือแตะจุดใหม่บนแผนที่เพื่อวาง' : `📍 โหมดปักหมุดแผนงาน (${getActivePmGroup()}): แตะจุดบนแผนที่เพื่อสร้างแผนใหม่`;
        const targetMapIds = isMove ? ['labeledInteractiveMap', 'repairJobsMapCanvas', 'repairJobsLeafletMap', 'pmCalendarEmbeddedMap'] : ['labeledInteractiveMap', 'pmCalendarEmbeddedMap'];
        targetMapIds.map(id => document.getElementById(id)?.parentElement).filter(Boolean).forEach(wrap => {
            if (window.getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
            const b = document.createElement('div');
            b.className = 'pm-pin-drop-banner absolute top-3 left-1/2 -translate-x-1/2 z-[500] bg-indigo-950/95 text-amber-300 border border-amber-400 px-3 py-1.5 rounded-full text-[11px] font-extrabold shadow-xl flex items-center gap-2 whitespace-nowrap';
            b.innerHTML = `<span>${safeEscHtml(msg)}</span><button type="button" onclick="cancelPmMapInteractiveModes()" class="bg-rose-600 text-white px-2 py-0.5 rounded-full text-[10px]">ยกเลิก</button>`;
            wrap.appendChild(b);
        });
    }

    function cancelPmMapInteractiveModes() { pmPinDropModeActive = false; pmPinMoveTargetId = null; updatePinDropBannerOnMaps(); renderAllExternalPmMapLayers(); }
    function togglePmPinDropMode(forceState, targetMapType = 'scada') {
        if (!canManagePmSchedule()) { safeToast('🔒 เฉพาะแอดมินและผู้ใช้งานทั่วไปเท่านั้นที่ปักหมุดแผนงานได้'); return; }
        const nextState = typeof forceState === 'boolean' ? forceState : !pmPinDropModeActive;
        if (nextState && !requirePmTargetBranchForAdmin('ปักหมุดแผนงานใหม่บนแผนที่')) return;
        pmPinMoveTargetId = null;
        pmPinDropModeActive = nextState;
        if (pmPinDropModeActive && targetMapType === 'scada') { window.toggleScadaDrawMode?.(false); window.toggleScadaWireMoveMode?.(false); window.toggleScadaPinMoveMode?.(false); }
        updatePinDropBannerOnMaps(); if (pmPinDropModeActive) safeToast('👆 แตะจุดที่ต้องการบนแผนที่เพื่อปักหมุดแผนงานได้เลย');
    }
    function startMovePmPlanPinOnMap(planId) {
        if (!canManagePmSchedule()) return;
        pmPinDropModeActive = false; pmPinMoveTargetId = planId;
        scadaMapRef?.closePopup(); repairMapRef?.closePopup(); calendarMapInstance?.closePopup();
        updatePinDropBannerOnMaps(); renderAllExternalPmMapLayers(); safeToast('📍 ลากหมุดแผนงาน หรือแตะตำแหน่งใหม่บนแผนที่ได้เลย');
    }

    async function commitMovedPmPlanPinLocation(planId, newLat, newLon) {
        if (!canManagePmSchedule()) return cancelPmMapInteractiveModes();
        loadPmPlansFromStorage();
        const idx = pmPlans.findIndex(p => p.id === planId && !p.pmDeleted);
        if (idx === -1) return cancelPmMapInteractiveModes();
        const ownerGrp = normPmGrp(pmPlans[idx].ownerGroup || getActivePmGroup());
        const prevLat = parseFloat(pmPlans[idx].lat), prevLon = parseFloat(pmPlans[idx].lon);
        const nextLat = Number(Number(newLat).toFixed(6)), nextLon = Number(Number(newLon).toFixed(6));
        if (pmPlans[idx].oz) {
            if (pmPlans[idx].oz.t === 'c') {
                pmPlans[idx].oz = normalizePmOutageZone({ t: 'c', c: [nextLat, nextLon], r: pmPlans[idx].oz.r });
            } else if (pmPlans[idx].oz.t === 'p' && Array.isArray(pmPlans[idx].oz.p) && !isNaN(prevLat) && !isNaN(prevLon)) {
                const dLat = nextLat - prevLat, dLon = nextLon - prevLon;
                pmPlans[idx].oz = normalizePmOutageZone({
                    t: 'p',
                    p: pmPlans[idx].oz.p.map(pt => [pt[0] + dLat, pt[1] + dLon])
                });
            }
        }
        pmPlans[idx].lat = nextLat; pmPlans[idx].lon = nextLon;
        pmPlans[idx].gpsLink = `https://www.google.com/maps?q=${nextLat.toFixed(6)},${nextLon.toFixed(6)}`;
        delete pmPlans[idx].linkedPinId;
        pmPlans[idx].ownerGroup = ownerGrp;
        pmPlans[idx].updatedBy = (rawGet('elec_app_current_user') || 'admin').trim();
        pmPlans[idx].updatedAt = nextPmUpdatedIso(pmPlans[idx].updatedAt);
        pmPinMoveTargetId = null; updatePinDropBannerOnMaps();
        await savePmPlansAndSync(true, [ownerGrp]);
        safeToast(`📍 ย้ายตำแหน่งหมุดและโซนเรดาร์ "${pmPlans[idx].title}" เรียบร้อยแล้ว`);
    }

    async function focusPmPlanPinOnMap(itemId) {
        if (!isUserCurrentlyLoggedIn()) { safeToast('🔐 กรุณาเข้าสู่ระบบก่อนดูหมุดบนแผนที่'); return; }
        const item = getAllVisibleCalendarItems().find(x => x.id === itemId);
        const validCoord = item ? normalizeValidPmLatLonPairSync(item.lat, item.lon) : null;
        if (!item || !validCoord) { safeToast('⚠️ แผนงานนี้ยังไม่ได้ระบุพิกัดหมุดบนแผนที่'); return; }
        if (item.status === 'done') { safeToast('✅ หมุดแผนงานนี้เสร็จสิ้นแล้ว (ไม่แสดงบนแผนที่)'); return; }
        isPopupOpenedByForcePreview = false;
        document.getElementById('pmAlertPopupModal')?.classList.add('hidden');
        const lat = validCoord.lat, lon = validCoord.lon;
        if (document.getElementById('techMainApp') && item.status !== 'done' && typeof window.switchTechMainTab === 'function') {
            closePmCalendarModal();
            showPmPinsOnMaps = true; rawSet(PM_SHOW_MAP_PINS_KEY, 'true');
            if (pmMapFilterMode === 'alert') { pmMapFilterMode = 'pending'; rawSet(PM_MAP_FILTER_MODE_KEY, 'pending'); }
            window.switchTechMainTab('map');
            setTimeout(() => {
                renderAllExternalPmMapLayers();
                if (item.isScadaPinDue && item.linkedPinId && typeof window.focusSinglePinOnMap === 'function') window.focusSinglePinOnMap(sanitizeScadaPinIdForFocusPm(item.linkedPinId) || item.linkedPinId);
                else if (scadaMapRef) { scadaMapRef.invalidateSize(); scadaMapRef.setView([lat, lon], 17); scadaPmMarkersById[item.id]?.openPopup(); }
            }, 250);
            return;
        }
        openPmCalendarModal(item.date);
        await switchCalendarLeftViewMode('map', true);
        setTimeout(() => { if (calendarMapInstance) { calendarMapInstance.invalidateSize(); calendarMapInstance.setView([lat, lon], 16); calendarPmMarkersById[item.id]?.openPopup(); } }, 220);
    }

    function decodeScadaPopupPinId(raw) {
        return String(raw || '')
            .replace(/&#39;/g, "'")
            .replace(/&quot;/g, '"')
            .replace(/&gt;/g, '>')
            .replace(/&lt;/g, '<')
            .replace(/&amp;/g, '&')
            .replace(/\\'/g, "'")
            .replace(/\\\\/g, '\\');
    }

    function bindSingleLeafletMapEvents(map) {
        if (!map || map.__pmHookBound) return;
        const mapDom = map.getContainer?.(), containerId = mapDom?.id || '';
        const isRepairMap = (containerId === 'repairJobsLeafletMap' || containerId === 'repairJobsMapCanvas');
        if (containerId !== 'labeledInteractiveMap' && !isRepairMap) return;
        map.__pmHookBound = true;
        if (mapDom && !mapDom.__pmCtxGuardBound) {
            mapDom.__pmCtxGuardBound = true;
            mapDom.addEventListener('contextmenu', ev => { if (pmPinDropModeActive || pmPinMoveTargetId) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);
        }
        if (containerId === 'labeledInteractiveMap') {
            scadaMapRef = map; scadaPmLayer = L.layerGroup().addTo(map);
            let scadaPmZoomSyncTimer = null;
            map.on('zoomend moveend viewreset resize', () => {
                if (scadaPmZoomSyncTimer) clearTimeout(scadaPmZoomSyncTimer);
                scadaPmZoomSyncTimer = setTimeout(() => {
                    if (scadaMapRef && scadaPmLayer && showPmPinsOnMaps) {
                        renderPmPinsOnTargetMap(scadaMapRef, scadaPmLayer, scadaPmMarkersById, true, true);
                    }
                }, 65);
            });
            map.on('popupopen', e => {
                if (!canManagePmSchedule()) return;
                const el = e.popup?.getElement?.(), html = e.popup?.getContent?.();
                const m = typeof html === 'string' ? html.match(/openEquipPinModal\('((?:\\.|[^'\\])+)'\)/) : null;
                if (m && el && !el.querySelector('.pm-create-from-scada-btn')) {
                    const cleanPinId = decodeScadaPopupPinId(m[1]);
                    const btn = document.createElement('button'); btn.type = 'button';
                    btn.className = 'pm-create-from-scada-btn pm-edit-only w-full mt-1.5 py-1.5 px-2 rounded-lg font-extrabold text-[10px] text-white bg-gradient-to-r from-indigo-600 to-violet-600 shadow-sm';
                    btn.innerHTML = '📅 สร้างหมุดแผนงาน PM ที่อุปกรณ์นี้';
                    btn.onclick = () => { scadaMapRef?.closePopup(); openPmPlanFormModal(null, selectedDateIso || getTodayIso(), null, null, cleanPinId); };
                    (el.querySelector('.scada-popup-panel') || el.querySelector('.leaflet-popup-content > div'))?.appendChild(btn);
                }
            });
        } else { repairMapRef = map; repairPmLayer = L.layerGroup().addTo(map); }
        map.on('click', e => {
            if (!e.latlng) return;
            const scadaEl = document.getElementById('labeledInteractiveMap');
            if (scadaEl?.classList.contains('scada-draw-cursor') || scadaEl?.classList.contains('scada-move-wire-active') || scadaEl?.classList.contains('scada-move-pin-active') || document.body.classList.contains('scada-sim-active')) {
                if (pmPinDropModeActive || pmPinMoveTargetId) cancelPmMapInteractiveModes();
                return;
            }
            if (pmPinMoveTargetId) commitMovedPmPlanPinLocation(pmPinMoveTargetId, e.latlng.lat, e.latlng.lng);
            else if (pmPinDropModeActive && containerId === 'labeledInteractiveMap') { const { lat, lng } = e.latlng; cancelPmMapInteractiveModes(); openPmPlanFormModal(null, selectedDateIso || getTodayIso(), lat, lng); }
        });
        setTimeout(renderAllExternalPmMapLayers, 80);
    }

    const probedLeafletContainerIds = new Set();
    function discoverExistingLeafletMaps() {
        if (typeof L === 'undefined' || !L.Map) return;
        if (!scadaMapRef && window.__labeledLeafletMap) bindSingleLeafletMapEvents(window.__labeledLeafletMap);
        if (scadaMapRef && repairMapRef) return;
        let needResize = false;
        [['labeledInteractiveMap', scadaMapRef], ['repairJobsMapCanvas', repairMapRef], ['repairJobsLeafletMap', repairMapRef]].forEach(([id, ref]) => {
            if (ref || probedLeafletContainerIds.has(id)) return;
            const el = document.getElementById(id);
            if (el && (el._leaflet_id || el.classList.contains('leaflet-container'))) { probedLeafletContainerIds.add(id); needResize = true; }
        });
        if (needResize) setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
    }

    function bindLeafletMapHooks() {
        if (typeof L === 'undefined' || !L.Map) return;
        if (!L.Map.__pmInitHookAdded) {
            L.Map.__pmInitHookAdded = true;
            L.Map.addInitHook(function () { setTimeout(() => bindSingleLeafletMapEvents(this), 50); });
            ['invalidateSize', 'setView', 'addLayer'].forEach(fnName => {
                const orig = L.Map.prototype[fnName];
                if (typeof orig === 'function' && !orig.__pmWrapped) {
                    const wrapped = function (...args) {
                        if (!this.__pmHookBound) {
                            const cid = this._container?.id || '';
                            if (cid === 'labeledInteractiveMap' || cid === 'repairJobsMapCanvas' || cid === 'repairJobsLeafletMap') {
                                setTimeout(() => bindSingleLeafletMapEvents(this), 0);
                            }
                        }
                        return orig.apply(this, args);
                    };
                    wrapped.__pmWrapped = true; L.Map.prototype[fnName] = wrapped;
                }
            });
        }
        discoverExistingLeafletMaps();
    }
    // ===== จบพาทที่ 3 / 6 ของไฟล์ pm-calendar.js (v7.8) =====
        // ===== เริ่มพาทที่ 4 / 6 ของไฟล์ pm-calendar.js (v7.8 — วางต่อจากพาทที่ 3 / 6) =====
    // ========================================================================
    // 6. สร้าง DOM ปฏิทิน, แถบสลับ 40 สาขา, ช่องแนบรูป 3 รูป, Lightbox & ช่องปักแผนด่วน
    // ========================================================================
    function injectPmModalsDOM() {
        if (document.getElementById('pmCalendarModal')) return;
        const catOptions = Object.values(PM_CATEGORIES).map(c => `<option value="${c.key}">${c.icon} ${c.name}</option>`).join('');
        const pinColorBtns = Object.values(PM_PIN_COLORS).map(c => `<button type="button" id="pmFormColorBtn-${c.key}" onclick="selectPmFormPinColor('${c.key}')" class="px-2 py-1 rounded-lg border text-[10px] font-bold transition">${c.label}</button>`).join('');
        const presetTimesBtns = ['06:30', '08:00', '08:30', '12:00', '13:00', '16:30'].map(t => `<button type="button" onclick="addPmCustomTimeChip('${t}')" class="px-2 py-0.5 rounded-md bg-white hover:bg-indigo-100 border border-indigo-200 text-[10px] font-bold text-indigo-700">+${t}</button>`).join('');
        document.body.insertAdjacentHTML('beforeend', `
            <div id="pmCalendarModal" class="fixed inset-0 bg-slate-950/70 hidden z-[1320] flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm"><div class="pm-calendar-dialog bg-white rounded-2xl shadow-2xl w-full max-h-[94dvh] overflow-hidden flex flex-col border border-slate-200" style="--pm-desktop-w: 80vw;">
                <div class="px-4 py-3 bg-gradient-to-r from-indigo-900 via-blue-800 to-teal-700 text-white flex flex-wrap justify-between items-center gap-2 shrink-0">
                    <div class="flex items-center gap-2"><span class="text-lg">📅</span><div><h3 class="font-bold text-sm sm:text-base flex items-center gap-2"><span>ปฏิทิน &amp; หมุดแผนงานบำรุงรักษา (PM)</span><span id="pmHeaderGroupBadge" class="bg-white/20 text-amber-200 text-[10px] font-extrabold px-2 py-0.5 rounded-md">-</span></h3><p class="text-[10px] text-blue-100">แนบรูปหน้างาน 3 รูป + วาดเรดาร์ &amp; ดูดชื่อสถานที่แจ้งดับไฟ FB/LINE</p></div></div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        <div class="hidden lg:inline-flex items-center bg-slate-900/45 border border-white/20 rounded-xl p-0.5 mr-1"><button type="button" id="pmDesktopWBtn-65vw" onclick="setPmDesktopModalWidth('65vw')" class="px-2 py-0.5 rounded text-blue-100 hover:bg-white/15 font-semibold text-[10px]">65%</button><button type="button" id="pmDesktopWBtn-80vw" onclick="setPmDesktopModalWidth('80vw')" class="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold text-[10px]">80%</button><button type="button" id="pmDesktopWBtn-95vw" onclick="setPmDesktopModalWidth('95vw')" class="px-2 py-0.5 rounded text-blue-100 hover:bg-white/15 font-semibold text-[10px]">95%</button></div>
                        <button type="button" id="pmNotifPermBtn" onclick="requestPmBrowserNotificationPermission()" class="bg-white/15 hover:bg-white/25 text-white px-2.5 py-1 rounded-xl text-[11px] font-bold">📲 แจ้งเตือนเครื่อง</button>
                        <button type="button" id="pmSoundToggleBtn" onclick="togglePmSoundSetting()" class="bg-white/15 hover:bg-white/25 text-white px-2.5 py-1 rounded-xl text-[11px] font-bold">🔔 เสียง: เปิด</button>
                        <button type="button" id="pmRepeatMinToggleBtn" onclick="togglePmRepeatEveryMinSetting()" class="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition">🔁 เตือนซ้ำทุกนาที: เปิด</button>
                        <button type="button" onclick="exportPmPlansToExcel()" class="bg-emerald-500 hover:bg-emerald-600 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow">📊 Excel</button>
                        <button type="button" onclick="shareDailyOrAlertSummaryToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow">💬 สรุปส่ง LINE</button>
                        <button type="button" onclick="closePmCalendarModal()" class="bg-rose-600 hover:bg-rose-700 active:scale-95 text-white border-2 border-white/75 px-3.5 py-1 rounded-xl text-[11px] font-extrabold shadow-md transition">✕ ออก</button>
                    </div>
                </div>
                <div id="pmAdminBranchBarWrap" class="hidden px-4 py-2 bg-indigo-950 text-white border-b border-indigo-800 shrink-0"></div>
                <div class="pm-desktop-split p-3 sm:p-4 overflow-y-auto flex-1 bg-slate-50 grid grid-cols-1 gap-4 items-start">
                    <div class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100"><div class="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-extrabold"><button type="button" id="pmViewTab-grid" onclick="switchCalendarLeftViewMode('grid')" class="px-3 py-1 rounded-lg bg-indigo-600 text-white shadow-sm">🗓️ ตารางปฏิทิน</button><button type="button" id="pmViewTab-map" onclick="switchCalendarLeftViewMode('map')" class="px-3 py-1 rounded-lg text-slate-600">📍 แผนที่หมุดแผนงาน (<span id="pmCalMapPinCount">0</span>)</button></div><label class="flex items-center gap-1 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-1 rounded-lg cursor-pointer select-none"><input type="checkbox" id="pmShowScadaDueChk" onchange="toggleShowScadaDueOnCalendar(this.checked)" class="accent-teal-600 rounded"><span>รวมหมุดครบกำหนด SCADA</span></label></div>
                        <div id="pmMonthSummaryBar" class="grid grid-cols-4 gap-1.5 text-center text-[10px]"></div>
                        <div id="pmCalendarGridPanel" class="space-y-2"><div class="flex items-center justify-between gap-2"><div class="flex items-center gap-1"><button type="button" onclick="changePmCalendarMonth(-1)" class="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold">◀</button><button type="button" onclick="jumpPmCalendarToday()" class="px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold">วันนี้</button><button type="button" onclick="changePmCalendarMonth(1)" class="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold">▶</button></div><h4 id="pmCalendarMonthTitle" class="text-sm sm:text-base font-extrabold text-slate-800">-</h4><span class="text-[10px] text-slate-400">แตะวันเพื่อดูงาน</span></div><div class="grid grid-cols-7 gap-1 text-center text-[11px] font-extrabold text-slate-500"><div class="text-rose-500">อา.</div><div>จ.</div><div>อ.</div><div>พ.</div><div>พฤ.</div><div>ศ.</div><div class="text-indigo-600">ส.</div></div><div id="pmCalendarDaysGrid" class="grid grid-cols-7 gap-1.5"></div></div>
                        <div id="pmCalendarMapPanel" class="hidden space-y-2"><div class="relative isolate rounded-2xl overflow-hidden border-2 border-indigo-200 bg-slate-100"><div id="pmCalendarEmbeddedMap" class="w-full h-[340px] lg:h-[580px] xl:h-[640px] z-0"></div>
<div class="absolute bottom-2.5 left-2.5 right-2.5 z-[420] flex flex-wrap items-center justify-between gap-1.5 pointer-events-none"><button type="button" onclick="fitCalendarEmbeddedMapPins()" class="pointer-events-auto bg-white/95 hover:bg-white text-slate-800 border border-slate-300 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-lg">🎯 ซูมดูหมุดทั้งหมด</button><button type="button" id="btnCalMapDropPin" onclick="togglePmPinDropMode(undefined, 'calendar')" class="pm-edit-only pointer-events-auto bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg">📍 จิ้มปักหมุดแผนใหม่</button></div></div></div>
                    </div>
                    <div class="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col space-y-2.5"><div class="flex items-center justify-between gap-2"><div class="grid grid-cols-3 gap-1 flex-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold"><button type="button" id="pmFilterBtn-day" onclick="setPmListStatusFilter('day')" class="py-1 rounded-lg">📌 วันที่เลือก</button><button type="button" id="pmFilterBtn-alert" onclick="setPmListStatusFilter('alert')" class="py-1 rounded-lg">🔔 แจ้งเตือน</button><button type="button" id="pmFilterBtn-all" onclick="setPmListStatusFilter('all')" class="py-1 rounded-lg">📋 ทั้งเดือน</button></div><button type="button" id="pmAddPlanPrimaryBtn" onclick="togglePmQuickInlineBox()" class="pm-edit-only shrink-0 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-sm transition">➕ ปักแผนใหม่</button></div><div id="pmSelectedListHeader" class="text-xs font-bold text-slate-700 px-1 flex items-center justify-between"></div><div id="pmSelectedDayTasksContainer" class="space-y-2 max-h-[48vh] lg:max-h-[64vh] overflow-y-auto pr-0.5"></div></div>
                </div>
            </div></div>
            <div id="pmPlanFormModal" class="fixed inset-0 bg-slate-950/75 hidden z-[1360] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-md sm:max-w-2xl lg:w-[90vw] lg:max-w-[1180px] max-h-[92dvh] lg:max-h-[94dvh] overflow-hidden flex flex-col border border-slate-200">
                <div class="px-4 py-3 bg-gradient-to-r from-blue-700 to-indigo-800 text-white flex justify-between items-center shrink-0"><h3 id="pmPlanFormTitle" class="font-bold text-sm sm:text-base">📍 เพิ่มหมุดแผนงานบำรุงรักษา</h3><button type="button" onclick="closePmPlanFormModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div>
                <div id="pmPlanFormScrollBody" class="p-4 pb-24 lg:p-5 lg:pb-20 text-xs overflow-y-auto flex-1 min-h-0"><div class="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
                    <div class="lg:col-span-6 space-y-3 min-w-0">
                        <div id="pmPlanDraftRestoredBar" class="hidden items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-bold">
                            <span>📝 กู้คืนข้อมูลร่างแผนงานที่กรอกค้างไว้ให้อัตโนมัติแล้ว</span>
                            <button type="button" onclick="clearCurrentPmPlanFormDraft(true)" class="shrink-0 px-2.5 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-extrabold text-[10.5px] transition">🧹 ล้างร่าง</button>
                        </div>
                        <div><label class="block font-bold text-slate-700 mb-1">🏷️ ชื่อหมุดแผนงาน / เรื่องที่ปฏิบัติงาน <span class="text-rose-500">*</span></label><input type="text" id="pmTitleInput" placeholder="เช่น ตัดกิ่งไม้หน้าโรงงาน..., HOTLINE เข้าทำงาน..." class="w-full px-3.5 py-2 text-sm font-semibold text-slate-800 bg-white"></div>
                        <div class="grid grid-cols-2 gap-2"><div><label class="block font-bold text-slate-700 mb-1">📂 ประเภทหมุดแผนงาน</label><select id="pmCategorySelect" class="w-full px-2.5 py-2 font-bold text-slate-700 bg-white">${catOptions}</select></div><div><label class="block font-bold text-slate-700 mb-1">📅 วันที่กำหนดทำ <span class="text-rose-500">*</span></label><input type="date" id="pmDateInput" class="w-full px-2.5 py-2 font-bold text-slate-800 bg-white"></div></div>
                        <div><label class="block font-bold text-slate-700 mb-1">🎨 สีป้ายหมุดแผนงานบนแผนที่</label><input type="hidden" id="pmPinColorInput" value="auto"><div class="flex flex-wrap gap-1">${pinColorBtns}</div></div>
                        <div class="p-3 bg-amber-50/60 border border-amber-200 rounded-xl space-y-2.5">
                            <div class="flex items-center justify-between gap-2"><span class="font-extrabold text-slate-800">🔌 สถานะเตรียมการดับไฟ / หน้างาน</span><span class="text-[10px] text-slate-500">แตะซ้ำเพื่อยกเลิก</span></div>
                            <input type="hidden" id="pmSwitchingStatusInput" value="">
                            <input type="hidden" id="pmSiteNotifyStatusInput" value="">
                            <div class="space-y-1">
                                <div class="text-[11px] font-bold text-slate-700">1. การทำสวิชชิ่งดับไฟ</div>
                                <div class="grid grid-cols-2 gap-1.5">
                                    <button type="button" id="pmSwStatusBtn-pending" aria-pressed="false" onclick="selectPmSwitchingStatus('pending')" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-amber-50 text-[11px] font-bold transition whitespace-nowrap truncate">⏳ รอทำสวิชชิ่งดับไฟ</button>
                                    <button type="button" id="pmSwStatusBtn-done" aria-pressed="false" onclick="selectPmSwitchingStatus('done')" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50 text-[11px] font-bold transition whitespace-nowrap truncate">✅ ทำสวิชชิ่งดับไฟแล้ว</button>
                                </div>
                            </div>
                            <div class="space-y-1">
                                <div class="text-[11px] font-bold text-slate-700">2. การแจ้งดับไฟหน้างาน</div>
                                <div class="grid grid-cols-2 gap-1.5">
                                    <button type="button" id="pmSiteNotifyBtn-pending" aria-pressed="false" onclick="selectPmSiteNotifyStatus('pending')" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-amber-50 text-[11px] font-bold transition whitespace-nowrap truncate">⏳ รอแจ้งดับไฟหน้างาน</button>
                                    <button type="button" id="pmSiteNotifyBtn-done" aria-pressed="false" onclick="selectPmSiteNotifyStatus('done')" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50 text-[11px] font-bold transition whitespace-nowrap truncate">📢 แจ้งดับไฟหน้างานแล้ว</button>
                                </div>
                            </div>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2"><div><label for="pmTimeSlotInput" class="block font-bold text-slate-700 mb-1">⏰ ช่วงเวลาทำ</label><input type="text" id="pmTimeSlotInput" value="09.00-12.00" class="w-full px-2 py-2 text-center font-semibold bg-white"></div><div><label for="pmRestoredTimeInput" class="block font-bold text-emerald-800 mb-1">⚡ เวลาจ่ายไฟกลับ</label><input type="text" id="pmRestoredTimeInput" placeholder="เช่น 18.30" class="w-full px-2 py-2 text-center font-bold text-emerald-900 bg-emerald-50/70 border-emerald-300"></div><div><label for="pmNotifyBeforeSelect" class="block font-bold text-amber-800 mb-1">📅 เตือนล่วงหน้า</label><select id="pmNotifyBeforeSelect" class="w-full px-2 py-2 font-bold text-amber-900 bg-amber-50 border-amber-300"><option value="0">เฉพาะวันจริง</option><option value="1">1 วัน</option><option value="2">2 วัน</option><option value="3" selected>3 วัน</option><option value="5">5 วัน</option><option value="7">7 วัน</option><option value="14">14 วัน</option><option value="30">30 วัน</option></select></div><div><label for="pmRepeatMonthsSelect" class="block font-bold text-indigo-800 mb-1">🔁 รอบทำซ้ำ</label><select id="pmRepeatMonthsSelect" class="w-full px-2 py-2 font-bold text-indigo-900 bg-indigo-50 border-indigo-200"><option value="0" selected>ครั้งเดียว</option><option value="1">ทุก 1 เดือน</option><option value="3">ทุก 3 เดือน</option><option value="6">ทุก 6 เดือน</option><option value="12">ทุก 1 ปี</option></select></div></div>
                        <div class="p-3 bg-indigo-50/85 border border-indigo-200 rounded-xl space-y-2"><label class="block font-extrabold text-indigo-950">⏰ เงื่อนไขเวลาแจ้งเตือนของงานนี้</label><select id="pmAlertModeSelect" onchange="onPmAlertModeChange(this.value)" class="w-full px-2.5 py-2 bg-white font-bold text-indigo-900 border-indigo-300"><option value="standard">🔔 มาตรฐาน (เตือนรอบ 00:00 น. และ 07:00 น.)</option><option value="both">🔔+⏰ เตือนรอบมาตรฐาน + เวลาที่ตั้งเองด้านล่าง</option><option value="custom_only">⏰ เตือนเฉพาะเวลาที่ตั้งเองเท่านั้น</option><option value="off">🔕 ปิดเสียง/ปิดป๊อปอัปแจ้งเตือนสำหรับงานนี้</option></select><div id="pmCustomTimesSection" class="hidden space-y-2 pt-1"><div class="flex items-center gap-1.5"><input type="time" id="pmCustomTimePickerInput" value="08:30" class="flex-1 px-2.5 py-1.5 bg-white font-mono font-bold text-slate-800 border-indigo-300"><button type="button" onclick="addPmCustomTimeChip()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl font-extrabold text-[11px] shadow-sm">➕ เพิ่มเวลาเตือน</button></div><div class="flex flex-wrap gap-1 items-center"><span class="text-[10px] text-slate-500 font-semibold">ด่วน:</span>${presetTimesBtns}</div><div id="pmCustomTimeChipsWrap" class="flex flex-wrap gap-1.5 pt-0.5"></div></div></div>
                        <div class="p-3 bg-teal-50/75 border border-teal-200 rounded-xl space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-1.5">
                                <label class="font-extrabold text-teal-950 text-xs">⚡ ผูกกับหมุดอุปกรณ์ในผัง SCADA (ดึงพิกัดอัตโนมัติ)</label>
                                <button type="button" id="pmFormOpenScadaSimBtn" onclick="openPmPlanInScadaSimulation('__FORM_DRAFT__')" class="bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-500 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shadow-sm transition whitespace-nowrap">🧪 ดูจุดไฟดับในผังสกาด้าจำลอง</button>
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <button type="button" id="pmMapPickModeBtn-22kV" onclick="activatePmMiniMapEquipPick('22kV')" class="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border-2 border-teal-600 bg-teal-600 text-white text-[10.5px] font-extrabold transition whitespace-nowrap">🗺️ คลิกเลือกบนแผนที่ (22kV)</button>
                                <button type="button" id="pmMapPickModeBtn-115kV" onclick="activatePmMiniMapEquipPick('115kV')" class="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[10.5px] font-bold transition whitespace-nowrap">🗺️ คลิกเลือกบนแผนที่ (115kV)</button>
                            </div>
                            <datalist id="pmScadaAllDatalist"></datalist>
                            <datalist id="pmScadaFeederDatalist"></datalist>
                            <select id="pmScadaPinPicker" onchange="onPmScadaEquipPick(this.value)" class="hidden"><option value="">-- เลือกอุปกรณ์จากผัง SCADA --</option></select>
                            <input type="hidden" id="pmEquipCodeInput" oninput="onLegacyPmEquipCodeInputSync(this.value)">
                            <input type="hidden" id="pmFeederInput" oninput="onLegacyPmFeederInputSync(this.value)">
                            <div class="p-2.5 bg-white border border-teal-200 rounded-xl space-y-2 min-w-0">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="inline-flex items-center gap-1 font-extrabold text-teal-950 text-[13px] shrink-0 whitespace-nowrap">⚡ ระบบ 22kV</span>
                                    <button type="button" id="pmClearEquipBtn-22kV" onclick="clearPmEquipChainSlots('22kV')" class="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 active:bg-rose-700 text-white border border-rose-600 text-[11px] font-extrabold shadow-sm transition shrink-0 whitespace-nowrap">🗑️ ล้าง 22kV</button>
                                </div>
                                <div class="w-full min-w-0">
                                    <select id="pmScadaPicker22kV" aria-label="เลือกหมุดอุปกรณ์ระบบ 22kV จากผัง SCADA" onchange="onPmScadaChainDropdownPick('22kV', this)" class="block w-full max-w-full min-w-0 px-2.5 py-2 rounded-lg border border-teal-300 bg-teal-50/75 text-xs font-bold text-teal-950 truncate"><option value="">+ เลือกหมุดอุปกรณ์เข้าระบบ 22kV...</option></select>
                                </div>
                                <div id="pmEquipChain22Rows" class="space-y-2"></div>
                                <button type="button" id="pmAddCircuitGroupBtn-22kV" onclick="addPmEquipCircuitGroup('22kV')" class="w-full py-1.5 px-3 rounded-lg border border-dashed border-teal-400 bg-teal-50/70 hover:bg-teal-100 text-teal-900 text-[11px] font-extrabold transition whitespace-nowrap">➕ เพิ่ม "วงจร" และ "ไฟดับจาก" (ระบบ 22kV)</button>
                                <div id="pmEquipChain22Preview" class="text-[10.5px] font-bold text-teal-800 bg-teal-50/80 border border-teal-100 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words tabular-nums">ระบบ22kV (ยังไม่ได้ระบุวงจร/รหัสอุปกรณ์)</div>
                            </div>
                            <div class="p-2.5 bg-white border border-indigo-200 rounded-xl space-y-2 min-w-0">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="inline-flex items-center gap-1 font-extrabold text-indigo-950 text-[13px] shrink-0 whitespace-nowrap">⚡ ระบบ 115kV</span>
                                    <button type="button" id="pmClearEquipBtn-115kV" onclick="clearPmEquipChainSlots('115kV')" class="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 active:bg-rose-700 text-white border border-rose-600 text-[11px] font-extrabold shadow-sm transition shrink-0 whitespace-nowrap">🗑️ ล้าง 115kV</button>
                                </div>
                                <div class="w-full min-w-0">
                                    <select id="pmScadaPicker115kV" aria-label="เลือกหมุดอุปกรณ์ระบบ 115kV จากผัง SCADA" onchange="onPmScadaChainDropdownPick('115kV', this)" class="block w-full max-w-full min-w-0 px-2.5 py-2 rounded-lg border border-indigo-300 bg-indigo-50/75 text-xs font-bold text-indigo-950 truncate"><option value="">+ เลือกหมุดอุปกรณ์เข้าระบบ 115kV...</option></select>
                                </div>
                                <div id="pmEquipChain115Rows" class="space-y-2"></div>
                                <button type="button" id="pmAddCircuitGroupBtn-115kV" onclick="addPmEquipCircuitGroup('115kV')" class="w-full py-1.5 px-3 rounded-lg border border-dashed border-indigo-400 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-900 text-[11px] font-extrabold transition whitespace-nowrap">➕ เพิ่ม "วงจร" และ "ไฟดับจาก" (ระบบ 115kV)</button>
                                <div id="pmEquipChain115Preview" class="text-[10.5px] font-bold text-indigo-800 bg-indigo-50/80 border border-indigo-100 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words tabular-nums">ระบบ115kV (ยังไม่ได้ระบุวงจร/รหัสอุปกรณ์)</div>
                            </div>
                        </div>
                        <div class="p-3 bg-violet-50/80 border border-violet-200 rounded-xl space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <label class="font-extrabold text-violet-950 flex items-center gap-1">📷 รูปภาพประกอบหน้างาน <span id="pmModalPhotoCountBadge" class="bg-violet-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">0/${MAX_PM_PHOTOS}</span></label>
                                <div class="flex items-center gap-1">
                                    <button type="button" id="pmModalBtnCamera" onclick="triggerPmPhotoInput('modal', 'camera')" class="bg-violet-600 hover:bg-violet-700 text-white px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shadow-sm">📸 ถ่ายรูป</button>
                                    <button type="button" id="pmModalBtnGallery" onclick="triggerPmPhotoInput('modal', 'gallery')" class="bg-white hover:bg-violet-100 text-violet-800 border border-violet-300 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shadow-sm">🖼️ เลือกรูป</button>
                                </div>
                            </div>
                            <input type="file" id="pmModalCameraInput" accept="image/*" capture="environment" class="hidden" onchange="handlePmModalPhotoSelect(event)">
                            <input type="file" id="pmModalGalleryInput" accept="image/*" multiple class="hidden" onchange="handlePmModalPhotoSelect(event)">
                            <div id="pmModalPhotoUploadStatus" class="hidden text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg animate-pulse">⏳ กำลังย่อขนาดและอัปโหลดรูปภาพขึ้นคลาวด์...</div>
                            <div id="pmModalPhotoPreviewWrap" class="flex flex-wrap gap-2"></div>
                            <p class="text-[10px] text-slate-500">แนบได้สูงสุด ${MAX_PM_PHOTOS} รูป (เมื่อกดส่ง LINE บนมือถือ ระบบจะแนบไฟล์รูปจริงพร้อมคัดลอกข้อความให้อัตโนมัติ)</p>
                        </div>
                        <div class="p-3 bg-slate-50/95 border border-slate-200 rounded-xl space-y-1.5 shrink-0">
                            <div class="flex items-center justify-between gap-2">
                                <label for="pmNoteInput" class="font-extrabold text-slate-800 text-xs sm:text-[13px]">👷 ผู้รับผิดชอบ / รายละเอียดงาน</label>
                                <button type="button" onclick="startPmNoteVoiceInput()" title="พูดเพื่อกรอกชื่อผู้รับผิดชอบหรือรายละเอียดงาน" class="bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg text-[10.5px] font-bold shadow-sm transition shrink-0">🎙️ พูดกรอก</button>
                            </div>
                            <textarea id="pmNoteInput" rows="4" oninput="autoResizePmNoteInput(this)" onfocus="ensurePmNoteVisibleOnFocus(this)" placeholder="ระบุชื่อผู้รับผิดชอบ เบอร์ติดต่อ ชุดปฏิบัติงาน หรือรายละเอียดสิ่งที่ต้องเตรียม..." class="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 leading-relaxed bg-white border border-slate-300 rounded-xl resize-y min-h-[120px]"></textarea>
                        </div>
                    </div>
                    <div class="lg:col-span-6 space-y-2.5 min-w-0">
                        <div class="space-y-1.5"><div class="flex flex-wrap items-center justify-between gap-1"><label class="font-bold text-slate-700">📍 พิกัดหมุดแผนงาน &amp; แผนที่เลือกหมุดอุปกรณ์ SCADA / เรดาร์</label><div class="flex flex-wrap gap-1"><button type="button" id="btnTogglePmFormMiniMap" onclick="togglePmFormMiniMap()" class="text-[10px] bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-lg font-bold">🗺️ จิ้มเลือกบนแมพ</button><button type="button" onclick="fillPmCurrentMobileGps()" class="text-[10px] bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-lg font-bold">📍 พิกัดฉัน</button><button type="button" onclick="openPmPlanInScadaSimulation('__FORM_DRAFT__')" class="text-[10px] bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-lg font-extrabold">🧪 ดูผังสกาด้าจำลอง</button></div></div><input type="text" id="pmCoordInput" oninput="onPmCoordTextManualInput(this.value)" placeholder="วางพิกัด เช่น 13.1361, 101.0322 หรือลิงก์ Google Maps" class="w-full px-3 py-2 bg-white font-mono"><div id="pmFormMiniMapWrap" class="hidden rounded-xl overflow-hidden border-2 border-indigo-300"><div class="bg-indigo-900 text-white text-[10px] font-bold px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5"><span class="truncate">👆 แตะหมุด SCADA เพิ่มรหัส หรือแตะพื้นแมพเลือกพิกัด</span><div class="flex items-center gap-1 shrink-0"><button type="button" id="pmMiniMapAutoCollapseBtn" onclick="togglePmMiniMapAutoCollapse()" class="md:hidden px-2 py-0.5 rounded bg-teal-400 text-slate-950 font-extrabold text-[10px] whitespace-nowrap">⚡ แตะจุดแล้วย่อ: เปิด</button><button type="button" id="pmMiniMapFsBtn" onclick="togglePmMiniMapFullscreen()" class="px-2 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[10px] whitespace-nowrap">⛶ ขยายเต็มจอ</button><button type="button" onclick="togglePmFormMiniMap('close_btn')" class="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[10px] whitespace-nowrap">✕ ซ่อนแมพ</button></div></div><div id="pmMiniMapScadaPickBar" class="bg-slate-800 text-white px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-700 text-[10.5px]"><div class="flex items-center gap-1 flex-wrap"><span class="text-slate-300 font-semibold">🎯 คลิกหมุดอุปกรณ์เข้า:</span><button type="button" id="pmMiniBarTargetBtn-22kV" onclick="setFormMiniMapPickTarget('22kV')" class="px-2 py-0.5 rounded bg-teal-500 text-slate-950 font-extrabold text-[10px] whitespace-nowrap">⚡ ระบบ 22kV</button><button type="button" id="pmMiniBarTargetBtn-115kV" onclick="setFormMiniMapPickTarget('115kV')" class="px-2 py-0.5 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 font-bold text-[10px] whitespace-nowrap">⚡ ระบบ 115kV</button></div><span id="pmMiniMapScadaCountBadge" class="text-[10px] text-amber-300 font-semibold">หมุด SCADA 0 จุด</span></div><div id="pmFormMiniLeafletMap" class="w-full h-44 lg:h-[420px] bg-slate-100"></div></div></div>
                    </div>
                </div></div>
                <div class="p-3 bg-slate-50 border-t flex items-center justify-between gap-2 shrink-0"><button type="button" id="pmDeleteBtnInModal" onclick="deletePmPlanFromModal()" class="hidden px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs">🗑️ ลบหมุดแผน</button><div class="flex gap-2 ml-auto"><button type="button" onclick="closePmPlanFormModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" id="pmSaveSubmitBtn" onclick="savePmPlanFromModal()" class="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-xl text-xs shadow">💾 บันทึกหมุดแผนงาน</button></div></div>
            </div></div>
            <div id="pmAlertPopupModal" class="fixed inset-0 bg-slate-950/75 hidden z-[1420] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border-2 border-amber-400 flex flex-col max-h-[88dvh]">
                <div class="px-4 py-3.5 bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 text-white flex justify-between items-center"><h3 id="pmAlertPopupTitle" class="font-extrabold text-sm">🔔 แจ้งเตือนหมุดแผนงานบำรุงรักษา</h3><button type="button" id="pmAlertPopupCloseX" onclick="document.getElementById('pmAlertPopupModal').classList.add('hidden')" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button></div>
                <div class="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-[11px]"><span id="pmAlertRepeatStatusHint" class="font-extrabold text-rose-700">🔊 เตือนซ้ำทุก 1 นาที จนกว่าจะกดรับทราบ</span><button type="button" id="pmPopupRepeatMinToggleBtn" onclick="togglePmRepeatEveryMinSetting()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg font-extrabold text-[10.5px] shadow-sm transition">🔁 เตือนซ้ำ: เปิด</button></div>
                <div id="pmAlertPopupBody" class="p-4 space-y-2 overflow-y-auto flex-1 bg-slate-50 text-xs"></div>
                <div class="p-3 bg-white border-t flex flex-wrap items-center justify-between gap-2"><button type="button" onclick="shareDailyOrAlertSummaryToLine()" class="px-3 py-2 bg-[#00B900] hover:bg-[#009900] text-white rounded-xl text-xs font-extrabold">💬 ส่งเข้า LINE</button><div class="flex gap-1.5"><button type="button" id="pmAlertModalCalOrLoginBtn" onclick="document.getElementById('pmAlertPopupModal').classList.add('hidden'); openPmCalendarModal();" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold">📅 ดูปฏิทิน/แมพ</button><button type="button" onclick="acknowledgeCurrentPmAlertRound()" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold shadow">✅ รับทราบรอบนี้</button></div></div>
            </div></div>
            <div id="pmPhotoLightboxModal" onclick="if(event.target===this) closePmPhotoLightbox();" class="fixed inset-0 bg-slate-950/92 hidden z-[1490] flex flex-col items-center justify-between p-3 sm:p-5 backdrop-blur-md select-none">
                <div class="w-full max-w-3xl flex items-center justify-between gap-2 text-white pt-[env(safe-area-inset-top)]">
                    <span id="pmLightboxCounter" class="bg-white/15 px-3 py-1 rounded-full text-xs font-extrabold">รูปที่ 1 / 1</span>
                    <button type="button" onclick="closePmPhotoLightbox()" class="bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1 rounded-xl text-xs font-extrabold shadow">✕ ปิดรูป</button>
                </div>
                <div class="relative flex-1 w-full max-w-4xl flex items-center justify-center my-2 overflow-hidden">
                    <button type="button" id="pmLightboxPrevBtn" onclick="stepPmPhotoLightbox(-1)" class="hidden absolute left-2 z-10 w-10 h-10 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-white/30 font-extrabold text-base items-center justify-center shadow-xl">◀</button>
                    <img id="pmLightboxImg" src="" alt="รูปประกอบแผนงาน PM" class="max-w-full max-h-[75dvh] object-contain rounded-xl shadow-2xl border border-white/15">
                    <button type="button" id="pmLightboxNextBtn" onclick="stepPmPhotoLightbox(1)" class="hidden absolute right-2 z-10 w-10 h-10 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-white/30 font-extrabold text-base items-center justify-center shadow-xl">▶</button>
                </div>
                <div class="w-full max-w-xl flex flex-wrap items-center justify-center gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                    <a id="pmLightboxDriveLink" href="#" target="_blank" rel="noopener noreferrer" class="bg-white/15 hover:bg-white/25 text-white px-3.5 py-2 rounded-xl text-xs font-bold border border-white/20">🔗 เปิดไฟล์ต้นฉบับ Drive</a>
                    <button type="button" id="pmLightboxShareLineBtn" onclick="shareFromPmPhotoLightbox()" class="hidden bg-[#00B900] hover:bg-[#009900] text-white px-4 py-2 rounded-xl text-xs font-extrabold shadow-lg">💬 ส่งรูป+ข้อความเข้า LINE</button>
                </div>
            </div>
            <div id="pmLineShareReadyModal" onclick="if(event.target===this) closePmLineShareReadyModal();" class="fixed inset-0 bg-slate-950/80 hidden z-[1495] flex items-center justify-center p-3 sm:p-4">
                <div id="pmLineShareModalCard" class="bg-white rounded-3xl shadow-2xl w-full max-w-md p-4 sm:p-5 space-y-3.5 border-2 border-[#00B900] text-center max-h-[90dvh] overflow-y-auto">
                    <div id="pmLineShareModalInner"></div>
                </div>
            </div>`);
    }

    function renderPmModalAdminBranchBar() {
        const wrap = document.getElementById('pmAdminBranchBarWrap');
        if (!wrap) return;
        if (!isUserCurrentlyLoggedIn() || !safeIsAdmin()) {
            wrap.classList.add('hidden');
            wrap.innerHTML = '';
            delete wrap.dataset.sig;
            return;
        }
        wrap.classList.remove('hidden');
        const branches = getAllKnownPmBranches();
        const curSel = normPmGrpRaw((typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') || rawGet('elec_app_current_group') || '');
        const sig = `${curSel}::${branches.join('|')}::${branches.map(g => Core?.getWorkerUrlForGroupFromCache?.(g) ? '1' : '0').join('')}`;
        if (wrap.dataset.sig === sig) return;
        wrap.dataset.sig = sig;
        const opts = `<option value="" ${!curSel ? 'selected' : ''}>👑 รวมทุกสาขาทั้งหมด (ดูภาพรวม)</option>` +
            branches.map(g => {
                const ext = Boolean(Core?.getWorkerUrlForGroupFromCache?.(g));
                return `<option value="${safeEscHtml(g)}" ${curSel === g ? 'selected' : ''}>🏢 ${safeEscHtml(g)}${ext ? ' (โหนดแยก)' : ''}</option>`;
            }).join('');
        wrap.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-[11px] font-extrabold text-amber-300 shrink-0">🏢 เลือกสาขาแผนงาน PM:</span><select id="pmModalAdminBranchSelect" onchange="onPmModalAdminBranchChange(this.value)" class="flex-1 max-w-sm min-w-[180px] px-2.5 py-1 rounded-lg bg-white text-slate-900 font-bold text-xs focus:outline-none">${opts}</select></div>`;
    }

    function onPmModalAdminBranchChange(selectedGrp) {
        if (!safeIsAdmin()) return;
        const clean = normPmGrpRaw(selectedGrp || '');
        if (!clean && isQuickInlineBoxVisible) {
            discardUnsavedQuickPhotos();
            isQuickInlineBoxVisible = false;
        }
        if (!clean && pmPinDropModeActive) cancelPmMapInteractiveModes();

        if (typeof window.onScadaAdminBranchChange === 'function') {
            window.onScadaAdminBranchChange(clean);
        } else if (typeof window.onTechAdminBranchChange === 'function') {
            window.onTechAdminBranchChange(clean);
        } else {
            rawSet('elec_app_current_group', clean);
            Core?.invalidateSheetCaches?.();
            if (typeof window.syncJobsFromCloud === 'function') window.syncJobsFromCloud(true);
            else if (typeof window.fetchCloudJobs === 'function') window.fetchCloudJobs(true);
        }
        rememberActiveAuthForLoggedOutAlerts();
        renderPmModalAdminBranchBar();
        if (typeof updateGroupAiKeyButtonsUI === 'function') updateGroupAiKeyButtonsUI();
        refreshPmAllViews();
        if (calendarLeftViewMode === 'map' && calendarMapInstance) {
            renderPmPinsOnTargetMap(calendarMapInstance, calendarPmLayer, calendarPmMarkersById, false);
            if (typeof renderZonesOnCalendarEmbeddedMap === 'function') renderZonesOnCalendarEmbeddedMap();
        }
    }

    function getEditingOrActivePmGroup() {
        if (editingPlanId) {
            const ex = pmPlans.find(p => p && p.id === editingPlanId);
            if (ex?.ownerGroup) return normPmGrp(ex.ownerGroup);
        }
        return getActivePmGroup();
    }

    // ========================================================================
    // 6.2 ฟังก์ชันจัดการเลือกรูป, พรีวิวรูปย่อ & เปิดขยายภาพเต็มจอ (Lightbox)
    // ========================================================================
    function renderPmModalPhotoPreviews() {
        const wrap = document.getElementById('pmModalPhotoPreviewWrap');
        const badge = document.getElementById('pmModalPhotoCountBadge');
        const camBtn = document.getElementById('pmModalBtnCamera');
        const galBtn = document.getElementById('pmModalBtnGallery');
        tempFormPhotoIds = normalizePmPhotoIds(tempFormPhotoIds);
        if (badge) badge.textContent = `${tempFormPhotoIds.length}/${MAX_PM_PHOTOS}`;
        const isFull = tempFormPhotoIds.length >= MAX_PM_PHOTOS || isUploadingModalPhotos;
        if (camBtn) camBtn.disabled = isFull;
        if (galBtn) galBtn.disabled = isFull;
        if (!wrap) return;
        if (!tempFormPhotoIds.length) {
            wrap.innerHTML = '<span class="text-[10.5px] text-slate-400 italic">ยังไม่มีรูปแนบ</span>';
            return;
        }
        wrap.innerHTML = tempFormPhotoIds.map((fid, idx) => {
            const safeFid = safeEscHtml(fid);
            const thumbSrc = safeEscHtml(getPmPhotoThumbUrl(fid, 400));
            const fallbackSrc = safeEscHtml(getPmPhotoDirectUrl(fid, 800));
            return `<div class="relative w-20 h-20 rounded-xl overflow-hidden border-2 border-violet-300 bg-white shadow-sm group"><img data-pm-fid="${safeFid}" src="${thumbSrc}" onclick="openPmRawPhotoLightbox(${idx}, 'modal')" onerror="if(!this.dataset.fbk){this.dataset.fbk='1';this.src='${fallbackSrc}';}" class="w-full h-full object-cover cursor-pointer"><button type="button" onclick="removePmModalPhotoAt(${idx})" title="ลบรูปนี้" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center justify-center shadow">&times;</button><span class="pointer-events-none absolute bottom-0.5 left-1 bg-slate-900/75 text-white text-[9px] font-bold px-1 rounded">${idx + 1}</span></div>`;
        }).join('');
    }

    function renderPmQuickPhotoPreviews() {
        const wrap = document.getElementById('pmQuickPhotoPreviewWrap');
        const cntEl = document.getElementById('pmQuickPhotoCountTxt');
        tempQuickPhotoIds = normalizePmPhotoIds(tempQuickPhotoIds);
        if (cntEl) cntEl.textContent = `${tempQuickPhotoIds.length}/${MAX_PM_PHOTOS}`;
        if (!wrap) return;
        if (!tempQuickPhotoIds.length) {
            wrap.classList.add('hidden');
            wrap.innerHTML = '';
            return;
        }
        wrap.classList.remove('hidden');
        wrap.innerHTML = tempQuickPhotoIds.map((fid, idx) => {
            const safeFid = safeEscHtml(fid);
            const thumbSrc = safeEscHtml(getPmPhotoThumbUrl(fid, 320));
            const fallbackSrc = safeEscHtml(getPmPhotoDirectUrl(fid, 600));
            return `<div class="relative w-14 h-14 rounded-xl overflow-hidden border border-violet-300 bg-white shadow-sm shrink-0"><img data-pm-fid="${safeFid}" src="${thumbSrc}" onclick="openPmRawPhotoLightbox(${idx}, 'quick')" onerror="if(!this.dataset.fbk){this.dataset.fbk='1';this.src='${fallbackSrc}';}" class="w-full h-full object-cover cursor-pointer"><button type="button" onclick="removePmQuickPhotoAt(${idx})" class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center">&times;</button></div>`;
        }).join('');
    }

    function triggerPmPhotoInput(targetMode, sourceType) {
        if (!canManagePmSchedule()) return;
        if (targetMode === 'quick' && !requirePmTargetBranchForAdmin('แนบรูปแผนงานด่วน')) return;
        if (targetMode === 'modal' && !editingPlanId && !requirePmTargetBranchForAdmin('แนบรูปแผนงานใหม่')) return;
        const curList = targetMode === 'quick' ? tempQuickPhotoIds : tempFormPhotoIds;
        if (curList.length >= MAX_PM_PHOTOS) {
            safeToast(`⚠️ แนบรูปภาพได้สูงสุด ${MAX_PM_PHOTOS} รูปต่อ 1 แผนงานครับ`);
            return;
        }
        const inputId = targetMode === 'quick'
            ? (sourceType === 'camera' ? 'pmQuickCameraInput' : 'pmQuickGalleryInput')
            : (sourceType === 'camera' ? 'pmModalCameraInput' : 'pmModalGalleryInput');
        const inp = document.getElementById(inputId);
        if (inp) { inp.value = ''; inp.click(); }
    }

    async function handlePmModalPhotoSelect(event) {
        const files = Array.from(event?.target?.files || []);
        if (event?.target) event.target.value = '';
        if (!files.length || !canManagePmSchedule()) return;
        const remain = MAX_PM_PHOTOS - tempFormPhotoIds.length;
        if (remain <= 0) { safeToast(`⚠️ แนบรูปครบ ${MAX_PM_PHOTOS} รูปแล้ว`); return; }
        const picked = files.slice(0, remain);
        if (files.length > remain) safeToast(`ℹ️ เลือกเพิ่มได้อีก ${remain} รูป (สูงสุด ${MAX_PM_PHOTOS} รูป/แผนงาน)`);

        const statusEl = document.getElementById('pmModalPhotoUploadStatus');
        isUploadingModalPhotos = true;
        statusEl?.classList.remove('hidden');
        renderPmModalPhotoPreviews();

        const titleHint = (document.getElementById('pmTitleInput')?.value || 'PM').trim();
        const targetOwnerGrp = getEditingOrActivePmGroup();
        let okCount = 0;
        try {
            for (let i = 0; i < picked.length; i++) {
                if (statusEl) statusEl.textContent = `⏳ กำลังอัปโหลดรูปที่ ${i + 1}/${picked.length}...`;
                const fid = await uploadSinglePmPhotoFile(picked[i], titleHint, targetOwnerGrp);
                if (fid) {
                    tempFormPhotoIds.push(fid);
                    sessionModalUploadedIds.push(fid);
                    okCount++;
                    renderPmModalPhotoPreviews();
                }
            }
            if (okCount > 0) safeToast(`📷 แนบรูปภาพสำเร็จ ${okCount} รูป`);
        } catch (err) {
            safeToast(`❌ อัปโหลดรูปไม่สำเร็จ: ${err?.message || err}`);
        } finally {
            isUploadingModalPhotos = false;
            statusEl?.classList.add('hidden');
            renderPmModalPhotoPreviews();
        }
    }

    function removePmModalPhotoAt(idx) {
        const removed = tempFormPhotoIds.splice(idx, 1)[0];
        renderPmModalPhotoPreviews();
        if (removed && sessionModalUploadedIds.includes(removed) && !originalEditingPhotoIds.includes(removed)) {
            sessionModalUploadedIds = sessionModalUploadedIds.filter(id => id !== removed);
            trashUnusedPmPhotoIdsInBackground([removed], getEditingOrActivePmGroup());
        }
    }

    async function handlePmQuickPhotoSelect(event) {
        const files = Array.from(event?.target?.files || []);
        if (event?.target) event.target.value = '';
        if (!files.length || !canManagePmSchedule()) return;
        if (!requirePmTargetBranchForAdmin('แนบรูปแผนงานด่วน')) return;
        const remain = MAX_PM_PHOTOS - tempQuickPhotoIds.length;
        if (remain <= 0) { safeToast(`⚠️ แนบรูปครบ ${MAX_PM_PHOTOS} รูปแล้ว`); return; }
        const picked = files.slice(0, remain);

        const statusEl = document.getElementById('pmQuickPhotoUploadStatus');
        isUploadingQuickPhotos = true;
        statusEl?.classList.remove('hidden');
        const titleHint = (document.getElementById('pmQuickTitleInput')?.value || 'PM').trim();
        const activeGrp = getActivePmGroup();
        let okCount = 0;
        try {
            for (let i = 0; i < picked.length; i++) {
                if (statusEl) statusEl.textContent = `⏳ กำลังอัปโหลดรูป ${i + 1}/${picked.length}...`;
                const fid = await uploadSinglePmPhotoFile(picked[i], titleHint, activeGrp);
                if (fid) {
                    tempQuickPhotoIds.push(fid);
                    okCount++;
                    renderPmQuickPhotoPreviews();
                }
            }
            if (okCount > 0) safeToast(`📷 แนบรูปด่วนสำเร็จ ${okCount} รูป`);
        } catch (err) {
            safeToast(`❌ อัปโหลดรูปไม่สำเร็จ: ${err?.message || err}`);
        } finally {
            isUploadingQuickPhotos = false;
            statusEl?.classList.add('hidden');
            renderPmQuickPhotoPreviews();
        }
    }

    function removePmQuickPhotoAt(idx) {
        const removed = tempQuickPhotoIds.splice(idx, 1)[0];
        renderPmQuickPhotoPreviews();
        if (removed) trashUnusedPmPhotoIdsInBackground([removed], getActivePmGroup());
    }

    function revokeLightboxObjectUrlPm() {
        if (lightboxActiveObjectUrl) {
            try { URL.revokeObjectURL(lightboxActiveObjectUrl); } catch (e) {}
            lightboxActiveObjectUrl = '';
        }
    }

    function refreshPmLightboxView() {
        const modal = document.getElementById('pmPhotoLightboxModal');
        const imgEl = document.getElementById('pmLightboxImg');
        const cntEl = document.getElementById('pmLightboxCounter');
        const prevBtn = document.getElementById('pmLightboxPrevBtn');
        const nextBtn = document.getElementById('pmLightboxNextBtn');
        const driveLink = document.getElementById('pmLightboxDriveLink');
        const shareBtn = document.getElementById('pmLightboxShareLineBtn');
        if (!modal || !imgEl || !lightboxPhotoIds.length) return;

        revokeLightboxObjectUrlPm();
        const fid = lightboxPhotoIds[lightboxActiveIdx] || lightboxPhotoIds[0];
        delete imgEl.dataset.fbk;
        imgEl.onerror = function () {
            if (!this.dataset.fbk) {
                this.dataset.fbk = '1';
                this.src = getPmPhotoThumbUrl(fid, 1200);
            }
        };
        imgEl.src = getPmPhotoDirectUrl(fid, 1600);
        if (cntEl) cntEl.textContent = `📷 รูปที่ ${lightboxActiveIdx + 1} / ${lightboxPhotoIds.length}`;
        if (driveLink) {
            if (isEmbeddedDataPmPhotoId(fid)) {
                const inlineSrc = resolveInlineOrVaultPhotoSrc(fid);
                let dlHref = inlineSrc;
                try {
                    const cachedBlob = pmPhotoBlobCache.get(fid) || (isValidImageDataUrlPm(inlineSrc) ? base64ToBlobPm(inlineSrc) : null);
                    if (cachedBlob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                        rememberPmPhotoBlob(fid, cachedBlob);
                        lightboxActiveObjectUrl = URL.createObjectURL(cachedBlob);
                        dlHref = lightboxActiveObjectUrl;
                    }
                } catch (e) {}
                driveLink.href = dlHref;
                driveLink.setAttribute('download', `PEA_PM_${lightboxActiveIdx + 1}.jpg`);
                driveLink.textContent = '💾 ดาวน์โหลดรูปต้นฉบับ';
            } else {
                driveLink.removeAttribute('download');
                driveLink.href = getPmPhotoDriveViewUrl(fid);
                driveLink.textContent = '🔗 เปิดไฟล์ต้นฉบับ Drive';
            }
        }
        const hasMulti = lightboxPhotoIds.length > 1;
        if (prevBtn) { prevBtn.classList.toggle('hidden', !hasMulti); prevBtn.classList.toggle('flex', hasMulti); }
        if (nextBtn) { nextBtn.classList.toggle('hidden', !hasMulti); nextBtn.classList.toggle('flex', hasMulti); }
        if (shareBtn) shareBtn.classList.toggle('hidden', !lightboxSourcePlanId);
        modal.classList.remove('hidden');
    }

    function openPmPhotoLightbox(planId, startIdx = 0) {
        injectPmModalsDOM();
        const item = getAllVisibleCalendarItems().find(x => x.id === planId);
        const pIds = normalizePmPhotoIds(item);
        if (!pIds.length) return;
        lightboxPhotoIds = pIds;
        lightboxActiveIdx = Math.max(0, Math.min(Number(startIdx) || 0, pIds.length - 1));
        lightboxSourcePlanId = planId;
        refreshPmLightboxView();
    }

    function openPmRawPhotoLightbox(startIdx = 0, mode = 'modal') {
        injectPmModalsDOM();
        const pIds = normalizePmPhotoIds(mode === 'quick' ? tempQuickPhotoIds : tempFormPhotoIds);
        if (!pIds.length) return;
        lightboxPhotoIds = pIds;
        lightboxActiveIdx = Math.max(0, Math.min(Number(startIdx) || 0, pIds.length - 1));
        lightboxSourcePlanId = '';
        refreshPmLightboxView();
    }

    function stepPmPhotoLightbox(delta) {
        if (lightboxPhotoIds.length <= 1) return;
        lightboxActiveIdx = (lightboxActiveIdx + delta + lightboxPhotoIds.length) % lightboxPhotoIds.length;
        refreshPmLightboxView();
    }

    function closePmPhotoLightbox() {
        revokeLightboxObjectUrlPm();
        document.getElementById('pmPhotoLightboxModal')?.classList.add('hidden');
        const imgEl = document.getElementById('pmLightboxImg');
        if (imgEl) imgEl.src = '';
    }

    function shareFromPmPhotoLightbox() {
        if (!lightboxSourcePlanId) return;
        const pid = lightboxSourcePlanId;
        closePmPhotoLightbox();
        shareSinglePmPlanToLine(pid);
    }

    // ========================================================================
    // 7. ช่องพิมพ์แผนงานด่วน (รองรับแนบรูปสูงสุด 3 รูป + พิมพ์ด้วยเสียง + ล็อกสาขาแอดมิน)
    // ========================================================================
    function syncQuickAlertTimeLabel() {
        const inp = document.getElementById('pmQuickAlertTimeInput'), ph = document.getElementById('pmQuickAlertTimePlaceholder'), clr = document.getElementById('pmQuickAlertTimeClearBtn');
        const hasVal = Boolean(inp && inp.value && inp.value.trim());
        if (ph) ph.classList.toggle('hidden', hasVal);
        if (clr) { clr.classList.toggle('hidden', !hasVal); clr.classList.toggle('flex', hasVal); }
    }
    function clearQuickAlertTimeInput() { const inp = document.getElementById('pmQuickAlertTimeInput'); if (inp) inp.value = ''; syncQuickAlertTimeLabel(); }

    function injectQuickAddBoxIntoCalendar() {
        const listHdr = document.getElementById('pmSelectedListHeader');
        if (!listHdr || !listHdr.parentElement || document.getElementById('pmQuickInlineBox')) return;
        const catOptions = Object.values(PM_CATEGORIES).map(c => `<option value="${c.key}">${c.icon} ${c.name}</option>`).join('');
        const box = document.createElement('div');
        box.id = 'pmQuickInlineBox';
        box.className = 'hidden pm-edit-only p-3 rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50/85 to-teal-50 border-2 border-indigo-300 shadow-sm space-y-2.5 transition-all';
        box.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-1.5"><span class="text-[11px] font-extrabold text-indigo-950 flex items-center gap-1"><span>✍️ แผนวันที่:</span><span id="pmQuickTargetDateBadge" class="bg-indigo-600 text-white px-2 py-0.5 rounded-md text-[10px] font-extrabold">-</span></span><button type="button" onclick="expandQuickInputToFullModal()" class="bg-white hover:bg-indigo-600 text-indigo-700 hover:text-white border-2 border-indigo-400 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow-sm transition flex items-center gap-1 shrink-0">📝 เพิ่มรายละเอียด</button></div>
            <div class="relative flex items-center gap-1.5"><div class="relative flex-1"><input type="text" id="pmQuickTitleInput" onkeydown="if(event.key==='Enter'){ event.preventDefault(); submitQuickInlinePmPlan(); }" placeholder="🏷️ พิมพ์ชื่อแผนงาน..." class="w-full px-3 py-2 pr-9 text-xs font-semibold text-slate-800 bg-white border border-indigo-300 rounded-xl focus:outline-none"><button type="button" onclick="startPmQuickVoiceInput()" title="พูดเพื่อพิมพ์แผนงาน" class="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 p-1 text-sm leading-none">🎙️</button></div><button type="button" id="pmQuickSubmitBtn" onclick="submitQuickInlinePmPlan()" class="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-3 py-2 rounded-xl text-xs shadow-sm transition">💾 บันทึก</button></div>
            <div class="grid grid-cols-12 gap-2 items-end"><div class="col-span-7"><label for="pmQuickCategorySelect" class="block text-[10px] font-bold text-slate-600 mb-0.5 pl-0.5">📂 ประเภทงาน</label><select id="pmQuickCategorySelect" class="w-full px-2 py-1.5 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded-lg">${catOptions}</select></div><div class="col-span-5"><label for="pmQuickTimeInput" class="block text-[10px] font-bold text-slate-600 mb-0.5 pl-0.5">🕒 ช่วงเวลาทำงาน</label><input type="text" id="pmQuickTimeInput" value="09.00-12.00" placeholder="09.00-12.00" class="w-full px-2 py-1.5 text-[11px] font-semibold text-center text-slate-700 bg-white border border-slate-300 rounded-lg"></div></div>
            <div class="bg-amber-50/95 border border-amber-300 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2"><label for="pmQuickAlertTimeInput" class="text-[11px] font-extrabold text-amber-900 flex items-center gap-1 shrink-0 cursor-pointer"><span>🔔 เวลาเตือนพิเศษ:</span></label><div class="flex items-center gap-1 flex-1 justify-end min-w-0"><div class="relative flex-1 max-w-[155px]"><input type="time" id="pmQuickAlertTimeInput" onclick="if(this.showPicker){try{this.showPicker();}catch(e){}}" onchange="syncQuickAlertTimeLabel()" oninput="syncQuickAlertTimeLabel()" title="ตั้งเวลาเตือนพิเศษเฉพาะงานนี้ (เว้นว่าง = เตือนรอบ 00:00 และ 07:00 น.)" class="w-full px-2.5 py-1 text-[11px] font-mono font-extrabold text-indigo-900 bg-white border border-amber-400 rounded-lg focus:outline-none cursor-pointer"><span id="pmQuickAlertTimePlaceholder" class="pointer-events-none absolute inset-y-[2px] left-2 right-6 flex items-center gap-1 bg-white text-[10.5px] font-bold text-amber-700 truncate">⏰ แตะตั้งเวลา</span></div><button type="button" id="pmQuickAlertTimeClearBtn" onclick="clearQuickAlertTimeInput()" title="ล้างเวลาเตือนพิเศษ" class="hidden shrink-0 w-6 h-6 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-600 border border-rose-200 font-extrabold text-xs items-center justify-center">&times;</button></div></div>
            <div><div class="flex items-center justify-between gap-1 mb-0.5"><label for="pmQuickCoordInput" class="block text-[10px] font-bold text-slate-600 pl-0.5">📍 พิกัดหมุดแผนงาน (ถ้ามี)</label><button type="button" onclick="if(window.openUniversalPeaGpsPicker) window.openUniversalPeaGpsPicker({ inputId: 'pmQuickCoordInput', title: 'เลือกพิกัดหมุดแผน PM ด่วน' })" class="px-2 py-0.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold whitespace-nowrap shrink-0">🗺️ เลือกพิกัดในแมป</button></div><input type="text" id="pmQuickCoordInput" onkeydown="if(event.key==='Enter'){ event.preventDefault(); submitQuickInlinePmPlan(); }" placeholder="วางพิกัด Lat, Lon หรือลิงก์ Google Maps" class="w-full px-2.5 py-1.5 text-[10.5px] font-mono text-slate-700 bg-white border border-slate-300 rounded-lg"></div>
            <div class="bg-violet-50/90 border border-violet-200 rounded-xl px-2.5 py-1.5 space-y-1.5">
                <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[10.5px] font-extrabold text-violet-900">📷 รูปประกอบ (<span id="pmQuickPhotoCountTxt">0/${MAX_PM_PHOTOS}</span>)</span>
                    <div class="flex items-center gap-1">
                        <button type="button" onclick="triggerPmPhotoInput('quick', 'camera')" class="bg-violet-600 hover:bg-violet-700 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold">📸 ถ่ายรูป</button>
                        <button type="button" onclick="triggerPmPhotoInput('quick', 'gallery')" class="bg-white hover:bg-violet-100 text-violet-800 border border-violet-300 px-2 py-0.5 rounded-lg text-[10px] font-bold">🖼️ เลือกรูป</button>
                    </div>
                </div>
                <input type="file" id="pmQuickCameraInput" accept="image/*" capture="environment" class="hidden" onchange="handlePmQuickPhotoSelect(event)">
                <input type="file" id="pmQuickGalleryInput" accept="image/*" multiple class="hidden" onchange="handlePmQuickPhotoSelect(event)">
                <div id="pmQuickPhotoUploadStatus" class="hidden text-[10px] font-bold text-amber-700 animate-pulse">⏳ กำลังอัปโหลดรูป...</div>
                <div id="pmQuickPhotoPreviewWrap" class="hidden flex items-center gap-1.5 overflow-x-auto pt-0.5"></div>
            </div>`;
        listHdr.parentElement.insertBefore(box, listHdr);
        syncQuickAlertTimeLabel(); updateQuickInlineBoxUI();
    }

    function discardUnsavedQuickPhotos() {
        if (!tempQuickPhotoIds.length) return;
        const unsaved = [...tempQuickPhotoIds];
        tempQuickPhotoIds = [];
        renderPmQuickPhotoPreviews();
        trashUnusedPmPhotoIdsInBackground(unsaved, getActivePmGroup());
    }

    function updateQuickInlineBoxUI() {
        const box = document.getElementById('pmQuickInlineBox'), primaryBtn = document.getElementById('pmAddPlanPrimaryBtn'), allow = canManagePmSchedule();
        if (primaryBtn) {
            primaryBtn.classList.toggle('hidden', !allow);
            primaryBtn.textContent = isQuickInlineBoxVisible ? '✕ ปิดช่องพิมพ์' : '➕ ปักแผนใหม่';
            primaryBtn.className = isQuickInlineBoxVisible ? 'pm-edit-only shrink-0 bg-slate-600 hover:bg-slate-700 text-white px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-sm transition' : 'pm-edit-only shrink-0 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-sm transition';
        }
        if (!box) return;
        box.classList.toggle('hidden', !(allow && isQuickInlineBoxVisible));
        const dateBadge = document.getElementById('pmQuickTargetDateBadge');
        if (dateBadge) dateBadge.textContent = `${formatThaiDateShort(selectedDateIso || getTodayIso())} • ${getActivePmGroup()}`;
    }

    function togglePmQuickInlineBox(forceState) {
        if (!canManagePmSchedule()) { safeToast('🔒 เฉพาะแอดมินและผู้ใช้งานทั่วไปเท่านั้นที่เพิ่มแผนงานได้'); return; }
        injectQuickAddBoxIntoCalendar();
        const nextState = typeof forceState === 'boolean' ? forceState : !isQuickInlineBoxVisible;
        if (nextState && !requirePmTargetBranchForAdmin('ปักแผนงานใหม่')) return;
        if (!nextState && isQuickInlineBoxVisible) discardUnsavedQuickPhotos();
        isQuickInlineBoxVisible = nextState;
        if (isQuickInlineBoxVisible && currentFilterStatus !== 'day') { currentFilterStatus = 'day'; renderPmSelectedDayList(); }
        syncQuickAlertTimeLabel(); renderPmQuickPhotoPreviews(); updateQuickInlineBoxUI();
        if (isQuickInlineBoxVisible) setTimeout(() => document.getElementById('pmQuickTitleInput')?.focus(), 60);
    }

    function focusQuickInlineInputForDate(isoStr) {
        if (!canManagePmSchedule()) return;
        if (!requirePmTargetBranchForAdmin('ปักแผนงานใหม่')) return;
        const cleanIso = normalizePmDateIso(isoStr);
        if (cleanIso) selectedDateIso = cleanIso;
        currentFilterStatus = 'day'; isQuickInlineBoxVisible = true;
        renderPmCalendarGrid(); renderPmSelectedDayList(); syncQuickAlertTimeLabel(); updateQuickInlineBoxUI();
        setTimeout(() => document.getElementById('pmQuickTitleInput')?.focus(), 60);
    }

    function startPmQuickVoiceInput() {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { safeToast('⚠️ เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง'); return; }
        const inp = document.getElementById('pmQuickTitleInput'); if (!inp) return;
        const rec = new SR(); rec.lang = 'th-TH';
        rec.onstart = () => safeToast('🎙️ กำลังฟัง... พูดรายละเอียดแผนงานได้เลยครับ');
        rec.onresult = e => { const tr = (e.results?.[0]?.[0]?.transcript || '').trim(); if (tr) { inp.value = (inp.value ? inp.value + ' ' : '') + tr; inp.focus(); } };
        rec.onerror = () => safeToast('❌ รับเสียงไม่สำเร็จ กรุณาลองใหม่');
        rec.start();
    }

    function expandQuickInputToFullModal() {
        if (!canManagePmSchedule()) return;
        if (!requirePmTargetBranchForAdmin('เพิ่มแผนงานใหม่')) return;
        if (isUploadingQuickPhotos) { safeToast('⏳ กรุณารออัปโหลดรูปสักครู่ก่อนขยายฟอร์ม'); return; }
        const typedTitle = (document.getElementById('pmQuickTitleInput')?.value || '').trim(), typedCat = document.getElementById('pmQuickCategorySelect')?.value || 'tree';
        const typedTime = (document.getElementById('pmQuickTimeInput')?.value || '').trim(), typedAlertTime = normalizeTimeHHMM(document.getElementById('pmQuickAlertTimeInput')?.value || ''), typedCoord = (document.getElementById('pmQuickCoordInput')?.value || '').trim();
        const carriedPhotos = [...tempQuickPhotoIds];
        tempQuickPhotoIds = [];
        renderPmQuickPhotoPreviews();
        openPmPlanFormModal(null, selectedDateIso || getTodayIso());
        if (carriedPhotos.length > 0) {
            tempFormPhotoIds = normalizePmPhotoIds(carriedPhotos);
            sessionModalUploadedIds.push(...tempFormPhotoIds);
            renderPmModalPhotoPreviews();
        }
        if (typedTitle) document.getElementById('pmTitleInput').value = typedTitle;
        if (typedCat) document.getElementById('pmCategorySelect').value = typedCat;
        if (typedTime) document.getElementById('pmTimeSlotInput').value = typedTime;
        if (typedAlertTime) { document.getElementById('pmAlertModeSelect').value = 'both'; onPmAlertModeChange('both'); addPmCustomTimeChip(typedAlertTime); }
        if (typedCoord) { document.getElementById('pmCoordInput').value = typedCoord; onPmCoordTextManualInput(typedCoord); }
    }

    async function submitQuickInlinePmPlan() {
        if (!canManagePmSchedule()) return;
        if (!requirePmTargetBranchForAdmin('บันทึกแผนงานด่วน')) return;
        if (isUploadingQuickPhotos) { safeToast('⏳ กรุณารออัปโหลดรูปภาพให้เสร็จก่อนกดบันทึกครับ'); return; }
        const titleEl = document.getElementById('pmQuickTitleInput'), catEl = document.getElementById('pmQuickCategorySelect');
        const timeEl = document.getElementById('pmQuickTimeInput'), alertTimeEl = document.getElementById('pmQuickAlertTimeInput');
        const coordEl = document.getElementById('pmQuickCoordInput'), submitBtn = document.getElementById('pmQuickSubmitBtn');
        const rawTitle = (titleEl?.value || '').trim();
        if (!rawTitle) { safeToast('✍️ กรุณาพิมพ์ชื่อแผนงานก่อนกดบันทึก'); titleEl?.focus(); return; }
        const rawCoord = (coordEl?.value || '').trim();
        let parsedCoord = null;
        if (rawCoord) {
            if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '⏳...'; }
            try { parsedCoord = await parsePmCoordOrShortLink(rawCoord); }
            catch (e) { parsedCoord = null; }
            finally { if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '💾 บันทึก'; } }
            if (!parsedCoord) { safeToast('❌ พิกัดหรือลิงก์ไม่ถูกต้อง (เว้นว่างได้หากไม่ระบุพิกัด)'); return; }
        }
        const targetDate = normalizePmDateIso(selectedDateIso) || getTodayIso();
        const customT = normalizeTimeHHMM(alertTimeEl?.value || ''), myGrp = getActivePmGroup();
        const curUser = (rawGet('elec_app_current_user') || 'admin').trim(), nowIso = nextPmUpdatedIso(safeGetLocMap()[PM_LOC_PREFIX + myGrp]?.updatedAt);
        const finalQuickPhotos = normalizePmPhotoIds(tempQuickPhotoIds);
        const newPlan = {
            id: 'pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), title: rawTitle, category: catEl?.value || 'tree', pinColor: 'auto',
            photoIds: finalQuickPhotos, pubPlaces: '',
            alertMode: customT ? 'both' : 'standard', customAlertTimes: customT ? [customT] : [], alertBaselineAt: getMinuteFloorIso(), createdAt: nowIso, date: targetDate,
            timeSlot: (timeEl?.value || '').trim() || '09.00-12.00', notifyDaysBefore: 3, repeatMonths: 0, equipCode: '', feeder: '', note: '',
            lat: parsedCoord ? parsedCoord.lat : null, lon: parsedCoord ? parsedCoord.lon : null,
            gpsLink: parsedCoord ? `https://www.google.com/maps?q=${parsedCoord.lat.toFixed(6)},${parsedCoord.lon.toFixed(6)}` : '',
            status: 'pending', ownerGroup: myGrp, createdBy: curUser, updatedBy: curUser, updatedAt: nowIso
        };
        loadPmPlansFromStorage(); pmPlans.push(newPlan); preAckPastSlotsForPlanToday(newPlan);
        tempQuickPhotoIds = []; renderPmQuickPhotoPreviews();
        if (titleEl) titleEl.value = ''; if (coordEl) coordEl.value = ''; if (alertTimeEl) alertTimeEl.value = '';
        syncQuickAlertTimeLabel(); currentFilterStatus = 'day';
        await savePmPlansAndSync(true, [myGrp]);
        safeToast(`✅ บันทึกแผนงานวันที่ ${formatThaiDateShort(targetDate)}${finalQuickPhotos.length ? ` (พร้อมรูป ${finalQuickPhotos.length} รูป)` : ''} เรียบร้อยแล้ว`);
        titleEl?.focus();
    }

    function quickEditPmPlanTitle(planId) {
        if (!canManagePmSchedule()) return;
        loadPmPlansFromStorage();
        const target = pmPlans.find(p => p.id === planId && !p.pmDeleted); if (!target) return;
        window.showCustomPrompt('แก้ไขข้อความแผนงานด่วน:', target.title, async function (newVal) {
            const trimmed = String(newVal || '').trim();
            if (!trimmed || trimmed === target.title) return;
            const ownerGrp = normPmGrp(target.ownerGroup || getActivePmGroup());
            target.title = trimmed;
            target.ownerGroup = ownerGrp;
            target.updatedBy = (rawGet('elec_app_current_user') || 'admin').trim();
            target.updatedAt = nextPmUpdatedIso(target.updatedAt);
            await savePmPlansAndSync(true, [ownerGrp]);
            safeToast('✅ อัปเดตข้อความแผนงานแล้ว');
        }, '✏️ แก้ไขข้อความแผนงาน');
    }

    // ========================================================================
    // 8. ตารางปฏิทินรายเดือน (ยึดเวลาไทย GMT+7), แผนที่หมุดแผนงาน & การสลับมุมมอง
    // ========================================================================
    async function initCalendarEmbeddedMap() {
        const mapEl = document.getElementById('pmCalendarEmbeddedMap'); if (!mapEl) return;
        if (!(await ensureLeafletReady()) || typeof L === 'undefined') { safeToast('⚠️ ไม่สามารถโหลดไลบรารีแผนที่ได้ กรุณาตรวจสอบอินเทอร์เน็ต'); return; }
        if (!calendarMapInstance) {
            const defCenter = window.lastKnownTechCoords ? [window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon] : [13.1361, 101.0322];
            calendarMapInstance = L.map('pmCalendarEmbeddedMap').setView(defCenter, 12);
            const gStreets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom: 20, attribution: '© Google Maps' }).addTo(calendarMapInstance);
            const gHybrid = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 20, attribution: '© Google Maps' });
            L.control.layers({ '🗺️ ถนน': gStreets, '🛰️ ดาวเทียม': gHybrid }, null, { position: 'topright' }).addTo(calendarMapInstance);
            calendarPmLayer = L.layerGroup().addTo(calendarMapInstance);
            mapEl.addEventListener('contextmenu', ev => { if (pmPinDropModeActive || pmPinMoveTargetId) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);
            calendarMapInstance.on('click', e => {
                if (!e.latlng || !canManagePmSchedule()) return;
                if (pmPinMoveTargetId) commitMovedPmPlanPinLocation(pmPinMoveTargetId, e.latlng.lat, e.latlng.lng);
                else if (pmPinDropModeActive) { const { lat, lng } = e.latlng; cancelPmMapInteractiveModes(); openPmPlanFormModal(null, selectedDateIso || getTodayIso(), lat, lng); }
            });
        }
        setTimeout(() => {
            calendarMapInstance.invalidateSize();
            renderPmPinsOnTargetMap(calendarMapInstance, calendarPmLayer, calendarPmMarkersById, false);
            if (typeof renderZonesOnCalendarEmbeddedMap === 'function') renderZonesOnCalendarEmbeddedMap();
        }, 100);
    }

    function fitCalendarEmbeddedMapPins() {
        if (!calendarMapInstance) return;
        const pts = getActiveCalendarMapPinItems().map(i => [parseFloat(i.lat), parseFloat(i.lon)]);
        if (!pts.length) { safeToast('⚠️ ยังไม่มีหมุดแผนงานรอดำเนินการที่ระบุพิกัดในกลุ่มนี้'); return; }
        calendarMapInstance.invalidateSize(); calendarMapInstance.fitBounds(pts, { padding: [35, 35], maxZoom: 16 });
    }

    async function switchCalendarLeftViewMode(mode, skipAutoFit = false) {
        calendarLeftViewMode = mode === 'map' ? 'map' : 'grid';
        const isMap = (calendarLeftViewMode === 'map');
        document.getElementById('pmCalendarGridPanel')?.classList.toggle('hidden', isMap);
        document.getElementById('pmCalendarMapPanel')?.classList.toggle('hidden', !isMap);
        const btnGrid = document.getElementById('pmViewTab-grid'), btnMap = document.getElementById('pmViewTab-map');
        if (btnGrid) btnGrid.className = !isMap ? 'px-3 py-1 rounded-lg bg-indigo-600 text-white shadow-sm' : 'px-3 py-1 rounded-lg text-slate-600 hover:bg-slate-200/60';
        if (btnMap) btnMap.className = isMap ? 'px-3 py-1 rounded-lg bg-indigo-600 text-white shadow-sm' : 'px-3 py-1 rounded-lg text-slate-600 hover:bg-slate-200/60';
        if (isMap) { await initCalendarEmbeddedMap(); if (!skipAutoFit) setTimeout(fitCalendarEmbeddedMapPins, 200); }
        else cancelPmMapInteractiveModes();
    }

    function openPmCalendarModal(presetDateIso = null) {
        injectPmModalsDOM(); ensurePmOutageZoneUiInjected(); injectQuickAddBoxIntoCalendar(); renderPmModalAdminBranchBar();
        if (pmPinDropModeActive || pmPinMoveTargetId) cancelPmMapInteractiveModes();
        if (tempQuickPhotoIds.length > 0) discardUnsavedQuickPhotos();
        isQuickInlineBoxVisible = false; setPmDesktopModalWidth(desktopModalWidthMode || '80vw');
        if (!document.getElementById('pmFullMonthFitStyle')) {
            const fitSt = document.createElement('style'); fitSt.id = 'pmFullMonthFitStyle';
            fitSt.textContent = `@media (max-width:639px){#pmCalendarModal .pm-day-cell{min-height:50px!important;padding:3px!important;}#pmCalendarDaysGrid{gap:4px!important;}}#pmCalendarMonthTitle,#pmCalendarGridPanel button[onclick="jumpPmCalendarToday()"]{white-space:nowrap;}`;
            document.head.appendChild(fitSt);
        }
        calendarLeftViewMode = 'grid';
        document.getElementById('pmCalendarGridPanel')?.classList.remove('hidden');
        document.getElementById('pmCalendarMapPanel')?.classList.add('hidden');
        const btnGrid = document.getElementById('pmViewTab-grid'), btnMap = document.getElementById('pmViewTab-map');
        if (btnGrid) btnGrid.className = 'px-3 py-1 rounded-lg bg-indigo-600 text-white shadow-sm';
        if (btnMap) btnMap.className = 'px-3 py-1 rounded-lg text-slate-600 hover:bg-slate-200/60';

        const cleanPreset = normalizePmDateIso(presetDateIso);
        if (cleanPreset) {
            selectedDateIso = cleanPreset;
            const [y, m] = cleanPreset.split('-').map(Number);
            viewYear = y; viewMonth = m - 1;
        } else {
            const bkk = getBangkokNowParts(Date.now());
            viewYear = bkk.year; viewMonth = bkk.month; selectedDateIso = bkk.isoDate;
        }
        currentFilterStatus = 'day';
        const calModal = document.getElementById('pmCalendarModal'); calModal?.classList.remove('hidden');
        renderPmCalendarGrid(); renderPmSelectedDayList(); refreshPmAllViews();
        const scrollWrap = calModal?.querySelector('.pm-desktop-split');
        if (scrollWrap) { scrollWrap.scrollTop = 0; requestAnimationFrame(() => { scrollWrap.scrollTop = 0; }); }
    }

    function closePmCalendarModal() { discardUnsavedQuickPhotos(); isQuickInlineBoxVisible = false; cancelPmMapInteractiveModes(); document.getElementById('pmCalendarModal')?.classList.add('hidden'); }
    function changePmCalendarMonth(delta) {
        const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
        viewYear = d.getUTCFullYear(); viewMonth = d.getUTCMonth();
        renderPmCalendarGrid(); renderPmSelectedDayList();
    }
    function jumpPmCalendarToday() {
        const bkk = getBangkokNowParts(Date.now());
        viewYear = bkk.year; viewMonth = bkk.month; selectedDateIso = bkk.isoDate;
        currentFilterStatus = 'day';
        renderPmCalendarGrid(); renderPmSelectedDayList(); updateQuickInlineBoxUI();
    }
    function selectPmCalendarDate(isoStr) {
        const cleanIso = normalizePmDateIso(isoStr) || isoStr;
        selectedDateIso = cleanIso;
        const mParts = String(cleanIso || '').match(/^(\d{4})-(\d{2})-\d{2}$/);
        if (mParts) {
            const ty = Number(mParts[1]), tm = Number(mParts[2]) - 1;
            if (Number.isFinite(ty) && tm >= 0 && tm <= 11) {
                viewYear = ty;
                viewMonth = tm;
            }
        }
        currentFilterStatus = 'day';
        renderPmCalendarGrid();
        renderPmSelectedDayList();
        updateQuickInlineBoxUI();
    }
    function setPmListStatusFilter(filterVal) { currentFilterStatus = filterVal || 'day'; renderPmSelectedDayList(); }
    function toggleShowScadaDueOnCalendar(checked) { showScadaDuePins = Boolean(checked); rawSet(PM_SHOW_SCADA_DUE_KEY, String(showScadaDuePins)); refreshPmAllViews(); }
    // ===== จบพาทที่ 4 / 6 ของไฟล์ pm-calendar.js (v7.8) =====
        // ===== เริ่มพาทที่ 5 / 6 ของไฟล์ pm-calendar.js (v7.8 — วางต่อจากพาทที่ 4 / 6) =====
    function renderPmCalendarGrid() {
        const gridEl = document.getElementById('pmCalendarDaysGrid'), titleEl = document.getElementById('pmCalendarMonthTitle');
        const summaryEl = document.getElementById('pmMonthSummaryBar'), grpBadge = document.getElementById('pmHeaderGroupBadge');
        const scadaChk = document.getElementById('pmShowScadaDueChk'), mapCntEl = document.getElementById('pmCalMapPinCount');
        if (!gridEl) return;
        renderPmModalAdminBranchBar();
        const allItems = getAllVisibleCalendarItems(), pinnedItemsCnt = allItems.filter(i => i.status !== 'done' && Boolean(normalizeValidPmLatLonPairSync(i.lat, i.lon))).length;
        if (grpBadge) grpBadge.textContent = `🏢 ${getActivePmScopeLabel()}`;
        if (scadaChk) scadaChk.checked = showScadaDuePins;
        if (mapCntEl) mapCntEl.textContent = String(pinnedItemsCnt);
        if (titleEl) titleEl.textContent = `${THAI_MONTHS[viewMonth]} ${viewYear + 543}`;
        updateQuickInlineBoxUI();

        const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`, monthItems = allItems.filter(it => String(it.date || '').startsWith(monthPrefix));
        const byDate = new Map(); monthItems.forEach(it => { if (!byDate.has(it.date)) byDate.set(it.date, []); byDate.get(it.date).push(it); });
        const todayIso = getTodayIso(), pendingCnt = monthItems.filter(i => i.status !== 'done').length, doneCnt = monthItems.filter(i => i.status === 'done').length, alertCnt = getAlertCandidatesForToday().length;
        if (summaryEl) summaryEl.innerHTML = `<div class="bg-slate-100 border border-slate-200 rounded-xl py-1.5 px-1 font-bold text-slate-700">เดือนนี้ <b class="text-slate-900">${monthItems.length}</b></div><div class="bg-amber-50 border border-amber-200 rounded-xl py-1.5 px-1 font-bold text-amber-800">รอทำ <b>${pendingCnt}</b></div><div class="bg-emerald-50 border border-emerald-200 rounded-xl py-1.5 px-1 font-bold text-emerald-800">เสร็จแล้ว <b>${doneCnt}</b></div><div onclick="setPmListStatusFilter('alert')" class="cursor-pointer bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl py-1.5 px-1 font-extrabold text-rose-700">🔔 เตือน <b>${alertCnt}</b></div>`;

        const firstDow = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
        const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
        const cells = [];
        for (let b = 0; b < firstDow; b++) cells.push('<div class="rounded-xl bg-slate-50/60 border border-transparent"></div>');
        for (let day = 1; day <= daysInMonth; day++) {
            const iso = `${monthPrefix}${String(day).padStart(2, '0')}`, safeIso = escPmJsAttr(iso);
            const dayTasks = byDate.get(iso) || [], isToday = (iso === todayIso), isSel = (iso === selectedDateIso);
            const hasOverdue = dayTasks.some(t => t.status !== 'done' && calcDaysUntil(t.date, todayIso) < 0);
            const barsHtml = dayTasks.slice(0, 3).map(t => {
                const vis = getPlanPinVisualTheme(t), doneStyle = t.status === 'done' ? 'opacity:0.45;text-decoration:line-through;' : '', pinDot = (t.status !== 'done' && Boolean(normalizeValidPmLatLonPairSync(t.lat, t.lon))) ? '📍' : '', camDot = normalizePmPhotoIds(t).length > 0 ? '📷' : '', pubDot = (t.status !== 'done' && t.pub && t.oz) ? '📡' : '';
                return `<div class="truncate text-[9.5px] text-white font-bold px-1 rounded leading-tight" style="background:${vis.hex};${doneStyle}">${pubDot}${pinDot}${camDot}${vis.icon} ${safeEscHtml(t.title)}</div>`;
            }).join('');
            const moreHtml = dayTasks.length > 3 ? `<div class="text-[9px] font-extrabold text-indigo-700 leading-none">+อีก ${dayTasks.length - 3} งาน</div>` : '';
            cells.push(`<div onclick="selectPmCalendarDate('${safeIso}')" class="cursor-pointer pm-day-cell rounded-xl border p-1 flex flex-col items-stretch text-left bg-white ${isSel ? 'pm-day-selected' : 'border-slate-200'} ${isToday ? 'ring-2 ring-amber-400' : ''}"><div class="flex items-center justify-between w-full mb-0.5"><span class="text-[11px] font-extrabold ${isToday ? 'bg-amber-400 text-slate-950 px-1.5 rounded-full' : 'text-slate-700'}">${day}</span>${hasOverdue ? '<span class="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>' : (dayTasks.length > 0 ? `<span class="text-[9px] font-bold text-slate-400">${dayTasks.length}</span>` : '')}</div><div class="space-y-0.5 overflow-hidden flex-1">${barsHtml}${moreHtml}</div></div>`);
        }
        gridEl.innerHTML = cells.join('');
    }

    function renderPmSelectedDayList() {
        const listEl = document.getElementById('pmSelectedDayTasksContainer'), hdrEl = document.getElementById('pmSelectedListHeader'); if (!listEl) return;
        ['day', 'alert', 'all'].forEach(k => { const btn = document.getElementById('pmFilterBtn-' + k); if (btn) btn.className = currentFilterStatus === k ? 'py-1 rounded-lg bg-indigo-600 text-white shadow-sm' : 'py-1 rounded-lg text-slate-600 hover:bg-slate-200/70'; });
        const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`, todayIso = getTodayIso();
        let items = [];
        if (currentFilterStatus === 'alert') { items = getAlertCandidatesForToday(); if (hdrEl) hdrEl.innerHTML = `<span>🔔 งานถึงกำหนด / เตือนล่วงหน้า (${items.length})</span>`; }
        else if (currentFilterStatus === 'all') { items = getAllVisibleCalendarItems().filter(it => String(it.date || '').startsWith(monthPrefix)); if (hdrEl) hdrEl.innerHTML = `<span>📋 แผนงานทั้งเดือน ${THAI_MONTHS[viewMonth]} (${items.length})</span>`; }
        else { items = getAllVisibleCalendarItems().filter(it => it.date === selectedDateIso); if (hdrEl) hdrEl.innerHTML = `<span>📌 ${formatThaiDateFull(selectedDateIso)} (${items.length} งาน)</span>`; }
        if (!items.length) { listEl.innerHTML = `<div class="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-xs text-slate-400">ยังไม่มีแผนงานในวันนี้ กดปุ่ม <b>➕ ปักแผนใหม่</b> ด้านบนเพื่อเพิ่มแผนงานและรูปภาพได้เลยครับ</div>`; return; }

        const allowEdit = canManagePmSchedule(), allowDone = canCompletePmTask(), isGlobal = isPmAdminGlobalScope();
        const branchPinsCache = new Map();
        listEl.innerHTML = items.map(item => {
            const cat = getCategoryMeta(item.category), alCfg = getPlanEffectiveAlertConfig(item), isDone = item.status === 'done';
            const daysLeft = calcDaysUntil(item.date, todayIso), safeId = escPmJsAttr(item.id), hasCoord = Boolean(normalizeValidPmLatLonPairSync(item.lat, item.lon)), hasNav = hasCoord || Boolean(resolvePmSummaryLocationUrl(item, branchPinsCache));
            const ownerGrp = normPmGrp(item.ownerGroup || getActivePmGroup()), safeOwnerGrp = escPmJsAttr(ownerGrp);
            const grpBadge = isGlobal ? `<span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded">🏢 ${safeEscHtml(ownerGrp)}</span>` : '';
            const pCount = normalizePmPhotoIds(item).length;
            const hasPublicAnnounce = !item.isScadaPinDue && ((item.pub && item.oz) || Boolean(item.pubPlaces));
            const canLiveRadar = !isDone && !item.isScadaPinDue && Boolean(item.pub && item.oz);
            const liveRadarBadge = getPmLiveRadarBadgeHtml(item);
            const liveNoteLine = (canLiveRadar && item.pubLiveNote) ? `<div class="text-[11px] text-amber-950 bg-amber-50/90 border border-amber-200 rounded-lg px-2 py-1 break-words">📡 <b>สถานะสดหน้างาน:</b> ${safeEscHtml(item.pubLiveNote)}</div>` : '';
            const dueBadge = isDone ? '<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full">✅ เสร็จแล้ว</span>'
                : (daysLeft < 0 ? `<span class="bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">🚨 เลย ${Math.abs(daysLeft)} วัน</span>`
                : (daysLeft === 0 ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full">📌 วันนี้</span>' : `<span class="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-full">อีก ${daysLeft} วัน</span>`));
            const prepCardHtml = buildPmPrepStatusBadgesHtml(item, !item.isScadaPinDue && (allowEdit || allowDone));
            const equipCardHtml = buildPmEquipOutageDisplayHtml(item, { showSimBtn: isUserCurrentlyLoggedIn() });
            return `<div class="p-3 rounded-2xl border ${isDone ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-white border-slate-200 shadow-sm'} space-y-1.5 text-xs"><div class="flex items-start justify-between gap-2"><div class="space-y-0.5 min-w-0 flex-1"><div class="flex items-center gap-1 flex-wrap">${grpBadge}<span class="border text-[10px] font-bold px-1.5 py-0.5 rounded ${cat.pillCls}">${cat.icon} ${cat.name}</span>${(hasCoord && !isDone) ? '<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold px-1.5 py-0.5 rounded">📍 มีหมุด</span>' : ''}${canLiveRadar ? `<span onclick="openPublicOutageMapPage('${safeOwnerGrp}')" title="คลิกเปิดดูแมพเรดาร์ประชาชน (${safeEscHtml(ownerGrp)})" class="cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-extrabold px-1.5 py-0.5 rounded">📡 เรดาร์ประชาชน</span>` : ''}${liveRadarBadge}${pCount > 0 ? `<span onclick="openPmPhotoLightbox('${safeId}', 0)" class="cursor-pointer bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[10px] font-bold px-1.5 py-0.5 rounded">📷 ${pCount} รูป</span>` : ''}</div><div ${(!item.isScadaPinDue && allowEdit) ? `onclick="quickEditPmPlanTitle('${safeId}')" title="คลิกเพื่อแก้ข้อความด่วน"` : ''} class="font-extrabold text-slate-800 text-xs sm:text-sm break-words ${(!item.isScadaPinDue && allowEdit) ? 'cursor-pointer hover:text-indigo-700' : ''} ${isDone ? 'line-through' : ''}">${safeEscHtml(item.title)}</div></div><div class="shrink-0 flex items-center gap-1">${dueBadge}${(!item.isScadaPinDue && allowEdit) ? `<button type="button" onclick="quickDeletePmPlanCard('${safeId}')" class="text-slate-300 hover:text-rose-600 font-bold text-sm px-1" title="ลบแผนงาน">&times;</button>` : ''}</div></div><div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600"><span>📅 ${formatThaiDateShort(item.date)} (${safeEscHtml(item.timeSlot || '-')})</span><span>• เตือนล่วงหน้า ${Number(item.notifyDaysBefore ?? 3)} วัน</span><span ${(!item.isScadaPinDue && allowEdit) ? `onclick="openPmPlanFormModal('${safeId}')" title="คลิกเพื่อตั้งเวลาเตือนของงานนี้"` : ''} class="bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded font-bold text-[10px] ${(!item.isScadaPinDue && allowEdit) ? 'cursor-pointer hover:bg-indigo-100' : ''}">${safeEscHtml(alCfg.badgeLabel)}</span></div>${prepCardHtml}${equipCardHtml}${item.note ? `<div class="text-[11px] text-slate-600 whitespace-pre-line break-words">📝 ${safeEscHtml(item.note)}</div>` : ''}${liveNoteLine}${item.pubPlaces ? `<div class="text-[11px] text-rose-900 bg-rose-50/80 border border-rose-200 rounded-lg px-2 py-1 break-words">🏘️ <b>พื้นที่ไฟดับ:</b> ${safeEscHtml(item.pubPlaces)}</div>` : ''}${pCount > 0 ? buildPmPhotoStripHtml(item, 'card') : ''}<div class="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5"><div class="flex flex-wrap gap-1">${(hasCoord && !isDone) ? `<button type="button" onclick="focusPmPlanPinOnMap('${safeId}')" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg text-[10px] font-bold">📍 ดูหมุด</button>` : ''}${hasNav ? `<button type="button" onclick="navigatePmPlanGps('${safeId}')" class="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">🗺️ นำทาง</button>` : ''}<button type="button" onclick="shareSinglePmPlanToLine('${safeId}')" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">${pCount > 0 ? `💬 LINE (${pCount} รูป)` : '💬 LINE'}</button>${(!isDone && (allowEdit || allowDone)) ? `<button type="button" onclick="window.openPeaKytForPmPlanById && window.openPeaKytForPmPlanById('${safeId}')" class="bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">เช็ก KYT 30 วิ</button>` : ''}${hasPublicAnnounce ? `<button type="button" onclick="openPmPublicAnnounceModal('${safeId}')" class="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold shadow-sm">📢 โพสต์ FB/LINE</button>` : ''}${(canLiveRadar && (allowEdit || allowDone)) ? `<button type="button" onclick="openPmLiveRadarStatusModal('${safeId}')" class="bg-amber-400 hover:bg-amber-500 text-slate-950 px-2.5 py-1 rounded-lg text-[10px] font-extrabold shadow-sm">📡 อัปเดตสถานะสด</button>` : ''}${(!item.isScadaPinDue && allowEdit) ? `<button type="button" onclick="openPmPlanFormModal('${safeId}')" class="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2 py-1 rounded-lg text-[10px] font-bold">✏️ แก้ไข/รูป</button>` : ''}</div>${(!item.isScadaPinDue && allowDone) ? `<button type="button" onclick="togglePmPlanCompleteStatus('${safeId}')" class="${isDone ? 'bg-slate-200 text-slate-700' : 'bg-emerald-600 hover:bg-emerald-700 text-white'} px-2.5 py-1 rounded-lg text-[10px] font-extrabold shadow-sm">${isDone ? '↩️ เปิดใหม่' : '✅ เสร็จสิ้น'}</button>` : ''}</div></div>`;
        }).join('');
    }

    function showPmAlertSummaryModal(roundTitle, candidates) {
        injectPmModalsDOM(); updatePmSoundAndNotifButtonsUI();
        const modal = document.getElementById('pmAlertPopupModal'), titleEl = document.getElementById('pmAlertPopupTitle'), bodyEl = document.getElementById('pmAlertPopupBody');
        if (!modal || !bodyEl) return;
        const isLogged = isUserCurrentlyLoggedIn(), isGlobal = isPmAdminGlobalScope();
        if (titleEl) titleEl.textContent = roundTitle;
        const closeX = document.getElementById('pmAlertPopupCloseX');
        if (closeX) closeX.onclick = () => { isPopupOpenedByForcePreview = false; modal.classList.add('hidden'); };
        const loggedOutHeader = !isLogged ? `<div class="p-2.5 rounded-xl bg-slate-900 text-amber-300 border border-amber-400/60 text-[11px] font-bold">🔒 แจ้งเตือนอัตโนมัติขณะออกจากระบบ (🏢 ${safeEscHtml(getActivePmScopeLabel())})</div>` : '';
        const alertBranchPinsCache = new Map();
        bodyEl.innerHTML = loggedOutHeader + candidates.map(c => {
            const cat = getCategoryMeta(c.category), alCfg = getPlanEffectiveAlertConfig(c), safeId = escPmJsAttr(c.id), hasCoord = Boolean(normalizeValidPmLatLonPairSync(c.lat, c.lon)), hasNav = hasCoord || Boolean(resolvePmSummaryLocationUrl(c, alertBranchPinsCache));
            const pCount = normalizePmPhotoIds(c).length;
            const hasPublicAnnounce = !c.isScadaPinDue && ((c.pub && c.oz) || Boolean(c.pubPlaces));
            const canLiveRadar = isLogged && !c.isScadaPinDue && c.status !== 'done' && Boolean(c.pub && c.oz) && (canManagePmSchedule() || canCompletePmTask());
            const grpTag = isGlobal ? `<span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded mr-1">🏢 ${safeEscHtml(normPmGrp(c.ownerGroup))}</span>` : '';
            const badge = c.daysLeft < 0 ? `<span class="bg-rose-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">เลยกำหนด ${Math.abs(c.daysLeft)} วัน</span>` : (c.daysLeft === 0 ? `<span class="bg-amber-500 text-slate-950 text-[10px] font-extrabold px-2 py-0.5 rounded-full">📌 วันนี้ (${safeEscHtml(c.timeSlot || '-')})</span>` : `<span class="bg-sky-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">อีก ${c.daysLeft} วัน (${formatThaiDateShort(c.date)})</span>`);
            const prepAlertHtml = buildPmPrepStatusBadgesHtml(c, isLogged && !c.isScadaPinDue && (canManagePmSchedule() || canCompletePmTask()));
            const equipAlertHtml = buildPmEquipOutageDisplayHtml(c, { compact: true, showSimBtn: isLogged });
            return `<div class="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm space-y-1.5"><div class="flex items-center justify-between gap-2 flex-wrap"><div>${grpTag}${badge} ${getPmLiveRadarBadgeHtml(c)}</div><span class="text-[10px] font-bold text-indigo-700">${safeEscHtml(alCfg.badgeLabel)}</span></div><div class="font-extrabold text-slate-800 text-xs sm:text-sm">${cat.icon} ${safeEscHtml(c.title)}</div>${prepAlertHtml}${equipAlertHtml}${pCount > 0 ? buildPmPhotoStripHtml(c, 'popup') : ''}<div class="pt-1 flex flex-wrap gap-1.5">${hasCoord && isLogged ? `<button type="button" onclick="focusPmPlanPinOnMap('${safeId}')" class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-[10px] font-bold">📍 ดูหมุดบนแมพ</button>` : ''}${hasNav ? `<button type="button" onclick="navigatePmPlanGps('${safeId}')" class="bg-blue-600 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">🗺️ นำทาง Maps</button>` : ''}<button type="button" onclick="shareSinglePmPlanToLine('${safeId}')" class="bg-[#00B900] text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">${pCount > 0 ? `💬 LINE (${pCount} รูป)` : '💬 LINE'}</button>${hasPublicAnnounce ? `<button type="button" onclick="openPmPublicAnnounceModal('${safeId}')" class="bg-rose-600 text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold">📢 โพสต์ FB/LINE</button>` : ''}${canLiveRadar ? `<button type="button" onclick="openPmLiveRadarStatusModal('${safeId}')" class="bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg text-[10px] font-extrabold">📡 อัปเดตสถานะสด</button>` : ''}</div></div>`;
        }).join('');
        const calOrLoginBtn = document.getElementById('pmAlertModalCalOrLoginBtn');
        if (calOrLoginBtn) {
            calOrLoginBtn.textContent = isLogged ? '📅 ดูปฏิทิน/แมพ' : '🔐 ล็อกอินเพื่อจัดการ';
            calOrLoginBtn.onclick = () => { isPopupOpenedByForcePreview = false; modal.classList.add('hidden'); if (isUserCurrentlyLoggedIn()) _safeOpenPmCalendarModal(); else (document.getElementById('loginUsername') || document.getElementById('techUsername'))?.focus(); };
        }
        modal.classList.remove('hidden');
    }

    function refreshPmAllViews() {
        updatePmSoundAndNotifButtonsUI();
        if (isUserCurrentlyLoggedIn()) { updatePmHeaderBadgesAndStrip(); renderAllExternalPmMapLayers(); }
        const alModal = document.getElementById('pmAlertPopupModal');
        if (alModal) {
            if (alModal.classList.contains('hidden')) isPopupOpenedByForcePreview = false;
            else if (!isPopupOpenedByForcePreview && !hasAnyUnackedActiveAlertNow()) alModal.classList.add('hidden');
        }
        const calModal = document.getElementById('pmCalendarModal');
        if (calModal && !calModal.classList.contains('hidden')) {
            injectQuickAddBoxIntoCalendar();
            renderPmModalAdminBranchBar();
            renderPmCalendarGrid();
            renderPmSelectedDayList();
        }
        const lineSumModal = document.getElementById('pmLineSummaryModal');
        if (lineSumModal && !lineSumModal.classList.contains('hidden')) {
            renderPmLineSummaryModalUI(false);
        }
    }

    function copyPmTextSafe(text, successMsg) {
        if (typeof window.copyTextToClipboard === 'function') return window.copyTextToClipboard(text, successMsg);
        if (typeof window.copyTechText === 'function') return window.copyTechText(text, successMsg);
        const fallbackCopy = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = String(text ?? '');
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.top = '-9999px';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                document.body.removeChild(ta);
                if (ok && successMsg) safeToast(successMsg);
            } catch (e) {}
        };
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(String(text ?? '')).then(() => {
                if (successMsg) safeToast(successMsg);
            }).catch(fallbackCopy);
        } else {
            fallbackCopy();
        }
    }
    function loadPmXlsxSafe() {
        if (typeof XLSX !== 'undefined') return Promise.resolve(true);
        if (typeof window.ensureXlsxLoaded === 'function') return window.ensureXlsxLoaded();
        if (typeof window.ensureTechXlsxLoaded === 'function') return window.ensureTechXlsxLoaded();
        return new Promise(res => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); });
    }
    if (typeof window.showCustomPrompt !== 'function') {
        window.showCustomPrompt = function (message, defaultValue = '', onConfirm, title = '✏️ แก้ไขข้อมูล') {
            let modal = document.getElementById('pmFallbackPromptModal');
            if (!modal) {
                modal = document.createElement('div'); modal.id = 'pmFallbackPromptModal'; modal.className = 'fixed inset-0 z-[1460] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4';
                modal.innerHTML = `<div class="bg-slate-800 text-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-slate-700"><h3 id="pmFallbackPromptTitle" class="text-base font-bold text-amber-400"></h3><p id="pmFallbackPromptMsg" class="text-xs text-slate-200"></p><input type="text" id="pmFallbackPromptInput" class="w-full px-3.5 py-2 text-slate-800 font-semibold rounded-xl text-sm bg-white focus:outline-none"><div class="flex justify-end gap-2 pt-1"><button type="button" onclick="document.getElementById('pmFallbackPromptModal').classList.add('hidden')" class="text-slate-300 px-4 py-2 rounded-xl text-xs font-bold">ยกเลิก</button><button type="button" id="pmFallbackPromptOk" class="bg-blue-500 hover:bg-blue-600 text-white font-bold text-xs px-5 py-2 rounded-xl shadow">บันทึก</button></div></div>`;
                document.body.appendChild(modal);
            }
            document.getElementById('pmFallbackPromptTitle').textContent = title; document.getElementById('pmFallbackPromptMsg').textContent = message;
            const inp = document.getElementById('pmFallbackPromptInput'); inp.value = defaultValue || '';
            const submit = () => { modal.classList.add('hidden'); if (typeof onConfirm === 'function') onConfirm(inp.value); };
            document.getElementById('pmFallbackPromptOk').onclick = submit; inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) submit(); };
            modal.classList.remove('hidden'); setTimeout(() => inp.focus(), 60);
        };
    }

    // ========================================================================
    // 9. เอนจินวาดโซนเรดาร์ประชาชน + ดูดชื่อสถานที่ในกรอบไฟดับ & สร้างโพสต์ FB/LINE
    // ========================================================================
    function renderPmCustomTimeChips() {
        const wrap = document.getElementById('pmCustomTimeChipsWrap'); if (!wrap) return;
        tempFormCustomTimes = normalizeCustomTimesArray(tempFormCustomTimes);
        if (!tempFormCustomTimes.length) { wrap.innerHTML = '<span class="text-[10.5px] text-slate-400 italic">ยังไม่ได้เพิ่มเวลาเตือนพิเศษ (เลือกเวลาด้านบนแล้วกด ➕ เพิ่มเวลาเตือน)</span>'; return; }
        wrap.innerHTML = tempFormCustomTimes.map(t => `<span class="inline-flex items-center gap-1 bg-indigo-600 text-white px-2.5 py-1 rounded-full text-[11px] font-mono font-extrabold shadow-sm">⏰ ${safeEscHtml(t)} น.<button type="button" onclick="removePmCustomTimeChip('${escPmJsAttr(t)}')" class="ml-0.5 text-indigo-200 hover:text-white font-bold leading-none">&times;</button></span>`).join('');
    }
    function onPmAlertModeChange(modeVal) {
        const showCustom = (modeVal === 'both' || modeVal === 'custom_only');
        document.getElementById('pmCustomTimesSection')?.classList.toggle('hidden', !showCustom);
        if (showCustom) renderPmCustomTimeChips();
    }
    function addPmCustomTimeChip(presetTime = '') {
        const clean = normalizeTimeHHMM(presetTime || (document.getElementById('pmCustomTimePickerInput')?.value || ''));
        if (!clean) { safeToast('⚠️ กรุณาเลือกเวลาแจ้งเตือนในรูปแบบ HH:MM'); return; }
        const modeSel = document.getElementById('pmAlertModeSelect');
        if (modeSel && (modeSel.value === 'standard' || modeSel.value === 'off')) { modeSel.value = 'both'; onPmAlertModeChange('both'); }
        if (!tempFormCustomTimes.includes(clean)) { tempFormCustomTimes.push(clean); tempFormCustomTimes = normalizeCustomTimesArray(tempFormCustomTimes); renderPmCustomTimeChips(); }
        else safeToast(`⏰ เวลา ${clean} น. อยู่ในรายการเตือนแล้ว`);
    }
    function removePmCustomTimeChip(timeStr) { tempFormCustomTimes = tempFormCustomTimes.filter(t => t !== timeStr); renderPmCustomTimeChips(); }

    function selectPmFormPinColor(colorKey) {
        const validKey = PM_PIN_COLORS[colorKey] ? colorKey : 'auto', inp = document.getElementById('pmPinColorInput');
        if (inp) inp.value = validKey;
        Object.keys(PM_PIN_COLORS).forEach(k => {
            const btn = document.getElementById('pmFormColorBtn-' + k);
            if (btn) btn.className = k === validKey ? 'px-2.5 py-1 rounded-lg border-2 border-indigo-600 bg-indigo-50 text-indigo-900 text-[10px] font-extrabold shadow-sm transition' : 'px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-[10px] font-bold transition opacity-80';
        });
    }

    function applyPmPrepStatusButtonsUI(inputId, btnPrefix, rawNextVal, toggleOffIfSame = true) {
        const inp = document.getElementById(inputId);
        const curVal = normalizePmPrepStatus(inp ? inp.value : '');
        const wanted = normalizePmPrepStatus(rawNextVal);
        const finalVal = (!wanted || (toggleOffIfSame && curVal === wanted)) ? '' : wanted;
        if (inp) inp.value = finalVal;
        ['pending', 'done'].forEach(k => {
            const btn = document.getElementById(`${btnPrefix}-${k}`);
            if (!btn) return;
            const active = finalVal === k;
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            if (active && k === 'done') {
                btn.className = 'px-2.5 py-2 rounded-lg border-2 border-emerald-600 bg-emerald-600 text-white text-[11px] font-extrabold shadow-sm transition whitespace-nowrap truncate';
            } else if (active && k === 'pending') {
                btn.className = 'px-2.5 py-2 rounded-lg border-2 border-amber-500 bg-amber-400 text-slate-950 text-[11px] font-extrabold shadow-sm transition whitespace-nowrap truncate';
            } else {
                const hoverCls = k === 'done' ? 'hover:bg-emerald-50 hover:border-emerald-300' : 'hover:bg-amber-50 hover:border-amber-300';
                btn.className = `px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 ${hoverCls} text-[11px] font-bold transition whitespace-nowrap truncate`;
            }
        });
        return finalVal;
    }

    function selectPmSwitchingStatus(statusKey, toggleOffIfSame = true) {
        return applyPmPrepStatusButtonsUI('pmSwitchingStatusInput', 'pmSwStatusBtn', statusKey, toggleOffIfSame);
    }

    function selectPmSiteNotifyStatus(statusKey, toggleOffIfSame = true) {
        return applyPmPrepStatusButtonsUI('pmSiteNotifyStatusInput', 'pmSiteNotifyBtn', statusKey, toggleOffIfSame);
    }

    async function quickCyclePmPrepStatus(planId, field) {
        if (!canManagePmSchedule() && !canCompletePmTask()) return;
        if (field !== 'switchingStatus' && field !== 'siteNotifyStatus') return;
        loadPmPlansFromStorage();
        const idx = pmPlans.findIndex(p => p.id === planId && !p.pmDeleted);
        if (idx === -1) return;
        const plan = pmPlans[idx];
        const ownerGrp = normPmGrp(plan.ownerGroup || getActivePmGroup());
        const cur = normalizePmPrepStatus(plan[field]);
        const nextVal = cur === 'done' ? 'pending' : 'done';
        plan[field] = nextVal;
        plan.ownerGroup = ownerGrp;
        plan.updatedBy = (rawGet('elec_app_current_user') || 'admin').trim();
        plan.updatedAt = nextPmUpdatedIso(plan.updatedAt);
        await savePmPlansAndSync(true, [ownerGrp]);
        const lbl = field === 'switchingStatus' ? getPmSwitchingStatusLabel(nextVal) : getPmSiteNotifyStatusLabel(nextVal);
        safeToast(`${nextVal === 'done' ? '✅' : '⏳'} อัปเดตเป็น "${lbl}" เรียบร้อยแล้ว`);
    }

    function getVisibleBranchScadaPinsPm(targetGroupOpt = null) {
        try {
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const targetGrp = normPmGrp(targetGroupOpt || getEditingOrActivePmGroup());
            return pins.filter(p => {
                if (!p?.id) return false;
                const delIso = delMap[p.id];
                if (delIso) {
                    const delMs = new Date(delIso).getTime() || 0;
                    const updMs = new Date(p.updatedAt || 0).getTime() || 0;
                    if (delMs <= 0 || updMs <= delMs) return false;
                }
                return normPmGrp(p.ownerGroup || 'กฟส.บึง') === targetGrp;
            }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
        } catch (e) {
            return [];
        }
    }

    const PM_SCADA_LABEL_MIN_ZOOM = 15;
    const PM_SCADA_TAP_LABEL_MIN_ZOOM = 17;
    const PIN_SELF_TAG_CHARS_PM = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

    function hashPinIdFnv32Pm(rawId) {
        const s = String(rawId || '');
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return h >>> 0;
    }

    function encodeSelfTag32Pm(num) {
        let n = num >>> 0, out = '';
        for (let i = 0; i < 4; i++) {
            out = PIN_SELF_TAG_CHARS_PM[n & 31] + out;
            n >>>= 5;
        }
        return out;
    }

    function derivePinSelfShortCodeMapPm(pins) {
        const map = new Map();
        const used = new Set();
        const sorted = (Array.isArray(pins) ? pins : [])
            .filter(p => Boolean(p && p.id))
            .slice()
            .sort((a, b) => String(a.id).localeCompare(String(b.id)));
        for (const p of sorted) {
            const pid = String(p.id);
            if (map.has(pid)) continue;
            const baseHash = hashPinIdFnv32Pm(pid);
            let step = 0;
            let tag = encodeSelfTag32Pm(baseHash);
            while (used.has(tag) && step < 1024) {
                step++;
                tag = encodeSelfTag32Pm((baseHash + step * 2654435761) >>> 0);
            }
            used.add(tag);
            map.set(pid, tag);
        }
        return map;
    }

    function derivePinSelfShortCodePm(pinId, allPinsOpt = null) {
        const pid = String(pinId || '').trim();
        if (!pid) return '0000';
        if (Array.isArray(allPinsOpt) && allPinsOpt.length > 0) {
            const fromPool = derivePinSelfShortCodeMapPm(allPinsOpt).get(pid);
            if (fromPool) return fromPool;
        }
        return encodeSelfTag32Pm(hashPinIdFnv32Pm(pid));
    }

    function isScadaPinTTapPm(pin, allPinsOpt = null) {
        if (!pin) return false;
        const explicitType = String(pin.scadaNode?.t || '').trim().toUpperCase();
        if (explicitType && explicitType !== 'TAP' && explicitType !== 'PIN') return false;
        if (explicitType === 'TAP' || pin.isTTap === true) return true;
        if (/^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${pin.name || ''} ${pin.note || ''}`)) return true;
        if (Array.isArray(pin.scadaLines) && pin.scadaLines.some(l => Boolean(l && (l._ttapTrunk || l._ttapFromId)))) return true;
        if (Array.isArray(allPinsOpt)) {
            return allPinsOpt.some(other =>
                other && other.id !== pin.id && Array.isArray(other.scadaLines)
                && other.scadaLines.some(l => Boolean(l && l.to === pin.id && l._ttapId))
            );
        }
        return false;
    }

    function isInternalAutoTapNodeIdPm(rawId) {
        const s = String(rawId ?? '').trim();
        if (!s) return false;
        return /^(?:[A-Z0-9_-]+-)?TAP-[A-Z0-9]{3,10}$/i.test(s);
    }

    function isAutoGeneratedTapIdPm(rawId) {
        const s = String(rawId ?? '').trim();
        if (!s) return false;
        return isInternalAutoTapNodeIdPm(s) || /^(?:•\s*)?t-tap\b/i.test(s);
    }

    function cleanTapFeederTokenPm(rawFd) {
        const c = String(rawFd ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9_-]/g, '');
        return (!c || c === 'LINE') ? '' : c;
    }

    function inferFeederFromEquipNamePm(rawName) {
        const s = String(rawName ?? '').trim();
        if (!s) return '';
        const m115 = s.match(/^(115[\-_]?[A-Z0-9]{1,8})/i);
        if (m115 && m115[1]) return m115[1].toUpperCase();
        const m22 = s.match(/^([A-Z]{2,5}\s*0?\d{1,3})/i);
        if (m22 && m22[1]) return m22[1].replace(/\s+/g, '').toUpperCase();
        return '';
    }

    function normalizeFeederCompareKeyPm(rawFd) {
        const clean = cleanTapFeederTokenPm(rawFd);
        if (!clean) return '';
        return clean.replace(/^([A-Z]+)0+(\d+)$/, '$1$2');
    }

    function extractCleanFeederForTapPm(pin) {
        const fromNode = cleanTapFeederTokenPm(pin?.scadaNode?.fd);
        if (fromNode) return fromNode;
        const m = String(pin?.name || '').match(/T-Tap\s*\(\s*([A-Za-z0-9_-]+)\s*\)/i);
        if (m && m[1]) {
            const parsed = cleanTapFeederTokenPm(m[1]);
            if (parsed) return parsed;
        }
        return '';
    }

    function approxSegKmPm(pA, edge, pB) {
        const pts = [[Number(pA?.lat) || 0, Number(pA?.lon) || 0], ...(Array.isArray(edge?.w) ? edge.w : []), [Number(pB?.lat) || 0, Number(pB?.lon) || 0]];
        let km = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            const dLa = (pts[i + 1][0] - pts[i][0]) * 111.32;
            const midRad = ((pts[i + 1][0] + pts[i][0]) * 0.5 * Math.PI) / 180;
            const dLo = (pts[i + 1][1] - pts[i][1]) * 111.32 * Math.cos(midRad);
            km += Math.hypot(dLa, dLo);
        }
        return Math.max(0.0001, km);
    }

    function computePinReceivingFeederMapPm(pins) {
        const res = new Map();
        const pool = (Array.isArray(pins) ? pins : []).filter(p => Boolean(p && p.id));
        if (!pool.length) return res;

        const byId = new Map(), adj = new Map(), firstActFd = new Map(), firstAnyFd = new Map();
        pool.forEach(p => { byId.set(p.id, p); adj.set(p.id, []); });
        pool.forEach(p => {
            const rawEdges = Array.isArray(p.scadaLines) ? p.scadaLines : (Array.isArray(p.scadaNode?.c) ? p.scadaNode.c : []);
            rawEdges.forEach(e => {
                if (!e || !e.to || e.to === p.id) return;
                const dst = byId.get(e.to); if (!dst) return;
                const eFd = cleanTapFeederTokenPm(e.fd), isOff = Boolean(e.off);
                if (eFd) {
                    if (!firstAnyFd.has(p.id)) firstAnyFd.set(p.id, eFd);
                    if (!firstAnyFd.has(dst.id)) firstAnyFd.set(dst.id, eFd);
                    if (!isOff) {
                        if (!firstActFd.has(p.id)) firstActFd.set(p.id, eFd);
                        if (!firstActFd.has(dst.id)) firstActFd.set(dst.id, eFd);
                    }
                }
                const segKm = approxSegKmPm(p, e, dst);
                adj.get(p.id).push({ toId: dst.id, segKm, off: isOff });
                adj.get(dst.id).push({ toId: p.id, segKm, off: isOff });
            });
        });

        const meta = new Map(), allBrk = [], closedBrk = [];
        pool.forEach(p => {
            const eqT = String(p.scadaNode?.t || (isScadaPinTTapPm(p, pool) ? 'TAP' : 'PIN')).trim().toUpperCase();
            const isBrk = eqT === 'RC' || eqT === 'CB';
            const isSw = SCADA_SWITCHABLE_SET_PM.has(eqT);
            const st = isSw && (p.scadaNode?.st === 'O' || p.scadaNode?.st === 'F') ? p.scadaNode.st : 'C';
            meta.set(p.id, { eqT, st, isBrk });
            if (isBrk) {
                const actOut = (p.scadaLines || []).find(l => l && !l.off && cleanTapFeederTokenPm(l.fd));
                const anyOut = (p.scadaLines || []).find(l => l && cleanTapFeederTokenPm(l.fd));
                const fd = cleanTapFeederTokenPm(p.scadaNode?.fd)
                    || inferFeederFromEquipNamePm(p.name)
                    || cleanTapFeederTokenPm(actOut?.fd || anyOut?.fd)
                    || firstActFd.get(p.id)
                    || firstAnyFd.get(p.id)
                    || '';
                if (fd) {
                    const b = { id: p.id, fd, st };
                    allBrk.push(b);
                    if (st === 'C') closedBrk.push(b);
                    res.set(p.id, fd);
                }
            }
        });

        const bestCond = new Map(), bestTerm = new Map();
        closedBrk.forEach(brk => {
            const dist = new Map([[brk.id, 0]]), pq = [{ id: brk.id, km: 0 }];
            while (pq.length > 0) {
                let mIdx = 0;
                for (let i = 1; i < pq.length; i++) if (pq[i].km < pq[mIdx].km) mIdx = i;
                const cur = pq[mIdx]; pq[mIdx] = pq[pq.length - 1]; pq.pop();
                if (cur.km > (dist.get(cur.id) ?? Infinity) + 1e-6) continue;
                (adj.get(cur.id) || []).forEach(nb => {
                    if (nb.off) return;
                    const nKm = cur.km + nb.segKm, nbM = meta.get(nb.toId);
                    if (!nbM) return;
                    if (nbM.st === 'C') {
                        if (nKm < (dist.get(nb.toId) ?? Infinity) - 1e-6) {
                            dist.set(nb.toId, nKm);
                            const pr = bestCond.get(nb.toId);
                            if (!pr || nKm < pr.km - 1e-6) bestCond.set(nb.toId, { km: nKm, fd: brk.fd });
                            pq.push({ id: nb.toId, km: nKm });
                        }
                    } else {
                        const prT = bestTerm.get(nb.toId);
                        if (!prT || nKm < prT.km - 1e-6) bestTerm.set(nb.toId, { km: nKm, fd: brk.fd });
                    }
                });
            }
        });

        const bestPhys = new Map();
        allBrk.forEach(brk => {
            const bCost = new Map([[brk.id, 0]]), pq = [{ id: brk.id, km: 0, oc: 0, cost: 0 }];
            while (pq.length > 0) {
                let mIdx = 0;
                for (let i = 1; i < pq.length; i++) if (pq[i].cost < pq[mIdx].cost) mIdx = i;
                const cur = pq[mIdx]; pq[mIdx] = pq[pq.length - 1]; pq.pop();
                if (cur.cost > (bCost.get(cur.id) ?? Infinity) + 1e-6) continue;
                (adj.get(cur.id) || []).forEach(nb => {
                    const nbM = meta.get(nb.toId);
                    if (!nbM || nbM.isBrk) return;
                    const eOc = cur.oc + (nb.off ? 1 : 0), nKm = cur.km + nb.segKm, aCost = eOc * 100000 + nKm;
                    const prP = bestPhys.get(nb.toId);
                    if (!prP || aCost < prP.cost - 1e-6) bestPhys.set(nb.toId, { cost: aCost, fd: brk.fd });
                    const pCost = (eOc + (nbM.st === 'C' ? 0 : 1)) * 100000 + nKm;
                    if (pCost < (bCost.get(nb.toId) ?? Infinity) - 1e-6) {
                        bCost.set(nb.toId, pCost);
                        pq.push({ id: nb.toId, km: nKm, oc: eOc + (nbM.st === 'C' ? 0 : 1), cost: pCost });
                    }
                });
            }
        });

        pool.forEach(p => {
            if (res.has(p.id)) return;
            const fd = bestCond.get(p.id)?.fd
                || bestTerm.get(p.id)?.fd
                || bestPhys.get(p.id)?.fd
                || firstActFd.get(p.id)
                || firstAnyFd.get(p.id)
                || extractCleanFeederForTapPm(p)
                || inferFeederFromEquipNamePm(p.name)
                || '';
            if (fd) res.set(p.id, fd);
        });
        return res;
    }

    function buildDefaultTTapNodeIdPm(pin, allPinsOpt = null, receivingFdMapOpt = null) {
        const rawExisting = String(pin?.scadaNode?.id || '').trim();
        if (rawExisting && !isAutoGeneratedTapIdPm(rawExisting)) {
            const collides = Array.isArray(allPinsOpt) && allPinsOpt.some(other =>
                other && other.id !== pin.id && String(other.scadaNode?.id || '').trim().toLowerCase() === rawExisting.toLowerCase()
            );
            if (!collides) return rawExisting;
        }
        const fdFromMap = (receivingFdMapOpt && pin?.id ? receivingFdMapOpt.get(pin.id) : '')
            || (Array.isArray(allPinsOpt) && allPinsOpt.length > 0 && pin?.id ? computePinReceivingFeederMapPm(allPinsOpt).get(pin.id) : '');
        const fd = cleanTapFeederTokenPm(fdFromMap) || extractCleanFeederForTapPm(pin);
        const shortTag = derivePinSelfShortCodePm(pin?.id || '', allPinsOpt);
        return fd ? `${fd}-TAP-${shortTag}` : `TAP-${shortTag}`;
    }

    function getScadaPinPublicNodeIdPm(pin, allPinsOpt = null) {
        if (!pin) return '';
        if (isScadaPinTTapPm(pin, allPinsOpt)) return '';
        const nid = String(pin.scadaNode?.id || '').trim();
        if (!nid || isAutoGeneratedTapIdPm(nid)) return '';
        return nid;
    }

    function getScadaPinDisplayCodePm(pin, branchPinsOpt = null, receivingFdMapOpt = null) {
        if (!pin) return '';
        const pool = Array.isArray(branchPinsOpt) ? branchPinsOpt : null;
        const isTap = isScadaPinTTapPm(pin, pool);
        const rawName = String(pin.name || '').trim();
        if (isTap || isAutoGeneratedTapIdPm(pin.scadaNode?.id)) {
            if (/^(?:•\s*)?t-tap(?:\s*\([^)]*\))?$/i.test(rawName)) {
                const liveFd = (receivingFdMapOpt ? receivingFdMapOpt.get(pin.id) : '')
                    || (pool && pool.length > 0 ? computePinReceivingFeederMapPm(pool).get(pin.id) : '')
                    || extractCleanFeederForTapPm(pin);
                return liveFd ? `T-Tap (${liveFd})` : (rawName || 'T-Tap');
            }
            return rawName || 'T-Tap';
        }
        const pubId = getScadaPinPublicNodeIdPm(pin, pool);
        return pubId || rawName || '';
    }

    function buildUniqueScadaPinCodeMapPm(pins, receivingFdMapOpt = null) {
        const pool = (Array.isArray(pins) ? pins : []).filter(p => Boolean(p && p.id));
        const shortTags = derivePinSelfShortCodeMapPm(pool);
        const receivingFdMap = receivingFdMapOpt || computePinReceivingFeederMapPm(pool);
        const baseById = new Map();
        const baseCounts = new Map();
        const nodeIdCounts = new Map();

        for (const p of pool) {
            const pubId = getScadaPinPublicNodeIdPm(p, pool);
            if (pubId) {
                const k = pubId.toLowerCase();
                nodeIdCounts.set(k, (nodeIdCounts.get(k) || 0) + 1);
            }
        }

        for (const p of pool) {
            const isTap = isScadaPinTTapPm(p, pool);
            const nm = String(p.name || '').trim();
            let candidate = '';
            if (isTap) {
                candidate = buildDefaultTTapNodeIdPm(p, pool, receivingFdMap);
            } else {
                const pubId = getScadaPinPublicNodeIdPm(p, pool);
                candidate = pubId || nm || `PIN-${shortTags.get(p.id) || derivePinSelfShortCodePm(p.id)}`;
            }
            baseById.set(p.id, candidate);
            const ck = candidate.toLowerCase();
            baseCounts.set(ck, (baseCounts.get(ck) || 0) + 1);
        }

        const resolved = new Map();
        for (const p of pool) {
            const base = baseById.get(p.id) || p.id;
            if ((baseCounts.get(base.toLowerCase()) || 0) <= 1) {
                resolved.set(p.id, base);
                continue;
            }
            const pubId = getScadaPinPublicNodeIdPm(p, pool);
            if (pubId && (nodeIdCounts.get(pubId.toLowerCase()) || 0) === 1) {
                resolved.set(p.id, pubId);
                continue;
            }
            const tag = shortTags.get(p.id) || derivePinSelfShortCodePm(p.id);
            resolved.set(p.id, `${base}#${tag}`);
        }
        return resolved;
    }

    function resolveUniqueScadaPinCodePm(pin, branchPinsOpt = null) {
        if (!pin || !pin.id) return '';
        const pool = Array.isArray(branchPinsOpt) ? branchPinsOpt : getVisibleBranchScadaPinsPm();
        if (pool.length > 0) {
            const mapped = buildUniqueScadaPinCodeMapPm(pool).get(pin.id);
            if (mapped) return mapped;
        }
        if (isScadaPinTTapPm(pin)) return buildDefaultTTapNodeIdPm(pin);
        const pubId = getScadaPinPublicNodeIdPm(pin);
        const name = String(pin.name || '').trim();
        return pubId || name || `PIN-${derivePinSelfShortCodePm(pin.id)}`;
    }

    function getScadaPinPreferredCodePm(pin, branchPinsOpt = null, receivingFdMapOpt = null) {
        if (!pin) return '';
        const pool = Array.isArray(branchPinsOpt) ? branchPinsOpt : getVisibleBranchScadaPinsPm();
        return getScadaPinDisplayCodePm(pin, pool, receivingFdMapOpt);
    }

    function extractTapShortTagTokenPm(rawCode) {
        const m = String(rawCode || '').trim().match(/(?:^|-)TAP-([A-Z0-9]{3,10})$/i);
        return (m && m[1]) ? m[1].toUpperCase() : '';
    }

    function doesRawSlotStillMatchPinPm(pin, rawSlotCode, uniqueCode, shortTag, displayLabel = '') {
        const q = String(rawSlotCode || '').trim().toLowerCase();
        if (!q || !pin) return false;
        if (q === String(pin.id).toLowerCase()) return true;
        if (displayLabel && q === displayLabel.toLowerCase()) return true;
        if (uniqueCode && q === uniqueCode.toLowerCase()) return true;
        if (shortTag && q.endsWith(`#${shortTag.toLowerCase()}`)) return true;
        const tapTag = extractTapShortTagTokenPm(q);
        if (tapTag && shortTag && tapTag === shortTag.toUpperCase()) return true;
        const nid = String(pin.scadaNode?.id || '').trim().toLowerCase();
        if (nid && q === nid) return true;
        const nm = String(pin.name || '').trim().toLowerCase();
        const baseBeforeHash = q.split('#')[0].trim();
        if (nm && (q === nm || baseBeforeHash === nm)) return true;
        return false;
    }

    function healPmCircuitGroupsDisplayLabelsPm(groups, ownerGroupOpt = null) {
        if (!Array.isArray(groups) || !groups.length) return [];
        const isUnhealedTapToken = d => {
            const s = String(d || '').trim();
            return isInternalAutoTapNodeIdPm(s) || /^(?:•\s*)?t-tap$/i.test(s);
        };
        const needsHeal = groups.some(g => Array.isArray(g?.devices) && g.devices.some(d => isUnhealedTapToken(d) || /#[A-Z0-9]{3,8}$/i.test(String(d || '').trim())));
        if (!needsHeal) return groups;
        let pins = [];
        try { pins = getVisibleBranchScadaPinsPm(ownerGroupOpt); } catch (e) { pins = []; }
        const receivingFdMap = pins.length ? computePinReceivingFeederMapPm(pins) : null;
        const shortTagMap = pins.length ? derivePinSelfShortCodeMapPm(pins) : null;
        const uniqueMap = pins.length ? buildUniqueScadaPinCodeMapPm(pins, receivingFdMap) : null;
        const byId = new Map(pins.map(p => [String(p.id), p]));

        return groups.map(g => {
            if (!g || !Array.isArray(g.devices)) return g;
            const nextDevs = [...g.devices];
            const nextPids = Array.isArray(g.pinIds) ? [...g.pinIds] : nextDevs.map(() => '');
            while (nextPids.length < nextDevs.length) nextPids.push('');
            let touchedPid = Array.isArray(g.pinIds) && g.pinIds.some(Boolean);

            for (let i = 0; i < nextDevs.length; i++) {
                const rawDev = String(nextDevs[i] || '').trim();
                const isTapTok = isUnhealedTapToken(rawDev);
                const hashM = rawDev.match(/^(.*)#([A-Z0-9]{3,8})$/i);
                if (!isTapTok && !hashM) continue;

                let matchedPin = nextPids[i] && byId.has(nextPids[i]) ? byId.get(nextPids[i]) : null;
                if (!matchedPin && pins.length) {
                    const qLow = rawDev.toLowerCase();
                    const wantedTag = hashM ? hashM[2].toUpperCase() : extractTapShortTagTokenPm(rawDev);
                    matchedPin = pins.find(p => (uniqueMap.get(p.id) || '').toLowerCase() === qLow)
                        || (wantedTag ? pins.find(p => (shortTagMap.get(p.id) || '').toUpperCase() === wantedTag) : null)
                        || pins.find(p => String(p.scadaNode?.id || '').trim().toLowerCase() === qLow)
                        || pins.find(p => buildDefaultTTapNodeIdPm(p, pins, receivingFdMap).toLowerCase() === qLow)
                        || null;
                }
                if (matchedPin) {
                    nextDevs[i] = getScadaPinDisplayCodePm(matchedPin, pins, receivingFdMap) || matchedPin.name || rawDev;
                    nextPids[i] = matchedPin.id;
                    touchedPid = true;
                } else if (hashM && hashM[1].trim()) {
                    nextDevs[i] = hashM[1].trim();
                }
            }
            return touchedPid ? { ...g, devices: nextDevs, pinIds: nextPids } : { ...g, devices: nextDevs };
        });
    }

    function matchBranchScadaPinsByChainPm(pins, rawChain, rawPinIds = null, preferredCircuit = '') {
        const pool = Array.isArray(pins) ? pins.filter(p => Boolean(p && p.id)) : [];
        if (!pool.length) return [];
        const receivingFdMap = computePinReceivingFeederMapPm(pool);
        const uniqueMap = buildUniqueScadaPinCodeMapPm(pool, receivingFdMap);
        const shortTagMap = derivePinSelfShortCodeMapPm(pool);
        const byId = new Map(pool.map(p => [String(p.id), p]));
        const wantedCirKey = normalizeFeederCompareKeyPm(preferredCircuit);

        const alignedSlots = [];
        if (Array.isArray(rawChain) && Array.isArray(rawPinIds)) {
            for (let i = 0; i < rawChain.length; i++) {
                const clean = String(rawChain[i] ?? '')
                    .trim()
                    .replace(/^[,;|]+|[,;|]+$/g, '')
                    .slice(0, 80)
                    .trim();
                if (!clean) continue;
                const pid = String(rawPinIds[i] ?? '').trim();
                const prev = alignedSlots[alignedSlots.length - 1];
                if (prev && prev.code.toLowerCase() === clean.toLowerCase() && (!pid || !prev.pinId || prev.pinId === pid)) {
                    continue;
                }
                alignedSlots.push({ code: clean, pinId: pid });
                if (alignedSlots.length >= 20) break;
            }
        } else {
            const codes = normalizePmEquipChain(rawChain);
            const pidArr = Array.isArray(rawPinIds) ? rawPinIds : [];
            codes.forEach((c, idx) => alignedSlots.push({ code: c, pinId: String(pidArr[idx] ?? '').trim() }));
        }
        if (!alignedSlots.length) return [];

        const matched = [];
        const seen = new Set();

        const pickBestCandidatePm = (cands) => {
            if (!cands || !cands.length) return null;
            const unseen = cands.filter(p => !seen.has(p.id));
            const working = unseen.length > 0 ? unseen : cands;
            if (working.length === 1) return working[0];
            if (wantedCirKey) {
                const fdMatches = working.filter(p => normalizeFeederCompareKeyPm(receivingFdMap.get(p.id) || p.scadaNode?.fd || '') === wantedCirKey);
                if (fdMatches.length === 1) return fdMatches[0];
                if (fdMatches.length > 1) {
                    const anchor = matched[matched.length - 1];
                    if (anchor) {
                        return fdMatches.slice().sort((a, b) => Math.hypot(a.lat - anchor.lat, a.lon - anchor.lon) - Math.hypot(b.lat - anchor.lat, b.lon - anchor.lon))[0];
                    }
                    return fdMatches[0];
                }
            }
            const anchor = matched[matched.length - 1];
            if (anchor) {
                return working.slice().sort((a, b) => Math.hypot(a.lat - anchor.lat, a.lon - anchor.lon) - Math.hypot(b.lat - anchor.lat, b.lon - anchor.lon))[0];
            }
            return working[0];
        };

        for (const slot of alignedSlots) {
            const q = slot.code.trim().toLowerCase();
            if (!q) continue;
            let chosen = null;

            if (slot.pinId && byId.has(slot.pinId)) {
                const cand = byId.get(slot.pinId);
                const uCode = uniqueMap.get(cand.id) || '';
                const sTag = shortTagMap.get(cand.id) || '';
                const dLbl = getScadaPinDisplayCodePm(cand, pool, receivingFdMap);
                if (doesRawSlotStillMatchPinPm(cand, slot.code, uCode, sTag, dLbl)) {
                    chosen = cand;
                }
            }
            if (!chosen) {
                chosen = pool.find(p => String(p.id).toLowerCase() === q)
                    || pool.find(p => (uniqueMap.get(p.id) || '').toLowerCase() === q);
            }
            if (!chosen) {
                const hashM = q.match(/#([a-z0-9]{3,8})$/i);
                const tapTag = extractTapShortTagTokenPm(q);
                const wantedTag = hashM ? hashM[1].toUpperCase() : tapTag;
                if (wantedTag) {
                    chosen = pool.find(p => (shortTagMap.get(p.id) || '').toUpperCase() === wantedTag);
                }
            }
            if (!chosen) {
                const byNodeId = pool.filter(p => String(p.scadaNode?.id || '').trim().toLowerCase() === q);
                if (byNodeId.length) chosen = pickBestCandidatePm(byNodeId);
            }
            if (!chosen) {
                const byTapId = pool.filter(p => buildDefaultTTapNodeIdPm(p, pool, receivingFdMap).toLowerCase() === q);
                if (byTapId.length) chosen = pickBestCandidatePm(byTapId);
            }
            if (!chosen) {
                const byDisplay = pool.filter(p => getScadaPinDisplayCodePm(p, pool, receivingFdMap).toLowerCase() === q);
                if (byDisplay.length) chosen = pickBestCandidatePm(byDisplay);
            }
            if (!chosen) {
                const byName = pool.filter(p => String(p.name || '').trim().toLowerCase() === q);
                if (byName.length) chosen = pickBestCandidatePm(byName);
            }
            if (!chosen) {
                const fuzzy = pool.filter(p => {
                    if (seen.has(p.id)) return false;
                    const nid = String(p.scadaNode?.id || '').trim().toLowerCase();
                    const nm = String(p.name || '').trim().toLowerCase();
                    return (nid && (nid.includes(q) || q.includes(nid))) || (nm && nm.includes(q));
                });
                chosen = pickBestCandidatePm(fuzzy);
            }
            if (chosen && !seen.has(chosen.id)) {
                seen.add(chosen.id);
                matched.push(chosen);
            }
        }
        return matched;
    }

    function populatePmScadaPinPicker(selectedPinId = '', targetGroupOpt = null) {
        const picker = document.getElementById('pmScadaPinPicker');
        const picker22 = document.getElementById('pmScadaPicker22kV');
        const picker115 = document.getElementById('pmScadaPicker115kV');
        const datalist = document.getElementById('pmScadaAllDatalist');
        const targetGrp = normPmGrp(targetGroupOpt || getEditingOrActivePmGroup());
        const visiblePins = getVisibleBranchScadaPinsPm(targetGrp);
        const receivingFdMap = computePinReceivingFeederMapPm(visiblePins);
        const dispCodeById = new Map();
        const dispCodeCounts = new Map();
        visiblePins.forEach(p => {
            const dc = getScadaPinDisplayCodePm(p, visiblePins, receivingFdMap) || p.name || '';
            dispCodeById.set(p.id, dc);
            if (dc) {
                const k = dc.toLowerCase();
                dispCodeCounts.set(k, (dispCodeCounts.get(k) || 0) + 1);
            }
        });

        const buildOptionTextPm = (p) => {
            const dispCode = dispCodeById.get(p.id) || p.name || '-';
            const isDupName = (dispCodeCounts.get(dispCode.toLowerCase()) || 0) > 1;
            const sub = (p.name && p.name !== dispCode) ? ` — ${p.name}` : '';
            const liveFd = receivingFdMap.get(p.id) || p.scadaNode?.fd || '';
            const fdTxt = liveFd ? ` [${liveFd}]` : '';
            const dupHint = (isDupName && !isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)))
                ? ` (${Number(p.lat).toFixed(4)},${Number(p.lon).toFixed(4)})`
                : '';
            return `⚡ ${safeEscHtml(dispCode)}${safeEscHtml(sub)}${safeEscHtml(fdTxt)}${safeEscHtml(dupHint)}`;
        };

        if (picker) {
            picker.innerHTML = `<option value="">-- เลือกอุปกรณ์จากผัง SCADA ${safeEscHtml(targetGrp)} (${visiblePins.length} จุด) --</option>`
                + visiblePins.map(p => `<option value="${safeEscHtml(p.id)}" ${p.id === selectedPinId ? 'selected' : ''}>${buildOptionTextPm(p)}</option>`).join('');
        }

        const buildVoltOptions = (volt) => {
            const preferred = visiblePins.filter(p => classifyScadaPinVoltagePm(p) === volt);
            const others = visiblePins.filter(p => classifyScadaPinVoltagePm(p) !== volt);
            const ordered = [...preferred, ...others];
            if (!ordered.length) return `<option value="">+ ยังไม่มีหมุด SCADA (${volt})</option>`;
            return `<option value="">+ เลือกหมุดเข้า ${volt} (${ordered.length} จุด)...</option>`
                + ordered.map(p => `<option value="${safeEscHtml(p.id)}">${buildOptionTextPm(p)}</option>`).join('');
        };

        if (picker22) picker22.innerHTML = buildVoltOptions('22kV');
        if (picker115) picker115.innerHTML = buildVoltOptions('115kV');
        if (datalist) {
            const seenCodes = new Set();
            datalist.innerHTML = visiblePins.map(p => {
                const code = dispCodeById.get(p.id) || '';
                if (!code || seenCodes.has(code.toLowerCase())) return '';
                seenCodes.add(code.toLowerCase());
                const liveFd = receivingFdMap.get(p.id) || p.scadaNode?.fd || '';
                const coordHint = (!isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)))
                    ? `${Number(p.lat).toFixed(4)},${Number(p.lon).toFixed(4)}`
                    : '';
                const label = [p.name && p.name !== code ? p.name : '', liveFd ? `วงจร ${liveFd}` : '', coordHint].filter(Boolean).join(' • ');
                return `<option value="${safeEscHtml(code)}" label="${safeEscHtml(label)}"></option>`;
            }).join('');
        }
        const feederDatalist = document.getElementById('pmScadaFeederDatalist');
        if (feederDatalist) {
            const seenFeeders = new Set();
            feederDatalist.innerHTML = visiblePins.map(p => {
                const fd = String(receivingFdMap.get(p.id) || p.scadaNode?.fd || '').trim().toUpperCase();
                if (!fd || seenFeeders.has(fd)) return '';
                seenFeeders.add(fd);
                return `<option value="${safeEscHtml(fd)}"></option>`;
            }).join('');
        }
    }

    function makeEmptyPmEquipDraftGroup() {
        return { circuit: '', devices: ['', ''], pinIds: ['', ''] };
    }

    function ensureDraftPmEquipGroupsState(voltage) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        let arr = is115 ? tempEquipGroups115kV : tempEquipGroups22kV;
        if (!Array.isArray(arr) || arr.length === 0) {
            arr = [makeEmptyPmEquipDraftGroup()];
            if (is115) tempEquipGroups115kV = arr;
            else tempEquipGroups22kV = arr;
        }
        arr.forEach(g => {
            if (typeof g.circuit !== 'string') g.circuit = String(g.circuit || '');
            if (!Array.isArray(g.devices) || g.devices.length === 0) g.devices = ['', ''];
            if (!Array.isArray(g.pinIds)) g.pinIds = [];
            while (g.pinIds.length < g.devices.length) g.pinIds.push('');
            if (g.pinIds.length > g.devices.length) g.pinIds.length = g.devices.length;
        });
        const curActive = Number(activeEquipGroupIdxByVolt[vKey] || 0);
        if (curActive < 0 || curActive >= arr.length) {
            activeEquipGroupIdxByVolt[vKey] = Math.max(0, arr.length - 1);
        }
        return arr;
    }

    function hydrateDraftGroupsFromCleanGroupsPm(cleanGroups) {
        if (!Array.isArray(cleanGroups) || cleanGroups.length === 0) {
            return [makeEmptyPmEquipDraftGroup()];
        }
        const healed = healPmCircuitGroupsDisplayLabelsPm(cleanGroups);
        return healed.map(g => {
            const devs = Array.isArray(g.devices) ? [...g.devices] : [];
            const pids = Array.isArray(g.pinIds) ? [...g.pinIds] : [];
            while (devs.length < 2) devs.push('');
            while (pids.length < devs.length) pids.push('');
            if (pids.length > devs.length) pids.length = devs.length;
            return { circuit: String(g.circuit || ''), devices: devs, pinIds: pids };
        });
    }

    function collectCleanPmEquipGroups(voltage) {
        const arr = ensureDraftPmEquipGroupsState(voltage);
        return normalizePmCircuitOutageGroups(arr);
    }

    function collectCleanPmEquipChain(voltage) {
        return flattenDevicesFromPmGroups(collectCleanPmEquipGroups(voltage));
    }

    function updatePmEquipChainsPreviewAndHiddenSync() {
        const groups22 = collectCleanPmEquipGroups('22kV');
        const groups115 = collectCleanPmEquipGroups('115kV');
        const block22 = formatPmVoltageCircuitGroupsBlock('22kV', groups22, '\n');
        const block115 = formatPmVoltageCircuitGroupsBlock('115kV', groups115, '\n');
        const txt22 = groups22.length ? formatPmVoltageCircuitGroupsBlock('22kV', groups22, ' ; ').replace(/^ระบบ22kV\s*;\s*/, 'ระบบ22kV ') : '';
        const txt115 = groups115.length ? formatPmVoltageCircuitGroupsBlock('115kV', groups115, ' ; ').replace(/^ระบบ115kV\s*;\s*/, 'ระบบ115kV ') : '';

        const prev22El = document.getElementById('pmEquipChain22Preview');
        if (prev22El) {
            prev22El.textContent = block22 || 'ระบบ22kV\n1.วงจร... ไฟดับจาก (พิมพ์รหัสอุปกรณ์ หรือคลิกเลือกหมุดบนแผนที่)';
            prev22El.className = block22
                ? 'text-[11px] font-extrabold text-teal-900 bg-teal-100/80 border border-teal-300 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words tabular-nums'
                : 'text-[10.5px] font-semibold text-slate-400 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 whitespace-pre-line break-words tabular-nums';
        }
        const prev115El = document.getElementById('pmEquipChain115Preview');
        if (prev115El) {
            prev115El.textContent = block115 || 'ระบบ115kV\n1.วงจร... ไฟดับจาก (พิมพ์รหัสอุปกรณ์ หรือคลิกเลือกหมุดบนแผนที่)';
            prev115El.className = block115
                ? 'text-[11px] font-extrabold text-indigo-900 bg-indigo-100/80 border border-indigo-300 rounded-lg px-2.5 py-1.5 whitespace-pre-line break-words tabular-nums'
                : 'text-[10.5px] font-semibold text-slate-400 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 whitespace-pre-line break-words tabular-nums';
        }

        const eqHidden = document.getElementById('pmEquipCodeInput');
        if (eqHidden) {
            eqHidden.value = [txt22, txt115].filter(Boolean).join(' | ');
        }
        const fdHidden = document.getElementById('pmFeederInput');
        if (fdHidden) {
            const combinedFeeders = collectUniqueCircuitsFromPmGroups(groups22, groups115).join(', ');
            if (combinedFeeders) {
                fdHidden.value = combinedFeeders;
            }
        }

        const clean22 = flattenDevicesFromPmGroups(groups22);
        const clean115 = flattenDevicesFromPmGroups(groups115);
        const pins = getVisibleBranchScadaPinsPm();
        const firstActiveGrp = groups22[0] || groups115[0] || null;
        const firstMatched = firstActiveGrp
            ? (matchBranchScadaPinsByChainPm(pins, firstActiveGrp.devices || [], firstActiveGrp.pinIds || null, firstActiveGrp.circuit || '')[0] || null)
            : null;
        const picker = document.getElementById('pmScadaPinPicker');
        if (picker && firstMatched) picker.value = firstMatched.id;
        else if (picker && !clean22.length && !clean115.length) picker.value = '';

        renderScadaChainHighlightOnFormMiniMap();
        window.evaluatePmDraftSafetyImpact?.(false);
    }

    function syncActiveEquipGroupVisualHighlightPm() {
        ['22kV', '115kV'].forEach(vKey => {
            const is115 = vKey === '115kV';
            const isVoltActive = formMiniMapPickTarget === vKey;
            const activeGIdx = Number(activeEquipGroupIdxByVolt[vKey] || 0);
            document.querySelectorAll(`[data-pm-equip-group-card="${vKey}"]`).forEach(card => {
                const gIdx = Number(card.getAttribute('data-pm-group-idx') || 0);
                const isTarget = isVoltActive && gIdx === activeGIdx;
                card.className = isTarget
                    ? (is115
                        ? 'p-2.5 rounded-xl border-2 border-indigo-500 bg-indigo-50/45 space-y-1.5 transition'
                        : 'p-2.5 rounded-xl border-2 border-teal-500 bg-teal-50/45 space-y-1.5 transition')
                    : 'p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 transition';
            });
            document.querySelectorAll(`[data-pm-equip-target-btn="${vKey}"]`).forEach(btn => {
                const gIdx = Number(btn.getAttribute('data-pm-group-idx') || 0);
                const isTarget = isVoltActive && gIdx === activeGIdx;
                btn.className = isTarget
                    ? (is115
                        ? 'shrink-0 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-extrabold shadow-sm whitespace-nowrap'
                        : 'shrink-0 px-2 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-extrabold shadow-sm whitespace-nowrap')
                    : 'shrink-0 px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 text-[10px] font-bold whitespace-nowrap';
                btn.textContent = isTarget ? `🎯 แมพ #${gIdx + 1}` : `🗺️ แมพ #${gIdx + 1}`;
            });
        });
    }

    function renderPmEquipChainRows(voltage) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const wrap = document.getElementById(is115 ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows');
        if (!wrap) return;
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const cirBadgeCls = is115
            ? 'bg-indigo-600 text-white border-indigo-600'
            : 'bg-teal-600 text-white border-teal-600';
        const stepBadgeCls = is115
            ? 'bg-indigo-100 text-indigo-900 border-indigo-200'
            : 'bg-teal-100 text-teal-900 border-teal-200';
        const focusCls = is115 ? 'focus:border-indigo-500' : 'focus:border-teal-500';
        const addDevBtnCls = is115
            ? 'bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-300'
            : 'bg-white hover:bg-teal-50 text-teal-800 border border-teal-300';

        wrap.innerHTML = groups.map((grp, gIdx) => {
            const cirPlaceholder = is115 ? 'ชื่อวงจร 115kV เช่น 115KV-L1' : 'ชื่อวงจร 22kV เช่น BNF06 หรือ F1';
            const devRowsHtml = grp.devices.map((val, dIdx) => {
                const stepLabel = dIdx === 0 ? 'ไฟดับจาก' : 'ถึง';
                const ph = dIdx === 0
                    ? (is115 ? 'รหัสอุปกรณ์ต้นทาง 115kV เช่น 115-CB01' : 'รหัสอุปกรณ์ต้นทาง 22kV เช่น BNF06CB-01')
                    : 'รหัสอุปกรณ์จุดถัดไป...';
                return `<div class="flex items-center gap-1.5">
                    <span class="w-16 shrink-0 text-center py-1.5 px-1.5 rounded-lg border ${stepBadgeCls} text-[10.5px] font-extrabold whitespace-nowrap">${stepLabel}</span>
                    <input type="text" list="pmScadaAllDatalist" value="${safeEscHtml(val || '')}" aria-label="ระบบ ${vKey} วงจรที่ ${gIdx + 1} ${stepLabel} ลำดับที่ ${dIdx + 1}" placeholder="${ph}" onfocus="setFormMiniMapPickTarget('${vKey}', ${gIdx})" oninput="onPmEquipSlotInput('${vKey}', ${gIdx}, ${dIdx}, this.value)" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 ${focusCls} bg-white text-xs font-semibold text-slate-800">
                    <button type="button" onclick="removePmEquipChainSlot('${vKey}', ${gIdx}, ${dIdx})" aria-label="ลบรหัสอุปกรณ์ ${vKey} วงจรที่ ${gIdx + 1} ลำดับที่ ${dIdx + 1}" title="ลบช่องรหัสอุปกรณ์นี้" class="shrink-0 w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-500 hover:text-rose-600 font-extrabold text-sm leading-none flex items-center justify-center">&times;</button>
                </div>`;
            }).join('');

            return `<div data-pm-equip-group-card="${vKey}" data-pm-group-idx="${gIdx}" class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 transition">
                <div class="flex items-center gap-1.5">
                    <span class="shrink-0 py-1.5 px-2 rounded-lg border ${cirBadgeCls} text-[11px] font-extrabold whitespace-nowrap tabular-nums">${gIdx + 1}. วงจร</span>
                    <input type="text" list="pmScadaFeederDatalist" value="${safeEscHtml(grp.circuit || '')}" aria-label="ระบบ ${vKey} ชื่อวงจรลำดับที่ ${gIdx + 1}" placeholder="${cirPlaceholder}" onfocus="setFormMiniMapPickTarget('${vKey}', ${gIdx})" oninput="onPmEquipCircuitInput('${vKey}', ${gIdx}, this.value)" class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 ${focusCls} bg-white text-xs font-extrabold text-slate-900 uppercase">
                    <button type="button" data-pm-equip-target-btn="${vKey}" data-pm-group-idx="${gIdx}" onclick="activatePmMiniMapEquipPick('${vKey}', ${gIdx})" title="คลิกเพื่อเลือกหมุดอุปกรณ์บนแผนที่เข้าวงจรที่ ${gIdx + 1}" class="shrink-0 px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 text-[10px] font-bold whitespace-nowrap">🗺️ แมพ #${gIdx + 1}</button>
                    <button type="button" onclick="removePmEquipCircuitGroup('${vKey}', ${gIdx})" aria-label="ลบชุดวงจร ${vKey} ลำดับที่ ${gIdx + 1}" title="ลบชุดวงจรที่ ${gIdx + 1}" class="shrink-0 w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-500 hover:text-rose-600 font-extrabold text-sm leading-none flex items-center justify-center">&times;</button>
                </div>
                <div class="space-y-1.5 pl-1 sm:pl-2 border-l-0">${devRowsHtml}</div>
                <div class="flex items-center justify-between gap-1.5 pt-0.5 pl-1 sm:pl-2">
                    <button type="button" onclick="addPmEquipChainSlot('${vKey}', ${gIdx})" class="${addDevBtnCls} px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold transition whitespace-nowrap">➕ เพิ่มรหัสอุปกรณ์ (ถึง...)</button>
                </div>
            </div>`;
        }).join('');

        syncActiveEquipGroupVisualHighlightPm();
        updatePmEquipChainsPreviewAndHiddenSync();
    }

    function setFormMiniMapPickTarget(targetVolt, optGroupIdx = null) {
        formMiniMapPickTarget = String(targetVolt).includes('115') ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(formMiniMapPickTarget);
        if (optGroupIdx !== null && optGroupIdx !== undefined && !isNaN(Number(optGroupIdx))) {
            const clamped = Math.max(0, Math.min(groups.length - 1, Number(optGroupIdx)));
            activeEquipGroupIdxByVolt[formMiniMapPickTarget] = clamped;
        }
        ['22kV', '115kV'].forEach(k => {
            const topBtn = document.getElementById('pmMapPickModeBtn-' + k);
            const barBtn = document.getElementById('pmMiniBarTargetBtn-' + k);
            const active = formMiniMapPickTarget === k;
            const gNum = Number(activeEquipGroupIdxByVolt[k] || 0) + 1;
            if (topBtn) {
                if (k === '22kV') {
                    topBtn.className = active
                        ? 'flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border-2 border-teal-600 bg-teal-600 text-white text-[10.5px] font-extrabold shadow-sm transition whitespace-nowrap'
                        : 'flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white text-teal-800 hover:bg-teal-50 text-[10.5px] font-bold transition whitespace-nowrap';
                } else {
                    topBtn.className = active
                        ? 'flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border-2 border-indigo-600 bg-indigo-600 text-white text-[10.5px] font-extrabold shadow-sm transition whitespace-nowrap'
                        : 'flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white text-indigo-800 hover:bg-indigo-50 text-[10.5px] font-bold transition whitespace-nowrap';
                }
            }
            if (barBtn) {
                barBtn.className = active
                    ? (k === '22kV'
                        ? 'px-2 py-0.5 rounded bg-teal-400 text-slate-950 font-extrabold text-[10px] shadow whitespace-nowrap'
                        : 'px-2 py-0.5 rounded bg-indigo-400 text-slate-950 font-extrabold text-[10px] shadow whitespace-nowrap')
                    : 'px-2 py-0.5 rounded bg-slate-700 text-slate-200 hover:bg-slate-600 font-bold text-[10px] whitespace-nowrap';
                barBtn.textContent = active ? `⚡ ระบบ ${k} (วงจร #${gNum})` : `⚡ ระบบ ${k}`;
            }
        });
        syncActiveEquipGroupVisualHighlightPm();
    }

    async function activatePmMiniMapEquipPick(targetVolt, optGroupIdx = null) {
        setFormMiniMapPickTarget(targetVolt, optGroupIdx);
        if (!isFormMiniMapOpen) await togglePmFormMiniMap(true);
        else {
            if (window.innerWidth < 768 && !isMiniMapFullscreen) {
                togglePmMiniMapFullscreen(true);
            }
            renderScadaPinsOnFormMiniMap();
            renderScadaChainHighlightOnFormMiniMap();
        }
        const wrap = document.getElementById('pmFormMiniMapWrap');
        if (wrap) {
            try { wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
        }
        const gNum = Number(activeEquipGroupIdxByVolt[formMiniMapPickTarget] || 0) + 1;
        const pins = getVisibleBranchScadaPinsPm();
        if (pins.length > 0 && formMiniMap && typeof L !== 'undefined') {
            const validLL = pins
                .filter(p => !isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)))
                .map(p => [Number(p.lat), Number(p.lon)]);
            if (validLL.length > 0) {
                try { formMiniMap.fitBounds(L.latLngBounds(validLL), { padding: [28, 28], maxZoom: 15 }); } catch (e) {}
            }
            safeToast(`🗺️ แตะหมุดอุปกรณ์บนแผนที่เพื่อเพิ่มเข้าระบบ ${formMiniMapPickTarget} (วงจรที่ ${gNum}) ได้เลยครับ`);
        } else {
            safeToast(`ℹ️ สาขานี้ยังไม่มีหมุดอุปกรณ์ SCADA บนแผนที่ — พิมพ์วงจรและรหัสอุปกรณ์ในช่อง ${formMiniMapPickTarget} ได้โดยตรงครับ`);
        }
    }

    function tryAutoPullCoordAndFeederFromPinPm(pin, panMiniMap = true, targetVolt = null, targetGroupIdx = null) {
        if (!pin) return;
        const cdEl = document.getElementById('pmCoordInput');
        const ttEl = document.getElementById('pmTitleInput');
        const visiblePins = getVisibleBranchScadaPinsPm();
        const receivingFdMap = computePinReceivingFeederMapPm(visiblePins);
        const liveFeeder = String(receivingFdMap.get(pin.id) || pin.scadaNode?.fd || '').trim().toUpperCase();
        if (liveFeeder && targetVolt) {
            const groups = ensureDraftPmEquipGroupsState(targetVolt);
            const gIdx = (targetGroupIdx !== null && targetGroupIdx !== undefined)
                ? Math.max(0, Math.min(groups.length - 1, Number(targetGroupIdx)))
                : Number(activeEquipGroupIdxByVolt[targetVolt] || 0);
            if (groups[gIdx] && !String(groups[gIdx].circuit || '').trim()) {
                groups[gIdx].circuit = liveFeeder;
            }
        }
        if (!isNaN(parseFloat(pin.lat)) && !isNaN(parseFloat(pin.lon))) {
            const lat = Number(pin.lat), lon = Number(pin.lon);
            if (cdEl && (!cdEl.value.trim() || autoPulledCoordPinId)) {
                if (!cdEl.value.trim()) {
                    cdEl.value = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
                    autoPulledCoordPinId = pin.id;
                    if (tempZoneType === 'c' && !tempCircleCenter) tempCircleCenter = [Number(lat.toFixed(5)), Number(lon.toFixed(5))];
                    if (isFormMiniMapOpen) { syncFormMiniMapMarker(lat, lon, panMiniMap); renderFormZoneOverlay(); }
                }
            }
        }
        if (ttEl && !ttEl.value.trim()) {
            const code = getScadaPinPreferredCodePm(pin, visiblePins, receivingFdMap);
            ttEl.value = `${getCategoryMeta(document.getElementById('pmCategorySelect')?.value || 'scada').name} (${code})`;
        }
    }

    function appendDeviceCodeToPmChain(voltage, codeStr, matchedPin = null, optGroupIdx = null, panMiniMapOnAutoCoord = true) {
        const cleanCode = String(codeStr || '').trim();
        if (!cleanCode) return;
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const gIdx = (optGroupIdx !== null && optGroupIdx !== undefined && !isNaN(Number(optGroupIdx)))
            ? Math.max(0, Math.min(groups.length - 1, Number(optGroupIdx)))
            : Number(activeEquipGroupIdxByVolt[vKey] || 0);
        activeEquipGroupIdxByVolt[vKey] = gIdx;
        const targetGrp = groups[gIdx];
        const slots = targetGrp.devices;
        const pids = targetGrp.pinIds;
        const incomingPid = String(matchedPin?.id || '').trim();

        let lastFilledIdx = -1;
        for (let i = slots.length - 1; i >= 0; i--) {
            if (String(slots[i] || '').trim()) {
                lastFilledIdx = i;
                break;
            }
        }
        if (lastFilledIdx !== -1) {
            const lastCode = String(slots[lastFilledIdx] || '').trim();
            const lastPid = String(pids[lastFilledIdx] || '').trim();
            const isSameTail = lastCode.toLowerCase() === cleanCode.toLowerCase()
                && (!incomingPid || !lastPid || incomingPid === lastPid);
            if (isSameTail) {
                safeToast(`⚡ "${cleanCode}" อยู่ท้ายลำดับวงจรที่ ${gIdx + 1} (${vKey}) แล้วครับ`);
                return;
            }
        }
        const emptyIdx = slots.findIndex(s => !String(s || '').trim());
        if (emptyIdx !== -1) {
            slots[emptyIdx] = cleanCode;
            pids[emptyIdx] = incomingPid;
        } else if (slots.length < 20) {
            slots.push(cleanCode);
            pids.push(incomingPid);
        } else {
            safeToast('⚠️ เพิ่มรหัสอุปกรณ์ได้สูงสุด 20 จุดต่อวงจรครับ');
            return;
        }
        if (matchedPin) tryAutoPullCoordAndFeederFromPinPm(matchedPin, panMiniMapOnAutoCoord, vKey, gIdx);
        renderPmEquipChainRows(vKey);
    }

    function addPmEquipCircuitGroup(voltage) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        if (groups.length >= 10) {
            safeToast('⚠️ เพิ่มชุดวงจรได้สูงสุด 10 วงจรต่อระบบแรงดันครับ');
            return;
        }
        groups.push(makeEmptyPmEquipDraftGroup());
        const newIdx = groups.length - 1;
        setFormMiniMapPickTarget(vKey, newIdx);
        renderPmEquipChainRows(vKey);
        const wrap = document.getElementById(is115 ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows');
        const cards = wrap ? wrap.querySelectorAll(`[data-pm-equip-group-card="${vKey}"]`) : [];
        const lastCard = cards[newIdx];
        const firstInp = lastCard ? lastCard.querySelector('input') : null;
        if (firstInp) firstInp.focus();
    }

    function syncClearedHiddenFeederIfNoCircuitsPm() {
        const fdHidden = document.getElementById('pmFeederInput');
        if (!fdHidden) return;
        const g22 = collectCleanPmEquipGroups('22kV');
        const g115 = collectCleanPmEquipGroups('115kV');
        const combined = collectUniqueCircuitsFromPmGroups(g22, g115).join(', ');
        fdHidden.value = combined;
    }

    function removePmEquipCircuitGroup(voltage, gIdx) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const idx = Number(gIdx || 0);
        if (groups.length <= 1) {
            groups[0] = makeEmptyPmEquipDraftGroup();
            activeEquipGroupIdxByVolt[vKey] = 0;
        } else if (idx >= 0 && idx < groups.length) {
            groups.splice(idx, 1);
            if (activeEquipGroupIdxByVolt[vKey] >= groups.length) {
                activeEquipGroupIdxByVolt[vKey] = Math.max(0, groups.length - 1);
            }
        }
        syncClearedHiddenFeederIfNoCircuitsPm();
        renderPmEquipChainRows(vKey);
    }

    function addPmEquipChainSlot(voltage, optGroupIdx = null) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const gIdx = (optGroupIdx !== null && optGroupIdx !== undefined && !isNaN(Number(optGroupIdx)))
            ? Math.max(0, Math.min(groups.length - 1, Number(optGroupIdx)))
            : Number(activeEquipGroupIdxByVolt[vKey] || 0);
        const slots = groups[gIdx].devices;
        if (slots.length >= 20) {
            safeToast('⚠️ เพิ่มรหัสอุปกรณ์ได้สูงสุด 20 จุดต่อวงจรครับ');
            return;
        }
        slots.push('');
        groups[gIdx].pinIds.push('');
        setFormMiniMapPickTarget(vKey, gIdx);
        renderPmEquipChainRows(vKey);
        const wrap = document.getElementById(is115 ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows');
        const card = wrap ? wrap.querySelector(`[data-pm-equip-group-card="${vKey}"][data-pm-group-idx="${gIdx}"]`) : null;
        const inputs = card ? card.querySelectorAll('input') : [];
        if (inputs.length > 0) inputs[inputs.length - 1].focus();
    }

    function removePmEquipChainSlot(voltage, gIdxOrSlotIdx, maybeSlotIdx = null) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const gIdx = maybeSlotIdx === null ? 0 : Math.max(0, Math.min(groups.length - 1, Number(gIdxOrSlotIdx || 0)));
        const dIdx = maybeSlotIdx === null ? Number(gIdxOrSlotIdx || 0) : Number(maybeSlotIdx || 0);
        const slots = groups[gIdx].devices;
        const pids = groups[gIdx].pinIds;
        if (slots.length <= 1) {
            slots[0] = '';
            pids[0] = '';
        } else if (dIdx >= 0 && dIdx < slots.length) {
            slots.splice(dIdx, 1);
            pids.splice(dIdx, 1);
        }
        renderPmEquipChainRows(vKey);
    }

    function clearPmEquipChainSlots(voltage) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        if (is115) tempEquipGroups115kV = [makeEmptyPmEquipDraftGroup()];
        else tempEquipGroups22kV = [makeEmptyPmEquipDraftGroup()];
        activeEquipGroupIdxByVolt[vKey] = 0;
        const pickerEl = document.getElementById(is115 ? 'pmScadaPicker115kV' : 'pmScadaPicker22kV');
        if (pickerEl) pickerEl.value = '';
        syncClearedHiddenFeederIfNoCircuitsPm();
        renderPmEquipChainRows(vKey);
        safeToast(`🧹 ล้างข้อมูลวงจรและอุปกรณ์ระบบ ${vKey} แล้ว`);
    }

    function onPmEquipCircuitInput(voltage, gIdx, rawVal) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const idx = Number(gIdx || 0);
        if (idx >= 0 && idx < groups.length) {
            groups[idx].circuit = String(rawVal || '').replace(/^(?:\d+\.\s*)?วงจร\s*/i, '');
        }
        syncClearedHiddenFeederIfNoCircuitsPm();
        updatePmEquipChainsPreviewAndHiddenSync();
    }

    function onPmEquipSlotInput(voltage, gIdx, dIdx, rawVal) {
        const is115 = String(voltage).includes('115');
        const vKey = is115 ? '115kV' : '22kV';
        const groups = ensureDraftPmEquipGroupsState(vKey);
        const gi = Number(gIdx || 0);
        const di = Number(dIdx || 0);
        if (gi >= 0 && gi < groups.length && di >= 0 && di < groups[gi].devices.length) {
            groups[gi].devices[di] = String(rawVal || '');
        }
        const trimmed = String(rawVal || '').trim();
        if (!trimmed) {
            if (groups[gi]?.pinIds && di >= 0 && di < groups[gi].pinIds.length) {
                groups[gi].pinIds[di] = '';
            }
        } else {
            const pins = getVisibleBranchScadaPinsPm();
            const receivingFdMap = computePinReceivingFeederMapPm(pins);
            const uniqueMap = buildUniqueScadaPinCodeMapPm(pins, receivingFdMap);
            const shortTagMap = derivePinSelfShortCodeMapPm(pins);
            const qLow = trimmed.toLowerCase();
            const wantedCirKey = normalizeFeederCompareKeyPm(groups[gi]?.circuit || '');
            const usedIdsInOtherSlots = new Set(
                (groups[gi]?.pinIds || []).filter((pid, idx) => idx !== di && Boolean(pid))
            );
            let anchorPin = null;
            for (let k = di - 1; k >= 0; k--) {
                const pId = groups[gi]?.pinIds?.[k];
                if (pId) {
                    anchorPin = pins.find(p => p.id === pId) || null;
                    if (anchorPin) break;
                }
            }

            const pickBestTypedPin = (cands) => {
                if (!cands || !cands.length) return null;
                const unused = cands.filter(p => !usedIdsInOtherSlots.has(p.id));
                const poolCands = unused.length > 0 ? unused : cands;
                if (poolCands.length === 1) return poolCands[0];
                if (wantedCirKey) {
                    const fdMatches = poolCands.filter(p => normalizeFeederCompareKeyPm(receivingFdMap.get(p.id) || p.scadaNode?.fd || '') === wantedCirKey);
                    if (fdMatches.length === 1) return fdMatches[0];
                    if (fdMatches.length > 1 && anchorPin) {
                        return fdMatches.slice().sort((a, b) => Math.hypot(a.lat - anchorPin.lat, a.lon - anchorPin.lon) - Math.hypot(b.lat - anchorPin.lat, b.lon - anchorPin.lon))[0];
                    }
                    if (fdMatches.length > 1) return fdMatches[0];
                }
                if (anchorPin) {
                    return poolCands.slice().sort((a, b) => Math.hypot(a.lat - anchorPin.lat, a.lon - anchorPin.lon) - Math.hypot(b.lat - anchorPin.lat, b.lon - anchorPin.lon))[0];
                }
                return poolCands[0];
            };

            let exactPin = pins.find(p => (uniqueMap.get(p.id) || '').toLowerCase() === qLow)
                || pins.find(p => String(p.id).toLowerCase() === qLow);
            if (!exactPin) {
                const hashM = qLow.match(/#([a-z0-9]{3,8})$/i);
                const tapTag = extractTapShortTagTokenPm(qLow);
                const wantedTag = hashM ? hashM[1].toUpperCase() : tapTag;
                if (wantedTag) {
                    exactPin = pins.find(p => (shortTagMap.get(p.id) || '').toUpperCase() === wantedTag) || null;
                }
            }
            if (!exactPin) {
                const byNodeId = pins.filter(p => String(p.scadaNode?.id || '').trim().toLowerCase() === qLow);
                if (byNodeId.length) exactPin = pickBestTypedPin(byNodeId);
            }
            if (!exactPin) {
                const byDisp = pins.filter(p => getScadaPinDisplayCodePm(p, pins, receivingFdMap).toLowerCase() === qLow);
                if (byDisp.length) exactPin = pickBestTypedPin(byDisp);
            }
            if (!exactPin) {
                const byName = pins.filter(p => String(p.name || '').trim().toLowerCase() === qLow);
                if (byName.length) exactPin = pickBestTypedPin(byName);
            }
            if (groups[gi]?.pinIds && di >= 0 && di < groups[gi].pinIds.length) {
                if (exactPin) {
                    groups[gi].pinIds[di] = exactPin.id;
                    if (isAutoGeneratedTapIdPm(trimmed) || /#[A-Z0-9]{3,8}$/i.test(trimmed)) {
                        const cleanLbl = getScadaPinDisplayCodePm(exactPin, pins, receivingFdMap) || exactPin.name || '';
                        if (cleanLbl && cleanLbl !== groups[gi].devices[di]) {
                            groups[gi].devices[di] = cleanLbl;
                            const wrap = document.getElementById(is115 ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows');
                            const card = wrap?.querySelector(`[data-pm-equip-group-card="${vKey}"][data-pm-group-idx="${gi}"]`);
                            const slotInputs = card ? card.querySelectorAll('input[list="pmScadaAllDatalist"]') : [];
                            if (slotInputs[di]) slotInputs[di].value = cleanLbl;
                        }
                    }
                } else {
                    const prevPid = groups[gi].pinIds[di];
                    const prevPin = prevPid ? pins.find(p => p.id === prevPid) : null;
                    const prevDisp = prevPin ? getScadaPinDisplayCodePm(prevPin, pins, receivingFdMap) : '';
                    if (!prevPin || !doesRawSlotStillMatchPinPm(prevPin, trimmed, uniqueMap.get(prevPid) || '', shortTagMap.get(prevPid) || '', prevDisp)) {
                        groups[gi].pinIds[di] = '';
                    }
                }
            }
            if (exactPin) {
                const hadCircuit = Boolean(String(groups[gi]?.circuit || '').trim());
                tryAutoPullCoordAndFeederFromPinPm(exactPin, false, vKey, gi);
                if (!hadCircuit && groups[gi]?.circuit) {
                    const wrap = document.getElementById(is115 ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows');
                    const card = wrap?.querySelector(`[data-pm-equip-group-card="${vKey}"][data-pm-group-idx="${gi}"]`);
                    const cirInp = card?.querySelector('input');
                    if (cirInp && document.activeElement !== cirInp) cirInp.value = groups[gi].circuit;
                }
            }
        }
        updatePmEquipChainsPreviewAndHiddenSync();
    }

    function onPmScadaChainDropdownPick(voltage, selectEl) {
        const pinId = selectEl ? selectEl.value : '';
        if (selectEl) selectEl.value = '';
        if (!pinId) return;
        const pins = getVisibleBranchScadaPinsPm();
        const pin = pins.find(p => p.id === pinId);
        if (!pin) return;
        const vKey = String(voltage).includes('115') ? '115kV' : '22kV';
        const gIdx = Number(activeEquipGroupIdxByVolt[vKey] || 0);
        setFormMiniMapPickTarget(vKey, gIdx);
        const code = getScadaPinPreferredCodePm(pin, pins);
        appendDeviceCodeToPmChain(vKey, code, pin, gIdx);
        safeToast(`⚡ เพิ่ม "${code}" เข้าระบบ ${vKey} (วงจรที่ ${gIdx + 1}) แล้ว`);
    }

    function onLegacyPmEquipCodeInputSync(rawVal) {
        const txt = String(rawVal || '').trim();
        if (!txt) return;
        if (collectCleanPmEquipGroups('22kV').length > 0 || collectCleanPmEquipGroups('115kV').length > 0) return;
        const devs = normalizePmEquipChain(txt);
        const paddedDevs = devs.length >= 2 ? devs : [devs[0] || '', ''];
        const emptyPids = paddedDevs.map(() => '');
        if (/115/.test(txt)) {
            tempEquipGroups115kV = [{ circuit: '', devices: paddedDevs, pinIds: emptyPids }];
            renderPmEquipChainRows('115kV');
        } else {
            tempEquipGroups22kV = [{ circuit: '', devices: paddedDevs, pinIds: emptyPids }];
            renderPmEquipChainRows('22kV');
        }
    }

    function onLegacyPmFeederInputSync(rawVal) {
        const fd = String(rawVal || '').trim().toUpperCase();
        if (!fd) return;
        const is115 = /115/.test(fd);
        const groups = ensureDraftPmEquipGroupsState(is115 ? '115kV' : '22kV');
        if (groups[0] && !String(groups[0].circuit || '').trim()) {
            groups[0].circuit = fd;
            renderPmEquipChainRows(is115 ? '115kV' : '22kV');
        }
    }

    function onFormMiniMapScadaPinClick(pinId) {
        const pins = getVisibleBranchScadaPinsPm();
        const pin = pins.find(p => p.id === pinId);
        if (!pin) return;
        const targetVolt = formMiniMapPickTarget === '115kV' ? '115kV' : '22kV';
        const gIdx = Number(activeEquipGroupIdxByVolt[targetVolt] || 0);
        const code = getScadaPinPreferredCodePm(pin, pins);
        appendDeviceCodeToPmChain(targetVolt, code, pin, gIdx, false);
        const cleanGroups = collectCleanPmEquipGroups(targetVolt);
        const grpLine = formatPmCircuitGroupLine(cleanGroups[gIdx] || cleanGroups[cleanGroups.length - 1], gIdx + 1);
        safeToast(`⚡ เลือกหมุด "${code}" เข้าระบบ ${targetVolt} (${grpLine || code})`);
    }

    function sanitizeScadaEdgeWaypointsPm(rawWaypoints, maxPoints = 35) {
        if (!Array.isArray(rawWaypoints) || rawWaypoints.length === 0) return [];
        const out = [];
        for (const pt of rawWaypoints) {
            if (!Array.isArray(pt) || pt.length < 2) continue;
            const lat = Number(pt[0]), lon = Number(pt[1]);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
            out.push([Number(lat.toFixed(6)), Number(lon.toFixed(6))]);
            if (out.length >= maxPoints) break;
        }
        return out;
    }

    function buildScadaEdgePolylineLatLngsPm(fromPin, edge, toPin) {
        const la1 = Number(fromPin?.lat), lo1 = Number(fromPin?.lon);
        const la2 = Number(toPin?.lat), lo2 = Number(toPin?.lon);
        if (!Number.isFinite(la1) || !Number.isFinite(lo1) || !Number.isFinite(la2) || !Number.isFinite(lo2)) return [];
        const wps = sanitizeScadaEdgeWaypointsPm(edge?.w);
        return [[la1, lo1], ...wps, [la2, lo2]];
    }

    function applyParallelLatLngOffsetPm(latlngs, offsetMeters) {
        if (!Array.isArray(latlngs) || latlngs.length < 2 || !offsetMeters || Math.abs(offsetMeters) < 0.05) return latlngs;
        return latlngs.map((pt, idx) => {
            const pA = latlngs[Math.max(0, idx - 1)];
            const pB = latlngs[Math.min(latlngs.length - 1, idx + 1)];
            const cosLat = Math.max(0.2, Math.cos((pt[0] * Math.PI) / 180));
            const dx = (pB[1] - pA[1]) * cosLat;
            const dy = pB[0] - pA[0];
            const len = Math.hypot(dx, dy);
            if (len < 1e-9) return pt;
            const nx = -dy / len;
            const ny = dx / len;
            const dLat = (ny * offsetMeters) / 111320;
            const dLon = (nx * offsetMeters) / (111320 * cosLat);
            return [pt[0] + dLat, pt[1] + dLon];
        });
    }

    function traceScadaGraphPolylineBetweenPinsPm(pins, orderedTargetPins, preferredCircuit = '') {
        const targets = (Array.isArray(orderedTargetPins) ? orderedTargetPins : []).filter(
            p => Boolean(p && p.id && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)))
        );
        if (!targets.length) return [];
        if (targets.length === 1) return [[Number(targets[0].lat), Number(targets[0].lon)]];

        const pool = Array.isArray(pins) ? pins.filter(p => Boolean(p && p.id)) : [];
        const byId = new Map(pool.map(p => [p.id, p]));
        targets.forEach(t => { if (!byId.has(t.id)) byId.set(t.id, t); });

        const adj = new Map();
        const addAdj = (u, item) => {
            let arr = adj.get(u);
            if (!arr) { arr = []; adj.set(u, arr); }
            arr.push(item);
        };
        const approxDist = (pts) => {
            let sum = 0;
            for (let i = 0; i < pts.length - 1; i++) {
                sum += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            }
            return Math.max(1e-6, sum);
        };
        const wantedFd = String(preferredCircuit || '').trim().toUpperCase();

        for (const p of byId.values()) {
            if (!Array.isArray(p.scadaLines)) continue;
            for (const edge of p.scadaLines) {
                if (!edge || !edge.to) continue;
                const dst = byId.get(edge.to);
                if (!dst) continue;
                const fwdCoords = buildScadaEdgePolylineLatLngsPm(p, edge, dst);
                if (fwdCoords.length < 2) continue;
                const edgeFd = String(edge.fd || '').trim().toUpperCase();
                const fdPenalty = (wantedFd && edgeFd && edgeFd !== wantedFd) ? 2.5 : 1.0;
                const cost = approxDist(fwdCoords) * fdPenalty;
                addAdj(p.id, { toId: dst.id, coords: fwdCoords, cost });
                addAdj(dst.id, { toId: p.id, coords: fwdCoords.slice().reverse(), cost });
            }
        }

        const findShortestLeg = (startPin, endPin) => {
            if (startPin.id === endPin.id) return [[Number(startPin.lat), Number(startPin.lon)]];
            const dist = new Map([[startPin.id, 0]]);
            const prev = new Map();
            const visited = new Set();
            const queue = [{ id: startPin.id, d: 0 }];
            while (queue.length > 0) {
                queue.sort((a, b) => a.d - b.d);
                const cur = queue.shift();
                if (visited.has(cur.id)) continue;
                visited.add(cur.id);
                if (cur.id === endPin.id) break;
                const nbs = adj.get(cur.id) || [];
                for (const nb of nbs) {
                    if (visited.has(nb.toId)) continue;
                    const nd = cur.d + nb.cost;
                    if (nd < (dist.get(nb.toId) ?? Infinity)) {
                        dist.set(nb.toId, nd);
                        prev.set(nb.toId, { fromId: cur.id, coords: nb.coords });
                        queue.push({ id: nb.toId, d: nd });
                    }
                }
            }
            if (!prev.has(endPin.id)) {
                return [[Number(startPin.lat), Number(startPin.lon)], [Number(endPin.lat), Number(endPin.lon)]];
            }
            const segs = [];
            let curId = endPin.id, guard = 0;
            while (curId !== startPin.id && guard < 200) {
                guard++;
                const step = prev.get(curId);
                if (!step) break;
                segs.push(step.coords);
                curId = step.fromId;
            }
            segs.reverse();
            const stitched = [];
            for (const seg of segs) {
                for (let i = 0; i < seg.length; i++) {
                    if (stitched.length > 0 && i === 0) continue;
                    stitched.push(seg[i]);
                }
            }
            return stitched;
        };

        const fullCorridor = [];
        for (let i = 0; i < targets.length - 1; i++) {
            const leg = findShortestLeg(targets[i], targets[i + 1]);
            for (let j = 0; j < leg.length; j++) {
                if (fullCorridor.length > 0 && j === 0) continue;
                fullCorridor.push(leg[j]);
            }
        }
        return fullCorridor;
    }

    function refreshFormMiniMapTooltipPositionsPm() {
        if (!formScadaPinsLayer) return;
        const runUpdate = () => {
            if (!formScadaPinsLayer) return;
            formScadaPinsLayer.eachLayer(ly => {
                try { ly.getTooltip?.()?._updatePosition?.(); } catch (e) {}
            });
        };
        runUpdate();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(runUpdate);
    }

    function syncFormMiniMapScadaZoomClasses() {
        const el = document.getElementById('pmFormMiniLeafletMap');
        if (!el || !formMiniMap) return;
        const z = Number(formMiniMap.getZoom() || 0);
        const hideScada = z < PM_SCADA_LABEL_MIN_ZOOM;
        const hideTap = z < PM_SCADA_TAP_LABEL_MIN_ZOOM;
        el.classList.toggle('pm-hide-scada-labels', hideScada);
        el.classList.toggle('pm-hide-tap-labels', hideTap);
        el.classList.toggle('pm-hide-tap-dots-far', z < 11);
        if (!hideScada && !el.classList.contains('pm-zoom-animating')) {
            refreshFormMiniMapTooltipPositionsPm();
        }
        const cntBadge = document.getElementById('pmMiniMapScadaCountBadge');
        if (cntBadge && cntBadge.dataset.pinTotal) {
            const tot = Number(cntBadge.dataset.pinTotal || 0);
            if (tot > 0) {
                cntBadge.textContent = z >= PM_SCADA_LABEL_MIN_ZOOM
                    ? `หมุด SCADA ${tot} จุด`
                    : `หมุด SCADA ${tot} จุด (ซูมใกล้ ≥15 ดูป้ายรหัส)`;
            }
        }
    }

    function sanitizeCssColorPm(rawCol, fallbackHex = '#10b981') {
        const s = String(rawCol ?? '').trim();
        if (!s) return fallbackHex;
        if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
        if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(s)) return s;
        if (/^[a-zA-Z]{3,20}$/.test(s)) return s;
        return fallbackHex;
    }

    function buildFormMiniMapScadaNodeIconPm(pin, isTap, is115) {
        const nd = pin.scadaNode || {};
        const rawT = String(nd.t || (isTap ? 'TAP' : 'PIN')).trim().toUpperCase();
        const eqType = rawT === 'CB' ? 'RC' : rawT;
        const st = String(nd.st || 'C').trim().toUpperCase();
        const ownCol = sanitizeCssColorPm(nd.col, is115 ? '#6366f1' : '#10b981');
        const isOpen = st === 'O';
        const isFault = st === 'F';

        if (isTap || eqType === 'TAP') {
            const dotBg = isFault ? '#fef2f2' : (isOpen ? '#ffffff' : ownCol);
            const dotBrd = isFault ? '2px solid #ef4444' : (isOpen ? `2px solid ${ownCol}` : '2px solid #ffffff');
            return L.divIcon({
                className: 'pm-minimap-scada-pin pm-minimap-tap-marker',
                html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="width:11px;height:11px;border-radius:9999px;background:${dotBg};border:${dotBrd};box-shadow:0 1px 4px rgba(0,0,0,0.6);"></div></div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
        }

        const bg = isFault ? '#ef4444' : (isOpen ? '#ffffff' : ownCol);
        const fg = (isOpen && !isFault) ? '#0f172a' : '#ffffff';
        const brd = isFault ? '2px solid #fde047' : (isOpen ? `2.5px solid ${ownCol}` : '2px solid #ffffff');

        if (eqType === 'RC') {
            return L.divIcon({
                className: 'pm-minimap-scada-pin',
                html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="width:21px;height:21px;border-radius:4px;background:${bg};border:${brd};color:${fg};font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.48);">CB</div></div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
        }
        if (eqType === 'VS') {
            return L.divIcon({
                className: 'pm-minimap-scada-pin',
                html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="width:15px;height:15px;transform:rotate(45deg);border-radius:3px;background:${bg};border:${brd};box-shadow:0 2px 6px rgba(0,0,0,0.45);"></div></div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
        }
        if (eqType === 'TR' || eqType === 'VB' || eqType === 'DF') {
            const symTxt = eqType === 'DF' ? '&amp;' : eqType;
            return L.divIcon({
                className: 'pm-minimap-scada-pin',
                html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="min-width:19px;height:18px;padding:0 3px;border-radius:4px;background:${bg};border:${brd};color:${fg};font-size:8.5px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${symTxt}</div></div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
        }
        if (eqType === 'S') {
            return L.divIcon({
                className: 'pm-minimap-scada-pin',
                html: `<div style="width:26px;height:20px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="width:24px;height:14px;border-radius:4px;background:${bg};border:${brd};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 5px rgba(0,0,0,0.45);"><svg width="18" height="10" viewBox="0 0 28 16"><path d="${isOpen ? 'M2 12 H9.5 L16.5 3.5 M19 12 H26' : 'M2 10 H26'}" fill="none" stroke="${fg}" stroke-width="2.6" stroke-linecap="round"/></svg></div></div>`,
                iconSize: [26, 20],
                iconAnchor: [13, 10]
            });
        }
        return L.divIcon({
            className: 'pm-minimap-scada-pin',
            html: `<div style="width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><div style="width:18px;height:18px;border-radius:9999px;background:${bg};border:${brd};color:${fg};font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.45);">⚡</div></div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });
    }

    function renderScadaPinsOnFormMiniMap() {
        if (!formMiniMap || typeof L === 'undefined') return;
        if (!formScadaPinsLayer) formScadaPinsLayer = L.layerGroup().addTo(formMiniMap);
        formScadaPinsLayer.clearLayers();
        if (!formMiniScadaCanvasRenderer && typeof L.canvas === 'function') {
            formMiniScadaCanvasRenderer = L.canvas({ padding: 0.35 });
        }
        const pins = getVisibleBranchScadaPinsPm();
        const cntBadge = document.getElementById('pmMiniMapScadaCountBadge');
        if (cntBadge) {
            cntBadge.dataset.pinTotal = String(pins.length);
            cntBadge.textContent = `หมุด SCADA ${pins.length} จุด`;
        }
        syncFormMiniMapScadaZoomClasses();
        if (!pins.length) return;

        const receivingFdMap = computePinReceivingFeederMapPm(pins);
        const byId = new Map(pins.map(p => [p.id, p]));
        const pairGroups = new Map();
        const rawEdges = [];

        pins.forEach(p => {
            if (!Array.isArray(p.scadaLines)) return;
            p.scadaLines.forEach(edge => {
                if (!edge || !edge.to) return;
                const dst = byId.get(edge.to);
                if (!dst) return;
                const coords = buildScadaEdgePolylineLatLngsPm(p, edge, dst);
                if (coords.length < 2) return;
                const pairKey = p.id < dst.id ? `${p.id}::${dst.id}` : `${dst.id}::${p.id}`;
                const entry = { fromPin: p, toPin: dst, edge, coords, pairKey, sameCanonicalDir: p.id < dst.id };
                rawEdges.push(entry);
                let grp = pairGroups.get(pairKey);
                if (!grp) { grp = []; pairGroups.set(pairKey, grp); }
                grp.push(entry);
            });
        });

        const rOpt = formMiniScadaCanvasRenderer ? { renderer: formMiniScadaCanvasRenderer, interactive: false } : { interactive: false };
        rawEdges.forEach(item => {
            const sibs = pairGroups.get(item.pairKey) || [item];
            let offsetM = 0;
            if (item.edge.side) {
                offsetM = Number(item.edge.side) * 3.2;
            } else if (sibs.length > 1) {
                const idxInPair = sibs.indexOf(item);
                const centered = idxInPair - (sibs.length - 1) / 2;
                offsetM = centered * 4.5 * (item.sameCanonicalDir ? 1 : -1);
            }
            const drawCoords = offsetM ? applyParallelLatLngOffsetPm(item.coords, offsetM) : item.coords;
            const isDead = Boolean(item.edge.off || item.fromPin.scadaNode?.st === 'O');
            const isUg = item.edge.st === 'ug';
            const lineCol = isDead ? '#ffffff' : sanitizeCssColorPm(item.edge.col, '#10b981');
            const dash = isDead ? '7, 6' : (isUg ? '6, 5' : null);

            L.polyline(drawCoords, {
                ...rOpt,
                color: isDead ? '#334155' : 'rgba(15,23,42,0.72)',
                weight: isDead ? 5.5 : 5.2,
                opacity: 0.85
            }).addTo(formScadaPinsLayer);

            L.polyline(drawCoords, {
                ...rOpt,
                color: lineCol,
                weight: 3.1,
                opacity: 0.95,
                ...(dash ? { dashArray: dash } : {})
            }).addTo(formScadaPinsLayer);
        });

        pins.forEach(p => {
            const la = parseFloat(p.lat), lo = parseFloat(p.lon);
            if (isNaN(la) || isNaN(lo)) return;
            const isTap = isScadaPinTTapPm(p, pins);
            const is115 = classifyScadaPinVoltagePm(p) === '115kV';
            const code = getScadaPinDisplayCodePm(p, pins, receivingFdMap);
            const icon = buildFormMiniMapScadaNodeIconPm(p, isTap, is115);
            const m = L.marker([la, lo], { icon, zIndexOffset: isTap ? 320 : 380 });
            const tipCls = isTap
                ? 'pm-scada-code-tooltip pm-scada-tap-tooltip'
                : (is115 ? 'pm-scada-code-tooltip pm-scada-115-tooltip' : 'pm-scada-code-tooltip');
            const tipPrefix = isTap ? '• ' : '⚡ ';
            m.bindTooltip(`${tipPrefix}${safeEscHtml(code)}`, {
                permanent: true,
                direction: 'top',
                offset: [0, isTap ? -8 : -13],
                className: tipCls
            });
            m.on('click', ev => {
                try { L.DomEvent?.stopPropagation?.(ev); } catch (e) {}
                if (ev?.originalEvent) {
                    ev.originalEvent.stopPropagation?.();
                    ev.originalEvent.preventDefault?.();
                }
                onFormMiniMapScadaPinClick(p.id);
            });
            m.addTo(formScadaPinsLayer);
        });
        if (!document.getElementById('pmFormMiniLeafletMap')?.classList.contains('pm-hide-scada-labels')) {
            refreshFormMiniMapTooltipPositionsPm();
        }
    }

    function renderScadaChainHighlightOnFormMiniMap() {
        if (!formMiniMap || typeof L === 'undefined') return;
        if (!formScadaChainLayer) formScadaChainLayer = L.layerGroup().addTo(formMiniMap);
        formScadaChainLayer.clearLayers();
        const pins = getVisibleBranchScadaPinsPm();
        if (!pins.length) return;
        const receivingFdMap = computePinReceivingFeederMapPm(pins);

        const drawGroups = (volt, groups, strokeHex, badgeBg) => {
            groups.forEach((grp, gIdx) => {
                const matched = matchBranchScadaPinsByChainPm(pins, grp.devices || [], grp.pinIds || null, grp.circuit || '');
                const corridorCoords = traceScadaGraphPolylineBetweenPinsPm(pins, matched, grp.circuit || '');
                if (corridorCoords.length >= 2) {
                    L.polyline(corridorCoords, {
                        color: '#0f172a',
                        weight: 7.5,
                        opacity: 0.65,
                        interactive: false
                    }).addTo(formScadaChainLayer);
                    L.polyline(corridorCoords, {
                        color: strokeHex,
                        weight: 5,
                        dashArray: '8 6',
                        opacity: 0.96,
                        interactive: false
                    }).addTo(formScadaChainLayer);
                }
                const cirTag = grp.circuit ? ` ${grp.circuit}` : ` #${gIdx + 1}`;
                matched.forEach((p, i) => {
                    const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                    if (isNaN(la) || isNaN(lo)) return;
                    const uCode = getScadaPinDisplayCodePm(p, pins, receivingFdMap);
                    L.circleMarker([la, lo], {
                        radius: 13,
                        color: strokeHex,
                        weight: 2.5,
                        fillColor: strokeHex,
                        fillOpacity: 0.24,
                        interactive: false
                    }).addTo(formScadaChainLayer);
                    const stepIcon = L.divIcon({
                        className: 'pm-minimap-chain-step',
                        html: `<div style="background:${badgeBg};color:#fff;border:1.5px solid #fff;border-radius:999px;padding:1px 6px;font-size:9.5px;font-weight:900;white-space:nowrap;box-shadow:0 2px 5px rgba(0,0,0,0.45);transform:translate(-50%,-165%);pointer-events:none;">${volt}${safeEscHtml(cirTag)} (${i + 1}: ${safeEscHtml(uCode)})</div>`,
                        iconSize: [0, 0],
                        iconAnchor: [0, 0]
                    });
                    L.marker([la, lo], { icon: stepIcon, interactive: false, zIndexOffset: 540 }).addTo(formScadaChainLayer);
                });
            });
        };

        drawGroups('22kV', collectCleanPmEquipGroups('22kV'), '#f97316', '#ea580c');
        drawGroups('115kV', collectCleanPmEquipGroups('115kV'), '#a855f7', '#7e22ce');
    }

    function ensurePmSimReturnFloatingBar(summaryText) {
        let bar = document.getElementById('pmSimReturnFloatingBar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'pmSimReturnFloatingBar';
            bar.className = 'fixed top-3 right-3 left-3 sm:left-auto sm:max-w-lg z-[1485] bg-slate-900/95 text-white border-2 border-amber-400 rounded-2xl shadow-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 backdrop-blur-md';
            document.body.appendChild(bar);
        }
        bar.innerHTML = `<div class="min-w-0 flex-1 space-y-0.5"><div class="text-[11px] font-extrabold text-amber-300">🧪 จำลองจุดไฟดับแผนงาน PM บนผัง SCADA</div><div class="text-[11px] text-slate-100 font-semibold break-words">${safeEscHtml(summaryText)}</div></div><button type="button" id="pmReturnFromScadaSimBtn" onclick="returnFromScadaSimToPmModal()" class="shrink-0 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3 py-1.5 rounded-xl shadow transition whitespace-nowrap">↩️ กลับหน้าต่างแผนงาน PM</button>`;
        bar.classList.remove('hidden');
    }

    function clearScadaWinPmSimOverlay(scadaWin) {
        try {
            if (scadaWin && scadaWin.__pmOutageSimOverlayLayer && scadaWin.__labeledLeafletMap) {
                scadaWin.__labeledLeafletMap.removeLayer(scadaWin.__pmOutageSimOverlayLayer);
                scadaWin.__pmOutageSimOverlayLayer = null;
            }
        } catch (e) {}
    }

    function returnFromScadaSimToPmModal() {
        const bar = document.getElementById('pmSimReturnFloatingBar');
        if (bar) bar.classList.add('hidden');
        const st = stashedPmSimReturnState;
        stashedPmSimReturnState = null;

        try {
            const iframe = document.getElementById('leftBrowserIframe');
            const scadaWin = (document.getElementById('techMainApp') && typeof window.toggleScadaSimMode === 'function')
                ? window
                : iframe?.contentWindow;
            if (scadaWin) {
                clearScadaWinPmSimOverlay(scadaWin);
                if (st?.activatedSimByPm && typeof scadaWin.toggleScadaSimMode === 'function') {
                    scadaWin.toggleScadaSimMode(false, true);
                }
            }
        } catch (e) {}

        if (st?.openedLeftDockTemp && typeof window.closeLeftWebBrowser === 'function') {
            if (st.prevLeftLastUrl) rawSet('elec_left_browser_last_url', st.prevLeftLastUrl);
            window.closeLeftWebBrowser();
        } else if (st?.prevDockWidth && typeof window.setLeftBrowserWidth === 'function') {
            window.setLeftBrowserWidth(st.prevDockWidth);
        }

        if (st?.wasTechJobsTab && typeof window.switchTechMainTab === 'function') {
            window.switchTechMainTab('jobs');
        }
        if (st?.wasCalOpen) {
            document.getElementById('pmCalendarModal')?.classList.remove('hidden');
        }
        if (st?.wasAlertOpen) {
            document.getElementById('pmAlertPopupModal')?.classList.remove('hidden');
        }
        if (st?.wasFormOpen) {
            document.getElementById('pmPlanFormModal')?.classList.remove('hidden');
            setTimeout(() => {
                autoResizePmNoteInput();
                try { formMiniMap?.invalidateSize(); } catch (e) {}
            }, 100);
        }
    }

    async function resolveTargetScadaSimulationWindow() {
        if (document.getElementById('techMainApp') && typeof window.toggleScadaSimMode === 'function') {
            if (typeof window.switchTechMainTab === 'function') window.switchTechMainTab('map');
            for (let i = 0; i < 30; i++) {
                if (window.__labeledLeafletMap) break;
                await new Promise(r => setTimeout(r, 120));
            }
            return window;
        }

        const dock = document.getElementById('leftBrowserDock');
        const iframe = document.getElementById('leftBrowserIframe');
        if (!dock || !iframe) return null;

        rawSet('elec_left_browser_last_url', './page2.html?tab=map');
        if (typeof window.openLeftWebBrowser === 'function') {
            window.openLeftWebBrowser();
        } else {
            dock.classList.remove('hidden');
            dock.classList.add('flex');
        }
        if (window.innerWidth >= 1024 && typeof window.setLeftBrowserWidth === 'function') {
            const curW = parseFloat(rawGet('elec_left_browser_width') || '55');
            if (curW < 58) window.setLeftBrowserWidth('62vw');
        }
        const curSrc = String(iframe.getAttribute('src') || '');
        if (!curSrc.includes('page2.html')) {
            iframe.src = './page2.html?tab=map';
        }

        for (let i = 0; i < 55; i++) {
            try {
                const cw = iframe.contentWindow;
                if (cw && typeof cw.toggleScadaSimMode === 'function') {
                    if (typeof cw.switchTechMainTab === 'function') cw.switchTechMainTab('map');
                    if (cw.__labeledLeafletMap) return cw;
                }
            } catch (e) {}
            await new Promise(r => setTimeout(r, 150));
        }
        return iframe.contentWindow || null;
    }

    async function openPmPlanInScadaSimulation(planIdOrDraft = '__FORM_DRAFT__') {
        if (!isUserCurrentlyLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนเปิดดูจุดไฟดับในผังสกาด้าจำลอง');
            return;
        }

        let simGroups22 = [];
        let simGroups115 = [];
        let chain22 = [];
        let chain115 = [];
        let legacyOnly = '';
        let linkedPinId = '';
        let ownerGrp = getEditingOrActivePmGroup();
        let planTitle = '';
        let fallbackLat = NaN;
        let fallbackLon = NaN;

        if (planIdOrDraft === '__FORM_DRAFT__') {
            simGroups22 = collectCleanPmEquipGroups('22kV');
            simGroups115 = collectCleanPmEquipGroups('115kV');
            chain22 = flattenDevicesFromPmGroups(simGroups22);
            chain115 = flattenDevicesFromPmGroups(simGroups115);
            linkedPinId = (document.getElementById('pmScadaPinPicker')?.value || '').trim();
            planTitle = (document.getElementById('pmTitleInput')?.value || '').trim() || 'ร่างแผนงานบำรุงรักษา PM';
            const parsedCd = await parsePmCoordOrShortLink(document.getElementById('pmCoordInput')?.value || '');
            if (parsedCd) { fallbackLat = parsedCd.lat; fallbackLon = parsedCd.lon; }
        } else {
            loadPmPlansFromStorage();
            const item = getAllVisibleCalendarItems().find(x => x.id === planIdOrDraft)
                || pmPlans.find(x => x.id === planIdOrDraft && !x.pmDeleted);
            if (!item) {
                safeToast('⚠️ ไม่พบข้อมูลแผนงาน PM นี้');
                return;
            }
            const chains = getPlanEquipChains(item);
            simGroups22 = chains.groups22;
            simGroups115 = chains.groups115;
            chain22 = chains.chain22;
            chain115 = chains.chain115;
            legacyOnly = chains.legacyOnly;
            linkedPinId = item.linkedPinId || '';
            ownerGrp = normPmGrp(item.ownerGroup || getActivePmGroup());
            planTitle = item.title || 'แผนงานบำรุงรักษา PM';
            fallbackLat = parseFloat(item.lat);
            fallbackLon = parseFloat(item.lon);
        }

        if (!simGroups22.length && !simGroups115.length && !chain22.length && !chain115.length && !legacyOnly && !linkedPinId) {
            safeToast('⚠️ กรุณาเลือกหรือกรอกรหัสอุปกรณ์ 22kV / 115kV อย่างน้อย 1 จุดก่อนเปิดดูผังสกาด้าจำลองครับ');
            return;
        }

        const formEl = document.getElementById('pmPlanFormModal');
        const calEl = document.getElementById('pmCalendarModal');
        const alertEl = document.getElementById('pmAlertPopupModal');
        const dockEl = document.getElementById('leftBrowserDock');
        const wasFormOpen = Boolean(formEl && !formEl.classList.contains('hidden'));
        const wasCalOpen = Boolean(calEl && !calEl.classList.contains('hidden'));
        const wasAlertOpen = Boolean(alertEl && !alertEl.classList.contains('hidden'));
        const wasDockHidden = Boolean(dockEl && dockEl.classList.contains('hidden'));
        const prevLeftLastUrl = rawGet('elec_left_browser_last_url') || '';
        const prevDockWidth = rawGet('elec_left_browser_width') || '';
        const wasTechJobsTab = Boolean(document.getElementById('techMainApp') && !document.getElementById('techTabJobsPanel')?.classList.contains('hidden'));

        if (wasFormOpen) formEl.classList.add('hidden');
        if (wasCalOpen) calEl.classList.add('hidden');
        if (wasAlertOpen) alertEl.classList.add('hidden');

        const summaryParts = [
            simGroups22.length ? `ระบบ22kV ${simGroups22.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean).join(' ; ')}` : '',
            simGroups115.length ? `ระบบ115kV ${simGroups115.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean).join(' ; ')}` : '',
            (!simGroups22.length && !simGroups115.length && legacyOnly) ? `อุปกรณ์: ${legacyOnly}` : ''
        ].filter(Boolean);
        const summaryLine = summaryParts.join(' | ') || planTitle;

        stashedPmSimReturnState = {
            wasFormOpen,
            wasCalOpen,
            wasAlertOpen,
            openedLeftDockTemp: Boolean(dockEl && wasDockHidden),
            prevLeftLastUrl,
            prevDockWidth,
            wasTechJobsTab,
            activatedSimByPm: false
        };
        ensurePmSimReturnFloatingBar(summaryLine);

        const scadaWin = await resolveTargetScadaSimulationWindow();
        if (!scadaWin || typeof scadaWin.toggleScadaSimMode !== 'function') {
            returnFromScadaSimToPmModal();
            safeToast('❌ ไม่สามารถเปิดหน้าต่างผัง SCADA จำลองได้');
            return;
        }

        try {
            if (safeIsAdmin() && typeof scadaWin.onScadaAdminBranchChange === 'function') {
                const curScadaGrp = normPmGrpRaw(rawGet('elec_app_current_group') || '');
                if (curScadaGrp !== ownerGrp) {
                    await scadaWin.onScadaAdminBranchChange(ownerGrp);
                }
            }
        } catch (e) {}

        const wasSimAlreadyActive = Boolean(scadaWin.document?.body?.classList?.contains('scada-sim-active'));
        if (!wasSimAlreadyActive && stashedPmSimReturnState) {
            stashedPmSimReturnState.activatedSimByPm = true;
        }

        scadaWin.toggleScadaSimMode(true, true, true);
        if (typeof scadaWin.resetScadaSimAll === 'function') {
            scadaWin.resetScadaSimAll();
        }
        clearScadaWinPmSimOverlay(scadaWin);

        if (!scadaWin.toggleScadaSimMode.__pmOverlayHooked) {
            const origToggleSim = scadaWin.toggleScadaSimMode;
            const wrappedToggleSim = function (forceState, ...rest) {
                if (forceState === false) clearScadaWinPmSimOverlay(scadaWin);
                return origToggleSim.call(this, forceState, ...rest);
            };
            wrappedToggleSim.__pmOverlayHooked = true;
            scadaWin.toggleScadaSimMode = wrappedToggleSim;
        }

        let branchPins = getVisibleBranchScadaPinsPm(ownerGrp);
        if (!branchPins.length) {
            for (let waitIdx = 0; waitIdx < 8; waitIdx++) {
                await new Promise(r => setTimeout(r, 120));
                branchPins = getVisibleBranchScadaPinsPm(ownerGrp);
                if (branchPins.length > 0) break;
            }
        }
        const corridors22 = (simGroups22.length ? simGroups22 : (legacyOnly ? [{ circuit: '', devices: [legacyOnly] }] : []))
            .map((g, idx) => ({
                label: g.circuit ? `22kV (${idx + 1}.วงจร ${g.circuit})` : `22kV (#${idx + 1})`,
                circuit: g.circuit || '',
                pins: matchBranchScadaPinsByChainPm(branchPins, g.devices, g.pinIds || null, g.circuit || '')
            }))
            .filter(c => c.pins.length > 0);
        const corridors115 = simGroups115
            .map((g, idx) => ({
                label: g.circuit ? `115kV (${idx + 1}.วงจร ${g.circuit})` : `115kV (#${idx + 1})`,
                circuit: g.circuit || '',
                pins: matchBranchScadaPinsByChainPm(branchPins, g.devices, g.pinIds || null, g.circuit || '')
            }))
            .filter(c => c.pins.length > 0);

        if (!corridors22.length && !corridors115.length && linkedPinId) {
            const byId = branchPins.find(p => p.id === linkedPinId);
            if (byId) {
                if (classifyScadaPinVoltagePm(byId) === '115kV') corridors115.push({ label: '115kV', circuit: '', pins: [byId] });
                else corridors22.push({ label: '22kV', circuit: '', pins: [byId] });
            }
        }

        const allMatched = [];
        const seenMatched = new Set();
        [...corridors22, ...corridors115].forEach(cor => {
            cor.pins.forEach(p => {
                if (p && !seenMatched.has(p.id)) {
                    seenMatched.add(p.id);
                    allMatched.push(p);
                }
            });
        });

        let openedSwitchCount = 0;
        const prevInterceptor = scadaWin.__customConfirmInterceptor;
        scadaWin.__customConfirmInterceptor = (_msg, onConfirm) => {
            if (typeof onConfirm === 'function') onConfirm();
            return true;
        };
        try {
            for (const pin of allMatched) {
                const eqT = String(pin.scadaNode?.t || '').trim().toUpperCase();
                const curSt = String(pin.scadaNode?.st || 'C').trim().toUpperCase();
                if (SCADA_SWITCHABLE_SET_PM.has(eqT) && curSt !== 'O' && typeof scadaWin.simulateSwitchStateChange === 'function') {
                    scadaWin.simulateSwitchStateChange(pin.id, 'O');
                    openedSwitchCount++;
                }
            }
        } finally {
            scadaWin.__customConfirmInterceptor = prevInterceptor;
        }

        const sMap = scadaWin.__labeledLeafletMap;
        const sL = scadaWin.L;
        if (sMap && sL) {
            try { sMap.invalidateSize(); } catch (e) {}
            const overlay = sL.layerGroup().addTo(sMap);
            scadaWin.__pmOutageSimOverlayLayer = overlay;
            const fitPoints = [];

            const drawSimCorridor = (voltLabel, circuitCode, pinsArr, strokeHex, badgeBg) => {
                const pts = traceScadaGraphPolylineBetweenPinsPm(branchPins, pinsArr, circuitCode);
                pts.forEach(pt => fitPoints.push(pt));
                if (pts.length >= 2) {
                    sL.polyline(pts, {
                        color: strokeHex,
                        weight: 7,
                        dashArray: '10 8',
                        opacity: 0.9
                    }).bindTooltip(`🔌 แนวขอบเขตไฟดับจำลอง ${voltLabel}: ${pinsArr.map(x => getScadaPinPreferredCodePm(x, branchPins)).join(' ถึง ')}`, { sticky: true }).addTo(overlay);
                }
                pinsArr.forEach((p, idx) => {
                    const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                    if (isNaN(la) || isNaN(lo)) return;
                    const code = getScadaPinPreferredCodePm(p, branchPins);
                    const prefix = idx === 0 ? 'ไฟดับจาก' : 'ถึง';
                    sL.circleMarker([la, lo], {
                        radius: 18,
                        color: strokeHex,
                        weight: 3,
                        fillColor: strokeHex,
                        fillOpacity: 0.22
                    }).addTo(overlay);
                    const calloutIcon = sL.divIcon({
                        className: 'pm-sim-callout-badge',
                        html: `<div style="background:${badgeBg};color:#fff;border:2px solid #fde047;border-radius:10px;padding:3px 8px;font-family:'Prompt',sans-serif;font-size:10.5px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);transform:translate(-50%,-155%);">🔌 ${safeEscHtml(voltLabel)} (${prefix} ${safeEscHtml(code)})</div>`,
                        iconSize: [0, 0],
                        iconAnchor: [0, 0]
                    });
                    sL.marker([la, lo], { icon: calloutIcon, zIndexOffset: 900 }).addTo(overlay);
                });
            };

            corridors22.forEach(cor => drawSimCorridor(cor.label, cor.circuit, cor.pins, '#f97316', '#ea580c'));
            corridors115.forEach(cor => drawSimCorridor(cor.label, cor.circuit, cor.pins, '#a855f7', '#7e22ce'));

            if (fitPoints.length >= 2) {
                try { sMap.fitBounds(sL.latLngBounds(fitPoints), { padding: [65, 65], maxZoom: 16 }); } catch (e) {}
            } else if (fitPoints.length === 1) {
                sMap.setView(fitPoints[0], 16);
            } else if (!isNaN(fallbackLat) && !isNaN(fallbackLon)) {
                sMap.setView([fallbackLat, fallbackLon], 15);
                const fallbackIcon = sL.divIcon({
                    className: 'pm-sim-fallback-badge',
                    html: `<div style="background:#0f172a;color:#fde047;border:2px solid #f59e0b;border-radius:12px;padding:5px 10px;font-family:'Prompt',sans-serif;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,0.5);transform:translate(-50%,-120%);">🧪 จุดแผนงาน PM: ${safeEscHtml(summaryLine)}</div>`,
                    iconSize: [0, 0],
                    iconAnchor: [0, 0]
                });
                sL.marker([fallbackLat, fallbackLon], { icon: fallbackIcon, zIndexOffset: 900 }).addTo(overlay);
            }
        }

        if (allMatched.length > 0) {
            safeToast(`🧪 เปิดผังสกาด้าจำลองแล้ว (พบหมุดอุปกรณ์ ${allMatched.length} จุด${openedSwitchCount > 0 ? `, จำลองปลดสวิตช์ ${openedSwitchCount} จุด` : ''})`);
        } else {
            safeToast('🧪 เปิดผังสกาด้าจำลองแล้ว (รหัสที่กรอกยังไม่มีหมุดตรงชื่อในผังสาขานี้ แสดงพิกัดแผนงานแทน)');
        }
    }

    let miniMapSyncSeq = 0;
    let tempPubEnabled = false;
    let tempZoneType = 'c';
    let tempCircleCenter = null;
    let tempCircleRadius = 300;
    let tempPolyPts = [];
    let pubDrawSubMode = 'circle'; // 'circle' | 'poly_click' | 'poly_lasso'
    let isMiniMapFullscreen = false;
    let formZoneShapeLayer = null;
    let formZoneHandlesLayer = null;
    let calMapZoneLayer = null;
    let lassoPolyline = null;
    let lassoRawPts = [];
    let isLassoDragging = false;
    let lastLassoFinishMs = 0;

    // ตัวแปรจัดการดูดชื่อสถานที่ในกรอบไฟดับ + AI Vision อ่านป้ายแผนที่แยกโควตารายกลุ่ม 100%
    const PM_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
    const FALLBACK_GEMINI_VISION_MODELS = [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite'
    ];
    const resolvedModelsByKeyCache = new Map();
    const unsupportedGeminiModels = new Set();
    let tempPubPlacesList = [];
    let tempPubLiveState = '';
    let tempPubLiveEta = '';
    let tempPubLiveAt = '';
    let tempPubLiveNote = '';
    let quickLiveModalPlanId = '';
    let quickLiveModalSelectedState = '';
    let isExtractingZonePlaces = false;
    let currentAnnounceModalItem = null;
    let currentAnnounceStyleMode = 'facebook';
    let currentAnnounceIsUnsavedDraft = false;
    let pendingAnnounceDraftPlanId = '';
    let lastGeneratedAnnounceText = '';
    let pendingRunScanAfterKeySave = false;
    let directGoogleTileBlockedUntilMs = 0;

    async function resolveAvailableVisionModelsPm(apiKey) {
        const keyTag = String(apiKey || '').slice(-10);
        const filterUnsupported = list => list.filter(m => !unsupportedGeminiModels.has(`${keyTag}:${m}`));
        if (resolvedModelsByKeyCache.has(keyTag)) {
            const cached = filterUnsupported(resolvedModelsByKeyCache.get(keyTag));
            if (cached.length > 0) return cached;
        }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
        try {
            const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
            const res = await _origFetchForPm(url, {
                headers: { 'x-goog-api-key': apiKey },
                signal: ctrl ? ctrl.signal : undefined
            });
            const data = await res.json().catch(() => null);
            if (res.status === 400 || res.status === 401 || res.status === 403) {
                const errMsg = String(data?.error?.message || '');
                if (res.status === 401 || /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)) {
                    const keyErr = new Error('API Key ไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตั้งค่าคีย์ AI ใหม่');
                    keyErr.isInvalidKey = true;
                    throw keyErr;
                }
            }
            if (res.ok && Array.isArray(data?.models)) {
                const candidates = [];
                data.models.forEach(m => {
                    if (!Array.isArray(m?.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) return;
                    const id = String(m.name || '').replace(/^models\//, '').trim();
                    const lowerId = id.toLowerCase();

                    // อันดับ 1: Gemini 4 Hydrogen (รุ่นใหม่ล่าสุดที่รองรับทั้ง Free & Paid Tier)
                    if (/^gemini-4-hydrogen(-preview)?$/i.test(id)) {
                        candidates.push({ id, score: lowerId.endsWith('-preview') ? 1480 : 1500 });
                        return;
                    }
                    // อันดับถัดมา: ตระกูล Gemini 3.x Flash และ Flash-Lite (3.8 Flash, 3.5 Flash-Lite, 3.6 Flash, 3.1 Flash-Lite)
                    const flashMatch = id.match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?(-preview)?$/i);
                    if (flashMatch) {
                        const ver = parseFloat(flashMatch[1]);
                        if (isNaN(ver) || ver < 3) return;
                        if (lowerId === 'gemini-3.5-flash') return; // รุ่นนี้ถูกแทนที่ด้วย 3.6 / 3.8 แล้ว
                        const isLite = Boolean(flashMatch[2]);
                        const isPreview = Boolean(flashMatch[3]);
                        const fastLiteBonus = lowerId === 'gemini-3.5-flash-lite' ? 25 : 0;
                        const score = 1000 + (ver * 100) + (isPreview ? -40 : 20) + (isLite ? 5 : 15) + fastLiteBonus;
                        candidates.push({ id, score });
                        return;
                    }
                    // สำรองเพิ่มเติมสำหรับคีย์แบบ Paid Tier (Gemini 4 Neon / Argon / Carbon)
                    if (/^gemini-4-(?:neon|argon|carbon)$/i.test(id)) {
                        candidates.push({ id, score: 1180 });
                    }
                });
                candidates.sort((a, b) => b.score - a.score);
                const ordered = candidates.map(c => c.id);
                if (ordered.length > 0) {
                    resolvedModelsByKeyCache.set(keyTag, ordered);
                    return filterUnsupported(ordered);
                }
            }
        } catch (err) {
            if (err?.isInvalidKey) throw err;
        } finally {
            if (timer) clearTimeout(timer);
        }
        return filterUnsupported(FALLBACK_GEMINI_VISION_MODELS);
    }

    function getGroupAiStorageKey(groupNameOpt = null) {
        const grp = normPmGrp(groupNameOpt || getEditingOrActivePmGroup());
        return `${PM_GROUP_AI_KEY_PREFIX}${grp}`;
    }

    function resetPmVisionModelCaches() {
        resolvedModelsByKeyCache.clear();
        unsupportedGeminiModels.clear();
    }

    function notifyPmGroupAiKeyChanged(storageKey, newVal) {
        resetPmVisionModelCaches();
        try {
            window.dispatchEvent(new StorageEvent('storage', { key: storageKey, newValue: newVal }));
        } catch (e) {}
    }

    function getCurrentGroupAiApiKey(groupNameOpt = null) {
        const k = getGroupAiStorageKey(groupNameOpt);
        let val = '';
        try { val = localStorage.getItem(k) || ''; } catch (e) {}
        return String(val || rawGet(k) || '').replace(/[^\x21-\x7E]/g, '').trim();
    }

    function maskAiApiKeyPm(rawKey) {
        const k = String(rawKey || '').trim();
        if (k.length < 12) return '';
        return `${k.slice(0, 8)}••••••••${k.slice(-4)}`;
    }

    function updateGroupAiKeyButtonsUI() {
        const grp = getEditingOrActivePmGroup();
        const hasKey = Boolean(getCurrentGroupAiApiKey(grp));
        const btnMap = document.getElementById('btnConfigGroupAiKeyMap');
        if (btnMap) {
            btnMap.textContent = hasKey ? '🔑 AI: พร้อม' : '🔑 ตั้งคีย์ AI';
            btnMap.title = `ตั้งค่า Gemini API Key เฉพาะกลุ่ม ${grp} (แยกโควตา 100%)`;
            btnMap.className = hasKey
                ? 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/60 px-2 py-1 rounded-lg text-[10px] font-extrabold shrink-0'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2 py-1 rounded-lg text-[10px] font-extrabold shadow shrink-0';
        }
        const btnForm = document.getElementById('btnConfigGroupAiKeyForm');
        if (btnForm) {
            btnForm.textContent = hasKey ? '🔑 คีย์ AI: พร้อม' : '🔑 ตั้งคีย์ AI กลุ่ม';
            btnForm.title = `ตั้งค่า Gemini API Key เฉพาะกลุ่ม ${grp} (แยกโควตา 100%)`;
            btnForm.className = hasKey
                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-1 rounded-lg text-[10px] font-extrabold'
                : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-400 px-2 py-1 rounded-lg text-[10px] font-extrabold';
        }
    }

    function openPmAiKeyModal(runScanAfterSave = false) {
        injectPmModalsDOM();
        ensurePmOutageZoneUiInjected();
        pendingRunScanAfterKeySave = Boolean(runScanAfterSave);
        const grp = getEditingOrActivePmGroup();
        const savedKey = getCurrentGroupAiApiKey(grp);
        const grpBadge = document.getElementById('pmAiKeyModalGroupBadge');
        const statusEl = document.getElementById('pmAiKeyCurrentStatus');
        const inp = document.getElementById('pmAiKeyInput');
        const saveBtn = document.getElementById('pmAiKeySaveBtn');
        const clearBtn = document.getElementById('pmAiKeyClearBtn');
        const skipBtn = document.getElementById('pmAiKeySkipBasicBtn');

        if (grpBadge) grpBadge.textContent = `🏢 โควตาแยกเฉพาะกลุ่ม: ${grp} (ไม่ปนกับกลุ่มอื่น 100%)`;
        if (statusEl) {
            statusEl.innerHTML = savedKey
                ? `สถานะปัจจุบัน: <b class="text-emerald-700">ผูกคีย์แล้ว (${safeEscHtml(maskAiApiKeyPm(savedKey))})</b>`
                : `สถานะปัจจุบัน: <b class="text-rose-600">ยังไม่ได้ตั้งค่าคีย์ AI สำหรับกลุ่ม ${safeEscHtml(grp)} ในเครื่องนี้</b>`;
        }
        if (inp) inp.value = savedKey;
        if (saveBtn) saveBtn.textContent = pendingRunScanAfterKeySave ? '💾 บันทึกคีย์ & ดูดชื่อทันที' : '💾 บันทึกคีย์ประจำกลุ่ม';
        if (clearBtn) clearBtn.classList.toggle('hidden', !savedKey);
        if (skipBtn) skipBtn.classList.toggle('hidden', !pendingRunScanAfterKeySave);

        document.getElementById('pmAiKeyConfigModal')?.classList.remove('hidden');
        setTimeout(() => inp?.focus(), 60);
    }

    function closePmAiKeyModal() {
        pendingRunScanAfterKeySave = false;
        document.getElementById('pmAiKeyConfigModal')?.classList.add('hidden');
    }

    function savePmGroupAiKeyFromModal() {
        const inp = document.getElementById('pmAiKeyInput');
        const rawVal = String(inp?.value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        const keyMatch = rawVal.match(/(?:AIza[0-9A-Za-z_-]{25,80}|AQ\.[0-9A-Za-z._=-]{19,199}[0-9A-Za-z_=-])/);
        const cleanKey = keyMatch ? keyMatch[0] : '';
        if (!cleanKey) {
            safeToast('⚠️ รูปแบบ API Key ไม่ถูกต้อง (ต้องขึ้นต้นด้วย AIza... หรือ AQ....)');
            inp?.focus();
            return;
        }
        const grp = getEditingOrActivePmGroup();
        const storageKey = getGroupAiStorageKey(grp);
        try {
            localStorage.setItem(storageKey, cleanKey);
            localStorage.removeItem('gemini_api_key');
        } catch (e) {
            safeToast('❌ พื้นที่เก็บข้อมูลเบราว์เซอร์เต็ม ไม่สามารถบันทึกคีย์ได้');
            return;
        }
        notifyPmGroupAiKeyChanged(storageKey, cleanKey);
        const shouldScanNow = pendingRunScanAfterKeySave;
        closePmAiKeyModal();
        updateGroupAiKeyButtonsUI();
        safeToast(`✅ บันทึกคีย์ AI แยกเฉพาะกลุ่ม "${grp}" เรียบร้อยแล้ว`);
        if (shouldScanNow) extractPlacesInCurrentOutageZone(false);
    }

    function clearPmGroupAiKeyFromModal() {
        const grp = getEditingOrActivePmGroup();
        const storageKey = getGroupAiStorageKey(grp);
        try {
            localStorage.removeItem(storageKey);
            localStorage.removeItem('gemini_api_key');
        } catch (e) {}
        const inp = document.getElementById('pmAiKeyInput');
        if (inp) inp.value = '';
        notifyPmGroupAiKeyChanged(storageKey, null);
        updateGroupAiKeyButtonsUI();
        closePmAiKeyModal();
        safeToast(`🗑️ ลบคีย์ AI ของกลุ่ม "${grp}" ออกจากเครื่องนี้แล้ว`);
    }

    function skipAiAndExtractBasicZonePlaces() {
        closePmAiKeyModal();
        extractPlacesInCurrentOutageZone(true);
    }

    function getZoneCentroidPm(oz) {
        if (!oz) return null;
        if (oz.t === 'c' && Array.isArray(oz.c)) return { lat: oz.c[0], lon: oz.c[1] };
        if (oz.t === 'p' && Array.isArray(oz.p) && oz.p.length >= 3) {
            let sLat = 0, sLon = 0;
            oz.p.forEach(pt => { sLat += pt[0]; sLon += pt[1]; });
            return { lat: Number((sLat / oz.p.length).toFixed(6)), lon: Number((sLon / oz.p.length).toFixed(6)) };
        }
        return null;
    }

    function simplifyPolyRdpPm(pts, tolDeg) {
        if (pts.length <= 3) return pts;
        const sqDistSeg = (p, a, b) => {
            let x = a[1], y = a[0], dx = b[1] - x, dy = b[0] - y;
            if (dx !== 0 || dy !== 0) {
                const t = Math.max(0, Math.min(1, ((p[1] - x) * dx + (p[0] - y) * dy) / (dx * dx + dy * dy)));
                x += dx * t; y += dy * t;
            }
            return (p[1] - x) ** 2 + (p[0] - y) ** 2;
        };
        const rdp = (arr, sqTol) => {
            let maxD = 0, idx = 0;
            for (let i = 1; i < arr.length - 1; i++) {
                const d = sqDistSeg(arr[i], arr[0], arr[arr.length - 1]);
                if (d > maxD) { idx = i; maxD = d; }
            }
            if (maxD > sqTol) {
                const left = rdp(arr.slice(0, idx + 1), sqTol);
                const right = rdp(arr.slice(idx), sqTol);
                return left.slice(0, -1).concat(right);
            }
            return [arr[0], arr[arr.length - 1]];
        };
        let tol = tolDeg || 0.00012;
        let out = rdp(pts, tol * tol);
        while (out.length > 26) { tol *= 1.45; out = rdp(pts, tol * tol); }
        return out.map(pt => [Number(pt[0].toFixed(5)), Number(pt[1].toFixed(5))]);
    }

    // สร้างลิงก์แมพเรดาร์ประชาชนให้ตรงกับสาขาเจ้าของแผนงานเสมอ และเข้ารหัสชื่อสาขาป้องกันแอป LINE ตัดลิงก์ภาษาไทยขาด
    function buildPublicOutageMapShareUrl(groupNameOpt = null, planIdOpt = null) {
        const base = new URL('./outage-map.html', window.location.href);
        const grp = normPmGrp(groupNameOpt || getEditingOrActivePmGroup());
        let shareUrl = `${base.origin}${base.pathname}?g=${encodeURIComponent(grp)}`;
        const cleanPid = String(planIdOpt || '').trim();
        if (cleanPid && cleanPid !== '__FORM_DRAFT__') {
            shareUrl += `&p=${encodeURIComponent(cleanPid)}`;
        }
        return shareUrl;
    }

    function openPublicOutageMapPage(groupNameOpt = null) {
        if (!groupNameOpt && !requirePmTargetBranchForAdmin('เปิดหน้าเว็บแมพเรดาร์แจ้งดับไฟประชาชน')) return;
        openExternalUrlSafePm(buildPublicOutageMapShareUrl(groupNameOpt), true);
    }

    function copyPublicOutageMapLink(groupNameOpt = null) {
        if (!groupNameOpt && !requirePmTargetBranchForAdmin('คัดลอกลิงก์แมพเรดาร์ประชาชน')) return;
        const targetGrp = normPmGrp(groupNameOpt || getEditingOrActivePmGroup());
        const url = buildPublicOutageMapShareUrl(targetGrp);
        const msg = `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า (${targetGrp})\nตรวจสอบพิกัดบ้านหรือที่ทำงานของคุณได้ที่:\n${url}`;
        copyPmTextSafe(msg, `📋 คัดลอกลิงก์แมพแจ้งดับไฟ (${targetGrp}) แล้ว ส่งเข้า LINE ได้เลย!`);
    }

    function haversineMetersPm(lat1, lon1, lat2, lon2) {
        const R = 6371000, rad = x => x * Math.PI / 180;
        const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function isPointInPolyPm(lat, lon, pts) {
        if (!Array.isArray(pts) || pts.length < 3) return false;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const yi = pts[i][0], xi = pts[i][1], yj = pts[j][0], xj = pts[j][1];
            const intersect = ((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    function isPointInsidePmZone(lat, lon, oz) {
        if (!oz || isNaN(lat) || isNaN(lon)) return false;
        if (oz.t === 'c' && Array.isArray(oz.c)) return haversineMetersPm(lat, lon, oz.c[0], oz.c[1]) <= oz.r;
        if (oz.t === 'p' && Array.isArray(oz.p)) return isPointInPolyPm(lat, lon, oz.p);
        return false;
    }

    function isLikelyInternalScadaCode(nameStr) {
        const s = String(nameStr || '').trim();
        if (!s || s.length < 2) return true;
        if (/^(?:[A-Z]{2,5}\d{1,3}(?:[-_/\s]*[A-Z0-9.-]+)*|(?:PEA|TR|SW|ABS|RCS|VCS|LB|DS|FUSE|CAP|RECLOSER|FEEDER)(?:[-_\s.#]*[A-Z0-9.-]+)*)$/i.test(s)) return true;
        if (/^[A-Z0-9_./-]+$/i.test(s) && /\d/.test(s) && !/^(?:3BB|7-Eleven)$/i.test(s)) return true;
        return false;
    }

    function parsePlacesTextToList(rawStr) {
        const seen = new Set();
        const out = [];
        const src = Array.isArray(rawStr) ? rawStr.join('\n') : String(rawStr || '');
        const safeStr = src
            .replace(/\b(Co(?:\.|mpany)?)\s*,\s*(Ltd\.?|Limited)(?!\w)/gi, '$1\u0000 $2')
            .replace(/([A-Za-z0-9.)])\s*,\s*(Inc\.?|LLC|Corp\.?|PLC)(?!\w)/gi, '$1\u0000 $2');
        safeStr.split(/\s*[,،\n]+\s*/).forEach(part => {
            const clean = part.replace(/\u0000/g, ',').replace(/\s+/g, ' ').trim();
            const key = clean.toLowerCase();
            if (clean && !seen.has(key)) {
                seen.add(key);
                out.push(clean);
            }
        });
        return out;
    }
    function isAdminAreaSummaryItemPm(s) {
        return /^(?:ต\.|ตำบล|แขวง)\S+\s+(?:อ\.|อำเภอ|เขต)\S+/i.test(String(s || '').trim());
    }

    function buildPlacesChipsHtmlPm() {
        return tempPubPlacesList.length > 0
            ? tempPubPlacesList.map((name, idx) =>
                `<span class="inline-flex items-center gap-1 bg-rose-100 text-rose-950 border border-rose-300 px-2 py-0.5 rounded-full text-[10.5px] font-bold">${safeEscHtml(name)}<button type="button" onclick="removeTempPubPlaceAt(${idx})" class="text-rose-500 hover:text-rose-800 font-extrabold leading-none ml-0.5">&times;</button></span>`
            ).join('')
            : '<span class="text-[10px] text-slate-400 italic">ยังไม่มีรายชื่อสถานที่ — กดปุ่ม "🔍 ดูดชื่อสถานที่ในกรอบ" เพื่อให้ AI กวาดป้ายหอพัก/บริษัทในกรอบได้เลย</span>';
    }

    function renderTempPubPlacesUI(syncTextarea = true) {
        if (syncTextarea) {
            const joined = tempPubPlacesList.join(', ');
            const txtEl = document.getElementById('pmPubOutagePlacesInput');
            if (txtEl && txtEl.value !== joined) txtEl.value = joined;
        }
        const cntBadge = document.getElementById('pmZonePlacesCountBadge');
        if (cntBadge) cntBadge.textContent = String(tempPubPlacesList.length);
        const mapRow = document.getElementById('pmMapZonePlacesRow');
        if (mapRow) {
            mapRow.classList.toggle('hidden', tempPubPlacesList.length === 0);
            mapRow.classList.toggle('flex', tempPubPlacesList.length > 0);
        }
        const chipsHtml = buildPlacesChipsHtmlPm();
        const mapChipBox = document.getElementById('pmMapZonePlacesChipsWrap');
        if (mapChipBox) mapChipBox.innerHTML = chipsHtml;
        const formChipBox = document.getElementById('pmFormZonePlacesChipsWrap');
        if (formChipBox) formChipBox.innerHTML = chipsHtml;
        updatePmZoneConflictAlertUI();
    }

    // ========================================================================
    // 9.1 ระบบเตือนอัตโนมัติเมื่อตีกรอบทับ "สถานที่สำคัญ / แผนงานซ้อนวันเดียวกัน"
    //     + อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน (working / delayed / restored)
    // ========================================================================
    function classifyCriticalFacilityNamePm(rawName) {
        const s = String(rawName ?? '').trim();
        if (!s || s.length < 2) return null;
        if (/โรงพยาบาล|(?:^|[\s(])รพ\.(?:สต\.?)?|อนามัย|สาธารณสุข|ฟอกไต|ไตเทียม|ศูนย์การแพทย์|ศูนย์แพทย์|ผู้ป่วยติดเตียง/i.test(s)) {
            return { tier: 1, categoryLabel: 'สถานพยาบาล/การแพทย์', icon: '🏥' };
        }
        if (/การประปา|โรงสูบน้ำ|สถานีสูบน้ำ|ประปาหมู่บ้าน|ประปาเทศบาล|ระบบประปา/i.test(s)) {
            return { tier: 1, categoryLabel: 'ระบบประปา/สถานีสูบน้ำ', icon: '🚰' };
        }
        if (/สถานีตำรวจ|(?:^|[\s(])สภ\.|ดับเพลิง|บรรเทาสาธารณภัย|เรือนจำ|ศาลจังหวัด|ศาลแขวง|ท่าอากาศยาน|สนามบิน|ชุมสายโทรศัพท์|ศูนย์สื่อสาร/i.test(s)) {
            return { tier: 1, categoryLabel: 'หน่วยงานความมั่นคง/ฉุกเฉิน', icon: '🚨' };
        }
        if (/โรงเรียน|(?:^|[\s(])รร\.|วิทยาลัย|มหาวิทยาลัย|ศูนย์พัฒนาเด็กเล็ก|อนุบาล/i.test(s)) {
            return { tier: 2, categoryLabel: 'สถานศึกษา', icon: '🏫' };
        }
        if (/เทศบาล|องค์การบริหารส่วนตำบล|(?:^|[\s(])อบต\.|ที่ว่าการอำเภอ|ศาลากลาง/i.test(s)) {
            return { tier: 2, categoryLabel: 'หน่วยงานราชการท้องถิ่น', icon: '🏛️' };
        }
        if (/นิคมอุตสาหกรรม|โรงงาน|ห้องเย็น|โรงน้ำแข็ง|ฟาร์มไก่|ฟาร์มหมู/i.test(s)) {
            return { tier: 2, categoryLabel: 'โรงงาน/ห้องเย็น/ผู้ใช้ไฟรายใหญ่', icon: '🏭' };
        }
        return null;
    }

    function distPointToPolyEdgeMetersPm(lat, lon, pts) {
        if (!Array.isArray(pts) || pts.length < 2) return Infinity;
        const mLat = 111320, mLon = 111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180));
        let minD = Infinity;
        for (let i = 0; i < pts.length; i++) {
            const j = (i + 1) % pts.length;
            const ax = (Number(pts[i][1]) - lon) * mLon, ay = (Number(pts[i][0]) - lat) * mLat;
            const bx = (Number(pts[j][1]) - lon) * mLon, by = (Number(pts[j][0]) - lat) * mLat;
            const dx = bx - ax, dy = by - ay, lenSq = dx * dx + dy * dy;
            const t = lenSq > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
            const d = Math.hypot(ax + t * dx, ay + t * dy);
            if (d < minD) minD = d;
        }
        return minD;
    }

    function distPointToPmZoneMeters(lat, lon, oz) {
        if (!oz || isNaN(lat) || isNaN(lon)) return Infinity;
        if (isPointInsidePmZone(lat, lon, oz)) return 0;
        if (oz.t === 'c' && Array.isArray(oz.c)) {
            return Math.max(0, haversineMetersPm(lat, lon, oz.c[0], oz.c[1]) - (Number(oz.r) || 0));
        }
        if (oz.t === 'p' && Array.isArray(oz.p)) {
            return distPointToPolyEdgeMetersPm(lat, lon, oz.p);
        }
        return Infinity;
    }

    function segmentsIntersect2dPm(p1, p2, p3, p4) {
        const ccw = (A, B, C) => (C[0] - A[0]) * (B[1] - A[1]) > (B[0] - A[0]) * (C[1] - A[1]);
        return (ccw(p1, p3, p4) !== ccw(p2, p3, p4)) && (ccw(p1, p2, p3) !== ccw(p1, p2, p4));
    }

    function doPmZonesOverlapOrNear(ozA, ozB, nearBufferMeters = 80) {
        if (!ozA || !ozB) return false;
        if (ozA.t === 'c' && ozB.t === 'c') {
            const d = haversineMetersPm(ozA.c[0], ozA.c[1], ozB.c[0], ozB.c[1]);
            return d <= (Number(ozA.r) || 0) + (Number(ozB.r) || 0) + nearBufferMeters;
        }
        if (ozA.t === 'c' && ozB.t === 'p') {
            return distPointToPmZoneMeters(ozA.c[0], ozA.c[1], ozB) <= (Number(ozA.r) || 0) + nearBufferMeters ||
                ozB.p.some(pt => distPointToPmZoneMeters(pt[0], pt[1], ozA) <= nearBufferMeters);
        }
        if (ozA.t === 'p' && ozB.t === 'c') {
            return doPmZonesOverlapOrNear(ozB, ozA, nearBufferMeters);
        }
        if (ozA.t === 'p' && ozB.t === 'p') {
            if (ozA.p.some(pt => distPointToPmZoneMeters(pt[0], pt[1], ozB) <= nearBufferMeters)) return true;
            if (ozB.p.some(pt => distPointToPmZoneMeters(pt[0], pt[1], ozA) <= nearBufferMeters)) return true;
            for (let i = 0; i < ozA.p.length; i++) {
                const a1 = ozA.p[i], a2 = ozA.p[(i + 1) % ozA.p.length];
                for (let j = 0; j < ozB.p.length; j++) {
                    const b1 = ozB.p[j], b2 = ozB.p[(j + 1) % ozB.p.length];
                    if (segmentsIntersect2dPm(a1, a2, b1, b2)) return true;
                }
            }
        }
        return false;
    }

    function parsePmTimeSlotWindow(slot) {
        const s = String(slot || '').trim();
        const m = s.match(/(\d{1,2})[:.](\d{2})\s*(?:[-–—~]|ถึง|to)\s*(\d{1,2})[:.](\d{2})/i);
        if (!m) return null;
        const h1 = Number(m[1]), m1 = Number(m[2]), h2 = Number(m[3]), m2 = Number(m[4]);
        if (h1 < 0 || h1 > 24 || m1 < 0 || m1 > 59 || h2 < 0 || h2 > 24 || m2 < 0 || m2 > 59) return null;
        const startMin = h1 * 60 + m1, endMin = h2 * 60 + m2;
        if (startMin > 1440 || endMin > 1440 || endMin <= startMin) return null;
        return { startMin, endMin };
    }

    function doPmTimeSlotsOverlap(slotA, slotB) {
        const a = parsePmTimeSlotWindow(slotA);
        const b = parsePmTimeSlotWindow(slotB);
        if (!a || !b) return true;
        return a.startMin < b.endMin && b.startMin < a.endMin;
    }

    function getCurrentDraftOutageZoneSyncPm() {
        if (!tempPubEnabled) return null;
        if (tempZoneType === 'p') {
            if (tempPolyPts.length < 3) return null;
            return normalizePmOutageZone({ t: 'p', p: tempPolyPts });
        }
        let center = tempCircleCenter;
        if (!center) {
            const rawCoord = String(document.getElementById('pmCoordInput')?.value || '').trim();
            const direct = rawCoord.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
            if (direct) {
                const la = parseFloat(direct[1]), lo = parseFloat(direct[2]);
                if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
                    center = [Number(la.toFixed(5)), Number(lo.toFixed(5))];
                }
            }
        }
        if (!center) return null;
        return normalizePmOutageZone({ t: 'c', c: center, r: tempCircleRadius });
    }

    function analyzeCurrentDraftZoneConflictsPm() {
        const oz = getCurrentDraftOutageZoneSyncPm();
        const targetGrp = getEditingOrActivePmGroup();
        const draftDate = normalizePmDateIso(document.getElementById('pmDateInput')?.value || '');
        const draftSlot = (document.getElementById('pmTimeSlotInput')?.value || '').trim();
        if (!oz) {
            return { hasZone: false, criticalPlaces: [], overlappingPlans: [], targetGrp, draftDate };
        }

        const criticalMap = new Map();
        const addCriticalCandidate = (rawName, sourceTag) => {
            const clean = String(rawName || '').trim();
            if (!clean) return;
            const cls = classifyCriticalFacilityNamePm(clean);
            if (!cls) return;
            const key = clean.toLowerCase();
            if (!criticalMap.has(key)) {
                criticalMap.set(key, { name: clean, ...cls, source: sourceTag });
            }
        };

        try {
            const branchPins = getVisibleBranchScadaPinsPm(targetGrp);
            branchPins.forEach(p => {
                if (!p || p.scadaNode) return;
                const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                if (isNaN(la) || isNaN(lo)) return;
                const pName = String(p.name || '').trim();
                if (!pName || isLikelyInternalScadaCode(pName)) return;
                if (distPointToPmZoneMeters(la, lo, oz) <= 60) {
                    addCriticalCandidate(pName, 'หมุดสาขา');
                }
            });
        } catch (e) {}

        tempPubPlacesList.forEach(name => addCriticalCandidate(name, 'รายชื่อในกรอบ'));
        const criticalPlaces = Array.from(criticalMap.values()).sort((a, b) => a.tier - b.tier);

        const overlappingPlans = [];
        if (draftDate) {
            pmPlans.forEach(p => {
                if (!p || p.pmDeleted || p.status === 'done' || p.id === editingPlanId) return;
                if (normPmGrp(p.ownerGroup || 'กฟส.บึง') !== targetGrp) return;
                if (normalizePmDateIso(p.date) !== draftDate) return;
                const otherOz = normalizePmOutageZone(p.oz) ||
                    ((!isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)))
                        ? { t: 'c', c: [Number(p.lat), Number(p.lon)], r: 60 }
                        : null);
                if (!otherOz) return;
                if (doPmZonesOverlapOrNear(oz, otherOz, 80)) {
                    overlappingPlans.push({
                        id: p.id,
                        title: p.title || 'แผนงานไม่มีชื่อ',
                        timeSlot: p.timeSlot || '-',
                        timeOverlap: doPmTimeSlotsOverlap(draftSlot, p.timeSlot),
                        hasPublicZone: Boolean(p.pub && p.oz)
                    });
                }
            });
        }

        return { hasZone: true, criticalPlaces, overlappingPlans, targetGrp, draftDate };
    }

    window.__peaPmGetCurrentDraftOutageZone = getCurrentDraftOutageZoneSyncPm;

    function updatePmZoneConflictAlertUI() {
        const pmFormModalEl = document.getElementById('pmPlanFormModal');
        if (pmFormModalEl && !pmFormModalEl.classList.contains('hidden')) {
            window.evaluatePmDraftSafetyImpact?.(false);
        }
        const boxEl = document.getElementById('pmZoneConflictAlertBox');
        const mapBannerEl = document.getElementById('pmMapZoneConflictBanner');
        if (!boxEl && !mapBannerEl) return;

        if (!tempPubEnabled) {
            boxEl?.classList.add('hidden');
            mapBannerEl?.classList.add('hidden');
            return;
        }

        const res = analyzeCurrentDraftZoneConflictsPm();
        if (!res.hasZone) {
            boxEl?.classList.add('hidden');
            mapBannerEl?.classList.add('hidden');
            return;
        }

        const { criticalPlaces, overlappingPlans } = res;
        if (criticalPlaces.length === 0 && overlappingPlans.length === 0) {
            if (boxEl) {
                boxEl.className = 'rounded-xl px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800';
                boxEl.innerHTML = '✅ ตรวจสอบโซนอัตโนมัติ: ไม่พบแผนงานอื่นทับซ้อนในวันเดียวกัน และยังไม่พบสถานที่สำคัญวิกฤตในกรอบ';
                boxEl.classList.remove('hidden');
            }
            mapBannerEl?.classList.add('hidden');
            return;
        }

        const sectionsHtml = [];
        const bannerParts = [];

        if (overlappingPlans.length > 0) {
            const hasConcurrent = overlappingPlans.some(op => op.timeOverlap);
            bannerParts.push(`${hasConcurrent ? '🔴 แผนซ้อนเวลาชนกัน' : '🟠 แผนซ้ำพื้นที่วันเดียวกัน'} ${overlappingPlans.length} งาน`);
            sectionsHtml.push(`
                <div class="p-2.5 rounded-xl ${hasConcurrent ? 'bg-rose-100/90 border border-rose-400 text-rose-950' : 'bg-amber-100/90 border border-amber-400 text-amber-950'} space-y-1">
                    <div class="font-extrabold text-[11.5px]">${hasConcurrent ? `🔴 เตือนแผนงานซ้อนทับพื้นที่และเวลาชนกันในวันเดียวกัน (${overlappingPlans.length} งาน)` : `🟠 เตือนมีแผนงานอื่นลงพื้นที่เดียวกันซ้ำในวันเดียวกัน (${overlappingPlans.length} งาน)`}</div>
                    <div class="space-y-1">
                        ${overlappingPlans.map(op => `<div class="flex items-center justify-between gap-2 bg-white/90 rounded-lg px-2 py-1 text-[11px] border border-black/10"><div class="min-w-0 truncate"><b>${safeEscHtml(op.title)}</b> <span class="text-slate-600">(${safeEscHtml(op.timeSlot)} ${op.timeOverlap ? '• เวลาชนกัน!' : '• คนละช่วงเวลา'})</span></div><button type="button" onclick="focusConflictPmPlanFromAlert('${escPmJsAttr(op.id)}')" class="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-0.5 rounded font-extrabold text-[10px]">👁️ ดูจุดชน</button></div>`).join('')}
                    </div>
                    <div class="text-[10.5px] opacity-90">💡 แนะนำประสานชุดปฏิบัติงานเพื่อรวมรอบดับไฟครั้งเดียว ลดผลกระทบชาวบ้านถูกดับไฟซ้ำซ้อน</div>
                </div>
            `);
        }

        if (criticalPlaces.length > 0) {
            const hasTier1 = criticalPlaces.some(cp => cp.tier === 1);
            bannerParts.push(`${hasTier1 ? '🏥 ทับสถานที่สำคัญวิกฤต' : '🏫 ทับสถานที่สำคัญ'} ${criticalPlaces.length} แห่ง`);
            sectionsHtml.push(`
                <div class="p-2.5 rounded-xl ${hasTier1 ? 'bg-rose-50 border-2 border-rose-400 text-rose-950' : 'bg-amber-50 border-2 border-amber-400 text-amber-950'} space-y-1.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="font-extrabold text-[11.5px]">${hasTier1 ? `🚨 พบสถานที่สำคัญวิกฤตในแนวเขตไฟดับ (${criticalPlaces.length} แห่ง)` : `⚠️ พบสถานที่สำคัญ/ผู้ใช้ไฟรายใหญ่ในแนวเขตไฟดับ (${criticalPlaces.length} แห่ง)`}</span>
                        <button type="button" onclick="appendCriticalPlacesNoteToPmForm()" class="bg-slate-900 hover:bg-slate-800 text-amber-300 px-2 py-0.5 rounded-lg text-[10px] font-extrabold shadow-sm">📝 บันทึกเตือนลงโน้ตช่าง</button>
                    </div>
                    <div class="flex flex-wrap gap-1">
                        ${criticalPlaces.map(cp => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${cp.tier === 1 ? 'bg-rose-600 text-white' : 'bg-amber-200 text-amber-950 border border-amber-400'}">${cp.icon} ${safeEscHtml(cp.name)} <span class="opacity-85 font-semibold">(${safeEscHtml(cp.categoryLabel)})</span></span>`).join('')}
                    </div>
                    <div class="text-[10.5px] opacity-90">💡 กรุณาทำหนังสือแจ้งล่วงหน้า / ประสานเตรียมเครื่องกำเนิดไฟฟ้าสำรองก่อนปฏิบัติงานดับไฟ</div>
                </div>
            `);
        }

        if (boxEl) {
            boxEl.className = 'space-y-1.5';
            boxEl.innerHTML = sectionsHtml.join('');
            boxEl.classList.remove('hidden');
        }
        if (mapBannerEl) {
            mapBannerEl.className = 'rounded-lg px-2.5 py-1.5 bg-rose-950/95 border border-amber-400 text-amber-200 text-[10.5px] font-extrabold flex items-center justify-between gap-2';
            mapBannerEl.innerHTML = `<span class="truncate">⚠️ เตือนอัตโนมัติ: ${safeEscHtml(bannerParts.join(' • '))}</span>` +
                (criticalPlaces.length > 0 ? `<button type="button" onclick="appendCriticalPlacesNoteToPmForm()" class="shrink-0 bg-amber-400 hover:bg-amber-300 text-slate-950 px-2 py-0.5 rounded text-[10px] font-extrabold">📝 จดลงโน้ตช่าง</button>` : '');
            mapBannerEl.classList.remove('hidden');
        }
    }

    function appendCriticalPlacesNoteToPmForm() {
        const res = analyzeCurrentDraftZoneConflictsPm();
        if (!res.criticalPlaces.length) {
            safeToast('ℹ️ ยังไม่พบรายชื่อสถานที่สำคัญในกรอบนี้');
            return;
        }
        const noteEl = document.getElementById('pmNoteInput');
        if (!noteEl) return;
        const namesSummary = res.criticalPlaces.map(cp => `${cp.icon}${cp.name}`).join(', ');
        const lineToAppend = `⚠️ ประสานแจ้งล่วงหน้าสถานที่สำคัญในเขตไฟดับ: ${namesSummary}`;
        const cur = String(noteEl.value || '').trim();
        if (cur.includes(namesSummary)) {
            safeToast('ℹ️ บันทึกรายชื่อสถานที่สำคัญไว้ในโน้ตช่างแล้ว');
            return;
        }
        noteEl.value = cur ? `${cur}\n${lineToAppend}` : lineToAppend;
        autoResizePmNoteInput(noteEl);
        safeToast('📝 เพิ่มคำเตือนประสานงานสถานที่สำคัญลงในช่องโน้ตช่างแล้ว!');
    }

    function focusConflictPmPlanFromAlert(conflictPlanId) {
        const target = pmPlans.find(p => p.id === conflictPlanId && !p.pmDeleted);
        if (!target) return;
        if (formMiniMap && typeof L !== 'undefined') {
            const oz = normalizePmOutageZone(target.oz);
            const cen = oz ? getZoneCentroidPm(oz) : ((!isNaN(parseFloat(target.lat)) && !isNaN(parseFloat(target.lon))) ? { lat: Number(target.lat), lon: Number(target.lon) } : null);
            if (cen) {
                formMiniMap.setView([cen.lat, cen.lon], Math.max(formMiniMap.getZoom(), 16));
                safeToast(`👁️ เลื่อนแมพไปยังจุดแผนที่ชน: "${target.title}" (${target.timeSlot || '-'})`);
                return;
            }
        }
        safeToast(`📌 แผนที่ชน: "${target.title}" เวลา ${target.timeSlot || '-'}`);
    }

    function applyLiveRadarButtonsVisual(prefix, selectedState) {
        const states = [
            { key: '', id: 'normal', activeCls: 'bg-slate-800 text-white border-slate-900 shadow-sm' },
            { key: 'working', id: 'working', activeCls: 'bg-rose-600 text-white border-rose-700 shadow-sm' },
            { key: 'delayed', id: 'delayed', activeCls: 'bg-amber-500 text-slate-950 border-amber-600 shadow-sm' },
            { key: 'restored', id: 'restored', activeCls: 'bg-emerald-600 text-white border-emerald-700 shadow-sm' }
        ];
        states.forEach(s => {
            const b = document.getElementById(`${prefix}-${s.id}`);
            if (!b) return;
            const isSel = selectedState === s.key;
            b.setAttribute('aria-pressed', isSel ? 'true' : 'false');
            b.className = isSel
                ? `py-1.5 px-2 rounded-lg border-2 text-[10.5px] font-extrabold transition ${s.activeCls}`
                : 'py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[10.5px] font-bold transition';
        });
    }

    function onFormLiveRadarStateChange(nextState) {
        const clean = (nextState === 'working' || nextState === 'delayed' || nextState === 'restored') ? nextState : '';
        tempPubLiveState = clean;
        applyLiveRadarButtonsVisual('pmFormLiveBtn', clean);
        document.getElementById('pmFormLiveExtraWrap')?.classList.toggle('hidden', !clean);
        document.getElementById('pmFormLiveEtaRow')?.classList.toggle('hidden', clean !== 'delayed');
        if (clean === 'restored') {
            const rtInp = document.getElementById('pmRestoredTimeInput');
            if (rtInp && !String(rtInp.value || '').trim()) {
                rtInp.value = normalizePmEtaTimeText(getBangkokNowParts(Date.now()).hhmm);
            }
        }
    }

    function applyQuickLiveEtaPreset(mode, targetInputId = 'pmQuickLiveEtaInput', timeSlotRef = '') {
        const inp = document.getElementById(targetInputId);
        if (!inp) return;
        if (mode === '17.00' || mode === '18.00') {
            inp.value = mode;
            return;
        }
        const addMin = mode === '+30' ? 30 : 60;
        const win = parsePmTimeSlotWindow(timeSlotRef);
        const nowParts = getBangkokNowParts(Date.now());
        const nowMin = nowParts.hours * 60 + nowParts.minutes;
        const baseMin = Math.max(nowMin, win ? win.endMin : nowMin);
        const nextMin = Math.min(23 * 60 + 59, Math.ceil((baseMin + addMin) / 5) * 5);
        const hh = String(Math.floor(nextMin / 60)).padStart(2, '0');
        const mm = String(nextMin % 60).padStart(2, '0');
        inp.value = `${hh}.${mm}`;
    }

    function selectQuickLiveRadarState(nextState) {
        const clean = (nextState === 'working' || nextState === 'delayed' || nextState === 'restored') ? nextState : '';
        quickLiveModalSelectedState = clean;
        applyLiveRadarButtonsVisual('pmQuickLiveBtn', clean);
        document.getElementById('pmQuickLiveExtraWrap')?.classList.toggle('hidden', !clean);
        document.getElementById('pmQuickLiveEtaRow')?.classList.toggle('hidden', clean !== 'delayed');
        const restoredHint = document.getElementById('pmQuickLiveRestoredHint');
        if (restoredHint) restoredHint.classList.toggle('hidden', clean !== 'restored');
    }

    function openPmLiveRadarStatusModal(planId) {
        if (!canManagePmSchedule() && !canCompletePmTask()) {
            safeToast('🔒 กรุณาเข้าสู่ระบบเพื่ออัปเดตสถานะหน้างานสด');
            return;
        }
        ensurePmOutageZoneUiInjected();
        loadPmPlansFromStorage();
        const target = pmPlans.find(p => p.id === planId && !p.pmDeleted);
        if (!target || !target.pub || !target.oz) {
            safeToast('⚠️ แผนงานนี้ยังไม่ได้เปิดโซนเรดาร์ประชาชน');
            return;
        }
        quickLiveModalPlanId = target.id;
        const modal = document.getElementById('pmLiveRadarStatusModal');
        if (!modal) return;
        const titleEl = document.getElementById('pmQuickLivePlanTitle');
        const subEl = document.getElementById('pmQuickLivePlanSub');
        const etaInp = document.getElementById('pmQuickLiveEtaInput');
        const noteInp = document.getElementById('pmQuickLiveNoteInput');
        const planDaysDiff = calcDaysUntil(target.date);
        if (titleEl) titleEl.textContent = target.title || 'แผนดับไฟปฏิบัติงาน';
        if (subEl) {
            subEl.textContent = planDaysDiff === 0
                ? `📅 วันนี้ (${formatThaiDateFull(target.date)}) • เวลาตามแผน ${target.timeSlot || '-'}`
                : `📅 ${formatThaiDateFull(target.date)} • เวลาตามแผน ${target.timeSlot || '-'} (แสดงสดในวันปฏิบัติงานจริง)`;
        }
        if (etaInp) etaInp.value = target.pubLiveEta || '';
        if (noteInp) noteInp.value = target.pubLiveNote || '';
        selectQuickLiveRadarState(target.pubLiveState || '');
        if (planDaysDiff > 0) {
            safeToast('ℹ️ หมายเหตุ: สถานะหน้างานสดจะแสดงบนเรดาร์ประชาชนเฉพาะในวันปฏิบัติงานจริงเท่านั้น');
        }
        modal.classList.remove('hidden');
    }

    function closePmLiveRadarStatusModal() {
        quickLiveModalPlanId = '';
        document.getElementById('pmLiveRadarStatusModal')?.classList.add('hidden');
    }

    async function saveQuickPmLiveRadarStatus() {
        if (!quickLiveModalPlanId) return;
        if (!canManagePmSchedule() && !canCompletePmTask()) return;
        loadPmPlansFromStorage();
        const idx = pmPlans.findIndex(p => p.id === quickLiveModalPlanId && !p.pmDeleted);
        if (idx === -1) { closePmLiveRadarStatusModal(); return; }
        const plan = pmPlans[idx];
        const st = quickLiveModalSelectedState;
        const rawEta = (document.getElementById('pmQuickLiveEtaInput')?.value || '').trim();
        const normEta = st === 'delayed' ? normalizePmEtaTimeText(rawEta) : '';
        if (st === 'delayed' && rawEta && !normEta) {
            safeToast('⚠️ กรุณาระบุเวลาคาดว่าจะจ่ายไฟในรูปแบบ HH.MM เช่น 17.30');
            document.getElementById('pmQuickLiveEtaInput')?.focus();
            return;
        }
        const noteTxt = st ? sanitizePmLiveFieldPart(document.getElementById('pmQuickLiveNoteInput')?.value || '', 65) : '';
        const nowHhMm = getBangkokNowParts(Date.now()).hhmm;
        const ownerGrp = normPmGrp(plan.ownerGroup || getActivePmGroup());

        const btn = document.getElementById('pmQuickLiveSaveBtn');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ กำลังอัปเดตขึ้นเรดาร์...'; }
        try {
            plan.pubLiveState = st;
            plan.pubLiveEta = normEta;
            plan.pubLiveAt = st ? nowHhMm : '';
            plan.pubLiveNote = noteTxt;
            if (st === 'restored' && !normalizePmEtaTimeText(plan.restoredTime)) {
                plan.restoredTime = normalizePmEtaTimeText(nowHhMm);
            }
            plan.ownerGroup = ownerGrp;
            plan.updatedBy = (rawGet('elec_app_current_user') || 'admin').trim();
            plan.updatedAt = nextPmUpdatedIso(plan.updatedAt);
            await savePmPlansAndSync(true, [ownerGrp]);
            closePmLiveRadarStatusModal();
            const labelMap = {
                '': '📅 รีเซ็ตกลับเป็นสถานะตามกำหนดการปกติแล้ว',
                working: '🔧 อัปเดตเรดาร์ประชาชน: เจ้าหน้าที่กำลังปฏิบัติงานหน้างาน!',
                delayed: `⏳ อัปเดตเรดาร์ประชาชน: ขยายเวลาดับไฟ${normEta ? ` (คาดจ่ายไฟ ${normEta} น.)` : ''} เรียบร้อย!`,
                restored: `⚡ อัปเดตเรดาร์ประชาชน: จ่ายไฟคืนเรียบร้อยแล้ว (${nowHhMm} น.)!`
            };
            safeToast(labelMap[st] || '✅ อัปเดตสถานะเรดาร์ประชาชนเรียบร้อย!');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '📡 อัปเดตขึ้นเรดาร์ประชาชนทันที'; }
        }
    }

    function onPubPlacesTextareaInput(val) {
        tempPubPlacesList = parsePlacesTextToList(val);
        renderTempPubPlacesUI(false);
    }

    function addManualTempPubPlace(rawTextOpt) {
        const inp = document.getElementById('pmMapQuickPlaceAddInput');
        const raw = typeof rawTextOpt === 'string' ? rawTextOpt : (inp?.value || '');
        const additions = parsePlacesTextToList(raw);
        if (!additions.length) return;
        tempPubPlacesList = parsePlacesTextToList([...tempPubPlacesList, ...additions]);
        if (inp && typeof rawTextOpt !== 'string') inp.value = '';
        renderTempPubPlacesUI(true);
        if (isMiniMapFullscreen) setTimeout(() => formMiniMap?.invalidateSize(), 60);
    }

    function removeTempPubPlaceAt(idx) {
        tempPubPlacesList.splice(idx, 1);
        renderTempPubPlacesUI(true);
        if (isMiniMapFullscreen) setTimeout(() => formMiniMap?.invalidateSize(), 60);
    }

    function clearAllTempPubPlaces() {
        tempPubPlacesList = [];
        renderTempPubPlacesUI(true);
        if (isMiniMapFullscreen) setTimeout(() => formMiniMap?.invalidateSize(), 60);
    }

    function startPmZonePlaceVoiceInput() {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { safeToast('⚠️ เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง'); return; }
        const rec = new SR();
        rec.lang = 'th-TH';
        rec.onstart = () => safeToast('🎙️ กำลังฟัง... อ่านชื่อหอพัก/ร้านค้า/ซอยที่เห็นบนแผนที่ได้เลยครับ');
        rec.onresult = e => {
            const tr = (e.results?.[0]?.[0]?.transcript || '').trim();
            if (tr) {
                addManualTempPubPlace(tr);
                safeToast(`✅ เพิ่ม "${tr}" เข้าพื้นที่ไฟดับแล้ว`);
            }
        };
        rec.onerror = () => safeToast('❌ รับเสียงไม่สำเร็จ กรุณาลองใหม่');
        rec.start();
    }

    async function getActiveDraftZoneForExtraction() {
        if (tempZoneType === 'p') {
            if (tempPolyPts.length < 3) return null;
            return normalizePmOutageZone({ t: 'p', p: tempPolyPts });
        }
        let center = tempCircleCenter;
        if (!center) {
            const parsed = await parsePmCoordOrShortLink(document.getElementById('pmCoordInput')?.value || '');
            if (parsed) center = [Number(parsed.lat.toFixed(5)), Number(parsed.lon.toFixed(5))];
        }
        if (!center) return null;
        return normalizePmOutageZone({ t: 'c', c: center, r: tempCircleRadius });
    }

    function getZoneSafeSamplePointPm(oz) {
        const cen = getZoneCentroidPm(oz);
        if (!cen) return null;
        if (oz.t === 'p' && Array.isArray(oz.p) && oz.p.length >= 3 && !isPointInPolyPm(cen.lat, cen.lon, oz.p)) {
            return { lat: oz.p[0][0], lon: oz.p[0][1] };
        }
        return cen;
    }

    // ========================================================================
    // 9.2 เอนจินดึงเฉพาะแผ่นแผนที่ที่ตัดผ่านโซนไฟดับ (รองรับแนวสายส่งทแยงมุม ซูมชัด z=18-19)
    // ========================================================================
    function lonToTileFloatXPm(lon, z) {
        return ((lon + 180) / 360) * Math.pow(2, z);
    }

    function latToTileFloatYPm(lat, z) {
        const rad = (lat * Math.PI) / 180;
        const sin = Math.max(-0.9999, Math.min(0.9999, Math.sin(rad)));
        return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * Math.pow(2, z);
    }

    function tileXToLonPm(x, z) {
        return (x / Math.pow(2, z)) * 360 - 180;
    }

    function tileYToLatPm(y, z) {
        const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
        return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    }

    function segIntersectsBoxPm(y1, x1, y2, x2, minY, maxY, minX, maxX) {
        let t0 = 0, t1 = 1;
        const dy = y2 - y1, dx = x2 - x1;
        const checks = [[-dx, x1 - minX], [dx, maxX - x1], [-dy, y1 - minY], [dy, maxY - y1]];
        for (const [p, q] of checks) {
            if (Math.abs(p) < 1e-12) { if (q < 0) return false; }
            else {
                const r = q / p;
                if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
                else { if (r < t0) return false; if (r < t1) t1 = r; }
            }
        }
        return t0 <= t1;
    }

    function doesTileIntersectZonePm(tx, ty, z, oz) {
        const pad = 0.28;
        const minLon = tileXToLonPm(tx - pad, z);
        const maxLon = tileXToLonPm(tx + 1 + pad, z);
        const maxLat = tileYToLatPm(ty - pad, z);
        const minLat = tileYToLatPm(ty + 1 + pad, z);

        if (oz.t === 'c') {
            const cLat = Math.max(minLat, Math.min(maxLat, oz.c[0]));
            const cLon = Math.max(minLon, Math.min(maxLon, oz.c[1]));
            return haversineMetersPm(oz.c[0], oz.c[1], cLat, cLon) <= oz.r;
        }
        const pts = oz.p;
        for (let i = 0; i < pts.length; i++) {
            const [la, lo] = pts[i];
            if (la >= minLat && la <= maxLat && lo >= minLon && lo <= maxLon) return true;
        }
        const midLat = (minLat + maxLat) * 0.5, midLon = (minLon + maxLon) * 0.5;
        if (isPointInPolyPm(midLat, midLon, pts) || isPointInPolyPm(minLat, minLon, pts) ||
            isPointInPolyPm(minLat, maxLon, pts) || isPointInPolyPm(maxLat, minLon, pts) ||
            isPointInPolyPm(maxLat, maxLon, pts)) {
            return true;
        }
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            if (segIntersectsBoxPm(pts[j][0], pts[j][1], pts[i][0], pts[i][1], minLat, maxLat, minLon, maxLon)) return true;
        }
        return false;
    }

    async function fetchGoogleLabelTileImagePm(tx, ty, z) {
        const sub = Math.abs(tx + ty) % 4;
        const baseTileUrl = `https://mt${sub}.google.com/vt/lyrs=m&hl=th&x=${tx}&y=${ty}&z=${z}&scale=2`;
        const directUrl = `${baseTileUrl}&_ai=1`;
        const candidates = [];
        if (Date.now() >= directGoogleTileBlockedUntilMs) candidates.push({ url: directUrl, isDirect: true });
        candidates.push(
            { url: `https://wsrv.nl/?url=${encodeURIComponent(baseTileUrl)}&output=png`, isDirect: false },
            { url: `https://corsproxy.io/?url=${encodeURIComponent(baseTileUrl)}`, isDirect: false },
            { url: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(baseTileUrl)}`, isDirect: false }
        );

        for (const cand of candidates) {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = ctrl ? setTimeout(() => ctrl.abort(), 7500) : null;
            try {
                const res = await _origFetchForPm(cand.url, {
                    mode: 'cors',
                    credentials: 'omit',
                    signal: ctrl ? ctrl.signal : undefined
                });
                if (res.ok) {
                    const blob = await res.blob();
                    if (blob && blob.size > 80 && (!blob.type || blob.type.startsWith('image/') || blob.type.includes('octet-stream'))) {
                        return await new Promise((resolve, reject) => {
                            const objUrl = URL.createObjectURL(blob);
                            const img = new Image();
                            img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
                            img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('tile decode err')); };
                            img.src = objUrl;
                        });
                    }
                }
            } catch (e) {
                if (cand.isDirect && e?.name !== 'AbortError') directGoogleTileBlockedUntilMs = Date.now() + 5 * 60 * 1000;
            } finally {
                if (timer) clearTimeout(timer);
            }
        }
        return null;
    }

    async function captureOutageZoneMapBase64(oz) {
        let minLat, maxLat, minLon, maxLon;
        if (oz.t === 'c') {
            const [cLat, cLon] = oz.c;
            const dLat = oz.r / 111320;
            const dLon = oz.r / (111320 * Math.max(0.2, Math.cos((cLat * Math.PI) / 180)));
            minLat = cLat - dLat; maxLat = cLat + dLat;
            minLon = cLon - dLon; maxLon = cLon + dLon;
        } else {
            const lats = oz.p.map(pt => pt[0]);
            const lons = oz.p.map(pt => pt[1]);
            minLat = Math.min(...lats); maxLat = Math.max(...lats);
            minLon = Math.min(...lons); maxLon = Math.max(...lons);
        }

        const padLatDeg = 38 / 111320;
        const padLonDeg = 38 / (111320 * Math.max(0.2, Math.cos(((minLat + maxLat) * 0.5 * Math.PI) / 180)));
        const qMinLat = minLat - padLatDeg, qMaxLat = maxLat + padLatDeg;
        const qMinLon = minLon - padLonDeg, qMaxLon = maxLon + padLonDeg;

        const spanMeters = Math.max(
            haversineMetersPm(minLat, minLon, maxLat, minLon),
            haversineMetersPm(minLat, minLon, minLat, maxLon)
        );
        const startZoom = spanMeters < 180 ? 19 : 18;

        let chosenZ = 13, minTx = 0, maxTx = 0, minTy = 0, maxTy = 0, activeTiles = [];
        for (let z = startZoom; z >= 13; z--) {
            const tx1 = Math.floor(lonToTileFloatXPm(qMinLon, z));
            const tx2 = Math.floor(lonToTileFloatXPm(qMaxLon, z));
            const ty1 = Math.floor(latToTileFloatYPm(qMaxLat, z));
            const ty2 = Math.floor(latToTileFloatYPm(qMinLat, z));
            const cols = tx2 - tx1 + 1, rows = ty2 - ty1 + 1;
            if (Math.max(cols, rows) <= 10) {
                const hitTiles = [];
                for (let ty = ty1; ty <= ty2; ty++) {
                    for (let tx = tx1; tx <= tx2; tx++) {
                        if (doesTileIntersectZonePm(tx, ty, z, oz)) hitTiles.push([tx, ty]);
                    }
                }
                const maxAllowed = z === 19 ? 12 : 24;
                if (hitTiles.length > 0 && hitTiles.length <= maxAllowed) {
                    chosenZ = z; minTx = tx1; maxTx = tx2; minTy = ty1; maxTy = ty2;
                    activeTiles = hitTiles;
                    break;
                }
            }
            if (z === 13) {
                chosenZ = 13;
                minTx = tx1; maxTx = Math.min(tx2, tx1 + 4);
                minTy = ty1; maxTy = Math.min(ty2, ty1 + 4);
                activeTiles = [];
                for (let ty = minTy; ty <= maxTy; ty++) {
                    for (let tx = minTx; tx <= maxTx; tx++) activeTiles.push([tx, ty]);
                }
            }
        }

        const cols = maxTx - minTx + 1, rows = maxTy - minTy + 1;
        const maxSideSpan = Math.max(cols, rows);
        const tileRenderPx = maxSideSpan <= 5 ? 512 : Math.max(256, Math.min(384, Math.floor(3400 / maxSideSpan)));
        const stitchCanvas = document.createElement('canvas');
        stitchCanvas.width = cols * tileRenderPx;
        stitchCanvas.height = rows * tileRenderPx;
        const sCtx = stitchCanvas.getContext('2d');
        sCtx.fillStyle = '#f1f5f9';
        sCtx.fillRect(0, 0, stitchCanvas.width, stitchCanvas.height);

        let loadedCount = 0;
        const drawTileAt = async (tx, ty) => {
            let img = await fetchGoogleLabelTileImagePm(tx, ty, chosenZ);
            if (!img) {
                await new Promise(r => setTimeout(r, 350));
                img = await fetchGoogleLabelTileImagePm(tx, ty, chosenZ);
            }
            if (img) {
                sCtx.drawImage(img, (tx - minTx) * tileRenderPx, (ty - minTy) * tileRenderPx, tileRenderPx, tileRenderPx);
                loadedCount++;
                return true;
            }
            return false;
        };

        if (activeTiles.length > 0) {
            await drawTileAt(activeTiles[0][0], activeTiles[0][1]);
        }
        let cursor = 1;
        const workerCount = Math.min(4, Math.max(0, activeTiles.length - 1));
        await Promise.all(Array.from({ length: workerCount }, async () => {
            while (cursor < activeTiles.length) {
                const idx = cursor++;
                await drawTileAt(activeTiles[idx][0], activeTiles[idx][1]);
            }
        }));

        if (loadedCount === 0 || loadedCount < Math.ceil(activeTiles.length * 0.5)) {
            stitchCanvas.width = 0; stitchCanvas.height = 0;
            throw new Error('ดึงแผ่นภาพป้ายชื่อแผนที่ได้ไม่ครบ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
        }

        const toStitchXY = (lat, lon) => [
            (lonToTileFloatXPm(lon, chosenZ) - minTx) * tileRenderPx,
            (latToTileFloatYPm(lat, chosenZ) - minTy) * tileRenderPx
        ];

        let polyCanvasPts = [];
        let circleCanvasGeom = null;
        let bMinX = Infinity, bMinY = Infinity, bMaxX = -Infinity, bMaxY = -Infinity;

        if (oz.t === 'c') {
            const [cLat, cLon] = oz.c;
            const [cx, cy] = toStitchXY(cLat, cLon);
            const dLon = oz.r / (111320 * Math.max(0.2, Math.cos((cLat * Math.PI) / 180)));
            const [edgeX] = toStitchXY(cLat, cLon + dLon);
            const rPx = Math.max(20, Math.abs(edgeX - cx));
            circleCanvasGeom = { cx, cy, rPx };
            bMinX = cx - rPx; bMaxX = cx + rPx;
            bMinY = cy - rPx; bMaxY = cy + rPx;
        } else {
            polyCanvasPts = oz.p.map(pt => {
                const [px, py] = toStitchXY(pt[0], pt[1]);
                if (px < bMinX) bMinX = px;
                if (px > bMaxX) bMaxX = px;
                if (py < bMinY) bMinY = py;
                if (py > bMaxY) bMaxY = py;
                return [px, py];
            });
        }

        const padPx = 64;
        const cropX = Math.max(0, Math.floor(bMinX - padPx));
        const cropY = Math.max(0, Math.floor(bMinY - padPx));
        const cropW = Math.max(64, Math.min(stitchCanvas.width - cropX, Math.ceil(bMaxX - bMinX + padPx * 2)));
        const cropH = Math.max(64, Math.min(stitchCanvas.height - cropY, Math.ceil(bMaxY - bMinY + padPx * 2)));

        const maxOutDim = 2400;
        const outScale = Math.min(1, maxOutDim / Math.max(cropW, cropH));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = Math.max(64, Math.round(cropW * outScale));
        outCanvas.height = Math.max(64, Math.round(cropH * outScale));
        const oCtx = outCanvas.getContext('2d');

        oCtx.drawImage(stitchCanvas, cropX, cropY, cropW, cropH, 0, 0, outCanvas.width, outCanvas.height);
        oCtx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const buildZonePathOnOut = () => {
            oCtx.beginPath();
            if (circleCanvasGeom) {
                oCtx.arc(
                    (circleCanvasGeom.cx - cropX) * outScale,
                    (circleCanvasGeom.cy - cropY) * outScale,
                    circleCanvasGeom.rPx * outScale,
                    0,
                    Math.PI * 2
                );
            } else {
                polyCanvasPts.forEach((pt, idx) => {
                    const ox = (pt[0] - cropX) * outScale;
                    const oy = (pt[1] - cropY) * outScale;
                    if (idx === 0) oCtx.moveTo(ox, oy);
                    else oCtx.lineTo(ox, oy);
                });
                oCtx.closePath();
            }
        };

        oCtx.save();
        buildZonePathOnOut();
        oCtx.clip();
        oCtx.drawImage(stitchCanvas, cropX, cropY, cropW, cropH, 0, 0, outCanvas.width, outCanvas.height);
        oCtx.restore();

        buildZonePathOnOut();
        oCtx.strokeStyle = '#e11d48';
        oCtx.lineWidth = 3.5;
        oCtx.stroke();

        const dataUrl = outCanvas.toDataURL('image/jpeg', 0.86);
        stitchCanvas.width = 0; stitchCanvas.height = 0;
        outCanvas.width = 0; outCanvas.height = 0;
        return dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    }

    function parseGeminiPlacesJsonResponse(rawText) {
        const cleaned = String(rawText || '').replace(/```json/gi, '').replace(/```/g, '').trim();
        if (!cleaned) return [];
        let parsed = null;
        try {
            parsed = JSON.parse(cleaned);
        } catch (e) {
            const arrMatch = cleaned.match(/\[[\s\S]*\]/);
            if (arrMatch) {
                try { parsed = JSON.parse(arrMatch[0]); } catch (e2) {}
            }
        }
        let arr = [];
        if (Array.isArray(parsed)) arr = parsed;
        else if (parsed && typeof parsed === 'object') {
            const firstArr = Object.values(parsed).find(v => Array.isArray(v));
            if (firstArr) arr = firstArr;
        }
        return arr
            .map(x => String(x || '').replace(/\s+/g, ' ').trim())
            .filter(s => s.length >= 2 && !/^(?:google|map data)$/i.test(s) && !/^\d+[\/\-]?\d*$/.test(s));
    }

    async function queryGeminiVisionPlacesInZone(oz, apiKey) {
        const keyTag = String(apiKey || '').slice(-10);
        const modelList = await resolveAvailableVisionModelsPm(apiKey);
        if (!modelList.length) {
            throw new Error('ไม่พบโมเดล Gemini Vision ที่เปิดใช้งานสำหรับคีย์นี้');
        }
        const base64Img = await captureOutageZoneMapBase64(oz);
        const promptText = [
            'อ่านป้ายชื่อสถานที่ทั้งหมดที่อยู่ในเขตพื้นที่สว่างภายในเส้นขอบสีแดงบนภาพแผนที่นี้ เพื่อนำไปเขียนประกาศแจ้งพื้นที่ไฟดับให้ประชาชนทราบ',
            'กฎการสกัดข้อมูล:',
            '1. ดึงชื่อหอพัก อพาร์ตเมนต์ ห้องเช่า หมู่บ้านจัดสรร บริษัท โรงงาน ร้านค้า ปั๊มน้ำมัน โรงเรียน วัด สถานที่ราชการ รวมถึงชื่อถนนและซอยที่อยู่ด้านในกรอบสีแดง (พื้นที่สว่าง) ให้ครบทุกป้าย',
            '2. ยึดตำแหน่งไอคอนหมุด (Pin/วงกลมสี) เป็นหลัก: หากไอคอนหมุดอยู่ด้านในกรอบสีแดง (พื้นที่สว่าง) แม้ปลายตัวหนังสือจะยื่นล้ำเส้นสีแดงออกไปในโซนมืดเล็กน้อย ให้ดึงชื่อเต็มมาด้วย แต่ถ้าไอคอนหมุดอยู่นอกเส้นสีแดง (ในโซนมืดทึบ) ห้ามดึงมาเด็ดขาด',
            '3. หากป้ายชื่อเดียวกันถูกตัดแบ่งเป็น 2 บรรทัด (เช่น บรรทัดบน "บริษัท เดอะ พรีเชีย" บรรทัดล่าง "ส ทรานสปอร์ต จำกัด") ให้เชื่อมคำติดกันเป็นชื่อเต็มบรรทัดเดียวให้ถูกต้อง ("บริษัท เดอะ พรีเชียส ทรานสปอร์ต จำกัด")',
            '4. หากเป็นปั๊มน้ำมันที่มีเฉพาะชื่อแบรนด์ เช่น Shell, PTT, Bangchak, Caltex, PT, Esso ให้เติมคำว่า "ปั๊มน้ำมัน " นำหน้า เช่น "ปั๊มน้ำมัน Shell" และไม่เอาตัวเลขเดี่ยวๆ',
            '5. ตอบกลับเป็น JSON Array ของข้อความตามป้ายจริงเท่านั้น'
        ].join('\n');

        const baseSchemaCfg = {
            responseMimeType: 'application/json',
            responseSchema: { type: 'ARRAY', items: { type: 'STRING' } }
        };

        let lastErr = null;
        let sawQuota429 = false;
        for (const modelName of modelList) {
            if (unsupportedGeminiModels.has(`${keyTag}:${modelName}`)) continue;
            const verMatch = modelName.match(/^gemini-(\d+(?:\.\d+)?)/i);
            const majorVer = verMatch ? parseFloat(verMatch[1]) : 3.5;
            // Gemini 4 และ Gemini 3.8 Flash ใช้ระดับ 'LOW' สำหรับอ่านป้ายแผนที่รวดเร็ว (ไม่รองรับ 'MINIMAL' หรือ temperature/thinkingBudget)
            const supportsMinimal = /^gemini-3(?:\.(?:1|5|6))?-flash(?:-lite)?(?:-preview)?$/i.test(modelName);
            const primaryGenCfg = majorVer >= 3
                ? { ...baseSchemaCfg, thinkingConfig: { thinkingLevel: supportsMinimal ? 'MINIMAL' : 'LOW' } }
                : { ...baseSchemaCfg, thinkingConfig: { thinkingBudget: 0 } };

            for (const cfgAttempt of [primaryGenCfg, baseSchemaCfg]) {
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => ctrl.abort(), 22000) : null;
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
                    const res = await _origFetchForPm(url, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'x-goog-api-key': apiKey
                        },
                        body: JSON.stringify({
                            contents: [{
                                parts: [
                                    { inlineData: { mimeType: 'image/jpeg', data: base64Img } },
                                    { text: promptText }
                                ]
                            }],
                            generationConfig: cfgAttempt
                        }),
                        signal: ctrl ? ctrl.signal : undefined
                    });

                    const data = await res.json().catch(() => null);
                    if (res.ok && data) {
                        const parts = data?.candidates?.[0]?.content?.parts || [];
                        const rawOut = parts.filter(pt => !pt?.thought && typeof pt?.text === 'string').map(pt => pt.text).join('\n').trim();
                        return parseGeminiPlacesJsonResponse(rawOut);
                    }

                    const errMsg = String(data?.error?.message || `HTTP ${res.status}`);
                    if (res.status === 400 || res.status === 401 || res.status === 403) {
                        if (res.status === 401 || /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)) {
                            const keyErr = new Error('API Key ไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตั้งค่าคีย์ AI ใหม่');
                            keyErr.isInvalidKey = true;
                            throw keyErr;
                        }
                        if (res.status === 400 && cfgAttempt === primaryGenCfg) continue;
                    }
                    if (res.status === 404 || res.status === 403 || (res.status === 429 && /\blimit:\s*0\b/i.test(errMsg))) {
                        unsupportedGeminiModels.add(`${keyTag}:${modelName}`);
                    }
                    if (res.status === 429) sawQuota429 = true;
                    lastErr = new Error(errMsg);
                    break;
                } catch (err) {
                    if (err?.isInvalidKey) throw err;
                    lastErr = err;
                    break;
                } finally {
                    if (timer) clearTimeout(timer);
                }
            }
        }
        const finalErr = lastErr || new Error('เรียกใช้งาน AI ไม่สำเร็จ');
        if (sawQuota429) finalErr.isQuotaExceeded = true;
        throw finalErr;
    }

    async function queryOverpassPlacesInZone(oz) {
        let areaFilter = '';
        if (oz.t === 'c') {
            areaFilter = `(around:${Math.max(20, Math.min(20000, oz.r))},${oz.c[0]},${oz.c[1]})`;
        } else {
            const dedupPts = oz.p.filter((pt, i, arr) => i === 0 || pt[0] !== arr[i - 1][0] || pt[1] !== arr[i - 1][1]);
            const uniqueCoordCount = new Set(dedupPts.map(pt => `${pt[0]},${pt[1]}`)).size;
            if (uniqueCoordCount < 3) return [];
            areaFilter = `(poly:"${dedupPts.map(pt => `${pt[0]} ${pt[1]}`).join(' ')}")`;
        }
        const ql = `[out:json][timeout:9];(nw["name"]${areaFilter};nw["name:th"]${areaFilter};nw["brand"]${areaFilter};way["highway"]["ref"]${areaFilter};);out tags 180;`;
        const endpoints = [
            'https://overpass-api.de/api/interpreter',
            'https://overpass.kumi.systems/api/interpreter'
        ];
        for (const ep of endpoints) {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = ctrl ? setTimeout(() => ctrl.abort(), 9500) : null;
            try {
                const res = await _origFetchForPm(ep, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                    body: 'data=' + encodeURIComponent(ql),
                    signal: ctrl ? ctrl.signal : undefined
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data?.remark && (!Array.isArray(data.elements) || data.elements.length === 0)) continue;
                    if (Array.isArray(data?.elements)) return data.elements;
                }
            } catch (e) {}
            finally { if (timer) clearTimeout(timer); }
        }
        return [];
    }

    async function queryNominatimAdminAtPoint(lat, lon) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 6500) : null;
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=th`;
            const res = await _origFetchForPm(url, { signal: ctrl ? ctrl.signal : undefined });
            if (!res.ok) return null;
            const data = await res.json();
            const addr = data?.address || {};
            const road = String(addr.road || '').trim();
            const village = String(addr.hamlet || addr.village || addr.neighbourhood || addr.quarter || '').trim();
            const rawSub = String(addr.suburb || addr.town || addr.municipality || addr.city_district || '').trim();
            const rawDist = String(addr.county || addr.city || '').trim();
            const rawProv = String(addr.state || '').trim();
            const sub = rawSub ? (/^(?:ตำบล|ต\.|แขวง|เทศบาล)/.test(rawSub) ? rawSub : `ต.${rawSub}`) : '';
            const dist = rawDist ? (/^(?:อำเภอ|อ\.|เขต)/.test(rawDist) ? rawDist : `อ.${rawDist}`) : '';
            const prov = rawProv ? (/^(?:จังหวัด|จ\.|กรุงเทพ)/.test(rawProv) ? rawProv : `จ.${rawProv}`) : '';
            return { road, village, adminArea: [sub, dist, prov].filter(Boolean).join(' ') };
        } catch (e) { return null; }
        finally { if (timer) clearTimeout(timer); }
    }

    async function extractPlacesInCurrentOutageZone(skipAiMode = false) {
        if (isExtractingZonePlaces) return;
        addManualTempPubPlace();
        const oz = await getActiveDraftZoneForExtraction();
        if (!oz) {
            safeToast(tempZoneType === 'p' ? '⚠️ กรุณาปักมุมบนแผนที่ให้ครบอย่างน้อย 3 จุดก่อนดูดชื่อสถานที่ครับ' : '⚠️ กรุณาแตะเลือกจุดศูนย์กลางวงเรดาร์บนแผนที่ก่อนครับ');
            return;
        }

        const activeGrp = getEditingOrActivePmGroup();
        const groupAiKey = skipAiMode ? '' : getCurrentGroupAiApiKey(activeGrp);
        if (!skipAiMode && !groupAiKey) {
            openPmAiKeyModal(true);
            return;
        }

        isExtractingZonePlaces = true;
        ['btnExtractZonePlacesMap', 'btnExtractZonePlacesForm'].forEach(id => {
            const b = document.getElementById(id);
            if (b) {
                b.disabled = true;
                if (!b.dataset.origTxt) b.dataset.origTxt = b.textContent;
                b.textContent = groupAiKey ? '🤖 AI กำลังอ่านป้ายในกรอบ...' : '⏳ กำลังดึงถนน/ตำบล...';
            }
        });

        let aiPlaces = [];
        let aiErrorObj = null;

        try {
            const cen = getZoneSafeSamplePointPm(oz);
            const [aiRes, osmElements, nomInfo] = await Promise.all([
                groupAiKey
                    ? queryGeminiVisionPlacesInZone(oz, groupAiKey).catch(err => { aiErrorObj = err; return []; })
                    : Promise.resolve([]),
                queryOverpassPlacesInZone(oz),
                cen ? queryNominatimAdminAtPoint(cen.lat, cen.lon) : Promise.resolve(null)
            ]);
            aiPlaces = Array.isArray(aiRes) ? aiRes : [];

            const roads = [], villages = [], landmarks = [];

            osmElements.forEach(el => {
                const tags = el?.tags;
                if (!tags || tags.boundary === 'administrative' || tags.power || tags.place === 'country' || tags.place === 'state') return;
                const roadRef = (tags.highway && tags.ref)
                    ? (/^(?:ถ\.|ถนน|ทล\.|ทางหลวง|สาย)/.test(String(tags.ref).trim()) ? String(tags.ref).trim() : `สาย ${String(tags.ref).trim()}`)
                    : '';
                let name = String(tags['name:th'] || tags.name || tags['brand:th'] || tags.brand || roadRef).replace(/\s+/g, ' ').trim();
                if (!name || /^\d+[\/\-]?\d*$/.test(name)) return;

                if (tags.highway) {
                    roads.push(name);
                } else if (tags.place || tags.landuse === 'residential') {
                    villages.push(name);
                } else {
                    if (tags.amenity === 'fuel' && !/^(?:ปั๊ม|สถานีบริการ)/.test(name)) name = `ปั๊มน้ำมัน ${name}`;
                    else if (tags.amenity === 'school' && !/^(?:โรงเรียน|รร\.|วิทยาลัย|ศูนย์พัฒนา)/.test(name)) name = `โรงเรียน${name}`;
                    landmarks.push(name);
                }
            });

            try {
                const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
                pins.forEach(p => {
                    if (!p?.id || p.scadaNode) return;
                    const delIso = delMap[p.id];
                    if (delIso) {
                        const delMs = new Date(delIso).getTime() || 0;
                        const updMs = new Date(p.updatedAt || 0).getTime() || 0;
                        if (delMs <= 0 || updMs <= delMs) return;
                    }
                    if (normPmGrp(p.ownerGroup || 'กฟส.บึง') !== activeGrp) return;
                    const la = parseFloat(p.lat), lo = parseFloat(p.lon);
                    if (!isPointInsidePmZone(la, lo, oz)) return;
                    const pName = String(p.name || '').trim();
                    if (pName && !isLikelyInternalScadaCode(pName)) landmarks.push(pName);
                });
            } catch (e) {}

            if (nomInfo?.road) roads.push(nomInfo.road);
            if (nomInfo?.village) villages.push(nomInfo.village);
            const adminTail = nomInfo?.adminArea ? [nomInfo.adminArea] : [];

            const prevNonAdmin = tempPubPlacesList.filter(x => !isAdminAreaSummaryItemPm(x));
            const prevAdmin = tempPubPlacesList.filter(x => isAdminAreaSummaryItemPm(x));
            const mergedAll = parsePlacesTextToList([
                ...prevNonAdmin,
                ...aiPlaces.slice(0, 35),
                ...landmarks.slice(0, 20),
                ...villages.slice(0, 10),
                ...roads.slice(0, 10),
                ...adminTail,
                ...prevAdmin
            ]);

            const addedCount = Math.max(0, mergedAll.length - tempPubPlacesList.length);
            tempPubPlacesList = mergedAll;
            renderTempPubPlacesUI(true);
            if (isMiniMapFullscreen) setTimeout(() => formMiniMap?.invalidateSize(), 60);

            if (aiErrorObj?.isInvalidKey) {
                safeToast(`❌ ${aiErrorObj.message}`);
                openPmAiKeyModal(true);
            } else if (aiErrorObj?.isQuotaExceeded) {
                safeToast('⚠️ โควตา AI ฟรีของคีย์กลุ่มนี้เต็มชั่วคราว (ดึงข้อมูลถนน/ตำบลพื้นฐานให้แทนแล้ว)');
            } else if (aiErrorObj && groupAiKey) {
                safeToast(`⚠️ AI อ่านภาพขัดข้อง (${aiErrorObj.message || 'เชื่อมต่อไม่สำเร็จ'}) ดึงข้อมูลพื้นฐานให้แทนแล้ว`);
            } else if (mergedAll.length > 0) {
                safeToast(addedCount > 0 ? `✅ ดูดชื่อสถานที่ในกรอบสำเร็จ (+${addedCount} แห่ง)` : 'ℹ️ รายชื่อสถานที่ในกรอบนี้อยู่ในรายการครบแล้ว');
            } else {
                safeToast('ℹ️ ไม่พบป้ายชื่อในกรอบนี้ สามารถพิมพ์หรือกด 🎙️ อ่านชื่อเพิ่มได้ครับ');
            }
        } catch (err) {
            safeToast('⚠️ ดึงข้อมูลแผนที่ออนไลน์ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
        } finally {
            isExtractingZonePlaces = false;
            ['btnExtractZonePlacesMap', 'btnExtractZonePlacesForm'].forEach(id => {
                const b = document.getElementById(id);
                if (b) { b.disabled = false; if (b.dataset.origTxt) b.textContent = b.dataset.origTxt; }
            });
        }
    }

    function buildPublicOutageAnnouncementText(item, styleMode = 'facebook') {
        const branchName = normPmGrp(item.ownerGroup || getEditingOrActivePmGroup());
        const dateFull = formatThaiDateFull(item.date || getTodayIso());
        const cleanSlot = String(item.timeSlot || '09.00-16.00').replace(/\s*น\.?\s*$/g, '').trim() || '09.00-16.00';
        const causeTxt = String(item.pubNote || item.title || 'ปรับปรุงและบำรุงรักษาระบบจำหน่ายไฟฟ้า').trim();
        const includeRadar = Boolean(item.pub);
        const placesTxt = String(item.pubPlaces || '').trim() || (includeRadar ? 'พื้นที่ตามแนวเขตแผนที่เรดาร์แนบท้าย' : 'พื้นที่บริเวณตามแผนปฏิบัติงาน');
        const radarUrl = buildPublicOutageMapShareUrl(branchName, item.id);

        if (styleMode === 'line') {
            const lineRows = [
                `⚡ แจ้งแผนดับไฟปฏิบัติงาน (${branchName})`,
                `🗓️ ${dateFull}`,
                `⏰ เวลา ${cleanSlot} น. (โดยประมาณ)`,
                `🛠️ สาเหตุ: ${causeTxt}`,
                `📍 พื้นที่ไฟดับ: ${placesTxt}`
            ];
            if (includeRadar) {
                lineRows.push(`📡 เช็กพิกัดบ้านในเขตไฟดับได้ที่:`, radarUrl);
            }
            lineRows.push(`🙏 ขออภัยในความไม่สะดวก (หากเสร็จก่อนกำหนดจะจ่ายไฟทันทีครับ)`);
            return lineRows.join('\n');
        }

        const fbRows = [
            `📢 ประชาสัมพันธ์แจ้งแผนดับกระแสไฟฟ้าชั่วคราว`,
            `🏢 การไฟฟ้าส่วนภูมิภาค (${branchName})`,
            `━━━━━━━━━━━━━━━━━━`,
            `🗓️ วันที่ : ${dateFull}`,
            `⏰ เวลา : ${cleanSlot} น. (โดยประมาณ)`,
            `🛠️ งานที่ปฏิบัติ : ${causeTxt}`,
            ``,
            `📍 พื้นที่ได้รับผลกระทบ (บริเวณไฟดับ) :`,
            `${placesTxt}`
        ];
        if (includeRadar) {
            fbRows.push(
                ``,
                `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า`,
                `ตรวจสอบพิกัดบ้านหรือที่ทำงานของคุณได้ที่ :`,
                `${radarUrl}`
            );
        }
        fbRows.push(
            `━━━━━━━━━━━━━━━━━━`,
            `🙏 การไฟฟ้าส่วนภูมิภาค (${branchName}) ขออภัยในความไม่สะดวกมา ณ ที่นี้ ทั้งนี้หากปฏิบัติงานแล้วเสร็จก่อนกำหนด จะดำเนินการจ่ายกระแสไฟฟ้าให้ตามปกติทันทีครับ`
        );
        return fbRows.join('\n');
    }

    function renderPmAnnounceDraftWarningBar(savedNow = false) {
        const bar = document.getElementById('pmAnnounceDraftWarningBar');
        if (!bar) return;
        if (savedNow) {
            bar.classList.remove('hidden');
            bar.className = 'p-2.5 rounded-xl border-2 border-emerald-400 bg-emerald-50 text-emerald-950 text-[11px] font-bold flex items-center gap-2';
            bar.innerHTML = '<span>✅ บันทึกแผนงานและซิงค์โซนเรดาร์ขึ้นคลาวด์เรียบร้อยแล้ว ลิงก์ด้านล่างพร้อมส่งให้ประชาชนทันที!</span>';
            return;
        }
        if (!currentAnnounceIsUnsavedDraft) {
            bar.classList.add('hidden');
            bar.innerHTML = '';
            return;
        }
        bar.classList.remove('hidden');
        if (!tempPubEnabled) {
            bar.className = 'p-2.5 rounded-xl border-2 border-rose-400 bg-rose-50 text-rose-950 space-y-1.5 text-[11px]';
            bar.innerHTML = `<div class="font-extrabold text-rose-800">⚠️ ยังไม่ได้ติ๊กเปิด "แสดงโซนเรดาร์แจ้งประชาชน" และยังไม่ได้บันทึกแผนงาน!</div><div class="text-rose-700">หากส่งข้อความตอนนี้จะไม่มีลิงก์แผนที่เรดาร์ และประชาชนจะยังไม่เห็นเขตไฟดับบนเว็บ</div><div class="flex flex-wrap gap-1.5 pt-0.5"><button type="button" id="pmAnnounceEnableAndSaveBtn" onclick="enableRadarAndSaveDraftFromAnnounce()" class="bg-rose-600 hover:bg-rose-700 text-white font-extrabold px-2.5 py-1 rounded-lg text-[10.5px] shadow">📡 เปิดเรดาร์ + บันทึกขึ้นคลาวด์เดี๋ยวนี้</button><button type="button" id="pmAnnounceQuickSaveBtn" onclick="saveDraftFromAnnounceModalOnly()" class="bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 font-bold px-2.5 py-1 rounded-lg text-[10.5px]">💾 บันทึกเฉพาะแผนงาน</button></div>`;
        } else {
            bar.className = 'p-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 space-y-1.5 text-[11px]';
            bar.innerHTML = `<div class="font-extrabold text-amber-900">⚠️ แผนงานนี้ยังไม่ได้กดบันทึกขึ้นคลาวด์!</div><div class="text-amber-800">เมื่อกดปุ่มคัดลอกหรือส่ง LINE ด้านล่าง ระบบจะบันทึกหมุดแผนงานและเปิดโซนเรดาร์ขึ้นคลาวด์ให้อัตโนมัติทันที</div><div class="pt-0.5"><button type="button" id="pmAnnounceQuickSaveBtn" onclick="saveDraftFromAnnounceModalOnly()" class="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-2.5 py-1 rounded-lg text-[10.5px] shadow">💾 บันทึกขึ้นคลาวด์ตอนนี้เลย</button></div>`;
        }
    }

    function openPmPublicAnnounceModal(planIdOrDraft) {
        injectPmModalsDOM();
        ensurePmOutageZoneUiInjected();
        if (planIdOrDraft === '__FORM_DRAFT__') {
            addManualTempPubPlace();
            currentAnnounceIsUnsavedDraft = true;
            pendingAnnounceDraftPlanId = editingPlanId || ('pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
            const rawTitle = (document.getElementById('pmTitleInput')?.value || '').trim();
            const rawPubNote = (document.getElementById('pmPubOutageNoteInput')?.value || '').trim();
            currentAnnounceModalItem = {
                id: pendingAnnounceDraftPlanId,
                ownerGroup: getEditingOrActivePmGroup(),
                pub: Boolean(tempPubEnabled),
                title: rawTitle || rawPubNote,
                date: (document.getElementById('pmDateInput')?.value || selectedDateIso || getTodayIso()).trim(),
                timeSlot: (document.getElementById('pmTimeSlotInput')?.value || '09.00-16.00').trim(),
                pubNote: rawPubNote,
                pubPlaces: (document.getElementById('pmPubOutagePlacesInput')?.value || tempPubPlacesList.join(', ')).trim()
            };
        } else {
            const found = getAllVisibleCalendarItems().find(x => x.id === planIdOrDraft);
            if (!found) return;
            currentAnnounceIsUnsavedDraft = false;
            pendingAnnounceDraftPlanId = '';
            currentAnnounceModalItem = found;
        }
        renderPmAnnounceDraftWarningBar(false);
        switchPmAnnounceStyle(currentAnnounceStyleMode || 'facebook');
        document.getElementById('pmPublicAnnounceModal')?.classList.remove('hidden');
    }

    function closePmPublicAnnounceModal() {
        document.getElementById('pmPublicAnnounceModal')?.classList.add('hidden');
    }

    function switchPmAnnounceStyle(mode) {
        currentAnnounceStyleMode = mode === 'line' ? 'line' : 'facebook';
        const fbBtn = document.getElementById('pmAnnStyleBtn-facebook');
        const lnBtn = document.getElementById('pmAnnStyleBtn-line');
        if (fbBtn) fbBtn.className = currentAnnounceStyleMode === 'facebook' ? 'flex-1 py-1.5 rounded-lg bg-blue-600 text-white font-extrabold text-xs shadow' : 'flex-1 py-1.5 rounded-lg text-slate-600 hover:bg-slate-200 font-bold text-xs';
        if (lnBtn) lnBtn.className = currentAnnounceStyleMode === 'line' ? 'flex-1 py-1.5 rounded-lg bg-[#00B900] text-white font-extrabold text-xs shadow' : 'flex-1 py-1.5 rounded-lg text-slate-600 hover:bg-slate-200 font-bold text-xs';
        const area = document.getElementById('pmPublicAnnounceTextarea');
        if (area && currentAnnounceModalItem) {
            const generated = buildPublicOutageAnnouncementText(currentAnnounceModalItem, currentAnnounceStyleMode);
            area.value = generated;
            lastGeneratedAnnounceText = generated;
        }
    }

    function precheckDraftCanSaveForAnnounce() {
        if (!currentAnnounceIsUnsavedDraft) return true;
        if (!canManagePmSchedule()) {
            closePmPublicAnnounceModal();
            return false;
        }
        if (!editingPlanId && !requirePmTargetBranchForAdmin('บันทึกหมุดแผนงานก่อนแชร์ประกาศ')) {
            closePmPublicAnnounceModal();
            return false;
        }
        if (isUploadingModalPhotos) {
            safeToast('⏳ กรุณารออัปโหลดรูปภาพให้เสร็จก่อนคัดลอกหรือแชร์ประกาศครับ');
            return false;
        }
        const titleEl = document.getElementById('pmTitleInput');
        const pubNoteVal = (document.getElementById('pmPubOutageNoteInput')?.value || '').trim();
        if (titleEl && !titleEl.value.trim() && pubNoteVal) {
            titleEl.value = pubNoteVal;
        }
        const finalTitle = (titleEl?.value || '').trim();
        const dateVal = normalizePmDateIso(document.getElementById('pmDateInput')?.value || '');
        if (!finalTitle) {
            safeToast('⚠️ กรุณาระบุชื่อหมุดแผนงาน หรือสาเหตุที่แจ้งประชาชนก่อนคัดลอกโพสต์ครับ');
            closePmPublicAnnounceModal();
            titleEl?.focus?.();
            return false;
        }
        if (!dateVal) {
            safeToast('⚠️ กรุณาเลือกวันที่กำหนดดับไฟก่อนคัดลอกโพสต์ครับ');
            closePmPublicAnnounceModal();
            return false;
        }
        const alertMode = document.getElementById('pmAlertModeSelect')?.value || 'standard';
        if (alertMode === 'custom_only') {
            const customTimes = normalizeCustomTimesArray(tempFormCustomTimes);
            const fbTime = normalizeTimeHHMM(document.getElementById('pmCustomTimePickerInput')?.value || '');
            if (!customTimes.length && !fbTime) {
                safeToast('⚠️ กรุณากด ➕ เพิ่มเวลาเตือนอย่างน้อย 1 เวลาก่อนบันทึกแผนงานครับ');
                closePmPublicAnnounceModal();
                return false;
            }
        }
        if (tempPubEnabled) {
            const rawCoord = (document.getElementById('pmCoordInput')?.value || '').trim();
            const hasZoneDraft = (tempZoneType === 'p' && tempPolyPts.length >= 3) || (tempZoneType === 'c' && (Boolean(tempCircleCenter) || Boolean(rawCoord)));
            if (!hasZoneDraft) {
                safeToast(tempZoneType === 'p' ? '⚠️ กรุณาปักมุมหรือลากนิ้วตีกรอบเขตไฟดับบนแผนที่อย่างน้อย 3 มุมก่อนแชร์ลิงก์ครับ' : '⚠️ กรุณาแตะเลือกจุดศูนย์กลางวงเรดาร์บนแผนที่ก่อนแชร์ลิงก์ครับ');
                closePmPublicAnnounceModal();
                if (!isFormMiniMapOpen && typeof togglePmFormMiniMap === 'function') {
                    togglePmFormMiniMap(true);
                }
                return false;
            }
        }
        return true;
    }

    async function ensureAnnounceDraftSavedToCloud(btnEl, busyLabel) {
        if (!currentAnnounceIsUnsavedDraft) return currentAnnounceModalItem;
        if (!precheckDraftCanSaveForAnnounce()) return null;
        const origTxt = btnEl ? btnEl.textContent : '';
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = busyLabel || '⏳ กำลังบันทึกขึ้นคลาวด์...'; }
        try {
            const saved = await savePmPlanFromModal({
                preassignedId: pendingAnnounceDraftPlanId,
                silentSuccessToast: true,
                keepAnnounceModalOpen: true
            });
            if (!saved) {
                closePmPublicAnnounceModal();
                return null;
            }
            const area = document.getElementById('pmPublicAnnounceTextarea');
            const userEditedManually = Boolean(area && lastGeneratedAnnounceText && area.value.trim() !== lastGeneratedAnnounceText.trim());
            currentAnnounceIsUnsavedDraft = false;
            pendingAnnounceDraftPlanId = '';
            currentAnnounceModalItem = saved;
            renderPmAnnounceDraftWarningBar(true);
            if (area) {
                const freshGenerated = buildPublicOutageAnnouncementText(saved, currentAnnounceStyleMode);
                if (!userEditedManually) {
                    area.value = freshGenerated;
                }
                lastGeneratedAnnounceText = freshGenerated;
            }
            return saved;
        } finally {
            if (btnEl) { btnEl.disabled = false; if (origTxt) btnEl.textContent = origTxt; }
        }
    }

    async function saveDraftFromAnnounceModalOnly() {
        const btn = document.getElementById('pmAnnounceQuickSaveBtn');
        const saved = await ensureAnnounceDraftSavedToCloud(btn, '⏳ กำลังบันทึก...');
        if (saved) {
            safeToast('✅ บันทึกแผนงานและซิงค์โซนเรดาร์ขึ้นคลาวด์เรียบร้อย!');
        }
    }

    async function enableRadarAndSaveDraftFromAnnounce() {
        const chk = document.getElementById('pmPubOutageEnableChk');
        if (chk && !chk.checked) {
            chk.checked = true;
            if (typeof onTogglePmPublicOutage === 'function') onTogglePmPublicOutage(true);
        } else {
            tempPubEnabled = true;
        }
        if (currentAnnounceModalItem) currentAnnounceModalItem.pub = true;
        switchPmAnnounceStyle(currentAnnounceStyleMode || 'facebook');
        const btn = document.getElementById('pmAnnounceEnableAndSaveBtn');
        const saved = await ensureAnnounceDraftSavedToCloud(btn, '⏳ กำลังเปิดเรดาร์ & บันทึก...');
        if (saved) {
            safeToast('📡 เปิดโซนเรดาร์ประชาชนและบันทึกขึ้นคลาวด์เรียบร้อย!');
        }
    }

    async function copyPmPublicAnnounceText() {
        const area = document.getElementById('pmPublicAnnounceTextarea');
        const txt = (area?.value || '').trim();
        if (!txt) return;
        if (!precheckDraftCanSaveForAnnounce()) return;
        const wasUnsaved = currentAnnounceIsUnsavedDraft;
        // คัดลอกทันทีในจังหวะ User Gesture เพื่อให้เบราว์เซอร์มือถือ/iOS อนุญาต Clipboard เสมอ
        copyPmTextSafe(txt, wasUnsaved ? '⏳ คัดลอกข้อความแล้ว กำลังบันทึกแผนงานขึ้นคลาวด์ให้อัตโนมัติ...' : '📋 คัดลอกประกาศแจ้งไฟดับแล้ว! กดวางโพสต์ใน Facebook หรือ LINE ได้เลย');
        try { area.select(); document.execCommand('copy'); } catch (e) {}

        if (wasUnsaved) {
            const copyBtn = document.getElementById('pmAnnounceCopyBtn');
            const saved = await ensureAnnounceDraftSavedToCloud(copyBtn, '⏳ กำลังบันทึกขึ้นคลาวด์...');
            if (saved) {
                const updatedTxt = (area?.value || txt).trim();
                if (updatedTxt && updatedTxt !== txt) {
                    try { await navigator.clipboard?.writeText?.(updatedTxt); } catch (e) {}
                }
                safeToast('✅ บันทึกแผนงานขึ้นคลาวด์และคัดลอกโพสต์พร้อมส่ง LINE เรียบร้อย!');
            } else {
                try { await navigator.clipboard?.writeText?.(''); } catch (e) {}
                safeToast('❌ บันทึกแผนงานไม่สำเร็จ ลิงก์จึงยังไม่พร้อมใช้งาน กรุณาตรวจสอบพิกัดแล้วคัดลอกใหม่อีกครั้งครับ');
            }
        }
    }

    async function sharePmPublicAnnounceToLine() {
        const area = document.getElementById('pmPublicAnnounceTextarea');
        const txt = (area?.value || '').trim();
        if (!txt) return;
        if (!precheckDraftCanSaveForAnnounce()) return;
        const wasUnsaved = currentAnnounceIsUnsavedDraft;
        copyPmTextSafe(txt, wasUnsaved ? '⏳ กำลังบันทึกแผนงานขึ้นคลาวด์ก่อนเปิดแอป LINE...' : '💬 คัดลอกข้อความและกำลังเปิดแอป LINE...');
        if (wasUnsaved) {
            const shareBtn = document.getElementById('pmAnnounceLineShareBtn');
            const saved = await ensureAnnounceDraftSavedToCloud(shareBtn, '⏳ บันทึกคลาวด์...');
            if (!saved) {
                try { await navigator.clipboard?.writeText?.(''); } catch (e) {}
                return;
            }
        }
        const finalTxt = (area?.value || txt).trim();
        openPmLineShareUrlSafe(finalTxt);
    }

    function ensurePmOutageZoneUiInjected() {
        const calHdrBtns = document.querySelector('#pmCalendarModal .pm-calendar-dialog > div:first-child > div:last-child');
        if (calHdrBtns && !document.getElementById('pmOpenPublicRadarBtn')) {
            const wrap = document.createElement('div');
            wrap.className = 'inline-flex items-center rounded-xl overflow-hidden border border-rose-300/60 shadow';
            wrap.innerHTML = `<button type="button" id="pmOpenPublicRadarBtn" onclick="openPublicOutageMapPage()" title="เปิดหน้าเว็บแมพเรดาร์แจ้งดับไฟสำหรับประชาชน" class="bg-rose-500 hover:bg-rose-600 text-white px-2.5 py-1 text-[11px] font-extrabold">📡 แมพประชาชน</button><button type="button" onclick="copyPublicOutageMapLink()" title="คัดลอกลิงก์ส่งให้ประชาชนตรวจสอบเอง" class="bg-rose-700 hover:bg-rose-800 text-amber-200 px-2 py-1 text-[11px] font-extrabold border-l border-white/25">🔗 คัดลอกลิงก์</button>`;
            calHdrBtns.insertBefore(wrap, calHdrBtns.firstChild);
        }

        const miniWrap = document.getElementById('pmFormMiniMapWrap');
        if (miniWrap && !document.getElementById('pmPubOutagePanel')) {
            const panelHtml = `
                <div id="pmPubOutagePanel" class="p-3 bg-rose-50/85 border-2 border-rose-200 rounded-xl space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <label class="flex items-center gap-2 font-extrabold text-rose-950 cursor-pointer select-none text-xs">
                            <input type="checkbox" id="pmPubOutageEnableChk" onchange="onTogglePmPublicOutage(this.checked)" class="w-4 h-4 accent-rose-600 rounded">
                            <span>📡 แสดงโซนเรดาร์แจ้งแผนดับไฟประชาชน (outage-map.html)</span>
                        </label>
                    </div>
                    <div id="pmPubOutageConfigBody" class="hidden space-y-2 pt-1.5 border-t border-rose-200/80">
                        <div id="pmZoneConflictAlertBox" class="hidden"></div>
                        <input type="text" id="pmPubOutageNoteInput" placeholder="💬 สาเหตุที่แจ้งประชาชน เช่น ดับไฟตัดรอนกิ่งไม้ / ปรับปรุงสายแรงสูง" class="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs font-semibold text-slate-800">
                        <div id="pmFormLiveRadarBox" class="p-2.5 bg-white rounded-xl border border-rose-200 space-y-1.5">
                            <div class="flex items-center justify-between gap-1 flex-wrap">
                                <span class="font-extrabold text-slate-800 text-[11px]">📡 อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน</span>
                                <span class="text-[10px] text-slate-500">แสดงผลทันทีบน outage-map.html</span>
                            </div>
                            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1">
                                <button type="button" id="pmFormLiveBtn-normal" onclick="onFormLiveRadarStateChange('')" class="py-1.5 px-2 rounded-lg border-2 text-[10.5px] font-extrabold">📅 ตามแผนปกติ</button>
                                <button type="button" id="pmFormLiveBtn-working" onclick="onFormLiveRadarStateChange('working')" class="py-1.5 px-2 rounded-lg border text-[10.5px] font-bold">🔧 กำลังทำงาน</button>
                                <button type="button" id="pmFormLiveBtn-delayed" onclick="onFormLiveRadarStateChange('delayed')" class="py-1.5 px-2 rounded-lg border text-[10.5px] font-bold">⏳ ขยายเวลา</button>
                                <button type="button" id="pmFormLiveBtn-restored" onclick="onFormLiveRadarStateChange('restored')" class="py-1.5 px-2 rounded-lg border text-[10.5px] font-bold">⚡ จ่ายไฟคืนแล้ว</button>
                            </div>
                            <div id="pmFormLiveExtraWrap" class="hidden space-y-1.5 pt-1 border-t border-slate-100">
                                <div id="pmFormLiveEtaRow" class="hidden flex flex-wrap items-center gap-1.5">
                                    <label for="pmFormLiveEtaInput" class="text-[10.5px] font-extrabold text-amber-900 shrink-0">⏰ เวลาคาดจ่ายไฟคืนใหม่:</label>
                                    <input type="text" id="pmFormLiveEtaInput" placeholder="เช่น 17.30" class="w-24 px-2 py-1 bg-amber-50 border border-amber-300 rounded-lg text-xs font-extrabold text-slate-900 text-center">
                                    <div class="flex gap-1 flex-wrap">
                                        <button type="button" onclick="applyQuickLiveEtaPreset('+30','pmFormLiveEtaInput',document.getElementById('pmTimeSlotInput')?.value||'')" class="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold">+30นาที</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('+60','pmFormLiveEtaInput',document.getElementById('pmTimeSlotInput')?.value||'')" class="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold">+1ชม.</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('17.00','pmFormLiveEtaInput')" class="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold">17.00</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('18.00','pmFormLiveEtaInput')" class="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold">18.00</button>
                                    </div>
                                </div>
                                <input type="text" id="pmFormLiveNoteInput" maxlength="65" placeholder="💬 ข้อความแจ้งหน้างานสั้นๆ (ไม่บังคับ) เช่น ติดงานเข้าหัวสายแรงสูง / จ่ายไฟคืนก่อนกำหนด" class="w-full px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-800">
                            </div>
                        </div>
                        <div class="p-2.5 bg-white rounded-xl border border-rose-200 space-y-1.5">
                            <div class="flex flex-wrap items-center justify-between gap-1">
                                <label class="font-extrabold text-rose-900 text-[11px]">🏘️ ชื่อสถานที่/ซอยในเขตไฟดับ (<span id="pmZonePlacesCountBadge">0</span>)</label>
                                <div class="flex flex-wrap gap-1">
                                    <button type="button" id="btnExtractZonePlacesForm" onclick="extractPlacesInCurrentOutageZone(false)" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded-lg text-[10px] font-extrabold shadow-sm">🔍 ดูดชื่อสถานที่ในกรอบ</button>
                                    <button type="button" id="btnConfigGroupAiKeyForm" onclick="openPmAiKeyModal(false)" class="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-400 px-2 py-1 rounded-lg text-[10px] font-extrabold">🔑 ตั้งคีย์ AI กลุ่ม</button>
                                    <button type="button" onclick="openPmPublicAnnounceModal('__FORM_DRAFT__')" class="bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded-lg text-[10px] font-extrabold shadow-sm">📢 สร้างโพสต์ FB/LINE</button>
                                </div>
                            </div>
                            <div id="pmFormZonePlacesChipsWrap" class="flex flex-wrap gap-1 max-h-24 overflow-y-auto py-0.5"></div>
                            <textarea id="pmPubOutagePlacesInput" rows="2" oninput="onPubPlacesTextareaInput(this.value)" placeholder="กดปุ่ม 🔍 ดูดชื่อสถานที่ในกรอบด้วย AI หรือพิมพ์ชื่อหอพัก/หมู่บ้าน/โรงงาน คั่นด้วยเครื่องหมายจุลภาค (,)" class="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-800"></textarea>
                        </div>
                    </div>
                </div>`;
            miniWrap.insertAdjacentHTML('afterend', panelHtml);

            const mapHdr = miniWrap.firstElementChild;
            if (mapHdr && !document.getElementById('pmZoneDrawToolbar')) {
                mapHdr.innerHTML = `<span id="pmMiniMapHdrHint" class="truncate">👆 แตะบนแผนที่เพื่อเลือกจุดปฏิบัติงาน</span><div class="flex items-center gap-1.5 shrink-0"><button type="button" id="pmMiniMapFsBtn" onclick="togglePmMiniMapFullscreen()" class="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2 py-0.5 rounded font-extrabold text-[10px]">⛶ ขยายเต็มจอ</button><button type="button" onclick="togglePmFormMiniMap('close_btn')" class="bg-rose-600 hover:bg-rose-700 text-white px-2 py-0.5 rounded font-bold text-[10px]">✕ ซ่อน</button></div>`;
                mapHdr.insertAdjacentHTML('afterend', `
                    <div id="pmZoneDrawToolbar" class="hidden bg-slate-900 text-white px-2.5 py-2 space-y-2 border-b border-slate-700 text-[11px]">
                        <div class="flex flex-wrap items-center justify-between gap-1">
                            <div class="inline-flex bg-slate-800 p-0.5 rounded-lg gap-0.5 flex-wrap">
                                <button type="button" id="pmDrawModeBtn-circle" onclick="setPmZoneDrawSubMode('circle')" class="px-2 py-1 rounded-md font-extrabold text-[10.5px]">⭕ วงกลมเรดาร์</button>
                                <button type="button" id="pmDrawModeBtn-poly_click" onclick="setPmZoneDrawSubMode('poly_click')" class="px-2 py-1 rounded-md font-bold text-[10.5px]">📐 ปักมุมหลายเหลี่ยม</button>
                                <button type="button" id="pmDrawModeBtn-poly_lasso" onclick="setPmZoneDrawSubMode('poly_lasso')" class="px-2 py-1 rounded-md font-bold text-[10.5px]">✍️ ลากนิ้วตีกรอบเอง</button>
                            </div>
                            <div id="pmPolyActionsGrp" class="hidden items-center gap-1">
                                <button type="button" onclick="undoLastPmZonePolyPoint()" class="bg-slate-700 hover:bg-slate-600 text-amber-300 px-2 py-1 rounded-md text-[10px] font-bold">↩️ ลบมุม</button>
                                <button type="button" onclick="clearPmZonePolygon()" class="bg-rose-700 hover:bg-rose-600 text-white px-2 py-1 rounded-md text-[10px] font-bold">🗑️ ล้างกรอบ</button>
                            </div>
                        </div>
                        <div id="pmCircleRadiusControls" class="flex flex-wrap items-center gap-2">
                            <span class="text-[10.5px] text-amber-300 font-extrabold shrink-0">รัศมี: <b id="pmCircleRadiusLabel">300</b> ม.</span>
                            <input type="range" id="pmCircleRadiusSlider" min="20" max="5000" step="20" value="300" oninput="onPmCircleRadiusInput(this.value)" class="flex-1 min-w-[100px] accent-rose-500 cursor-pointer">
                            <div class="flex gap-1 shrink-0">
                                <button type="button" onclick="onPmCircleRadiusInput(150)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px]">150ม.</button>
                                <button type="button" onclick="onPmCircleRadiusInput(300)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px]">300ม.</button>
                                <button type="button" onclick="onPmCircleRadiusInput(500)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px]">500ม.</button>
                                <button type="button" onclick="onPmCircleRadiusInput(1000)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px]">1กม.</button>
                            </div>
                        </div>
                        <div id="pmPolyStatusHint" class="hidden text-[10.5px] text-emerald-300 font-semibold"></div>
                        <div id="pmMapZoneConflictBanner" class="hidden"></div>
                        <div class="pt-1.5 border-t border-slate-700/90 space-y-1.5">
                            <div class="flex flex-wrap items-center gap-1">
                                <button type="button" id="btnExtractZonePlacesMap" onclick="extractPlacesInCurrentOutageZone(false)" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shadow shrink-0">🔍 ดูดชื่อสถานที่ในกรอบ</button>
                                <button type="button" id="btnConfigGroupAiKeyMap" onclick="openPmAiKeyModal(false)" class="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2 py-1 rounded-lg text-[10px] font-extrabold shadow shrink-0">🔑 ตั้งคีย์ AI</button>
                                <div class="flex items-center gap-1 flex-1 min-w-[155px]">
                                    <input type="text" id="pmMapQuickPlaceAddInput" onkeydown="if(event.key==='Enter'){event.preventDefault();addManualTempPubPlace();}" placeholder="+ พิมพ์ชื่อเพิ่มเติม..." class="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-800 border border-slate-600 text-white text-[10.5px] focus:outline-none">
                                    <button type="button" onclick="startPmZonePlaceVoiceInput()" title="กดพูดชื่อสถานที่ตามที่เห็นบนแมพ" class="bg-slate-700 hover:bg-slate-600 text-amber-300 px-2 py-1 rounded-lg text-xs">🎙️</button>
                                    <button type="button" onclick="addManualTempPubPlace()" class="bg-indigo-600 hover:bg-indigo-500 text-white px-2 py-1 rounded-lg text-[10px] font-extrabold">เพิ่ม</button>
                                </div>
                                <button type="button" onclick="openPmPublicAnnounceModal('__FORM_DRAFT__')" class="bg-rose-600 hover:bg-rose-500 text-white px-2 py-1 rounded-lg text-[10px] font-extrabold shrink-0">📢 โพสต์ FB/LINE</button>
                            </div>
                            <div id="pmMapZonePlacesRow" class="hidden items-start justify-between gap-1 bg-slate-950/75 rounded-lg p-1.5">
                                <div id="pmMapZonePlacesChipsWrap" class="flex flex-wrap gap-1 max-h-14 overflow-y-auto flex-1"></div>
                                <button type="button" onclick="clearAllTempPubPlaces()" title="ล้างรายชื่อทั้งหมด" class="text-[9.5px] text-slate-400 hover:text-rose-400 font-bold px-1 shrink-0">ล้าง</button>
                            </div>
                        </div>
                    </div>`);
            }

            ['pmDateInput', 'pmTimeSlotInput'].forEach(fid => {
                const fEl = document.getElementById(fid);
                if (fEl && !fEl.__pmConflictBound) {
                    fEl.__pmConflictBound = true;
                    fEl.addEventListener('change', () => updatePmZoneConflictAlertUI());
                    fEl.addEventListener('input', () => updatePmZoneConflictAlertUI());
                }
            });
        }

        if (!document.getElementById('pmLiveRadarStatusModal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div id="pmLiveRadarStatusModal" onclick="if(event.target===this) closePmLiveRadarStatusModal();" class="fixed inset-0 bg-slate-950/80 hidden z-[1496] flex items-center justify-center p-3 backdrop-blur-sm">
                    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border-2 border-amber-400 flex flex-col max-h-[90dvh]">
                        <div class="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-rose-900 text-white flex justify-between items-center gap-2">
                            <h3 class="font-extrabold text-sm text-amber-300">📡 อัปเดตสถานะหน้างานสด (เรดาร์ประชาชน)</h3>
                            <button type="button" aria-label="ปิดหน้าต่างอัปเดตสถานะสด" onclick="closePmLiveRadarStatusModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button>
                        </div>
                        <div class="p-4 space-y-3 overflow-y-auto flex-1 bg-slate-50 text-xs">
                            <div class="p-2.5 rounded-xl bg-white border border-slate-200 space-y-0.5">
                                <div id="pmQuickLivePlanTitle" class="font-extrabold text-slate-900 text-sm">-</div>
                                <div id="pmQuickLivePlanSub" class="text-[11px] font-bold text-indigo-700">-</div>
                            </div>
                            <div class="space-y-1.5">
                                <label class="font-extrabold text-slate-700 text-[11px]">เลือกสถานะที่จะแสดงสดบนหน้าเว็บประชาชน (outage-map.html):</label>
                                <div class="grid grid-cols-2 gap-1.5">
                                    <button type="button" id="pmQuickLiveBtn-normal" onclick="selectQuickLiveRadarState('')" class="py-2 px-2.5 rounded-xl border text-xs font-bold">📅 ตามกำหนดการปกติ</button>
                                    <button type="button" id="pmQuickLiveBtn-working" onclick="selectQuickLiveRadarState('working')" class="py-2 px-2.5 rounded-xl border text-xs font-bold">🔧 กำลังปฏิบัติงานหน้างาน</button>
                                    <button type="button" id="pmQuickLiveBtn-delayed" onclick="selectQuickLiveRadarState('delayed')" class="py-2 px-2.5 rounded-xl border text-xs font-bold">⏳ ขยายเวลาปฏิบัติงาน</button>
                                    <button type="button" id="pmQuickLiveBtn-restored" onclick="selectQuickLiveRadarState('restored')" class="py-2 px-2.5 rounded-xl border text-xs font-bold">⚡ จ่ายไฟคืนเรียบร้อยแล้ว</button>
                                </div>
                            </div>
                            <div id="pmQuickLiveExtraWrap" class="hidden p-3 bg-white rounded-2xl border border-slate-200 space-y-2">
                                <div id="pmQuickLiveEtaRow" class="hidden space-y-1.5">
                                    <label for="pmQuickLiveEtaInput" class="font-extrabold text-amber-900 text-[11px]">⏰ เวลาที่คาดว่าจะจ่ายไฟคืนใหม่ (เช่น 17.30):</label>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <input type="text" id="pmQuickLiveEtaInput" placeholder="HH.MM เช่น 17.30" class="w-32 px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-extrabold text-slate-900 text-center">
                                        <button type="button" onclick="applyQuickLiveEtaPreset('+30','pmQuickLiveEtaInput',(pmPlans.find(x=>x.id===quickLiveModalPlanId)?.timeSlot||''))" class="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10.5px] font-extrabold">+30 นาที</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('+60','pmQuickLiveEtaInput',(pmPlans.find(x=>x.id===quickLiveModalPlanId)?.timeSlot||''))" class="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10.5px] font-extrabold">+1 ชม.</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('17.00','pmQuickLiveEtaInput')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-bold">17.00</button>
                                        <button type="button" onclick="applyQuickLiveEtaPreset('18.00','pmQuickLiveEtaInput')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-bold">18.00</button>
                                    </div>
                                </div>
                                <div class="space-y-1">
                                    <label for="pmQuickLiveNoteInput" class="font-extrabold text-slate-700 text-[11px]">💬 ข้อความแจ้งประชาชนเพิ่มเติม (ไม่บังคับ):</label>
                                    <input type="text" id="pmQuickLiveNoteInput" maxlength="65" placeholder="เช่น ติดงานเข้าหัวสายแรงสูง / จ่ายไฟคืนครบทุกเฟสแล้ว" class="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800">
                                </div>
                                <div id="pmQuickLiveRestoredHint" class="hidden text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2">
                                    💡 ระบบจะขึ้นป้ายสีเขียว <b>"⚡ จ่ายไฟคืนเรียบร้อยแล้ว"</b> บนหน้าเรดาร์ประชาชนตลอดวันนี้ เพื่อให้ชาวบ้านตรวจสอบสถานะล่าสุดได้ชัดเจน (และซ่อนอัตโนมัติในวันถัดไป)
                                </div>
                            </div>
                        </div>
                        <div class="p-3 bg-white border-t flex gap-2">
                            <button type="button" onclick="closePmLiveRadarStatusModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs">ยกเลิก</button>
                            <button type="button" id="pmQuickLiveSaveBtn" onclick="saveQuickPmLiveRadarStatus()" class="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow">📡 อัปเดตขึ้นเรดาร์ประชาชนทันที</button>
                        </div>
                    </div>
                </div>`);
        }

        if (!document.getElementById('pmPublicAnnounceModal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div id="pmPublicAnnounceModal" onclick="if(event.target===this) closePmPublicAnnounceModal();" class="fixed inset-0 bg-slate-950/80 hidden z-[1492] flex items-center justify-center p-3 backdrop-blur-sm">
                    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border-2 border-rose-400 flex flex-col max-h-[90dvh]">
                        <div class="px-4 py-3 bg-gradient-to-r from-rose-600 via-pink-600 to-indigo-800 text-white flex justify-between items-center">
                            <h3 class="font-extrabold text-sm">📢 ข้อความแจ้งดับไฟประชาชน (Facebook / LINE)</h3>
                            <button type="button" onclick="closePmPublicAnnounceModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button>
                        </div>
                        <div class="p-3.5 space-y-2.5 overflow-y-auto flex-1 bg-slate-50 text-xs">
                            <div id="pmAnnounceDraftWarningBar" class="hidden"></div>
                            <div class="flex bg-slate-200 p-1 rounded-xl gap-1">
                                <button type="button" id="pmAnnStyleBtn-facebook" onclick="switchPmAnnounceStyle('facebook')" class="flex-1 py-1.5 rounded-lg bg-blue-600 text-white font-extrabold text-xs shadow">📘 สไตล์เพจ Facebook</button>
                                <button type="button" id="pmAnnStyleBtn-line" onclick="switchPmAnnounceStyle('line')" class="flex-1 py-1.5 rounded-lg text-slate-600 hover:bg-slate-200 font-bold text-xs">💬 สไตล์ส่งกลุ่ม LINE</button>
                            </div>
                            <textarea id="pmPublicAnnounceTextarea" rows="11" class="w-full p-3 rounded-2xl bg-white border-2 border-slate-300 focus:border-indigo-500 focus:outline-none text-xs font-medium text-slate-800 leading-relaxed"></textarea>
                            <p class="text-[10.5px] text-slate-500">✏️ แก้ไขตกแต่งข้อความในกล่องด้านบนเพิ่มเติมได้ตามต้องการ (ระบบตัดรหัสสวิตช์และโน้ตภายในของช่างออกให้อัตโนมัติแล้ว)</p>
                        </div>
                        <div class="p-3 bg-white border-t flex flex-wrap gap-2">
                            <button type="button" id="pmAnnounceCopyBtn" onclick="copyPmPublicAnnounceText()" class="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-extrabold py-2.5 px-3 rounded-xl text-xs shadow">📋 คัดลอกไปวาง Facebook / LINE</button>
                            <button type="button" id="pmAnnounceLineShareBtn" onclick="sharePmPublicAnnounceToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-3.5 rounded-xl text-xs shadow">💬 ส่ง LINE ทันที</button>
                        </div>
                    </div>
                </div>`);
        }

        if (!document.getElementById('pmLineSummaryModal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div id="pmLineSummaryModal" onclick="if(event.target===this) closePmLineSummaryModal();" class="fixed inset-0 bg-slate-950/80 hidden z-[1494] flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm">
                    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border-2 border-[#00B900] flex flex-col max-h-[92dvh]">
                        <div class="px-4 py-3 bg-gradient-to-r from-[#00A000] via-emerald-700 to-teal-800 text-white flex justify-between items-center gap-2 shrink-0">
                            <div class="min-w-0">
                                <h3 class="font-extrabold text-sm flex items-center gap-1.5 flex-wrap">
                                    <span>💬 สรุปแผนงานบำรุงรักษาส่ง LINE</span>
                                    <span id="pmLineSumScopeBadge" class="bg-white/20 text-amber-200 text-[10px] font-extrabold px-2 py-0.5 rounded-md">-</span>
                                </h3>
                                <p class="text-[10px] text-emerald-100">ดึงหัวข้องาน · ช่วงเวลาที่ทำ · เวลาจ่ายไฟกลับ (ถ้ามี) · ผู้รับผิดชอบ/รายละเอียด · พิกัดหมุดแผนงาน (ถ้ามี)</p>
                            </div>
                            <button type="button" aria-label="ปิดหน้าต่างสรุปส่ง LINE" onclick="closePmLineSummaryModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none px-1">&times;</button>
                        </div>
                        <div class="p-3.5 space-y-2.5 overflow-y-auto flex-1 bg-slate-50 text-xs">
                            <div class="grid grid-cols-3 bg-slate-200/90 p-1 rounded-xl gap-1" role="tablist" aria-label="รูปแบบช่วงเวลาสรุปงาน">
                                <button type="button" id="pmLineSumModeBtn-day" onclick="setPmLineSummaryMode('day')" class="py-1.5 px-2 rounded-lg font-extrabold text-xs transition">📌 รายวัน</button>
                                <button type="button" id="pmLineSumModeBtn-week" onclick="setPmLineSummaryMode('week')" class="py-1.5 px-2 rounded-lg font-bold text-xs transition">📆 อาทิตย์ 7 วัน</button>
                                <button type="button" id="pmLineSumModeBtn-month" onclick="setPmLineSummaryMode('month')" class="py-1.5 px-2 rounded-lg font-bold text-xs transition">🗓️ ทั้งเดือน</button>
                            </div>

                            <div id="pmLineSumCtrl-day" class="bg-white p-2.5 rounded-2xl border border-slate-200 space-y-2">
                                <div class="flex items-center justify-between gap-2">
                                    <label for="pmLineSumDayInput" class="font-extrabold text-slate-700 text-[11px]">📅 เลือกวันที่สรุปงาน</label>
                                    <div class="flex items-center gap-1">
                                        <button type="button" onclick="setPmLineSummaryDayPreset('today')" class="px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[10.5px]">วันนี้</button>
                                        <button type="button" onclick="setPmLineSummaryDayPreset('tomorrow')" class="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10.5px]">พรุ่งนี้</button>
                                        <button type="button" onclick="setPmLineSummaryDayPreset('calendar')" class="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[10.5px]">วันในปฏิทิน</button>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <button type="button" aria-label="วันก่อนหน้า" onclick="stepPmLineSummaryDay(-1)" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">◀</button>
                                    <input type="date" id="pmLineSumDayInput" onchange="onPmLineSummaryDayInputChange(this.value)" class="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-800 text-center text-xs">
                                    <button type="button" aria-label="วันถัดไป" onclick="stepPmLineSummaryDay(1)" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">▶</button>
                                </div>
                            </div>

                            <div id="pmLineSumCtrl-week" class="hidden bg-white p-2.5 rounded-2xl border border-slate-200 space-y-2">
                                <div class="flex flex-wrap items-center justify-between gap-1.5">
                                    <label for="pmLineSumWeekStartInput" class="font-extrabold text-slate-700 text-[11px]">📆 วันเริ่มต้นรอบ 7 วัน</label>
                                    <span id="pmLineSumWeekRangeBadge" class="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-lg">-</span>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <button type="button" aria-label="ย้อนหลัง 7 วัน" onclick="stepPmLineSummaryWeek(-7)" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] shrink-0">◀ -7 วัน</button>
                                    <input type="date" id="pmLineSumWeekStartInput" onchange="onPmLineSummaryWeekStartChange(this.value)" class="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-800 text-center text-xs">
                                    <button type="button" aria-label="ถัดไป 7 วัน" onclick="stepPmLineSummaryWeek(7)" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-[11px] shrink-0">+7 วัน ▶</button>
                                </div>
                                <div class="flex flex-wrap items-center gap-1">
                                    <button type="button" onclick="setPmLineSummaryWeekPreset('rolling_today')" class="px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[10.5px]">7 วันนับจากวันนี้</button>
                                    <button type="button" onclick="setPmLineSummaryWeekPreset('this_monday')" class="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[10.5px]">สัปดาห์นี้ (จ.-อา.)</button>
                                    <button type="button" onclick="setPmLineSummaryWeekPreset('next_monday')" class="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10.5px]">สัปดาห์หน้า (จ.-อา.)</button>
                                </div>
                            </div>

                            <div id="pmLineSumCtrl-month" class="hidden bg-white p-2.5 rounded-2xl border border-slate-200 space-y-2">
                                <div class="flex items-center justify-between gap-2">
                                    <button type="button" aria-label="เดือนก่อนหน้า" onclick="stepPmLineSummaryMonth(-1)" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">◀ เดือนก่อน</button>
                                    <div id="pmLineSumMonthLabel" class="font-extrabold text-sm text-slate-800 text-center">-</div>
                                    <button type="button" aria-label="เดือนถัดไป" onclick="stepPmLineSummaryMonth(1)" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs">เดือนถัดไป ▶</button>
                                </div>
                                <div class="flex items-center justify-center gap-1.5">
                                    <button type="button" onclick="resetPmLineSummaryMonthPreset('current')" class="px-2.5 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[10.5px]">เดือนปัจจุบัน</button>
                                    <button type="button" onclick="resetPmLineSummaryMonthPreset('calendar')" class="px-2.5 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold text-[10.5px]">เดือนที่เปิดในปฏิทิน</button>
                                </div>
                            </div>

                            <div class="grid grid-cols-2 gap-1.5">
                                <button type="button" id="pmLineSumFilterPendingBtn" onclick="setPmLineSummaryIncludeDone(false)" class="py-1.5 px-2.5 rounded-xl border text-[11px] font-extrabold transition">⏳ เฉพาะงานรอทำ (0)</button>
                                <button type="button" id="pmLineSumFilterAllBtn" onclick="setPmLineSummaryIncludeDone(true)" class="py-1.5 px-2.5 rounded-xl border text-[11px] font-bold transition">📋 รวมงานเสร็จแล้ว (0)</button>
                            </div>

                            <div class="space-y-1">
                                <div class="flex items-center justify-between px-0.5">
                                    <label for="pmLineSummaryTextarea" class="font-extrabold text-slate-700 text-[11px]">📝 ข้อความสรุปที่จะส่งเข้า LINE</label>
                                    <span id="pmLineSumCountBadge" class="text-[11px] font-extrabold text-emerald-700">0 งาน</span>
                                </div>
                                <textarea id="pmLineSummaryTextarea" rows="9" class="w-full p-3 rounded-2xl bg-white border-2 border-slate-300 focus:border-[#00B900] focus:outline-none text-xs font-medium text-slate-800 leading-relaxed"></textarea>
                                <p class="text-[10.5px] text-slate-500">✏️ แก้ไขข้อความเพิ่มเติมในกล่องด้านบนได้ตามต้องการก่อนกดคัดลอกหรือส่ง LINE</p>
                            </div>
                        </div>
                        <div class="p-3 bg-white border-t flex flex-wrap gap-2 shrink-0">
                            <button type="button" onclick="copyPmLineSummaryTextOnly()" class="flex-1 bg-slate-800 hover:bg-slate-900 text-white font-extrabold py-2.5 px-3 rounded-xl text-xs shadow">📋 คัดลอกข้อความ</button>
                            <button type="button" id="pmLineSumSendBtn" onclick="confirmSendPmLineSummaryToLine()" class="flex-[1.35] bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow">💬 ส่งเข้า LINE ทันที</button>
                        </div>
                    </div>
                </div>`);
        }

        if (!document.getElementById('pmAiKeyConfigModal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div id="pmAiKeyConfigModal" onclick="if(event.target===this) closePmAiKeyModal();" class="fixed inset-0 bg-slate-950/80 hidden z-[1475] flex items-center justify-center p-3 backdrop-blur-sm">
                    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border-2 border-emerald-400 flex flex-col">
                        <div class="px-4 py-3 bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 text-white flex justify-between items-center">
                            <h3 class="font-extrabold text-sm">🔑 ตั้งค่า API Key AI อ่านป้ายชื่อแผนที่</h3>
                            <button type="button" onclick="closePmAiKeyModal()" class="text-white/85 hover:text-white text-xl font-bold leading-none">&times;</button>
                        </div>
                        <div class="p-4 space-y-3 text-xs bg-slate-50">
                            <div id="pmAiKeyModalGroupBadge" class="bg-indigo-950 text-amber-300 font-extrabold px-3 py-1.5 rounded-xl text-[11px] text-center shadow-sm">-</div>
                            <div id="pmAiKeyCurrentStatus" class="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-2"></div>
                            <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 space-y-1.5 text-[11px] text-slate-700">
                                <div class="font-extrabold text-emerald-900">วิธีรับคีย์ฟรี (แยกโควตาเฉพาะกลุ่ม 100% ไม่ต้องใช้บัตรเครดิต):</div>
                                <div>1. กดปุ่มด้านล่าง ล็อกอินด้วย Gmail ประจำกลุ่ม/สาขา</div>
                                <div>2. กด <b>Create API key</b> แล้วคัดลอกรหัส (รองรับทั้ง <b>AIza...</b> และ <b>AQ....</b>) มาวางด้านล่าง</div>
                                <div class="pt-1">
                                    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-3 py-1.5 rounded-lg text-[11px] shadow-sm">🔗 เปิดหน้าขอรับ API Key ฟรี (Google AI Studio)</a>
                                </div>
                            </div>
                            <div>
                                <label class="block font-extrabold text-slate-700 mb-1">วางรหัส Gemini API Key ของกลุ่มนี้:</label>
                                <input type="text" id="pmAiKeyInput" onkeydown="if(event.key==='Enter'){event.preventDefault();savePmGroupAiKeyFromModal();}" placeholder="AIzaSy... หรือ AQ...." autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" style="-webkit-text-security:disc;text-security:disc;" class="w-full px-3 py-2 rounded-xl bg-white border-2 border-slate-300 focus:border-emerald-500 focus:outline-none font-mono text-xs text-slate-900">
                            </div>
                        </div>
                        <div class="p-3 bg-white border-t space-y-2">
                            <div class="flex flex-wrap gap-2">
                                <button type="button" id="pmAiKeyClearBtn" onclick="clearPmGroupAiKeyFromModal()" class="hidden bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold py-2 px-3 rounded-xl text-xs">🗑️ ลบคีย์</button>
                                <button type="button" onclick="closePmAiKeyModal()" class="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-2 px-3.5 rounded-xl text-xs ml-auto">ยกเลิก</button>
                                <button type="button" id="pmAiKeySaveBtn" onclick="savePmGroupAiKeyFromModal()" class="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2 px-4 rounded-xl text-xs shadow">💾 บันทึกคีย์ประจำกลุ่ม</button>
                            </div>
                            <button type="button" id="pmAiKeySkipBasicBtn" onclick="skipAiAndExtractBasicZonePlaces()" class="hidden w-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-1.5 rounded-xl text-[11px]">ข้ามไปดึงเฉพาะชื่อถนน/ตำบลพื้นฐานก่อน (ไม่ใช้ AI)</button>
                        </div>
                    </div>
                </div>`);
        }
        updateGroupAiKeyButtonsUI();
    }
    // ===== จบพาทที่ 5 / 6 ของไฟล์ pm-calendar.js (v7.8) =====
        // ===== เริ่มพาทที่ 6 / 6 ของไฟล์ pm-calendar.js (v7.8 — วางต่อจากพาทที่ 5 / 6 จนจบไฟล์) =====
    let isPmMiniMapAutoCollapseOnMobile = true;
    function togglePmMiniMapAutoCollapse() {
        isPmMiniMapAutoCollapseOnMobile = !isPmMiniMapAutoCollapseOnMobile;
        const btn = document.getElementById('pmMiniMapAutoCollapseBtn');
        if (btn) {
            btn.textContent = isPmMiniMapAutoCollapseOnMobile ? '⚡ แตะจุดแล้วย่อ: เปิด' : '⚡ แตะจุดแล้วย่อ: ปิด';
            btn.className = isPmMiniMapAutoCollapseOnMobile
                ? 'md:hidden px-2 py-0.5 rounded bg-teal-400 text-slate-950 font-extrabold text-[10px] whitespace-nowrap'
                : 'md:hidden px-2 py-0.5 rounded bg-slate-700 text-slate-200 font-bold text-[10px] whitespace-nowrap';
        }
    }
    window.togglePmMiniMapAutoCollapse = togglePmMiniMapAutoCollapse;

    function togglePmMiniMapFullscreen(forceState) {
        addManualTempPubPlace();
        const wrap = document.getElementById('pmFormMiniMapWrap'), mapCanvas = document.getElementById('pmFormMiniLeafletMap'), fsBtn = document.getElementById('pmMiniMapFsBtn');
        if (!wrap || !mapCanvas) return;
        isMiniMapFullscreen = typeof forceState === 'boolean' ? forceState : !isMiniMapFullscreen;
        if (isMiniMapFullscreen) {
            wrap.className = 'fixed inset-0 z-[10065] bg-slate-950 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]';
            mapCanvas.style.height = 'auto';
            mapCanvas.style.flex = '1 1 0%';
            if (fsBtn) fsBtn.textContent = '✅ เสร็จ / ย่อกลับ';
        } else {
            wrap.className = `${isFormMiniMapOpen ? '' : 'hidden '}relative rounded-xl overflow-hidden border-2 border-indigo-300`;
            mapCanvas.style.flex = '';
            const isDesktop = window.innerWidth >= 1024;
            mapCanvas.style.height = tempPubEnabled ? (isDesktop ? '460px' : '300px') : (isDesktop ? '420px' : '185px');
            if (fsBtn) fsBtn.textContent = '⛶ ขยายเต็มจอ';
        }

        if (formMiniMap) mapCanvas.classList.add('leaflet-container');
        setTimeout(() => formMiniMap?.invalidateSize(), 60);
        setTimeout(() => formMiniMap?.invalidateSize(), 220);
    }
    window.togglePmMiniMapFullscreen = togglePmMiniMapFullscreen;

    function updatePmZoneDrawToolbarUI() {
        ensurePmOutageZoneUiInjected();
        updateGroupAiKeyButtonsUI();
        if (!document.getElementById('pmLeafletTileFixStyle')) {
            const fixSt = document.createElement('style');
            fixSt.id = 'pmLeafletTileFixStyle';
            fixSt.textContent = `
                #pmFormMiniLeafletMap img, #pmCalendarEmbeddedMap img, .leaflet-container img, .leaflet-container svg { max-width: none !important; max-height: none !important; }
                .pm-scada-code-tooltip { background: rgba(15,23,42,0.92) !important; color: #ffffff !important; border: 1.5px solid #10b981 !important; border-radius: 0.5rem !important; padding: 2px 7px !important; font-family: 'Prompt', sans-serif !important; font-size: 10.5px !important; font-weight: 700 !important; box-shadow: 0 2px 6px rgba(0,0,0,0.38) !important; white-space: nowrap !important; pointer-events: none !important; transition: opacity 0.14s ease; }
                .pm-scada-code-tooltip::before { border-top-color: rgba(15,23,42,0.92) !important; }
                .pm-scada-115-tooltip { border-color: #818cf8 !important; }
                .pm-scada-tap-tooltip { border-color: #38bdf8 !important; font-size: 9.5px !important; padding: 1px 5px !important; }
                #pmFormMiniLeafletMap.pm-hide-scada-labels .pm-scada-code-tooltip { display: none !important; opacity: 0 !important; }
                #pmFormMiniLeafletMap.pm-hide-tap-labels .pm-scada-tap-tooltip { display: none !important; opacity: 0 !important; }
                #pmFormMiniLeafletMap.pm-hide-tap-dots-far .pm-minimap-tap-marker { display: none !important; }
                #pmFormMiniLeafletMap.pm-zoom-animating .pm-scada-code-tooltip { display: none !important; opacity: 0 !important; transition: none !important; }
            `;
            document.head.appendChild(fixSt);
        }
        const tb = document.getElementById('pmZoneDrawToolbar'), cfgBody = document.getElementById('pmPubOutageConfigBody');
        const chk = document.getElementById('pmPubOutageEnableChk'), mapCanvas = document.getElementById('pmFormMiniLeafletMap'), hdrHint = document.getElementById('pmMiniMapHdrHint');
        if (chk) chk.checked = tempPubEnabled;
        cfgBody?.classList.toggle('hidden', !tempPubEnabled);
        tb?.classList.toggle('hidden', !tempPubEnabled);
        if (!isMiniMapFullscreen && mapCanvas) {
            mapCanvas.style.flex = '';
            const isDesktop = window.innerWidth >= 1024;
            mapCanvas.style.height = tempPubEnabled ? (isDesktop ? '460px' : '300px') : (isDesktop ? '420px' : '185px');
        }

        if (formMiniMap && mapCanvas) mapCanvas.classList.add('leaflet-container');

        ['circle', 'poly_click', 'poly_lasso'].forEach(m => {
            const b = document.getElementById('pmDrawModeBtn-' + m);
            if (b) b.className = (pubDrawSubMode === m) ? 'px-2 py-1 rounded-md bg-rose-600 text-white font-extrabold text-[10.5px] shadow' : 'px-2 py-1 rounded-md text-slate-300 hover:bg-slate-700 font-bold text-[10.5px]';
        });

        const isCircle = (pubDrawSubMode === 'circle');
        document.getElementById('pmCircleRadiusControls')?.classList.toggle('hidden', !isCircle);
        const polyGrp = document.getElementById('pmPolyActionsGrp');
        if (polyGrp) { polyGrp.classList.toggle('hidden', isCircle); polyGrp.classList.toggle('flex', !isCircle); }
        const polyHint = document.getElementById('pmPolyStatusHint');
        if (polyHint) {
            polyHint.classList.toggle('hidden', isCircle);
            polyHint.textContent = pubDrawSubMode === 'poly_lasso'
                ? '✍️ กดนิ้ว/เมาส์ค้างบนแผนที่แล้วลากวนคลุมพื้นที่ไฟดับ เมื่อปล่อยนิ้วระบบจะสร้างกรอบให้อัตโนมัติ'
                : `📐 ปักมุมแล้ว ${tempPolyPts.length} จุด ${tempPolyPts.length < 3 ? '(แตะเพิ่มให้ครบอย่างน้อย 3 มุม)' : '(ลากจุดสีขาวเพื่อขยับมุมแก้ไขได้)'}`;
        }
        if (hdrHint) {
            hdrHint.textContent = !tempPubEnabled
                ? '👆 แตะบนแผนที่หรือลากหมุดเพื่อเลือกจุดปฏิบัติงาน'
                : (isCircle ? '📡 แตะเลือกจุดศูนย์กลางวงเรดาร์ หรือลากจุดส้มขอบวงเพื่อปรับรัศมี' : (pubDrawSubMode === 'poly_lasso' ? '✍️ โหมดลากตีกรอบอิสระ: กดค้างแล้วลากวนรอบพื้นที่' : '📐 แตะปักมุมล้อมรอบพื้นที่ดับไฟ'));
        }
        const rLbl = document.getElementById('pmCircleRadiusLabel'), rSld = document.getElementById('pmCircleRadiusSlider');
        if (rLbl) rLbl.textContent = String(tempCircleRadius);
        if (rSld) rSld.value = String(Math.min(5000, Math.max(20, tempCircleRadius)));

        if (formMiniMap) {
            const container = formMiniMap.getContainer();
            if (tempPubEnabled && pubDrawSubMode === 'poly_lasso') {
                formMiniMap.dragging.disable();
                container.style.touchAction = 'none';
                container.style.cursor = 'crosshair';
            } else {
                formMiniMap.dragging.enable();
                container.style.touchAction = '';
                container.style.cursor = '';
            }
            setTimeout(() => formMiniMap?.invalidateSize(), 80);
        }
    }

    function renderFormZoneOverlay() {
        updatePmZoneConflictAlertUI();
        if (!formMiniMap || typeof L === 'undefined') return;
        if (!formZoneHandlesLayer) formZoneHandlesLayer = L.layerGroup().addTo(formMiniMap);
        formZoneHandlesLayer.clearLayers();
        if (formZoneShapeLayer) { formMiniMap.removeLayer(formZoneShapeLayer); formZoneShapeLayer = null; }
        if (!tempPubEnabled) return;

        if (tempZoneType === 'c' && Array.isArray(tempCircleCenter)) {
            formZoneShapeLayer = L.circle(tempCircleCenter, {
                radius: tempCircleRadius, color: '#e11d48', weight: 2.5, fillColor: '#f43f5e', fillOpacity: 0.22
            }).addTo(formMiniMap);

            const [cLat, cLon] = tempCircleCenter;
            const edgeLon = cLon + (tempCircleRadius / (111320 * Math.max(0.2, Math.cos(cLat * Math.PI / 180))));
            const edgeIcon = L.divIcon({
                className: '',
                html: '<div title="ลากเพื่อปรับรัศมีวงเรดาร์" style="width:18px;height:18px;border-radius:9999px;background:#f59e0b;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.45);cursor:ew-resize;"></div>',
                iconSize: [18, 18], iconAnchor: [9, 9]
            });
            const edgeHandle = L.marker([cLat, edgeLon], { icon: edgeIcon, draggable: true, zIndexOffset: 900 }).addTo(formZoneHandlesLayer);
            edgeHandle.on('drag', ev => {
                const dist = Math.max(20, Math.min(20000, Math.round(formMiniMap.distance(tempCircleCenter, ev.target.getLatLng()))));
                tempCircleRadius = dist;
                formZoneShapeLayer?.setRadius(dist);
                const rLbl = document.getElementById('pmCircleRadiusLabel'), rSld = document.getElementById('pmCircleRadiusSlider');
                if (rLbl) rLbl.textContent = String(dist);
                if (rSld) rSld.value = String(Math.min(5000, Math.max(20, dist)));
            });
            edgeHandle.on('dragend', () => renderFormZoneOverlay());
        } else if (tempZoneType === 'p' && tempPolyPts.length > 0) {
            if (tempPolyPts.length >= 3) {
                formZoneShapeLayer = L.polygon(tempPolyPts, {
                    color: '#e11d48', weight: 2.5, fillColor: '#f43f5e', fillOpacity: 0.24
                }).addTo(formMiniMap);
            } else if (tempPolyPts.length === 2) {
                formZoneShapeLayer = L.polyline(tempPolyPts, { color: '#e11d48', weight: 2.5, dashArray: '6 4' }).addTo(formMiniMap);
            }
            tempPolyPts.forEach((pt, idx) => {
                const vIcon = L.divIcon({
                    className: '',
                    html: `<div style="width:16px;height:16px;border-radius:9999px;background:${idx === 0 ? '#fde047' : '#ffffff'};border:2.5px solid #e11d48;box-shadow:0 2px 5px rgba(0,0,0,0.4);"></div>`,
                    iconSize: [16, 16], iconAnchor: [8, 8]
                });
                const vm = L.marker(pt, { icon: vIcon, draggable: true, zIndexOffset: 880 }).addTo(formZoneHandlesLayer);
                vm.on('click', ev => L.DomEvent.stopPropagation(ev));
                vm.on('drag', ev => {
                    const ll = ev.target.getLatLng();
                    tempPolyPts[idx] = [Number(ll.lat.toFixed(5)), Number(ll.lng.toFixed(5))];
                    if (formZoneShapeLayer?.setLatLngs) formZoneShapeLayer.setLatLngs(tempPolyPts);
                });
                vm.on('dragend', () => updatePmZoneConflictAlertUI());
            });
        }
    }

    function resetMiniMapLassoStatePm() {
        isLassoDragging = false;
        lassoRawPts = [];
        if (lassoPolyline && formMiniMap) {
            try { formMiniMap.removeLayer(lassoPolyline); } catch (e) {}
        }
        lassoPolyline = null;
    }

    async function onTogglePmPublicOutage(checked) {
        tempPubEnabled = Boolean(checked);
        if (!tempPubEnabled) resetMiniMapLassoStatePm();
        if (tempPubEnabled) {
            if (!isFormMiniMapOpen) await togglePmFormMiniMap(true);
            if (!tempCircleCenter && tempZoneType === 'c') {
                const parsed = await parsePmCoordOrShortLink(document.getElementById('pmCoordInput')?.value || '');
                if (parsed) tempCircleCenter = [Number(parsed.lat.toFixed(5)), Number(parsed.lon.toFixed(5))];
            }
        } else if (isMiniMapFullscreen) {
            togglePmMiniMapFullscreen(false);
        }
        renderTempPubPlacesUI();
        updatePmZoneDrawToolbarUI();
        renderFormZoneOverlay();
        if (tempPubEnabled && formMiniMap && formZoneShapeLayer?.getBounds) {
            try { formMiniMap.fitBounds(formZoneShapeLayer.getBounds(), { padding: [24, 24], maxZoom: 16 }); } catch (e) {}
        }
    }

    function setPmZoneDrawSubMode(mode) {
        if (mode !== 'poly_lasso') resetMiniMapLassoStatePm();
        pubDrawSubMode = mode;
        tempZoneType = (mode === 'circle') ? 'c' : 'p';
        if (mode === 'circle' && !tempCircleCenter && tempPolyPts.length >= 3) {
            const c = getZoneCentroidPm({ t: 'p', p: tempPolyPts });
            if (c) tempCircleCenter = [Number(c.lat.toFixed(5)), Number(c.lon.toFixed(5))];
        }
        updatePmZoneDrawToolbarUI();
        renderFormZoneOverlay();
    }

    function onPmCircleRadiusInput(val) {
        tempCircleRadius = Math.max(20, Math.min(20000, parseInt(val, 10) || 300));
        updatePmZoneDrawToolbarUI();
        renderFormZoneOverlay();
    }

    function undoLastPmZonePolyPoint() {
        if (!tempPolyPts.length) return;
        tempPolyPts.pop();
        updatePmZoneDrawToolbarUI();
        renderFormZoneOverlay();
    }

    function clearPmZonePolygon() {
        tempPolyPts = [];
        updatePmZoneDrawToolbarUI();
        renderFormZoneOverlay();
    }

    function bindMiniMapLassoEvents(map) {
        const el = map.getContainer();
        if (!el || el.__pmLassoBound) return;
        el.__pmLassoBound = true;

        const evToLatLng = ev => {
            const rect = el.getBoundingClientRect();
            const clientX = ev.touches?.[0]?.clientX ?? ev.clientX;
            const clientY = ev.touches?.[0]?.clientY ?? ev.clientY;
            return map.containerPointToLatLng([clientX - rect.left, clientY - rect.top]);
        };

        el.addEventListener('pointerdown', ev => {
            if (ev.isPrimary === false) return;
            if (!tempPubEnabled || pubDrawSubMode !== 'poly_lasso') return;
            if (ev.target.closest('.leaflet-control')) return;
            ev.preventDefault(); ev.stopPropagation();
            try { el.setPointerCapture(ev.pointerId); } catch (e) {}
            const ll = evToLatLng(ev);
            isLassoDragging = true;
            lassoRawPts = [[ll.lat, ll.lng]];
            if (lassoPolyline) map.removeLayer(lassoPolyline);
            lassoPolyline = L.polyline(lassoRawPts, { color: '#fb923c', weight: 3.5, dashArray: '6 4' }).addTo(map);
        }, { passive: false });

        el.addEventListener('pointermove', ev => {
            if (ev.isPrimary === false || !isLassoDragging) return;
            ev.preventDefault();
            const ll = evToLatLng(ev);
            const prev = lassoRawPts[lassoRawPts.length - 1];
            if (!prev || map.distance(prev, [ll.lat, ll.lng]) >= 8) {
                lassoRawPts.push([ll.lat, ll.lng]);
                lassoPolyline?.setLatLngs(lassoRawPts);
            }
        }, { passive: false });

        const finishLasso = ev => {
            if (ev.isPrimary === false || !isLassoDragging) return;
            isLassoDragging = false;
            lastLassoFinishMs = Date.now();
            try { el.releasePointerCapture(ev.pointerId); } catch (e) {}
            if (lassoPolyline) { map.removeLayer(lassoPolyline); lassoPolyline = null; }
            if (lassoRawPts.length >= 3) {
                tempZoneType = 'p';
                tempPolyPts = simplifyPolyRdpPm(lassoRawPts, 0.00011);
                if (tempPolyPts.length >= 3) {
                    const cdEl = document.getElementById('pmCoordInput');
                    if (cdEl && !cdEl.value.trim()) {
                        const cen = getZoneCentroidPm({ t: 'p', p: tempPolyPts });
                        if (cen) { cdEl.value = `${cen.lat.toFixed(6)}, ${cen.lon.toFixed(6)}`; syncFormMiniMapMarker(cen.lat, cen.lon, false); }
                    }
                    setPmZoneDrawSubMode('poly_click');
                    safeToast(`✅ ลากตีกรอบเรดาร์สำเร็จ (${tempPolyPts.length} มุม) กดปุ่ม 🔍 ดูดชื่อสถานที่ต่อได้เลย!`);
                    return;
                }
            }
            safeToast('👆 กดค้างแล้วลากวนรอบบริเวณที่ต้องการคลุมให้กว้างขึ้นอีกนิดครับ');
        };
        el.addEventListener('pointerup', finishLasso);
        el.addEventListener('pointercancel', finishLasso);
    }

    function renderZonesOnCalendarEmbeddedMap() {
        if (!calendarMapInstance || typeof L === 'undefined') return;
        if (!calMapZoneLayer) calMapZoneLayer = L.layerGroup().addTo(calendarMapInstance);
        calMapZoneLayer.clearLayers();
        getAllVisibleCalendarItems().forEach(it => {
            if (it.status === 'done' || !it.pub || !it.oz) return;
            const z = it.oz;
            const style = { color: '#e11d48', weight: 2, dashArray: '5 4', fillColor: '#f43f5e', fillOpacity: 0.16 };
            const lyr = z.t === 'c' ? L.circle(z.c, { ...style, radius: z.r }) : L.polygon(z.p, style);
            lyr.bindTooltip(`📡 เขตแจ้งดับไฟ (${safeEscHtml(normPmGrp(it.ownerGroup))}): ${safeEscHtml(it.title)}`, { sticky: true });
            lyr.addTo(calMapZoneLayer);
        });
    }

    function syncFormMiniMapMarker(lat, lon, panTo = true) {
        if (!formMiniMap || typeof L === 'undefined') return;
        if (isNaN(lat) || isNaN(lon)) { if (formMiniMarker) { formMiniMap.removeLayer(formMiniMarker); formMiniMarker = null; } return; }
        if (!formMiniMarker) {
            formMiniMarker = L.marker([lat, lon], { draggable: true }).addTo(formMiniMap);
            formMiniMarker.on('dragend', ev => {
                const ll = ev.target.getLatLng(), cdEl = document.getElementById('pmCoordInput');
                if (cdEl) cdEl.value = `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
                if (tempPubEnabled && tempZoneType === 'c') { tempCircleCenter = [Number(ll.lat.toFixed(5)), Number(ll.lng.toFixed(5))]; renderFormZoneOverlay(); }
            });
        } else formMiniMarker.setLatLng([lat, lon]);
        if (panTo) formMiniMap.setView([lat, lon], Math.max(formMiniMap.getZoom(), 15));
    }

    async function togglePmFormMiniMap(forceOpen) {
        ensurePmOutageZoneUiInjected();
        if (forceOpen === false || forceOpen === 'close_btn') addManualTempPubPlace();
        if (forceOpen === 'close_btn' && isMiniMapFullscreen) return togglePmMiniMapFullscreen(false);
        if (typeof forceOpen === 'undefined' && isFormMiniMapOpen && !isMiniMapFullscreen && window.innerWidth < 768) {
            return togglePmMiniMapFullscreen(true);
        }
        const wrap = document.getElementById('pmFormMiniMapWrap'); if (!wrap) return;
        isFormMiniMapOpen = forceOpen === 'inline_only'
            ? true
            : (typeof forceOpen === 'boolean' ? forceOpen : (forceOpen === 'close_btn' ? false : !isFormMiniMapOpen));
        const reqSeq = ++miniMapSyncSeq;
        if ((!isFormMiniMapOpen || forceOpen === 'inline_only') && isMiniMapFullscreen) togglePmMiniMapFullscreen(false);
        wrap.classList.toggle('hidden', !isFormMiniMapOpen);
        if (!isFormMiniMapOpen) { resetMiniMapLassoStatePm(); syncFormMiniMapMarker(NaN, NaN, false); return; }
        if (window.innerWidth < 768 && forceOpen !== 'inline_only') {
            togglePmMiniMapFullscreen(true);
        }
        updatePmZoneDrawToolbarUI();
        if (!(await ensureLeafletReady()) || typeof L === 'undefined' || !isFormMiniMapOpen || reqSeq !== miniMapSyncSeq) return;
        if (!formMiniMap) {
            const kc = window.lastKnownTechCoords;
            const kcLat = parseFloat(kc?.lat), kcLon = parseFloat(kc?.lon ?? kc?.lng);
            const defCenter = (!isNaN(kcLat) && !isNaN(kcLon) && Math.abs(kcLat) > 0.1) ? [kcLat, kcLon] : [13.1361, 101.0322];
            formMiniMap = L.map('pmFormMiniLeafletMap').setView(defCenter, 14);
            const gHyb = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 20, attribution: '© Google Maps' }).addTo(formMiniMap);
            const gStr = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom: 20, attribution: '© Google Maps' });
            L.control.layers({ '🛰️ ดาวเทียม': gHyb, '🗺️ ถนน': gStr }, null, { position: 'topright' }).addTo(formMiniMap);
            bindMiniMapLassoEvents(formMiniMap);
            formMiniMap.on('zoomstart', () => {
                if (formMiniZoomAnimTimer) clearTimeout(formMiniZoomAnimTimer);
                document.getElementById('pmFormMiniLeafletMap')?.classList.add('pm-zoom-animating');
            });
            formMiniMap.on('zoomend', () => {
                syncFormMiniMapScadaZoomClasses();
                formMiniZoomAnimTimer = setTimeout(() => {
                    const mEl = document.getElementById('pmFormMiniLeafletMap');
                    mEl?.classList.remove('pm-zoom-animating');
                    if (mEl && !mEl.classList.contains('pm-hide-scada-labels')) {
                        refreshFormMiniMapTooltipPositionsPm();
                    }
                }, 80);
            });
            syncFormMiniMapScadaZoomClasses();
            if (typeof ResizeObserver !== 'undefined') {
                new ResizeObserver(() => { try { formMiniMap?.invalidateSize({ pan: false }); } catch (e) {} }).observe(formMiniMap.getContainer());
            }

            formMiniMap.on('click', e => {
                if (!e.latlng || (Date.now() - lastLassoFinishMs < 350)) return;
                const la = Number(e.latlng.lat.toFixed(6)), lo = Number(e.latlng.lng.toFixed(6));
                const cdEl = document.getElementById('pmCoordInput');
                if (tempPubEnabled && pubDrawSubMode === 'poly_lasso') return;
                if (tempPubEnabled && pubDrawSubMode === 'poly_click') {
                    if (tempPolyPts.length >= 30) { safeToast('⚠️ ปักมุมได้สูงสุด 30 จุด'); return; }
                    tempZoneType = 'p';
                    tempPolyPts.push([Number(la.toFixed(5)), Number(lo.toFixed(5))]);
                    if (cdEl && !cdEl.value.trim()) { cdEl.value = `${la.toFixed(6)}, ${lo.toFixed(6)}`; syncFormMiniMapMarker(la, lo, false); }
                    updatePmZoneDrawToolbarUI();
                    renderFormZoneOverlay();
                    return;
                }
                if (cdEl) cdEl.value = `${la.toFixed(6)}, ${lo.toFixed(6)}`;
                syncFormMiniMapMarker(la, lo, false);
                if (tempPubEnabled && tempZoneType === 'c') {
                    tempCircleCenter = [Number(la.toFixed(5)), Number(lo.toFixed(5))];
                    renderFormZoneOverlay();
                } else if (isMiniMapFullscreen && window.innerWidth < 768 && isPmMiniMapAutoCollapseOnMobile && !tempPubEnabled) {
                    setTimeout(() => togglePmMiniMapFullscreen(false), 180);
                }
            });
        }
        updatePmZoneDrawToolbarUI();
        requestAnimationFrame(() => formMiniMap?.invalidateSize());
        setTimeout(async () => {
            if (!isFormMiniMapOpen || reqSeq !== miniMapSyncSeq || !formMiniMap) return;
            formMiniMap.invalidateSize();
            const parsed = await parsePmCoordOrShortLink(document.getElementById('pmCoordInput')?.value || '');
            if (!isFormMiniMapOpen || reqSeq !== miniMapSyncSeq) return;
            if (parsed) {
                syncFormMiniMapMarker(parsed.lat, parsed.lon, !tempPubEnabled);
                if (tempPubEnabled && tempZoneType === 'c' && !tempCircleCenter) tempCircleCenter = [Number(parsed.lat.toFixed(5)), Number(parsed.lon.toFixed(5))];
            } else syncFormMiniMapMarker(NaN, NaN, false);
            renderScadaPinsOnFormMiniMap();
            renderScadaChainHighlightOnFormMiniMap();
            renderFormZoneOverlay();
            if (tempPubEnabled && formZoneShapeLayer?.getBounds) {
                try { formMiniMap.fitBounds(formZoneShapeLayer.getBounds(), { padding: [24, 24], maxZoom: 16 }); } catch (e) {}
            } else if (!parsed) {
                const branchPins = getVisibleBranchScadaPinsPm().filter(p => !isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)));
                if (branchPins.length > 0) {
                    try { formMiniMap.fitBounds(L.latLngBounds(branchPins.map(p => [Number(p.lat), Number(p.lon)])), { padding: [28, 28], maxZoom: 15 }); } catch (e) {}
                }
            }
            setTimeout(() => formMiniMap?.invalidateSize(), 180);
        }, 100);
    }

    async function onPmCoordTextManualInput(rawVal) {
        autoPulledCoordPinId = '';
        const reqSeq = ++miniMapSyncSeq, p = await parsePmCoordOrShortLink(rawVal);
        if (reqSeq !== miniMapSyncSeq) return;
        if (p && tempZoneType === 'c') tempCircleCenter = [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5))];
        if (!isFormMiniMapOpen || !formMiniMap) return;
        if (p) {
            syncFormMiniMapMarker(p.lat, p.lon, true);
            if (tempPubEnabled) renderFormZoneOverlay();
        } else syncFormMiniMapMarker(NaN, NaN, false);
    }

    function onPmScadaEquipPick(pinId) {
        if (!pinId) return;
        try {
            const visiblePins = getVisibleBranchScadaPinsPm();
            const target = visiblePins.find(p => p?.id === pinId);
            if (!target) return;
            const volt = classifyScadaPinVoltagePm(target);
            setFormMiniMapPickTarget(volt);
            appendDeviceCodeToPmChain(volt, getScadaPinPreferredCodePm(target, visiblePins), target);
            safeToast(`⚡ ดึงพิกัดหมุดจาก "${target.name}" เข้าระบบ ${volt} แล้ว`);
        } catch (e) {}
    }

    function fillPmCurrentMobileGps() {
        const coordEl = document.getElementById('pmCoordInput');
        if (!navigator.geolocation) { safeToast('⚠️ เบราว์เซอร์ไม่รองรับ GPS'); return; }
        safeToast('⏳ กำลังดึงพิกัดมือถือปัจจุบัน...');
        navigator.geolocation.getCurrentPosition(
            pos => {
                const la = Number(pos.coords.latitude.toFixed(6)), lo = Number(pos.coords.longitude.toFixed(6));
                if (coordEl) coordEl.value = `${la.toFixed(6)}, ${lo.toFixed(6)}`;
                if (tempZoneType === 'c') tempCircleCenter = [Number(la.toFixed(5)), Number(lo.toFixed(5))];
                if (isFormMiniMapOpen) { syncFormMiniMapMarker(la, lo, true); renderFormZoneOverlay(); }
                safeToast(`📍 ดึงพิกัดสำเร็จ (${la.toFixed(6)}, ${lo.toFixed(6)})`);
            },
            () => {
                const kc = window.lastKnownTechCoords;
                const kcLat = parseFloat(kc?.lat), kcLon = parseFloat(kc?.lon ?? kc?.lng);
                if (!isNaN(kcLat) && !isNaN(kcLon) && coordEl) {
                    const la = Number(kcLat.toFixed(6)), lo = Number(kcLon.toFixed(6));
                    coordEl.value = `${la.toFixed(6)}, ${lo.toFixed(6)}`;
                    if (tempZoneType === 'c') tempCircleCenter = [Number(la.toFixed(5)), Number(lo.toFixed(5))];
                    if (isFormMiniMapOpen) { syncFormMiniMapMarker(la, lo, true); renderFormZoneOverlay(); }
                    safeToast('📍 ใช้พิกัดล่าสุดของเครื่อง');
                } else safeToast('❌ ไม่สามารถดึงพิกัดได้ กรุณาเปิด Location ในเครื่อง');
            },
            { enableHighAccuracy: true, timeout: 8000 }
        );
    }

    async function parsePmCoordOrShortLink(rawStr) {
        const txt = String(rawStr || '').trim(); if (!txt) return null;
        let pair = null;
        const m3d = txt.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/i);
        const mAt = !m3d ? txt.match(/@(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/) : null;
        const mQ = (!m3d && !mAt) ? txt.match(/[?&](?:q|ll|destination|query|center)=(-?\d+\.\d+)\s*(?:,|%2C)\s*(-?\d+\.\d+)/i) : null;
        if (m3d) pair = { lat: m3d[1], lon: m3d[2] }; else if (mAt) pair = { lat: mAt[1], lon: mAt[2] }; else if (mQ) pair = { lat: mQ[1], lon: mQ[2] };
        if (!pair && typeof window.deepParseCoords === 'function') { try { pair = window.deepParseCoords(txt, false); } catch (e) {} }
        if (!pair && /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(txt) && typeof window.resolveGoogleShortLinkUniversal === 'function') {
            try { pair = await window.resolveGoogleShortLinkUniversal(txt); } catch (e) { pair = null; }
        }
        if (!pair && !/^https?:\/\//i.test(txt)) {
            const direct = txt.match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/), nums = !direct ? txt.match(/-?\d+\.\d+/g) : null;
            if (direct) pair = { lat: direct[1], lon: direct[2] }; else if (nums?.length >= 2) pair = { lat: nums[0], lon: nums[1] };
        }
        if (!pair) return null;
        return normalizeValidPmLatLonPairSync(pair.lat, pair.lon);
    }

    function openPmPlanFormModal(planId = null, presetDate = null, presetLat = null, presetLon = null, presetScadaPinId = null) {
        if (!canManagePmSchedule()) { safeToast('🔒 กรุณาเข้าสู่ระบบด้วยสิทธิ์แอดมินหรือผู้ใช้งานทั่วไปเพื่อแก้ไขแผนงาน'); return; }
        if (!planId && !requirePmTargetBranchForAdmin('เพิ่มหมุดแผนงานบำรุงรักษาใหม่')) return;
        injectPmModalsDOM(); ensurePmOutageZoneUiInjected(); loadPmPlansFromStorage(); editingPlanId = planId || null;
        const modal = document.getElementById('pmPlanFormModal'), titleHdr = document.getElementById('pmPlanFormTitle'), delBtn = document.getElementById('pmDeleteBtnInModal'), modeSel = document.getElementById('pmAlertModeSelect');
        if (!modal) return;
        syncFormMiniMapMarker(NaN, NaN, false);
        sessionModalUploadedIds = [];
        autoPulledCoordPinId = '';
        setFormMiniMapPickTarget('22kV');
        resetMiniMapLassoStatePm();
        tempPubEnabled = false; tempZoneType = 'c'; tempCircleCenter = null; tempCircleRadius = 300; tempPolyPts = []; pubDrawSubMode = 'circle';
        tempPubPlacesList = [];
        tempPubLiveState = ''; tempPubLiveEta = ''; tempPubLiveAt = ''; tempPubLiveNote = '';
        const quickAddInp = document.getElementById('pmMapQuickPlaceAddInput');
        if (quickAddInp) quickAddInp.value = '';
        let shouldOpenMiniMap = false;

        if (editingPlanId) {
            const target = pmPlans.find(p => p.id === editingPlanId && !p.pmDeleted); if (!target) { editingPlanId = null; return; }
            const targetGrp = normPmGrp(target.ownerGroup || getActivePmGroup());
            if (titleHdr) titleHdr.textContent = `✏️ แก้ไขแผนงาน / รูปภาพ / เรดาร์ (${targetGrp})`;
            populatePmScadaPinPicker(target.linkedPinId || '', targetGrp); selectPmFormPinColor(target.pinColor || 'auto');
            selectPmSwitchingStatus(target.switchingStatus || '', false);
            selectPmSiteNotifyStatus(target.siteNotifyStatus || '', false);
            document.getElementById('pmTitleInput').value = target.title || ''; document.getElementById('pmCategorySelect').value = target.category || 'scada';
            document.getElementById('pmDateInput').value = normalizePmDateIso(target.date) || getTodayIso(); document.getElementById('pmTimeSlotInput').value = target.timeSlot || '09.00-12.00';
            const editRtEl = document.getElementById('pmRestoredTimeInput');
            if (editRtEl) editRtEl.value = normalizePmEtaTimeText(target.restoredTime) || '';
            document.getElementById('pmNotifyBeforeSelect').value = String(target.notifyDaysBefore ?? 3); document.getElementById('pmRepeatMonthsSelect').value = String(target.repeatMonths ?? 0);
            tempFormCustomTimes = normalizeCustomTimesArray(target.customAlertTimes || []);
            const effMode = target.alertMode || (tempFormCustomTimes.length > 0 ? 'both' : 'standard');
            if (modeSel) modeSel.value = effMode; onPmAlertModeChange(effMode);
            originalEditingPhotoIds = normalizePmPhotoIds(target);
            tempFormPhotoIds = [...originalEditingPhotoIds];
            renderPmModalPhotoPreviews();
            const parsedChains = getPlanEquipChains(target);
            let initGroups22 = [...parsedChains.groups22];
            let initGroups115 = [...parsedChains.groups115];
            if (!initGroups22.length && !initGroups115.length && parsedChains.legacyOnly) {
                if (/115/.test(parsedChains.legacyOnly)) initGroups115 = [{ circuit: target.feeder || '', devices: [parsedChains.legacyOnly] }];
                else initGroups22 = [{ circuit: target.feeder || '', devices: [parsedChains.legacyOnly] }];
            } else if (!initGroups22.length && !initGroups115.length && target.feeder) {
                const rawCircuits = String(target.feeder).split(/\s*[,;|]\s*/).map(s => s.trim()).filter(Boolean);
                rawCircuits.forEach(c => {
                    if (/115/.test(c)) initGroups115.push({ circuit: c, devices: [] });
                    else initGroups22.push({ circuit: c, devices: [] });
                });
            }
            activeEquipGroupIdxByVolt = { '22kV': 0, '115kV': 0 };
            tempEquipGroups22kV = hydrateDraftGroupsFromCleanGroupsPm(initGroups22);
            tempEquipGroups115kV = hydrateDraftGroupsFromCleanGroupsPm(initGroups115);
            document.getElementById('pmFeederInput').value = target.feeder || '';
            setFormMiniMapPickTarget('22kV', 0);
            renderPmEquipChainRows('22kV');
            renderPmEquipChainRows('115kV');
            const hasC = !isNaN(parseFloat(target.lat)) && !isNaN(parseFloat(target.lon));
            document.getElementById('pmCoordInput').value = hasC ? `${Number(target.lat).toFixed(6)}, ${Number(target.lon).toFixed(6)}` : (target.gpsLink || '');
            document.getElementById('pmNoteInput').value = target.note || ''; delBtn?.classList.remove('hidden');

            const savedOz = normalizePmOutageZone(target.oz);
            tempPubEnabled = Boolean(target.pub && savedOz);
            const pubNoteEl = document.getElementById('pmPubOutageNoteInput');
            if (pubNoteEl) pubNoteEl.value = target.pubNote || '';
            tempPubLiveState = target.pubLiveState || '';
            tempPubLiveEta = target.pubLiveEta || '';
            tempPubLiveAt = target.pubLiveAt || '';
            tempPubLiveNote = target.pubLiveNote || '';
            const formEtaEl = document.getElementById('pmFormLiveEtaInput');
            const formLiveNoteEl = document.getElementById('pmFormLiveNoteInput');
            if (formEtaEl) formEtaEl.value = tempPubLiveEta;
            if (formLiveNoteEl) formLiveNoteEl.value = tempPubLiveNote;
            onFormLiveRadarStateChange(tempPubLiveState);
            if (savedOz) {
                if (savedOz.t === 'c') { tempZoneType = 'c'; pubDrawSubMode = 'circle'; tempCircleCenter = [...savedOz.c]; tempCircleRadius = savedOz.r; }
                else if (savedOz.t === 'p') { tempZoneType = 'p'; pubDrawSubMode = 'poly_click'; tempPolyPts = savedOz.p.map(pt => [...pt]); }
            }
            tempPubPlacesList = parsePlacesTextToList(target.pubPlaces || '');
            renderTempPubPlacesUI();
            shouldOpenMiniMap = (window.innerWidth >= 1024) || tempPubEnabled || (hasC && isFormMiniMapOpen);
        } else {
            const activeGrp = getActivePmGroup();
            if (titleHdr) titleHdr.textContent = (presetLat != null && presetLon != null) ? `📍 ปักหมุดแผนงานใหม่ (${activeGrp})` : `➕ เพิ่มหมุดแผนงานบำรุงรักษาใหม่ (${activeGrp})`;
            populatePmScadaPinPicker(presetScadaPinId || '', activeGrp); selectPmFormPinColor('auto');
            selectPmSwitchingStatus('', false);
            selectPmSiteNotifyStatus('', false);
            document.getElementById('pmTitleInput').value = ''; document.getElementById('pmCategorySelect').value = presetScadaPinId ? 'scada' : 'tree';
            document.getElementById('pmDateInput').value = normalizePmDateIso(presetDate) || normalizePmDateIso(selectedDateIso) || getTodayIso(); document.getElementById('pmTimeSlotInput').value = '09.00-12.00';
            const newRtEl = document.getElementById('pmRestoredTimeInput');
            if (newRtEl) newRtEl.value = '';
            document.getElementById('pmNotifyBeforeSelect').value = '3'; document.getElementById('pmRepeatMonthsSelect').value = '0';
            tempFormCustomTimes = []; if (modeSel) modeSel.value = 'standard'; onPmAlertModeChange('standard');
            originalEditingPhotoIds = []; tempFormPhotoIds = [];
            renderPmModalPhotoPreviews();
            activeEquipGroupIdxByVolt = { '22kV': 0, '115kV': 0 };
            tempEquipGroups22kV = [makeEmptyPmEquipDraftGroup()];
            tempEquipGroups115kV = [makeEmptyPmEquipDraftGroup()];
            document.getElementById('pmEquipCodeInput').value = ''; document.getElementById('pmFeederInput').value = '';
            setFormMiniMapPickTarget('22kV', 0);
            renderPmEquipChainRows('22kV');
            renderPmEquipChainRows('115kV');
            document.getElementById('pmCoordInput').value = (presetLat != null && presetLon != null) ? `${Number(presetLat).toFixed(6)}, ${Number(presetLon).toFixed(6)}` : '';
            document.getElementById('pmNoteInput').value = ''; delBtn?.classList.add('hidden');
            const pubNoteEl = document.getElementById('pmPubOutageNoteInput');
            if (pubNoteEl) pubNoteEl.value = '';
            const formEtaEl = document.getElementById('pmFormLiveEtaInput');
            const formLiveNoteEl = document.getElementById('pmFormLiveNoteInput');
            if (formEtaEl) formEtaEl.value = '';
            if (formLiveNoteEl) formLiveNoteEl.value = '';
            onFormLiveRadarStateChange('');
            if (presetLat != null && presetLon != null) tempCircleCenter = [Number(Number(presetLat).toFixed(5)), Number(Number(presetLon).toFixed(5))];
            tempPubPlacesList = [];
            renderTempPubPlacesUI();
            if (presetScadaPinId) onPmScadaEquipPick(presetScadaPinId);
            if (presetLat == null && presetLon == null && !presetScadaPinId) {
                const restoredDraftOk = restorePmPlanFormDraftIfAvailable(activeGrp, presetDate);
                if (restoredDraftOk) {
                    shouldOpenMiniMap = (window.innerWidth >= 1024) || tempPubEnabled || Boolean((document.getElementById('pmCoordInput')?.value || '').trim());
                } else {
                    shouldOpenMiniMap = (window.innerWidth >= 1024);
                }
            } else {
                hidePmPlanDraftRestoredBar();
                shouldOpenMiniMap = (window.innerWidth >= 1024) || (presetLat != null && presetLon != null);
            }
        }
        if (editingPlanId) hidePmPlanDraftRestoredBar();
        bindPmPlanFormDraftListenersOnce();
        updatePmZoneDrawToolbarUI();
        updatePmZoneConflictAlertUI();
        modal.classList.remove('hidden');
        window.evaluatePmDraftSafetyImpact?.(false);
        const scrollBody = document.getElementById('pmPlanFormScrollBody');
        if (scrollBody) scrollBody.scrollTop = 0;
        autoResizePmNoteInput();
        setTimeout(() => autoResizePmNoteInput(), 60);
        togglePmFormMiniMap(shouldOpenMiniMap ? 'inline_only' : false);
        if (!editingPlanId || window.innerWidth >= 768) {
            setTimeout(() => document.getElementById('pmTitleInput')?.focus(), 80);
        }
    }

    const PM_PLAN_FORM_DRAFT_KEY = 'elec_pm_plan_unsaved_draft_v1';
    const PM_PLAN_FORM_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    let pmPlanDraftSaveTimer = null;
    let isRestoringPmPlanDraft = false;

    function hidePmPlanDraftRestoredBar() {
        const bar = document.getElementById('pmPlanDraftRestoredBar');
        if (bar) {
            bar.classList.add('hidden');
            bar.classList.remove('flex');
        }
    }

    function showPmPlanDraftRestoredBar() {
        const bar = document.getElementById('pmPlanDraftRestoredBar');
        if (bar) {
            bar.classList.remove('hidden');
            bar.classList.add('flex');
        }
    }

    function readPmPlanFormDraftMap() {
        try {
            const parsed = JSON.parse(rawGet(PM_PLAN_FORM_DRAFT_KEY) || '{}');
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
            const now = Date.now();
            const clean = {};
            Object.keys(parsed).forEach(k => {
                const entry = parsed[k];
                if (entry && typeof entry === 'object' && Number(entry.savedAt) > 0 && (now - Number(entry.savedAt)) <= PM_PLAN_FORM_DRAFT_TTL_MS) {
                    clean[k] = entry;
                }
            });
            return clean;
        } catch (e) {
            return {};
        }
    }

    function collectCurrentPmPlanFormDraftSnapshot() {
        if (editingPlanId) return null;
        const modal = document.getElementById('pmPlanFormModal');
        if (!modal || modal.classList.contains('hidden')) return null;
        const title = (document.getElementById('pmTitleInput')?.value || '').trim();
        const category = document.getElementById('pmCategorySelect')?.value || 'tree';
        const pinColor = document.getElementById('pmPinColorInput')?.value || 'auto';
        const switchingStatus = normalizePmPrepStatus(document.getElementById('pmSwitchingStatusInput')?.value || '');
        const siteNotifyStatus = normalizePmPrepStatus(document.getElementById('pmSiteNotifyStatusInput')?.value || '');
        const dateVal = normalizePmDateIso(document.getElementById('pmDateInput')?.value || '');
        const timeSlot = (document.getElementById('pmTimeSlotInput')?.value || '').trim();
        const restoredTime = (document.getElementById('pmRestoredTimeInput')?.value || '').trim();
        const notifyDaysBefore = document.getElementById('pmNotifyBeforeSelect')?.value || '3';
        const repeatMonths = document.getElementById('pmRepeatMonthsSelect')?.value || '0';
        const alertMode = document.getElementById('pmAlertModeSelect')?.value || 'standard';
        const customAlertTimes = normalizeCustomTimesArray(tempFormCustomTimes);
        const equipGroups22kV = collectCleanPmEquipGroups('22kV');
        const equipGroups115kV = collectCleanPmEquipGroups('115kV');
        const coordText = (document.getElementById('pmCoordInput')?.value || '').trim();
        const note = (document.getElementById('pmNoteInput')?.value || '').trim();
        const pubNote = (document.getElementById('pmPubOutageNoteInput')?.value || '').trim();
        const pubPlaces = parsePlacesTextToList(document.getElementById('pmPubOutagePlacesInput')?.value ?? tempPubPlacesList.join(', ')).join(', ');
        let draftOz = null;
        if (tempZoneType === 'c' && Array.isArray(tempCircleCenter) && tempCircleCenter.length === 2) {
            draftOz = normalizePmOutageZone({ t: 'c', c: tempCircleCenter, r: tempCircleRadius });
        } else if (tempZoneType === 'p' && Array.isArray(tempPolyPts) && tempPolyPts.length >= 3) {
            draftOz = normalizePmOutageZone({ t: 'p', p: tempPolyPts });
        }
        const hasMeaningfulInput = Boolean(
            title || note || pubNote || pubPlaces || coordText || restoredTime ||
            switchingStatus || siteNotifyStatus || equipGroups22kV.length || equipGroups115kV.length ||
            tempPubEnabled || draftOz || (timeSlot && timeSlot !== '09.00-12.00')
        );
        if (!hasMeaningfulInput) return null;
        return {
            savedAt: Date.now(),
            title,
            category,
            pinColor,
            switchingStatus,
            siteNotifyStatus,
            date: dateVal,
            timeSlot: timeSlot || '09.00-12.00',
            restoredTime,
            notifyDaysBefore,
            repeatMonths,
            alertMode,
            customAlertTimes,
            equipGroups22kV,
            equipGroups115kV,
            coordText,
            note,
            pubEnabled: Boolean(tempPubEnabled),
            pubNote,
            pubPlaces,
            oz: draftOz
        };
    }

    function saveCurrentPmPlanFormDraftNow() {
        if (editingPlanId || isRestoringPmPlanDraft) return;
        const grp = normPmGrp(getActivePmGroup());
        const snap = collectCurrentPmPlanFormDraftSnapshot();
        const map = readPmPlanFormDraftMap();
        if (!snap) {
            if (map[grp]) {
                delete map[grp];
                rawSet(PM_PLAN_FORM_DRAFT_KEY, JSON.stringify(map));
            }
            return;
        }
        map[grp] = snap;
        rawSet(PM_PLAN_FORM_DRAFT_KEY, JSON.stringify(map));
    }

    function schedulePmPlanFormDraftSave() {
        if (editingPlanId || isRestoringPmPlanDraft) return;
        if (pmPlanDraftSaveTimer) clearTimeout(pmPlanDraftSaveTimer);
        pmPlanDraftSaveTimer = setTimeout(saveCurrentPmPlanFormDraftNow, 220);
    }

    function clearCurrentPmPlanFormDraft(resetUiFields = false) {
        if (pmPlanDraftSaveTimer) { clearTimeout(pmPlanDraftSaveTimer); pmPlanDraftSaveTimer = null; }
        const grp = normPmGrp(getActivePmGroup());
        const map = readPmPlanFormDraftMap();
        if (map[grp]) {
            delete map[grp];
            rawSet(PM_PLAN_FORM_DRAFT_KEY, JSON.stringify(map));
        }
        hidePmPlanDraftRestoredBar();
        if (resetUiFields && !editingPlanId) {
            openPmPlanFormModal(null, selectedDateIso || getTodayIso());
            safeToast('🧹 ล้างข้อมูลร่างแผนงานเรียบร้อยแล้ว');
        }
    }

    function restorePmPlanFormDraftIfAvailable(activeGrp, presetDate = null) {
        const grp = normPmGrp(activeGrp || getActivePmGroup());
        const map = readPmPlanFormDraftMap();
        const d = map[grp];
        if (!d || typeof d !== 'object') {
            hidePmPlanDraftRestoredBar();
            return false;
        }
        isRestoringPmPlanDraft = true;
        try {
            if (document.getElementById('pmTitleInput')) document.getElementById('pmTitleInput').value = d.title || '';
            if (document.getElementById('pmCategorySelect') && d.category) document.getElementById('pmCategorySelect').value = d.category;
            selectPmFormPinColor(d.pinColor || 'auto');
            selectPmSwitchingStatus(d.switchingStatus || '', false);
            selectPmSiteNotifyStatus(d.siteNotifyStatus || '', false);
            const targetDate = normalizePmDateIso(presetDate) || normalizePmDateIso(d.date) || normalizePmDateIso(selectedDateIso) || getTodayIso();
            if (document.getElementById('pmDateInput')) document.getElementById('pmDateInput').value = targetDate;
            if (document.getElementById('pmTimeSlotInput')) document.getElementById('pmTimeSlotInput').value = d.timeSlot || '09.00-12.00';
            if (document.getElementById('pmRestoredTimeInput')) document.getElementById('pmRestoredTimeInput').value = d.restoredTime || '';
            if (document.getElementById('pmNotifyBeforeSelect')) document.getElementById('pmNotifyBeforeSelect').value = String(d.notifyDaysBefore ?? '3');
            if (document.getElementById('pmRepeatMonthsSelect')) document.getElementById('pmRepeatMonthsSelect').value = String(d.repeatMonths ?? '0');
            tempFormCustomTimes = normalizeCustomTimesArray(d.customAlertTimes || []);
            const modeSel = document.getElementById('pmAlertModeSelect');
            const effMode = d.alertMode || 'standard';
            if (modeSel) modeSel.value = effMode;
            onPmAlertModeChange(effMode);
            if (Array.isArray(d.equipGroups22kV) && d.equipGroups22kV.length) {
                tempEquipGroups22kV = hydrateDraftGroupsFromCleanGroupsPm(d.equipGroups22kV);
                renderPmEquipChainRows('22kV');
            }
            if (Array.isArray(d.equipGroups115kV) && d.equipGroups115kV.length) {
                tempEquipGroups115kV = hydrateDraftGroupsFromCleanGroupsPm(d.equipGroups115kV);
                renderPmEquipChainRows('115kV');
            }
            if (document.getElementById('pmCoordInput')) document.getElementById('pmCoordInput').value = d.coordText || '';
            if (document.getElementById('pmNoteInput')) document.getElementById('pmNoteInput').value = d.note || '';
            if (document.getElementById('pmPubOutageNoteInput')) document.getElementById('pmPubOutageNoteInput').value = d.pubNote || '';
            const savedOz = normalizePmOutageZone(d.oz);
            tempPubEnabled = Boolean(d.pubEnabled);
            if (savedOz) {
                if (savedOz.t === 'c') { tempZoneType = 'c'; pubDrawSubMode = 'circle'; tempCircleCenter = [...savedOz.c]; tempCircleRadius = savedOz.r; }
                else if (savedOz.t === 'p') { tempZoneType = 'p'; pubDrawSubMode = 'poly_click'; tempPolyPts = savedOz.p.map(pt => [...pt]); }
            }
            tempPubPlacesList = parsePlacesTextToList(d.pubPlaces || '');
            renderTempPubPlacesUI();
            showPmPlanDraftRestoredBar();
            return true;
        } finally {
            isRestoringPmPlanDraft = false;
        }
    }

    function bindPmPlanFormDraftListenersOnce() {
        const modal = document.getElementById('pmPlanFormModal');
        if (!modal || modal.dataset.pmDraftBound === '1') return;
        modal.dataset.pmDraftBound = '1';
        modal.addEventListener('input', () => schedulePmPlanFormDraftSave());
        modal.addEventListener('change', () => schedulePmPlanFormDraftSave());
        modal.addEventListener('click', (ev) => {
            if (ev.target && ev.target.closest && ev.target.closest('button')) {
                schedulePmPlanFormDraftSave();
            }
        });
    }

    function autoResizePmNoteInput(targetEl) {
        const el = targetEl || document.getElementById('pmNoteInput');
        if (!el) return;
        el.style.height = 'auto';
        const nextH = Math.max(120, Math.min(360, (el.scrollHeight || 120) + 4));
        el.style.height = `${nextH}px`;
    }

    function ensurePmNoteVisibleOnFocus(targetEl) {
        const el = targetEl || document.getElementById('pmNoteInput');
        if (!el) return;
        autoResizePmNoteInput(el);
        setTimeout(() => {
            try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        }, 220);
    }

    function startPmNoteVoiceInput() {
        const inp = document.getElementById('pmNoteInput');
        if (!inp) return;
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) { safeToast('⚠️ เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง'); inp.focus(); return; }
        try {
            const rec = new SR();
            rec.lang = 'th-TH';
            rec.interimResults = false;
            rec.maxAlternatives = 1;
            rec.onstart = () => safeToast('🎙️ กำลังฟัง... พูดชื่อผู้รับผิดชอบหรือรายละเอียดงานได้เลยครับ');
            rec.onresult = ev => {
                const spoken = String(ev?.results?.[0]?.[0]?.transcript || '').trim();
                if (!spoken) return;
                const prev = String(inp.value || '').trim();
                inp.value = prev ? `${prev}\n${spoken}` : spoken;
                autoResizePmNoteInput(inp);
                inp.focus();
                safeToast('✅ เพิ่มข้อความรายละเอียดงานเรียบร้อยแล้ว');
            };
            rec.onerror = () => safeToast('⚠️ ไม่ได้ยินเสียงพูด กรุณาลองใหม่อีกครั้ง');
            rec.start();
        } catch (e) {
            inp.focus();
        }
    }

    function closePmPlanFormModal(skipOrphanClean = false, keepAnnounceOpen = false) {
        if (!skipOrphanClean && !editingPlanId) {
            saveCurrentPmPlanFormDraftNow();
        }
        const targetOwnerGrp = getEditingOrActivePmGroup();
        const quickAddInp = document.getElementById('pmMapQuickPlaceAddInput');
        if (quickAddInp) quickAddInp.value = '';
        if (!skipOrphanClean && sessionModalUploadedIds.length > 0) {
            const orphans = sessionModalUploadedIds.filter(id => !originalEditingPhotoIds.includes(id));
            sessionModalUploadedIds = [];
            if (orphans.length > 0) trashUnusedPmPhotoIdsInBackground(orphans, targetOwnerGrp);
        } else {
            sessionModalUploadedIds = [];
        }
        editingPlanId = null; tempFormPhotoIds = []; originalEditingPhotoIds = [];
        activeEquipGroupIdxByVolt = { '22kV': 0, '115kV': 0 };
        tempEquipGroups22kV = [makeEmptyPmEquipDraftGroup()]; tempEquipGroups115kV = [makeEmptyPmEquipDraftGroup()]; autoPulledCoordPinId = '';
        tempPubEnabled = false; tempPubPlacesList = [];
        tempPubLiveState = ''; tempPubLiveEta = ''; tempPubLiveAt = ''; tempPubLiveNote = '';
        if (!keepAnnounceOpen) closePmPublicAnnounceModal();
        resetMiniMapLassoStatePm();
        if (isMiniMapFullscreen) togglePmMiniMapFullscreen(false);
        togglePmFormMiniMap(false);
        document.getElementById('pmPlanFormModal')?.classList.add('hidden');
    }

    async function savePmPlanFromModal(opts = {}) {
        const saveOpts = (opts && typeof opts === 'object') ? opts : {};
        if (!canManagePmSchedule()) return null;
        if (!editingPlanId && !requirePmTargetBranchForAdmin('บันทึกหมุดแผนงานใหม่')) return null;
        if (isUploadingModalPhotos) { safeToast('⏳ กรุณารออัปโหลดรูปภาพให้เสร็จก่อนกดบันทึกครับ'); return null; }
        addManualTempPubPlace();
        const title = (document.getElementById('pmTitleInput')?.value || '').trim(), category = document.getElementById('pmCategorySelect')?.value || 'scada';
        const pinColor = document.getElementById('pmPinColorInput')?.value || 'auto';
        const switchingStatus = normalizePmPrepStatus(document.getElementById('pmSwitchingStatusInput')?.value || '');
        const siteNotifyStatus = normalizePmPrepStatus(document.getElementById('pmSiteNotifyStatusInput')?.value || '');
        const dateVal = normalizePmDateIso(document.getElementById('pmDateInput')?.value || '');
        const timeSlot = (document.getElementById('pmTimeSlotInput')?.value || '').trim() || '09.00-12.00';
        const notifyDaysBefore = parseInt(document.getElementById('pmNotifyBeforeSelect')?.value || '3', 10), repeatMonths = parseInt(document.getElementById('pmRepeatMonthsSelect')?.value || '0', 10);
        const alertMode = document.getElementById('pmAlertModeSelect')?.value || 'standard', rawLinkedPinId = (document.getElementById('pmScadaPinPicker')?.value || '').trim();
        const equipGroups22kV = collectCleanPmEquipGroups('22kV');
        const equipGroups115kV = collectCleanPmEquipGroups('115kV');
        const equipChain22kV = flattenDevicesFromPmGroups(equipGroups22kV);
        const equipChain115kV = flattenDevicesFromPmGroups(equipGroups115kV);
        const txt22 = equipGroups22kV.length ? `ระบบ22kV ${equipGroups22kV.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean).join(' ; ')}` : '';
        const txt115 = equipGroups115kV.length ? `ระบบ115kV ${equipGroups115kV.map((g, i) => formatPmCircuitGroupLine(g, i + 1)).filter(Boolean).join(' ; ')}` : '';
        const derivedEqCode = [txt22, txt115].filter(Boolean).join(' | ');
        const equipCode = derivedEqCode || (document.getElementById('pmEquipCodeInput')?.value || '').trim();
        const groupFeeders = collectUniqueCircuitsFromPmGroups(equipGroups22kV, equipGroups115kV).join(', ');
        const feeder = groupFeeders || (document.getElementById('pmFeederInput')?.value || '').trim().toUpperCase();
        const rawCoord = (document.getElementById('pmCoordInput')?.value || '').trim(), note = (document.getElementById('pmNoteInput')?.value || '').trim(), saveBtn = document.getElementById('pmSaveSubmitBtn');
        const pubNote = (document.getElementById('pmPubOutageNoteInput')?.value || '').trim();

        const rawPlacesList = parsePlacesTextToList(document.getElementById('pmPubOutagePlacesInput')?.value ?? tempPubPlacesList.join(', '));
        const keptPlaces = [];
        let placesLen = 0;
        for (const pl of rawPlacesList) {
            if (keptPlaces.length === 0 && pl.length > 900) {
                keptPlaces.push(pl.slice(0, 900).trim());
                break;
            }
            const nextLen = keptPlaces.length === 0 ? pl.length : placesLen + 2 + pl.length;
            if (nextLen > 900) break;
            keptPlaces.push(pl);
            placesLen = nextLen;
        }
        const pubPlaces = keptPlaces.join(', ');
        if (!title) { safeToast('⚠️ กรุณาระบุชื่อหมุดแผนงาน / หัวข้องาน'); return; }
        if (!dateVal) { safeToast('⚠️ กรุณาเลือกวันที่กำหนดทำ'); return; }
        let customAlertTimes = normalizeCustomTimesArray(tempFormCustomTimes);
        if ((alertMode === 'custom_only' || alertMode === 'both') && !customAlertTimes.length) { const fb = normalizeTimeHHMM(document.getElementById('pmCustomTimePickerInput')?.value || ''); if (fb) customAlertTimes = [fb]; }
        if (alertMode === 'custom_only' && !customAlertTimes.length) { safeToast('⚠️ กรุณากด ➕ เพิ่มเวลาเตือนอย่างน้อย 1 เวลา'); return; }

        let parsedCoord = null;
        if (rawCoord) {
            if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '⏳ กำลังตรวจสอบพิกัด...'; }
            try { parsedCoord = await parsePmCoordOrShortLink(rawCoord); }
            catch (e) { parsedCoord = null; }
            finally { if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '💾 บันทึกหมุดแผนงาน'; } }
            if (!parsedCoord) { safeToast('❌ รูปแบบพิกัดหรือลิงก์ Maps ไม่ถูกต้อง'); return; }
        }

        loadPmPlansFromStorage();
        const existingTarget = editingPlanId ? pmPlans.find(p => p.id === editingPlanId) : null;
        const prevSavedOz = existingTarget ? normalizePmOutageZone(existingTarget.oz) : null;
        const hasDraftPoly = (tempZoneType === 'p' && tempPolyPts.length >= 3);
        let finalOz = null;
        if (tempPubEnabled || prevSavedOz || hasDraftPoly) {
            if (tempZoneType === 'c') {
                const center = tempCircleCenter || (parsedCoord ? [Number(parsedCoord.lat.toFixed(5)), Number(parsedCoord.lon.toFixed(5))] : null);
                if (center) finalOz = normalizePmOutageZone({ t: 'c', c: center, r: tempCircleRadius });
            } else if (tempZoneType === 'p' && tempPolyPts.length >= 3) {
                finalOz = normalizePmOutageZone({ t: 'p', p: tempPolyPts });
            }
        }

        if (tempPubEnabled && !finalOz) {
            safeToast(tempZoneType === 'p' ? '⚠️ กรุณาปักมุมหรือลากนิ้วตีกรอบบนแผนที่อย่างน้อย 3 มุม' : '⚠️ กรุณาแตะเลือกจุดศูนย์กลางวงเรดาร์บนแผนที่ก่อนบันทึก');
            return;
        }
        if (tempPubEnabled && !parsedCoord && finalOz) {
            parsedCoord = getZoneSafeSamplePointPm(finalOz);
        }

        const curUser = (rawGet('elec_app_current_user') || 'admin').trim();
        const savedOwnerGroup = existingTarget ? normPmGrp(existingTarget.ownerGroup || getActivePmGroup()) : getActivePmGroup();

        let linkedPinId = rawLinkedPinId || undefined;
        if (linkedPinId) {
            try {
                const sp = JSON.parse(rawGet('elec_labeled_places_list') || '[]').find(p => p?.id === linkedPinId);
                const diffBranch = sp && normPmGrp(sp.ownerGroup || 'กฟส.บึง') !== savedOwnerGroup;
                const movedFar = sp && !isNaN(parseFloat(sp.lat)) && !isNaN(parseFloat(sp.lon)) && parsedCoord && (Math.abs(parseFloat(sp.lat) - parsedCoord.lat) > 0.00015 || Math.abs(parseFloat(sp.lon) - parsedCoord.lon) > 0.00015);
                if (!parsedCoord || diffBranch || movedFar) linkedPinId = undefined;
            } catch (e) {}
        }

        const cleanNotify = isNaN(notifyDaysBefore) ? 3 : notifyDaysBefore, cleanRepeat = isNaN(repeatMonths) ? 0 : repeatMonths;
        const gpsLink = parsedCoord ? `https://www.google.com/maps?q=${parsedCoord.lat.toFixed(6)},${parsedCoord.lon.toFixed(6)}` : '';
        const finalPhotoIds = normalizePmPhotoIds(tempFormPhotoIds);
        const removedOldPhotos = originalEditingPhotoIds.filter(fid => !finalPhotoIds.includes(fid));
        const finalPub = Boolean(tempPubEnabled && finalOz);
        const rescheduledAwayFromToday = Boolean(existingTarget && normalizePmDateIso(existingTarget.date) !== dateVal && calcDaysUntil(dateVal) !== 0);
        const rawFormEta = (document.getElementById('pmFormLiveEtaInput')?.value || '').trim();
        const pubLiveState = (!rescheduledAwayFromToday && finalPub && (tempPubLiveState === 'working' || tempPubLiveState === 'delayed' || tempPubLiveState === 'restored'))
            ? tempPubLiveState
            : '';
        const pubLiveEta = pubLiveState === 'delayed' ? normalizePmEtaTimeText(rawFormEta) : '';
        if (pubLiveState === 'delayed' && rawFormEta && !pubLiveEta) {
            safeToast('⚠️ กรุณาระบุเวลาคาดจ่ายไฟคืนใหม่ในรูปแบบ HH.MM เช่น 17.30');
            document.getElementById('pmFormLiveEtaInput')?.focus();
            return null;
        }
        const pubLiveNote = pubLiveState
            ? sanitizePmLiveFieldPart(document.getElementById('pmFormLiveNoteInput')?.value || '', 65)
            : '';
        const prevLiveChanged = !existingTarget ||
            (existingTarget.pubLiveState || '') !== pubLiveState ||
            (existingTarget.pubLiveEta || '') !== pubLiveEta ||
            (existingTarget.pubLiveNote || '') !== pubLiveNote;
        const pubLiveAt = pubLiveState
            ? (prevLiveChanged ? getBangkokNowParts(Date.now()).hhmm : (existingTarget?.pubLiveAt || getBangkokNowParts(Date.now()).hhmm))
            : '';
        const rawRestoredInp = (document.getElementById('pmRestoredTimeInput')?.value || '').trim();
        const restoredTime = rawRestoredInp
            ? normalizePmEtaTimeText(rawRestoredInp)
            : (pubLiveState === 'restored' ? normalizePmEtaTimeText(pubLiveAt) : '');
        if (rawRestoredInp && !restoredTime) {
            safeToast('⚠️ กรุณาระบุเวลาจ่ายไฟกลับในรูปแบบ HH.MM เช่น 18.30');
            document.getElementById('pmRestoredTimeInput')?.focus();
            return null;
        }

        const newRecordId = (typeof saveOpts.preassignedId === 'string' && saveOpts.preassignedId.startsWith('pm_'))
            ? saveOpts.preassignedId
            : ('pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));

        let savedRecord = null;
        if (editingPlanId) {
            const idx = pmPlans.findIndex(p => p.id === editingPlanId);
            if (idx !== -1) {
                const prev = pmPlans[idx];
                const alertChanged = (prev.date !== dateVal) || ((prev.alertMode || 'standard') !== alertMode) || (Number(prev.notifyDaysBefore ?? 3) !== cleanNotify) || (JSON.stringify(normalizeCustomTimesArray(prev.customAlertTimes || [])) !== JSON.stringify(customAlertTimes));
                const nextBaseline = alertChanged ? getMinuteFloorIso() : (prev.alertBaselineAt || prev.createdAt || getMinuteFloorIso());
                pmPlans[idx] = { ...prev, title, category, pinColor, switchingStatus, siteNotifyStatus, equipGroups22kV, equipGroups115kV, equipChain22kV, equipChain115kV, photoIds: finalPhotoIds, oz: finalOz, pub: finalPub, pubNote, pubPlaces, pubLiveState, pubLiveEta, pubLiveAt, pubLiveNote, date: dateVal, timeSlot, restoredTime, notifyDaysBefore: cleanNotify, repeatMonths: cleanRepeat, alertMode, customAlertTimes, alertBaselineAt: nextBaseline, linkedPinId, equipCode, feeder, note, lat: parsedCoord ? parsedCoord.lat : null, lon: parsedCoord ? parsedCoord.lon : null, gpsLink, ownerGroup: savedOwnerGroup, updatedBy: curUser, updatedAt: nextPmUpdatedIso(prev.updatedAt) };
                savedRecord = pmPlans[idx];
            }
        } else {
            const nowIso = nextPmUpdatedIso(safeGetLocMap()[PM_LOC_PREFIX + savedOwnerGroup]?.updatedAt);
            savedRecord = { id: newRecordId, title, category, pinColor, switchingStatus, siteNotifyStatus, equipGroups22kV, equipGroups115kV, equipChain22kV, equipChain115kV, photoIds: finalPhotoIds, oz: finalOz, pub: finalPub, pubNote, pubPlaces, pubLiveState, pubLiveEta, pubLiveAt, pubLiveNote, date: dateVal, timeSlot, restoredTime, notifyDaysBefore: cleanNotify, repeatMonths: cleanRepeat, alertMode, customAlertTimes, alertBaselineAt: getMinuteFloorIso(), createdAt: nowIso, linkedPinId, equipCode, feeder, note, lat: parsedCoord ? parsedCoord.lat : null, lon: parsedCoord ? parsedCoord.lon : null, gpsLink, status: 'pending', ownerGroup: savedOwnerGroup, createdBy: curUser, updatedBy: curUser, updatedAt: nowIso };
            pmPlans.push(savedRecord);
        }
        if (savedRecord) preAckPastSlotsForPlanToday(savedRecord);
        const wasNewPlanCreate = !editingPlanId;
        const qTitle = document.getElementById('pmQuickTitleInput'); if (qTitle) qTitle.value = '';
        selectedDateIso = dateVal; const [y, m] = dateVal.split('-').map(Number); if (y && m) { viewYear = y; viewMonth = m - 1; }
        currentFilterStatus = 'day';
        if (wasNewPlanCreate) clearCurrentPmPlanFormDraft(false);
        closePmPlanFormModal(true, Boolean(saveOpts.keepAnnounceModalOpen));
        await savePmPlansAndSync(true, [savedOwnerGroup]);
        renderZonesOnCalendarEmbeddedMap();
        if (removedOldPhotos.length > 0) trashUnusedPmPhotoIdsInBackground(removedOldPhotos, savedOwnerGroup);
        if (!saveOpts.silentSuccessToast) {
            safeToast(finalPub ? '📡 บันทึกแผนงานและเปิดโซนเรดาร์แจ้งประชาชนเรียบร้อย!' : (parsedCoord ? '📍 บันทึกหมุดแผนงานและรูปภาพเรียบร้อย!' : '✅ บันทึกแผนงานเรียบร้อย!'));
        }
        return savedRecord;
    }

    async function createPmPlanFromLinePatrol(draft = {}) {
        const curRole = (rawGet('elec_app_current_role') || '').trim();
        const canCreateFromPatrol = isUserCurrentlyLoggedIn() && !safeIsViewer() && !(Core?.simSandbox?.active) && (canManagePmSchedule() || curRole === 'tech');
        if (!canCreateFromPatrol) return null;
        loadPmPlansFromStorage();
        const savedOwnerGroup = normPmGrp(draft.ownerGroup || getActivePmGroup());
        const nowIso = nextPmUpdatedIso(safeGetLocMap()[PM_LOC_PREFIX + savedOwnerGroup]?.updatedAt);
        const rawCurUser = (rawGet('elec_app_current_user') || 'เจ้าหน้าที่').trim();
        const curUser = typeof window.formatTechDisplayName === 'function' ? window.formatTechDisplayName(rawCurUser) : rawCurUser;
        const dateVal = /^\d{4}-\d{2}-\d{2}$/.test(String(draft.date || '').trim())
            ? String(draft.date).trim()
            : getTodayIso();
        const la = Number(draft.lat), lo = Number(draft.lon);
        const hasCoord = isFinite(la) && isFinite(lo) && (Math.abs(la) > 0.01 || Math.abs(lo) > 0.01);
        const mappedColor = ({ red: 'rose', yellow: 'amber', green: 'emerald', blue: 'sky' })[String(draft.pinColor || '').trim()] || draft.pinColor;

        const savedRecord = {
            id: 'pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            title: String(draft.title || 'แผน PM แก้ไขจุดเสี่ยงลาดตระเวนสาย').trim(),
            category: PM_CATEGORIES[draft.category] ? draft.category : 'patrol',
            pinColor: PM_PIN_COLORS[mappedColor] ? mappedColor : 'orange',
            switchingStatus: draft.switchingStatus === 'hotline' ? 'hotline' : 'need_off',
            siteNotifyStatus: 'none',
            equipGroups22kV: [],
            equipGroups115kV: [],
            equipChain22kV: '',
            equipChain115kV: '',
            photoIds: Array.isArray(draft.photoIds) ? draft.photoIds.slice(0, 4) : [],
            oz: null,
            pub: false,
            pubNote: '',
            pubPlaces: '',
            pubLiveState: '',
            pubLiveEta: '',
            pubLiveAt: '',
            pubLiveNote: '',
            date: dateVal,
            timeSlot: String(draft.timeSlot || '09:00 - 12:00 น.').trim(),
            notifyDaysBefore: Math.max(0, Math.min(30, parseInt(draft.notifyDaysBefore ?? 3, 10) || 3)),
            repeatMonths: 0,
            alertMode: 'standard',
            customAlertTimes: [],
            alertBaselineAt: getMinuteFloorIso(),
            createdAt: nowIso,
            linkedPinId: String(draft.linkedPinId || '').trim(),
            equipCode: String(draft.equipCode || '').trim(),
            feeder: String(draft.feeder || '').trim().toUpperCase(),
            note: String(draft.note || '').trim(),
            lat: hasCoord ? Number(la.toFixed(6)) : null,
            lon: hasCoord ? Number(lo.toFixed(6)) : null,
            gpsLink: hasCoord ? `https://maps.google.com/?q=${la.toFixed(6)},${lo.toFixed(6)}` : '',
            status: 'pending',
            ownerGroup: savedOwnerGroup,
            createdBy: curUser,
            updatedBy: curUser,
            updatedAt: nowIso
        };

        pmPlans.push(savedRecord);
        preAckPastSlotsForPlanToday(savedRecord);
        selectedDateIso = dateVal;
        const [y, m] = dateVal.split('-').map(Number);
        if (y && m) { viewYear = y; viewMonth = m - 1; }
        currentFilterStatus = 'day';
        await savePmPlansAndSync(true, [savedOwnerGroup]);
        renderZonesOnCalendarEmbeddedMap();
        return savedRecord;
    }

    function deletePmPlanById(planId, closeFormAfter = false) {
        if (!planId || !canManagePmSchedule()) return;
        loadPmPlansFromStorage();
        const target = pmPlans.find(p => p.id === planId && !p.pmDeleted); if (!target) return;
        const ownerGrp = normPmGrp(target.ownerGroup || getActivePmGroup());
        safeConfirm(`ต้องการลบแผนงาน "${target.title}" (${ownerGrp}) ออกจากปฏิทินและแผนที่ใช่หรือไม่?`, async function () {
            const photosToClean = [...normalizePmPhotoIds(target), ...(closeFormAfter ? sessionModalUploadedIds : [])];
            const idx = pmPlans.findIndex(p => p.id === planId);
            if (idx !== -1) pmPlans[idx] = { id: pmPlans[idx].id, ownerGroup: ownerGrp, pmDeleted: true, updatedAt: nextPmUpdatedIso(pmPlans[idx].updatedAt) };
            if (closeFormAfter) closePmPlanFormModal(true);
            await savePmPlansAndSync(true, [ownerGrp]);
            renderZonesOnCalendarEmbeddedMap();
            if (photosToClean.length > 0) trashUnusedPmPhotoIdsInBackground(photosToClean, ownerGrp);
            safeToast('🗑️ ลบหมุดแผนงานเรียบร้อยแล้ว');
        }, '🗑️ ยืนยันการลบแผนงาน');
    }
    function deletePmPlanFromModal() { if (editingPlanId) deletePmPlanById(editingPlanId, true); }
    function quickDeletePmPlanCard(planId) { deletePmPlanById(planId, false); }

    function findActiveBranchSafetyInterlocksForPm(ownerGrp) {
        const cleanGrp = normPmGrp(ownerGrp || getActivePmGroup());
        const activeLotoNames = [];
        try {
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            if (Array.isArray(pins)) {
                pins.forEach((p) => {
                    if (!p || !p.id || delMap[p.id]) return;
                    const pGrp = normPmGrp(p.ownerGroup || 'กฟส.บึง');
                    if (pGrp !== cleanGrp) return;
                    const lotoReason = String(p?.scadaNode?.loto || '').trim();
                    if (lotoReason) {
                        activeLotoNames.push(`${p.name || 'สวิตช์'} (${lotoReason})`);
                    }
                });
            }
        } catch (e) {}
        return activeLotoNames;
    }

    async function togglePmPlanCompleteStatus(planId, explicitRestoredTimeOpt = undefined, safetyConfirmedOpt = false) {
        if (!canCompletePmTask()) return;
        loadPmPlansFromStorage();
        const idx = pmPlans.findIndex(p => p.id === planId && !p.pmDeleted); if (idx === -1) return;
        const plan = pmPlans[idx];
        const isCurrentlyDone = plan.status === 'done';
        const ownerGrp = normPmGrp(plan.ownerGroup || getActivePmGroup());

        if (!isCurrentlyDone && !safetyConfirmedOpt && typeof window.showCustomConfirm === 'function') {
            const activeLotos = findActiveBranchSafetyInterlocksForPm(ownerGrp);
            if (activeLotos.length > 0) {
                const previewList = activeLotos.slice(0, 4).join(', ') + (activeLotos.length > 4 ? ` และอีก ${activeLotos.length - 4} จุด` : '');
                window.showCustomConfirm(
                    `ตรวจพบป้ายล็อกห้ามสับไฟ (LOTO) ค้างอยู่ในผัง ${ownerGrp} จำนวน ${activeLotos.length} จุด:\n• ${previewList}\n\nกรุณาตรวจสอบว่าปลดสายกราวด์ชั่วคราว ทีมงานลงจากเสาครบ และปลดป้าย LOTO เรียบร้อยแล้ว ยืนยันดำเนินการบันทึกจบงาน/จ่ายไฟกลับต่อหรือไม่?`,
                    function () {
                        togglePmPlanCompleteStatus(planId, explicitRestoredTimeOpt, true);
                    },
                    '⚠️ Safety Interlock: พบป้าย LOTO ค้างในผัง!'
                );
                return;
            }
        }

        if (!isCurrentlyDone && explicitRestoredTimeOpt === undefined && typeof window.showCustomPrompt === 'function') {
            const suggestedRt = normalizePmEtaTimeText(plan.restoredTime)
                || normalizePmEtaTimeText(plan.pubLiveState === 'restored' ? plan.pubLiveAt : '')
                || normalizePmEtaTimeText(getBangkokNowParts(Date.now()).hhmm);
            window.showCustomPrompt(
                'ระบุเวลาจ่ายไฟกลับ (เช่น 18.30) เพื่อแสดงในสรุป LINE และเรดาร์ประชาชน (เว้นว่างได้หากไม่ได้ดับไฟ)',
                suggestedRt,
                function (enteredVal) {
                    const trimmed = String(enteredVal ?? '').trim();
                    if (trimmed && !normalizePmEtaTimeText(trimmed)) {
                        safeToast('⚠️ กรุณาระบุเวลาจ่ายไฟกลับในรูปแบบ HH.MM เช่น 18.30');
                        setTimeout(() => togglePmPlanCompleteStatus(planId, undefined, true), 80);
                        return;
                    }
                    togglePmPlanCompleteStatus(planId, trimmed, true);
                },
                '⚡ ยืนยันจบงาน & เวลาจ่ายไฟกลับ'
            );
            return;
        }
        const nextStatus = isCurrentlyDone ? 'pending' : 'done', nowIso = nextPmUpdatedIso(plan.updatedAt);
        plan.ownerGroup = ownerGrp;
        plan.status = nextStatus;
        plan.completedAt = nextStatus === 'done' ? nowIso : undefined;
        plan.completedBy = nextStatus === 'done' ? safeFormatTechName(rawGet('elec_app_current_user') || 'ผู้ปฏิบัติงาน') : undefined;
        if (nextStatus === 'done') {
            if (typeof explicitRestoredTimeOpt === 'string') {
                plan.restoredTime = explicitRestoredTimeOpt ? normalizePmEtaTimeText(explicitRestoredTimeOpt) : '';
            } else if (!normalizePmEtaTimeText(plan.restoredTime)) {
                plan.restoredTime = normalizePmEtaTimeText(plan.pubLiveState === 'restored' ? plan.pubLiveAt : '')
                    || normalizePmEtaTimeText(getBangkokNowParts(Date.now()).hhmm);
            }
            if (plan.pub && plan.oz && calcDaysUntil(plan.date) === 0) {
                plan.pubLiveState = 'restored';
                plan.pubLiveEta = '';
                plan.pubLiveAt = plan.restoredTime || getBangkokNowParts(Date.now()).hhmm;
            }
        } else {
            if (plan.pubLiveState === 'restored') {
                plan.pubLiveState = '';
                plan.pubLiveAt = '';
            }
            plan.restoredTime = '';
            plan.alertBaselineAt = getMinuteFloorIso();
            preAckPastSlotsForPlanToday(plan);
        }
        if (nextStatus === 'done' && pmPinMoveTargetId === planId) { pmPinMoveTargetId = null; updatePinDropBannerOnMaps(); }
        plan.updatedAt = nowIso;
        let spawnedNextDate = '';
        if (nextStatus === 'done' && Number(plan.repeatMonths) > 0 && !plan.spawnedNextCycle) {
            spawnedNextDate = addMonthsToIsoDate(plan.date, Number(plan.repeatMonths)); plan.spawnedNextCycle = true;
            const spawnedIso = nextPmUpdatedIso(nowIso);
            const nextSw = normalizePmPrepStatus(plan.switchingStatus) ? 'pending' : '';
            const nextSn = normalizePmPrepStatus(plan.siteNotifyStatus) ? 'pending' : '';
            pmPlans.push({ ...plan, id: 'pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), ownerGroup: ownerGrp, pub: false, pubLiveState: '', pubLiveEta: '', pubLiveAt: '', pubLiveNote: '', restoredTime: '', switchingStatus: nextSw, siteNotifyStatus: nextSn, photoIds: [], date: spawnedNextDate, status: 'pending', alertBaselineAt: getMinuteFloorIso(), createdAt: spawnedIso, completedAt: undefined, completedBy: undefined, spawnedNextCycle: undefined, updatedAt: spawnedIso });
        }
        scadaMapRef?.closePopup(); repairMapRef?.closePopup(); calendarMapInstance?.closePopup();
        await savePmPlansAndSync(true, [ownerGrp]);
        renderZonesOnCalendarEmbeddedMap();
        const rtLabel = (nextStatus === 'done' && plan.restoredTime) ? ` (จ่ายไฟกลับ ${plan.restoredTime} น.)` : '';
        safeToast(spawnedNextDate ? `✅ เสร็จสิ้น${rtLabel}! และปักหมุดรอบถัดไป (${formatThaiDateShort(spawnedNextDate)}) อัตโนมัติแล้ว` : (nextStatus === 'done' ? `✅ บันทึกดำเนินงานเสร็จสิ้นแล้ว${rtLabel}` : '↩️ เปิดหมุดแผนงานกลับมาใหม่แล้ว'));
    }

    // ========================================================================
    // 10. นำทาง GPS, ส่งรูปจริงเข้า LINE คู่คัดลอกข้อความ, Excel & นาฬิกาแจ้งเตือน GMT+7
    // ========================================================================
    function openPmLineShareUrlSafe(text) {
        const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(text);
        openExternalUrlSafePm(lineUrl, true);
    }

    function navigatePmPlanGps(itemId) {
        const item = getAllVisibleCalendarItems().find(x => x.id === itemId); if (!item) return;
        const directPair = normalizeValidPmLatLonPairSync(item.lat, item.lon);
        const hasCoord = Boolean(directPair);
        let lat = directPair ? directPair.lat : NaN, lon = directPair ? directPair.lon : NaN;
        if (isUserCurrentlyLoggedIn() && item.linkedPinId && typeof window.startLabeledPlaceNavigation === 'function') {
            let sameAsEquip = !hasCoord;
            if (hasCoord) {
                try {
                    const sp = JSON.parse(rawGet('elec_labeled_places_list') || '[]').find(p => p?.id === item.linkedPinId);
                    const spPair = sp ? normalizeValidPmLatLonPairSync(sp.lat, sp.lon) : null;
                    if (spPair) sameAsEquip = Math.abs(spPair.lat - lat) <= 0.00015 && Math.abs(spPair.lon - lon) <= 0.00015;
                } catch (e) {}
            }
            if (sameAsEquip) { closePmCalendarModal(); document.getElementById('pmAlertPopupModal')?.classList.add('hidden'); window.startLabeledPlaceNavigation(item.linkedPinId, true); return; }
        }
        if (!hasCoord) {
            const fallbackUrl = resolvePmSummaryLocationUrl(item);
            if (!fallbackUrl) { safeToast('⚠️ หมุดแผนงานนี้ยังไม่ได้ระบุพิกัด GPS'); return; }
            const qHit = fallbackUrl.match(/[?&]q=([+-]?\d+\.\d+),([+-]?\d+\.\d+)/i);
            const qPair = qHit ? normalizeValidPmLatLonPairSync(qHit[1], qHit[2]) : null;
            if (!qPair) {
                openExternalUrlSafePm(fallbackUrl, true);
                return;
            }
            lat = qPair.lat;
            lon = qPair.lon;
        }
        if (isUserCurrentlyLoggedIn() && typeof window.recordEquipmentNavStart === 'function' && !safeIsViewer()) {
            const startCoord = window.lastKnownTechCoords;
            const route = (startCoord && typeof window.calculateInstantRouteFallback === 'function')
                ? window.calculateInstantRouteFallback(startCoord, { lat, lon })
                : { distanceKm: '2.0', durationMin: 5, isArrived: false };
            window.recordEquipmentNavStart({ id: item.id, name: `PM: ${item.title}`, note: item.note || '', ownerGroup: normPmGrp(item.ownerGroup || getActivePmGroup()), lat, lon }, route);
        }
        const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}&travelmode=driving`;
        openExternalUrlSafePm(mapsUrl, true);
    }

    function buildSinglePmPlanShareTexts(item) {
        const ownerLabel = normPmGrp(item?.ownerGroup || getActivePmGroup());
        const doneSuffix = item?.status === 'done' ? ' (เสร็จแล้ว)' : '';
        const titleTxt = String(item?.title || '-').trim() || '-';
        const timeTxt = String(item?.timeSlot || '-').trim() || '-';
        const restoredTxt = resolvePmItemRestoredTimeText(item);
        const rawNote = String(item?.note || '').trim();
        const noteTxt = rawNote || '-';

        const lines = [
            `📋 แผนงานบำรุงรักษา (${ownerLabel})`,
            `🗓️ ประจำวัน: ${formatThaiDateFull(item?.date)}`,
            `━━━━━━━━━━━━━━━━━━`,
            `📌 หัวข้องาน: ${titleTxt}${doneSuffix}`,
            `⏰ ช่วงเวลาที่ทำ: ${timeTxt}`
        ];
        if (restoredTxt) {
            lines.push(`⏰จ่ายไฟกลับเวลา${restoredTxt}น`);
        }
        lines.push(`👷 ผู้รับผิดชอบ / รายละเอียดงาน: ${noteTxt}`);
        if (item?.pubPlaces) {
            lines.push(`🏘️ พื้นที่ไฟดับ: ${String(item.pubPlaces).trim()}`);
        }
        const mapUrl = resolvePmSummaryLocationUrl(item);
        if (mapUrl) {
            lines.push(`📍 พิกัดหมุดแผนงาน: ${mapUrl}`);
        }
        const baseText = lines.join('\n');
        const pIds = normalizePmPhotoIds(item);
        if (!pIds.length) return { baseText, textWithLinks: baseText };
        const driveOnlyIds = pIds.filter(fid => !isEmbeddedDataPmPhotoId(fid));
        if (!driveOnlyIds.length) return { baseText, textWithLinks: baseText };
        const linkLines = driveOnlyIds.map((fid, i) => `🖼️ รูปที่ ${i + 1} : ${getPmPhotoDriveViewUrl(fid)}`);
        return { baseText, textWithLinks: `${baseText}\n${linkLines.join('\n')}` };
    }

    function revokePendingShareObjectUrls() {
        if (Array.isArray(pendingShareObjectUrls) && pendingShareObjectUrls.length > 0) {
            pendingShareObjectUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
        }
        pendingShareObjectUrls = [];
    }

    function computePmPhotoGridLayoutPm(dims, maxCanvasWidth = 1280) {
        const validDims = (Array.isArray(dims) ? dims : []).map(d => ({
            width: Math.max(1, Math.round(Number(d?.width) || 800)),
            height: Math.max(1, Math.round(Number(d?.height) || 600))
        }));
        if (!validDims.length) return { canvasWidth: 0, canvasHeight: 0, cells: [] };
        if (validDims.length === 1) {
            const d = validDims[0];
            const scale = Math.min(1, maxCanvasWidth / Math.max(d.width, d.height));
            const w = Math.max(1, Math.round(d.width * scale));
            const h = Math.max(1, Math.round(d.height * scale));
            return { canvasWidth: w, canvasHeight: h, cells: [{ index: 0, x: 0, y: 0, boxW: w, boxH: h, drawX: 0, drawY: 0, drawW: w, drawH: h, label: 'รูปที่ 1' }] };
        }
        const pad = 16, gap = 14, canvasW = Math.max(640, Math.round(maxCanvasWidth));
        const cols = 2, rows = Math.ceil(validDims.length / cols);
        const cellW = Math.floor((canvasW - pad * 2 - gap * (cols - 1)) / cols);
        const cellH = Math.round(cellW * 0.78), innerPad = 6;
        const cells = validDims.map((d, i) => {
            const row = Math.floor(i / cols), col = i % cols;
            const isLastOddRow = validDims.length % 2 === 1 && i === validDims.length - 1;
            const x = isLastOddRow ? Math.round((canvasW - cellW) / 2) : (pad + col * (cellW + gap));
            const y = pad + row * (cellH + gap);
            const fit = Math.min((cellW - innerPad * 2) / d.width, (cellH - innerPad * 2) / d.height);
            const drawW = Math.max(1, Math.round(d.width * fit));
            const drawH = Math.max(1, Math.round(d.height * fit));
            return { index: i, x, y, boxW: cellW, boxH: cellH, drawX: x + Math.round((cellW - drawW) / 2), drawY: y + Math.round((cellH - drawH) / 2), drawW, drawH, label: `รูปที่ ${i + 1}` };
        });
        return { canvasWidth: canvasW, canvasHeight: pad * 2 + rows * cellH + (rows - 1) * gap, cells };
    }

    function decodePmBlobToImage(blob) {
        return new Promise((resolve, reject) => {
            if (!blob) return reject(new Error('empty_blob'));
            const objUrl = URL.createObjectURL(blob);
            const img = new Image();
            img.onload = () => { try { URL.revokeObjectURL(objUrl); } catch (e) {} resolve(img); };
            img.onerror = () => { try { URL.revokeObjectURL(objUrl); } catch (e) {} reject(new Error('decode_failed')); };
            img.src = objUrl;
        });
    }

    function canvasToPngBlobAsync(canvas) {
        return new Promise(resolve => {
            try {
                canvas.toBlob(b => resolve(b || null), 'image/png');
            } catch (e) { resolve(null); }
        });
    }

    async function convertPmBlobToPngBlob(blob, maxDim = 1500) {
        if (!blob) return null;
        try {
            const img = await decodePmBlobToImage(blob);
            const nw = img.naturalWidth || img.width || 800;
            const nh = img.naturalHeight || img.height || 600;
            const scale = Math.min(1, maxDim / Math.max(nw, nh));
            const cw = Math.max(1, Math.round(nw * scale));
            const ch = Math.max(1, Math.round(nh * scale));
            const canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            return await canvasToPngBlobAsync(canvas);
        } catch (e) {
            return blob.type === 'image/png' ? blob : null;
        }
    }

    async function composePmPhotosGridPngBlob(files) {
        const list = Array.isArray(files) ? files.filter(Boolean) : [];
        if (!list.length) return null;
        if (list.length === 1) return convertPmBlobToPngBlob(list[0], 1500);
        try {
            const imgs = await Promise.all(list.map(f => decodePmBlobToImage(f)));
            const dims = imgs.map(im => ({ width: im.naturalWidth || im.width || 800, height: im.naturalHeight || im.height || 600 }));
            const layout = computePmPhotoGridLayoutPm(dims, 1280);
            if (!layout.canvasWidth || !layout.canvasHeight) return convertPmBlobToPngBlob(list[0], 1500);

            const canvas = document.createElement('canvas');
            canvas.width = layout.canvasWidth;
            canvas.height = layout.canvasHeight;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#f1f5f9';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            layout.cells.forEach(cell => {
                const im = imgs[cell.index];
                if (!im) return;
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 2;
                ctx.beginPath();
                if (typeof ctx.roundRect === 'function') ctx.roundRect(cell.x, cell.y, cell.boxW, cell.boxH, 12);
                else ctx.rect(cell.x, cell.y, cell.boxW, cell.boxH);
                ctx.fill();
                ctx.stroke();

                ctx.drawImage(im, cell.drawX, cell.drawY, cell.drawW, cell.drawH);

                // ป้ายกำกับมุมซ้ายบน (รูปที่ 1, รูปที่ 2, ...)
                ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
                ctx.beginPath();
                if (typeof ctx.roundRect === 'function') ctx.roundRect(cell.x + 10, cell.y + 10, 78, 26, 8);
                else ctx.rect(cell.x + 10, cell.y + 10, 78, 26);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.font = "bold 14px 'Sarabun', sans-serif";
                ctx.textBaseline = 'middle';
                ctx.fillText(cell.label, cell.x + 20, cell.y + 23);
            });

            return await canvasToPngBlobAsync(canvas);
        } catch (e) {
            return convertPmBlobToPngBlob(list[0], 1500);
        }
    }

    async function writePngBlobToClipboardSafe(pngBlob) {
        if (!pngBlob || typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
            return false;
        }
        try {
            const item = new ClipboardItem({ 'image/png': pngBlob });
            await navigator.clipboard.write([item]);
            return true;
        } catch (e) {
            return false;
        }
    }

    function renderPmLineShareModalContent() {
        injectPmModalsDOM();
        const modal = document.getElementById('pmLineShareReadyModal');
        const card = document.getElementById('pmLineShareModalCard');
        const inner = document.getElementById('pmLineShareModalInner');
        const payload = pendingShareFilesPayload;
        if (!modal || !inner || !payload) return;

        const fileCount = Array.isArray(payload.files) ? payload.files.length : (Array.isArray(payload.pIds) ? payload.pIds.length : 0);
        const safeBasePreview = safeEscHtml(payload.baseText || '');

        if (payload.mode === 'pc_helper') {
            if (card) { card.classList.remove('max-w-sm', 'max-w-md'); card.classList.add('max-w-lg'); }
            const thumbsHtml = (Array.isArray(payload.previewUrls) && payload.previewUrls.length > 0)
                ? `<div class="grid ${payload.previewUrls.length === 1 ? 'grid-cols-1' : (payload.previewUrls.length === 2 ? 'grid-cols-2' : 'grid-cols-3')} gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
                    ${payload.previewUrls.map((u, idx) => `
                        <div class="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-col items-center gap-1.5 shadow-sm">
                            <img src="${safeEscHtml(u)}" alt="รูปแผนงานที่ ${idx + 1}" draggable="true" class="w-full h-24 object-contain rounded-lg bg-slate-900/5 cursor-grab" title="ลากรูปนี้ไปปล่อยในแชท LINE PC ได้เลย">
                            ${payload.previewUrls.length > 1 && payload.ready ? `<button type="button" onclick="copySinglePendingPmPhotoToClipboard(${idx})" class="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold py-1 px-2 rounded-lg text-[10.5px] transition">📋 คัดลอกเฉพาะรูป ${idx + 1}</button>` : `<span class="text-[10px] font-bold text-slate-500">รูปที่ ${idx + 1} (ลากวางได้)</span>`}
                        </div>
                    `).join('')}
                   </div>`
                : `<div class="py-4 px-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs font-bold text-slate-500">⏳ กำลังดึงรูปภาพความละเอียดสูง (${fileCount} รูป)...</div>`;

            const imgBtnDisabled = !payload.ready || !payload.combinedPngBlob;
            const imgBtnLabel = !payload.ready
                ? `⏳ กำลังเตรียมไฟล์รูปภาพจริง (${fileCount} รูป)...`
                : (payload.copiedImageDone
                    ? `✅ คัดลอกรูปจริงแล้ว! สลับไปกด Ctrl+V ในห้อง LINE PC ได้เลย`
                    : (fileCount > 1
                        ? `🖼️ 1. คัดลอกรูปภาพจริง (รวมครบ ${fileCount} รูปในภาพเดียว) — กด Ctrl+V ใน LINE PC`
                        : `🖼️ 1. คัดลอกรูปภาพจริง (1 รูป) — กด Ctrl+V ใน LINE PC`));
            const imgBtnCls = imgBtnDisabled
                ? 'bg-slate-300 text-slate-600 cursor-wait'
                : (payload.copiedImageDone
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-300'
                    : 'bg-[#00B900] hover:bg-[#009900] text-white');

            const txtBtnLabel = payload.copiedTextDone
                ? `✅ คัดลอกข้อความแล้ว! สลับไปกด Ctrl+V ส่งตามใน LINE PC ได้เลย`
                : `📋 2. คัดลอกข้อความแผนงาน + พิกัด Maps — กด Ctrl+V ต่อทันที`;
            const txtBtnCls = payload.copiedTextDone
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-300'
                : (payload.copiedImageDone
                    ? 'bg-blue-600 hover:bg-blue-700 text-white ring-4 ring-amber-300'
                    : 'bg-blue-600 hover:bg-blue-700 text-white');

            inner.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-full text-[11px] font-extrabold">💻 โหมดส่งเข้าโปรแกรม LINE PC</span>
                    <button type="button" onclick="closePmLineShareReadyModal()" aria-label="ปิดหน้าต่างแชร์ LINE" class="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold text-sm leading-none flex items-center justify-center">&times;</button>
                </div>
                <div class="text-left space-y-1">
                    <h4 class="font-extrabold text-slate-900 text-sm">ส่งรูปภาพจริง (${fileCount} รูป) + ข้อความเข้ากลุ่ม LINE</h4>
                    <p class="text-[11.5px] text-slate-600 leading-relaxed">คลิกปุ่ม <b>1</b> แล้วกด <b>Ctrl+V</b> ในแชท LINE PC เพื่อส่งรูปจริง จากนั้นคลิกปุ่ม <b>2</b> แล้วกด <b>Ctrl+V</b> ส่งข้อความตามได้เลยครับ</p>
                </div>
                ${thumbsHtml}
                <div class="space-y-2 pt-0.5">
                    <button type="button" id="pmPcCopyImageBtn" ${imgBtnDisabled ? 'disabled' : ''} onclick="copyPendingPmCombinedImageToClipboard()" class="w-full ${imgBtnCls} font-extrabold py-2.5 px-3 rounded-xl text-xs shadow-md transition">${imgBtnLabel}</button>
                    <button type="button" id="pmPcCopyTextBtn" onclick="copyPendingPmLineTextForPc()" class="w-full ${txtBtnCls} font-extrabold py-2.5 px-3 rounded-xl text-xs shadow-md transition">${txtBtnLabel}</button>
                </div>
                <div class="text-left bg-slate-50 border border-slate-200 rounded-xl p-2.5 max-h-28 overflow-y-auto">
                    <div class="text-[10px] font-extrabold text-slate-400 mb-1">ตัวอย่างข้อความที่จะส่ง:</div>
                    <pre class="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed m-0">${safeBasePreview}</pre>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <button type="button" onclick="downloadPendingPmSharePhotos(false)" ${!payload.ready ? 'disabled' : ''} class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-2.5 rounded-xl text-[11px]">💾 บันทึกรูปลงเครื่อง</button>
                    <button type="button" onclick="fallbackPendingPmLineTextOnly()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-2.5 rounded-xl text-[11px]">🌐 แชร์ข้อความ+ลิงก์ผ่าน LINE</button>
                    <button type="button" onclick="closePmLineShareReadyModal()" class="px-3.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-2 rounded-xl text-[11px]">ปิด</button>
                </div>`;
            modal.classList.remove('hidden');
            return;
        }

        if (card) { card.classList.remove('max-w-lg'); card.classList.add('max-w-md'); }

        if (payload.mode === 'mobile_step2') {
            inner.innerHTML = `
                <div class="flex items-center justify-center gap-1.5 text-[11px] font-extrabold">
                    <span class="bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">✅ 1. ส่งรูปแล้ว (${fileCount} รูป)</span>
                    <span class="text-slate-400">➔</span>
                    <span class="bg-[#00B900] text-white px-2.5 py-1 rounded-full shadow-sm">💬 2. ส่งข้อความตาม</span>
                </div>
                <h4 class="font-extrabold text-slate-900 text-sm pt-0.5">${payload.step2Opened ? '✅ เปิดแอป LINE ส่งข้อความแล้ว!' : 'จังหวะที่ 2: แตะส่งข้อความตามเข้ากลุ่ม LINE เดิม'}</h4>
                <p class="text-xs text-slate-600 leading-relaxed">แตะปุ่มสีเขียวด้านล่างเพื่อส่ง<b>รายละเอียดแผนงานและลิงก์พิกัด Maps</b> ตามเข้ากลุ่ม LINE เดียวกันทันทีโดยไม่ต้องกดวางเองครับ</p>
                <div class="text-left bg-slate-50 border border-slate-200 rounded-xl p-2.5 max-h-28 overflow-y-auto">
                    <pre class="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed m-0">${safeBasePreview}</pre>
                </div>
                <div class="space-y-2 pt-1">
                    <button type="button" id="pmMobileStep2SendTextBtn" onclick="sendPendingPmLineStep2Text()" class="w-full bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-3 px-3 rounded-xl text-xs shadow-lg ring-2 ring-emerald-200">💬 แตะส่งข้อความแผนงานเข้ากลุ่ม LINE ทันที</button>
                    <div class="flex gap-2">
                        <button type="button" onclick="copyPendingPmLineTextOnly()" class="flex-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold py-2 rounded-xl text-[11px]">📋 คัดลอกข้อความซ้ำ</button>
                        <button type="button" onclick="confirmPendingPmLineFileShare()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 rounded-xl text-[11px]">📸 ส่งรูปซ้ำ</button>
                        <button type="button" onclick="closePmLineShareReadyModal()" class="px-3.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold py-2 rounded-xl text-[11px]">เสร็จสิ้น</button>
                    </div>
                </div>`;
            modal.classList.remove('hidden');
            return;
        }

        // Default: mobile_step1 (จังหวะที่ 1/2 ส่งรูปภาพก่อน แล้วเด้งเข้าจังหวะที่ 2 ต่อเนื่องอัตโนมัติ)
        const isStep1Loading = payload.ready === false;
        const step1BtnCls = isStep1Loading
            ? 'bg-slate-300 text-slate-600 cursor-wait'
            : 'bg-[#00B900] hover:bg-[#009900] text-white shadow-lg';
        const step1BtnTxt = isStep1Loading
            ? `⏳ กำลังเตรียมไฟล์รูปภาพจริง (${fileCount} รูป)...`
            : `📸 จังหวะที่ 1: แตะเลือกกลุ่ม LINE เพื่อส่งรูปภาพ`;
        inner.innerHTML = `
            <div class="flex items-center justify-center gap-1.5 text-[11px] font-extrabold">
                <span class="bg-[#00B900] text-white px-2.5 py-1 rounded-full shadow-sm">📸 1. ส่งรูป (${fileCount} รูป)</span>
                <span class="text-slate-400">➔</span>
                <span class="bg-slate-100 text-slate-500 px-2.5 py-1 rounded-full">💬 2. ส่งข้อความตาม</span>
            </div>
            <h4 class="font-extrabold text-slate-900 text-sm pt-0.5">${isStep1Loading ? `กำลังเตรียมรูปภาพ (${fileCount} รูป)...` : `จังหวะที่ 1: แตะส่งรูปภาพ (${fileCount} รูป) เข้ากลุ่ม LINE`}</h4>
            <p id="pmLineShareReadyDesc" class="text-xs text-slate-600 leading-relaxed">แตะปุ่มสีเขียวเพื่อเลือกกลุ่ม <b>LINE</b> ส่งรูปภาพก่อน พอกลับมาหน้านี้จะมีปุ่มส่งข้อความตามเข้ากลุ่มเดิมต่อทันทีครับ</p>
            <div class="space-y-2 pt-1">
                <button type="button" id="pmMobileStep1SendPhotoBtn" ${isStep1Loading ? 'disabled' : ''} onclick="confirmPendingPmLineFileShare()" class="w-full ${step1BtnCls} font-extrabold py-3 px-3 rounded-xl text-xs transition">${step1BtnTxt}</button>
                <div class="flex gap-2">
                    <button type="button" onclick="fallbackPendingPmLineTextOnly()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 rounded-xl text-[11px]">ส่งเฉพาะข้อความ+ลิงก์</button>
                    <button type="button" onclick="closePmLineShareReadyModal()" class="px-4 bg-slate-100 hover:bg-slate-200 text-slate-500 font-bold py-2 rounded-xl text-[11px]">ยกเลิก</button>
                </div>
            </div>`;
        modal.classList.remove('hidden');
    }

    function closePmLineShareReadyModal() {
        isSharingToLineBusy = false;
        revokePendingShareObjectUrls();
        pendingShareFilesPayload = null;
        document.getElementById('pmLineShareReadyModal')?.classList.add('hidden');
    }

    async function confirmPendingPmLineFileShare() {
        const payload = pendingShareFilesPayload;
        if (!payload || !Array.isArray(payload.files) || !payload.files.length) {
            closePmLineShareReadyModal();
            return;
        }
        copyPmTextSafe(payload.baseText);
        try {
            const shareData = (typeof navigator.canShare === 'function' && navigator.canShare({ files: payload.files, text: payload.baseText }))
                ? { files: payload.files, text: payload.baseText }
                : { files: payload.files };
            await navigator.share(shareData);
            if (pendingShareFilesPayload === payload) {
                payload.mode = 'mobile_step2';
                payload.step2Opened = false;
                renderPmLineShareModalContent();
                safeToast('✅ ส่งรูปแล้ว! แตะปุ่มจังหวะที่ 2 เพื่อส่งข้อความตามเข้ากลุ่ม LINE ได้เลยครับ');
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            closePmLineShareReadyModal();
            copyPmTextSafe(payload.textWithLinks);
            openPmLineShareUrlSafe(payload.textWithLinks);
        }
    }

    function sendPendingPmLineStep2Text() {
        const payload = pendingShareFilesPayload;
        if (!payload) return;
        const msg = payload.baseText || payload.textWithLinks || '';
        copyPmTextSafe(msg, '💬 กำลังเปิดแอป LINE เพื่อส่งข้อความตามเข้ากลุ่ม...');
        payload.step2Opened = true;
        renderPmLineShareModalContent();
        openPmLineShareUrlSafe(msg);
    }

    function copyPendingPmLineTextOnly() {
        const payload = pendingShareFilesPayload;
        if (!payload) return;
        copyPmTextSafe(payload.baseText || payload.textWithLinks || '', '📋 คัดลอกข้อความแผนงานแล้ว! กดวางในห้อง LINE ได้เลยครับ');
    }

    function fallbackPendingPmLineTextOnly() {
        const payload = pendingShareFilesPayload;
        closePmLineShareReadyModal();
        if (!payload) return;
        copyPmTextSafe(payload.textWithLinks, '💬 คัดลอกแผนงานพร้อมลิงก์รูปแล้ว กำลังเปิด LINE...');
        openPmLineShareUrlSafe(payload.textWithLinks);
    }

    async function copyPendingPmCombinedImageToClipboard() {
        const payload = pendingShareFilesPayload;
        if (!payload || !payload.combinedPngBlob) return;
        const ok = await writePngBlobToClipboardSafe(payload.combinedPngBlob);
        if (ok) {
            payload.copiedImageDone = true;
            renderPmLineShareModalContent();
            safeToast('🖼️ คัดลอกรูปภาพจริงเข้าคลิปบอร์ดแล้ว! สลับไปกด Ctrl+V ในห้อง LINE PC ได้เลยครับ');
        } else {
            downloadPendingPmSharePhotos(true);
            safeToast('💾 เบราว์เซอร์จำกัดคลิปบอร์ดรูปภาพ จึงดาวน์โหลดไฟล์รูปลงเครื่องให้แทนแล้วครับ');
        }
    }

    async function copySinglePendingPmPhotoToClipboard(idx) {
        const payload = pendingShareFilesPayload;
        const pngBlob = payload?.singlePngBlobs?.[idx];
        if (!pngBlob) return;
        const ok = await writePngBlobToClipboardSafe(pngBlob);
        if (ok) {
            payload.copiedImageDone = true;
            renderPmLineShareModalContent();
            safeToast(`🖼️ คัดลอกรูปที่ ${idx + 1} แล้ว! กด Ctrl+V วางในช่องแชท LINE PC ได้เลยครับ`);
        } else {
            safeToast('⚠️ เบราว์เซอร์ไม่รองรับการคัดลอกรูปเข้าคลิปบอร์ด กรุณากดปุ่มบันทึกรูปลงเครื่องแทนครับ');
        }
    }

    function copyPendingPmLineTextForPc() {
        const payload = pendingShareFilesPayload;
        if (!payload) return;
        copyPmTextSafe(payload.baseText || payload.textWithLinks || '', '📋 คัดลอกข้อความแผนงานแล้ว! สลับไปกด Ctrl+V ส่งตามในห้อง LINE PC ได้เลยครับ');
        payload.copiedTextDone = true;
        renderPmLineShareModalContent();
    }

    function downloadPendingPmSharePhotos(combinedOnly = false) {
        const payload = pendingShareFilesPayload;
        if (!payload) return;
        const triggerDl = (blob, filename) => {
            if (!blob) return;
            const u = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = u;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => { try { URL.revokeObjectURL(u); } catch (e) {} }, 4000);
        };
        if (combinedOnly && payload.combinedPngBlob) {
            triggerDl(payload.combinedPngBlob, `PEA_PM_Photos_${getTodayIso()}.png`);
            return;
        }
        if (Array.isArray(payload.files) && payload.files.length > 0) {
            payload.files.forEach((f, idx) => triggerDl(f, f.name || `PEA_PM_${idx + 1}.jpg`));
            safeToast(`💾 ดาวน์โหลดรูปภาพ ${payload.files.length} ไฟล์ลงเครื่องแล้ว`);
        } else if (payload.combinedPngBlob) {
            triggerDl(payload.combinedPngBlob, `PEA_PM_Photos_${getTodayIso()}.png`);
        }
    }

    async function openPcPmLineShareHelperModal(item, pIds, itemGrp, baseText, textWithLinks) {
        if (isSharingToLineBusy) return;
        isSharingToLineBusy = true;
        revokePendingShareObjectUrls();

        const fallbackThumbUrls = pIds.map(fid => getPmPhotoThumbUrl(fid, 800));
        const payload = {
            mode: 'pc_helper',
            ready: false,
            pIds,
            files: [],
            previewUrls: fallbackThumbUrls,
            combinedPngBlob: null,
            singlePngBlobs: [],
            baseText,
            textWithLinks,
            copiedImageDone: false,
            copiedTextDone: false
        };
        pendingShareFilesPayload = payload;
        renderPmLineShareModalContent();

        try {
            const files = await fetchPmPhotoFilesForShare(pIds, itemGrp);
            if (pendingShareFilesPayload !== payload) return;
            if (files.length > 0) {
                const objUrls = files.map(f => URL.createObjectURL(f));
                pendingShareObjectUrls = objUrls;
                const [combinedPngBlob, singlePngBlobs] = await Promise.all([
                    composePmPhotosGridPngBlob(files),
                    Promise.all(files.map(f => convertPmBlobToPngBlob(f, 1500)))
                ]);
                if (pendingShareFilesPayload !== payload) return;
                payload.files = files;
                payload.previewUrls = objUrls;
                payload.combinedPngBlob = combinedPngBlob;
                payload.singlePngBlobs = singlePngBlobs;
                payload.ready = Boolean(combinedPngBlob);
                renderPmLineShareModalContent();
            } else {
                closePmLineShareReadyModal();
                copyPmTextSafe(textWithLinks, '💬 ดึงไฟล์รูปตรงไม่ได้ จึงคัดลอกข้อความพร้อมลิงก์รูป Drive และเปิด LINE แทนครับ');
                openPmLineShareUrlSafe(textWithLinks);
            }
        } finally {
            isSharingToLineBusy = false;
        }
    }

    function tryBuildCachedPmPhotoFilesSync(photoIds) {
        const cleanIds = normalizePmPhotoIds(photoIds);
        if (!cleanIds.length) return null;
        loadStoredInlinePmPhotos(false);
        const files = [];
        for (let idx = 0; idx < cleanIds.length; idx++) {
            const fid = cleanIds[idx];
            let b = pmPhotoBlobCache.get(fid) || null;
            if (!b && isEmbeddedDataPmPhotoId(fid)) {
                const inlineSrc = pmInlineDataUrlMap.get(fid) || pmCloudSyncDataUrlMap.get(fid) || '';
                if (isValidImageDataUrlPm(inlineSrc)) {
                    b = base64ToBlobPm(inlineSrc);
                    rememberPmPhotoBlob(fid, b);
                }
            }
            if (!b) return null;
            const ext = String(b.type || '').includes('png') ? 'png' : (String(b.type || '').includes('webp') ? 'webp' : 'jpg');
            try {
                files.push(new File([b], `PEA_PM_${idx + 1}.${ext}`, { type: b.type || 'image/jpeg' }));
            } catch (e) {
                return null;
            }
        }
        return files.length === cleanIds.length ? files : null;
    }

    async function shareSinglePmPlanToLine(itemId) {
        const item = getAllVisibleCalendarItems().find(x => x.id === itemId); if (!item) return;
        const { baseText, textWithLinks } = buildSinglePmPlanShareTexts(item);
        const pIds = normalizePmPhotoIds(item);
        const itemGrp = normPmGrp(item.ownerGroup || getActivePmGroup());

        if (!pIds.length) {
            copyPmTextSafe(baseText, '💬 คัดลอกแผนงานและกำลังเปิดแอป LINE...');
            openPmLineShareUrlSafe(baseText);
            return;
        }

        // โหมดคอมพิวเตอร์ (PC): เปิดหน้าต่างช่วยคัดลอกรูปจริง (ClipboardItem PNG) + ข้อความวางใน LINE PC ได้ทันที
        if (!isMobileFileSharePreferred()) {
            return openPcPmLineShareHelperModal(item, pIds, itemGrp, baseText, textWithLinks);
        }

        // โหมดมือถือ (2 จังหวะต่อเนื่อง): หากรูปอยู่ในแคชพร้อมแล้ว ยิง navigator.share ทันทีใน User Gesture เดิม
        if (isSharingToLineBusy) return;
        isSharingToLineBusy = true;
        revokePendingShareObjectUrls();
        copyPmTextSafe(baseText);

        const syncCachedFiles = tryBuildCachedPmPhotoFilesSync(pIds);
        if (syncCachedFiles && syncCachedFiles.length > 0 && typeof navigator.canShare === 'function' && navigator.canShare({ files: syncCachedFiles })) {
            const payload = {
                mode: 'mobile_step1',
                ready: true,
                files: syncCachedFiles,
                pIds,
                baseText,
                textWithLinks,
                step2Opened: false
            };
            pendingShareFilesPayload = payload;
            const shareData = navigator.canShare({ files: syncCachedFiles, text: baseText })
                ? { files: syncCachedFiles, text: baseText }
                : { files: syncCachedFiles };
            try {
                await navigator.share(shareData);
                if (pendingShareFilesPayload === payload) {
                    payload.mode = 'mobile_step2';
                    renderPmLineShareModalContent();
                    safeToast('✅ ส่งรูปแล้ว! แตะปุ่มสีเขียวเพื่อส่งข้อความตามเข้ากลุ่ม LINE ได้เลยครับ');
                }
                return;
            } catch (shareErr) {
                if (shareErr && shareErr.name === 'AbortError') {
                    closePmLineShareReadyModal();
                    return;
                }
                payload.mode = 'mobile_step1';
                renderPmLineShareModalContent();
                return;
            } finally {
                isSharingToLineBusy = false;
            }
        }

        // หากรูปยังไม่อยู่ในแคช ให้เปิดหน้าต่างจังหวะที่ 1 รอโหลดทันที เพื่อไม่ให้เสีย User Gesture ตอนแตะปุ่มส่งรูปบน iOS/Android
        const asyncPayload = {
            mode: 'mobile_step1',
            ready: false,
            files: [],
            pIds,
            baseText,
            textWithLinks,
            step2Opened: false
        };
        pendingShareFilesPayload = asyncPayload;
        renderPmLineShareModalContent();

        try {
            const files = await fetchPmPhotoFilesForShare(pIds, itemGrp);
            if (pendingShareFilesPayload !== asyncPayload) return;
            if (files.length > 0 && typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
                asyncPayload.files = files;
                asyncPayload.ready = true;
                renderPmLineShareModalContent();
                safeToast('✅ เตรียมรูปเสร็จแล้ว! แตะปุ่มสีเขียวเพื่อเลือกกลุ่ม LINE ส่งรูปได้เลยครับ');
                return;
            }
            closePmLineShareReadyModal();
            copyPmTextSafe(textWithLinks, '💬 คัดลอกแผนงานพร้อมลิงก์รูปแล้ว กำลังเปิด LINE...');
            openPmLineShareUrlSafe(textWithLinks);
        } finally {
            isSharingToLineBusy = false;
        }
    }

    function normalizeValidPmLatLonPairSync(rawLat, rawLon) {
        if (rawLat === null || rawLat === undefined || rawLon === null || rawLon === undefined) return null;
        const sLat = String(rawLat).trim(), sLon = String(rawLon).trim();
        if (!sLat || !sLon) return null;
        let lat = Number(sLat), lon = Number(sLon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        if ((Math.abs(lat) > 90 && Math.abs(lon) <= 90 && Math.abs(lat) <= 180) || (lat >= 95 && lat <= 108 && lon >= 4 && lon <= 23)) {
            const tmp = lat; lat = lon; lon = tmp;
        }
        if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
        return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
    }

    function resolvePmSummaryLocationUrl(item, branchPinsMapOpt = null) {
        if (!item) return '';
        const directPair = normalizeValidPmLatLonPairSync(item.lat, item.lon);
        if (directPair) {
            return `https://www.google.com/maps?q=${directPair.lat.toFixed(6)},${directPair.lon.toFixed(6)}`;
        }

        const rawGps = String(item.gpsLink || '').trim();
        if (rawGps && rawGps !== '-') {
            const m3d = rawGps.match(/!3d([+-]?\d+\.\d+)!4d([+-]?\d+\.\d+)/i);
            const mQ = !m3d ? rawGps.match(/[?&](?:q|ll|destination|query|center)=\+?([+-]?\d+\.\d+)\s*(?:,|%2C|\s+)\s*\+?([+-]?\d+\.\d+)/i) : null;
            const mAt = (!m3d && !mQ) ? rawGps.match(/@([+-]?\d+\.\d+)\s*,\s*([+-]?\d+\.\d+)/) : null;
            const urlHit = m3d || mQ || mAt;
            if (urlHit) {
                const p = normalizeValidPmLatLonPairSync(urlHit[1], urlHit[2]);
                if (p) return `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
            }
            if (/^https?:\/\/\S+$/i.test(rawGps)) return rawGps;
            const directTxt = rawGps.match(/^\s*([+-]?\d+\.\d+)\s*(?:,|\s+)\s*([+-]?\d+\.\d+)\s*$/);
            if (directTxt) {
                const p = normalizeValidPmLatLonPairSync(directTxt[1], directTxt[2]);
                if (p) return `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
            }
        }

        const normOz = normalizePmOutageZone(item.oz);
        if (normOz) {
            const sample = getZoneSafeSamplePointPm(normOz);
            const ozPair = sample ? normalizeValidPmLatLonPairSync(sample.lat, sample.lon) : null;
            if (ozPair) return `https://www.google.com/maps?q=${ozPair.lat.toFixed(6)},${ozPair.lon.toFixed(6)}`;
        }

        const itemGrp = normPmGrp(item.ownerGroup || getActivePmGroup());
        let branchPins = null;
        if (branchPinsMapOpt instanceof Map) {
            if (!branchPinsMapOpt.has(itemGrp)) {
                branchPinsMapOpt.set(itemGrp, getVisibleBranchScadaPinsPm(itemGrp));
            }
            branchPins = branchPinsMapOpt.get(itemGrp);
        } else {
            branchPins = getVisibleBranchScadaPinsPm(itemGrp);
        }

        if (Array.isArray(branchPins) && branchPins.length > 0) {
            const chains = getPlanEquipChains(item);
            const candidatePinIds = [];
            if (item.linkedPinId && String(item.linkedPinId).trim()) {
                candidatePinIds.push(String(item.linkedPinId).trim());
            }
            const collectGroupPinIds = (groups) => {
                if (!Array.isArray(groups)) return;
                groups.forEach(g => {
                    if (g && Array.isArray(g.pinIds)) {
                        g.pinIds.forEach(pid => {
                            if (typeof pid === 'string' && pid.trim()) candidatePinIds.push(pid.trim());
                        });
                    }
                });
            };
            collectGroupPinIds(chains.groups22);
            collectGroupPinIds(chains.groups115);
            collectGroupPinIds(item.equipGroups22kV ?? item.eqg22);
            collectGroupPinIds(item.equipGroups115kV ?? item.eqg115);

            for (let k = 0; k < candidatePinIds.length; k++) {
                const pid = candidatePinIds[k];
                const byId = branchPins.find(p => p && p.id === pid);
                const pPair = byId ? normalizeValidPmLatLonPairSync(byId.lat, byId.lon) : null;
                if (pPair) return `https://www.google.com/maps?q=${pPair.lat.toFixed(6)},${pPair.lon.toFixed(6)}`;
            }

            const rawTokens = [
                ...(Array.isArray(chains.chain22) ? chains.chain22 : []),
                ...(Array.isArray(chains.chain115) ? chains.chain115 : []),
                ...(chains.legacyOnly ? String(chains.legacyOnly).split(/\s*(?:➔|->|→|,|;|\|)\s*/g) : [])
            ].map(s => String(s || '').trim()).filter(Boolean);
            const normCodeKey = (s) => String(s || '').replace(/\([^)]*\)/g, ' ').trim().replace(/\s+/g, '').toUpperCase();
            for (let i = 0; i < rawTokens.length; i++) {
                const key = normCodeKey(rawTokens[i]);
                if (!key) continue;
                const matched = branchPins.find(p => {
                    if (!p) return false;
                    const pClean = normCodeKey(p.name);
                    const pRaw = String(p.name || '').trim().replace(/\s+/g, '').toUpperCase();
                    const nClean = normCodeKey(p.scadaNode?.id);
                    const nRaw = String(p.scadaNode?.id || '').trim().replace(/\s+/g, '').toUpperCase();
                    const dispClean = typeof getScadaPinDisplayCodePm === 'function' ? normCodeKey(getScadaPinDisplayCodePm(p, branchPins)) : '';
                    return pClean === key || pRaw === key || (Boolean(nClean) && nClean === key) || (Boolean(nRaw) && nRaw === key) || (Boolean(dispClean) && dispClean === key);
                });
                const pPair = matched ? normalizeValidPmLatLonPairSync(matched.lat, matched.lon) : null;
                if (pPair) return `https://www.google.com/maps?q=${pPair.lat.toFixed(6)},${pPair.lon.toFixed(6)}`;
            }
        }
        return '';
    }

    function resolvePmItemRestoredTimeText(item) {
        if (!item || typeof item !== 'object') return '';
        const explicitRt = normalizePmEtaTimeText(item.restoredTime ?? item.rt);
        if (explicitRt) return explicitRt;
        if (String(item.pubLiveState || '').toLowerCase() === 'restored') {
            const liveRt = normalizePmEtaTimeText(item.pubLiveAt);
            if (liveRt) return liveRt;
        }
        if (item.status === 'done' && item.completedAt) {
            const compMs = new Date(item.completedAt).getTime();
            if (isFinite(compMs) && compMs > 0) {
                return normalizePmEtaTimeText(getBangkokNowParts(compMs).hhmm);
            }
        }
        return '';
    }

    function formatSinglePmSummaryItemForLine(item, idx, opts = {}) {
        const mode = opts.mode || 'day';
        const isGlobal = Boolean(opts.isGlobal);
        const grpPrefix = isGlobal ? `[${normPmGrp(item?.ownerGroup || 'กฟส.บึง')}] ` : '';
        const doneSuffix = item?.status === 'done' ? ' (เสร็จแล้ว)' : '';
        const titleTxt = String(item?.title || '-').trim() || '-';

        const rawTime = String(item?.timeSlot || '').trim() || '-';
        let timeLineVal = rawTime;
        if (mode !== 'day') {
            const cleanIso = normalizePmDateIso(item?.date);
            if (cleanIso) {
                const [y, m, d] = cleanIso.split('-').map(Number);
                const dow = THAI_DAYS_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || '';
                timeLineVal = `${dow ? dow + ' ' : ''}${formatThaiDateShort(cleanIso)} (${rawTime})`;
            }
        }

        const restoredTxt = resolvePmItemRestoredTimeText(item);
        const rawNote = String(item?.note || '').trim();
        const noteTxt = rawNote ? rawNote.replace(/\r?\n/g, '\n   ') : '-';

        const lines = [
            `${idx + 1}. 📌 หัวข้องาน: ${grpPrefix}${titleTxt}${doneSuffix}`,
            `   ⏰ ช่วงเวลาที่ทำ: ${timeLineVal}`
        ];
        if (restoredTxt) {
            lines.push(`   ⏰จ่ายไฟกลับเวลา${restoredTxt}น`);
        }
        lines.push(`   👷 ผู้รับผิดชอบ / รายละเอียดงาน: ${noteTxt}`);
        const mapUrl = resolvePmSummaryLocationUrl(item, opts.branchPinsMap || null);
        if (mapUrl) {
            lines.push(`   📍 พิกัดหมุดแผนงาน: ${mapUrl}`);
        }
        return lines.join('\n');
    }

    function buildPmLineSummaryPayload(sourceItems, rawOpts = {}) {
        const mode = (rawOpts.mode === 'week' || rawOpts.mode === 'month') ? rawOpts.mode : 'day';
        const todayIso = getTodayIso();
        const dayIso = normalizePmDateIso(rawOpts.dayIso) || todayIso;
        const weekStartIso = normalizePmDateIso(rawOpts.weekStartIso) || todayIso;
        const weekEndIso = addDaysToIsoDate(weekStartIso, 6);
        const bkk = getBangkokNowParts(Date.now());
        const year = Number(rawOpts.year) || bkk.year;
        const month = (typeof rawOpts.month === 'number' && rawOpts.month >= 0 && rawOpts.month <= 11) ? rawOpts.month : bkk.month;
        const monthPrefix = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-`;
        const includeDone = Boolean(rawOpts.includeDone);
        const scopeLabel = rawOpts.scopeLabel || getActivePmScopeLabel();
        const isGlobal = rawOpts.isGlobal !== undefined ? Boolean(rawOpts.isGlobal) : isPmAdminGlobalScope();

        const list = Array.isArray(sourceItems) ? sourceItems : [];
        const rangeItems = list.filter(it => {
            if (!it || it.pmDeleted) return false;
            const d = normalizePmDateIso(it.date);
            if (!d) return false;
            if (mode === 'day') return d === dayIso;
            if (mode === 'week') return d >= weekStartIso && d <= weekEndIso;
            return d.startsWith(monthPrefix);
        }).sort((a, b) =>
            String(normalizePmDateIso(a.date) || a.date || '').localeCompare(String(normalizePmDateIso(b.date) || b.date || '')) ||
            String(a.timeSlot || '').localeCompare(String(b.timeSlot || '')) ||
            String(a.title || '').localeCompare(String(b.title || ''), 'th')
        );

        const pendingItems = rangeItems.filter(it => it.status !== 'done');
        const selectedItems = includeDone ? rangeItems : pendingItems;

        let header = '';
        if (mode === 'day') {
            header = `📋 สรุปแผนงานบำรุงรักษารายวัน (${scopeLabel})\n🗓️ ประจำวัน: ${formatThaiDateFull(dayIso)}`;
        } else if (mode === 'week') {
            header = `📋 สรุปแผนงานบำรุงรักษารอบ 7 วัน (${scopeLabel})\n🗓️ ช่วงวันที่: ${formatThaiDateShort(weekStartIso)} - ${formatThaiDateShort(weekEndIso)}`;
        } else {
            header = `📋 สรุปแผนงานบำรุงรักษาทั้งเดือน (${scopeLabel})\n🗓️ ประจำเดือน: ${THAI_MONTHS[month]} ${year + 543}`;
        }

        const branchPinsMap = new Map();
        const body = selectedItems.length > 0
            ? selectedItems.map((it, idx) => formatSinglePmSummaryItemForLine(it, idx, { mode, isGlobal, includeDone, branchPinsMap })).join('\n\n')
            : '(ไม่มีรายการแผนงานในช่วงเวลาที่เลือก)';

        return {
            text: `${header}\n━━━━━━━━━━━━━━━━━━\n${body}`,
            totalCount: rangeItems.length,
            pendingCount: pendingItems.length,
            selectedCount: selectedItems.length,
            dayIso,
            weekStartIso,
            weekEndIso,
            year,
            month
        };
    }

    function renderPmLineSummaryModalUI(forceResetText = true) {
        const modal = document.getElementById('pmLineSummaryModal');
        if (!modal) return;
        const scopeBadge = document.getElementById('pmLineSumScopeBadge');
        if (scopeBadge) scopeBadge.textContent = `🏢 ${getActivePmScopeLabel()}`;

        ['day', 'week', 'month'].forEach(m => {
            const btn = document.getElementById(`pmLineSumModeBtn-${m}`);
            const pnl = document.getElementById(`pmLineSumCtrl-${m}`);
            if (btn) {
                btn.className = pmLineSummaryMode === m
                    ? 'py-1.5 px-2 rounded-lg bg-[#00B900] text-white font-extrabold text-xs shadow'
                    : 'py-1.5 px-2 rounded-lg text-slate-600 hover:bg-slate-300/60 font-bold text-xs transition';
            }
            if (pnl) pnl.classList.toggle('hidden', pmLineSummaryMode !== m);
        });

        const dayInp = document.getElementById('pmLineSumDayInput');
        if (dayInp && dayInp.value !== pmLineSummaryDayIso) dayInp.value = pmLineSummaryDayIso;

        const weekInp = document.getElementById('pmLineSumWeekStartInput');
        if (weekInp && weekInp.value !== pmLineSummaryWeekStartIso) weekInp.value = pmLineSummaryWeekStartIso;

        const payload = buildPmLineSummaryPayload(getAllVisibleCalendarItems(), {
            mode: pmLineSummaryMode,
            dayIso: pmLineSummaryDayIso,
            weekStartIso: pmLineSummaryWeekStartIso,
            year: pmLineSummaryYear,
            month: pmLineSummaryMonth,
            includeDone: pmLineSummaryIncludeDone
        });

        pmLineSummaryLastCount = payload.selectedCount;

        const weekBadge = document.getElementById('pmLineSumWeekRangeBadge');
        if (weekBadge) weekBadge.textContent = `${formatThaiDateShort(payload.weekStartIso)} - ${formatThaiDateShort(payload.weekEndIso)}`;

        const monthLbl = document.getElementById('pmLineSumMonthLabel');
        if (monthLbl) monthLbl.textContent = `${THAI_MONTHS[payload.month]} ${payload.year + 543}`;

        const pendBtn = document.getElementById('pmLineSumFilterPendingBtn');
        const allBtn = document.getElementById('pmLineSumFilterAllBtn');
        if (pendBtn) {
            pendBtn.textContent = `⏳ เฉพาะงานรอทำ (${payload.pendingCount})`;
            pendBtn.className = !pmLineSummaryIncludeDone
                ? 'py-1.5 px-2.5 rounded-xl border-2 border-emerald-600 bg-emerald-50 text-emerald-900 text-[11px] font-extrabold shadow-sm transition'
                : 'py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-[11px] font-bold transition';
        }
        if (allBtn) {
            allBtn.textContent = `📋 รวมงานเสร็จแล้ว (${payload.totalCount})`;
            allBtn.className = pmLineSummaryIncludeDone
                ? 'py-1.5 px-2.5 rounded-xl border-2 border-indigo-600 bg-indigo-50 text-indigo-900 text-[11px] font-extrabold shadow-sm transition'
                : 'py-1.5 px-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-[11px] font-bold transition';
        }

        const cntBadge = document.getElementById('pmLineSumCountBadge');
        if (cntBadge) {
            cntBadge.textContent = payload.selectedCount > 0 ? `พร้อมส่ง ${payload.selectedCount} งาน` : 'ไม่มีรายการในช่วงนี้';
            cntBadge.className = payload.selectedCount > 0 ? 'text-[11px] font-extrabold text-emerald-700' : 'text-[11px] font-bold text-rose-600';
        }

        const area = document.getElementById('pmLineSummaryTextarea');
        if (area) {
            if (forceResetText || !pmLineSummaryLastAutoText || area.value === pmLineSummaryLastAutoText) {
                area.value = payload.text;
                pmLineSummaryLastAutoText = payload.text;
            }
        }

        const sendBtn = document.getElementById('pmLineSumSendBtn');
        if (sendBtn) {
            sendBtn.disabled = payload.selectedCount === 0;
            sendBtn.className = payload.selectedCount > 0
                ? 'flex-[1.35] bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow transition'
                : 'flex-[1.35] bg-slate-300 text-slate-500 font-extrabold py-2.5 px-4 rounded-xl text-xs cursor-not-allowed';
        }
    }

    function openPmLineSummaryModal(presetModeOpt = null) {
        injectPmModalsDOM();
        ensurePmOutageZoneUiInjected();
        const todayIso = getTodayIso();
        const baseIso = normalizePmDateIso(selectedDateIso) || todayIso;
        const bkk = getBangkokNowParts(Date.now());
        pmLineSummaryDayIso = baseIso;
        pmLineSummaryWeekStartIso = baseIso;
        pmLineSummaryYear = viewYear || bkk.year;
        pmLineSummaryMonth = (typeof viewMonth === 'number' && viewMonth >= 0 && viewMonth <= 11) ? viewMonth : bkk.month;
        pmLineSummaryIncludeDone = false;
        pmLineSummaryLastAutoText = '';

        if (presetModeOpt === 'day' || presetModeOpt === 'week' || presetModeOpt === 'month') {
            pmLineSummaryMode = presetModeOpt;
        } else if (currentFilterStatus === 'all') {
            pmLineSummaryMode = 'month';
        } else {
            pmLineSummaryMode = 'day';
        }

        renderPmLineSummaryModalUI(true);
        document.getElementById('pmLineSummaryModal')?.classList.remove('hidden');
    }

    function closePmLineSummaryModal() {
        document.getElementById('pmLineSummaryModal')?.classList.add('hidden');
    }

    function setPmLineSummaryMode(mode) {
        if (mode !== 'day' && mode !== 'week' && mode !== 'month') return;
        pmLineSummaryMode = mode;
        renderPmLineSummaryModalUI();
    }

    function setPmLineSummaryIncludeDone(incDone) {
        pmLineSummaryIncludeDone = Boolean(incDone);
        renderPmLineSummaryModalUI();
    }

    function onPmLineSummaryDayInputChange(val) {
        const clean = normalizePmDateIso(val);
        if (!clean) return;
        pmLineSummaryDayIso = clean;
        renderPmLineSummaryModalUI();
    }

    function stepPmLineSummaryDay(deltaDays) {
        pmLineSummaryDayIso = addDaysToIsoDate(pmLineSummaryDayIso || getTodayIso(), deltaDays);
        renderPmLineSummaryModalUI();
    }

    function setPmLineSummaryDayPreset(preset) {
        const todayIso = getTodayIso();
        if (preset === 'tomorrow') pmLineSummaryDayIso = addDaysToIsoDate(todayIso, 1);
        else if (preset === 'calendar') pmLineSummaryDayIso = normalizePmDateIso(selectedDateIso) || todayIso;
        else pmLineSummaryDayIso = todayIso;
        renderPmLineSummaryModalUI();
    }

    function onPmLineSummaryWeekStartChange(val) {
        const clean = normalizePmDateIso(val);
        if (!clean) return;
        pmLineSummaryWeekStartIso = clean;
        renderPmLineSummaryModalUI();
    }

    function stepPmLineSummaryWeek(deltaDays) {
        pmLineSummaryWeekStartIso = addDaysToIsoDate(pmLineSummaryWeekStartIso || getTodayIso(), deltaDays);
        renderPmLineSummaryModalUI();
    }

    function setPmLineSummaryWeekPreset(preset) {
        const todayIso = getTodayIso();
        if (preset === 'this_monday') pmLineSummaryWeekStartIso = getMondayOfIsoWeek(todayIso);
        else if (preset === 'next_monday') pmLineSummaryWeekStartIso = addDaysToIsoDate(getMondayOfIsoWeek(todayIso), 7);
        else pmLineSummaryWeekStartIso = todayIso;
        renderPmLineSummaryModalUI();
    }

    function stepPmLineSummaryMonth(deltaMonths) {
        const dt = new Date(Date.UTC(pmLineSummaryYear, pmLineSummaryMonth + Number(deltaMonths || 0), 1));
        pmLineSummaryYear = dt.getUTCFullYear();
        pmLineSummaryMonth = dt.getUTCMonth();
        renderPmLineSummaryModalUI();
    }

    function resetPmLineSummaryMonthPreset(preset) {
        const bkk = getBangkokNowParts(Date.now());
        if (preset === 'calendar' && viewYear && typeof viewMonth === 'number') {
            pmLineSummaryYear = viewYear;
            pmLineSummaryMonth = viewMonth;
        } else {
            pmLineSummaryYear = bkk.year;
            pmLineSummaryMonth = bkk.month;
        }
        renderPmLineSummaryModalUI();
    }

    function copyPmLineSummaryTextOnly() {
        const area = document.getElementById('pmLineSummaryTextarea');
        const txt = String(area?.value || '').trim();
        if (!txt || pmLineSummaryLastCount <= 0) {
            safeToast('⚠️ ไม่มีรายการแผนงานในช่วงเวลาที่เลือก');
            return;
        }
        copyPmTextSafe(txt, `📋 คัดลอกสรุปแผนงาน (${pmLineSummaryLastCount} งาน) เรียบร้อยแล้ว!`);
        try { area?.select(); document.execCommand('copy'); } catch (e) {}
    }

    async function confirmSendPmLineSummaryToLine() {
        const area = document.getElementById('pmLineSummaryTextarea');
        const txt = String(area?.value || '').trim();
        if (!txt || pmLineSummaryLastCount <= 0) {
            safeToast('⚠️ ไม่มีรายการแผนงานในช่วงเวลาที่เลือกสำหรับส่งเข้า LINE');
            return;
        }
        copyPmTextSafe(txt, '💬 คัดลอกสรุปแผนงานแล้ว กำลังเปิด LINE...');
        const encoded = encodeURIComponent(txt);
        if (encoded.length > 11500 && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && isMobileFileSharePreferred()) {
            try {
                await navigator.share({ text: txt });
                return;
            } catch (err) {
                if (err && err.name === 'AbortError') return;
            }
        }
        if (encoded.length > 11500) {
            let safeCut = txt.slice(0, 1800);
            while (encodeURIComponent(safeCut).length > 10500 && safeCut.length > 200) {
                safeCut = safeCut.slice(0, safeCut.length - 120);
            }
            openPmLineShareUrlSafe(`${safeCut}\n\n...(ข้อความยาว ระบบคัดลอกสรุปครบทั้ง ${pmLineSummaryLastCount} งานไว้ในคลิปบอร์ดแล้ว กดวาง Paste ในแชท LINE ได้เลยครับ)`);
            return;
        }
        openPmLineShareUrlSafe(txt);
    }

    async function shareDailyOrAlertSummaryToLine(presetModeOpt = null) {
        openPmLineSummaryModal(presetModeOpt);
    }

    function sanitizeSpreadsheetCellPm(val) {
        const s = String(val ?? '');
        if (!s || s === '-') return s;
        return /^[=+\-@]/.test(s.trimStart()) ? `'${s}` : s;
    }

    async function exportPmPlansToExcel() {
        const items = getAllVisibleCalendarItems(); if (!items.length) { safeToast('⚠️ ยังไม่มีข้อมูลแผนงานสำหรับส่งออก'); return; }
        const myGrp = getActivePmGroup();
        const scopeSlug = (isPmAdminGlobalScope() ? 'All_Branches' : myGrp).replace(/\s+/g, '_');
        const baseFn = `PM_Schedule_${scopeSlug}_${getTodayIso()}`;
        const headers = ['ลำดับ', 'กลุ่มสังกัด', 'วันที่กำหนด', 'เวลาปฏิบัติงาน', 'ประเภทงาน', 'หัวข้อแผนงาน', 'สถานะสวิชชิ่งดับไฟ', 'สถานะแจ้งดับไฟหน้างาน', 'เงื่อนไขเวลาเตือน', 'เตือนล่วงหน้า(วัน)', 'ระบบ 22kV (ไฟดับจาก...ถึง...)', 'ระบบ 115kV (ไฟดับจาก...ถึง...)', 'รหัสอุปกรณ์รวม', 'วงจร', 'รายละเอียด', 'พื้นที่แจ้งไฟดับประชาชน', 'สถานะ', 'ผู้ทำเสร็จ', 'ลิงก์พิกัดหมุด', 'ลิงก์รูปภาพประกอบ'];
        const rows = items.map((it, i) => {
            const pIds = normalizePmPhotoIds(it);
            const swLbl = getPmSwitchingStatusLabel(it.switchingStatus) || '-';
            const snLbl = getPmSiteNotifyStatusLabel(it.siteNotifyStatus) || '-';
            const ch = getPlanEquipChains(it);
            return [
                String(i + 1),
                sanitizeSpreadsheetCellPm(normPmGrp(it.ownerGroup || myGrp)),
                formatThaiDateShort(it.date),
                sanitizeSpreadsheetCellPm(it.timeSlot || '-'),
                getCategoryMeta(it.category).name,
                sanitizeSpreadsheetCellPm(it.title || '-'),
                swLbl,
                snLbl,
                getPlanEffectiveAlertConfig(it).badgeLabel,
                String(it.notifyDaysBefore ?? 3),
                sanitizeSpreadsheetCellPm(ch.txt22 || '-'),
                sanitizeSpreadsheetCellPm(ch.txt115 || '-'),
                sanitizeSpreadsheetCellPm(formatPmAllEquipSummaryText(it) || '-'),
                sanitizeSpreadsheetCellPm(it.feeder || '-'),
                sanitizeSpreadsheetCellPm(it.note || '-'),
                sanitizeSpreadsheetCellPm(it.pubPlaces || '-'),
                it.status === 'done' ? 'เสร็จสิ้นแล้ว' : 'รอดำเนินการ',
                sanitizeSpreadsheetCellPm(it.completedBy || '-'),
                (!isNaN(parseFloat(it.lat)) && !isNaN(parseFloat(it.lon))) ? `https://www.google.com/maps?q=${Number(it.lat).toFixed(6)},${Number(it.lon).toFixed(6)}` : '-',
                pIds.length > 0 ? pIds.map((fid, pIdx) => isEmbeddedDataPmPhotoId(fid) ? `[แนบรูปในคลาวด์ชีต #${pIdx + 1}]` : getPmPhotoDriveViewUrl(fid)).join(' | ') : '-'
            ];
        });
        if ((await loadPmXlsxSafe()) && typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
            XLSX.utils.book_append_sheet(wb, ws, 'หมุดแผนงาน_PM');
            XLSX.writeFile(wb, `${baseFn}.xlsx`);
            safeToast(`📊 ส่งออกไฟล์ Excel (${items.length} แผนงาน) สำเร็จ!`);
        } else if (Core && typeof Core.downloadCsvFallback === 'function') {
            Core.downloadCsvFallback(headers, rows, `${baseFn}.csv`);
        }
    }

    function updatePmSoundAndNotifButtonsUI() {
        const sndBtn = document.getElementById('pmSoundToggleBtn'); if (sndBtn) sndBtn.textContent = isPmSoundEnabled ? '🔔 เสียง: เปิด' : '🔕 เสียง: ปิด';
        const repBtn = document.getElementById('pmRepeatMinToggleBtn');
        if (repBtn) { repBtn.textContent = isPmRepeatEveryMin ? '🔁 เตือนซ้ำทุกนาที: เปิด' : '🔁 เตือนซ้ำทุกนาที: ปิด'; repBtn.className = isPmRepeatEveryMin ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition' : 'bg-white/15 hover:bg-white/25 text-white/85 px-2.5 py-1 rounded-xl text-[11px] font-bold transition'; }
        const popRepBtn = document.getElementById('pmPopupRepeatMinToggleBtn');
        if (popRepBtn) { popRepBtn.textContent = isPmRepeatEveryMin ? '🔁 เตือนซ้ำ: เปิด' : '🔁 เตือนซ้ำ: ปิด'; popRepBtn.className = isPmRepeatEveryMin ? 'shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg font-extrabold text-[10.5px] shadow-sm transition' : 'shrink-0 bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded-lg font-bold text-[10.5px] transition'; }
        const repHint = document.getElementById('pmAlertRepeatStatusHint');
        if (repHint) { repHint.textContent = isPmRepeatEveryMin ? '🔊 เตือนซ้ำทุก 1 นาที จนกว่าจะกดรับทราบ' : '🔔 โหมดเตือนครั้งเดียวต่อรอบเวลา (ปิดเตือนซ้ำ)'; repHint.className = isPmRepeatEveryMin ? 'font-extrabold text-rose-700' : 'font-semibold text-slate-600'; }
        const permBtn = document.getElementById('pmNotifPermBtn'); if (permBtn && 'Notification' in window) permBtn.textContent = Notification.permission === 'granted' ? '📲 แจ้งเตือน: เปิดแล้ว' : '📲 แจ้งเตือนเครื่อง';
    }
    function togglePmSoundSetting() { ensurePmAudioUnlocked(); isPmSoundEnabled = !isPmSoundEnabled; rawSet(PM_SOUND_KEY, String(isPmSoundEnabled)); updatePmSoundAndNotifButtonsUI(); if (isPmSoundEnabled) playPmAlertChime(false); safeToast(isPmSoundEnabled ? '🔔 เปิดเสียงเตือนแผนงานแล้ว' : '🔕 ปิดเสียงเตือนแผนงานแล้ว'); }
    function togglePmRepeatEveryMinSetting() {
        ensurePmAudioUnlocked(); isPmRepeatEveryMin = !isPmRepeatEveryMin; rawSet(PM_REPEAT_EVERY_MIN_KEY, String(isPmRepeatEveryMin));
        if (isPmRepeatEveryMin) { lastRepeatAlertMinuteKey = ''; if (!isPmSoundEnabled) { isPmSoundEnabled = true; rawSet(PM_SOUND_KEY, 'true'); } playPmAlertChime(false); }
        updatePmSoundAndNotifButtonsUI(); safeToast(isPmRepeatEveryMin ? '🔁 เปิดเสียงเตือนรัวซ้ำทุก 1 นาที (จนกว่าจะกดรับทราบ)' : '🔕 ปิดการเตือนซ้ำทุกนาทีแล้ว (เตือนเฉพาะเมื่อถึงเวลา)');
    }
    async function requestPmBrowserNotificationPermission() {
        ensurePmAudioUnlocked(); if (!('Notification' in window)) { safeToast('⚠️ เบราว์เซอร์นี้ไม่รองรับ System Notification'); return; }
        const perm = await Notification.requestPermission(); updatePmSoundAndNotifButtonsUI();
        if (perm === 'granted') { safeToast('✅ เปิดแจ้งเตือนมุมจอเรียบร้อย (ทำงานได้แม้อยู่หน้าล็อกอิน)!'); checkAndTriggerScheduledPmAlerts(true); }
    }

    let isClockTickRunning = false;
    let lastWakeTriggerMs = 0;
    async function checkExactScheduleClockTick() {
        if (isClockTickRunning) return;
        rememberActiveAuthForLoggedOutAlerts();
        if ((Core && Core.isEmbeddedIframe) || !hasRememberedPmSession()) return;
        const bkk = getBangkokNowParts(Date.now());
        const min = bkk.minutes, curMin = bkk.hours * 60 + min;
        const minKey = `${bkk.isoDate}_${bkk.hhmm}`;
        if (minKey === lastCheckedAlertMinuteKey) return;
        isClockTickRunning = true; lastCheckedAlertMinuteKey = minKey;
        try {
            if (!isUserCurrentlyLoggedIn()) {
                const hasAlertNextMin = getAlertCandidatesForToday().some(it => getPlanEffectiveAlertConfig(it).allTimes.some(t => timeHHMMToMinutes(t) === (curMin + 1) % 1440));
                if (hasAlertNextMin || min % 5 === 0) await pullPmPlansWhileLoggedOut();
            } else { syncPmPlansFromLocationsMap(); if (min % 5 === 0) refreshPmAllViews(); }
            checkAndTriggerScheduledPmAlerts(false);
        } finally { isClockTickRunning = false; }
    }
    function triggerWakeScheduleCheck() {
        if (document.hidden) return;
        const nowMs = Date.now();
        if (nowMs - lastWakeTriggerMs < 1500) return;
        lastWakeTriggerMs = nowMs; lastCheckedAlertMinuteKey = ''; checkExactScheduleClockTick();
    }
    function _safeOpenPmCalendarModal(presetDateIso = null) {
        if (!isUserCurrentlyLoggedIn()) { safeToast('🔐 กรุณาเข้าสู่ระบบก่อนเปิดจัดการปฏิทินแผนงาน'); (document.getElementById('loginUsername') || document.getElementById('techUsername'))?.focus(); return; }
        return openPmCalendarModal(presetDateIso);
    }

    window.addEventListener('storage', e => {
        if (e.key === PM_REPEAT_EVERY_MIN_KEY) { isPmRepeatEveryMin = e.newValue !== 'false'; updatePmSoundAndNotifButtonsUI(); }
        else if (e.key === PM_SOUND_KEY) { isPmSoundEnabled = e.newValue !== 'false'; updatePmSoundAndNotifButtonsUI(); }
        else if (e.key && e.key.startsWith(PM_GROUP_AI_KEY_PREFIX)) { resetPmVisionModelCaches(); updateGroupAiKeyButtonsUI(); }
        else if (e.key === PM_ACK_LOG_KEY && !hasAnyUnackedActiveAlertNow()) { isPopupOpenedByForcePreview = false; document.getElementById('pmAlertPopupModal')?.classList.add('hidden'); }
    });

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        for (const hostModalId of ['customConfirmModal', 'customAlertModal', 'customPromptModal', 'peaCriticalImpactAlertModal']) {
            const hEl = document.getElementById(hostModalId);
            if (hEl && !hEl.classList.contains('hidden')) return;
        }
        const aiKeyModalEl = document.getElementById('pmAiKeyConfigModal');
        if (aiKeyModalEl && !aiKeyModalEl.classList.contains('hidden')) {
            e.stopPropagation();
            return closePmAiKeyModal();
        }
        for (const hostModalId of ['peaGridSafetyModal', 'peaKytModal', 'peaScadaEngAuditModal', 'peaLinePatrolModal', 'peaShiftHandoverModal']) {
            const hEl = document.getElementById(hostModalId);
            if (hEl && !hEl.classList.contains('hidden')) return;
        }
        const fbPromptEl = document.getElementById('pmFallbackPromptModal');
        if (fbPromptEl && !fbPromptEl.classList.contains('hidden')) {
            e.stopPropagation();
            fbPromptEl.classList.add('hidden');
            return;
        }
        for (const [mId, fn] of [
            ['pmLineShareReadyModal', closePmLineShareReadyModal],
            ['pmLineSummaryModal', closePmLineSummaryModal],
            ['pmPublicAnnounceModal', closePmPublicAnnounceModal],
            ['pmPhotoLightboxModal', closePmPhotoLightbox],
            ['pmSimReturnFloatingBar', returnFromScadaSimToPmModal],
            ['pmAiKeyConfigModal', closePmAiKeyModal]
        ]) {
            const mEl = document.getElementById(mId);
            if (mEl && !mEl.classList.contains('hidden')) { e.stopPropagation(); return fn(); }
        }
        if (isMiniMapFullscreen) { e.stopPropagation(); return togglePmMiniMapFullscreen(false); }
        const alertEl = document.getElementById('pmAlertPopupModal');
        if (alertEl && !alertEl.classList.contains('hidden')) {
            e.stopPropagation();
            isPopupOpenedByForcePreview = false;
            alertEl.classList.add('hidden');
            return;
        }
        const formEl = document.getElementById('pmPlanFormModal');
        if (formEl && !formEl.classList.contains('hidden')) { e.stopPropagation(); return closePmPlanFormModal(); }
        if (pmPinDropModeActive || pmPinMoveTargetId) { e.stopPropagation(); return cancelPmMapInteractiveModes(); }
        const calEl = document.getElementById('pmCalendarModal');
        if (calEl && !calEl.classList.contains('hidden')) { e.stopPropagation(); return closePmCalendarModal(); }
    });

    bindLeafletMapHooks();
    if (Core && typeof Core.onRealtimeChange === 'function') {
        Core.onRealtimeChange(keys => {
            if (!Array.isArray(keys)) return;
            if (keys.some(k => k === 'elec_app_current_group' || k === 'elec_user_accounts' || k === 'elec_app_current_role')) {
                renderPmModalAdminBranchBar();
                updateGroupAiKeyButtonsUI();
                refreshPmAllViews();
            }
            if (keys.some(k => k === 'elec_tech_locations_map' || k === PM_STORAGE_KEY)) syncPmPlansFromLocationsMap();
            if (keys.some(k => k === 'elec_labeled_places_list' || k === 'elec_deleted_labeled_places_map')) refreshPmAllViews();
        });
    }

    Object.assign(window, {
        openPmCalendarModal: _safeOpenPmCalendarModal, closePmCalendarModal, onPmModalAdminBranchChange,
        setPmDesktopModalWidth, changePmCalendarMonth, jumpPmCalendarToday,
        selectPmCalendarDate, setPmListStatusFilter, toggleShowScadaDueOnCalendar, togglePmTechStripCollapse,
        switchCalendarLeftViewMode, fitCalendarEmbeddedMapPins, toggleShowPmPinsOnMaps, cyclePmMapFilterMode,
        togglePmPinDropMode, startMovePmPlanPinOnMap, cancelPmMapInteractiveModes, focusPmPlanPinOnMap,
        togglePmQuickInlineBox, focusQuickInlineInputForDate, startPmQuickVoiceInput, expandQuickInputToFullModal,
        submitQuickInlinePmPlan, quickEditPmPlanTitle, syncQuickAlertTimeLabel, clearQuickAlertTimeInput,
        onPmAlertModeChange, addPmCustomTimeChip, removePmCustomTimeChip,
        selectPmFormPinColor, selectPmSwitchingStatus, selectPmSiteNotifyStatus, quickCyclePmPrepStatus,
        setFormMiniMapPickTarget, activatePmMiniMapEquipPick,
        addPmEquipCircuitGroup, removePmEquipCircuitGroup, onPmEquipCircuitInput,
        addPmEquipChainSlot, removePmEquipChainSlot,
        clearPmEquipChainSlots, onPmEquipSlotInput, onPmScadaChainDropdownPick,
        onLegacyPmEquipCodeInputSync, onLegacyPmFeederInputSync,
        onFormMiniMapScadaPinClick, openPmPlanInScadaSimulation, returnFromScadaSimToPmModal,
        togglePmFormMiniMap, onPmCoordTextManualInput, onPmScadaEquipPick, fillPmCurrentMobileGps,
        openPmPlanFormModal, closePmPlanFormModal, savePmPlanFromModal, deletePmPlanFromModal, quickDeletePmPlanCard,
        clearCurrentPmPlanFormDraft,
        autoResizePmNoteInput, ensurePmNoteVisibleOnFocus, startPmNoteVoiceInput,
        togglePmPlanCompleteStatus, navigatePmPlanGps, shareSinglePmPlanToLine, shareDailyOrAlertSummaryToLine,
        openPmLineSummaryModal, closePmLineSummaryModal, setPmLineSummaryMode, setPmLineSummaryIncludeDone,
        onPmLineSummaryDayInputChange, stepPmLineSummaryDay, setPmLineSummaryDayPreset,
        onPmLineSummaryWeekStartChange, stepPmLineSummaryWeek, setPmLineSummaryWeekPreset,
        stepPmLineSummaryMonth, resetPmLineSummaryMonthPreset, copyPmLineSummaryTextOnly, confirmSendPmLineSummaryToLine,
        buildPmLineSummaryPayload, buildSinglePmPlanShareTexts, resolvePmSummaryLocationUrl, getActiveCalendarMapPinItems, getPlottablePmMapPins,
        exportPmPlansToExcel, togglePmSoundSetting, togglePmRepeatEveryMinSetting, requestPmBrowserNotificationPermission, acknowledgeCurrentPmAlertRound,
        triggerPmPhotoInput, handlePmModalPhotoSelect, removePmModalPhotoAt, handlePmQuickPhotoSelect, removePmQuickPhotoAt,
        openPmPhotoLightbox, openPmRawPhotoLightbox, closePmPhotoLightbox, stepPmPhotoLightbox, shareFromPmPhotoLightbox,
        confirmPendingPmLineFileShare, sendPendingPmLineStep2Text, copyPendingPmLineTextOnly,
        copyPendingPmCombinedImageToClipboard, copySinglePendingPmPhotoToClipboard, copyPendingPmLineTextForPc,
        downloadPendingPmSharePhotos, fallbackPendingPmLineTextOnly, closePmLineShareReadyModal, rememberPmPhotoBlob,
        onTogglePmPublicOutage, setPmZoneDrawSubMode, onPmCircleRadiusInput,
        undoLastPmZonePolyPoint, clearPmZonePolygon, togglePmMiniMapFullscreen,
        openPublicOutageMapPage, copyPublicOutageMapLink,
        extractPlacesInCurrentOutageZone, addManualTempPubPlace, removeTempPubPlaceAt,
        clearAllTempPubPlaces, onPubPlacesTextareaInput, startPmZonePlaceVoiceInput,
        openPmPublicAnnounceModal, closePmPublicAnnounceModal, switchPmAnnounceStyle,
        copyPmPublicAnnounceText, sharePmPublicAnnounceToLine,
        saveDraftFromAnnounceModalOnly, enableRadarAndSaveDraftFromAnnounce,
        openPmAiKeyModal, closePmAiKeyModal, savePmGroupAiKeyFromModal,
        clearPmGroupAiKeyFromModal, skipAiAndExtractBasicZonePlaces,
        openPmLiveRadarStatusModal, closePmLiveRadarStatusModal,
        selectQuickLiveRadarState, saveQuickPmLiveRadarStatus,
        onFormLiveRadarStateChange, applyQuickLiveEtaPreset,
        appendCriticalPlacesNoteToPmForm, focusConflictPmPlanFromAlert,
        analyzeCurrentDraftZoneConflictsPm, updatePmZoneConflictAlertUI,
        createPmPlanFromLinePatrol, openScadaEquipOperateFromPm,
        __peaPmTestHooks: {
            computePmMarkerPixelOffsets,
            buildPmVisualBoxForOffsetPm,
            calcRectOverlapAreaPm,
            resolvePmRelatedOperateScadaPins,
            sanitizeScadaPinIdForFocusPm,
            getAllMapScopeScadaPinsPm,
            renderPmPinsOnTargetMap,
            resolvePmItemRestoredTimeText,
            formatSinglePmSummaryItemForLine,
            buildPmLineSummaryPayload,
            buildSinglePmPlanShareTexts,
            uploadSinglePmPhotoFile,
            isInlinePmPhotoId,
            isSheetVaultPmPhotoId,
            isEmbeddedDataPmPhotoId,
            rememberInlinePmPhotoData,
            ingestIncomingPmInlinePhotosMap,
            writePmShardsIntoLocMap,
            getPmPhotoThumbUrl,
            getPmPhotoDirectUrl,
            getPmPhotoDriveViewUrl,
            fetchPmPhotoFilesForShare,
            tryBuildCachedPmPhotoFilesSync,
            getFormMiniMapState: () => ({ isFormMiniMapOpen, isMiniMapFullscreen, tempPubEnabled })
        }
    });

    function ensureSwitchTechTabWrapped() {
        if (typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__pmWrapped && !window.switchTechMainTab.__isPeaScadaCoreStub) {
            const origSwitch = window.switchTechMainTab;
            const wrapped = function (...args) {
                const res = origSwitch.apply(this, args);
                setTimeout(() => { injectPmButtonsIntoScadaToolbar(); renderAllExternalPmMapLayers(); }, 180);
                return res;
            };
            wrapped.__pmWrapped = true;
            window.switchTechMainTab = wrapped;
        }
    }

    function bootstrapPmCalendarModule() {
        rememberActiveAuthForLoggedOutAlerts(); bindLeafletMapHooks(); injectPmCalendarStyles(); injectPmModalsDOM(); ensurePmOutageZoneUiInjected(); injectQuickAddBoxIntoCalendar();
        injectPmHeaderButtonsAndStrip();
        loadPmPlansFromStorage(); syncPmPlansFromLocationsMap(); updatePmSoundAndNotifButtonsUI(); updateGroupAiKeyButtonsUI();
        if (isUserCurrentlyLoggedIn()) {
            refreshPmAllViews();
            try {
                const urlQ = new URLSearchParams(window.location.search || '');
                if (urlQ.get('openPm') === '1') {
                    const pmDateParam = normalizePmDateIso(urlQ.get('pmDate') || '');
                    setTimeout(() => openPmCalendarModal(pmDateParam || null), 60);
                }
            } catch (eUrlPm) {}
        }
        ensureSwitchTechTabWrapped();
        if (window.PeaIdbStore?.ready) {
            window.PeaIdbStore.ready.then(() => {
                loadPmPlansFromStorage(); syncPmPlansFromLocationsMap();
                if (isUserCurrentlyLoggedIn()) refreshPmAllViews();
            }).catch(() => {});
        }
        let lastKnownLoginState = isUserCurrentlyLoggedIn();
        let lastKnownScopeKey = isPmAdminGlobalScope() ? '__ALL__' : getActivePmGroup();
        setInterval(() => {
            ensureSwitchTechTabWrapped();
            const nowLogged = isUserCurrentlyLoggedIn();
            const nowScopeKey = isPmAdminGlobalScope() ? '__ALL__' : getActivePmGroup();
            if (nowScopeKey !== lastKnownScopeKey) {
                lastKnownScopeKey = nowScopeKey;
                renderPmModalAdminBranchBar();
                updateGroupAiKeyButtonsUI();
                if (nowLogged) refreshPmAllViews();
            }
            if (nowLogged !== lastKnownLoginState) {
                lastKnownLoginState = nowLogged;
                renderPmModalAdminBranchBar();
                updateGroupAiKeyButtonsUI();
                if (nowLogged) { rememberActiveAuthForLoggedOutAlerts(); syncPmPlansFromLocationsMap(); refreshPmAllViews(); }
                else { closePmPlanFormModal(); closePmCalendarModal(); closePmPhotoLightbox(); closePmLineShareReadyModal(); closePmLineSummaryModal(); closePmPublicAnnounceModal(); closePmAiKeyModal(); closePmLiveRadarStatusModal(); document.getElementById('pmFallbackPromptModal')?.classList.add('hidden'); const alBtn = document.getElementById('pmAlertModalCalOrLoginBtn'); if (alBtn) alBtn.textContent = '🔐 ล็อกอินเพื่อจัดการ'; updatePmHeaderBadgesAndStrip(); }
            }
        }, 1200);
        setTimeout(async () => { ensureSwitchTechTabWrapped(); rememberActiveAuthForLoggedOutAlerts(); if (!isUserCurrentlyLoggedIn()) await pullPmPlansWhileLoggedOut(); else syncPmPlansFromLocationsMap(); if (isUserCurrentlyLoggedIn()) refreshPmAllViews(); checkAndTriggerScheduledPmAlerts(false); }, 1400);
        setInterval(checkExactScheduleClockTick, 15000);
        setInterval(() => { rememberActiveAuthForLoggedOutAlerts(); if (!document.hidden && isUserCurrentlyLoggedIn()) { syncPmPlansFromLocationsMap(); updatePmHeaderBadgesAndStrip(); } }, 10000);
        document.addEventListener('visibilitychange', triggerWakeScheduleCheck);
        window.addEventListener('focus', triggerWakeScheduleCheck);
    }
    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', bootstrapPmCalendarModule);
    else bootstrapPmCalendarModule();
})();
// ==================== จบไฟล์ pm-calendar.js (v7.8) ====================
