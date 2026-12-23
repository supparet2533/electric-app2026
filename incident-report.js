(function (root) {
  'use strict';

  const MAX_PHOTOS = 5;
  const PHOTOS_PER_A4_PAGE = 2;
  const MEMO_FONT_PT = 16;
  const MEMO_FONT_PX = 21.33;
  const SIGNATURE_BLUE_HEX = '#1346a8';
  const SIGNATURE_BLUE_RGB = { r: 19, g: 70, b: 168 };
  const META_STORAGE_KEY = 'elec_incident_reports_meta_v1';
  const DRAFT_STORAGE_KEY = 'elec_incident_report_draft_v1';
  const REPORTER_DEFAULT_KEY = 'elec_incident_report_default_signer_v1';
  const PHOTO_FALLBACK_STORAGE_KEY = 'elec_incident_reports_photos_fb_v1';
  const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
  const CLOUD_SHARD_PREFIX = '__SYSTEM_INCIDENT_REPORTS__';
  const PENDING_CLOUD_SYNC_KEY = 'elec_pending_sync_incident_reports_v1';
  const MEDIA_IDB_NAME = 'pea_incident_reports_media_v1';
  const MEDIA_IDB_STORE = 'report_photos';
  const DRAFT_MEDIA_ID = '__active_draft__';
  const SHARED_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
  const LEGACY_SHARED_GROUP_AI_KEY_PREFIX = 'elec_shared_group_ai_key_v1_';
  const STATIC_HOST_NONG_PR_AI_MODELS = [
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite'
  ];
  const resolvedNongPrModelsByKeyCache = new Map();
  const unsupportedNongPrModels = new Set();

  const FALLBACK_CLOUD_API_URL =
    (root && root.PEA_FALLBACK_CLOUD_API_URL) ||
    'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';

  const THAI_SHORT_MONTHS = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];

  const SHIFT_TIME_PRESETS = [
    '00:30น.-08.30น.',
    '08:30น.-16.30น.',
    '16:30น.-00.30น.'
  ];

  const DEFAULT_SUBJECT = 'รายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง';
  const DEFAULT_REPORTER_ROLE = 'พนักงานสั่งการแก้ไขกระแสไฟฟ้าขัดข้อง';

  // Censored placeholders for fields 4, 5, 6, 7 (no real asset IDs, locations, GPS, job numbers, or personal names)
  const CENSORED_CAUSE_PLACEHOLDER =
    'เช่น เนื่องจากวันที่ XX ธ.ค.25XX\nเวลาประมาณ XX:XX น.\nรับแจ้งหม้อแปลงไฟฟ้า PEA XX-XXXXXX ขนาด XXX kVA ชำรุดไม่สามารถจ่ายไฟได้';
  const CENSORED_LOCATION_PLACEHOLDER =
    'เช่น บริเวณ หมู่บ้านXXXXXX พิกัด 13.XXXXXX, 101.XXXXXX';
  const CENSORED_ACTION_PLACEHOLDER =
    'เช่น ดำเนินการ\n-ขอหม้อแปลง XXX kVA จาก กฟส.XXXXXX\n-ตั้งหม้อแปลงใหม่ XX-XXXXXX ขนาด XXX kVA\n-จ่ายไฟคืนระบบเวลา XX.XX น.\nเลขใบงาน XXXXXXXXXX';
  const CENSORED_REPORTER_PLACEHOLDER =
    'เช่น นายXXXXXX XXXXXX';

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

  const ramPhotoCache = new Map();
  const driveUploadBlockedBranches = new Set();
  let mediaDbPromise = null;
  let cachedLogoDataUrl = '';
  let logoWarmPromise = null;
  let previewResizeObserver = null;
  let draftSaveTimer = null;
  let replacePhotoIndexTarget = -1;
  let pendingConfirmAction = null;
  let realtimeHooksInstalled = false;
  let isCloudPullInFlight = false;
  let lastCloudPullAtMs = 0;
  let lastCloudSyncPromise = Promise.resolve(true);
  let mountWorkspacePromise = null;
  let activeSaveReportPromise = null;
  let activeGpsPromise = null;
  let isResolvingMapLink = false;
  let irBroadcastChannel = null;
  let sigPadStrokes = [];
  let sigPadBaseDataUrl = '';
  let modalSigStrokes = [];
  let modalSigBaseDataUrl = '';

  try {
    if (typeof root.BroadcastChannel === 'function') {
      irBroadcastChannel = new root.BroadcastChannel('pea_incident_reports_channel_v1');
    }
  } catch (_e) {
    irBroadcastChannel = null;
  }

  function safeSetTimeout(fn, ms) {
    const impl = (root && typeof root.setTimeout === 'function' && root.setTimeout) ||
      (typeof setTimeout === 'function' && setTimeout);
    return impl ? impl(fn, ms) : (fn(), 0);
  }

  function safeClearTimeout(id) {
    const impl = (root && typeof root.clearTimeout === 'function' && root.clearTimeout) ||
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

  function normalizeOfficeBranchName(rawGrp) {
    const raw = String(rawGrp || '').trim();
    if (!raw || raw.toLowerCase() === 'admin' || raw === '__ALL__' || raw === '__ADMIN_ALL__' || raw.toUpperCase() === 'ALL') {
      return '';
    }
    try {
      if (root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function') {
        const n = String(root.PeaCore.normalizePeaGroupName(raw) || '').trim();
        if (n && n !== '__ALL__' && n !== '__ADMIN_ALL__') return n;
      }
      if (root.PEA_SMART_GRID_CONFIG && typeof root.PEA_SMART_GRID_CONFIG.normalizeBranchName === 'function') {
        const n2 = String(root.PEA_SMART_GRID_CONFIG.normalizeBranchName(raw) || '').trim();
        if (n2) return n2;
      }
    } catch (_e) {}
    return raw
      .replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
      .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function inferBranchFromRecipientText(toOrDearText) {
    const s = String(toOrDearText || '').trim();
    if (!s) return '';
    const m = s.match(/(กฟ[ก-ฮ]{1,2}\.?[^\s,()]+)/);
    if (m && m[1]) {
      return normalizeOfficeBranchName(m[1]);
    }
    return '';
  }

  function normalizeSignatureDataUrl(rawSig) {
    const s = String(rawSig || '').trim();
    if (!s) return '';
    if (!/^data:image\/(?:png|webp|jpeg|jpg|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
      return '';
    }
    const clean = s.replace(/\s+/g, '');
    return clean.length <= 160000 ? clean : '';
  }

  let nongPrSpeechRec = null;

  const state = {
    mounted: false,
    editingReportId: '',
    editingSavedAt: '',
    editingBaseUpdatedAt: 0,
    consentCrossPickerOpen: false,
    showArchivedHistory: false,
    highlightRedOnPreview: true,
    exportRedInk: false,
    rememberSignature: readRememberedSigner().rememberSignature !== false,
    headerExpanded: false,
    sourcePickerOpen: false,
    sourceFilterType: 'all',
    sourceFilterShift: '',
    sourceSearchQuery: '',
    nongPrPrompt: '',
    nongPrBusy: false,
    nongPrListening: false,
    nongPrLastResult: null,
    nongPrUndoSnapshot: null,
    historySearch: '',
    isBusyExporting: false,
    isSyncingCloud: false,
    form: createDefaultFormState(),
    photos: []
  };

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatThaiShortDate(dateInput) {
    const d = dateInput instanceof Date && !isNaN(dateInput.getTime()) ? dateInput : new Date();
    const day = d.getDate();
    const monthLabel = THAI_SHORT_MONTHS[d.getMonth()] || 'ม.ค.';
    const buddhistYear = d.getFullYear() + 543;
    return `${day} ${monthLabel}${buddhistYear}`;
  }

  function convertIsoDateToThaiShort(isoStr) {
    const m = String(isoStr || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return '';
    let yr = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const da = parseInt(m[3], 10);
    if (!yr || mo < 1 || mo > 12 || da < 1 || da > 31) return '';
    if (yr < 2400) yr += 543;
    return `${da} ${THAI_SHORT_MONTHS[mo - 1]}${yr}`;
  }

  function convertSlashThaiDateToShort(rawDate) {
    const s = String(rawDate || '').trim();
    if (!s) return '';
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (!m) return s;
    const da = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    let yr = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return s;
    if (yr < 100) yr += 2500;
    else if (yr < 2400) yr += 543;
    return `${da} ${THAI_SHORT_MONTHS[mo - 1]}${yr}`;
  }

  function getActiveOfficeBranch() {
    try {
      if (root.PeaCore && typeof root.PeaCore.getCurrentUserGroup === 'function') {
        const g = normalizeOfficeBranchName(root.PeaCore.getCurrentUserGroup());
        if (g) return g;
      }
      const cur = normalizeOfficeBranchName(rawStorageGet('elec_app_current_group'));
      if (cur) return cur;
      const last = normalizeOfficeBranchName(
        rawStorageGet('elec_last_logged_group_name') || rawStorageGet('elec_app_last_group_session')
      );
      if (last) return last;
    } catch (_e) {}
    return 'กฟส.บึง';
  }

  function getCurrentUsernameDisplay() {
    try {
      const u = String(
        rawStorageGet('elec_app_current_user') || rawStorageGet('elec_app_last_user_session') || ''
      ).trim();
      if (!u) return '';
      if (typeof root.formatTechDisplayName === 'function') {
        return String(root.formatTechDisplayName(u) || u).trim();
      }
      return u;
    } catch (_e) {
      return '';
    }
  }

  function isAdminUser() {
    try {
      if (typeof root.isCurrentUserAdmin === 'function') return Boolean(root.isCurrentUserAdmin());
      if (root.PeaCore && typeof root.PeaCore.isCurrentUserAdmin === 'function') {
        return Boolean(root.PeaCore.isCurrentUserAdmin());
      }
      const role = String(rawStorageGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
      return role === 'admin';
    } catch (_e) {
      return false;
    }
  }

  function isViewerReadOnly() {
    try {
      if (root.document?.body?.classList?.contains('role-viewer-readonly')) return true;
      if (root.PeaCore && typeof root.PeaCore.isViewerRole === 'function' && root.PeaCore.isViewerRole()) {
        return true;
      }
      const role = String(rawStorageGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
      return role === 'viewer';
    } catch (_e) {
      return false;
    }
  }

  function buildDefaultRecipientForBranch(branchName) {
    const clean = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    if (/^หผ\./.test(clean) || /^ผจก\./.test(clean)) return clean;
    return `หผ.ปบ.${clean}`;
  }

  function readRememberedSigner() {
    try {
      const raw = root.localStorage?.getItem(REPORTER_DEFAULT_KEY);
      if (!raw) {
        return {
          reporterName: '',
          reporterRole: DEFAULT_REPORTER_ROLE,
          signatureDataUrl: '',
          rememberSignature: true
        };
      }
      const parsed = JSON.parse(raw);
      const rememberSignature = parsed?.rememberSignature !== false;
      return {
        reporterName: String(parsed?.reporterName || '').trim(),
        reporterRole: String(parsed?.reporterRole || DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE,
        signatureDataUrl: rememberSignature ? normalizeSignatureDataUrl(parsed?.signatureDataUrl) : '',
        rememberSignature
      };
    } catch (_e) {
      return {
        reporterName: '',
        reporterRole: DEFAULT_REPORTER_ROLE,
        signatureDataUrl: '',
        rememberSignature: true
      };
    }
  }

  function rememberSignerDefaults(reporterName, reporterRole, signatureDataUrlOpt) {
    try {
      const prev = readRememberedSigner();
      const cleanName = String(reporterName ?? prev.reporterName ?? '').trim();
      const cleanRole = String(reporterRole || prev.reporterRole || DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE;
      const rememberSig = state.rememberSignature !== false;
      const nextSig =
        signatureDataUrlOpt !== undefined
          ? normalizeSignatureDataUrl(signatureDataUrlOpt)
          : prev.signatureDataUrl;
      const savedSig = rememberSig ? nextSig : '';
      if (!cleanName && cleanRole === DEFAULT_REPORTER_ROLE && !savedSig && rememberSig) {
        root.localStorage?.removeItem(REPORTER_DEFAULT_KEY);
        return;
      }
      root.localStorage?.setItem(
        REPORTER_DEFAULT_KEY,
        JSON.stringify({
          reporterName: cleanName,
          reporterRole: cleanRole,
          signatureDataUrl: savedSig,
          rememberSignature: rememberSig
        })
      );
    } catch (_e) {}
  }

  function getDefaultShiftTimeRange() {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= 30 && mins < 510) return '00:30น.-08.30น.';
    if (mins >= 510 && mins < 990) return '08:30น.-16.30น.';
    return '16:30น.-00.30น.';
  }

  function createDefaultFormState(branchOverride) {
    const branch = normalizeOfficeBranchName(branchOverride || getActiveOfficeBranch()) || 'กฟส.บึง';
    const recipient = buildDefaultRecipientForBranch(branch);
    const signer = readRememberedSigner();
    const todayShort = formatThaiShortDate(new Date());
    return {
      ownerGroup: branch,
      fromText: '',
      toText: recipient,
      docNo: '',
      docDate: todayShort,
      subjectText: DEFAULT_SUBJECT,
      dearText: recipient,
      workDate: todayShort,
      workTimeRange: getDefaultShiftTimeRange(),
      causeText: '',
      locationText: '',
      actionText: '',
      reporterName: signer.reporterName || '',
      reporterRole: signer.reporterRole || DEFAULT_REPORTER_ROLE,
      signatureDataUrl: signer.rememberSignature !== false ? signer.signatureDataUrl || '' : '',
      endorseToText: ''
    };
  }

  function normalizeFormPayload(raw, fallbackBranch) {
    const inferredBranch =
      normalizeOfficeBranchName(raw?.ownerGroup) ||
      inferBranchFromRecipientText(raw?.toText || raw?.dearText) ||
      normalizeOfficeBranchName(fallbackBranch) ||
      getActiveOfficeBranch();
    const base = createDefaultFormState(inferredBranch);
    if (!raw || typeof raw !== 'object') return base;
    const hasExplicitSigProp = Object.prototype.hasOwnProperty.call(raw, 'signatureDataUrl');
    return {
      ownerGroup: inferredBranch || base.ownerGroup,
      fromText: String(raw.fromText ?? '').trim(),
      toText: String(raw.toText ?? base.toText).trim() || base.toText,
      docNo: String(raw.docNo ?? '').trim(),
      docDate: String(raw.docDate ?? base.docDate).trim(),
      subjectText: String(raw.subjectText ?? DEFAULT_SUBJECT).trim() || DEFAULT_SUBJECT,
      dearText: String(raw.dearText ?? raw.toText ?? base.dearText).trim() || base.dearText,
      workDate: String(raw.workDate ?? base.workDate).trim(),
      workTimeRange: String(raw.workTimeRange ?? base.workTimeRange).trim(),
      causeText: String(raw.causeText ?? '').replace(/\r\n/g, '\n'),
      locationText: dedupeLocationCoordLines(String(raw.locationText ?? '')),
      actionText: String(raw.actionText ?? '').replace(/\r\n/g, '\n'),
      reporterName: String(raw.reporterName ?? base.reporterName).trim(),
      reporterRole: String(raw.reporterRole ?? DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE,
      signatureDataUrl: hasExplicitSigProp
        ? normalizeSignatureDataUrl(raw.signatureDataUrl)
        : base.signatureDataUrl,
      endorseToText: String(raw.endorseToText ?? '').trim()
    };
  }

  function dedupeLocationCoordLines(rawText) {
    const src = String(rawText ?? '').replace(/\r\n/g, '\n');
    if (!src) return '';
    // Collapse inline repeated identical "พิกัด lat, lon พิกัด lat, lon" on the same line
    const inlineCleaned = src.replace(
      /(พิกัด\s*:?\s*-?\d{1,2}\.\d{3,}\s*,\s*\d{2,3}\.\d{3,})(?:[ \t]+\1)+/g,
      '$1'
    );
    const lines = inlineCleaned.split('\n');
    if (lines.length <= 1) return inlineCleaned;

    const seenCoordKeys = new Set();
    const pureCoordLineRe = /^\s*พิกัด\s*:?\s*(-?\d{1,2}\.\d{3,})\s*,\s*(\d{2,3}\.\d{3,})\s*$/;
    const anyCoordInLineRe = /(-?\d{1,2}\.\d{3,})\s*,\s*(\d{2,3}\.\d{3,})/g;
    const outLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const pureMatch = line.match(pureCoordLineRe);
      if (pureMatch) {
        const key = `${Number(pureMatch[1]).toFixed(6)},${Number(pureMatch[2]).toFixed(6)}`;
        if (seenCoordKeys.has(key)) {
          continue;
        }
        seenCoordKeys.add(key);
        outLines.push(line);
        continue;
      }
      let m;
      anyCoordInLineRe.lastIndex = 0;
      while ((m = anyCoordInLineRe.exec(line)) !== null) {
        const latNum = Number(m[1]);
        const lonNum = Number(m[2]);
        if (Number.isFinite(latNum) && Number.isFinite(lonNum)) {
          seenCoordKeys.add(`${latNum.toFixed(6)},${lonNum.toFixed(6)}`);
        }
      }
      outLines.push(line);
    }
    return outLines.join('\n');
  }

  function upsertCoordIntoLocationText(existingText, latStr, lonStr) {
    const cleaned = dedupeLocationCoordLines(existingText).trim();
    const freshTag = `พิกัด ${latStr}, ${lonStr}`;
    if (!cleaned) {
      return `บริเวณ \n${freshTag}`;
    }
    const existingTagRe = /พิกัด\s*:?\s*-?\d{1,2}\.\d{3,}\s*,\s*\d{2,3}\.\d{3,}/;
    if (existingTagRe.test(cleaned)) {
      return dedupeLocationCoordLines(cleaned.replace(existingTagRe, freshTag));
    }
    return dedupeLocationCoordLines(`${cleaned}\n${freshTag}`);
  }

  function normalizePhotoList(rawPhotos) {
    if (!Array.isArray(rawPhotos)) return [];
    const out = [];
    for (let i = 0; i < rawPhotos.length && out.length < MAX_PHOTOS; i++) {
      const item = rawPhotos[i];
      if (!item || typeof item !== 'object') continue;
      const dataUrl = String(item.dataUrl || item.thumbDataUrl || '').trim();
      const driveFileId = String(item.driveFileId || '').trim();
      const driveUrl = String(item.driveUrl || '').trim();
      if (!dataUrl && !driveFileId && !/^https?:\/\//i.test(driveUrl)) continue;
      if (dataUrl && !/^data:image\//i.test(dataUrl) && !/^https?:\/\//i.test(dataUrl)) continue;
      out.push({
        id: String(item.id || `ph_${Date.now()}_${i}`),
        dataUrl: /^data:image\//i.test(dataUrl) ? dataUrl : '',
        thumbDataUrl: /^data:image\//i.test(String(item.thumbDataUrl || '')) ? String(item.thumbDataUrl) : '',
        driveFileId,
        driveUrl,
        caption: String(item.caption || '').trim()
      });
    }
    return out;
  }

  function notify(msg) {
    if (typeof root.showToast === 'function') {
      root.showToast(msg);
    }
  }

  // ================= Dedicated IndexedDB + Safe Fallback for 5-Photo Payloads =================
  function openMediaDb() {
    if (mediaDbPromise) return mediaDbPromise;
    let idb = null;
    try {
      idb = root.indexedDB;
    } catch (_e) {
      idb = null;
    }
    if (!idb || typeof idb.open !== 'function') {
      return Promise.resolve(null);
    }
    mediaDbPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db) => {
        if (settled) return;
        settled = true;
        safeClearTimeout(timer);
        if (!db) mediaDbPromise = null;
        resolve(db);
      };
      const timer = safeSetTimeout(() => finish(null), 2500);
      try {
        const req = idb.open(MEDIA_IDB_NAME, 1);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(MEDIA_IDB_STORE)) {
            db.createObjectStore(MEDIA_IDB_STORE);
          }
        };
        req.onerror = () => finish(null);
        req.onblocked = () => finish(null);
        req.onsuccess = (ev) => {
          const db = ev.target.result;
          db.onversionchange = () => {
            try { db.close(); } catch (_e) {}
            mediaDbPromise = null;
          };
          finish(db);
        };
      } catch (_err) {
        finish(null);
      }
    });
    return mediaDbPromise;
  }

  function readFallbackPhotoMap() {
    try {
      const raw = root.localStorage?.getItem(PHOTO_FALLBACK_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeFallbackPhotoEntry(recordId, photosArr) {
    try {
      if (!root.localStorage) return;
      const map = readFallbackPhotoMap();
      if (!photosArr || photosArr.length === 0) {
        delete map[recordId];
      } else {
        map[recordId] = photosArr;
      }
      const keys = Object.keys(map);
      while (keys.length > 15) {
        const oldest = keys.shift();
        if (oldest && oldest !== recordId) delete map[oldest];
      }
      root.localStorage.setItem(PHOTO_FALLBACK_STORAGE_KEY, JSON.stringify(map));
    } catch (_e) {}
  }

  async function savePhotosForRecord(recordId, photosArr) {
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return false;
    const normalized = normalizePhotoList(photosArr);
    ramPhotoCache.set(cleanId, normalized);

    const db = await openMediaDb();
    if (!db) {
      writeFallbackPhotoEntry(cleanId, normalized);
      return true;
    }

    const ok = await new Promise((resolve) => {
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        resolve(val);
      };
      try {
        const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
        tx.oncomplete = () => finish(true);
        tx.onerror = () => finish(false);
        tx.onabort = () => finish(false);
        const store = tx.objectStore(MEDIA_IDB_STORE);
        if (normalized.length === 0) {
          store.delete(cleanId);
        } else {
          store.put(normalized, cleanId);
        }
      } catch (_e) {
        finish(false);
      }
    });

    if (!ok) {
      writeFallbackPhotoEntry(cleanId, normalized);
    }
    return true;
  }

  // ================= Cloud API Helpers (Drive Photos + Shared History Shard) =================
  function irFetchWithTimeout(url, opts, timeoutMs) {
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
    return fetchFn(url, Object.assign({}, opts || {}, { signal: ctrl.signal })).finally(() => safeClearTimeout(timer));
  }

  function resolveBranchCloudApiUrl(branchOpt) {
    const grp = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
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
    const authUser = String(
      rawStorageGet('elec_app_current_user') || rawStorageGet('elec_app_last_user_session') || ''
    ).trim();
    const authToken = String(
      rawStorageGet('elec_app_session_token') ||
        rawStorageGet('elec_app_auth_token') ||
        rawStorageGet('elec_tech_session_token') ||
        ''
    ).trim();
    const role = String(rawStorageGet('elec_app_current_role') || 'user').split('::')[0].trim() || 'user';
    return { authUser, authToken, sessionToken: authToken, role };
  }

  async function postGasActionForBranch(payloadObj, branchOpt, timeoutMs) {
    const safeGrp = normalizeOfficeBranchName(branchOpt || payloadObj?.group) || getActiveOfficeBranch();
    let apiUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!apiUrl || root.navigator?.onLine === false) return null;
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) return null;

    const fullBody = JSON.stringify(
      Object.assign(
        {
          authUser: auth.authUser,
          authToken: auth.authToken,
          sessionToken: auth.sessionToken,
          role: auth.role,
          group: safeGrp
        },
        payloadObj || {}
      )
    );

    for (let hop = 0; hop < 2; hop++) {
      try {
        const res = await irFetchWithTimeout(
          apiUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: fullBody
          },
          timeoutMs || 20000
        );
        const json = res ? await res.json().catch(() => null) : null;
        if (json && json.wrongNode === true && json.targetApiUrl && hop === 0) {
          apiUrl = String(json.targetApiUrl).trim();
          continue;
        }
        return { res, json };
      } catch (_e) {
        break;
      }
    }
    return null;
  }

  async function createCompactThumbDataUrl(srcDataUrl) {
    const s = String(srcDataUrl || '');
    if (!s.startsWith('data:image/')) return '';
    if (s.length <= 5500) return s;
    if (typeof root.Image !== 'function' || !root.document?.createElement) {
      return s.length <= 14000 ? s : '';
    }
    return new Promise((resolve) => {
      const img = new root.Image();
      const timer = safeSetTimeout(() => resolve(''), 1500);
      img.onerror = () => {
        safeClearTimeout(timer);
        resolve('');
      };
      img.onload = () => {
        safeClearTimeout(timer);
        try {
          const maxDim = 240;
          let w = img.naturalWidth || img.width || 240;
          let h = img.naturalHeight || img.height || 180;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.max(1, Math.round((h * maxDim) / w));
              w = maxDim;
            } else {
              w = Math.max(1, Math.round((w * maxDim) / h));
              h = maxDim;
            }
          }
          const c = root.document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) {
            resolve('');
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const thumb = c.toDataURL('image/jpeg', 0.48);
          resolve(thumb && thumb.startsWith('data:image/') && thumb.length <= 16000 ? thumb : '');
        } catch (_e) {
          resolve('');
        }
      };
      img.src = s;
    });
  }

  async function uploadMissingReportPhotosToCloud(photosArr, ownerGroup, docDateHint) {
    const safeGrp = normalizeOfficeBranchName(ownerGroup) || getActiveOfficeBranch();
    const list = normalizePhotoList(photosArr);
    if (!list.length || isViewerReadOnly()) return { photos: list, uploadedAny: false };
    if (root.navigator?.onLine === false || driveUploadBlockedBranches.has(safeGrp)) {
      return { photos: list, uploadedAny: false };
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) return { photos: list, uploadedAny: false };

    let uploadedAny = false;
    const cleanHint = String(docDateHint || 'Incident').replace(/[\\/:*?"<>|#%\r\n\s]+/g, '_').slice(0, 24) || 'Incident';

    for (let i = 0; i < list.length; i++) {
      const ph = list[i];
      if (!ph || ph.driveFileId || !ph.dataUrl.startsWith('data:image/')) continue;
      const m = ph.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!m) continue;
      const out = await postGasActionForBranch(
        {
          action: 'uploadJobPhoto',
          group: safeGrp,
          jobLabel: `ใบรายงานเหตุการณ์_${cleanHint}_รูปที่${i + 1}`,
          mimeType: m[1],
          base64Data: m[2]
        },
        safeGrp,
        18000
      );
      const upData = out?.json;
      if (upData && upData.status !== 'error' && upData.ok !== false && upData.fileId) {
        ph.driveFileId = String(upData.fileId).trim();
        ph.driveUrl = String(upData.thumbUrl || upData.viewUrl || upData.directUrl || '').trim();
        uploadedAny = true;
      } else if (upData?.message && /DriveApp|permission|ไม่ได้รับอนุญาต/i.test(String(upData.message))) {
        driveUploadBlockedBranches.add(safeGrp);
        break;
      }
    }
    return { photos: list, uploadedAny };
  }

  async function fetchCloudPhotosByDriveIds(driveIds, ownerGroup) {
    const ids = Array.from(new Set((Array.isArray(driveIds) ? driveIds : []).map((x) => String(x || '').trim()).filter(Boolean)));
    const resultMap = new Map();
    if (!ids.length || root.navigator?.onLine === false) return resultMap;
    const safeGrp = normalizeOfficeBranchName(ownerGroup) || getActiveOfficeBranch();

    // Code.gs handleGetJobPhotoBase64_ slices fileIds to 3 per call, so request in chunks of 3
    for (let offset = 0; offset < ids.length; offset += 3) {
      const chunk = ids.slice(offset, offset + 3);
      const out = await postGasActionForBranch(
        {
          action: 'getJobPhotoBase64',
          group: safeGrp,
          fileIds: chunk
        },
        safeGrp,
        18000
      );
      const files = out?.json?.files;
      if (Array.isArray(files)) {
        files.forEach((f) => {
          if (!f || !f.fileId || !f.base64Data) return;
          const mime = String(f.mimeType || 'image/jpeg').trim();
          const rawB64 = String(f.base64Data).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
          if (rawB64) {
            resultMap.set(String(f.fileId).trim(), `data:${mime};base64,${rawB64}`);
          }
        });
      }
    }
    return resultMap;
  }

  async function loadPhotosForRecord(recordId, photoMetaHints, ownerGroupOpt) {
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return [];

    let found = null;
    if (ramPhotoCache.has(cleanId)) {
      found = ramPhotoCache.get(cleanId);
    } else {
      const db = await openMediaDb();
      if (db) {
        found = await new Promise((resolve) => {
          try {
            const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
            const req = tx.objectStore(MEDIA_IDB_STORE).get(cleanId);
            req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : null);
            req.onerror = () => resolve(null);
          } catch (_e) {
            resolve(null);
          }
        });
      }
      if (!found) {
        const fbMap = readFallbackPhotoMap();
        if (Array.isArray(fbMap[cleanId])) {
          found = fbMap[cleanId];
        }
      }
    }

    const hints = Array.isArray(photoMetaHints) ? photoMetaHints : [];
    let mergedList = [];

    if (Array.isArray(found) && found.length > 0 && hints.length === 0) {
      mergedList = normalizePhotoList(found);
    } else if (hints.length > 0) {
      const localById = new Map();
      (Array.isArray(found) ? found : []).forEach((locPh) => {
        if (locPh && locPh.id) localById.set(String(locPh.id), locPh);
        if (locPh && locPh.driveFileId) localById.set('fid:' + String(locPh.driveFileId), locPh);
      });

      for (let i = 0; i < hints.length && mergedList.length < MAX_PHOTOS; i++) {
        const h = hints[i];
        if (!h || typeof h !== 'object') continue;
        const matchLoc =
          (h.id && localById.get(String(h.id))) ||
          (h.driveFileId && localById.get('fid:' + String(h.driveFileId))) ||
          (Array.isArray(found) && found[i] && !h.driveFileId ? found[i] : null);

        const localHdUrl =
          matchLoc && /^data:image\//i.test(String(matchLoc.dataUrl || '')) &&
          (!matchLoc.isThumbOnly || !h.driveFileId)
            ? String(matchLoc.dataUrl)
            : '';
        const hintThumb = /^data:image\//i.test(String(h.thumbDataUrl || h.dataUrl || ''))
          ? String(h.thumbDataUrl || h.dataUrl)
          : '';

        mergedList.push({
          id: String(h.id || matchLoc?.id || `ph_${Date.now()}_${i}`),
          dataUrl: localHdUrl || hintThumb,
          thumbDataUrl: hintThumb || String(matchLoc?.thumbDataUrl || ''),
          isThumbOnly: Boolean(!localHdUrl && hintThumb && h.driveFileId),
          driveFileId: String(h.driveFileId || matchLoc?.driveFileId || '').trim(),
          driveUrl: String(h.driveUrl || matchLoc?.driveUrl || '').trim(),
          caption: typeof h.caption === 'string' ? h.caption : String(matchLoc?.caption || '')
        });
      }
    } else {
      mergedList = normalizePhotoList(found || []);
    }

    // Fetch full-resolution Drive photos for any item created/edited by another user on another device
    const missingDriveIds = mergedList
      .filter((p) => p.driveFileId && (!p.dataUrl || p.isThumbOnly))
      .map((p) => p.driveFileId);

    if (missingDriveIds.length > 0 && cleanId !== DRAFT_MEDIA_ID) {
      const downloadedMap = await fetchCloudPhotosByDriveIds(missingDriveIds, ownerGroupOpt);
      if (downloadedMap.size > 0) {
        mergedList = mergedList.map((p) => {
          if (p.driveFileId && downloadedMap.has(p.driveFileId)) {
            return {
              ...p,
              dataUrl: downloadedMap.get(p.driveFileId),
              isThumbOnly: false
            };
          }
          return p;
        });
      }
    }

    const finalPhotos = mergedList
      .filter((p) => /^data:image\//i.test(String(p.dataUrl || '')))
      .map((p) => ({
        id: p.id,
        dataUrl: p.dataUrl,
        thumbDataUrl: p.thumbDataUrl || '',
        driveFileId: p.driveFileId || '',
        driveUrl: p.driveUrl || '',
        caption: p.caption || ''
      }));

    if (finalPhotos.length > 0) {
      await savePhotosForRecord(cleanId, finalPhotos);
    }
    return finalPhotos.map((p) => ({ ...p }));
  }

  async function deletePhotosForRecord(recordId) {
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return;
    ramPhotoCache.delete(cleanId);
    writeFallbackPhotoEntry(cleanId, []);
    const db = await openMediaDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.objectStore(MEDIA_IDB_STORE).delete(cleanId);
      } catch (_e) {
        resolve(false);
      }
    });
  }

  // ================= Saved Reports Metadata Index + Multi-User Cloud Shard Merge =================
  function readAllSavedReportsMetaRaw() {
    try {
      const raw = root.localStorage?.getItem(META_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((r) => r && typeof r === 'object' && r.id);
    } catch (_e) {
      return [];
    }
  }

  function readAllSavedReportsMeta() {
    return readAllSavedReportsMetaRaw().filter((r) => !r._deleted);
  }

  function writeAllSavedReportsMeta(list) {
    try {
      const safeList = Array.isArray(list) ? list : [];
      root.localStorage?.setItem(META_STORAGE_KEY, JSON.stringify(safeList));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function mergeIncidentReportRecords(listA, listB) {
    const byId = new Map();
    const TOMBSTONE_MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    const ingest = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const rec = arr[i];
        if (!rec || typeof rec !== 'object' || !rec.id) continue;
        const id = String(rec.id).trim();
        if (!id) continue;
        const recMs = Number(rec.updatedAtMs || rec.createdAtMs || 0) || 0;
        if (rec._deleted && recMs > 0 && now - recMs > TOMBSTONE_MAX_AGE_MS) continue;

        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, { ...rec, id });
          continue;
        }
        const prevMs = Number(prev.updatedAtMs || prev.createdAtMs || 0) || 0;
        const nextWins =
          recMs > prevMs ||
          (recMs === prevMs && Boolean(rec._deleted) && !prev._deleted) ||
          (recMs === prevMs && !rec._deleted && !prev._deleted &&
            JSON.stringify(rec.photoCaptions || []).length > JSON.stringify(prev.photoCaptions || []).length);

        if (nextWins) {
          if (!rec._deleted && Array.isArray(rec.photoCaptions) && Array.isArray(prev.photoCaptions)) {
            rec.photoCaptions = rec.photoCaptions.map((pc, idx) => {
              const oldPc = prev.photoCaptions.find((p) => p && p.id === pc?.id) || prev.photoCaptions[idx];
              if (!oldPc || !pc) return pc;
              return {
                ...pc,
                driveFileId: pc.driveFileId || oldPc.driveFileId || '',
                driveUrl: pc.driveUrl || oldPc.driveUrl || '',
                thumbDataUrl: pc.thumbDataUrl || oldPc.thumbDataUrl || ''
              };
            });
          }
          byId.set(id, { ...rec, id });
        }
      }
    };

    ingest(listA);
    ingest(listB);

    const collapsed = collapseAccidentalDuplicateTwins(Array.from(byId.values()));
    return collapsed.sort(
      (a, b) => (Number(b.updatedAtMs || b.createdAtMs || 0) || 0) - (Number(a.updatedAtMs || a.createdAtMs || 0) || 0)
    );
  }

  function buildReportContentFingerprint(rec) {
    const grp = normalizeOfficeBranchName(rec?.ownerGroup) || inferBranchFromRecipientText(rec?.toText) || 'กฟส.บึง';
    const norm = (s) => String(s || '').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
    const cleanLoc = norm(dedupeLocationCoordLines(rec?.locationText || ''));
    const pCount = Number(
      rec?.photoCount != null ? rec.photoCount : Array.isArray(rec?.photoCaptions) ? rec.photoCaptions.length : 0
    ) || 0;
    const sigMarker = rec?.signatureDataUrl ? String(rec.signatureDataUrl).length : 0;
    return [
      grp,
      norm(rec?.docDate),
      norm(rec?.workDate),
      norm(rec?.workTimeRange),
      norm(rec?.causeText),
      cleanLoc,
      norm(rec?.actionText),
      norm(rec?.reporterName),
      sigMarker,
      pCount
    ].join('||');
  }

  function countPopulatedDriveIds(rec) {
    if (!Array.isArray(rec?.photoCaptions)) return 0;
    return rec.photoCaptions.filter((p) => p && String(p.driveFileId || '').trim()).length;
  }

  function collapseAccidentalDuplicateTwins(records) {
    if (!Array.isArray(records) || !records.length) return [];
    const TWIN_WINDOW_MS = 30000;
    const nowMs = Date.now();

    const cloned = records.map((r) => {
      if (!r || typeof r !== 'object' || r._deleted) return r;
      const fixedLoc = dedupeLocationCoordLines(r.locationText || '');
      return fixedLoc !== r.locationText ? { ...r, locationText: fixedLoc } : { ...r };
    });

    // Rank active candidates so the best survivor is chosen first
    const activeIndices = [];
    for (let i = 0; i < cloned.length; i++) {
      if (cloned[i] && !cloned[i]._deleted && !cloned[i].isIntentionalClone) {
        activeIndices.push(i);
      }
    }

    activeIndices.sort((ia, ib) => {
      const a = cloned[ia];
      const b = cloned[ib];
      const aActiveEdit = state.editingReportId && a.id === state.editingReportId ? 1 : 0;
      const bActiveEdit = state.editingReportId && b.id === state.editingReportId ? 1 : 0;
      if (aActiveEdit !== bActiveEdit) return bActiveEdit - aActiveEdit;
      const aDrive = countPopulatedDriveIds(a);
      const bDrive = countPopulatedDriveIds(b);
      if (aDrive !== bDrive) return bDrive - aDrive;
      return (Number(b.updatedAtMs || b.createdAtMs || 0) || 0) - (Number(a.updatedAtMs || a.createdAtMs || 0) || 0);
    });

    const keepersByFp = new Map();
    for (let k = 0; k < activeIndices.length; k++) {
      const idx = activeIndices[k];
      const rec = cloned[idx];
      const hasContent = Boolean(
        String(rec.causeText || '').trim() ||
          String(rec.locationText || '').trim() ||
          String(rec.actionText || '').trim()
      );
      if (!hasContent) continue;

      const fp = buildReportContentFingerprint(rec);
      const recCreated = Number(rec.createdAtMs || rec.updatedAtMs || 0) || 0;
      const existingKeepers = keepersByFp.get(fp) || [];
      const matchedKeeper = existingKeepers.find((kp) => {
        const kpCreated = Number(kp.createdAtMs || kp.updatedAtMs || 0) || 0;
        return kpCreated > 0 && recCreated > 0 && Math.abs(kpCreated - recCreated) <= TWIN_WINDOW_MS;
      });

      if (!matchedKeeper) {
        existingKeepers.push(rec);
        keepersByFp.set(fp, existingKeepers);
      } else {
        // Preserve any Drive photo metadata onto the surviving keeper before tombstoning the accidental twin
        if (Array.isArray(rec.photoCaptions) && Array.isArray(matchedKeeper.photoCaptions)) {
          matchedKeeper.photoCaptions = matchedKeeper.photoCaptions.map((pc, pIdx) => {
            const twinPc = rec.photoCaptions[pIdx];
            if (!pc || !twinPc) return pc;
            return {
              ...pc,
              driveFileId: pc.driveFileId || twinPc.driveFileId || '',
              driveUrl: pc.driveUrl || twinPc.driveUrl || '',
              thumbDataUrl: pc.thumbDataUrl || twinPc.thumbDataUrl || ''
            };
          });
        }
        const safeBranch =
          normalizeOfficeBranchName(rec.ownerGroup) || inferBranchFromRecipientText(rec.toText) || 'กฟส.บึง';
        cloned[idx] = {
          id: rec.id,
          ownerGroup: safeBranch,
          _deleted: true,
          updatedAtMs: Math.max(
            nowMs,
            (Number(rec.updatedAtMs || 0) || 0) + 1,
            (Number(matchedKeeper.updatedAtMs || 0) || 0) + 1
          )
        };
      }
    }

    return cloned;
  }

  function healSavedReportsTwinsAndCoordsLocal() {
    try {
      const prevRaw = readAllSavedReportsMetaRaw();
      if (!prevRaw.length) return false;
      const healed = mergeIncidentReportRecords(prevRaw, []);
      if (JSON.stringify(prevRaw) !== JSON.stringify(healed)) {
        writeAllSavedReportsMeta(healed);
        const touchedBranches = new Set();
        healed.forEach((r) => {
          if (r && r._deleted && r.ownerGroup) {
            const prevItem = prevRaw.find((p) => p && p.id === r.id);
            if (prevItem && !prevItem._deleted) {
              touchedBranches.add(normalizeOfficeBranchName(r.ownerGroup) || 'กฟส.บึง');
            }
          }
        });
        touchedBranches.forEach((b) => {
          lastCloudSyncPromise = pushBranchIncidentReportsShardToCloud(b).catch(() => false);
        });
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function compactBranchRecordsForCloudQuota(records, branchName) {
    const cleanBranch = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    const branchRecs = records
      .filter((r) => {
        if (!r || !r.id) return false;
        const rGrp = normalizeOfficeBranchName(r.ownerGroup) || inferBranchFromRecipientText(r.toText) || 'กฟส.บึง';
        return rGrp === cleanBranch;
      })
      .slice(0, 65)
      .map((r) => {
        if (r._deleted) {
          return {
            id: r.id,
            ownerGroup: cleanBranch,
            _deleted: true,
            updatedAtMs: Number(r.updatedAtMs || Date.now())
          };
        }
        return {
          ...r,
          ownerGroup: cleanBranch,
          photoCaptions: Array.isArray(r.photoCaptions)
            ? r.photoCaptions.map((pc) => ({
                id: String(pc?.id || ''),
                caption: String(pc?.caption || ''),
                driveFileId: String(pc?.driveFileId || ''),
                driveUrl: String(pc?.driveUrl || ''),
                thumbDataUrl: String(pc?.thumbDataUrl || '')
              }))
            : []
        };
      });

    // Ensure total shard JSON fits comfortably under Google Sheets 50,000-character cell limit (< 37,000 chars)
    let serialized = JSON.stringify(branchRecs);
    if (serialized.length > 36500) {
      for (let i = branchRecs.length - 1; i >= 0 && serialized.length > 36500; i--) {
        const rec = branchRecs[i];
        if (Array.isArray(rec.photoCaptions)) {
          rec.photoCaptions = rec.photoCaptions.map((pc) => ({
            id: pc.id,
            caption: pc.caption,
            driveFileId: pc.driveFileId,
            driveUrl: pc.driveUrl
          }));
        }
        serialized = JSON.stringify(branchRecs);
      }
    }
    if (serialized.length > 36500) {
      for (let i = branchRecs.length - 1; i >= 5 && serialized.length > 36500; i--) {
        if (branchRecs[i] && branchRecs[i].signatureDataUrl) {
          delete branchRecs[i].signatureDataUrl;
          serialized = JSON.stringify(branchRecs);
        }
      }
    }
    while (branchRecs.length > 10 && serialized.length > 37500) {
      branchRecs.pop();
      serialized = JSON.stringify(branchRecs);
    }
    return branchRecs;
  }

  function parseShardRecordsArray(shardEntry) {
    if (!shardEntry || typeof shardEntry !== 'object') return [];
    const raw = shardEntry.recordsJson || shardEntry.payloadJson || '';
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.records)) return parsed.records;
      } catch (_e) {}
    }
    return Array.isArray(shardEntry.records) ? shardEntry.records : [];
  }

  function ingestIncidentReportsFromTechLocMap(locMapOverride) {
    try {
      let locMap = locMapOverride;
      if (!locMap || typeof locMap !== 'object') {
        const raw = rawStorageGet(TECH_LOC_MAP_KEY);
        if (!raw) return false;
        locMap = JSON.parse(raw);
      }
      if (!locMap || typeof locMap !== 'object') return false;

      const cloudRecords = [];
      Object.keys(locMap).forEach((k) => {
        if (!String(k).startsWith(CLOUD_SHARD_PREFIX)) return;
        const shardBranch = normalizeOfficeBranchName(String(k).slice(CLOUD_SHARD_PREFIX.length)) || 'กฟส.บึง';
        const arr = parseShardRecordsArray(locMap[k]);
        arr.forEach((rec) => {
          if (rec && typeof rec === 'object' && rec.id) {
            cloudRecords.push({
              ...rec,
              ownerGroup: normalizeOfficeBranchName(rec.ownerGroup) || shardBranch
            });
          }
        });
      });

      if (!cloudRecords.length) return false;
      const prevRaw = readAllSavedReportsMetaRaw();
      const merged = mergeIncidentReportRecords(prevRaw, cloudRecords);
      const prevSig = JSON.stringify(prevRaw);
      const nextSig = JSON.stringify(merged);
      if (nextSig !== prevSig) {
        writeAllSavedReportsMeta(merged);
        if (state.mounted) {
          renderHistorySection();
        }
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function readPendingSyncBranches() {
    try {
      const raw = root.localStorage?.getItem(PENDING_CLOUD_SYNC_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch (_e) {
      return [];
    }
  }

  function markBranchPendingCloudSync(branchName) {
    const clean = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    const set = new Set(readPendingSyncBranches());
    set.add(clean);
    try {
      root.localStorage?.setItem(PENDING_CLOUD_SYNC_KEY, JSON.stringify(Array.from(set)));
    } catch (_e) {}
  }

  function clearBranchPendingCloudSync(branchName) {
    const clean = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    const next = readPendingSyncBranches().filter((g) => g !== clean);
    try {
      if (next.length > 0) root.localStorage?.setItem(PENDING_CLOUD_SYNC_KEY, JSON.stringify(next));
      else root.localStorage?.removeItem(PENDING_CLOUD_SYNC_KEY);
    } catch (_e) {}
  }

  function isConfirmedGasPatchSuccess(res, json) {
    if (!res || !res.ok || !json || typeof json !== 'object') return false;
    if (json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true) return false;
    if (json.wrongNode === true || json.skippedBusyRam === true || json.skippedQuota === true || json.patched === false) return false;
    return true;
  }

  function combineActiveAndArchivedReportsForCloud(activeArr) {
    const base = Array.isArray(activeArr) ? activeArr : [];
    if (!root.PeaFieldSuite || typeof root.PeaFieldSuite.loadArchivedRecordsForDocType !== 'function') {
      return base;
    }
    const archived = root.PeaFieldSuite.loadArchivedRecordsForDocType('ir');
    if (!Array.isArray(archived) || archived.length === 0) return base;
    const seen = new Set(base.map((r) => String(r?.id || '')).filter(Boolean));
    const merged = base.slice();
    archived.forEach((ar) => {
      const id = String(ar?.id || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const copy = { ...ar };
      delete copy.__archiveBucket;
      merged.push(copy);
    });
    return merged;
  }

  async function pushBranchIncidentReportsShardToCloud(branchOpt) {
    if (isViewerReadOnly() || Boolean(root.PeaCore?.simSandbox?.active)) return false;
    const safeGrp = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;

    // First merge any newer records currently sitting in elec_tech_locations_map so concurrent user saves never collide
    ingestIncidentReportsFromTechLocMap();
    const allRaw = combineActiveAndArchivedReportsForCloud(readAllSavedReportsMetaRaw());
    const compactBranchRecs = compactBranchRecordsForCloudQuota(allRaw, safeGrp);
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
      recordsJson: JSON.stringify(compactBranchRecs)
    };

    try {
      const rawLoc = rawStorageGet(TECH_LOC_MAP_KEY);
      const locMap = rawLoc ? JSON.parse(rawLoc) : {};
      if (locMap && typeof locMap === 'object') {
        locMap[shardKey] = shardPayload;
        root.localStorage?.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
      }
    } catch (_e) {}

    try {
      irBroadcastChannel?.postMessage({ type: 'INCIDENT_REPORTS_UPDATED', branch: safeGrp, ts: Date.now() });
    } catch (_e) {}

    markBranchPendingCloudSync(safeGrp);
    if (root.navigator?.onLine === false) return false;

    try {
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
        return true;
      }
    } catch (_e) {}
    return false;
  }

  async function pullLatestIncidentReportsFromCloud(forceNow) {
    if (isCloudPullInFlight || root.navigator?.onLine === false) return false;
    const now = Date.now();
    if (!forceNow && now - lastCloudPullAtMs < 10000) {
      return ingestIncidentReportsFromTechLocMap();
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) {
      return ingestIncidentReportsFromTechLocMap();
    }

    isCloudPullInFlight = true;
    state.isSyncingCloud = true;
    updateSyncButtonIndicator();

    try {
      const safeGrp = getActiveOfficeBranch();
      let baseUrl = resolveBranchCloudApiUrl(safeGrp);
      if (!baseUrl) return false;

      const adminViewingAll = isAdminUser() && !normalizeOfficeBranchName(rawStorageGet('elec_app_current_group'));
      const grpParam = adminViewingAll ? '' : safeGrp;

      for (let hop = 0; hop < 2; hop++) {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const getUrl =
          `${baseUrl}${sep}group=${encodeURIComponent(grpParam)}` +
          `&authUser=${encodeURIComponent(auth.authUser)}` +
          `&authToken=${encodeURIComponent(auth.authToken)}` +
          `&role=${encodeURIComponent(auth.role)}` +
          `&_ir_ts=${Date.now()}`;

        const res = await irFetchWithTimeout(getUrl, { method: 'GET' }, 18000);
        const data = res ? await res.json().catch(() => null) : null;
        if (data && data.wrongNode === true && data.targetApiUrl && hop === 0) {
          baseUrl = String(data.targetApiUrl).trim();
          continue;
        }
        let remoteLocMap = null;
        if (data && typeof data === 'object') {
          if (data.techLocations && typeof data.techLocations === 'object') {
            remoteLocMap = data.techLocations;
          } else if (Array.isArray(data.jobs)) {
            const regRow = data.jobs.find((j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc'));
            if (regRow?.techLocations && typeof regRow.techLocations === 'object') {
              remoteLocMap = regRow.techLocations;
            }
          } else if (Array.isArray(data)) {
            const regRow2 = data.find((j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc'));
            if (regRow2?.techLocations && typeof regRow2.techLocations === 'object') {
              remoteLocMap = regRow2.techLocations;
            }
          }
        }
        if (remoteLocMap) {
          lastCloudPullAtMs = Date.now();
          // Mirror incoming __SYSTEM_INCIDENT_REPORTS__* entries into local elec_tech_locations_map as well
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
            if (locTouched) {
              root.localStorage?.setItem(TECH_LOC_MAP_KEY, JSON.stringify(curLoc));
            }
          } catch (_e) {}
          const changed = ingestIncidentReportsFromTechLocMap(remoteLocMap);
          if (state.mounted) renderHistorySection();
          return changed;
        }
        break;
      }
    } catch (_e) {
    } finally {
      isCloudPullInFlight = false;
      state.isSyncingCloud = false;
      updateSyncButtonIndicator();
    }
    return false;
  }

  async function flushPendingIncidentReportShards() {
    if (root.navigator?.onLine === false || isViewerReadOnly()) return;
    const pending = readPendingSyncBranches();
    for (let i = 0; i < pending.length; i++) {
      await pushBranchIncidentReportsShardToCloud(pending[i]);
    }
  }

  function installRealtimeSyncHooksOnce() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;

    if (root.PeaFieldSuite && typeof root.PeaFieldSuite.registerOfflinePhotoQueueHandler === 'function') {
      root.PeaFieldSuite.registerOfflinePhotoQueueHandler('ir', async (queueItem) => {
        const recId = String(queueItem?.recordId || '').trim();
        if (!recId) return true;
        const allRaw = readAllSavedReportsMetaRaw();
        const rec = allRaw.find((r) => r && !r._deleted && r.id === recId);
        if (!rec) return true;
        const targetGroup = normalizeOfficeBranchName(queueItem?.ownerGroup || rec.ownerGroup) || getActiveOfficeBranch();
        await syncSavedReportMediaAndShardInBackground(recId, targetGroup, rec.docDate || rec.workDate);
        const refreshed = await loadPhotosForRecord(recId, null, targetGroup);
        const stillPending = refreshed.some((p) => p && p.dataUrl && !p.driveFileId);
        return !stillPending;
      });
    }

    root.addEventListener?.('storage', (ev) => {
      if (!ev || !ev.key || ev.key === META_STORAGE_KEY || ev.key === TECH_LOC_MAP_KEY || ev.key === 'elec_app_current_group') {
        ingestIncidentReportsFromTechLocMap();
        if (state.mounted) renderHistorySection();
      }
    });

    root.addEventListener?.('online', () => {
      flushPendingIncidentReportShards().catch(() => {});
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.flushOfflinePhotoSyncQueue === 'function') {
        root.PeaFieldSuite.flushOfflinePhotoSyncQueue().catch(() => {});
      }
      if (state.mounted) pullLatestIncidentReportsFromCloud(true).catch(() => {});
    });

    if (root.PeaCore && typeof root.PeaCore.onRealtimeChange === 'function') {
      root.PeaCore.onRealtimeChange((keys) => {
        if (
          Array.isArray(keys) &&
          keys.some((k) => k === TECH_LOC_MAP_KEY || k === META_STORAGE_KEY || k === 'elec_app_current_group' || k === 'elec_app_current_role')
        ) {
          ingestIncidentReportsFromTechLocMap();
          if (state.mounted) renderHistorySection();
        }
      });
    }

    if (irBroadcastChannel) {
      irBroadcastChannel.onmessage = () => {
        ingestIncidentReportsFromTechLocMap();
        if (state.mounted) renderHistorySection();
      };
    }
  }

  function getVisibleSavedReports() {
    ingestIncidentReportsFromTechLocMap();
    let all = readAllSavedReportsMeta();
    if (state.showArchivedHistory && root.PeaFieldSuite && typeof root.PeaFieldSuite.loadArchivedRecordsForDocType === 'function') {
      const archived = root.PeaFieldSuite.loadArchivedRecordsForDocType('ir');
      if (Array.isArray(archived) && archived.length > 0) {
        const seenIds = new Set(all.map((r) => r.id));
        archived.forEach((ar) => {
          if (ar && ar.id && !ar._deleted && !seenIds.has(ar.id)) {
            seenIds.add(ar.id);
            all.push(ar);
          }
        });
      }
    }
    const explicitAdminBranch = isAdminUser()
      ? normalizeOfficeBranchName(rawStorageGet('elec_app_current_group'))
      : '';
    const activeBranch = getActiveOfficeBranch();
    const q = String(state.historySearch || '').trim().toLowerCase();

    return all
      .filter((item) => {
        const itemGrp = normalizeOfficeBranchName(item.ownerGroup) || inferBranchFromRecipientText(item.toText);
        if (isAdminUser()) {
          if (explicitAdminBranch && itemGrp && itemGrp !== explicitAdminBranch) return false;
        } else {
          // Every "ผู้ใช้งานทั่วไป" sees all incident reports belonging to their branch (and any ungrouped/shared local report)
          if (itemGrp && activeBranch && itemGrp !== activeBranch) return false;
        }
        if (!q) return true;
        const hay = [
          item.docDate,
          item.workDate,
          item.workTimeRange,
          item.causeText,
          item.locationText,
          item.actionText,
          item.reporterName,
          item.updatedBy,
          item.toText,
          item.subjectText,
          item.ownerGroup
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0));
  }

  // ================= Coordinate & LINE Message Formatting =================
  function extractCoordinatesFromText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    try {
      if (root.PeaCoordsKit && typeof root.PeaCoordsKit.parseAnyCoordSync === 'function') {
        const parsed = root.PeaCoordsKit.parseAnyCoordSync(text);
        if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
          return { lat: Number(parsed.lat.toFixed(6)), lon: Number(parsed.lon.toFixed(6)) };
        }
      }
    } catch (_e) {}
    const m = text.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(\d{2,3}\.\d{3,})/);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return null;
    }
    return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
  }

  function buildLineReportText(formObj, photosArr) {
    const f = normalizeFormPayload(formObj);
    const photos = Array.isArray(photosArr) ? photosArr : [];
    const lines = [];
    lines.push(`📄 ${f.subjectText || DEFAULT_SUBJECT}`);
    if (f.toText) lines.push(`ถึง/เรียน: ${f.toText}`);
    if (f.fromText) lines.push(`จาก: ${f.fromText}`);
    if (f.docNo) lines.push(`เลขที่: ${f.docNo}`);
    lines.push(`วันที่รายงาน: ${f.docDate || '-'}`);
    lines.push(`ปฏิบัติงานเมื่อวันที่: ${f.workDate || '-'} เวลา ${f.workTimeRange || '-'}`);
    lines.push('────────────────────');
    lines.push(`⚡ สาเหตุ:\n${String(f.causeText || '-').trim() || '-'}`);
    lines.push(`📍 สถานที่เกิดเหตุ:\n${String(f.locationText || '-').trim() || '-'}`);
    const coord = extractCoordinatesFromText(f.locationText);
    if (coord) {
      lines.push(`🗺️ แผนที่พิกัด: https://maps.google.com/?q=${coord.lat},${coord.lon}`);
    }
    lines.push(`🛠️ การแก้ไข:\n${String(f.actionText || '-').trim() || '-'}`);
    const photoTotal =
      photos.length ||
      Math.max(0, Number(formObj?.photoCount || (Array.isArray(formObj?.photoCaptions) ? formObj.photoCaptions.length : 0) || 0));
    if (photoTotal > 0) {
      const capSource =
        photos.length > 0
          ? photos
          : Array.isArray(formObj?.photoCaptions)
            ? formObj.photoCaptions
            : [];
      const capSummary = capSource
        .map((p, idx) => (p?.caption ? `  ${idx + 1}) ${p.caption}` : ''))
        .filter(Boolean);
      lines.push(`📷 แนบรูปภาพประกอบ: ${photoTotal} รูป`);
      if (capSummary.length > 0) {
        lines.push(capSummary.join('\n'));
      }
    }
    lines.push('────────────────────');
    lines.push(`ผู้รายงาน: ${f.reporterName || '-'}`);
    lines.push(`(${f.reporterRole || DEFAULT_REPORTER_ROLE})`);
    return lines.join('\n');
  }

  // ================= Official PEA Logo Loader =================
  function getLogoSrcForDom() {
    if (cachedLogoDataUrl) return cachedLogoDataUrl;
    try {
      const custom = root.localStorage?.getItem('pea_custom_logo_v4');
      if (custom && /^data:image\//i.test(custom)) {
        cachedLogoDataUrl = custom;
        return custom;
      }
    } catch (_e) {}
    return './pea-logo.png';
  }

  function ensureLogoDataUrlReady() {
    if (cachedLogoDataUrl) return Promise.resolve(cachedLogoDataUrl);
    try {
      const custom = root.localStorage?.getItem('pea_custom_logo_v4');
      if (custom && /^data:image\//i.test(custom)) {
        cachedLogoDataUrl = custom;
        return Promise.resolve(cachedLogoDataUrl);
      }
    } catch (_e) {}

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
                root.document?.querySelectorAll('.pea-ir-logo-img').forEach((img) => {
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

  function warmLogoDataUrlCache() {
    ensureLogoDataUrlReady().catch(() => {});
  }

  // ================= Official A4 Page 1 + Paginated Photo Pages HTML Builders (Live Screen Preview & Print) =================
  function computeAdaptiveTableMetrics(f) {
    const maxLen = Math.max(
      String(f.causeText || '').length,
      String(f.locationText || '').length,
      String(f.actionText || '').length
    );
    const maxLines = Math.max(
      String(f.causeText || '').split('\n').length,
      String(f.locationText || '').split('\n').length,
      String(f.actionText || '').split('\n').length
    );
    if (maxLen > 520 || maxLines > 15) {
      return { fontSizePx: 16.5, lineHeight: 1.38, minHeightPx: 255, topSpacingScale: 0.86 };
    }
    if (maxLen > 320 || maxLines > 11) {
      return { fontSizePx: 18.8, lineHeight: 1.41, minHeightPx: 280, topSpacingScale: 0.92 };
    }
    return { fontSizePx: MEMO_FONT_PX, lineHeight: 1.44, minHeightPx: 308, topSpacingScale: 1 };
  }

  function chunkPhotosForA4Pages(photosArr, perPage) {
    const photos = normalizePhotoList(photosArr).filter((p) => p && p.dataUrl);
    const limit = Math.max(1, parseInt(perPage, 10) || PHOTOS_PER_A4_PAGE);
    if (photos.length === 0) return [];
    const totalPhotoPages = Math.ceil(photos.length / limit);
    const chunks = [];
    for (let i = 0; i < photos.length; i += limit) {
      const items = photos.slice(i, i + limit);
      chunks.push({
        pageIndex: chunks.length,
        sheetNumber: chunks.length + 2,
        totalPhotoPages,
        startPhotoNumber: i + 1,
        endPhotoNumber: i + items.length,
        totalPhotos: photos.length,
        items
      });
    }
    return chunks;
  }

  function buildOfficialMemoPage1Html(formObj, options) {
    const f = normalizeFormPayload(formObj);
    const opts = options && typeof options === 'object' ? options : {};
    const useRedHighlight = Boolean(opts.redHighlight);
    const varClass = useRedHighlight ? 'pea-ir-var pea-ir-var-red' : 'pea-ir-var';
    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);
    const metrics = computeAdaptiveTableMetrics(f);
    const gapTop = (px) => Math.round(px * metrics.topSpacingScale);
    const hasSig = Boolean(f.signatureDataUrl);
    const fitSingleIntroLine =
      String(f.workDate || '').length + String(f.workTimeRange || '').length <= 36;

    const docDateDisp = f.docDate ? escapeHtml(f.docDate) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const workDateDisp = f.workDate ? escapeHtml(f.workDate) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const workTimeDisp = f.workTimeRange ? escapeHtml(f.workTimeRange) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const reporterNameDisp = f.reporterName ? escapeHtml(f.reporterName) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';

    return (
      '<div class="pea-ir-a4-sheet pea-report-paper" data-ir-page="1" data-memo-font-pt="' + MEMO_FONT_PT + '">' +
        '<div class="pea-ir-a4-top-body">' +
          '<div class="pea-ir-logo-wrap">' +
            `<img src="${logoSrc}" alt="การไฟฟ้าส่วนภูมิภาค" class="pea-ir-logo-img" onerror="this.onerror=null;this.src='${fallbackSvg}';">` +
          '</div>' +

          '<div class="pea-ir-meta-grid">' +
            '<div class="pea-ir-meta-row">' +
              '<div class="pea-ir-meta-left"><span class="pea-ir-lbl">จาก</span><span class="pea-ir-val">' + escapeHtml(f.fromText) + '</span></div>' +
              '<div class="pea-ir-meta-right"><span class="pea-ir-lbl">ถึง</span><span class="pea-ir-val">' + escapeHtml(f.toText) + '</span></div>' +
            '</div>' +
            '<div class="pea-ir-meta-row">' +
              '<div class="pea-ir-meta-left"><span class="pea-ir-lbl">เลขที่</span><span class="pea-ir-val">' + escapeHtml(f.docNo) + '</span></div>' +
              `<div class="pea-ir-meta-right"><span class="pea-ir-lbl">วันที่</span><span class="pea-ir-val ${varClass}">${docDateDisp}</span></div>` +
            '</div>' +
            '<div class="pea-ir-meta-row pea-ir-meta-full">' +
              '<span class="pea-ir-lbl">เรื่อง</span><span class="pea-ir-val">' + escapeHtml(f.subjectText || DEFAULT_SUBJECT) + '</span>' +
            '</div>' +
          '</div>' +

          `<div class="pea-ir-dear-row" style="margin-top:${gapTop(18)}px;">` +
            '<span class="pea-ir-lbl">เรียน</span><span class="pea-ir-val">' + escapeHtml(f.dearText || f.toText) + '</span>' +
          '</div>' +

          `<div class="pea-ir-intro" style="margin-top:${gapTop(16)}px;">` +
            `<div class="pea-ir-intro-indent${fitSingleIntroLine ? ' pea-ir-intro-fit1' : ''}">ตามที่ข้าพเจ้าได้ปฏิบัติงานแก้กระแสไฟฟ้าขัดข้องเมื่อวันที่ <span class="${varClass}">${workDateDisp}</span> เวลา <span class="${varClass}">${workTimeDisp}</span></div>` +
            '<div>ขอรายงานเหตุการณ์ดัง ต่อไปนี้ เพื่อให้ส่วนที่เกี่ยวข้อง ดำเนินการต่อไป</div>' +
          '</div>' +

          `<table class="pea-ir-official-table" style="margin-top:${gapTop(16)}px;">` +
            '<colgroup>' +
              '<col style="width:32%;">' +
              '<col style="width:27%;">' +
              '<col style="width:41%;">' +
            '</colgroup>' +
            '<thead>' +
              '<tr>' +
                '<th>สาเหตุ</th>' +
                '<th>สถานที่เกิดเหตุ</th>' +
                '<th>การแก้ไข</th>' +
              '</tr>' +
            '</thead>' +
            '<tbody>' +
              '<tr>' +
                `<td><div class="pea-ir-cell-content ${varClass}" style="min-height:${metrics.minHeightPx}px;font-size:${metrics.fontSizePx}px;line-height:${metrics.lineHeight};">${escapeHtml(f.causeText)}</div></td>` +
                `<td><div class="pea-ir-cell-content ${varClass}" style="min-height:${metrics.minHeightPx}px;font-size:${metrics.fontSizePx}px;line-height:${metrics.lineHeight};">${escapeHtml(f.locationText)}</div></td>` +
                `<td><div class="pea-ir-cell-content ${varClass}" style="min-height:${metrics.minHeightPx}px;font-size:${metrics.fontSizePx}px;line-height:${metrics.lineHeight};">${escapeHtml(f.actionText)}</div></td>` +
              '</tr>' +
            '</tbody>' +
          '</table>' +

          `<div class="pea-ir-closing" style="margin-top:${gapTop(18)}px;">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติและดำเนินการต่อไป</div>` +

          `<div class="pea-ir-signer-block" style="margin-top:${gapTop(10)}px;">` +
            `<div class="pea-ir-signer-sig-slot${hasSig ? ' has-sig' : ''}">` +
              (hasSig
                ? `<img src="${escapeHtml(f.signatureDataUrl)}" alt="ลายเซ็นอิเล็กทรอนิกส์ผู้รายงาน" class="pea-ir-sig-img">`
                : '') +
            '</div>' +
            `<div class="pea-ir-signer-name ${varClass}">${reporterNameDisp}</div>` +
            `<div class="pea-ir-signer-role">(${escapeHtml(f.reporterRole || DEFAULT_REPORTER_ROLE)})</div>` +
          '</div>' +
        '</div>' +

        `<div class="pea-ir-endorse-block" style="margin-top:${gapTop(20)}px;">` +
          '<div>เรียน' + (f.endorseToText ? ' ' + escapeHtml(f.endorseToText) : '') + '</div>' +
          '<div class="pea-ir-endorse-indent">เพื่อโปรดพิจารณาอนุมัติและ</div>' +
          '<div>แจ้งส่วนที่เกี่ยวข้องดำเนินการต่อไป</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildSinglePhotoAttachmentPageHtml(formObj, chunk) {
    const f = normalizeFormPayload(formObj);
    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);
    const locOneLine = String(f.locationText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 92);

    const pageBadge =
      chunk.totalPhotoPages > 1
        ? `แผ่นภาพที่ ${chunk.pageIndex + 1}/${chunk.totalPhotoPages}`
        : 'แผ่นภาพที่ 1/1';
    const rangeText =
      chunk.endPhotoNumber > chunk.startPhotoNumber
        ? `ภาพที่ ${chunk.startPhotoNumber}-${chunk.endPhotoNumber}`
        : `ภาพที่ ${chunk.startPhotoNumber}`;

    const cardsHtml = chunk.items
      .map((ph, idx) => {
        const photoNum = chunk.startPhotoNumber + idx;
        const cap = ph.caption ? escapeHtml(ph.caption) : `ภาพประกอบที่ ${photoNum}`;
        return (
          `<div class="pea-ir-pcard" data-photo-num="${photoNum}">` +
            '<div class="pea-ir-pcard-imgbox">' +
              `<img src="${escapeHtml(ph.dataUrl)}" alt="ภาพประกอบที่ ${photoNum}">` +
            '</div>' +
            `<div class="pea-ir-pcard-cap"><strong>ภาพที่ ${photoNum}:</strong> ${cap}</div>` +
          '</div>'
        );
      })
      .join('');

    return (
      `<div class="pea-ir-a4-sheet pea-ir-a4-photo-sheet pea-report-paper" data-ir-page="${chunk.sheetNumber}" data-ir-photo-page="${chunk.pageIndex + 1}" data-ir-photo-count="${chunk.items.length}">` +
        '<div class="pea-ir-photo-hdr">' +
          `<img src="${logoSrc}" alt="PEA" class="pea-ir-logo-img pea-ir-photo-hdr-logo" onerror="this.onerror=null;this.src='${fallbackSvg}';">` +
          '<div class="pea-ir-photo-hdr-text">' +
            '<div class="pea-ir-photo-hdr-top">' +
              '<div class="pea-ir-photo-hdr-title">ภาพถ่ายประกอบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง</div>' +
              `<div class="pea-ir-photo-hdr-page">${escapeHtml(pageBadge)}</div>` +
            '</div>' +
            `<div class="pea-ir-photo-hdr-sub">วันที่รายงาน: ${escapeHtml(f.docDate || '-')} · ปฏิบัติงานวันที่: ${escapeHtml(f.workDate || '-')} เวลา ${escapeHtml(f.workTimeRange || '-')}` +
              (locOneLine ? ` · สถานที่: ${escapeHtml(locOneLine)}` : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        `<div class="pea-ir-pgrid pea-ir-pgrid-2perpage">${cardsHtml}</div>` +
        '<div class="pea-ir-photo-ftr">' +
          `<span class="pea-ir-photo-ftr-left">${escapeHtml(pageBadge)} · ${escapeHtml(rangeText)} (รวม ${chunk.totalPhotos} รูป)</span>` +
          `<span class="pea-ir-photo-ftr-right">ผู้รายงาน: ${escapeHtml(f.reporterName || '-')} (${escapeHtml(f.reporterRole || DEFAULT_REPORTER_ROLE)})</span>` +
        '</div>' +
      '</div>'
    );
  }

  function buildPhotoAttachmentPagesHtml(formObj, photosArr) {
    const chunks = chunkPhotosForA4Pages(photosArr, PHOTOS_PER_A4_PAGE);
    if (chunks.length === 0) return [];
    return chunks.map((chunk) => ({
      ...chunk,
      html: buildSinglePhotoAttachmentPageHtml(formObj, chunk)
    }));
  }

  function buildPhotoAttachmentPage2Html(formObj, photosArr) {
    const pages = buildPhotoAttachmentPagesHtml(formObj, photosArr);
    if (pages.length === 0) return '';
    return pages.map((p) => p.html).join('');
  }

  // ================= Native Canvas 2D High-DPI A4 Renderer & Pure JS PDF 1.4 Encoder =================
  // Guarantees 100% crisp Thai 16pt text & 2-photos-per-A4-page layout with ZERO blank pages on Android/iOS/LINE/Desktop
  function tokenizeThaiWrapSegments(lineStr) {
    const text = String(lineStr ?? '');
    if (!text) return [''];
    let rawTokens = null;
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        const seg = new Intl.Segmenter('th', { granularity: 'word' });
        const tokens = [];
        for (const part of seg.segment(text)) {
          if (part && part.segment) tokens.push(part.segment);
        }
        if (tokens.length > 0) rawTokens = tokens;
      }
    } catch (_e) {}
    if (!rawTokens) {
      rawTokens = text.match(/(\s+|[A-Za-z0-9_./:-]+|[\u0E00-\u0E7F][\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*|.)/gu) || [text];
    }
    // Keep trailing punctuation (e.g. "น.", "ธ.ค.", ").") and inseparable Thai electrical compound words glued so words like "ไฟฟ้า" never split across lines
    const INSEPARABLE_THAI_PAIRS = new Set([
      'ไฟ|ฟ้า',
      'กระแส|ไฟฟ้า',
      'หม้อ|แปลง',
      'ขัด|ข้อง',
      'ดำเนิน|การ',
      'ปฏิบัติ|งาน',
      'เกี่ยว|ข้อง',
      'พิจาร|ณา'
    ]);
    const merged = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      const prev = merged.length > 0 ? merged[merged.length - 1] : '';
      if (merged.length > 0 && /^[.,:;!?%)\]]+$/.test(tok) && !/^\s+$/.test(prev)) {
        merged[merged.length - 1] += tok;
      } else if (merged.length > 0 && /^[-/]$/.test(tok) && !/^\s+$/.test(prev)) {
        merged[merged.length - 1] += tok;
      } else if (
        merged.length > 0 &&
        (INSEPARABLE_THAI_PAIRS.has(`${prev}|${tok}`) ||
          (prev.endsWith('ไฟ') && tok === 'ฟ้า') ||
          (/\.[ก-ฮ]\.$/.test(prev) && /^\d{2,4}$/.test(tok)))
      ) {
        merged[merged.length - 1] += tok;
      } else {
        merged.push(tok);
      }
    }
    return merged.length > 0 ? merged : [text];
  }

  function wrapMultilineTextForCanvas(ctx, rawText, maxWidthPx) {
    const paragraphs = String(rawText ?? '').replace(/\r\n/g, '\n').split('\n');
    const wrappedLines = [];

    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      if (!para) {
        wrappedLines.push('');
        continue;
      }
      const tokens = tokenizeThaiWrapSegments(para);
      let current = '';
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        const candidate = current + tok;
        if (!current || ctx.measureText(candidate).width <= maxWidthPx) {
          current = candidate;
        } else {
          // If a single long token exceeds maxWidthPx, break character-by-grapheme cleanly
          if (ctx.measureText(tok).width > maxWidthPx) {
            if (current) {
              wrappedLines.push(current);
              current = '';
            }
            const chars = Array.from(tok);
            let sub = '';
            for (let c = 0; c < chars.length; c++) {
              const nextSub = sub + chars[c];
              if (!sub || ctx.measureText(nextSub).width <= maxWidthPx) {
                sub = nextSub;
              } else {
                wrappedLines.push(sub);
                sub = chars[c];
              }
            }
            current = sub;
          } else {
            wrappedLines.push(current);
            current = tok.replace(/^\s+/, '');
          }
        }
      }
      wrappedLines.push(current);
    }
    return wrappedLines;
  }

  function loadDrawableImageAsync(srcUrl, timeoutMs) {
    return new Promise((resolve) => {
      const s = String(srcUrl || '').trim();
      if (!s || typeof root.Image !== 'function') {
        resolve(null);
        return;
      }
      const img = new root.Image();
      let settled = false;
      let timer = 0;
      const done = (val) => {
        if (settled) return;
        settled = true;
        if (timer) safeClearTimeout(timer);
        resolve(val);
      };
      if (/^https?:\/\//i.test(s)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => done(img.naturalWidth > 0 ? img : null);
      img.onerror = () => done(null);
      timer = safeSetTimeout(() => done(null), timeoutMs || 2500);
      img.src = s;
    });
  }

  async function waitForFontsReadySafe() {
    try {
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.ensureLocalSarabunFontsReady === 'function') {
        await root.PeaFieldSuite.ensureLocalSarabunFontsReady();
      }
      const fontSet = root.document?.fonts;
      if (!fontSet) return;
      if (typeof fontSet.load === 'function') {
        const sample = 'การไฟฟ้าส่วนภูมิภาคสาขาบึง 14 ธ.ค.2569';
        await Promise.race([
          Promise.all([
            fontSet.load('400 21.33px "Sarabun"', sample),
            fontSet.load('500 21.33px "Sarabun"', sample),
            fontSet.load('700 21.33px "Sarabun"', sample)
          ]),
          new Promise((r) => safeSetTimeout(r, 1500))
        ]).catch(() => {});
      }
      if (fontSet.ready) {
        await Promise.race([
          fontSet.ready,
          new Promise((r) => safeSetTimeout(r, 1200))
        ]);
      }
    } catch (_e) {}
  }

  async function renderMemoPage1Canvas2D(formObj, redInk) {
    const f = normalizeFormPayload(formObj);
    await waitForFontsReadySafe();
    const logoDataUrl = await ensureLogoDataUrlReady();
    const [rawLogoImg, sigImg] = await Promise.all([
      loadDrawableImageAsync(logoDataUrl, 2000),
      f.signatureDataUrl ? loadDrawableImageAsync(f.signatureDataUrl, 1800) : Promise.resolve(null)
    ]);
    let logoImg = rawLogoImg;
    if (!logoImg && logoDataUrl !== FALLBACK_PEA_LOGO_SVG) {
      logoImg = await loadDrawableImageAsync(FALLBACK_PEA_LOGO_SVG, 1500);
    }

    const SCALE = 2; // 1588 x 2244 px (high-DPI A4)
    const W = 794;
    const H = 1122;
    const canvas = root.document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;

    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    // Pure white A4 paper background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';

    const FONT_FAMILY = "'Sarabun', 'TH Sarabun New', 'TH SarabunPSK', 'Tahoma', sans-serif";
    const BASE_FONT_PX = MEMO_FONT_PX; // Exact 16pt = 21.33px on 96 DPI A4
    const varColor = redInk ? '#b91c1c' : '#000000';
    const metrics = computeAdaptiveTableMetrics(f);
    const gapTop = (px) => Math.round(px * metrics.topSpacingScale);

    // Official Thai GOVERNMENT / PEA Memo A4 margins (wider left binder margin, balanced top/bottom)
    const padLeft = 62;
    const padRight = 48;
    const padTop = 36;
    const contentW = W - padLeft - padRight; // 684px
    let curY = padTop;

    // 1) Top-left purple PEA emblem (crisp proportional fit within 144 x 108 px)
    if (logoImg) {
      const nw = logoImg.naturalWidth || 260;
      const nh = logoImg.naturalHeight || 135;
      const logoScale = Math.min(144 / nw, 108 / nh);
      const targetLogoW = Math.round(nw * logoScale);
      const targetLogoH = Math.round(nh * logoScale);
      ctx.drawImage(logoImg, padLeft, curY, targetLogoW, targetLogoH);
      curY += targetLogoH + 8;
    } else {
      ctx.fillStyle = '#581c87';
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText('การไฟฟ้าส่วนภูมิภาค', padLeft, curY + 28);
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.fillText('PROVINCIAL ELECTRICITY AUTHORITY', padLeft, curY + 46);
      curY += 60;
    }

    // 2) Memo header block (จาก / ถึง, เลขที่ / วันที่, เรื่อง) at standard 16pt (21.33px)
    const leftX = padLeft;
    const rightX = padLeft + Math.round(contentW * 0.5);
    const lblOffset = 60;
    const rowStep = 32;

    const drawLabelValue = (x, y, label, value, valFill, maxValW) => {
      ctx.font = `500 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
      ctx.fillStyle = '#000000';
      ctx.fillText(label, x, y);
      if (value) {
        ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
        ctx.fillStyle = valFill || '#000000';
        const lines = wrapMultilineTextForCanvas(ctx, String(value), Math.max(80, maxValW));
        ctx.fillText(lines[0] || '', x + lblOffset, y);
      }
    };

    curY += 18;
    drawLabelValue(leftX, curY, 'จาก', f.fromText, '#000000', rightX - leftX - lblOffset - 12);
    drawLabelValue(rightX, curY, 'ถึง', f.toText, '#000000', padLeft + contentW - rightX - lblOffset);

    curY += rowStep;
    drawLabelValue(leftX, curY, 'เลขที่', f.docNo, '#000000', rightX - leftX - lblOffset - 12);
    drawLabelValue(rightX, curY, 'วันที่', f.docDate, varColor, padLeft + contentW - rightX - lblOffset);

    curY += rowStep;
    drawLabelValue(leftX, curY, 'เรื่อง', f.subjectText || DEFAULT_SUBJECT, '#000000', contentW - lblOffset);

    // 3) เรียน row
    curY += gapTop(18) + 26;
    drawLabelValue(leftX, curY, 'เรียน', f.dearText || f.toText, '#000000', contentW - lblOffset);

    // 4) Opening paragraph with inline variable workDate & workTimeRange at 16pt (21.33px)
    // Preserves full 16pt vertical glyph height and calibrates horizontal Sarabun width (down to 0.76x, matching TH SarabunPSK 16pt proportion)
    // so standard PEA shift dates/times stay cleanly on ONE indented line (matching official PEA template)
    curY += gapTop(16) + 26;
    const seg1 = 'ตามที่ข้าพเจ้าได้ปฏิบัติงานแก้กระแสไฟฟ้าขัดข้องเมื่อวันที่ ';
    const seg2 = String(f.workDate || '            ');
    const seg3 = ' เวลา ';
    const seg4 = String(f.workTimeRange || '            ');

    let introIndent = 52;
    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    const w1 = ctx.measureText(seg1).width;
    const w2 = ctx.measureText(seg2).width;
    const w3 = ctx.measureText(seg3).width;
    const w4 = ctx.measureText(seg4).width;
    const totalLine1W = w1 + w2 + w3 + w4;

    if (introIndent + totalLine1W > contentW) {
      introIndent = 46;
    }
    const availLine1W = contentW - introIndent;
    const xCondense = totalLine1W > availLine1W ? availLine1W / totalLine1W : 1;

    if (xCondense >= 0.76) {
      ctx.save();
      ctx.translate(leftX + introIndent, curY);
      if (xCondense < 1) {
        ctx.scale(xCondense, 1);
      }
      let runX = 0;
      ctx.fillStyle = '#000000';
      ctx.fillText(seg1, runX, 0);
      runX += w1;

      ctx.fillStyle = varColor;
      ctx.fillText(seg2, runX, 0);
      runX += w2;

      ctx.fillStyle = '#000000';
      ctx.fillText(seg3, runX, 0);
      runX += w3;

      ctx.fillStyle = varColor;
      ctx.fillText(seg4, runX, 0);
      ctx.restore();
    } else {
      let runX = leftX + 44;
      ctx.fillStyle = '#000000';
      ctx.fillText(seg1, runX, curY);
      runX += w1;
      ctx.fillStyle = varColor;
      ctx.fillText(seg2, runX, curY);

      curY += 31;
      let runX2 = leftX;
      ctx.fillStyle = '#000000';
      ctx.fillText('เวลา ', runX2, curY);
      runX2 += ctx.measureText('เวลา ').width;
      ctx.fillStyle = varColor;
      ctx.fillText(seg4, runX2, curY);
    }

    curY += 32;
    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#000000';
    ctx.fillText('ขอรายงานเหตุการณ์ดัง ต่อไปนี้ เพื่อให้ส่วนที่เกี่ยวข้อง ดำเนินการต่อไป', leftX, curY);

    // 5) 3-Column Official Bordered Table (สาเหตุ 32% | สถานที่เกิดเหตุ 27% | การแก้ไข 41%)
    const tableTop = curY + gapTop(18);
    const colW1 = Math.round(contentW * 0.32);
    const colW2 = Math.round(contentW * 0.27);
    const colW3 = contentW - colW1 - colW2;
    const colXs = [leftX, leftX + colW1, leftX + colW1 + colW2];
    const colWs = [colW1, colW2, colW3];
    const headers = ['สาเหตุ', 'สถานที่เกิดเหตุ', 'การแก้ไข'];
    const headerH = 44;
    const cellPadX = 9;
    const cellPadY = 12;
    const TABLE_GLYPH_X_SCALE = 0.9; // Calibrates web Sarabun 16pt glyph width toward official TH SarabunPSK 16pt

    let cellFontSize = metrics.fontSizePx;
    let lineStep = Math.round(cellFontSize * metrics.lineHeight);
    ctx.font = `400 ${cellFontSize}px ${FONT_FAMILY}`;

    const wrapCellColumns = () => [
      wrapMultilineTextForCanvas(ctx, f.causeText || '', Math.floor((colW1 - cellPadX * 2) / TABLE_GLYPH_X_SCALE)),
      wrapMultilineTextForCanvas(ctx, f.locationText || '', Math.floor((colW2 - cellPadX * 2) / TABLE_GLYPH_X_SCALE)),
      wrapMultilineTextForCanvas(ctx, f.actionText || '', Math.floor((colW3 - cellPadX * 2) / TABLE_GLYPH_X_SCALE))
    ];
    let colLines = wrapCellColumns();

    // Reserve dedicated room below table for Closing + Blue Signature + Reporter Name/Role + Bottom Endorsement + Bottom Margin
    const sigSlotH = Math.round((sigImg ? 56 : 46) * metrics.topSpacingScale);
    const footerReserveH = 242 + sigSlotH;
    const maxAvailBodyH = Math.max(205, H - tableTop - headerH - footerReserveH);
    while (
      Math.max(colLines[0].length, colLines[1].length, colLines[2].length) * lineStep + cellPadY * 2 > maxAvailBodyH &&
      cellFontSize > 12
    ) {
      cellFontSize = Number((cellFontSize - 0.9).toFixed(2));
      lineStep = Math.max(16, Math.round(cellFontSize * 1.38));
      ctx.font = `400 ${cellFontSize}px ${FONT_FAMILY}`;
      colLines = wrapCellColumns();
    }

    const neededBodyH = Math.max(colLines[0].length, colLines[1].length, colLines[2].length) * lineStep + cellPadY * 2;
    const bodyH = Math.min(maxAvailBodyH, Math.max(metrics.minHeightPx, neededBodyH));

    // Draw crisp black table borders
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.4;
    for (let c = 0; c < 3; c++) {
      ctx.strokeRect(colXs[c], tableTop, colWs[c], headerH);
      ctx.strokeRect(colXs[c], tableTop + headerH, colWs[c], bodyH);
    }

    // Draw centered bold 16pt column headers
    ctx.font = `700 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    for (let c = 0; c < 3; c++) {
      ctx.fillText(headers[c], colXs[c] + colWs[c] / 2, tableTop + 29);
    }
    ctx.textAlign = 'left';

    // Draw cell contents clipped cleanly inside each column box
    ctx.font = `400 ${cellFontSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = varColor;
    for (let c = 0; c < 3; c++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(colXs[c] + 2, tableTop + headerH + 2, colWs[c] - 4, bodyH - 4);
      ctx.clip();
      ctx.translate(colXs[c] + cellPadX, 0);
      ctx.scale(TABLE_GLYPH_X_SCALE, 1);
      const lines = colLines[c];
      for (let ln = 0; ln < lines.length; ln++) {
        const ty = tableTop + headerH + cellPadY + Math.round(cellFontSize * 0.92) + ln * lineStep;
        if (ty > tableTop + headerH + bodyH - 4) break;
        ctx.fillText(lines[ln], 0, ty);
      }
      ctx.restore();
    }

    // 6) Closing line at 16pt (21.33px)
    curY = tableTop + headerH + bodyH + gapTop(34);
    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#000000';
    ctx.fillText('จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติและดำเนินการต่อไป', leftX + 74, curY);

    // 7) Centered signer block with Blue Electronic Signature positioned directly above ชื่อผู้รายงาน
    const signerRoleText = `(${f.reporterRole || DEFAULT_REPORTER_ROLE})`;
    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    const roleHalfW = ctx.measureText(signerRoleText).width / 2;
    ctx.font = `500 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    const nameHalfW = ctx.measureText(f.reporterName || '').width / 2;
    const maxSignerHalfW = Math.max(roleHalfW, nameHalfW, 95);
    const idealCenterX = leftX + Math.round(contentW * 0.56);
    const signerCenterX = Math.min(
      padLeft + contentW - maxSignerHalfW - 4,
      Math.max(leftX + maxSignerHalfW + 4, idealCenterX)
    );

    const sigTopY = curY + gapTop(10);
    if (sigImg) {
      const nw = sigImg.naturalWidth || 220;
      const nh = sigImg.naturalHeight || 72;
      const maxSigW = 190;
      const maxSigH = sigSlotH;
      const sigScale = Math.min(maxSigW / nw, maxSigH / nh, 1.35);
      const drawSigW = Math.max(1, Math.round(nw * sigScale));
      const drawSigH = Math.max(1, Math.round(nh * sigScale));
      const drawSigX = Math.round(signerCenterX - drawSigW / 2);
      const drawSigY = sigTopY + Math.max(0, sigSlotH - drawSigH);
      ctx.drawImage(sigImg, drawSigX, drawSigY, drawSigW, drawSigH);
    }

    curY = sigTopY + sigSlotH + 22;
    ctx.textAlign = 'center';
    ctx.font = `500 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = varColor;
    ctx.fillText(f.reporterName || '', signerCenterX, curY);

    curY += 31;
    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#000000';
    ctx.fillText(signerRoleText, signerCenterX, curY);
    ctx.textAlign = 'left';

    // 8) Bottom-left endorsement block at 16pt (21.33px), anchored naturally in the lower-left with balanced bottom margin
    const naturalEndorseY = curY + gapTop(36);
    const minBalancedEndorseY = H - 152; // Keeps bottom endorsement nicely grounded near lower-left on short memos
    const maxSafeEndorseY = H - 102; // Guarantees >= 38px clean bottom margin below line 3
    curY = Math.min(maxSafeEndorseY, Math.max(naturalEndorseY, Math.min(minBalancedEndorseY, maxSafeEndorseY)));

    ctx.font = `400 ${BASE_FONT_PX}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#000000';
    ctx.fillText('เรียน' + (f.endorseToText ? ' ' + f.endorseToText : ''), leftX, curY);
    ctx.fillText('เพื่อโปรดพิจารณาอนุมัติและ', leftX + 52, curY + 31);
    ctx.fillText('แจ้งส่วนที่เกี่ยวข้องดำเนินการต่อไป', leftX, curY + 62);

    return canvas;
  }

  async function renderSinglePhotoPageCanvas2D(formObj, chunk, logoImg) {
    const f = normalizeFormPayload(formObj);
    const loadedImgs = await Promise.all(
      chunk.items.map((p) => loadDrawableImageAsync(p.dataUrl, 3000))
    );

    const SCALE = 2; // 1588 x 2244 px (high-DPI A4)
    const W = 794;
    const H = 1122;
    const canvas = root.document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';

    const FONT_FAMILY = "'Sarabun', 'TH Sarabun New', 'TH SarabunPSK', 'Tahoma', sans-serif";
    const padX = 48;
    const contentW = W - padX * 2; // 698px

    // Compact Official Header Strip
    let hdrBottomY = 98;
    let hdrTextX = padX;
    if (logoImg) {
      const nw = logoImg.naturalWidth || 260;
      const nh = logoImg.naturalHeight || 135;
      const logoScale = Math.min(76 / nw, 62 / nh);
      const lw = Math.round(nw * logoScale);
      const lh = Math.round(nh * logoScale);
      ctx.drawImage(logoImg, padX, 24, lw, lh);
      hdrTextX = padX + lw + 14;
      hdrBottomY = Math.max(96, 24 + lh + 10);
    }

    const pageBadge = `แผ่นภาพที่ ${chunk.pageIndex + 1}/${chunk.totalPhotoPages}`;
    ctx.fillStyle = '#334155';
    ctx.font = `700 15.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(pageBadge, W - padX, 46);
    const badgeW = ctx.measureText(pageBadge).width + 12;
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.font = `700 19px ${FONT_FAMILY}`;
    const titleLines = wrapMultilineTextForCanvas(
      ctx,
      'ภาพถ่ายประกอบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง',
      W - padX - hdrTextX - badgeW
    );
    ctx.fillText(titleLines[0] || '', hdrTextX, 47);

    const locOneLine = String(f.locationText || '').replace(/\s+/g, ' ').trim().slice(0, 88);
    const subStr =
      `วันที่รายงาน: ${f.docDate || '-'} · ปฏิบัติงานวันที่: ${f.workDate || '-'} เวลา ${f.workTimeRange || '-'}` +
      (locOneLine ? ` · สถานที่: ${locOneLine}` : '');
    ctx.fillStyle = '#1e293b';
    ctx.font = `400 14.5px ${FONT_FAMILY}`;
    const subLines = wrapMultilineTextForCanvas(ctx, subStr, W - padX - hdrTextX);
    ctx.fillText(subLines[0] || '', hdrTextX, 69);
    if (subLines[1]) ctx.fillText(subLines[1], hdrTextX, 88);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(padX, hdrBottomY);
    ctx.lineTo(W - padX, hdrBottomY);
    ctx.stroke();

    // Strictly 2 vertically stacked A4-fitted photo slots (top half + bottom half)
    const gridTop = hdrBottomY + 16;
    const footerTop = H - 48;
    const gridAvailH = footerTop - gridTop - 14;
    const slotGap = 18;
    const slotH = Math.floor((gridAvailH - slotGap) / PHOTOS_PER_A4_PAGE); // ~464px per photo card

    for (let i = 0; i < chunk.items.length; i++) {
      const photoItem = chunk.items[i];
      const photoNum = chunk.startPhotoNumber + i;
      const bx = padX;
      const by = gridTop + i * (slotH + slotGap);
      const bw = contentW;
      const bh = slotH;

      const prefix = `ภาพที่ ${photoNum}: `;
      const capRaw = photoItem.caption ? photoItem.caption : `ภาพประกอบที่ ${photoNum}`;
      ctx.font = `700 16.5px ${FONT_FAMILY}`;
      const pfxW = ctx.measureText(prefix).width;
      ctx.font = `400 16.5px ${FONT_FAMILY}`;
      const capLines = wrapMultilineTextForCanvas(ctx, capRaw, bw - 22 - pfxW);
      const showTwoCapLines = capLines.length > 1;
      const capBarH = showTwoCapLines ? 54 : 38;
      const imgAreaH = bh - capBarH;

      // Crisp clean matte card
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx, by, bw, imgAreaH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by + imgAreaH, bw, capBarH);

      const dImg = loadedImgs[i];
      if (dImg) {
        const padImg = 8;
        const maxIw = bw - padImg * 2;
        const maxIh = imgAreaH - padImg * 2;
        const nw = dImg.naturalWidth || maxIw;
        const nh = dImg.naturalHeight || maxIh;
        const ratio = Math.min(maxIw / nw, maxIh / nh);
        const dw = Math.max(1, Math.round(nw * ratio));
        const dh = Math.max(1, Math.round(nh * ratio));
        const dx = bx + Math.round((bw - dw) / 2);
        const dy = by + Math.round((imgAreaH - dh) / 2);
        ctx.drawImage(dImg, dx, dy, dw, dh);
      }

      // Caption divider + readable 16.5px caption bar
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx, by + imgAreaH);
      ctx.lineTo(bx + bw, by + imgAreaH);
      ctx.stroke();

      ctx.font = `700 16.5px ${FONT_FAMILY}`;
      ctx.fillStyle = '#000000';
      ctx.fillText(prefix, bx + 11, by + imgAreaH + 25);

      ctx.font = `400 16.5px ${FONT_FAMILY}`;
      ctx.fillText(capLines[0] || '', bx + 11 + pfxW, by + imgAreaH + 25);
      if (showTwoCapLines && capLines[1]) {
        ctx.fillText(capLines[1], bx + 11, by + imgAreaH + 46);
      }

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // Footer summary
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, footerTop);
    ctx.lineTo(W - padX, footerTop);
    ctx.stroke();

    const rangeText =
      chunk.endPhotoNumber > chunk.startPhotoNumber
        ? `ภาพที่ ${chunk.startPhotoNumber}-${chunk.endPhotoNumber}`
        : `ภาพที่ ${chunk.startPhotoNumber}`;
    const leftFooter = `${pageBadge} · ${rangeText} (รวม ${chunk.totalPhotos} รูป)`;
    let rightFooter = `ผู้รายงาน: ${f.reporterName || '-'} (${f.reporterRole || DEFAULT_REPORTER_ROLE})`;

    ctx.fillStyle = '#334155';
    ctx.font = `400 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(leftFooter, padX, footerTop + 22);
    const leftFooterW = ctx.measureText(leftFooter).width;
    const maxRightW = Math.max(120, contentW - leftFooterW - 18);
    if (ctx.measureText(rightFooter).width > maxRightW) {
      while (rightFooter.length > 8 && ctx.measureText(rightFooter + '…').width > maxRightW) {
        rightFooter = rightFooter.slice(0, -1);
      }
      rightFooter = rightFooter.trimEnd() + '…';
    }

    ctx.textAlign = 'right';
    ctx.fillText(rightFooter, W - padX, footerTop + 22);
    ctx.textAlign = 'left';

    return canvas;
  }

  async function renderPhotoAttachmentPagesCanvases2D(formObj, photosArr) {
    const chunks = chunkPhotosForA4Pages(photosArr, PHOTOS_PER_A4_PAGE);
    if (!chunks.length) return [];

    await waitForFontsReadySafe();
    const logoDataUrl = await ensureLogoDataUrlReady();
    let logoImg = await loadDrawableImageAsync(logoDataUrl, 2000);
    if (!logoImg && logoDataUrl !== FALLBACK_PEA_LOGO_SVG) {
      logoImg = await loadDrawableImageAsync(FALLBACK_PEA_LOGO_SVG, 1500);
    }

    const canvases = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = await renderSinglePhotoPageCanvas2D(formObj, chunks[i], logoImg);
      if (c) canvases.push(c);
    }
    return canvases;
  }

  async function renderPhotosPage2Canvas2D(formObj, photosArr) {
    const canvases = await renderPhotoAttachmentPagesCanvases2D(formObj, photosArr);
    return canvases.length > 0 ? canvases[0] : null;
  }

  function countCanvasNonWhiteInkPixels(canvas) {
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return 0;
      const w = canvas.width;
      const h = canvas.height;
      const data = ctx.getImageData(0, 0, w, h).data;
      let inkCount = 0;
      // Stride sample across entire canvas for speed (< 3ms on 1588x2244)
      for (let i = 0; i < data.length; i += 16) {
        if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
          inkCount++;
        }
      }
      return inkCount;
    } catch (_e) {
      return 0;
    }
  }

  function dataUrlToUint8Array(dataUrl) {
    const idx = String(dataUrl || '').indexOf(',');
    const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : String(dataUrl || '');
    if (typeof root.atob === 'function') {
      const bin = root.atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    return new Uint8Array(0);
  }

  function asciiToBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  }

  // Pure JS Multi-Page A4 PDF 1.4 Encoder (/DCTDecode JPEG XObjects, byte-exact xref)
  function encodeCanvasesToA4PdfBlob(canvases) {
    if (!Array.isArray(canvases) || canvases.length === 0) {
      throw new Error('ไม่มีหน้ากระดาษสำหรับสร้างไฟล์ PDF');
    }

    const A4_W_PT = '595.28';
    const A4_H_PT = '841.89';
    const chunks = [];
    let byteCursor = 0;
    const pushBytes = (u8) => {
      chunks.push(u8);
      byteCursor += u8.length;
    };
    const pushAscii = (s) => pushBytes(asciiToBytes(s));

    // %PDF-1.4 header + binary marker comment
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const numPages = canvases.length;
    const totalObjects = 2 + numPages * 3;
    const offsets = new Array(totalObjects + 1).fill(0);

    const pageObjIds = [];
    for (let i = 0; i < numPages; i++) {
      pageObjIds.push(3 + i * 3 + 2);
    }

    // Object 1: Catalog
    offsets[1] = byteCursor;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Object 2: Pages root
    offsets[2] = byteCursor;
    const kidsRef = pageObjIds.map((id) => `${id} 0 R`).join(' ');
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [ ${kidsRef} ] /Count ${numPages} >>\nendobj\n`);

    for (let i = 0; i < numPages; i++) {
      const c = canvases[i];
      const jpegDataUrl = c.toDataURL('image/jpeg', 0.92);
      const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
      if (!jpegBytes.length) {
        throw new Error('แปลงภาพหน้าเอกสาร PDF ไม่สำเร็จ');
      }

      const imgObjId = 3 + i * 3;
      const contentObjId = imgObjId + 1;
      const pageObjId = imgObjId + 2;

      // Image XObject
      offsets[imgObjId] = byteCursor;
      pushAscii(
        `${imgObjId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\n` +
          'stream\n'
      );
      pushBytes(jpegBytes);
      pushAscii('\nendstream\nendobj\n');

      // Page Content Stream
      const streamCmd = `q ${A4_W_PT} 0 0 ${A4_H_PT} 0 0 cm /Im0 Do Q`;
      offsets[contentObjId] = byteCursor;
      pushAscii(
        `${contentObjId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`
      );

      // Page Object
      offsets[pageObjId] = byteCursor;
      pushAscii(
        `${pageObjId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT} ${A4_H_PT}] ` +
          `/Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\n` +
          'endobj\n'
      );
    }

    const xrefStart = byteCursor;
    pushAscii(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjects; id++) {
      const padded = String(offsets[id]).padStart(10, '0');
      pushAscii(`${padded} 00000 n \n`);
    }
    pushAscii(
      `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
    );

    const BlobCtor = (root && root.Blob) || (typeof Blob === 'function' ? Blob : null);
    if (!BlobCtor) {
      throw new Error('เบราว์เซอร์ไม่รองรับการสร้าง Blob PDF');
    }
    return new BlobCtor(chunks, { type: 'application/pdf' });
  }

  function buildPdfFileName(formObj) {
    const f = normalizeFormPayload(formObj);
    const branchSafe = String(f.ownerGroup || 'PEA').replace(/[\\/:*?"<>|\s]+/g, '_');
    const dateSafe = String(f.docDate || f.workDate || formatThaiShortDate(new Date())).replace(/[\\/:*?"<>|\s]+/g, '_');
    return `ใบรายงานเหตุการณ์_${branchSafe}_${dateSafe}.pdf`;
  }

  async function renderSheetsToCanvases(formObj, photosArr, redInk) {
    const p1Canvas = await renderMemoPage1Canvas2D(formObj, Boolean(redInk));
    const inkCount = countCanvasNonWhiteInkPixels(p1Canvas);
    if (inkCount < 50) {
      throw new Error('ตรวจพบหน้าเอกสารว่างผิดปกติ กรุณาลองใหม่อีกครั้ง');
    }
    const canvases = [p1Canvas];
    const photoCanvases = await renderPhotoAttachmentPagesCanvases2D(formObj, photosArr);
    for (let i = 0; i < photoCanvases.length; i++) {
      canvases.push(photoCanvases[i]);
    }
    return canvases;
  }

  async function generateA4PdfBlob(formObj, photosArr, redInk) {
    const canvases = await renderSheetsToCanvases(formObj, photosArr, redInk);
    return encodeCanvasesToA4PdfBlob(canvases);
  }

  function triggerBlobDownload(blob, fileName) {
    if (!root.document?.body || !root.URL?.createObjectURL) return;
    const url = root.URL.createObjectURL(blob);
    const a = root.document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    root.document.body.appendChild(a);
    a.click();
    safeSetTimeout(() => {
      try { a.remove(); } catch (_e) {}
      try { root.URL.revokeObjectURL(url); } catch (_e) {}
    }, 4500);
  }

  // 1-Tap Instant Share Prompt in case mobile browser drops transient user activation while fetching Drive photos
  function openInstantPdfShareModal(pdfFile, pdfBlob, fileName, shareTitle, shareText) {
    const doc = root.document;
    if (!doc?.body) {
      triggerBlobDownload(pdfBlob, fileName);
      return;
    }
    const existing = doc.getElementById('peaIrInstantShareModal');
    if (existing) existing.remove();

    const modal = doc.createElement('div');
    modal.id = 'peaIrInstantShareModal';
    modal.className = 'fixed inset-0 bg-slate-900/70 z-[1500] flex items-center justify-center p-4 backdrop-blur-sm';
    modal.innerHTML =
      '<div style="background:#ffffff;border-radius:16px;max-width:360px;width:100%;padding:18px;box-shadow:0 20px 42px rgba(15,23,42,0.35);font-family:\'Sarabun\',sans-serif;display:flex;flex-direction:column;gap:10px;">' +
        '<div style="font-size:15px;font-weight:700;color:#0f172a;">✅ สร้างไฟล์ PDF (A4) เสร็จสมบูรณ์</div>' +
        `<div style="font-size:12.5px;color:#475569;word-break:break-all;">${escapeHtml(fileName)}</div>` +
        '<button type="button" id="peaIrTapShareNowBtn" class="pea-ir-btn pea-ir-btn-line" style="padding:10px 14px;font-size:13.5px;">📤 แตะเพื่อส่งเข้า LINE / แอปอื่น</button>' +
        '<button type="button" id="peaIrTapDownloadNowBtn" class="pea-ir-btn pea-ir-btn-purple" style="padding:9px 14px;font-size:13px;">📥 ดาวน์โหลดเก็บลงเครื่อง</button>' +
        '<button type="button" id="peaIrTapCloseShareBtn" class="pea-ir-btn pea-ir-btn-ghost" style="padding:7px 12px;font-size:12px;">ปิดหน้าต่าง</button>' +
      '</div>';
    doc.body.appendChild(modal);

    doc.getElementById('peaIrTapShareNowBtn')?.addEventListener('click', async () => {
      modal.remove();
      try {
        await root.navigator.share({ files: [pdfFile], title: shareTitle, text: shareText });
        notify('✅ เปิดหน้าต่างส่งไฟล์ PDF เข้า LINE เรียบร้อยแล้ว');
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          triggerBlobDownload(pdfBlob, fileName);
          notify('📥 ดาวน์โหลดไฟล์ PDF ขนาด A4 เรียบร้อย ส่งผ่านแชท LINE ได้ทันที');
        }
      }
    });
    doc.getElementById('peaIrTapDownloadNowBtn')?.addEventListener('click', () => {
      modal.remove();
      triggerBlobDownload(pdfBlob, fileName);
      notify('📥 ดาวน์โหลดไฟล์ PDF ขนาด A4 เรียบร้อยแล้ว');
    });
    doc.getElementById('peaIrTapCloseShareBtn')?.addEventListener('click', () => {
      modal.remove();
    });
  }

  async function copyTextToClipboardUniversal(text) {
    const str = String(text || '');
    try {
      if (root.navigator?.clipboard && typeof root.navigator.clipboard.writeText === 'function') {
        await root.navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_e) {}
    try {
      if (!root.document?.body) return false;
      const ta = root.document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', 'readonly');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      root.document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = Boolean(root.document.execCommand && root.document.execCommand('copy'));
      ta.remove();
      return ok;
    } catch (_e2) {
      return false;
    }
  }

  // ================= Stylesheet & Official Thai Sarabun Font Injection =================
  function injectStylesOnce() {
    if (!root.document) return;
    if (!root.document.getElementById('peaIrSarabunFontLink') && root.document.head) {
      const fontLink = root.document.createElement('link');
      fontLink.id = 'peaIrSarabunFontLink';
      fontLink.rel = 'stylesheet';
      fontLink.href = 'https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&display=swap';
      root.document.head.appendChild(fontLink);
    }
    if (root.document.getElementById('peaIncidentReportStyles')) return;
    const st = root.document.createElement('style');
    st.id = 'peaIncidentReportStyles';
    st.textContent = `
      body.role-viewer-readonly .pea-ir-edit-only { display: none !important; }
      .pea-ir-wrap { font-family: 'Sarabun', 'Prompt', sans-serif; color: #0f172a; }
      .pea-ir-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; }
      .pea-ir-section-title { font-size: 13px; font-weight: 700; color: #1e293b; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .pea-ir-field-lbl { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px; }
      .pea-ir-red-tag { font-size: 11px; font-weight: 700; color: #b91c1c; }
      .pea-ir-blue-tag { font-size: 11px; font-weight: 700; color: #1d4ed8; }
      .pea-ir-input, .pea-ir-textarea {
        width: 100%; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px;
        padding: 8px 11px; font-size: 13.5px; color: #0f172a; line-height: 1.45;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }
      .pea-ir-input:focus, .pea-ir-textarea:focus {
        outline: none; border-color: #6d28d9; box-shadow: 0 0 0 3px rgba(109, 40, 217, 0.14);
      }
      .pea-ir-input-red { border-color: #fca5a5; background: #fffafb; }
      .pea-ir-input-red:focus { border-color: #dc2626; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.13); }
      html[data-pea-theme="dark"] .pea-ir-card { background: #0f172a !important; border-color: #334155 !important; color: #f1f5f9 !important; }
      html[data-pea-theme="dark"] .pea-ir-section-title,
      html[data-pea-theme="dark"] .pea-ir-field-lbl { color: #e2e8f0 !important; }
      html[data-pea-theme="dark"] .pea-ir-red-tag { color: #fca5a5 !important; }
      html[data-pea-theme="dark"] .pea-ir-blue-tag { color: #93c5fd !important; }
      html[data-pea-theme="dark"] .pea-ir-hist-item { background: #1e293b !important; border-color: #334155 !important; color: #f1f5f9 !important; }
      html[data-pea-theme="dark"] .pea-ir-hist-item.is-editing { background: #231942 !important; border-color: #a78bfa !important; }
      .pea-ir-hist-title { font-size: 13px; font-weight: 700; color: #0f172a; }
      .pea-ir-hist-sub { font-size: 11.5px; color: #64748b; margin-top: 2px; }
      .pea-ir-hist-snippet { font-size: 12px; color: #334155; margin-top: 6px; line-height: 1.45; word-break: break-word; }
      html[data-pea-theme="dark"] .pea-ir-hist-title { color: #f8fafc !important; }
      html[data-pea-theme="dark"] .pea-ir-hist-sub { color: #94a3b8 !important; }
      html[data-pea-theme="dark"] .pea-ir-hist-snippet { color: #cbd5e1 !important; }
      .pea-ir-btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        padding: 8px 12px; border-radius: 10px; font-size: 12px; font-weight: 700;
        cursor: pointer; transition: transform 0.12s ease, opacity 0.15s ease, background-color 0.15s ease;
        white-space: nowrap; border: 1px solid transparent; user-select: none;
      }
      .pea-ir-btn:active { transform: scale(0.98); }
      .pea-ir-btn:disabled { opacity: 0.55; cursor: not-allowed; }
      .pea-ir-btn-purple { background: #6d28d9; color: #ffffff; }
      .pea-ir-btn-purple:hover { background: #5b21b6; }
      .pea-ir-btn-green { background: #059669; color: #ffffff; }
      .pea-ir-btn-green:hover { background: #047857; }
      .pea-ir-btn-line { background: #06c755; color: #ffffff; }
      .pea-ir-btn-line:hover { background: #05b04a; }
      .pea-ir-btn-blue { background: #2563eb; color: #ffffff; }
      .pea-ir-btn-blue:hover { background: #1d4ed8; }
      .pea-ir-btn-ghost { background: #f8fafc; color: #334155; border-color: #cbd5e1; }
      .pea-ir-btn-ghost:hover { background: #f1f5f9; }
      .pea-ir-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
      .pea-ir-btn-danger:hover { background: #ffe4e6; }
      .pea-ir-chip {
        padding: 4px 8px; border-radius: 7px; font-size: 11px; font-weight: 600;
        background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; cursor: pointer;
        white-space: nowrap;
      }
      .pea-ir-chip:hover { background: #e2e8f0; color: #0f172a; }
      .pea-ir-tabular { font-variant-numeric: tabular-nums; }
      .pea-ir-seg-bar {
        display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 3px;
        background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 10px;
      }
      .pea-ir-seg-btn {
        padding: 5px 10px; border-radius: 7px; font-size: 11.5px; font-weight: 600;
        color: #475569; background: transparent; border: 0; cursor: pointer;
        white-space: nowrap; transition: background-color 0.14s ease, color 0.14s ease;
      }
      .pea-ir-seg-btn:hover { color: #0f172a; }
      .pea-ir-seg-btn.is-active {
        background: #ffffff; color: #5b21b6; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
      }
      .pea-ir-src-item {
        padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 11px;
        background: #ffffff; transition: border-color 0.14s ease, background-color 0.14s ease;
      }
      .pea-ir-src-item:hover { border-color: #c4b5fd; background: #fcfaff; }
      .pea-ir-pr-box {
        border: 1px solid #ddd6fe; border-radius: 12px; background: #faf8ff; padding: 12px;
      }
      .pea-ir-pr-result {
        border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff; padding: 10px 12px;
        font-size: 12.5px; color: #1e293b; line-height: 1.5;
      }
      .pea-ir-pr-result.is-error {
        border-color: #fecaca; background: #fff5f5; color: #7f1d1d;
      }
      .pea-ir-mic-active {
        background: #dc2626 !important; color: #ffffff !important; border-color: #b91c1c !important;
      }
      html[data-pea-theme="dark"] .pea-ir-input,
      html[data-pea-theme="dark"] .pea-ir-textarea {
        background: #1e293b !important; border-color: #475569 !important; color: #f8fafc !important;
      }
      html[data-pea-theme="dark"] .pea-ir-btn-ghost,
      html[data-pea-theme="dark"] .pea-ir-chip {
        background: #1e293b !important; border-color: #475569 !important; color: #e2e8f0 !important;
      }
      html[data-pea-theme="dark"] .pea-ir-seg-bar {
        background: #1e293b !important; border-color: #334155 !important;
      }
      html[data-pea-theme="dark"] .pea-ir-seg-btn { color: #cbd5e1 !important; }
      html[data-pea-theme="dark"] .pea-ir-seg-btn.is-active {
        background: #0f172a !important; color: #ddd6fe !important;
      }
      html[data-pea-theme="dark"] .pea-ir-src-item {
        background: #1e293b !important; border-color: #334155 !important; color: #f1f5f9 !important;
      }
      html[data-pea-theme="dark"] .pea-ir-pr-box {
        background: #171530 !important; border-color: #4c1d95 !important;
      }
      html[data-pea-theme="dark"] .pea-ir-pr-result {
        background: #0f172a !important; border-color: #334155 !important; color: #e2e8f0 !important;
      }
      html[data-pea-theme="dark"] .pea-ir-pr-result.is-error {
        background: #3b1219 !important; border-color: #991b1b !important; color: #fecaca !important;
      }
      .pea-ir-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 480px) {
        .pea-ir-grid-2 { grid-template-columns: minmax(0, 1fr); }
      }
      .pea-ir-action-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      @media (max-width: 420px) {
        .pea-ir-action-grid { grid-template-columns: minmax(0, 1fr); }
      }

      /* Electronic Blue Signature Pad */
      .pea-ir-sig-box {
        position: relative; width: 100%; border: 1.5px solid #93c5fd; border-radius: 12px;
        background: #ffffff !important; overflow: hidden; box-shadow: inset 0 1px 3px rgba(15, 23, 42, 0.06);
      }
      .pea-ir-sig-box.is-signed { border-color: #2563eb; }
      .pea-ir-sig-canvas {
        display: block; width: 100%; height: 146px; touch-action: none;
        cursor: crosshair; user-select: none; -webkit-user-select: none;
      }
      .pea-ir-sig-guide {
        position: absolute; left: 22px; right: 22px; bottom: 32px;
        border-bottom: 1px dashed #bfdbfe; pointer-events: none;
      }
      .pea-ir-sig-placeholder {
        position: absolute; inset: 0; display: flex; flex-direction: column;
        align-items: center; justify-content: center; gap: 3px;
        color: #64748b !important; font-size: 12.5px; font-weight: 600;
        pointer-events: none; text-align: center; padding: 8px;
      }
      .pea-ir-sig-box.is-signed .pea-ir-sig-placeholder,
      .pea-ir-sig-box.is-drawing .pea-ir-sig-placeholder {
        opacity: 0; visibility: hidden;
      }

      /* Photo Upload & 5-Slot Grid */
      .pea-ir-dropzone {
        border: 1.5px dashed #a78bfa; background: #faf5ff; border-radius: 12px;
        padding: 12px; text-align: center; transition: background-color 0.15s ease, border-color 0.15s ease;
      }
      .pea-ir-dropzone.drag-over { background: #ede9fe; border-color: #6d28d9; }
      .pea-ir-photo-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
      @media (max-width: 420px) {
        .pea-ir-photo-slots { grid-template-columns: minmax(0, 1fr); }
      }
      .pea-ir-slot-card {
        border: 1px solid #e2e8f0; border-radius: 11px; background: #f8fafc; overflow: hidden;
        display: flex; flex-direction: column;
      }
      .pea-ir-slot-thumb-wrap {
        position: relative; width: 100%; height: 128px; background: #0f172a;
        display: flex; align-items: center; justify-content: center; overflow: hidden;
      }
      .pea-ir-slot-thumb-wrap img {
        width: 100%; height: 100%; object-fit: contain; cursor: zoom-in;
      }
      .pea-ir-slot-num {
        position: absolute; top: 6px; left: 6px; background: rgba(15, 23, 42, 0.82);
        color: #ffffff; font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
        font-variant-numeric: tabular-nums;
      }
      .pea-ir-slot-actions {
        position: absolute; top: 6px; right: 6px; display: flex; gap: 4px;
      }
      .pea-ir-slot-iconbtn {
        background: rgba(255, 255, 255, 0.94); color: #1e293b; border: 1px solid #cbd5e1;
        border-radius: 6px; padding: 3px 6px; font-size: 11px; font-weight: 700; cursor: pointer;
      }
      .pea-ir-slot-iconbtn:hover { background: #ffffff; }
      .pea-ir-slot-iconbtn-del { color: #be123c; border-color: #fecdd3; }

      /* Live Scaled A4 Preview Viewport */
      .pea-ir-preview-outer {
        width: 100%; background: #475569; border-radius: 12px; padding: 12px 8px;
        overflow: hidden; display: flex; flex-direction: column; align-items: center; gap: 12px;
      }
      .pea-ir-preview-frame {
        position: relative; width: 100%; overflow: hidden; display: flex; justify-content: center;
      }
      .pea-ir-preview-scaler {
        width: 794px; transform-origin: top center; will-change: transform;
      }

      /* Official A4 Sheet (Exact 794x1122 px @ 96 DPI = 210x297 mm, Balanced Thai Official Margins & 16pt Typography, immune to dark mode) */
      .pea-ir-a4-sheet {
        width: 794px; min-height: 1122px; max-height: 1122px; box-sizing: border-box;
        background: #ffffff !important; color: #000000 !important; padding: 36px 48px 36px 62px;
        font-family: 'Sarabun', 'TH Sarabun New', 'TH SarabunPSK', sans-serif; font-size: 16pt; line-height: 1.48;
        position: relative; overflow: hidden; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.32);
        display: flex; flex-direction: column; justify-content: space-between;
      }
      .pea-ir-a4-top-body { width: 100%; }
      .pea-ir-logo-wrap { margin-bottom: 8px; text-align: left; }
      .pea-ir-logo-img { max-width: 144px; max-height: 108px; width: auto; height: auto; display: block; object-fit: contain; }
      .pea-ir-meta-grid { display: flex; flex-direction: column; gap: 2px; }
      .pea-ir-meta-row { display: flex; align-items: baseline; width: 100%; }
      .pea-ir-meta-left { width: 50%; display: flex; align-items: baseline; padding-right: 12px; box-sizing: border-box; }
      .pea-ir-meta-right { width: 50%; display: flex; align-items: baseline; box-sizing: border-box; }
      .pea-ir-meta-full { width: 100%; display: flex; align-items: baseline; }
      .pea-ir-lbl { display: inline-block; min-width: 60px; font-weight: 500; color: #000000 !important; flex-shrink: 0; }
      .pea-ir-val { color: #000000 !important; word-break: break-word; }
      .pea-ir-dear-row { display: flex; align-items: baseline; }
      .pea-ir-intro { color: #000000 !important; line-height: 1.5; }
      .pea-ir-intro-indent { text-indent: 50px; }
      .pea-ir-intro-fit1 {
        white-space: nowrap; display: block; transform: scaleX(0.86);
        transform-origin: left baseline; width: 116%;
      }
      .pea-ir-var-red { color: #b91c1c !important; }

      .pea-ir-official-table {
        width: 100%; border-collapse: collapse; table-layout: fixed; border: 1.4px solid #000000 !important;
      }
      .pea-ir-official-table th {
        border: 1.4px solid #000000 !important; padding: 7px 8px; text-align: center;
        font-weight: 700; font-size: 16pt; color: #000000 !important; background: #ffffff !important;
      }
      .pea-ir-official-table td {
        border: 1.4px solid #000000 !important; padding: 10px 9px; vertical-align: top;
        color: #000000 !important; background: #ffffff !important; overflow: hidden;
      }
      .pea-ir-cell-content {
        white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere;
        transform: scaleX(0.92); transform-origin: left top; width: 108.7%;
      }
      .pea-ir-closing { padding-left: 74px; color: #000000 !important; }
      .pea-ir-signer-block {
        margin-left: 12%; text-align: center; color: #000000 !important; line-height: 1.45;
      }
      .pea-ir-signer-sig-slot {
        min-height: 46px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 2px;
      }
      .pea-ir-signer-sig-slot.has-sig {
        min-height: 54px;
      }
      .pea-ir-sig-img {
        max-width: 190px; max-height: 56px; width: auto; height: auto; object-fit: contain; display: block;
      }
      .pea-ir-signer-name { font-weight: 500; }
      .pea-ir-signer-role { color: #000000 !important; }
      .pea-ir-endorse-block { color: #000000 !important; line-height: 1.48; text-align: left; }
      .pea-ir-endorse-indent { padding-left: 52px; }

      /* Paginated Photo Attachment A4 Sheets (Strictly 2 Photos per A4 Page, Fitted Cleanly) */
      .pea-ir-a4-photo-sheet {
        display: flex; flex-direction: column; justify-content: space-between;
        padding: 24px 48px 24px 48px; font-size: 15px; line-height: 1.4;
      }
      .pea-ir-photo-hdr {
        display: flex; align-items: center; gap: 14px; border-bottom: 1.6px solid #000000 !important;
        padding-bottom: 10px; margin-bottom: 14px;
      }
      .pea-ir-photo-hdr-logo { max-width: 76px; max-height: 62px; width: auto; height: auto; flex-shrink: 0; }
      .pea-ir-photo-hdr-text { flex: 1; min-width: 0; }
      .pea-ir-photo-hdr-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
      .pea-ir-photo-hdr-title { font-size: 19px; font-weight: 700; color: #000000 !important; }
      .pea-ir-photo-hdr-page { font-size: 15.5px; font-weight: 700; color: #334155 !important; white-space: nowrap; }
      .pea-ir-photo-hdr-sub { font-size: 14.5px; color: #1e293b !important; margin-top: 2px; line-height: 1.35; }
      .pea-ir-pgrid { flex: 1; display: grid; gap: 18px; align-content: start; }
      .pea-ir-pgrid-2perpage { grid-template-columns: 1fr; }
      .pea-ir-pcard {
        border: 1.25px solid #334155; border-radius: 4px; overflow: hidden; background: #ffffff !important;
        display: flex; flex-direction: column; height: 462px; box-sizing: border-box;
      }
      .pea-ir-pcard-imgbox {
        width: 100%; flex: 1; min-height: 0; background: #f8fafc !important;
        display: flex; align-items: center; justify-content: center;
        overflow: hidden; padding: 8px; box-sizing: border-box;
      }
      .pea-ir-pcard-imgbox img {
        max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block;
      }
      .pea-ir-pcard-cap {
        border-top: 1px solid #cbd5e1; padding: 7px 11px; font-size: 16.5px; line-height: 1.35;
        color: #000000 !important; background: #ffffff !important; word-break: break-word; flex-shrink: 0;
      }
      .pea-ir-photo-ftr {
        border-top: 1px solid #94a3b8; padding-top: 8px; margin-top: 10px;
        font-size: 13px; color: #334155 !important; display: flex; justify-content: space-between; align-items: baseline; gap: 16px;
      }
      .pea-ir-photo-ftr-left { flex-shrink: 0; white-space: nowrap; }
      .pea-ir-photo-ftr-right { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; }

      /* History List */
      .pea-ir-hist-item {
        border: 1px solid #e2e8f0; border-radius: 11px; padding: 11px 12px; background: #ffffff;
        transition: border-color 0.15s ease;
      }
      .pea-ir-hist-item:hover { border-color: #cbd5e1; }
      .pea-ir-hist-item.is-editing { border-color: #6d28d9; background: #faf5ff; }
      .pea-ir-tabular { font-variant-numeric: tabular-nums; }

      /* Print Media Isolation */
      #peaIrPrintStage { display: none; }
      @media print {
        @page { size: A4 portrait; margin: 0; }
        body > *:not(#peaIrPrintStage) { display: none !important; }
        html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
        #peaIrPrintStage {
          display: block !important; position: static !important; width: 210mm !important; margin: 0 !important;
        }
        #peaIrPrintStage .pea-ir-a4-sheet {
          width: 210mm !important; min-height: 296.5mm !important; max-height: 296.5mm !important;
          box-shadow: none !important; margin: 0 !important; page-break-after: always; break-after: page;
        }
        #peaIrPrintStage .pea-ir-a4-sheet:last-child {
          page-break-after: auto; break-after: auto;
        }
      }
    `;
    root.document.head.appendChild(st);
  }

  // ================= Client-Side Image Compression =================
  function compressImageFileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('ไม่พบไฟล์รูปภาพ'));
        return;
      }
      if (typeof root.FileReader !== 'function') {
        reject(new Error('เบราว์เซอร์ไม่รองรับการอ่านไฟล์รูปภาพ'));
        return;
      }
      const reader = new root.FileReader();
      reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      reader.onload = () => {
        const rawDataUrl = String(reader.result || '');
        if (!rawDataUrl.startsWith('data:image/')) {
          reject(new Error('ไฟล์ที่เลือกไม่ใช่รูปภาพ'));
          return;
        }
        if (typeof root.Image !== 'function' || !root.document?.createElement) {
          resolve(rawDataUrl);
          return;
        }
        const img = new root.Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          try {
            const maxDim = 1280;
            let w = img.naturalWidth || img.width || 800;
            let h = img.naturalHeight || img.height || 600;
            if (w > maxDim || h > maxDim) {
              if (w >= h) {
                h = Math.round((h * maxDim) / w);
                w = maxDim;
              } else {
                w = Math.round((w * maxDim) / h);
                h = maxDim;
              }
            }
            const canvas = root.document.createElement('canvas');
            canvas.width = Math.max(1, w);
            canvas.height = Math.max(1, h);
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawDataUrl);
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL('image/jpeg', 0.84);
            resolve(compressed && compressed.startsWith('data:image/') ? compressed : rawDataUrl);
          } catch (_err) {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  // ================= Draft Persistence =================
  function scheduleDraftSave() {
    if (draftSaveTimer) safeClearTimeout(draftSaveTimer);
    draftSaveTimer = safeSetTimeout(() => {
      draftSaveTimer = null;
      persistActiveDraftNow();
    }, 280);
  }

  async function persistActiveDraftNow() {
    try {
      const payload = {
        editingReportId: state.editingReportId || '',
        editingSavedAt: state.editingSavedAt || '',
        editingBaseUpdatedAt: Number(state.editingBaseUpdatedAt || 0) || 0,
        form: normalizeFormPayload(state.form),
        photoCaptions: state.photos.map((p) => ({
          id: p.id,
          caption: p.caption || '',
          driveFileId: p.driveFileId || '',
          driveUrl: p.driveUrl || ''
        })),
        savedAtMs: Date.now()
      };
      root.localStorage?.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      await savePhotosForRecord(DRAFT_MEDIA_ID, state.photos);
    } catch (_e) {}
  }

  async function restoreDraftIfPresent() {
    try {
      const raw = root.localStorage?.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.form) return false;
      const hasAnyTyped = Boolean(
        parsed.form.causeText?.trim() ||
          parsed.form.locationText?.trim() ||
          parsed.form.actionText?.trim() ||
          parsed.form.signatureDataUrl ||
          (Array.isArray(parsed.photoCaptions) && parsed.photoCaptions.length > 0)
      );
      if (!hasAnyTyped && !parsed.editingReportId) return false;
      state.editingReportId = String(parsed.editingReportId || '');
      state.editingSavedAt = String(parsed.editingSavedAt || '');
      state.editingBaseUpdatedAt = Number(parsed.editingBaseUpdatedAt || 0) || 0;
      state.form = normalizeFormPayload(parsed.form);
      sigPadBaseDataUrl = state.form.signatureDataUrl || '';
      sigPadStrokes = [];
      state.photos = await loadPhotosForRecord(DRAFT_MEDIA_ID, parsed.photoCaptions, state.form.ownerGroup);
      return true;
    } catch (_e) {
      return false;
    }
  }

  async function clearActiveDraftStorage() {
    try {
      root.localStorage?.removeItem(DRAFT_STORAGE_KEY);
      await deletePhotosForRecord(DRAFT_MEDIA_ID);
    } catch (_e) {}
  }

  // ================= Interactive Blue Electronic Signature Engine =================
  function convertCanvasOrImageToBlueCroppedPng(sourceEl, treatWhiteAsTransparent) {
    const doc = root.document;
    if (!doc?.createElement || !sourceEl) return '';
    const srcW = sourceEl.naturalWidth || sourceEl.width || 0;
    const srcH = sourceEl.naturalHeight || sourceEl.height || 0;
    if (srcW <= 0 || srcH <= 0) return '';

    const workMax = 720;
    let w = srcW;
    let h = srcH;
    if (w > workMax || h > workMax) {
      if (w >= h) {
        h = Math.max(1, Math.round((h * workMax) / w));
        w = workMax;
      } else {
        w = Math.max(1, Math.round((w * workMax) / h));
        h = workMax;
      }
    }

    const workCanvas = doc.createElement('canvas');
    workCanvas.width = w;
    workCanvas.height = h;
    const wCtx = workCanvas.getContext('2d');
    if (!wCtx) return '';
    wCtx.clearRect(0, 0, w, h);
    wCtx.drawImage(sourceEl, 0, 0, w, h);

    let imgData;
    try {
      imgData = wCtx.getImageData(0, 0, w, h);
    } catch (_e) {
      return '';
    }
    const data = imgData.data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a < 14) {
          data[idx + 3] = 0;
          continue;
        }
        let outAlpha = a;
        if (treatWhiteAsTransparent) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const blueDominance = Math.max(0, b - Math.max(r, g));
          const effectiveDarkness = Math.max(242 - lum, blueDominance * 1.45);
          if (effectiveDarkness <= 18) {
            data[idx + 3] = 0;
            continue;
          }
          outAlpha = Math.min(255, Math.round((a / 255) * Math.min(255, effectiveDarkness * 2.15)));
        }
        if (outAlpha >= 18) {
          data[idx] = SIGNATURE_BLUE_RGB.r;
          data[idx + 1] = SIGNATURE_BLUE_RGB.g;
          data[idx + 2] = SIGNATURE_BLUE_RGB.b;
          data[idx + 3] = outAlpha;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        } else {
          data[idx + 3] = 0;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return '';
    }

    wCtx.putImageData(imgData, 0, 0);

    const pad = 8;
    const cropX = Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
    const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

    const maxOutW = 340;
    const maxOutH = 116;
    const scale = Math.min(1, maxOutW / cropW, maxOutH / cropH);
    const outW = Math.max(1, Math.round(cropW * scale));
    const outH = Math.max(1, Math.round(cropH * scale));

    const outCanvas = doc.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const oCtx = outCanvas.getContext('2d');
    if (!oCtx) return '';
    oCtx.clearRect(0, 0, outW, outH);
    oCtx.drawImage(workCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    const pngUrl = outCanvas.toDataURL('image/png');
    return normalizeSignatureDataUrl(pngUrl);
  }

  function paintNormalizedStrokesOnCanvas(canvasEl, baseDataUrl, strokesList, onPaintedCb) {
    if (!canvasEl || typeof canvasEl.getContext !== 'function') return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    const w = canvasEl.width;
    const h = canvasEl.height;
    ctx.clearRect(0, 0, w, h);

    const drawOverlayStrokes = () => {
      if (Array.isArray(strokesList) && strokesList.length > 0) {
        const strokeW = Math.max(2.6, Math.round((w / 640) * 3.1 * 10) / 10);
        ctx.strokeStyle = SIGNATURE_BLUE_HEX;
        ctx.fillStyle = SIGNATURE_BLUE_HEX;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = strokeW;

        for (let s = 0; s < strokesList.length; s++) {
          const pts = strokesList[s];
          if (!Array.isArray(pts) || pts.length === 0) continue;
          if (pts.length === 1) {
            ctx.beginPath();
            ctx.arc(pts[0].x * w, pts[0].y * h, strokeW * 0.62, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(pts[0].x * w, pts[0].y * h);
          for (let i = 1; i < pts.length - 1; i++) {
            const pCur = pts[i];
            const pNext = pts[i + 1];
            const midX = ((pCur.x + pNext.x) / 2) * w;
            const midY = ((pCur.y + pNext.y) / 2) * h;
            ctx.quadraticCurveTo(pCur.x * w, pCur.y * h, midX, midY);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x * w, last.y * h);
          ctx.stroke();
        }
      }
      if (typeof onPaintedCb === 'function') onPaintedCb();
    };

    if (baseDataUrl && typeof root.Image === 'function') {
      const img = new root.Image();
      img.onload = () => {
        ctx.clearRect(0, 0, w, h);
        const nw = img.naturalWidth || 220;
        const nh = img.naturalHeight || 72;
        const padX = Math.round(w * 0.12);
        const padY = Math.round(h * 0.14);
        const maxW = w - padX * 2;
        const maxH = h - padY * 2;
        const ratio = Math.min(maxW / nw, maxH / nh, 1.8);
        const dw = Math.round(nw * ratio);
        const dh = Math.round(nh * ratio);
        ctx.drawImage(img, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
        drawOverlayStrokes();
      };
      img.onerror = () => drawOverlayStrokes();
      img.src = baseDataUrl;
    } else {
      drawOverlayStrokes();
    }
  }

  function updateSignatureUiStatus() {
    const doc = root.document;
    if (!doc) return;
    const hasSig = Boolean(state.form.signatureDataUrl);
    const box = doc.getElementById('peaIrSigBox');
    if (box) {
      box.classList.toggle('is-signed', hasSig || sigPadStrokes.length > 0);
    }
    const badge = doc.getElementById('peaIrSigStatusBadge');
    if (badge) {
      badge.textContent = hasSig ? '✅ เซ็นแล้ว (หมึกสีน้ำเงิน)' : '✍️ ยังไม่ได้เซ็น';
      badge.style.color = hasSig ? '#1d4ed8' : '#64748b';
    }
    const undoBtn = doc.getElementById('peaIrBtnSigUndo');
    if (undoBtn) {
      undoBtn.disabled = sigPadStrokes.length === 0;
    }
    const clearBtn = doc.getElementById('peaIrBtnSigClear');
    if (clearBtn) {
      clearBtn.disabled = !hasSig && sigPadStrokes.length === 0;
    }
    const rememberChk = doc.getElementById('peaIrChkRememberSig');
    if (rememberChk) {
      rememberChk.checked = state.rememberSignature !== false;
    }
  }

  function syncMainSignaturePadFromState() {
    const canvas = root.document?.getElementById('peaIrSigCanvas');
    sigPadBaseDataUrl = state.form.signatureDataUrl || '';
    sigPadStrokes = [];
    if (canvas) {
      paintNormalizedStrokesOnCanvas(canvas, sigPadBaseDataUrl, sigPadStrokes);
    }
    updateSignatureUiStatus();
  }

  function commitMainSignaturePadToState() {
    const canvas = root.document?.getElementById('peaIrSigCanvas');
    if (!canvas) return;
    if (!sigPadBaseDataUrl && sigPadStrokes.length === 0) {
      state.form.signatureDataUrl = '';
    } else {
      const cropped = convertCanvasOrImageToBlueCroppedPng(canvas, false);
      state.form.signatureDataUrl = cropped;
    }
    if (state.rememberSignature !== false) {
      rememberSignerDefaults(state.form.reporterName, state.form.reporterRole, state.form.signatureDataUrl);
    }
    updateSignatureUiStatus();
    renderLivePreview();
    scheduleDraftSave();
  }

  function setSignatureDataUrl(rawDataUrl, rememberDefault) {
    const normalized = normalizeSignatureDataUrl(rawDataUrl);
    state.form.signatureDataUrl = normalized;
    sigPadBaseDataUrl = normalized;
    sigPadStrokes = [];
    if (rememberDefault !== false && state.rememberSignature !== false) {
      rememberSignerDefaults(state.form.reporterName, state.form.reporterRole, normalized);
    }
    const canvas = root.document?.getElementById('peaIrSigCanvas');
    if (canvas) {
      paintNormalizedStrokesOnCanvas(canvas, sigPadBaseDataUrl, sigPadStrokes);
    }
    updateSignatureUiStatus();
    renderLivePreview();
    scheduleDraftSave();
    return Boolean(normalized);
  }

  function clearSignature(clearRememberedDefault) {
    state.form.signatureDataUrl = '';
    sigPadBaseDataUrl = '';
    sigPadStrokes = [];
    if (clearRememberedDefault !== false) {
      rememberSignerDefaults(state.form.reporterName, state.form.reporterRole, '');
    }
    const canvas = root.document?.getElementById('peaIrSigCanvas');
    if (canvas) {
      paintNormalizedStrokesOnCanvas(canvas, '', []);
    }
    updateSignatureUiStatus();
    renderLivePreview();
    scheduleDraftSave();
  }

  function undoLastSignatureStroke() {
    if (sigPadStrokes.length === 0) return false;
    sigPadStrokes.pop();
    const canvas = root.document?.getElementById('peaIrSigCanvas');
    if (canvas) {
      paintNormalizedStrokesOnCanvas(canvas, sigPadBaseDataUrl, sigPadStrokes, () => {
        commitMainSignaturePadToState();
      });
    }
    return true;
  }

  async function handleSignatureImageUpload(file) {
    if (!file || typeof root.FileReader !== 'function' || typeof root.Image !== 'function') return false;
    const rawUrl = await new Promise((resolve) => {
      const reader = new root.FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (!rawUrl.startsWith('data:image/')) {
      notify('⚠️ ไฟล์ที่เลือกไม่ใช่รูปภาพลายเซ็น');
      return false;
    }
    const img = await loadDrawableImageAsync(rawUrl, 3000);
    if (!img) {
      notify('⚠️ โหลดรูปภาพลายเซ็นไม่สำเร็จ');
      return false;
    }
    const bluePng = convertCanvasOrImageToBlueCroppedPng(img, true);
    if (!bluePng) {
      notify('⚠️ ไม่พบเส้นลายเซ็นในรูปภาพ กรุณาเลือกรูปที่มีเส้นคมชัดบนพื้นขาว');
      return false;
    }
    setSignatureDataUrl(bluePng, true);
    notify('🖊️ นำเข้าลายเซ็นและแปลงเป็นหมึกสีน้ำเงินเหนือชื่อผู้รายงานเรียบร้อยแล้ว');
    return true;
  }

  function attachInteractiveSignatureCanvas(canvasEl, boxEl, getBaseFn, getStrokesFn, onStrokeFinishedFn) {
    if (!canvasEl || canvasEl.__peaIrSigBound) return;
    canvasEl.__peaIrSigBound = true;

    let activeStroke = null;
    let activePointerId = null;

    const getNormPoint = (clientX, clientY) => {
      const rect = canvasEl.getBoundingClientRect();
      const rw = Math.max(1, rect.width || canvasEl.width || 1);
      const rh = Math.max(1, rect.height || canvasEl.height || 1);
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rw));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rh));
      return { x: nx, y: ny };
    };

    const drawIncrementalSegment = () => {
      paintNormalizedStrokesOnCanvas(canvasEl, getBaseFn(), getStrokesFn());
    };

    const startStroke = (clientX, clientY, pointerId) => {
      if (isViewerReadOnly()) return;
      activePointerId = pointerId;
      activeStroke = [getNormPoint(clientX, clientY)];
      getStrokesFn().push(activeStroke);
      boxEl?.classList?.add('is-drawing');
      drawIncrementalSegment();
    };

    const moveStroke = (clientX, clientY) => {
      if (!activeStroke) return;
      const pt = getNormPoint(clientX, clientY);
      const prev = activeStroke[activeStroke.length - 1];
      const dx = (pt.x - prev.x) * canvasEl.width;
      const dy = (pt.y - prev.y) * canvasEl.height;
      if (dx * dx + dy * dy < 2.2) return;
      activeStroke.push(pt);
      drawIncrementalSegment();
    };

    const finishStroke = () => {
      if (!activeStroke) return;
      activeStroke = null;
      activePointerId = null;
      boxEl?.classList?.remove('is-drawing');
      paintNormalizedStrokesOnCanvas(canvasEl, getBaseFn(), getStrokesFn(), () => {
        if (typeof onStrokeFinishedFn === 'function') onStrokeFinishedFn();
      });
    };

    if (typeof root.PointerEvent === 'function') {
      canvasEl.addEventListener('pointerdown', (ev) => {
        if (ev.button !== undefined && ev.button !== 0) return;
        ev.preventDefault();
        try { canvasEl.setPointerCapture?.(ev.pointerId); } catch (_e) {}
        startStroke(ev.clientX, ev.clientY, ev.pointerId);
      });
      canvasEl.addEventListener('pointermove', (ev) => {
        if (!activeStroke || (activePointerId !== null && ev.pointerId !== activePointerId)) return;
        ev.preventDefault();
        moveStroke(ev.clientX, ev.clientY);
      });
      canvasEl.addEventListener('pointerup', (ev) => {
        if (activePointerId !== null && ev.pointerId !== activePointerId) return;
        ev.preventDefault();
        try { canvasEl.releasePointerCapture?.(ev.pointerId); } catch (_e) {}
        finishStroke();
      });
      canvasEl.addEventListener('pointercancel', () => finishStroke());
    } else {
      canvasEl.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        startStroke(ev.clientX, ev.clientY, 'mouse');
      });
      root.addEventListener?.('mousemove', (ev) => {
        if (!activeStroke || activePointerId !== 'mouse') return;
        moveStroke(ev.clientX, ev.clientY);
      });
      root.addEventListener?.('mouseup', () => {
        if (activePointerId === 'mouse') finishStroke();
      });
      canvasEl.addEventListener(
        'touchstart',
        (ev) => {
          const t = ev.touches?.[0];
          if (!t) return;
          ev.preventDefault();
          startStroke(t.clientX, t.clientY, 'touch');
        },
        { passive: false }
      );
      canvasEl.addEventListener(
        'touchmove',
        (ev) => {
          const t = ev.touches?.[0];
          if (!t || !activeStroke) return;
          ev.preventDefault();
          moveStroke(t.clientX, t.clientY);
        },
        { passive: false }
      );
      canvasEl.addEventListener('touchend', () => finishStroke());
    }
  }

  function openExpandedSignatureModal() {
    const doc = root.document;
    if (!doc?.body || isViewerReadOnly()) return;
    let modal = doc.getElementById('peaIrSigExpandModal');
    if (!modal) {
      modal = doc.createElement('div');
      modal.id = 'peaIrSigExpandModal';
      modal.className = 'fixed inset-0 bg-slate-900/75 hidden z-[1480] flex items-center justify-center p-3 backdrop-blur-sm';
      modal.innerHTML =
        '<div style="background:#ffffff;border-radius:16px;max-width:680px;width:100%;padding:16px;box-shadow:0 22px 45px rgba(15,23,42,0.38);font-family:\'Sarabun\',sans-serif;display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="font-size:15px;font-weight:700;color:#0f172a;">🖊️ เซ็นลายเซ็นอิเล็กทรอนิกส์ (หมึกสีน้ำเงิน)</div>' +
            '<button type="button" id="peaIrSigModalCancelTop" class="pea-ir-chip">ปิด ✕</button>' +
          '</div>' +
          '<div id="peaIrSigModalBox" class="pea-ir-sig-box">' +
            '<div class="pea-ir-sig-guide" style="bottom:44px;"></div>' +
            '<div class="pea-ir-sig-placeholder">✍️ ใช้นิ้ว ปากกา หรือเมาส์เซ็นลายเซ็นสีน้ำเงินในกรอบนี้</div>' +
            '<canvas id="peaIrSigModalCanvas" class="pea-ir-sig-canvas" width="900" height="280" style="height:220px;" aria-label="ช่องเซ็นลายเซ็นขนาดขยาย"></canvas>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
              '<button type="button" id="peaIrSigModalUndoBtn" class="pea-ir-btn pea-ir-btn-ghost">↩️ ย้อนกลับ</button>' +
              '<button type="button" id="peaIrSigModalClearBtn" class="pea-ir-btn pea-ir-btn-danger">🧹 ล้างใหม่</button>' +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button type="button" id="peaIrSigModalCancelBtn" class="pea-ir-btn pea-ir-btn-ghost">ยกเลิก</button>' +
              '<button type="button" id="peaIrSigModalApplyBtn" class="pea-ir-btn pea-ir-btn-blue">✅ ใช้ลายเซ็นนี้</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      doc.body.appendChild(modal);

      const mCanvas = doc.getElementById('peaIrSigModalCanvas');
      const mBox = doc.getElementById('peaIrSigModalBox');
      const syncModalSignedClass = () => {
        mBox?.classList?.toggle('is-signed', Boolean(modalSigBaseDataUrl) || modalSigStrokes.length > 0);
      };

      attachInteractiveSignatureCanvas(
        mCanvas,
        mBox,
        () => modalSigBaseDataUrl,
        () => modalSigStrokes,
        () => syncModalSignedClass()
      );

      doc.getElementById('peaIrSigModalUndoBtn')?.addEventListener('click', () => {
        if (modalSigStrokes.length > 0) {
          modalSigStrokes.pop();
          paintNormalizedStrokesOnCanvas(mCanvas, modalSigBaseDataUrl, modalSigStrokes, syncModalSignedClass);
        }
      });
      doc.getElementById('peaIrSigModalClearBtn')?.addEventListener('click', () => {
        modalSigBaseDataUrl = '';
        modalSigStrokes = [];
        paintNormalizedStrokesOnCanvas(mCanvas, '', [], syncModalSignedClass);
      });
      const closeModal = () => modal.classList.add('hidden');
      doc.getElementById('peaIrSigModalCancelTop')?.addEventListener('click', closeModal);
      doc.getElementById('peaIrSigModalCancelBtn')?.addEventListener('click', closeModal);
      doc.getElementById('peaIrSigModalApplyBtn')?.addEventListener('click', () => {
        if (!modalSigBaseDataUrl && modalSigStrokes.length === 0) {
          clearSignature(true);
        } else {
          const bluePng = convertCanvasOrImageToBlueCroppedPng(mCanvas, false);
          setSignatureDataUrl(bluePng, true);
          if (bluePng) notify('✅ บันทึกลายเซ็นสีน้ำเงินเหนือชื่อผู้รายงานแล้ว');
        }
        closeModal();
      });
    }

    modalSigBaseDataUrl = state.form.signatureDataUrl || '';
    modalSigStrokes = [];
    const mCanvas = doc.getElementById('peaIrSigModalCanvas');
    const mBox = doc.getElementById('peaIrSigModalBox');
    mBox?.classList?.toggle('is-signed', Boolean(modalSigBaseDataUrl));
    modal.classList.remove('hidden');
    paintNormalizedStrokesOnCanvas(mCanvas, modalSigBaseDataUrl, modalSigStrokes);
  }

  // ================= Public Actions & Event Handlers =================
  async function exportOrSharePdf(mode, targetForm, targetPhotos) {
    if (state.isBusyExporting) return;
    const f = normalizeFormPayload(targetForm || state.form);
    const photos = normalizePhotoList(targetPhotos || state.photos);
    const fileName = buildPdfFileName(f);
    const startedAtMs = Date.now();

    state.isBusyExporting = true;
    setExportButtonsBusy(true);
    notify('⏳ กำลังสร้างไฟล์ PDF ขนาด A4...');

    try {
      const pdfBlob = await generateA4PdfBlob(f, photos, state.exportRedInk);

      if (mode === 'share' && typeof root.File === 'function' && root.navigator?.share) {
        const pdfFile = new root.File([pdfBlob], fileName, { type: 'application/pdf' });
        const shareTitle = f.subjectText || DEFAULT_SUBJECT;
        const shareText = `${f.subjectText || DEFAULT_SUBJECT} (${f.docDate || ''})`;
        let canShareFiles = false;
        try {
          canShareFiles =
            typeof root.navigator.canShare === 'function' && root.navigator.canShare({ files: [pdfFile] });
        } catch (_e) {
          canShareFiles = false;
        }
        if (canShareFiles) {
          try {
            await root.navigator.share({
              files: [pdfFile],
              title: shareTitle,
              text: shareText
            });
            notify('✅ เปิดหน้าต่างส่งไฟล์ PDF เข้า LINE เรียบร้อยแล้ว');
            return;
          } catch (shareErr) {
            if (shareErr && shareErr.name === 'AbortError') {
              notify('ยกเลิกการแชร์ไฟล์');
              return;
            }
            // Mobile browser dropped transient user activation (e.g. after downloading remote Drive photos)
            if (Date.now() - startedAtMs > 1500 || (shareErr && shareErr.name === 'NotAllowedError')) {
              openInstantPdfShareModal(pdfFile, pdfBlob, fileName, shareTitle, shareText);
              return;
            }
          }
        }
      }

      triggerBlobDownload(pdfBlob, fileName);
      const ua = String(root.navigator?.userAgent || '');
      if (/Line\//i.test(ua) && mode === 'share') {
        notify('📥 ดาวน์โหลด PDF แล้ว (หากแอป LINE บล็อกการแชร์ไฟล์ ให้เปิดลิงก์ด้วย Safari/Chrome)');
      } else {
        notify('📥 ดาวน์โหลดไฟล์ PDF ขนาด A4 เรียบร้อย ส่งผ่านแชท LINE ได้ทันที');
      }
    } catch (err) {
      notify('⚠️ ' + (err?.message || 'สร้างไฟล์ PDF ไม่สำเร็จ'));
    } finally {
      state.isBusyExporting = false;
      setExportButtonsBusy(false);
    }
  }

  async function copyFormattedLineText(targetForm, targetPhotos) {
    const msg = buildLineReportText(targetForm || state.form, targetPhotos || state.photos);
    const ok = await copyTextToClipboardUniversal(msg);
    if (ok) {
      notify('✅ คัดลอกข้อความใบรายงานแล้ว วาง (Ctrl+V) ส่งใน LINE ได้เลย');
    } else {
      notify('⚠️ คัดลอกข้อความไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
    return { ok, text: msg };
  }

  async function copyReportImageForLinePc() {
    if (state.isBusyExporting) return;
    state.isBusyExporting = true;
    setExportButtonsBusy(true);
    notify('⏳ กำลังแปลงใบรายงาน A4 เป็นรูปภาพสำหรับวางใน LINE คอม...');

    try {
      const f = normalizeFormPayload(state.form);
      const photos = normalizePhotoList(state.photos);
      const canvases = await renderSheetsToCanvases(f, photos, state.exportRedInk);
      if (!canvases.length) throw new Error('สร้างภาพใบรายงานไม่สำเร็จ');

      let finalCanvas = canvases[0];
      if (canvases.length > 1) {
        const gapPx = 24;
        const totalW = canvases[0].width;
        const totalH = canvases.reduce((acc, c) => acc + c.height, 0) + gapPx * (canvases.length - 1);
        const merged = root.document.createElement('canvas');
        merged.width = totalW;
        merged.height = totalH;
        const ctx = merged.getContext('2d');
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, totalW, totalH);
        let y = 0;
        for (let i = 0; i < canvases.length; i++) {
          ctx.drawImage(canvases[i], 0, y);
          y += canvases[i].height + gapPx;
        }
        finalCanvas = merged;
      }

      const pngBlob = await new Promise((resolve) => finalCanvas.toBlob((b) => resolve(b), 'image/png'));
      if (!pngBlob) throw new Error('แปลงไฟล์ภาพ PNG ไม่สำเร็จ');

      if (root.navigator?.clipboard?.write && typeof root.ClipboardItem === 'function') {
        try {
          await root.navigator.clipboard.write([new root.ClipboardItem({ 'image/png': pngBlob })]);
          notify('✅ คัดลอกรูปใบรายงานแล้ว! กด Ctrl+V วางในแชท LINE คอมได้ทันที');
          return;
        } catch (_clipErr) {}
      }

      const pngName = buildPdfFileName(f).replace(/\.pdf$/i, '.png');
      triggerBlobDownload(pngBlob, pngName);
      await copyTextToClipboardUniversal(buildLineReportText(f, photos));
      notify('📥 ดาวน์โหลดรูปใบรายงาน PNG + คัดลอกข้อความส่ง LINE ให้เรียบร้อยแล้ว');
    } catch (err) {
      notify('⚠️ ' + (err?.message || 'คัดลอกรูปภาพไม่สำเร็จ'));
    } finally {
      state.isBusyExporting = false;
      setExportButtonsBusy(false);
    }
  }

  function printOfficialA4() {
    if (!root.document?.body) return;
    let stage = root.document.getElementById('peaIrPrintStage');
    if (!stage) {
      stage = root.document.createElement('div');
      stage.id = 'peaIrPrintStage';
      root.document.body.appendChild(stage);
    }
    const f = normalizeFormPayload(state.form);
    const photos = normalizePhotoList(state.photos);
    stage.innerHTML =
      buildOfficialMemoPage1Html(f, { redHighlight: state.exportRedInk }) +
      buildPhotoAttachmentPage2Html(f, photos);
    safeSetTimeout(() => {
      try { root.print?.(); } catch (_e) {}
    }, 120);
  }

  async function syncSavedReportMediaAndShardInBackground(targetId, targetGroup, docDateHint) {
    try {
      const storedPhotos = await loadPhotosForRecord(targetId, null, targetGroup);
      if (storedPhotos.length > 0) {
        const { photos: uploadedList, uploadedAny } = await uploadMissingReportPhotosToCloud(
          storedPhotos,
          targetGroup,
          docDateHint
        );
        if (uploadedAny) {
          await savePhotosForRecord(targetId, uploadedList);
          if (state.editingReportId === targetId && state.photos.length === uploadedList.length) {
            state.photos = uploadedList.map((p, idx) => ({
              ...p,
              caption: state.photos[idx]?.caption ?? p.caption
            }));
          }
          const allRaw = readAllSavedReportsMetaRaw();
          const idx = allRaw.findIndex((r) => r && r.id === targetId && !r._deleted);
          if (idx >= 0) {
            allRaw[idx].photoCaptions = uploadedList.map((p, pIdx) => ({
              id: p.id,
              caption: allRaw[idx].photoCaptions?.[pIdx]?.caption ?? p.caption ?? '',
              driveFileId: p.driveFileId || '',
              driveUrl: p.driveUrl || '',
              thumbDataUrl: allRaw[idx].photoCaptions?.[pIdx]?.thumbDataUrl || p.thumbDataUrl || ''
            }));
            allRaw[idx].updatedAtMs = Math.max(Number(allRaw[idx].updatedAtMs || 0) + 1, Date.now());
            if (state.editingReportId === targetId) {
              state.editingBaseUpdatedAt = allRaw[idx].updatedAtMs;
            }
            writeAllSavedReportsMeta(allRaw);
          }
        }
        const pendingDrivePhotos = uploadedList.filter((p) => p && p.dataUrl && !p.driveFileId);
        if (
          pendingDrivePhotos.length > 0 &&
          root.PeaFieldSuite &&
          typeof root.PeaFieldSuite.enqueueOfflinePhotoSync === 'function'
        ) {
          root.PeaFieldSuite.enqueueOfflinePhotoSync({
            docType: 'ir',
            recordId: targetId,
            ownerGroup: targetGroup,
            pendingCount: pendingDrivePhotos.length
          });
        }
      }
      await pushBranchIncidentReportsShardToCloud(targetGroup);
    } catch (_e) {}
  }

  async function saveCurrentReport(saveAsNew) {
    if (activeSaveReportPromise) {
      return activeSaveReportPromise;
    }
    const saveBtnEl = root.document?.getElementById('peaIrBtnPrimarySave');
    if (saveBtnEl) saveBtnEl.disabled = true;

    activeSaveReportPromise = (async () => {
      if (isViewerReadOnly()) {
        notify('⚠️ บัญชีผู้สำรวจ (Viewer) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้');
        return null;
      }
      syncFormStateFromInputs();
      state.form.locationText = dedupeLocationCoordLines(state.form.locationText);
      const f = normalizeFormPayload(state.form);
      if (!f.causeText.trim() && !f.locationText.trim() && !f.actionText.trim()) {
        notify('⚠️ กรุณากรอกรายละเอียด สาเหตุ สถานที่เกิดเหตุ หรือการแก้ไข อย่างน้อย 1 ช่อง');
        root.document?.getElementById('peaIrCauseInput')?.focus?.();
        return null;
      }

      rememberSignerDefaults(f.reporterName, f.reporterRole, f.signatureDataUrl);
      ingestIncidentReportsFromTechLocMap();
      healSavedReportsTwinsAndCoordsLocal();

      let effectiveSaveAsNew = Boolean(saveAsNew);
      const preCheckRaw = readAllSavedReportsMetaRaw();
      if (
        !effectiveSaveAsNew &&
        state.editingReportId &&
        state.editingBaseUpdatedAt > 0 &&
        root.PeaFieldSuite &&
        typeof root.PeaFieldSuite.checkRecordRevisionConflict === 'function'
      ) {
        const conflict = root.PeaFieldSuite.checkRecordRevisionConflict(
          state.editingReportId,
          state.editingBaseUpdatedAt,
          preCheckRaw,
          getCurrentUsernameDisplay() || f.reporterName
        );
        if (conflict && conflict.hasConflict) {
          const choice = typeof root.PeaFieldSuite.openRevisionConflictModal === 'function'
            ? await root.PeaFieldSuite.openRevisionConflictModal(conflict)
            : 'overwrite';
          if (choice === 'cancel') return null;
          if (choice === 'reload_latest') {
            await loadSavedReportForEdit(state.editingReportId);
            return null;
          }
          if (choice === 'save_as_new') {
            effectiveSaveAsNew = true;
          }
        }
      }

      const nowMs = Date.now();
      const nowDisplay = formatThaiShortDate(new Date()) + ' ' + new Date().toTimeString().slice(0, 5) + ' น.';
      const allRaw = readAllSavedReportsMetaRaw();
      const normalizedPhotos = normalizePhotoList(state.photos);

      const targetBranch =
        normalizeOfficeBranchName(f.ownerGroup) ||
        inferBranchFromRecipientText(f.toText || f.dearText) ||
        getActiveOfficeBranch();

      // Guard against rapid double-tap creating a second identical record when editingReportId was empty
      let isUpdatingExisting = !effectiveSaveAsNew && Boolean(state.editingReportId);
      let targetId = isUpdatingExisting ? state.editingReportId : '';
      if (!targetId && !effectiveSaveAsNew) {
        const candidateFp = buildReportContentFingerprint({
          ...f,
          ownerGroup: targetBranch,
          photoCount: normalizedPhotos.length
        });
        const recentIdentical = allRaw.find(
          (r) =>
            r &&
            !r._deleted &&
            !r.isIntentionalClone &&
            Math.abs(nowMs - (Number(r.updatedAtMs || r.createdAtMs || 0) || 0)) <= 12000 &&
            buildReportContentFingerprint(r) === candidateFp
        );
        if (recentIdentical) {
          targetId = recentIdentical.id;
          isUpdatingExisting = true;
        }
      }
      if (!targetId) {
        targetId = `ir_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      }

      // Lock editingReportId synchronously BEFORE any await so concurrent triggers update the same record
      state.editingReportId = targetId;
      state.editingSavedAt = nowDisplay;
      state.editingBaseUpdatedAt = nowMs;

      const photoMetaWithThumbs = [];
      for (let i = 0; i < normalizedPhotos.length; i++) {
        const p = normalizedPhotos[i];
        const thumb = p.thumbDataUrl || (await createCompactThumbDataUrl(p.dataUrl));
        p.thumbDataUrl = thumb;
        photoMetaWithThumbs.push({
          id: p.id,
          caption: p.caption || '',
          driveFileId: p.driveFileId || '',
          driveUrl: p.driveUrl || '',
          thumbDataUrl: thumb
        });
      }

      const editorUser = getCurrentUsernameDisplay() || f.reporterName || 'ผู้ใช้งานทั่วไป';

      const recordMeta = {
        id: targetId,
        ownerGroup: targetBranch,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        savedAtLabel: nowDisplay,
        updatedBy: editorUser,
        ...(effectiveSaveAsNew ? { isIntentionalClone: true } : {}),
        ...f,
        ownerGroup: targetBranch,
        photoCount: normalizedPhotos.length,
        photoCaptions: photoMetaWithThumbs
      };

      const latestAllRaw = readAllSavedReportsMetaRaw();
      const existingIdx = latestAllRaw.findIndex((r) => r && r.id === targetId);
      const existedActive = existingIdx >= 0 && !latestAllRaw[existingIdx]._deleted;
      if (existingIdx >= 0) {
        recordMeta.createdAtMs = latestAllRaw[existingIdx].createdAtMs || nowMs;
        recordMeta.createdBy = latestAllRaw[existingIdx].createdBy || editorUser;
        if (latestAllRaw[existingIdx].isIntentionalClone) {
          recordMeta.isIntentionalClone = true;
        }
        latestAllRaw[existingIdx] = recordMeta;
      } else {
        recordMeta.createdBy = editorUser;
        latestAllRaw.unshift(recordMeta);
      }

      root.PeaFieldSuite?.removeRecordFromArchives?.('ir', targetId);
      let deduplicatedAll = collapseAccidentalDuplicateTwins(latestAllRaw);
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.archiveOldRecordsForDocType === 'function') {
        const archOut = root.PeaFieldSuite.archiveOldRecordsForDocType('ir', deduplicatedAll, { keepActiveMax: 80 });
        if (Array.isArray(archOut?.active)) {
          deduplicatedAll = archOut.active;
        }
      }
      writeAllSavedReportsMeta(deduplicatedAll);
      await savePhotosForRecord(targetId, normalizedPhotos);

      state.photos = normalizedPhotos.map((p) => ({ ...p }));
      populateInputsFromState();
      await persistActiveDraftNow();

      renderEditingBanner();
      renderHistorySection();

      // Write local shard to elec_tech_locations_map + pending queue immediately (0ms MQTT broadcast & tab-close safety),
      // then upload any new photos to Drive/Vault and push the updated shard to Google Sheets in background
      markBranchPendingCloudSync(targetBranch);
      try {
        const shardKeyImmediate = CLOUD_SHARD_PREFIX + targetBranch;
        const nowIsoImmediate = new Date().toISOString();
        const rawLoc = rawStorageGet(TECH_LOC_MAP_KEY);
        const locMap = rawLoc ? JSON.parse(rawLoc) : {};
        if (locMap && typeof locMap === 'object') {
          const fullCloudList = combineActiveAndArchivedReportsForCloud(deduplicatedAll);
          locMap[shardKeyImmediate] = {
            name: shardKeyImmediate,
            username: '',
            group: targetBranch,
            isSystemRegistry: true,
            isSystemShard: true,
            isOnline: false,
            gpsDisabled: true,
            lat: null,
            lon: null,
            lastSeenAt: nowIsoImmediate,
            updatedAt: nowIsoImmediate,
            recordsJson: JSON.stringify(compactBranchRecordsForCloudQuota(fullCloudList, targetBranch))
          };
          root.localStorage?.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
        }
      } catch (_e) {}

      lastCloudSyncPromise = syncSavedReportMediaAndShardInBackground(targetId, targetBranch, f.docDate || f.workDate);

      notify(
        existedActive
          ? '✅ บันทึกการแก้ไขและซิงค์ประวัติให้ผู้ใช้งานทั่วไปทุกคนเรียบร้อยแล้ว'
          : '✅ บันทึกใบรายงานลงประวัติกลางเรียบร้อย (ผู้ใช้งานทั่วไปทุกคนเปิดดูและแก้ไขได้)'
      );
      return recordMeta;
    })();

    try {
      return await activeSaveReportPromise;
    } finally {
      activeSaveReportPromise = null;
      const btnAfter = root.document?.getElementById('peaIrBtnPrimarySave');
      if (btnAfter) btnAfter.disabled = false;
    }
  }

  async function loadSavedReportForEdit(reportId) {
    const cleanId = String(reportId || '').trim();
    ingestIncidentReportsFromTechLocMap();
    let all = readAllSavedReportsMeta();
    let rec = all.find((r) => r.id === cleanId);
    if (!rec && root.PeaFieldSuite && typeof root.PeaFieldSuite.loadArchivedRecordsForDocType === 'function') {
      const archived = root.PeaFieldSuite.loadArchivedRecordsForDocType('ir');
      rec = (Array.isArray(archived) ? archived : []).find((r) => r && r.id === cleanId);
    }
    if (!rec) {
      notify('⚠️ ไม่พบใบรายงานที่ต้องการแก้ไข');
      return false;
    }
    state.editingReportId = rec.id;
    state.editingSavedAt = rec.savedAtLabel || '';
    state.editingBaseUpdatedAt = Number(rec.updatedAtMs || rec.createdAtMs || 0) || 0;
    state.form = normalizeFormPayload(rec, rec.ownerGroup);

    const needsCloudPhotoDownload =
      Array.isArray(rec.photoCaptions) &&
      rec.photoCaptions.some((pc) => pc && pc.driveFileId) &&
      !ramPhotoCache.has(rec.id);
    if (needsCloudPhotoDownload) {
      notify('⏳ กำลังโหลดข้อมูลและรูปภาพประกอบจากคลาวด์...');
    }

    state.photos = await loadPhotosForRecord(rec.id, rec.photoCaptions, rec.ownerGroup);

    populateInputsFromState();
    syncMainSignaturePadFromState();
    renderEditingBanner();
    renderPhotosSection();
    renderLivePreview();
    renderHistorySection();
    await persistActiveDraftNow();

    const topEl = root.document?.getElementById('peaIncidentReportMount');
    try { topEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); } catch (_e) {}
    notify('✏️ โหลดข้อมูลและรูปภาพเดิมมาแก้ไขแล้ว แก้เสร็จกด "บันทึกการแก้ไข" ได้เลย');
    return true;
  }

  async function resetToNewReport() {
    const branch = getActiveOfficeBranch();
    state.editingReportId = '';
    state.editingSavedAt = '';
    state.editingBaseUpdatedAt = 0;
    state.form = createDefaultFormState(branch);
    state.photos = [];
    await clearActiveDraftStorage();
    populateInputsFromState();
    syncMainSignaturePadFromState();
    renderEditingBanner();
    renderPhotosSection();
    renderLivePreview();
    renderHistorySection();
    notify('📄 เริ่มใบรายงานเหตุการณ์ฉบับใหม่แล้ว');
  }

  async function deleteSavedReportById(reportId) {
    if (isViewerReadOnly()) return false;
    const cleanId = String(reportId || '').trim();
    if (!cleanId) return false;
    const allRaw = readAllSavedReportsMetaRaw();
    const idx = allRaw.findIndex((r) => r && r.id === cleanId);
    const targetBranch =
      (idx >= 0 && normalizeOfficeBranchName(allRaw[idx]?.ownerGroup)) || getActiveOfficeBranch();

    if (idx >= 0) {
      allRaw[idx] = {
        id: cleanId,
        ownerGroup: targetBranch,
        _deleted: true,
        updatedAtMs: Date.now()
      };
    } else {
      allRaw.unshift({
        id: cleanId,
        ownerGroup: targetBranch,
        _deleted: true,
        updatedAtMs: Date.now()
      });
    }

    root.PeaFieldSuite?.removeRecordFromArchives?.('ir', cleanId);
    writeAllSavedReportsMeta(allRaw);
    await deletePhotosForRecord(cleanId);

    if (state.editingReportId === cleanId) {
      state.editingReportId = '';
      state.editingSavedAt = '';
      state.editingBaseUpdatedAt = 0;
      await persistActiveDraftNow();
      renderEditingBanner();
    }
    renderHistorySection();
    lastCloudSyncPromise = pushBranchIncidentReportsShardToCloud(targetBranch).catch(() => false);
    notify('🗑️ ลบใบรายงานออกจากประวัติเรียบร้อยแล้ว');
    return true;
  }

  function isWatermarkAutoEnabled() {
    if (root.PeaFieldSuite && typeof root.PeaFieldSuite.getWatermarkPreference === 'function') {
      return root.PeaFieldSuite.getWatermarkPreference();
    }
    return true;
  }

  async function maybeWatermarkIncidentPhoto(rawDataUrl, forceStamp) {
    const s = String(rawDataUrl || '');
    if (!s.startsWith('data:image/')) return s;
    const shouldStamp = forceStamp || isWatermarkAutoEnabled();
    if (
      !shouldStamp ||
      !root.PeaFieldSuite ||
      typeof root.PeaFieldSuite.applyPhotoTimestampGpsWatermark !== 'function'
    ) {
      return s;
    }
    syncFormStateFromInputs();
    const coord = extractCoordinatesFromText(state.form.locationText);
    const locShort = String(state.form.locationText || '')
      .replace(/พิกัด\s*:?\s*-?\d{1,2}\.\d{3,}\s*,\s*\d{2,3}\.\d{3,}/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42);
    return root.PeaFieldSuite.applyPhotoTimestampGpsWatermark(s, {
      officeLabel: state.form.ownerGroup || getActiveOfficeBranch() || 'กฟภ.',
      coordsText: coord ? `${coord.lat}, ${coord.lon}` : '',
      locationLabel: locShort
    });
  }

  async function stampAllAttachedIncidentPhotos() {
    if (!state.photos.length) {
      notify('ℹ️ ยังไม่มีรูปภาพที่แนบไว้สำหรับประทับตรา');
      return 0;
    }
    let stamped = 0;
    for (let i = 0; i < state.photos.length; i++) {
      const nextUrl = await maybeWatermarkIncidentPhoto(state.photos[i].dataUrl, true);
      if (nextUrl && nextUrl.startsWith('data:image/')) {
        state.photos[i] = {
          ...state.photos[i],
          dataUrl: nextUrl,
          thumbDataUrl: '',
          driveFileId: '',
          driveUrl: ''
        };
        stamped++;
      }
    }
    renderPhotosSection();
    renderLivePreview();
    scheduleDraftSave();
    notify(`📍 ประทับตรา วันเวลา + พิกัด GPS ลงบนรูปแนบ ${stamped} รูปเรียบร้อยแล้ว`);
    return stamped;
  }

  async function addPhotoDataUrls(newItems) {
    const items = Array.isArray(newItems) ? newItems : [];
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      if (state.photos.length >= MAX_PHOTOS) break;
      const it = items[i];
      const dataUrl = typeof it === 'string' ? it : String(it?.dataUrl || '');
      if (!dataUrl.startsWith('data:image/')) continue;
      state.photos.push({
        id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dataUrl,
        thumbDataUrl: '',
        driveFileId: typeof it === 'object' && it?.driveFileId ? String(it.driveFileId) : '',
        driveUrl: typeof it === 'object' && it?.driveUrl ? String(it.driveUrl) : '',
        caption: typeof it === 'object' && it?.caption ? String(it.caption).trim() : ''
      });
      added++;
    }
    renderPhotosSection();
    renderLivePreview();
    scheduleDraftSave();
    return added;
  }

  async function handlePhotoFilesSelected(fileList, replaceIdx) {
    const files = Array.from(fileList || []).filter(
      (f) => f && (/^image\//i.test(f.type || '') || /\.(?:jpe?g|png|webp|gif|heic)$/i.test(f?.name || ''))
    );
    if (!files.length) return;

    if (typeof replaceIdx === 'number' && replaceIdx >= 0 && replaceIdx < state.photos.length) {
      try {
        const rawUrl = await compressImageFileToDataUrl(files[0]);
        const dataUrl = await maybeWatermarkIncidentPhoto(rawUrl, false);
        state.photos[replaceIdx] = {
          ...state.photos[replaceIdx],
          dataUrl,
          thumbDataUrl: '',
          driveFileId: '',
          driveUrl: ''
        };
        renderPhotosSection();
        renderLivePreview();
        scheduleDraftSave();
        notify(`🔄 เปลี่ยนรูปภาพที่ ${replaceIdx + 1} เรียบร้อยแล้ว`);
      } catch (err) {
        notify('⚠️ ' + (err?.message || 'เปลี่ยนรูปภาพไม่สำเร็จ'));
      }
      return;
    }

    const remaining = MAX_PHOTOS - state.photos.length;
    if (remaining <= 0) {
      notify(`⚠️ แนบรูปภาพได้สูงสุด ${MAX_PHOTOS} รูป (ลบรูปเดิมหรือกดเปลี่ยนรูปได้)`);
      return;
    }
    const slice = files.slice(0, remaining);
    if (files.length > remaining) {
      notify(`ℹ️ เลือกมา ${files.length} รูป ระบบนำเข้า ${remaining} รูปแรก (จำกัดสูงสุด ${MAX_PHOTOS} รูป)`);
    }

    const compressedList = [];
    for (let i = 0; i < slice.length; i++) {
      try {
        const rawUrl = await compressImageFileToDataUrl(slice[i]);
        const url = await maybeWatermarkIncidentPhoto(rawUrl, false);
        compressedList.push({ dataUrl: url, caption: '' });
      } catch (_e) {}
    }
    const count = await addPhotoDataUrls(compressedList);
    if (count > 0) {
      notify(`📷 แนบรูปภาพเพิ่ม ${count} รูป (รวม ${state.photos.length}/${MAX_PHOTOS} รูป)`);
    }
  }

  function movePhotoSlot(index, delta) {
    const next = index + delta;
    if (index < 0 || index >= state.photos.length || next < 0 || next >= state.photos.length) return;
    const copy = state.photos.slice();
    const tmp = copy[index];
    copy[index] = copy[next];
    copy[next] = tmp;
    state.photos = copy;
    renderPhotosSection();
    renderLivePreview();
    scheduleDraftSave();
  }

  function removePhotoSlot(index) {
    if (index < 0 || index >= state.photos.length) return;
    state.photos.splice(index, 1);
    renderPhotosSection();
    renderLivePreview();
    scheduleDraftSave();
    notify('🗑️ นำรูปภาพออกแล้ว');
  }

  function updatePhotoCaption(index, captionText) {
    if (index < 0 || index >= state.photos.length) return;
    state.photos[index].caption = String(captionText ?? '');
    renderLivePreview();
    scheduleDraftSave();
  }

  function importFromMainTabsQuick() {
    const doc = root.document;
    if (!doc) return;
    const val = (id) => String(doc.getElementById(id)?.value || '').trim();

    const t1Circuit = val('circuitSelect');
    const t1Device = val('deviceInput');
    const t1Time = val('timeInput');
    const t1PowerUp = val('powerUpTimeInput');
    const t1Reporter = val('reporterInput');
    const t1Gps = val('gpsInput');

    const t2Date = val('reportDate');
    const t2Shift = val('shift');
    const t2JobNo = val('jobNo');
    const t2Issue = val('issueType');
    const t2Area = val('area');
    const t2Address = val('address');
    const t2Gps = val('gps');

    const hasT1 = Boolean(t1Circuit || t1Device || t1Gps);
    const hasT2 = Boolean(t2Issue || t2Area || t2Address || t2Gps);
    if (!hasT1 && !hasT2) {
      notify('ℹ️ ยังไม่มีข้อมูลที่กรอกค้างไว้ในหน้า TR/TL หรือหน้ารับแจ้ง');
      return;
    }

    if (t2Date) {
      state.form.workDate = convertSlashThaiDateToShort(t2Date) || state.form.workDate;
    }
    if (t2Shift === '1') state.form.workTimeRange = '00:30น.-08.30น.';
    else if (t2Shift === '2') state.form.workTimeRange = '08:30น.-16.30น.';
    else if (t2Shift === '3') state.form.workTimeRange = '16:30น.-00.30น.';

    const causeParts = [];
    if (state.form.workDate) causeParts.push(`เนื่องจากวันที่ ${state.form.workDate}`);
    if (t1Time) causeParts.push(`เวลาประมาณ ${t1Time} น.`);
    if (t1Circuit || t1Device) {
      causeParts.push(`เกิดเหตุกระแสไฟฟ้าขัดข้อง ${[t1Circuit, t1Device].filter(Boolean).join(' ')}`.trim());
    }
    if (t2Issue) causeParts.push(`รับแจ้ง${t2Issue}`);
    if (causeParts.length && !state.form.causeText.trim()) {
      state.form.causeText = causeParts.join('\n');
    }

    const locParts = [];
    if (t2Area || t2Address) locParts.push(`บริเวณ ${[t2Address, t2Area].filter(Boolean).join(' ')}`.trim());
    const bestGps = t1Gps || t2Gps;
    if (bestGps) locParts.push(`พิกัด ${bestGps}`);
    if (locParts.length && !state.form.locationText.trim()) {
      state.form.locationText = locParts.join('\n');
    }

    const actParts = ['ดำเนินการ'];
    if (t1Device) actParts.push(`-ตรวจสอบและแก้ไขอุปกรณ์ ${t1Device}`);
    if (t1PowerUp) actParts.push(`-จ่ายไฟคืนระบบเวลา ${t1PowerUp}น.`);
    if (t2JobNo) actParts.push(`เลขใบงาน ${t2JobNo}`);
    if (actParts.length > 1 && !state.form.actionText.trim()) {
      state.form.actionText = actParts.join('\n');
    }

    if (t1Reporter && !state.form.reporterName.trim()) {
      state.form.reporterName = t1Reporter;
    }

    populateInputsFromState();
    renderLivePreview();
    scheduleDraftSave();
    notify('⚡ ดึงข้อมูลเบื้องต้นเข้าใบรายงานแล้ว ปรับแก้ข้อความเพิ่มเติมได้เลย');
  }

  // ================= Nong PR Official Memo Assistant & Source Job Picker (รับแจ้ง / TR/TL) =================
  function parseJsonStorageSafe(key, fallbackVal) {
    try {
      const raw = rawStorageGet(key);
      if (!raw) return fallbackVal;
      const parsed = JSON.parse(raw);
      return parsed ?? fallbackVal;
    } catch (_e) {
      return fallbackVal;
    }
  }

  function shiftToOfficialWorkTimeRange(shiftVal) {
    const s = String(shiftVal || '').trim();
    if (s === '1') return '00:30น.-08.30น.';
    if (s === '2') return '08:30น.-16.30น.';
    if (s === '3') return '16:30น.-00.30น.';
    return '';
  }

  function inferWorkTimeRangeFromClock(clockText) {
    const m = String(clockText || '').match(/(\d{1,2})[:.](\d{2})/);
    if (!m) return '';
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23) return '';
    const mins = hh * 60 + mm;
    if (mins >= 30 && mins < 8 * 60 + 30) return '00:30น.-08.30น.';
    if (mins >= 8 * 60 + 30 && mins < 16 * 60 + 30) return '08:30น.-16.30น.';
    return '16:30น.-00.30น.';
  }

  function normalizeThaiClockToken(rawTime) {
    const s = String(rawTime || '').trim();
    if (!s) return '';
    const m = s.match(/(\d{1,2})[:.](\d{2})/);
    if (!m) return '';
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
    return `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
  }

  function replaceSpokenThaiTimesInText(rawText) {
    let s = String(rawText || '');
    if (!s) return '';
    const thaiDigitMap = { '๐': '0', '๑': '1', '๒': '2', '๓': '3', '๔': '4', '๕': '5', '๖': '6', '๗': '7', '⁸': '8', '๘': '8', '๙': '9' };
    s = s.replace(/[๐-๙]/g, (ch) => thaiDigitMap[ch] || ch);
    const wordNum = { 'หนึ่ง': 1, 'เอ็ด': 1, 'สอง': 2, 'ยี่': 2, 'สาม': 3, 'สี่': 4, 'ห้า': 5, 'หก': 6, 'เจ็ด': 7, 'แปด': 8, 'เก้า': 9, 'สิบ': 10, 'สิบเอ็ด': 11 };
    s = s.replace(/เที่ยงคืนครึ่ง/g, 'เวลา 00.30 น.');
    s = s.replace(/เที่ยงคืน/g, 'เวลา 00.00 น.');
    s = s.replace(/เที่ยงครึ่ง/g, 'เวลา 12.30 น.');
    s = s.replace(/ตี\s*(หนึ่ง|สอง|สาม|สี่|ห้า|[1-5])(\s*ครึ่ง)?/g, (_all, hTok, half) => {
      const h = wordNum[hTok] || parseInt(hTok, 10) || 1;
      return `เวลา ${String(h).padStart(2, '0')}.${half ? '30' : '00'} น.`;
    });
    s = s.replace(/บ่าย\s*(หนึ่ง|สอง|สาม|สี่|[1-4])\s*(?:โมง)?(\s*ครึ่ง)?/g, (_all, hTok, half) => {
      const h = (wordNum[hTok] || parseInt(hTok, 10) || 1) + 12;
      return `เวลา ${String(h).padStart(2, '0')}.${half ? '30' : '00'} น.`;
    });
    s = s.replace(/บ่ายโมง(\s*ครึ่ง)?/g, (_all, half) => `เวลา 13.${half ? '30' : '00'} น.`);
    s = s.replace(/(หนึ่ง|สอง|สาม|สี่|ห้า|[1-5])\s*ทุ่ม(\s*ครึ่ง)?/g, (_all, hTok, half) => {
      const h = (wordNum[hTok] || parseInt(hTok, 10) || 1) + 18;
      return `เวลา ${String(h).padStart(2, '0')}.${half ? '30' : '00'} น.`;
    });
    s = s.replace(/ทุ่มครึ่ง/g, 'เวลา 19.30 น.');
    s = s.replace(/(หก|เจ็ด|แปด|เก้า|สิบ|สิบเอ็ด|[6-9]|10|11)\s*โมง(?:เช้า)?(\s*ครึ่ง)?/g, (_all, hTok, half) => {
      const h = wordNum[hTok] || parseInt(hTok, 10) || 8;
      return `เวลา ${String(h).padStart(2, '0')}.${half ? '30' : '00'} น.`;
    });
    return s;
  }

  function formalizePeaOfficialProseText(rawText) {
    let s = replaceSpokenThaiTimesInText(rawText);
    if (!s.trim()) return '';
    const replacements = [
      [/ไฟดับเป็นวงกว้าง|ไฟดับทั้งหมู่บ้าน|ไฟดับเป็นบริเวณกว้าง/g, 'กระแสไฟฟ้าขัดข้องเป็นบริเวณกว้าง'],
      [/ไฟดับบ้านเดียว|ไฟดับรายเดียว/g, 'กระแสไฟฟ้าขัดข้องเฉพาะราย'],
      [/แก้ไฟดับ/g, 'แก้ไขกระแสไฟฟ้าขัดข้อง'],
      [/ไฟดับ/g, 'กระแสไฟฟ้าขัดข้อง'],
      [/ไฟตก/g, 'แรงดันไฟฟ้าตกต่ำกว่าเกณฑ์'],
      [/ไฟกระพริบ/g, 'กระแสไฟฟ้ากระพริบผิดปกติ'],
      [/หม้อแปลงระเบิด|หม้อแปลงพัง|หม้อแปลงเสีย/g, 'หม้อแปลงไฟฟ้าชำรุดไม่สามารถจ่ายกระแสไฟฟ้าได้'],
      [/(?:สับ)?เปลี่ยนหม้อแปลง(?:ไฟฟ้า)?/g, 'สับเปลี่ยนหม้อแปลงไฟฟ้า'],
      [/(?:สับ)?เปลี่ยนมิเตอร์(?:ไฟฟ้า)?/g, 'สับเปลี่ยนมิเตอร์ไฟฟ้า'],
      [/มิเตอร์ไหม้|มิเตอร์พัง|มิเตอร์เสีย/g, 'มิเตอร์ไฟฟ้าชำรุด'],
      [/(?:สับ)?เปลี่ยนฟิวส์(?:แรงสูง)?|ใส่ฟิวส์ใหม่|ใส่ฟิวส์(?:แรงสูง)?/g, 'สับเปลี่ยนฟิวส์แรงสูง'],
      [/ฟิวส์(?:แรงสูง)?ขาด|ดรอปเอาท์ตก|ดรอปเอาต์ตก/g, 'ฟิวส์แรงสูงขาด'],
      [/กิ่งไม้พาดสาย|ต้นไม้พาดสาย|ไม้พาดสาย/g, 'กิ่งไม้แตะพาดแนวสายจำหน่าย'],
      [/ต้นไม้ล้มทับสาย/g, 'ต้นไม้ล้มทับแนวสายจำหน่าย'],
      [/ตัดรอนกิ่งไม้พ้นแนวสายจำหน่าย|ตัดกิ่งไม้|เคลียร์กิ่งไม้/g, 'ตัดรอนกิ่งไม้พ้นแนวสายจำหน่าย'],
      [/สายไฟขาด|สายขาด/g, 'สายจำหน่ายขาด'],
      [/ต่อสายใหม่|ต่อสายไฟ/g, 'เชื่อมต่อและซ่อมแซมสายจำหน่าย'],
      [/เบรกเกอร์ทริป|เบรกเกอร์ตัด|รีโคลสเซอร์ตัด/g, 'อุปกรณ์ป้องกันทำงานตัดวงจร'],
      [/ออนไฟคืน|ออนไฟ|จ่ายไฟแล้ว|จ่ายไฟเข้า|จ่ายไฟคืนแล้ว/g, 'จ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบ'],
      [/จ่ายไฟคืนระบบ/g, 'จ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบ'],
      [/เช็คหน้างาน|เช็กหน้างาน|เข้าเช็ค|เข้าเช็ก/g, 'เข้าตรวจสอบหน้างาน'],
      [/\bkva\b/gi, 'kVA'],
      [/\bkv\b/gi, 'kV'],
      [/\bkw\b/gi, 'kW'],
      [/\bkwh\b/gi, 'kWh']
    ];
    for (let i = 0; i < replacements.length; i++) {
      s = s.replace(replacements[i][0], replacements[i][1]);
    }
    // Standardize Thai clock notation XX:YY น. -> XX.YY น. (preserving GPS decimals & shift ranges)
    s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\s*น\.?/g, (_m, hh, mm) => `${String(hh).padStart(2, '0')}.${mm} น.`);
    s = s.replace(/เวลา(ประมาณ)?\s*([01]?\d|2[0-3])[.:]([0-5]\d)(?!\s*น\.)/g, (_m, approx, hh, mm) => {
      return `เวลา${approx || ''} ${String(hh).padStart(2, '0')}.${mm} น.`;
    });
    s = s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }

  function formatMaterialsSummaryShort(materialsUsed) {
    if (!materialsUsed) return '';
    if (typeof materialsUsed === 'string') return materialsUsed.trim();
    if (!Array.isArray(materialsUsed)) return '';
    return materialsUsed
      .map((m) => {
        if (!m) return '';
        if (typeof m === 'string') return m.trim();
        const name = String(m.name || m.itemName || m.title || m.code || '').trim();
        const qty = m.qty ?? m.quantity ?? m.amount ?? '';
        const unit = String(m.unit || '').trim();
        if (!name) return '';
        return qty ? `${name} ${qty}${unit ? ' ' + unit : ''}` : name;
      })
      .filter(Boolean)
      .join(', ');
  }

  function extractThaiShortDateFromTimestampOrText(rawStr) {
    const s = String(rawStr || '').trim();
    if (!s) return '';
    const mShort = s.match(/(\d{1,2})\s*(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s*(\d{2,4})/);
    if (mShort) {
      let yr = parseInt(mShort[3], 10);
      if (yr < 100) yr += 2500;
      else if (yr < 2400) yr += 543;
      return `${parseInt(mShort[1], 10)} ${mShort[2]}${yr}`;
    }
    const fullMonths = [
      ['มกราคม', 'ม.ค.'], ['กุมภาพันธ์', 'ก.พ.'], ['มีนาคม', 'มี.ค.'], ['เมษายน', 'เม.ย.'],
      ['พฤษภาคม', 'พ.ค.'], ['มิถุนายน', 'มิ.ย.'], ['กรกฎาคม', 'ก.ค.'], ['สิงหาคม', 'ส.ค.'],
      ['กันยายน', 'ก.ย.'], ['ตุลาคม', 'ต.ค.'], ['พฤศจิกายน', 'พ.ย.'], ['ธันวาคม', 'ธ.ค.']
    ];
    for (let i = 0; i < fullMonths.length; i++) {
      const [fullName, abbr] = fullMonths[i];
      const re = new RegExp(`(\\d{1,2})\\s*${fullName}\\s*(\\d{2,4})?`);
      const mf = s.match(re);
      if (mf) {
        let yr = mf[2] ? parseInt(mf[2], 10) : new Date().getFullYear() + 543;
        if (yr < 100) yr += 2500;
        else if (yr < 2400) yr += 543;
        return `${parseInt(mf[1], 10)} ${abbr}${yr}`;
      }
    }
    const isoMatch = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      return convertIsoDateToThaiShort(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`);
    }
    const slashMatch = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (slashMatch) {
      return convertSlashThaiDateToShort(`${slashMatch[1]}/${slashMatch[2]}/${slashMatch[3]}`);
    }
    return '';
  }

  function listBranchSourceJobs(opts = {}) {
    const activeBranch = getActiveOfficeBranch();
    const explicitAdminBranch = isAdminUser()
      ? normalizeOfficeBranchName(rawStorageGet('elec_app_current_group'))
      : '';
    const includeAllBranches = Boolean(opts.includeAllBranches) || (isAdminUser() && !explicitAdminBranch);
    const targetBranch = normalizeOfficeBranchName(opts.branch) || explicitAdminBranch || activeBranch;

    const closedReg = parseJsonStorageSafe('elec_closed_jobs_registry', {});
    const deletedReg = parseJsonStorageSafe('elec_deleted_jobs_registry', {});

    const rawOutagesPrimary = parseJsonStorageSafe('elecReportsComplete_all', null);
    const rawOutages = Array.isArray(rawOutagesPrimary) && rawOutagesPrimary.length > 0
      ? rawOutagesPrimary
      : parseJsonStorageSafe('outage_logs', []);

    const rawFaultsPrimary = parseJsonStorageSafe('fault_reports_all', null);
    const rawFaults = Array.isArray(rawFaultsPrimary) && rawFaultsPrimary.length > 0
      ? rawFaultsPrimary
      : parseJsonStorageSafe('electricity_logs', parseJsonStorageSafe('fault_logs', []));

    const matchesBranch = (rawOwnerGroup) => {
      if (includeAllBranches) return true;
      const g = normalizeOfficeBranchName(rawOwnerGroup);
      if (!g || !targetBranch) return true;
      return g === targetBranch;
    };

    const items = [];
    const seenKeys = new Set();

    // 0) Active DOM form drafts in Tab 1 & Tab 2 (if user typed something without saving yet)
    const doc = root.document;
    if (doc && opts.includeDrafts !== false) {
      const val = (id) => String(doc.getElementById(id)?.value || '').trim();
      const t1Circuit = val('circuitSelect');
      const t1Device = val('deviceInput');
      const t1Time = val('timeInput');
      const t1PowerUp = val('powerUpTimeInput');
      const t1PowerUpDev = val('powerUpToDeviceInput');
      const t1DiscDev = val('disconnectDeviceInput');
      const t1Cause = val('causeSelect');
      const t1Phase = val('phaseSelect');
      const t1Weather = val('weatherSelect');
      const t1Tambon = val('tambonSelect');
      const t1Zone = val('zoneInput');
      const t1Dist = val('distanceInput');
      const t1Reporter = val('reporterInput');
      const t1Gps = val('gpsInput');
      if (t1Circuit || t1Device || t1Gps || t1Reporter) {
        items.push({
          uid: 'draft:tab1',
          jobType: 'fault',
          isDraft: true,
          sourceBadge: '📝 ฟอร์ม TR/TL ที่พิมพ์ค้าง',
          sourceLabel: `ฟอร์ม TR/TL ที่พิมพ์ค้าง${t1Circuit ? ' วงจร ' + t1Circuit : ''}`,
          ownerGroup: targetBranch,
          sortMs: Date.now() + 2000,
          reportDate: formatThaiShortDate(new Date()),
          time: t1Time,
          shift: '',
          jobNo: '',
          system: val('systemSelect') || '22kV',
          circuit: t1Circuit,
          station: val('stationValue'),
          weather: t1Weather,
          cause: t1Cause,
          phase: t1Phase,
          distance: t1Dist,
          zone: t1Zone,
          tambon: t1Tambon,
          device: t1Device,
          disconnectDevice: t1DiscDev,
          powerUpToDevice: t1PowerUpDev,
          powerUpTime: t1PowerUp,
          issueType: t1Reporter,
          workerName: '',
          area: [t1Zone, t1Tambon].filter(Boolean).join(' '),
          address: '',
          gps: t1Gps,
          status: 'พิมพ์ค้างในแท็บ 1',
          realCause: '',
          actionTaken: '',
          materialsSummary: '',
          closedBy: '',
          closedAt: ''
        });
      }

      const t2Date = val('reportDate');
      const t2Shift = val('shift');
      const t2JobNo = val('jobNo');
      const t2Issue = val('issueType');
      const t2Worker = val('workerName');
      const t2Area = val('area');
      const t2Address = val('address');
      const t2Gps = val('gps');
      if (t2Issue || t2Area || t2Address || t2Gps) {
        items.push({
          uid: 'draft:tab2',
          jobType: 'outage',
          isDraft: true,
          sourceBadge: '📝 ฟอร์มรับแจ้งที่พิมพ์ค้าง',
          sourceLabel: `ฟอร์มรับแจ้งที่พิมพ์ค้าง${t2JobNo ? ' งานที่ ' + t2JobNo : ''}${t2Shift ? ' กะ ' + t2Shift : ''}`,
          ownerGroup: targetBranch,
          sortMs: Date.now() + 1000,
          reportDate: extractThaiShortDateFromTimestampOrText(t2Date) || formatThaiShortDate(new Date()),
          time: '',
          shift: t2Shift,
          jobNo: t2JobNo,
          system: '',
          circuit: '',
          station: '',
          weather: '',
          cause: '',
          phase: '',
          distance: '',
          zone: '',
          tambon: '',
          device: '',
          disconnectDevice: '',
          powerUpToDevice: '',
          powerUpTime: '',
          issueType: t2Issue,
          workerName: t2Worker,
          area: t2Area,
          address: t2Address,
          gps: t2Gps,
          status: 'พิมพ์ค้างในแท็บ 2',
          realCause: '',
          actionTaken: '',
          materialsSummary: '',
          closedBy: '',
          closedAt: ''
        });
      }
    }

    // 1) Outage reports (รับแจ้ง)
    if (Array.isArray(rawOutages)) {
      for (let i = 0; i < rawOutages.length; i++) {
        const r = rawOutages[i];
        if (!r || r.deleted) continue;
        const key = String(r.dateTimeSaved || r.timestamp || r.id || `out_${i}`).trim();
        if (!key || deletedReg[key] || seenKeys.has(`outage:${key}`)) continue;
        if (!matchesBranch(r.ownerGroup)) continue;
        seenKeys.add(`outage:${key}`);

        const tr =
          r.techReport && typeof r.techReport === 'object'
            ? r.techReport
            : closedReg[key] ||
              (r.id && closedReg[String(r.id).trim()]) ||
              (r.timestamp && closedReg[String(r.timestamp).trim()]) ||
              {};
        const shortDate =
          extractThaiShortDateFromTimestampOrText(r.reportDate) ||
          extractThaiShortDateFromTimestampOrText(key);
        const timeMatch = key.match(/(\d{1,2}[:.]\d{2})/);
        const parsedMs = Date.parse(key) || (Number(r.savedAtMs || r.updatedAtMs) || (1700000000000 - i * 1000));
        const shiftStr = String(r.shift || '').replace(/[^123]/g, '');
        const jobNoStr = String(r.jobNo || '').trim();
        const statusStr = String(tr?.status || r.status || 'รอดำเนินการ').trim();
        const matStr = String(
          tr?.materialsSummary || formatMaterialsSummaryShort(tr?.materialsUsed || tr?.materials) || ''
        ).trim();

        items.push({
          uid: `outage:${key}`,
          rawKey: key,
          jobType: 'outage',
          isDraft: false,
          sourceBadge: '📞 รับแจ้ง',
          sourceLabel: `รับแจ้ง${jobNoStr ? ' งานที่ ' + jobNoStr : ''}${shiftStr ? ' กะ ' + shiftStr : ''}${shortDate ? ' (' + shortDate + ')' : ''}`,
          ownerGroup: normalizeOfficeBranchName(r.ownerGroup) || targetBranch,
          sortMs: parsedMs,
          reportDate: shortDate,
          time: timeMatch ? normalizeThaiClockToken(timeMatch[1]) : '',
          shift: shiftStr,
          jobNo: jobNoStr,
          system: '',
          circuit: '',
          station: '',
          weather: '',
          cause: '',
          phase: '',
          distance: '',
          zone: '',
          tambon: '',
          device: '',
          disconnectDevice: '',
          powerUpToDevice: '',
          powerUpTime: '',
          issueType: String(r.issueType || '').trim(),
          workerName: String(r.workerName || '').trim(),
          area: String(r.area || '').trim(),
          address: String(r.address || '').trim(),
          gps: String(r.gps || '').trim(),
          status: statusStr,
          realCause: String(tr?.realCause || '').trim(),
          actionTaken: String(tr?.actionTaken || '').trim(),
          materialsSummary: matStr,
          closedBy: String(tr?.closedBy || '').trim(),
          closedAt: String(tr?.closedAt || '').trim()
        });
      }
    }

    // 2) Fault reports (TR/TL)
    if (Array.isArray(rawFaults)) {
      for (let i = 0; i < rawFaults.length; i++) {
        const f = rawFaults[i];
        if (!f || f.deleted) continue;
        const key = String(f.timestamp || f.dateTimeSaved || f.id || `flt_${i}`).trim();
        if (!key || deletedReg[key] || seenKeys.has(`fault:${key}`)) continue;
        if (!matchesBranch(f.ownerGroup)) continue;
        seenKeys.add(`fault:${key}`);

        const tr =
          f.techReport && typeof f.techReport === 'object'
            ? f.techReport
            : closedReg[key] ||
              (f.id && closedReg[String(f.id).trim()]) ||
              (f.dateTimeSaved && closedReg[String(f.dateTimeSaved).trim()]) ||
              {};
        const shortDate =
          extractThaiShortDateFromTimestampOrText(f.reportDate) ||
          extractThaiShortDateFromTimestampOrText(key);
        const parsedMs = Date.parse(key) || (Number(f.savedAtMs || f.updatedAtMs) || (1700000000000 - i * 1000));
        const circuitStr = String(f.circuit || '').trim();
        const causeStr = String(f.cause || '').trim();
        const timeStr = normalizeThaiClockToken(f.time) || String(f.time || '').trim();
        const inferredRange = inferWorkTimeRangeFromClock(timeStr);
        const inferredShift =
          inferredRange === '00:30น.-08.30น.' ? '1' : inferredRange === '08:30น.-16.30น.' ? '2' : inferredRange ? '3' : '';
        const statusStr = String(tr?.status || f.status || 'บันทึกเหตุ TR/TL').trim();
        const matStr = String(
          tr?.materialsSummary || formatMaterialsSummaryShort(tr?.materialsUsed || tr?.materials) || ''
        ).trim();

        items.push({
          uid: `fault:${key}`,
          rawKey: key,
          jobType: 'fault',
          isDraft: false,
          sourceBadge: '⚡ TR/TL',
          sourceLabel: `TR/TL${circuitStr ? ' วงจร ' + circuitStr : ''}${causeStr ? ' (' + causeStr + ')' : ''}${timeStr ? ' เวลา ' + timeStr + ' น.' : ''}`,
          ownerGroup: normalizeOfficeBranchName(f.ownerGroup) || targetBranch,
          sortMs: parsedMs,
          reportDate: shortDate,
          time: timeStr,
          shift: String(f.shift || inferredShift || '').trim(),
          jobNo: String(f.jobNo || '').trim(),
          system: String(f.system || '22kV').trim(),
          circuit: circuitStr,
          station: String(f.station || '').trim(),
          weather: String(f.weather || '').trim(),
          cause: causeStr,
          tl: String(f.tl || '').trim(),
          phase: String(f.phase || '').trim(),
          distance: String(f.distance || '').trim(),
          zone: String(f.zone || '').trim(),
          tambon: String(f.tambon || '').trim(),
          device: String(f.device || '').trim(),
          disconnectDevice: String(f.disconnectDevice || '').trim(),
          powerUpToDevice: String(f.powerUpToDevice || '').trim(),
          powerUpTime: normalizeThaiClockToken(f.powerUpTime) || String(f.powerUpTime || '').trim(),
          issueType: String(f.reporter || '').trim(),
          workerName: String(f.workerName || '').trim(),
          area: [f.zone, f.tambon].filter(Boolean).join(' ').trim(),
          address: '',
          gps: String(f.gps || '').trim(),
          status: statusStr,
          realCause: String(tr?.realCause || '').trim(),
          actionTaken: String(tr?.actionTaken || '').trim(),
          materialsSummary: matStr,
          closedBy: String(tr?.closedBy || '').trim(),
          closedAt: String(tr?.closedAt || '').trim()
        });
      }
    }

    const filterType = String(opts.sourceType || 'all').trim().toLowerCase();
    const filterShift = String(opts.shift || '').trim();
    const q = String(opts.query || '').trim().toLowerCase();

    const filtered = items
      .filter((it) => {
        if (filterType === 'draft') {
          if (!it.isDraft) return false;
        } else if (filterType === 'outage') {
          if (it.jobType !== 'outage' || it.isDraft) return false;
        } else if (filterType === 'fault') {
          if (it.jobType !== 'fault' || it.isDraft) return false;
        }
        if (filterShift && String(it.shift || '') !== filterShift) return false;
        if (!q) return true;
        const hay = [
          it.sourceLabel,
          it.reportDate,
          it.time,
          it.jobNo ? `งานที่ ${it.jobNo}` : '',
          it.shift ? `กะ ${it.shift}` : '',
          it.circuit,
          it.station,
          it.device,
          it.disconnectDevice,
          it.issueType,
          it.area,
          it.address,
          it.workerName,
          it.realCause,
          it.actionTaken,
          it.closedBy,
          it.gps,
          it.ownerGroup
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (a.isDraft !== b.isDraft) return a.isDraft ? -1 : 1;
        return (Number(b.sortMs || 0) || 0) - (Number(a.sortMs || 0) || 0);
      });

    const maxLimit = Number(opts.limit) > 0 ? Number(opts.limit) : 40;
    return filtered.slice(0, maxLimit);
  }

  function matchSourceJobsByCommandText(commandText, jobsPool, forcePullIntent) {
    const raw = String(commandText || '').trim();
    const pool = Array.isArray(jobsPool) ? jobsPool : listBranchSourceJobs({ limit: 80 });
    if (!pool.length) return [];

    const hasPullVerb =
      Boolean(forcePullIntent) ||
      /(?:ดึง|นำข้อมูล|เอางาน|เอาข้อมูล|รวมงาน|ผสานงาน|จากรายการ|จากรับแจ้ง|จากหน้า\s*tr|จาก\s*tr|จาก\s*tl|งานรับแจ้ง)/i.test(raw);
    if (!hasPullVerb) return [];

    const wantsDraft = /ฟอร์มค้าง|พิมพ์ค้าง|ที่กรอกค้าง/.test(raw);
    const wantsFault = /\btr\b|\btl\b|tr\/tl|สายส่ง|หม้อแปลง|ฟอลต์|fault|วงจร/i.test(raw) && !/รับแจ้ง/.test(raw);
    const wantsOutage = /รับแจ้ง/.test(raw) && !/\btr\b|\btl\b|tr\/tl/i.test(raw);

    let candidates = pool.filter((j) => {
      if (wantsDraft) return j.isDraft;
      if (wantsFault) return j.jobType === 'fault' && !j.isDraft;
      if (wantsOutage) return j.jobType === 'outage' && !j.isDraft;
      return !j.isDraft;
    });
    if (!candidates.length) candidates = pool.slice();

    const shiftMatch = raw.match(/กะ(?:ที่)?\s*([123])/);
    if (shiftMatch) {
      const byShift = candidates.filter((j) => String(j.shift || '') === shiftMatch[1]);
      if (byShift.length > 0) candidates = byShift;
    }

    const dateInCmd = extractThaiShortDateFromTimestampOrText(raw);
    if (dateInCmd) {
      const byDate = candidates.filter((j) => j.reportDate === dateInCmd);
      if (byDate.length > 0) candidates = byDate;
    }

    // Match explicit job numbers e.g. "งานที่ 1 และ 2" or "เลขงาน 3"
    const jobNos = [];
    const jobNoRegex = /(?:งาน(?:รับแจ้ง)?(?:เลข)?ที่|ใบงาน(?:เลข)?ที่|เลขงาน)\s*(\d{1,6})(?:\s*(?:,|และ|กับ|ถึง)\s*(\d{1,6}))?/g;
    let jm;
    while ((jm = jobNoRegex.exec(raw)) !== null) {
      if (jm[1]) jobNos.push(String(parseInt(jm[1], 10)));
      if (jm[2]) jobNos.push(String(parseInt(jm[2], 10)));
    }
    if (jobNos.length > 0) {
      const byJobNo = candidates.filter((j) => jobNos.includes(String(j.jobNo || '').trim()));
      if (byJobNo.length > 0) return byJobNo;
    }

    // Match explicit circuit / feeder / device token e.g. BNH03, BNF10, F1
    const cktMatch = raw.match(/(?:วงจร|ฟีดเดอร์|feeder)\s*([A-Za-z0-9\-_]{2,16})/i) ||
      raw.match(/\b([A-Z]{2,5}\d{1,3}[A-Z0-9\-]*)\b/);
    if (cktMatch && cktMatch[1]) {
      const needle = cktMatch[1].toLowerCase();
      const byCkt = candidates.filter(
        (j) =>
          String(j.circuit || '').toLowerCase().includes(needle) ||
          String(j.device || '').toLowerCase().includes(needle) ||
          String(j.disconnectDevice || '').toLowerCase().includes(needle)
      );
      if (byCkt.length > 0) return [byCkt[0]];
    }

    // Match "ทั้งหมดในกะ" / "ทุกงาน"
    if (/ทุกงาน|ทั้งหมด/.test(raw) && (shiftMatch || dateInCmd || wantsOutage || wantsFault)) {
      return candidates.slice(0, 5);
    }

    // Match meaningful place/symptom keywords remaining in command
    const strippedTokens = raw
      .replace(/(?:ให้น้อง\s*pr|น้องพีอา|น้อง\s*pr|ช่วย|ดึงข้อมูล|ดึงงาน|ดึง|จากรายการ|รับแจ้ง|tr\/tl|tr|tl|มาลงตาราง|ลงตาราง|ร่าง|ตรวจทาน|เกลา|ภาษาราชการ|ข้อความราชการ|ตามสั่ง|ให้ด้วย|หน่อย|ครับ|ค่ะ|นะ)/gi, ' ')
      .split(/[\s,]+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 3 && !/^กะ\d?$/.test(t));

    if (strippedTokens.length > 0) {
      const scored = candidates
        .map((j) => {
          const hay = [j.area, j.address, j.issueType, j.circuit, j.device, j.realCause, j.actionTaken, j.workerName]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          let hits = 0;
          strippedTokens.forEach((tok) => {
            if (hay.includes(tok)) hits++;
          });
          return { job: j, hits };
        })
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits);
      if (scored.length > 0) return [scored[0].job];
    }

    // Fallback to latest matching record when user asks "ดึงงานล่าสุด" or "ดึงงานรับแจ้ง / ดึง TR/TL"
    return candidates.length > 0 ? [candidates[0]] : [];
  }

  function buildSingleJobOfficialBlocks(job, fallbackWorkDate) {
    const j = job || {};
    const workDate = j.reportDate || fallbackWorkDate || formatThaiShortDate(new Date());
    const workTimeRange =
      shiftToOfficialWorkTimeRange(j.shift) ||
      inferWorkTimeRangeFromClock(j.time) ||
      '';

    const causeLines = [];
    if (j.jobType === 'fault') {
      causeLines.push(`เนื่องจากวันที่ ${workDate}`);
      if (j.time) causeLines.push(`เวลาประมาณ ${normalizeThaiClockToken(j.time) || j.time} น.`);
      const sysPart = j.system ? `ระบบ ${j.system}` : '';
      const cktPart = j.circuit ? `วงจร ${j.circuit}` : '';
      const stPart = j.station ? `สถานีไฟฟ้า${j.station.replace(/^สถานีไฟฟ้า/, '')}` : '';
      const devPart = j.device ? `อุปกรณ์ ${j.device}` : '';
      const causeLabel = j.cause ? `(${j.cause}${j.phase ? ' เฟส ' + j.phase : ''})` : (j.phase ? `(เฟส ${j.phase})` : '');
      const headerEvent = ['เกิดเหตุกระแสไฟฟ้าขัดข้อง', sysPart, cktPart, stPart, devPart, causeLabel]
        .filter(Boolean)
        .join(' ')
        .trim();
      causeLines.push(formalizePeaOfficialProseText(headerEvent));
      if (j.weather && j.weather !== 'ปกติ') {
        causeLines.push(`สภาพอากาศ${j.weather}`);
      }
      if (j.realCause) {
        causeLines.push(`ตรวจสอบพบสาเหตุเกิดจาก${formalizePeaOfficialProseText(j.realCause)}`);
      } else if (j.issueType) {
        causeLines.push(formalizePeaOfficialProseText(j.issueType));
      }
    } else {
      causeLines.push(`เนื่องจากวันที่ ${workDate}`);
      if (j.time) causeLines.push(`เวลาประมาณ ${normalizeThaiClockToken(j.time) || j.time} น.`);
      const rawIssue = formalizePeaOfficialProseText(j.issueType || 'กระแสไฟฟ้าขัดข้อง');
      const leadIssue = /^รับแจ้ง/.test(rawIssue) ? rawIssue : `รับแจ้ง${rawIssue}`;
      causeLines.push(leadIssue);
      if (j.realCause) {
        causeLines.push(`ตรวจสอบพบ${formalizePeaOfficialProseText(j.realCause)}`);
      }
    }

    const locLines = [];
    const placeParts = [j.address, j.area, j.zone, j.tambon ? (j.tambon.startsWith('ต.') || j.tambon.startsWith('ตำบล') ? j.tambon : `ต.${j.tambon}`) : '']
      .map((x) => String(x || '').trim())
      .filter(Boolean);
    if (placeParts.length > 0) {
      const joinedPlace = placeParts.join(' ').replace(/^บริเวณ\s*/, '').trim();
      locLines.push(`บริเวณ ${joinedPlace}`);
    } else if (j.circuit || j.device) {
      locLines.push(`บริเวณ แนวสายจำหน่าย${j.circuit ? ' วงจร ' + j.circuit : ''}${j.device ? ' ช่วงอุปกรณ์ ' + j.device : ''}${j.distance ? ' ระยะทางประมาณ ' + j.distance + ' กม.' : ''}`);
    }
    const coord = extractCoordinatesFromText(j.gps || `${j.address || ''} ${j.area || ''}`);
    if (coord) {
      locLines.push(`พิกัด ${Number(coord.lat).toFixed(6)}, ${Number(coord.lon).toFixed(6)}`);
    } else if (j.gps && /^https?:\/\//i.test(j.gps.trim())) {
      locLines.push(j.gps.trim());
    }

    const actBullets = [];
    if (j.disconnectDevice) {
      actBullets.push(`-ปลดอุปกรณ์ตัดตอน ${j.disconnectDevice} เพื่อจำกัดขอบเขตพื้นที่กระแสไฟฟ้าขัดข้อง`);
    }
    if (j.powerUpToDevice) {
      actBullets.push(`-สับจ่ายกระแสไฟฟ้าประคองระบบถึงอุปกรณ์ ${j.powerUpToDevice}`);
    }
    if (j.actionTaken) {
      const splitSteps = String(j.actionTaken)
        .split(/\r?\n|[;]+/)
        .map((x) => formalizePeaOfficialProseText(x.replace(/^[\-•\d.)\s]+/, '')))
        .filter(Boolean);
      splitSteps.forEach((st) => actBullets.push(`-${st}`));
    } else if (j.jobType === 'fault') {
      actBullets.push(`-เข้าตรวจสอบแนวสายจำหน่ายและแก้ไขจุดชำรุด${j.device ? ' บริเวณอุปกรณ์ ' + j.device : ''}`);
    } else {
      actBullets.push(`-เข้าตรวจสอบและดำเนินการแก้ไขกระแสไฟฟ้าขัดข้องให้กลับสู่สภาวะปกติ`);
    }
    if (j.materialsSummary) {
      actBullets.push(`-เบิกใช้อุปกรณ์/พัสดุ: ${formalizePeaOfficialProseText(j.materialsSummary)}`);
    }
    const restoreClock =
      normalizeThaiClockToken(j.powerUpTime) ||
      normalizeThaiClockToken(extractThaiClockFromFreeText(j.closedAt)) ||
      '';
    const alreadyHasRestore = actBullets.some((b) => /จ่ายกระแสไฟฟ้าคืน|จ่ายไฟคืน/.test(b));
    if (restoreClock && !alreadyHasRestore) {
      actBullets.push(`-จ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบเวลา ${restoreClock} น.`);
    }

    let jobRefLine = '';
    if (j.jobNo) {
      jobRefLine = j.shift ? `เลขใบงาน ${j.jobNo} (กะ ${j.shift})` : `เลขใบงาน ${j.jobNo}`;
    }

    const reporterCandidate = String(j.closedBy || j.workerName || '').trim();

    return {
      workDate,
      workTimeRange,
      causeBlock: causeLines.filter(Boolean).join('\n'),
      locationBlock: dedupeLocationCoordLines(locLines.filter(Boolean).join('\n')),
      actionBullets: actBullets,
      jobRefLine,
      reporterCandidate
    };
  }

  function extractThaiClockFromFreeText(rawStr) {
    const m = String(rawStr || '').match(/([01]?\d|2[0-3])[:.](\d{2})/);
    return m ? `${String(m[1]).padStart(2, '0')}.${m[2]}` : '';
  }

  function mergeDistinctLines(existingText, incomingLines) {
    const base = String(existingText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const seen = new Set(base.map((l) => l.toLowerCase()));
    (Array.isArray(incomingLines) ? incomingLines : [incomingLines]).forEach((rawLine) => {
      String(rawLine || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((line) => {
          const key = line.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            base.push(line);
          }
        });
    });
    return base.join('\n');
  }

  function convertSourceJobsToOfficialMemoFields(jobs, baseForm, options = {}) {
    const list = Array.isArray(jobs) ? jobs.filter(Boolean) : [];
    const cur = normalizeFormPayload(baseForm || state.form);
    const mergeWithExisting = Boolean(options.mergeWithExisting);
    if (list.length === 0) {
      return { ...cur };
    }

    const blocks = list.map((j) => buildSingleJobOfficialBlocks(j, cur.workDate));
    const first = blocks[0];
    const nextWorkDate = first.workDate || cur.workDate;
    const nextWorkTime = first.workTimeRange || cur.workTimeRange;

    let nextCause = '';
    let nextLocation = '';
    let nextAction = '';

    if (blocks.length === 1 && !mergeWithExisting) {
      nextCause = first.causeBlock;
      nextLocation = first.locationBlock;
      const actLines = ['ดำเนินการ', ...first.actionBullets];
      if (first.jobRefLine) actLines.push(first.jobRefLine);
      nextAction = actLines.join('\n');
    } else {
      const seedCause = mergeWithExisting ? cur.causeText : '';
      const seedLocation = mergeWithExisting ? cur.locationText : '';
      const seedActionLines = mergeWithExisting && cur.actionText.trim()
        ? cur.actionText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        : ['ดำเนินการ'];
      if (seedActionLines[0] !== 'ดำเนินการ') {
        seedActionLines.unshift('ดำเนินการ');
      }

      const causeChunks = [];
      if (seedCause.trim()) causeChunks.push(seedCause.trim());
      blocks.forEach((b, idx) => {
        const prefix = (blocks.length > 1 || seedCause.trim()) ? `(${idx + 1 + (seedCause.trim() ? 1 : 0)}) ` : '';
        causeChunks.push(prefix + b.causeBlock);
      });
      nextCause = causeChunks.join('\n');

      nextLocation = dedupeLocationCoordLines(
        mergeDistinctLines(seedLocation, blocks.map((b) => b.locationBlock))
      );

      const jobRefs = [];
      const bulletLines = [];
      seedActionLines.slice(1).forEach((line) => {
        if (/^เลขใบงาน/.test(line)) jobRefs.push(line);
        else bulletLines.push(line.startsWith('-') ? line : `-${line}`);
      });
      blocks.forEach((b) => {
        b.actionBullets.forEach((bl) => bulletLines.push(bl));
        if (b.jobRefLine) jobRefs.push(b.jobRefLine);
      });
      nextAction = mergeDistinctLines('ดำเนินการ', [...bulletLines, ...jobRefs]);
    }

    const nextReporter =
      cur.reporterName.trim() ||
      blocks.map((b) => b.reporterCandidate).find(Boolean) ||
      getCurrentUsernameDisplay() ||
      '';

    return normalizeFormPayload({
      ...cur,
      workDate: nextWorkDate,
      workTimeRange: nextWorkTime,
      causeText: nextCause,
      locationText: nextLocation,
      actionText: nextAction,
      reporterName: nextReporter
    });
  }

  function evaluateOfficialMemoCompleteness(formObj) {
    const f = normalizeFormPayload(formObj || state.form);
    const missingWarnings = [];
    if (!String(f.workDate || '').trim()) {
      missingWarnings.push('ยังไม่ได้ระบุ "วันที่ปฏิบัติงาน"');
    }
    if (!String(f.workTimeRange || '').trim()) {
      missingWarnings.push('ยังไม่ได้ระบุ "ช่วงเวลาที่ปฏิบัติงาน" (กะ 1 / กะ 2 / กะ 3)');
    }
    if (!String(f.causeText || '').trim()) {
      missingWarnings.push('ช่องที่ 1 (สาเหตุ) ยังว่างอยู่');
    } else if (!/เวลา/.test(f.causeText)) {
      missingWarnings.push('ช่องสาเหตุยังไม่ได้ระบุเวลาเกิดเหตุ/เวลารับแจ้งโดยประมาณ');
    }
    if (!String(f.locationText || '').trim()) {
      missingWarnings.push('ช่องที่ 2 (สถานที่เกิดเหตุ) ยังว่างอยู่');
    } else if (!extractCoordinatesFromText(f.locationText)) {
      missingWarnings.push('ช่องสถานที่เกิดเหตุยังไม่มีพิกัด GPS (กดปุ่ม "📍 พิกัดปัจจุบัน" หรือวางพิกัดเพิ่มได้)');
    }
    if (!String(f.actionText || '').trim()) {
      missingWarnings.push('ช่องที่ 3 (การแก้ไข) ยังว่างอยู่');
    } else {
      if (!/จ่ายกระแสไฟฟ้าคืน|จ่ายไฟคืน/.test(f.actionText)) {
        missingWarnings.push('ช่องการแก้ไขยังไม่ได้ระบุเวลาจ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบ');
      }
      if (!/เลขใบงาน/.test(f.actionText)) {
        missingWarnings.push('ช่องการแก้ไขยังไม่ได้ระบุเลขใบงานอ้างอิง (ถ้ามี)');
      }
    }
    if (!String(f.reporterName || '').trim()) {
      missingWarnings.push('ยังไม่ได้ระบุ "ชื่อผู้รายงาน" ใต้ช่องลายเซ็น');
    }
    return missingWarnings;
  }

  function parseDictationIntoOfficialMemoFields(dictationText, baseForm) {
    const cur = normalizeFormPayload(baseForm || state.form);
    const raw = replaceSpokenThaiTimesInText(String(dictationText || '').trim());
    if (!raw) return { fields: cur, reviewNotes: [] };

    const reviewNotes = [];
    let workDate = cur.workDate;
    const extractedDate = extractThaiShortDateFromTimestampOrText(raw);
    if (extractedDate) {
      workDate = extractedDate;
      reviewNotes.push(`ตั้งวันที่ปฏิบัติงานเป็น "${workDate}" ตามคำบอก`);
    }

    let workTimeRange = cur.workTimeRange;
    const shiftM = raw.match(/กะ(?:ที่)?\s*([123])/);
    const explicitRangeM = raw.match(/([01]?\d|2[0-3])[.:]([0-5]\d)\s*(?:น\.?)?\s*(?:-|ถึง)\s*([01]?\d|2[0-3])[.:]([0-5]\d)/);
    if (explicitRangeM) {
      const sClock = `${String(explicitRangeM[1]).padStart(2, '0')}:${explicitRangeM[2]}น.`;
      const eClock = `${String(explicitRangeM[3]).padStart(2, '0')}.${explicitRangeM[4]}น.`;
      workTimeRange = `${sClock}-${eClock}`;
      reviewNotes.push(`ตั้งช่วงเวลาปฏิบัติงานเป็น "${workTimeRange}"`);
    } else if (shiftM) {
      workTimeRange = shiftToOfficialWorkTimeRange(shiftM[1]);
      reviewNotes.push(`แปลงกะ ${shiftM[1]} เป็นช่วงเวลา "${workTimeRange}"`);
    }

    // Reporter extraction
    let reporterName = cur.reporterName;
    const repMatch = raw.match(/(?:ผู้รายงาน(?:คือ)?|ลงชื่อ|รายงานโดย)\s*((?:นาย|นางสาว|นาง|น\.ส\.|ว่าที่\s*ร\.ต\.)?[ก-๙A-Za-z]+\s+[ก-๙A-Za-z]+)/);
    if (repMatch && repMatch[1]) {
      reporterName = repMatch[1].trim();
      reviewNotes.push(`ระบุชื่อผู้รายงาน "${reporterName}"`);
    }

    // Job number extraction
    const jobNoMatch = raw.match(/(?:เลขใบงาน|เลขที่ใบงาน|ใบงานเลขที่|ใบงาน)\s*([A-Za-z0-9\-/]{1,24})/);
    const extractedJobNo = jobNoMatch ? jobNoMatch[1].trim() : '';

    // Coordinate extraction
    const coord = extractCoordinatesFromText(raw);

    // Strip extracted trailing metadata before splitting into Cause / Location / Action
    let working = raw;
    if (repMatch) working = working.replace(repMatch[0], ' ');
    if (jobNoMatch) working = working.replace(jobNoMatch[0], ' ');
    if (coord) {
      working = working.replace(/(?:พิกัด\s*)?-?\d{1,2}\.\d{3,}\s*,\s*\d{2,3}\.\d{3,}/g, ' ');
    }

    // Extract restoration time ("จ่ายไฟคืนเวลา 04.15 น." / "จ่ายกระแสไฟฟ้าคืนเวลา 19.55 น.")
    let restoreTimeStr = '';
    const restoreMatch = working.match(/(?:จ่ายกระแสไฟฟ้าคืน(?:เข้าสู่ระบบ)?|จ่ายไฟคืน(?:ระบบ)?|ออนไฟ(?:คืน)?|จ่ายไฟแล้ว)\s*(?:เมื่อเวลา|เวลา)?\s*([01]?\d|2[0-3])[.:]([0-5]\d)\s*(?:น\.?)?/);
    if (restoreMatch) {
      restoreTimeStr = `${String(restoreMatch[1]).padStart(2, '0')}.${restoreMatch[2]}`;
      working = working.replace(restoreMatch[0], ' ');
    }

    // Extract incident clock (first remaining clock in dictation)
    let incidentClock = '';
    const clockMatch = working.match(/(?:เวลา(?:ประมาณ)?\s*)?([01]?\d|2[0-3])[.:]([0-5]\d)\s*(?:น\.?)?/);
    if (clockMatch) {
      incidentClock = `${String(clockMatch[1]).padStart(2, '0')}.${clockMatch[2]}`;
      if (!workTimeRange) {
        workTimeRange = inferWorkTimeRangeFromClock(incidentClock) || workTimeRange;
      }
    }

    // Extract location phrase
    let locationMain = '';
    const locRegex = /(?:สถานที่(?:เกิดเหตุ)?(?:คือ)?|บริเวณ|ที่เกิดเหตุ|หน้าหมู่บ้าน|หมู่บ้าน|ปากซอย|ซอย|ชุมชน|ตลาด|แยก|ถนน|ตำบล|ต\.)\s*([^\n,;]+?)(?=\s+(?:ดำเนินการ|ได้ดำเนินการ|การแก้ไข|เข้าแก้ไข|แก้ไขโดย|เปลี่ยนหม้อแปลง|สับเปลี่ยน|ปลดสวิตช์|ตัดกิ่งไม้|ตัดรอน|ต่อสาย|หม้อแปลง|ฟิวส์|สาเหตุ|รับแจ้ง|เกิดเหตุ|ไฟดับ|กระแสไฟฟ้าขัดข้อง)|$)/;
    const locMatch = working.match(locRegex);
    if (locMatch) {
      const fullLocPhrase = locMatch[0].replace(/^(?:สถานที่(?:เกิดเหตุ)?(?:คือ)?|ที่เกิดเหตุ)\s*/, '').trim();
      locationMain = /^บริเวณ/.test(fullLocPhrase) ? fullLocPhrase : `บริเวณ ${fullLocPhrase}`;
      working = working.replace(locMatch[0], ' ');
    }

    // Split remaining text into Cause vs Action clauses
    const clauses = working
      .split(/[\r\n]+|(?:\s+(?=ดำเนินการ|ได้ดำเนินการ|การแก้ไข|แก้ไขโดย|เข้าตรวจสอบ|ปลดสวิตช์|ปลดฟิวส์|ขอหม้อแปลง|ตั้งหม้อแปลง|สับเปลี่ยน|เปลี่ยนหม้อแปลง|เปลี่ยนฟิวส์|เปลี่ยนมิเตอร์|ตัดกิ่งไม้|ตัดรอน|ต่อสาย))/)
      .map((c) => c.trim())
      .filter(Boolean);

    const actionVerbRe = /^(?:ดำเนินการ|ได้ดำเนินการ|การแก้ไข|แก้ไขโดย|เข้าตรวจสอบ|ตรวจสอบและ|ปลด|สับ|ขอหม้อแปลง|ตั้งหม้อแปลง|เปลี่ยน|ตัดกิ่งไม้|ตัดรอน|ต่อสาย|เชื่อมต่อ|ซ่อมแซม|เบิก)/;
    const causeClauses = [];
    const actionClauses = [];

    clauses.forEach((cl) => {
      const cleaned = cl
        .replace(/^(?:สาเหตุ(?:คือ)?|เรื่อง)\s*[:\-]?\s*/, '')
        .trim();
      if (!cleaned) return;
      if (actionVerbRe.test(cleaned)) {
        const stepClean = cleaned.replace(/^(?:ได้ดำเนินการ|ดำเนินการ|การแก้ไข(?:คือ)?|แก้ไขโดย)\s*[:\-]?\s*/, '').trim();
        if (stepClean) actionClauses.push(stepClean);
      } else {
        causeClauses.push(cleaned);
      }
    });

    // Assemble Column 1: สาเหตุ
    const causeOutLines = [];
    const effectiveDate = workDate || formatThaiShortDate(new Date());
    const joinedCauseRaw = causeClauses
      .join(' ')
      .replace(/(?:เมื่อคืน|เมื่อวาน|วันนี้)?\s*วันที่\s*\d{1,2}\s*[^\s]+\s*\d{0,4}/g, ' ')
      .replace(/กะ(?:ที่)?\s*[123]/g, ' ')
      .replace(/เวลา(?:ประมาณ)?\s*([01]?\d|2[0-3])[.:]([0-5]\d)\s*(?:น\.?)?/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (joinedCauseRaw || incidentClock) {
      causeOutLines.push(`เนื่องจากวันที่ ${effectiveDate}`);
      if (incidentClock) causeOutLines.push(`เวลาประมาณ ${incidentClock} น.`);
      if (joinedCauseRaw) {
        const formalCause = formalizePeaOfficialProseText(joinedCauseRaw);
        causeOutLines.push(
          /^(?:รับแจ้ง|เกิดเหตุ|อุปกรณ์|หม้อแปลง|สาย|ฟิวส์|กิ่งไม้|ระบบ|วงจร)/.test(formalCause)
            ? (/^(?:หม้อแปลง|สาย|ฟิวส์|กิ่งไม้)/.test(formalCause) ? `รับแจ้ง${formalCause}` : formalCause)
            : formalCause
        );
      }
    }
    const nextCauseText = causeOutLines.length > 0 ? causeOutLines.join('\n') : cur.causeText;

    // Assemble Column 2: สถานที่เกิดเหตุ
    const locOutLines = [];
    if (locationMain) locOutLines.push(formalizePeaOfficialProseText(locationMain));
    if (coord) locOutLines.push(`พิกัด ${Number(coord.lat).toFixed(6)}, ${Number(coord.lon).toFixed(6)}`);
    const nextLocationText = locOutLines.length > 0
      ? dedupeLocationCoordLines(locOutLines.join('\n'))
      : cur.locationText;

    // Assemble Column 3: การแก้ไข
    const actOutLines = ['ดำเนินการ'];
    actionClauses.forEach((ac) => {
      ac.split(/(?:จากนั้น|แล้วทำการ|พร้อมทั้ง|และทำการ|,)/)
        .map((sub) => formalizePeaOfficialProseText(sub.replace(/^[\-•\s]+/, '')))
        .filter(Boolean)
        .forEach((sub) => actOutLines.push(`-${sub}`));
    });
    if (restoreTimeStr) {
      actOutLines.push(`-จ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบเวลา ${restoreTimeStr} น.`);
    }
    if (extractedJobNo) {
      actOutLines.push(`เลขใบงาน ${extractedJobNo}`);
    }
    const nextActionText = actOutLines.length > 1 ? actOutLines.join('\n') : cur.actionText;

    reviewNotes.push('เรียบเรียงคำบอกเป็นสำนวนบันทึกข้อความราชการ กฟภ. ลงตาราง A4 ทั้ง 3 ช่องเรียบร้อยแล้ว');

    return {
      fields: normalizeFormPayload({
        ...cur,
        workDate,
        workTimeRange,
        causeText: nextCauseText,
        locationText: nextLocationText,
        actionText: nextActionText,
        reporterName
      }),
      reviewNotes
    };
  }

  function proofreadExistingOfficialMemoFields(baseForm) {
    const cur = normalizeFormPayload(baseForm || state.form);
    const reviewNotes = [];

    // 1) Proofread Column 1: สาเหตุ
    let cause = formalizePeaOfficialProseText(cur.causeText);
    if (cause) {
      if (!/^เนื่องจาก/.test(cause) && cur.workDate) {
        cause = `เนื่องจากวันที่ ${cur.workDate}\n${cause}`;
        reviewNotes.push(`เติมคำขึ้นต้นราชการ "เนื่องจากวันที่ ${cur.workDate}" ในช่องสาเหตุ`);
      }
      if (cause !== cur.causeText.trim()) {
        reviewNotes.push('ปรับถ้อยคำและรูปแบบเวลาในช่อง "สาเหตุ" เป็นภาษาราชการ กฟภ.');
      }
    }

    // 2) Proofread Column 2: สถานที่เกิดเหตุ
    let loc = dedupeLocationCoordLines(formalizePeaOfficialProseText(cur.locationText));
    if (loc) {
      const firstLine = loc.split(/\r?\n/)[0] || '';
      if (!/^(?:บริเวณ|พิกัด)/.test(firstLine)) {
        loc = `บริเวณ ${loc}`;
        reviewNotes.push('เติมคำขึ้นต้น "บริเวณ ..." ในช่องสถานที่เกิดเหตุ');
      } else if (loc !== cur.locationText.trim()) {
        reviewNotes.push('จัดรูปแบบสถานที่เกิดเหตุและพิกัด GPS ให้เป็นระเบียบ');
      }
    }

    // 3) Proofread Column 3: การแก้ไข
    let act = formalizePeaOfficialProseText(cur.actionText);
    if (act) {
      const rawLines = act
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const outLines = ['ดำเนินการ'];
      rawLines.forEach((line, idx) => {
        if (idx === 0 && /^ดำเนินการ[:\s]*$/.test(line)) return;
        const stripped = line.replace(/^ดำเนินการ\s+/, '').trim();
        if (!stripped) return;
        if (/^เลขใบงาน/.test(stripped)) {
          outLines.push(stripped);
        } else {
          outLines.push(stripped.startsWith('-') ? stripped : `-${stripped.replace(/^[•*]\s*/, '')}`);
        }
      });
      act = outLines.join('\n');
      if (act !== cur.actionText.trim()) {
        reviewNotes.push('จัดหัวข้อ "ดำเนินการ" และลำดับขีด "-" ในช่องการแก้ไขตามแบบฟอร์มราชการ กฟภ.');
      }
    }

    if (reviewNotes.length === 0) {
      reviewNotes.push('ตรวจทานถ้อยคำ รูปแบบเวลา และโครงสร้างตารางทั้ง 3 ช่องแล้ว ถูกต้องตามแบบบันทึกข้อความ กฟภ.');
    }

    return {
      fields: normalizeFormPayload({
        ...cur,
        causeText: cause,
        locationText: loc,
        actionText: act
      }),
      reviewNotes
    };
  }

  function draftOrProofreadOfficialMemoLocal(params = {}) {
    const mode = String(params.mode || 'draft_from_dictation').trim();
    const dictationText = String(params.dictationText || '').trim();
    const mergePulled = Boolean(params.mergePulled);
    let workingForm = normalizeFormPayload(params.currentForm || state.form);
    const reviewNotes = [];
    let pulledJobs = Array.isArray(params.selectedJobs) ? params.selectedJobs.slice() : [];

    if (pulledJobs.length === 0 && dictationText) {
      pulledJobs = matchSourceJobsByCommandText(dictationText);
    }

    if (pulledJobs.length > 0) {
      workingForm = convertSourceJobsToOfficialMemoFields(pulledJobs, workingForm, {
        mergeWithExisting: mergePulled || /ผสาน|รวมกับ|เพิ่มเติม/.test(dictationText)
      });
      reviewNotes.push(
        `ดึงข้อมูลจาก ${pulledJobs.map((j) => j.sourceLabel || j.uid).join(', ')} ลงตาราง A4 เรียบร้อยแล้ว`
      );
    }

    // Check if dictationText also carries extra narrative facts beyond just a pull command
    const strippedAfterPull = dictationText
      .replace(/(?:ให้น้อง\s*pr|น้องพีอา|น้อง\s*pr|ช่วย|ดึงข้อมูล|ดึงงาน|ดึง|จากรายการ|รับแจ้ง|tr\/tl|tr|tl|งานที่\s*\d+|กะ\s*[123]|วงจร\s*[A-Za-z0-9\-_]+|มาลงตาราง|ลงตาราง|แล้ว|พร้อม|ร่าง|ตรวจทาน|เกลา|ภาษาราชการ|ข้อความราชการ|ตามสั่ง|ให้ด้วย|หน่อย|ครับ|ค่ะ|นะ)/gi, '')
      .trim();

    if (mode === 'proofread_official' && !strippedAfterPull) {
      const pr = proofreadExistingOfficialMemoFields(workingForm);
      workingForm = pr.fields;
      pr.reviewNotes.forEach((n) => reviewNotes.push(n));
    } else if (dictationText && (pulledJobs.length === 0 || strippedAfterPull.length >= 12)) {
      const drafted = parseDictationIntoOfficialMemoFields(
        pulledJobs.length > 0 ? strippedAfterPull : dictationText,
        workingForm
      );
      workingForm = drafted.fields;
      drafted.reviewNotes.forEach((n) => reviewNotes.push(n));
      const pr = proofreadExistingOfficialMemoFields(workingForm);
      workingForm = pr.fields;
    } else {
      const pr = proofreadExistingOfficialMemoFields(workingForm);
      workingForm = pr.fields;
      pr.reviewNotes.forEach((n) => reviewNotes.push(n));
    }

    const missingWarnings = evaluateOfficialMemoCompleteness(workingForm);
    const replyText =
      pulledJobs.length > 0
        ? `น้องพีอาดึงข้อมูล ${pulledJobs.length} รายการ และเรียบเรียงเป็นภาษาราชการลงตาราง A4 ให้เรียบร้อยแล้วค่ะ`
        : mode === 'proofread_official'
          ? 'น้องพีอาตรวจทานและเกลาสำนวนภาษาราชการ กฟภ. ในตาราง A4 ให้เรียบร้อยแล้วค่ะ'
          : 'น้องพีอาจัดข้อความตามคำบอกลงตาราง A4 เป็นภาษาราชการ กฟภ. ให้เรียบร้อยแล้วค่ะ';

    return {
      ok: true,
      engineLabel: 'ระบบภาษาราชการมาตรฐาน กฟภ.',
      replyText,
      fields: workingForm,
      pulledJobs,
      reviewNotes,
      missingWarnings
    };
  }

  function snapshotFormForNongPrUndo() {
    syncFormStateFromInputs();
    state.nongPrUndoSnapshot = normalizeFormPayload({ ...state.form });
  }

  function applyOfficialFieldsToActiveForm(nextFields) {
    const f = normalizeFormPayload({
      ...state.form,
      ...(nextFields || {})
    });
    const pick = (candidate, fallback) => (String(candidate ?? '').trim() ? String(candidate) : fallback);
    state.form.docDate = pick(nextFields?.docDate, state.form.docDate) || f.docDate;
    state.form.workDate = pick(nextFields?.workDate, state.form.workDate) || f.workDate;
    state.form.workTimeRange = pick(nextFields?.workTimeRange, state.form.workTimeRange) || f.workTimeRange;
    state.form.subjectText = pick(nextFields?.subjectText, state.form.subjectText) || DEFAULT_SUBJECT;
    state.form.causeText = pick(nextFields?.causeText, state.form.causeText);
    state.form.locationText = dedupeLocationCoordLines(pick(nextFields?.locationText, state.form.locationText));
    state.form.actionText = pick(nextFields?.actionText, state.form.actionText);
    state.form.reporterName = pick(nextFields?.reporterName, state.form.reporterName);
    populateInputsFromState();
    renderLivePreview();
    scheduleDraftSave();
  }

  function undoLastNongPrChange() {
    if (!state.nongPrUndoSnapshot) {
      notify('ℹ️ ยังไม่มีรายการแก้ไขก่อนหน้าให้ย้อนกลับ');
      return false;
    }
    state.form = normalizeFormPayload(state.nongPrUndoSnapshot);
    state.nongPrUndoSnapshot = null;
    state.nongPrLastResult = {
      ok: true,
      engineLabel: 'ย้อนค่าเดิม',
      replyText: 'ย้อนคืนข้อความในตารางกลับเป็นค่าก่อนที่น้องพีอาจะแก้ไขเรียบร้อยแล้วค่ะ',
      reviewNotes: [],
      missingWarnings: []
    };
    populateInputsFromState();
    renderLivePreview();
    renderNongPrAssistantFeedback();
    scheduleDraftSave();
    notify('↩️ ย้อนคืนข้อความก่อนแก้ไขเรียบร้อยแล้ว');
    return true;
  }

  function pullSourceJobIntoForm(jobUid, opts = {}) {
    const uid = String(jobUid || '').trim();
    const pool = listBranchSourceJobs({ includeAllBranches: true, limit: 200 });
    const job = pool.find((j) => j.uid === uid);
    if (!job) {
      notify('⚠️ ไม่พบรายการใบงานที่เลือก');
      return null;
    }
    syncFormStateFromInputs();
    snapshotFormForNongPrUndo();
    const mergeWithExisting = Boolean(opts.mergeWithExisting);
    const converted = convertSourceJobsToOfficialMemoFields([job], state.form, { mergeWithExisting });
    const proofread = proofreadExistingOfficialMemoFields(converted);
    applyOfficialFieldsToActiveForm(proofread.fields);

    const missingWarnings = evaluateOfficialMemoCompleteness(state.form);
    state.nongPrLastResult = {
      ok: true,
      engineLabel: 'ดึงรายการ & เกลาภาษาราชการ กฟภ.',
      replyText: mergeWithExisting
        ? `ผสานข้อมูลจาก "${job.sourceLabel}" เพิ่มลงตาราง A4 เรียบร้อยแล้วค่ะ`
        : `ดึงข้อมูลจาก "${job.sourceLabel}" ลงตาราง A4 พร้อมจัดภาษาราชการให้เรียบร้อยแล้วค่ะ`,
      reviewNotes: [
        `${mergeWithExisting ? 'ผสานเพิ่ม' : 'ดึงข้อมูล'}: ${job.sourceLabel}`,
        ...proofread.reviewNotes
      ],
      missingWarnings
    };
    renderNongPrAssistantFeedback();
    notify(`✅ ${mergeWithExisting ? 'ผสาน' : 'ดึง'} "${job.sourceLabel}" ลงตาราง A4 แล้ว`);
    return { ok: true, job, fields: { ...state.form }, missingWarnings };
  }

  function resolveSharedBranchAiKeyFromMap(entriesMap, activeBranch) {
    const sanitizeKey = (v) => {
      const cleaned = String(v || '').replace(/[^\x21-\x7E]/g, '').trim();
      return cleaned.length >= 20 && cleaned.length <= 210 ? cleaned : '';
    };
    const store = entriesMap && typeof entriesMap === 'object' ? entriesMap : {};
    const branch = String(activeBranch || 'กฟส.บึง').trim();
    const isAdminAll = !branch || branch === '__ADMIN_ALL__' || branch === '__ALL__' || branch.toUpperCase() === 'ALL';
    if (!isAdminAll) {
      const directKey = sanitizeKey(store[`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`]);
      if (directKey) return directKey;
      const legacyDirectKey = sanitizeKey(store[`${LEGACY_SHARED_GROUP_AI_KEY_PREFIX}${branch}`]);
      if (legacyDirectKey) return legacyDirectKey;
    }
    const globalVoiceKey = sanitizeKey(store.gemini_api_key);
    if (globalVoiceKey) return globalVoiceKey;
    for (const [k, v] of Object.entries(store)) {
      if (String(k).startsWith(SHARED_GROUP_AI_KEY_PREFIX)) {
        const candidate = sanitizeKey(v);
        if (candidate) return candidate;
      }
    }
    for (const [k, v] of Object.entries(store)) {
      if (String(k).startsWith(LEGACY_SHARED_GROUP_AI_KEY_PREFIX)) {
        const candidate = sanitizeKey(v);
        if (candidate) return candidate;
      }
    }
    return '';
  }

  function getSharedBranchAiKey(branchOpt) {
    try {
      const branch = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
      const entries = {};
      entries[`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`] = rawStorageGet(`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`);
      entries[`${LEGACY_SHARED_GROUP_AI_KEY_PREFIX}${branch}`] = rawStorageGet(`${LEGACY_SHARED_GROUP_AI_KEY_PREFIX}${branch}`);
      entries.gemini_api_key = rawStorageGet('gemini_api_key');
      const ls = root.localStorage;
      if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') {
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && (k.startsWith(SHARED_GROUP_AI_KEY_PREFIX) || k.startsWith(LEGACY_SHARED_GROUP_AI_KEY_PREFIX))) {
            entries[k] = rawStorageGet(k);
          }
        }
      }
      return resolveSharedBranchAiKeyFromMap(entries, branch);
    } catch (_e) {
      return '';
    }
  }

  const NONG_PR_STATIC_SYSTEM_INSTRUCTION = [
    'คุณคือ "น้องพีอา (น้อง PR)" ผู้ช่วยร่างและตรวจทานบันทึกข้อความราชการของการไฟฟ้าส่วนภูมิภาค (กฟภ. / PEA) ประจำแบบฟอร์ม "ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง" ขนาด A4',
    'หน้าที่ของคุณคือแปลงคำบอกเล่าภาษาพูด ข้อมูลดิบจากหน้างาน หรือข้อมูลจากรายการใบงาน "รับแจ้ง" และ "TR/TL" ให้เป็นข้อความภาษาราชการ กฟภ. ที่ถูกต้อง กระชับ สุภาพ เป็นทางการ เพื่อบรรจุลงตาราง 3 ช่อง (สาเหตุ, สถานที่เกิดเหตุ, การแก้ไข) และช่องวันที่/เวลาปฏิบัติงาน',
    'หลักเกณฑ์ภาษาราชการ กฟภ. ที่ต้องยึดถืออย่างเคร่งครัด:',
    '1. ช่องสาเหตุ (causeText): ขึ้นต้นด้วย "เนื่องจากวันที่ <วัน เดือนย่อ พ.ศ.>\\nเวลาประมาณ <XX.XX> น.\\n..." ปรับคำพูดทั่วไปเป็นภาษาราชการ เช่น "ไฟดับ" -> "กระแสไฟฟ้าขัดข้อง", "หม้อแปลงพัง/ระเบิด" -> "หม้อแปลงไฟฟ้าชำรุดไม่สามารถจ่ายกระแสไฟฟ้าได้", "ฟิวส์ขาด" -> "ฟิวส์แรงสูงขาด", "กิ่งไม้พาดสาย" -> "กิ่งไม้แตะพาดแนวสายจำหน่ายแรงสูง", "เบรกเกอร์ตัด" -> "อุปกรณ์ป้องกันทำงานตัดวงจร"',
    '2. ช่องสถานที่เกิดเหตุ (locationText): ขึ้นต้นด้วย "บริเวณ ..." ระบุสถานที่ หมู่บ้าน ซอย ถนน ตำบล ให้เรียบร้อย หากมีพิกัด GPS ให้แยกหรือต่อด้วย "พิกัด <lat>, <lon>" ให้ชัดเจน',
    '3. ช่องการแก้ไข (actionText): บรรทัดแรกขึ้นต้นด้วยคำว่า "ดำเนินการ" บรรทัดถัดไปขึ้นต้นด้วยเครื่องหมายขีด "-" แยกเป็นข้อตามลำดับปฏิบัติงานจริง เช่น "-ตรวจสอบและปลดสวิตช์ตัดตอน...", "-สับเปลี่ยนหม้อแปลงไฟฟ้า/ฟิวส์แรงสูง...", "-จ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบเวลา <XX.XX> น." และหากมีเลขใบงานให้ระบุบรรทัดสุดท้ายว่า "เลขใบงาน <เลขใบงาน>"',
    '4. ห้ามสมมติหรือแต่งรหัสทรัพย์สิน PEA, ขนาด kVA, พิกัด GPS, เวลา, เลขใบงาน หรือชื่อบุคคลที่ไม่ได้ปรากฏในคำบอกหรือข้อมูลใบงานต้นทางเด็ดขาด หากข้อมูลสำคัญขาดหาย ให้คงเฉพาะข้อเท็จจริงที่มีและแจ้งเตือนใน missingWarnings',
    '5. ในโหมดตรวจทาน (proofread_official) ให้เกลาสำนวน สะกดคำ เว้นวรรค รูปแบบเวลา (เช่น 19.55 น.) และจัดบรรทัดให้ถูกต้องตามระเบียบงานสารบรรณ กฟภ. โดยรักษาข้อเท็จจริงเดิมครบ 100% พร้อมสรุปสิ่งที่ปรับแก้ใน reviewNotes'
  ].join('\n');

  const NONG_PR_STATIC_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      replyText: { type: 'STRING' },
      docDate: { type: 'STRING' },
      workDate: { type: 'STRING' },
      workTimeRange: { type: 'STRING' },
      subjectText: { type: 'STRING' },
      causeText: { type: 'STRING' },
      locationText: { type: 'STRING' },
      actionText: { type: 'STRING' },
      reporterName: { type: 'STRING' },
      reviewNotes: { type: 'ARRAY', items: { type: 'STRING' } },
      missingWarnings: { type: 'ARRAY', items: { type: 'STRING' } }
    },
    required: ['replyText', 'causeText', 'locationText', 'actionText', 'reviewNotes', 'missingWarnings']
  };

  async function resolveAvailableNongPrStaticModels(apiKey) {
    const keyTag = String(apiKey || '').slice(-10);
    const filterUnsupported = (list) => list.filter((m) => !unsupportedNongPrModels.has(`${keyTag}:${m}`));
    if (resolvedNongPrModelsByKeyCache.has(keyTag)) {
      const cached = filterUnsupported(resolvedNongPrModelsByKeyCache.get(keyTag));
      if (cached.length > 0) return cached;
    }
    try {
      const res = await irFetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        { headers: { 'x-goog-api-key': apiKey } },
        5000
      );
      const data = res ? await res.json().catch(() => null) : null;
      if (res && (res.status === 400 || res.status === 401 || res.status === 403)) {
        const errMsg = String(data?.error?.message || '');
        if (
          res.status === 401 ||
          /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)
        ) {
          throw new Error('คีย์ AI ประจำสาขาไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในผู้ช่วยเสียงสด/แผนงาน PM');
        }
      }
      if (res && res.ok && Array.isArray(data?.models)) {
        const candidates = [];
        data.models.forEach((m) => {
          if (!Array.isArray(m?.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) return;
          const id = String(m.name || '').replace(/^models\//, '').trim();
          const lowerId = id.toLowerCase();
          if (/^gemini-helium(-preview)?$/i.test(id)) {
            candidates.push({ id, score: lowerId.endsWith('-preview') ? 1530 : 1560 });
            return;
          }
          if (/^gemini-4-hydrogen(-preview)?$/i.test(id)) {
            candidates.push({ id, score: lowerId.endsWith('-preview') ? 1480 : 1500 });
            return;
          }
          const flashMatch = id.match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?(-preview)?$/i);
          if (flashMatch) {
            const ver = parseFloat(flashMatch[1]);
            if (isNaN(ver) || ver < 3 || lowerId === 'gemini-3.5-flash') return;
            const isLite = Boolean(flashMatch[2]);
            const isPreview = Boolean(flashMatch[3]);
            const fastLiteBonus = lowerId === 'gemini-3.5-flash-lite' ? 35 : 0;
            candidates.push({
              id,
              score: 1000 + ver * 100 + (isPreview ? -40 : 20) + (isLite ? 10 : 15) + fastLiteBonus
            });
            return;
          }
          if (/^gemini-4-(?:neon|argon|carbon)$/i.test(id)) {
            candidates.push({ id, score: 1180 });
          }
        });
        candidates.sort((a, b) => b.score - a.score);
        const ordered = candidates.map((c) => c.id);
        if (ordered.length > 0) {
          resolvedNongPrModelsByKeyCache.set(keyTag, ordered);
          const validOrdered = filterUnsupported(ordered);
          if (validOrdered.length > 0) return validOrdered;
        }
      }
    } catch (err) {
      if (/คีย์ AI ประจำสาขาไม่ถูกต้อง/.test(String(err?.message || ''))) throw err;
    }
    const fallback = filterUnsupported(STATIC_HOST_NONG_PR_AI_MODELS);
    return fallback.length > 0 ? fallback : STATIC_HOST_NONG_PR_AI_MODELS;
  }

  async function runStaticHostNongPrIncidentAiFallback(reqPayload, apiKey) {
    const keyTag = String(apiKey || '').slice(-10);
    const candidateModels = await resolveAvailableNongPrStaticModels(apiKey);
    const userPromptPayload = JSON.stringify(
      {
        mode: reqPayload.mode,
        officeBranch: reqPayload.officeBranch || 'กฟภ.',
        dictationOrInstruction: reqPayload.dictationText || '',
        selectedSourceJobs: Array.isArray(reqPayload.selectedJobs) ? reqPayload.selectedJobs.slice(0, 8) : [],
        existingFormFields: reqPayload.currentForm || {}
      },
      null,
      2
    );
    const userText =
      `โหมดคำสั่ง: ${reqPayload.mode}\n` +
      'โปรดร่างและตรวจทานข้อความราชการ กฟภ. ลงตาราง A4 จากข้อมูล JSON ต่อไปนี้ แล้วส่งกลับเป็น JSON ตาม schema เท่านั้น:\n' +
      userPromptPayload;

    let lastErr = null;
    for (const modelId of candidateModels) {
      const baseGenCfg = {
        responseMimeType: 'application/json',
        responseSchema: NONG_PR_STATIC_RESPONSE_SCHEMA
      };
      const lowThinkingCfg = Object.assign({}, baseGenCfg, {
        thinkingConfig: { thinkingLevel: 'LOW' }
      });
      for (const genCfg of [lowThinkingCfg, baseGenCfg]) {
        try {
          const resp = await irFetchWithTimeout(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: NONG_PR_STATIC_SYSTEM_INSTRUCTION }] },
                contents: [{ parts: [{ text: userText }] }],
                generationConfig: genCfg
              })
            },
            28000
          );
          const data = resp ? await resp.json().catch(() => null) : null;
          if (resp && resp.ok && data) {
            const parts = data?.candidates?.[0]?.content?.parts || [];
            const rawJson = parts
              .filter((pt) => !pt?.thought && typeof pt?.text === 'string')
              .map((pt) => pt.text)
              .join('\n')
              .replace(/^```(?:json)?\s*/i, '')
              .replace(/\s*```$/i, '')
              .trim();
            if (rawJson) {
              const parsed = JSON.parse(rawJson);
              return {
                ok: true,
                source: modelId,
                replyText: String(parsed.replyText || 'น้องพีอาร่างและตรวจทานข้อความราชการลงตาราง A4 ให้เรียบร้อยแล้วค่ะ').trim(),
                fields: {
                  docDate: String(parsed.docDate || '').trim(),
                  workDate: String(parsed.workDate || '').trim(),
                  workTimeRange: String(parsed.workTimeRange || '').trim(),
                  subjectText: String(parsed.subjectText || '').trim(),
                  causeText: String(parsed.causeText || '').trim(),
                  locationText: String(parsed.locationText || '').trim(),
                  actionText: String(parsed.actionText || '').trim(),
                  reporterName: String(parsed.reporterName || '').trim()
                },
                reviewNotes: Array.isArray(parsed.reviewNotes) ? parsed.reviewNotes.filter(Boolean) : [],
                missingWarnings: Array.isArray(parsed.missingWarnings) ? parsed.missingWarnings.filter(Boolean) : []
              };
            }
          }
          const errMsg = String(data?.error?.message || `HTTP ${resp ? resp.status : 'ERR'}`);
          if (
            (resp && resp.status === 401) ||
            /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)
          ) {
            throw new Error('คีย์ AI ประจำสาขาไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในผู้ช่วยเสียงสด/แผนงาน PM');
          }
          if ((resp && resp.status === 404) || /not found|is not supported for generateContent/i.test(errMsg)) {
            unsupportedNongPrModels.add(`${keyTag}:${modelId}`);
            lastErr = new Error(errMsg);
            break;
          }
          if (resp && resp.status === 400 && genCfg === lowThinkingCfg) continue;
          lastErr = new Error(errMsg);
          break;
        } catch (e) {
          if (/คีย์ AI ประจำสาขาไม่ถูกต้อง/.test(String(e?.message || ''))) throw e;
          lastErr = e;
          break;
        }
      }
    }
    throw lastErr || new Error('ไม่สามารถเชื่อมต่อบริการ AI ประจำสาขาได้ในขณะนี้');
  }

  async function assistWithNongPr(options = {}) {
    if (state.nongPrBusy) return null;
    syncFormStateFromInputs();
    const doc = root.document;
    const promptEl = doc?.getElementById('peaIrNongPrPromptInput');
    if (promptEl && options.dictationText === undefined) {
      state.nongPrPrompt = String(promptEl.value || '');
    }
    const dictationText = String(
      options.dictationText !== undefined ? options.dictationText : state.nongPrPrompt || ''
    ).trim();
    const preferEngine = String(options.preferEngine || 'local').toLowerCase() === 'ai' ? 'ai' : 'local';
    const mergePulled = Boolean(options.mergePulled);
    const silentOnError = Boolean(options.silentOnError);

    const pool = listBranchSourceJobs({ includeAllBranches: true, limit: 200 });
    let selectedJobs = [];
    if (Array.isArray(options.sourceJobUids) && options.sourceJobUids.length > 0) {
      const uidSet = new Set(options.sourceJobUids.map((u) => String(u)));
      selectedJobs = pool.filter((j) => uidSet.has(j.uid));
    } else if (Array.isArray(options.selectedJobs) && options.selectedJobs.length > 0) {
      selectedJobs = options.selectedJobs;
    } else if (dictationText) {
      selectedJobs = matchSourceJobsByCommandText(dictationText, pool);
    }

    const mode =
      options.mode ||
      (selectedJobs.length > 0
        ? 'pull_and_draft'
        : dictationText
          ? 'draft_from_dictation'
          : 'proofread_official');

    const hasExistingCells = Boolean(
      state.form.causeText.trim() || state.form.locationText.trim() || state.form.actionText.trim()
    );
    if (!dictationText && selectedJobs.length === 0 && !hasExistingCells) {
      const emptyErr = {
        ok: false,
        code: 'EMPTY_INPUT',
        errorText: 'กรุณาพูดหรือพิมพ์คำบอกในช่องด้านบน หรือเลือกรายการ รับแจ้ง / TR/TL หรือกรอกข้อความในตารางก่อนให้น้องพีอาช่วยตรวจทานค่ะ',
        canFallbackLocal: false
      };
      if (!silentOnError) {
        state.nongPrLastResult = emptyErr;
        renderNongPrAssistantFeedback();
        notify('⚠️ กรุณาพิมพ์/พูดคำบอก หรือเลือกรายการใบงานก่อนค่ะ');
      }
      return emptyErr;
    }

    if (preferEngine === 'local') {
      snapshotFormForNongPrUndo();
      const localRes = draftOrProofreadOfficialMemoLocal({
        mode,
        dictationText,
        currentForm: state.form,
        selectedJobs,
        mergePulled
      });
      if (options.applyToForm !== false) {
        applyOfficialFieldsToActiveForm(localRes.fields);
      }
      state.nongPrLastResult = localRes;
      renderNongPrAssistantFeedback();
      notify('✅ น้องพีอาจัดและตรวจทานข้อความราชการลงตาราง A4 เรียบร้อยแล้ว');
      return localRes;
    }

    // AI Engine via server-side POST /api/nong-pr/incident-assist (with shared branch AI key header & static-host fallback)
    state.nongPrBusy = true;
    renderNongPrAssistantFeedback();
    try {
      let baseForAi = { ...state.form };
      if (selectedJobs.length > 0 && mergePulled) {
        baseForAi = convertSourceJobsToOfficialMemoFields(selectedJobs, baseForAi, { mergeWithExisting: true });
      }
      const officeBranch = getActiveOfficeBranch();
      const sharedKey = getSharedBranchAiKey(officeBranch);
      const reqPayload = {
        mode,
        dictationText,
        officeBranch,
        currentForm: baseForAi,
        selectedJobs
      };
      const reqHeaders = { 'Content-Type': 'application/json' };
      if (sharedKey) {
        reqHeaders['x-pea-group-ai-key'] = sharedKey;
      }

      let res = null;
      let data = null;
      let serverNetErr = null;
      try {
        res = await irFetchWithTimeout(
          './api/nong-pr/incident-assist',
          {
            method: 'POST',
            headers: reqHeaders,
            body: JSON.stringify(reqPayload)
          },
          28000
        );
        data = res ? await res.json().catch(() => null) : null;
      } catch (netErr) {
        serverNetErr = netErr;
      }

      const serverSucceeded = Boolean(res && res.ok && data && data.ok === true);
      if (!serverSucceeded) {
        const status = res ? Number(res.status) : 0;
        const isStaticOrMissingBackend =
          Boolean(serverNetErr) ||
          !res ||
          status === 404 ||
          status === 405 ||
          status === 501 ||
          status === 502 ||
          status === 503 ||
          status === 504 ||
          (data && data.code === 'MISSING_SERVER_API_KEY');

        if (isStaticOrMissingBackend && sharedKey) {
          data = await runStaticHostNongPrIncidentAiFallback(reqPayload, sharedKey);
        } else {
          const errMsg =
            (data && data.error) ||
            (status === 404 || status === 405
              ? 'โหมดเว็บไฟล์สถิตยังไม่ได้ตั้งค่าคีย์ AI ประจำสาขา (ใช้คีย์เดียวกับผู้ช่วยเสียงสด / แผนงาน PM ได้ทันที) หรือกดปุ่ม "จัดภาษาราชการมาตรฐาน กฟภ." ด้านล่างเพื่อร่างลงตารางทันทีค่ะ'
              : serverNetErr
                ? 'เชื่อมต่อบริการ AI ไม่สำเร็จ (' + String(serverNetErr?.message || 'เครือข่ายขัดข้อง') + ')'
                : 'ไม่สามารถเชื่อมต่อบริการ AI บนเซิร์ฟเวอร์ได้ในขณะนี้');
          const failOut = {
            ok: false,
            code: (data && data.code) || (serverNetErr ? 'NETWORK_ERROR' : 'AI_REQUEST_FAILED'),
            errorText: errMsg,
            canFallbackLocal: true,
            pendingFallbackParams: {
              mode,
              dictationText,
              selectedJobUids: selectedJobs.map((j) => j.uid),
              mergePulled
            }
          };
          if (!silentOnError) {
            state.nongPrLastResult = failOut;
            renderNongPrAssistantFeedback();
            notify('⚠️ ' + errMsg);
          }
          return failOut;
        }
      }

      snapshotFormForNongPrUndo();
      if (options.applyToForm !== false && data.fields) {
        applyOfficialFieldsToActiveForm(data.fields);
      }
      const aiSuccess = {
        ok: true,
        engineLabel: 'น้องพีอา AI (Gemini)',
        replyText: data.replyText || 'น้องพีอาร่างและตรวจทานข้อความราชการลงตาราง A4 ให้เรียบร้อยแล้วค่ะ',
        fields: { ...state.form },
        pulledJobs: selectedJobs,
        reviewNotes: Array.isArray(data.reviewNotes) ? data.reviewNotes : [],
        missingWarnings:
          Array.isArray(data.missingWarnings) && data.missingWarnings.length > 0
            ? data.missingWarnings
            : evaluateOfficialMemoCompleteness(state.form)
      };
      state.nongPrLastResult = aiSuccess;
      renderNongPrAssistantFeedback();
      notify('✨ น้องพีอา (AI) ร่างและตรวจทานข้อความราชการลงตาราง A4 เรียบร้อยแล้ว');
      return aiSuccess;
    } catch (err) {
      const failOut = {
        ok: false,
        code: 'NETWORK_ERROR',
        errorText: String(err?.message || '').includes('คีย์ AI ประจำสาขา')
          ? String(err.message)
          : 'เชื่อมต่อบริการ AI ไม่สำเร็จ (' + String(err?.message || 'เครือข่ายขัดข้อง') + ')',
        canFallbackLocal: true,
        pendingFallbackParams: {
          mode,
          dictationText,
          selectedJobUids: selectedJobs.map((j) => j.uid),
          mergePulled
        }
      };
      if (!silentOnError) {
        state.nongPrLastResult = failOut;
        renderNongPrAssistantFeedback();
        notify('⚠️ ' + failOut.errorText);
      }
      return failOut;
    } finally {
      state.nongPrBusy = false;
      renderNongPrAssistantFeedback();
    }
  }

  function toggleNongPrSpeechDictation() {
    const SpeechCtor = root.SpeechRecognition || root.webkitSpeechRecognition;
    if (typeof SpeechCtor !== 'function') {
      notify('⚠️ เบราว์เซอร์นี้ไม่รองรับไมค์พิมพ์ตามคำบอก (สามารถพิมพ์คำบอกในกล่องข้อความหรือสั่งผ่านไมค์น้องพีอาได้ค่ะ)');
      return false;
    }
    if (state.nongPrListening && nongPrSpeechRec) {
      try { nongPrSpeechRec.stop(); } catch (_e) {}
      state.nongPrListening = false;
      renderNongPrAssistantFeedback();
      return false;
    }
    try {
      const rec = new SpeechCtor();
      rec.lang = 'th-TH';
      rec.continuous = true;
      rec.interimResults = true;
      const doc = root.document;
      const promptEl = doc?.getElementById('peaIrNongPrPromptInput');
      const seedText = String(promptEl?.value || state.nongPrPrompt || '').trim();
      let committedFinal = seedText ? seedText + ' ' : '';

      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const transcript = String(ev.results[i][0]?.transcript || '');
          if (ev.results[i].isFinal) {
            committedFinal += transcript + ' ';
          } else {
            interim += transcript;
          }
        }
        const combined = (committedFinal + interim).replace(/\s+/g, ' ').trim();
        state.nongPrPrompt = combined;
        if (promptEl) promptEl.value = combined;
      };
      rec.onerror = () => {
        state.nongPrListening = false;
        nongPrSpeechRec = null;
        renderNongPrAssistantFeedback();
      };
      rec.onend = () => {
        state.nongPrListening = false;
        nongPrSpeechRec = null;
        renderNongPrAssistantFeedback();
      };
      nongPrSpeechRec = rec;
      state.nongPrListening = true;
      renderNongPrAssistantFeedback();
      rec.start();
      notify('🎤 กำลังฟังคำบอกภาษาไทย... พูดรายละเอียดเหตุการณ์แล้วกดหยุดเมื่อจบค่ะ');
      return true;
    } catch (_e) {
      state.nongPrListening = false;
      nongPrSpeechRec = null;
      renderNongPrAssistantFeedback();
      notify('⚠️ ไม่สามารถเปิดไมโครโฟนได้ กรุณาตรวจสอบสิทธิ์ไมค์ของเบราว์เซอร์');
      return false;
    }
  }

  function renderSourceJobPickerSection() {
    const doc = root.document;
    if (!doc) return;
    const card = doc.getElementById('peaIrSourcePickerCard');
    const toggleBtn = doc.getElementById('peaIrBtnToggleSourcePicker');
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', state.sourcePickerOpen ? 'true' : 'false');
    }
    if (!card) return;
    card.classList.toggle('hidden', !state.sourcePickerOpen);
    if (!state.sourcePickerOpen) return;

    doc.querySelectorAll('[data-ir-src-type]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-ir-src-type') === state.sourceFilterType);
    });
    doc.querySelectorAll('[data-ir-src-shift]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn.getAttribute('data-ir-src-shift') || '') === state.sourceFilterShift);
    });

    const listEl = doc.getElementById('peaIrSourceJobsList');
    const countEl = doc.getElementById('peaIrSourceJobsCount');
    if (!listEl) return;

    const jobs = listBranchSourceJobs({
      sourceType: state.sourceFilterType,
      shift: state.sourceFilterShift,
      query: state.sourceSearchQuery,
      limit: 30
    });
    if (countEl) countEl.textContent = `${jobs.length} รายการ`;

    if (jobs.length === 0) {
      listEl.innerHTML =
        '<div style="padding:16px 12px;text-align:center;font-size:12px;color:#64748b;border:1px dashed #cbd5e1;border-radius:10px;">' +
          (state.sourceSearchQuery || state.sourceFilterType !== 'all' || state.sourceFilterShift
            ? 'ไม่พบรายการ รับแจ้ง หรือ TR/TL ที่ตรงกับตัวกรอง'
            : 'ยังไม่มีรายการ รับแจ้ง หรือ TR/TL ในสังกัดนี้ — สามารถกรอกคำบอกให้น้องพีอาช่วยร่างตาราง A4 ด้านล่างได้ทันที') +
        '</div>';
      return;
    }

    listEl.innerHTML = jobs
      .map((j) => {
        const metaParts = [
          j.sourceBadge,
          j.reportDate || '',
          j.time ? `${j.time} น.` : '',
          j.shift ? `กะ ${j.shift}` : '',
          j.jobNo ? `งานที่ ${j.jobNo}` : '',
          j.circuit ? `วงจร ${j.circuit}` : '',
          j.status || ''
        ].filter(Boolean);
        const detailSummary = [
          j.issueType || (j.cause ? `เหตุ ${j.cause}${j.device ? ' · ' + j.device : ''}` : ''),
          [j.address, j.area].filter(Boolean).join(' '),
          j.realCause ? `สาเหตุจริง: ${j.realCause}` : '',
          j.actionTaken ? `แก้ไข: ${j.actionTaken}` : ''
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 190);

        return (
          `<div class="pea-ir-src-item" data-src-uid="${escapeHtml(j.uid)}">` +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div style="min-width:0;flex:1;">' +
                `<div style="font-size:12.5px;font-weight:700;color:#0f172a;">${escapeHtml(j.sourceLabel)}</div>` +
                `<div class="pea-ir-tabular" style="font-size:11.5px;color:#64748b;margin-top:2px;">${escapeHtml(metaParts.join(' · '))}</div>` +
              '</div>' +
            '</div>' +
            (detailSummary
              ? `<div style="font-size:12px;color:#334155;margin-top:5px;line-height:1.45;word-break:break-word;">${escapeHtml(detailSummary)}</div>`
              : '') +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">' +
              `<button type="button" class="pea-ir-btn pea-ir-btn-purple" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pull-job-replace" data-uid="${escapeHtml(j.uid)}">📄 ดึงลงตาราง A4</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-ghost" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pull-job-merge" data-uid="${escapeHtml(j.uid)}">➕ ผสานเพิ่มในใบนี้</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-blue" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pull-job-ai" data-uid="${escapeHtml(j.uid)}">✨ ดึง + น้อง PR (AI) เกลา</button>` +
            '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderNongPrAssistantFeedback() {
    const doc = root.document;
    if (!doc) return;
    const micBtn = doc.getElementById('peaIrBtnNongPrMic');
    if (micBtn) {
      micBtn.classList.toggle('pea-ir-mic-active', Boolean(state.nongPrListening));
      micBtn.textContent = state.nongPrListening ? '⏹️ หยุดฟังคำบอก' : '🎤 พูดตามคำบอก';
    }
    const aiBtn = doc.getElementById('peaIrBtnNongPrAi');
    if (aiBtn) {
      aiBtn.disabled = Boolean(state.nongPrBusy);
      aiBtn.textContent = state.nongPrBusy ? '⏳ น้อง PR กำลังร่าง...' : '✨ ให้น้อง PR (AI) ร่าง/เกลา';
    }
    const undoBtn = doc.getElementById('peaIrBtnNongPrUndo');
    if (undoBtn) {
      undoBtn.classList.toggle('hidden', !state.nongPrUndoSnapshot);
      undoBtn.disabled = !state.nongPrUndoSnapshot || Boolean(state.nongPrBusy);
    }

    const box = doc.getElementById('peaIrNongPrResultBox');
    if (!box) return;

    if (state.nongPrBusy) {
      box.classList.remove('hidden', 'is-error');
      box.innerHTML =
        '<div style="font-weight:700;color:#5b21b6;">⏳ น้องพีอากำลังร่างและตรวจทานสำนวนภาษาราชการ กฟภ. ลงตาราง A4...</div>';
      return;
    }

    const res = state.nongPrLastResult;
    if (!res) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }

    box.classList.remove('hidden');
    if (!res.ok) {
      box.classList.add('is-error');
      box.innerHTML =
        `<div style="font-weight:700;">⚠️ ${escapeHtml(res.errorText || 'ดำเนินการไม่สำเร็จ')}</div>` +
        (res.canFallbackLocal
          ? '<div style="margin-top:8px;">' +
              '<button type="button" class="pea-ir-btn pea-ir-btn-purple" style="padding:6px 11px;font-size:11.5px;" data-ir-act="nongpr-fallback-local">📐 จัดภาษาราชการมาตรฐาน กฟภ. ลงตารางทันที</button>' +
            '</div>'
          : '');
      return;
    }

    box.classList.remove('is-error');
    const notes = Array.isArray(res.reviewNotes) ? res.reviewNotes : [];
    const warnings = Array.isArray(res.missingWarnings) ? res.missingWarnings : [];

    let html =
      '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
        `<div style="font-weight:700;color:#4c1d95;">👩‍💼 ${escapeHtml(res.replyText || '')}</div>` +
        (res.engineLabel
          ? `<span style="font-size:11px;color:#64748b;">${escapeHtml(res.engineLabel)}</span>`
          : '') +
      '</div>';

    if (notes.length > 0) {
      html +=
        '<ul style="margin:6px 0 0 18px;padding:0;font-size:12px;color:#334155;list-style:disc;">' +
          notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('') +
        '</ul>';
    }
    if (warnings.length > 0) {
      html +=
        '<div style="margin-top:8px;padding-top:7px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#b45309;">' +
          '<div style="font-weight:700;">ข้อสังเกตข้อมูลที่ควรตรวจเติมก่อนออก PDF:</div>' +
          '<ul style="margin:3px 0 0 18px;padding:0;list-style:disc;">' +
            warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('') +
          '</ul>' +
        '</div>';
    }
    box.innerHTML = html;
  }

  async function fillCurrentDeviceGpsIntoLocation() {
    if (activeGpsPromise) {
      return activeGpsPromise;
    }
    if (!root.navigator?.geolocation) {
      notify('⚠️ อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS');
      return false;
    }
    notify('📍 กำลังดึงพิกัด GPS ปัจจุบัน...');
    activeGpsPromise = new Promise((resolve) => {
      try {
        root.navigator.geolocation.getCurrentPosition(
          (pos) => {
            syncFormStateFromInputs();
            const lat = Number(pos.coords.latitude).toFixed(6);
            const lon = Number(pos.coords.longitude).toFixed(6);
            state.form.locationText = upsertCoordIntoLocationText(state.form.locationText, lat, lon);
            populateInputsFromState();
            renderLivePreview();
            scheduleDraftSave();
            notify(`📍 เพิ่มพิกัด ${lat}, ${lon} ลงช่องสถานที่เกิดเหตุแล้ว`);
            resolve(true);
          },
          () => {
            notify('⚠️ ไม่สามารถเข้าถึงพิกัด GPS ได้ กรุณาอนุญาตตำแหน่งที่ตั้ง');
            resolve(false);
          },
          { enableHighAccuracy: true, timeout: 9000 }
        );
      } catch (_e) {
        resolve(false);
      }
    }).finally(() => {
      activeGpsPromise = null;
    });
    return activeGpsPromise;
  }

  async function resolveShortMapLinkInLocation() {
    if (isResolvingMapLink) return false;
    syncFormStateFromInputs();
    const raw = dedupeLocationCoordLines(String(state.form.locationText || '')).trim();
    if (!raw) {
      notify('ℹ️ วางลิงก์ Google Maps ในช่องสถานที่เกิดเหตุก่อนกดแปลงพิกัด');
      return false;
    }
    isResolvingMapLink = true;
    try {
      let resolved = null;
      if (root.PeaCoordsKit && typeof root.PeaCoordsKit.resolveAnyCoordInputAsync === 'function') {
        resolved = await root.PeaCoordsKit.resolveAnyCoordInputAsync(raw);
      } else if (typeof root.resolveGoogleShortLinkUniversal === 'function') {
        resolved = await root.resolveGoogleShortLinkUniversal(raw);
      }
      if (resolved && Number.isFinite(Number(resolved.lat)) && Number.isFinite(Number(resolved.lon))) {
        const latStr = Number(resolved.lat).toFixed(6);
        const lonStr = Number(resolved.lon).toFixed(6);
        const urlRe = /https?:\/\/[^\s]+/gi;
        const replaced = urlRe.test(raw)
          ? dedupeLocationCoordLines(raw.replace(urlRe, `พิกัด ${latStr}, ${lonStr}`))
          : upsertCoordIntoLocationText(raw, latStr, lonStr);
        state.form.locationText = replaced;
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
        notify(`📍 แปลงลิงก์เป็นพิกัด ${latStr}, ${lonStr} เรียบร้อยแล้ว`);
        return true;
      }
      notify('⚠️ ไม่พบพิกัดจากข้อความหรือลิงก์ที่วาง');
      return false;
    } catch (_e) {
      notify('⚠️ แปลงลิงก์พิกัดไม่สำเร็จ');
      return false;
    } finally {
      isResolvingMapLink = false;
    }
  }

  // ================= DOM Rendering & Sync =================
  function setExportButtonsBusy(isBusy) {
    if (!root.document) return;
    ['peaIrBtnSharePdf', 'peaIrBtnDownloadPdf', 'peaIrBtnCopyImagePc'].forEach((id) => {
      const btn = root.document.getElementById(id);
      if (btn) btn.disabled = Boolean(isBusy);
    });
  }

  function updateSyncButtonIndicator() {
    const btn = root.document?.getElementById('peaIrBtnSyncHistory');
    if (!btn) return;
    btn.disabled = Boolean(state.isSyncingCloud);
    btn.textContent = state.isSyncingCloud ? '⏳ กำลังซิงค์...' : '🔄 ซิงค์ประวัติ';
  }

  function syncFormStateFromInputs() {
    const doc = root.document;
    if (!doc) return;
    const read = (id, fallback) => {
      const el = doc.getElementById(id);
      return el ? String(el.value ?? '') : fallback;
    };
    state.form.fromText = read('peaIrFromInput', state.form.fromText).trim();
    state.form.toText = read('peaIrToInput', state.form.toText).trim();
    state.form.docNo = read('peaIrDocNoInput', state.form.docNo).trim();
    state.form.docDate = read('peaIrDocDateInput', state.form.docDate).trim();
    state.form.subjectText = read('peaIrSubjectInput', state.form.subjectText).trim() || DEFAULT_SUBJECT;
    state.form.dearText = read('peaIrDearInput', state.form.dearText).trim();
    state.form.workDate = read('peaIrWorkDateInput', state.form.workDate).trim();
    state.form.workTimeRange = read('peaIrWorkTimeInput', state.form.workTimeRange).trim();
    state.form.causeText = read('peaIrCauseInput', state.form.causeText);
    state.form.locationText = read('peaIrLocationInput', state.form.locationText);
    state.form.actionText = read('peaIrActionInput', state.form.actionText);
    state.form.reporterName = read('peaIrReporterNameInput', state.form.reporterName).trim();
    state.form.reporterRole = read('peaIrReporterRoleInput', state.form.reporterRole).trim() || DEFAULT_REPORTER_ROLE;
    state.form.endorseToText = read('peaIrEndorseToInput', state.form.endorseToText).trim();
  }

  function populateInputsFromState() {
    const doc = root.document;
    if (!doc) return;
    const setVal = (id, val) => {
      const el = doc.getElementById(id);
      if (el && el.value !== String(val ?? '')) el.value = String(val ?? '');
    };
    setVal('peaIrFromInput', state.form.fromText);
    setVal('peaIrToInput', state.form.toText);
    setVal('peaIrDocNoInput', state.form.docNo);
    setVal('peaIrDocDateInput', state.form.docDate);
    setVal('peaIrSubjectInput', state.form.subjectText);
    setVal('peaIrDearInput', state.form.dearText);
    setVal('peaIrWorkDateInput', state.form.workDate);
    setVal('peaIrWorkTimeInput', state.form.workTimeRange);
    setVal('peaIrCauseInput', state.form.causeText);
    setVal('peaIrLocationInput', state.form.locationText);
    setVal('peaIrActionInput', state.form.actionText);
    setVal('peaIrReporterNameInput', state.form.reporterName);
    setVal('peaIrReporterRoleInput', state.form.reporterRole);
    setVal('peaIrEndorseToInput', state.form.endorseToText);
  }

  function updatePreviewScaleToFit() {
    const doc = root.document;
    if (!doc) return;
    const outer = doc.getElementById('peaIrPreviewOuter');
    if (!outer) return;
    const availW = Math.max(260, (outer.clientWidth || 500) - 16);
    const scale = Math.min(1, availW / 794);

    outer.querySelectorAll('.pea-ir-preview-frame').forEach((frame) => {
      const scaler = frame.querySelector('.pea-ir-preview-scaler');
      const sheet = frame.querySelector('.pea-ir-a4-sheet');
      if (!scaler || !sheet) return;
      scaler.style.transform = `scale(${scale.toFixed(4)})`;
      const rawH = sheet.offsetHeight || 1122;
      frame.style.height = `${Math.ceil(rawH * scale)}px`;
    });
  }

  function renderLivePreview() {
    const doc = root.document;
    if (!doc) return;
    const outer = doc.getElementById('peaIrPreviewOuter');
    if (!outer) return;

    const p1 = buildOfficialMemoPage1Html(state.form, { redHighlight: state.highlightRedOnPreview });
    const photoPages = buildPhotoAttachmentPagesHtml(state.form, state.photos);

    let html =
      '<div style="font-size:11px;font-weight:700;color:#e2e8f0;">หน้าที่ 1 · บันทึกข้อความ (A4 · ตัวอักษร 16pt)</div>' +
      '<div class="pea-ir-preview-frame">' +
        `<div class="pea-ir-preview-scaler">${p1}</div>` +
      '</div>';

    for (let i = 0; i < photoPages.length; i++) {
      const pg = photoPages[i];
      const rangeLbl =
        pg.endPhotoNumber > pg.startPhotoNumber
          ? `รูปที่ ${pg.startPhotoNumber}-${pg.endPhotoNumber}`
          : `รูปที่ ${pg.startPhotoNumber}`;
      html +=
        `<div style="font-size:11px;font-weight:700;color:#e2e8f0;">หน้าที่ ${pg.sheetNumber} · ภาพถ่ายประกอบ (${rangeLbl} · สูงสุด ${PHOTOS_PER_A4_PAGE} รูป/หน้า A4)</div>` +
        '<div class="pea-ir-preview-frame">' +
          `<div class="pea-ir-preview-scaler">${pg.html}</div>` +
        '</div>';
    }

    outer.innerHTML = html;
    updatePreviewScaleToFit();
  }

  function renderEditingBanner() {
    const box = root.document?.getElementById('peaIrEditingBanner');
    const saveBtn = root.document?.getElementById('peaIrBtnPrimarySave');
    if (saveBtn) {
      saveBtn.innerHTML = state.editingReportId ? '💾 บันทึกการแก้ไข' : '💾 บันทึกใบรายงาน';
    }
    if (!box) return;
    if (!state.editingReportId) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:11px;background:#faf5ff;border:1px solid #c4b5fd;font-size:12px;color:#4c1d95;">' +
        '<div><strong>✏️ โหมดแก้ไขใบรายงานเดิม</strong>' +
          (state.editingSavedAt ? ` · บันทึกล่าสุด ${escapeHtml(state.editingSavedAt)}` : '') +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="pea-ir-chip pea-ir-edit-only" data-ir-act="save-as-new">📄 บันทึกเป็นใบใหม่</button>' +
          '<button type="button" class="pea-ir-chip" data-ir-act="new-report">ยกเลิกแก้ไข / เริ่มใบใหม่</button>' +
        '</div>' +
      '</div>';
  }

  function renderPhotosSection() {
    const doc = root.document;
    if (!doc) return;
    const countLbl = doc.getElementById('peaIrPhotoCountLabel');
    if (countLbl) {
      countLbl.textContent = `${state.photos.length}/${MAX_PHOTOS} รูป`;
    }
    const grid = doc.getElementById('peaIrPhotoSlotsGrid');
    if (!grid) return;

    if (state.photos.length === 0) {
      grid.innerHTML = '';
      return;
    }

    grid.innerHTML = state.photos
      .map((ph, idx) => {
        return (
          `<div class="pea-ir-slot-card" data-photo-idx="${idx}">` +
            '<div class="pea-ir-slot-thumb-wrap">' +
              `<img src="${escapeHtml(ph.dataUrl)}" alt="รูปแนบที่ ${idx + 1}" data-ir-act="zoom-photo" data-idx="${idx}">` +
              `<span class="pea-ir-slot-num">รูปที่ ${idx + 1}/${MAX_PHOTOS}</span>` +
              '<div class="pea-ir-slot-actions pea-ir-edit-only">' +
                (idx > 0
                  ? `<button type="button" class="pea-ir-slot-iconbtn" title="เลื่อนขึ้น" aria-label="เลื่อนรูปที่ ${idx + 1} ขึ้น" data-ir-act="move-photo-prev" data-idx="${idx}">◀</button>`
                  : '') +
                (idx < state.photos.length - 1
                  ? `<button type="button" class="pea-ir-slot-iconbtn" title="เลื่อนลง" aria-label="เลื่อนรูปที่ ${idx + 1} ลง" data-ir-act="move-photo-next" data-idx="${idx}">▶</button>`
                  : '') +
                `<button type="button" class="pea-ir-slot-iconbtn" title="เปลี่ยนรูปนี้" aria-label="เปลี่ยนรูปที่ ${idx + 1}" data-ir-act="replace-photo" data-idx="${idx}">🔄 เปลี่ยน</button>` +
                `<button type="button" class="pea-ir-slot-iconbtn pea-ir-slot-iconbtn-del" title="ลบรูปนี้" aria-label="ลบรูปที่ ${idx + 1}" data-ir-act="remove-photo" data-idx="${idx}">🗑️</button>` +
              '</div>' +
            '</div>' +
            '<div style="padding:8px;">' +
              `<input type="text" class="pea-ir-input" style="padding:6px 9px;font-size:12px;" placeholder="คำอธิบายรูปที่ ${idx + 1} (เช่น หม้อแปลงชำรุด / ตั้งหม้อแปลงใหม่)" aria-label="คำอธิบายรูปที่ ${idx + 1}" value="${escapeHtml(ph.caption)}" data-ir-photo-cap="${idx}">` +
            '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderConsentCrossPickerSection() {
    const doc = root.document;
    if (!doc) return;
    const card = doc.getElementById('peaIrConsentCrossPickerCard');
    const toggleBtn = doc.getElementById('peaIrBtnToggleConsentCross');
    const listEl = doc.getElementById('peaIrConsentCrossList');
    const countEl = doc.getElementById('peaIrConsentCrossCount');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', state.consentCrossPickerOpen ? 'true' : 'false');
    if (!card || !listEl) return;
    card.classList.toggle('hidden', !state.consentCrossPickerOpen);
    if (!state.consentCrossPickerOpen) return;

    const recs = root.PeaFieldSuite && typeof root.PeaFieldSuite.listCrossDocumentRecords === 'function'
      ? root.PeaFieldSuite.listCrossDocumentRecords('dc')
      : [];
    if (countEl) countEl.textContent = `${recs.length} รายการ`;

    if (!recs.length) {
      listEl.innerHTML =
        '<div style="padding:14px;text-align:center;font-size:12px;color:#64748b;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">' +
          'ยังไม่มีรายการในแท็บ "หนังสือยินยอมชดใช้" ให้ดึงข้อมูล' +
        '</div>';
      return;
    }

    listEl.innerHTML = recs
      .slice(0, 20)
      .map((rec) => {
        const f = rec.form || rec || {};
        const name = f.fullName || 'ไม่ระบุชื่อคู่กรณี';
        const plate = [f.vehicleBrand, f.vehiclePlate].filter(Boolean).join(' ') || '-';
        const loc = String(f.incidentLocation || '-').slice(0, 80);
        const dt = f.incidentDateTime || [f.docDay, f.docMonth, f.docYear].filter(Boolean).join(' ') || '-';
        const pCount = Number(rec.photoCount || (Array.isArray(rec.photoCloudRefs) ? rec.photoCloudRefs.length : 0) || 0);
        const badge = rec.__isLiveDraft
          ? '<span style="padding:2px 6px;border-radius:6px;background:#fef3c7;color:#92400e;font-size:10.5px;font-weight:700;">📝 ฟอร์มกำลังพิมพ์</span> '
          : '';
        return (
          '<div style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            '<div style="min-width:0;flex:1;">' +
              `<div style="font-size:12.5px;font-weight:700;color:#1e293b;">${badge}ผู้ยินยอม: ${escapeHtml(name)} · รถ ${escapeHtml(plate)}</div>` +
              `<div style="font-size:11.5px;color:#64748b;margin-top:2px;">วันเวลา: ${escapeHtml(dt)} · สถานที่: ${escapeHtml(loc)}${pCount ? ` · 📷 ${pCount} รูป` : ''}</div>` +
            '</div>' +
            `<button type="button" class="pea-ir-btn pea-ir-btn-purple" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pull-consent-record" data-dc-id="${escapeHtml(rec.id)}">📥 ดึงข้อมูล + รูปถ่าย</button>` +
          '</div>'
        );
      })
      .join('');
  }

  async function pullFromDamageConsentRecord(consentId) {
    if (!root.PeaFieldSuite || typeof root.PeaFieldSuite.listCrossDocumentRecords !== 'function') {
      notify('⚠️ โมดูลส่งต่อข้อมูลข้ามเอกสารยังไม่พร้อมใช้งาน');
      return false;
    }
    const cleanId = String(consentId || '').trim();
    const recs = root.PeaFieldSuite.listCrossDocumentRecords('dc');
    const rec = cleanId ? recs.find((r) => String(r.id) === cleanId) : recs[0];
    if (!rec) {
      notify('⚠️ ไม่พบรายการหนังสือยินยอมชดใช้');
      return false;
    }
    const dcPhotos = typeof root.PeaFieldSuite.loadCrossDocumentPhotos === 'function'
      ? await root.PeaFieldSuite.loadCrossDocumentPhotos('dc', rec.id, rec)
      : [];
    const draft = root.PeaFieldSuite.convertConsentToIncidentDraft(rec, dcPhotos);
    syncFormStateFromInputs();
    state.form = normalizeFormPayload({
      ...state.form,
      subjectText: draft.subject || state.form.subjectText,
      docDate: draft.docDate || state.form.docDate,
      workDate: draft.workDate || state.form.workDate,
      causeText: draft.causeText || state.form.causeText,
      locationText: draft.locationText || state.form.locationText,
      actionText: draft.actionText || state.form.actionText,
      reporterName: draft.reporterName || state.form.reporterName
    });
    if (Array.isArray(draft.photos) && draft.photos.length > 0) {
      state.photos = normalizePhotoList(draft.photos);
    }
    state.consentCrossPickerOpen = false;
    populateInputsFromState();
    renderConsentCrossPickerSection();
    renderPhotosSection();
    renderLivePreview();
    await persistActiveDraftNow();
    notify(`🔄 ดึงข้อมูลและรูปถ่าย (${state.photos.length} รูป) จากหนังสือยินยอมชดใช้เรียบร้อยแล้ว`);
    return true;
  }

  function renderDutyRosterCrewChips() {
    const doc = root.document;
    const box = doc?.getElementById('peaIrDutyCrewBar');
    if (!box) return;
    if (!root.PeaFieldSuite || typeof root.PeaFieldSuite.getActiveShiftStaffSuggestions !== 'function') {
      box.innerHTML = '';
      return;
    }
    const info = root.PeaFieldSuite.getActiveShiftStaffSuggestions(getActiveOfficeBranch());
    const staff = Array.isArray(info?.staff) ? info.staff : [];
    if (!staff.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML =
      `<span style="font-size:11px;font-weight:700;color:#475569;">👷 ดึงชื่อช่างเข้าเวร (กะ ${escapeHtml(info.shiftCode || '-')}) :</span>` +
      staff
        .slice(0, 6)
        .map(
          (s) =>
            `<button type="button" class="pea-ir-chip" data-ir-act="pick-duty-reporter" data-staff-name="${escapeHtml(s.name)}" title="${escapeHtml(s.roleHint || '')}">⚡ ${escapeHtml(s.name)}</button>`
        )
        .join('');
  }

  function exportIncidentRegisterXlsxNow() {
    if (!root.PeaFieldSuite || typeof root.PeaFieldSuite.exportIncidentReportRegisterXlsx !== 'function') {
      notify('⚠️ โมดูลส่งออก Excel ยังไม่พร้อมใช้งาน');
      return null;
    }
    const items = getVisibleSavedReports();
    if (!items.length) {
      notify('ℹ️ ยังไม่มีรายการประวัติใบรายงานเหตุการณ์สำหรับส่งออก Excel');
      return null;
    }
    const res = root.PeaFieldSuite.exportIncidentReportRegisterXlsx(items, getActiveOfficeBranch());
    notify(`📊 ส่งออกทะเบียนคุม Excel (${res.rowCount} รายการ) เรียบร้อยแล้ว`);
    return res;
  }

  function archiveOldIncidentReportsNow() {
    if (!root.PeaFieldSuite || typeof root.PeaFieldSuite.archiveOldRecordsForDocType !== 'function') {
      return { archivedCount: 0 };
    }
    const allRaw = readAllSavedReportsMetaRaw();
    const out = root.PeaFieldSuite.archiveOldRecordsForDocType('ir', allRaw, {
      keepActiveMax: 60,
      forceArchiveOlderThanDays: 60
    });
    if (out.archivedCount > 0) {
      writeAllSavedReportsMeta(out.active);
      renderHistorySection();
      notify(`📦 ย้ายใบรายงานเก่าเข้าคลังรายไตรมาส ${out.archivedCount} รายการแล้ว (กด "คลังประวัติเก่า" เพื่อเปิดดูได้ตลอด)`);
    } else {
      notify('ℹ️ ประวัติปัจจุบันยังอยู่ในเกณฑ์ล่าสุด (รายการเกิน 60 วันจะถูกจัดเก็บเข้าคลังรายไตรมาส)');
    }
    return out;
  }

  function renderHistorySection() {
    const doc = root.document;
    if (!doc) return;
    const listBox = doc.getElementById('peaIrHistoryList');
    const countSpan = doc.getElementById('peaIrHistoryTotalText');
    const archBtn = doc.getElementById('peaIrBtnToggleArchiveView');
    if (!listBox) return;

    const archBuckets = root.PeaFieldSuite && typeof root.PeaFieldSuite.listArchiveBuckets === 'function'
      ? root.PeaFieldSuite.listArchiveBuckets('ir')
      : [];
    if (archBtn) {
      archBtn.textContent = state.showArchivedHistory
        ? '📂 กำลังรวมคลังประวัติเก่า (กดเพื่อซ่อน)'
        : `🗄️ คลังประวัติเก่า${archBuckets.length ? ` (${archBuckets.length} ไตรมาส)` : ''}`;
      archBtn.style.background = state.showArchivedHistory ? '#ede9fe' : '';
      archBtn.style.color = state.showArchivedHistory ? '#5b21b6' : '';
    }

    const items = getVisibleSavedReports();
    if (countSpan) countSpan.textContent = `${items.length} รายการ`;

    if (items.length === 0) {
      listBox.innerHTML =
        '<div style="padding:20px 12px;text-align:center;font-size:12.5px;color:#64748b;border:1px dashed #cbd5e1;border-radius:11px;background:#f8fafc;">' +
          (state.historySearch
            ? 'ไม่พบใบรายงานที่ตรงกับคำค้นหา'
            : 'ยังไม่มีใบรายงานที่บันทึกไว้ — เมื่อบันทึกแล้ว ผู้ใช้งานทั่วไปทุกคนในสังกัดจะเห็นและแก้ไขร่วมกันได้') +
        '</div>';
      return;
    }

    listBox.innerHTML = items
      .map((item) => {
        const isEditing = state.editingReportId === item.id;
        const archBadge = item.__archiveBucket
          ? `<span style="display:inline-block;margin-right:6px;padding:1px 6px;border-radius:6px;background:#f1f5f9;color:#475569;font-size:10.5px;font-weight:700;">🗄️ คลัง ${escapeHtml(item.__archiveBucket)}</span>`
          : '';
        const snippet = [item.causeText, item.locationText, item.actionText]
          .map((s) => String(s || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join(' · ')
          .slice(0, 160);
        const editorMeta = item.updatedBy
          ? ` · แก้ไขล่าสุดโดย ${escapeHtml(item.updatedBy)}${item.savedAtLabel ? ' (' + escapeHtml(item.savedAtLabel) + ')' : ''}`
          : '';
        return (
          `<div class="pea-ir-hist-item${isEditing ? ' is-editing' : ''}" data-report-id="${escapeHtml(item.id)}">` +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="pea-ir-hist-title">' +
                  `${archBadge}วันที่ ${escapeHtml(item.docDate || '-')} · ปฏิบัติงาน ${escapeHtml(item.workDate || '-')} (${escapeHtml(item.workTimeRange || '-')})` +
                '</div>' +
                '<div class="pea-ir-tabular pea-ir-hist-sub">' +
                  `${escapeHtml(item.toText || item.ownerGroup || '')} · ผู้รายงาน: ${escapeHtml(item.reporterName || '-')}${item.signatureDataUrl ? ' (✍️ เซ็นแล้ว)' : ''} · รูปแนบ ${Number(item.photoCount || 0)}/${MAX_PHOTOS} รูป${editorMeta}` +
                '</div>' +
              '</div>' +
            '</div>' +
            (snippet
              ? `<div class="pea-ir-hist-snippet">${escapeHtml(snippet)}</div>`
              : '') +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;">' +
              `<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:5px 10px;font-size:11.5px;" data-ir-act="edit-saved" data-id="${escapeHtml(item.id)}">✏️ แก้ไขข้อมูล/รูป</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-purple" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pdf-saved" data-id="${escapeHtml(item.id)}">📤 แชร์ PDF (A4)</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-blue" style="padding:5px 10px;font-size:11.5px;" data-ir-act="dl-pdf-saved" data-id="${escapeHtml(item.id)}">📥 โหลด PDF</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-line" style="padding:5px 10px;font-size:11.5px;" data-ir-act="copy-saved" data-id="${escapeHtml(item.id)}">📋 คัดลอกส่ง LINE</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-danger pea-ir-edit-only" style="padding:5px 10px;font-size:11.5px;" data-ir-act="delete-saved" data-id="${escapeHtml(item.id)}">🗑️ ลบ</button>` +
            '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function openConfirmModal(titleText, bodyText, confirmLabel, onConfirmFn) {
    const doc = root.document;
    if (!doc) return;
    let modal = doc.getElementById('peaIrConfirmModal');
    if (!modal) {
      modal = doc.createElement('div');
      modal.id = 'peaIrConfirmModal';
      modal.className = 'fixed inset-0 bg-slate-900/60 hidden z-[1400] flex items-center justify-center p-4 backdrop-blur-sm';
      modal.innerHTML =
        '<div style="background:#ffffff;border-radius:16px;max-width:360px;width:100%;padding:18px;box-shadow:0 20px 40px rgba(15,23,42,0.3);font-family:\'Sarabun\',sans-serif;">' +
          '<h3 id="peaIrConfirmTitle" style="font-size:15px;font-weight:700;color:#0f172a;margin:0 0 6px 0;"></h3>' +
          '<p id="peaIrConfirmBody" style="font-size:13px;color:#475569;line-height:1.5;margin:0 0 16px 0;"></p>' +
          '<div style="display:flex;justify-content:flex-end;gap:8px;">' +
            '<button type="button" id="peaIrConfirmCancelBtn" class="pea-ir-btn pea-ir-btn-ghost">ยกเลิก</button>' +
            '<button type="button" id="peaIrConfirmOkBtn" class="pea-ir-btn pea-ir-btn-danger">ยืนยัน</button>' +
          '</div>' +
        '</div>';
      doc.body.appendChild(modal);
      doc.getElementById('peaIrConfirmCancelBtn')?.addEventListener('click', () => {
        pendingConfirmAction = null;
        modal.classList.add('hidden');
      });
      doc.getElementById('peaIrConfirmOkBtn')?.addEventListener('click', () => {
        const fn = pendingConfirmAction;
        pendingConfirmAction = null;
        modal.classList.add('hidden');
        if (typeof fn === 'function') fn();
      });
    }
    doc.getElementById('peaIrConfirmTitle').textContent = titleText;
    doc.getElementById('peaIrConfirmBody').textContent = bodyText;
    doc.getElementById('peaIrConfirmOkBtn').textContent = confirmLabel || 'ยืนยัน';
    pendingConfirmAction = onConfirmFn;
    modal.classList.remove('hidden');
  }

  function openPhotoLightbox(photoIndex) {
    const doc = root.document;
    const ph = state.photos[photoIndex];
    if (!doc || !ph) return;
    let modal = doc.getElementById('peaIrLightboxModal');
    if (!modal) {
      modal = doc.createElement('div');
      modal.id = 'peaIrLightboxModal';
      modal.className = 'fixed inset-0 bg-slate-950/85 hidden z-[1450] flex flex-col items-center justify-center p-4';
      modal.innerHTML =
        '<div style="max-width:860px;width:100%;display:flex;flex-direction:column;align-items:center;gap:10px;">' +
          '<div style="width:100%;display:flex;justify-content:space-between;align-items:center;color:#ffffff;font-size:13px;font-weight:700;">' +
            '<span id="peaIrLightboxCaption"></span>' +
            '<button type="button" id="peaIrLightboxCloseBtn" class="pea-ir-btn pea-ir-btn-ghost" style="padding:5px 12px;">ปิด ✕</button>' +
          '</div>' +
          '<img id="peaIrLightboxImg" src="" alt="ภาพขยาย" style="max-height:78vh;max-width:100%;border-radius:10px;object-fit:contain;background:#0f172a;">' +
        '</div>';
      doc.body.appendChild(modal);
      modal.addEventListener('click', (ev) => {
        if (ev.target === modal || ev.target?.id === 'peaIrLightboxCloseBtn') {
          modal.classList.add('hidden');
        }
      });
    }
    doc.getElementById('peaIrLightboxImg').src = ph.dataUrl;
    doc.getElementById('peaIrLightboxCaption').textContent =
      `รูปที่ ${photoIndex + 1}/${MAX_PHOTOS}` + (ph.caption ? ` · ${ph.caption}` : '');
    modal.classList.remove('hidden');
  }

  // ================= Initial Workspace Mount inside #tab5 =================
  async function mountIncidentReportWorkspace() {
    const doc = root.document;
    if (!doc) return false;
    const mountEl = doc.getElementById('peaIncidentReportMount') || doc.getElementById('tab5');
    if (!mountEl) return false;
    installRealtimeSyncHooksOnce();
    if (state.mounted && doc.getElementById('peaIrCauseInput')) {
      updatePreviewScaleToFit();
      return true;
    }
    if (mountWorkspacePromise) {
      return mountWorkspacePromise;
    }

    mountWorkspacePromise = (async () => {
      injectStylesOnce();
      warmLogoDataUrlCache();
      ingestIncidentReportsFromTechLocMap();
      healSavedReportsTwinsAndCoordsLocal();
      await restoreDraftIfPresent();

    mountEl.innerHTML =
      '<div class="pea-ir-wrap space-y-4">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;">' +
          '<div>' +
            '<h2 style="font-size:16px;font-weight:700;color:#1e293b;margin:0;">📄 ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง</h2>' +
            '<p style="font-size:11.5px;color:#64748b;margin:2px 0 0 0;">ให้น้อง PR ช่วยร่าง/ตรวจทานภาษาราชการลงตาราง A4 ตามคำบอก หรือดึงข้อมูลจากรายการ รับแจ้ง และ TR/TL ตามสั่ง</p>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" id="peaIrBtnToggleSourcePicker" aria-expanded="false" class="pea-ir-btn pea-ir-btn-purple pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="toggle-source-picker">📥 เลือกดึงรายการ รับแจ้ง / TR/TL</button>' +
            '<button type="button" id="peaIrBtnToggleConsentCross" aria-expanded="false" class="pea-ir-btn pea-ir-btn-blue pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="toggle-consent-cross">🔄 ดึงจากหนังสือยินยอม (+รูป)</button>' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="import-tabs">⚡ ดึงฟอร์มที่พิมพ์ค้าง</button>' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="confirm-new">📄 เริ่มใบใหม่</button>' +
          '</div>' +
        '</div>' +

        '<div id="peaIrEditingBanner" class="hidden"></div>' +

        /* Cross-Document Picker: Pull from Damage Consent (หนังสือยินยอมชดใช้) + Photos */
        '<div id="peaIrConsentCrossPickerCard" class="pea-ir-card space-y-2.5 pea-ir-edit-only hidden" style="border-color:#c4b5fd;background:#faf5ff;">' +
          '<div class="pea-ir-section-title" style="flex-wrap:wrap;">' +
            '<span>🔄 ดึงข้อมูลเหตุชนเสา/ทรัพย์สิน + รูปถ่าย จากแท็บ "หนังสือยินยอมชดใช้"</span>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span id="peaIrConsentCrossCount" class="pea-ir-tabular" style="font-size:11.5px;color:#6d28d9;">0 รายการ</span>' +
              '<button type="button" class="pea-ir-chip" data-ir-act="toggle-consent-cross">ซ่อน ✕</button>' +
            '</div>' +
          '</div>' +
          '<div id="peaIrConsentCrossList" class="space-y-2" style="max-height:260px;overflow-y:auto;"></div>' +
        '</div>' +

        /* Collapsible Source Job Picker (รับแจ้ง & TR/TL) */
        '<div id="peaIrSourcePickerCard" class="pea-ir-card space-y-2.5 pea-ir-edit-only hidden">' +
          '<div class="pea-ir-section-title" style="flex-wrap:wrap;">' +
            '<span>📥 ดึงข้อมูลจากรายการ รับแจ้ง &amp; TR/TL ลงตาราง A4</span>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span id="peaIrSourceJobsCount" class="pea-ir-tabular" style="font-size:11.5px;color:#64748b;">0 รายการ</span>' +
              '<button type="button" class="pea-ir-chip" data-ir-act="toggle-source-picker">ซ่อน ✕</button>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div class="pea-ir-seg-bar" role="group" aria-label="กรองประเภทใบงานต้นทาง">' +
              '<button type="button" class="pea-ir-seg-btn is-active" data-ir-src-type="all">ทั้งหมด</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-type="outage">📞 รับแจ้ง</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-type="fault">⚡ TR/TL</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-type="draft">📝 ฟอร์มค้าง</button>' +
            '</div>' +
            '<div class="pea-ir-seg-bar" role="group" aria-label="กรองกะปฏิบัติงาน">' +
              '<button type="button" class="pea-ir-seg-btn is-active" data-ir-src-shift="">ทุกกะ</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-shift="1">กะ 1</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-shift="2">กะ 2</button>' +
              '<button type="button" class="pea-ir-seg-btn" data-ir-src-shift="3">กะ 3</button>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrSourceSearchInput"><span>ค้นหารายการใบงาน (เลขงาน, วงจร, สถานที่, อาการ, สาเหตุปิดงาน)</span></label>' +
            '<input type="search" id="peaIrSourceSearchInput" class="pea-ir-input" placeholder="เช่น งานที่ 1, วงจร F1, หมู่บ้าน, หม้อแปลง, กิ่งไม้...">' +
          '</div>' +
          '<div id="peaIrSourceJobsList" class="space-y-2" style="max-height:310px;overflow-y:auto;padding-right:2px;"></div>' +
        '</div>' +

        /* Nong PR Official Thai Memo Drafting & Proofreading Assistant */
        '<div id="peaIrNongPrCard" class="pea-ir-pr-box space-y-2.5 pea-ir-edit-only">' +
          '<div class="pea-ir-section-title" style="flex-wrap:wrap;">' +
            '<span>👩‍💼 น้องพีอา (น้อง PR) — ร่างและตรวจทานข้อความราชการลงตาราง A4</span>' +
            '<span style="font-size:11.5px;font-weight:500;color:#64748b;">พิมพ์/พูดตามคำบอก · สั่งดึงงาน · เกลาสำนวน กฟภ.</span>' +
          '</div>' +
          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrNongPrPromptInput"><span>คำบอกเหตุการณ์ หรือคำสั่งดึงรายการ (เว้นว่างได้หากต้องการกดตรวจทานข้อความที่กรอกไว้ในตาราง)</span></label>' +
            '<textarea id="peaIrNongPrPromptInput" rows="3" class="pea-ir-textarea" placeholder="เช่น เมื่อคืนวันที่ XX ธ.ค.25XX เวลา 02.30 น. ไฟดับหมู่บ้านXXXXXX พิกัด 13.XXXXXX, 101.XXXXXX หม้อแปลง 160 kVA ชำรุด เปลี่ยนหม้อแปลงใหม่ จ่ายไฟคืน 04.15 น. เลขใบงาน XXXXX หรือพิมพ์: ดึงงานรับแจ้งงานที่ 1 กะ 2 ลงตาราง"></textarea>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
            '<button type="button" id="peaIrBtnNongPrMic" class="pea-ir-btn pea-ir-btn-ghost" data-ir-act="nongpr-mic">🎤 พูดตามคำบอก</button>' +
            '<button type="button" id="peaIrBtnNongPrDraftLocal" class="pea-ir-btn pea-ir-btn-purple" data-ir-act="nongpr-draft-local">📐 จัดลงตารางตามคำบอก / สั่งดึงงาน</button>' +
            '<button type="button" id="peaIrBtnNongPrProofLocal" class="pea-ir-btn pea-ir-btn-ghost" data-ir-act="nongpr-proofread-local">🔍 ตรวจทานภาษาราชการในตาราง</button>' +
            '<button type="button" id="peaIrBtnNongPrAi" class="pea-ir-btn pea-ir-btn-blue" data-ir-act="nongpr-ai-assist">✨ ให้น้อง PR (AI) ร่าง/เกลา</button>' +
            '<button type="button" id="peaIrBtnNongPrUndo" class="pea-ir-btn pea-ir-btn-ghost hidden" data-ir-act="nongpr-undo">↩️ ย้อนค่าก่อนแก้</button>' +
          '</div>' +
          '<div id="peaIrNongPrResultBox" class="pea-ir-pr-result hidden" aria-live="polite"></div>' +
        '</div>' +

        /* Collapsible Document Header Settings */
        '<div class="pea-ir-card" style="padding:11px 13px;background:#f8fafc;">' +
          '<button type="button" id="peaIrToggleHeaderBtn" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;background:none;border:0;padding:0;cursor:pointer;text-align:left;">' +
            '<span style="font-size:12.5px;font-weight:700;color:#334155;">⚙️ หัวกระดาษ / สังกัด (ถึง-เรียน หผ.ปบ.) / ตำแหน่งผู้รายงาน</span>' +
            '<span id="peaIrHeaderSummaryHint" style="font-size:11.5px;color:#6d28d9;font-weight:700;">ปรับแก้ ▾</span>' +
          '</button>' +
          '<div id="peaIrHeaderFieldsDrawer" class="hidden" style="margin-top:12px;display:none;flex-direction:column;gap:10px;">' +
            '<div class="pea-ir-grid-2">' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrFromInput"><span>จาก (เว้นว่างได้ตามแบบ)</span></label>' +
                '<input type="text" id="peaIrFromInput" class="pea-ir-input" placeholder="เว้นว่างได้ หรือระบุหน่วยงาน">' +
              '</div>' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrToInput"><span>ถึง</span></label>' +
                '<input type="text" id="peaIrToInput" class="pea-ir-input" placeholder="เช่น หผ.ปบ.กฟส.บึง">' +
              '</div>' +
            '</div>' +
            '<div class="pea-ir-grid-2">' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrDocNoInput"><span>เลขที่ (เว้นว่างได้ตามแบบ)</span></label>' +
                '<input type="text" id="peaIrDocNoInput" class="pea-ir-input" placeholder="เว้นว่างได้">' +
              '</div>' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrDearInput"><span>เรียน</span></label>' +
                '<input type="text" id="peaIrDearInput" class="pea-ir-input" placeholder="เช่น หผ.ปบ.กฟส.บึง">' +
              '</div>' +
            '</div>' +
            '<div class="pea-ir-grid-2">' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrSubjectInput"><span>เรื่อง</span></label>' +
                '<input type="text" id="peaIrSubjectInput" class="pea-ir-input">' +
              '</div>' +
              '<div>' +
                '<label class="pea-ir-field-lbl" for="peaIrReporterRoleInput"><span>ตำแหน่งใต้ชื่อผู้รายงาน</span></label>' +
                '<input type="text" id="peaIrReporterRoleInput" class="pea-ir-input">' +
              '</div>' +
            '</div>' +
            '<div>' +
              '<label class="pea-ir-field-lbl" for="peaIrEndorseToInput"><span>เกษียนหนังสือมุมซ้ายล่าง: เรียน (เว้นว่างไว้เขียนมือได้)</span></label>' +
              '<input type="text" id="peaIrEndorseToInput" class="pea-ir-input" placeholder="เว้นว่างตามแบบมาตรฐาน">' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* Primary Red Variable Inputs (Fields 4, 5, 6, 7 strictly use censored placeholders) */
        '<div class="pea-ir-card space-y-3">' +
          '<div class="pea-ir-section-title">' +
            '<span>✍️ ข้อมูลที่ต้องกรอกในใบรายงาน (จุดข้อความสีแดงตามแบบ)</span>' +
          '</div>' +

          '<div class="pea-ir-grid-2">' +
            '<div>' +
              '<label class="pea-ir-field-lbl" for="peaIrDocDateInput"><span>1. วันที่รายงาน</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
              '<div style="display:flex;gap:6px;">' +
                '<input type="text" id="peaIrDocDateInput" class="pea-ir-input pea-ir-input-red" placeholder="เช่น 14 ธ.ค.2569">' +
                '<input type="date" id="peaIrDocDateNative" aria-label="เลือกวันที่รายงานจากปฏิทิน" style="width:38px;padding:0 6px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;cursor:pointer;">' +
              '</div>' +
            '</div>' +
            '<div>' +
              '<label class="pea-ir-field-lbl" for="peaIrWorkDateInput"><span>2. ปฏิบัติงานเมื่อวันที่</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
              '<div style="display:flex;gap:6px;">' +
                '<input type="text" id="peaIrWorkDateInput" class="pea-ir-input pea-ir-input-red" placeholder="เช่น 13 ธ.ค.2569">' +
                '<input type="date" id="peaIrWorkDateNative" aria-label="เลือกวันปฏิบัติงานจากปฏิทิน" style="width:38px;padding:0 6px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;cursor:pointer;">' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrWorkTimeInput"><span>3. เวลาที่ปฏิบัติงาน</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            '<input type="text" id="peaIrWorkTimeInput" class="pea-ir-input pea-ir-input-red" placeholder="เช่น 16:30น.-00.30น.">' +
            '<div class="pea-ir-edit-only" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">' +
              SHIFT_TIME_PRESETS.map((t) => `<button type="button" class="pea-ir-chip" data-ir-shift="${escapeHtml(t)}">🕒 ${escapeHtml(t)}</button>`).join('') +
            '</div>' +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrCauseInput"><span>4. สาเหตุ (ช่องตารางที่ 1)</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            `<textarea id="peaIrCauseInput" rows="4" class="pea-ir-textarea pea-ir-input-red" placeholder="${escapeHtml(CENSORED_CAUSE_PLACEHOLDER)}"></textarea>` +
          '</div>' +

          '<div>' +
            '<div class="pea-ir-field-lbl">' +
              '<label for="peaIrLocationInput">5. สถานที่เกิดเหตุ (ช่องตารางที่ 2)</label>' +
              '<div class="pea-ir-edit-only" style="display:flex;gap:5px;flex-wrap:wrap;">' +
                '<button type="button" class="pea-ir-chip" data-ir-act="gps-now">📍 พิกัดปัจจุบัน</button>' +
                '<button type="button" class="pea-ir-chip" data-ir-act="resolve-link">🔗 แปลงลิงก์เป็นพิกัด</button>' +
              '</div>' +
            '</div>' +
            `<textarea id="peaIrLocationInput" rows="3" class="pea-ir-textarea pea-ir-input-red" placeholder="${escapeHtml(CENSORED_LOCATION_PLACEHOLDER)}"></textarea>` +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrActionInput"><span>6. การแก้ไข (ช่องตารางที่ 3)</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            `<textarea id="peaIrActionInput" rows="5" class="pea-ir-textarea pea-ir-input-red" placeholder="${escapeHtml(CENSORED_ACTION_PLACEHOLDER)}"></textarea>` +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrReporterNameInput"><span>7. ชื่อผู้รายงาน</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            `<input type="text" id="peaIrReporterNameInput" class="pea-ir-input pea-ir-input-red" placeholder="${escapeHtml(CENSORED_REPORTER_PLACEHOLDER)}">` +
            '<div id="peaIrDutyCrewBar" class="pea-ir-edit-only" style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:6px;"></div>' +
          '</div>' +

          '<div class="pea-ir-edit-only" style="padding-top:4px;border-top:1px dashed #e2e8f0;">' +
            '<div class="pea-ir-field-lbl">' +
              '<span>8. ลายเซ็นอิเล็กทรอนิกส์ (หมึกสีน้ำเงิน · แสดงเหนือชื่อผู้รายงาน)</span>' +
              '<span id="peaIrSigStatusBadge" class="pea-ir-blue-tag">✍️ ยังไม่ได้เซ็น</span>' +
            '</div>' +
            '<div id="peaIrSigBox" class="pea-ir-sig-box">' +
              '<div class="pea-ir-sig-guide"></div>' +
              '<div class="pea-ir-sig-placeholder">' +
                '<span>🖊️ ใช้นิ้ว ปากกา หรือเมาส์เซ็นลายเซ็นสีน้ำเงินที่นี่</span>' +
                '<span style="font-size:11px;font-weight:400;color:#94a3b8;">(ลายเซ็นจะวางเหนือชื่อผู้รายงานบนหน้ากระดาษ A4 อัตโนมัติ)</span>' +
              '</div>' +
              '<canvas id="peaIrSigCanvas" class="pea-ir-sig-canvas" width="640" height="184" aria-label="ช่องเซ็นลายเซ็นอิเล็กทรอนิกส์สีน้ำเงิน"></canvas>' +
            '</div>' +
            '<input type="file" id="peaIrSigFileInput" accept="image/*" class="hidden">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;">' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" id="peaIrBtnSigUndo" class="pea-ir-chip" data-ir-act="sig-undo">↩️ ย้อนกลับ</button>' +
                '<button type="button" id="peaIrBtnSigClear" class="pea-ir-chip" data-ir-act="sig-clear">🧹 ล้างลายเซ็น</button>' +
                '<button type="button" class="pea-ir-chip" style="color:#1d4ed8;border-color:#93c5fd;background:#eff6ff;" data-ir-act="sig-expand">🔍 ขยายช่องเซ็น</button>' +
                '<button type="button" class="pea-ir-chip" data-ir-act="sig-upload">🖼️ นำเข้ารูปลายเซ็น</button>' +
              '</div>' +
              '<label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:#475569;cursor:pointer;">' +
                '<input type="checkbox" id="peaIrChkRememberSig" checked> จำลายเซ็นไว้ใช้ใบถัดไป' +
              '</label>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* 5-Photo Attachment Card */
        '<div class="pea-ir-card">' +
          '<div class="pea-ir-section-title" style="flex-wrap:wrap;">' +
            '<span>📷 รูปภาพประกอบใบรายงาน (แนบได้สูงสุด 5 รูป)</span>' +
            '<span id="peaIrPhotoCountLabel" class="pea-ir-tabular" style="font-size:12px;color:#6d28d9;">0/5 รูป</span>' +
          '</div>' +
          '<div class="pea-ir-edit-only" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;padding:6px 10px;border-radius:9px;background:#f8fafc;border:1px solid #e2e8f0;">' +
            '<label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#334155;cursor:pointer;">' +
              `<input type="checkbox" id="peaIrChkPhotoWatermark"${isWatermarkAutoEnabled() ? ' checked' : ''}> 📍 ประทับตรา วันเวลา + พิกัด GPS + ชื่อ กฟภ. มุมขวาล่างรูปอัตโนมัติ` +
            '</label>' +
            '<button type="button" class="pea-ir-chip" data-ir-act="stamp-existing-photos">📍 ประทับตรารูปที่แนบแล้ว</button>' +
          '</div>' +
          '<div id="peaIrPhotoDropzone" class="pea-ir-dropzone pea-ir-edit-only" style="margin-top:8px;">' +
            '<input type="file" id="peaIrPhotoMultiInput" accept="image/*" multiple class="hidden">' +
            '<input type="file" id="peaIrPhotoCameraInput" accept="image/*" capture="environment" class="hidden">' +
            '<input type="file" id="peaIrPhotoReplaceInput" accept="image/*" class="hidden">' +
            '<div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="pea-ir-btn pea-ir-btn-purple" data-ir-act="pick-photos">🖼️ เลือกรูปภาพ (สูงสุด 5 รูป)</button>' +
              '<button type="button" class="pea-ir-btn pea-ir-btn-ghost" data-ir-act="take-photo">📸 ถ่ายรูปหน้างาน</button>' +
            '</div>' +
            '<div style="font-size:11px;color:#64748b;margin-top:6px;">บนคอมสามารถลากไฟล์รูปมาวาง หรือกดวางรูป (Ctrl+V) ได้ และแก้ไข/เปลี่ยนรูปภายหลังได้ตลอด</div>' +
          '</div>' +
          '<div id="peaIrPhotoSlotsGrid" class="pea-ir-photo-slots"></div>' +
        '</div>' +

        /* Save & Export PDF / LINE Action Center */
        '<div class="pea-ir-card space-y-2.5" style="background:#f8fafc;">' +
          '<div class="pea-ir-section-title">' +
            '<span>📤 บันทึก &amp; ส่งออกไฟล์ PDF (A4) / ส่งผ่าน LINE</span>' +
          '</div>' +
          '<div class="pea-ir-action-grid">' +
            '<button type="button" id="peaIrBtnPrimarySave" class="pea-ir-btn pea-ir-btn-green pea-ir-edit-only" data-ir-act="save-report">💾 บันทึกใบรายงาน</button>' +
            '<button type="button" id="peaIrBtnSharePdf" class="pea-ir-btn pea-ir-btn-purple" data-ir-act="share-pdf">📤 ส่งออก PDF (A4) / ส่ง LINE</button>' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-line" data-ir-act="copy-line-text">📋 คัดลอกข้อความส่ง LINE</button>' +
            '<button type="button" id="peaIrBtnCopyImagePc" class="pea-ir-btn pea-ir-btn-blue" data-ir-act="copy-line-image">🖼️ คัดลอกรูปส่ง LINE (คอม)</button>' +
            '<button type="button" id="peaIrBtnDownloadPdf" class="pea-ir-btn pea-ir-btn-ghost" data-ir-act="download-pdf">📥 ดาวน์โหลด PDF (A4)</button>' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-ghost" data-ir-act="print-a4">🖨️ พิมพ์กระดาษ A4</button>' +
          '</div>' +
        '</div>' +

        /* Live Scaled Official A4 Preview */
        '<div class="pea-ir-card space-y-2.5">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
            '<span style="font-size:13px;font-weight:700;color:#1e293b;">👁️ ตัวอย่างเอกสารจริง ขนาด A4</span>' +
            '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11.5px;color:#475569;">' +
              '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">' +
                '<input type="checkbox" id="peaIrChkPreviewRed" checked> ไฮไลต์สีแดงจุดที่แก้ไขบนจอ' +
              '</label>' +
              '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;">' +
                '<input type="checkbox" id="peaIrChkExportRed"> ใช้หมึกแดงตอนออก PDF' +
              '</label>' +
            '</div>' +
          '</div>' +
          '<div id="peaIrPreviewOuter" class="pea-ir-preview-outer"></div>' +
        '</div>' +

        /* Shared Reports History (Visible & Editable by all General Users) */
        '<div class="pea-ir-card space-y-3">' +
          '<div class="pea-ir-section-title" style="flex-wrap:wrap;">' +
            '<span>🗂️ ประวัติใบรายงานเหตุการณ์ (ผู้ใช้งานทั่วไปทุกคนดูและแก้ไขร่วมกันได้)</span>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span id="peaIrHistoryTotalText" class="pea-ir-tabular" style="font-size:11.5px;color:#64748b;">0 รายการ</span>' +
              '<button type="button" class="pea-ir-chip" style="color:#166534;border-color:#86efac;background:#f0fdf4;" data-ir-act="export-ir-xlsx">📊 ส่งออกทะเบียนคุม Excel</button>' +
              '<button type="button" id="peaIrBtnToggleArchiveView" class="pea-ir-chip" data-ir-act="toggle-ir-archive-view">🗄️ คลังประวัติเก่า</button>' +
              '<button type="button" class="pea-ir-chip pea-ir-edit-only" data-ir-act="run-ir-archive-now">📦 จัดเก็บเข้าคลัง</button>' +
              '<button type="button" id="peaIrBtnSyncHistory" class="pea-ir-chip" data-ir-act="sync-history">🔄 ซิงค์ประวัติ</button>' +
            '</div>' +
          '</div>' +
          '<input type="search" id="peaIrHistorySearchInput" class="pea-ir-input" placeholder="🔍 ค้นหาวันที่, สาเหตุ, สถานที่, เลขใบงาน, ชื่อผู้รายงาน...">' +
          '<div id="peaIrHistoryList" class="space-y-2"></div>' +
        '</div>' +
      '</div>';

    state.mounted = true;
    populateInputsFromState();
    bindWorkspaceEvents(mountEl);
    syncMainSignaturePadFromState();
    renderEditingBanner();
    renderConsentCrossPickerSection();
    renderDutyRosterCrewChips();
    renderSourceJobPickerSection();
    renderNongPrAssistantFeedback();
    renderPhotosSection();
    renderLivePreview();
    renderHistorySection();

    if (typeof root.ResizeObserver === 'function') {
      try { previewResizeObserver?.disconnect?.(); } catch (_e) {}
      previewResizeObserver = new root.ResizeObserver(() => updatePreviewScaleToFit());
      const outer = doc.getElementById('peaIrPreviewOuter');
      if (outer) previewResizeObserver.observe(outer);
    } else {
      root.addEventListener?.('resize', updatePreviewScaleToFit, { passive: true });
    }

      flushPendingIncidentReportShards().catch(() => {});
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.flushOfflinePhotoSyncQueue === 'function') {
        root.PeaFieldSuite.flushOfflinePhotoSyncQueue().catch(() => {});
      }
      pullLatestIncidentReportsFromCloud(false).catch(() => {});

      return true;
    })();

    try {
      return await mountWorkspacePromise;
    } finally {
      mountWorkspacePromise = null;
    }
  }

  function bindWorkspaceEvents(mountEl) {
    const doc = root.document;
    if (!doc || !mountEl) return;

    const textInputIds = [
      'peaIrFromInput', 'peaIrToInput', 'peaIrDocNoInput', 'peaIrDocDateInput',
      'peaIrSubjectInput', 'peaIrDearInput', 'peaIrWorkDateInput', 'peaIrWorkTimeInput',
      'peaIrCauseInput', 'peaIrLocationInput', 'peaIrActionInput',
      'peaIrReporterNameInput', 'peaIrReporterRoleInput', 'peaIrEndorseToInput'
    ];
    textInputIds.forEach((id) => {
      const el = doc.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        if (id === 'peaIrToInput') {
          const dearEl = doc.getElementById('peaIrDearInput');
          if (dearEl && (!dearEl.value.trim() || dearEl.value.trim() === state.form.toText)) {
            dearEl.value = el.value;
          }
        }
        syncFormStateFromInputs();
        renderLivePreview();
        scheduleDraftSave();
      });
    });

    doc.getElementById('peaIrDocDateNative')?.addEventListener('change', (ev) => {
      const formatted = convertIsoDateToThaiShort(ev.target.value);
      if (formatted) {
        state.form.docDate = formatted;
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
      }
    });
    doc.getElementById('peaIrWorkDateNative')?.addEventListener('change', (ev) => {
      const formatted = convertIsoDateToThaiShort(ev.target.value);
      if (formatted) {
        state.form.workDate = formatted;
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
      }
    });

    doc.getElementById('peaIrToggleHeaderBtn')?.addEventListener('click', () => {
      state.headerExpanded = !state.headerExpanded;
      const drawer = doc.getElementById('peaIrHeaderFieldsDrawer');
      const hint = doc.getElementById('peaIrHeaderSummaryHint');
      if (drawer) {
        drawer.classList.toggle('hidden', !state.headerExpanded);
        drawer.style.display = state.headerExpanded ? 'flex' : 'none';
      }
      if (hint) hint.textContent = state.headerExpanded ? 'ซ่อน ▴' : 'ปรับแก้ ▾';
    });

    doc.getElementById('peaIrChkPreviewRed')?.addEventListener('change', (ev) => {
      state.highlightRedOnPreview = Boolean(ev.target.checked);
      renderLivePreview();
    });
    doc.getElementById('peaIrChkExportRed')?.addEventListener('change', (ev) => {
      state.exportRedInk = Boolean(ev.target.checked);
    });

    doc.getElementById('peaIrHistorySearchInput')?.addEventListener('input', (ev) => {
      state.historySearch = String(ev.target.value || '');
      renderHistorySection();
    });

    doc.getElementById('peaIrSourceSearchInput')?.addEventListener('input', (ev) => {
      state.sourceSearchQuery = String(ev.target.value || '');
      renderSourceJobPickerSection();
    });

    const nongPrPromptEl = doc.getElementById('peaIrNongPrPromptInput');
    if (nongPrPromptEl) {
      nongPrPromptEl.value = state.nongPrPrompt || '';
      nongPrPromptEl.addEventListener('input', (ev) => {
        state.nongPrPrompt = String(ev.target.value || '');
      });
    }

    const multiInput = doc.getElementById('peaIrPhotoMultiInput');
    const camInput = doc.getElementById('peaIrPhotoCameraInput');
    const repInput = doc.getElementById('peaIrPhotoReplaceInput');
    const sigFileInput = doc.getElementById('peaIrSigFileInput');
    const sigCanvas = doc.getElementById('peaIrSigCanvas');
    const sigBox = doc.getElementById('peaIrSigBox');

    if (sigCanvas) {
      attachInteractiveSignatureCanvas(
        sigCanvas,
        sigBox,
        () => sigPadBaseDataUrl,
        () => sigPadStrokes,
        () => commitMainSignaturePadToState()
      );
    }

    sigFileInput?.addEventListener('change', async (ev) => {
      const f = ev.target.files?.[0];
      if (f) await handleSignatureImageUpload(f);
      ev.target.value = '';
    });

    doc.getElementById('peaIrChkRememberSig')?.addEventListener('change', (ev) => {
      state.rememberSignature = Boolean(ev.target.checked);
      rememberSignerDefaults(state.form.reporterName, state.form.reporterRole, state.form.signatureDataUrl);
    });

    multiInput?.addEventListener('change', async (ev) => {
      await handlePhotoFilesSelected(ev.target.files, -1);
      ev.target.value = '';
    });
    camInput?.addEventListener('change', async (ev) => {
      await handlePhotoFilesSelected(ev.target.files, -1);
      ev.target.value = '';
    });
    repInput?.addEventListener('change', async (ev) => {
      const idx = replacePhotoIndexTarget;
      replacePhotoIndexTarget = -1;
      await handlePhotoFilesSelected(ev.target.files, idx);
      ev.target.value = '';
    });

    const dropzone = doc.getElementById('peaIrPhotoDropzone');
    if (dropzone) {
      dropzone.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        dropzone.classList.add('drag-over');
      });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
      dropzone.addEventListener('drop', async (ev) => {
        ev.preventDefault();
        dropzone.classList.remove('drag-over');
        if (ev.dataTransfer?.files?.length) {
          await handlePhotoFilesSelected(ev.dataTransfer.files, -1);
        }
      });
    }

    doc.getElementById('peaIrChkPhotoWatermark')?.addEventListener('change', (ev) => {
      const enabled = Boolean(ev.target.checked);
      if (root.PeaFieldSuite && typeof root.PeaFieldSuite.setWatermarkPreference === 'function') {
        root.PeaFieldSuite.setWatermarkPreference(enabled);
      }
      notify(enabled ? '📍 เปิดประทับตรา วันเวลา + GPS บนรูปใหม่แล้ว' : 'ปิดประทับตรารูปอัตโนมัติแล้ว');
    });

    // Bind delegated mountEl listeners strictly ONCE even if mountEl.innerHTML is ever rebuilt
    if (mountEl.__peaIrDelegatedBound) return;
    mountEl.__peaIrDelegatedBound = true;

    mountEl.addEventListener('paste', async (ev) => {
      if (isViewerReadOnly()) return;
      const items = Array.from(ev.clipboardData?.items || []);
      const imgFiles = items
        .filter((it) => it && it.kind === 'file' && /^image\//i.test(it.type || ''))
        .map((it) => it.getAsFile())
        .filter(Boolean);
      if (imgFiles.length > 0) {
        ev.preventDefault();
        await handlePhotoFilesSelected(imgFiles, -1);
      }
    });

    mountEl.addEventListener('input', (ev) => {
      const target = ev.target;
      if (target && target.hasAttribute('data-ir-photo-cap')) {
        const idx = parseInt(target.getAttribute('data-ir-photo-cap'), 10);
        if (!isNaN(idx)) updatePhotoCaption(idx, target.value);
      }
    });

    mountEl.addEventListener('click', async (ev) => {
      const shiftBtn = ev.target?.closest?.('[data-ir-shift]');
      if (shiftBtn) {
        state.form.workTimeRange = shiftBtn.getAttribute('data-ir-shift') || '';
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
        return;
      }

      const srcTypeBtn = ev.target?.closest?.('[data-ir-src-type]');
      if (srcTypeBtn) {
        state.sourceFilterType = srcTypeBtn.getAttribute('data-ir-src-type') || 'all';
        renderSourceJobPickerSection();
        return;
      }

      const srcShiftBtn = ev.target?.closest?.('[data-ir-src-shift]');
      if (srcShiftBtn) {
        state.sourceFilterShift = srcShiftBtn.getAttribute('data-ir-src-shift') || '';
        renderSourceJobPickerSection();
        return;
      }

      const actEl = ev.target?.closest?.('[data-ir-act]');
      if (!actEl) return;
      const act = actEl.getAttribute('data-ir-act');

      if (act === 'toggle-source-picker') {
        state.sourcePickerOpen = !state.sourcePickerOpen;
        renderSourceJobPickerSection();
        return;
      } else if (act === 'toggle-consent-cross') {
        state.consentCrossPickerOpen = !state.consentCrossPickerOpen;
        renderConsentCrossPickerSection();
        return;
      } else if (act === 'pull-consent-record') {
        await pullFromDamageConsentRecord(actEl.getAttribute('data-dc-id'));
        return;
      } else if (act === 'pick-duty-reporter') {
        const staffName = String(actEl.getAttribute('data-staff-name') || '').trim();
        if (staffName) {
          syncFormStateFromInputs();
          state.form.reporterName = staffName;
          populateInputsFromState();
          renderLivePreview();
          scheduleDraftSave();
          notify(`👷 เลือกชื่อผู้รายงานจากตารางเวร: ${staffName}`);
        }
        return;
      } else if (act === 'stamp-existing-photos') {
        await stampAllAttachedIncidentPhotos();
        return;
      } else if (act === 'export-ir-xlsx') {
        exportIncidentRegisterXlsxNow();
        return;
      } else if (act === 'toggle-ir-archive-view') {
        state.showArchivedHistory = !state.showArchivedHistory;
        renderHistorySection();
        return;
      } else if (act === 'run-ir-archive-now') {
        archiveOldIncidentReportsNow();
        return;
      } else if (act === 'pull-job-replace') {
        pullSourceJobIntoForm(actEl.getAttribute('data-uid'), { mergeWithExisting: false });
        return;
      } else if (act === 'pull-job-merge') {
        pullSourceJobIntoForm(actEl.getAttribute('data-uid'), { mergeWithExisting: true });
        return;
      } else if (act === 'pull-job-ai') {
        const uid = String(actEl.getAttribute('data-uid') || '');
        if (uid) {
          await assistWithNongPr({
            mode: 'pull_and_draft',
            sourceJobUids: [uid],
            preferEngine: 'ai',
            mergePulled: false
          });
        }
        return;
      } else if (act === 'nongpr-mic') {
        toggleNongPrSpeechDictation();
        return;
      } else if (act === 'nongpr-draft-local') {
        await assistWithNongPr({ preferEngine: 'local' });
        return;
      } else if (act === 'nongpr-proofread-local') {
        await assistWithNongPr({ mode: 'proofread_official', dictationText: '', preferEngine: 'local' });
        return;
      } else if (act === 'nongpr-ai-assist') {
        await assistWithNongPr({ preferEngine: 'ai' });
        return;
      } else if (act === 'nongpr-fallback-local') {
        const pending = state.nongPrLastResult?.pendingFallbackParams || {};
        await assistWithNongPr({
          mode: pending.mode,
          dictationText: pending.dictationText,
          sourceJobUids: pending.selectedJobUids,
          mergePulled: pending.mergePulled,
          preferEngine: 'local'
        });
        return;
      } else if (act === 'nongpr-undo') {
        undoLastNongPrChange();
        return;
      } else if (act === 'pick-photos') {
        doc.getElementById('peaIrPhotoMultiInput')?.click();
      } else if (act === 'take-photo') {
        doc.getElementById('peaIrPhotoCameraInput')?.click();
      } else if (act === 'replace-photo') {
        replacePhotoIndexTarget = parseInt(actEl.getAttribute('data-idx'), 10);
        doc.getElementById('peaIrPhotoReplaceInput')?.click();
      } else if (act === 'remove-photo') {
        removePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10));
      } else if (act === 'move-photo-prev') {
        movePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10), -1);
      } else if (act === 'move-photo-next') {
        movePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10), 1);
      } else if (act === 'zoom-photo') {
        openPhotoLightbox(parseInt(actEl.getAttribute('data-idx'), 10));
      } else if (act === 'sig-undo') {
        undoLastSignatureStroke();
      } else if (act === 'sig-clear') {
        clearSignature(true);
        notify('🧹 ล้างลายเซ็นอิเล็กทรอนิกส์แล้ว');
      } else if (act === 'sig-expand') {
        openExpandedSignatureModal();
      } else if (act === 'sig-upload') {
        doc.getElementById('peaIrSigFileInput')?.click();
      } else if (act === 'save-report') {
        await saveCurrentReport(false);
      } else if (act === 'save-as-new') {
        await saveCurrentReport(true);
      } else if (act === 'new-report') {
        await resetToNewReport();
      } else if (act === 'confirm-new') {
        const hasDraft = Boolean(
          state.form.causeText.trim() ||
            state.form.locationText.trim() ||
            state.form.actionText.trim() ||
            state.photos.length > 0
        );
        if (!hasDraft || state.editingReportId) {
          await resetToNewReport();
        } else {
          openConfirmModal(
            'เริ่มใบรายงานฉบับใหม่',
            'ต้องการล้างข้อความและรูปภาพที่กำลังพิมพ์ค้างไว้ เพื่อเริ่มใบรายงานฉบับใหม่หรือไม่?',
            'ล้างและเริ่มใบใหม่',
            () => resetToNewReport()
          );
        }
      } else if (act === 'import-tabs') {
        importFromMainTabsQuick();
      } else if (act === 'gps-now') {
        await fillCurrentDeviceGpsIntoLocation();
      } else if (act === 'resolve-link') {
        await resolveShortMapLinkInLocation();
      } else if (act === 'share-pdf') {
        syncFormStateFromInputs();
        await exportOrSharePdf('share');
      } else if (act === 'download-pdf') {
        syncFormStateFromInputs();
        await exportOrSharePdf('download');
      } else if (act === 'copy-line-text') {
        syncFormStateFromInputs();
        await copyFormattedLineText();
      } else if (act === 'copy-line-image') {
        syncFormStateFromInputs();
        await copyReportImageForLinePc();
      } else if (act === 'print-a4') {
        syncFormStateFromInputs();
        printOfficialA4();
      } else if (act === 'sync-history') {
        await flushPendingIncidentReportShards();
        await pullLatestIncidentReportsFromCloud(true);
        renderHistorySection();
        notify('🔄 ซิงค์ประวัติใบรายงานเหตุการณ์ล่าสุดเรียบร้อยแล้ว');
      } else if (act === 'edit-saved') {
        await loadSavedReportForEdit(actEl.getAttribute('data-id'));
      } else if (act === 'pdf-saved' || act === 'dl-pdf-saved') {
        const id = String(actEl.getAttribute('data-id') || '');
        const rec = readAllSavedReportsMeta().find((r) => r.id === id);
        if (rec) {
          const needsCloudPhotoDownload =
            Array.isArray(rec.photoCaptions) &&
            rec.photoCaptions.some((pc) => pc && pc.driveFileId) &&
            !ramPhotoCache.has(rec.id);
          if (needsCloudPhotoDownload) {
            notify('⏳ กำลังดึงรูปภาพประกอบจากคลาวด์เพื่อสร้างไฟล์ PDF...');
          }
          const recPhotos = await loadPhotosForRecord(rec.id, rec.photoCaptions, rec.ownerGroup);
          await exportOrSharePdf(act === 'dl-pdf-saved' ? 'download' : 'share', rec, recPhotos);
        }
      } else if (act === 'copy-saved') {
        const id = String(actEl.getAttribute('data-id') || '');
        const rec = readAllSavedReportsMeta().find((r) => r.id === id);
        if (rec) {
          const recPhotos = await loadPhotosForRecord(rec.id, rec.photoCaptions, rec.ownerGroup);
          await copyFormattedLineText(rec, recPhotos);
        }
      } else if (act === 'delete-saved') {
        const id = String(actEl.getAttribute('data-id') || '');
        openConfirmModal(
          'ลบใบรายงานเหตุการณ์',
          'ต้องการลบใบรายงานฉบับนี้และรูปภาพที่แนบไว้ออกจากประวัติหรือไม่?',
          'ลบใบรายงาน',
          () => deleteSavedReportById(id)
        );
      }
    });
  }

  async function onTabActivated() {
    const activeBranch = getActiveOfficeBranch();
    if (!state.editingReportId && state.form.ownerGroup !== activeBranch && !state.form.causeText.trim()) {
      const nextRecip = buildDefaultRecipientForBranch(activeBranch);
      state.form.ownerGroup = activeBranch;
      state.form.toText = nextRecip;
      state.form.dearText = nextRecip;
    }
    ingestIncidentReportsFromTechLocMap();
    await mountIncidentReportWorkspace();
    populateInputsFromState();
    renderConsentCrossPickerSection();
    renderDutyRosterCrewChips();
    renderSourceJobPickerSection();
    renderNongPrAssistantFeedback();
    renderHistorySection();
    pullLatestIncidentReportsFromCloud(false).catch(() => {});
    safeSetTimeout(updatePreviewScaleToFit, 40);
  }

  function openIncidentReportTab() {
    if (typeof root.switchTab === 'function') {
      root.switchTab('tab5');
    }
    return onTabActivated();
  }

  const PeaIncidentReport = {
    MAX_PHOTOS,
    PHOTOS_PER_A4_PAGE,
    MEMO_FONT_PT,
    MEMO_FONT_PX,
    SIGNATURE_BLUE_HEX,
    SIGNATURE_BLUE_RGB,
    META_STORAGE_KEY,
    CLOUD_SHARD_PREFIX,
    CENSORED_CAUSE_PLACEHOLDER,
    CENSORED_LOCATION_PLACEHOLDER,
    CENSORED_ACTION_PLACEHOLDER,
    CENSORED_REPORTER_PLACEHOLDER,
    normalizeSignatureDataUrl,
    convertCanvasOrImageToBlueCroppedPng,
    setSignatureDataUrl,
    clearSignature,
    undoLastSignatureStroke,
    hasSignature: () => Boolean(state.form.signatureDataUrl),
    openExpandedSignatureModal,
    formatThaiShortDate,
    convertIsoDateToThaiShort,
    convertSlashThaiDateToShort,
    extractCoordinatesFromText,
    dedupeLocationCoordLines,
    upsertCoordIntoLocationText,
    formalizePeaOfficialProseText,
    listBranchSourceJobs,
    matchSourceJobsByCommandText,
    convertSourceJobsToOfficialMemoFields,
    evaluateOfficialMemoCompleteness,
    parseDictationIntoOfficialMemoFields,
    proofreadExistingOfficialMemoFields,
    draftOrProofreadOfficialMemoLocal,
    resolveSharedBranchAiKeyFromMap,
    getSharedBranchAiKey,
    runStaticHostNongPrIncidentAiFallback,
    pullSourceJobIntoForm,
    pullFromDamageConsentRecord,
    exportIncidentRegisterXlsxNow,
    archiveOldIncidentReportsNow,
    stampAllAttachedIncidentPhotos,
    assistWithNongPr,
    undoLastNongPrChange,
    toggleNongPrSpeechDictation,
    collapseAccidentalDuplicateTwins,
    healSavedReportsTwinsAndCoordsLocal,
    fillCurrentDeviceGpsIntoLocation,
    chunkPhotosForA4Pages,
    buildLineReportText,
    buildOfficialMemoPage1Html,
    buildPhotoAttachmentPagesHtml,
    buildPhotoAttachmentPage2Html,
    renderMemoPage1Canvas2D,
    waitForFontsReadySafe,
    renderPhotoAttachmentPagesCanvases2D,
    renderPhotosPage2Canvas2D,
    renderSheetsToCanvases,
    countCanvasNonWhiteInkPixels,
    encodeCanvasesToA4PdfBlob,
    generateA4PdfBlob,
    compactBranchRecordsForCloudQuota,
    mergeIncidentReportRecords,
    ingestIncidentReportsFromTechLocMap,
    pushBranchIncidentReportsShardToCloud,
    pullLatestIncidentReportsFromCloud,
    waitForCloudSync: () => lastCloudSyncPromise,
    mountIncidentReportWorkspace,
    onTabActivated,
    openIncidentReportTab,
    saveCurrentReport,
    loadSavedReportForEdit,
    deleteSavedReportById,
    resetToNewReport,
    addPhotoDataUrls,
    removePhotoSlot,
    movePhotoSlot,
    updatePhotoCaption,
    copyFormattedLineText,
    copyReportImageForLinePc,
    exportOrSharePdf,
    printOfficialA4,
    getVisibleSavedReports,
    getStateSnapshot: () => ({
      mounted: state.mounted,
      editingReportId: state.editingReportId,
      editingBaseUpdatedAt: state.editingBaseUpdatedAt,
      showArchivedHistory: state.showArchivedHistory,
      rememberSignature: state.rememberSignature,
      sourcePickerOpen: state.sourcePickerOpen,
      consentCrossPickerOpen: state.consentCrossPickerOpen,
      hasUndoSnapshot: Boolean(state.nongPrUndoSnapshot),
      nongPrLastResult: state.nongPrLastResult ? { ...state.nongPrLastResult } : null,
      form: { ...state.form },
      photos: state.photos.map((p) => ({ ...p }))
    }),
    setFormFieldsForProgrammaticUse: (patch) => {
      state.form = normalizeFormPayload({ ...state.form, ...(patch || {}) });
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'signatureDataUrl')) {
        sigPadBaseDataUrl = state.form.signatureDataUrl || '';
        sigPadStrokes = [];
        const canvas = root.document?.getElementById('peaIrSigCanvas');
        if (canvas) paintNormalizedStrokesOnCanvas(canvas, sigPadBaseDataUrl, sigPadStrokes);
        updateSignatureUiStatus();
      }
      populateInputsFromState();
      renderLivePreview();
      scheduleDraftSave();
    }
  };

  root.PeaIncidentReport = PeaIncidentReport;
  root.openIncidentReportTab = openIncidentReportTab;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PeaIncidentReport;
  }

  installRealtimeSyncHooksOnce();

  // Auto-mount if loaded while #tab5 is already active in DOM
  if (root.document?.getElementById('tab5')?.classList?.contains('active')) {
    onTabActivated();
  }
})(typeof window !== 'undefined' ? window : globalThis);
