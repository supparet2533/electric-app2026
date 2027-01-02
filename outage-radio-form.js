(function (root) {
  'use strict';

  const MODULE_VERSION = 'v366';
  const PROTECTED_ACTION_PASSCODE = 'SAMerror';
  const RECORDS_STORAGE_KEY = 'elec_outage_radio_records_v1';
  const RESET_META_STORAGE_KEY = 'elec_outage_radio_reset_meta_v1';
  const BRANCH_DEFAULTS_STORAGE_KEY = 'elec_outage_radio_branch_defaults_v1';
  const DIAGRAM_CACHE_STORAGE_KEY = 'elec_outage_radio_diagrams_v1';
  const NOTIFIED_SIGS_STORAGE_KEY = 'elec_outage_radio_sig_notified_v1';
  const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
  const CLOUD_SHARD_PREFIX = '__SYSTEM_OUTAGE_RADIO__';
  const PENDING_CLOUD_SYNC_KEY = 'elec_pending_sync_outage_radio_v1';
  const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
  const LEGACY_PM_STORAGE_KEY = 'elec_pm_maintenance_plans_v1';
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

  const PIN_KEY_TO_HEX_OR = {
    rose: '#f43f5e',
    red: '#ef4444',
    orange: '#f97316',
    amber: '#f59e0b',
    emerald: '#10b981',
    teal: '#0d9488',
    sky: '#0ea5e9',
    blue: '#2563eb',
    indigo: '#4f46e5',
    violet: '#8b5cf6',
    fuchsia: '#d946ef',
    pink: '#ec4899',
    lime: '#65a30d',
    brown: '#a16207',
    slate: '#475569'
  };

  const SCADA_FEEDER_WIRE_PALETTE_OR = [
    '#10b981',
    '#0284c7',
    '#f97316',
    '#7c3aed',
    '#0d9488',
    '#2563eb',
    '#d97706',
    '#db2777',
    '#65a30d',
    '#a16207'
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
  let workspaceLivePollTimer = 0;
  let sheetJsLoadPromise = null;
  let html2CanvasLoadPromise = null;
  let activeIncomingSignPromise = null;
  let activeIncomingSignKey = '';
  let lastConsumedLocationSignKey = '';

  try {
    if (typeof root.BroadcastChannel === 'function') {
      orBroadcastChannel = new root.BroadcastChannel('pea_outage_radio_channel_v1');
    }
  } catch (_e) {
    orBroadcastChannel = null;
  }

  function safeSetTimeout(fn, ms) {
    if (root && typeof root.setTimeout === 'function') return root.setTimeout(fn, ms);
    if (typeof setTimeout === 'function') return setTimeout(fn, ms);
    fn();
    return 0;
  }

  function safeClearTimeout(id) {
    if (root && typeof root.clearTimeout === 'function') {
      root.clearTimeout(id);
      return;
    }
    if (typeof clearTimeout === 'function') clearTimeout(id);
  }

  function safeSetInterval(fn, ms) {
    let handle = 0;
    if (root && typeof root.setInterval === 'function') handle = root.setInterval(fn, ms);
    else if (typeof setInterval === 'function') handle = setInterval(fn, ms);
    else return 0;
    if (handle && typeof handle === 'object' && typeof handle.unref === 'function') {
      handle.unref();
    }
    return handle;
  }

  function safeClearInterval(id) {
    if (!id) return;
    if (root && typeof root.clearInterval === 'function') {
      root.clearInterval(id);
      return;
    }
    if (typeof clearInterval === 'function') clearInterval(id);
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

  function generateRandomSignToken() {
    const chars = '0123456789abcdef';
    let out = '';
    try {
      if (root.crypto && typeof root.crypto.getRandomValues === 'function') {
        const buf = new Uint8Array(16);
        root.crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length; i++) {
          out += buf[i].toString(16).padStart(2, '0');
        }
        return out;
      }
    } catch (_e) {}
    for (let i = 0; i < 32; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function generateRandomSignShortCode(lenOpt) {
    const len = Math.max(8, Math.min(14, Number(lenOpt) || 8));
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    let out = '';
    try {
      if (root.crypto && typeof root.crypto.getRandomValues === 'function') {
        const buf = new Uint8Array(len * 2);
        root.crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length && out.length < len; i++) {
          const maxUnbiased = 256 - (256 % alphabet.length);
          if (buf[i] < maxUnbiased) {
            out += alphabet[buf[i] % alphabet.length];
          }
        }
        if (out.length === len) return out;
      }
    } catch (_e) {}
    while (out.length < len) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
  }

  async function ensureLocalSarabunFontsReadyOr() {
    try {
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.ensureLocalSarabunFontsReady === 'function') {
        return await root.PeaFieldSuite.ensureLocalSarabunFontsReady(root.document);
      }
      const doc = root.document;
      if (!doc || !doc.head || typeof doc.createElement !== 'function') return true;
      if (!doc.getElementById('peaLocalSarabunFontFaces')) {
        const st = doc.createElement('style');
        st.id = 'peaLocalSarabunFontFaces';
        st.textContent = [
          "@font-face{font-family:'Sarabun';font-style:normal;font-weight:400;font-display:swap;src:url('./sarabun-thai-400.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
          "@font-face{font-family:'Sarabun';font-style:normal;font-weight:400;font-display:swap;src:url('./sarabun-latin-400.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}",
          "@font-face{font-family:'Sarabun';font-style:normal;font-weight:600;font-display:swap;src:url('./sarabun-thai-700.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
          "@font-face{font-family:'Sarabun';font-style:normal;font-weight:700;font-display:swap;src:url('./sarabun-thai-700.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
          "@font-face{font-family:'Sarabun';font-style:normal;font-weight:700;font-display:swap;src:url('./sarabun-latin-700.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}"
        ].join('\n');
        doc.head.appendChild(st);
      }
      if (doc.fonts && typeof doc.fonts.load === 'function') {
        const sample = 'การไฟฟ้าส่วนภูมิภาค วิทยุขอดับไฟ ๐๑๒๓๔๕๖๗๘๙ PEA BNF05';
        await Promise.race([
          Promise.all([
            doc.fonts.load('400 14px "Sarabun"', sample).catch(() => null),
            doc.fonts.load('700 18px "Sarabun"', sample).catch(() => null)
          ]),
          new Promise((r) => safeSetTimeout(r, 1500))
        ]);
      }
    } catch (_e) {}
    return true;
  }

  async function ensureLeafletReadyOr() {
    if (root.L && typeof root.L.map === 'function') return root.L;
    const doc = root.document;
    if (typeof root.ensureLeafletReady === 'function') {
      try {
        await Promise.race([
          root.ensureLeafletReady(),
          new Promise((r) => safeSetTimeout(r, 2500))
        ]);
        if (root.L && typeof root.L.map === 'function') return root.L;
      } catch (_e) {}
    }
    if (!doc || !doc.head) return null;
    const ok = await loadExternalScriptOnce(
      'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
      () => Boolean(root.L && typeof root.L.map === 'function'),
      2000
    );
    if (!ok) return null;
    if (!doc.querySelector('link[href*="leaflet"]')) {
      const lnk = doc.createElement('link');
      lnk.rel = 'stylesheet';
      lnk.crossOrigin = 'anonymous';
      lnk.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      lnk.onerror = () => {
        try { lnk.remove(); } catch (_e) {}
      };
      doc.head.appendChild(lnk);
    }
    return root.L;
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

      managerSig: '',
      footerMiniSig: '',
      managerSigSignedAtMs: 0,
      footerMiniSigSignedAtMs: 0,
      managerSigClearedAtMs: 0,
      footerMiniSigClearedAtMs: 0,
      signToken: '',
      signShortCode: '',

      includeDiagramPage2: false,
      diagramBgImage: '',
      diagramBgSource: 'auto',
      diagramBounds: null,
      diagramTopoSnap: null,
      _diagramFingerprint: '',
      diagramStyle: 'official_white',
      diagramFooterOverride: '',
      diagramAnnotations: [],

      sourcePmPlanId: ''
    };
  }

  function normalizeDiagramBoundsObj(rawBounds) {
    if (!rawBounds || typeof rawBounds !== 'object') return null;
    const south = Number(rawBounds.south);
    const north = Number(rawBounds.north);
    const west = Number(rawBounds.west);
    const east = Number(rawBounds.east);
    if (![south, north, west, east].every(Number.isFinite)) return null;
    if (north <= south || east <= west) return null;
    return {
      south: Number(south.toFixed(6)),
      north: Number(north.toFixed(6)),
      west: Number(west.toFixed(6)),
      east: Number(east.toFixed(6))
    };
  }

  function normalizeDiagramTopoSnapObj(rawSnap) {
    if (!rawSnap || typeof rawSnap !== 'object' || !Array.isArray(rawSnap.pins) || !rawSnap.pins.length) {
      return null;
    }
    const pins = [];
    for (let i = 0; i < rawSnap.pins.length && pins.length < 60; i++) {
      const p = rawSnap.pins[i];
      if (!p || typeof p !== 'object' || !p.id) continue;
      const lat = Number(p.lat);
      const lon = Number(p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const scadaLines = Array.isArray(p.scadaLines)
        ? p.scadaLines
            .filter((e) => e && e.to)
            .slice(0, 12)
            .map((e) => ({
              to: String(e.to),
              col: String(e.col || '').slice(0, 16),
              off: Boolean(e.off),
              fd: String(e.fd || '').slice(0, 24),
              w: Array.isArray(e.w)
                ? e.w
                    .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
                    .slice(0, 16)
                    .map((pt) => [Number(Number(pt[0]).toFixed(5)), Number(Number(pt[1]).toFixed(5))])
                : []
            }))
        : [];
      pins.push({
        id: String(p.id).slice(0, 64),
        code: String(p.code || p.name || p.id).slice(0, 48),
        name: String(p.name || p.code || '').slice(0, 64),
        circuit: String(p.circuit || '').slice(0, 32),
        eqType: String(p.eqType || '').slice(0, 16),
        isTTap: Boolean(p.isTTap),
        pinColorHex: String(p.pinColorHex || '').slice(0, 16),
        switchState: String(p.switchState || 'C').slice(0, 4),
        voltage: p.voltage === '115kV' ? '115kV' : '22kV',
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        scadaLines,
        rawPolylines: []
      });
    }
    return pins.length ? { pins } : null;
  }

  function normalizeDiagramAnnotationItem(rawItem, idx) {
    if (!rawItem || typeof rawItem !== 'object') return null;
    const allowedTypes = new Set(['line', 'dashed_line', 'freehand', 'arrow', 'box', 'dashed_box', 'callout']);
    const type = allowedTypes.has(String(rawItem.type || '').trim())
      ? String(rawItem.type).trim()
      : 'line';
    const rawPts = Array.isArray(rawItem.points) ? rawItem.points : [];
    const points = [];
    for (let i = 0; i < rawPts.length && points.length < 180; i++) {
      const pt = rawPts[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const nx = Number(pt[0]);
      const ny = Number(pt[1]);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
      points.push([
        Math.max(0, Math.min(1, Number(nx.toFixed(4)))),
        Math.max(0, Math.min(1, Number(ny.toFixed(4))))
      ]);
    }
    if (type === 'callout') {
      if (!points.length) points.push([0.55, 0.72]);
    } else if (points.length < 2) {
      return null;
    }
    const rawCol = String(rawItem.color || '#000000').trim();
    const color = /^#[0-9a-fA-F]{3,8}$/.test(rawCol) ? rawCol : '#000000';
    const width = Math.max(1.5, Math.min(18, Number(rawItem.width) || 6));
    const text = String(rawItem.text || '').trim().slice(0, 260);
    return {
      id: String(rawItem.id || `ann_${idx}_${Date.now().toString(36)}`).trim(),
      type,
      color,
      width,
      points,
      text
    };
  }

  function sanitizeSignatureDataUrl(rawSig) {
    const s = String(rawSig || '').trim();
    if (!s) return '';
    if (s.length > 95000) return '';
    if (/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,/i.test(s) || /^data:image\/svg\+xml;utf8,/i.test(s)) {
      return s;
    }
    return '';
  }

  function normalizeFormPayload(rawForm, fallbackBranch) {
    const base = createBlankFormForBranch(fallbackBranch);
    const src = rawForm && typeof rawForm === 'object' ? rawForm : {};
    const out = Object.assign({}, base);
    Object.keys(base).forEach((k) => {
      if (
        k === 'feeders' ||
        k === 'diagramAnnotations' ||
        k === 'diagramBounds' ||
        k === 'diagramTopoSnap' ||
        k === 'managerSigSignedAtMs' ||
        k === 'footerMiniSigSignedAtMs' ||
        k === 'managerSigClearedAtMs' ||
        k === 'footerMiniSigClearedAtMs'
      ) {
        return;
      }
      if (typeof base[k] === 'boolean') {
        out[k] = src[k] === undefined ? base[k] : Boolean(src[k]);
      } else if (src[k] !== undefined && src[k] !== null) {
        out[k] = String(src[k]);
      }
    });
    out.managerSig = sanitizeSignatureDataUrl(src.managerSig);
    out.footerMiniSig = sanitizeSignatureDataUrl(src.footerMiniSig);
    out.managerSigSignedAtMs = Math.max(0, Number(src.managerSigSignedAtMs) || 0);
    out.footerMiniSigSignedAtMs = Math.max(0, Number(src.footerMiniSigSignedAtMs) || 0);
    out.managerSigClearedAtMs = Math.max(0, Number(src.managerSigClearedAtMs) || 0);
    out.footerMiniSigClearedAtMs = Math.max(0, Number(src.footerMiniSigClearedAtMs) || 0);
    out.signToken = String(src.signToken || '').trim().slice(0, 96);
    out.signShortCode = String(src.signShortCode || '').trim().replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
    out.diagramStyle = src.diagramStyle === 'map_dark' ? 'map_dark' : 'official_white';
    out.diagramBgSource =
      src.diagramBgSource === 'upload' || src.diagramBgSource === 'live_capture'
        ? src.diagramBgSource
        : 'auto';
    out.diagramBounds = normalizeDiagramBoundsObj(src.diagramBounds);
    out.diagramTopoSnap = normalizeDiagramTopoSnapObj(src.diagramTopoSnap);
    out._diagramFingerprint = String(src._diagramFingerprint || '').trim();
    const rawBg = String(src.diagramBgImage || '').trim();
    out.diagramBgImage = /^data:image\//i.test(rawBg) ? rawBg : '';
    out.diagramAnnotations = (Array.isArray(src.diagramAnnotations) ? src.diagramAnnotations : [])
      .map((item, idx) => normalizeDiagramAnnotationItem(item, idx))
      .filter(Boolean)
      .slice(0, 80);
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

    const freshBlank = createBlankFormForBranch(ownerGroup);
    return normalizeFormPayload(
      Object.assign({}, freshBlank, {
        receiverName: baseForm.receiverName || defs.receiverName,
        receiverPos: baseForm.receiverPos || defs.receiverPos,
        senderName: baseForm.senderName || defs.senderName,
        senderPos: baseForm.senderPos || defs.senderPos || `ผจก.${ownerGroup}`,
        signerName: baseForm.signerManual
          ? baseForm.signerName
          : baseForm.senderName || defs.senderName,
        signerPos: baseForm.signerManual
          ? baseForm.signerPos
          : baseForm.senderPos || defs.senderPos || `ผจก.${ownerGroup}`,
        signerManual: Boolean(baseForm.signerManual),
        docDateText: formatThaiDateShortText(new Date()),
        peaBranch: shortBranch,
        substation: inferSubstationFromFeedersAndBranch(feeders, ownerGroup, defs),
        outageDateText: outageDateText || freshBlank.outageDateText,
        timeStart: parsedTimes.timeStart,
        timeEnd: parsedTimes.timeEnd,
        workDesc: workDesc || '',
        controller: ownerGroup,
        feeders,
        coordinatorName: parsedCoord || defs.coordinatorName,
        coordinatorPos: baseForm.coordinatorPos || defs.coordinatorPos,
        dispatchTo: baseForm.dispatchTo || defs.dispatchTo || 'อก.ปบ.(ก.2)',
        managerSig: '',
        footerMiniSig: '',
        signToken: '',
        signShortCode: '',
        docNumber: '',
        eRespondNo: '',
        includeDiagramPage2: false,
        diagramBgImage: '',
        diagramBgSource: 'auto',
        diagramBounds: null,
        diagramTopoSnap: null,
        _diagramFingerprint: '',
        diagramFooterOverride: '',
        diagramAnnotations: [],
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

    const ingestPmShardObj = (shard, fallbackGrp) => {
      if (!shard || typeof shard !== 'object') return;
      if (shard.pmPlansMap && typeof shard.pmPlansMap === 'object') {
        ingestArr(Object.values(shard.pmPlansMap), fallbackGrp);
      }
      if (Array.isArray(shard.plans)) {
        ingestArr(shard.plans, fallbackGrp);
      } else if (typeof shard.plansJson === 'string' && shard.plansJson.trim()) {
        try {
          ingestArr(JSON.parse(shard.plansJson), fallbackGrp);
        } catch (_e2) {}
      }
    };

    try {
      const rawPm = rawStorageGet(PM_STORAGE_KEY);
      if (rawPm) ingestArr(JSON.parse(rawPm), targetBranch);
    } catch (_e) {}

    try {
      const rawLegacyPm = rawStorageGet(LEGACY_PM_STORAGE_KEY);
      if (rawLegacyPm) ingestArr(JSON.parse(rawLegacyPm), targetBranch);
    } catch (_e) {}

    try {
      const locRaw = rawStorageGet(TECH_LOC_MAP_KEY);
      if (locRaw) {
        const locMap = JSON.parse(locRaw);
        if (locMap && typeof locMap === 'object') {
          ingestPmShardObj(locMap[PM_LOC_PREFIX + targetBranch], targetBranch);
          Object.keys(locMap).forEach((k) => {
            if (!String(k).startsWith(PM_LOC_PREFIX) || k === PM_LOC_PREFIX + targetBranch) return;
            const shardGrp = normalizeBranchName(String(k).slice(PM_LOC_PREFIX.length)) || targetBranch;
            ingestPmShardObj(locMap[k], shardGrp);
          });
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

  function classifyScadaPinVoltageOr(rawPin) {
    const vRaw = String(rawPin?.scadaNode?.v || rawPin?.voltage || '').toUpperCase();
    const fRaw = String(rawPin?.scadaNode?.f || rawPin?.scadaNode?.circuit || rawPin?.feeder || '').toUpperCase();
    const cRaw = String(rawPin?.scadaNode?.code || rawPin?.code || rawPin?.name || '').toUpperCase();
    const tRaw = String(rawPin?.scadaNode?.t || rawPin?.category || '').toUpperCase();
    if (/115/.test(vRaw) || /115/.test(fRaw) || /(?:YB|YS|115|ไลน์\s*\d)/i.test(cRaw) || /115/.test(tRaw)) {
      return '115kV';
    }
    return '22kV';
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
        const rawName = String(p.name || p.label || '').trim();
        const eqType = String(p.scadaNode?.t || p.category || '').trim().toUpperCase();
        const rawScadaId = String(p.scadaNode?.id || p.scadaNode?.code || '').trim();
        const isAutoTapId = /^(?:[A-Z0-9_-]+-)?TAP-[A-Z0-9]{3,12}$/i.test(rawScadaId);
        const isTTap = Boolean(
          p.isTTap === true ||
          eqType === 'TAP' ||
          isAutoTapId ||
          /^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(rawName)
        );
        const cleanScadaCode = !isAutoTapId ? rawScadaId : '';
        const code = String(cleanScadaCode || p.code || rawName || p.id).trim();
        const name = String(rawName || code).trim();
        const circuit = String(p.scadaNode?.f || p.scadaNode?.circuit || p.feeder || '').trim();
        const switchState = String(p.scadaNode?.st || 'C').trim().toUpperCase();
        const pinColorKey = String(p.pinColor || '').trim().toLowerCase();
        const pinColorHex = String(p.scadaNode?.col || PIN_KEY_TO_HEX_OR[pinColorKey] || '').trim();
        const lat = Number(p.lat);
        const lon = Number(p.lon ?? p.lng);
        const voltage = classifyScadaPinVoltageOr(p);
        const scadaLines = [];
        const rawPolylines = [];
        if (Array.isArray(p.scadaLines)) {
          p.scadaLines.forEach((e) => {
            if (Array.isArray(e)) {
              const poly = e
                .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
                .map((pt) => [Number(pt[0]), Number(pt[1])]);
              if (poly.length >= 2) rawPolylines.push(poly);
            } else if (e && e.to) {
              scadaLines.push({
                to: String(e.to),
                col: String(e.col || '').trim(),
                off: Boolean(e.off),
                st: String(e.st || '').trim(),
                fd: String(e.fd || '').trim(),
                w: Array.isArray(e.w)
                  ? e.w
                      .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
                      .map((pt) => [Number(pt[0]), Number(pt[1])])
                  : []
              });
            }
          });
        }
        return {
          id: String(p.id),
          code: code || name,
          name,
          circuit,
          eqType,
          isTTap,
          pinColorHex,
          switchState,
          voltage,
          lat: Number.isFinite(lat) ? lat : NaN,
          lon: Number.isFinite(lon) ? lon : NaN,
          scadaLines,
          rawPolylines
        };
      })
      .filter((p) => Boolean(p.code))
      .sort((a, b) => a.code.localeCompare(b.code, 'th'));
  }

  function matchScadaPinsForFeederOr(branchPins, feeder) {
    if (!feeder || !Array.isArray(branchPins) || !branchPins.length) return [];
    const byId = new Map(branchPins.map((p) => [p.id, p]));
    const matched = [];
    const seen = new Set();
    const pushPin = (p) => {
      if (p && !seen.has(p.id)) {
        seen.add(p.id);
        matched.push(p);
      }
    };

    const tokens = String(feeder.fromTo || '')
      .split(/\s*ถึง\s*|\s*->\s*|\s*→\s*/)
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && !/^(?:จุดปลด\s*pg|จุดปลดpg|ต้นสาย|ปลายสาย)$/i.test(s));

    const normTok = (s) => String(s || '').replace(/[\s\-_]+/g, '').toUpperCase();
    const pinIds = Array.isArray(feeder.pinIds) ? feeder.pinIds : [];

    if (tokens.length > 0) {
      tokens.forEach((tok, tIdx) => {
        const cleanT = normTok(tok);
        if (!cleanT) return;
        if (pinIds[tIdx] && byId.has(pinIds[tIdx])) {
          const cand = byId.get(pinIds[tIdx]);
          if (normTok(cand.code) === cleanT || normTok(cand.name) === cleanT) {
            pushPin(cand);
            return;
          }
        }
        const exact = branchPins.find((p) => normTok(p.code) === cleanT || normTok(p.name) === cleanT);
        if (exact) {
          pushPin(exact);
          return;
        }
        const partial = branchPins.find(
          (p) => cleanT.length >= 4 && (normTok(p.code).includes(cleanT) || cleanT.includes(normTok(p.code)))
        );
        if (partial) pushPin(partial);
      });
    }

    pinIds.forEach((pid) => {
      if (byId.has(pid)) pushPin(byId.get(pid));
    });

    if (!matched.length && feeder.feederName) {
      const fNorm = normTok(feeder.feederName);
      branchPins
        .filter((p) => normTok(p.circuit) === fNorm)
        .slice(0, 12)
        .forEach(pushPin);
    }
    return matched;
  }

  function reconcileFeederPinIdsWithFromTo(feeder, branchOpt) {
    if (!feeder || typeof feeder !== 'object') return [];
    const branchPins = readBranchScadaPinsList(branchOpt || getActiveBranch());
    const rawTokens = String(feeder.fromTo || '')
      .split(/\s*ถึง\s*|\s*->\s*|\s*→\s*/)
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && !/^(?:จุดปลด\s*pg|จุดปลดpg|ต้นสาย|ปลายสาย)$/i.test(s));

    if (!rawTokens.length) {
      feeder.pinIds = [];
      return feeder.pinIds;
    }

    if (!branchPins.length) {
      // No local SCADA pins hydrated yet: keep existing pinIds bounded to equipment token count
      const existing = Array.isArray(feeder.pinIds) ? feeder.pinIds.filter(Boolean) : [];
      if (existing.length > rawTokens.length) {
        feeder.pinIds = existing.slice(0, rawTokens.length);
      }
      return feeder.pinIds || [];
    }

    const normTok = (s) => String(s || '').replace(/[\s\-_]+/g, '').toUpperCase();
    const byId = new Map(branchPins.map((p) => [p.id, p]));
    const prevPinIds = Array.isArray(feeder.pinIds) ? feeder.pinIds.filter(Boolean) : [];
    const nextIds = [];
    const pushUnique = (id) => {
      if (id && !nextIds.includes(id)) nextIds.push(id);
    };

    rawTokens.forEach((tok) => {
      const cleanT = normTok(tok);
      if (!cleanT) return;
      // 1) Prefer an existing pinId whose code/name matches this token
      const existingHit = prevPinIds.find((pid) => {
        const cand = byId.get(pid);
        return cand && (normTok(cand.code) === cleanT || normTok(cand.name) === cleanT);
      });
      if (existingHit) {
        pushUnique(existingHit);
        return;
      }
      // 2) Exact code/name match in branch SCADA pins
      const exact = branchPins.find((p) => normTok(p.code) === cleanT || normTok(p.name) === cleanT);
      if (exact) {
        pushUnique(exact.id);
      }
    });

    feeder.pinIds = nextIds;
    return nextIds;
  }

  function traceScadaCorridorBetweenPinsOr(branchPins, orderedTargets, preferredCircuit) {
    const validTargets = (Array.isArray(orderedTargets) ? orderedTargets : []).filter(
      (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );
    if (!validTargets.length) return [];
    if (validTargets.length === 1) return [[validTargets[0].lat, validTargets[0].lon]];

    const byId = new Map((Array.isArray(branchPins) ? branchPins : []).map((p) => [p.id, p]));
    validTargets.forEach((t) => {
      if (!byId.has(t.id)) byId.set(t.id, t);
    });

    const adj = new Map();
    const addEdge = (u, item) => {
      if (!adj.has(u)) adj.set(u, []);
      adj.get(u).push(item);
    };
    const polyDist = (pts) => {
      let s = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      }
      return Math.max(1e-6, s);
    };
    const wantCir = String(preferredCircuit || '').trim().toUpperCase();

    for (const p of byId.values()) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || !Array.isArray(p.scadaLines)) continue;
      for (const e of p.scadaLines) {
        const dst = byId.get(e.to);
        if (!dst || !Number.isFinite(dst.lat) || !Number.isFinite(dst.lon)) continue;
        const coords = [[p.lat, p.lon], ...(Array.isArray(e.w) ? e.w : []), [dst.lat, dst.lon]];
        const edgeFd = String(e.fd || p.circuit || '').trim().toUpperCase();
        const penalty = wantCir && edgeFd && edgeFd !== wantCir ? 2.4 : 1.0;
        const cost = polyDist(coords) * penalty;
        addEdge(p.id, { toId: dst.id, coords, cost });
        addEdge(dst.id, { toId: p.id, coords: coords.slice().reverse(), cost });
      }
    }

    const shortestLeg = (a, b) => {
      if (a.id === b.id) return [[a.lat, a.lon]];
      const dist = new Map([[a.id, 0]]);
      const prev = new Map();
      const vis = new Set();
      const q = [{ id: a.id, d: 0 }];
      while (q.length > 0) {
        q.sort((x, y) => x.d - y.d);
        const cur = q.shift();
        if (vis.has(cur.id)) continue;
        vis.add(cur.id);
        if (cur.id === b.id) break;
        const nbs = adj.get(cur.id) || [];
        for (const nb of nbs) {
          if (vis.has(nb.toId)) continue;
          const nd = cur.d + nb.cost;
          if (nd < (dist.get(nb.toId) ?? Infinity)) {
            dist.set(nb.toId, nd);
            prev.set(nb.toId, { fromId: cur.id, coords: nb.coords });
            q.push({ id: nb.toId, d: nd });
          }
        }
      }
      if (!prev.has(b.id)) return [[a.lat, a.lon], [b.lat, b.lon]];
      const segs = [];
      let curId = b.id;
      let guard = 0;
      while (curId !== a.id && guard++ < 220) {
        const st = prev.get(curId);
        if (!st) break;
        segs.push(st.coords);
        curId = st.fromId;
      }
      segs.reverse();
      const out = [];
      segs.forEach((seg) => {
        seg.forEach((pt, idx) => {
          if (out.length > 0 && idx === 0) return;
          out.push(pt);
        });
      });
      return out;
    };

    const full = [];
    for (let i = 0; i < validTargets.length - 1; i++) {
      const leg = shortestLeg(validTargets[i], validTargets[i + 1]);
      leg.forEach((pt, j) => {
        if (full.length > 0 && j === 0) return;
        full.push(pt);
      });
    }
    return full;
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

  const VALID_GAS_DEPLOYMENT_ID_RE = /^AKfyc[A-Za-z0-9_-]{20,140}$/;

  function extractGasDeploymentIdFromUrl(apiUrl) {
    const raw = String(apiUrl || '').trim();
    if (!raw) return '';
    const m = raw.match(/^https:\/\/script\.google\.com\/macros\/s\/(AKfyc[A-Za-z0-9_-]{20,140})\/exec(?:[/?#]|$)/i);
    return m && VALID_GAS_DEPLOYMENT_ID_RE.test(m[1]) ? m[1] : '';
  }

  function buildValidatedGasUrlFromDeploymentId(gasId) {
    const clean = String(gasId || '').trim();
    if (!VALID_GAS_DEPLOYMENT_ID_RE.test(clean)) return '';
    return `https://script.google.com/macros/s/${clean}/exec`;
  }

  function isTrustedGasHopUrl(candidateUrl) {
    const raw = String(candidateUrl || '').trim();
    return Boolean(extractGasDeploymentIdFromUrl(raw));
  }

  function resolveBranchCloudApiUrl(branchOpt, gasIdHintOpt) {
    const hintedUrl = buildValidatedGasUrlFromDeploymentId(gasIdHintOpt);
    if (hintedUrl) return hintedUrl;

    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    try {
      if (root.PeaCore && typeof root.PeaCore.getApiUrlForGroup === 'function' && grp) {
        const grpUrl = String(root.PeaCore.getApiUrlForGroup(grp) || '').trim();
        if (/^https?:\/\//i.test(grpUrl)) return grpUrl.split('?')[0];
      }
      if (root.PeaCore && typeof root.PeaCore.getActiveCloudApiUrl === 'function') {
        const u = String(root.PeaCore.getActiveCloudApiUrl(false) || '').trim();
        if (/^https?:\/\//i.test(u)) return u.split('?')[0];
      }
      const userUrl = String(
        rawStorageGet('elec_cloud_user_api_url') ||
          rawStorageGet('elec_master_cloud_api_url') ||
          rawStorageGet('elec_cloud_api_url') ||
          ''
      ).trim();
      if (/^https?:\/\//i.test(userUrl)) return userUrl.split('?')[0];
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

  async function postGasActionForBranch(payloadObj, branchOpt, timeoutMs, gasIdHintOpt) {
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    let apiUrl = resolveBranchCloudApiUrl(safeGrp, gasIdHintOpt);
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
      if (json && json.wrongNode === true && json.targetApiUrl && hop === 0 && isTrustedGasHopUrl(json.targetApiUrl)) {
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

  function readLocalDiagramCacheMap() {
    try {
      const raw = rawStorageGet(DIAGRAM_CACHE_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function saveDiagramBgImageToLocalCache(recordId, dataUrl) {
    const id = String(recordId || '').trim();
    if (!id) return;
    try {
      const map = readLocalDiagramCacheMap();
      if (!dataUrl) {
        delete map[id];
      } else {
        map[id] = { img: String(dataUrl), ts: Date.now() };
      }
      const keys = Object.keys(map).sort((a, b) => (Number(map[b]?.ts) || 0) - (Number(map[a]?.ts) || 0));
      const trimmed = {};
      keys.slice(0, 12).forEach((k) => {
        trimmed[k] = map[k];
      });
      rawStorageSet(DIAGRAM_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (_e) {}
  }

  function readDiagramBgImageFromLocalCache(recordId) {
    const id = String(recordId || '').trim();
    if (!id) return '';
    const map = readLocalDiagramCacheMap();
    const hit = map[id];
    if (hit && typeof hit === 'object' && typeof hit.img === 'string') return hit.img;
    if (typeof hit === 'string') return hit;
    return '';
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

    // Keep vector diagramAnnotations + signatures on cloud shard while omitting bulky raster diagramBgImage
    // so recordsJson stays safely within Google Sheets 50,000-character cell limits.
    const sanitizeForShard = (rec, idx) => {
      if (!rec || rec._deleted) return rec;
      const clone = JSON.parse(JSON.stringify(rec));
      if (clone.data && typeof clone.data === 'object') {
        delete clone.data._diagramFingerprint;
        if (clone.data.includeDiagramPage2 && clone.data.diagramBgSource !== 'upload' && idx < 10) {
          clone.data.diagramTopoSnap = buildCompactDiagramTopoSnapForForm(clone.data, safeGrp);
        } else {
          clone.data.diagramTopoSnap = null;
        }
        if (clone.data.diagramBgImage) {
          saveDiagramBgImageToLocalCache(clone.id, clone.data.diagramBgImage);
          clone.data.diagramBgImage = '';
        }
        if (idx >= 25) {
          clone.data.managerSig = '';
          clone.data.footerMiniSig = '';
        }
      }
      return clone;
    };

    let activeList = allForBranch.filter((r) => !r._deleted).slice(0, 80).map(sanitizeForShard);
    let tombstones = allForBranch.filter((r) => r._deleted).slice(0, 35);
    let compactRecords = [...activeList, ...tombstones].sort(
      (a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0)
    );
    let recordsJson = JSON.stringify(compactRecords);

    while (recordsJson.length > 43000 && activeList.length > 5) {
      if (tombstones.length > 5) {
        tombstones = tombstones.slice(0, Math.max(5, tombstones.length - 10));
      } else {
        activeList = activeList.slice(0, activeList.length - 5);
      }
      compactRecords = [...activeList, ...tombstones].sort(
        (a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0)
      );
      recordsJson = JSON.stringify(compactRecords);
    }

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
      recordsJson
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

  function readNotifiedSignaturesMap() {
    try {
      const raw = rawStorageGet(NOTIFIED_SIGS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeNotifiedSignaturesMap(mapObj) {
    if (!mapObj || typeof mapObj !== 'object') return;
    const entries = Object.entries(mapObj);
    if (entries.length > 140) {
      const trimmed = {};
      entries.slice(entries.length - 120).forEach(([k, v]) => {
        trimmed[k] = v;
      });
      rawStorageSet(NOTIFIED_SIGS_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    rawStorageSet(NOTIFIED_SIGS_STORAGE_KEY, JSON.stringify(mapObj));
  }

  function computeRecordSigMask(formOrData) {
    const d = formOrData && typeof formOrData === 'object' ? formOrData : {};
    return (d.managerSig ? 1 : 0) | (d.footerMiniSig ? 2 : 0);
  }

  function computeRecordSigNotifFingerprint(recObj) {
    if (!recObj || !recObj.id) return '';
    const d = recObj.data && typeof recObj.data === 'object' ? recObj.data : {};
    const mask = computeRecordSigMask(d);
    if (!mask) return '';
    const mgrLen = d.managerSig ? String(d.managerSig).length : 0;
    const footLen = d.footerMiniSig ? String(d.footerMiniSig).length : 0;
    return `${mask}:${mgrLen}:${footLen}`;
  }

  function markRecordSignatureNotifiedLocally(recId, formOrData) {
    const cleanId = String(recId || '').trim();
    if (!cleanId) return;
    const fp = computeRecordSigNotifFingerprint({ id: cleanId, data: formOrData });
    if (!fp) return;
    const map = readNotifiedSignaturesMap();
    if (map[cleanId] === fp) return;
    map[cleanId] = fp;
    writeNotifiedSignaturesMap(map);
  }

  function formatSignedTimestampShortTh(msVal) {
    const ms = Number(msVal) || 0;
    if (!(ms > 0)) return '';
    try {
      const d = new Date(ms);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }) + ' น.';
    } catch (_e) {
      return '';
    }
  }

  function describeRecordSignatureStatus(recObj) {
    const rd = recObj?.data && typeof recObj.data === 'object' ? recObj.data : {};
    const hasMgr = Boolean(rd.managerSig);
    const hasFoot = Boolean(rd.footerMiniSig);
    const hasAny = hasMgr || hasFoot;
    const mgrMs = hasMgr ? (Number(rd.managerSigSignedAtMs) || 0) : 0;
    const footMs = hasFoot ? (Number(rd.footerMiniSigSignedAtMs) || 0) : 0;
    const fallbackMs = hasAny ? (Number(recObj?.updatedAtMs) || Date.parse(recObj?.updatedAt || '') || 0) : 0;
    const signedAtMs = Math.max(mgrMs, footMs) || fallbackMs;
    let statusLabel = 'รอเซ็นอนุมัติ';
    if (hasMgr && hasFoot) statusLabel = 'ลงนามครบ 2 จุด (ผจก. + ท้าย ร.29)';
    else if (hasMgr) statusLabel = 'ลงนามแล้ว (ช่อง ผจก.)';
    else if (hasFoot) statusLabel = 'ลงนามแล้ว (ท้าย ร.29)';
    return {
      isSigned: hasAny,
      hasManagerSig: hasMgr,
      hasFooterSig: hasFoot,
      isFullySigned: hasMgr && hasFoot,
      signedAtMs,
      signedTimeText: hasAny ? formatSignedTimestampShortTh(signedAtMs) : '',
      statusLabel
    };
  }

  function dispatchLocalReturnSignatureAlert(recObj, newlySignedMask) {
    if (!recObj || !recObj.id) return;
    const rd = recObj.data && typeof recObj.data === 'object' ? recObj.data : {};
    const grp = normalizeBranchName(recObj.ownerGroup) || 'กฟส.บึง';
    const subTxt = String(rd.substation || grp || '-').trim();
    const dateTxt = String(rd.outageDateText || rd.docDateText || '').trim();
    const bothNow = Boolean(rd.managerSig && rd.footerMiniSig);
    const slotMsg = bothNow
      ? 'ลงนามครบ 2 จุดแล้ว'
      : ((newlySignedMask & 2) ? 'ลงนามท้าย ร.29 แล้ว' : 'ลงนามช่อง ผจก. แล้ว');
    const toastMsg = `✍️ ผู้บริหาร${slotMsg}: สฟฟ.${subTxt}${dateTxt ? ' (' + dateTxt + ')' : ''} — พร้อมพิมพ์/ส่งต่อ`;
    showToast(toastMsg);

    try {
      const NotifCtor = root.Notification;
      if (!NotifCtor || NotifCtor.permission !== 'granted') return;
      const title = `✍️ ลงนามใบ ร.29 แล้ว (${grp})`;
      const body = `สฟฟ.${subTxt}${dateTxt ? ' • ' + dateTxt : ''} — ${slotMsg} พร้อมพิมพ์/ส่งต่อ`;
      const dedupTag = `pea-r29-signed-${recObj.id}`;
      const targetRelUrl = `./index.html?openOrHist=${encodeURIComponent(recObj.id)}`;

      if (root.navigator?.serviceWorker && typeof root.navigator.serviceWorker.getRegistration === 'function') {
        const scopeHref = root.location?.href ? new URL('./', root.location.href).href : undefined;
        root.navigator.serviceWorker
          .getRegistration(scopeHref)
          .then(async (reg) => {
            if (!reg || typeof reg.showNotification !== 'function') return false;
            if (typeof reg.getNotifications === 'function') {
              const existing = await reg.getNotifications({ tag: dedupTag }).catch(() => []);
              if (
                Array.isArray(existing) &&
                existing.some((n) => Math.abs(Date.now() - (Number(n?.timestamp) || 0)) < 8000)
              ) {
                return true;
              }
            }
            await reg.showNotification(title, {
              body,
              icon: './icon-main-192.png',
              badge: './icon-main-192.png',
              tag: dedupTag,
              renotify: true,
              data: { url: targetRelUrl, id: recObj.id, group: grp }
            });
            return true;
          })
          .catch(() => {});
        return;
      }
      const n = new NotifCtor(title, { body, icon: './icon-main-192.png', tag: dedupTag });
      n.onclick = () => {
        try { root.focus?.(); } catch (_e) {}
        openWorkspace({ tab: 'history' });
        loadRecordIntoEditor(recObj.id, false);
      };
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
    const preSigMaskById = new Map();
    curRecords.forEach((r) => {
      if (r && r.id) {
        const sid = String(r.id);
        byId.set(sid, r);
        preSigMaskById.set(sid, computeRecordSigMask(r.data));
      }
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
          const incWins = !ex || inc.updatedAtMs > exMs || (inc._deleted && !ex._deleted && inc.updatedAtMs >= exMs);
          if (incWins) {
            if (ex && !ex._deleted && !inc._deleted && ex.data && inc.data) {
              const sameToken =
                !inc.data.signToken || !ex.data.signToken || inc.data.signToken === ex.data.signToken;
              if (sameToken) {
                const incMgrClearedMs = Number(inc.data.managerSigClearedAtMs) || 0;
                const exMgrSignedMs = Number(ex.data.managerSigSignedAtMs) || exMs || 0;
                if (
                  ex.data.managerSig &&
                  !inc.data.managerSig &&
                  !(incMgrClearedMs > 0 && incMgrClearedMs >= exMgrSignedMs) &&
                  state._explicitClearedMgrSigForId !== inc.id
                ) {
                  inc.data.managerSig = ex.data.managerSig;
                  inc.data.managerSigSignedAtMs = Number(ex.data.managerSigSignedAtMs) || exMgrSignedMs;
                }
                const incFootClearedMs = Number(inc.data.footerMiniSigClearedAtMs) || 0;
                const exFootSignedMs = Number(ex.data.footerMiniSigSignedAtMs) || exMs || 0;
                if (
                  ex.data.footerMiniSig &&
                  !inc.data.footerMiniSig &&
                  !(incFootClearedMs > 0 && incFootClearedMs >= exFootSignedMs) &&
                  state._explicitClearedFootSigForId !== inc.id
                ) {
                  inc.data.footerMiniSig = ex.data.footerMiniSig;
                  inc.data.footerMiniSigSignedAtMs = Number(ex.data.footerMiniSigSignedAtMs) || exFootSignedMs;
                }
                if (ex.data.diagramTopoSnap && !inc.data.diagramTopoSnap && inc.data.includeDiagramPage2 !== false) {
                  inc.data.diagramTopoSnap = ex.data.diagramTopoSnap;
                }
                if (ex.data.signShortCode && !inc.data.signShortCode) {
                  inc.data.signShortCode = ex.data.signShortCode;
                }
              }
            }
            byId.set(inc.id, inc);
            touched = true;
          } else if (ex && !ex._deleted && !inc._deleted && ex.data && inc.data) {
            // Preserve newly submitted remote LINE signatures even if local creator saved an edit before the 15s poll ran (T3 > T2)
            const sameToken =
              !inc.data.signToken || !ex.data.signToken || inc.data.signToken === ex.data.signToken;
            if (sameToken) {
              const exMgrClearedMs = Number(ex.data.managerSigClearedAtMs) || 0;
              const incMgrSignedMs = Number(inc.data.managerSigSignedAtMs) || inc.updatedAtMs || 0;
              if (
                inc.data.managerSig &&
                !ex.data.managerSig &&
                !(exMgrClearedMs > 0 && exMgrClearedMs >= incMgrSignedMs) &&
                state._explicitClearedMgrSigForId !== ex.id
              ) {
                ex.data.managerSig = inc.data.managerSig;
                ex.data.managerSigSignedAtMs = Number(inc.data.managerSigSignedAtMs) || incMgrSignedMs;
                touched = true;
              }
              const exFootClearedMs = Number(ex.data.footerMiniSigClearedAtMs) || 0;
              const incFootSignedMs = Number(inc.data.footerMiniSigSignedAtMs) || inc.updatedAtMs || 0;
              if (
                inc.data.footerMiniSig &&
                !ex.data.footerMiniSig &&
                !(exFootClearedMs > 0 && exFootClearedMs >= incFootSignedMs) &&
                state._explicitClearedFootSigForId !== ex.id
              ) {
                ex.data.footerMiniSig = inc.data.footerMiniSig;
                ex.data.footerMiniSigSignedAtMs = Number(inc.data.footerMiniSigSignedAtMs) || incFootSignedMs;
                touched = true;
              }
              if (inc.data.diagramTopoSnap && !ex.data.diagramTopoSnap) {
                ex.data.diagramTopoSnap = inc.data.diagramTopoSnap;
                touched = true;
              }
            }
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

    // Detect newly arrived remote signatures on records that previously existed locally on this device
    const notifiedMap = readNotifiedSignaturesMap();
    let notifiedMapChanged = false;
    const newlyNotifiedIds = new Set();
    const canShowSessionAlerts = !isTechHostPage() && !isHostLoginBlocking();
    const activeViewerBranch = getActiveBranch();
    const adminAllView = isAdminRole();

    byId.forEach((rec, sid) => {
      if (!rec || rec._deleted) return;
      const postMask = computeRecordSigMask(rec.data);
      if (!postMask) return;
      const sigFp = computeRecordSigNotifFingerprint(rec);
      if (!sigFp) return;

      if (preSigMaskById.has(sid)) {
        const preMask = preSigMaskById.get(sid) || 0;
        const addedMask = postMask & ~preMask;
        if (addedMask !== 0 && notifiedMap[sid] !== sigFp) {
          notifiedMap[sid] = sigFp;
          notifiedMapChanged = true;
          const recGrp = normalizeBranchName(rec.ownerGroup) || 'กฟส.บึง';
          if (canShowSessionAlerts && (adminAllView || recGrp === activeViewerBranch)) {
            newlyNotifiedIds.add(sid);
            dispatchLocalReturnSignatureAlert(rec, addedMask);
          }
          return;
        }
      }
      if (!notifiedMap[sid]) {
        notifiedMap[sid] = sigFp;
        notifiedMapChanged = true;
      }
    });
    if (notifiedMapChanged) {
      writeNotifiedSignaturesMap(notifiedMap);
    }

    // Auto-merge newly arrived electronic signatures from cloud into the currently open document!
    if (state.currentRecordId && state.form) {
      const activeIdStr = String(state.currentRecordId);
      const activeRec = byId.get(activeIdStr);
      if (activeRec && !activeRec._deleted && activeRec.data) {
        let sigSyncedLive = false;
        const incMgr = String(activeRec.data.managerSig || '');
        const incFoot = String(activeRec.data.footerMiniSig || '');
        if (
          incMgr &&
          incMgr !== String(state.form.managerSig || '') &&
          state._explicitClearedMgrSigForId !== activeIdStr
        ) {
          state.form.managerSig = incMgr;
          state.form.managerSigSignedAtMs = Number(activeRec.data.managerSigSignedAtMs) || state.form.managerSigSignedAtMs || 0;
          sigSyncedLive = true;
        }
        if (
          incFoot &&
          incFoot !== String(state.form.footerMiniSig || '') &&
          state._explicitClearedFootSigForId !== activeIdStr
        ) {
          state.form.footerMiniSig = incFoot;
          state.form.footerMiniSigSignedAtMs = Number(activeRec.data.footerMiniSigSignedAtMs) || state.form.footerMiniSigSignedAtMs || 0;
          sigSyncedLive = true;
        }
        if (sigSyncedLive && state.isOpen) {
          renderA4LivePreview();
          renderSavedCountBadgesInWorkspace();
          if (state.activeTab === 'history') renderHistoryList();
          if (!newlyNotifiedIds.has(activeIdStr)) {
            showToast('✍️ ได้รับลายเซ็นอิเล็กทรอนิกส์ใหม่ซิงค์เข้าระบบแล้ว!');
          }
        }
      }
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

  // ================= Passcode Validation & Excel / PDF Encoders =================
  function verifyProtectedPasscode(inputStr) {
    return String(inputStr ?? '').trim() === PROTECTED_ACTION_PASSCODE;
  }

  function sanitizeSpreadsheetCell(val) {
    const str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) return "'" + str;
    return str;
  }

  function loadExternalScriptOnce(url, globalCheckFn, timeoutMs) {
    if (globalCheckFn()) return Promise.resolve(true);
    const doc = root.document;
    if (!doc || typeof doc.createElement !== 'function') return Promise.resolve(false);
    const waitMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 2800;
    return new Promise((resolve) => {
      let done = false;
      const s = doc.createElement('script');
      const finish = (ok, removeNode) => {
        if (done) return;
        done = true;
        safeClearTimeout(tid);
        if (removeNode) {
          try { s.remove(); } catch (_e) {}
        }
        resolve(Boolean(ok));
      };
      const tid = safeSetTimeout(() => finish(globalCheckFn(), !globalCheckFn()), waitMs);
      s.src = url;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => finish(globalCheckFn(), false);
      s.onerror = () => finish(false, true);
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

  function encodeMixedOrientationA4Pdf14Bytes(pageItems) {
    const pages = (Array.isArray(pageItems) ? pageItems : []).filter(Boolean);
    if (!pages.length) return new Uint8Array(0);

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

    // Object 1: Catalog, Object 2: Pages
    // Each page i (0..N-1) gets 3 objects: pageObj (3 + i*3), contentObj (4 + i*3), imageObj (5 + i*3)
    const totalObjs = 2 + pages.length * 3;
    const offsets = new Array(totalObjs + 1).fill(0);

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    offsets[1] = byteOffset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    const kidsRefs = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');
    offsets[2] = byteOffset;
    pushStr(`2 0 obj\n<< /Type /Pages /Count ${pages.length} /Kids [ ${kidsRefs} ] >>\nendobj\n`);

    pages.forEach((pg, idx) => {
      const pageObjId = 3 + idx * 3;
      const contentObjId = 4 + idx * 3;
      const imgObjId = 5 + idx * 3;
      const pxW = Math.max(1, Math.round(Number(pg.width) || 1588));
      const pxH = Math.max(1, Math.round(Number(pg.height) || 2246));
      const isLandscape = pg.landscape === true || pxW > pxH;
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const jpgBytes = pg.jpegBytes instanceof Uint8Array
        ? pg.jpegBytes
        : base64ToUint8Local(pg.jpegDataUrl || '');

      offsets[pageObjId] = byteOffset;
      pushStr(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /ProcSet [/PDF /ImageC] /XObject << /Im${idx + 1} ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );

      const streamCmd = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im${idx + 1} Do\nQ\n`;
      const streamBytes = utf8ToBytesLocal(streamCmd);
      offsets[contentObjId] = byteOffset;
      pushStr(`${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
      pushBytes(streamBytes);
      pushStr('endstream\nendobj\n');

      offsets[imgObjId] = byteOffset;
      pushStr(
        `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`
      );
      pushBytes(jpgBytes);
      pushStr('\nendstream\nendobj\n');
    });

    const xrefStart = byteOffset;
    pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const out = new Uint8Array(byteOffset);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  function encodeSingleJpegA4Pdf14Bytes(jpegDataUrl, pxWidth, pxHeight) {
    return encodeMixedOrientationA4Pdf14Bytes([
      {
        jpegDataUrl,
        width: pxWidth || 1588,
        height: pxHeight || 2246
      }
    ]);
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
    historySignFilter: 'ALL', // 'ALL' | 'PENDING' | 'SIGNED'
    pmPickerQuery: '',
    scadaPinPickerFeederId: '',
    scadaPinPickerQuery: '',
    scadaPinPickerTab: 'map', // 'map' | 'list'
    activeSignatureSlot: 'manager', // 'manager' | 'footer'
    sigPenColor: '#1e3a8a',
    shareSignTargetSlot: 'both', // 'manager' | 'footer' | 'both'
    annTool: 'line', // 'line' | 'dashed_line' | 'freehand' | 'arrow' | 'dashed_box' | 'callout'
    annColor: '#000000',
    annWidth: 7,
    annCalloutDraftText: '',
    remoteSignCtx: null,
    pendingProtectedAction: '', // 'excel' | 'annual_reset'
    deleteTargetRecordId: '',
    isSaving: false,
    isSyncingCloud: false,
    isExportingPdf: false,
    __verifiedShortCodeByRecId: {}
  };

  let scadaPickerMapInstance = null;
  let scadaPickerBaseLayerGroup = null;
  let scadaPickerChainLayerGroup = null;

  function showToast(msg) {
    const text = String(msg || '').trim();
    if (!text) return;
    const toastEl = root.document?.getElementById?.('orWorkspaceToast');
    if (toastEl && (state.isOpen || state.remoteSignCtx)) {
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
      body[data-outage-radio-open="true"] #peaStudioFloatingZipFab,
      body[data-outage-radio-open="true"] #peaLiveVoiceDock:not([data-pea-voice-session-active="1"]),
      body:has(#peaOutageRadioOverlay:not(.hidden), #orRemoteLineSignOverlay:not(.hidden)) #peaStudioFloatingZipFab,
      body:has(#peaOutageRadioOverlay:not(.hidden), #orRemoteLineSignOverlay:not(.hidden)) #peaLiveVoiceDock:not([data-pea-voice-session-active="1"]) {
        display: none !important;
      }
      #peaOutageRadioOverlay.hidden,
      #peaOutageRadioOverlay .hidden,
      #orRemoteLineSignOverlay.hidden,
      #orRemoteLineSignOverlay .hidden {
        display: none !important;
      }
      #orExportPdfModal,
      #orPmPlanPickerModal,
      #orScadaPinPickerModal,
      #orBranchDefaultsModal,
      #orDeleteConfirmModal,
      #orLineShareSignModal,
      #orDiagramAnnotateModal {
        z-index: 1480 !important;
      }
      #orProtectedActionModal,
      #orSignaturePadModal {
        z-index: 1488 !important;
      }
      .or-masked-passcode {
        -webkit-text-security: disc;
        text-security: disc;
      }
      #orRemoteLineSignOverlay {
        font-family: 'Prompt', 'Sarabun', sans-serif;
        z-index: 9998 !important;
      }
      #orWorkspaceToast {
        z-index: 10005 !important;
        right: 1.25rem;
      }
      /* Scoped utilities not present in precompiled pea-tailwind.css */
      #peaOutageRadioOverlay .bg-\\[\\#742882\\], #orRemoteLineSignOverlay .bg-\\[\\#742882\\] { background-color: #742882; }
      #peaOutageRadioOverlay .hover\\:bg-\\[\\#5e1f6a\\]:hover, #orRemoteLineSignOverlay .hover\\:bg-\\[\\#5e1f6a\\]:hover { background-color: #5e1f6a; }
      #peaOutageRadioOverlay .text-\\[\\#742882\\], #orRemoteLineSignOverlay .text-\\[\\#742882\\] { color: #742882; }
      #peaOutageRadioOverlay .bg-\\[\\#06C755\\], #orRemoteLineSignOverlay .bg-\\[\\#06C755\\] { background-color: #06C755; }
      #peaOutageRadioOverlay .hover\\:bg-\\[\\#05b04b\\]:hover, #orRemoteLineSignOverlay .hover\\:bg-\\[\\#05b04b\\]:hover { background-color: #05b04b; }
      #peaOutageRadioOverlay .bg-\\[\\#06C755\\]\\/10 { background-color: rgba(6, 199, 85, 0.1); }
      #peaOutageRadioOverlay .hover\\:bg-\\[\\#06C755\\]\\/20:hover { background-color: rgba(6, 199, 85, 0.2); }
      #orRemoteDocPreviewViewport { max-height: 54vh; }
      #orRemoteDocScaleBox { flex-shrink: 0; }
      #orRemoteDocPreviewMount { display: flex; flex-direction: column; align-items: center; transform-origin: top left; }
      #peaOutageRadioOverlay .bg-\\[\\#323639\\] { background-color: #323639; }
      #peaOutageRadioOverlay .border-\\[\\#323639\\] { border-color: #323639; }
      #peaOutageRadioOverlay .border-t-4 { border-top-width: 4px; border-top-style: solid; }
      #peaOutageRadioOverlay .bg-indigo-800 { background-color: #3730a3; }
      #peaOutageRadioOverlay .bg-sky-700 { background-color: #0369a1; }
      #peaOutageRadioOverlay .bg-sky-800 { background-color: #075985; }
      #peaOutageRadioOverlay .hover\\:bg-sky-800:hover { background-color: #075985; }
      #peaOutageRadioOverlay .hover\\:bg-sky-50:hover { background-color: #f0f9ff; }
      #peaOutageRadioOverlay .bg-emerald-800 { background-color: #065f46; }
      #peaOutageRadioOverlay .border-black, .pea-or-a4-sheet .border-black, .pea-or-a4-landscape-sheet .border-black { border-color: #000000; }
      #peaOutageRadioOverlay .my-auto, #orRemoteLineSignOverlay .my-auto { margin-top: auto; margin-bottom: auto; }
      #peaOutageRadioOverlay .text-white\\/90, #orRemoteLineSignOverlay .text-white\\/90 { color: rgba(255, 255, 255, 0.9); }
      #peaOutageRadioOverlay .z-\\[1440\\], #orRemoteLineSignOverlay .z-\\[1440\\] { z-index: 1440; }
      #peaOutageRadioOverlay .z-\\[1445\\], #orRemoteLineSignOverlay .z-\\[1445\\] { z-index: 1445; }
      #peaOutageRadioOverlay .z-\\[1488\\], #orRemoteLineSignOverlay .z-\\[1488\\] { z-index: 1488; }
      #peaOutageRadioOverlay .bg-purple-950\\/80 { background-color: rgba(59, 7, 100, 0.8); }
      #peaOutageRadioOverlay .bg-sky-50\\/80 { background-color: rgba(240, 249, 255, 0.8); }
      #peaOutageRadioOverlay .bg-emerald-50\\/80 { background-color: rgba(236, 253, 245, 0.8); }
      #peaOutageRadioOverlay .bg-slate-50\\/40 { background-color: rgba(248, 250, 252, 0.4); }
      #peaOutageRadioOverlay .hover\\:border-purple-300:hover { border-color: #d8b4fe; }
      #peaOutageRadioOverlay .hover\\:border-sky-400:hover { border-color: #38bdf8; }
      #peaOutageRadioOverlay .accent-purple-700 { accent-color: #7e22ce; }
      #peaOutageRadioOverlay .outline-none { outline: 2px solid transparent; outline-offset: 2px; }
      #peaOutageRadioOverlay .focus\\:ring-purple-500:focus { box-shadow: 0 0 0 2px rgba(168, 85, 247, 0.45); border-color: #a855f7; }
      #peaOutageRadioOverlay .max-h-\\[86vh\\] { max-height: 86vh; }
      #peaOutageRadioOverlay .max-h-\\[84vh\\] { max-height: 84vh; }
      #peaOutageRadioOverlay .max-h-\\[92vh\\] { max-height: 92vh; }
      #peaOutageRadioOverlay .max-h-\\[54vh\\], #orRemoteLineSignOverlay .max-h-\\[54vh\\] { max-height: 54vh; }
      #peaOutageRadioOverlay .w-fit, #orRemoteLineSignOverlay .w-fit { width: fit-content; }
      #peaOutageRadioOverlay .min-w-\\[48px\\] { min-width: 48px; }
      #peaOutageRadioOverlay .mx-1\\.5 { margin-left: 0.375rem; margin-right: 0.375rem; }
      #peaOutageRadioOverlay .p-10 { padding: 2.5rem; }
      #peaOutageRadioOverlay .translate-y-2 { transform: translateY(0.5rem); }
      #peaOutageRadioOverlay .translate-y-0 { transform: translateY(0); }
      #peaOutageRadioOverlay .max-w-4xl { max-width: 56rem; }
      #peaOutageRadioOverlay .max-w-5xl { max-width: 64rem; }
      #peaOutageRadioOverlay [role="dialog"] {
        box-sizing: border-box;
        min-width: 0;
        max-width: calc(100vw - 1.5rem);
      }
      #orScadaPickerLeafletMap {
        position: relative;
        overflow: hidden;
        width: 100%;
        max-width: 100%;
        height: 340px;
        background: #0f172a;
        border-radius: 0.75rem;
      }
      @media (min-width: 640px) {
        #orScadaPickerLeafletMap { height: 420px; }
        #orScadaPinPickerModal > [role="dialog"] { max-width: min(56rem, calc(100vw - 2rem)); }
        #orDiagramAnnotateModal > [role="dialog"] { max-width: min(64rem, calc(100vw - 2rem)); }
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
      .or-scada-pin-tip {
        background: rgba(15, 23, 42, 0.92) !important;
        color: #f8fafc !important;
        border: 1px solid #38bdf8 !important;
        border-radius: 6px !important;
        padding: 1px 5px !important;
        font-size: 10.5px !important;
        font-weight: 700 !important;
        box-shadow: 0 2px 6px rgba(0,0,0,0.35) !important;
      }
      .or-scada-pin-tip-115 {
        border-color: #f59e0b !important;
        color: #fef08a !important;
      }
      /* Official A4 Sheet Scoped Layout & Arbitrary Utilities */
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
        padding: 18px 10px 28px 10px;
        -webkit-overflow-scrolling: touch;
      }
      #or-a4-scale-box {
        position: relative;
        margin: 0 auto;
        transform-origin: top left;
      }
      #orA4LiveMount {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 22px;
        transform-origin: top left;
      }
      .pea-or-a4-sheet {
        font-family: 'Sarabun', sans-serif !important;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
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
      .pea-or-a4-landscape-sheet {
        font-family: 'Sarabun', sans-serif !important;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
        width: 1123px !important;
        min-width: 1123px !important;
        max-width: 1123px !important;
        height: 794px !important;
        min-height: 794px !important;
        background: #ffffff;
        color: #000000;
        padding: 22px 28px 20px 28px;
        box-shadow: 0 10px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.28);
        position: relative;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .pea-or-mgr-sig-wrap {
        position: relative;
        min-height: 44px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      .pea-or-mgr-sig-img {
        max-height: 52px;
        max-width: 190px;
        width: auto;
        height: auto;
        object-fit: contain;
        display: block;
        margin: 0 auto -8px auto;
        pointer-events: none;
      }
      .pea-or-footer-mini-sig-img {
        max-height: 32px;
        max-width: 108px;
        width: auto;
        height: auto;
        object-fit: contain;
        display: inline-block;
        vertical-align: middle;
      }
      .pea-or-sig-spot-btn {
        font-family: 'Prompt', 'Sarabun', sans-serif;
        font-size: 10.5px;
        font-weight: 700;
        color: #6b21a8;
        background: rgba(243, 232, 255, 0.88);
        border: 1px dashed #a855f7;
        border-radius: 6px;
        padding: 2px 8px;
        cursor: pointer;
        transition: background 0.15s;
      }
      .pea-or-sig-spot-btn:hover {
        background: #e9d5ff;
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
      .pea-or-a4-sheet.official-black-mode *:not(.pea-or-sig-spot-btn) {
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
        margin: 0;
      }
      @page orPortraitPage {
        size: A4 portrait;
        margin: 0;
      }
      @page orLandscapePage {
        size: A4 landscape;
        margin: 0;
      }
      @media print {
        .pea-or-sig-spot-btn {
          display: none !important;
        }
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
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        body.pea-or-printing #peaOutageRadioPrintStage .pea-or-a4-sheet {
          page: orPortraitPage;
          width: 210mm !important;
          min-width: 210mm !important;
          max-width: 210mm !important;
          min-height: 296mm !important;
          box-shadow: none !important;
          margin: 0 !important;
          page-break-inside: avoid !important;
        }
        body.pea-or-printing #peaOutageRadioPrintStage .pea-or-a4-landscape-sheet {
          page: orLandscapePage;
          page-break-before: always !important;
          width: 297mm !important;
          min-width: 297mm !important;
          max-width: 297mm !important;
          height: 209mm !important;
          min-height: 209mm !important;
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
    const opts = options && typeof options === 'object' ? options : {};
    const effBranch = normalizeBranchName(opts.branch) || getActiveBranch();
    const d = normalizeFormPayload(formObj || state.form, effBranch);
    const highlightMode = opts.highlight !== undefined ? Boolean(opts.highlight) : Boolean(state.highlightPreview);
    const interactiveSigs = opts.interactiveSigs !== undefined ? Boolean(opts.interactiveSigs) : true;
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

    const managerSigBlockHtml = d.managerSig
      ? `<div class="pea-or-mgr-sig-wrap">${
          interactiveSigs
            ? `<button type="button" data-or-open-sig="manager" aria-label="แก้ไขลายเซ็น ${escapeHtml(signerPosDisp || 'ผจก.กฟส.')}" class="bg-transparent border-0 p-0 cursor-pointer"><img src="${escapeHtml(d.managerSig)}" alt="ลายเซ็นอิเล็กทรอนิกส์ผู้ส่ง" class="pea-or-mgr-sig-img"></button>`
            : `<img src="${escapeHtml(d.managerSig)}" alt="ลายเซ็นอิเล็กทรอนิกส์ผู้ส่ง" class="pea-or-mgr-sig-img">`
        }</div>`
      : interactiveSigs
        ? `<div class="pea-or-mgr-sig-wrap"><button type="button" data-or-open-sig="manager" class="pea-or-sig-spot-btn">✍️ แตะเซ็นชื่อ (${escapeHtml(signerPosDisp || 'ผจก.กฟส.')})</button></div>`
        : `<div style="height:18px;"></div>`;

    // จุดต่อท้าย "จฟ.7 - ร.29" เล็กๆ — จุดนี้แค่เซ็น จะไม่มีชื่อกำกับ ไม่มีวงเล็บ ไม่มีเส้นประ
    const footerMiniSigHtml = d.footerMiniSig
      ? interactiveSigs
        ? `<button type="button" data-or-open-sig="footer" aria-label="แก้ไขลายเซ็นท้าย จฟ.7 - ร.29" class="bg-transparent border-0 p-0 ml-2 cursor-pointer inline-flex items-center"><img src="${escapeHtml(d.footerMiniSig)}" alt="ลายเซ็นกำกับ" class="pea-or-footer-mini-sig-img"></button>`
        : `<img src="${escapeHtml(d.footerMiniSig)}" alt="ลายเซ็นกำกับ" class="pea-or-footer-mini-sig-img ml-2">`
      : interactiveSigs
        ? `<button type="button" data-or-open-sig="footer" class="pea-or-sig-spot-btn ml-2">✍️ เซ็นกำกับ (เล็ก)</button>`
        : '';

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

        <!-- 6. e-Respond / ปลด DDE / แจ้ง กฟผ. / ลายเซ็นอิเล็กทรอนิกส์ผู้ส่ง (ผจก.กฟส.) -->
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

          <div class="col-span-5 pt-0.5 text-center space-y-0.5">
            ${managerSigBlockHtml}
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
              <div class="text-center">หผ.คฟ.</div>
            </div>
          </div>
        </div>

        <!-- 8. สำหรับผู้อนุมัติ & รหัสฟอร์ม จฟ.7 - ร.29 + จุดเซ็นกำกับเล็กท้ายฟอร์ม (ไม่มีชื่อกำกับ) -->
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

          <div class="pt-1 flex items-center text-[11.5px] font-medium">
            <span>จฟ.7 - ร.29</span>
            ${footerMiniSigHtml}
          </div>
        </div>
      </div>
    `;
  }

  // ================= Landscape A4 Page 2 SCADA Diagram & Vector Annotations =================
  function getFeederOutageLegendColor(feeder, idx) {
    const v = String(feeder?.voltagePrefix || '').toUpperCase();
    const fn = String(feeder?.feederName || '').toUpperCase();
    if (/115/.test(v) || /115|ไลน์/.test(fn)) return '#000000';
    if (idx === 0) return '#dc2626';
    if (idx === 1) return '#dc2626';
    return getSeqTheme(idx).hex;
  }

  function buildDiagramAnnotationsSvgOverlay(annotations, boxW, boxH) {
    const list = Array.isArray(annotations) ? annotations : [];
    if (!list.length) return '';
    const W = Number(boxW) || 1067;
    const H = Number(boxH) || 642;
    const parts = [];
    list.forEach((ann, i) => {
      if (!ann || !Array.isArray(ann.points) || !ann.points.length) return;
      const col = escapeHtml(ann.color || '#000000');
      const sw = Math.max(2, Number(ann.width) || 6);
      const pts = ann.points.map((p) => [Math.round(p[0] * W), Math.round(p[1] * H)]);

      if ((ann.type === 'line' || ann.type === 'dashed_line' || ann.type === 'freehand') && pts.length >= 2) {
        const dStr = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0]} ${p[1]}`).join(' ');
        const dashAttr = ann.type === 'dashed_line' ? ` stroke-dasharray="${sw * 2.2} ${sw * 1.4}"` : '';
        parts.push(`<path d="${dStr}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}/>`);
      } else if (ann.type === 'arrow' && pts.length >= 2) {
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[pts.length - 1];
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(14, sw * 2.8);
        const ax1 = Math.round(x2 - headLen * Math.cos(ang - Math.PI / 6));
        const ay1 = Math.round(y2 - headLen * Math.sin(ang - Math.PI / 6));
        const ax2 = Math.round(x2 - headLen * Math.cos(ang + Math.PI / 6));
        const ay2 = Math.round(y2 - headLen * Math.sin(ang + Math.PI / 6));
        parts.push(
          `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>` +
          `<polygon points="${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}" fill="${col}"/>`
        );
      } else if ((ann.type === 'box' || ann.type === 'dashed_box') && pts.length >= 2) {
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[pts.length - 1];
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.max(6, Math.abs(x2 - x1));
        const rh = Math.max(6, Math.abs(y2 - y1));
        const dashAttr = ann.type === 'dashed_box' ? ` stroke-dasharray="${sw * 2.2} ${sw * 1.5}"` : '';
        parts.push(`<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="none" stroke="${col}" stroke-width="${sw}"${dashAttr}/>`);
      } else if (ann.type === 'callout') {
        const [cx, cy] = pts[0];
        const lines = String(ann.text || 'พื้นที่ปฏิบัติงาน')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        const maxChars = Math.max(12, ...lines.map((l) => l.length));
        const bw = Math.min(460, Math.max(180, maxChars * 9.6 + 26));
        const bh = Math.max(44, lines.length * 22 + 18);
        const bx = Math.max(6, Math.min(W - bw - 6, cx - bw / 2));
        const by = Math.max(6, Math.min(H - bh - 6, cy - bh / 2));
        const tspans = lines
          .map((ln, lIdx) => `<tspan x="${Math.round(bx + 13)}" dy="${lIdx === 0 ? 0 : 21}">${escapeHtml(ln)}</tspan>`)
          .join('');
        parts.push(
          `<g data-or-ann-idx="${i}">` +
            `<rect x="${Math.round(bx)}" y="${Math.round(by)}" width="${Math.round(bw)}" height="${Math.round(bh)}" rx="3" fill="#ffffff" fill-opacity="0.96" stroke="${col}" stroke-width="2.6"/>` +
            `<text x="${Math.round(bx + 13)}" y="${Math.round(by + 23)}" font-family="Sarabun,sans-serif" font-size="15.5" font-weight="700" fill="#000000">${tspans}</text>` +
          `</g>`
        );
      }
    });
    return `<svg viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
  }

  function drawDiagramAnnotationsOnCanvas2D(ctx, annotations, areaX, areaY, areaW, areaH, fontFamily) {
    const list = Array.isArray(annotations) ? annotations : [];
    if (!list.length) return;
    const FONT = fontFamily || "'Sarabun', sans-serif";
    ctx.save();
    ctx.beginPath();
    ctx.rect(areaX, areaY, areaW, areaH);
    ctx.clip();

    list.forEach((ann) => {
      if (!ann || !Array.isArray(ann.points) || !ann.points.length) return;
      const col = ann.color || '#000000';
      const sw = Math.max(2, (Number(ann.width) || 6) * (areaW / 1067));
      const pts = ann.points.map((p) => [areaX + p[0] * areaW, areaY + p[1] * areaH]);

      ctx.save();
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = sw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if ((ann.type === 'line' || ann.type === 'dashed_line' || ann.type === 'freehand') && pts.length >= 2) {
        if (ann.type === 'dashed_line') ctx.setLineDash([sw * 2.2, sw * 1.4]);
        ctx.beginPath();
        pts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        });
        ctx.stroke();
      } else if (ann.type === 'arrow' && pts.length >= 2) {
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[pts.length - 1];
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(14 * (areaW / 1067), sw * 2.8);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(ang - Math.PI / 6), y2 - headLen * Math.sin(ang - Math.PI / 6));
        ctx.lineTo(x2 - headLen * Math.cos(ang + Math.PI / 6), y2 - headLen * Math.sin(ang + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if ((ann.type === 'box' || ann.type === 'dashed_box') && pts.length >= 2) {
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[pts.length - 1];
        if (ann.type === 'dashed_box') ctx.setLineDash([sw * 2.2, sw * 1.5]);
        ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      } else if (ann.type === 'callout') {
        const sc = areaW / 1067;
        const [cx, cy] = pts[0];
        const lines = String(ann.text || 'พื้นที่ปฏิบัติงาน')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        ctx.font = `700 ${Math.round(15.5 * sc)}px ${FONT}`;
        let maxLineW = 140 * sc;
        lines.forEach((ln) => {
          const w = ctx.measureText(ln).width;
          if (w > maxLineW) maxLineW = w;
        });
        const bw = Math.min(areaW - 16 * sc, maxLineW + 28 * sc);
        const lineH = 21 * sc;
        const bh = Math.max(44 * sc, lines.length * lineH + 18 * sc);
        const bx = Math.max(areaX + 6 * sc, Math.min(areaX + areaW - bw - 6 * sc, cx - bw / 2));
        const by = Math.max(areaY + 6 * sc, Math.min(areaY + areaH - bh - 6 * sc, cy - bh / 2));
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.lineWidth = 2.6 * sc;
        ctx.strokeStyle = col;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        lines.forEach((ln, lIdx) => {
          ctx.fillText(ln, bx + 13 * sc, by + 23 * sc + lIdx * lineH);
        });
      }
      ctx.restore();
    });
    ctx.restore();
  }

  function adaptScadaWireColorForWhiteBg(rawHex, fallbackHex) {
    const clean = String(rawHex || '').trim();
    let hex = '';
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
      hex = clean;
    } else if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
      hex = '#' + clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3];
    } else if (/^#[0-9a-fA-F]{8}$/.test(clean)) {
      hex = clean.slice(0, 7);
    }
    if (!hex) return fallbackHex || '#0284c7';
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    // Keep vivid SCADA feeder wire colors untouched; only slightly deepen ultra-pale near-white tints so they stay legible on white paper
    if (lum <= 0.80) return hex;
    const factor = 0.68 / Math.max(0.81, lum);
    const nr = Math.max(0, Math.min(255, Math.round(r * factor)));
    const ng = Math.max(0, Math.min(255, Math.round(g * factor)));
    const nb = Math.max(0, Math.min(255, Math.round(b * factor)));
    return (
      '#' +
      nr.toString(16).padStart(2, '0') +
      ng.toString(16).padStart(2, '0') +
      nb.toString(16).padStart(2, '0')
    );
  }

  function resolveCircuitPaletteColorOr(circuitStr) {
    const s = String(circuitStr || '').trim().toUpperCase();
    if (!s) return '';
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) >>> 0;
    }
    return SCADA_FEEDER_WIRE_PALETTE_OR[h % SCADA_FEEDER_WIRE_PALETTE_OR.length];
  }

  function resolveScadaEdgeStrokeColorOr(edge, srcPin, dstPin, darkMode, is115) {
    const rawCol =
      String(edge?.col || '').trim() ||
      String(srcPin?.pinColorHex || '').trim() ||
      String(dstPin?.pinColorHex || '').trim() ||
      resolveCircuitPaletteColorOr(edge?.fd || srcPin?.circuit || dstPin?.circuit);
    if (darkMode) {
      return rawCol || (is115 ? '#fbbf24' : '#38bdf8');
    }
    const fallback = is115 ? '#d97706' : '#0284c7';
    return adaptScadaWireColorForWhiteBg(rawCol, fallback);
  }

  function computeDiagramTopoFingerprint(formObj, branchOpt) {
    const d = formObj || state.form || {};
    const branch = normalizeBranchName(branchOpt) || getActiveBranch();
    const localPinsCount = readBranchScadaPinsList(branch).length;
    const snapCount = Array.isArray(d.diagramTopoSnap?.pins) ? d.diagramTopoSnap.pins.length : 0;
    const fSig = (Array.isArray(d.feeders) ? d.feeders : [])
      .map(
        (f) =>
          `${String(f.voltagePrefix || '').trim()}|${String(f.feederName || '').trim()}|${String(f.fromTo || '').trim()}|${Array.isArray(f.pinIds) ? f.pinIds.join(',') : ''}`
      )
      .join(';;');
    const b = d.diagramBgSource === 'live_capture' && d.diagramBounds ? d.diagramBounds : null;
    const bSig = b ? `${b.south},${b.north},${b.west},${b.east}` : 'auto';
    return [
      branch,
      String(d.substation || '').trim(),
      String(d.outageDateText || d.docDateText || '').trim(),
      String(d.diagramStyle || 'official_white'),
      String(d.diagramBgSource || 'auto'),
      bSig,
      `p:${localPinsCount || snapCount}`,
      fSig
    ].join('||');
  }

  function buildCompactDiagramTopoSnapForForm(formObj, branchOpt) {
    const d = formObj || state.form;
    if (!d || typeof d !== 'object') return null;
    const branch = normalizeBranchName(branchOpt) || getActiveBranch();
    let pins = readBranchScadaPinsList(branch).filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );
    if (!pins.length && Array.isArray(d.diagramTopoSnap?.pins) && d.diagramTopoSnap.pins.length > 0) {
      return normalizeDiagramTopoSnapObj(d.diagramTopoSnap);
    }
    if (!pins.length) return null;

    const feeders = Array.isArray(d.feeders) ? d.feeders : [];
    const matchedIds = new Set();
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    const expand = (la, lo) => {
      if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    };

    if (
      d.diagramBgSource === 'live_capture' &&
      d.diagramBounds &&
      Number.isFinite(d.diagramBounds.south) &&
      Number.isFinite(d.diagramBounds.north)
    ) {
      expand(d.diagramBounds.south, d.diagramBounds.west);
      expand(d.diagramBounds.north, d.diagramBounds.east);
    }

    feeders.forEach((f) => {
      const matched = matchScadaPinsForFeederOr(pins, f);
      matched.forEach((p) => {
        matchedIds.add(p.id);
        expand(p.lat, p.lon);
      });
      const coords = traceScadaCorridorBetweenPinsOr(pins, matched, f.feederName);
      coords.forEach((pt) => expand(pt[0], pt[1]));
    });

    if (!Number.isFinite(minLat)) {
      pins.slice(0, 48).forEach((p) => expand(p.lat, p.lon));
    } else {
      const latSpan = Math.max(0.004, maxLat - minLat);
      const lonSpan = Math.max(0.004, maxLon - minLon);
      minLat -= latSpan * 0.48;
      maxLat += latSpan * 0.48;
      minLon -= lonSpan * 0.48;
      maxLon += lonSpan * 0.48;
    }

    const inViewport = pins.filter(
      (p) =>
        matchedIds.has(p.id) ||
        (p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon)
    );
    const prioritized = inViewport
      .slice()
      .sort((a, b) => {
        const am = matchedIds.has(a.id) ? 0 : 1;
        const bm = matchedIds.has(b.id) ? 0 : 1;
        if (am !== bm) return am - bm;
        const at = a.isTTap ? 1 : 0;
        const bt = b.isTTap ? 1 : 0;
        return at - bt;
      })
      .slice(0, 50);

    const keepIds = new Set(prioritized.map((p) => p.id));
    const q5 = (n) => Math.round(Number(n) * 100000) / 100000;
    const snapPins = prioritized.map((p) => ({
      id: p.id,
      code: p.code || '',
      name: p.code || p.name || '',
      circuit: p.circuit || '',
      voltage: p.voltage === '115kV' ? '115kV' : '22kV',
      pinColorHex: p.pinColorHex || '',
      switchState: p.switchState || '',
      isTTap: Boolean(p.isTTap),
      lat: q5(p.lat),
      lon: q5(p.lon),
      scadaLines: (Array.isArray(p.scadaLines) ? p.scadaLines : [])
        .filter((e) => e && keepIds.has(String(e.to || '')))
        .slice(0, 10)
        .map((e) => ({
          to: String(e.to),
          col: String(e.col || ''),
          fd: String(e.fd || ''),
          off: Boolean(e.off),
          w: Array.isArray(e.w)
            ? e.w.slice(0, 8).map((pt) => [q5(pt[0]), q5(pt[1])])
            : []
        }))
    }));

    return normalizeDiagramTopoSnapObj({ pins: snapPins });
  }

  function refreshAutoDiagramBgIfNeeded(formObj, branchOpt) {
    const d = formObj || state.form;
    if (!d || typeof d !== 'object' || !d.includeDiagramPage2) return '';
    if (d.diagramBgSource === 'upload') return String(d.diagramBgImage || '');
    const branch = normalizeBranchName(branchOpt) || getActiveBranch();
    const fp = computeDiagramTopoFingerprint(d, branch);
    if (d.diagramBgImage && /^data:image\//i.test(d.diagramBgImage) && d._diagramFingerprint === fp) {
      return d.diagramBgImage;
    }
    const bounds =
      d.diagramBgSource === 'live_capture' && d.diagramBounds ? d.diagramBounds : null;
    const freshUrl = generateScadaOutageDiagramDataUrl(d, {
      branch,
      style: d.diagramStyle || 'official_white',
      bounds
    });
    if (freshUrl) {
      d.diagramBgImage = freshUrl;
      d._diagramFingerprint = fp;
      d.diagramTopoSnap = buildCompactDiagramTopoSnapForForm(d, branch) || d.diagramTopoSnap || null;
      if (d === state.form && state.currentRecordId) {
        saveDiagramBgImageToLocalCache(state.currentRecordId, freshUrl);
      }
    }
    return freshUrl || String(d.diagramBgImage || '');
  }

  function generateScadaOutageDiagramDataUrl(formObj, options) {
    const doc = root.document;
    if (!doc || typeof doc.createElement !== 'function') return '';
    const d = normalizeFormPayload(formObj || state.form, getActiveBranch());
    const opts = options && typeof options === 'object' ? options : {};
    const branch = opts.branch || getActiveBranch();
    const darkMode = (opts.style || d.diagramStyle) === 'map_dark';
    const W = 1600;
    const H = 964;
    const cv = doc.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = typeof cv.getContext === 'function' ? cv.getContext('2d') : null;
    if (!ctx) return '';

    const FONT = "'Sarabun', 'Prompt', sans-serif";
    ctx.fillStyle = darkMode ? '#0f172a' : '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Subtle engineering coordinate grid
    ctx.strokeStyle = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 1;
    for (let gx = 60; gx < W; gx += 80) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (let gy = 60; gy < H; gy += 80) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    let pins = readBranchScadaPinsList(branch).filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );
    if (!pins.length && Array.isArray(d.diagramTopoSnap?.pins) && d.diagramTopoSnap.pins.length > 0) {
      pins = d.diagramTopoSnap.pins.filter(
        (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)
      );
    }
    const feeders = d.feeders && d.feeders.length ? d.feeders : [];

    // Resolve matched outage pins & corridors per feeder
    const feederCorridors = [];
    const matchedPinIds = new Set();
    feeders.forEach((f, idx) => {
      const matched = matchScadaPinsForFeederOr(pins, f);
      matched.forEach((p) => matchedPinIds.add(p.id));
      const coords = traceScadaCorridorBetweenPinsOr(pins, matched, f.feederName);
      feederCorridors.push({
        feeder: f,
        idx,
        matched,
        coords,
        color: getFeederOutageLegendColor(f, idx)
      });
    });

    // Determine geographic viewport bounds (from live scadaWin if provided, else focused around matched pins, else all branch pins)
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    const expandBounds = (la, lo) => {
      if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    };

    if (opts.bounds && Number.isFinite(opts.bounds.south) && Number.isFinite(opts.bounds.north)) {
      expandBounds(opts.bounds.south, opts.bounds.west);
      expandBounds(opts.bounds.north, opts.bounds.east);
    } else {
      feederCorridors.forEach((fc) => {
        fc.coords.forEach((pt) => expandBounds(pt[0], pt[1]));
        fc.matched.forEach((p) => expandBounds(p.lat, p.lon));
      });
      if (!Number.isFinite(minLat)) {
        pins.forEach((p) => expandBounds(p.lat, p.lon));
      } else {
        // Expand by ~35% margin so nearby upstream/downstream context switches are also visible!
        const latSpan0 = Math.max(0.004, maxLat - minLat);
        const lonSpan0 = Math.max(0.004, maxLon - minLon);
        minLat -= latSpan0 * 0.42;
        maxLat += latSpan0 * 0.42;
        minLon -= lonSpan0 * 0.42;
        maxLon += lonSpan0 * 0.42;
      }
    }

    if (Number.isFinite(minLat) && pins.length > 0) {
      const padX = 95;
      const padY = 85;
      const availW = W - padX * 2;
      const availH = H - padY * 2;
      const midLat = (minLat + maxLat) / 2;
      const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));
      const latSpan = Math.max(0.0025, maxLat - minLat);
      const lonSpan = Math.max(0.0025, maxLon - minLon);
      const scale = Math.min(availW / (lonSpan * cosLat), availH / latSpan);
      const usedW = lonSpan * cosLat * scale;
      const usedH = latSpan * scale;
      const offX = padX + (availW - usedW) / 2;
      const offY = padY + (availH - usedH) / 2;

      const project = (la, lo) => [
        offX + (lo - minLon) * cosLat * scale,
        offY + (maxLat - la) * scale
      ];

      const byId = new Map(pins.map((p) => [p.id, p]));

      // 1) Draw all branch SCADA background circuit lines (preserving true feeder wire colors on white background!)
      const nodeWireColorMap = new Map();
      pins.forEach((p) => {
        if (Array.isArray(p.rawPolylines) && p.rawPolylines.length > 0) {
          const is115Raw = p.voltage === '115kV';
          const rawStroke = resolveScadaEdgeStrokeColorOr(null, p, null, darkMode, is115Raw);
          if (!nodeWireColorMap.has(p.id)) nodeWireColorMap.set(p.id, rawStroke);
          p.rawPolylines.forEach((poly) => {
            const pts = poly.map((pt) => project(pt[0], pt[1]));
            ctx.save();
            ctx.strokeStyle = rawStroke;
            ctx.globalAlpha = darkMode ? 0.72 : 0.92;
            ctx.lineWidth = is115Raw ? 3.5 : 2.6;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            pts.forEach((xy, i) => (i === 0 ? ctx.moveTo(xy[0], xy[1]) : ctx.lineTo(xy[0], xy[1])));
            ctx.stroke();
            ctx.restore();
          });
        }
        if (!Array.isArray(p.scadaLines)) return;
        p.scadaLines.forEach((edge) => {
          const dst = byId.get(edge.to);
          if (!dst) return;
          const pts = [[p.lat, p.lon], ...(edge.w || []), [dst.lat, dst.lon]].map((pt) => project(pt[0], pt[1]));
          ctx.save();
          const is115 = p.voltage === '115kV' || dst.voltage === '115kV';
          const wireStroke = resolveScadaEdgeStrokeColorOr(edge, p, dst, darkMode, is115);
          if (!nodeWireColorMap.has(p.id)) nodeWireColorMap.set(p.id, wireStroke);
          if (!nodeWireColorMap.has(dst.id)) nodeWireColorMap.set(dst.id, wireStroke);
          ctx.strokeStyle = wireStroke;
          ctx.globalAlpha = darkMode ? 0.72 : 0.92;
          ctx.lineWidth = is115 ? 3.5 : 2.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (edge.off || p.switchState === 'O') ctx.setLineDash([8, 6]);
          ctx.beginPath();
          pts.forEach((xy, i) => (i === 0 ? ctx.moveTo(xy[0], xy[1]) : ctx.lineTo(xy[0], xy[1])));
          ctx.stroke();
          ctx.restore();
        });
      });

      // 2) Draw thick highlighted Outage Corridors with crisp halo casing so they pop cleanly over colored wires
      feederCorridors.forEach((fc) => {
        if (fc.coords.length >= 2) {
          const pts = fc.coords.map((pt) => project(pt[0], pt[1]));
          const mainW = /115/.test(String(fc.feeder.voltagePrefix || fc.feeder.feederName)) ? 10 : 7.5;
          const mainCol = darkMode && fc.color === '#000000' ? '#fde047' : fc.color;
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = darkMode ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.94)';
          ctx.lineWidth = mainW + 3.8;
          ctx.beginPath();
          pts.forEach((xy, i) => (i === 0 ? ctx.moveTo(xy[0], xy[1]) : ctx.lineTo(xy[0], xy[1])));
          ctx.stroke();

          ctx.strokeStyle = mainCol;
          ctx.lineWidth = mainW;
          ctx.beginPath();
          pts.forEach((xy, i) => (i === 0 ? ctx.moveTo(xy[0], xy[1]) : ctx.lineTo(xy[0], xy[1])));
          ctx.stroke();
          ctx.restore();
        }
      });

      // 3) Draw SCADA equipment nodes & non-overlapping equipment code labels
      const visibleNodes = [];
      pins.forEach((p) => {
        const [px, py] = project(p.lat, p.lon);
        if (px < -24 || px > W + 24 || py < -24 || py > H + 24) return;
        const isOutagePin = matchedPinIds.has(p.id);
        const isTapJunction = Boolean(p.isTTap && !isOutagePin);
        const r = isOutagePin ? 8.5 : (isTapJunction ? 3.1 : 5.0);
        const nodeWireCol =
          nodeWireColorMap.get(p.id) ||
          resolveScadaEdgeStrokeColorOr(null, p, null, darkMode, p.voltage === '115kV');

        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = isOutagePin ? '#dc2626' : (darkMode ? '#38bdf8' : nodeWireCol);
        ctx.fill();
        ctx.lineWidth = isOutagePin ? 2.6 : (isTapJunction ? 1.0 : 1.6);
        ctx.strokeStyle = darkMode ? '#0f172a' : '#ffffff';
        ctx.stroke();
        ctx.restore();

        visibleNodes.push({ p, px, py, r, isOutagePin, isTapJunction, nodeWireCol });
      });

      // Reserve header box and switch marker circles for 2D collision-avoidance label placement
      const occupiedBoxes = [
        { x1: 14, y1: 12, x2: Math.min(W - 20, 760), y2: 60, weight: 8 }
      ];
      visibleNodes.forEach((vn) => {
        if (!vn.isTapJunction) {
          occupiedBoxes.push({
            x1: vn.px - vn.r - 2,
            y1: vn.py - vn.r - 2,
            x2: vn.px + vn.r + 2,
            y2: vn.py + vn.r + 2,
            weight: vn.isOutagePin ? 5 : 2
          });
        }
      });

      const placedLabelBoxes = [];
      const labelNodes = visibleNodes
        .filter((vn) => !vn.isTapJunction && Boolean(String(vn.p.code || '').trim()))
        .sort((a, b) => {
          if (a.isOutagePin !== b.isOutagePin) return a.isOutagePin ? -1 : 1;
          return a.py - b.py || a.px - b.px;
        });

      const calcOverlapArea = (a, b) => {
        const ox = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
        const oy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
        return ox * oy;
      };

      labelNodes.forEach((vn) => {
        const { p, px, py, r, isOutagePin, nodeWireCol } = vn;
        const lbl = String(p.code || '').trim();
        if (!lbl) return;
        ctx.save();
        ctx.font = isOutagePin ? `700 14.5px ${FONT}` : `600 11.5px ${FONT}`;
        const tw = Math.ceil(ctx.measureText(lbl).width);
        const padH = isOutagePin ? 6 : 4.5;
        const boxW = tw + padH * 2;
        const boxH = isOutagePin ? 21 : 17;
        const gap = r + (isOutagePin ? 5 : 4);

        const candidateAnchors = [
          [px - boxW / 2, py - gap - boxH],                 // 0: top center
          [px - boxW / 2, py + gap],                        // 1: bottom center
          [px + gap + 2, py - boxH / 2],                    // 2: right center
          [px - gap - 2 - boxW, py - boxH / 2],             // 3: left center
          [px + gap, py - gap - boxH],                      // 4: top-right
          [px + gap, py + gap],                             // 5: bottom-right
          [px - gap - boxW, py - gap - boxH],               // 6: top-left
          [px - gap - boxW, py + gap],                      // 7: bottom-left
          [px - boxW / 2, py - gap - boxH - 20],            // 8: ring-2 top
          [px - boxW / 2, py + gap + 20],                   // 9: ring-2 bottom
          [px + gap + 16, py - gap - boxH - 12],            // 10: ring-2 top-right
          [px + gap + 16, py + gap + 12],                   // 11: ring-2 bottom-right
          [px - gap - 16 - boxW, py - gap - boxH - 12],     // 12: ring-2 top-left
          [px - gap - 16 - boxW, py + gap + 12],            // 13: ring-2 bottom-left
          [px + gap + 28, py - boxH / 2],                   // 14: ring-2 right
          [px - gap - 28 - boxW, py - boxH / 2],            // 15: ring-2 left
          [px - boxW / 2, py - gap - boxH - 40],            // 16: ring-3 top
          [px - boxW / 2, py + gap + 40],                   // 17: ring-3 bottom
          [px + gap + 32, py - gap - boxH - 28],            // 18: ring-3 top-right
          [px + gap + 32, py + gap + 28],                   // 19: ring-3 bottom-right
          [px - gap - 32 - boxW, py - gap - boxH - 28],     // 20: ring-3 top-left
          [px - gap - 32 - boxW, py + gap + 28],            // 21: ring-3 bottom-left
          [px + gap + 54, py - boxH / 2 - 14],              // 22: ring-3 right-up
          [px + gap + 54, py - boxH / 2 + 14],              // 23: ring-3 right-down
          [px - gap - 54 - boxW, py - boxH / 2 - 14],       // 24: ring-3 left-up
          [px - gap - 54 - boxW, py - boxH / 2 + 14],       // 25: ring-3 left-down
          [px - boxW / 2, py - gap - boxH - 62],            // 26: ring-4 top
          [px - boxW / 2, py + gap + 62],                   // 27: ring-4 bottom
          [px + gap + 48, py - gap - boxH - 48],            // 28: ring-4 top-right
          [px + gap + 48, py + gap + 48],                   // 29: ring-4 bottom-right
          [px - gap - 48 - boxW, py - gap - boxH - 48],     // 30: ring-4 top-left
          [px - gap - 48 - boxW, py + gap + 48],            // 31: ring-4 bottom-left
          [px - boxW / 2 + 44, py - gap - boxH - 64],       // 32: ring-4 top-east
          [px - boxW / 2 - 44, py - gap - boxH - 64],       // 33: ring-4 top-west
          [px - boxW / 2 + 44, py + gap + 64],              // 34: ring-4 bottom-east
          [px - boxW / 2 - 44, py + gap + 64]               // 35: ring-4 bottom-west
        ];

        let bestBox = null;
        let bestPenalty = Infinity;
        let bestLabelCollision = Infinity;

        const evaluateCandidatePos = (rawX, rawY, orderIdx) => {
          const bx = Math.max(8, Math.min(W - boxW - 8, rawX));
          const by = Math.max(8, Math.min(H - boxH - 8, rawY));
          const cand = { x1: bx, y1: by, x2: bx + boxW, y2: by + boxH };

          let labelCollision = 0;
          for (let li = 0; li < placedLabelBoxes.length; li++) {
            labelCollision += calcOverlapArea(cand, placedLabelBoxes[li]) * 80;
          }
          let markerCollision = 0;
          for (let mi = 0; mi < occupiedBoxes.length; mi++) {
            markerCollision += calcOverlapArea(cand, occupiedBoxes[mi]) * (occupiedBoxes[mi].weight || 2);
          }
          const distFromPin = Math.hypot((bx + boxW / 2) - px, (by + boxH / 2) - py);
          const clampPenalty = (Math.abs(bx - rawX) + Math.abs(by - rawY)) * 0.6;
          const totalPenalty = labelCollision + markerCollision + orderIdx * 1.2 + distFromPin * 0.18 + clampPenalty;

          if (totalPenalty < bestPenalty) {
            bestPenalty = totalPenalty;
            bestBox = cand;
            bestLabelCollision = labelCollision;
          }
          return labelCollision === 0 && markerCollision === 0;
        };

        for (let ci = 0; ci < candidateAnchors.length; ci++) {
          if (evaluateCandidatePos(candidateAnchors[ci][0], candidateAnchors[ci][1], ci)) {
            break;
          }
        }

        // If ultra-dense cluster (15-50+ switches packed together) still had label-on-label overlap,
        // expand outward on a boxW/boxH-proportioned lattice sorted by distance from (px, py)
        if (bestLabelCollision > 0) {
          const stepX = boxW + 8;
          const stepY = boxH + 6;
          const spiralOffsets = [];
          for (let gx = -4; gx <= 4; gx++) {
            for (let gy = -8; gy <= 8; gy++) {
              if (gx === 0 && gy === 0) continue;
              const ox = gx * stepX;
              const oy = gy * stepY + (gy > 0 ? gap : -gap);
              spiralOffsets.push({ ox, oy, d: Math.hypot(ox, oy) });
            }
          }
          spiralOffsets.sort((a, b) => a.d - b.d);
          for (let si = 0; si < spiralOffsets.length; si++) {
            const rawX = px - boxW / 2 + spiralOffsets[si].ox;
            const rawY = py - boxH / 2 + spiralOffsets[si].oy;
            if (evaluateCandidatePos(rawX, rawY, candidateAnchors.length + si)) {
              break;
            }
            if (bestLabelCollision === 0) {
              break;
            }
          }
        }

        if (!bestBox) {
          const bx = Math.max(8, Math.min(W - boxW - 8, px - boxW / 2));
          const by = Math.max(8, Math.min(H - boxH - 8, py - gap - boxH));
          bestBox = { x1: bx, y1: by, x2: bx + boxW, y2: by + boxH };
        }

        // Draw subtle leader line if label was nudged away from a crowded switch cluster
        const nearX = Math.max(bestBox.x1, Math.min(bestBox.x2, px));
        const nearY = Math.max(bestBox.y1, Math.min(bestBox.y2, py));
        const distToBox = Math.hypot(nearX - px, nearY - py);
        const drewLeader = distToBox > r + 5.5;
        if (drewLeader) {
          ctx.save();
          ctx.strokeStyle = isOutagePin
            ? '#dc2626'
            : (darkMode ? 'rgba(148,163,184,0.75)' : 'rgba(100,116,139,0.82)');
          ctx.lineWidth = isOutagePin ? 1.45 : 1.1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nearX, nearY);
          ctx.stroke();
          ctx.restore();
        }

        placedLabelBoxes.push({
          x1: bestBox.x1 - 2,
          y1: bestBox.y1 - 2,
          x2: bestBox.x2 + 2,
          y2: bestBox.y2 + 2,
          code: lbl,
          isOutagePin,
          drewLeader,
          distToBox,
          rawBox: bestBox
        });

        // Draw crisp label pill & equipment code text
        ctx.fillStyle = isOutagePin
          ? (darkMode ? 'rgba(15,23,42,0.94)' : 'rgba(255,255,255,0.96)')
          : (darkMode ? 'rgba(15,23,42,0.84)' : 'rgba(255,255,255,0.92)');
        ctx.fillRect(bestBox.x1, bestBox.y1, boxW, boxH);
        ctx.strokeStyle = isOutagePin
          ? '#dc2626'
          : (darkMode ? '#475569' : adaptScadaWireColorForWhiteBg(nodeWireCol, '#94a3b8'));
        ctx.lineWidth = isOutagePin ? 1.6 : 1.0;
        ctx.strokeRect(bestBox.x1, bestBox.y1, boxW, boxH);

        ctx.fillStyle = isOutagePin
          ? (darkMode ? '#fef08a' : '#000000')
          : (darkMode ? '#e2e8f0' : '#0f172a');
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(lbl, bestBox.x1 + padH, bestBox.y1 + (isOutagePin ? 15.5 : 12.5));
        ctx.restore();
      });

      if (Array.isArray(opts._debugLabelBoxes)) {
        placedLabelBoxes.forEach((b) => opts._debugLabelBoxes.push(b));
      }
    } else {
      // Clean schematic single-line diagram fallback when branch has no GPS pins yet
      ctx.save();
      const startY = 190;
      const stepY = Math.min(180, Math.max(110, Math.floor(600 / Math.max(1, feeders.length))));
      // Substation busbar on left
      ctx.strokeStyle = darkMode ? '#f8fafc' : '#0f172a';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(150, 110);
      ctx.lineTo(150, H - 110);
      ctx.stroke();
      ctx.font = `700 22px ${FONT}`;
      ctx.fillStyle = darkMode ? '#fde047' : '#0f172a';
      ctx.fillText(`สฟฟ.${d.substation || stripBranchShortLabel(branch)}`, 86, 86);

      feeders.forEach((f, idx) => {
        const y = startY + idx * stepY;
        const col = darkMode && getFeederOutageLegendColor(f, idx) === '#000000'
          ? '#fde047'
          : getFeederOutageLegendColor(f, idx);
        const tokens = String(f.fromTo || '')
          .split(/\s*ถึง\s*|\s*->\s*|\s*→\s*/)
          .map((s) => s.trim())
          .filter(Boolean);
        const nodes = tokens.length ? tokens : [f.feederName || `ฟีดเดอร์ ${idx + 1}`];

        // Feeder breaker near busbar
        ctx.strokeStyle = darkMode ? '#94a3b8' : '#334155';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(150, y);
        ctx.lineTo(270, y);
        ctx.stroke();
        ctx.fillStyle = darkMode ? '#1e293b' : '#ffffff';
        ctx.strokeRect(210, y - 14, 36, 28);

        ctx.font = `700 18px ${FONT}`;
        ctx.fillStyle = col;
        ctx.fillText(`${f.voltagePrefix ? f.voltagePrefix + ' : ' : ''}${f.feederName || `ลำดับ ${idx + 1}`}`, 170, y - 24);

        // Outage section thick line
        const endX = W - 130;
        ctx.strokeStyle = col;
        ctx.lineWidth = /115/.test(String(f.voltagePrefix || f.feederName)) ? 10 : 7.5;
        ctx.beginPath();
        ctx.moveTo(270, y);
        ctx.lineTo(endX, y);
        ctx.stroke();

        const gap = nodes.length > 1 ? (endX - 310) / (nodes.length - 1) : 0;
        nodes.forEach((tok, nIdx) => {
          const nx = nodes.length > 1 ? 290 + nIdx * gap : (270 + endX) / 2;
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = col;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(nx, y, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.font = `700 15.5px ${FONT}`;
          ctx.fillStyle = darkMode ? '#f8fafc' : '#000000';
          ctx.textAlign = 'center';
          ctx.fillText(tok, nx, y + (nIdx % 2 === 0 ? 32 : -22));
          ctx.textAlign = 'left';
        });
      });
      ctx.restore();
    }

    // Header tag top-left
    ctx.save();
    ctx.font = `700 16px ${FONT}`;
    const hdrText = `ผังสกาด้าจำลองจุดไฟดับ — สฟฟ.${d.substation || stripBranchShortLabel(branch)} (${d.outageDateText || d.docDateText || ''})`;
    const hdrW = Math.min(W - 36, Math.max(380, Math.ceil(ctx.measureText(hdrText).width) + 24));
    ctx.fillStyle = darkMode ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
    ctx.fillRect(18, 16, hdrW, 38);
    ctx.strokeStyle = darkMode ? '#475569' : '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(18, 16, hdrW, 38);
    ctx.fillStyle = darkMode ? '#f8fafc' : '#0f172a';
    ctx.fillText(hdrText, 28, 41);
    ctx.restore();

    try {
      return cv.toDataURL('image/jpeg', 0.84);
    } catch (_e) {
      return '';
    }
  }

  function resolveEffectiveDiagramBgImage(formObj, branchOpt) {
    const d = formObj || state.form;
    if (!d) return '';
    const effBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    if (d.diagramBgSource === 'upload') {
      if (d.diagramBgImage && /^data:image\//i.test(d.diagramBgImage)) return d.diagramBgImage;
      if (state.currentRecordId) {
        const cached = readDiagramBgImageFromLocalCache(state.currentRecordId);
        if (cached && /^data:image\//i.test(cached)) return cached;
      }
    }
    if (d.includeDiagramPage2) {
      const refreshed = refreshAutoDiagramBgIfNeeded(d, effBranch);
      if (refreshed && /^data:image\//i.test(refreshed)) return refreshed;
    }
    if (d.diagramBgImage && /^data:image\//i.test(d.diagramBgImage)) {
      return d.diagramBgImage;
    }
    if (state.currentRecordId) {
      const cached = readDiagramBgImageFromLocalCache(state.currentRecordId);
      if (cached && /^data:image\//i.test(cached)) return cached;
    }
    if (d.includeDiagramPage2) {
      return generateScadaOutageDiagramDataUrl(d, { branch: effBranch });
    }
    return '';
  }

  function buildLandscapeDiagramA4SheetHtml(formObj, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const effBranch = normalizeBranchName(opts.branch) || getActiveBranch();
    const d = normalizeFormPayload(formObj || state.form, effBranch);
    const sheetIdAttr = opts.sheetId ? ` id="${escapeHtml(opts.sheetId)}"` : '';
    const bgSrc = resolveEffectiveDiagramBgImage(d, effBranch);
    const svgOverlay = buildDiagramAnnotationsSvgOverlay(d.diagramAnnotations, 1067, 636);
    const feeders = (d.feeders || []).filter((f) => Boolean(formatOutageAreaLine(f)));
    const customFooter = String(d.diagramFooterOverride || '').trim();

    const legendRowsHtml = customFooter
      ? customFooter
          .split(/\r?\n/)
          .filter(Boolean)
          .map((ln, idx) => {
            const barCol = idx === 0 ? '#000000' : '#dc2626';
            return `<div style="display:flex;align-items:center;gap:10px;font-size:15.5px;font-weight:600;line-height:1.35;">
              <span style="min-width:74px;font-weight:700;">${idx === 0 ? 'พื้นที่ไฟดับ' : ''}</span>
              <span style="display:inline-block;width:28px;height:7px;background:${barCol};flex-shrink:0;"></span>
              <span style="word-break:break-word;">${escapeHtml(ln)}</span>
            </div>`;
          })
          .join('')
      : (feeders.length ? feeders : [{ voltagePrefix: '', feederName: '-', fromTo: '' }])
          .map((f, idx) => {
            const barCol = getFeederOutageLegendColor(f, idx);
            return `<div style="display:flex;align-items:center;gap:10px;font-size:15.5px;font-weight:600;line-height:1.35;">
              <span style="min-width:74px;font-weight:700;">${idx === 0 ? 'พื้นที่ไฟดับ' : ''}</span>
              <span style="display:inline-block;width:28px;height:7px;background:${barCol};flex-shrink:0;"></span>
              <span style="word-break:break-word;">${escapeHtml(formatOutageAreaLine(f) || '-')}</span>
            </div>`;
          })
          .join('');

    return `
      <div${sheetIdAttr} class="pea-or-a4-landscape-sheet" data-or-page="2-landscape">
        <div style="position:relative;width:1067px;height:636px;border:1.4px solid #cbd5e1;background:#ffffff;overflow:hidden;">
          ${
            bgSrc
              ? `<img src="${escapeHtml(bgSrc)}" alt="ผังสกาด้าจำลองจุดไฟดับ" style="width:100%;height:100%;object-fit:contain;display:block;">`
              : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:15px;">ยังไม่ได้จับภาพผังสกาด้าจำลอง</div>`
          }
          ${svgOverlay}
        </div>
        <div style="margin-top:10px;padding:8px 14px;border:1.3px solid #334155;min-height:96px;display:flex;flex-direction:column;justify-content:center;gap:4px;">
          ${legendRowsHtml}
        </div>
      </div>
    `;
  }

  // ================= Native High-DPI Canvas 2D Renderers (100% Mobile-Safe, Zero Baseline Drop) =================
  function loadImageForCanvasOr(srcUrl, timeoutMs) {
    if (!srcUrl || typeof root.Image !== 'function') return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new root.Image();
      const timer = safeSetTimeout(() => resolve(null), timeoutMs || 1800);
      img.onload = () => {
        safeClearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        safeClearTimeout(timer);
        resolve(null);
      };
      img.src = srcUrl;
    });
  }

  function wrapCanvasTextSmartOr(ctx, text, maxW) {
    const raw = String(text ?? '');
    if (!raw.trim()) return [''];
    const paragraphs = raw.split(/\r?\n/);
    const lines = [];
    const safeMaxW = Math.max(18, maxW);

    paragraphs.forEach((para) => {
      const clean = para.trim();
      if (!clean) {
        lines.push('');
        return;
      }
      // Split into natural tokens around spaces and Thai connectors like " ถึง " while keeping delimiters
      const tokens = clean.split(/(\s+)/).filter((t) => t.length > 0);
      let cur = '';

      const pushBrokenLongWord = (word) => {
        let chunk = '';
        for (const ch of Array.from(word)) {
          const test = chunk + ch;
          if (chunk && ctx.measureText(test).width > safeMaxW) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = test;
          }
        }
        return chunk;
      };

      tokens.forEach((tok) => {
        const candidate = cur + tok;
        if (ctx.measureText(candidate).width <= safeMaxW) {
          cur = candidate;
        } else if (!cur.trim()) {
          cur = pushBrokenLongWord(tok.trim());
        } else {
          lines.push(cur.trimEnd());
          const trimmedTok = tok.trimStart();
          if (!trimmedTok) {
            cur = '';
          } else if (ctx.measureText(trimmedTok).width > safeMaxW) {
            cur = pushBrokenLongWord(trimmedTok);
          } else {
            cur = trimmedTok;
          }
        }
      });
      if (cur) lines.push(cur.trimEnd());
    });

    return lines.length ? lines : [''];
  }

  function drawDottedBaselineOr(ctx, x1, x2, y) {
    if (x2 <= x1 + 2) return;
    ctx.save();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.95;
    ctx.setLineDash([1.6, 2.4]);
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawFittedFieldOnDotsOr(ctx, val, x1, x2, baseY, opts) {
    const o = opts || {};
    drawDottedBaselineOr(ctx, x1, x2, baseY);
    const txt = String(val ?? '').trim();
    if (!txt) return;
    const availW = Math.max(12, x2 - x1 - 6);
    const baseSize = o.fontSize || 12.4;
    const weight = o.fontWeight || 500;
    const fontFam = o.fontFamily || "'Sarabun', sans-serif";
    let sz = baseSize;
    ctx.save();
    ctx.font = `${weight} ${sz}px ${fontFam}`;
    while (sz > 9.2 && ctx.measureText(txt).width > availW) {
      sz = Number((sz - 0.4).toFixed(1));
      ctx.font = `${weight} ${sz}px ${fontFam}`;
    }
    ctx.fillStyle = o.color || '#000000';
    ctx.textBaseline = 'alphabetic';
    if (o.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(txt, (x1 + x2) / 2, baseY - 2.6, availW + 2);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(txt, x1 + 3, baseY - 2.6, availW + 2);
    }
    ctx.restore();
  }

  function drawVectorCheckboxOr(ctx, x, y, size, checked) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x, y, size, size);
    if (checked) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x + size * 0.2, y + size * 0.54);
      ctx.lineTo(x + size * 0.43, y + size * 0.78);
      ctx.lineTo(x + size * 0.82, y + size * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  async function renderOfficialPage1Canvas2D(formObj, highlightMode) {
    await ensureLocalSarabunFontsReadyOr();
    const logoUrl = await ensureLogoDataUrlReady();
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
    const hlRed = highlightMode ? '#dc2626' : '#000000';
    const feeders = d.feeders && d.feeders.length > 0
      ? d.feeders
      : [{ id: 'f0', voltagePrefix: '', feederName: '', fromTo: '', pinIds: [] }];
    const nRows = feeders.length;
    const isDense = nRows >= 7;
    const isUltra = nRows >= 5;
    const isCompact = nRows >= 3 && !isUltra;

    const L = 42;
    const R = W - 40; // 754
    const CW = R - L; // 712
    const fsBase = isDense ? 10.6 : isUltra ? 11.4 : isCompact ? 12.0 : 12.5;
    const rowGap = isDense ? 15.2 : isUltra ? 17.5 : isCompact ? 19.5 : 21;

    // Preload images (Logo + Signatures)
    const [logoImg, mgrSigImg, footerSigImg] = await Promise.all([
      loadImageForCanvasOr(logoUrl, 1400),
      d.managerSig ? loadImageForCanvasOr(d.managerSig, 1200) : Promise.resolve(null),
      d.footerMiniSig ? loadImageForCanvasOr(d.footerMiniSig, 1200) : Promise.resolve(null)
    ]);

    // 1. Header Logo & Title
    let curY = isDense ? 13 : isUltra ? 16 : 20;
    const logoMaxH = isDense ? 42 : isUltra ? 50 : isCompact ? 58 : 66;
    if (logoImg) {
      const nw = logoImg.naturalWidth || 260;
      const nh = logoImg.naturalHeight || 135;
      const ratio = Math.min(138 / nw, logoMaxH / nh);
      ctx.drawImage(logoImg, L, curY, Math.round(nw * ratio), Math.round(nh * ratio));
    }
    ctx.fillStyle = '#000000';
    ctx.font = `700 ${isDense ? 16.8 : 17.8}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('วิทยุขอดับไฟ', W / 2, curY + logoMaxH - 6);
    ctx.textAlign = 'left';

    curY += logoMaxH + (isDense ? 13 : isUltra ? 16 : 20);

    // 2. Two-column Receiver/Sender Header Grid
    const splitX = L + Math.round(CW * 0.585); // ~458
    const hdrTopY = curY - 13;

    const drawLabelAndReturnEndX = (txt, x, y, weight) => {
      ctx.fillStyle = '#000000';
      ctx.font = `${weight || 400} ${fsBase}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(txt, x, y);
      return x + ctx.measureText(txt).width + 3;
    };

    // Row 1 Left & Right
    let lx = drawLabelAndReturnEndX('ชื่อผู้รับ.....', L, curY);
    const posLbl1 = 'ตำแหน่ง .....';
    ctx.font = `400 ${fsBase}px ${FONT}`;
    const posLbl1W = ctx.measureText(posLbl1).width;
    const posBox1Start = splitX - 10 - 96;
    const posLbl1X = posBox1Start - posLbl1W - 3;
    drawFittedFieldOnDotsOr(ctx, d.receiverName, lx, posLbl1X - 4, curY, { color: hlRed, fontSize: fsBase, fontWeight: 600, fontFamily: FONT });
    drawLabelAndReturnEndX(posLbl1, posLbl1X, curY);
    drawFittedFieldOnDotsOr(ctx, d.receiverPos, posBox1Start, splitX - 10, curY, { color: hlRed, fontSize: fsBase, fontWeight: 600, fontFamily: FONT });

    let rx = drawLabelAndReturnEndX('วันที่รับ', splitX + 10, curY);
    const rByLblW = ctx.measureText('ผู้รับ').width;
    const rByBoxStart = R - 82;
    const rByLblX = rByBoxStart - rByLblW - 4;
    drawFittedFieldOnDotsOr(ctx, d.recvLogDate, rx, rByLblX - 4, curY, { fontSize: fsBase, fontFamily: FONT });
    drawLabelAndReturnEndX('ผู้รับ', rByLblX, curY);
    drawFittedFieldOnDotsOr(ctx, d.recvLogBy, rByBoxStart, R, curY, { fontSize: fsBase, fontFamily: FONT });

    // Row 2 Left & Right
    curY += rowGap;
    lx = drawLabelAndReturnEndX('ชื่อผู้ส่ง.....', L, curY);
    const posLbl2 = 'ตำแหน่ง...';
    const posLbl2W = ctx.measureText(posLbl2).width;
    const posBox2Start = splitX - 10 - 96;
    const posLbl2X = posBox2Start - posLbl2W - 3;
    drawFittedFieldOnDotsOr(ctx, d.senderName, lx, posLbl2X - 4, curY, { fontSize: fsBase, fontFamily: FONT });
    drawLabelAndReturnEndX(posLbl2, posLbl2X, curY);
    drawFittedFieldOnDotsOr(ctx, d.senderPos, posBox2Start, splitX - 10, curY, { fontSize: fsBase, fontFamily: FONT });

    rx = drawLabelAndReturnEndX('วันที่ส่ง', splitX + 10, curY);
    const sByLblW = ctx.measureText('ผู้ส่ง').width;
    const sByBoxStart = R - 82;
    const sByLblX = sByBoxStart - sByLblW - 4;
    drawFittedFieldOnDotsOr(ctx, d.sendLogDate, rx, sByLblX - 4, curY, { fontSize: fsBase, fontFamily: FONT });
    drawLabelAndReturnEndX('ผู้ส่ง', sByLblX, curY);
    drawFittedFieldOnDotsOr(ctx, d.sendLogBy, sByBoxStart, R, curY, { fontSize: fsBase, fontFamily: FONT });

    // Row 3 Left (วันที่)
    curY += rowGap;
    lx = drawLabelAndReturnEndX('วันที่', L, curY);
    drawFittedFieldOnDotsOr(ctx, d.docDateText, lx + 2, lx + 185, curY, { color: hlRed, fontSize: fsBase, fontWeight: 600, fontFamily: FONT });

    const hdrBottomY = curY + 7;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(splitX, hdrTopY);
    ctx.lineTo(splitX, hdrBottomY);
    ctx.stroke();

    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(L, hdrBottomY);
    ctx.lineTo(R, hdrBottomY);
    ctx.stroke();

    // 3. Intro Lines (เลขที่ / ด้วยการไฟฟ้า... / ตามแผนผังสังเขปแนบ...)
    curY = hdrBottomY + rowGap - 1;
    lx = drawLabelAndReturnEndX('เลขที่', L, curY);
    drawFittedFieldOnDotsOr(ctx, d.docNumber, lx + 2, lx + 132, curY, { fontSize: fsBase, fontFamily: FONT });

    curY += rowGap;
    lx = drawLabelAndReturnEndX('ด้วยการไฟฟ้า', L + 42, curY);
    const branchBoxEnd = lx + 92;
    drawFittedFieldOnDotsOr(ctx, d.peaBranch, lx, branchBoxEnd, curY, { align: 'center', fontSize: fsBase, fontFamily: FONT });
    const midIntroEnd = drawLabelAndReturnEndX('จะขอดับไฟเพื่อปฏิบัติงานในระบบจำหน่ายแรงสูงสถานีไฟฟ้า', branchBoxEnd + 5, curY);
    drawFittedFieldOnDotsOr(ctx, d.substation, midIntroEnd, Math.min(R, midIntroEnd + 138), curY, {
      align: 'center',
      color: hlRed,
      fontWeight: 600,
      fontSize: fsBase,
      fontFamily: FONT
    });

    curY += rowGap;
    lx = drawLabelAndReturnEndX('ตามแผนผังสังเขปแนบ จำนวน', L, curY);
    drawFittedFieldOnDotsOr(ctx, d.mapSheets, lx + 2, lx + 56, curY, {
      align: 'center',
      color: hlRed,
      fontWeight: 600,
      fontSize: fsBase,
      fontFamily: FONT
    });
    drawLabelAndReturnEndX('แผ่น ดังนี้', lx + 62, curY);

    // 4. Main 8-Column Official Table
    const tblTopY = curY + 8;
    const colWidths = [
      Math.round(CW * 0.06),  // 0: ลำดับ
      Math.round(CW * 0.12),  // 1: ฟีดเดอร์
      Math.round(CW * 0.16),  // 2: ว.ด.ป.
      Math.round(CW * 0.075), // 3: ตั้งแต่
      Math.round(CW * 0.075), // 4: ถึง
      Math.round(CW * 0.18),  // 5: ลักษณะงาน...
      Math.round(CW * 0.24)   // 6: ขอดับไฟจาก-ถึง...
    ];
    colWidths.push(CW - colWidths.reduce((a, b) => a + b, 0)); // 7: ผู้ควบคุม
    const colX = [L];
    for (let i = 0; i < colWidths.length; i++) colX.push(colX[i] + colWidths[i]);

    const thH1 = isDense ? 18 : isUltra ? 20 : 22;
    const thH2 = isDense ? 18 : isUltra ? 20 : 22;
    const thTotalH = thH1 + thH2;

    const drawCenteredMultiLine = (linesArr, cx, topY, boxH, lineH, fontStr, colorStr, maxWOpt) => {
      ctx.save();
      ctx.font = fontStr;
      ctx.fillStyle = colorStr || '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxFitLines = Math.max(1, Math.floor((boxH - 2) / Math.max(8, lineH)));
      let safeLines = Array.isArray(linesArr) ? linesArr.slice() : [''];
      if (safeLines.length > maxFitLines) {
        safeLines = safeLines
          .slice(0, maxFitLines - 1)
          .concat([safeLines.slice(maxFitLines - 1).join(' ')]);
      }
      const totalTextH = safeLines.length * lineH;
      let startMidY = topY + (boxH - totalTextH) / 2 + lineH / 2;
      safeLines.forEach((ln) => {
        if (maxWOpt && maxWOpt > 10) {
          ctx.fillText(ln, cx, startMidY, maxWOpt);
        } else {
          ctx.fillText(ln, cx, startMidY);
        }
        startMidY += lineH;
      });
      ctx.restore();
    };

    const thFont = `600 ${isDense ? 10.4 : isUltra ? 11.0 : 11.6}px ${FONT}`;
    // Table Header Borders
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.2;
    [0, 1, 2, 5, 6, 7].forEach((ci) => {
      ctx.strokeRect(colX[ci], tblTopY, colWidths[ci], thTotalH);
    });
    // เวลา spanned header (cols 3..4)
    ctx.strokeRect(colX[3], tblTopY, colWidths[3] + colWidths[4], thH1);
    ctx.strokeRect(colX[3], tblTopY + thH1, colWidths[3], thH2);
    ctx.strokeRect(colX[4], tblTopY + thH1, colWidths[4], thH2);

    drawCenteredMultiLine(['ลำดับ'], colX[0] + colWidths[0] / 2, tblTopY, thTotalH, 13, thFont);
    drawCenteredMultiLine(['ฟีดเดอร์'], colX[1] + colWidths[1] / 2, tblTopY, thTotalH, 13, thFont);
    drawCenteredMultiLine(['ว.ด.ป.'], colX[2] + colWidths[2] / 2, tblTopY, thTotalH, 13, thFont);
    drawCenteredMultiLine(['เวลา'], colX[3] + (colWidths[3] + colWidths[4]) / 2, tblTopY, thH1, 12, thFont);
    drawCenteredMultiLine(['ตั้งแต่'], colX[3] + colWidths[3] / 2, tblTopY + thH1, thH2, 12, thFont);
    drawCenteredMultiLine(['ถึง'], colX[4] + colWidths[4] / 2, tblTopY + thH1, thH2, 12, thFont);
    drawCenteredMultiLine(['ลักษณะงานที่ปฏิบัติ,', 'ปริมาณงานและ', 'สถานที่'], colX[5] + colWidths[5] / 2, tblTopY, thTotalH, isDense ? 11.5 : 13.2, thFont);
    drawCenteredMultiLine(['ขอดับไฟจาก-ถึง', '(รหัสอุปกรณ์หรือ', 'สถานที่ปลด DDE)'], colX[6] + colWidths[6] / 2, tblTopY, thTotalH, isDense ? 11.5 : 13.2, thFont);
    drawCenteredMultiLine(['ผู้ควบคุม'], colX[7] + colWidths[7] / 2, tblTopY, thTotalH, 13, thFont);

    // Measure body row heights dynamically so long device codes NEVER clip or touch cell lines
    let cellFs = isDense ? 9.8 : isUltra ? 10.6 : isCompact ? 11.2 : 11.6;
    let detailFs = isDense ? 9.4 : isUltra ? 10.2 : 11.0;
    let cellLineH = isDense ? 11.6 : isUltra ? 13.2 : 14.4;
    const padV = isDense ? 4 : isUltra ? 6 : 8;

    ctx.font = `600 ${detailFs}px ${FONT}`;
    const perRowDetailLines = feeders.map((f) => wrapCanvasTextSmartOr(ctx, f.fromTo, colWidths[6] - 10));
    ctx.font = `700 ${cellFs}px ${FONT}`;
    const perRowFeederLines = feeders.map((f) => wrapCanvasTextSmartOr(ctx, f.feederName, colWidths[1] - 8));

    ctx.font = `600 ${cellFs}px ${FONT}`;
    const dateLines = wrapCanvasTextSmartOr(ctx, d.outageDateText, colWidths[2] - 10);
    const workLines = wrapCanvasTextSmartOr(ctx, d.workDesc, colWidths[5] - 10);
    const ctrlLines = wrapCanvasTextSmartOr(ctx, d.controller, colWidths[7] - 8);

    const rowHeights = feeders.map((_, idx) => {
      const nLines = Math.max(1, perRowDetailLines[idx].length, perRowFeederLines[idx].length);
      return Math.max(isDense ? 20 : isUltra ? 24 : 30, nLines * cellLineH + padV * 2);
    });

    const minMergedBodyH = Math.max(
      isDense ? 64 : 72,
      Math.max(dateLines.length, workLines.length, ctrlLines.length) * cellLineH + padV * 2
    );
    let totalBodyH = rowHeights.reduce((a, b) => a + b, 0);
    if (totalBodyH < minMergedBodyH) {
      const extraEach = (minMergedBodyH - totalBodyH) / rowHeights.length;
      for (let i = 0; i < rowHeights.length; i++) rowHeights[i] += extraEach;
      totalBodyH = minMergedBodyH;
    }

    // Cap table body height if huge so bottom sections never fall off Page 1, scaling cell font proportionally
    const maxAllowedBodyH = isDense ? 226 : isUltra ? 250 : 285;
    if (totalBodyH > maxAllowedBodyH) {
      const ratioH = maxAllowedBodyH / totalBodyH;
      const fontScale = Math.max(0.76, ratioH);
      cellFs = Number((cellFs * fontScale).toFixed(1));
      detailFs = Number((detailFs * fontScale).toFixed(1));
      cellLineH = Number((cellLineH * fontScale).toFixed(1));
      for (let i = 0; i < rowHeights.length; i++) rowHeights[i] = Math.max(18, rowHeights[i] * ratioH);
      totalBodyH = rowHeights.reduce((a, b) => a + b, 0);
    }

    const bodyTopY = tblTopY + thTotalH;
    let rY = bodyTopY;
    feeders.forEach((_, idx) => {
      const rh = rowHeights[idx];
      const theme = getSeqTheme(idx);
      const seqCol = highlightMode ? theme.hex : '#000000';

      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.15;
      ctx.strokeRect(colX[0], rY, colWidths[0], rh);
      ctx.strokeRect(colX[1], rY, colWidths[1], rh);
      ctx.strokeRect(colX[6], rY, colWidths[6], rh);

      drawCenteredMultiLine([String(idx + 1)], colX[0] + colWidths[0] / 2, rY, rh, cellLineH, `700 ${cellFs}px ${FONT}`, seqCol, colWidths[0] - 4);
      drawCenteredMultiLine(perRowFeederLines[idx], colX[1] + colWidths[1] / 2, rY, rh, cellLineH, `700 ${cellFs}px ${FONT}`, seqCol, colWidths[1] - 6);
      drawCenteredMultiLine(perRowDetailLines[idx], colX[6] + colWidths[6] / 2, rY, rh, cellLineH, `600 ${detailFs}px ${FONT}`, seqCol, colWidths[6] - 8);
      rY += rh;
    });

    // Merged spans across all rows: cols 2, 3, 4, 5, 7
    [2, 3, 4, 5, 7].forEach((ci) => {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.15;
      ctx.strokeRect(colX[ci], bodyTopY, colWidths[ci], totalBodyH);
    });
    drawCenteredMultiLine(dateLines, colX[2] + colWidths[2] / 2, bodyTopY, totalBodyH, cellLineH, `600 ${cellFs}px ${FONT}`, hlRed, colWidths[2] - 8);
    drawCenteredMultiLine([String(d.timeStart || '')], colX[3] + colWidths[3] / 2, bodyTopY, totalBodyH, cellLineH, `600 ${cellFs}px ${FONT}`, hlRed, colWidths[3] - 4);
    drawCenteredMultiLine([String(d.timeEnd || '')], colX[4] + colWidths[4] / 2, bodyTopY, totalBodyH, cellLineH, `600 ${cellFs}px ${FONT}`, hlRed, colWidths[4] - 4);
    drawCenteredMultiLine(workLines, colX[5] + colWidths[5] / 2, bodyTopY, totalBodyH, cellLineH, `600 ${cellFs}px ${FONT}`, hlRed, colWidths[5] - 8);
    drawCenteredMultiLine(ctrlLines, colX[7] + colWidths[7] / 2, bodyTopY, totalBodyH, cellLineH, `600 ${cellFs}px ${FONT}`, hlRed, colWidths[7] - 6);

    // Outer table crisp frame
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(L, tblTopY, CW, thTotalH + totalBodyH);

    curY = bodyTopY + totalBodyH + (isDense ? 12 : isUltra ? 15 : 19);

    // 5. Coordinator & บริเวณไฟดับ
    const coordSplitX = L + Math.round(CW * 0.66);
    lx = drawLabelAndReturnEndX('ผู้ประสานงานการดับไฟ ชื่อ.', L, curY);
    drawFittedFieldOnDotsOr(ctx, d.coordinatorName, lx + 2, coordSplitX - 10, curY, {
      color: hlRed,
      fontWeight: 600,
      fontSize: fsBase,
      fontFamily: FONT
    });
    rx = drawLabelAndReturnEndX('ตำแหน่ง', coordSplitX, curY);
    drawFittedFieldOnDotsOr(ctx, d.coordinatorPos, rx + 2, R, curY, {
      color: hlRed,
      fontWeight: 600,
      fontSize: fsBase,
      fontFamily: FONT
    });

    curY += rowGap;
    const areaLblRightX = L + 112;
    const areaAvailW = R - areaLblRightX - 6;
    ctx.fillStyle = '#000000';
    ctx.font = `700 ${fsBase}px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('บริเวณไฟดับ', areaLblRightX - 8, curY);
    ctx.textAlign = 'left';

    const areaFs = isDense ? 9.6 : isUltra ? 10.6 : 11.4;
    const areaStep = isDense ? 13.0 : isUltra ? 15.5 : 17.5;
    const maxAreaLinesPerFeeder = isDense ? 2 : 3;
    ctx.font = `600 ${areaFs}px ${FONT}`;
    feeders.forEach((f, idx) => {
      const lineStr = formatOutageAreaLine(f);
      const seqCol = highlightMode ? getSeqTheme(idx).hex : '#000000';
      let wrappedArea = wrapCanvasTextSmartOr(ctx, lineStr, areaAvailW);
      if (wrappedArea.length > maxAreaLinesPerFeeder) {
        wrappedArea = wrappedArea
          .slice(0, maxAreaLinesPerFeeder - 1)
          .concat([wrappedArea.slice(maxAreaLinesPerFeeder - 1).join(' ')]);
      }
      wrappedArea.forEach((wLn, wIdx) => {
        if (idx > 0 || wIdx > 0) curY += areaStep;
        drawDottedBaselineOr(ctx, areaLblRightX, R, curY + 2);
        ctx.fillStyle = seqCol;
        ctx.font = `600 ${areaFs}px ${FONT}`;
        ctx.fillText(wLn, areaLblRightX + 3, curY - 1, areaAvailW);
      });
      if (!wrappedArea.length && idx > 0) {
        curY += areaStep;
        drawDottedBaselineOr(ctx, areaLblRightX, R, curY + 2);
      }
    });

    // 6. e-Respond / ปลด DDE / แจ้ง กฟผ. / ลายเซ็น ผจก.กฟส.
    curY += rowGap + (isDense ? 0 : 2);
    const sec6TopY = curY;
    const leftIndent = L + 30;
    lx = drawLabelAndReturnEndX('หมายเลข e-Respond', leftIndent, curY);
    drawFittedFieldOnDotsOr(ctx, d.eRespondNo, lx + 2, lx + 138, curY, { fontSize: fsBase, fontFamily: FONT });

    curY += rowGap;
    lx = drawLabelAndReturnEndX('ปลด DDE โดย', leftIndent, curY);
    drawVectorCheckboxOr(ctx, lx + 4, curY - 12, 14, d.ddeHotline);
    lx = drawLabelAndReturnEndX('วิธีฮอทไลน์', lx + 23, curY);
    drawVectorCheckboxOr(ctx, lx + 14, curY - 12, 14, d.ddeDead);
    drawLabelAndReturnEndX('ดับไฟปลด', lx + 33, curY);

    curY += rowGap;
    ctx.fillStyle = hlRed;
    ctx.font = `600 ${fsBase}px ${FONT}`;
    const egatTxt = d.egatLabel || 'แจ้ง กฟผ.ดับไฟ';
    ctx.fillText(egatTxt, leftIndent, curY);
    const egatEnd = leftIndent + ctx.measureText(egatTxt).width + 8;
    drawVectorCheckboxOr(ctx, egatEnd, curY - 12, 14, d.egatNotify);

    curY += rowGap;
    drawLabelAndReturnEndX(`ประกาศดับไฟบน web : ${d.webNotice || 'www.pea.co.th'}`, leftIndent, curY);

    // Right signature block (ผจก.กฟส.) with Electronic Signature above dotted line
    const sigCenterX = L + Math.round(CW * 0.79);
    const sigLineY = sec6TopY + rowGap * 1.65;
    if (mgrSigImg) {
      const nw = mgrSigImg.naturalWidth || 240;
      const nh = mgrSigImg.naturalHeight || 80;
      const ratio = Math.min(175 / nw, (isDense ? 40 : 48) / nh);
      const dw = Math.round(nw * ratio);
      const dh = Math.round(nh * ratio);
      ctx.drawImage(mgrSigImg, Math.round(sigCenterX - dw / 2), Math.round(sigLineY - dh - 3), dw, dh);
    }
    const signerDisp = d.signerName || d.senderName || '';
    const signerPosDisp = d.signerPos || d.senderPos || '';
    ctx.fillStyle = '#000000';
    ctx.font = `400 ${fsBase}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('.......................................................', sigCenterX, sigLineY);
    ctx.fillText(`(${signerDisp})`, sigCenterX, sigLineY + rowGap - 2);
    ctx.fillText(signerPosDisp, sigCenterX, sigLineY + (rowGap - 2) * 2);
    ctx.textAlign = 'left';

    // 7. สำหรับแผนกควบคุมการจ่ายไฟ (ผคฟ.) กฟก.2 (dynamically fitted to remaining vertical space on Page 1)
    curY = Math.max(curY, sigLineY + (rowGap - 2) * 2) + (isDense ? 11 : isUltra ? 16 : 20);
    const availForSec78 = Math.max(210, (H - 20) - curY);
    const targetSec7Gap = isDense ? 14.2 : isUltra ? 16.5 : 18.5;
    const sec7Gap = Math.min(targetSec7Gap, Math.max(11.4, Number((availForSec78 / 19.6).toFixed(2))));
    const sec7Fs = sec7Gap < 14.5 ? Math.max(9.6, Number((sec7Gap * 0.72).toFixed(1))) : (isUltra ? 11.2 : 11.9);

    ctx.fillStyle = '#000000';
    ctx.font = `700 ${sec7Fs}px ${FONT}`;
    const sec7Hdr = 'สำหรับแผนกควบคุมการจ่ายไฟ (ผคฟ.) กฟก.2';
    ctx.fillText(sec7Hdr, L, curY);
    const sec7HdrW = ctx.measureText(sec7Hdr).width;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(L, curY + 2); ctx.lineTo(L + sec7HdrW, curY + 2); ctx.stroke();

    curY += sec7Gap;
    ctx.font = `400 ${sec7Fs}px ${FONT}`;
    ctx.fillText(`เรียน ${d.dispatchTo || 'อก.ปบ.(ก.2)'}`, L + 26, curY);

    curY += sec7Gap;
    ctx.fillText('ผคฟ.พิจารณาแล้วเห็นควร', L + 54, curY);

    const drawSwitchingPair = (itemVal, fdVal, fromVal, toVal, dtVal, tsVal, teVal, ordVal) => {
      curY += sec7Gap;
      ctx.font = `400 ${sec7Fs}px ${FONT}`;
      let sx = L + 26;
      ctx.fillStyle = '#000000';
      const p1 = '.../...อนุมัติให้ดับไฟตามคำขอข้อ';
      ctx.fillText(p1, sx, curY);
      sx += ctx.measureText(p1).width + 3;
      drawFittedFieldOnDotsOr(ctx, itemVal, sx, sx + 50, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 54;
      ctx.fillText('ฟีดเดอร์', sx, curY);
      sx += ctx.measureText('ฟีดเดอร์').width + 3;
      drawFittedFieldOnDotsOr(ctx, fdVal, sx, sx + 68, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 72;
      ctx.fillText('จาก', sx, curY);
      sx += ctx.measureText('จาก').width + 3;
      drawFittedFieldOnDotsOr(ctx, fromVal, sx, sx + 86, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 90;
      ctx.fillText('ถึง', sx, curY);
      sx += ctx.measureText('ถึง').width + 3;
      drawFittedFieldOnDotsOr(ctx, toVal, sx, R, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });

      curY += sec7Gap;
      sx = L + 38;
      ctx.fillText('ในวันที่', sx, curY);
      sx += ctx.measureText('ในวันที่').width + 3;
      drawFittedFieldOnDotsOr(ctx, dtVal, sx, sx + 66, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 70;
      ctx.fillText('ตั้งแต่เวลา', sx, curY);
      sx += ctx.measureText('ตั้งแต่เวลา').width + 3;
      drawFittedFieldOnDotsOr(ctx, tsVal, sx, sx + 52, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 56;
      ctx.fillText('น. ถึง', sx, curY);
      sx += ctx.measureText('น. ถึง').width + 3;
      drawFittedFieldOnDotsOr(ctx, teVal, sx, sx + 52, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
      sx += 56;
      const ordLbl = 'น. ตามใบสั่งทำสวิชชิ่งเลขที่';
      ctx.fillText(ordLbl, sx, curY);
      sx += ctx.measureText(ordLbl).width + 3;
      drawFittedFieldOnDotsOr(ctx, ordVal, sx, R, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
    };

    drawSwitchingPair(d.sw1Item, d.sw1Feeder, d.sw1From, d.sw1To, d.sw1Date, d.sw1TimeStart, d.sw1TimeEnd, d.sw1OrderNo);
    drawSwitchingPair(d.sw2Item, d.sw2Feeder, d.sw2From, d.sw2To, d.sw2Date, d.sw2TimeStart, d.sw2TimeEnd, d.sw2OrderNo);

    curY += sec7Gap;
    let cx = L + 38;
    ctx.font = `400 ${sec7Fs}px ${FONT}`;
    ctx.fillStyle = '#000000';
    const stfLbl = 'พนักงานศูนย์ฯ นาย';
    ctx.fillText(stfLbl, cx, curY);
    cx += ctx.measureText(stfLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.centerStaff, cx, cx + 195, curY, { fontSize: sec7Fs, fontFamily: FONT });
    cx += 200;
    const cwLbl = 'ประสานงานการขอดับไฟกับ';
    ctx.fillText(cwLbl, cx, curY);
    cx += ctx.measureText(cwLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.centerCoordWith, cx, R, curY, { fontSize: sec7Fs, fontFamily: FONT });

    curY += sec7Gap;
    const cDateStartX = R - 265;
    ctx.fillText('วันที่', cDateStartX, curY);
    drawFittedFieldOnDotsOr(ctx, d.centerDate, cDateStartX + ctx.measureText('วันที่').width + 4, R - 18, curY, { fontSize: sec7Fs, fontFamily: FONT });

    curY += sec7Gap;
    ctx.fillText('จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ และลงนามในใบสั่งทำสวิชชิ่ง', L + 60, curY);

    // หผ.คฟ. Signature Block — หผ.คฟ. อยู่ตรงกลางช่องเซ็นชื่อ
    curY += sec7Gap + 4;
    ctx.textAlign = 'center';
    ctx.fillText('.......................................................', sigCenterX, curY);
    curY += sec7Gap - 1;
    ctx.fillText(`(${d.dispatchHeadName || '...................................................'})`, sigCenterX, curY);
    curY += sec7Gap - 1;
    ctx.fillText('หผ.คฟ.', sigCenterX, curY);
    ctx.textAlign = 'left';

    // 8. สำหรับผู้อนุมัติ & จฟ.7 - ร.29 + จุดเซ็นกำกับเล็กท้ายฟอร์ม (ไม่มีชื่อกำกับ)
    curY += sec7Gap;
    ctx.font = `700 ${sec7Fs}px ${FONT}`;
    const appHdr = 'สำหรับผู้อนุมัติ';
    ctx.fillText(appHdr, L + 14, curY);
    const appHdrW = ctx.measureText(appHdr).width;
    ctx.beginPath(); ctx.moveTo(L + 14, curY + 2); ctx.lineTo(L + 14 + appHdrW, curY + 2); ctx.stroke();

    curY += sec7Gap;
    ctx.font = `400 ${sec7Fs}px ${FONT}`;
    const refLbl = 'ที่ ก.2 กปบ.(คฟ.)(ศ.)/';
    ctx.fillText(refLbl, L + 14, curY);
    const refEnd = L + 14 + ctx.measureText(refLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.approveDocRef, refEnd, refEnd + 135, curY, { fontSize: sec7Fs, fontFamily: FONT });

    const rightCol8X = L + Math.round(CW * 0.61);
    const stpLbl = 'ขั้นตอนสวิชชิ่ง';
    ctx.fillText(stpLbl, rightCol8X, curY);
    const stpEnd = rightCol8X + ctx.measureText(stpLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.approveStepSheets, stpEnd, stpEnd + 44, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
    ctx.fillText('แผ่น', stpEnd + 49, curY);

    curY += sec7Gap;
    const toMgrLbl = 'เรียน ผจก.';
    ctx.fillText(toMgrLbl, L + 14, curY);
    const toMgrEnd = L + 14 + ctx.measureText(toMgrLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.approveToMgr, toMgrEnd, toMgrEnd + 165, curY, { fontSize: sec7Fs, fontFamily: FONT });

    const mapAttLbl = 'แผนผังแนบ';
    ctx.fillText(mapAttLbl, rightCol8X, curY);
    const mapAttEnd = rightCol8X + ctx.measureText(mapAttLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.approveMapSheets, mapAttEnd, mapAttEnd + 48, curY, { align: 'center', fontSize: sec7Fs, fontFamily: FONT });
    ctx.fillText('แผ่น', mapAttEnd + 53, curY);

    curY += sec7Gap;
    ctx.font = `700 ${sec7Fs + 0.5}px ${FONT}`;
    const okTxt = 'อนุมัติ';
    ctx.fillText(okTxt, L + 54, curY);
    ctx.beginPath(); ctx.moveTo(L + 54, curY + 2); ctx.lineTo(L + 54 + ctx.measureText(okTxt).width, curY + 2); ctx.stroke();

    curY += sec7Gap + 2;
    ctx.font = `400 ${sec7Fs}px ${FONT}`;
    const appSigCenterX = L + 175;
    ctx.textAlign = 'center';
    ctx.fillText('....................................................', appSigCenterX, curY);

    const copyLbl = 'สำเนาเรียน สฟฟ.';
    ctx.textAlign = 'left';
    const copyX = L + Math.round(CW * 0.53);
    ctx.fillText(copyLbl, copyX, curY + 6);
    const copyEnd = copyX + ctx.measureText(copyLbl).width + 3;
    drawFittedFieldOnDotsOr(ctx, d.approveCopySubstation, copyEnd, copyEnd + 115, curY + 6, { fontSize: sec7Fs, fontFamily: FONT });

    curY += sec7Gap - 1;
    ctx.textAlign = 'center';
    ctx.fillText(`(${d.approverName || '..................................................'})`, appSigCenterX, curY);
    ctx.textAlign = 'left';

    // Footer code จฟ.7 - ร.29 + จุดเซ็นกำกับเล็กต่อท้าย (เฉพาะลายเซ็น ไม่มีชื่อกำกับ)
    const footerY = Math.min(H - 18, curY + sec7Gap + 2);
    ctx.font = `500 11.5px ${FONT}`;
    ctx.fillStyle = '#000000';
    const formCodeTxt = 'จฟ.7 - ร.29';
    ctx.fillText(formCodeTxt, L, footerY);

    if (footerSigImg) {
      const codeEndX = L + ctx.measureText(formCodeTxt).width + 10;
      const nw = footerSigImg.naturalWidth || 160;
      const nh = footerSigImg.naturalHeight || 60;
      const ratio = Math.min(104 / nw, 31 / nh);
      const dw = Math.round(nw * ratio);
      const dh = Math.round(nh * ratio);
      ctx.drawImage(footerSigImg, codeEndX, Math.round(footerY - dh + 6), dw, dh);
    }

    return canvas;
  }

  async function renderOfficialLandscapePage2Canvas2D(formObj) {
    await ensureLocalSarabunFontsReadyOr();
    const d = normalizeFormPayload(formObj || state.form, getActiveBranch());
    const doc = root.document;
    const SCALE = 2;
    const W = 1123;
    const H = 794;
    const canvas = doc.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    const FONT = "'Sarabun', 'TH Sarabun New', sans-serif";
    const customFooter = String(d.diagramFooterOverride || '').trim();
    const legendEntries = customFooter
      ? customFooter.split(/\r?\n/).filter(Boolean).map((ln, idx) => ({
          color: idx === 0 ? '#000000' : '#dc2626',
          text: ln
        }))
      : (d.feeders || [])
          .map((f, idx) => ({
            color: getFeederOutageLegendColor(f, idx),
            text: formatOutageAreaLine(f)
          }))
          .filter((item) => Boolean(item.text));

    if (!legendEntries.length) {
      legendEntries.push({ color: '#000000', text: '-' });
    }

    const totalLegendRows = legendEntries.length;
    const extraLegendRows = Math.max(0, totalLegendRows - 5);
    const boxX = 28;
    const boxY = 22;
    const boxW = W - 56; // 1067
    const boxH = Math.max(516, 636 - extraLegendRows * 15);

    const bgSrc = resolveEffectiveDiagramBgImage(d) || generateScadaOutageDiagramDataUrl(d);
    const bgImg = await loadImageForCanvasOr(bgSrc, 2200);
    if (bgImg) {
      const nw = bgImg.naturalWidth || boxW;
      const nh = bgImg.naturalHeight || boxH;
      const ratio = Math.min(boxW / nw, boxH / nh);
      const dw = Math.round(nw * ratio);
      const dh = Math.round(nh * ratio);
      ctx.drawImage(bgImg, boxX + Math.round((boxW - dw) / 2), boxY + Math.round((boxH - dh) / 2), dw, dh);
    }

    // Draw user-added outage line / arrow / box / callout annotations
    drawDiagramAnnotationsOnCanvas2D(ctx, d.diagramAnnotations, boxX, boxY, boxW, boxH, FONT);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    // Bottom Outage Area Legend Footer Strip (renders ALL feeders cleanly without truncating at 4)
    const footY = boxY + boxH + 10;
    const footH = H - footY - 18;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(boxX, footY, boxW, footH);

    const availLegH = Math.max(60, footH - 12);
    const legLineH =
      totalLegendRows <= 2
        ? 25
        : totalLegendRows <= 4
          ? 20
          : Math.max(12.2, Math.min(17.5, Number((availLegH / totalLegendRows).toFixed(2))));
    const legFs =
      totalLegendRows <= 2
        ? 15.5
        : totalLegendRows <= 4
          ? 13.5
          : Math.max(9.6, Math.min(12.4, Number((legLineH * 0.74).toFixed(1))));
    const legMaxTextW = boxW - 146;
    let ly = footY + Math.max(14, (footH - totalLegendRows * legLineH) / 2 + legFs * 0.76);

    legendEntries.forEach((entry, idx) => {
      ctx.fillStyle = '#000000';
      ctx.font = `700 ${legFs}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if (idx === 0) {
        ctx.fillText('พื้นที่ไฟดับ', boxX + 14, ly);
      }
      const barX = boxX + 94;
      ctx.fillStyle = entry.color;
      ctx.fillRect(barX, ly - legFs * 0.58, 28, Math.max(4.5, Math.min(6.5, legFs * 0.44)));

      ctx.fillStyle = '#000000';
      ctx.font = `600 ${legFs}px ${FONT}`;
      const wrapped = wrapCanvasTextSmartOr(ctx, entry.text, legMaxTextW);
      if (wrapped.length > 1 && totalLegendRows <= 2) {
        ctx.fillText(wrapped[0] || '', barX + 38, ly, legMaxTextW);
        ly += legLineH - 3;
        ctx.fillText(wrapped.slice(1).join(' '), barX + 38, ly, legMaxTextW);
      } else {
        ctx.fillText(entry.text, barX + 38, ly, legMaxTextW);
      }
      ly += legLineH;
    });

    return canvas;
  }

  async function renderOutageRadioPdfBytes(formObj, highlightMode) {
    const d = normalizeFormPayload(formObj || state.form, getActiveBranch());
    const page1Canvas = await renderOfficialPage1Canvas2D(d, Boolean(highlightMode));
    const pdfPages = [
      {
        jpegDataUrl: page1Canvas.toDataURL('image/jpeg', 0.94),
        width: page1Canvas.width,
        height: page1Canvas.height,
        landscape: false
      }
    ];

    if (d.includeDiagramPage2) {
      const page2Canvas = await renderOfficialLandscapePage2Canvas2D(d);
      pdfPages.push({
        jpegDataUrl: page2Canvas.toDataURL('image/jpeg', 0.92),
        width: page2Canvas.width,
        height: page2Canvas.height,
        landscape: true
      });
    }

    return encodeMixedOrientationA4Pdf14Bytes(pdfPages);
  }

  // Backward-compatible alias used by tests & external callers
  async function renderSinglePageA4PdfBytes(formObj, highlightMode) {
    return renderOutageRadioPdfBytes(formObj, highlightMode);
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
    const hasPage2 = Boolean(state.form?.includeDiagramPage2);
    showToast(
      hasPage2
        ? '⏳ กำลังสร้างไฟล์ PDF (แผ่นที่ 1 ร.29 + แผ่นที่ 2 ผังสกาด้าแนวนอน)...'
        : '⏳ กำลังสร้างไฟล์ PDF ขนาด A4 หน้าเดียวคมชัด...'
    );
    try {
      const useHighlight = modeKey === 'highlight';
      const pdfBytes = await renderOutageRadioPdfBytes(state.form, useHighlight);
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
    if (typeof state._printCleanupFn === 'function') {
      state._printCleanupFn();
    }
    closeExportPdfModal();
    const useHighlight = modeKey === 'highlight';
    let stage = doc.getElementById('peaOutageRadioPrintStage');
    if (!stage) {
      stage = doc.createElement('div');
      stage.id = 'peaOutageRadioPrintStage';
      doc.body.appendChild(stage);
    }
    const page1Html = buildOfficialA4SheetHtml(state.form, {
      highlight: useHighlight,
      interactiveSigs: false,
      sheetId: 'orIsolatedPrintSheet'
    });
    const page2Html = state.form?.includeDiagramPage2
      ? buildLandscapeDiagramA4SheetHtml(state.form, { sheetId: 'orIsolatedPrintSheet2' })
      : '';
    stage.innerHTML = page1Html + page2Html;
    doc.body.classList.add('pea-or-printing');

    let cleaned = false;
    let fallbackTimer = 0;
    let armFocusTimer = 0;
    let resumeTimer = 0;
    const mql = typeof root.matchMedia === 'function' ? root.matchMedia('print') : null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      state._printCleanupFn = null;
      safeClearTimeout(fallbackTimer);
      safeClearTimeout(armFocusTimer);
      safeClearTimeout(resumeTimer);
      doc.body.classList.remove('pea-or-printing');
      if (stage) stage.innerHTML = '';
      root.removeEventListener?.('afterprint', cleanup);
      root.removeEventListener?.('focus', onWindowResumeAfterDialog);
      doc.removeEventListener?.('visibilitychange', onVisibilityResumeAfterDialog);
      if (mql) {
        if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onMqlChange);
        else if (typeof mql.removeListener === 'function') mql.removeListener(onMqlChange);
      }
    };

    const onMqlChange = (ev) => {
      if (ev && ev.matches === false) {
        safeClearTimeout(resumeTimer);
        resumeTimer = safeSetTimeout(cleanup, 300);
      }
    };
    const onWindowResumeAfterDialog = () => {
      safeClearTimeout(resumeTimer);
      resumeTimer = safeSetTimeout(cleanup, 400);
    };
    const onVisibilityResumeAfterDialog = () => {
      if (doc.visibilityState === 'visible') {
        safeClearTimeout(resumeTimer);
        resumeTimer = safeSetTimeout(cleanup, 400);
      }
    };

    state._printCleanupFn = cleanup;
    root.addEventListener?.('afterprint', cleanup);
    if (mql) {
      if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onMqlChange);
      else if (typeof mql.addListener === 'function') mql.addListener(onMqlChange);
    }
    // Keep print stage alive throughout non-blocking iOS/Android mobile print preview dialogs
    fallbackTimer = safeSetTimeout(cleanup, 60000);

    safeSetTimeout(() => {
      armFocusTimer = safeSetTimeout(() => {
        if (cleaned) return;
        root.addEventListener?.('focus', onWindowResumeAfterDialog);
        doc.addEventListener?.('visibilitychange', onVisibilityResumeAfterDialog);
      }, 1600);
      try {
        if (typeof root.print === 'function') root.print();
      } catch (_e) {
        cleanup();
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
                <button type="button" id="orShareLineSignBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#06C755] hover:bg-[#05b04b] text-white shadow-sm transition whitespace-nowrap shrink-0">
                  💬 แชร์ลิงก์เข้า LINE เพื่อเซ็น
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
                    <input id="orInpCoordinatorName" data-or-field="coordinatorName" type="text" placeholder="" class="w-full px-3 py-2 text-sm rounded-lg border border-rose-300 focus:ring-2 focus:ring-rose-500 outline-none">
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

                <!-- Electronic Signatures & LINE Share Bar -->
                <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" data-or-open-sig="manager" id="orBtnSignManager" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-300 transition">
                      ✍️ เซ็นชื่อจุด ผจก.กฟส.
                    </button>
                    <button type="button" id="orBtnClearManagerSig" class="hidden px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200">
                      ลบลายเซ็น ผจก.
                    </button>
                    <button type="button" data-or-open-sig="footer" id="orBtnSignFooterMini" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition">
                      ✍️ เซ็นกำกับจุดเล็กท้าย จฟ.7 - ร.29 (แค่เซ็น ไม่มีชื่อกำกับ)
                    </button>
                    <button type="button" id="orBtnClearFooterSig" class="hidden px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200">
                      ลบลายเซ็นท้าย ร.29
                    </button>
                  </div>
                  <button type="button" id="orShareLineSignInlineBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#06C755] hover:bg-[#05b04b] text-white shadow-sm transition">
                    💬 แชร์ลิงก์เข้า LINE เพื่อเซ็นอิเล็กทรอนิกส์
                  </button>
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

            <!-- CATEGORY 2.5: PAGE 2 LANDSCAPE A4 SCADA OUTAGE DIAGRAM & LINE DRAWING STUDIO -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div class="bg-emerald-50/80 border-b border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="px-2 py-0.5 rounded bg-emerald-700 text-white text-[11px] font-bold">แผ่นที่ 2 (A4 แนวนอน)</span>
                  <h2 class="font-bold text-slate-900 text-sm">ผังสังเขปจุดไฟดับจากผังสกาด้าจำลอง &amp; วาดเส้นพื้นที่ดับไฟต่อท้าย ร.29</h2>
                </div>
                <label class="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer select-none">
                  <input id="orChkIncludeDiagramPage2" data-or-field="includeDiagramPage2" type="checkbox" class="w-4 h-4 rounded accent-purple-700">
                  <span>แนบแผ่นที่ 2 (A4 แนวนอน) ต่อท้ายไฟล์ PDF</span>
                </label>
              </div>
              <div class="p-4 space-y-3">
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" id="orGenScadaDiagramBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition">
                    ⚡ ดึงรูปจุดไฟดับจากผังสกาด้าจำลองเข้าแผ่นที่ 2
                  </button>
                  <button type="button" id="orSimAndCaptureScadaBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 transition">
                    🧪 เปิดผังสกาด้าจำลองเพื่อเลื่อนมุมแล้วจับภาพ
                  </button>
                  <button type="button" id="orOpenDiagramAnnotateBtn" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#742882] hover:bg-[#5e1f6a] text-white shadow-sm transition">
                    ✏️ ลากเส้นพื้นที่ดับไฟ / วางกล่องข้อความบนรูป
                  </button>
                  <label class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 cursor-pointer transition">
                    📷 อัปโหลดรูปผังสังเขป
                    <input id="orUploadDiagramFileInput" type="file" accept="image/*" class="sr-only">
                  </label>
                  <select id="orDiagramStyleSelect" data-or-field="diagramStyle" aria-label="รูปแบบพื้นหลังผังสกาด้า" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white">
                    <option value="official_white">พื้นขาวคงสีสายไฟเอกสารราชการ (ตามตัวอย่าง PDF)</option>
                    <option value="map_dark">พื้นเข้มสกาด้า (Dark SCADA)</option>
                  </select>
                </div>
                <div>
                  <label for="orInpDiagramFooterOverride" class="block text-[11px] font-semibold text-slate-600 mb-1">ข้อความแถบ "พื้นที่ไฟดับ" ด้านล่างแผ่นที่ 2 (เว้นว่างเพื่อดึงจากรายการฟีดเดอร์อัตโนมัติ)</label>
                  <textarea id="orInpDiagramFooterOverride" data-or-field="diagramFooterOverride" rows="2" placeholder="เว้นว่างไว้เพื่อดึงจากบริเวณไฟดับอัตโนมัติ เช่น 115kV : BWI ไลน์6 : BWI6YB-01 ถึง ..." class="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 outline-none resize-y"></textarea>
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
                  <span id="orPreviewHeaderLabel" class="text-xs sm:text-sm font-semibold">ตัวอย่างเอกสารจริง A4 (จฟ.7 - ร.29)</span>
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
                <p class="text-xs text-slate-500">ค้นหางาน ดึงกลับมาแก้ไขภายหลัง ส่งออก Excel หรือล้างข้อมูลรายปี</p>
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

            <div id="orHistorySignFilterBar" class="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit" role="group" aria-label="กรองตามสถานะการลงนาม">
              <button type="button" data-or-hist-sigfilter="ALL" class="px-3 py-1.5 rounded-md text-xs font-bold bg-white text-slate-900 shadow-xs transition whitespace-nowrap shrink-0 tabular-nums">ทั้งหมด (0)</button>
              <button type="button" data-or-hist-sigfilter="PENDING" class="px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0 tabular-nums">รอเซ็นอนุมัติ (0)</button>
              <button type="button" data-or-hist-sigfilter="SIGNED" class="px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0 tabular-nums">ลงนามแล้ว (0)</button>
            </div>
          </div>

          <div id="orHistoryListContainer" class="space-y-3"></div>
        </div>
      </div>

      <!-- MODAL 1: EXPORT PDF / PRINT MODE -->
      <div id="orExportPdfModal" class="hidden fixed inset-0 z-[1440] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orExportModalTitle" class="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div class="bg-[#742882] text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orExportModalTitle" class="font-bold text-sm sm:text-base">เลือกรูปแบบการพิมพ์ / บันทึกไฟล์ PDF</h3>
            <button type="button" id="orCloseExportModalBtn" aria-label="ปิดหน้าต่างส่งออก PDF" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3">
            <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div class="font-bold text-slate-900 text-sm">1. โหมดเอกสารราชการ (ตัวอักษรสีดำล้วนคมชัด ไม่ตกบรรทัดบนมือถือ)</div>
              <p class="text-xs text-slate-600">เรนเดอร์ความละเอียดสูงพร้อมลายเซ็นอิเล็กทรอนิกส์ และหน้า A4 แนวนอนแผ่นที่ 2 (เมื่อเปิดแนบผังสกาด้า)</p>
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

      <!-- MODAL 3: SCADA PIN PICKER (INTERACTIVE SCADA CIRCUIT MAP + SEARCHABLE LIST) -->
      <div id="orScadaPinPickerModal" class="hidden fixed inset-0 z-[1450] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orScadaPinPickerTitle" class="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div class="bg-sky-800 text-white px-4 sm:px-5 py-3 flex items-center justify-between shrink-0">
            <div>
              <h3 id="orScadaPinPickerTitle" class="font-bold text-sm">🗺️ เลือกหมุดอุปกรณ์จากแผนที่ "ผังวงจร SCADA" หรือรายชื่อหมุด</h3>
              <p id="orScadaPinPickerSubtitle" class="text-[11px] text-sky-200">แตะหมุดสวิตช์บนแผนที่ผังวงจร SCADA เพื่อต่อท้ายแนวขอดับไฟอัตโนมัติ</p>
            </div>
            <button type="button" id="orCloseScadaPinPickerBtn" aria-label="ปิดหน้าต่างเลือกหมุด SCADA" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>

          <div class="p-3 border-b border-slate-200 bg-slate-50 shrink-0 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                <button type="button" id="orScadaTabMapBtn" class="px-3 py-1 rounded-md font-bold bg-sky-700 text-white transition">
                  🗺️ แผนที่ผังวงจร SCADA
                </button>
                <button type="button" id="orScadaTabListBtn" class="px-3 py-1 rounded-md font-semibold text-slate-700 hover:bg-slate-100 transition">
                  📋 ค้นหาจากรายชื่อหมุด
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5 text-[11px]">
                <button type="button" data-or-quick-token="จุดปลดPG" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ จุดปลดPG</button>
                <button type="button" data-or-quick-token="ต้นสาย" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ ต้นสาย</button>
                <button type="button" data-or-quick-token="ปลายสาย" class="px-2.5 py-1 rounded bg-white hover:bg-sky-50 border border-slate-300 font-semibold text-slate-700">+ ปลายสาย</button>
                <button type="button" id="orScadaUndoLastTokenBtn" class="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 border border-rose-300 font-bold text-rose-700">⏪ ลบตัวท้าย</button>
              </div>
            </div>

            <div class="text-xs bg-white border border-sky-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <span class="font-bold text-sky-900">แนวขอดับไฟที่เลือก: </span>
                <span id="orScadaActiveChainPreview" class="text-slate-800 font-semibold break-words">-</span>
              </div>
              <button type="button" id="orScadaDoneConfirmBtn" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0">เสร็จสิ้น</button>
            </div>
          </div>

          <div id="orScadaMapTabPanel" class="p-3 flex-1 overflow-y-auto space-y-2">
            <div id="orScadaPickerLeafletMap" data-testid="or-scada-picker-map"></div>
            <p id="orScadaMapStatusHint" class="text-[11px] text-slate-500">💡 คลิกที่จุดหมุดสวิตช์บนผังวงจร SCADA เพื่อเพิ่มรหัสอุปกรณ์ต่อท้าย "ถึง ..." ได้ทันที</p>
          </div>

          <div id="orScadaListTabPanel" class="hidden p-3 flex-1 overflow-y-auto flex flex-col gap-2">
            <input id="orScadaPinSearchInput" type="search" placeholder="🔍 พิมพ์ค้นหารหัสสวิตช์ / หมุดอุปกรณ์ เช่น BNF5VS, BWI6YS..." class="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white outline-none shrink-0">
            <div id="orScadaPinListBody" class="overflow-y-auto flex-1 space-y-1.5"></div>
          </div>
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

      <!-- MODAL 5: PROTECTED PASSCODE MODAL FOR EXCEL EXPORT & ANNUAL RESET -->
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
              <input id="orProtectedPasscodeInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="กรอกรหัสยืนยัน..." class="or-masked-passcode w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-purple-500 outline-none">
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

      <!-- MODAL 7: ELECTRONIC SIGNATURE PAD -->
      <div id="orSignaturePadModal" class="hidden fixed inset-0 z-[1488] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orSigPadModalTitle" class="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div class="bg-[#742882] text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orSigPadModalTitle" class="font-bold text-sm">✍️ ลงลายเซ็นอิเล็กทรอนิกส์</h3>
            <button type="button" id="orCloseSigPadModalBtn" aria-label="ปิดหน้าต่างลงลายเซ็น" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3 text-xs">
            <p id="orSigPadSlotHint" class="text-slate-600 font-medium"></p>
            <div class="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 p-2 flex flex-col items-center">
              <canvas id="orSigPadCanvas" width="480" height="175" data-testid="or-sig-pad-canvas" style="width:100%;max-width:480px;height:175px;background:#ffffff;border-radius:8px;touch-action:none;cursor:crosshair;"></canvas>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <span class="font-semibold text-slate-700">สีปากกา:</span>
                <button type="button" data-or-sig-color="#1e3a8a" class="px-2.5 py-1 rounded-lg border border-slate-300 font-bold text-blue-900 bg-blue-50">น้ำเงินราชการ</button>
                <button type="button" data-or-sig-color="#0f172a" class="px-2.5 py-1 rounded-lg border border-slate-300 font-bold text-slate-900 bg-white">ดำ</button>
                <label class="px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700 cursor-pointer">
                  📁 เลือกรูปลายเซ็น
                  <input id="orSigUploadFileInput" type="file" accept="image/*" class="sr-only">
                </label>
              </div>
              <button type="button" id="orClearSigCanvasBtn" class="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold">ล้างแผ่นเซ็น</button>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" id="orCancelSigPadBtn" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold">ยกเลิก</button>
              <button type="button" id="orConfirmSigPadBtn" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm">✅ ใช้ลายเซ็นนี้</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 8: SHARE LINK TO LINE FOR ELECTRONIC SIGNATURE -->
      <div id="orLineShareSignModal" class="hidden fixed inset-0 z-[1480] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orLineShareModalTitle" class="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
          <div class="bg-[#06C755] text-white px-5 py-3.5 flex items-center justify-between">
            <h3 id="orLineShareModalTitle" class="font-bold text-sm">💬 แชร์ลิงก์เข้า LINE เพื่อให้เซ็นลายเซ็นอิเล็กทรอนิกส์</h3>
            <button type="button" id="orCloseLineShareModalBtn" aria-label="ปิดหน้าต่างแชร์ลิงก์ LINE" class="text-white/90 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>
          <div class="p-4 space-y-3 text-xs">
            <p class="text-slate-600 leading-relaxed">ระบบบันทึกใบวิทยุขอดับไฟฟ้าขึ้นคลาวด์และสร้างลิงก์เฉพาะสำหรับเซ็นอนุมัติ เมื่อผู้รับเซ็นใน LINE แล้วลายเซ็นจะซิงค์กลับเข้าระบบทุกเครื่องอัตโนมัติ</p>
            <div id="orLineShareCloudSyncBox" class="p-2.5 rounded-xl border border-purple-200 bg-purple-50 flex items-center justify-between gap-2">
              <span id="orLineShareCloudSyncText" class="font-bold text-purple-800">⏳ กำลังซิงค์เอกสารขึ้นระบบคลาวด์ก่อนส่งลิงก์...</span>
              <button type="button" id="orRetryLineShareSyncBtn" class="hidden px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0">🔄 ซิงค์อีกครั้ง</button>
            </div>
            <div>
              <label for="orLineShareSlotSelect" class="block font-bold text-slate-800 mb-1">เลือกจุดที่ต้องการให้ผู้รับเซ็น</label>
              <select id="orLineShareSlotSelect" class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold outline-none">
                <option value="manager">จุดที่ 1: ช่องลงนาม ผจก.กฟส. (เหนือชื่อผู้ส่ง)</option>
                <option value="footer">จุดที่ 2: จุดเล็กต่อท้าย "จฟ.7 - ร.29" (แค่เซ็น ไม่มีชื่อกำกับ)</option>
                <option value="both">ให้เลือกเซ็นได้ทั้ง 2 จุด</option>
              </select>
            </div>
            <div>
              <label for="orLineShareUrlInput" class="block font-bold text-slate-800 mb-1">ลิงก์สำหรับส่งให้ผู้ลงนาม</label>
              <input id="orLineShareUrlInput" type="text" readonly class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-mono text-slate-700 outline-none">
            </div>
            <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" id="orCopyLineShareUrlBtn" class="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold">
                📋 คัดลอกลิงก์
              </button>
              <a id="orLineDirectShareAnchor" href="https://line.me/R/share" target="_blank" rel="noopener noreferrer" class="px-4 py-2 rounded-lg bg-[#06C755] hover:bg-[#05b04b] text-white font-bold shadow-sm inline-flex items-center gap-1.5 no-underline">
                💬 ส่งเข้าแอป LINE
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 9: SCADA DIAGRAM OUTAGE LINE & CALLOUT ANNOTATION STUDIO -->
      <div id="orDiagramAnnotateModal" class="hidden fixed inset-0 z-[1485] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="orDiagramAnnotateTitle" class="bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div class="bg-[#742882] text-white px-4 sm:px-5 py-3 flex items-center justify-between shrink-0">
            <div>
              <h3 id="orDiagramAnnotateTitle" class="font-bold text-sm">✏️ ลากเส้นพื้นที่ดับไฟ &amp; วางกล่องข้อความบนผังสกาด้าจำลอง (แผ่นที่ 2 A4 แนวนอน)</h3>
              <p class="text-[11px] text-purple-200">ลากเมาส์หรือนิ้วบนภาพเพื่อเน้นแนวสายไฟดับ ลูกศรชี้จุด หรือกรอบข้อความพื้นที่ปฏิบัติงาน</p>
            </div>
            <button type="button" id="orCloseDiagramAnnotateBtn" aria-label="ปิดหน้าต่างวาดเส้นผังสกาด้า" class="text-white/80 hover:text-white text-xl font-bold leading-none">&times;</button>
          </div>

          <div class="p-2.5 border-b border-slate-200 bg-slate-50 shrink-0 space-y-2 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" data-or-ann-tool="line" class="px-2.5 py-1 rounded-lg font-bold bg-[#742882] text-white">📏 เส้นทึบดับไฟ</button>
                <button type="button" data-or-ann-tool="dashed_line" class="px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700">➖ เส้นประ</button>
                <button type="button" data-or-ann-tool="freehand" class="px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700">✍️ วาดอิสระ</button>
                <button type="button" data-or-ann-tool="arrow" class="px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700">↗️ ลูกศรชี้จุด</button>
                <button type="button" data-or-ann-tool="dashed_box" class="px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700">⬜ กรอบประพื้นที่งาน</button>
                <button type="button" data-or-ann-tool="callout" class="px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700">🗂️ วางกล่องข้อความ</button>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" data-or-ann-color="#000000" aria-label="สีดำ" class="w-6 h-6 rounded-full border-2 border-slate-400" style="background:#000000;"></button>
                <button type="button" data-or-ann-color="#dc2626" aria-label="สีแดง" class="w-6 h-6 rounded-full border-2 border-white shadow" style="background:#dc2626;"></button>
                <button type="button" data-or-ann-color="#1d4ed8" aria-label="สีน้ำเงิน" class="w-6 h-6 rounded-full border-2 border-white shadow" style="background:#1d4ed8;"></button>
                <button type="button" data-or-ann-color="#7c3aed" aria-label="สีม่วง" class="w-6 h-6 rounded-full border-2 border-white shadow" style="background:#7c3aed;"></button>
                <button type="button" data-or-ann-color="#ea580c" aria-label="สีส้ม" class="w-6 h-6 rounded-full border-2 border-white shadow" style="background:#ea580c;"></button>
                <select id="orAnnWidthSelect" aria-label="ความหนาเส้น" class="px-2 py-1 rounded border border-slate-300 bg-white font-semibold">
                  <option value="4">หนา 4px</option>
                  <option value="7" selected>หนา 7px</option>
                  <option value="10">หนา 10px</option>
                  <option value="13">หนา 13px</option>
                </select>
                <button type="button" id="orAnnUndoBtn" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 font-bold text-slate-700">↩️ ย้อนกลับ</button>
                <button type="button" id="orAnnClearAllBtn" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 font-bold text-rose-700">🗑️ ล้างเส้น</button>
              </div>
            </div>
            <div id="orAnnCalloutInputWrap" class="hidden flex items-center gap-2">
              <label for="orAnnCalloutTextInput" class="font-bold text-purple-900 shrink-0">ข้อความในกล่อง (แตะบนรูปเพื่อวาง):</label>
              <input id="orAnnCalloutTextInput" type="text" placeholder="เช่น พื้นที่ปฏิบัติงาน ย้ายเสา 115 kV หน้าโรงเรียนบ่อวิน วันที่ 10 ม.ค. 2570" class="flex-1 px-3 py-1.5 rounded-lg border border-purple-300 bg-white outline-none">
            </div>
          </div>

          <div class="p-3 bg-slate-800 flex-1 overflow-auto flex items-center justify-center">
            <canvas id="orDiagramAnnotateCanvas" width="1067" height="636" data-testid="or-diagram-annotate-canvas" style="width:100%;max-width:960px;aspect-ratio:1067/636;background:#ffffff;border-radius:6px;touch-action:none;cursor:crosshair;box-shadow:0 8px 24px rgba(0,0,0,0.4);"></canvas>
          </div>

          <div class="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0 text-xs">
            <span id="orAnnCountLabel" class="text-slate-600 font-semibold">เส้นที่วาดเพิ่มเติม: 0 รายการ</span>
            <button type="button" id="orSaveDiagramAnnotateBtn" class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm">
              ✅ บันทึกเส้นบนแผ่นที่ 2
            </button>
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
    const mount = doc.getElementById('orA4LiveMount');
    const page1 = doc.getElementById('or-a4-page');
    const zoomLabel = doc.getElementById('orZoomPercentLabel');
    if (!viewer || !scaleBox || !mount || !page1) return;

    const hasPage2 = Boolean(state.form?.includeDiagramPage2);
    const maxDocW = hasPage2 ? 1123 : 794;
    const availW = Math.max(280, (viewer.clientWidth || 830) - 20);
    let scale = 1;
    if (state.zoomMode === 'fit') {
      scale = availW < maxDocW ? availW / maxDocW : 1;
      state.manualZoom = scale;
    } else {
      scale = Math.max(0.28, Math.min(1.5, Number(state.manualZoom) || 1));
    }
    mount.style.width = `${maxDocW}px`;
    mount.style.transform = `scale(${scale})`;
    const page1H = Math.max(1123, page1.offsetHeight || 1123);
    const totalH = hasPage2 ? page1H + 22 + 794 : page1H;
    scaleBox.style.width = `${Math.round(maxDocW * scale)}px`;
    scaleBox.style.height = `${Math.round(totalH * scale)}px`;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  }

  function renderA4LivePreview() {
    const doc = root.document;
    if (!doc) return;
    const mount = doc.getElementById('orA4LiveMount');
    if (!mount) return;
    if (state.form?.includeDiagramPage2 && state.form?.diagramBgSource !== 'upload') {
      refreshAutoDiagramBgIfNeeded(state.form, getActiveBranch());
    }
    const page1Html = buildOfficialA4SheetHtml(state.form, {
      highlight: state.highlightPreview,
      interactiveSigs: true,
      sheetId: 'or-a4-page'
    });
    const hasPage2 = Boolean(state.form?.includeDiagramPage2);
    const page2Html = hasPage2
      ? buildLandscapeDiagramA4SheetHtml(state.form, { sheetId: 'or-a4-page-2' })
      : '';
    mount.innerHTML = page1Html + page2Html;

    const hdrLbl = doc.getElementById('orPreviewHeaderLabel');
    if (hdrLbl) {
      hdrLbl.textContent = hasPage2
        ? 'ตัวอย่างเอกสารจริง A4 (แผ่นที่ 1: ร.29 แนวตั้ง + แผ่นที่ 2: ผังสกาด้า A4 แนวนอน)'
        : 'ตัวอย่างเอกสารจริง A4 (จฟ.7 - ร.29)';
    }
    const expTitle = doc.getElementById('orExportModalTitle');
    if (expTitle) {
      expTitle.textContent = hasPage2
        ? 'เลือกรูปแบบการพิมพ์ / บันทึกไฟล์ PDF (2 หน้า: ร.29 + ผังสกาด้า A4 แนวนอน)'
        : 'เลือกรูปแบบการพิมพ์ / บันทึกไฟล์ PDF (A4 หน้าเดียว)';
    }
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

    const clrMgrBtn = doc.getElementById('orBtnClearManagerSig');
    const clrFootBtn = doc.getElementById('orBtnClearFooterSig');
    if (clrMgrBtn) clrMgrBtn.classList.toggle('hidden', !state.form?.managerSig);
    if (clrFootBtn) clrFootBtn.classList.toggle('hidden', !state.form?.footerMiniSig);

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
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" data-or-f-pickmap="${idx}" class="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold shadow-xs transition">
                  🗺️ เลือกบนแผนที่ผัง SCADA
                </button>
                <button type="button" data-or-f-pickpin="${idx}" class="px-2.5 py-1 rounded-lg bg-white hover:bg-sky-50 text-sky-800 border border-sky-300 text-[11px] font-bold transition">
                  📍 รายชื่อหมุด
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
    const baseFiltered = allBranchRecords.filter((rec) => {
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

    let signedCount = 0;
    let pendingCount = 0;
    baseFiltered.forEach((rec) => {
      if (describeRecordSignatureStatus(rec).isSigned) signedCount++;
      else pendingCount++;
    });

    const filterMode =
      state.historySignFilter === 'PENDING' || state.historySignFilter === 'SIGNED'
        ? state.historySignFilter
        : 'ALL';
    const filterBar = doc?.getElementById?.('orHistorySignFilterBar');
    if (filterBar) {
      filterBar.querySelectorAll('[data-or-hist-sigfilter]').forEach((btn) => {
        const mode = btn.getAttribute('data-or-hist-sigfilter') || 'ALL';
        const active = mode === filterMode;
        if (mode === 'PENDING') btn.textContent = `รอเซ็นอนุมัติ (${pendingCount})`;
        else if (mode === 'SIGNED') btn.textContent = `ลงนามแล้ว (${signedCount})`;
        else btn.textContent = `ทั้งหมด (${baseFiltered.length})`;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.className = active
          ? 'px-3 py-1.5 rounded-md text-xs font-bold bg-white text-slate-900 shadow-xs transition whitespace-nowrap shrink-0 tabular-nums'
          : 'px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0 tabular-nums';
      });
    }

    const filtered = baseFiltered.filter((rec) => {
      if (filterMode === 'ALL') return true;
      const isSigned = describeRecordSignatureStatus(rec).isSigned;
      return filterMode === 'SIGNED' ? isSigned : !isSigned;
    });

    if (!filtered.length) {
      const emptyTitle =
        filterMode === 'PENDING'
          ? 'ไม่มีใบวิทยุขอดับไฟฟ้าที่รอเซ็นอนุมัติ'
          : filterMode === 'SIGNED'
            ? 'ยังไม่มีใบวิทยุขอดับไฟฟ้าที่ลงนามแล้วตามเงื่อนไขที่เลือก'
            : 'ยังไม่มีรายการวิทยุขอดับไฟฟ้าที่ตรงกับเงื่อนไข';
      listEl.innerHTML = `
        <div class="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center space-y-2">
          <div class="text-sm font-bold text-slate-700">${emptyTitle}</div>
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

        const sigInfo = describeRecordSignatureStatus(rec);
        const sigStatusMetaHtml = sigInfo.isSigned
          ? `<span class="font-bold text-emerald-700 tabular-nums">✍️ ${escapeHtml(sigInfo.statusLabel)}${sigInfo.signedTimeText ? ` · ${escapeHtml(sigInfo.signedTimeText)}` : ''}</span>`
          : `<span class="font-semibold text-amber-700">⏳ รอเซ็นอนุมัติ</span>`;

        return `
          <article class="bg-white rounded-xl border border-slate-200 shadow-xs hover:border-purple-300 transition p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div class="space-y-1 min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                <span class="font-bold text-[#742882]">${escapeHtml(rec.ownerGroup)}</span>
                <span aria-hidden="true">·</span>
                <span>ปี พ.ศ. ${escapeHtml(rec.beYear)}</span>
                <span aria-hidden="true">·</span>
                <span>แก้ไขล่าสุด ${escapeHtml(savedDateDisp)}</span>
                ${rec.updatedBy ? `<span aria-hidden="true">·</span><span>โดย ${escapeHtml(rec.updatedBy)}</span>` : ''}
                <span aria-hidden="true">·</span>
                ${sigStatusMetaHtml}
              </div>
              <h3 class="text-sm sm:text-base font-bold text-slate-900 break-words">
                สถานีไฟฟ้า ${escapeHtml(rd.substation || '-')} — ${escapeHtml(rd.outageDateText || rd.docDateText || '-')} (${escapeHtml(rd.timeStart || '-')}-${escapeHtml(rd.timeEnd || '-')} น.)
              </h3>
              <p class="text-xs text-slate-700 break-words">${escapeHtml(rd.workDesc || '-')}</p>
              <div class="pt-0.5 flex flex-wrap items-center">${feederSummaryHtml}</div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 shrink-0">
              ${
                !readOnly
                  ? `<button type="button" data-or-hist-share="${escapeHtml(rec.id)}" class="px-2.5 py-1.5 rounded-lg bg-[#06C755]/10 hover:bg-[#06C755]/20 text-emerald-800 border border-emerald-300 text-xs font-bold transition whitespace-nowrap shrink-0">
                       💬 ส่งลิงก์เซ็น
                     </button>`
                  : ''
              }
              <button type="button" data-or-hist-edit="${escapeHtml(rec.id)}" class="px-3 py-1.5 rounded-lg bg-[#742882] hover:bg-[#5e1f6a] text-white text-xs font-bold shadow-xs transition whitespace-nowrap shrink-0">
                ✏️ ดึงมาแก้ไข / พิมพ์
              </button>
              <button type="button" data-or-hist-copy="${escapeHtml(rec.id)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold transition whitespace-nowrap shrink-0">
                คัดลอกเป็นใบใหม่
              </button>
              ${
                !readOnly
                  ? `<button type="button" data-or-hist-del="${escapeHtml(rec.id)}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition whitespace-nowrap shrink-0">ลบ</button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ================= Record Save / Load / Delete =================
  function hasActiveIncomingSignTokenAccess() {
    const ctx = state.__incomingSignTokenCtx;
    return Boolean(
      ctx &&
        ctx.recordId &&
        ctx.recordId === state.currentRecordId &&
        typeof ctx.signToken === 'string' &&
        ctx.signToken.length >= 16
    );
  }

  function saveCurrentFormRecord(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    if (isViewerReadOnly()) {
      if (!options.silent) showToast('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้');
      return null;
    }
    const branch = getActiveBranch();
    if (state.form && !state.form.signToken) {
      state.form.signToken = generateRandomSignToken();
    }
    if (state.form && !/^[A-Za-z0-9]{8,16}$/.test(String(state.form.signShortCode || ''))) {
      state.form.signShortCode = generateRandomSignShortCode();
    }
    const cleanForm = normalizeFormPayload(state.form, branch);
    const hasAnyFeeder = cleanForm.feeders.some(
      (f) => String(f.feederName || '').trim() || String(f.fromTo || '').trim()
    );
    if (!options.allowDraftForShare && !String(cleanForm.substation || '').trim() && !String(cleanForm.workDesc || '').trim() && !hasAnyFeeder) {
      if (!options.silent) showToast('⚠️ กรุณาระบุสถานีไฟฟ้า ลักษณะงาน หรือฟีดเดอร์อย่างน้อย 1 ช่องก่อนบันทึก');
      return null;
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const actor = getCurrentUsername();
    const all = readAllSavedRecordsRaw();
    let recId = String(state.currentRecordId || '').trim();
    let existingIdx = recId ? all.findIndex((r) => r && r.id === recId) : -1;
    const wasDraftClear = !recId;

    if (!recId || existingIdx < 0) {
      recId = uid();
      state.currentRecordId = recId;
    }

    const prev = existingIdx >= 0 ? all[existingIdx] : null;
    if (prev && !prev._deleted && prev.data) {
      const sameToken =
        !prev.data.signToken || !cleanForm.signToken || prev.data.signToken === cleanForm.signToken;
      if (sameToken) {
        if (/^[A-Za-z0-9]{8,16}$/.test(String(prev.data.signShortCode || ''))) {
          cleanForm.signShortCode = String(prev.data.signShortCode);
        }
        const explicitlyClearedMgr =
          state._explicitClearedMgrSigForId === recId ||
          (wasDraftClear && state._explicitClearedMgrSigForId === '__draft__');
        const explicitlyClearedFoot =
          state._explicitClearedFootSigForId === recId ||
          (wasDraftClear && state._explicitClearedFootSigForId === '__draft__');
        if (!cleanForm.managerSig && prev.data.managerSig && !explicitlyClearedMgr) {
          const prevSignedMs = Number(prev.data.managerSigSignedAtMs) || Number(prev.updatedAtMs) || 0;
          const curClearedMs = Number(cleanForm.managerSigClearedAtMs) || 0;
          if (!(curClearedMs > 0 && curClearedMs >= prevSignedMs)) {
            cleanForm.managerSig = prev.data.managerSig;
            cleanForm.managerSigSignedAtMs = Number(prev.data.managerSigSignedAtMs) || prevSignedMs;
          }
        }
        if (!cleanForm.footerMiniSig && prev.data.footerMiniSig && !explicitlyClearedFoot) {
          const prevSignedMs = Number(prev.data.footerMiniSigSignedAtMs) || Number(prev.updatedAtMs) || 0;
          const curClearedMs = Number(cleanForm.footerMiniSigClearedAtMs) || 0;
          if (!(curClearedMs > 0 && curClearedMs >= prevSignedMs)) {
            cleanForm.footerMiniSig = prev.data.footerMiniSig;
            cleanForm.footerMiniSigSignedAtMs = Number(prev.data.footerMiniSigSignedAtMs) || prevSignedMs;
          }
        }
      }
    }

    if (cleanForm.includeDiagramPage2 && cleanForm.diagramBgSource !== 'upload') {
      cleanForm.diagramTopoSnap =
        buildCompactDiagramTopoSnapForForm(cleanForm, branch) || cleanForm.diagramTopoSnap || null;
    }

    if (cleanForm.diagramBgImage) {
      saveDiagramBgImageToLocalCache(recId, cleanForm.diagramBgImage);
    }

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
    markRecordSignatureNotifiedLocally(recId, cleanForm);
    state._explicitClearedMgrSigForId = '';
    state._explicitClearedFootSigForId = '';
    state.form = JSON.parse(JSON.stringify(cleanForm));
    renderSavedCountBadgesInWorkspace();
    syncFormInputsFromState();
    if (!options.skipAutoPush) {
      pushBranchOutageRadioShardToCloud(branch).catch(() => {});
    }
    if (!options.silent) {
      showToast(`💾 บันทึกใบวิทยุขอดับไฟฟ้า (${branch}) เรียบร้อยแล้ว`);
    }
    return savedRec;
  }

  function loadRecordIntoEditor(recordId, asCopy) {
    const rec = getVisibleBranchRecords().find((r) => r.id === recordId);
    if (!rec) {
      showToast('⚠️ ไม่พบรายการที่เลือก');
      return false;
    }
    state.currentRecordId = asCopy ? '' : rec.id;
    state._explicitClearedMgrSigForId = '';
    state._explicitClearedFootSigForId = '';
    state.form = normalizeFormPayload(JSON.parse(JSON.stringify(rec.data)), rec.ownerGroup);
    if (!state.form.diagramBgImage) {
      const cachedImg = readDiagramBgImageFromLocalCache(rec.id);
      if (cachedImg) state.form.diagramBgImage = cachedImg;
    }
    if (asCopy) {
      state.form.docDateText = formatThaiDateShortText(new Date());
      state.form.docNumber = '';
      state.form.eRespondNo = '';
      state.form.signToken = generateRandomSignToken();
      state.form.signShortCode = generateRandomSignShortCode();
      state.form.managerSig = '';
      state.form.footerMiniSig = '';
      state.form._diagramFingerprint = '';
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
    saveDiagramBgImageToLocalCache(targetId, '');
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

  // ================= Modals: Export PDF, PM Picker, SCADA Map & Pin Picker =================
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

  function updateScadaPickerActiveChainBanner() {
    const doc = root.document;
    const el = doc?.getElementById?.('orScadaActiveChainPreview');
    if (!el || !state.form) return;
    const feeder = state.form.feeders.find((f) => f.id === state.scadaPinPickerFeederId);
    el.textContent = feeder ? (formatOutageAreaLine(feeder) || feeder.fromTo || '-') : '-';
  }

  function switchScadaPinPickerTab(tabMode) {
    state.scadaPinPickerTab = tabMode === 'list' ? 'list' : 'map';
    const doc = root.document;
    if (!doc) return;
    const isMap = state.scadaPinPickerTab === 'map';
    doc.getElementById('orScadaMapTabPanel')?.classList.toggle('hidden', !isMap);
    doc.getElementById('orScadaListTabPanel')?.classList.toggle('hidden', isMap);
    const mapBtn = doc.getElementById('orScadaTabMapBtn');
    const listBtn = doc.getElementById('orScadaTabListBtn');
    if (mapBtn) {
      mapBtn.className = isMap
        ? 'px-3 py-1 rounded-md font-bold bg-sky-700 text-white transition'
        : 'px-3 py-1 rounded-md font-semibold text-slate-700 hover:bg-slate-100 transition';
    }
    if (listBtn) {
      listBtn.className = !isMap
        ? 'px-3 py-1 rounded-md font-bold bg-sky-700 text-white transition'
        : 'px-3 py-1 rounded-md font-semibold text-slate-700 hover:bg-slate-100 transition';
    }
    if (isMap) {
      renderScadaPinPickerLeafletMap();
    } else {
      renderScadaPinPickerList();
    }
  }

  function openScadaPinPickerForFeeder(feederIdx, preferredTab) {
    const doc = root.document;
    const modal = doc?.getElementById?.('orScadaPinPickerModal');
    const feeder = state.form?.feeders?.[feederIdx];
    if (!modal || !feeder) return;
    state.scadaPinPickerFeederId = feeder.id;
    state.scadaPinPickerQuery = '';
    const inp = doc.getElementById('orScadaPinSearchInput');
    if (inp) inp.value = '';
    const sub = doc.getElementById('orScadaPinPickerSubtitle');
    if (sub) {
      sub.textContent = `กำลังเลือกหมุดเข้า ลำดับที่ ${feederIdx + 1} (${getActiveBranch()}) — แตะหมุดบนแผนที่ผังวงจร SCADA เพื่อต่อท้าย "ถึง ..."`;
    }
    modal.classList.remove('hidden');
    updateScadaPickerActiveChainBanner();
    switchScadaPinPickerTab(preferredTab || 'map');
  }

  function closeScadaPinPickerModal() {
    root.document?.getElementById?.('orScadaPinPickerModal')?.classList.add('hidden');
  }

  function appendPinFromScadaMapToFeeder(feederIdxOrId, pinOrToken, pinIdOpt) {
    if (!state.form || !Array.isArray(state.form.feeders)) return false;
    const feeder =
      typeof feederIdxOrId === 'number'
        ? state.form.feeders[feederIdxOrId]
        : state.form.feeders.find((f) => f.id === feederIdxOrId);
    if (!feeder) return false;

    let cleanTok = '';
    let resolvedPin = null;
    const pins = readBranchScadaPinsList();
    if (pinOrToken && typeof pinOrToken === 'object') {
      resolvedPin = pinOrToken;
      cleanTok = String(pinOrToken.code || pinOrToken.name || '').trim();
    } else {
      cleanTok = String(pinOrToken || '').trim();
      resolvedPin = pins.find((p) => (pinIdOpt && p.id === pinIdOpt) || p.code === cleanTok) || null;
    }
    if (!cleanTok) return false;

    const cur = String(feeder.fromTo || '').trim();
    const curTokens = cur
      .split(/\s*ถึง\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (curTokens[curTokens.length - 1] !== cleanTok) {
      feeder.fromTo = cur ? `${cur} ถึง ${cleanTok}` : cleanTok;
    }

    const effPinId = resolvedPin?.id || pinIdOpt || '';
    if (effPinId) {
      if (!Array.isArray(feeder.pinIds)) feeder.pinIds = [];
      if (!feeder.pinIds.includes(effPinId)) feeder.pinIds.push(effPinId);
    }
    reconcileFeederPinIdsWithFromTo(feeder, getActiveBranch());

    if (resolvedPin) {
      if (!String(feeder.feederName || '').trim() && resolvedPin.circuit) {
        feeder.feederName = resolvedPin.circuit;
      }
      const rawVolt = String(resolvedPin.voltage || resolvedPin.voltageLevel || '').trim();
      if (!String(feeder.voltagePrefix || '').trim() && rawVolt) {
        feeder.voltagePrefix = /115/i.test(rawVolt) ? '115kV' : '22kV';
      }
    }

    syncFormInputsFromState();
    updateScadaPickerActiveChainBanner();
    refreshScadaPickerHighlightChainLayer();
    showToast(`📍 เพิ่มหมุด "${cleanTok}" เข้าแนวขอดับไฟแล้ว`);
    return true;
  }

  function appendTokenToActivePickerFeeder(tokenText, pinIdOpt) {
    return appendPinFromScadaMapToFeeder(state.scadaPinPickerFeederId, tokenText, pinIdOpt);
  }

  function undoLastTokenOnActivePickerFeeder() {
    if (!state.form) return;
    const feeder = state.form.feeders.find((f) => f.id === state.scadaPinPickerFeederId);
    if (!feeder) return;
    const tokens = String(feeder.fromTo || '')
      .split(/\s*ถึง\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!tokens.length) return;
    tokens.pop();
    feeder.fromTo = tokens.join(' ถึง ');
    reconcileFeederPinIdsWithFromTo(feeder, getActiveBranch());
    syncFormInputsFromState();
    updateScadaPickerActiveChainBanner();
    refreshScadaPickerHighlightChainLayer();
  }

  function renderOfflineSvgScadaPickerMap(container, hint) {
    if (!container) return;
    const branch = getActiveBranch();
    const pins = readBranchScadaPinsList(branch).filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );
    container.dataset.orOfflineSvgMap = '1';
    if (!pins.length) {
      container.innerHTML = `<div class="w-full h-full flex items-center justify-center text-slate-300 text-xs font-semibold p-4 text-center">ยังไม่มีหมุดพิกัดผังวงจร SCADA ในสาขา ${escapeHtml(branch)}</div>`;
      if (hint) {
        hint.textContent = `ℹ️ ยังไม่มีหมุดพิกัดผังวงจร SCADA ในสาขา ${branch} (สามารถพิมพ์รหัสอุปกรณ์เอง หรือใช้แท็บรายชื่อหมุดได้)`;
      }
      return;
    }

    const W = 760;
    const H = 390;
    const PAD_X = 70;
    const PAD_Y = 52;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    pins.forEach((p) => {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    });
    const latSpan = Math.max(0.004, maxLat - minLat);
    const lonSpan = Math.max(0.004, maxLon - minLon);
    const proj = (lat, lon) => [
      Math.round((PAD_X + ((lon - minLon) / lonSpan) * (W - PAD_X * 2)) * 10) / 10,
      Math.round((H - PAD_Y - ((lat - minLat) / latSpan) * (H - PAD_Y * 2)) * 10) / 10
    ];

    const byId = new Map(pins.map((p) => [p.id, p]));
    const feeder = state.form?.feeders?.find((f) => f.id === state.scadaPinPickerFeederId);
    const preferredCircuit = String(feeder?.feederName || '').trim().toLowerCase();
    const matched = feeder ? matchScadaPinsForFeederOr(pins, feeder) : [];
    const matchedIds = new Set(matched.map((p) => p.id));
    const corridorCoords = feeder ? traceScadaCorridorBetweenPinsOr(pins, matched, feeder.feederName) : [];

    const edgeSvg = [];
    pins.forEach((p) => {
      if (Array.isArray(p.scadaLines)) {
        p.scadaLines.forEach((edge) => {
          const dst = byId.get(edge.to);
          if (!dst) return;
          const pts = [[p.lat, p.lon], ...(edge.w || []), [dst.lat, dst.lon]].map(([la, lo]) => proj(la, lo).join(','));
          const is115 = p.voltage === '115kV' || dst.voltage === '115kV';
          const col = edge.col || (is115 ? '#fbbf24' : '#38bdf8');
          const dash = edge.off || p.switchState === 'O' ? ' stroke-dasharray="6 5"' : '';
          edgeSvg.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${escapeHtml(col)}" stroke-width="${is115 ? '3.4' : '2.4'}" stroke-opacity="0.82"${dash} />`);
        });
      }
      if (Array.isArray(p.rawPolylines)) {
        p.rawPolylines.forEach((poly) => {
          const pts = poly.map(([la, lo]) => proj(la, lo).join(','));
          const is115 = p.voltage === '115kV';
          edgeSvg.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${is115 ? '#fbbf24' : '#38bdf8'}" stroke-width="${is115 ? '3.2' : '2.2'}" stroke-opacity="0.78" />`);
        });
      }
    });

    let corridorSvg = '';
    if (corridorCoords.length >= 2) {
      const cPts = corridorCoords.map(([la, lo]) => proj(la, lo).join(',')).join(' ');
      corridorSvg = `<polyline points="${cPts}" fill="none" stroke="#ef4444" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.94" />`;
    }

    const nodeSvg = pins.map((p, idx) => {
      const [cx, cy] = proj(p.lat, p.lon);
      const is115 = p.voltage === '115kV';
      const isSel = matchedIds.has(p.id);
      const isPref = preferredCircuit && String(p.circuit || '').toLowerCase() === preferredCircuit;
      const r = isSel ? 9.5 : (isPref ? 8 : 6.8);
      const stroke = isSel ? '#fef08a' : (is115 ? '#fbbf24' : '#38bdf8');
      const fill = isSel ? '#dc2626' : (p.switchState === 'O' ? '#0f172a' : (is115 ? '#f59e0b' : '#0284c7'));
      const labelY = idx % 2 === 0 ? cy - 13 : cy + 20;
      return `
        <g role="button" tabindex="0" data-or-svg-pin-id="${escapeHtml(p.id)}" aria-label="เลือกหมุด ${escapeHtml(p.code)}" style="cursor:pointer;">
          <circle cx="${cx}" cy="${cy}" r="16" fill="transparent" />
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
          <rect x="${cx - 46}" y="${labelY - 11}" width="92" height="15" rx="4" fill="#0f172a" fill-opacity="0.88" stroke="${stroke}" stroke-width="0.9" />
          <text x="${cx}" y="${labelY}" text-anchor="middle" fill="${isSel ? '#fef08a' : '#f8fafc'}" font-size="10.5" font-weight="700" font-family="Prompt, Sarabun, sans-serif">${escapeHtml(p.code)}</text>
        </g>`;
    });

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="background:#0b1120;display:block;">
        <defs>
          <pattern id="orScadaSvgGrid" width="38" height="38" patternUnits="userSpaceOnUse">
            <path d="M 38 0 L 0 0 0 38" fill="none" stroke="#1e293b" stroke-width="0.9" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#orScadaSvgGrid)" />
        <text x="14" y="22" fill="#94a3b8" font-size="11" font-weight="700" font-family="Prompt, Sarabun, sans-serif">⚡ ผังวงจร SCADA (${escapeHtml(branch)}) — แตะที่หมุดอุปกรณ์เพื่อเพิ่มเข้าแนวขอดับไฟ</text>
        ${edgeSvg.join('')}
        ${corridorSvg}
        ${nodeSvg.join('')}
      </svg>
    `;

    container.querySelectorAll('[data-or-svg-pin-id]').forEach((el) => {
      const triggerPick = () => {
        const pid = el.getAttribute('data-or-svg-pin-id');
        const pinObj = byId.get(pid);
        if (pinObj) {
          appendPinFromScadaMapToFeeder(state.scadaPinPickerFeederId, pinObj, pinObj.id);
        }
      };
      el.addEventListener('click', triggerPick);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          triggerPick();
        }
      });
    });

    if (hint) {
      hint.textContent = `💡 แสดงผังวงจร SCADA ของ ${branch} จำนวน ${pins.length} จุด — แตะที่หมุดสวิตช์บนผังเพื่อต่อท้ายแนวขอดับไฟได้เลย`;
    }
  }

  function refreshScadaPickerHighlightChainLayer() {
    const doc = root.document;
    const container = doc?.getElementById?.('orScadaPickerLeafletMap');
    const L = root.L;
    if (!L || !scadaPickerMapInstance || !scadaPickerChainLayerGroup) {
      if (container && container.dataset?.orOfflineSvgMap === '1') {
        renderOfflineSvgScadaPickerMap(container, doc?.getElementById?.('orScadaMapStatusHint'));
      }
      return;
    }
    scadaPickerChainLayerGroup.clearLayers();
    const feeder = state.form?.feeders?.find((f) => f.id === state.scadaPinPickerFeederId);
    if (!feeder) return;
    const pins = readBranchScadaPinsList().filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    const matched = matchScadaPinsForFeederOr(pins, feeder);
    const coords = traceScadaCorridorBetweenPinsOr(pins, matched, feeder.feederName);
    if (coords.length >= 2) {
      L.polyline(coords, {
        color: '#ef4444',
        weight: 6,
        opacity: 0.92
      }).addTo(scadaPickerChainLayerGroup);
    }
    matched.forEach((p, idx) => {
      L.circleMarker([p.lat, p.lon], {
        radius: 10,
        color: '#fef08a',
        weight: 2.5,
        fillColor: '#dc2626',
        fillOpacity: 0.95
      })
        .bindTooltip(`${idx + 1}. ${p.code}`, { permanent: false, direction: 'top' })
        .addTo(scadaPickerChainLayerGroup);
    });
  }

  async function renderScadaPinPickerLeafletMap() {
    const doc = root.document;
    const container = doc?.getElementById?.('orScadaPickerLeafletMap');
    const hint = doc?.getElementById?.('orScadaMapStatusHint');
    if (!container) return;

    const L = await ensureLeafletReadyOr();
    if (!L) {
      renderOfflineSvgScadaPickerMap(container, hint);
      return;
    }
    delete container.dataset.orOfflineSvgMap;

    if (!scadaPickerMapInstance) {
      scadaPickerMapInstance = L.map(container, {
        zoomControl: true,
        attributionControl: false,
        fadeAnimation: false,
        zoomAnimation: false,
        markerZoomAnimation: false
      }).setView([13.095, 101.08], 12);

      L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20
      }).addTo(scadaPickerMapInstance);

      scadaPickerBaseLayerGroup = L.layerGroup().addTo(scadaPickerMapInstance);
      scadaPickerChainLayerGroup = L.layerGroup().addTo(scadaPickerMapInstance);
    }

    safeSetTimeout(() => {
      try { scadaPickerMapInstance.invalidateSize(); } catch (_e) {}
    }, 80);

    scadaPickerBaseLayerGroup.clearLayers();
    scadaPickerChainLayerGroup.clearLayers();

    const branch = getActiveBranch();
    const pins = readBranchScadaPinsList(branch).filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );

    if (!pins.length) {
      if (hint) {
        hint.textContent = `ℹ️ ยังไม่มีหมุดพิกัดผังวงจร SCADA ในสาขา ${branch} (สามารถพิมพ์รหัสอุปกรณ์เอง หรือเพิ่มหมุดในหน้าผังวงจร SCADA ได้)`;
      }
      return;
    }

    const byId = new Map(pins.map((p) => [p.id, p]));
    // Render SCADA circuit lines
    pins.forEach((p) => {
      if (Array.isArray(p.scadaLines)) {
        p.scadaLines.forEach((edge) => {
          const dst = byId.get(edge.to);
          if (!dst) return;
          const pts = [[p.lat, p.lon], ...(edge.w || []), [dst.lat, dst.lon]];
          const is115 = p.voltage === '115kV' || dst.voltage === '115kV';
          L.polyline(pts, {
            color: edge.col || (is115 ? '#fbbf24' : '#38bdf8'),
            weight: is115 ? 3.5 : 2.4,
            opacity: 0.85,
            dashArray: edge.off || p.switchState === 'O' ? '6, 6' : null
          }).addTo(scadaPickerBaseLayerGroup);
        });
      }
      if (Array.isArray(p.rawPolylines)) {
        p.rawPolylines.forEach((poly) => {
          const is115 = p.voltage === '115kV';
          L.polyline(poly, {
            color: is115 ? '#fbbf24' : '#38bdf8',
            weight: is115 ? 3.2 : 2.2,
            opacity: 0.82
          }).addTo(scadaPickerBaseLayerGroup);
        });
      }
    });

    const feeder = state.form?.feeders?.find((f) => f.id === state.scadaPinPickerFeederId);
    const preferredCircuit = String(feeder?.feederName || '').trim().toLowerCase();
    const boundsPts = [];
    const preferredPts = [];

    pins.forEach((p) => {
      const is115 = p.voltage === '115kV';
      const isPref = preferredCircuit && String(p.circuit || '').toLowerCase() === preferredCircuit;
      boundsPts.push([p.lat, p.lon]);
      if (isPref) preferredPts.push([p.lat, p.lon]);

      const marker = L.circleMarker([p.lat, p.lon], {
        radius: isPref ? 8.5 : 7,
        color: is115 ? '#fbbf24' : '#38bdf8',
        weight: 2.2,
        fillColor: p.switchState === 'O' ? '#0f172a' : (is115 ? '#f59e0b' : '#0284c7'),
        fillOpacity: 0.95
      });

      marker.bindTooltip(
        `<button type="button" data-or-map-pin-id="${escapeHtml(p.id)}" aria-label="เลือกหมุด ${escapeHtml(p.code)}" style="all:unset;cursor:pointer;display:inline-block;">${escapeHtml(p.code)}${p.circuit ? ` (${escapeHtml(p.circuit)})` : ''}</button>`,
        {
          permanent: pins.length <= 40 || isPref,
          interactive: true,
          direction: 'top',
          offset: [0, -6],
          className: is115 ? 'or-scada-pin-tip or-scada-pin-tip-115' : 'or-scada-pin-tip'
        }
      );

      marker.on('click', () => {
        appendPinFromScadaMapToFeeder(state.scadaPinPickerFeederId, p, p.id);
      });

      marker.addTo(scadaPickerBaseLayerGroup);
    });

    if (!container._orTooltipDelegationBound) {
      container._orTooltipDelegationBound = true;
      container.addEventListener('click', (ev) => {
        const btn = ev.target?.closest?.('[data-or-map-pin-id]');
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const pid = btn.getAttribute('data-or-map-pin-id');
        const pinObj = readBranchScadaPinsList(getActiveBranch()).find((x) => x.id === pid);
        if (pinObj) {
          appendPinFromScadaMapToFeeder(state.scadaPinPickerFeederId, pinObj, pinObj.id);
        }
      });
    }

    refreshScadaPickerHighlightChainLayer();

    const fitPts = preferredPts.length >= 2 ? preferredPts : boundsPts;
    if (fitPts.length >= 2) {
      safeSetTimeout(() => {
        try {
          scadaPickerMapInstance.invalidateSize();
          scadaPickerMapInstance.fitBounds(fitPts, { padding: [56, 56], maxZoom: 15 });
        } catch (_e) {}
      }, 110);
    } else if (fitPts.length === 1) {
      scadaPickerMapInstance.setView(fitPts[0], 14);
    }

    if (hint) {
      hint.textContent = `💡 แสดงหมุดผังวงจร SCADA ของ ${branch} จำนวน ${pins.length} จุด — แตะที่หมุดหรือป้ายชื่อสวิตช์บนแผนที่เพื่อต่อท้ายแนวขอดับไฟได้เลย`;
    }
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
            <div class="text-[11px] text-slate-500 truncate">${escapeHtml(p.name)}${p.circuit ? ` · วงจร ${escapeHtml(p.circuit)}` : ''}${p.voltage ? ` · ${escapeHtml(p.voltage)}` : ''}</div>
          </div>
          <span class="text-[11px] font-bold text-sky-700 shrink-0">+ ต่อท้าย "ถึง"</span>
        </button>
      `
      )
      .join('');
  }

  function captureOrGenerateScadaDiagramIntoPage2(boundsOpt, openAnnotateAfter) {
    if (!state.form) return false;
    const branch = getActiveBranch();
    const normBounds = boundsOpt ? normalizeDiagramBoundsObj(boundsOpt) : null;
    state.form.includeDiagramPage2 = true;
    state.form.diagramBgSource = normBounds ? 'live_capture' : 'auto';
    state.form.diagramBounds = normBounds;
    const dataUrl = generateScadaOutageDiagramDataUrl(state.form, {
      branch,
      style: state.form.diagramStyle || 'official_white',
      bounds: normBounds
    });
    if (dataUrl) {
      state.form.diagramBgImage = dataUrl;
      state.form._diagramFingerprint = computeDiagramTopoFingerprint(state.form, branch);
      state.form.diagramTopoSnap = buildCompactDiagramTopoSnapForForm(state.form, branch) || state.form.diagramTopoSnap || null;
      if (state.currentRecordId) {
        saveDiagramBgImageToLocalCache(state.currentRecordId, dataUrl);
      }
    }
    syncFormInputsFromState();
    showToast('📸 ดึงรูปจุดไฟดับเข้าแผ่นที่ 2 (A4 แนวนอน) เรียบร้อยแล้ว');
    if (openAnnotateAfter) {
      openDiagramAnnotateModal();
    }
    return true;
  }

  function captureLiveScadaWindowIntoPage2(scadaWin) {
    let bounds = null;
    try {
      const lMap = scadaWin?.__labeledLeafletMap;
      if (lMap && typeof lMap.getBounds === 'function') {
        const b = lMap.getBounds();
        bounds = {
          south: b.getSouth(),
          north: b.getNorth(),
          west: b.getWest(),
          east: b.getEast()
        };
      }
    } catch (_e) {}

    try {
      if (typeof root.closePmScadaReturnAndRestore === 'function') {
        root.closePmScadaReturnAndRestore();
      }
    } catch (_e) {}

    const ov = root.document?.getElementById?.('peaOutageRadioOverlay');
    if (ov && state.isOpen && !isHostLoginBlocking()) {
      ov.classList.remove('hidden');
    }
    captureOrGenerateScadaDiagramIntoPage2(bounds, true);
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
      extraActionLabel: '📸 จับภาพผังนี้เข้าแผ่นที่ 2 (A4 แนวนอน)',
      onExtraActionCallback: (scadaWin) => {
        captureLiveScadaWindowIntoPage2(scadaWin);
      },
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

  // ================= Electronic Signature Pad (ผจก.กฟส. & จุดเล็กท้าย จฟ.7 - ร.29) =================
  let sigPadDrawing = false;
  let sigPadHasInk = false;
  let sigPadBound = false;

  function ensureSignaturePadEventsBound() {
    if (sigPadBound) return;
    const doc = root.document;
    const canvas = doc?.getElementById?.('orSigPadCanvas');
    if (!canvas) return;
    sigPadBound = true;

    const getPt = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = ev.touches?.[0]?.clientX ?? ev.clientX ?? 0;
      const clientY = ev.touches?.[0]?.clientY ?? ev.clientY ?? 0;
      return [
        ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
        ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height
      ];
    };

    const startDraw = (ev) => {
      ev.preventDefault();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      sigPadDrawing = true;
      sigPadHasInk = true;
      const [x, y] = getPt(ev);
      ctx.strokeStyle = state.sigPenColor || '#1e3a8a';
      ctx.lineWidth = state.activeSignatureSlot === 'footer' ? 2.6 : 2.9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.1, y + 0.1);
      ctx.stroke();
    };

    const moveDraw = (ev) => {
      if (!sigPadDrawing) return;
      ev.preventDefault();
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const [x, y] = getPt(ev);
      ctx.lineTo(x, y);
      ctx.stroke();
    };

    const endDraw = () => {
      sigPadDrawing = false;
    };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    root.addEventListener?.('mouseup', endDraw);
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    canvas.addEventListener('touchend', endDraw);
  }

  function clearSigPadCanvas() {
    const canvas = root.document?.getElementById?.('orSigPadCanvas');
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    sigPadHasInk = false;
  }

  async function openSignaturePadModal(slotKey) {
    if (isViewerReadOnly() && !hasActiveIncomingSignTokenAccess()) {
      showToast('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถลงลายเซ็นได้');
      return;
    }
    const doc = root.document;
    const modal = doc?.getElementById?.('orSignaturePadModal');
    if (!modal || !state.form) return;
    state.activeSignatureSlot = slotKey === 'footer' ? 'footer' : 'manager';
    ensureSignaturePadEventsBound();
    clearSigPadCanvas();

    const titleEl = doc.getElementById('orSigPadModalTitle');
    const hintEl = doc.getElementById('orSigPadSlotHint');
    if (state.activeSignatureSlot === 'footer') {
      if (titleEl) titleEl.textContent = '✍️ เซ็นกำกับจุดเล็กต่อท้าย "จฟ.7 - ร.29"';
      if (hintEl) hintEl.textContent = 'จุดนี้จะแสดงเฉพาะรูปลายเซ็นขนาดเล็กต่อท้ายคำว่า "จฟ.7 - ร.29" เท่านั้น (ไม่มีชื่อกำกับ ไม่มีวงเล็บ)';
    } else {
      const signer = state.form.signerName || state.form.senderName || 'ผู้ส่ง';
      const pos = state.form.signerPos || state.form.senderPos || 'ผจก.กฟส.';
      if (titleEl) titleEl.textContent = `✍️ ลงลายเซ็นอิเล็กทรอนิกส์ (${pos})`;
      if (hintEl) hintEl.textContent = `ลายเซ็นจะแสดงเหนือชื่อ (${signer}) ตำแหน่ง ${pos}`;
    }

    const existingUrl = state.activeSignatureSlot === 'footer' ? state.form.footerMiniSig : state.form.managerSig;
    if (existingUrl) {
      const img = await loadImageForCanvasOr(existingUrl, 1200);
      const canvas = doc.getElementById('orSigPadCanvas');
      const ctx = canvas?.getContext?.('2d');
      if (img && canvas && ctx) {
        const ratio = Math.min((canvas.width - 24) / (img.naturalWidth || 200), (canvas.height - 20) / (img.naturalHeight || 80));
        const dw = Math.round((img.naturalWidth || 200) * ratio);
        const dh = Math.round((img.naturalHeight || 80) * ratio);
        ctx.drawImage(img, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh);
        sigPadHasInk = true;
      }
    }

    modal.classList.remove('hidden');
  }

  function closeSignaturePadModal() {
    root.document?.getElementById?.('orSignaturePadModal')?.classList.add('hidden');
  }

  function exportTrimmedSignaturePngDataUrl(sourceCanvas, maxWidthPx, maxHeightPx) {
    if (!sourceCanvas) return '';
    const ctx = sourceCanvas.getContext('2d');
    if (!ctx) return '';
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const imgData = ctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = imgData[(y * w + x) * 4 + 3];
        if (alpha > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return '';
    const pad = 6;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);

    const maxW = maxWidthPx || 320;
    const maxH = maxHeightPx || 110;
    const ratio = Math.min(1, maxW / sw, maxH / sh);
    const out = root.document.createElement('canvas');
    out.width = Math.max(16, Math.round(sw * ratio));
    out.height = Math.max(12, Math.round(sh * ratio));
    out.getContext('2d').drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function confirmSignaturePadSelection() {
    if (!state.form) return;
    const slotKey = state.activeSignatureSlot === 'footer' ? 'footer' : 'manager';
    const canvas = root.document?.getElementById?.('orSigPadCanvas');
    const trimmed = sigPadHasInk
      ? exportTrimmedSignaturePngDataUrl(
          canvas,
          slotKey === 'footer' ? 220 : 340,
          slotKey === 'footer' ? 76 : 115
        )
      : '';

    const clearTargetId = String(state.currentRecordId || '__draft__');
    const sigActionMs = Date.now();
    if (slotKey === 'footer') {
      state.form.footerMiniSig = trimmed;
      state.form.footerMiniSigSignedAtMs = trimmed ? sigActionMs : 0;
      state.form.footerMiniSigClearedAtMs = trimmed ? 0 : sigActionMs;
      state._explicitClearedFootSigForId = trimmed ? '' : clearTargetId;
    } else {
      state.form.managerSig = trimmed;
      state.form.managerSigSignedAtMs = trimmed ? sigActionMs : 0;
      state.form.managerSigClearedAtMs = trimmed ? 0 : sigActionMs;
      state._explicitClearedMgrSigForId = trimmed ? '' : clearTargetId;
    }
    closeSignaturePadModal();
    renderA4LivePreview();

    const incomingCtx = state.__incomingSignTokenCtx;
    const hasTokenPost = Boolean(
      incomingCtx &&
        incomingCtx.recordId === state.currentRecordId &&
        (incomingCtx.signToken || incomingCtx.shortCode) &&
        trimmed
    );
    if (hasTokenPost) {
      const tokenPayload = {
        action: 'submitOutageRadioSignature',
        group: incomingCtx.branch || getActiveBranch(),
        recordId: incomingCtx.recordId,
        signToken: incomingCtx.signToken || '',
        shortCode: incomingCtx.shortCode || '',
        signedBy: getCurrentUsername() || state.form.signerName || state.form.senderName || 'Electronic Sign'
      };
      if (slotKey === 'footer') tokenPayload.footerMiniSig = trimmed;
      else tokenPayload.managerSig = trimmed;
      postGasActionForBranch(tokenPayload, tokenPayload.group, 20000, incomingCtx.gasId)
        .then((out) => {
          if (out && out.json && out.json.ok) {
            if (out.json.record) {
              upsertFetchedRecordIntoLocalStore(normalizeSavedOutageRecord(out.json.record, tokenPayload.group));
            }
            showToast('✅ บันทึกลายเซ็นอิเล็กทรอนิกส์เข้าระบบคลาวด์เรียบร้อยแล้ว!');
          }
        })
        .catch(() => {});
    }

    if (state.currentRecordId && !isViewerReadOnly()) {
      saveCurrentFormRecord({
        silent: true,
        allowDraftForShare: true,
        skipAutoPush: hasTokenPost
      });
    }
    showToast(trimmed ? '✍️ บันทึกลายเซ็นอิเล็กทรอนิกส์ลงเอกสารแล้ว' : '🗑️ ล้างลายเซ็นแล้ว');
  }

  function handleSigFileInputUpload(fileObj) {
    if (!fileObj || typeof root.FileReader !== 'function') return;
    const reader = new root.FileReader();
    reader.onload = async () => {
      const img = await loadImageForCanvasOr(String(reader.result || ''), 2000);
      const canvas = root.document?.getElementById?.('orSigPadCanvas');
      const ctx = canvas?.getContext?.('2d');
      if (!img || !canvas || !ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const ratio = Math.min((canvas.width - 20) / (img.naturalWidth || 200), (canvas.height - 16) / (img.naturalHeight || 80));
      const dw = Math.round((img.naturalWidth || 200) * ratio);
      const dh = Math.round((img.naturalHeight || 80) * ratio);
      ctx.drawImage(img, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh);
      sigPadHasInk = true;
    };
    reader.readAsDataURL(fileObj);
  }

  // ================= LINE Share Link Modal for Electronic Signature =================
  function encodeCompactSignSummaryBase64(formObj) {
    try {
      const d = formObj || {};
      const mini = {
        sub: String(d.substation || '').slice(0, 45),
        br: String(d.peaBranch || '').slice(0, 30),
        dt: String(d.outageDateText || d.docDateText || '').slice(0, 50),
        ts: String(d.timeStart || '').slice(0, 12),
        te: String(d.timeEnd || '').slice(0, 12),
        wk: String(d.workDesc || '').slice(0, 110),
        sn: String(d.signerName || d.senderName || '').slice(0, 55),
        sp: String(d.signerPos || d.senderPos || '').slice(0, 45),
        fd: (d.feeders || []).slice(0, 4).map((f) => formatOutageAreaLine(f).slice(0, 85))
      };
      const json = JSON.stringify(mini);
      if (typeof root.btoa === 'function') {
        return root.btoa(unescape(encodeURIComponent(json)));
      }
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(json, 'utf8').toString('base64');
      }
    } catch (_e) {}
    return '';
  }

  function decodeCompactSignSummaryBase64(b64Str) {
    const raw = String(b64Str || '').trim();
    if (!raw) return null;
    try {
      let json = '';
      if (typeof root.atob === 'function') {
        json = decodeURIComponent(escape(root.atob(raw)));
      } else if (typeof Buffer !== 'undefined') {
        json = Buffer.from(raw, 'base64').toString('utf8');
      }
      const parsed = JSON.parse(json);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_e) {
      return null;
    }
  }

  const KNOWN_SIGN_GAS_PRESETS = Object.freeze({
    '0': 'AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI',
    '1': 'AKfycbzNiV4tHcvUjbG1EdAn9DBGj6wt2FogjykZRnZl9vCQkNYj06acvMEB2JwNI37lT00fww'
  });

  function resolveSignGasPresetCode(gasId) {
    const clean = String(gasId || '').trim();
    if (!clean) return '0';
    const keys = Object.keys(KNOWN_SIGN_GAS_PRESETS);
    for (let i = 0; i < keys.length; i++) {
      if (KNOWN_SIGN_GAS_PRESETS[keys[i]] === clean) return keys[i];
    }
    return 'x';
  }

  function resolveGasIdFromPresetCode(nodeChar, explicitGidParam) {
    const explicit = extractGasDeploymentIdFromUrl(buildValidatedGasUrlFromDeploymentId(explicitGidParam || ''));
    if (explicit) return explicit;
    const c = String(nodeChar || '').trim();
    if (c && Object.prototype.hasOwnProperty.call(KNOWN_SIGN_GAS_PRESETS, c)) {
      return KNOWN_SIGN_GAS_PRESETS[c];
    }
    return '';
  }

  function encodeBytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    let b64 = '';
    if (typeof root.btoa === 'function') b64 = root.btoa(bin);
    else if (typeof Buffer !== 'undefined') b64 = Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function decodeBase64UrlToBytes(b64u) {
    const raw = String(b64u || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!raw) return new Uint8Array(0);
    const padLen = (4 - (raw.length % 4)) % 4;
    const padded = raw + '='.repeat(padLen);
    if (typeof root.atob === 'function') {
      const bin = root.atob(padded);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(padded, 'base64'));
    }
    return new Uint8Array(0);
  }

  function encodeUtf8ToBase64Url(str) {
    const s = String(str || '');
    if (!s) return '';
    try {
      if (typeof TextEncoder === 'function') {
        return encodeBytesToBase64Url(new TextEncoder().encode(s));
      }
      const utf8Bin = unescape(encodeURIComponent(s));
      const bytes = new Uint8Array(utf8Bin.length);
      for (let i = 0; i < utf8Bin.length; i++) bytes[i] = utf8Bin.charCodeAt(i) & 0xff;
      return encodeBytesToBase64Url(bytes);
    } catch (_e) {
      return '';
    }
  }

  function decodeBase64UrlToUtf8(b64u) {
    const raw = String(b64u || '').trim();
    if (!raw) return '';
    try {
      const bytes = decodeBase64UrlToBytes(raw);
      if (!bytes.length) return '';
      if (typeof TextDecoder === 'function') {
        return new TextDecoder('utf-8').decode(bytes);
      }
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return decodeURIComponent(escape(bin));
    } catch (_e) {
      return '';
    }
  }

  function compressRecordIdForUrl(recId) {
    const s = String(recId || '').trim();
    if (s.startsWith('or_') && /^[A-Za-z0-9_-]+$/.test(s.slice(3))) {
      return s.slice(3);
    }
    return '~' + s;
  }

  function decompressRecordIdFromUrl(compactId) {
    const s = String(compactId || '').trim();
    if (!s) return '';
    if (s.startsWith('~')) return s.slice(1);
    return s.startsWith('or_') ? s : 'or_' + s;
  }

  function compressSignTokenForUrl(signToken) {
    const s = String(signToken || '').trim();
    if (/^[0-9a-f]{32}$/.test(s)) {
      const bytes = new Uint8Array(16);
      for (let i = 0; i < 16; i++) {
        bytes[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
      }
      return encodeBytesToBase64Url(bytes);
    }
    return '~' + s.replace(/\./g, '%2E');
  }

  function decompressSignTokenFromUrl(compactTok) {
    const s = String(compactTok || '').trim();
    if (!s) return '';
    if (s.startsWith('~')) return s.slice(1).replace(/%2E/gi, '.');
    if (/^[A-Za-z0-9_-]{22}$/.test(s)) {
      const bytes = decodeBase64UrlToBytes(s);
      if (bytes.length === 16) {
        let hex = '';
        for (let i = 0; i < 16; i++) hex += bytes[i].toString(16).padStart(2, '0');
        return hex;
      }
    }
    return s;
  }

  function normalizeShortSignBaseUrl(rawHref) {
    const rawBase = String(rawHref || root.location?.href || 'http://localhost:3000/').split('#')[0].split('?')[0];
    const indexMapped = /\/(?:page2|outage-map|meter-form|tx-load-form)\.html$/i.test(rawBase)
      ? rawBase.replace(/\/[^/]+$/, '/index.html')
      : rawBase;
    if (/^https?:\/\//i.test(indexMapped) && /\/index\.html$/i.test(indexMapped)) {
      return indexMapped.replace(/\/index\.html$/i, '/');
    }
    return indexMapped;
  }

  function buildOutageRadioSignShareUrl(recordObj, slotKey, baseOriginHrefOpt, buildOpts) {
    const rec = recordObj && typeof recordObj === 'object' ? recordObj : null;
    if (!rec || !rec.id) return '';
    const opts = buildOpts && typeof buildOpts === 'object' ? buildOpts : {};
    const grp = normalizeBranchName(rec.ownerGroup) || getActiveBranch();
    const d = rec.data || {};
    const signToken = String(d.signToken || '').trim() || generateRandomSignToken();
    const signShortCode = /^[A-Za-z0-9]{8,16}$/.test(String(d.signShortCode || '').trim())
      ? String(d.signShortCode).trim()
      : generateRandomSignShortCode();
    const slot = slotKey === 'manager' || slotKey === 'footer' ? slotKey : 'both';
    const activeGasId = extractGasDeploymentIdFromUrl(resolveBranchCloudApiUrl(grp));

    if (opts.legacyFull === true) {
      const rawBase = String(baseOriginHrefOpt || root.location?.href || 'http://localhost:3000/index.html').split('#')[0].split('?')[0];
      const legacyBase = /\/(?:page2|outage-map|meter-form|tx-load-form)\.html$/i.test(rawBase)
        ? rawBase.replace(/\/[^/]+$/, '/index.html')
        : rawBase;
      const summaryB64 = encodeCompactSignSummaryBase64(d);
      return (
        `${legacyBase}?or_sign=${encodeURIComponent(rec.id)}` +
        `&grp=${encodeURIComponent(grp)}` +
        `&slot=${encodeURIComponent(slot)}` +
        `&st=${encodeURIComponent(signToken)}` +
        (activeGasId ? `&gid=${encodeURIComponent(activeGasId)}` : '') +
        (summaryB64 ? `&ors=${encodeURIComponent(summaryB64)}` : '')
      );
    }

    const basePage = normalizeShortSignBaseUrl(baseOriginHrefOpt);
    const nodeChar = resolveSignGasPresetCode(activeGasId);
    const slotChar = slot === 'manager' ? 'm' : slot === 'footer' ? 'f' : 'b';
    const grpB64 = grp && grp !== 'กฟส.บึง' ? encodeUtf8ToBase64Url(grp) : '';
    const grpSuffix = grpB64 ? `&g=${encodeURIComponent(grpB64)}` : '';
    const gidSuffix = nodeChar === 'x' && activeGasId ? `&gid=${encodeURIComponent(activeGasId)}` : '';
    const verifiedCode = state.__verifiedShortCodeByRecId ? state.__verifiedShortCodeByRecId[rec.id] : '';
    const useShortCode =
      opts.useShortCode === true ||
      (opts.useShortCode !== false && Boolean(signShortCode && verifiedCode === signShortCode));

    if (useShortCode) {
      return `${basePage}?r29=${nodeChar}${slotChar}${signShortCode}${grpSuffix}${gidSuffix}`;
    }

    const compactRecId = compressRecordIdForUrl(rec.id);
    const compactTok = compressSignTokenForUrl(signToken);
    return `${basePage}?r29=${nodeChar}${slotChar}.${encodeURIComponent(compactRecId)}.${encodeURIComponent(compactTok)}${grpSuffix}${gidSuffix}`;
  }

  function parseOutageRadioSignQueryParams(rawSearchStr) {
    const rawSearch = String(rawSearchStr || '').trim();
    if (!rawSearch || (!rawSearch.includes('r29=') && !rawSearch.includes('or_sign='))) return null;
    let params;
    try {
      const UrlParamsCtor = root.URLSearchParams || (typeof URLSearchParams === 'function' ? URLSearchParams : null);
      if (!UrlParamsCtor) return null;
      params = new UrlParamsCtor(rawSearch);
    } catch (_e) {
      return null;
    }

    const r29Val = String(params.get('r29') || '').trim();
    if (r29Val.length >= 4) {
      const nodeChar = r29Val.charAt(0);
      const slotChar = r29Val.charAt(1);
      const slot = slotChar === 'f' ? 'footer' : slotChar === 'b' ? 'both' : 'manager';
      const decodedGrp = params.get('g') ? decodeBase64UrlToUtf8(params.get('g')) : '';
      const branch = normalizeBranchName(decodedGrp || params.get('grp') || '') || 'กฟส.บึง';
      const gasId = resolveGasIdFromPresetCode(nodeChar, params.get('gid') || '');
      const fallbackSummary = decodeCompactSignSummaryBase64(params.get('ors') || '');

      if (r29Val.charAt(2) === '.') {
        const rest = r29Val.slice(3);
        const lastDot = rest.lastIndexOf('.');
        if (lastDot <= 0 || lastDot >= rest.length - 1) return null;
        const recId = decompressRecordIdFromUrl(rest.slice(0, lastDot));
        const signToken = decompressSignTokenFromUrl(rest.slice(lastDot + 1));
        if (!recId) return null;
        return {
          mode: 'compact',
          recId,
          shortCode: '',
          signToken,
          slot,
          branch,
          gasId,
          fallbackSummary
        };
      }

      const shortCode = r29Val.slice(2);
      if (/^[A-Za-z0-9]{8,16}$/.test(shortCode)) {
        return {
          mode: 'short',
          recId: '',
          shortCode,
          signToken: '',
          slot,
          branch,
          gasId,
          fallbackSummary
        };
      }
      return null;
    }

    const legacyRecId = String(params.get('or_sign') || '').trim();
    if (!legacyRecId) return null;
    return {
      mode: 'legacy',
      recId: legacyRecId,
      shortCode: '',
      signToken: String(params.get('st') || '').trim(),
      slot: String(params.get('slot') || 'manager').trim(),
      branch: normalizeBranchName(params.get('grp')) || getActiveBranch(),
      gasId: extractGasDeploymentIdFromUrl(buildValidatedGasUrlFromDeploymentId(params.get('gid') || '')),
      fallbackSummary: decodeCompactSignSummaryBase64(params.get('ors') || '')
    };
  }

  function refreshLineShareModalLinks(savedRec) {
    const doc = root.document;
    if (!doc || !savedRec) return;
    const slotSel = doc.getElementById('orLineShareSlotSelect');
    const urlInp = doc.getElementById('orLineShareUrlInput');
    const lineAnchor = doc.getElementById('orLineDirectShareAnchor');
    const slot = String(slotSel?.value || state.shareSignTargetSlot || 'both');
    state.shareSignTargetSlot = slot;
    const shareUrl = buildOutageRadioSignShareUrl(savedRec, slot);
    if (urlInp) urlInp.value = shareUrl;
    if (lineAnchor) {
      const rd = savedRec.data || {};
      const msg =
        `ขออนุญาตส่งใบวิทยุขอดับไฟฟ้า (จฟ.7 - ร.29) เพื่อลงลายเซ็นอิเล็กทรอนิกส์\n` +
        `สฟฟ.${rd.substation || '-'} (${rd.outageDateText || rd.docDateText || '-'})\n` +
        `${shareUrl}`;
      lineAnchor.href = `https://line.me/R/share?text=${encodeURIComponent(msg)}`;
    }
  }

  function setLineShareModalSyncState(mode, message) {
    const doc = root.document;
    if (!doc) return;
    const box = doc.getElementById('orLineShareCloudSyncBox');
    const txt = doc.getElementById('orLineShareCloudSyncText');
    const retryBtn = doc.getElementById('orRetryLineShareSyncBtn');
    const copyBtn = doc.getElementById('orCopyLineShareUrlBtn');
    const lineAnchor = doc.getElementById('orLineDirectShareAnchor');
    if (txt && message) txt.textContent = message;
    if (box) {
      if (mode === 'ok') {
        box.className = 'p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 flex items-center justify-between gap-2';
        if (txt) txt.className = 'font-bold text-emerald-800';
      } else if (mode === 'error') {
        box.className = 'p-2.5 rounded-xl border border-amber-300 bg-amber-50 flex items-center justify-between gap-2';
        if (txt) txt.className = 'font-bold text-amber-900';
      } else {
        box.className = 'p-2.5 rounded-xl border border-purple-200 bg-purple-50 flex items-center justify-between gap-2';
        if (txt) txt.className = 'font-bold text-purple-800';
      }
    }
    if (retryBtn) retryBtn.classList.toggle('hidden', mode !== 'error');
    const lockButtons = mode === 'syncing';
    if (copyBtn) {
      copyBtn.disabled = lockButtons;
      copyBtn.classList.toggle('opacity-50', lockButtons);
      copyBtn.classList.toggle('pointer-events-none', lockButtons);
    }
    if (lineAnchor) {
      lineAnchor.setAttribute('aria-disabled', lockButtons ? 'true' : 'false');
      lineAnchor.classList.toggle('opacity-50', lockButtons);
      lineAnchor.classList.toggle('pointer-events-none', lockButtons);
    }
  }

  async function verifyCloudOutageRadioShortCode(branchName, expectedRecId, shortCode) {
    const cleanCode = String(shortCode || '').trim();
    if (!/^[A-Za-z0-9]{8,16}$/.test(cleanCode)) return false;
    const safeGrp = normalizeBranchName(branchName) || 'กฟส.บึง';
    let apiUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!apiUrl || typeof root.fetch !== 'function') return false;
    for (let hop = 0; hop < 2; hop++) {
      const sep = apiUrl.includes('?') ? '&' : '?';
      const url =
        `${apiUrl}${sep}action=getOutageRadioForSign` +
        `&group=${encodeURIComponent(safeGrp)}` +
        `&sc=${encodeURIComponent(cleanCode)}` +
        `&probe=1` +
        `&_t=${Date.now()}`;
      const res = await orFetchWithTimeout(url, { method: 'GET' }, 7000);
      const json = res ? await res.json().catch(() => null) : null;
      if (json && json.wrongNode === true && json.targetApiUrl && hop === 0 && isTrustedGasHopUrl(json.targetApiUrl)) {
        apiUrl = String(json.targetApiUrl).trim();
        continue;
      }
      if (json && json.ok && json.shortReady === true && (!expectedRecId || !json.recordId || json.recordId === expectedRecId)) {
        return true;
      }
      break;
    }
    return false;
  }

  async function syncActiveShareRecordToCloud() {
    const rec = state.__activeShareRecord;
    if (!rec) return false;
    setLineShareModalSyncState('syncing', '⏳ กำลังซิงค์ใบวิทยุและสร้างลิงก์สั้นขึ้นระบบคลาวด์ กรุณารอสักครู่...');
    const ok = await pushBranchOutageRadioShardToCloud(rec.ownerGroup).catch(() => false);
    if (ok) {
      const sc = String(rec.data?.signShortCode || '').trim();
      if (/^[A-Za-z0-9]{8,16}$/.test(sc)) {
        const shortReady = await verifyCloudOutageRadioShortCode(rec.ownerGroup, rec.id, sc).catch(() => false);
        if (shortReady) {
          if (!state.__verifiedShortCodeByRecId) state.__verifiedShortCodeByRecId = {};
          state.__verifiedShortCodeByRecId[rec.id] = sc;
          refreshLineShareModalLinks(rec);
        }
      }
      setLineShareModalSyncState('ok', '✅ ซิงค์ขึ้นระบบคลาวด์เรียบร้อย! ส่งลิงก์สั้นเข้า LINE ให้ผู้รับเซ็นข้ามเครื่องได้ทันที');
      return true;
    }
    setLineShareModalSyncState(
      'error',
      '⚠️ ยังซิงค์เอกสารขึ้นคลาวด์ไม่สำเร็จ — กรุณากด "ซิงค์อีกครั้ง" ก่อนส่งลิงก์ เพื่อให้ผู้รับเซ็นเข้าระบบได้'
    );
    return false;
  }

  function openLineShareSignModalForRecord(recId) {
    if (isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชมไม่สามารถสร้างลิงก์ขออนุมัติลายเซ็นได้');
      return;
    }
    const cleanId = String(recId || '').trim();
    const all = readAllSavedRecordsRaw();
    const idx = all.findIndex((r) => r && !r._deleted && r.id === cleanId);
    if (idx < 0) {
      showToast('⚠️ ไม่พบเอกสารที่ต้องการสร้างลิงก์');
      return;
    }
    const target = all[idx];
    let mutated = false;
    if (!target.data) target.data = {};
    if (!target.data.signToken) {
      target.data.signToken = generateRandomSignToken();
      mutated = true;
    }
    if (!/^[A-Za-z0-9]{8,16}$/.test(String(target.data.signShortCode || ''))) {
      target.data.signShortCode = generateRandomSignShortCode();
      mutated = true;
    }
    if (mutated) {
      target.updatedAtMs = Date.now();
      target.updatedAt = new Date(target.updatedAtMs).toISOString();
      all[idx] = target;
      writeAllSavedRecordsRaw(all);
    }
    state.__activeShareRecord = target;
    const modal = root.document?.getElementById?.('orLineShareSignModal');
    if (!modal) return;
    refreshLineShareModalLinks(target);
    modal.classList.remove('hidden');
    syncActiveShareRecordToCloud().catch(() => {});
  }

  function openLineShareSignModal() {
    if (isViewerReadOnly()) {
      showToast('🔒 บัญชีผู้ชมไม่สามารถสร้างลิงก์ขออนุมัติลายเซ็นได้');
      return;
    }
    const savedRec = saveCurrentFormRecord({ silent: true, allowDraftForShare: true, skipAutoPush: true });
    if (!savedRec) {
      showToast('⚠️ ไม่สามารถบันทึกใบวิทยุเพื่อสร้างลิงก์แชร์ได้');
      return;
    }
    state.__activeShareRecord = savedRec;
    const doc = root.document;
    const modal = doc?.getElementById?.('orLineShareSignModal');
    if (!modal) return;
    refreshLineShareModalLinks(savedRec);
    modal.classList.remove('hidden');
    syncActiveShareRecordToCloud().catch(() => {});
  }

  function closeLineShareSignModal() {
    root.document?.getElementById?.('orLineShareSignModal')?.classList.add('hidden');
  }

  async function copyLineShareUrlToClipboard() {
    const doc = root.document;
    const inp = doc?.getElementById?.('orLineShareUrlInput');
    const url = String(inp?.value || '').trim();
    if (!url) return false;
    try {
      if (root.navigator?.clipboard?.writeText) {
        await root.navigator.clipboard.writeText(url);
        showToast('📋 คัดลอกลิงก์สำหรับส่งใน LINE เรียบร้อยแล้ว');
        return true;
      }
    } catch (_e) {}
    try {
      inp.focus();
      inp.select();
      doc.execCommand?.('copy');
      showToast('📋 คัดลอกลิงก์สำหรับส่งใน LINE เรียบร้อยแล้ว');
      return true;
    } catch (_e2) {}
    return false;
  }

  // ================= SCADA Diagram Outage Line & Callout Annotation Studio =================
  let annWorkingList = [];
  let annDraftStroke = null;
  let annBgImageCached = null;
  let annCanvasBound = false;

  function updateAnnotateToolbarUI() {
    const doc = root.document;
    if (!doc) return;
    doc.querySelectorAll('[data-or-ann-tool]').forEach((btn) => {
      const active = btn.getAttribute('data-or-ann-tool') === state.annTool;
      btn.className = active
        ? 'px-2.5 py-1 rounded-lg font-bold bg-[#742882] text-white'
        : 'px-2.5 py-1 rounded-lg font-semibold bg-white border border-slate-300 text-slate-700';
    });
    doc.querySelectorAll('[data-or-ann-color]').forEach((btn) => {
      const active = btn.getAttribute('data-or-ann-color') === state.annColor;
      btn.style.outline = active ? '2.5px solid #742882' : 'none';
      btn.style.outlineOffset = '2px';
    });
    const calloutWrap = doc.getElementById('orAnnCalloutInputWrap');
    if (calloutWrap) calloutWrap.classList.toggle('hidden', state.annTool !== 'callout');
    const cntLbl = doc.getElementById('orAnnCountLabel');
    if (cntLbl) cntLbl.textContent = `เส้นที่วาดเพิ่มเติม: ${annWorkingList.length} รายการ`;
  }

  function redrawDiagramAnnotateCanvas() {
    const canvas = root.document?.getElementById?.('orDiagramAnnotateCanvas');
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    if (annBgImageCached) {
      const nw = annBgImageCached.naturalWidth || W;
      const nh = annBgImageCached.naturalHeight || H;
      const ratio = Math.min(W / nw, H / nh);
      const dw = Math.round(nw * ratio);
      const dh = Math.round(nh * ratio);
      ctx.drawImage(annBgImageCached, Math.round((W - dw) / 2), Math.round((H - dh) / 2), dw, dh);
    }
    const toRender = annDraftStroke ? [...annWorkingList, annDraftStroke] : annWorkingList;
    drawDiagramAnnotationsOnCanvas2D(ctx, toRender, 0, 0, W, H, "'Sarabun', 'Prompt', sans-serif");
  }

  function ensureDiagramAnnotateCanvasBound() {
    if (annCanvasBound) return;
    const doc = root.document;
    const canvas = doc?.getElementById?.('orDiagramAnnotateCanvas');
    if (!canvas) return;
    annCanvasBound = true;

    const getNormPt = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = ev.touches?.[0]?.clientX ?? ev.clientX ?? 0;
      const clientY = ev.touches?.[0]?.clientY ?? ev.clientY ?? 0;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      return [Number(nx.toFixed(4)), Number(ny.toFixed(4))];
    };

    const onDown = (ev) => {
      ev.preventDefault();
      const pt = getNormPt(ev);
      if (state.annTool === 'callout') {
        const inp = doc.getElementById('orAnnCalloutTextInput');
        const defaultTxt =
          String(inp?.value || '').trim() ||
          `${state.form?.workDesc || 'พื้นที่ปฏิบัติงาน'}\n${state.form?.outageDateText || state.form?.docDateText || ''}`.trim();
        annWorkingList.push({
          id: uid(),
          type: 'callout',
          color: state.annColor || '#1d4ed8',
          width: 3,
          points: [pt],
          text: defaultTxt
        });
        updateAnnotateToolbarUI();
        redrawDiagramAnnotateCanvas();
        return;
      }
      annDraftStroke = {
        id: uid(),
        type: state.annTool || 'line',
        color: state.annColor || '#000000',
        width: Number(state.annWidth) || 7,
        points: [pt, pt],
        text: ''
      };
      redrawDiagramAnnotateCanvas();
    };

    const onMove = (ev) => {
      if (!annDraftStroke) return;
      ev.preventDefault();
      const pt = getNormPt(ev);
      if (annDraftStroke.type === 'freehand') {
        annDraftStroke.points.push(pt);
      } else {
        annDraftStroke.points[1] = pt;
      }
      redrawDiagramAnnotateCanvas();
    };

    const onUp = () => {
      if (!annDraftStroke) return;
      const pts = annDraftStroke.points;
      if (pts.length >= 2) {
        const dx = Math.abs(pts[pts.length - 1][0] - pts[0][0]);
        const dy = Math.abs(pts[pts.length - 1][1] - pts[0][1]);
        if (dx > 0.006 || dy > 0.006 || pts.length > 3) {
          annWorkingList.push(annDraftStroke);
        }
      }
      annDraftStroke = null;
      updateAnnotateToolbarUI();
      redrawDiagramAnnotateCanvas();
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    root.addEventListener?.('mouseup', onUp);
    canvas.addEventListener('touchstart', onDown, { passive: false });
    canvas.addEventListener('touchmove', onMove, { passive: false });
    canvas.addEventListener('touchend', onUp);
  }

  async function openDiagramAnnotateModal() {
    if (!state.form) return;
    const doc = root.document;
    const modal = doc?.getElementById?.('orDiagramAnnotateModal');
    if (!modal) return;
    state.form.includeDiagramPage2 = true;
    if (state.form.diagramBgSource !== 'upload') {
      refreshAutoDiagramBgIfNeeded(state.form, getActiveBranch());
    }
    annWorkingList = JSON.parse(JSON.stringify(state.form.diagramAnnotations || []));
    annDraftStroke = null;
    ensureDiagramAnnotateCanvasBound();
    annBgImageCached = await loadImageForCanvasOr(resolveEffectiveDiagramBgImage(state.form), 2200);
    const calloutInp = doc.getElementById('orAnnCalloutTextInput');
    if (calloutInp && !calloutInp.value) {
      calloutInp.value = `${state.form.workDesc || 'พื้นที่ปฏิบัติงาน'} ${state.form.outageDateText || ''}`.trim();
    }
    updateAnnotateToolbarUI();
    redrawDiagramAnnotateCanvas();
    modal.classList.remove('hidden');
  }

  function closeDiagramAnnotateModal() {
    annDraftStroke = null;
    root.document?.getElementById?.('orDiagramAnnotateModal')?.classList.add('hidden');
  }

  function commitDiagramAnnotationsToForm() {
    if (!state.form) return;
    state.form.includeDiagramPage2 = true;
    state.form.diagramAnnotations = annWorkingList
      .map((item) => normalizeDiagramAnnotationItem(item))
      .filter(Boolean);
    closeDiagramAnnotateModal();
    syncFormInputsFromState();
    showToast(`✏️ บันทึกเส้นพื้นที่ดับไฟบนแผ่นที่ 2 (${state.form.diagramAnnotations.length} รายการ) แล้ว`);
  }

  function handleDiagramImageFileUpload(fileObj) {
    if (!fileObj || !state.form || typeof root.FileReader !== 'function') return;
    const reader = new root.FileReader();
    reader.onload = async () => {
      const img = await loadImageForCanvasOr(String(reader.result || ''), 3000);
      if (!img) return;
      const cv = root.document.createElement('canvas');
      const maxW = 1600;
      const maxH = 980;
      const ratio = Math.min(1, maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
      cv.width = Math.max(200, Math.round((img.naturalWidth || maxW) * ratio));
      cv.height = Math.max(150, Math.round((img.naturalHeight || maxH) * ratio));
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL('image/jpeg', 0.86);
      state.form.includeDiagramPage2 = true;
      state.form.diagramBgSource = 'upload';
      state.form.diagramBounds = null;
      state.form.diagramTopoSnap = null;
      state.form._diagramFingerprint = '';
      state.form.diagramBgImage = dataUrl;
      if (state.currentRecordId) saveDiagramBgImageToLocalCache(state.currentRecordId, dataUrl);
      syncFormInputsFromState();
      showToast('📷 อัปโหลดรูปผังสังเขปเข้าแผ่นที่ 2 (A4 แนวนอน) แล้ว');
    };
    reader.readAsDataURL(fileObj);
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

    if (passInput) {
      passInput.value = '';
      passInput.classList?.add?.('or-masked-passcode');
    }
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
    overlay.querySelector('#orScadaDoneConfirmBtn')?.addEventListener('click', () => closeScadaPinPickerModal());
    overlay.querySelector('#orScadaTabMapBtn')?.addEventListener('click', () => switchScadaPinPickerTab('map'));
    overlay.querySelector('#orScadaTabListBtn')?.addEventListener('click', () => switchScadaPinPickerTab('list'));
    overlay.querySelector('#orScadaUndoLastTokenBtn')?.addEventListener('click', () => undoLastTokenOnActivePickerFeeder());
    overlay.querySelector('#orScadaPinSearchInput')?.addEventListener('input', (ev) => {
      state.scadaPinPickerQuery = ev.target.value || '';
      renderScadaPinPickerList();
    });

    // Electronic Signature Pad & LINE Share events
    overlay.querySelector('#orShareLineSignBtn')?.addEventListener('click', () => openLineShareSignModal());
    overlay.querySelector('#orShareLineSignInlineBtn')?.addEventListener('click', () => openLineShareSignModal());
    overlay.querySelector('#orCloseLineShareModalBtn')?.addEventListener('click', () => closeLineShareSignModal());
    overlay.querySelector('#orRetryLineShareSyncBtn')?.addEventListener('click', () => {
      syncActiveShareRecordToCloud().catch(() => {});
    });
    overlay.querySelector('#orLineShareSlotSelect')?.addEventListener('change', () => {
      if (state.__activeShareRecord) refreshLineShareModalLinks(state.__activeShareRecord);
    });
    overlay.querySelector('#orCopyLineShareUrlBtn')?.addEventListener('click', () => copyLineShareUrlToClipboard());

    overlay.querySelector('#orCloseSigPadModalBtn')?.addEventListener('click', () => closeSignaturePadModal());
    overlay.querySelector('#orCancelSigPadBtn')?.addEventListener('click', () => closeSignaturePadModal());
    overlay.querySelector('#orClearSigCanvasBtn')?.addEventListener('click', () => clearSigPadCanvas());
    overlay.querySelector('#orConfirmSigPadBtn')?.addEventListener('click', () => confirmSignaturePadSelection());
    overlay.querySelector('#orSigUploadFileInput')?.addEventListener('change', (ev) => {
      const f = ev.target?.files?.[0];
      if (f) handleSigFileInputUpload(f);
      ev.target.value = '';
    });
    overlay.querySelector('#orBtnClearManagerSig')?.addEventListener('click', () => {
      if (!state.form || isViewerReadOnly()) return;
      state.form.managerSig = '';
      state.form.managerSigSignedAtMs = 0;
      state.form.managerSigClearedAtMs = Date.now();
      state._explicitClearedMgrSigForId = String(state.currentRecordId || '__draft__');
      renderA4LivePreview();
      showToast('🗑️ ลบลายเซ็นจุด ผจก.กฟส. แล้ว');
    });
    overlay.querySelector('#orBtnClearFooterSig')?.addEventListener('click', () => {
      if (!state.form || isViewerReadOnly()) return;
      state.form.footerMiniSig = '';
      state.form.footerMiniSigSignedAtMs = 0;
      state.form.footerMiniSigClearedAtMs = Date.now();
      state._explicitClearedFootSigForId = String(state.currentRecordId || '__draft__');
      renderA4LivePreview();
      showToast('🗑️ ลบลายเซ็นจุดเล็กท้าย จฟ.7 - ร.29 แล้ว');
    });

    // Page 2 Landscape A4 SCADA Diagram & Outage Line Annotation Studio events
    overlay.querySelector('#orGenScadaDiagramBtn')?.addEventListener('click', () => {
      captureOrGenerateScadaDiagramIntoPage2(null, false);
    });
    overlay.querySelector('#orSimAndCaptureScadaBtn')?.addEventListener('click', () => {
      launchScadaSimulationFromCurrentForm();
    });
    overlay.querySelector('#orOpenDiagramAnnotateBtn')?.addEventListener('click', () => {
      openDiagramAnnotateModal();
    });
    overlay.querySelector('#orUploadDiagramFileInput')?.addEventListener('change', (ev) => {
      const f = ev.target?.files?.[0];
      if (f) handleDiagramImageFileUpload(f);
      ev.target.value = '';
    });
    overlay.querySelector('#orDiagramStyleSelect')?.addEventListener('change', (ev) => {
      if (!state.form) return;
      state.form.diagramStyle = ev.target.value === 'map_dark' ? 'map_dark' : 'official_white';
      if (state.form.diagramBgSource === 'upload') {
        showToast('📷 คงรูปผังที่อัปโหลดเองไว้ (หากต้องการใช้ผังสกาด้าอัตโนมัติ กดปุ่ม "สร้าง/อัปเดตผังจุดไฟดับอัตโนมัติ")');
        return;
      }
      if (state.form.includeDiagramPage2) {
        const keepBounds =
          state.form.diagramBgSource === 'live_capture' ? state.form.diagramBounds : null;
        captureOrGenerateScadaDiagramIntoPage2(keepBounds, false);
      }
    });
    overlay.querySelector('#orCloseDiagramAnnotateBtn')?.addEventListener('click', () => closeDiagramAnnotateModal());
    overlay.querySelector('#orSaveDiagramAnnotateBtn')?.addEventListener('click', () => commitDiagramAnnotationsToForm());
    overlay.querySelector('#orAnnWidthSelect')?.addEventListener('change', (ev) => {
      state.annWidth = Math.max(2, Math.min(24, Number(ev.target.value) || 7));
    });
    overlay.querySelector('#orAnnUndoBtn')?.addEventListener('click', () => {
      if (annWorkingList.length > 0) {
        annWorkingList.pop();
        updateAnnotateToolbarUI();
        redrawDiagramAnnotateCanvas();
      }
    });
    overlay.querySelector('#orAnnClearAllBtn')?.addEventListener('click', () => {
      annWorkingList = [];
      updateAnnotateToolbarUI();
      redrawDiagramAnnotateCanvas();
    });

    overlay.querySelector('#orNewBlankFormBtn')?.addEventListener('click', () => {
      state.currentRecordId = '';
      state.form = createBlankFormForBranch(getActiveBranch());
      syncFormInputsFromState();
      showToast('✨ เริ่มฟอร์มวิทยุขอดับไฟฟ้าใบใหม่แล้ว');
    });

    overlay.querySelector('#orDetachEditAsNewBtn')?.addEventListener('click', () => {
      state.currentRecordId = '';
      if (state.form) {
        state.form.signToken = generateRandomSignToken();
        state.form.signShortCode = generateRandomSignShortCode();
      }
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
      state.manualZoom = Math.max(0.28, Math.round((state.manualZoom - 0.1) * 10) / 10);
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
          if (fieldKey === 'includeDiagramPage2' && state.form.includeDiagramPage2 && state.form.diagramBgSource !== 'upload') {
            refreshAutoDiagramBgIfNeeded(state.form, getActiveBranch());
          }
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
          if (fProp === 'fromTo') {
            reconcileFeederPinIdsWithFromTo(fItem, getActiveBranch());
          }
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
        if (fieldKey === 'includeDiagramPage2' && state.form.includeDiagramPage2 && state.form.diagramBgSource !== 'upload') {
          refreshAutoDiagramBgIfNeeded(state.form, getActiveBranch());
        }
        renderA4LivePreview();
      }
    });

    // Click delegation for dynamic buttons inside cards/modals/history/A4 preview
    overlay.addEventListener('click', (ev) => {
      const btn = ev.target?.closest?.('button');
      if (!btn || !state.form) return;

      if (btn.hasAttribute('data-or-open-sig')) {
        openSignaturePadModal(btn.getAttribute('data-or-open-sig'));
        return;
      }
      if (btn.hasAttribute('data-or-sig-color')) {
        state.sigPenColor = btn.getAttribute('data-or-sig-color') || '#1e3a8a';
        return;
      }
      if (btn.hasAttribute('data-or-ann-tool')) {
        state.annTool = btn.getAttribute('data-or-ann-tool') || 'line';
        updateAnnotateToolbarUI();
        return;
      }
      if (btn.hasAttribute('data-or-ann-color')) {
        state.annColor = btn.getAttribute('data-or-ann-color') || '#000000';
        updateAnnotateToolbarUI();
        return;
      }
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
      if (btn.hasAttribute('data-or-f-pickmap')) {
        openScadaPinPickerForFeeder(Number(btn.getAttribute('data-or-f-pickmap')), 'map');
        return;
      }
      if (btn.hasAttribute('data-or-f-pickpin')) {
        openScadaPinPickerForFeeder(Number(btn.getAttribute('data-or-f-pickpin')), 'list');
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
      if (btn.hasAttribute('data-or-hist-sigfilter')) {
        const nextMode = btn.getAttribute('data-or-hist-sigfilter') || 'ALL';
        state.historySignFilter =
          nextMode === 'PENDING' || nextMode === 'SIGNED' ? nextMode : 'ALL';
        renderHistoryList();
        return;
      }
      if (btn.hasAttribute('data-or-hist-share')) {
        openLineShareSignModalForRecord(btn.getAttribute('data-or-hist-share'));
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

  // ================= Incoming LINE Share Link (?r29= / ?or_sign=) Handler & Remote Sign Overlay =================
  async function fetchOutageRecordBySignTokenFromCloud(branchName, recordId, signToken, gasIdHintOpt, shortCodeOpt) {
    const safeGrp = normalizeBranchName(branchName) || 'กฟส.บึง';
    let apiUrl = resolveBranchCloudApiUrl(safeGrp, gasIdHintOpt);
    if (!apiUrl || typeof root.fetch !== 'function') return null;
    const cleanShort = String(shortCodeOpt || '').trim();
    const useShortOnly = !recordId && /^[A-Za-z0-9]{8,16}$/.test(cleanShort);
    for (let hop = 0; hop < 2; hop++) {
      const sep = apiUrl.includes('?') ? '&' : '?';
      const url = useShortOnly
        ? `${apiUrl}${sep}action=getOutageRadioForSign` +
          `&group=${encodeURIComponent(safeGrp)}` +
          `&sc=${encodeURIComponent(cleanShort)}` +
          `&_t=${Date.now()}`
        : `${apiUrl}${sep}action=getOutageRadioForSign` +
          `&group=${encodeURIComponent(safeGrp)}` +
          `&recordId=${encodeURIComponent(recordId)}` +
          `&signToken=${encodeURIComponent(signToken)}` +
          (cleanShort ? `&sc=${encodeURIComponent(cleanShort)}` : '') +
          `&_t=${Date.now()}`;
      const res = await orFetchWithTimeout(url, { method: 'GET' }, 15000);
      const json = res ? await res.json().catch(() => null) : null;
      if (json && json.wrongNode === true && json.targetApiUrl && hop === 0 && isTrustedGasHopUrl(json.targetApiUrl)) {
        apiUrl = String(json.targetApiUrl).trim();
        continue;
      }
      if (json && json.ok && json.record) {
        return normalizeSavedOutageRecord(json.record, safeGrp);
      }
      break;
    }
    return null;
  }

  function clearSignQueryParamsFromAddressBar() {
    if (!root.history?.replaceState || !root.location?.href) return;
    try {
      const UrlCtor = root.URL || (typeof URL === 'function' ? URL : null);
      if (!UrlCtor) return;
      const u = new UrlCtor(root.location.href);
      ['r29', 'g', 'or_sign', 'grp', 'slot', 'st', 'gid', 'ors'].forEach((k) => u.searchParams.delete(k));
      root.history.replaceState({}, '', u.pathname + u.search + u.hash);
    } catch (_e) {}
  }

  function upsertFetchedRecordIntoLocalStore(recObj) {
    if (!recObj || !recObj.id) return;
    const all = readAllSavedRecordsRaw();
    const idx = all.findIndex((r) => r && r.id === recObj.id);
    if (idx >= 0) {
      const exMs = Number(all[idx].updatedAtMs) || 0;
      const incMs = Number(recObj.updatedAtMs) || 0;
      if (incMs >= exMs) {
        all[idx] = recObj;
        writeAllSavedRecordsRaw(all);
      }
    } else {
      all.unshift(recObj);
      writeAllSavedRecordsRaw(all);
    }
  }

  function describeRemoteSignCloudFailure(out) {
    const j = out && out.json && typeof out.json === 'object' ? out.json : null;
    if (j && j.unauthorized) {
      return '⚠️ ยังส่งลายเซ็นเข้าระบบคลาวด์ไม่ได้ เนื่องจาก Google Apps Script บนเซิร์ฟเวอร์ยังไม่ได้อัปเดตโค้ด Code.gs เวอร์ชันล่าสุด (กรุณาอัปเดต Code.gs แล้วกด Deploy > New version) — ระหว่างนี้กดปุ่ม "⬇️ ดู/บันทึก PDF" ส่งใน LINE ได้';
    }
    if (j && j.notFound) {
      return '⚠️ ยังไม่พบใบวิทยุนี้บนระบบคลาวด์ (เครื่องผู้สร้างอาจยังซิงค์เอกสารไม่เสร็จก่อนแชร์ลิงก์) กรุณาให้ผู้สร้างกดแชร์ลิงก์อีกครั้ง หรือกดปุ่มยืนยันเพื่อลองส่งใหม่';
    }
    if (j && j.forbidden) {
      return '❌ รหัสยืนยันลิงก์ลงลายเซ็นไม่ถูกต้อง หรือเอกสารถูกสร้างใหม่แล้ว กรุณาขอลิงก์ล่าสุดจากผู้สร้างเอกสาร';
    }
    if (j && j.busy) {
      return '⏳ เซิร์ฟเวอร์กำลังบันทึกข้อมูลหนาแน่นชั่วคราว กรุณากดปุ่ม "✅ ยืนยันส่งลายเซ็นเข้าระบบ" อีกครั้ง';
    }
    if (j && j.message) {
      return `⚠️ ส่งลายเซ็นขึ้นคลาวด์ยังไม่สำเร็จ (${String(j.message)}) — กรุณากดลองส่งอีกครั้ง หรือกด "⬇️ ดู/บันทึก PDF"`;
    }
    return '⚠️ เชื่อมต่อระบบคลาวด์ไม่สำเร็จชั่วคราว กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดปุ่ม "✅ ยืนยันส่งลายเซ็นเข้าระบบ" อีกครั้ง';
  }

  function mountRemoteLineSignOverlay(ctxObj) {
    const doc = root.document;
    if (!doc?.body) return false;
    injectOutageRadioStyles();
    ensureLogoDataUrlReady().catch(() => {});
    ensureLocalSarabunFontsReadyOr().catch(() => {});
    state.remoteSignCtx = ctxObj;

    let ov = doc.getElementById('orRemoteLineSignOverlay');
    if (ov) ov.remove();

    const d = ctxObj.form;
    const slotDefault = ctxObj.slot === 'footer' ? 'footer' : 'manager';
    const allowSlotSwitch = ctxObj.slot === 'both';
    const hasDiagramPage2 = Boolean(d?.includeDiagramPage2);
    const previewToggleClosedText = hasDiagramPage2
      ? '👁️ ดูตัวอย่างใบ ร.29 & ผังไฟดับ (2 หน้า)'
      : '👁️ ดูตัวอย่างใบ ร.29 เต็มแผ่น';

    ov = doc.createElement('div');
    ov.id = 'orRemoteLineSignOverlay';
    ov.className = 'fixed inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto';
    ov.innerHTML = `
      <div id="orRemoteSignDialogCard" role="dialog" aria-modal="true" aria-labelledby="orRemoteSignTitle" class="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto transition-all">
        <div class="bg-[#742882] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h2 id="orRemoteSignTitle" class="font-bold text-sm sm:text-base truncate">✍️ ลงลายเซ็นอิเล็กทรอนิกส์ — วิทยุขอดับไฟฟ้า (จฟ.7 - ร.29)</h2>
            <p class="text-[11px] text-purple-200 truncate">${escapeHtml(ctxObj.branch)} · สถานีไฟฟ้า ${escapeHtml(d.substation || '-')}</p>
          </div>
          <button type="button" id="orCloseRemoteSignBtn" aria-label="ปิดหน้าลงลายเซ็น" class="text-white/80 hover:text-white text-xl font-bold leading-none shrink-0">&times;</button>
        </div>

        <div class="p-4 space-y-3 text-xs">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="font-bold text-slate-900 text-sm">สฟฟ.${escapeHtml(d.substation || '-')} — ${escapeHtml(d.outageDateText || d.docDateText || '-')} (${escapeHtml(d.timeStart || '-')}-${escapeHtml(d.timeEnd || '-')} น.)</div>
              <button type="button" id="orRemoteTogglePreviewBtn" aria-expanded="false" aria-controls="orRemoteDocPreviewWrap" class="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-[#742882] border border-purple-200 font-bold text-xs transition whitespace-nowrap shrink-0">${previewToggleClosedText}</button>
            </div>
            <div class="text-slate-700">${escapeHtml(d.workDesc || '-')}</div>
            <div class="text-sky-800 font-semibold">${(d.feeders || []).map((f) => escapeHtml(formatOutageAreaLine(f))).filter(Boolean).join('<br>') || '-'}</div>
          </div>

          <div id="orRemoteDocPreviewWrap" class="hidden rounded-xl border border-slate-300 bg-slate-100 overflow-hidden">
            <div class="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg" role="tablist" aria-label="เลือกหน้าตัวอย่างเอกสาร">
                <button type="button" data-or-rem-prev-page="page1" role="tab" aria-selected="true" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-white text-slate-900 shadow-xs transition whitespace-nowrap shrink-0">แผ่นที่ 1: ใบวิทยุ ร.29</button>
                ${
                  hasDiagramPage2
                    ? `<button type="button" data-or-rem-prev-page="page2" role="tab" aria-selected="false" class="px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0">แผ่นที่ 2: ผังสังเขปไฟดับ</button>
                       <button type="button" data-or-rem-prev-page="both" role="tab" aria-selected="false" class="px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0">แสดงทั้ง 2 หน้า</button>`
                    : ''
                }
              </div>
              <div class="flex items-center gap-1">
                <button type="button" id="orRemoteZoomOutBtn" aria-label="ย่อตัวอย่างเอกสาร" class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] whitespace-nowrap shrink-0">ย่อ -</button>
                <button type="button" id="orRemoteZoomFitBtn" class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] tabular-nums whitespace-nowrap shrink-0">พอดีจอ</button>
                <button type="button" id="orRemoteZoomInBtn" aria-label="ขยายตัวอย่างเอกสาร" class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] whitespace-nowrap shrink-0">ขยาย +</button>
              </div>
            </div>
            <div id="orRemoteDocPreviewViewport" class="p-2.5 max-h-[54vh] overflow-auto flex justify-center bg-slate-200/80">
              <div id="orRemoteDocScaleBox" style="position:relative;overflow:hidden;">
                <div id="orRemoteDocPreviewMount" style="transform-origin:top left;"></div>
              </div>
            </div>
          </div>

          <div class="${allowSlotSwitch ? '' : 'hidden'}">
            <label for="orRemoteSlotSelect" class="block font-bold text-slate-800 mb-1">เลือกตำแหน่งที่จะเซ็น</label>
            <select id="orRemoteSlotSelect" class="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold">
              <option value="manager" ${slotDefault === 'manager' ? 'selected' : ''}>ช่องลงนาม ${escapeHtml(d.signerPos || d.senderPos || 'ผจก.กฟส.')} (${escapeHtml(d.signerName || d.senderName || 'ผู้ส่ง')})</option>
              <option value="footer" ${slotDefault === 'footer' ? 'selected' : ''}>จุดเล็กต่อท้าย "จฟ.7 - ร.29" (แค่เซ็น ไม่มีชื่อกำกับ)</option>
            </select>
          </div>

          <div class="border-2 border-dashed border-purple-300 rounded-xl bg-slate-50 p-2 flex flex-col items-center">
            <canvas id="orRemoteSigCanvas" width="480" height="175" style="width:100%;max-width:480px;height:175px;background:#ffffff;border-radius:8px;touch-action:none;cursor:crosshair;"></canvas>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <button type="button" id="orRemoteClearSigBtn" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold whitespace-nowrap shrink-0">ล้างแผ่นเซ็น</button>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="orRemoteDownloadPdfBtn" class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold whitespace-nowrap shrink-0">⬇️ ดู/บันทึก PDF</button>
              <button type="button" id="orRemoteSubmitSigBtn" class="px-4 py-2 rounded-lg bg-[#06C755] hover:bg-[#05b04b] text-white font-bold shadow-sm whitespace-nowrap shrink-0">✅ ยืนยันส่งลายเซ็นเข้าระบบ</button>
            </div>
          </div>
          <div id="orRemoteSignStatusMsg" role="status" class="hidden p-2.5 rounded-xl text-center font-bold leading-relaxed"></div>
        </div>
      </div>
    `;
    doc.body.appendChild(ov);

    const dialogCard = ov.querySelector('#orRemoteSignDialogCard');
    const previewWrap = ov.querySelector('#orRemoteDocPreviewWrap');
    const previewViewport = ov.querySelector('#orRemoteDocPreviewViewport');
    const previewScaleBox = ov.querySelector('#orRemoteDocScaleBox');
    const previewMount = ov.querySelector('#orRemoteDocPreviewMount');
    const togglePrevBtn = ov.querySelector('#orRemoteTogglePreviewBtn');
    const zoomFitBtn = ov.querySelector('#orRemoteZoomFitBtn');
    const rCanvas = ov.querySelector('#orRemoteSigCanvas');
    const submitBtn = ov.querySelector('#orRemoteSubmitSigBtn');
    const statusEl = ov.querySelector('#orRemoteSignStatusMsg');
    let rDrawing = false;
    let rHasInk = false;
    let rSubmitting = false;
    let rPreviewOpen = false;
    let rPreviewPage = 'page1'; // 'page1' | 'page2' | 'both'
    let rPreviewZoomMode = 'fit'; // 'fit' | 'manual'
    let rPreviewManualZoom = 1;

    const buildDraftPreviewFormCopy = () => {
      const draftCopy = Object.assign({}, d);
      if (rHasInk) {
        const chosenSlot = ov.querySelector('#orRemoteSlotSelect')?.value || slotDefault;
        const livePng = exportTrimmedSignaturePngDataUrl(
          rCanvas,
          chosenSlot === 'footer' ? 220 : 340,
          chosenSlot === 'footer' ? 76 : 115
        );
        if (livePng) {
          if (chosenSlot === 'footer') draftCopy.footerMiniSig = livePng;
          else draftCopy.managerSig = livePng;
        }
      }
      return draftCopy;
    };

    const updateRemotePreviewScale = () => {
      if (!rPreviewOpen || !previewViewport || !previewScaleBox || !previewMount) return;
      const showPage1 = rPreviewPage === 'page1' || rPreviewPage === 'both' || !hasDiagramPage2;
      const showPage2 = hasDiagramPage2 && (rPreviewPage === 'page2' || rPreviewPage === 'both');
      const docW = showPage2 ? 1123 : 794;
      const p1El = previewMount.querySelector('#or-remote-a4-p1');
      const p1H = showPage1 ? Math.max(1123, p1El?.offsetHeight || 1123) : 0;
      const p2H = showPage2 ? 794 : 0;
      const docH = showPage1 && showPage2 ? p1H + 18 + p2H : (showPage2 ? p2H : p1H);
      const availW = Math.max(250, (previewViewport.clientWidth || 340) - 20);
      let scale = 1;
      if (rPreviewZoomMode === 'fit') {
        scale = availW < docW ? availW / docW : 1;
        rPreviewManualZoom = scale;
      } else {
        scale = Math.max(0.24, Math.min(1.5, Number(rPreviewManualZoom) || 1));
      }
      previewMount.style.width = `${docW}px`;
      previewMount.style.transform = `scale(${scale})`;
      previewScaleBox.style.width = `${Math.max(1, Math.round(docW * scale))}px`;
      previewScaleBox.style.height = `${Math.max(1, Math.round(docH * scale))}px`;
      if (zoomFitBtn) {
        zoomFitBtn.textContent = rPreviewZoomMode === 'fit' ? `พอดีจอ (${Math.round(scale * 100)}%)` : `พอดีจอ`;
      }
    };

    const renderRemoteDocPreview = () => {
      if (!rPreviewOpen || !previewMount) return;
      const previewForm = buildDraftPreviewFormCopy();
      const showPage1 = rPreviewPage === 'page1' || rPreviewPage === 'both' || !hasDiagramPage2;
      const showPage2 = hasDiagramPage2 && (rPreviewPage === 'page2' || rPreviewPage === 'both');
      const html1 = showPage1
        ? buildOfficialA4SheetHtml(previewForm, {
            branch: ctxObj.branch,
            highlight: true,
            interactiveSigs: false,
            sheetId: 'or-remote-a4-p1'
          })
        : '';
      const html2 = showPage2
        ? `<div style="${showPage1 ? 'margin-top:18px;' : ''}">` +
            buildLandscapeDiagramA4SheetHtml(previewForm, {
              branch: ctxObj.branch,
              sheetId: 'or-remote-a4-p2'
            }) +
          `</div>`
        : '';
      previewMount.innerHTML = html1 + html2;
      ov.querySelectorAll('[data-or-rem-prev-page]').forEach((tabBtn) => {
        const active = tabBtn.getAttribute('data-or-rem-prev-page') === rPreviewPage;
        tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
        tabBtn.className = active
          ? 'px-2.5 py-1 rounded-md text-[11px] font-bold bg-white text-slate-900 shadow-xs transition whitespace-nowrap shrink-0'
          : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0';
      });
      updateRemotePreviewScale();
    };

    togglePrevBtn?.addEventListener('click', () => {
      rPreviewOpen = !rPreviewOpen;
      togglePrevBtn.setAttribute('aria-expanded', rPreviewOpen ? 'true' : 'false');
      togglePrevBtn.textContent = rPreviewOpen ? '🔼 ซ่อนตัวอย่างเอกสาร' : previewToggleClosedText;
      previewWrap?.classList.toggle('hidden', !rPreviewOpen);
      if (dialogCard) {
        dialogCard.classList.toggle('max-w-xl', !rPreviewOpen);
        dialogCard.classList.toggle('max-w-3xl', rPreviewOpen);
      }
      if (rPreviewOpen) {
        rPreviewZoomMode = 'fit';
        renderRemoteDocPreview();
        safeSetTimeout(updateRemotePreviewScale, 40);
      }
    });

    ov.querySelectorAll('[data-or-rem-prev-page]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        rPreviewPage = tabBtn.getAttribute('data-or-rem-prev-page') || 'page1';
        rPreviewZoomMode = 'fit';
        renderRemoteDocPreview();
      });
    });
    ov.querySelector('#orRemoteZoomInBtn')?.addEventListener('click', () => {
      rPreviewZoomMode = 'manual';
      rPreviewManualZoom = Math.min(1.5, (Number(rPreviewManualZoom) || 0.5) + 0.16);
      updateRemotePreviewScale();
    });
    ov.querySelector('#orRemoteZoomOutBtn')?.addEventListener('click', () => {
      rPreviewZoomMode = 'manual';
      rPreviewManualZoom = Math.max(0.24, (Number(rPreviewManualZoom) || 0.5) - 0.16);
      updateRemotePreviewScale();
    });
    zoomFitBtn?.addEventListener('click', () => {
      rPreviewZoomMode = 'fit';
      updateRemotePreviewScale();
    });

    const resetSubmitButtonLabel = () => {
      if (!submitBtn || rSubmitting) return;
      submitBtn.disabled = false;
      submitBtn.textContent = '✅ ยืนยันส่งลายเซ็นเข้าระบบ';
      submitBtn.className = 'px-4 py-2 rounded-lg bg-[#06C755] hover:bg-[#05b04b] text-white font-bold shadow-sm whitespace-nowrap shrink-0';
    };

    const getPt = (ev) => {
      const rect = rCanvas.getBoundingClientRect();
      const cx = ev.touches?.[0]?.clientX ?? ev.clientX ?? 0;
      const cy = ev.touches?.[0]?.clientY ?? ev.clientY ?? 0;
      return [((cx - rect.left) / Math.max(1, rect.width)) * rCanvas.width, ((cy - rect.top) / Math.max(1, rect.height)) * rCanvas.height];
    };
    const startR = (ev) => {
      ev.preventDefault();
      const c = rCanvas.getContext('2d');
      rDrawing = true;
      rHasInk = true;
      resetSubmitButtonLabel();
      const [x, y] = getPt(ev);
      c.strokeStyle = '#1e3a8a';
      c.lineWidth = 2.8;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 0.1, y + 0.1);
      c.stroke();
    };
    const moveR = (ev) => {
      if (!rDrawing) return;
      ev.preventDefault();
      const [x, y] = getPt(ev);
      rCanvas.getContext('2d').lineTo(x, y);
      rCanvas.getContext('2d').stroke();
    };
    const endR = () => {
      if (!rDrawing) return;
      rDrawing = false;
      if (rPreviewOpen) renderRemoteDocPreview();
    };
    rCanvas?.addEventListener('mousedown', startR);
    rCanvas?.addEventListener('mousemove', moveR);
    const onRemoteWinResize = () => {
      if (rPreviewOpen) updateRemotePreviewScale();
    };
    root.addEventListener?.('mouseup', endR);
    root.addEventListener?.('resize', onRemoteWinResize);
    rCanvas?.addEventListener('touchstart', startR, { passive: false });
    rCanvas?.addEventListener('touchmove', moveR, { passive: false });
    rCanvas?.addEventListener('touchend', endR);

    ov.querySelector('#orRemoteClearSigBtn')?.addEventListener('click', () => {
      rCanvas.getContext('2d').clearRect(0, 0, rCanvas.width, rCanvas.height);
      rHasInk = false;
      resetSubmitButtonLabel();
      if (statusEl) statusEl.className = 'hidden';
      if (rPreviewOpen) renderRemoteDocPreview();
    });
    ov.querySelector('#orRemoteSlotSelect')?.addEventListener('change', () => {
      resetSubmitButtonLabel();
      if (rPreviewOpen) renderRemoteDocPreview();
    });
    ov.querySelector('#orCloseRemoteSignBtn')?.addEventListener('click', () => {
      root.removeEventListener?.('mouseup', endR);
      root.removeEventListener?.('resize', onRemoteWinResize);
      state.remoteSignCtx = null;
      ov.remove();
      clearSignQueryParamsFromAddressBar();
    });

    const applyLocalRemoteSigToForm = () => {
      const chosenSlot = ov.querySelector('#orRemoteSlotSelect')?.value || slotDefault;
      const png = rHasInk
        ? exportTrimmedSignaturePngDataUrl(rCanvas, chosenSlot === 'footer' ? 220 : 340, chosenSlot === 'footer' ? 76 : 115)
        : '';
      if (png) {
        if (chosenSlot === 'footer') d.footerMiniSig = png;
        else d.managerSig = png;
      }
      return { chosenSlot, png };
    };

    ov.querySelector('#orRemoteDownloadPdfBtn')?.addEventListener('click', async () => {
      applyLocalRemoteSigToForm();
      const pdfBytes = await renderOutageRadioPdfBytes(d, false);
      triggerBlobDownload(new Blob([pdfBytes], { type: 'application/pdf' }), `วิทยุขอดับไฟ_ร29_${d.substation || 'ลงนามแล้ว'}.pdf`);
    });

    submitBtn?.addEventListener('click', async () => {
      if (rSubmitting) return;
      const { chosenSlot, png } = applyLocalRemoteSigToForm();
      if (!png) {
        if (statusEl) {
          statusEl.textContent = '⚠️ กรุณาเซ็นชื่อในกรอบด้านบนก่อนกดยืนยัน';
          statusEl.className = 'p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-center font-bold text-rose-700 leading-relaxed';
        }
        return;
      }

      const hasValidSignAuth =
        (ctxObj.signToken && String(ctxObj.signToken).length >= 16) ||
        (ctxObj.shortCode && /^[A-Za-z0-9]{8,16}$/.test(String(ctxObj.shortCode)));
      if (!hasValidSignAuth) {
        if (statusEl) {
          statusEl.textContent = '❌ ลิงก์นี้ไม่มีรหัสยืนยันเอกสาร กรุณาขอลิงก์ใหม่จากผู้สร้างเอกสาร';
          statusEl.className = 'p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-center font-bold text-rose-700 leading-relaxed';
        }
        return;
      }

      // Persist locally as well in case same browser logs in later
      const all = readAllSavedRecordsRaw();
      const hitIdx = all.findIndex(
        (r) =>
          r &&
          ((ctxObj.recordId && r.id === ctxObj.recordId) ||
            (ctxObj.shortCode && r.data && r.data.signShortCode === ctxObj.shortCode))
      );
      if (hitIdx >= 0 && all[hitIdx].data) {
        const signNowMs = Date.now();
        if (chosenSlot === 'footer') {
          all[hitIdx].data.footerMiniSig = png;
          all[hitIdx].data.footerMiniSigSignedAtMs = signNowMs;
          all[hitIdx].data.footerMiniSigClearedAtMs = 0;
        } else {
          all[hitIdx].data.managerSig = png;
          all[hitIdx].data.managerSigSignedAtMs = signNowMs;
          all[hitIdx].data.managerSigClearedAtMs = 0;
        }
        all[hitIdx].updatedAt = new Date(signNowMs).toISOString();
        all[hitIdx].updatedAtMs = signNowMs;
        writeAllSavedRecordsRaw(all);
        markRecordSignatureNotifiedLocally(all[hitIdx].id, all[hitIdx].data);
      }

      rSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '⏳ กำลังส่งเข้าระบบ...';
        submitBtn.className = 'px-4 py-2 rounded-lg bg-slate-400 text-white font-bold shadow-sm cursor-wait';
      }
      if (statusEl) {
        statusEl.textContent = '⏳ กำลังส่งลายเซ็นบันทึกเข้าใบวิทยุขอดับไฟฟ้าบนระบบคลาวด์...';
        statusEl.className = 'p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-center font-bold text-purple-800 leading-relaxed';
      }

      const payload = {
        action: 'submitOutageRadioSignature',
        group: ctxObj.branch,
        recordId: ctxObj.recordId || '',
        signToken: ctxObj.signToken || '',
        shortCode: ctxObj.shortCode || '',
        signedBy: d.signerName || d.senderName || 'LINE Electronic Sign'
      };
      if (chosenSlot === 'footer') payload.footerMiniSig = png;
      else payload.managerSig = png;

      const out = await postGasActionForBranch(payload, ctxObj.branch, 22000, ctxObj.gasId).catch(() => null);
      rSubmitting = false;

      if (out && out.json && out.json.ok) {
        if (out.json.record) {
          const normCloudRec = normalizeSavedOutageRecord(out.json.record, ctxObj.branch);
          markRecordSignatureNotifiedLocally(normCloudRec.id, normCloudRec.data);
          upsertFetchedRecordIntoLocalStore(normCloudRec);
          ctxObj.recordId = normCloudRec.id || ctxObj.recordId;
          ctxObj.signToken = normCloudRec.data?.signToken || ctxObj.signToken;
          ctxObj.form = normalizeFormPayload(normCloudRec.data, ctxObj.branch);
        }
        try {
          orBroadcastChannel?.postMessage({ type: 'or_records_updated', branch: ctxObj.branch, ts: Date.now() });
        } catch (_e) {}
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = '✅ ส่งลายเซ็นเข้าระบบแล้ว';
          submitBtn.className = 'px-4 py-2 rounded-lg bg-emerald-700 text-white font-bold shadow-sm opacity-90';
        }
        if (statusEl) {
          statusEl.textContent = '✅ บันทึกลายเซ็นอิเล็กทรอนิกส์เข้าระบบคลาวด์เรียบร้อยแล้ว! ผู้สร้างเอกสารและทีมงานเปิดดูในระบบได้ทันที';
          statusEl.className = 'p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-center font-bold text-emerald-800 leading-relaxed';
        }
        clearSignQueryParamsFromAddressBar();
      } else {
        resetSubmitButtonLabel();
        if (statusEl) {
          statusEl.textContent = describeRemoteSignCloudFailure(out);
          statusEl.className = 'p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-center font-bold text-amber-900 leading-relaxed';
        }
      }
    });

    return true;
  }

  async function handleIncomingSignUrlIfPresent(searchStrOpt) {
    if (isTechHostPage()) return false;
    const isExplicitSearchCall = typeof searchStrOpt === 'string';
    const rawSearch = isExplicitSearchCall ? searchStrOpt : String(root.location?.search || '');
    const parsedSign = parseOutageRadioSignQueryParams(rawSearch);
    if (!parsedSign) return false;

    const { recId, shortCode, signToken, slot, branch, gasId, fallbackSummary } = parsedSign;
    const hasCloudCred = signToken.length >= 16 || /^[A-Za-z0-9]{8,16}$/.test(shortCode);
    const authModeKey = !isHostLoginBlocking() && !isViewerReadOnly() ? 'staff' : 'guest';
    const signReqKey = `${recId || shortCode}|${branch}|${slot}|${signToken || shortCode}|${gasId}|${authModeKey}`;

    if (activeIncomingSignPromise && activeIncomingSignKey === signReqKey) {
      return activeIncomingSignPromise;
    }
    if (!isExplicitSearchCall && lastConsumedLocationSignKey === signReqKey) {
      return false;
    }

    const findMatchingLocalRecord = (idCand, scCand) => {
      const list = readAllSavedRecordsRaw();
      return (
        list.find(
          (r) =>
            r &&
            !r._deleted &&
            ((idCand && r.id === idCand) || (scCand && r.data && r.data.signShortCode === scCand))
        ) || null
      );
    };

    const buildFallbackForm = () => {
      const f = createBlankFormForBranch(branch);
      if (fallbackSummary) {
        if (fallbackSummary.sub) f.substation = fallbackSummary.sub;
        if (fallbackSummary.br) f.peaBranch = fallbackSummary.br;
        if (fallbackSummary.dt) f.outageDateText = fallbackSummary.dt;
        if (fallbackSummary.ts) f.timeStart = fallbackSummary.ts;
        if (fallbackSummary.te) f.timeEnd = fallbackSummary.te;
        if (fallbackSummary.wk) f.workDesc = fallbackSummary.wk;
        if (fallbackSummary.sn) {
          f.senderName = fallbackSummary.sn;
          f.signerName = fallbackSummary.sn;
        }
        if (fallbackSummary.sp) {
          f.senderPos = fallbackSummary.sp;
          f.signerPos = fallbackSummary.sp;
        }
        if (Array.isArray(fallbackSummary.fd) && fallbackSummary.fd.length) {
          f.feeders = fallbackSummary.fd.map((line, i) => ({
            id: `f_${i}`,
            voltagePrefix: '',
            feederName: line.split(':')[0]?.trim() || `ลำดับ ${i + 1}`,
            fromTo: line,
            pinIds: []
          }));
        }
      }
      if (signToken) f.signToken = signToken;
      if (shortCode) f.signShortCode = shortCode;
      return f;
    };

    const runFlow = async () => {
      if (!isExplicitSearchCall) {
        lastConsumedLocationSignKey = signReqKey;
      }
      // Case 1: Logged-in editable staff on index.html -> open directly in full workspace + open Signature Pad!
      // (If browser is logged in as read-only Viewer, route to Case 2 Remote Sign Overlay so valid signToken/shortCode holders can sign cleanly!)
      if (!isHostLoginBlocking() && !isViewerReadOnly()) {
        ingestOutageRadioFromTechLocMap();
        let rec = null;
        if (hasCloudCred) {
          rec = await fetchOutageRecordBySignTokenFromCloud(branch, recId, signToken, gasId, shortCode).catch(() => null);
          if (rec) upsertFetchedRecordIntoLocalStore(rec);
        }
        if (!rec) {
          rec = findMatchingLocalRecord(recId, shortCode);
        }
        if (!rec) {
          await pullLatestOutageRadioFromCloud(true).catch(() => {});
          rec = findMatchingLocalRecord(recId, shortCode);
        }
        const resolvedRecId = rec?.id || recId;
        const resolvedSignToken = signToken || rec?.data?.signToken || '';
        const resolvedShortCode = shortCode || rec?.data?.signShortCode || '';
        state.__incomingSignTokenCtx =
          resolvedSignToken.length >= 16 || resolvedShortCode.length >= 8
            ? {
                recordId: resolvedRecId,
                branch,
                signToken: resolvedSignToken,
                shortCode: resolvedShortCode,
                gasId
              }
            : null;
        if (isAdminRole()) state.adminSelectedBranch = branch;
        openWorkspace({ tab: 'form' });
        if (rec) {
          const loaded = loadRecordIntoEditor(rec.id, false);
          if (!loaded) {
            state.currentRecordId = rec.id;
            state.form = normalizeFormPayload(JSON.parse(JSON.stringify(rec.data)), branch);
            syncFormInputsFromState();
          }
        } else {
          state.currentRecordId = resolvedRecId;
          state.form = buildFallbackForm();
          syncFormInputsFromState();
        }
        clearSignQueryParamsFromAddressBar();
        safeSetTimeout(() => {
          openSignaturePadModal(slot === 'footer' ? 'footer' : 'manager');
        }, 150);
        return true;
      }

      // Case 2: Opened directly from LINE while not logged in -> fetch via signToken/shortCode & mount Remote Sign Overlay
      let remoteRec = null;
      if (hasCloudCred) {
        remoteRec = await fetchOutageRecordBySignTokenFromCloud(branch, recId, signToken, gasId, shortCode).catch(() => null);
        if (remoteRec) upsertFetchedRecordIntoLocalStore(remoteRec);
      }
      if (!remoteRec) {
        remoteRec = findMatchingLocalRecord(recId, shortCode);
      }
      const formForSign = remoteRec
        ? normalizeFormPayload(remoteRec.data, branch)
        : buildFallbackForm();

      return mountRemoteLineSignOverlay({
        recordId: remoteRec?.id || recId,
        branch,
        slot,
        signToken: signToken || remoteRec?.data?.signToken || '',
        shortCode: shortCode || remoteRec?.data?.signShortCode || '',
        gasId,
        form: formForSign
      });
    };

    activeIncomingSignKey = signReqKey;
    const p = runFlow().finally(() => {
      if (activeIncomingSignPromise === p) {
        activeIncomingSignPromise = null;
        activeIncomingSignKey = '';
      }
    });
    activeIncomingSignPromise = p;
    return p;
  }

  // ================= Lifecycle: Open / Close / Open From PM Plan =================
  function stopWorkspaceLiveSignaturePoll() {
    if (workspaceLivePollTimer) {
      safeClearInterval(workspaceLivePollTimer);
      workspaceLivePollTimer = 0;
    }
  }

  function startWorkspaceLiveSignaturePoll() {
    stopWorkspaceLiveSignaturePoll();
    workspaceLivePollTimer = safeSetInterval(() => {
      if (!state.isOpen) {
        stopWorkspaceLiveSignaturePoll();
        return;
      }
      if (root.document?.visibilityState === 'hidden') return;
      pullLatestOutageRadioFromCloud(true).catch(() => {});
    }, 15000);
  }

  function installRealtimeHooks() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;
    installLoginScreenObserver();

    if (root.PeaCore && typeof root.PeaCore.onRealtimeChange === 'function') {
      root.PeaCore.onRealtimeChange((keys) => {
        if (!Array.isArray(keys)) return;
        if (keys.includes('elec_app_logged_in')) {
          if (enforceLoginOverlaySafety()) return;
          handleIncomingSignUrlIfPresent().catch(() => {});
          handleIncomingOpenHistoryUrlIfPresent().catch(() => {});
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

    root.document?.addEventListener?.('visibilitychange', () => {
      if (state.isOpen && root.document?.visibilityState === 'visible') {
        pullLatestOutageRadioFromCloud(true).catch(() => {});
      }
    });

    root.addEventListener?.('focus', () => {
      if (state.isOpen) {
        pullLatestOutageRadioFromCloud(true).catch(() => {});
      }
    });

    root.addEventListener?.('online', () => {
      const pending = readPendingSyncBranches();
      pending.forEach((b) => {
        pushBranchOutageRadioShardToCloud(b).catch(() => {});
      });
      if (state.isOpen) {
        pullLatestOutageRadioFromCloud(true).catch(() => {});
      }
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
        'orSignaturePadModal',
        'orDiagramAnnotateModal',
        'orLineShareSignModal',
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
    ensureLocalSarabunFontsReadyOr().catch(() => {});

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
    startWorkspaceLiveSignaturePoll();
    return true;
  }

  function closeWorkspace(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    state.isOpen = false;
    stopWorkspaceLiveSignaturePoll();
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

  async function handleIncomingOpenHistoryUrlIfPresent(searchStrOpt) {
    if (isTechHostPage() || isHostLoginBlocking()) return false;
    const rawSearch = typeof searchStrOpt === 'string' ? searchStrOpt : String(root.location?.search || '');
    if (!rawSearch || !rawSearch.includes('openOrHist=')) return false;
    let targetVal = '';
    try {
      const UrlParamsCtor = root.URLSearchParams || (typeof URLSearchParams === 'function' ? URLSearchParams : null);
      if (UrlParamsCtor) {
        const q = new UrlParamsCtor(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);
        targetVal = String(q.get('openOrHist') || '').trim();
      }
    } catch (_e) {
      targetVal = '';
    }
    if (!targetVal) return false;

    if (typeof searchStrOpt !== 'string' && root.location && root.history?.replaceState) {
      try {
        const UrlCtor = root.URL || (typeof URL === 'function' ? URL : null);
        if (UrlCtor) {
          const u = new UrlCtor(root.location.href);
          u.searchParams.delete('openOrHist');
          root.history.replaceState({}, '', u.pathname + (u.search ? u.search : '') + (u.hash || ''));
        }
      } catch (_e) {}
    }

    await pullLatestOutageRadioFromCloud(true).catch(() => {});
    openWorkspace({ tab: 'history' });
    if (targetVal !== '1') {
      const found = getVisibleBranchRecords().find((r) => r && r.id === targetVal);
      if (found) {
        loadRecordIntoEditor(found.id, false);
      }
    }
    return true;
  }

  // Boot initialization when lazy-loaded
  if (!isTechHostPage()) {
    ingestOutageRadioFromTechLocMap();
    updateEntryBadgesInHostPages();
    installRealtimeHooks();
    const initSearch = String(root.location?.search || '');
    if (initSearch.includes('r29=') || initSearch.includes('or_sign=')) {
      safeSetTimeout(() => {
        handleIncomingSignUrlIfPresent().catch(() => {});
      }, 60);
    }
    if (initSearch.includes('openOrHist=')) {
      safeSetTimeout(() => {
        handleIncomingOpenHistoryUrlIfPresent().catch(() => {});
      }, 80);
    }
  }

  const PublicApi = {
    version: MODULE_VERSION,
    openWorkspace,
    closeWorkspace,
    openFromPmPlan,
    updateEntryBadgesInHostPages,
    convertPmPlanToOutageRadioForm,
    buildOfficialA4SheetHtml,
    buildLandscapeDiagramA4SheetHtml,
    generateScadaOutageDiagramDataUrl,
    buildExcelWorkbookDataForBranch,
    verifyProtectedPasscode,
    executeAnnualResetWithPasscode,
    renderSinglePageA4PdfBytes,
    renderOutageRadioPdfBytes,
    renderOfficialPage1Canvas2D,
    renderOfficialLandscapePage2Canvas2D,
    encodeMixedOrientationA4Pdf14Bytes,
    appendPinFromScadaMapToFeeder,
    undoLastTokenOnActivePickerFeeder,
    reconcileFeederPinIdsWithFromTo,
    readBranchPmPlansList,
    executeIsolatedDirectPrint,
    buildCompactDiagramTopoSnapForForm,
    computeDiagramTopoFingerprint,
    refreshAutoDiagramBgIfNeeded,
    buildOutageRadioSignShareUrl,
    parseOutageRadioSignQueryParams,
    verifyCloudOutageRadioShortCode,
    describeRecordSignatureStatus,
    extractGasDeploymentIdFromUrl,
    buildValidatedGasUrlFromDeploymentId,
    handleIncomingSignUrlIfPresent,
    handleIncomingOpenHistoryUrlIfPresent,
    pullLatestOutageRadioFromCloud,
    pushBranchOutageRadioShardToCloud,
    captureOrGenerateScadaDiagramIntoPage2,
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
