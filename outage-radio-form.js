(function (root) {
  'use strict';

  const MODULE_VERSION = 'v344';
  const PROTECTED_ACTION_PASSCODE = 'SAMerror';
  const RECORDS_STORAGE_KEY = 'elec_outage_radio_records_v1';
  const RESET_META_STORAGE_KEY = 'elec_outage_radio_reset_meta_v1';
  const BRANCH_DEFAULTS_STORAGE_KEY = 'elec_outage_radio_branch_defaults_v1';
  const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
  const CLOUD_SHARD_PREFIX = '__SYSTEM_OUTAGE_RADIO__';
  const PENDING_CLOUD_SYNC_KEY = 'elec_pending_sync_outage_radio_v1';
  const PM_STORAGE_KEY = 'elec_pm_maintenance_plans_v1';
  const PM_LOC_PREFIX = '__PM_SCHEDULE__';

  const FALLBACK_CLOUD_API_URL =
    (root && root.PEA_FALLBACK_CLOUD_API_URL) ||
    'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';

  const BUILTIN_BRANCH_SUGGESTIONS = [
    'กฟส.บึง',
    'กฟอ.ศรีราชา',
    'กฟจ.ชลบุรี',
    'กฟส.แหลมฉบัง',
    'กฟส.บ่อวิน',
    'กฟส.บ้านบึง',
    'กฟส.พนัสนิคม',
    'กฟอ.พานทอง',
    'กฟย.เกาะสีชัง'
  ];

  const THAI_MONTHS = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];
  const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  const SEQ_PALETTE = [
    { name: 'ฟ้า', hex: '#0284c7', border: '#38bdf8', bg: '#f0f9ff', badge: '#0284c7' },
    { name: 'เขียว', hex: '#16a34a', border: '#4ade80', bg: '#f0fdf4', badge: '#16a34a' },
    { name: 'ม่วง', hex: '#7c3aed', border: '#a78bfa', bg: '#f5f3ff', badge: '#7c3aed' },
    { name: 'ส้ม', hex: '#d97706', border: '#fbbf24', bg: '#fffbeb', badge: '#d97706' },
    { name: 'ชมพู', hex: '#db2777', border: '#f472b6', bg: '#fdf2f8', badge: '#db2777' },
    { name: 'เขียวน้ำทะเล', hex: '#0d9488', border: '#2dd4bf', bg: '#f0fdfa', badge: '#0d9488' },
    { name: 'คราม', hex: '#4f46e5', border: '#818cf8', bg: '#eef2ff', badge: '#4f46e5' },
    { name: 'น้ำตาลทอง', hex: '#b45309', border: '#f59e0b', bg: '#fef3c7', badge: '#b45309' }
  ];

  // โลโก้การไฟฟ้าส่วนภูมิภาคชุดเดียวกับใบรายงานเหตุการณ์ (incident-report.js)
  const FALLBACK_PEA_LOGO_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 135">' +
        '<circle cx="130" cy="48" r="40" fill="#6b21a8" stroke="#d97706" stroke-width="3"/>' +
        '<circle cx="130" cy="48" r="31" fill="#fdf4ff" stroke="#6b21a8" stroke-width="1.5"/>' +
        '<path d="M133 24L118 48h11l-4 20 17-24h-11z" fill="#6b21a8"/>' +
        '<text x="130" y="109" text-anchor="middle" font-family="Sarabun,sans-serif" font-size="20" font-weight="700" fill="#581c87">การไฟฟ้าส่วนภูมิภาค</text>' +
        '<text x="130" y="125" text-anchor="middle" font-family="Sarabun,sans-serif" font-size="9.5" font-weight="700" fill="#6b21a8">PROVINCIAL ELECTRICITY AUTHORITY</text>' +
      '</svg>'
    );

  let cachedLogoDataUrl = '';
  let logoWarmPromise = null;
  let realtimeHooksInstalled = false;
  let loginObserverInstalled = false;
  let isCloudPullInFlight = false;
  let inFlightPullBranch = '';
  let queuedForceCloudPull = false;
  let queuedCloudPullDeferred = null;
  let lastCloudPullAtMs = 0;
  let orBroadcastChannel = null;
  let previewResizeObserver = null;
  let workspaceHistoryPushed = false;
  let sheetJsLoadPromise = null;
  let html2CanvasLoadPromise = null;

  try {
    if (typeof root.BroadcastChannel === 'function') {
      orBroadcastChannel = new root.BroadcastChannel('pea_outage_radio_channel_v1');
    }
  } catch (_e) {
    orBroadcastChannel = null;
  }

  function safeSetTimeout(fn, ms) {
    const impl =
      (root && typeof root.setTimeout === 'function' && root.setTimeout) ||
      (typeof setTimeout === 'function' && setTimeout);
    return impl ? impl(fn, ms) : (fn(), 0);
  }

  function safeClearTimeout(id) {
    const impl =
      (root && typeof root.clearTimeout === 'function' && root.clearTimeout) ||
      (typeof clearTimeout === 'function' && clearTimeout);
    if (impl) impl(id);
  }

  function rawStorageGet(key) {
    try {
      if (root.PeaCore && typeof root.PeaCore.rawStorageGet === 'function') {
        return root.PeaCore.rawStorageGet(key);
      }
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch (_e) {
      return null;
    }
  }

  function rawStorageSet(key, val) {
    try {
      if (root.PeaCore && typeof root.PeaCore.rawStorageSet === 'function') {
        root.PeaCore.rawStorageSet(key, val);
        return true;
      }
      if (root.localStorage) {
        root.localStorage.setItem(key, val);
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid() {
    return 'or_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  // กฎขอบเขตหน้าจอ: ห้ามเปิดหรือแสดงระบบวิทยุขอดับไฟฟ้าใน "หน้าช่าง" (page2.html) โดยเด็ดขาด
  function isTechHostPage() {
    const pathLower = String(root.location?.pathname || '').toLowerCase();
    if (pathLower.endsWith('/page2.html') || pathLower.endsWith('page2.html')) return true;
    const doc = root.document;
    if (!doc || typeof doc.getElementById !== 'function') return false;
    return Boolean(doc.getElementById('techMainApp') && !doc.getElementById('mainAppContent'));
  }

  function isHostLoginBlocking() {
    if (rawStorageGet('elec_app_logged_in') !== 'true') return true;
    const doc = root.document;
    if (!doc || typeof doc.getElementById !== 'function') return false;
    const mainLogin = doc.getElementById('loginScreen');
    if (mainLogin && !mainLogin.classList?.contains?.('hidden')) return true;
    const techLogin = doc.getElementById('techLoginScreen');
    if (techLogin && !techLogin.classList?.contains?.('hidden')) return true;
    return false;
  }

  function enforceLoginOverlaySafety() {
    const doc = root.document;
    if (doc && typeof doc.getElementById === 'function') {
      ['loginScreen', 'techLoginScreen'].forEach((loginId) => {
        const el = doc.getElementById(loginId);
        if (el && el.style && el.style.visibility === 'hidden') {
          el.style.visibility = '';
        }
      });
    }
    if (state.isOpen && (isHostLoginBlocking() || isTechHostPage())) {
      closeWorkspace({ skipHistoryBack: true });
      return true;
    }
    return false;
  }

  function installLoginScreenObserver() {
    if (loginObserverInstalled) return;
    const doc = root.document;
    if (!doc || typeof root.MutationObserver !== 'function' || typeof doc.getElementById !== 'function') return;
    const targets = ['loginScreen', 'techLoginScreen']
      .map((id) => doc.getElementById(id))
      .filter(Boolean);
    if (!targets.length) return;
    loginObserverInstalled = true;
    const obs = new root.MutationObserver(() => {
      enforceLoginOverlaySafety();
    });
    targets.forEach((el) => {
      try {
        obs.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
      } catch (_e) {}
    });
  }

  // ================= Official PEA Logo Loader (จากใบรายงานเหตุการณ์) =================
  function getLogoSrcForDom() {
    try {
      const custom =
        rawStorageGet('pea_custom_logo_v4') ||
        rawStorageGet('pea_custom_logo_override_v3');
      if (custom && /^data:image\//i.test(custom)) {
        return custom;
      }
    } catch (_e) {}
    if (cachedLogoDataUrl) return cachedLogoDataUrl;
    return './pea-logo.png';
  }

  function ensureLogoDataUrlReady() {
    try {
      const custom =
        rawStorageGet('pea_custom_logo_v4') ||
        rawStorageGet('pea_custom_logo_override_v3');
      if (custom && /^data:image\//i.test(custom)) {
        return Promise.resolve(custom);
      }
    } catch (_e) {}
    if (cachedLogoDataUrl) return Promise.resolve(cachedLogoDataUrl);

    if (logoWarmPromise) return logoWarmPromise;
    if (typeof root.fetch !== 'function' || typeof root.FileReader !== 'function') {
      return Promise.resolve(FALLBACK_PEA_LOGO_SVG);
    }

    logoWarmPromise = root
      .fetch('./pea-logo.png')
      .then((res) => (res && res.ok ? res.blob() : null))
      .then(
        (blob) =>
          new Promise((resolve) => {
            if (!blob) {
              resolve(FALLBACK_PEA_LOGO_SVG);
              return;
            }
            const reader = new root.FileReader();
            reader.onload = () => {
              if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
                cachedLogoDataUrl = reader.result;
                root.document?.querySelectorAll('.pea-or-logo-img').forEach((img) => {
                  img.src = cachedLogoDataUrl;
                });
                resolve(cachedLogoDataUrl);
              } else {
                resolve(FALLBACK_PEA_LOGO_SVG);
              }
            };
            reader.onerror = () => resolve(FALLBACK_PEA_LOGO_SVG);
            reader.readAsDataURL(blob);
          })
      )
      .catch(() => FALLBACK_PEA_LOGO_SVG);
    return logoWarmPromise;
  }

  // ================= Branch & Auth Helpers =================
  function normalizeBranchName(rawName) {
    let clean = String(rawName || '').trim();
    if (!clean || clean === 'ทั้งหมด' || clean === '__ALL__' || clean === 'all') return '';
    if (root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function') {
      const n = String(root.PeaCore.normalizePeaGroupName(clean) || '').trim();
      if (n) return n;
    }
    clean = clean.replace(/\s+/g, ' ');
    if (/^(กฟส\.|กฟอ\.|กฟจ\.|กฟย\.|กฟก\.|กฟน\.|กฟฉ\.|กฟต\.)/.test(clean)) return clean;
    return 'กฟส.' + clean;
  }

  function stripBranchShortLabel(branchFullName) {
    const clean = String(branchFullName || '').trim();
    return clean.replace(/^(?:กฟส\.|กฟอ\.|กฟจ\.|กฟย\.)\s*/, '').trim() || clean;
  }

  function getCurrentRole() {
    if (root.PeaCore && typeof root.PeaCore.getCurrentUserRole === 'function') {
      return String(root.PeaCore.getCurrentUserRole() || '').trim().toLowerCase();
    }
    return String(rawStorageGet('elec_app_current_role') || 'staff').trim().toLowerCase();
  }

  function isAdminRole() {
    return getCurrentRole() === 'admin';
  }

  function isViewerReadOnly() {
    return getCurrentRole() === 'viewer';
  }

  function getCurrentUsername() {
    const disp = String(rawStorageGet('elec_app_current_display_name') || '').trim();
    const usr = String(rawStorageGet('elec_app_current_user') || '').trim();
    return disp || usr || 'เจ้าหน้าที่ กฟส.';
  }

  function getActiveBranch() {
    if (isAdminRole() && state.adminSelectedBranch) {
      const sel = normalizeBranchName(state.adminSelectedBranch);
      if (sel) return sel;
    }
    if (root.PeaCore && typeof root.PeaCore.getCurrentUserGroup === 'function') {
      const grp = normalizeBranchName(root.PeaCore.getCurrentUserGroup());
      if (grp) return grp;
    }
    const stored =
      normalizeBranchName(rawStorageGet('elec_app_current_group')) ||
      normalizeBranchName(rawStorageGet('elec_last_logged_group_name'));
    return stored || 'กฟส.บึง';
  }

  function collectKnownBranches() {
    const set = new Set(BUILTIN_BRANCH_SUGGESTIONS);
    const cur = getActiveBranch();
    if (cur) set.add(cur);
    readAllSavedRecordsRaw().forEach((r) => {
      const g = normalizeBranchName(r?.ownerGroup);
      if (g) set.add(g);
    });
    try {
      const locRaw = rawStorageGet(TECH_LOC_MAP_KEY);
      if (locRaw) {
        const locObj = JSON.parse(locRaw);
        Object.keys(locObj || {}).forEach((k) => {
          if (String(k).startsWith(CLOUD_SHARD_PREFIX)) {
            const g = normalizeBranchName(String(k).slice(CLOUD_SHARD_PREFIX.length));
            if (g) set.add(g);
          }
        });
      }
    } catch (_e) {}
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }

  // ================= Thai Date & Time Formatters =================
  function formatThaiDateShortText(dateInput) {
    if (!dateInput) return '';
    let d;
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
      const [y, m, day] = dateInput.trim().split('-').map(Number);
      d = new Date(y, m - 1, day);
    } else {
      d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    }
    if (Number.isNaN(d.getTime())) return '';
    const day = d.getDate();
    const month = THAI_MONTHS[d.getMonth()];
    const rawYear = d.getFullYear();
    const beYear = rawYear >= 2400 ? rawYear : rawYear + 543;
    return `${day} ${month} ${beYear}`;
  }

  function formatThaiDateWithDayText(dateInput) {
    if (!dateInput) return '';
    let d;
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
      const [y, m, day] = dateInput.trim().split('-').map(Number);
      d = new Date(y, m - 1, day);
    } else {
      d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    }
    if (Number.isNaN(d.getTime())) return '';
    const dayName = THAI_DAYS[d.getDay()];
    const day = d.getDate();
    const month = THAI_MONTHS[d.getMonth()];
    const rawYear = d.getFullYear();
    const beYear = rawYear >= 2400 ? rawYear : rawYear + 543;
    return `วัน ${dayName} ที่ ${day} ${month} ${beYear}`;
  }

  function parsePmTimeSlotToStartEnd(timeSlotStr) {
    const raw = String(timeSlotStr || '').trim();
    if (!raw) return { timeStart: '08.00', timeEnd: '17.00' };
    const matches = raw.match(/(\d{1,2})[:.](\d{2})/g);
    if (matches && matches.length >= 2) {
      const norm = (t) => {
        const [hh, mm] = t.split(/[:.]/);
        return `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
      };
      return { timeStart: norm(matches[0]), timeEnd: norm(matches[1]) };
    }
    if (matches && matches.length === 1) {
      const [hh, mm] = matches[0].split(/[:.]/);
      return {
        timeStart: `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`,
        timeEnd: '17.00'
      };
    }
    return { timeStart: '08.00', timeEnd: '17.00' };
  }

  function extractBuddhistYearFromRecord(rec) {
    const candidates = [rec?.outageDateText, rec?.docDateText];
    for (let i = 0; i < candidates.length; i++) {
      const m = String(candidates[i] || '').match(/(25\d{2}|26\d{2})/);
      if (m) return m[1];
    }
    const iso = String(rec?.createdAt || rec?.updatedAt || '');
    const d = iso ? new Date(iso) : new Date();
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      return String(y >= 2400 ? y : y + 543);
    }
    return String(new Date().getFullYear() + 543);
  }

  function inferSubstationFromFeedersAndBranch(feedersArr, branchName, branchDefaults) {
    if (branchDefaults?.defaultSubstation) {
      const defSub = String(branchDefaults.defaultSubstation).trim();
      if (defSub) {
        // Check if feeder code strongly suggests a known substation override first
        const joinedCodes = (Array.isArray(feedersArr) ? feedersArr : [])
          .map((f) => String(f?.feederName || '').toUpperCase())
          .join(' ');
        if (/\bBWI|\bBWN/.test(joinedCodes) && !/บ่อวิน/.test(defSub)) return 'บ่อวิน 1';
        if (/\bBNF/.test(joinedCodes) && !/บึง/.test(defSub)) return 'บึง 2';
        return defSub;
      }
    }
    const codes = (Array.isArray(feedersArr) ? feedersArr : [])
      .map((f) => String(f?.feederName || '').trim().toUpperCase())
      .filter(Boolean);
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i];
      if (/^BNF/.test(c)) return 'บึง 2';
      if (/^(?:BWI|BWN)/.test(c)) return 'บ่อวิน 1';
      if (/^(?:LCB|LCH)/.test(c)) return 'แหลมฉบัง 1';
      if (/^SRC/.test(c)) return 'ศรีราชา 1';
      if (/^BBG/.test(c)) return 'บ้านบึง 1';
      if (/^PNN/.test(c)) return 'พนัสนิคม 1';
      if (/^PNT/.test(c)) return 'พานทอง 1';
    }
    const shortBranch = stripBranchShortLabel(branchName);
    if (shortBranch === 'บึง') return 'บึง 2';
    if (shortBranch === 'บ่อวิน') return 'บ่อวิน 1';
    return shortBranch || '';
  }

  // ================= Branch Header Defaults =================
  function readAllBranchDefaultsMap() {
    try {
      const raw = rawStorageGet(BRANCH_DEFAULTS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function getBranchHeaderDefaults(branchOpt) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    const shortGrp = stripBranchShortLabel(grp);
    const map = readAllBranchDefaultsMap();
    const saved = map[grp] && typeof map[grp] === 'object' ? map[grp] : {};
    return {
      receiverName: String(saved.receiverName ?? 'นายไชยยันต์ พิเชฐจินดากุล').trim(),
      receiverPos: String(saved.receiverPos ?? 'อก.ปบ.(ก.2)').trim(),
      senderName: String(saved.senderName ?? '').trim(),
      senderPos: String(saved.senderPos || `ผจก.${grp}`).trim(),
      defaultSubstation: String(
        saved.defaultSubstation || (shortGrp === 'บึง' ? 'บึง 2' : shortGrp === 'บ่อวิน' ? 'บ่อวิน 1' : shortGrp)
      ).trim(),
      coordinatorName: String(saved.coordinatorName ?? '').trim(),
      coordinatorPos: String(saved.coordinatorPos || 'พชง.5 สข.').trim(),
      dispatchTo: String(saved.dispatchTo ?? 'อก.ปบ.(ก.2)').trim()
    };
  }

  function saveBranchHeaderDefaults(branchOpt, defaultsObj) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    const map = readAllBranchDefaultsMap();
    map[grp] = {
      receiverName: String(defaultsObj?.receiverName || '').trim(),
      receiverPos: String(defaultsObj?.receiverPos || '').trim(),
      senderName: String(defaultsObj?.senderName || '').trim(),
      senderPos: String(defaultsObj?.senderPos || '').trim(),
      defaultSubstation: String(defaultsObj?.defaultSubstation || '').trim(),
      coordinatorName: String(defaultsObj?.coordinatorName || '').trim(),
      coordinatorPos: String(defaultsObj?.coordinatorPos || '').trim(),
      dispatchTo: String(defaultsObj?.dispatchTo || '').trim(),
      updatedAtMs: Date.now()
    };
    rawStorageSet(BRANCH_DEFAULTS_STORAGE_KEY, JSON.stringify(map));
    return map[grp];
  }

  // ================= Form Normalization & Area Lines =================
  function normalizeFeederItem(rawFeeder, idx) {
    const f = rawFeeder && typeof rawFeeder === 'object' ? rawFeeder : {};
    const pinIds = Array.isArray(f.pinIds)
      ? f.pinIds.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    return {
      id: String(f.id || uid() + '_' + idx).trim(),
      voltagePrefix: String(f.voltagePrefix ?? '').trim(),
      feederName: String(f.feederName ?? '').trim(),
      fromTo: String(f.fromTo ?? '').trim(),
      pinIds
    };
  }

  function createBlankFormForBranch(branchOpt) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    const shortGrp = stripBranchShortLabel(grp);
    const defs = getBranchHeaderDefaults(grp);
    const now = new Date();
    return {
      receiverName: defs.receiverName,
      receiverPos: defs.receiverPos,
      senderName: defs.senderName,
      senderPos: defs.senderPos,
      docDateText: formatThaiDateShortText(now),

      recvLogDate: '',
      recvLogBy: '',
      sendLogDate: '',
      sendLogBy: '',

      docNumber: '',
      peaBranch: shortGrp,
      substation: defs.defaultSubstation,
      mapSheets: '1',

      outageDateText: formatThaiDateWithDayText(now),
      timeStart: '08.00',
      timeEnd: '17.00',
      workDesc: '',
      controller: grp,

      feeders: [
        {
          id: uid(),
          voltagePrefix: '',
          feederName: '',
          fromTo: '',
          pinIds: []
        }
      ],

      coordinatorName: defs.coordinatorName,
      coordinatorPos: defs.coordinatorPos,

      eRespondNo: '',
      ddeHotline: false,
      ddeDead: false,
      egatLabel: 'แจ้ง กฟผ.ดับไฟ',
      egatNotify: false,
      webNotice: 'www.pea.co.th',

      signerName: defs.senderName,
      signerPos: defs.senderPos,
      signerManual: false,

      dispatchTo: defs.dispatchTo || 'อก.ปบ.(ก.2)',
      sw1Item: '',
      sw1Feeder: '',
      sw1From: '',
      sw1To: '',
      sw1Date: '',
      sw1TimeStart: '',
      sw1TimeEnd: '',
      sw1OrderNo: '',

      sw2Item: '',
      sw2Feeder: '',
      sw2From: '',
      sw2To: '',
      sw2Date: '',
      sw2TimeStart: '',
      sw2TimeEnd: '',
      sw2OrderNo: '',

      centerStaff: '',
      centerCoordWith: '',
      centerDate: '',
      dispatchHeadName: '',

      approveDocRef: '',
      approveStepSheets: '',
      approveToMgr: '',
      approveMapSheets: '',
      approveCopySubstation: '',
      approverName: '',

      sourcePmPlanId: ''
    };
  }

  function normalizeFormPayload(rawForm, fallbackBranch) {
    const base = createBlankFormForBranch(fallbackBranch);
    const src = rawForm && typeof rawForm === 'object' ? rawForm : {};
    const out = Object.assign({}, base);
    Object.keys(base).forEach((k) => {
      if (k === 'feeders') return;
      if (typeof base[k] === 'boolean') {
        out[k] = src[k] === undefined ? base[k] : Boolean(src[k]);
      } else if (src[k] !== undefined && src[k] !== null) {
        out[k] = String(src[k]);
      }
    });
    const rawFeeders = Array.isArray(src.feeders) && src.feeders.length > 0 ? src.feeders : base.feeders;
    out.feeders = rawFeeders.map((f, idx) => normalizeFeederItem(f, idx));
    if (!out.signerManual) {
      if (!out.signerName && out.senderName) out.signerName = out.senderName;
      if (!out.signerPos && out.senderPos) out.signerPos = out.senderPos;
    }
    return out;
  }

  function formatOutageAreaLine(feeder) {
    const v = String(feeder?.voltagePrefix || '').trim();
    const fn = String(feeder?.feederName || '').trim();
    const ft = String(feeder?.fromTo || '').trim();
    if (!v && !fn && !ft) return '';
    const left = [v, fn].filter(Boolean).join(' : ');
    if (left && ft) return `${left} : ${ft}`;
    return left || ft;
  }

  function getSeqTheme(idx) {
    return SEQ_PALETTE[idx % SEQ_PALETTE.length];
  }

  // ================= 1-to-1 PM Plan & SCADA Chain Converter =================
  function parsePmCircuitGroupsFallback(rawGroups, fallbackChain, defaultCircuit) {
    const groups = [];
    if (Array.isArray(rawGroups) && rawGroups.length > 0) {
      rawGroups.forEach((g) => {
        if (!g || typeof g !== 'object') return;
        const circuit = String(g.circuit ?? g.feeder ?? '').trim();
        const devices = Array.isArray(g.devices)
          ? g.devices.map((d) => String(d || '').trim()).filter(Boolean)
          : [];
        const pinIds = Array.isArray(g.pinIds)
          ? g.pinIds.map((p) => String(p || '').trim()).filter(Boolean)
          : [];
        if (circuit || devices.length > 0) {
          groups.push({ circuit, devices, pinIds });
        }
      });
    }
    if (!groups.length && Array.isArray(fallbackChain) && fallbackChain.length > 0) {
      const devices = fallbackChain.map((d) => String(d || '').trim()).filter(Boolean);
      if (devices.length > 0) {
        groups.push({ circuit: String(defaultCircuit || '').trim(), devices, pinIds: [] });
      }
    }
    return groups;
  }

  function extractCoordinatorFromPmNote(noteStr) {
    const text = String(noteStr || '').trim();
    if (!text) return '';
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const m = ln.match(/(?:ผู้ประสานงาน|ผู้รับผิดชอบ|ผู้ควบคุมงาน|ช่างผู้รับผิดชอบ|ติดต่อ)\s*[:：-]?\s*(.+)$/i);
      if (m && m[1]) return m[1].trim().slice(0, 80);
    }
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/(?:นาย|นาง|น\.ส\.|ว่าที่|จ\.ส\.|ส\.อ\.)/.test(ln) || /\b0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}\b/.test(ln)) {
        return ln.replace(/^[-•*📝👷\s]+/, '').trim().slice(0, 80);
      }
    }
    return '';
  }

  function convertPmPlanToOutageRadioForm(pmPlan, currentFormOpt) {
    const plan = pmPlan && typeof pmPlan === 'object' ? pmPlan : {};
    const ownerGroup = normalizeBranchName(plan.ownerGroup) || getActiveBranch();
    const shortBranch = stripBranchShortLabel(ownerGroup);
    const defs = getBranchHeaderDefaults(ownerGroup);
    const baseForm = currentFormOpt
      ? normalizeFormPayload(currentFormOpt, ownerGroup)
      : createBlankFormForBranch(ownerGroup);

    // Extract 115kV & 22kV circuit groups (preferring live pm-calendar helper if loaded)
    let groups115 = [];
    let groups22 = [];
    let legacyOnly = '';

    const pmHooks = root.__peaPmTestHooks;
    if (pmHooks && typeof pmHooks.getPlanEquipChains === 'function') {
      try {
        const ch = pmHooks.getPlanEquipChains(plan);
        groups115 = Array.isArray(ch?.groups115) ? ch.groups115 : [];
        groups22 = Array.isArray(ch?.groups22) ? ch.groups22 : [];
        legacyOnly = String(ch?.legacyOnly || '').trim();
      } catch (_e) {}
    }

    if (!groups115.length && !groups22.length) {
      const rawFeeder = String(plan.feeder || '').trim();
      const is115 = /115/.test(rawFeeder);
      groups115 = parsePmCircuitGroupsFallback(
        plan.equipGroups115kV ?? plan.eqg115,
        plan.equipChain115kV ?? plan.eq115,
        is115 ? rawFeeder : ''
      );
      groups22 = parsePmCircuitGroupsFallback(
        plan.equipGroups22kV ?? plan.eqg22,
        plan.equipChain22kV ?? plan.eq22,
        !is115 ? rawFeeder : ''
      );
      if (!groups115.length && !groups22.length && plan.equipCode) {
        legacyOnly = String(plan.equipCode || '').trim();
      }
    }

    const has115 = groups115.length > 0;
    const feeders = [];

    groups115.forEach((g) => {
      const devices = Array.isArray(g.devices) ? g.devices.filter(Boolean) : [];
      feeders.push({
        id: uid(),
        voltagePrefix: '115kV',
        feederName: String(g.circuit || '').trim(),
        fromTo: devices.join(' ถึง '),
        pinIds: Array.isArray(g.pinIds) ? g.pinIds.slice() : []
      });
    });

    groups22.forEach((g) => {
      const devices = Array.isArray(g.devices) ? g.devices.filter(Boolean) : [];
      feeders.push({
        id: uid(),
        voltagePrefix: has115 ? '22kV' : '',
        feederName: String(g.circuit || '').trim(),
        fromTo: devices.join(' ถึง '),
        pinIds: Array.isArray(g.pinIds) ? g.pinIds.slice() : []
      });
    });

    if (!feeders.length && (legacyOnly || plan.feeder)) {
      const parts = legacyOnly
        ? legacyOnly.split(/\s*(?:->|→|ถึง|,)\s*/).map((s) => s.trim()).filter(Boolean)
        : [];
      feeders.push({
        id: uid(),
        voltagePrefix: /115/.test(String(plan.feeder || '')) ? '115kV' : '',
        feederName: String(plan.feeder || '').trim(),
        fromTo: parts.join(' ถึง ') || legacyOnly,
        pinIds: plan.linkedPinId ? [String(plan.linkedPinId)] : []
      });
    }

    if (!feeders.length) {
      feeders.push({
        id: uid(),
        voltagePrefix: '',
        feederName: '',
        fromTo: '',
        pinIds: []
      });
    }

    const parsedTimes = parsePmTimeSlotToStartEnd(plan.timeSlot);
    const parsedCoord = extractCoordinatorFromPmNote(plan.note);
    const outageDateText = plan.date
      ? formatThaiDateWithDayText(plan.date)
      : baseForm.outageDateText;

    let workDesc = String(plan.title || '').trim();
    const pubPlaces = String(plan.pubPlaces || '').trim();
    if (pubPlaces && workDesc && !workDesc.includes(pubPlaces) && workDesc.length + pubPlaces.length <= 130) {
      workDesc = `${workDesc} (${pubPlaces})`;
    } else if (!workDesc && pubPlaces) {
      workDesc = pubPlaces;
    }

    return normalizeFormPayload(
      Object.assign({}, baseForm, {
        receiverName: baseForm.receiverName || defs.receiverName,
        receiverPos: baseForm.receiverPos || defs.receiverPos,
        senderName: baseForm.senderName || defs.senderName,
        senderPos: baseForm.senderPos || defs.senderPos || `ผจก.${ownerGroup}`,
        docDateText: baseForm.docDateText || formatThaiDateShortText(new Date()),
        peaBranch: shortBranch,
        substation: inferSubstationFromFeedersAndBranch(feeders, ownerGroup, defs),
        outageDateText: outageDateText || baseForm.outageDateText,
        timeStart: parsedTimes.timeStart,
        timeEnd: parsedTimes.timeEnd,
        workDesc: workDesc || baseForm.workDesc,
        controller: ownerGroup,
        feeders,
        coordinatorName: parsedCoord || baseForm.coordinatorName || defs.coordinatorName,
        coordinatorPos: baseForm.coordinatorPos || defs.coordinatorPos,
        sourcePmPlanId: String(plan.id || '').trim()
      }),
      ownerGroup
    );
  }

  function readBranchPmPlansList(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    const byId = new Map();
    const ingestArr = (arr, fallbackGrp) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((p) => {
        if (!p || typeof p !== 'object' || !p.id || p.pmDeleted) return;
        const grp = normalizeBranchName(p.ownerGroup) || normalizeBranchName(fallbackGrp) || 'กฟส.บึง';
        if (grp !== targetBranch) return;
        const prev = byId.get(p.id);
        const curMs = Number(p.updatedAtMs) || Date.parse(p.updatedAt || '') || 0;
        const prevMs = prev ? Number(prev.updatedAtMs) || Date.parse(prev.updatedAt || '') || 0 : -1;
        if (!prev || curMs >= prevMs) {
          byId.set(p.id, Object.assign({}, p, { ownerGroup: grp }));
        }
      });
    };

    try {
      const rawPm = rawStorageGet(PM_STORAGE_KEY);
      if (rawPm) ingestArr(JSON.parse(rawPm), targetBranch);
    } catch (_e) {}

    try {
      const locRaw = rawStorageGet(TECH_LOC_MAP_KEY);
      if (locRaw) {
        const locMap = JSON.parse(locRaw);
        const shard = locMap && locMap[PM_LOC_PREFIX + targetBranch];
        if (shard) {
          if (Array.isArray(shard.plans)) ingestArr(shard.plans, targetBranch);
          else if (typeof shard.plansJson === 'string') {
            try { ingestArr(JSON.parse(shard.plansJson), targetBranch); } catch (_e2) {}
          }
        }
      }
    } catch (_e) {}

    return Array.from(byId.values()).sort((a, b) => {
      const aDone = a.status === 'done' ? 1 : 0;
      const bDone = b.status === 'done' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return String(a.date || '').localeCompare(String(b.date || ''));
    });
  }

  function readBranchScadaPinsList(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    let delMap = {};
    try {
      const delRaw = rawStorageGet('elec_deleted_labeled_places_map');
      if (delRaw) delMap = JSON.parse(delRaw) || {};
    } catch (_e) {}

    let pins = [];
    try {
      const raw = rawStorageGet('elec_labeled_places_list');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) pins = arr;
      }
    } catch (_e) {}

    return pins
      .filter((p) => {
        if (!p || typeof p !== 'object' || !p.id) return false;
        if (delMap[p.id]) return false;
        const grp = normalizeBranchName(p.ownerGroup) || 'กฟส.บึง';
        return grp === targetBranch;
      })
      .map((p) => {
        const code = String(p.scadaNode?.code || p.code || p.name || p.label || p.id).trim();
        const name = String(p.name || p.label || code).trim();
        const circuit = String(p.scadaNode?.f || p.scadaNode?.circuit || p.feeder || '').trim();
        const eqType = String(p.scadaNode?.t || p.category || '').trim().toUpperCase();
        return {
          id: String(p.id),
          code: code || name,
          name,
          circuit,
          eqType
        };
      })
      .filter((p) => Boolean(p.code))
      .sort((a, b) => a.code.localeCompare(b.code, 'th'));
  }

  // ================= Persistence, Annual Reset Watermarks & Cloud Shard Sync =================
  function readAllSavedRecordsRaw() {
    try {
      const raw = rawStorageGet(RECORDS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x) => x && typeof x === 'object' && x.id)
        : [];
    } catch (_e) {
      return [];
    }
  }

  function writeAllSavedRecordsRaw(recordsArr) {
    const clean = Array.isArray(recordsArr) ? recordsArr : [];
    rawStorageSet(RECORDS_STORAGE_KEY, JSON.stringify(clean));
    updateEntryBadgesInHostPages();
  }

  function normalizeSavedOutageRecord(rec, fallbackBranch) {
    const ownerGroup =
      normalizeBranchName(rec?.ownerGroup) || normalizeBranchName(fallbackBranch) || 'กฟส.บึง';
    const createdAt = String(rec?.createdAt || new Date().toISOString());
    const updatedAt = String(rec?.updatedAt || createdAt);
    const updatedAtMs =
      Number(rec?.updatedAtMs) || Date.parse(updatedAt) || Date.parse(createdAt) || Date.now();
    const form = normalizeFormPayload(rec?.data || rec?.form || rec, ownerGroup);
    const beYear = String(rec?.beYear || extractBuddhistYearFromRecord(form));
    if (rec?._deleted) {
      return {
        id: String(rec.id).trim(),
        ownerGroup,
        beYear,
        _deleted: true,
        updatedAt,
        updatedAtMs,
        updatedBy: String(rec.updatedBy || '').trim()
      };
    }
    return {
      id: String(rec.id).trim(),
      ownerGroup,
      beYear,
      title: buildRecordSummaryTitle(form),
      data: form,
      createdBy: String(rec.createdBy || '').trim(),
      updatedBy: String(rec.updatedBy || '').trim(),
      createdAt,
      updatedAt,
      updatedAtMs
    };
  }

  function buildRecordSummaryTitle(form) {
    const sub = String(form?.substation || '').trim() || 'ไม่ระบุสถานี';
    const fNames = (Array.isArray(form?.feeders) ? form.feeders : [])
      .map((f) => String(f?.feederName || '').trim())
      .filter(Boolean)
      .join(', ');
    const dt = String(form?.outageDateText || form?.docDateText || '').trim();
    return `สฟฟ.${sub}${fNames ? ` (${fNames})` : ''}${dt ? ` • ${dt}` : ''}`;
  }

  function normalizeAnnualResetMetaObj(rawObj) {
    const src = rawObj && typeof rawObj === 'object' ? rawObj : {};
    const allResetAtMs = Math.max(0, Number(src.allResetAtMs) || 0);
    const yearResetAtMs = {};
    if (src.yearResetAtMs && typeof src.yearResetAtMs === 'object') {
      Object.keys(src.yearResetAtMs).forEach((yk) => {
        const cleanY = String(yk || '').trim();
        const ts = Math.max(0, Number(src.yearResetAtMs[yk]) || 0);
        if (cleanY && ts > 0) yearResetAtMs[cleanY] = ts;
      });
    }
    let maxYearMs = 0;
    Object.keys(yearResetAtMs).forEach((yk) => {
      if (yearResetAtMs[yk] > maxYearMs) maxYearMs = yearResetAtMs[yk];
    });
    const updatedAtMs = Math.max(Number(src.updatedAtMs) || 0, allResetAtMs, maxYearMs);
    return {
      allResetAtMs,
      yearResetAtMs,
      updatedAtMs,
      updatedBy: String(src.updatedBy || '').trim().slice(0, 60)
    };
  }

  function mergeAnnualResetMetaObjects(metaA, metaB) {
    const a = normalizeAnnualResetMetaObj(metaA);
    const b = normalizeAnnualResetMetaObj(metaB);
    const yearResetAtMs = Object.assign({}, a.yearResetAtMs);
    Object.keys(b.yearResetAtMs).forEach((yk) => {
      yearResetAtMs[yk] = Math.max(Number(yearResetAtMs[yk]) || 0, Number(b.yearResetAtMs[yk]) || 0);
    });
    const allResetAtMs = Math.max(a.allResetAtMs, b.allResetAtMs);
    const updatedAtMs = Math.max(a.updatedAtMs, b.updatedAtMs, allResetAtMs);
    const updatedBy = (b.updatedAtMs >= a.updatedAtMs ? b.updatedBy : a.updatedBy) || a.updatedBy || b.updatedBy;
    return normalizeAnnualResetMetaObj({
      allResetAtMs,
      yearResetAtMs,
      updatedAtMs,
      updatedBy
    });
  }

  function readAllBranchesResetMetaMap() {
    try {
      const raw = rawStorageGet(RESET_META_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function getBranchAnnualResetMeta(branchOpt) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    const map = readAllBranchesResetMetaMap();
    return normalizeAnnualResetMetaObj(map[grp]);
  }

  function saveBranchAnnualResetMeta(branchOpt, metaObj) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    const map = readAllBranchesResetMetaMap();
    map[grp] = mergeAnnualResetMetaObjects(map[grp], metaObj);
    rawStorageSet(RESET_META_STORAGE_KEY, JSON.stringify(map));
    return map[grp];
  }

  function isRecordClearedByAnnualResetMeta(rec, resetMeta) {
    if (!rec || !resetMeta) return false;
    const recMs = Number(rec.updatedAtMs) || Date.parse(rec.updatedAt || rec.createdAt || '') || 0;
    const allCut = Number(resetMeta.allResetAtMs) || 0;
    if (allCut > 0 && recMs <= allCut) return true;
    const beYear = String(rec.beYear || extractBuddhistYearFromRecord(rec.data || rec));
    const yCut = Number(resetMeta.yearResetAtMs?.[beYear]) || 0;
    if (yCut > 0 && recMs <= yCut) return true;
    return false;
  }

  function getVisibleBranchRecords(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    const resetMeta = getBranchAnnualResetMeta(targetBranch);
    return readAllSavedRecordsRaw()
      .filter((r) => {
        if (!r || r._deleted) return false;
        const g = normalizeBranchName(r.ownerGroup) || 'กฟส.บึง';
        if (g !== targetBranch) return false;
        if (isRecordClearedByAnnualResetMeta(r, resetMeta)) return false;
        return true;
      })
      .map((r) => normalizeSavedOutageRecord(r, targetBranch))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }

  function orFetchWithTimeout(url, opts, timeoutMs) {
    const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 20000;
    if (root.PeaCore && typeof root.PeaCore.fetchWithTimeout === 'function') {
      return root.PeaCore.fetchWithTimeout(url, opts || {}, ms);
    }
    const fetchFn = typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
    if (!fetchFn) return Promise.reject(new Error('Fetch unavailable'));
    if (typeof root.AbortController !== 'function' || opts?.signal) {
      return fetchFn(url, opts || {});
    }
    const ctrl = new root.AbortController();
    const timer = safeSetTimeout(() => {
      try { ctrl.abort(); } catch (_e) {}
    }, ms);
    return fetchFn(url, Object.assign({}, opts || {}, { signal: ctrl.signal })).finally(() =>
      safeClearTimeout(timer)
    );
  }

  function resolveBranchCloudApiUrl(branchOpt) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    try {
      if (root.PeaCore && typeof root.PeaCore.getActiveCloudApiUrl === 'function') {
        const u = String(root.PeaCore.getActiveCloudApiUrl(false, grp) || '').trim();
        if (/^https?:\/\//i.test(u)) return u;
      }
      const userUrl = String(
        rawStorageGet('elec_cloud_user_api_url') || rawStorageGet('elec_cloud_api_url') || ''
      ).trim();
      if (/^https?:\/\//i.test(userUrl)) return userUrl;
    } catch (_e) {}
    return FALLBACK_CLOUD_API_URL;
  }

  function getAuthEnvelope() {
    if (root.PeaCore && typeof root.PeaCore.getCloudAuthPayload === 'function') {
      const p = root.PeaCore.getCloudAuthPayload() || {};
      return {
        authUser: String(p.authUser || rawStorageGet('elec_app_current_user') || '').trim(),
        authToken: String(p.authToken || rawStorageGet('elec_app_session_token') || '').trim()
      };
    }
    return {
      authUser: String(rawStorageGet('elec_app_current_user') || '').trim(),
      authToken: String(rawStorageGet('elec_app_session_token') || '').trim()
    };
  }

  async function postGasActionForBranch(payloadObj, branchOpt, timeoutMs) {
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    let apiUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!apiUrl || typeof root.fetch !== 'function') return null;
    const auth = getAuthEnvelope();
    const bodyObj = Object.assign(
      {
        authUser: auth.authUser,
        authToken: auth.authToken,
        group: safeGrp
      },
      payloadObj || {}
    );
    for (let hop = 0; hop < 2; hop++) {
      const res = await orFetchWithTimeout(
        apiUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(bodyObj)
        },
        timeoutMs || 22000
      );
      const json = res ? await res.json().catch(() => null) : null;
      if (json && json.wrongNode === true && json.targetApiUrl && hop === 0) {
        apiUrl = String(json.targetApiUrl).trim();
        continue;
      }
      return { res, json };
    }
    return null;
  }

  function isConfirmedGasPatchSuccess(res, json) {
    if (!res || !res.ok) return false;
    if (!json || typeof json !== 'object') return false;
    if (json.status === 'error' || json.ok === false || json.error || json.unauthorized) return false;
    return true;
  }

  function readPendingSyncBranches() {
    try {
      const raw = rawStorageGet(PENDING_CLOUD_SYNC_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map((x) => normalizeBranchName(x)).filter(Boolean) : [];
    } catch (_e) {
      return [];
    }
  }

  function markBranchPendingCloudSync(branchName) {
    const grp = normalizeBranchName(branchName);
    if (!grp) return;
    const set = new Set(readPendingSyncBranches());
    set.add(grp);
    rawStorageSet(PENDING_CLOUD_SYNC_KEY, JSON.stringify(Array.from(set)));
  }

  function clearBranchPendingCloudSync(branchName) {
    const grp = normalizeBranchName(branchName);
    if (!grp) return;
    const next = readPendingSyncBranches().filter((g) => g !== grp);
    rawStorageSet(PENDING_CLOUD_SYNC_KEY, JSON.stringify(next));
  }

  function buildOutageRadioShardPayload(branchOpt, nowIsoOpt) {
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    const nowIso = nowIsoOpt || new Date().toISOString();
    const resetMeta = getBranchAnnualResetMeta(safeGrp);
    const branchDefaults = readAllBranchDefaultsMap()[safeGrp] || null;
    const allForBranch = readAllSavedRecordsRaw()
      .filter((r) => r && (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === safeGrp)
      .filter((r) => !isRecordClearedByAnnualResetMeta(r, resetMeta))
      .sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));

    const activeList = allForBranch.filter((r) => !r._deleted).slice(0, 80);
    const tombstones = allForBranch.filter((r) => r._deleted).slice(0, 35);
    const compactRecords = [...activeList, ...tombstones].sort(
      (a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0)
    );

    return {
      isSystemRegistry: true,
      isSystemShard: true,
      group: safeGrp,
      ownerGroup: safeGrp,
      moduleVersion: MODULE_VERSION,
      updatedAt: nowIso,
      lastSeenAt: nowIso,
      annualResetMeta: resetMeta,
      branchDefaults,
      recordsJson: JSON.stringify(compactRecords)
    };
  }

  function writeShardPayloadToLocalTechLocMap(shardKey, shardPayload) {
    try {
      const curRaw = rawStorageGet(TECH_LOC_MAP_KEY);
      const curMap = curRaw ? JSON.parse(curRaw) : {};
      curMap[shardKey] = shardPayload;
      rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(curMap));
    } catch (_e) {}
  }

  function ingestOutageRadioFromTechLocMap(externalMapOpt) {
    let locMap = externalMapOpt;
    if (!locMap || typeof locMap !== 'object') {
      try {
        const raw = rawStorageGet(TECH_LOC_MAP_KEY);
        locMap = raw ? JSON.parse(raw) : null;
      } catch (_e) {
        locMap = null;
      }
    }
    if (!locMap || typeof locMap !== 'object') return false;

    const curRecords = readAllSavedRecordsRaw();
    const byId = new Map();
    curRecords.forEach((r) => {
      if (r && r.id) byId.set(String(r.id), r);
    });
    let touched = false;

    Object.keys(locMap).forEach((k) => {
      if (!String(k).startsWith(CLOUD_SHARD_PREFIX)) return;
      const shard = locMap[k];
      if (!shard || typeof shard !== 'object') return;
      const branch =
        normalizeBranchName(String(k).slice(CLOUD_SHARD_PREFIX.length)) ||
        normalizeBranchName(shard.group) ||
        'กฟส.บึง';

      if (shard.annualResetMeta && typeof shard.annualResetMeta === 'object') {
        const beforeMeta = JSON.stringify(getBranchAnnualResetMeta(branch));
        const mergedMeta = saveBranchAnnualResetMeta(branch, shard.annualResetMeta);
        if (JSON.stringify(mergedMeta) !== beforeMeta) touched = true;
      }

      if (shard.branchDefaults && typeof shard.branchDefaults === 'object') {
        const defMap = readAllBranchDefaultsMap();
        const localDefMs = Number(defMap[branch]?.updatedAtMs) || 0;
        const incDefMs = Number(shard.branchDefaults.updatedAtMs) || 0;
        if (incDefMs > localDefMs) {
          defMap[branch] = shard.branchDefaults;
          rawStorageSet(BRANCH_DEFAULTS_STORAGE_KEY, JSON.stringify(defMap));
          touched = true;
        }
      }

      let incomingArr = null;
      if (typeof shard.recordsJson === 'string' && shard.recordsJson.trim()) {
        try {
          const p = JSON.parse(shard.recordsJson);
          if (Array.isArray(p)) incomingArr = p;
        } catch (_e) {}
      } else if (Array.isArray(shard.records)) {
        incomingArr = shard.records;
      }

      const effResetMeta = getBranchAnnualResetMeta(branch);
      if (Array.isArray(incomingArr)) {
        incomingArr.forEach((incRaw) => {
          if (!incRaw || !incRaw.id) return;
          const inc = normalizeSavedOutageRecord(incRaw, branch);
          if (isRecordClearedByAnnualResetMeta(inc, effResetMeta)) return;
          const ex = byId.get(inc.id);
          const exMs = ex ? Number(ex.updatedAtMs) || Date.parse(ex.updatedAt || '') || 0 : -1;
          if (!ex || inc.updatedAtMs > exMs || (inc._deleted && !ex._deleted && inc.updatedAtMs >= exMs)) {
            byId.set(inc.id, inc);
            touched = true;
          }
        });
      }
    });

    // Apply branch reset watermarks against local records
    const allResetMap = readAllBranchesResetMetaMap();
    Array.from(byId.entries()).forEach(([id, rec]) => {
      const grp = normalizeBranchName(rec?.ownerGroup) || 'กฟส.บึง';
      const meta = normalizeAnnualResetMetaObj(allResetMap[grp]);
      if (isRecordClearedByAnnualResetMeta(rec, meta)) {
        byId.delete(id);
        touched = true;
      }
    });

    if (touched) {
      writeAllSavedRecordsRaw(Array.from(byId.values()));
    }
    return touched;
  }

  async function fetchBranchRemoteLocMapFromCloud(branchOpt, timeoutMs) {
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    const apiUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!apiUrl || typeof root.fetch !== 'function') return null;
    const auth = getAuthEnvelope();
    const sep = apiUrl.includes('?') ? '&' : '?';
    const url =
      `${apiUrl}${sep}action=getHistory` +
      `&group=${encodeURIComponent(safeGrp)}` +
      `&authUser=${encodeURIComponent(auth.authUser)}` +
      `&authToken=${encodeURIComponent(auth.authToken)}` +
      `&_t=${Date.now()}`;
    const res = await orFetchWithTimeout(url, { method: 'GET' }, timeoutMs || 15000);
    const json = res ? await res.json().catch(() => null) : null;
    if (!json || typeof json !== 'object') return null;
    if (json.techLocations && typeof json.techLocations === 'object') return json.techLocations;
    const jobs = Array.isArray(json.jobs) ? json.jobs : Array.isArray(json.data) ? json.data : [];
    const reg = jobs.find((j) => j && (j.jobType === 'tech_loc' || j.id === 'TECH_LOC_REGISTRY'));
    return reg && reg.techLocations && typeof reg.techLocations === 'object' ? reg.techLocations : null;
  }

  async function pushBranchOutageRadioShardToCloud(branchOpt) {
    if (isViewerReadOnly()) return false;
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;
    let nowIso = new Date().toISOString();
    let shardPayload = buildOutageRadioShardPayload(safeGrp, nowIso);
    writeShardPayloadToLocalTechLocMap(shardKey, shardPayload);

    try {
      orBroadcastChannel?.postMessage({ type: 'or_records_updated', branch: safeGrp, ts: Date.now() });
    } catch (_e) {}

    markBranchPendingCloudSync(safeGrp);
    if (root.navigator?.onLine === false) return false;

    try {
      try {
        const remoteLocMap = await fetchBranchRemoteLocMapFromCloud(safeGrp, 10000);
        if (remoteLocMap && remoteLocMap[shardKey]) {
          ingestOutageRadioFromTechLocMap({ [shardKey]: remoteLocMap[shardKey] });
        }
      } catch (_e) {}

      nowIso = new Date().toISOString();
      shardPayload = buildOutageRadioShardPayload(safeGrp, nowIso);
      writeShardPayloadToLocalTechLocMap(shardKey, shardPayload);

      if (typeof root.PeaCore?.unlockCloudWrite === 'function') {
        root.PeaCore.unlockCloudWrite(15000);
      }
      const out = await postGasActionForBranch(
        {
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
        },
        safeGrp,
        22000
      );
      if (out && isConfirmedGasPatchSuccess(out.res, out.json)) {
        clearBranchPendingCloudSync(safeGrp);
        if (state.isOpen) renderCloudSyncPillUI();
        return true;
      }
    } catch (_e) {}
    return false;
  }

  async function pullLatestOutageRadioFromCloud(forceNow) {
    if (root.navigator?.onLine === false) return false;
    const requestedBranch = getActiveBranch();
    if (isCloudPullInFlight) {
      if (forceNow || requestedBranch !== inFlightPullBranch) {
        queuedForceCloudPull = true;
        if (!queuedCloudPullDeferred) {
          let resolveFn = null;
          const promise = new Promise((r) => { resolveFn = r; });
          queuedCloudPullDeferred = { promise, resolve: resolveFn };
        }
        return queuedCloudPullDeferred.promise;
      }
      return false;
    }
    const now = Date.now();
    if (!forceNow && now - lastCloudPullAtMs < 8000) {
      return ingestOutageRadioFromTechLocMap();
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) {
      return ingestOutageRadioFromTechLocMap();
    }

    isCloudPullInFlight = true;
    inFlightPullBranch = requestedBranch;
    state.isSyncingCloud = true;
    renderCloudSyncPillUI();

    try {
      const remoteLocMap = await fetchBranchRemoteLocMapFromCloud(requestedBranch, 18000);
      if (remoteLocMap) {
        lastCloudPullAtMs = Date.now();
        try {
          const curLocRaw = rawStorageGet(TECH_LOC_MAP_KEY);
          const curLoc = curLocRaw ? JSON.parse(curLocRaw) : {};
          let locTouched = false;
          Object.keys(remoteLocMap).forEach((rk) => {
            if (String(rk).startsWith(CLOUD_SHARD_PREFIX) && remoteLocMap[rk]) {
              curLoc[rk] = remoteLocMap[rk];
              locTouched = true;
            }
          });
          if (locTouched) rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(curLoc));
        } catch (_e) {}
        const changed = ingestOutageRadioFromTechLocMap(remoteLocMap);
        if (state.isOpen && state.activeTab === 'history') renderHistoryList();
        updateEntryBadgesInHostPages();
        return changed;
      }
    } catch (_e) {
    } finally {
      isCloudPullInFlight = false;
      inFlightPullBranch = '';
      const needFollowUp = queuedForceCloudPull || getActiveBranch() !== requestedBranch;
      const deferred = queuedCloudPullDeferred;
      queuedForceCloudPull = false;
      queuedCloudPullDeferred = null;
      if (needFollowUp && root.navigator?.onLine !== false) {
        pullLatestOutageRadioFromCloud(true)
          .then((val) => deferred?.resolve(val))
          .catch(() => deferred?.resolve(false));
      } else {
        state.isSyncingCloud = false;
        renderCloudSyncPillUI();
        deferred?.resolve(false);
      }
    }
    return false;
  }

  // ================= Passcode Validation (SAMerror) & Excel / PDF Encoders =================
  function verifyProtectedPasscode(inputStr) {
    return String(inputStr ?? '').trim() === PROTECTED_ACTION_PASSCODE;
  }

  function sanitizeSpreadsheetCell(val) {
    const str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) return "'" + str;
    return str;
  }

  function loadExternalScriptOnce(url, globalCheckFn) {
    if (globalCheckFn()) return Promise.resolve(true);
    const doc = root.document;
    if (!doc || typeof doc.createElement !== 'function') return Promise.resolve(false);
    return new Promise((resolve) => {
      const s = doc.createElement('script');
      s.src = url;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(Boolean(globalCheckFn()));
      s.onerror = () => resolve(false);
      (doc.head || doc.body).appendChild(s);
    });
  }

  async function ensureSheetJsLoaded() {
    if (root.XLSX && root.XLSX.utils) return root.XLSX;
    if (sheetJsLoadPromise) return sheetJsLoadPromise;
    const urls = [
      'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
      'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
    ];
    sheetJsLoadPromise = (async () => {
      for (let i = 0; i < urls.length; i++) {
        const ok = await loadExternalScriptOnce(urls[i], () => Boolean(root.XLSX && root.XLSX.utils));
        if (ok) return root.XLSX;
      }
      sheetJsLoadPromise = null;
      return null;
    })();
    return sheetJsLoadPromise;
  }

  async function ensureHtml2CanvasLoaded() {
    if (typeof root.html2canvas === 'function') return root.html2canvas;
    if (html2CanvasLoadPromise) return html2CanvasLoadPromise;
    const urls = [
      'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
      'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
    ];
    html2CanvasLoadPromise = (async () => {
      for (let i = 0; i < urls.length; i++) {
        const ok = await loadExternalScriptOnce(urls[i], () => typeof root.html2canvas === 'function');
        if (ok) return root.html2canvas;
      }
      html2CanvasLoadPromise = null;
      return null;
    })();
    return html2CanvasLoadPromise;
  }

  function utf8ToBytesLocal(str) {
    if (typeof root.TextEncoder === 'function') {
      return new root.TextEncoder().encode(String(str || ''));
    }
    const utf8 = unescape(encodeURIComponent(String(str || '')));
    const out = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) out[i] = utf8.charCodeAt(i);
    return out;
  }

  function base64ToUint8Local(b64) {
    const clean = String(b64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (typeof root.atob === 'function') {
      const bin = root.atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(clean, 'base64'));
    }
    return new Uint8Array(0);
  }

  function encodeSingleJpegA4Pdf14Bytes(jpegDataUrl, pxWidth, pxHeight) {
    if (
      root.PeaFieldSuite &&
      typeof root.PeaFieldSuite.encodeJpegPagesToPdf14Bytes === 'function'
    ) {
      const b64 = String(jpegDataUrl || '').replace(/^data:image\/jpeg;base64,/, '');
      return root.PeaFieldSuite.encodeJpegPagesToPdf14Bytes([
        {
          width: pxWidth || 1588,
          height: pxHeight || 2245,
          jpegBytes: base64ToUint8Local(b64)
        }
      ]);
    }

    const A4_W_PT = 595.28;
    const A4_H_PT = 841.89;
    const jpgBytes = base64ToUint8Local(jpegDataUrl);
    const pxW = Math.max(1, Math.round(Number(pxWidth) || 1588));
    const pxH = Math.max(1, Math.round(Number(pxHeight) || 2245));

    const chunks = [];
    let byteOffset = 0;
    const pushStr = (s) => {
      const b = utf8ToBytesLocal(s);
      chunks.push(b);
      byteOffset += b.length;
    };
    const pushBytes = (b) => {
      chunks.push(b);
      byteOffset += b.length;
    };

    const offsets = [0, 0, 0, 0, 0, 0];
    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    offsets[1] = byteOffset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    offsets[2] = byteOffset;
    pushStr('2 0 obj\n<< /Type /Pages /Count 1 /Kids [ 3 0 R ] >>\nendobj\n');
    offsets[3] = byteOffset;
    pushStr(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT} ${A4_H_PT}] ` +
      `/Resources << /ProcSet [/PDF /ImageC] /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
    );
    const streamCmd = `q\n${A4_W_PT} 0 0 ${A4_H_PT} 0 0 cm\n/Im1 Do\nQ\n`;
    const streamBytes = utf8ToBytesLocal(streamCmd);
    offsets[4] = byteOffset;
    pushStr(`4 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream\nendobj\n');
    offsets[5] = byteOffset;
    pushStr(
      `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`
    );
    pushBytes(jpgBytes);
    pushStr('\nendstream\nendobj\n');

    const xrefStart = byteOffset;
    pushStr('xref\n0 6\n0000000000 65535 f \n');
    for (let id = 1; id <= 5; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const out = new Uint8Array(byteOffset);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  function buildExcelWorkbookDataForBranch(branchOpt, currentFormOpt, yearFilterOpt) {
    const branch = normalizeBranchName(branchOpt) || getActiveBranch();
    const d = normalizeFormPayload(currentFormOpt || state.form, branch);
    const feeders = d.feeders && d.feeders.length ? d.feeders : [{ voltagePrefix: '', feederName: '', fromTo: '' }];

    const s1 = [
      ['การไฟฟ้าส่วนภูมิภาค (PROVINCIAL ELECTRICITY AUTHORITY)', '', '', '', 'วิทยุขอดับไฟ (จฟ.7 - ร.29)', '', '', ''],
      [`ชื่อผู้รับ: ${d.receiverName}`, '', `ตำแหน่ง: ${d.receiverPos}`, '', `วันที่รับ: ${d.recvLogDate}`, '', `ผู้รับ: ${d.recvLogBy}`, ''],
      [`ชื่อผู้ส่ง: ${d.senderName}`, '', `ตำแหน่ง: ${d.senderPos}`, '', `วันที่ส่ง: ${d.sendLogDate}`, '', `ผู้ส่ง: ${d.sendLogBy}`, ''],
      [`วันที่: ${d.docDateText}`, '', '', '', '', '', '', ''],
      [],
      [`เลขที่: ${d.docNumber}`, '', '', '', '', '', '', ''],
      [`ด้วยการไฟฟ้า ${d.peaBranch} จะขอดับไฟเพื่อปฏิบัติงานในระบบจำหน่ายแรงสูงสถานีไฟฟ้า ${d.substation}`, '', '', '', '', '', '', ''],
      [`ตามแผนผังสังเขปแนบ จำนวน ${d.mapSheets} แผ่น ดังนี้`, '', '', '', '', '', '', ''],
      ['ลำดับ', 'ฟีดเดอร์', 'ว.ด.ป.', 'เวลาตั้งแต่', 'เวลาถึง', 'ลักษณะงานที่ปฏิบัติ, ปริมาณงานและสถานที่', 'ขอดับไฟจาก-ถึง (รหัสอุปกรณ์หรือสถานที่ปลด DDE)', 'ผู้ควบคุม']
    ];

    feeders.forEach((f, idx) => {
      s1.push([
        idx + 1,
        sanitizeSpreadsheetCell(f.feederName),
        idx === 0 ? sanitizeSpreadsheetCell(d.outageDateText) : '',
        idx === 0 ? sanitizeSpreadsheetCell(d.timeStart) : '',
        idx === 0 ? sanitizeSpreadsheetCell(d.timeEnd) : '',
        idx === 0 ? sanitizeSpreadsheetCell(d.workDesc) : '',
        sanitizeSpreadsheetCell(f.fromTo),
        idx === 0 ? sanitizeSpreadsheetCell(d.controller) : ''
      ]);
    });

    s1.push([]);
    s1.push([`ผู้ประสานงานการดับไฟ ชื่อ: ${sanitizeSpreadsheetCell(d.coordinatorName)}`, '', '', '', `ตำแหน่ง: ${sanitizeSpreadsheetCell(d.coordinatorPos)}`, '', '', '']);
    feeders.forEach((f, idx) => {
      s1.push([idx === 0 ? 'บริเวณไฟดับ' : '', sanitizeSpreadsheetCell(formatOutageAreaLine(f)), '', '', '', '', '', '']);
    });
    s1.push([]);
    s1.push([`หมายเลข e-Respond: ${sanitizeSpreadsheetCell(d.eRespondNo)}`, '', '', '', '', '', '', '']);
    s1.push([
      `ปลด DDE โดย: [${d.ddeHotline ? 'X' : ' '}] วิธีฮอทไลน์   [${d.ddeDead ? 'X' : ' '}] ดับไฟปลด`,
      '', '', '', '',
      `(${sanitizeSpreadsheetCell(d.signerName)})`, '', ''
    ]);
    s1.push([
      `${sanitizeSpreadsheetCell(d.egatLabel || 'แจ้ง กฟผ.ดับไฟ')}: [${d.egatNotify ? 'X' : ' '}]`,
      '', '', '', '',
      sanitizeSpreadsheetCell(d.signerPos), '', ''
    ]);
    s1.push([`ประกาศดับไฟบน web : ${sanitizeSpreadsheetCell(d.webNotice)}`, '', '', '', '', '', '', '']);

    let branchRecords = getVisibleBranchRecords(branch);
    const cleanYear = String(yearFilterOpt || '').trim();
    if (cleanYear && cleanYear !== 'ALL') {
      branchRecords = branchRecords.filter((r) => String(r.beYear) === cleanYear);
    }

    let maxFeeders = Math.max(2, feeders.length);
    branchRecords.forEach((rec) => {
      const len = rec.data?.feeders?.length || 1;
      if (len > maxFeeders) maxFeeders = len;
    });

    const headerRow = [
      'ลำดับบันทึก', 'สาขา กฟส.', 'ปี พ.ศ.', 'วันที่ออกเอกสาร', 'เลขที่เอกสาร', 'การไฟฟ้า', 'สถานีไฟฟ้า',
      'จำนวนแผนผัง (แผ่น)', 'ว.ด.ป. ที่ขอดับไฟ', 'เวลาตั้งแต่', 'เวลาถึง',
      'ลักษณะงานที่ปฏิบัติ', 'ผู้ควบคุม', 'จำนวนฟีดเดอร์'
    ];
    for (let i = 1; i <= maxFeeders; i++) {
      headerRow.push(`ลำดับ ${i}: แรงดัน`, `ลำดับ ${i}: ฟีดเดอร์`, `ลำดับ ${i}: ขอดับไฟจาก-ถึง`);
    }
    headerRow.push(
      'ผู้ประสานงานการดับไฟ', 'ตำแหน่งผู้ประสานงาน', 'ชื่อผู้รับ', 'ตำแหน่งผู้รับ',
      'ชื่อผู้ส่ง / ผู้ลงนาม', 'ตำแหน่งผู้ส่ง', 'หมายเลข e-Respond',
      'ปลด DDE ฮอทไลน์', 'ปลด DDE ดับไฟปลด', 'แจ้ง กฟผ.ดับไฟ', 'บันทึก/แก้ไขเมื่อ'
    );

    const s2 = [headerRow];
    const sourceRows = branchRecords.length > 0
      ? branchRecords
      : [{ beYear: extractBuddhistYearFromRecord(d), updatedAt: new Date().toISOString(), data: d }];

    sourceRows.forEach((rec, idx) => {
      const rd = normalizeFormPayload(rec.data, branch);
      const rFeeders = rd.feeders || [];
      const row = [
        idx + 1,
        sanitizeSpreadsheetCell(branch),
        sanitizeSpreadsheetCell(rec.beYear || extractBuddhistYearFromRecord(rd)),
        sanitizeSpreadsheetCell(rd.docDateText),
        sanitizeSpreadsheetCell(rd.docNumber),
        sanitizeSpreadsheetCell(rd.peaBranch),
        sanitizeSpreadsheetCell(rd.substation),
        sanitizeSpreadsheetCell(rd.mapSheets),
        sanitizeSpreadsheetCell(rd.outageDateText),
        sanitizeSpreadsheetCell(rd.timeStart),
        sanitizeSpreadsheetCell(rd.timeEnd),
        sanitizeSpreadsheetCell(rd.workDesc),
        sanitizeSpreadsheetCell(rd.controller),
        rFeeders.length
      ];
      for (let i = 0; i < maxFeeders; i++) {
        const rf = rFeeders[i];
        row.push(
          rf ? sanitizeSpreadsheetCell(rf.voltagePrefix || '') : '',
          rf ? sanitizeSpreadsheetCell(rf.feederName || '') : '',
          rf ? sanitizeSpreadsheetCell(rf.fromTo || '') : ''
        );
      }
      row.push(
        sanitizeSpreadsheetCell(rd.coordinatorName),
        sanitizeSpreadsheetCell(rd.coordinatorPos),
        sanitizeSpreadsheetCell(rd.receiverName),
        sanitizeSpreadsheetCell(rd.receiverPos),
        sanitizeSpreadsheetCell(rd.signerName || rd.senderName),
        sanitizeSpreadsheetCell(rd.signerPos || rd.senderPos),
        sanitizeSpreadsheetCell(rd.eRespondNo),
        rd.ddeHotline ? 'ใช่' : '-',
        rd.ddeDead ? 'ใช่' : '-',
        rd.egatNotify ? 'ใช่' : '-',
        sanitizeSpreadsheetCell(rec.updatedAt || '')
      );
      s2.push(row);
    });

    return { sheet1Rows: s1, sheet2Rows: s2, maxFeeders, recordCount: branchRecords.length };
  }

  // ================= Workspace State =================
  const state = {
    isOpen: false,
    activeTab: 'form', // 'form' | 'history'
    adminSelectedBranch: '',
    currentRecordId: '',
    form: null,
    highlightPreview: true,
    zoomMode: 'fit', // 'fit' | 'manual'
    manualZoom: 1,
    accordionOpen: false,
    historyQuery: '',
    historyYear: 'ALL',
    pmPickerQuery: '',
    scadaPinPickerFeederId: '',
    scadaPinPickerQuery: '',
    pendingProtectedAction: '', // 'excel' | 'annual_reset'
    deleteTargetRecordId: '',
    isSaving: false,
    isSyncingCloud: false,
    isExportingPdf: false
  };

  function showToast(msg) {
    const text = String(msg || '').trim();
    if (!text) return;
    const toastEl = root.document?.getElementById?.('orWorkspaceToast');
    if (toastEl && state.isOpen) {
      toastEl.textContent = text;
      toastEl.classList.remove('opacity-0', 'pointer-events-none', 'translate-y-2');
      toastEl.classList.add('opacity-100', 'translate-y-0');
      safeClearTimeout(toastEl.__hideTimer);
      toastEl.__hideTimer = safeSetTimeout(() => {
        toastEl.classList.add('opacity-0', 'pointer-events-none', 'translate-y-2');
        toastEl.classList.remove('opacity-100', 'translate-y-0');
      }, 3000);
      return;
    }
    if (typeof root.showToast === 'function') {
      try { root.showToast(text); return; } catch (_e) {}
    }
  }

  function updateEntryBadgesInHostPages() {
    if (isTechHostPage()) return;
    const doc = root.document;
    if (!doc || typeof doc.getElementById !== 'function') return;
    const cnt = getVisibleBranchRecords().length;
    ['orMainSavedCountBadge', 'orPmHeaderCountBadge'].forEach((id) => {
      const el = doc.getElementById(id);
      if (!el) return;
      el.textContent = String(cnt);
      el.classList.toggle('hidden', !(cnt > 0));
    });
  }

  // ================= Dedicated Styles & Print Isolation =================
  function injectOutageRadioStyles() {
    const doc = root.document;
    if (!doc || typeof doc.getElementById !== 'function' || doc.getElementById('peaOutageRadioStyles')) {
      return;
    }
    const style = doc.createElement('style');
    style.id = 'peaOutageRadioStyles';
    style.textContent = `
      #peaOutageRadioOverlay {
        font-family: 'Prompt', 'Sarabun', sans-serif;
        z-index: 1465 !important;
      }
      #peaOutageRadioOverlay.hidden,
      #peaOutageRadioOverlay .hidden {
        display: none !important;
      }
      #orExportPdfModal,
      #orPmPlanPickerModal,
      #orScadaPinPickerModal,
      #orBranchDefaultsModal,
      #orDeleteConfirmModal {
        z-index: 1480 !important;
      }
      #orProtectedActionModal {
        z-index: 1485 !important;
      }
      #orWorkspaceToast {
        z-index: 1495 !important;
        right: 1.25rem;
      }
      /* Scoped utilities not present in precompiled pea-tailwind.css */
      #peaOutageRadioOverlay .bg-\\[\\#742882\\] { background-color: #742882; }
      #peaOutageRadioOverlay .hover\\:bg-\\[\\#5e1f6a\\]:hover { background-color: #5e1f6a; }
      #peaOutageRadioOverlay .text-\\[\\#742882\\] { color: #742882; }
      #peaOutageRadioOverlay .bg-\\[\\#323639\\] { background-color: #323639; }
      #peaOutageRadioOverlay .border-\\[\\#323639\\] { border-color: #323639; }
      #peaOutageRadioOverlay .border-t-4 { border-top-width: 4px; border-top-style: solid; }
      #peaOutageRadioOverlay .bg-indigo-800 { background-color: #3730a3; }
      #peaOutageRadioOverlay .bg-sky-800 { background-color: #075985; }
      #peaOutageRadioOverlay .bg-emerald-800 { background-color: #065f46; }
      #peaOutageRadioOverlay .bg-purple-950\\/80 { background-color: rgba(59, 7, 100, 0.8); }
      #peaOutageRadioOverlay .bg-sky-50\\/80 { background-color: rgba(240, 249, 255, 0.8); }
      #peaOutageRadioOverlay .bg-slate-50\\/40 { background-color: rgba(248, 250, 252, 0.4); }
      #peaOutageRadioOverlay .hover\\:border-purple-300:hover { border-color: #d8b4fe; }
      #peaOutageRadioOverlay .hover\\:border-sky-400:hover { border-color: #38bdf8; }
      #peaOutageRadioOverlay .accent-purple-700 { accent-color: #7e22ce; }
      #peaOutageRadioOverlay .outline-none { outline: 2px solid transparent; outline-offset: 2px; }
      #peaOutageRadioOverlay .focus\\:ring-purple-500:focus { box-shadow: 0 0 0 2px rgba(168, 85, 247, 0.45); border-color: #a855f7; }
      #peaOutageRadioOverlay .max-h-\\[86vh\\] { max-height: 86vh; }
      #peaOutageRadioOverlay .max-h-\\[84vh\\] { max-height: 84vh; }
      #peaOutageRadioOverlay .min-w-\\[48px\\] { min-width: 48px; }
      #peaOutageRadioOverlay .mx-1\\.5 { margin-left: 0.375rem; margin-right: 0.375rem; }
      #peaOutageRadioOverlay .p-10 { padding: 2.5rem; }
      #peaOutageRadioOverlay .translate-y-2 { transform: translateY(0.5rem); }
      #peaOutageRadioOverlay .translate-y-0 { transform: translateY(0); }
      @media (min-width: 640px) {
        #peaOutageRadioOverlay .sm\\:col-span-8 { grid-column: span 8 / span 8; }
        #peaOutageRadioOverlay .sm\\:grid-cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
      }
      @media (min-width: 768px) {
        #peaOutageRadioOverlay .md\\:col-span-2 { grid-column: span 2 / span 2; }
        #peaOutageRadioOverlay .md\\:col-span-3 { grid-column: span 3 / span 3; }
        #peaOutageRadioOverlay .md\\:col-span-5 { grid-column: span 5 / span 5; }
        #peaOutageRadioOverlay .md\\:col-span-6 { grid-column: span 6 / span 6; }
        #peaOutageRadioOverlay .md\\:col-span-7 { grid-column: span 7 / span 7; }
        #peaOutageRadioOverlay .md\\:items-center { align-items: center; }
        #peaOutageRadioOverlay .md\\:pt-5 { padding-top: 1.25rem; }
      }
      /* Official A4 Sheet Scoped Layout & Arbitrary Utilities (Live Preview + Offscreen PDF + Print Stage) */
      .pea-or-a4-sheet .col-span-4 { grid-column: span 4 / span 4; }
      .pea-or-a4-sheet .col-span-6 { grid-column: span 6 / span 6; }
      .pea-or-a4-sheet .col-span-8 { grid-column: span 8 / span 8; }
      .pea-or-a4-sheet .col-span-10 { grid-column: span 10 / span 10; }
      .pea-or-a4-sheet .border-b-\\[1\\.8px\\] { border-bottom-width: 1.8px; border-bottom-style: solid; }
      .pea-or-a4-sheet .border-r-\\[1\\.3px\\] { border-right-width: 1.3px; border-right-style: solid; }
      .pea-or-a4-sheet .border-dotted { border-style: dotted; }
      .pea-or-a4-sheet .gap-x-0\\.5 { column-gap: 0.125rem; }
      .pea-or-a4-sheet .gap-x-1 { column-gap: 0.25rem; }
      .pea-or-a4-sheet .pl-6 { padding-left: 1.5rem; }
      .pea-or-a4-sheet .pl-7 { padding-left: 1.75rem; }
      .pea-or-a4-sheet .pl-8 { padding-left: 2rem; }
      .pea-or-a4-sheet .pl-10 { padding-left: 2.5rem; }
      .pea-or-a4-sheet .pl-11 { padding-left: 2.75rem; }
      .pea-or-a4-sheet .pl-14 { padding-left: 3.5rem; }
      .pea-or-a4-sheet .pl-16 { padding-left: 4rem; }
      .pea-or-a4-sheet .pr-2\\.5 { padding-right: 0.625rem; }
      .pea-or-a4-sheet .pr-6 { padding-right: 1.5rem; }
      .pea-or-a4-sheet .text-\\[11\\.2px\\] { font-size: 11.2px; }
      .pea-or-a4-sheet .text-\\[11\\.6px\\] { font-size: 11.6px; }
      .pea-or-a4-sheet .text-\\[12px\\] { font-size: 12px; }
      .pea-or-a4-sheet .text-\\[12\\.2px\\] { font-size: 12.2px; }
      .pea-or-a4-sheet .text-\\[12\\.5px\\] { font-size: 12.5px; }
      .pea-or-a4-sheet .text-\\[17\\.5px\\] { font-size: 17.5px; }
      .pea-or-a4-sheet .min-h-\\[16px\\] { min-height: 16px; }
      .pea-or-a4-sheet .min-w-\\[85px\\] { min-width: 85px; }
      .pea-or-a4-sheet .min-w-\\[92px\\] { min-width: 92px; }
      .pea-or-a4-sheet .min-w-\\[95px\\] { min-width: 95px; }
      .pea-or-a4-sheet .min-w-\\[115px\\] { min-width: 115px; }
      .pea-or-a4-sheet .min-w-\\[130px\\] { min-width: 130px; }
      .pea-or-a4-sheet .min-w-\\[165px\\] { min-width: 165px; }
      .pea-or-a4-sheet .min-w-\\[175px\\] { min-width: 175px; }
      .pea-or-a4-sheet .w-\\[44px\\] { width: 44px; }
      .pea-or-a4-sheet .w-\\[48px\\] { width: 48px; }
      .pea-or-a4-sheet .w-\\[54px\\] { width: 54px; }
      .pea-or-a4-sheet .w-\\[66px\\] { width: 66px; }
      .pea-or-a4-sheet .w-\\[68px\\] { width: 68px; }
      .pea-or-a4-sheet .w-\\[82px\\] { width: 82px; }
      .pea-or-a4-sheet .w-\\[85px\\] { width: 85px; }
      .pea-or-a4-sheet .w-\\[115px\\] { width: 115px; }
      .pea-or-a4-sheet .w-\\[120px\\] { width: 120px; }
      .pea-or-a4-sheet .w-\\[125px\\] { width: 125px; }
      .pea-or-a4-sheet .w-\\[135px\\] { width: 135px; }
      .pea-or-a4-sheet .w-\\[165px\\] { width: 165px; }
      .pea-or-a4-sheet .w-\\[210px\\] { width: 210px; }
      .pea-or-a4-sheet .w-\\[265px\\] { width: 265px; }
      #or-pdf-viewer-canvas {
        background-color: #525659;
        width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
        padding: 18px 10px 24px 10px;
        -webkit-overflow-scrolling: touch;
      }
      #or-a4-scale-box {
        position: relative;
        margin: 0 auto;
        transform-origin: top left;
      }
      .pea-or-a4-sheet {
        font-family: 'Sarabun', sans-serif !important;
        width: 794px !important;
        min-width: 794px !important;
        max-width: 794px !important;
        min-height: 1123px !important;
        background: #ffffff;
        color: #000000;
        padding: 22px 40px 20px 42px;
        box-shadow: 0 10px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.28);
        position: relative;
        font-size: 13px;
        line-height: 1.4;
        transform-origin: top left;
        box-sizing: border-box;
      }
      .pea-or-logo-img {
        max-width: 138px;
        max-height: 68px;
        width: auto;
        height: auto;
        display: block;
        object-fit: contain;
      }
      .pea-or-a4-sheet.compact-a4 {
        padding: 16px 38px 14px 40px;
        font-size: 12.2px;
        line-height: 1.3;
      }
      .pea-or-a4-sheet.compact-a4 .pea-or-logo-img {
        max-height: 58px;
      }
      .pea-or-a4-sheet.compact-a4 .or-sec-gap {
        margin-top: 3px !important;
        margin-bottom: 3px !important;
      }
      .pea-or-a4-sheet.compact-a4 .pea-or-table th,
      .pea-or-a4-sheet.compact-a4 .pea-or-table td {
        padding: 3px 4px !important;
      }
      .pea-or-a4-sheet.ultra-compact-a4 {
        padding: 12px 34px 12px 36px;
        font-size: 11.4px;
        line-height: 1.22;
      }
      .pea-or-a4-sheet.ultra-compact-a4 .pea-or-logo-img {
        max-height: 50px;
      }
      .pea-or-a4-sheet.ultra-compact-a4 .or-sec-gap {
        margin-top: 2px !important;
        margin-bottom: 2px !important;
      }
      .pea-or-a4-sheet.ultra-compact-a4 .pea-or-table th,
      .pea-or-a4-sheet.ultra-compact-a4 .pea-or-table td {
        padding: 2px 3px !important;
      }
      .pea-or-a4-sheet .or-hl-red {
        color: #dc2626;
        font-weight: 600;
      }
      .pea-or-a4-sheet.official-black-mode,
      .pea-or-a4-sheet.official-black-mode * {
        color: #000000 !important;
      }
      .pea-or-dot-field {
        display: inline-block;
        border-bottom: 1px dotted #1e293b;
        padding: 0 4px;
        min-height: 17px;
        line-height: 1.22;
        vertical-align: baseline;
      }
      .pea-or-table {
        width: 100%;
        border-collapse: collapse;
        border: 1.8px solid #000000;
        table-layout: fixed;
      }
      .pea-or-table th,
      .pea-or-table td {
        border: 1.2px solid #000000;
        padding: 4px 5px;
        vertical-align: middle;
        word-wrap: break-word;
        overflow-wrap: anywhere;
      }
      .pea-or-table thead th {
        font-weight: 600;
        text-align: center;
        background: #ffffff;
        line-height: 1.25;
      }
      .pea-or-chk {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 15px;
        height: 15px;
        border: 1.3px solid #000000;
        vertical-align: middle;
        font-size: 11.5px;
        font-weight: 700;
        line-height: 1;
        margin: 0 3px;
        background: #fff;
      }
      #peaOutageRadioPrintStage {
        display: none;
      }
      @page {
        size: A4 portrait;
        margin: 0;
      }
      @media print {
        body.pea-or-printing {
          background: #ffffff !important;
          margin: 0 !important;
          padding: 0 !important;
        }
        body.pea-or-printing > *:not(#peaOutageRadioPrintStage) {
          display: none !important;
        }
        body.pea-or-printing > #peaOutageRadioPrintStage {
          display: block !important;
          width: 210mm !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        body.pea-or-printing #peaOutageRadioPrintStage .pea-or-a4-sheet {
          width: 210mm !important;
          min-width: 210mm !important;
          max-width: 210mm !important;
          min-height: 296mm !important;
          box-shadow: none !important;
          margin: 0 !important;
          page-break-inside: avoid !important;
        }
      }
    `;
    (doc.head || doc.body).appendChild(style);
  }

  // ================= Official จฟ.7 - ร.29 A4 Document HTML Builder =================
  function buildOfficialA4SheetHtml(formObj, options) {
    const d = normalizeFormPayload(formObj || state.form, getActiveBranch());
    const opts = options && typeof options === 'object' ? options : {};
    const highlightMode = opts.highlight !== undefined ? Boolean(opts.highlight) : Boolean(state.highlightPreview);
    const sheetIdAttr = opts.sheetId ? ` id="${escapeHtml(opts.sheetId)}"` : '';
    const feeders = d.feeders && d.feeders.length > 0
      ? d.feeders
      : [{ id: 'f0', voltagePrefix: '', feederName: '', fromTo: '', pinIds: [] }];
    const rowCount = feeders.length;

    let sizeCls = '';
    if (rowCount >= 5) sizeCls = ' ultra-compact-a4';
    else if (rowCount >= 3) sizeCls = ' compact-a4';
    const modeCls = highlightMode ? '' : ' official-black-mode';

    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);

    const tableRowsHtml = feeders
      .map((f, idx) => {
        const theme = getSeqTheme(idx);
        const seqStyle = highlightMode ? `color:${theme.hex};font-weight:700;` : 'color:#000000;font-weight:600;';
        const seqDetailStyle = highlightMode ? `color:${theme.hex};font-weight:600;` : 'color:#000000;';
        if (idx === 0) {
          return `
            <tr>
              <td class="text-center tabular-nums" style="${seqStyle}">${idx + 1}</td>
              <td class="text-center" style="${seqStyle}">${escapeHtml(f.feederName)}</td>
              <td rowspan="${rowCount}" class="text-center or-hl-red">${escapeHtml(d.outageDateText)}</td>
              <td rowspan="${rowCount}" class="text-center or-hl-red tabular-nums">${escapeHtml(d.timeStart)}</td>
              <td rowspan="${rowCount}" class="text-center or-hl-red tabular-nums">${escapeHtml(d.timeEnd)}</td>
              <td rowspan="${rowCount}" class="text-center or-hl-red whitespace-pre-line leading-snug">${escapeHtml(d.workDesc)}</td>
              <td class="text-center text-[11.2px] leading-snug whitespace-pre-line" style="${seqDetailStyle}">${escapeHtml(f.fromTo)}</td>
              <td rowspan="${rowCount}" class="text-center or-hl-red">${escapeHtml(d.controller)}</td>
            </tr>
          `;
        }
        return `
          <tr>
            <td class="text-center tabular-nums" style="${seqStyle}">${idx + 1}</td>
            <td class="text-center" style="${seqStyle}">${escapeHtml(f.feederName)}</td>
            <td class="text-center text-[11.2px] leading-snug whitespace-pre-line" style="${seqDetailStyle}">${escapeHtml(f.fromTo)}</td>
          </tr>
        `;
      })
      .join('');

    const areaLinesHtml = feeders
      .map((f, idx) => {
        const lineText = formatOutageAreaLine(f);
        const theme = getSeqTheme(idx);
        const st = highlightMode ? `color:${theme.hex};font-weight:600;` : 'color:#000000;';
        return `<div class="min-h-[16px] border-b border-dotted border-slate-300" style="${st}">${escapeHtml(lineText)}</div>`;
      })
      .join('');

    const signerDisp = d.signerName || d.senderName || '';
    const signerPosDisp = d.signerPos || d.senderPos || '';

    return `
      <div${sheetIdAttr} class="pea-or-a4-sheet${sizeCls}${modeCls}" data-or-feeder-count="${rowCount}">
        <!-- 1. หัวโลโก้ PEA (จากใบรายงานเหตุการณ์) & ชื่อเอกสาร -->
        <div class="relative flex items-end justify-between pb-1.5">
          <div class="flex flex-col items-start min-w-[165px]">
            <img src="${logoSrc}" alt="การไฟฟ้าส่วนภูมิภาค" class="pea-or-logo-img" onerror="this.onerror=null;this.src='${fallbackSvg}';">
          </div>
          <div class="absolute left-0 right-0 bottom-2 text-center pointer-events-none">
            <span class="text-[17.5px] font-bold tracking-wide">วิทยุขอดับไฟ</span>
          </div>
          <div class="w-[120px]"></div>
        </div>

        <!-- 2. ตารางหัวรับ-ส่งวิทยุ (ซ้าย 58% / ขวา 42%) -->
        <div class="grid grid-cols-12 border-b-[1.8px] border-black text-[12.5px]">
          <div class="col-span-7 pr-2.5 pb-1.5 border-r-[1.3px] border-black space-y-1">
            <div class="flex items-baseline gap-1 flex-wrap">
              <span>ชื่อผู้รับ.....</span>
              <span class="pea-or-dot-field flex-1 min-w-[130px] or-hl-red">${escapeHtml(d.receiverName)}</span>
              <span>ตำแหน่ง .....</span>
              <span class="pea-or-dot-field min-w-[85px] or-hl-red">${escapeHtml(d.receiverPos)}</span>
            </div>
            <div class="flex items-baseline gap-1 flex-wrap">
              <span>ชื่อผู้ส่ง.....</span>
              <span class="pea-or-dot-field flex-1 min-w-[130px]">${escapeHtml(d.senderName)}</span>
              <span>ตำแหน่ง...</span>
              <span class="pea-or-dot-field min-w-[85px]">${escapeHtml(d.senderPos)}</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span>วันที่</span>
              <span class="pea-or-dot-field min-w-[175px] or-hl-red">${escapeHtml(d.docDateText)}</span>
            </div>
          </div>
          <div class="col-span-5 pl-2.5 pb-1.5 space-y-1">
            <div class="flex items-baseline gap-1">
              <span>วันที่รับ</span>
              <span class="pea-or-dot-field flex-1">${escapeHtml(d.recvLogDate)}</span>
              <span>ผู้รับ</span>
              <span class="pea-or-dot-field w-[82px]">${escapeHtml(d.recvLogBy)}</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span>วันที่ส่ง</span>
              <span class="pea-or-dot-field flex-1">${escapeHtml(d.sendLogDate)}</span>
              <span>ผู้ส่ง</span>
              <span class="pea-or-dot-field w-[82px]">${escapeHtml(d.sendLogBy)}</span>
            </div>
          </div>
        </div>

        <!-- 3. ความนำ เลขที่ / การไฟฟ้า / สถานีไฟฟ้า -->
        <div class="or-sec-gap mt-1.5 mb-1.5 space-y-0.5 text-[12.5px]">
          <div class="flex items-baseline gap-1">
            <span>เลขที่</span>
            <span class="pea-or-dot-field w-[125px]">${escapeHtml(d.docNumber)}</span>
          </div>
          <div class="pl-11 flex items-baseline flex-wrap gap-x-1">
            <span>ด้วยการไฟฟ้า</span>
            <span class="pea-or-dot-field min-w-[92px] text-center">${escapeHtml(d.peaBranch)}</span>
            <span>จะขอดับไฟเพื่อปฏิบัติงานในระบบจำหน่ายแรงสูงสถานีไฟฟ้า</span>
            <span class="pea-or-dot-field min-w-[115px] text-center or-hl-red">${escapeHtml(d.substation)}</span>
          </div>
          <div class="flex items-baseline gap-1">
            <span>ตามแผนผังสังเขปแนบ จำนวน</span>
            <span class="pea-or-dot-field w-[54px] text-center or-hl-red tabular-nums">${escapeHtml(d.mapSheets)}</span>
            <span>แผ่น ดังนี้</span>
          </div>
        </div>

        <!-- 4. ตารางหลัก 8 คอลัมน์ (รองรับ 1..N ลำดับฟีดเดอร์) -->
        <table class="pea-or-table text-[12px]">
          <thead>
            <tr>
              <th rowspan="2" style="width: 6%;">ลำดับ</th>
              <th rowspan="2" style="width: 12%;">ฟีดเดอร์</th>
              <th rowspan="2" style="width: 16%;">ว.ด.ป.</th>
              <th colspan="2" style="width: 15%;">เวลา</th>
              <th rowspan="2" style="width: 18%;">ลักษณะงานที่ปฏิบัติ,<br>ปริมาณงานและ<br>สถานที่</th>
              <th rowspan="2" style="width: 24%;">ขอดับไฟจาก-ถึง<br>(รหัสอุปกรณ์หรือ<br>สถานที่ปลด DDE)</th>
              <th rowspan="2" style="width: 9%;">ผู้ควบคุม</th>
            </tr>
            <tr>
              <th style="width: 7.5%;">ตั้งแต่</th>
              <th style="width: 7.5%;">ถึง</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>

        <!-- 5. ผู้ประสานงาน & บริเวณไฟดับ (เชื่อม 1..N ลำดับอัตโนมัติ) -->
        <div class="or-sec-gap mt-1.5 space-y-1 text-[12.2px]">
          <div class="grid grid-cols-12 items-baseline gap-2">
            <div class="col-span-8 flex items-baseline gap-1">
              <span>ผู้ประสานงานการดับไฟ ชื่อ.</span>
              <span class="pea-or-dot-field flex-1 or-hl-red">${escapeHtml(d.coordinatorName)}</span>
            </div>
            <div class="col-span-4 flex items-baseline gap-1">
              <span>ตำแหน่ง</span>
              <span class="pea-or-dot-field flex-1 or-hl-red">${escapeHtml(d.coordinatorPos)}</span>
            </div>
          </div>

          <div class="grid grid-cols-12 items-start pt-0.5">
            <div class="col-span-2 font-bold text-right pr-2.5 pt-0.5">บริเวณไฟดับ</div>
            <div class="col-span-10 space-y-0.5 text-[11.6px]">
              ${areaLinesHtml}
            </div>
          </div>
        </div>

        <!-- 6. e-Respond / ปลด DDE / แจ้ง กฟผ. / ลายเซ็นผู้ส่ง -->
        <div class="or-sec-gap mt-2 grid grid-cols-12 text-[12.2px] items-start">
          <div class="col-span-7 pl-8 space-y-1">
            <div class="flex items-baseline gap-1">
              <span>หมายเลข e-Respond</span>
              <span class="pea-or-dot-field w-[135px]">${escapeHtml(d.eRespondNo)}</span>
            </div>
            <div class="flex items-center gap-4 flex-wrap">
              <span class="inline-flex items-center gap-1">
                <span>ปลด DDE โดย</span>
                <span class="pea-or-chk">${d.ddeHotline ? '✓' : ''}</span>
                <span>วิธีฮอทไลน์</span>
              </span>
              <span class="inline-flex items-center gap-1">
                <span class="pea-or-chk">${d.ddeDead ? '✓' : ''}</span>
                <span>ดับไฟปลด</span>
              </span>
            </div>
            <div class="flex items-center gap-2">
              <span class="or-hl-red">${escapeHtml(d.egatLabel || 'แจ้ง กฟผ.ดับไฟ')}</span>
              <span class="pea-or-chk">${d.egatNotify ? '✓' : ''}</span>
            </div>
            <div>
              <span>ประกาศดับไฟบน web : </span><span>${escapeHtml(d.webNotice || 'www.pea.co.th')}</span>
            </div>
          </div>

          <div class="col-span-5 pt-4 text-center space-y-0.5">
            <div>.......................................................</div>
            <div>(<span>${escapeHtml(signerDisp)}</span>)</div>
            <div>${escapeHtml(signerPosDisp)}</div>
          </div>
        </div>

        <!-- 7. สำหรับแผนกควบคุมการจ่ายไฟ (ผคฟ.) กฟก.2 -->
        <div class="or-sec-gap mt-2 text-[12px] space-y-0.5">
          <div class="underline font-semibold">สำหรับแผนกควบคุมการจ่ายไฟ (ผคฟ.) กฟก.2</div>
          <div class="pl-7">เรียน <span>${escapeHtml(d.dispatchTo || 'อก.ปบ.(ก.2)')}</span></div>
          <div class="pl-14">ผคฟ.พิจารณาแล้วเห็นควร</div>

          <div class="pl-7 flex items-baseline flex-wrap gap-x-0.5">
            <span>.../...อนุมัติให้ดับไฟตามคำขอข้อ</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw1Item)}</span>
            <span>ฟีดเดอร์</span>
            <span class="pea-or-dot-field w-[68px] text-center">${escapeHtml(d.sw1Feeder)}</span>
            <span>จาก</span>
            <span class="pea-or-dot-field w-[85px] text-center">${escapeHtml(d.sw1From)}</span>
            <span>ถึง</span>
            <span class="pea-or-dot-field flex-1 min-w-[85px] text-center">${escapeHtml(d.sw1To)}</span>
          </div>
          <div class="pl-10 flex items-baseline flex-wrap gap-x-0.5">
            <span>ในวันที่</span>
            <span class="pea-or-dot-field w-[66px] text-center">${escapeHtml(d.sw1Date)}</span>
            <span>ตั้งแต่เวลา</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw1TimeStart)}</span>
            <span>น. ถึง</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw1TimeEnd)}</span>
            <span>น. ตามใบสั่งทำสวิชชิ่งเลขที่</span>
            <span class="pea-or-dot-field flex-1 min-w-[95px] text-center">${escapeHtml(d.sw1OrderNo)}</span>
          </div>

          <div class="pl-7 flex items-baseline flex-wrap gap-x-0.5">
            <span>.../...อนุมัติให้ดับไฟตามคำขอข้อ</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw2Item)}</span>
            <span>ฟีดเดอร์</span>
            <span class="pea-or-dot-field w-[68px] text-center">${escapeHtml(d.sw2Feeder)}</span>
            <span>จาก</span>
            <span class="pea-or-dot-field w-[85px] text-center">${escapeHtml(d.sw2From)}</span>
            <span>ถึง</span>
            <span class="pea-or-dot-field flex-1 min-w-[85px] text-center">${escapeHtml(d.sw2To)}</span>
          </div>
          <div class="pl-10 flex items-baseline flex-wrap gap-x-0.5">
            <span>ในวันที่</span>
            <span class="pea-or-dot-field w-[66px] text-center">${escapeHtml(d.sw2Date)}</span>
            <span>ตั้งแต่เวลา</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw2TimeStart)}</span>
            <span>น. ถึง</span>
            <span class="pea-or-dot-field w-[54px] text-center">${escapeHtml(d.sw2TimeEnd)}</span>
            <span>น. ตามใบสั่งทำสวิชชิ่งเลขที่</span>
            <span class="pea-or-dot-field flex-1 min-w-[95px] text-center">${escapeHtml(d.sw2OrderNo)}</span>
          </div>

          <div class="pl-10 flex items-baseline flex-wrap gap-x-1">
            <span>พนักงานศูนย์ฯ นาย</span>
            <span class="pea-or-dot-field w-[210px]">${escapeHtml(d.centerStaff)}</span>
            <span>ประสานงานการขอดับไฟกับ</span>
            <span class="pea-or-dot-field flex-1 min-w-[140px]">${escapeHtml(d.centerCoordWith)}</span>
          </div>

          <div class="flex justify-end pr-6">
            <div class="flex items-baseline gap-1 w-[265px]">
              <span>วันที่</span>
              <span class="pea-or-dot-field flex-1">${escapeHtml(d.centerDate)}</span>
            </div>
          </div>

          <div class="pl-16">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ และลงนามในใบสั่งทำสวิชชิ่ง</div>

          <div class="grid grid-cols-12 pt-1.5">
            <div class="col-span-7"></div>
            <div class="col-span-5 text-center space-y-0.5">
              <div>.......................................................</div>
              <div>(<span>${escapeHtml(d.dispatchHeadName || '...................................................')}</span>)</div>
              <div class="text-right pr-7">หผ.คฟ.</div>
            </div>
          </div>
        </div>

        <!-- 8. สำหรับผู้อนุมัติ & รหัสฟอร์ม จฟ.7 - ร.29 -->
        <div class="or-sec-gap mt-1.5 text-[12px] space-y-0.5">
          <div class="pl-4 underline font-semibold">สำหรับผู้อนุมัติ</div>
          <div class="grid grid-cols-12 items-baseline">
            <div class="col-span-7 pl-4 flex items-baseline gap-1">
              <span>ที่ ก.2 กปบ.(คฟ.)(ศ.)/</span>
              <span class="pea-or-dot-field w-[135px]">${escapeHtml(d.approveDocRef)}</span>
            </div>
            <div class="col-span-5 pl-6 flex items-baseline gap-1">
              <span>ขั้นตอนสวิชชิ่ง</span>
              <span class="pea-or-dot-field w-[44px] text-center">${escapeHtml(d.approveStepSheets)}</span>
              <span>แผ่น</span>
            </div>
          </div>
          <div class="grid grid-cols-12 items-baseline">
            <div class="col-span-7 pl-4 flex items-baseline gap-1">
              <span>เรียน ผจก.</span>
              <span class="pea-or-dot-field w-[165px]">${escapeHtml(d.approveToMgr)}</span>
            </div>
            <div class="col-span-5 pl-6 flex items-baseline gap-1">
              <span>แผนผังแนบ</span>
              <span class="pea-or-dot-field w-[48px] text-center">${escapeHtml(d.approveMapSheets)}</span>
              <span>แผ่น</span>
            </div>
          </div>

          <div class="pl-14 pt-0.5 font-bold underline text-[12.5px]">อนุมัติ</div>

          <div class="grid grid-cols-12 items-baseline pt-1">
            <div class="col-span-6 pl-10 text-center space-y-0.5">
              <div>....................................................</div>
              <div>(<span>${escapeHtml(d.approverName || '..................................................')}</span>)</div>
            </div>
            <div class="col-span-6 pl-4 flex items-baseline gap-1">
              <span>สำเนาเรียน สฟฟ.</span>
              <span class="pea-or-dot-field w-[115px]">${escapeHtml(d.approveCopySubstation)}</span>
            </div>
          </div>

          <div class="pt-1 text-[11.5px] font-medium">จฟ.7 - ร.29</div>
        </div>
      </div>
    `;
  }

  // Fallback Canvas 2D renderer when html2canvas CDN is offline
  async function renderFallbackA4Canvas2D(formObj, highlightMode) {
    const d = normalizeFormPayload(formObj || state.form, getActiveBranch());
    const doc = root.document;
    const SCALE = 2;
    const W = 794;
    const H = 1123;
    const canvas = doc.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const FONT = "'Sarabun', 'TH Sarabun New', sans-serif";
    const redOrBlack = highlightMode ? '#dc2626' : '#000000';

    // Draw PEA logo if available
    try {
      const logoUrl = await ensureLogoDataUrlReady();
      if (logoUrl && typeof root.Image === 'function') {
        await new Promise((resolve) => {
          const img = new root.Image();
          const t = safeSetTimeout(resolve, 1200);
          img.onload = () => {
            safeClearTimeout(t);
            try {
              const ratio = Math.min(130 / (img.naturalWidth || 260), 62 / (img.naturalHeight || 135));
              ctx.drawImage(img, 42, 20, Math.round((img.naturalWidth || 260) * ratio), Math.round((img.naturalHeight || 135) * ratio));
            } catch (_e) {}
            resolve();
          };
          img.onerror = () => { safeClearTimeout(t); resolve(); };
          img.src = logoUrl;
        });
      }
    } catch (_e) {}

    ctx.fillStyle = '#000000';
    ctx.font = `700 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('วิทยุขอดับไฟ', W / 2, 68);
    ctx.textAlign = 'left';

    ctx.font = `400 13px ${FONT}`;
    ctx.fillText(`ชื่อผู้รับ: ${d.receiverName}   ตำแหน่ง: ${d.receiverPos}`, 42, 102);
    ctx.fillText(`ชื่อผู้ส่ง: ${d.senderName}   ตำแหน่ง: ${d.senderPos}`, 42, 122);
    ctx.fillStyle = redOrBlack;
    ctx.fillText(`วันที่: ${d.docDateText}`, 42, 142);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(42, 152);
    ctx.lineTo(W - 40, 152);
    ctx.stroke();

    ctx.fillStyle = '#000000';
    ctx.fillText(`เลขที่: ${d.docNumber || '-'}`, 42, 174);
    ctx.fillText(
      `ด้วยการไฟฟ้า ${d.peaBranch} จะขอดับไฟเพื่อปฏิบัติงานในระบบจำหน่ายแรงสูงสถานีไฟฟ้า ${d.substation}`,
      72,
      194
    );
    ctx.fillText(`ตามแผนผังสังเขปแนบ จำนวน ${d.mapSheets || '1'} แผ่น ดังนี้`, 42, 214);

    // Simple crisp table
    let y = 230;
    ctx.strokeRect(42, y, W - 82, 28);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('ลำดับ | ฟีดเดอร์ | ว.ด.ป. | เวลา | ลักษณะงาน | ขอดับไฟจาก-ถึง | ผู้ควบคุม', 50, y + 18);
    y += 28;
    const feeders = d.feeders && d.feeders.length ? d.feeders : [{ feederName: '', fromTo: '' }];
    feeders.forEach((f, idx) => {
      const rowH = 38;
      ctx.strokeRect(42, y, W - 82, rowH);
      ctx.fillStyle = highlightMode ? getSeqTheme(idx).hex : '#000000';
      ctx.font = `600 11.5px ${FONT}`;
      const summary = `${idx + 1}. ${f.feederName || '-'} | ${idx === 0 ? `${d.outageDateText} (${d.timeStart}-${d.timeEnd}) | ${d.workDesc} | ` : ''}${f.fromTo || '-'} | ${d.controller}`;
      ctx.fillText(summary.slice(0, 105), 48, y + 23);
      y += rowH;
    });

    y += 22;
    ctx.fillStyle = redOrBlack;
    ctx.fillText(`ผู้ประสานงานการดับไฟ: ${d.coordinatorName}   ตำแหน่ง: ${d.coordinatorPos}`, 42, y);
    y += 22;
    ctx.fillStyle = '#000000';
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('บริเวณไฟดับ:', 42, y);
    ctx.font = `400 11.5px ${FONT}`;
    feeders.forEach((f, idx) => {
      y += 18;
      ctx.fillStyle = highlightMode ? getSeqTheme(idx).hex : '#000000';
      ctx.fillText(formatOutageAreaLine(f).slice(0, 110), 120, y);
    });

    ctx.fillStyle = '#000000';
    ctx.font = `500 11.5px ${FONT}`;
    ctx.fillText('จฟ.7 - ร.29', 42, H - 24);
    return canvas;
  }

  async function renderSinglePageA4PdfBytes(formObj, highlightMode) {
    await ensureLogoDataUrlReady();
    const doc = root.document;
    const html2canvasFn = await ensureHtml2CanvasLoaded();

    let finalCanvas = null;
    if (html2canvasFn && doc?.body) {
      const stage = doc.createElement('div');
      stage.style.cssText =
        'position:fixed;left:-9999px;top:0;width:794px;background:#ffffff;z-index:-1;pointer-events:none;';
      stage.innerHTML = buildOfficialA4SheetHtml(formObj || state.form, {
        highlight: Boolean(highlightMode),
        sheetId: 'orOffscreenPdfSheet'
      });
      doc.body.appendChild(stage);
      try {
        const sheetEl = stage.querySelector('#orOffscreenPdfSheet') || stage.firstElementChild;
        const captured = await html2canvasFn(sheetEl, {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
          width: 794,
          windowWidth: 900
        });
        // Fit onto strictly 1 A4 page (1588 x 2245 px at scale 2)
        const targetW = 1588;
        const targetH = 2245;
        if (captured.height <= targetH + 6) {
          const outCv = doc.createElement('canvas');
          outCv.width = targetW;
          outCv.height = targetH;
          const octx = outCv.getContext('2d');
          octx.fillStyle = '#ffffff';
          octx.fillRect(0, 0, targetW, targetH);
          octx.drawImage(captured, 0, 0, targetW, Math.min(targetH, captured.height));
          finalCanvas = outCv;
        } else {
          const ratio = Math.min(targetW / captured.width, targetH / captured.height);
          const drawW = Math.round(captured.width * ratio);
          const drawH = Math.round(captured.height * ratio);
          const outCv = doc.createElement('canvas');
          outCv.width = targetW;
          outCv.height = targetH;
          const octx = outCv.getContext('2d');
          octx.fillStyle = '#ffffff';
          octx.fillRect(0, 0, targetW, targetH);
          octx.drawImage(captured, Math.round((targetW - drawW) / 2), 0, drawW, drawH);
          finalCanvas = outCv;
        }
      } catch (_e) {
        finalCanvas = null;
      } finally {
        stage.remove();
      }
    }

    if (!finalCanvas) {
      finalCanvas = await renderFallbackA4Canvas2D(formObj || state.form, Boolean(highlightMode));
    }

    const jpegDataUrl = finalCanvas.toDataURL('image/jpeg', 0.94);
    return encodeSingleJpegA4Pdf14Bytes(jpegDataUrl, finalCanvas.width, finalCanvas.height);
  }

  function triggerBlobDownload(blob, fileName) {
    const doc = root.document;
    if (!doc || !root.URL || typeof root.URL.createObjectURL !== 'function') return false;
    const url = root.URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = fileName;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    safeSetTimeout(() => {
      try { root.URL.revokeObjectURL(url); } catch (_e) {}
    }, 1500);
    return true;
  }

  async function downloadA4PdfWithMode(modeKey) {
    if (state.isExportingPdf) return false;
    state.isExportingPdf = true;
    closeExportPdfModal();
    showToast('⏳ กำลังสร้างไฟล์ PDF ขนาด A4 หน้าเดียว...');
    try {
      const useHighlight = modeKey === 'highlight';
      const pdfBytes = await renderSinglePageA4PdfBytes(state.form, useHighlight);
      const sub = String(state.form?.substation || stripBranchShortLabel(getActiveBranch()) || 'PEA')
        .replace(/[\\/:*?"<>|#%\s]+/g, '_');
      const suffix = useHighlight ? 'ไฮไลท์สี' : 'เอกสารราชการ';
      const fileName = `วิทยุขอดับไฟ_ร29_${sub}_${suffix}.pdf`;
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      triggerBlobDownload(blob, fileName);
      showToast(`✅ ดาวน์โหลดไฟล์ ${fileName} เรียบร้อยแล้ว`);
      return true;
    } catch (_err) {
      showToast('⚠️ สร้างไฟล์ PDF ไม่สำเร็จ กรุณาลองใช้คำสั่งพิมพ์ออกเครื่องพิมพ์');
      return false;
    } finally {
      state.isExportingPdf = false;
    }
  }

  function executeIsolatedDirectPrint(modeKey) {
    const doc = root.document;
    if (!doc?.body) return;
    closeExportPdfModal();
    const useHighlight = modeKey === 'highlight';
    let stage = doc.getElementById('peaOutageRadioPrintStage');
    if (!stage) {
      stage = doc.createElement('div');
      stage.id = 'peaOutageRadioPrintStage';
      doc.body.appendChild(stage);
    }
    stage.innerHTML = buildOfficialA4SheetHtml(state.form, {
      highlight: useHighlight,
      sheetId: 'orIsolatedPrintSheet'
    });
    doc.body.classList.add('pea-or-printing');
    const cleanup = () => {
      doc.body.classList.remove('pea-or-printing');
      if (stage) stage.innerHTML = '';
      root.removeEventListener?.('afterprint', cleanup);
    };
    root.addEventListener?.('afterprint', cleanup);
    safeSetTimeout(() => {
      try {
        if (typeof root.print === 'function') root.print();
      } finally {
        safeSetTimeout(cleanup, 900);
      }
    }, 120);
  }

  async function executeExcelExportForBranch(yearFilterOpt) {
    const branch = getActiveBranch();
    const wbData = buildExcelWorkbookDataForBranch(branch, state.form, yearFilterOpt);
    const shortBranch = stripBranchShortLabel(branch).replace(/[\\/:*?"<>|#%\s]+/g, '_');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const XLSX = await ensureSheetJsLoaded();

    if (XLSX && XLSX.utils) {
      const wb = XLSX.utils.book_new();
      const ws1 = XLSX.utils.aoa_to_sheet(wbData.sheet1Rows);
      ws1['!cols'] = [
        { wch: 10 }, { wch: 16 }, { wch: 22 }, { wch: 12 },
        { wch: 12 }, { wch: 30 }, { wch: 38 }, { wch: 14 }
      ];
      XLSX.utils.book_append_sheet(wb, ws1, 'วิทยุขอดับไฟ_ใบปัจจุบัน');

      const ws2 = XLSX.utils.aoa_to_sheet(wbData.sheet2Rows);
      XLSX.utils.book_append_sheet(wb, ws2, 'ทะเบียนคุมรายปี');

      const fileName = `วิทยุขอดับไฟ_ร29_${shortBranch}_${dateStamp}.xlsx`;
      if (typeof XLSX.writeFile === 'function' && root.document) {
        const outBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([outBuf], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        triggerBlobDownload(blob, fileName);
      }
      showToast(`✅ ส่งออกไฟล์ Excel (${fileName}) เรียบร้อยแล้ว`);
      return { ok: true, format: 'xlsx', fileName, recordCount: wbData.recordCount };
    }

    // Offline CSV fallback with UTF-8 BOM
    const csvLines = wbData.sheet2Rows.map((row) =>
      row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
    );
    const csvBlob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;'
    });
    const csvName = `วิทยุขอดับไฟ_ร29_${shortBranch}_${dateStamp}.csv`;
    triggerBlobDownload(csvBlob, csvName);
    showToast(`✅ ส่งออกไฟล์ตาราง (${csvName}) เรียบร้อยแล้ว`);
    return { ok: true, format: 'csv', fileName: csvName, recordCount: wbData.recordCount };
  }

  async function executeAnnualResetWithPasscode(passcodeInput, targetYear, autoExportBeforeClear) {
    if (isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถล้างข้อมูลรายปีได้');
      return { ok: false, reason: 'readonly' };
    }
    if (!verifyProtectedPasscode(passcodeInput)) {
      return { ok: false, reason: 'bad_passcode' };
    }
    const branch = getActiveBranch();
    const cleanYear = String(targetYear || 'ALL').trim() || 'ALL';

    if (autoExportBeforeClear) {
      try {
        await executeExcelExportForBranch(cleanYear);
      } catch (_e) {}
    }

    const nowMs = Date.now();
    const curMeta = getBranchAnnualResetMeta(branch);
    const nextMeta = normalizeAnnualResetMetaObj(curMeta);
    nextMeta.updatedAtMs = nowMs;
    nextMeta.updatedBy = getCurrentUsername();
    if (cleanYear === 'ALL') {
      nextMeta.allResetAtMs = nowMs;
    } else {
      nextMeta.yearResetAtMs[cleanYear] = nowMs;
    }
    saveBranchAnnualResetMeta(branch, nextMeta);

    // Purge matching records of this branch locally right away
    let removedCount = 0;
    const remaining = readAllSavedRecordsRaw().filter((r) => {
      if (!r) return false;
      const g = normalizeBranchName(r.ownerGroup) || 'กฟส.บึง';
      if (g !== branch) return true;
      if (isRecordClearedByAnnualResetMeta(r, nextMeta)) {
        if (!r._deleted) removedCount++;
        return false;
      }
      return true;
    });
    writeAllSavedRecordsRaw(remaining);

    if (state.currentRecordId) {
      const stillExists = remaining.some((r) => r.id === state.currentRecordId && !r._deleted);
      if (!stillExists) {
        state.currentRecordId = '';
      }
    }

    if (state.isOpen) {
      renderSavedCountBadgesInWorkspace();
      if (state.activeTab === 'history') renderHistoryList();
    }

    pushBranchOutageRadioShardToCloud(branch).catch(() => {});
    showToast(
      cleanYear === 'ALL'
        ? `🗑️ ล้างข้อมูลวิทยุขอดับไฟฟ้าทั้งหมดของ ${branch} (${removedCount} รายการ) เรียบร้อยแล้ว`
        : `🗑️ ล้างข้อมูลปี พ.ศ. ${cleanYear} ของ ${branch} (${removedCount} รายการ) เรียบร้อยแล้ว`
    );
    return { ok: true, removedCount, branch, year: cleanYear };
  }

  // ================= Interactive Workspace DOM & Modals =================
  function ensureWorkspaceMounted() {
    const doc = root.document;
    if (!doc || !doc.body) return null;
    injectOutageRadioStyles();

    let overlay = doc.getElementById('peaOutageRadioOverlay');
    if (overlay) return overlay;

    overlay = doc.createElement('div');
    overlay.id = 'peaOutageRadioOverlay';
    overlay.className = 'fixed inset-0 z-[1470] hidden bg-slate-100 flex flex-col overflow-hidden';
    overlay.innerHTML = `
      <!-- Top App Bar -->
      <header class="bg-[#742882] text-white shadow-md shrink-0">
        <div class="max-w-7xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <button type="button" id="orBackCloseBtn" aria-label="ปิดหน้าวิทยุขอดับไฟฟ้า" class="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition whitespace-nowrap shrink-0">
              ← กลับ
            </button>
            <div class="min-w-0">
              <h1 class="text-sm sm:text-base font-bold leading-tight truncate">
                วิทยุขอดับไฟฟ้า (จฟ.7 - ร.29)
              </h1>
              <p class="text-[11px] text-purple-200 truncate">
                <span id="orActiveBranchText">กฟส.บึง</span> · <span id="orCloudSyncStatusText">พร้อมใช้งานภายในกลุ่ม กฟส.</span>
              </p>
            </div>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <div id="orAdminBranchWrap" class="hidden items-center gap-1">
              <label for="orAdminBranchSelect" class="text-[11px] text-amber-200 font-semibold whitespace-nowrap">สาขา:</label>
              <select id="orAdminBranchSelect" class="px-2 py-1 rounded-lg bg-purple-950/80 border border-purple-400/50 text-white text-xs font-semibold outline-none"></select>
            </div>
            <button type="button" id="orTabBtnForm" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-[#742882] shadow-sm transition whitespace-nowrap shrink-0">
              📝 กรอกข้อมูล &amp; ดูเอกสาร
            </button>
            <button type="button" id="orTabBtnHistory" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/15 hover:bg-white/25 text-white transition whitespace-nowrap shrink-0">
              🗂️ ประวัติที่บันทึกไว้ (<span id="orSavedCountText" class="tabular-nums">0</span>)
            </button>
            <button type="button" id="orOpenExportPdfBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-sm transition whitespace-nowrap shrink-0">
              🖨️ พิมพ์ / บันทึก PDF
            </button>
          </div>
        </div>
      </header>

      <!-- Scrollable Workspace Body -->
      <div id="orWorkspaceScrollBody" class="flex-1 overflow-y-auto">
        <!-- TAB 1: FORM + BOTTOM TRUE A4 PREVIEW -->
        <div id="orViewForm" class="flex flex-col">
          <div class="max-w-6xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
            <!-- Quick Action Toolbar -->
            <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" id="orPullFromPmBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition whitespace-nowrap shrink-0">
                  📅 ดึงข้อมูลจากแผน PM ดับไฟ
                </button>
                <button type="button" id="orNewBlankFormBtn" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition whitespace-nowrap shrink-0">
                  ✨ เริ่มฟอร์มใหม่
                </button>
                <button type="button" id="orBranchDefaultsBtn" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 transition whitespace-nowrap shrink-0">
                  ⚙️ ตั้งค่าหัวกระดาษประจำ กฟส.
                </button>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" id="orSaveRecordBtn" class="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition whitespace-nowrap shrink-0">
                  💾 บันทึกข้อมูล
                </button>
                <button type="button" id="orExportExcelProtectedBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 transition whitespace-nowrap shrink-0">
                  📊 ส่งออก Excel
                </button>
                <button type="button" id="orJumpPreviewBtn" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white transition whitespace-nowrap shrink-0">
                  👁️ เลื่อนดูเอกสาร A4
                </button>
              </div>
            </div>

            <!-- Editing Banner -->
            <div id="orEditingRecordBanner" class="hidden bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <span id="orEditingRecordText" class="font-semibold">กำลังแก้ไขรายการเดิม</span>
              <button type="button" id="orDetachEditAsNewBtn" class="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 font-bold text-[11px] whitespace-nowrap shrink-0">
                แยกบันทึกเป็นใบใหม่
              </button>
            </div>

            <!-- CATEGORY 1: PRIMARY RED FIELDS -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div class="bg-rose-50/70 border-b border-rose-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-bold">หมวดที่ 1</span>
                  <h2 class="font-bold text-slate-900 text-sm">ข้อมูลหลักของการขอดับไฟ (ไฮไลท์สีแดงในเอกสาร)</h2>
                </div>
                <span class="text-[11px] text-rose-700 font-medium">พิมพ์แล้วอัปเดตลงกระดาษ A4 ด้านล่างทันที</span>
              </div>

              <div class="p-4 space-y-4">
                <div class="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div class="md:col-span-5">
                    <label for="orInpReceiverName" class="block text-xs font-semibold text-rose-700 mb-1">ชื่อผู้รับ</label>
                    <input id="orInpReceiverName" data-or-field="receiverName" type="text" placeholder="เช่น นายไชยยันต์ พิเชฐจินดากุล" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                  </div>
                  <div class="md:col-span-3">
                    <label for="orInpReceiverPos" class="block text-xs font-semibold text-rose-700 mb-1">ตำแหน่งผู้รับ</label>
                    <input id="orInpReceiverPos" data-or-field="receiverPos" type="text" placeholder="เช่น อก.ปบ.(ก.2)" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                  </div>
                  <div class="md:col-span-4">
                    <label for="orInpDocDateText" class="block text-xs font-semibold text-rose-700 mb-1">วันที่ออกเอกสาร (พ.ศ.)</label>
                    <div class="flex gap-1.5">
                      <input id="orInpDocDateText" data-or-field="docDateText" type="text" placeholder="เช่น 9 ธันวาคม 2569" class="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                      <label class="px-2.5 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg cursor-pointer text-xs flex items-center justify-center shrink-0" title="เลือกจากปฏิทิน">
                        📅
                        <input id="orPickerDocDate" type="date" class="sr-only">
                      </label>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                  <div class="md:col-span-5">
                    <label for="orInpSenderName" class="block text-xs font-semibold text-slate-700 mb-1">ชื่อผู้ส่ง (ซิงค์ลงช่องผู้ลงนามอัตโนมัติ)</label>
                    <input id="orInpSenderName" data-or-field="senderName" type="text" placeholder="เช่น นายปัญญา ปิตะโหตร์" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
                  </div>
                  <div class="md:col-span-4">
                    <label for="orInpSenderPos" class="block text-xs font-semibold text-slate-700 mb-1">ตำแหน่งผู้ส่ง</label>
                    <input id="orInpSenderPos" data-or-field="senderPos" type="text" placeholder="เช่น ผจก.กฟส.บึง" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
                  </div>
                  <div class="md:col-span-3">
                    <label for="orInpDocNumber" class="block text-xs font-semibold text-slate-700 mb-1">เลขที่เอกสาร</label>
                    <input id="orInpDocNumber" data-or-field="docNumber" type="text" placeholder="เว้นว่างได้หากรอออกเลข" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                  <div class="sm:col-span-4">
                    <label for="orInpPeaBranch" class="block text-xs font-semibold text-slate-700 mb-1">ด้วยการไฟฟ้า</label>
                    <input id="orInpPeaBranch" data-or-field="peaBranch" type="text" placeholder="เช่น บึง / บ่อวิน" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
                  </div>
                  <div class="sm:col-span-5">
                    <label for="orInpSubstation" class="block text-xs font-semibold text-rose-700 mb-1">สถานีไฟฟ้า</label>
                    <input id="orInpSubstation" data-or-field="substation" type="text" placeholder="เช่น บึง 2 / บ่อวิน 1" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none font-medium">
                  </div>
                  <div class="sm:col-span-3">
                    <label for="orInpMapSheets" class="block text-xs font-semibold text-rose-700 mb-1">แผนผังสังเขปแนบ (แผ่น)</label>
                    <input id="orInpMapSheets" data-or-field="mapSheets" type="text" placeholder="1" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none text-center tabular-nums">
                  </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                  <div class="md:col-span-5">
                    <label for="orInpOutageDateText" class="block text-xs font-semibold text-rose-700 mb-1">ว.ด.ป. ที่ขอดับไฟ (แสดงในตาราง)</label>
                    <div class="flex gap-1.5">
                      <input id="orInpOutageDateText" data-or-field="outageDateText" type="text" placeholder="เช่น วัน อาทิตย์ ที่ 27 ธันวาคม 2569" class="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                      <label class="px-2.5 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-lg cursor-pointer text-xs flex items-center justify-center shrink-0" title="เลือกวันดับไฟจากปฏิทิน">
                        📅
                        <input id="orPickerOutageDate" type="date" class="sr-only">
                      </label>
                    </div>
                  </div>
                  <div class="md:col-span-2">
                    <label for="orInpTimeStart" class="block text-xs font-semibold text-rose-700 mb-1">เวลาตั้งแต่</label>
                    <input id="orInpTimeStart" data-or-field="timeStart" type="text" placeholder="08.00" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none text-center tabular-nums">
                  </div>
                  <div class="md:col-span-2">
                    <label for="orInpTimeEnd" class="block text-xs font-semibold text-rose-700 mb-1">เวลาถึง</label>
                    <input id="orInpTimeEnd" data-or-field="timeEnd" type="text" placeholder="17.00" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none text-center tabular-nums">
                  </div>
                  <div class="md:col-span-3">
                    <label for="orInpController" class="block text-xs font-semibold text-rose-700 mb-1">ผู้ควบคุม</label>
                    <input id="orInpController" data-or-field="controller" type="text" placeholder="เช่น กฟส.บึง" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                  </div>
                </div>

                <div>
                  <label for="orInpWorkDesc" class="block text-xs font-semibold text-rose-700 mb-1">ลักษณะงานที่ปฏิบัติ, ปริมาณงานและสถานที่</label>
                  <textarea id="orInpWorkDesc" data-or-field="workDesc" rows="2" placeholder="เช่น ดับไฟเพื่อปักเสา 115 รองรับการสร้างสถานีไฟฟ้า หรือ ปรับปรุงระบบจำหน่ายแรงสูงตามแผน PM" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none resize-y"></textarea>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                  <div class="md:col-span-7">
                    <label for="orInpCoordinatorName" class="block text-xs font-semibold text-rose-700 mb-1">ผู้ประสานงานการดับไฟ ชื่อ (พร้อมเบอร์โทร)</label>
                    <input id="orInpCoordinatorName" data-or-field="coordinatorName" type="text" placeholder="เช่น นายสุพจน์ ธรรมดา 0971906681" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                  </div>
                  <div class="md:col-span-5">
                    <label for="orInpCoordinatorPos" class="block text-xs font-semibold text-rose-700 mb-1">ตำแหน่งผู้ประสานงาน</label>
                    <input id="orInpCoordinatorPos" data-or-field="coordinatorPos" type="text" placeholder="เช่น พชง.5 สข." class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
                  </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-center">
                  <div class="md:col-span-4">
                    <label for="orInpERespondNo" class="block text-xs font-semibold text-slate-700 mb-1">หมายเลข e-Respond</label>
                    <input id="orInpERespondNo" data-or-field="eRespondNo" type="text" placeholder="ระบุหมายเลข (ถ้ามี)" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
                  </div>
                  <div class="md:col-span-8 flex flex-wrap items-center gap-4 pt-2 md:pt-5">
                    <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                      <input id="orChkDdeHotline" data-or-field="ddeHotline" type="checkbox" class="w-4 h-4 rounded accent-purple-700">
                      <span>ปลด DDE: วิธีฮอทไลน์</span>
                    </label>
                    <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                      <input id="orChkDdeDead" data-or-field="ddeDead" type="checkbox" class="w-4 h-4 rounded accent-purple-700">
                      <span>ปลด DDE: ดับไฟปลด</span>
                    </label>
                    <div class="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                      <input id="orChkEgatNotify" data-or-field="egatNotify" type="checkbox" aria-label="แจ้ง กฟผ.ดับไฟ" class="w-4 h-4 rounded accent-rose-600 cursor-pointer">
                      <input id="orInpEgatLabel" data-or-field="egatLabel" type="text" aria-label="ข้อความแจ้ง กฟผ.ดับไฟ" class="text-xs font-semibold text-rose-700 bg-transparent border-b border-dashed border-rose-400 focus:outline-none w-28">
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- CATEGORY 2: DYNAMIC UNLIMITED FEEDERS + SCADA SIMULATION -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div class="bg-sky-50/80 border-b border-sky-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-sky-600 text-white text-[11px] font-bold">หมวดที่ 2</span>
                  <h2 class="font-bold text-slate-900 text-sm">รายการฟีดเดอร์และบริเวณไฟดับ (<span id="orFeederCountBadge" class="tabular-nums">1</span> ลำดับ)</h2>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" id="orOpenScadaSimBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-500 shadow-sm transition whitespace-nowrap shrink-0">
                    🧪 ดูจุดไฟดับในผังสกาด้าจำลอง
                  </button>
                  <button type="button" id="orAddFeederRowBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white shadow-sm transition whitespace-nowrap shrink-0">
                    + เพิ่มลำดับฟีดเดอร์
                  </button>
                </div>
              </div>

              <div class="p-4 space-y-3">
                <div id="orDynamicFeedersContainer" class="space-y-3"></div>
                <div class="flex justify-center pt-1">
                  <button type="button" id="orAddFeederBottomBtn" class="px-4 py-2 rounded-lg text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-dashed border-sky-400 transition">
                    + เพิ่มลำดับฟีดเดอร์ต่อท้าย
                  </button>
                </div>
              </div>
            </section>

            <!-- CATEGORY 3: SECONDARY ACCORDION -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <button type="button" id="orAccordionToggleBtn" aria-expanded="false" class="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-left transition">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-slate-700 text-white text-[11px] font-bold">หมวดที่ 3</span>
                  <span class="font-bold text-slate-800 text-sm">ข้อมูลส่วนเสริม / บันทึกรับ-ส่งวิทยุ / สำหรับ ผคฟ. กฟก.2 และผู้อนุมัติ</span>
                  <span class="text-xs text-slate-500">(เว้นว่างให้เจ้าหน้าที่กรอกปากกาภายหลังได้)</span>
                </div>
                <span id="orAccordionArrow" class="text-slate-600 text-xs font-bold">▼ เปิด</span>
              </button>

              <div id="orAccordionBody" class="hidden p-4 border-t border-slate-200 space-y-4 bg-slate-50/40">
                <div class="bg-white p-3.5 rounded-lg border border-slate-200 space-y-2.5">
                  <h3 class="text-xs font-bold text-slate-700">1. บันทึกรับ-ส่งวิทยุ &amp; ผู้ลงนามท้ายคำขอ</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label for="orInpRecvLogDate" class="block text-[11px] text-slate-600 mb-0.5">วันที่รับ</label>
                      <input id="orInpRecvLogDate" data-or-field="recvLogDate" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpRecvLogBy" class="block text-[11px] text-slate-600 mb-0.5">ผู้รับ</label>
                      <input id="orInpRecvLogBy" data-or-field="recvLogBy" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpSendLogDate" class="block text-[11px] text-slate-600 mb-0.5">วันที่ส่ง</label>
                      <input id="orInpSendLogDate" data-or-field="sendLogDate" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpSendLogBy" class="block text-[11px] text-slate-600 mb-0.5">ผู้ส่ง</label>
                      <input id="orInpSendLogBy" data-or-field="sendLogBy" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label for="orInpSignerName" class="block text-[11px] text-slate-600 mb-0.5">ชื่อในวงเล็บใต้ลายเซ็น</label>
                      <input id="orInpSignerName" data-or-field="signerName" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpSignerPos" class="block text-[11px] text-slate-600 mb-0.5">ตำแหน่งใต้ลายเซ็น</label>
                      <input id="orInpSignerPos" data-or-field="signerPos" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpWebNotice" class="block text-[11px] text-slate-600 mb-0.5">ประกาศดับไฟบน web</label>
                      <input id="orInpWebNotice" data-or-field="webNotice" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                  </div>
                </div>

                <div class="bg-white p-3.5 rounded-lg border border-slate-200 space-y-2.5">
                  <h3 class="text-xs font-bold text-slate-700">2. สำหรับแผนกควบคุมการจ่ายไฟ (ผคฟ.) กฟก.2</h3>
                  <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <div>
                      <label for="orInpDispatchTo" class="block text-[11px] text-slate-600 mb-0.5">เรียน</label>
                      <input id="orInpDispatchTo" data-or-field="dispatchTo" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpCenterStaff" class="block text-[11px] text-slate-600 mb-0.5">พนักงานศูนย์ฯ นาย</label>
                      <input id="orInpCenterStaff" data-or-field="centerStaff" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpCenterCoordWith" class="block text-[11px] text-slate-600 mb-0.5">ประสานงานการขอดับไฟกับ</label>
                      <input id="orInpCenterCoordWith" data-or-field="centerCoordWith" type="text" class="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    </div>
                    <div>
                      <label for="orInpCenterDate" class="block text-[11px] text-slate-600 mb-0.5">วันที่ (ผคฟ.) / ชื่อ หผ.คฟ.</label>
                      <div class="grid grid-cols-2 gap-1">
                        <input id="orInpCenterDate" data-or-field="centerDate" type="text" placeholder="วันที่" class="w-full px-2 py-1.5 text-xs rounded border border-slate-300">
                        <input id="orInpDispatchHeadName" data-or-field="dispatchHeadName" type="text" placeholder="ชื่อ หผ.คฟ." class="w-full px-2 py-1.5 text-xs rounded border border-slate-300">
                      </div>
                    </div>
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-8 gap-1.5 pt-1">
                    <input data-or-field="sw1Item" type="text" placeholder="บรรทัด1: ข้อ" aria-label="สวิชชิ่ง 1 ข้อ" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1Feeder" type="text" placeholder="ฟีดเดอร์" aria-label="สวิชชิ่ง 1 ฟีดเดอร์" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1From" type="text" placeholder="จาก" aria-label="สวิชชิ่ง 1 จาก" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1To" type="text" placeholder="ถึง" aria-label="สวิชชิ่ง 1 ถึง" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1Date" type="text" placeholder="ในวันที่" aria-label="สวิชชิ่ง 1 ในวันที่" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1TimeStart" type="text" placeholder="ตั้งแต่เวลา" aria-label="สวิชชิ่ง 1 ตั้งแต่เวลา" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1TimeEnd" type="text" placeholder="ถึงเวลา" aria-label="สวิชชิ่ง 1 ถึงเวลา" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw1OrderNo" type="text" placeholder="ใบสั่งเลขที่" aria-label="สวิชชิ่ง 1 เลขที่" class="px-2 py-1 text-xs rounded border border-slate-300">
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-8 gap-1.5">
                    <input data-or-field="sw2Item" type="text" placeholder="บรรทัด2: ข้อ" aria-label="สวิชชิ่ง 2 ข้อ" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2Feeder" type="text" placeholder="ฟีดเดอร์" aria-label="สวิชชิ่ง 2 ฟีดเดอร์" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2From" type="text" placeholder="จาก" aria-label="สวิชชิ่ง 2 จาก" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2To" type="text" placeholder="ถึง" aria-label="สวิชชิ่ง 2 ถึง" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2Date" type="text" placeholder="ในวันที่" aria-label="สวิชชิ่ง 2 ในวันที่" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2TimeStart" type="text" placeholder="ตั้งแต่เวลา" aria-label="สวิชชิ่ง 2 ตั้งแต่เวลา" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2TimeEnd" type="text" placeholder="ถึงเวลา" aria-label="สวิชชิ่ง 2 ถึงเวลา" class="px-2 py-1 text-xs rounded border border-slate-300">
                    <input data-or-field="sw2OrderNo" type="text" placeholder="ใบสั่งเลขที่" aria-label="สวิชชิ่ง 2 เลขที่" class="px-2 py-1 text-xs rounded border border-slate-300">
                  </div>
                </div>

                <div class="bg-white p-3.5 rounded-lg border border-slate-200 space-y-2">
                  <h3 class="text-xs font-bold text-slate-700">3. สำหรับผู้อนุมัติ</h3>
                  <div class="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <input data-or-field="approveDocRef" type="text" placeholder="ที่ ก.2 กปบ.(คฟ.)(ศ.)/..." aria-label="เลขที่ผู้อนุมัติ" class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    <input data-or-field="approveStepSheets" type="text" placeholder="ขั้นตอนสวิชชิ่ง (แผ่น)" aria-label="ขั้นตอนสวิชชิ่ง" class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    <input data-or-field="approveToMgr" type="text" placeholder="เรียน ผจก...." aria-label="เรียน ผจก." class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    <input data-or-field="approveMapSheets" type="text" placeholder="แผนผังแนบ (แผ่น)" aria-label="แผนผังแนบผู้อนุมัติ" class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    <input data-or-field="approveCopySubstation" type="text" placeholder="สำเนาเรียน สฟฟ...." aria-label="สำเนาเรียน สฟฟ." class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                    <input data-or-field="approverName" type="text" placeholder="ชื่อผู้อนุมัติ" aria-label="ชื่อผู้อนุมัติ" class="px-2.5 py-1.5 text-xs rounded border border-slate-300">
                  </div>
                </div>
              </div>
            </section>
          </div>

          <!-- BOTTOM TRUE A4 PDF VIEWER -->
          <section id="orPdfPreviewSection" class="w-full border-t-4 border-[#323639] flex flex-col">
            <div class="bg-[#323639] text-white px-3 sm:px-6 py-2.5 shadow-md">
              <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="text-xs sm:text-sm font-semibold">ตัวอย่างเอกสารจริง A4 (จฟ.7 - ร.29)</span>
                  <span id="orPreviewCompactHint" class="hidden text-[11px] text-amber-300 font-medium">โหมดย่อพอดี 1 หน้า A4</span>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" id="orToggleColorModeBtn" class="px-3 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold border border-slate-500 transition whitespace-nowrap shrink-0">
                    โหมดสี: ไฮไลท์เชื่อมโยง
                  </button>
                  <div class="inline-flex items-center bg-slate-800 rounded-lg border border-slate-600 overflow-hidden text-xs">
                    <button type="button" id="orZoomOutBtn" aria-label="ย่อกระดาษ A4" class="px-2.5 py-1 hover:bg-slate-700 font-bold">−</button>
                    <span id="orZoomPercentLabel" class="px-2 py-1 text-[11px] font-mono tabular-nums min-w-[48px] text-center">100%</span>
                    <button type="button" id="orZoomInBtn" aria-label="ขยายกระดาษ A4" class="px-2.5 py-1 hover:bg-slate-700 font-bold">+</button>
                    <button type="button" id="orZoomFitBtn" class="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-[11px] font-semibold border-l border-slate-600">พอดีจอ</button>
                  </div>
                  <button type="button" id="orBottomExportPdfBtn" class="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shadow transition whitespace-nowrap shrink-0">
                    🖨️ พิมพ์ / บันทึก PDF
                  </button>
                </div>
              </div>
            </div>

            <div id="or-pdf-viewer-canvas">
              <div id="or-a4-scale-box">
                <div id="orA4LiveMount"></div>
              </div>
            </div>
          </section>
        </div>

        <!-- TAB 2: SAVED HISTORY & ANNUAL MANAGEMENT -->
        <div id="orViewHistory" class="hidden max-w-6xl w-full mx-auto px-3 sm:px-5 py-5 space-y-4">
          <div class="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-base font-bold text-slate-900">ประวัติใบวิทยุขอดับไฟฟ้าภายในกลุ่ม <span id="orHistoryBranchTitle" class="text-[#742882]">กฟส.บึง</span></h2>
                <p class="text-xs text-slate-500">ค้นหางาน ดึงกลับมาแก้ไขภายหลัง ส่งออก Excel หรือล้างข้อมูลรายปี (ยืนยันรหัส SAMerror)</p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" id="orSyncCloudNowBtn" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition whitespace-nowrap shrink-0">
                  🔄 ซิงค์ข้อมูลล่าสุด
                </button>
                <button type="button" id="orHistoryExcelBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition whitespace-nowrap shrink-0">
                  📊 ส่งออก Excel
                </button>
                <button type="button" id="orAnnualResetProtectedBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition whitespace-nowrap shrink-0">
                  🗑️ ล้างข้อมูลรายปี
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
              <div class="sm:col-span-8">
                <label for="orHistorySearchInput" class="sr-only">ค้นหาใบวิทยุขอดับไฟฟ้า</label>
                <input id="orHistorySearchInput" type="search" placeholder="🔍 ค้นหาสถานีไฟฟ้า, รหัสฟีดเดอร์, วันที่, ลักษณะงาน, ผู้ประสานงาน..." class="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:ring-2 focus:ring-purple-500 outline-none">
              </div>
              <div class="sm:col-span-4">
                <label for="orHistoryYearSelect" class="sr-only">กรองตามปี พ.ศ.</label>
                <select id="orHistoryYearSelect" class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white font-medium outline-none">
                  <option value="ALL">ทุกปี พ.ศ.</option>
                </select>
              </div>
            </div>
          </div>

          <div id="orHistoryListContainer" class="space-y-3"></div>
        </div>
      </div>

      <!-- MODAL 1: EXPORT PDF / PRINT MODE -->
      <div id="orExportPdfModal" class="hidden fixed inset-0 z-[1440] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orExportModalTitle" class="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div class="bg-[#742882] text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orExportModalTitle" class="font-bold text-sm sm:text-base">เลือกรูปแบบการพิมพ์ / บันทึกไฟล์ PDF (A4 หน้าเดียว)</h3>
            <button type="button" id="orCloseExportModalBtn" aria-label="ปิดหน้าต่างส่งออก PDF" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3">
            <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div class="font-bold text-slate-900 text-sm">1. โหมดเอกสารราชการ (ตัวอักษรสีดำล้วนทั้งฉบับ)</div>
              <p class="text-xs text-slate-600">ปรับข้อมูลทุกช่องและทุกลำดับฟีดเดอร์เป็นสีดำคมชัด สำหรับยื่นอนุมัติและเก็บเข้าแฟ้มทางการ</p>
              <div class="flex flex-wrap gap-2 pt-1">
                <button type="button" data-or-pdf-dl="official" class="px-3.5 py-2 rounded-lg bg-[#742882] hover:bg-[#5e1f6a] text-white text-xs font-bold shadow-sm transition">
                  ⬇️ ดาวน์โหลดไฟล์ .PDF (ขาว-ดำราชการ)
                </button>
                <button type="button" data-or-pdf-print="official" class="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold transition">
                  🖨️ สั่งพิมพ์ออกเครื่องพิมพ์
                </button>
              </div>
            </div>

            <div class="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40 space-y-2">
              <div class="font-bold text-rose-800 text-sm">2. โหมดไฮไลท์สีเชื่อมโยง (แดง + สีแยกลำดับฟีดเดอร์)</div>
              <p class="text-xs text-slate-600">คงสีแดงและสีแยกลำดับฟีดเดอร์ (ฟ้า, เขียว, ม่วง, ส้ม...) เพื่อตรวจสอบความถูกต้องของแนวขอดับไฟ</p>
              <div class="flex flex-wrap gap-2 pt-1">
                <button type="button" data-or-pdf-dl="highlight" class="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition">
                  ⬇️ ดาวน์โหลดไฟล์ .PDF (ไฮไลท์สี)
                </button>
                <button type="button" data-or-pdf-print="highlight" class="px-3 py-2 rounded-lg bg-white hover:bg-rose-50 text-rose-800 border border-rose-300 text-xs font-semibold transition">
                  🖨️ สั่งพิมพ์แบบมีสี
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 2: PULL FROM PM PLAN -->
      <div id="orPmPlanPickerModal" class="hidden fixed inset-0 z-[1445] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orPmPickerTitle" class="bg-white rounded-2xl max-w-2xl w-full max-h-[86vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div class="bg-indigo-800 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
            <div>
              <h3 id="orPmPickerTitle" class="font-bold text-sm sm:text-base">📅 ดึงข้อมูลจากแผน PM ดับไฟเข้าใบวิทยุ (ร.29)</h3>
              <p class="text-[11px] text-indigo-200">ดึงรหัสวงจร 115kV / 22kV ช่วงอุปกรณ์ วัน-เวลา และชื่องานของสาขา <span id="orPmPickerBranchText"></span></p>
            </div>
            <button type="button" id="orClosePmPickerBtn" aria-label="ปิดหน้าต่างเลือกแผน PM" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-3 border-b border-slate-200 bg-slate-50 shrink-0">
            <input id="orPmPickerSearchInput" type="search" placeholder="🔍 ค้นหาชื่อแผนงาน PM, วันที่, หรือรหัสฟีดเดอร์..." class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white outline-none">
          </div>
          <div id="orPmPickerListBody" class="p-3.5 overflow-y-auto flex-1 space-y-2.5"></div>
        </div>
      </div>

      <!-- MODAL 3: SCADA PIN PICKER FOR FEEDER ROW -->
      <div id="orScadaPinPickerModal" class="hidden fixed inset-0 z-[1450] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orScadaPinPickerTitle" class="bg-white rounded-2xl max-w-xl w-full max-h-[84vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div class="bg-sky-800 text-white px-5 py-3 flex items-center justify-between shrink-0">
            <h3 id="orScadaPinPickerTitle" class="font-bold text-sm">📍 เลือกรหัสอุปกรณ์จากผัง SCADA ต่อท้ายแนวขอดับไฟ</h3>
            <button type="button" id="orCloseScadaPinPickerBtn" aria-label="ปิดหน้าต่างเลือกหมุด SCADA" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-3 border-b border-slate-200 bg-slate-50 shrink-0 space-y-2">
            <input id="orScadaPinSearchInput" type="search" placeholder="🔍 พิมพ์ค้นหารหัสสวิตช์ / หมุดอุปกรณ์ เช่น BNF5VS, จุดปลดPG..." class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white outline-none">
            <div class="flex flex-wrap gap-1.5 text-[11px]">
              <button type="button" data-or-quick-token="จุดปลดPG" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ จุดปลดPG</button>
              <button type="button" data-or-quick-token="ต้นสาย" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ ต้นสาย</button>
              <button type="button" data-or-quick-token="ปลายสาย" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ ปลายสาย</button>
            </div>
          </div>
          <div id="orScadaPinListBody" class="p-3 overflow-y-auto flex-1 space-y-1.5"></div>
        </div>
      </div>

      <!-- MODAL 4: BRANCH HEADER DEFAULTS -->
      <div id="orBranchDefaultsModal" class="hidden fixed inset-0 z-[1450] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orBranchDefaultsTitle" class="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div class="bg-[#742882] text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orBranchDefaultsTitle" class="font-bold text-sm">⚙️ ตั้งค่าเริ่มต้นหัวกระดาษประจำสาขา</h3>
            <button type="button" id="orCloseBranchDefaultsBtn" aria-label="ปิดตั้งค่าหัวกระดาษ" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3 text-xs">
            <p class="text-slate-600">บันทึกชื่อผู้รับ-ผู้ส่งและสถานีไฟฟ้าหลักของ <strong id="orDefaultsBranchLabel" class="text-[#742882]"></strong> เพื่อเติมอัตโนมัติเมื่อเปิดใบใหม่</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label for="orDefReceiverName" class="block font-semibold text-slate-700 mb-1">ชื่อผู้รับเริ่มต้น</label>
                <input id="orDefReceiverName" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefReceiverPos" class="block font-semibold text-slate-700 mb-1">ตำแหน่งผู้รับเริ่มต้น</label>
                <input id="orDefReceiverPos" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefSenderName" class="block font-semibold text-slate-700 mb-1">ชื่อผู้ส่ง / ผจก.กฟส.</label>
                <input id="orDefSenderName" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefSenderPos" class="block font-semibold text-slate-700 mb-1">ตำแหน่งผู้ส่ง</label>
                <input id="orDefSenderPos" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefSubstation" class="block font-semibold text-slate-700 mb-1">สถานีไฟฟ้าหลัก</label>
                <input id="orDefSubstation" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefDispatchTo" class="block font-semibold text-slate-700 mb-1">เรียน (ส่วน ผคฟ.)</label>
                <input id="orDefDispatchTo" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefCoordName" class="block font-semibold text-slate-700 mb-1">ผู้ประสานงานเริ่มต้น</label>
                <input id="orDefCoordName" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
              <div>
                <label for="orDefCoordPos" class="block font-semibold text-slate-700 mb-1">ตำแหน่งผู้ประสานงาน</label>
                <input id="orDefCoordPos" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm">
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" id="orCancelBranchDefaultsBtn" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold">ยกเลิก</button>
              <button type="button" id="orSaveBranchDefaultsBtn" class="px-4 py-2 rounded-lg bg-[#742882] hover:bg-[#5e1f6a] text-white font-bold shadow-sm">บันทึกค่าเริ่มต้นสาขา</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 5: PROTECTED PASSCODE MODAL ("SAMerror") FOR EXCEL EXPORT & ANNUAL RESET -->
      <div id="orProtectedActionModal" class="hidden fixed inset-0 z-[1460] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orProtectedModalTitle" class="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div id="orProtectedModalHeader" class="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orProtectedModalTitle" class="font-bold text-sm">🔐 ยืนยันรหัสจัดการข้อมูล</h3>
            <button type="button" id="orCloseProtectedModalBtn" aria-label="ปิดหน้าต่างยืนยันรหัส" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3 text-xs">
            <p id="orProtectedModalDesc" class="text-slate-600 leading-relaxed"></p>

            <div id="orAnnualResetOptionsWrap" class="hidden space-y-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200">
              <div>
                <label for="orAnnualResetYearSelect" class="block font-bold text-rose-900 mb-1">เลือกปี พ.ศ. ของสาขาที่ต้องการล้างข้อมูล</label>
                <select id="orAnnualResetYearSelect" class="w-full px-3 py-2 rounded-lg border border-rose-300 bg-white text-sm font-semibold text-slate-800 outline-none"></select>
              </div>
              <label class="flex items-center gap-2 text-rose-900 font-semibold cursor-pointer select-none">
                <input id="orAutoExportBeforeResetChk" type="checkbox" checked class="w-4 h-4 rounded accent-rose-600">
                <span>สำรองไฟล์ Excel อัตโนมัติก่อนล้างข้อมูล</span>
              </label>
            </div>

            <div>
              <label for="orProtectedPasscodeInput" class="block font-bold text-slate-800 mb-1">กรอกรหัสยืนยัน (ตัวพิมพ์ใหญ่-เล็กตรงกัน)</label>
              <input id="orProtectedPasscodeInput" type="password" autocomplete="off" placeholder="กรอกรหัสยืนยัน..." class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-purple-500 outline-none">
              <p id="orProtectedPasscodeError" class="hidden text-rose-600 font-bold text-xs mt-1.5">❌ รหัสยืนยันไม่ถูกต้อง กรุณาตรวจสอบตัวพิมพ์ใหญ่-เล็กแล้วลองอีกครั้ง</p>
            </div>

            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" id="orCancelProtectedModalBtn" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold">ยกเลิก</button>
              <button type="button" id="orConfirmProtectedModalBtn" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm">ยืนยันดำเนินการ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 6: DELETE RECORD CONFIRMATION -->
      <div id="orDeleteConfirmModal" class="hidden fixed inset-0 z-[1460] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orDeleteConfirmTitle" class="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 p-5 space-y-3">
          <h3 id="orDeleteConfirmTitle" class="font-bold text-slate-900 text-sm">ยืนยันการลบใบวิทยุขอดับไฟฟ้า</h3>
          <p id="orDeleteConfirmDesc" class="text-xs text-slate-600 leading-relaxed"></p>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" id="orCancelDeleteRecordBtn" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">ยกเลิก</button>
            <button type="button" id="orConfirmDeleteRecordBtn" class="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm">ลบรายการ</button>
          </div>
        </div>
      </div>

      <!-- Toast -->
      <div id="orWorkspaceToast" class="fixed bottom-5 right-5 z-[1490] bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold opacity-0 pointer-events-none translate-y-2 transition-all duration-200"></div>
    `;

    doc.body.appendChild(overlay);
    bindWorkspaceEvents(overlay);
    setupA4ScaleObserver(overlay);
    return overlay;
  }

  function setupA4ScaleObserver(overlay) {
    const viewer = overlay.querySelector('#or-pdf-viewer-canvas');
    if (!viewer || typeof root.ResizeObserver !== 'function') return;
    if (previewResizeObserver) {
      try { previewResizeObserver.disconnect(); } catch (_e) {}
    }
    previewResizeObserver = new root.ResizeObserver(() => {
      updateA4ScaleBox();
    });
    previewResizeObserver.observe(viewer);
  }

  function updateA4ScaleBox() {
    const doc = root.document;
    if (!doc) return;
    const viewer = doc.getElementById('or-pdf-viewer-canvas');
    const scaleBox = doc.getElementById('or-a4-scale-box');
    const page = doc.getElementById('or-a4-page');
    const zoomLabel = doc.getElementById('orZoomPercentLabel');
    if (!viewer || !scaleBox || !page) return;

    const availW = Math.max(280, (viewer.clientWidth || 830) - 20);
    let scale = 1;
    if (state.zoomMode === 'fit') {
      scale = availW < 794 ? availW / 794 : 1;
      state.manualZoom = scale;
    } else {
      scale = Math.max(0.35, Math.min(1.5, Number(state.manualZoom) || 1));
    }
    page.style.transform = `scale(${scale})`;
    const pageHeight = Math.max(1123, page.offsetHeight || 1123);
    scaleBox.style.width = `${Math.round(794 * scale)}px`;
    scaleBox.style.height = `${Math.round(pageHeight * scale)}px`;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  }

  function renderA4LivePreview() {
    const doc = root.document;
    if (!doc) return;
    const mount = doc.getElementById('orA4LiveMount');
    if (!mount) return;
    mount.innerHTML = buildOfficialA4SheetHtml(state.form, {
      highlight: state.highlightPreview,
      sheetId: 'or-a4-page'
    });
    const modeBtn = doc.getElementById('orToggleColorModeBtn');
    if (modeBtn) {
      modeBtn.textContent = state.highlightPreview
        ? 'โหมดสี: ไฮไลท์เชื่อมโยง'
        : 'โหมดสี: ขาว-ดำราชการ';
    }
    const compactHint = doc.getElementById('orPreviewCompactHint');
    if (compactHint) {
      compactHint.classList.toggle('hidden', !((state.form?.feeders?.length || 1) >= 3));
    }
    updateA4ScaleBox();
  }

  function syncFormInputsFromState() {
    const doc = root.document;
    const overlay = doc?.getElementById?.('peaOutageRadioOverlay');
    if (!overlay || !state.form) return;
    overlay.querySelectorAll('[data-or-field]').forEach((el) => {
      const key = el.getAttribute('data-or-field');
      if (!key || !(key in state.form)) return;
      if (el.type === 'checkbox') {
        el.checked = Boolean(state.form[key]);
      } else if (doc.activeElement !== el) {
        el.value = String(state.form[key] ?? '');
      }
    });

    const editBanner = doc.getElementById('orEditingRecordBanner');
    const editText = doc.getElementById('orEditingRecordText');
    if (editBanner && editText) {
      if (state.currentRecordId) {
        editBanner.classList.remove('hidden');
        editText.textContent = `✏️ กำลังแก้ไขใบเดิม: ${buildRecordSummaryTitle(state.form)}`;
      } else {
        editBanner.classList.add('hidden');
      }
    }
    renderDynamicFeederCards();
    renderA4LivePreview();
  }

  function renderDynamicFeederCards() {
    const doc = root.document;
    const container = doc?.getElementById?.('orDynamicFeedersContainer');
    const badge = doc?.getElementById?.('orFeederCountBadge');
    if (!container || !state.form) return;
    const feeders = state.form.feeders;
    if (badge) badge.textContent = String(feeders.length);

    container.innerHTML = feeders
      .map((f, idx) => {
        const theme = getSeqTheme(idx);
        const areaPreview = formatOutageAreaLine(f) || '-';
        const vChip = (val, label) => {
          const active = String(f.voltagePrefix || '') === val;
          return `<button type="button" data-or-f-vchip="${escapeHtml(val)}" data-or-f-idx="${idx}" class="px-2 py-0.5 rounded text-[11px] font-semibold border transition ${
            active
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
          }">${escapeHtml(label)}</button>`;
        };
        return `
          <div class="rounded-xl p-3.5 border transition" style="background-color:${theme.bg};border-color:${theme.border};">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-md text-xs font-bold text-white tabular-nums" style="background-color:${theme.badge};">
                  ลำดับที่ ${idx + 1}
                </span>
                <span class="text-xs font-semibold" style="color:${theme.hex};">สี${theme.name} (เชื่อมตาราง + บริเวณไฟดับ)</span>
              </div>
              <div class="flex items-center gap-1">
                <button type="button" data-or-f-pickpin="${idx}" class="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-50 text-sky-800 border border-sky-300 text-[11px] font-bold transition">
                  📍 เลือกหมุด SCADA
                </button>
                ${
                  idx > 0
                    ? `<button type="button" data-or-f-move="-1" data-or-f-idx="${idx}" aria-label="เลื่อนลำดับที่ ${idx + 1} ขึ้น" class="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100">↑</button>`
                    : ''
                }
                ${
                  idx < feeders.length - 1
                    ? `<button type="button" data-or-f-move="1" data-or-f-idx="${idx}" aria-label="เลื่อนลำดับที่ ${idx + 1} ลง" class="px-2 py-1 rounded bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100">↓</button>`
                    : ''
                }
                ${
                  feeders.length > 1
                    ? `<button type="button" data-or-f-del="${idx}" class="px-2.5 py-1 rounded bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 text-[11px] font-bold">ลบ</button>`
                    : ''
                }
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div class="md:col-span-3">
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[11px] font-semibold text-slate-700">แรงดันนำหน้า</label>
                  <div class="inline-flex gap-1">
                    ${vChip('', 'เว้นว่าง')}
                    ${vChip('22kV', '22kV')}
                    ${vChip('115kV', '115kV')}
                  </div>
                </div>
                <input type="text" data-or-f-input="voltagePrefix" data-or-f-idx="${idx}" value="${escapeHtml(f.voltagePrefix)}" placeholder="เช่น 22kV / 115kV หรือเว้นว่าง" class="w-full px-2.5 py-1.5 text-sm bg-white rounded-lg border border-slate-300 outline-none">
              </div>

              <div class="md:col-span-3">
                <label class="block text-[11px] font-bold mb-1" style="color:${theme.hex};">รหัสฟีดเดอร์ (ลำดับ ${idx + 1})</label>
                <input type="text" data-or-f-input="feederName" data-or-f-idx="${idx}" value="${escapeHtml(f.feederName)}" placeholder="เช่น BNF05, BWI04" class="w-full px-2.5 py-1.5 text-sm bg-white rounded-lg border font-semibold outline-none" style="border-color:${theme.border};">
              </div>

              <div class="md:col-span-6">
                <label class="block text-[11px] font-bold mb-1" style="color:${theme.hex};">ขอดับไฟจาก-ถึง (รหัสอุปกรณ์หรือสถานที่ปลด DDE)</label>
                <textarea rows="2" data-or-f-input="fromTo" data-or-f-idx="${idx}" placeholder="เช่น จุดปลดPG ถึง BNF5VS-104 ถึง BNF5VS-105 ถึง ปลายสาย" class="w-full px-2.5 py-1.5 text-sm bg-white rounded-lg border outline-none resize-y" style="border-color:${theme.border};">${escapeHtml(f.fromTo)}</textarea>
              </div>
            </div>

            <div class="mt-1.5 text-[11px] text-slate-600">
              <span>แสดงในบริเวณไฟดับ: </span>
              <span class="or-f-area-preview font-semibold" style="color:${theme.hex};">${escapeHtml(areaPreview)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderAdminBranchBarAndHeader() {
    const doc = root.document;
    if (!doc) return;
    const branch = getActiveBranch();
    const branchTxt = doc.getElementById('orActiveBranchText');
    const histBranchTxt = doc.getElementById('orHistoryBranchTitle');
    if (branchTxt) branchTxt.textContent = branch;
    if (histBranchTxt) histBranchTxt.textContent = branch;

    const adminWrap = doc.getElementById('orAdminBranchWrap');
    const adminSel = doc.getElementById('orAdminBranchSelect');
    if (adminWrap && adminSel) {
      if (isAdminRole()) {
        adminWrap.classList.remove('hidden');
        adminWrap.classList.add('flex');
        const branches = collectKnownBranches();
        adminSel.innerHTML = branches
          .map((b) => `<option value="${escapeHtml(b)}" ${b === branch ? 'selected' : ''}>${escapeHtml(b)}</option>`)
          .join('');
      } else {
        adminWrap.classList.add('hidden');
        adminWrap.classList.remove('flex');
      }
    }
    renderSavedCountBadgesInWorkspace();
    renderCloudSyncPillUI();
  }

  function renderCloudSyncPillUI() {
    const doc = root.document;
    const el = doc?.getElementById?.('orCloudSyncStatusText');
    if (!el) return;
    const branch = getActiveBranch();
    const pending = readPendingSyncBranches().includes(branch);
    if (state.isSyncingCloud) {
      el.textContent = 'กำลังซิงค์ข้อมูลกลุ่ม กฟส...';
    } else if (pending) {
      el.textContent = 'บันทึกในเครื่องแล้ว (รอซิงค์เมื่อออนไลน์)';
    } else {
      el.textContent = 'ซิงค์ภายในกลุ่ม กฟส. เรียบร้อย';
    }
  }

  function renderSavedCountBadgesInWorkspace() {
    const doc = root.document;
    const cntEl = doc?.getElementById?.('orSavedCountText');
    const records = getVisibleBranchRecords();
    if (cntEl) cntEl.textContent = String(records.length);
    updateEntryBadgesInHostPages();
  }

  function switchWorkspaceTab(tabName) {
    state.activeTab = tabName === 'history' ? 'history' : 'form';
    const doc = root.document;
    if (!doc) return;
    const formView = doc.getElementById('orViewForm');
    const histView = doc.getElementById('orViewHistory');
    const btnForm = doc.getElementById('orTabBtnForm');
    const btnHist = doc.getElementById('orTabBtnHistory');
    const isHist = state.activeTab === 'history';
    if (formView) formView.classList.toggle('hidden', isHist);
    if (histView) histView.classList.toggle('hidden', !isHist);
    if (btnForm) {
      btnForm.className = isHist
        ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/15 hover:bg-white/25 text-white transition whitespace-nowrap shrink-0'
        : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-[#742882] shadow-sm transition whitespace-nowrap shrink-0';
    }
    if (btnHist) {
      btnHist.className = isHist
        ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white text-[#742882] shadow-sm transition whitespace-nowrap shrink-0'
        : 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/15 hover:bg-white/25 text-white transition whitespace-nowrap shrink-0';
    }
    if (isHist) {
      renderHistoryYearFilterOptions();
      renderHistoryList();
    } else {
      updateA4ScaleBox();
    }
  }

  function collectDistinctRecordYears(records) {
    const years = new Set();
    const curBe = String(new Date().getFullYear() + 543);
    years.add(curBe);
    (Array.isArray(records) ? records : []).forEach((r) => {
      if (r?.beYear) years.add(String(r.beYear));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }

  function renderHistoryYearFilterOptions() {
    const doc = root.document;
    const sel = doc?.getElementById?.('orHistoryYearSelect');
    if (!sel) return;
    const records = getVisibleBranchRecords();
    const years = collectDistinctRecordYears(records);
    if (state.historyYear !== 'ALL' && !years.includes(state.historyYear)) {
      state.historyYear = 'ALL';
    }
    sel.innerHTML =
      '<option value="ALL">ทุกปี พ.ศ.</option>' +
      years
        .map((y) => `<option value="${escapeHtml(y)}" ${state.historyYear === y ? 'selected' : ''}>ปี พ.ศ. ${escapeHtml(y)}</option>`)
        .join('');
  }

  function renderHistoryList() {
    const doc = root.document;
    const listEl = doc?.getElementById?.('orHistoryListContainer');
    if (!listEl) return;
    const allBranchRecords = getVisibleBranchRecords();
    const q = String(state.historyQuery || '').trim().toLowerCase();
    const filtered = allBranchRecords.filter((rec) => {
      if (state.historyYear !== 'ALL' && String(rec.beYear) !== state.historyYear) return false;
      if (!q) return true;
      const rd = rec.data || {};
      const fText = (rd.feeders || [])
        .map((f) => `${f.voltagePrefix || ''} ${f.feederName || ''} ${f.fromTo || ''}`)
        .join(' ');
      const hay = [
        rec.title,
        rd.substation,
        rd.peaBranch,
        rd.docNumber,
        rd.docDateText,
        rd.outageDateText,
        rd.workDesc,
        rd.coordinatorName,
        rd.senderName,
        fText
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <div class="text-sm font-bold text-slate-700">ยังไม่มีรายการวิทยุขอดับไฟฟ้าที่ตรงกับเงื่อนไข</div>
          <p class="text-xs text-slate-500">กดปุ่ม "กรอกข้อมูล &amp; ดูเอกสาร" แล้วกด "บันทึกข้อมูล" เพื่อให้ทุกคนใน ${escapeHtml(getActiveBranch())} เรียกดูหรือแก้ไขภายหลังได้</p>
        </div>
      `;
      return;
    }

    const readOnly = isViewerReadOnly();
    listEl.innerHTML = filtered
      .map((rec) => {
        const rd = rec.data || {};
        const feeders = rd.feeders || [];
        const savedDateDisp = rec.updatedAt
          ? new Date(rec.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
          : '-';
        const feederSummaryHtml = feeders
          .map((f, idx) => {
            const th = getSeqTheme(idx);
            return `<span class="text-xs font-semibold" style="color:${th.hex};">${idx + 1}. ${escapeHtml(formatOutageAreaLine(f) || f.feederName || '-')}</span>`;
          })
          .join('<span class="text-slate-300 mx-1.5">·</span>');

        return `
          <article class="bg-white rounded-xl border border-slate-200 shadow-xs hover:border-purple-300 transition p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div class="space-y-1 min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span class="font-bold text-[#742882]">${escapeHtml(rec.ownerGroup)}</span>
                <span aria-hidden="true">·</span>
                <span>ปี พ.ศ. ${escapeHtml(rec.beYear)}</span>
                <span aria-hidden="true">·</span>
                <span>แก้ไขล่าสุด ${escapeHtml(savedDateDisp)}</span>
                ${rec.updatedBy ? `<span aria-hidden="true">·</span><span>โดย ${escapeHtml(rec.updatedBy)}</span>` : ''}
              </div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 break-words">
                สถานีไฟฟ้า ${escapeHtml(rd.substation || '-')} — ${escapeHtml(rd.outageDateText || rd.docDateText || '-')} (${escapeHtml(rd.timeStart || '-')}-${escapeHtml(rd.timeEnd || '-')} น.)
              </h3>
              <p class="text-xs text-slate-700 break-words">${escapeHtml(rd.workDesc || '-')}</p>
              <div class="pt-0.5 flex flex-wrap items-center">${feederSummaryHtml}</div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 shrink-0">
              <button type="button" data-or-hist-edit="${escapeHtml(rec.id)}" class="px-3 py-1.5 rounded-lg bg-[#742882] hover:bg-[#5e1f6a] text-white text-xs font-bold shadow-xs transition">
                ✏️ ดึงมาแก้ไข / พิมพ์
              </button>
              <button type="button" data-or-hist-copy="${escapeHtml(rec.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold transition">
                คัดลอกเป็นใบใหม่
              </button>
              ${
                !readOnly
                  ? `<button type="button" data-or-hist-del="${escapeHtml(rec.id)}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition">ลบ</button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ================= Record Save / Load / Delete =================
  function saveCurrentFormRecord() {
    if (isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้');
      return null;
    }
    const branch = getActiveBranch();
    const cleanForm = normalizeFormPayload(state.form, branch);
    const hasAnyFeeder = cleanForm.feeders.some(
      (f) => String(f.feederName || '').trim() || String(f.fromTo || '').trim()
    );
    if (!String(cleanForm.substation || '').trim() && !String(cleanForm.workDesc || '').trim() && !hasAnyFeeder) {
      showToast('⚠️ กรุณาระบุสถานีไฟฟ้า ลักษณะงาน หรือฟีดเดอร์อย่างน้อย 1 ช่องก่อนบันทึก');
      return null;
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const actor = getCurrentUsername();
    const all = readAllSavedRecordsRaw();
    let recId = String(state.currentRecordId || '').trim();
    let existingIdx = recId ? all.findIndex((r) => r && r.id === recId) : -1;

    if (!recId || existingIdx < 0) {
      recId = uid();
      state.currentRecordId = recId;
    }

    const prev = existingIdx >= 0 ? all[existingIdx] : null;
    const savedRec = normalizeSavedOutageRecord(
      {
        id: recId,
        ownerGroup: branch,
        beYear: extractBuddhistYearFromRecord(cleanForm),
        data: cleanForm,
        createdBy: prev?.createdBy || actor,
        updatedBy: actor,
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
        updatedAtMs: nowMs
      },
      branch
    );

    if (existingIdx >= 0) {
      all[existingIdx] = savedRec;
    } else {
      all.unshift(savedRec);
    }
    writeAllSavedRecordsRaw(all);
    state.form = JSON.parse(JSON.stringify(cleanForm));
    renderSavedCountBadgesInWorkspace();
    syncFormInputsFromState();
    pushBranchOutageRadioShardToCloud(branch).catch(() => {});
    showToast(`💾 บันทึกใบวิทยุขอดับไฟฟ้า (${branch}) เรียบร้อยแล้ว`);
    return savedRec;
  }

  function loadRecordIntoEditor(recordId, asCopy) {
    const rec = getVisibleBranchRecords().find((r) => r.id === recordId);
    if (!rec) {
      showToast('⚠️ ไม่พบรายการที่เลือก');
      return false;
    }
    state.currentRecordId = asCopy ? '' : rec.id;
    state.form = normalizeFormPayload(JSON.parse(JSON.stringify(rec.data)), rec.ownerGroup);
    if (asCopy) {
      state.form.docDateText = formatThaiDateShortText(new Date());
      state.form.docNumber = '';
    }
    switchWorkspaceTab('form');
    syncFormInputsFromState();
    showToast(asCopy ? '📋 คัดลอกข้อมูลเป็นใบใหม่แล้ว แก้ไขต่อได้เลย' : '✏️ ดึงข้อมูลใบวิทยุขอดับไฟมาแก้ไขแล้ว');
    return true;
  }

  function confirmDeleteSavedRecord() {
    if (isViewerReadOnly()) return false;
    const targetId = String(state.deleteTargetRecordId || '').trim();
    if (!targetId) return false;
    const branch = getActiveBranch();
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const all = readAllSavedRecordsRaw().map((r) => {
      if (!r || r.id !== targetId) return r;
      return {
        id: r.id,
        ownerGroup: normalizeBranchName(r.ownerGroup) || branch,
        beYear: r.beYear || '',
        _deleted: true,
        updatedAt: nowIso,
        updatedAtMs: nowMs,
        updatedBy: getCurrentUsername()
      };
    });
    writeAllSavedRecordsRaw(all);
    if (state.currentRecordId === targetId) {
      state.currentRecordId = '';
      syncFormInputsFromState();
    }
    state.deleteTargetRecordId = '';
    closeDeleteConfirmModal();
    renderSavedCountBadgesInWorkspace();
    renderHistoryList();
    pushBranchOutageRadioShardToCloud(branch).catch(() => {});
    showToast('🗑️ ลบรายการเรียบร้อยแล้ว');
    return true;
  }

  // ================= Modals: Export PDF, PM Picker, SCADA Pin Picker, Branch Defaults, Protected SAMerror =================
  function openExportPdfModal() {
    root.document?.getElementById?.('orExportPdfModal')?.classList.remove('hidden');
  }
  function closeExportPdfModal() {
    root.document?.getElementById?.('orExportPdfModal')?.classList.add('hidden');
  }

  function openPmPlanPickerModal() {
    const doc = root.document;
    const modal = doc?.getElementById?.('orPmPlanPickerModal');
    if (!modal) return;
    state.pmPickerQuery = '';
    const inp = doc.getElementById('orPmPickerSearchInput');
    if (inp) inp.value = '';
    const brLbl = doc.getElementById('orPmPickerBranchText');
    if (brLbl) brLbl.textContent = getActiveBranch();
    renderPmPlanPickerList();
    modal.classList.remove('hidden');
  }

  function closePmPlanPickerModal() {
    root.document?.getElementById?.('orPmPlanPickerModal')?.classList.add('hidden');
  }

  function renderPmPlanPickerList() {
    const doc = root.document;
    const body = doc?.getElementById?.('orPmPickerListBody');
    if (!body) return;
    const branch = getActiveBranch();
    const plans = readBranchPmPlansList(branch);
    const q = String(state.pmPickerQuery || '').trim().toLowerCase();
    const filtered = plans.filter((p) => {
      if (!q) return true;
      const eqJson = JSON.stringify([p.equipGroups22kV, p.equipGroups115kV, p.equipCode, p.feeder] || '');
      const hay = `${p.title || ''} ${p.date || ''} ${p.timeSlot || ''} ${p.note || ''} ${eqJson}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      body.innerHTML = `
        <div class="text-center py-8 px-4 text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
          ไม่พบแผนงาน PM ดับไฟของ ${escapeHtml(branch)} (สามารถสร้างแผนงานใน "📅 ปฏิทินแผน PM" หรือกรอกข้อมูลในฟอร์มได้โดยตรง)
        </div>
      `;
      return;
    }

    body.innerHTML = filtered
      .map((p) => {
        const previewForm = convertPmPlanToOutageRadioForm(p);
        const fSummary = (previewForm.feeders || [])
          .map((f) => formatOutageAreaLine(f))
          .filter(Boolean)
          .join(' | ');
        const isDone = p.status === 'done';
        return `
          <div class="p-3 rounded-xl border border-slate-200 hover:border-indigo-400 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition">
            <div class="space-y-0.5 min-w-0 flex-1">
              <div class="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                <span class="font-bold text-indigo-700">${escapeHtml(previewForm.outageDateText || p.date || '-')}</span>
                <span>·</span>
                <span class="tabular-nums">${escapeHtml(previewForm.timeStart)} - ${escapeHtml(previewForm.timeEnd)} น.</span>
                ${isDone ? '<span>·</span><span class="text-emerald-700 font-semibold">ดำเนินการแล้ว</span>' : ''}
              </div>
              <div class="text-xs sm:text-sm font-bold text-slate-900 break-words">${escapeHtml(p.title || 'แผนงาน PM')}</div>
              ${fSummary ? `<div class="text-[11px] text-sky-700 font-medium break-words">⚡ ${escapeHtml(fSummary)}</div>` : ''}
            </div>
            <button type="button" data-or-pick-pm="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0">
              ดึงเข้าฟอร์ม ร.29
            </button>
          </div>
        `;
      })
      .join('');
  }

  function applyPmPlanObjectToForm(planObj) {
    if (!planObj || typeof planObj !== 'object') return false;
    const planBranch = normalizeBranchName(planObj.ownerGroup);
    if (isAdminRole() && planBranch) {
      state.adminSelectedBranch = planBranch;
    }
    state.currentRecordId = '';
    state.form = convertPmPlanToOutageRadioForm(planObj, state.form);
    if (state.isOpen) {
      renderAdminBranchBarAndHeader();
      switchWorkspaceTab('form');
      syncFormInputsFromState();
      showToast(`📅 ดึงข้อมูลจากแผน PM (${state.form.feeders.length} ลำดับฟีดเดอร์) เข้าใบวิทยุ ร.29 แล้ว`);
    }
    return true;
  }

  function openScadaPinPickerForFeeder(feederIdx) {
    const doc = root.document;
    const modal = doc?.getElementById?.('orScadaPinPickerModal');
    const feeder = state.form?.feeders?.[feederIdx];
    if (!modal || !feeder) return;
    state.scadaPinPickerFeederId = feeder.id;
    state.scadaPinPickerQuery = '';
    const inp = doc.getElementById('orScadaPinSearchInput');
    if (inp) inp.value = '';
    renderScadaPinPickerList();
    modal.classList.remove('hidden');
  }

  function closeScadaPinPickerModal() {
    root.document?.getElementById?.('orScadaPinPickerModal')?.classList.add('hidden');
  }

  function appendTokenToActivePickerFeeder(tokenText, pinIdOpt) {
    const cleanTok = String(tokenText || '').trim();
    if (!cleanTok || !state.form) return;
    const feeder = state.form.feeders.find((f) => f.id === state.scadaPinPickerFeederId);
    if (!feeder) return;
    const cur = String(feeder.fromTo || '').trim();
    feeder.fromTo = cur ? `${cur} ถึง ${cleanTok}` : cleanTok;
    if (pinIdOpt) {
      if (!Array.isArray(feeder.pinIds)) feeder.pinIds = [];
      if (!feeder.pinIds.includes(pinIdOpt)) feeder.pinIds.push(pinIdOpt);
    }
    if (!feeder.feederName) {
      const pins = readBranchScadaPinsList();
      const matched = pins.find((p) => p.id === pinIdOpt || p.code === cleanTok);
      if (matched?.circuit) feeder.feederName = matched.circuit;
    }
    syncFormInputsFromState();
    showToast(`➕ เพิ่ม "${cleanTok}" เข้าแนวขอดับไฟแล้ว`);
  }

  function renderScadaPinPickerList() {
    const doc = root.document;
    const body = doc?.getElementById?.('orScadaPinListBody');
    if (!body) return;
    const feeder = state.form?.feeders?.find((f) => f.id === state.scadaPinPickerFeederId);
    const preferredCircuit = String(feeder?.feederName || '').trim().toLowerCase();
    const pins = readBranchScadaPinsList();
    const q = String(state.scadaPinPickerQuery || '').trim().toLowerCase();

    const filtered = pins
      .filter((p) => {
        if (!q) return true;
        return `${p.code} ${p.name} ${p.circuit} ${p.eqType}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (preferredCircuit) {
          const aMatch = a.circuit.toLowerCase() === preferredCircuit ? 0 : 1;
          const bMatch = b.circuit.toLowerCase() === preferredCircuit ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
        }
        return a.code.localeCompare(b.code, 'th');
      })
      .slice(0, 120);

    if (!filtered.length) {
      body.innerHTML = `<div class="text-center py-6 text-xs text-slate-500">ไม่พบหมุดอุปกรณ์ SCADA ที่ค้นหาในสาขา ${escapeHtml(getActiveBranch())}</div>`;
      return;
    }

    body.innerHTML = filtered
      .map(
        (p) => `
        <button type="button" data-or-pick-pin-code="${escapeHtml(p.code)}" data-or-pick-pin-id="${escapeHtml(p.id)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 hover:border-sky-400 hover:bg-sky-50 flex items-center justify-between gap-2 text-left transition">
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(p.code)}</div>
            <div class="text-[11px] text-slate-500 truncate">${escapeHtml(p.name)}${p.circuit ? ` · วงจร ${escapeHtml(p.circuit)}` : ''}</div>
          </div>
          <span class="text-[11px] font-bold text-sky-700 shrink-0">+ ต่อท้าย "ถึง"</span>
        </button>
      `
      )
      .join('');
  }

  async function launchScadaSimulationFromCurrentForm() {
    if (!state.form) return false;
    const equipGroups22kV = [];
    const equipGroups115kV = [];
    (state.form.feeders || []).forEach((f) => {
      const devices = String(f.fromTo || '')
        .split(/\s*ถึง\s*|\s*->\s*|\s*→\s*/)
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !/^(?:จุดปลด\s*pg|จุดปลดpg|ต้นสาย|ปลายสาย)$/i.test(s));
      const circuit = String(f.feederName || '').trim();
      const pinIds = Array.isArray(f.pinIds) ? f.pinIds.slice() : [];
      if (!devices.length && !circuit && !pinIds.length) return;
      const grp = { circuit, devices, pinIds };
      if (/115/.test(String(f.voltagePrefix || '')) || /115/.test(circuit)) {
        equipGroups115kV.push(grp);
      } else {
        equipGroups22kV.push(grp);
      }
    });

    if (!equipGroups22kV.length && !equipGroups115kV.length) {
      showToast('⚠️ กรุณาระบุรหัสฟีดเดอร์หรือรหัสสวิตช์อุปกรณ์ในหมวดที่ 2 ก่อนเปิดผังสกาด้าจำลอง');
      return false;
    }

    const ensurePmFn =
      root.__peaLazyModulesState?.ensurePmCalendarLoaded ||
      root.__peaLazyLoader?.ensurePmLoaded;
    if (typeof root.openPmPlanInScadaSimulation !== 'function' && typeof ensurePmFn === 'function') {
      await ensurePmFn(true);
    }

    if (typeof root.openPmPlanInScadaSimulation !== 'function') {
      showToast('⚠️ ไม่สามารถเรียกโมดูลผังสกาด้าจำลองได้ในขณะนี้');
      return false;
    }

    const overlay = root.document?.getElementById?.('peaOutageRadioOverlay');
    if (overlay) overlay.classList.add('hidden');

    await root.openPmPlanInScadaSimulation({
      __customOutageSim: true,
      ownerGroup: getActiveBranch(),
      title: state.form.workDesc || `วิทยุขอดับไฟ สฟฟ.${state.form.substation || ''}`,
      equipGroups22kV,
      equipGroups115kV,
      returnButtonLabel: '↩️ กลับหน้าวิทยุขอดับไฟฟ้า',
      onReturnCallback: () => {
        const ov = root.document?.getElementById?.('peaOutageRadioOverlay');
        if (ov && state.isOpen && !isHostLoginBlocking()) {
          ov.classList.remove('hidden');
          updateA4ScaleBox();
        }
      }
    });
    return true;
  }

  function openBranchDefaultsModal() {
    const doc = root.document;
    const modal = doc?.getElementById?.('orBranchDefaultsModal');
    if (!modal) return;
    const branch = getActiveBranch();
    const defs = getBranchHeaderDefaults(branch);
    const setVal = (id, val) => {
      const el = doc.getElementById(id);
      if (el) el.value = String(val || '');
    };
    const lbl = doc.getElementById('orDefaultsBranchLabel');
    if (lbl) lbl.textContent = branch;
    setVal('orDefReceiverName', defs.receiverName);
    setVal('orDefReceiverPos', defs.receiverPos);
    setVal('orDefSenderName', defs.senderName || state.form?.senderName || '');
    setVal('orDefSenderPos', defs.senderPos || state.form?.senderPos || '');
    setVal('orDefSubstation', defs.defaultSubstation || state.form?.substation || '');
    setVal('orDefDispatchTo', defs.dispatchTo || state.form?.dispatchTo || '');
    setVal('orDefCoordName', defs.coordinatorName || state.form?.coordinatorName || '');
    setVal('orDefCoordPos', defs.coordinatorPos || state.form?.coordinatorPos || '');
    modal.classList.remove('hidden');
  }

  function closeBranchDefaultsModal() {
    root.document?.getElementById?.('orBranchDefaultsModal')?.classList.add('hidden');
  }

  function saveBranchDefaultsFromModal() {
    if (isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชมไม่สามารถแก้ไขค่าเริ่มต้นสาขาได้');
      return;
    }
    const doc = root.document;
    const getVal = (id) => String(doc?.getElementById?.(id)?.value || '').trim();
    const branch = getActiveBranch();
    const saved = saveBranchHeaderDefaults(branch, {
      receiverName: getVal('orDefReceiverName'),
      receiverPos: getVal('orDefReceiverPos'),
      senderName: getVal('orDefSenderName'),
      senderPos: getVal('orDefSenderPos'),
      defaultSubstation: getVal('orDefSubstation'),
      dispatchTo: getVal('orDefDispatchTo'),
      coordinatorName: getVal('orDefCoordName'),
      coordinatorPos: getVal('orDefCoordPos')
    });
    if (state.form) {
      if (saved.receiverName) state.form.receiverName = saved.receiverName;
      if (saved.receiverPos) state.form.receiverPos = saved.receiverPos;
      if (saved.senderName) {
        state.form.senderName = saved.senderName;
        if (!state.form.signerManual) state.form.signerName = saved.senderName;
      }
      if (saved.senderPos) {
        state.form.senderPos = saved.senderPos;
        if (!state.form.signerManual) state.form.signerPos = saved.senderPos;
      }
      if (!state.form.substation && saved.defaultSubstation) state.form.substation = saved.defaultSubstation;
      if (saved.coordinatorName && !state.form.coordinatorName) state.form.coordinatorName = saved.coordinatorName;
      if (saved.coordinatorPos) state.form.coordinatorPos = saved.coordinatorPos;
      if (saved.dispatchTo) state.form.dispatchTo = saved.dispatchTo;
      syncFormInputsFromState();
    }
    closeBranchDefaultsModal();
    pushBranchOutageRadioShardToCloud(branch).catch(() => {});
    showToast(`⚙️ บันทึกค่าเริ่มต้นหัวกระดาษของ ${branch} เรียบร้อยแล้ว`);
  }

  function openProtectedActionModal(actionType) {
    const doc = root.document;
    const modal = doc?.getElementById?.('orProtectedActionModal');
    if (!modal) return;
    if (actionType === 'annual_reset' && isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถล้างข้อมูลรายปีได้');
      return;
    }
    state.pendingProtectedAction = actionType;
    const branch = getActiveBranch();
    const titleEl = doc.getElementById('orProtectedModalTitle');
    const descEl = doc.getElementById('orProtectedModalDesc');
    const hdrEl = doc.getElementById('orProtectedModalHeader');
    const resetWrap = doc.getElementById('orAnnualResetOptionsWrap');
    const confirmBtn = doc.getElementById('orConfirmProtectedModalBtn');
    const passInput = doc.getElementById('orProtectedPasscodeInput');
    const errEl = doc.getElementById('orProtectedPasscodeError');

    if (passInput) passInput.value = '';
    if (errEl) errEl.classList.add('hidden');

    if (actionType === 'annual_reset') {
      if (titleEl) titleEl.textContent = '🗑️ ยืนยันรหัสล้างข้อมูลรายปี (วิทยุขอดับไฟฟ้า)';
      if (descEl) {
        descEl.textContent = `การล้างข้อมูลจะมีผลเฉพาะใบวิทยุขอดับไฟฟ้าภายในกลุ่ม "${branch}" เท่านั้น ไม่กระทบสาขาอื่น กรุณากรอกรหัสยืนยันเพื่อดำเนินการ`;
      }
      if (hdrEl) hdrEl.className = 'bg-rose-700 text-white px-5 py-3.5 flex items-center justify-between';
      if (confirmBtn) {
        confirmBtn.textContent = 'ยืนยันล้างข้อมูลรายปี';
        confirmBtn.className = 'px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm';
      }
      if (resetWrap) {
        resetWrap.classList.remove('hidden');
        const yearSel = doc.getElementById('orAnnualResetYearSelect');
        if (yearSel) {
          const recs = getVisibleBranchRecords(branch);
          const years = collectDistinctRecordYears(recs);
          yearSel.innerHTML =
            years
              .map((y) => {
                const c = recs.filter((r) => String(r.beYear) === y).length;
                return `<option value="${escapeHtml(y)}">ล้างเฉพาะปี พ.ศ. ${escapeHtml(y)} (${c} รายการ)</option>`;
              })
              .join('') +
            `<option value="ALL">ล้างข้อมูลทุกปีของ ${escapeHtml(branch)} (${recs.length} รายการ)</option>`;
        }
      }
    } else {
      if (titleEl) titleEl.textContent = '📊 ยืนยันรหัสส่งออกไฟล์ Excel (วิทยุขอดับไฟฟ้า)';
      if (descEl) {
        descEl.textContent = `ส่งออกใบวิทยุขอดับไฟใบปัจจุบัน และทะเบียนคุมรายปีของกลุ่ม "${branch}" เป็นไฟล์ Excel (.xlsx) กรุณากรอกรหัสยืนยัน`;
      }
      if (hdrEl) hdrEl.className = 'bg-emerald-800 text-white px-5 py-3.5 flex items-center justify-between';
      if (confirmBtn) {
        confirmBtn.textContent = 'ยืนยันส่งออก Excel';
        confirmBtn.className = 'px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm';
      }
      if (resetWrap) resetWrap.classList.add('hidden');
    }

    modal.classList.remove('hidden');
    safeSetTimeout(() => passInput?.focus?.(), 60);
  }

  function closeProtectedActionModal() {
    state.pendingProtectedAction = '';
    root.document?.getElementById?.('orProtectedActionModal')?.classList.add('hidden');
  }

  async function submitProtectedActionModal() {
    const doc = root.document;
    const passInput = doc?.getElementById?.('orProtectedPasscodeInput');
    const errEl = doc?.getElementById?.('orProtectedPasscodeError');
    const code = String(passInput?.value || '');
    if (!verifyProtectedPasscode(code)) {
      if (errEl) errEl.classList.remove('hidden');
      passInput?.focus?.();
      return false;
    }
    if (errEl) errEl.classList.add('hidden');
    const action = state.pendingProtectedAction;
    const yearVal = String(doc?.getElementById?.('orAnnualResetYearSelect')?.value || 'ALL');
    const autoBackup = Boolean(doc?.getElementById?.('orAutoExportBeforeResetChk')?.checked);
    closeProtectedActionModal();

    if (action === 'annual_reset') {
      await executeAnnualResetWithPasscode(code, yearVal, autoBackup);
      return true;
    }
    if (action === 'excel') {
      await executeExcelExportForBranch(state.activeTab === 'history' ? state.historyYear : 'ALL');
      return true;
    }
    return false;
  }

  function openDeleteConfirmModal(recordId) {
    const rec = getVisibleBranchRecords().find((r) => r.id === recordId);
    if (!rec) return;
    state.deleteTargetRecordId = rec.id;
    const doc = root.document;
    const desc = doc?.getElementById?.('orDeleteConfirmDesc');
    if (desc) desc.textContent = `ต้องการลบรายการ "${rec.title}" ออกจากทะเบียนของ ${rec.ownerGroup} ใช่หรือไม่?`;
    doc?.getElementById?.('orDeleteConfirmModal')?.classList.remove('hidden');
  }

  function closeDeleteConfirmModal() {
    state.deleteTargetRecordId = '';
    root.document?.getElementById?.('orDeleteConfirmModal')?.classList.add('hidden');
  }

  // ================= Event Delegation Binding =================
  function bindWorkspaceEvents(overlay) {
    const doc = root.document;

    overlay.querySelector('#orBackCloseBtn')?.addEventListener('click', () => closeWorkspace());
    overlay.querySelector('#orTabBtnForm')?.addEventListener('click', () => switchWorkspaceTab('form'));
    overlay.querySelector('#orTabBtnHistory')?.addEventListener('click', () => switchWorkspaceTab('history'));
    overlay.querySelector('#orOpenExportPdfBtn')?.addEventListener('click', () => openExportPdfModal());
    overlay.querySelector('#orBottomExportPdfBtn')?.addEventListener('click', () => openExportPdfModal());
    overlay.querySelector('#orCloseExportModalBtn')?.addEventListener('click', () => closeExportPdfModal());

    overlay.querySelector('#orPullFromPmBtn')?.addEventListener('click', () => openPmPlanPickerModal());
    overlay.querySelector('#orClosePmPickerBtn')?.addEventListener('click', () => closePmPlanPickerModal());
    overlay.querySelector('#orPmPickerSearchInput')?.addEventListener('input', (ev) => {
      state.pmPickerQuery = ev.target.value || '';
      renderPmPlanPickerList();
    });

    overlay.querySelector('#orCloseScadaPinPickerBtn')?.addEventListener('click', () => closeScadaPinPickerModal());
    overlay.querySelector('#orScadaPinSearchInput')?.addEventListener('input', (ev) => {
      state.scadaPinPickerQuery = ev.target.value || '';
      renderScadaPinPickerList();
    });

    overlay.querySelector('#orNewBlankFormBtn')?.addEventListener('click', () => {
      state.currentRecordId = '';
      state.form = createBlankFormForBranch(getActiveBranch());
      syncFormInputsFromState();
      showToast('✨ เริ่มฟอร์มวิทยุขอดับไฟฟ้าใบใหม่แล้ว');
    });

    overlay.querySelector('#orDetachEditAsNewBtn')?.addEventListener('click', () => {
      state.currentRecordId = '';
      syncFormInputsFromState();
      showToast('📋 แยกเป็นใบใหม่แล้ว กดบันทึกเพื่อสร้างรายการใหม่ได้เลย');
    });

    overlay.querySelector('#orBranchDefaultsBtn')?.addEventListener('click', () => openBranchDefaultsModal());
    overlay.querySelector('#orCloseBranchDefaultsBtn')?.addEventListener('click', () => closeBranchDefaultsModal());
    overlay.querySelector('#orCancelBranchDefaultsBtn')?.addEventListener('click', () => closeBranchDefaultsModal());
    overlay.querySelector('#orSaveBranchDefaultsBtn')?.addEventListener('click', () => saveBranchDefaultsFromModal());

    overlay.querySelector('#orSaveRecordBtn')?.addEventListener('click', () => saveCurrentFormRecord());
    overlay.querySelector('#orExportExcelProtectedBtn')?.addEventListener('click', () => openProtectedActionModal('excel'));
    overlay.querySelector('#orHistoryExcelBtn')?.addEventListener('click', () => openProtectedActionModal('excel'));
    overlay.querySelector('#orAnnualResetProtectedBtn')?.addEventListener('click', () => openProtectedActionModal('annual_reset'));

    overlay.querySelector('#orCloseProtectedModalBtn')?.addEventListener('click', () => closeProtectedActionModal());
    overlay.querySelector('#orCancelProtectedModalBtn')?.addEventListener('click', () => closeProtectedActionModal());
    overlay.querySelector('#orConfirmProtectedModalBtn')?.addEventListener('click', () => submitProtectedActionModal());
    overlay.querySelector('#orProtectedPasscodeInput')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        submitProtectedActionModal();
      }
    });

    overlay.querySelector('#orCancelDeleteRecordBtn')?.addEventListener('click', () => closeDeleteConfirmModal());
    overlay.querySelector('#orConfirmDeleteRecordBtn')?.addEventListener('click', () => confirmDeleteSavedRecord());

    overlay.querySelector('#orJumpPreviewBtn')?.addEventListener('click', () => {
      doc?.getElementById?.('orPdfPreviewSection')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });

    overlay.querySelector('#orAddFeederRowBtn')?.addEventListener('click', () => {
      if (!state.form) return;
      const lastPrefix = state.form.feeders[state.form.feeders.length - 1]?.voltagePrefix || '';
      state.form.feeders.push({ id: uid(), voltagePrefix: lastPrefix, feederName: '', fromTo: '', pinIds: [] });
      renderDynamicFeederCards();
      renderA4LivePreview();
    });
    overlay.querySelector('#orAddFeederBottomBtn')?.addEventListener('click', () => {
      if (!state.form) return;
      const lastPrefix = state.form.feeders[state.form.feeders.length - 1]?.voltagePrefix || '';
      state.form.feeders.push({ id: uid(), voltagePrefix: lastPrefix, feederName: '', fromTo: '', pinIds: [] });
      renderDynamicFeederCards();
      renderA4LivePreview();
    });

    overlay.querySelector('#orOpenScadaSimBtn')?.addEventListener('click', () => {
      launchScadaSimulationFromCurrentForm();
    });

    overlay.querySelector('#orAccordionToggleBtn')?.addEventListener('click', () => {
      state.accordionOpen = !state.accordionOpen;
      const body = doc?.getElementById?.('orAccordionBody');
      const arrow = doc?.getElementById?.('orAccordionArrow');
      const btn = doc?.getElementById?.('orAccordionToggleBtn');
      if (body) body.classList.toggle('hidden', !state.accordionOpen);
      if (arrow) arrow.textContent = state.accordionOpen ? '▲ ย่อเก็บ' : '▼ เปิด';
      if (btn) btn.setAttribute('aria-expanded', state.accordionOpen ? 'true' : 'false');
    });

    overlay.querySelector('#orToggleColorModeBtn')?.addEventListener('click', () => {
      state.highlightPreview = !state.highlightPreview;
      renderA4LivePreview();
    });

    overlay.querySelector('#orZoomInBtn')?.addEventListener('click', () => {
      state.zoomMode = 'manual';
      state.manualZoom = Math.min(1.5, Math.round((state.manualZoom + 0.1) * 10) / 10);
      updateA4ScaleBox();
    });
    overlay.querySelector('#orZoomOutBtn')?.addEventListener('click', () => {
      state.zoomMode = 'manual';
      state.manualZoom = Math.max(0.35, Math.round((state.manualZoom - 0.1) * 10) / 10);
      updateA4ScaleBox();
    });
    overlay.querySelector('#orZoomFitBtn')?.addEventListener('click', () => {
      state.zoomMode = 'fit';
      updateA4ScaleBox();
    });

    overlay.querySelector('#orPickerDocDate')?.addEventListener('change', (ev) => {
      const formatted = formatThaiDateShortText(ev.target.value);
      if (formatted && state.form) {
        state.form.docDateText = formatted;
        const txtInp = doc?.getElementById?.('orInpDocDateText');
        if (txtInp) txtInp.value = formatted;
        renderA4LivePreview();
      }
    });
    overlay.querySelector('#orPickerOutageDate')?.addEventListener('change', (ev) => {
      const formatted = formatThaiDateWithDayText(ev.target.value);
      if (formatted && state.form) {
        state.form.outageDateText = formatted;
        const txtInp = doc?.getElementById?.('orInpOutageDateText');
        if (txtInp) txtInp.value = formatted;
        renderA4LivePreview();
      }
    });

    overlay.querySelector('#orAdminBranchSelect')?.addEventListener('change', (ev) => {
      if (!isAdminRole()) return;
      state.adminSelectedBranch = normalizeBranchName(ev.target.value);
      state.currentRecordId = '';
      state.form = createBlankFormForBranch(getActiveBranch());
      renderAdminBranchBarAndHeader();
      syncFormInputsFromState();
      if (state.activeTab === 'history') {
        renderHistoryYearFilterOptions();
        renderHistoryList();
      }
      pullLatestOutageRadioFromCloud(true).catch(() => {});
    });

    overlay.querySelector('#orHistorySearchInput')?.addEventListener('input', (ev) => {
      state.historyQuery = ev.target.value || '';
      renderHistoryList();
    });
    overlay.querySelector('#orHistoryYearSelect')?.addEventListener('change', (ev) => {
      state.historyYear = ev.target.value || 'ALL';
      renderHistoryList();
    });
    overlay.querySelector('#orSyncCloudNowBtn')?.addEventListener('click', async () => {
      showToast('🔄 กำลังดึงข้อมูลล่าสุดของกลุ่ม กฟส...');
      await pullLatestOutageRadioFromCloud(true);
      renderHistoryYearFilterOptions();
      renderHistoryList();
      showToast('✅ ซิงค์ข้อมูลล่าสุดเรียบร้อยแล้ว');
    });

    // Live form input delegation
    overlay.addEventListener('input', (ev) => {
      const t = ev.target;
      if (!t || !state.form) return;
      const fieldKey = t.getAttribute?.('data-or-field');
      if (fieldKey) {
        if (t.type === 'checkbox') {
          state.form[fieldKey] = Boolean(t.checked);
        } else {
          state.form[fieldKey] = t.value;
          if (fieldKey === 'senderName' && !state.form.signerManual) {
            state.form.signerName = t.value;
            const sEl = doc?.getElementById?.('orInpSignerName');
            if (sEl && doc.activeElement !== sEl) sEl.value = t.value;
          } else if (fieldKey === 'senderPos' && !state.form.signerManual) {
            state.form.signerPos = t.value;
            const pEl = doc?.getElementById?.('orInpSignerPos');
            if (pEl && doc.activeElement !== pEl) pEl.value = t.value;
          } else if (fieldKey === 'signerName' || fieldKey === 'signerPos') {
            state.form.signerManual = true;
          }
        }
        renderA4LivePreview();
        return;
      }

      const fProp = t.getAttribute?.('data-or-f-input');
      if (fProp) {
        const idx = Number(t.getAttribute('data-or-f-idx'));
        const fItem = state.form.feeders[idx];
        if (fItem) {
          fItem[fProp] = t.value;
          const card = t.closest('div.rounded-xl');
          const previewSpan = card?.querySelector?.('.or-f-area-preview');
          if (previewSpan) previewSpan.textContent = formatOutageAreaLine(fItem) || '-';
          renderA4LivePreview();
        }
      }
    });

    overlay.addEventListener('change', (ev) => {
      const t = ev.target;
      if (!t || !state.form) return;
      const fieldKey = t.getAttribute?.('data-or-field');
      if (fieldKey && t.type === 'checkbox') {
        state.form[fieldKey] = Boolean(t.checked);
        renderA4LivePreview();
      }
    });

    // Click delegation for dynamic buttons inside cards/modals/history
    overlay.addEventListener('click', (ev) => {
      const btn = ev.target?.closest?.('button');
      if (!btn || !state.form) return;

      if (btn.hasAttribute('data-or-f-vchip')) {
        const idx = Number(btn.getAttribute('data-or-f-idx'));
        const val = btn.getAttribute('data-or-f-vchip') || '';
        if (state.form.feeders[idx]) {
          state.form.feeders[idx].voltagePrefix = val;
          renderDynamicFeederCards();
          renderA4LivePreview();
        }
        return;
      }
      if (btn.hasAttribute('data-or-f-del')) {
        const idx = Number(btn.getAttribute('data-or-f-del'));
        if (state.form.feeders.length > 1) {
          state.form.feeders.splice(idx, 1);
          renderDynamicFeederCards();
          renderA4LivePreview();
        }
        return;
      }
      if (btn.hasAttribute('data-or-f-move')) {
        const idx = Number(btn.getAttribute('data-or-f-idx'));
        const dir = Number(btn.getAttribute('data-or-f-move'));
        const target = idx + dir;
        if (target >= 0 && target < state.form.feeders.length) {
          const tmp = state.form.feeders[idx];
          state.form.feeders[idx] = state.form.feeders[target];
          state.form.feeders[target] = tmp;
          renderDynamicFeederCards();
          renderA4LivePreview();
        }
        return;
      }
      if (btn.hasAttribute('data-or-f-pickpin')) {
        openScadaPinPickerForFeeder(Number(btn.getAttribute('data-or-f-pickpin')));
        return;
      }
      if (btn.hasAttribute('data-or-quick-token')) {
        appendTokenToActivePickerFeeder(btn.getAttribute('data-or-quick-token'));
        return;
      }
      if (btn.hasAttribute('data-or-pick-pin-code')) {
        appendTokenToActivePickerFeeder(
          btn.getAttribute('data-or-pick-pin-code'),
          btn.getAttribute('data-or-pick-pin-id')
        );
        return;
      }
      if (btn.hasAttribute('data-or-pick-pm')) {
        const pmId = btn.getAttribute('data-or-pick-pm');
        const plan = readBranchPmPlansList().find((p) => p.id === pmId);
        if (plan) {
          applyPmPlanObjectToForm(plan);
          closePmPlanPickerModal();
        }
        return;
      }
      if (btn.hasAttribute('data-or-pdf-dl')) {
        downloadA4PdfWithMode(btn.getAttribute('data-or-pdf-dl'));
        return;
      }
      if (btn.hasAttribute('data-or-pdf-print')) {
        executeIsolatedDirectPrint(btn.getAttribute('data-or-pdf-print'));
        return;
      }
      if (btn.hasAttribute('data-or-hist-edit')) {
        loadRecordIntoEditor(btn.getAttribute('data-or-hist-edit'), false);
        return;
      }
      if (btn.hasAttribute('data-or-hist-copy')) {
        loadRecordIntoEditor(btn.getAttribute('data-or-hist-copy'), true);
        return;
      }
      if (btn.hasAttribute('data-or-hist-del')) {
        openDeleteConfirmModal(btn.getAttribute('data-or-hist-del'));
      }
    });
  }

  // ================= Lifecycle: Open / Close / Open From PM Plan =================
  function installRealtimeHooks() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;
    installLoginScreenObserver();

    if (root.PeaCore && typeof root.PeaCore.onRealtimeChange === 'function') {
      root.PeaCore.onRealtimeChange((keys) => {
        if (!Array.isArray(keys)) return;
        if (keys.includes('elec_app_logged_in')) {
          if (enforceLoginOverlaySafety()) return;
        }
        if (keys.includes(TECH_LOC_MAP_KEY) || keys.includes(RECORDS_STORAGE_KEY)) {
          ingestOutageRadioFromTechLocMap();
          updateEntryBadgesInHostPages();
          if (state.isOpen && state.activeTab === 'history') renderHistoryList();
        }
        if (keys.includes('elec_app_current_group') || keys.includes('elec_app_current_role')) {
          updateEntryBadgesInHostPages();
          if (state.isOpen) renderAdminBranchBarAndHeader();
        }
      });
    }

    root.addEventListener?.('storage', (ev) => {
      if (!ev) return;
      if (ev.key === 'elec_app_logged_in') {
        if (enforceLoginOverlaySafety()) return;
      }
      if (ev.key === RECORDS_STORAGE_KEY || ev.key === TECH_LOC_MAP_KEY || ev.key === RESET_META_STORAGE_KEY) {
        ingestOutageRadioFromTechLocMap();
        updateEntryBadgesInHostPages();
        if (state.isOpen) {
          renderSavedCountBadgesInWorkspace();
          if (state.activeTab === 'history') renderHistoryList();
        }
      }
    });

    if (orBroadcastChannel) {
      orBroadcastChannel.onmessage = () => {
        ingestOutageRadioFromTechLocMap();
        updateEntryBadgesInHostPages();
        if (state.isOpen) {
          renderSavedCountBadgesInWorkspace();
          if (state.activeTab === 'history') renderHistoryList();
        }
      };
    }

    root.addEventListener?.('online', () => {
      const pending = readPendingSyncBranches();
      pending.forEach((b) => {
        pushBranchOutageRadioShardToCloud(b).catch(() => {});
      });
    });

    root.addEventListener?.('popstate', () => {
      if (state.isOpen && workspaceHistoryPushed) {
        workspaceHistoryPushed = false;
        closeWorkspace({ skipHistoryBack: true });
      }
    });

    root.document?.addEventListener?.('keydown', (ev) => {
      if (!state.isOpen || ev.key !== 'Escape') return;
      const doc = root.document;
      const modalIds = [
        'orProtectedActionModal',
        'orDeleteConfirmModal',
        'orScadaPinPickerModal',
        'orPmPlanPickerModal',
        'orBranchDefaultsModal',
        'orExportPdfModal'
      ];
      for (let i = 0; i < modalIds.length; i++) {
        const m = doc.getElementById(modalIds[i]);
        if (m && !m.classList.contains('hidden')) {
          ev.stopPropagation();
          m.classList.add('hidden');
          return;
        }
      }
    });
  }

  function openWorkspace(opts) {
    if (isTechHostPage() || isHostLoginBlocking()) {
      return false;
    }
    installRealtimeHooks();
    ingestOutageRadioFromTechLocMap();
    ensureLogoDataUrlReady().catch(() => {});

    const overlay = ensureWorkspaceMounted();
    if (!overlay) return false;

    const options = opts && typeof opts === 'object' ? opts : {};
    if (!state.form || options.resetBlank) {
      state.currentRecordId = '';
      state.form = createBlankFormForBranch(getActiveBranch());
    }
    if (options.pmPlan && typeof options.pmPlan === 'object') {
      applyPmPlanObjectToForm(options.pmPlan);
    }

    root.document?.getElementById?.('pmAlertPopupModal')?.classList?.add('hidden');
    state.isOpen = true;
    overlay.classList.remove('hidden');
    if (root.document?.body) {
      root.document.body.dataset.outageRadioOpen = 'true';
    }

    if (root.history && typeof root.history.pushState === 'function' && !workspaceHistoryPushed) {
      try {
        root.history.pushState({ peaOutageRadioOpen: true }, '');
        workspaceHistoryPushed = true;
      } catch (_e) {}
    }

    renderAdminBranchBarAndHeader();
    switchWorkspaceTab(options.tab === 'history' ? 'history' : 'form');
    syncFormInputsFromState();
    safeSetTimeout(() => updateA4ScaleBox(), 60);
    pullLatestOutageRadioFromCloud(false).catch(() => {});
    return true;
  }

  function closeWorkspace(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    state.isOpen = false;
    const doc = root.document;
    const overlay = doc?.getElementById?.('peaOutageRadioOverlay');
    if (overlay) overlay.classList.add('hidden');
    if (doc?.body) {
      delete doc.body.dataset.outageRadioOpen;
    }
    if (workspaceHistoryPushed && !options.skipHistoryBack && root.history?.back) {
      workspaceHistoryPushed = false;
      try { root.history.back(); } catch (_e) {}
    } else {
      workspaceHistoryPushed = false;
    }
  }

  function openFromPmPlan(planOrId) {
    if (isTechHostPage() || isHostLoginBlocking()) {
      return false;
    }
    let resolvedPlan = null;
    if (planOrId && typeof planOrId === 'object') {
      resolvedPlan = planOrId;
    } else if (typeof root.getPmPlanSnapshotForOutageRadio === 'function') {
      resolvedPlan = root.getPmPlanSnapshotForOutageRadio(planOrId);
    }
    if (!resolvedPlan && typeof planOrId === 'string' && planOrId && planOrId !== '__FORM_DRAFT__') {
      resolvedPlan = readBranchPmPlansList().find((p) => p.id === planOrId) || null;
    }
    if (!resolvedPlan) {
      openWorkspace();
      showToast('⚠️ ไม่พบข้อมูลแผนงาน PM ที่เลือก กรุณาเลือกจากรายการแผน PM');
      return false;
    }
    return openWorkspace({ pmPlan: resolvedPlan, tab: 'form' });
  }

  // Boot initialization when lazy-loaded
  if (!isTechHostPage()) {
    ingestOutageRadioFromTechLocMap();
    updateEntryBadgesInHostPages();
    installRealtimeHooks();
  }

  const PublicApi = {
    version: MODULE_VERSION,
    openWorkspace,
    closeWorkspace,
    openFromPmPlan,
    updateEntryBadgesInHostPages,
    convertPmPlanToOutageRadioForm,
    buildOfficialA4SheetHtml,
    buildExcelWorkbookDataForBranch,
    verifyProtectedPasscode,
    executeAnnualResetWithPasscode,
    renderSinglePageA4PdfBytes,
    saveCurrentFormRecord,
    loadRecordIntoEditor,
    confirmDeleteSavedRecord,
    saveBranchHeaderDefaults,
    getBranchHeaderDefaults,
    getVisibleBranchRecords,
    ingestOutageRadioFromTechLocMap,
    buildOutageRadioShardPayload,
    formatOutageAreaLine,
    formatThaiDateShortText,
    formatThaiDateWithDayText,
    parsePmTimeSlotToStartEnd,
    isTechHostPage,
    getLogoSrcForDom,
    FALLBACK_PEA_LOGO_SVG,
    _getStateForTest: () => state
  };

  root.PeaOutageRadio = PublicApi;
  root.openOutageRadioWorkspace = openWorkspace;
  root.closeOutageRadioWorkspace = closeWorkspace;
  root.openOutageRadioFromPmPlan = openFromPmPlan;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PublicApi;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
