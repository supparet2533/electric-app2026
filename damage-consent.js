(function (root) {
  'use strict';

  const MAX_PHOTOS = 6;
  const PHOTOS_PER_A4_PAGE = 2;
  const LEGAL_FONT_PT = 15.5;
  const LEGAL_FONT_PX = 20.67;
  const SIGNATURE_BLUE_HEX = '#1346a8';
  const SIGNATURE_BLUE_RGB = { r: 19, g: 70, b: 168 };

  const META_STORAGE_KEY = 'elec_damage_consents_meta_v1';
  const DRAFT_STORAGE_KEY = 'elec_damage_consent_draft_v1';
  const WITNESS_DEFAULT_KEY = 'elec_damage_consent_default_witness_v1';
  const OFFICE_PROFILES_STORAGE_KEY = 'elec_damage_consent_office_profiles_v1';
  const PHOTO_FALLBACK_STORAGE_KEY = 'elec_damage_consents_photos_fb_v1';
  const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
  const CLOUD_SHARD_PREFIX = '__SYSTEM_DAMAGE_CONSENT__';
  const PENDING_CLOUD_SYNC_KEY = 'elec_pending_sync_damage_consents_v1';
  const CASE_WATERMARK_PREF_KEY = 'elec_damage_consent_case_wm_v1';
  const MEDIA_IDB_NAME = 'pea_damage_consents_media_v1';
  const MEDIA_IDB_STORE = 'consent_photos';
  const DRAFT_MEDIA_ID = '__active_consent_draft__';

  const FALLBACK_CLOUD_API_URL =
    (root && root.PEA_FALLBACK_CLOUD_API_URL) ||
    'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';

  const THAI_FULL_MONTHS = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];

  const THAI_SHORT_MONTHS = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];

  const ACTOR_ROLE_PRESETS = [
    'ผู้ขับขี่',
    'เจ้าของรถ',
    'ผู้ครอบครอง',
    'นายจ้าง',
    'ผู้รับมอบอำนาจจากผู้ขับขี่',
    'ผู้รับมอบอำนาจจากเจ้าของหรือผู้ครอบครอง'
  ];

  const DEFAULT_BUENG_HEADER = {
    officeHeaderTitle: 'การไฟฟ้าส่วนภูมิภาคสาขาบึง',
    officeAddressLine: '๒๘๕/๒  หมู่ที่ ๗  ตำบลบึง  อำเภอศรีราชา  ชลบุรี  ๒๐๒๓๐',
    officePhoneFaxLine: 'โทรศัพท์ : ๐ ๓๘๙๓ ๘๔๘๒  Fax : ๐ ๓๘๙๓ ๘๔๘๒',
    officeWebsiteLine: 'http://www.pea.co.th'
  };

  const BUILTIN_OFFICE_GROUP_SUGGESTIONS = [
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

  // Exact Purple PEA Emblem SVG Fallback from "ใบรายงานเหตุการณ์"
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

  const SIGNER_SLOTS = [
    { key: 'signer1', sigField: 'signer1Sig', nameField: 'signer1Name', roleField: 'signer1Role', label: 'ผู้ยินยอมชดใช้ค่าเสียหาย (คนที่ 1)', docTitle: 'ผู้ยินยอมชดใช้ค่าเสียหาย', hasRole: true },
    { key: 'signer2', sigField: 'signer2Sig', nameField: 'signer2Name', roleField: 'signer2Role', label: 'ผู้ยินยอมชดใช้ค่าเสียหาย (คนที่ 2 / ถ้ามี)', docTitle: 'ผู้ยินยอมชดใช้ค่าเสียหาย', hasRole: true },
    { key: 'witness1', sigField: 'witness1Sig', nameField: 'witness1Name', roleField: '', label: 'พยาน (คนที่ 1)', docTitle: 'พยาน', hasRole: false },
    { key: 'witness2', sigField: 'witness2Sig', nameField: 'witness2Name', roleField: '', label: 'พยาน (คนที่ 2)', docTitle: 'พยาน', hasRole: false }
  ];

  const ramPhotoCache = new Map();
  const driveUploadBlockedBranches = new Set();
  let mediaDbPromise = null;
  let cachedLogoDataUrl = '';
  let logoWarmPromise = null;
  let previewResizeObservers = [];
  let draftSaveTimer = null;
  let replacePhotoIndexTarget = -1;
  let pendingConfirmAction = null;
  let realtimeHooksInstalled = false;
  let isCloudPullInFlight = false;
  let lastCloudPullAtMs = 0;
  let lastCloudSyncPromise = Promise.resolve(true);
  let activeSavePromise = null;
  let activeGpsPromise = null;
  let dcBroadcastChannel = null;

  let activeModalSigSlotKey = 'signer1';
  let modalSigStrokes = [];
  let modalSigBaseDataUrl = '';

  try {
    if (typeof root.BroadcastChannel === 'function') {
      dcBroadcastChannel = new root.BroadcastChannel('pea_damage_consent_channel_v1');
    }
  } catch (_e) {
    dcBroadcastChannel = null;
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

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toThaiDigits(str) {
    const digits = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
    return String(str ?? '').replace(/[0-9]/g, (d) => digits[Number(d)] || d);
  }

  function toArabicDigits(str) {
    const map = { '๐': '0', '๑': '1', '๒': '2', '๓': '3', '๔': '4', '๕': '5', '๖': '6', '๗': '7', '๘': '8', '๙': '9' };
    return String(str ?? '').replace(/[๐-๙]/g, (ch) => map[ch] || ch);
  }

  function parseNumericAmount(rawVal) {
    const clean = toArabicDigits(String(rawVal ?? '')).replace(/[,\s฿บาท]/g, '').trim();
    if (!clean) return null;
    if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
    const num = Number(clean);
    if (!Number.isFinite(num) || num < 0 || num > 999999999999) return null;
    return num;
  }

  function formatAmountNumberDisplay(rawVal) {
    const num = parseNumericAmount(rawVal);
    if (num === null) return String(rawVal ?? '').trim();
    const hasFraction = Math.round((num % 1) * 100) > 0;
    return num.toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function convertIntegerDigitsToThaiWords(intStr) {
    const clean = String(intStr || '').replace(/^0+/, '');
    if (!clean) return 'ศูนย์';
    const digitWords = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const posWords = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

    const convertUnderMillion = (chunk) => {
      const s = chunk.replace(/^0+/, '');
      if (!s) return '';
      let out = '';
      const len = s.length;
      for (let i = 0; i < len; i++) {
        const d = Number(s[i]);
        if (d === 0) continue;
        const pos = len - 1 - i;
        if (pos === 1 && d === 1) {
          out += 'สิบ';
        } else if (pos === 1 && d === 2) {
          out += 'ยี่สิบ';
        } else if (pos === 0 && d === 1 && len > 1) {
          out += 'เอ็ด';
        } else {
          out += digitWords[d] + posWords[pos];
        }
      }
      return out;
    };

    const groups = [];
    let rem = clean;
    while (rem.length > 0) {
      groups.unshift(rem.slice(-6));
      rem = rem.slice(0, -6);
    }
    const parts = [];
    for (let g = 0; g < groups.length; g++) {
      const w = convertUnderMillion(groups[g]);
      const isLast = g === groups.length - 1;
      if (w) {
        parts.push(w + (isLast ? '' : 'ล้าน'));
      } else if (!isLast && parts.length > 0) {
        parts.push('ล้าน');
      }
    }
    return parts.join('');
  }

  function numberToThaiBahtWords(rawVal) {
    const num = parseNumericAmount(rawVal);
    if (num === null) return '';
    const fixed = num.toFixed(2);
    const [bahtPart, satangPart] = fixed.split('.');
    const bahtNum = Number(bahtPart);
    const satangNum = Number(satangPart);
    if (bahtNum === 0 && satangNum === 0) return 'ศูนย์บาทถ้วน';
    let out = '';
    if (bahtNum > 0) {
      out += convertIntegerDigitsToThaiWords(bahtPart) + 'บาท';
    }
    if (satangNum === 0) {
      out += 'ถ้วน';
    } else {
      out += convertIntegerDigitsToThaiWords(satangPart) + 'สตางค์';
    }
    return out;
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

  function readSavedOfficeProfilesMap() {
    try {
      const raw = rawStorageGet(OFFICE_PROFILES_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function saveOfficeProfileForGroup(groupKey, formLike) {
    try {
      const cleanKey = String(groupKey || '').trim();
      if (!cleanKey || cleanKey === '__CUSTOM__') return;
      const map = readSavedOfficeProfilesMap();
      map[cleanKey] = {
        officeHeaderTitle: String(formLike?.officeHeaderTitle || '').trim(),
        officeAddressLine: String(formLike?.officeAddressLine || '').trim(),
        officePhoneFaxLine: String(formLike?.officePhoneFaxLine || '').trim(),
        officeWebsiteLine: String(formLike?.officeWebsiteLine || 'http://www.pea.co.th').trim(),
        writtenAt: String(formLike?.writtenAt || '').trim()
      };
      rawStorageSet(OFFICE_PROFILES_STORAGE_KEY, JSON.stringify(map));
    } catch (_e) {}
  }

  function expandPeaShortGroupToFullTitle(clean) {
    if (clean === 'กฟส.บึง' || /^สาขาบึง$/.test(clean)) {
      return DEFAULT_BUENG_HEADER.officeHeaderTitle;
    }
    if (/^การไฟฟ้าส่วนภูมิภาค/.test(clean)) {
      return clean;
    }
    const m = clean.match(/^กฟ([ก-ฮ]{1,2})\.(.+)$/);
    if (m) {
      const code = m[1];
      const place = m[2].trim();
      if (code === 'ส') return `การไฟฟ้าส่วนภูมิภาคสาขา${place}`;
      if (code === 'ย') return `การไฟฟ้าส่วนภูมิภาคสาขาย่อย${place}`;
      if (code === 'จ') return `การไฟฟ้าส่วนภูมิภาคจังหวัด${place}`;
      if (code === 'อ') return `การไฟฟ้าส่วนภูมิภาคอำเภอ${place}`;
      return `การไฟฟ้าส่วนภูมิภาค ${clean}`;
    }
    return `การไฟฟ้าส่วนภูมิภาค ${clean}`;
  }

  function buildPureDefaultOfficeHeaderForBranch(branchName) {
    const clean = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    if (clean === 'กฟส.บึง' || clean === 'บึง' || clean === 'สาขาบึง') {
      return {
        officeHeaderTitle: DEFAULT_BUENG_HEADER.officeHeaderTitle,
        officeAddressLine: DEFAULT_BUENG_HEADER.officeAddressLine,
        officePhoneFaxLine: DEFAULT_BUENG_HEADER.officePhoneFaxLine,
        officeWebsiteLine: DEFAULT_BUENG_HEADER.officeWebsiteLine,
        writtenAt: DEFAULT_BUENG_HEADER.officeHeaderTitle
      };
    }
    const fullTitle = expandPeaShortGroupToFullTitle(clean);
    return {
      officeHeaderTitle: fullTitle,
      officeAddressLine: '',
      officePhoneFaxLine: '',
      officeWebsiteLine: 'http://www.pea.co.th',
      writtenAt: fullTitle
    };
  }

  function buildDefaultOfficeHeaderForBranch(branchName) {
    const clean = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    const base = buildPureDefaultOfficeHeaderForBranch(clean);
    const saved = readSavedOfficeProfilesMap()[clean];
    if (saved && typeof saved === 'object') {
      const title = String(saved.officeHeaderTitle || base.officeHeaderTitle).trim() || base.officeHeaderTitle;
      return {
        officeHeaderTitle: title,
        officeAddressLine: saved.officeAddressLine !== undefined ? String(saved.officeAddressLine).trim() : base.officeAddressLine,
        officePhoneFaxLine: saved.officePhoneFaxLine !== undefined ? String(saved.officePhoneFaxLine).trim() : base.officePhoneFaxLine,
        officeWebsiteLine: saved.officeWebsiteLine !== undefined ? String(saved.officeWebsiteLine).trim() : base.officeWebsiteLine,
        writtenAt: String(saved.writtenAt || title).trim() || title
      };
    }
    return base;
  }

  function collectAvailableOfficeGroups() {
    const seen = new Set();
    const addGrp = (g) => {
      const n = normalizeOfficeBranchName(g);
      if (n && !/^__SYSTEM_/i.test(n)) seen.add(n);
    };
    addGrp(getActiveOfficeBranch());
    if (state?.form?.ownerGroup) addGrp(state.form.ownerGroup);
    if (state?.form?.officeGroupPreset && state.form.officeGroupPreset !== '__CUSTOM__') {
      addGrp(state.form.officeGroupPreset);
    }
    try {
      if (root.PeaCore && typeof root.PeaCore.getValidSystemGroupsSet === 'function') {
        const setObj = root.PeaCore.getValidSystemGroupsSet();
        if (setObj && typeof setObj.forEach === 'function') {
          setObj.forEach((g) => addGrp(g));
        }
      }
    } catch (_e) {}
    try {
      const accRaw = rawStorageGet('elec_user_accounts');
      const accs = accRaw ? JSON.parse(accRaw) : [];
      if (Array.isArray(accs)) accs.forEach((a) => addGrp(a?.group));
    } catch (_e) {}
    try {
      const savedMap = readSavedOfficeProfilesMap();
      Object.keys(savedMap).forEach((k) => addGrp(k));
    } catch (_e) {}
    BUILTIN_OFFICE_GROUP_SUGGESTIONS.forEach((g) => addGrp(g));
    return Array.from(seen);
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

  function normalizeSignatureDataUrl(rawSig) {
    const s = String(rawSig || '').trim();
    if (!s) return '';
    if (!/^data:image\/(?:png|webp|jpeg|jpg|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
      return '';
    }
    const clean = s.replace(/\s+/g, '');
    return clean.length <= 160000 ? clean : '';
  }

  function readRememberedWitness() {
    try {
      const raw = root.localStorage?.getItem(WITNESS_DEFAULT_KEY);
      if (!raw) return { witness1Name: '', witness1Sig: '', witness2Name: '', witness2Sig: '', remember: true };
      const parsed = JSON.parse(raw);
      const remember = parsed?.remember !== false;
      return {
        witness1Name: String(parsed?.witness1Name || '').trim(),
        witness1Sig: remember ? normalizeSignatureDataUrl(parsed?.witness1Sig) : '',
        witness2Name: String(parsed?.witness2Name || '').trim(),
        witness2Sig: remember ? normalizeSignatureDataUrl(parsed?.witness2Sig) : '',
        remember
      };
    } catch (_e) {
      return { witness1Name: '', witness1Sig: '', witness2Name: '', witness2Sig: '', remember: true };
    }
  }

  function writeRememberedWitness(formObj, rememberFlag) {
    try {
      const remember = rememberFlag !== false;
      const payload = {
        witness1Name: String(formObj?.witness1Name || '').trim(),
        witness1Sig: remember ? normalizeSignatureDataUrl(formObj?.witness1Sig) : '',
        witness2Name: String(formObj?.witness2Name || '').trim(),
        witness2Sig: remember ? normalizeSignatureDataUrl(formObj?.witness2Sig) : '',
        remember
      };
      rawStorageSet(WITNESS_DEFAULT_KEY, JSON.stringify(payload));
    } catch (_e) {}
  }

  function getTodayThaiParts(dateInput) {
    const d = dateInput instanceof Date && !isNaN(dateInput.getTime()) ? dateInput : new Date();
    return {
      day: String(d.getDate()),
      month: THAI_FULL_MONTHS[d.getMonth()] || 'มกราคม',
      year: String(d.getFullYear() + 543)
    };
  }

  function createDefaultFormState(branchOverride) {
    const branch = normalizeOfficeBranchName(branchOverride) || getActiveOfficeBranch();
    const hdr = buildDefaultOfficeHeaderForBranch(branch);
    const today = getTodayThaiParts(new Date());
    const remWitness = readRememberedWitness();
    const curUser = getCurrentUsernameDisplay();
      return {
      ownerGroup: branch,
      officeGroupPreset: branch,
      officeHeaderTitle: hdr.officeHeaderTitle,
      officeAddressLine: hdr.officeAddressLine,
      officePhoneFaxLine: hdr.officePhoneFaxLine,
      officeWebsiteLine: hdr.officeWebsiteLine,
      writtenAt: hdr.writtenAt || hdr.officeHeaderTitle,
      docDay: today.day,
      docMonth: today.month,
      docYear: today.year,
      fullName: '',
      houseNo: '',
      moo: '',
      road: '',
      soi: '',
      tambon: '',
      amphoe: '',
      province: '',
      citizenId: '',
      actorRole: 'ผู้ขับขี่',
      vehicleBrand: '',
      vehiclePlate: '',
      incidentActionDesc: '',
      incidentLocation: '',
      incidentDateTime: '',
      damageSummaryResult: 'ทรัพย์สินของการไฟฟ้าส่วนภูมิภาคได้รับความเสียหาย',
      propertyDamageDesc: '',
      propertyDamageAmount: '',
      propertyDamageAmountText: '',
      compensationAmount: '',
      compensationAmountText: '',
      signer1Name: '',
      signer1Role: 'ผู้ขับขี่',
      signer1Sig: '',
      signer2Name: '',
      signer2Role: '',
      signer2Sig: '',
      witness1Name: remWitness.witness1Name || curUser || '',
      witness1Sig: remWitness.witness1Sig || '',
      witness2Name: remWitness.witness2Name || '',
      witness2Sig: remWitness.witness2Sig || '',
      claimStatus: 'pending_estimate',
      claimRefNote: '',
      pdpaEvidencePurgedAt: '',
      useThaiNumeralsOnDoc: false
    };
  }

  function normalizeFormPayload(raw) {
    const base = createDefaultFormState(raw?.ownerGroup);
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = { ...base };
    const textKeys = [
      'ownerGroup', 'officeGroupPreset', 'officeHeaderTitle', 'officeAddressLine', 'officePhoneFaxLine', 'officeWebsiteLine',
      'writtenAt', 'docDay', 'docMonth', 'docYear',
      'fullName', 'houseNo', 'moo', 'road', 'soi', 'tambon', 'amphoe', 'province',
      'citizenId', 'actorRole', 'vehicleBrand', 'vehiclePlate',
      'incidentActionDesc', 'incidentLocation', 'incidentDateTime', 'damageSummaryResult',
      'propertyDamageDesc', 'propertyDamageAmount', 'propertyDamageAmountText',
      'compensationAmount', 'compensationAmountText',
      'signer1Name', 'signer1Role', 'signer2Name', 'signer2Role',
      'witness1Name', 'witness2Name', 'claimStatus', 'claimRefNote', 'pdpaEvidencePurgedAt'
    ];
    textKeys.forEach((k) => {
      if (src[k] !== undefined && src[k] !== null) {
        out[k] = String(src[k]).trim();
      }
    });
    out.ownerGroup = normalizeOfficeBranchName(out.ownerGroup) || getActiveOfficeBranch();
    if (!out.officeHeaderTitle) {
      const hdr = buildDefaultOfficeHeaderForBranch(out.ownerGroup);
      out.officeHeaderTitle = hdr.officeHeaderTitle;
    }
    if (!out.officeGroupPreset) {
      out.officeGroupPreset = out.ownerGroup;
    }
    out.claimStatus = root.PeaFieldSuite?.normalizeClaimStatus
      ? root.PeaFieldSuite.normalizeClaimStatus(out.claimStatus)
      : (out.claimStatus || 'pending_estimate');
    out.signer1Sig = normalizeSignatureDataUrl(src.signer1Sig);
    out.signer2Sig = normalizeSignatureDataUrl(src.signer2Sig);
    out.witness1Sig = normalizeSignatureDataUrl(src.witness1Sig);
    out.witness2Sig = normalizeSignatureDataUrl(src.witness2Sig);
    out.useThaiNumeralsOnDoc = Boolean(src.useThaiNumeralsOnDoc);

    if (out.propertyDamageAmount && !out.propertyDamageAmountText) {
      const autoWords = numberToThaiBahtWords(out.propertyDamageAmount);
      if (autoWords) out.propertyDamageAmountText = autoWords;
    }
    if (out.compensationAmount && !out.compensationAmountText) {
      const autoCompWords = numberToThaiBahtWords(out.compensationAmount);
      if (autoCompWords) out.compensationAmountText = autoCompWords;
    }
    return out;
  }

  function normalizePhotoList(rawPhotos) {
    if (!Array.isArray(rawPhotos)) return [];
    const out = [];
    for (let i = 0; i < rawPhotos.length && out.length < MAX_PHOTOS; i++) {
      const p = rawPhotos[i];
      if (!p || typeof p !== 'object') continue;
      const dataUrl = typeof p.dataUrl === 'string' && /^data:image\//i.test(p.dataUrl.trim())
        ? p.dataUrl.trim()
        : '';
      const thumbDataUrl = typeof p.thumbDataUrl === 'string' && /^data:image\//i.test(p.thumbDataUrl.trim())
        ? p.thumbDataUrl.trim()
        : '';
      const driveFileId = String(p.driveFileId || '').trim();
      const effectiveDataUrl = dataUrl || thumbDataUrl;
      if (!effectiveDataUrl && !driveFileId) continue;
      out.push({
        id: String(p.id || `dcp_${Date.now()}_${i}`),
        dataUrl: effectiveDataUrl,
        thumbDataUrl,
        isThumbOnly: Boolean(p.isThumbOnly || (!dataUrl && thumbDataUrl && driveFileId)),
        driveFileId,
        caption: String(p.caption || '').trim().slice(0, 180)
      });
    }
    return out;
  }

  const state = {
    mountedRoots: new Set(),
    activeRootId: '',
    editingRecordId: '',
    editingSavedAt: '',
    editingBaseUpdatedAt: 0,
    officeHeaderExpanded: true,
    sourceJobPickerOpen: false,
    sourceJobSearch: '',
    incidentPickerOpen: false,
    materialPickerOpen: false,
    ocrPasteOpen: false,
    ocrPasteText: '',
    isScanningOcr: false,
    rememberWitness: readRememberedWitness().remember !== false,
    signer1AutoSync: true,
    historySearch: '',
    historyClaimFilter: 'all',
    showArchivedHistory: false,
    isBusyExporting: false,
    isSyncingCloud: false,
    form: createDefaultFormState(),
    photos: []
  };

  function notify(msg) {
    if (typeof root.showToast === 'function') {
      root.showToast(msg);
      return;
    }
    const doc = root.document;
    if (!doc?.body) return;
    let t = doc.getElementById('peaDcInlineToast');
    if (!t) {
      t = doc.createElement('div');
      t.id = 'peaDcInlineToast';
      t.style.cssText =
        'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 16px;border-radius:12px;font-size:12.5px;font-weight:700;z-index:2200;box-shadow:0 12px 28px rgba(15,23,42,0.35);transition:opacity 0.18s ease;';
      doc.body.appendChild(t);
    }
    t.textContent = String(msg || '');
    t.style.opacity = '1';
    safeClearTimeout(t.__hideTimer);
    t.__hideTimer = safeSetTimeout(() => {
      t.style.opacity = '0';
    }, 2800);
  }

  // ================= IndexedDB & Local Fallback Photo Persistence =================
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
            try { db.close(); } catch (_e) {}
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
      while (keys.length > 12) {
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
        if (normalized.length === 0) store.delete(cleanId);
        else store.put(normalized, cleanId);
      } catch (_e) {
        finish(false);
      }
    });

    if (!ok) writeFallbackPhotoEntry(cleanId, normalized);
    return true;
  }

  async function loadPhotosForRecord(recordId) {
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return [];
    if (ramPhotoCache.has(cleanId)) {
      return normalizePhotoList(ramPhotoCache.get(cleanId));
    }
    const db = await openMediaDb();
    if (db) {
      const fromDb = await new Promise((resolve) => {
        try {
          const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
          const req = tx.objectStore(MEDIA_IDB_STORE).get(cleanId);
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : null);
          req.onerror = () => resolve(null);
        } catch (_e) {
          resolve(null);
        }
      });
      if (Array.isArray(fromDb)) {
        const norm = normalizePhotoList(fromDb);
        ramPhotoCache.set(cleanId, norm);
        return norm;
      }
    }
    const fb = readFallbackPhotoMap();
    const normFb = normalizePhotoList(fb[cleanId] || []);
    if (normFb.length) ramPhotoCache.set(cleanId, normFb);
    return normFb;
  }

  // ================= Cloud API Helpers (Drive Photos + Shared Branch Shard) =================
  function dcFetchWithTimeout(url, opts, timeoutMs) {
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
      role: String(rawStorageGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase()
    };
  }

  async function postGasActionForBranch(payloadObj, branchOpt, timeoutMs) {
    const safeGrp = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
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
      const res = await dcFetchWithTimeout(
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

  function createCompactCloudThumbDataUrl(srcDataUrl) {
    const s = String(srcDataUrl || '').trim();
    if (!/^data:image\//i.test(s)) return Promise.resolve('');
    if (typeof root.Image !== 'function' || !root.document?.createElement) {
      return Promise.resolve(s.length <= 12000 ? s : '');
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
          const thumb = c.toDataURL('image/jpeg', 0.46);
          resolve(thumb && thumb.startsWith('data:image/') && thumb.length <= 15000 ? thumb : '');
        } catch (_e) {
          resolve('');
        }
      };
      img.src = s;
    });
  }

  async function uploadConsentPhotosToDrive(recordId, photosArr, branchOpt) {
    const list = normalizePhotoList(photosArr);
    if (!list.length || root.navigator?.onLine === false || isViewerReadOnly()) return list;
    const safeGrp = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
    if (driveUploadBlockedBranches.has(safeGrp)) return list;

    const cleanHint = String(recordId || 'Consent').replace(/[\\/:*?"<>|#%\r\n\s]+/g, '_').slice(0, 28) || 'Consent';
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const ph = { ...list[i] };
      if (!ph.driveFileId && ph.dataUrl && !driveUploadBlockedBranches.has(safeGrp)) {
        try {
          const m = String(ph.dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
          const resp = await postGasActionForBranch(
            {
              action: 'uploadJobPhoto',
              privateEvidence: true,
              jobId: `DC_${recordId}`,
              jobLabel: `หนังสือยินยอมชดใช้_${cleanHint}_รูปที่${i + 1}`,
              photoIndex: i + 1,
              group: safeGrp,
              mimeType: m ? m[1] : 'image/jpeg',
              base64Data: m ? m[2] : ph.dataUrl
            },
            safeGrp,
            24000
          );
          const fid = String(resp?.json?.fileId || '').trim();
          if (fid && resp?.json?.status !== 'error' && resp?.json?.ok !== false) {
            ph.driveFileId = fid;
          } else if (
            resp?.json?.drivePermissionRequired ||
            (resp?.json?.message && /DriveApp|permission|ไม่ได้รับอนุญาต/i.test(String(resp.json.message)))
          ) {
            driveUploadBlockedBranches.add(safeGrp);
          }
        } catch (_e) {}
      }
      out.push(ph);
    }
    return out;
  }

  async function fetchCloudPhotosByDriveIds(driveIds, ownerGroup) {
    const ids = Array.from(
      new Set((Array.isArray(driveIds) ? driveIds : []).map((x) => String(x || '').trim()).filter(Boolean))
    );
    const resultMap = new Map();
    if (!ids.length || root.navigator?.onLine === false) return resultMap;
    const safeGrp = normalizeOfficeBranchName(ownerGroup) || getActiveOfficeBranch();

    // Code.gs handleGetJobPhotoBase64_ accepts fileIds (up to 3 per call) and returns { files: [{ fileId, mimeType, base64Data }] }
    for (let offset = 0; offset < ids.length; offset += 3) {
      const chunk = ids.slice(offset, offset + 3);
      try {
        const resp = await postGasActionForBranch(
          {
            action: 'getJobPhotoBase64',
            group: safeGrp,
            fileIds: chunk,
            fileId: chunk[0]
          },
          safeGrp,
          24000
        );
        const files = resp?.json?.files;
        if (Array.isArray(files) && files.length > 0) {
          files.forEach((f) => {
            if (!f || !f.fileId || !f.base64Data) return;
            const mime = String(f.mimeType || 'image/jpeg').trim();
            const rawB64 = String(f.base64Data).replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
            if (rawB64) {
              resultMap.set(String(f.fileId).trim(), `data:${mime};base64,${rawB64}`);
            }
          });
        } else if (chunk.length === 1) {
          const singleB64 = String(resp?.json?.dataUrl || resp?.json?.base64Data || '').trim();
          if (singleB64) {
            const fullUrl = /^data:image\//i.test(singleB64)
              ? singleB64
              : `data:image/jpeg;base64,${singleB64.replace(/\s+/g, '')}`;
            resultMap.set(chunk[0], fullUrl);
          }
        }
      } catch (_e) {}
    }
    return resultMap;
  }

  async function hydrateConsentPhotosFromDriveIfNeeded(recordMeta, localPhotos) {
    const localNorm = normalizePhotoList(localPhotos);
    const refs = Array.isArray(recordMeta?.photoCloudRefs) ? recordMeta.photoCloudRefs : [];
    const localById = new Map();
    localNorm.forEach((lp) => {
      if (lp.id) localById.set(String(lp.id), lp);
      if (lp.driveFileId) localById.set('fid:' + lp.driveFileId, lp);
    });

    let baseList = [];
    if (refs.length > 0) {
      for (let idx = 0; idx < refs.length && baseList.length < MAX_PHOTOS; idx++) {
        const r = refs[idx] || {};
        const rFid = String(r.driveFileId || '').trim();
        const matchLoc =
          (r.id && localById.get(String(r.id))) ||
          (rFid && localById.get('fid:' + rFid)) ||
          (localNorm[idx] && !rFid ? localNorm[idx] : null);

        const hasFullLocal =
          matchLoc &&
          /^data:image\//i.test(String(matchLoc.dataUrl || '')) &&
          (!matchLoc.isThumbOnly || !rFid);
        const refThumb =
          typeof r.thumbDataUrl === 'string' && /^data:image\//i.test(r.thumbDataUrl.trim())
            ? r.thumbDataUrl.trim()
            : '';
        const fallbackThumb = refThumb || String(matchLoc?.thumbDataUrl || matchLoc?.dataUrl || '').trim();
        const driveId = rFid || String(matchLoc?.driveFileId || '').trim();

        baseList.push({
          id: String(r.id || matchLoc?.id || `dcp_cloud_${idx}`),
          dataUrl: hasFullLocal ? matchLoc.dataUrl : fallbackThumb,
          thumbDataUrl: refThumb || String(matchLoc?.thumbDataUrl || ''),
          isThumbOnly: Boolean(!hasFullLocal && fallbackThumb && driveId),
          driveFileId: driveId,
          caption: String(r.caption || matchLoc?.caption || '').trim()
        });
      }
    } else {
      baseList = localNorm.map((p) => ({ ...p }));
    }

    const missingDriveIds = baseList
      .filter((p) => p.driveFileId && (!p.dataUrl || p.isThumbOnly))
      .map((p) => p.driveFileId);

    if (missingDriveIds.length > 0 && root.navigator?.onLine !== false) {
      const safeGrp = normalizeOfficeBranchName(recordMeta?.ownerGroup) || getActiveOfficeBranch();
      const downloadedMap = await fetchCloudPhotosByDriveIds(missingDriveIds, safeGrp);
      if (downloadedMap.size > 0) {
        baseList = baseList.map((p) => {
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

    const hydrated = baseList.filter((p) => /^data:image\//i.test(String(p.dataUrl || '')) || p.driveFileId);
    if (recordMeta?.id && hydrated.some((p) => /^data:image\//i.test(String(p.dataUrl || '')))) {
      await savePhotosForRecord(recordMeta.id, hydrated);
    }
    return hydrated;
  }

  // ================= Saved History Records & Multi-User Cloud Shard Sync =================
  function readAllSavedRecordsRaw() {
    try {
      const raw = rawStorageGet(META_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object' && x.id) : [];
    } catch (_e) {
      return [];
    }
  }

  function readAllSavedRecords() {
    return readAllSavedRecordsRaw().filter((r) => !r._deleted);
  }

  function writeAllSavedRecords(recordsArr) {
    const clean = Array.isArray(recordsArr) ? recordsArr : [];
    rawStorageSet(META_STORAGE_KEY, JSON.stringify(clean));
  }

  function mergeDamageConsentRecords(localArr, incomingArr) {
    const byId = new Map();
    const ingest = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((rec) => {
        if (!rec || typeof rec !== 'object' || !rec.id) return;
        const id = String(rec.id).trim();
        if (!id) return;
        const ts = Number(rec.updatedAtMs || rec.deletedAtMs || 0) || 0;
        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, { ...rec, id, updatedAtMs: ts });
          return;
        }
        const prevTs = Number(prev.updatedAtMs || prev.deletedAtMs || 0) || 0;
        if (ts >= prevTs) {
          const merged = { ...prev, ...rec, id, updatedAtMs: ts };
          // Preserve richer signature/photo refs if compact cloud shard omitted signatures due to quota
          SIGNER_SLOTS.forEach((sl) => {
            if (!merged[sl.sigField] && prev[sl.sigField] && !rec._explicitSigCleared?.[sl.sigField]) {
              merged[sl.sigField] = prev[sl.sigField];
            }
          });
          if ((!Array.isArray(merged.photoCloudRefs) || !merged.photoCloudRefs.length) && Array.isArray(prev.photoCloudRefs) && prev.photoCloudRefs.length && merged.photoCount === prev.photoCount) {
            merged.photoCloudRefs = prev.photoCloudRefs;
          }
          byId.set(id, merged);
        }
      });
    };
    ingest(localArr);
    ingest(incomingArr);
    return Array.from(byId.values()).sort((a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0));
  }

  function compactBranchRecordsForCloudQuota(allRawRecords, branchName) {
    const cleanBranch = normalizeOfficeBranchName(branchName) || 'กฟส.บึง';
    const branchRecs = (Array.isArray(allRawRecords) ? allRawRecords : [])
      .filter((r) => r && r.id && (normalizeOfficeBranchName(r.ownerGroup) || 'กฟส.บึง') === cleanBranch)
      .sort((a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0))
      .slice(0, 35)
      .map((r) => {
        if (r._deleted) {
          return {
            id: r.id,
            ownerGroup: cleanBranch,
            _deleted: true,
            updatedAtMs: Number(r.updatedAtMs || Date.now()),
            deletedAtMs: Number(r.deletedAtMs || r.updatedAtMs || Date.now()),
            updatedBy: String(r.updatedBy || '').slice(0, 60)
          };
        }
        return { ...r, ownerGroup: cleanBranch };
      });

    let serialized = JSON.stringify(branchRecs);
    if (serialized.length <= 42000) return branchRecs;

    // Step 0: trim inline photo thumbnails on records that already have driveFileId (or older records) first
    for (let i = branchRecs.length - 1; i >= 0 && serialized.length > 42000; i--) {
      const rec = branchRecs[i];
      if (!rec._deleted && Array.isArray(rec.photoCloudRefs) && rec.photoCloudRefs.some((r) => r?.thumbDataUrl)) {
        const keepThumbs = i === 0 && rec.photoCloudRefs.some((r) => !r?.driveFileId);
        if (!keepThumbs) {
          branchRecs[i] = {
            ...rec,
            photoCloudRefs: rec.photoCloudRefs.map((r) => ({
              id: r?.id || '',
              driveFileId: r?.driveFileId || '',
              caption: r?.caption || ''
            }))
          };
          serialized = JSON.stringify(branchRecs);
        }
      }
    }
    if (serialized.length <= 42000) return branchRecs;

    // Step 1: keep signatures on newest 8 records, trim older signatures to stay well inside Sheet cell limits
    for (let i = branchRecs.length - 1; i >= 4 && serialized.length > 42000; i--) {
      if (!branchRecs[i]._deleted) {
        branchRecs[i] = {
          ...branchRecs[i],
          signer1Sig: '',
          signer2Sig: '',
          witness1Sig: '',
          witness2Sig: ''
        };
        serialized = JSON.stringify(branchRecs);
      }
    }
    // Step 2: cap list length if still over 44 KB
    while (branchRecs.length > 6 && JSON.stringify(branchRecs).length > 44000) {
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

  function ingestDamageConsentsFromTechLocMap(locMapOverride) {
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
      const prevRaw = readAllSavedRecordsRaw();
      const merged = mergeDamageConsentRecords(prevRaw, cloudRecords);
      if (JSON.stringify(merged) !== JSON.stringify(prevRaw)) {
        writeAllSavedRecords(merged);
        if (state.mountedRoots.size > 0) renderHistorySectionAllRoots();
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

  async function pushBranchDamageConsentsShardToCloud(branchOpt) {
    if (isViewerReadOnly() || Boolean(root.PeaCore?.simSandbox?.active)) return false;
    const safeGrp = normalizeOfficeBranchName(branchOpt) || getActiveOfficeBranch();
    const shardKey = CLOUD_SHARD_PREFIX + safeGrp;

    ingestDamageConsentsFromTechLocMap();
    const allRaw = readAllSavedRecordsRaw();
    let combinedForCloud = allRaw;
    if (root.PeaFieldSuite && typeof root.PeaFieldSuite.loadArchivedRecordsForDocType === 'function') {
      const archivedRaw = root.PeaFieldSuite
        .loadArchivedRecordsForDocType('dc')
        .map((r) => {
          if (!r || typeof r !== 'object') return r;
          const copy = { ...r };
          delete copy.__archiveBucket;
          return copy;
        });
      if (archivedRaw.length > 0) {
        combinedForCloud = mergeDamageConsentRecords(archivedRaw, allRaw);
      }
    }
    const compactBranchRecs = compactBranchRecordsForCloudQuota(combinedForCloud, safeGrp);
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
      dcBroadcastChannel?.postMessage({ type: 'DAMAGE_CONSENTS_UPDATED', branch: safeGrp, ts: Date.now() });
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

  async function pullLatestDamageConsentsFromCloud(forceNow) {
    if (isCloudPullInFlight || root.navigator?.onLine === false) return false;
    const now = Date.now();
    if (!forceNow && now - lastCloudPullAtMs < 10000) {
      return ingestDamageConsentsFromTechLocMap();
    }
    const auth = getAuthEnvelope();
    if (!auth.authUser && !auth.authToken) {
      return ingestDamageConsentsFromTechLocMap();
    }

    isCloudPullInFlight = true;
    state.isSyncingCloud = true;
    updateSyncButtonIndicatorAllRoots();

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
          `&_dc_ts=${Date.now()}`;

        const res = await dcFetchWithTimeout(getUrl, { method: 'GET' }, 18000);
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
          const changed = ingestDamageConsentsFromTechLocMap(remoteLocMap);
          if (state.mountedRoots.size > 0) renderHistorySectionAllRoots();
          return changed;
        }
        break;
      }
    } catch (_e) {
    } finally {
      isCloudPullInFlight = false;
      state.isSyncingCloud = false;
      updateSyncButtonIndicatorAllRoots();
    }
    return false;
  }

  async function flushPendingDamageConsentShards() {
    if (root.navigator?.onLine === false || isViewerReadOnly()) return;
    const pending = readPendingSyncBranches();
    for (let i = 0; i < pending.length; i++) {
      await pushBranchDamageConsentsShardToCloud(pending[i]);
    }
  }

  function installRealtimeSyncHooksOnce() {
    if (realtimeHooksInstalled) return;
    realtimeHooksInstalled = true;

    root.addEventListener?.('storage', (ev) => {
      if (!ev || !ev.key || ev.key === META_STORAGE_KEY || ev.key === TECH_LOC_MAP_KEY || ev.key === 'elec_app_current_group') {
        ingestDamageConsentsFromTechLocMap();
        if (state.mountedRoots.size > 0) renderHistorySectionAllRoots();
      }
    });

    root.addEventListener?.('online', () => {
      flushPendingDamageConsentShards().catch(() => {});
      if (state.mountedRoots.size > 0) pullLatestDamageConsentsFromCloud(true).catch(() => {});
    });

    if (root.PeaCore && typeof root.PeaCore.onRealtimeChange === 'function') {
      root.PeaCore.onRealtimeChange((keys) => {
        if (
          Array.isArray(keys) &&
          keys.some((k) => k === TECH_LOC_MAP_KEY || k === META_STORAGE_KEY || k === 'elec_app_current_group' || k === 'elec_app_current_role')
        ) {
          ingestDamageConsentsFromTechLocMap();
          if (state.mountedRoots.size > 0) renderHistorySectionAllRoots();
        }
      });
    }

    if (dcBroadcastChannel) {
      dcBroadcastChannel.onmessage = () => {
        ingestDamageConsentsFromTechLocMap();
        if (state.mountedRoots.size > 0) renderHistorySectionAllRoots();
      };
    }

    if (root.PeaFieldSuite && typeof root.PeaFieldSuite.registerOfflinePhotoQueueHandler === 'function') {
      root.PeaFieldSuite.registerOfflinePhotoQueueHandler('dc', async (item) => {
        const recId = String(item?.recordId || '').trim();
        if (!recId) return true;
        const branch = normalizeOfficeBranchName(item?.ownerGroup || item?.branch) || getActiveOfficeBranch();
        const localPhotos = await loadPhotosForRecord(recId);
        if (!localPhotos.some((p) => p && !p.driveFileId && p.dataUrl)) return true;
        const uploaded = await uploadConsentPhotosToDrive(recId, localPhotos, branch);
        const stillMissing = uploaded.some((p) => p && !p.driveFileId && p.dataUrl);
        if (uploaded.some((p, i) => p.driveFileId && p.driveFileId !== localPhotos[i]?.driveFileId)) {
          await savePhotosForRecord(recId, uploaded);
          if (state.editingRecordId === recId) {
            state.photos = uploaded;
            await savePhotosForRecord(DRAFT_MEDIA_ID, uploaded);
          }
          const curRaw = readAllSavedRecordsRaw();
          const existing = curRaw.find((r) => r && r.id === recId && !r._deleted);
          if (existing) {
            const patched = {
              ...existing,
              photoCount: uploaded.length,
              photoCloudRefs: uploaded.map((p, idx) => ({
                id: p.id || `dcp_${idx}`,
                driveFileId: String(p.driveFileId || ''),
                thumbDataUrl: String(p.thumbDataUrl || ''),
                caption: String(p.caption || '')
              })),
              updatedAtMs: Date.now()
            };
            writeAllSavedRecords(mergeDamageConsentRecords(curRaw, [patched]));
            await pushBranchDamageConsentsShardToCloud(branch).catch(() => false);
          }
        }
        return !stillMissing;
      });
      root.PeaFieldSuite.startOfflinePhotoQueueDaemon?.();
    }
  }

  function getVisibleSavedConsents(options = {}) {
    ingestDamageConsentsFromTechLocMap();
    let all = readAllSavedRecords();
    if ((options.includeArchived || state.showArchivedHistory) && root.PeaFieldSuite?.loadArchivedRecordsForDocType) {
      const archived = root.PeaFieldSuite.loadArchivedRecordsForDocType('dc');
      if (archived.length > 0) {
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
    const claimFilter = options.ignoreClaimFilter ? 'all' : String(state.historyClaimFilter || 'all');

    return all
      .filter((item) => {
        const itemGrp = normalizeOfficeBranchName(item.ownerGroup);
        if (isAdminUser()) {
          if (explicitAdminBranch && itemGrp && itemGrp !== explicitAdminBranch) return false;
        } else {
          if (itemGrp && activeBranch && itemGrp !== activeBranch) return false;
        }
        if (claimFilter !== 'all') {
          const itemStatus = root.PeaFieldSuite?.normalizeClaimStatus
            ? root.PeaFieldSuite.normalizeClaimStatus(item.claimStatus)
            : (item.claimStatus || 'pending_estimate');
          if (itemStatus !== claimFilter) return false;
        }
        if (!q) return true;
        const hay = [
          item.docDay,
          item.docMonth,
          item.docYear,
          item.fullName,
          item.citizenId,
          item.vehicleBrand,
          item.vehiclePlate,
          item.incidentActionDesc,
          item.incidentLocation,
          item.incidentDateTime,
          item.propertyDamageDesc,
          item.propertyDamageAmount,
          item.claimRefNote,
          item.signer1Name,
          item.witness1Name,
          item.updatedBy,
          item.ownerGroup
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (Number(b.updatedAtMs || 0) || 0) - (Number(a.updatedAtMs || 0) || 0));
  }

  // ================= Official Purple PEA Logo Loader (Shared with ใบรายงานเหตุการณ์) =================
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
                root.document?.querySelectorAll('.pea-dc-logo-img').forEach((img) => {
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

  // ================= Coordinate Extraction & Copy / LINE Summary Builder =================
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

  function maskCitizenIdForPdpaShare(rawId) {
    const str = String(rawId || '').trim();
    if (!str) return '';
    if (/[Xx*]/.test(str)) return str;
    const arabic = toArabicDigits(str);
    const digits = arabic.replace(/\D+/g, '');
    if (digits.length === 13) {
      return `${digits[0]}-${digits.slice(1, 5)}-XXXXX-${digits.slice(10, 12)}-${digits[12]}`;
    }
    if (digits.length >= 6) {
      return `${digits.slice(0, 2)}${'X'.repeat(Math.max(3, digits.length - 4))}${digits.slice(-2)}`;
    }
    if (str.length >= 5) {
      return `${str.slice(0, 2)}${'X'.repeat(str.length - 3)}${str.slice(-1)}`;
    }
    return 'XXXXX';
  }

  function buildLineDamageConsentText(formObj, photosArr) {
    const f = normalizeFormPayload(formObj);
    const photos = Array.isArray(photosArr) ? photosArr : [];
    const lines = [];
    lines.push('📝 หนังสือยินยอมชดใช้ค่าเสียหาย');
    lines.push(`หน่วยงาน: ${f.officeHeaderTitle || f.ownerGroup}`);
    const dateStr = [f.docDay, f.docMonth, f.docYear ? `พ.ศ. ${f.docYear}` : ''].filter(Boolean).join(' ');
    if (dateStr) lines.push(`วันที่ทำหนังสือ: ${dateStr}`);
    if (f.writtenAt) lines.push(`เขียนที่: ${f.writtenAt}`);
    lines.push('────────────────────');
    lines.push(`👤 ผู้ยินยอมชดใช้: ${f.fullName || '-'}${f.actorRole ? ` (ในฐานะ: ${f.actorRole})` : ''}`);
    if (f.citizenId) lines.push(`บัตรประชาชน: ${maskCitizenIdForPdpaShare(f.citizenId)}`);
    const addrParts = [
      f.houseNo ? `บ้านเลขที่ ${f.houseNo}` : '',
      f.moo ? `หมู่ที่ ${f.moo}` : '',
      f.road ? `ถ.${f.road}` : '',
      f.soi ? `ซ.${f.soi}` : '',
      f.tambon ? `ต.${f.tambon}` : '',
      f.amphoe ? `อ.${f.amphoe}` : '',
      f.province ? `จ.${f.province}` : ''
    ].filter(Boolean);
    if (addrParts.length) lines.push(`ที่อยู่: ${addrParts.join(' ')}`);
    if (f.vehicleBrand || f.vehiclePlate) {
      lines.push(`🚗 รถยนต์: ${[f.vehicleBrand ? `ยี่ห้อ ${f.vehicleBrand}` : '', f.vehiclePlate ? `ทะเบียน ${f.vehiclePlate}` : ''].filter(Boolean).join(' ')}`);
    }
    lines.push('────────────────────');
    if (f.incidentActionDesc) lines.push(`⚡ เหตุการณ์: ${f.incidentActionDesc}`);
    lines.push(`📍 เหตุเกิดที่: ${f.incidentLocation || '-'}`);
    const coord = extractCoordinatesFromText(f.incidentLocation);
    if (coord) {
      lines.push(`🗺️ พิกัดแผนที่: https://maps.google.com/?q=${coord.lat},${coord.lon}`);
    }
    if (f.incidentDateTime) lines.push(`🕒 เมื่อวันที่: ${f.incidentDateTime}`);
    if (f.propertyDamageDesc) lines.push(`🔧 รายการทรัพย์สินเสียหาย: ${f.propertyDamageDesc}`);
    if (f.propertyDamageAmount) {
      const dispAmt = formatAmountNumberDisplay(f.propertyDamageAmount);
      lines.push(`💰 ค่าเสียหายทรัพย์สิน: ${dispAmt} บาท${f.propertyDamageAmountText ? ` (${f.propertyDamageAmountText})` : ''}`);
    } else {
      lines.push('💰 ค่าเสียหายทรัพย์สิน: ตามที่การไฟฟ้าส่วนภูมิภาคจะเรียกร้องให้ชดใช้ในภายหลัง');
    }
    if (f.compensationAmount) {
      const dispComp = formatAmountNumberDisplay(f.compensationAmount);
      lines.push(`🏥 ค่าสินไหมทดแทน: ${dispComp} บาท${f.compensationAmountText ? ` (${f.compensationAmountText})` : ''}`);
    }
    const photoTotal =
      photos.length ||
      Math.max(0, Number(formObj?.photoCount || (Array.isArray(formObj?.photoCloudRefs) ? formObj.photoCloudRefs.length : 0) || 0));
    if (photoTotal > 0) {
      lines.push(`📷 รูปภาพแนบท้าย: ${photoTotal} รูป (${Math.ceil(photoTotal / PHOTOS_PER_A4_PAGE)} หน้า A4)`);
    }
    const witnesses = [f.witness1Name, f.witness2Name].filter(Boolean);
    if (witnesses.length) {
      lines.push(`✍️ พยาน: ${witnesses.join(' , ')}`);
    }
    if (root.PeaFieldSuite?.getClaimStatusMeta) {
      const cm = root.PeaFieldSuite.getClaimStatusMeta(f.claimStatus);
      lines.push(`📌 สถานะเคลม: ${cm.label}${f.claimRefNote ? ` (${f.claimRefNote})` : ''}`);
    }
    return lines.join('\n');
  }

  // ================= Photo Pagination (Strictly Max 6 Photos, 2 Photos per A4 Page) =================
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
        sheetNumber: chunks.length + 3, // Page 1 & Page 2 are legal text; photo pages start at (๓)
        totalPhotoPages,
        startPhotoNumber: i + 1,
        endPhotoNumber: i + items.length,
        totalPhotos: photos.length,
        items
      });
    }
    return chunks;
  }

  // ================= Official 2-Page A4 HTML Builders (Exact Fidelity to Original PDF) =================
  function fmtDocVal(val, useThaiDigits) {
    const s = String(val ?? '').trim();
    if (!s) return '';
    return useThaiDigits ? toThaiDigits(s) : s;
  }

  function renderHtmlDottedBlank(rawVal, minWidthPx, useThaiDigits, extraClass) {
    const v = fmtDocVal(rawVal, useThaiDigits);
    const cls = ['pea-dc-blank', v ? 'is-filled' : 'is-empty', extraClass || ''].filter(Boolean).join(' ');
    return `<span class="${cls}" style="min-width:${minWidthPx}px;">${v ? escapeHtml(v) : '&nbsp;'}</span>`;
  }

  function buildDamageConsentPage1Html(formObj) {
    const f = normalizeFormPayload(formObj);
    const thNum = f.useThaiNumeralsOnDoc;
    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);

    const amt1Disp = f.propertyDamageAmount ? formatAmountNumberDisplay(f.propertyDamageAmount) : '';
    const amt3Disp = f.compensationAmount ? formatAmountNumberDisplay(f.compensationAmount) : '';
    const roleSuffix = f.actorRole ? ` : ${f.actorRole}` : '';

    return (
      '<div class="pea-dc-a4-sheet" data-dc-page="1">' +
        '<div class="pea-dc-p1-header">' +
          '<div class="pea-dc-logo-center">' +
            `<img src="${logoSrc}" alt="การไฟฟ้าส่วนภูมิภาค" class="pea-dc-logo-img" onerror="this.onerror=null;this.src='${fallbackSvg}';">` +
          '</div>' +
          `<div class="pea-dc-office-title">${escapeHtml(f.officeHeaderTitle)}</div>` +
          (f.officeAddressLine ? `<div class="pea-dc-office-sub">${escapeHtml(f.officeAddressLine)}</div>` : '') +
          (f.officePhoneFaxLine ? `<div class="pea-dc-office-sub">${escapeHtml(f.officePhoneFaxLine)}</div>` : '') +
          (f.officeWebsiteLine ? `<div class="pea-dc-office-web">${escapeHtml(f.officeWebsiteLine)}</div>` : '') +
        '</div>' +

        '<div class="pea-dc-doc-title-wrap"><span class="pea-dc-doc-title">หนังสือยินยอมชดใช้ค่าเสียหาย</span></div>' +

        '<div class="pea-dc-write-meta">' +
          '<div class="pea-dc-write-row">' +
            '<span>เขียนที่ </span>' + renderHtmlDottedBlank(f.writtenAt, 236, thNum) +
          '</div>' +
          '<div class="pea-dc-write-row">' +
            '<span>วันที่ </span>' + renderHtmlDottedBlank(f.docDay, 54, thNum, 'pea-dc-blank-center') +
            '<span> เดือน </span>' + renderHtmlDottedBlank(f.docMonth, 126, thNum, 'pea-dc-blank-center') +
            '<span> พ.ศ. </span>' + renderHtmlDottedBlank(f.docYear, 78, thNum, 'pea-dc-blank-center') +
          '</div>' +
        '</div>' +

        '<div class="pea-dc-para pea-dc-indent">' +
          'ข้าพเจ้า ' + renderHtmlDottedBlank(f.fullName, 210, thNum) +
          ' ที่อยู่ ' + renderHtmlDottedBlank(f.houseNo, 72, thNum, 'pea-dc-blank-center') +
          ' หมู่ที่ ' + renderHtmlDottedBlank(f.moo, 44, thNum, 'pea-dc-blank-center') +
          ' ถนน ' + renderHtmlDottedBlank(f.road, 120, thNum) +
          ' ซอย ' + renderHtmlDottedBlank(f.soi, 108, thNum) +
          ' ตำบล ' + renderHtmlDottedBlank(f.tambon, 118, thNum) +
          ' อำเภอ ' + renderHtmlDottedBlank(f.amphoe, 118, thNum) +
          ' จังหวัด ' + renderHtmlDottedBlank(f.province, 118, thNum) +
          ' เลขที่บัตรประจำตัวประชาชน ' + renderHtmlDottedBlank(f.citizenId, 198, thNum, 'pea-dc-blank-center') +
          ' ในฐานะ (ผู้ขับขี่/นายจ้าง หรือเจ้าของ หรือผู้ครอบครอง/ผู้รับมอบอำนาจจากผู้ขับขี่ หรือเจ้าของหรือผู้ครอบครอง' +
          (roleSuffix ? `<strong class="pea-dc-role-highlight">${escapeHtml(roleSuffix)}</strong>` : '') +
          ') รถยนต์ยี่ห้อ ' + renderHtmlDottedBlank(f.vehicleBrand, 115, thNum) +
          ' หมายเลขทะเบียน ' + renderHtmlDottedBlank(f.vehiclePlate, 128, thNum, 'pea-dc-blank-center') +
          ' ขอทำหนังสือยินยอมชดใช้ค่าเสียหายให้แก่การไฟฟ้าส่วนภูมิภาค มีข้อความดังต่อไปนี้.-' +
        '</div>' +

        '<div class="pea-dc-para pea-dc-indent">' +
          'ตามที่ข้าพเจ้าได้ ' + renderHtmlDottedBlank(f.incidentActionDesc, 440, thNum, 'pea-dc-blank-wide') +
          ' เหตุเกิดที่ ' + renderHtmlDottedBlank(f.incidentLocation, 510, thNum, 'pea-dc-blank-wide') +
          ' เมื่อวันที่ ' + renderHtmlDottedBlank(f.incidentDateTime, 155, thNum) +
          ' ทำให้ (ทรัพย์สินเสียหาย และหรือบุคคลได้รับบาดเจ็บ หรือถึงแก่ความตาย) ' +
          renderHtmlDottedBlank(f.damageSummaryResult, 185, thNum) +
          ' นั้น ข้าพเจ้ายินยอมชดใช้ค่าเสียหายให้แก่การไฟฟ้าส่วนภูมิภาค และบุคคลที่เกี่ยวข้องดังต่อไปนี้.-' +
        '</div>' +

        '<div class="pea-dc-clause">' +
          '<div class="pea-dc-clause-hdr"><strong>ข้อ ๑. <u>ค่าเสียหายที่เกี่ยวกับทรัพย์สิน</u></strong></div>' +
          '<div class="pea-dc-para pea-dc-indent-sub">' +
            'ข้าพเจ้าตกลงยินยอมชดใช้ค่าเสียหายเป็นค่า ' + renderHtmlDottedBlank(f.propertyDamageDesc, 265, thNum) +
            ' รวมเป็นเงินทั้งสิ้น ' + renderHtmlDottedBlank(amt1Disp, 108, thNum, 'pea-dc-blank-center') +
            ' บาท (' + renderHtmlDottedBlank(f.propertyDamageAmountText, 265, thNum, 'pea-dc-blank-center') + ')' +
            ' หรือตามที่การไฟฟ้าส่วนภูมิภาคจะเรียกร้องให้ชดใช้ค่าเสียหายในภายหลัง' +
          '</div>' +
        '</div>' +

        '<div class="pea-dc-clause">' +
          '<div class="pea-dc-clause-hdr"><strong>ข้อ ๒. <u>ค่ารักษาพยาบาล</u></strong></div>' +
          '<div class="pea-dc-para pea-dc-indent-sub">' +
            'กรณีมีบุคคลได้รับบาดเจ็บ หรือบาดเจ็บและถึงแก่กรรมในเวลาต่อมาข้าพเจ้ายินยอมชดใช้ค่ารักษาพยาบาลจนกว่าผู้ได้รับบาดเจ็บจะหายเป็นปกติหรือจนกว่าจะถึงแก่กรรม' +
          '</div>' +
        '</div>' +

        '<div class="pea-dc-clause">' +
          '<div class="pea-dc-clause-hdr"><strong>ข้อ ๓. <u>ค่าสินไหมทดแทน</u></strong></div>' +
          '<div class="pea-dc-para pea-dc-indent-sub">' +
            'กรณีมีบุคคลได้รับบาดเจ็บหรือถึงแก่กรรม ข้าพเจ้ายินยอมชดใช้ค่าสินไหมทดแทนตามกฎหมายให้แก่ผู้ได้รับบาดเจ็บ , ผู้จัดการศพ หรือทายาทของผู้ถึงแก่กรรม แล้วแต่กรณี เป็นเงิน ' +
            renderHtmlDottedBlank(amt3Disp, 128, thNum, 'pea-dc-blank-center') +
            ' บาท (' + renderHtmlDottedBlank(f.compensationAmountText, 265, thNum, 'pea-dc-blank-center') + ') หรือตามที่จะได้ตกลงกันต่อไป' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildSignatureSlotHtml(f, slotCfg) {
    const sigUrl = f[slotCfg.sigField] || '';
    const printedName = f[slotCfg.nameField] || '';
    const roleText = slotCfg.hasRole ? (f[slotCfg.roleField] || '') : '';
    return (
      `<div class="pea-dc-sig-row" data-sig-slot="${slotCfg.key}">` +
        '<div class="pea-dc-sig-line1">' +
          '<span class="pea-dc-sig-prefix">(ลงชื่อ)</span>' +
          `<span class="pea-dc-sig-dots${sigUrl ? ' has-sig' : ''}">` +
            (sigUrl ? `<img src="${escapeHtml(sigUrl)}" alt="ลายเซ็น ${escapeHtml(slotCfg.label)}" class="pea-dc-sig-img">` : '') +
          '</span>' +
          `<span class="pea-dc-sig-title">${escapeHtml(slotCfg.docTitle)}</span>` +
        '</div>' +
        '<div class="pea-dc-sig-line2">' +
          '<span class="pea-dc-sig-paren-wrap">(' +
            `<span class="pea-dc-sig-name-dots${printedName ? ' is-filled' : ''}">${printedName ? escapeHtml(printedName) : '&nbsp;'}</span>` +
          ')</span>' +
          (slotCfg.hasRole
            ? `<span class="pea-dc-sig-role-wrap">ในฐานะ <span class="pea-dc-sig-role-dots${roleText ? ' is-filled' : ''}">${roleText ? escapeHtml(roleText) : '&nbsp;'}</span></span>`
            : '') +
        '</div>' +
      '</div>'
    );
  }

  function buildDamageConsentPage2Html(formObj) {
    const f = normalizeFormPayload(formObj);
    return (
      '<div class="pea-dc-a4-sheet" data-dc-page="2">' +
        '<div class="pea-dc-p2-top">' +
          '<div class="pea-dc-p2-org">การไฟฟ้าส่วนภูมิภาค</div>' +
          '<div class="pea-dc-p2-num">(๒)</div>' +
        '</div>' +

        '<div class="pea-dc-para pea-dc-indent" style="margin-top:16px;">' +
          '<strong>ข้อ ๔.</strong> หากข้าพเจ้าไม่ชำระค่าเสียหายและหรือค่ารักษาพยาบาล และหรือค่าสินไหมทดแทน ตามข้อ ๑. , ข้อ ๒. และ ข้อ ๓. ดังกล่าวข้างต้นไม่ว่าทั้งหมดหรือบางส่วนให้ถือว่าข้าพเจ้าตกเป็นผู้ผิดนัด และยินยอมให้การไฟฟ้าส่วนภูมิภาคฟ้องเรียกเงิน ตามข้อ ๑. , ข้อ ๒. และ ข้อ ๓. ที่ค้างชำระทั้งหมดพร้อมดอกเบี้ยในอัตราร้อยละ ๑๕ ต่อปี ต่อไปด้วย' +
        '</div>' +

        '<div class="pea-dc-para pea-dc-indent" style="margin-top:22px;">' +
          'ข้าพเจ้าได้อ่านและเข้าใจข้อความดังกล่าวข้างต้นทุกประการแล้ว ขอรับรองว่าเป็นความจริงและถูกต้องตามความประสงค์ทุกประการ เพื่อเป็นหลักฐานจึงลงลายมือชื่อให้ไว้ต่อหน้าพยานเป็นสำคัญ' +
        '</div>' +

        '<div class="pea-dc-sig-stack">' +
          SIGNER_SLOTS.map((sl) => buildSignatureSlotHtml(f, sl)).join('') +
        '</div>' +
      '</div>'
    );
  }

  function buildSinglePhotoAttachmentPageHtml(formObj, chunk) {
    const f = normalizeFormPayload(formObj);
    const logoSrc = escapeHtml(getLogoSrcForDom());
    const fallbackSvg = escapeHtml(FALLBACK_PEA_LOGO_SVG);
    const thaiPageNo = toThaiDigits(String(chunk.sheetNumber));
    const pageBadge = `แผ่นภาพที่ ${chunk.pageIndex + 1}/${chunk.totalPhotoPages}`;
    const rangeText =
      chunk.endPhotoNumber > chunk.startPhotoNumber
        ? `ภาพที่ ${chunk.startPhotoNumber}-${chunk.endPhotoNumber}`
        : `ภาพที่ ${chunk.startPhotoNumber}`;
    const locOneLine = String(f.incidentLocation || '').replace(/\s+/g, ' ').trim().slice(0, 88);

    const cardsHtml = chunk.items
      .map((ph, idx) => {
        const photoNum = chunk.startPhotoNumber + idx;
        const cap = ph.caption ? escapeHtml(ph.caption) : `ภาพถ่ายประกอบหนังสือยินยอมชดใช้ค่าเสียหาย ภาพที่ ${photoNum}`;
        return (
          `<div class="pea-dc-pcard" data-photo-num="${photoNum}">` +
            '<div class="pea-dc-pcard-imgbox">' +
              `<img src="${escapeHtml(ph.dataUrl)}" alt="ภาพประกอบที่ ${photoNum}">` +
            '</div>' +
            `<div class="pea-dc-pcard-cap"><strong>ภาพที่ ${photoNum}:</strong> ${cap}</div>` +
          '</div>'
        );
      })
      .join('');

    return (
      `<div class="pea-dc-a4-sheet pea-dc-a4-photo-sheet" data-dc-page="${chunk.sheetNumber}" data-dc-photo-page="${chunk.pageIndex + 1}" data-dc-photo-count="${chunk.items.length}">` +
        '<div class="pea-dc-photo-topnum">(' + escapeHtml(thaiPageNo) + ')</div>' +
        '<div class="pea-dc-photo-hdr">' +
          `<img src="${logoSrc}" alt="PEA" class="pea-dc-logo-img pea-dc-photo-hdr-logo" onerror="this.onerror=null;this.src='${fallbackSvg}';">` +
          '<div class="pea-dc-photo-hdr-text">' +
            '<div class="pea-dc-photo-hdr-top">' +
              '<div class="pea-dc-photo-hdr-title">ภาพถ่ายประกอบหนังสือยินยอมชดใช้ค่าเสียหาย</div>' +
              `<div class="pea-dc-photo-hdr-page">${escapeHtml(pageBadge)}</div>` +
            '</div>' +
            `<div class="pea-dc-photo-hdr-sub">ผู้ยินยอม: ${escapeHtml(f.fullName || '-')} · ทะเบียนรถ: ${escapeHtml(f.vehiclePlate || '-')}` +
              (locOneLine ? ` · สถานที่: ${escapeHtml(locOneLine)}` : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        `<div class="pea-dc-pgrid">${cardsHtml}</div>` +
        '<div class="pea-dc-photo-ftr">' +
          `<span>${escapeHtml(pageBadge)} · ${escapeHtml(rangeText)} (รวม ${chunk.totalPhotos} รูป)</span>` +
          `<span>${escapeHtml(f.officeHeaderTitle || f.ownerGroup)}</span>` +
        '</div>' +
      '</div>'
    );
  }

  function buildAllPagesHtml(formObj, photosArr) {
    const p1 = buildDamageConsentPage1Html(formObj);
    const p2 = buildDamageConsentPage2Html(formObj);
    const chunks = chunkPhotosForA4Pages(photosArr, PHOTOS_PER_A4_PAGE);
    const photoHtml = chunks.map((ch) => buildSinglePhotoAttachmentPageHtml(formObj, ch)).join('');
    return p1 + p2 + photoHtml;
  }

  // ================= Native Canvas 2D High-DPI A4 Renderer & Pure JS PDF 1.4 Encoder =================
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
    const INSEPARABLE = new Set(['ไฟ|ฟ้า', 'ส่วน|ภูมิภาค', 'ค่า|เสียหาย', 'ชด|ใช้', 'ยิน|ยอม', 'ประ|ชาชน']);
    const merged = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const tok = rawTokens[i];
      const prev = merged.length > 0 ? merged[merged.length - 1] : '';
      if (merged.length > 0 && /^[.,:;!?%)\]-]+$/.test(tok) && !/^\s+$/.test(prev)) {
        merged[merged.length - 1] += tok;
      } else if (merged.length > 0 && (INSEPARABLE.has(`${prev}|${tok}`) || (prev.endsWith('ไฟ') && tok === 'ฟ้า'))) {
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
        } else if (ctx.measureText(tok).width > maxWidthPx) {
          if (current) {
            wrappedLines.push(current);
            current = '';
          }
          const chars = Array.from(tok);
          let sub = '';
          for (let c = 0; c < chars.length; c++) {
            const nextSub = sub + chars[c];
            if (!sub || ctx.measureText(nextSub).width <= maxWidthPx) sub = nextSub;
            else {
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
      wrappedLines.push(current);
    }
    return wrappedLines;
  }

  function drawDottedBaseline(ctx, x1, x2, y) {
    if (x2 <= x1 + 2) return;
    ctx.save();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.05;
    ctx.setLineDash([1.6, 2.6]);
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawInlineLegalRunsOnCanvas(ctx, runs, opts) {
    const leftX = opts.leftX;
    const maxW = opts.maxWidth;
    const rightLimit = leftX + maxW;
    const fontSize = opts.fontSize || 18.5;
    const lineStep = opts.lineStep || 30;
    const fontFamily = opts.fontFamily;
    let curX = leftX + (opts.firstLineIndent || 0);
    let curY = opts.startY;

    const advanceLine = () => {
      curX = leftX;
      curY += lineStep;
    };

    for (let r = 0; r < runs.length; r++) {
      const run = runs[r];
      if (!run) continue;
      if (run.type === 'blank') {
        const val = String(run.value ?? '').trim();
        const minW = run.minWidth || 90;
        ctx.font = `500 ${fontSize}px ${fontFamily}`;
        if (!val) {
          let drawW = Math.min(minW, maxW);
          if (curX + Math.min(drawW, 70) > rightLimit) advanceLine();
          const endX = Math.min(rightLimit, curX + drawW);
          drawDottedBaseline(ctx, curX + 2, endX - 2, curY + 2);
          const rem = drawW - (endX - curX);
          curX = endX;
          if (rem > 28) {
            advanceLine();
            const endX2 = Math.min(rightLimit, curX + rem);
            drawDottedBaseline(ctx, curX + 2, endX2 - 2, curY + 2);
            curX = endX2;
          }
        } else {
          const valW = ctx.measureText(val).width;
          const targetW = Math.max(minW, valW + 14);
          if (targetW <= rightLimit - curX) {
            drawDottedBaseline(ctx, curX + 2, curX + targetW - 2, curY + 2);
            ctx.fillStyle = '#0f172a';
            const tx = run.align === 'center' ? curX + (targetW - valW) / 2 : curX + 6;
            ctx.fillText(val, tx, curY - 1);
            curX += targetW;
          } else if (targetW <= maxW && valW + 14 <= maxW && !run.preferWrapInline) {
            advanceLine();
            drawDottedBaseline(ctx, curX + 2, curX + targetW - 2, curY + 2);
            ctx.fillStyle = '#0f172a';
            const tx = run.align === 'center' ? curX + (targetW - valW) / 2 : curX + 6;
            ctx.fillText(val, tx, curY - 1);
            curX += targetW;
          } else {
            // Flow long filled text token-by-token with dotted baselines under each line segment
            const tokens = tokenizeThaiWrapSegments(val);
            let segStart = curX;
            ctx.fillStyle = '#0f172a';
            for (let t = 0; t < tokens.length; t++) {
              const tok = tokens[t];
              const tw = ctx.measureText(tok).width;
              if (curX + tw > rightLimit && curX > leftX) {
                drawDottedBaseline(ctx, segStart + 1, rightLimit - 2, curY + 2);
                advanceLine();
                segStart = curX;
              }
              const cleanTok = curX === leftX ? tok.replace(/^\s+/, '') : tok;
              const ctw = ctx.measureText(cleanTok).width;
              ctx.fillText(cleanTok, curX + (curX === segStart ? 3 : 0), curY - 1);
              curX += ctw + (curX === segStart ? 3 : 0);
            }
            const minEnd = Math.min(rightLimit, Math.max(curX + 6, segStart + Math.min(minW, rightLimit - segStart)));
            drawDottedBaseline(ctx, segStart + 1, minEnd - 2, curY + 2);
            curX = minEnd;
          }
        }
      } else {
        const weight = run.bold ? '700' : '400';
        ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
        ctx.fillStyle = run.color || '#000000';
        const tokens = tokenizeThaiWrapSegments(run.text || '');
        for (let t = 0; t < tokens.length; t++) {
          let tok = tokens[t];
          let tw = ctx.measureText(tok).width;
          if (curX + tw > rightLimit && curX > leftX) {
            advanceLine();
            tok = tok.replace(/^\s+/, '');
            tw = ctx.measureText(tok).width;
          }
          if (tok) {
            ctx.fillText(tok, curX, curY);
            if (run.underline) {
              ctx.save();
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(curX, curY + 3);
              ctx.lineTo(curX + tw, curY + 3);
              ctx.stroke();
              ctx.restore();
            }
            curX += tw;
          }
        }
      }
    }
    return curY;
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
      if (/^https?:\/\//i.test(s)) img.crossOrigin = 'anonymous';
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
      const fontsObj = root.document?.fonts;
      if (fontsObj) {
        const sample = 'การไฟฟ้าส่วนภูมิภาคสาขาบึง หนังสือยินยอมชดใช้ค่าเสียหาย ๑๒๓๔๕๖๗๘๙๐';
        const loaders = [];
        if (typeof fontsObj.load === 'function') {
          loaders.push(fontsObj.load('400 18px "Sarabun"', sample).catch(() => null));
          loaders.push(fontsObj.load('500 18px "Sarabun"', sample).catch(() => null));
          loaders.push(fontsObj.load('700 20px "Sarabun"', sample).catch(() => null));
        }
        if (fontsObj.ready) {
          loaders.push(fontsObj.ready.catch(() => null));
        }
        if (loaders.length) {
          await Promise.race([
            Promise.all(loaders),
            new Promise((r) => safeSetTimeout(r, 1500))
          ]);
        }
      }
    } catch (_e) {}
  }

  function drawCenteredWrappedHeaderLine(ctx, textStr, centerX, startY, maxWidth, fontWeight, baseFontSize, lineStep, fontFamily) {
    const clean = String(textStr || '').trim();
    if (!clean) return startY;
    let sz = baseFontSize;
    ctx.font = `${fontWeight} ${sz}px ${fontFamily}`;
    while (sz > 13.5 && ctx.measureText(clean).width > maxWidth) {
      sz -= 0.5;
      ctx.font = `${fontWeight} ${sz}px ${fontFamily}`;
    }
    const lines = wrapMultilineTextForCanvas(ctx, clean, maxWidth);
    let y = startY;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], centerX, y);
      y += lineStep;
    }
    return y;
  }

  function drawSingleLineRightAlignedWriteRow(ctx, writtenVal, padLeft, rightEdgeX, y, fontFamily) {
    const label = 'เขียนที่ ';
    const val = String(writtenVal || '').trim();
    const maxAvailW = rightEdgeX - (padLeft + 36);
    let fontSize = 18;
    let labelW = 0;
    let valW = 0;
    let blankW = 0;
    while (fontSize >= 14.5) {
      ctx.font = `400 ${fontSize}px ${fontFamily}`;
      labelW = ctx.measureText(label).width;
      ctx.font = `500 ${fontSize}px ${fontFamily}`;
      valW = val ? ctx.measureText(val).width : 0;
      blankW = Math.max(250, val ? valW + 18 : 265);
      if (labelW + blankW <= maxAvailW || fontSize <= 14.5) break;
      fontSize -= 0.5;
    }
    if (labelW + blankW > maxAvailW) {
      blankW = Math.max(120, maxAvailW - labelW);
    }
    const rowStartX = Math.max(padLeft + 36, Math.round(rightEdgeX - (labelW + blankW)));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#000000';
    ctx.font = `400 ${fontSize}px ${fontFamily}`;
    ctx.fillText(label, rowStartX, y);

    const blankStartX = rowStartX + labelW;
    const blankEndX = rightEdgeX;
    drawDottedBaseline(ctx, blankStartX + 2, blankEndX - 2, y + 2);
    if (val) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `500 ${fontSize}px ${fontFamily}`;
      ctx.fillText(val, blankStartX + 7, y - 1);
    }
    return y;
  }

  function drawSingleLineRightAlignedDateRow(ctx, dayVal, monthVal, yearVal, padLeft, rightEdgeX, y, fontFamily) {
    const lblDay = 'วันที่ ';
    const lblMonth = ' เดือน ';
    const lblYear = ' พ.ศ. ';
    const dStr = String(dayVal || '').trim();
    const mStr = String(monthVal || '').trim();
    const yStr = String(yearVal || '').trim();
    const maxAvailW = rightEdgeX - (padLeft + 36);

    let fontSize = 18;
    let wLblDay = 0;
    let wLblMonth = 0;
    let wLblYear = 0;
    let wDayBlank = 0;
    let wMonthBlank = 0;
    let wYearBlank = 0;

    while (fontSize >= 14.5) {
      ctx.font = `400 ${fontSize}px ${fontFamily}`;
      wLblDay = ctx.measureText(lblDay).width;
      wLblMonth = ctx.measureText(lblMonth).width;
      wLblYear = ctx.measureText(lblYear).width;

      ctx.font = `500 ${fontSize}px ${fontFamily}`;
      wDayBlank = Math.max(50, dStr ? ctx.measureText(dStr).width + 16 : 52);
      wMonthBlank = Math.max(118, mStr ? ctx.measureText(mStr).width + 18 : 122);
      wYearBlank = Math.max(70, yStr ? ctx.measureText(yStr).width + 16 : 74);

      const totalW = wLblDay + wDayBlank + wLblMonth + wMonthBlank + wLblYear + wYearBlank;
      if (totalW <= maxAvailW || fontSize <= 14.5) break;
      fontSize -= 0.5;
    }

    const totalRowW = wLblDay + wDayBlank + wLblMonth + wMonthBlank + wLblYear + wYearBlank;
    let curX = Math.max(padLeft + 36, Math.round(rightEdgeX - totalRowW));

    const drawSegText = (t) => {
      ctx.fillStyle = '#000000';
      ctx.font = `400 ${fontSize}px ${fontFamily}`;
      const tw = ctx.measureText(t).width;
      ctx.fillText(t, curX, y);
      curX += tw;
    };
    const drawSegBlank = (val, bw) => {
      drawDottedBaseline(ctx, curX + 2, curX + bw - 2, y + 2);
      if (val) {
        ctx.fillStyle = '#0f172a';
        ctx.font = `500 ${fontSize}px ${fontFamily}`;
        const vw = ctx.measureText(val).width;
        ctx.fillText(val, curX + Math.max(3, (bw - vw) / 2), y - 1);
      }
      curX += bw;
    };

    ctx.textAlign = 'left';
    drawSegText(lblDay);
    drawSegBlank(dStr, wDayBlank);
    drawSegText(lblMonth);
    drawSegBlank(mStr, wMonthBlank);
    drawSegText(lblYear);
    drawSegBlank(yStr, wYearBlank);
    return y;
  }

  async function renderDamageConsentPage1Canvas2D(formObj, logoImg) {
    const f = normalizeFormPayload(formObj);
    const th = f.useThaiNumeralsOnDoc;
    const fv = (v) => fmtDocVal(v, th);

    const SCALE = 2;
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
    const padLeft = 62;
    const padRight = 54;
    const contentW = W - padLeft - padRight;
    let curY = 32;

    // 1) Centered Purple PEA Logo (matching original PDF Page 1 top center)
    if (logoImg) {
      const nw = logoImg.naturalWidth || 260;
      const nh = logoImg.naturalHeight || 135;
      const sc = Math.min(118 / nw, 86 / nh);
      const lw = Math.round(nw * sc);
      const lh = Math.round(nh * sc);
      ctx.drawImage(logoImg, Math.round((W - lw) / 2), curY, lw, lh);
      curY += lh + 24;
    } else {
      curY += 68;
    }

    // 2) Centered Office Header Lines (supports custom PEA groups & auto-fits long lines)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    curY = drawCenteredWrappedHeaderLine(
      ctx,
      f.officeHeaderTitle || DEFAULT_BUENG_HEADER.officeHeaderTitle,
      W / 2,
      curY,
      contentW,
      '700',
      23,
      25,
      FONT_FAMILY
    );

    if (f.officeAddressLine) {
      curY = drawCenteredWrappedHeaderLine(ctx, f.officeAddressLine, W / 2, curY, contentW, '700', 17, 22, FONT_FAMILY);
    }
    if (f.officePhoneFaxLine) {
      curY = drawCenteredWrappedHeaderLine(ctx, f.officePhoneFaxLine, W / 2, curY, contentW, '700', 16.5, 21, FONT_FAMILY);
    }
    if (f.officeWebsiteLine) {
      curY = drawCenteredWrappedHeaderLine(ctx, f.officeWebsiteLine, W / 2, curY, contentW, '400', 14.5, 24, FONT_FAMILY);
    }

    // 3) Centered Bold Underlined Title: หนังสือยินยอมชดใช้ค่าเสียหาย
    curY += 8;
    const titleStr = 'หนังสือยินยอมชดใช้ค่าเสียหาย';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText(titleStr, W / 2, curY);
    const titleW = ctx.measureText(titleStr).width;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(W / 2 - titleW / 2, curY + 3.5);
    ctx.lineTo(W / 2 + titleW / 2, curY + 3.5);
    ctx.stroke();
    ctx.textAlign = 'left';

    // 4) Single-Line Right-Aligned เขียนที่ / วันที่ เดือน พ.ศ. (guaranteed zero mobile overlap)
    curY += 32;
    curY = drawSingleLineRightAlignedWriteRow(ctx, fv(f.writtenAt), padLeft, W - padRight, curY, FONT_FAMILY);

    curY += 30;
    curY = drawSingleLineRightAlignedDateRow(
      ctx,
      fv(f.docDay),
      fv(f.docMonth),
      fv(f.docYear),
      padLeft,
      W - padRight,
      curY,
      FONT_FAMILY
    );

    // Adaptive body font size so long incident descriptions always fit cleanly on Page 1
    const totalChars =
      (f.fullName + f.incidentActionDesc + f.incidentLocation + f.propertyDamageDesc + f.propertyDamageAmountText).length;
    const bodyFont = totalChars > 340 ? 16.4 : 17.6;
    const bodyStep = totalChars > 340 ? 27 : 29;
    const indentPx = 66;

    // 5) Paragraph 1: Consenter Identity & Vehicle
    curY += 33;
    const roleInsert = f.actorRole ? ` : ${f.actorRole}` : '';
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้าพเจ้า ' },
        { type: 'blank', value: fv(f.fullName), minWidth: 196 },
        { type: 'text', text: ' ที่อยู่ ' },
        { type: 'blank', value: fv(f.houseNo), minWidth: 74, align: 'center' },
        { type: 'text', text: ' หมู่ที่ ' },
        { type: 'blank', value: fv(f.moo), minWidth: 44, align: 'center' },
        { type: 'text', text: ' ถนน ' },
        { type: 'blank', value: fv(f.road), minWidth: 120 },
        { type: 'text', text: ' ซอย ' },
        { type: 'blank', value: fv(f.soi), minWidth: 110 },
        { type: 'text', text: ' ตำบล ' },
        { type: 'blank', value: fv(f.tambon), minWidth: 115 },
        { type: 'text', text: ' อำเภอ ' },
        { type: 'blank', value: fv(f.amphoe), minWidth: 115 },
        { type: 'text', text: ' จังหวัด ' },
        { type: 'blank', value: fv(f.province), minWidth: 115 },
        { type: 'text', text: ' เลขที่บัตรประจำตัวประชาชน ' },
        { type: 'blank', value: fv(f.citizenId), minWidth: 192, align: 'center' },
        { type: 'text', text: ' ในฐานะ (ผู้ขับขี่/นายจ้าง หรือเจ้าของ หรือผู้ครอบครอง/ผู้รับมอบอำนาจจากผู้ขับขี่ หรือเจ้าของหรือผู้ครอบครอง' },
        ...(roleInsert ? [{ type: 'text', text: roleInsert, bold: true, color: '#4c1d95' }] : []),
        { type: 'text', text: ') รถยนต์ยี่ห้อ ' },
        { type: 'blank', value: fv(f.vehicleBrand), minWidth: 116 },
        { type: 'text', text: ' หมายเลขทะเบียน ' },
        { type: 'blank', value: fv(f.vehiclePlate), minWidth: 126, align: 'center' },
        { type: 'text', text: ' ขอทำหนังสือยินยอมชดใช้ค่าเสียหายให้แก่การไฟฟ้าส่วนภูมิภาค มีข้อความดังต่อไปนี้.-' }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // 6) Paragraph 2: Incident Details
    curY += bodyStep + 4;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ตามที่ข้าพเจ้าได้ ' },
        { type: 'blank', value: fv(f.incidentActionDesc), minWidth: 420, preferWrapInline: true },
        { type: 'text', text: ' เหตุเกิดที่ ' },
        { type: 'blank', value: fv(f.incidentLocation), minWidth: 490, preferWrapInline: true },
        { type: 'text', text: ' เมื่อวันที่ ' },
        { type: 'blank', value: fv(f.incidentDateTime), minWidth: 150 },
        { type: 'text', text: ' ทำให้ (ทรัพย์สินเสียหาย และหรือบุคคลได้รับบาดเจ็บ หรือถึงแก่ความตาย) ' },
        { type: 'blank', value: fv(f.damageSummaryResult), minWidth: 175 },
        { type: 'text', text: ' นั้น ข้าพเจ้ายินยอมชดใช้ค่าเสียหายให้แก่การไฟฟ้าส่วนภูมิภาค และบุคคลที่เกี่ยวข้องดังต่อไปนี้.-' }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // 7) ข้อ ๑. ค่าเสียหายที่เกี่ยวกับทรัพย์สิน
    const amt1Disp = f.propertyDamageAmount ? formatAmountNumberDisplay(f.propertyDamageAmount) : '';
    curY += bodyStep + 8;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้อ ๑. ', bold: true },
        { type: 'text', text: 'ค่าเสียหายที่เกี่ยวกับทรัพย์สิน', bold: true, underline: true }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );
    curY += bodyStep;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้าพเจ้าตกลงยินยอมชดใช้ค่าเสียหายเป็นค่า ' },
        { type: 'blank', value: fv(f.propertyDamageDesc), minWidth: 255, preferWrapInline: true },
        { type: 'text', text: ' รวมเป็นเงินทั้งสิ้น ' },
        { type: 'blank', value: fv(amt1Disp), minWidth: 105, align: 'center' },
        { type: 'text', text: ' บาท (' },
        { type: 'blank', value: fv(f.propertyDamageAmountText), minWidth: 250, align: 'center' },
        { type: 'text', text: ') หรือตามที่การไฟฟ้าส่วนภูมิภาคจะเรียกร้องให้ชดใช้ค่าเสียหายในภายหลัง' }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx + 28, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // 8) ข้อ ๒. ค่ารักษาพยาบาล
    curY += bodyStep + 6;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้อ ๒. ', bold: true },
        { type: 'text', text: 'ค่ารักษาพยาบาล', bold: true, underline: true }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );
    curY += bodyStep;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        {
          type: 'text',
          text: 'กรณีมีบุคคลได้รับบาดเจ็บ หรือบาดเจ็บและถึงแก่กรรมในเวลาต่อมาข้าพเจ้ายินยอมชดใช้ค่ารักษาพยาบาลจนกว่าผู้ได้รับบาดเจ็บจะหายเป็นปกติหรือจนกว่าจะถึงแก่กรรม'
        }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx + 28, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // 9) ข้อ ๓. ค่าสินไหมทดแทน
    const amt3Disp = f.compensationAmount ? formatAmountNumberDisplay(f.compensationAmount) : '';
    curY += bodyStep + 6;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้อ ๓. ', bold: true },
        { type: 'text', text: 'ค่าสินไหมทดแทน', bold: true, underline: true }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );
    curY += bodyStep;
    drawInlineLegalRunsOnCanvas(
      ctx,
      [
        {
          type: 'text',
          text: 'กรณีมีบุคคลได้รับบาดเจ็บหรือถึงแก่กรรม ข้าพเจ้ายินยอมชดใช้ค่าสินไหมทดแทนตามกฎหมายให้แก่ผู้ได้รับบาดเจ็บ , ผู้จัดการศพ หรือทายาทของผู้ถึงแก่กรรม แล้วแต่กรณี เป็นเงิน '
        },
        { type: 'blank', value: fv(amt3Disp), minWidth: 124, align: 'center' },
        { type: 'text', text: ' บาท (' },
        { type: 'blank', value: fv(f.compensationAmountText), minWidth: 250, align: 'center' },
        { type: 'text', text: ') หรือตามที่จะได้ตกลงกันต่อไป' }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx + 28, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    return canvas;
  }

  async function renderDamageConsentPage2Canvas2D(formObj) {
    const f = normalizeFormPayload(formObj);
    const sigImages = await Promise.all(
      SIGNER_SLOTS.map((sl) => (f[sl.sigField] ? loadDrawableImageAsync(f[sl.sigField], 1800) : Promise.resolve(null)))
    );

    const SCALE = 2;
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
    const padLeft = 66;
    const padRight = 56;
    const contentW = W - padLeft - padRight;
    let curY = 66;

    // Top Header: การไฟฟ้าส่วนภูมิภาค / (๒)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.font = `500 20px ${FONT_FAMILY}`;
    ctx.fillText('การไฟฟ้าส่วนภูมิภาค', W / 2, curY);
    curY += 29;
    ctx.font = `400 18.5px ${FONT_FAMILY}`;
    ctx.fillText('(๒)', W / 2, curY);
    ctx.textAlign = 'left';

    const bodyFont = 18;
    const bodyStep = 30;
    const indentPx = 68;

    // ข้อ ๔.
    curY += 40;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        { type: 'text', text: 'ข้อ ๔. ', bold: true },
        {
          type: 'text',
          text: 'หากข้าพเจ้าไม่ชำระค่าเสียหายและหรือค่ารักษาพยาบาล และหรือค่าสินไหมทดแทน ตามข้อ ๑. , ข้อ ๒. และ ข้อ ๓. ดังกล่าวข้างต้นไม่ว่าทั้งหมดหรือบางส่วนให้ถือว่าข้าพเจ้าตกเป็นผู้ผิดนัด และยินยอมให้การไฟฟ้าส่วนภูมิภาคฟ้องเรียกเงิน ตามข้อ ๑. , ข้อ ๒. และ ข้อ ๓. ที่ค้างชำระทั้งหมดพร้อมดอกเบี้ยในอัตราร้อยละ ๑๕ ต่อปี ต่อไปด้วย'
        }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // Closing Certification Paragraph
    curY += 42;
    curY = drawInlineLegalRunsOnCanvas(
      ctx,
      [
        {
          type: 'text',
          text: 'ข้าพเจ้าได้อ่านและเข้าใจข้อความดังกล่าวข้างต้นทุกประการแล้ว ขอรับรองว่าเป็นความจริงและถูกต้องตามความประสงค์ทุกประการ เพื่อเป็นหลักฐานจึงลงลายมือชื่อให้ไว้ต่อหน้าพยานเป็นสำคัญ'
        }
      ],
      { leftX: padLeft, maxWidth: contentW, startY: curY, firstLineIndent: indentPx, fontSize: bodyFont, lineStep: bodyStep, fontFamily: FONT_FAMILY }
    );

    // 4 Signature Blocks (Right-shifted column matching original PDF Page 2)
    curY += 74;
    const sigBaseX = 258;
    const sigLineStartX = sigBaseX + 56;
    const sigLineEndX = sigLineStartX + 216;
    const sigRoleLabelX = sigLineEndX + 10;

    for (let i = 0; i < SIGNER_SLOTS.length; i++) {
      const sl = SIGNER_SLOTS[i];
      const sigImg = sigImages[i];
      const printedName = String(f[sl.nameField] || '').trim();
      const roleText = sl.hasRole ? String(f[sl.roleField] || '').trim() : '';

      // Line 1: (ลงชื่อ) ........................ ผู้ยินยอมชดใช้ค่าเสียหาย / พยาน
      ctx.font = `400 18px ${FONT_FAMILY}`;
      ctx.fillStyle = '#000000';
      ctx.fillText('(ลงชื่อ)', sigBaseX, curY);
      drawDottedBaseline(ctx, sigLineStartX, sigLineEndX, curY + 2);

      if (sigImg) {
        const nw = sigImg.naturalWidth || 200;
        const nh = sigImg.naturalHeight || 68;
        const sc = Math.min(186 / nw, 52 / nh, 1.3);
        const dw = Math.max(1, Math.round(nw * sc));
        const dh = Math.max(1, Math.round(nh * sc));
        const dx = Math.round(sigLineStartX + (sigLineEndX - sigLineStartX - dw) / 2);
        const dy = Math.round(curY - dh + 3);
        ctx.drawImage(sigImg, dx, dy, dw, dh);
      }

      ctx.fillStyle = '#000000';
      ctx.fillText(sl.docTitle, sigRoleLabelX, curY);

      // Line 2: (........................) ในฐานะ................
      const line2Y = curY + 32;
      ctx.fillText('(', sigLineStartX, line2Y);
      drawDottedBaseline(ctx, sigLineStartX + 8, sigLineEndX - 8, line2Y + 2);
      ctx.fillText(')', sigLineEndX - 6, line2Y);

      if (printedName) {
        ctx.font = `500 17.5px ${FONT_FAMILY}`;
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        ctx.fillText(printedName, (sigLineStartX + sigLineEndX) / 2, line2Y - 1);
        ctx.textAlign = 'left';
      }

      if (sl.hasRole) {
        ctx.font = `400 18px ${FONT_FAMILY}`;
        ctx.fillStyle = '#000000';
        ctx.fillText('ในฐานะ', sigRoleLabelX, line2Y);
        const roleDotsStart = sigRoleLabelX + ctx.measureText('ในฐานะ').width + 6;
        const roleDotsEnd = W - padRight + 8;
        drawDottedBaseline(ctx, roleDotsStart, roleDotsEnd, line2Y + 2);
        if (roleText) {
          ctx.font = `500 16.5px ${FONT_FAMILY}`;
          ctx.fillStyle = '#0f172a';
          const maxRoleW = roleDotsEnd - roleDotsStart - 4;
          const lines = wrapMultilineTextForCanvas(ctx, roleText, maxRoleW);
          ctx.fillText(lines[0] || '', roleDotsStart + 3, line2Y - 1);
        }
      }

      curY += 108;
    }

    return canvas;
  }

  async function renderSinglePhotoPageCanvas2D(formObj, chunk, logoImg) {
    const f = normalizeFormPayload(formObj);
    const loadedImgs = await Promise.all(
      chunk.items.map((p) => loadDrawableImageAsync(p.dataUrl, 3000))
    );

    const SCALE = 2;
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
    const contentW = W - padX * 2;

    // Top page number e.g. (๓), (๔), (๕)
    ctx.fillStyle = '#334155';
    ctx.font = `500 16px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(`(${toThaiDigits(String(chunk.sheetNumber))})`, W / 2, 26);
    ctx.textAlign = 'left';

    let hdrBottomY = 108;
    let hdrTextX = padX;
    if (logoImg) {
      const nw = logoImg.naturalWidth || 260;
      const nh = logoImg.naturalHeight || 135;
      const logoScale = Math.min(74 / nw, 58 / nh);
      const lw = Math.round(nw * logoScale);
      const lh = Math.round(nh * logoScale);
      ctx.drawImage(logoImg, padX, 36, lw, lh);
      hdrTextX = padX + lw + 14;
      hdrBottomY = Math.max(106, 36 + lh + 10);
    }

    const pageBadge = `แผ่นภาพที่ ${chunk.pageIndex + 1}/${chunk.totalPhotoPages}`;
    ctx.fillStyle = '#475569';
    ctx.font = `700 15px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(pageBadge, W - padX, 56);
    const badgeW = ctx.measureText(pageBadge).width + 12;
    ctx.textAlign = 'left';

    ctx.fillStyle = '#000000';
    ctx.font = `700 18.5px ${FONT_FAMILY}`;
    const titleLines = wrapMultilineTextForCanvas(
      ctx,
      'ภาพถ่ายประกอบหนังสือยินยอมชดใช้ค่าเสียหาย',
      W - padX - hdrTextX - badgeW
    );
    ctx.fillText(titleLines[0] || '', hdrTextX, 57);

    const locOneLine = String(f.incidentLocation || '').replace(/\s+/g, ' ').trim().slice(0, 82);
    const subStr =
      `ผู้ยินยอม: ${f.fullName || '-'} · ทะเบียนรถ: ${f.vehiclePlate || '-'}` +
      (locOneLine ? ` · สถานที่: ${locOneLine}` : '');
    ctx.fillStyle = '#1e293b';
    ctx.font = `400 14px ${FONT_FAMILY}`;
    const subLines = wrapMultilineTextForCanvas(ctx, subStr, W - padX - hdrTextX);
    ctx.fillText(subLines[0] || '', hdrTextX, 79);
    if (subLines[1]) ctx.fillText(subLines[1], hdrTextX, 97);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, hdrBottomY);
    ctx.lineTo(W - padX, hdrBottomY);
    ctx.stroke();

    // Strictly 2 Photos per A4 Page
    const gridTop = hdrBottomY + 16;
    const footerTop = H - 46;
    const gridAvailH = footerTop - gridTop - 14;
    const slotGap = 18;
    const slotH = Math.floor((gridAvailH - slotGap) / PHOTOS_PER_A4_PAGE);

    for (let i = 0; i < chunk.items.length; i++) {
      const photoItem = chunk.items[i];
      const photoNum = chunk.startPhotoNumber + i;
      const bx = padX;
      const by = gridTop + i * (slotH + slotGap);
      const bw = contentW;
      const bh = slotH;

      const prefix = `ภาพที่ ${photoNum}: `;
      const capRaw = photoItem.caption ? photoItem.caption : `ภาพถ่ายประกอบที่ ${photoNum}`;
      ctx.font = `700 16px ${FONT_FAMILY}`;
      const pfxW = ctx.measureText(prefix).width;
      ctx.font = `400 16px ${FONT_FAMILY}`;
      const capLines = wrapMultilineTextForCanvas(ctx, capRaw, bw - 22 - pfxW);
      const showTwoCapLines = capLines.length > 1;
      const capBarH = showTwoCapLines ? 52 : 38;
      const imgAreaH = bh - capBarH;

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

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx, by + imgAreaH);
      ctx.lineTo(bx + bw, by + imgAreaH);
      ctx.stroke();

      ctx.font = `700 16px ${FONT_FAMILY}`;
      ctx.fillStyle = '#000000';
      ctx.fillText(prefix, bx + 11, by + imgAreaH + 24);

      ctx.font = `400 16px ${FONT_FAMILY}`;
      ctx.fillText(capLines[0] || '', bx + 11 + pfxW, by + imgAreaH + 24);
      if (showTwoCapLines && capLines[1]) {
        ctx.fillText(capLines[1], bx + 11, by + imgAreaH + 44);
      }

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx, by, bw, bh);
    }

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
    ctx.fillStyle = '#334155';
    ctx.font = `400 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${pageBadge} · ${rangeText} (รวม ${chunk.totalPhotos} รูป)`, padX, footerTop + 21);
    ctx.textAlign = 'right';
    ctx.fillText(f.officeHeaderTitle || f.ownerGroup, W - padX, footerTop + 21);
    ctx.textAlign = 'left';

    return canvas;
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

    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const numPages = canvases.length;
    const totalObjects = 2 + numPages * 3;
    const offsets = new Array(totalObjects + 1).fill(0);
    const pageObjIds = [];
    for (let i = 0; i < numPages; i++) pageObjIds.push(3 + i * 3 + 2);

    offsets[1] = byteCursor;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = byteCursor;
    const kidsRef = pageObjIds.map((id) => `${id} 0 R`).join(' ');
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [ ${kidsRef} ] /Count ${numPages} >>\nendobj\n`);

    for (let i = 0; i < numPages; i++) {
      const c = canvases[i];
      const jpegDataUrl = c.toDataURL('image/jpeg', 0.92);
      const jpegBytes = dataUrlToUint8Array(jpegDataUrl);
      if (!jpegBytes.length) throw new Error('แปลงภาพหน้าเอกสาร PDF ไม่สำเร็จ');

      const imgObjId = 3 + i * 3;
      const contentObjId = imgObjId + 1;
      const pageObjId = imgObjId + 2;

      offsets[imgObjId] = byteCursor;
      pushAscii(
        `${imgObjId} 0 obj\n` +
          `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
      );
      pushBytes(jpegBytes);
      pushAscii('\nendstream\nendobj\n');

      const streamCmd = `q ${A4_W_PT} 0 0 ${A4_H_PT} 0 0 cm /Im0 Do Q`;
      offsets[contentObjId] = byteCursor;
      pushAscii(`${contentObjId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`);

      offsets[pageObjId] = byteCursor;
      pushAscii(
        `${pageObjId} 0 obj\n` +
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT} ${A4_H_PT}] ` +
          `/Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );
    }

    const xrefStart = byteCursor;
    pushAscii(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjects; id++) {
      pushAscii(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushAscii(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const BlobCtor = (root && root.Blob) || (typeof Blob === 'function' ? Blob : null);
    if (!BlobCtor) throw new Error('เบราว์เซอร์ไม่รองรับการสร้าง Blob PDF');
    return new BlobCtor(chunks, { type: 'application/pdf' });
  }

  function buildPdfFileName(formObj) {
    const f = normalizeFormPayload(formObj);
    const preferredOffice =
      f.officeGroupPreset && f.officeGroupPreset !== '__CUSTOM__'
        ? f.officeGroupPreset
        : f.officeHeaderTitle || f.ownerGroup || 'PEA';
    const branchSafe = String(preferredOffice || 'PEA')
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 42);
    const personSafe = String(f.fullName || f.vehiclePlate || `${f.docDay || ''}_${f.docMonth || ''}_${f.docYear || ''}`)
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 36);
    return `หนังสือยินยอมชดใช้ค่าเสียหาย_${branchSafe}${personSafe ? `_${personSafe}` : ''}.pdf`;
  }

  async function renderAllSheetsToCanvases(formObj, photosArr) {
    await waitForFontsReadySafe();
    const logoDataUrl = await ensureLogoDataUrlReady();
    let logoImg = await loadDrawableImageAsync(logoDataUrl, 2000);
    if (!logoImg && logoDataUrl !== FALLBACK_PEA_LOGO_SVG) {
      logoImg = await loadDrawableImageAsync(FALLBACK_PEA_LOGO_SVG, 1500);
    }
    const p1 = await renderDamageConsentPage1Canvas2D(formObj, logoImg);
    const p2 = await renderDamageConsentPage2Canvas2D(formObj);
    const canvases = [p1, p2];
    const chunks = chunkPhotosForA4Pages(photosArr, PHOTOS_PER_A4_PAGE);
    for (let i = 0; i < chunks.length; i++) {
      const pc = await renderSinglePhotoPageCanvas2D(formObj, chunks[i], logoImg);
      if (pc) canvases.push(pc);
    }
    return canvases;
  }

  async function generateA4PdfBlob(formObj, photosArr) {
    const canvases = await renderAllSheetsToCanvases(formObj, photosArr);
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

  // ================= Blue-Ink Signature Image Normalizer & Full Signature Modal =================
  function convertImageToBlueSignatureDataUrl(img) {
    const doc = root.document;
    if (!doc || !img) return '';
    const maxW = 540;
    const maxH = 190;
    const nw = img.naturalWidth || 300;
    const nh = img.naturalHeight || 110;
    const sc = Math.min(maxW / nw, maxH / nh, 1);
    const w = Math.max(1, Math.round(nw * sc));
    const h = Math.max(1, Math.round(nh * sc));
    const c = doc.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    try {
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        if (a < 18) {
          d[i + 3] = 0;
          continue;
        }
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 232) {
          d[i + 3] = 0;
        } else {
          const darkness = Math.min(1, Math.max(0.2, (238 - lum) / 185));
          d[i] = SIGNATURE_BLUE_RGB.r;
          d[i + 1] = SIGNATURE_BLUE_RGB.g;
          d[i + 2] = SIGNATURE_BLUE_RGB.b;
          d[i + 3] = Math.round(Math.min(255, a * darkness * 1.18));
        }
      }
      ctx.putImageData(imgData, 0, 0);
    } catch (_e) {}
    return c.toDataURL('image/png');
  }

  function compressUploadedPhotoFile(file) {
    return new Promise((resolve) => {
      if (!file || typeof root.FileReader !== 'function') {
        resolve('');
        return;
      }
      const reader = new root.FileReader();
      reader.onerror = () => resolve('');
      reader.onload = async () => {
        const rawUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawUrl.startsWith('data:image/')) {
          resolve('');
          return;
        }
        const img = await loadDrawableImageAsync(rawUrl, 3500);
        if (!img || !root.document) {
          resolve(rawUrl);
          return;
        }
        const maxSide = 1280;
        const nw = img.naturalWidth || 800;
        const nh = img.naturalHeight || 600;
        const sc = Math.min(maxSide / Math.max(nw, nh), 1);
        const w = Math.max(1, Math.round(nw * sc));
        const h = Math.max(1, Math.round(nh * sc));
        const c = root.document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.84));
      };
      reader.readAsDataURL(file);
    });
  }

  // ================= Source Job Helper (Pull Location / Date from รับแจ้ง or TR/TL) =================
  function parseJsonStorageArrayOrMap(key, fallbackVal) {
    try {
      const raw = rawStorageGet(key);
      if (!raw) return fallbackVal;
      const parsed = JSON.parse(raw);
      return parsed ?? fallbackVal;
    } catch (_e) {
      return fallbackVal;
    }
  }

  function collectRecentJobsForQuickFill() {
    const out = [];
    try {
      const activeGrp = getActiveOfficeBranch();
      const adminAll = isAdminUser() && !normalizeOfficeBranchName(rawStorageGet('elec_app_current_group'));
      const deletedReg = parseJsonStorageArrayOrMap('elec_deleted_jobs_registry', {});
      const closedReg = parseJsonStorageArrayOrMap('elec_closed_jobs_registry', {});
      const isDeletedId = (idVal) => Boolean(idVal && deletedReg && typeof deletedReg === 'object' && deletedReg[String(idVal)]);

      const shiftLabel = (s) => {
        const v = String(s || '').trim();
        if (v === '1') return 'กะ 1 (00.30-08.30 น.)';
        if (v === '2') return 'กะ 2 (08.30-16.30 น.)';
        if (v === '3') return 'กะ 3 (16.30-00.30 น.)';
        return '';
      };

      // 1) Active unsaved inputs currently typed on index.html Tab 2 / Tab 1 (if present)
      const doc = root.document;
      if (doc && typeof doc.getElementById === 'function') {
        const val = (id) => String(doc.getElementById(id)?.value || '').trim();
        const t2Issue = val('issueType');
        const t2Area = val('area');
        const t2Addr = val('address');
        const t2Gps = val('gps');
        const t2Date = val('reportDate');
        const t2JobNo = val('jobNo');
        if (t2Issue || t2Area || t2Addr || t2Gps) {
          out.push({
            key: 'live_tab2',
            badge: 'รับแจ้ง (กำลังกรอก)',
            title: `${t2JobNo ? `#${t2JobNo} ` : ''}${t2Issue || 'ข้อมูลหน้ารับแจ้งปัจจุบัน'}`.trim(),
            dateTime: [t2Date, shiftLabel(val('shift'))].filter(Boolean).join(' '),
            location: [t2Addr, t2Area, t2Gps ? `พิกัด ${t2Gps}` : ''].filter(Boolean).join(' '),
            cause: t2Issue,
            ts: Number.MAX_SAFE_INTEGER - 1
          });
        }
        const t1Circuit = val('circuitSelect');
        const t1Device = val('deviceInput');
        const t1Time = val('timeInput');
        const t1Gps = val('gpsInput');
        if (t1Circuit || t1Device || t1Gps) {
          out.push({
            key: 'live_tab1',
            badge: 'TR/TL (กำลังกรอก)',
            title: [t1Circuit, t1Device].filter(Boolean).join(' ') || 'ข้อมูลหน้า TR/TL ปัจจุบัน',
            dateTime: t1Time ? `เวลา ${t1Time} น.` : '',
            location: [t1Device, t1Gps ? `พิกัด ${t1Gps}` : ''].filter(Boolean).join(' '),
            cause: [t1Circuit, t1Device].filter(Boolean).join(' '),
            ts: Number.MAX_SAFE_INTEGER - 2
          });
        }
      }

      // 2) Real รับแจ้ง records (elecReportsComplete_all -> fallback outage_logs -> legacy elec_saved_outages)
      let rawOutages = parseJsonStorageArrayOrMap('elecReportsComplete_all', null);
      if (!Array.isArray(rawOutages) || rawOutages.length === 0) {
        rawOutages = parseJsonStorageArrayOrMap('outage_logs', null);
      }
      if (!Array.isArray(rawOutages) || rawOutages.length === 0) {
        rawOutages = parseJsonStorageArrayOrMap('elec_saved_outages', []);
      }
      if (Array.isArray(rawOutages)) {
        rawOutages.forEach((j, idx) => {
          if (!j || typeof j !== 'object') return;
          const recId = String(j.id || j.jobId || '');
          if (isDeletedId(recId)) return;
          const jGrp = normalizeOfficeBranchName(j.ownerGroup || j.group);
          if (!adminAll && jGrp && activeGrp && jGrp !== activeGrp) return;
          const closedEntry = (recId && closedReg && typeof closedReg === 'object' && closedReg[recId]) || null;
          const techRep =
            (j.techReport && typeof j.techReport === 'object' ? j.techReport : null) ||
            (closedEntry?.techReport && typeof closedEntry.techReport === 'object' ? closedEntry.techReport : null) ||
            (closedEntry && typeof closedEntry === 'object' ? closedEntry : null);

          const rawDate = String(j.reportDate || j.date || '').trim();
          const savedTimeMatch = String(j.dateTimeSaved || j.time || '').match(/([01]?\d|2[0-3])[:.]([0-5]\d)/);
          const clockText = savedTimeMatch ? `เวลา ${String(savedTimeMatch[1]).padStart(2, '0')}.${savedTimeMatch[2]} น.` : shiftLabel(j.shift);
          const issueText = String(j.issueType || j.issue || j.cause || '').trim();
          const techCause = String(techRep?.cause || j.techCause || '').trim();
          const areaText = String(j.area || j.location || '').trim();
          const addrText = String(j.address || j.tambon || '').trim();
          const gpsText = String(j.gps || techRep?.gps || '').trim();
          const jobNoText = String(j.jobNo || j.id || '').trim();
          const feederEquip = [j.feeder, j.equipCode].map((v) => String(v || '').trim()).filter(Boolean).join(' ');

          out.push({
            key: `out_${recId || idx}`,
            badge: 'รับแจ้ง',
            title: `${jobNoText ? `#${jobNoText} ` : ''}${[feederEquip, issueText || techCause || areaText].filter(Boolean).join(' · ') || 'รับแจ้งไฟขัดข้อง'}`.trim(),
            dateTime: [rawDate, clockText].filter(Boolean).join(' '),
            location: [addrText, areaText, gpsText ? `พิกัด ${gpsText}` : ''].filter(Boolean).join(' '),
            cause: techCause || issueText,
            ts: Number(j.timestamp || j.updatedAt || j.createdAt || 0) || 0
          });
        });
      }

      // 3) Real TR/TL records (fault_reports_all -> fallback electricity_logs / fault_logs -> legacy elec_saved_faults)
      let rawFaults = parseJsonStorageArrayOrMap('fault_reports_all', null);
      if (!Array.isArray(rawFaults) || rawFaults.length === 0) {
        rawFaults = parseJsonStorageArrayOrMap('electricity_logs', null);
      }
      if (!Array.isArray(rawFaults) || rawFaults.length === 0) {
        rawFaults = parseJsonStorageArrayOrMap('fault_logs', null);
      }
      if (!Array.isArray(rawFaults) || rawFaults.length === 0) {
        rawFaults = parseJsonStorageArrayOrMap('elec_saved_faults', []);
      }
      if (Array.isArray(rawFaults)) {
        rawFaults.forEach((j, idx) => {
          if (!j || typeof j !== 'object') return;
          const recId = String(j.id || '');
          if (isDeletedId(recId)) return;
          const jGrp = normalizeOfficeBranchName(j.ownerGroup || j.group);
          if (!adminAll && jGrp && activeGrp && jGrp !== activeGrp) return;
          const rawDate = String(j.reportDate || j.date || '').trim();
          const rawTime = String(j.time || j.outageTime || '').trim();
          const circuitText = String(j.circuit || j.feeder || j.station || '').trim();
          const causeText = String(j.cause || j.techCause || j.symptom || '').trim();
          const deviceText = String(j.device || '').trim();
          const locArea = [j.address, j.area || j.location, j.tambon, j.zone].map((x) => String(x || '').trim()).filter(Boolean).join(' ');
          const gpsText = String(j.gps || j.coords || '').trim();

          out.push({
            key: `flt_${recId || idx}`,
            badge: 'TR/TL',
            title: [circuitText || 'TR/TL', deviceText, causeText].filter(Boolean).join(' · '),
            dateTime: [rawDate, rawTime ? `เวลา ${rawTime.replace(/:/g, '.')}${/น\.?$/.test(rawTime) ? '' : ' น.'}` : ''].filter(Boolean).join(' '),
            location: [locArea || deviceText, gpsText ? `พิกัด ${gpsText}` : ''].filter(Boolean).join(' '),
            cause: causeText || [circuitText, deviceText].filter(Boolean).join(' '),
            ts: Number(j.timestamp || j.updatedAt || j.createdAt || 0) || 0
          });
        });
      }
    } catch (_e) {}
    return out
      .sort((a, b) => (Number(b.ts || 0) || 0) - (Number(a.ts || 0) || 0))
      .slice(0, 50);
  }

  // ================= Draft Persistence =================
  function persistDraftNowSync() {
    if (isViewerReadOnly()) return;
    safeClearTimeout(draftSaveTimer);
    try {
      rawStorageSet(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          editingRecordId: state.editingRecordId,
          editingSavedAt: state.editingSavedAt,
          editingBaseUpdatedAt: state.editingBaseUpdatedAt || 0,
          form: state.form
        })
      );
    } catch (_e) {}
  }

  function scheduleSaveDraft() {
    if (isViewerReadOnly()) return;
    safeClearTimeout(draftSaveTimer);
    draftSaveTimer = safeSetTimeout(() => {
      try {
        persistDraftNowSync();
        savePhotosForRecord(DRAFT_MEDIA_ID, state.photos).catch(() => {});
      } catch (_e) {}
    }, 260);
  }

  async function resetFormStateToBlank(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const activeBranch =
      normalizeOfficeBranchName(opts.branchOverride || state.form?.ownerGroup) || getActiveOfficeBranch();
    safeClearTimeout(draftSaveTimer);
    state.editingRecordId = '';
    state.editingSavedAt = '';
    state.editingBaseUpdatedAt = 0;
    state.signer1AutoSync = true;
    state.ocrPasteOpen = false;
    state.ocrPasteText = '';
    state.sourceJobPickerOpen = false;
    state.incidentPickerOpen = false;
    state.materialPickerOpen = false;
    const nextForm = createDefaultFormState(activeBranch);
    if (opts.clearAllSignaturesAndWitness) {
      nextForm.signer1Name = '';
      nextForm.signer1Sig = '';
      nextForm.signer2Name = '';
      nextForm.signer2Role = '';
      nextForm.signer2Sig = '';
      nextForm.witness1Name = '';
      nextForm.witness1Sig = '';
      nextForm.witness2Name = '';
      nextForm.witness2Sig = '';
    }
    state.form = nextForm;
    state.photos = [];
    persistDraftNowSync();
    await savePhotosForRecord(DRAFT_MEDIA_ID, []);
  }

  async function resetToNewConsentForm() {
    if (isViewerReadOnly()) return false;
    await resetFormStateToBlank({ clearAllSignaturesAndWitness: false });
    rerenderAllMountedWorkspaces();
    notify('📄 เตรียมแบบฟอร์มหนังสือยินยอมชดใช้ใบใหม่แล้ว');
    return true;
  }

  async function clearConsentFormAndPhotos() {
    if (isViewerReadOnly()) return false;
    await resetFormStateToBlank({ clearAllSignaturesAndWitness: true });
    rerenderAllMountedWorkspaces();
    notify('🧹 ล้างข้อมูลที่กรอกและรูปที่เพิ่มเรียบร้อยแล้ว');
    return true;
  }

  async function restoreDraftIfPresent() {
    try {
      const raw = rawStorageGet(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.form && typeof parsed.form === 'object') {
          state.editingRecordId = String(parsed.editingRecordId || '');
          state.editingSavedAt = String(parsed.editingSavedAt || '');
          state.editingBaseUpdatedAt = Number(parsed.editingBaseUpdatedAt || 0) || 0;
          state.form = normalizeFormPayload(parsed.form);
        }
      }
      const draftPhotos = await loadPhotosForRecord(DRAFT_MEDIA_ID);
      if (draftPhotos.length > 0) {
        state.photos = draftPhotos;
      }
    } catch (_e) {}
  }

  // ================= Scoped Stylesheet Injection =================
  function injectScopedStylesOnce() {
    const doc = root.document;
    if (!doc?.head || doc.getElementById('peaDamageConsentScopedStyle')) return;
    const st = doc.createElement('style');
    st.id = 'peaDamageConsentScopedStyle';
    st.textContent = `
      .pea-dc-wrap { font-family: 'Sarabun', sans-serif; color: #0f172a; width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
      .pea-dc-wrap *, .pea-dc-wrap *::before, .pea-dc-wrap *::after { box-sizing: border-box; }
      .pea-dc-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; width: 100%; min-width: 0; }
      @media (min-width: 1180px) {
        .pea-dc-wrap.is-wide-host .pea-dc-grid { grid-template-columns: minmax(0, 1.04fr) minmax(0, 0.96fr); }
      }
      .pea-dc-panel { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; width: 100%; max-width: 100%; min-width: 0; overflow: hidden; }
      .pea-dc-sec { padding-top: 14px; margin-top: 14px; border-top: 1px solid #e2e8f0; min-width: 0; }
      .pea-dc-sec:first-child { padding-top: 0; margin-top: 0; border-top: 0; }
      .pea-dc-sec-title { font-size: 13.5px; font-weight: 700; color: #1e293b; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .pea-dc-row2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
      .pea-dc-row3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; min-width: 0; }
      .pea-dc-row4 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
      .pea-dc-wrap.is-wide-host .pea-dc-row4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      @media (max-width: 520px) {
        .pea-dc-row2, .pea-dc-row3, .pea-dc-row4, .pea-dc-wrap.is-wide-host .pea-dc-row4 { grid-template-columns: minmax(0, 1fr); }
      }
      .pea-dc-lbl { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px; }
      .pea-dc-inp, .pea-dc-ta, .pea-dc-sel {
        width: 100%; max-width: 100%; min-width: 0; padding: 8px 11px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 10px;
        background: #ffffff; color: #0f172a; font-family: 'Sarabun', sans-serif; transition: border-color 0.15s ease;
      }
      .pea-dc-inp:focus, .pea-dc-ta:focus, .pea-dc-sel:focus { outline: none; border-color: #6d28d9; box-shadow: 0 0 0 3px rgba(109, 40, 217, 0.12); }
      .pea-dc-btn {
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        padding: 8px 13px; border-radius: 10px; font-size: 12.5px; font-weight: 700;
        cursor: pointer; border: 1px solid transparent; transition: background-color 0.15s ease, opacity 0.15s ease;
        white-space: nowrap; font-family: 'Sarabun', sans-serif; min-height: 38px;
      }
      .pea-dc-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .pea-dc-btn-purple { background: #6b21a8; color: #ffffff; }
      .pea-dc-btn-purple:hover:not(:disabled) { background: #581c87; }
      .pea-dc-btn-blue { background: #1d4ed8; color: #ffffff; }
      .pea-dc-btn-blue:hover:not(:disabled) { background: #1e40af; }
      .pea-dc-btn-teal { background: #0d9488; color: #ffffff; }
      .pea-dc-btn-teal:hover:not(:disabled) { background: #0f766e; }
      .pea-dc-btn-line { background: #06c755; color: #ffffff; }
      .pea-dc-btn-line:hover:not(:disabled) { background: #05a847; }
      .pea-dc-btn-ghost { background: #f8fafc; color: #334155; border-color: #cbd5e1; }
      .pea-dc-btn-ghost:hover:not(:disabled) { background: #f1f5f9; }
      .pea-dc-btn-danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
      .pea-dc-btn-danger:hover:not(:disabled) { background: #ffe4e6; }
      .pea-dc-btn-sm { padding: 5px 10px; font-size: 11.5px; min-height: 32px; border-radius: 8px; }

      .pea-dc-sig-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
      @media (min-width: 640px) { .pea-dc-sig-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .pea-dc-sig-card { border: 1px solid #cbd5e1; border-radius: 12px; padding: 10px; background: #fcfcff; display: flex; flex-direction: column; gap: 7px; }
      .pea-dc-sig-thumb {
        height: 68px; border: 1px dashed #94a3b8; border-radius: 9px; background: #ffffff;
        display: flex; align-items: center; justify-content: center; cursor: pointer; overflow: hidden;
      }
      .pea-dc-sig-thumb img { max-height: 60px; max-width: 92%; object-fit: contain; }

      .pea-dc-photo-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
      @media (min-width: 640px) { .pea-dc-photo-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
      .pea-dc-photo-item { border: 1px solid #cbd5e1; border-radius: 11px; overflow: hidden; background: #ffffff; display: flex; flex-direction: column; }
      .pea-dc-photo-box { height: 118px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; }
      .pea-dc-photo-box img { width: 100%; height: 100%; object-fit: cover; }

      /* Live Scaled A4 Preview Viewport */
      .pea-dc-preview-stage {
        width: 100%; max-width: 100%; min-width: 0;
        background: #cbd5e1; border-radius: 12px; padding: 14px 10px; overflow-x: hidden; overflow-y: auto;
        display: flex; flex-direction: column; align-items: center; gap: 16px;
      }
      .pea-dc-scale-slot { position: relative; overflow: hidden; margin: 0 auto; flex-shrink: 0; }
      .pea-dc-a4-sheet {
        width: 794px; min-height: 1122px; height: 1122px; background: #ffffff !important; color: #000000 !important;
        padding: 34px 54px 42px 62px; box-sizing: border-box;
        box-shadow: 0 8px 26px rgba(15, 23, 42, 0.18);
        font-family: 'Sarabun', 'TH Sarabun New', 'TH SarabunPSK', sans-serif;
        font-size: 17.4px; line-height: 1.58; position: absolute; top: 0; left: 0; overflow: hidden;
        transform-origin: top left; flex-shrink: 0;
      }
      .pea-dc-p1-header { text-align: center; line-height: 1.35; }
      .pea-dc-logo-center { display: flex; justify-content: center; margin-bottom: 6px; }
      .pea-dc-logo-img { height: 84px; width: auto; object-fit: contain; }
      .pea-dc-office-title { font-size: 23px; font-weight: 700; color: #000000; }
      .pea-dc-office-sub { font-size: 16.5px; font-weight: 700; color: #000000; }
      .pea-dc-office-web { font-size: 14.5px; font-weight: 400; color: #000000; }
      .pea-dc-doc-title-wrap { text-align: center; margin-top: 12px; margin-bottom: 12px; }
      .pea-dc-doc-title { font-size: 20px; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
      .pea-dc-write-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; margin-bottom: 10px; font-size: 17.4px; }
      .pea-dc-write-row { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: flex-end; }
      .pea-dc-para { text-align: left; word-break: break-word; margin-top: 6px; }
      .pea-dc-indent { text-indent: 64px; }
      .pea-dc-indent-sub { text-indent: 90px; }
      .pea-dc-clause { margin-top: 8px; }
      .pea-dc-clause-hdr { text-indent: 64px; }
      .pea-dc-blank {
        display: inline-block; border-bottom: 1.25px dotted #334155; padding: 0 5px;
        line-height: 1.22; color: #0f172a; font-weight: 500; vertical-align: baseline; text-indent: 0;
      }
      .pea-dc-blank-center { text-align: center; }
      .pea-dc-blank-wide { max-width: 100%; }
      .pea-dc-role-highlight { color: #4c1d95; font-weight: 700; }

      /* Page 2 */
      .pea-dc-p2-top { text-align: center; margin-top: 18px; line-height: 1.45; }
      .pea-dc-p2-org { font-size: 20px; font-weight: 500; }
      .pea-dc-p2-num { font-size: 18.5px; }
      .pea-dc-sig-stack { margin-top: 56px; margin-left: 192px; display: flex; flex-direction: column; gap: 40px; }
      .pea-dc-sig-row { display: flex; flex-direction: column; gap: 6px; font-size: 17.5px; }
      .pea-dc-sig-line1, .pea-dc-sig-line2 { display: flex; align-items: baseline; gap: 6px; }
      .pea-dc-sig-line2 { padding-left: 52px; }
      .pea-dc-sig-dots {
        display: inline-block; width: 214px; height: 42px; border-bottom: 1.25px dotted #334155;
        position: relative; vertical-align: bottom;
      }
      .pea-dc-sig-img {
        position: absolute; left: 50%; bottom: 2px; transform: translateX(-50%);
        max-width: 192px; max-height: 52px; object-fit: contain; pointer-events: none;
      }
      .pea-dc-sig-paren-wrap { display: inline-flex; align-items: baseline; }
      .pea-dc-sig-name-dots {
        display: inline-block; width: 202px; border-bottom: 1.25px dotted #334155;
        text-align: center; font-weight: 500; line-height: 1.22;
      }
      .pea-dc-sig-role-wrap { display: inline-flex; align-items: baseline; gap: 4px; margin-left: 4px; }
      .pea-dc-sig-role-dots {
        display: inline-block; min-width: 118px; border-bottom: 1.25px dotted #334155;
        padding: 0 4px; font-weight: 500; line-height: 1.22;
      }

      /* Photo Pages (2 Photos per A4 Page) */
      .pea-dc-a4-photo-sheet { padding: 22px 48px 34px 48px; display: flex; flex-direction: column; }
      .pea-dc-photo-topnum { text-align: center; font-size: 15.5px; color: #334155; margin-bottom: 4px; }
      .pea-dc-photo-hdr { display: flex; align-items: center; gap: 14px; padding-bottom: 10px; border-bottom: 1.6px solid #000000; }
      .pea-dc-photo-hdr-logo { height: 56px; width: auto; object-fit: contain; }
      .pea-dc-photo-hdr-text { flex: 1; min-width: 0; }
      .pea-dc-photo-hdr-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .pea-dc-photo-hdr-title { font-size: 18.5px; font-weight: 700; }
      .pea-dc-photo-hdr-page { font-size: 14.5px; font-weight: 700; color: #475569; white-space: nowrap; }
      .pea-dc-photo-hdr-sub { font-size: 13.5px; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pea-dc-pgrid { flex: 1; display: grid; grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 16px; padding: 14px 0; }
      .pea-dc-pcard { border: 1.25px solid #334155; display: flex; flex-direction: column; overflow: hidden; background: #ffffff; }
      .pea-dc-pcard-imgbox { flex: 1; min-height: 0; background: #f8fafc; display: flex; align-items: center; justify-content: center; padding: 8px; overflow: hidden; }
      .pea-dc-pcard-imgbox img { max-width: 100%; max-height: 100%; object-fit: contain; }
      .pea-dc-pcard-cap { border-top: 1px solid #cbd5e1; padding: 7px 11px; font-size: 15.5px; line-height: 1.35; background: #ffffff; }
      .pea-dc-photo-ftr { border-top: 1px solid #94a3b8; padding-top: 7px; font-size: 12.5px; color: #334155; display: flex; justify-content: space-between; gap: 12px; }

      /* History rows */
      .pea-dc-hist-list { display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto; }
      .pea-dc-hist-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; background: #ffffff; display: flex; flex-direction: column; gap: 8px; }
      .pea-dc-hist-card.is-editing { border-color: #7c3aed; background: #faf5ff; }
      .pea-dc-hist-title { font-size: 13.5px; font-weight: 700; color: #0f172a; }
      .pea-dc-meta-line { font-size: 12px; color: #475569; font-variant-numeric: tabular-nums; }
      .pea-dc-job-title { font-size: 12px; font-weight: 700; color: #0f172a; }
      .pea-dc-job-sub { font-size: 11px; color: #475569; }

      /* Dark Mode Protection (UI adapts cleanly while A4 sheets remain pure white official paper) */
      html[data-pea-theme="dark"] .pea-dc-wrap { color: #f1f5f9; }
      html[data-pea-theme="dark"] .pea-dc-panel { background: #0f172a !important; border-color: #334155 !important; color: #f1f5f9 !important; }
      html[data-pea-theme="dark"] .pea-dc-sec { border-top-color: #334155 !important; }
      html[data-pea-theme="dark"] .pea-dc-sec-title,
      html[data-pea-theme="dark"] .pea-dc-lbl,
      html[data-pea-theme="dark"] .pea-dc-hist-title,
      html[data-pea-theme="dark"] .pea-dc-job-title { color: #f1f5f9 !important; }
      html[data-pea-theme="dark"] .pea-dc-meta-line,
      html[data-pea-theme="dark"] .pea-dc-job-sub { color: #cbd5e1 !important; }
      html[data-pea-theme="dark"] .pea-dc-inp,
      html[data-pea-theme="dark"] .pea-dc-ta,
      html[data-pea-theme="dark"] .pea-dc-sel { background: #1e293b !important; border-color: #475569 !important; color: #f8fafc !important; }
      html[data-pea-theme="dark"] .pea-dc-btn-ghost { background: #1e293b !important; border-color: #475569 !important; color: #e2e8f0 !important; }
      html[data-pea-theme="dark"] .pea-dc-sig-card,
      html[data-pea-theme="dark"] .pea-dc-photo-item,
      html[data-pea-theme="dark"] .pea-dc-hist-card { background: #1e293b !important; border-color: #334155 !important; color: #f1f5f9 !important; }
      html[data-pea-theme="dark"] .pea-dc-hist-card.is-editing { border-color: #a78bfa !important; background: #231942 !important; }
      html[data-pea-theme="dark"] .pea-dc-preview-stage { background: #334155 !important; }
      html[data-pea-theme="dark"] .pea-dc-a4-sheet,
      html[data-pea-theme="dark"] .pea-dc-pcard,
      html[data-pea-theme="dark"] .pea-dc-pcard-cap { background: #ffffff !important; color: #000000 !important; }

      /* Print Media Isolation (prevents absolute A4 sheets from overlapping or leaking onto screen) */
      #peaDcPrintMount { display: none; }
      @media print {
        @page { size: A4 portrait; margin: 0; }
        body > *:not(#peaDcPrintMount) { display: none !important; }
        html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
        #peaDcPrintMount {
          display: block !important; position: static !important; width: 210mm !important; margin: 0 !important;
        }
        #peaDcPrintMount .pea-dc-a4-sheet {
          position: relative !important; top: auto !important; left: auto !important; transform: none !important;
          width: 210mm !important; min-height: 296.5mm !important; height: 296.5mm !important;
          box-shadow: none !important; margin: 0 !important; page-break-after: always; break-after: page;
        }
        #peaDcPrintMount .pea-dc-a4-sheet:last-child {
          page-break-after: auto; break-after: auto;
        }
      }
    `;
    doc.head.appendChild(st);
  }

  // ================= UI Rendering & Live Sync Across Mounted Roots (index.html & page2.html) =================
  function getMountedElements() {
    const doc = root.document;
    if (!doc) return [];
    const out = [];
    state.mountedRoots.forEach((id) => {
      const el = doc.getElementById(id);
      if (el) out.push(el);
    });
    return out;
  }

  function rescaleA4PreviewInRoot(rootEl) {
    if (!rootEl) return;
    const hostWrap = rootEl.querySelector('.pea-dc-wrap');
    const hostW = rootEl.clientWidth || hostWrap?.clientWidth || 0;
    if (hostWrap) {
      hostWrap.classList.toggle('is-wide-host', hostW >= 1040);
    }
    const stage = rootEl.querySelector('[data-dc-role="preview-stage"]');
    if (!stage) return;
    const rawStageW = stage.clientWidth || (hostW > 0 ? hostW - 34 : 340);
    const availW = Math.max(220, rawStageW - 22);
    const scale = Math.min(1, Number((availW / 794).toFixed(4)));
    const scaledW = Math.ceil(794 * scale);
    const scaledH = Math.ceil(1122 * scale);
    stage.querySelectorAll('.pea-dc-scale-slot').forEach((slot) => {
      const sheet = slot.querySelector('.pea-dc-a4-sheet');
      if (!sheet) return;
      slot.style.width = `${scaledW}px`;
      slot.style.height = `${scaledH}px`;
      sheet.style.transform = `scale(${scale})`;
    });
  }

  function refreshLiveA4PreviewAllRoots() {
    const p1Html = buildDamageConsentPage1Html(state.form);
    const p2Html = buildDamageConsentPage2Html(state.form);
    const photoChunks = chunkPhotosForA4Pages(state.photos, PHOTOS_PER_A4_PAGE);
    const totalPages = 2 + photoChunks.length;

    const slotsHtml =
      `<div class="pea-dc-scale-slot">${p1Html}</div>` +
      `<div class="pea-dc-scale-slot">${p2Html}</div>` +
      photoChunks.map((ch) => `<div class="pea-dc-scale-slot">${buildSinglePhotoAttachmentPageHtml(state.form, ch)}</div>`).join('');

    getMountedElements().forEach((rootEl) => {
      const stage = rootEl.querySelector('[data-dc-role="preview-stage"]');
      if (stage) stage.innerHTML = slotsHtml;
      const badge = rootEl.querySelector('[data-dc-role="page-count-label"]');
      if (badge) {
        badge.textContent = `รวม ${totalPages} หน้า A4 (เอกสาร 2 หน้า${photoChunks.length ? ` · รูปภาพ ${state.photos.length} รูป / ${photoChunks.length} หน้า` : ''})`;
      }
      rescaleA4PreviewInRoot(rootEl);
    });
  }

  function syncFormInputsAcrossOtherRoots(originRootEl) {
    getMountedElements().forEach((rootEl) => {
      if (rootEl === originRootEl) return;
      rootEl.querySelectorAll('[data-dc-field]').forEach((inp) => {
        const k = inp.getAttribute('data-dc-field');
        if (!k) return;
        if (inp.type === 'checkbox') inp.checked = Boolean(state.form[k]);
        else inp.value = state.form[k] ?? '';
      });
    });
  }

  function updateSyncButtonIndicatorAllRoots() {
    getMountedElements().forEach((rootEl) => {
      const btn = rootEl.querySelector('[data-dc-action="sync-cloud"]');
      if (btn) {
        btn.disabled = state.isSyncingCloud;
        btn.textContent = state.isSyncingCloud ? '⏳ กำลังซิงค์...' : '🔄 ซิงค์ประวัติ';
      }
    });
  }

  function renderSignatureCardsHtml() {
    const readOnly = isViewerReadOnly();
    return SIGNER_SLOTS.map((sl) => {
      const sigUrl = state.form[sl.sigField] || '';
      const nameVal = state.form[sl.nameField] || '';
      const roleVal = sl.hasRole ? (state.form[sl.roleField] || '') : '';
      return (
        `<div class="pea-dc-sig-card" data-dc-sig-card="${sl.key}">` +
          `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">` +
            `<span style="font-size:12px;font-weight:700;color:#1e293b;">✍️ ${escapeHtml(sl.label)}</span>` +
            (sigUrl && !readOnly
              ? `<button type="button" class="pea-dc-btn pea-dc-btn-danger pea-dc-btn-sm" data-dc-action="clear-sig" data-dc-slot="${sl.key}">ล้างลายเซ็น</button>`
              : '') +
          `</div>` +
          `<div class="pea-dc-sig-thumb" role="button" tabindex="0" aria-label="เซ็นชื่ออิเล็กทรอนิกส์ ${escapeHtml(sl.label)}" data-dc-action="open-sig-pad" data-dc-slot="${sl.key}">` +
            (sigUrl
              ? `<img src="${escapeHtml(sigUrl)}" alt="ลายเซ็น ${escapeHtml(sl.label)}">`
              : `<span style="font-size:12px;color:#64748b;font-weight:600;">${readOnly ? 'ไม่มีลายเซ็น' : 'แตะเพื่อเซ็นอิเล็กทรอนิกส์ / อัปโหลดลายเซ็น'}</span>`) +
          `</div>` +
          `<input type="text" class="pea-dc-inp" data-dc-field="${sl.nameField}" value="${escapeHtml(nameVal)}" placeholder="ชื่อ-นามสกุลในวงเล็บ (เช่น นายXXXXXX XXXXXX)" ${readOnly ? 'disabled' : ''}>` +
          (sl.hasRole
            ? `<input type="text" class="pea-dc-inp" data-dc-field="${sl.roleField}" value="${escapeHtml(roleVal)}" placeholder="ในฐานะ (เช่น ผู้ขับขี่ / เจ้าของรถ)" ${readOnly ? 'disabled' : ''}>`
            : '') +
        `</div>`
      );
    }).join('');
  }

  function renderPhotoCardsHtml() {
    const readOnly = isViewerReadOnly();
    if (!state.photos.length) {
      return (
        '<div style="padding:14px;border:1px dashed #cbd5e1;border-radius:11px;text-align:center;font-size:12px;color:#64748b;background:#f8fafc;">' +
          'ยังไม่มีรูปภาพแนบท้าย (เพิ่มได้สูงสุด 6 รูป · จัดเรียงอัตโนมัติ 2 รูปต่อหน้ากระดาษ A4)' +
        '</div>'
      );
    }
    return (
      '<div class="pea-dc-photo-grid">' +
        state.photos
          .map((ph, idx) => {
            const pageNo = Math.floor(idx / PHOTOS_PER_A4_PAGE) + 1;
            return (
              `<div class="pea-dc-photo-item" data-dc-photo-idx="${idx}">` +
                '<div class="pea-dc-photo-box">' +
                  (ph.dataUrl
                    ? `<img src="${escapeHtml(ph.dataUrl)}" alt="รูปประกอบที่ ${idx + 1}">`
                    : '<span style="font-size:11px;color:#64748b;">รูปบนคลาวด์</span>') +
                  `<span style="position:absolute;top:6px;left:6px;background:rgba(15,23,42,0.78);color:#fff;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:6px;">ภาพที่ ${idx + 1} · แผ่นภาพ ${pageNo}</span>` +
                '</div>' +
                '<div style="padding:8px;display:flex;flex-direction:column;gap:6px;">' +
                  `<input type="text" class="pea-dc-inp" style="padding:5px 8px;font-size:11.5px;" data-dc-photo-caption="${idx}" value="${escapeHtml(ph.caption)}" placeholder="คำบรรยายภาพที่ ${idx + 1}..." ${readOnly ? 'disabled' : ''}>` +
                  (!readOnly
                    ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;">' +
                        '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
                          `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="move-photo" data-dc-idx="${idx}" data-dc-dir="-1" ${idx === 0 ? 'disabled' : ''} aria-label="เลื่อนรูปที่ ${idx + 1} ขึ้น">◀</button>` +
                          `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="move-photo" data-dc-idx="${idx}" data-dc-dir="1" ${idx === state.photos.length - 1 ? 'disabled' : ''} aria-label="เลื่อนรูปที่ ${idx + 1} ลง">▶</button>` +
                          `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="replace-photo" data-dc-idx="${idx}">เปลี่ยน</button>` +
                          `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" style="color:#6b21a8;border-color:#d8b4fe;background:#faf5ff;" data-dc-action="redact-idcard-photo" data-dc-idx="${idx}" title="คาดทับช่องศาสนา/หมู่โลหิต และประทับลายน้ำขวางกรณีเป็นรูปถ่ายบัตร">🪪 คาดปิดข้อมูลอ่อนไหว</button>` +
                        '</div>' +
                        `<button type="button" class="pea-dc-btn pea-dc-btn-danger pea-dc-btn-sm" data-dc-action="remove-photo" data-dc-idx="${idx}">ลบ</button>` +
                      '</div>'
                    : '') +
                '</div>' +
              '</div>'
            );
          })
          .join('') +
      '</div>'
    );
  }

  function renderCitizenIdValidationBadgeHtml(citizenIdVal) {
    const raw = String(citizenIdVal || '').trim();
    if (!raw) return '<div data-dc-role="citizen-id-status" style="font-size:11px;color:#64748b;margin-top:3px;">ตรวจหลักเลขบัตร ปชช. 13 หลัก (Mod-11) อัตโนมัติ</div>';
    if (root.PeaFieldSuite && typeof root.PeaFieldSuite.validateThaiCitizenId === 'function') {
      const res = root.PeaFieldSuite.validateThaiCitizenId(raw);
      const color = res.valid ? '#15803d' : (res.reason === 'incomplete' ? '#b45309' : '#be123c');
      return `<div data-dc-role="citizen-id-status" style="font-size:11.5px;font-weight:700;color:${color};margin-top:3px;">${escapeHtml(res.message)}</div>`;
    }
    return '<div data-dc-role="citizen-id-status"></div>';
  }

  function renderHistorySectionHtml() {
    const items = getVisibleSavedConsents();
    const readOnly = isViewerReadOnly();
    if (!items.length) {
      return (
        '<div style="padding:18px;border:1px dashed #cbd5e1;border-radius:12px;text-align:center;font-size:12.5px;color:#64748b;background:#f8fafc;">' +
          (state.historySearch || state.historyClaimFilter !== 'all'
            ? 'ไม่พบประวัติหนังสือยินยอมชดใช้ที่ตรงกับตัวกรอง/คำค้นหา'
            : 'ยังไม่มีประวัติหนังสือยินยอมชดใช้ที่บันทึกไว้ · เมื่อกดบันทึก ข้อมูลจะซิงค์ให้ทีมงานในสาขาเห็นและแก้ไขภายหลังได้') +
        '</div>'
      );
    }
    return (
      '<div class="pea-dc-hist-list">' +
        items
          .map((item) => {
            const isEditing = state.editingRecordId && state.editingRecordId === item.id;
            const dateLabel = [item.docDay, item.docMonth, item.docYear ? `พ.ศ. ${item.docYear}` : ''].filter(Boolean).join(' ') || '-';
            const amtDisp = item.propertyDamageAmount ? `${formatAmountNumberDisplay(item.propertyDamageAmount)} บาท` : 'เรียกเก็บภายหลัง';
            const photoCount = Number(item.photoCount || 0) || 0;
            const defaultOwnerTitle = buildPureDefaultOfficeHeaderForBranch(item.ownerGroup || 'กฟส.บึง').officeHeaderTitle;
            const customHdrBadge =
              item.officeHeaderTitle && item.officeHeaderTitle !== defaultOwnerTitle
                ? ` · หัวกระดาษ: ${escapeHtml(item.officeHeaderTitle)}`
                : '';
            const claimMeta = root.PeaFieldSuite?.getClaimStatusMeta
              ? root.PeaFieldSuite.getClaimStatusMeta(item.claimStatus)
              : { label: '⏳ รอประเมินราคา', bg: '#fef3c7', fg: '#92400e', border: '#fcd34d' };
            const normalizedClaimKey = root.PeaFieldSuite?.normalizeClaimStatus
              ? root.PeaFieldSuite.normalizeClaimStatus(item.claimStatus)
              : (item.claimStatus || 'pending_estimate');
            const hasUnpurgedEvidence =
              !item.pdpaEvidencePurgedAt &&
              (photoCount > 0 || (item.citizenId && !/[Xx*]/.test(String(item.citizenId))));
            const canPurgeSettled = !readOnly && !item.__archiveBucket && normalizedClaimKey === 'paid_closed' && hasUnpurgedEvidence;
            const purgedBadge = item.pdpaEvidencePurgedAt
              ? '<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:700;background:#ecfdf5;color:#166534;border:1px solid #86efac;">🔒 ล้างรูป/พรางเลขบัตรหลังปิดคดีแล้ว</span>'
              : '';
            const archiveBadge = item.__archiveBucket
              ? `<span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:700;background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;margin-left:6px;">🗄️ คลัง ${escapeHtml(item.__archiveBucket)}</span>`
              : '';
            return (
              `<div class="pea-dc-hist-card${isEditing ? ' is-editing' : ''}" data-dc-record-id="${escapeHtml(item.id)}">` +
                '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                  '<div style="min-width:0;flex:1;">' +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                      `<div class="pea-dc-hist-title">${escapeHtml(item.fullName || 'ไม่ระบุชื่อผู้ยินยอม')}${item.vehiclePlate ? ` · ทะเบียน ${escapeHtml(item.vehiclePlate)}` : ''}</div>` +
                      `<button type="button" data-dc-action="cycle-claim-status" data-dc-id="${escapeHtml(item.id)}" ${readOnly || item.__archiveBucket ? 'disabled' : ''} title="คลิกเพื่อสลับสถานะเคลม/การชำระเงิน" style="display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;background:${claimMeta.bg};color:${claimMeta.fg};border:1px solid ${claimMeta.border};cursor:${readOnly || item.__archiveBucket ? 'default' : 'pointer'};font-family:Sarabun,sans-serif;">${escapeHtml(claimMeta.label)}${item.claimRefNote ? ` · ${escapeHtml(item.claimRefNote)}` : ''}</button>` +
                      purgedBadge +
                      archiveBadge +
                    '</div>' +
                    `<div class="pea-dc-meta-line">${escapeHtml(item.ownerGroup || 'กฟส.บึง')}${customHdrBadge} · วันที่ ${escapeHtml(dateLabel)} · ยอดชดใช้: ${escapeHtml(amtDisp)} · รูปภาพ ${photoCount} รูป</div>` +
                    (item.incidentLocation
                      ? `<div class="pea-dc-meta-line" style="margin-top:2px;">เหตุเกิดที่: ${escapeHtml(String(item.incidentLocation).slice(0, 120))}</div>`
                      : '') +
                    (item.updatedBy || item.savedAtText
                      ? `<div class="pea-dc-meta-line" style="margin-top:2px;color:#64748b;">บันทึกล่าสุด${item.updatedBy ? `โดย ${escapeHtml(item.updatedBy)}` : ''}${item.savedAtText ? ` · ${escapeHtml(item.savedAtText)}` : ''}</div>`
                      : '') +
                  '</div>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
                    `<button type="button" class="pea-dc-btn pea-dc-btn-purple pea-dc-btn-sm" data-dc-action="edit-record" data-dc-id="${escapeHtml(item.id)}">${readOnly ? '👁️ เปิดดู' : '✏️ แก้ไข'}</button>` +
                    `<button type="button" class="pea-dc-btn pea-dc-btn-blue pea-dc-btn-sm" data-dc-action="pdf-record" data-dc-id="${escapeHtml(item.id)}">📄 PDF</button>` +
                    `<button type="button" class="pea-dc-btn pea-dc-btn-teal pea-dc-btn-sm" data-dc-action="share-pdf-record" data-dc-id="${escapeHtml(item.id)}" title="แชร์ไฟล์ PDF เข้า LINE หรือแอปอื่น">📤 แชร์ PDF</button>` +
                    `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="copy-record" data-dc-id="${escapeHtml(item.id)}">📋 คัดลอก</button>` +
                    `<button type="button" class="pea-dc-btn pea-dc-btn-line pea-dc-btn-sm" data-dc-action="line-record" data-dc-id="${escapeHtml(item.id)}">💬 ส่งไลน์</button>` +
                    (canPurgeSettled
                      ? `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" style="border-color:#86efac;color:#166534;background:#f0fdf4;" data-dc-action="purge-settled-evidence" data-dc-id="${escapeHtml(item.id)}" title="ลบรูปหลักฐานบนคลาวด์และพรางเลขบัตร 13 หลักหลังชำระหนี้ครบและพ้นระยะเก็บรักษาตาม PDPA ม.37(3)">🔒 ล้างรูป/พรางบัตร (ปิดคดี)</button>`
                      : '') +
                    (!readOnly && !item.__archiveBucket
                      ? `<button type="button" class="pea-dc-btn pea-dc-btn-danger pea-dc-btn-sm" data-dc-action="delete-record" data-dc-id="${escapeHtml(item.id)}">🗑️ ลบ</button>`
                      : '') +
                  '</div>' +
                '</div>' +
              '</div>'
            );
          })
          .join('') +
      '</div>'
    );
  }

  function renderHistorySectionAllRoots() {
    const count = getVisibleSavedConsents().length;
    const html = renderHistorySectionHtml();
    getMountedElements().forEach((rootEl) => {
      const box = rootEl.querySelector('[data-dc-role="history-box"]');
      if (box) box.innerHTML = html;
      const cnt = rootEl.querySelector('[data-dc-role="history-count"]');
      if (cnt) cnt.textContent = `(${count} รายการ)`;
    });
  }

  function renderPhotosAndSignaturesAllRoots() {
    const sigHtml = renderSignatureCardsHtml();
    const photoHtml = renderPhotoCardsHtml();
    getMountedElements().forEach((rootEl) => {
      const sigBox = rootEl.querySelector('[data-dc-role="sig-cards-box"]');
      if (sigBox) sigBox.innerHTML = sigHtml;
      const photoBox = rootEl.querySelector('[data-dc-role="photo-cards-box"]');
      if (photoBox) photoBox.innerHTML = photoHtml;
      const photoCnt = rootEl.querySelector('[data-dc-role="photo-count-text"]');
      if (photoCnt) photoCnt.textContent = `${state.photos.length}/${MAX_PHOTOS} รูป (2 รูป/หน้า A4 · เก็บบนคลาวด์แบบ Private)`;
      const addBtn = rootEl.querySelector('[data-dc-action="add-photos"]');
      if (addBtn) addBtn.disabled = isViewerReadOnly() || state.photos.length >= MAX_PHOTOS;
      const camBtn = rootEl.querySelector('[data-dc-action="camera-photo"]');
      if (camBtn) camBtn.disabled = isViewerReadOnly() || state.photos.length >= MAX_PHOTOS;
    });
  }

  function buildWorkspaceHtml() {
    const f = state.form;
    const readOnly = isViewerReadOnly();
    const dis = readOnly ? 'disabled' : '';
    const suite = root.PeaFieldSuite || null;
    const monthOptions = THAI_FULL_MONTHS.map(
      (m) => `<option value="${escapeHtml(m)}"${f.docMonth === m ? ' selected' : ''}>${escapeHtml(m)}</option>`
    ).join('');
    const roleChips = ACTOR_ROLE_PRESETS.map(
      (r) =>
        `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="pick-role" data-dc-role-val="${escapeHtml(r)}" ${dis}>${escapeHtml(r)}</button>`
    ).join('');

    const jobs = state.sourceJobPickerOpen ? collectRecentJobsForQuickFill() : [];
    const qJob = String(state.sourceJobSearch || '').trim().toLowerCase();
    const filteredJobs = qJob
      ? jobs.filter((j) => `${j.badge} ${j.title} ${j.location} ${j.dateTime} ${j.cause}`.toLowerCase().includes(qJob))
      : jobs;

    function renderJobPickerItemsHtml(jobList) {
      if (!jobList.length) {
        const emptyMsg = qJob && jobs.length > 0 ? 'ไม่พบใบงานที่ตรงกับคำค้นหา' : 'ยังไม่มีรายการใบงานในเครื่อง';
        return `<div style="font-size:11.5px;color:#64748b;padding:8px;text-align:center;">${emptyMsg}</div>`;
      }
      return jobList
        .map(
          (j, idx) =>
            `<button type="button" class="pea-dc-btn pea-dc-btn-ghost" style="justify-content:flex-start;text-align:left;white-space:normal;height:auto;padding:7px 10px;" data-dc-action="apply-source-job" data-dc-job-idx="${idx}" data-dc-job-key="${escapeHtml(j.key)}">` +
              `<div><div class="pea-dc-job-title">[${escapeHtml(j.badge)}] ${escapeHtml(j.title)}</div>` +
              `<div class="pea-dc-job-sub">${escapeHtml([j.dateTime, j.location].filter(Boolean).join(' · '))}</div></div>` +
            '</button>'
        )
        .join('');
    }

    const irRecords = state.incidentPickerOpen && suite?.listCrossDocumentRecords
      ? suite.listCrossDocumentRecords('ir')
      : [];
    const jobMaterials = state.materialPickerOpen && suite?.collectMaterialsFromJobsForConsent
      ? suite.collectMaterialsFromJobsForConsent()
      : [];
    const damagePresets = suite?.PEA_DAMAGE_PRESET_PACKAGES || [];
    const shiftInfo = suite?.getActiveShiftStaffSuggestions
      ? suite.getActiveShiftStaffSuggestions(f.ownerGroup || getActiveOfficeBranch())
      : { shiftCode: '', staff: [] };
    const watermarkOn = getConsentCaseWatermarkEnabled();
    const archiveBuckets = suite?.listArchiveBuckets ? suite.listArchiveBuckets('dc') : [];
    const claimStatuses = suite?.CLAIM_STATUS_META
      ? Object.values(suite.CLAIM_STATUS_META)
      : [
          { key: 'pending_estimate', label: '⏳ รอประเมินราคา', shortLabel: 'รอประเมิน' },
          { key: 'invoiced_insurance', label: '📄 แจ้งหนี้/ส่งประกันแล้ว', shortLabel: 'ส่งประกัน/แจ้งหนี้' },
          { key: 'paid_closed', label: '✅ ชำระเงินครบแล้ว', shortLabel: 'ชำระครบแล้ว' },
          { key: 'overdue_legal', label: '⚠️ ค้างชำระ/ส่งนิติกร', shortLabel: 'ค้างชำระ/นิติกร' }
        ];
    const claimSelectOptions = claimStatuses
      .map((cs) => `<option value="${escapeHtml(cs.key)}"${(f.claimStatus || 'pending_estimate') === cs.key ? ' selected' : ''}>${escapeHtml(cs.label)}</option>`)
      .join('');
    const claimFilterChips = [
      { key: 'all', label: 'ทั้งหมด' },
      ...claimStatuses.map((c) => ({ key: c.key, label: c.label }))
    ]
      .map(
        (cf) =>
          `<button type="button" class="pea-dc-btn ${state.historyClaimFilter === cf.key ? 'pea-dc-btn-purple' : 'pea-dc-btn-ghost'} pea-dc-btn-sm" data-dc-action="filter-claim-status" data-dc-claim-filter="${escapeHtml(cf.key)}">${escapeHtml(cf.label)}</button>`
      )
      .join('');

    const defaultBranchTitle = buildPureDefaultOfficeHeaderForBranch(f.ownerGroup || 'กฟส.บึง').officeHeaderTitle;
    const activeHeaderNote =
      f.officeHeaderTitle && f.officeHeaderTitle !== defaultBranchTitle
        ? ` · หัวกระดาษ: ${escapeHtml(f.officeHeaderTitle)}`
        : '';

    return (
      '<div class="pea-dc-wrap">' +
        // Top Header & Primary Actions
        '<div class="pea-dc-panel" style="margin-bottom:14px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              `<img src="${escapeHtml(getLogoSrcForDom())}" alt="PEA" class="pea-dc-logo-img" style="height:42px;width:auto;" onerror="this.onerror=null;this.src='${escapeHtml(FALLBACK_PEA_LOGO_SVG)}';">` +
              '<div>' +
                '<h2 style="font-size:16px;font-weight:700;color:#4c1d95;margin:0;">หนังสือยินยอมชดใช้ค่าเสียหาย (ขนาด A4 มาตรฐาน กฟภ.)</h2>' +
                `<div class="pea-dc-meta-line">สังกัด: ${escapeHtml(f.ownerGroup)}${activeHeaderNote}${state.editingRecordId ? ' · กำลังแก้ไขรายการเดิม (มีระบบป้องกันบันทึกทับข้ามเครื่อง)' : ' · สร้างเอกสารใหม่ พร้อมสแกนบัตร/ทะเบียน ลายเซ็นอิเล็กทรอนิกส์ และรูปถ่าย 6 รูป'}</div>` +
              '</div>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:7px;">' +
              (!readOnly
                ? `<button type="button" class="pea-dc-btn pea-dc-btn-purple" data-dc-action="save-record">💾 ${state.editingRecordId ? 'บันทึกการแก้ไข' : 'บันทึกหนังสือ'}</button>`
                : '') +
              (state.editingRecordId && !readOnly
                ? '<button type="button" class="pea-dc-btn pea-dc-btn-ghost" data-dc-action="save-as-new">➕ บันทึกเป็นใบใหม่</button>'
                : '') +
              '<button type="button" class="pea-dc-btn pea-dc-btn-blue" data-dc-action="export-pdf">📄 ส่งออก PDF (A4)</button>' +
              '<button type="button" class="pea-dc-btn pea-dc-btn-ghost" data-dc-action="copy-text">📋 คัดลอกข้อความ</button>' +
              '<button type="button" class="pea-dc-btn pea-dc-btn-line" data-dc-action="send-line">💬 ส่งไลน์</button>' +
              '<button type="button" class="pea-dc-btn pea-dc-btn-ghost" data-dc-action="print-a4">🖨️ พิมพ์ A4</button>' +
              (!readOnly
                ? '<button type="button" class="pea-dc-btn pea-dc-btn-ghost" data-dc-action="reset-new">📄 เริ่มใบใหม่</button>' +
                  '<button type="button" class="pea-dc-btn pea-dc-btn-danger" data-dc-action="clear-form-and-photos">🧹 ล้างข้อมูลและรูปที่เพิ่ม</button>'
                : '') +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="pea-dc-grid">' +
          // LEFT COLUMN: Form Inputs, 4 Electronic Signatures, 6 Photos
          '<div class="pea-dc-panel">' +
            // Section 0: Office Header & Place/Date
            '<div class="pea-dc-sec">' +
              '<div class="pea-dc-sec-title">' +
                '<span>1. หัวกระดาษสำนักงาน กฟภ. · สถานที่และวันที่ทำหนังสือ</span>' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                  `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="set-today" ${dis}>📅 วันนี้</button>` +
                  `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-office-hdr">${state.officeHeaderExpanded ? '🔼 ย่อตั้งค่าหัวกระดาษ' : '🏢 เปลี่ยนหัวกระดาษการไฟฟ้า / กลุ่มอื่น'}</button>` +
                '</div>' +
              '</div>' +
              (state.officeHeaderExpanded
                ? (() => {
                    const officeGroups = collectAvailableOfficeGroups();
                    const curPreset = f.officeGroupPreset || f.ownerGroup || 'กฟส.บึง';
                    const isCustomPreset = curPreset === '__CUSTOM__' || !officeGroups.includes(curPreset);
                    const officeGroupOptions =
                      officeGroups
                        .map(
                          (g) =>
                            `<option value="${escapeHtml(g)}"${!isCustomPreset && curPreset === g ? ' selected' : ''}>🏢 ${escapeHtml(g)} (${escapeHtml(expandPeaShortGroupToFullTitle(g))})</option>`
                        )
                        .join('') +
                      `<option value="__CUSTOM__"${isCustomPreset ? ' selected' : ''}>✏️ กำหนดเอง / พิมพ์ชื่อการไฟฟ้ากลุ่มอื่น...</option>`;
                    return (
                      '<div style="padding:11px;border:1px solid #d8b4fe;border-radius:11px;background:#faf5ff;margin-bottom:10px;display:flex;flex-direction:column;gap:8px;">' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                          '<label class="pea-dc-lbl" style="margin:0;color:#581c87;">🏢 เลือกหัวกระดาษการไฟฟ้า (เปลี่ยนเป็นกลุ่ม/สาขาอื่นได้)</label>' +
                          (!readOnly
                            ? '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="reset-office-hdr">🔄 คืนค่าเริ่มต้นของกลุ่ม</button>'
                            : '') +
                        '</div>' +
                        `<select class="pea-dc-sel" data-dc-role="office-preset-select" aria-label="เลือกหัวกระดาษการไฟฟ้า" ${dis}>${officeGroupOptions}</select>` +
                        '<div class="pea-dc-row2">' +
                          `<div><label class="pea-dc-lbl">ชื่อการไฟฟ้าบนหัวกระดาษ (แก้ไขพิมพ์เองได้)</label><input type="text" class="pea-dc-inp" data-dc-field="officeHeaderTitle" value="${escapeHtml(f.officeHeaderTitle)}" placeholder="เช่น การไฟฟ้าส่วนภูมิภาคอำเภอศรีราชา" ${dis}></div>` +
                          `<div><label class="pea-dc-lbl">เว็บไซต์</label><input type="text" class="pea-dc-inp" data-dc-field="officeWebsiteLine" value="${escapeHtml(f.officeWebsiteLine)}" placeholder="http://www.pea.co.th" ${dis}></div>` +
                        '</div>' +
                        `<div><label class="pea-dc-lbl">ที่อยู่สำนักงาน (เว้นว่างได้หากไม่ต้องการแสดงบนหัวกระดาษ)</label><input type="text" class="pea-dc-inp" data-dc-field="officeAddressLine" value="${escapeHtml(f.officeAddressLine)}" placeholder="พิมพ์ที่อยู่ของการไฟฟ้ากลุ่มนี้ หรือเว้นว่างไว้..." ${dis}></div>` +
                        `<div><label class="pea-dc-lbl">โทรศัพท์ / Fax (เว้นว่างได้หากไม่ต้องการแสดง)</label><input type="text" class="pea-dc-inp" data-dc-field="officePhoneFaxLine" value="${escapeHtml(f.officePhoneFaxLine)}" placeholder="เช่น โทรศัพท์ : ๐ ๓๘... Fax : ๐ ๓๘... หรือเว้นว่างไว้" ${dis}></div>` +
                      '</div>'
                    );
                  })()
                : '') +
              '<div class="pea-dc-row4">' +
                `<div><label class="pea-dc-lbl">เขียนที่</label><input type="text" class="pea-dc-inp" data-dc-field="writtenAt" value="${escapeHtml(f.writtenAt)}" placeholder="เช่น การไฟฟ้าส่วนภูมิภาค..." ${dis}></div>` +
                `<div><label class="pea-dc-lbl">วันที่</label><input type="text" class="pea-dc-inp" data-dc-field="docDay" value="${escapeHtml(f.docDay)}" placeholder="เช่น 23" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">เดือน</label><select class="pea-dc-sel" data-dc-field="docMonth" ${dis}><option value="">-- เลือกเดือน --</option>${monthOptions}</select></div>` +
                `<div><label class="pea-dc-lbl">พ.ศ.</label><input type="text" class="pea-dc-inp" data-dc-field="docYear" value="${escapeHtml(f.docYear)}" placeholder="เช่น 2569" ${dis}></div>` +
              '</div>' +
            '</div>' +

            // Section 2: Consenter Identity & Vehicle + AI/Offline OCR & 13-digit Thai ID Validator [ข้อ 10]
            '<div class="pea-dc-sec">' +
              '<div class="pea-dc-sec-title">' +
                '<span>2. ข้อมูลผู้ยินยอมชดใช้ค่าเสียหาย และยานพาหนะ</span>' +
                (!readOnly
                  ? '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                      `<button type="button" class="pea-dc-btn pea-dc-btn-purple pea-dc-btn-sm" data-dc-action="scan-ocr-image" ${state.isScanningOcr ? 'disabled' : ''}>${state.isScanningOcr ? '⏳ กำลังสแกนบัตร/ทะเบียน...' : '📷 สแกนบัตร ปชช./ทะเบียนรถ (AI)'}</button>` +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-ocr-paste">📋 วางข้อความบัตร/ทะเบียน</button>' +
                    '</div>'
                  : '') +
              '</div>' +
              '<input type="file" accept="image/*" style="display:none;" data-dc-role="ocr-file-input">' +
              (state.ocrPasteOpen && !readOnly
                ? '<div style="padding:10px;border:1px solid #c4b5fd;border-radius:10px;background:#faf5ff;margin-bottom:10px;display:flex;flex-direction:column;gap:7px;">' +
                    '<div style="font-size:12px;font-weight:700;color:#5b21b6;">📋 วางข้อความจากบัตรประชาชน / ไลน์ตำรวจ / ทะเบียนรถ (ทำงานได้แม้ออฟไลน์)</div>' +
                    `<textarea rows="2" class="pea-dc-ta" data-dc-role="ocr-paste-textarea" placeholder="เช่น นายสมชาย ใจดี เลขบัตร 1-2001-00123-45-3 บ้านเลขที่ 88/2 หมู่ 4 ต.บึง อ.ศรีราชา จ.ชลบุรี รถกระบะอีซูซุ ทะเบียน กข 1234 ชลบุรี">${escapeHtml(state.ocrPasteText)}</textarea>` +
                    '<div style="display:flex;justify-content:flex-end;gap:6px;">' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-ocr-paste">ปิด</button>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-purple pea-dc-btn-sm" data-dc-action="apply-ocr-paste">✨ แยกข้อมูลลงช่องอัตโนมัติ</button>' +
                    '</div>' +
                  '</div>'
                : '') +
              '<div class="pea-dc-row2" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">ข้าพเจ้า (ชื่อ-นามสกุล)</label><input type="text" class="pea-dc-inp" data-dc-field="fullName" value="${escapeHtml(f.fullName)}" placeholder="เช่น นายXXXXXX XXXXXX" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">เลขที่บัตรประจำตัวประชาชน</label><input type="text" class="pea-dc-inp" data-dc-field="citizenId" inputmode="numeric" maxlength="20" value="${escapeHtml(f.citizenId)}" placeholder="เลข 13 หลัก" ${dis}>${renderCitizenIdValidationBadgeHtml(f.citizenId)}</div>` +
              '</div>' +
              '<div class="pea-dc-row4" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">ที่อยู่ (บ้านเลขที่)</label><input type="text" class="pea-dc-inp" data-dc-field="houseNo" value="${escapeHtml(f.houseNo)}" placeholder="เช่น XX/X" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">หมู่ที่</label><input type="text" class="pea-dc-inp" data-dc-field="moo" value="${escapeHtml(f.moo)}" placeholder="เช่น X" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">ถนน</label><input type="text" class="pea-dc-inp" data-dc-field="road" value="${escapeHtml(f.road)}" placeholder="-" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">ซอย</label><input type="text" class="pea-dc-inp" data-dc-field="soi" value="${escapeHtml(f.soi)}" placeholder="-" ${dis}></div>` +
              '</div>' +
              '<div class="pea-dc-row3" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">ตำบล / แขวง</label><input type="text" class="pea-dc-inp" data-dc-field="tambon" value="${escapeHtml(f.tambon)}" placeholder="ระบุตำบล" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">อำเภอ / เขต</label><input type="text" class="pea-dc-inp" data-dc-field="amphoe" value="${escapeHtml(f.amphoe)}" placeholder="ระบุอำเภอ" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">จังหวัด</label><input type="text" class="pea-dc-inp" data-dc-field="province" value="${escapeHtml(f.province)}" placeholder="ระบุจังหวัด" ${dis}></div>` +
              '</div>' +
              '<div style="margin-bottom:9px;">' +
                '<label class="pea-dc-lbl">ในฐานะ</label>' +
                `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">${roleChips}</div>` +
                `<input type="text" class="pea-dc-inp" data-dc-field="actorRole" value="${escapeHtml(f.actorRole)}" placeholder="เช่น ผู้ขับขี่ / เจ้าของรถ / ผู้รับมอบอำนาจ" ${dis}>` +
              '</div>' +
              '<div class="pea-dc-row2">' +
                `<div><label class="pea-dc-lbl">รถยนต์ยี่ห้อ</label><input type="text" class="pea-dc-inp" data-dc-field="vehicleBrand" value="${escapeHtml(f.vehicleBrand)}" placeholder="เช่น โตโยต้า / อีซูซุ" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">หมายเลขทะเบียน</label><input type="text" class="pea-dc-inp" data-dc-field="vehiclePlate" value="${escapeHtml(f.vehiclePlate)}" placeholder="เช่น กข XXXX ชลบุรี" ${dis}></div>` +
              '</div>' +
            '</div>' +

            // Section 3: Incident Details & Clauses 1 & 3 + Cross-Doc Pull [ข้อ 1], Presets/Materials [ข้อ 7], Claim Status [ข้อ 12]
            '<div class="pea-dc-sec">' +
              '<div class="pea-dc-sec-title">' +
                '<span>3. รายละเอียดเหตุการณ์ และจำนวนเงินค่าเสียหาย (ข้อ ๑ – ข้อ ๓)</span>' +
                (!readOnly
                  ? '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-teal pea-dc-btn-sm" data-dc-action="toggle-ir-picker">🔄 ดึงจากใบรายงานเหตุการณ์ (+รูป)</button>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-job-picker">📥 ดึงสถานที่/เวลาจากใบงาน</button>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="fill-gps">📍 ดึงพิกัด GPS</button>' +
                    '</div>'
                  : '') +
              '</div>' +
              (state.incidentPickerOpen && !readOnly
                ? '<div style="padding:10px;border:1px solid #99f6e4;border-radius:10px;background:#f0fdfa;margin-bottom:10px;display:flex;flex-direction:column;gap:7px;">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
                      '<span style="font-size:12px;font-weight:700;color:#0f766e;">🔄 เลือกใบรายงานเหตุการณ์ เพื่อโอนสถานที่ วันเวลา สาเหตุ และรูปถ่ายเข้าฟอร์มนี้</span>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-ir-picker">ปิด</button>' +
                    '</div>' +
                    (irRecords.length
                      ? '<div style="max-height:175px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;">' +
                          irRecords
                            .map((ir) => {
                              const irF = ir.form || ir;
                              const badge = ir.__isLiveDraft ? '[ร่างปัจจุบัน]' : `[${irF.workDate || irF.docDate || 'บันทึกแล้ว'}]`;
                              const title = String(irF.subject || irF.causeText || 'ใบรายงานเหตุการณ์').replace(/\s+/g, ' ').slice(0, 72);
                              const sub = String(irF.locationText || '').replace(/\s+/g, ' ').slice(0, 90);
                              return (
                                `<button type="button" class="pea-dc-btn pea-dc-btn-ghost" style="justify-content:flex-start;text-align:left;white-space:normal;height:auto;padding:7px 10px;" data-dc-action="apply-ir-handoff" data-dc-ir-id="${escapeHtml(ir.id)}">` +
                                  `<div><div class="pea-dc-job-title">${escapeHtml(badge)} ${escapeHtml(title)}</div>` +
                                  `<div class="pea-dc-job-sub">${escapeHtml(sub)}${ir.photoCount ? ` · 📷 ${ir.photoCount} รูป` : ''}</div></div>` +
                                '</button>'
                              );
                            })
                            .join('') +
                        '</div>'
                      : '<div style="font-size:11.5px;color:#64748b;padding:8px;text-align:center;">ยังไม่มีใบรายงานเหตุการณ์ที่บันทึกไว้ในเครื่อง</div>') +
                  '</div>'
                : '') +
              (state.sourceJobPickerOpen && !readOnly
                ? '<div style="padding:10px;border:1px solid #ddd6fe;border-radius:10px;background:#faf5ff;margin-bottom:10px;display:flex;flex-direction:column;gap:7px;">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
                      '<span style="font-size:12px;font-weight:700;color:#5b21b6;">เลือกใบงาน รับแจ้ง / TR-TL เพื่อดึงสถานที่และวันเวลาเกิดเหตุ</span>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-job-picker">ปิด</button>' +
                    '</div>' +
                    `<input type="text" class="pea-dc-inp" data-dc-role="job-picker-search" value="${escapeHtml(state.sourceJobSearch)}" placeholder="ค้นหาเลขงาน, สถานที่, สาเหตุ...">` +
                    `<div data-dc-role="job-picker-list" style="max-height:170px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;">${renderJobPickerItemsHtml(filteredJobs)}</div>` +
                  '</div>'
                : '') +
              '<div style="margin-bottom:9px;">' +
                '<label class="pea-dc-lbl">ตามที่ข้าพเจ้าได้ (ลักษณะเหตุการณ์)</label>' +
                `<input type="text" class="pea-dc-inp" data-dc-field="incidentActionDesc" value="${escapeHtml(f.incidentActionDesc)}" placeholder="เช่น ขับขี่รถยนต์เสียหลักเฉี่ยวชนเสาไฟฟ้าและอุปกรณ์ระบบจำหน่ายของการไฟฟ้าส่วนภูมิภาค" ${dis}>` +
              '</div>' +
              '<div style="margin-bottom:9px;">' +
                '<label class="pea-dc-lbl">เหตุเกิดที่ (สถานที่เกิดเหตุ / พิกัด GPS)</label>' +
                `<textarea rows="2" class="pea-dc-ta" data-dc-field="incidentLocation" placeholder="ระบุบริเวณถนน หมู่บ้าน ตำบล หรือพิกัด GPS..." ${dis}>${escapeHtml(f.incidentLocation)}</textarea>` +
              '</div>' +
              '<div class="pea-dc-row2" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">เมื่อวันที่ / เวลาเกิดเหตุ</label><input type="text" class="pea-dc-inp" data-dc-field="incidentDateTime" value="${escapeHtml(f.incidentDateTime)}" placeholder="เช่น 23 ธ.ค. 2569 เวลา 14.30 น." ${dis}></div>` +
                `<div><label class="pea-dc-lbl">ทำให้ (ผลความเสียหาย)</label><input type="text" class="pea-dc-inp" data-dc-field="damageSummaryResult" value="${escapeHtml(f.damageSummaryResult)}" placeholder="เช่น ทรัพย์สินของการไฟฟ้าส่วนภูมิภาคเสียหาย" ${dis}></div>` +
              '</div>' +
              (!readOnly && damagePresets.length
                ? '<div style="margin-bottom:9px;padding:9px 10px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
                      '<span style="font-size:11.5px;font-weight:700;color:#334155;">⚡ ชุดรายการความเสียหายมาตรฐาน กฟภ. (แตะเลือกกรอกข้อ ๑. อัตโนมัติ)</span>' +
                      '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="toggle-mat-picker">📦 ดึงพัสดุจากใบงานช่าง</button>' +
                    '</div>' +
                    '<div style="display:flex;flex-wrap:wrap;gap:5px;">' +
                      damagePresets
                        .map(
                          (pr) =>
                            `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="apply-damage-preset" data-dc-preset-id="${escapeHtml(pr.id.trim())}">${escapeHtml(pr.label)}</button>`
                        )
                        .join('') +
                    '</div>' +
                    (state.materialPickerOpen
                      ? '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1;display:flex;flex-direction:column;gap:5px;">' +
                          (jobMaterials.length
                            ? jobMaterials
                                .map(
                                  (jm, idx) =>
                                    `<button type="button" class="pea-dc-btn pea-dc-btn-ghost" style="justify-content:flex-start;text-align:left;white-space:normal;height:auto;padding:6px 9px;" data-dc-action="apply-job-materials" data-dc-mat-idx="${idx}">` +
                                      `<div><div class="pea-dc-job-title">[${escapeHtml(jm.badge)}] ${escapeHtml(jm.title)} ${jm.date ? `(${escapeHtml(jm.date)})` : ''}</div>` +
                                      `<div class="pea-dc-job-sub">พัสดุที่ใช้: ${escapeHtml(jm.materialsText)}</div></div>` +
                                    '</button>'
                                )
                                .join('')
                            : '<div style="font-size:11.5px;color:#64748b;text-align:center;padding:4px;">ยังไม่พบใบงานที่มีรายการเบิกพัสดุซ่อมแซมในเครื่อง</div>') +
                        '</div>'
                      : '') +
                  '</div>'
                : '') +
              '<div style="margin-bottom:9px;">' +
                '<label class="pea-dc-lbl">ข้อ ๑. ชดใช้ค่าเสียหายเป็นค่า (รายการทรัพย์สินที่เสียหาย)</label>' +
                `<input type="text" class="pea-dc-inp" data-dc-field="propertyDamageDesc" value="${escapeHtml(f.propertyDamageDesc)}" placeholder="เช่น เสาไฟฟ้า คอร. 12 เมตร ชำรุด 1 ต้น พร้อมอุปกรณ์ประกอบและค่าแรงรื้อถอน-ปักแซม" ${dis}>` +
              '</div>' +
              '<div class="pea-dc-row2" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">ข้อ ๑. รวมเป็นเงินทั้งสิ้น (บาท · เว้นว่างได้หากประเมินภายหลัง)</label><input type="text" class="pea-dc-inp" data-dc-field="propertyDamageAmount" inputmode="decimal" value="${escapeHtml(f.propertyDamageAmount)}" placeholder="เช่น 15000" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">จำนวนเงินตัวอักษร (ข้อ ๑. แปลงอัตโนมัติ)</label><input type="text" class="pea-dc-inp" data-dc-field="propertyDamageAmountText" value="${escapeHtml(f.propertyDamageAmountText)}" placeholder="แปลงเป็นตัวอักษรไทยอัตโนมัติ" ${dis}></div>` +
              '</div>' +
              '<div class="pea-dc-row2" style="margin-bottom:9px;">' +
                `<div><label class="pea-dc-lbl">ข้อ ๓. ค่าสินไหมทดแทน (บาท · ถ้ามี)</label><input type="text" class="pea-dc-inp" data-dc-field="compensationAmount" inputmode="decimal" value="${escapeHtml(f.compensationAmount)}" placeholder="เว้นว่างได้หากไม่มีผู้บาดเจ็บ" ${dis}></div>` +
                `<div><label class="pea-dc-lbl">จำนวนเงินตัวอักษร (ข้อ ๓.)</label><input type="text" class="pea-dc-inp" data-dc-field="compensationAmountText" value="${escapeHtml(f.compensationAmountText)}" placeholder="แปลงเป็นตัวอักษรไทยอัตโนมัติ" ${dis}></div>` +
              '</div>' +
              '<div class="pea-dc-row2" style="margin-bottom:6px;padding:9px 10px;border:1px solid #e2e8f0;border-radius:10px;background:#fcfcff;">' +
                `<div><label class="pea-dc-lbl">📌 สถานะเคลม / การชำระเงิน (แสดงป้ายในทะเบียนประวัติ)</label><select class="pea-dc-sel" data-dc-field="claimStatus" aria-label="สถานะเคลมและการชำระเงิน" ${dis}>${claimSelectOptions}</select></div>` +
                `<div><label class="pea-dc-lbl">เลขอ้างอิงเคลมประกัน / ใบแจ้งหนี้ / ใบเสร็จ</label><input type="text" class="pea-dc-inp" data-dc-field="claimRefNote" value="${escapeHtml(f.claimRefNote)}" placeholder="เช่น เคลมวิริยะ #CLM-6912 / ใบเสร็จ กฟภ." ${dis}></div>` +
              '</div>' +
              '<div style="margin-top:9px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
                `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:#334155;cursor:pointer;"><input type="checkbox" data-dc-field="useThaiNumeralsOnDoc" ${f.useThaiNumeralsOnDoc ? 'checked' : ''} ${dis}> แสดงตัวเลขที่กรอกเป็นเลขไทย (๐-๙) บนกระดาษ A4</label>` +
              '</div>' +
            '</div>' +

            // Section 4: 4 Electronic Signatures (Page 2) + Active Shift Crew Witness Puller [ข้อ 13]
            '<div class="pea-dc-sec">' +
              '<div class="pea-dc-sec-title">' +
                '<span>4. ลายเซ็นอิเล็กทรอนิกส์ หน้า ๒ (ผู้ยินยอมชดใช้ & พยาน)</span>' +
                `<label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;color:#475569;cursor:pointer;"><input type="checkbox" data-dc-role="remember-witness-chk" ${state.rememberWitness ? 'checked' : ''} ${dis}> จำชื่อ/ลายเซ็นพยานไว้ใช้ครั้งถัดไป</label>` +
              '</div>' +
              renderPdpaLegalNoticeHtml(false) +
              (!readOnly && shiftInfo.staff && shiftInfo.staff.length > 0
                ? '<div style="margin-bottom:9px;padding:8px 10px;border:1px solid #ddd6fe;border-radius:10px;background:#faf5ff;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                    `<span style="font-size:11.5px;font-weight:700;color:#5b21b6;">👷 ดึงชื่อช่างตารางเวรวันนี้ (กะ ${escapeHtml(shiftInfo.shiftCode)}) เป็นพยาน:</span>` +
                    shiftInfo.staff
                      .slice(0, 6)
                      .map(
                        (st) =>
                          `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="pick-shift-witness" data-dc-staff-name="${escapeHtml(st.name)}">+ ${escapeHtml(st.name)}</button>`
                      )
                      .join('') +
                  '</div>'
                : '') +
              `<div class="pea-dc-sig-grid" data-dc-role="sig-cards-box">${renderSignatureCardsHtml()}</div>` +
            '</div>' +

            // Section 5: Up to 6 Photos + Forensic Legal Case Watermark Stamp Toggle [ข้อ 11 + PDPA ม.24(4)]
            '<div class="pea-dc-sec">' +
              '<div class="pea-dc-sec-title">' +
                `<span>5. รูปภาพแนบท้าย A4 <span data-dc-role="photo-count-text" style="color:#6b21a8;font-variant-numeric:tabular-nums;">${state.photos.length}/${MAX_PHOTOS} รูป (2 รูป/หน้า A4 · เก็บบนคลาวด์แบบ Private)</span></span>` +
                (!readOnly
                  ? '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                      `<button type="button" class="pea-dc-btn pea-dc-btn-purple pea-dc-btn-sm" data-dc-action="add-photos" ${state.photos.length >= MAX_PHOTOS ? 'disabled' : ''}>🖼️ เลือกรูปภาพ</button>` +
                      `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="camera-photo" ${state.photos.length >= MAX_PHOTOS ? 'disabled' : ''}>📷 ถ่ายรูปหน้างาน</button>` +
                    '</div>'
                  : '') +
              '</div>' +
              (!readOnly
                ? '<div style="margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px 10px;border-radius:9px;background:#f8fafc;border:1px solid #e2e8f0;">' +
                    `<label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;color:#334155;cursor:pointer;"><input type="checkbox" data-dc-role="watermark-toggle-chk" ${watermarkOn ? 'checked' : ''}> ⚖️ ประทับลายน้ำหลักฐานสำนวนคดี กฟภ. (PDPA ม.24(4)) + วันเวลา + พิกัด GPS อัตโนมัติ</label>` +
                    (state.photos.length > 0
                      ? '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="stamp-existing-photos">⚖️ ประทับลายน้ำสำนวนลงรูปที่แนบ</button>'
                      : '') +
                  '</div>'
                : '') +
              '<input type="file" accept="image/*" multiple style="display:none;" data-dc-role="photo-file-input">' +
              '<input type="file" accept="image/*" capture="environment" style="display:none;" data-dc-role="photo-camera-input">' +
              '<input type="file" accept="image/*" style="display:none;" data-dc-role="photo-replace-input">' +
              `<div data-dc-role="photo-cards-box">${renderPhotoCardsHtml()}</div>` +
            '</div>' +
          '</div>' +

          // RIGHT COLUMN: Live Scaled Multi-Page A4 Preview
          '<div class="pea-dc-panel">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
              '<div>' +
                '<div style="font-size:13.5px;font-weight:700;color:#1e293b;">ตัวอย่างกระดาษ A4 เสมือนต้นฉบับ (Live Preview)</div>' +
                `<div data-dc-role="page-count-label" style="font-size:12px;color:#475569;font-variant-numeric:tabular-nums;">รวม ${2 + chunkPhotosForA4Pages(state.photos, PHOTOS_PER_A4_PAGE).length} หน้า A4</div>` +
              '</div>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                '<button type="button" class="pea-dc-btn pea-dc-btn-blue pea-dc-btn-sm" data-dc-action="export-pdf">📄 ดาวน์โหลด PDF</button>' +
                '<button type="button" class="pea-dc-btn pea-dc-btn-line pea-dc-btn-sm" data-dc-action="share-pdf">📤 แชร์ไฟล์ PDF</button>' +
              '</div>' +
            '</div>' +
            '<div class="pea-dc-preview-stage" data-dc-role="preview-stage"></div>' +
          '</div>' +
        '</div>' +

        // BOTTOM PANEL: Shared Multi-User History List + Excel Export [ข้อ 8] + Claim Filters [ข้อ 12] + Archive [ข้อ 4]
        '<div class="pea-dc-panel" style="margin-top:16px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<h3 style="font-size:14.5px;font-weight:700;color:#1e293b;margin:0;">ประวัติหนังสือยินยอมชดใช้ค่าเสียหาย (ซิงค์ทุกคนในสาขา)</h3>' +
              `<span data-dc-role="history-count" style="font-size:12.5px;font-weight:700;color:#6b21a8;font-variant-numeric:tabular-nums;">(${getVisibleSavedConsents().length} รายการ)</span>` +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              `<input type="text" class="pea-dc-inp" style="width:220px;max-width:100%;" data-dc-role="history-search" value="${escapeHtml(state.historySearch)}" placeholder="ค้นหาชื่อ, ทะเบียนรถ, สถานที่, เลขเคลม...">` +
              '<button type="button" class="pea-dc-btn pea-dc-btn-teal pea-dc-btn-sm" data-dc-action="export-xlsx">📊 ส่งออกทะเบียนคุม Excel</button>' +
              `<button type="button" class="pea-dc-btn ${state.showArchivedHistory ? 'pea-dc-btn-purple' : 'pea-dc-btn-ghost'} pea-dc-btn-sm" data-dc-action="toggle-archive-view">🗄️ คลังประวัติเก่า${archiveBuckets.length ? ` (${archiveBuckets.length})` : ''}</button>` +
              (!readOnly
                ? '<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="archive-old-now" title="ย้ายรายการเก่ากว่า 90 วันเข้าคลังไตรมาสเพื่อให้ซิงค์คลาวด์ไวขึ้น">📦 จัดเก็บเข้าคลัง</button>'
                : '') +
              `<button type="button" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm" data-dc-action="sync-cloud">${state.isSyncingCloud ? '⏳ กำลังซิงค์...' : '🔄 ซิงค์ประวัติ'}</button>` +
            '</div>' +
          '</div>' +
          `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;">${claimFilterChips}</div>` +
          `<div data-dc-role="history-box">${renderHistorySectionHtml()}</div>` +
        '</div>' +
      '</div>'
    );
  }

  // ================= Interactive Electronic Signature Pad Modal =================
  function openSignaturePadModal(slotKey) {
    if (isViewerReadOnly()) return;
    const doc = root.document;
    if (!doc?.body) return;
    const sl = SIGNER_SLOTS.find((x) => x.key === slotKey) || SIGNER_SLOTS[0];
    activeModalSigSlotKey = sl.key;
    modalSigStrokes = [];
    modalSigBaseDataUrl = state.form[sl.sigField] || '';

    const existing = doc.getElementById('peaDcSignatureModal');
    if (existing) existing.remove();

    const modal = doc.createElement('div');
    modal.id = 'peaDcSignatureModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.75);z-index:10080;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);';
    modal.innerHTML =
      '<div style="background:#ffffff;border-radius:16px;max-width:540px;width:100%;padding:16px;box-shadow:0 24px 48px rgba(15,23,42,0.4);font-family:\'Sarabun\',sans-serif;display:flex;flex-direction:column;gap:10px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
          `<div style="font-size:15px;font-weight:700;color:#0f172a;">✍️ เซ็นชื่ออิเล็กทรอนิกส์ — ${escapeHtml(sl.label)}</div>` +
          '<button type="button" id="peaDcSigModalCloseX" style="font-size:22px;font-weight:700;color:#64748b;background:none;border:0;cursor:pointer;">&times;</button>' +
        '</div>' +
        '<div style="font-size:12px;color:#475569;">ใช้นิ้วหรือเมาส์เซ็นชื่อด้วยหมึกสีน้ำเงินราชการ หรืออัปโหลดรูปลายเซ็น</div>' +
        renderPdpaLegalNoticeHtml(true) +
        '<div style="border:2px dashed #94a3b8;border-radius:12px;background:#ffffff;position:relative;overflow:hidden;touch-action:none;">' +
          '<canvas id="peaDcSigCanvas" width="960" height="340" style="width:100%;height:185px;display:block;touch-action:none;cursor:crosshair;"></canvas>' +
          '<div style="position:absolute;left:28px;right:28px;bottom:34px;border-bottom:1.5px dotted #cbd5e1;pointer-events:none;"></div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr;gap:8px;">' +
          `<input type="text" id="peaDcSigModalNameInp" class="pea-dc-inp" value="${escapeHtml(state.form[sl.nameField] || '')}" placeholder="ชื่อ-นามสกุลตัวบรรจงในวงเล็บ">` +
          (sl.hasRole
            ? `<input type="text" id="peaDcSigModalRoleInp" class="pea-dc-inp" value="${escapeHtml(state.form[sl.roleField] || '')}" placeholder="ในฐานะ (เช่น ผู้ขับขี่ / เจ้าของรถ)">`
            : '') +
        '</div>' +
        '<input type="file" id="peaDcSigUploadInput" accept="image/*" style="display:none;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px;">' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" id="peaDcSigUndoBtn" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm">↩️ ย้อนเส้น</button>' +
            '<button type="button" id="peaDcSigClearBtn" class="pea-dc-btn pea-dc-btn-danger pea-dc-btn-sm">🗑️ ล้างทั้งหมด</button>' +
            '<button type="button" id="peaDcSigUploadBtn" class="pea-dc-btn pea-dc-btn-ghost pea-dc-btn-sm">🖼️ อัปโหลดลายเซ็น</button>' +
          '</div>' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" id="peaDcSigCancelBtn" class="pea-dc-btn pea-dc-btn-ghost">ยกเลิก</button>' +
            '<button type="button" id="peaDcSigConfirmBtn" class="pea-dc-btn pea-dc-btn-purple">✅ ใช้ลายเซ็นนี้</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    doc.body.appendChild(modal);

    const canvas = doc.getElementById('peaDcSigCanvas');
    const ctx = canvas.getContext('2d');
    let baseImg = null;
    let drawing = false;
    let currentStroke = null;

    const redrawPad = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (baseImg) {
        const sc = Math.min((canvas.width * 0.8) / (baseImg.naturalWidth || 300), (canvas.height * 0.8) / (baseImg.naturalHeight || 110));
        const dw = Math.round((baseImg.naturalWidth || 300) * sc);
        const dh = Math.round((baseImg.naturalHeight || 110) * sc);
        ctx.drawImage(baseImg, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = SIGNATURE_BLUE_HEX;
      ctx.fillStyle = SIGNATURE_BLUE_HEX;
      ctx.lineWidth = 5.4;
      for (let s = 0; s < modalSigStrokes.length; s++) {
        const pts = modalSigStrokes[s];
        if (!pts || !pts.length) continue;
        if (pts.length === 1) {
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 2.8, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i].x + pts[i + 1].x) / 2;
          const midY = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
    };

    if (modalSigBaseDataUrl) {
      loadDrawableImageAsync(modalSigBaseDataUrl, 1500).then((img) => {
        baseImg = img;
        redrawPad();
      });
    }

    const getCanvasPos = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX;
      const clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height
      };
    };

    const startDraw = (ev) => {
      ev.preventDefault();
      drawing = true;
      currentStroke = [getCanvasPos(ev)];
      modalSigStrokes.push(currentStroke);
      redrawPad();
    };
    const moveDraw = (ev) => {
      if (!drawing || !currentStroke) return;
      ev.preventDefault();
      currentStroke.push(getCanvasPos(ev));
      redrawPad();
    };
    const endDraw = () => {
      drawing = false;
      currentStroke = null;
    };

    canvas.addEventListener('pointerdown', startDraw);
    canvas.addEventListener('pointermove', moveDraw);
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    const closeModal = () => modal.remove();
    doc.getElementById('peaDcSigModalCloseX')?.addEventListener('click', closeModal);
    doc.getElementById('peaDcSigCancelBtn')?.addEventListener('click', closeModal);
    doc.getElementById('peaDcSigUndoBtn')?.addEventListener('click', () => {
      if (modalSigStrokes.length > 0) modalSigStrokes.pop();
      else {
        baseImg = null;
        modalSigBaseDataUrl = '';
      }
      redrawPad();
    });
    doc.getElementById('peaDcSigClearBtn')?.addEventListener('click', () => {
      modalSigStrokes = [];
      baseImg = null;
      modalSigBaseDataUrl = '';
      redrawPad();
    });
    const upInput = doc.getElementById('peaDcSigUploadInput');
    doc.getElementById('peaDcSigUploadBtn')?.addEventListener('click', () => upInput?.click());
    upInput?.addEventListener('change', (ev) => {
      const file = ev.target?.files?.[0];
      if (!file || typeof root.FileReader !== 'function') return;
      const reader = new root.FileReader();
      reader.onload = async () => {
        const img = await loadDrawableImageAsync(reader.result, 2500);
        if (!img) return;
        const blueUrl = convertImageToBlueSignatureDataUrl(img);
        if (blueUrl) {
          modalSigBaseDataUrl = blueUrl;
          modalSigStrokes = [];
          baseImg = await loadDrawableImageAsync(blueUrl, 1500);
          redrawPad();
        }
      };
      reader.readAsDataURL(file);
    });

    doc.getElementById('peaDcSigConfirmBtn')?.addEventListener('click', () => {
      const hasInk = Boolean(baseImg || modalSigStrokes.length > 0);
      let finalSigUrl = '';
      if (hasInk) {
        // Crop/export compact PNG (480 x 170) so storage stays light & crisp
        const outC = doc.createElement('canvas');
        outC.width = 480;
        outC.height = 170;
        outC.getContext('2d').drawImage(canvas, 0, 0, outC.width, outC.height);
        finalSigUrl = outC.toDataURL('image/png');
      }
      state.form[sl.sigField] = normalizeSignatureDataUrl(finalSigUrl);
      const nextName = String(doc.getElementById('peaDcSigModalNameInp')?.value || '').trim();
      state.form[sl.nameField] = nextName;
      if (sl.key === 'signer1' && nextName && !state.form.fullName) {
        state.form.fullName = nextName;
      }
      if (sl.hasRole) {
        const nextRole = String(doc.getElementById('peaDcSigModalRoleInp')?.value || '').trim();
        state.form[sl.roleField] = nextRole;
      }
      if (sl.key === 'witness1' || sl.key === 'witness2') {
        writeRememberedWitness(state.form, state.rememberWitness);
      }
      closeModal();
      renderPhotosAndSignaturesAllRoots();
      syncFormInputsAcrossOtherRoots(null);
      refreshLiveA4PreviewAllRoots();
      scheduleSaveDraft();
      notify(`✅ บันทึกลายเซ็น ${sl.label} เรียบร้อยแล้ว`);
    });
  }

  // ================= Confirmation Modal (No window.confirm / window.alert) =================
  function openInAppConfirmModal(titleText, bodyText, confirmLabel, onConfirmFn) {
    const doc = root.document;
    if (!doc?.body) {
      onConfirmFn();
      return;
    }
    pendingConfirmAction = onConfirmFn;
    const existing = doc.getElementById('peaDcConfirmModal');
    if (existing) existing.remove();
    const modal = doc.createElement('div');
    modal.id = 'peaDcConfirmModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.72);z-index:10085;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);';
    modal.innerHTML =
      '<div style="background:#ffffff;border-radius:15px;max-width:380px;width:100%;padding:18px;box-shadow:0 20px 44px rgba(15,23,42,0.35);font-family:\'Sarabun\',sans-serif;display:flex;flex-direction:column;gap:10px;">' +
        `<div style="font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(titleText)}</div>` +
        `<div style="font-size:13px;color:#475569;line-height:1.5;">${escapeHtml(bodyText)}</div>` +
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">' +
          '<button type="button" id="peaDcConfirmCancelBtn" class="pea-dc-btn pea-dc-btn-ghost">ยกเลิก</button>' +
          `<button type="button" id="peaDcConfirmOkBtn" class="pea-dc-btn pea-dc-btn-purple">${escapeHtml(confirmLabel || 'ยืนยัน')}</button>` +
        '</div>' +
      '</div>';
    doc.body.appendChild(modal);
    doc.getElementById('peaDcConfirmCancelBtn')?.addEventListener('click', () => {
      pendingConfirmAction = null;
      modal.remove();
    });
    doc.getElementById('peaDcConfirmOkBtn')?.addEventListener('click', () => {
      const fn = pendingConfirmAction;
      pendingConfirmAction = null;
      modal.remove();
      if (typeof fn === 'function') fn();
    });
  }

  // ================= Core Actions: Save, Edit Later, Delete, Copy, Send LINE, Export PDF, Print =================
  async function saveCurrentDamageConsent(forceNewId) {
    if (isViewerReadOnly()) {
      notify('⛔ บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหรือแก้ไขข้อมูลได้');
      return null;
    }
    if (activeSavePromise) return activeSavePromise;

    activeSavePromise = (async () => {
      ingestDamageConsentsFromTechLocMap();
      const f = normalizeFormPayload(state.form);
      const updatedBy = getCurrentUsernameDisplay() || f.witness1Name || 'ผู้ใช้งาน';
      let effectiveForceNew = Boolean(forceNewId);

      // Optimistic Revision Conflict Guard [ข้อ 6]
      if (!effectiveForceNew && state.editingRecordId && state.editingBaseUpdatedAt > 0 && root.PeaFieldSuite?.checkRecordRevisionConflict) {
        const conflict = root.PeaFieldSuite.checkRecordRevisionConflict(
          state.editingRecordId,
          state.editingBaseUpdatedAt,
          readAllSavedRecordsRaw(),
          updatedBy
        );
        if (conflict.hasConflict) {
          const choice = await root.PeaFieldSuite.openRevisionConflictModal(conflict);
          if (choice === 'cancel') return null;
          if (choice === 'reload_latest') {
            await loadSavedConsentForEdit(state.editingRecordId);
            return null;
          }
          if (choice === 'save_as_new') {
            effectiveForceNew = true;
          }
        }
      }

      const recordId =
        !effectiveForceNew && state.editingRecordId
          ? state.editingRecordId
          : `dc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const activeBranch = normalizeOfficeBranchName(f.ownerGroup) || getActiveOfficeBranch();
      f.ownerGroup = activeBranch;

      const localPhotos = normalizePhotoList(state.photos);
      for (let i = 0; i < localPhotos.length; i++) {
        if (!localPhotos[i].thumbDataUrl && localPhotos[i].dataUrl) {
          localPhotos[i].thumbDataUrl = await createCompactCloudThumbDataUrl(localPhotos[i].dataUrl);
        }
      }
      state.photos = localPhotos;
      await savePhotosForRecord(recordId, localPhotos);

      if (f.officeGroupPreset && f.officeGroupPreset !== '__CUSTOM__') {
        saveOfficeProfileForGroup(f.officeGroupPreset, f);
      }

      const now = new Date();
      const nowMs = Date.now();
      const savedAtText = `${now.getDate()} ${THAI_SHORT_MONTHS[now.getMonth()]}${now.getFullYear() + 543} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} น.`;

      const buildCloudRefs = (arr) =>
        arr.map((p, idx) => ({
          id: p.id || `dcp_${idx}`,
          driveFileId: String(p.driveFileId || ''),
          thumbDataUrl: String(p.thumbDataUrl || ''),
          caption: String(p.caption || '')
        }));

      const explicitSigCleared = {};
      SIGNER_SLOTS.forEach((sl) => {
        if (!f[sl.sigField]) explicitSigCleared[sl.sigField] = true;
      });

      const recordMeta = {
        ...f,
        id: recordId,
        ownerGroup: activeBranch,
        photoCount: localPhotos.length,
        photoCloudRefs: buildCloudRefs(localPhotos),
        _explicitSigCleared: explicitSigCleared,
        savedAtText,
        updatedBy,
        updatedAtMs: nowMs
      };

      root.PeaFieldSuite?.removeRecordFromArchives?.('dc', recordId);
      const prevRaw = readAllSavedRecordsRaw();
      let merged = mergeDamageConsentRecords(prevRaw, [recordMeta]);
      // Auto-Archive older records (> 80 records) by Year/Quarter [ข้อ 4]
      if (root.PeaFieldSuite?.archiveOldRecordsForDocType && merged.length > 80) {
        const archRes = root.PeaFieldSuite.archiveOldRecordsForDocType('dc', merged, { keepActiveMax: 80 });
        if (archRes && Array.isArray(archRes.active) && archRes.archivedCount > 0) {
          merged = archRes.active;
        }
      }
      writeAllSavedRecords(merged);
      writeRememberedWitness(f, state.rememberWitness);

      await resetFormStateToBlank({
        branchOverride: activeBranch,
        clearAllSignaturesAndWitness: false
      });

      rerenderAllMountedWorkspaces();
      notify('✅ บันทึกหนังสือยินยอมชดใช้ค่าเสียหายเรียบร้อย และเตรียมฟอร์มใหม่พร้อมใช้งาน');

      // Enqueue pending offline Drive photo upload [ข้อ 2]
      if (localPhotos.some((p) => !p.driveFileId && p.dataUrl) && root.PeaFieldSuite?.enqueueOfflinePhotoSync) {
        root.PeaFieldSuite.enqueueOfflinePhotoSync({
          docType: 'dc',
          recordId,
          ownerGroup: activeBranch,
          branch: activeBranch
        });
      }

      lastCloudSyncPromise = (async () => {
        const firstSyncOk = await pushBranchDamageConsentsShardToCloud(activeBranch).catch(() => false);
        if (localPhotos.some((p) => !p.driveFileId && p.dataUrl)) {
          const uploadedPhotos = await uploadConsentPhotosToDrive(recordId, localPhotos, activeBranch).catch(() => localPhotos);
          if (uploadedPhotos.some((p, i) => p.driveFileId && p.driveFileId !== localPhotos[i]?.driveFileId)) {
            await savePhotosForRecord(recordId, uploadedPhotos);
            if (state.editingRecordId === recordId) {
              state.photos = uploadedPhotos;
              await savePhotosForRecord(DRAFT_MEDIA_ID, uploadedPhotos);
            }
            const curRaw = readAllSavedRecordsRaw();
            const existing = curRaw.find((r) => r && r.id === recordId && !r._deleted);
            if (existing) {
              const patchedTs = Date.now();
              const patched = {
                ...existing,
                photoCount: uploadedPhotos.length,
                photoCloudRefs: buildCloudRefs(uploadedPhotos),
                updatedAtMs: patchedTs
              };
              if (state.editingRecordId === recordId) state.editingBaseUpdatedAt = patchedTs;
              writeAllSavedRecords(mergeDamageConsentRecords(curRaw, [patched]));
              await pushBranchDamageConsentsShardToCloud(activeBranch).catch(() => false);
            }
          }
        }
        return firstSyncOk;
      })();

      return recordMeta;
    })().finally(() => {
      activeSavePromise = null;
    });

    return activeSavePromise;
  }

  async function loadSavedConsentForEdit(recordId) {
    const cleanId = String(recordId || '').trim();
    let rec = readAllSavedRecords().find((r) => r.id === cleanId);
    if (!rec && root.PeaFieldSuite?.loadArchivedRecordsForDocType) {
      rec = root.PeaFieldSuite.loadArchivedRecordsForDocType('dc').find((r) => r && r.id === cleanId);
    }
    if (!rec) {
      notify('⚠️ ไม่พบรายการหนังสือที่เลือก');
      return false;
    }
    state.editingRecordId = rec.id;
    state.editingSavedAt = String(rec.savedAtText || '');
    state.editingBaseUpdatedAt = Number(rec.updatedAtMs || rec.updatedAt || 0) || 0;
    state.form = normalizeFormPayload(rec);
    state.signer1AutoSync = !state.form.signer1Name || state.form.signer1Name === state.form.fullName;

    const localPhotos = await loadPhotosForRecord(rec.id);
    const hydrated = await hydrateConsentPhotosFromDriveIfNeeded(rec, localPhotos);
    state.photos = normalizePhotoList(hydrated);

    scheduleSaveDraft();
    rerenderAllMountedWorkspaces();
    notify(`✏️ โหลดข้อมูล "${state.form.fullName || 'หนังสือยินยอมชดใช้'}" เพื่อแก้ไขเรียบร้อย`);
    return true;
  }

  async function deleteSavedConsentRecord(recordId) {
    if (isViewerReadOnly()) return false;
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return false;
    const allRaw = readAllSavedRecordsRaw();
    let target = allRaw.find((r) => r && r.id === cleanId);
    if (!target && root.PeaFieldSuite?.loadArchivedRecordsForDocType) {
      target = root.PeaFieldSuite.loadArchivedRecordsForDocType('dc').find((r) => r && r.id === cleanId) || null;
    }
    if (!target) return false;
    const branch = normalizeOfficeBranchName(target.ownerGroup) || getActiveOfficeBranch();
    const nowMs = Date.now();
    const tombstone = {
      id: cleanId,
      ownerGroup: branch,
      _deleted: true,
      deletedAtMs: nowMs,
      updatedAtMs: nowMs,
      updatedBy: getCurrentUsernameDisplay() || ''
    };
    root.PeaFieldSuite?.removeRecordFromArchives?.('dc', cleanId);
    const merged = mergeDamageConsentRecords(allRaw, [tombstone]);
    writeAllSavedRecords(merged);
    await savePhotosForRecord(cleanId, []);
    if (state.editingRecordId === cleanId) {
      await resetFormStateToBlank({
        branchOverride: branch,
        clearAllSignaturesAndWitness: false
      });
    }
    rerenderAllMountedWorkspaces();
    lastCloudSyncPromise = pushBranchDamageConsentsShardToCloud(branch).catch(() => false);
    notify('🗑️ ลบประวัติหนังสือยินยอมชดใช้เรียบร้อยแล้ว');
    return true;
  }

  async function purgeSettledConsentEvidence(recordId) {
    if (isViewerReadOnly()) return { ok: false, reason: 'READ_ONLY' };
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return { ok: false, reason: 'MISSING_ID' };

    const allRaw = readAllSavedRecordsRaw();
    let target = allRaw.find((r) => r && r.id === cleanId && !r._deleted) || null;
    let fromArchive = false;
    if (!target && root.PeaFieldSuite?.loadArchivedRecordsForDocType) {
      target = root.PeaFieldSuite.loadArchivedRecordsForDocType('dc').find((r) => r && r.id === cleanId && !r._deleted) || null;
      fromArchive = Boolean(target);
    }
    if (!target) return { ok: false, reason: 'NOT_FOUND' };

    const normStatus = root.PeaFieldSuite?.normalizeClaimStatus
      ? root.PeaFieldSuite.normalizeClaimStatus(target.claimStatus)
      : (target.claimStatus || 'pending_estimate');
    if (normStatus !== 'paid_closed') {
      notify('⚠️ ล้างรูปและพรางเลขบัตรได้เฉพาะรายการที่สถานะ "✅ ชำระเงินครบแล้ว" เท่านั้น เพื่อคุ้มครองพยานหลักฐานคดี');
      return { ok: false, reason: 'NOT_SETTLED' };
    }

    const branch = normalizeOfficeBranchName(target.ownerGroup) || getActiveOfficeBranch();
    const localPhotos = await loadPhotosForRecord(cleanId);
    const driveIdsSet = new Set();
    (Array.isArray(target.photoCloudRefs) ? target.photoCloudRefs : []).forEach((ref) => {
      const fid = String(ref?.driveFileId || '').trim();
      if (fid) driveIdsSet.add(fid);
    });
    localPhotos.forEach((ph) => {
      const fid = String(ph?.driveFileId || '').trim();
      if (fid) driveIdsSet.add(fid);
    });
    const driveIds = Array.from(driveIdsSet);

    let trashedCloudCount = 0;
    if (driveIds.length > 0 && root.navigator?.onLine !== false) {
      for (let offset = 0; offset < driveIds.length; offset += 6) {
        const chunk = driveIds.slice(offset, offset + 6);
        try {
          const resp = await postGasActionForBranch(
            {
              action: 'deleteJobPhoto',
              group: branch,
              fileIds: chunk,
              fileId: chunk[0]
            },
            branch,
            20000
          );
          trashedCloudCount += Number(resp?.json?.trashedCount || 0) || 0;
        } catch (_e) {}
      }
    }

    await savePhotosForRecord(cleanId, []);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const maskedCitizenId = target.citizenId ? maskCitizenIdForPdpaShare(target.citizenId) : '';
    const patched = {
      ...target,
      citizenId: maskedCitizenId,
      photoCount: 0,
      photoCloudRefs: [],
      pdpaEvidencePurgedAt: nowIso,
      updatedAtMs: nowMs,
      updatedBy: getCurrentUsernameDisplay() || target.updatedBy || ''
    };
    delete patched.__archiveBucket;

    if (!fromArchive) {
      writeAllSavedRecords(mergeDamageConsentRecords(allRaw, [patched]));
    } else {
      writeAllSavedRecords(mergeDamageConsentRecords(allRaw, [patched]));
      root.PeaFieldSuite?.removeRecordFromArchives?.('dc', cleanId);
    }

    if (state.editingRecordId === cleanId) {
      state.form.citizenId = maskedCitizenId;
      state.form.pdpaEvidencePurgedAt = nowIso;
      state.photos = [];
      state.editingBaseUpdatedAt = nowMs;
      await savePhotosForRecord(DRAFT_MEDIA_ID, []);
      scheduleSaveDraft();
    }

    rerenderAllMountedWorkspaces();
    lastCloudSyncPromise = pushBranchDamageConsentsShardToCloud(branch).catch(() => false);
    notify('🔒 ล้างรูปหลักฐานและพรางเลขบัตร 13 หลักหลังปิดคดีตามมาตรฐาน PDPA เรียบร้อยแล้ว');
    return {
      ok: true,
      recordId: cleanId,
      maskedCitizenId,
      purgedAt: nowIso,
      requestedCloudDeleteCount: driveIds.length,
      trashedCloudCount
    };
  }

  async function copyTextToClipboardSafe(text) {
    const str = String(text || '');
    try {
      if (root.navigator?.clipboard?.writeText) {
        await root.navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_e) {}
    const doc = root.document;
    if (!doc?.body) return false;
    const ta = doc.createElement('textarea');
    ta.value = str;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    doc.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = Boolean(doc.execCommand('copy')); } catch (_e) {}
    ta.remove();
    return ok;
  }

  function triggerLineShareUrlSafe(text) {
    const lineUrl = `https://line.me/R/share?text=${encodeURIComponent(String(text || ''))}`;
    const doc = root.document;
    if (!doc?.body) return lineUrl;
    const a = doc.createElement('a');
    a.href = lineUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    safeSetTimeout(() => {
      try { a.remove(); } catch (_e) {}
    }, 1000);
    return lineUrl;
  }

  async function handleCopyConsentText(formObj, photosArr) {
    const txt = buildLineDamageConsentText(formObj || state.form, photosArr || state.photos);
    const ok = await copyTextToClipboardSafe(txt);
    notify(ok ? '📋 คัดลอกข้อความหนังสือยินยอมชดใช้เรียบร้อยแล้ว' : '⚠️ ไม่สามารถคัดลอกอัตโนมัติได้');
    return txt;
  }

  async function handleSendConsentToLine(formObj, photosArr) {
    const txt = buildLineDamageConsentText(formObj || state.form, photosArr || state.photos);
    await copyTextToClipboardSafe(txt);
    if (typeof root.openPeaLineShareSmart === 'function' && root.openPeaLineShareSmart(txt)) {
      const pcLineUrl = `https://line.me/R/share?text=${encodeURIComponent(String(txt || ''))}`;
      notify('✅ คัดลอกข้อความแล้ว! สลับไปกด Ctrl+V วางในโปรแกรม LINE PC ได้เลยครับ');
      return { text: txt, lineUrl: pcLineUrl };
    }
    const url = triggerLineShareUrlSafe(txt);
    notify('💬 เปิดส่งข้อความเข้า LINE เรียบร้อย (คัดลอกข้อความสำรองไว้ในคลิปบอร์ดแล้ว)');
    return { text: txt, lineUrl: url };
  }

  function openReadyToSharePdfModal(pdfFile, pdfBlob, fileName, shareText) {
    const doc = root.document;
    if (!doc?.body) return;
    doc.getElementById('peaDcReadyShareModal')?.remove();
    const modal = doc.createElement('div');
    modal.id = 'peaDcReadyShareModal';
    modal.style.cssText =
      'position:fixed;inset:0;background:rgba(15,23,42,0.65);z-index:2250;display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML =
      '<div style="background:#ffffff;border-radius:16px;max-width:390px;width:100%;padding:18px;box-shadow:0 22px 48px rgba(15,23,42,0.35);font-family:Sarabun,sans-serif;">' +
        '<div style="font-size:15.5px;font-weight:700;color:#0f172a;margin-bottom:6px;">📄 ไฟล์ PDF พร้อมแชร์เข้า LINE แล้ว</div>' +
        `<div style="font-size:12.5px;color:#475569;margin-bottom:14px;word-break:break-word;">${escapeHtml(fileName)}</div>` +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
          '<button type="button" id="peaDcSharePdfNowBtn" class="pea-dc-btn pea-dc-btn-line" style="width:100%;">📤 แตะเพื่อส่งไฟล์ PDF เข้า LINE</button>' +
          '<button type="button" id="peaDcDownloadPdfFallbackBtn" class="pea-dc-btn pea-dc-btn-blue" style="width:100%;">📥 ดาวน์โหลดไฟล์ PDF เก็บในเครื่อง</button>' +
          '<button type="button" id="peaDcCloseShareModalBtn" class="pea-dc-btn pea-dc-btn-ghost" style="width:100%;">ปิดหน้าต่าง</button>' +
        '</div>' +
      '</div>';
    doc.body.appendChild(modal);
    doc.getElementById('peaDcSharePdfNowBtn')?.addEventListener('click', async () => {
      try {
        await root.navigator.share({ files: [pdfFile], title: 'หนังสือยินยอมชดใช้ค่าเสียหาย', text: shareText });
        modal.remove();
        notify('✅ เปิดหน้าต่างแชร์ไฟล์ PDF เข้า LINE เรียบร้อยแล้ว');
      } catch (err) {
        if (!err || err.name !== 'AbortError') {
          triggerBlobDownload(pdfBlob, fileName);
          modal.remove();
          notify(`📥 ดาวน์โหลดไฟล์ ${fileName} เรียบร้อยแล้ว`);
        }
      }
    });
    doc.getElementById('peaDcDownloadPdfFallbackBtn')?.addEventListener('click', () => {
      triggerBlobDownload(pdfBlob, fileName);
      modal.remove();
      notify(`📥 ดาวน์โหลดไฟล์ ${fileName} เรียบร้อยแล้ว`);
    });
    doc.getElementById('peaDcCloseShareModalBtn')?.addEventListener('click', () => modal.remove());
  }

  async function handleExportPdf(formObj, photosArr, shareMode) {
    if (state.isBusyExporting) return null;
    state.isBusyExporting = true;
    notify('⏳ กำลังสร้างไฟล์ PDF ขนาด A4 ความคมชัดสูง...');
    try {
      const rawTarget = formObj || state.form;
      const f = normalizeFormPayload(rawTarget);
      let pList = normalizePhotoList(photosArr || state.photos);

      // Ensure Drive photos synced from another device (e.g. phone -> PC) are hydrated before rendering PDF
      const candidateRecId = String(rawTarget?.id || state.editingRecordId || '').trim();
      const savedMeta = candidateRecId ? readAllSavedRecords().find((r) => r.id === candidateRecId) : null;
      const metaForPhotos = (Array.isArray(rawTarget?.photoCloudRefs) && rawTarget.photoCloudRefs.length > 0)
        ? rawTarget
        : savedMeta;
      if (
        metaForPhotos &&
        Array.isArray(metaForPhotos.photoCloudRefs) &&
        metaForPhotos.photoCloudRefs.length > 0 &&
        (pList.length < metaForPhotos.photoCloudRefs.length || pList.some((p) => p.driveFileId && (!p.dataUrl || p.isThumbOnly)))
      ) {
        pList = normalizePhotoList(await hydrateConsentPhotosFromDriveIfNeeded(metaForPhotos, pList));
        if (state.editingRecordId && state.editingRecordId === metaForPhotos.id && pList.length > 0) {
          state.photos = pList;
          renderPhotosAndSignaturesAllRoots();
          refreshLiveA4PreviewAllRoots();
        }
      }

      const pdfBlob = await generateA4PdfBlob(f, pList);
      const fileName = buildPdfFileName(f);
      const shareText = buildLineDamageConsentText(f, pList);

      if (shareMode && typeof root.navigator?.share === 'function' && typeof root.File === 'function') {
        const pdfFile = new root.File([pdfBlob], fileName, { type: 'application/pdf' });
        const canShareFiles = !root.navigator.canShare || root.navigator.canShare({ files: [pdfFile] });
        if (canShareFiles) {
          try {
            await root.navigator.share({ files: [pdfFile], title: 'หนังสือยินยอมชดใช้ค่าเสียหาย', text: shareText });
            notify('✅ เปิดหน้าต่างแชร์ไฟล์ PDF เรียบร้อยแล้ว');
            return { blob: pdfBlob, fileName, shared: true };
          } catch (err) {
            if (err && err.name === 'AbortError') return { blob: pdfBlob, fileName, shared: false };
            if (err && err.name === 'NotAllowedError') {
              openReadyToSharePdfModal(pdfFile, pdfBlob, fileName, shareText);
              return { blob: pdfBlob, fileName, shared: 'prompted' };
            }
          }
        }
      }

      triggerBlobDownload(pdfBlob, fileName);
      if (shareMode) {
        await copyTextToClipboardSafe(shareText);
        notify(`📥 ดาวน์โหลดไฟล์ ${fileName} แล้ว (แนบไฟล์ PDF ส่งในแชท LINE ได้ทันที)`);
      } else {
        notify(`📥 ดาวน์โหลดไฟล์ ${fileName} เรียบร้อยแล้ว`);
      }
      return { blob: pdfBlob, fileName, shared: false };
    } catch (err) {
      notify(`⚠️ สร้างไฟล์ PDF ไม่สำเร็จ: ${err?.message || 'กรุณาลองใหม่'}`);
      return null;
    } finally {
      state.isBusyExporting = false;
    }
  }

  function handlePrintA4() {
    const doc = root.document;
    if (!doc?.body) return;
    let printEl = doc.getElementById('peaDcPrintMount');
    if (!printEl) {
      printEl = doc.createElement('div');
      printEl.id = 'peaDcPrintMount';
      doc.body.appendChild(printEl);
    }
    printEl.innerHTML = buildAllPagesHtml(state.form, state.photos);
    if (typeof root.print === 'function') {
      root.print();
    }
  }

  function getConsentCaseWatermarkEnabled() {
    try {
      const saved = root.localStorage?.getItem(CASE_WATERMARK_PREF_KEY);
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch (_e) {}
    // Default ON for Damage Consent legal evidence photos (PDPA ม.24(4)) without changing global PeaFieldSuite setting
    return true;
  }

  function setConsentCaseWatermarkEnabled(enabled) {
    try {
      root.localStorage?.setItem(CASE_WATERMARK_PREF_KEY, enabled ? '1' : '0');
    } catch (_e) {}
    return Boolean(enabled);
  }

  function renderPdpaLegalNoticeHtml(compactMode) {
    if (compactMode) {
      return (
        '<div data-dc-role="pdpa-modal-legal-notice" style="padding:8px 10px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;font-size:11.2px;line-height:1.45;color:#334155;">' +
          '<strong style="color:#4c1d95;">🛡️ ประกาศคุ้มครองข้อมูลส่วนบุคคล (PDPA ม.23, ม.24(3)(4) และ ม.26(4)):</strong> ' +
          'กฟภ. จัดเก็บข้อมูล ลายมือชื่อ และภาพถ่ายความเสียหายเฉพาะเพื่อการปฏิบัติตามสัญญารับสภาพหนี้และการก่อตั้ง/บังคับสิทธิเรียกร้องค่าเสียหายตามกฎหมายเท่านั้น (เก็บรักษาแบบเข้ารหัสและจำกัดสิทธิ์เฉพาะผู้เกี่ยวข้องจนกว่าจะชำระหนี้เสร็จสิ้นและพ้นอายุความตามกฎหมาย)' +
        '</div>'
      );
    }
    return (
      '<div data-dc-role="pdpa-legal-notice" style="margin-bottom:10px;padding:9px 11px;border-radius:10px;background:#faf5ff;border:1px solid #d8b4fe;font-size:11.5px;line-height:1.5;color:#3b0764;">' +
        '<div style="font-weight:700;color:#581c87;margin-bottom:2px;">🛡️ แจ้งฐานกฎหมายคุ้มครองข้อมูลส่วนบุคคล (พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 มาตรา 23, 24(3)(4) และ 26(4))</div>' +
        '<div>กฟภ. เก็บรวบรวมข้อมูลคู่กรณี ลายมือชื่อ และภาพถ่ายความเสียหาย <strong>ภายใต้ฐานสัญญารับสภาพหนี้และฐานการก่อตั้ง/ใช้/บังคับสิทธิเรียกร้องตามกฎหมาย</strong> (มิใช่ฐานความยินยอมทั่วไป จึงไม่อาจถอนความยินยอมเพื่อระงับสิทธิเรียกร้องได้จนกว่าคดี/หนี้จะระงับและครบอายุความ) · ภาพถ่ายสำนวนถูกล็อกสิทธิ์ <strong>Private</strong> และเข้ารหัสลับในฐานข้อมูล (หลีกเลี่ยงถ่ายติดข้อมูลศาสนา/หมู่โลหิตบนบัตร หรือกดปุ่ม <em>🪪 คาดปิดข้อมูลอ่อนไหว</em>)</div>' +
      '</div>'
    );
  }

  function formatThaiLegalTimestampNow() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = THAI_SHORT_MONTHS[d.getMonth()] || String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear() + 543;
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd} ${mm} ${yyyy} ${hh}:${mi} น.`;
  }

  function applyLegalCaseEvidenceWatermark(srcDataUrl, options = {}) {
    const src = String(srcDataUrl || '');
    if (!src.startsWith('data:image/') || !root.document?.createElement || typeof root.Image !== 'function') {
      return Promise.resolve(src);
    }
    const officeTitle = String(options.officeTitle || state.form.officeHeaderTitle || state.form.ownerGroup || getActiveOfficeBranch()).trim();
    const locSnippet = String(options.locationText || state.form.incidentLocation || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 68);
    const tsStr = String(options.timestampText || formatThaiLegalTimestampNow()).trim();

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      const timer = safeSetTimeout(() => finish(src), 3500);
      const img = new root.Image();
      img.onload = () => {
        safeClearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 960;
          const h = img.naturalHeight || img.height || 720;
          const canvas = root.document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext && canvas.getContext('2d');
          if (!ctx || typeof ctx.fillRect !== 'function') {
            finish(src);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const fontPx = Math.max(13, Math.min(26, Math.round(Math.min(w, h) * 0.025)));
          const line1 = '⚖️ หลักฐานประกอบสำนวนชดใช้ค่าเสียหาย กฟภ. · ห้ามเผยแพร่ (PDPA ม.24(4))';
          const line2 = [`🏢 ${officeTitle}`, `🕒 ${tsStr}`, locSnippet ? `📍 ${locSnippet}` : ''].filter(Boolean).join(' · ');
          const padX = Math.round(fontPx * 0.75);
          const padY = Math.round(fontPx * 0.5);
          const lineGap = Math.round(fontPx * 1.38);
          const barH = padY * 2 + lineGap * 2;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(0, Math.max(0, h - barH), w, barH);
          ctx.fillStyle = '#fde047';
          ctx.font = `700 ${fontPx}px Sarabun, sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillText(line1, padX, Math.max(0, h - barH) + padY);
          ctx.fillStyle = '#ffffff';
          ctx.font = `600 ${Math.max(12, Math.round(fontPx * 0.92))}px Sarabun, sans-serif`;
          ctx.fillText(line2, padX, Math.max(0, h - barH) + padY + lineGap);
          const out = canvas.toDataURL('image/jpeg', 0.88);
          finish(out && out.startsWith('data:image/') ? out : src);
        } catch (_e) {
          finish(src);
        }
      };
      img.onerror = () => {
        safeClearTimeout(timer);
        finish(src);
      };
      img.src = src;
    });
  }

  function applyIdCardSensitiveRedactionStamp(srcDataUrl, options = {}) {
    const src = String(srcDataUrl || '');
    if (!src.startsWith('data:image/') || !root.document?.createElement || typeof root.Image !== 'function') {
      return Promise.resolve(src);
    }
    const officeTitle = String(options.officeTitle || state.form.officeHeaderTitle || state.form.ownerGroup || getActiveOfficeBranch()).trim();

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };
      const timer = safeSetTimeout(() => finish(src), 3500);
      const img = new root.Image();
      img.onload = () => {
        safeClearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 960;
          const h = img.naturalHeight || img.height || 640;
          const canvas = root.document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext && canvas.getContext('2d');
          if (!ctx || typeof ctx.fillRect !== 'function') {
            finish(src);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);

          // 1) Solid blackout bar over standard Thai ID card Religion / Blood-group sensitive zone (PDPA ม.26)
          const rx = Math.round(w * 0.54);
          const ry = Math.round(h * 0.65);
          const rw = Math.round(w * 0.42);
          const rh = Math.round(h * 0.20);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.004));
          ctx.strokeRect(rx, ry, rw, rh);
          const redactFont = Math.max(11, Math.min(22, Math.round(rw * 0.052)));
          ctx.fillStyle = '#fde047';
          ctx.font = `700 ${redactFont}px Sarabun, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('คาดปิดข้อมูลอ่อนไหว (ศาสนา/หมู่โลหิต)', rx + Math.round(rw / 2), ry + Math.round(rh * 0.40));
          ctx.fillStyle = '#e2e8f0';
          ctx.font = `600 ${Math.max(10, Math.round(redactFont * 0.85))}px Sarabun, sans-serif`;
          ctx.fillText('ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล ม.26', rx + Math.round(rw / 2), ry + Math.round(rh * 0.72));

          // 2) Diagonal anti-misuse cross-stamp across document
          if (typeof ctx.save === 'function' && typeof ctx.translate === 'function' && typeof ctx.rotate === 'function') {
            ctx.save();
            ctx.translate(Math.round(w * 0.5), Math.round(h * 0.46));
            ctx.rotate(-0.28);
            const crossFont = Math.max(14, Math.min(32, Math.round(w * 0.028)));
            const bandW = Math.round(w * 0.88);
            const bandH = Math.round(crossFont * 2.1);
            ctx.fillStyle = 'rgba(88, 28, 135, 0.24)';
            ctx.fillRect(-Math.round(bandW / 2), -Math.round(bandH / 2), bandW, bandH);
            ctx.strokeStyle = 'rgba(107, 33, 168, 0.72)';
            ctx.lineWidth = Math.max(2, Math.round(crossFont * 0.1));
            ctx.strokeRect(-Math.round(bandW / 2), -Math.round(bandH / 2), bandW, bandH);
            ctx.fillStyle = 'rgba(88, 28, 135, 0.90)';
            ctx.font = `700 ${crossFont}px Sarabun, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`ใช้เฉพาะสำนวนชดใช้ค่าเสียหาย ${officeTitle} เท่านั้น`, 0, 0);
            ctx.restore();
          }

          const out = canvas.toDataURL('image/jpeg', 0.88);
          finish(out && out.startsWith('data:image/') ? out : src);
        } catch (_e) {
          finish(src);
        }
      };
      img.onerror = () => {
        safeClearTimeout(timer);
        finish(src);
      };
      img.src = src;
    });
  }

  async function maybeApplyWatermarkToConsentPhoto(dataUrl) {
    if (!dataUrl || !getConsentCaseWatermarkEnabled()) {
      return dataUrl;
    }
    try {
      return await applyLegalCaseEvidenceWatermark(dataUrl, {
        officeTitle: state.form.officeHeaderTitle || state.form.ownerGroup || getActiveOfficeBranch(),
        locationText: state.form.incidentLocation || ''
      });
    } catch (_e) {
      return dataUrl;
    }
  }

  function applyExtractedOcrFieldsToConsentForm(parsed) {
    if (!parsed || typeof parsed !== 'object') return 0;
    let count = 0;
    const mapKeys = ['fullName', 'citizenId', 'houseNo', 'moo', 'road', 'soi', 'tambon', 'amphoe', 'province', 'vehicleBrand', 'vehiclePlate'];
    mapKeys.forEach((k) => {
      const v = String(parsed[k] || '').trim();
      if (v) {
        state.form[k] = v;
        count++;
      }
    });
    if (parsed.fullName && (!state.form.signer1Name || state.signer1AutoSync)) {
      state.form.signer1Name = String(parsed.fullName).trim();
    }
    return count;
  }

  async function handleOcrImageScanFile(file) {
    if (!file || state.isScanningOcr || isViewerReadOnly()) return;
    state.isScanningOcr = true;
    rerenderAllMountedWorkspaces();
    notify('⏳ กำลังอ่านข้อมูลจากรูปบัตรประชาชน / ป้ายทะเบียนรถ...');
    try {
      const dataUrl = await compressUploadedPhotoFile(file);
      if (!dataUrl) {
        notify('⚠️ ไม่สามารถอ่านไฟล์รูปภาพได้');
        return;
      }
      if (!root.PeaFieldSuite?.scanConsentCardOrPlateImage) {
        notify('⚠️ โมดูลสแกน OCR ยังโหลดไม่เสร็จ กรุณาลองอีกครั้ง');
        return;
      }
      const activeBranchForOcr = normalizeOfficeBranchName(state.form.ownerGroup) || getActiveOfficeBranch();
      const out = await root.PeaFieldSuite.scanConsentCardOrPlateImage(dataUrl, {
        branch: activeBranchForOcr,
        postGasFn: (payload) => postGasActionForBranch(payload, activeBranchForOcr).then((r) => r?.json)
      });
      const extractedFields = out && out.ok ? (out.extracted || out.data || out.fields) : null;
      if (extractedFields && typeof extractedFields === 'object') {
        const applied = applyExtractedOcrFieldsToConsentForm(extractedFields);
        if (applied > 0) {
          scheduleSaveDraft();
          notify(`✨ ดึงข้อมูลอัตโนมัติสำเร็จ ${applied} ช่อง (กรุณาตรวจทานความถูกต้องอีกครั้ง)`);
        } else {
          state.ocrPasteOpen = true;
          notify('ℹ️ ไม่พบข้อความชัดเจนบนภาพ สามารถวางข้อความในช่อง "วางข้อความบัตร/ทะเบียน" แทนได้');
        }
      } else {
        state.ocrPasteOpen = true;
        notify('ℹ️ โหมดสแกนภาพออนไลน์ไม่พร้อมใช้งาน เปิดช่องวางข้อความออฟไลน์ให้แทนแล้ว');
      }
    } finally {
      state.isScanningOcr = false;
      rerenderAllMountedWorkspaces();
    }
  }

  async function handleAddPhotoFiles(fileList) {
    if (isViewerReadOnly() || !fileList || !fileList.length) return;
    const avail = MAX_PHOTOS - state.photos.length;
    if (avail <= 0) {
      notify(`⚠️ เพิ่มรูปได้สูงสุด ${MAX_PHOTOS} รูป (2 รูปต่อหน้ากระดาษ A4)`);
      return;
    }
    const files = Array.from(fileList).slice(0, avail);
    for (let i = 0; i < files.length; i++) {
      let dataUrl = await compressUploadedPhotoFile(files[i]);
      if (dataUrl) {
        dataUrl = await maybeApplyWatermarkToConsentPhoto(dataUrl);
        state.photos.push({
          id: `dcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl,
          driveFileId: '',
          caption: ''
        });
      }
    }
    if (fileList.length > avail) {
      notify(`📷 เพิ่มรูปครบสูงสุด ${MAX_PHOTOS} รูปแล้ว (${Math.ceil(state.photos.length / PHOTOS_PER_A4_PAGE)} หน้า A4)`);
    } else {
      notify(`📷 เพิ่มรูปภาพแล้ว (${state.photos.length}/${MAX_PHOTOS} รูป)`);
    }
    renderPhotosAndSignaturesAllRoots();
    refreshLiveA4PreviewAllRoots();
    scheduleSaveDraft();
  }

  function fillCurrentGpsIntoLocation() {
    if (activeGpsPromise || !root.navigator?.geolocation) {
      if (!root.navigator?.geolocation) notify('⚠️ อุปกรณ์ไม่รองรับการดึงพิกัด GPS');
      return;
    }
    notify('📍 กำลังดึงพิกัด GPS ปัจจุบัน...');
    activeGpsPromise = new Promise((resolve) => {
      root.navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude).toFixed(6);
          const lon = Number(pos.coords.longitude).toFixed(6);
          const prev = String(state.form.incidentLocation || '').trim();
          const cleaned = prev.replace(/\s*\(?พิกัด\s*-?\d+\.\d+\s*,\s*\d+\.\d+\)?/g, '').trim();
          state.form.incidentLocation = cleaned ? `${cleaned} (พิกัด ${lat}, ${lon})` : `พิกัด ${lat}, ${lon}`;
          syncFormInputsAcrossOtherRoots(null);
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
          notify(`📍 เพิ่มพิกัด ${lat}, ${lon} เรียบร้อยแล้ว`);
          resolve(true);
        },
        () => {
          notify('⚠️ ไม่สามารถอ่านพิกัด GPS ได้ กรุณาเปิดสิทธิ์ตำแหน่งที่ตั้ง');
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    }).finally(() => {
      activeGpsPromise = null;
    });
  }

  // ================= Event Delegation per Mounted Root =================
  function bindEventsOnRoot(rootEl) {
    if (!rootEl || rootEl.__peaDcEventsBound) return;
    rootEl.__peaDcEventsBound = true;

    rootEl.addEventListener('input', (ev) => {
      const target = ev.target;
      if (!target) return;

      const field = target.getAttribute('data-dc-field');
      if (field) {
        if (target.type === 'checkbox') {
          state.form[field] = Boolean(target.checked);
        } else {
          const val = String(target.value ?? '');
          const prevFullName = state.form.fullName;
          const prevOfficeTitle = state.form.officeHeaderTitle;
          state.form[field] = val;

          // Auto-sync writtenAt ("เขียนที่") when editing officeHeaderTitle & remember office header per group
          if (field === 'officeHeaderTitle') {
            if (!state.form.writtenAt || state.form.writtenAt === prevOfficeTitle) {
              state.form.writtenAt = val;
              rootEl.querySelectorAll('[data-dc-field="writtenAt"]').forEach((el) => { el.value = val; });
            }
            if (state.form.officeGroupPreset && state.form.officeGroupPreset !== '__CUSTOM__') {
              saveOfficeProfileForGroup(state.form.officeGroupPreset, state.form);
            }
          } else if (field === 'officeAddressLine' || field === 'officePhoneFaxLine' || field === 'officeWebsiteLine' || field === 'writtenAt') {
            if (state.form.officeGroupPreset && state.form.officeGroupPreset !== '__CUSTOM__') {
              saveOfficeProfileForGroup(state.form.officeGroupPreset, state.form);
            }
          } else if (field === 'fullName') {
            if (!state.form.signer1Name || state.form.signer1Name === prevFullName) {
              state.form.signer1Name = val;
              rootEl.querySelectorAll('[data-dc-field="signer1Name"]').forEach((el) => { el.value = val; });
            }
          } else if (field === 'actorRole') {
            state.form.signer1Role = val;
            rootEl.querySelectorAll('[data-dc-field="signer1Role"]').forEach((el) => { el.value = val; });
          } else if (field === 'propertyDamageAmount') {
            const words = numberToThaiBahtWords(val);
            state.form.propertyDamageAmountText = words;
            rootEl.querySelectorAll('[data-dc-field="propertyDamageAmountText"]').forEach((el) => { el.value = words; });
          } else if (field === 'compensationAmount') {
            const words = numberToThaiBahtWords(val);
            state.form.compensationAmountText = words;
            rootEl.querySelectorAll('[data-dc-field="compensationAmountText"]').forEach((el) => { el.value = words; });
          } else if (field === 'witness1Name' || field === 'witness2Name') {
            writeRememberedWitness(state.form, state.rememberWitness);
          } else if (field === 'citizenId') {
            const badgeHtml = renderCitizenIdValidationBadgeHtml(val);
            getMountedElements().forEach((el) => {
              const stEl = el.querySelector('[data-dc-role="citizen-id-status"]');
              if (stEl) stEl.outerHTML = badgeHtml;
            });
          }
        }
        syncFormInputsAcrossOtherRoots(rootEl);
        refreshLiveA4PreviewAllRoots();
        scheduleSaveDraft();
        return;
      }

      if (target.getAttribute('data-dc-role') === 'ocr-paste-textarea') {
        state.ocrPasteText = String(target.value || '');
        return;
      }

      const capIdx = target.getAttribute('data-dc-photo-caption');
      if (capIdx !== null) {
        const idx = Number(capIdx);
        if (state.photos[idx]) {
          state.photos[idx].caption = String(target.value || '').slice(0, 180);
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
        }
        return;
      }

      if (target.getAttribute('data-dc-role') === 'history-search') {
        state.historySearch = String(target.value || '');
        renderHistorySectionAllRoots();
        return;
      }

      if (target.getAttribute('data-dc-role') === 'job-picker-search') {
        state.sourceJobSearch = String(target.value || '');
        const jobsNow = collectRecentJobsForQuickFill();
        const qNow = state.sourceJobSearch.trim().toLowerCase();
        const filteredNow = qNow
          ? jobsNow.filter((j) => `${j.badge} ${j.title} ${j.location} ${j.dateTime} ${j.cause}`.toLowerCase().includes(qNow))
          : jobsNow;
        const listHtml = filteredNow.length
          ? filteredNow
              .map(
                (j, idx) =>
                  `<button type="button" class="pea-dc-btn pea-dc-btn-ghost" style="justify-content:flex-start;text-align:left;white-space:normal;height:auto;padding:7px 10px;" data-dc-action="apply-source-job" data-dc-job-idx="${idx}" data-dc-job-key="${escapeHtml(j.key)}">` +
                    `<div><div class="pea-dc-job-title">[${escapeHtml(j.badge)}] ${escapeHtml(j.title)}</div>` +
                    `<div class="pea-dc-job-sub">${escapeHtml([j.dateTime, j.location].filter(Boolean).join(' · '))}</div></div>` +
                  '</button>'
              )
              .join('')
          : '<div style="font-size:11.5px;color:#64748b;padding:8px;text-align:center;">ไม่พบใบงานที่ตรงกับคำค้นหา</div>';
        getMountedElements().forEach((el) => {
          const listBox = el.querySelector('[data-dc-role="job-picker-list"]');
          if (listBox) listBox.innerHTML = listHtml;
        });
      }
    });

    rootEl.addEventListener('change', async (ev) => {
      const target = ev.target;
      if (!target) return;
      const role = target.getAttribute('data-dc-role');
      if (role === 'office-preset-select') {
        const picked = String(target.value || '').trim();
        state.form.officeGroupPreset = picked || '__CUSTOM__';
        if (picked && picked !== '__CUSTOM__') {
          const hdr = buildDefaultOfficeHeaderForBranch(picked);
          state.form.officeHeaderTitle = hdr.officeHeaderTitle;
          state.form.officeAddressLine = hdr.officeAddressLine;
          state.form.officePhoneFaxLine = hdr.officePhoneFaxLine;
          state.form.officeWebsiteLine = hdr.officeWebsiteLine;
          state.form.writtenAt = hdr.writtenAt || hdr.officeHeaderTitle;
          notify(`🏢 เปลี่ยนหัวกระดาษเป็น "${hdr.officeHeaderTitle}" เรียบร้อยแล้ว`);
        } else {
          state.form.officeAddressLine = '';
          state.form.officePhoneFaxLine = '';
          notify('✏️ เลือกโหมดกำหนดหัวกระดาษเองแล้ว สามารถพิมพ์ชื่อการไฟฟ้าและที่อยู่ได้ทันที');
        }
        rerenderAllMountedWorkspaces();
        scheduleSaveDraft();
        return;
      }
      if (role === 'remember-witness-chk') {
        state.rememberWitness = Boolean(target.checked);
        writeRememberedWitness(state.form, state.rememberWitness);
        return;
      }
      if (role === 'watermark-toggle-chk') {
        const on = Boolean(target.checked);
        setConsentCaseWatermarkEnabled(on);
        notify(on ? '⚖️ เปิดประทับลายน้ำหลักฐานสำนวนคดี กฟภ. (PDPA ม.24(4)) บนรูปที่จะแนบใหม่แล้ว' : 'ปิดประทับลายน้ำอัตโนมัติบนรูปภาพแล้ว');
        return;
      }
      if (role === 'ocr-file-input') {
        const file = target.files?.[0];
        target.value = '';
        if (file) await handleOcrImageScanFile(file);
        return;
      }
      if (role === 'photo-file-input' || role === 'photo-camera-input') {
        await handleAddPhotoFiles(target.files);
        target.value = '';
        return;
      }
      if (role === 'photo-replace-input') {
        const file = target.files?.[0];
        if (file && replacePhotoIndexTarget >= 0 && state.photos[replacePhotoIndexTarget]) {
          let dataUrl = await compressUploadedPhotoFile(file);
          if (dataUrl) {
            dataUrl = await maybeApplyWatermarkToConsentPhoto(dataUrl);
            state.photos[replacePhotoIndexTarget].dataUrl = dataUrl;
            state.photos[replacePhotoIndexTarget].thumbDataUrl = '';
            state.photos[replacePhotoIndexTarget].isThumbOnly = false;
            state.photos[replacePhotoIndexTarget].driveFileId = '';
            renderPhotosAndSignaturesAllRoots();
            refreshLiveA4PreviewAllRoots();
            scheduleSaveDraft();
          }
        }
        replacePhotoIndexTarget = -1;
        target.value = '';
      }
    });

    rootEl.addEventListener('click', async (ev) => {
      const btn = ev.target?.closest?.('[data-dc-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-dc-action');

      if (action === 'toggle-office-hdr') {
        state.officeHeaderExpanded = !state.officeHeaderExpanded;
        rerenderAllMountedWorkspaces();
      } else if (action === 'reset-office-hdr') {
        const presetKey =
          state.form.officeGroupPreset && state.form.officeGroupPreset !== '__CUSTOM__'
            ? state.form.officeGroupPreset
            : state.form.ownerGroup || getActiveOfficeBranch();
        const pure = buildPureDefaultOfficeHeaderForBranch(presetKey);
        state.form.officeGroupPreset = presetKey;
        state.form.officeHeaderTitle = pure.officeHeaderTitle;
        state.form.officeAddressLine = pure.officeAddressLine;
        state.form.officePhoneFaxLine = pure.officePhoneFaxLine;
        state.form.officeWebsiteLine = pure.officeWebsiteLine;
        state.form.writtenAt = pure.writtenAt;
        saveOfficeProfileForGroup(presetKey, state.form);
        rerenderAllMountedWorkspaces();
        scheduleSaveDraft();
        notify(`🔄 คืนค่าเริ่มต้นหัวกระดาษ "${pure.officeHeaderTitle}" เรียบร้อยแล้ว`);
      } else if (action === 'set-today') {
        const t = getTodayThaiParts(new Date());
        state.form.docDay = t.day;
        state.form.docMonth = t.month;
        state.form.docYear = t.year;
        rerenderAllMountedWorkspaces();
        scheduleSaveDraft();
      } else if (action === 'pick-role') {
        const r = String(btn.getAttribute('data-dc-role-val') || '');
        state.form.actorRole = r;
        state.form.signer1Role = r;
        rerenderAllMountedWorkspaces();
        scheduleSaveDraft();
      } else if (action === 'toggle-job-picker') {
        state.sourceJobPickerOpen = !state.sourceJobPickerOpen;
        rerenderAllMountedWorkspaces();
      } else if (action === 'apply-source-job') {
        const jobs = collectRecentJobsForQuickFill();
        const wantedKey = String(btn.getAttribute('data-dc-job-key') || '');
        const q = String(state.sourceJobSearch || '').trim().toLowerCase();
        const filtered = q
          ? jobs.filter((j) => `${j.badge} ${j.title} ${j.location} ${j.dateTime} ${j.cause}`.toLowerCase().includes(q))
          : jobs;
        const picked =
          (wantedKey ? jobs.find((j) => j.key === wantedKey) : null) ||
          filtered[Number(btn.getAttribute('data-dc-job-idx'))];
        if (picked) {
          if (picked.location) state.form.incidentLocation = picked.location;
          if (picked.dateTime) state.form.incidentDateTime = picked.dateTime;
          if (picked.cause && !state.form.incidentActionDesc) state.form.incidentActionDesc = picked.cause;
          state.sourceJobPickerOpen = false;
          rerenderAllMountedWorkspaces();
          scheduleSaveDraft();
          notify('📥 ดึงสถานที่และวันเวลาจากใบงานเรียบร้อยแล้ว');
        }
      } else if (action === 'fill-gps') {
        fillCurrentGpsIntoLocation();
      } else if (action === 'open-sig-pad') {
        openSignaturePadModal(btn.getAttribute('data-dc-slot') || 'signer1');
      } else if (action === 'clear-sig') {
        const sl = SIGNER_SLOTS.find((x) => x.key === btn.getAttribute('data-dc-slot'));
        if (sl) {
          state.form[sl.sigField] = '';
          if (sl.key === 'witness1' || sl.key === 'witness2') {
            writeRememberedWitness(state.form, state.rememberWitness);
          }
          renderPhotosAndSignaturesAllRoots();
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
        }
      } else if (action === 'add-photos') {
        rootEl.querySelector('[data-dc-role="photo-file-input"]')?.click();
      } else if (action === 'camera-photo') {
        rootEl.querySelector('[data-dc-role="photo-camera-input"]')?.click();
      } else if (action === 'move-photo') {
        const idx = Number(btn.getAttribute('data-dc-idx'));
        const dir = Number(btn.getAttribute('data-dc-dir'));
        const nextIdx = idx + dir;
        if (state.photos[idx] && state.photos[nextIdx]) {
          const tmp = state.photos[idx];
          state.photos[idx] = state.photos[nextIdx];
          state.photos[nextIdx] = tmp;
          renderPhotosAndSignaturesAllRoots();
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
        }
      } else if (action === 'replace-photo') {
        replacePhotoIndexTarget = Number(btn.getAttribute('data-dc-idx'));
        rootEl.querySelector('[data-dc-role="photo-replace-input"]')?.click();
      } else if (action === 'redact-idcard-photo') {
        const idx = Number(btn.getAttribute('data-dc-idx'));
        if (state.photos[idx]?.dataUrl) {
          notify('⏳ กำลังคาดทับช่องศาสนา/หมู่โลหิต และประทับลายน้ำขวางสำนวนคดี...');
          state.photos[idx].dataUrl = await applyIdCardSensitiveRedactionStamp(state.photos[idx].dataUrl, {
            officeTitle: state.form.officeHeaderTitle || state.form.ownerGroup || getActiveOfficeBranch()
          });
          state.photos[idx].driveFileId = '';
          state.photos[idx].thumbDataUrl = '';
          renderPhotosAndSignaturesAllRoots();
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
          notify('🪪 คาดปิดข้อมูลอ่อนไหวและประทับลายน้ำสำนวนบนรูปเรียบร้อยแล้ว');
        }
      } else if (action === 'remove-photo') {
        const idx = Number(btn.getAttribute('data-dc-idx'));
        if (state.photos[idx]) {
          state.photos.splice(idx, 1);
          renderPhotosAndSignaturesAllRoots();
          refreshLiveA4PreviewAllRoots();
          scheduleSaveDraft();
        }
      } else if (action === 'save-record') {
        await saveCurrentDamageConsent(false);
      } else if (action === 'save-as-new') {
        await saveCurrentDamageConsent(true);
      } else if (action === 'scan-ocr-image') {
        rootEl.querySelector('[data-dc-role="ocr-file-input"]')?.click();
      } else if (action === 'toggle-ocr-paste') {
        state.ocrPasteOpen = !state.ocrPasteOpen;
        rerenderAllMountedWorkspaces();
      } else if (action === 'apply-ocr-paste') {
        const parsed = root.PeaFieldSuite?.parseThaiIdOrPlateTextHeuristic
          ? root.PeaFieldSuite.parseThaiIdOrPlateTextHeuristic(state.ocrPasteText)
          : null;
        const applied = applyExtractedOcrFieldsToConsentForm(parsed);
        if (applied > 0) {
          state.ocrPasteOpen = false;
          state.ocrPasteText = '';
          rerenderAllMountedWorkspaces();
          scheduleSaveDraft();
          notify(`✨ แยกข้อมูลบัตร/ที่อยู่/ทะเบียนลงฟอร์มแล้ว ${applied} ช่อง`);
        } else {
          notify('⚠️ ยังไม่พบรูปแบบชื่อ เลขบัตร 13 หลัก หรือทะเบียนรถในข้อความที่วาง');
        }
      } else if (action === 'toggle-ir-picker') {
        state.incidentPickerOpen = !state.incidentPickerOpen;
        rerenderAllMountedWorkspaces();
      } else if (action === 'apply-ir-handoff') {
        const irId = String(btn.getAttribute('data-dc-ir-id') || '').trim();
        const suite = root.PeaFieldSuite;
        if (suite && irId) {
          const irList = suite.listCrossDocumentRecords('ir');
          const pickedIr = irList.find((x) => String(x.id) === irId);
          if (pickedIr) {
            const irPhotos = await suite.loadCrossDocumentPhotos('ir', irId, pickedIr);
            const draft = suite.convertIncidentToConsentDraft(pickedIr, irPhotos);
            if (draft.incidentLocation) state.form.incidentLocation = draft.incidentLocation;
            if (draft.incidentDateTime) state.form.incidentDateTime = draft.incidentDateTime;
            if (draft.incidentActionDesc) state.form.incidentActionDesc = draft.incidentActionDesc;
            if (draft.damageSummaryResult) state.form.damageSummaryResult = draft.damageSummaryResult;
            if (draft.vehiclePlate && !state.form.vehiclePlate) state.form.vehiclePlate = draft.vehiclePlate;
            if (draft.witness1Name && !state.form.witness1Name) state.form.witness1Name = draft.witness1Name;
            if (Array.isArray(draft.photos) && draft.photos.length > 0) {
              const slotsLeft = MAX_PHOTOS - state.photos.length;
              if (slotsLeft > 0) {
                state.photos = normalizePhotoList(state.photos.concat(draft.photos.slice(0, slotsLeft)));
              }
            }
            state.incidentPickerOpen = false;
            rerenderAllMountedWorkspaces();
            scheduleSaveDraft();
            notify(`🔄 โอนข้อมูลจากใบรายงานเหตุการณ์${draft.photos?.length ? ` พร้อมรูปถ่าย ${Math.min(MAX_PHOTOS, draft.photos.length)} รูป` : ''} เรียบร้อยแล้ว`);
          }
        }
      } else if (action === 'apply-damage-preset') {
        const pid = String(btn.getAttribute('data-dc-preset-id') || '').trim();
        const pr = (root.PeaFieldSuite?.PEA_DAMAGE_PRESET_PACKAGES || []).find((x) => x.id.trim() === pid);
        if (pr) {
          state.form.propertyDamageDesc = pr.desc;
          if (!state.form.propertyDamageAmount && pr.estimateBaht) {
            state.form.propertyDamageAmount = pr.estimateBaht;
            state.form.propertyDamageAmountText = numberToThaiBahtWords(pr.estimateBaht);
          }
          if (!state.form.incidentActionDesc) {
            state.form.incidentActionDesc = 'ขับขี่ยานพาหนะเสียหลักเฉี่ยวชนเสาไฟฟ้าและอุปกรณ์ระบบจำหน่ายของการไฟฟ้าส่วนภูมิภาค';
          }
          rerenderAllMountedWorkspaces();
          scheduleSaveDraft();
          notify(`⚡ เลือกชุดความเสียหาย "${pr.label}" แล้ว (แก้ไขตัวเลขราคาตามจริงได้ทันที)`);
        }
      } else if (action === 'toggle-mat-picker') {
        state.materialPickerOpen = !state.materialPickerOpen;
        rerenderAllMountedWorkspaces();
      } else if (action === 'apply-job-materials') {
        const idx = Number(btn.getAttribute('data-dc-mat-idx'));
        const list = root.PeaFieldSuite?.collectMaterialsFromJobsForConsent?.() || [];
        const picked = list[idx];
        if (picked && picked.materialsText) {
          state.form.propertyDamageDesc = `${picked.materialsText} พร้อมค่าแรงรื้อถอนและติดตั้งคืนสภาพ`;
          state.materialPickerOpen = false;
          rerenderAllMountedWorkspaces();
          scheduleSaveDraft();
          notify('📦 ดึงรายการพัสดุซ่อมแซมเข้าข้อ ๑. เรียบร้อยแล้ว');
        }
      } else if (action === 'pick-shift-witness') {
        const staffName = String(btn.getAttribute('data-dc-staff-name') || '').trim();
        if (staffName) {
          if (!state.form.witness1Name || state.form.witness1Name === staffName) {
            state.form.witness1Name = staffName;
            notify(`👷 ตั้ง "${staffName}" เป็นพยานคนที่ 1 แล้ว`);
          } else {
            state.form.witness2Name = staffName;
            notify(`👷 ตั้ง "${staffName}" เป็นพยานคนที่ 2 แล้ว`);
          }
          writeRememberedWitness(state.form, state.rememberWitness);
          rerenderAllMountedWorkspaces();
          scheduleSaveDraft();
        }
      } else if (action === 'stamp-existing-photos') {
        if (!state.photos.length) return;
        notify('⏳ กำลังประทับลายน้ำหลักฐานสำนวนคดี กฟภ. + วันเวลา + พิกัด GPS ลงบนรูปภาพ...');
        for (let i = 0; i < state.photos.length; i++) {
          if (state.photos[i]?.dataUrl) {
            state.photos[i].dataUrl = await applyLegalCaseEvidenceWatermark(state.photos[i].dataUrl, {
              officeTitle: state.form.officeHeaderTitle || state.form.ownerGroup || getActiveOfficeBranch(),
              locationText: state.form.incidentLocation || ''
            });
            state.photos[i].driveFileId = '';
            state.photos[i].thumbDataUrl = '';
          }
        }
        renderPhotosAndSignaturesAllRoots();
        refreshLiveA4PreviewAllRoots();
        scheduleSaveDraft();
        notify('⚖️ ประทับลายน้ำหลักฐานสำนวนคดี กฟภ. ลงบนรูปที่แนบทั้งหมดแล้ว');
      } else if (action === 'export-xlsx') {
        const items = getVisibleSavedConsents();
        if (!items.length) {
          notify('⚠️ ยังไม่มีรายการประวัติสำหรับส่งออกไฟล์ Excel');
          return;
        }
        if (root.PeaFieldSuite?.exportDamageConsentRegisterXlsx) {
          const out = root.PeaFieldSuite.exportDamageConsentRegisterXlsx(items, getActiveOfficeBranch());
          notify(`📊 ส่งออกไฟล์ ${out.fileName} (${out.rowCount} รายการ) เรียบร้อยแล้ว`);
        }
      } else if (action === 'filter-claim-status') {
        state.historyClaimFilter = String(btn.getAttribute('data-dc-claim-filter') || 'all');
        rerenderAllMountedWorkspaces();
      } else if (action === 'cycle-claim-status') {
        if (isViewerReadOnly()) return;
        const recId = String(btn.getAttribute('data-dc-id') || '').trim();
        const allRaw = readAllSavedRecordsRaw();
        const target = allRaw.find((r) => r && r.id === recId && !r._deleted);
        if (target && root.PeaFieldSuite?.CLAIM_STATUS_META) {
          const order = Object.keys(root.PeaFieldSuite.CLAIM_STATUS_META);
          const curKey = root.PeaFieldSuite.normalizeClaimStatus(target.claimStatus);
          const nextKey = order[(order.indexOf(curKey) + 1) % order.length];
          const nowMs = Date.now();
          const patched = { ...target, claimStatus: nextKey, updatedAtMs: nowMs };
          writeAllSavedRecords(mergeDamageConsentRecords(allRaw, [patched]));
          if (state.editingRecordId === recId) {
            state.form.claimStatus = nextKey;
            state.editingBaseUpdatedAt = nowMs;
          }
          rerenderAllMountedWorkspaces();
          const meta = root.PeaFieldSuite.getClaimStatusMeta(nextKey);
          pushBranchDamageConsentsShardToCloud(target.ownerGroup || getActiveOfficeBranch()).catch(() => false);
          notify(`📌 อัปเดตสถานะเป็น "${meta.label}" แล้ว`);
        }
      } else if (action === 'toggle-archive-view') {
        state.showArchivedHistory = !state.showArchivedHistory;
        rerenderAllMountedWorkspaces();
        notify(state.showArchivedHistory ? '🗄️ แสดงรวมรายการในคลังประวัติเก่าแล้ว' : 'แสดงเฉพาะรายการปัจจุบัน');
      } else if (action === 'archive-old-now') {
        if (!root.PeaFieldSuite?.archiveOldRecordsForDocType) return;
        const rawAll = readAllSavedRecordsRaw();
        const res = root.PeaFieldSuite.archiveOldRecordsForDocType('dc', rawAll, { forceArchiveOlderThanDays: 90 });
        if (res.archivedCount > 0) {
          writeAllSavedRecords(res.active);
          rerenderAllMountedWorkspaces();
          notify(`📦 ย้ายประวัติเก่าเกิน 90 วัน จำนวน ${res.archivedCount} รายการ เข้าคลังไตรมาสเรียบร้อยแล้ว`);
        } else {
          notify('ℹ️ ยังไม่มีรายการที่เก่าเกิน 90 วันสำหรับย้ายเข้าคลัง');
        }
      } else if (action === 'reset-new') {
        await resetToNewConsentForm();
      } else if (action === 'clear-form-and-photos') {
        await clearConsentFormAndPhotos();
      } else if (action === 'export-pdf') {
        await handleExportPdf(state.form, state.photos, false);
      } else if (action === 'share-pdf') {
        await handleExportPdf(state.form, state.photos, true);
      } else if (action === 'copy-text') {
        await handleCopyConsentText(state.form, state.photos);
      } else if (action === 'send-line') {
        await handleSendConsentToLine(state.form, state.photos);
      } else if (action === 'print-a4') {
        handlePrintA4();
      } else if (action === 'sync-cloud') {
        await flushPendingDamageConsentShards();
        await root.PeaFieldSuite?.flushOfflinePhotoSyncQueue?.();
        await pullLatestDamageConsentsFromCloud(true);
        renderHistorySectionAllRoots();
        notify('🔄 ซิงค์ประวัติหนังสือยินยอมชดใช้ล่าสุดเรียบร้อยแล้ว');
      } else if (action === 'edit-record') {
        await loadSavedConsentForEdit(btn.getAttribute('data-dc-id'));
      } else if (action === 'pdf-record') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = getVisibleSavedConsents({ includeArchived: true, ignoreClaimFilter: true }).find((r) => r.id === recId);
        if (rec) {
          const localP = await loadPhotosForRecord(rec.id);
          const hydP = await hydrateConsentPhotosFromDriveIfNeeded(rec, localP);
          await handleExportPdf(rec, hydP, false);
        }
      } else if (action === 'share-pdf-record') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = getVisibleSavedConsents({ includeArchived: true, ignoreClaimFilter: true }).find((r) => r.id === recId);
        if (rec) {
          const localP = await loadPhotosForRecord(rec.id);
          const hydP = await hydrateConsentPhotosFromDriveIfNeeded(rec, localP);
          await handleExportPdf(rec, hydP, true);
        }
      } else if (action === 'copy-record') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = getVisibleSavedConsents({ includeArchived: true, ignoreClaimFilter: true }).find((r) => r.id === recId);
        if (rec) {
          const localP = await loadPhotosForRecord(rec.id);
          await handleCopyConsentText(rec, localP);
        }
      } else if (action === 'line-record') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = getVisibleSavedConsents({ includeArchived: true, ignoreClaimFilter: true }).find((r) => r.id === recId);
        if (rec) {
          const localP = await loadPhotosForRecord(rec.id);
          await handleSendConsentToLine(rec, localP);
        }
      } else if (action === 'purge-settled-evidence') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = getVisibleSavedConsents({ includeArchived: true, ignoreClaimFilter: true }).find((r) => r.id === recId);
        if (rec) {
          openInAppConfirmModal(
            '🔒 ล้างรูปหลักฐานและพรางเลขบัตรหลังปิดคดี (PDPA)',
            `ยืนยันลบรูปถ่ายหลักฐานบนคลาวด์/ในเครื่อง และพรางเลขบัตรประชาชน 13 หลักของ "${rec.fullName || 'ไม่ระบุชื่อ'}" หรือไม่? (ชื่อ ยอดเงิน และเลขที่ใบเสร็จ/เคลมจะยังคงอยู่ในทะเบียนประวัติ)`,
            'ยืนยันล้างรูป/พรางบัตร',
            () => {
              purgeSettledConsentEvidence(recId);
            }
          );
        }
      } else if (action === 'delete-record') {
        const recId = String(btn.getAttribute('data-dc-id') || '');
        const rec = readAllSavedRecords().find((r) => r.id === recId);
        if (rec) {
          openInAppConfirmModal(
            '🗑️ ยืนยันการลบประวัติหนังสือ',
            `ต้องการลบหนังสือยินยอมชดใช้ของ "${rec.fullName || 'ไม่ระบุชื่อ'}" หรือไม่?`,
            'ลบรายการ',
            () => {
              deleteSavedConsentRecord(recId);
            }
          );
        }
      }
    });
  }

  function rerenderAllMountedWorkspaces() {
    const html = buildWorkspaceHtml();
    getMountedElements().forEach((rootEl) => {
      rootEl.innerHTML = html;
      bindEventsOnRoot(rootEl);
    });
    refreshLiveA4PreviewAllRoots();
  }

  let hasRestoredInitialDraft = false;

  async function mountWorkspace(mountIdOpt) {
    const doc = root.document;
    if (!doc) return false;
    injectScopedStylesOnce();
    installRealtimeSyncHooksOnce();
    ensureLogoDataUrlReady().catch(() => {});

    if (!hasRestoredInitialDraft) {
      hasRestoredInitialDraft = true;
      await restoreDraftIfPresent();
    }

    const normalizedMountId =
      mountIdOpt === 'tech'
        ? 'peaDamageConsentTechMount'
        : mountIdOpt === 'main'
        ? 'peaDamageConsentMount'
        : mountIdOpt;
    const candidateIds = normalizedMountId
      ? [normalizedMountId]
      : ['peaDamageConsentMount', 'peaDamageConsentTechMount'];

    let mountedAny = false;
    candidateIds.forEach((id) => {
      const el = doc.getElementById(id);
      if (!el) return;
      state.mountedRoots.add(id);
      state.activeRootId = id;
      el.innerHTML = buildWorkspaceHtml();
      bindEventsOnRoot(el);
      mountedAny = true;

      if (typeof root.ResizeObserver === 'function' && !el.__peaDcResizeObserved) {
        el.__peaDcResizeObserved = true;
        const ro = new root.ResizeObserver(() => rescaleA4PreviewInRoot(el));
        ro.observe(el);
        previewResizeObservers.push(ro);
      }
    });

    refreshLiveA4PreviewAllRoots();
    ingestDamageConsentsFromTechLocMap();
    pullLatestDamageConsentsFromCloud(false).catch(() => {});
    return mountedAny;
  }

  function onTabActivated(mountIdOpt) {
    const activeBranch = getActiveOfficeBranch();
    if (!state.editingRecordId && !state.form.fullName && state.form.ownerGroup !== activeBranch) {
      state.form = createDefaultFormState(activeBranch);
    }
    return mountWorkspace(mountIdOpt);
  }

  // Auto-mount if container already exists and is visible when lazy-loaded
  if (root.document) {
    ['peaDamageConsentMount', 'peaDamageConsentTechMount'].forEach((id) => {
      if (root.document.getElementById(id)) {
        mountWorkspace(id);
      }
    });
  }

  const publicApi = {
    MAX_PHOTOS,
    PHOTOS_PER_A4_PAGE,
    SIGNATURE_BLUE_HEX,
    SIGNATURE_BLUE_RGB,
    CLOUD_SHARD_PREFIX,
    FALLBACK_PEA_LOGO_SVG,
    mountWorkspace,
    onTabActivated,
    numberToThaiBahtWords,
    toThaiDigits,
    toArabicDigits,
    chunkPhotosForA4Pages,
    buildDamageConsentPage1Html,
    buildDamageConsentPage2Html,
    buildAllPagesHtml,
    buildLineDamageConsentText,
    buildPdfFileName,
    collectRecentJobsForQuickFill,
    generateA4PdfBlob,
    renderAllSheetsToCanvases,
    encodeCanvasesToA4PdfBlob,
    mergeDamageConsentRecords,
    compactBranchRecordsForCloudQuota,
    ingestDamageConsentsFromTechLocMap,
    pushBranchDamageConsentsShardToCloud,
    pullLatestDamageConsentsFromCloud,
    saveCurrentDamageConsent,
    loadSavedConsentForEdit,
    deleteSavedConsentRecord,
    resetToNewConsentForm,
    clearConsentFormAndPhotos,
    purgeSettledConsentEvidence,
    maskCitizenIdForPdpaShare,
    getConsentCaseWatermarkEnabled,
    setConsentCaseWatermarkEnabled,
    applyLegalCaseEvidenceWatermark,
    applyIdCardSensitiveRedactionStamp,
    handleCopyConsentText,
    handleSendConsentToLine,
    handleExportPdf,
    hydrateConsentPhotosFromDriveIfNeeded,
    buildDefaultOfficeHeaderForBranch,
    collectAvailableOfficeGroups,
    getVisibleSavedConsents,
    waitForLastCloudSync: () => lastCloudSyncPromise,
    getState: () => state,
    setFormFields(patch) {
      state.form = normalizeFormPayload(Object.assign({}, state.form, patch || {}));
      if (state.mountedRoots.size > 0) rerenderAllMountedWorkspaces();
      return state.form;
    },
    setPhotosForTest(photosArr) {
      state.photos = normalizePhotoList(photosArr);
      if (state.mountedRoots.size > 0) {
        renderPhotosAndSignaturesAllRoots();
        refreshLiveA4PreviewAllRoots();
      }
      return state.photos;
    }
  };

  root.PeaDamageConsent = publicApi;
  installRealtimeSyncHooksOnce();
})(typeof window !== 'undefined' ? window : globalThis);
