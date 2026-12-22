(function (root) {
  'use strict';

  const MAX_PHOTOS = 5;
  const META_STORAGE_KEY = 'elec_incident_reports_meta_v1';
  const DRAFT_STORAGE_KEY = 'elec_incident_report_draft_v1';
  const REPORTER_DEFAULT_KEY = 'elec_incident_report_default_signer_v1';
  const PHOTO_FALLBACK_STORAGE_KEY = 'elec_incident_reports_photos_fb_v1';
  const MEDIA_IDB_NAME = 'pea_incident_reports_media_v1';
  const MEDIA_IDB_STORE = 'report_photos';
  const DRAFT_MEDIA_ID = '__active_draft__';

  const HTML2PDF_PRIMARY_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
  const HTML2PDF_FALLBACK_CDN = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js';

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
  let mediaDbPromise = null;
  let html2PdfLoadPromise = null;
  let cachedLogoDataUrl = '';
  let previewResizeObserver = null;
  let draftSaveTimer = null;
  let replacePhotoIndexTarget = -1;
  let pendingConfirmAction = null;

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

  const state = {
    mounted: false,
    editingReportId: '',
    editingSavedAt: '',
    highlightRedOnPreview: true,
    exportRedInk: false,
    headerExpanded: false,
    historySearch: '',
    isBusyExporting: false,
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
        const g = String(root.PeaCore.getCurrentUserGroup() || '').trim();
        if (g && g.toLowerCase() !== 'admin' && g !== '__ALL__') return g;
      }
      if (root.localStorage) {
        const cur = String(root.localStorage.getItem('elec_app_current_group') || '').trim();
        if (cur && cur.toLowerCase() !== 'admin' && cur !== '__ALL__') return cur;
        const last = String(root.localStorage.getItem('elec_last_logged_group_name') || '').trim();
        if (last && last.toLowerCase() !== 'admin' && last !== '__ALL__') return last;
      }
    } catch (_e) {}
    return 'กฟส.บึง';
  }

  function isAdminUser() {
    try {
      if (typeof root.isCurrentUserAdmin === 'function') return Boolean(root.isCurrentUserAdmin());
      const role = String(root.localStorage?.getItem('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
      return role === 'admin';
    } catch (_e) {
      return false;
    }
  }

  function isViewerReadOnly() {
    try {
      if (root.document?.body?.classList?.contains('role-viewer-readonly')) return true;
      const role = String(root.localStorage?.getItem('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
      return role === 'viewer';
    } catch (_e) {
      return false;
    }
  }

  function buildDefaultRecipientForBranch(branchName) {
    const clean = String(branchName || '').trim() || 'กฟส.บึง';
    if (/^หผ\./.test(clean) || /^ผจก\./.test(clean)) return clean;
    return `หผ.ปบ.${clean}`;
  }

  function readRememberedSigner() {
    try {
      const raw = root.localStorage?.getItem(REPORTER_DEFAULT_KEY);
      if (!raw) return { reporterName: '', reporterRole: DEFAULT_REPORTER_ROLE };
      const parsed = JSON.parse(raw);
      return {
        reporterName: String(parsed?.reporterName || '').trim(),
        reporterRole: String(parsed?.reporterRole || DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE
      };
    } catch (_e) {
      return { reporterName: '', reporterRole: DEFAULT_REPORTER_ROLE };
    }
  }

  function rememberSignerDefaults(reporterName, reporterRole) {
    try {
      const cleanName = String(reporterName || '').trim();
      const cleanRole = String(reporterRole || DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE;
      if (!cleanName && cleanRole === DEFAULT_REPORTER_ROLE) return;
      root.localStorage?.setItem(
        REPORTER_DEFAULT_KEY,
        JSON.stringify({ reporterName: cleanName, reporterRole: cleanRole })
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
    const branch = String(branchOverride || getActiveOfficeBranch()).trim() || 'กฟส.บึง';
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
      endorseToText: ''
    };
  }

  function normalizeFormPayload(raw, fallbackBranch) {
    const base = createDefaultFormState(raw?.ownerGroup || fallbackBranch);
    if (!raw || typeof raw !== 'object') return base;
    return {
      ownerGroup: String(raw.ownerGroup || base.ownerGroup).trim() || base.ownerGroup,
      fromText: String(raw.fromText ?? '').trim(),
      toText: String(raw.toText ?? base.toText).trim() || base.toText,
      docNo: String(raw.docNo ?? '').trim(),
      docDate: String(raw.docDate ?? base.docDate).trim(),
      subjectText: String(raw.subjectText ?? DEFAULT_SUBJECT).trim() || DEFAULT_SUBJECT,
      dearText: String(raw.dearText ?? raw.toText ?? base.dearText).trim() || base.dearText,
      workDate: String(raw.workDate ?? base.workDate).trim(),
      workTimeRange: String(raw.workTimeRange ?? base.workTimeRange).trim(),
      causeText: String(raw.causeText ?? '').replace(/\r\n/g, '\n'),
      locationText: String(raw.locationText ?? '').replace(/\r\n/g, '\n'),
      actionText: String(raw.actionText ?? '').replace(/\r\n/g, '\n'),
      reporterName: String(raw.reporterName ?? base.reporterName).trim(),
      reporterRole: String(raw.reporterRole ?? DEFAULT_REPORTER_ROLE).trim() || DEFAULT_REPORTER_ROLE,
      endorseToText: String(raw.endorseToText ?? '').trim()
    };
  }

  function normalizePhotoList(rawPhotos) {
    if (!Array.isArray(rawPhotos)) return [];
    const out = [];
    for (let i = 0; i < rawPhotos.length && out.length < MAX_PHOTOS; i++) {
      const item = rawPhotos[i];
      if (!item || typeof item !== 'object') continue;
      const dataUrl = String(item.dataUrl || '').trim();
      if (!dataUrl || !/^data:image\//i.test(dataUrl)) continue;
      out.push({
        id: String(item.id || `ph_${Date.now()}_${i}`),
        dataUrl,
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

  async function loadPhotosForRecord(recordId, captionHints) {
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

    const normalized = normalizePhotoList(found || []);
    if (Array.isArray(captionHints) && captionHints.length > 0) {
      for (let i = 0; i < normalized.length; i++) {
        const hint = captionHints.find((h) => h && h.id === normalized[i].id) || captionHints[i];
        if (hint && typeof hint.caption === 'string') {
          normalized[i] = {
            ...normalized[i],
            caption: hint.caption
          };
        }
      }
    }
    ramPhotoCache.set(cleanId, normalized);
    return normalized.map((p) => ({ ...p }));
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

  // ================= Saved Reports Metadata Index =================
  function readAllSavedReportsMeta() {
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

  function writeAllSavedReportsMeta(list) {
    try {
      const safeList = Array.isArray(list) ? list : [];
      root.localStorage?.setItem(META_STORAGE_KEY, JSON.stringify(safeList));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function getVisibleSavedReports() {
    const all = readAllSavedReportsMeta();
    const activeBranch = getActiveOfficeBranch();
    const adminAll = isAdminUser() && !String(root.localStorage?.getItem('elec_app_current_group') || '').trim();
    const q = String(state.historySearch || '').trim().toLowerCase();

    return all
      .filter((item) => {
        if (!adminAll) {
          const itemGrp = String(item.ownerGroup || 'กฟส.บึง').trim();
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
    if (photos.length > 0) {
      const capSummary = photos
        .map((p, idx) => (p?.caption ? `  ${idx + 1}) ${p.caption}` : ''))
        .filter(Boolean);
      lines.push(`📷 แนบรูปภาพประกอบ: ${photos.length} รูป`);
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

  function warmLogoDataUrlCache() {
    if (cachedLogoDataUrl || typeof root.fetch !== 'function' || typeof root.FileReader !== 'function') return;
    try {
      const custom = root.localStorage?.getItem('pea_custom_logo_v4');
      if (custom && /^data:image\//i.test(custom)) {
        cachedLogoDataUrl = custom;
        return;
      }
    } catch (_e) {}

    root
      .fetch('./pea-logo.png')
      .then((res) => (res && res.ok ? res.blob() : null))
      .then((blob) => {
        if (!blob) return;
        const reader = new root.FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
            cachedLogoDataUrl = reader.result;
            root.document?.querySelectorAll('.pea-ir-logo-img').forEach((img) => {
              img.src = cachedLogoDataUrl;
            });
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
  }

  // ================= Official A4 Page 1 + Page 2 HTML Builders =================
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
    if (maxLen > 620 || maxLines > 16) {
      return { fontSizePx: 12.5, lineHeight: 1.42, minHeightPx: 230, topSpacingScale: 0.82 };
    }
    if (maxLen > 380 || maxLines > 11) {
      return { fontSizePx: 13.8, lineHeight: 1.5, minHeightPx: 245, topSpacingScale: 0.9 };
    }
    return { fontSizePx: 15, lineHeight: 1.62, minHeightPx: 272, topSpacingScale: 1 };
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

    const docDateDisp = f.docDate ? escapeHtml(f.docDate) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const workDateDisp = f.workDate ? escapeHtml(f.workDate) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const workTimeDisp = f.workTimeRange ? escapeHtml(f.workTimeRange) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    const reporterNameDisp = f.reporterName ? escapeHtml(f.reporterName) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';

    return (
      '<div class="pea-ir-a4-sheet" data-ir-page="1">' +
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

        `<div class="pea-ir-dear-row" style="margin-top:${gapTop(16)}px;">` +
          '<span class="pea-ir-lbl">เรียน</span><span class="pea-ir-val">' + escapeHtml(f.dearText || f.toText) + '</span>' +
        '</div>' +

        `<div class="pea-ir-intro" style="margin-top:${gapTop(14)}px;">` +
          `<div class="pea-ir-intro-indent">ตามที่ข้าพเจ้าได้ปฏิบัติงานแก้กระแสไฟฟ้าขัดข้องเมื่อวันที่ <span class="${varClass}">${workDateDisp}</span> เวลา <span class="${varClass}">${workTimeDisp}</span></div>` +
          '<div>ขอรายงานเหตุการณ์ดัง ต่อไปนี้ เพื่อให้ส่วนที่เกี่ยวข้อง ดำเนินการต่อไป</div>' +
        '</div>' +

        `<table class="pea-ir-official-table" style="margin-top:${gapTop(18)}px;">` +
          '<colgroup>' +
            '<col style="width:31%;">' +
            '<col style="width:27%;">' +
            '<col style="width:42%;">' +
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

        `<div class="pea-ir-closing" style="margin-top:${gapTop(22)}px;">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติและดำเนินการต่อไป</div>` +

        `<div class="pea-ir-signer-block" style="margin-top:${gapTop(42)}px;">` +
          `<div class="pea-ir-signer-name ${varClass}">${reporterNameDisp}</div>` +
          `<div class="pea-ir-signer-role">(${escapeHtml(f.reporterRole || DEFAULT_REPORTER_ROLE)})</div>` +
        '</div>' +

        `<div class="pea-ir-endorse-block" style="margin-top:${gapTop(30)}px;">` +
          '<div>เรียน' + (f.endorseToText ? ' ' + escapeHtml(f.endorseToText) : '') + '</div>' +
          '<div class="pea-ir-endorse-indent">เพื่อโปรดพิจารณาอนุมัติและ</div>' +
          '<div>แจ้งส่วนที่เกี่ยวข้องดำเนินการต่อไป</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildPhotoAttachmentPage2Html(formObj, photosArr) {
    const photos = normalizePhotoList(photosArr);
    if (photos.length === 0) return '';
    const f = normalizeFormPayload(formObj);
    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);
    const count = photos.length;

    let gridClass = 'pea-ir-pgrid-5';
    if (count === 1) gridClass = 'pea-ir-pgrid-1';
    else if (count === 2) gridClass = 'pea-ir-pgrid-2';
    else if (count <= 4) gridClass = 'pea-ir-pgrid-4';

    const locOneLine = String(f.locationText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 95);

    const cardsHtml = photos
      .map((ph, idx) => {
        const spanWide = count === 3 && idx === 2 ? ' pea-ir-pcard-span2' : count === 5 && idx === 4 ? ' pea-ir-pcard-span2' : '';
        const cap = ph.caption ? escapeHtml(ph.caption) : `ภาพประกอบที่ ${idx + 1}`;
        return (
          `<div class="pea-ir-pcard${spanWide}">` +
            '<div class="pea-ir-pcard-imgbox">' +
              `<img src="${escapeHtml(ph.dataUrl)}" alt="ภาพประกอบที่ ${idx + 1}">` +
            '</div>' +
            `<div class="pea-ir-pcard-cap"><strong>ภาพที่ ${idx + 1}:</strong> ${cap}</div>` +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="pea-ir-a4-sheet pea-ir-a4-photo-sheet" data-ir-page="2">' +
        '<div class="pea-ir-photo-hdr">' +
          `<img src="${logoSrc}" alt="PEA" class="pea-ir-logo-img pea-ir-photo-hdr-logo" onerror="this.onerror=null;this.src='${fallbackSvg}';">` +
          '<div class="pea-ir-photo-hdr-text">' +
            '<div class="pea-ir-photo-hdr-title">ภาพถ่ายประกอบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง</div>' +
            `<div class="pea-ir-photo-hdr-sub">วันที่รายงาน: ${escapeHtml(f.docDate || '-')} · ปฏิบัติงานวันที่: ${escapeHtml(f.workDate || '-')} เวลา ${escapeHtml(f.workTimeRange || '-')}` +
              (locOneLine ? ` · สถานที่: ${escapeHtml(locOneLine)}` : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        `<div class="pea-ir-pgrid ${gridClass}">${cardsHtml}</div>` +
        `<div class="pea-ir-photo-ftr">ผู้รายงาน: ${escapeHtml(f.reporterName || '-')} (${escapeHtml(f.reporterRole || DEFAULT_REPORTER_ROLE)}) · รวมภาพแนบ ${count} รูป</div>` +
      '</div>'
    );
  }

  // ================= Stylesheet Injection =================
  function injectStylesOnce() {
    if (!root.document || root.document.getElementById('peaIncidentReportStyles')) return;
    const st = root.document.createElement('style');
    st.id = 'peaIncidentReportStyles';
    st.textContent = `
      body.role-viewer-readonly .pea-ir-edit-only { display: none !important; }
      .pea-ir-wrap { font-family: 'Sarabun', sans-serif; color: #0f172a; }
      .pea-ir-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; }
      .pea-ir-section-title { font-size: 13px; font-weight: 700; color: #1e293b; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .pea-ir-field-lbl { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px; }
      .pea-ir-red-tag { font-size: 11px; font-weight: 700; color: #b91c1c; }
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
      .pea-ir-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 480px) {
        .pea-ir-grid-2 { grid-template-columns: minmax(0, 1fr); }
      }
      .pea-ir-action-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      @media (max-width: 420px) {
        .pea-ir-action-grid { grid-template-columns: minmax(0, 1fr); }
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

      /* Official A4 Sheet (Exact 794x1122 px @ 96 DPI = 210x297 mm) */
      .pea-ir-a4-sheet {
        width: 794px; min-height: 1122px; max-height: 1122px; box-sizing: border-box;
        background: #ffffff; color: #000000; padding: 48px 64px 44px 64px;
        font-family: 'Sarabun', 'TH Sarabun New', sans-serif; font-size: 15.5px; line-height: 1.65;
        position: relative; overflow: hidden; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.32);
      }
      .pea-ir-logo-wrap { margin-bottom: 12px; text-align: left; }
      .pea-ir-logo-img { width: 132px; height: auto; display: block; object-fit: contain; }
      .pea-ir-meta-grid { display: flex; flex-direction: column; gap: 4px; }
      .pea-ir-meta-row { display: flex; align-items: baseline; width: 100%; }
      .pea-ir-meta-left { width: 51%; display: flex; align-items: baseline; padding-right: 12px; box-sizing: border-box; }
      .pea-ir-meta-right { width: 49%; display: flex; align-items: baseline; box-sizing: border-box; }
      .pea-ir-meta-full { width: 100%; display: flex; align-items: baseline; }
      .pea-ir-lbl { display: inline-block; min-width: 48px; font-weight: 500; color: #000000; flex-shrink: 0; }
      .pea-ir-val { color: #000000; word-break: break-word; }
      .pea-ir-dear-row { display: flex; align-items: baseline; }
      .pea-ir-intro { color: #000000; line-height: 1.72; }
      .pea-ir-intro-indent { text-indent: 58px; }
      .pea-ir-var-red { color: #b91c1c !important; }

      .pea-ir-official-table {
        width: 100%; border-collapse: collapse; table-layout: fixed; border: 1.25px solid #000000;
      }
      .pea-ir-official-table th {
        border: 1.25px solid #000000; padding: 10px 8px; text-align: center;
        font-weight: 700; font-size: 15.5px; color: #000000; background: #ffffff;
      }
      .pea-ir-official-table td {
        border: 1.25px solid #000000; padding: 10px 10px; vertical-align: top;
        color: #000000; background: #ffffff;
      }
      .pea-ir-cell-content {
        white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere;
      }
      .pea-ir-closing { padding-left: 84px; color: #000000; }
      .pea-ir-signer-block {
        margin-left: 14%; text-align: center; color: #000000; line-height: 1.75;
      }
      .pea-ir-signer-name { font-weight: 500; }
      .pea-ir-signer-role { color: #000000; }
      .pea-ir-endorse-block { color: #000000; line-height: 1.72; text-align: left; }
      .pea-ir-endorse-indent { padding-left: 46px; }

      /* Page 2: Photo Attachment A4 Sheet */
      .pea-ir-a4-photo-sheet {
        display: flex; flex-direction: column; justify-content: space-between;
        padding: 38px 50px 34px 50px;
      }
      .pea-ir-photo-hdr {
        display: flex; align-items: center; gap: 14px; border-bottom: 1.5px solid #000000;
        padding-bottom: 10px; margin-bottom: 14px;
      }
      .pea-ir-photo-hdr-logo { width: 84px; flex-shrink: 0; }
      .pea-ir-photo-hdr-title { font-size: 16.5px; font-weight: 700; color: #000000; }
      .pea-ir-photo-hdr-sub { font-size: 12.5px; color: #1e293b; margin-top: 2px; }
      .pea-ir-pgrid { flex: 1; display: grid; gap: 12px; align-content: start; }
      .pea-ir-pgrid-1 { grid-template-columns: 1fr; }
      .pea-ir-pgrid-1 .pea-ir-pcard-imgbox { height: 780px; }
      .pea-ir-pgrid-2 { grid-template-columns: 1fr; }
      .pea-ir-pgrid-2 .pea-ir-pcard-imgbox { height: 370px; }
      .pea-ir-pgrid-4 { grid-template-columns: repeat(2, 1fr); }
      .pea-ir-pgrid-4 .pea-ir-pcard-imgbox { height: 365px; }
      .pea-ir-pgrid-5 { grid-template-columns: repeat(2, 1fr); gap: 10px; }
      .pea-ir-pgrid-5 .pea-ir-pcard-imgbox { height: 236px; }
      .pea-ir-pcard {
        border: 1px solid #334155; border-radius: 6px; overflow: hidden; background: #ffffff;
        display: flex; flex-direction: column;
      }
      .pea-ir-pcard-span2 { grid-column: span 2; }
      .pea-ir-pcard-imgbox {
        width: 100%; background: #f8fafc; display: flex; align-items: center; justify-content: center;
        overflow: hidden; padding: 4px; box-sizing: border-box;
      }
      .pea-ir-pcard-imgbox img {
        max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block;
      }
      .pea-ir-pcard-cap {
        border-top: 1px solid #cbd5e1; padding: 5px 8px; font-size: 12.5px; line-height: 1.35;
        color: #000000; background: #ffffff; word-break: break-word;
      }
      .pea-ir-photo-ftr {
        border-top: 1px solid #94a3b8; padding-top: 8px; margin-top: 10px;
        font-size: 12px; color: #334155; text-align: right;
      }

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
        form: normalizeFormPayload(state.form),
        photoCaptions: state.photos.map((p) => ({ id: p.id, caption: p.caption || '' })),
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
          (Array.isArray(parsed.photoCaptions) && parsed.photoCaptions.length > 0)
      );
      if (!hasAnyTyped && !parsed.editingReportId) return false;
      state.editingReportId = String(parsed.editingReportId || '');
      state.editingSavedAt = String(parsed.editingSavedAt || '');
      state.form = normalizeFormPayload(parsed.form);
      state.photos = await loadPhotosForRecord(DRAFT_MEDIA_ID, parsed.photoCaptions);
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

  // ================= Lazy Load html2pdf.bundle.min.js =================
  function ensureHtml2PdfEngineLoaded() {
    if (typeof root.html2pdf === 'function') return Promise.resolve(true);
    if (html2PdfLoadPromise) return html2PdfLoadPromise;
    if (!root.document?.head) return Promise.resolve(false);

    const tryLoadUrl = (url) =>
      new Promise((resolve) => {
        const s = root.document.createElement('script');
        s.async = true;
        s.src = url;
        s.onload = () => resolve(typeof root.html2pdf === 'function');
        s.onerror = () => {
          try { s.remove(); } catch (_e) {}
          resolve(false);
        };
        root.document.head.appendChild(s);
      });

    html2PdfLoadPromise = tryLoadUrl(HTML2PDF_PRIMARY_CDN)
      .then((ok) => (ok ? true : tryLoadUrl(HTML2PDF_FALLBACK_CDN)))
      .then((ok) => {
        if (!ok) html2PdfLoadPromise = null;
        return ok;
      });
    return html2PdfLoadPromise;
  }

  function buildPdfFileName(formObj) {
    const f = normalizeFormPayload(formObj);
    const branchSafe = String(f.ownerGroup || 'PEA').replace(/[\\/:*?"<>|\s]+/g, '_');
    const dateSafe = String(f.docDate || f.workDate || formatThaiShortDate(new Date())).replace(/[\\/:*?"<>|\s]+/g, '_');
    return `ใบรายงานเหตุการณ์_${branchSafe}_${dateSafe}.pdf`;
  }

  async function renderSheetsToCanvases(formObj, photosArr, redInk) {
    const ok = await ensureHtml2PdfEngineLoaded();
    if (!ok || !root.document?.body) {
      throw new Error('ไม่สามารถโหลดไลบรารีสร้างไฟล์ PDF ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
    }

    const stage = root.document.createElement('div');
    stage.style.cssText =
      'position:fixed;left:-10000px;top:0;width:794px;background:#ffffff;z-index:-1;pointer-events:none;';
    const p1Html = buildOfficialMemoPage1Html(formObj, { redHighlight: Boolean(redInk) });
    const p2Html = buildPhotoAttachmentPage2Html(formObj, photosArr);
    stage.innerHTML = p1Html + p2Html;
    root.document.body.appendChild(stage);

    try {
      const imgs = Array.from(stage.querySelectorAll('img'));
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise((resolve) => {
              if (img.complete && img.naturalWidth > 0) {
                resolve();
                return;
              }
              const done = () => resolve();
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
              safeSetTimeout(done, 1800);
            })
        )
      );

      const sheetEls = Array.from(stage.querySelectorAll('.pea-ir-a4-sheet'));
      const canvases = [];
      for (let i = 0; i < sheetEls.length; i++) {
        const el = sheetEls[i];
        el.style.boxShadow = 'none';
        let canvas = null;
        if (typeof root.html2canvas === 'function') {
          canvas = await root.html2canvas(el, {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            logging: false,
            width: 794,
            height: 1122,
            windowWidth: 794
          });
        } else {
          canvas = await root
            .html2pdf()
            .set({
              html2canvas: {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false,
                width: 794,
                height: 1122,
                windowWidth: 794
              }
            })
            .from(el)
            .toCanvas()
            .get('canvas');
        }
        if (canvas) canvases.push(canvas);
      }
      return canvases;
    } finally {
      try { stage.remove(); } catch (_e) {}
    }
  }

  async function generateA4PdfBlob(formObj, photosArr, redInk) {
    const canvases = await renderSheetsToCanvases(formObj, photosArr, redInk);
    if (!canvases.length) throw new Error('ไม่สามารถสร้างหน้าเอกสาร PDF ได้');

    const firstEl = root.document.createElement('div');
    firstEl.style.cssText = 'width:1px;height:1px;';
    const worker = root
      .html2pdf()
      .set({
        margin: 0,
        image: { type: 'jpeg', quality: 0.95 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      })
      .from(firstEl)
      .toPdf();

    const pdf = await worker.get('pdf');
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    for (let i = 0; i < canvases.length; i++) {
      if (i > 0) pdf.addPage('a4', 'portrait');
      const jpegUrl = canvases[i].toDataURL('image/jpeg', 0.95);
      pdf.addImage(jpegUrl, 'JPEG', 0, 0, pageW, pageH);
    }

    return pdf.output('blob');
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
    }, 2500);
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

  // ================= Public Actions & Event Handlers =================
  async function exportOrSharePdf(mode, targetForm, targetPhotos) {
    if (state.isBusyExporting) return;
    const f = normalizeFormPayload(targetForm || state.form);
    const photos = normalizePhotoList(targetPhotos || state.photos);
    const fileName = buildPdfFileName(f);

    state.isBusyExporting = true;
    setExportButtonsBusy(true);
    notify('⏳ กำลังสร้างไฟล์ PDF ขนาด A4...');

    try {
      const pdfBlob = await generateA4PdfBlob(f, photos, state.exportRedInk);

      if (mode === 'share' && typeof root.File === 'function' && root.navigator?.share) {
        const pdfFile = new root.File([pdfBlob], fileName, { type: 'application/pdf' });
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
              title: f.subjectText || DEFAULT_SUBJECT,
              text: `${f.subjectText || DEFAULT_SUBJECT} (${f.docDate || ''})`
            });
            notify('✅ เปิดหน้าต่างส่งไฟล์ PDF เข้า LINE เรียบร้อยแล้ว');
            return;
          } catch (shareErr) {
            if (shareErr && shareErr.name === 'AbortError') {
              notify('ยกเลิกการแชร์ไฟล์');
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

  async function saveCurrentReport(saveAsNew) {
    if (isViewerReadOnly()) {
      notify('⚠️ บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้');
      return null;
    }
    syncFormStateFromInputs();
    const f = normalizeFormPayload(state.form);
    if (!f.causeText.trim() && !f.locationText.trim() && !f.actionText.trim()) {
      notify('⚠️ กรุณากรอกรายละเอียด สาเหตุ สถานที่เกิดเหตุ หรือการแก้ไข อย่างน้อย 1 ช่อง');
      root.document?.getElementById('peaIrCauseInput')?.focus?.();
      return null;
    }

    rememberSignerDefaults(f.reporterName, f.reporterRole);

    const nowMs = Date.now();
    const nowDisplay = formatThaiShortDate(new Date()) + ' ' + new Date().toTimeString().slice(0, 5) + ' น.';
    const all = readAllSavedReportsMeta();
    const isUpdatingExisting = !saveAsNew && Boolean(state.editingReportId);
    const targetId = isUpdatingExisting
      ? state.editingReportId
      : `ir_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;

    const normalizedPhotos = normalizePhotoList(state.photos);
    const recordMeta = {
      id: targetId,
      ownerGroup: f.ownerGroup || getActiveOfficeBranch(),
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      savedAtLabel: nowDisplay,
      ...f,
      photoCount: normalizedPhotos.length,
      photoCaptions: normalizedPhotos.map((p) => ({ id: p.id, caption: p.caption || '' }))
    };

    const existingIdx = all.findIndex((r) => r.id === targetId);
    if (existingIdx >= 0) {
      recordMeta.createdAtMs = all[existingIdx].createdAtMs || nowMs;
      all[existingIdx] = recordMeta;
    } else {
      all.unshift(recordMeta);
    }

    writeAllSavedReportsMeta(all);
    await savePhotosForRecord(targetId, normalizedPhotos);

    state.editingReportId = targetId;
    state.editingSavedAt = nowDisplay;
    await persistActiveDraftNow();

    renderEditingBanner();
    renderHistorySection();
    notify(
      existingIdx >= 0
        ? '✅ บันทึกการแก้ไขข้อความและรูปภาพใบรายงานเรียบร้อยแล้ว'
        : '✅ บันทึกใบรายงานเหตุการณ์ลงประวัติเรียบร้อยแล้ว (กลับมาแก้ไขภายหลังได้)'
    );
    return recordMeta;
  }

  async function loadSavedReportForEdit(reportId) {
    const cleanId = String(reportId || '').trim();
    const all = readAllSavedReportsMeta();
    const rec = all.find((r) => r.id === cleanId);
    if (!rec) {
      notify('⚠️ ไม่พบใบรายงานที่ต้องการแก้ไข');
      return false;
    }
    state.editingReportId = rec.id;
    state.editingSavedAt = rec.savedAtLabel || '';
    state.form = normalizeFormPayload(rec, rec.ownerGroup);
    state.photos = await loadPhotosForRecord(rec.id, rec.photoCaptions);

    populateInputsFromState();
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
    state.form = createDefaultFormState(branch);
    state.photos = [];
    await clearActiveDraftStorage();
    populateInputsFromState();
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
    const all = readAllSavedReportsMeta().filter((r) => r.id !== cleanId);
    writeAllSavedReportsMeta(all);
    await deletePhotosForRecord(cleanId);
    if (state.editingReportId === cleanId) {
      state.editingReportId = '';
      state.editingSavedAt = '';
      await persistActiveDraftNow();
      renderEditingBanner();
    }
    renderHistorySection();
    notify('🗑️ ลบใบรายงานออกจากประวัติเรียบร้อยแล้ว');
    return true;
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
    const files = Array.from(fileList || []).filter((f) => f && /^image\//i.test(f.type || '') || /\.(?:jpe?g|png|webp|gif|heic)$/i.test(f?.name || ''));
    if (!files.length) return;

    if (typeof replaceIdx === 'number' && replaceIdx >= 0 && replaceIdx < state.photos.length) {
      try {
        const dataUrl = await compressImageFileToDataUrl(files[0]);
        state.photos[replaceIdx] = {
          ...state.photos[replaceIdx],
          dataUrl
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
        const url = await compressImageFileToDataUrl(slice[i]);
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

  async function fillCurrentDeviceGpsIntoLocation() {
    if (!root.navigator?.geolocation) {
      notify('⚠️ อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS');
      return;
    }
    notify('📍 กำลังดึงพิกัด GPS ปัจจุบัน...');
    root.navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude).toFixed(6);
        const lon = Number(pos.coords.longitude).toFixed(6);
        const cur = String(state.form.locationText || '').trim();
        state.form.locationText = cur ? `${cur}\nพิกัด ${lat}, ${lon}` : `บริเวณ \nพิกัด ${lat}, ${lon}`;
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
        notify(`📍 เพิ่มพิกัด ${lat}, ${lon} ลงช่องสถานที่เกิดเหตุแล้ว`);
      },
      () => {
        notify('⚠️ ไม่สามารถเข้าถึงพิกัด GPS ได้ กรุณาอนุญาตตำแหน่งที่ตั้ง');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  }

  async function resolveShortMapLinkInLocation() {
    const raw = String(state.form.locationText || '').trim();
    if (!raw) {
      notify('ℹ️ วางลิงก์ Google Maps ในช่องสถานที่เกิดเหตุก่อนกดแปลงพิกัด');
      return;
    }
    try {
      let resolved = null;
      if (root.PeaCoordsKit && typeof root.PeaCoordsKit.resolveAnyCoordInputAsync === 'function') {
        resolved = await root.PeaCoordsKit.resolveAnyCoordInputAsync(raw);
      } else if (typeof root.resolveGoogleShortLinkUniversal === 'function') {
        resolved = await root.resolveGoogleShortLinkUniversal(raw);
      }
      if (resolved && Number.isFinite(Number(resolved.lat)) && Number.isFinite(Number(resolved.lon))) {
        const coordText = `${Number(resolved.lat).toFixed(6)}, ${Number(resolved.lon).toFixed(6)}`;
        const urlRe = /https?:\/\/[^\s]+/gi;
        state.form.locationText = urlRe.test(raw)
          ? raw.replace(urlRe, `พิกัด ${coordText}`)
          : `${raw}\nพิกัด ${coordText}`;
        populateInputsFromState();
        renderLivePreview();
        scheduleDraftSave();
        notify(`📍 แปลงลิงก์เป็นพิกัด ${coordText} เรียบร้อยแล้ว`);
      } else {
        notify('⚠️ ไม่พบพิกัดจากข้อความหรือลิงก์ที่วาง');
      }
    } catch (_e) {
      notify('⚠️ แปลงลิงก์พิกัดไม่สำเร็จ');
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
    const p2 = buildPhotoAttachmentPage2Html(state.form, state.photos);

    let html =
      '<div class="pea-ir-preview-frame">' +
        `<div class="pea-ir-preview-scaler">${p1}</div>` +
      '</div>';

    if (p2) {
      html +=
        '<div style="font-size:11px;font-weight:700;color:#e2e8f0;">หน้าที่ 2 · ภาพถ่ายประกอบรายงาน (A4)</div>' +
        '<div class="pea-ir-preview-frame">' +
          `<div class="pea-ir-preview-scaler">${p2}</div>` +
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

  function renderHistorySection() {
    const doc = root.document;
    if (!doc) return;
    const listBox = doc.getElementById('peaIrHistoryList');
    const countSpan = doc.getElementById('peaIrHistoryTotalText');
    if (!listBox) return;

    const items = getVisibleSavedReports();
    if (countSpan) countSpan.textContent = `${items.length} รายการ`;

    if (items.length === 0) {
      listBox.innerHTML =
        '<div style="padding:20px 12px;text-align:center;font-size:12.5px;color:#64748b;border:1px dashed #cbd5e1;border-radius:11px;background:#f8fafc;">' +
          (state.historySearch
            ? 'ไม่พบใบรายงานที่ตรงกับคำค้นหา'
            : 'ยังไม่มีใบรายงานที่บันทึกไว้ — กรอกข้อมูลด้านบนแล้วกด "บันทึกใบรายงาน" เพื่อเก็บไว้แก้ไขหรือส่งออกภายหลังได้') +
        '</div>';
      return;
    }

    listBox.innerHTML = items
      .map((item) => {
        const isEditing = state.editingReportId === item.id;
        const snippet = [item.causeText, item.locationText, item.actionText]
          .map((s) => String(s || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join(' · ')
          .slice(0, 140);
        return (
          `<div class="pea-ir-hist-item${isEditing ? ' is-editing' : ''}" data-report-id="${escapeHtml(item.id)}">` +
            '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<div style="min-width:0;flex:1;">' +
                '<div style="font-size:13px;font-weight:700;color:#0f172a;">' +
                  `วันที่ ${escapeHtml(item.docDate || '-')} · ปฏิบัติงาน ${escapeHtml(item.workDate || '-')} (${escapeHtml(item.workTimeRange || '-')})` +
                '</div>' +
                '<div class="pea-ir-tabular" style="font-size:11.5px;color:#64748b;margin-top:2px;">' +
                  `${escapeHtml(item.toText || item.ownerGroup || '')} · ผู้รายงาน: ${escapeHtml(item.reporterName || '-')} · รูปแนบ ${Number(item.photoCount || 0)}/${MAX_PHOTOS} รูป` +
                '</div>' +
              '</div>' +
            '</div>' +
            (snippet
              ? `<div style="font-size:12px;color:#334155;margin-top:6px;line-height:1.45;word-break:break-word;">${escapeHtml(snippet)}</div>`
              : '') +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;">' +
              `<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:5px 10px;font-size:11.5px;" data-ir-act="edit-saved" data-id="${escapeHtml(item.id)}">✏️ แก้ไขข้อมูล/รูป</button>` +
              `<button type="button" class="pea-ir-btn pea-ir-btn-purple" style="padding:5px 10px;font-size:11.5px;" data-ir-act="pdf-saved" data-id="${escapeHtml(item.id)}">📤 PDF (A4)</button>` +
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
    if (state.mounted && doc.getElementById('peaIrCauseInput')) {
      updatePreviewScaleToFit();
      return true;
    }

    injectStylesOnce();
    warmLogoDataUrlCache();
    await restoreDraftIfPresent();

    mountEl.innerHTML =
      '<div class="pea-ir-wrap space-y-4">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;">' +
          '<div>' +
            '<h2 style="font-size:16px;font-weight:700;color:#1e293b;margin:0;">📄 ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง</h2>' +
            '<p style="font-size:11.5px;color:#64748b;margin:2px 0 0 0;">กรอกช่องข้อความสีแดง แนบรูปภาพสูงสุด 5 รูป ส่งออก PDF (A4) หรือคัดลอกส่ง LINE</p>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="import-tabs">⚡ ดึงจากฟอร์ม TR/TL</button>' +
            '<button type="button" class="pea-ir-btn pea-ir-btn-ghost pea-ir-edit-only" style="padding:6px 10px;font-size:11.5px;" data-ir-act="confirm-new">📄 เริ่มใบใหม่</button>' +
          '</div>' +
        '</div>' +

        '<div id="peaIrEditingBanner" class="hidden"></div>' +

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

        /* Primary Red Variable Inputs */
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
            '<textarea id="peaIrCauseInput" rows="4" class="pea-ir-textarea pea-ir-input-red" placeholder="เช่น เนื่องจากวันที่ 13 ธ.ค.2569&#10;เวลาประมาณ 19:55 น.&#10;รับแจ้งหม้อแปลงไฟฟ้า PEA 50-115448 ขนาด 160kva ชำรุดไม่สามารถจ่ายไฟได้"></textarea>' +
          '</div>' +

          '<div>' +
            '<div class="pea-ir-field-lbl">' +
              '<label for="peaIrLocationInput">5. สถานที่เกิดเหตุ (ช่องตารางที่ 2)</label>' +
              '<div class="pea-ir-edit-only" style="display:flex;gap:5px;flex-wrap:wrap;">' +
                '<button type="button" class="pea-ir-chip" data-ir-act="gps-now">📍 พิกัดปัจจุบัน</button>' +
                '<button type="button" class="pea-ir-chip" data-ir-act="resolve-link">🔗 แปลงลิงก์เป็นพิกัด</button>' +
              '</div>' +
            '</div>' +
            '<textarea id="peaIrLocationInput" rows="3" class="pea-ir-textarea pea-ir-input-red" placeholder="เช่น บริเวณ หมู่บ้านฉัตรทองวิลล่า อมตะพิกัด 13.025695, 101.074981"></textarea>' +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrActionInput"><span>6. การแก้ไข (ช่องตารางที่ 3)</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            '<textarea id="peaIrActionInput" rows="5" class="pea-ir-textarea pea-ir-input-red" placeholder="เช่น ดำเนินการ&#10;-ขอหม้อแปลง 160kVA จาก กฟส.แหลมฉบัง&#10;-ตั้งหม้อแปลง ใหม่ 59-004044 ขนาด 160kva&#10;-จ่ายไฟคืนระบบเวลา 03.13น.&#10;เลขใบงาน 1009154347"></textarea>' +
          '</div>' +

          '<div>' +
            '<label class="pea-ir-field-lbl" for="peaIrReporterNameInput"><span>7. ชื่อผู้รายงาน</span><span class="pea-ir-red-tag">ข้อความที่เปลี่ยน</span></label>' +
            '<input type="text" id="peaIrReporterNameInput" class="pea-ir-input pea-ir-input-red" placeholder="เช่น ว่าที่ ร.ต.ศุภเรศ ศรีคชา">' +
          '</div>' +
        '</div>' +

        /* 5-Photo Attachment Card */
        '<div class="pea-ir-card">' +
          '<div class="pea-ir-section-title">' +
            '<span>📷 รูปภาพประกอบใบรายงาน (แนบได้สูงสุด 5 รูป)</span>' +
            '<span id="peaIrPhotoCountLabel" class="pea-ir-tabular" style="font-size:12px;color:#6d28d9;">0/5 รูป</span>' +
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

        /* Saved Reports History (Editable Later) */
        '<div class="pea-ir-card space-y-3">' +
          '<div class="pea-ir-section-title">' +
            '<span>🗂️ ประวัติใบรายงานเหตุการณ์ (กดแก้ไขข้อความ/รูปภาพภายหลังได้)</span>' +
            '<span id="peaIrHistoryTotalText" class="pea-ir-tabular" style="font-size:11.5px;color:#64748b;">0 รายการ</span>' +
          '</div>' +
          '<input type="search" id="peaIrHistorySearchInput" class="pea-ir-input" placeholder="🔍 ค้นหาวันที่, สาเหตุ, สถานที่, เลขใบงาน, ชื่อผู้รายงาน...">' +
          '<div id="peaIrHistoryList" class="space-y-2"></div>' +
        '</div>' +
      '</div>';

    state.mounted = true;
    populateInputsFromState();
    bindWorkspaceEvents(mountEl);
    renderEditingBanner();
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

    return true;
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

    const multiInput = doc.getElementById('peaIrPhotoMultiInput');
    const camInput = doc.getElementById('peaIrPhotoCameraInput');
    const repInput = doc.getElementById('peaIrPhotoReplaceInput');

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

      const actEl = ev.target?.closest?.('[data-ir-act]');
      if (!actEl) return;
      const act = actEl.getAttribute('data-ir-act');

      if (act === 'pick-photos') {
        multiInput?.click();
      } else if (act === 'take-photo') {
        camInput?.click();
      } else if (act === 'replace-photo') {
        replacePhotoIndexTarget = parseInt(actEl.getAttribute('data-idx'), 10);
        repInput?.click();
      } else if (act === 'remove-photo') {
        removePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10));
      } else if (act === 'move-photo-prev') {
        movePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10), -1);
      } else if (act === 'move-photo-next') {
        movePhotoSlot(parseInt(actEl.getAttribute('data-idx'), 10), 1);
      } else if (act === 'zoom-photo') {
        openPhotoLightbox(parseInt(actEl.getAttribute('data-idx'), 10));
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
      } else if (act === 'edit-saved') {
        await loadSavedReportForEdit(actEl.getAttribute('data-id'));
      } else if (act === 'pdf-saved') {
        const id = String(actEl.getAttribute('data-id') || '');
        const rec = readAllSavedReportsMeta().find((r) => r.id === id);
        if (rec) {
          const recPhotos = await loadPhotosForRecord(rec.id, rec.photoCaptions);
          await exportOrSharePdf('share', rec, recPhotos);
        }
      } else if (act === 'copy-saved') {
        const id = String(actEl.getAttribute('data-id') || '');
        const rec = readAllSavedReportsMeta().find((r) => r.id === id);
        if (rec) {
          const recPhotos = await loadPhotosForRecord(rec.id, rec.photoCaptions);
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
    await mountIncidentReportWorkspace();
    populateInputsFromState();
    renderHistorySection();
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
    META_STORAGE_KEY,
    formatThaiShortDate,
    convertIsoDateToThaiShort,
    convertSlashThaiDateToShort,
    extractCoordinatesFromText,
    buildLineReportText,
    buildOfficialMemoPage1Html,
    buildPhotoAttachmentPage2Html,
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
    getStateSnapshot: () => ({
      mounted: state.mounted,
      editingReportId: state.editingReportId,
      form: { ...state.form },
      photos: state.photos.map((p) => ({ ...p }))
    }),
    setFormFieldsForProgrammaticUse: (patch) => {
      state.form = normalizeFormPayload({ ...state.form, ...(patch || {}) });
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

  // Auto-mount if loaded while #tab5 is already active in DOM
  if (root.document?.getElementById('tab5')?.classList?.contains('active')) {
    onTabActivated();
  }
})(typeof window !== 'undefined' ? window : globalThis);
