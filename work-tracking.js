(function (root) {
  'use strict';

  const MODULE_VERSION = 'v341';
  const META_STORAGE_KEY = 'elec_work_tracking_jobs_meta_v1';
  const PHOTO_FALLBACK_STORAGE_KEY = 'elec_work_tracking_photos_fb_v1';
  const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
  const CLOUD_SHARD_PREFIX = '__SYSTEM_WORK_TRACKING__';
  const PENDING_CLOUD_SYNC_KEY = 'elec_pending_sync_work_tracking_v1';
  const MEDIA_IDB_NAME = 'pea_work_tracking_media_v1';
  const MEDIA_IDB_STORE = 'work_photos';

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

  // =========================================================================
  // 1. ประเภทงานไฟฟ้า 4 หมวด และลำดับสถานะตามข้อกำหนดหน้างาน
  // =========================================================================
  const WORK_TYPES = Object.freeze({
    load: Object.freeze({
      key: 'load',
      label: 'งานวัดโหลด',
      icon: '⚡',
      statuses: Object.freeze([
        'รอดำเนินการ',
        'ดำเนินการวัดโหลดแล้ว',
        'ส่งผลแผนกบริการแล้ว/เสร็จสิ้น'
      ]),
      finalStatus: 'ส่งผลแผนกบริการแล้ว/เสร็จสิ้น',
      hasSingleAssignee: false,
      hasDualSplicersOnComplete: false,
      themeKey: 'sky'
    }),
    voltage: Object.freeze({
      key: 'voltage',
      label: 'งานไฟตก',
      icon: '📉',
      statuses: Object.freeze([
        'รอดำเนินการสำรวจ',
        'สำรวจแล้วเสร็จ',
        'ประมาณการ',
        'กำหนดปรับปรุงวันที่',
        'แล้วเสร็จ'
      ]),
      finalStatus: 'แล้วเสร็จ',
      hasSingleAssignee: true,
      hasDualSplicersOnComplete: false,
      themeKey: 'amber'
    }),
    pole: Object.freeze({
      key: 'pole',
      label: 'งานย้ายเสาเข้าที่',
      icon: '🏗️',
      statuses: Object.freeze([
        'รอดำเนินการสำรวจ',
        'สำรวจแล้วเสร็จ',
        'ประมาณการ',
        'กำหนดปรับปรุงวันที่',
        'แล้วเสร็จ'
      ]),
      finalStatus: 'แล้วเสร็จ',
      hasSingleAssignee: true,
      hasDualSplicersOnComplete: false,
      themeKey: 'purple'
    }),
    splice: Object.freeze({
      key: 'splice',
      label: 'งานเชื่อมสาย',
      icon: '🔗',
      statuses: Object.freeze([
        'รอดำเนินการ',
        'เชื่อมสายแล้ว/เสร็จสิ้น'
      ]),
      finalStatus: 'เชื่อมสายแล้ว/เสร็จสิ้น',
      hasSingleAssignee: false,
      hasDualSplicersOnComplete: true,
      themeKey: 'teal'
    })
  });

  const TYPE_ORDER = Object.freeze(['load', 'voltage', 'pole', 'splice']);

  const ramPhotoCache = new Map();
  const driveUploadBlockedBranches = new Set();
  const hydratingPhotoJobIds = new Set();
  let mediaDbPromise = null;
  let realtimeHooksInstalled = false;
  let isCloudPullInFlight = false;
  let lastCloudPullAtMs = 0;
  let wtBroadcastChannel = null;
  let workspaceHistoryPushed = false;

  try {
    if (typeof root.BroadcastChannel === 'function') {
      wtBroadcastChannel = new root.BroadcastChannel('pea_work_tracking_channel_v1');
    }
  } catch (_e) {
    wtBroadcastChannel = null;
  }

  const state = {
    isOpen: false,
    adminSelectedBranch: '',
    activeFilter: 'all',
    completedFilter: 'all',
    globalQuery: '',
    activeQuery: '',
    completedQuery: '',
    createPhotoDataUrl: '',
    editJobId: '',
    editPhotoDataUrl: '',
    editPhotoDriveFileId: '',
    editPhotoThumbDataUrl: '',
    editPhotoChanged: false,
    deleteTargetJobId: '',
    isSaving: false,
    isSyncingCloud: false
  };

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
        root.PeaCore.rawStorageSet(key, String(val));
        return true;
      }
      if (root.localStorage) {
        root.localStorage.setItem(key, String(val));
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function notify(msg, type) {
    const prefix = type === 'error' ? '⚠️ ' : type === 'info' ? 'ℹ️ ' : '✅ ';
    const cleanText = /^[✅⚠️ℹ️⏳🔍🗑️]/.test(String(msg || '').trim())
      ? String(msg || '').trim()
      : prefix + String(msg || '').trim();

    const doc = root.document;
    const inlineToast = doc?.getElementById('peaWtInlineToast');
    if (inlineToast && state.isOpen) {
      inlineToast.textContent = cleanText;
      inlineToast.setAttribute('data-tone', type || 'success');
      inlineToast.classList.add('is-visible');
      safeClearTimeout(inlineToast.__hideTimer);
      inlineToast.__hideTimer = safeSetTimeout(() => {
        inlineToast.classList.remove('is-visible');
      }, 3000);
      return;
    }
    if (typeof root.showToast === 'function') {
      root.showToast(cleanText);
    }
  }

  // =========================================================================
  // 2. การจำกัดสิทธิ์และแยกกลุ่ม กฟส. (ทุกคนเห็นเฉพาะภายในกลุ่ม กฟส. ของตนเองเท่านั้น)
  // =========================================================================
  function normalizeBranchName(rawGrp) {
    const raw = String(rawGrp || '').trim();
    if (
      !raw ||
      raw.toLowerCase() === 'admin' ||
      raw === '__ALL__' ||
      raw === '__ADMIN_ALL__' ||
      raw.toUpperCase() === 'ALL'
    ) {
      return '';
    }
    try {
      if (root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function') {
        const n = String(root.PeaCore.normalizePeaGroupName(raw) || '').trim();
        if (n && n !== '__ALL__' && n !== '__ADMIN_ALL__') return n;
      }
      if (
        root.PEA_SMART_GRID_CONFIG &&
        typeof root.PEA_SMART_GRID_CONFIG.normalizeBranchName === 'function'
      ) {
        const n2 = String(root.PEA_SMART_GRID_CONFIG.normalizeBranchName(raw) || '').trim();
        if (n2) return n2;
      }
    } catch (_e) {}
    return raw
      .replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
      .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
      .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getCurrentRoleBase() {
    const rawRole = String(rawStorageGet('elec_app_current_role') || '');
    return rawRole.split('::')[0].trim().toLowerCase();
  }

  function isAdminUser() {
    return rawStorageGet('elec_app_logged_in') === 'true' && getCurrentRoleBase() === 'admin';
  }

  function isViewerReadOnly() {
    return getCurrentRoleBase() === 'viewer';
  }

  function getUserOwnBranch() {
    try {
      if (root.PeaCore && typeof root.PeaCore.getCurrentUserGroup === 'function') {
        const g = normalizeBranchName(root.PeaCore.getCurrentUserGroup());
        if (g) return g;
      }
      const cur = normalizeBranchName(rawStorageGet('elec_app_current_group'));
      if (cur) return cur;
      const roleStr = String(rawStorageGet('elec_app_current_role') || '');
      const roleParts = roleStr.split('::');
      if (roleParts[1]) {
        const fromRole = normalizeBranchName(roleParts[1]);
        if (fromRole) return fromRole;
      }
      const userStr = String(rawStorageGet('elec_app_current_user') || '');
      const mGrp = userStr.match(/(กฟ[ก-ฮ]{1,2}\.?[^\s()]+)/);
      if (mGrp && mGrp[1]) {
        const fromUser = normalizeBranchName(mGrp[1]);
        if (fromUser) return fromUser;
      }
      const last = normalizeBranchName(
        rawStorageGet('elec_last_logged_group_name') || rawStorageGet('elec_app_last_group_session')
      );
      if (last) return last;
    } catch (_e) {}
    return 'กฟส.บึง';
  }

  function getActiveBranch() {
    if (isAdminUser() && state.adminSelectedBranch) {
      const sel = normalizeBranchName(state.adminSelectedBranch);
      if (sel) return sel;
    }
    return getUserOwnBranch();
  }

  function setAdminActiveBranch(branchName) {
    if (!isAdminUser()) return getActiveBranch();
    const clean = normalizeBranchName(branchName) || getUserOwnBranch();
    state.adminSelectedBranch = clean;
    if (state.isOpen) {
      renderAll();
      pullLatestWorkOrdersFromCloud(true).catch(() => {});
    }
    return clean;
  }

  function collectAvailableBranchesForAdmin() {
    const seen = new Set();
    const add = (g) => {
      const n = normalizeBranchName(g);
      if (n && !/^__SYSTEM_/i.test(n)) seen.add(n);
    };
    add(getUserOwnBranch());
    if (state.adminSelectedBranch) add(state.adminSelectedBranch);
    readAllSavedRecordsRaw().forEach((r) => add(r?.ownerGroup));
    try {
      if (root.PeaCore && typeof root.PeaCore.getValidSystemGroupsSet === 'function') {
        const s = root.PeaCore.getValidSystemGroupsSet();
        if (s && typeof s.forEach === 'function') s.forEach((g) => add(g));
      }
    } catch (_e) {}
    try {
      const accRaw = rawStorageGet('elec_user_accounts');
      const accs = accRaw ? JSON.parse(accRaw) : [];
      if (Array.isArray(accs)) accs.forEach((a) => add(a?.group));
    } catch (_e) {}
    BUILTIN_BRANCH_SUGGESTIONS.forEach((g) => add(g));
    return Array.from(seen);
  }

  function collectBranchStaffSuggestions(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    const names = new Set();
    const curName = getCurrentUserDisplayName();
    if (curName) names.add(curName);
    try {
      const accRaw = rawStorageGet('elec_user_accounts');
      const accs = accRaw ? JSON.parse(accRaw) : [];
      if (Array.isArray(accs)) {
        accs.forEach((acc) => {
          if (!acc || typeof acc !== 'object') return;
          const accGrp = normalizeBranchName(acc.group);
          if (accGrp !== targetBranch) return;
          const display = String(acc.displayName || acc.name || acc.username || '').trim();
          if (display && display.toLowerCase() !== 'admin') names.add(display);
        });
      }
    } catch (_e) {}
    getBranchWorkOrders(targetBranch).forEach((j) => {
      if (j.assignee) names.add(j.assignee);
      if (j.splicer1) names.add(j.splicer1);
      if (j.splicer2) names.add(j.splicer2);
    });
    return Array.from(names).slice(0, 40);
  }

  function getCurrentUserDisplayName() {
    try {
      const roleRaw = String(rawStorageGet('elec_app_current_role') || '');
      const parts = roleRaw.split('::');
      if (parts[2] && parts[2].trim()) {
        return parts[2].trim();
      }
      const u = String(
        rawStorageGet('elec_app_current_user') || rawStorageGet('elec_app_last_user_session') || ''
      ).trim();
      if (!u) return 'เจ้าหน้าที่ กฟส.';
      if (typeof root.formatTechDisplayName === 'function') {
        return String(root.formatTechDisplayName(u) || u).trim();
      }
      return u;
    } catch (_e) {
      return 'เจ้าหน้าที่ กฟส.';
    }
  }

  // =========================================================================
  // 3. รูปแบบวันที่ภาษาไทย พ.ศ.
  // =========================================================================
  function formatThaiDateTime(isoStr) {
    if (!isoStr) return '-';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    try {
      return (
        d.toLocaleDateString('th-TH', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        }) +
        ' ' +
        d.toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit'
        }) +
        ' น.'
      );
    } catch (_e) {
      return d.toISOString();
    }
  }

  function formatThaiDateOnly(yyyyMmDd) {
    if (!yyyyMmDd) return '-';
    const parts = String(yyyyMmDd).split('-');
    if (parts.length !== 3) return String(yyyyMmDd);
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(d.getTime())) return String(yyyyMmDd);
    try {
      return d.toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch (_e) {
      return `${parts[2]}/${parts[1]}/${Number(parts[0]) + 543}`;
    }
  }

  function formatHeaderThaiToday() {
    try {
      return new Date().toLocaleDateString('th-TH', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
    } catch (_e) {
      return '';
    }
  }

  function isJobCompleted(job) {
    if (!job || !WORK_TYPES[job.type]) return false;
    return job.status === WORK_TYPES[job.type].finalStatus;
  }

  // =========================================================================
  // 4. ระบบจัดเก็บรูปถ่าย (IndexedDB + Local Fallback + Google Drive Cloud)
  // =========================================================================
  function openMediaDb() {
    if (mediaDbPromise) return mediaDbPromise;
    let idb = null;
    try {
      idb = root.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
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
            try {
              db.close();
            } catch (_e) {}
            mediaDbPromise = null;
          };
          finish(db);
        };
      } catch (_e) {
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

  function writeFallbackPhotoEntry(jobId, dataUrl) {
    try {
      if (!root.localStorage) return;
      const map = readFallbackPhotoMap();
      if (!dataUrl) {
        delete map[jobId];
      } else {
        map[jobId] = dataUrl;
      }
      const keys = Object.keys(map);
      while (keys.length > 20) {
        const oldest = keys.shift();
        if (oldest && oldest !== jobId) delete map[oldest];
      }
      root.localStorage.setItem(PHOTO_FALLBACK_STORAGE_KEY, JSON.stringify(map));
    } catch (_e) {}
  }

  async function savePhotoForJob(jobId, dataUrl) {
    const cleanId = String(jobId || '').trim();
    if (!cleanId) return false;
    const cleanUrl = /^data:image\//i.test(String(dataUrl || '').trim()) ? String(dataUrl).trim() : '';
    if (cleanUrl) ramPhotoCache.set(cleanId, cleanUrl);
    else ramPhotoCache.delete(cleanId);

    const db = await openMediaDb();
    if (!db) {
      writeFallbackPhotoEntry(cleanId, cleanUrl);
      return true;
    }
    const ok = await new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        resolve(v);
      };
      try {
        const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
        tx.oncomplete = () => finish(true);
        tx.onerror = () => finish(false);
        tx.onabort = () => finish(false);
        const store = tx.objectStore(MEDIA_IDB_STORE);
        if (!cleanUrl) store.delete(cleanId);
        else store.put(cleanUrl, cleanId);
      } catch (_e) {
        finish(false);
      }
    });
    if (!ok) writeFallbackPhotoEntry(cleanId, cleanUrl);
    return true;
  }

  async function loadPhotoForJob(jobId) {
    const cleanId = String(jobId || '').trim();
    if (!cleanId) return '';
    if (ramPhotoCache.has(cleanId)) {
      return ramPhotoCache.get(cleanId) || '';
    }
    const db = await openMediaDb();
    if (db) {
      const fromDb = await new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_IDB_STORE).get(cleanId);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : '');
          req.onerror = () => resolve('');
        } catch (_e) {
          resolve('');
        }
      });
      if (fromDb && /^data:image\//i.test(fromDb)) {
        ramPhotoCache.set(cleanId, fromDb);
        return fromDb;
      }
    }
    const fb = readFallbackPhotoMap();
    const fbUrl = typeof fb[cleanId] === 'string' && /^data:image\//i.test(fb[cleanId]) ? fb[cleanId] : '';
    if (fbUrl) ramPhotoCache.set(cleanId, fbUrl);
    return fbUrl;
  }

  function compressImageFileToDataUrl(file, maxSide = 1100, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) {
        reject(new Error('กรุณาเลือกไฟล์รูปภาพเท่านั้น'));
        return;
      }
      if (typeof root.FileReader !== 'function') {
        reject(new Error('เบราว์เซอร์ไม่รองรับการอ่านไฟล์รูปภาพ'));
        return;
      }
      const reader = new root.FileReader();
      reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
      reader.onload = (ev) => {
        const rawDataUrl = String(ev?.target?.result || '');
        if (typeof root.Image !== 'function' || !root.document?.createElement) {
          resolve(rawDataUrl);
          return;
        }
        const img = new root.Image();
        img.onerror = () => reject(new Error('รูปภาพเสียหายหรือไม่รองรับ'));
        img.onload = () => {
          try {
            let width = img.naturalWidth || img.width || 800;
            let height = img.naturalHeight || img.height || 600;
            if (width > maxSide || height > maxSide) {
              if (width >= height) {
                height = Math.max(1, Math.round((height * maxSide) / width));
                width = maxSide;
              } else {
                width = Math.max(1, Math.round((width * maxSide) / height));
                height = maxSide;
              }
            }
            const canvas = root.document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawDataUrl);
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (_e) {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function createCompactThumbDataUrl(srcDataUrl) {
    const s = String(srcDataUrl || '').trim();
    if (!/^data:image\//i.test(s)) return Promise.resolve('');
    if (typeof root.Image !== 'function' || !root.document?.createElement) {
      return Promise.resolve(s.length <= 14000 ? s : '');
    }
    return new Promise((resolve) => {
      const img = new root.Image();
      const timer = safeSetTimeout(() => resolve(s.length <= 14000 ? s : ''), 1500);
      img.onerror = () => {
        safeClearTimeout(timer);
        resolve(s.length <= 14000 ? s : '');
      };
      img.onload = () => {
        safeClearTimeout(timer);
        try {
          const maxDim = 220;
          let w = img.naturalWidth || img.width || 220;
          let h = img.naturalHeight || img.height || 165;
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
          resolve(thumb && thumb.startsWith('data:image/') && thumb.length <= 15000 ? thumb : '');
        } catch (_e) {
          resolve('');
        }
      };
      img.src = s;
    });
  }

  function resolveDisplayPhotoSrc(job) {
    if (!job) return '';
    const cached = ramPhotoCache.get(job.id);
    if (cached && /^data:image\//i.test(cached)) return cached;
    if (job.photoThumbDataUrl && /^data:image\//i.test(job.photoThumbDataUrl)) {
      return job.photoThumbDataUrl;
    }
    if (job.photoDataUrl && /^data:image\//i.test(job.photoDataUrl)) {
      return job.photoDataUrl;
    }
    return '';
  }

  // =========================================================================
  // 5. การเชื่อมต่อ Cloud Multi-Node Google Apps Script ตามกลุ่ม กฟส.
  // =========================================================================
  function wtFetchWithTimeout(url, opts, timeoutMs) {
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
      try {
        ctrl.abort();
      } catch (_e) {}
    }, ms);
    return fetchFn(url, Object.assign({}, opts || {}, { signal: ctrl.signal })).finally(() =>
      safeClearTimeout(timer)
    );
  }

  function resolveBranchCloudApiUrl(branchOpt) {
    const grp = normalizeBranchName(branchOpt) || getActiveBranch();
    try {
      if (root.PeaCore && typeof root.PeaCore.resolveGroupCloudApiUrl === 'function') {
        const resolved = String(root.PeaCore.resolveGroupCloudApiUrl(grp) || '').trim();
        if (resolved) return resolved;
      }
      const savedUrl = String(rawStorageGet('elec_cloud_api_url') || '').trim();
      if (savedUrl) return savedUrl;
    } catch (_e) {}
    return FALLBACK_CLOUD_API_URL;
  }

  function getAuthEnvelope() {
    try {
      if (root.PeaCore && typeof root.PeaCore.getAuthPayloadEnvelope === 'function') {
        const env = root.PeaCore.getAuthPayloadEnvelope();
        if (env && typeof env === 'object') return env;
      }
    } catch (_e) {}
    return {
      authUser: String(rawStorageGet('elec_app_current_user') || '').trim(),
      authToken: String(rawStorageGet('elec_app_session_token') || '').trim(),
      role: getCurrentRoleBase()
    };
  }

  async function postGasActionForBranch(payloadObj, branchOpt, timeoutMs) {
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    let apiUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!apiUrl || root.navigator?.onLine === false) return null;
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) return null;
    const bodyObj = Object.assign(
      {
        authUser: auth.authUser,
        authToken: auth.authToken,
        role: auth.role,
        group: safeGrp
      },
      payloadObj || {}
    );

    for (let hop = 0; hop < 2; hop++) {
      const res = await wtFetchWithTimeout(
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

  async function uploadJobPhotoToDrive(jobRecord, fullDataUrl) {
    const s = String(fullDataUrl || '').trim();
    if (!/^data:image\//i.test(s) || root.navigator?.onLine === false || isViewerReadOnly()) {
      return '';
    }
    const safeGrp = normalizeBranchName(jobRecord?.ownerGroup) || getActiveBranch();
    if (driveUploadBlockedBranches.has(safeGrp)) return '';

    const cleanCode = String(jobRecord?.code || jobRecord?.id || 'WO')
      .replace(/[\\/:*?"<>|#%\r\n\s]+/g, '_')
      .slice(0, 28);
    try {
      const m = s.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const resp = await postGasActionForBranch(
        {
          action: 'uploadJobPhoto',
          jobId: `WT_${jobRecord.id}`,
          jobLabel: `ติดตามงานไฟฟ้า_${cleanCode}`,
          photoIndex: 1,
          group: safeGrp,
          mimeType: m ? m[1] : 'image/jpeg',
          base64Data: m ? m[2] : s
        },
        safeGrp,
        24000
      );
      const fid = String(resp?.json?.fileId || '').trim();
      if (fid && resp?.json?.status !== 'error' && resp?.json?.ok !== false) {
        return fid;
      }
      if (
        resp?.json?.drivePermissionRequired ||
        (resp?.json?.message && /DriveApp|permission|ไม่ได้รับอนุญาต/i.test(String(resp.json.message)))
      ) {
        driveUploadBlockedBranches.add(safeGrp);
      }
    } catch (_e) {}
    return '';
  }

  async function fetchFullPhotoFromDrive(driveFileId, ownerGroup) {
    const fid = String(driveFileId || '').trim();
    if (!fid || root.navigator?.onLine === false) return '';
    const safeGrp = normalizeBranchName(ownerGroup) || getActiveBranch();
    try {
      const resp = await postGasActionForBranch(
        {
          action: 'getJobPhotoBase64',
          group: safeGrp,
          fileIds: [fid],
          fileId: fid
        },
        safeGrp,
        24000
      );
      const files = resp?.json?.files;
      if (Array.isArray(files) && files[0]?.base64Data) {
        const mime = String(files[0].mimeType || 'image/jpeg').trim();
        const rawB64 = String(files[0].base64Data).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
        if (rawB64) return `data:${mime};base64,${rawB64}`;
      }
      const singleB64 = String(resp?.json?.dataUrl || resp?.json?.base64Data || '').trim();
      if (singleB64) {
        return /^data:image\//i.test(singleB64)
          ? singleB64
          : `data:image/jpeg;base64,${singleB64.replace(/\s+/g, '')}`;
      }
    } catch (_e) {}
    return '';
  }

  async function ensureFullPhotoHydratedForJob(job) {
    if (!job || !job.id) return '';
    const fromLocal = await loadPhotoForJob(job.id);
    if (fromLocal && /^data:image\//i.test(fromLocal)) return fromLocal;
    if (job.photoDriveFileId && !hydratingPhotoJobIds.has(job.id)) {
      hydratingPhotoJobIds.add(job.id);
      try {
        const downloaded = await fetchFullPhotoFromDrive(job.photoDriveFileId, job.ownerGroup);
        if (downloaded && /^data:image\//i.test(downloaded)) {
          await savePhotoForJob(job.id, downloaded);
          return downloaded;
        }
      } finally {
        hydratingPhotoJobIds.delete(job.id);
      }
    }
    return resolveDisplayPhotoSrc(job);
  }

  // =========================================================================
  // 6. การอ่าน/เขียน/ผสานข้อมูลใบงาน และ Cloud Shard ต่อสาขา กฟส.
  // =========================================================================
  function readAllSavedRecordsRaw() {
    try {
      const raw = rawStorageGet(META_STORAGE_KEY);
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
    rawStorageSet(META_STORAGE_KEY, JSON.stringify(clean));
    updateEntryBadgesInHostPages();
  }

  function normalizeLoadedJobRecord(rec, fallbackBranch) {
    const typeKey = WORK_TYPES[rec?.type] ? rec.type : 'load';
    const cfg = WORK_TYPES[typeKey];
    const status = cfg.statuses.includes(rec?.status) ? rec.status : cfg.statuses[0];
    const ownerGroup = normalizeBranchName(rec?.ownerGroup) || normalizeBranchName(fallbackBranch) || 'กฟส.บึง';
    const isFinal = status === cfg.finalStatus;
    const createdAt = String(rec?.createdAt || new Date().toISOString());
    const updatedAt = String(rec?.updatedAt || createdAt);
    const updatedAtMs =
      Number(rec?.updatedAtMs) || Date.parse(updatedAt) || Date.parse(createdAt) || Date.now();
    return {
      id: String(rec.id).trim(),
      code: String(rec.code || rec.id).trim(),
      ownerGroup,
      type: typeKey,
      location: String(rec.location || '').trim(),
      status,
      assignee: String(rec.assignee || '').trim(),
      scheduledDate: String(rec.scheduledDate || '').trim(),
      splicer1: String(rec.splicer1 || '').trim(),
      splicer2: String(rec.splicer2 || '').trim(),
      note: String(rec.note || '').trim(),
      photoDriveFileId: String(rec.photoDriveFileId || '').trim(),
      photoThumbDataUrl:
        typeof rec.photoThumbDataUrl === 'string' && /^data:image\//i.test(rec.photoThumbDataUrl)
          ? rec.photoThumbDataUrl
          : '',
      createdBy: String(rec.createdBy || '').trim(),
      updatedBy: String(rec.updatedBy || '').trim(),
      createdAt,
      updatedAt,
      updatedAtMs,
      completedAt: isFinal ? String(rec.completedAt || updatedAt) : ''
    };
  }

  function getBranchWorkOrders(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    return readAllSavedRecordsRaw()
      .filter((r) => !r._deleted && (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === targetBranch)
      .map((r) => normalizeLoadedJobRecord(r, targetBranch))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }

  function mergeWorkTrackingRecords(localArr, incomingArr) {
    const byId = new Map();
    const ingest = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((rec) => {
        if (!rec || typeof rec !== 'object' || !rec.id) return;
        const id = String(rec.id).trim();
        if (!id) return;
        const ts =
          Number(rec.updatedAtMs || rec.deletedAtMs || Date.parse(rec.updatedAt || '') || 0) || 0;
        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, { ...rec, id, updatedAtMs: ts });
          return;
        }
        const prevTs =
          Number(prev.updatedAtMs || prev.deletedAtMs || Date.parse(prev.updatedAt || '') || 0) || 0;
        if (ts >= prevTs) {
          const merged = { ...prev, ...rec, id, updatedAtMs: ts };
          if (!merged._deleted) {
            if (!merged.photoThumbDataUrl && prev.photoThumbDataUrl && merged.photoDriveFileId === prev.photoDriveFileId) {
              merged.photoThumbDataUrl = prev.photoThumbDataUrl;
            }
            if (!merged.photoDriveFileId && prev.photoDriveFileId && !rec._photoReplaced) {
              merged.photoDriveFileId = prev.photoDriveFileId;
            }
          }
          byId.set(id, merged);
        }
      });
    };
    ingest(localArr);
    ingest(incomingArr);
    return Array.from(byId.values()).sort(
      (a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0)
    );
  }

  function compactBranchRecordsForCloudQuota(allRawRecords, branchName) {
    const cleanBranch = normalizeBranchName(branchName) || 'กฟส.บึง';
    const branchRecs = (Array.isArray(allRawRecords) ? allRawRecords : [])
      .filter((r) => r && r.id && (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === cleanBranch)
      .sort((a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0))
      .slice(0, 60)
      .map((r) => {
        if (r._deleted) {
          return {
            id: r.id,
            code: String(r.code || '').slice(0, 20),
            ownerGroup: cleanBranch,
            _deleted: true,
            updatedAtMs: Number(r.updatedAtMs || Date.now()),
            deletedAtMs: Number(r.deletedAtMs || r.updatedAtMs || Date.now()),
            updatedBy: String(r.updatedBy || '').slice(0, 60)
          };
        }
        const clean = normalizeLoadedJobRecord(r, cleanBranch);
        return clean;
      });

    let serialized = JSON.stringify(branchRecs);
    if (serialized.length <= 42000) return branchRecs;

    // Trim inline thumbnails on records that already have Drive fileId (oldest first)
    for (let i = branchRecs.length - 1; i >= 0 && serialized.length > 42000; i--) {
      const rec = branchRecs[i];
      if (!rec._deleted && rec.photoThumbDataUrl && (rec.photoDriveFileId || i >= 4)) {
        branchRecs[i] = { ...rec, photoThumbDataUrl: '' };
        serialized = JSON.stringify(branchRecs);
      }
    }
    while (branchRecs.length > 8 && JSON.stringify(branchRecs).length > 44000) {
      branchRecs.pop();
    }
    return branchRecs;
  }

  function parseShardRecordsArray(shardEntry) {
    if (!shardEntry || typeof shardEntry !== 'object') return [];
    const raw = shardEntry.recordsJson;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.records)) return parsed.records;
      } catch (_e) {}
    }
    return Array.isArray(shardEntry.records) ? shardEntry.records : [];
  }

  function ingestWorkOrdersFromTechLocMap(locMapOverride) {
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
        const shardBranch = normalizeBranchName(String(k).slice(CLOUD_SHARD_PREFIX.length)) || 'กฟส.บึง';
        const arr = parseShardRecordsArray(locMap[k]);
        arr.forEach((rec) => {
          if (rec && typeof rec === 'object' && rec.id) {
            cloudRecords.push({
              ...rec,
              ownerGroup: normalizeBranchName(rec.ownerGroup) || shardBranch
            });
          }
        });
      });

      if (!cloudRecords.length) return false;
      const prevRaw = readAllSavedRecordsRaw();
      const merged = mergeWorkTrackingRecords(prevRaw, cloudRecords);
      if (JSON.stringify(merged) !== JSON.stringify(prevRaw)) {
        writeAllSavedRecordsRaw(merged);
        if (state.isOpen) renderAll();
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
    const clean = normalizeBranchName(branchName) || 'กฟส.บึง';
    const set = new Set(readPendingSyncBranches());
    set.add(clean);
    try {
      root.localStorage?.setItem(PENDING_CLOUD_SYNC_KEY, JSON.stringify(Array.from(set)));
    } catch (_e) {}
  }

  function clearBranchPendingCloudSync(branchName) {
    const clean = normalizeBranchName(branchName) || 'กฟส.บึง';
    const next = readPendingSyncBranches().filter((g) => g !== clean);
    try {
      if (next.length > 0) root.localStorage?.setItem(PENDING_CLOUD_SYNC_KEY, JSON.stringify(next));
      else root.localStorage?.removeItem(PENDING_CLOUD_SYNC_KEY);
    } catch (_e) {}
  }

  function isConfirmedGasPatchSuccess(res, json) {
    if (!res || !res.ok || !json || typeof json !== 'object') return false;
    if (json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true) {
      return false;
    }
    if (
      json.wrongNode === true ||
      json.skippedBusyRam === true ||
      json.skippedQuota === true ||
      json.patched === false
    ) {
      return false;
    }
    return true;
  }

  async function pushBranchWorkOrdersShardToCloud(branchOpt) {
    if (isViewerReadOnly() || Boolean(root.PeaCore?.simSandbox?.active)) return false;
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;

    ingestWorkOrdersFromTechLocMap();
    const allRaw = readAllSavedRecordsRaw();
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
        rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
      }
    } catch (_e) {}

    try {
      wtBroadcastChannel?.postMessage({
        type: 'WORK_TRACKING_UPDATED',
        branch: safeGrp,
        ts: Date.now()
      });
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

  async function pullLatestWorkOrdersFromCloud(forceNow) {
    if (isCloudPullInFlight || root.navigator?.onLine === false) return false;
    const now = Date.now();
    if (!forceNow && now - lastCloudPullAtMs < 8000) {
      return ingestWorkOrdersFromTechLocMap();
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) {
      return ingestWorkOrdersFromTechLocMap();
    }

    isCloudPullInFlight = true;
    state.isSyncingCloud = true;
    syncCloudStatusButtonUI();

    try {
      const safeGrp = getActiveBranch();
      let baseUrl = resolveBranchCloudApiUrl(safeGrp);
      if (!baseUrl) return false;

      for (let hop = 0; hop < 2; hop++) {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const getUrl =
          `${baseUrl}${sep}group=${encodeURIComponent(safeGrp)}` +
          `&authUser=${encodeURIComponent(auth.authUser)}` +
          `&authToken=${encodeURIComponent(auth.authToken)}` +
          `&role=${encodeURIComponent(auth.role)}` +
          `&_wt_ts=${Date.now()}`;

        const res = await wtFetchWithTimeout(getUrl, { method: 'GET' }, 18000);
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
            const regRow = data.jobs.find(
              (j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc')
            );
            if (regRow?.techLocations && typeof regRow.techLocations === 'object') {
              remoteLocMap = regRow.techLocations;
            }
          } else if (Array.isArray(data)) {
            const regRow2 = data.find(
              (j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc')
            );
            if (regRow2?.techLocations && typeof regRow2.techLocations === 'object') {
              remoteLocMap = regRow2.techLocations;
            }
          }
        }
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
            if (locTouched) {
              rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(curLoc));
            }
          } catch (_e) {}
          const changed = ingestWorkOrdersFromTechLocMap(remoteLocMap);
          if (state.isOpen) renderAll();
          return changed;
        }
        break;
      }
    } catch (_e) {
    } finally {
      isCloudPullInFlight = false;
      state.isSyncingCloud = false;
      syncCloudStatusButtonUI();
    }
    return false;
  }

  async function flushPendingWorkTrackingShards() {
    if (root.navigator?.onLine === false || isViewerReadOnly()) return;
    const pending = readPendingSyncBranches();
    for (let i = 0; i < pending.length; i++) {
      await pushBranchWorkOrdersShardToCloud(pending[i]);
    }
  }

  function installRealtimeSyncHooksOnce() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;

    root.addEventListener?.('storage', (ev) => {
      if (
        !ev ||
        !ev.key ||
        ev.key === META_STORAGE_KEY ||
        ev.key === TECH_LOC_MAP_KEY ||
        ev.key === 'elec_app_current_group'
      ) {
        ingestWorkOrdersFromTechLocMap();
        updateEntryBadgesInHostPages();
        if (state.isOpen) renderAll();
      }
    });

    root.addEventListener?.('online', () => {
      flushPendingWorkTrackingShards().catch(() => {});
      if (state.isOpen) pullLatestWorkOrdersFromCloud(true).catch(() => {});
    });

    root.addEventListener?.('popstate', () => {
      if (state.isOpen && workspaceHistoryPushed) {
        workspaceHistoryPushed = false;
        closeWorkspace(true);
      }
    });

    if (wtBroadcastChannel) {
      wtBroadcastChannel.onmessage = (ev) => {
        if (ev?.data?.type === 'WORK_TRACKING_UPDATED') {
          ingestWorkOrdersFromTechLocMap();
          updateEntryBadgesInHostPages();
          if (state.isOpen) renderAll();
        }
      };
    }

    if (root.PeaCore && typeof root.PeaCore.onRealtimeChange === 'function') {
      root.PeaCore.onRealtimeChange((keys) => {
        if (
          Array.isArray(keys) &&
          keys.some(
            (k) =>
              k === TECH_LOC_MAP_KEY ||
              k === META_STORAGE_KEY ||
              k === 'elec_app_current_group' ||
              k === 'elec_app_current_role'
          )
        ) {
          ingestWorkOrdersFromTechLocMap();
          updateEntryBadgesInHostPages();
          if (state.isOpen) renderAll();
        }
      });
    }
  }

  // =========================================================================
  // 7. Pure Business Logic: ตรวจสอบความถูกต้อง สร้าง แก้ไขภายหลัง ลบ และค้นหางาน
  // =========================================================================
  function generateNextWorkOrderCode(branchName) {
    const cleanBranch = normalizeBranchName(branchName) || getActiveBranch();
    const allBranchRaw = readAllSavedRecordsRaw().filter(
      (r) => (normalizeBranchName(r?.ownerGroup) || 'กฟส.บึง') === cleanBranch
    );
    let maxNum = 0;
    allBranchRaw.forEach((r) => {
      const m = String(r?.code || r?.id || '').match(/WO-(\d+)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    });
    return 'WO-' + String(maxNum + 1).padStart(3, '0');
  }

  function validateWorkOrderInput(input) {
    const src = input && typeof input === 'object' ? input : {};
    const typeKey = String(src.type || '').trim();
    const cfg = WORK_TYPES[typeKey];
    if (!cfg) {
      return { ok: false, field: 'type', message: 'กรุณาเลือกประเภทงานไฟฟ้าให้ถูกต้อง' };
    }
    const location = String(src.location || '').trim();
    if (!location) {
      return { ok: false, field: 'location', message: 'กรุณาระบุสถานที่ / รายละเอียดหน้างาน' };
    }
    const status = cfg.statuses.includes(src.status) ? src.status : cfg.statuses[0];

    const hasPhoto = Boolean(
      (typeof src.photoDataUrl === 'string' && /^data:image\//i.test(src.photoDataUrl.trim())) ||
        (typeof src.photoThumbDataUrl === 'string' && /^data:image\//i.test(src.photoThumbDataUrl.trim())) ||
        String(src.photoDriveFileId || '').trim()
    );
    if (!hasPhoto) {
      return { ok: false, field: 'photo', message: 'กรุณาแนบรูปถ่ายหน้างาน 1 รูป (ถ่ายรูปหรือเลือกรูป)' };
    }

    const assignee = String(src.assignee || '').trim();
    if (cfg.hasSingleAssignee && !assignee) {
      return {
        ok: false,
        field: 'assignee',
        message: `กรุณาระบุชื่อผู้รับงานสำหรับ${cfg.label}`
      };
    }

    const scheduledDate = String(src.scheduledDate || '').trim();
    if (status === 'กำหนดปรับปรุงวันที่' && !scheduledDate) {
      return {
        ok: false,
        field: 'scheduledDate',
        message: 'กรุณาระบุวันที่กำหนดปรับปรุง'
      };
    }

    const splicer1 = String(src.splicer1 || '').trim();
    const splicer2 = String(src.splicer2 || '').trim();
    const needSplicers = cfg.hasDualSplicersOnComplete && status === cfg.finalStatus;
    if (needSplicers && (!splicer1 || !splicer2)) {
      return {
        ok: false,
        field: !splicer1 ? 'splicer1' : 'splicer2',
        message: 'งานเชื่อมสายเมื่อเสร็จสิ้น ต้องระบุเจ้าหน้าที่ผู้เชื่อมสายครบทั้ง 2 คน'
      };
    }

    return {
      ok: true,
      normalized: {
        type: typeKey,
        location,
        status,
        assignee,
        scheduledDate:
          cfg.statuses.includes('กำหนดปรับปรุงวันที่') &&
          (status === 'กำหนดปรับปรุงวันที่' || status === cfg.finalStatus)
            ? scheduledDate
            : status === 'กำหนดปรับปรุงวันที่'
            ? scheduledDate
            : '',
        splicer1: cfg.hasDualSplicersOnComplete ? (needSplicers ? splicer1 : splicer1) : '',
        splicer2: cfg.hasDualSplicersOnComplete ? (needSplicers ? splicer2 : splicer2) : '',
        note: String(src.note || '').trim()
      }
    };
  }

  async function createWorkOrderRecord(input, opts) {
    if (isViewerReadOnly()) {
      return { ok: false, message: 'บัญชีผู้ชม (Viewer) เป็นโหมดอ่านอย่างเดียว ไม่สามารถสร้างใบงานได้' };
    }
    const check = validateWorkOrderInput(input);
    if (!check.ok) return check;

    const targetBranch = isAdminUser()
      ? normalizeBranchName(opts?.ownerGroup || input?.ownerGroup) || getActiveBranch()
      : getUserOwnBranch();
    const actor = String(opts?.actorName || getCurrentUserDisplayName()).trim();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const code = generateNextWorkOrderCode(targetBranch);
    const id = `wt_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
    const cfg = WORK_TYPES[check.normalized.type];
    const isFinal = check.normalized.status === cfg.finalStatus;

    const fullPhoto =
      typeof input.photoDataUrl === 'string' && /^data:image\//i.test(input.photoDataUrl.trim())
        ? input.photoDataUrl.trim()
        : '';
    const thumbUrl = fullPhoto
      ? await createCompactThumbDataUrl(fullPhoto)
      : String(input.photoThumbDataUrl || '').trim();

    const record = {
      id,
      code,
      ownerGroup: targetBranch,
      type: check.normalized.type,
      location: check.normalized.location,
      status: check.normalized.status,
      assignee: check.normalized.assignee,
      scheduledDate: check.normalized.scheduledDate,
      splicer1: check.normalized.splicer1,
      splicer2: check.normalized.splicer2,
      note: check.normalized.note,
      photoDriveFileId: String(input.photoDriveFileId || '').trim(),
      photoThumbDataUrl: thumbUrl,
      createdBy: actor,
      updatedBy: actor,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedAtMs: nowMs,
      completedAt: isFinal ? nowIso : ''
    };

    if (fullPhoto) {
      await savePhotoForJob(id, fullPhoto);
    }

    const allRaw = readAllSavedRecordsRaw();
    allRaw.unshift(record);
    writeAllSavedRecordsRaw(allRaw);

    let cloudSyncPromise = Promise.resolve(false);
    if (opts?.skipCloudSync !== true) {
      cloudSyncPromise = (async () => {
        if (fullPhoto && !record.photoDriveFileId) {
          const driveId = await uploadJobPhotoToDrive(record, fullPhoto);
          if (driveId) {
            const latest = readAllSavedRecordsRaw();
            const idx = latest.findIndex((x) => x && x.id === id);
            if (idx >= 0 && !latest[idx]._deleted) {
              latest[idx] = { ...latest[idx], photoDriveFileId: driveId };
              writeAllSavedRecordsRaw(latest);
            }
          }
        }
        return await pushBranchWorkOrdersShardToCloud(targetBranch);
      })().catch(() => false);
    }

    return { ok: true, record, cloudSyncPromise };
  }

  async function updateWorkOrderRecord(jobId, patchInput, opts) {
    if (isViewerReadOnly()) {
      return { ok: false, message: 'บัญชีผู้ชม (Viewer) เป็นโหมดอ่านอย่างเดียว ไม่สามารถแก้ไขใบงานได้' };
    }
    const cleanId = String(jobId || '').trim();
    const allRaw = readAllSavedRecordsRaw();
    const idx = allRaw.findIndex((r) => r && !r._deleted && r.id === cleanId);
    if (idx < 0) {
      return { ok: false, message: 'ไม่พบใบงานที่ต้องการแก้ไข' };
    }
    const existing = normalizeLoadedJobRecord(allRaw[idx]);
    const allowedBranch = isAdminUser() ? existing.ownerGroup : getUserOwnBranch();
    if (existing.ownerGroup !== allowedBranch) {
      return { ok: false, message: 'ไม่อนุญาตให้แก้ไขใบงานข้ามกลุ่ม กฟส.' };
    }

    const mergedCandidate = {
      type: patchInput?.type !== undefined ? patchInput.type : existing.type,
      location: patchInput?.location !== undefined ? patchInput.location : existing.location,
      status: patchInput?.status !== undefined ? patchInput.status : existing.status,
      assignee: patchInput?.assignee !== undefined ? patchInput.assignee : existing.assignee,
      scheduledDate:
        patchInput?.scheduledDate !== undefined ? patchInput.scheduledDate : existing.scheduledDate,
      splicer1: patchInput?.splicer1 !== undefined ? patchInput.splicer1 : existing.splicer1,
      splicer2: patchInput?.splicer2 !== undefined ? patchInput.splicer2 : existing.splicer2,
      note: patchInput?.note !== undefined ? patchInput.note : existing.note,
      photoDataUrl:
        patchInput?.photoDataUrl !== undefined
          ? patchInput.photoDataUrl
          : ramPhotoCache.get(cleanId) || '',
      photoThumbDataUrl:
        patchInput?.photoThumbDataUrl !== undefined
          ? patchInput.photoThumbDataUrl
          : existing.photoThumbDataUrl,
      photoDriveFileId:
        patchInput?.photoReplaced === true
          ? String(patchInput?.photoDriveFileId || '')
          : patchInput?.photoDriveFileId !== undefined
          ? patchInput.photoDriveFileId
          : existing.photoDriveFileId
    };

    const check = validateWorkOrderInput(mergedCandidate);
    if (!check.ok) return check;

    const cfg = WORK_TYPES[check.normalized.type];
    const wasCompleted = isJobCompleted(existing);
    const nowCompleted = check.normalized.status === cfg.finalStatus;
    const nowMs = Math.max(Date.now(), (Number(existing.updatedAtMs) || 0) + 1);
    const nowIso = new Date(nowMs).toISOString();
    const actor = String(opts?.actorName || getCurrentUserDisplayName()).trim();

    let nextThumb = existing.photoThumbDataUrl;
    let nextDriveId = existing.photoDriveFileId;
    const newFullPhoto =
      patchInput?.photoReplaced === true &&
      typeof patchInput?.photoDataUrl === 'string' &&
      /^data:image\//i.test(patchInput.photoDataUrl.trim())
        ? patchInput.photoDataUrl.trim()
        : '';

    if (newFullPhoto) {
      nextThumb = await createCompactThumbDataUrl(newFullPhoto);
      nextDriveId = '';
      await savePhotoForJob(cleanId, newFullPhoto);
    }

    const updatedRecord = {
      ...existing,
      type: check.normalized.type,
      location: check.normalized.location,
      status: check.normalized.status,
      assignee: check.normalized.assignee,
      scheduledDate: check.normalized.scheduledDate,
      splicer1: check.normalized.splicer1,
      splicer2: check.normalized.splicer2,
      note: check.normalized.note,
      photoThumbDataUrl: nextThumb,
      photoDriveFileId: nextDriveId,
      _photoReplaced: Boolean(newFullPhoto),
      updatedBy: actor,
      updatedAt: nowIso,
      updatedAtMs: nowMs,
      completedAt: nowCompleted ? (wasCompleted && existing.completedAt ? existing.completedAt : nowIso) : ''
    };

    allRaw[idx] = updatedRecord;
    writeAllSavedRecordsRaw(allRaw);

    let cloudSyncPromise = Promise.resolve(false);
    if (opts?.skipCloudSync !== true) {
      cloudSyncPromise = (async () => {
        if (newFullPhoto) {
          const driveId = await uploadJobPhotoToDrive(updatedRecord, newFullPhoto);
          if (driveId) {
            const latest = readAllSavedRecordsRaw();
            const lIdx = latest.findIndex((x) => x && x.id === cleanId);
            if (lIdx >= 0 && !latest[lIdx]._deleted) {
              latest[lIdx] = { ...latest[lIdx], photoDriveFileId: driveId };
              writeAllSavedRecordsRaw(latest);
            }
          }
        }
        return await pushBranchWorkOrdersShardToCloud(existing.ownerGroup);
      })().catch(() => false);
    }

    return {
      ok: true,
      record: updatedRecord,
      wasCompleted,
      nowCompleted,
      cloudSyncPromise
    };
  }

  async function deleteWorkOrderRecord(jobId, opts) {
    if (isViewerReadOnly()) {
      return { ok: false, message: 'บัญชีผู้ชม (Viewer) เป็นโหมดอ่านอย่างเดียว ไม่สามารถลบใบงานได้' };
    }
    const cleanId = String(jobId || '').trim();
    const allRaw = readAllSavedRecordsRaw();
    const idx = allRaw.findIndex((r) => r && !r._deleted && r.id === cleanId);
    if (idx < 0) return { ok: false, message: 'ไม่พบใบงานที่ต้องการลบ' };

    const existing = normalizeLoadedJobRecord(allRaw[idx]);
    const allowedBranch = isAdminUser() ? existing.ownerGroup : getUserOwnBranch();
    if (existing.ownerGroup !== allowedBranch) {
      return { ok: false, message: 'ไม่อนุญาตให้ลบใบงานข้ามกลุ่ม กฟส.' };
    }

    const nowMs = Math.max(Date.now(), (Number(existing.updatedAtMs) || 0) + 1);
    const actor = String(opts?.actorName || getCurrentUserDisplayName()).trim();
    allRaw[idx] = {
      id: existing.id,
      code: existing.code,
      ownerGroup: existing.ownerGroup,
      _deleted: true,
      updatedAtMs: nowMs,
      deletedAtMs: nowMs,
      updatedBy: actor
    };
    writeAllSavedRecordsRaw(allRaw);
    await savePhotoForJob(cleanId, '');

    let cloudSyncPromise = Promise.resolve(false);
    if (opts?.skipCloudSync !== true) {
      cloudSyncPromise = pushBranchWorkOrdersShardToCloud(existing.ownerGroup).catch(() => false);
    }
    return { ok: true, deletedCode: existing.code, cloudSyncPromise };
  }

  function filterWorkOrders(jobsList, filterOpts, queryArg) {
    const list = jobsList && typeof jobsList.length === 'number' ? Array.from(jobsList) : [];
    const isStringArg = typeof filterOpts === 'string';
    const typeFilter = String((isStringArg ? filterOpts : filterOpts?.typeFilter) || 'all').trim();
    const query = String((isStringArg ? queryArg : filterOpts?.query) || '').trim().toLowerCase();
    return list.filter((j) => {
      if (!j) return false;
      if (typeFilter !== 'all' && j.type !== typeFilter) return false;
      if (!query) return true;
      const cfg = WORK_TYPES[j.type];
      const hay = [
        j.code,
        j.id,
        cfg ? cfg.label : '',
        j.location,
        j.assignee,
        j.splicer1,
        j.splicer2,
        j.status,
        j.scheduledDate,
        formatThaiDateOnly(j.scheduledDate),
        j.note,
        j.createdBy,
        j.updatedBy
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    });
  }

  // =========================================================================
  // 8. Scoped Stylesheet (Self-Contained 100% Offline & Online)
  // =========================================================================
  function injectScopedStylesOnce() {
    const doc = root.document;
    if (!doc?.head || doc.getElementById('peaWorkTrackingScopedStyle')) return;
    const st = doc.createElement('style');
    st.id = 'peaWorkTrackingScopedStyle';
    st.textContent = `
      #peaWorkTrackingOverlay {
        position: fixed;
        inset: 0;
        z-index: 1240;
        background: #f1f5f9;
        color: #0f172a;
        overflow-y: auto;
        overflow-x: hidden;
        font-family: 'Sarabun', 'Prompt', sans-serif;
      }
      #peaWorkTrackingOverlay.hidden {
        display: none !important;
      }
      .pwt-logo-emblem {
        filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.72));
      }
      .pwt-header {
        background: linear-gradient(90deg, #1e1b4b 0%, #312e81 52%, #3b0764 100%);
        color: #ffffff;
        border-bottom: 4px solid #fbbf24;
        box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.28);
        position: sticky;
        top: 0;
        z-index: 30;
      }
      .pwt-container {
        max-width: 80rem;
        margin: 0 auto;
        padding: 1rem;
      }
      @media (min-width: 640px) {
        .pwt-container { padding: 1.25rem 1.5rem; }
      }
      @media (min-width: 1024px) {
        .pwt-container { padding: 1.5rem 2rem; }
      }
      .pwt-kpi-grid {
        display: grid;
        grid-template-columns: repeat(1, minmax(0, 1fr));
        gap: 0.85rem;
      }
      @media (min-width: 640px) {
        .pwt-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (min-width: 1024px) {
        .pwt-kpi-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      }
      .pwt-main-grid {
        display: grid;
        grid-template-columns: repeat(1, minmax(0, 1fr));
        gap: 1.5rem;
        align-items: start;
      }
      @media (min-width: 1024px) {
        .pwt-main-grid {
          grid-template-columns: 380px minmax(0, 1fr);
        }
      }
      @media (min-width: 1280px) {
        .pwt-main-grid {
          grid-template-columns: 410px minmax(0, 1fr);
        }
      }
      .pwt-completed-grid {
        display: grid;
        grid-template-columns: repeat(1, minmax(0, 1fr));
        gap: 1rem;
      }
      @media (min-width: 768px) {
        .pwt-completed-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (min-width: 1280px) {
        .pwt-completed-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      }
      .pwt-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 1rem;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
      }
      .pwt-type-pill-sky { background: #f0f9ff; color: #075985; border: 1px solid #bae6fd; }
      .pwt-type-pill-amber { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
      .pwt-type-pill-purple { background: #faf5ff; color: #6b21a8; border: 1px solid #e9d5ff; }
      .pwt-type-pill-teal { background: #f0fdfa; color: #115e59; border: 1px solid #99f6e4; }

      .pwt-bar-sky { background: #0ea5e9; }
      .pwt-bar-amber { background: #f59e0b; }
      .pwt-bar-purple { background: #9333ea; }
      .pwt-bar-teal { background: #0d9488; }

      .pwt-step-done-sky { background: #0ea5e9; color: #fff; }
      .pwt-step-done-amber { background: #f59e0b; color: #fff; }
      .pwt-step-done-purple { background: #9333ea; color: #fff; }
      .pwt-step-done-teal { background: #0d9488; color: #fff; }

      .pwt-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 1280;
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(3px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0.75rem;
      }
      .pwt-modal-backdrop.hidden {
        display: none !important;
      }
      .pwt-modal-panel {
        background: #ffffff;
        border-radius: 1rem;
        box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.38);
        width: 100%;
        max-width: 36rem;
        max-height: 92dvh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid #e2e8f0;
      }
      #peaWtInlineToast {
        position: fixed;
        right: 1rem;
        bottom: 1.25rem;
        z-index: 1320;
        background: #0f172a;
        color: #ffffff;
        padding: 0.75rem 1.1rem;
        border-radius: 0.85rem;
        font-size: 0.82rem;
        font-weight: 700;
        box-shadow: 0 15px 30px rgba(15, 23, 42, 0.35);
        border: 1px solid #334155;
        transform: translateY(20px);
        opacity: 0;
        pointer-events: none;
        transition: all 0.2s ease;
        max-width: calc(100vw - 2rem);
      }
      #peaWtInlineToast[data-tone="error"] {
        background: #be123c;
        border-color: #fda4af;
      }
      #peaWtInlineToast.is-visible {
        transform: translateY(0);
        opacity: 1;
      }
      .pwt-input {
        width: 100%;
        border-radius: 0.75rem;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        padding: 0.6rem 0.85rem;
        font-size: 0.875rem;
        color: #0f172a;
        transition: border-color 0.15s ease, background-color 0.15s ease;
      }
      .pwt-input:focus {
        background: #ffffff;
        border-color: #4f46e5;
        outline: none;
        box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.16);
      }
      .pwt-filter-tab {
        padding: 0.42rem 0.8rem;
        border-radius: 0.65rem;
        font-size: 0.76rem;
        font-weight: 700;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }
      .pwt-filter-tab:hover {
        background: #f8fafc;
      }
      .pwt-filter-tab.is-active-indigo {
        background: #312e81;
        color: #ffffff;
        border-color: #312e81;
      }
      .pwt-filter-tab.is-active-emerald {
        background: #047857;
        color: #ffffff;
        border-color: #047857;
      }
    `;
    doc.head.appendChild(st);
  }

  // =========================================================================
  // 9. อัปเดตตัวเลขแจ้งเตือนจำนวนใบงานคงค้างของ กฟส. บนปุ่มหน้าแรกและหน้าช่าง
  // =========================================================================
  function updateEntryBadgesInHostPages() {
    const doc = root.document;
    if (!doc) return;
    try {
      const branchJobs = getBranchWorkOrders(getActiveBranch());
      const activeCount = branchJobs.filter((j) => !isJobCompleted(j)).length;
      [
        'wtMainActiveCountBadge',
        'wtMainHeaderCountBadge',
        'wtTechActiveCountBadge',
        'wtTechTabCountBadge',
        'wtTechTabPhCountBadge'
      ].forEach((id) => {
        const el = doc.getElementById(id);
        if (!el) return;
        el.textContent = String(activeCount);
        el.classList.toggle('hidden', activeCount <= 0);
      });
    } catch (_e) {}
  }

  function syncCloudStatusButtonUI() {
    const doc = root.document;
    if (!doc) return;
    const btn = doc.getElementById('peaWtSyncCloudBtn');
    if (!btn) return;
    const pendingCnt = readPendingSyncBranches().includes(getActiveBranch()) ? 1 : 0;
    if (state.isSyncingCloud) {
      btn.textContent = '⏳ กำลังซิงค์...';
      btn.disabled = true;
    } else if (pendingCnt > 0) {
      btn.textContent = '☁️ รอส่งซิงค์ (แตะซิงค์)';
      btn.disabled = false;
    } else {
      btn.textContent = '🔄 ซิงค์ข้อมูล กฟส.';
      btn.disabled = false;
    }
  }

  // =========================================================================
  // 10. สร้าง DOM โครงสร้างหลักของระบบติดตามงานไฟฟ้า (อ้างอิงโค้ดตัวอย่าง + ตัดส่วนไม่เกี่ยวข้องออกทั้งหมด)
  // =========================================================================
  function ensureWorkspaceDomMounted() {
    const doc = root.document;
    if (!doc?.body) return null;
    injectScopedStylesOnce();

    let overlay = doc.getElementById('peaWorkTrackingOverlay');
    if (overlay) return overlay;

    overlay = doc.createElement('div');
    overlay.id = 'peaWorkTrackingOverlay';
    overlay.className = 'hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'ระบบติดตามงานไฟฟ้า');

    overlay.innerHTML = `
      <!-- HEADER & INLINE SVG ELECTRICAL EMBLEM -->
      <header class="pwt-header">
        <div class="pwt-container" style="padding-top:0.85rem;padding-bottom:0.85rem;">
          <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
            <div class="flex items-center gap-3.5 min-w-0">
              <div class="w-14 h-14 sm:w-16 sm:h-16 shrink-0 flex items-center justify-center">
                <svg class="w-full h-full pwt-logo-emblem" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ตราสัญลักษณ์ระบบติดตามงานไฟฟ้า">
                  <defs>
                    <linearGradient id="pwtGoldRim" x1="10" y1="5" x2="110" y2="115" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#FEF08A"/>
                      <stop offset="45%" stop-color="#F59E0B"/>
                      <stop offset="100%" stop-color="#B45309"/>
                    </linearGradient>
                    <linearGradient id="pwtShieldCore" x1="20" y1="15" x2="100" y2="105" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#312E81"/>
                      <stop offset="55%" stop-color="#1E1B4B"/>
                      <stop offset="100%" stop-color="#0F172A"/>
                    </linearGradient>
                    <linearGradient id="pwtBoltGold" x1="45" y1="22" x2="78" y2="96" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#FFFBEB"/>
                      <stop offset="35%" stop-color="#FDE047"/>
                      <stop offset="100%" stop-color="#F59E0B"/>
                    </linearGradient>
                  </defs>
                  <polygon points="60,4 108,28 108,84 60,116 12,84 12,28" fill="url(#pwtGoldRim)" stroke="#FFFFFF" stroke-width="2.5"/>
                  <polygon points="60,11 101,32 101,80 60,108 19,80 19,32" fill="url(#pwtShieldCore)" stroke="#FEF9C3" stroke-width="2"/>
                  <path d="M22 47 Q 38 56 46 45" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>
                  <path d="M22 61 Q 36 69 43 59" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.75"/>
                  <path d="M74 45 Q 82 56 98 47" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>
                  <path d="M77 59 Q 84 69 98 61" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.75"/>
                  <g stroke="#E2E8F0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">
                    <line x1="60" y1="24" x2="41" y2="88"/>
                    <line x1="60" y1="24" x2="79" y2="88"/>
                    <line x1="43" y1="43" x2="77" y2="43"/>
                    <line x1="39" y1="57" x2="81" y2="57"/>
                    <line x1="51" y1="55" x2="69" y2="72"/>
                    <line x1="69" y1="55" x2="51" y2="72"/>
                    <line x1="45" y1="73" x2="75" y2="73"/>
                    <line x1="35" y1="88" x2="85" y2="88"/>
                  </g>
                  <circle cx="43" cy="43" r="2.2" fill="#38BDF8"/>
                  <circle cx="77" cy="43" r="2.2" fill="#38BDF8"/>
                  <circle cx="39" cy="57" r="2.2" fill="#38BDF8"/>
                  <circle cx="81" cy="57" r="2.2" fill="#38BDF8"/>
                  <polygon points="65,24 46,61 59,61 52,96 76,54 62,54" fill="url(#pwtBoltGold)" stroke="#78350F" stroke-width="1.4" stroke-linejoin="round"/>
                </svg>
              </div>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase bg-amber-400 text-indigo-950 rounded-md shadow-sm">
                    ELECTRICAL WORK TRACKER
                  </span>
                  <span id="peaWtTodayBadge" class="text-xs text-indigo-200 font-medium"></span>
                </div>
                <h1 class="text-lg sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                  ระบบติดตามงานไฟฟ้า
                </h1>
                <div class="flex flex-wrap items-center gap-2 mt-1">
                  <span id="peaWtBranchLockBadge" class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-300/45 text-emerald-100 text-xs font-bold"></span>
                  <select id="peaWtAdminBranchSelect" aria-label="เลือกกลุ่ม กฟส. สำหรับแอดมิน" class="hidden bg-indigo-950/90 text-amber-200 border border-amber-400/60 rounded-lg px-2.5 py-1 text-xs font-bold"></select>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="peaWtScrollCreateBtn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-amber-400 hover:bg-amber-300 text-indigo-950 shadow transition">
                <span>➕ สร้างใบงานใหม่</span>
              </button>
              <button type="button" id="peaWtSyncCloudBtn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition">
                🔄 ซิงค์ข้อมูล กฟส.
              </button>
              <button type="button" id="peaWtBackCloseBtn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-rose-500/95 hover:bg-rose-600 text-white shadow transition">
                ⬅️ กลับหน้าหลัก
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- MAIN WORKSPACE -->
      <main class="pwt-container space-y-6" style="padding-bottom:3.5rem;">
        <datalist id="peaWtStaffSuggestionsList"></datalist>

        <!-- แถบค้นหางานรวม + ปุ่มค้นหางาน -->
        <section class="pwt-card p-3.5 sm:p-4">
          <form id="peaWtGlobalSearchForm" class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div class="relative flex-1">
              <input
                type="text"
                id="peaWtGlobalSearchInput"
                aria-label="ค้นหาใบงานติดตามงานไฟฟ้า"
                placeholder="พิมพ์รหัสใบงาน (WO-...), สถานที่, หม้อแปลง, ผู้รับงาน, ผู้เชื่อมสาย หรือสถานะ..."
                class="pwt-input"
                style="padding-right:2.2rem;"
              />
              <button
                type="button"
                id="peaWtGlobalSearchClearBtn"
                aria-label="ล้างคำค้นหางาน"
                class="hidden absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm font-bold px-1"
              >✕</button>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                id="peaWtGlobalSearchSubmitBtn"
                class="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs sm:text-sm font-extrabold shadow-sm transition"
              >
                🔍 ค้นหางาน
              </button>
              <button
                type="button"
                id="peaWtGlobalSearchResetBtn"
                class="hidden px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition"
              >
                แสดงทั้งหมด
              </button>
            </div>
          </form>
          <div id="peaWtGlobalSearchResultBanner" class="hidden mt-2.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-900 flex flex-wrap items-center justify-between gap-2"></div>
        </section>

        <!-- SUMMARY KPI CARDS -->
        <section aria-label="ภาพรวมสถานะงานไฟฟ้า">
          <div class="pwt-kpi-grid" id="peaWtKpiSummaryGrid"></div>
          <div class="pwt-kpi-grid mt-3" id="peaWtTypeSummaryGrid"></div>
        </section>

        <!-- CREATE FORM + SECTION 1: ACTIVE WORK ORDERS -->
        <div class="pwt-main-grid">
          <!-- LEFT COLUMN: ฟอร์มสร้างใบงานใหม่ -->
          <aside id="peaWtCreateFormSection" class="pwt-card overflow-hidden">
            <div style="background:linear-gradient(90deg,#1e1b4b,#312e81);" class="px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h2 class="text-base font-bold flex items-center gap-2">📝 บันทึกใบงานไฟฟ้าใหม่</h2>
                <p id="peaWtCreateBranchHint" class="text-xs text-indigo-200 mt-0.5"></p>
              </div>
              <span class="text-xs font-bold bg-amber-400 text-indigo-950 px-2.5 py-1 rounded-md">NEW</span>
            </div>

            <div id="peaWtViewerReadOnlyNotice" class="hidden m-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
              👁️ บัญชีผู้ชม (Viewer) สามารถดูและค้นหาใบงานในกลุ่ม กฟส. ได้อย่างเดียว
            </div>

            <form id="peaWtCreateJobForm" class="p-5 space-y-4" novalidate>
              <div>
                <label for="peaWtCreateType" class="block text-sm font-bold text-slate-700 mb-1.5">
                  1. ประเภทงานไฟฟ้า <span class="text-rose-600">*</span>
                </label>
                <select id="peaWtCreateType" class="pwt-input font-semibold">
                  <option value="load">⚡ งานวัดโหลด</option>
                  <option value="voltage">📉 งานไฟตก</option>
                  <option value="pole">🏗️ งานย้ายเสาเข้าที่</option>
                  <option value="splice">🔗 งานเชื่อมสาย</option>
                </select>
              </div>

              <div>
                <label for="peaWtCreateLocation" class="block text-sm font-bold text-slate-700 mb-1.5">
                  2. สถานที่ / รายละเอียดหน้างาน <span class="text-rose-600">*</span>
                </label>
                <textarea
                  id="peaWtCreateLocation"
                  rows="3"
                  placeholder="ระบุพิกัดเสาไฟ หม้อแปลง ซอย ถนน หรืออาการที่ตรวจพบ..."
                  class="pwt-input"
                ></textarea>
              </div>

              <div id="peaWtCreateAssigneeWrap" class="hidden">
                <label for="peaWtCreateAssignee" class="block text-sm font-bold text-slate-700 mb-1.5">
                  ผู้รับงาน <span class="text-rose-600">*</span>
                  <span class="text-xs font-normal text-indigo-700">(บังคับสำหรับงานไฟตก / ย้ายเสา)</span>
                </label>
                <input
                  type="text"
                  id="peaWtCreateAssignee"
                  list="peaWtStaffSuggestionsList"
                  placeholder="ระบุชื่อช่าง / ผู้รับผิดชอบงาน"
                  class="pwt-input"
                />
              </div>

              <div>
                <label for="peaWtCreateStatus" class="block text-sm font-bold text-slate-700 mb-1.5">
                  3. สถานะเริ่มต้น / สถานะปัจจุบัน <span class="text-rose-600">*</span>
                </label>
                <select id="peaWtCreateStatus" class="pwt-input font-semibold"></select>
              </div>

              <div id="peaWtCreateScheduledWrap" class="hidden p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                <label for="peaWtCreateScheduledDate" class="block text-sm font-bold text-amber-900 mb-1">
                  📅 วันที่กำหนดปรับปรุง <span class="text-rose-600">*</span>
                </label>
                <input type="date" id="peaWtCreateScheduledDate" class="pwt-input bg-white" />
              </div>

              <div id="peaWtCreateSplicersWrap" class="hidden p-3.5 rounded-xl bg-teal-50 border border-teal-200 space-y-2.5">
                <p class="text-xs font-bold text-teal-900">👷 ระบุเจ้าหน้าที่ผู้เชื่อมสายครบ 2 คน (เมื่อเชื่อมสายเสร็จสิ้น)</p>
                <div>
                  <label for="peaWtCreateSplicer1" class="block text-xs font-bold text-teal-800 mb-1">
                    เจ้าหน้าที่ผู้เชื่อมสาย คนที่ 1 <span class="text-rose-600">*</span>
                  </label>
                  <input type="text" id="peaWtCreateSplicer1" list="peaWtStaffSuggestionsList" placeholder="ชื่อ-สกุล คนที่ 1" class="pwt-input bg-white" />
                </div>
                <div>
                  <label for="peaWtCreateSplicer2" class="block text-xs font-bold text-teal-800 mb-1">
                    เจ้าหน้าที่ผู้เชื่อมสาย คนที่ 2 <span class="text-rose-600">*</span>
                  </label>
                  <input type="text" id="peaWtCreateSplicer2" list="peaWtStaffSuggestionsList" placeholder="ชื่อ-สกุล คนที่ 2" class="pwt-input bg-white" />
                </div>
              </div>

              <div>
                <label for="peaWtCreateNote" class="block text-sm font-bold text-slate-700 mb-1.5">
                  หมายเหตุเพิ่มเติม (ถ้ามี)
                </label>
                <input type="text" id="peaWtCreateNote" placeholder="เช่น เบอร์โทรผู้แจ้ง, หมายเลขหม้อแปลง..." class="pwt-input" />
              </div>

              <!-- รูปถ่ายหน้างาน 1 รูป -->
              <div>
                <label class="block text-sm font-bold text-slate-700 mb-1.5">
                  4. รูปถ่ายหน้างานแนบ (1 รูป) <span class="text-rose-600">*</span>
                </label>
                <input type="file" id="peaWtCreateCameraInput" accept="image/*" capture="environment" class="hidden" />
                <input type="file" id="peaWtCreateGalleryInput" accept="image/*" class="hidden" />

                <div class="grid grid-cols-2 gap-2 mb-2.5">
                  <button
                    type="button"
                    id="peaWtCreateCameraBtn"
                    class="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition"
                  >
                    📷 ถ่ายรูป (กล้องหลัง)
                  </button>
                  <button
                    type="button"
                    id="peaWtCreateGalleryBtn"
                    class="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold transition"
                  >
                    🖼️ เลือกรูปจากเครื่อง
                  </button>
                </div>

                <div id="peaWtCreatePhotoEmptyBox" class="border-2 border-dashed border-slate-300 rounded-xl p-4 text-center bg-slate-50">
                  <p class="text-xs font-semibold text-slate-500">ยังไม่ได้แนบรูปถ่ายหน้างาน (ระบบย่อขนาดและซิงค์เข้ากลุ่ม กฟส. อัตโนมัติ)</p>
                </div>
                <div id="peaWtCreatePhotoPreviewBox" class="hidden relative rounded-xl overflow-hidden border border-slate-300 bg-slate-900">
                  <img id="peaWtCreatePhotoPreviewImg" src="" alt="ตัวอย่างรูปถ่ายหน้างาน" class="w-full h-44 object-cover" />
                  <div class="absolute top-2 right-2">
                    <button type="button" id="peaWtCreateClearPhotoBtn" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow">
                      ✕ ลบรูป
                    </button>
                  </div>
                </div>
              </div>

              <div id="peaWtCreateErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"></div>

              <button
                type="submit"
                id="peaWtCreateSubmitBtn"
                style="background:linear-gradient(90deg,#312e81,#4338ca);"
                class="w-full py-3 px-4 rounded-xl text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2"
              >
                💾 บันทึกใบงานเข้ากลุ่ม กฟส.
              </button>
            </form>
          </aside>

          <!-- RIGHT COLUMN: ส่วนที่ 1 รายการงานกำลังดำเนินการ -->
          <section aria-label="รายการงานกำลังดำเนินการ" class="space-y-4 min-w-0">
            <div class="pwt-card p-4 sm:p-5">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-200">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full bg-amber-500"></span>
                    <h2 class="text-lg font-extrabold text-slate-900">ส่วนที่ 1: รายการงานกำลังดำเนินการ</h2>
                    <span id="peaWtActiveBadgeCount" class="px-2.5 py-0.5 text-xs font-extrabold rounded-md bg-amber-100 text-amber-800">0 งาน</span>
                  </div>
                  <p class="text-xs text-slate-500 mt-0.5">กดปุ่ม “แก้ไข / อัปเดต” เพื่อปรับสถานะ แก้ไขรายละเอียด หรือย้ายไปส่วนงานเสร็จสิ้น</p>
                </div>

                <form id="peaWtActiveSearchForm" class="flex items-center gap-1.5 w-full sm:w-auto">
                  <input
                    type="text"
                    id="peaWtActiveSearchInput"
                    aria-label="ค้นหาเฉพาะงานกำลังดำเนินการ"
                    placeholder="ค้นหาในงานกำลังดำเนินการ..."
                    class="pwt-input text-xs"
                    style="min-width:175px;padding-top:0.45rem;padding-bottom:0.45rem;"
                  />
                  <button type="submit" class="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold shrink-0 transition">
                    🔍 ค้นหางาน
                  </button>
                </form>
              </div>

              <div class="flex items-center gap-1.5 overflow-x-auto pt-3.5 pb-1" id="peaWtActiveFilterTabs" role="tablist"></div>
            </div>

            <div id="peaWtActiveJobsList" class="space-y-3.5"></div>
          </section>
        </div>

        <!-- SECTION 2: ส่วนงานเสร็จสิ้น (แยกตามประเภทงาน 4 หมวด) -->
        <section aria-label="ส่วนงานเสร็จสิ้นแยกตามประเภทงาน" class="pt-4 border-t-2 border-slate-200 space-y-4">
          <div class="pwt-card p-4 sm:p-6">
            <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <div class="flex items-center gap-2.5">
                  <span class="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 font-bold text-sm">✓</span>
                  <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">
                    ส่วนที่ 2: ส่วนงานเสร็จสิ้น (แยกตามประเภทงาน 4 หมวด)
                  </h2>
                  <span id="peaWtCompletedBadgeCount" class="px-2.5 py-0.5 text-xs font-extrabold rounded-md bg-emerald-100 text-emerald-800">0 งาน</span>
                </div>
                <p class="text-xs text-slate-500 mt-1">
                  งานที่ดำเนินการถึงสถานะสุดท้ายของแต่ละประเภทงานแล้ว (ยังสามารถกด “แก้ไขภายหลัง” ได้ตลอดเวลา)
                </p>
              </div>

              <form id="peaWtCompletedSearchForm" class="flex items-center gap-1.5 w-full md:w-auto">
                <input
                  type="text"
                  id="peaWtCompletedSearchInput"
                  aria-label="ค้นหาในงานเสร็จสิ้น"
                  placeholder="ค้นหาในงานเสร็จสิ้น..."
                  class="pwt-input text-xs"
                  style="min-width:185px;padding-top:0.45rem;padding-bottom:0.45rem;"
                />
                <button type="submit" class="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shrink-0 transition">
                  🔍 ค้นหางาน
                </button>
              </form>
            </div>

            <!-- การ์ดสรุปงานเสร็จสิ้น 4 หมวด -->
            <div id="peaWtCompletedCategoryCards" class="pwt-kpi-grid mt-4"></div>

            <!-- แท็บกรองหมวดงานเสร็จสิ้น -->
            <div id="peaWtCompletedFilterTabs" class="flex items-center gap-1.5 overflow-x-auto pt-4 pb-1" role="tablist"></div>

            <!-- รายการการ์ดงานเสร็จสิ้น -->
            <div id="peaWtCompletedJobsContainer" class="mt-4 space-y-6"></div>
          </div>
        </section>
      </main>

      <!-- MODAL 1: แก้ไขใบงาน / อัปเดตสถานะภายหลัง (ครบทุกฟิลด์ + ลบใบงาน) -->
      <div id="peaWtEditModal" class="pwt-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="peaWtEditModalTitle">
        <div class="pwt-modal-panel">
          <div style="background:linear-gradient(90deg,#1e1b4b,#312e81);" class="px-5 py-3.5 text-white flex items-center justify-between">
            <div>
              <span id="peaWtEditJobCodeBadge" class="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-400 text-indigo-950">WO-000</span>
              <h3 id="peaWtEditModalTitle" class="text-base font-extrabold mt-1">✏️ แก้ไขใบงาน / อัปเดตสถานะ</h3>
            </div>
            <button type="button" id="peaWtCloseEditModalBtn" aria-label="ปิดหน้าต่างแก้ไขใบงาน" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-lg font-bold">✕</button>
          </div>

          <form id="peaWtEditJobForm" class="p-5 space-y-3.5 overflow-y-auto flex-1" novalidate>
            <div>
              <label for="peaWtEditType" class="block text-xs font-bold text-slate-700 mb-1">ประเภทงานไฟฟ้า <span class="text-rose-600">*</span></label>
              <select id="peaWtEditType" class="pwt-input font-semibold">
                <option value="load">⚡ งานวัดโหลด</option>
                <option value="voltage">📉 งานไฟตก</option>
                <option value="pole">🏗️ งานย้ายเสาเข้าที่</option>
                <option value="splice">🔗 งานเชื่อมสาย</option>
              </select>
            </div>

            <div>
              <label for="peaWtEditLocation" class="block text-xs font-bold text-slate-700 mb-1">สถานที่ / รายละเอียดหน้างาน <span class="text-rose-600">*</span></label>
              <textarea id="peaWtEditLocation" rows="3" class="pwt-input"></textarea>
            </div>

            <div>
              <label for="peaWtEditStatus" class="block text-xs font-bold text-slate-700 mb-1">สถานะการดำเนินงาน <span class="text-rose-600">*</span></label>
              <select id="peaWtEditStatus" class="pwt-input font-bold"></select>
            </div>

            <div id="peaWtEditAssigneeWrap" class="hidden">
              <label for="peaWtEditAssignee" class="block text-xs font-bold text-slate-700 mb-1">
                ผู้รับงาน <span class="text-rose-600">*</span>
              </label>
              <input type="text" id="peaWtEditAssignee" list="peaWtStaffSuggestionsList" placeholder="ระบุชื่อผู้รับงาน" class="pwt-input" />
            </div>

            <div id="peaWtEditScheduledWrap" class="hidden p-3 rounded-xl bg-amber-50 border border-amber-200">
              <label for="peaWtEditScheduledDate" class="block text-xs font-bold text-amber-900 mb-1">
                📅 วันที่กำหนดปรับปรุง <span class="text-rose-600">*</span>
              </label>
              <input type="date" id="peaWtEditScheduledDate" class="pwt-input bg-white" />
            </div>

            <div id="peaWtEditSplicersWrap" class="hidden p-3 rounded-xl bg-teal-50 border border-teal-200 space-y-2.5">
              <p class="text-xs font-bold text-teal-900">👷 เจ้าหน้าที่ผู้เชื่อมสาย (บังคับครบ 2 คนเมื่อเสร็จสิ้น)</p>
              <div>
                <label for="peaWtEditSplicer1" class="block text-xs font-bold text-teal-800 mb-1">เจ้าหน้าที่ผู้เชื่อมสาย คนที่ 1 <span class="text-rose-600">*</span></label>
                <input type="text" id="peaWtEditSplicer1" list="peaWtStaffSuggestionsList" class="pwt-input bg-white" />
              </div>
              <div>
                <label for="peaWtEditSplicer2" class="block text-xs font-bold text-teal-800 mb-1">เจ้าหน้าที่ผู้เชื่อมสาย คนที่ 2 <span class="text-rose-600">*</span></label>
                <input type="text" id="peaWtEditSplicer2" list="peaWtStaffSuggestionsList" class="pwt-input bg-white" />
              </div>
            </div>

            <div>
              <label for="peaWtEditNote" class="block text-xs font-bold text-slate-700 mb-1">หมายเหตุเพิ่มเติม / ผลการดำเนินงาน</label>
              <input type="text" id="peaWtEditNote" placeholder="บันทึกผลวัดโหลด หรือหมายเหตุการแก้ไขเพิ่มเติม..." class="pwt-input" />
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1.5">รูปถ่ายหน้างาน (เปลี่ยนหรือถ่ายใหม่ได้)</label>
              <input type="file" id="peaWtEditCameraInput" accept="image/*" capture="environment" class="hidden" />
              <input type="file" id="peaWtEditGalleryInput" accept="image/*" class="hidden" />
              <div class="flex items-center gap-3">
                <img id="peaWtEditPhotoPreviewImg" src="" alt="รูปหน้างาน" class="w-24 h-20 object-cover rounded-xl border border-slate-300 bg-slate-100 shrink-0" />
                <div class="flex flex-wrap gap-2">
                  <button type="button" id="peaWtEditCameraBtn" class="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold">📷 ถ่ายใหม่</button>
                  <button type="button" id="peaWtEditGalleryBtn" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold">🖼️ เลือกรูปใหม่</button>
                </div>
              </div>
            </div>

            <div id="peaWtEditMetaInfo" class="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"></div>
            <div id="peaWtEditErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"></div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <button type="button" id="peaWtDeleteFromEditBtn" class="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold">
                🗑️ ลบใบงานนี้
              </button>
              <div class="flex items-center gap-2 ml-auto">
                <button type="button" id="peaWtCancelEditBtn" class="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50">
                  ยกเลิก
                </button>
                <button type="submit" id="peaWtSaveEditBtn" class="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-extrabold text-xs shadow">
                  💾 บันทึกการแก้ไข
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <!-- MODAL 2: ยืนยันการลบใบงาน -->
      <div id="peaWtDeleteConfirmModal" class="pwt-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="peaWtDeleteConfirmTitle">
        <div class="pwt-modal-panel" style="max-width:24rem;">
          <div class="p-5 text-center space-y-3">
            <div class="w-12 h-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto text-2xl">🗑️</div>
            <h3 id="peaWtDeleteConfirmTitle" class="text-base font-extrabold text-slate-900">ยืนยันการลบใบงาน?</h3>
            <p id="peaWtDeleteConfirmDesc" class="text-xs text-slate-600 leading-relaxed"></p>
            <div class="flex items-center gap-2.5 pt-2">
              <button type="button" id="peaWtCancelDeleteBtn" class="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50">ยกเลิก</button>
              <button type="button" id="peaWtConfirmDeleteBtn" class="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow">ยืนยันลบใบงาน</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL 3: ดูรูปถ่ายขยายเต็มจอ -->
      <div id="peaWtLightboxModal" class="pwt-modal-backdrop hidden" style="background:rgba(2,6,23,0.88);" role="dialog" aria-modal="true" aria-label="ดูรูปถ่ายหน้างานขนาดเต็ม">
        <div class="relative max-w-4xl w-full flex flex-col items-center">
          <div class="w-full flex items-center justify-between text-white mb-2.5 px-1">
            <div class="min-w-0 pr-3">
              <span id="peaWtLightboxBadge" class="text-xs font-bold px-2.5 py-0.5 rounded bg-amber-400 text-indigo-950"></span>
              <p id="peaWtLightboxCaption" class="text-sm font-semibold text-slate-100 mt-1 truncate"></p>
            </div>
            <button type="button" id="peaWtCloseLightboxBtn" aria-label="ปิดรูปขยาย" class="w-9 h-9 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center text-lg font-bold shrink-0">✕</button>
          </div>
          <img id="peaWtLightboxImg" src="" alt="รูปถ่ายหน้างานขยาย" class="max-h-[78dvh] w-auto max-w-full rounded-xl shadow-2xl border border-white/20 object-contain bg-slate-900" />
        </div>
      </div>

      <div id="peaWtInlineToast" role="status" aria-live="polite"></div>
    `;

    doc.body.appendChild(overlay);
    bindWorkspaceDomEvents(overlay);
    populateCreateStatusSelect('load');
    syncCreateConditionalFields();
    return overlay;
  }

  // =========================================================================
  // 11. การจัดการฟอร์ม และ Event Handlers ภายในโมดูล
  // =========================================================================
  function populateCreateStatusSelect(typeKey, selectedVal) {
    const doc = root.document;
    const sel = doc?.getElementById('peaWtCreateStatus');
    const cfg = WORK_TYPES[typeKey] || WORK_TYPES.load;
    if (!sel) return;
    sel.innerHTML = cfg.statuses
      .map(
        (st) =>
          `<option value="${escapeHtml(st)}">${escapeHtml(st)}${
            st === cfg.finalStatus ? ' (เสร็จสิ้น)' : ''
          }</option>`
      )
      .join('');
    if (selectedVal && cfg.statuses.includes(selectedVal)) {
      sel.value = selectedVal;
    }
  }

  function syncCreateConditionalFields() {
    const doc = root.document;
    if (!doc) return;
    const typeKey = doc.getElementById('peaWtCreateType')?.value || 'load';
    const statusVal = doc.getElementById('peaWtCreateStatus')?.value || '';
    const cfg = WORK_TYPES[typeKey] || WORK_TYPES.load;

    doc.getElementById('peaWtCreateAssigneeWrap')?.classList.toggle('hidden', !cfg.hasSingleAssignee);
    doc
      .getElementById('peaWtCreateScheduledWrap')
      ?.classList.toggle('hidden', statusVal !== 'กำหนดปรับปรุงวันที่');
    doc
      .getElementById('peaWtCreateSplicersWrap')
      ?.classList.toggle('hidden', !(cfg.hasDualSplicersOnComplete && statusVal === cfg.finalStatus));
  }

  function populateEditStatusSelect(typeKey, selectedVal) {
    const doc = root.document;
    const sel = doc?.getElementById('peaWtEditStatus');
    const cfg = WORK_TYPES[typeKey] || WORK_TYPES.load;
    if (!sel) return;
    sel.innerHTML = cfg.statuses
      .map(
        (st) =>
          `<option value="${escapeHtml(st)}">${escapeHtml(st)}${
            st === cfg.finalStatus ? ' (ย้ายไปส่วนงานเสร็จสิ้น)' : ''
          }</option>`
      )
      .join('');
    sel.value = cfg.statuses.includes(selectedVal) ? selectedVal : cfg.statuses[0];
  }

  function syncEditConditionalFields() {
    const doc = root.document;
    if (!doc) return;
    const typeKey = doc.getElementById('peaWtEditType')?.value || 'load';
    const statusVal = doc.getElementById('peaWtEditStatus')?.value || '';
    const cfg = WORK_TYPES[typeKey] || WORK_TYPES.load;

    doc.getElementById('peaWtEditAssigneeWrap')?.classList.toggle('hidden', !cfg.hasSingleAssignee);
    doc
      .getElementById('peaWtEditScheduledWrap')
      ?.classList.toggle('hidden', statusVal !== 'กำหนดปรับปรุงวันที่');
    doc
      .getElementById('peaWtEditSplicersWrap')
      ?.classList.toggle('hidden', !(cfg.hasDualSplicersOnComplete && statusVal === cfg.finalStatus));
  }

  async function handlePhotoFilePick(file, mode) {
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file);
      const doc = root.document;
      if (mode === 'create') {
        state.createPhotoDataUrl = compressed;
        const img = doc?.getElementById('peaWtCreatePhotoPreviewImg');
        if (img) img.src = compressed;
        doc?.getElementById('peaWtCreatePhotoEmptyBox')?.classList.add('hidden');
        doc?.getElementById('peaWtCreatePhotoPreviewBox')?.classList.remove('hidden');
      } else {
        state.editPhotoDataUrl = compressed;
        state.editPhotoChanged = true;
        const img = doc?.getElementById('peaWtEditPhotoPreviewImg');
        if (img) img.src = compressed;
      }
      notify('แนบรูปถ่ายหน้างานเรียบร้อยแล้ว', 'info');
    } catch (err) {
      notify(err?.message || 'ไม่สามารถอ่านรูปภาพได้', 'error');
    }
  }

  function resetCreateForm() {
    const doc = root.document;
    if (!doc) return;
    doc.getElementById('peaWtCreateJobForm')?.reset();
    state.createPhotoDataUrl = '';
    const img = doc.getElementById('peaWtCreatePhotoPreviewImg');
    if (img) img.src = '';
    doc.getElementById('peaWtCreatePhotoPreviewBox')?.classList.add('hidden');
    doc.getElementById('peaWtCreatePhotoEmptyBox')?.classList.remove('hidden');
    doc.getElementById('peaWtCreateErrorBox')?.classList.add('hidden');
    populateCreateStatusSelect('load');
    syncCreateConditionalFields();
  }

  function applyGlobalSearchQuery(rawQuery) {
    const q = String(rawQuery || '').trim();
    state.globalQuery = q;
    state.activeQuery = q;
    state.completedQuery = q;
    const doc = root.document;
    if (doc) {
      const gInp = doc.getElementById('peaWtGlobalSearchInput');
      const aInp = doc.getElementById('peaWtActiveSearchInput');
      const cInp = doc.getElementById('peaWtCompletedSearchInput');
      if (gInp && gInp.value !== q) gInp.value = q;
      if (aInp && aInp.value !== q) aInp.value = q;
      if (cInp && cInp.value !== q) cInp.value = q;
      doc.getElementById('peaWtGlobalSearchClearBtn')?.classList.toggle('hidden', !q);
      doc.getElementById('peaWtGlobalSearchResetBtn')?.classList.toggle('hidden', !q);
    }
    renderAll();
  }

  function bindWorkspaceDomEvents(overlay) {
    const doc = root.document;

    overlay.querySelector('#peaWtBackCloseBtn')?.addEventListener('click', () => closeWorkspace());

    overlay.querySelector('#peaWtScrollCreateBtn')?.addEventListener('click', () => {
      const formSec = doc.getElementById('peaWtCreateFormSection');
      formSec?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      safeSetTimeout(() => doc.getElementById('peaWtCreateLocation')?.focus(), 260);
    });

    overlay.querySelector('#peaWtSyncCloudBtn')?.addEventListener('click', async () => {
      await flushPendingWorkTrackingShards();
      await pullLatestWorkOrdersFromCloud(true);
      renderAll();
      notify(`ซิงค์ข้อมูลใบงาน ${getActiveBranch()} ล่าสุดเรียบร้อยแล้ว`);
    });

    overlay.querySelector('#peaWtAdminBranchSelect')?.addEventListener('change', (ev) => {
      setAdminActiveBranch(ev.target.value);
    });

    // Global Search Bar + Search Button
    overlay.querySelector('#peaWtGlobalSearchForm')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const val = doc.getElementById('peaWtGlobalSearchInput')?.value || '';
      applyGlobalSearchQuery(val);
    });
    overlay.querySelector('#peaWtGlobalSearchInput')?.addEventListener('input', (ev) => {
      const val = ev.target.value || '';
      doc.getElementById('peaWtGlobalSearchClearBtn')?.classList.toggle('hidden', !val.trim());
    });
    overlay.querySelector('#peaWtGlobalSearchClearBtn')?.addEventListener('click', () => {
      applyGlobalSearchQuery('');
    });
    overlay.querySelector('#peaWtGlobalSearchResetBtn')?.addEventListener('click', () => {
      state.activeFilter = 'all';
      state.completedFilter = 'all';
      applyGlobalSearchQuery('');
    });

    // Section 1 Search Form + Button
    overlay.querySelector('#peaWtActiveSearchForm')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      state.activeQuery = String(doc.getElementById('peaWtActiveSearchInput')?.value || '').trim();
      renderActiveSection(getBranchWorkOrders());
    });
    overlay.querySelector('#peaWtActiveSearchInput')?.addEventListener('input', (ev) => {
      state.activeQuery = String(ev.target.value || '').trim();
      renderActiveSection(getBranchWorkOrders());
    });

    // Section 2 Search Form + Button
    overlay.querySelector('#peaWtCompletedSearchForm')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      state.completedQuery = String(
        doc.getElementById('peaWtCompletedSearchInput')?.value || ''
      ).trim();
      renderCompletedSection(getBranchWorkOrders());
    });
    overlay.querySelector('#peaWtCompletedSearchInput')?.addEventListener('input', (ev) => {
      state.completedQuery = String(ev.target.value || '').trim();
      renderCompletedSection(getBranchWorkOrders());
    });

    // Create Form
    overlay.querySelector('#peaWtCreateType')?.addEventListener('change', (ev) => {
      populateCreateStatusSelect(ev.target.value);
      syncCreateConditionalFields();
    });
    overlay.querySelector('#peaWtCreateStatus')?.addEventListener('change', syncCreateConditionalFields);

    overlay.querySelector('#peaWtCreateCameraBtn')?.addEventListener('click', () => {
      doc.getElementById('peaWtCreateCameraInput')?.click();
    });
    overlay.querySelector('#peaWtCreateGalleryBtn')?.addEventListener('click', () => {
      doc.getElementById('peaWtCreateGalleryInput')?.click();
    });
    overlay.querySelector('#peaWtCreateCameraInput')?.addEventListener('change', (ev) => {
      handlePhotoFilePick(ev.target.files?.[0], 'create');
      ev.target.value = '';
    });
    overlay.querySelector('#peaWtCreateGalleryInput')?.addEventListener('change', (ev) => {
      handlePhotoFilePick(ev.target.files?.[0], 'create');
      ev.target.value = '';
    });
    overlay.querySelector('#peaWtCreateClearPhotoBtn')?.addEventListener('click', () => {
      state.createPhotoDataUrl = '';
      const img = doc.getElementById('peaWtCreatePhotoPreviewImg');
      if (img) img.src = '';
      doc.getElementById('peaWtCreatePhotoPreviewBox')?.classList.add('hidden');
      doc.getElementById('peaWtCreatePhotoEmptyBox')?.classList.remove('hidden');
    });

    overlay.querySelector('#peaWtCreateJobForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (state.isSaving) return;
      const errBox = doc.getElementById('peaWtCreateErrorBox');
      if (errBox) errBox.classList.add('hidden');

      state.isSaving = true;
      const submitBtn = doc.getElementById('peaWtCreateSubmitBtn');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await createWorkOrderRecord({
          type: doc.getElementById('peaWtCreateType')?.value,
          location: doc.getElementById('peaWtCreateLocation')?.value,
          status: doc.getElementById('peaWtCreateStatus')?.value,
          assignee: doc.getElementById('peaWtCreateAssignee')?.value,
          scheduledDate: doc.getElementById('peaWtCreateScheduledDate')?.value,
          splicer1: doc.getElementById('peaWtCreateSplicer1')?.value,
          splicer2: doc.getElementById('peaWtCreateSplicer2')?.value,
          note: doc.getElementById('peaWtCreateNote')?.value,
          photoDataUrl: state.createPhotoDataUrl
        });
        if (!res.ok) {
          if (errBox) {
            errBox.textContent = '⚠️ ' + res.message;
            errBox.classList.remove('hidden');
          }
          notify(res.message, 'error');
          return;
        }
        resetCreateForm();
        renderAll();
        notify(
          isJobCompleted(res.record)
            ? `สร้างใบงาน ${res.record.code} (เสร็จสิ้น) เรียบร้อยแล้ว`
            : `สร้างใบงาน ${res.record.code} เรียบร้อยแล้ว`
        );
      } finally {
        state.isSaving = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    // Edit Modal Events
    overlay.querySelector('#peaWtEditType')?.addEventListener('change', (ev) => {
      const curStatus = doc.getElementById('peaWtEditStatus')?.value;
      populateEditStatusSelect(ev.target.value, curStatus);
      syncEditConditionalFields();
    });
    overlay.querySelector('#peaWtEditStatus')?.addEventListener('change', syncEditConditionalFields);
    overlay.querySelector('#peaWtCloseEditModalBtn')?.addEventListener('click', closeEditModal);
    overlay.querySelector('#peaWtCancelEditBtn')?.addEventListener('click', closeEditModal);
    overlay.querySelector('#peaWtEditModal')?.addEventListener('click', (ev) => {
      if (ev.target.id === 'peaWtEditModal') closeEditModal();
    });

    overlay.querySelector('#peaWtEditCameraBtn')?.addEventListener('click', () => {
      doc.getElementById('peaWtEditCameraInput')?.click();
    });
    overlay.querySelector('#peaWtEditGalleryBtn')?.addEventListener('click', () => {
      doc.getElementById('peaWtEditGalleryInput')?.click();
    });
    overlay.querySelector('#peaWtEditCameraInput')?.addEventListener('change', (ev) => {
      handlePhotoFilePick(ev.target.files?.[0], 'edit');
      ev.target.value = '';
    });
    overlay.querySelector('#peaWtEditGalleryInput')?.addEventListener('change', (ev) => {
      handlePhotoFilePick(ev.target.files?.[0], 'edit');
      ev.target.value = '';
    });

    overlay.querySelector('#peaWtEditJobForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (state.isSaving || !state.editJobId) return;
      const errBox = doc.getElementById('peaWtEditErrorBox');
      if (errBox) errBox.classList.add('hidden');

      state.isSaving = true;
      const saveBtn = doc.getElementById('peaWtSaveEditBtn');
      if (saveBtn) saveBtn.disabled = true;
      try {
        const res = await updateWorkOrderRecord(state.editJobId, {
          type: doc.getElementById('peaWtEditType')?.value,
          location: doc.getElementById('peaWtEditLocation')?.value,
          status: doc.getElementById('peaWtEditStatus')?.value,
          assignee: doc.getElementById('peaWtEditAssignee')?.value,
          scheduledDate: doc.getElementById('peaWtEditScheduledDate')?.value,
          splicer1: doc.getElementById('peaWtEditSplicer1')?.value,
          splicer2: doc.getElementById('peaWtEditSplicer2')?.value,
          note: doc.getElementById('peaWtEditNote')?.value,
          photoDataUrl: state.editPhotoDataUrl,
          photoThumbDataUrl: state.editPhotoThumbDataUrl,
          photoDriveFileId: state.editPhotoDriveFileId,
          photoReplaced: state.editPhotoChanged
        });
        if (!res.ok) {
          if (errBox) {
            errBox.textContent = '⚠️ ' + res.message;
            errBox.classList.remove('hidden');
          }
          notify(res.message, 'error');
          return;
        }
        closeEditModal();
        renderAll();
        if (!res.wasCompleted && res.nowCompleted) {
          notify(`ใบงาน ${res.record.code} เสร็จสิ้น ย้ายไปส่วนงานเสร็จสิ้นแล้ว`);
        } else if (res.wasCompleted && !res.nowCompleted) {
          notify(`ดึงใบงาน ${res.record.code} กลับไปยังรายการกำลังดำเนินการแล้ว`, 'info');
        } else {
          notify(`บันทึกการแก้ไขใบงาน ${res.record.code} เรียบร้อยแล้ว`);
        }
      } finally {
        state.isSaving = false;
        if (saveBtn) saveBtn.disabled = false;
      }
    });

    overlay.querySelector('#peaWtDeleteFromEditBtn')?.addEventListener('click', () => {
      if (!state.editJobId) return;
      openDeleteConfirmModal(state.editJobId);
    });

    // Delete Confirm Modal
    overlay.querySelector('#peaWtCancelDeleteBtn')?.addEventListener('click', closeDeleteConfirmModal);
    overlay.querySelector('#peaWtDeleteConfirmModal')?.addEventListener('click', (ev) => {
      if (ev.target.id === 'peaWtDeleteConfirmModal') closeDeleteConfirmModal();
    });
    overlay.querySelector('#peaWtConfirmDeleteBtn')?.addEventListener('click', async () => {
      if (!state.deleteTargetJobId) return;
      const targetId = state.deleteTargetJobId;
      const res = await deleteWorkOrderRecord(targetId);
      closeDeleteConfirmModal();
      closeEditModal();
      if (res.ok) {
        renderAll();
        notify(`🗑️ ลบใบงาน ${res.deletedCode} เรียบร้อยแล้ว`, 'info');
      } else {
        notify(res.message || 'ลบใบงานไม่สำเร็จ', 'error');
      }
    });

    // Lightbox Modal
    overlay.querySelector('#peaWtCloseLightboxBtn')?.addEventListener('click', closeLightbox);
    overlay.querySelector('#peaWtLightboxModal')?.addEventListener('click', (ev) => {
      if (ev.target.id === 'peaWtLightboxModal') closeLightbox();
    });

    // Delegated clicks inside lists (Edit, Photo Zoom, Filter Tabs)
    overlay.addEventListener('click', (ev) => {
      const editBtn = ev.target.closest('[data-pwt-edit-id]');
      if (editBtn) {
        openEditModal(editBtn.getAttribute('data-pwt-edit-id'));
        return;
      }
      const zoomBtn = ev.target.closest('[data-pwt-zoom-id]');
      if (zoomBtn) {
        openLightboxForJob(zoomBtn.getAttribute('data-pwt-zoom-id'));
        return;
      }
      const activeTab = ev.target.closest('[data-pwt-active-filter]');
      if (activeTab) {
        state.activeFilter = activeTab.getAttribute('data-pwt-active-filter') || 'all';
        renderActiveSection(getBranchWorkOrders());
        return;
      }
      const compTab = ev.target.closest('[data-pwt-completed-filter]');
      if (compTab) {
        state.completedFilter = compTab.getAttribute('data-pwt-completed-filter') || 'all';
        renderCompletedSection(getBranchWorkOrders());
      }
    });
  }

  // =========================================================================
  // 12. การเปิดหน้าต่างแก้ไขภายหลัง / ยืนยันลบ / ดูรูปขยาย
  // =========================================================================
  async function openEditModal(jobId) {
    if (isViewerReadOnly()) {
      notify('บัญชีผู้ชม (Viewer) ไม่สามารถแก้ไขใบงานได้', 'error');
      return;
    }
    const doc = root.document;
    const branchJobs = getBranchWorkOrders();
    const job = branchJobs.find((j) => j.id === jobId);
    if (!job || !doc) return;

    state.editJobId = job.id;
    state.editPhotoChanged = false;
    state.editPhotoDriveFileId = job.photoDriveFileId || '';
    state.editPhotoThumbDataUrl = job.photoThumbDataUrl || '';

    const localOrThumb = (await loadPhotoForJob(job.id)) || resolveDisplayPhotoSrc(job);
    state.editPhotoDataUrl = localOrThumb;

    doc.getElementById('peaWtEditJobCodeBadge').textContent = `${job.code} • ${job.ownerGroup}`;
    doc.getElementById('peaWtEditType').value = job.type;
    doc.getElementById('peaWtEditLocation').value = job.location;
    populateEditStatusSelect(job.type, job.status);
    doc.getElementById('peaWtEditAssignee').value = job.assignee || '';
    doc.getElementById('peaWtEditScheduledDate').value = job.scheduledDate || '';
    doc.getElementById('peaWtEditSplicer1').value = job.splicer1 || '';
    doc.getElementById('peaWtEditSplicer2').value = job.splicer2 || '';
    doc.getElementById('peaWtEditNote').value = job.note || '';
    doc.getElementById('peaWtEditPhotoPreviewImg').src = localOrThumb || '';
    doc.getElementById('peaWtEditErrorBox')?.classList.add('hidden');

    const metaEl = doc.getElementById('peaWtEditMetaInfo');
    if (metaEl) {
      metaEl.innerHTML =
        `สร้างโดย: <b>${escapeHtml(job.createdBy || '-')}</b> (${escapeHtml(
          formatThaiDateTime(job.createdAt)
        )})` +
        ` • แก้ไขล่าสุด: <b>${escapeHtml(job.updatedBy || '-')}</b> (${escapeHtml(
          formatThaiDateTime(job.updatedAt)
        )})`;
    }

    syncEditConditionalFields();
    doc.getElementById('peaWtEditModal')?.classList.remove('hidden');

    // Hydrate high-res photo from Drive in background if only thumbnail was cached
    if (job.photoDriveFileId && (!ramPhotoCache.get(job.id) || localOrThumb === job.photoThumbDataUrl)) {
      ensureFullPhotoHydratedForJob(job).then((fullSrc) => {
        if (fullSrc && state.editJobId === job.id && !state.editPhotoChanged) {
          state.editPhotoDataUrl = fullSrc;
          const img = doc.getElementById('peaWtEditPhotoPreviewImg');
          if (img) img.src = fullSrc;
        }
      });
    }
  }

  function closeEditModal() {
    state.editJobId = '';
    state.editPhotoChanged = false;
    root.document?.getElementById('peaWtEditModal')?.classList.add('hidden');
  }

  function openDeleteConfirmModal(jobId) {
    const doc = root.document;
    const job = getBranchWorkOrders().find((j) => j.id === jobId);
    if (!job || !doc) return;
    state.deleteTargetJobId = job.id;
    const desc = doc.getElementById('peaWtDeleteConfirmDesc');
    if (desc) {
      desc.textContent = `ต้องการลบใบงาน ${job.code} (${WORK_TYPES[job.type].label}: ${job.location}) ออกจากกลุ่ม ${job.ownerGroup} ใช่หรือไม่?`;
    }
    doc.getElementById('peaWtDeleteConfirmModal')?.classList.remove('hidden');
  }

  function closeDeleteConfirmModal() {
    state.deleteTargetJobId = '';
    root.document?.getElementById('peaWtDeleteConfirmModal')?.classList.add('hidden');
  }

  async function openLightboxForJob(jobId) {
    const doc = root.document;
    const job = getBranchWorkOrders().find((j) => j.id === jobId);
    if (!job || !doc) return;
    const cfg = WORK_TYPES[job.type];
    doc.getElementById('peaWtLightboxBadge').textContent = `${job.code} • ${cfg.icon} ${cfg.label}`;
    doc.getElementById('peaWtLightboxCaption').textContent = job.location;
    const img = doc.getElementById('peaWtLightboxImg');
    if (img) img.src = resolveDisplayPhotoSrc(job);
    doc.getElementById('peaWtLightboxModal')?.classList.remove('hidden');

    const fullSrc = await ensureFullPhotoHydratedForJob(job);
    if (fullSrc && img) {
      img.src = fullSrc;
    }
  }

  function closeLightbox() {
    root.document?.getElementById('peaWtLightboxModal')?.classList.add('hidden');
  }

  // =========================================================================
  // 13. การเรนเดอร์ UI ทั้งหมด (KPI + ส่วนที่ 1 งานกำลังดำเนินการ + ส่วนที่ 2 งานเสร็จสิ้น 4 หมวด)
  // =========================================================================
  function renderHeaderBranchBar() {
    const doc = root.document;
    if (!doc) return;
    const activeBranch = getActiveBranch();
    const todayEl = doc.getElementById('peaWtTodayBadge');
    if (todayEl) todayEl.textContent = formatHeaderThaiToday();

    const lockBadge = doc.getElementById('peaWtBranchLockBadge');
    if (lockBadge) {
      lockBadge.textContent = `🔒 เฉพาะภายในกลุ่ม ${activeBranch} เท่านั้น`;
    }
    const hintEl = doc.getElementById('peaWtCreateBranchHint');
    if (hintEl) {
      hintEl.textContent = `สังกัด: ${activeBranch} • ทุกคนใน ${activeBranch} เห็นและแก้ไขร่วมกันได้`;
    }

    const adminSel = doc.getElementById('peaWtAdminBranchSelect');
    if (adminSel) {
      if (isAdminUser()) {
        const branches = collectAvailableBranchesForAdmin();
        adminSel.innerHTML = branches
          .map(
            (b) =>
              `<option value="${escapeHtml(b)}" ${
                b === activeBranch ? 'selected' : ''
              }>สลับดูกลุ่ม: ${escapeHtml(b)}</option>`
          )
          .join('');
        adminSel.classList.remove('hidden');
      } else {
        adminSel.classList.add('hidden');
      }
    }

    const viewerReadOnly = isViewerReadOnly();
    doc.getElementById('peaWtViewerReadOnlyNotice')?.classList.toggle('hidden', !viewerReadOnly);
    doc.getElementById('peaWtCreateJobForm')?.classList.toggle('hidden', viewerReadOnly);
    doc.getElementById('peaWtScrollCreateBtn')?.classList.toggle('hidden', viewerReadOnly);

    // Populate branch staff autocomplete suggestions
    const dl = doc.getElementById('peaWtStaffSuggestionsList');
    if (dl) {
      dl.innerHTML = collectBranchStaffSuggestions(activeBranch)
        .map((n) => `<option value="${escapeHtml(n)}"></option>`)
        .join('');
    }
    syncCloudStatusButtonUI();
  }

  function renderSummaryCards(branchJobs) {
    const doc = root.document;
    if (!doc) return;
    const total = branchJobs.length;
    const completed = branchJobs.filter(isJobCompleted).length;
    const active = total - completed;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const activeBranch = getActiveBranch();

    const kpiEl = doc.getElementById('peaWtKpiSummaryGrid');
    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="pwt-card p-4 flex items-center justify-between">
          <div>
            <p class="text-xs font-bold text-slate-500">ใบงานทั้งหมด (${escapeHtml(activeBranch)})</p>
            <p class="text-2xl font-extrabold text-slate-900 mt-1">${total}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">ความคืบหน้าสำเร็จ ${pct}%</p>
          </div>
          <div class="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center text-xl">📋</div>
        </div>
        <div class="pwt-card p-4 flex items-center justify-between" style="border-left:4px solid #f59e0b;">
          <div>
            <p class="text-xs font-bold text-amber-700">กำลังดำเนินการ (คงค้าง)</p>
            <p class="text-2xl font-extrabold text-amber-600 mt-1">${active}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">รอดำเนินการตามขั้นตอน</p>
          </div>
          <div class="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl">⏳</div>
        </div>
        <div class="pwt-card p-4 flex items-center justify-between" style="border-left:4px solid #10b981;">
          <div>
            <p class="text-xs font-bold text-emerald-700">ดำเนินการเสร็จสิ้นแล้ว</p>
            <p class="text-2xl font-extrabold text-emerald-600 mt-1">${completed}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">จัดเก็บแยกตาม 4 หมวดงาน</p>
          </div>
          <div class="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl">✅</div>
        </div>
        <div class="pwt-card p-4 flex items-center justify-between">
          <div>
            <p class="text-xs font-bold text-indigo-700">ขอบเขตการมองเห็น</p>
            <p class="text-base font-extrabold text-indigo-950 mt-1">${escapeHtml(activeBranch)}</p>
            <p class="text-[11px] text-slate-500 mt-0.5">เห็นเฉพาะบุคลากรใน กฟส. นี้</p>
          </div>
          <div class="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center text-xl">🏢</div>
        </div>
      `;
    }

    const typeEl = doc.getElementById('peaWtTypeSummaryGrid');
    if (typeEl) {
      typeEl.innerHTML = TYPE_ORDER.map((key) => {
        const cfg = WORK_TYPES[key];
        const items = branchJobs.filter((j) => j.type === key);
        const comp = items.filter(isJobCompleted).length;
        const act = items.length - comp;
        return `
          <div class="pwt-card p-3.5 flex items-center justify-between">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-9 h-9 rounded-xl pwt-type-pill-${cfg.themeKey} flex items-center justify-center text-base shrink-0">${cfg.icon}</span>
              <div class="min-w-0">
                <p class="text-xs font-extrabold text-slate-800 truncate">${escapeHtml(cfg.label)}</p>
                <p class="text-[11px] text-slate-500">ค้าง <b class="text-amber-600">${act}</b> • เสร็จ <b class="text-emerald-600">${comp}</b></p>
              </div>
            </div>
            <span class="text-lg font-extrabold text-slate-800 pl-2">${items.length}</span>
          </div>
        `;
      }).join('');
    }

    const bannerEl = doc.getElementById('peaWtGlobalSearchResultBanner');
    if (bannerEl) {
      if (state.globalQuery) {
        const matchedActive = filterWorkOrders(
          branchJobs.filter((j) => !isJobCompleted(j)),
          { typeFilter: state.activeFilter, query: state.globalQuery }
        ).length;
        const matchedComp = filterWorkOrders(branchJobs.filter(isJobCompleted), {
          typeFilter: state.completedFilter,
          query: state.globalQuery
        }).length;
        bannerEl.innerHTML =
          `<span>🔍 ผลการค้นหา “<b>${escapeHtml(state.globalQuery)}</b>” ใน ${escapeHtml(
            activeBranch
          )}: พบกำลังดำเนินการ <b>${matchedActive}</b> งาน • เสร็จสิ้น <b>${matchedComp}</b> งาน</span>` +
          `<span class="text-[11px] text-indigo-700">รวม ${matchedActive + matchedComp} รายการ</span>`;
        bannerEl.classList.remove('hidden');
      } else {
        bannerEl.classList.add('hidden');
      }
    }
  }

  function renderProgressStepper(job) {
    const cfg = WORK_TYPES[job.type];
    const currentIndex = cfg.statuses.indexOf(job.status);
    return `
      <div class="mt-3 pt-2.5 border-t border-slate-100">
        <div class="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
          <span class="font-semibold">ความคืบหน้าขั้นตอน (${currentIndex + 1}/${cfg.statuses.length})</span>
          <span class="font-bold text-slate-800">${escapeHtml(job.status)}</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${cfg.statuses
            .map((step, idx) => {
              const isPastOrCurrent = idx <= currentIndex;
              const isCurrent = idx === currentIndex;
              const cls = isCurrent
                ? `pwt-step-done-${cfg.themeKey} font-bold shadow-sm`
                : isPastOrCurrent
                ? `pwt-type-pill-${cfg.themeKey} font-semibold`
                : 'bg-slate-100 text-slate-400 border border-slate-200';
              return `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] ${cls}">
                  <span>${idx < currentIndex ? '✓' : idx + 1 + '.'}</span>
                  <span>${escapeHtml(step)}</span>
                </span>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderActiveSection(branchJobs) {
    const doc = root.document;
    if (!doc) return;
    const allActive = branchJobs.filter((j) => !isJobCompleted(j));
    const badgeEl = doc.getElementById('peaWtActiveBadgeCount');
    if (badgeEl) badgeEl.textContent = `${allActive.length} งาน`;

    const tabsEl = doc.getElementById('peaWtActiveFilterTabs');
    if (tabsEl) {
      const tabs = [
        { key: 'all', label: 'ทั้งหมด', icon: '📌', count: allActive.length },
        ...TYPE_ORDER.map((k) => ({
          key: k,
          label: WORK_TYPES[k].label,
          icon: WORK_TYPES[k].icon,
          count: allActive.filter((j) => j.type === k).length
        }))
      ];
      tabsEl.innerHTML = tabs
        .map((t) => {
          const active = state.activeFilter === t.key;
          return `
            <button
              type="button"
              data-pwt-active-filter="${t.key}"
              class="pwt-filter-tab ${active ? 'is-active-indigo' : ''}"
            >
              ${t.icon} ${escapeHtml(t.label)} (${t.count})
            </button>
          `;
        })
        .join('');
    }

    const filtered = filterWorkOrders(allActive, {
      typeFilter: state.activeFilter,
      query: state.activeQuery
    });

    const listEl = doc.getElementById('peaWtActiveJobsList');
    if (!listEl) return;

    if (filtered.length === 0) {
      const hasSearch = Boolean(state.activeQuery || state.activeFilter !== 'all');
      listEl.innerHTML = `
        <div class="pwt-card p-8 text-center">
          <div class="text-3xl mb-2">${hasSearch ? '🔍' : '⚡'}</div>
          <h3 class="text-sm font-extrabold text-slate-700">
            ${
              hasSearch
                ? 'ไม่พบใบงานกำลังดำเนินการที่ตรงกับเงื่อนไขการค้นหา'
                : `ยังไม่มีใบงานคงค้างในกลุ่ม ${escapeHtml(getActiveBranch())}`
            }
          </h3>
          <p class="text-xs text-slate-500 mt-1">
            ${
              hasSearch
                ? 'ลองล้างคำค้นหา หรือเปลี่ยนหมวดประเภทงานด้านบน'
                : 'สามารถสร้างใบงานไฟฟ้าใหม่ได้จากแบบฟอร์มบันทึกใบงาน'
            }
          </p>
        </div>
      `;
      return;
    }

    const readOnly = isViewerReadOnly();
    listEl.innerHTML = filtered
      .map((job) => {
        const cfg = WORK_TYPES[job.type];
        const photoSrc = resolveDisplayPhotoSrc(job);
        let personnelHtml = '';
        if (cfg.hasSingleAssignee && job.assignee) {
          personnelHtml += `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">👷 ผู้รับงาน: <b class="text-slate-900">${escapeHtml(job.assignee)}</b></span>`;
        }
        if (job.status === 'กำหนดปรับปรุงวันที่' && job.scheduledDate) {
          personnelHtml += `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">📅 กำหนดปรับปรุง: ${escapeHtml(formatThaiDateOnly(job.scheduledDate))}</span>`;
        }
        if (job.note) {
          personnelHtml += `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-900 text-xs font-semibold">📝 ${escapeHtml(job.note)}</span>`;
        }

        return `
          <article class="pwt-card overflow-hidden">
            <div class="h-1.5 w-full pwt-bar-${cfg.themeKey}"></div>
            <div class="p-4 sm:p-5">
              <div class="flex flex-col sm:flex-row gap-4">
                <div class="sm:w-40 shrink-0">
                  <button
                    type="button"
                    data-pwt-zoom-id="${escapeHtml(job.id)}"
                    aria-label="ดูรูปถ่ายหน้างาน ${escapeHtml(job.code)}"
                    class="relative w-full h-36 sm:h-32 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 block text-left"
                  >
                    ${
                      photoSrc
                        ? `<img src="${escapeHtml(photoSrc)}" data-pwt-img-job="${escapeHtml(job.id)}" alt="รูปหน้างาน ${escapeHtml(job.code)}" class="w-full h-full object-cover" />`
                        : `<div class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400">📷 แตะเพื่อโหลดรูป</div>`
                    }
                    <span class="absolute bottom-1.5 right-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-2 py-0.5 rounded">🔍 ดูรูปขยาย</span>
                  </button>
                </div>

                <div class="flex-1 min-w-0">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="px-2.5 py-0.5 rounded-md bg-slate-900 text-amber-300 text-xs font-extrabold tracking-wide">${escapeHtml(job.code)}</span>
                      <span class="px-2.5 py-0.5 rounded-md text-xs font-bold pwt-type-pill-${cfg.themeKey}">${cfg.icon} ${escapeHtml(cfg.label)}</span>
                    </div>

                    ${
                      readOnly
                        ? ''
                        : `<button
                            type="button"
                            data-pwt-edit-id="${escapeHtml(job.id)}"
                            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold shadow-sm transition"
                          >
                            ✏️ แก้ไข / อัปเดตสถานะ
                          </button>`
                    }
                  </div>

                  <p class="text-sm sm:text-base font-bold text-slate-800 mt-2 leading-snug break-words">
                    📍 ${escapeHtml(job.location)}
                  </p>

                  ${personnelHtml ? `<div class="flex flex-wrap items-center gap-2 mt-2">${personnelHtml}</div>` : ''}

                  ${renderProgressStepper(job)}

                  <div class="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    <span>บันทึกโดย: <b>${escapeHtml(job.createdBy || '-')}</b> (${escapeHtml(formatThaiDateTime(job.createdAt))})</span>
                    <span>อัปเดตล่าสุด: <b>${escapeHtml(job.updatedBy || '-')}</b> (${escapeHtml(formatThaiDateTime(job.updatedAt))})</span>
                  </div>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    hydrateMissingCardPhotosInBackground(filtered);
  }

  function renderCompletedSection(branchJobs) {
    const doc = root.document;
    if (!doc) return;
    const allCompleted = branchJobs.filter(isJobCompleted);
    const badgeEl = doc.getElementById('peaWtCompletedBadgeCount');
    if (badgeEl) badgeEl.textContent = `${allCompleted.length} งาน`;

    const catCardsEl = doc.getElementById('peaWtCompletedCategoryCards');
    if (catCardsEl) {
      catCardsEl.innerHTML = TYPE_ORDER.map((key) => {
        const cfg = WORK_TYPES[key];
        const count = allCompleted.filter((j) => j.type === key).length;
        const isSelected = state.completedFilter === key;
        return `
          <button
            type="button"
            data-pwt-completed-filter="${isSelected ? 'all' : key}"
            class="text-left p-3.5 rounded-xl border transition flex items-center justify-between ${
              isSelected
                ? 'ring-2 ring-emerald-600 bg-emerald-50 border-emerald-400 shadow-sm'
                : `pwt-type-pill-${cfg.themeKey}`
            }"
          >
            <div>
              <span class="text-xs font-extrabold flex items-center gap-1">${cfg.icon} ${escapeHtml(cfg.label)}</span>
              <p class="text-[11px] opacity-80 mt-0.5">สถานะ: ${escapeHtml(cfg.finalStatus)}</p>
            </div>
            <div class="text-right pl-2">
              <span class="text-2xl font-extrabold">${count}</span>
              <p class="text-[10px] font-bold">งานเสร็จ</p>
            </div>
          </button>
        `;
      }).join('');
    }

    const tabsEl = doc.getElementById('peaWtCompletedFilterTabs');
    if (tabsEl) {
      const tabs = [
        { key: 'all', label: 'ดูครบทุกประเภท (แยกหมวด)', icon: '🗂️', count: allCompleted.length },
        ...TYPE_ORDER.map((k) => ({
          key: k,
          label: WORK_TYPES[k].label,
          icon: WORK_TYPES[k].icon,
          count: allCompleted.filter((j) => j.type === k).length
        }))
      ];
      tabsEl.innerHTML = tabs
        .map((t) => {
          const active = state.completedFilter === t.key;
          return `
            <button
              type="button"
              data-pwt-completed-filter="${t.key}"
              class="pwt-filter-tab ${active ? 'is-active-emerald' : ''}"
            >
              ${t.icon} ${escapeHtml(t.label)} (${t.count})
            </button>
          `;
        })
        .join('');
    }

    const container = doc.getElementById('peaWtCompletedJobsContainer');
    if (!container) return;

    const typesToShow = state.completedFilter === 'all' ? TYPE_ORDER : [state.completedFilter];
    const readOnly = isViewerReadOnly();
    let totalRendered = 0;

    const groupsHtml = typesToShow
      .map((typeKey) => {
        const cfg = WORK_TYPES[typeKey];
        const items = filterWorkOrders(
          allCompleted.filter((j) => j.type === typeKey),
          { typeFilter: typeKey, query: state.completedQuery }
        );
        if (state.completedQuery && items.length === 0 && state.completedFilter === 'all') {
          return '';
        }
        totalRendered += items.length;

        const cardsHtml =
          items.length === 0
            ? `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs font-semibold text-slate-400">
                ยังไม่มีรายการ${escapeHtml(cfg.label)}ที่เสร็จสิ้น${state.completedQuery ? 'ตามคำค้นหา' : ''}
               </div>`
            : `<div class="pwt-completed-grid">
                ${items
                  .map((job) => {
                    const photoSrc = resolveDisplayPhotoSrc(job);
                    let staffDetailHtml = '';
                    if (cfg.hasSingleAssignee && job.assignee) {
                      staffDetailHtml = `
                        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
                          <span class="text-slate-500">👷 ผู้รับงาน:</span>
                          <span class="font-bold text-slate-800 ml-1">${escapeHtml(job.assignee)}</span>
                          ${
                            job.scheduledDate
                              ? `<div class="text-[11px] text-slate-500 mt-0.5">📅 กำหนดปรับปรุงเดิม: ${escapeHtml(formatThaiDateOnly(job.scheduledDate))}</div>`
                              : ''
                          }
                        </div>
                      `;
                    } else if (cfg.hasDualSplicersOnComplete) {
                      staffDetailHtml = `
                        <div class="p-2.5 rounded-lg bg-teal-50/70 border border-teal-200 text-xs space-y-1">
                          <p class="font-bold text-teal-900">👷 เจ้าหน้าที่ผู้เชื่อมสาย (2 คน):</p>
                          <p class="text-teal-800">1) <span class="font-bold">${escapeHtml(job.splicer1 || '-')}</span></p>
                          <p class="text-teal-800">2) <span class="font-bold">${escapeHtml(job.splicer2 || '-')}</span></p>
                        </div>
                      `;
                    }

                    return `
                      <article class="rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col justify-between overflow-hidden">
                        <div>
                          <div class="relative h-36 bg-slate-100 border-b border-slate-200">
                            ${
                              photoSrc
                                ? `<img src="${escapeHtml(photoSrc)}" data-pwt-img-job="${escapeHtml(job.id)}" alt="รูปหน้างาน ${escapeHtml(job.code)}" class="w-full h-full object-cover" />`
                                : `<div class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400">📷 รูปถ่ายหน้างาน</div>`
                            }
                            <span class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-slate-900/85 text-amber-300 text-xs font-extrabold">${escapeHtml(job.code)}</span>
                            <span class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md bg-emerald-600 text-white text-[11px] font-bold shadow">✓ ${escapeHtml(job.status)}</span>
                            <button
                              type="button"
                              data-pwt-zoom-id="${escapeHtml(job.id)}"
                              class="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/75 hover:bg-slate-900 text-white text-[10px] font-bold"
                            >🔍 ดูรูปขยาย</button>
                          </div>

                          <div class="p-4 space-y-2.5">
                            <p class="text-sm font-bold text-slate-800 leading-snug break-words">📍 ${escapeHtml(job.location)}</p>
                            ${staffDetailHtml}
                            ${
                              job.note
                                ? `<p class="text-xs text-indigo-900 bg-indigo-50 px-2.5 py-1.5 rounded-lg">📝 ${escapeHtml(job.note)}</p>`
                                : ''
                            }
                          </div>
                        </div>

                        <div class="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span class="text-[11px] text-slate-500">เสร็จเมื่อ: <b>${escapeHtml(formatThaiDateTime(job.completedAt || job.updatedAt))}</b></span>
                          ${
                            readOnly
                              ? ''
                              : `<button
                                  type="button"
                                  data-pwt-edit-id="${escapeHtml(job.id)}"
                                  class="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 transition shrink-0"
                                >✏️ แก้ไขภายหลัง</button>`
                          }
                        </div>
                      </article>
                    `;
                  })
                  .join('')}
               </div>`;

        return `
          <div class="space-y-2.5">
            <div class="flex items-center justify-between px-3.5 py-2 rounded-xl pwt-type-pill-${cfg.themeKey}">
              <div class="flex items-center gap-2">
                <span class="text-lg">${cfg.icon}</span>
                <h3 class="text-sm sm:text-base font-extrabold">${escapeHtml(cfg.label)}</h3>
              </div>
              <span class="px-2.5 py-0.5 rounded-md bg-white/85 text-xs font-extrabold">${items.length} งานเสร็จสิ้น</span>
            </div>
            ${cardsHtml}
          </div>
        `;
      })
      .filter(Boolean)
      .join('');

    if (state.completedQuery && totalRendered === 0) {
      container.innerHTML = `
        <div class="p-8 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50">
          <p class="text-sm font-bold text-slate-600">🔍 ไม่พบใบงานเสร็จสิ้นที่ตรงกับคำค้นหา “${escapeHtml(state.completedQuery)}”</p>
        </div>
      `;
    } else {
      container.innerHTML = groupsHtml;
    }

    hydrateMissingCardPhotosInBackground(allCompleted);
  }

  function hydrateMissingCardPhotosInBackground(jobsSubset) {
    const doc = root.document;
    if (!doc || !Array.isArray(jobsSubset)) return;
    jobsSubset.slice(0, 18).forEach((job) => {
      if (!job?.id) return;
      if (ramPhotoCache.has(job.id)) return;
      loadPhotoForJob(job.id).then((localFull) => {
        if (localFull) {
          doc.querySelectorAll(`img[data-pwt-img-job="${job.id}"]`).forEach((img) => {
            img.src = localFull;
          });
          return;
        }
        if (job.photoDriveFileId && !job.photoThumbDataUrl) {
          ensureFullPhotoHydratedForJob(job).then((cloudFull) => {
            if (cloudFull) {
              doc.querySelectorAll(`img[data-pwt-img-job="${job.id}"]`).forEach((img) => {
                img.src = cloudFull;
              });
            }
          });
        }
      });
    });
  }

  function renderAll() {
    updateEntryBadgesInHostPages();
    if (!state.isOpen) return;
    renderHeaderBranchBar();
    const branchJobs = getBranchWorkOrders();
    renderSummaryCards(branchJobs);
    renderActiveSection(branchJobs);
    renderCompletedSection(branchJobs);
  }

  // =========================================================================
  // 14. Public API สำหรับเปิด-ปิดระบบติดตามงานไฟฟ้าจากหน้าแรกและหน้าช่าง
  // =========================================================================
  function openWorkspace(opts) {
    installRealtimeSyncHooksOnce();
    ingestWorkOrdersFromTechLocMap();
    const overlay = ensureWorkspaceDomMounted();
    if (!overlay) return false;

    if (!isAdminUser()) {
      state.adminSelectedBranch = '';
    } else if (opts?.branch) {
      state.adminSelectedBranch = normalizeBranchName(opts.branch);
    }

    state.isOpen = true;
    overlay.classList.remove('hidden');
    if (root.document?.body) {
      root.document.body.style.overflow = 'hidden';
    }
    ['mainAppContent', 'techMainApp', 'loginScreen', 'techLoginScreen'].forEach((bgId) => {
      const el = root.document?.getElementById?.(bgId);
      if (el && el.style) el.style.visibility = 'hidden';
    });
    try {
      if (root.history && typeof root.history.pushState === 'function' && !workspaceHistoryPushed) {
        root.history.pushState({ peaWorkTrackingOpen: true }, '');
        workspaceHistoryPushed = true;
      }
    } catch (_e) {}

    renderAll();
    flushPendingWorkTrackingShards().catch(() => {});
    pullLatestWorkOrdersFromCloud(false).catch(() => {});
    return true;
  }

  function closeWorkspace(fromPopState) {
    state.isOpen = false;
    closeEditModal();
    closeDeleteConfirmModal();
    closeLightbox();
    const overlay = root.document?.getElementById('peaWorkTrackingOverlay');
    if (overlay) overlay.classList.add('hidden');
    ['mainAppContent', 'techMainApp', 'loginScreen', 'techLoginScreen'].forEach((bgId) => {
      const el = root.document?.getElementById?.(bgId);
      if (el && el.style) el.style.visibility = '';
    });
    if (root.document?.body) {
      root.document.body.style.overflow = '';
    }
    if (!fromPopState && workspaceHistoryPushed) {
      workspaceHistoryPushed = false;
      try {
        root.history?.back?.();
      } catch (_e) {}
    }
    updateEntryBadgesInHostPages();
    return true;
  }

  installRealtimeSyncHooksOnce();
  ingestWorkOrdersFromTechLocMap();
  updateEntryBadgesInHostPages();

  const publicApi = {
    version: MODULE_VERSION,
    WORK_TYPES,
    TYPE_ORDER,
    META_STORAGE_KEY,
    CLOUD_SHARD_PREFIX,
    normalizeBranchName,
    getUserOwnBranch,
    getActiveBranch,
    setAdminActiveBranch,
    isJobCompleted,
    validateWorkOrderInput,
    createWorkOrderRecord,
    updateWorkOrderRecord,
    deleteWorkOrderRecord,
    getBranchWorkOrders,
    filterWorkOrders,
    mergeWorkTrackingRecords,
    ingestWorkOrdersFromTechLocMap,
    pushBranchWorkOrdersShardToCloud,
    pullLatestWorkOrdersFromCloud,
    applyGlobalSearchQuery,
    openEditModal,
    openWorkspace,
    closeWorkspace,
    renderAll,
    updateEntryBadgesInHostPages
  };

  root.PeaWorkTracking = publicApi;
  root.openWorkTrackingWorkspace = function (opts) {
    return openWorkspace(opts);
  };
  root.closeWorkTrackingWorkspace = function () {
    return closeWorkspace(false);
  };
})(typeof window !== 'undefined' ? window : globalThis);
