// ============================================================================
// ⚡🗺️ PEA SMART GRID — UNIFIED SCADA, AUTOCAD & EQUIPMENT MAP ENGINE v6.9 (scada-engine.js)
// แยกสีหมุด/สีสายอิสระ 100% + ชี้สายแสดงวงจรรับไฟจริง & ระยะสาย + ป้ายล็อก LOTO + เร่งความเร็ว AABB/Memo
// + อัปเกรดเชิงลึก v6.9: Serialized Cloud Sync Queue, Scoped Tombstones, Parallel-Safe T-Tap Heal,
//   Lossless Excel/CSV Round-Trip, Strict Calendar Due Validation, Sim/LOTO Live Reconcile & Cross-Branch Guards
// พาทที่ 1 / 4 : Constants, State, GMT+7 Time, O(1) T-Tap, Styles, Modals, Safe Sync & Bidirectional Heal
// ============================================================================
(function () {
    'use strict';

    const Core = window.PeaCore;
    const showToast = (msg) => { if (typeof window.showToast === 'function') window.showToast(msg); };
    const formatTechDisplayName = (u) => (typeof window.formatTechDisplayName === 'function' ? window.formatTechDisplayName(u) : (typeof Core?.formatTechDisplayName === 'function' ? Core.formatTechDisplayName(u) : String(u || '-')));
    const escapeHtmlStr = (s) => (typeof window.escapeHtmlStr === 'function' ? window.escapeHtmlStr(s) : (typeof Core?.escapeHtml === 'function' ? Core.escapeHtml(s) : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))));
    const STORAGE_KEY_LABELS = 'elec_labeled_places_list';
    const STORAGE_KEY_DELETED_LABELS = 'elec_deleted_labeled_places_map';
    const STORAGE_KEY_DELETED_LABEL_GROUPS = 'elec_deleted_labeled_groups_map';
    const STORAGE_KEY_DELETED_AUDIT_LOGS = 'elec_deleted_equip_audit_logs';
    const CLEARED_AUDIT_BY_BRANCH_KEY = 'elec_cleared_audit_logs_by_branch_v1';
    const RECENT_COLORS_KEY = 'elec_scada_recent_custom_colors';
    const LOD_MODE_KEY = 'elec_scada_lod_mode';
    const SCADA_BRIDGE_CHANNEL = 'pea_scada_form_bridge_v1';
    const STORAGE_KEY_ACTIVE_EQUIP_NAV = 'elec_scada_active_map_nav';

    const MAX_DELETED_EQUIP_AGE_MS = 30 * 24 * 60 * 60 * 1000;
    const AUTO_LABEL_MIN_ZOOM = 15;
    const CARD_PAGE_BATCH = 40;
    const ADAPTIVE_LOD_MIN_PINS = 100;
    const MAX_WIRE_WAYPOINTS = 35;

    const SCADA_LOCK_MSG = '🔒 เฉพาะ "ผู้ใช้งานทั่วไป" และ "แอดมิน" เท่านั้นที่แก้ไขผัง SCADA ได้';
    const SIM_LOCK_MSG = '🧪 ขณะนี้อยู่ในโหมดซ้อมสับ-ปลด กรุณาปิดโหมดซ้อมก่อนแก้ไขข้อมูลผังจริง';
    const VIEWER_LOCK_MSG = '🔒 สิทธิ์ผู้สำรวจ: ดูข้อมูลอย่างเดียว ไม่สามารถเพิ่ม แก้ไข หรือลบข้อมูลได้';

    const ALL_PIN_COLOR_KEYS = ['green', 'yellow', 'orange', 'red', 'blue', 'purple', 'brown'];
    const SWITCHABLE_SCADA_TYPES = new Set(['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DF', 'GEN']);
    const VALID_SCADA_NODE_TYPES = new Set(['PIN', 'TAP', 'DDE', 'TR', 'VS', 'VSC', 'S', 'DF', 'RC', 'CB', 'VB', 'GEN']);
    const PIN_KEY_TO_HEX = {
        green: '#10b981', yellow: '#eab308', orange: '#f97316',
        red: '#ef4444', blue: '#0ea5e9', purple: '#8b5cf6', brown: '#a16207'
    };

    const PIN_COLOR_THEMES = {
        green: { key: 'green', name: 'สีเขียว', dot: '🟢', gradient: 'linear-gradient(135deg,#10b981,#047857)', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300', activeBtnClass: 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30 shadow-sm' },
        yellow: { key: 'yellow', name: 'สีเหลือง', dot: '🟡', gradient: 'linear-gradient(135deg,#facc15,#ca8a04)', badgeClass: 'bg-amber-50 text-amber-800 border-amber-300', activeBtnClass: 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-400/40 shadow-sm' },
        orange: { key: 'orange', name: 'สีส้ม', dot: '🟠', gradient: 'linear-gradient(135deg,#fb923c,#ea580c)', badgeClass: 'bg-orange-50 text-orange-800 border-orange-300', activeBtnClass: 'border-orange-500 bg-orange-50 text-orange-900 ring-2 ring-orange-400/40 shadow-sm' },
        red: { key: 'red', name: 'สีแดง', dot: '🔴', gradient: 'linear-gradient(135deg,#ef4444,#b91c1c)', badgeClass: 'bg-rose-50 text-rose-800 border-rose-300', activeBtnClass: 'border-rose-600 bg-rose-50 text-rose-900 ring-2 ring-rose-500/30 shadow-sm' },
        blue: { key: 'blue', name: 'สีฟ้า', dot: '🔵', gradient: 'linear-gradient(135deg,#38bdf8,#0284c7)', badgeClass: 'bg-sky-50 text-sky-800 border-sky-300', activeBtnClass: 'border-sky-600 bg-sky-50 text-sky-900 ring-2 ring-sky-500/30 shadow-sm' },
        purple: { key: 'purple', name: 'สีม่วง', dot: '🟣', gradient: 'linear-gradient(135deg,#c084fc,#7e22ce)', badgeClass: 'bg-purple-50 text-purple-800 border-purple-300', activeBtnClass: 'border-purple-600 bg-purple-50 text-purple-900 ring-2 ring-purple-500/30 shadow-sm' },
        brown: { key: 'brown', name: 'สีน้ำตาล', dot: '🟤', gradient: 'linear-gradient(135deg,#a16207,#713f12)', badgeClass: 'bg-amber-100/80 text-amber-950 border-amber-500', activeBtnClass: 'border-amber-800 bg-amber-100/70 text-amber-950 ring-2 ring-amber-700/30 shadow-sm' }
    };

    const QUICK_BAR_COLORS = [
        '#10b981', '#00e676', '#06b6d4', '#0ea5e9', '#2563eb', '#6366f1', '#8b5cf6',
        '#d946ef', '#ec4899', '#ef4444', '#f97316', '#eab308', '#a16207', '#64748b'
    ];

    const CAD_PRESET_PALETTE = [
        { hex: '#10b981', name: 'เขียวมรกต' }, { hex: '#22c55e', name: 'เขียวสด' },
        { hex: '#00e676', name: 'เขียวนีออน CAD' }, { hex: '#84cc16', name: 'เขียวตอง' },
        { hex: '#15803d', name: 'เขียวเข้ม' }, { hex: '#14b8a6', name: 'เขียวมิ้นต์' },
        { hex: '#06b6d4', name: 'ฟ้าไซอัน CAD' }, { hex: '#0ea5e9', name: 'ฟ้าสว่าง' },
        { hex: '#3b82f6', name: 'น้ำเงินสด' }, { hex: '#1d4ed8', name: 'น้ำเงินเข้ม' },
        { hex: '#6366f1', name: 'ครามอินดิโก้' }, { hex: '#8b5cf6', name: 'ม่วงไวโอเล็ต' },
        { hex: '#a855f7', name: 'ม่วงอเมทิสต์' }, { hex: '#7e22ce', name: 'ม่วงเข้ม' },
        { hex: '#d946ef', name: 'บานเย็น CAD' }, { hex: '#ec4899', name: 'ชมพูสด' },
        { hex: '#f43f5e', name: 'ชมพูโรส' }, { hex: '#ef4444', name: 'แดงสด CAD' },
        { hex: '#dc2626', name: 'แดงเข้ม' }, { hex: '#991b1b', name: 'แดงเลือดหมู' },
        { hex: '#f97316', name: 'ส้มสด' }, { hex: '#ea580c', name: 'ส้มอิฐ' },
        { hex: '#f59e0b', name: 'ส้มอำพัน' }, { hex: '#eab308', name: 'เหลืองทอง' },
        { hex: '#facc15', name: 'เหลืองสว่าง CAD' }, { hex: '#a16207', name: 'น้ำตาลทอง' },
        { hex: '#78350f', name: 'น้ำตาลเข้ม' }, { hex: '#475569', name: 'เทาเข้ม CAD' }
    ];

    function safeJsonParse(raw, fallback) {
        if (!raw || typeof raw !== 'string') return fallback;
        try { const v = JSON.parse(raw); return v ?? fallback; } catch (e) { return fallback; }
    }

    let scadaBroadcast = null;
    try { if ('BroadcastChannel' in window) scadaBroadcast = new BroadcastChannel(SCADA_BRIDGE_CHANNEL); } catch (e) {}

    let labeledPlaces = [];
    let deletedLabeledMap = {};
    let deletedLabeledGroupMap = safeJsonParse(localStorage.getItem(STORAGE_KEY_DELETED_LABEL_GROUPS), {});
    if (!deletedLabeledGroupMap || typeof deletedLabeledGroupMap !== 'object' || Array.isArray(deletedLabeledGroupMap)) deletedLabeledGroupMap = {};
    let deletedEquipAuditLogs = [];
    let clearedAuditLogsTimestamp = parseInt(localStorage.getItem('elec_cleared_audit_logs_ts') || '0', 10) || 0;
    const initBranchClearObj = safeJsonParse(localStorage.getItem(CLEARED_AUDIT_BY_BRANCH_KEY), {});
    let clearedAuditLogsByBranch = (initBranchClearObj && typeof initBranchClearObj === 'object' && !Array.isArray(initBranchClearObj)) ? initBranchClearObj : {};
    const initRestoredArr = safeJsonParse(localStorage.getItem('elec_restored_audit_log_ids'), []);
    let restoredAuditLogIds = new Set(Array.isArray(initRestoredArr) ? initRestoredArr : []);

    let leafletMap = null;
    let scadaCanvasRenderer = null;
    let scadaMapResizeObserver = null;
    let pendingRedrawOnMapVisible = false;
    let markersLayer = null;
    let unifiedLinesLayer = null;
    let routeLineLayer = null;
    let drawPreviewLayer = null;
    let jumperPreviewLayer = null;
    let grabLinesLayer = null;
    let gripsLayer = null;
    let liveDragLayer = null;
    let pinMovePreviewLayer = null;
    let pinSelectionLayer = null;
    let techSelfMarker = null;
    let tempLongPressMarker = null;
    let scadaCoordSearchMarker = null;
    let scadaCoordSearchReqSeq = 0;

    const lodPinPool = new Map();
    let markerMapById = {};
    let hiddenByLodCount = 0;
    let lodMode = localStorage.getItem(LOD_MODE_KEY) || 'auto';

    let showAllPinLabels = true;
    let editingEquipPinId = null;
    let equipModalColorTouched = false;
    let equipModalSessionSeq = 0;
    let isSavingEquipPin = false;
    let isClearingEquipPins = false;
    let currentActiveMainTab = 'jobs';
    let currentPinColorFilter = 'all';
    let isMapFullscreen = false;
    let currentlyOpenPopupPinId = null;
    let currentlyOpenEdgePopup = null;
    let isRebuildingUnifiedLines = false;
    let lastCheckedDateIsoForSchedule = '';
    let lastRenderedMarkersSig = '';

    let activeMapNav = null;
    let mapNavWatchId = null;
    let mapNavTimerId = null;
    let lastMapRouteCalcMs = 0;
    let lastEquipNavCloudHeartbeatMs = 0;
    let activeNavFetchAbortCtrl = null;

    let cachedTopology = null;
    let topoUidSeq = 0;
    let scadaDataRevision = 1;
    let lastFastTopoPinsRef = null;
    let lastFastTopoRev = -1;
    let lastFastTopoDateIso = '';
    let lastFastTopoResult = null;
    let lastRenderedMarkerTopoUid = -1;
    let lastBaseLinesRenderKey = '';
    let lastViewportWireBounds = null;
    let viewportLinesTimer = null;
    let ScadaCanvasWireBadgeClass = null;
    const topoMemoMap = new Map();
    const renderedEdgePathsMap = new Map();
    let cachedUnderPolylinesPx = [];
    const ttapDestIdsWeakCache = new WeakMap();

    // อ้างอิงสตริงโดยไม่ต่อ JSON ใหม่ทุกครั้งที่ซูมแผนที่ (Zero-Allocation Sync Check)
    const lastSyncedStorageRefs = {
        labelsRaw: null,
        delRaw: null,
        auditRaw: null,
        branchClearRaw: null,
        clearTs: -1,
        scope: ''
    };

    let renderTimer = null;
    let grabRebuildTimer = null;
    let syncMarkersRafId = null;
    let zoomAnimClearTimer = null;
    let searchInputDebounceTimer = null;
    let lastMarkerClickTs = 0;
    let lastPinDragEndMs = 0;
    let activeDragCleanupFn = null;
    let pendingRefreshAfterDrag = false;
    let isConnectingDrawPin = false;
    let hasBootstrappedScadaEngine = false;
    let midnightScheduleIntervalId = null;
    let equipCloudSyncDrainPromise = null;
    let queuedSyncGroups = new Set();
    let queuedSyncHasRequest = false;
    let queuedSyncNeedsDefault = false;

    let lazyCardsQueue = [];
    let lazyTotalCount = 0;
    let lazyMountedCount = 0;
    let lazyScrollObserver = null;

    let paletteCtx = { mode: 'toolbar', fromPinId: null, edgeIdx: null, scope: 'connected' };
    let tempPickedHex = localStorage.getItem('elec_scada_last_color') || '#10b981';

    const VALID_SAVED_CABLE_KEYS = new Set([
        'SAC185', 'AAC185', 'SAC120', 'SAC95', 'AAC95', 'SAC50', 'AAC50', 'SAC35', 'UG240',
        'AAC400', 'ACSR380', 'ACSR240', 'UG400_115', '__CUSTOM__'
    ]);
    const savedRawCableKey = String(localStorage.getItem('elec_scada_last_cable_key') || 'SAC185').trim();
    const initActiveCableKey = VALID_SAVED_CABLE_KEYS.has(savedRawCableKey) ? savedRawCableKey : 'SAC185';
    const initLineStyle = initActiveCableKey === '__CUSTOM__'
        ? (localStorage.getItem('elec_scada_last_line_style') === 'ug' ? 'ug' : 'oh')
        : ((initActiveCableKey === 'UG240' || initActiveCableKey === 'UG400_115') ? 'ug' : 'oh');

    const scadaSettings = {
        showLines: true,
        lineWeight: parseFloat(localStorage.getItem('elec_scada_line_weight') || '1.8') || 1.8,
        feederFilter: 'ALL',
        antiOverlap: localStorage.getItem('elec_scada_anti_overlap') !== 'false',
        autoJumper: localStorage.getItem('elec_scada_auto_jumper') !== 'false',
        jumperScale: parseFloat(localStorage.getItem('elec_scada_jumper_scale') || '1.0') || 1.0,
        drawActive: false,
        routeMode: localStorage.getItem('elec_scada_draw_mode') || 'road',
        lineStyle: initLineStyle,
        sideOffset: parseInt(localStorage.getItem('elec_scada_side_offset') || '0', 10) || 0,
        activeFeeder: localStorage.getItem('elec_scada_last_feeder') || 'F1',
        activeColor: localStorage.getItem('elec_scada_last_color') || '#10b981',
        activeSpec: localStorage.getItem('elec_scada_last_spec') ?? '185 SAC',
        activeCableKey: initActiveCableKey,
        activePhases: 'ABC',
        fromPinId: null,
        tempWaypoints: []
    };

    const SCADA_CONDUCTOR_QUICK_OPTIONS = [
        { code: 'SAC185', voltageKv: 22, shortBtn: '185 SAC', specLabel: '185 SAC', dropdownLabel: '📏 185 SAC (เมน 22kV)', isUg: false },
        { code: 'AAC185', voltageKv: 22, shortBtn: '185 AAC', specLabel: '185 AAC', dropdownLabel: '📏 185 AAC (เปลือย 22kV)', isUg: false },
        { code: 'SAC120', voltageKv: 22, shortBtn: '120 SAC', specLabel: '120 SAC', dropdownLabel: '📏 120 SAC', isUg: false },
        { code: 'SAC95',  voltageKv: 22, shortBtn: '95 SAC',  specLabel: '95 SAC',  dropdownLabel: '📏 95 SAC (กิ่งหลัก)', isUg: false },
        { code: 'AAC95',  voltageKv: 22, shortBtn: '95 AAC',  specLabel: '95 AAC',  dropdownLabel: '📏 95 AAC (กิ่งเปลือย)', isUg: false },
        { code: 'SAC50',  voltageKv: 22, shortBtn: '50 SAC',  specLabel: '50 SAC',  dropdownLabel: '📏 50 SAC (สายซอย)', isUg: false },
        { code: 'AAC50',  voltageKv: 22, shortBtn: '50 AAC',  specLabel: '50 AAC',  dropdownLabel: '📏 50 AAC (ซอยเปลือย)', isUg: false },
        { code: 'SAC35',  voltageKv: 22, shortBtn: '35 SAC',  specLabel: '35 SAC',  dropdownLabel: '📏 35 SAC (ซอยเล็ก)', isUg: false },
        { code: 'UG240',  voltageKv: 22, shortBtn: '240 UG',  specLabel: '240 UG',  dropdownLabel: '╍ 240 UG (เคเบิลใต้ดิน 22kV)', isUg: true },
        { code: 'AAC400',    voltageKv: 115, shortBtn: '400 AAC',  specLabel: '400 AAC (115kV)',  dropdownLabel: '🗼 400 AAC / 795 MCM (เปลือย 115kV)', isUg: false },
        { code: 'ACSR380',   voltageKv: 115, shortBtn: '380 ACSR', specLabel: '380 ACSR (115kV)', dropdownLabel: '🗼 380 ACSR / 795 MCM (แกนเหล็ก 115kV)', isUg: false },
        { code: 'ACSR240',   voltageKv: 115, shortBtn: '240 ACSR', specLabel: '240 ACSR (115kV)', dropdownLabel: '🗼 240 ACSR / 477 MCM (แกนเหล็ก 115kV)', isUg: false },
        { code: 'UG400_115', voltageKv: 115, shortBtn: '400 UG',   specLabel: '400 UG (115kV)',   dropdownLabel: '╍ 400 UG / XLPE (เคเบิลใต้ดิน 115kV)', isUg: true }
    ];
    function isUgConductorScada(code) {
        return code === 'UG240' || code === 'UG400_115';
    }
    function is115KvConductorScada(code) {
        return code === 'AAC400' || code === 'ACSR380' || code === 'ACSR240' || code === 'UG400_115';
    }
    function normConductorCodeScada(rawCodeOrEdge, isUgHint = false) {
        if (window.PeaGridOpsCore?.resolveEdgeConductorCode && rawCodeOrEdge && typeof rawCodeOrEdge === 'object') {
            return window.PeaGridOpsCore.resolveEdgeConductorCode(rawCodeOrEdge);
        }
        if (window.PeaGridOpsCore?.normalizeConductorCode) {
            return window.PeaGridOpsCore.normalizeConductorCode(rawCodeOrEdge, isUgHint);
        }
        const s = String(rawCodeOrEdge || '').trim().toUpperCase();
        const hit = SCADA_CONDUCTOR_QUICK_OPTIONS.find(o => o.code === s || o.specLabel.toUpperCase() === s);
        return hit ? hit.code : (isUgHint ? 'UG240' : '');
    }
    function getConductorSpecLabelScada(code) {
        const prof = window.PeaGridOpsCore?.getConductorProfile?.(code);
        if (prof?.specLabel) return prof.specLabel;
        return SCADA_CONDUCTOR_QUICK_OPTIONS.find(o => o.code === code)?.specLabel || '';
    }
    function isCustomSpecActiveScada() {
        if (scadaSettings.activeCableKey === '__CUSTOM__') return true;
        const curSpec = String(scadaSettings.activeSpec || '').trim();
        if (!curSpec) return false;
        const stdLbl = getConductorSpecLabelScada(scadaSettings.activeCableKey);
        return Boolean(stdLbl) && curSpec.toUpperCase() !== stdLbl.toUpperCase() && normConductorCodeScada(curSpec, scadaSettings.lineStyle === 'ug') !== scadaSettings.activeCableKey;
    }

    const SCADA_PHASE_OPTIONS = ['ABC', 'A', 'B', 'C', 'AB', 'BC', 'AC'];
    function normPhaseCodeScada(raw) {
        if (window.PeaScadaPhase?.normalizeConductorPhase) return window.PeaScadaPhase.normalizeConductorPhase(raw);
        const s = String(raw || '').trim().toUpperCase();
        return SCADA_PHASE_OPTIONS.includes(s) ? s : 'ABC';
    }
    function getScadaPhaseMeta(raw) {
        if (window.PeaScadaPhase?.getPhaseMeta) return window.PeaScadaPhase.getPhaseMeta(raw);
        const code = normPhaseCodeScada(raw);
        const map = {
            ABC: { code: 'ABC', shortTh: '3 เฟส (ABC)', pillText: '3Φ ABC', mapBadgeText: 'ABC', bgHex: '#334155', textHex: '#f8fafc', borderHex: '#94a3b8' },
            A: { code: 'A', shortTh: '1 เฟส (A)', pillText: '1Φ เฟส A', mapBadgeText: '⚡A', bgHex: '#dc2626', textHex: '#ffffff', borderHex: '#fca5a5' },
            B: { code: 'B', shortTh: '1 เฟส (B)', pillText: '1Φ เฟส B', mapBadgeText: '⚡B', bgHex: '#d97706', textHex: '#ffffff', borderHex: '#fde047' },
            C: { code: 'C', shortTh: '1 เฟส (C)', pillText: '1Φ เฟส C', mapBadgeText: '⚡C', bgHex: '#2563eb', textHex: '#ffffff', borderHex: '#93c5fd' },
            AB: { code: 'AB', shortTh: '2 เฟส (AB)', pillText: '2Φ A-B', mapBadgeText: '⚡AB', bgHex: '#ea580c', textHex: '#ffffff', borderHex: '#fdba74' },
            BC: { code: 'BC', shortTh: '2 เฟส (BC)', pillText: '2Φ B-C', mapBadgeText: '⚡BC', bgHex: '#0d9488', textHex: '#ffffff', borderHex: '#5eead4' },
            AC: { code: 'AC', shortTh: '2 เฟส (AC)', pillText: '2Φ A-C', mapBadgeText: '⚡AC', bgHex: '#7c3aed', textHex: '#ffffff', borderHex: '#c4b5fd' }
        };
        return map[code] || map.ABC;
    }
    function buildScadaPhaseBadgeHtml(raw, showWhenAbc = true) {
        const meta = getScadaPhaseMeta(raw);
        if (meta.code === 'ABC' && !showWhenAbc) return '';
        return `<span style="background:${meta.bgHex};color:${meta.textHex};border:1px solid ${meta.borderHex};" class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold whitespace-nowrap shadow-sm">${escapeHtmlStr(meta.pillText)}</span>`;
    }

    const drawTracker = { undoStack: [], redoStack: [] };
    const moveState = { active: false, subMode: 'grip', orthoSnap: false, selectedRef: null, undoStack: [] };
    const pinMoveState = { active: false, snapToWire: true, tapToPlace: false, selectedPinId: null, undoStack: [] };
    const cutDdeState = { active: false };
    const simState = { active: false, initialRealPins: [], basePins: [], seededDemoBasePins: null, workingPins: [], cloudSyncedRealPins: null, cloudDeletedMap: null, steps: [], baseTopo: null, curTopo: null, lastDiff: null, expandedImpactTab: null };

    function escScadaJsAttr(s) {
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

    function sanitizeEquipPinId(rawId, fallbackSuffix = '') {
        const s = String(rawId || '').trim();
        if (/^eqp_[A-Za-z0-9_-]{1,48}$/.test(s)) return s;
        if (s && /^[A-Za-z0-9_-]{1,36}$/.test(s)) return 'eqp_' + s;
        if (s) {
            let h = 2166136261;
            for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
            const asciiPart = s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
            return `eqp_${asciiPart ? asciiPart + '_' : ''}${(h >>> 0).toString(36)}`;
        }
        return 'eqp_' + Date.now() + (fallbackSuffix ? '_' + fallbackSuffix : '') + '_' + Math.random().toString(36).substring(2, 6);
    }

    function safeLocalStorageSet(key, valueStr) {
        try {
            localStorage.setItem(key, valueStr);
            return true;
        } catch (err) {
            try {
                if (Array.isArray(deletedEquipAuditLogs) && deletedEquipAuditLogs.length > 0) {
                    deletedEquipAuditLogs = deletedEquipAuditLogs.slice(0, 12).map(it => {
                        if (!it || typeof it !== 'object') return it;
                        const slim = { ...it };
                        delete slim.scadaLines;
                        delete slim.incomingLines;
                        return slim;
                    });
                    localStorage.setItem(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
                }
                const prunedDelEntries = Object.entries(deletedLabeledMap || {})
                    .sort((a, b) => parseScadaDateMs(b[1]) - parseScadaDateMs(a[1]))
                    .slice(0, 400);
                deletedLabeledMap = Object.fromEntries(prunedDelEntries);
                localStorage.setItem(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
                localStorage.setItem(key, valueStr);
                return true;
            } catch (e2) {
                return false;
            }
        }
    }

    function parseCsvLineQuotesSafe(line) {
        const out = [];
        let cur = '', inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
                else inQuotes = !inQuotes;
            } else if (ch === ',' && !inQuotes) {
                out.push(cur.trim()); cur = '';
            } else cur += ch;
        }
        out.push(cur.trim());
        return out;
    }

    function parseCsvTextRowsSafe(rawText) {
        const text = String(rawText ?? '').replace(/^\uFEFF/, '');
        const rows = [];
        let curRow = [];
        let curCell = '';
        let inQuotes = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (ch === '"') {
                if (inQuotes && text[i + 1] === '"') {
                    curCell += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch === ',' && !inQuotes) {
                curRow.push(curCell.trim());
                curCell = '';
            } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
                if (ch === '\r' && text[i + 1] === '\n') i++;
                curRow.push(curCell.trim());
                curCell = '';
                if (curRow.some(Boolean)) rows.push(curRow);
                curRow = [];
            } else {
                curCell += ch;
            }
        }
        if (curCell.length > 0 || curRow.length > 0) {
            curRow.push(curCell.trim());
            if (curRow.some(Boolean)) rows.push(curRow);
        }
        return rows;
    }

    function openExternalUrlSafe(url) {
        const win = window.open(url, '_blank', 'noopener,noreferrer');
        if (win) {
            try { win.opener = null; } catch (e) {}
        }
        return win;
    }

    function openScadaLineShareSafe(text) {
        const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(text);
        const win = openExternalUrlSafe(lineUrl);
        if (!win && !Core?.isEmbeddedIframe) window.location.href = lineUrl;
    }

    function normHex(str) { const s = String(str || '').trim(); return /^#[0-9A-Fa-f]{6}$/.test(s) ? s.toLowerCase() : null; }
    function normFd(fd) { return String(fd || '').trim().toUpperCase().replace(/\s+/g, ''); }
    function inferFeederFromCode(codeStr) {
        const m = String(codeStr || '').trim().match(/^([A-Za-z]{2,4}\s*0?\d{1,2})/i);
        return m ? normFd(m[1]) : '';
    }
    function isBreakerType(eqType) { return eqType === 'RC' || eqType === 'CB'; }
    function isSwitchableScadaType(eqType) { return SWITCHABLE_SCADA_TYPES.has(String(eqType || '').toUpperCase()); }
    function isAlwaysOpenScadaBoundaryType(eqType) { return String(eqType || '').toUpperCase() === 'DDE'; }
    function resolveScadaNodeConductingState(eqType, rawSt) {
        const t = String(eqType || '').toUpperCase();
        if (isAlwaysOpenScadaBoundaryType(t)) return 'O';
        if (isSwitchableScadaType(t)) return (rawSt === 'O' || rawSt === 'F') ? rawSt : 'C';
        return 'C';
    }
    function isPinLotoLocked(pin) { return Boolean(pin?.scadaNode?.loto && String(pin.scadaNode.loto).trim()); }
    function getPinColorTheme(colorKey) { return PIN_COLOR_THEMES[colorKey] || PIN_COLOR_THEMES.green; }

    // คำนวณเวลาและวันที่ปัจจุบันยึดเขตเวลาไทย GMT+7 ตายตัว ตรงกับไฟล์แกนกลางทั้งหมด 100%
    function parseScadaDateMs(rawVal) {
        if (!rawVal || rawVal === true) return 0;
        if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
        const s = String(rawVal).trim();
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
        const t = new Date(s).getTime();
        return isNaN(t) ? 0 : t;
    }

    function getTodayLocalIso() {
        const bkk = new Date(Date.now() + 7 * 3600 * 1000);
        return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
    }

    function formatBangkokHmTh(epochMs = Date.now()) {
        const ms = Number(epochMs);
        const bkk = new Date((isNaN(ms) ? Date.now() : ms) + 7 * 3600 * 1000);
        return `${String(bkk.getUTCHours()).padStart(2, '0')}.${String(bkk.getUTCMinutes()).padStart(2, '0')} น.`;
    }

    function isValidCalendarYmd(y, m, d) {
        if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
        if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
    }

    function normalizeDueDateIso(raw) {
        const s = String(raw || '').trim();
        if (!s || s === '-') return '';
        const isoM = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
        if (isoM) {
            let y = parseInt(isoM[1], 10), m = parseInt(isoM[2], 10), d = parseInt(isoM[3], 10);
            if (y > 2400) y -= 543;
            if (isValidCalendarYmd(y, m, d)) {
                return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
            return '';
        }
        const thM = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
        if (thM) {
            let d = parseInt(thM[1], 10), m = parseInt(thM[2], 10), y = parseInt(thM[3], 10);
            if (y > 2400) y -= 543;
            if (isValidCalendarYmd(y, m, d)) {
                return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }
        return '';
    }

    function formatThaiDateShort(iso) {
        const cleanIso = normalizeDueDateIso(iso);
        if (!cleanIso) return '';
        const [y, m, d] = cleanIso.split('-');
        return `${d}/${m}/${parseInt(y, 10) + 543}`;
    }

    function calcEdgePolylineDistanceKm(fromPin, edge, toPin) {
        if (!fromPin || !toPin || typeof calcHaversineKm !== 'function') return 0;
        const pts = [[Number(fromPin.lat), Number(fromPin.lon)], ...(Array.isArray(edge?.w) ? edge.w : []), [Number(toPin.lat), Number(toPin.lon)]];
        let km = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            const d = calcHaversineKm(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (!isNaN(d) && d > 0) km += d;
        }
        return km;
    }

    function formatWireLengthText(km) {
        const m = Math.round((Number(km) || 0) * 1000);
        if (m <= 0) return '0 ม.';
        if (m < 1000) return `${m.toLocaleString('th-TH')} ม.`;
        return `${Number(km).toFixed(2)} กม. (${m.toLocaleString('th-TH')} ม.)`;
    }

    function formatRelayKmSingle(km) {
        const val = Math.max(0, Number(km) || 0);
        const m = Math.round(val * 1000);
        return `${val.toFixed(2)} กม. (${m.toLocaleString('th-TH')} ม.)`;
    }

    function formatRelayKmSpan(nearKm, farKm) {
        const n = Math.max(0, Number(nearKm) || 0);
        const f = Math.max(n, Number(farKm) || 0);
        if (Math.abs(f - n) < 0.005) return `${n.toFixed(2)} กม. (${Math.round(n * 1000).toLocaleString('th-TH')} ม.)`;
        return `${n.toFixed(2)}–${f.toFixed(2)} กม.`;
    }

    function calcPointOffsetAlongEdgeKm(fromPin, edge, toPin, latlng) {
        if (!fromPin || !toPin || !latlng || typeof calcHaversineKm !== 'function') return null;
        const tLat = parseFloat(latlng.lat), tLon = parseFloat(latlng.lng ?? latlng.lon);
        if (isNaN(tLat) || isNaN(tLon)) return null;
        const pts = [[Number(fromPin.lat), Number(fromPin.lon)], ...(Array.isArray(edge?.w) ? edge.w : []), [Number(toPin.lat), Number(toPin.lon)]];
        const cos = Math.cos((tLat * Math.PI) / 180) || 1;
        let cumBeforeSeg = 0, bestDistSq = Infinity, bestArcKm = 0;
        for (let i = 0; i < pts.length - 1; i++) {
            const aLat = Number(pts[i][0]), aLon = Number(pts[i][1]);
            const bLat = Number(pts[i + 1][0]), bLon = Number(pts[i + 1][1]);
            const segKm = Math.max(0, calcHaversineKm(aLat, aLon, bLat, bLon) || 0);
            const dx = (bLon - aLon) * cos, dy = bLat - aLat, lSq = dx * dx + dy * dy;
            const t = lSq > 1e-14 ? Math.max(0, Math.min(1, (((tLon - aLon) * cos * dx) + ((tLat - aLat) * dy)) / lSq)) : 0;
            const pLat = aLat + t * dy, pLon = aLon + t * (bLon - aLon);
            const dSq = ((tLon - pLon) * cos) ** 2 + (tLat - pLat) ** 2;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestArcKm = cumBeforeSeg + (t * segKm);
            }
            cumBeforeSeg += segKm;
        }
        return { arcFromStartKm: bestArcKm, totalKm: cumBeforeSeg };
    }

    function calcClickedWireCumKm(entry, brkSource, clickLL) {
        if (!entry || !brkSource || brkSource.nearKm == null || !clickLL) return null;
        const proj = calcPointOffsetAlongEdgeKm(entry.fromPin, entry.edge, entry.toPin, clickLL);
        if (!proj) return null;
        const offsetFromNearKm = brkSource.nearPinId === entry.toId
            ? Math.max(0, proj.totalKm - proj.arcFromStartKm)
            : proj.arcFromStartKm;
        return Math.max(0, Number(brkSource.nearKm) + offsetFromNearKm);
    }

    function matchesPinSearchKeyword(pin, kwLower, allPinsOpt = null) {
        if (!kwLower) return true;
        if (!pin) return false;
        const nd = pin.scadaNode || {};
        const selfTag = derivePinSelfShortCodeScada(pin.id, allPinsOpt);
        const tapId = isPinTTap(pin, allPinsOpt) ? buildDefaultTTapNodeIdScada(pin, allPinsOpt) : '';
        const hay = `${pin.name || ''} ${pin.name || ''}#${selfTag} #${selfTag} ${tapId} ${pin.note || ''} ${nd.id || ''} ${nd.fd || ''} ${nd.t || ''} ${nd.lk || ''} ${nd.loto || ''} ${Number(pin.lat).toFixed(5)}, ${Number(pin.lon).toFixed(5)}`.toLowerCase();
        return hay.includes(kwLower);
    }

    function safeHexToPinKey(hex) {
        if (typeof window.hexToClosestPinColorKey === 'function') return window.hexToClosestPinColorKey(hex);
        const clean = normHex(hex);
        if (!clean) return 'green';
        const r1 = parseInt(clean.slice(1, 3), 16), g1 = parseInt(clean.slice(3, 5), 16), b1 = parseInt(clean.slice(5, 7), 16);
        let bestKey = 'green', bestDist = Infinity;
        Object.entries(PIN_KEY_TO_HEX).forEach(([k, h]) => {
            const d = (r1 - parseInt(h.slice(1, 3), 16)) ** 2 + (g1 - parseInt(h.slice(3, 5), 16)) ** 2 + (b1 - parseInt(h.slice(5, 7), 16)) ** 2;
            if (d < bestDist) { bestDist = d; bestKey = k; }
        });
        return bestKey;
    }

    function nextPinUpdatedIso(pinOrPrevIso = null, extraOffsetMs = 1000) {
        let prevMax = 0;
        const addTs = (iso) => {
            if (!iso) return;
            const ms = parseScadaDateMs(iso);
            if (ms > prevMax) prevMax = ms;
        };
        if (typeof pinOrPrevIso === 'string' || typeof pinOrPrevIso === 'number') addTs(pinOrPrevIso);
        else if (pinOrPrevIso && typeof pinOrPrevIso === 'object') {
            addTs(pinOrPrevIso.updatedAt); addTs(pinOrPrevIso.deletedAt);
            const pid = pinOrPrevIso.id || pinOrPrevIso.pinId;
            if (pid) { addTs(deletedLabeledMap[pid]); addTs(Core?.ramIndex?.delPinsObj?.[pid]); }
        }
        return new Date(Math.max(Date.now(), prevMax > 0 ? prevMax + extraOffsetMs : 0)).toISOString();
    }

    const PIN_SELF_TAG_CHARS_SCADA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    function hashPinIdFnv32Scada(rawId) {
        const s = String(rawId || '');
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return h >>> 0;
    }
    function encodeSelfTag32Scada(num) {
        let n = num >>> 0, out = '';
        for (let i = 0; i < 4; i++) {
            out = PIN_SELF_TAG_CHARS_SCADA[n & 31] + out;
            n >>>= 5;
        }
        return out;
    }
    const pinSelfShortCodeWeakCache = new WeakMap();
    let lastShortCodeIdSig = '';
    let lastShortCodeMap = null;

    function getPinSelfShortCodeMapScada(allPins) {
        if (!Array.isArray(allPins) || allPins.length <= 1) return null;
        const cached = pinSelfShortCodeWeakCache.get(allPins);
        if (cached) return cached;
        let idSig = `${allPins.length}:`;
        for (let i = 0; i < allPins.length; i++) {
            const pid = allPins[i]?.id;
            if (pid) idSig += `${pid}|`;
        }
        if (lastShortCodeMap && idSig === lastShortCodeIdSig) {
            pinSelfShortCodeWeakCache.set(allPins, lastShortCodeMap);
            return lastShortCodeMap;
        }
        const ids = [];
        for (let i = 0; i < allPins.length; i++) {
            const pid = allPins[i]?.id;
            if (pid) ids.push(String(pid));
        }
        ids.sort((a, b) => a.localeCompare(b));
        const used = new Set();
        const codeMap = new Map();
        for (let i = 0; i < ids.length; i++) {
            const curId = ids[i];
            if (codeMap.has(curId)) continue;
            const h = hashPinIdFnv32Scada(curId);
            let step = 0;
            let tag = encodeSelfTag32Scada(h);
            while (used.has(tag) && step < 1024) {
                step++;
                tag = encodeSelfTag32Scada((h + step * 2654435761) >>> 0);
            }
            used.add(tag);
            codeMap.set(curId, tag);
        }
        lastShortCodeIdSig = idSig;
        lastShortCodeMap = codeMap;
        pinSelfShortCodeWeakCache.set(allPins, codeMap);
        return codeMap;
    }

    function derivePinSelfShortCodeScada(pinId, allPinsOpt = null) {
        const pid = String(pinId || '').trim();
        if (!pid) return '0000';
        const codeMap = getPinSelfShortCodeMapScada(allPinsOpt);
        if (codeMap && codeMap.has(pid)) return codeMap.get(pid);
        return encodeSelfTag32Scada(hashPinIdFnv32Scada(pid));
    }
    function isAutoGeneratedTapIdScada(rawId) {
        const s = String(rawId ?? '').trim();
        if (!s) return false;
        return /^(?:[A-Z0-9_-]+-)?TAP-[A-Z0-9]{3,10}$/i.test(s) || /^(?:•\s*)?t-tap\b/i.test(s);
    }
    function cleanTapFeederScada(rawFd) {
        const c = String(rawFd ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9_-]/g, '');
        return (!c || c === 'LINE') ? '' : c;
    }
    function extractCleanFeederForTapScada(pin) {
        const fromNode = cleanTapFeederScada(pin?.scadaNode?.fd);
        if (fromNode) return fromNode;
        const m = String(pin?.name || '').match(/T-Tap\s*\(\s*([A-Za-z0-9_-]+)\s*\)/i);
        if (m && m[1]) {
            const p = cleanTapFeederScada(m[1]);
            if (p) return p;
        }
        return '';
    }
    function approxSegKmScada(pA, edge, pB) {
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
    function computePinReceivingFeederMapScada(pins) {
        const res = new Map();
        const pool = (Array.isArray(pins) ? pins : []).filter(p => p && p.id);
        if (!pool.length) return res;
        const byId = new Map(), adj = new Map(), firstActFd = new Map(), firstAnyFd = new Map();
        pool.forEach(p => { byId.set(p.id, p); adj.set(p.id, []); });
        pool.forEach(p => {
            const rawEdges = Array.isArray(p.scadaLines) ? p.scadaLines : (Array.isArray(p.scadaNode?.c) ? p.scadaNode.c : []);
            rawEdges.forEach(e => {
                if (!e || !e.to || e.to === p.id) return;
                const dst = byId.get(e.to); if (!dst || getPinOwnerGroup(dst) !== getPinOwnerGroup(p)) return;
                const eFd = cleanTapFeederScada(e.fd), isOff = Boolean(e.off);
                if (eFd) {
                    if (!firstAnyFd.has(p.id)) firstAnyFd.set(p.id, eFd);
                    if (!firstAnyFd.has(dst.id)) firstAnyFd.set(dst.id, eFd);
                    if (!isOff) {
                        if (!firstActFd.has(p.id)) firstActFd.set(p.id, eFd);
                        if (!firstActFd.has(dst.id)) firstActFd.set(dst.id, eFd);
                    }
                }
                const segKm = approxSegKmScada(p, e, dst);
                adj.get(p.id).push({ toId: dst.id, segKm, off: isOff });
                adj.get(dst.id).push({ toId: p.id, segKm, off: isOff });
            });
        });
        const meta = new Map(), allBrk = [], closedBrk = [];
        pool.forEach(p => {
            const eqT = String(p.scadaNode?.t || (isPinTTap(p, pool) ? 'TAP' : 'PIN')).toUpperCase();
            const isBrk = eqT === 'RC' || eqT === 'CB';
            const st = resolveScadaNodeConductingState(eqT, p.scadaNode?.st);
            meta.set(p.id, { eqT, st, isBrk });
            if (isBrk) {
                const actOut = (p.scadaLines || []).find(l => l && !l.off && cleanTapFeederScada(l.fd));
                const anyOut = (p.scadaLines || []).find(l => l && cleanTapFeederScada(l.fd));
                const fd = cleanTapFeederScada(p.scadaNode?.fd) || cleanTapFeederScada(inferFeederFromCode(p.name)) || cleanTapFeederScada(actOut?.fd || anyOut?.fd) || firstActFd.get(p.id) || firstAnyFd.get(p.id) || '';
                if (fd) {
                    const b = { id: p.id, fd, st };
                    allBrk.push(b); if (st === 'C') closedBrk.push(b);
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
            const fd = bestCond.get(p.id)?.fd || bestTerm.get(p.id)?.fd || bestPhys.get(p.id)?.fd || firstActFd.get(p.id) || firstAnyFd.get(p.id) || extractCleanFeederForTapScada(p) || '';
            if (fd) res.set(p.id, fd);
        });
        return res;
    }
    function resolveLiveTapReceivingFeederScada(pin, nStateOpt = null, allPinsOpt = null, receivingFdMapOpt = null) {
        if (!pin) return '';
        if (receivingFdMapOpt && receivingFdMapOpt.has(pin.id)) return receivingFdMapOpt.get(pin.id) || '';
        const nSt = nStateOpt || cachedTopology?.nodeStates?.get(pin.id);
        if (nSt) {
            const fromTopo = cleanTapFeederScada(nSt.primarySource?.feeder)
                || cleanTapFeederScada(inferFeederFromCode(nSt.primarySource?.name || ''))
                || cleanTapFeederScada(nSt.terminalSources?.[0]?.feeder)
                || cleanTapFeederScada(nSt.physSource?.feeder);
            if (fromTopo) return fromTopo;
        }
        if (Array.isArray(allPinsOpt) && allPinsOpt.length > 0) {
            const fromGraph = computePinReceivingFeederMapScada(allPinsOpt).get(pin.id);
            if (fromGraph) return fromGraph;
        }
        return extractCleanFeederForTapScada(pin);
    }
    function buildDefaultTTapNodeIdScada(pin, allPinsOpt = null, receivingFdMapOpt = null) {
        const rawExisting = String(pin?.scadaNode?.id || '').trim();
        if (rawExisting && !isAutoGeneratedTapIdScada(rawExisting)) {
            const collides = Array.isArray(allPinsOpt) && allPinsOpt.some(other =>
                other && other.id !== pin.id && String(other.scadaNode?.id || '').trim().toLowerCase() === rawExisting.toLowerCase()
            );
            if (!collides) return rawExisting;
        }
        const fd = resolveLiveTapReceivingFeederScada(pin, null, allPinsOpt, receivingFdMapOpt);
        const shortTag = derivePinSelfShortCodeScada(pin?.id || '', allPinsOpt);
        return fd ? `${fd}-TAP-${shortTag}` : `TAP-${shortTag}`;
    }
    function getPublicEquipNodeIdScada(pin, allPinsOpt = null) {
        if (!pin) return '';
        const refPins = Array.isArray(allPinsOpt) ? allPinsOpt : labeledPlaces;
        if (isPinTTap(pin, refPins)) return '';
        const nid = String(pin.scadaNode?.id || '').trim();
        if (!nid || isAutoGeneratedTapIdScada(nid)) return '';
        return nid;
    }

    function isValidThaiGridLatLon(lat, lon) {
        const la = Number(lat), lo = Number(lon);
        return Number.isFinite(la) && Number.isFinite(lo) && la >= 4.5 && la <= 22.5 && lo >= 95.5 && lo <= 107.5;
    }

    function isCorruptedBinaryOrPdfPinText(rawStr) {
        const s = String(rawStr || '');
        if (!s) return false;
        if (/[\x00-\x08\x0E-\x1F]/.test(s)) return true;
        if (/%PDF-\d\./i.test(s)) return true;
        if (/<<\s*\/(?:AP|BS|Type|Subtype|Font|Contents|Rect|Filter|Length|Parent|Resources)\b/.test(s)) return true;
        if (/\b\d+\s+0\s+(?:obj|R)\b|\bendobj\b|\bendstream\b/.test(s)) return true;
        if (/\/FreeTextTypewriter\b|\/Subj\(Typewriter\)|\/TH#20Sarabun|xmlns:xfa=/i.test(s)) return true;
        if (/\uFFFD{2,}/.test(s) && /\/[A-Z][A-Za-z0-9#]+\b/.test(s)) return true;
        return false;
    }

    function isCorruptedEquipPinRecord(pin) {
        if (!pin || typeof pin !== 'object') return true;
        const lat = parseFloat(pin.lat), lon = parseFloat(pin.lon);
        if (!isValidThaiGridLatLon(lat, lon)) return true;
        if (isCorruptedBinaryOrPdfPinText(pin.name) || isCorruptedBinaryOrPdfPinText(pin.note)) return true;
        return false;
    }

    function compactEquipPinForStorage(pin) {
        if (!pin || typeof pin !== 'object') return null;
        const rawLat = parseFloat(pin.lat), rawLon = parseFloat(pin.lon);
        if (isNaN(rawLat) || isNaN(rawLon)) return null;
        const lat = Number(rawLat.toFixed(6)), lon = Number(rawLon.toFixed(6));
        if (!isValidThaiGridLatLon(lat, lon)) return null;
        if (isCorruptedBinaryOrPdfPinText(pin.name) || isCorruptedBinaryOrPdfPinText(pin.note)) return null;
        const out = {
            id: sanitizeEquipPinId(pin.id),
            name: String(pin.name || '-').trim() || '-',
            lat, lon,
            pinColor: PIN_COLOR_THEMES[pin.pinColor] ? pin.pinColor : 'green',
            ownerGroup: normScadaGrp(pin.ownerGroup || (pin.ownerUser ? getUserGroupName(pin.ownerUser) : '') || 'กฟส.บึง'),
            updatedAt: pin.updatedAt || new Date().toISOString()
        };
        const noteStr = String(pin.note || '').trim();
        if (noteStr) out.note = noteStr;
        const validDue = normalizeDueDateIso(pin.dueDate);
        if (validDue) {
            out.dueDate = validDue;
            out.dueColor = PIN_COLOR_THEMES[pin.dueColor] ? pin.dueColor : 'red';
        }
        if (pin.ownerUser) out.ownerUser = String(pin.ownerUser).trim();
        if (pin.updatedBy) out.updatedBy = String(pin.updatedBy).trim();
        if (pin._healedFromPinId) out._healedFromPinId = sanitizeEquipPinId(pin._healedFromPinId);
        const rawExplicitType = String(pin.scadaNode?.t || '').trim().toUpperCase();
        const inferredTap = (!rawExplicitType || rawExplicitType === 'TAP' || rawExplicitType === 'PIN') && (
            pin.isTTap === true
            || rawExplicitType === 'TAP'
            || /^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${out.name} ${noteStr}`)
            || (Array.isArray(pin.scadaLines) && pin.scadaLines.some(l => l && (l._ttapTrunk || l._ttapFromId)))
        );
        if (inferredTap) out.isTTap = true;
        if (pin.scadaNode && typeof pin.scadaNode === 'object') {
            const rawT = String(pin.scadaNode.t || (inferredTap ? 'TAP' : 'VS')).toUpperCase();
            const normT = VALID_SCADA_NODE_TYPES.has(rawT) ? rawT : (inferredTap ? 'TAP' : 'VS');
            const normSt = resolveScadaNodeConductingState(normT, pin.scadaNode.st);
            const sn = { t: normT, st: normSt, col: normHex(pin.scadaNode.col) || PIN_KEY_TO_HEX[out.pinColor] || '#10b981' };
            if (normT === 'DDE') sn.normSt = 'O';
            if (pin.scadaNode.id) sn.id = String(pin.scadaNode.id).trim();
            if (pin.scadaNode.fd) sn.fd = String(pin.scadaNode.fd).trim().toUpperCase();
            if (pin.scadaNode.ph) {
                const nPh = normPhaseCodeScada(pin.scadaNode.ph);
                if (nPh !== 'ABC') sn.ph = nPh;
            }
            if (normT === 'TAP' && (!sn.id || isAutoGeneratedTapIdScada(sn.id))) {
                sn.id = buildDefaultTTapNodeIdScada({ ...out, scadaNode: sn });
            }
            if (pin.scadaNode.fuse) {
                const parsedF = window.PeaGridOpsCore?.parseFuseRating
                    ? window.PeaGridOpsCore.parseFuseRating(pin.scadaNode.fuse)
                    : { normalized: String(pin.scadaNode.fuse).trim().toUpperCase() };
                if (parsedF?.normalized) sn.fuse = parsedF.normalized;
            }
            if (pin.scadaNode.autoMainlineFuse !== undefined) sn.autoMainlineFuse = Boolean(pin.scadaNode.autoMainlineFuse);
            if (Array.isArray(pin.scadaNode.txCalcItems) && pin.scadaNode.txCalcItems.length > 0) sn.txCalcItems = pin.scadaNode.txCalcItems;
            if (Number(pin.scadaNode.txCalcMult) >= 1 && Number(pin.scadaNode.txCalcMult) <= 4) sn.txCalcMult = Number(pin.scadaNode.txCalcMult);
            if (pin.scadaNode.autoFuseSummary) sn.autoFuseSummary = String(pin.scadaNode.autoFuseSummary).trim();
            if (pin.scadaNode.kva) {
                const kv = parseInt(pin.scadaNode.kva, 10);
                if (kv > 0 && kv <= 5000) sn.kva = kv;
            }
            if (pin.scadaNode.normSt === 'O' || pin.scadaNode.normSt === 'C') {
                sn.normSt = pin.scadaNode.normSt;
            }
            if (pin.scadaNode.lk) sn.lk = String(pin.scadaNode.lk).trim();
            if (pin.scadaNode.loto) {
                const rawLt = pin.scadaNode.loto;
                const ltObj = (rawLt && typeof rawLt === 'object') ? rawLt : null;
                let cleanLt = ltObj
                    ? String(ltObj.reason || ltObj.note || ltObj.msg || 'ติดป้ายล็อก LOTO').trim()
                    : (rawLt === true ? 'ติดป้ายล็อก LOTO' : String(rawLt).trim());
                if (cleanLt === '[object Object]') cleanLt = 'ติดป้ายล็อก LOTO';
                if (cleanLt) {
                    sn.loto = cleanLt;
                    const cleanBy = String(pin.scadaNode.lotoBy || ltObj?.by || ltObj?.user || '').trim();
                    const cleanAt = String(pin.scadaNode.lotoAt || ltObj?.at || ltObj?.time || '').trim();
                    if (cleanBy) sn.lotoBy = cleanBy;
                    if (cleanAt) sn.lotoAt = cleanAt;
                }
            }
            if (pin.scadaNode.swBy) sn.swBy = String(pin.scadaNode.swBy).trim();
            if (pin.scadaNode.swAt) sn.swAt = String(pin.scadaNode.swAt).trim();
            out.scadaNode = sn;
        } else if (inferredTap) {
            const fdGuess = extractCleanFeederForTapScada(out);
            const sn = {
                t: 'TAP',
                st: 'C',
                col: PIN_KEY_TO_HEX[out.pinColor] || '#10b981',
                ...(fdGuess ? { fd: fdGuess } : {})
            };
            sn.id = buildDefaultTTapNodeIdScada({ ...out, scadaNode: sn });
            out.scadaNode = sn;
        }
        if (Array.isArray(pin.scadaLines) && pin.scadaLines.length > 0) {
            const cleanLines = pin.scadaLines.filter(l => l && l.to && l.to !== out.id).map(l => {
                const cl = { to: sanitizeEquipPinId(l.to), fd: normFd(l.fd) || 'F1', col: normHex(l.col) || '#10b981', st: l.st === 'ug' ? 'ug' : 'oh' };
                if (l.ph) {
                    const ePh = normPhaseCodeScada(l.ph);
                    if (ePh !== 'ABC') cl.ph = ePh;
                }
                if (l.cb) {
                    const eCb = normConductorCodeScada(l.cb, cl.st === 'ug');
                    if (eCb) cl.cb = eCb;
                }
                if (l.cat) cl.cat = Number(l.cat);
                if (l.lb && String(l.lb).trim()) cl.lb = String(l.lb).trim();
                if (l.side) cl.side = Number(l.side);
                if (l.off) cl.off = 1;
                if (l.jp) cl.jp = Number(l.jp);
                if (l.jf) cl.jf = 1;
                if (l.customSingleCol) { cl.customSingleCol = 1; if (l.customOwnerBrk) cl.customOwnerBrk = l.customOwnerBrk; }
                if (l._ttapId) cl._ttapId = l._ttapId;
                if (l._ttapFromId) cl._ttapFromId = l._ttapFromId;
                if (l._ttapTrunk) cl._ttapTrunk = true;
                if (l._ttapTap) cl._ttapTap = 1;
                if (l._healedVia) cl._healedVia = sanitizeEquipPinId(l._healedVia);
                if (Array.isArray(l.w) && l.w.length > 0) {
                    const cw = l.w.filter(pt => Array.isArray(pt) && pt.length >= 2 && !isNaN(parseFloat(pt[0])) && !isNaN(parseFloat(pt[1])))
                        .slice(0, MAX_WIRE_WAYPOINTS).map(pt => [Number(parseFloat(pt[0]).toFixed(6)), Number(parseFloat(pt[1]).toFixed(6))]);
                    if (cw.length > 0) cl.w = cw;
                }
                return cl;
            });
            if (cleanLines.length > 0) out.scadaLines = cleanLines;
        }
        return out;
    }

    // ========================================================================
    // 1. สไตล์ชีตหลักของแผนที่อุปกรณ์, บอลลูนชี้สายไฟ, ป้ายล็อก LOTO & โหมดซ้อม
    // ========================================================================
    function injectScadaMasterStyles() {
        if (document.getElementById('peaScadaEngineMasterCss')) return;
        const st = document.createElement('style');
        st.id = 'peaScadaEngineMasterCss';
        st.textContent = `
            .labeled-pin-tooltip { background: rgba(15,23,42,0.92); color: #fff; border: 1.5px solid #10b981; border-radius: 0.5rem; padding: 2px 7px; font-family: 'Prompt',sans-serif; font-size: 11px; font-weight: 600; box-shadow: 0 2px 6px rgba(0,0,0,0.25); white-space: nowrap; transition: opacity 0.15s ease; }
            .labeled-pin-tooltip::before { border-top-color: rgba(15,23,42,0.92) !important; }
            .scada-wire-hover-tooltip { background: rgba(15,23,42,0.96) !important; color: #f8fafc !important; border: 1.5px solid #38bdf8 !important; border-radius: 0.65rem !important; padding: 5px 9px !important; font-family: 'Prompt',sans-serif !important; font-size: 11px !important; line-height: 1.38 !important; box-shadow: 0 8px 22px rgba(2,6,23,0.55) !important; pointer-events: none !important; white-space: nowrap !important; z-index: 680 !important; }
            .scada-wire-hover-tooltip::before { border-top-color: rgba(15,23,42,0.96) !important; }
            #labeledInteractiveMap.hide-pin-tooltips .labeled-pin-tooltip { display: none !important; opacity: 0 !important; pointer-events: none !important; }
            #labeledInteractiveMap.scada-zoom-animating .labeled-pin-tooltip, #labeledInteractiveMap.scada-zoom-animating .scada-wire-hover-tooltip { opacity: 0 !important; display: none !important; transition: none !important; }
            #labeledInteractiveMap.scada-zoom-animating .scada-sym-wrap *, #labeledInteractiveMap.scada-zoom-animating .scada-sym-knife-wrap *, #labeledInteractiveMap.scada-zoom-animating .scada-sym-tap-wrap *, #labeledInteractiveMap.scada-zoom-animating .pm-plan-pin-wrap * { box-shadow: none !important; transition: none !important; }
            #equipPinModal, #deletedEquipAuditModal, #clearEquipPasswordModal { z-index: 1150 !important; }
            #scadaNodeConfigModal { z-index: 1250 !important; }
            #scadaColorPaletteModal { z-index: 1350 !important; }
            #scadaSimPlanModal { z-index: 1380 !important; }
            #scadaLotoPromptModal { z-index: 1460 !important; }
            #customAlertModal, #customConfirmModal, #customPromptModal { z-index: 1480 !important; }
            #toast { z-index: 1500 !important; }
            @media (min-width: 1024px) {
                #techMainApp { max-width: 96vw !important; width: 96vw !important; transition: max-width 0.25s ease, width 0.25s ease; }
                #jobCardsContainer { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 0.85rem !important; max-height: 72vh !important; overflow-y: auto !important; align-items: stretch !important; }
                #jobCardsContainer > * { margin-top: 0 !important; }
                #jobCardsContainer > button, #jobCardsContainer > div.sticky, #jobCardsContainer > div.text-center, #jobCardsContainer > .pea-full-row { grid-column: 1 / -1 !important; }
                #jobCardsContainer > div.rounded-2xl { display: flex !important; flex-direction: column !important; height: 100% !important; }
                #jobCardsContainer > div.rounded-2xl > div:last-child { margin-top: auto !important; padding-top: 0.65rem !important; }
                #techMainApp #labeledInteractiveMap { height: clamp(470px, calc(100dvh - 285px), 74vh) !important; min-height: 470px !important; }
            }
            #mapFullscreenContainer.map-is-fullscreen { position: fixed !important; inset: 0 !important; z-index: 900 !important; background: #0f172a !important; padding: 0.75rem !important; display: flex !important; flex-direction: column !important; overflow: hidden !important; }
            #mapFullscreenContainer.map-is-fullscreen > #scadaControlToolbar { flex: 0 0 auto !important; max-height: 38dvh !important; overflow-y: auto !important; }
            #mapFullscreenContainer.map-is-fullscreen > div:not(#scadaControlToolbar) { flex: 1 1 0% !important; min-height: 0 !important; display: flex !important; flex-direction: column !important; }
            #mapFullscreenContainer.map-is-fullscreen #labeledInteractiveMap { flex: 1 1 0% !important; height: 100% !important; min-height: 0 !important; border-radius: 1rem !important; }
            #labeledInteractiveMap .leaflet-popup-pane { z-index: 650 !important; }
            #labeledInteractiveMap .leaflet-popup-content-wrapper { border-radius: 1rem !important; padding: 2px !important; overflow: hidden !important; box-shadow: 0 10px 28px rgba(15,23,42,0.45) !important; }
            #labeledInteractiveMap .leaflet-popup-content { margin: 10px 8px 10px 12px !important; max-height: 235px !important; overflow-y: auto !important; overflow-x: hidden !important; -webkit-overflow-scrolling: touch !important; touch-action: pan-y !important; overscroll-behavior: contain !important; padding-right: 6px !important; }
            #mapFullscreenContainer.map-is-fullscreen #labeledInteractiveMap .leaflet-popup-content { max-height: 62dvh !important; }
            .scada-sym-wrap { position: relative; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }
            .scada-sym-diamond { width: 17px; height: 17px; transform: rotate(45deg); border-radius: 3px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; }
            .scada-sym-circle { width: 19px; height: 19px; border-radius: 9999px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; }
            .scada-sym-tr { width: 21px; height: 21px; border-radius: 9999px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 900; letter-spacing: -0.3px; }
            .scada-sym-breaker { width: 22px; height: 22px; border-radius: 5px; box-shadow: 0 0 0 2px rgba(15,23,42,0.75), 0 3px 8px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 9.5px; font-weight: 900; letter-spacing: -0.3px; }
            .scada-sym-vb { width: 20px; height: 20px; border-radius: 4px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 900; letter-spacing: -0.3px; }
            .scada-sym-fuse { width: 20px; height: 20px; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 900; line-height: 1; }
            .scada-sym-knife-wrap { position: relative; width: 32px; height: 22px; display: flex; align-items: center; justify-content: center; }
            .scada-sym-knife { width: 30px; height: 19px; border-radius: 5px; box-shadow: 0 2px 6px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; }
            .scada-sym-dde-wrap { position: relative; width: 36px; height: 26px; display: flex; align-items: center; justify-content: center; }
            .scada-sym-dde { width: 34px; height: 20px; border-radius: 6px; background: #0f172a; box-shadow: 0 2px 7px rgba(0,0,0,0.55); display: flex; align-items: center; justify-content: center; }
            .scada-sym-tap-wrap { position: relative; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; }
            .scada-sym-tap-dot { width: 11px; height: 11px; border-radius: 9999px; box-shadow: 0 0 0 1px rgba(15,23,42,0.45), 0 1px 4px rgba(0,0,0,0.45); transition: transform 0.12s ease; }
            .scada-sym-tap-wrap:hover .scada-sym-tap-dot { transform: scale(1.25); }
            .scada-warn-dot { position: absolute; top: -4px; right: -5px; width: 13px; height: 13px; border-radius: 9999px; background: #f59e0b; color: #0f172a; border: 1.5px solid #fff; font-size: 8px; font-weight: 900; display: flex; align-items: center; justify-content: center; z-index: 5; }
            .scada-loto-badge { position: absolute; top: -6px; left: -6px; min-width: 15px; height: 15px; padding: 0 2px; border-radius: 9999px; background: #dc2626; color: #fff; border: 1.5px solid #fef08a; font-size: 8.5px; font-weight: 900; display: flex; align-items: center; justify-content: center; z-index: 8; box-shadow: 0 2px 6px rgba(220,38,38,0.75); }
            .scada-tie-badge { position: absolute; bottom: -5px; left: -6px; padding: 0 3px; height: 13px; border-radius: 9999px; background: #0f172a; color: #fde047; border: 1.5px solid #fff; font-size: 8px; font-weight: 900; display: flex; align-items: center; justify-content: center; z-index: 6; }
            .scada-deenergized-pin { opacity: 0.94; }
            #labeledInteractiveMap.scada-draw-cursor, #labeledInteractiveMap.scada-move-pin-selected, #labeledInteractiveMap.scada-cut-dde-active { cursor: crosshair !important; }
            #labeledInteractiveMap.scada-cut-dde-active .leaflet-scadaUnifiedLinesPane-pane * { cursor: crosshair !important; pointer-events: stroke !important; }
            #labeledInteractiveMap.scada-move-wire-active, #labeledInteractiveMap.scada-move-pin-active .leaflet-marker-icon { cursor: grab !important; touch-action: none !important; }
            #labeledInteractiveMap.scada-move-wire-dragging, #labeledInteractiveMap.scada-move-pin-dragging, #labeledInteractiveMap.scada-move-pin-dragging .leaflet-marker-icon { cursor: grabbing !important; touch-action: none !important; }
            #labeledInteractiveMap .scada-wire-grab-handle { pointer-events: stroke !important; cursor: grab !important; touch-action: none !important; }
            #labeledInteractiveMap.scada-draw-cursor .leaflet-scadaUnifiedLinesPane-pane *, #labeledInteractiveMap.scada-move-wire-active .leaflet-scadaUnifiedLinesPane-pane *, #labeledInteractiveMap.scada-move-wire-active .leaflet-marker-pane *, #labeledInteractiveMap.scada-move-pin-active .leaflet-scadaUnifiedLinesPane-pane * { pointer-events: none !important; }
            .scada-cad-grip-vertex { width: 14px; height: 14px; background: #facc15; border: 2px solid #0f172a; border-radius: 3px; box-shadow: 0 0 0 1.5px #fff, 0 2px 6px rgba(0,0,0,0.55); cursor: move; touch-action: none !important; }
            .scada-cad-grip-vertex.delete-mode { background: #ef4444 !important; border-color: #fff !important; cursor: pointer !important; }
            .scada-cad-grip-mid { width: 15px; height: 15px; background: #0ea5e9; color: #fff; border: 1.5px solid #fff; border-radius: 9999px; box-shadow: 0 2px 6px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 900; line-height: 1; cursor: grab; touch-action: none !important; }
            @keyframes scadaPinSelectPulse { 0%, 100% { transform: scale(1); opacity: 0.95; } 50% { transform: scale(1.22); opacity: 0.45; } }
            .scada-pin-selected-ring { width: 38px; height: 38px; border-radius: 9999px; border: 2.5px dashed #22d3ee; background: rgba(34,211,238,0.16); box-shadow: 0 0 12px rgba(34,211,238,0.75); animation: scadaPinSelectPulse 1.3s infinite ease-in-out; pointer-events: none !important; }
            #labeledInteractiveMap.scada-sim-mode-map { box-shadow: inset 0 0 0 3.5px #a855f7, 0 0 18px rgba(168,85,247,0.45) !important; border-radius: 1rem; }
            @keyframes scadaSimPulseGlow { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.72; transform: scale(1.03); } }
            .scada-sim-live-pill { animation: scadaSimPulseGlow 1.8s infinite ease-in-out; }
            .scada-sim-float-badge { pointer-events: none; position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 440; background: linear-gradient(135deg,rgba(88,28,135,0.94),rgba(126,34,206,0.94)); color: #fff; border: 1.5px solid #e9d5ff; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 800; box-shadow: 0 4px 14px rgba(88,28,135,0.55); white-space: nowrap; }
            body.role-viewer-readonly .scada-edit-only, body.role-scada-readonly .scada-edit-only, body.scada-sim-active .scada-edit-only,
            body.role-viewer-readonly #btnTogglePinMoveMode, body.role-viewer-readonly #btnToggleWireMoveMode, body.role-viewer-readonly #btnToggleScadaDrawMode, body.role-viewer-readonly #btnToggleScadaCutDdeMode,
            body.role-scada-readonly #btnTogglePinMoveMode, body.role-scada-readonly #btnToggleWireMoveMode, body.role-scada-readonly #btnToggleScadaDrawMode, body.role-scada-readonly #btnToggleScadaCutDdeMode,
            body.scada-sim-active #btnTogglePinMoveMode, body.scada-sim-active #btnToggleWireMoveMode, body.scada-sim-active #btnToggleScadaDrawMode, body.scada-sim-active #btnToggleScadaCutDdeMode,
            body.role-viewer-readonly #mapLongPressHintBadge, body.role-scada-readonly #mapLongPressHintBadge, body.scada-sim-active #mapLongPressHintBadge,
            body.role-viewer-readonly #adminBulkPinColorBar, body.role-scada-readonly #adminBulkPinColorBar, body.scada-sim-active #adminBulkPinColorBar,
            body.role-viewer-readonly .equip-real-edit-btn, body.role-scada-readonly .equip-real-edit-btn, body.scada-sim-active .equip-real-edit-btn,
            body.role-viewer-readonly .equip-color-quick-row, body.role-scada-readonly .equip-color-quick-row, body.scada-sim-active .equip-color-quick-row { display: none !important; }
            #scadaBreakerLiveStatsBadge { font-variant-numeric: tabular-nums; }
            .scada-tb-top { display: flex; flex-direction: column; gap: 0.38rem; }
            .scada-tb-top-row1 { display: flex; width: 100%; align-items: flex-start; justify-content: space-between; gap: 0.4rem; min-width: 0; }
            .scada-tb-top-brand-wrap { display: flex; align-items: center; gap: 0.4rem; min-width: 0; flex-wrap: wrap; }
            .scada-tb-brand { font-size: 11.5px; font-weight: 800; color: #5eead4; letter-spacing: 0.01em; white-space: nowrap; flex-shrink: 0; }
            .scada-tb-collapse-btn { margin-left: auto; background: rgba(30,41,59,0.92); color: #e2e8f0; border: 1px solid rgba(100,116,139,0.7); border-radius: 0.65rem; padding: 4px 9px; font-size: 11px; font-weight: 700; white-space: nowrap; flex-shrink: 0; transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease; }
            .scada-tb-collapse-btn:hover { background: #334155; color: #ffffff; border-color: #94a3b8; }
            @media (min-width: 768px) {
                .scada-tb-top-row1 { align-items: center; }
            }
            .scada-tb-body { display: flex; flex-direction: column; gap: 0.45rem; padding-top: 0.45rem; border-top: 1px solid rgba(51,65,85,0.7); }
            .scada-tb-body.is-collapsed { display: none !important; }
            .scada-tb-cat-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; background: rgba(2,6,23,0.6); border: 1px solid rgba(51,65,85,0.8); border-radius: 0.75rem; padding: 3px; }
            .scada-tb-cat-tab { background: transparent; color: #cbd5e1; border: 1px solid transparent; border-radius: 0.55rem; padding: 4.5px 9px; font-size: 11px; font-weight: 700; white-space: nowrap; flex-shrink: 0; transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease; font-variant-numeric: tabular-nums; }
            .scada-tb-cat-tab:hover { color: #ffffff; background: rgba(30,41,59,0.75); }
            .scada-tb-cat-tab[aria-selected="true"] { background: #0f766e; color: #f0fdfa; border-color: rgba(94,234,212,0.5); box-shadow: 0 1px 3px rgba(0,0,0,0.35); }
            .scada-tb-cat-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.45rem; }
            @media (min-width: 768px) {
                .scada-tb-cat-grid[data-active-cat="all"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            }
            .scada-tb-cat-card { background: rgba(30,41,59,0.55); border: 1px solid rgba(71,85,105,0.6); border-radius: 0.8rem; padding: 0.5rem 0.6rem; display: flex; flex-direction: column; gap: 0.38rem; min-width: 0; }
            .scada-tb-cat-card.is-hidden-by-cat { display: none !important; }
            .scada-tb-cat-head { display: flex; align-items: center; justify-content: space-between; gap: 0.35rem; font-size: 10.5px; font-weight: 700; letter-spacing: 0.01em; color: #94a3b8; }
            .scada-tb-cat-card[data-scada-cat-card="ops"] .scada-tb-cat-title { color: #ddd6fe; }
            .scada-tb-cat-card[data-scada-cat-card="safety"] .scada-tb-cat-title { color: #fecdd3; }
            .scada-tb-cat-card[data-scada-cat-card="edit"] .scada-tb-cat-title { color: #fde68a; }
            .scada-tb-cat-card[data-scada-cat-card="display"] .scada-tb-cat-title { color: #bae6fd; }
            .scada-tb-slot button, .scada-tb-slot select, .scada-tb-slot span { white-space: nowrap; flex-shrink: 0; font-variant-numeric: tabular-nums; }
            .scada-draw-fields-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.375rem; }
            @media (min-width: 640px) { .scada-draw-fields-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
            @media (min-width: 1024px) { .scada-draw-fields-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
        `;
        document.head.appendChild(st);
    }

    // ========================================================================
    // 2. สร้างโครงสร้างแท็บแผนที่อุปกรณ์, แถบสลับสาขา 40 กฟส., เครื่องมือ SCADA & โมดอล
    // ========================================================================
    function injectScadaModalsAndTabUI() {
        const mainApp = document.getElementById('techMainApp');
        if (mainApp && !document.getElementById('mainViewSwitcher')) {
            document.getElementById('mainViewSwitcherPlaceholder')?.remove();
            const headerEl = mainApp.querySelector('.bg-gradient-to-r');
            const footerEl = mainApp.lastElementChild;
            const jobsWrapper = document.createElement('div');
            jobsWrapper.id = 'jobsMainViewWrapper';
            Array.from(mainApp.children).forEach(ch => { if (ch !== headerEl && ch !== footerEl) jobsWrapper.appendChild(ch); });

            const switcherBar = document.createElement('div');
            switcherBar.id = 'mainViewSwitcher';
            switcherBar.className = 'grid grid-cols-2 gap-2 p-2.5 bg-slate-100 border-b border-slate-200';
            switcherBar.innerHTML = `<button type="button" id="mainTabBtn-jobs" onclick="switchTechMainTab('jobs')"><span>📋 รายการใบงานซ่อม</span></button><button type="button" id="mainTabBtn-map" onclick="switchTechMainTab('map')"><span>⚡ แผนที่ อุปกรณ์ ไฟฟ้า</span><span id="mapTabPinCountBadge">0</span></button>`;

            const filterLabels = { all: 'รวม', green: '🟢เขียว', yellow: '🟡เหลือง', orange: '🟠ส้ม', red: '🔴แดง', blue: '🔵ฟ้า', purple: '🟣ม่วง', brown: '🟤น้ำตาล' };
            const filterPillsHtml = ['all', ...ALL_PIN_COLOR_KEYS].map(k => `<button type="button" id="colorFilterBtn-${k}" onclick="selectEquipPinColorFilter('${k}')"><span class="whitespace-nowrap">${filterLabels[k]}</span><span class="text-[10px] opacity-95 whitespace-nowrap">(<span id="countPinColor-${k}">0</span>)</span></button>`).join('');
            const bulkColorBtns = [['green','bg-emerald-600','เขียว'],['yellow','bg-amber-500','เหลือง'],['orange','bg-orange-500','ส้ม'],['red','bg-rose-600','แดง'],['blue','bg-sky-600','ฟ้า'],['purple','bg-purple-600','ม่วง'],['brown','bg-amber-800','น้ำตาล']].map(([k, cls, lbl]) => `<button type="button" onclick="bulkChangeAllPinsColor('${k}')" class="${cls} hover:opacity-90 text-white px-2 py-1 rounded-lg text-[10px] font-bold shadow-sm">⚡ ${lbl}</button>`).join('');

            const mapSection = document.createElement('div');
            mapSection.id = 'labeledMapViewWrapper';
            mapSection.className = 'hidden flex-col lg:grid-cols-12 lg:items-start';
            mapSection.innerHTML = `<div class="p-3.5 bg-slate-50 border-b border-slate-200 space-y-2.5 lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:border-l lg:border-slate-200"><div id="scadaAdminBranchScopeWrap" class="hidden"></div><div class="flex items-center justify-between bg-teal-50/90 border border-teal-200 px-3 py-1.5 rounded-xl text-[11px]"><span class="font-bold text-teal-900 flex items-center gap-1"><span>⚡ แผนที่ อุปกรณ์ ไฟฟ้า</span><span id="currentEquipGroupHeaderBadge" class="bg-teal-700 text-white px-2 py-0.5 rounded-md text-[10px] font-extrabold">-</span></span><span class="text-[10px] text-teal-700 font-semibold">🔒 แยกตามสังกัด</span></div><div class="flex gap-1.5 relative"><div class="relative flex-1" id="searchEquipAutocompleteBox"><input type="text" id="searchLabeledPinInput" autocomplete="off" oninput="onSearchEquipInputChange(this.value)" onfocus="onSearchEquipInputChange(this.value)" onkeydown="onSearchEquipKeyDown(event)" placeholder="🔍 ค้นหาชื่อรหัส, เลข SCADA ID, วงจร..." class="w-full px-3.5 py-2 pr-8 text-xs bg-white font-medium"><button type="button" onclick="clearSearchEquipInput()" class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold">&times;</button><div id="searchEquipDropdown" class="hidden absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-60 overflow-y-auto z-[600] divide-y divide-slate-100"></div></div><button type="button" onclick="focusMapOnSearchMatch()" class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-xl text-xs font-bold shadow-sm whitespace-nowrap">🗺️ ค้นหาดู Map</button></div><div class="space-y-1"><div class="text-[10px] font-bold text-slate-500 flex items-center justify-between px-0.5"><span>🎨 ตัวกรองแสดงตามสีหมุด (แยกจากสีสายไฟ):</span><button type="button" onclick="selectEquipPinColorFilter('all')" class="text-teal-700 hover:underline font-bold">แสดงทุกสี</button></div><div class="grid grid-cols-4 sm:grid-cols-8 lg:grid-cols-4 gap-1" id="equipColorFilterPills">${filterPillsHtml}</div></div><div class="flex flex-wrap items-center justify-between gap-1.5"><div class="flex flex-wrap gap-1.5"><button type="button" onclick="openEquipPinModal(null)" class="equip-real-edit-btn bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">➕ เพิ่มป้ายกำกับ</button><button type="button" onclick="document.getElementById('importLabelsFileInput').click()" class="equip-real-edit-btn bg-white hover:bg-slate-100 text-teal-700 border border-teal-300 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">📂 นำเข้าไฟล์</button><input type="file" id="importLabelsFileInput" accept=".json,.geojson,.kml,.csv,.xlsx,.xls" class="hidden" onchange="handleImportLabeledFile(event)"><button type="button" onclick="exportLabeledPinsToExcel()" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">📊 ส่งออก Excel</button><button type="button" onclick="exportLabeledPinsToJson()" class="bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">📥 ส่งออก JSON</button></div><div class="flex items-center gap-1"><button type="button" id="togglePinNamesBtn" onclick="toggleShowAllPinNames()" class="bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-2 py-1.5 rounded-xl text-[11px] font-semibold">🏷️ ชื่อรหัส: อัตโนมัติ (ซูม ≥15)</button><button type="button" onclick="centerMapOnMyGps()" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">📍 พิกัดฉัน</button></div></div><div id="adminBulkPinColorBar" class="hidden flex-col gap-2 p-2.5 bg-amber-50/90 border border-amber-300 rounded-xl text-[11px]"><div class="flex flex-wrap items-center justify-between gap-1.5"><span class="font-extrabold text-amber-900">👑 เครื่องมือแอดมิน (Admin):</span><button type="button" onclick="openDeletedEquipAuditModal()" class="bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-sm">📜 ประวัติผู้ลบหมุด (<span id="adminDeletedAuditCountBadge">0</span>)</button></div><div class="flex flex-wrap items-center gap-1 pt-1 border-t border-amber-200/80"><span class="text-[10px] font-bold text-amber-800 mr-0.5">เปลี่ยนสีหมุดในสาขา:</span>${bulkColorBtns}</div></div></div><div class="lg:col-span-8 lg:col-start-1 lg:row-start-1 lg:row-span-2 flex flex-col"><div id="mapActiveNavContainer" class="hidden px-3.5 pt-3"><div class="p-3 bg-blue-50/95 border-2 border-blue-400 rounded-2xl shadow-sm space-y-2 text-xs text-blue-950"><div id="mapActiveNavBody"></div><div class="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-blue-200"><div class="flex flex-wrap gap-1.5"><button type="button" onclick="openExternalGoogleMapsForActiveNav()" class="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">🗺️ เปิด Google Maps</button><button type="button" onclick="copyActiveNavPinToClipboard()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">📋 คัดลอก</button><button type="button" onclick="shareActiveNavPinToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">💬 แชร์ LINE</button><button type="button" onclick="zoomToActiveNavRoute()" class="bg-white hover:bg-blue-100 text-blue-700 border border-blue-300 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">🔍 ดูเส้นทาง</button></div><button type="button" onclick="stopLabeledPlaceNavigation()" class="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">❌ ยกเลิก</button></div></div></div><div id="mapFullscreenContainer" class="p-3.5 pb-2 lg:p-4 isolate z-10"><div class="relative isolate rounded-2xl overflow-hidden border-2 border-slate-200 shadow-inner bg-slate-100"><div id="labeledInteractiveMap" class="w-full h-[350px] sm:h-[420px] z-0 hide-pin-tooltips"></div><div id="mapFloatingActionBtns" class="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-1.5"><button type="button" onclick="fitAllLabeledPinsOnMap()" class="bg-white/95 hover:bg-white text-slate-800 border border-slate-300 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-md">🌐 ดูหมุดทั้งหมดในกลุ่ม</button><button type="button" id="toggleFullscreenMapBtn" onclick="toggleMapFullscreenMode()" class="bg-slate-900/90 hover:bg-slate-900 text-white border border-slate-700 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-md">⛶ ขยายแผนที่เต็มจอ</button></div></div></div></div><div class="lg:col-span-4 lg:col-start-9 lg:row-start-2 lg:border-l lg:border-slate-200 flex flex-col"><div class="px-4 py-2 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs"><span id="labeledListSummaryText" class="font-bold text-teal-800">⚡ อุปกรณ์ไฟฟ้าในกลุ่ม (0)</span><div class="flex items-center gap-1.5"><select id="sortLabeledPinsSelect" onchange="renderLabeledPlacesList(false)" class="px-2 py-1 text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded-lg"><option value="nearest">📏 เรียงตามระยะใกล้ฉันที่สุด</option><option value="name_asc">🔤 เรียงตามชื่อรหัส ก ➔ ฮ</option></select><button type="button" onclick="openClearEquipModal()" class="equip-real-edit-btn bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-2.5 py-1 rounded-lg text-[11px] font-bold">🗑️ ล้างข้อมูล</button></div></div><div id="labeledPlacesCardsContainer" class="p-3.5 pt-2 space-y-2.5 max-h-[42vh] lg:max-h-[46vh] overflow-y-auto"></div></div>`;

            mainApp.insertBefore(switcherBar, footerEl);
            mainApp.insertBefore(jobsWrapper, footerEl);
            mainApp.insertBefore(mapSection, footerEl);
        }

        const modalColorBtns = [['green','from-emerald-500 to-teal-700','เขียว'],['yellow','from-amber-400 to-yellow-600','เหลือง'],['orange','from-orange-400 to-orange-600','ส้ม'],['red','from-rose-500 to-red-700','แดง'],['blue','from-sky-400 to-blue-600','ฟ้า'],['purple','from-purple-500 to-purple-800','ม่วง'],['brown','from-amber-700 to-yellow-950','น้ำตาล']].map(([k, g, lbl]) => `<button type="button" id="pinColorBtn-${k}" onclick="selectModalPinColor('${k}')" class="py-2 px-1.5 rounded-xl border-2 font-bold text-[11px] flex flex-col items-center gap-1 transition"><span class="w-6 h-6 rounded-full bg-gradient-to-br ${g} text-white flex items-center justify-center shadow-sm text-xs">⚡</span><span>${lbl}</span></button>`).join('');

        const modalsHtml = [
            ['equipPinModal', `<div id="equipPinModal" class="fixed inset-0 bg-slate-900/65 hidden z-[1150] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col"><div class="px-4 py-3 bg-gradient-to-r from-teal-700 to-emerald-600 text-white flex justify-between items-center"><h3 id="equipPinModalTitle" class="font-bold text-sm">⚡ เพิ่มข้อมูลอุปกรณ์ไฟฟ้า</h3><button type="button" onclick="closeEquipPinModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-3.5 text-xs overflow-y-auto flex-1"><div class="p-2.5 bg-teal-50 border border-teal-200 rounded-xl text-teal-900 flex items-center justify-between"><span class="font-bold">🏢 กลุ่มผู้ใช้งานที่มีสิทธิ์เห็นข้อมูลนี้:</span><span id="equipModalGroupBadge" class="bg-teal-700 text-white font-extrabold px-2.5 py-0.5 rounded-lg text-[11px]">-</span></div><div><label class="block font-bold text-slate-700 mb-1">🏷️ ชื่อรหัส / ชื่ออุปกรณ์ไฟฟ้า <span class="text-rose-500">*</span></label><input type="text" id="equipCodeNameInput" placeholder="เช่น BNF05VS-107, TR-0125..." class="w-full px-3.5 py-2 text-sm font-semibold text-slate-800"></div><div><div class="flex flex-wrap items-center justify-between gap-1 mb-1"><label class="block font-bold text-slate-700">📍 พิกัด หรือ ลิงก์ GPS <span class="text-rose-500">*</span></label><div class="flex items-center gap-1"><button type="button" onclick="if(window.openUniversalPeaGpsPicker) window.openUniversalPeaGpsPicker({ inputId: 'equipCoordInput', title: 'เลือกพิกัดหมุดอุปกรณ์ไฟฟ้า' })" class="text-[11px] bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 px-2 py-1 rounded-lg font-bold whitespace-nowrap shrink-0">🗺️ เลือกพิกัดในแมป</button><button type="button" onclick="fillEquipCurrentGps()" class="text-[11px] bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2 py-1 rounded-lg font-bold whitespace-nowrap shrink-0">📍 พิกัดฉัน</button></div></div><input type="text" id="equipCoordInput" placeholder="วางพิกัด เช่น 13.1361, 101.0322 หรือลิงก์ maps.app.goo.gl..." class="w-full px-3.5 py-2 text-xs font-medium text-slate-800"><p id="equipShortLinkStatus" class="text-[10px] text-slate-400 mt-1">รองรับทั้งพิกัดตัวเลข ลิงก์เต็ม ลิงก์สั้น และจิ้มเลือกจากแผนที่</p></div><div><label class="block font-bold text-slate-700 mb-1.5">🎨 เลือกสีหมุดสายฟ้า (7 สี • แยกจากสีสายไฟ)</label><input type="hidden" id="equipPinColorInput" value="green"><div class="grid grid-cols-4 sm:grid-cols-7 gap-1.5">${modalColorBtns}</div></div><div><label class="block font-bold text-slate-700 mb-1">📝 รายละเอียดเพิ่มเติม / บริเวณ</label><input type="text" id="equipNoteInput" placeholder="เช่น ขนาด 160 kVA, เสาต้นที่ 12..." class="w-full px-3.5 py-2 text-xs text-slate-700"></div><div class="p-3 bg-amber-50/90 border border-amber-200 rounded-xl space-y-2"><div class="flex items-center justify-between"><label class="font-bold text-amber-900 text-xs">⏰ ตั้งวันที่เปลี่ยนสีหมุดอัตโนมัติ (ถ้ามี)</label><button type="button" onclick="document.getElementById('equipDueDateInput').value='';" class="text-[10px] text-rose-600 hover:underline font-bold">✖ ล้างวันที่กำหนด</button></div><div class="grid grid-cols-2 gap-2"><div><label class="block text-[10px] font-semibold text-slate-600 mb-0.5">📅 เมื่อถึงวันที่</label><input type="date" id="equipDueDateInput" class="w-full px-2.5 py-1.5 text-xs bg-white font-semibold text-slate-800"></div><div><label class="block text-[10px] font-semibold text-slate-600 mb-0.5">🎨 ให้เปลี่ยนเป็น</label><select id="equipDueColorInput" class="w-full px-2.5 py-1.5 text-xs bg-white font-bold text-slate-800"><option value="red">🔴 สีแดง</option><option value="orange">🟠 สีส้ม</option><option value="yellow">🟡 สีเหลือง</option><option value="blue">🔵 สีฟ้า</option><option value="purple">🟣 สีม่วง</option><option value="brown">🟤 สีน้ำตาล</option><option value="green">🟢 สีเขียว</option></select></div></div></div></div><div class="p-3 bg-slate-50 border-t flex items-center gap-2"><button type="button" id="deleteEquipPinInModalBtn" onclick="deleteEquipPinFromModal()" class="hidden px-3.5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs shadow">🗑️ ลบหมุด</button><button type="button" onclick="closeEquipPinModal()" class="px-3.5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" id="saveEquipPinSubmitBtn" onclick="saveEquipPinModal()" class="flex-1 bg-teal-600 hover:bg-teal-700 text-white font-bold py-2.5 rounded-xl shadow text-xs sm:text-sm">💾 บันทึกข้อมูล</button></div></div></div>`],
            ['deletedEquipAuditModal', `<div id="deletedEquipAuditModal" class="fixed inset-0 bg-slate-900/65 hidden z-[1150] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[88dvh] overflow-hidden flex flex-col"><div class="px-4 py-3 bg-gradient-to-r from-rose-700 to-slate-900 text-white flex justify-between items-center"><h3 class="font-bold text-sm">📜 ประวัติการลบหมุดอุปกรณ์ไฟฟ้า (เฉพาะ Admin)</h3><button type="button" onclick="closeDeletedEquipAuditModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="px-4 py-2 bg-rose-50 border-b border-rose-200 flex justify-between items-center text-[11px] text-rose-900 font-semibold"><span id="deletedEquipAuditSummaryText">รายการที่ถูกลบทั้งหมด 0 รายการ</span><button type="button" onclick="clearDeletedEquipAuditLogs()" class="text-rose-700 hover:underline font-bold">🗑️ ล้างประวัติการลบ</button></div><div id="deletedEquipAuditListContainer" class="p-3.5 overflow-y-auto space-y-2 flex-1 bg-slate-50 text-xs"></div><div class="p-3 bg-white border-t flex justify-end"><button type="button" onclick="closeDeletedEquipAuditModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold">ปิดหน้าต่าง</button></div></div></div>`],
            ['clearEquipPasswordModal', `<div id="clearEquipPasswordModal" class="fixed inset-0 bg-slate-900/65 hidden z-[1150] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col"><div class="px-4 py-3 bg-gradient-to-r from-rose-600 to-red-700 text-white flex justify-between items-center"><h3 class="font-bold text-sm">🗑️ ยืนยันการล้างข้อมูลอุปกรณ์ไฟฟ้า</h3><button type="button" onclick="closeClearEquipModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-3 text-xs"><p id="clearEquipWarningText" class="text-slate-600 leading-relaxed font-medium"></p><div><label class="block font-bold text-slate-700 mb-1">🔑 รหัสผ่านเข้าใช้งานของคุณ</label><input type="password" id="clearEquipPasswordInput" placeholder="กรอกรหัสผ่าน..." class="w-full px-3.5 py-2 text-center text-base font-extrabold tracking-widest text-rose-700" onkeydown="if(event.key==='Enter' && !event.isComposing){ event.preventDefault(); confirmClearAllEquipPins(); }"></div></div><div class="p-3 bg-slate-50 border-t flex gap-2"><button type="button" onclick="closeClearEquipModal()" class="flex-1 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" id="confirmClearEquipSubmitBtn" onclick="confirmClearAllEquipPins()" class="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-2 rounded-xl shadow text-xs">🗑️ ยืนยันล้างข้อมูล</button></div></div></div>`],
            ['scadaNodeConfigModal', `<div id="scadaNodeConfigModal" class="fixed inset-0 bg-slate-900/70 hidden z-[1250] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[90dvh]"><div class="px-4 py-3 bg-gradient-to-r from-slate-900 to-teal-800 text-white flex justify-between items-center"><h3 class="font-bold text-sm">⚡ ตั้งค่าสัญลักษณ์และข้อมูล SCADA</h3><button type="button" onclick="closeScadaNodeModal()" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-3 text-xs overflow-y-auto flex-1"><div class="flex items-center justify-between gap-2 p-2.5 bg-slate-100 rounded-xl border border-slate-200"><div id="scadaModalPinTitle" class="font-bold text-slate-800 text-sm truncate"></div><button type="button" onclick="autoDetectScadaFieldsFromTitle()" class="shrink-0 bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">✨ ดึงค่าจากชื่อรหัส</button></div><input type="hidden" id="scadaModalPinId" value=""><div class="grid grid-cols-2 gap-2.5"><div><label class="block font-bold text-slate-700 mb-1">🔣 ประเภทสัญลักษณ์ผัง</label><select id="scadaModalEquipType" class="w-full px-3 py-2 font-bold text-slate-800 bg-white"><option value="PIN">⚡ หมุดสายฟ้า (ทั่วไป)</option><option value="TAP">• หมุดแทปกลมเล็ก (T-Tap)</option><option value="DDE">╣╠ จุดปลายสายชนกันไม่ต่อกัน (DDE)</option><option value="TR">☋ หม้อแปลงจำหน่าย (TR)</option><option value="VS">◆ สวิตช์ SCADA (VS / LBS)</option><option value="VSC">● สวิตช์ SCADA กลม (VSC)</option><option value="S">_/  _ สวิตช์ใบมีด Manual (S)</option><option value="DF">&amp; ดร็อปเอาต์ฟิวส์ (DF / FCO)</option><option value="CB">■ เบรกเกอร์สถานีต้นทาง (CB)</option><option value="RC">■ รีคลอสเซอร์ต้นทาง/กลางสาย (RC)</option><option value="VB">▣ เบรกเกอร์กลางสาย (VB)</option><option value="GEN">Ⓖ ผู้ผลิตไฟฟ้ารายเล็ก (GEN)</option></select></div><div><label class="block font-bold text-slate-700 mb-1">📟 เลข SCADA ID</label><input type="text" id="scadaModalIdInput" placeholder="เช่น 3419, 513" class="w-full px-3 py-2 font-mono font-bold text-slate-800 bg-white"></div></div><div class="grid grid-cols-2 gap-2.5"><div><label class="block font-bold text-slate-700 mb-1">🚦 สถานะสวิตช์ปัจจุบัน</label><select id="scadaModalStateSelect" class="w-full px-3 py-2 font-bold text-slate-800 bg-white"><option value="C">🟢 สับจ่ายไฟปกติ (NC)</option><option value="O">⚪ ปลด / จุดแบ่งเขต (N.O.)</option><option value="F">🔴 ทริป / ชำรุดห้ามสับ</option></select></div><div><label class="block font-bold text-slate-700 mb-1">🔌 รหัสวงจร / ฟีดเดอร์</label><input type="text" id="scadaModalFeederInput" placeholder="เช่น BNG6, BNF06" class="w-full px-3 py-2 font-bold text-slate-800 bg-white uppercase"></div></div><div class="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2"><div class="flex flex-wrap items-center justify-between gap-1.5"><label for="scadaModalFuseInput" class="font-bold text-amber-950">🧨 พิกัดฟิวส์ลิ้งประจำจุด</label><button type="button" id="btnOpenScadaModalFuseCalc" onclick="if(window.openPinMainlineFuseCalcModal) window.openPinMainlineFuseCalcModal(document.getElementById('scadaModalPinId')?.value, true)" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[10.5px] shadow-sm whitespace-nowrap shrink-0 transition">🧮 คำนวณหม้อแปลง</button></div><div class="grid grid-cols-3 gap-2"><div><input type="text" id="scadaModalFuseInput" placeholder="เช่น 15K, 25K" class="w-full px-2.5 py-1.5 font-bold text-slate-900 bg-white border border-amber-300 rounded-lg uppercase tabular-nums"></div><div><select id="scadaModalKvaSelect" aria-label="ขนาดหม้อแปลง kVA" class="w-full px-2 py-1.5 font-bold text-slate-800 bg-white border border-amber-300 rounded-lg"><option value="">☋ หม้อแปลง (kVA)</option><option value="30">30 kVA (2K)</option><option value="50">50 kVA (3K)</option><option value="100">100 kVA (5K)</option><option value="160">160 kVA (6K)</option><option value="250">250 kVA (10K)</option><option value="315">315 kVA (12K)</option><option value="400">400 kVA (15K)</option><option value="500">500 kVA (20K)</option><option value="630">630 kVA (25K)</option><option value="800">800 kVA (30K)</option><option value="1000">1000 kVA (40K)</option><option value="1250">1250 kVA (50K)</option><option value="1500">1500 kVA (65K)</option><option value="2000">2000 kVA (80K)</option></select></div><div><select id="scadaModalNormalStateSelect" aria-label="สถานะผังปกติ" class="w-full px-2 py-1.5 font-bold text-slate-800 bg-white border border-amber-300 rounded-lg"><option value="">📌 ผังปกติ: อัตโนมัติ</option><option value="C">ปกติสับ (N.C.)</option><option value="O">ปกติปลด (N.O. Tie)</option></select></div></div><div id="scadaModalAutoFuseHint" class="hidden text-[10.5px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-2 py-1 tabular-nums"></div></div><div><label class="block font-bold text-indigo-800 mb-1">🌿 เฟสประจำจุด / กิ่งสายแยกย่อย (ใช้ตัดซอยคนละเฟสตอนฟอลต์ลงดิน)</label><select id="scadaModalPhaseSelect" class="w-full px-3 py-2 font-bold text-slate-800 bg-indigo-50 border-indigo-200"><option value="ABC">⚡ ครบ 3 เฟส (A-B-C • สายหลัก/ค่าเริ่มต้น)</option><option value="A">🔴 สายแยก 1 เฟส — เฉพาะเฟส A</option><option value="B">🟡 สายแยก 1 เฟส — เฉพาะเฟส B</option><option value="C">🔵 สายแยก 1 เฟส — เฉพาะเฟส C</option><option value="AB">🟠 สายแยก 2 เฟส — คู่เฟส A-B</option><option value="BC">🟢 สายแยก 2 เฟส — คู่เฟส B-C</option><option value="AC">🟣 สายแยก 2 เฟส — คู่เฟส A-C</option></select></div><div><label class="block font-bold text-slate-700 mb-1.5">🎨 สีประจำหมุด / สัญลักษณ์ (แยกจากสีสายไฟ)</label><div class="flex flex-wrap items-center gap-2" id="scadaModalColorSwatches"></div><input type="hidden" id="scadaModalColorInput" value="#10b981"></div><div><label class="block font-bold text-amber-800 mb-1">⚠️ คำเตือน Interlock / สภาพชำรุดหน้างาน</label><input type="text" id="scadaModalWarnInput" placeholder="เช่น OFF 87L ก่อนสับขนาน, ใบมีดชำรุดเฟส A" class="w-full px-3 py-2 text-amber-950 font-semibold bg-amber-50/60 border-amber-200"></div><div><label class="block font-bold text-red-700 mb-1">🔒 ป้ายล็อกห้ามสับไฟ (LOTO • เว้นว่างถ้าไม่ได้ล็อก)</label><input type="text" id="scadaModalLotoInput" placeholder="เช่น ทีมช่างกำลังซ่อมสายแรงสูง ห้ามสับเด็ดขาด" class="w-full px-3 py-2 text-red-800 font-bold bg-red-50/70 border-red-300"></div></div><div class="p-3 bg-slate-50 border-t flex items-center justify-between gap-2"><button type="button" onclick="resetScadaNodeToDefaultPin()" class="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold rounded-xl text-xs">รีเซ็ตเป็นหมุดปกติ</button><div class="flex gap-2"><button type="button" onclick="closeScadaNodeModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" onclick="saveScadaNodeModal()" class="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl text-xs shadow">💾 บันทึก</button></div></div></div></div>`],
            ['scadaColorPaletteModal', `<div id="scadaColorPaletteModal" class="fixed inset-0 bg-slate-950/75 hidden z-[1350] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-slate-900 text-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-700 flex flex-col max-h-[90dvh]"><div class="px-4 py-3 bg-gradient-to-r from-slate-800 to-teal-900 border-b border-slate-700 flex justify-between items-center"><h3 id="scadaColorPaletteModalTitle" class="font-bold text-sm">🎨 เลือกสีเส้นสายไฟ</h3><button type="button" onclick="closeScadaColorPaletteModal()" class="text-slate-300 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-4 text-xs overflow-y-auto flex-1"><div id="scadaV3ScopeSelectorBox" class="hidden p-3 bg-slate-800/95 rounded-xl border border-teal-500/40 space-y-1.5"><div class="text-[11px] font-extrabold text-teal-300">🔗 เลือกขอบเขตการเปลี่ยนสีสายไฟ (ไม่กระทบสีหมุด):</div><div class="grid grid-cols-3 gap-1.5"><button type="button" id="scadaV3ScopeBtn-connected" onclick="setScadaEdgeRecolorScopeV3('connected')">🔗 ทั้งระบบที่เชื่อมต่อ</button><button type="button" id="scadaV3ScopeBtn-all_thru" onclick="setScadaEdgeRecolorScopeV3('all_thru')">🌐 ทะลุจุดปลด N.O.</button><button type="button" id="scadaV3ScopeBtn-single" onclick="setScadaEdgeRecolorScopeV3('single')">📍 เฉพาะท่อนนี้</button></div></div><div class="p-3 bg-slate-800/90 rounded-xl border border-slate-700 space-y-2.5"><div class="flex items-center justify-between gap-2"><span class="font-bold text-slate-300">🌈 ผสมสีเองอิสระ:</span><div class="flex items-center gap-2"><input type="color" id="scadaCustomColorWheel" value="#10b981" oninput="onScadaWheelColorInput(this.value)" class="w-9 h-8 rounded cursor-pointer bg-transparent border-0 p-0"><input type="text" id="scadaCustomHexInput" value="#10B981" maxlength="7" oninput="onScadaHexTextInput(this.value)" class="w-24 px-2.5 py-1.5 rounded-lg bg-slate-950 text-amber-300 border border-slate-600 font-mono font-bold text-xs uppercase text-center"></div></div><div class="flex items-center gap-2.5 pt-1"><span class="text-[11px] text-slate-400 shrink-0">ตัวอย่างสี:</span><div class="flex-1 h-6 bg-slate-950 rounded-lg border border-slate-700 flex items-center px-3"><div id="scadaPalettePreviewLine" class="w-full rounded-full" style="height:3px;background:#10b981;"></div></div></div></div><div><div class="font-bold text-slate-300 mb-2 flex items-center justify-between"><span>⚡ สีมาตรฐานผังวงจร &amp; AutoCAD (28 เฉดสี)</span><span id="scadaSelectedColorNameLabel" class="text-[11px] text-teal-300 font-semibold"></span></div><div id="scadaPresetColorsGrid" class="grid grid-cols-7 gap-2"></div></div><div id="scadaRecentColorsSection" class="hidden"><div class="font-bold text-slate-400 mb-1.5 flex items-center justify-between text-[11px]"><span>🕒 สีที่ผสมเอง / ใช้ล่าสุด</span><button type="button" onclick="clearScadaRecentColors()" class="text-rose-400 hover:underline">ล้างถาดสีล่าสุด</button></div><div id="scadaRecentColorsGrid" class="flex flex-wrap gap-2"></div></div></div><div class="p-3 bg-slate-800 border-t border-slate-700 flex justify-end gap-2"><button type="button" onclick="closeScadaColorPaletteModal()" class="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" onclick="confirmScadaPaletteSelection()" class="px-5 py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold rounded-xl text-xs shadow">✅ ใช้สีนี้</button></div></div></div>`],
            ['scadaSimPlanModal', `<div id="scadaSimPlanModal" class="fixed inset-0 bg-slate-950/75 hidden z-[1380] flex items-center justify-center p-3 backdrop-blur-sm"><div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90dvh] border border-purple-300"><div class="px-4 py-3 bg-gradient-to-r from-purple-900 via-fuchsia-900 to-indigo-900 text-white flex justify-between items-center"><h3 class="font-bold text-sm">📋 แผนลำดับการสับ-ปลดสวิตช์ (Switching Order)</h3><button type="button" onclick="closeScadaSimPlanModal()" class="text-purple-200 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-3 text-xs overflow-y-auto flex-1 bg-slate-50"><div><label class="block font-bold text-slate-700 mb-1">🏷️ หัวข้อแผนปฏิบัติงาน / วงจร</label><input type="text" id="scadaSimPlanTitleInput" oninput="rebuildScadaSimPlanText()" placeholder="เช่น แผนสับเปลี่ยนภาระไฟ วงจร BNF06" class="w-full px-3 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl"></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-purple-50 border border-purple-200 rounded-xl text-[11px] font-semibold text-purple-950"><label class="flex items-center gap-2 cursor-pointer select-none"><input type="checkbox" id="scadaSimIncludeGpsChk" onchange="rebuildScadaSimPlanText()" class="w-4 h-4 accent-purple-600 rounded"><span>📍 แนบลิงก์ GPS รายจุดสวิตช์</span></label><label class="flex items-center gap-2 cursor-pointer select-none"><input type="checkbox" id="scadaSimIncludeImpactChk" checked onchange="rebuildScadaSimPlanText()" class="w-4 h-4 accent-purple-600 rounded"><span>⚡ แนบสรุปผลกระทบผังไฟหลังซ้อม</span></label></div><div><div class="flex items-center justify-between mb-1"><label class="font-bold text-slate-700">📝 ข้อความสำหรับส่ง LINE (พิมพ์แก้ไขเพิ่มเติมได้)</label><button type="button" onclick="rebuildScadaSimPlanText()" class="text-[11px] text-purple-700 hover:underline font-bold">🔄 รีเซ็ตข้อความ</button></div><textarea id="scadaSimPlanPreviewText" rows="10" class="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-xl text-slate-800 leading-relaxed focus:outline-none"></textarea></div></div><div class="p-3 bg-white border-t flex flex-wrap items-center justify-between gap-2"><button type="button" onclick="closeScadaSimPlanModal()" class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs">ปิดหน้าต่าง</button><div class="flex items-center gap-2"><button type="button" onclick="copyScadaSimPlanToClipboard()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow">📋 คัดลอกแผน</button><button type="button" onclick="shareScadaSimPlanToLine()" class="px-4 py-2 bg-[#00B900] hover:bg-[#009900] text-white font-extrabold rounded-xl text-xs shadow">💬 ส่งเข้า LINE</button></div></div></div></div>`]
        ];
        modalsHtml.forEach(([id, html]) => { if (!document.getElementById(id)) document.body.insertAdjacentHTML('beforeend', html); });
    }

    // ========================================================================
    // 3. ระบบสิทธิ์แก้ไขผัง, ขอบเขต 40 สาขา, O(1) T-Tap & ซิงค์ปลอดภัยเข้าโหนดรายสาขา
    // ========================================================================
    function isExternalSandboxActive() {
        return Boolean(Core?.simSandbox?.active && !simState.active);
    }

    function clearTempLongPressMarker() {
        if (tempLongPressMarker && leafletMap) {
            try { leafletMap.removeLayer(tempLongPressMarker); } catch (e) {}
            tempLongPressMarker = null;
        }
    }

    function restoreMapFloatingUiIfNoPopup() {
        const hasOpenPopup = Boolean(leafletMap && leafletMap._popup && leafletMap.hasLayer(leafletMap._popup));
        if (hasOpenPopup) return;
        const isModalOpen = Boolean(document.getElementById('equipPinModal') && !document.getElementById('equipPinModal').classList.contains('hidden'));
        const fBtns = document.getElementById('mapFloatingActionBtns');
        const hBdg = document.getElementById('mapLongPressHintBadge');
        if (fBtns) {
            if (!isModalOpen) fBtns.classList.remove('hidden');
            fBtns.style.opacity = '1';
            fBtns.style.pointerEvents = 'auto';
        }
        if (hBdg) hBdg.style.opacity = '1';
    }

    function guardRealScadaEdit() {
        if (simState.active || isExternalSandboxActive()) { clearTempLongPressMarker(); showToast(SIM_LOCK_MSG); return false; }
        if (isViewerRole()) { clearTempLongPressMarker(); showToast(VIEWER_LOCK_MSG); return false; }
        if (!canCurrentUserEditScada()) { clearTempLongPressMarker(); showToast(SCADA_LOCK_MSG); return false; }
        return true;
    }

    function normScadaGrpRaw(raw) {
        if (typeof window.normalizePeaGroupName === 'function') return window.normalizePeaGroupName(raw) || '';
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.');
        g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.');
        g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }
    function normScadaGrp(raw) { return normScadaGrpRaw(raw) || 'กฟส.บึง'; }

    function isCurrentUserAdmin() {
        if (typeof window.isCurrentUserAdmin === 'function') return Boolean(window.isCurrentUserAdmin());
        if (typeof Core?.isCurrentUserAdmin === 'function') return Boolean(Core.isCurrentUserAdmin());
        return (localStorage.getItem('elec_app_current_role') || '').trim() === 'admin';
    }
    function getCurrentUserGroup() {
        if (typeof window.getCurrentUserGroup === 'function') return window.getCurrentUserGroup();
        if (typeof Core?.getCurrentUserGroup === 'function') return Core.getCurrentUserGroup();
        return localStorage.getItem('elec_app_current_group') || '';
    }
    function getUserGroupName(username) {
        if (typeof window.getUserGroupName === 'function') return window.getUserGroupName(username);
        if (typeof Core?.getUserGroupName === 'function') return Core.getUserGroupName(username);
        return '';
    }

    function isAdminGlobalScope() {
        return isCurrentUserAdmin() && !normScadaGrpRaw(getCurrentUserGroup() || localStorage.getItem('elec_app_current_group'));
    }
    function getActiveEquipUserGroup() {
        return normScadaGrp(getCurrentUserGroup() || localStorage.getItem('elec_app_current_group') || 'กฟส.บึง');
    }
    function getActiveEquipScopeLabel() {
        return isAdminGlobalScope() ? 'ทุกสาขา (Admin ส่วนกลาง)' : getActiveEquipUserGroup();
    }
    function getPinOwnerGroup(pin) {
        if (pin?.ownerGroup && String(pin.ownerGroup).trim()) return normScadaGrp(pin.ownerGroup);
        if (pin?.ownerUser) { const g = getUserGroupName(pin.ownerUser); if (g) return normScadaGrp(g); }
        return 'กฟส.บึง';
    }

    function getBranchClearedAuditTs(branchName) {
        const grp = normScadaGrp(branchName || getActiveEquipUserGroup());
        const branchTs = Number(clearedAuditLogsByBranch[grp] || 0);
        const legacyTs = (!isAdminGlobalScope() && grp === getActiveEquipUserGroup()) ? Number(clearedAuditLogsTimestamp || 0) : 0;
        return Math.max(branchTs, legacyTs);
    }

    function getAllKnownScadaBranches() {
        const set = new Set(['กฟส.บึง']);
        if (typeof window.getValidSystemGroupsSet === 'function') {
            window.getValidSystemGroupsSet().forEach(g => { const ng = normScadaGrpRaw(g); if (ng) set.add(ng); });
        }
        if (typeof window.getParsedUserAccounts === 'function') {
            window.getParsedUserAccounts().forEach(a => { const ng = normScadaGrpRaw(getUserGroupName(a?.username)); if (ng) set.add(ng); });
        }
        labeledPlaces.forEach(p => { const ng = normScadaGrpRaw(p?.ownerGroup); if (ng) set.add(ng); });
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
    }

    function renderScadaAdminBranchBar() {
        const wrap = document.getElementById('scadaAdminBranchScopeWrap');
        if (!wrap) return;
        if (!isCurrentUserAdmin()) {
            wrap.classList.add('hidden');
            wrap.innerHTML = '';
            delete wrap.dataset.sig;
            return;
        }
        wrap.classList.remove('hidden');
        const groups = getAllKnownScadaBranches();
        const curSel = normScadaGrpRaw(localStorage.getItem('elec_app_current_group') || '');
        const sig = `${curSel}::${groups.join('|')}::${groups.map(g => Core?.getWorkerUrlForGroupFromCache?.(g) ? '1' : '0').join('')}`;
        if (wrap.dataset.sig === sig) return;
        wrap.dataset.sig = sig;
        const opts = `<option value="" ${!curSel ? 'selected' : ''}>👑 รวมทุกสาขาทั้งหมด</option>` +
            groups.map(g => {
                const ext = Boolean(Core?.getWorkerUrlForGroupFromCache?.(g));
                return `<option value="${escapeHtmlStr(g)}" ${curSel === g ? 'selected' : ''}>🏢 ${escapeHtmlStr(g)}${ext ? ' (โหนดแยก)' : ''}</option>`;
            }).join('');
        wrap.innerHTML = `<div class="bg-indigo-950 text-white px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs shadow-sm"><span class="text-[11px] font-extrabold text-amber-300 shrink-0">🏢 สาขาผังไฟ:</span><select id="scadaMapAdminBranchSelect" onchange="onScadaAdminBranchChange(this.value)" class="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white text-slate-900 font-bold text-xs focus:outline-none">${opts}</select></div>`;
    }

    function onScadaAdminBranchChange(selectedGrp) {
        if (!isCurrentUserAdmin()) return;
        const clean = normScadaGrpRaw(selectedGrp || '');
        if (simState.active) toggleScadaSimMode(false, true);
        if (scadaSettings.drawActive) toggleScadaDrawMode(false);
        if (moveState.active) toggleScadaWireMoveMode(false);
        if (pinMoveState.active) toggleScadaPinMoveMode(false);
        if (cutDdeState.active) toggleScadaCutDdeMode(false);
        currentlyOpenPopupPinId = null;
        currentlyOpenEdgePopup = null;
        leafletMap?.closePopup();

        // ซิงค์ค่าเวลาล้างประวัติให้ตรงกับสาขาที่เลือก (และตั้งเป็น 0 ในมุมมองรวมเพื่อไม่ให้ข้ามไปกวนสาขาอื่น)
        const scopedClearTs = clean ? Number(clearedAuditLogsByBranch[clean] || 0) : 0;
        clearedAuditLogsTimestamp = scopedClearTs;
        localStorage.setItem('elec_cleared_audit_logs_ts', String(scopedClearTs));

        if (typeof window.onTechAdminBranchChange === 'function') {
            window.onTechAdminBranchChange(clean);
        } else {
            localStorage.setItem('elec_app_current_group', clean);
            Core?.invalidateSheetCaches?.();
            if (typeof window.syncJobsFromCloud === 'function') window.syncJobsFromCloud(true);
        }
        renderScadaAdminBranchBar();
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
    }

    function requireScadaTargetBranchForAdmin(actionLabel = 'แก้ไขข้อมูลผัง') {
        if (!isAdminGlobalScope()) return true;
        const groups = getAllKnownScadaBranches();
        if (groups.length <= 1) return true;
        clearTempLongPressMarker();
        showCustomAlert(
            `⚠️ คุณกำลังอยู่ในมุมมอง "👑 รวมทุกสาขาทั้งหมด"\nกรุณาเลือกสาขา กฟส. จากช่อง "🏢 สาขาผังไฟ" ก่อน${actionLabel} เพื่อป้องกันข้อมูลปะปนหรือกระทบสาขาอื่น`,
            '🏢 กรุณาเลือกสาขาเป้าหมาย'
        );
        document.getElementById('scadaMapAdminBranchSelect')?.focus();
        return false;
    }

    function hasUnsavedStorageChanges() {
        const lRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
        const dRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
        const aRaw = localStorage.getItem(STORAGE_KEY_DELETED_AUDIT_LOGS) || '';
        const bcRaw = localStorage.getItem(CLEARED_AUDIT_BY_BRANCH_KEY) || '';
        const scope = getActiveEquipScopeLabel();
        return lRaw !== lastSyncedStorageRefs.labelsRaw ||
               dRaw !== lastSyncedStorageRefs.delRaw ||
               aRaw !== lastSyncedStorageRefs.auditRaw ||
               bcRaw !== lastSyncedStorageRefs.branchClearRaw ||
               clearedAuditLogsTimestamp !== lastSyncedStorageRefs.clearTs ||
               scope !== lastSyncedStorageRefs.scope;
    }

    function markStorageRefsSynced() {
        lastSyncedStorageRefs.labelsRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
        lastSyncedStorageRefs.delRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
        lastSyncedStorageRefs.auditRaw = localStorage.getItem(STORAGE_KEY_DELETED_AUDIT_LOGS) || '';
        lastSyncedStorageRefs.branchClearRaw = localStorage.getItem(CLEARED_AUDIT_BY_BRANCH_KEY) || '';
        lastSyncedStorageRefs.clearTs = clearedAuditLogsTimestamp;
        lastSyncedStorageRefs.scope = getActiveEquipScopeLabel();
    }

    function isPinDeletedRecordActive(pinId, pinUpdatedAt) {
        if (!pinId) return true;
        const localDelIso = deletedLabeledMap[pinId];
        const ramDelIso = Core?.ramIndex?.delPinsObj?.[pinId];
        const simDelIso = simState.active ? simState.cloudDeletedMap?.[pinId] : undefined;
        const localDelMs = parseScadaDateMs(localDelIso);
        const ramDelMs = parseScadaDateMs(ramDelIso);
        const simDelMs = parseScadaDateMs(simDelIso);
        const delMs = Math.max(localDelMs, ramDelMs, simDelMs);
        if (delMs <= 0 && !localDelIso && !ramDelIso && !simDelIso) return false;
        const pinMs = parseScadaDateMs(pinUpdatedAt);
        if (pinMs > 0 && delMs > 0 && pinMs > delMs) {
            delete deletedLabeledMap[pinId];
            delete deletedLabeledGroupMap[pinId];
            if (Core?.ramIndex?.delPinsObj) delete Core.ramIndex.delPinsObj[pinId];
            if (simState.cloudDeletedMap) delete simState.cloudDeletedMap[pinId];
            return false;
        }
        return Boolean(localDelIso || ramDelIso || simDelIso);
    }

    function canCurrentUserSeeEquipPin(pin) {
        if (!pin || !pin.id || isPinDeletedRecordActive(pin.id, pin.updatedAt)) return false;
        if (isAdminGlobalScope()) return true;
        return getActiveEquipUserGroup() === getPinOwnerGroup(pin);
    }

    function getFeederMatchedPinIdsSet(branchPins, topoOpt = null, rawFilterOpt = null) {
        const activeFilter = rawFilterOpt !== null ? rawFilterOpt : scadaSettings.feederFilter;
        if (!activeFilter || activeFilter === 'ALL') return null;
        const targetFd = normFd(activeFilter);
        if (!targetFd) return null;

        const pins = Array.isArray(branchPins) ? branchPins : labeledPlaces.filter(canCurrentUserSeeEquipPin);
        const topo = topoOpt || cachedTopology || computeUnifiedTopology(pins);
        const matched = new Set();
        const wiredPinIds = new Set();

        topo.edgesList.forEach(entry => {
            wiredPinIds.add(entry.fromId);
            wiredPinIds.add(entry.toId);
            const eState = topo.edgeStates.get(entry.edgeKey);
            if (normFd(entry.edge.fd) === targetFd || normFd(eState?.primarySource?.feeder) === targetFd) {
                matched.add(entry.fromId);
                matched.add(entry.toId);
            }
        });

        const escapedFd = targetFd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const codePrefixRe = targetFd.length >= 2 ? new RegExp(`^${escapedFd}(?![0-9])`, 'i') : null;

        pins.forEach(p => {
            if (!p?.id || matched.has(p.id)) return;
            const nodeFd = normFd(p.scadaNode?.fd);
            if (nodeFd === targetFd) { matched.add(p.id); return; }
            const nSt = topo.nodeStates.get(p.id);
            if (normFd(nSt?.primarySource?.feeder) === targetFd ||
                (Array.isArray(nSt?.conductingSources) && nSt.conductingSources.some(s => normFd(s.feeder) === targetFd))) {
                matched.add(p.id);
                return;
            }
            if (!nodeFd && !wiredPinIds.has(p.id) && codePrefixRe) {
                const cleanCode = String(p.name || '').replace(/^[^A-Za-z0-9ก-๙]+/, '').replace(/\s+/g, '');
                if (codePrefixRe.test(cleanCode)) matched.add(p.id);
            }
        });
        return matched;
    }

    let scadaTxWatchOnlyFilter = false;
    let cachedTxRecordsRawSig = '';
    let cachedTxRecordsByPeaMap = new Map();

    function ensureScadaTxRecordsIndexed() {
        let rawTx = '[]';
        try {
            rawTx = (window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function')
                ? (window.PeaCore.rawStorageGet('elec_tx_load_records_v1') || '[]')
                : (localStorage.getItem('elec_tx_load_records_v1') || '[]');
        } catch (e) {}
        if (rawTx === cachedTxRecordsRawSig) return cachedTxRecordsByPeaMap;
        cachedTxRecordsRawSig = rawTx;
        const map = new Map();
        try {
            const arr = JSON.parse(rawTx || '[]');
            if (Array.isArray(arr)) {
                arr.forEach((r) => {
                    if (!r || r.deleted) return;
                    const pea = String(r.peaNo || '').trim();
                    if (!pea) return;
                    if (!map.has(pea)) map.set(pea, []);
                    map.get(pea).push(r);
                });
            }
        } catch (e) {}
        cachedTxRecordsByPeaMap = map;
        return map;
    }

    function computeTxRecordMaxPctScada(rec) {
        if (!rec) return 0;
        const tot = rec.totals || {};
        const pctA = Number(tot.pctA || 0), pctB = Number(tot.pctB || 0), pctC = Number(tot.pctC || 0);
        const rawMax = Number(tot.maxPct);
        return (Number.isFinite(rawMax) && rawMax >= 0) ? rawMax : Math.max(pctA, pctB, pctC, 0);
    }

    function getScadaPinTxLoadInsight(pin, eqTypeOpt = '') {
        if (!pin) return null;
        const upperT = String(eqTypeOpt || pin?.scadaNode?.t || 'PIN').toUpperCase();
        if (['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DDE', 'GEN', 'TAP'].includes(upperT)) return null;
        const blob = `${pin.name || ''} ${pin.note || ''} ${pin?.scadaNode?.id || ''}`;
        const mPea = blob.match(/\b(\d{2}-\d{5,7})\b/);
        const mKva = blob.match(/\b(30|50|75|100|125|160|200|250|315|400|500|630|800|1000|1250|1600|2000)\s*(?:kva|k\b)/i);
        const isTxPin = upperT === 'TR' || Boolean(mPea) || /หม้อแปลง|\bTR\b/i.test(blob);
        if (!isTxPin) return null;

        const peaCode = mPea ? mPea[1] : '';
        const pinGrp = getPinOwnerGroup(pin) || 'กฟส.บึง';
        let matchedRec = null;
        let prevRec = null;

        if (peaCode) {
            const txMap = ensureScadaTxRecordsIndexed();
            const list = txMap.get(peaCode);
            if (list && list.length > 0) {
                const sorted = list.slice().sort((a, b) => {
                    const aSame = (String(a.ownerGroup || '').trim() === pinGrp) ? 1 : 0;
                    const bSame = (String(b.ownerGroup || '').trim() === pinGrp) ? 1 : 0;
                    if (bSame !== aSame) return bSame - aSame;
                    const bMs = Math.max(parseScadaTxDateMs(b.measureDate), parseScadaTxDateMs(b.updatedAt));
                    const aMs = Math.max(parseScadaTxDateMs(a.measureDate), parseScadaTxDateMs(a.updatedAt));
                    return bMs - aMs;
                });
                matchedRec = sorted[0] || null;
                prevRec = sorted.length > 1 ? sorted[1] : null;
            }
        }

        const kvaVal = matchedRec?.kva ? String(matchedRec.kva) : (mKva ? mKva[1] : '');
        if (!matchedRec) {
            return { isTxPin: true, peaCode, kvaVal, pinGrp, matchedRec: null, prevRec: null, maxPct: 0, maxPctDisp: 0, deltaPct: null, isOverdue1Yr: false, daysSinceMeasure: 0, level: 'unmeasured' };
        }

        const maxPct = computeTxRecordMaxPctScada(matchedRec);
        const maxPctDisp = Number(maxPct.toFixed(1));
        const prevMaxPct = prevRec ? computeTxRecordMaxPctScada(prevRec) : null;
        const deltaPct = (prevMaxPct !== null && Number.isFinite(prevMaxPct)) ? Number((maxPct - prevMaxPct).toFixed(1)) : null;

        const measMs = parseScadaTxDateMs(matchedRec.measureDate) || parseScadaTxDateMs(matchedRec.updatedAt) || 0;
        const ageMs = measMs > 0 ? Math.max(0, Date.now() - measMs) : 0;
        const daysSinceMeasure = measMs > 0 ? Math.floor(ageMs / 86400000) : 0;
        const isOverdue1Yr = daysSinceMeasure > 365;

        let level = 'ok';
        if (maxPct >= 100) level = 'crit';
        else if (maxPct > 80) level = 'warn';
        else if (isOverdue1Yr) level = 'overdue';

        return {
            isTxPin: true,
            peaCode,
            kvaVal,
            pinGrp,
            matchedRec,
            prevRec,
            maxPct,
            maxPctDisp,
            deltaPct,
            isOverdue1Yr,
            daysSinceMeasure,
            level
        };
    }

    function filterBranchPinsByActiveFeeder(branchPins, topoOpt = null) {
        let pins = Array.isArray(branchPins) ? branchPins : labeledPlaces.filter(canCurrentUserSeeEquipPin);
        if (scadaSettings.feederFilter && scadaSettings.feederFilter !== 'ALL') {
            const matchedSet = getFeederMatchedPinIdsSet(pins, topoOpt, scadaSettings.feederFilter);
            if (matchedSet) pins = pins.filter(p => matchedSet.has(p.id));
        }
        if (scadaTxWatchOnlyFilter) {
            pins = pins.filter((p) => {
                if (isBreakerType(p?.scadaNode?.t)) return true;
                const ins = getScadaPinTxLoadInsight(p);
                return Boolean(ins && (ins.level === 'crit' || ins.level === 'warn' || ins.isOverdue1Yr));
            });
        }
        return pins;
    }

    function getPinSavedColorHex(pin) {
        return normHex(pin?.scadaNode?.col) || PIN_KEY_TO_HEX[pin?.pinColor] || '#10b981';
    }
    function getEffectivePinColorKey(pin) {
        if (!pin) return 'green';
        const dueIso = normalizeDueDateIso(pin.dueDate);
        if (dueIso && pin.dueColor && PIN_COLOR_THEMES[pin.dueColor] && getTodayLocalIso() >= dueIso) return pin.dueColor;
        return (pin.pinColor && PIN_COLOR_THEMES[pin.pinColor]) ? pin.pinColor : 'green';
    }
    function getPinEffectiveDisplayHex(pin) {
        const dueIso = normalizeDueDateIso(pin?.dueDate);
        if (dueIso && pin?.dueColor && PIN_COLOR_THEMES[pin.dueColor] && getTodayLocalIso() >= dueIso) {
            return PIN_KEY_TO_HEX[pin.dueColor] || '#ef4444';
        }
        return getPinSavedColorHex(pin);
    }

    function buildDueScheduleBadgeHtml(pin) {
        const dueIso = normalizeDueDateIso(pin?.dueDate);
        if (!dueIso) return '';
        const thaiDate = escapeHtmlStr(formatThaiDateShort(dueIso));
        const tTheme = getPinColorTheme(pin.dueColor || 'red');
        return getTodayLocalIso() >= dueIso
            ? `<span class="bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-extrabold px-1.5 py-0.5 rounded animate-pulse">⏰ ครบกำหนด: ${thaiDate} (${tTheme.dot}${tTheme.name})</span>`
            : `<span class="bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold px-1.5 py-0.5 rounded">📅 รอเปลี่ยนเป็น${tTheme.dot}: ${thaiDate}</span>`;
    }

    function getTTapTargetIdsSet(allPins) {
        if (!Array.isArray(allPins) || allPins.length === 0) return null;
        if (ttapDestIdsWeakCache.has(allPins)) return ttapDestIdsWeakCache.get(allPins);
        const destSet = new Set();
        for (let i = 0; i < allPins.length; i++) {
            const lns = allPins[i]?.scadaLines;
            if (!Array.isArray(lns)) continue;
            for (let j = 0; j < lns.length; j++) {
                const l = lns[j];
                if (l && l._ttapId && l.to) destSet.add(l.to);
            }
        }
        ttapDestIdsWeakCache.set(allPins, destSet);
        return destSet;
    }

    function isPinTTap(pin, allPins) {
        if (!pin) return false;
        const explicitType = pin.scadaNode?.t;
        if (explicitType && explicitType !== 'TAP' && explicitType !== 'PIN') return false;
        if (explicitType === 'TAP' || pin.isTTap === true) return true;
        if (/^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${pin.name || ''} ${pin.note || ''}`)) return true;
        if (Array.isArray(pin.scadaLines) && pin.scadaLines.some(l => l && (l._ttapTrunk || l._ttapFromId))) return true;
        const destSet = getTTapTargetIdsSet(allPins);
        return Boolean(destSet && destSet.has(pin.id));
    }

    function countRealBranchEquipPins(pinsOpt = null) {
        const list = Array.isArray(pinsOpt) ? pinsOpt : labeledPlaces.filter(canCurrentUserSeeEquipPin);
        let cnt = 0;
        for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (p && !isPinTTap(p, list)) cnt++;
        }
        return cnt;
    }

    let autoPurgeCloudTimerId = null;
    function collectAndTombstoneCorruptedPins(rawArr, fallbackGrp = '') {
        const touchedGroups = new Set();
        let purgedCount = 0;
        if (!Array.isArray(rawArr) || rawArr.length === 0) return { purgedCount: 0, touchedGroups };
        for (let i = 0; i < rawArr.length; i++) {
            const rawPin = rawArr[i];
            if (!rawPin || typeof rawPin !== 'object') continue;
            if (!isCorruptedEquipPinRecord(rawPin)) continue;
            purgedCount++;
            if (rawPin.id) {
                const cleanPid = sanitizeEquipPinId(rawPin.id);
                const delIso = nextPinUpdatedIso(rawPin, 1000);
                const pinGrp = normScadaGrp(rawPin.ownerGroup || fallbackGrp || getActiveEquipUserGroup());
                deletedLabeledMap[cleanPid] = delIso;
                deletedLabeledGroupMap[cleanPid] = pinGrp;
                if (rawPin.id !== cleanPid) {
                    deletedLabeledMap[rawPin.id] = delIso;
                    deletedLabeledGroupMap[rawPin.id] = pinGrp;
                }
                if (Core?.ramIndex?.delPinsObj) {
                    Core.ramIndex.delPinsObj[cleanPid] = delIso;
                    if (rawPin.id !== cleanPid) Core.ramIndex.delPinsObj[rawPin.id] = delIso;
                }
                touchedGroups.add(pinGrp);
            }
        }
        return { purgedCount, touchedGroups };
    }

    function scheduleCorruptedPinsCloudClean(touchedGroups) {
        if (!touchedGroups || touchedGroups.size === 0) return;
        if (simState.active || isExternalSandboxActive() || !canCurrentUserEditScada()) return;
        const groupsArr = Array.from(touchedGroups);
        if (autoPurgeCloudTimerId) clearTimeout(autoPurgeCloudTimerId);
        autoPurgeCloudTimerId = setTimeout(() => {
            autoPurgeCloudTimerId = null;
            if (!simState.active && !isExternalSandboxActive() && canCurrentUserEditScada()) {
                syncEquipChangesToCloud(groupsArr).catch(() => {});
            }
        }, 1200);
    }

    function pruneDeletedLabeledMap(rawMap) {
        if (!rawMap || typeof rawMap !== 'object') return {};
        const now = Date.now();
        const entries = Object.entries(rawMap).filter(([id, iso]) => {
            if (!id) return false;
            const t = parseScadaDateMs(iso);
            return t <= 0 || (now - t <= MAX_DELETED_EQUIP_AGE_MS);
        });
        entries.sort((a, b) => parseScadaDateMs(b[1]) - parseScadaDateMs(a[1]));
        const pruned = Object.fromEntries(entries.slice(0, 2000));
        if (deletedLabeledGroupMap && typeof deletedLabeledGroupMap === 'object') {
            Object.keys(deletedLabeledGroupMap).forEach(pid => {
                if (!pruned[pid]) delete deletedLabeledGroupMap[pid];
            });
        }
        return pruned;
    }

    function buildScopedDeletedMapForBranch(branchGrp, remoteDelMapOpt = null) {
        const grp = normScadaGrp(branchGrp);
        const remoteDel = (remoteDelMapOpt && typeof remoteDelMapOpt === 'object') ? remoteDelMapOpt : {};
        const auditGrpByPin = new Map();
        (deletedEquipAuditLogs || []).forEach(l => {
            if (l?.pinId && l?.ownerGroup) {
                const ng = normScadaGrp(l.ownerGroup);
                auditGrpByPin.set(l.pinId, ng);
                auditGrpByPin.set(sanitizeEquipPinId(l.pinId), ng);
            }
        });
        const scoped = {};
        const unknownEntries = [];
        Object.entries(deletedLabeledMap || {}).forEach(([pid, delIso]) => {
            if (!pid || !delIso) return;
            if (remoteDel[pid]) {
                scoped[pid] = delIso;
                return;
            }
            const knownGrp = normScadaGrpRaw(deletedLabeledGroupMap?.[pid]) || auditGrpByPin.get(pid) || '';
            if (knownGrp) {
                if (knownGrp === grp) scoped[pid] = delIso;
            } else {
                unknownEntries.push([pid, delIso]);
            }
        });
        if (unknownEntries.length > 0) {
            unknownEntries.sort((a, b) => parseScadaDateMs(b[1]) - parseScadaDateMs(a[1]));
            unknownEntries.slice(0, 200).forEach(([pid, delIso]) => { scoped[pid] = delIso; });
        }
        return scoped;
    }

    // คัดกรองประวัติผู้ลบหมุดโดยเทียบเวลาล้างแยกตามสาขาเจ้าของหมุด ไม่กวาดข้ามสาขาอื่น
    function deduplicateAuditLogs(logsArr, livePinsOpt = null) {
        if (!Array.isArray(logsArr)) return [];
        const refPins = Array.isArray(livePinsOpt) ? livePinsOpt : labeledPlaces;
        const liveMap = new Map();
        if (Array.isArray(refPins)) {
            refPins.forEach(p => { if (p?.id) liveMap.set(p.id, parseScadaDateMs(p.updatedAt)); });
        }
        const map = new Map();
        logsArr.forEach(it => {
            if (!it?.logId || restoredAuditLogIds.has(it.logId)) return;
            const dMs = parseScadaDateMs(it.deletedAt);
            const logGrp = normScadaGrp(it.ownerGroup || getActiveEquipUserGroup());
            const effClearedTs = getBranchClearedAuditTs(logGrp);
            if (effClearedTs > 0 && dMs > 0 && dMs <= effClearedTs) return;
            const cleanPid = sanitizeEquipPinId(it.pinId);
            const liveMs = Math.max(liveMap.get(cleanPid) || 0, liveMap.get(it.pinId) || 0);
            if (liveMs > 0 && dMs > 0 && liveMs > dMs) return;
            map.set(it.logId, { ...it, ownerGroup: logGrp });
        });
        return Array.from(map.values()).sort((a, b) => parseScadaDateMs(b.deletedAt) - parseScadaDateMs(a.deletedAt)).slice(0, 50);
    }

    function deduplicateEquipPins(rawList) {
        if (!Array.isArray(rawList)) return [];
        const byId = new Map();
        rawList.forEach(rawPin => {
            const pin = compactEquipPinForStorage(rawPin);
            if (!pin || isPinDeletedRecordActive(pin.id, pin.updatedAt)) return;
            const ex = byId.get(pin.id);
            if (!ex || parseScadaDateMs(pin.updatedAt) >= parseScadaDateMs(ex.updatedAt)) {
                byId.set(pin.id, pin);
            }
        });
        byId.forEach(pin => {
            if (!Array.isArray(pin.scadaLines)) return;
            const validLines = pin.scadaLines.filter(l => {
                if (!l || !l.to || l.to === pin.id) return false;
                const dst = byId.get(l.to);
                return Boolean(dst && !isPinDeletedRecordActive(l.to, dst.updatedAt));
            });
            if (validLines.length > 0) pin.scadaLines = validLines;
            else delete pin.scadaLines;
        });
        const dedupArr = Array.from(byId.values());
        const receivingFdMap = computePinReceivingFeederMapScada(dedupArr);
        dedupArr.forEach(pin => {
            if (isPinTTap(pin, dedupArr)) {
                pin.isTTap = true;
                if (!pin.scadaNode || typeof pin.scadaNode !== 'object') {
                    pin.scadaNode = { t: 'TAP', st: 'C', col: PIN_KEY_TO_HEX[pin.pinColor] || '#10b981' };
                }
                const liveFd = receivingFdMap.get(pin.id) || extractCleanFeederForTapScada(pin);
                if (liveFd) {
                    pin.scadaNode.fd = liveFd;
                    if (/^(?:•\s*)?t-tap(?:\s*\([^)]*\))?$/i.test(String(pin.name || '').trim())) {
                        pin.name = `T-Tap (${liveFd})`;
                    }
                }
                pin.scadaNode.id = buildDefaultTTapNodeIdScada(pin, dedupArr, receivingFdMap);
            }
        });
        return dedupArr;
    }

    const lastLoadedStorageCache = {
        valid: false,
        labelsRaw: '',
        delRaw: '',
        delGrpRaw: '',
        auditRaw: '',
        brClearRaw: '',
        clearTs: -1,
        restoredCount: -1,
        ramDelSig: '',
        pinsRef: null
    };

    function getRamDeletedPinsCacheSig() {
        const obj = Core?.ramIndex?.delPinsObj;
        if (!obj || typeof obj !== 'object') return '';
        const ks = Object.keys(obj);
        const len = ks.length;
        if (!len) return '';
        return `${len}:${ks[0]}:${obj[ks[0]]}:${ks[len - 1]}:${obj[ks[len - 1]]}`;
    }

    function invalidateLoadedStorageCache() {
        lastLoadedStorageCache.valid = false;
        lastLoadedStorageCache.pinsRef = null;
        scadaDataRevision++;
    }

    function syncLoadedStorageCacheNow() {
        if (simState.active || isExternalSandboxActive()) {
            invalidateLoadedStorageCache();
            return;
        }
        lastLoadedStorageCache.valid = true;
        lastLoadedStorageCache.labelsRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
        lastLoadedStorageCache.delRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
        lastLoadedStorageCache.delGrpRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABEL_GROUPS) || '';
        lastLoadedStorageCache.auditRaw = localStorage.getItem(STORAGE_KEY_DELETED_AUDIT_LOGS) || '';
        lastLoadedStorageCache.brClearRaw = localStorage.getItem(CLEARED_AUDIT_BY_BRANCH_KEY) || '';
        lastLoadedStorageCache.clearTs = clearedAuditLogsTimestamp;
        lastLoadedStorageCache.restoredCount = restoredAuditLogIds.size;
        lastLoadedStorageCache.ramDelSig = getRamDeletedPinsCacheSig();
        lastLoadedStorageCache.pinsRef = labeledPlaces;
    }

    function loadStoredLabeledPlaces(forceReload = false) {
        if (simState.active) {
            invalidateLoadedStorageCache();
            labeledPlaces = Array.isArray(simState.workingPins) ? simState.workingPins : [];
            return;
        }
        if (isExternalSandboxActive()) {
            invalidateLoadedStorageCache();
            const extPins = safeJsonParse(Core.simSandbox.workingJson || localStorage.getItem(STORAGE_KEY_LABELS), []);
            labeledPlaces = Array.isArray(extPins) ? extPins : [];
            return;
        }
        const labelsRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
        const delRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
        const delGrpRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABEL_GROUPS) || '';
        const auditRaw = localStorage.getItem(STORAGE_KEY_DELETED_AUDIT_LOGS) || '';
        const brClearRaw = localStorage.getItem(CLEARED_AUDIT_BY_BRANCH_KEY) || '';
        const ramDelSig = getRamDeletedPinsCacheSig();

        if (
            !forceReload &&
            lastLoadedStorageCache.valid &&
            lastLoadedStorageCache.pinsRef === labeledPlaces &&
            lastLoadedStorageCache.labelsRaw === labelsRaw &&
            lastLoadedStorageCache.delRaw === delRaw &&
            lastLoadedStorageCache.delGrpRaw === delGrpRaw &&
            lastLoadedStorageCache.auditRaw === auditRaw &&
            lastLoadedStorageCache.brClearRaw === brClearRaw &&
            lastLoadedStorageCache.clearTs === clearedAuditLogsTimestamp &&
            lastLoadedStorageCache.restoredCount === restoredAuditLogIds.size &&
            lastLoadedStorageCache.ramDelSig === ramDelSig
        ) {
            return;
        }

        const rawBrClear = safeJsonParse(brClearRaw, {});
        if (rawBrClear && typeof rawBrClear === 'object' && !Array.isArray(rawBrClear)) clearedAuditLogsByBranch = rawBrClear;
        const rawDelGrp = safeJsonParse(delGrpRaw, {});
        if (rawDelGrp && typeof rawDelGrp === 'object' && !Array.isArray(rawDelGrp)) deletedLabeledGroupMap = rawDelGrp;
        deletedLabeledMap = pruneDeletedLabeledMap(safeJsonParse(delRaw, {}));
        const parsedLabels = safeJsonParse(labelsRaw, []);
        const purgeRes = collectAndTombstoneCorruptedPins(parsedLabels);
        labeledPlaces = deduplicateEquipPins(parsedLabels);
        if (purgeRes.purgedCount > 0) {
            deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
            safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(labeledPlaces));
            scheduleCorruptedPinsCloudClean(purgeRes.touchedGroups);
        }
        deletedEquipAuditLogs = deduplicateAuditLogs(safeJsonParse(auditRaw, []), labeledPlaces);
        scadaDataRevision++;
        syncLoadedStorageCacheNow();
    }

    function syncSimWorkingPinsToSandbox() {
        if (!simState.active) return;
        const jsonStr = JSON.stringify(simState.workingPins);
        if (Core?.simSandbox?.active) Core.simSandbox.workingJson = jsonStr;
        if (typeof Core?.refreshRamPinsIndex === 'function') Core.refreshRamPinsIndex(simState.workingPins);
        try { localStorage.setItem(STORAGE_KEY_LABELS, jsonStr); } catch (e) {}
    }

    function markEquipCloudPushPending() {
        if (simState.active || isExternalSandboxActive() || isViewerRole()) return;
        safeLocalStorageSet('elec_scada_pins_dirty', 'true');
        safeLocalStorageSet('elec_tech_has_pending_push', 'true');
        Core?.unlockCloudWrite?.(25000);
    }

    // ดึงผังล่าสุดของ Worker Node มาผสานก่อนส่ง patchDelta เสมอ และเข้าคิวเรียงลำดับ (Serialized Queue) ป้องกัน Read-Modify-Write แซงกัน
    async function executeSingleEquipCloudSyncPass(touchedGroupsOpt = null) {
        if (simState.active || isExternalSandboxActive() || isViewerRole()) return false;
        markEquipCloudPushPending();

        if (!isAdminGlobalScope() && typeof window.pushAllJobsToCloud === 'function') {
            return await window.pushAllJobsToCloud(true);
        }

        const targetGroups = new Set();
        if (touchedGroupsOpt) {
            (Array.isArray(touchedGroupsOpt) ? touchedGroupsOpt : Array.from(touchedGroupsOpt)).forEach(g => {
                const ng = normScadaGrpRaw(g);
                if (ng) targetGroups.add(ng);
            });
        }
        if (targetGroups.size === 0 && !isAdminGlobalScope()) {
            targetGroups.add(getActiveEquipUserGroup());
        }
        if (targetGroups.size === 0 || !navigator.onLine) {
            if (typeof window.pushAllJobsToCloud === 'function') return await window.pushAllJobsToCloud(true);
            return false;
        }

        let allOk = true;
        let localStoreHydrated = false;

        for (const grp of targetGroups) {
            try {
                Core?.unlockCloudWrite?.(25000);
                const apiUrl = typeof window.getApiUrlForGroup === 'function'
                    ? window.getApiUrlForGroup(grp)
                    : (typeof window.getActiveCloudApiUrl === 'function' ? window.getActiveCloudApiUrl(false) : '');
                if (!apiUrl) { allOk = false; continue; }

                // อ่านข้อมูลหมุดที่มีอยู่จริงบนโหนดของสาขานั้นก่อนผสาน เพื่อไม่ให้หมุดที่ยังไม่ได้โหลดลงเครื่องแอดมินสูญหาย
                Core?.forceCloudRead?.();
                const sep = apiUrl.includes('?') ? '&' : '?';
                const preRes = await fetch(`${apiUrl}${sep}group=${encodeURIComponent(grp)}&t=${Date.now()}`, { cache: 'no-store' });
                const preData = await preRes.json().catch(() => null);
                if (preData?.status !== 'ok' || !Array.isArray(preData.jobs)) {
                    allOk = false;
                    continue;
                }

                const remoteLoc = preData.jobs.find(j => j && j.jobType === 'tech_loc') || {};
                const localBranchPins = labeledPlaces.filter(p => p && getPinOwnerGroup(p) === grp);
                const localPinMsMap = new Map(localBranchPins.map(p => [p.id, parseScadaDateMs(p.updatedAt)]));

                if (remoteLoc.deletedElectricEquipmentMap && typeof remoteLoc.deletedElectricEquipmentMap === 'object') {
                    Object.entries(remoteLoc.deletedElectricEquipmentMap).forEach(([pid, rDelIso]) => {
                        if (!pid || !rDelIso) return;
                        deletedLabeledGroupMap[pid] = grp;
                        const rDelMs = parseScadaDateMs(rDelIso);
                        const liveMs = localPinMsMap.get(pid) || 0;
                        if (liveMs > 0 && rDelMs > 0 && liveMs > rDelMs) return;
                        if (!deletedLabeledMap[pid] || rDelMs > parseScadaDateMs(deletedLabeledMap[pid])) {
                            deletedLabeledMap[pid] = rDelIso;
                            localStoreHydrated = true;
                        }
                    });
                    deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
                }

                const remoteBranchPins = (Array.isArray(remoteLoc.electricEquipmentPins) ? remoteLoc.electricEquipmentPins : [])
                    .filter(p => p && getPinOwnerGroup(p) === grp);
                const canonLocalBranchPins = deduplicateEquipPins(localBranchPins);
                const mergedBranchPins = deduplicateEquipPins([...remoteBranchPins, ...localBranchPins]);

                if (JSON.stringify(mergedBranchPins) !== JSON.stringify(canonLocalBranchPins)) {
                    const otherBranchesPins = labeledPlaces.filter(p => p && getPinOwnerGroup(p) !== grp);
                    labeledPlaces = deduplicateEquipPins([...otherBranchesPins, ...mergedBranchPins]);
                    localStoreHydrated = true;
                }

                const remoteClearTs = Number(remoteLoc.clearedAuditLogsTimestamp || 0);
                const branchClearTs = Math.max(getBranchClearedAuditTs(grp), remoteClearTs);
                if (branchClearTs > Number(clearedAuditLogsByBranch[grp] || 0)) {
                    clearedAuditLogsByBranch[grp] = branchClearTs;
                    safeLocalStorageSet(CLEARED_AUDIT_BY_BRANCH_KEY, JSON.stringify(clearedAuditLogsByBranch));
                    localStoreHydrated = true;
                }

                const remoteLogs = (Array.isArray(remoteLoc.deletedEquipAuditLogs) ? remoteLoc.deletedEquipAuditLogs : [])
                    .filter(l => l && normScadaGrp(l.ownerGroup || grp) === grp);
                const localLogs = deletedEquipAuditLogs.filter(l => l && normScadaGrp(l.ownerGroup) === grp);
                const mergedBranchLogs = deduplicateAuditLogs([...localLogs, ...remoteLogs], mergedBranchPins);
                const scopedDeletedMap = buildScopedDeletedMapForBranch(grp, remoteLoc.deletedElectricEquipmentMap);

                const res = await fetch(apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({
                        action: 'patchDelta',
                        group: grp,
                        forceSheetWrite: true,
                        upsertedJobs: [],
                        removedJobKeys: [],
                        techLocDelta: {
                            id: 'TECH_LOC_REGISTRY',
                            jobType: 'tech_loc',
                            dateTimeSaved: 'TECH_LOC_REGISTRY',
                            electricEquipmentPins: mergedBranchPins,
                            deletedElectricEquipmentMap: scopedDeletedMap,
                            deletedEquipAuditLogs: mergedBranchLogs,
                            clearedAuditLogsTimestamp: branchClearTs,
                            _keepPins: false,
                            _keepDelPins: false,
                            _keepAuditLogs: false,
                            _keepBackups: true,
                            updatedAt: new Date().toISOString()
                        }
                    })
                });
                const d = await res.json().catch(() => null);
                if (d?.status !== 'ok' || d?.patched === false || d?.skippedBusyRam) allOk = false;
            } catch (e) {
                allOk = false;
            }
        }

        if (localStoreHydrated && !simState.active && !isExternalSandboxActive()) {
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
            safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(labeledPlaces));
            deletedEquipAuditLogs = deduplicateAuditLogs(deletedEquipAuditLogs, labeledPlaces);
            safeLocalStorageSet(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
            markStorageRefsSynced();
            if (!activeDragCleanupFn) {
                renderLabeledPlacesList(true);
                scheduleUnifiedScadaRefresh();
            } else {
                pendingRefreshAfterDrag = true;
            }
        }

        if (allOk) {
            localStorage.removeItem('elec_scada_pins_dirty');
            localStorage.removeItem('elec_tech_has_pending_push');
            Core?.invalidateSheetCaches?.();
        }
        return allOk;
    }

    async function syncEquipChangesToCloud(touchedGroupsOpt = null) {
        if (simState.active || isExternalSandboxActive() || isViewerRole()) return false;
        queuedSyncHasRequest = true;
        if (touchedGroupsOpt) {
            let addedAny = false;
            (Array.isArray(touchedGroupsOpt) ? touchedGroupsOpt : Array.from(touchedGroupsOpt)).forEach(g => {
                const ng = normScadaGrpRaw(g);
                if (ng) { queuedSyncGroups.add(ng); addedAny = true; }
            });
            if (!addedAny) queuedSyncNeedsDefault = true;
        } else {
            queuedSyncNeedsDefault = true;
        }

        if (equipCloudSyncDrainPromise) return await equipCloudSyncDrainPromise;

        equipCloudSyncDrainPromise = (async () => {
            let lastOk = true;
            try {
                while (queuedSyncHasRequest) {
                    const batchGroups = new Set(queuedSyncGroups);
                    const needDefault = queuedSyncNeedsDefault;
                    queuedSyncGroups.clear();
                    queuedSyncHasRequest = false;
                    queuedSyncNeedsDefault = false;
                    const arg = (batchGroups.size > 0) ? batchGroups : (needDefault ? null : batchGroups);
                    lastOk = await executeSingleEquipCloudSyncPass(arg);
                }
                return lastOk;
            } finally {
                equipCloudSyncDrainPromise = null;
            }
        })();

        return await equipCloudSyncDrainPromise;
    }

    async function saveLabeledPlaces(syncCloud = true, touchedGroupsOpt = null) {
        labeledPlaces = deduplicateEquipPins(labeledPlaces);
        deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
        deletedEquipAuditLogs = deduplicateAuditLogs(deletedEquipAuditLogs, labeledPlaces);
        if (!simState.active && !isExternalSandboxActive()) {
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
            safeLocalStorageSet(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
        }
        safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(labeledPlaces));
        syncLoadedStorageCacheNow();
        markStorageRefsSynced();
        updateAdminAuditCountBadge();
        if (syncCloud && !simState.active && !isExternalSandboxActive()) {
            await syncEquipChangesToCloud(touchedGroupsOpt);
        }
    }

    async function commitPinsUpdate(mutatorFn, toastMsg = null) {
        if (!guardRealScadaEdit()) return false;
        loadStoredLabeledPlaces();
        const prevSnap = new Map();
        labeledPlaces.forEach(p => { if (p?.id) prevSnap.set(p.id, { grp: getPinOwnerGroup(p), upd: p.updatedAt || '' }); });

        const didChange = mutatorFn(labeledPlaces);
        if (!didChange) {
            invalidateLoadedStorageCache();
            return false;
        }

        labeledPlaces = deduplicateEquipPins(labeledPlaces);
        const autoFuseRes = window.PeaGridOpsCore?.syncAutoMainlineFusesForPins?.(labeledPlaces);
        if (autoFuseRes?.updatedPinIds?.length) {
            const shiftedIds = new Set(autoFuseRes.updatedPinIds);
            labeledPlaces.forEach(p => {
                if (p?.id && shiftedIds.has(String(p.id))) {
                    p.updatedAt = nextPinUpdatedIso(p, 100);
                }
            });
        }
        deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
        scadaDataRevision++;

        const touchedGroups = new Set();
        const afterIds = new Set();
        labeledPlaces.forEach(p => {
            if (!p?.id) return;
            afterIds.add(p.id);
            const prev = prevSnap.get(p.id);
            const curGrp = getPinOwnerGroup(p);
            if (!prev || prev.upd !== (p.updatedAt || '') || prev.grp !== curGrp) {
                touchedGroups.add(curGrp);
                if (prev?.grp) touchedGroups.add(prev.grp);
            }
        });
        prevSnap.forEach((meta, pid) => {
            if (!afterIds.has(pid) && meta.grp) touchedGroups.add(meta.grp);
        });

        safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
        safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
        safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(labeledPlaces));
        syncLoadedStorageCacheNow();
        markStorageRefsSynced();
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        if (toastMsg) showToast(toastMsg);
        await syncEquipChangesToCloud(touchedGroups);
        return true;
    }

    function recordPinDeletionAuditLog(pinObj, actionNote = 'ลบรายจุด') {
        if (!pinObj || simState.active || isExternalSandboxActive()) return null;
        const curUser = (localStorage.getItem('elec_app_current_user') || 'ไม่ระบุชื่อ').trim();
        const isTap = isPinTTap(pinObj, labeledPlaces), cleanPid = sanitizeEquipPinId(pinObj.id);
        const incomingLines = [];
        const neighborIdsSet = new Set();
        if (!isTap && Array.isArray(labeledPlaces)) {
            labeledPlaces.forEach(srcP => {
                if (!srcP || srcP.id === pinObj.id || !Array.isArray(srcP.scadaLines)) return;
                srcP.scadaLines.forEach(l => {
                    if (l && l.to === pinObj.id && incomingLines.length < 12) {
                        const cleanFromId = sanitizeEquipPinId(srcP.id);
                        neighborIdsSet.add(cleanFromId);
                        incomingLines.push({ fromId: cleanFromId, edge: JSON.parse(JSON.stringify(l)) });
                    }
                });
            });
            (Array.isArray(pinObj.scadaLines) ? pinObj.scadaLines : []).forEach(l => {
                if (l && l.to && l.to !== pinObj.id) neighborIdsSet.add(sanitizeEquipPinId(l.to));
            });
        }
        let hadPreExistingBypass = false;
        if (neighborIdsSet.size === 2 && Array.isArray(labeledPlaces)) {
            const [nA, nB] = Array.from(neighborIdsSet);
            const pA = labeledPlaces.find(x => x && sanitizeEquipPinId(x.id) === nA);
            const pB = labeledPlaces.find(x => x && sanitizeEquipPinId(x.id) === nB);
            hadPreExistingBypass = Boolean(
                (pA?.scadaLines || []).some(l => l && sanitizeEquipPinId(l.to) === nB) ||
                (pB?.scadaLines || []).some(l => l && sanitizeEquipPinId(l.to) === nA)
            );
        }
        const logEntry = {
            logId: 'del_' + cleanPid + '_' + Date.now(),
            pinId: cleanPid,
            pinName: pinObj.name || '-',
            pinColor: pinObj.pinColor || 'green',
            dueDate: normalizeDueDateIso(pinObj.dueDate) || undefined,
            dueColor: pinObj.dueColor || undefined,
            note: pinObj.note || '',
            lat: Number(parseFloat(pinObj.lat).toFixed(6)),
            lon: Number(parseFloat(pinObj.lon).toFixed(6)),
            ownerGroup: getPinOwnerGroup(pinObj),
            deletedByUsername: curUser,
            deletedByDisplay: formatTechDisplayName(curUser),
            actionType: actionNote,
            deletedAt: nextPinUpdatedIso(pinObj, 1500),
            ...(hadPreExistingBypass ? { hadPreExistingBypass: true } : {}),
            ...(pinObj.scadaNode ? { scadaNode: JSON.parse(JSON.stringify(pinObj.scadaNode)) } : {}),
            ...(!isTap && Array.isArray(pinObj.scadaLines) && pinObj.scadaLines.length ? { scadaLines: JSON.parse(JSON.stringify(pinObj.scadaLines)) } : {}),
            ...(incomingLines.length ? { incomingLines } : {})
        };
        deletedEquipAuditLogs = deduplicateAuditLogs([logEntry, ...deletedEquipAuditLogs], labeledPlaces.filter(p => p.id !== cleanPid));
        safeLocalStorageSet(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
        updateAdminAuditCountBadge();
        return deletedEquipAuditLogs.find(l => l.logId === logEntry.logId) || logEntry;
    }

    function appendHealedEdgeParallelSafe(linesArr, rep, srcPinId, allPins) {
        if (!rep || !Array.isArray(linesArr)) return false;
        const repFd = normFd(rep.fd);
        const repCol = normHex(rep.col) || '#10b981';
        const repSt = rep.st || 'oh';
        const repWJson = JSON.stringify(rep.w || []);
        const exactSame = linesArr.some(l =>
            l && l.to === rep.to &&
            normFd(l.fd) === repFd &&
            (l.side || 0) === (rep.side || 0) &&
            (l.st || 'oh') === repSt &&
            JSON.stringify(l.w || []) === repWJson
        );
        const siblingEdges = [];
        linesArr.forEach(l => { if (l && l.to === rep.to) siblingEdges.push({ edge: l, sameDir: true }); });
        if (Array.isArray(allPins) && srcPinId) {
            const revOwner = allPins.find(p => p && p.id === rep.to);
            (revOwner?.scadaLines || []).forEach(rl => {
                if (rl && rl.to === srcPinId) siblingEdges.push({ edge: rl, sameDir: false });
            });
        }
        if (exactSame && siblingEdges.length === 0) return false;
        if (siblingEdges.length > 0 && !(rep.side)) {
            const occupiedEffSides = new Set(siblingEdges.map(s => s.sameDir ? (s.edge.side || 0) : -(s.edge.side || 0)));
            if (occupiedEffSides.has(0)) {
                rep.side = !occupiedEffSides.has(1) ? 1 : (!occupiedEffSides.has(-1) ? -1 : 2);
            }
        }
        const stillExactDup = linesArr.some(l =>
            l && l.to === rep.to &&
            normFd(l.fd) === repFd &&
            (normHex(l.col) || '#10b981') === repCol &&
            (l.side || 0) === (rep.side || 0) &&
            (l.st || 'oh') === repSt &&
            JSON.stringify(l.w || []) === repWJson
        );
        if (stillExactDup) return false;
        linesArr.push(rep);
        return true;
    }

    // สมานเส้นสายไฟอัตโนมัติเมื่อลบหมุดอุปกรณ์หรือจุด T-Tap (รองรับครบทุกทิศทาง + รักษามุมหักเสา + รักษาสามแยก T-Junction ไม่ให้สายหาย)
    function healTTapConnectionsInList(pins, deletedPinId) {
        const targetPin = pins.find(p => p && p.id === deletedPinId);
        if (!targetPin) return 0;
        const pinById = new Map(pins.filter(p => p && p.id && p.id !== deletedPinId && !isPinDeletedRecordActive(p.id, p.updatedAt)).map(p => [p.id, p]));
        const isTap = isPinTTap(targetPin, pins);
        let reconnectedCount = 0;

        const halfEdges = [];
        pins.forEach(srcPin => {
            if (!srcPin || srcPin.id === deletedPinId || !pinById.has(srcPin.id) || !Array.isArray(srcPin.scadaLines)) return;
            srcPin.scadaLines.forEach((inEdge, inIdx) => {
                if (!inEdge || inEdge.to !== deletedPinId) return;
                const w = Array.isArray(inEdge.w) ? inEdge.w : [];
                const nearPt = w.length > 0 ? w[w.length - 1] : [srcPin.lat, srcPin.lon];
                halfEdges.push({ hKey: `in_${srcPin.id}__${inIdx}`, dir: 'in', nbPin: srcPin, edgeIdx: inIdx, edge: inEdge, nearPt });
            });
        });
        (Array.isArray(targetPin.scadaLines) ? targetPin.scadaLines : []).forEach((outEdge, outIdx) => {
            if (!outEdge?.to || outEdge.to === deletedPinId) return;
            const dstPin = pinById.get(outEdge.to);
            if (!dstPin) return;
            const w = Array.isArray(outEdge.w) ? outEdge.w : [];
            const nearPt = w.length > 0 ? w[0] : [dstPin.lat, dstPin.lon];
            halfEdges.push({ hKey: `out_${outIdx}`, dir: 'out', nbPin: dstPin, edgeIdx: outIdx, edge: outEdge, nearPt });
        });

        // กรณีหมุดปลายสายเดี่ยวหรือไม่มีสายไฟต่อ (0-1 เส้น): ตัดเฉพาะปลายสายที่ชี้มาหาหมุดที่ลบ
        if (halfEdges.length < 2) {
            pins.forEach(srcPin => {
                if (!srcPin || srcPin.id === deletedPinId || !Array.isArray(srcPin.scadaLines)) return;
                const before = srcPin.scadaLines.length;
                srcPin.scadaLines = srcPin.scadaLines.filter(l => l && l.to !== deletedPinId);
                if (srcPin.scadaLines.length !== before) srcPin.updatedAt = nextPinUpdatedIso(srcPin, 50);
            });
            targetPin.scadaLines = [];
            return 0;
        }

        // กรณีลบหมุดอุปกรณ์จริง (ไม่ใช่ T-Tap) ที่อยู่ตรงจุดแยก 3+ ทาง (รวมทั้งสามแยกและสี่แยก 4-Way Crossroad):
        // แปลงจุดร่วมสายให้เป็นหมุด T-Tap เสมือนขนาดเล็กแทน เพื่อให้สายหลักและสายกิ่งแยกทั้ง 3+ ทิศทางยังคงเชื่อมต่อครบไม่ถูกตัดขาดออกจากกัน
        const distinctNeighborIds = new Set(halfEdges.map(h => h.nbPin.id));
        if (!isTap && distinctNeighborIds.size >= 3) {
            const ownerGrp = getPinOwnerGroup(targetPin);
            const firstEdge = halfEdges[0].edge || {};
            const tapFd = cleanTapFeederScada(targetPin.scadaNode?.fd || firstEdge.fd || '');
            const initCol = normHex(firstEdge.col) || normHex(targetPin.scadaNode?.col) || '#10b981';
            const newTapId = sanitizeEquipPinId('');
            const updIso = nextPinUpdatedIso(targetPin, 80);
            const tapOutLines = (Array.isArray(targetPin.scadaLines) ? targetPin.scadaLines : [])
                .filter(l => l && l.to && l.to !== deletedPinId && pinById.has(l.to))
                .map(l => ({ ...l }));
            const tapNodeId = buildDefaultTTapNodeIdScada(
                { id: newTapId, name: `T-Tap (${tapFd || 'Line'})`, scadaNode: { fd: tapFd } },
                pins,
                tapFd ? new Map([[newTapId, tapFd]]) : null
            );
            const replacementTapPin = {
                id: newTapId,
                name: `T-Tap (${tapFd || 'Line'})`,
                note: 'จุดแทปกลางสาย',
                isTTap: true,
                _healedFromPinId: sanitizeEquipPinId(deletedPinId),
                lat: Number(Number(targetPin.lat).toFixed(6)),
                lon: Number(Number(targetPin.lon).toFixed(6)),
                pinColor: safeHexToPinKey(initCol),
                ownerGroup: ownerGrp,
                ownerUser: targetPin.ownerUser || localStorage.getItem('elec_app_current_user') || 'admin',
                scadaNode: { t: 'TAP', id: tapNodeId, st: 'C', col: initCol, ...(tapFd ? { fd: tapFd } : {}) },
                ...(tapOutLines.length > 0 ? { scadaLines: tapOutLines } : {}),
                updatedAt: updIso
            };
            pins.forEach(srcPin => {
                if (!srcPin || srcPin.id === deletedPinId || !Array.isArray(srcPin.scadaLines)) return;
                let touched = false;
                srcPin.scadaLines.forEach(inEdge => {
                    if (inEdge && inEdge.to === deletedPinId) {
                        inEdge.to = newTapId;
                        touched = true;
                    }
                });
                if (touched) srcPin.updatedAt = nextPinUpdatedIso(srcPin, 50);
            });
            targetPin.scadaLines = [];
            pins.unshift(replacementTapPin);
            return halfEdges.length;
        }

        const candidatePairs = [];
        for (let i = 0; i < halfEdges.length; i++) {
            for (let j = i + 1; j < halfEdges.length; j++) {
                const hA = halfEdges[i], hB = halfEdges[j];
                if (hA.nbPin.id === hB.nbPin.id) continue;
                const inH = hA.dir === 'in' ? hA : (hB.dir === 'in' ? hB : null);
                const outH = hA.dir === 'out' ? hA : (hB.dir === 'out' ? hB : null);
                const isMixedDir = Boolean(inH && outH);
                const isExactChain = Boolean(isMixedDir && inH.edge._ttapId && outH.edge._ttapFromId && inH.edge._ttapId === outH.edge._ttapFromId);
                const hasTrunkFlag = Boolean(hA.edge._ttapTrunk || hB.edge._ttapTrunk);

                const cosLat = Math.cos((Number(targetPin.lat) * Math.PI) / 180) || 1;
                const rAx = Number(hA.nearPt[0]) - Number(targetPin.lat), rAy = (Number(hA.nearPt[1]) - Number(targetPin.lon)) * cosLat;
                const rBx = Number(hB.nearPt[0]) - Number(targetPin.lat), rBy = (Number(hB.nearPt[1]) - Number(targetPin.lon)) * cosLat;
                const lA = Math.hypot(rAx, rAy), lB = Math.hypot(rBx, rBy);
                const opposition = (lA > 1e-9 && lB > 1e-9) ? -((rAx * rBx + rAy * rBy) / (lA * lB)) : 0;

                // สำหรับ T-Tap ที่มี 3+ เส้น (สายหลัก + สายกิ่งตั้งฉาก) ให้จับคู่เฉพาะสายหลักแล้วตัดกิ่งออกตามเดิม แต่ถ้าเหลือแค่ 2 เส้นหรือเป็นหมุดอุปกรณ์ปกติให้สมานต่อกันทุกมุมเลี้ยว
                if (isTap && halfEdges.length >= 3 && !isExactChain && !hasTrunkFlag && opposition < 0.35) continue;

                const sameFdBonus = normFd(hA.edge.fd) === normFd(hB.edge.fd) ? 260 : 0;
                const sameColBonus = (normHex(hA.edge.col) || '#10b981') === (normHex(hB.edge.col) || '#10b981') ? 110 : 0;
                const samePhBonus = normPhaseCodeScada(hA.edge.ph) === normPhaseCodeScada(hB.edge.ph) ? 50 : 0;
                const dirBonus = isMixedDir ? 60 : 0;
                const outZeroBonus = (outH && outH.edgeIdx === 0) ? 100 : 0;
                const angleScore = (opposition + 1) * 100;
                const score = (isExactChain ? 100000 : 0) + (hasTrunkFlag ? 1000 : 0) + sameFdBonus + sameColBonus + samePhBonus + dirBonus + outZeroBonus + angleScore;
                candidatePairs.push({ hA, hB, opposition, score });
            }
        }

        candidatePairs.sort((a, b) => b.score - a.score);
        const usedHKeys = new Set();
        const inEdgeReplacements = new Map();
        const newEdgesByOwnerId = new Map();
        const targetCornerPt = [Number(Number(targetPin.lat).toFixed(6)), Number(Number(targetPin.lon).toFixed(6))];

        candidatePairs.forEach(({ hA, hB, opposition }) => {
            if (usedHKeys.has(hA.hKey) || usedHKeys.has(hB.hKey)) return;
            usedHKeys.add(hA.hKey);
            usedHKeys.add(hB.hKey);

            let startH = hA, endH = hB;
            if (hA.dir === 'out' && hB.dir === 'in') { startH = hB; endH = hA; }

            const wStartRaw = Array.isArray(startH.edge.w) ? startH.edge.w : [];
            const wEndRaw = Array.isArray(endH.edge.w) ? endH.edge.w : [];
            const w1 = startH.dir === 'in' ? wStartRaw : [...wStartRaw].reverse();
            const w2 = endH.dir === 'out' ? wEndRaw : [...wEndRaw].reverse();
            const isTtapStraightSplit = Boolean(isTap && (startH.edge._ttapId || endH.edge._ttapId || startH.edge._ttapFromId || endH.edge._ttapFromId) && opposition >= 0.978);
            const needCorner = !isTtapStraightSplit && opposition < 0.985;
            const prevLast = w1.length > 0 ? w1[w1.length - 1] : null;
            const nextFirst = w2.length > 0 ? w2[0] : null;
            const dupPrev = prevLast && Math.hypot(Number(prevLast[0]) - targetCornerPt[0], Number(prevLast[1]) - targetCornerPt[1]) < 1e-6;
            const dupNext = nextFirst && Math.hypot(Number(nextFirst[0]) - targetCornerPt[0], Number(nextFirst[1]) - targetCornerPt[1]) < 1e-6;
            const mergedW = [
                ...w1,
                ...((needCorner && !dupPrev && !dupNext) ? [targetCornerPt] : []),
                ...w2
            ];

            const baseEdge = startH.edge;
            const effSide = startH.dir === 'in' ? (baseEdge.side || 0) : -(baseEdge.side || 0);
            const healed = { ...baseEdge, to: endH.nbPin.id, _healedVia: sanitizeEquipPinId(deletedPinId) };
            delete healed._ttapTrunk;
            delete healed._ttapFromId;
            if (effSide) healed.side = effSide; else delete healed.side;
            if (startH.edge.off || endH.edge.off) healed.off = 1; else delete healed.off;
            if (mergedW.length > 0) healed.w = mergedW.slice(0, MAX_WIRE_WAYPOINTS); else delete healed.w;
            if (endH.dir === 'out' && endH.edge._ttapId) healed._ttapId = endH.edge._ttapId; else delete healed._ttapId;

            if (startH.dir === 'in') {
                inEdgeReplacements.set(startH.hKey, healed);
            } else {
                if (!newEdgesByOwnerId.has(startH.nbPin.id)) newEdgesByOwnerId.set(startH.nbPin.id, []);
                newEdgesByOwnerId.get(startH.nbPin.id).push(healed);
            }
            if (endH.dir === 'in') {
                inEdgeReplacements.set(endH.hKey, null);
            }
            reconnectedCount++;
        });

        pins.forEach(srcPin => {
            if (!srcPin || srcPin.id === deletedPinId || !Array.isArray(srcPin.scadaLines)) return;
            const nextLines = [];
            let touched = false;
            srcPin.scadaLines.forEach((inEdge, inIdx) => {
                if (!inEdge || inEdge.to !== deletedPinId) { nextLines.push(inEdge); return; }
                touched = true;
                const rep = inEdgeReplacements.get(`in_${srcPin.id}__${inIdx}`);
                if (rep) appendHealedEdgeParallelSafe(nextLines, rep, srcPin.id, pins);
            });
            if (touched) { srcPin.scadaLines = nextLines; srcPin.updatedAt = nextPinUpdatedIso(srcPin, 50); }
        });

        newEdgesByOwnerId.forEach((healedArr, ownerId) => {
            const ownerPin = pinById.get(ownerId);
            if (!ownerPin) return;
            const lines = Array.isArray(ownerPin.scadaLines) ? ownerPin.scadaLines : [];
            let added = false;
            healedArr.forEach(rep => {
                if (appendHealedEdgeParallelSafe(lines, rep, ownerPin.id, pins)) {
                    added = true;
                }
            });
            if (added) { ownerPin.scadaLines = lines; ownerPin.updatedAt = nextPinUpdatedIso(ownerPin, 50); }
        });

        targetPin.scadaLines = [];
        return reconnectedCount;
    }

    window.__mergeCloudEquipRegistry = function (locReg) {
        if (!locReg) return;
        if (isExternalSandboxActive()) {
            if (Core?.simSandbox) Core.simSandbox.deferredCloudLocReg = locReg;
            return;
        }
        if (simState.active) {
            if (locReg.deletedElectricEquipmentMap && typeof locReg.deletedElectricEquipmentMap === 'object') {
                const nextDel = { ...(simState.cloudDeletedMap || {}) };
                Object.entries(locReg.deletedElectricEquipmentMap).forEach(([pid, cDelIso]) => {
                    if (pid && cDelIso && (!nextDel[pid] || parseScadaDateMs(cDelIso) > parseScadaDateMs(nextDel[pid]))) nextDel[pid] = cDelIso;
                });
                simState.cloudDeletedMap = pruneDeletedLabeledMap(nextDel);
            }
            if (Array.isArray(locReg.electricEquipmentPins)) {
                simState.cloudSyncedRealPins = deduplicateEquipPins([
                    ...(simState.cloudSyncedRealPins || simState.basePins || []),
                    ...locReg.electricEquipmentPins
                ]);
                syncLiveCloudLotoIntoActiveSim(simState.cloudSyncedRealPins);
            }
            return;
        }

        loadStoredLabeledPlaces();
        if (locReg.clearedAuditLogsTimestamp && Number(locReg.clearedAuditLogsTimestamp) > 0) {
            const incClearTs = Number(locReg.clearedAuditLogsTimestamp);
            const inferredGrp = normScadaGrpRaw(locReg.group || (!isAdminGlobalScope() ? getActiveEquipUserGroup() : ''));
            if (inferredGrp) {
                if (incClearTs > Number(clearedAuditLogsByBranch[inferredGrp] || 0)) {
                    clearedAuditLogsByBranch[inferredGrp] = incClearTs;
                    localStorage.setItem(CLEARED_AUDIT_BY_BRANCH_KEY, JSON.stringify(clearedAuditLogsByBranch));
                }
                if (!isAdminGlobalScope() && incClearTs > clearedAuditLogsTimestamp) {
                    clearedAuditLogsTimestamp = incClearTs;
                    localStorage.setItem('elec_cleared_audit_logs_ts', String(clearedAuditLogsTimestamp));
                }
            }
        }
        const incomingGrpHint = normScadaGrpRaw(locReg.group || (!isAdminGlobalScope() ? getActiveEquipUserGroup() : ''));
        if (locReg.deletedElectricEquipmentMap && typeof locReg.deletedElectricEquipmentMap === 'object') {
            Object.entries(locReg.deletedElectricEquipmentMap).forEach(([pid, cDelIso]) => {
                if (!pid || !cDelIso) return;
                if (incomingGrpHint) deletedLabeledGroupMap[pid] = incomingGrpHint;
                if (!deletedLabeledMap[pid] || parseScadaDateMs(cDelIso) > parseScadaDateMs(deletedLabeledMap[pid])) {
                    deletedLabeledMap[pid] = cDelIso;
                }
            });
            deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
        }
        let pinsChanged = false;
        if (Array.isArray(locReg.electricEquipmentPins)) {
            const beforeSig = JSON.stringify(labeledPlaces);
            const purgeCloudRes = collectAndTombstoneCorruptedPins(locReg.electricEquipmentPins, incomingGrpHint);
            if (purgeCloudRes.purgedCount > 0) {
                deletedLabeledMap = pruneDeletedLabeledMap(deletedLabeledMap);
                safeLocalStorageSet(STORAGE_KEY_DELETED_LABEL_GROUPS, JSON.stringify(deletedLabeledGroupMap));
                scheduleCorruptedPinsCloudClean(purgeCloudRes.touchedGroups);
            }
            labeledPlaces = deduplicateEquipPins([...labeledPlaces, ...locReg.electricEquipmentPins]);
            safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(labeledPlaces));
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
            pinsChanged = JSON.stringify(labeledPlaces) !== beforeSig || purgeCloudRes.purgedCount > 0;
        }
        if (Array.isArray(locReg.deletedEquipAuditLogs) || pinsChanged) {
            const incomingLogs = Array.isArray(locReg.deletedEquipAuditLogs) ? locReg.deletedEquipAuditLogs : [];
            deletedEquipAuditLogs = deduplicateAuditLogs([...deletedEquipAuditLogs, ...incomingLogs], labeledPlaces);
            safeLocalStorageSet(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
            updateAdminAuditCountBadge();
        }
        syncLoadedStorageCacheNow();
        markStorageRefsSynced();
        if (pinsChanged) {
            if (activeDragCleanupFn) pendingRefreshAfterDrag = true;
            else { renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); }
        }
    };

    // ========================================================================
    // 4. ระบบประวัติผู้ลบหมุดและกู้คืนหมุดพร้อมสายไฟขาเข้า-ขาออกสำหรับ Admin
    // ========================================================================
    function getVisibleAuditLogsForAdmin() {
        const cleanLogs = deduplicateAuditLogs(deletedEquipAuditLogs, labeledPlaces);
        deletedEquipAuditLogs = cleanLogs;
        if (isAdminGlobalScope()) return cleanLogs;
        const activeGrp = getActiveEquipUserGroup();
        return cleanLogs.filter(l => normScadaGrp(l?.ownerGroup) === activeGrp);
    }

    function updateAdminAuditCountBadge() {
        const badge = document.getElementById('adminDeletedAuditCountBadge');
        if (badge) badge.textContent = String(getVisibleAuditLogsForAdmin().length);
    }
    function openDeletedEquipAuditModal() {
        if (!isCurrentUserAdmin()) return showCustomAlert('⛔ เฉพาะแอดมิน (ผู้ดูแลระบบ) เท่านั้นที่สามารถดูประวัติผู้ลบหมุดได้', '🔒 จำกัดสิทธิ์เฉพาะ Admin');
        renderDeletedEquipAuditModalList();
        document.getElementById('deletedEquipAuditModal')?.classList.remove('hidden');
    }
    function closeDeletedEquipAuditModal() { document.getElementById('deletedEquipAuditModal')?.classList.add('hidden'); }

    function renderDeletedEquipAuditModalList() {
        const container = document.getElementById('deletedEquipAuditListContainer'), summaryEl = document.getElementById('deletedEquipAuditSummaryText');
        if (!container) return;
        const visibleLogs = getVisibleAuditLogsForAdmin();
        if (summaryEl) summaryEl.textContent = `📜 ประวัติการลบหมุด (${getActiveEquipScopeLabel()}) ${visibleLogs.length} รายการ`;
        if (visibleLogs.length === 0) {
            container.innerHTML = '<div class="text-center py-8 text-slate-400">ยังไม่มีประวัติการลบหมุดอุปกรณ์ไฟฟ้าในขอบเขตที่เลือก</div>';
            return;
        }
        container.innerHTML = visibleLogs.map(log => {
            const theme = getPinColorTheme(getEffectivePinColorKey(log));
            const delMs = parseScadaDateMs(log.deletedAt);
            const timeStr = delMs > 0 ? new Date(delMs).toLocaleString('th-TH') : '-';
            const latStr = !isNaN(parseFloat(log.lat)) ? Number(log.lat).toFixed(6) : '-', lonStr = !isNaN(parseFloat(log.lon)) ? Number(log.lon).toFixed(6) : '-';
            const safeLogId = escScadaJsAttr(log.logId);
            const wireCount = (Array.isArray(log.scadaLines) ? log.scadaLines.length : 0) + (Array.isArray(log.incomingLines) ? log.incomingLines.length : 0);
            const wireBadge = wireCount > 0 ? `<span class="bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold px-1.5 py-0.5 rounded">🔌 สายเชื่อม ${wireCount} ท่อน</span>` : '';
            return `<div class="p-3 bg-white rounded-xl border border-rose-200 shadow-sm space-y-1.5"><div class="flex items-start justify-between gap-2"><div class="min-w-0 flex-1"><div class="flex items-center gap-1.5 flex-wrap"><span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded">🏢 ${escapeHtmlStr(log.ownerGroup || '-')}</span><span class="border text-[10px] font-bold px-1.5 py-0.5 rounded ${theme.badgeClass}">${theme.dot} ${theme.name}</span>${wireBadge}<span class="font-bold text-slate-900 text-xs sm:text-sm break-words">⚡ ${escapeHtmlStr(log.pinName)}</span></div>${log.note ? `<div class="text-[11px] text-slate-500 mt-0.5">📝 ${escapeHtmlStr(log.note)}</div>` : ''}<div class="text-[10px] text-slate-400 mt-0.5">📍 พิกัด: ${latStr}, ${lonStr}</div></div><button type="button" onclick="restoreDeletedPinFromAudit('${safeLogId}')" class="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg text-[10px] font-bold shadow-sm">♻️ กู้คืนหมุด</button></div><div class="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[11px]"><span class="font-bold text-rose-700">🗑️ ผู้ลบ: ${escapeHtmlStr(log.deletedByDisplay || log.deletedByUsername || '-')} <span class="font-normal text-slate-500">(${escapeHtmlStr(log.actionType || 'ลบหมุด')})</span></span><span class="text-[10px] text-slate-500">🕒 ${escapeHtmlStr(timeStr)}</span></div></div>`;
        }).join('');
    }

    async function restoreDeletedPinFromAudit(logId) {
        if (!isCurrentUserAdmin() || !guardRealScadaEdit()) return;
        loadStoredLabeledPlaces();
        const logItem = deletedEquipAuditLogs.find(l => l.logId === logId);
        if (!logItem) return;

        const cleanPid = sanitizeEquipPinId(logItem.pinId);
        const restoredIso = nextPinUpdatedIso(logItem, 2500);
        const targetGrp = normScadaGrp(logItem.ownerGroup || getActiveEquipUserGroup());
        delete deletedLabeledMap[cleanPid];
        delete deletedLabeledMap[logItem.pinId];
        delete deletedLabeledGroupMap[cleanPid];
        delete deletedLabeledGroupMap[logItem.pinId];
        if (Core?.ramIndex?.delPinsObj) { delete Core.ramIndex.delPinsObj[cleanPid]; delete Core.ramIndex.delPinsObj[logItem.pinId]; }
        restoredAuditLogIds.add(logId);
        safeLocalStorageSet('elec_restored_audit_log_ids', JSON.stringify(Array.from(restoredAuditLogIds).slice(-200)));

        const restoredPin = compactEquipPinForStorage({
            id: cleanPid,
            name: logItem.pinName,
            note: logItem.note || '',
            lat: parseFloat(logItem.lat),
            lon: parseFloat(logItem.lon),
            pinColor: logItem.pinColor || 'green',
            dueDate: logItem.dueDate || undefined,
            dueColor: logItem.dueColor || undefined,
            ownerGroup: targetGrp,
            ownerUser: logItem.deletedByUsername || 'admin',
            ...(logItem.scadaNode ? { scadaNode: logItem.scadaNode } : {}),
            ...(logItem.scadaLines ? { scadaLines: logItem.scadaLines } : {}),
            ...(logItem.scadaNode?.t === 'TAP' ? { isTTap: true } : {}),
            updatedAt: restoredIso
        });
        if (!restoredPin) return;

        const touchedGroups = new Set([targetGrp]);
        const recordedIncomingFromSet = new Set(
            (Array.isArray(logItem.incomingLines) ? logItem.incomingLines : [])
                .map(inc => inc?.fromId ? sanitizeEquipPinId(inc.fromId) : '')
                .filter(Boolean)
        );
        const restoredOutKeys = new Set(
            (Array.isArray(restoredPin.scadaLines) ? restoredPin.scadaLines : [])
                .map(l => `${sanitizeEquipPinId(l.to)}__${normFd(l.fd)}__${l.side || 0}`)
        );

        // 1) กรณีตอนลบหมุด 3-ทาง/4-ทาง ระบบสร้างหมุด T-Tap เสมือนชั่วคราวไว้: ถอดหมุด T-Tap ชั่วคราวออกและโอนสายกลับเข้าหมุดจริงที่กู้คืน
        const repTapIdHint = logItem.healedReplacementTapId ? sanitizeEquipPinId(logItem.healedReplacementTapId) : '';
        const repTaps = labeledPlaces.filter(p =>
            p && p.id !== cleanPid && (
                (p._healedFromPinId && sanitizeEquipPinId(p._healedFromPinId) === cleanPid) ||
                (repTapIdHint && sanitizeEquipPinId(p.id) === repTapIdHint)
            )
        );
        if (repTaps.length > 0) {
            const repTapIds = new Set(repTaps.map(t => t.id));
            repTaps.forEach(repTap => {
                const rGrp = getPinOwnerGroup(repTap);
                touchedGroups.add(rGrp);
                deletedLabeledMap[repTap.id] = restoredIso;
                deletedLabeledGroupMap[repTap.id] = rGrp;
                if (Core?.ramIndex?.delPinsObj) Core.ramIndex.delPinsObj[repTap.id] = restoredIso;
                (Array.isArray(repTap.scadaLines) ? repTap.scadaLines : []).forEach(extraOut => {
                    if (!extraOut?.to || extraOut.to === cleanPid || repTapIds.has(extraOut.to)) return;
                    const oKey = `${sanitizeEquipPinId(extraOut.to)}__${normFd(extraOut.fd)}__${extraOut.side || 0}`;
                    if (!restoredOutKeys.has(oKey)) {
                        restoredOutKeys.add(oKey);
                        if (!Array.isArray(restoredPin.scadaLines)) restoredPin.scadaLines = [];
                        restoredPin.scadaLines.push({ ...extraOut, to: sanitizeEquipPinId(extraOut.to) });
                    }
                });
            });
            labeledPlaces = labeledPlaces.filter(p => p && !repTapIds.has(p.id));
            labeledPlaces.forEach(p => {
                if (!p || !Array.isArray(p.scadaLines)) return;
                let changed = false;
                const nextLines = [];
                p.scadaLines.forEach(l => {
                    if (!l || !repTapIds.has(l.to)) {
                        nextLines.push(l);
                        return;
                    }
                    changed = true;
                    if (!recordedIncomingFromSet.has(sanitizeEquipPinId(p.id))) {
                        nextLines.push({ ...l, to: cleanPid });
                    }
                });
                if (changed) {
                    p.scadaLines = nextLines;
                    p.updatedAt = nextPinUpdatedIso(p, 500);
                    touchedGroups.add(getPinOwnerGroup(p));
                }
            });
        }

        // 2) ถอดเส้นสายสมานชั่วคราว (Phantom Bypass Wire) ที่ถูกเชื่อมข้ามหมุดนี้ตอนลบออกก่อนต่อสายเข้า-ออกเดิมกลับ
        let removedTaggedBypassCount = 0;
        labeledPlaces.forEach(p => {
            if (!p || p.id === cleanPid || !Array.isArray(p.scadaLines)) return;
            const beforeLen = p.scadaLines.length;
            p.scadaLines = p.scadaLines.filter(l => !(l && l._healedVia && sanitizeEquipPinId(l._healedVia) === cleanPid));
            if (p.scadaLines.length !== beforeLen) {
                removedTaggedBypassCount += (beforeLen - p.scadaLines.length);
                p.updatedAt = nextPinUpdatedIso(p, 500);
                touchedGroups.add(getPinOwnerGroup(p));
            }
        });
        if (removedTaggedBypassCount === 0 && repTaps.length === 0 && !logItem.hadPreExistingBypass) {
            const adjNeighborIds = new Set([
                ...Array.from(recordedIncomingFromSet),
                ...(Array.isArray(restoredPin.scadaLines) ? restoredPin.scadaLines.map(l => sanitizeEquipPinId(l?.to)).filter(Boolean) : [])
            ]);
            if (adjNeighborIds.size === 2) {
                const [nbA, nbB] = Array.from(adjNeighborIds);
                [nbA, nbB].forEach(ownerId => {
                    const otherId = ownerId === nbA ? nbB : nbA;
                    const ownerPin = labeledPlaces.find(p => p && sanitizeEquipPinId(p.id) === ownerId);
                    if (!ownerPin || !Array.isArray(ownerPin.scadaLines)) return;
                    const beforeLen = ownerPin.scadaLines.length;
                    ownerPin.scadaLines = ownerPin.scadaLines.filter(l => !(l && sanitizeEquipPinId(l.to) === otherId));
                    if (ownerPin.scadaLines.length !== beforeLen) {
                        ownerPin.updatedAt = nextPinUpdatedIso(ownerPin, 500);
                        touchedGroups.add(getPinOwnerGroup(ownerPin));
                    }
                });
            }
        }

        // 3) นำหมุดที่กู้คืนและสายขาเข้า-ขาออกดั้งเดิมกลับคืนสู่ผัง
        labeledPlaces = [restoredPin, ...labeledPlaces.filter(p => p.id !== cleanPid)];
        if (Array.isArray(logItem.incomingLines)) {
            logItem.incomingLines.forEach(inc => {
                if (!inc?.fromId || !inc?.edge) return;
                const cleanFromId = sanitizeEquipPinId(inc.fromId);
                const srcPin = labeledPlaces.find(p => p && sanitizeEquipPinId(p.id) === cleanFromId);
                if (!srcPin) return;
                const lines = Array.isArray(srcPin.scadaLines) ? [...srcPin.scadaLines] : [];
                const restoredEdge = { ...inc.edge, to: cleanPid };
                delete restoredEdge._healedVia;
                if (!lines.some(l => l && l.to === cleanPid && normFd(l.fd) === normFd(restoredEdge.fd) && (l.side || 0) === (restoredEdge.side || 0))) {
                    lines.push(restoredEdge);
                    srcPin.scadaLines = lines;
                    srcPin.updatedAt = nextPinUpdatedIso(srcPin, 500);
                    touchedGroups.add(getPinOwnerGroup(srcPin));
                }
            });
        }

        // 4) คำนวณพิกัดฟิวส์เมนไลน์อัตโนมัติใหม่หลังกู้คืนหม้อแปลง/สวิตช์/ฟิวส์กลับเข้าผัง
        const autoFuseRes = window.PeaGridOpsCore?.syncAutoMainlineFusesForPins?.(labeledPlaces);
        if (autoFuseRes?.updatedPinIds?.length) {
            const shiftedIds = new Set(autoFuseRes.updatedPinIds.map(String));
            labeledPlaces.forEach(p => {
                if (p?.id && shiftedIds.has(String(p.id))) {
                    p.updatedAt = nextPinUpdatedIso(p, 520);
                    touchedGroups.add(getPinOwnerGroup(p));
                }
            });
        }
        scadaDataRevision++;
        deletedEquipAuditLogs = deletedEquipAuditLogs.filter(l => l.logId !== logId);
        await saveLabeledPlaces(true, touchedGroups);
        renderDeletedEquipAuditModalList();
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        showToast(`♻️ กู้คืนหมุด "${restoredPin.name}" (${targetGrp}) พร้อมสายไฟกลับสู่แผนที่แล้ว!`);
    }

    function clearDeletedEquipAuditLogs() {
        if (!isCurrentUserAdmin() || !guardRealScadaEdit()) return;
        if (!requireScadaTargetBranchForAdmin('ล้างประวัติการลบหมุด')) return;
        const targetGrp = getActiveEquipUserGroup();
        const visibleLogs = getVisibleAuditLogsForAdmin();
        if (visibleLogs.length === 0) return showToast('⚠️ ไม่มีประวัติการลบให้ล้างในสาขานี้');
        showCustomConfirm(`ต้องการล้างประวัติการลบหมุดเฉพาะของสาขา "${targetGrp}" ทั้งหมด ${visibleLogs.length} รายการใช่หรือไม่?`, async function () {
            const nowTs = Date.now();
            clearedAuditLogsByBranch[targetGrp] = nowTs;
            localStorage.setItem(CLEARED_AUDIT_BY_BRANCH_KEY, JSON.stringify(clearedAuditLogsByBranch));
            if (!isAdminGlobalScope()) {
                clearedAuditLogsTimestamp = nowTs;
                localStorage.setItem('elec_cleared_audit_logs_ts', String(nowTs));
            }
            deletedEquipAuditLogs = deletedEquipAuditLogs.filter(l => normScadaGrp(l?.ownerGroup) !== targetGrp);
            await saveLabeledPlaces(true, [targetGrp]);
            renderDeletedEquipAuditModalList();
            showToast(`🗑️ ล้างประวัติการลบหมุดของ ${targetGrp} เรียบร้อยแล้ว (ไม่กระทบสาขาอื่น)`);
        }, '🗑️ ยืนยันการล้างประวัติการลบ');
    }
    // ===== จบพาทที่ 1 / 4 ของไฟล์ scada-engine.js (v6.8) =====
        // ===== เริ่มพาทที่ 2 / 4 ของไฟล์ scada-engine.js (v6.8 — วางต่อจากพาทที่ 1 / 4) =====
    // ========================================================================
    // 5. แถบสลับหน้าหลัก, ตัวกรองสีหมุด 7 สี, ค้นหา SCADA ID/วงจร & แชร์พิกัด LINE
    // ========================================================================
    function updateMainSwitcherButtonsStyle() {
        const btnJobs = document.getElementById('mainTabBtn-jobs');
        const btnMap = document.getElementById('mainTabBtn-map');
        const countBadge = document.getElementById('mapTabPinCountBadge');
        if (!btnJobs || !btnMap) return;

        const activeCls = 'py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 bg-gradient-to-r from-teal-700 to-emerald-600 text-white border-2 border-amber-300 shadow-md ring-2 ring-teal-500/25';
        const idleCls = 'py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 bg-teal-50/90 text-teal-900 border-2 border-teal-500 shadow-sm hover:bg-teal-100';

        btnMap.className = currentActiveMainTab === 'map' ? activeCls : idleCls;
        btnJobs.className = currentActiveMainTab === 'jobs' ? activeCls : idleCls;
        if (countBadge) {
            countBadge.className = currentActiveMainTab === 'map'
                ? 'bg-white text-teal-800 text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm'
                : 'bg-teal-700 text-white text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm';
        }
    }

    function updateAdminBulkColorBarVisibility() {
        renderScadaAdminBranchBar();
        const adminBar = document.getElementById('adminBulkPinColorBar');
        if (!adminBar) return;
        updateAdminAuditCountBadge();
        const show = isCurrentUserAdmin() && !simState.active && !isExternalSandboxActive();
        adminBar.classList.toggle('hidden', !show);
        adminBar.classList.toggle('flex', show);
    }

    function updateEquipColorFilterPillsUI() {
        const base = 'py-1.5 px-0.5 rounded-xl text-[10px] sm:text-[11px] leading-tight transition flex flex-col items-center justify-center gap-0.5 ';
        const mapStyles = {
            all: ['bg-slate-800 text-white border-amber-300', 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'],
            green: ['bg-emerald-600 text-white border-amber-300', 'bg-emerald-50/70 text-emerald-800 border-emerald-300 hover:bg-emerald-100'],
            yellow: ['bg-amber-500 text-white border-slate-900', 'bg-amber-50/70 text-amber-800 border-amber-300 hover:bg-amber-100'],
            orange: ['bg-orange-500 text-white border-amber-300', 'bg-orange-50/70 text-orange-800 border-orange-300 hover:bg-orange-100'],
            red: ['bg-rose-600 text-white border-amber-300', 'bg-rose-50/70 text-rose-800 border-rose-300 hover:bg-rose-100'],
            blue: ['bg-sky-600 text-white border-amber-300', 'bg-sky-50/70 text-sky-800 border-sky-300 hover:bg-sky-100'],
            purple: ['bg-purple-600 text-white border-amber-300', 'bg-purple-50/70 text-purple-800 border-purple-300 hover:bg-purple-100'],
            brown: ['bg-amber-800 text-white border-amber-300', 'bg-amber-100/70 text-amber-950 border-amber-400 hover:bg-amber-200/70']
        };
        ['all', ...ALL_PIN_COLOR_KEYS].forEach(k => {
            const btn = document.getElementById('colorFilterBtn-' + k);
            if (!btn) return;
            btn.className = currentPinColorFilter === k
                ? `${base}font-extrabold border-2 shadow-md ${mapStyles[k][0]}`
                : `${base}font-bold border ${mapStyles[k][1]}`;
        });
    }

    function selectEquipPinColorFilter(colorKey) {
        currentPinColorFilter = colorKey || 'all';
        updateEquipColorFilterPillsUI();
        renderLabeledPlacesList(true);
        restoreMapFloatingUiIfNoPopup();
        if (currentPinColorFilter === 'all') showToast('🎨 แสดงหมุดอุปกรณ์ไฟฟ้าทุกสี');
        else { const t = getPinColorTheme(currentPinColorFilter); showToast(`${t.dot} กรองเฉพาะหมุด${t.name}`); }
    }

    function resetMapFiltersForScadaAction() {
        let changed = false;
        if (currentPinColorFilter !== 'all') {
            currentPinColorFilter = 'all';
            updateEquipColorFilterPillsUI();
            changed = true;
        }
        const searchInp = document.getElementById('searchLabeledPinInput');
        if (searchInp && searchInp.value.trim()) {
            searchInp.value = '';
            hideSearchEquipDropdown();
            changed = true;
        }
        if (changed) renderLabeledPlacesList(true);
    }

    function switchTechMainTab(tabName) {
        const jobsWrap = document.getElementById('jobsMainViewWrapper');
        const mapWrap = document.getElementById('labeledMapViewWrapper');
        if (!jobsWrap || !mapWrap) return;

        currentActiveMainTab = tabName === 'map' ? 'map' : 'jobs';
        updateMainSwitcherButtonsStyle();
        updateAdminBulkColorBarVisibility();

        if (currentActiveMainTab === 'map') {
            const wasAlreadyMapVisible = !mapWrap.classList.contains('hidden');
            jobsWrap.classList.add('hidden');
            mapWrap.classList.remove('hidden');
            mapWrap.classList.add('flex', 'lg:grid');
            const hadMapInstance = Boolean(leafletMap);
            initLabeledLeafletMap();
            if (!hadMapInstance && !leafletMap) {
                renderLabeledPlacesList(false);
            } else if (hadMapInstance && (!wasAlreadyMapVisible || pendingRedrawOnMapVisible || hasUnsavedStorageChanges() || lastRenderedMarkersSig === '')) {
                if (isScadaMapContainerZeroSized()) {
                    pendingRedrawOnMapVisible = true;
                } else {
                    pendingRedrawOnMapVisible = false;
                    renderLabeledPlacesList(true);
                    scheduleUnifiedScadaRefresh();
                }
            }
            if (!isScadaMapContainerZeroSized()) {
                leafletMap?.invalidateSize({ pan: false, animate: false });
            }
            setTimeout(() => {
                flushDeferredMapRedrawOnVisible();
                updatePinTooltipsVisibilityByZoom();
                syncLodAndViewportMarkersNow();
                resumeActiveEquipMapNavIfNeeded(false);
                restoreMapFloatingUiIfNoPopup();
            }, 120);
            setTimeout(() => flushDeferredMapRedrawOnVisible(), 320);
        } else {
            cancelActiveScadaDrag();
            if (isMapFullscreen) toggleMapFullscreenMode();
            hideSearchEquipDropdown();
            mapWrap.classList.add('hidden');
            mapWrap.classList.remove('flex', 'lg:grid');
            jobsWrap.classList.remove('hidden');
            if (typeof window.renderJobCards === 'function') {
                setTimeout(() => window.renderJobCards(true), 120);
            }
        }
    }

    function highlightKeywordHtml(text, kw) {
        const raw = String(text ?? '');
        const cleanKw = String(kw ?? '').trim();
        if (!cleanKw) return escapeHtmlStr(raw);
        const re = new RegExp(cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        let out = '', lastIdx = 0, m;
        while ((m = re.exec(raw)) !== null) {
            out += escapeHtmlStr(raw.slice(lastIdx, m.index));
            out += `<span class="bg-amber-200 text-slate-900 font-extrabold px-0.5 rounded">${escapeHtmlStr(m[0])}</span>`;
            lastIdx = m.index + m[0].length;
            if (m[0].length === 0) re.lastIndex++;
        }
        return out + escapeHtmlStr(raw.slice(lastIdx));
    }

    function hideSearchEquipDropdown() { document.getElementById('searchEquipDropdown')?.classList.add('hidden'); }

    function onSearchEquipInputChange(rawValue) {
        const inp = document.getElementById('searchLabeledPinInput');
        if (inp && inp.dataset.selectedPinId) delete inp.dataset.selectedPinId;
        if (searchInputDebounceTimer) clearTimeout(searchInputDebounceTimer);
        searchInputDebounceTimer = setTimeout(() => {
            renderSearchEquipDropdown(rawValue);
            renderLabeledPlacesList(true);
            restoreMapFloatingUiIfNoPopup();
        }, 140);
    }

    function onSearchEquipKeyDown(e) {
        if (e.key === 'Escape') hideSearchEquipDropdown();
        else if (e.key === 'Enter') { e.preventDefault(); hideSearchEquipDropdown(); focusMapOnSearchMatch(); }
    }

    function clearSearchEquipInput() {
        const inp = document.getElementById('searchLabeledPinInput');
        if (inp) {
            inp.value = '';
            delete inp.dataset.selectedPinId;
        }
        hideSearchEquipDropdown();
        renderLabeledPlacesList(true);
        restoreMapFloatingUiIfNoPopup();
    }

    function renderSearchEquipDropdown(rawVal) {
        const dd = document.getElementById('searchEquipDropdown');
        if (!dd) return;
        const kw = String(rawVal || '').trim().toLowerCase();
        const visible = filterBranchPinsByActiveFeeder(labeledPlaces.filter(canCurrentUserSeeEquipPin)).filter(p => currentPinColorFilter === 'all' || getEffectivePinColorKey(p) === currentPinColorFilter);
        if (!kw || visible.length === 0) { dd.classList.add('hidden'); dd.innerHTML = ''; return; }

        const startCoord = (window.isGpsTrackingEnabled && window.lastKnownTechCoords) ? window.lastKnownTechCoords : null;
        const matched = visible.map(p => {
            if (!matchesPinSearchKeyword(p, kw, visible)) return null;
            const nm = String(p.name || '').toLowerCase();
            const scId = String(p.scadaNode?.id || '').toLowerCase();
            const scFd = String(p.scadaNode?.fd || '').toLowerCase();
            const selfTag = derivePinSelfShortCodeScada(p.id, visible).toLowerCase();
            const roadKm = startCoord ? Math.max(0.1, calcHaversineKm(startCoord.lat, startCoord.lon, p.lat, p.lon) * 1.35) : null;
            const score = (scId === kw || `#${selfTag}` === kw || `${nm}#${selfTag}` === kw || nm.startsWith(kw) || scId.startsWith(kw)) ? 1 : ((nm.includes(kw) || scId.includes(kw) || scFd.includes(kw)) ? 2 : 3);
            return { ...p, roadKm, score };
        }).filter(Boolean).sort((a, b) => (a.score - b.score) || ((a.roadKm !== null && b.roadKm !== null) ? (a.roadKm - b.roadKm) : String(a.name || '').localeCompare(String(b.name || ''), 'th'))).slice(0, 12);

        if (matched.length === 0) {
            dd.innerHTML = `<div class="px-3.5 py-2.5 text-xs text-slate-400 text-center">ไม่พบรหัสหรือเลข SCADA ID ที่ตรงกับ "${escapeHtmlStr(rawVal)}"</div>`;
        } else {
            dd.innerHTML = matched.map(it => {
                const th = getPinColorTheme(getEffectivePinColorKey(it));
                const safeId = escScadaJsAttr(it.id);
                const nd = it.scadaNode || {};
                const pubNodeId = getPublicEquipNodeIdScada(it, visible);
                const idBadge = pubNodeId ? `<span class="bg-slate-800 text-amber-300 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ml-1">ID ${highlightKeywordHtml(pubNodeId, kw)}</span>` : '';
                const dispFd = isPinTTap(it, visible) ? (resolveLiveTapReceivingFeederScada(it, cachedTopology?.nodeStates?.get(it.id), visible) || nd.fd) : nd.fd;
                const fdBadge = dispFd ? `<span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded ml-1">${highlightKeywordHtml(dispFd, kw)}</span>` : '';
                const grpBadge = isAdminGlobalScope() ? `<span class="bg-indigo-50 text-indigo-800 border border-indigo-200 text-[9.5px] font-bold px-1.5 py-0.5 rounded ml-1">${escapeHtmlStr(getPinOwnerGroup(it))}</span>` : '';
                const lotoBadge = isPinLotoLocked(it) ? '<span class="bg-red-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded ml-1">🔒 ห้ามสับ</span>' : '';
                return `<button type="button" onclick="selectSearchEquipSuggestion('${safeId}')" class="w-full text-left px-3.5 py-2.5 hover:bg-teal-50/90 transition block"><div class="text-xs sm:text-sm font-bold text-slate-800 break-words">${th.dot} ⚡ ${highlightKeywordHtml(it.name, kw)}${idBadge}${fdBadge}${grpBadge}${lotoBadge}</div>${it.note ? `<div class="text-[11px] text-slate-500 break-words mt-0.5">📝 ${highlightKeywordHtml(it.note, kw)}</div>` : ''}</button>`;
            }).join('');
        }
        dd.classList.remove('hidden');
    }

    function selectSearchEquipSuggestion(placeId) {
        const target = labeledPlaces.find(p => p.id === placeId && canCurrentUserSeeEquipPin(p));
        if (!target) return;
        const pubNodeId = getPublicEquipNodeIdScada(target, labeledPlaces);
        const inp = document.getElementById('searchLabeledPinInput');
        if (inp) {
            inp.value = pubNodeId || target.name;
            inp.dataset.selectedPinId = target.id;
        }
        hideSearchEquipDropdown();
        renderLabeledPlacesList(true);
        focusSinglePinOnMap(target.id);
        showToast(`🎯 เลือกอุปกรณ์: ${target.name}${pubNodeId ? ` [${pubNodeId}]` : ''}`);
    }

    function buildEquipPinShareText(place) {
        const lat = Number(place.lat).toFixed(6), lon = Number(place.lon).toFixed(6);
        const th = getPinColorTheme(getEffectivePinColorKey(place));
        const nd = place.scadaNode || {};
        const pubNodeId = getPublicEquipNodeIdScada(place, labeledPlaces);
        const dispFd = isPinTTap(place, labeledPlaces) ? (resolveLiveTapReceivingFeederScada(place, cachedTopology?.nodeStates?.get(place.id), labeledPlaces) || nd.fd) : nd.fd;
        const scMeta = [pubNodeId ? `ID ${pubNodeId}` : '', dispFd ? `วงจร ${dispFd}` : ''].filter(Boolean).join(' • ');
        const dueIso = normalizeDueDateIso(place.dueDate);
        const lines = [`${th.dot} ⚡ พิกัดอุปกรณ์ไฟฟ้า (${getPinOwnerGroup(place)})`, `🏷️ ป้ายชื่อ/รหัส : ${place.name}${scMeta ? ` [${scMeta}]` : ''}`];
        if (isPinLotoLocked(place)) lines.push(`🔒 ป้ายล็อกห้ามสับ : ${nd.loto}`);
        if (place.note && String(place.note).trim()) lines.push(`📝 รายละเอียด : ${place.note}`);
        if (dueIso) lines.push(`⏰ กำหนดการ : ${formatThaiDateShort(dueIso)}`);
        lines.push(`📍 พิกัด : ${lat}, ${lon}`, `🗺️ แผนที่นำทาง : https://www.google.com/maps?q=${lat},${lon}`);
        return lines.join('\n');
    }

    function copyEquipPinToClipboard(placeId) {
        const p = labeledPlaces.find(x => x.id === placeId && canCurrentUserSeeEquipPin(x));
        if (p) copyTechText(buildEquipPinShareText(p), `📋 คัดลอกข้อมูล "${p.name}" แล้ว!`);
    }

    function shareEquipPinToLine(placeId) {
        const p = labeledPlaces.find(x => x.id === placeId && canCurrentUserSeeEquipPin(x));
        if (!p) return;
        const txt = buildEquipPinShareText(p);
        copyTechText(txt, `💬 คัดลอกและกำลังเปิด LINE เพื่อแชร์ "${p.name}"...`);
        openScadaLineShareSafe(txt);
    }
    function copyActiveNavPinToClipboard() { if (activeMapNav?.placeId) copyEquipPinToClipboard(activeMapNav.placeId); }
    function shareActiveNavPinToLine() { if (activeMapNav?.placeId) shareEquipPinToLine(activeMapNav.placeId); }

    // ========================================================================
    // 6. หน้าต่างเพิ่ม/แก้ไข/ลบหมุด (แยกสีหมุดออกจากสีสายไฟ 100% + นิรภัย 40 กฟส.)
    // ========================================================================
    function selectModalPinColor(colorKey) {
        const th = getPinColorTheme(colorKey);
        const inp = document.getElementById('equipPinColorInput');
        if (inp) inp.value = th.key;
        equipModalColorTouched = true;
        ALL_PIN_COLOR_KEYS.forEach(k => {
            const btn = document.getElementById('pinColorBtn-' + k);
            if (!btn) return;
            btn.className = k === th.key
                ? `py-2 px-1.5 rounded-xl border-2 font-extrabold text-[11px] flex flex-col items-center gap-1 transition ${PIN_COLOR_THEMES[k].activeBtnClass}`
                : 'py-2 px-1.5 rounded-xl border-2 border-slate-200 bg-white text-slate-500 hover:bg-slate-50 font-semibold text-[11px] flex flex-col items-center gap-1 transition opacity-75';
        });
    }

    async function quickChangeSinglePinColor(placeId, colorKey) {
        if (!guardRealScadaEdit()) return;
        loadStoredLabeledPlaces();
        const idx = labeledPlaces.findIndex(p => p.id === placeId && canCurrentUserSeeEquipPin(p));
        if (idx === -1) return;

        const targetPin = labeledPlaces[idx];
        const pinGrp = getPinOwnerGroup(targetPin);
        const th = getPinColorTheme(colorKey), newHex = PIN_KEY_TO_HEX[th.key] || '#10b981';
        const dueIso = normalizeDueDateIso(targetPin.dueDate);
        const isAlreadyDue = Boolean(dueIso && getTodayLocalIso() >= dueIso);
        const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        const updIso = nextPinUpdatedIso(targetPin, 100);

        labeledPlaces[idx] = {
            ...targetPin,
            ownerGroup: pinGrp,
            pinColor: th.key,
            dueDate: isAlreadyDue ? undefined : (dueIso || undefined),
            dueColor: isAlreadyDue ? undefined : targetPin.dueColor,
            ...(targetPin.scadaNode ? { scadaNode: { ...targetPin.scadaNode, col: newHex } } : {}),
            updatedBy: curUser,
            updatedAt: updIso
        };
        await saveLabeledPlaces(true, [pinGrp]);
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        restoreMapFloatingUiIfNoPopup();
        showToast(`${th.dot} เปลี่ยนสีหมุด "${labeledPlaces[idx].name}" เป็น${th.name}แล้ว (ไม่กระทบสีสายไฟ)`);
    }

    function bulkChangeAllPinsColor(colorKey) {
        if (!isCurrentUserAdmin()) return showCustomAlert('⛔ เฉพาะแอดมินเท่านั้นที่เปลี่ยนสีหมุดทั้งหมดพร้อมกันได้', '🔒 จำกัดสิทธิ์เฉพาะ Admin');
        if (!guardRealScadaEdit()) return;
        if (!requireScadaTargetBranchForAdmin('เปลี่ยนสีหมุดทั้งหมดพร้อมกัน')) return;

        loadStoredLabeledPlaces();
        const targetGrp = getActiveEquipUserGroup();
        const visible = labeledPlaces.filter(p => canCurrentUserSeeEquipPin(p) && getPinOwnerGroup(p) === targetGrp);
        if (visible.length === 0) return showToast(`⚠️ ยังไม่มีหมุดอุปกรณ์ไฟฟ้าในสาขา ${targetGrp}`);

        const th = getPinColorTheme(colorKey), newHex = PIN_KEY_TO_HEX[th.key] || '#10b981';
        showCustomConfirm(`👑 ยืนยันการเปลี่ยนสีหมุดทั้งหมดของสาขา "${targetGrp}" (${visible.length} จุด) เป็น "${th.dot} ${th.name}" หรือไม่?\n(เปลี่ยนเฉพาะสีหมุด ไม่กระทบสีเส้นสายไฟ)`, async function () {
            const todayIso = getTodayLocalIso(), curUser = (localStorage.getItem('elec_app_current_user') || 'admin').trim();
            labeledPlaces = labeledPlaces.map(p => {
                if (!canCurrentUserSeeEquipPin(p) || getPinOwnerGroup(p) !== targetGrp) return p;
                const dueIso = normalizeDueDateIso(p.dueDate);
                const dueDone = Boolean(dueIso && todayIso >= dueIso);
                const copy = { ...p, ownerGroup: targetGrp, pinColor: th.key, dueDate: dueDone ? undefined : (dueIso || undefined), dueColor: dueDone ? undefined : p.dueColor, updatedBy: curUser, updatedAt: nextPinUpdatedIso(p, 100) };
                if (copy.scadaNode) copy.scadaNode = { ...copy.scadaNode, col: newHex };
                return copy;
            });
            if (currentPinColorFilter !== 'all' && currentPinColorFilter !== th.key) currentPinColorFilter = th.key;
            await saveLabeledPlaces(true, [targetGrp]);
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
            restoreMapFloatingUiIfNoPopup();
            showToast(`👑 เปลี่ยนสีหมุดสาขา ${targetGrp} (${visible.length} จุด) เป็น${th.name}เรียบร้อยแล้ว!`);
        }, '👑 ยืนยันการเปลี่ยนสีหมุดทั้งสาขา');
    }

    function normalizeThaiLatLon(valA, valB) {
        const a = parseFloat(valA), b = parseFloat(valB);
        if (isNaN(a) || isNaN(b)) return null;
        if (a >= 95.5 && a <= 107.5 && b >= 4.5 && b <= 22.5) return { lat: b, lon: a };
        if (a >= 4.5 && a <= 22.5 && b >= 95.5 && b <= 107.5) return { lat: a, lon: b };
        return null;
    }

    function parseCoordsFromEquipString(rawStr) {
        if (!rawStr || isCorruptedBinaryOrPdfPinText(rawStr)) return null;
        const dp = typeof deepParseCoords === 'function'
            ? deepParseCoords(rawStr, false)
            : (typeof Core?.deepParseCoords === 'function' ? Core.deepParseCoords(rawStr, false) : null);
        if (dp) return normalizeThaiLatLon(dp.lat, dp.lon);
        const nums = String(rawStr).match(/-?\d+\.\d+/g);
        return (nums && nums.length >= 2) ? normalizeThaiLatLon(nums[0], nums[1]) : null;
    }

    function parseScadaMapCoordDirect(rawStr) {
        if (!rawStr || isCorruptedBinaryOrPdfPinText(rawStr)) return null;
        let s = String(rawStr).trim();
        if (!s) return null;
        try { s = decodeURIComponent(s); } catch (e) {}

        const dms = s.match(/(\d{1,2})\s*(?:°|deg|\s)\s*(\d{1,2})\s*(?:['′’]|\s)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]?\s*)([NSns])\s*[,;/\s]+\s*(\d{1,3})\s*(?:°|deg|\s)\s*(\d{1,2})\s*(?:['′’]|\s)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]?\s*)([EWew])/);
        if (dms) {
            const la = (Number(dms[1]) + Number(dms[2]) / 60 + Number(dms[3]) / 3600) * (/s/i.test(dms[4]) ? -1 : 1);
            const lo = (Number(dms[5]) + Number(dms[6]) / 60 + Number(dms[7]) / 3600) * (/w/i.test(dms[8]) ? -1 : 1);
            const normDms = normalizeThaiLatLon(Number(la.toFixed(6)), Number(lo.toFixed(6)))
                || ((Math.abs(la) <= 90 && Math.abs(lo) <= 180) ? { lat: Number(la.toFixed(6)), lon: Number(lo.toFixed(6)) } : null);
            return normDms ? { lat: normDms.lat, lon: normDms.lon, source: 'dms' } : null;
        }

        const urlMatch = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/i)
            || s.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/i)
            || s.match(/[?&](?:q|ll|destination|query|center|daddr|sll)=(-?\d+\.\d+)\s*[,+\s]\s*\+?(-?\d+\.\d+)/i)
            || s.match(/\/(?:place|dir|search)\/(?:[^/]*\/)?(-?\d{1,3}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/i)
            || s.match(/@(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/)
            || s.match(/geo:\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/i);
        if (urlMatch) {
            const isLonFirst = /!2d/i.test(urlMatch[0]) && !/!3d(-?\d+\.\d+)!4d/i.test(urlMatch[0]);
            const rawA = isLonFirst ? parseFloat(urlMatch[2]) : parseFloat(urlMatch[1]);
            const rawB = isLonFirst ? parseFloat(urlMatch[1]) : parseFloat(urlMatch[2]);
            const th = normalizeThaiLatLon(rawA, rawB);
            if (th) return { lat: Number(th.lat.toFixed(6)), lon: Number(th.lon.toFixed(6)), source: 'url' };
            if (Math.abs(rawA) <= 90 && Math.abs(rawB) <= 180) return { lat: Number(rawA.toFixed(6)), lon: Number(rawB.toFixed(6)), source: 'url' };
        }

        const fromEquip = parseCoordsFromEquipString(s);
        if (fromEquip) return { lat: Number(fromEquip.lat.toFixed(6)), lon: Number(fromEquip.lon.toFixed(6)), source: 'coord' };

        const spacePair = s.match(/(?:^|[^\d.])(-?\d{1,3}\.\d{3,})\s*(?:[,;/|\s]+)\s*\+?(-?\d{1,3}\.\d{3,})(?:$|[^\d.])/);
        if (spacePair) {
            const rawA = parseFloat(spacePair[1]), rawB = parseFloat(spacePair[2]);
            const th = normalizeThaiLatLon(rawA, rawB);
            if (th) return { lat: Number(th.lat.toFixed(6)), lon: Number(th.lon.toFixed(6)), source: 'coord' };
            if (Math.abs(rawA) <= 90 && Math.abs(rawB) <= 180) return { lat: Number(rawA.toFixed(6)), lon: Number(rawB.toFixed(6)), source: 'coord' };
        }
        return null;
    }

    async function parseOrResolveScadaMapCoordInput(rawInput, customResolverFn = null) {
        const raw = String(rawInput || '').trim();
        if (!raw) return null;
        const direct = parseScadaMapCoordDirect(raw);
        if (direct) return { ok: true, ...direct, convertedFromLink: /^https?:\/\/|maps\.|goo\.gl/i.test(raw) || direct.source === 'url' };

        const shortM = raw.match(/(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\/[A-Za-z0-9_-]+(?:\?[^\s"']*)?/i)
            || raw.match(/https?:\/\/(?:www\.)?google\.[a-z.]+\/maps[^\s"']*/i);
        if (!shortM) return null;
        const linkUrl = /^https?:\/\//i.test(shortM[0]) ? shortM[0] : `https://${shortM[0]}`;

        if (typeof customResolverFn === 'function') {
            const customRes = await customResolverFn(linkUrl);
            if (customRes?.lat != null && customRes?.lon != null) {
                return { ok: true, lat: Number(Number(customRes.lat).toFixed(6)), lon: Number(Number(customRes.lon).toFixed(6)), source: 'resolved', convertedFromLink: true };
            }
            const parsedCustom = typeof customRes === 'string' ? parseScadaMapCoordDirect(customRes) : null;
            if (parsedCustom) return { ok: true, ...parsedCustom, convertedFromLink: true };
        }

        if (typeof fetch === 'function') {
            try {
                const apiRes = await fetch(`/api/resolve-map-url?url=${encodeURIComponent(linkUrl)}`);
                if (apiRes.ok) {
                    const data = await apiRes.json();
                    const fromResolved = parseScadaMapCoordDirect(data?.resolvedUrl || data?.finalUrl || '') || parseScadaMapCoordDirect(data?.html || '');
                    if (fromResolved) return { ok: true, ...fromResolved, convertedFromLink: true };
                }
            } catch (e) {}
        }

        if (typeof Core?.resolveGoogleShortLinkUniversal === 'function') {
            try {
                const uni = await Core.resolveGoogleShortLinkUniversal(linkUrl);
                if (uni?.lat != null && uni?.lon != null) {
                    const norm = normalizeThaiLatLon(uni.lat, uni.lon) || { lat: Number(uni.lat), lon: Number(uni.lon) };
                    return { ok: true, lat: Number(norm.lat.toFixed(6)), lon: Number(norm.lon.toFixed(6)), source: 'resolved', convertedFromLink: true };
                }
            } catch (e) {}
        }
        return null;
    }

    function setScadaCoordSearchStatusUI(text, tone = 'ok') {
        const el = document.getElementById('scadaCoordSearchStatus');
        if (!el) return;
        if (!text) {
            el.textContent = '';
            el.classList.add('hidden');
            return;
        }
        el.textContent = text;
        el.classList.remove('hidden');
        el.className = tone === 'err'
            ? 'text-[10.5px] font-bold px-2 py-0.5 rounded-lg bg-rose-950/90 border border-rose-400/60 text-rose-200 tabular-nums'
            : (tone === 'wait'
                ? 'text-[10.5px] font-bold px-2 py-0.5 rounded-lg bg-amber-950/90 border border-amber-400/60 text-amber-200 tabular-nums'
                : 'text-[10.5px] font-bold px-2 py-0.5 rounded-lg bg-emerald-950/90 border border-emerald-400/60 text-emerald-200 tabular-nums');
    }

    function clearScadaMapCoordSearch(keepInputText = false) {
        if (!keepInputText) scadaCoordSearchReqSeq++;
        if (scadaCoordSearchMarker && leafletMap) {
            try { leafletMap.removeLayer(scadaCoordSearchMarker); } catch (e) {}
        }
        scadaCoordSearchMarker = null;
        if (!keepInputText) {
            const inp = document.getElementById('scadaMapCoordSearchInput');
            if (inp) inp.value = '';
            document.getElementById('btnScadaCoordSearchClear')?.classList.add('hidden');
            setScadaCoordSearchStatusUI('');
        }
    }

    async function copyScadaSearchedCoord(lat, lon) {
        const coordTxt = `${Number(lat).toFixed(6)}, ${Number(lon).toFixed(6)}`;
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(coordTxt);
            showToast(`📋 คัดลอกพิกัด ${coordTxt} แล้ว`);
        } catch (e) {
            showToast(`📍 พิกัด: ${coordTxt}`);
        }
    }

    function openEquipPinModalFromCoordSearch(lat, lon) {
        if (isAnyEditModeActive()) {
            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (moveState.active) toggleScadaWireMoveMode(false);
            if (pinMoveState.active) toggleScadaPinMoveMode(false);
            if (cutDdeState.active) toggleScadaCutDdeMode(false);
        }
        leafletMap?.closePopup();
        openEquipPinModal(null, Number(lat), Number(lon));
    }

    async function searchCoordOnScadaMap(rawOverride = null, customResolverFn = null) {
        const reqSeq = ++scadaCoordSearchReqSeq;
        const inp = document.getElementById('scadaMapCoordSearchInput');
        const raw = String(rawOverride != null ? rawOverride : (inp?.value || '')).trim();
        document.getElementById('btnScadaCoordSearchClear')?.classList.toggle('hidden', !raw);
        if (!raw) {
            setScadaCoordSearchStatusUI('⚠️ กรุณาวางพิกัด หรือลิงก์ Google Maps', 'err');
            inp?.focus();
            return null;
        }
        const looksLikeShortLink = (typeof customResolverFn === 'function' || /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)/i.test(raw)) && !parseScadaMapCoordDirect(raw);
        const goBtn = document.getElementById('btnScadaCoordSearchGo');
        if (looksLikeShortLink) {
            setScadaCoordSearchStatusUI('⏳ กำลังแปลงลิงก์แผนที่เป็นพิกัด...', 'wait');
            if (goBtn) { goBtn.disabled = true; goBtn.textContent = '⏳ แปลงลิงก์...'; }
        }
        let parsed = null;
        try {
            parsed = await parseOrResolveScadaMapCoordInput(raw, customResolverFn);
        } finally {
            if (reqSeq === scadaCoordSearchReqSeq && goBtn) {
                goBtn.disabled = false;
                goBtn.textContent = '🔍 ไปที่พิกัด / แปลงลิงก์';
            }
        }
        if (reqSeq !== scadaCoordSearchReqSeq) return null;
        if (!parsed || !Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lon)) {
            setScadaCoordSearchStatusUI('❌ ไม่พบพิกัดในข้อความ/ลิงก์นี้', 'err');
            showToast('⚠️ ไม่สามารถแปลงพิกัดได้ กรุณาตรวจสอบรูปแบบพิกัดหรือลิงก์แผนที่');
            return null;
        }

        const formatted = `${parsed.lat.toFixed(6)}, ${parsed.lon.toFixed(6)}`;
        if (inp) {
            inp.title = parsed.convertedFromLink ? `แปลงจากลิงก์: ${raw}` : formatted;
            inp.value = formatted;
        }
        document.getElementById('btnScadaCoordSearchClear')?.classList.remove('hidden');
        setScadaCoordSearchStatusUI(parsed.convertedFromLink ? `✅ แปลงลิงก์: ${formatted}` : `📍 พิกัด: ${formatted}`, 'ok');

        if (!leafletMap) initLabeledLeafletMap();
        if (leafletMap && typeof L !== 'undefined') {
            clearScadaMapCoordSearch(true);
            const targetZoom = Math.max(leafletMap.getZoom?.() || 15, 17);
            leafletMap.invalidateSize?.({ pan: false, animate: false });
            leafletMap.setView([parsed.lat, parsed.lon], targetZoom, { animate: true });
            const canAddPin = canCurrentUserEditScada() && !simState.active;
            const popHtml = `<div style="font-family:'Prompt',sans-serif;min-width:215px;" class="space-y-1.5 text-xs">` +
                `<div class="font-extrabold text-emerald-800 flex items-center justify-between gap-1"><span>🎯 พิกัดที่ค้นหา${parsed.convertedFromLink ? ' (แปลงจากลิงก์)' : ''}</span></div>` +
                `<div class="px-2 py-1.5 rounded-lg bg-slate-900 text-emerald-300 font-mono font-extrabold text-[11.5px] text-center select-all">${escapeHtmlStr(formatted)}</div>` +
                `<div class="grid grid-cols-2 gap-1 pt-0.5">` +
                (canAddPin ? `<button type="button" onclick="openEquipPinModalFromCoordSearch(${parsed.lat}, ${parsed.lon})" class="col-span-2 bg-teal-600 hover:bg-teal-700 text-white py-1.5 px-2 rounded-lg font-extrabold text-[10.5px] shadow-sm">➕ ปักหมุดอุปกรณ์จุดนี้</button>` : '') +
                `<button type="button" onclick="copyScadaSearchedCoord(${parsed.lat}, ${parsed.lon})" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 py-1 px-2 rounded-lg font-bold text-[10px]">📋 คัดลอกพิกัด</button>` +
                `<button type="button" onclick="clearScadaMapCoordSearch(false)" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 py-1 px-2 rounded-lg font-bold text-[10px]">✖ ล้างหมุดค้นหา</button>` +
                `</div></div>`;
            const targetIcon = L.divIcon({
                className: '',
                html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;"><div style="position:absolute;inset:0;border-radius:9999px;border:2.5px dashed #10b981;background:rgba(16,185,129,0.18);animation:scadaPinSelectPulse 1.3s infinite ease-in-out;"></div><div style="width:16px;height:16px;border-radius:9999px;background:#e11d48;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.5);"></div></div>`,
                iconSize: [32, 32],
                iconAnchor: [16, 16],
                popupAnchor: [0, -14]
            });
            scadaCoordSearchMarker = L.marker([parsed.lat, parsed.lon], { icon: targetIcon, zIndexOffset: 1200 })
                .addTo(leafletMap)
                .bindPopup(popHtml, { maxWidth: 280, autoPanPaddingTopLeft: [16, 65] });
            scadaCoordSearchMarker.openPopup();
        }
        return parsed;
    }

    function onScadaMapCoordSearchKeyDown(ev) {
        if (!ev) return;
        if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            searchCoordOnScadaMap();
        } else if (ev.key === 'Escape') {
            ev.preventDefault();
            clearScadaMapCoordSearch(false);
        }
    }

    function onScadaMapCoordSearchPaste() {
        setTimeout(() => {
            const val = String(document.getElementById('scadaMapCoordSearchInput')?.value || '').trim();
            document.getElementById('btnScadaCoordSearchClear')?.classList.toggle('hidden', !val);
            if (!val) return;
            if (/^https?:\/\/|maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps/i.test(val) || parseScadaMapCoordDirect(val)) {
                searchCoordOnScadaMap(val);
            }
        }, 45);
    }

    function openEquipPinModal(pinId = null, presetLat = null, presetLon = null) {
        if ((scadaSettings.drawActive || moveState.active || pinMoveState.active || cutDdeState.active) && !pinId && presetLat != null) {
            clearTempLongPressMarker();
            return showToast('⚠️ กรุณากดปุ่ม "✅ เสร็จสิ้น" ออกจากโหมดแก้ไขผังก่อนปักหมุดใหม่');
        }
        if (!guardRealScadaEdit()) return;
        if (!pinId && !requireScadaTargetBranchForAdmin('ปักหมุดอุปกรณ์ไฟฟ้าใหม่')) return;

        loadStoredLabeledPlaces();
        let target = null;
        if (pinId) {
            target = labeledPlaces.find(p => p.id === pinId);
            if (!target) { clearTempLongPressMarker(); return showToast('⚠️ ไม่พบข้อมูลหมุดอุปกรณ์นี้'); }
        }

        equipModalSessionSeq++;
        isSavingEquipPin = false;
        editingEquipPinId = pinId;
        const modal = document.getElementById('equipPinModal');
        if (!modal) return;
        document.getElementById('mapFloatingActionBtns')?.classList.add('hidden');
        leafletMap?.closePopup();

        const saveBtn = document.getElementById('saveEquipPinSubmitBtn');
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '💾 บันทึกข้อมูล'; }
        const hint = document.getElementById('equipShortLinkStatus');
        if (hint) { hint.textContent = 'รองรับทั้งพิกัดตัวเลข ลิงก์เต็ม และลิงก์สั้น maps.app.goo.gl'; hint.className = 'text-[10px] text-slate-400 mt-1'; }

        const myGroup = getActiveEquipUserGroup();
        const hasPreset = (presetLat != null && presetLon != null && !isNaN(parseFloat(presetLat)) && !isNaN(parseFloat(presetLon)));
        const delBtn = document.getElementById('deleteEquipPinInModalBtn');

        if (target) {
            clearTempLongPressMarker();
            document.getElementById('equipPinModalTitle').innerHTML = '✏️ แก้ไขป้ายกำกับ / อุปกรณ์ไฟฟ้า';
            document.getElementById('equipModalGroupBadge').textContent = getPinOwnerGroup(target) || myGroup;
            document.getElementById('equipCodeNameInput').value = target.name || '';
            document.getElementById('equipCoordInput').value = `${Number(target.lat).toFixed(6)}, ${Number(target.lon).toFixed(6)}`;
            document.getElementById('equipNoteInput').value = target.note || '';
            document.getElementById('equipDueDateInput').value = normalizeDueDateIso(target.dueDate) || '';
            document.getElementById('equipDueColorInput').value = target.dueColor || 'red';
            selectModalPinColor(target.pinColor || 'green');
            equipModalColorTouched = false;
            delBtn?.classList.remove('hidden'); delBtn?.classList.add('inline-flex');
        } else {
            if (!hasPreset) clearTempLongPressMarker();
            document.getElementById('equipPinModalTitle').innerHTML = hasPreset ? '📍 ปักหมุดอุปกรณ์ไฟฟ้า (จากจุดที่กดค้าง)' : '➕ เพิ่มป้ายกำกับ / อุปกรณ์ไฟฟ้า';
            document.getElementById('equipModalGroupBadge').textContent = myGroup;
            document.getElementById('equipCodeNameInput').value = '';
            document.getElementById('equipCoordInput').value = hasPreset
                ? `${parseFloat(presetLat).toFixed(6)}, ${parseFloat(presetLon).toFixed(6)}`
                : (window.lastKnownTechCoords ? `${window.lastKnownTechCoords.lat.toFixed(6)}, ${window.lastKnownTechCoords.lon.toFixed(6)}` : '');
            document.getElementById('equipNoteInput').value = '';
            document.getElementById('equipDueDateInput').value = '';
            document.getElementById('equipDueColorInput').value = 'red';
            selectModalPinColor(currentPinColorFilter !== 'all' ? currentPinColorFilter : 'green');
            equipModalColorTouched = false;
            delBtn?.classList.add('hidden'); delBtn?.classList.remove('inline-flex');
        }

        if (hasPreset) { modal.style.pointerEvents = 'none'; setTimeout(() => { modal.style.pointerEvents = ''; }, 350); }
        modal.classList.remove('hidden');
        setTimeout(() => document.getElementById('equipCodeNameInput')?.focus(), 120);
    }

    function closeEquipPinModal() {
        equipModalSessionSeq++;
        isSavingEquipPin = false;
        equipModalColorTouched = false;
        const saveBtn = document.getElementById('saveEquipPinSubmitBtn');
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '💾 บันทึกข้อมูล'; }
        clearTempLongPressMarker();
        document.getElementById('equipPinModal')?.classList.add('hidden');
        document.getElementById('mapFloatingActionBtns')?.classList.remove('hidden');
        editingEquipPinId = null;
        restoreMapFloatingUiIfNoPopup();
    }

    function fillEquipCurrentGps() {
        const coordInput = document.getElementById('equipCoordInput');
        if (!navigator.geolocation) return showToast('⚠️ เบราว์เซอร์ไม่รองรับ GPS');
        showToast('⏳ กำลังดึงพิกัดมือถือปัจจุบัน...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude.toFixed(6), lon = pos.coords.longitude.toFixed(6);
                if (typeof window.recordCurrentTechGpsLocation === 'function') window.recordCurrentTechGpsLocation(pos.coords.latitude, pos.coords.longitude);
                if (coordInput) coordInput.value = `${lat}, ${lon}`;
                showToast(`📍 ดึงพิกัดสำเร็จ (${lat}, ${lon})`);
            },
            () => {
                if (window.lastKnownTechCoords && coordInput) {
                    coordInput.value = `${window.lastKnownTechCoords.lat.toFixed(6)}, ${window.lastKnownTechCoords.lon.toFixed(6)}`;
                    showToast('📍 ใช้พิกัดล่าสุดของเครื่อง');
                } else showToast('❌ ไม่สามารถดึงพิกัดได้ กรุณาเปิด Location ในมือถือ');
            },
            { enableHighAccuracy: true, timeout: 8000 }
        );
    }

    async function saveEquipPinModal() {
        if (isSavingEquipPin || !guardRealScadaEdit()) return;
        const codeName = (document.getElementById('equipCodeNameInput')?.value || '').trim();
        const rawCoord = (document.getElementById('equipCoordInput')?.value || '').trim();
        const note = (document.getElementById('equipNoteInput')?.value || '').trim();
        const pinColor = (document.getElementById('equipPinColorInput')?.value || 'green').trim();
        const dueDate = normalizeDueDateIso(document.getElementById('equipDueDateInput')?.value || '');
        const dueColor = (document.getElementById('equipDueColorInput')?.value || 'red').trim();
        const saveBtn = document.getElementById('saveEquipPinSubmitBtn');

        if (!codeName) return showToast("⚠️ กรุณากรอก 'ชื่อรหัส' หรือชื่ออุปกรณ์ไฟฟ้า");
        if (!rawCoord) return showToast("⚠️ กรุณากรอก 'พิกัด' หรือวาง 'ลิงก์ GPS'");
        if (!editingEquipPinId && !requireScadaTargetBranchForAdmin('บันทึกหมุดอุปกรณ์ไฟฟ้าใหม่')) return;

        const mySession = equipModalSessionSeq;
        const targetEditId = editingEquipPinId;
        const didTouchColor = equipModalColorTouched;
        isSavingEquipPin = true;

        try {
            let pair = parseCoordsFromEquipString(rawCoord);
            if (!pair && /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(rawCoord)) {
                if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '⏳ กำลังคลายลิงก์สั้น...'; }
                try {
                    const resolved = await resolveGoogleShortLinkUniversal(rawCoord);
                    if (resolved) pair = normalizeThaiLatLon(resolved.lat, resolved.lon);
                } catch (e) {}
                const modalEl = document.getElementById('equipPinModal');
                if (mySession !== equipModalSessionSeq || !modalEl || modalEl.classList.contains('hidden')) return;
            }
            if (!pair) return showToast('❌ รูปแบบพิกัดหรือลิงก์ GPS ไม่ถูกต้อง');

            loadStoredLabeledPlaces();
            const myGroup = getActiveEquipUserGroup(), curUser = (localStorage.getItem('elec_app_current_user') || '').trim();

            if (targetEditId) {
                const idx = labeledPlaces.findIndex(p => p.id === targetEditId);
                if (idx !== -1) {
                    const prevPin = labeledPlaces[idx];
                    const pinGrp = getPinOwnerGroup(prevPin) || myGroup;
                    const prevDueIso = normalizeDueDateIso(prevPin.dueDate);
                    const wasAlreadyDue = Boolean(prevDueIso && getTodayLocalIso() >= prevDueIso);
                    const clearExpiredDueOnRecolor = Boolean(didTouchColor && wasAlreadyDue && dueDate === prevDueIso);
                    const effectiveDueDate = clearExpiredDueOnRecolor ? '' : dueDate;
                    const shouldSyncNodeCol = Boolean(didTouchColor || pinColor !== prevPin.pinColor);
                    const updIso = nextPinUpdatedIso(prevPin, 100);
                    const nextNode = prevPin.scadaNode
                        ? { ...prevPin.scadaNode, ...(shouldSyncNodeCol && PIN_KEY_TO_HEX[pinColor] ? { col: PIN_KEY_TO_HEX[pinColor] } : {}) }
                        : undefined;
                    labeledPlaces[idx] = compactEquipPinForStorage({
                        ...prevPin,
                        name: codeName, note, lat: pair.lat, lon: pair.lon, pinColor,
                        dueDate: effectiveDueDate || undefined, dueColor: effectiveDueDate ? dueColor : undefined,
                        ...(nextNode ? { scadaNode: nextNode } : {}),
                        ownerGroup: pinGrp,
                        updatedBy: curUser, updatedAt: updIso
                    });
                    await saveLabeledPlaces(true, [pinGrp]);
                    closeEquipPinModal();
                    renderLabeledPlacesList(true);
                    scheduleUnifiedScadaRefresh();
                    focusSinglePinOnMap(targetEditId);
                    return showToast(`✅ แก้ไขข้อมูล "${codeName}" เรียบร้อยแล้ว`);
                }
            }

            const newPin = compactEquipPinForStorage({
                id: sanitizeEquipPinId(''),
                name: codeName, note, lat: pair.lat, lon: pair.lon, pinColor,
                dueDate: dueDate || undefined, dueColor: dueDate ? dueColor : undefined,
                ownerGroup: myGroup, ownerUser: curUser, updatedAt: nextPinUpdatedIso(null, 100)
            });
            labeledPlaces.unshift(newPin);
            await saveLabeledPlaces(true, [myGroup]);
            closeEquipPinModal();
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
            focusSinglePinOnMap(newPin.id);
            showToast(`✅ เพิ่ม "${codeName}" สำหรับกลุ่ม ${myGroup} เรียบร้อยแล้ว`);
        } finally {
            isSavingEquipPin = false;
            if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '💾 บันทึกข้อมูล'; }
        }
    }

    function executePinDeletionWithHeal(placeId, actionSourceNote, closeEditModalAfter = false) {
        if (placeId === '__unlock_write_quota__') { Core?.unlockCloudWrite?.(25000); return; }
        if (!guardRealScadaEdit()) return;
        loadStoredLabeledPlaces();
        const target = labeledPlaces.find(p => p.id === placeId && canCurrentUserSeeEquipPin(p));
        if (!target) return;

        const targetGrp = getPinOwnerGroup(target);
        const isTap = isPinTTap(target, labeledPlaces);
        const msg = isTap
            ? `ต้องการลบหมุดแทปสาย "${target.name}" (${targetGrp}) ใช่หรือไม่?\n(ระบบจะเชื่อมเส้นสายไฟหลักเข้าหากันคืนให้อัตโนมัติ)`
            : `ต้องการลบอุปกรณ์ "${target.name}" (${targetGrp}) ออกจากแผนที่ใช่หรือไม่?\n(เส้นสายไฟที่เชื่อมต่ออยู่จะถูกต่อกลับเข้าหากันอัตโนมัติ สายไม่หาย)`;

        showCustomConfirm(msg, async function () {
            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (cutDdeState.active) toggleScadaCutDdeMode(false);
            moveState.selectedRef = null;
            currentlyOpenEdgePopup = null;
            if (pinMoveState.selectedPinId === placeId) { pinMoveState.selectedPinId = null; renderSelectedPinRing(); updatePinMoveToolbarUI(); }
            if (currentlyOpenPopupPinId === placeId) currentlyOpenPopupPinId = null;
            leafletMap?.closePopup();
            const auditEntry = recordPinDeletionAuditLog(target, actionSourceNote);
            const prevUpdById = new Map(labeledPlaces.filter(Boolean).map(p => [p.id, p.updatedAt || '']));
            const healedCount = healTTapConnectionsInList(labeledPlaces, placeId);
            const cleanPlaceId = sanitizeEquipPinId(placeId);
            const createdRepTap = labeledPlaces.find(p => p && p._healedFromPinId && sanitizeEquipPinId(p._healedFromPinId) === cleanPlaceId);
            if (auditEntry && createdRepTap) {
                auditEntry.healedReplacementTapId = createdRepTap.id;
                safeLocalStorageSet(STORAGE_KEY_DELETED_AUDIT_LOGS, JSON.stringify(deletedEquipAuditLogs));
            }
            const touchedGroups = new Set([targetGrp]);
            labeledPlaces.forEach(p => {
                if (p && p.id !== placeId && prevUpdById.get(p.id) !== (p.updatedAt || '')) {
                    touchedGroups.add(getPinOwnerGroup(p));
                }
            });
            const delIso = nextPinUpdatedIso(target, 500);
            deletedLabeledMap[placeId] = delIso;
            deletedLabeledGroupMap[placeId] = targetGrp;
            if (Core?.ramIndex?.delPinsObj) Core.ramIndex.delPinsObj[placeId] = delIso;
            labeledPlaces = labeledPlaces.filter(p => p.id !== placeId);
            const autoFuseRes = window.PeaGridOpsCore?.syncAutoMainlineFusesForPins?.(labeledPlaces);
            if (autoFuseRes?.updatedPinIds?.length) {
                const shiftedIds = new Set(autoFuseRes.updatedPinIds.map(String));
                labeledPlaces.forEach(p => {
                    if (p?.id && shiftedIds.has(String(p.id))) {
                        p.updatedAt = nextPinUpdatedIso(p, 120);
                        touchedGroups.add(getPinOwnerGroup(p));
                    }
                });
            }
            scadaDataRevision++;
            if (activeMapNav?.placeId === placeId) stopLabeledPlaceNavigation(true);
            if (closeEditModalAfter) closeEquipPinModal();

            await saveLabeledPlaces(true, touchedGroups);
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
            restoreMapFloatingUiIfNoPopup();
            showToast(healedCount > 0 ? (isTap ? '🔗 ลบจุด T-Tap และเชื่อมเส้นสายไฟหลักคืนเรียบร้อยแล้ว!' : `🔗 ลบหมุด "${target.name}" และต่อสายไฟกลับเข้าหากันเรียบร้อยแล้ว!`) : `🗑️ ลบหมุด "${target.name}" เรียบร้อยแล้ว`);
        }, '🗑️ ยืนยันการลบหมุดอุปกรณ์ไฟฟ้า');
    }

    function deleteEquipPinFromModal() { if (editingEquipPinId) executePinDeletionWithHeal(editingEquipPinId, 'ลบจากหน้าต่างแก้ไขหมุด', true); }
    function deleteSingleLabeledPin(placeId) { executePinDeletionWithHeal(placeId, 'ลบจากรายการการ์ด', false); }

    function openClearEquipModal() {
        if (!guardRealScadaEdit()) return;
        if (!requireScadaTargetBranchForAdmin('ล้างข้อมูลอุปกรณ์ไฟฟ้าทั้งหมดในสาขา')) return;
        loadStoredLabeledPlaces();
        const targetGrp = getActiveEquipUserGroup();
        const visible = labeledPlaces.filter(p => canCurrentUserSeeEquipPin(p) && getPinOwnerGroup(p) === targetGrp);
        if (visible.length === 0) return showToast(`⚠️ ไม่มีข้อมูลอุปกรณ์ไฟฟ้าให้ล้างในสาขา ${targetGrp}`);
        isClearingEquipPins = false;
        const btn = document.getElementById('confirmClearEquipSubmitBtn');
        if (btn) { btn.disabled = false; btn.textContent = '🗑️ ยืนยันล้างข้อมูล'; }
        const warnEl = document.getElementById('clearEquipWarningText');
        if (warnEl) warnEl.innerHTML = `คุณกำลังจะล้างข้อมูลอุปกรณ์ไฟฟ้าทั้งหมดของสาขา <b>${escapeHtmlStr(targetGrp)}</b> จำนวน <b>${visible.length} จุด</b> กรุณาใส่รหัสผ่านเข้าใช้งานเพื่อยืนยัน`;
        const inp = document.getElementById('clearEquipPasswordInput');
        if (inp) inp.value = '';
        document.getElementById('clearEquipPasswordModal')?.classList.remove('hidden');
        setTimeout(() => inp?.focus(), 100);
    }
    function closeClearEquipModal() {
        isClearingEquipPins = false;
        const btn = document.getElementById('confirmClearEquipSubmitBtn');
        if (btn) { btn.disabled = false; btn.textContent = '🗑️ ยืนยันล้างข้อมูล'; }
        document.getElementById('clearEquipPasswordModal')?.classList.add('hidden');
    }

    async function confirmClearAllEquipPins() {
        if (isClearingEquipPins || !guardRealScadaEdit()) return;
        if (!requireScadaTargetBranchForAdmin('ล้างข้อมูลอุปกรณ์ไฟฟ้าทั้งหมดในสาขา')) return;
        const typedPass = (document.getElementById('clearEquipPasswordInput')?.value || '').trim();
        if (!typedPass) return showToast('⚠️ กรุณากรอกรหัสผ่านเข้าใช้งานของคุณเพื่อยืนยัน');
        const targetGrp = getActiveEquipUserGroup();
        const btn = document.getElementById('confirmClearEquipSubmitBtn');
        isClearingEquipPins = true;
        if (btn) { btn.disabled = true; btn.textContent = '⏳ กำลังตรวจสอบ...'; }
        showToast('⏳ กำลังตรวจสอบรหัสผ่านกับเซิร์ฟเวอร์...');
        try {
            const ok = typeof Core?.verifyPasswordOnServer === 'function' ? await Core.verifyPasswordOnServer(typedPass) : false;
            if (document.getElementById('clearEquipPasswordModal')?.classList.contains('hidden')) return;
            if (!ok) return showToast('❌ รหัสผ่านไม่ถูกต้อง! กรุณาใช้รหัสผ่านบัญชีของคุณหรือรหัสแอดมิน');

            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (moveState.active) toggleScadaWireMoveMode(false);
            if (pinMoveState.active) toggleScadaPinMoveMode(false);
            loadStoredLabeledPlaces();
            const remaining = [];
            labeledPlaces.forEach(p => {
                if (canCurrentUserSeeEquipPin(p) && getPinOwnerGroup(p) === targetGrp) {
                    const delIso = nextPinUpdatedIso(p, 500);
                    deletedLabeledMap[p.id] = delIso;
                    deletedLabeledGroupMap[p.id] = targetGrp;
                    if (Core?.ramIndex?.delPinsObj) Core.ramIndex.delPinsObj[p.id] = delIso;
                    recordPinDeletionAuditLog(p, `ล้างข้อมูลทั้งหมดในสาขา ${targetGrp}`);
                } else remaining.push(p);
            });
            labeledPlaces = remaining;
            currentlyOpenPopupPinId = null;
            currentlyOpenEdgePopup = null;
            moveState.selectedRef = null;
            pinMoveState.selectedPinId = null; renderSelectedPinRing(); updatePinMoveToolbarUI();
            leafletMap?.closePopup();
            stopLabeledPlaceNavigation(true);
            closeClearEquipModal();
            await saveLabeledPlaces(true, [targetGrp]);
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
            restoreMapFloatingUiIfNoPopup();
            showToast(`🗑️ ล้างข้อมูลอุปกรณ์ไฟฟ้าของสาขา ${targetGrp} เรียบร้อยแล้ว`);
        } catch (e) {
            showToast('⚠️ ไม่สามารถตรวจสอบรหัสผ่านกับเซิร์ฟเวอร์ได้');
        } finally {
            isClearingEquipPins = false;
            if (btn) { btn.disabled = false; btn.textContent = '🗑️ ยืนยันล้างข้อมูล'; }
        }
    }

    function exportLabeledPinsToJson() {
        loadStoredLabeledPlaces();
        const visible = labeledPlaces.filter(canCurrentUserSeeEquipPin).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
        if (visible.length === 0) return showToast('⚠️ ไม่มีข้อมูลหมุดอุปกรณ์ไฟฟ้าในกลุ่มสำหรับส่งออก');
        const scopeSlug = (isAdminGlobalScope() ? 'All_Branches' : getActiveEquipUserGroup()).replace(/\s+/g, '_');
        const fn = `Equipment_Pins_${scopeSlug}_${getTodayLocalIso()}.json`;
        const blob = new Blob([JSON.stringify(visible, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = fn;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2500);
        showToast(`📥 ส่งออกไฟล์ JSON (${visible.length} จุด) สำเร็จ!`);
    }

    function sanitizeScadaSpreadsheetCell(val) {
        const s = String(val ?? '');
        const trimmed = s.trim();
        if (!trimmed || trimmed === '-' || /^-[0-9]+(?:\.[0-9]+)?$/.test(trimmed)) return s;
        if (/^[\t\r\n ]*[=+\-@]/.test(s)) return "'" + s;
        return s;
    }

    async function exportLabeledPinsToExcel() {
        loadStoredLabeledPlaces();
        const visible = labeledPlaces.filter(canCurrentUserSeeEquipPin).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));
        if (visible.length === 0) return showToast('⚠️ ไม่มีข้อมูลหมุดอุปกรณ์ไฟฟ้าในกลุ่มสำหรับส่งออก');
        const myGrp = getActiveEquipUserGroup();
        const scopeSlug = (isAdminGlobalScope() ? 'All_Branches' : myGrp).replace(/\s+/g, '_');
        const baseFn = `Equipment_Pins_${scopeSlug}_${getTodayLocalIso()}`;
        const headers = ['ลำดับ', 'กลุ่มสังกัด', 'ชื่อรหัส / อุปกรณ์ไฟฟ้า', 'ประเภท SCADA', 'เลข SCADA ID', 'วงจร (Feeder)', 'เฟสประจำจุด (Phase)', 'สถานะสวิตช์', 'ป้ายล็อก LOTO', 'สีหมุดปัจจุบัน', 'วันที่กำหนดเปลี่ยนสี', 'สีเมื่อครบกำหนด', 'รายละเอียด / บริเวณ', 'ละติจูด (Lat)', 'ลองจิจูด (Lon)', 'ลิงก์นำทาง Google Maps', 'ผู้บันทึก/อัปเดต', 'วันเวลาที่อัปเดต'];
        const rows = visible.map((p, idx) => {
            const lat = Number(p.lat).toFixed(6), lon = Number(p.lon).toFixed(6), nd = p.scadaNode || {};
            const updMs = parseScadaDateMs(p.updatedAt);
            const dueIso = normalizeDueDateIso(p.dueDate);
            const basePinColorKey = PIN_COLOR_THEMES[p.pinColor] ? p.pinColor : 'green';
            return [
                String(idx + 1),
                sanitizeScadaSpreadsheetCell(getPinOwnerGroup(p) || myGrp),
                sanitizeScadaSpreadsheetCell(String(p.name || '-')),
                sanitizeScadaSpreadsheetCell(String(nd.t || (isPinTTap(p, visible) ? 'TAP' : 'PIN'))),
                sanitizeScadaSpreadsheetCell(String(nd.id || '-')),
                sanitizeScadaSpreadsheetCell(String(nd.fd || '-')),
                sanitizeScadaSpreadsheetCell(normPhaseCodeScada(nd.ph)),
                sanitizeScadaSpreadsheetCell(String(nd.st || '-')),
                sanitizeScadaSpreadsheetCell(String(nd.loto || '-')),
                getPinColorTheme(basePinColorKey).name,
                dueIso ? formatThaiDateShort(dueIso) : '-',
                dueIso ? getPinColorTheme(p.dueColor || 'red').name : '-',
                sanitizeScadaSpreadsheetCell(String(p.note || '')),
                lat,
                lon,
                `https://www.google.com/maps?q=${lat},${lon}`,
                sanitizeScadaSpreadsheetCell(String(p.updatedBy || p.ownerUser || '-')),
                updMs > 0 ? new Date(updMs).toLocaleString('th-TH') : '-'
            ];
        });
        const xlsxReady = (typeof window.ensureTechXlsxLoaded === 'function' && await window.ensureTechXlsxLoaded()) || typeof XLSX !== 'undefined';
        if (xlsxReady && typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
            XLSX.utils.book_append_sheet(wb, ws, `อุปกรณ์_${scopeSlug}`.replace(/[:\\/?*[\]]/g, '_').substring(0, 30));
            XLSX.writeFile(wb, `${baseFn}.xlsx`);
            showToast(`📊 ส่งออกไฟล์ Excel (${visible.length} จุด) สำเร็จ!`);
        } else {
            Core?.downloadCsvFallback?.(headers, rows, `${baseFn}.csv`);
            showToast(`📊 ส่งออกไฟล์ตาราง .csv (${visible.length} จุด) สำเร็จ!`);
        }
    }

    function parseImportedColorKey(raw) {
        const s = String(raw || '').trim().toLowerCase();
        if (PIN_COLOR_THEMES[s]) return s;
        const mapTh = [['แดง','red'],['ส้ม','orange'],['เหลือง','yellow'],['ฟ้า','blue'],['น้ำเงิน','blue'],['ม่วง','purple'],['น้ำตาล','brown'],['เขียว','green']];
        for (const [th, k] of mapTh) if (s.includes(th)) return k;
        return 'green';
    }

    function parseImportedDueDate(raw) {
        return normalizeDueDateIso(raw) || undefined;
    }

    function stripLeadingFormulaQuote(raw) {
        const s = String(raw ?? '').trim();
        return /^'[\t\r\n ]*[=+\-@]/.test(s) ? s.slice(1) : s;
    }

    function parseTabularRowsToImportedPins(rows2D) {
        if (!Array.isArray(rows2D) || !rows2D.length) return [];
        const r0 = rows2D[0].map(c => String(c ?? '').trim());
        const hasHdr = r0.some(c => /ละติจูด|ลองจิจูด|\blat(?:itude)?\b|\b(?:lon|lng|longitude)\b|ชื่อรหัส|อุปกรณ์|\bname\b/i.test(c));
        const findCol = re => hasHdr ? r0.findIndex(c => re.test(c)) : -1;
        const cLat = findCol(/ละติจูด|\blat(?:itude)?\b/i), cLon = findCol(/ลองจิจูด|\b(?:lon|lng|longitude)\b/i);
        const cName = findCol(/ชื่อรหัส|ชื่ออุปกรณ์|\b(?:name|title|code|label)\b/i), cNote = findCol(/รายละเอียด|บริเวณ|หมายเหตุ|\b(?:note|desc|description|address)\b/i);
        const cType = findCol(/ประเภท\s*scada|scada\s*type|equip.*type/i), cColor = findCol(/สีหมุด|pin\s*color|^color$/i);
        const cScadaId = findCol(/เลข\s*scada\s*id|\bscada[_\s]*id\b/i), cFd = findCol(/วงจร|\bfeeder\b/i);
        const cPh = findCol(/เฟสประจำจุด|เฟสสาย|\bphase\b/i);
        const cSt = findCol(/สถานะสวิตช์|\bswitch[_\s]*state\b/i), cLoto = findCol(/ป้ายล็อก|\bloto\b/i);
        const cDue = findCol(/วันที่กำหนด|due\s*date/i), cDueColor = findCol(/สีเมื่อครบกำหนด|สีแจ้งเตือน|due\s*color/i);
        const cGrp = findCol(/กลุ่มสังกัด|สังกัด|owner\s*group|^group$/i);
        const explicitScadaTypes = ['TAP', 'TR', 'VS', 'VSC', 'S', 'DDE', 'DF', 'CB', 'RC', 'VB', 'GEN'];
        const out = [];

        for (let i = hasHdr ? 1 : 0; i < rows2D.length; i++) {
            const cols = (rows2D[i] || []).map(c => stripLeadingFormulaQuote(c));
            if (!cols.some(Boolean)) continue;
            const joinedLine = cols.join(' ');
            if (isCorruptedBinaryOrPdfPinText(joinedLine)) continue;
            let pair = (cLat !== -1 && cLon !== -1) ? normalizeThaiLatLon(cols[cLat], cols[cLon]) : null;
            const nIdx = cols.map((c, idx) => /^-?\d+\.\d+$/.test(c) ? idx : -1).filter(idx => idx !== -1);
            if (!pair && nIdx.length >= 2) pair = normalizeThaiLatLon(cols[nIdx[0]], cols[nIdx[1]]);
            if (!pair) pair = parseCoordsFromEquipString(joinedLine);
            if (!pair) continue;

            const rawColorCell = cColor !== -1 ? String(cols[cColor] || '').trim() : '';
            const dueDate = parseImportedDueDate(cDue !== -1 ? cols[cDue] : '');
            const dueColor = dueDate
                ? ((cDueColor !== -1 && cols[cDueColor] && cols[cDueColor] !== '-') ? parseImportedColorKey(cols[cDueColor]) : 'red')
                : undefined;
            let name = (cName !== -1 && cols[cName] && cols[cName] !== '-') ? cols[cName] : '';
            let note = (cNote !== -1 && cols[cNote] && cols[cNote] !== '-') ? cols[cNote] : '';
            if (!name) {
                const txtCols = cols.filter((v, idx) => v && v !== '-' && idx !== cLat && idx !== cLon && !nIdx.includes(idx) && !/^\d+$/.test(v) && !/^https?:\/\//i.test(v) && !/^กฟ[สฟจตอยภผกนฉ]\.?/.test(v));
                name = txtCols[0] || `รหัสอุปกรณ์ #${i}`;
                if (!note && cNote === -1) note = txtCols.slice(1).join(' ');
            }
            if (isCorruptedBinaryOrPdfPinText(name) || isCorruptedBinaryOrPdfPinText(note) || name.length > 260) continue;
            const rawT = cType !== -1 ? String(cols[cType] || '').trim().toUpperCase() : '';
            const inferredDde = (!rawT && inferScadaEquipTypeFromText(`${name} ${note}`, false, '') === 'DDE') ? 'DDE' : '';
            const normT = rawT || inferredDde;
            const scIdVal = (cScadaId !== -1 && cols[cScadaId] !== '-') ? cols[cScadaId] : '';
            const fdVal = (cFd !== -1 && cols[cFd] !== '-') ? cols[cFd].toUpperCase() : '';
            const phVal = (cPh !== -1 && cols[cPh] && cols[cPh] !== '-') ? normPhaseCodeScada(cols[cPh]) : 'ABC';
            const stRaw = (cSt !== -1 && cols[cSt] !== '-') ? cols[cSt].toUpperCase() : 'C';
            const stVal = (stRaw === 'O' || stRaw === 'F') ? stRaw : 'C';
            const lotoVal = (cLoto !== -1 && cols[cLoto] !== '-') ? cols[cLoto] : '';
            const isExplicitPin = normT === 'PIN';
            const hasScadaT = explicitScadaTypes.includes(normT) || Boolean(scIdVal || fdVal || lotoVal || phVal !== 'ABC');
            const effT = explicitScadaTypes.includes(normT) ? normT : (isExplicitPin ? 'PIN' : 'VS');
            const pinColor = (rawColorCell && rawColorCell !== '-') ? parseImportedColorKey(rawColorCell) : (effT === 'DDE' ? 'red' : 'green');
            const effSt = resolveScadaNodeConductingState(effT, stVal);
            out.push({
                rawId: '', name, note, pinColor, dueDate, dueColor, lat: pair.lat, lon: pair.lon,
                ownerGroup: (cGrp !== -1 && normScadaGrpRaw(cols[cGrp])) ? normScadaGrp(cols[cGrp]) : undefined,
                ...(hasScadaT ? { scadaNode: { t: effT, st: effSt, col: PIN_KEY_TO_HEX[pinColor] || '#10b981', ...(effT === 'DDE' ? { normSt: 'O' } : {}), ...(scIdVal ? { id: scIdVal } : {}), ...(fdVal ? { fd: fdVal } : {}), ...(phVal !== 'ABC' ? { ph: phVal } : {}), ...(lotoVal ? { loto: lotoVal } : {}) }, ...(effT === 'TAP' ? { isTTap: true } : {}) } : {})
            });
        }
        return out;
    }

    async function handleImportLabeledFile(event) {
        if (!guardRealScadaEdit()) { event.target.value = ''; return; }
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        const fName = file.name.toLowerCase();
        const fMime = String(file.type || '').toLowerCase();
        if (/\.(?:pdf|doc|docx|ppt|pptx|png|jpe?g|webp|gif|bmp|zip|rar|7z|exe|apk)$/i.test(fName) || /application\/pdf|^image\/|^audio\/|^video\//i.test(fMime)) {
            return showToast('❌ ไม่รองรับไฟล์ PDF หรือรูปภาพ กรุณาใช้เฉพาะไฟล์ .xlsx, .xls, .csv, .json หรือ .kml');
        }
        let imported = [];
        try {
            if (fName.endsWith('.xlsx') || fName.endsWith('.xls')) {
                const xlsxOk = (typeof window.ensureTechXlsxLoaded === 'function' && await window.ensureTechXlsxLoaded()) || typeof XLSX !== 'undefined';
                if (!xlsxOk || typeof XLSX === 'undefined') return showToast('⚠️ ไม่สามารถโหลดตัวอ่านไฟล์ Excel ได้ กรุณาใช้ไฟล์ .csv หรือ .json');
                const buf = await file.arrayBuffer();
                const wb = XLSX.read(buf, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                imported = parseTabularRowsToImportedPins(XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }));
            } else {
                const text = (await file.text()).replace(/^\uFEFF/, '');
                if (/^\s*%PDF-/i.test(text) || /^PK\x03\x04/.test(text) || /[\x00-\x08]/.test(text.slice(0, 4096))) {
                    return showToast('❌ ไฟล์ที่เลือกเป็นไฟล์ PDF หรือไบนารี กรุณาใช้ไฟล์ .xlsx, .csv, .json หรือ .kml');
                }
                if (fName.endsWith('.json') || fName.endsWith('.geojson') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
                    const obj = JSON.parse(text), arr = Array.isArray(obj.features) ? obj.features : (Array.isArray(obj) ? obj : []);
                    arr.forEach((f, i) => {
                        const props = f?.properties || f || {}, coords = f?.geometry?.coordinates;
                        const pair = (Array.isArray(coords) && coords.length >= 2) ? normalizeThaiLatLon(coords[1], coords[0]) : normalizeThaiLatLon(props.lat, props.lon);
                        if (!pair) return;
                        const cleanName = String(props.name || props.title || props.Name || props.label || `รหัสอุปกรณ์ #${i + 1}`).trim();
                        const cleanNote = String(props.address || props.description || props.note || '').trim();
                        if (isCorruptedBinaryOrPdfPinText(cleanName) || isCorruptedBinaryOrPdfPinText(cleanNote)) return;
                        const rawFeatId = props.id ?? f?.id;
                        const parsedDue = normalizeDueDateIso(props.dueDate);
                        imported.push({
                            rawId: rawFeatId != null ? String(rawFeatId).trim() : '',
                            name: cleanName,
                            note: cleanNote,
                            pinColor: PIN_COLOR_THEMES[props.pinColor] ? props.pinColor : 'green',
                            dueDate: parsedDue || undefined,
                            dueColor: parsedDue ? (PIN_COLOR_THEMES[props.dueColor] ? props.dueColor : 'red') : undefined,
                            ownerGroup: normScadaGrpRaw(props.ownerGroup) ? normScadaGrp(props.ownerGroup) : undefined,
                            lat: pair.lat, lon: pair.lon,
                            ...(props.scadaNode ? { scadaNode: props.scadaNode } : {}),
                            ...(Array.isArray(props.scadaLines) ? { scadaLines: props.scadaLines } : {}),
                            ...(props.isTTap ? { isTTap: true } : {})
                        });
                    });
                } else if (fName.endsWith('.kml') || text.includes('<kml')) {
                    const xml = new DOMParser().parseFromString(text, 'text/xml');
                    Array.from(xml.getElementsByTagName('Placemark')).forEach((pm, i) => {
                        const ptEl = pm.getElementsByTagName('Point')[0];
                        if (!ptEl) return;
                        const rawC = String(ptEl.getElementsByTagName('coordinates')[0]?.textContent || '').trim().split(/\s+/)[0].split(',');
                        const pair = rawC.length >= 2 ? normalizeThaiLatLon(rawC[1], rawC[0]) : null;
                        if (!pair) return;
                        imported.push({ rawId: '', name: String(pm.getElementsByTagName('name')[0]?.textContent || `รหัสอุปกรณ์ #${i + 1}`).trim(), note: String(pm.getElementsByTagName('description')[0]?.textContent || '').replace(/<[^>]+>/g, ' ').trim(), pinColor: 'green', lat: pair.lat, lon: pair.lon });
                    });
                } else {
                    const rows = parseCsvTextRowsSafe(text);
                    imported = parseTabularRowsToImportedPins(rows);
                }
            }
        } catch (err) { return showToast('❌ รูปแบบไฟล์ไม่ถูกต้อง กรุณาใช้ไฟล์ .xlsx, .csv, .json หรือ .kml'); }

        if (imported.length === 0) return showToast('⚠️ ไม่พบข้อมูลหมุดพิกัดในประเทศไทยจากไฟล์ที่เลือก');
        if (imported.some(p => !p.ownerGroup) && !requireScadaTargetBranchForAdmin('นำเข้าไฟล์อุปกรณ์ที่ไม่ได้ระบุคอลัมน์กลุ่มสังกัด')) return;

        loadStoredLabeledPlaces();
        const defaultGrp = getActiveEquipUserGroup(), curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        const usedIds = new Set(), idRemap = new Map(), touchedGroups = new Set();

        const prepared = imported.map((p, idx) => {
            const targetGrp = (isAdminGlobalScope() && p.ownerGroup) ? normScadaGrp(p.ownerGroup) : defaultGrp;
            touchedGroups.add(targetGrp);
            let finalId = sanitizeEquipPinId(p.rawId, String(idx));
            const exPin = labeledPlaces.find(ex => ex.id === finalId);
            const clashOtherBranch = Boolean(exPin && getPinOwnerGroup(exPin) !== targetGrp);
            if (!p.rawId || usedIds.has(finalId) || clashOtherBranch) finalId = sanitizeEquipPinId('', `${idx}_${Math.random().toString(36).slice(2, 5)}`);
            usedIds.add(finalId);
            if (p.rawId) idRemap.set(p.rawId, finalId);
            idRemap.set(finalId, finalId);
            return { ...p, id: finalId, targetGrp };
        });

        const preparedGrpById = new Map(prepared.map(item => [item.id, item.targetGrp]));
        const existingGrpById = new Map(labeledPlaces.filter(Boolean).map(ex => [ex.id, getPinOwnerGroup(ex)]));

        prepared.forEach(p => {
            if (Array.isArray(p.scadaLines)) {
                p.scadaLines = p.scadaLines.map(l => {
                    if (!l?.to) return null;
                    const resolvedTo = idRemap.get(String(l.to).trim()) || sanitizeEquipPinId(l.to);
                    const dstGrp = preparedGrpById.get(resolvedTo) || existingGrpById.get(resolvedTo);
                    if (dstGrp && dstGrp !== p.targetGrp) return null;
                    return { ...l, to: resolvedTo };
                }).filter(Boolean);
            }
            const existIdx = labeledPlaces.findIndex(ex => ex.id === p.id);
            const prevRef = existIdx !== -1 ? labeledPlaces[existIdx] : { id: p.id, updatedAt: p.updatedAt };
            const updIso = nextPinUpdatedIso(prevRef, 500);
            delete deletedLabeledMap[p.id];
            delete deletedLabeledGroupMap[p.id];
            if (Core?.ramIndex?.delPinsObj) delete Core.ramIndex.delPinsObj[p.id];
            const fullPin = compactEquipPinForStorage({ ...p, ownerGroup: p.targetGrp, ownerUser: curUser, updatedAt: updIso });
            if (!fullPin) return;
            if (existIdx !== -1) labeledPlaces[existIdx] = fullPin; else labeledPlaces.push(fullPin);
        });

        await saveLabeledPlaces(true, touchedGroups);
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        fitAllLabeledPinsOnMap();
        showToast(`🎉 นำเข้าอุปกรณ์ไฟฟ้าสำเร็จ ${prepared.length} จุด`);
    }

    // ========================================================================
    // 7. ระบบนำทางเรียลไทม์ไปยังหมุดอุปกรณ์ไฟฟ้า (ระยะเริ่มต้นจริง + AbortGuard + ลดกวนชีต)
    // ========================================================================
    function persistActiveEquipMapNav() {
        try {
            if (activeMapNav) localStorage.setItem(STORAGE_KEY_ACTIVE_EQUIP_NAV, JSON.stringify(activeMapNav));
            else localStorage.removeItem(STORAGE_KEY_ACTIVE_EQUIP_NAV);
        } catch (e) {}
    }

    async function resumeActiveEquipMapNavIfNeeded(fitRoute = false) {
        if (localStorage.getItem('elec_app_logged_in') !== 'true' || isViewerRole()) return;
        const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
        if (!curUser) return;

        if (!activeMapNav) {
            loadStoredLabeledPlaces();
            let candidate = null;
            const matchMe = (u) => Boolean(u && (typeof window.isSameTechPerson === 'function' ? window.isSameTechPerson(u, curUser) : String(u).trim() === curUser));
            if (typeof window.getActiveEquipmentNavItems === 'function') {
                try {
                    const extItems = window.getActiveEquipmentNavItems();
                    if (Array.isArray(extItems)) candidate = extItems.find(it => it && matchMe(it.techName || it.username)) || null;
                } catch (e) {}
            }
            const storedNav = safeJsonParse(localStorage.getItem(STORAGE_KEY_ACTIVE_EQUIP_NAV), null);
            if (!candidate && storedNav && matchMe(storedNav.techName)) {
                const ageMs = Date.now() - (Number(storedNav.departTimestamp) || 0);
                if (ageMs >= 0 && ageMs < 6 * 3600 * 1000) candidate = storedNav;
                else localStorage.removeItem(STORAGE_KEY_ACTIVE_EQUIP_NAV);
            }
            if (!candidate) return;

            const pid = candidate.placeId || candidate.pinId || storedNav?.placeId || '';
            const targetPin = pid ? labeledPlaces.find(p => p.id === pid && canCurrentUserSeeEquipPin(p)) : null;
            const dLat = targetPin ? parseFloat(targetPin.lat) : parseFloat(candidate.destLat);
            const dLon = targetPin ? parseFloat(targetPin.lon) : parseFloat(candidate.destLon);
            if (isNaN(dLat) || isNaN(dLon)) { localStorage.removeItem(STORAGE_KEY_ACTIVE_EQUIP_NAV); return; }

            const resolvedOwnerGrp = normScadaGrp(
                candidate.ownerGroup || (targetPin ? getPinOwnerGroup(targetPin) : '') || storedNav?.ownerGroup || getCurrentUserGroup() || 'กฟส.บึง'
            );
            const restoredHasRealBase = Boolean(
                candidate.hasRealBaseline ?? storedNav?.hasRealBaseline ??
                (candidate.initialDistanceKm && candidate.initialDistanceKm !== '2.0')
            );

            activeMapNav = {
                ...(storedNav || {}), ...candidate,
                placeId: targetPin ? targetPin.id : (pid || 'fault_target'),
                placeName: candidate.placeTitle || candidate.placeName || targetPin?.name || 'จุดหมาย',
                ownerGroup: resolvedOwnerGrp,
                hasRealBaseline: restoredHasRealBase,
                hasOsrmBaseline: Boolean(candidate.hasOsrmBaseline ?? storedNav?.hasOsrmBaseline),
                destLat: dLat, destLon: dLon, techName: curUser
            };
            persistActiveEquipMapNav();
        }

        document.getElementById('mapActiveNavContainer')?.classList.remove('hidden');
        renderActiveMapNavBox();
        renderLabeledPlacesList(false);
        startMapNavRealtimeWatch();

        const hasRealGps = Boolean(window.isGpsTrackingEnabled && window.lastKnownTechCoords && !isNaN(window.lastKnownTechCoords.lat) && !isNaN(window.lastKnownTechCoords.lon));
        if (hasRealGps && leafletMap && routeLineLayer && routeLineLayer.getLayers().length === 0) {
            await drawAndRefreshRouteToLabeledPin(window.lastKnownTechCoords, { lat: activeMapNav.destLat, lon: activeMapNav.destLon }, fitRoute);
        }
    }

    async function startLabeledPlaceNavigation(placeId, openExternalGoogleMaps = false) {
        loadStoredLabeledPlaces();
        const place = labeledPlaces.find(p => p.id === placeId && canCurrentUserSeeEquipPin(p));
        if (!place) return;

        if (isViewerRole()) {
            if (openExternalGoogleMaps) {
                openExternalUrlSafe(`https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}&travelmode=driving`);
                showToast(`🗺️ เปิด Google Maps นำทางไป "${place.name}" (โหมดผู้สำรวจ)`);
            } else showToast(VIEWER_LOCK_MSG);
            return;
        }

        if (isMapFullscreen) toggleMapFullscreenMode();
        leafletMap?.closePopup();
        lastMapRouteCalcMs = 0;

        const loggedInUser = (localStorage.getItem('elec_app_current_user') || 'ช่างหน้างาน').trim();
        const placeGrp = getPinOwnerGroup(place);
        const hasRealGps = Boolean(window.isGpsTrackingEnabled && window.lastKnownTechCoords && !isNaN(window.lastKnownTechCoords.lat) && !isNaN(window.lastKnownTechCoords.lon));
        const startCoord = hasRealGps ? window.lastKnownTechCoords : { lat: 13.1361, lon: 101.0322 };
        const destCoord = { lat: parseFloat(place.lat), lon: parseFloat(place.lon) };
        const now = new Date(), nowMs = now.getTime();
        const departTimeStr = formatBangkokHmTh(nowMs);

        const instantRoute = (hasRealGps && typeof window.calculateInstantRouteFallback === 'function')
            ? window.calculateInstantRouteFallback(startCoord, destCoord)
            : { distanceKm: '2.0', durationMin: 5, isArrived: false };

        const etaMs = nowMs + (instantRoute.durationMin * 60000);
        const etaTimeStr = formatBangkokHmTh(etaMs);

        activeMapNav = {
            placeId: place.id, placeName: place.name, ownerGroup: placeGrp,
            destLat: destCoord.lat, destLon: destCoord.lon,
            durationMin: instantRoute.durationMin,
            initialDurationMin: hasRealGps ? instantRoute.durationMin : 0,
            distanceKm: instantRoute.distanceKm,
            initialDistanceKm: hasRealGps ? instantRoute.distanceKm : '',
            hasRealBaseline: hasRealGps,
            hasOsrmBaseline: false,
            departTime: departTimeStr, departTimestamp: nowMs,
            etaTime: instantRoute.isArrived ? 'ถึงจุดหมายแล้ว' : etaTimeStr, etaTimestamp: etaMs,
            isArrived: instantRoute.isArrived, techName: loggedInUser, updatedAt: now.toISOString()
        };
        persistActiveEquipMapNav();

        syncEquipNavToSharedRegistry({ ...place, ownerGroup: placeGrp }, instantRoute, true);
        if (openExternalGoogleMaps) openExternalGoogleMapsForActiveNav();
        else showToast(`🚗 เริ่มเดินทางไป "${place.name}" (ถึงประมาณ ${activeMapNav.etaTime})`);

        document.getElementById('mapActiveNavContainer')?.classList.remove('hidden');
        renderActiveMapNavBox();
        renderLabeledPlacesList(false);
        if (hasRealGps) await drawAndRefreshRouteToLabeledPin(startCoord, destCoord, true);
        else { routeLineLayer?.clearLayers(); leafletMap?.setView([destCoord.lat, destCoord.lon], 15); }
        startMapNavRealtimeWatch();
    }

    async function drawAndRefreshRouteToLabeledPin(startCoord, destCoord, fitRoute = false) {
        if (!activeMapNav) return;
        const navPlaceIdSnap = activeMapNav.placeId;
        if (activeNavFetchAbortCtrl) {
            try { activeNavFetchAbortCtrl.abort(); } catch (e) {}
        }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        activeNavFetchAbortCtrl = ctrl;
        const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 6000) : null;

        try {
            const res = await fetch(
                `https://router.project-osrm.org/route/v1/driving/${startCoord.lon},${startCoord.lat};${destCoord.lon},${destCoord.lat}?overview=full&geometries=geojson`,
                ctrl ? { signal: ctrl.signal } : undefined
            );
            if (!res.ok) return;
            const route = (await res.json())?.routes?.[0];
            if (!route || !activeMapNav || activeMapNav.placeId !== navPlaceIdSnap) return;

            const distKm = Math.max(0.1, route.distance / 1000), durMin = Math.max(1, Math.round((route.duration / 60) * 1.15));
            const wasArrived = Boolean(activeMapNav.isArrived);
            const isArrived = distKm <= 0.12, etaMs = Date.now() + (durMin * 60000);
            const etaStr = formatBangkokHmTh(etaMs);

            // หากตอนกดเริ่มเดินทางยังไม่มีพิกัดจริง หรือเพิ่งได้ระยะถนน OSRM ครั้งแรกภายใน 45 วินาทีแรก ให้บันทึกเป็นระยะเริ่มต้นจริง
            const isFirstTrueRoadFix = !activeMapNav.hasRealBaseline ||
                (!activeMapNav.hasOsrmBaseline && (Date.now() - Number(activeMapNav.departTimestamp || 0) < 45000));
            const upgradedFromPlaceholder = !activeMapNav.hasRealBaseline;

            activeMapNav.distanceKm = distKm.toFixed(1);
            if (isFirstTrueRoadFix || !activeMapNav.initialDistanceKm) {
                activeMapNav.initialDistanceKm = distKm.toFixed(1);
                activeMapNav.initialDurationMin = durMin;
            }
            activeMapNav.hasRealBaseline = true;
            activeMapNav.hasOsrmBaseline = true;
            activeMapNav.durationMin = durMin; activeMapNav.etaTimestamp = etaMs;
            activeMapNav.etaTime = isArrived ? 'ถึงจุดหมายแล้ว' : etaStr;
            activeMapNav.isArrived = isArrived; activeMapNav.updatedAt = new Date().toISOString();
            persistActiveEquipMapNav();

            syncEquipNavToSharedRegistry(
                { id: activeMapNav.placeId, name: activeMapNav.placeName, lat: activeMapNav.destLat, lon: activeMapNav.destLon, ownerGroup: activeMapNav.ownerGroup },
                activeMapNav,
                Boolean((!wasArrived && isArrived) || upgradedFromPlaceholder)
            );
            if (leafletMap && routeLineLayer && route.geometry) {
                routeLineLayer.clearLayers();
                const poly = L.polyline(route.geometry.coordinates.map(c => [c[1], c[0]]), { color: '#2563eb', weight: 5, opacity: 0.85 }).addTo(routeLineLayer);
                if (fitRoute && leafletMap.getContainer()?.clientWidth > 0) leafletMap.fitBounds(poly.getBounds(), { padding: [40, 40] });
            }
            renderActiveMapNavBox();
        } catch (e) {
        } finally {
            if (timer) clearTimeout(timer);
            if (activeNavFetchAbortCtrl === ctrl) activeNavFetchAbortCtrl = null;
        }
    }

    function startMapNavRealtimeWatch() {
        if (mapNavWatchId !== null && navigator.geolocation) { navigator.geolocation.clearWatch(mapNavWatchId); mapNavWatchId = null; }
        if (mapNavTimerId) clearInterval(mapNavTimerId);
        mapNavTimerId = setInterval(renderActiveMapNavBox, 1000);

        if (!navigator.geolocation || !window.isGpsTrackingEnabled) return;
        if (typeof window.requestScreenWakeLock === 'function') window.requestScreenWakeLock();

        mapNavWatchId = navigator.geolocation.watchPosition(
            async (pos) => {
                if (!activeMapNav || !window.isGpsTrackingEnabled) return;
                const curCoord = { lat: pos.coords.latitude, lon: pos.coords.longitude };
                if (typeof window.recordCurrentTechGpsLocation === 'function') window.recordCurrentTechGpsLocation(curCoord.lat, curCoord.lon);
                updateMyGpsMarkerOnLeaflet();

                // หากเพิ่งจับสัญญาณ GPS ได้ครั้งแรกหลังกดเริ่มเดินทาง ให้คำนวณระยะเริ่มต้นจริงทันทีแม้ OSRM ยังไม่ตอบกลับ
                if (!activeMapNav.hasRealBaseline && typeof calcHaversineKm === 'function') {
                    const estRoadKm = Math.max(0.1, calcHaversineKm(curCoord.lat, curCoord.lon, activeMapNav.destLat, activeMapNav.destLon) * 1.35);
                    const estMin = Math.max(1, Math.round((estRoadKm / 45) * 60));
                    const etaMs = Date.now() + (estMin * 60000);
                    activeMapNav.distanceKm = estRoadKm.toFixed(1);
                    activeMapNav.initialDistanceKm = estRoadKm.toFixed(1);
                    activeMapNav.durationMin = estMin;
                    activeMapNav.initialDurationMin = estMin;
                    activeMapNav.etaTimestamp = etaMs;
                    activeMapNav.etaTime = estRoadKm <= 0.12 ? 'ถึงจุดหมายแล้ว' : formatBangkokHmTh(etaMs);
                    activeMapNav.hasRealBaseline = true;
                    persistActiveEquipMapNav();
                    renderActiveMapNavBox();
                    lastMapRouteCalcMs = 0;
                }

                const nowMs = Date.now();
                if (nowMs - lastMapRouteCalcMs < 7000) return;
                lastMapRouteCalcMs = nowMs;
                await drawAndRefreshRouteToLabeledPin(curCoord, { lat: activeMapNav.destLat, lon: activeMapNav.destLon }, false);
                if (activeMapNav?.isArrived) showToast(`📍 คุณเดินทางถึง "${activeMapNav.placeName}" แล้ว!`);
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 }
        );
    }

    function renderActiveMapNavBox() {
        const bodyEl = document.getElementById('mapActiveNavBody');
        if (!bodyEl || !activeMapNav) return;
        const navHtml = typeof window.formatRealtimeNavHtml === 'function'
            ? window.formatRealtimeNavHtml(activeMapNav)
            : `<div class="font-bold text-blue-700">🚗 กำลังเดินทาง: ถึงประมาณ ${escapeHtmlStr(activeMapNav.etaTime)}</div>`;
        bodyEl.innerHTML = `<div class="font-extrabold text-indigo-950 text-xs sm:text-sm flex items-center gap-1.5 pb-1"><span>⚡ กำลังเดินทางไปอุปกรณ์:</span><span class="text-blue-700 underline">${escapeHtmlStr(activeMapNav.placeName)}</span></div>${navHtml}`;
    }

    function openExternalGoogleMapsForActiveNav() {
        if (activeMapNav) openExternalUrlSafe(`https://www.google.com/maps/dir/?api=1&destination=${activeMapNav.destLat},${activeMapNav.destLon}&travelmode=driving`);
    }
    function zoomToActiveNavRoute() {
        if (!activeMapNav || !leafletMap) return;
        const bounds = [[activeMapNav.destLat, activeMapNav.destLon]];
        if (window.lastKnownTechCoords && window.isGpsTrackingEnabled) bounds.push([window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon]);
        leafletMap.fitBounds(bounds, { padding: [45, 45], maxZoom: 16 });
    }

    function clearLocalMapRouteOnly() {
        activeMapNav = null;
        if (activeNavFetchAbortCtrl) {
            try { activeNavFetchAbortCtrl.abort(); } catch (e) {}
            activeNavFetchAbortCtrl = null;
        }
        persistActiveEquipMapNav();
        if (mapNavWatchId !== null && navigator.geolocation) { navigator.geolocation.clearWatch(mapNavWatchId); mapNavWatchId = null; }
        if (mapNavTimerId) { clearInterval(mapNavTimerId); mapNavTimerId = null; }
        routeLineLayer?.clearLayers();
        document.getElementById('mapActiveNavContainer')?.classList.add('hidden');
        if (typeof window.releaseScreenWakeLockIfIdle === 'function') window.releaseScreenWakeLockIfIdle();
        renderLabeledPlacesList(false);
    }

    function syncEquipNavToSharedRegistry(place, routeOrNav, forceSheetCommit = false) {
        if (isViewerRole() || localStorage.getItem('elec_app_logged_in') !== 'true') return;
        const curUser = normalizeUsernameFormat(localStorage.getItem('elec_app_current_user') || 'ช่างหน้างาน');
        const grp = normScadaGrp(place?.ownerGroup || activeMapNav?.ownerGroup || getUserGroupName(curUser) || getCurrentUserGroup() || 'กฟส.บึง');
        const baseId = (getUserBaseId(curUser) || 'guest').replace(/\s+/g, '_');
        const scopedKey = `equip_nav_${grp.replace(/\s+/g, '_')}_${baseId}`;
        const legacyKey = `equip_nav_${baseId}`;

        const cancelMap = safeJsonParse(localStorage.getItem('elec_cancelled_equip_nav_map'), {});
        const prevCancelMs = Math.max(Number(cancelMap[scopedKey] || 0), Number(cancelMap[legacyKey] || 0), Number(cancelMap[curUser] || 0));
        const hadCancelEntry = Boolean(cancelMap[scopedKey] || cancelMap[legacyKey] || cancelMap[curUser]);
        if (hadCancelEntry) {
            [scopedKey, legacyKey, curUser].forEach(k => delete cancelMap[k]);
            safeLocalStorageSet('elec_cancelled_equip_nav_map', JSON.stringify(cancelMap));
        }

        const now = new Date();
        const safeStartMs = Math.max(Number(activeMapNav?.departTimestamp || now.getTime()), prevCancelMs + 2000);
        const durMin = Number(routeOrNav?.durationMin ?? activeMapNav?.durationMin ?? 5);
        const etaMs = Number(routeOrNav?.etaTimestamp || (safeStartMs + durMin * 60000));
        const etaStr = routeOrNav?.isArrived ? 'ถึงจุดหมายแล้ว' : (routeOrNav?.etaTime || formatBangkokHmTh(etaMs));
        const departStr = activeMapNav?.departTime || formatBangkokHmTh(now.getTime());
        const title = place?.name || routeOrNav?.placeName || 'หมุดอุปกรณ์ไฟฟ้า';
        const resolvedDist = String(routeOrNav?.distanceKm ?? activeMapNav?.distanceKm ?? '2.0');
        const resolvedInitDist = String(activeMapNav?.initialDistanceKm || resolvedDist);

        const navObj = {
            id: scopedKey,
            placeId: place?.id || routeOrNav?.placeId || '',
            placeTitle: title,
            placeName: title,
            techName: curUser,
            ownerGroup: grp,
            isTraveling: true,
            destLat: !isNaN(parseFloat(place?.lat ?? routeOrNav?.destLat)) ? parseFloat(place?.lat ?? routeOrNav?.destLat) : null,
            destLon: !isNaN(parseFloat(place?.lon ?? routeOrNav?.destLon)) ? parseFloat(place?.lon ?? routeOrNav?.destLon) : null,
            distanceKm: resolvedDist,
            initialDistanceKm: resolvedInitDist,
            hasRealBaseline: Boolean(activeMapNav?.hasRealBaseline),
            hasOsrmBaseline: Boolean(activeMapNav?.hasOsrmBaseline),
            durationMin: durMin,
            departTime: departStr,
            departTimestamp: safeStartMs,
            etaTime: etaStr,
            etaTimestamp: etaMs,
            isArrived: Boolean(routeOrNav?.isArrived),
            updatedAt: new Date(Math.max(Date.now(), safeStartMs)).toISOString()
        };

        const navMap = safeJsonParse(localStorage.getItem('elec_active_equip_nav_map_v2'), {});
        navMap[scopedKey] = navObj;
        localStorage.setItem('elec_active_equip_nav_map_v2', JSON.stringify(navMap));

        const locMap = typeof window.getTechLocationsMap === 'function' ? window.getTechLocationsMap() : safeJsonParse(localStorage.getItem('elec_tech_locations_map'), {});
        if (!locMap[curUser]) locMap[curUser] = { username: curUser, group: grp, isOnline: true };
        locMap[curUser].activeEquipNav = navObj;
        locMap[curUser].updatedAt = navObj.updatedAt;
        if (Core?.REGISTRY_LOC_KEY && locMap[Core.REGISTRY_LOC_KEY]?.equipCancelMap) {
            [scopedKey, legacyKey, curUser].forEach(k => delete locMap[Core.REGISTRY_LOC_KEY].equipCancelMap[k]);
        }
        localStorage.setItem('elec_tech_locations_map', JSON.stringify(locMap));
        if (typeof window.updateEquipNavFloatingBanner === 'function') window.updateEquipNavFloatingBanner();

        const nowMs = Date.now();
        if (forceSheetCommit) {
            lastEquipNavCloudHeartbeatMs = nowMs;
            Core?.unlockCloudWrite?.(20000);
            if (typeof window.pushAllJobsToCloud === 'function') window.pushAllJobsToCloud(true);
        } else if (nowMs - lastEquipNavCloudHeartbeatMs >= 45000) {
            lastEquipNavCloudHeartbeatMs = nowMs;
            if (typeof window.pushAllJobsToCloud === 'function') window.pushAllJobsToCloud(false);
        }
    }

    if (typeof window.recordEquipmentNavStart !== 'function') {
        window.recordEquipmentNavStart = (place, route) => syncEquipNavToSharedRegistry(place, route, true);
    }
    if (typeof window.updateEquipmentNavRouteInfo !== 'function') {
        window.updateEquipmentNavRouteInfo = (navState) => syncEquipNavToSharedRegistry({ id: navState?.placeId, name: navState?.placeName, lat: navState?.destLat, lon: navState?.destLon, ownerGroup: navState?.ownerGroup }, navState, false);
    }
    window.__stopScadaMapRoute = clearLocalMapRouteOnly;

    function stopLabeledPlaceNavigation(silent = false) {
        const wasNav = Boolean(activeMapNav);
        clearLocalMapRouteOnly();
        if (!silent && typeof window.stopEquipmentNavigation === 'function') window.stopEquipmentNavigation(null, false);
        else if (!silent && typeof window.finishMyEquipmentNavigation === 'function') window.finishMyEquipmentNavigation(false);
        else if (wasNav && !silent) showToast('↩️ ยกเลิกการนำทางไปยังอุปกรณ์ไฟฟ้าแล้ว');
    }
    // ===== จบพาทที่ 2 / 4 ของไฟล์ scada-engine.js (v6.8) =====
        // ===== เริ่มพาทที่ 3 / 4 ของไฟล์ scada-engine.js (v6.8 — วางต่อจากพาทที่ 2 / 4) =====
    // ========================================================================
    // 8. แผนที่ Leaflet, อัปเดตหมุดเฉพาะจุดไม่รื้อ DOM, คงตำแหน่งเลื่อน Popup & Smart LOD รายสาขา
    // ========================================================================
    function isAnyEditModeActive() { return Boolean(scadaSettings.drawActive || moveState.active || pinMoveState.active || cutDdeState.active); }
    let isPreservingMapAnchor = false;

    function preserveMapScreenAnchorAcrossLayout(anchorPinId, layoutMutatorFn) {
        if (isPreservingMapAnchor) {
            layoutMutatorFn();
            return;
        }
        const mapEl = leafletMap?.getContainer?.();
        if (!leafletMap || !mapEl || mapEl.clientWidth <= 0 || mapEl.clientHeight <= 0 || typeof L === 'undefined') {
            layoutMutatorFn();
            setTimeout(() => leafletMap?.invalidateSize({ pan: false, animate: false }), 60);
            return;
        }
        isPreservingMapAnchor = true;
        try {
            const vh = window.innerHeight || document.documentElement.clientHeight || 900;
            const resolvedPinId = anchorPinId || scadaSettings.fromPinId || pinMoveState.selectedPinId || currentlyOpenPopupPinId || '';
            const anchorPin = resolvedPinId ? labeledPlaces.find(p => p?.id === resolvedPinId) : null;
            const anchorLL = (anchorPin && !isNaN(parseFloat(anchorPin.lat)) && !isNaN(parseFloat(anchorPin.lon)))
                ? L.latLng(parseFloat(anchorPin.lat), parseFloat(anchorPin.lon))
                : leafletMap.getCenter();
            const beforeRect = mapEl.getBoundingClientRect();
            const wasMapComfortablyInView = beforeRect.top >= -40 && beforeRect.top <= vh - 330;
            const beforePt = leafletMap.latLngToContainerPoint(anchorLL);
            const beforeScreenX = beforeRect.left + beforePt.x;
            const beforeScreenY = beforeRect.top + beforePt.y;

            layoutMutatorFn();
            leafletMap.invalidateSize({ pan: false, animate: false });

            let midRect = mapEl.getBoundingClientRect();
            if (!isMapFullscreen && midRect.width > 0 && midRect.height > 0) {
                if (isAnyEditModeActive() && midRect.top > vh - 330) {
                    const tbEl = document.getElementById('scadaControlToolbar');
                    const topTargetEl = tbEl || mapEl;
                    const topRect = topTargetEl.getBoundingClientRect();
                    const desiredTop = 12;
                    const scrollDy = Math.round(topRect.top - desiredTop);
                    if (scrollDy > 4) {
                        window.scrollBy(0, scrollDy);
                        midRect = mapEl.getBoundingClientRect();
                    }
                } else if (wasMapComfortablyInView) {
                    const rectDeltaTop = Math.round(midRect.top - beforeRect.top);
                    if (Math.abs(rectDeltaTop) >= 2 && (rectDeltaTop > 0 || window.scrollY > 0)) {
                        window.scrollBy(0, rectDeltaTop);
                        midRect = mapEl.getBoundingClientRect();
                    }
                }
            }

            if (wasMapComfortablyInView && midRect.width > 0 && midRect.height > 0) {
                const padY = Math.min(34, Math.floor(midRect.height * 0.2));
                const visTop = Math.max(midRect.top, 0) + padY;
                const visBottom = Math.min(midRect.bottom, vh) - padY;
                if (visBottom > visTop) {
                    const targetScreenX = beforeScreenX;
                    const targetScreenY = Math.max(visTop, Math.min(visBottom, beforeScreenY));
                    const afterPt = leafletMap.latLngToContainerPoint(anchorLL);
                    const afterScreenX = midRect.left + afterPt.x;
                    const afterScreenY = midRect.top + afterPt.y;
                    const panDx = Math.round(afterScreenX - targetScreenX);
                    const panDy = Math.round(afterScreenY - targetScreenY);
                    if (Math.abs(panDx) >= 1 || Math.abs(panDy) >= 1) {
                        leafletMap.panBy([panDx, panDy], { animate: false });
                    }
                }
            }
            setTimeout(() => leafletMap?.invalidateSize({ pan: false, animate: false }), 65);
        } finally {
            isPreservingMapAnchor = false;
        }
    }

    function refreshScadaTooltipPositionsNow() {
        if (!markersLayer) return;
        const runUpdate = () => {
            if (!markersLayer) return;
            markersLayer.eachLayer(ly => {
                try { ly.getTooltip?.()?._updatePosition?.(); } catch (e) {}
            });
        };
        runUpdate();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(runUpdate);
    }

    function arePermanentPinTooltipsActiveNow() {
        if (!showAllPinLabels || !leafletMap) return false;
        return (leafletMap.getZoom() ?? 12) >= AUTO_LABEL_MIN_ZOOM;
    }

    function syncSingleMarkerTooltipNow(place, marker, nStateOpt = undefined) {
        if (!marker || !place) return;
        if (isPinTTap(place, labeledPlaces)) {
            if (marker.getTooltip?.()) marker.unbindTooltip();
            marker.__uniTipSig = '';
            return;
        }
        const shouldBindNow = arePermanentPinTooltipsActiveNow() && Boolean(markersLayer && markersLayer.hasLayer(marker));
        if (!shouldBindNow && !marker.getTooltip?.()) {
            return;
        }
        const nState = nStateOpt !== undefined ? nStateOpt : cachedTopology?.nodeStates?.get(place.id);
        const tip = buildUnifiedTooltipHtml(place, nState);
        if (marker.getTooltip?.()) {
            if (marker.__uniTipSig !== tip) {
                marker.__uniTipSig = tip;
                marker.setTooltipContent(tip);
            }
        } else if (shouldBindNow) {
            marker.__uniTipSig = tip;
            marker.bindTooltip(tip, { permanent: true, direction: 'top', offset: [0, -26], className: 'labeled-pin-tooltip' });
        }
    }

    function syncMountedMarkerTooltipsIfVisible() {
        if (!arePermanentPinTooltipsActiveNow() || !markersLayer || lodPinPool.size === 0) return;
        lodPinPool.forEach((entry) => {
            if (markersLayer.hasLayer(entry.marker)) {
                syncSingleMarkerTooltipNow(entry.place, entry.marker);
            }
        });
    }

    function updatePinTooltipsVisibilityByZoom() {
        const mapEl = document.getElementById('labeledInteractiveMap'), btn = document.getElementById('togglePinNamesBtn');
        if (!mapEl) return;
        if (!showAllPinLabels) { mapEl.classList.add('hide-pin-tooltips'); if (btn) btn.textContent = '🏷️ ชื่อรหัส: ปิด'; return; }
        const curZoom = leafletMap ? leafletMap.getZoom() : 12;
        const hideTips = curZoom < AUTO_LABEL_MIN_ZOOM;
        mapEl.classList.toggle('hide-pin-tooltips', hideTips);
        if (!hideTips) {
            syncMountedMarkerTooltipsIfVisible();
            if (!mapEl.classList.contains('scada-zoom-animating')) {
                refreshScadaTooltipPositionsNow();
            }
        }
        if (btn) btn.textContent = curZoom >= AUTO_LABEL_MIN_ZOOM ? `🏷️ ชื่อรหัส: แสดง (ซูม ${curZoom})` : '🏷️ ชื่อรหัส: อัตโนมัติ (ซูม ≥15)';
    }

    function toggleShowAllPinNames() {
        showAllPinLabels = !showAllPinLabels;
        updatePinTooltipsVisibilityByZoom();
        if (showAllPinLabels && leafletMap && leafletMap.getZoom() < AUTO_LABEL_MIN_ZOOM) showToast(`🏷️ เปิดแสดงชื่อรหัสอัตโนมัติ (ซูมเข้าใกล้ระดับ ${AUTO_LABEL_MIN_ZOOM} ขึ้นไปเพื่อดูชื่อ)`);
    }

    function toggleMapFullscreenMode() {
        const container = document.getElementById('mapFullscreenContainer'), btn = document.getElementById('toggleFullscreenMapBtn');
        if (!container) return;
        isMapFullscreen = !isMapFullscreen;
        container.classList.toggle('map-is-fullscreen', isMapFullscreen);
        if (btn) btn.innerHTML = isMapFullscreen ? '✖️ ย่อกลับขนาดปกติ' : '⛶ ขยายแผนที่เต็มจอ';
        restoreMapFloatingUiIfNoPopup();
        setTimeout(() => leafletMap?.invalidateSize(), 150);
    }

    function toggleScadaSmartLodMode() {
        lodMode = (lodMode === 'auto') ? 'all' : 'auto';
        localStorage.setItem(LOD_MODE_KEY, lodMode);
        syncLodAndViewportMarkersNow();
        showToast(lodMode === 'auto' ? '🚀 โหมดลดกระตุกอัตโนมัติ: ซ่อนจุดย่อยเมื่อซูมมุมสูง (<13)' : '👁️ แสดงหมุดครบทุกชนิดในทุกระดับซูม');
    }

    function updateLodToolbarButtonUI() {
        const btn = document.getElementById('btnToggleScadaSmartLod');
        if (!btn) return;
        btn.textContent = lodMode === 'auto' ? (hiddenByLodCount > 0 ? `🚀 ลดกระตุก (ย่อ ${hiddenByLodCount})` : '🚀 ลดกระตุก: อัตโนมัติ') : '👁️ หมุด: แสดงครบ';
        btn.className = `bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition border ${lodMode === 'auto' ? 'text-teal-300 border-teal-500/50' : 'text-slate-300 border-slate-600'}`;
    }

    function evaluatePinVisibility(pin, marker, zoom, paddedBounds, totalPins, editModeOn, hasSearchKw) {
        if (!marker || !pin) return { mount: false, hiddenByLod: false };
        if (marker.isPopupOpen?.() || pin.id === currentlyOpenPopupPinId || pin.id === scadaSettings.fromPinId || pin.id === pinMoveState.selectedPinId || isPinLotoLocked(pin)) {
            return { mount: true, hiddenByLod: false };
        }
        if (paddedBounds && !paddedBounds.contains(marker.getLatLng())) return { mount: false, hiddenByLod: false };
        if (lodMode === 'all' || hasSearchKw || scadaSettings.feederFilter !== 'ALL' || simState.active || isExternalSandboxActive() || totalPins < ADAPTIVE_LOD_MIN_PINS || (editModeOn && zoom >= 12)) {
            return { mount: true, hiddenByLod: false };
        }
        const isTap = isPinTTap(pin, labeledPlaces);
        const eqType = pin.scadaNode?.t || (isTap ? 'TAP' : 'PIN'), st = resolveScadaNodeConductingState(eqType, pin.scadaNode?.st);
        if (['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DDE', 'GEN'].includes(eqType) || st === 'F') return { mount: true, hiddenByLod: false };
        const hasBranchBackbone = cachedTopology?.backboneCountByBranch
            ? (cachedTopology.backboneCountByBranch.get(getPinOwnerGroup(pin)) || 0) > 0
            : Boolean(Core?.ramIndex?.hasBackboneSwitches);
        if (zoom < 13) return (!hasBranchBackbone && eqType === 'PIN' && !isTap) ? { mount: true, hiddenByLod: false } : { mount: false, hiddenByLod: true };
        if (zoom < 14 && isTap) return { mount: false, hiddenByLod: true };
        return { mount: true, hiddenByLod: false };
    }

    function isScadaMapContainerZeroSized() {
        const mc = leafletMap?.getContainer?.() || document.getElementById('labeledInteractiveMap');
        if (!mc) return false;
        return mc.clientWidth === 0 || mc.clientHeight === 0;
    }

    function flushDeferredMapRedrawOnVisible() {
        if (!leafletMap || isScadaMapContainerZeroSized()) return;
        leafletMap.invalidateSize({ pan: false, animate: false });
        if (pendingRedrawOnMapVisible) {
            pendingRedrawOnMapVisible = false;
            renderLabeledPlacesList(true);
            renderUnifiedScadaMap(true);
            syncLodAndViewportMarkersNow();
            updatePinTooltipsVisibilityByZoom();
        }
        if (scadaCanvasRenderer?._ctx && scadaCanvasRenderer?._map) {
            scadaCanvasRenderer._redraw();
        }
    }

    function syncLodAndViewportMarkersNow() {
        if (activeDragCleanupFn) return;
        if (!leafletMap || !markersLayer || lodPinPool.size === 0) { hiddenByLodCount = 0; updateLodToolbarButtonUI(); return; }
        if (isScadaMapContainerZeroSized()) { pendingRedrawOnMapVisible = true; return; }
        const zoom = leafletMap.getZoom() ?? 12, paddedBounds = leafletMap.getBounds ? leafletMap.getBounds().pad(0.28) : null;
        const totalPins = lodPinPool.size, editOn = isAnyEditModeActive(), hasKw = Boolean((document.getElementById('searchLabeledPinInput')?.value || '').trim());
        const tipsActive = showAllPinLabels && zoom >= AUTO_LABEL_MIN_ZOOM;
        const useHighAltSwitchGrid = Boolean(
            lodMode === 'auto' &&
            zoom <= 11 &&
            !hasKw &&
            scadaSettings.feederFilter === 'ALL' &&
            !simState.active &&
            !isExternalSandboxActive() &&
            !editOn &&
            totalPins >= ADAPTIVE_LOD_MIN_PINS &&
            typeof leafletMap.latLngToContainerPoint === 'function'
        );
        const gridCellPx = zoom <= 10 ? 34 : 24;
        const occupiedSwitchCells = useHighAltSwitchGrid ? new Map() : null;
        const pendingSwitchCandidates = useHighAltSwitchGrid ? [] : null;
        let skipped = 0;

        const applyMountDecision = (entry, shouldMount) => {
            const mounted = markersLayer.hasLayer(entry.marker);
            if (shouldMount && !mounted) {
                markersLayer.addLayer(entry.marker);
                bindPinDragEventsOnMarker(entry.place.id, entry.marker);
                if (tipsActive) syncSingleMarkerTooltipNow(entry.place, entry.marker);
            } else if (!shouldMount && mounted) {
                markersLayer.removeLayer(entry.marker);
            }
        };

        lodPinPool.forEach((entry) => {
            const pin = entry.place, mk = entry.marker;
            const res = evaluatePinVisibility(pin, mk, zoom, paddedBounds, totalPins, editOn, hasKw);
            if (res.hiddenByLod) {
                skipped++;
                applyMountDecision(entry, false);
                return;
            }
            if (!res.mount) {
                applyMountDecision(entry, false);
                return;
            }
            if (useHighAltSwitchGrid) {
                const eqType = pin.scadaNode?.t || 'PIN', st = pin.scadaNode?.st || 'C';
                const isPinnedImportant = mk.isPopupOpen?.() || pin.id === currentlyOpenPopupPinId || pin.id === scadaSettings.fromPinId || pin.id === pinMoveState.selectedPinId || isPinLotoLocked(pin) || st === 'F' || eqType === 'CB' || eqType === 'RC' || eqType === 'GEN';
                if (isPinnedImportant) {
                    const pt = leafletMap.latLngToContainerPoint(mk.getLatLng());
                    if (pt && isFinite(pt.x) && isFinite(pt.y)) {
                        occupiedSwitchCells.set(`${Math.floor(pt.x / gridCellPx)}_${Math.floor(pt.y / gridCellPx)}`, true);
                    }
                    applyMountDecision(entry, true);
                    return;
                }
                if (['VB', 'VS', 'VSC', 'S', 'DDE'].includes(eqType)) {
                    pendingSwitchCandidates.push(entry);
                    return;
                }
            }
            applyMountDecision(entry, true);
        });

        if (useHighAltSwitchGrid && pendingSwitchCandidates.length > 0) {
            // ให้สวิตช์ปลดแบ่งเขต (N.O. / DDE / st === 'O') ได้สิทธิ์แสดงในช่องกริดมุมสูงก่อนสวิตช์สับปกติ
            pendingSwitchCandidates.sort((a, b) => {
                const aOpen = (resolveScadaNodeConductingState(a.place?.scadaNode?.t, a.place?.scadaNode?.st) === 'O') ? 1 : 0;
                const bOpen = (resolveScadaNodeConductingState(b.place?.scadaNode?.t, b.place?.scadaNode?.st) === 'O') ? 1 : 0;
                return bOpen - aOpen;
            });
            for (let i = 0; i < pendingSwitchCandidates.length; i++) {
                const entry = pendingSwitchCandidates[i];
                const pt = leafletMap.latLngToContainerPoint(entry.marker.getLatLng());
                if (pt && isFinite(pt.x) && isFinite(pt.y)) {
                    const cellKey = `${Math.floor(pt.x / gridCellPx)}_${Math.floor(pt.y / gridCellPx)}`;
                    if (occupiedSwitchCells.has(cellKey)) {
                        skipped++;
                        applyMountDecision(entry, false);
                        continue;
                    }
                    occupiedSwitchCells.set(cellKey, true);
                }
                applyMountDecision(entry, true);
            }
        }

        hiddenByLodCount = skipped;
        updateLodToolbarButtonUI();
    }

    function scheduleLodViewportSync() {
        if (syncMarkersRafId) return;
        syncMarkersRafId = requestAnimationFrame(() => { syncMarkersRafId = null; syncLodAndViewportMarkersNow(); });
    }

    function scheduleViewportLinesRefresh(delayMs = 14) {
        if (activeDragCleanupFn) { pendingRefreshAfterDrag = true; return; }
        if (viewportLinesTimer) clearTimeout(viewportLinesTimer);
        viewportLinesTimer = setTimeout(() => {
            viewportLinesTimer = null;
            renderUnifiedScadaMap(false, true);
        }, delayMs);
    }

    function maybeRefreshViewportLinesOnPan() {
        if (!leafletMap || !scadaSettings.showLines || !lastViewportWireBounds || typeof leafletMap.getBounds !== 'function') return;
        const rawB = leafletMap.getBounds();
        const chkB = (rawB && typeof rawB.pad === 'function') ? rawB.pad(0.08) : rawB;
        if (!chkB || typeof chkB.getSouth !== 'function' || typeof chkB.getNorth !== 'function' || typeof chkB.getWest !== 'function' || typeof chkB.getEast !== 'function') return;
        const s = Number(chkB.getSouth()), n = Number(chkB.getNorth()), w = Number(chkB.getWest()), e = Number(chkB.getEast());
        if (!isFinite(s) || !isFinite(n) || !isFinite(w) || !isFinite(e)) return;
        if (s < lastViewportWireBounds.south || n > lastViewportWireBounds.north || w < lastViewportWireBounds.west || e > lastViewportWireBounds.east) {
            scheduleViewportLinesRefresh(12);
        }
    }

    function initLabeledLeafletMap() {
        const mapContainer = document.getElementById('labeledInteractiveMap');
        if (!mapContainer || typeof L === 'undefined' || leafletMap) return;

        if (L.Popup) {
            L.Popup.prototype.options.autoPanPaddingTopLeft = [10, 64];
            L.Popup.prototype.options.autoPanPaddingBottomRight = [10, 16];
        }

        const defCenter = window.lastKnownTechCoords ? [window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon] : [13.095, 101.125];
        leafletMap = L.map('labeledInteractiveMap', {
            preferCanvas: true,
            fadeAnimation: false,
            markerZoomAnimation: true,
            wheelDebounceTime: 35,
            wheelPxPerZoomLevel: 60
        }).setView(defCenter, 12);
        window.__labeledLeafletMap = leafletMap;

        const fastTileOpts = { keepBuffer: 6, updateWhenZooming: false, updateWhenIdle: true };
        const gStreets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { ...fastTileOpts, maxZoom: 20, attribution: '© Google Maps' }).addTo(leafletMap);
        const gHybrid = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { ...fastTileOpts, maxZoom: 20, attribution: '© Google Maps' });
        const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { ...fastTileOpts, maxZoom: 19, attribution: '© OpenStreetMap' });
        L.control.layers({ '🗺️ แผนที่ถนน (Google)': gStreets, '🛰️ ดาวเทียม+ชื่อถนน (Google)': gHybrid, '🌐 OpenStreetMap': osm }, null, { position: 'topright' }).addTo(leafletMap);

        [['scadaUnifiedLinesPane', 389, false], ['scadaPreviewPane', 392, true], ['scadaWireGrabPane', 415, false], ['scadaWireMovePreviewPane', 420, true], ['scadaPinMovePreviewPane', 422, true], ['scadaWireGripsPane', 625, false]]
            .forEach(([name, z, noPtr]) => { const p = leafletMap.createPane(name); p.style.zIndex = String(z); if (noPtr) p.style.pointerEvents = 'none'; });

        scadaCanvasRenderer = L.canvas({ pane: 'scadaUnifiedLinesPane', padding: 0.5, tolerance: 5 });
        const origFillStroke = scadaCanvasRenderer._fillStroke;
        scadaCanvasRenderer._fillStroke = function (ctx, layer) {
            if (layer?.options && layer.options.opacity === 0 && !layer.options.fill) return;
            return origFillStroke.call(this, ctx, layer);
        };
        ['Click', 'MouseMove'].forEach(evName => {
            const fnKey = '_on' + evName, orig = scadaCanvasRenderer[fnKey];
            if (typeof orig === 'function') scadaCanvasRenderer[fnKey] = function (e) { if (!isAnyEditModeActive()) return orig.call(this, e); };
        });

        unifiedLinesLayer = L.layerGroup().addTo(leafletMap);
        routeLineLayer = L.layerGroup().addTo(leafletMap);
        markersLayer = L.layerGroup().addTo(leafletMap);
        drawPreviewLayer = L.layerGroup().addTo(leafletMap);
        jumperPreviewLayer = L.layerGroup().addTo(leafletMap);
        grabLinesLayer = L.layerGroup().addTo(leafletMap);
        liveDragLayer = L.layerGroup().addTo(leafletMap);
        pinMovePreviewLayer = L.layerGroup().addTo(leafletMap);
        pinSelectionLayer = L.layerGroup().addTo(leafletMap);
        gripsLayer = L.layerGroup().addTo(leafletMap);

        if (!scadaMapResizeObserver && typeof ResizeObserver !== 'undefined') {
            scadaMapResizeObserver = new ResizeObserver(() => {
                if (leafletMap && mapContainer.clientWidth > 0 && mapContainer.clientHeight > 0) {
                    flushDeferredMapRedrawOnVisible();
                }
            });
            scadaMapResizeObserver.observe(mapContainer);
        }

        if (mapContainer.parentElement && !document.getElementById('mapLongPressHintBadge')) {
            const hint = document.createElement('div'); hint.id = 'mapLongPressHintBadge';
            hint.className = 'pointer-events-none absolute top-3 left-14 z-[400] bg-slate-900/80 text-white text-[10px] sm:text-[11px] font-bold px-2.5 py-1 rounded-full shadow-md border border-white/20 flex items-center gap-1';
            hint.innerHTML = '<span>👆 กดค้างบนแผนที่ เพื่อปักหมุดอุปกรณ์ใหม่</span>';
            mapContainer.parentElement.appendChild(hint);
        }

        let lpTimer = null, lpStart = null, lastLpMs = 0;
        const cancelLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } lpStart = null; };
        const isMapInteractiveEl = (el) => Boolean(el?.closest?.('.leaflet-marker-icon, .leaflet-popup, .leaflet-control, button, a'));
        const triggerLongPressAt = (latlng) => {
            if (!latlng || isAnyEditModeActive() || simState.active || isExternalSandboxActive() || isViewerRole() || !canCurrentUserEditScada() || Date.now() - lastLpMs < 900) return;
            lastLpMs = Date.now();
            if (!requireScadaTargetBranchForAdmin('ปักหมุดอุปกรณ์ใหม่บนแผนที่')) return;
            if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) {} }
            clearTempLongPressMarker();
            const ic = L.divIcon({ className: '', html: '<div style="width:32px;height:32px;border-radius:9999px;background:rgba(16,185,129,0.25);border:2px dashed #059669;display:flex;align-items:center;justify-content:center;"><span style="font-size:18px;">📍</span></div>', iconSize: [32, 32], iconAnchor: [16, 16] });
            tempLongPressMarker = L.marker([latlng.lat, latlng.lng], { icon: ic, zIndexOffset: 1000 }).addTo(leafletMap);
            openEquipPinModal(null, latlng.lat, latlng.lng);
        };

        leafletMap.on('contextmenu', (e) => { if (!isMapInteractiveEl(e.originalEvent?.target)) { cancelLp(); triggerLongPressAt(e.latlng); } });
        mapContainer.addEventListener('touchstart', (e) => {
            if (e.touches?.length !== 1 || isMapInteractiveEl(e.target)) return cancelLp();
            lpStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            lpTimer = setTimeout(() => { if (!lpStart || !leafletMap) return; const r = mapContainer.getBoundingClientRect(), ll = leafletMap.containerPointToLatLng(L.point(lpStart.x - r.left, lpStart.y - r.top)); lpStart = null; triggerLongPressAt(ll); }, 600);
        }, { passive: true });
        mapContainer.addEventListener('touchmove', (e) => { if (lpStart && e.touches?.[0] && Math.hypot(e.touches[0].clientX - lpStart.x, e.touches[0].clientY - lpStart.y) > 12) cancelLp(); }, { passive: true });
        ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(ev => mapContainer.addEventListener(ev, cancelLp, { passive: true }));
        mapContainer.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || isMapInteractiveEl(e.target)) return;
            lpStart = { x: e.clientX, y: e.clientY };
            lpTimer = setTimeout(() => { if (!lpStart || !leafletMap) return; const r = mapContainer.getBoundingClientRect(), ll = leafletMap.containerPointToLatLng(L.point(lpStart.x - r.left, lpStart.y - r.top)); lpStart = null; triggerLongPressAt(ll); }, 600);
        });
        mapContainer.addEventListener('mousemove', (e) => { if (lpStart && Math.hypot(e.clientX - lpStart.x, e.clientY - lpStart.y) > 12) cancelLp(); });

        leafletMap.on('movestart zoomstart dragstart popupopen', cancelLp);
        leafletMap.on('zoomstart', () => { if (zoomAnimClearTimer) clearTimeout(zoomAnimClearTimer); mapContainer.classList.add('scada-zoom-animating'); });
        leafletMap.on('zoomend', () => {
            jumperPreviewLayer?.clearLayers(); updatePinTooltipsVisibilityByZoom();
            syncLodAndViewportMarkersNow(); scheduleViewportLinesRefresh(10);
            zoomAnimClearTimer = setTimeout(() => {
                mapContainer.classList.remove('scada-zoom-animating');
                if (!mapContainer.classList.contains('hide-pin-tooltips')) refreshScadaTooltipPositionsNow();
            }, 60);
        });
        leafletMap.on('moveend', () => { scheduleLodViewportSync(); maybeRefreshViewportLinesOnPan(); });
        leafletMap.on('mousemove', (e) => renderLiveDrawCrossoverPreview(e.latlng));
        leafletMap.on('click', (e) => handleMapClickForScada(e));

        leafletMap.on('popupopen', (e) => {
            if (isAnyEditModeActive()) {
                currentlyOpenPopupPinId = null;
                currentlyOpenEdgePopup = null;
                leafletMap?.closePopup();
                return;
            }
            const pEl = e.popup?.getElement?.()?.querySelector('.leaflet-popup-content');
            if (pEl && !pEl.__scrollFixed) {
                pEl.__scrollFixed = true;
                L.DomEvent.disableScrollPropagation(pEl); L.DomEvent.disableClickPropagation(pEl);
                ['touchstart', 'touchmove', 'touchend', 'wheel', 'mousedown'].forEach(ev => pEl.addEventListener(ev, s => s.stopPropagation(), { passive: true }));
            }
            const fBtns = document.getElementById('mapFloatingActionBtns'), hBdg = document.getElementById('mapLongPressHintBadge');
            if (fBtns) { fBtns.style.opacity = '0.12'; fBtns.style.pointerEvents = 'none'; }
            if (hBdg) hBdg.style.opacity = '0';
            setTimeout(() => {
                if (isAnyEditModeActive() || !leafletMap || !e.popup || (typeof e.popup.isOpen === 'function' && !e.popup.isOpen()) || leafletMap._popup !== e.popup) return;
                enhanceOpenedPopup(e.popup);
                const wrap = e.popup.getElement?.()?.querySelector('.leaflet-popup-content-wrapper');
                if (wrap && leafletMap) {
                    const gap = wrap.getBoundingClientRect().top - mapContainer.getBoundingClientRect().top;
                    if (gap < 62) leafletMap.panBy([0, -Math.round(62 - gap)], { animate: true, duration: 0.22 });
                }
            }, 30);
        });
        leafletMap.on('popupclose', () => { if (!isRebuildingUnifiedLines) setTimeout(restoreMapFloatingUiIfNoPopup, 60); });

        injectScadaToolbarUI(); updateMyGpsMarkerOnLeaflet(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
        resumeActiveEquipMapNavIfNeeded(false);
    }

    function updateMyGpsMarkerOnLeaflet() {
        if (!leafletMap || typeof L === 'undefined') return;
        if (!window.lastKnownTechCoords || !window.isGpsTrackingEnabled) {
            if (techSelfMarker) { leafletMap.removeLayer(techSelfMarker); techSelfMarker = null; }
            return;
        }
        const ll = [window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon];
        if (!techSelfMarker) {
            const ic = L.divIcon({ className: '', html: '<div style="width:26px;height:26px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 10px rgba(37,99,235,0.8);display:flex;align-items:center;justify-content:center;font-size:13px;">🚗</div>', iconSize: [26, 26], iconAnchor: [13, 13] });
            techSelfMarker = L.marker(ll, { icon: ic, zIndexOffset: 900 }).addTo(leafletMap).bindPopup('<b>🚗 ตำแหน่งปัจจุบันของคุณ</b>');
        } else techSelfMarker.setLatLng(ll);
    }

    function centerMapOnMyGps() {
        if (!navigator.geolocation) return;
        showToast('⏳ กำลังค้นหาพิกัดปัจจุบันของคุณ...');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (typeof window.recordCurrentTechGpsLocation === 'function') window.recordCurrentTechGpsLocation(pos.coords.latitude, pos.coords.longitude);
                updateMyGpsMarkerOnLeaflet(); leafletMap?.setView([pos.coords.latitude, pos.coords.longitude], 16);
                renderLabeledPlacesList(false); showToast('📍 ซูมไปยังตำแหน่งปัจจุบันแล้ว');
            },
            () => { if (window.lastKnownTechCoords && leafletMap) leafletMap.setView([window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon], 15); else showToast('⚠️ ไม่สามารถดึงพิกัด GPS ได้'); },
            { enableHighAccuracy: true, timeout: 7000 }
        );
    }

    function buildPinBaseMetaSig(place, lat, lon) {
        return `${place.name}|${place.note || ''}|${lat.toFixed(6)},${lon.toFixed(6)}|${getEffectivePinColorKey(place)}|${place.dueDate || ''}|${place.dueColor || ''}|${getPinOwnerGroup(place)}`;
    }

    function buildPinPopupBaseHtml(place) {
        const safeId = escScadaJsAttr(place.id), lat = Number(place.lat).toFixed(6), lon = Number(place.lon).toFixed(6);
        const th = getPinColorTheme(getEffectivePinColorKey(place)), dueHtml = buildDueScheduleBadgeHtml(place);
        const selfNodeId = getPublicEquipNodeIdScada(place, labeledPlaces);
        const selfIdHtml = selfNodeId ? ` <span class="inline-block bg-slate-800 text-amber-300 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded align-middle">รหัส ${escapeHtmlStr(selfNodeId)}</span>` : '';
        const quickColors = ALL_PIN_COLOR_KEYS.map(k => `<button type="button" onclick="quickChangeSinglePinColor('${safeId}', '${k}')" class="text-sm leading-none hover:scale-125 transition" title="เปลี่ยนเฉพาะสีหมุด">${PIN_COLOR_THEMES[k].dot}</button>`).join('');
        return `<div style="font-family:'Prompt',sans-serif;min-width:245px;" class="space-y-1.5 text-xs"><div class="flex items-center justify-between gap-1"><span class="bg-teal-100 text-teal-800 text-[10px] font-bold px-2 py-0.5 rounded">🏢 ${escapeHtmlStr(getPinOwnerGroup(place))}</span><div class="flex items-center gap-2"><button type="button" onclick="copyEquipPinToClipboard('${safeId}')" style="color:#4f46e5;font-weight:700;font-size:11px;">📋 คัดลอก</button><button type="button" onclick="shareEquipPinToLine('${safeId}')" style="color:#00B900;font-weight:700;font-size:11px;">💬 แชร์ LINE</button><button type="button" onclick="openEquipPinModal('${safeId}')" class="equip-real-edit-btn" style="color:#0f766e;font-weight:700;font-size:11px;">✏️ แก้ไข</button></div></div><div class="font-bold text-slate-900 text-sm break-words">${th.dot} ⚡ ${escapeHtmlStr(place.name)}${selfIdHtml}</div>${dueHtml ? `<div>${dueHtml}</div>` : ''}${place.note ? `<div class="text-slate-600 text-[11px] break-words">${escapeHtmlStr(place.note)}</div>` : ''}<div class="text-[10px] text-slate-400">${lat}, ${lon}</div><div class="equip-color-quick-row flex items-center justify-between bg-slate-100 px-2 py-1 rounded-lg"><span class="text-[10px] font-bold text-slate-600">🎨 เฉพาะสีหมุด:</span><div class="flex items-center gap-1">${quickColors}</div></div><div class="pt-1 flex gap-1"><button type="button" onclick="startLabeledPlaceNavigation('${safeId}', false)" style="background:#0d9488;color:#fff;padding:5px 8px;border-radius:8px;font-weight:700;font-size:11px;flex:1;">🚗 เริ่มเดินทาง</button><button type="button" onclick="startLabeledPlaceNavigation('${safeId}', true)" style="background:#2563eb;color:#fff;padding:5px 8px;border-radius:8px;font-weight:700;font-size:11px;flex:1;">🗺️ นำทาง Maps</button></div></div>`;
    }

    function ensureMarkerPopupBound(marker, fallbackPlace = null) {
        if (!marker) return null;
        const pid = marker.__scadaPinId || fallbackPlace?.id;
        const latestPin = (pid && labeledPlaces.find(p => p?.id === pid)) || (pid && lodPinPool.get(pid)?.place) || fallbackPlace;
        if (!latestPin) return marker.getPopup?.() || null;
        const lat = parseFloat(latestPin.lat), lon = parseFloat(latestPin.lon);
        const nextSig = buildPinBaseMetaSig(latestPin, isNaN(lat) ? 0 : lat, isNaN(lon) ? 0 : lon);
        if (!marker.getPopup?.()) {
            marker.__baseMetaSig = nextSig;
            marker.bindPopup(buildPinPopupBaseHtml(latestPin));
            if (typeof marker._openPopup === 'function' && !marker.__editSafeOpenWrapped) {
                const origInternalOpen = marker._openPopup;
                marker.__editSafeOpenWrapped = true;
                marker._openPopup = function (ev) {
                    if (isAnyEditModeActive()) return;
                    ensureMarkerPopupBound(this);
                    return origInternalOpen.call(this, ev);
                };
            }
        } else if (marker.__baseMetaSig !== nextSig && pid !== currentlyOpenPopupPinId && !marker.isPopupOpen?.()) {
            marker.__baseMetaSig = nextSig;
            marker.setPopupContent(buildPinPopupBaseHtml(latestPin));
        }
        return marker.getPopup?.() || null;
    }

    function refreshOpenPinPopupIfNeeded() {
        if (!currentlyOpenPopupPinId) return;
        const mk = markerMapById[currentlyOpenPopupPinId];
        if (!mk || !mk.isPopupOpen?.()) return;
        const latestPin = labeledPlaces.find(p => p?.id === currentlyOpenPopupPinId);
        if (!latestPin) return;
        const lat = parseFloat(latestPin.lat), lon = parseFloat(latestPin.lon);
        const nSt = cachedTopology?.nodeStates?.get(latestPin.id);
        const popSig = `${latestPin.updatedAt || ''}:${buildPinBaseMetaSig(latestPin, isNaN(lat) ? 0 : lat, isNaN(lon) ? 0 : lon)}:${getPinEffectiveDisplayHex(latestPin)}:${JSON.stringify(latestPin.scadaNode || null)}:${nSt?.energized}:${nSt?.isUnmonitored}:${nSt?.primarySource?.breakerId || ''}:${nSt?.primarySource?.km ?? ''}:${nSt?.physSource?.km ?? ''}:${nSt?.isParallel}:${nSt?.isTieTwoSources}:${nSt?.isBackfeed}:${nSt?.genSources?.length || 0}:${nSt?.terminalSources?.length || 0}:${simState.active}:${isExternalSandboxActive()}:${simState.steps.length}`;
        if (mk.__openPopSig === popSig) return;
        mk.__openPopSig = popSig;
        if (!isNaN(lat) && !isNaN(lon)) mk.__baseMetaSig = buildPinBaseMetaSig(latestPin, lat, lon);
        ensureMarkerPopupBound(mk, latestPin);
        const popObj = mk.getPopup?.();
        const prevScroll = popObj?.getElement?.()?.querySelector('.leaflet-popup-content')?.scrollTop || 0;
        mk.setPopupContent(buildPinPopupBaseHtml(latestPin));
        enhanceOpenedPopup(popObj);
        const nextEl = popObj?.getElement?.()?.querySelector('.leaflet-popup-content');
        if (nextEl && prevScroll > 0) nextEl.scrollTop = prevScroll;
    }

    // อัปเดตหมุดเฉพาะจุดที่เปลี่ยนเมื่อชุดรหัสหมุดเดิมไม่เปลี่ยน (ไม่สั่ง clearLayers รื้อ DOM พันจุดตอนกดสับสวิตช์/แขวน LOTO)
    function renderMarkersOnMap(filteredItems, autoFit = false, forceRedraw = false) {
        if (!leafletMap || !markersLayer) return;
        if (activeDragCleanupFn) { pendingRefreshAfterDrag = true; return; }
        if (isScadaMapContainerZeroSized()) { pendingRedrawOnMapVisible = true; return; }
        const allBranchPins = labeledPlaces.filter(canCurrentUserSeeEquipPin);
        cachedTopology = computeUnifiedTopology(allBranchPins);
        const list = Array.isArray(filteredItems) ? filteredItems : filterBranchPinsByActiveFeeder(allBranchPins, cachedTopology);
        ensureScadaTxRecordsIndexed();
        const txSigLen = cachedTxRecordsRawSig ? cachedTxRecordsRawSig.length : 0;
        const newIdSetSig = `${scadaSettings.feederFilter}|${scadaTxWatchOnlyFilter ? 1 : 0}|${txSigLen}|${getActiveEquipScopeLabel()}||` + list.map(p => p.id).join('|');

        if (!forceRedraw && newIdSetSig === lastRenderedMarkersSig) {
            const fitBoundsArr = [];
            list.forEach(place => {
                const lat = parseFloat(place.lat), lon = parseFloat(place.lon);
                if (isNaN(lat) || isNaN(lon)) return;
                fitBoundsArr.push([lat, lon]);
                const poolEntry = lodPinPool.get(place.id);
                if (poolEntry) poolEntry.place = place;
                const mk = markerMapById[place.id];
                if (!mk) return;

                const llSig = `${lat.toFixed(6)},${lon.toFixed(6)}`;
                if (mk.__llSig !== llSig) {
                    mk.__llSig = llSig;
                    mk.setLatLng([lat, lon]);
                }

                const nState = cachedTopology?.nodeStates?.get(place.id);
                const icon = buildUnifiedNodeIcon(place, nState);
                const icSig = `${icon.options.className || ''}::${icon.options.html || ''}`;
                if (mk.__uniIconSig !== icSig) {
                    mk.__uniIconSig = icSig;
                    mk.options.icon = icon;
                    if (mk._map) { mk._initIcon(); mk.update(); bindPinDragEventsOnMarker(place.id, mk); }
                }
                mk.__renderedTopoRef = cachedTopology;
                mk.__renderedPinUpd = `${place.updatedAt || ''}|${getEffectivePinColorKey(place)}`;

                syncSingleMarkerTooltipNow(place, mk, nState);

                if (mk.getPopup?.() && place.id !== currentlyOpenPopupPinId && !mk.isPopupOpen?.()) {
                    const baseMetaSig = buildPinBaseMetaSig(place, lat, lon);
                    if (mk.__baseMetaSig !== baseMetaSig) {
                        mk.__baseMetaSig = baseMetaSig;
                        mk.setPopupContent(buildPinPopupBaseHtml(place));
                    }
                }
            });

            syncLodAndViewportMarkersNow();
            updatePinTooltipsVisibilityByZoom();
            refreshOpenPinPopupIfNeeded();
            restoreMapFloatingUiIfNoPopup();
            if (autoFit && fitBoundsArr.length > 0 && leafletMap.getContainer()?.clientWidth > 0) {
                leafletMap.fitBounds(fitBoundsArr, { padding: [35, 35], maxZoom: 16 });
            }
            return;
        }
        lastRenderedMarkersSig = newIdSetSig;

        const savedPopupId = currentlyOpenPopupPinId;
        const prevOpenPopEl = savedPopupId ? markerMapById[savedPopupId]?.getPopup?.()?.getElement?.()?.querySelector('.leaflet-popup-content') : null;
        const savedPopupScrollTop = prevOpenPopEl ? prevOpenPopEl.scrollTop : 0;

        isRebuildingUnifiedLines = true; markersLayer.clearLayers(); isRebuildingUnifiedLines = false;
        lodPinPool.clear(); markerMapById = {};
        const bounds = [];

        list.forEach(place => {
            const lat = parseFloat(place.lat), lon = parseFloat(place.lon);
            if (isNaN(lat) || isNaN(lon)) return;
            bounds.push([lat, lon]);
            const nState = cachedTopology?.nodeStates?.get(place.id);
            const iconObj = buildUnifiedNodeIcon(place, nState);
            const marker = L.marker([lat, lon], { icon: iconObj });
            marker.__scadaPinId = place.id;
            marker.__llSig = `${lat.toFixed(6)},${lon.toFixed(6)}`;
            marker.__uniIconSig = `${iconObj.options.className || ''}::${iconObj.options.html || ''}`;
            marker.__baseMetaSig = buildPinBaseMetaSig(place, lat, lon);
            marker.__renderedTopoRef = cachedTopology;
            marker.__renderedPinUpd = `${place.updatedAt || ''}|${getEffectivePinColorKey(place)}`;

            if (typeof marker.openPopup === 'function' && !marker.__editSafePublicOpenWrapped) {
                const origPublicOpen = marker.openPopup;
                marker.__editSafePublicOpenWrapped = true;
                marker.openPopup = function (...args) {
                    if (isAnyEditModeActive()) return this;
                    ensureMarkerPopupBound(this, place);
                    return origPublicOpen.apply(this, args);
                };
            }
            marker.on('click', (ev) => {
                if (scadaSettings.drawActive) {
                    if (ev?.originalEvent && typeof L !== 'undefined' && L.DomEvent) {
                        L.DomEvent.stopPropagation(ev.originalEvent);
                    }
                    currentlyOpenPopupPinId = null;
                    leafletMap?.closePopup();
                    handlePinClickedInDrawMode(place.id);
                    return;
                }
                if (isAnyEditModeActive()) return;
                if (!marker.getPopup?.()) {
                    marker.openPopup();
                } else {
                    ensureMarkerPopupBound(marker, place);
                }
            });
            marker.on('popupopen', () => { currentlyOpenPopupPinId = place.id; currentlyOpenEdgePopup = null; });
            marker.on('popupclose', () => { if (!isRebuildingUnifiedLines && currentlyOpenPopupPinId === place.id) currentlyOpenPopupPinId = null; });
            markerMapById[place.id] = marker;
            lodPinPool.set(place.id, { place, marker });
        });

        syncLodAndViewportMarkersNow();
        updatePinTooltipsVisibilityByZoom();
        if (!isAnyEditModeActive() && savedPopupId && markerMapById[savedPopupId]) {
            const savedMk = markerMapById[savedPopupId];
            if (!markersLayer.hasLayer(savedMk)) {
                markersLayer.addLayer(savedMk);
                bindPinDragEventsOnMarker(savedPopupId, savedMk);
                const savedPlace = lodPinPool.get(savedPopupId)?.place || labeledPlaces.find(p => p?.id === savedPopupId);
                if (savedPlace) syncSingleMarkerTooltipNow(savedPlace, savedMk);
            }
            savedMk.openPopup();
            if (savedPopupScrollTop > 0) {
                setTimeout(() => {
                    const nextPopEl = markerMapById[savedPopupId]?.getPopup?.()?.getElement?.()?.querySelector('.leaflet-popup-content');
                    if (nextPopEl) nextPopEl.scrollTop = savedPopupScrollTop;
                }, 40);
            }
        } else if (savedPopupId) currentlyOpenPopupPinId = null;
        restoreMapFloatingUiIfNoPopup();
        if (autoFit && bounds.length > 0 && leafletMap.getContainer()?.clientWidth > 0) leafletMap.fitBounds(bounds, { padding: [35, 35], maxZoom: 16 });
    }

    function fitAllLabeledPinsOnMap() {
        const searchInp = document.getElementById('searchLabeledPinInput');
        if (searchInp && searchInp.value.trim()) { searchInp.value = ''; hideSearchEquipDropdown(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); }
        const branchPins = labeledPlaces.filter(canCurrentUserSeeEquipPin);
        const visible = filterBranchPinsByActiveFeeder(branchPins).filter(p => currentPinColorFilter === 'all' || getEffectivePinColorKey(p) === currentPinColorFilter);
        if (!leafletMap || visible.length === 0) return showToast('⚠️ ไม่มีหมุดอุปกรณ์ไฟฟ้าในวงจร/หมวดที่เลือก');
        renderMarkersOnMap(visible, false, false);
        const bounds = visible.map(p => [p.lat, p.lon]);
        if (scadaSettings.feederFilter === 'ALL' && !isAdminGlobalScope() && window.lastKnownTechCoords && window.isGpsTrackingEnabled) {
            bounds.push([window.lastKnownTechCoords.lat, window.lastKnownTechCoords.lon]);
        }
        leafletMap.invalidateSize();
        leafletMap.fitBounds(bounds, { padding: [35, 35], maxZoom: 16 });
    }

    function ensurePinVisibleThroughColorFilter(place) {
        if (!place) return;
        let needRefresh = false;
        if (scadaSettings.feederFilter !== 'ALL') {
            const matched = getFeederMatchedPinIdsSet(labeledPlaces.filter(canCurrentUserSeeEquipPin), cachedTopology, scadaSettings.feederFilter);
            if (matched && !matched.has(place.id)) {
                scadaSettings.feederFilter = 'ALL';
                const fSel = document.getElementById('scadaFeederFilterSelect');
                if (fSel) fSel.value = 'ALL';
                needRefresh = true;
            }
        }
        if (currentPinColorFilter !== 'all' && getEffectivePinColorKey(place) !== currentPinColorFilter) {
            currentPinColorFilter = 'all';
            updateEquipColorFilterPillsUI();
            needRefresh = true;
        }
        if (needRefresh) {
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
        }
    }

    function focusSinglePinOnMap(placeId) {
        const place = labeledPlaces.find(p => p.id === placeId && canCurrentUserSeeEquipPin(p));
        if (!place || !leafletMap) return;
        ensurePinVisibleThroughColorFilter(place);
        if (!markerMapById[placeId]) {
            const searchInp = document.getElementById('searchLabeledPinInput');
            if (searchInp && searchInp.value.trim()) { searchInp.value = ''; hideSearchEquipDropdown(); }
            renderLabeledPlacesList(true);
        }
        if (window.innerWidth < 1024 && !isMapFullscreen) document.getElementById('labeledInteractiveMap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        leafletMap.invalidateSize();
        leafletMap.setView([place.lat, place.lon], 17);
        const m = markerMapById[placeId];
        if (m) {
            if (!markersLayer.hasLayer(m)) {
                markersLayer.addLayer(m);
                bindPinDragEventsOnMarker(placeId, m);
                syncSingleMarkerTooltipNow(place, m);
            }
            m.openPopup();
        }
    }

    function focusMapOnSearchMatch() {
        hideSearchEquipDropdown();
        const inp = document.getElementById('searchLabeledPinInput');
        const kw = (inp?.value || '').trim().toLowerCase();
        const branchPins = labeledPlaces.filter(canCurrentUserSeeEquipPin);
        const selId = inp?.dataset?.selectedPinId || '';
        if (selId) {
            const exactBySelId = branchPins.find(p => p.id === selId);
            if (exactBySelId && (!kw || matchesPinSearchKeyword(exactBySelId, kw, branchPins))) {
                const pubId = getPublicEquipNodeIdScada(exactBySelId, branchPins);
                focusSinglePinOnMap(exactBySelId.id);
                showToast(`🎯 พบอุปกรณ์: ${exactBySelId.name}${pubId ? ` [${pubId}]` : ''}`);
                return;
            }
        }
        const matches = filterBranchPinsByActiveFeeder(branchPins).filter(p => (currentPinColorFilter === 'all' || getEffectivePinColorKey(p) === currentPinColorFilter) && matchesPinSearchKeyword(p, kw, branchPins));
        if (matches.length === 0) return showToast('⚠️ ไม่พบรหัสอุปกรณ์หรือเลข SCADA ID ที่ค้นหาในหมวด/วงจรนี้');
        if (window.innerWidth < 1024 && !isMapFullscreen) document.getElementById('labeledInteractiveMap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const exactByNodeId = matches.filter(p => String(p.scadaNode?.id || '').trim().toLowerCase() === kw);
        if (exactByNodeId.length === 1) {
            const pubId = getPublicEquipNodeIdScada(exactByNodeId[0], branchPins);
            focusSinglePinOnMap(exactByNodeId[0].id);
            showToast(`🎯 พบอุปกรณ์: ${exactByNodeId[0].name}${pubId ? ` [${pubId}]` : ''}`);
            return;
        }
        if (matches.length === 1) { focusSinglePinOnMap(matches[0].id); showToast(`🎯 พบอุปกรณ์: ${matches[0].name}`); }
        else { renderMarkersOnMap(matches, true, false); showToast(`🗺️ แสดงผลการค้นหาบนแผนที่ ${matches.length} จุด`); }
    }

    function buildSingleEquipCardElement(item) {
        const safeId = escScadaJsAttr(item.id), isCurNav = activeMapNav && activeMapNav.placeId === item.id, th = getPinColorTheme(item.effectiveColor);
        const nd = item.scadaNode || {};
        const pubNodeId = getPublicEquipNodeIdScada(item, labeledPlaces);
        const dispFd = isPinTTap(item, labeledPlaces) ? (resolveLiveTapReceivingFeederScada(item, cachedTopology?.nodeStates?.get(item.id), labeledPlaces) || nd.fd) : nd.fd;
        const distBadge = item.roadKm !== null
            ? `<span class="bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-full">📍 ห่าง ~${item.roadKm.toFixed(1)} กม. (~${item.estMin} นาที)</span>`
            : `<span class="bg-slate-100 text-slate-500 text-[10px] px-2 py-0.5 rounded-full">${Number(item.lat).toFixed(5)}, ${Number(item.lon).toFixed(5)}</span>`;
        const scBadges = [
            pubNodeId ? `<span class="bg-slate-800 text-amber-300 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded">ID ${escapeHtmlStr(pubNodeId)}</span>` : '',
            dispFd ? `<span class="bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold px-1.5 py-0.5 rounded">⚡ ${escapeHtmlStr(dispFd)}</span>` : '',
            isPinLotoLocked(item) ? `<span class="bg-red-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded shadow-sm">🔒 ห้ามสับ: ${escapeHtmlStr(nd.loto)}</span>` : ''
        ].filter(Boolean).join('');
        const colorBtns = ALL_PIN_COLOR_KEYS.map(k => `<button type="button" onclick="quickChangeSinglePinColor('${safeId}', '${k}')" class="text-xs leading-none hover:scale-125 transition ${th.key === k ? 'ring-1 ring-slate-700 rounded-full' : 'opacity-60 hover:opacity-100'}" title="เปลี่ยนเฉพาะสีหมุด">${PIN_COLOR_THEMES[k].dot}</button>`).join('');

        const card = document.createElement('div');
        card.className = `p-3 rounded-2xl border bg-white shadow-sm space-y-2 transition ${isCurNav ? 'border-blue-500 ring-2 ring-blue-100 bg-blue-50/30' : 'border-slate-200 hover:border-teal-300'}`;
        card.innerHTML = `<div class="flex items-start justify-between gap-2"><div class="min-w-0 flex-1 space-y-0.5"><div class="flex items-center gap-1.5 flex-wrap"><span class="bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold px-1.5 py-0.5 rounded">🏢 ${escapeHtmlStr(getPinOwnerGroup(item))}</span><span class="border text-[10px] font-bold px-1.5 py-0.5 rounded ${th.badgeClass}">${th.dot} ${th.name}</span>${scBadges}${buildDueScheduleBadgeHtml(item)}<span class="font-bold text-slate-800 text-xs sm:text-sm break-words">⚡ ${escapeHtmlStr(item.name)}</span></div>${item.note ? `<div class="text-[11px] text-slate-500 break-words">📝 ${escapeHtmlStr(item.note)}</div>` : ''}<div class="flex flex-wrap items-center justify-between gap-2 pt-0.5"><span class="text-[10px] text-slate-400">📍 พิกัด: ${Number(item.lat).toFixed(6)}, ${Number(item.lon).toFixed(6)}</span><div class="equip-color-quick-row flex items-center gap-1 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded-lg"><span class="text-[9px] text-slate-500 font-semibold">สีหมุด:</span>${colorBtns}</div></div></div><div class="shrink-0 flex items-center gap-1">${distBadge}<button type="button" onclick="deleteSingleLabeledPin('${safeId}')" class="equip-real-edit-btn text-slate-300 hover:text-rose-500 px-1 text-sm font-bold">&times;</button></div></div><div class="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100"><div class="flex flex-wrap gap-1.5"><button type="button" onclick="focusSinglePinOnMap('${safeId}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">🎯 ดูบนแมพ</button><button type="button" onclick="openEquipPinModal('${safeId}')" class="equip-real-edit-btn bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">✏️ แก้ไข</button><button type="button" onclick="copyEquipPinToClipboard('${safeId}')" class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">📋 คัดลอก</button><button type="button" onclick="shareEquipPinToLine('${safeId}')" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">💬 แชร์ LINE</button></div><div class="flex gap-1.5">${!isViewerRole() ? `<button type="button" onclick="startLabeledPlaceNavigation('${safeId}', false)" class="bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 px-2.5 py-1.5 rounded-xl text-[11px] font-bold">🚗 ${isCurNav ? 'อัปเดตเวลา' : 'กดออกเดินทาง'}</button>` : ''}<button type="button" onclick="startLabeledPlaceNavigation('${safeId}', true)" class="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-[11px] font-bold shadow-sm">🗺️ นำทาง Maps</button></div></div>`;
        return card;
    }

    function appendNextEquipCardsBatch() {
        const container = document.getElementById('labeledPlacesCardsContainer');
        if (!container || lazyCardsQueue.length === 0) return;
        document.getElementById('equipLazyLoadSentinelBtn')?.remove();

        const nextBatch = lazyCardsQueue.splice(0, CARD_PAGE_BATCH), frag = document.createDocumentFragment();
        nextBatch.forEach(item => frag.appendChild(buildSingleEquipCardElement(item)));
        container.appendChild(frag);
        lazyMountedCount += nextBatch.length;

        if (lazyCardsQueue.length > 0) {
            const btn = document.createElement('button');
            btn.type = 'button'; btn.id = 'equipLazyLoadSentinelBtn'; btn.onclick = appendNextEquipCardsBatch;
            btn.className = 'w-full py-2.5 px-4 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 rounded-xl text-xs font-extrabold transition shadow-sm';
            btn.textContent = `⬇️ แสดงเพิ่มอีก ${Math.min(CARD_PAGE_BATCH, lazyCardsQueue.length)} รายการ (แสดงแล้ว ${lazyMountedCount} จาก ${lazyTotalCount} จุด)`;
            container.appendChild(btn);
            if ('IntersectionObserver' in window) {
                lazyScrollObserver?.disconnect();
                lazyScrollObserver = new IntersectionObserver((entries) => { if (entries.some(e => e.isIntersecting)) appendNextEquipCardsBatch(); }, { rootMargin: '260px' });
                lazyScrollObserver.observe(btn);
            }
        } else { lazyScrollObserver?.disconnect(); lazyScrollObserver = null; }
    }

    function renderLabeledPlacesList(updateMapMarkers = false) {
        loadStoredLabeledPlaces();
        updateMainSwitcherButtonsStyle(); updateAdminBulkColorBarVisibility(); updateEquipColorFilterPillsUI();

        const scopeLabel = getActiveEquipScopeLabel(), grpBadge = document.getElementById('currentEquipGroupHeaderBadge');
        if (grpBadge) grpBadge.textContent = `🏢 ${scopeLabel}`;
        const allBranchPins = labeledPlaces.filter(canCurrentUserSeeEquipPin);
        const realBranchPinsCount = countRealBranchEquipPins(allBranchPins);
        const ttapBranchCount = Math.max(0, allBranchPins.length - realBranchPinsCount);
        cachedTopology = computeUnifiedTopology(allBranchPins);
        if (scadaSettings.feederFilter !== 'ALL') {
            const normFilter = normFd(scadaSettings.feederFilter);
            scadaSettings.feederFilter = (normFilter && cachedTopology.feedersSet.has(normFilter)) ? normFilter : 'ALL';
        }
        const visiblePins = filterBranchPinsByActiveFeeder(allBranchPins, cachedTopology);
        const countBadge = document.getElementById('mapTabPinCountBadge');
        if (countBadge) countBadge.textContent = String(realBranchPinsCount);

        const container = document.getElementById('labeledPlacesCardsContainer'), summaryEl = document.getElementById('labeledListSummaryText');
        if (!container) return;

        const searchInpEl = document.getElementById('searchLabeledPinInput');
        const kw = (searchInpEl?.value || '').trim().toLowerCase();
        const includeTTapInCards = Boolean(kw && /\bt-?tap\b|จุดแทป|แทปสาย|หมุดแทป|^tap\b/i.test(kw));
        const selectedPinId = kw ? (searchInpEl?.dataset?.selectedPinId || '') : '';
        const sortBy = document.getElementById('sortLabeledPinsSelect')?.value || 'nearest';
        const hasValidLastCoords = Boolean(
            window.lastKnownTechCoords &&
            Number.isFinite(Number(window.lastKnownTechCoords.lat)) &&
            Number.isFinite(Number(window.lastKnownTechCoords.lon))
        );
        const startCoord = hasValidLastCoords ? window.lastKnownTechCoords : null;

        const hasExactSelectedInPool = Boolean(selectedPinId && visiblePins.some(p => p.id === selectedPinId && matchesPinSearchKeyword(p, kw, visiblePins)));
        const kwFilteredAll = visiblePins.map(p => {
            const roadKm = startCoord ? Math.max(0.1, calcHaversineKm(startCoord.lat, startCoord.lon, p.lat, p.lon) * 1.35) : null;
            return {
                ...p,
                _isVirtualTap: isPinTTap(p, allBranchPins),
                effectiveColor: getEffectivePinColorKey(p),
                roadKm,
                estMin: roadKm !== null ? Math.max(1, Math.round((roadKm / 45) * 60)) : null
            };
        }).filter(p => hasExactSelectedInPool ? (p.id === selectedPinId) : matchesPinSearchKeyword(p, kw, visiblePins));

        const kwFilteredEquip = kwFilteredAll.filter(p => includeTTapInCards || hasExactSelectedInPool || !p._isVirtualTap);

        const counts = { all: kwFilteredEquip.length, green: 0, yellow: 0, orange: 0, red: 0, blue: 0, purple: 0, brown: 0 };
        kwFilteredEquip.forEach(p => { if (counts[p.effectiveColor] !== undefined) counts[p.effectiveColor]++; });
        ['all', ...ALL_PIN_COLOR_KEYS].forEach(k => { const el = document.getElementById('countPinColor-' + k); if (el) el.textContent = String(counts[k]); });

        const mapFiltered = kwFilteredAll.filter(p => currentPinColorFilter === 'all' || p.effectiveColor === currentPinColorFilter);
        const filtered = kwFilteredEquip.filter(p => currentPinColorFilter === 'all' || p.effectiveColor === currentPinColorFilter);
        if (sortBy === 'nearest' && startCoord) filtered.sort((a, b) => (a.roadKm ?? 99999) - (b.roadKm ?? 99999));
        else filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'th'));

        if (summaryEl) {
            const fdTag = scadaSettings.feederFilter === 'ALL' ? '' : ` • ⚡ วงจร ${scadaSettings.feederFilter}`;
            const cTag = currentPinColorFilter === 'all' ? '' : ` • เฉพาะ${getPinColorTheme(currentPinColorFilter).dot}${getPinColorTheme(currentPinColorFilter).name}`;
            const watchTag = scadaTxWatchOnlyFilter ? ' • ☋ เฝ้าระวังโหลด' : '';
            const isFilteredView = Boolean(kw || currentPinColorFilter !== 'all' || scadaSettings.feederFilter !== 'ALL' || scadaTxWatchOnlyFilter);
            summaryEl.textContent = isFilteredView
                ? `🔍 แสดง ${filtered.length} จุด${fdTag}${cTag}${watchTag} (จาก ${realBranchPinsCount} จุด)`
                : `⚡ อุปกรณ์ไฟฟ้าใน ${scopeLabel} (${realBranchPinsCount} จุด)`;
            summaryEl.title = ttapBranchCount > 0
                ? `อุปกรณ์ไฟฟ้าจริง ${realBranchPinsCount} จุด (ไม่นับรวมจุดเชื่อมสาย T-Tap ${ttapBranchCount} จุด)`
                : `อุปกรณ์ไฟฟ้าจริง ${realBranchPinsCount} จุด`;
        }
        if (updateMapMarkers) renderMarkersOnMap(mapFiltered, false, false);

        const savedWinScrollX = window.scrollX;
        const savedWinScrollY = window.scrollY;
        lazyScrollObserver?.disconnect();
        container.innerHTML = '';
        if (filtered.length === 0) {
            container.innerHTML = `<div class="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500 space-y-2"><div class="text-base font-bold text-slate-600">⚡ ไม่พบรายการอุปกรณ์ไฟฟ้า</div><div class="flex flex-wrap justify-center gap-1.5">${currentPinColorFilter !== 'all' ? `<button type="button" onclick="selectEquipPinColorFilter('all')" class="bg-teal-600 text-white px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm">🔄 แสดงหมุดทุกสี</button>` : ''}${scadaSettings.feederFilter !== 'ALL' ? `<button type="button" onclick="onScadaFeederFilterChange('ALL')" class="bg-indigo-600 text-white px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm">🔌 แสดงทุกวงจร</button>` : ''}</div></div>`;
            if (window.scrollY !== savedWinScrollY) window.scrollTo(savedWinScrollX, savedWinScrollY);
            return;
        }
        lazyCardsQueue = [...filtered]; lazyTotalCount = filtered.length; lazyMountedCount = 0;
        appendNextEquipCardsBatch();
        if (window.scrollY !== savedWinScrollY) window.scrollTo(savedWinScrollX, savedWinScrollY);
    }

    // ========================================================================
    // 9. เอนจินคำนวณการไหลของไฟ (BFS Topology + แยกเบรกเกอร์รายสาขา + ไล่สีรอบเดียวต่อท่อน)
    // ========================================================================
    function propagateColorToConnectedSystem(allPins, startNodeIds, newHex, options = {}) {
        const cleanHex = normHex(newHex);
        if (!cleanHex || !Array.isArray(allPins)) return 0;
        const crossOpen = Boolean(options.crossOpenSwitches);

        const pinById = new Map(), undirAdj = new Map();
        allPins.forEach(p => { if (p?.id && canCurrentUserSeeEquipPin(p)) { pinById.set(p.id, p); undirAdj.set(p.id, []); } });
        pinById.forEach(p => {
            const pGrp = getPinOwnerGroup(p);
            (p.scadaLines || []).forEach((lineObj, edgeIdx) => {
                const dstPin = pinById.get(lineObj?.to);
                if (!lineObj || !dstPin || getPinOwnerGroup(dstPin) !== pGrp) return;
                undirAdj.get(p.id).push({ neighborId: lineObj.to, ownerPin: p, lineObj, edgeIdx });
                undirAdj.get(lineObj.to).push({ neighborId: p.id, ownerPin: p, lineObj, edgeIdx });
            });
        });

        const validStarts = (Array.isArray(startNodeIds) ? startNodeIds : [startNodeIds]).filter(id => pinById.has(id));
        if (validStarts.length === 0) return 0;
        const startSet = new Set(validStarts);
        const isSingleDirectEdit = validStarts.length === 1 && !options.directFromPinId;

        let targetFd = options.directFromPinId && options.directEdgeIdx != null ? normFd(pinById.get(options.directFromPinId)?.scadaLines?.[options.directEdgeIdx]?.fd) : '';
        if (!targetFd) { for (const id of validStarts) { const fd = normFd(pinById.get(id)?.scadaNode?.fd); if (fd) { targetFd = fd; break; } } }

        let allowedBrkId = validStarts.find(id => isBreakerType(pinById.get(id)?.scadaNode?.t)) || null;
        if (!allowedBrkId) {
            const foundBrks = [], bVis = new Set(), bQ = [];
            validStarts.forEach(id => {
                const p = pinById.get(id); if (!p) return;
                const eqT = p.scadaNode?.t || 'PIN';
                if (isAlwaysOpenScadaBoundaryType(eqT)) return;
                const st = resolveScadaNodeConductingState(eqT, p.scadaNode?.st);
                if (!crossOpen && !isBreakerType(eqT) && st !== 'C') return;
                bVis.add(id); bQ.push({ id, dist: 0 });
            });
            for (let h = 0; h < bQ.length; h++) {
                const { id, dist } = bQ[h], p = pinById.get(id); if (!p) continue;
                const eqT = p.scadaNode?.t || 'PIN';
                if (isAlwaysOpenScadaBoundaryType(eqT)) continue;
                const st = resolveScadaNodeConductingState(eqT, p.scadaNode?.st);
                if (isBreakerType(eqT)) { foundBrks.push({ id, st, fd: normFd(p.scadaNode?.fd), dist }); continue; }
                if (!crossOpen && st !== 'C') continue;
                (undirAdj.get(id) || []).forEach(({ neighborId, lineObj }) => {
                    const nbPin = pinById.get(neighborId);
                    if (isAlwaysOpenScadaBoundaryType(nbPin?.scadaNode?.t)) return;
                    if (!lineObj.off && !bVis.has(neighborId)) { bVis.add(neighborId); bQ.push({ id: neighborId, dist: dist + 1 }); }
                });
            }
            if (foundBrks.length > 0) {
                foundBrks.sort((a, b) => ((b.st === 'C' ? 1 : 0) - (a.st === 'C' ? 1 : 0)) || (((targetFd && b.fd === targetFd) ? 1 : 0) - ((targetFd && a.fd === targetFd) ? 1 : 0)) || (a.dist - b.dist));
                allowedBrkId = foundBrks[0].id;
            }
        }

        const visited = new Set(validStarts), queue = [...validStarts];
        const seenEdgeKeys = new Set(), dirtyOwnerPins = new Set();
        let touchedEdges = 0;

        if (options.directFromPinId && options.directEdgeIdx != null) {
            const dOwner = pinById.get(options.directFromPinId), dEdge = dOwner?.scadaLines?.[options.directEdgeIdx];
            if (dEdge) {
                seenEdgeKeys.add(`${dOwner.id}__${options.directEdgeIdx}`);
                if (normHex(dEdge.col) !== cleanHex || dEdge.customSingleCol || dEdge.customOwnerBrk) {
                    dEdge.col = cleanHex;
                    delete dEdge.customSingleCol;
                    delete dEdge.customOwnerBrk;
                    dirtyOwnerPins.add(dOwner);
                }
                touchedEdges++;
            }
        }

        for (let head = 0; head < queue.length; head++) {
            const curId = queue[head], curPin = pinById.get(curId); if (!curPin) continue;
            const eqT = curPin.scadaNode?.t || 'PIN';
            if (isAlwaysOpenScadaBoundaryType(eqT)) continue;
            const st = resolveScadaNodeConductingState(eqT, curPin.scadaNode?.st);
            const isBrk = isBreakerType(eqT);
            if (isBrk && curId !== allowedBrkId && !startSet.has(curId)) continue;
            if (!crossOpen && st !== 'C' && !(isSingleDirectEdit && isBrk && startSet.has(curId))) continue;

            (undirAdj.get(curId) || []).forEach(({ neighborId, ownerPin, lineObj, edgeIdx }) => {
                if (!crossOpen && lineObj.off) return;
                const nb = pinById.get(neighborId); if (!nb) return;
                const eKey = `${ownerPin.id}__${edgeIdx}`;
                if (!seenEdgeKeys.has(eKey)) {
                    seenEdgeKeys.add(eKey);
                    if (normHex(lineObj.col) !== cleanHex || lineObj.customSingleCol || lineObj.customOwnerBrk) {
                        lineObj.col = cleanHex;
                        delete lineObj.customSingleCol;
                        delete lineObj.customOwnerBrk;
                        dirtyOwnerPins.add(ownerPin);
                    }
                    touchedEdges++;
                }
                if (isAlwaysOpenScadaBoundaryType(nb.scadaNode?.t)) return;
                if (isBreakerType(nb.scadaNode?.t) && neighborId !== allowedBrkId && !startSet.has(neighborId)) return;
                if (!visited.has(neighborId)) { visited.add(neighborId); queue.push(neighborId); }
            });
        }

        // ประทับเวลา updatedAt เพียงครั้งเดียวต่อหมุดที่สายไฟเปลี่ยนจริง ไม่บวกเวลาซ้อนทบไปอนาคต
        dirtyOwnerPins.forEach(ownerPin => {
            ownerPin.updatedAt = nextPinUpdatedIso(ownerPin, 50);
        });
        return touchedEdges;
    }

    window.__scadaSanitizePinsHook = function (pinsArr) {
        if (!Array.isArray(pinsArr) || pinsArr.length === 0) return;
        const pinSet = new Set(pinsArr.map(p => p?.id).filter(Boolean)), seenUndir = new Set();
        pinsArr.forEach(p => {
            if (!p || !Array.isArray(p.scadaLines)) return;
            p.scadaLines = p.scadaLines.filter(edge => {
                if (!edge?.to || edge.to === p.id || !pinSet.has(edge.to)) return false;
                const fwd = p.id < edge.to;
                const pair = fwd ? `${p.id}__${edge.to}` : `${edge.to}__${p.id}`;
                const rawW = Array.isArray(edge.w) ? edge.w : [];
                const ordW = (fwd ? rawW : [...rawW].reverse()).map(pt => `${Number(pt[0]).toFixed(5)},${Number(pt[1]).toFixed(5)}`).join(';');
                const effSide = fwd ? (edge.side || 0) : -(edge.side || 0);
                const dk = `${pair}|${normFd(edge.fd)}|${normHex(edge.col) || '#10b981'}|${edge.st || 'oh'}|${effSide}|${ordW}`;
                if (seenUndir.has(dk)) return false;
                seenUndir.add(dk); return true;
            });
        });
    };

    function buildTopologyMemoSig(pins) {
        const parts = [`${getTodayLocalIso()}|${pins.length}`];
        for (let i = 0; i < pins.length; i++) {
            const p = pins[i];
            if (!p) continue;
            const nd = p.scadaNode;
            const lns = p.scadaLines;
            let lnSig = '';
            if (Array.isArray(lns) && lns.length > 0) {
                for (let j = 0; j < lns.length; j++) {
                    const l = lns[j];
                    if (!l) continue;
                    let wSig = '';
                    if (Array.isArray(l.w) && l.w.length > 0) {
                        for (let k = 0; k < l.w.length; k++) {
                            const pt = l.w[k];
                            if (pt) wSig += `${pt[0]},${pt[1]};`;
                        }
                    }
                    lnSig += `${l.to},${l.fd || ''},${l.ph || ''},${l.cb || ''},${l.col || ''},${l.st || ''},${l.lb || ''},${l.side || 0},${l.off || 0},${l.jp || 0},${l.jf || 0},${l.cat || 0},${l.customSingleCol || 0},${l.customOwnerBrk || ''},${l._ttapId || ''},${l._ttapTrunk ? 1 : 0},${l._ttapFromId || ''},[${wSig}]|`;
                }
            }
            parts.push(`${p.id}:${p.ownerGroup || ''}:${p.name}:${p.lat}:${p.lon}:${p.updatedAt || ''}:${p.pinColor || ''}:${p.dueDate || ''}:${p.dueColor || ''}:${p.isTTap ? 1 : 0}:${nd ? `${nd.t},${nd.st},${nd.normSt || ''},${nd.fuse || ''},${nd.kva || ''},${nd.id || ''},${nd.fd || ''},${nd.ph || ''},${nd.col || ''},${nd.lk || ''},${nd.loto || ''},${nd.swAt || ''}` : ''}:${lnSig}`);
        }
        return parts.join('||');
    }

    function sortPhysBrkSources(arr, targetFd) {
        return arr.sort((a, b) => {
            const aZero = a.openCrossed === 0 ? 1 : 0;
            const bZero = b.openCrossed === 0 ? 1 : 0;
            if (aZero !== bZero) return bZero - aZero;
            const aMatch = (targetFd && a.feeder === targetFd) ? 1 : 0;
            const bMatch = (targetFd && b.feeder === targetFd) ? 1 : 0;
            if (aMatch !== bMatch) return bMatch - aMatch;
            if (a.openCrossed !== b.openCrossed) return a.openCrossed - b.openCrossed;
            return (a.nearKm ?? a.km ?? 0) - (b.nearKm ?? b.km ?? 0);
        });
    }

    function computeUnifiedTopology(pinsInput) {
        const isDefaultScope = !Array.isArray(pinsInput);
        const todayIso = getTodayLocalIso();
        if (isDefaultScope && lastFastTopoResult && lastFastTopoPinsRef === labeledPlaces && lastFastTopoRev === scadaDataRevision && lastFastTopoDateIso === todayIso && lastFastTopoResult._scopeKey === getActiveEquipScopeLabel()) {
            return lastFastTopoResult;
        }
        const pins = isDefaultScope ? labeledPlaces.filter(canCurrentUserSeeEquipPin) : pinsInput;
        const memoSig = buildTopologyMemoSig(pins);
        if (topoMemoMap.has(memoSig)) {
            const hit = topoMemoMap.get(memoSig);
            lastFastTopoPinsRef = isDefaultScope ? labeledPlaces : pins;
            lastFastTopoRev = scadaDataRevision;
            lastFastTopoDateIso = todayIso;
            lastFastTopoResult = hit;
            return hit;
        }

        const pinMap = new Map(pins.map(p => [p.id, p])), adjMap = new Map(), edgesList = [], feedersSet = new Set();
        const breakersCountByBranch = new Map(), backboneCountByBranch = new Map();
        pins.forEach(p => {
            adjMap.set(p.id, []);
            const pFd = normFd(p.scadaNode?.fd);
            if (pFd) feedersSet.add(pFd);
        });

        const firstIncidentWireCol = new Map(), fallbackIncidentWireCol = new Map(), firstIncidentWireFd = new Map();
        pins.forEach((fromPin, pIdx) => {
            const fromGrp = getPinOwnerGroup(fromPin);
            (fromPin.scadaLines || []).forEach((edge, edgeIdx) => {
                const toPin = pinMap.get(edge?.to);
                if (!toPin || getPinOwnerGroup(toPin) !== fromGrp) return;
                if (edge.fd) {
                    const nFd = normFd(edge.fd);
                    if (nFd) {
                        feedersSet.add(nFd);
                        if (!edge.off) {
                            if (!firstIncidentWireFd.has(fromPin.id)) firstIncidentWireFd.set(fromPin.id, nFd);
                            if (!firstIncidentWireFd.has(toPin.id)) firstIncidentWireFd.set(toPin.id, nFd);
                        }
                    }
                }
                const eHex = normHex(edge.col);
                if (eHex) {
                    if (!fallbackIncidentWireCol.has(fromPin.id)) fallbackIncidentWireCol.set(fromPin.id, eHex);
                    if (!fallbackIncidentWireCol.has(toPin.id)) fallbackIncidentWireCol.set(toPin.id, eHex);
                    if (!edge.customSingleCol && !edge.off) {
                        if (!firstIncidentWireCol.has(fromPin.id)) firstIncidentWireCol.set(fromPin.id, eHex);
                        if (!firstIncidentWireCol.has(toPin.id)) firstIncidentWireCol.set(toPin.id, eHex);
                    }
                }
                const jp = edge.jp !== undefined ? Number(edge.jp) : (edge.st === 'ug' ? -1 : 0);
                const segKm = calcEdgePolylineDistanceKm(fromPin, edge, toPin);
                const fLat = Number(fromPin.lat), fLon = Number(fromPin.lon), tLat = Number(toPin.lat), tLon = Number(toPin.lon);
                let minLat = Math.min(fLat, tLat), maxLat = Math.max(fLat, tLat), minLon = Math.min(fLon, tLon), maxLon = Math.max(fLon, tLon);
                if (Array.isArray(edge.w)) {
                    for (let wi = 0; wi < edge.w.length; wi++) {
                        const wp = edge.w[wi];
                        if (!wp) continue;
                        const wLat = Number(wp[0]), wLon = Number(wp[1]);
                        if (wLat < minLat) minLat = wLat;
                        if (wLat > maxLat) maxLat = wLat;
                        if (wLon < minLon) minLon = wLon;
                        if (wLon > maxLon) maxLon = wLon;
                    }
                }
                const entry = { edgeKey: `${fromPin.id}__${edgeIdx}`, fromId: fromPin.id, toId: toPin.id, fromPin, toPin, edgeIdx, edge, off: Boolean(edge.off), segKm, minLat, maxLat, minLon, maxLon, orderScore: (jp * 1e15) + (edge.cat || ((pins.length - pIdx) * 100 + edgeIdx)), sourcesMap: new Map(), genSourcesMap: new Map(), physDistByBrk: new Map(), physSourcesMap: new Map() };
                edgesList.push(entry);
                adjMap.get(fromPin.id).push({ neighborId: toPin.id, entry });
                adjMap.get(toPin.id).push({ neighborId: fromPin.id, entry });
            });
        });

        const rawNodes = new Map(), allBreakers = [], closedBreakers = [], closedGens = [];
        pins.forEach(p => {
            const pGrp = getPinOwnerGroup(p);
            const eqType = p?.scadaNode?.t || (isPinTTap(p, pins) ? 'TAP' : 'PIN');
            const st = resolveScadaNodeConductingState(eqType, p?.scadaNode?.st);
            if (['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DDE', 'GEN'].includes(eqType)) {
                backboneCountByBranch.set(pGrp, (backboneCountByBranch.get(pGrp) || 0) + 1);
            }
            rawNodes.set(p.id, { pin: p, ownerGroup: pGrp, eqType, st, conductingMap: new Map(), terminalMap: new Map(), genConductingMap: new Map(), physMap: new Map() });
            if (isBreakerType(eqType)) {
                breakersCountByBranch.set(pGrp, (breakersCountByBranch.get(pGrp) || 0) + 1);
                const ownActiveOut = (p.scadaLines || []).find(l => l && !l.customSingleCol && !l.off && normHex(l.col));
                const ownAnyOut = (p.scadaLines || []).find(l => l && normHex(l.col));
                const fd = normFd(p.scadaNode?.fd) || inferFeederFromCode(p.name) || normFd(ownActiveOut?.fd || ownAnyOut?.fd) || firstIncidentWireFd.get(p.id) || '';
                if (fd) feedersSet.add(fd);
                const wireColor = normHex(ownActiveOut?.col) || firstIncidentWireCol.get(p.id) || normHex(ownAnyOut?.col) || fallbackIncidentWireCol.get(p.id) || null;
                const brk = { breakerId: p.id, name: p.name || 'CB', feeder: fd, wireColor, color: wireColor || '#10b981', st, ownerGroup: pGrp, fullTitle: fd ? `${p.name || 'CB'} (${fd})` : (p.name || 'CB') };
                allBreakers.push(brk); if (st === 'C') closedBreakers.push(brk);
            } else if (eqType === 'GEN' && st === 'C') {
                closedGens.push({ genId: p.id, name: p.name || 'GEN', feeder: normFd(p.scadaNode?.fd) || '' });
            }
        });

        allBreakers.forEach(brk => {
            const vis = new Map([[brk.breakerId, 0]]), q = [{ id: brk.breakerId, d: 0 }];
            for (let h = 0; h < q.length; h++) {
                const { id, d } = q[h];
                (adjMap.get(id) || []).forEach(({ neighborId, entry }) => {
                    if ((entry.physDistByBrk.get(brk.breakerId) ?? Infinity) > d + 1) entry.physDistByBrk.set(brk.breakerId, d + 1);
                    const nb = rawNodes.get(neighborId);
                    if (nb && !isBreakerType(nb.eqType) && !vis.has(neighborId)) { vis.set(neighborId, d + 1); q.push({ id: neighborId, d: d + 1 }); }
                });
            }

            const bestCost = new Map([[brk.breakerId, 0]]);
            rawNodes.get(brk.breakerId)?.physMap.set(brk.breakerId, { ...brk, km: 0, openCrossed: 0, _cost: 0 });
            const pq = [{ id: brk.breakerId, km: 0, openCrossed: 0, cost: 0 }];
            while (pq.length > 0) {
                let minIdx = 0;
                for (let i = 1; i < pq.length; i++) if (pq[i].cost < pq[minIdx].cost) minIdx = i;
                const cur = pq[minIdx]; pq[minIdx] = pq[pq.length - 1]; pq.pop();
                if (cur.cost > (bestCost.get(cur.id) ?? Infinity) + 1e-6) continue;

                (adjMap.get(cur.id) || []).forEach(({ neighborId, entry }) => {
                    const segKm = entry.segKm || 0;
                    const edgeOpen = cur.openCrossed + (entry.off ? 1 : 0);
                    const edgeCost = (edgeOpen * 100000) + cur.km;
                    const prevPE = entry.physSourcesMap.get(brk.breakerId);
                    if (!prevPE || edgeCost < prevPE._cost - 1e-6) {
                        entry.physSourcesMap.set(brk.breakerId, { ...brk, nearKm: cur.km, farKm: cur.km + segKm, nearPinId: cur.id, farPinId: neighborId, openCrossed: edgeOpen, _cost: edgeCost });
                    }
                    const nb = rawNodes.get(neighborId);
                    if (!nb || isBreakerType(nb.eqType)) return;
                    const nextKm = cur.km + segKm;
                    const arrCost = (edgeOpen * 100000) + nextKm;
                    const prevPN = nb.physMap.get(brk.breakerId);
                    if (!prevPN || arrCost < prevPN._cost - 1e-6) {
                        nb.physMap.set(brk.breakerId, { ...brk, km: nextKm, openCrossed: edgeOpen, _cost: arrCost });
                    }
                    const passOpen = edgeOpen + (nb.st === 'C' ? 0 : 1);
                    const nextCost = (passOpen * 100000) + nextKm;
                    if (nextCost < (bestCost.get(neighborId) ?? Infinity) - 1e-6) {
                        bestCost.set(neighborId, nextCost);
                        pq.push({ id: neighborId, km: nextKm, openCrossed: passOpen, cost: nextCost });
                    }
                });
            }
        });

        closedBreakers.forEach(brk => {
            const bestKm = new Map([[brk.breakerId, 0]]);
            rawNodes.get(brk.breakerId)?.conductingMap.set(brk.breakerId, { ...brk, dist: 0, km: 0 });
            const pq = [{ id: brk.breakerId, d: 0, km: 0 }];
            while (pq.length > 0) {
                let minIdx = 0;
                for (let i = 1; i < pq.length; i++) if (pq[i].km < pq[minIdx].km) minIdx = i;
                const { id, d, km } = pq[minIdx]; pq[minIdx] = pq[pq.length - 1]; pq.pop();
                if (km > (bestKm.get(id) ?? Infinity) + 1e-6) continue;

                (adjMap.get(id) || []).forEach(({ neighborId, entry }) => {
                    if (entry.off) return;
                    const segKm = entry.segKm || 0;
                    const nextKm = km + segKm;
                    const nextD = d + 1;
                    const prevES = entry.sourcesMap.get(brk.breakerId);
                    if (!prevES || km < prevES.nearKm - 1e-6) {
                        entry.sourcesMap.set(brk.breakerId, { ...brk, dist: prevES ? Math.min(prevES.dist, nextD) : nextD, km: nextKm, nearKm: km, farKm: nextKm, nearPinId: id, farPinId: neighborId });
                    }
                    const nb = rawNodes.get(neighborId); if (!nb) return;
                    if (nb.st === 'C') {
                        if (nextKm < (bestKm.get(neighborId) ?? Infinity) - 1e-6) {
                            bestKm.set(neighborId, nextKm);
                            nb.conductingMap.set(brk.breakerId, { ...brk, dist: nextD, km: nextKm });
                            pq.push({ id: neighborId, d: nextD, km: nextKm });
                        }
                    } else {
                        const prevTerm = nb.terminalMap.get(brk.breakerId);
                        if (!prevTerm || nextKm < prevTerm.km - 1e-6) {
                            nb.terminalMap.set(brk.breakerId, { ...brk, dist: nextD, km: nextKm });
                        }
                    }
                });
            }
        });

        closedGens.forEach(gen => {
            const vis = new Map([[gen.genId, 0]]), q = [{ id: gen.genId, d: 0 }];
            rawNodes.get(gen.genId)?.genConductingMap.set(gen.genId, { ...gen, dist: 0 });
            for (let h = 0; h < q.length; h++) {
                const { id, d } = q[h];
                (adjMap.get(id) || []).forEach(({ neighborId, entry }) => {
                    if (entry.off) return;
                    if ((entry.genSourcesMap.get(gen.genId)?.dist ?? Infinity) > d + 1) entry.genSourcesMap.set(gen.genId, { ...gen, dist: d + 1 });
                    const nb = rawNodes.get(neighborId);
                    if (!nb || nb.st !== 'C' || isBreakerType(nb.eqType)) return;
                    if (!vis.has(neighborId)) { vis.set(neighborId, d + 1); nb.genConductingMap.set(gen.genId, { ...gen, dist: d + 1 }); q.push({ id: neighborId, d: d + 1 }); }
                });
            }
        });

        const anchorBrkMap = new Map(closedBreakers.map(b => [b.breakerId, b])), condAdj = new Map(), trimmedNodes = new Set(), trimmedEdges = new Set();
        if (closedBreakers.length > 1) {
            rawNodes.forEach((tr, id) => { if (tr.st === 'C') condAdj.set(id, []); });
            edgesList.forEach(entry => { if (!entry.off && condAdj.has(entry.fromId) && condAdj.has(entry.toId)) { condAdj.get(entry.fromId).push({ neighborId: entry.toId, edgeKey: entry.edgeKey }); condAdj.get(entry.toId).push({ neighborId: entry.fromId, edgeKey: entry.edgeKey }); } });
            const deg = new Map(), trimQ = [];
            condAdj.forEach((list, id) => { deg.set(id, list.length); if (!anchorBrkMap.has(id) && list.length <= 1) trimQ.push(id); });
            for (let h = 0; h < trimQ.length; h++) {
                const u = trimQ[h]; if (trimmedNodes.has(u)) continue; trimmedNodes.add(u);
                (condAdj.get(u) || []).forEach(({ neighborId, edgeKey }) => {
                    if (trimmedEdges.has(edgeKey)) return; trimmedEdges.add(edgeKey);
                    if (!anchorBrkMap.has(neighborId) && !trimmedNodes.has(neighborId)) { const nextDeg = (deg.get(neighborId) || 0) - 1; deg.set(neighborId, nextDeg); if (nextDeg <= 1) trimQ.push(neighborId); }
                });
            }
        }
        const reachBrksWithout = (startId, blockedNodeId, blockedEdgeKey) => {
            const found = new Set();
            if (!condAdj.has(startId) || startId === blockedNodeId) return found;
            const vis = new Set([startId]), q = [startId]; if (blockedNodeId) vis.add(blockedNodeId);
            for (let h = 0; h < q.length; h++) {
                const cur = q[h]; if (anchorBrkMap.has(cur)) found.add(cur);
                (condAdj.get(cur) || []).forEach(({ neighborId, edgeKey }) => { if (edgeKey !== blockedEdgeKey && !trimmedEdges.has(edgeKey) && !vis.has(neighborId)) { vis.add(neighborId); q.push(neighborId); } });
            }
            return found;
        };
        const hasDistinctBrkPair = (setA, setB) => { if (!setA.size || !setB.size) return false; for (const a of setA) for (const b of setB) if (a !== b) return true; return false; };

        const edgeStates = new Map();
        edgesList.forEach(entry => {
            const eFd = normFd(entry.edge.fd);
            const sources = Array.from(entry.sourcesMap.values()).sort((a, b) => (a.nearKm - b.nearKm) || (a.dist - b.dist));
            const physSource = sortPhysBrkSources(Array.from(entry.physSourcesMap.values()), eFd)[0] || null;
            const savedCol = normHex(entry.edge.col) || '#10b981';
            const genSources = Array.from(entry.genSourcesMap.values()).sort((a, b) => a.dist - b.dist);
            if (entry.off || sources.length === 0) {
                edgeStates.set(entry.edgeKey, { ...entry, energized: false, color: '#ffffff', savedColor: savedCol, primarySource: null, physSource, sources: [], genSources: entry.off ? [] : genSources, isBackfeed: false, isParallel: false });
                return;
            }
            const prim = sources[0], pDist = entry.physDistByBrk.get(prim.breakerId) ?? 999999;
            const entryOwnerGrp = getPinOwnerGroup(entry.fromPin);
            const isBackfeed = Boolean(
                (eFd && prim.feeder && eFd !== prim.feeder && allBreakers.some(b => b.ownerGroup === entryOwnerGrp && b.breakerId !== prim.breakerId && b.feeder === eFd && !entry.sourcesMap.has(b.breakerId))) ||
                (!entry.edge.customSingleCol && prim.wireColor && savedCol !== prim.wireColor && allBreakers.some(b => b.ownerGroup === entryOwnerGrp && b.breakerId !== prim.breakerId && b.wireColor === savedCol && !entry.sourcesMap.has(b.breakerId) && !(eFd && prim.feeder && eFd === prim.feeder) && (entry.physDistByBrk.get(b.breakerId) ?? Infinity) < pDist))
            );
            const isEdgeParallel = Boolean(sources.length > 1 && !trimmedEdges.has(entry.edgeKey) && condAdj.has(entry.fromId) && condAdj.has(entry.toId) && hasDistinctBrkPair(reachBrksWithout(entry.fromId, entry.toId, entry.edgeKey), reachBrksWithout(entry.toId, entry.fromId, entry.edgeKey)));
            const dispCol = (isBackfeed && !entry.edge.customSingleCol && prim.wireColor) ? prim.wireColor : savedCol;
            edgeStates.set(entry.edgeKey, { ...entry, energized: true, color: dispCol, savedColor: savedCol, primarySource: prim, physSource, sources: isEdgeParallel ? sources : [prim], genSources, isBackfeed, isParallel: isEdgeParallel });
        });

        const nodeStates = new Map();
        let energizedNodes = 0, deenergizedNodes = 0;
        rawNodes.forEach((tr, pinId) => {
            const nFd = normFd(tr.pin.scadaNode?.fd) || inferFeederFromCode(tr.pin.name);
            const cond = Array.from(tr.conductingMap.values()).sort((a, b) => (a.km - b.km) || (a.dist - b.dist));
            const term = Array.from(tr.terminalMap.values()).sort((a, b) => (a.km - b.km) || (a.dist - b.dist));
            const physSource = sortPhysBrkSources(Array.from(tr.physMap.values()), nFd)[0] || null;
            const genSources = Array.from(tr.genConductingMap.values()).sort((a, b) => a.dist - b.dist);
            const ownPinHex = getPinEffectiveDisplayHex(tr.pin), hasNoWire = (adjMap.get(pinId)?.length || 0) === 0;
            const branchHasBreaker = (breakersCountByBranch.get(tr.ownerGroup) || 0) > 0;
            const noBreakerInBranch = !branchHasBreaker && cond.length === 0 && term.length === 0;

            if (isBreakerType(tr.eqType)) {
                if (tr.st === 'C') energizedNodes++; else deenergizedNodes++;
                const openBrkHasBackfeed = tr.st !== 'C' && term.length > 0;
                nodeStates.set(pinId, { eqType: tr.eqType, st: tr.st, energized: tr.st === 'C', isStandalonePin: false, isUnmonitored: false, hasStandbyPower: openBrkHasBackfeed, primaryColor: ownPinHex, secondaryColor: term[0]?.wireColor || null, primarySource: cond[0] || term[0] || null, physSource, conductingSources: cond, terminalSources: term, genSources, isParallel: cond.length > 1, isTieTwoSources: openBrkHasBackfeed, isBackfeed: false });
            } else if (hasNoWire || noBreakerInBranch) {
                nodeStates.set(pinId, { eqType: tr.eqType, st: tr.st, energized: false, isStandalonePin: tr.eqType === 'PIN' && hasNoWire, isUnmonitored: true, hasStandbyPower: false, primaryColor: ownPinHex, secondaryColor: null, primarySource: null, physSource: null, conductingSources: [], terminalSources: [], genSources, isParallel: false, isTieTwoSources: false, isBackfeed: false });
            } else if (cond.length > 0) {
                energizedNodes++;
                const prim = cond[0], expFd = normFd(tr.pin.scadaNode?.fd);
                const isBf = Boolean(expFd && prim.feeder && expFd !== prim.feeder && allBreakers.some(b => b.ownerGroup === tr.ownerGroup && b.breakerId !== prim.breakerId && b.feeder === expFd && !tr.conductingMap.has(b.breakerId)));
                let isNodeParallel = false, secCol = null;
                if (cond.length > 1 && !trimmedNodes.has(pinId) && condAdj.has(pinId)) {
                    const branchSets = [];
                    (condAdj.get(pinId) || []).forEach(({ neighborId, edgeKey }) => { if (!trimmedEdges.has(edgeKey)) { const bs = reachBrksWithout(neighborId, pinId, edgeKey); if (bs.size > 0) branchSets.push(bs); } });
                    for (let i = 0; i < branchSets.length && !isNodeParallel; i++) for (let j = i + 1; j < branchSets.length; j++) if (hasDistinctBrkPair(branchSets[i], branchSets[j])) { isNodeParallel = true; break; }
                    if (isNodeParallel) secCol = cond.find(c => c.breakerId !== prim.breakerId)?.wireColor || '#f59e0b';
                }
                nodeStates.set(pinId, { eqType: tr.eqType, st: tr.st, energized: true, isStandalonePin: false, isUnmonitored: false, hasStandbyPower: false, primaryColor: ownPinHex, secondaryColor: secCol, primarySource: prim, physSource, conductingSources: isNodeParallel ? cond : [prim], terminalSources: term, genSources, isParallel: isNodeParallel, isTieTwoSources: false, isBackfeed: isBf });
            } else if (term.length > 0) {
                deenergizedNodes++;
                const liveNeighborBrkSets = new Map();
                (adjMap.get(pinId) || []).forEach(({ neighborId, entry }) => { if (!entry.off && !liveNeighborBrkSets.has(neighborId)) { const nb = rawNodes.get(neighborId); if (nb && nb.st === 'C' && nb.conductingMap.size > 0) liveNeighborBrkSets.set(neighborId, new Set(nb.conductingMap.keys())); } });
                const sideSets = Array.from(liveNeighborBrkSets.values());
                let isRealTieTwoSources = false;
                if (term.length >= 2 && sideSets.length >= 2) { for (let i = 0; i < sideSets.length && !isRealTieTwoSources; i++) for (let j = i + 1; j < sideSets.length; j++) if (hasDistinctBrkPair(sideSets[i], sideSets[j])) { isRealTieTwoSources = true; break; } }
                const dispTerms = isRealTieTwoSources ? term : [term[0]];
                nodeStates.set(pinId, { eqType: tr.eqType, st: tr.st, energized: false, isStandalonePin: false, isUnmonitored: false, hasStandbyPower: true, primaryColor: ownPinHex, secondaryColor: isRealTieTwoSources ? (term.find(t => t.breakerId !== term[0].breakerId)?.wireColor || '#f59e0b') : null, primarySource: term[0], physSource, conductingSources: [], terminalSources: dispTerms, genSources, isParallel: false, isTieTwoSources: isRealTieTwoSources, isBackfeed: false });
            } else {
                deenergizedNodes++;
                nodeStates.set(pinId, { eqType: tr.eqType, st: tr.st, energized: false, isStandalonePin: false, isUnmonitored: false, hasStandbyPower: false, primaryColor: ownPinHex, secondaryColor: null, primarySource: null, physSource, conductingSources: [], terminalSources: [], genSources, isParallel: false, isTieTwoSources: false, isBackfeed: false });
            }
        });

        const result = {
            _topoUid: ++topoUidSeq,
            _scopeKey: getActiveEquipScopeLabel(),
            pinMap, nodeStates, edgeStates, edgesList, feedersSet,
            breakersCountByBranch, backboneCountByBranch,
            stats: { totalBreakers: allBreakers.length, closedBreakers: closedBreakers.length, totalEdges: edgesList.length, energizedNodes, deenergizedNodes }
        };
        if (topoMemoMap.size >= 4) topoMemoMap.delete(topoMemoMap.keys().next().value);
        topoMemoMap.set(memoSig, result);
        lastFastTopoPinsRef = isDefaultScope ? labeledPlaces : pins;
        lastFastTopoRev = scadaDataRevision;
        lastFastTopoDateIso = todayIso;
        lastFastTopoResult = result;
        return result;
    }

    function buildUnifiedNodeIcon(pin, nState) {
        const nd = pin?.scadaNode || {}, eqType = nState?.eqType || nd.t || (isPinTTap(pin, labeledPlaces) ? 'TAP' : 'PIN');
        const st = nState?.st || resolveScadaNodeConductingState(eqType, nd.st);
        const ownCol = getPinEffectiveDisplayHex(pin);
        const lotoBadge = isPinLotoLocked(pin) ? `<div class="scada-loto-badge" title="🔒 ป้ายล็อกห้ามสับ: ${escapeHtmlStr(nd.loto)}">🔒</div>` : '';
        const warnDot = nd.lk ? `<div class="scada-warn-dot" title="${escapeHtmlStr(nd.lk)}">!</div>` : '';
        const tieBadge = (!isBreakerType(eqType) && nState?.isTieTwoSources) ? `<div class="scada-tie-badge">⚡${nState.terminalSources.length}</div>` : '';
        const txIns = getScadaPinTxLoadInsight(pin, eqType);
        const txLoadBadge = (txIns && (txIns.level === 'crit' || txIns.level === 'warn' || txIns.isOverdue1Yr))
            ? `<div style="position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:${txIns.level === 'crit' ? '#dc2626' : (txIns.level === 'warn' ? '#f59e0b' : '#7c3aed')};color:${txIns.level === 'warn' ? '#0f172a' : '#fff'};font-size:8.5px;font-weight:900;line-height:1;padding:1.5px 4.5px;border-radius:9999px;border:1.5px solid #fff;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.48);z-index:9;pointer-events:none;">${txIns.level === 'crit' ? `🔴${Math.round(txIns.maxPct)}%` : (txIns.level === 'warn' ? `🟠${Math.round(txIns.maxPct)}%` : '⏳>1ปี')}</div>`
            : '';
        const txRingCss = (txIns && txIns.level === 'crit')
            ? 'box-shadow:0 0 0 3px #ef4444,0 3px 10px rgba(220,38,38,0.65);'
            : ((txIns && txIns.level === 'warn') ? 'box-shadow:0 0 0 2.5px #f59e0b,0 3px 8px rgba(245,158,11,0.55);' : '');

        if (eqType === 'PIN') {
            const isWiredDead = !nState?.isStandalonePin && !nState?.isUnmonitored && !nState?.energized;
            const pinBg = isWiredDead ? '#ffffff' : ownCol, pinBrd = isWiredDead ? `2.5px solid ${ownCol}` : '2px solid #ffffff';
            return L.divIcon({ className: isWiredDead ? 'scada-deenergized-pin' : '', html: `<div style="position:relative;width:28px;height:28px;"><div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 2px;transform:rotate(-45deg);background:${pinBg};border:${pinBrd};${txRingCss || 'box-shadow:0 3px 8px rgba(0,0,0,0.38);'}display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);${isWiredDead ? 'font-size:12px;opacity:0.85;' : 'font-size:13px;'}">⚡</span></div>${txLoadBadge}${lotoBadge}${warnDot}${tieBadge}</div>`, iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26] });
        }
        if (isBreakerType(eqType)) {
            const isC = st === 'C', isF = st === 'F', bg = isF ? '#ef4444' : (isC ? ownCol : '#ffffff'), brd = isF ? '2.5px solid #fde047' : (isC ? '2.5px solid #ffffff' : `3px solid ${ownCol}`);
            const rev = (!isC && nState?.terminalSources?.length > 0 && !nd.lk) ? '<div class="scada-warn-dot" title="มีไฟย้อนมารอที่ขั้วเบรกเกอร์">⚡</div>' : warnDot;
            return L.divIcon({ className: '', html: `<div class="scada-sym-wrap"><div class="scada-sym-breaker" style="background:${bg};border:${brd};color:${(isC || isF) ? '#fff' : '#0f172a'};">CB</div>${lotoBadge}${rev}</div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14] });
        }
        const isUnmon = Boolean(nState?.isUnmonitored), isEn = Boolean(nState?.energized || (isUnmon && st === 'C')), hasSb = Boolean(nState?.hasStandbyPower || (isUnmon && st === 'O'));
        const isFaultSt = st === 'F', pCol = ownCol, sCol = nState?.secondaryColor;
        const bg = isEn ? pCol : (isFaultSt ? '#fef2f2' : '#ffffff');
        const brd = isEn ? '2px solid #ffffff' : (isFaultSt ? '2.5px solid #ef4444' : (hasSb ? `3px solid ${pCol}` : '2.5px solid #334155'));
        const fg = isEn ? '#ffffff' : (isFaultSt ? '#dc2626' : (hasSb ? '#0f172a' : '#334155'));
        const shd = txRingCss || (sCol && (isEn || hasSb) ? `box-shadow:0 0 0 2.5px ${sCol},0 2px 6px rgba(0,0,0,0.45);` : '');
        const wCls = (isEn || hasSb || isFaultSt || eqType === 'DDE') ? '' : 'scada-deenergized-pin';

        if (eqType === 'DDE') {
            const leftStroke = hasSb ? (normHex(nState?.terminalSources?.[0]?.wireColor) || pCol) : '#64748b';
            const rightStroke = nState?.isTieTwoSources ? (normHex(sCol) || '#f59e0b') : '#94a3b8';
            const ddeBorder = nState?.isTieTwoSources ? '2.5px solid #e11d48' : (hasSb ? `2.5px solid ${leftStroke}` : '2.5px solid #475569');
            const ddeTag = `<div style="position:absolute;bottom:-9px;left:50%;transform:translateX(-50%);background:#e11d48;color:#fff;font-size:7.5px;font-weight:900;line-height:1;padding:1px 4px;border-radius:4px;border:1px solid #fff;letter-spacing:0.03em;box-shadow:0 1px 4px rgba(0,0,0,0.45);pointer-events:none;">DDE</div>`;
            return L.divIcon({
                className: wCls,
                html: `<div class="scada-sym-dde-wrap"><div class="scada-sym-dde" style="background:#ffffff;border:${ddeBorder};${shd}"><svg width="26" height="14" viewBox="0 0 30 16"><path d="M1.5 8 H10.5 M10.5 2.5 V13.5" fill="none" stroke="${leftStroke}" stroke-width="2.8" stroke-linecap="round"/><line x1="15" y1="2" x2="15" y2="14" stroke="#e11d48" stroke-width="1.3" stroke-dasharray="2,2"/><path d="M19.5 2.5 V13.5 M19.5 8 H28.5" fill="none" stroke="${rightStroke}" stroke-width="2.8" stroke-linecap="round"/></svg></div>${ddeTag}${lotoBadge}${warnDot}${tieBadge}</div>`,
                iconSize: [34, 24],
                iconAnchor: [17, 12],
                popupAnchor: [0, -14]
            });
        }
        if (eqType === 'TAP') return L.divIcon({ className: wCls, html: `<div class="scada-sym-tap-wrap"><div class="scada-sym-tap-dot" style="background:${bg};border:${isEn ? '2px solid #fff' : (isFaultSt ? '2px solid #ef4444' : (hasSb ? `2px solid ${pCol}` : '2px solid #334155'))};${shd}"></div>${lotoBadge}${warnDot}${tieBadge}</div>`, iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -10] });
        if (eqType === 'S') return L.divIcon({ className: wCls, html: `<div class="scada-sym-knife-wrap"><div class="scada-sym-knife" style="background:${bg};border:${brd};${shd}"><svg width="24" height="13" viewBox="0 0 28 16"><path d="${st === 'C' ? 'M2 10 H26' : 'M2 12 H9.5 L16.5 3.5 M19 12 H26'}" fill="none" stroke="${fg}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.5" cy="${st === 'C' ? 10 : 12}" r="1.7" fill="${fg}"/><circle cx="18.5" cy="${st === 'C' ? 10 : 12}" r="1.7" fill="${fg}"/></svg></div>${lotoBadge}${warnDot}${tieBadge}</div>`, iconSize: [32, 22], iconAnchor: [16, 11], popupAnchor: [0, -13] });

        const shape = eqType === 'VS' ? `<div class="scada-sym-diamond" style="background:${bg};border:${brd};${shd}"></div>`
            : (eqType === 'VSC' ? `<div class="scada-sym-circle" style="background:${bg};border:${brd};${shd}"></div>`
            : (eqType === 'TR' ? `<div class="scada-sym-tr" style="background:${bg};border:${brd};color:${fg};${shd}">TR</div>`
            : (eqType === 'DF' ? `<div class="scada-sym-fuse" style="background:${bg};border:${brd};color:${fg};${shd}">&amp;</div>`
            : (eqType === 'VB' ? `<div class="scada-sym-vb" style="background:${bg};border:${brd};color:${fg};${shd}">VB</div>`
            : `<div class="scada-sym-circle" style="background:${bg};border:${brd};color:${fg};${shd}">G</div>`))));
        return L.divIcon({ className: wCls, html: `<div class="scada-sym-wrap">${shape}${txLoadBadge}${lotoBadge}${warnDot}${tieBadge}</div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14] });
    }

    function buildUnifiedTooltipHtml(pin, nState) {
        const nd = pin?.scadaNode || {}, eqType = nState?.eqType || nd.t || 'PIN', st = nState?.st || resolveScadaNodeConductingState(eqType, nd.st);
        const pubNodeId = getPublicEquipNodeIdScada(pin, labeledPlaces);
        const nodePh = normPhaseCodeScada(nd.ph);
        const phSuffix = nodePh !== 'ABC' ? ` [${getScadaPhaseMeta(nodePh).pillText}]` : '';
        const sym = { CB: '■', RC: '■', VB: '▣', VS: '◆', VSC: st === 'O' ? '○' : '●', S: '_/&nbsp;&nbsp;_', DDE: '╣╠', DF: '&amp;', TR: '☋', GEN: 'Ⓖ', PIN: '⚡' }[eqType] || '⚡';
        const lotoPrefix = isPinLotoLocked(pin) ? '🔒[ห้ามสับ] ' : '';
        if (eqType === 'DDE') {
            const hasIdInName = pubNodeId && String(pin.name || '').toUpperCase().includes(String(pubNodeId).toUpperCase());
            const idPart = (pubNodeId && !hasIdInName) ? ` [ID ${escapeHtmlStr(pubNodeId)}]` : '';
            const ddeTail = nState?.isTieTwoSources
                ? ' (ปลายสายชน 2 แหล่ง)'
                : (nState?.hasStandbyPower ? ' (ปลายสายชนกัน)' : ' (ปลายสายชน • ไม่มีไฟ)');
            return `${lotoPrefix}${sym} ${escapeHtmlStr(pin.name)}${idPart}${phSuffix}${ddeTail}`;
        }
        if (nState?.isStandalonePin || (nState?.isUnmonitored && (eqType === 'PIN' || eqType === 'TR'))) return `${lotoPrefix}${sym} ${escapeHtmlStr(pin.name)}${pubNodeId ? ` [ID ${escapeHtmlStr(pubNodeId)}]` : ''}${phSuffix}`;
        if (nState?.isUnmonitored) return `${lotoPrefix}${sym} ${escapeHtmlStr(pin.name)}${pubNodeId ? ` [ID ${escapeHtmlStr(pubNodeId)}]` : ''}${phSuffix}${st === 'O' ? ' (ปลด)' : (st === 'F' ? (eqType === 'DF' ? ' (ฟิวส์ขาด)' : ' (ทริป/ชำรุด)') : '')}`;
        const genWarn = (!nState?.energized && nState?.genSources?.length) ? ` (⚠️ ระวังไฟย้อน GEN: ${escapeHtmlStr(nState.genSources[0].name)})` : '';
        const tail = isBreakerType(eqType) ? (st === 'C' ? ' (CB จ่ายไฟ)' : (nState?.terminalSources?.length ? ` (CB ${st === 'F' ? 'ทริป' : 'ปลด'} • ไฟย้อนรอ: ${escapeHtmlStr(nState.terminalSources[0].name)})` : (st === 'F' ? ' (CB ทริป!)' : ' (CB ปลด)')))
            : (nState?.energized ? (nState.isBackfeed && nState.primarySource ? ` (ไฟย้อน: ${escapeHtmlStr(nState.primarySource.name)})` : (nState.isParallel ? ' (ขนานไฟ 2 CB)' : ''))
            : (nState?.hasStandbyPower ? (nState.isTieTwoSources ? ` (N.O. ชนไฟ: ${escapeHtmlStr(nState.terminalSources[0]?.name || 'CB1')} ↔ ${escapeHtmlStr(nState.terminalSources[1]?.name || 'CB2')})` : ` (N.O. รอไฟ: ${escapeHtmlStr(nState.primarySource?.name || 'CB')})`)
            : (st === 'O' ? ` (ปลด • ไม่มีไฟ)${genWarn}` : (st === 'F' && eqType === 'DF' ? ` (ฟิวส์ขาด)${genWarn}` : ` (⚪ ไม่มีไฟ)${genWarn}`))));
        return `${lotoPrefix}${sym} ${escapeHtmlStr(pin.name)}${pubNodeId ? ` [ID ${escapeHtmlStr(pubNodeId)}]` : ''}${phSuffix}${tail}`;
    }

    function computePxBounds(pts) {
        if (!pts || !pts.length) return null;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            const x = pts[i].x, y = pts[i].y;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
        return { minX, minY, maxX, maxY };
    }

    function buildCumLengths(pts) { const c = [0]; for (let i = 0; i < pts.length - 1; i++) c.push(c[i] + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y)); return c; }
    function getPointAtArcLength(pts, cum, s) {
        const tot = cum[cum.length - 1] || 0;
        if (s <= 0 || pts.length < 2) return { x: pts[0].x, y: pts[0].y, idx: 0 };
        if (s >= tot) return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, idx: pts.length - 2 };
        for (let i = 0; i < cum.length - 1; i++) if (s >= cum[i] && s <= cum[i + 1]) { const t = (cum[i + 1] - cum[i]) > 1e-6 ? (s - cum[i]) / (cum[i + 1] - cum[i]) : 0; return { x: pts[i].x + t * (pts[i + 1].x - pts[i].x), y: pts[i].y + t * (pts[i + 1].y - pts[i].y), idx: i }; }
        return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, idx: pts.length - 2 };
    }
    function slicePolylineByArc(pts, cum, s1, s2) {
        if (s2 <= s1 + 0.05) return [];
        const p1 = getPointAtArcLength(pts, cum, s1), p2 = getPointAtArcLength(pts, cum, s2), out = [{ x: p1.x, y: p1.y }];
        for (let i = p1.idx + 1; i <= p2.idx; i++) if (cum[i] > s1 + 0.05 && cum[i] < s2 - 0.05) out.push({ x: pts[i].x, y: pts[i].y });
        out.push({ x: p2.x, y: p2.y }); return out;
    }

    function applyPixelLaneOffset(pxPts, offsetPx) {
        if (!pxPts || pxPts.length < 2 || Math.abs(offsetPx) < 0.25) return pxPts.slice();
        const cum = buildCumLengths(pxPts), tot = cum[cum.length - 1];
        if (tot < 8) return pxPts.slice();
        const eff = tot < 26 ? offsetPx * (tot / 26) : offsetPx, lead = Math.min(11, tot * 0.22);
        const core = slicePolylineByArc(pxPts, cum, lead, Math.max(lead + 0.5, tot - lead));
        if (core.length < 2) return pxPts.slice();
        const norms = [];
        for (let i = 0; i < core.length - 1; i++) { const dx = core[i + 1].x - core[i].x, dy = core[i + 1].y - core[i].y, l = Math.hypot(dx, dy); norms.push(l < 1e-5 ? (norms[norms.length - 1] || { x: 0, y: -1 }) : { x: -dy / l, y: dx / l }); }
        const shifted = core.map((pt, idx) => {
            const n1 = norms[Math.max(0, idx - 1)], n2 = norms[Math.min(norms.length - 1, idx)];
            let bx = n1.x + n2.x, by = n1.y + n2.y, bl = Math.hypot(bx, by);
            if (bl < 1e-5) { bx = n1.x; by = n1.y; } else { bx /= bl; by /= bl; }
            const m = Math.min(1.55, 1 / Math.max(0.55, bx * n1.x + by * n1.y));
            return { x: pt.x + bx * eff * m, y: pt.y + by * eff * m };
        });
        return [pxPts[0], ...shifted, pxPts[pxPts.length - 1]];
    }

    function getItemBasePxPts(it, zoomOpt = null) {
        if (Array.isArray(it?.basePxPts)) return it.basePxPts;
        if (leafletMap && typeof L !== 'undefined' && Array.isArray(it?.rawLL)) {
            const z = zoomOpt !== null ? zoomOpt : leafletMap.getZoom();
            it.basePxPts = it.rawLL.map(c => leafletMap.project(L.latLng(c[0], c[1]), z));
            return it.basePxPts;
        }
        return [
            { x: Number(it?.entry?.fromPin?.lon || 0), y: -Number(it?.entry?.fromPin?.lat || 0) },
            { x: Number(it?.entry?.toPin?.lon || 0), y: -Number(it?.entry?.toPin?.lat || 0) }
        ];
    }

    function computeLaneOffsetsPx(items, gap, zoomOpt = null) {
        const n = items.length, offsets = new Array(n).fill(0);
        if (!n) return offsets;
        if (!scadaSettings.antiOverlap) {
            for (let i = 0; i < n; i++) offsets[i] = (items[i].entry.edge.side || 0) * gap;
            return offsets;
        }
        const pairGroups = new Map();
        for (let i = 0; i < n; i++) {
            const e = items[i].entry;
            const key = e.fromId < e.toId ? `${e.fromId}\0${e.toId}` : `${e.toId}\0${e.fromId}`;
            let grp = pairGroups.get(key);
            if (!grp) { grp = []; pairGroups.set(key, grp); }
            grp.push(i);
        }
        pairGroups.forEach((comp) => {
            if (comp.length === 1) {
                const idx = comp[0];
                offsets[idx] = (items[idx].entry.edge.side || 0) * gap;
                return;
            }
            comp.sort((a, b) => ((items[a].entry.edge.side || 0) - (items[b].entry.edge.side || 0)) || normFd(items[a].entry.edge.fd).localeCompare(normFd(items[b].entry.edge.fd)));
            const ref = getItemBasePxPts(items[comp[0]], zoomOpt);
            const rvx = ref[ref.length - 1].x - ref[0].x, rvy = ref[ref.length - 1].y - ref[0].y;
            comp.forEach((idx, rnk) => {
                const p = getItemBasePxPts(items[idx], zoomOpt);
                const sgn = ((p[p.length - 1].x - p[0].x) * rvx + (p[p.length - 1].y - p[0].y) * rvy) >= 0 ? 1 : -1;
                offsets[idx] = (rnk - (comp.length - 1) / 2) * gap * sgn;
            });
        });
        return offsets;
    }

    function buildWholePolylineJumperArcs(myPts, myMeta, underItems, radPx, flipDir) {
        if (!scadaSettings.autoJumper || !underItems?.length || !myPts || myPts.length < 2) return { segments: [myPts], bridges: [], jointDots: [] };
        const myBox = computePxBounds(myPts);
        if (!myBox) return { segments: [myPts], bridges: [], jointDots: [] };
        const nearUnder = underItems.filter(un => !un.bbox || !(un.bbox.maxX < myBox.minX - 2 || un.bbox.minX > myBox.maxX + 2 || un.bbox.maxY < myBox.minY - 2 || un.bbox.minY > myBox.maxY + 2));
        if (!nearUnder.length) return { segments: [myPts], bridges: [], jointDots: [] };

        const cum = buildCumLengths(myPts), tot = cum[cum.length - 1];
        if (tot < radPx * 2.4) return { segments: [myPts], bridges: [], jointDots: [] };
        const hits = [];
        for (let i = 0; i < myPts.length - 1; i++) {
            const A1 = myPts[i], A2 = myPts[i + 1], ax = A2.x - A1.x, ay = A2.y - A1.y, lA = cum[i + 1] - cum[i];
            if (lA < 0.5) continue;
            const sMinX = Math.min(A1.x, A2.x) - 1, sMaxX = Math.max(A1.x, A2.x) + 1, sMinY = Math.min(A1.y, A2.y) - 1, sMaxY = Math.max(A1.y, A2.y) + 1;
            nearUnder.forEach(un => {
                if (un.bbox && (un.bbox.maxX < sMinX || un.bbox.minX > sMaxX || un.bbox.maxY < sMinY || un.bbox.minY > sMaxY)) return;
                for (let k = 0; k < un.pxPts.length - 1; k++) {
                    const B1 = un.pxPts[k], B2 = un.pxPts[k + 1], bx = B2.x - B1.x, by = B2.y - B1.y, lB = Math.hypot(bx, by), den = ax * by - ay * bx;
                    if (lB < 0.5 || Math.abs(den) < 1e-5 || Math.abs(den) / (lA * lB) < 0.17) continue;
                    const ta = ((B1.x - A1.x) * by - (B1.y - A1.y) * bx) / den, tb = ((B1.x - A1.x) * ay - (B1.y - A1.y) * ax) / den;
                    if (ta < -0.002 || ta > 1.002 || tb < -0.002 || tb > 1.002) continue;
                    const s = cum[i] + Math.max(0, Math.min(1, ta)) * lA;
                    if (s < radPx + 3.5 || s > tot - (radPx + 3.5)) continue;
                    if (myMeta && un.meta && (((myMeta.fromId === un.meta.fromId || myMeta.fromId === un.meta.toId) && s < 16) || ((myMeta.toId === un.meta.fromId || myMeta.toId === un.meta.toId) && (tot - s) < 16))) continue;
                    if (!hits.some(p => Math.abs(p - s) < 3.2)) hits.push(s);
                }
            });
        }
        if (!hits.length) return { segments: [myPts], bridges: [], jointDots: [] };
        hits.sort((a, b) => a - b);
        const spans = [];
        hits.forEach(s => { const st = Math.max(2.5, s - radPx), en = Math.min(tot - 2.5, s + radPx), lst = spans[spans.length - 1]; if (lst && st <= lst.end + radPx * 0.85) lst.end = Math.min(tot - 2.5, Math.max(lst.end, en)); else spans.push({ start: st, end: en }); });
        const cont = [], bridges = [], dots = [], fSgn = flipDir ? -1 : 1;
        let cur = 0;
        spans.forEach(sp => {
            if (sp.start > cur + 0.1) slicePolylineByArc(myPts, cum, cur, sp.start).forEach((p, idx) => { if (!cont.length || idx > 0) cont.push(p); });
            const pS = getPointAtArcLength(myPts, cum, sp.start), pE = getPointAtArcLength(myPts, cum, sp.end), cx = pE.x - pS.x, cy = pE.y - pS.y, chL = Math.hypot(cx, cy);
            if (chL >= 2.5) {
                const ux = cx / chL, uy = cy / chL;
                let nx = -uy, ny = ux; if (ny > 0 || (Math.abs(ny) < 1e-4 && nx < 0)) { nx = -nx; ny = -ny; }
                nx *= fSgn; ny *= fSgn;
                const mx = (pS.x + pE.x) * 0.5, my = (pS.y + pE.y) * 0.5, hc = chL * 0.5, ah = Math.min(radPx * 1.55, Math.max(radPx * 1.08, hc * 0.88)), arc = [];
                for (let k = 0; k <= 14; k++) { const th = Math.PI * (1 - k / 14), pt = { x: mx + Math.cos(th) * hc * ux + Math.sin(th) * ah * nx, y: my + Math.sin(th) * ah * ny + Math.cos(th) * hc * uy }; arc.push(pt); if (k > 0 || !cont.length) cont.push(pt); }
                bridges.push(arc); dots.push({ x: pS.x, y: pS.y }, { x: pE.x, y: pE.y });
            } else cont.push({ x: pE.x, y: pE.y });
            cur = sp.end;
        });
        if (cur < tot - 0.1) slicePolylineByArc(myPts, cum, cur, tot).forEach((p, idx) => { if (!cont.length || idx > 0) cont.push(p); });
        return { segments: [cont], bridges, jointDots: dots };
    }

    // ========================================================================
    // 10. เรนเดอร์เส้นสายส่งลง Canvas + บอลลูนชี้สายแสดงวงจรรับไฟจริง & ระยะสาย
    // ========================================================================
    function buildWireHoverTooltipHtml(entry, eState, distKm) {
        const { fromPin, toPin, edge } = entry;
        const lineFd = normFd(edge.fd) || '-';
        const isUg = edge.st === 'ug';
        const dotCol = eState.energized ? eState.color : '#94a3b8';
        let statusLine = '';

        if (entry.off) {
            statusLine = `<span style="color:#fda4af;font-weight:800;">🔌 จำลองปลดสาย (ไม่มีไฟ)</span> <span style="color:#94a3b8;">• สายประจำวงจร ${escapeHtmlStr(lineFd)}</span>`;
        } else if (!eState.energized) {
            if (eState.genSources?.length > 0) {
                const gNames = eState.genSources.map(g => g.name).join(', ');
                statusLine = `<span style="color:#fde047;font-weight:800;">⚠️ ไม่มีไฟสถานี • ระวังไฟย้อน GEN (${escapeHtmlStr(gNames)})</span> <span style="color:#cbd5e1;">• สายวงจร ${escapeHtmlStr(lineFd)}</span>`;
            } else {
                statusLine = `<span style="color:#e2e8f0;font-weight:800;">⚪ ไม่มีไฟเลี้ยง</span> <span style="color:#94a3b8;">• สายประจำวงจร ${escapeHtmlStr(lineFd)}</span>`;
            }
        } else if (eState.isParallel) {
            const parDesc = eState.sources.map(s => s.feeder ? `วงจร ${s.feeder} (${s.name})` : s.name).join(' + ');
            statusLine = `<span style="color:#fcd34d;font-weight:800;">⚡ รับไฟขนาน: ${escapeHtmlStr(parDesc)}</span>`;
        } else {
            const liveFd = eState.primarySource?.feeder || lineFd;
            const brkName = eState.primarySource?.name || 'CB';
            if (eState.isBackfeed) {
                statusLine = `<span style="color:#c4b5fd;font-weight:800;">🔄 รับไฟย้อนจาก: วงจร ${escapeHtmlStr(liveFd)}</span> <span style="color:#e2e8f0;">(ต้นทาง ${escapeHtmlStr(brkName)})</span> <span style="color:#94a3b8;">• สายเดิม ${escapeHtmlStr(lineFd)}</span>`;
            } else {
                const diffLineNote = (lineFd !== '-' && lineFd !== liveFd) ? ` <span style="color:#94a3b8;">• สาย ${escapeHtmlStr(lineFd)}</span>` : '';
                statusLine = `<span style="color:#6ee7b7;font-weight:800;">🟢 รับไฟอยู่: วงจร ${escapeHtmlStr(liveFd)}</span> <span style="color:#f8fafc;">(ต้นทาง ${escapeHtmlStr(brkName)})</span>${diffLineNote}`;
            }
            if (eState.genSources?.length > 0) {
                statusLine += ` <span style="color:#fde047;">• Ⓖ มี GEN พ่วง</span>`;
            }
        }

        const liveBrk = eState.energized ? eState.primarySource : null;
        const refBrk = liveBrk || eState.physSource;
        const relayLine = (refBrk && refBrk.nearKm != null)
            ? `<div style="color:${liveBrk ? '#fde047' : '#7dd3fc'};font-size:10px;margin-top:1px;">🎯 ${liveBrk ? `สะสมจาก ${escapeHtmlStr(liveBrk.name)}` : `ระยะสายจาก ${escapeHtmlStr(refBrk.name)} (เทียบรีเลย์)`}: <b>${escapeHtmlStr(formatRelayKmSpan(refBrk.nearKm, refBrk.farKm))}</b></div>`
            : '';

        const edgePh = normPhaseCodeScada(edge.ph);
        const edgePhMeta = getScadaPhaseMeta(edgePh);
        const hoverPhTag = ` • <b style="color:${edgePh === 'ABC' ? '#e2e8f0' : '#fde047'};">${escapeHtmlStr(edgePhMeta.pillText)}</b>`;
        const specText = `${isUg ? '╍ UG.' : '⎯ OH'}${edge.lb ? ' ' + escapeHtmlStr(edge.lb) : ''}${hoverPhTag}`;
        return `<div><span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${escapeHtmlStr(dotCol)};border:1px solid #fff;margin-right:5px;vertical-align:middle;"></span>${statusLine}</div><div style="color:#cbd5e1;font-size:10px;margin-top:1px;">📍 ${escapeHtmlStr(fromPin.name)} ➔ ${escapeHtmlStr(toPin.name)} • ${specText} • 📏 ท่อนนี้: <b>${escapeHtmlStr(formatWireLengthText(distKm))}</b></div>${relayLine}`;
    }

    function buildEdgeRelayDistanceHtml(entry, eState, clickLLOpt = null) {
        const liveBrk = eState.energized ? eState.primarySource : null;
        const refBrk = liveBrk || eState.physSource;
        if (!refBrk || refBrk.nearKm == null) return '';

        const spanTxt = formatRelayKmSpan(refBrk.nearKm, refBrk.farKm);
        const clickKm = clickLLOpt ? calcClickedWireCumKm(entry, refBrk, clickLLOpt) : null;
        const titlePrefix = liveBrk
            ? (eState.isBackfeed ? `🎯 สะสมจาก ${escapeHtmlStr(liveBrk.name)} (จ่ายย้อน)` : `🎯 สะสมจาก ${escapeHtmlStr(liveBrk.name)}`)
            : `🎯 ระยะสายจาก ${escapeHtmlStr(refBrk.name)} (เทียบรีเลย์)`;

        let extraHtml = '';
        if (clickKm !== null) {
            extraHtml += `<div class="text-[10.5px] text-amber-900 font-extrabold pt-0.5 border-t border-amber-200/80 flex items-center justify-between gap-1"><span>📍 จุดที่แตะห่าง ${escapeHtmlStr(refBrk.name)}:</span><span>${escapeHtmlStr(formatRelayKmSingle(clickKm))}</span></div>`;
        }
        if (eState.isParallel && Array.isArray(eState.sources) && eState.sources.length > 1) {
            const otherPar = eState.sources.slice(1).map(s => `${escapeHtmlStr(s.name)}: <b>${escapeHtmlStr(formatRelayKmSpan(s.nearKm, s.farKm))}</b>`).join(' • ');
            if (otherPar) extraHtml += `<div class="text-[10px] text-amber-800">⚡ ขนานอีกด้าน (${otherPar})</div>`;
        } else if (liveBrk && eState.isBackfeed && eState.physSource && eState.physSource.breakerId !== liveBrk.breakerId && eState.physSource.nearKm != null) {
            const normClickKm = clickLLOpt ? calcClickedWireCumKm(entry, eState.physSource, clickLLOpt) : null;
            extraHtml += `<div class="text-[10px] text-slate-600">📏 ผังปกติจาก ${escapeHtmlStr(eState.physSource.name)}: <b>${escapeHtmlStr(normClickKm !== null ? formatRelayKmSingle(normClickKm) : formatRelayKmSpan(eState.physSource.nearKm, eState.physSource.farKm))}</b></div>`;
        }

        return `<div class="p-1.5 rounded-lg bg-amber-50/90 border border-amber-300 text-amber-950 space-y-0.5 text-[10.5px]"><div class="flex items-center justify-between gap-1"><span class="font-bold">${titlePrefix}:</span><span class="font-extrabold text-amber-900">${escapeHtmlStr(spanTxt)}</span></div>${extraHtml}</div>`;
    }

    let lastRenderedLinesSig = '';
    let edgeSharedPopup = null;
    let isSwitchingSharedEdgePopup = false;

    function canUseDesktopWireHover() {
        try {
            return Boolean(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
        } catch (e) {
            return false;
        }
    }

    function ensureEdgeSharedPopup() {
        if (!edgeSharedPopup && typeof L !== 'undefined') {
            edgeSharedPopup = L.popup({ autoPan: true });
            edgeSharedPopup.on('remove', () => {
                if (!isRebuildingUnifiedLines && !isSwitchingSharedEdgePopup) {
                    currentlyOpenEdgePopup = null;
                    setTimeout(restoreMapFloatingUiIfNoPopup, 60);
                }
            });
        }
        return edgeSharedPopup;
    }

    function buildLinesRenderSig(pins, zoom) {
        const parts = [`${zoom}|${scadaSettings.showLines ? 1 : 0}|${scadaSettings.lineWeight}|${scadaSettings.feederFilter}|${scadaSettings.antiOverlap ? 1 : 0}|${scadaSettings.autoJumper ? 1 : 0}|${scadaSettings.jumperScale}|${(simState.active || isExternalSandboxActive()) ? 1 : 0}|${getTodayLocalIso()}|${pins.length}`];
        for (let i = 0; i < pins.length; i++) {
            const p = pins[i];
            if (!p) continue;
            const nd = p.scadaNode;
            const lns = p.scadaLines;
            let lnSig = '';
            if (Array.isArray(lns) && lns.length > 0) {
                for (let j = 0; j < lns.length; j++) {
                    const l = lns[j];
                    if (!l) continue;
                    let wSig = '';
                    if (Array.isArray(l.w) && l.w.length > 0) {
                        for (let k = 0; k < l.w.length; k++) {
                            const pt = l.w[k];
                            if (pt) wSig += `${pt[0]},${pt[1]};`;
                        }
                    }
                    lnSig += `${l.to},${l.fd || ''},${l.ph || ''},${l.cb || ''},${l.col || ''},${l.st || ''},${l.lb || ''},${l.side || 0},${l.off || 0},${l.jp || 0},${l.jf || 0},${l.cat || 0},${l.customSingleCol || 0},${l.customOwnerBrk || ''},${l._ttapId || ''},${l._ttapTrunk ? 1 : 0},${l._ttapFromId || ''},[${wSig}]|`;
                }
            }
            parts.push(`${p.id}:${p.ownerGroup || ''}:${p.name}:${p.lat}:${p.lon}:${p.updatedAt || ''}:${p.pinColor || ''}:${p.dueDate || ''}:${p.dueColor || ''}:${p.isTTap ? 1 : 0}:${nd ? `${nd.t},${nd.st},${nd.normSt || ''},${nd.fuse || ''},${nd.kva || ''},${nd.id || ''},${nd.fd || ''},${nd.ph || ''},${nd.col || ''},${nd.lk || ''},${nd.loto || ''},${nd.swAt || ''}` : ''}:${lnSig}`);
        }
        return parts.join('||');
    }

    function drawRoundedCapsuleCanvasPath(ctx, x, y, w, h, r) {
        const rad = Math.min(r, w * 0.5, h * 0.5);
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
    }

    function createCanvasWireBadgeLayer(lat, lon, badgeSpec, rOpt) {
        if (typeof L === 'undefined' || !scadaCanvasRenderer || typeof L.CircleMarker?.extend !== 'function') return null;
        if (!ScadaCanvasWireBadgeClass) {
            ScadaCanvasWireBadgeClass = L.CircleMarker.extend({
                _project: function () {
                    this._point = this._map.latLngToLayerPoint(this._latlng);
                    const p = this._point;
                    const hw = 44, hh = 14;
                    this._radius = hw;
                    this._radiusY = hh;
                    this._pxBounds = L.bounds([p.x - hw, p.y - hh], [p.x + hw, p.y + hh]);
                },
                _empty: function () {
                    return Boolean(
                        this._renderer?._bounds &&
                        this._pxBounds &&
                        typeof this._renderer._bounds.intersects === 'function' &&
                        !this._renderer._bounds.intersects(this._pxBounds)
                    );
                },
                _containsPoint: function () { return false; },
                _updatePath: function () {
                    const renderer = this._renderer;
                    if (!renderer || renderer._drawing === false || this._empty()) return;
                    const ctx = renderer._ctx;
                    const pt = this._point;
                    const b = this.options.wireBadge;
                    if (!ctx || !pt || !b || !b.text) return;
                    if (renderer._drawnLayers && this._leaflet_id !== undefined) {
                        renderer._drawnLayers[this._leaflet_id] = this;
                    }
                    ctx.save();
                    ctx.font = "900 9px 'Prompt', sans-serif";
                    const textW = Math.ceil(ctx.measureText(b.text).width);
                    const pillW = Math.max(18, textW + 10);
                    const pillH = 15;
                    const x0 = Math.round(pt.x - pillW * 0.5);
                    const y0 = Math.round(pt.y - pillH * 0.5);
                    drawRoundedCapsuleCanvasPath(ctx, x0, y0, pillW, pillH, 7.5);
                    ctx.fillStyle = b.bgHex || '#0f172a';
                    ctx.fill();
                    ctx.lineWidth = 1.5;
                    ctx.strokeStyle = b.borderHex || '#ffffff';
                    ctx.stroke();
                    ctx.fillStyle = b.textHex || '#ffffff';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(b.text, x0 + pillW * 0.5, y0 + pillH * 0.5 + 0.5);
                    ctx.restore();
                }
            });
        }
        return new ScadaCanvasWireBadgeClass([lat, lon], {
            ...rOpt,
            pane: 'scadaUnifiedLinesPane',
            radius: 1,
            interactive: false,
            bubblingMouseEvents: false,
            wireBadge: badgeSpec
        });
    }

    function scheduleUnifiedScadaRefresh() {
        if (activeDragCleanupFn) { pendingRefreshAfterDrag = true; return; }
        if (renderTimer) clearTimeout(renderTimer);
        renderTimer = setTimeout(refreshUnifiedScadaAll, 22);
    }

    function renderUnifiedScadaMap(forceRedraw = false, viewportOnly = false) {
        if (activeDragCleanupFn) { pendingRefreshAfterDrag = true; return; }
        if (leafletMap && isScadaMapContainerZeroSized()) {
            pendingRedrawOnMapVisible = true;
            return;
        }
        const canSkipDataAndMarkers = Boolean(
            viewportOnly &&
            !forceRedraw &&
            cachedTopology &&
            !simState.active &&
            !isExternalSandboxActive() &&
            !hasUnsavedStorageChanges() &&
            lastFastTopoRev === scadaDataRevision &&
            cachedTopology._scopeKey === getActiveEquipScopeLabel()
        );

        let pins = null;
        if (!canSkipDataAndMarkers) {
            loadStoredLabeledPlaces();
            if (!simState.active && !isExternalSandboxActive()) markStorageRefsSynced();
            pins = labeledPlaces.filter(canCurrentUserSeeEquipPin);
            cachedTopology = computeUnifiedTopology(pins);

            if (scadaSettings.feederFilter !== 'ALL') {
                const normFilter = normFd(scadaSettings.feederFilter);
                scadaSettings.feederFilter = (normFilter && cachedTopology.feedersSet.has(normFilter)) ? normFilter : 'ALL';
            }
            const st = cachedTopology.stats, statsBadge = document.getElementById('scadaBreakerLiveStatsBadge');
            if (statsBadge) {
                const nextStatsHtml = (st.totalBreakers === 0 && st.totalEdges > 0)
                    ? '<span class="text-amber-300">⚠️ ยังไม่ได้ตั้งหมุด ■ CB ต้นทาง (สายแสดงสีขาว)</span>'
                    : `■ CB จ่ายไฟ: <b class="text-emerald-400">${st.closedBreakers}/${st.totalBreakers}</b> • ⚡ มีไฟ: <b class="text-sky-300">${st.energizedNodes}</b> • ⚪ ดับ: <b class="text-slate-400">${st.deenergizedNodes}</b>`;
                if (statsBadge.__lastHtml !== nextStatsHtml) {
                    statsBadge.__lastHtml = nextStatsHtml;
                    statsBadge.innerHTML = nextStatsHtml;
                }
            }
            const filterSel = document.getElementById('scadaFeederFilterSelect');
            if (filterSel) {
                const cur = scadaSettings.feederFilter;
                const sortedFds = Array.from(cachedTopology.feedersSet).sort();
                const optsSig = `${cur}::${sortedFds.join(',')}`;
                if (filterSel.__optsSig !== optsSig) {
                    filterSel.__optsSig = optsSig;
                    filterSel.innerHTML = [`<option value="ALL" ${cur === 'ALL' ? 'selected' : ''}>🔌 แสดงทุกวงจร</option>`]
                        .concat(sortedFds.map(fd => `<option value="${escapeHtmlStr(fd)}" ${cur === fd ? 'selected' : ''}>⚡ เฉพาะวงจร ${escapeHtmlStr(fd)}</option>`)).join('');
                }
            }
        }
        if (!leafletMap || !unifiedLinesLayer || !cachedTopology) return;

        if (!canSkipDataAndMarkers) {
            pins.forEach(pin => {
                const mk = markerMapById[pin.id]; if (!mk) return;
                const pinUpdSig = `${pin.updatedAt || ''}|${getEffectivePinColorKey(pin)}`;
                if (mk.__renderedTopoRef === cachedTopology && mk.__renderedPinUpd === pinUpdSig) {
                    if (arePermanentPinTooltipsActiveNow() && !mk.getTooltip?.()) {
                        syncSingleMarkerTooltipNow(pin, mk);
                    }
                    return;
                }
                const nState = cachedTopology.nodeStates.get(pin.id), icon = buildUnifiedNodeIcon(pin, nState);
                const sig = `${icon.options.className || ''}::${icon.options.html || ''}`;
                if (mk.__uniIconSig !== sig) {
                    mk.__uniIconSig = sig; mk.options.icon = icon;
                    if (mk._map) { mk._initIcon(); mk.update(); bindPinDragEventsOnMarker(pin.id, mk); }
                }
                mk.__renderedTopoRef = cachedTopology;
                mk.__renderedPinUpd = pinUpdSig;
                syncSingleMarkerTooltipNow(pin, mk, nState);
            });
            lastRenderedMarkerTopoUid = cachedTopology._topoUid || 0;
            refreshOpenPinPopupIfNeeded();
        }

        const zoom = leafletMap.getZoom();
        const baseRenderKey = `${cachedTopology._topoUid || 0}|${zoom}|${scadaSettings.showLines ? 1 : 0}|${scadaSettings.lineWeight}|${scadaSettings.feederFilter}|${scadaSettings.antiOverlap ? 1 : 0}|${scadaSettings.autoJumper ? 1 : 0}|${scadaSettings.jumperScale}|${scadaSettings.drawActive ? 1 : 0}|${(simState.active || isExternalSandboxActive()) ? 1 : 0}|${getTodayLocalIso()}`;

        let useWireCull = false, vSouth = -90, vNorth = 90, vWest = -180, vEast = 180, activeWirePadBounds = null;
        if (typeof leafletMap.getBounds === 'function') {
            const rawB = leafletMap.getBounds();
            const padB = (rawB && typeof rawB.pad === 'function') ? rawB.pad(0.45) : rawB;
            if (padB && typeof padB.getSouth === 'function' && typeof padB.getNorth === 'function' && typeof padB.getWest === 'function' && typeof padB.getEast === 'function') {
                const s = Number(padB.getSouth()), n = Number(padB.getNorth()), w = Number(padB.getWest()), e = Number(padB.getEast());
                if (isFinite(s) && isFinite(n) && isFinite(w) && isFinite(e) && n > s && e >= w) {
                    useWireCull = true;
                    vSouth = s; vNorth = n; vWest = w; vEast = e;
                    activeWirePadBounds = { south: s, north: n, west: w, east: e };
                }
            }
        }

        const needsInitialDraw = scadaSettings.showLines && cachedTopology.edgesList.length > 0 && scadaSettings.feederFilter === 'ALL' && unifiedLinesLayer.getLayers().length === 0 && !useWireCull;
        if (!forceRedraw && !needsInitialDraw && baseRenderKey === lastBaseLinesRenderKey) {
            if (!useWireCull) {
                restoreMapFloatingUiIfNoPopup();
                return;
            }
            if (lastViewportWireBounds) {
                const rawB = leafletMap.getBounds();
                const chkB = (rawB && typeof rawB.pad === 'function') ? rawB.pad(0.08) : rawB;
                if (chkB && typeof chkB.getSouth === 'function') {
                    const cs = Number(chkB.getSouth()), cn = Number(chkB.getNorth()), cw = Number(chkB.getWest()), ce = Number(chkB.getEast());
                    if (cs >= lastViewportWireBounds.south && cn <= lastViewportWireBounds.north && cw >= lastViewportWireBounds.west && ce <= lastViewportWireBounds.east) {
                        restoreMapFloatingUiIfNoPopup();
                        return;
                    }
                }
            }
        }
        lastBaseLinesRenderKey = baseRenderKey;
        lastRenderedLinesSig = baseRenderKey;
        lastViewportWireBounds = activeWirePadBounds;

        const savedEdgePop = (!isAnyEditModeActive() && currentlyOpenEdgePopup) ? { ...currentlyOpenEdgePopup } : null;
        isRebuildingUnifiedLines = true; unifiedLinesLayer.clearLayers(); isRebuildingUnifiedLines = false;
        renderedEdgePathsMap.clear(); cachedUnderPolylinesPx = [];
        if (!scadaSettings.showLines) {
            currentlyOpenEdgePopup = null;
            if (edgeSharedPopup && leafletMap.hasLayer(edgeSharedPopup)) leafletMap.closePopup(edgeSharedPopup);
            if (moveState.active) scheduleRebuildGrabHandles();
            restoreMapFloatingUiIfNoPopup();
            return;
        }

        const baseW = scadaSettings.lineWeight, items = [];
        cachedTopology.edgesList.forEach(entry => {
            const eState = cachedTopology.edgeStates.get(entry.edgeKey); if (!eState) return;
            if (scadaSettings.feederFilter !== 'ALL' && normFd(entry.edge.fd) !== normFd(scadaSettings.feederFilter) && normFd(eState.primarySource?.feeder) !== normFd(scadaSettings.feederFilter)) return;
            if (useWireCull) {
                const keepForOpenPopup = Boolean(savedEdgePop && entry.fromId === savedEdgePop.fromId && entry.toId === savedEdgePop.toId);
                if (!keepForOpenPopup && (entry.maxLat < vSouth || entry.minLat > vNorth || entry.maxLon < vWest || entry.minLon > vEast)) {
                    return;
                }
            }
            const rawLL = [[Number(entry.fromPin.lat), Number(entry.fromPin.lon)], ...(entry.edge.w || []), [Number(entry.toPin.lat), Number(entry.toPin.lon)]];
            items.push({ entry, eState, rawLL, basePxPts: null, offsetPxPts: null, offsetLL: null, laneOffset: 0 });
        });

        const laneOffsets = computeLaneOffsetsPx(items, Math.max(5.8, baseW * 3.1), zoom);
        items.forEach((it, idx) => {
            const lo = laneOffsets[idx];
            it.laneOffset = lo;
            if (Math.abs(lo) < 0.25) {
                it.offsetLL = it.rawLL;
                renderedEdgePathsMap.set(it.entry.edgeKey, it.rawLL);
            } else {
                const basePx = getItemBasePxPts(it, zoom);
                it.offsetPxPts = applyPixelLaneOffset(basePx, lo);
                it.offsetLL = it.offsetPxPts.map(pt => { const ll = leafletMap.unproject(L.point(pt.x, pt.y), zoom); return [ll.lat, ll.lng]; });
                renderedEdgePathsMap.set(it.entry.edgeKey, it.offsetLL);
            }
        });
        items.sort((a, b) => a.entry.orderScore - b.entry.orderScore);

        const runJumperPass = Boolean(scadaSettings.autoJumper && (zoom >= 15 || scadaSettings.drawActive));
        const bridgeRad = Math.max(6.8, baseW * 3.6) * scadaSettings.jumperScale * (zoom >= 16 ? 1.15 : (zoom <= 13 ? 0.85 : 1.0));
        const underPolys = [], rOpt = scadaCanvasRenderer ? { renderer: scadaCanvasRenderer } : {};
        const enableDesktopHover = canUseDesktopWireHover();
        let exactOpenEdgeHtml = null, fallbackOpenEdgeHtml = null;

        items.forEach((it) => {
            const { entry, eState, laneOffset } = it;
            const { fromPin, toPin, edge, edgeIdx } = entry, sFromId = escScadaJsAttr(fromPin.id), eFdNorm = normFd(edge.fd);
            let finalLL = it.offsetLL || it.rawLL;
            let jumped = { segments: null, bridges: [], jointDots: [] };
            if (runJumperPass) {
                const curOffsetPx = it.offsetPxPts || (it.offsetPxPts = applyPixelLaneOffset(getItemBasePxPts(it, zoom), laneOffset));
                jumped = buildWholePolylineJumperArcs(curOffsetPx, { fromId: entry.fromId, toId: entry.toId }, underPolys, bridgeRad, Boolean(edge.jf));
                underPolys.push({ pxPts: curOffsetPx, bbox: computePxBounds(curOffsetPx), meta: { fromId: entry.fromId, toId: entry.toId } });
                if (jumped.bridges.length > 0 && jumped.segments?.[0]) {
                    finalLL = jumped.segments[0].map(pt => { const ll = leafletMap.unproject(L.point(pt.x, pt.y), zoom); return [ll.lat, ll.lng]; });
                }
            }

            const isUg = edge.st === 'ug', dash = isUg ? '6, 5' : (entry.off ? '4, 6' : null);
            let cachedDistKm = null;
            const getDistKmLazy = () => (cachedDistKm !== null ? cachedDistKm : (cachedDistKm = calcEdgePolylineDistanceKm(fromPin, edge, toPin)));

            jumped.bridges.forEach(arcPx => {
                const arcLL = arcPx.map(pt => { const ll = leafletMap.unproject(L.point(pt.x, pt.y), zoom); return [ll.lat, ll.lng]; });
                L.polyline(arcLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#ffffff', weight: baseW + 6.4, opacity: 0.92, lineCap: 'butt', interactive: false }).addTo(unifiedLinesLayer);
                L.polyline(arcLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#0f172a', weight: baseW + 3.6, opacity: 0.92, lineCap: 'round', interactive: false }).addTo(unifiedLinesLayer);
            });

            if (!eState.energized) {
                L.polyline(finalLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#334155', weight: baseW + 2.6, opacity: 0.95, dashArray: dash, interactive: false }).addTo(unifiedLinesLayer);
                L.polyline(finalLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#ffffff', weight: baseW + 0.4, opacity: 1, dashArray: dash, interactive: false }).addTo(unifiedLinesLayer);
            } else {
                const lw = (eState.isBackfeed || eState.isParallel) ? baseW + 0.5 : baseW;
                if (eState.isBackfeed || eState.isParallel) L.polyline(finalLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#1e293b', weight: lw + 2.2, opacity: 0.88, interactive: false }).addTo(unifiedLinesLayer);
                L.polyline(finalLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: eState.color, weight: lw, opacity: 1, dashArray: dash, interactive: false }).addTo(unifiedLinesLayer);
            }
            if (jumped.jointDots.length > 0 && zoom >= 15) {
                jumped.jointDots.forEach(pt => { const ll = leafletMap.unproject(L.point(pt.x, pt.y), zoom); L.circleMarker([ll.lat, ll.lng], { ...rOpt, pane: 'scadaUnifiedLinesPane', radius: Math.max(1.8, baseW * 0.85), color: '#0f172a', weight: 1, fillColor: eState.energized ? eState.color : '#334155', fillOpacity: 1, interactive: false }).addTo(unifiedLinesLayer); });
            }

            const edgePhCode = normPhaseCodeScada(edge.ph);
            const edgeCbCode = normConductorCodeScada(edge, isUg);
            if ((edgePhCode !== 'ABC' || (edgeCbCode && edgeCbCode !== 'SAC185')) && zoom >= 13 && finalLL.length >= 2) {
                const edgePhMeta = getScadaPhaseMeta(edgePhCode);
                const edgeCbProf = edgeCbCode ? window.PeaGridOpsCore?.getConductorProfile?.(edgeCbCode) : null;
                const midLL = computePolylineMidpointLatLon(finalLL);
                const cbMiniTxt = (edgeCbProf && zoom >= 14 && (edgePhCode !== 'ABC' || edgeCbCode !== 'SAC185')) ? ` ${edgeCbProf.shortBadge}` : '';
                const badgeText = edgePhCode !== 'ABC' ? `${edgePhMeta.mapBadgeText}${cbMiniTxt}` : `${edgeCbProf?.shortBadge || edgeCbCode}`;
                const canvasBadgeLayer = createCanvasWireBadgeLayer(midLL.lat, midLL.lon, {
                    text: badgeText,
                    bgHex: edgePhMeta.bgHex,
                    textHex: edgePhMeta.textHex,
                    borderHex: edgePhMeta.borderHex,
                    phCode: edgePhCode,
                    cbCode: edgeCbCode
                }, rOpt);
                if (canvasBadgeLayer) canvasBadgeLayer.addTo(unifiedLinesLayer);
            }

            const makeEdgePopupHtml = (clickLLOpt = null) => {
                const edgePhMeta = getScadaPhaseMeta(edgePhCode);
                const edgeCbProf = edgeCbCode ? window.PeaGridOpsCore?.getConductorProfile?.(edgeCbCode) : null;
                const edgeDisplaySpec = edge.lb || (edgeCbProf ? edgeCbProf.specLabel : '');
                const distLabel = formatWireLengthText(getDistKmLazy());
                const liveFdText = eState.energized ? (eState.primarySource?.feeder || eFdNorm || '-') : '';
                const headerCircuitTitle = eState.energized
                    ? (eState.isParallel ? `⚡ ขนานวงจร ${eState.sources.map(s => s.feeder || s.name).join(' + ')}` : `⚡ รับไฟวงจร ${liveFdText}`)
                    : `🔌 สายประจำวงจร ${edge.fd || '-'}`;
                const stBdg = entry.off ? '<span class="bg-slate-200 text-slate-800 px-1.5 py-0.5 rounded text-[10px] font-bold">🔌 จำลองปลดสาย</span>' : (!eState.energized ? '<span class="bg-slate-100 text-slate-800 border border-slate-300 px-1.5 py-0.5 rounded text-[10px] font-extrabold">⚪ ไม่มีไฟ</span>' : (eState.isParallel ? '<span class="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded text-[10px] font-extrabold">⚡ ขนานเบรกเกอร์</span>' : (eState.isBackfeed ? '<span class="bg-indigo-100 text-indigo-800 border border-indigo-300 px-1.5 py-0.5 rounded text-[10px] font-extrabold">🔄 รับไฟย้อน</span>' : '<span class="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded text-[10px] font-extrabold">🟢 มีไฟปกติ</span>')));
                const srcTxt = entry.off ? `<div class="text-[11px] text-rose-600 font-bold">⚪ ไม่มีไฟ (จำลองปลดสาย • สายประจำวงจร ${escapeHtmlStr(edge.fd || '-')})</div>` : (!eState.energized ? `<div class="text-[11px] text-slate-600 font-semibold">⚪ ยังไม่ได้รับไฟจาก ■ CB (สายประจำวงจร ${escapeHtmlStr(edge.fd || '-')})</div>` : (eState.isParallel ? `<div class="text-[11px] text-amber-800 font-bold">⚡ รับไฟขนานจาก: ${escapeHtmlStr(eState.sources.map(s => s.fullTitle).join(' + '))}</div>` : `<div class="text-[11px] ${eState.isBackfeed ? 'text-indigo-700' : 'text-emerald-700'} font-bold">${eState.isBackfeed ? `🔄 รับไฟย้อนจากวงจร ${escapeHtmlStr(liveFdText)}:` : `⚡ รับไฟจากวงจร ${escapeHtmlStr(liveFdText)}:`} ${escapeHtmlStr(eState.primarySource?.fullTitle || '-')}${eState.isBackfeed && edge.fd ? ` <span class="text-slate-500 font-normal">(สายเดิม ${escapeHtmlStr(edge.fd)})</span>` : ''}</div>`));
                const genAlertHtml = (!entry.off && eState.genSources?.length > 0) ? `<div class="p-1.5 rounded-lg ${eState.energized ? 'bg-amber-50 border border-amber-300 text-amber-900' : 'bg-rose-50 border border-rose-300 text-rose-800'} text-[10px] font-bold">⚠️ ${eState.energized ? 'มีแหล่งจ่าย GEN พ่วงในระบบ:' : 'ระวังไฟย้อนจาก GEN ในโซนปลดไฟ:'} ${escapeHtmlStr(eState.genSources.map(g => g.name).join(', '))}</div>` : '';
                const lMode = edge.jp === 1 ? 'โค้งบน' : (edge.jp === -1 ? 'ลอดล่าง' : 'อัตโนมัติ');
                const simEdgeHtml = simState.active
                    ? `<div class="scada-sim-edge-btn mt-1.5 p-2 rounded-xl bg-purple-950 border border-purple-400"><button type="button" onclick="simulateEdgePowerToggle('${sFromId}',${edgeIdx})" class="w-full py-1.5 px-2.5 rounded-lg font-extrabold text-[11px] ${entry.off ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'}">🧪 ${entry.off ? 'ซ้อมต่อสายไฟช่วงนี้คืน' : 'ซ้อมปลดสายไฟช่วงนี้'}</button></div>`
                    : '';

                const flisrLatArg = clickLLOpt && isFinite(clickLLOpt.lat) ? Number(clickLLOpt.lat.toFixed(6)) : 'null';
                const flisrLonArg = clickLLOpt && isFinite(clickLLOpt.lng) ? Number(clickLLOpt.lng.toFixed(6)) : 'null';
                const cleanFlisrFd = (eState.energized && eState.primarySource?.feeder && eState.primarySource.feeder !== '-')
                    ? eState.primarySource.feeder
                    : (eFdNorm || '');
                const flisrBtnHtml = `<button type="button" onclick="window.openTieAdvisorForScadaEdge?.('${sFromId}',${edgeIdx},'${escScadaJsAttr(toPin.id)}','${escScadaJsAttr(cleanFlisrFd)}',${flisrLatArg},${flisrLonArg})" class="w-full py-1.5 px-2.5 rounded-lg bg-teal-700 hover:bg-teal-600 text-white font-extrabold text-[11px] shadow-sm">🔀 วางแผนปลดกั้น &amp; สับพ่วงช่วงสายนี้ (FLISR)</button>`;
                const phasePillsHtml = SCADA_PHASE_OPTIONS.map(phOpt => {
                    const m = getScadaPhaseMeta(phOpt);
                    const isSel = phOpt === edgePhCode;
                    const activeStyle = isSel
                        ? `background:${m.bgHex};color:${m.textHex};border:2px solid #0f172a;box-shadow:0 1px 3px rgba(0,0,0,0.25);`
                        : 'background:#ffffff;color:#334155;border:1px solid #cbd5e1;';
                    return `<button type="button" onclick="setScadaEdgePhase('${sFromId}', ${edgeIdx}, '${phOpt}')" style="${activeStyle}" class="py-1 px-1 rounded-md font-extrabold text-[10px] transition">${phOpt === 'ABC' ? '3Φ ABC' : phOpt}</button>`;
                }).join('');
                const branchPropagateBtn = !edge._ttapTrunk
                    ? `<button type="button" onclick="applyScadaLateralBranchPhase('${sFromId}', ${edgeIdx}, '${edgePhCode}')" class="w-full mt-1 py-1 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[10px] shadow-sm">🌿 ตั้งเป็น "${escapeHtmlStr(edgePhMeta.shortTh)}" ทั้งซอยกิ่งแยกปลายสายนี้</button>`
                    : '';
                const phaseEditorHtml = `<div class="scada-edit-only p-1.5 rounded-xl bg-slate-50 border border-indigo-200 space-y-1"><div class="flex items-center justify-between gap-1 text-[10px]"><span class="font-extrabold text-indigo-950">🌿 ระบุเฟสสายแยก (ตัดซอยอัตโนมัติเมื่อฟอลต์)</span>${buildScadaPhaseBadgeHtml(edgePhCode, true)}</div><div class="grid grid-cols-7 gap-1">${phasePillsHtml}</div>${branchPropagateBtn}</div>`;
                const cable22BtnsHtml = SCADA_CONDUCTOR_QUICK_OPTIONS.filter(o => o.voltageKv !== 115 && o.code !== 'AAC95' && o.code !== 'AAC50').map(opt => {
                    const isSel = opt.code === edgeCbCode;
                    return `<button type="button" onclick="setScadaEdgeCable('${sFromId}', ${edgeIdx}, '${opt.code}')" class="py-1 px-1 rounded-md font-extrabold text-[9.5px] transition ${isSel ? 'bg-teal-700 text-white border-2 border-slate-900 shadow-sm' : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'}">${escapeHtmlStr(opt.shortBtn)}</button>`;
                }).join('');
                const cable115BtnsHtml = SCADA_CONDUCTOR_QUICK_OPTIONS.filter(o => o.voltageKv === 115).map(opt => {
                    const isSel = opt.code === edgeCbCode;
                    return `<button type="button" onclick="setScadaEdgeCable('${sFromId}', ${edgeIdx}, '${opt.code}')" class="py-1 px-1 rounded-md font-extrabold text-[9.5px] transition ${isSel ? 'bg-violet-600 text-white border-2 border-slate-900 shadow-sm' : 'bg-violet-50 text-violet-950 border border-violet-200 hover:bg-violet-100'}">${escapeHtmlStr(opt.shortBtn)}</button>`;
                }).join('');
                const cablePropagateBtn = (!edge._ttapTrunk && edgeCbCode)
                    ? `<button type="button" onclick="applyScadaLateralBranchCable('${sFromId}', ${edgeIdx}, '${edgeCbCode}')" class="w-full mt-1 py-1 px-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-extrabold text-[10px] shadow-sm">📏 ตั้งขนาด "${escapeHtmlStr(getConductorSpecLabelScada(edgeCbCode))}" ทั้งซอยกิ่งแยกปลายสายนี้</button>`
                    : '';
                const impSubText = edgeCbProf
                    ? `R1=${edgeCbProf.r1} · X1=${edgeCbProf.x1} Ω/กม.`
                    : 'ยังไม่ได้ระบุ (ใช้ค่าประเมินอัตโนมัติ)';
                const cableEditorHtml = `<div class="scada-edit-only p-1.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1"><div class="flex items-center justify-between gap-1 text-[10px]"><span class="font-extrabold text-teal-950">📏 ขนาดสายไฟ 22kV / 115kV (Ω/กม.)</span><span class="font-mono font-bold text-teal-800 text-[9.5px]">${escapeHtmlStr(impSubText)}</span></div><div class="grid grid-cols-4 gap-1">${cable22BtnsHtml}</div><div class="pt-0.5 border-t border-teal-200/70"><div class="text-[9.5px] font-extrabold text-violet-900 mb-0.5">🗼 สายส่ง 115 kV (400 ตร.มม. / 380 ACSR / MCM)</div><div class="grid grid-cols-4 gap-1">${cable115BtnsHtml}</div></div>${cablePropagateBtn}</div>`;
                return `<div style="font-family:'Prompt',sans-serif;min-width:265px;" class="space-y-1.5 text-xs"><div class="flex justify-between items-center gap-1"><span class="px-2 py-0.5 rounded font-extrabold text-white text-[10px]" style="background:${escapeHtmlStr(eState.energized ? eState.color : eState.savedColor)}">${escapeHtmlStr(headerCircuitTitle)}</span>${stBdg}</div><div class="font-bold text-slate-800">${escapeHtmlStr(fromPin.name)} ➔ ${escapeHtmlStr(toPin.name)}</div>${srcTxt}${genAlertHtml}<div class="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-1 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200"><span class="inline-flex items-center gap-1">${isUg ? '╍ UG.' : '⎯ OH'} ${edgeDisplaySpec ? `• <b>${escapeHtmlStr(edgeDisplaySpec)}</b>` : ''} ${buildScadaPhaseBadgeHtml(edgePhCode, true)}</span><span class="font-bold text-teal-800">📏 ท่อนนี้: ${escapeHtmlStr(distLabel)}</span></div>${buildEdgeRelayDistanceHtml(entry, eState, clickLLOpt)}${phaseEditorHtml}${cableEditorHtml}${flisrBtnHtml}${simEdgeHtml}<div class="scada-edit-only pt-1.5 border-t border-slate-200 grid grid-cols-2 gap-1"><button type="button" onclick="startInteractiveWireMove('${sFromId}', ${edgeIdx})" class="col-span-2 bg-gradient-to-r from-sky-600 to-cyan-600 text-white py-1.5 px-2 rounded-lg font-extrabold text-[10px]">✋ จับขยับ / ดัดแนวสายไฟเส้นนี้</button><button type="button" onclick="openScadaColorPaletteModal('edge', '${sFromId}', ${edgeIdx})" class="col-span-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white py-1.5 px-2 rounded-lg font-extrabold text-[10px]">🎨 เปลี่ยนสีสายไฟ (แยกจากสีหมุด)</button><button type="button" onclick="cycleScadaEdgeJumpLayer('${sFromId}', ${edgeIdx})" class="bg-teal-50 text-teal-800 border border-teal-200 py-1 px-2 rounded-lg font-bold text-[10px]">⌒ ชั้น: ${lMode}</button><button type="button" onclick="flipScadaEdgeJumpDir('${sFromId}', ${edgeIdx})" class="bg-teal-50 text-teal-800 border border-teal-200 py-1 px-2 rounded-lg font-bold text-[10px]">🔄 กลับโค้ง</button><button type="button" onclick="createTTapOnScadaEdge('${sFromId}', ${edgeIdx})" class="col-span-2 bg-indigo-50 text-indigo-700 border border-indigo-200 py-1 px-2 rounded-lg font-bold text-[10px]">✂️ แทปสาย (T-Tap) / แยกวงจรตรงนี้</button><button type="button" onclick="createDdeCutOnScadaEdge('${sFromId}', ${edgeIdx})" class="col-span-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 py-1.5 px-2 rounded-lg font-extrabold text-[10px]">✂️ ตัดกลางสายตรงนี้ (หมุด DDE ปลายสายชนกันไม่ต่อกัน)</button><button type="button" onclick="toggleScadaEdgePower('${sFromId}', ${edgeIdx})" class="bg-slate-100 text-slate-800 py-1 px-2 rounded-lg font-bold text-[10px]">${entry.off ? '⚡ ต่อสายคืน' : '🔌 จำลองปลดสาย'}</button><button type="button" onclick="toggleScadaEdgeUgStyle('${sFromId}', ${edgeIdx})" class="bg-sky-50 text-sky-800 py-1 px-2 rounded-lg font-bold text-[10px]">🔄 OH / UG.</button><button type="button" onclick="cycleScadaEdgeSide('${sFromId}', ${edgeIdx})" class="bg-emerald-50 text-emerald-800 py-1 px-2 rounded-lg font-bold text-[10px]">↔️ สลับฝั่งขนาน (${Math.abs(laneOffset) > 0.3 ? `${laneOffset.toFixed(1)}px` : 'กลาง'})</button><button type="button" onclick="straightenScadaEdge('${sFromId}', ${edgeIdx})" class="bg-amber-50 text-amber-800 py-1 px-2 rounded-lg font-bold text-[10px]">📐 เส้นตรง</button><button type="button" onclick="deleteScadaEdge('${sFromId}', ${edgeIdx})" class="col-span-2 bg-rose-50 text-rose-600 py-1 px-2 rounded-lg font-bold text-[10px]">🗑️ ลบเส้นสายไฟช่วงนี้</button></div></div>`;
            };

            const hit = L.polyline(finalLL, { ...rOpt, pane: 'scadaUnifiedLinesPane', color: '#000', weight: 18, opacity: 0, interactive: true }).addTo(unifiedLinesLayer);
            if (enableDesktopHover) {
                hit.on('mouseover mousemove', ev => {
                    const srcEv = ev?.originalEvent;
                    if (currentlyOpenEdgePopup || currentlyOpenPopupPinId || (isAnyEditModeActive() && !cutDdeState.active) || (srcEv && srcEv.pointerType === 'touch')) {
                        hit.closeTooltip?.();
                        return;
                    }
                    const tipHtml = cutDdeState.active
                        ? `<div style="color:#fecdd3;font-weight:900;">✂️ คลิกเพื่อตัดสายตรงจุดนี้ (สร้างหมุด ╣╠ DDE ปลายสายชนกัน)</div>${buildWireHoverTooltipHtml(entry, eState, getDistKmLazy())}`
                        : buildWireHoverTooltipHtml(entry, eState, getDistKmLazy());
                    if (!hit.getTooltip?.()) {
                        hit.bindTooltip(tipHtml, { sticky: true, direction: 'top', offset: [0, -10], opacity: 0.97, className: 'scada-wire-hover-tooltip' });
                        hit.openTooltip?.(ev?.latlng);
                    } else {
                        hit.setTooltipContent?.(tipHtml);
                    }
                });
            }
            hit.on('click', ev => {
                if (cutDdeState.active) {
                    hit.closeTooltip?.();
                    if (ev) L.DomEvent.stop(ev);
                    const cutLL = ev?.latlng || L.latLng(Number(fromPin.lat), Number(fromPin.lon));
                    createDdeCutOnScadaEdge(fromPin.id, edgeIdx, { lat: cutLL.lat, lon: cutLL.lng });
                    return;
                }
                if (isAnyEditModeActive()) return;
                hit.closeTooltip?.();
                if (ev) L.DomEvent.stop(ev);
                const clickLL = ev?.latlng || L.latLng(Number(fromPin.lat), Number(fromPin.lon));
                window.__scadaLastLineClick = { fromId: fromPin.id, edgeIdx, lat: clickLL.lat, lon: clickLL.lng };
                currentlyOpenPopupPinId = null;
                currentlyOpenEdgePopup = { fromId: fromPin.id, edgeIdx, toId: toPin.id, fd: eFdNorm, latlng: clickLL };
                const pop = ensureEdgeSharedPopup();
                if (pop) {
                    const clickPopupHtml = makeEdgePopupHtml(clickLL);
                    pop.__lastHtmlSig = `${clickPopupHtml}::${simState.active ? 1 : 0}`;
                    isSwitchingSharedEdgePopup = true;
                    try {
                        pop.setLatLng(clickLL).setContent(clickPopupHtml);
                        if (!leafletMap.hasLayer(pop)) {
                            leafletMap.openPopup(pop);
                        } else {
                            pop.update();
                            pop._adjustPan?.();
                            const wrap = leafletMap.getContainer()?.querySelector('.leaflet-popup-content-wrapper');
                            if (wrap) {
                                const gap = wrap.getBoundingClientRect().top - leafletMap.getContainer().getBoundingClientRect().top;
                                if (gap < 62) leafletMap.panBy([0, -Math.round(62 - gap)], { animate: true, duration: 0.22 });
                            }
                        }
                    } finally {
                        isSwitchingSharedEdgePopup = false;
                    }
                }
            });

            if (savedEdgePop && entry.fromId === savedEdgePop.fromId && entry.toId === savedEdgePop.toId) {
                if (entry.edgeIdx === savedEdgePop.edgeIdx) {
                    exactOpenEdgeHtml = makeEdgePopupHtml(savedEdgePop.latlng || null);
                } else if (fallbackOpenEdgeHtml === null && (!savedEdgePop.fd || eFdNorm === savedEdgePop.fd)) {
                    fallbackOpenEdgeHtml = makeEdgePopupHtml(savedEdgePop.latlng || null);
                }
            }
        });
        cachedUnderPolylinesPx = underPolys;

        if (!isAnyEditModeActive() && savedEdgePop) {
            const matchedOpenEdgeHtml = exactOpenEdgeHtml !== null ? exactOpenEdgeHtml : fallbackOpenEdgeHtml;
            const pop = edgeSharedPopup;
            if (matchedOpenEdgeHtml !== null && pop && leafletMap.hasLayer(pop)) {
                const nextSig = `${matchedOpenEdgeHtml}::${simState.active ? 1 : 0}`;
                if (pop.__lastHtmlSig !== nextSig) {
                    pop.__lastHtmlSig = nextSig;
                    pop.setContent(matchedOpenEdgeHtml);
                    enhanceOpenedPopup(pop);
                }
            } else {
                currentlyOpenEdgePopup = null;
                if (pop && leafletMap.hasLayer(pop)) leafletMap.closePopup(pop);
            }
        }
        restoreMapFloatingUiIfNoPopup();
        if (moveState.active) scheduleRebuildGrabHandles();
    }

    function refreshUnifiedScadaAll() {
        if (activeDragCleanupFn) { pendingRefreshAfterDrag = true; return; }
        injectScadaToolbarUI(); renderUnifiedScadaMap(); renderScadaDrawPreview();
        window.refreshPeaGridSafetyMapLayer?.();
        window.__peaOpsRefreshAll?.();
    }

    function renderQuickToolbarColorButtons(activeHex) {
        const wrap = document.getElementById('scadaQuickColorRowWrap'); if (!wrap) return;
        const clean = (normHex(activeHex) || '#10b981').toLowerCase(), inQuick = QUICK_BAR_COLORS.some(h => h.toLowerCase() === clean);
        wrap.innerHTML = `<span class="text-[10px] text-slate-300 font-bold mr-0.5">สีสายไฟ:</span>` +
            QUICK_BAR_COLORS.map(h => `<button type="button" onclick="setScadaDrawColor('${h}')" class="w-5 h-5 rounded-full border-2 transition shrink-0" style="background:${h};border-color:${h.toLowerCase() === clean ? '#fff' : 'transparent'};"></button>`).join('') +
            (!inQuick ? `<button type="button" onclick="openScadaColorPaletteModal('toolbar')" class="w-5 h-5 rounded-full border-2 border-white shrink-0" style="background:${clean};"></button>` : '') +
            `<button type="button" onclick="openScadaColorPaletteModal('toolbar')" class="ml-auto bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold shadow shrink-0">🎨 จานสีสายไฟ+</button>`;
    }

    function updateToolbarToggleButtonsUI() {
        const setBtn = (id, on, txtOn, txtOff, clsOn) => { const b = document.getElementById(id); if (!b) return; b.textContent = on ? txtOn : txtOff; b.className = `bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition border ${on ? clsOn : 'text-slate-400 border-slate-600'}`; };
        setBtn('btnToggleScadaLines', scadaSettings.showLines, '👁️ เส้นไฟ: เปิด', '🚫 เส้นไฟ: ซ่อน', 'text-emerald-300 border-slate-600');
        setBtn('btnToggleAutoJumper', scadaSettings.autoJumper, '⌒ โค้งข้ามสาย: เปิด', '⌒ โค้งข้ามสาย: ปิด', 'text-amber-300 border-amber-400/60');
        setBtn('btnToggleAntiOverlap', scadaSettings.antiOverlap, '∥ กันสายทับ: เปิด', '∥ กันสายทับ: ปิด', 'text-sky-300 border-sky-500/50');
        updateLodToolbarButtonUI(); updateSimVisualChrome();
        document.getElementById('scadaRoleReadOnlyBadge')?.classList.toggle('hidden', canCurrentUserEditScada());
    }

    const SCADA_TOOLBAR_VALID_CATS = ['all', 'ops', 'safety', 'edit', 'display'];
    const SCADA_TOOLBAR_CAT_STORAGE_KEY = 'elec_scada_toolbar_cat_v1';
    const SCADA_TOOLBAR_COLLAPSED_KEY = 'elec_scada_toolbar_collapsed_v1';
    const SCADA_TOOLBAR_SLOT_ROUTES = [
        { slotId: 'scadaCatOpsSlot', ids: ['btnToggleFaultLocator', 'btnToggleTieAdvisor', 'btnToggleScadaSimMode', 'btnOpenScadaPhaseFuseAudit', 'btnOpenLinePatrolModal', 'btnTogglePmMapPins', 'btnDropNewPmPinOnScada'] },
        { slotId: 'scadaCatSafetySlot', ids: ['btnOpenShiftHandoverModal', 'btnOpenPeaKytScadaToolbar', 'btnOpenPeaGridSafetyScada', 'btnScadaToolbarGroupCall'] },
        { slotId: 'scadaCatEditSlot', ids: ['btnToggleScadaDrawMode', 'btnToggleScadaCutDdeMode', 'btnToggleWireMoveMode', 'btnTogglePinMoveMode', 'scadaRoleReadOnlyBadge'] },
        { slotId: 'scadaCatDisplaySlot', ids: ['scadaLineWeightSelect', 'btnToggleWeatherRadarLayer', 'btnToggleScadaLines', 'btnToggleAutoJumper', 'btnToggleAntiOverlap', 'btnToggleScadaSmartLod'] }
    ];
    let isOrganizingScadaToolbar = false;
    let scadaToolbarMutationObserver = null;

    function readSavedScadaToolbarCat() {
        try {
            const v = String(localStorage.getItem(SCADA_TOOLBAR_CAT_STORAGE_KEY) || 'all').trim();
            return SCADA_TOOLBAR_VALID_CATS.includes(v) ? v : 'all';
        } catch (e) {
            return 'all';
        }
    }

    function readSavedScadaToolbarCollapsed() {
        try {
            return sessionStorage.getItem(SCADA_TOOLBAR_COLLAPSED_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function applyScadaToolbarCollapseUI(collapsed) {
        const body = document.getElementById('scadaToolbarCollapsibleBody');
        const btn = document.getElementById('btnToggleScadaToolbarCollapse');
        if (body) body.classList.toggle('is-collapsed', Boolean(collapsed));
        if (btn) {
            btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            btn.textContent = collapsed ? 'แสดงเครื่องมือ ▼' : 'ย่อเครื่องมือ ▲';
        }
    }

    function toggleScadaToolbarCollapsed(forceCollapsed) {
        const body = document.getElementById('scadaToolbarCollapsibleBody');
        if (!body) return false;
        const next = typeof forceCollapsed === 'boolean' ? forceCollapsed : !body.classList.contains('is-collapsed');
        try { sessionStorage.setItem(SCADA_TOOLBAR_COLLAPSED_KEY, next ? 'true' : 'false'); } catch (e) {}
        preserveMapScreenAnchorAcrossLayout(null, () => {
            applyScadaToolbarCollapseUI(next);
        });
        return next;
    }

    let autoSwitchedToolbarCatFromAll = false;

    function applyScadaToolbarCategoryVisual(cleanCat) {
        const grid = document.getElementById('scadaToolbarCategoriesGrid');
        if (grid) grid.setAttribute('data-active-cat', cleanCat);
        document.querySelectorAll('#scadaToolbarCategoryTabs [data-scada-cat-tab]').forEach(tabBtn => {
            const isSel = tabBtn.getAttribute('data-scada-cat-tab') === cleanCat;
            tabBtn.setAttribute('aria-selected', isSel ? 'true' : 'false');
        });
        document.querySelectorAll('#scadaToolbarCategoriesGrid [data-scada-cat-card]').forEach(card => {
            const cardCat = card.getAttribute('data-scada-cat-card');
            card.classList.toggle('is-hidden-by-cat', cleanCat !== 'all' && cardCat !== cleanCat);
        });
    }

    function syncScadaToolbarCompactForEditMode(enteringEdit) {
        const grid = document.getElementById('scadaToolbarCategoriesGrid');
        if (!grid) return;
        if (enteringEdit) {
            const curCat = grid.getAttribute('data-active-cat') || 'all';
            if (curCat === 'all') {
                autoSwitchedToolbarCatFromAll = true;
                applyScadaToolbarCategoryVisual('edit');
            }
        } else if (!isAnyEditModeActive() && autoSwitchedToolbarCatFromAll) {
            autoSwitchedToolbarCatFromAll = false;
            applyScadaToolbarCategoryVisual(readSavedScadaToolbarCat());
        }
    }

    function setScadaToolbarCategory(catKey, autoExpand = true) {
        const cleanCat = SCADA_TOOLBAR_VALID_CATS.includes(catKey) ? catKey : 'all';
        autoSwitchedToolbarCatFromAll = false;
        try { localStorage.setItem(SCADA_TOOLBAR_CAT_STORAGE_KEY, cleanCat); } catch (e) {}
        preserveMapScreenAnchorAcrossLayout(null, () => {
            if (autoExpand) {
                const body = document.getElementById('scadaToolbarCollapsibleBody');
                if (body?.classList.contains('is-collapsed')) {
                    try { sessionStorage.setItem(SCADA_TOOLBAR_COLLAPSED_KEY, 'false'); } catch (e) {}
                    applyScadaToolbarCollapseUI(false);
                }
            }
            applyScadaToolbarCategoryVisual(cleanCat);
        });
        return cleanCat;
    }

    function organizeScadaToolbarCategories() {
        if (isOrganizingScadaToolbar) return;
        const tb = document.getElementById('scadaControlToolbar');
        if (!tb) return;
        isOrganizingScadaToolbar = true;
        try {
            for (const route of SCADA_TOOLBAR_SLOT_ROUTES) {
                const slot = document.getElementById(route.slotId);
                if (!slot) continue;
                const presentEls = route.ids.map(id => document.getElementById(id)).filter(Boolean);
                if (!presentEls.length) continue;
                const needsMove = presentEls.some((el, idx) => {
                    if (el.parentElement !== slot) return true;
                    if (idx === 0) return false;
                    const prev = presentEls[idx - 1];
                    return !(prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
                });
                if (needsMove) {
                    presentEls.forEach(el => slot.appendChild(el));
                }
            }
        } finally {
            isOrganizingScadaToolbar = false;
        }
    }

    function injectScadaToolbarUI() {
        const mapBox = document.getElementById('mapFullscreenContainer');
        if (mapBox && !document.getElementById('scadaControlToolbar')) {
            const initCat = readSavedScadaToolbarCat();
            const initCollapsed = readSavedScadaToolbarCollapsed();
            const bar = document.createElement('div'); bar.id = 'scadaControlToolbar'; bar.className = 'mb-2 p-2.5 bg-slate-900 text-white rounded-2xl shadow-md border border-slate-700 space-y-2 text-xs';
            bar.innerHTML =
                `<div class="scada-tb-top">` +
                    `<div class="scada-tb-top-row1">` +
                        `<div class="scada-tb-top-brand-wrap">` +
                            `<span class="scada-tb-brand">⚡ ผังวงจร SCADA</span>` +
                            `<select id="scadaFeederFilterSelect" aria-label="กรองวงจร SCADA" onchange="onScadaFeederFilterChange(this.value)" class="px-2 py-1 rounded-lg bg-slate-800 text-white border border-slate-600 text-[11px] font-bold"><option value="ALL">🔌 แสดงทุกวงจร</option></select>` +
                            `<button type="button" id="btnToggleScadaTxWatchOnly" onclick="toggleScadaWatchlistTxOnlyFilter()" aria-pressed="false" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 text-[10.5px] font-extrabold transition cursor-pointer" title="กรองเฉพาะหม้อแปลงโหลด >80% / เกินพิกัด หรือเกินรอบวัดโหลด 1 ปี">🔥 หม้อแปลงเฝ้าระวัง</button>` +
                            `<span id="scadaBreakerLiveStatsBadge" class="bg-slate-800/90 border border-slate-700 text-[10.5px] font-bold px-2 py-0.5 rounded-lg text-slate-200"></span>` +
                        `</div>` +
                        `<button type="button" id="btnToggleScadaToolbarCollapse" class="scada-tb-collapse-btn self-start" aria-controls="scadaToolbarCollapsibleBody" aria-expanded="${initCollapsed ? 'false' : 'true'}" onclick="toggleScadaToolbarCollapsed()">${initCollapsed ? 'แสดงเครื่องมือ ▼' : 'ย่อเครื่องมือ ▲'}</button>` +
                    `</div>` +
                    `<div id="scadaCoordSearchBar" class="mt-1.5 flex flex-wrap items-center gap-1.5 bg-slate-800/90 px-2 py-1.5 rounded-xl border border-slate-700">` +
                        `<label for="scadaMapCoordSearchInput" class="text-[10.5px] font-extrabold text-cyan-300 whitespace-nowrap shrink-0">📍 ค้นหาพิกัด:</label>` +
                        `<div class="relative flex-1 min-w-[185px]">` +
                            `<input type="text" id="scadaMapCoordSearchInput" aria-label="ค้นหาพิกัดหรือวางลิงก์แผนที่บนแผนที่ SCADA" onkeydown="onScadaMapCoordSearchKeyDown(event)" onpaste="onScadaMapCoordSearchPaste()" oninput="document.getElementById('btnScadaCoordSearchClear')?.classList.toggle('hidden', !this.value.trim())" placeholder="วางพิกัด 13.1361, 101.0322 หรือลิงก์ Google Maps / maps.app.goo.gl..." class="w-full pl-2.5 pr-7 py-1 rounded-lg bg-slate-950/90 text-white placeholder-slate-400 border border-slate-600 focus:border-cyan-400 focus:outline-none text-[11px] font-semibold">` +
                            `<button type="button" id="btnScadaCoordSearchClear" aria-label="ล้างช่องค้นหาพิกัด" onclick="clearScadaMapCoordSearch(false)" class="hidden absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-extrabold px-1">✖</button>` +
                        `</div>` +
                        `<button type="button" id="btnScadaCoordSearchGo" onclick="searchCoordOnScadaMap()" class="bg-cyan-600 hover:bg-cyan-500 text-white px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow shrink-0 transition">🔍 ไปที่พิกัด / แปลงลิงก์</button>` +
                        `<span id="scadaCoordSearchStatus" class="hidden text-[10px] font-bold"></span>` +
                    `</div>` +
                `</div>` +
                `<div id="scadaToolbarCollapsibleBody" class="scada-tb-body${initCollapsed ? ' is-collapsed' : ''}">` +
                    `<div id="scadaToolbarCategoryTabs" class="scada-tb-cat-tabs" role="tablist" aria-label="หมวดหมู่เครื่องมือผังวงจร SCADA">` +
                        `<button type="button" role="tab" data-scada-cat-tab="all" aria-selected="${initCat === 'all' ? 'true' : 'false'}" class="scada-tb-cat-tab" onclick="setScadaToolbarCategory('all')">ทุกหมวด</button>` +
                        `<button type="button" role="tab" data-scada-cat-tab="ops" aria-selected="${initCat === 'ops' ? 'true' : 'false'}" class="scada-tb-cat-tab" onclick="setScadaToolbarCategory('ops')">วิเคราะห์ &amp; แผนงาน</button>` +
                        `<button type="button" role="tab" data-scada-cat-tab="safety" aria-selected="${initCat === 'safety' ? 'true' : 'false'}" class="scada-tb-cat-tab" onclick="setScadaToolbarCategory('safety')">ความปลอดภัย &amp; โทร</button>` +
                        `<button type="button" role="tab" data-scada-cat-tab="edit" aria-selected="${initCat === 'edit' ? 'true' : 'false'}" class="scada-tb-cat-tab" onclick="setScadaToolbarCategory('edit')">วาด &amp; แก้ไขผัง</button>` +
                        `<button type="button" role="tab" data-scada-cat-tab="display" aria-selected="${initCat === 'display' ? 'true' : 'false'}" class="scada-tb-cat-tab" onclick="setScadaToolbarCategory('display')">มุมมองเส้นสาย</button>` +
                    `</div>` +
                    `<div id="scadaToolbarCategoriesGrid" class="scada-tb-cat-grid" data-active-cat="${initCat}">` +
                        `<div class="scada-tb-cat-card${initCat !== 'all' && initCat !== 'ops' ? ' is-hidden-by-cat' : ''}" data-scada-cat-card="ops">` +
                            `<div class="scada-tb-cat-head"><span class="scada-tb-cat-title">วิเคราะห์ผัง · ซ้อมสับ-ปลด · แผนงาน</span></div>` +
                            `<div id="scadaCatOpsSlot" class="scada-tb-slot flex items-center gap-1.5 flex-wrap">` +
                                `<button type="button" id="btnToggleScadaSimMode" onclick="toggleScadaSimMode()">🧪 ซ้อมสับ-ปลด</button>` +
                            `</div>` +
                        `</div>` +
                        `<div class="scada-tb-cat-card${initCat !== 'all' && initCat !== 'safety' ? ' is-hidden-by-cat' : ''}" data-scada-cat-card="safety">` +
                            `<div class="scada-tb-cat-head"><span class="scada-tb-cat-title">ความปลอดภัย · ผู้ใช้ไฟวิกฤต · โทรกลุ่ม</span></div>` +
                            `<div id="scadaCatSafetySlot" class="scada-tb-slot flex items-center gap-1.5 flex-wrap"></div>` +
                        `</div>` +
                        `<div class="scada-tb-cat-card${initCat !== 'all' && initCat !== 'edit' ? ' is-hidden-by-cat' : ''}" data-scada-cat-card="edit">` +
                            `<div class="scada-tb-cat-head"><span class="scada-tb-cat-title">วาดสาย &amp; แก้ไขหมุดอุปกรณ์</span></div>` +
                            `<div id="scadaCatEditSlot" class="scada-tb-slot flex items-center gap-1.5 flex-wrap">` +
                                `<button type="button" id="btnToggleScadaDrawMode" onclick="toggleScadaDrawMode()" class="scada-edit-only bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1 rounded-xl text-[11px] font-extrabold shadow">✏️ วาดเส้นสายไฟ</button>` +
                                `<button type="button" id="btnToggleScadaCutDdeMode" onclick="toggleScadaCutDdeMode()" class="scada-edit-only bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow" title="แตะตัดกลางสายไฟเพื่อสร้างจุดหมุด DDE ปลายสายชนกันไม่ต่อกัน">✂️ ตัดสาย (DDE)</button>` +
                                `<button type="button" id="btnToggleWireMoveMode" onclick="toggleScadaWireMoveMode()" class="scada-edit-only bg-sky-600 hover:bg-sky-500 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow">✋ ขยับสาย</button>` +
                                `<button type="button" id="btnTogglePinMoveMode" onclick="toggleScadaPinMoveMode()" class="scada-edit-only bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow">📍 ขยับหมุด</button>` +
                                `<span id="scadaRoleReadOnlyBadge" class="hidden bg-slate-800 text-amber-300 border border-amber-400/40 px-2.5 py-1 rounded-xl text-[10px] font-bold">🔒 ดูผังอย่างเดียว</span>` +
                            `</div>` +
                        `</div>` +
                        `<div class="scada-tb-cat-card${initCat !== 'all' && initCat !== 'display' ? ' is-hidden-by-cat' : ''}" data-scada-cat-card="display">` +
                            `<div class="scada-tb-cat-head"><span class="scada-tb-cat-title">มุมมองเส้นสาย &amp; ความลื่นไหล</span></div>` +
                            `<div id="scadaCatDisplaySlot" class="scada-tb-slot flex items-center gap-1.5 flex-wrap">` +
                                `<select id="scadaLineWeightSelect" aria-label="ขนาดความหนาเส้นสายไฟ" onchange="onScadaLineWeightChange(this.value)" class="px-2 py-1 rounded-xl bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-semibold"><option value="1.2" ${scadaSettings.lineWeight === 1.2 ? 'selected' : ''}>เส้นบาง (1.2px)</option><option value="1.8" ${scadaSettings.lineWeight === 1.8 ? 'selected' : ''}>มาตรฐาน CAD (1.8px)</option><option value="2.6" ${scadaSettings.lineWeight === 2.6 ? 'selected' : ''}>เส้นคมชัด (2.6px)</option></select>` +
                                `<button type="button" id="btnToggleScadaLines" onclick="toggleScadaLinesVisibility()"></button>` +
                                `<button type="button" id="btnToggleAutoJumper" onclick="toggleScadaAutoJumperMode()"></button>` +
                                `<button type="button" id="btnToggleAntiOverlap" onclick="toggleScadaAntiOverlapMode()"></button>` +
                                `<button type="button" id="btnToggleScadaSmartLod" onclick="toggleScadaSmartLodMode()"></button>` +
                            `</div>` +
                        `</div>` +
                    `</div>` +
                `</div>` +
                `<div id="scadaDrawActivePanel" class="hidden pt-2 border-t border-slate-700 space-y-2"><div class="scada-draw-fields-grid"><input type="text" id="scadaActiveFeederInput" value="${escapeHtmlStr(scadaSettings.activeFeeder)}" oninput="onScadaActiveFeederInput(this.value)" placeholder="วงจร เช่น BNG6" class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-600 text-xs font-bold uppercase"><select id="scadaActiveCableKeySelect" aria-label="เลือกขนาดสายไฟ 22kV หรือ 115kV สำหรับวาดใหม่" onchange="onScadaActiveCableChange(this.value)" class="px-2 py-1.5 rounded-lg bg-slate-800 text-teal-300 border border-teal-500/50 text-[11px] font-extrabold"><optgroup label="⚡ ระบบจำหน่าย 22 kV (กฟภ.)">${SCADA_CONDUCTOR_QUICK_OPTIONS.filter(o => o.voltageKv !== 115).map(o => `<option value="${o.code}" ${!isCustomSpecActiveScada() && scadaSettings.activeCableKey === o.code ? 'selected' : ''}>${escapeHtmlStr(o.dropdownLabel)}</option>`).join('')}</optgroup><optgroup label="🗼 ระบบสายส่ง 115 kV (กฟภ.)">${SCADA_CONDUCTOR_QUICK_OPTIONS.filter(o => o.voltageKv === 115).map(o => `<option value="${o.code}" ${!isCustomSpecActiveScada() && scadaSettings.activeCableKey === o.code ? 'selected' : ''}>${escapeHtmlStr(o.dropdownLabel)}</option>`).join('')}</optgroup><optgroup label="✏️ กำหนดเอง"><option value="__CUSTOM__" ${isCustomSpecActiveScada() ? 'selected' : ''}>✏️ ระบุขนาด/ป้ายสายเอง...</option></optgroup></select><select id="scadaActivePhaseSelect" aria-label="ระบุเฟสสายไฟสำหรับวาดใหม่" onchange="onScadaActivePhaseChange(this.value)" class="px-2 py-1.5 rounded-lg bg-slate-800 text-indigo-200 border border-indigo-500/50 text-[11px] font-extrabold"><option value="ABC" ${scadaSettings.activePhases === 'ABC' ? 'selected' : ''}>⚡ 3 เฟส (ABC)</option><option value="A" ${scadaSettings.activePhases === 'A' ? 'selected' : ''}>🔴 1 เฟส (A)</option><option value="B" ${scadaSettings.activePhases === 'B' ? 'selected' : ''}>🟡 1 เฟส (B)</option><option value="C" ${scadaSettings.activePhases === 'C' ? 'selected' : ''}>🔵 1 เฟส (C)</option><option value="AB" ${scadaSettings.activePhases === 'AB' ? 'selected' : ''}>🟠 2 เฟส (AB)</option><option value="BC" ${scadaSettings.activePhases === 'BC' ? 'selected' : ''}>🟢 2 เฟส (BC)</option><option value="AC" ${scadaSettings.activePhases === 'AC' ? 'selected' : ''}>🟣 2 เฟส (AC)</option></select><select id="scadaActiveStyleSelect" onchange="onScadaActiveStyleChange(this.value)" class="px-2 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-[11px] font-bold"><option value="oh" ${scadaSettings.lineStyle !== 'ug' ? 'selected' : ''}>⎯ สายอากาศ (OH)</option><option value="ug" ${scadaSettings.lineStyle === 'ug' ? 'selected' : ''}>╍ เคเบิลใต้ดิน (UG.)</option></select><select id="scadaActiveRouteModeSelect" onchange="onScadaRouteModeChange(this.value)" class="px-2 py-1.5 rounded-lg bg-slate-800 text-sky-300 border border-slate-600 text-[11px] font-bold"><option value="road" ${scadaSettings.routeMode === 'road' ? 'selected' : ''}>🛣️ เกาะถนน (สวนเลนได้)</option><option value="cad" ${scadaSettings.routeMode === 'cad' ? 'selected' : ''}>📐 เส้นตรง / ดัดมุม CAD</option></select><select id="scadaActiveSideSelect" onchange="onScadaSideOffsetChange(this.value)" class="px-2 py-1.5 rounded-lg bg-slate-800 text-emerald-300 border border-slate-600 text-[11px] font-bold"><option value="0" ${scadaSettings.sideOffset === 0 ? 'selected' : ''}>↕️ แนวกลางถนน</option><option value="-1" ${scadaSettings.sideOffset === -1 ? 'selected' : ''}>⬅️ ฝั่งซ้ายถนน</option><option value="1" ${scadaSettings.sideOffset === 1 ? 'selected' : ''}>➡️ ฝั่งขวาถนน</option></select></div><div id="scadaCustomSpecRow" class="${isCustomSpecActiveScada() ? '' : 'hidden '}flex items-center gap-2 bg-slate-800/90 px-2.5 py-1.5 rounded-lg border border-teal-500/40"><span class="text-[11px] font-bold text-teal-300 whitespace-nowrap shrink-0">✏️ ป้าย/ขนาดสายกำหนดเอง:</span><input type="text" id="scadaActiveSpecInput" value="${escapeHtmlStr(isCustomSpecActiveScada() ? scadaSettings.activeSpec : '')}" oninput="onScadaActiveSpecInput(this.value)" placeholder="เช่น 400 AAAC 115kV, 795 MCM หรือชื่อช่วงสาย..." class="flex-1 min-w-0 px-2.5 py-1 rounded bg-slate-900 text-white border border-slate-600 text-xs"></div><div class="bg-slate-800/90 px-2.5 py-2 rounded-xl border border-slate-700 space-y-2"><div id="scadaQuickColorRowWrap" class="flex items-center gap-1.5 flex-wrap w-full pb-1.5 border-b border-slate-700/80"></div><div class="flex flex-wrap items-center justify-between gap-2"><div id="scadaDrawStatusHint" class="text-[11px] font-bold text-amber-300 truncate">👆 จิ้มหมุดต้นทาง เพื่อเริ่มลากสายไฟ</div><div class="flex items-center gap-1"><button type="button" id="btnToolbarUndoOnePoint" onclick="undoScadaDrawOnePoint()">↩️ ย้อนกลับ (0)</button><button type="button" id="btnToolbarRedoOnePoint" onclick="redoScadaDrawOnePoint()" class="hidden bg-slate-700 text-white px-2 py-1 rounded-lg text-[10px] font-bold">↪️</button><button type="button" onclick="resetScadaDrawSource()" class="bg-sky-600 text-white px-2 py-1 rounded-lg text-[10px] font-bold">✂️ จุดแยกใหม่</button></div></div></div></div><div id="scadaMoveWirePanel" class="hidden pt-2 border-t border-slate-700 space-y-2"><div class="flex flex-wrap items-center justify-between gap-1.5"><div class="flex flex-wrap items-center gap-1"><button type="button" id="btnWireSubMode-grip" onclick="setScadaWireMoveSubMode('grip')">👆 ดึงดัดสาย</button><button type="button" id="btnWireSubMode-shift" onclick="setScadaWireMoveSubMode('shift')">↔️ เลื่อนทั้งเส้น</button><button type="button" id="btnWireSubMode-delete_vertex" onclick="setScadaWireMoveSubMode('delete_vertex')">🗑️ แตะลบมุม</button></div><div class="flex flex-wrap items-center gap-1"><button type="button" id="btnWireOrthoToggle" onclick="toggleScadaWireOrthoSnap()">📐 มุมฉาก: ปิด</button><button type="button" onclick="straightenSelectedWire()" class="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">📏 ดึงตึง</button><button type="button" id="btnWireUndoMove" onclick="undoScadaWireMove()" class="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-700 text-white">↩️ ย้อนกลับ (0)</button></div></div><div id="scadaMoveWireHintText" class="text-[11px] font-bold text-cyan-300 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700"></div></div><div id="scadaMovePinPanel" class="hidden pt-2 border-t border-slate-700 space-y-2"><div class="flex flex-wrap items-center justify-between gap-1.5"><div class="flex flex-wrap items-center gap-1"><button type="button" id="btnPinMoveSnapToggle" onclick="togglePinMoveWireSnap()">🧲 ดูดเข้าสายไฟ: เปิด</button><button type="button" id="btnPinMoveTapPlaceToggle" onclick="togglePinMoveTapToPlace()">🎯 แตะแมพเพื่อวาง: ปิด</button></div><div class="flex flex-wrap items-center gap-1"><button type="button" onclick="openSelectedPinModalFromMoveBar()" class="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">⌨️ แก้พิกัดตัวเลข</button><button type="button" id="btnPinMoveUndo" onclick="undoScadaPinMove()" class="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-700 text-white">↩️ ย้อนกลับ (0)</button></div></div><div id="scadaMovePinHintText" class="text-[11px] font-bold text-teal-300 bg-slate-800/90 px-2.5 py-1.5 rounded-xl border border-slate-700"></div></div><div id="scadaCutDdePanel" class="hidden pt-2 border-t border-slate-700"><div class="flex flex-wrap items-center justify-between gap-2 bg-rose-950/90 border border-rose-400/60 px-3 py-2 rounded-xl"><div class="text-[11px] font-bold text-rose-100">✂️ <b>โหมดตัดกลางสายไฟ (DDE):</b> จิ้มบนเส้นสายไฟจุดที่ต้องการตัด ระบบจะสร้างหมุด <b>╣╠ DDE</b> ปลายสายชนกันไม่ต่อถึงกัน (หากลบหมุด DDE ออก สายจะสมานต่อกลับเหมือนเดิมอัตโนมัติ)</div><button type="button" onclick="toggleScadaCutDdeMode(false)" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shrink-0 shadow">✅ เสร็จสิ้นโหมดตัดสาย</button></div></div>`;
            mapBox.insertBefore(bar, mapBox.firstChild);
            renderQuickToolbarColorButtons(scadaSettings.activeColor); updateToolbarToggleButtonsUI(); updateMovePanelButtonsUI(); updatePinMoveToolbarUI(); updateDrawUndoButtonsUI();
            organizeScadaToolbarCategories();
            if (typeof window.__peaOnScadaToolbarMounted === 'function') {
                try { window.__peaOnScadaToolbarMounted(bar); } catch (e) {}
            }
            if (typeof MutationObserver !== 'undefined') {
                if (scadaToolbarMutationObserver) scadaToolbarMutationObserver.disconnect();
                scadaToolbarMutationObserver = new MutationObserver(() => organizeScadaToolbarCategories());
                scadaToolbarMutationObserver.observe(bar, { childList: true, subtree: true });
            }
        } else if (document.getElementById('scadaControlToolbar')) {
            organizeScadaToolbarCategories();
        }
        const mapEl = document.getElementById('labeledInteractiveMap');
        if (mapEl?.parentElement && !document.getElementById('scadaFloatingDrawUndoBar')) {
            const fb = document.createElement('div'); fb.id = 'scadaFloatingDrawUndoBar';
            fb.className = 'hidden absolute bottom-6 right-2.5 z-[450] items-center gap-1.5 bg-slate-900/95 text-white p-1.5 rounded-2xl shadow-2xl border border-amber-400/50';
            fb.innerHTML = `<button type="button" id="btnFloatUndoOnePoint" onclick="undoScadaDrawOnePoint()">↩️ ย้อนกลับ</button><button type="button" id="btnFloatRedoOnePoint" onclick="redoScadaDrawOnePoint()" class="hidden bg-slate-700 text-amber-300 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold">↪️</button><button type="button" onclick="toggleScadaDrawMode(false)" class="bg-emerald-500 text-slate-950 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold">✅ เสร็จ</button>`;
            if (typeof L !== 'undefined' && L.DomEvent) { L.DomEvent.disableClickPropagation(fb); L.DomEvent.disableScrollPropagation(fb); }
            mapEl.parentElement.appendChild(fb);
        }
    }

    function onScadaActiveFeederInput(v) { scadaSettings.activeFeeder = String(v || '').trim().toUpperCase(); localStorage.setItem('elec_scada_last_feeder', scadaSettings.activeFeeder); }
    function onScadaActiveCableChange(v) {
        const customRow = document.getElementById('scadaCustomSpecRow');
        const spInp = document.getElementById('scadaActiveSpecInput');
        if (v === '__CUSTOM__') {
            scadaSettings.activeCableKey = '__CUSTOM__';
            localStorage.setItem('elec_scada_last_cable_key', '__CUSTOM__');
            preserveMapScreenAnchorAcrossLayout(scadaSettings.fromPinId, () => {
                customRow?.classList.remove('hidden');
            });
            if (isPureCableSpecLabelScada(scadaSettings.activeSpec)) {
                scadaSettings.activeSpec = '';
                localStorage.setItem('elec_scada_last_spec', '');
            }
            if (spInp) {
                spInp.value = scadaSettings.activeSpec || '';
                spInp.focus();
            }
            updateDrawHintText();
            return;
        }
        if (customRow && !customRow.classList.contains('hidden')) {
            preserveMapScreenAnchorAcrossLayout(scadaSettings.fromPinId, () => {
                customRow.classList.add('hidden');
            });
        } else {
            customRow?.classList.add('hidden');
        }
        const code = normConductorCodeScada(v, false) || 'SAC185';
        scadaSettings.activeCableKey = code;
        localStorage.setItem('elec_scada_last_cable_key', code);
        const specLbl = getConductorSpecLabelScada(code);
        if (specLbl) {
            scadaSettings.activeSpec = specLbl;
            localStorage.setItem('elec_scada_last_spec', specLbl);
            if (spInp) spInp.value = '';
        }
        const nextStyle = isUgConductorScada(code) ? 'ug' : 'oh';
        scadaSettings.lineStyle = nextStyle;
        localStorage.setItem('elec_scada_last_line_style', nextStyle);
        const stSel = document.getElementById('scadaActiveStyleSelect');
        if (stSel && stSel.value !== nextStyle) stSel.value = nextStyle;
        const cbSel = document.getElementById('scadaActiveCableKeySelect');
        if (cbSel && cbSel.value !== code) cbSel.value = code;
        updateDrawHintText();
    }
    function onScadaActiveSpecInput(v) {
        scadaSettings.activeSpec = String(v || '').trim();
        localStorage.setItem('elec_scada_last_spec', scadaSettings.activeSpec);
        if (scadaSettings.activeCableKey === '__CUSTOM__') {
            localStorage.setItem('elec_scada_last_cable_key', '__CUSTOM__');
            updateDrawHintText();
            return;
        }
        const inferred = normConductorCodeScada(scadaSettings.activeSpec, scadaSettings.lineStyle === 'ug');
        if (inferred) {
            scadaSettings.activeCableKey = inferred;
            localStorage.setItem('elec_scada_last_cable_key', inferred);
            const cbSel = document.getElementById('scadaActiveCableKeySelect');
            if (cbSel && cbSel.value !== inferred) cbSel.value = inferred;
        }
        updateDrawHintText();
    }
    function onScadaActivePhaseChange(v) {
        scadaSettings.activePhases = normPhaseCodeScada(v);
        const phSel = document.getElementById('scadaActivePhaseSelect');
        if (phSel && phSel.value !== scadaSettings.activePhases) phSel.value = scadaSettings.activePhases;
        updateDrawHintText();
    }
    function onScadaActiveStyleChange(v) {
        scadaSettings.lineStyle = v === 'ug' ? 'ug' : 'oh';
        localStorage.setItem('elec_scada_last_line_style', scadaSettings.lineStyle);
        const curKey = scadaSettings.activeCableKey;
        if (curKey === '__CUSTOM__') return;
        if (scadaSettings.lineStyle === 'ug' && !isUgConductorScada(curKey)) {
            onScadaActiveCableChange(is115KvConductorScada(curKey) ? 'UG400_115' : 'UG240');
        } else if (scadaSettings.lineStyle === 'oh' && isUgConductorScada(curKey)) {
            onScadaActiveCableChange(curKey === 'UG400_115' ? 'AAC400' : 'SAC185');
        }
    }
    function onScadaRouteModeChange(v) { scadaSettings.routeMode = v === 'cad' ? 'cad' : 'road'; localStorage.setItem('elec_scada_draw_mode', scadaSettings.routeMode); updateDrawHintText(); }
    function onScadaSideOffsetChange(v) { scadaSettings.sideOffset = parseInt(v, 10) || 0; localStorage.setItem('elec_scada_side_offset', String(scadaSettings.sideOffset)); }
    function setScadaDrawColor(hex) { scadaSettings.activeColor = normHex(hex) || '#10b981'; localStorage.setItem('elec_scada_last_color', scadaSettings.activeColor); renderQuickToolbarColorButtons(scadaSettings.activeColor); renderScadaDrawPreview(); }
    function onScadaLineWeightChange(v) { scadaSettings.lineWeight = parseFloat(v) || 1.8; localStorage.setItem('elec_scada_line_weight', String(scadaSettings.lineWeight)); scheduleUnifiedScadaRefresh(); }
    function onScadaFeederFilterChange(v) {
        scadaSettings.feederFilter = (!v || v === 'ALL') ? 'ALL' : (normFd(v) || 'ALL');
        currentlyOpenEdgePopup = null;
        currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        window.refreshPeaGridSafetyMapLayer?.();
        restoreMapFloatingUiIfNoPopup();
    }

    function toggleScadaWatchlistTxOnlyFilter(forceValOpt = undefined) {
        scadaTxWatchOnlyFilter = typeof forceValOpt === 'boolean' ? forceValOpt : !scadaTxWatchOnlyFilter;
        const btn = document.getElementById('btnToggleScadaTxWatchOnly');
        if (btn) {
            btn.setAttribute('aria-pressed', scadaTxWatchOnlyFilter ? 'true' : 'false');
            btn.className = scadaTxWatchOnlyFilter
                ? 'px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white border border-amber-300 text-[10.5px] font-extrabold shadow transition cursor-pointer'
                : 'px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 text-[10.5px] font-extrabold transition cursor-pointer';
            btn.textContent = scadaTxWatchOnlyFilter ? '🔥 เฉพาะหม้อแปลงเฝ้าระวัง (เปิดอยู่)' : '🔥 หม้อแปลงเฝ้าระวัง';
        }
        currentlyOpenEdgePopup = null;
        currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        renderLabeledPlacesList(true);
        scheduleUnifiedScadaRefresh();
        showToast(scadaTxWatchOnlyFilter ? '🔥 แสดงเฉพาะหม้อแปลงโหลด >80% หรือเกินรอบวัดโหลด 1 ปี' : '🔌 แสดงอุปกรณ์ทั้งหมดบนผัง SCADA');
    }

    function focusScadaPinById(pinId) {
        const cleanId = String(pinId || '').trim();
        if (!cleanId) return;
        if (currentActiveMainTab !== 'map') switchTechMainTab('map');
        if (scadaTxWatchOnlyFilter) toggleScadaWatchlistTxOnlyFilter(false);
        if (scadaSettings.feederFilter !== 'ALL') {
            scadaSettings.feederFilter = 'ALL';
            const sel = document.getElementById('scadaFeederFilterSelect');
            if (sel) sel.value = 'ALL';
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
        }
        setTimeout(() => focusSinglePinOnMap(cleanId), 120);
    }

    function toggleScadaLinesVisibility() { scadaSettings.showLines = !scadaSettings.showLines; if (!scadaSettings.showLines) { currentlyOpenEdgePopup = null; leafletMap?.closePopup(); } updateToolbarToggleButtonsUI(); scheduleUnifiedScadaRefresh(); restoreMapFloatingUiIfNoPopup(); }
    function toggleScadaAutoJumperMode() { scadaSettings.autoJumper = !scadaSettings.autoJumper; localStorage.setItem('elec_scada_auto_jumper', String(scadaSettings.autoJumper)); updateToolbarToggleButtonsUI(); scheduleUnifiedScadaRefresh(); }
    function toggleScadaAntiOverlapMode() { scadaSettings.antiOverlap = !scadaSettings.antiOverlap; localStorage.setItem('elec_scada_anti_overlap', String(scadaSettings.antiOverlap)); updateToolbarToggleButtonsUI(); scheduleUnifiedScadaRefresh(); }
    // ===== จบพาทที่ 3 / 4 ของไฟล์ scada-engine.js (v6.9) =====
        // ===== เริ่มพาทที่ 4 / 4 ของไฟล์ scada-engine.js (v6.9 — วางต่อจากพาทที่ 3 / 4 จนจบไฟล์) =====
    // ========================================================================
    // 11. โหมดวาดสายกั้นข้ามสาขา, T-Tap คงเลนขนาน, ดัดสาย CAD & ย้ายหมุดรองรับ 2 นิ้วซูม
    // ========================================================================
    function formatScadaNowStampTh() {
        try {
            return new Date().toLocaleString('th-TH', {
                timeZone: 'Asia/Bangkok',
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }) + ' น.';
        } catch (e) {
            const bkk = new Date(Date.now() + 7 * 3600 * 1000);
            return `${String(bkk.getUTCDate()).padStart(2, '0')}/${String(bkk.getUTCMonth() + 1).padStart(2, '0')} ${String(bkk.getUTCHours()).padStart(2, '0')}:${String(bkk.getUTCMinutes()).padStart(2, '0')} น.`;
        }
    }

    function flushPendingRefreshIfIdle() {
        if (!activeDragCleanupFn && pendingRefreshAfterDrag) {
            pendingRefreshAfterDrag = false; renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
        }
    }

    function flushDeferredCloudRegIfIdle() {
        if (!simState.active && !isExternalSandboxActive() && Core?.simSandbox?.deferredCloudLocReg) {
            const pendingReg = Core.simSandbox.deferredCloudLocReg;
            Core.simSandbox.deferredCloudLocReg = null;
            window.__mergeCloudEquipRegistry?.(pendingReg);
            return true;
        }
        return false;
    }

    function cancelActiveScadaDrag() {
        if (typeof activeDragCleanupFn === 'function') { const fn = activeDragCleanupFn; activeDragCleanupFn = null; try { fn(); } catch (e) {} }
        document.getElementById('labeledInteractiveMap')?.classList.remove('scada-move-wire-dragging', 'scada-move-pin-dragging');
        liveDragLayer?.clearLayers(); pinMovePreviewLayer?.clearLayers();
        leafletMap?.dragging?.enable(); flushPendingRefreshIfIdle();
    }

    function simplifyCoordsDP(pts, tol) {
        if (!pts || pts.length <= 2) return pts || [];
        let maxD = 0, idx = 0;
        const s = pts[0], e = pts[pts.length - 1], dx = e[0] - s[0], dy = e[1] - s[1], lSq = dx * dx + dy * dy;
        for (let i = 1; i < pts.length - 1; i++) {
            const t = lSq > 0 ? Math.max(0, Math.min(1, ((pts[i][0] - s[0]) * dx + (pts[i][1] - s[1]) * dy) / lSq)) : 0;
            const d = Math.hypot(pts[i][0] - (s[0] + t * dx), pts[i][1] - (s[1] + t * dy));
            if (d > maxD) { maxD = d; idx = i; }
        }
        return maxD > tol ? simplifyCoordsDP(pts.slice(0, idx + 1), tol).slice(0, -1).concat(simplifyCoordsDP(pts.slice(idx), tol)) : [s, e];
    }

    async function fetchRoadCounterFlowSafeWaypoints(lat1, lon1, lat2, lon2) {
        const urls = [
            `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`,
            `https://router.project-osrm.org/route/v1/foot/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`
        ];
        for (const u of urls) {
            try {
                const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 3000);
                const res = await fetch(u, { signal: ctrl.signal }); clearTimeout(tm);
                const coords = res.ok ? (await res.json())?.routes?.[0]?.geometry?.coordinates : null;
                if (coords?.length > 2) {
                    const ll = coords.map(c => [Number(c[1].toFixed(6)), Number(c[0].toFixed(6))]), simp = simplifyCoordsDP(ll, 0.00007);
                    return (simp.length > 16 ? simplifyCoordsDP(ll, 0.00016) : simp).slice(1, -1).slice(0, 14);
                }
            } catch (e) {}
        }
        return [];
    }

    function updateDrawHintText() {
        const el = document.getElementById('scadaDrawStatusHint'); if (!el) return;
        const phTag = scadaSettings.activePhases && scadaSettings.activePhases !== 'ABC' ? ` [${getScadaPhaseMeta(scadaSettings.activePhases).pillText}]` : '';
        if (!scadaSettings.fromPinId) { el.textContent = `👆 จิ้มหมุดต้นทาง เพื่อเริ่มลากสายไฟ${phTag}`; return; }
        const src = labeledPlaces.find(p => p?.id === scadaSettings.fromPinId);
        el.textContent = `📍 จาก "${src ? src.name : 'ต้นทาง'}"${phTag} ${scadaSettings.tempWaypoints.length ? `[${scadaSettings.tempWaypoints.length} มุม] ` : ''}${scadaSettings.routeMode === 'cad' ? '(จิ้มแมพดัดมุม หรือจิ้มปลายทาง)' : '➔ จิ้มหมุดปลายทาง'}`;
    }

    function updateDrawUndoButtonsUI() {
        const act = scadaSettings.drawActive && canCurrentUserEditScada() && !simState.active && !isExternalSandboxActive();
        const uCnt = drawTracker.undoStack.length, rCnt = drawTracker.redoStack.length;
        const hBdg = document.getElementById('mapLongPressHintBadge'); if (hBdg) hBdg.style.display = isAnyEditModeActive() ? 'none' : '';
        const tbU = document.getElementById('btnToolbarUndoOnePoint'), flU = document.getElementById('btnFloatUndoOnePoint');
        if (tbU) { tbU.innerHTML = `↩️ ย้อนกลับ (${uCnt})`; tbU.disabled = !uCnt; tbU.className = uCnt ? 'bg-amber-500 text-slate-950 px-2.5 py-1 rounded-lg text-[10px] font-extrabold' : 'bg-slate-700 text-slate-400 px-2.5 py-1 rounded-lg text-[10px] opacity-50'; }
        if (flU) { flU.innerHTML = uCnt ? `↩️ ย้อนกลับ (${uCnt})` : '↩️ ย้อนกลับ'; flU.disabled = !uCnt; flU.className = uCnt ? 'bg-amber-400 text-slate-950 px-3 py-1.5 rounded-xl text-[11px] font-extrabold' : 'bg-slate-800 text-slate-500 px-3 py-1.5 rounded-xl text-[11px] opacity-60'; }
        document.getElementById('btnToolbarRedoOnePoint')?.classList.toggle('hidden', !rCnt);
        document.getElementById('btnFloatRedoOnePoint')?.classList.toggle('hidden', !rCnt);
        const fb = document.getElementById('scadaFloatingDrawUndoBar');
        if (fb) { fb.classList.toggle('hidden', !act); fb.classList.toggle('flex', act); }
    }

    function renderScadaDrawPreview() {
        drawPreviewLayer?.clearLayers(); jumperPreviewLayer?.clearLayers();
        if (!scadaSettings.drawActive || !scadaSettings.fromPinId || !drawPreviewLayer) return;
        const src = labeledPlaces.find(p => p?.id === scadaSettings.fromPinId); if (!src) return;
        L.circleMarker([src.lat, src.lon], { pane: 'scadaPreviewPane', radius: 11, color: '#facc15', weight: 2.5, fillColor: scadaSettings.activeColor, fillOpacity: 0.3, interactive: false }).addTo(drawPreviewLayer);
        if (scadaSettings.tempWaypoints.length) {
            L.polyline([[src.lat, src.lon], ...scadaSettings.tempWaypoints], { pane: 'scadaPreviewPane', color: scadaSettings.activeColor, weight: scadaSettings.lineWeight, dashArray: '4, 4', interactive: false }).addTo(drawPreviewLayer);
            scadaSettings.tempWaypoints.forEach(wp => L.circleMarker(wp, { pane: 'scadaPreviewPane', radius: 4, color: '#fff', weight: 1.5, fillColor: '#f59e0b', fillOpacity: 1, interactive: false }).addTo(drawPreviewLayer));
        }
    }

    function renderLiveDrawCrossoverPreview(cursorLL) {
        jumperPreviewLayer?.clearLayers();
        if (!leafletMap || !jumperPreviewLayer || !scadaSettings.drawActive || !scadaSettings.fromPinId || !scadaSettings.autoJumper || !cachedUnderPolylinesPx.length) return;
        const src = labeledPlaces.find(p => p?.id === scadaSettings.fromPinId); if (!src) return;
        const pathLL = [L.latLng(src.lat, src.lon), ...scadaSettings.tempWaypoints.map(w => L.latLng(w[0], w[1])), ...(cursorLL ? [cursorLL] : [])];
        if (pathLL.length < 2) return;
        const z = leafletMap.getZoom();
        const pj = buildWholePolylineJumperArcs(pathLL.map(ll => leafletMap.project(ll, z)), { fromId: src.id, toId: '' }, cachedUnderPolylinesPx, Math.max(6.8, scadaSettings.lineWeight * 3.6) * scadaSettings.jumperScale, false);
        pj.bridges.forEach(arc => {
            const ll = arc.map(pt => { const u = leafletMap.unproject(L.point(pt.x, pt.y), z); return [u.lat, u.lng]; });
            L.polyline(ll, { pane: 'scadaPreviewPane', color: '#0f172a', weight: scadaSettings.lineWeight + 3.8, opacity: 0.9, interactive: false }).addTo(jumperPreviewLayer);
            L.polyline(ll, { pane: 'scadaPreviewPane', color: scadaSettings.activeColor, weight: scadaSettings.lineWeight + 0.8, opacity: 1, interactive: false }).addTo(jumperPreviewLayer);
        });
    }

    function toggleScadaDrawMode(forceState, anchorPinIdOpt = null) {
        const next = typeof forceState === 'boolean' ? forceState : !scadaSettings.drawActive;
        if (next && !guardRealScadaEdit()) return false;
        const anchorPinId = anchorPinIdOpt || scadaSettings.fromPinId || currentlyOpenPopupPinId || null;
        cancelActiveScadaDrag(); isConnectingDrawPin = false;
        currentlyOpenEdgePopup = null;
        currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        preserveMapScreenAnchorAcrossLayout(anchorPinId, () => {
            if (next) { if (cutDdeState.active) toggleScadaCutDdeMode(false); if (moveState.active) toggleScadaWireMoveMode(false); if (pinMoveState.active) toggleScadaPinMoveMode(false); resetMapFiltersForScadaAction(); }
            scadaSettings.drawActive = next; scadaSettings.fromPinId = null; scadaSettings.tempWaypoints = [];
            if (!next) { onScadaActivePhaseChange('ABC'); onScadaActiveCableChange('SAC185'); }
            drawTracker.undoStack = []; drawTracker.redoStack = [];
            syncScadaToolbarCompactForEditMode(next);
            document.getElementById('scadaDrawActivePanel')?.classList.toggle('hidden', !next);
            document.getElementById('labeledInteractiveMap')?.classList.toggle('scada-draw-cursor', next);
            const btn = document.getElementById('btnToggleScadaDrawMode');
            if (btn) { btn.innerHTML = next ? '✅ เสร็จสิ้นการวาด' : '✏️ วาดเส้นสายไฟ'; btn.className = `scada-edit-only ${next ? 'bg-emerald-500' : 'bg-amber-500'} text-slate-950 px-3 py-1 rounded-xl text-[11px] font-extrabold shadow transition`; }
            restoreMapFloatingUiIfNoPopup();
            updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
        });
    }

    function resetScadaDrawSource() {
        if (scadaSettings.fromPinId) { drawTracker.undoStack.push({ type: 'reset_source', prevPinId: scadaSettings.fromPinId, prevWaypoints: JSON.parse(JSON.stringify(scadaSettings.tempWaypoints)) }); drawTracker.redoStack = []; }
        scadaSettings.fromPinId = null; scadaSettings.tempWaypoints = [];
        updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
    }

    function startDrawFromPopupPin(pinId) {
        if (!pinId || !guardRealScadaEdit()) return;
        currentlyOpenPopupPinId = null;
        currentlyOpenEdgePopup = null;
        leafletMap?.closePopup();
        resetMapFiltersForScadaAction();
        const target = labeledPlaces.find(p => p?.id === pinId);
        toggleScadaDrawMode(true, pinId);
        scadaSettings.fromPinId = pinId;
        drawTracker.undoStack = [{ type: 'select_start', pinId }];
        if (target) {
            let fd = target.scadaNode?.fd || '', wireCol = '';
            const incidentPhases = new Set();
            const incidentCables = new Set();
            for (const l of (target.scadaLines || [])) {
                if (!l) continue;
                if (!fd && l.fd) fd = l.fd;
                if (!wireCol && normHex(l.col)) wireCol = normHex(l.col);
                incidentPhases.add(normPhaseCodeScada(l.ph));
                const cbCode = normConductorCodeScada(l, l.st === 'ug');
                if (cbCode) incidentCables.add(cbCode);
            }
            for (const p of labeledPlaces) {
                for (const l of (p?.scadaLines || [])) {
                    if (l?.to === pinId) {
                        if (!fd && l.fd) fd = l.fd;
                        if (!wireCol && normHex(l.col)) wireCol = normHex(l.col);
                        incidentPhases.add(normPhaseCodeScada(l.ph));
                        const cbCode = normConductorCodeScada(l, l.st === 'ug');
                        if (cbCode) incidentCables.add(cbCode);
                    }
                }
            }
            if (fd) { const inp = document.getElementById('scadaActiveFeederInput'); if (inp) inp.value = fd.toUpperCase(); onScadaActiveFeederInput(fd); }
            if (wireCol) setScadaDrawColor(wireCol);
            let inheritedPh = normPhaseCodeScada(target.scadaNode?.ph);
            if (inheritedPh === 'ABC' && incidentPhases.size === 1) {
                const onlyWirePh = Array.from(incidentPhases)[0];
                if (onlyWirePh && onlyWirePh !== 'ABC') inheritedPh = onlyWirePh;
            }
            onScadaActivePhaseChange(inheritedPh);
            if (incidentCables.size === 1) {
                const onlyCable = Array.from(incidentCables)[0];
                if (onlyCable) onScadaActiveCableChange(onlyCable);
            }
        } else {
            onScadaActivePhaseChange('ABC');
        }
        updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
    }

    async function handlePinClickedInDrawMode(targetPinId) {
        lastMarkerClickTs = Date.now();
        if (isConnectingDrawPin) return showToast('⏳ กำลังคำนวณแนวสายไฟ กรุณารอสักครู่...');
        if (!scadaSettings.fromPinId) {
            scadaSettings.fromPinId = targetPinId; scadaSettings.tempWaypoints = [];
            drawTracker.undoStack.push({ type: 'select_start', pinId: targetPinId }); drawTracker.redoStack = [];
            updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
            return;
        }
        if (scadaSettings.fromPinId === targetPinId) return resetScadaDrawSource();

        const startFromId = scadaSettings.fromPinId;
        const fromPin = labeledPlaces.find(p => p?.id === startFromId), toPin = labeledPlaces.find(p => p?.id === targetPinId);
        if (!fromPin || !toPin) return;

        const fromGrp = getPinOwnerGroup(fromPin), toGrp = getPinOwnerGroup(toPin);
        if (fromGrp !== toGrp) {
            showCustomAlert(
                `⛔ ไม่สามารถลากสายไฟข้ามสาขาได้\n• ต้นทาง "${fromPin.name}" อยู่สังกัด ${fromGrp}\n• ปลายทาง "${toPin.name}" อยู่สังกัด ${toGrp}\n\nกรุณาเชื่อมสายเฉพาะอุปกรณ์ในสังกัดเดียวกันเท่านั้น`,
                '🏢 ป้องกันการลากสายไฟข้ามสาขา'
            );
            return;
        }

        isConnectingDrawPin = true;
        try {
            const prevW = JSON.parse(JSON.stringify(scadaSettings.tempWaypoints));
            const prevLines = JSON.parse(JSON.stringify(fromPin.scadaLines || [])), prevToLines = JSON.parse(JSON.stringify(toPin.scadaLines || []));
            let finalW = [...scadaSettings.tempWaypoints];
            if (scadaSettings.routeMode === 'road' && !finalW.length) {
                showToast('⏳ กำลังคำนวณแนวสายไฟตามถนน...');
                finalW = await fetchRoadCounterFlowSafeWaypoints(fromPin.lat, fromPin.lon, toPin.lat, toPin.lon);
                if (!scadaSettings.drawActive || scadaSettings.fromPinId !== startFromId) return;
            }
            const fd = normFd(scadaSettings.activeFeeder) || 'F1';
            let afterLines = null, afterToLines = null;

            await commitPinsUpdate(pins => {
                const p = pins.find(x => x?.id === fromPin.id), pRev = pins.find(x => x?.id === toPin.id);
                if (!p) return false;
                if (pRev && Array.isArray(pRev.scadaLines)) {
                    const beforeRev = pRev.scadaLines.length;
                    pRev.scadaLines = pRev.scadaLines.filter(l => !(l && l.to === fromPin.id && normFd(l.fd) === fd));
                    if (pRev.scadaLines.length !== beforeRev) pRev.updatedAt = nextPinUpdatedIso(pRev, 50);
                    afterToLines = JSON.parse(JSON.stringify(pRev.scadaLines));
                }
                const lines = Array.isArray(p.scadaLines) ? p.scadaLines : [];
                const exIdx = lines.findIndex(l => l && l.to === toPin.id && normFd(l.fd) === fd);
                const drawPh = normPhaseCodeScada(scadaSettings.activePhases);
                const drawCableSource = scadaSettings.activeCableKey === '__CUSTOM__'
                    ? scadaSettings.activeSpec
                    : (scadaSettings.activeCableKey || scadaSettings.activeSpec);
                const drawCb = normConductorCodeScada(drawCableSource, scadaSettings.lineStyle === 'ug');
                const obj = {
                    to: toPin.id, fd, col: scadaSettings.activeColor || '#10b981', st: scadaSettings.lineStyle || 'oh', cat: Date.now(),
                    ...(drawPh !== 'ABC' ? { ph: drawPh } : {}),
                    ...(drawCb ? { cb: drawCb } : {}),
                    ...(scadaSettings.activeSpec ? { lb: scadaSettings.activeSpec } : {}),
                    ...(scadaSettings.sideOffset ? { side: scadaSettings.sideOffset } : {}),
                    ...(finalW.length ? { w: finalW.slice(0, MAX_WIRE_WAYPOINTS) } : {})
                };
                if (exIdx !== -1) lines[exIdx] = obj; else lines.push(obj);
                p.scadaLines = lines; p.updatedAt = nextPinUpdatedIso(p, 50);
                afterLines = JSON.parse(JSON.stringify(lines));
                return true;
            }, `⚡ เชื่อมสาย ${fromPin.name} ➔ ${toPin.name} แล้ว`);

            if (afterLines) {
                drawTracker.undoStack.push({ type: 'connect_pin', fromPinId: fromPin.id, toPinId: toPin.id, prevWaypoints: prevW, prevLines, afterLines, prevToLines, afterToLines });
                drawTracker.redoStack = [];
            }
            scadaSettings.fromPinId = toPin.id; scadaSettings.tempWaypoints = [];
            updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
        } finally { isConnectingDrawPin = false; }
    }

    async function undoScadaDrawOnePoint() {
        if (!scadaSettings.drawActive || isConnectingDrawPin || !drawTracker.undoStack.length || !guardRealScadaEdit()) return;
        const st = drawTracker.undoStack.pop(); drawTracker.redoStack.push(st);
        if (st.type === 'select_start') { scadaSettings.fromPinId = null; scadaSettings.tempWaypoints = []; }
        else if (st.type === 'add_waypoint') scadaSettings.tempWaypoints.pop();
        else if (st.type === 'reset_source') { scadaSettings.fromPinId = st.prevPinId; scadaSettings.tempWaypoints = JSON.parse(JSON.stringify(st.prevWaypoints)); }
        else if (st.type === 'connect_pin') {
            await commitPinsUpdate(pins => {
                const p = pins.find(i => i?.id === st.fromPinId), pT = pins.find(i => i?.id === st.toPinId); if (!p) return false;
                p.scadaLines = JSON.parse(JSON.stringify(st.prevLines)); p.updatedAt = nextPinUpdatedIso(p, 50);
                if (pT && Array.isArray(st.prevToLines)) { pT.scadaLines = JSON.parse(JSON.stringify(st.prevToLines)); pT.updatedAt = nextPinUpdatedIso(pT, 50); }
                return true;
            });
            scadaSettings.fromPinId = st.fromPinId; scadaSettings.tempWaypoints = JSON.parse(JSON.stringify(st.prevWaypoints));
        }
        updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
    }

    async function redoScadaDrawOnePoint() {
        if (!scadaSettings.drawActive || isConnectingDrawPin || !drawTracker.redoStack.length || !guardRealScadaEdit()) return;
        const st = drawTracker.redoStack.pop(); drawTracker.undoStack.push(st);
        if (st.type === 'select_start') { scadaSettings.fromPinId = st.pinId; scadaSettings.tempWaypoints = []; }
        else if (st.type === 'add_waypoint') { scadaSettings.fromPinId = st.pinId; scadaSettings.tempWaypoints.push([...st.wp]); }
        else if (st.type === 'reset_source') { scadaSettings.fromPinId = null; scadaSettings.tempWaypoints = []; }
        else if (st.type === 'connect_pin') {
            await commitPinsUpdate(pins => {
                const p = pins.find(i => i?.id === st.fromPinId), pT = pins.find(i => i?.id === st.toPinId); if (!p) return false;
                p.scadaLines = JSON.parse(JSON.stringify(st.afterLines)); p.updatedAt = nextPinUpdatedIso(p, 50);
                if (pT && Array.isArray(st.afterToLines)) { pT.scadaLines = JSON.parse(JSON.stringify(st.afterToLines)); pT.updatedAt = nextPinUpdatedIso(pT, 50); }
                return true;
            });
            scadaSettings.fromPinId = st.toPinId; scadaSettings.tempWaypoints = [];
        }
        updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); syncLodAndViewportMarkersNow();
    }

    function computePolylineMidpointLatLon(pts) {
        if (!pts?.length) return { lat: 13.1361, lon: 101.0322 };
        if (pts.length === 1) return { lat: Number(pts[0][0]), lon: Number(pts[0][1]) };
        let tot = 0; const segs = [];
        for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); segs.push(d); tot += d; }
        let half = tot * 0.5;
        for (let i = 0; i < segs.length; i++) {
            if (half <= segs[i] || i === segs.length - 1) {
                const t = segs[i] > 1e-9 ? Math.max(0.05, Math.min(0.95, half / segs[i])) : 0.5;
                return { lat: Number((pts[i][0] + t * (pts[i + 1][0] - pts[i][0])).toFixed(6)), lon: Number((pts[i][1] + t * (pts[i + 1][1] - pts[i][1])).toFixed(6)) };
            }
            half -= segs[i];
        }
        return { lat: Number(pts[0][0]), lon: Number(pts[0][1]) };
    }

    async function createTTapOnScadaEdge(fromPinId, edgeIdx) {
        if (!guardRealScadaEdit()) return;
        const lastClk = window.__scadaLastLineClick;
        const hasExactClk = Boolean(lastClk && lastClk.fromId === fromPinId && lastClk.edgeIdx === edgeIdx && !isNaN(parseFloat(lastClk.lat)) && !isNaN(parseFloat(lastClk.lon)));
        const renderedPath = renderedEdgePathsMap.get(`${fromPinId}__${edgeIdx}`);
        window.__scadaLastLineClick = null; currentlyOpenEdgePopup = null;
        leafletMap?.closePopup(); resetMapFiltersForScadaAction();
        let newId = '';

        const ok = await commitPinsUpdate(pins => {
            const pF = pins.find(i => i?.id === fromPinId), e = pF?.scadaLines?.[edgeIdx], pT = e ? pins.find(i => i?.id === e.to) : null;
            if (!pF || !e || !pT) return false;
            const ownerGrp = getPinOwnerGroup(pF);
            const oldToId = pT.id;
            const raw = [[Number(pF.lat), Number(pF.lon)], ...(e.w || []), [Number(pT.lat), Number(pT.lon)]];
            const vis = (Array.isArray(renderedPath) && renderedPath.length >= 2) ? renderedPath : raw;
            const fallbackMid = computePolylineMidpointLatLon(vis);
            const cLat = hasExactClk ? parseFloat(lastClk.lat) : fallbackMid.lat, cLon = hasExactClk ? parseFloat(lastClk.lon) : fallbackMid.lon;
            const cos = Math.cos((cLat * Math.PI) / 180) || 1;

            let bVisD = Infinity, bLat = cLat, bLon = cLon;
            for (let i = 0; i < vis.length - 1; i++) {
                const dx = (vis[i + 1][1] - vis[i][1]) * cos, dy = vis[i + 1][0] - vis[i][0], lSq = dx * dx + dy * dy;
                const t = Math.max(0.03, Math.min(0.97, lSq > 1e-14 ? (((cLon - vis[i][1]) * cos * dx + (cLat - vis[i][0]) * dy) / lSq) : 0.5));
                const la = vis[i][0] + t * dy, lo = vis[i][1] + t * (vis[i + 1][1] - vis[i][1]), d = ((cLon - lo) * cos) ** 2 + (cLat - la) ** 2;
                if (d < bVisD) { bVisD = d; bLat = Number(la.toFixed(6)); bLon = Number(lo.toFixed(6)); }
            }

            let bRawD = Infinity, bSeg = 0, rawProjLa = bLat, rawProjLo = bLon;
            for (let i = 0; i < raw.length - 1; i++) {
                const dx = (raw[i + 1][1] - raw[i][1]) * cos, dy = raw[i + 1][0] - raw[i][0], lSq = dx * dx + dy * dy;
                const t = Math.max(0.03, Math.min(0.97, lSq > 1e-14 ? (((bLon - raw[i][1]) * cos * dx + (bLat - raw[i][0]) * dy) / lSq) : 0.5));
                const la = raw[i][0] + t * dy, lo = raw[i][1] + t * (raw[i + 1][1] - raw[i][1]), d = ((bLon - lo) * cos) ** 2 + (bLat - la) ** 2;
                if (d < bRawD) { bRawD = d; bSeg = i; rawProjLa = la; rawProjLo = lo; }
            }

            let keepSide = e.side || 0;
            const siblingRefs = [];
            pins.forEach(sp => {
                (sp?.scadaLines || []).forEach((sl, sIdx) => {
                    if (!sl || (sp.id === fromPinId && sIdx === edgeIdx)) return;
                    if ((sp.id === pF.id && sl.to === oldToId) || (sp.id === oldToId && sl.to === pF.id)) siblingRefs.push({ owner: sp, line: sl, sameDir: sp.id === pF.id });
                });
            });
            if (siblingRefs.length > 0 && !keepSide && leafletMap) {
                const pRawA = leafletMap.latLngToLayerPoint([raw[bSeg][0], raw[bSeg][1]]), pRawB = leafletMap.latLngToLayerPoint([raw[bSeg + 1][0], raw[bSeg + 1][1]]);
                const pTap = leafletMap.latLngToLayerPoint([bLat, bLon]), pBase = leafletMap.latLngToLayerPoint([rawProjLa, rawProjLo]);
                const vx = pRawB.x - pRawA.x, vy = pRawB.y - pRawA.y;
                keepSide = ((-vy) * (pTap.x - pBase.x) + vx * (pTap.y - pBase.y)) >= 0 ? 1 : -1;
                if (siblingRefs.length === 1 && !siblingRefs[0].line.side) {
                    siblingRefs[0].line.side = siblingRefs[0].sameDir ? -keepSide : keepSide;
                    siblingRefs[0].owner.updatedAt = nextPinUpdatedIso(siblingRefs[0].owner, 50);
                }
            }

            const w1 = raw.slice(1, bSeg + 1), w2 = raw.slice(bSeg + 1, -1), updIso = nextPinUpdatedIso(pF, 100), chId = 'ttc_' + Date.now();
            const initCol = normHex(e.col) || '#10b981';
            newId = sanitizeEquipPinId('');
            const origPh = normPhaseCodeScada(e.ph);
            const origCb = normConductorCodeScada(e, e.st === 'ug');
            const cont = {
                to: oldToId, fd: e.fd, col: initCol, st: e.st || 'oh',
                ...(origPh !== 'ABC' ? { ph: origPh } : {}),
                ...(origCb ? { cb: origCb } : {}),
                ...(e.cat ? { cat: e.cat } : {}), ...(e.lb ? { lb: e.lb } : {}), ...(keepSide ? { side: keepSide } : {}),
                ...(e.off ? { off: e.off } : {}), ...(e.jp ? { jp: e.jp } : {}), ...(e.jf ? { jf: e.jf } : {}),
                ...(e.customSingleCol ? { customSingleCol: 1, ...(e.customOwnerBrk ? { customOwnerBrk: e.customOwnerBrk } : {}) } : {}),
                ...(w2.length ? { w: w2 } : {}), ...(e._ttapId ? { _ttapId: e._ttapId } : {}), _ttapFromId: chId, _ttapTrunk: true
            };
            const edgeStateLive = cachedTopology?.edgeStates?.get(`${fromPinId}__${edgeIdx}`);
            const tapFd = cleanTapFeederScada(edgeStateLive?.primarySource?.feeder || edgeStateLive?.physSource?.feeder || e.fd);
            const tapNodeId = buildDefaultTTapNodeIdScada({ id: newId, name: `T-Tap (${tapFd || 'Line'})`, scadaNode: { fd: tapFd } }, pins, tapFd ? new Map([[newId, tapFd]]) : null);
            pins.unshift({
                id: newId, name: `T-Tap (${tapFd || e.fd || 'Line'})`, note: 'จุดแทปกลางสาย', isTTap: true, lat: bLat, lon: bLon,
                pinColor: safeHexToPinKey(initCol), ownerGroup: ownerGrp,
                ownerUser: localStorage.getItem('elec_app_current_user') || 'admin',
                scadaNode: { t: 'TAP', id: tapNodeId, st: 'C', col: initCol, fd: tapFd, ...(origPh !== 'ABC' ? { ph: origPh } : {}) }, scadaLines: [cont], updatedAt: updIso
            });
            e.to = newId; e._ttapId = chId;
            if (keepSide) e.side = keepSide;
            if (w1.length) e.w = w1; else delete e.w;
            pF.updatedAt = updIso;
            return true;
        }, '✂️ สร้างจุด T-Tap สำเร็จ! ลากสายแยกออกไปได้เลย');
        restoreMapFloatingUiIfNoPopup();
        if (ok && newId) setTimeout(() => startDrawFromPopupPin(newId), 180);
    }

    function toggleScadaCutDdeMode(forceState) {
        const next = typeof forceState === 'boolean' ? forceState : !cutDdeState.active;
        if (next && !guardRealScadaEdit()) return false;
        const anchorPinId = currentlyOpenPopupPinId || scadaSettings.fromPinId || null;
        cancelActiveScadaDrag();
        currentlyOpenEdgePopup = null;
        currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        preserveMapScreenAnchorAcrossLayout(anchorPinId, () => {
            if (next) {
                if (scadaSettings.drawActive) toggleScadaDrawMode(false);
                if (moveState.active) toggleScadaWireMoveMode(false);
                if (pinMoveState.active) toggleScadaPinMoveMode(false);
                if (!scadaSettings.showLines) {
                    scadaSettings.showLines = true;
                    localStorage.setItem('elec_scada_show_lines', 'true');
                    updateToolbarToggleButtonsUI();
                }
                resetMapFiltersForScadaAction();
            }
            cutDdeState.active = next;
            syncScadaToolbarCompactForEditMode(next);
            document.getElementById('labeledInteractiveMap')?.classList.toggle('scada-cut-dde-active', next);
            document.getElementById('scadaCutDdePanel')?.classList.toggle('hidden', !next);
            const btn = document.getElementById('btnToggleScadaCutDdeMode');
            if (btn) {
                btn.innerHTML = next ? '✅ เสร็จสิ้นตัดสาย' : '✂️ ตัดสาย (DDE)';
                btn.className = `scada-edit-only ${next ? 'bg-amber-400 text-slate-950' : 'bg-rose-600 hover:bg-rose-500 text-white'} px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition`;
            }
            restoreMapFloatingUiIfNoPopup();
            syncLodAndViewportMarkersNow();
            renderUnifiedScadaMap();
        });
        return next;
    }

    function buildNextDdeIdentifierForBranchScada(pins, ownerGrp, fdHint = '') {
        const cleanFd = cleanTapFeederScada(fdHint);
        const usedSeqs = new Set();
        (Array.isArray(pins) ? pins : []).forEach(p => {
            if (!p || getPinOwnerGroup(p) !== ownerGrp) return;
            const hay = `${p.name || ''} ${p?.scadaNode?.id || ''}`;
            const m = hay.match(/DDE[-\s]*0*(\d+)/i);
            if (m) {
                const n = parseInt(m[1], 10);
                if (n > 0) usedSeqs.add(n);
            }
        });
        let seq = 1;
        while (usedSeqs.has(seq)) seq++;
        const seqStr = String(seq).padStart(2, '0');
        const ddeId = cleanFd ? `${cleanFd}-DDE-${seqStr}` : `DDE-${seqStr}`;
        return { ddeId, ddeName: ddeId };
    }

    function cutEdgeWithDdeInPinsList(pins, fromPinId, edgeIdx, explicitCoordOpt = null, renderedPathOpt = null) {
        if (!Array.isArray(pins)) return { ok: false };
        const pF = pins.find(i => i?.id === fromPinId);
        const e = pF?.scadaLines?.[edgeIdx];
        const pT = e ? pins.find(i => i?.id === e.to) : null;
        if (!pF || !e || !pT) return { ok: false };

        const ownerGrp = getPinOwnerGroup(pF);
        const oldToId = pT.id;
        const raw = [[Number(pF.lat), Number(pF.lon)], ...(e.w || []), [Number(pT.lat), Number(pT.lon)]];
        const vis = (Array.isArray(renderedPathOpt) && renderedPathOpt.length >= 2) ? renderedPathOpt : raw;
        const fallbackMid = computePolylineMidpointLatLon(vis);
        const hasExplicit = Boolean(explicitCoordOpt && isFinite(Number(explicitCoordOpt.lat)) && isFinite(Number(explicitCoordOpt.lon)));
        const cLat = hasExplicit ? Number(explicitCoordOpt.lat) : fallbackMid.lat;
        const cLon = hasExplicit ? Number(explicitCoordOpt.lon) : fallbackMid.lon;
        const cos = Math.cos((cLat * Math.PI) / 180) || 1;

        let bVisD = Infinity, bLat = cLat, bLon = cLon;
        for (let i = 0; i < vis.length - 1; i++) {
            const dx = (vis[i + 1][1] - vis[i][1]) * cos, dy = vis[i + 1][0] - vis[i][0], lSq = dx * dx + dy * dy;
            const t = Math.max(0.03, Math.min(0.97, lSq > 1e-14 ? (((cLon - vis[i][1]) * cos * dx + (cLat - vis[i][0]) * dy) / lSq) : 0.5));
            const la = vis[i][0] + t * dy, lo = vis[i][1] + t * (vis[i + 1][1] - vis[i][1]), d = ((cLon - lo) * cos) ** 2 + (cLat - la) ** 2;
            if (d < bVisD) { bVisD = d; bLat = Number(la.toFixed(6)); bLon = Number(lo.toFixed(6)); }
        }

        let bRawD = Infinity, bSeg = 0, rawProjLa = bLat, rawProjLo = bLon;
        for (let i = 0; i < raw.length - 1; i++) {
            const dx = (raw[i + 1][1] - raw[i][1]) * cos, dy = raw[i + 1][0] - raw[i][0], lSq = dx * dx + dy * dy;
            const t = Math.max(0.03, Math.min(0.97, lSq > 1e-14 ? (((bLon - raw[i][1]) * cos * dx + (bLat - raw[i][0]) * dy) / lSq) : 0.5));
            const la = raw[i][0] + t * dy, lo = raw[i][1] + t * (raw[i + 1][1] - raw[i][1]), d = ((bLon - lo) * cos) ** 2 + (bLat - la) ** 2;
            if (d < bRawD) { bRawD = d; bSeg = i; rawProjLa = la; rawProjLo = lo; }
        }

        let keepSide = e.side || 0;
        const siblingRefs = [];
        pins.forEach(sp => {
            (sp?.scadaLines || []).forEach((sl, sIdx) => {
                if (!sl || (sp.id === fromPinId && sIdx === edgeIdx)) return;
                if ((sp.id === pF.id && sl.to === oldToId) || (sp.id === oldToId && sl.to === pF.id)) {
                    siblingRefs.push({ owner: sp, line: sl, sameDir: sp.id === pF.id });
                }
            });
        });
        if (siblingRefs.length > 0 && !keepSide && leafletMap) {
            const pRawA = leafletMap.latLngToLayerPoint([raw[bSeg][0], raw[bSeg][1]]), pRawB = leafletMap.latLngToLayerPoint([raw[bSeg + 1][0], raw[bSeg + 1][1]]);
            const pTap = leafletMap.latLngToLayerPoint([bLat, bLon]), pBase = leafletMap.latLngToLayerPoint([rawProjLa, rawProjLo]);
            const vx = pRawB.x - pRawA.x, vy = pRawB.y - pRawA.y;
            keepSide = ((-vy) * (pTap.x - pBase.x) + vx * (pTap.y - pBase.y)) >= 0 ? 1 : -1;
            if (siblingRefs.length === 1 && !siblingRefs[0].line.side) {
                siblingRefs[0].line.side = siblingRefs[0].sameDir ? -keepSide : keepSide;
                siblingRefs[0].owner.updatedAt = nextPinUpdatedIso(siblingRefs[0].owner, 50);
            }
        }

        const w1 = raw.slice(1, bSeg + 1);
        const w2 = raw.slice(bSeg + 1, -1);
        const updIso = nextPinUpdatedIso(pF, 100);
        const initCol = normHex(e.col) || '#10b981';
        const newId = sanitizeEquipPinId('');
        const origPh = normPhaseCodeScada(e.ph);
        const origCb = normConductorCodeScada(e, e.st === 'ug');
        const edgeStateLive = cachedTopology?.edgeStates?.get(`${fromPinId}__${edgeIdx}`);
        const ddeFd = cleanTapFeederScada(edgeStateLive?.primarySource?.feeder || edgeStateLive?.physSource?.feeder || e.fd || pF?.scadaNode?.fd || pT?.scadaNode?.fd);
        const { ddeId, ddeName } = buildNextDdeIdentifierForBranchScada(pins, ownerGrp, ddeFd);

        const cont = {
            to: oldToId,
            fd: e.fd,
            col: initCol,
            st: e.st || 'oh',
            ...(origPh !== 'ABC' ? { ph: origPh } : {}),
            ...(origCb ? { cb: origCb } : {}),
            ...(e.cat ? { cat: e.cat } : {}),
            ...(e.lb ? { lb: e.lb } : {}),
            ...(keepSide ? { side: keepSide } : {}),
            ...(e.off ? { off: e.off } : {}),
            ...(e.jp ? { jp: e.jp } : {}),
            ...(e.jf ? { jf: e.jf } : {}),
            ...(e.customSingleCol ? { customSingleCol: 1, ...(e.customOwnerBrk ? { customOwnerBrk: e.customOwnerBrk } : {}) } : {}),
            ...(w2.length ? { w: w2 } : {}),
            ...(e._ttapId ? { _ttapId: e._ttapId } : {})
        };

        const ddePin = {
            id: newId,
            name: ddeName,
            note: `จุดตัดสายปลายสายชนกันไม่ต่อกัน (DDE) ช่วง ${pF.name || '-'} ↔ ${pT.name || '-'}`,
            lat: bLat,
            lon: bLon,
            pinColor: 'red',
            ownerGroup: ownerGrp,
            ownerUser: localStorage.getItem('elec_app_current_user') || 'admin',
            scadaNode: {
                t: 'DDE',
                id: ddeId,
                st: 'O',
                normSt: 'O',
                col: '#e11d48',
                ...(ddeFd ? { fd: ddeFd } : {}),
                ...(origPh !== 'ABC' ? { ph: origPh } : {})
            },
            scadaLines: [cont],
            updatedAt: updIso
        };

        pins.unshift(ddePin);
        e.to = newId;
        delete e._ttapId;
        if (keepSide) e.side = keepSide;
        if (w1.length) e.w = w1; else delete e.w;
        pF.updatedAt = updIso;

        return { ok: true, ddePinId: newId, ddeId, ddeName, lat: bLat, lon: bLon, fromName: pF.name || '', toName: pT.name || '' };
    }

    async function createDdeCutOnScadaEdge(fromPinId, edgeIdx, explicitCoordOpt = null) {
        if (!guardRealScadaEdit()) return null;
        const lastClk = window.__scadaLastLineClick;
        const useCoord = (explicitCoordOpt && isFinite(Number(explicitCoordOpt.lat)) && isFinite(Number(explicitCoordOpt.lon)))
            ? { lat: Number(explicitCoordOpt.lat), lon: Number(explicitCoordOpt.lon) }
            : ((lastClk && lastClk.fromId === fromPinId && lastClk.edgeIdx === edgeIdx && !isNaN(parseFloat(lastClk.lat)) && !isNaN(parseFloat(lastClk.lon)))
                ? { lat: parseFloat(lastClk.lat), lon: parseFloat(lastClk.lon) }
                : null);
        const renderedPath = renderedEdgePathsMap.get(`${fromPinId}__${edgeIdx}`);
        window.__scadaLastLineClick = null;
        currentlyOpenEdgePopup = null;
        leafletMap?.closePopup();
        resetMapFiltersForScadaAction();

        let cutInfo = null;
        const ok = await commitPinsUpdate(pins => {
            const res = cutEdgeWithDdeInPinsList(pins, fromPinId, edgeIdx, useCoord, renderedPath);
            if (!res.ok) return false;
            cutInfo = res;
            return true;
        }, '✂️ ตัดกลางสายไฟและปักหมุด ╣╠ DDE (ปลายสายชนกันไม่ต่อกัน) เรียบร้อยแล้ว');
        restoreMapFloatingUiIfNoPopup();
        if (ok && cutInfo && !cutDdeState.active) {
            setTimeout(() => {
                const mk = markerMapById[cutInfo.ddePinId];
                if (mk && leafletMap?.hasLayer(mk)) mk.openPopup?.();
            }, 140);
        }
        return ok ? cutInfo : null;
    }

    function quickDeleteTTapFromPopup(pinId) { leafletMap?.closePopup(); deleteSingleLabeledPin(pinId); }
    function mutateSingleEdge(fId, idx, fn, msg) {
        currentlyOpenEdgePopup = null; leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        return commitPinsUpdate(pins => { const p = pins.find(i => i?.id === fId); if (!p?.scadaLines?.[idx]) return false; fn(p.scadaLines[idx]); p.updatedAt = nextPinUpdatedIso(p, 50); return true; }, msg);
    }
    function toggleScadaEdgePower(fId, idx) { return simState.active ? simulateEdgePowerToggle(fId, idx) : mutateSingleEdge(fId, idx, e => { e.off = e.off ? 0 : 1; }); }
    function toggleScadaEdgeUgStyle(fId, idx) { return mutateSingleEdge(fId, idx, e => { e.st = e.st === 'ug' ? 'oh' : 'ug'; }); }
    function cycleScadaEdgeSide(fId, idx) { return mutateSingleEdge(fId, idx, e => { e.side = (e.side || 0) === 0 ? -1 : ((e.side || 0) === -1 ? 1 : 0); }); }
    function straightenScadaEdge(fId, idx) { return mutateSingleEdge(fId, idx, e => { delete e.w; }, '📐 ปรับเป็นเส้นตรงแล้ว'); }
    function cycleScadaEdgeJumpLayer(fId, idx) { return mutateSingleEdge(fId, idx, e => { e.jp = (e.jp || 0) === 0 ? 1 : ((e.jp || 0) === 1 ? -1 : 0); if (!e.jp) delete e.jp; }, '⌒ สลับชั้นการโค้งข้ามสายแล้ว'); }
    function flipScadaEdgeJumpDir(fId, idx) { return mutateSingleEdge(fId, idx, e => { if (e.jf) delete e.jf; else e.jf = 1; }, '🔄 กลับทิศทางโค้งสะพานแล้ว'); }
    async function setScadaEdgePhase(fId, idx, rawPhase) {
        if (!guardRealScadaEdit()) return false;
        const ph = normPhaseCodeScada(rawPhase);
        const meta = getScadaPhaseMeta(ph);
        const ok = await commitPinsUpdate(pins => {
            const targetId = pins.some(i => i?.id === fId) ? fId : sanitizeEquipPinId(fId);
            const p = pins.find(i => i?.id === targetId);
            const e = p?.scadaLines?.[idx];
            if (!p || !e) return false;
            if (ph === 'ABC') delete e.ph; else e.ph = ph;
            p.updatedAt = nextPinUpdatedIso(p, 50);
            const revPin = pins.find(i => i?.id === e.to);
            if (revPin && Array.isArray(revPin.scadaLines)) {
                let revTouched = false;
                revPin.scadaLines.forEach(rl => {
                    if (rl && rl.to === targetId && normFd(rl.fd) === normFd(e.fd)) {
                        if (ph === 'ABC') delete rl.ph; else rl.ph = ph;
                        revTouched = true;
                    }
                });
                if (revTouched) revPin.updatedAt = nextPinUpdatedIso(revPin, 50);
            }
            return true;
        }, `🌿 ตั้งค่าสายช่วงนี้เป็น ${meta.shortTh} แล้ว`);
        if (ok) window.onFaultConstraintChanged?.();
        return ok;
    }
    async function applyScadaLateralBranchPhase(fId, idx, rawPhase) {
        if (!guardRealScadaEdit()) return false;
        const ph = normPhaseCodeScada(rawPhase);
        const meta = getScadaPhaseMeta(ph);
        let updatedSpans = 0;
        currentlyOpenEdgePopup = null; leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        const ok = await commitPinsUpdate(pins => {
            const targetId = pins.some(i => i?.id === fId) ? fId : sanitizeEquipPinId(fId);
            const branchPins = pins.filter(canCurrentUserSeeEquipPin);
            const targets = window.PeaScadaPhase?.collectDownstreamLateralEdgeTargets
                ? window.PeaScadaPhase.collectDownstreamLateralEdgeTargets(branchPins, targetId, idx)
                : [{ fromId: targetId, edgeIdx: idx }];
            if (!targets.length) return false;
            const pinMap = new Map(pins.filter(Boolean).map(p => [p.id, p]));
            targets.forEach(({ fromId, edgeIdx }) => {
                const p = pinMap.get(fromId);
                const e = p?.scadaLines?.[edgeIdx];
                if (!p || !e) return;
                if (ph === 'ABC') delete e.ph; else e.ph = ph;
                p.updatedAt = nextPinUpdatedIso(p, 50);
                updatedSpans++;
                const revPin = pinMap.get(e.to);
                if (revPin && Array.isArray(revPin.scadaLines)) {
                    let revTouched = false;
                    revPin.scadaLines.forEach(rl => {
                        if (rl && rl.to === fromId && normFd(rl.fd) === normFd(e.fd)) {
                            if (ph === 'ABC') delete rl.ph; else rl.ph = ph;
                            revTouched = true;
                        }
                    });
                    if (revTouched) revPin.updatedAt = nextPinUpdatedIso(revPin, 50);
                }
            });
            return updatedSpans > 0;
        }, `🌿 ตั้งค่า "${meta.shortTh}" คลุมทั้งซอยกิ่งแยกแล้ว`);
        if (ok) window.onFaultConstraintChanged?.();
        return ok;
    }
    function isPureCableSpecLabelScada(lbStr) {
        const s = String(lbStr || '').trim();
        if (!s) return true;
        return /^(?:(?:35|50|95|120|185|240|380|400|477|795)\s*(?:SAC|AAC|AAAC|ACSR|MCM|UG|XLPE|ตร\.?\s*มม\.?)?(?:\s*\(115\s*KV\))?|(?:SAC|AAC|AAAC|ACSR|UG|XLPE)\s*(?:35|50|95|120|185|240|380|400)(?:\s*\(115\s*KV\))?)$/i.test(s);
    }
    async function setScadaEdgeCable(fId, idx, rawCableCode) {
        if (!guardRealScadaEdit()) return false;
        const cbCode = normConductorCodeScada(rawCableCode, false);
        if (!cbCode) return false;
        const specLbl = getConductorSpecLabelScada(cbCode);
        const isUgNext = isUgConductorScada(cbCode);
        const ok = await commitPinsUpdate(pins => {
            const targetId = pins.some(i => i?.id === fId) ? fId : sanitizeEquipPinId(fId);
            const p = pins.find(i => i?.id === targetId);
            const e = p?.scadaLines?.[idx];
            if (!p || !e) return false;
            e.cb = cbCode;
            if (specLbl && isPureCableSpecLabelScada(e.lb)) e.lb = specLbl;
            e.st = isUgNext ? 'ug' : 'oh';
            p.updatedAt = nextPinUpdatedIso(p, 50);
            const revPin = pins.find(i => i?.id === e.to);
            if (revPin && Array.isArray(revPin.scadaLines)) {
                let revTouched = false;
                revPin.scadaLines.forEach(rl => {
                    if (rl && rl.to === targetId && normFd(rl.fd) === normFd(e.fd) && (rl.side || 0) === (e.side || 0)) {
                        rl.cb = cbCode;
                        if (specLbl && isPureCableSpecLabelScada(rl.lb)) rl.lb = specLbl;
                        rl.st = isUgNext ? 'ug' : 'oh';
                        revTouched = true;
                    }
                });
                if (revTouched) revPin.updatedAt = nextPinUpdatedIso(revPin, 50);
            }
            return true;
        }, `📏 ตั้งขนาดสายช่วงนี้เป็น ${specLbl || cbCode} แล้ว`);
        if (ok) window.onFaultConstraintChanged?.();
        return ok;
    }
    async function applyScadaLateralBranchCable(fId, idx, rawCableCode) {
        if (!guardRealScadaEdit()) return false;
        const cbCode = normConductorCodeScada(rawCableCode, false);
        if (!cbCode) return false;
        const specLbl = getConductorSpecLabelScada(cbCode);
        const isUgNext = isUgConductorScada(cbCode);
        let updatedSpans = 0;
        currentlyOpenEdgePopup = null; leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        const ok = await commitPinsUpdate(pins => {
            const targetId = pins.some(i => i?.id === fId) ? fId : sanitizeEquipPinId(fId);
            const branchPins = pins.filter(canCurrentUserSeeEquipPin);
            const targets = window.PeaScadaPhase?.collectDownstreamLateralEdgeTargets
                ? window.PeaScadaPhase.collectDownstreamLateralEdgeTargets(branchPins, targetId, idx)
                : [{ fromId: targetId, edgeIdx: idx }];
            if (!targets.length) return false;
            const pinMap = new Map(pins.filter(Boolean).map(p => [p.id, p]));
            targets.forEach(({ fromId, edgeIdx }) => {
                const p = pinMap.get(fromId);
                const e = p?.scadaLines?.[edgeIdx];
                if (!p || !e) return;
                e.cb = cbCode;
                if (specLbl && isPureCableSpecLabelScada(e.lb)) e.lb = specLbl;
                e.st = isUgNext ? 'ug' : 'oh';
                p.updatedAt = nextPinUpdatedIso(p, 50);
                updatedSpans++;
                const revPin = pinMap.get(e.to);
                if (revPin && Array.isArray(revPin.scadaLines)) {
                    let revTouched = false;
                    revPin.scadaLines.forEach(rl => {
                        if (rl && rl.to === fromId && normFd(rl.fd) === normFd(e.fd) && (rl.side || 0) === (e.side || 0)) {
                            rl.cb = cbCode;
                            if (specLbl && isPureCableSpecLabelScada(rl.lb)) rl.lb = specLbl;
                            rl.st = isUgNext ? 'ug' : 'oh';
                            revTouched = true;
                        }
                    });
                    if (revTouched) revPin.updatedAt = nextPinUpdatedIso(revPin, 50);
                }
            });
            return updatedSpans > 0;
        }, `📏 ตั้งขนาดสาย "${specLbl || cbCode}" คลุมทั้งซอยกิ่งแยกแล้ว`);
        if (ok) window.onFaultConstraintChanged?.();
        return ok;
    }
    function deleteScadaEdge(fId, idx) {
        if (!guardRealScadaEdit()) return;
        showCustomConfirm('ต้องการลบเส้นวงจรจ่ายไฟช่วงนี้ใช่หรือไม่?', () => {
            currentlyOpenEdgePopup = null; moveState.selectedRef = null; leafletMap?.closePopup();
            commitPinsUpdate(pins => { const p = pins.find(i => i?.id === fId); if (!p?.scadaLines?.[idx]) return false; p.scadaLines.splice(idx, 1); p.updatedAt = nextPinUpdatedIso(p, 50); return true; }, '🗑️ ลบเส้นวงจรแล้ว');
            restoreMapFloatingUiIfNoPopup();
        }, '🗑️ ยืนยันลบเส้นวงจร');
    }

    const getClientXY = ev => { const t = ev.touches?.[0] || ev.changedTouches?.[0] || ev; return { x: t.clientX, y: t.clientY }; };
    const xyToLL = (x, y) => { const r = leafletMap.getContainer().getBoundingClientRect(); return leafletMap.containerPointToLatLng(L.point(x - r.left, y - r.top)); };

    function bindGripPointerSafe(layer, handlerFn, touchOnly = false) {
        const attach = () => {
            const domEl = layer?.getElement?.(); if (!domEl || domEl.__scadaGripBound) return;
            domEl.__scadaGripBound = true;
            if (!touchOnly) domEl.addEventListener('mousedown', handlerFn);
            domEl.addEventListener('touchstart', handlerFn, { passive: false });
        };
        layer.on('add', attach); attach();
    }

    async function commitWireWaypoints(fromId, edgeIdx, newW, recUndo = true, snap = null) {
        const ok = await commitPinsUpdate(pins => {
            const p = pins.find(x => x?.id === fromId), e = p?.scadaLines?.[edgeIdx]; if (!p || !e) return false;
            if (recUndo) {
                moveState.undoStack.push({
                    fromId, edgeIdx, toId: e.to, fd: normFd(e.fd),
                    w: snap ? snap.w : (e.w ? JSON.parse(JSON.stringify(e.w)) : null),
                    side: (snap && snap.side !== undefined) ? snap.side : (e.side || 0)
                });
                if (moveState.undoStack.length > 25) moveState.undoStack.shift();
            }
            const cl = (newW || []).slice(0, MAX_WIRE_WAYPOINTS).map(pt => [Number(Number(pt[0]).toFixed(6)), Number(Number(pt[1]).toFixed(6))]);
            if (cl.length) e.w = cl; else delete e.w;
            p.updatedAt = nextPinUpdatedIso(p, 50);
            return true;
        });
        updateMovePanelButtonsUI(); scheduleRebuildGrabHandles();
        return ok;
    }

    function beginWireDragGesture(ev, ref, action, tIdx) {
        if (!moveState.active || !guardRealScadaEdit() || !leafletMap || (ev.type === 'mousedown' && ev.button !== 0)) return;
        if (ev.touches && ev.touches.length > 1) return;
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation(); cancelActiveScadaDrag();

        const fP = cachedTopology?.pinMap.get(ref.fromId), e = fP?.scadaLines?.[ref.edgeIdx], tP = e ? cachedTopology.pinMap.get(e.to) : null;
        if (!fP || !e || !tP) return;
        const xy = getClientXY(ev), sLL = xyToLL(xy.x, xy.y);
        const p0 = [Number(fP.lat), Number(fP.lon)], pn = [Number(tP.lat), Number(tP.lon)];
        const origW = (e.w || []).map(c => [Number(c[0]), Number(c[1])]), full = [p0, ...origW, pn];

        if (moveState.subMode === 'delete_vertex' && action === 'vertex') return commitWireWaypoints(ref.fromId, ref.edgeIdx, origW.filter((_, i) => i !== tIdx), true, { w: origW, side: e.side || 0 });
        if (action === 'wire_body') {
            if (moveState.subMode === 'shift') action = 'shift_whole';
            else {
                const pC = leafletMap.latLngToLayerPoint(sLL);
                let vIdx = -1, bSeg = 0, bD = Infinity;
                for (let i = 1; i < full.length - 1; i++) if (pC.distanceTo(leafletMap.latLngToLayerPoint(full[i])) <= 14) { vIdx = i - 1; break; }
                for (let i = 0; i < full.length - 1; i++) {
                    const A = leafletMap.latLngToLayerPoint(full[i]), B = leafletMap.latLngToLayerPoint(full[i + 1]);
                    const dx = B.x - A.x, dy = B.y - A.y, lS = dx * dx + dy * dy, t = Math.max(0, Math.min(1, lS > 1e-4 ? ((pC.x - A.x) * dx + (pC.y - A.y) * dy) / lS : 0.5));
                    const d = Math.hypot(pC.x - (A.x + t * dx), pC.y - (A.y + t * dy));
                    if (d < bD) { bD = d; bSeg = i; }
                }
                if (moveState.subMode === 'delete_vertex') return vIdx !== -1 ? commitWireWaypoints(ref.fromId, ref.edgeIdx, origW.filter((_, i) => i !== vIdx), true, { w: origW, side: e.side || 0 }) : (moveState.selectedRef = { ...ref }, scheduleRebuildGrabHandles());
                action = vIdx !== -1 ? 'vertex' : 'insert_stretch'; tIdx = vIdx !== -1 ? vIdx : bSeg;
            }
        }
        if (action === 'insert_stretch' && origW.length >= MAX_WIRE_WAYPOINTS) { moveState.selectedRef = { ...ref }; scheduleRebuildGrabHandles(); return showToast(`⚠️ เส้นนี้ดัดมุมครบเพดานสูงสุด ${MAX_WIRE_WAYPOINTS} จุดแล้ว`); }

        leafletMap.dragging.disable();
        document.getElementById('labeledInteractiveMap')?.classList.add('scada-move-wire-dragging');
        const st = { ref: { ...ref }, action, idx: tIdx, startX: xy.x, startY: xy.y, sLL, p0, pn, origW, origSide: e.side || 0, workW: origW.map(c => [...c]), ins: false, moved: false, col: e.col || '#10b981' };

        const detach = () => {
            ['mousemove', 'touchmove'].forEach(k => window.removeEventListener(k, onMove));
            ['mouseup', 'touchend', 'touchcancel'].forEach(k => window.removeEventListener(k, onEnd));
            activeDragCleanupFn = null;
            document.getElementById('labeledInteractiveMap')?.classList.remove('scada-move-wire-dragging');
            leafletMap?.dragging?.enable(); liveDragLayer?.clearLayers();
        };
        const onMove = mEv => {
            if (mEv.touches && mEv.touches.length > 1) { detach(); scheduleRebuildGrabHandles(); flushPendingRefreshIfIdle(); return; }
            if (mEv.cancelable) mEv.preventDefault();
            const mXY = getClientXY(mEv);
            if (!st.moved && Math.hypot(mXY.x - st.startX, mXY.y - st.startY) < 4) return;
            st.moved = true;
            const cLL = xyToLL(mXY.x, mXY.y);
            if (st.action === 'shift_whole') {
                const dLa = cLL.lat - st.sLL.lat, dLo = cLL.lng - st.sLL.lng;
                st.workW = st.origW.length ? st.origW.map(p => [p[0] + dLa, p[1] + dLo]) : [[st.p0[0] + (st.pn[0] - st.p0[0]) * 0.2 + dLa, st.p0[1] + (st.pn[1] - st.p0[1]) * 0.2 + dLo], [st.p0[0] + (st.pn[0] - st.p0[0]) * 0.8 + dLa, st.p0[1] + (st.pn[1] - st.p0[1]) * 0.8 + dLo]];
            } else {
                if (st.action === 'insert_stretch' && !st.ins) { st.workW.splice(st.idx, 0, [cLL.lat, cLL.lng]); st.ins = true; }
                let fLL = [cLL.lat, cLL.lng];
                if (moveState.orthoSnap) {
                    const cP = leafletMap.latLngToLayerPoint(cLL); let sx = cP.x, sy = cP.y;
                    [st.idx === 0 ? st.p0 : st.workW[st.idx - 1], st.idx === st.workW.length - 1 ? st.pn : st.workW[st.idx + 1]].forEach(nb => {
                        const nP = leafletMap.latLngToLayerPoint(nb); if (Math.abs(cP.x - nP.x) <= 12) sx = nP.x; if (Math.abs(cP.y - nP.y) <= 12) sy = nP.y;
                    });
                    const oL = leafletMap.layerPointToLatLng(L.point(sx, sy)); fLL = [oL.lat, oL.lng];
                }
                st.workW[st.idx] = fLL;
            }
            liveDragLayer.clearLayers();
            L.polyline([st.p0, ...st.workW, st.pn], { pane: 'scadaWireMovePreviewPane', color: st.col, weight: 3.4 }).addTo(liveDragLayer);
        };
        const onEnd = async () => {
            detach(); moveState.selectedRef = { ...st.ref };
            if (st.moved) await commitWireWaypoints(st.ref.fromId, st.ref.edgeIdx, st.workW, true, { w: st.origW, side: st.origSide });
            else { updateMovePanelButtonsUI(); scheduleRebuildGrabHandles(); }
            flushPendingRefreshIfIdle();
        };
        activeDragCleanupFn = detach;
        ['mousemove', 'touchmove'].forEach(k => window.addEventListener(k, onMove, { passive: false }));
        ['mouseup', 'touchend', 'touchcancel'].forEach(k => window.addEventListener(k, onEnd, { passive: false }));
    }

    function rebuildGrabHandlesAndGrips() {
        grabLinesLayer?.clearLayers(); gripsLayer?.clearLayers();
        if (!leafletMap || !grabLinesLayer || !moveState.active || !canCurrentUserEditScada() || !scadaSettings.showLines) { updateMovePanelButtonsUI(); return; }
        if (moveState.selectedRef && !renderedEdgePathsMap.has(`${moveState.selectedRef.fromId}__${moveState.selectedRef.edgeIdx}`)) moveState.selectedRef = null;
        cachedTopology?.pinMap.forEach(fP => {
            (fP.scadaLines || []).forEach((e, eIdx) => {
                const ek = `${fP.id}__${eIdx}`, tP = cachedTopology.pinMap.get(e?.to);
                if (!renderedEdgePathsMap.has(ek) || !tP) return;
                const wPts = (e.w || []).map(c => [Number(c[0]), Number(c[1])]);
                const full = [[Number(fP.lat), Number(fP.lon)], ...wPts, [Number(tP.lat), Number(tP.lon)]];
                const vis = renderedEdgePathsMap.get(ek) || full;
                const isSel = moveState.selectedRef?.fromId === fP.id && moveState.selectedRef?.edgeIdx === eIdx, ref = { fromId: fP.id, edgeIdx: eIdx };

                if (isSel) L.polyline(vis, { pane: 'scadaWireMovePreviewPane', color: '#38bdf8', weight: 5.5, opacity: 0.55, dashArray: '6, 5', interactive: false }).addTo(grabLinesLayer);
                const gp = L.polyline(vis, { pane: 'scadaWireGrabPane', color: '#000', weight: 22, opacity: 0.002, className: 'scada-wire-grab-handle' }).addTo(grabLinesLayer);
                gp.on('mousedown', ev => ev.originalEvent && beginWireDragGesture(ev.originalEvent, ref, 'wire_body', -1));
                bindGripPointerSafe(gp, tev => beginWireDragGesture(tev, ref, 'wire_body', -1), true);

                if (isSel) {
                    const isDel = moveState.subMode === 'delete_vertex';
                    wPts.forEach((wp, wI) => {
                        const vm = L.marker(wp, { icon: L.divIcon({ className: '', html: `<div class="scada-cad-grip-vertex ${isDel ? 'delete-mode' : ''}"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] }), pane: 'scadaWireGripsPane' }).addTo(gripsLayer);
                        bindGripPointerSafe(vm, ev => beginWireDragGesture(ev, ref, 'vertex', wI), false);
                    });
                    if (moveState.subMode === 'grip' && wPts.length < MAX_WIRE_WAYPOINTS) {
                        for (let sI = 0; sI < full.length - 1; sI++) {
                            if (leafletMap.latLngToLayerPoint(full[sI]).distanceTo(leafletMap.latLngToLayerPoint(full[sI + 1])) < 32) continue;
                            const midPt = [(full[sI][0] + full[sI + 1][0]) * 0.5, (full[sI][1] + full[sI + 1][1]) * 0.5];
                            const mm = L.marker(midPt, { icon: L.divIcon({ className: '', html: '<div class="scada-cad-grip-mid">+</div>', iconSize: [15, 15], iconAnchor: [7.5, 7.5] }), pane: 'scadaWireGripsPane' }).addTo(gripsLayer);
                            bindGripPointerSafe(mm, ev => beginWireDragGesture(ev, ref, 'insert_stretch', sI), false);
                        }
                    }
                }
            });
        });
        updateMovePanelButtonsUI();
    }
    function scheduleRebuildGrabHandles() { clearTimeout(grabRebuildTimer); grabRebuildTimer = setTimeout(rebuildGrabHandlesAndGrips, 25); }

    function updateMovePanelButtonsUI() {
        ['grip', 'shift', 'delete_vertex'].forEach(m => {
            const b = document.getElementById('btnWireSubMode-' + m);
            if (b) b.className = moveState.subMode === m ? `px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${m === 'delete_vertex' ? 'bg-rose-600 text-white border-rose-400' : 'bg-cyan-500 text-slate-950 border-white'}` : 'px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-600 bg-slate-800 text-slate-300';
        });
        const oB = document.getElementById('btnWireOrthoToggle');
        if (oB) {
            oB.textContent = moveState.orthoSnap ? '📐 มุมฉาก: เปิด' : '📐 มุมฉาก: ปิด';
            oB.className = moveState.orthoSnap ? 'px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-indigo-500 text-white border border-indigo-300' : 'px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-600';
        }
        const uB = document.getElementById('btnWireUndoMove');
        if (uB) { uB.textContent = `↩️ ย้อนกลับ (${moveState.undoStack.length})`; uB.disabled = !moveState.undoStack.length; }
        const h = document.getElementById('scadaMoveWireHintText');
        if (h) h.textContent = moveState.subMode === 'shift' ? '↔️ แตะค้างที่ตัวเส้นสายไฟแล้วลากเพื่อเลื่อนทั้งเส้น' : (moveState.subMode === 'delete_vertex' ? '🗑️ แตะที่จุดมุมสีแดง (■) เพื่อลบมุมหักออก' : '👆 ดึงเส้นหรือจุด + สีฟ้าเพื่อเพิ่มมุม • ลาก ■ สีเหลืองย้ายมุม');
    }

    function toggleScadaWireMoveMode(forceState, preRef = null) {
        const next = typeof forceState === 'boolean' ? forceState : !moveState.active;
        if (next && !guardRealScadaEdit()) return false;
        const anchorPinId = preRef?.fromId || currentlyOpenPopupPinId || scadaSettings.fromPinId || null;
        cancelActiveScadaDrag(); currentlyOpenEdgePopup = null; currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        preserveMapScreenAnchorAcrossLayout(anchorPinId, () => {
            if (next) { if (scadaSettings.drawActive) toggleScadaDrawMode(false); if (cutDdeState.active) toggleScadaCutDdeMode(false); if (pinMoveState.active) toggleScadaPinMoveMode(false); resetMapFiltersForScadaAction(); }
            moveState.active = next; moveState.selectedRef = preRef || (next ? moveState.selectedRef : null);
            syncScadaToolbarCompactForEditMode(next);
            document.getElementById('labeledInteractiveMap')?.classList.toggle('scada-move-wire-active', next);
            document.getElementById('scadaMoveWirePanel')?.classList.toggle('hidden', !next);
            const btn = document.getElementById('btnToggleWireMoveMode');
            if (btn) { btn.innerHTML = next ? '✅ เสร็จสิ้นขยับสาย' : '✋ ขยับสาย'; btn.className = `scada-edit-only ${next ? 'bg-cyan-400 text-slate-950' : 'bg-sky-600 text-white'} px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition`; }
            restoreMapFloatingUiIfNoPopup();
            updateDrawUndoButtonsUI(); updateMovePanelButtonsUI(); scheduleRebuildGrabHandles(); syncLodAndViewportMarkersNow();
        });
    }
    function setScadaWireMoveSubMode(m) { moveState.subMode = m || 'grip'; updateMovePanelButtonsUI(); scheduleRebuildGrabHandles(); }
    function toggleScadaWireOrthoSnap() { moveState.orthoSnap = !moveState.orthoSnap; updateMovePanelButtonsUI(); }
    function startInteractiveWireMove(fId, idx) { toggleScadaWireMoveMode(true, { fromId: fId, edgeIdx: Number(idx) }); }
    async function undoScadaWireMove() {
        if (!moveState.undoStack.length || !guardRealScadaEdit()) return;
        const l = moveState.undoStack.pop(); let resolvedIdx = l.edgeIdx;
        await commitPinsUpdate(pins => {
            const p = pins.find(x => x?.id === l.fromId); if (!p || !Array.isArray(p.scadaLines)) return false;
            const curAtIdx = p.scadaLines[resolvedIdx];
            if (l.toId && (!curAtIdx || curAtIdx.to !== l.toId || (l.fd && normFd(curAtIdx.fd) !== l.fd))) {
                let foundIdx = p.scadaLines.findIndex(x => x?.to === l.toId && (!l.fd || normFd(x.fd) === l.fd));
                if (foundIdx < 0) foundIdx = p.scadaLines.findIndex(x => x?.to === l.toId);
                resolvedIdx = foundIdx;
            }
            const e = p.scadaLines[resolvedIdx]; if (!e) return false;
            if (l.w?.length) e.w = l.w; else delete e.w;
            if (l.side) e.side = l.side; else delete e.side;
            p.updatedAt = nextPinUpdatedIso(p, 50); return true;
        }, '↩️ ย้อนแนวสายไฟแล้ว');
        if (resolvedIdx >= 0) moveState.selectedRef = { fromId: l.fromId, edgeIdx: resolvedIdx };
        updateMovePanelButtonsUI(); scheduleRebuildGrabHandles();
    }
    function straightenSelectedWire() { if (moveState.selectedRef) commitWireWaypoints(moveState.selectedRef.fromId, moveState.selectedRef.edgeIdx, [], true); }

    function snapLLToWire(rawLL, movId) {
        if (!pinMoveState.snapToWire || !scadaSettings.showLines || !leafletMap) return { lat: rawLL.lat, lon: rawLL.lng, snapped: false };
        const movPin = movId ? labeledPlaces.find(p => p?.id === movId) : null;
        const movGrp = movPin ? getPinOwnerGroup(movPin) : null;
        const pCur = leafletMap.latLngToLayerPoint(rawLL); let bD = 14, bPt = null;
        cachedTopology?.pinMap.forEach(fP => {
            if (fP.id === movId) return;
            if (movGrp && getPinOwnerGroup(fP) !== movGrp) return;
            (fP.scadaLines || []).forEach((e, eIdx) => {
                const ek = `${fP.id}__${eIdx}`, tP = cachedTopology.pinMap.get(e?.to);
                if (!e || e.to === movId || !renderedEdgePathsMap.has(ek) || !tP) return;
                const pts = renderedEdgePathsMap.get(ek) || [[Number(fP.lat), Number(fP.lon)], ...(e.w || []), [Number(tP.lat), Number(tP.lon)]];
                for (let i = 0; i < pts.length - 1; i++) {
                    const A = leafletMap.latLngToLayerPoint(pts[i]), B = leafletMap.latLngToLayerPoint(pts[i + 1]);
                    const dx = B.x - A.x, dy = B.y - A.y, lS = dx * dx + dy * dy; if (lS < 4) continue;
                    const t = Math.max(0.03, Math.min(0.97, ((pCur.x - A.x) * dx + (pCur.y - A.y) * dy) / lS));
                    const d = Math.hypot(pCur.x - (A.x + t * dx), pCur.y - (A.y + t * dy));
                    if (d < bD) { bD = d; bPt = L.point(A.x + t * dx, A.y + t * dy); }
                }
            });
        });
        if (!bPt) return { lat: rawLL.lat, lon: rawLL.lng, snapped: false };
        const ll = leafletMap.layerPointToLatLng(bPt); return { lat: ll.lat, lon: ll.lng, snapped: true };
    }

    async function commitPinNewLocation(pinId, newLat, newLon, recUndo = true) {
        return commitPinsUpdate(pins => {
            const t = pins.find(p => p?.id === pinId); if (!t) return false;
            if (recUndo) { pinMoveState.undoStack.push({ pinId, name: t.name, lat: Number(t.lat), lon: Number(t.lon) }); if (pinMoveState.undoStack.length > 25) pinMoveState.undoStack.shift(); }
            t.lat = Number(Number(newLat).toFixed(6)); t.lon = Number(Number(newLon).toFixed(6)); t.updatedAt = nextPinUpdatedIso(t, 50);
            return true;
        });
    }

    function renderSelectedPinRing() {
        pinSelectionLayer?.clearLayers();
        if (!pinMoveState.active || !pinMoveState.selectedPinId || !pinSelectionLayer) return;
        const t = labeledPlaces.find(p => p?.id === pinMoveState.selectedPinId);
        if (t) L.marker([Number(t.lat), Number(t.lon)], { icon: L.divIcon({ className: '', html: '<div class="scada-pin-selected-ring"></div>', iconSize: [38, 38], iconAnchor: [19, 19] }), pane: 'scadaPinMovePreviewPane', interactive: false }).addTo(pinSelectionLayer);
    }

    function bindPinDragEventsOnMarker(pinId, mk) {
        const el = mk?.getElement?.(); if (!el || el.__dragId === pinId) return;
        el.__dragId = pinId;
        const startDrag = ev => {
            if (!pinMoveState.active || !guardRealScadaEdit() || (ev.type === 'mousedown' && ev.button !== 0) || (ev.touches && ev.touches.length > 1)) return;
            if (ev.cancelable) ev.preventDefault();
            ev.stopPropagation(); cancelActiveScadaDrag();
            const pin = labeledPlaces.find(p => p?.id === pinId); if (!pin) return;
            const origLat = Number(pin.lat), origLon = Number(pin.lon), xy = getClientXY(ev);
            leafletMap.closePopup(); leafletMap.dragging.disable();
            document.getElementById('labeledInteractiveMap')?.classList.add('scada-move-pin-dragging');
            let curLa = origLat, curLo = origLon, moved = false;
            const detach = () => {
                ['mousemove', 'touchmove'].forEach(k => window.removeEventListener(k, onMv));
                ['mouseup', 'touchend', 'touchcancel'].forEach(k => window.removeEventListener(k, onUp));
                activeDragCleanupFn = null;
                document.getElementById('labeledInteractiveMap')?.classList.remove('scada-move-pin-dragging');
                leafletMap?.dragging?.enable(); pinMovePreviewLayer?.clearLayers();
            };
            const onMv = mEv => {
                if (mEv.touches && mEv.touches.length > 1) { mk.setLatLng([origLat, origLon]); detach(); renderSelectedPinRing(); updatePinMoveToolbarUI(); flushPendingRefreshIfIdle(); return; }
                if (mEv.cancelable) mEv.preventDefault();
                const mXY = getClientXY(mEv); if (!moved && Math.hypot(mXY.x - xy.x, mXY.y - xy.y) < 4) return;
                moved = true;
                const sn = snapLLToWire(xyToLL(mXY.x, mXY.y), pinId);
                curLa = sn.lat; curLo = sn.lon; mk.setLatLng([curLa, curLo]);
                pinMovePreviewLayer.clearLayers();
                L.circleMarker([curLa, curLo], { pane: 'scadaPinMovePreviewPane', radius: 16, color: sn.snapped ? '#10b981' : '#22d3ee', weight: 2.5, interactive: false }).addTo(pinMovePreviewLayer);
            };
            const onUp = async () => {
                detach(); lastPinDragEndMs = Date.now(); pinMoveState.selectedPinId = pinId;
                if (moved) { await commitPinNewLocation(pinId, curLa, curLo, true); showToast(`📍 ย้ายตำแหน่ง "${pin.name}" แล้ว`); }
                renderSelectedPinRing(); updatePinMoveToolbarUI(); flushPendingRefreshIfIdle();
            };
            activeDragCleanupFn = detach;
            ['mousemove', 'touchmove'].forEach(k => window.addEventListener(k, onMv, { passive: false }));
            ['mouseup', 'touchend', 'touchcancel'].forEach(k => window.addEventListener(k, onUp, { passive: false }));
        };
        el.addEventListener('mousedown', startDrag);
        el.addEventListener('touchstart', startDrag, { passive: false });
        el.addEventListener('click', ev => { if (pinMoveState.active || Date.now() - lastPinDragEndMs < 350) { ev.stopImmediatePropagation(); ev.stopPropagation(); ev.preventDefault(); } }, true);
    }

    function updatePinMoveToolbarUI() {
        const sB = document.getElementById('btnPinMoveSnapToggle');
        if (sB) { sB.textContent = pinMoveState.snapToWire ? '🧲 ดูดเข้าสายไฟ: เปิด' : '🧲 ดูดเข้าสายไฟ: ปิด'; sB.className = `px-2.5 py-1 rounded-lg text-[10px] font-bold border ${pinMoveState.snapToWire ? 'bg-emerald-600 text-white border-emerald-300' : 'bg-slate-800 text-slate-300 border-slate-600'}`; }
        const tB = document.getElementById('btnPinMoveTapPlaceToggle');
        if (tB) { tB.textContent = pinMoveState.tapToPlace ? '🎯 แตะแมพเพื่อวาง: เปิด' : '🎯 แตะแมพเพื่อวาง: ปิด'; tB.className = `px-2.5 py-1 rounded-lg text-[10px] font-bold border ${pinMoveState.tapToPlace ? 'bg-cyan-600 text-white border-cyan-300' : 'bg-slate-800 text-slate-300 border-slate-600'}`; }
        const uB = document.getElementById('btnPinMoveUndo');
        if (uB) { uB.textContent = `↩️ ย้อนกลับ (${pinMoveState.undoStack.length})`; uB.disabled = !pinMoveState.undoStack.length; }
        document.getElementById('labeledInteractiveMap')?.classList.toggle('scada-move-pin-selected', Boolean(pinMoveState.active && pinMoveState.tapToPlace && pinMoveState.selectedPinId));
        const h = document.getElementById('scadaMovePinHintText'), sel = pinMoveState.selectedPinId ? labeledPlaces.find(p => p?.id === pinMoveState.selectedPinId) : null;
        if (h) h.textContent = sel ? `🎯 เลือก "${sel.name}" • ลากหมุดนี้ได้เลย${pinMoveState.tapToPlace ? ' หรือจิ้มจุดใหม่บนแผนที่เพื่อวาง' : ''}` : '👆 แตะค้างที่หมุดแล้วลากย้ายได้ทันที (สายไฟจะดึงตามอัตโนมัติ)';
    }

    function toggleScadaPinMoveMode(forceState, prePinId = null) {
        const next = typeof forceState === 'boolean' ? forceState : !pinMoveState.active;
        if (next && !guardRealScadaEdit()) return false;
        const anchorPinId = prePinId || pinMoveState.selectedPinId || currentlyOpenPopupPinId || null;
        cancelActiveScadaDrag(); currentlyOpenEdgePopup = null; currentlyOpenPopupPinId = null;
        leafletMap?.closePopup();
        preserveMapScreenAnchorAcrossLayout(anchorPinId, () => {
            if (next) { if (scadaSettings.drawActive) toggleScadaDrawMode(false); if (cutDdeState.active) toggleScadaCutDdeMode(false); if (moveState.active) toggleScadaWireMoveMode(false); resetMapFiltersForScadaAction(); }
            pinMoveState.active = next; pinMoveState.selectedPinId = next ? (prePinId || pinMoveState.selectedPinId) : null;
            if (!next) pinMoveState.tapToPlace = false;
            syncScadaToolbarCompactForEditMode(next);
            document.getElementById('labeledInteractiveMap')?.classList.toggle('scada-move-pin-active', next);
            document.getElementById('scadaMovePinPanel')?.classList.toggle('hidden', !next);
            const btn = document.getElementById('btnTogglePinMoveMode');
            if (btn) { btn.innerHTML = next ? '✅ เสร็จสิ้นย้ายหมุด' : '📍 ขยับหมุด'; btn.className = `scada-edit-only ${next ? 'bg-teal-400 text-slate-950' : 'bg-teal-700 text-white border border-teal-400/50'} px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition`; }
            restoreMapFloatingUiIfNoPopup();
            updateDrawUndoButtonsUI(); renderSelectedPinRing(); updatePinMoveToolbarUI(); syncLodAndViewportMarkersNow();
        });
    }
    function startSinglePinMoveFromPopup(id) { toggleScadaPinMoveMode(true, id); }
    function togglePinMoveWireSnap() { pinMoveState.snapToWire = !pinMoveState.snapToWire; updatePinMoveToolbarUI(); }
    function togglePinMoveTapToPlace() { pinMoveState.tapToPlace = !pinMoveState.tapToPlace; updatePinMoveToolbarUI(); }
    function openSelectedPinModalFromMoveBar() { if (!pinMoveState.selectedPinId) return showToast('👆 กรุณาแตะเลือกหมุดก่อนครับ'); const id = pinMoveState.selectedPinId; toggleScadaPinMoveMode(false); openEquipPinModal(id); }
    async function undoScadaPinMove() {
        if (!pinMoveState.undoStack.length || !guardRealScadaEdit()) return;
        const l = pinMoveState.undoStack.pop(); pinMoveState.selectedPinId = l.pinId;
        await commitPinNewLocation(l.pinId, l.lat, l.lon, false);
        renderSelectedPinRing(); updatePinMoveToolbarUI(); showToast(`↩️ ย้อนหมุด "${l.name}" กลับที่เดิมแล้ว`);
    }

    async function handleMapClickForScada(e) {
        if (scadaSettings.drawActive && scadaSettings.fromPinId && scadaSettings.routeMode === 'cad' && Date.now() - lastMarkerClickTs >= 250 && e.latlng) {
            if (scadaSettings.tempWaypoints.length >= MAX_WIRE_WAYPOINTS) return showToast(`⚠️ ดัดมุมครบสูงสุด ${MAX_WIRE_WAYPOINTS} จุดแล้ว กรุณาจิ้มหมุดปลายทาง`);
            const wp = [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))];
            scadaSettings.tempWaypoints.push(wp); drawTracker.undoStack.push({ type: 'add_waypoint', pinId: scadaSettings.fromPinId, wp: [...wp] }); drawTracker.redoStack = [];
            updateDrawHintText(); updateDrawUndoButtonsUI(); renderScadaDrawPreview(); return;
        }
        if (pinMoveState.active && pinMoveState.tapToPlace && pinMoveState.selectedPinId && Date.now() - lastPinDragEndMs >= 280 && e.latlng) {
            const targetId = pinMoveState.selectedPinId, pinName = labeledPlaces.find(p => p?.id === targetId)?.name || 'หมุด';
            const sn = snapLLToWire(e.latlng, targetId);
            await commitPinNewLocation(targetId, sn.lat, sn.lon, true);
            pinMoveState.tapToPlace = false; pinMoveState.selectedPinId = null;
            renderSelectedPinRing(); updatePinMoveToolbarUI(); showToast(`📍 วาง "${pinName}" เรียบร้อยแล้ว`);
        }
    }

    // ========================================================================
    // 12. บอลลูน SCADA, ป้ายล็อก LOTO, กันนิ้วลั่น, จานสีแยกหมุด/สายไฟ & โหมดซ้อม
    // ========================================================================
    function buildNodeRelayDistanceHtml(nState) {
        if (!nState || nState.isStandalonePin) return '';
        if (isBreakerType(nState.eqType)) {
            const revTerm = (!nState.energized && nState.terminalSources?.[0]?.km != null)
                ? `<div class="text-[9.5px] text-rose-700 font-bold">⚡ ไฟย้อนรอขั้วจาก ${escapeHtmlStr(nState.terminalSources[0].name)}: ${escapeHtmlStr(formatRelayKmSingle(nState.terminalSources[0].km))}</div>`
                : '';
            return `<div class="p-1.5 rounded-lg bg-amber-50/90 border border-amber-300 text-amber-950 text-[10px] space-y-0.5"><div class="flex items-center justify-between gap-1"><span class="font-bold">🎯 ต้นทางวัดระยะรีเลย์:</span><span class="font-extrabold">0.00 กม. (0 ม.)</span></div>${revTerm}</div>`;
        }
        if (nState.energized && nState.primarySource?.km != null) {
            const prim = nState.primarySource;
            let subHtml = '';
            if (nState.isParallel && Array.isArray(nState.conductingSources) && nState.conductingSources.length > 1) {
                const others = nState.conductingSources.slice(1).map(s => `${escapeHtmlStr(s.name)}: <b>${escapeHtmlStr(formatRelayKmSingle(s.km))}</b>`).join(' • ');
                if (others) subHtml += `<div class="text-[9.5px] text-amber-800">⚡ ขนานอีกด้าน (${others})</div>`;
            } else if (nState.isBackfeed && nState.physSource && nState.physSource.breakerId !== prim.breakerId && nState.physSource.km != null) {
                subHtml += `<div class="text-[9.5px] text-slate-600">📏 ผังปกติจาก ${escapeHtmlStr(nState.physSource.name)}: <b>${escapeHtmlStr(formatRelayKmSingle(nState.physSource.km))}</b></div>`;
            }
            return `<div class="p-1.5 rounded-lg bg-amber-50/90 border border-amber-300 text-amber-950 text-[10px] space-y-0.5"><div class="flex items-center justify-between gap-1"><span class="font-bold">🎯 สะสมจาก ${escapeHtmlStr(prim.name)}:</span><span class="font-extrabold text-amber-900">${escapeHtmlStr(formatRelayKmSingle(prim.km))}</span></div>${subHtml}</div>`;
        }
        if (nState.hasStandbyPower && Array.isArray(nState.terminalSources) && nState.terminalSources.length > 0 && nState.terminalSources[0].km != null) {
            const rows = nState.terminalSources.map(s => `<div class="flex items-center justify-between gap-1"><span>• จาก ${escapeHtmlStr(s.name)}:</span><span class="font-extrabold">${escapeHtmlStr(formatRelayKmSingle(s.km))}</span></div>`).join('');
            return `<div class="p-1.5 rounded-lg bg-amber-50/90 border border-amber-300 text-amber-950 text-[10px] space-y-0.5"><div class="font-bold text-amber-900">🎯 ระยะสายสะสมมาถึงหัวสวิตช์:</div>${rows}</div>`;
        }
        if (nState.physSource?.km != null) {
            return `<div class="p-1.5 rounded-lg bg-sky-50 border border-sky-300 text-sky-950 text-[10px] flex items-center justify-between gap-1"><span class="font-bold">🎯 ระยะสายจาก ${escapeHtmlStr(nState.physSource.name)} (เทียบรีเลย์):</span><span class="font-extrabold text-sky-900">${escapeHtmlStr(formatRelayKmSingle(nState.physSource.km))}</span></div>`;
        }
        return '';
    }

    function parseScadaTxDateMs(rawVal) {
        if (!rawVal) return 0;
        if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : 0;
        const s = String(rawVal).trim();
        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
        if (th) {
            let yr = parseInt(th[3], 10) || 2569;
            if (yr > 2400) yr -= 543;
            const ms = Date.UTC(yr, (parseInt(th[2], 10) || 1) - 1, parseInt(th[1], 10) || 1) - 7 * 3600 * 1000;
            return Number.isFinite(ms) ? ms : 0;
        }
        const t = new Date(s).getTime();
        return Number.isFinite(t) ? t : 0;
    }

    function buildScadaTransformerLoadPopupHtml(pin, eqT) {
        const ins = getScadaPinTxLoadInsight(pin, eqT);
        if (!ins || !ins.isTxPin) return '';

        const { peaCode, kvaVal, pinGrp, matchedRec, maxPct, maxPctDisp, deltaPct, isOverdue1Yr, daysSinceMeasure } = ins;
        const params = new URLSearchParams();
        if (peaCode) params.set('pea', peaCode);
        if (kvaVal) params.set('kva', kvaVal);
        if (Number.isFinite(Number(pin.lat)) && Number.isFinite(Number(pin.lon))) {
            params.set('lat', String(pin.lat));
            params.set('lon', String(pin.lon));
        }
        if (pin.name) params.set('note', String(pin.name).slice(0, 80));
        if (pinGrp) params.set('group', pinGrp);
        const formHref = `./tx-load-form.html?${params.toString()}`;

        if (!matchedRec) {
            return `<div class="p-2 rounded-lg border border-indigo-200 bg-indigo-50/70 text-[10px] space-y-1.5">
                <div class="flex items-center justify-between gap-1 text-indigo-950 font-bold">
                    <span>📊 โหลดหม้อแปลง${peaCode ? ` (${escapeHtmlStr(peaCode)})` : ''}</span>
                    <span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9.5px] font-bold">ยังไม่เคยวัดโหลด</span>
                </div>
                <a href="${escapeHtmlStr(formHref)}" class="block w-full text-center bg-indigo-600 hover:bg-indigo-700 text-white py-1.5 px-2 rounded-lg font-extrabold text-[10px] shadow-sm transition">📊 เปิดฟอร์มบันทึกวัดโหลดหม้อแปลง</a>
            </div>`;
        }

        const tot = matchedRec.totals || {};
        const pctA = Number(tot.pctA || 0), pctB = Number(tot.pctB || 0), pctC = Number(tot.pctC || 0);

        let boxCls = 'bg-emerald-50 border-emerald-300 text-emerald-950';
        let pillCls = 'bg-emerald-600 text-white';
        let statusLabel = `🟢 ปกติ ${maxPctDisp}%`;
        if (maxPct >= 100) {
            boxCls = 'bg-rose-50 border-rose-300 text-rose-950';
            pillCls = 'bg-rose-600 text-white';
            statusLabel = `🔴 เกินพิกัด ${maxPctDisp}%`;
        } else if (maxPct > 80) {
            boxCls = 'bg-amber-50 border-amber-300 text-amber-950';
            pillCls = 'bg-amber-500 text-slate-950';
            statusLabel = `🟠 เฝ้าระวัง ${maxPctDisp}%`;
        }

        let trendBadgeHtml = '';
        if (deltaPct !== null && Number.isFinite(deltaPct)) {
            if (deltaPct > 0.2) {
                trendBadgeHtml = `<span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[9px] font-extrabold">▲ +${deltaPct}% จากครั้งก่อน</span>`;
            } else if (deltaPct < -0.2) {
                trendBadgeHtml = `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 text-[9px] font-extrabold">▼ ${deltaPct}% จากครั้งก่อน</span>`;
            } else {
                trendBadgeHtml = `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 text-[9px] font-bold">▬ โหลดคงที่</span>`;
            }
        }
        const overdueBadgeHtml = isOverdue1Yr
            ? `<span class="px-1.5 py-0.5 rounded bg-purple-700 text-white text-[9px] font-extrabold">⏳ เกินรอบวัดโหลด 1 ปี (${daysSinceMeasure} วัน)</span>`
            : '';

        const sysType = String(matchedRec.sysType || '3P');
        const phaseParts = [`A:${Number(pctA.toFixed(0))}%`];
        if (sysType !== '1P2W') phaseParts.push(`B:${Number(pctB.toFixed(0))}%`);
        if (sysType === '3P') phaseParts.push(`C:${Number(pctC.toFixed(0))}%`);
        const metaLine = [
            matchedRec.kva ? `${matchedRec.kva} kVA` : '',
            phaseParts.join(' • '),
            matchedRec.measureDate ? `วัด ${matchedRec.measureDate}` : ''
        ].filter(Boolean).join(' | ');

        return `<div class="p-2 rounded-lg border ${boxCls} text-[10px] space-y-1.5">
            <div class="flex items-center justify-between gap-1 font-extrabold">
                <span>📊 โหลดล่าสุด${peaCode ? ` (${escapeHtmlStr(peaCode)})` : ''}</span>
                <span class="px-1.5 py-0.5 rounded ${pillCls} text-[9.5px] font-extrabold whitespace-nowrap">${escapeHtmlStr(statusLabel)}</span>
            </div>
            ${(trendBadgeHtml || overdueBadgeHtml) ? `<div class="flex flex-wrap items-center gap-1">${trendBadgeHtml}${overdueBadgeHtml}</div>` : ''}
            <div class="text-[9.5px] font-semibold opacity-90">${escapeHtmlStr(metaLine)}</div>
            <a href="${escapeHtmlStr(formHref)}" class="block w-full text-center bg-indigo-600 hover:bg-indigo-700 text-white py-1 px-2 rounded-lg font-extrabold text-[10px] shadow-sm transition">📊 วัดโหลดใหม่ / ดูใบรายงาน</a>
        </div>`;
    }
    window.__peaScadaBuildTxLoadPopupHtml = buildScadaTransformerLoadPopupHtml;

    function enhanceOpenedPopup(popup) {
        const el = popup?.getElement?.(), html = popup?.getContent?.();
        if (!el || typeof html !== 'string') return;
        const pinM = html.match(/openEquipPinModal\('([^']+)'\)/);
        if (pinM && !el.querySelector('.scada-popup-panel')) {
            const pinId = pinM[1].replace(/\\'/g, "'"), sPinId = escScadaJsAttr(pinId), pin = labeledPlaces.find(p => p?.id === pinId);
            if (!pin) return;
            const nd = pin.scadaNode || {};
            const nState = cachedTopology?.nodeStates?.get(pinId) || { eqType: nd.t || 'PIN', st: resolveScadaNodeConductingState(nd.t || 'PIN', nd.st), energized: false, isStandalonePin: !nd.t, isUnmonitored: true, conductingSources: [], terminalSources: [], genSources: [] };
            const eqT = nState.eqType, st = nState.st, isBrk = isBreakerType(eqT), isDf = eqT === 'DF', isDde = eqT === 'DDE', isSw = isSwitchableScadaType(eqT);
            const lotoOn = isPinLotoLocked(pin);
            const branchBrkCnt = cachedTopology?.breakersCountByBranch ? (cachedTopology.breakersCountByBranch.get(getPinOwnerGroup(pin)) || 0) : (cachedTopology?.stats?.totalBreakers || 0);
            const stBdg = isDde
                ? '<span class="bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded font-extrabold text-[10px]">╣╠ ปลายสายชนกัน (ไม่ต่อกัน)</span>'
                : (!isSw ? `<span class="bg-slate-200 text-slate-800 px-1.5 py-0.5 rounded font-bold text-[10px]">${eqT === 'TR' ? '☋ หม้อแปลง' : '📍 จุดต่อ/หมุด'}</span>` : (st === 'C' ? `<span class="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold text-[10px]">🟢 ${isDf ? 'สับฟิวส์' : 'สับ (NC)'}</span>` : (st === 'O' ? `<span class="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold text-[10px]">⚪ ${isDf ? 'ปลดดร็อป' : 'ปลด (N.O.)'}</span>` : `<span class="bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded font-bold text-[10px]">🔴 ${isDf ? 'ฟิวส์ขาด' : 'ทริป/ชำรุด'}</span>`)));
            const flowTxt = isDde
                ? (nState.isTieTwoSources
                    ? `╣╠ <b class="text-rose-700">จุดปลายสายชนกัน (DDE • ไม่ต่อถึงกัน):</b> ไฟทั้ง 2 ฝั่งหยุดที่ลูกถ้วย DDE (${escapeHtmlStr(nState.terminalSources.map(s => s.fullTitle).join(' ╣╠ '))})`
                    : (nState.hasStandbyPower
                        ? `╣╠ <b class="text-rose-700">จุดปลายสายชนกัน (DDE • ไม่ต่อถึงกัน):</b> ไฟจาก <b>${escapeHtmlStr(nState.terminalSources.map(s => s.fullTitle).join(', '))}</b> หยุดที่ปลายสายฝั่งนี้ (ไม่จ่ายข้ามไปอีกฝั่ง)`
                        : '╣╠ <b>จุดปลายสายชนกัน (DDE • ไม่ต่อถึงกัน):</b> สายสองฝั่งแยกขาดจากกันถาวร (ขณะนี้ไม่มีไฟมารอทั้งสองฝั่ง)'))
                : (nState.isStandalonePin ? '📍 <b>หมุดอุปกรณ์ทั่วไป</b> (ยังไม่ได้เชื่อมเส้นสายไฟ SCADA)'
                : (nState.isUnmonitored ? (branchBrkCnt === 0 ? '⚡ <b>อุปกรณ์ในผัง</b> (สาขานี้ยังไม่ได้ตั้งหมุด ■ CB ต้นทาง)' : '📍 <b>อุปกรณ์เดี่ยว</b> (ยังไม่ได้เชื่อมเส้นสายไฟเข้าผัง)')
                : (isBrk ? (st === 'C' ? (nState.isParallel ? `⚡ <b>ต้นทางจ่ายไฟขนาน (CB):</b> ${escapeHtmlStr(nState.conductingSources.map(s => s.fullTitle).join(' + '))}` : `■ <b>ต้นทางจ่ายไฟหลัก (CB):</b> กำลังจ่ายไฟวงจร ${escapeHtmlStr(nState.primarySource?.feeder || nd.fd || '-')}`) : (nState.terminalSources?.length ? `🚨 <b class="text-rose-700">เบรกเกอร์ปลดอยู่ แต่มีไฟย้อนมารอที่ขั้วจาก:</b> ${escapeHtmlStr(nState.terminalSources.map(s => s.fullTitle).join(' ↔ '))}` : '⚪ <b>เบรกเกอร์ปลดอยู่</b>'))
                : (nState.energized ? (nState.isParallel ? `⚡ <b>ขนานไฟ:</b> ${escapeHtmlStr(nState.conductingSources.map(s => s.fullTitle).join(' + '))}` : `🟢 <b>${nState.isBackfeed ? 'รับไฟย้อนจาก' : 'รับไฟจาก'}:</b> ${escapeHtmlStr(nState.primarySource?.fullTitle || '-')}`)
                : (nState.hasStandbyPower ? `🟡 <b>ไฟมารอหัวสวิตช์จาก:</b> ${escapeHtmlStr(nState.terminalSources.map(s => s.fullTitle).join(' ↔ '))}` : '⚪ <b>ไม่มีไฟ</b>')))));
            const relayDistBox = buildNodeRelayDistanceHtml(nState);
            const txLoadBox = buildScadaTransformerLoadPopupHtml(pin, eqT);
            const genAlertBox = (!nState.isUnmonitored && !nState.energized && nState.genSources?.length > 0)
                ? `<div class="p-1.5 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg font-bold text-[10px]">⚠️ ระวังไฟย้อนจาก GEN (${escapeHtmlStr(nState.genSources.map(g => g.name).join(', '))}) ในโซนปลดไฟ! เช็กไฟและลงกราวด์ก่อนทำงาน</div>`
                : '';
            const lotoBox = lotoOn
                ? `<div class="p-2 bg-red-600 text-white rounded-xl shadow-sm space-y-0.5 text-[10px]"><div class="font-extrabold flex items-center justify-between"><span>🔒 ติดป้ายล็อกห้ามสับไฟ (LOTO)</span></div><div class="font-semibold text-red-50">"${escapeHtmlStr(nd.loto)}"</div>${(nd.lotoBy || nd.lotoAt) ? `<div class="text-[9px] text-red-100">👷 ${escapeHtmlStr(nd.lotoBy || '-')} • ${escapeHtmlStr(nd.lotoAt || '')}</div>` : ''}</div>`
                : '';
            const swAuditBox = (nd.swBy || nd.swAt)
                ? `<div class="text-[9.5px] text-slate-500 px-1 flex items-center justify-between"><span>🕒 สับ-ปลดล่าสุด: <b>${escapeHtmlStr(nd.swBy || '-')}</b></span><span>${escapeHtmlStr(nd.swAt || '')}</span></div>`
                : '';
            const simHtml = simState.active ? (isSw ? `<div class="p-2 rounded-xl bg-purple-950 text-white border border-purple-400 space-y-1.5"><div class="text-[10px] font-extrabold text-purple-200 flex justify-between"><span>🧪 โหมดซ้อมสับ-ปลด</span><span>ขั้นที่ ${simState.steps.length + 1}</span></div><div class="grid grid-cols-3 gap-1"><button type="button" onclick="simulateSwitchStateChange('${sPinId}','C')" class="${lotoOn ? 'bg-slate-600 text-slate-300' : 'bg-emerald-500 text-slate-950'} py-1.5 rounded-lg font-extrabold text-[10px]">${lotoOn ? '🔒 ห้ามสับ' : '🟢 ซ้อมสับ'}</button><button type="button" onclick="simulateSwitchStateChange('${sPinId}','O')" class="bg-amber-400 text-slate-950 py-1.5 rounded-lg font-extrabold text-[10px]">⚪ ซ้อมปลด</button><button type="button" onclick="simulateSwitchStateChange('${sPinId}','F')" class="bg-rose-500 text-white py-1.5 rounded-lg font-extrabold text-[10px]">🔴 ซ้อมทริป</button></div></div>` : `<div class="p-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 text-[10px] font-bold">🧪 ${isDde ? 'จุดนี้เป็นเสา DDE ปลายสายชนกันไม่ต่อถึงกันถาวร' : 'จุดนี้เป็นหมุดทั่วไป/หม้อแปลง (แตะที่เส้นไฟหากต้องการซ้อมปลดสาย)'}</div>`) : '';
            const swRealBtns = isSw ? `<div class="scada-edit-only space-y-1"><div class="grid grid-cols-3 gap-1"><button type="button" onclick="quickSwitchScadaState('${sPinId}','C')" class="${lotoOn ? 'bg-slate-400 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white'} py-1 rounded font-bold text-[10px]">${lotoOn ? '🔒 ห้ามสับ' : '🟢 สับ'}</button><button type="button" onclick="quickSwitchScadaState('${sPinId}','O')" class="bg-amber-500 hover:bg-amber-600 text-white py-1 rounded font-bold text-[10px]">⚪ ปลด</button><button type="button" onclick="quickSwitchScadaState('${sPinId}','F')" class="bg-rose-600 hover:bg-rose-700 text-white py-1 rounded font-bold text-[10px]">🔴 ทริป</button></div><button type="button" onclick="togglePinLotoLock('${sPinId}')" class="w-full py-1 px-2 rounded-lg font-extrabold text-[10px] border ${lotoOn ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-red-50 text-red-700 border-red-300'}">${lotoOn ? '🔓 ปลดป้ายล็อกห้ามสับ (LOTO)' : '🔒 แขวนป้ายห้ามสับ (มีช่างปฏิบัติงาน)'}</button></div>` : '';

            const isTapPin = eqT === 'TAP' || isPinTTap(pin, labeledPlaces);
            const liveTapFd = isTapPin ? resolveLiveTapReceivingFeederScada(pin, nState, labeledPlaces) : '';
            const dispBarFd = isTapPin ? (liveTapFd || nd.fd || '') : (nd.fd || '');
            const dispBarId = isTapPin
                ? ((nd.id && !isAutoGeneratedTapIdScada(nd.id)) ? nd.id : (liveTapFd ? `${liveTapFd}-TAP-${derivePinSelfShortCodeScada(pin.id, labeledPlaces)}` : buildDefaultTTapNodeIdScada(pin, labeledPlaces)))
                : (nd.id || '');
            const nodePhBadge = buildScadaPhaseBadgeHtml(nd.ph, false);
            const ddeReconnectBtn = isDde
                ? `<button type="button" onclick="quickDeleteTTapFromPopup('${sPinId}')" class="scada-edit-only w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 py-1.5 px-2 rounded-lg font-extrabold text-[10px]">🔗 ลบหมุด DDE และต่อสายไฟกลับเข้าหากัน</button>`
                : '';
            const pnl = document.createElement('div'); pnl.className = 'scada-popup-panel mt-2 pt-2 border-t border-slate-200 space-y-1.5 text-[11px]';
            pnl.innerHTML = `${lotoBox}${simHtml}<button type="button" onclick="startSinglePinMoveFromPopup('${sPinId}')" class="scada-edit-only w-full bg-gradient-to-r from-teal-600 to-cyan-600 text-white py-1.5 px-2.5 rounded-lg font-extrabold text-[10px]">📍 ขยับ / ย้ายตำแหน่งหมุดนี้บนแผนที่</button><div class="flex items-center justify-between gap-1.5 bg-slate-900 text-white px-2 py-1.5 rounded-lg"><span class="font-bold text-[10.5px] leading-tight break-all">${isDde ? '╣╠' : '⚡'} ${escapeHtmlStr(eqT)} ${dispBarId ? `• ID ${escapeHtmlStr(dispBarId)}` : ''} ${dispBarFd ? `(${escapeHtmlStr(dispBarFd)})` : ''}</span><span class="shrink-0 whitespace-nowrap inline-flex items-center gap-1">${nodePhBadge}${stBdg}</span></div><div class="p-2 rounded-lg border bg-slate-50 border-slate-300 text-slate-800 text-[10px]">${flowTxt}</div>${txLoadBox}${relayDistBox}${genAlertBox}${nd.lk ? `<div class="p-1.5 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg font-bold text-[10px]">⚠️ ${escapeHtmlStr(nd.lk)}</div>` : ''}${swAuditBox}${swRealBtns}<div class="scada-edit-only grid grid-cols-2 gap-1"><button type="button" onclick="openScadaNodeModal('${sPinId}')" class="bg-slate-100 text-slate-800 border border-slate-300 py-1 px-1.5 rounded font-bold text-[10px]">⚙️ ตั้งค่า SCADA</button><button type="button" onclick="startDrawFromPopupPin('${sPinId}')" class="bg-amber-100 text-amber-900 border border-amber-300 py-1 px-1.5 rounded font-bold text-[10px]">✏️ ลากสายต่อ</button></div>${canCurrentUserEditScada() ? `<div class="grid grid-cols-3 gap-1"><button type="button" onclick="sendEquipToMainFaultForm('${sPinId}','device')" class="bg-indigo-50 text-indigo-700 border border-indigo-200 py-1 rounded font-bold text-[9px]">📟 เห็นฟอลต์</button><button type="button" onclick="sendEquipToMainFaultForm('${sPinId}','disconnect')" class="bg-indigo-50 text-indigo-700 border border-indigo-200 py-1 rounded font-bold text-[9px]">🔌 ปลดจุดนี้</button><button type="button" onclick="sendEquipToMainFaultForm('${sPinId}','powerup')" class="bg-indigo-50 text-indigo-700 border border-indigo-200 py-1 rounded font-bold text-[9px]">⚡ ชนจุดนี้</button></div><button type="button" onclick="window.openPeaKytForScadaPinById && window.openPeaKytForScadaPinById('${sPinId}')" class="w-full bg-teal-700 hover:bg-teal-800 text-white py-1.5 px-2.5 rounded-lg font-bold text-[10px] transition">เช็กลิสต์ KYT 30 วิ + AI ตรวจ PPE ก่อนขึ้นงาน</button>` : ''}${ddeReconnectBtn}${isPinTTap(pin, labeledPlaces) ? `<button type="button" onclick="quickDeleteTTapFromPopup('${sPinId}')" class="scada-edit-only w-full bg-rose-50 text-rose-700 border border-rose-300 py-1.5 px-2 rounded-lg font-extrabold text-[10px]">🗑️ ลบจุด T-Tap (สมานสายหลักคืนอัตโนมัติ)</button>` : ''}`;
            window.__peaGridSafetyEnhancePinPopup?.(pinId, pnl);
            window.__peaOpsEnhancePinPopup?.(pinId, pnl);
            (el.querySelector('.leaflet-popup-content > div') || el.querySelector('.leaflet-popup-content'))?.appendChild(pnl);
            return;
        }
        const edgeM = html.match(/toggleScadaEdgePower\('([^']+)',\s*(\d+)\)/);
        if (edgeM && simState.active && !el.querySelector('.scada-sim-edge-btn')) {
            const fId = edgeM[1].replace(/\\'/g, "'"), sFId = escScadaJsAttr(fId), eIdx = parseInt(edgeM[2], 10);
            const edge = simState.workingPins.find(p => p?.id === fId)?.scadaLines?.[eIdx];
            if (edge) {
                const d = document.createElement('div'); d.className = 'scada-sim-edge-btn mt-2 p-2 rounded-xl bg-purple-950 border border-purple-400';
                d.innerHTML = `<button type="button" onclick="simulateEdgePowerToggle('${sFId}',${eIdx})" class="w-full py-1.5 px-2.5 rounded-lg font-extrabold text-[11px] ${edge.off ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'}">🧪 ${edge.off ? 'ซ้อมต่อสายไฟช่วงนี้คืน' : 'ซ้อมปลดสายไฟช่วงนี้'}</button>`;
                (el.querySelector('.leaflet-popup-content > div') || el.querySelector('.leaflet-popup-content'))?.appendChild(d);
            }
        }
    }

    function buildSwitchWarningPrompt(pinName, eqType, warn, nextState, nState, pinId = '') {
        const parts = [];
        if (warn) parts.push(`⚠️ คำเตือน Interlock (${pinName}):\n"${warn}"`);
        if (nextState === 'C' && nState?.isTieTwoSources) {
            const srcList = (nState.terminalSources || []).map((s, i) => `${i + 1}) ${s.fullTitle}`).join('\n');
            parts.push(isBreakerType(eqType) ? `🚨 เบรกเกอร์ (${pinName}) มีไฟย้อนมารอที่ขั้วจาก:\n${srcList}` : `⚡ จุดสับขนาน (${pinName}) มีไฟมารอจาก 2 เบรกเกอร์:\n${srcList}`);
        }
        if (nextState === 'O' && nState?.genSources?.length > 0) {
            parts.push(`⚠️ ในแนวสายมีผู้ผลิตไฟฟ้ารายเล็ก (${nState.genSources.map(g => g.name).join(', ')}) ต่ออยู่ กรุณาระวังไฟย้อนหลังปลดสวิตช์`);
        }
        if (pinId && typeof window.__peaGridSafetyBuildSwitchPrompt === 'function') {
            const extraLines = window.__peaGridSafetyBuildSwitchPrompt(pinId, nextState);
            if (Array.isArray(extraLines) && extraLines.length > 0) {
                parts.push(...extraLines);
            }
        }
        return parts.length ? `${parts.join('\n\n')}\n\nยืนยันดำเนินการต่อหรือไม่?` : '';
    }

    let lotoModalConfirmCb = null;

    function closeLotoPromptModal() {
        lotoModalConfirmCb = null;
        document.getElementById('scadaLotoPromptModal')?.classList.add('hidden');
        restoreMapFloatingUiIfNoPopup();
    }

    function openLotoPromptModal(pinName, onConfirm) {
        let modal = document.getElementById('scadaLotoPromptModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'scadaLotoPromptModal';
            modal.className = 'fixed inset-0 bg-slate-950/75 hidden z-[1460] flex items-center justify-center p-3 backdrop-blur-sm';
            modal.innerHTML = `<div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden border border-red-300 flex flex-col"><div class="px-4 py-3 bg-gradient-to-r from-red-700 to-rose-600 text-white flex justify-between items-center"><h3 id="scadaLotoModalTitle" class="font-bold text-sm">🔒 แขวนป้ายห้ามสับไฟ (LOTO)</h3><button type="button" id="scadaLotoCloseXBtn" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button></div><div class="p-4 space-y-3 text-xs"><p class="text-slate-600 font-medium leading-relaxed">ระบุชื่อทีมช่างหรือสาเหตุปฏิบัติงาน ระบบจะขึ้นป้าย 🔒 และบล็อกปุ่มสับไฟเข้าจุดนี้ทันที:</p><input type="text" id="scadaLotoReasonInput" placeholder="เช่น ทีมช่างสมชาย ซ่อมสายแรงสูง..." class="w-full px-3.5 py-2 text-xs font-bold text-red-900 bg-red-50/50 border border-red-300 rounded-xl"><div class="flex flex-wrap gap-1.5" id="scadaLotoPresetChips"></div><button type="button" id="scadaLotoOpenKytBtn" class="w-full py-1.5 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 font-bold text-[11px] transition">เปิดเช็กลิสต์ความปลอดภัย KYT 30 วิ + AI ตรวจ PPE</button></div><div class="p-3 bg-slate-50 border-t flex gap-2"><button type="button" id="scadaLotoCancelBtn" class="flex-1 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs">ยกเลิก</button><button type="button" id="scadaLotoConfirmBtn" class="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold rounded-xl shadow text-xs">🔒 ยืนยันแขวนป้ายล็อก</button></div></div>`;
            document.body.appendChild(modal);
            const presets = ['👷 ทีมช่างขึ้นเสาปฏิบัติงาน ห้ามสับไฟ', '🔧 ซ่อมสายแรงสูง / เปลี่ยนอุปกรณ์', '🌳 ตัดต้นไม้ใกล้แนวสายไฟ', '⚠️ อุปกรณ์ชำรุด ห้ามสับเด็ดขาด'];
            const chipWrap = modal.querySelector('#scadaLotoPresetChips');
            presets.forEach(txt => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'px-2 py-1 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-800 border border-slate-200 text-[10px] font-bold transition';
                b.textContent = txt;
                b.onclick = () => { const inp = document.getElementById('scadaLotoReasonInput'); if (inp) { inp.value = txt; inp.focus(); } };
                chipWrap.appendChild(b);
            });
            modal.querySelector('#scadaLotoOpenKytBtn').onclick = () => {
                const tText = document.getElementById('scadaLotoModalTitle')?.textContent || '';
                const m = tText.match(/\((.+)\)$/);
                window.openPeaKytModal?.({
                    tab: 'checklist',
                    prefill: {
                        workType: 'hv_line',
                        jobRef: m ? `งานแขวนป้าย LOTO ที่ ${m[1]}` : 'งานแขวนป้าย LOTO ระบบจำหน่าย',
                        sourceType: 'scada_loto',
                        defaultHazards: ['ระวังไฟย้อนจาก Solar Rooftop / เครื่องกำเนิดไฟลูกค้า']
                    }
                });
            };
            modal.querySelector('#scadaLotoCloseXBtn').onclick = closeLotoPromptModal;
            modal.querySelector('#scadaLotoCancelBtn').onclick = closeLotoPromptModal;
            modal.querySelector('#scadaLotoConfirmBtn').onclick = () => {
                const cb = lotoModalConfirmCb;
                const val = document.getElementById('scadaLotoReasonInput')?.value || '';
                closeLotoPromptModal();
                if (typeof cb === 'function') cb(val);
            };
            modal.querySelector('#scadaLotoReasonInput').addEventListener('keydown', ev => {
                if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); modal.querySelector('#scadaLotoConfirmBtn').click(); }
                else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeLotoPromptModal(); }
            });
        }
        lotoModalConfirmCb = onConfirm;
        const titleEl = document.getElementById('scadaLotoModalTitle');
        if (titleEl) titleEl.textContent = `🔒 แขวนป้ายห้ามสับ (${pinName})`;
        const inp = document.getElementById('scadaLotoReasonInput');
        if (inp) inp.value = 'ทีมช่างกำลังขึ้นเสาปฏิบัติงาน ห้ามสับไฟ';
        leafletMap?.closePopup();
        modal.classList.remove('hidden');
        setTimeout(() => { inp?.focus(); inp?.select(); }, 80);
    }

    function togglePinLotoLock(pinId) {
        if (!guardRealScadaEdit()) return;
        loadStoredLabeledPlaces();
        const pin = labeledPlaces.find(p => p?.id === pinId && canCurrentUserSeeEquipPin(p));
        if (!pin) return;

        if (isPinLotoLocked(pin)) {
            const nd = pin.scadaNode || {};
            showCustomConfirm(
                `🔓 ยืนยันปลดป้ายล็อกห้ามสับไฟ (LOTO) ของ "${pin.name}" หรือไม่?\n\n📌 สาเหตุที่ล็อกไว้: "${nd.loto}"\n👷 ผู้แขวนป้าย: ${nd.lotoBy || '-'} (${nd.lotoAt || '-'})`,
                () => {
                    leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
                    commitPinsUpdate(pins => {
                        const tg = pins.find(x => x?.id === pinId); if (!tg?.scadaNode) return false;
                        delete tg.scadaNode.loto; delete tg.scadaNode.lotoBy; delete tg.scadaNode.lotoAt;
                        tg.updatedAt = nextPinUpdatedIso(tg, 100);
                        return true;
                    }, `🔓 ปลดป้ายล็อก "${pin.name}" เรียบร้อยแล้ว`);
                },
                '🔓 ยืนยันปลดป้ายล็อกห้ามสับ (LOTO)'
            );
            return;
        }

        openLotoPromptModal(pin.name, (rawReason) => {
            const reason = String(rawReason || '').trim() || 'ทีมช่างกำลังขึ้นเสาปฏิบัติงาน ห้ามสับไฟ';
            const curUser = formatTechDisplayName((localStorage.getItem('elec_app_current_user') || 'ผู้ใช้งาน').trim());
            const nowStr = formatScadaNowStampTh();
            let autoOpened = false;
            let wasSwitchable = false;
            let didApplyLoto = false;
            commitPinsUpdate(pins => {
                const tg = pins.find(x => x?.id === pinId); if (!tg) return false;
                wasSwitchable = Boolean(tg.scadaNode && isSwitchableScadaType(tg.scadaNode.t));
                if (!tg.scadaNode) tg.scadaNode = { t: 'VS', st: 'O', col: getPinSavedColorHex(tg) };
                if (wasSwitchable && tg.scadaNode.st === 'C') {
                    tg.scadaNode.st = 'O';
                    tg.scadaNode.swBy = curUser;
                    tg.scadaNode.swAt = nowStr;
                    autoOpened = true;
                }
                tg.scadaNode.loto = reason;
                tg.scadaNode.lotoBy = curUser;
                tg.scadaNode.lotoAt = nowStr;
                tg.updatedAt = nextPinUpdatedIso(tg, 100);
                didApplyLoto = true;
                return true;
            }, autoOpened ? `🔒 ปลดสวิตช์และแขวนป้ายห้ามสับที่ "${pin.name}" แล้ว` : `🔒 แขวนป้ายห้ามสับที่ "${pin.name}" แล้ว`);
            if (didApplyLoto && wasSwitchable) {
                window.__peaGridSafetyOnSwitchChanged?.(pinId, 'O', autoOpened ? 'loto' : 'loto_existing_open');
            }
        });
    }

    function quickSwitchScadaState(pinId, nextState) {
        if (simState.active) return simulateSwitchStateChange(pinId, nextState);
        if (!guardRealScadaEdit()) return;
        const pin = labeledPlaces.find(p => p?.id === pinId); if (!pin) return;
        if (!isSwitchableScadaType(pin.scadaNode?.t)) return showToast('⚠️ กรุณากด ⚙️ ตั้งค่า SCADA เพื่อเลือกประเภทสวิตช์/ฟิวส์ก่อนสั่งสับ-ปลด');

        if (nextState === 'C' && isPinLotoLocked(pin)) {
            const nd = pin.scadaNode || {};
            return showCustomAlert(
                `⛔ ห้ามสับไฟเด็ดขาด! อุปกรณ์ "${pin.name}" ติดป้ายล็อก LOTO:\n"${nd.loto}"\n👷 ผู้แขวนป้าย: ${nd.lotoBy || '-'} (${nd.lotoAt || '-'})\n\nกรุณาตรวจสอบความปลอดภัยหน้างานและปลดป้ายล็อกก่อนสั่งสับไฟ`,
                '🔒 บล็อกคำสั่งสับไฟ (ติดป้าย LOTO)'
            );
        }
        const curSt = pin.scadaNode?.st || 'C';
        if (curSt === nextState) return showToast(`ℹ️ "${pin.name}" อยู่ในสถานะนี้อยู่แล้ว`);

        const nState = cachedTopology?.nodeStates?.get(pinId), warn = pin.scadaNode?.lk || '';
        const stateNameTh = nextState === 'C' ? '🟢 สับจ่ายไฟ (CLOSE)' : (nextState === 'O' ? '⚪ ปลดสวิตช์ (OPEN)' : '🔴 ทริป/ชำรุด (TRIP)');
        const run = () => {
            const curUser = formatTechDisplayName((localStorage.getItem('elec_app_current_user') || 'ผู้ใช้งาน').trim());
            const nowStr = formatScadaNowStampTh();
            leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
            let didSwitch = false;
            commitPinsUpdate(pins => {
                const t = pins.find(i => i?.id === pinId); if (!t || !t.scadaNode) return false;
                t.scadaNode.st = nextState;
                t.scadaNode.swBy = curUser;
                t.scadaNode.swAt = nowStr;
                t.updatedAt = nextPinUpdatedIso(t, 100);
                didSwitch = true;
                return true;
            }, `⚡ ${pin.name}: อัปเดตเป็น ${stateNameTh} แล้ว`);
            if (didSwitch && (nextState === 'O' || nextState === 'F')) {
                window.__peaGridSafetyOnSwitchChanged?.(pinId, nextState, 'live');
            }
        };
        const warnPrompt = buildSwitchWarningPrompt(pin.name, pin.scadaNode.t, warn, nextState, nState, pinId);
        const confirmMsg = warnPrompt || `ยืนยันเปลี่ยนสถานะผังจริงของ "${pin.name}"\nเป็น [ ${stateNameTh} ] หรือไม่?`;
        showCustomConfirm(confirmMsg, run, warnPrompt ? '⚡ ตรวจสอบความปลอดภัยก่อนสับ-ปลด' : '⚡ ยืนยันการสับ-ปลดผังวงจรจริง');
    }

    function sendEquipToMainFaultForm(pinId, fieldRole) {
        if (!canCurrentUserEditScada()) return showToast(SCADA_LOCK_MSG);
        const pin = labeledPlaces.find(p => p?.id === pinId); if (!pin) return;
        const pubId = getPublicEquipNodeIdScada(pin, labeledPlaces);
        const code = `${pin.name}${pubId ? ` (ID ${pubId})` : ''}`;
        const liveFd = isPinTTap(pin, labeledPlaces) ? (resolveLiveTapReceivingFeederScada(pin, cachedTopology?.nodeStates?.get(pin.id), labeledPlaces) || pin.scadaNode?.fd || '') : (pin.scadaNode?.fd || '');
        const pkt = { type: 'SCADA_FILL_FAULT_FORM', fieldRole, code, feeder: liveFd, gps: `https://www.google.com/maps?q=${Number(pin.lat).toFixed(6)},${Number(pin.lon).toFixed(6)}`, ts: Date.now() };
        const safeOrigin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
        try {
            if (Core?.isEmbeddedIframe && window.parent && window.parent !== window) window.parent.postMessage(pkt, safeOrigin);
            if (window.opener && !window.opener.closed) window.opener.postMessage(pkt, safeOrigin);
            scadaBroadcast?.postMessage(pkt);
            localStorage.setItem('elec_scada_form_bridge_pkt', JSON.stringify(pkt));
        } catch (e) {}
        showToast(`⚡ ส่งรหัส "${code}" เข้าฟอร์มรายงานเหตุ TR/TL แล้ว!`);
    }

    function selectScadaModalSwatch(hex) {
        const cl = (normHex(hex) || '#10b981').toLowerCase();
        document.getElementById('scadaModalColorInput').value = cl;
        const w = document.getElementById('scadaModalColorSwatches'); if (!w) return;
        w.innerHTML = QUICK_BAR_COLORS.map(h => `<button type="button" onclick="selectScadaModalSwatch('${h}')" class="w-6 h-6 rounded-full border-2 text-white text-[10px] font-bold" style="background:${h};border-color:${h.toLowerCase() === cl ? '#0f172a' : 'transparent'};">${h.toLowerCase() === cl ? '✓' : ''}</button>`).join('') +
            `<button type="button" onclick="openScadaColorPaletteModal('nodeModal')" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[10px] font-bold">🎨 เลือกเฉดสีเพิ่ม</button>`;
    }

    function inferScadaEquipTypeFromText(rawTxt, isTap = false, fallbackType = 'PIN') {
        if (isTap) return 'TAP';
        const txt = String(rawTxt || '');
        if (/(?:\bCB(?:\s*-?\s*\d+)?\b|(?:[A-Z]{2,5}\d{0,2})[-_]?CB\s*-?\s*\d+\b|BREAKER|เบรกเกอร์)/i.test(txt)) return 'CB';
        if (/(?:\bRC(?:\s*-?\s*\d+)?\b|(?:[A-Z]{2,5}\d{0,2})[-_]?RC\s*-?\s*\d+\b)/i.test(txt)) return 'RC';
        if (/(?:\b(?:VB|YB)(?:\s*-?\s*\d+)?\b|(?:[A-Z]{2,5}\d{0,2})[-_]?VB\s*-?\s*\d+\b|RECLOSER)/i.test(txt)) return 'VB';
        if (/(?:\b(?:DF|FCO)\b|\b(?:[A-Z]{2,4}\d{1,2})?\s*DF\s*-?\s*\d+|(?:[A-Z0-9]\s*)?&\s*-?\s*\d+|ดร็อป|ดรอป|ฟิวส์)/i.test(txt)) return 'DF';
        if (/(?:\bTR\s*-?\s*\d+|\bTR\b|หม้อแปลง|\d+\s*kVA\b)/i.test(txt)) return 'TR';
        if (/(?:\bVSC\b|(?:[A-Z0-9])?VSC\s*-?\s*\d+)/i.test(txt)) return 'VSC';
        if (/(?:\bVS\b|(?:[A-Z0-9])?VS\s*-?\s*\d+)/i.test(txt)) return 'VS';
        if (/(?:\bDDE(?:\s*-?\s*\d+)?\b|DOUBLE\s*DEAD[-\s]*END|ปลายสายชนกัน)/i.test(txt)) return 'DDE';
        if (/(?:\b(?:GEN|SPP|VSPP|SOLAR)\b|(?:^|[\s(])G\s*-\s*\d+\b|เครื่องกำเนิดไฟฟ้า)/i.test(txt)) return 'GEN';
        if (/(?:(?:^|[\s(]|[A-Z]{2,4}\d{1,2})S\s*-\s*\d+\b)/i.test(txt)) return 'S';
        return fallbackType;
    }

    function autoDetectScadaFieldsFromTitle() {
        const p = labeledPlaces.find(x => x?.id === document.getElementById('scadaModalPinId')?.value); if (!p) return;
        const txt = `${p.name || ''} ${p.note || ''}`;
        const eqSel = document.getElementById('scadaModalEquipType');
        if (eqSel) {
            eqSel.value = inferScadaEquipTypeFromText(txt, isPinTTap(p, labeledPlaces), eqSel.value || 'PIN');
        }
        const idM = txt.match(/ID\s*[:=]?\s*(\d{3,6})/i), fdM = String(p.name || '').match(/^([A-Z]{3}\s*0?\d{1,2})/i);
        if (idM) document.getElementById('scadaModalIdInput').value = idM[1];
        if (fdM) document.getElementById('scadaModalFeederInput').value = fdM[1].replace(/\s+/g, '').toUpperCase();
        const phM = txt.match(/(?:เฟส|PHASE)\s*([ABC](?:\s*[-,/]\s*[ABC]){0,2})\b/i);
        const phSelAuto = document.getElementById('scadaModalPhaseSelect');
        if (phM && phSelAuto) phSelAuto.value = normPhaseCodeScada(phM[1]);
        const kvaAuto = window.PeaGridOpsCore?.parseTransformerKva?.(txt) || 0;
        const kvaSelAuto = document.getElementById('scadaModalKvaSelect');
        if (kvaAuto > 0 && kvaSelAuto) kvaSelAuto.value = String(kvaAuto);
        const fuseAuto = window.PeaGridOpsCore?.extractPinFuseRaw?.({ name: txt, note: '' }) || '';
        const fuseInpAuto = document.getElementById('scadaModalFuseInput');
        if (fuseInpAuto) {
            if (fuseAuto) fuseInpAuto.value = fuseAuto;
            else if (kvaAuto > 0 && !fuseInpAuto.value.trim()) {
                const recF = window.PeaGridOpsCore?.recommendFuseForTransformerKva?.(kvaAuto);
                if (recF?.recFuse) fuseInpAuto.value = recF.recFuse;
            }
        }
    }

    function openScadaNodeModal(pinId) {
        if (!guardRealScadaEdit()) return;
        const pin = labeledPlaces.find(p => p?.id === pinId); if (!pin) return;
        leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        const nd = pin.scadaNode || {};
        const txt = `${pin.name || ''} ${pin.note || ''}`;
        const normType = nd.t || inferScadaEquipTypeFromText(txt, isPinTTap(pin, labeledPlaces), 'PIN');
        const liveTapFd = normType === 'TAP' ? resolveLiveTapReceivingFeederScada(pin, cachedTopology?.nodeStates?.get(pin.id), labeledPlaces) : '';
        document.getElementById('scadaModalPinId').value = pin.id;
        document.getElementById('scadaModalPinTitle').textContent = `⚡ ${pin.name}`;
        const eqSel = document.getElementById('scadaModalEquipType');
        const idInp = document.getElementById('scadaModalIdInput');
        if (eqSel) {
            eqSel.value = normType;
            if (!eqSel.__tapIdBound) {
                eqSel.__tapIdBound = true;
                eqSel.addEventListener('change', () => {
                    if (eqSel.value === 'TAP' && idInp && (!idInp.value.trim() || isAutoGeneratedTapIdScada(idInp.value))) {
                        const curPid = document.getElementById('scadaModalPinId')?.value || '';
                        const curPin = labeledPlaces.find(p => p?.id === curPid);
                        const fdVal = (document.getElementById('scadaModalFeederInput')?.value || '').trim().toUpperCase();
                        if (curPin) {
                            const useFd = resolveLiveTapReceivingFeederScada(curPin, cachedTopology?.nodeStates?.get(curPin.id), labeledPlaces) || fdVal || curPin.scadaNode?.fd || '';
                            idInp.value = buildDefaultTTapNodeIdScada({ ...curPin, scadaNode: { ...(curPin.scadaNode || {}), fd: useFd, id: '' } }, labeledPlaces, useFd ? new Map([[curPin.id, useFd]]) : null);
                        }
                    }
                });
            }
        }
        if (idInp) {
            idInp.value = normType === 'TAP'
                ? ((nd.id && !isAutoGeneratedTapIdScada(nd.id)) ? nd.id : buildDefaultTTapNodeIdScada(pin, labeledPlaces, liveTapFd ? new Map([[pin.id, liveTapFd]]) : null))
                : (nd.id || '');
        }
        document.getElementById('scadaModalStateSelect').value = resolveScadaNodeConductingState(normType, nd.st);
        document.getElementById('scadaModalFeederInput').value = (normType === 'TAP' ? (liveTapFd || nd.fd) : nd.fd) || scadaSettings.activeFeeder || '';
        const fuseInp = document.getElementById('scadaModalFuseInput');
        if (fuseInp) fuseInp.value = nd.fuse || '';
        const autoFuseHintEl = document.getElementById('scadaModalAutoFuseHint');
        if (autoFuseHintEl) {
            if (nd.autoMainlineFuse && nd.autoFuseSummary) {
                autoFuseHintEl.textContent = `⚡ ปรับฟิวส์อัตโนมัติตามหม้อแปลง: ${nd.autoFuseSummary}`;
                autoFuseHintEl.classList.remove('hidden');
            } else {
                autoFuseHintEl.textContent = '';
                autoFuseHintEl.classList.add('hidden');
            }
        }
        const kvaSel = document.getElementById('scadaModalKvaSelect');
        if (kvaSel) {
            const detKva = nd.kva || window.PeaGridOpsCore?.extractPinTransformerKva?.(pin) || '';
            kvaSel.value = detKva ? String(detKva) : '';
            if (!kvaSel.__fuseAutoBound) {
                kvaSel.__fuseAutoBound = true;
                kvaSel.addEventListener('change', () => {
                    const kv = parseInt(kvaSel.value, 10) || 0;
                    const fEl = document.getElementById('scadaModalFuseInput');
                    if (kv > 0 && fEl && !fEl.value.trim()) {
                        const rec = window.PeaGridOpsCore?.recommendFuseForTransformerKva?.(kv);
                        if (rec?.recFuse) fEl.value = rec.recFuse;
                    }
                });
            }
        }
        const normStSel = document.getElementById('scadaModalNormalStateSelect');
        if (normStSel) normStSel.value = (nd.normSt === 'O' || nd.normSt === 'C') ? nd.normSt : '';
        const phSel = document.getElementById('scadaModalPhaseSelect');
        if (phSel) phSel.value = normPhaseCodeScada(nd.ph);
        document.getElementById('scadaModalWarnInput').value = nd.lk || '';
        const lotoInp = document.getElementById('scadaModalLotoInput');
        if (lotoInp) lotoInp.value = nd.loto || '';
        selectScadaModalSwatch(nd.col || getPinSavedColorHex(pin));
        if (!pin.scadaNode && normType !== 'TAP') {
            const idM = txt.match(/ID\s*[:=]?\s*(\d{3,6})/i), fdM = String(pin.name || '').match(/^([A-Z]{3}\s*0?\d{1,2})/i);
            if (idM && idInp && !idInp.value) idInp.value = idM[1];
            const fdInp = document.getElementById('scadaModalFeederInput');
            if (fdM && fdInp) fdInp.value = fdM[1].replace(/\s+/g, '').toUpperCase();
        }
        document.getElementById('scadaNodeConfigModal')?.classList.remove('hidden');
    }
    function closeScadaNodeModal() { document.getElementById('scadaNodeConfigModal')?.classList.add('hidden'); }

    function stripUpstreamTTapRefs(pins, targetPinId) {
        if (!Array.isArray(pins) || !targetPinId) return;
        pins.forEach(p => {
            if (!p || !Array.isArray(p.scadaLines)) return;
            let touched = false;
            p.scadaLines.forEach(l => {
                if (l?.to === targetPinId && l._ttapId) {
                    delete l._ttapId;
                    touched = true;
                }
            });
            if (touched) {
                p.updatedAt = nextPinUpdatedIso(p, 100);
            }
        });
    }

    async function saveScadaNodeModal() {
        const pinId = document.getElementById('scadaModalPinId')?.value; if (!pinId) return;
        const rawT = document.getElementById('scadaModalEquipType').value, t = rawT || 'VS';
        const id = document.getElementById('scadaModalIdInput').value.trim();
        const st = resolveScadaNodeConductingState(t, document.getElementById('scadaModalStateSelect').value);
        const fd = document.getElementById('scadaModalFeederInput').value.trim().toUpperCase();
        const ph = normPhaseCodeScada(document.getElementById('scadaModalPhaseSelect')?.value || 'ABC');
        const rawFuseVal = (document.getElementById('scadaModalFuseInput')?.value || '').trim().toUpperCase();
        const parsedFuseObj = rawFuseVal
            ? (window.PeaGridOpsCore?.parseFuseRating ? window.PeaGridOpsCore.parseFuseRating(rawFuseVal) : { normalized: rawFuseVal })
            : null;
        if (rawFuseVal && !parsedFuseObj) {
            return showCustomAlert('รูปแบบพิกัดฟิวส์ลิ้งค์ไม่ถูกต้อง (ตัวอย่างเช่น 6K, 15K, 25K, 40T)', 'ตรวจสอบพิกัดฟิวส์');
        }
        const fuse = parsedFuseObj?.normalized || '';
        const kva = parseInt(document.getElementById('scadaModalKvaSelect')?.value || '0', 10) || 0;
        const rawNormSt = document.getElementById('scadaModalNormalStateSelect')?.value || '';
        const normSt = isAlwaysOpenScadaBoundaryType(t) ? 'O' : ((isSwitchableScadaType(t) && (rawNormSt === 'O' || rawNormSt === 'C')) ? rawNormSt : '');
        const col = normHex(document.getElementById('scadaModalColorInput').value) || '#10b981';
        const lk = document.getElementById('scadaModalWarnInput').value.trim();
        const loto = (document.getElementById('scadaModalLotoInput')?.value || '').trim();
        if (loto && isSwitchableScadaType(t) && st === 'C') {
            return showCustomAlert(
                '⛔ อุปกรณ์ติดป้ายล็อกห้ามสับไฟ (LOTO) ไม่สามารถตั้งสถานะเป็น "🟢 สับจ่ายไฟปกติ (NC)" ได้\n\nกรุณาเปลี่ยนสถานะเป็น "⚪ ปลด / จุดแบ่งเขต (N.O.)" หรือล้างช่องป้ายล็อกออกก่อนบันทึก',
                '🔒 ติดป้ายล็อกห้ามสับไฟ (LOTO)'
            );
        }
        const curUser = formatTechDisplayName((localStorage.getItem('elec_app_current_user') || 'ผู้ใช้งาน').trim());
        const nowStr = formatScadaNowStampTh();

        await commitPinsUpdate(pins => {
            const tg = pins.find(p => p?.id === pinId); if (!tg) return false;
            const prevNd = tg.scadaNode || {};
            if (t === 'PIN' && !id && !lk && !loto && !fd && !fuse && !kva && !normSt && ph === 'ABC' && col === PIN_KEY_TO_HEX[safeHexToPinKey(col)]) {
                delete tg.scadaNode; delete tg.isTTap;
            } else {
                const liveFd = t === 'TAP' ? (resolveLiveTapReceivingFeederScada(tg, null, pins) || fd || prevNd.fd || '') : fd;
                const effId = (t === 'TAP' && (!id || isAutoGeneratedTapIdScada(id)))
                    ? buildDefaultTTapNodeIdScada({ ...tg, scadaNode: { ...prevNd, fd: liveFd, id: '' } }, pins, liveFd ? new Map([[tg.id, liveFd]]) : null)
                    : id;
                const nextNd = {
                    t, st, col,
                    ...(effId ? { id: effId } : {}),
                    ...((t === 'TAP' ? liveFd : fd) ? { fd: (t === 'TAP' ? liveFd : fd) } : {}),
                    ...(ph !== 'ABC' ? { ph } : {}),
                    ...(fuse ? { fuse } : {}),
                    ...(kva > 0 ? { kva } : {}),
                    ...(normSt ? { normSt } : {}),
                    ...(lk ? { lk } : {})
                };
                if (Array.isArray(prevNd.txCalcItems) && prevNd.txCalcItems.length > 0) {
                    nextNd.txCalcItems = prevNd.txCalcItems;
                }
                if (Number(prevNd.txCalcMult) >= 1) {
                    nextNd.txCalcMult = Number(prevNd.txCalcMult);
                }
                if (prevNd.autoMainlineFuse) {
                    const prevAutoFuse = String(prevNd.fuse || '').trim().toUpperCase();
                    if (fuse && (!prevAutoFuse || fuse === prevAutoFuse)) {
                        nextNd.autoMainlineFuse = true;
                        if (prevNd.autoFuseSummary) nextNd.autoFuseSummary = prevNd.autoFuseSummary;
                    }
                }
                if (loto) {
                    nextNd.loto = loto;
                    nextNd.lotoBy = (prevNd.loto === loto && prevNd.lotoBy) ? prevNd.lotoBy : curUser;
                    nextNd.lotoAt = (prevNd.loto === loto && prevNd.lotoAt) ? prevNd.lotoAt : nowStr;
                }
                if (isSwitchableScadaType(t) && prevNd.st && prevNd.st !== st) {
                    nextNd.swBy = curUser;
                    nextNd.swAt = nowStr;
                } else if (prevNd.swBy || prevNd.swAt) {
                    if (prevNd.swBy) nextNd.swBy = prevNd.swBy;
                    if (prevNd.swAt) nextNd.swAt = prevNd.swAt;
                }
                tg.scadaNode = nextNd;
                if (t === 'TAP') tg.isTTap = true;
            }
            if (t !== 'TAP') {
                delete tg.isTTap;
                if (tg.note === 'จุดแทปกลางสาย') tg.note = '';
                if (/^T-Tap\s*\(/i.test(tg.name || '')) tg.name = tg.name.replace(/^T-Tap/i, t);
                (tg.scadaLines || []).forEach(l => { if (l) { delete l._ttapTrunk; delete l._ttapFromId; } });
                stripUpstreamTTapRefs(pins, pinId);
            }
            tg.pinColor = safeHexToPinKey(col);
            tg.updatedAt = nextPinUpdatedIso(tg, 100);
            return true;
        }, '✅ บันทึกข้อมูลสวิตช์ SCADA เรียบร้อยแล้ว (ไม่กระทบสีสายไฟ)');
        closeScadaNodeModal();
    }

    async function resetScadaNodeToDefaultPin() {
        const id = document.getElementById('scadaModalPinId')?.value;
        if (id) {
            await commitPinsUpdate(pins => {
                const t = pins.find(p => p?.id === id); if (!t) return false;
                delete t.scadaNode; delete t.isTTap;
                if (t.note === 'จุดแทปกลางสาย') t.note = '';
                if (/^T-Tap\s*\(/i.test(t.name || '')) t.name = t.name.replace(/^T-Tap/i, 'PIN');
                (t.scadaLines || []).forEach(l => { if (l) { delete l._ttapTrunk; delete l._ttapFromId; } });
                stripUpstreamTTapRefs(pins, id);
                t.updatedAt = nextPinUpdatedIso(t, 100); return true;
            }, '🔄 รีเซ็ตเป็นหมุดปกติแล้ว');
        }
        closeScadaNodeModal();
    }

    function syncPaletteUI(hex) {
        tempPickedHex = normHex(hex) || '#10b981';
        document.getElementById('scadaCustomColorWheel').value = tempPickedHex;
        document.getElementById('scadaCustomHexInput').value = tempPickedHex.toUpperCase();
        document.getElementById('scadaPalettePreviewLine').style.background = tempPickedHex;
        const m = CAD_PRESET_PALETTE.find(c => c.hex.toLowerCase() === tempPickedHex);
        document.getElementById('scadaSelectedColorNameLabel').textContent = m ? `${m.name} (${tempPickedHex.toUpperCase()})` : tempPickedHex.toUpperCase();
        document.getElementById('scadaPresetColorsGrid').innerHTML = CAD_PRESET_PALETTE.map(c => `<button type="button" onclick="pickScadaPresetHex('${c.hex}')" class="h-8 rounded-xl border-2 text-white text-xs font-extrabold" style="background:${c.hex};border-color:${c.hex.toLowerCase() === tempPickedHex ? '#fff' : 'rgba(255,255,255,0.12)'};">${c.hex.toLowerCase() === tempPickedHex ? '✓' : ''}</button>`).join('');
        const rawRec = safeJsonParse(localStorage.getItem(RECENT_COLORS_KEY), []);
        const rec = (Array.isArray(rawRec) ? rawRec : []).filter(normHex);
        document.getElementById('scadaRecentColorsSection')?.classList.toggle('hidden', !rec.length);
        document.getElementById('scadaRecentColorsGrid').innerHTML = rec.map(h => `<button type="button" onclick="pickScadaPresetHex('${h}')" class="w-7 h-7 rounded-lg border-2 text-white text-[10px] font-bold" style="background:${h};border-color:${h === tempPickedHex ? '#fff' : 'transparent'};">${h === tempPickedHex ? '✓' : ''}</button>`).join('');
    }
    function setScadaEdgeRecolorScopeV3(sc) {
        paletteCtx.scope = sc || 'connected';
        ['connected', 'all_thru', 'single'].forEach(k => { const b = document.getElementById('scadaV3ScopeBtn-' + k); if (b) b.className = k === paletteCtx.scope ? 'py-1.5 px-2 rounded-xl text-[10px] font-extrabold border-2 border-teal-400 bg-teal-500/25 text-teal-200' : 'py-1.5 px-2 rounded-xl text-[10px] font-bold border border-slate-600 bg-slate-900 text-slate-400'; });
    }
    function openScadaColorPaletteModal(mode, fromId = null, eIdx = null) {
        if (!guardRealScadaEdit()) return;
        paletteCtx = { mode: mode || 'toolbar', fromPinId: fromId, edgeIdx: eIdx, scope: 'connected' };
        const titleEl = document.getElementById('scadaColorPaletteModalTitle');
        if (titleEl) titleEl.textContent = mode === 'nodeModal' ? '🎨 เลือกสีหมุด / สัญลักษณ์ (ไม่กระทบสีสายไฟ)' : (mode === 'edge' ? '🎨 เปลี่ยนสีเส้นสายไฟ (ไม่กระทบสีหมุด)' : '🎨 เลือกสีเส้นสายไฟสำหรับวาดใหม่');
        document.getElementById('scadaV3ScopeSelectorBox')?.classList.toggle('hidden', mode !== 'edge');
        if (mode === 'edge') setScadaEdgeRecolorScopeV3('connected');
        syncPaletteUI(mode === 'nodeModal' ? document.getElementById('scadaModalColorInput')?.value : (mode === 'edge' ? labeledPlaces.find(i => i?.id === fromId)?.scadaLines?.[eIdx]?.col : scadaSettings.activeColor));
        document.getElementById('scadaColorPaletteModal')?.classList.remove('hidden');
    }
    function closeScadaColorPaletteModal() { document.getElementById('scadaColorPaletteModal')?.classList.add('hidden'); }
    function onScadaWheelColorInput(v) { syncPaletteUI(v); }
    function onScadaHexTextInput(v) { const s = String(v || '').trim(), h = s.startsWith('#') ? s : '#' + s; if (normHex(h)) syncPaletteUI(h); }
    function pickScadaPresetHex(h) { syncPaletteUI(h); }
    function clearScadaRecentColors() { localStorage.removeItem(RECENT_COLORS_KEY); syncPaletteUI(tempPickedHex); }
    async function confirmScadaPaletteSelection() {
        const h = normHex(tempPickedHex) || '#10b981';
        if (!CAD_PRESET_PALETTE.some(c => c.hex.toLowerCase() === h)) {
            const prevArr = safeJsonParse(localStorage.getItem(RECENT_COLORS_KEY), []);
            localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify([h, ...(Array.isArray(prevArr) ? prevArr : []).filter(c => c !== h)].slice(0, 12)));
        }
        closeScadaColorPaletteModal();
        if (paletteCtx.mode === 'nodeModal') selectScadaModalSwatch(h);
        else if (paletteCtx.mode === 'edge' && paletteCtx.fromPinId) {
            currentlyOpenEdgePopup = null; leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
            await commitPinsUpdate(pins => {
                const pF = pins.find(p => p?.id === paletteCtx.fromPinId), eg = pF?.scadaLines?.[paletteCtx.edgeIdx]; if (!eg) return false;
                if (paletteCtx.scope === 'single') { eg.col = h; eg.customSingleCol = 1; eg.customOwnerBrk = cachedTopology?.edgeStates?.get(`${paletteCtx.fromPinId}__${paletteCtx.edgeIdx}`)?.primarySource?.breakerId || ''; pF.updatedAt = nextPinUpdatedIso(pF, 50); }
                else { propagateColorToConnectedSystem(pins, [paletteCtx.fromPinId, eg.to], h, { crossOpenSwitches: paletteCtx.scope === 'all_thru', directFromPinId: paletteCtx.fromPinId, directEdgeIdx: paletteCtx.edgeIdx }); setScadaDrawColor(h); }
                return true;
            }, '🎨 เปลี่ยนสีสายไฟเรียบร้อยแล้ว (ไม่กระทบสีหมุด)');
        } else setScadaDrawColor(h);
    }

    function filterSimImpactItems(arr) {
        return Array.isArray(arr) ? arr.filter(x => x && !x.isTTap) : [];
    }

    function computeSimDiff() {
        if (!simState.baseTopo) simState.baseTopo = computeUnifiedTopology(simState.basePins.filter(canCurrentUserSeeEquipPin));
        simState.curTopo = computeUnifiedTopology(simState.workingPins.filter(canCurrentUserSeeEquipPin));
        const out = [], res = [], bf = [], par = [];
        simState.curTopo.nodeStates.forEach((cur, id) => {
            const base = simState.baseTopo.nodeStates.get(id), pin = simState.curTopo.pinMap.get(id);
            if (!base || !pin || cur.isStandalonePin || (base.isUnmonitored && cur.isUnmonitored)) return;
            const isTap = isPinTTap(pin, simState.workingPins);
            if (cur.isParallel) par.push({ id, name: pin.name, isTTap: isTap, detail: cur.conductingSources.map(s => s.name).join(' + ') });
            if (base.energized && !cur.energized) out.push({ id, name: pin.name, isTTap: isTap, detail: base.primarySource?.name || 'ไฟดับ' });
            else if (!base.energized && cur.energized) res.push({ id, name: pin.name, isTTap: isTap, detail: cur.primarySource?.fullTitle || 'มีไฟ' });
            else if (base.energized && cur.energized && ((base.primarySource?.breakerId !== cur.primarySource?.breakerId) || (!base.isBackfeed && cur.isBackfeed))) bf.push({ id, name: pin.name, isTTap: isTap, detail: `${base.primarySource?.name || '-'} ➔ ${cur.primarySource?.fullTitle || '-'}` });
        });
        simState.lastDiff = { newlyOutage: out, newlyRestored: res, transferredOrBackfeed: bf, parallelNodes: par };
        return simState.lastDiff;
    }

    function updateSimVisualChrome() {
        const mapEl = document.getElementById('labeledInteractiveMap'), btn = document.getElementById('btnToggleScadaSimMode');
        const anySandboxOn = Boolean(simState.active || isExternalSandboxActive());
        document.body.classList.toggle('scada-sim-active', anySandboxOn);
        if (mapEl) {
            mapEl.classList.toggle('scada-sim-mode-map', anySandboxOn);
            let bdg = document.getElementById('scadaSimFloatingMapBadge');
            if (simState.active && !bdg && mapEl.parentElement) { bdg = document.createElement('div'); bdg.id = 'scadaSimFloatingMapBadge'; bdg.className = 'scada-sim-float-badge scada-sim-live-pill'; bdg.textContent = '🧪 โหมดซ้อมสับ-ปลด (ไม่กระทบผังจริง)'; mapEl.parentElement.appendChild(bdg); }
            else if (!simState.active && bdg) bdg.remove();
        }
        if (btn) {
            btn.style.display = (!isViewerRole() && localStorage.getItem('elec_app_logged_in') === 'true') ? '' : 'none';
            btn.innerHTML = simState.active ? '🟣 ปิดโหมดซ้อม' : '🧪 ซ้อมสับ-ปลด';
            btn.className = simState.active ? 'scada-sim-live-pill bg-purple-500 text-white border border-purple-200 px-3 py-1 rounded-xl text-[11px] font-extrabold shadow-md' : 'bg-purple-800/90 hover:bg-purple-700 text-purple-100 border border-purple-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
        }
    }

    function renderSimToolbarPanel() {
        const tb = document.getElementById('scadaControlToolbar'); if (!tb) return;
        let pnl = document.getElementById('scadaSimDashboardPanel');
        if (!simState.active) { pnl?.remove(); return; }
        if (!pnl) { pnl = document.createElement('div'); pnl.id = 'scadaSimDashboardPanel'; pnl.className = 'pt-2.5 border-t border-purple-500/50 space-y-2 text-xs'; tb.appendChild(pnl); }
        const d = simState.lastDiff || computeSimDiff();
        const outageList = filterSimImpactItems(d.newlyOutage);
        const restoredList = filterSimImpactItems(d.newlyRestored);
        const backfeedList = filterSimImpactItems(d.transferredOrBackfeed);
        const parallelList = filterSimImpactItems(d.parallelNodes);
        const tabMap = { outage: ['🔴 ไฟดับเพิ่ม', outageList], restored: ['🟢 จ่ายไฟคืน', restoredList], backfeed: ['🔄 ไฟย้อน/ย้ายแหล่ง', backfeedList], parallel: ['⚡ ขนาน 2 CB', parallelList] };
        const selTab = simState.expandedImpactTab ? tabMap[simState.expandedImpactTab] : null;
        const detHtml = selTab ? `<div class="p-2 rounded-xl border border-purple-400/40 bg-slate-950/70 space-y-1"><div class="flex justify-between font-bold text-[11px]"><span>${selTab[0]} (${selTab[1].length})</span><button type="button" onclick="toggleSimImpactDetailTab(null)">&times;</button></div><div class="flex flex-wrap gap-1 max-h-20 overflow-y-auto">${selTab[1].length ? selTab[1].slice(0, 24).map(x => `<button type="button" onclick="focusSinglePinOnMap('${escScadaJsAttr(x.id)}')" class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-white">🎯 ${escapeHtmlStr(x.name)} (${escapeHtmlStr(x.detail)})</button>`).join('') : '<span class="text-slate-400 text-[11px]">ไม่มีรายการ</span>'}</div></div>` : '';
        const stHtml = simState.steps.length ? `<div class="flex flex-col gap-1 max-h-24 overflow-y-auto">${simState.steps.map((s, i) => `<div class="flex justify-between bg-slate-900 px-2.5 py-1 rounded-lg border border-purple-500/30 text-[11px]"><span class="truncate"><b class="text-purple-300">#${i + 1}</b> ${escapeHtmlStr(s.actionLabel)} ➔ <b class="text-amber-300">${escapeHtmlStr(s.codeName)}</b></span><button type="button" onclick="focusSinglePinOnMap('${escScadaJsAttr(s.pinId)}')" class="text-[10px] text-sky-300 font-bold">🎯 ดูจุด</button></div>`).join('')}</div>` : '<div class="text-[11px] text-purple-200">👆 แตะสวิตช์หรือเส้นสายไฟบนแผนที่เพื่อเริ่มซ้อมสับ-ปลดได้เลย</div>';
        pnl.innerHTML = `<div class="p-2.5 rounded-xl bg-gradient-to-r from-purple-950/90 via-slate-900 to-indigo-950/90 border border-purple-400/50 space-y-2"><div class="flex flex-wrap justify-between gap-1.5"><div class="flex flex-wrap gap-1"><span class="bg-purple-600 text-white px-2 py-0.5 rounded text-[10px] font-extrabold">🧪 ซ้อม ${simState.steps.length} ขั้น</span><button type="button" onclick="toggleSimImpactDetailTab('outage')" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 border border-rose-400/50 text-rose-200">🔴 ดับเพิ่ม: ${outageList.length}</button><button type="button" onclick="toggleSimImpactDetailTab('restored')" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 border border-emerald-400/50 text-emerald-200">🟢 จ่ายคืน: ${restoredList.length}</button><button type="button" onclick="toggleSimImpactDetailTab('backfeed')" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 border border-indigo-400/50 text-indigo-200">🔄 ไฟย้อน: ${backfeedList.length}</button>${parallelList.length ? `<button type="button" onclick="toggleSimImpactDetailTab('parallel')" class="scada-sim-live-pill px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-500 text-slate-950">⚡ ขนาน 2 CB: ${parallelList.length}</button>` : ''}</div><div class="flex flex-wrap gap-1"><button type="button" onclick="undoScadaSimStep()" ${!simState.steps.length ? 'disabled' : ''} class="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-800 text-slate-200 border border-slate-600 disabled:opacity-40">↩️ ย้อนขั้น</button><button type="button" onclick="resetScadaSimAll()" ${!simState.steps.length ? 'disabled' : ''} class="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-800 text-amber-300 border border-slate-600 disabled:opacity-40">🔄 เริ่มใหม่</button><button type="button" onclick="openScadaSimPlanModal()" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#00B900] text-white">💬 สรุปส่ง LINE (${simState.steps.length})</button>${(canCurrentUserEditScada() && simState.steps.length) ? `<button type="button" onclick="applySimulatedStateToRealGrid()" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-amber-400 text-slate-950">⚡ นำไปใช้จริง</button>` : ''}</div></div>${detHtml}${stHtml}</div>`;
    }

    function getLatestRealPinsSnapshot() {
        const rawDel = typeof Core?.rawStorageGet === 'function'
            ? safeJsonParse(Core.rawStorageGet(STORAGE_KEY_DELETED_LABELS), {})
            : (!simState.active ? safeJsonParse(localStorage.getItem(STORAGE_KEY_DELETED_LABELS), {}) : {});
        deletedLabeledMap = pruneDeletedLabeledMap({ ...deletedLabeledMap, ...(rawDel || {}), ...(simState.cloudDeletedMap || {}) });

        let rawReal = [];
        if (typeof Core?.rawStorageGet === 'function') {
            const parsed = safeJsonParse(Core.rawStorageGet(STORAGE_KEY_LABELS), []);
            if (Array.isArray(parsed)) rawReal = parsed;
        } else if (!simState.active) {
            const parsed = safeJsonParse(localStorage.getItem(STORAGE_KEY_LABELS), []);
            if (Array.isArray(parsed)) rawReal = parsed;
        }

        const combined = simState.active
            ? [...(simState.initialRealPins || []), ...rawReal, ...(simState.cloudSyncedRealPins || [])]
            : rawReal;
        return deduplicateEquipPins(combined);
    }

    function buildSimBasePinsWithSeededDemo(latestRealOpt = null) {
        const realList = Array.isArray(latestRealOpt) ? latestRealOpt : getLatestRealPinsSnapshot();
        const demoList = Array.isArray(simState.seededDemoBasePins) && simState.seededDemoBasePins.length > 0
            ? JSON.parse(JSON.stringify(simState.seededDemoBasePins))
            : [];
        return deduplicateEquipPins([...realList, ...demoList]);
    }

    function syncLiveCloudLotoIntoActiveSim(latestRealOpt = null) {
        if (!simState.active) return;
        const latestReal = Array.isArray(latestRealOpt) ? latestRealOpt : getLatestRealPinsSnapshot();
        const realById = new Map(latestReal.filter(Boolean).map(p => [p.id, p]));
        const baseById = new Map((simState.basePins || []).filter(Boolean).map(p => [p.id, p]));
        const newlyLockedNames = [];
        let changedWorking = false;

        // 1. เพิ่มหมุดจริงที่เพิ่งสร้างใหม่จากหน้างานเข้าชุดซ้อมก่อน (เช่น หมุด DDE ตัดสาย หรือ T-Tap เสมือนที่ระบบสร้างตอนลบหมุด 3-4 ทาง)
        const workingIds = new Set(simState.workingPins.map(p => p?.id).filter(Boolean));
        latestReal.forEach(rPin => {
            if (rPin?.id && !workingIds.has(rPin.id) && !isPinDeletedRecordActive(rPin.id, rPin.updatedAt)) {
                simState.workingPins.push(JSON.parse(JSON.stringify(rPin)));
                workingIds.add(rPin.id);
                changedWorking = true;
            }
        });

        // 2. ลบหมุดจริงที่ถูกลบออกจาก Cloud/หน้างานออกจากชุดซ้อม พร้อมสมานสายไฟไม่ให้ขาดกลางอากาศ (ไม่แตะต้องหมุดชุดสาธิต eqp_voicedemo_)
        const toRemoveIds = [];
        simState.workingPins.forEach(wPin => {
            if (!wPin?.id || String(wPin.id).startsWith('eqp_voicedemo_')) return;
            if (isPinDeletedRecordActive(wPin.id, wPin.updatedAt)) {
                toRemoveIds.push(wPin.id);
            }
        });
        if (toRemoveIds.length > 0) {
            const toRemoveSet = new Set(toRemoveIds);
            const simOffLineTargetsByOwner = new Map();
            simState.steps.forEach(s => {
                if (s && s.eqType === 'LINE' && s.pinId && s.lineToId) {
                    if (!simOffLineTargetsByOwner.has(s.pinId)) simOffLineTargetsByOwner.set(s.pinId, new Map());
                    simOffLineTargetsByOwner.get(s.pinId).set(`${s.lineToId}__${normFd(s.feeder || '')}`, s.toSt === 'O');
                }
            });

            toRemoveIds.forEach(delId => {
                const wParents = simState.workingPins.filter(wPin =>
                    wPin?.id && !toRemoveSet.has(wPin.id) &&
                    Array.isArray(wPin.scadaLines) && wPin.scadaLines.some(l => l && l.to === delId)
                );
                const cloudAlreadyHealedAll = wParents.length > 0 && wParents.every(wPin => {
                    const rPin = realById.get(wPin.id);
                    if (!rPin || !Array.isArray(rPin.scadaLines)) return false;
                    if (rPin.scadaLines.some(l => l && l.to === delId)) return false;
                    const keptCount = wPin.scadaLines.filter(l => l && l.to !== delId).length;
                    return rPin.scadaLines.length > keptCount;
                });

                if (cloudAlreadyHealedAll) {
                    wParents.forEach(wPin => {
                        const rPin = realById.get(wPin.id);
                        const clonedLines = JSON.parse(JSON.stringify(rPin.scadaLines || []))
                            .filter(l => l && l.to && !toRemoveSet.has(l.to));
                        const simLineMap = simOffLineTargetsByOwner.get(wPin.id);
                        if (simLineMap) {
                            clonedLines.forEach(cl => {
                                const k = `${cl.to}__${normFd(cl.fd)}`;
                                if (simLineMap.has(k)) {
                                    if (simLineMap.get(k)) cl.off = 1; else delete cl.off;
                                }
                            });
                        }
                        wPin.scadaLines = clonedLines;
                    });
                } else {
                    healTTapConnectionsInList(simState.workingPins, delId);
                }
                simState.workingPins = simState.workingPins.filter(wPin => wPin?.id && wPin.id !== delId);
                changedWorking = true;
            });

            simState.workingPins.forEach(wPin => {
                if (Array.isArray(wPin?.scadaLines)) {
                    wPin.scadaLines = wPin.scadaLines.filter(l => l && !toRemoveSet.has(l.to));
                }
            });
        }

        // 3. ซิงค์ป้ายล็อก LOTO ทั้งขาแขวนป้ายใหม่และขาปลดป้ายล็อก (รวมกรณี Undo ย้อนสเต็ป)
        simState.workingPins.forEach(wPin => {
            if (!wPin?.id || String(wPin.id).startsWith('eqp_voicedemo_') || !canCurrentUserSeeEquipPin(wPin)) return;
            const rPin = realById.get(wPin.id);
            if (!rPin) return;
            const bPin = baseById.get(wPin.id);
            const rLocked = isPinLotoLocked(rPin);
            const wLocked = isPinLotoLocked(wPin);
            const rReason = rPin.scadaNode?.loto || '';
            const wReason = wPin.scadaNode?.loto || '';

            if (rLocked && (!wLocked || rReason !== wReason)) {
                if (!wPin.scadaNode) wPin.scadaNode = { t: rPin.scadaNode?.t || 'VS', st: 'O', col: getPinSavedColorHex(wPin) };
                wPin.scadaNode.loto = rReason;
                if (rPin.scadaNode?.lotoBy) wPin.scadaNode.lotoBy = rPin.scadaNode.lotoBy; else delete wPin.scadaNode.lotoBy;
                if (rPin.scadaNode?.lotoAt) wPin.scadaNode.lotoAt = rPin.scadaNode.lotoAt; else delete wPin.scadaNode.lotoAt;
                const wasSimSwitched = simState.steps.some(s => s && s.pinId === wPin.id && s.eqType !== 'LINE');
                if (!wasSimSwitched && isSwitchableScadaType(wPin.scadaNode.t) && wPin.scadaNode.st === 'C') {
                    wPin.scadaNode.st = 'O';
                }
                if (!isPinLotoLocked(bPin) || (bPin?.scadaNode?.loto || '') !== rReason) {
                    newlyLockedNames.push(`${wPin.name} (${rReason})`);
                }
                changedWorking = true;
            } else if (!rLocked && wLocked) {
                if (wPin.scadaNode) {
                    delete wPin.scadaNode.loto;
                    delete wPin.scadaNode.lotoBy;
                    delete wPin.scadaNode.lotoAt;
                    changedWorking = true;
                }
            }
        });

        simState.basePins = buildSimBasePinsWithSeededDemo(latestReal);
        simState.baseTopo = null;
        labeledPlaces = simState.workingPins;
        if (changedWorking) {
            scadaDataRevision++;
            syncSimWorkingPinsToSandbox();
            computeSimDiff();
            renderSimToolbarPanel();
            renderLabeledPlacesList(true);
            scheduleUnifiedScadaRefresh();
            if (newlyLockedNames.length > 0) {
                showToast(`🔒 แจ้งเตือนด่วน: หน้างานแขวนป้าย LOTO ใหม่ที่ ${newlyLockedNames.join(', ')}`);
            }
        }
    }

    function findRealLotoConflictsForSim(latestRealList) {
        const realById = new Map((latestRealList || []).filter(Boolean).map(p => [p.id, p]));
        const simById = new Map((simState.workingPins || []).filter(Boolean).map(p => [p.id, p]));
        const simSwitchedIds = new Set(simState.steps.filter(s => s && s.eqType !== 'LINE').map(s => s.pinId));
        const conflicts = [];
        simSwitchedIds.forEach(pid => {
            const rPin = realById.get(pid);
            const sPin = simById.get(pid);
            if (rPin && isPinLotoLocked(rPin) && sPin?.scadaNode?.st === 'C') {
                conflicts.push(rPin);
            }
        });
        return conflicts;
    }

    // เมื่อกดปิดโหมดซ้อม จะเก็บรักษาป้ายล็อก LOTO และการเปลี่ยนแปลงผังจริงที่ซิงค์เข้ามาระหว่างซ้อมไว้ครบ 100%
    function toggleScadaSimMode(forceState, silent = false, allowReadOnlyPreview = false) {
        const next = typeof forceState === 'boolean' ? forceState : !simState.active;
        if (next && localStorage.getItem('elec_app_logged_in') !== 'true') return !silent && showToast(VIEWER_LOCK_MSG);
        if (next && isViewerRole() && !allowReadOnlyPreview) return !silent && showToast(VIEWER_LOCK_MSG);
        if (next && isExternalSandboxActive()) {
            if (!silent) showToast('🧪 ระบบวิเคราะห์แผนสับพ่วงกำลังจำลองผังอยู่ กรุณาปิดโหมดวิเคราะห์สับพ่วงก่อน');
            return;
        }
        if (next === simState.active) return;
        cancelActiveScadaDrag(); currentlyOpenEdgePopup = null;
        if (next) {
            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (cutDdeState.active) toggleScadaCutDdeMode(false);
            if (moveState.active) toggleScadaWireMoveMode(false);
            if (pinMoveState.active) toggleScadaPinMoveMode(false);
            simState.cloudSyncedRealPins = null;
            simState.cloudDeletedMap = null;
            simState.seededDemoBasePins = null;
            deletedLabeledMap = pruneDeletedLabeledMap(safeJsonParse(typeof Core?.rawStorageGet === 'function' ? Core.rawStorageGet(STORAGE_KEY_DELETED_LABELS) : localStorage.getItem(STORAGE_KEY_DELETED_LABELS), {}));
            const rawReal = safeJsonParse(typeof Core?.rawStorageGet === 'function' ? Core.rawStorageGet(STORAGE_KEY_LABELS) : localStorage.getItem(STORAGE_KEY_LABELS), []);
            simState.initialRealPins = deduplicateEquipPins(Array.isArray(rawReal) ? rawReal : []);
            simState.basePins = JSON.parse(JSON.stringify(simState.initialRealPins));
            simState.workingPins = JSON.parse(JSON.stringify(simState.basePins));
            simState.steps = []; simState.baseTopo = null; simState.expandedImpactTab = null; simState.active = true;
            Core?.enterSimSandbox?.(simState.workingPins); resetMapFiltersForScadaAction(); computeSimDiff();
            if (!silent) showToast('🧪 เปิดโหมดซ้อมสับ-ปลดแล้ว (ไม่กระทบผังจริงบน Cloud)');
        } else {
            const hadCloudUpdatesDuringSim = Boolean(simState.cloudSyncedRealPins || simState.cloudDeletedMap);
            const latestRealPins = hadCloudUpdatesDuringSim ? getLatestRealPinsSnapshot() : null;
            simState.active = false; simState.steps = [];
            simState.initialRealPins = []; simState.seededDemoBasePins = null;
            simState.basePins = []; simState.workingPins = [];
            simState.baseTopo = null; simState.curTopo = null; simState.lastDiff = null;
            simState.cloudSyncedRealPins = null; simState.cloudDeletedMap = null;
            if (hadCloudUpdatesDuringSim && Array.isArray(latestRealPins)) {
                labeledPlaces = latestRealPins;
                Core?.exitSimSandbox?.(latestRealPins);
                safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
                safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(latestRealPins));
            } else {
                Core?.exitSimSandbox?.(null);
                loadStoredLabeledPlaces();
            }
            markStorageRefsSynced();
            closeScadaSimPlanModal();
            if (!silent) showToast('🔄 ปิดโหมดซ้อมและคืนค่าผังวงจรจริงล่าสุดแล้ว');
        }
        leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        updateSimVisualChrome(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
    }

    function simulateSwitchStateChange(pinId, nextSt) {
        if (!simState.active) return;
        const tg = simState.workingPins.find(p => p?.id === pinId); if (!tg) return;
        if (!isSwitchableScadaType(tg.scadaNode?.t)) return showToast('⚠️ หมุดทั่วไป/T-Tap/หม้อแปลง ไม่ใช่สวิตช์สับ-ปลด');
        if (nextSt === 'C' && isPinLotoLocked(tg)) {
            const nd = tg.scadaNode || {};
            return showCustomAlert(`⛔ อุปกรณ์ "${tg.name}" ติดป้ายล็อกห้ามสับไฟ (LOTO):\n"${nd.loto}"\n(ผู้แขวนป้าย: ${nd.lotoBy || '-'})\n\nระบบบล็อกการซ้อมสับไฟเข้าจุดที่ติดป้ายล็อกเพื่อความปลอดภัย`, '🔒 ติดป้ายล็อกห้ามสับ (LOTO)');
        }
        const eqT = tg.scadaNode.t, prev = tg.scadaNode.st || 'C', warn = tg.scadaNode.lk || '';
        if (prev === nextSt) return leafletMap?.closePopup();
        const preN = (simState.curTopo || computeSimDiff(), simState.curTopo?.nodeStates?.get(pinId));
        const actLbl = nextSt === 'C' ? '🟢 สับจ่ายไฟ (CLOSE)' : (nextSt === 'O' ? '⚪ ปลดสวิตช์ (OPEN)' : '🔴 จำลองทริป (TRIP)');
        const applyStep = () => {
            leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
            const snap = JSON.stringify(simState.workingPins);
            tg.scadaNode.st = nextSt; syncSimWorkingPinsToSandbox();
            simState.steps.push({ pinId: tg.id, codeName: tg.name, scadaId: tg.scadaNode.id || '', feeder: tg.scadaNode.fd || '', eqType: eqT, nextSt, actionLabel: actLbl, interlockNote: warn, tieNote: (nextSt === 'C' && preN?.isTieTwoSources) ? `สับขนาน ${preN.terminalSources.map(s => s.name).join(' ↔ ')}` : '', lat: tg.lat, lon: tg.lon, snapshotBefore: snap });
            computeSimDiff(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
            if (nextSt === 'O' || nextSt === 'F') {
                window.__peaGridSafetyOnSwitchChanged?.(pinId, nextSt, 'sim');
            }
        };
        const promptMsg = buildSwitchWarningPrompt(tg.name, eqT, warn, nextSt, preN, pinId);
        if (promptMsg) showCustomConfirm(promptMsg, applyStep, '🧪 ตรวจสอบเงื่อนไขก่อนซ้อมสับ-ปลด'); else applyStep();
    }

    function simulateEdgePowerToggle(fId, eIdx) {
        if (!simState.active) return;
        const fP = simState.workingPins.find(p => p?.id === fId), eg = fP?.scadaLines?.[eIdx]; if (!eg) return;
        const tP = simState.workingPins.find(p => p?.id === eg.to), snap = JSON.stringify(simState.workingPins);
        currentlyOpenEdgePopup = null; leafletMap?.closePopup(); restoreMapFloatingUiIfNoPopup();
        eg.off = eg.off ? 0 : 1; syncSimWorkingPinsToSandbox();
        simState.steps.push({ pinId: fP.id, codeName: `สายช่วง ${fP.name} ➔ ${tP ? tP.name : ''}`, scadaId: '', feeder: eg.fd || '', eqType: 'LINE', actionLabel: eg.off ? '🔌 จำลองปลดสายไฟ' : '⚡ จำลองต่อสายคืน', interlockNote: '', tieNote: '', lat: fP.lat, lon: fP.lon, snapshotBefore: snap });
        computeSimDiff(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
    }
    function undoScadaSimStep() {
        if (!simState.active || !simState.steps.length) return;
        simState.workingPins = JSON.parse(simState.steps.pop().snapshotBefore);
        syncLiveCloudLotoIntoActiveSim();
        syncSimWorkingPinsToSandbox(); computeSimDiff(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
    }
    function resetScadaSimAll() {
        if (!simState.active) return;
        simState.basePins = buildSimBasePinsWithSeededDemo();
        simState.baseTopo = null;
        simState.workingPins = JSON.parse(JSON.stringify(simState.basePins));
        simState.steps = [];
        labeledPlaces = simState.workingPins;
        syncSimWorkingPinsToSandbox(); computeSimDiff(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
    }
    function toggleSimImpactDetailTab(k) { simState.expandedImpactTab = simState.expandedImpactTab === k ? null : k; renderSimToolbarPanel(); }

    function seedScadaDemoTopologyInSim(demoPins) {
        if (!simState.active || !Array.isArray(demoPins) || demoPins.length === 0) return false;
        const cleanDemo = deduplicateEquipPins(JSON.parse(JSON.stringify(demoPins)));
        if (!cleanDemo.length) return false;
        if (!Array.isArray(simState.seededDemoBasePins)) simState.seededDemoBasePins = [];
        const existingWorkIds = new Set(simState.workingPins.map(p => p?.id).filter(Boolean));
        const existingBaseIds = new Set(simState.basePins.map(p => p?.id).filter(Boolean));
        const existingSeedIds = new Set(simState.seededDemoBasePins.map(p => p?.id).filter(Boolean));
        let added = 0;
        cleanDemo.forEach(dp => {
            if (!dp?.id) return;
            if (!existingSeedIds.has(dp.id)) {
                simState.seededDemoBasePins.push(JSON.parse(JSON.stringify(dp)));
                existingSeedIds.add(dp.id);
            }
            if (!existingBaseIds.has(dp.id)) {
                simState.basePins.push(JSON.parse(JSON.stringify(dp)));
                existingBaseIds.add(dp.id);
            }
            if (!existingWorkIds.has(dp.id)) {
                simState.workingPins.push(JSON.parse(JSON.stringify(dp)));
                existingWorkIds.add(dp.id);
                added++;
            }
        });
        if (!added) return false;
        labeledPlaces = simState.workingPins;
        simState.baseTopo = null;
        syncSimWorkingPinsToSandbox();
        computeSimDiff(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
        return true;
    }

    function applySimulatedStateToRealGrid() {
        if (!simState.active || !canCurrentUserEditScada() || !simState.steps.length) return;
        const realSteps = simState.steps.filter(s => s && !String(s.pinId || '').startsWith('eqp_voicedemo_'));
        if (!realSteps.length) {
            return showToast('🧪 อุปกรณ์ชุดสาธิตจำลองใช้สำหรับซ้อมพรีเซนต์เท่านั้น ไม่เขียนทับผังจริง');
        }

        const alertLotoConflict = (conflicts, latestReal) => {
            syncLiveCloudLotoIntoActiveSim(latestReal);
            const detailLines = conflicts.map((rp, idx) => {
                const nd = rp.scadaNode || {};
                return `${idx + 1}) ${rp.name}: "${nd.loto}"\n   👷 ผู้แขวนป้าย: ${nd.lotoBy || '-'} (${nd.lotoAt || '-'})`;
            }).join('\n');
            showCustomAlert(
                `⛔ บล็อกการนำไปใช้จริง! พบป้ายล็อกห้ามสับไฟ (LOTO) ล่าสุดจากหน้างาน:\n\n${detailLines}\n\nระบบได้อัปเดตสัญลักษณ์ 🔒 ลงบนแผนที่ซ้อมแล้ว กรุณากด "↩️ ย้อนขั้น" หรือเปลี่ยนจุดดังกล่าวเป็น "⚪ ซ้อมปลด" ก่อนนำไปใช้จริง`,
                '🔒 ป้องกันการสับไฟทับป้ายล็อก (LOTO)'
            );
        };

        const preCheckRealList = getLatestRealPinsSnapshot();
        const preConflicts = findRealLotoConflictsForSim(preCheckRealList);
        if (preConflicts.length > 0) return alertLotoConflict(preConflicts, preCheckRealList);

        showCustomConfirm(`ยืนยันนำสถานะที่ซ้อมไว้ (${realSteps.length} ขั้นตอน) ไปอัปเดตลง "ผังวงจรจริง" และซิงค์ Cloud ทันทีหรือไม่?`, async () => {
            const freshRealList = getLatestRealPinsSnapshot();
            const postConflicts = findRealLotoConflictsForSim(freshRealList);
            if (postConflicts.length > 0) return alertLotoConflict(postConflicts, freshRealList);

            const curUser = formatTechDisplayName((localStorage.getItem('elec_app_current_user') || 'ผู้ใช้งาน').trim());
            const nowStr = formatScadaNowStampTh();
            const simSwitchedIds = new Set(realSteps.filter(s => s && s.eqType !== 'LINE').map(s => s.pinId));
            const simLineOwnerIds = new Set(realSteps.filter(s => s && s.eqType === 'LINE').map(s => s.pinId));
            const nonDemoWorking = simState.workingPins.filter(p => p && !String(p.id || '').startsWith('eqp_voicedemo_'));
            const simById = new Map(nonDemoWorking.map(p => [p.id, p]));
            const baseRealList = freshRealList.length ? freshRealList : nonDemoWorking;
            const touchedGroups = new Set();

            const mergedPins = deduplicateEquipPins(baseRealList.map(realPin => {
                if (!realPin || (!simSwitchedIds.has(realPin.id) && !simLineOwnerIds.has(realPin.id))) return compactEquipPinForStorage(realPin);
                const simPin = simById.get(realPin.id); if (!simPin) return compactEquipPinForStorage(realPin);
                const copy = JSON.parse(JSON.stringify(realPin));
                let pinActuallyChanged = false;

                if (simSwitchedIds.has(realPin.id) && simPin.scadaNode) {
                    if (!copy.scadaNode) {
                        copy.scadaNode = JSON.parse(JSON.stringify(simPin.scadaNode));
                        pinActuallyChanged = true;
                    }
                    let targetSt = simPin.scadaNode.st || 'C';
                    if (isPinLotoLocked(realPin) && targetSt === 'C') targetSt = 'O';
                    if (copy.scadaNode.st !== targetSt) {
                        copy.scadaNode.st = targetSt;
                        copy.scadaNode.swBy = curUser;
                        copy.scadaNode.swAt = nowStr;
                        pinActuallyChanged = true;
                    }
                    if (isPinLotoLocked(realPin)) {
                        copy.scadaNode.loto = realPin.scadaNode.loto;
                        if (realPin.scadaNode.lotoBy) copy.scadaNode.lotoBy = realPin.scadaNode.lotoBy;
                        if (realPin.scadaNode.lotoAt) copy.scadaNode.lotoAt = realPin.scadaNode.lotoAt;
                    }
                }

                if (simLineOwnerIds.has(realPin.id) && Array.isArray(copy.scadaLines) && Array.isArray(simPin.scadaLines)) {
                    const usedSimEdgeIndices = new Set();
                    copy.scadaLines.forEach((rEdge, idx) => {
                        if (!rEdge) return;
                        const rFd = normFd(rEdge.fd), rSide = rEdge.side || 0;
                        let sIdx = -1;
                        if (!usedSimEdgeIndices.has(idx) && simPin.scadaLines[idx]?.to === rEdge.to && normFd(simPin.scadaLines[idx]?.fd) === rFd && (simPin.scadaLines[idx]?.side || 0) === rSide) {
                            sIdx = idx;
                        } else {
                            sIdx = simPin.scadaLines.findIndex((l, candIdx) => !usedSimEdgeIndices.has(candIdx) && l && l.to === rEdge.to && normFd(l.fd) === rFd && (l.side || 0) === rSide);
                            if (sIdx < 0) sIdx = simPin.scadaLines.findIndex((l, candIdx) => !usedSimEdgeIndices.has(candIdx) && l && l.to === rEdge.to && normFd(l.fd) === rFd);
                        }
                        if (sIdx < 0) return;
                        usedSimEdgeIndices.add(sIdx);
                        const sEdge = simPin.scadaLines[sIdx];
                        const prevOff = Boolean(rEdge.off), nextOff = Boolean(sEdge?.off);
                        if (prevOff !== nextOff) {
                            if (nextOff) rEdge.off = 1; else delete rEdge.off;
                            pinActuallyChanged = true;
                        }
                    });
                }

                if (!pinActuallyChanged) return compactEquipPinForStorage(realPin);
                touchedGroups.add(getPinOwnerGroup(copy));
                copy.updatedAt = nextPinUpdatedIso(copy, 200);
                return compactEquipPinForStorage(copy);
            }).filter(Boolean));

            Core?.unlockCloudWrite?.(25000);
            simState.active = false; simState.steps = [];
            simState.initialRealPins = []; simState.seededDemoBasePins = null;
            simState.basePins = []; simState.workingPins = [];
            simState.baseTopo = null; simState.curTopo = null; simState.lastDiff = null;
            simState.cloudSyncedRealPins = null; simState.cloudDeletedMap = null;
            labeledPlaces = mergedPins;
            Core?.exitSimSandbox?.(mergedPins);
            safeLocalStorageSet(STORAGE_KEY_DELETED_LABELS, JSON.stringify(deletedLabeledMap));
            safeLocalStorageSet(STORAGE_KEY_LABELS, JSON.stringify(mergedPins));
            markStorageRefsSynced();
            updateSimVisualChrome(); renderSimToolbarPanel(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); restoreMapFloatingUiIfNoPopup();
            if (touchedGroups.size > 0) {
                await syncEquipChangesToCloud(touchedGroups);
            }
            showToast('✅ อัปเดตผลซ้อมลงผังวงจรจริงเรียบร้อยแล้ว!');
        }, '⚡ ยืนยันนำผลซ้อมไปใช้จริง');
    }

    function buildSimPlanText() {
        const scopeText = getActiveEquipScopeLabel();
        const title = document.getElementById('scadaSimPlanTitleInput')?.value.trim() || `แผนสับ-ปลดสวิตช์ (${scopeText})`;
        const incGps = document.getElementById('scadaSimIncludeGpsChk')?.checked, incImp = document.getElementById('scadaSimIncludeImpactChk')?.checked;
        const todayThaiStr = formatThaiDateShort(getTodayLocalIso());
        const realMap = new Map(getLatestRealPinsSnapshot().map(p => [p.id, p]));
        const lines = [`📋 ${title}`, `🏢 พื้นที่: ${scopeText} • 📅 ${todayThaiStr}`, '━━━━━━━━━━━━━━━━━━'];
        if (!simState.steps.length) lines.push('(ยังไม่ได้กดจำลองสับ-ปลดสวิตช์)');
        simState.steps.forEach((s, i) => {
            lines.push(`${i + 1}. ${s.actionLabel}`, `   ➔ ${s.codeName}${s.scadaId ? ` [ID ${s.scadaId}]` : ''}${s.feeder ? ` (วงจร ${s.feeder})` : ''}`);
            const rPin = realMap.get(s.pinId);
            if (s.nextSt === 'C' && rPin && isPinLotoLocked(rPin)) lines.push(`   🔒 [ห้ามสับเด็ดขาด! ติดป้าย LOTO: "${rPin.scadaNode.loto}"]`);
            if (s.tieNote) lines.push(`   ⚡ ${s.tieNote}`);
            if (s.interlockNote) lines.push(`   ⚠️ ข้อควรระวัง: ${s.interlockNote}`);
            if (incGps && s.lat && s.lon) lines.push(`   📍 https://www.google.com/maps?q=${Number(s.lat).toFixed(6)},${Number(s.lon).toFixed(6)}`);
        });
        if (incImp && simState.lastDiff) {
            const d = simState.lastDiff;
            lines.push('━━━━━━━━━━━━━━━━━━', '📊 สรุปผลกระทบผังไฟหลังซ้อม:', `• 🔴 ไฟดับเพิ่ม: ${filterSimImpactItems(d.newlyOutage).length} จุด`, `• 🟢 จ่ายไฟคืน: ${filterSimImpactItems(d.newlyRestored).length} จุด`, `• 🔄 ไฟย้อน/ย้ายแหล่ง: ${filterSimImpactItems(d.transferredOrBackfeed).length} จุด`);
        }
        return lines.join('\n');
    }
    function openScadaSimPlanModal() { if (!simState.active) return; computeSimDiff(); rebuildScadaSimPlanText(); document.getElementById('scadaSimPlanModal')?.classList.remove('hidden'); }
    function closeScadaSimPlanModal() { document.getElementById('scadaSimPlanModal')?.classList.add('hidden'); }
    function rebuildScadaSimPlanText() { const el = document.getElementById('scadaSimPlanPreviewText'); if (el) el.value = buildSimPlanText(); }
    function copyScadaSimPlanToClipboard() { copyTechText(document.getElementById('scadaSimPlanPreviewText')?.value || buildSimPlanText(), '📋 คัดลอกแผนสับ-ปลดแล้ว!'); }
    function shareScadaSimPlanToLine() { const t = document.getElementById('scadaSimPlanPreviewText')?.value || buildSimPlanText(); copyTechText(t, '💬 กำลังเปิดแอป LINE...'); openScadaLineShareSafe(t); }

    window.__onScadaRoleUpdated = () => {
        if (localStorage.getItem('elec_app_logged_in') !== 'true') {
            cancelActiveScadaDrag();
            if (simState.active) toggleScadaSimMode(false, true);
            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (cutDdeState.active) toggleScadaCutDdeMode(false);
            if (moveState.active) toggleScadaWireMoveMode(false);
            if (pinMoveState.active) toggleScadaPinMoveMode(false);
            if (isMapFullscreen) toggleMapFullscreenMode();
            clearScadaMapCoordSearch(false);
            clearLocalMapRouteOnly();
            invalidateLoadedStorageCache();
            labeledPlaces = [];
            cachedTopology = null;
            topoMemoMap.clear();
            renderedEdgePathsMap.clear();
            cachedUnderPolylinesPx = [];
            lastRenderedMarkersSig = '';
            lastRenderedLinesSig = '';
            currentlyOpenPopupPinId = null;
            currentlyOpenEdgePopup = null;
            lazyScrollObserver?.disconnect();
            lazyCardsQueue = [];
            lazyTotalCount = 0;
            lazyMountedCount = 0;
            leafletMap?.closePopup();
            markersLayer?.clearLayers();
            unifiedLinesLayer?.clearLayers();
            grabLinesLayer?.clearLayers();
            gripsLayer?.clearLayers();
            drawPreviewLayer?.clearLayers();
            jumperPreviewLayer?.clearLayers();
            liveDragLayer?.clearLayers();
            pinMovePreviewLayer?.clearLayers();
            pinSelectionLayer?.clearLayers();
            lodPinPool.clear();
            markerMapById = {};
            const cardsEl = document.getElementById('labeledPlacesCardsContainer');
            if (cardsEl) cardsEl.innerHTML = '';
            const sumEl = document.getElementById('labeledListSummaryText');
            if (sumEl) sumEl.textContent = '';
            const cntBadge = document.getElementById('mapTabPinCountBadge');
            if (cntBadge) cntBadge.textContent = '0';
            const statsBadge = document.getElementById('scadaBreakerLiveStatsBadge');
            if (statsBadge) { statsBadge.__lastHtml = ''; statsBadge.innerHTML = ''; }
            ['equipPinModal', 'deletedEquipAuditModal', 'clearEquipPasswordModal', 'scadaNodeConfigModal', 'scadaColorPaletteModal', 'scadaSimPlanModal', 'scadaLotoPromptModal', 'peaScadaEngAuditModal', 'peaLinePatrolModal', 'peaShiftHandoverModal'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
            return;
        }
        if (!canCurrentUserEditScada()) {
            if (scadaSettings.drawActive) toggleScadaDrawMode(false);
            if (cutDdeState.active) toggleScadaCutDdeMode(false);
            if (moveState.active) toggleScadaWireMoveMode(false);
            if (pinMoveState.active) toggleScadaPinMoveMode(false);
        }
        renderScadaAdminBranchBar();
        updateToolbarToggleButtonsUI(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); resumeActiveEquipMapNavIfNeeded(false);
    };

    window.__onTechGpsUpdated = () => {
        updateMyGpsMarkerOnLeaflet();
        if (!window.isGpsTrackingEnabled) {
            if (mapNavWatchId !== null && navigator.geolocation) { navigator.geolocation.clearWatch(mapNavWatchId); mapNavWatchId = null; }
            routeLineLayer?.clearLayers();
        } else if (activeMapNav) {
            startMapNavRealtimeWatch();
            if (window.lastKnownTechCoords && routeLineLayer && routeLineLayer.getLayers().length === 0) drawAndRefreshRouteToLabeledPin(window.lastKnownTechCoords, { lat: activeMapNav.destLat, lon: activeMapNav.destLon }, false);
        }
    };

    window.__onScadaPinsSynced = () => {
        if (simState.active) { syncLiveCloudLotoIntoActiveSim(); return; }
        if (isExternalSandboxActive()) { updateSimVisualChrome(); renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); return; }
        if (flushDeferredCloudRegIfIdle()) return;
        if (!hasUnsavedStorageChanges()) return;
        if (activeDragCleanupFn) pendingRefreshAfterDrag = true;
        else { renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); }
    };

    Core?.onRealtimeChange?.(keys => {
        if (!Array.isArray(keys)) return;
        if (keys.includes('elec_app_current_group') || keys.includes('elec_user_accounts') || keys.includes('elec_app_current_role')) {
            renderScadaAdminBranchBar();
            updateToolbarToggleButtonsUI();
            if (!simState.active) {
                renderLabeledPlacesList(true);
                scheduleUnifiedScadaRefresh();
            }
        }
        if (keys.some(k => k.includes('labeled') || k.includes('audit'))) {
            if (simState.active) syncLiveCloudLotoIntoActiveSim();
            else if (isExternalSandboxActive()) {
                updateSimVisualChrome();
                renderLabeledPlacesList(true);
                scheduleUnifiedScadaRefresh();
            } else {
                updateSimVisualChrome();
                if (flushDeferredCloudRegIfIdle()) return;
                if (hasUnsavedStorageChanges()) {
                    if (activeDragCleanupFn) pendingRefreshAfterDrag = true;
                    else { renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh(); }
                }
            }
        }
        if (activeMapNav && keys.some(k => k.includes('equip_nav') || k === 'elec_tech_locations_map')) {
            if (typeof window.getActiveEquipmentNavItems === 'function') {
                const curUser = (localStorage.getItem('elec_app_current_user') || '').trim();
                const stillActive = window.getActiveEquipmentNavItems().some(it => it && isSameTechPerson(it.techName, curUser));
                if (!stillActive) clearLocalMapRouteOnly();
            }
        }
    });

    function isHighPrioritySystemDialogOpen() {
        return ['customAlertModal', 'customConfirmModal', 'customPromptModal'].some(id => {
            const el = document.getElementById(id);
            return Boolean(el && !el.classList.contains('hidden'));
        });
    }

    function isAnyScadaOrSystemModalOpen() {
        if (isHighPrioritySystemDialogOpen()) return true;
        return ['scadaLotoPromptModal', 'scadaColorPaletteModal', 'scadaSimPlanModal', 'scadaNodeConfigModal', 'equipPinModal', 'deletedEquipAuditModal', 'clearEquipPasswordModal', 'peaGridSafetyModal', 'peaCriticalImpactAlertModal', 'peaKytModal', 'peaScadaEngAuditModal', 'peaLinePatrolModal', 'peaShiftHandoverModal'].some(id => {
            const el = document.getElementById(id);
            return Boolean(el && !el.classList.contains('hidden'));
        });
    }

    document.addEventListener('visibilitychange', () => { if (!document.hidden && localStorage.getItem('elec_app_logged_in') === 'true') resumeActiveEquipMapNavIfNeeded(false); });
    document.addEventListener('click', e => { const b = document.getElementById('searchEquipAutocompleteBox'); if (b && !b.contains(e.target)) hideSearchEquipDropdown(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            if (isHighPrioritySystemDialogOpen()) return;
            if (document.querySelector('#peaCriticalImpactAlertModal:not(.hidden), #peaGridSafetyModal:not(.hidden), #peaKytModal:not(.hidden), #peaSafetyMapPickBanner, #peaScadaEngAuditModal:not(.hidden), #peaLinePatrolModal:not(.hidden), #peaShiftHandoverModal:not(.hidden), #peaPatrolMapPickBanner')) return;
            for (const [mId, fn] of [['scadaLotoPromptModal', closeLotoPromptModal], ['scadaColorPaletteModal', closeScadaColorPaletteModal], ['scadaSimPlanModal', closeScadaSimPlanModal], ['scadaNodeConfigModal', closeScadaNodeModal], ['equipPinModal', closeEquipPinModal], ['deletedEquipAuditModal', closeDeletedEquipAuditModal], ['clearEquipPasswordModal', closeClearEquipModal]]) {
                const mEl = document.getElementById(mId);
                if (mEl && !mEl.classList.contains('hidden')) return fn();
            }
            if (scadaSettings.drawActive) return toggleScadaDrawMode(false);
            if (cutDdeState.active) return toggleScadaCutDdeMode(false);
            if (moveState.active) return toggleScadaWireMoveMode(false);
            if (pinMoveState.active) return toggleScadaPinMoveMode(false);
            if (isMapFullscreen) return toggleMapFullscreenMode();
            return;
        }
        if (e.target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target?.tagName || '').toUpperCase())) return;
        if (isAnyScadaOrSystemModalOpen()) return;
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            if (simState.active) undoScadaSimStep(); else if (scadaSettings.drawActive) undoScadaDrawOnePoint(); else if (moveState.active) undoScadaWireMove(); else if (pinMoveState.active) undoScadaPinMove();
        } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) && scadaSettings.drawActive) { e.preventDefault(); redoScadaDrawOnePoint(); }
    });

    Object.assign(window, {
        computeUnifiedTopology, onScadaAdminBranchChange,
        openDeletedEquipAuditModal, closeDeletedEquipAuditModal, restoreDeletedPinFromAudit, clearDeletedEquipAuditLogs,
        selectEquipPinColorFilter, switchTechMainTab, onSearchEquipInputChange, onSearchEquipKeyDown, clearSearchEquipInput, selectSearchEquipSuggestion,
        searchCoordOnScadaMap, clearScadaMapCoordSearch, onScadaMapCoordSearchKeyDown, onScadaMapCoordSearchPaste, copyScadaSearchedCoord, openEquipPinModalFromCoordSearch,
        copyEquipPinToClipboard, shareEquipPinToLine, copyActiveNavPinToClipboard, shareActiveNavPinToLine,
        selectModalPinColor, quickChangeSinglePinColor, bulkChangeAllPinsColor, openEquipPinModal, closeEquipPinModal, fillEquipCurrentGps, saveEquipPinModal,
        deleteEquipPinFromModal, deleteSingleLabeledPin, openClearEquipModal, closeClearEquipModal, confirmClearAllEquipPins,
        exportLabeledPinsToJson, exportLabeledPinsToExcel, handleImportLabeledFile,
        startLabeledPlaceNavigation, openExternalGoogleMapsForActiveNav, zoomToActiveNavRoute, stopLabeledPlaceNavigation,
        toggleShowAllPinNames, toggleMapFullscreenMode, toggleScadaSmartLodMode, centerMapOnMyGps, fitAllLabeledPinsOnMap, focusSinglePinOnMap, focusMapOnSearchMatch, appendNextEquipCardsBatch, renderLabeledPlacesList,
        onScadaActiveFeederInput, onScadaActiveCableChange, onScadaActiveSpecInput, onScadaActivePhaseChange, onScadaActiveStyleChange, onScadaRouteModeChange, onScadaSideOffsetChange, setScadaDrawColor, onScadaLineWeightChange, onScadaFeederFilterChange, toggleScadaLinesVisibility, toggleScadaAutoJumperMode, toggleScadaAntiOverlapMode,
        toggleScadaDrawMode, toggleScadaCutDdeMode, resetScadaDrawSource, startDrawFromPopupPin, undoScadaDrawOnePoint, redoScadaDrawOnePoint,
        createTTapOnScadaEdge, createDdeCutOnScadaEdge, quickDeleteTTapFromPopup, toggleScadaEdgePower, toggleScadaEdgeUgStyle, cycleScadaEdgeSide, straightenScadaEdge, cycleScadaEdgeJumpLayer, flipScadaEdgeJumpDir, setScadaEdgePhase, applyScadaLateralBranchPhase, setScadaEdgeCable, applyScadaLateralBranchCable, deleteScadaEdge,
        toggleScadaWireMoveMode, setScadaWireMoveSubMode, toggleScadaWireOrthoSnap, startInteractiveWireMove, undoScadaWireMove, straightenSelectedWire,
        toggleScadaPinMoveMode, startSinglePinMoveFromPopup, togglePinMoveWireSnap, togglePinMoveTapToPlace, openSelectedPinModalFromMoveBar, undoScadaPinMove,
        togglePinLotoLock, quickSwitchScadaState, sendEquipToMainFaultForm, selectScadaModalSwatch, autoDetectScadaFieldsFromTitle, openScadaNodeModal, closeScadaNodeModal, saveScadaNodeModal, resetScadaNodeToDefaultPin,
        setScadaEdgeRecolorScopeV3, openScadaColorPaletteModal, closeScadaColorPaletteModal, onScadaWheelColorInput, onScadaHexTextInput, pickScadaPresetHex, clearScadaRecentColors, confirmScadaPaletteSelection,
        toggleScadaSimMode, simulateSwitchStateChange, simulateEdgePowerToggle, undoScadaSimStep, resetScadaSimAll, toggleSimImpactDetailTab, seedScadaDemoTopologyInSim, applySimulatedStateToRealGrid,
        openScadaSimPlanModal, closeScadaSimPlanModal, rebuildScadaSimPlanText, copyScadaSimPlanToClipboard, shareScadaSimPlanToLine,
        setScadaToolbarCategory, toggleScadaToolbarCollapsed, organizeScadaToolbarCategories,
        toggleScadaWatchlistTxOnlyFilter, focusScadaPinById, getScadaPinTxLoadInsight
    });

    window.__peaScadaGetRenderedEdgesSnapshot = () => {
        const list = [];
        const activeTopo = scadaSettings.showLines
            ? (cachedTopology || computeUnifiedTopology(labeledPlaces.filter(canCurrentUserSeeEquipPin)))
            : null;
        if (scadaSettings.showLines && activeTopo?.edgesList?.length) {
            activeTopo.edgesList.forEach(entry => {
                const eState = activeTopo.edgeStates?.get(entry.edgeKey);
                if (scadaSettings.feederFilter !== 'ALL' && normFd(entry.edge?.fd) !== normFd(scadaSettings.feederFilter) && normFd(eState?.primarySource?.feeder) !== normFd(scadaSettings.feederFilter)) {
                    return;
                }
                const pts = renderedEdgePathsMap.get(entry.edgeKey)
                    || (entry.fromPin && entry.toPin
                        ? [[Number(entry.fromPin.lat), Number(entry.fromPin.lon)], ...(entry.edge?.w || []), [Number(entry.toPin.lat), Number(entry.toPin.lon)]]
                        : null);
                if (!pts || pts.length < 2) return;
                list.push({
                    rawEdgeKey: entry.edgeKey,
                    fromId: entry.fromId,
                    toId: entry.toId,
                    edgeIdx: entry.edgeIdx,
                    fd: normFd(entry.edge?.fd) || normFd(eState?.primarySource?.feeder) || '',
                    liveFeeder: normFd(eState?.primarySource?.feeder) || '',
                    off: Boolean(entry.off),
                    energized: Boolean(eState?.energized),
                    pts
                });
            });
        }
        return {
            feederFilter: scadaSettings.feederFilter || 'ALL',
            showLines: Boolean(scadaSettings.showLines),
            edges: list
        };
    };

    window.__peascadaTestHooks = {
        isValidCalendarYmd,
        normalizeDueDateIso,
        formatBangkokHmTh,
        parseCsvTextRowsSafe,
        sanitizeScadaSpreadsheetCell,
        parseTabularRowsToImportedPins,
        isValidThaiGridLatLon,
        isCorruptedBinaryOrPdfPinText,
        isCorruptedEquipPinRecord,
        normalizeThaiLatLon,
        countRealBranchEquipPins,
        healTTapConnectionsInList,
        cutEdgeWithDdeInPinsList,
        parseScadaMapCoordDirect,
        parseOrResolveScadaMapCoordInput,
        searchCoordOnScadaMap,
        resolveScadaNodeConductingState,
        compactEquipPinForStorage,
        propagateColorToConnectedSystem,
        recordPinDeletionAuditLog,
        restoreDeletedPinFromAudit,
        stripUpstreamTTapRefs,
        inferScadaEquipTypeFromText,
        filterSimImpactItems,
        buildSimPlanText,
        buildTopologyMemoSig,
        buildLinesRenderSig,
        computeUnifiedTopology,
        deduplicateEquipPins,
        derivePinSelfShortCodeScada,
        loadStoredLabeledPlaces,
        invalidateLoadedStorageCache,
        computeLaneOffsetsPx,
        computePinReceivingFeederMapScada,
        buildScopedDeletedMapForBranch,
        syncEquipChangesToCloud,
        commitPinsUpdate,
        commitWireWaypoints,
        syncLiveCloudLotoIntoActiveSim,
        safeLocalStorageSet,
        setScadaToolbarCategory,
        toggleScadaToolbarCollapsed,
        organizeScadaToolbarCategories,
        renderUnifiedScadaMap,
        scheduleViewportLinesRefresh,
        createCanvasWireBadgeLayer,
        getRenderedEdgesSnapshot: window.__peaScadaGetRenderedEdgesSnapshot,
        getInternalState: () => ({
            leafletMap,
            labeledPlaces,
            deletedLabeledMap,
            deletedLabeledGroupMap,
            deletedEquipAuditLogs,
            scadaSettings,
            cutDdeState,
            moveState,
            simState,
            cachedTopology,
            midnightScheduleIntervalId
        }),
        setInternalPinsForTest: (pins, delMap = null, delGrpMap = null) => {
            invalidateLoadedStorageCache();
            if (Array.isArray(pins)) labeledPlaces = pins;
            if (delMap && typeof delMap === 'object') deletedLabeledMap = delMap;
            if (delGrpMap && typeof delGrpMap === 'object') deletedLabeledGroupMap = delGrpMap;
        }
    };
    window.__peaScadaHooks = window.__peascadaTestHooks;

    function bootstrapScadaEngineModule() {
        if (hasBootstrappedScadaEngine) return;
        hasBootstrappedScadaEngine = true;
        injectScadaMasterStyles(); injectScadaModalsAndTabUI(); injectScadaToolbarUI();
        const urlParams = new URLSearchParams(window.location.search);
        const startOnMapTab = urlParams.get('tab') === 'map' || Boolean(urlParams.get('focusPin'));
        const initFocusPinId = String(urlParams.get('focusPin') || '').trim();
        const preIdbLabelsRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
        const preIdbDelRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
        loadStoredLabeledPlaces();
        window.__peascadaTestHooks.isValidThaiGridLatLon = isValidThaiGridLatLon;
        window.__peascadaTestHooks.isCorruptedBinaryOrPdfPinText = isCorruptedBinaryOrPdfPinText;
        window.__peascadaTestHooks.isCorruptedEquipPinRecord = isCorruptedEquipPinRecord;
        window.__peascadaTestHooks.normalizeThaiLatLon = normalizeThaiLatLon;
        window.__peascadaTestHooks.countRealBranchEquipPins = countRealBranchEquipPins;

        lastCheckedDateIsoForSchedule = getTodayLocalIso();
        if (startOnMapTab) {
            switchTechMainTab('map');
            if (initFocusPinId) setTimeout(() => focusScadaPinById(initFocusPinId), 320);
        } else {
            const countBadge = document.getElementById('mapTabPinCountBadge');
            if (countBadge) countBadge.textContent = String(countRealBranchEquipPins());
            updateMainSwitcherButtonsStyle();
            updateAdminBulkColorBarVisibility();
            updateEquipColorFilterPillsUI();
        }
        if (window.PeaIdbStore?.ready) {
            window.PeaIdbStore.ready.then(() => {
                if (!simState.active && !isExternalSandboxActive()) {
                    const postLabelsRaw = localStorage.getItem(STORAGE_KEY_LABELS) || '';
                    const postDelRaw = localStorage.getItem(STORAGE_KEY_DELETED_LABELS) || '';
                    if (postLabelsRaw !== preIdbLabelsRaw || postDelRaw !== preIdbDelRaw || hasUnsavedStorageChanges()) {
                        loadStoredLabeledPlaces(true);
                        if (currentActiveMainTab === 'map') {
                            renderLabeledPlacesList(true);
                            scheduleUnifiedScadaRefresh();
                        } else {
                            const cb = document.getElementById('mapTabPinCountBadge');
                            if (cb) cb.textContent = String(countRealBranchEquipPins());
                        }
                    }
                }
            }).catch(() => {});
        }
        setTimeout(() => resumeActiveEquipMapNavIfNeeded(false), 350);
        if (midnightScheduleIntervalId) clearInterval(midnightScheduleIntervalId);
        midnightScheduleIntervalId = setInterval(() => {
            if (!document.hidden && currentActiveMainTab === 'map' && getTodayLocalIso() !== lastCheckedDateIsoForSchedule) {
                lastCheckedDateIsoForSchedule = getTodayLocalIso();
                renderLabeledPlacesList(true); scheduleUnifiedScadaRefresh();
            }
        }, 60000);
    }

    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', bootstrapScadaEngineModule);
    else bootstrapScadaEngineModule();
})();
// ==================== จบไฟล์ scada-engine.js (v6.9) ====================
