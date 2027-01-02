(function (root) {
  'use strict';

  const MODULE_VERSION = 'v366';
  const PROTECTED_ACTION_PASSCODE = 'SAMerror';
  const META_STORAGE_KEY = 'elec_work_tracking_jobs_meta_v1';
  const RESET_META_STORAGE_KEY = 'elec_work_tracking_reset_meta_v1';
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
  let loginObserverInstalled = false;
  let isCloudPullInFlight = false;
  let inFlightPullBranch = '';
  let queuedForceCloudPull = false;
  let queuedCloudPullDeferred = null;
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
      const bTs = Number(b.yearResetAtMs[yk]) || 0;
      if (bTs > (yearResetAtMs[yk] || 0)) yearResetAtMs[yk] = bTs;
    });
    const allResetAtMs = Math.max(a.allResetAtMs, b.allResetAtMs);
    const bNewer = b.updatedAtMs >= a.updatedAtMs;
    return normalizeAnnualResetMetaObj({
      allResetAtMs,
      yearResetAtMs,
      updatedAtMs: Math.max(a.updatedAtMs, b.updatedAtMs, allResetAtMs),
      updatedBy: bNewer ? b.updatedBy || a.updatedBy : a.updatedBy || b.updatedBy
    });
  }

  function readAllAnnualResetMetaMap() {
    try {
      const raw = rawStorageGet(RESET_META_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeAllAnnualResetMetaMap(mapObj) {
    const cleanMap = {};
    if (mapObj && typeof mapObj === 'object') {
      Object.keys(mapObj).forEach((grp) => {
        const cleanGrp = normalizeBranchName(grp);
        if (!cleanGrp) return;
        const norm = normalizeAnnualResetMetaObj(mapObj[grp]);
        if (norm.updatedAtMs > 0) cleanMap[cleanGrp] = norm;
      });
    }
    rawStorageSet(RESET_META_STORAGE_KEY, JSON.stringify(cleanMap));
  }

  function getBranchAnnualResetMeta(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    const map = readAllAnnualResetMetaMap();
    return normalizeAnnualResetMetaObj(map[targetBranch]);
  }

  function recordBranchAnnualResetWatermark(branchName, yearBeOpt, cutoffMs, actorName) {
    const cleanBranch = normalizeBranchName(branchName) || getActiveBranch();
    const yearBe = String(yearBeOpt || 'all').trim() || 'all';
    const ts = Math.max(Date.now(), Number(cutoffMs) || 0);
    const map = readAllAnnualResetMetaMap();
    const prev = normalizeAnnualResetMetaObj(map[cleanBranch]);
    const nextPatch = {
      allResetAtMs: yearBe === 'all' ? ts : prev.allResetAtMs,
      yearResetAtMs: Object.assign({}, prev.yearResetAtMs),
      updatedAtMs: ts,
      updatedBy: String(actorName || prev.updatedBy || '').trim()
    };
    if (yearBe !== 'all') {
      nextPatch.yearResetAtMs[yearBe] = Math.max(ts, Number(prev.yearResetAtMs[yearBe]) || 0);
    }
    const merged = mergeAnnualResetMetaObjects(prev, nextPatch);
    map[cleanBranch] = merged;
    writeAllAnnualResetMetaMap(map);
    return merged;
  }

  function getBranchMaxResetCutoffMs(branchOpt) {
    const meta = getBranchAnnualResetMeta(branchOpt);
    let maxMs = Number(meta.allResetAtMs) || 0;
    Object.keys(meta.yearResetAtMs || {}).forEach((yk) => {
      const v = Number(meta.yearResetAtMs[yk]) || 0;
      if (v > maxMs) maxMs = v;
    });
    return maxMs;
  }

  function getRecordEffectiveTimestampMs(rec) {
    if (!rec || typeof rec !== 'object') return 0;
    return (
      Number(rec.updatedAtMs || rec.deletedAtMs) ||
      Date.parse(rec.updatedAt || rec.createdAt || '') ||
      0
    );
  }

  function isRecordPurgedByAnnualReset(rec, branchResetMeta) {
    if (!rec || typeof rec !== 'object' || !branchResetMeta || !(branchResetMeta.updatedAtMs > 0)) {
      return false;
    }
    const yBe = getJobBuddhistEraYear(rec);
    const cutoffMs = Math.max(
      Number(branchResetMeta.allResetAtMs) || 0,
      Number(branchResetMeta.yearResetAtMs?.[yBe]) || 0
    );
    if (!(cutoffMs > 0)) return false;
    const recTs = getRecordEffectiveTimestampMs(rec);
    return recTs > 0 ? recTs <= cutoffMs : true;
  }

  function getBranchWorkOrders(branchOpt) {
    const targetBranch = normalizeBranchName(branchOpt) || getActiveBranch();
    const resetMeta = getBranchAnnualResetMeta(targetBranch);
    return readAllSavedRecordsRaw()
      .filter(
        (r) =>
          !r._deleted &&
          (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === targetBranch &&
          !isRecordPurgedByAnnualReset(r, resetMeta)
      )
      .map((r) => normalizeLoadedJobRecord(r, targetBranch))
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  }

  function healDuplicateBranchWorkOrderCodes(recordsArr) {
    if (!Array.isArray(recordsArr) || recordsArr.length < 2) return recordsArr;
    const byBranch = new Map();
    recordsArr.forEach((rec) => {
      if (!rec || rec._deleted || !rec.id) return;
      const grp = normalizeBranchName(rec.ownerGroup) || 'กฟส.บึง';
      if (!byBranch.has(grp)) byBranch.set(grp, []);
      byBranch.get(grp).push(rec);
    });

    const reassignedById = new Map();
    byBranch.forEach((list) => {
      if (list.length < 2) return;
      const codeCounts = new Map();
      let maxWoNum = 0;
      list.forEach((r) => {
        const c = String(r.code || '').trim().toUpperCase();
        if (c) codeCounts.set(c, (codeCounts.get(c) || 0) + 1);
        const m = c.match(/^WO-(\d+)$/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (Number.isFinite(n) && n > maxWoNum) maxWoNum = n;
        }
      });
      const hasDup = Array.from(codeCounts.values()).some((cnt) => cnt > 1);
      if (!hasDup) return;

      const sortedChrono = list.slice().sort((a, b) => {
        const aCreate = Date.parse(a.createdAt || '') || Number(a.updatedAtMs) || 0;
        const bCreate = Date.parse(b.createdAt || '') || Number(b.updatedAtMs) || 0;
        if (aCreate !== bCreate) return aCreate - bCreate;
        return String(a.id).localeCompare(String(b.id));
      });

      const claimedCodes = new Set();
      sortedChrono.forEach((r) => {
        const curCode = String(r.code || '').trim().toUpperCase();
        if (curCode && !claimedCodes.has(curCode)) {
          claimedCodes.add(curCode);
          return;
        }
        let nextCode = '';
        do {
          maxWoNum += 1;
          nextCode = 'WO-' + String(maxWoNum).padStart(3, '0');
        } while (claimedCodes.has(nextCode));
        claimedCodes.add(nextCode);
        const nextMs = Math.max(Date.now(), (Number(r.updatedAtMs) || 0) + 1);
        reassignedById.set(r.id, {
          ...r,
          code: nextCode,
          updatedAtMs: nextMs,
          updatedAt: new Date(nextMs).toISOString()
        });
      });
    });

    if (reassignedById.size === 0) return recordsArr;
    return recordsArr.map((rec) => (rec && reassignedById.has(rec.id) ? reassignedById.get(rec.id) : rec));
  }

  function mergeWorkTrackingRecords(localArr, incomingArr) {
    const byId = new Map();
    const ingest = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((rec) => {
        if (!rec || typeof rec !== 'object' || !rec.id) return;
        const id = String(rec.id).trim();
        if (!id) return;
        const ts = getRecordEffectiveTimestampMs(rec);
        const nextIso = rec.updatedAt || (ts > 0 ? new Date(ts).toISOString() : new Date().toISOString());
        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, { ...rec, id, updatedAtMs: ts, updatedAt: nextIso });
          return;
        }
        const prevTs = getRecordEffectiveTimestampMs(prev);
        const nextDel = Boolean(rec._deleted);
        const prevDel = Boolean(prev._deleted);
        if (ts > prevTs || (ts === prevTs && (nextDel || !prevDel))) {
          const merged = { ...prev, ...rec, id, updatedAtMs: ts, updatedAt: nextIso };
          if (!merged._deleted) {
            if (
              !merged.photoThumbDataUrl &&
              prev.photoThumbDataUrl &&
              merged.photoDriveFileId === prev.photoDriveFileId
            ) {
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
    const healed = healDuplicateBranchWorkOrderCodes(Array.from(byId.values()));
    return healed.sort(
      (a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0)
    );
  }

  function compactBranchRecordsForCloudQuota(allRawRecords, branchName) {
    const cleanBranch = normalizeBranchName(branchName) || 'กฟส.บึง';
    const resetMeta = getBranchAnnualResetMeta(cleanBranch);
    const activeBucket = [];
    const completedBucket = [];
    const deletedBucket = [];

    (Array.isArray(allRawRecords) ? allRawRecords : []).forEach((r) => {
      if (!r || !r.id || (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') !== cleanBranch) return;
      if (r._deleted || isRecordPurgedByAnnualReset(r, resetMeta)) {
        const ts = Number(r.updatedAtMs || r.deletedAtMs || resetMeta.updatedAtMs || Date.now());
        deletedBucket.push({
          id: String(r.id).trim(),
          code: String(r.code || '').slice(0, 20),
          ownerGroup: cleanBranch,
          _deleted: true,
          updatedAt: String(r.updatedAt || new Date(ts).toISOString()),
          updatedAtMs: ts,
          deletedAtMs: Number(r.deletedAtMs || ts),
          updatedBy: String(r.updatedBy || resetMeta.updatedBy || '').slice(0, 60)
        });
        return;
      }
      const clean = normalizeLoadedJobRecord(r, cleanBranch);
      if (isJobCompleted(clean)) {
        completedBucket.push(clean);
      } else {
        activeBucket.push(clean);
      }
    });

    const sortDesc = (a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0);
    activeBucket.sort(sortDesc);
    completedBucket.sort(sortDesc);
    deletedBucket.sort(sortDesc);

    // Prioritize ALL active (incomplete) jobs first, then completed jobs, then recent tombstones
    const branchRecs = activeBucket.concat(completedBucket, deletedBucket).slice(0, 100);

    let serialized = JSON.stringify(branchRecs);
    if (serialized.length <= 42000) return branchRecs;

    // Pass 1: Trim inline thumbnails ONLY on records that already have a safe Google Drive fileId (oldest/lowest-priority first)
    for (let i = branchRecs.length - 1; i >= 0 && serialized.length > 42000; i--) {
      const rec = branchRecs[i];
      if (!rec._deleted && rec.photoThumbDataUrl && rec.photoDriveFileId) {
        branchRecs[i] = { ...rec, photoThumbDataUrl: '' };
        serialized = JSON.stringify(branchRecs);
      }
    }
    // Pass 2: If still > 42KB, trim thumbnails on older completed/lower-priority items beyond top 6
    for (let i = branchRecs.length - 1; i >= 6 && serialized.length > 42000; i--) {
      const rec = branchRecs[i];
      if (!rec._deleted && rec.photoThumbDataUrl) {
        branchRecs[i] = { ...rec, photoThumbDataUrl: '' };
        serialized = JSON.stringify(branchRecs);
      }
    }
    while (branchRecs.length > 8 && JSON.stringify(branchRecs).length > 44000) {
      branchRecs.pop();
    }
    return branchRecs;
  }

  function parseShardEnvelope(shardEntry) {
    if (!shardEntry || typeof shardEntry !== 'object') {
      return { records: [], annualResetMeta: null };
    }
    let records = Array.isArray(shardEntry.records) ? shardEntry.records : [];
    let annualResetMeta =
      shardEntry.annualResetMeta && typeof shardEntry.annualResetMeta === 'object'
        ? shardEntry.annualResetMeta
        : null;
    const raw = shardEntry.recordsJson;
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          records = parsed;
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.records)) records = parsed.records;
          if (parsed.annualResetMeta && typeof parsed.annualResetMeta === 'object') {
            annualResetMeta = mergeAnnualResetMetaObjects(annualResetMeta, parsed.annualResetMeta);
          }
        }
      } catch (_e) {}
    }
    return { records, annualResetMeta };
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
      const curResetMap = readAllAnnualResetMetaMap();
      let resetMetaChanged = false;

      Object.keys(locMap).forEach((k) => {
        if (!String(k).startsWith(CLOUD_SHARD_PREFIX)) return;
        const shardBranch = normalizeBranchName(String(k).slice(CLOUD_SHARD_PREFIX.length)) || 'กฟส.บึง';
        const { records, annualResetMeta } = parseShardEnvelope(locMap[k]);
        if (annualResetMeta) {
          const prevMeta = normalizeAnnualResetMetaObj(curResetMap[shardBranch]);
          const mergedMeta = mergeAnnualResetMetaObjects(prevMeta, annualResetMeta);
          if (JSON.stringify(mergedMeta) !== JSON.stringify(prevMeta)) {
            curResetMap[shardBranch] = mergedMeta;
            resetMetaChanged = true;
          }
        }
        records.forEach((rec) => {
          if (rec && typeof rec === 'object' && rec.id) {
            cloudRecords.push({
              ...rec,
              ownerGroup: normalizeBranchName(rec.ownerGroup) || shardBranch
            });
          }
        });
      });

      if (resetMetaChanged) {
        writeAllAnnualResetMetaMap(curResetMap);
      }

      if (!cloudRecords.length && !resetMetaChanged) return false;
      const prevRaw = readAllSavedRecordsRaw();
      let merged = mergeWorkTrackingRecords(prevRaw, cloudRecords);

      // Apply branch-level annualResetMeta watermarks so >60/>100 pre-reset records never survive or resurrect
      merged = merged.map((rec) => {
        if (!rec || rec._deleted || !rec.id) return rec;
        const recBranch = normalizeBranchName(rec.ownerGroup) || 'กฟส.บึง';
        const bMeta = curResetMap[recBranch]
          ? normalizeAnnualResetMetaObj(curResetMap[recBranch])
          : null;
        if (bMeta && isRecordPurgedByAnnualReset(rec, bMeta)) {
          const ts = Math.max(Number(bMeta.updatedAtMs) || Date.now(), getRecordEffectiveTimestampMs(rec) + 1);
          ramPhotoCache.delete(rec.id);
          return {
            id: rec.id,
            code: rec.code,
            ownerGroup: recBranch,
            _deleted: true,
            updatedAt: new Date(ts).toISOString(),
            updatedAtMs: ts,
            deletedAtMs: ts,
            updatedBy: bMeta.updatedBy || rec.updatedBy || ''
          };
        }
        return rec;
      });

      if (JSON.stringify(merged) !== JSON.stringify(prevRaw) || resetMetaChanged) {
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

  async function syncPendingBranchPhotosToDrive(branchName) {
    const safeGrp = normalizeBranchName(branchName) || getActiveBranch();
    if (
      root.navigator?.onLine === false ||
      isViewerReadOnly() ||
      driveUploadBlockedBranches.has(safeGrp)
    ) {
      return false;
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) return false;

    const resetMeta = getBranchAnnualResetMeta(safeGrp);
    const candidates = readAllSavedRecordsRaw()
      .filter(
        (r) =>
          r &&
          !r._deleted &&
          r.id &&
          !r.photoDriveFileId &&
          (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === safeGrp &&
          !isRecordPurgedByAnnualReset(r, resetMeta)
      )
      .slice(0, 10);

    let anyUploaded = false;
    for (let i = 0; i < candidates.length; i++) {
      if (root.navigator?.onLine === false || driveUploadBlockedBranches.has(safeGrp)) break;
      const rec = candidates[i];
      const fullPhoto = await loadPhotoForJob(rec.id);
      if (!fullPhoto || !/^data:image\//i.test(fullPhoto)) continue;
      const driveId = await uploadJobPhotoToDrive(rec, fullPhoto);
      if (driveId) {
        const latest = readAllSavedRecordsRaw();
        const idx = latest.findIndex((x) => x && !x._deleted && x.id === rec.id);
        if (idx >= 0) {
          const nextMs = Math.max(Date.now(), (Number(latest[idx].updatedAtMs) || 0) + 1);
          latest[idx] = {
            ...latest[idx],
            photoDriveFileId: driveId,
            updatedAtMs: nextMs,
            updatedAt: new Date(nextMs).toISOString()
          };
          writeAllSavedRecordsRaw(latest);
          anyUploaded = true;
        }
      }
    }
    return anyUploaded;
  }

  async function fetchBranchRemoteLocMapFromCloud(targetBranch, timeoutMs) {
    if (root.navigator?.onLine === false) return null;
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) return null;
    const safeGrp = normalizeBranchName(targetBranch) || getActiveBranch();
    let baseUrl = resolveBranchCloudApiUrl(safeGrp);
    if (!baseUrl) return null;

    for (let hop = 0; hop < 2; hop++) {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const getUrl =
        `${baseUrl}${sep}group=${encodeURIComponent(safeGrp)}` +
        `&authUser=${encodeURIComponent(auth.authUser)}` +
        `&authToken=${encodeURIComponent(auth.authToken)}` +
        `&role=${encodeURIComponent(auth.role)}` +
        `&_wt_ts=${Date.now()}`;

      const res = await wtFetchWithTimeout(getUrl, { method: 'GET' }, timeoutMs || 18000);
      const data = res ? await res.json().catch(() => null) : null;
      if (data && data.wrongNode === true && data.targetApiUrl && hop === 0) {
        baseUrl = String(data.targetApiUrl).trim();
        continue;
      }
      if (data && typeof data === 'object') {
        if (data.techLocations && typeof data.techLocations === 'object') {
          return data.techLocations;
        }
        if (Array.isArray(data.jobs)) {
          const regRow = data.jobs.find(
            (j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc')
          );
          if (regRow?.techLocations && typeof regRow.techLocations === 'object') {
            return regRow.techLocations;
          }
        } else if (Array.isArray(data)) {
          const regRow2 = data.find(
            (j) => j && (j.id === 'TECH_LOC_REGISTRY' || j.jobType === 'tech_loc')
          );
          if (regRow2?.techLocations && typeof regRow2.techLocations === 'object') {
            return regRow2.techLocations;
          }
        }
      }
      break;
    }
    return null;
  }

  function buildWorkTrackingShardPayload(safeGrp, nowIso) {
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;
    const allRaw = readAllSavedRecordsRaw();
    const compactBranchRecs = compactBranchRecordsForCloudQuota(allRaw, safeGrp);
    const resetMeta = getBranchAnnualResetMeta(safeGrp);
    const payload = {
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
    if (resetMeta.updatedAtMs > 0) {
      payload.annualResetMeta = resetMeta;
    }
    return payload;
  }

  function writeShardPayloadToLocalTechLocMap(shardKey, shardPayload) {
    try {
      const rawLoc = rawStorageGet(TECH_LOC_MAP_KEY);
      const locMap = rawLoc ? JSON.parse(rawLoc) : {};
      if (locMap && typeof locMap === 'object') {
        locMap[shardKey] = shardPayload;
        rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
      }
    } catch (_e) {}
  }

  async function pushBranchWorkOrdersShardToCloud(branchOpt) {
    if (isViewerReadOnly() || Boolean(root.PeaCore?.simSandbox?.active)) return false;
    const safeGrp = normalizeBranchName(branchOpt) || getActiveBranch();
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;

    ingestWorkOrdersFromTechLocMap();
    let nowIso = new Date().toISOString();
    let shardPayload = buildWorkTrackingShardPayload(safeGrp, nowIso);
    writeShardPayloadToLocalTechLocMap(shardKey, shardPayload);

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
      // 1) Retry uploading any offline-queued full-res photos to Google Drive first
      await syncPendingBranchPhotosToDrive(safeGrp);

      // 2) Pull-Merge before Push so concurrent edits across devices in the same กฟส. never overwrite each other
      try {
        const remoteLocMap = await fetchBranchRemoteLocMapFromCloud(safeGrp, 10000);
        if (remoteLocMap && remoteLocMap[shardKey]) {
          ingestWorkOrdersFromTechLocMap({ [shardKey]: remoteLocMap[shardKey] });
        }
      } catch (_e) {}

      // 3) Re-build merged shard payload and push patchDelta
      nowIso = new Date().toISOString();
      shardPayload = buildWorkTrackingShardPayload(safeGrp, nowIso);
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
        if (state.isOpen) renderAll();
        return true;
      }
    } catch (_e) {}
    return false;
  }

  async function pullLatestWorkOrdersFromCloud(forceNow) {
    if (root.navigator?.onLine === false) return false;
    const requestedBranch = getActiveBranch();
    if (isCloudPullInFlight) {
      if (forceNow || requestedBranch !== inFlightPullBranch) {
        queuedForceCloudPull = true;
        if (!queuedCloudPullDeferred) {
          let resolveFn = null;
          const promise = new Promise((r) => {
            resolveFn = r;
          });
          queuedCloudPullDeferred = { promise, resolve: resolveFn };
        }
        return queuedCloudPullDeferred.promise;
      }
      return false;
    }
    const now = Date.now();
    if (!forceNow && now - lastCloudPullAtMs < 8000) {
      return ingestWorkOrdersFromTechLocMap();
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) {
      return ingestWorkOrdersFromTechLocMap();
    }

    isCloudPullInFlight = true;
    inFlightPullBranch = requestedBranch;
    state.isSyncingCloud = true;
    syncCloudStatusButtonUI();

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
          if (locTouched) {
            rawStorageSet(TECH_LOC_MAP_KEY, JSON.stringify(curLoc));
          }
        } catch (_e) {}
        const changed = ingestWorkOrdersFromTechLocMap(remoteLocMap);
        if (state.isOpen) renderAll();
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
        pullLatestWorkOrdersFromCloud(true)
          .then((val) => deferred?.resolve(val))
          .catch(() => deferred?.resolve(false));
      } else {
        state.isSyncingCloud = false;
        syncCloudStatusButtonUI();
        deferred?.resolve(false);
      }
    }
    return false;
  }

  async function flushPendingWorkTrackingShards() {
    if (root.navigator?.onLine === false || isViewerReadOnly()) return;
    const pendingSet = new Set(readPendingSyncBranches());
    const activeBranch = getActiveBranch();
    if (activeBranch) {
      const hasUnuploadedPhoto = readAllSavedRecordsRaw().some(
        (r) =>
          r &&
          !r._deleted &&
          !r.photoDriveFileId &&
          (normalizeBranchName(r.ownerGroup) || 'กฟส.บึง') === activeBranch &&
          ramPhotoCache.has(r.id)
      );
      if (hasUnuploadedPhoto) pendingSet.add(activeBranch);
    }
    const pending = Array.from(pendingSet);
    for (let i = 0; i < pending.length; i++) {
      await pushBranchWorkOrdersShardToCloud(pending[i]);
    }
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
    if (state.isOpen && isHostLoginBlocking()) {
      closeWorkspace(true);
    }
  }

  function installLoginOverlayObserverOnce() {
    if (loginObserverInstalled) return;
    const doc = root.document;
    const Obs = root.MutationObserver || (typeof MutationObserver === 'function' ? MutationObserver : null);
    if (!doc || typeof doc.getElementById !== 'function' || typeof Obs !== 'function') return;
    const targets = ['loginScreen', 'techLoginScreen']
      .map((id) => doc.getElementById(id))
      .filter(Boolean);
    if (!targets.length) return;
    loginObserverInstalled = true;
    try {
      const obs = new Obs(() => {
        enforceLoginOverlaySafety();
      });
      targets.forEach((el) => {
        obs.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
      });
    } catch (_e) {
      loginObserverInstalled = false;
    }
  }

  function installRealtimeSyncHooksOnce() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;
    installLoginOverlayObserverOnce();

    root.addEventListener?.('storage', (ev) => {
      if (!ev || !ev.key || ev.key === 'elec_app_logged_in') {
        enforceLoginOverlaySafety();
      }
      if (
        !ev ||
        !ev.key ||
        ev.key === META_STORAGE_KEY ||
        ev.key === RESET_META_STORAGE_KEY ||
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
        if (Array.isArray(keys) && keys.includes('elec_app_logged_in')) {
          enforceLoginOverlaySafety();
        }
        if (
          Array.isArray(keys) &&
          keys.some(
            (k) =>
              k === TECH_LOC_MAP_KEY ||
              k === META_STORAGE_KEY ||
              k === RESET_META_STORAGE_KEY ||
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
    const resetMeta = getBranchAnnualResetMeta(cleanBranch);
    const allBranchActiveOrCompleted = readAllSavedRecordsRaw().filter(
      (r) =>
        r &&
        !r._deleted &&
        (normalizeBranchName(r?.ownerGroup) || 'กฟส.บึง') === cleanBranch &&
        !isRecordPurgedByAnnualReset(r, resetMeta)
    );
    let maxNum = 0;
    allBranchActiveOrCompleted.forEach((r) => {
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
    const nowMs = Math.max(Date.now(), getBranchMaxResetCutoffMs(targetBranch) + 1);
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
    const nowIso = new Date(nowMs).toISOString();
    const actor = String(opts?.actorName || getCurrentUserDisplayName()).trim();
    allRaw[idx] = {
      id: existing.id,
      code: existing.code,
      ownerGroup: existing.ownerGroup,
      _deleted: true,
      updatedAt: nowIso,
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
  // 7B. ระบบยืนยันรหัส "SAMerror", ส่งออกไฟล์ Excel และล้างข้อมูลรายปี (เฉพาะกลุ่ม กฟส.)
  // =========================================================================
  function verifyWorkTrackingPasscode(rawInput) {
    return String(rawInput || '').trim() === PROTECTED_ACTION_PASSCODE;
  }

  function getJobBuddhistEraYear(job) {
    const raw = String(job?.createdAt || job?.updatedAt || '').trim();
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        return String(y >= 2400 ? y : y + 543);
      }
      const m = raw.match(/^(\d{4})/);
      if (m) {
        const y2 = parseInt(m[1], 10);
        if (Number.isFinite(y2)) return String(y2 >= 2400 ? y2 : y2 + 543);
      }
    }
    const curY = new Date().getFullYear();
    return String(curY >= 2400 ? curY : curY + 543);
  }

  function collectAvailableBuddhistYearsForBranch(branchOpt) {
    const curY = new Date().getFullYear();
    const curBe = String(curY >= 2400 ? curY : curY + 543);
    const years = new Set([curBe]);
    getBranchWorkOrders(branchOpt).forEach((j) => {
      const y = getJobBuddhistEraYear(j);
      if (y) years.add(y);
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }

  function sanitizeExcelCellValue(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (root.PeaCore && typeof root.PeaCore.sanitizeCsvFormulaText === 'function') {
      return root.PeaCore.sanitizeCsvFormulaText(val);
    }
    const s = String(val);
    return /^[\s\u0000-\u001F]*[=+\-@]/.test(s) ? `'${s}` : s;
  }

  function filterBranchJobsByScopeAndYear(branchJobs, scopeOpt, yearBeOpt) {
    const scope = String(scopeOpt || 'all').trim();
    const yearBe = String(yearBeOpt || 'all').trim();
    return (Array.isArray(branchJobs) ? branchJobs : []).filter((job) => {
      if (!job) return false;
      if (scope === 'active' && isJobCompleted(job)) return false;
      if (scope === 'completed' && !isJobCompleted(job)) return false;
      if (yearBe && yearBe !== 'all' && getJobBuddhistEraYear(job) !== yearBe) return false;
      return true;
    });
  }

  function buildWorkOrdersExcelSheetsData(jobsList, branchName, scopeOpt, yearBeOpt) {
    const list = jobsList && typeof jobsList.length === 'number' ? Array.from(jobsList) : [];
    const cleanBranch = normalizeBranchName(branchName) || getActiveBranch();
    const scope = String(scopeOpt || 'all').trim();
    const yearBe = String(yearBeOpt || 'all').trim();

    const headers = [
      'ลำดับ',
      'รหัสใบงาน',
      'สังกัด กฟส.',
      'ปี พ.ศ.',
      'ประเภทงานไฟฟ้า',
      'สถานะการดำเนินงาน',
      'กลุ่มสถานะ',
      'สถานที่ / รายละเอียดหน้างาน',
      'ผู้รับงาน',
      'วันที่กำหนดปรับปรุง',
      'ผู้เชื่อมสาย คนที่ 1',
      'ผู้เชื่อมสาย คนที่ 2',
      'หมายเหตุ / ผลการดำเนินงาน',
      'ผู้บันทึกใบงาน',
      'วันเวลาที่บันทึก',
      'ผู้แก้ไขล่าสุด',
      'วันเวลาอัปเดตล่าสุด',
      'วันเวลาเสร็จสิ้น'
    ];

    const rows = list.map((job, idx) => {
      const cfg = WORK_TYPES[job.type] || WORK_TYPES.load;
      const done = isJobCompleted(job);
      return [
        idx + 1,
        sanitizeExcelCellValue(job.code || job.id),
        sanitizeExcelCellValue(job.ownerGroup || cleanBranch),
        sanitizeExcelCellValue(getJobBuddhistEraYear(job)),
        sanitizeExcelCellValue(cfg.label),
        sanitizeExcelCellValue(job.status),
        done ? 'เสร็จสิ้นแล้ว' : 'กำลังดำเนินการ',
        sanitizeExcelCellValue(job.location),
        sanitizeExcelCellValue(job.assignee || '-'),
        sanitizeExcelCellValue(job.scheduledDate ? formatThaiDateOnly(job.scheduledDate) : '-'),
        sanitizeExcelCellValue(job.splicer1 || '-'),
        sanitizeExcelCellValue(job.splicer2 || '-'),
        sanitizeExcelCellValue(job.note || '-'),
        sanitizeExcelCellValue(job.createdBy || '-'),
        sanitizeExcelCellValue(formatThaiDateTime(job.createdAt)),
        sanitizeExcelCellValue(job.updatedBy || '-'),
        sanitizeExcelCellValue(formatThaiDateTime(job.updatedAt)),
        sanitizeExcelCellValue(done ? formatThaiDateTime(job.completedAt || job.updatedAt) : '-')
      ];
    });

    const summaryHeaders = [
      'หมวดงานไฟฟ้า',
      'กำลังดำเนินการ (งาน)',
      'ดำเนินการเสร็จสิ้น (งาน)',
      'รวมทั้งหมด (งาน)',
      'อัตราความสำเร็จ (%)'
    ];

    const summaryRows = TYPE_ORDER.map((typeKey) => {
      const cfg = WORK_TYPES[typeKey];
      const items = list.filter((j) => j.type === typeKey);
      const comp = items.filter(isJobCompleted).length;
      const act = items.length - comp;
      const pct = items.length > 0 ? Math.round((comp / items.length) * 100) : 0;
      return [cfg.label, act, comp, items.length, `${pct}%`];
    });

    const totalComp = list.filter(isJobCompleted).length;
    const totalAct = list.length - totalComp;
    const totalPct = list.length > 0 ? Math.round((totalComp / list.length) * 100) : 0;
    summaryRows.push([
      `รวมทั้งสิ้น (${cleanBranch})`,
      totalAct,
      totalComp,
      list.length,
      `${totalPct}%`
    ]);

    const now = new Date();
    const beToday = `${now.getFullYear() >= 2400 ? now.getFullYear() : now.getFullYear() + 543}${String(
      now.getMonth() + 1
    ).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const safeBranchSlug = cleanBranch.replace(/[\\/:*?"<>|#%\r\n\s]+/g, '_');
    const yearSlug = yearBe && yearBe !== 'all' ? `ปี${yearBe}` : 'ทุกปี';
    const scopeSlug =
      scope === 'active' ? 'กำลังดำเนินการ' : scope === 'completed' ? 'เสร็จสิ้น' : 'ทั้งหมด';
    const filename = `ติดตามงานไฟฟ้า_${safeBranchSlug}_${scopeSlug}_${yearSlug}_${beToday}.xlsx`;

    return {
      branch: cleanBranch,
      scope,
      yearBe,
      headers,
      rows,
      summaryHeaders,
      summaryRows,
      filename
    };
  }

  function downloadWorkOrdersCsvFallback(headers, rows, csvFilename) {
    if (root.PeaCore && typeof root.PeaCore.downloadCsvFallback === 'function') {
      root.PeaCore.downloadCsvFallback(headers, rows, csvFilename);
      return true;
    }
    const doc = root.document;
    if (!doc?.createElement || typeof root.Blob !== 'function' || !root.URL?.createObjectURL) {
      return false;
    }
    const esc = (v) => {
      const s = String(sanitizeExcelCellValue(v ?? '')).replace(/"/g, '""');
      return /[",\r\n]/.test(s) ? `"${s}"` : s;
    };
    const lines = [headers.map(esc).join(',')].concat(rows.map((r) => r.map(esc).join(',')));
    const blob = new root.Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;'
    });
    const url = root.URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = csvFilename;
    doc.body?.appendChild?.(a);
    a.click?.();
    a.remove?.();
    safeSetTimeout(() => {
      try {
        root.URL.revokeObjectURL(url);
      } catch (_e) {}
    }, 1500);
    return true;
  }

  async function exportBranchWorkOrdersToExcel(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    if (!verifyWorkTrackingPasscode(options.passcode)) {
      return {
        ok: false,
        code: 'INVALID_PASSCODE',
        message: 'รหัสยืนยันไม่ถูกต้อง กรุณาตรวจสอบตัวพิมพ์เล็ก-ใหญ่แล้วลองใหม่อีกครั้ง'
      };
    }

    const targetBranch = isAdminUser()
      ? normalizeBranchName(options.branch) || getActiveBranch()
      : getUserOwnBranch();
    const scope = String(options.scope || 'all').trim() || 'all';
    const yearBe = String(options.yearBe || 'all').trim() || 'all';

    const branchJobs = getBranchWorkOrders(targetBranch);
    const filteredJobs = filterBranchJobsByScopeAndYear(branchJobs, scope, yearBe);
    const sheetData = buildWorkOrdersExcelSheetsData(filteredJobs, targetBranch, scope, yearBe);

    if (options.dryRun === true) {
      return {
        ok: true,
        format: 'dry-run',
        branch: targetBranch,
        exportedCount: filteredJobs.length,
        filename: sheetData.filename,
        sheetData
      };
    }

    try {
      if (!root.XLSX && root.PeaCore && typeof root.PeaCore.ensureXlsxLoaded === 'function') {
        await root.PeaCore.ensureXlsxLoaded();
      }
    } catch (_e) {}

    if (root.XLSX && root.XLSX.utils && typeof root.XLSX.writeFile === 'function') {
      const wb = root.XLSX.utils.book_new();
      const aoaMain = [sheetData.headers, ...sheetData.rows];
      const wsMain = root.XLSX.utils.aoa_to_sheet(aoaMain);
      wsMain['!cols'] = sheetData.headers.map((hdr, colIdx) => {
        let maxLen = String(hdr || '').length;
        sheetData.rows.slice(0, 200).forEach((r) => {
          const len = String(r[colIdx] ?? '').length;
          if (len > maxLen) maxLen = len;
        });
        return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
      });
      root.XLSX.utils.book_append_sheet(wb, wsMain, 'รวมใบงานทั้งหมด');

      const aoaSummary = [sheetData.summaryHeaders, ...sheetData.summaryRows];
      const wsSummary = root.XLSX.utils.aoa_to_sheet(aoaSummary);
      wsSummary['!cols'] = [
        { wch: 28 },
        { wch: 22 },
        { wch: 22 },
        { wch: 18 },
        { wch: 20 }
      ];
      root.XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปภาพรวม 4 หมวดงาน');

      root.XLSX.writeFile(wb, sheetData.filename);
      return {
        ok: true,
        format: 'xlsx',
        branch: targetBranch,
        exportedCount: filteredJobs.length,
        filename: sheetData.filename,
        sheetData
      };
    }

    const csvFilename = sheetData.filename.replace(/\.xlsx$/i, '.csv');
    const downloaded = downloadWorkOrdersCsvFallback(sheetData.headers, sheetData.rows, csvFilename);
    return {
      ok: true,
      format: downloaded ? 'csv' : 'memory',
      branch: targetBranch,
      exportedCount: filteredJobs.length,
      filename: csvFilename,
      sheetData
    };
  }

  async function performAnnualResetBranchWorkOrders(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    if (isViewerReadOnly()) {
      return {
        ok: false,
        code: 'READ_ONLY',
        message: 'บัญชีผู้ชม (Viewer) เป็นโหมดอ่านอย่างเดียว ไม่สามารถล้างข้อมูลรายปีได้'
      };
    }
    if (!verifyWorkTrackingPasscode(options.passcode)) {
      return {
        ok: false,
        code: 'INVALID_PASSCODE',
        message: 'รหัสยืนยันไม่ถูกต้อง กรุณาตรวจสอบตัวพิมพ์เล็ก-ใหญ่แล้วลองใหม่อีกครั้ง'
      };
    }

    const targetBranch = isAdminUser()
      ? normalizeBranchName(options.branch) || getActiveBranch()
      : getUserOwnBranch();
    const yearBe = String(options.yearBe || 'all').trim() || 'all';
    const actor = String(options.actorName || getCurrentUserDisplayName()).trim();

    const allRaw = readAllSavedRecordsRaw();
    const matchedIndexes = [];
    allRaw.forEach((rec, idx) => {
      if (!rec || rec._deleted || !rec.id) return;
      const recBranch = normalizeBranchName(rec.ownerGroup) || 'กฟส.บึง';
      if (recBranch !== targetBranch) return;
      const normalizedRec = normalizeLoadedJobRecord(rec, targetBranch);
      if (yearBe !== 'all' && getJobBuddhistEraYear(normalizedRec) !== yearBe) return;
      matchedIndexes.push({ idx, existing: normalizedRec });
    });

    let exportedBackup = false;
    if (options.autoExport === true && matchedIndexes.length > 0) {
      try {
        const expRes = await exportBranchWorkOrdersToExcel({
          passcode: options.passcode,
          scope: 'all',
          yearBe,
          branch: targetBranch
        });
        exportedBackup = Boolean(expRes && expRes.ok);
      } catch (_e) {
        exportedBackup = false;
      }
    }

    let rollingNowMs = Math.max(Date.now(), getBranchMaxResetCutoffMs(targetBranch) + 1);
    const clearedIds = [];
    matchedIndexes.forEach(({ idx, existing }) => {
      rollingNowMs = Math.max(rollingNowMs + 1, (Number(existing.updatedAtMs) || 0) + 1);
      clearedIds.push(existing.id);
      const delIso = new Date(rollingNowMs).toISOString();
      allRaw[idx] = {
        id: existing.id,
        code: existing.code,
        ownerGroup: targetBranch,
        _deleted: true,
        updatedAt: delIso,
        updatedAtMs: rollingNowMs,
        deletedAtMs: rollingNowMs,
        updatedBy: actor
      };
    });

    const resetWatermark = recordBranchAnnualResetWatermark(
      targetBranch,
      yearBe,
      rollingNowMs,
      actor
    );
    writeAllSavedRecordsRaw(allRaw);
    for (let i = 0; i < clearedIds.length; i++) {
      await savePhotoForJob(clearedIds[i], '');
    }

    let cloudSyncPromise = Promise.resolve(false);
    if (options.skipCloudSync !== true) {
      cloudSyncPromise = pushBranchWorkOrdersShardToCloud(targetBranch).catch(() => false);
    }

    return {
      ok: true,
      clearedCount: clearedIds.length,
      branch: targetBranch,
      yearBe,
      exportedBackup,
      annualResetMeta: resetWatermark,
      cloudSyncPromise
    };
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
        scroll-padding-top: var(--pwt-sticky-header-offset, 260px);
        font-family: 'Sarabun', 'Prompt', sans-serif;
      }
      #peaWtCreateFormSection,
      #peaWtCreateJobForm .pwt-input {
        scroll-margin-top: var(--pwt-sticky-header-offset, 260px);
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
      .pwt-header-row {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
      }
      @media (min-width: 1024px) {
        .pwt-header-row {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
        }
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
      .pwt-masked-passcode {
        -webkit-text-security: disc;
        text-security: disc;
      }
      .pwt-filter-tabs-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.45rem;
        width: 100%;
        max-width: 100%;
      }
      .pwt-filter-tabs-grid > .pwt-filter-tab:first-child {
        grid-column: 1 / -1;
      }
      @media (min-width: 640px) {
        .pwt-filter-tabs-grid {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.5rem;
        }
        .pwt-filter-tabs-grid > .pwt-filter-tab:first-child {
          grid-column: auto;
        }
      }
      .pwt-filter-tab {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.3rem;
        min-width: 0;
        max-width: 100%;
        padding: 0.46rem 0.68rem;
        border-radius: 0.65rem;
        font-size: 0.75rem;
        line-height: 1.3;
        font-weight: 700;
        text-align: center;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: normal;
        overflow-wrap: anywhere;
        word-break: break-word;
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
      #peaWorkTrackingOverlay .w-3 { width: 0.75rem; }
      #peaWorkTrackingOverlay .h-3 { height: 0.75rem; }
      #peaWorkTrackingOverlay .w-12 { width: 3rem; }
      #peaWorkTrackingOverlay .pt-3\\.5 { padding-top: 0.875rem; }
      #peaWorkTrackingOverlay .pr-3 { padding-right: 0.75rem; }
      #peaWorkTrackingOverlay .pl-2 { padding-left: 0.5rem; }
      #peaWorkTrackingOverlay .border-t-2 { border-top-width: 2px; border-top-style: solid; }
      #peaWorkTrackingOverlay .hover\\:bg-indigo-800:hover { background-color: #3730a3; }
      @media (min-width: 640px) {
        #peaWorkTrackingOverlay .sm\\:w-auto { width: auto; }
        #peaWorkTrackingOverlay .sm\\:h-32 { height: 8rem; }
      }
      @media (min-width: 768px) {
        #peaWorkTrackingOverlay .md\\:w-auto { width: auto; }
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
      <header id="peaWtStickyHeader" class="pwt-header">
        <div class="pwt-container" style="padding-top:0.85rem;padding-bottom:0.85rem;">
          <div class="pwt-header-row">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-14 h-14 shrink-0 flex items-center justify-center">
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
                <h1 class="text-lg sm:text-xl font-extrabold tracking-tight text-white mt-0.5">
                  ระบบติดตามงานไฟฟ้า
                </h1>
                <div class="flex flex-wrap items-center gap-2 mt-1">
                  <span id="peaWtBranchLockBadge" class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 text-xs font-bold"></span>
                  <select id="peaWtAdminBranchSelect" aria-label="เลือกกลุ่ม กฟส. สำหรับแอดมิน" class="hidden bg-indigo-950 text-amber-200 border border-amber-400/60 rounded-lg px-2.5 py-1 text-xs font-bold"></select>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="peaWtScrollCreateBtn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-amber-400 hover:bg-amber-300 text-indigo-950 shadow transition">
                <span>➕ สร้างใบงานใหม่</span>
              </button>
              <button type="button" id="peaWtExportExcelBtn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold bg-emerald-500/90 hover:bg-emerald-500 text-white border border-emerald-300/40 shadow-sm transition">
                📊 ส่งออก Excel
              </button>
              <button type="button" id="peaWtAnnualResetBtn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/50 transition">
                🧹 ล้างข้อมูลรายปี
              </button>
              <button type="button" id="peaWtSyncCloudBtn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition">
                🔄 ซิงค์ข้อมูล กฟส.
              </button>
              <button type="button" id="peaWtBackCloseBtn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-rose-600 hover:bg-rose-700 text-white shadow transition">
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
                  <option value="" selected>-- กรุณาเลือกประเภทงานไฟฟ้า --</option>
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
            <div class="pwt-card p-4 sm:p-5 overflow-hidden">
              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-200">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="w-3 h-3 rounded-full bg-amber-500 shrink-0"></span>
                    <h2 class="text-base sm:text-lg font-extrabold text-slate-900">ส่วนที่ 1: รายการงานกำลังดำเนินการ</h2>
                    <span id="peaWtActiveBadgeCount" class="px-2.5 py-0.5 text-xs font-extrabold rounded-md bg-amber-100 text-amber-800">0 งาน</span>
                  </div>
                  <p class="text-xs text-slate-500 mt-0.5">กดปุ่ม “แก้ไข / อัปเดต” เพื่อปรับสถานะ แก้ไขรายละเอียด หรือย้ายไปส่วนงานเสร็จสิ้น</p>
                </div>

                <form id="peaWtActiveSearchForm" class="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                  <input
                    type="text"
                    id="peaWtActiveSearchInput"
                    aria-label="ค้นหาเฉพาะงานกำลังดำเนินการ"
                    placeholder="ค้นหาในงานกำลังดำเนินการ..."
                    class="pwt-input text-xs flex-1 min-w-0"
                    style="min-width:0;padding-top:0.45rem;padding-bottom:0.45rem;"
                  />
                  <button type="submit" class="px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold shrink-0 transition">
                    🔍 ค้นหางาน
                  </button>
                </form>
              </div>

              <div class="pwt-filter-tabs-grid pt-3.5" id="peaWtActiveFilterTabs" role="tablist"></div>
            </div>

            <div id="peaWtActiveJobsList" class="space-y-3.5"></div>
          </section>
        </div>

        <!-- SECTION 2: ส่วนงานเสร็จสิ้น (แยกตามประเภทงาน 4 หมวด) -->
        <section aria-label="ส่วนงานเสร็จสิ้นแยกตามประเภทงาน" class="pt-4 border-t-2 border-slate-200 space-y-4">
          <div class="pwt-card p-4 sm:p-6 overflow-hidden">
            <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-200">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2.5">
                  <span class="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 font-bold text-sm shrink-0">✓</span>
                  <h2 class="text-base sm:text-xl font-extrabold text-slate-900">
                    ส่วนที่ 2: ส่วนงานเสร็จสิ้น (แยกตามประเภทงาน 4 หมวด)
                  </h2>
                  <span id="peaWtCompletedBadgeCount" class="px-2.5 py-0.5 text-xs font-extrabold rounded-md bg-emerald-100 text-emerald-800">0 งาน</span>
                </div>
                <p class="text-xs text-slate-500 mt-1">
                  งานที่ดำเนินการถึงสถานะสุดท้ายของแต่ละประเภทงานแล้ว (ยังสามารถกด “แก้ไขภายหลัง” ได้ตลอดเวลา)
                </p>
              </div>

              <form id="peaWtCompletedSearchForm" class="flex items-center gap-1.5 w-full md:w-auto min-w-0">
                <input
                  type="text"
                  id="peaWtCompletedSearchInput"
                  aria-label="ค้นหาในงานเสร็จสิ้น"
                  placeholder="ค้นหาในงานเสร็จสิ้น..."
                  class="pwt-input text-xs flex-1 min-w-0"
                  style="min-width:0;padding-top:0.45rem;padding-bottom:0.45rem;"
                />
                <button type="submit" class="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shrink-0 transition">
                  🔍 ค้นหางาน
                </button>
              </form>
            </div>

            <!-- การ์ดสรุปงานเสร็จสิ้น 4 หมวด -->
            <div id="peaWtCompletedCategoryCards" class="pwt-kpi-grid mt-4"></div>

            <!-- แท็บกรองหมวดงานเสร็จสิ้น -->
            <div id="peaWtCompletedFilterTabs" class="pwt-filter-tabs-grid pt-4" role="tablist"></div>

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

      <!-- MODAL 4: ส่งออกไฟล์ Excel (ป้องกันด้วยรหัสยืนยัน) -->
      <div id="peaWtExportExcelModal" class="pwt-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="peaWtExportModalTitle">
        <div class="pwt-modal-panel" style="max-width:28rem;">
          <div style="background:linear-gradient(90deg,#065f46,#047857);" class="px-5 py-3.5 text-white flex items-center justify-between">
            <div>
              <span id="peaWtExportBranchBadge" class="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-300 text-slate-950">กฟส.</span>
              <h3 id="peaWtExportModalTitle" class="text-base font-extrabold mt-1">📊 ส่งออกข้อมูลใบงานเป็น Excel (.xlsx)</h3>
            </div>
            <button type="button" id="peaWtCloseExportModalBtn" aria-label="ปิดหน้าต่างส่งออก Excel" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-lg font-bold">✕</button>
          </div>

          <form id="peaWtExportExcelForm" class="p-5 space-y-3.5 overflow-y-auto" novalidate>
            <div>
              <label for="peaWtExportScopeSelect" class="block text-xs font-bold text-slate-700 mb-1">ขอบเขตใบงานที่ต้องการส่งออก</label>
              <select id="peaWtExportScopeSelect" class="pwt-input font-semibold">
                <option value="all">📋 ใบงานทั้งหมด (กำลังดำเนินการ + เสร็จสิ้น)</option>
                <option value="active">⏳ เฉพาะใบงานกำลังดำเนินการ (คงค้าง)</option>
                <option value="completed">✅ เฉพาะใบงานที่ดำเนินการเสร็จสิ้นแล้ว</option>
              </select>
            </div>

            <div>
              <label for="peaWtExportYearSelect" class="block text-xs font-bold text-slate-700 mb-1">เลือกปี พ.ศ.</label>
              <select id="peaWtExportYearSelect" class="pwt-input font-semibold"></select>
            </div>

            <div id="peaWtExportCountPreview" class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900"></div>

            <div>
              <label for="peaWtExportPasscodeInput" class="block text-xs font-bold text-slate-700 mb-1">
                🔑 รหัสยืนยันการส่งออก Excel <span class="text-rose-600">*</span>
              </label>
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  id="peaWtExportPasscodeInput"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  placeholder="กรอกรหัสยืนยันเพื่อส่งออกไฟล์..."
                  class="pwt-input pwt-masked-passcode flex-1"
                />
                <button
                  type="button"
                  id="peaWtToggleExportPassBtn"
                  aria-label="แสดงหรือซ่อนรหัสยืนยันการส่งออก"
                  class="px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 shrink-0"
                >👁️ แสดง</button>
              </div>
            </div>

            <div id="peaWtExportErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"></div>

            <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" id="peaWtCancelExportBtn" class="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50">
                ยกเลิก
              </button>
              <button type="submit" id="peaWtConfirmExportBtn" class="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow">
                📊 ดาวน์โหลดไฟล์ Excel
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- MODAL 5: ระบบล้างข้อมูลรายปี (ป้องกันด้วยรหัสยืนยัน + เฉพาะกลุ่ม กฟส. ปัจจุบัน) -->
      <div id="peaWtAnnualResetModal" class="pwt-modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="peaWtAnnualResetTitle">
        <div class="pwt-modal-panel" style="max-width:29rem;">
          <div style="background:linear-gradient(90deg,#9f1239,#be123c);" class="px-5 py-3.5 text-white flex items-center justify-between">
            <div>
              <span id="peaWtAnnualResetBranchBadge" class="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-300 text-slate-950">กฟส.</span>
              <h3 id="peaWtAnnualResetTitle" class="text-base font-extrabold mt-1">🧹 ระบบล้างข้อมูลใบงานรายปี</h3>
            </div>
            <button type="button" id="peaWtCloseAnnualResetBtn" aria-label="ปิดหน้าต่างล้างข้อมูลรายปี" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-lg font-bold">✕</button>
          </div>

          <form id="peaWtAnnualResetForm" class="p-5 space-y-3.5 overflow-y-auto" novalidate>
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
              <b>ขอบเขตความปลอดภัย:</b> ระบบจะล้างข้อมูลเฉพาะใบงานภายในกลุ่ม <b id="peaWtAnnualResetBranchText"></b> เท่านั้น (ไม่กระทบข้อมูลของ กฟส. อื่น) และซิงค์สถานะการล้างขึ้นคลาวด์อัตโนมัติ
            </div>

            <div>
              <label for="peaWtAnnualResetYearSelect" class="block text-xs font-bold text-slate-700 mb-1">เลือกปี พ.ศ. ที่ต้องการล้างข้อมูล</label>
              <select id="peaWtAnnualResetYearSelect" class="pwt-input font-bold"></select>
            </div>

            <div id="peaWtAnnualResetCountPreview" class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-900"></div>

            <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input type="checkbox" id="peaWtAnnualResetAutoExportChk" checked class="mt-0.5 rounded border-slate-300" />
              <span class="text-xs font-semibold text-slate-700">
                ส่งออกไฟล์ Excel สำรองข้อมูลอัตโนมัติก่อนดำเนินการล้างข้อมูล
              </span>
            </label>

            <div>
              <label for="peaWtAnnualResetPasscodeInput" class="block text-xs font-bold text-slate-700 mb-1">
                🔑 รหัสยืนยันการล้างข้อมูลรายปี <span class="text-rose-600">*</span>
              </label>
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  id="peaWtAnnualResetPasscodeInput"
                  autocomplete="off"
                  autocapitalize="off"
                  autocorrect="off"
                  spellcheck="false"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  placeholder="กรอกรหัสยืนยันเพื่อล้างข้อมูล..."
                  class="pwt-input pwt-masked-passcode flex-1"
                />
                <button
                  type="button"
                  id="peaWtToggleResetPassBtn"
                  aria-label="แสดงหรือซ่อนรหัสยืนยันการล้างข้อมูล"
                  class="px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 shrink-0"
                >👁️ แสดง</button>
              </div>
            </div>

            <div id="peaWtAnnualResetErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700"></div>

            <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" id="peaWtCancelAnnualResetBtn" class="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50">
                ยกเลิก
              </button>
              <button type="submit" id="peaWtConfirmAnnualResetBtn" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs shadow">
                🧹 ยืนยันล้างข้อมูลรายปี
              </button>
            </div>
          </form>
        </div>
      </div>

      <div id="peaWtInlineToast" role="status" aria-live="polite"></div>
    `;

    doc.body.appendChild(overlay);
    bindWorkspaceDomEvents(overlay);
    populateCreateStatusSelect('');
    syncCreateConditionalFields();
    return overlay;
  }

  // =========================================================================
  // 11. การจัดการฟอร์ม และ Event Handlers ภายในโมดูล
  // =========================================================================
  function populateCreateStatusSelect(typeKey, selectedVal) {
    const doc = root.document;
    const sel = doc?.getElementById('peaWtCreateStatus');
    if (!sel) return;
    const cfg = WORK_TYPES[typeKey] || null;
    if (!cfg) {
      sel.innerHTML = '<option value="">-- เลือกประเภทงานไฟฟ้าในข้อ 1 ก่อน --</option>';
      sel.value = '';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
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
    } else {
      sel.value = cfg.statuses[0];
    }
  }

  function syncCreateConditionalFields() {
    const doc = root.document;
    if (!doc) return;
    const typeKey = doc.getElementById('peaWtCreateType')?.value || '';
    const statusVal = doc.getElementById('peaWtCreateStatus')?.value || '';
    const cfg = WORK_TYPES[typeKey] || null;

    doc
      .getElementById('peaWtCreateAssigneeWrap')
      ?.classList.toggle('hidden', !(cfg && cfg.hasSingleAssignee));
    doc
      .getElementById('peaWtCreateScheduledWrap')
      ?.classList.toggle('hidden', !(cfg && statusVal === 'กำหนดปรับปรุงวันที่'));
    doc
      .getElementById('peaWtCreateSplicersWrap')
      ?.classList.toggle(
        'hidden',
        !(cfg && cfg.hasDualSplicersOnComplete && statusVal === cfg.finalStatus)
      );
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
    const typeSel = doc.getElementById('peaWtCreateType');
    if (typeSel) typeSel.value = '';
    state.createPhotoDataUrl = '';
    const img = doc.getElementById('peaWtCreatePhotoPreviewImg');
    if (img) img.src = '';
    doc.getElementById('peaWtCreatePhotoPreviewBox')?.classList.add('hidden');
    doc.getElementById('peaWtCreatePhotoEmptyBox')?.classList.remove('hidden');
    doc.getElementById('peaWtCreateErrorBox')?.classList.add('hidden');
    populateCreateStatusSelect('');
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

  function focusWithoutScroll(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus({ preventScroll: true });
    } catch (_e) {
      el.focus();
    }
  }

  function syncStickyHeaderScrollOffsetVar() {
    const doc = root.document;
    const overlay = doc?.getElementById('peaWorkTrackingOverlay');
    if (!overlay) return 0;
    const headerEl =
      doc.getElementById('peaWtStickyHeader') ||
      (typeof overlay.querySelector === 'function' ? overlay.querySelector('.pwt-header') : null);
    const headerRect =
      headerEl && typeof headerEl.getBoundingClientRect === 'function'
        ? headerEl.getBoundingClientRect()
        : null;
    const headerHeight =
      headerRect && Number(headerRect.height) > 0
        ? headerRect.height
        : Number(headerEl?.offsetHeight || 0);
    if (headerHeight > 0 && overlay.style && typeof overlay.style.setProperty === 'function') {
      overlay.style.setProperty('--pwt-sticky-header-offset', `${Math.ceil(headerHeight + 16)}px`);
    }
    return headerHeight;
  }

  function scrollOverlayElementBelowHeader(targetEl, ensureVisibleEl, opts) {
    if (!targetEl) return;
    const doc = root.document;
    const overlay = doc?.getElementById('peaWorkTrackingOverlay');
    const gap = Number(opts?.gap ?? 14);
    const behavior = opts?.behavior || 'smooth';
    const headerHeight = syncStickyHeaderScrollOffsetVar();

    if (
      overlay &&
      typeof overlay.scrollTo === 'function' &&
      typeof overlay.getBoundingClientRect === 'function' &&
      typeof targetEl.getBoundingClientRect === 'function'
    ) {
      const overlayRect = overlay.getBoundingClientRect();
      let anchorEl = targetEl;
      if (
        ensureVisibleEl &&
        typeof ensureVisibleEl.getBoundingClientRect === 'function' &&
        Number(overlayRect.height) > 0
      ) {
        const tRect = targetEl.getBoundingClientRect();
        const vRect = ensureVisibleEl.getBoundingClientRect();
        const spanNeeded = vRect.bottom - tRect.top;
        const availableViewportBelowHeader = overlayRect.height - headerHeight - gap - 12;
        if (availableViewportBelowHeader > 40 && spanNeeded > availableViewportBelowHeader) {
          anchorEl = ensureVisibleEl.parentElement || ensureVisibleEl;
        }
      }
      const anchorRect = anchorEl.getBoundingClientRect();
      const desiredTop = overlayRect.top + headerHeight + gap;
      const currentScrollTop = Number(overlay.scrollTop || 0);
      const nextScrollTop = Math.max(
        0,
        Math.round(currentScrollTop + (anchorRect.top - desiredTop))
      );
      overlay.scrollTo({ top: nextScrollTop, behavior });
      return;
    }

    targetEl.scrollIntoView?.({ behavior, block: 'start' });
  }

  function bindWorkspaceDomEvents(overlay) {
    const doc = root.document;

    overlay.querySelector('#peaWtBackCloseBtn')?.addEventListener('click', () => closeWorkspace());

    overlay.querySelector('#peaWtScrollCreateBtn')?.addEventListener('click', () => {
      resetCreateForm();
      const formSec = doc.getElementById('peaWtCreateFormSection');
      const typeSel = doc.getElementById('peaWtCreateType');
      scrollOverlayElementBelowHeader(formSec || typeSel, typeSel, { gap: 14, behavior: 'smooth' });
      focusWithoutScroll(typeSel);
      safeSetTimeout(() => focusWithoutScroll(doc.getElementById('peaWtCreateType')), 300);
    });

    overlay.querySelector('#peaWtSyncCloudBtn')?.addEventListener('click', async () => {
      await flushPendingWorkTrackingShards();
      await pullLatestWorkOrdersFromCloud(true);
      renderAll();
      notify(`ซิงค์ข้อมูลใบงาน ${getActiveBranch()} ล่าสุดเรียบร้อยแล้ว`);
    });

    overlay.querySelector('#peaWtExportExcelBtn')?.addEventListener('click', () => {
      openExportExcelModal();
    });

    overlay.querySelector('#peaWtAnnualResetBtn')?.addEventListener('click', () => {
      openAnnualResetModal();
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
      if (ev.target.value) {
        doc.getElementById('peaWtCreateErrorBox')?.classList.add('hidden');
      }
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
          const fieldFocusIdMap = {
            type: 'peaWtCreateType',
            location: 'peaWtCreateLocation',
            assignee: 'peaWtCreateAssignee',
            scheduledDate: 'peaWtCreateScheduledDate',
            splicer1: 'peaWtCreateSplicer1',
            splicer2: 'peaWtCreateSplicer2',
            photo: 'peaWtCreateCameraBtn'
          };
          const focusTargetId = fieldFocusIdMap[res.field];
          if (focusTargetId) {
            const focusEl = doc.getElementById(focusTargetId);
            const scrollAnchor =
              res.field === 'type'
                ? doc.getElementById('peaWtCreateFormSection') || focusEl
                : focusEl?.parentElement || focusEl;
            scrollOverlayElementBelowHeader(scrollAnchor, focusEl, { gap: 16, behavior: 'smooth' });
            focusWithoutScroll(focusEl);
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

    // Export Excel Modal Events
    overlay.querySelector('#peaWtCloseExportModalBtn')?.addEventListener('click', closeExportExcelModal);
    overlay.querySelector('#peaWtCancelExportBtn')?.addEventListener('click', closeExportExcelModal);
    overlay.querySelector('#peaWtExportExcelModal')?.addEventListener('click', (ev) => {
      if (ev.target.id === 'peaWtExportExcelModal') closeExportExcelModal();
    });
    overlay.querySelector('#peaWtExportScopeSelect')?.addEventListener('change', syncExportExcelCountPreview);
    overlay.querySelector('#peaWtExportYearSelect')?.addEventListener('change', syncExportExcelCountPreview);
    overlay.querySelector('#peaWtToggleExportPassBtn')?.addEventListener('click', () => {
      const inp = doc.getElementById('peaWtExportPasscodeInput');
      const btn = doc.getElementById('peaWtToggleExportPassBtn');
      if (!inp || !btn) return;
      const show = inp.classList.contains('pwt-masked-passcode');
      inp.classList.toggle('pwt-masked-passcode', !show);
      btn.textContent = show ? '🙈 ซ่อน' : '👁️ แสดง';
    });
    overlay.querySelector('#peaWtExportExcelForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errBox = doc.getElementById('peaWtExportErrorBox');
      if (errBox) errBox.classList.add('hidden');
      const passcode = doc.getElementById('peaWtExportPasscodeInput')?.value || '';
      const scope = doc.getElementById('peaWtExportScopeSelect')?.value || 'all';
      const yearBe = doc.getElementById('peaWtExportYearSelect')?.value || 'all';
      const btn = doc.getElementById('peaWtConfirmExportBtn');
      if (btn) btn.disabled = true;
      try {
        const res = await exportBranchWorkOrdersToExcel({
          passcode,
          scope,
          yearBe,
          branch: getActiveBranch()
        });
        if (!res.ok) {
          if (errBox) {
            errBox.textContent = '⚠️ ' + res.message;
            errBox.classList.remove('hidden');
          }
          notify(res.message, 'error');
          return;
        }
        closeExportExcelModal();
        notify(`ส่งออกไฟล์ ${res.filename} (${res.exportedCount} ใบงาน) เรียบร้อยแล้ว`);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Annual Reset Modal Events
    overlay.querySelector('#peaWtCloseAnnualResetBtn')?.addEventListener('click', closeAnnualResetModal);
    overlay.querySelector('#peaWtCancelAnnualResetBtn')?.addEventListener('click', closeAnnualResetModal);
    overlay.querySelector('#peaWtAnnualResetModal')?.addEventListener('click', (ev) => {
      if (ev.target.id === 'peaWtAnnualResetModal') closeAnnualResetModal();
    });
    overlay.querySelector('#peaWtAnnualResetYearSelect')?.addEventListener('change', syncAnnualResetCountPreview);
    overlay.querySelector('#peaWtToggleResetPassBtn')?.addEventListener('click', () => {
      const inp = doc.getElementById('peaWtAnnualResetPasscodeInput');
      const btn = doc.getElementById('peaWtToggleResetPassBtn');
      if (!inp || !btn) return;
      const show = inp.classList.contains('pwt-masked-passcode');
      inp.classList.toggle('pwt-masked-passcode', !show);
      btn.textContent = show ? '🙈 ซ่อน' : '👁️ แสดง';
    });
    overlay.querySelector('#peaWtAnnualResetForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errBox = doc.getElementById('peaWtAnnualResetErrorBox');
      if (errBox) errBox.classList.add('hidden');
      const passcode = doc.getElementById('peaWtAnnualResetPasscodeInput')?.value || '';
      const yearBe = doc.getElementById('peaWtAnnualResetYearSelect')?.value || 'all';
      const autoExport = Boolean(doc.getElementById('peaWtAnnualResetAutoExportChk')?.checked);
      const btn = doc.getElementById('peaWtConfirmAnnualResetBtn');
      if (btn) btn.disabled = true;
      try {
        const res = await performAnnualResetBranchWorkOrders({
          passcode,
          yearBe,
          autoExport,
          branch: getActiveBranch()
        });
        if (!res.ok) {
          if (errBox) {
            errBox.textContent = '⚠️ ' + res.message;
            errBox.classList.remove('hidden');
          }
          notify(res.message, 'error');
          return;
        }
        closeAnnualResetModal();
        renderAll();
        const yrText = yearBe === 'all' ? 'ทุกปี' : `ปี พ.ศ. ${yearBe}`;
        notify(
          `🧹 ล้างข้อมูลใบงาน ${res.branch} (${yrText}) จำนวน ${res.clearedCount} งาน เรียบร้อยแล้ว`
        );
      } finally {
        if (btn) btn.disabled = false;
      }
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

  function syncExportExcelCountPreview() {
    const doc = root.document;
    if (!doc) return;
    const activeBranch = getActiveBranch();
    const scope = doc.getElementById('peaWtExportScopeSelect')?.value || 'all';
    const yearBe = doc.getElementById('peaWtExportYearSelect')?.value || 'all';
    const matched = filterBranchJobsByScopeAndYear(getBranchWorkOrders(activeBranch), scope, yearBe);
    const activeCnt = matched.filter((j) => !isJobCompleted(j)).length;
    const compCnt = matched.length - activeCnt;
    const preview = doc.getElementById('peaWtExportCountPreview');
    if (preview) {
      preview.textContent = `พร้อมส่งออกข้อมูลกลุ่ม ${activeBranch}: รวม ${matched.length} ใบงาน (กำลังดำเนินการ ${activeCnt} • เสร็จสิ้น ${compCnt})`;
    }
  }

  function openExportExcelModal() {
    const doc = root.document;
    if (!doc) return;
    const activeBranch = getActiveBranch();
    const badge = doc.getElementById('peaWtExportBranchBadge');
    if (badge) badge.textContent = `สังกัด ${activeBranch}`;

    const years = collectAvailableBuddhistYearsForBranch(activeBranch);
    const yearSel = doc.getElementById('peaWtExportYearSelect');
    if (yearSel) {
      yearSel.innerHTML =
        `<option value="all">📅 ทุกปี พ.ศ. รวมทั้งหมด</option>` +
        years.map((y) => `<option value="${escapeHtml(y)}">📅 เฉพาะปี พ.ศ. ${escapeHtml(y)}</option>`).join('');
      yearSel.value = 'all';
    }
    const scopeSel = doc.getElementById('peaWtExportScopeSelect');
    if (scopeSel) scopeSel.value = 'all';

    const passInp = doc.getElementById('peaWtExportPasscodeInput');
    if (passInp) {
      passInp.value = '';
      passInp.type = 'text';
      passInp.classList?.add?.('pwt-masked-passcode');
    }
    const toggleBtn = doc.getElementById('peaWtToggleExportPassBtn');
    if (toggleBtn) toggleBtn.textContent = '👁️ แสดง';
    doc.getElementById('peaWtExportErrorBox')?.classList.add('hidden');

    syncExportExcelCountPreview();
    doc.getElementById('peaWtExportExcelModal')?.classList.remove('hidden');
    safeSetTimeout(() => passInp?.focus?.(), 60);
  }

  function closeExportExcelModal() {
    const doc = root.document;
    if (!doc) return;
    const passInp = doc.getElementById('peaWtExportPasscodeInput');
    if (passInp) passInp.value = '';
    doc.getElementById('peaWtExportErrorBox')?.classList.add('hidden');
    doc.getElementById('peaWtExportExcelModal')?.classList.add('hidden');
  }

  function syncAnnualResetCountPreview() {
    const doc = root.document;
    if (!doc) return;
    const activeBranch = getActiveBranch();
    const yearBe = doc.getElementById('peaWtAnnualResetYearSelect')?.value || 'all';
    const matched = filterBranchJobsByScopeAndYear(getBranchWorkOrders(activeBranch), 'all', yearBe);
    const activeCnt = matched.filter((j) => !isJobCompleted(j)).length;
    const compCnt = matched.length - activeCnt;
    const preview = doc.getElementById('peaWtAnnualResetCountPreview');
    if (preview) {
      const yrLabel = yearBe === 'all' ? 'ทุกปี พ.ศ.' : `ปี พ.ศ. ${yearBe}`;
      preview.textContent = `รายการที่จะถูกล้างใน ${activeBranch} (${yrLabel}): รวม ${matched.length} ใบงาน (กำลังดำเนินการ ${activeCnt} • เสร็จสิ้น ${compCnt})`;
    }
  }

  function openAnnualResetModal() {
    if (isViewerReadOnly()) {
      notify('บัญชีผู้ชม (Viewer) ไม่สามารถล้างข้อมูลรายปีได้', 'error');
      return;
    }
    const doc = root.document;
    if (!doc) return;
    const activeBranch = getActiveBranch();
    const badge = doc.getElementById('peaWtAnnualResetBranchBadge');
    if (badge) badge.textContent = `สังกัด ${activeBranch}`;
    const brTxt = doc.getElementById('peaWtAnnualResetBranchText');
    if (brTxt) brTxt.textContent = activeBranch;

    const branchJobs = getBranchWorkOrders(activeBranch);
    const years = collectAvailableBuddhistYearsForBranch(activeBranch);
    const yearSel = doc.getElementById('peaWtAnnualResetYearSelect');
    if (yearSel) {
      const yearOpts = years
        .map((y) => {
          const cnt = branchJobs.filter((j) => getJobBuddhistEraYear(j) === y).length;
          return `<option value="${escapeHtml(y)}">🗓️ ล้างข้อมูลเฉพาะปี พ.ศ. ${escapeHtml(y)} (${cnt} งาน)</option>`;
        })
        .join('');
      yearSel.innerHTML =
        yearOpts +
        `<option value="all">🧹 ล้างข้อมูลทั้งหมดทุกปีของ ${escapeHtml(activeBranch)} (${branchJobs.length} งาน)</option>`;
      yearSel.value = years[0] || 'all';
    }

    const autoChk = doc.getElementById('peaWtAnnualResetAutoExportChk');
    if (autoChk) autoChk.checked = true;

    const passInp = doc.getElementById('peaWtAnnualResetPasscodeInput');
    if (passInp) {
      passInp.value = '';
      passInp.type = 'text';
      passInp.classList?.add?.('pwt-masked-passcode');
    }
    const toggleBtn = doc.getElementById('peaWtToggleResetPassBtn');
    if (toggleBtn) toggleBtn.textContent = '👁️ แสดง';
    doc.getElementById('peaWtAnnualResetErrorBox')?.classList.add('hidden');

    syncAnnualResetCountPreview();
    doc.getElementById('peaWtAnnualResetModal')?.classList.remove('hidden');
    safeSetTimeout(() => passInp?.focus?.(), 60);
  }

  function closeAnnualResetModal() {
    const doc = root.document;
    if (!doc) return;
    const passInp = doc.getElementById('peaWtAnnualResetPasscodeInput');
    if (passInp) passInp.value = '';
    doc.getElementById('peaWtAnnualResetErrorBox')?.classList.add('hidden');
    doc.getElementById('peaWtAnnualResetModal')?.classList.add('hidden');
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
    doc.getElementById('peaWtAnnualResetBtn')?.classList.toggle('hidden', viewerReadOnly);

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
      <div class="mt-3 pt-2.5 border-t border-slate-100 min-w-0">
        <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 mb-1.5">
          <span class="font-semibold">ความคืบหน้าขั้นตอน (${currentIndex + 1}/${cfg.statuses.length})</span>
          <span class="font-bold text-slate-800 break-words">${escapeHtml(job.status)}</span>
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
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] max-w-full break-words ${cls}">
                  <span class="shrink-0">${idx < currentIndex ? '✓' : idx + 1 + '.'}</span>
                  <span class="break-words">${escapeHtml(step)}</span>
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
    installLoginOverlayObserverOnce();
    enforceLoginOverlaySafety();
    if (isHostLoginBlocking()) {
      return false;
    }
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
    ['mainAppContent', 'techMainApp'].forEach((bgId) => {
      const el = root.document?.getElementById?.(bgId);
      if (el && el.style) el.style.visibility = 'hidden';
    });
    ['loginScreen', 'techLoginScreen'].forEach((loginId) => {
      const el = root.document?.getElementById?.(loginId);
      if (el && el.style) el.style.visibility = '';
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
    closeExportExcelModal();
    closeAnnualResetModal();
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
    RESET_META_STORAGE_KEY,
    CLOUD_SHARD_PREFIX,
    normalizeBranchName,
    getUserOwnBranch,
    getActiveBranch,
    setAdminActiveBranch,
    isJobCompleted,
    isHostLoginBlocking,
    generateNextWorkOrderCode,
    getBranchAnnualResetMeta,
    compactBranchRecordsForCloudQuota,
    validateWorkOrderInput,
    createWorkOrderRecord,
    updateWorkOrderRecord,
    deleteWorkOrderRecord,
    getBranchWorkOrders,
    filterWorkOrders,
    verifyWorkTrackingPasscode,
    getJobBuddhistEraYear,
    buildWorkOrdersExcelSheetsData,
    exportBranchWorkOrdersToExcel,
    performAnnualResetBranchWorkOrders,
    mergeWorkTrackingRecords,
    ingestWorkOrdersFromTechLocMap,
    pushBranchWorkOrdersShardToCloud,
    pullLatestWorkOrdersFromCloud,
    flushPendingWorkTrackingShards,
    applyGlobalSearchQuery,
    openEditModal,
    openExportExcelModal,
    openAnnualResetModal,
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
