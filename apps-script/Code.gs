// ============================================================================
// ⚡ PEA SMART GRID - HYPER-SCALE BACKEND ENGINE v6.9.5 (Multi-Node 40 Offices + 500 Cap)
// รองรับแยกชีตตาม กฟส. + ขยายหลายบัญชี Google (Multi-Node) + เพดาน 500 ใบงาน (ล็อกงานค้างไม่ตกขอบ)
// + ล้างเฉพาะงานเสร็จสิ้นพร้อมสำรอง CSV ลง Google Drive อัตโนมัติ + เข้ารหัสข้อมูลลูกค้า PDPA ChaCha20
// + อัปเกรดสถาปัตยกรรมเชิงลึก v6.9.5 (ครบทุกจุด):
//   1) Anti-Data-Loss Sheet Open Guard (Drive Trash Verification + Transient Retry + Zero Host Spill)
//   2) Seamless PushAlerts.gs v2.2 Multi-Node Router & Legacy Fallback Protection
//   3) Lock-Guarded Users Migration & st1_ Token Reset-Timestamp / Future-Skew Enforcement
//   4) Independent Outage vs Fault Reset Cutoffs (lastOutageResetAtMs / lastFaultResetAtMs)
//   5) Cross-Node Short Meter Link Discovery (No-grp Fallback) & Admin Cross-Node Photo Ops
//   6) Full A/B Slot Cache Tail Pruning & 2-Year TxLoad Expiry Tombstone Sync
//   7) Automatic Multi-Node Load Balancer & Worker Pool Manager (saveGroupNodes + Least-Loaded Auto-Route)
// ===== พาทที่ 1 / 4 : ตั้งค่าระบบ, Multi-Node Anchor, SystemLogs, Google Drive, Auth & Security =====
// ============================================================================


// 🌐 ตั้งค่า Multi-Node สำหรับขยายรองรับ 40 กฟส. (หลายบัญชี Google):
// - บัญชีหลัก (Master Node): เว้นว่าง '' ไว้เหมือนเดิม
// - บัญชีโหนดย่อย (Worker Node 2, 3, 4): นำ Spreadsheet ID ของไฟล์ชีตหลักมาวางใน ''
//   (แชร์ไฟล์ชีตหลักให้อีเมลโหนดย่อยเป็น "ผู้มีสิทธิ์อ่าน / Viewer" เพื่อให้โหนดย่อยดึงรายชื่อ Users อัตโนมัติ)
const MASTER_SPREADSHEET_ID = '';


const SHEET_USERS = 'Users';
const SHEET_GROUP_NODES = 'GroupNodes';
const SHEET_JOBS = 'Jobs';
const SHEET_TECH_STATE = 'TechState';
const SHEET_PINS = 'Pins';
const SHEET_BACKUPS = 'Backups';
const SHEET_TX_LOAD = 'TxLoad';
const SHEET_PHOTO_VAULT = 'PhotoVault';
const SHEET_SYSTEM_LOGS = 'SystemLogs';


const MAX_TX_LOAD_PER_GROUP = 400;
const MAX_PHOTO_VAULT_PER_GROUP = 120;
const MAX_SYSTEM_LOGS = 500;          // เก็บประวัติสุขภาพระบบล่าสุด 500 รายการ ตัดแถวเก่าอัตโนมัติ
const SCRIPT_LOCK_WAIT_MS = 12000;    // รอคิวสูงสุด 12 วินาที ป้องกันเธรดค้างเต็มโควตา Google


const MAX_CELL_CHARS = 45000;
const CACHE_TTL_SEC = 21600;               // เก็บใน RAM 6 ชั่วโมง
const WORKER_USERS_CACHE_TTL_SEC = 180;    // โหนดย่อยแคชรายชื่อ Users สั้นลง (3 นาที) + รองรับสั่งล้างทันทีจากโหนดแม่
const CACHE_RAW_INLINE_MAX_CHARS = 22000;  // ข้อมูลขนาดเล็กเก็บในคีย์เดียวแบบไม่ต้องเสียเวลา Gzip
const CACHE_GZIP_CHUNK_CHARS = 85000;      // ก้อน Base64 (ASCII ล้วน 85KB) ปลอดภัยไม่เกินเพดาน 100KB/คีย์
const MAX_CACHE_CHUNKS = 30;               // รองรับข้อมูลบีบอัดสูงสุด ~2.5MB (เทียบเท่า JSON ดิบกว่า 12MB)
const CACHE_BATCH_KEYS = 8;                // แบ่งอ่าน-เขียนแคชทีละ 8 ก้อน (~680KB/รอบ) ป้องกันชนเพดาน 1MB RPC ของ CacheService
const MAX_PINS_BACKUP_CHARS = 1500000;     // สำรองแถว PINS_SNAPSHOT_BAK อัตโนมัติในชีต Pins


const MAX_JOBS_PER_TYPE = 500;             // เพดานใบงานล่าสุดประเภทละ 500 รายการ (สงวนงานรอแก้ไข/เดินทางไว้ครบ 100% ก่อนเสมอ)
const MAX_CLOSED_REGISTRY_ENTRIES = 650;   // รองรับทะเบียนงานเสร็จสิ้นสอดคล้องกับเพดาน 500 ใบ
const MAX_DELETED_REGISTRY_ENTRIES = 1100; // รองรับการส่งสัญญาณล้างใบงานเสร็จสิ้นรายเดือนครบทุกเครื่องไม่ตกหล่น
const MAX_TECH_LOC_ENTRIES = 250;          // จำกัดจำนวนพิกัดช่างสะสมต่อสาขา
const STATE_SHEET_SYNC_INTERVAL_MS = 300000; // บันทึกสถานะพิกัดลงชีตทุก 5 นาทีภายใต้ Lock
const MAX_REGISTRY_AGE_MS = 35 * 24 * 60 * 60 * 1000; // ล้างทะเบียนเก่าเกิน 35 วันอัตโนมัติ
const TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;    // อายุโทเคนปลอดภัย 30 วัน
const TOKEN_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;       // ยอมรับเวลาเครื่องคลาดเคลื่อนล่วงหน้าไม่เกิน 5 นาที


const REGISTRY_LOC_KEY = '__NAV_CANCEL_REGISTRY__';
const PM_LOC_PREFIX = '__PM_SCHEDULE__';
const CALIB_LOC_PREFIX = '__FAULT_CALIB__';
const JOB_RESET_META_PREFIX = '__JOB_RESET_META__';
const DUTY_ROSTER_LOC_PREFIX = '__SYSTEM_DUTY_ROSTER__';
const GRID_SAFETY_LOC_PREFIX = '__GRID_SAFETY_V1__';
const KYT_LOC_PREFIX = '__KYT_ZERO_ACCIDENT__';
const LINE_PATROL_LOC_PREFIX = '__LINE_PATROL_V1__';
const SHIFT_HANDOVER_LOC_PREFIX = '__SHIFT_HANDOVER_V1__';
const MAT_CATALOG_LOC_PREFIX = '__PEA_MAT_CATALOG__';
const BRANCH_PREFS_LOC_PREFIX = '__BRANCH_PREFS_V1__';
const AUDIT_TRAIL_LOC_PREFIX = '__SYS_AUDIT_TRAIL__';
const PRIV_MQTT_LOC_PREFIX = '__SYS_PRIV_MQTT__';
const PRIV_MQTT_GLOBAL_KEY = '__SYS_PRIV_MQTT____ALL__';
const PASSWORD_SALT = 'PEA_SMART_GRID_SALT_2026';
const CUSTOM_SALT_PROP_KEY_ = 'PEA_CUSTOM_SECRET_SALT';
const PHOTO_ROOT_FOLDER_NAME = '⚡ PEA_SmartGrid_Photos';


let HAS_DIRTY_SHEET_WRITES_ = false;
let LOCAL_SS_MEMO_ = null;
let MASTER_SS_MEMO_ = null;
let SELF_WEBAPP_URL_MEMO_ = null;
let EFFECTIVE_SALT_MEMO_ = null;
const OPEN_SS_MEMO_ = {};


// 🔐 อ่านค่าเกลือลับเฉพาะองค์กรจาก Script Properties (PEA_CUSTOM_SECRET_SALT) หากแอดมินตั้งค่าไว้ เพื่อแยกคีย์ลับออกจากซอร์สโค้ดหน้าเว็บ
function getEffectivePasswordSalt_() {
  if (EFFECTIVE_SALT_MEMO_ !== null) return EFFECTIVE_SALT_MEMO_;
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get('PEA_CUSTOM_SALT_CACHE_V1');
    if (cached !== null) {
      EFFECTIVE_SALT_MEMO_ = (cached === '-' || !cached) ? PASSWORD_SALT : cached;
      return EFFECTIVE_SALT_MEMO_;
    }
    const propVal = String(
      PropertiesService.getScriptProperties().getProperty(CUSTOM_SALT_PROP_KEY_) || ''
    ).trim();
    cache.put('PEA_CUSTOM_SALT_CACHE_V1', propVal || '-', CACHE_TTL_SEC);
    EFFECTIVE_SALT_MEMO_ = propVal || PASSWORD_SALT;
    return EFFECTIVE_SALT_MEMO_;
  } catch (e) {
    EFFECTIVE_SALT_MEMO_ = PASSWORD_SALT;
    return EFFECTIVE_SALT_MEMO_;
  }
}


// ============================================================================
// 🛡️ ตัวจัดการข้อผิดพลาดชั่วคราวของ Google Services (ห้ามสร้างชีตใหม่ทับเมื่อค้างชั่วคราว)
// ============================================================================


function isTransientGoogleServiceError_(err) {
  const msg = String((err && err.message) || err || '');
  return /timed?\s*out|timeout|too many|service invoked|temporarily unavailable|server error|internal error|try again|busy|rate limit|exceeded|deadline|lock|aborted|unavailable/i.test(msg);
}


function createServerBusyError_(message, causeErr) {
  const detail = causeErr ? (' (' + String((causeErr && causeErr.message) || causeErr).substring(0, 140) + ')') : '';
  const err = new Error(String(message || 'Server busy, please retry') + detail);
  err.isServerBusy = true;
  err.code = 'SERVER_BUSY';
  return err;
}


function isServerBusyError_(err) {
  if (!err) return false;
  if (err.isServerBusy === true || err.code === 'SERVER_BUSY') return true;
  return isTransientGoogleServiceError_(err);
}


// ยืนยันว่าไฟล์ Spreadsheet ถูกลบจริงหรืออยู่ในถังขยะเท่านั้น (ป้องกัน Timeout หรือสิทธิ์หลุดเผลอสร้างชีตใหม่ทับ GroupNodes)
function isSpreadsheetConfirmedDeletedOrTrashed_(sheetId, openErr) {
  const cleanId = String(sheetId || '').trim();
  if (!cleanId || isTransientGoogleServiceError_(openErr)) return false;


  const openMsg = String((openErr && openErr.message) || openErr || '');
  if (/permission|access denied|not have permission|unauthorized|forbidden/i.test(openMsg)) {
    return false;
  }


  try {
    const file = DriveApp.getFileById(cleanId);
    return Boolean(file && file.isTrashed());
  } catch (driveErr) {
    if (isTransientGoogleServiceError_(driveErr)) return false;
    const driveMsg = String((driveErr && driveErr.message) || driveErr || '');
    if (/permission|access denied|not have permission|unauthorized|forbidden/i.test(driveMsg)) {
      return false;
    }
    const openSaysMissing = /not found|no item|missing|does not exist|invalid argument/i.test(openMsg);
    const driveSaysMissing = /not found|no item|missing|does not exist/i.test(driveMsg);
    return Boolean(openSaysMissing && driveSaysMissing);
  }
}


// ============================================================================
// 🌐 ตัวจัดการรหัสอ้างอิงศูนย์กลาง & ตรวจสอบสิทธิ์ความเป็นเจ้าของสาขาประจำโหนด
// ============================================================================


function getLocalHostSpreadsheet_() {
  if (!LOCAL_SS_MEMO_) {
    LOCAL_SS_MEMO_ = SpreadsheetApp.getActiveSpreadsheet();
  }
  return LOCAL_SS_MEMO_;
}


function getMasterAuthAnchorId_() {
  const cfgId = String(MASTER_SPREADSHEET_ID || '').trim();
  if (cfgId) return cfgId;
  return getLocalHostSpreadsheet_().getId();
}


function isWorkerNode_() {
  const cfgId = String(MASTER_SPREADSHEET_ID || '').trim();
  if (!cfgId) return false;
  try {
    return getLocalHostSpreadsheet_().getId() !== cfgId;
  } catch (e) {
    return false;
  }
}


function getSelfWebAppUrl_() {
  if (SELF_WEBAPP_URL_MEMO_ !== null) return SELF_WEBAPP_URL_MEMO_;
  try {
    SELF_WEBAPP_URL_MEMO_ = String(ScriptApp.getService().getUrl() || '').trim();
  } catch (e) {
    SELF_WEBAPP_URL_MEMO_ = '';
  }
  return SELF_WEBAPP_URL_MEMO_;
}


function extractGasDeploymentId_(urlStr) {
  const m = String(urlStr || '').trim().match(/\/s\/([a-zA-Z0-9_-]{20,})(?:\/|$)/i);
  return m ? m[1] : '';
}


function areSameWebAppUrls_(urlA, urlB) {
  const a = String(urlA || '').split('?')[0].trim();
  const b = String(urlB || '').split('?')[0].trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const idA = extractGasDeploymentId_(a);
  const idB = extractGasDeploymentId_(b);
  return Boolean(idA && idB && idA === idB);
}


function getMasterSpreadsheet_() {
  if (MASTER_SS_MEMO_) return MASTER_SS_MEMO_;
  const cfgId = String(MASTER_SPREADSHEET_ID || '').trim();
  if (cfgId) {
    let isRemoteMaster = true;
    try {
      const localSs = getLocalHostSpreadsheet_();
      if (localSs && localSs.getId() === cfgId) {
        MASTER_SS_MEMO_ = localSs;
        return MASTER_SS_MEMO_;
      }
    } catch (e) {
      isRemoteMaster = true;
    }


    try {
      MASTER_SS_MEMO_ = SpreadsheetApp.openById(cfgId);
      return MASTER_SS_MEMO_;
    } catch (err1) {
      if (isTransientGoogleServiceError_(err1)) {
        try {
          Utilities.sleep(300);
          MASTER_SS_MEMO_ = SpreadsheetApp.openById(cfgId);
          return MASTER_SS_MEMO_;
        } catch (err2) {
          logSystemEvent_('WARN', 'openMasterSheetBusy', 'WORKER', 'SYSTEM', 'เชื่อมต่อ Master Spreadsheet ช้าชั่วคราว ระบบแจ้งให้ลูกข่ายลองใหม่', err2);
          throw createServerBusyError_('เชื่อมต่อฐานข้อมูลหลักชั่วคราวไม่สำเร็จ กรุณาลองใหม่', err2);
        }
      }
      logSystemEvent_('ERROR', 'openMasterSheet', 'WORKER', 'SYSTEM', 'เปิดไฟล์ Master Spreadsheet ไม่สำเร็จ กรุณาตรวจสอบ MASTER_SPREADSHEET_ID และการแชร์สิทธิ์ Viewer', err1);
      if (isRemoteMaster) {
        throw createServerBusyError_('ไม่สามารถอ่านไฟล์ Master Spreadsheet ได้ (ตรวจสอบสิทธิ์แชร์ Viewer)', err1);
      }
    }
  }
  MASTER_SS_MEMO_ = getLocalHostSpreadsheet_();
  return MASTER_SS_MEMO_;
}


function getServerMqttSecret_() {
  const anchorId = getMasterAuthAnchorId_();
  const rawKeyMat = ['PEA_MQTT_AES256_GCM_V1', getEffectivePasswordSalt_(), anchorId].join('|');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawKeyMat, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(digest); // กุญแจ 256-bit ตรงกันทั้ง Master และ Worker ทุกโหนด
}


function decodeBase64UrlUtf8Server_(rawB64Url) {
  const s = String(rawB64Url || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!s || s.length > 240) return '';
  const padLen = (4 - (s.length % 4)) % 4;
  if (padLen === 3) return '';
  const padded = s + '==='.substring(0, padLen);
  try {
    return Utilities.newBlob(Utilities.base64Decode(padded)).getDataAsString('UTF-8');
  } catch (e) {
    return '';
  }
}


function extractExplicitMeterGroupHint_(e, payload, reqGroup) {
  if (reqGroup) return { group: reqGroup, isStrict: true };
  const rawGrpB64 = String((e && e.parameter && e.parameter.grp) || (payload && payload.grp) || '').trim();
  if (rawGrpB64) {
    const decoded = normalizePeaGroupNameServer_(decodeBase64UrlUtf8Server_(rawGrpB64));
    if (decoded) return { group: decoded, isStrict: true };
  }
  const fromOffice = normalizePeaGroupNameServer_(
    (payload && payload.office) ||
    (payload && payload.meterFormState && payload.meterFormState.office) ||
    ''
  );
  if (fromOffice) return { group: fromOffice, isStrict: false };
  return { group: '', isStrict: false };
}


function resolveMeterRequestGroup_(e, payload, reqGroup) {
  const hint = extractExplicitMeterGroupHint_(e, payload, reqGroup);
  return hint.group || 'กฟส.บึง';
}


// ตรวจสอบว่าสาขานี้ประจำอยู่ที่โหนดปัจจุบันหรือไม่ (ป้องกันโหนดย่อยเผลอสร้างไฟล์ชีตผีของสาขาอื่น)
function isGroupHostedOnThisNode_(groupName) {
  const norm = normalizePeaGroupNameServer_(groupName);
  if (!norm) return false;
  if (!isWorkerNode_()) {
    return !getRemoteWorkerUrlForGroup_(norm);
  }

  const masterRoutes = getMasterGroupNodesRoutingMap_();
  const route = masterRoutes && masterRoutes[norm];
  const assignedUrl = route && route.customWebAppUrl ? String(route.customWebAppUrl).trim() : '';

  // หากตารางชีตหลัก (Master GroupNodes) โหลดสำเร็จแล้ว ให้ยึดเส้นทางจาก Master เป็นหลักเสมอ
  // เพื่อป้องกันปัญหา Split-Brain กรณีแอดมินสั่งเกลี่ย/ย้ายสาขาที่มีชีตเดิมออกจากโหนดย่อยนี้ไปยังโหนดอื่นหรือกลับโหนดหลัก
  if (masterRoutes && Object.keys(masterRoutes).length > 0) {
    if (!assignedUrl || !/^https:\/\/script\.google\.com\//i.test(assignedUrl)) return false;
    const selfUrl = getSelfWebAppUrl_();
    if (selfUrl && selfUrl.indexOf('/dev') === -1) {
      return areSameWebAppUrls_(selfUrl, assignedUrl);
    }
  }

  const localMap = getLocalNodeGroupMap_();
  if (localMap && localMap[norm] && localMap[norm].spreadsheetId) return true;
  if (!assignedUrl || !/^https:\/\/script\.google\.com\//i.test(assignedUrl)) return false;

  // กรณีรันผ่าน Trigger หรือโหมด /dev ที่ selfUrl ว่างหรือไม่ใช่ /exec ให้เทียบกับ URL ของสาขาที่มีอยู่ในโหนดนี้แล้ว
  const existingLocalKeys = Object.keys(localMap || {});
  for (let i = 0; i < existingLocalKeys.length; i++) {
    const kRoute = masterRoutes && masterRoutes[existingLocalKeys[i]];
    if (kRoute && kRoute.customWebAppUrl) {
      return areSameWebAppUrls_(kRoute.customWebAppUrl, assignedUrl);
    }
  }
  return true;
}


// ใช้สำหรับคำขอสาธารณะ (เช่น เปิดใบมิเตอร์ / เรดาร์ไฟดับ) ให้ค้นเฉพาะสาขาที่มีชีตข้อมูลอยู่จริงแล้วเท่านั้น ห้ามสั่งสร้างไฟล์ใหม่เด็ดขาด
function hasExistingLocalGroupData_(groupName) {
  const norm = normalizePeaGroupNameServer_(groupName);
  if (!norm || !isGroupHostedOnThisNode_(norm)) return false;
  const localMap = getLocalNodeGroupMap_();
  if (localMap && localMap[norm] && localMap[norm].spreadsheetId) return true;
  if (!isWorkerNode_() && norm === 'กฟส.บึง') {
    const hostSs = getLocalHostSpreadsheet_();
    return Boolean(hostSs && (hostSs.getSheetByName(SHEET_JOBS) || hostSs.getSheetByName(SHEET_TECH_STATE)));
  }
  return false;
}


// ============================================================================
// 📝 ระบบบันทึกสุขภาพระบบและข้อผิดพลาด (SystemLogs ประจำโหนด ไม่ติดสิทธิ์ Viewer)
// ============================================================================


function sanitizeLogCell_(val, maxLen) {
  let s = String(val === undefined || val === null ? '' : val).trim();
  if (!s) return '-';
  s = s.replace(/"(?:password|authToken|sessionToken|mqttKey|base64Data|phone|address|customerName|formattedText)"\s*:\s*"[^"]*"/gi, '"[REDACTED]"');
  s = s.replace(/\b0[2689]\d[\s-]*\d{3}[\s-]*\d{3,4}\b/g, '[REDACTED_TEL]');
  s = s.replace(/\b\d{12}\b/g, '[REDACTED_CA]');
  if (s.length > (maxLen || 500)) s = s.substring(0, maxLen || 500) + '...';
  if (/^[=+\-@']/.test(s)) s = "'" + s;
  return s;
}


function ensureSystemLogsSheet_() {
  const ss = getLocalHostSpreadsheet_();
  let sh = ss.getSheetByName(SHEET_SYSTEM_LOGS);
  if (sh) return sh;
  try {
    sh = ss.insertSheet(SHEET_SYSTEM_LOGS);
    const hdr = sh.getRange(1, 1, 1, 7);
    hdr.setNumberFormat('@');
    hdr.setFontWeight('bold');
    hdr.setBackground('#0f172a');
    hdr.setFontColor('#ffffff');
    hdr.setValues([[
      'วันเวลา (GMT+7)',
      'ระดับ (Level)',
      'คำสั่ง (Action)',
      'สาขา (Group)',
      'ผู้ใช้งาน (User)',
      'สาเหตุหลัก (Message)',
      'รายละเอียดเชิงลึก (Details / Stack)'
    ]]);
    sh.setFrozenRows(1);
    return sh;
  } catch (e) {
    return ss.getSheetByName(SHEET_SYSTEM_LOGS);
  }
}


function logSystemEvent_(level, action, groupName, username, message, detailObj) {
  try {
    const lvl = String(level || 'ERROR').toUpperCase();
    const act = String(action || '-').trim();


    if (lvl === 'WARN') {
      const cache = CacheService.getScriptCache();
      const throttleKey = 'PEA_LOG_THROT_' + act + '_' + computeMd5Hex_(String(message || '')).substring(0, 12);
      if (cache.get(throttleKey)) return;
      cache.put(throttleKey, '1', 15);
    }


    const sh = ensureSystemLogsSheet_();
    if (!sh) return;
    const tsStr = Utilities.formatDate(new Date(), 'GMT+7', 'dd/MM/yyyy HH:mm:ss');
    let detailStr = '';
    if (detailObj) {
      if (detailObj instanceof Error) {
        detailStr = (detailObj.message || String(detailObj)) + (detailObj.stack ? '\n' + detailObj.stack : '');
      } else if (typeof detailObj === 'object') {
        detailStr = JSON.stringify(detailObj);
      } else {
        detailStr = String(detailObj);
      }
    }


    sh.appendRow([
      sanitizeLogCell_(tsStr, 30),
      sanitizeLogCell_(lvl, 15),
      sanitizeLogCell_(act, 40),
      sanitizeLogCell_(groupName || '-', 50),
      sanitizeLogCell_(username || '-', 60),
      sanitizeLogCell_(message || '-', 300),
      sanitizeLogCell_(detailStr || '-', 1200)
    ]);


    const lastRow = sh.getLastRow();
    if (lastRow > MAX_SYSTEM_LOGS + 50) {
      const trimLock = LockService.getScriptLock();
      const alreadyLocked = trimLock.hasLock();
      const gotTrimLock = alreadyLocked ? false : trimLock.tryLock(500);
      if (alreadyLocked || gotTrimLock) {
        try {
          const freshLastRow = sh.getLastRow();
          if (freshLastRow > MAX_SYSTEM_LOGS + 50) {
            sh.deleteRows(2, freshLastRow - MAX_SYSTEM_LOGS);
          }
        } finally {
          if (gotTrimLock) {
            try { trimLock.releaseLock(); } catch (e) {}
          }
        }
      }
    }
  } catch (ignoreErr) {}
}


// ============================================================================
// 📷📄 ระบบจัดเก็บรูปหน้างาน, PDF วัดโหลด & ไฟล์สำรอง CSV ก่อนล้างยอดรายเดือนบน Google Drive
// ============================================================================


function findActiveFolderByName_(parentOrDrive, folderName) {
  const iter = parentOrDrive.getFoldersByName(folderName);
  while (iter.hasNext()) {
    const f = iter.next();
    if (!f.isTrashed()) return f;
  }
  return null;
}


function getOrCreateMainPhotoRootFolder_() {
  const cache = CacheService.getScriptCache();
  const cachedId = cache.get('PEA_PHOTO_ROOT_ID');
  if (cachedId) {
    try {
      const f = DriveApp.getFolderById(cachedId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  const folder = findActiveFolderByName_(DriveApp, PHOTO_ROOT_FOLDER_NAME) || DriveApp.createFolder(PHOTO_ROOT_FOLDER_NAME);
  try { cache.put('PEA_PHOTO_ROOT_ID', folder.getId(), CACHE_TTL_SEC); } catch (e) {}
  return folder;
}


function getOrCreateBranchMonthPhotoFolder_(groupName) {
  const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const nowBkk = new Date(Date.now() + 7 * 3600 * 1000);
  const ymStr = (nowBkk.getUTCFullYear() + 543) + '-' + String(nowBkk.getUTCMonth() + 1).padStart(2, '0');
  const cacheKey = 'PEA_PHDIR_' + computeMd5Hex_(cleanGrp + '_' + ymStr).substring(0, 16);
  const cache = CacheService.getScriptCache();
  const cachedId = cache.get(cacheKey);
  if (cachedId) {
    try {
      const f = DriveApp.getFolderById(cachedId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }


  const dirLock = LockService.getScriptLock();
  const alreadyLocked = dirLock.hasLock();
  const gotLock = alreadyLocked ? false : dirLock.tryLock(8000);
  try {
    const againId = cache.get(cacheKey);
    if (againId) {
      try {
        const f2 = DriveApp.getFolderById(againId);
        if (!f2.isTrashed()) return f2;
      } catch (e) {}
    }
    const rootFolder = getOrCreateMainPhotoRootFolder_();
    const grpFolder = findActiveFolderByName_(rootFolder, cleanGrp) || rootFolder.createFolder(cleanGrp);
    const ymFolder = findActiveFolderByName_(grpFolder, ymStr) || grpFolder.createFolder(ymStr);
    try { cache.put(cacheKey, ymFolder.getId(), CACHE_TTL_SEC); } catch (e) {}
    return ymFolder;
  } finally {
    if (gotLock) { try { dirLock.releaseLock(); } catch (e) {} }
  }
}


function saveResetArchiveCsvToDrive_(csvContent, groupName, periodLabel, username) {
  if (!csvContent) return '';
  try {
    const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
    const safePeriod = String(periodLabel || 'Archive').replace(/[\\/:*?"<>|#%\r\n\s]+/g, '_').substring(0, 30) || 'Archive';
    const tsStr = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmmss');
    const fileName = 'PEA_BackupArchive_' + cleanGrp + '_' + safePeriod + '_' + tsStr + '.csv';
    const folder = getOrCreateBranchMonthPhotoFolder_(cleanGrp);
    const blob = Utilities.newBlob('\uFEFF' + csvContent, 'text/csv;charset=utf-8', fileName);
    const file = folder.createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    return 'https://drive.google.com/file/d/' + file.getId() + '/view';
  } catch (err) {
    logSystemEvent_('WARN', 'saveResetArchiveCsv', groupName, username, 'สร้างไฟล์สำรอง CSV บน Drive ไม่สำเร็จ (ยังดำเนินการล้างยอดในชีตตามปกติ)', err);
    return '';
  }
}


function handleUploadJobPhoto_(payload, groupName) {
  const reqAct = String((payload && payload.action) || 'uploadFile').trim();
  try {
    const b64Input = String((payload && payload.base64Data) || '').trim();
    const commaIdx = b64Input.indexOf(',');
    const rawB64 = (b64Input.indexOf('data:') === 0 && commaIdx !== -1)
      ? b64Input.substring(commaIdx + 1).replace(/\s+/g, '')
      : b64Input.replace(/\s+/g, '');


    if (!rawB64) return { status: 'error', message: 'Empty file payload' };
    if (rawB64.length > 5500000) {
      logSystemEvent_('WARN', reqAct, groupName, payload && payload.authUser, 'ไฟล์อัปโหลดมีขนาดใหญ่เกินกำหนด', { length: rawB64.length });
      return { status: 'error', message: 'File exceeds size limit' };
    }


    const rawMime = String((payload && payload.mimeType) || 'image/jpeg').toLowerCase().trim();
    const isPdf = (rawMime === 'application/pdf');
    const mimeType = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].indexOf(rawMime) !== -1 ? rawMime : 'image/jpeg';
    const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
    const safeLabel = String((payload && payload.jobLabel) || 'Job').replace(/[\\/:*?"<>|#%\r\n]+/g, '_').substring(0, 45).trim() || 'Job';
    const tsStr = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd_HHmmss');
    const fileExt = isPdf ? '.pdf' : (mimeType === 'image/webp' ? '.webp' : (mimeType === 'image/png' ? '.png' : '.jpg'));
    const fileName = 'PEA_' + cleanGrp + '_' + safeLabel + '_' + tsStr + fileExt;


    try {
      const targetFolder = getOrCreateBranchMonthPhotoFolder_(cleanGrp);
      const blob = Utilities.newBlob(Utilities.base64Decode(rawB64), mimeType, fileName);
      const file = targetFolder.createFile(blob);
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}


      const fileId = file.getId();
      return {
        status: 'ok',
        ok: true,
        storageMode: 'drive',
        fileId: fileId,
        fileName: fileName,
        viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId,
        thumbUrl: isPdf ? '' : ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1000'),
        directUrl: isPdf ? ('https://drive.google.com/file/d/' + fileId + '/view') : ('https://lh3.googleusercontent.com/d/' + fileId + '=w1000')
      };
    } catch (driveErr) {
      if (isPdf || rawB64.length > 2200000) throw driveErr;
      // Fallback อัตโนมัติลงแท็บ PhotoVault ใน Google Sheets เมื่อโปรเจ็กต์ GCP ปิดสิทธิ์ Google Drive API (API: drive)
      const vLock = LockService.getScriptLock();
      const alreadyHasLock = vLock.hasLock();
      const gotVLock = alreadyHasLock ? false : vLock.tryLock(8000);
      try {
        const ss = openGroupSpreadsheet_(cleanGrp);
        const existing = readKeyedSheetRecords_(ss, SHEET_PHOTO_VAULT, true);
        const randHex = computeMd5Hex_(cleanGrp + '_' + fileName + '_' + Math.random()).substring(0, 8);
        const vaultId = 'shph_' + tsStr + '_' + randHex;
        const nowIso = new Date().toISOString();
        const recObj = {
          fileId: vaultId,
          fileName: fileName,
          mimeType: mimeType,
          group: cleanGrp,
          createdAt: nowIso,
          base64Data: rawB64
        };
        const nextRecords = [{ key: vaultId, data: recObj }];
        for (let i = 0; i < existing.length && nextRecords.length < MAX_PHOTO_VAULT_PER_GROUP; i++) {
          if (existing[i] && existing[i].key && existing[i].key !== vaultId && existing[i].data) {
            nextRecords.push(existing[i]);
          }
        }
        writeKeyedSheetRecords_(ss, SHEET_PHOTO_VAULT, nextRecords);
        logSystemEvent_('WARN', reqAct, cleanGrp, payload && payload.authUser, 'Drive API ถูกจำกัดสิทธิ์ ระบบสลับเก็บรูปลงแท็บ PhotoVault ใน Google Sheets อัตโนมัติ', { vaultId: vaultId, reason: String(driveErr) });
        const dataUri = 'data:' + mimeType + ';base64,' + rawB64;
        return {
          status: 'ok',
          ok: true,
          storageMode: 'sheet_vault',
          fileId: vaultId,
          fileName: fileName,
          mimeType: mimeType,
          base64Data: rawB64,
          viewUrl: dataUri,
          downloadUrl: dataUri,
          thumbUrl: dataUri,
          directUrl: dataUri
        };
      } finally {
        if (gotVLock) { try { vLock.releaseLock(); } catch (e) {} }
      }
    }
  } catch (err) {
    logSystemEvent_('ERROR', reqAct, groupName, payload && payload.authUser, 'อัปโหลดไฟล์ขึ้น Google Drive ล้มเหลว', err);
    return { status: 'error', ok: false, message: String(err) };
  }
}


function extractDriveFileIdServer_(idOrUrl) {
  const s = String(idOrUrl || '').trim();
  if (!s || s.indexOf('pdfview=1') !== -1) return '';
  if (/^shph_[a-zA-Z0-9_-]{8,58}$/.test(s)) return s;
  if (/^[a-zA-Z0-9_-]{25,60}$/.test(s)) return s;
  const m = s.match(/\/file\/d\/([a-zA-Z0-9_-]{25,60})/i) ||
            s.match(/[?&]id=([a-zA-Z0-9_-]{25,60})/i) ||
            s.match(/\/d\/([a-zA-Z0-9_-]{25,60})/i);
  return m ? m[1] : '';
}


function trashTxPdfFileSafe_(fileIdOrUrl, groupName, auth) {
  const fileId = extractDriveFileIdServer_(fileIdOrUrl);
  if (!fileId || fileId.indexOf('shph_') === 0) return { trashed: false, reason: 'NO_FILE_ID' };
  try {
    const file = DriveApp.getFileById(fileId);
    const mime = String(file.getMimeType() || '').toLowerCase();
    const fName = String(file.getName() || '');
    if (mime !== 'application/pdf' || fName.indexOf('PEA_') !== 0) {
      logSystemEvent_('WARN', 'deleteTxPdf', groupName, auth && auth.username, 'ปฏิเสธการลบไฟล์ที่ไม่ใช่ใบรายงาน PDF ของระบบ', { fileId: fileId, mime: mime, name: fName });
      return { trashed: false, reason: 'FORBIDDEN_FILE_TYPE' };
    }
    if (auth && auth.role !== 'admin') {
      const userGrp = normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง';
      if (fName.indexOf('PEA_' + userGrp + '_') !== 0) {
        logSystemEvent_('WARN', 'deleteTxPdf', userGrp, auth.username, 'ปฏิเสธการลบไฟล์ PDF ข้ามสาขา', { fileId: fileId, name: fName });
        return { trashed: false, reason: 'FORBIDDEN_CROSS_BRANCH' };
      }
    }
    file.setTrashed(true);
    return { trashed: true, fileId: fileId, fileName: fName };
  } catch (err) {
    return { trashed: false, fileId: fileId, reason: String(err) };
  }
}


function handleGetJobPhotoBase64_(payload, groupName, auth) {
  const rawIds = Array.isArray(payload && payload.fileIds)
    ? payload.fileIds
    : (payload && payload.fileId ? [payload.fileId] : []);
  const cleanIds = rawIds.map(extractDriveFileIdServer_).filter(Boolean).slice(0, 3);
  if (!cleanIds.length) return { status: 'error', message: 'No valid fileIds' };


  const outFiles = [];
  const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  let vaultMap = null;
  for (let i = 0; i < cleanIds.length; i++) {
    const fid = cleanIds[i];
    if (fid.indexOf('shph_') === 0) {
      try {
        if (!vaultMap) {
          vaultMap = {};
          const ss = openGroupSpreadsheet_(cleanGrp);
          const vRecs = readKeyedSheetRecords_(ss, SHEET_PHOTO_VAULT, true);
          for (let v = 0; v < vRecs.length; v++) {
            if (vRecs[v] && vRecs[v].key && vRecs[v].data) vaultMap[vRecs[v].key] = vRecs[v].data;
          }
        }
        const hit = vaultMap[fid];
        if (hit && hit.base64Data) {
          if (auth && auth.role !== 'admin') {
            const userGrp = normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง';
            if (hit.group && normalizePeaGroupNameServer_(hit.group) !== userGrp) continue;
          }
          outFiles.push({
            fileId: fid,
            fileName: String(hit.fileName || (fid + '.jpg')),
            mimeType: String(hit.mimeType || 'image/jpeg'),
            base64Data: String(hit.base64Data)
          });
        }
      } catch (ve) {}
      continue;
    }
    try {
      const file = DriveApp.getFileById(fid);
      if (file.isTrashed()) continue;
      const mime = String(file.getMimeType() || '').toLowerCase();
      const fName = String(file.getName() || '');
      if (mime.indexOf('image/') !== 0 || fName.indexOf('PEA_') !== 0) continue;
      if (auth && auth.role !== 'admin') {
        const userGrp = normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง';
        if (fName.indexOf('PEA_' + userGrp + '_') !== 0 && fName.indexOf('_PM_') === -1) continue;
      }
      const bytes = file.getBlob().getBytes();
      if (bytes.length > 5000000) continue;
      outFiles.push({
        fileId: fid,
        fileName: fName,
        mimeType: mime,
        base64Data: Utilities.base64Encode(bytes)
      });
    } catch (e) {}
  }
  return { status: 'ok', ok: true, files: outFiles };
}


function handleDeleteJobPhotos_(payload, groupName, auth) {
  const rawIds = Array.isArray(payload && payload.fileIds)
    ? payload.fileIds
    : (payload && payload.fileId ? [payload.fileId] : []);
  const cleanIds = rawIds.map(extractDriveFileIdServer_).filter(Boolean).slice(0, 6);
  let trashedCount = 0;
  const trashedIds = [];
  const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const vaultDeleteSet = {};
  let hasVaultTarget = false;
  for (let i = 0; i < cleanIds.length; i++) {
    if (cleanIds[i].indexOf('shph_') === 0) {
      vaultDeleteSet[cleanIds[i]] = true;
      hasVaultTarget = true;
    }
  }
  if (hasVaultTarget) {
    const vLock = LockService.getScriptLock();
    const alreadyHasLock = vLock.hasLock();
    const gotVLock = alreadyHasLock ? false : vLock.tryLock(8000);
    try {
      const ss = openGroupSpreadsheet_(cleanGrp);
      const vRecs = readKeyedSheetRecords_(ss, SHEET_PHOTO_VAULT, true);
      const kept = [];
      const userGrp = (auth && auth.role !== 'admin') ? (normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง') : '';
      for (let v = 0; v < vRecs.length; v++) {
        const rec = vRecs[v];
        if (!rec || !rec.key) continue;
        if (vaultDeleteSet[rec.key]) {
          const recGrp = normalizePeaGroupNameServer_(rec.data && rec.data.group) || cleanGrp;
          if (userGrp && recGrp !== userGrp) {
            kept.push(rec);
            continue;
          }
          trashedCount++;
          trashedIds.push(rec.key);
        } else {
          kept.push(rec);
        }
      }
      if (kept.length !== vRecs.length) {
        writeKeyedSheetRecords_(ss, SHEET_PHOTO_VAULT, kept);
      }
    } catch (ve) {}
    finally {
      if (gotVLock) { try { vLock.releaseLock(); } catch (e) {} }
    }
  }
  for (let i = 0; i < cleanIds.length; i++) {
    const fid = cleanIds[i];
    if (fid.indexOf('shph_') === 0) continue;
    try {
      const file = DriveApp.getFileById(fid);
      const mime = String(file.getMimeType() || '').toLowerCase();
      const fName = String(file.getName() || '');
      if (mime.indexOf('image/') !== 0 || fName.indexOf('PEA_') !== 0) continue;
      if (auth && auth.role !== 'admin') {
        const userGrp = normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง';
        if (fName.indexOf('PEA_' + userGrp + '_') !== 0) continue;
      }
      file.setTrashed(true);
      trashedCount++;
      trashedIds.push(fid);
    } catch (e) {}
  }
  return { status: 'ok', ok: true, trashedCount: trashedCount, trashedIds: trashedIds };
}


// ============================================================================
// 🔒 ระบบล็อกป้องกันแท็บ Pins & ฟังก์ชันเริ่มต้นระบบสำหรับแอดมิน (Admin Setup)
// ============================================================================


function protectPinsSheetTab_(ss) {
  if (!ss) return false;
  const sh = ss.getSheetByName(SHEET_PINS);
  if (!sh) return false;
  try { sh.setTabColor('#dc2626'); } catch (e) {}


  try {
    const shProts = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET) || [];
    let hardProt = null;
    for (let i = 0; i < shProts.length; i++) {
      if (!shProts[i].isWarningOnly()) { hardProt = shProts[i]; break; }
    }
    if (!hardProt) hardProt = sh.protect();
    hardProt.setDescription('🔒 ระบบล็อกอัตโนมัติ: ห้ามแก้ไขแท็บ Pins ด้วยมือ (แก้ผ่านหน้าเว็บแอปเท่านั้น)');
    hardProt.setWarningOnly(false);
    const me = Session.getEffectiveUser();
    const meEmail = me ? String(me.getEmail() || '').toLowerCase() : '';
    if (me) hardProt.addEditor(me);
    const editors = (hardProt.getEditors() || []).filter(function(ed) {
      return String(ed.getEmail() || '').toLowerCase() !== meEmail;
    });
    if (editors.length > 0) hardProt.removeEditors(editors);
    if (hardProt.canDomainEdit()) hardProt.setDomainEdit(false);
  } catch (e) {}


  try {
    const rgProts = sh.getProtections(SpreadsheetApp.ProtectionType.RANGE) || [];
    let warnProt = null;
    for (let i = 0; i < rgProts.length; i++) {
      if (rgProts[i].isWarningOnly()) { warnProt = rgProts[i]; break; }
    }
    const targetRange = sh.getRange(1, 1, Math.max(1, sh.getMaxRows()), Math.max(1, sh.getMaxColumns()));
    if (!warnProt) warnProt = targetRange.protect();
    else warnProt.setRange(targetRange);
    warnProt.setDescription('⚠️ คำเตือนเจ้าของไฟล์: ห้ามลบหรือพิมพ์แก้โค้ด JSON ผังสายไฟ SCADA ในแท็บ Pins ด้วยมือ');
    warnProt.setWarningOnly(true);
  } catch (e) {}
  return true;
}


function lockAllExistingPinsSheets() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const visitedIds = {};
    const targetList = [getLocalHostSpreadsheet_()];
    visitedIds[targetList[0].getId()] = true;


    const localNodes = readGroupNodesDirectFromSheet_(getLocalHostSpreadsheet_());
    Object.keys(localNodes).forEach(function(grp) {
      const sid = localNodes[grp] && localNodes[grp].spreadsheetId;
      if (sid && !visitedIds[sid]) {
        try {
          const ss = SpreadsheetApp.openById(sid);
          visitedIds[sid] = true;
          targetList.push(ss);
        } catch (e) {}
      }
    });


    let lockedCount = 0;
    targetList.forEach(function(ss) {
      if (protectPinsSheetTab_(ss)) lockedCount++;
    });


    flushDirtySheetsSafe_();
    logSystemEvent_('INFO', 'lockPinsSheets', 'LOCAL_NODE', 'admin', 'ตั้งค่าล็อกป้องกันการเผลอแก้แท็บ Pins เรียบร้อย', { lockedSheets: lockedCount });
    Logger.log('🔒 ล็อกป้องกันแท็บ Pins เรียบร้อยจำนวน ' + lockedCount + ' ไฟล์');
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}


// 🚀 กดปุ่ม "เรียกใช้ (Run)" ที่ฟังก์ชันนี้ 1 ครั้งหลังวางโค้ดในแต่ละบัญชี เพื่ออนุญาตสิทธิ์ทั้งหมด
function authorizeAndInitGroupSheets() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const users = getUsersData_();
    if (!isWorkerNode_()) {
      syncAllUserGroupsToSheets_(users);
    } else {
      Logger.log('🌐 โหมด Worker Node เชื่อมอ่านบัญชี Users จาก Master (' + users.length + ' บัญชี) สำเร็จ');
    }
    if (typeof UrlFetchApp !== 'undefined') {
      Logger.log('🌐 พร้อมใช้งานระบบคลายลิงก์สั้นและเชื่อมต่อข้ามโหนด (UrlFetchApp)');
    }
    if (typeof DriveApp !== 'undefined') {
      const photoRoot = getOrCreateMainPhotoRootFolder_();
      Logger.log('📷 พร้อมใช้งานโฟลเดอร์เก็บรูป/PDF/Archive บน Google Drive: ' + photoRoot.getName());
    }
    ensureSystemLogsSheet_();
    protectPinsSheetTab_(getLocalHostSpreadsheet_());
    logSystemEvent_('INFO', 'initSystem', isWorkerNode_() ? 'WORKER' : 'MASTER', 'admin', 'เริ่มต้นระบบและตรวจสอบสิทธิ์เรียบร้อย', '');
    flushDirtySheetsSafe_();
    Logger.log('✅ เริ่มต้นระบบเรียบร้อยแล้ว (' + (isWorkerNode_() ? 'Worker Node' : 'Master Node') + ')');
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}


// ล้างแคชตาราง GroupNodes, รายชื่อ Users และกุญแจเข้ารหัสใน RAM ทันทีเมื่อแก้ไขการตั้งค่าโหนดหรือบัญชีผู้ใช้
var LAST_WORKER_CACHE_INV_MS_ = 0;


function refreshGroupNodesCache(skipRemoteBroadcastOpt) {
  const anchorHash = computeMd5Hex_(getMasterAuthAnchorId_()).substring(0, 12);
  const cache = CacheService.getScriptCache();
  cache.removeAll([
    'PEA_V65_NODES',
    'PEA_V65_WKR_POOL',
    'PEA_V65_LOCAL_NODES',
    'PEA_V65_MASTER_ROUTES',
    'PEA_V65_USERS_META',
    'PEA_WKR_GREL_CNT',
    'PEA_WKR_RREL_LOCK',
    'PEA_PII_MK_CACHE_V1',
    'PEA_PII_MK_V2_' + anchorHash,
    'PEA_CUSTOM_SALT_CACHE_V1'
  ]);
  if (typeof cleanupCacheSlotChunks_ === 'function') {
    cleanupCacheSlotChunks_(cache, 'PEA_V65_USERS', 'A', 0, MAX_CACHE_CHUNKS);
    cleanupCacheSlotChunks_(cache, 'PEA_V65_USERS', 'B', 0, MAX_CACHE_CHUNKS);
  }
  PII_SUBKEYS_MEMO_ = null;
  EFFECTIVE_SALT_MEMO_ = null;
  SELF_WEBAPP_URL_MEMO_ = null;
  if (typeof bumpGlobalMetaDataEtag_ === 'function') {
    bumpGlobalMetaDataEtag_();
  }
  if (typeof bumpGlobalMetaDataEtag_ === 'function') {
    bumpGlobalMetaDataEtag_();
  }
  if (!skipRemoteBroadcastOpt && !isWorkerNode_() && typeof broadcastWorkerCacheInvalidation_ === 'function' && (Date.now() - LAST_WORKER_CACHE_INV_MS_ > 3000)) {
    LAST_WORKER_CACHE_INV_MS_ = Date.now();
    try { broadcastWorkerCacheInvalidation_(); } catch (e) {}
  }
  Logger.log('✅ ล้างแคช GroupNodes, Users และรีเซ็ตกุญแจเข้ารหัสใน RAM เรียบร้อย พร้อมใช้งานทันที');
}


// ============================================================================
// 🔐 ระบบยืนยันตัวตน HMAC-SHA256, Multi-Node Proxy & เกราะป้องกันการสุ่มรหัสผ่าน
// ============================================================================


function makeShortJobIdServer_(dtStr) {
  const s = String(dtStr || '').trim();
  if (!s || s === '-') return '';
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?(?:\.(\d+))?$/);
  if (m) {
    const numStr = ('0' + m[1]).slice(-2) + ('0' + m[2]).slice(-2) + m[3] +
                   ('0' + m[4]).slice(-2) + ('0' + m[5]).slice(-2) + ('00' + (m[6] || '00')).slice(-2);
    const b36 = Number(numStr).toString(36);
    return m[7] ? (b36 + '_' + Number(m[7]).toString(36)) : b36;
  }
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) {
    h ^= s.charCodeAt(k);
    h = Math.imul(h, 0x01000193);
  }
  return 'k' + (h >>> 0).toString(36);
}


function createServerAuthToken_(accountObj, issuedAtMsOpt, saltOverrideOpt) {
  const parsed = parseRoleString_(accountObj.role);
  const baseId = getUserBaseIdServer_(accountObj.username);
  const ts = String(issuedAtMsOpt || Date.now());
  const anchorId = getMasterAuthAnchorId_();
  const activeSalt = String(saltOverrideOpt || getEffectivePasswordSalt_());
  const rawSigInput = [
    'PEA_V65_TOK',
    activeSalt,
    anchorId,
    baseId,
    parsed.role,
    String(accountObj.password || ''),
    ts
  ].join('|');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawSigInput, Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    const b = digest[i] < 0 ? digest[i] + 256 : digest[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return 'st1_' + ts + '_' + hex.substring(0, 32);
}


// โหลดรายชื่อ Users ใหม่จากชีตแม่แบบจำกัดความถี่รายชื่อ (ไม่บล็อกข้ามคน และกันยิงรัวกวนชีตแม่)
function reloadWorkerUsersCacheThrottled_(usernameHint) {
  try {
    const cache = CacheService.getScriptCache();
    const uKey = 'PEA_WKR_UREL_' + computeMd5Hex_(String(usernameHint || '').toLowerCase()).substring(0, 12);
    if (cache.get(uKey)) return false;
    const gCount = parseInt(cache.get('PEA_WKR_GREL_CNT') || '0', 10) || 0;
    if (gCount >= 6) return false;
    cache.put(uKey, '1', 10);
    cache.put('PEA_WKR_GREL_CNT', String(gCount + 1), 15);
    cache.remove('PEA_V65_USERS_META');
    return true;
  } catch (e) {
    return false;
  }
}


function verifyRequestAuth_(authUserRaw, authTokenRaw, usersArrayOpt) {
  const uIn = String(authUserRaw || '').trim();
  const tok = String(authTokenRaw || '').trim();
  if (!uIn || !tok) return { ok: false };


  const tryMatchUsers = function(usersList) {
    let matchedAcc = null;
    for (let i = 0; i < (usersList || []).length; i++) {
      if (isUsernameMatchingServer_(uIn, usersList[i].username)) {
        matchedAcc = usersList[i];
        break;
      }
    }
    if (!matchedAcc) return null;


    const parsed = parseRoleString_(matchedAcc.role);
    let tokenValid = false;
    if (tok.indexOf('st1_') === 0) {
      const parts = tok.split('_');
      if (parts.length === 3) {
        const tsNum = Number(parts[1] || 0);
        const ageMs = Date.now() - tsNum;
        // กั้นเวลาอนาคตเกิน 5 นาที และตรวจสอบการสั่งรีเซ็ตเซสชัน (reset_<ts>) ในคอลัมน์ role
        if (tsNum > 0 && ageMs >= -TOKEN_MAX_FUTURE_SKEW_MS && ageMs <= TOKEN_MAX_AGE_MS) {
          let revokedByReset = false;
          if (parsed.sessionToken && parsed.sessionToken.indexOf('reset_') === 0) {
            const mRst = parsed.sessionToken.match(/^reset_(\d{11,15})/);
            if (mRst && tsNum < Number(mRst[1])) {
              revokedByReset = true;
            }
          }
          if (!revokedByReset) {
            const effSalt = getEffectivePasswordSalt_();
            if (
              constantTimeEqualStr_(createServerAuthToken_(matchedAcc, parts[1], effSalt), tok) ||
              (effSalt !== PASSWORD_SALT && constantTimeEqualStr_(createServerAuthToken_(matchedAcc, parts[1], PASSWORD_SALT), tok))
            ) {
              tokenValid = true;
            }
          }
        }
      }
    } else if (parsed.sessionToken && parsed.sessionToken.indexOf('sess_') === 0 && tok === parsed.sessionToken) {
      tokenValid = true;
    }
    if (!tokenValid) return false;


    const extractedGroup = getUserGroupNameServer_(matchedAcc.username, false);
    const userGroup = extractedGroup || (parsed.role !== 'admin' ? 'กฟส.บึง' : '');
    return {
      ok: true,
      username: matchedAcc.username,
      role: parsed.role,
      group: userGroup,
      displayName: parsed.displayName
    };
  };


  const initialUsers = usersArrayOpt || getUsersData_();
  let res = tryMatchUsers(initialUsers);
  if ((!res || !res.ok) && isWorkerNode_()) {
    const looksValidToken = (tok.indexOf('st1_') === 0 || tok.indexOf('sess_') === 0);
    if (looksValidToken) {
      reloadWorkerUsersCacheThrottled_(uIn);
      res = tryMatchUsers(getUsersData_());
    }
  }
  return (res && res.ok) ? res : { ok: false };
}


function collectOrderedMeterSearchGroups_(preferredGroup, nodesMap, rawUsers) {
  const searchGroups = [];
  if (preferredGroup && isKnownOrValidSystemGroup_(preferredGroup, nodesMap, rawUsers)) {
    searchGroups.push(preferredGroup);
  }
  if (searchGroups.indexOf('กฟส.บึง') === -1) searchGroups.push('กฟส.บึง');
  Object.keys(nodesMap || {}).forEach(function(g) {
    const ng = normalizePeaGroupNameServer_(g);
    if (ng && searchGroups.indexOf(ng) === -1) searchGroups.push(ng);
  });
  (rawUsers || []).forEach(function(u) {
    const ug = getUserGroupNameServer_(u && u.username, false);
    if (ug && searchGroups.indexOf(ug) === -1) searchGroups.push(ug);
  });
  return searchGroups;
}


const SEC_LOGIN_MAX_FAIL = 5;
const SEC_LOGIN_LOCKOUT_SEC = 300;
const SEC_PUBLIC_SHORTURL_MAX = 60;
const SEC_PUBLIC_SHORTURL_WIN_SEC = 600;
const SEC_MAX_POST_CHARS = 7000000;
const DATA_ETAG_TTL_SEC = 180;


function makeFreshEtagToken_() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}


function makeGroupEtagCacheKey_(groupName) {
  const norm = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  return 'PEA_ETAG_GRP_' + computeMd5Hex_(norm).substring(0, 12);
}


function bumpGlobalMetaDataEtag_() {
  try {
    const cache = CacheService.getScriptCache();
    const tok = makeFreshEtagToken_();
    cache.putAll({
      'PEA_ETAG_GLOBAL_META': tok,
      'PEA_ETAG_ALL_LOCAL': tok
    }, DATA_ETAG_TTL_SEC);
  } catch (e) {}
}


function bumpGroupDataEtag_(groupName) {
  try {
    const cache = CacheService.getScriptCache();
    const tok = makeFreshEtagToken_();
    const putObj = { 'PEA_ETAG_ALL_LOCAL': tok };
    putObj[makeGroupEtagCacheKey_(groupName)] = tok;
    cache.putAll(putObj, DATA_ETAG_TTL_SEC);
  } catch (e) {}
}


function getScopeDataEtag_(activeGroupLabel, authRole) {
  try {
    const cache = CacheService.getScriptCache();
    const scopeKey = (activeGroupLabel === 'ALL')
      ? 'PEA_ETAG_ALL_LOCAL'
      : makeGroupEtagCacheKey_(activeGroupLabel);
    const rawMap = cache.getAll(['PEA_ETAG_GLOBAL_META', scopeKey]);
    let metaTok = rawMap['PEA_ETAG_GLOBAL_META'];
    let scopeTok = rawMap[scopeKey];
    const missingObj = {};
    if (!metaTok) {
      metaTok = makeFreshEtagToken_();
      missingObj['PEA_ETAG_GLOBAL_META'] = metaTok;
    }
    if (!scopeTok) {
      scopeTok = makeFreshEtagToken_();
      missingObj[scopeKey] = scopeTok;
    }
    if (Object.keys(missingObj).length > 0) {
      cache.putAll(missingObj, DATA_ETAG_TTL_SEC);
    }
    return 'v1-' + metaTok + '-' + scopeTok + '-' + String(authRole || 'user');
  } catch (e) {
    return '';
  }
}


function readSecCountVal_(rawVal, resetTs) {
  if (!rawVal) return 0;
  const parts = String(rawVal).split('|');
  const cnt = parseInt(parts[0] || '0', 10) || 0;
  const ts = Number(parts[1] || 0);
  if (resetTs > 0 && ts > 0 && ts < resetTs) return 0;
  return cnt;
}


function getSecCountersMap_(keysArray) {
  try {
    const cache = CacheService.getScriptCache();
    const rawMap = cache.getAll((keysArray || []).concat(['PEA_SEC_RESET_TS']));
    const resetTs = Number(rawMap['PEA_SEC_RESET_TS'] || 0);
    const out = {};
    (keysArray || []).forEach(function(k) {
      out[k] = readSecCountVal_(rawMap[k], resetTs);
    });
    return out;
  } catch (e) {
    return {};
  }
}


function bumpSecCounterWithTs_(key, ttlSec) {
  try {
    const cache = CacheService.getScriptCache();
    const rawMap = cache.getAll([key, 'PEA_SEC_RESET_TS']);
    const resetTs = Number(rawMap['PEA_SEC_RESET_TS'] || 0);
    const next = readSecCountVal_(rawMap[key], resetTs) + 1;
    cache.put(key, next + '|' + Date.now(), ttlSec);
    return next;
  } catch (e) {
    return 1;
  }
}


function clearSecCounterSafe_(key) {
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
}


function resetSecurityRateLimits() {
  CacheService.getScriptCache().put('PEA_SEC_RESET_TS', String(Date.now()), CACHE_TTL_SEC);
  Logger.log('✅ ปลดล็อกตัวนับป้องกันการสุ่มรหัสผ่านและโควตาสาธารณะทั้งหมดเรียบร้อย');
}


function handleLoginSecure_(payload) {
  const inputUser = String(payload.username || payload.rawUsername || '').trim();
  const rawUserAlt = String(payload.rawUsername || '').trim();
  const inputPass = String(payload.password || '').trim();
  const checkOnly = Boolean(payload.checkOnly);


  if (!inputUser || !inputPass || inputUser.length > 120 || inputPass.length > 128) {
    return { status: 'ok', authenticated: false, verified: false, message: 'รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง' };
  }


  const unknownFailKey = 'PEA_SEC_LUFAIL_' + computeMd5Hex_(inputUser.toLowerCase()).substring(0, 16);
  const unkCounts = getSecCountersMap_([unknownFailKey]);
  if ((unkCounts[unknownFailKey] || 0) >= SEC_LOGIN_MAX_FAIL) {
    return {
      status: 'ok',
      authenticated: false,
      verified: false,
      rateLimited: true,
      message: 'กรอกรหัสผ่านผิดเกินกำหนด ระบบล็อกบัญชีนี้ชั่วคราว 5 นาที'
    };
  }


  let preUsers = getUsersData_();
  let matchedCandidates = [];
  for (let i = 0; i < preUsers.length; i++) {
    const isUserMatch = isUsernameMatchingServer_(inputUser, preUsers[i].username) ||
                        (rawUserAlt && isUsernameMatchingServer_(rawUserAlt, preUsers[i].username));
    if (isUserMatch) matchedCandidates.push(i);
  }
  if (matchedCandidates.length === 0 && isWorkerNode_()) {
    reloadWorkerUsersCacheThrottled_(inputUser);
    preUsers = getUsersData_();
    for (let j = 0; j < preUsers.length; j++) {
      const isMatch2 = isUsernameMatchingServer_(inputUser, preUsers[j].username) ||
                       (rawUserAlt && isUsernameMatchingServer_(rawUserAlt, preUsers[j].username));
      if (isMatch2) matchedCandidates.push(j);
    }
  }


  if (matchedCandidates.length === 0) {
    const nextUnkFail = bumpSecCounterWithTs_(unknownFailKey, SEC_LOGIN_LOCKOUT_SEC);
    if (nextUnkFail === SEC_LOGIN_MAX_FAIL) {
      logSystemEvent_('WARN', 'loginUnknownLockout', '', inputUser.substring(0, 40), 'กรอกรหัสพนักงานที่ไม่พบในระบบผิดครบ 5 ครั้ง ล็อกชั่วคราว 5 นาที', '');
    }
    return { status: 'ok', authenticated: false, verified: false, message: 'รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง' };
  }


  const targetAccForKey = preUsers[matchedCandidates[0]];
  const canonicalKey = (getUserBaseIdServer_(targetAccForKey.username) + '|' + getUserGroupNameServer_(targetAccForKey.username, false)).toLowerCase();
  const userFailKey = 'PEA_SEC_LFAIL_' + computeMd5Hex_(canonicalKey).substring(0, 16);
  const secCounts = getSecCountersMap_([userFailKey]);


  if ((secCounts[userFailKey] || 0) >= SEC_LOGIN_MAX_FAIL) {
    logSystemEvent_('WARN', 'loginRateLimit', '', targetAccForKey.username, 'ระงับการล็อกอินบัญชีนี้ชั่วคราว 5 นาที เนื่องจากรหัสผิดเกินกำหนด', {
      userFails: secCounts[userFailKey] || 0
    });
    return {
      status: 'ok',
      authenticated: false,
      verified: false,
      rateLimited: true,
      message: 'กรอกรหัสผ่านผิดเกินกำหนด ระบบล็อกบัญชีนี้ชั่วคราว 5 นาที'
    };
  }


  let preMatchIdx = -1;
  for (let k = 0; k < matchedCandidates.length; k++) {
    const idx = matchedCandidates[k];
    if (verifyPasswordMatch_(inputPass, preUsers[idx].password)) {
      preMatchIdx = idx;
      break;
    }
  }


  if (preMatchIdx === -1 && isWorkerNode_()) {
    reloadWorkerUsersCacheThrottled_(inputUser);
    preUsers = getUsersData_();
    for (let m = 0; m < preUsers.length; m++) {
      const isM = isUsernameMatchingServer_(inputUser, preUsers[m].username) ||
                  (rawUserAlt && isUsernameMatchingServer_(rawUserAlt, preUsers[m].username));
      if (isM && verifyPasswordMatch_(inputPass, preUsers[m].password)) {
        preMatchIdx = m;
        break;
      }
    }
  }


  if (preMatchIdx === -1) {
    const nextFail = bumpSecCounterWithTs_(userFailKey, SEC_LOGIN_LOCKOUT_SEC);
    if (nextFail === SEC_LOGIN_MAX_FAIL) {
      logSystemEvent_('WARN', 'loginLockout', '', targetAccForKey.username, 'กรอกรหัสผ่านผิดครบ 5 ครั้ง ล็อกเฉพาะบัญชีนี้ชั่วคราว 5 นาที', '');
    }
    return { status: 'ok', authenticated: false, verified: false, message: 'รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง' };
  }


  clearSecCounterSafe_(userFailKey);
  clearSecCounterSafe_(unknownFailKey);


  const accSnap = preUsers[preMatchIdx];
  const parsedSnap = parseRoleString_(accSnap.role);
  const extGrpSnap = getUserGroupNameServer_(accSnap.username, false);
  const usrGrpSnap = extGrpSnap || (parsedSnap.role !== 'admin' ? 'กฟส.บึง' : '');
  const routesSnap = getMasterGroupNodesRoutingMap_();
  const routeNodeSnap = usrGrpSnap ? routesSnap[usrGrpSnap] : null;
  const needsPlainPassUpgrade = String(accSnap.password || '').indexOf('sha256$') !== 0;
  let needsResetStampUpgrade = false;
  if (parsedSnap.sessionToken && parsedSnap.sessionToken.indexOf('reset_') === 0) {
    const mRstLogin = parsedSnap.sessionToken.match(/^reset_(\d{11,15})/);
    if (mRstLogin && Number(mRstLogin[1]) > Date.now()) needsResetStampUpgrade = true;
  }
  const needsInitialBranchSheet = Boolean(!isWorkerNode_() && !checkOnly && usrGrpSnap && parsedSnap.role !== 'admin' && !routeNodeSnap);


  // ทางด่วน RAM (Stateless HMAC): หากไม่ต้องอัปเกรดรหัสผ่าน Plaintext และสาขามีข้อมูลใน GroupNodes แล้ว ไม่ต้องแย่ง ScriptLock เขียนชีต
  if (checkOnly || isWorkerNode_() || (!needsPlainPassUpgrade && !needsResetStampUpgrade && !needsInitialBranchSheet)) {
    const tokSnap = createServerAuthToken_({
      username: accSnap.username,
      role: accSnap.role,
      password: hashPasswordSha256_(accSnap.password)
    });
    return {
      status: 'ok',
      authenticated: true,
      verified: true,
      mqttKey: getServerMqttSecret_(),
      sheetUrl: checkOnly ? undefined : (routeNodeSnap ? (routeNodeSnap.sheetUrl || '') : ''),
      targetApiUrl: (!checkOnly && parsedSnap.role !== 'admin' && routeNodeSnap && routeNodeSnap.customWebAppUrl) ? routeNodeSnap.customWebAppUrl : '',
      groupNodes: checkOnly ? undefined : routesSnap,
      user: {
        username: accSnap.username,
        role: parsedSnap.role || 'user',
        group: parsedSnap.role === 'admin' ? '' : usrGrpSnap,
        sessionToken: tokSnap,
        displayName: parsedSnap.displayName
      },
      users: checkOnly ? undefined : sanitizeUsersForClient_(preUsers),
      serverTime: new Date().toISOString()
    };
  }


  const loginLock = LockService.getScriptLock();
  if (!loginLock.tryLock(SCRIPT_LOCK_WAIT_MS)) {
    logSystemEvent_('WARN', 'login', '', inputUser, 'คิวเข้าสู่ระบบหนาแน่นเกิน 12 วินาที (Lock Timeout)', '');
    return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Server busy, please retry' };
  }


  try {
    const users = getUsersData_();
    let matchedIndex = -1;
    for (let i = 0; i < users.length; i++) {
      const isUserMatch = isUsernameMatchingServer_(inputUser, users[i].username) ||
                          (rawUserAlt && isUsernameMatchingServer_(rawUserAlt, users[i].username));
      if (isUserMatch && verifyPasswordMatch_(inputPass, users[i].password)) {
        matchedIndex = i;
        break;
      }
    }
    if (matchedIndex === -1) {
      return { status: 'ok', authenticated: false, verified: false, message: 'รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง' };
    }


    const matchedAcc = users[matchedIndex];
    const parsed = parseRoleString_(matchedAcc.role);
    const extractedGroup = getUserGroupNameServer_(matchedAcc.username, false);
    const userGroup = extractedGroup || (parsed.role !== 'admin' ? 'กฟส.บึง' : '');


    users[matchedIndex].password = hashPasswordSha256_(matchedAcc.password);
    const signedToken = createServerAuthToken_(users[matchedIndex]);
    users[matchedIndex].role = parsed.role + '::' + signedToken + '::' + parsed.displayName;
    saveUsersData_(users);


    const masterRoutes = getMasterGroupNodesRoutingMap_();
    const routeEntry = userGroup ? masterRoutes[userGroup] : null;
    const hasExternalNode = Boolean(routeEntry && routeEntry.customWebAppUrl);
    // หากกลุ่มนี้ตั้งค่า CustomWebAppUrl แยกไปโหนดย่อยไว้แล้ว ไม่ต้องสร้างไฟล์ชีตเปล่าในเครื่องแม่ซ้ำ
    const nodeInfo = (userGroup && !hasExternalNode && parsed.role !== 'admin') ? ensureGroupSpreadsheetExists_(userGroup, true) : routeEntry;


    return {
      status: 'ok',
      authenticated: true,
      mqttKey: getServerMqttSecret_(),
      targetApiUrl: (parsed.role !== 'admin' && routeEntry && routeEntry.customWebAppUrl) ? routeEntry.customWebAppUrl : '',
      sheetUrl: nodeInfo ? (nodeInfo.sheetUrl || '') : '',
      groupNodes: getMasterGroupNodesRoutingMap_(),
      workerPool: parsed.role === 'admin' ? getKnownWorkerPoolFromMaster_() : [],
      user: { username: matchedAcc.username, role: parsed.role || 'user', group: parsed.role === 'admin' ? '' : userGroup, sessionToken: signedToken, displayName: parsed.displayName },
      users: sanitizeUsersForClient_(users),
      serverTime: new Date().toISOString()
    };
  } finally {
    flushDirtySheetsSafe_();
    try { loginLock.releaseLock(); } catch (err) {}
  }
}


function handleVerifyPasswordInRam_(payload, auth) {
  const inputUser = String(payload.username || auth.username || '').trim();
  const inputPass = String(payload.password || '').trim();
  if (!inputPass || inputPass.length > 128) {
    return { status: 'ok', verified: false, authenticated: false, serverTime: new Date().toISOString() };
  }


  const vpwKey = 'PEA_SEC_VPW_' + computeMd5Hex_(auth.username || inputUser).substring(0, 16);
  const secMap = getSecCountersMap_([vpwKey]);
  if ((secMap[vpwKey] || 0) >= SEC_LOGIN_MAX_FAIL) {
    return { status: 'ok', verified: false, authenticated: false, rateLimited: true, serverTime: new Date().toISOString() };
  }


  const checkUsersPass = function(list) {
    for (let i = 0; i < list.length; i++) {
      const parsed = parseRoleString_(list[i].role);
      const isCurrentUser = inputUser && isUsernameMatchingServer_(inputUser, list[i].username);
      if ((isCurrentUser || parsed.role === 'admin') && verifyPasswordMatch_(inputPass, list[i].password)) {
        return true;
      }
    }
    return false;
  };


  let isValid = checkUsersPass(getUsersData_());
  if (!isValid && isWorkerNode_()) {
    reloadWorkerUsersCacheThrottled_(inputUser);
    isValid = checkUsersPass(getUsersData_());
  }


  if (!isValid) bumpSecCounterWithTs_(vpwKey, SEC_LOGIN_LOCKOUT_SEC);
  else clearSecCounterSafe_(vpwKey);


  return { status: 'ok', verified: isValid, authenticated: isValid, serverTime: new Date().toISOString() };
}


function handleGetSingleJobForMeter_(targetShortId, reqMeterKey, preferredGroup, authInfo, safeUsers, nodesMap, rawUsers) {
  const cleanTargetId = String(targetShortId || '').trim();
  if (!cleanTargetId || cleanTargetId.length > 80) {
    return { status: 'ok', job: null, closedReport: null, users: [], serverTime: new Date().toISOString() };
  }


  const isAuthedAny = Boolean(authInfo && authInfo.ok);
  const mkJobKey = 'PEA_SEC_MK_' + computeMd5Hex_(cleanTargetId).substring(0, 12);
  if (!isAuthedAny) {
    const mkCounts = getSecCountersMap_([mkJobKey]);
    if ((mkCounts[mkJobKey] || 0) >= 12) {
      return {
        status: 'error',
        forbiddenMeterKey: true,
        rateLimited: true,
        message: 'ลองรหัสเข้าถึงใบรายงานมิเตอร์ผิดเกินกำหนด กรุณารอ 5 นาที'
      };
    }
  }


  const searchGroups = collectOrderedMeterSearchGroups_(preferredGroup, nodesMap, rawUsers);


  for (let gIdx = 0; gIdx < searchGroups.length; gIdx++) {
    const grp = searchGroups[gIdx];
    // ค้นเฉพาะสาขาที่มีชีตข้อมูลอยู่จริงบนโหนดนี้เท่านั้น (ป้องกันการเผลอสร้างไฟล์ชีตผี 39 สาขา)
    if (!hasExistingLocalGroupData_(grp)) continue;


    const stateObj = getStatePool_(grp);
    const delMap = (stateObj && stateObj.deletedJobsMap) || {};
    const closedMap = (stateObj && stateObj.closedJobsMap) || {};
    const jobsList = getJobsPool_(grp) || [];


    for (let i = 0; i < jobsList.length; i++) {
      const j = jobsList[i];
      if (!j || typeof j !== 'object' || j.jobType === 'fault') continue;
      const rk = getRawJobKey_(j);
      if (!rk) continue;
      if (rk === cleanTargetId || makeShortJobIdServer_(rk) === cleanTargetId) {
        if (delMap[rk] && !isJobNewerThanDelete_(j, delMap[rk])) continue;
        const isAuthedBranchStaff = Boolean(authInfo && authInfo.ok && (authInfo.role === 'admin' || authInfo.group === grp));
        const cleanReqKey = String(reqMeterKey || '').trim();
        if (!isAuthedBranchStaff && (!j.meterKey || !cleanReqKey || String(j.meterKey) !== cleanReqKey)) {
          if (cleanReqKey) bumpSecCounterWithTs_(mkJobKey, SEC_LOGIN_LOCKOUT_SEC);
          return {
            status: 'error',
            forbiddenMeterKey: true,
            message: 'รหัสเข้าถึงใบรายงานมิเตอร์ไม่ถูกต้อง'
          };
        }
        const branchOnlyUsers = isAuthedBranchStaff
          ? safeUsers
          : (safeUsers || []).filter(function(u) { return getUserGroupNameServer_(u && u.username, false) === grp; });
        return {
          status: 'ok',
          group: grp,
          job: j,
          closedReport: closedMap[rk] || null,
          users: branchOnlyUsers,
          serverTime: new Date().toISOString()
        };
      }
    }
  }


  return {
    status: 'ok',
    job: null,
    closedReport: null,
    users: [],
    serverTime: new Date().toISOString()
  };
}


function preCheckMeterStateInRam_(payload, preferredGroup, authInfo, rawBodyLen) {
  const targetShortId = String(payload.i || payload.shortId || '').trim();
  const reqMeterKey = String(payload.k || payload.meterKey || '').trim();
  const incMeterState = payload.meterFormState;


  if (!targetShortId || targetShortId.length > 80 || !incMeterState || typeof incMeterState !== 'object' || rawBodyLen > 950000) {
    return { ok: false, errorObj: { status: 'error', message: 'Invalid meter state payload' } };
  }


  const mkJobKey = 'PEA_SEC_MK_' + computeMd5Hex_(targetShortId).substring(0, 12);
  if (!authInfo || !authInfo.ok) {
    const mkCounts = getSecCountersMap_([mkJobKey]);
    if ((mkCounts[mkJobKey] || 0) >= 12) {
      return { ok: false, errorObj: { status: 'error', forbiddenMeterKey: true, rateLimited: true, message: 'Too many invalid meter key attempts' } };
    }
  }


  const rawUsers = getUsersData_();
  const nodesMap = getGroupNodesMap_();
  const searchGroups = collectOrderedMeterSearchGroups_(preferredGroup, nodesMap, rawUsers);


  for (let gIdx = 0; gIdx < searchGroups.length; gIdx++) {
    const grp = searchGroups[gIdx];
    if (!hasExistingLocalGroupData_(grp)) continue;


    const stateObj = getStatePool_(grp);
    const delMap = (stateObj && stateObj.deletedJobsMap) || {};
    const jobsList = getJobsPool_(grp) || [];


    for (let i = 0; i < jobsList.length; i++) {
      const j = jobsList[i];
      if (!j || typeof j !== 'object' || j.jobType === 'fault') continue;
      const rk = getRawJobKey_(j);
      if (!rk) continue;
      if (rk === targetShortId || makeShortJobIdServer_(rk) === targetShortId) {
        if (delMap[rk] && !isJobNewerThanDelete_(j, delMap[rk])) continue;
        const isAuthedWriter = Boolean(authInfo && authInfo.ok && authInfo.role !== 'viewer' && (authInfo.role === 'admin' || authInfo.group === grp));
        if (!isAuthedWriter && (!j.meterKey || !reqMeterKey || String(j.meterKey) !== reqMeterKey)) {
          if (reqMeterKey) bumpSecCounterWithTs_(mkJobKey, SEC_LOGIN_LOCKOUT_SEC);
          return { ok: false, errorObj: { status: 'error', forbiddenMeterKey: true, message: 'Invalid meter access key' } };
        }
        return { ok: true, resolvedGroup: grp };
      }
    }
  }


  return { ok: false, errorObj: { status: 'error', message: 'Job not found' } };
}


function handleSaveMeterStatePublic_(payload, preferredGroup, authInfo) {
  const targetShortId = String(payload.i || payload.shortId || '').trim();
  const reqMeterKey = String(payload.k || payload.meterKey || '').trim();
  const incMeterState = payload.meterFormState;
  if (!targetShortId || !incMeterState || typeof incMeterState !== 'object') {
    return { status: 'error', message: 'Invalid meter state payload' };
  }


  const rawUsers = getUsersData_();
  const nodesMap = getGroupNodesMap_();
  const searchGroups = collectOrderedMeterSearchGroups_(preferredGroup, nodesMap, rawUsers);


  for (let gIdx = 0; gIdx < searchGroups.length; gIdx++) {
    const grp = searchGroups[gIdx];
    if (!hasExistingLocalGroupData_(grp)) continue;


    const stateObj = getStatePool_(grp);
    const delMap = (stateObj && stateObj.deletedJobsMap) || {};
    const jobsList = getJobsPool_(grp) || [];


    for (let i = 0; i < jobsList.length; i++) {
      const j = jobsList[i];
      if (!j || typeof j !== 'object' || j.jobType === 'fault') continue;
      const rk = getRawJobKey_(j);
      if (!rk) continue;
      if (rk === targetShortId || makeShortJobIdServer_(rk) === targetShortId) {
        if (delMap[rk] && !isJobNewerThanDelete_(j, delMap[rk])) continue;
        const isAuthedWriter = Boolean(authInfo && authInfo.ok && authInfo.role !== 'viewer' && (authInfo.role === 'admin' || authInfo.group === grp));
        if (!isAuthedWriter && (!j.meterKey || !reqMeterKey || String(j.meterKey) !== reqMeterKey)) {
          return { status: 'error', forbiddenMeterKey: true, message: 'Invalid meter access key' };
        }
        jobsList[i] = Object.assign({}, j, {
          meterFormState: mergeMeterFormStateServer_(j.meterFormState, incMeterState)
        });
        saveJobsPool_(grp, jobsList, true, stateObj.closedJobsMap);
        return {
          status: 'ok',
          savedMeterState: true,
          group: grp,
          serverTime: new Date().toISOString()
        };
      }
    }
  }
  return { status: 'error', message: 'Job not found' };
}
// ==================== จบพาทที่ 1 / 4 ของไฟล์ Code.gs (v6.9.5) ====================
// ===== เริ่มพาทที่ 2 / 4 ของไฟล์ Code.gs (v6.9.5 — วางต่อจากพาทที่ 1) =====
// ============================================================================
// 🌐 ระบบเราเตอร์กระจายโหลดข้ามโหนดอัตโนมัติ (Multi-Node Router & Safe JSON Proxy)
// ============================================================================


function readGroupNodesDirectFromSheet_(ss) {
  if (!ss) return {};
  const sheet = ss.getSheetByName(SHEET_GROUP_NODES);
  if (!sheet) return {};
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return {};


  const values = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
  const map = {};
  for (let i = 0; i < values.length; i++) {
    const rawGrp = String(values[i][0] || '').trim();
    const grp = normalizePeaGroupNameServer_(rawGrp) || rawGrp;
    const sheetId = String(values[i][1] || '').trim();
    const sheetUrl = String(values[i][2] || '').trim();
    const customExec = String(values[i][3] || '').trim();
    if (grp && (sheetId || customExec)) {
      map[grp] = { groupName: grp, spreadsheetId: sheetId, sheetUrl: sheetUrl, customWebAppUrl: customExec };
    }
  }
  return map;
}


function readGroupNodesDirectFromMaster_() {
  return readGroupNodesDirectFromSheet_(getMasterSpreadsheet_());
}


function getMasterGroupNodesRoutingMap_() {
  if (!isWorkerNode_()) return getGroupNodesMap_();
  const cache = CacheService.getScriptCache();
  const cached = cache.get('PEA_V65_MASTER_ROUTES');
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }
  const map = readGroupNodesDirectFromMaster_();
  try { cache.put('PEA_V65_MASTER_ROUTES', JSON.stringify(map), 1800); } catch (e) {}
  return map;
}


function reloadWorkerMasterRoutesThrottled_() {
  if (!isWorkerNode_()) return false;
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get('PEA_WKR_RREL_LOCK')) return false;
    cache.put('PEA_WKR_RREL_LOCK', '1', 20);
    cache.remove('PEA_V65_MASTER_ROUTES');
    return true;
  } catch (e) {
    return false;
  }
}


function getRemoteWorkerUrlForGroup_(groupName) {
  if (isWorkerNode_()) return '';
  const norm = normalizePeaGroupNameServer_(groupName);
  if (!norm) return '';
  const nodesMap = getGroupNodesMap_();
  const entry = nodesMap && nodesMap[norm];
  const customUrl = entry && entry.customWebAppUrl ? String(entry.customWebAppUrl).trim() : '';
  if (!customUrl || !/^https:\/\/script\.google\.com\/(?:a\/macros\/[^\/]+\/|macros\/)s\//i.test(customUrl)) return '';
  const selfUrl = getSelfWebAppUrl_();
  if (selfUrl && areSameWebAppUrls_(selfUrl, customUrl)) return '';
  return customUrl;
}


function getUniqueRemoteWorkerUrls_(nodesMapOpt) {
  if (isWorkerNode_()) return [];
  const nodes = nodesMapOpt || getGroupNodesMap_();
  const seen = {};
  const urls = [];
  Object.keys(nodes || {}).forEach(function(g) {
    const u = getRemoteWorkerUrlForGroup_(g);
    if (!u) return;
    const dedupKey = extractGasDeploymentId_(u) || u.split('?')[0].trim();
    if (!seen[dedupKey]) {
      seen[dedupKey] = true;
      urls.push(u);
    }
  });
  return urls;
}


function isValidWorkerExecUrlServer_(rawUrl) {
  const clean = String(rawUrl || '').split(/[?#]/)[0].trim();
  if (!clean) return '';
  if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^\/]+\/|macros\/)s\/([a-zA-Z0-9_-]{20,})\/exec$/i.test(clean)) {
    return '';
  }
  if (!isWorkerNode_()) {
    const selfUrl = getSelfWebAppUrl_();
    if (selfUrl && areSameWebAppUrls_(selfUrl, clean)) return '';
  }
  return clean;
}


function readWorkerPoolDirectFromSheet_(ss) {
  if (!ss) return [];
  const sheet = ss.getSheetByName(SHEET_GROUP_NODES);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
  const seen = {};
  const urls = [];
  for (let i = 0; i < values.length; i++) {
    const customExec = isValidWorkerExecUrlServer_(values[i][3]);
    if (!customExec) continue;
    const depId = extractGasDeploymentId_(customExec) || customExec;
    if (!seen[depId]) {
      seen[depId] = true;
      urls.push(customExec);
    }
  }
  return urls;
}


function getKnownWorkerPoolFromMaster_() {
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get('PEA_V65_WKR_POOL');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) return parsed;
    }
    const list = readWorkerPoolDirectFromSheet_(getMasterSpreadsheet_());
    try { cache.put('PEA_V65_WKR_POOL', JSON.stringify(list), CACHE_TTL_SEC); } catch (e) {}
    return list;
  } catch (e) {
    return [];
  }
}


function applyGroupNodeAssignmentsOnMaster_(assignmentsObj, workerPoolUrlsOpt, removedPoolUrlsOpt) {
  if (isWorkerNode_()) return;
  const hostSs = getLocalHostSpreadsheet_();
  let nodeSheet = hostSs.getSheetByName(SHEET_GROUP_NODES);
  if (!nodeSheet) {
    nodeSheet = hostSs.insertSheet(SHEET_GROUP_NODES);
    const hdrRange = nodeSheet.getRange(1, 1, 1, 4);
    hdrRange.setNumberFormat('@');
    hdrRange.setValues([NODE_SHEET_HEADERS_]);
  }

  const removedDepMap = {};
  if (Array.isArray(removedPoolUrlsOpt)) {
    removedPoolUrlsOpt.forEach(function(rawRem) {
      const s = String(rawRem || '').trim();
      if (!s) return;
      const dep = extractGasDeploymentId_(s) || s;
      removedDepMap[dep] = true;
    });
  }

  const lastRow = nodeSheet.getLastRow();
  const existingRows = lastRow > 1 ? nodeSheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues() : [];
  const branchOrder = [];
  const branchMap = {};
  const poolOrder = [];
  const poolByDep = {};

  function registerPoolUrl_(rawU) {
    const cleanU = isValidWorkerExecUrlServer_(rawU);
    if (!cleanU) return '';
    const dep = extractGasDeploymentId_(cleanU) || cleanU;
    if (removedDepMap[dep]) return cleanU;
    if (!poolByDep[dep]) {
      poolByDep[dep] = cleanU;
      poolOrder.push(dep);
    }
    return cleanU;
  }

  for (let i = 0; i < existingRows.length; i++) {
    const rawGrp = String(existingRows[i][0] || '').trim();
    const cleanGrp = rawGrp ? (normalizePeaGroupNameServer_(rawGrp) || rawGrp) : '';
    const sheetId = String(existingRows[i][1] || '').trim();
    const sheetUrl = String(existingRows[i][2] || '').trim();
    const cleanExec = isValidWorkerExecUrlServer_(existingRows[i][3]);

    if (cleanGrp) {
      if (!branchMap[cleanGrp]) {
        branchOrder.push(cleanGrp);
        branchMap[cleanGrp] = {
          groupName: cleanGrp,
          spreadsheetId: sheetId,
          sheetUrl: sheetUrl,
          customWebAppUrl: cleanExec
        };
      } else {
        if (!branchMap[cleanGrp].spreadsheetId && sheetId) branchMap[cleanGrp].spreadsheetId = sheetId;
        if (!branchMap[cleanGrp].sheetUrl && sheetUrl) branchMap[cleanGrp].sheetUrl = sheetUrl;
        if (!branchMap[cleanGrp].customWebAppUrl && cleanExec) branchMap[cleanGrp].customWebAppUrl = cleanExec;
      }
      if (cleanExec) registerPoolUrl_(cleanExec);
    } else if (cleanExec) {
      registerPoolUrl_(cleanExec);
    }
  }

  if (Array.isArray(workerPoolUrlsOpt)) {
    workerPoolUrlsOpt.forEach(function(u) {
      registerPoolUrl_(u);
    });
  }

  if (assignmentsObj && typeof assignmentsObj === 'object') {
    Object.keys(assignmentsObj).forEach(function(rawKey) {
      const cleanGrp = normalizePeaGroupNameServer_(rawKey);
      if (!cleanGrp) return;
      const targetRaw = String(assignmentsObj[rawKey] || '').trim();
      const targetExec = targetRaw ? isValidWorkerExecUrlServer_(targetRaw) : '';
      if (!branchMap[cleanGrp]) {
        branchOrder.push(cleanGrp);
        branchMap[cleanGrp] = {
          groupName: cleanGrp,
          spreadsheetId: '',
          sheetUrl: '',
          customWebAppUrl: targetExec
        };
      } else {
        branchMap[cleanGrp].customWebAppUrl = targetExec;
      }
      if (targetExec) {
        const dep = extractGasDeploymentId_(targetExec) || targetExec;
        delete removedDepMap[dep];
        registerPoolUrl_(targetExec);
      }
    });
  }

  const usedDepMap = {};
  const outRows = [];
  branchOrder.forEach(function(g) {
    const rec = branchMap[g];
    if (!rec) return;
    if (!rec.spreadsheetId && !rec.customWebAppUrl) {
      // กลุ่มที่เลือกโหนดหลักแต่ยังไม่มีชีต จะถูกสร้างชีตจริงใน syncAllUserGroupsToSheets_ ถัดไป
      return;
    }
    if (rec.customWebAppUrl) {
      const dep = extractGasDeploymentId_(rec.customWebAppUrl) || rec.customWebAppUrl;
      usedDepMap[dep] = true;
    }
    outRows.push([rec.groupName, rec.spreadsheetId || '', rec.sheetUrl || '', rec.customWebAppUrl || '']);
  });

  // เก็บโหนดย่อยสำรองที่ยังไม่มีกลุ่มผู้ใช้ประจำการไว้ในแถวว่างคอลัมน์ A เพื่อให้ระบบจำคลังโหนดย่อยได้ถาวร
  poolOrder.forEach(function(dep) {
    if (removedDepMap[dep] || usedDepMap[dep]) return;
    const spareUrl = poolByDep[dep];
    if (spareUrl) {
      outRows.push(['', '', '', spareUrl]);
    }
  });

  const prevDataRows = Math.max(0, lastRow - 1);
  if (outRows.length > 0) {
    const writeRange = nodeSheet.getRange(2, 1, outRows.length, 4);
    writeRange.setNumberFormat('@');
    writeRange.setValues(outRows);
  }
  if (prevDataRows > outRows.length) {
    nodeSheet.getRange(2 + outRows.length, 1, prevDataRows - outRows.length, 4).clearContent();
  }
  HAS_DIRTY_SHEET_WRITES_ = true;

  const freshMap = readGroupNodesDirectFromSheet_(hostSs);
  const freshPool = readWorkerPoolDirectFromSheet_(hostSs);
  try {
    const sCache = CacheService.getScriptCache();
    sCache.put('PEA_V65_NODES', JSON.stringify(freshMap), CACHE_TTL_SEC);
    sCache.put('PEA_V65_WKR_POOL', JSON.stringify(freshPool), CACHE_TTL_SEC);
  } catch (e) {}
}


function autoAssignUnhostedUserGroupsOnMaster_(usersArray, extraPoolUrlsOpt) {
  if (isWorkerNode_()) return {};
  const hostSs = getLocalHostSpreadsheet_();
  const branchMap = readGroupNodesDirectFromSheet_(hostSs);
  const poolSeen = {};
  const poolUrls = [];

  readWorkerPoolDirectFromSheet_(hostSs).concat(Array.isArray(extraPoolUrlsOpt) ? extraPoolUrlsOpt : []).forEach(function(rawU) {
    const cleanU = isValidWorkerExecUrlServer_(rawU);
    if (!cleanU) return;
    const dep = extractGasDeploymentId_(cleanU) || cleanU;
    if (!poolSeen[dep]) {
      poolSeen[dep] = true;
      poolUrls.push(cleanU);
    }
  });

  if (poolUrls.length === 0) return {};

  const userCountByGrp = {};
  const discoveredOrder = [];
  (usersArray || []).forEach(function(u) {
    if (!u) return;
    const parsed = parseRoleString_(u.role);
    if (parsed.role === 'admin') return;
    const g = getUserGroupNameServer_(u.username, false);
    if (!g) return;
    if (userCountByGrp[g] === undefined) {
      userCountByGrp[g] = 0;
      discoveredOrder.push(g);
    }
    userCountByGrp[g] += 1;
  });

  // สร้างตารางคะแนนภาระของโหนดหลัก + โหนดย่อยทั้งหมด (สูตรเดียวกับ PeaNodeBalancer ฝั่งเว็บ)
  const nodes = [{ isMaster: true, url: '', depId: '__MASTER__', userCount: 0, groupCount: 0 }];
  const nodeByDep = {};
  poolUrls.forEach(function(u) {
    const dep = extractGasDeploymentId_(u) || u;
    const nObj = { isMaster: false, url: u, depId: dep, userCount: 0, groupCount: 0 };
    nodes.push(nObj);
    nodeByDep[dep] = nObj;
  });

  Object.keys(branchMap).forEach(function(g) {
    const entry = branchMap[g];
    const uCnt = userCountByGrp[g] || 0;
    const cleanExec = entry && entry.customWebAppUrl ? isValidWorkerExecUrlServer_(entry.customWebAppUrl) : '';
    if (cleanExec) {
      const dep = extractGasDeploymentId_(cleanExec) || cleanExec;
      const targetN = nodeByDep[dep];
      if (targetN) {
        targetN.groupCount += 1;
        targetN.userCount += uCnt;
        return;
      }
    }
    nodes[0].groupCount += 1;
    nodes[0].userCount += uCnt;
  });

  const autoAssigned = {};
  discoveredOrder.forEach(function(g) {
    if (g === 'กฟส.บึง') return;
    if (branchMap[g] && (branchMap[g].spreadsheetId || branchMap[g].customWebAppUrl)) return;

    let bestNode = nodes[0];
    let bestScore = bestNode.userCount + (bestNode.groupCount * 5) + 15;
    for (let i = 1; i < nodes.length; i++) {
      const cand = nodes[i];
      const score = cand.userCount + (cand.groupCount * 5);
      if (score < bestScore) {
        bestScore = score;
        bestNode = cand;
      }
    }

    bestNode.groupCount += 1;
    bestNode.userCount += (userCountByGrp[g] || 1);
    if (!bestNode.isMaster && bestNode.url) {
      autoAssigned[g] = bestNode.url;
    }
  });

  if (Object.keys(autoAssigned).length > 0) {
    applyGroupNodeAssignmentsOnMaster_(autoAssigned, poolUrls, []);
  }
  return autoAssigned;
}


function getInternalNodeSyncSecret_() {
  const anchorId = getMasterAuthAnchorId_();
  const raw = ['PEA_INTERNAL_NODE_SYNC_V1', PASSWORD_SALT, anchorId].join('|');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(digest);
}


function constantTimeEqualStr_(strA, strB) {
  const a = String(strA || '');
  const b = String(strB || '');
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
  }
  return diff === 0;
}


function parseWorkerHttpResponseObj_(resp) {
  if (!resp) return { busy: true, parsed: null, rawBody: '', code: 0 };
  const code = resp.getResponseCode();
  const body = String(resp.getContentText() || '').trim();
  if (code === 429 || code >= 500) {
    return { busy: true, parsed: null, rawBody: body, code: code };
  }
  if (!body || body.charAt(0) === '<') {
    const isQuotaHtml = /too many|service invoked|temporarily unavailable|server error|exceeded/i.test(body);
    return { busy: isQuotaHtml, invalidHtml: true, parsed: null, rawBody: body, code: code };
  }
  try {
    const parsed = JSON.parse(body);
    return { busy: Boolean(parsed && parsed.busy), parsed: parsed, rawBody: body, code: code };
  } catch (e) {
    return { busy: false, invalidHtml: true, parsed: null, rawBody: body, code: code };
  }
}


// ตรวจสอบผลลัพธ์จาก Worker Node ทุกครั้ง ป้องกันหน้า HTML ตอนคิวเต็มหรือตั้งสิทธิ์ผิดแฝงตัวเป็น HTTP 200
function parseAndValidateWorkerResponse_(resp, methodLabel, remoteUrl) {
  const info = parseWorkerHttpResponseObj_(resp);
  if (info.code === 429 || info.code >= 500) {
    return buildJsonResponse_({
      status: 'error',
      ok: false,
      busy: true,
      retryable: true,
      code: 'SERVER_BUSY',
      message: 'Worker node busy (HTTP ' + info.code + ')'
    });
  }
  if (!info.parsed) {
    logSystemEvent_(
      'ERROR',
      'workerProxyHtml',
      'MASTER',
      'SYSTEM',
      'Worker Node ตอบกลับไม่ใช่ JSON (' + methodLabel + ' HTTP ' + info.code + ') กรุณาตรวจสอบสิทธิ์ Deploy โหนดย่อยต้องเป็น Anyone',
      { url: remoteUrl, code: info.code }
    );
    return buildJsonResponse_({
      status: 'error',
      ok: false,
      busy: Boolean(info.busy),
      retryable: Boolean(info.busy),
      code: info.busy ? 'SERVER_BUSY' : 'WORKER_INVALID_JSON',
      message: info.busy
        ? 'Worker node busy, please retry'
        : 'Worker node returned HTML instead of JSON (ตรวจสอบสิทธิ์ Deploy โหนดย่อยต้องเป็น Anyone)'
    });
  }
  return ContentService.createTextOutput(info.rawBody).setMimeType(ContentService.MimeType.JSON);
}


function proxyGetToRemoteNode_(remoteUrl, e, targetGroupOpt) {
  try {
    const params = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    params._hop = '1';
    if (targetGroupOpt !== undefined && targetGroupOpt !== null) params.group = targetGroupOpt;
    const qs = Object.keys(params).map(function(k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k] === undefined ? '' : params[k]));
    }).join('&');
    const sep = remoteUrl.indexOf('?') !== -1 ? '&' : '?';
    const resp = UrlFetchApp.fetch(remoteUrl + sep + qs, {
      method: 'get',
      muteHttpExceptions: true,
      followRedirects: true
    });
    return parseAndValidateWorkerResponse_(resp, 'GET', remoteUrl);
  } catch (err) {
    return buildJsonResponse_({
      status: 'error',
      ok: false,
      busy: true,
      retryable: true,
      code: 'SERVER_BUSY',
      message: 'Worker node GET unreachable: ' + String(err)
    });
  }
}


function proxyPostToRemoteNode_(remoteUrl, e, payloadObj, targetGroupOpt) {
  try {
    const params = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    params._hop = '1';
    if (targetGroupOpt !== undefined && targetGroupOpt !== null) params.group = targetGroupOpt;
    const qs = Object.keys(params).map(function(k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k] === undefined ? '' : params[k]));
    }).join('&');
    const sep = remoteUrl.indexOf('?') !== -1 ? '&' : '?';
    const fwdPayload = Object.assign({}, payloadObj || {}, { _hop: 1 });
    if (targetGroupOpt !== undefined && targetGroupOpt !== null) fwdPayload.group = targetGroupOpt;
    const resp = UrlFetchApp.fetch(remoteUrl + sep + qs, {
      method: 'post',
      contentType: 'text/plain;charset=utf-8',
      payload: JSON.stringify(fwdPayload),
      muteHttpExceptions: true,
      followRedirects: true
    });
    return parseAndValidateWorkerResponse_(resp, 'POST', remoteUrl);
  } catch (err) {
    return buildJsonResponse_({
      status: 'error',
      ok: false,
      busy: true,
      retryable: true,
      code: 'SERVER_BUSY',
      message: 'Worker node POST unreachable: ' + String(err)
    });
  }
}


// ค้นหาใบงานมิเตอร์ข้ามโหนดย่อยแบบขนานอัตโนมัติ (รองรับลิงก์สั้นที่ไม่มีพารามิเตอร์ &grp=)
function searchMeterJobAcrossWorkers_(e, nodesMapOpt, skipWorkerUrlOpt) {
  if (isWorkerNode_()) return null;
  const workerUrls = getUniqueRemoteWorkerUrls_(nodesMapOpt).filter(function(u) {
    return !(skipWorkerUrlOpt && areSameWebAppUrls_(u, skipWorkerUrlOpt));
  });
  if (workerUrls.length === 0) return null;


  try {
    const baseParams = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    baseParams._hop = '1';
    baseParams.group = '';
    delete baseParams.grp;
    const qs = Object.keys(baseParams).map(function(k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(String(baseParams[k] === undefined ? '' : baseParams[k]));
    }).join('&');


    const reqs = workerUrls.map(function(u) {
      const sep = u.indexOf('?') !== -1 ? '&' : '?';
      return { url: u + sep + qs, method: 'get', muteHttpExceptions: true, followRedirects: true };
    });
    const resps = UrlFetchApp.fetchAll(reqs);
    let anyBusy = false;


    for (let i = 0; i < resps.length; i++) {
      const info = parseWorkerHttpResponseObj_(resps[i]);
      if (info.busy) { anyBusy = true; continue; }
      if (!info.parsed) continue;
      if (info.parsed.forbiddenMeterKey) return info.parsed;
      if (info.parsed.status === 'ok' && info.parsed.job) return info.parsed;
    }
    if (anyBusy) {
      return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node busy, please retry' };
    }
  } catch (err) {
    return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node unreachable: ' + String(err) };
  }
  return null;
}


// บันทึกสถานะใบมิเตอร์ข้ามโหนดย่อยอัตโนมัติเมื่อลิงก์สั้นไม่มีพารามิเตอร์ &grp=
function forwardMeterStateSaveToWorkers_(e, payloadObj, authUser, authToken, skipWorkerUrlOpt) {
  if (isWorkerNode_()) return null;
  const workerUrls = getUniqueRemoteWorkerUrls_().filter(function(u) {
    return !(skipWorkerUrlOpt && areSameWebAppUrls_(u, skipWorkerUrlOpt));
  });
  if (workerUrls.length === 0) return null;


  try {
    const baseParams = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    baseParams._hop = '1';
    baseParams.group = '';
    delete baseParams.grp;
    const qs = Object.keys(baseParams).map(function(k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(String(baseParams[k] === undefined ? '' : baseParams[k]));
    }).join('&');


    const cleanBody = Object.assign({}, payloadObj || {}, {
      _hop: 1,
      group: '',
      grp: '',
      authUser: authUser || '',
      authToken: authToken || ''
    });
    const bodyStr = JSON.stringify(cleanBody);
    const reqs = workerUrls.map(function(u) {
      const sep = u.indexOf('?') !== -1 ? '&' : '?';
      return {
        url: u + sep + qs,
        method: 'post',
        contentType: 'text/plain;charset=utf-8',
        payload: bodyStr,
        muteHttpExceptions: true,
        followRedirects: true
      };
    });


    const resps = UrlFetchApp.fetchAll(reqs);
    let anyBusy = false;
    for (let i = 0; i < resps.length; i++) {
      const info = parseWorkerHttpResponseObj_(resps[i]);
      if (info.busy) { anyBusy = true; continue; }
      if (!info.parsed) continue;
      if (info.parsed.forbiddenMeterKey) return info.parsed;
      if (info.parsed.status === 'ok' && info.parsed.savedMeterState) return info.parsed;
    }
    if (anyBusy) {
      return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node busy, please retry' };
    }
  } catch (err) {
    return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node unreachable: ' + String(err) };
  }
  return null;
}


// รองรับแอดมินดึงรูป Base64 หรือสั่งลบรูปหน้างานข้ามโหนดย่อยในมุมมองรวมทุกสาขา (ALL)
function forwardAdminPhotoActionToWorkers_(actionName, fileIdsArray, e, authUser, authToken) {
  if (isWorkerNode_() || !Array.isArray(fileIdsArray) || fileIdsArray.length === 0) {
    return { files: [], trashedCount: 0, trashedIds: [] };
  }
  const workerUrls = getUniqueRemoteWorkerUrls_();
  if (workerUrls.length === 0) return { files: [], trashedCount: 0, trashedIds: [] };


  const collectedFiles = [];
  const seenFileIds = {};
  let totalTrashed = 0;
  const collectedTrashedIds = [];


  try {
    const bodyStr = JSON.stringify({
      action: actionName,
      fileIds: fileIdsArray,
      _hop: 1,
      group: '',
      authUser: authUser || '',
      authToken: authToken || ''
    });
    const reqs = workerUrls.map(function(u) {
      const sep = u.indexOf('?') !== -1 ? '&' : '?';
      return {
        url: u + sep + '_hop=1',
        method: 'post',
        contentType: 'text/plain;charset=utf-8',
        payload: bodyStr,
        muteHttpExceptions: true,
        followRedirects: true
      };
    });
    const resps = UrlFetchApp.fetchAll(reqs);
    for (let i = 0; i < resps.length; i++) {
      const info = parseWorkerHttpResponseObj_(resps[i]);
      if (!info.parsed || info.parsed.status !== 'ok') continue;
      if (Array.isArray(info.parsed.files)) {
        info.parsed.files.forEach(function(f) {
          if (f && f.fileId && !seenFileIds[f.fileId]) {
            seenFileIds[f.fileId] = true;
            collectedFiles.push(f);
          }
        });
      }
      if (typeof info.parsed.trashedCount === 'number') {
        totalTrashed += info.parsed.trashedCount;
      }
      if (Array.isArray(info.parsed.trashedIds)) {
        info.parsed.trashedIds.forEach(function(tid) {
          if (tid && collectedTrashedIds.indexOf(tid) === -1) collectedTrashedIds.push(tid);
        });
      }
    }
  } catch (ignoreErr) {}


  return { files: collectedFiles, trashedCount: totalTrashed, trashedIds: collectedTrashedIds };
}


// ส่งคำสั่งแบบขนาน 1 คำขอต่อ 1 โหนดย่อย พร้อมตรวจสถานะตอบกลับทุกโหนดป้องกันข้อมูลตกหล่นเงียบ
function executeBatchRemotePostForwards_(forwardsList, e) {
  if (!Array.isArray(forwardsList) || forwardsList.length === 0) {
    return { total: 0, failedCount: 0, busyCount: 0, anyFailed: false };
  }
  let failedCount = 0;
  let busyCount = 0;
  try {
    const baseParams = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    const requests = forwardsList.map(function(fwd) {
      const params = Object.assign({}, baseParams, { _hop: '1' });
      params.group = fwd.group !== undefined ? String(fwd.group) : '';
      const qs = Object.keys(params).map(function(k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k] === undefined ? '' : params[k]));
      }).join('&');
      const sep = fwd.url.indexOf('?') !== -1 ? '&' : '?';
      const bodyObj = Object.assign({}, fwd.payload || {}, {
        _hop: 1,
        group: fwd.group !== undefined ? String(fwd.group) : ''
      });
      return {
        url: fwd.url + sep + qs,
        method: 'post',
        contentType: 'text/plain;charset=utf-8',
        payload: JSON.stringify(bodyObj),
        muteHttpExceptions: true,
        followRedirects: true
      };
    });


    const responses = UrlFetchApp.fetchAll(requests);
    for (let i = 0; i < responses.length; i++) {
      const info = parseWorkerHttpResponseObj_(responses[i]);
      if (info.busy) { busyCount++; continue; }
      if (!info.parsed || info.parsed.status !== 'ok') {
        failedCount++;
      }
    }
    if (failedCount > 0 || busyCount > 0) {
      logSystemEvent_('WARN', 'batchWorkerForward', 'MASTER', 'admin', 'โหนดย่อยบางส่วนคิวเต็มหรือตอบกลับผิดพลาด ระบบแจ้งเตือนให้ซิงค์ซ้ำอัตโนมัติ', {
        totalNodes: forwardsList.length,
        busyCount: busyCount,
        failedCount: failedCount
      });
    }
  } catch (batchErr) {
    busyCount = forwardsList.length;
    logSystemEvent_('WARN', 'batchWorkerForward', 'MASTER', 'admin', 'เชื่อมต่อโหนดย่อยแบบกลุ่มไม่สำเร็จ', batchErr);
  }
  return {
    total: forwardsList.length,
    failedCount: failedCount,
    busyCount: busyCount,
    anyFailed: (failedCount + busyCount) > 0
  };
}


// สั่งล้างแคช Users และตารางเส้นทางบนโหนดย่อยทุกบัญชีทันทีเมื่อแอดมินแก้ไขบัญชีผู้ใช้ที่โหนดหลัก
function broadcastWorkerCacheInvalidation_(nodesMapOpt) {
  if (isWorkerNode_()) return;
  const seen = {};
  const workerUrls = [];
  getUniqueRemoteWorkerUrls_(nodesMapOpt).concat(getKnownWorkerPoolFromMaster_()).forEach(function(u) {
    const cleanU = isValidWorkerExecUrlServer_(u);
    if (!cleanU) return;
    const dep = extractGasDeploymentId_(cleanU) || cleanU;
    if (!seen[dep]) {
      seen[dep] = true;
      workerUrls.push(cleanU);
    }
  });
  if (workerUrls.length === 0) return;
  try {
    const syncBody = JSON.stringify({
      action: 'invalidateAuthCache',
      _hop: 1,
      nodeSyncSecret: getInternalNodeSyncSecret_()
    });
    const reqs = workerUrls.map(function(u) {
      const sep = u.indexOf('?') !== -1 ? '&' : '?';
      return {
        url: u + sep + '_hop=1',
        method: 'post',
        contentType: 'text/plain;charset=utf-8',
        payload: syncBody,
        muteHttpExceptions: true,
        followRedirects: true
      };
    });
    UrlFetchApp.fetchAll(reqs);
  } catch (ignoreErr) {}
}


function findLocalGroupOwningTxLoadId_(targetId) {
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return '';
  const groups = getAllActiveSystemGroups_([]);
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (!hasExistingLocalGroupData_(g)) continue;
    const list = getTxLoadPool_(g) || [];
    if (list.some(function(r) { return r && String(r.id) === cleanId; })) {
      return g;
    }
  }
  return '';
}


function forwardAdminTxActionToWorkers_(e, authedPayload, nodesMapOpt) {
  if (isWorkerNode_()) return null;
  const workerUrls = getUniqueRemoteWorkerUrls_(nodesMapOpt);
  if (workerUrls.length === 0) return null;
  try {
    const baseParams = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
    baseParams._hop = '1';
    baseParams.group = '';
    const qs = Object.keys(baseParams).map(function(k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(String(baseParams[k] === undefined ? '' : baseParams[k]));
    }).join('&');
    const bodyStr = JSON.stringify(Object.assign({}, authedPayload || {}, { _hop: 1, group: '' }));
    const reqs = workerUrls.map(function(u) {
      const sep = u.indexOf('?') !== -1 ? '&' : '?';
      return {
        url: u + sep + qs,
        method: 'post',
        contentType: 'text/plain;charset=utf-8',
        payload: bodyStr,
        muteHttpExceptions: true,
        followRedirects: true
      };
    });
    const resps = UrlFetchApp.fetchAll(reqs);
    let anyBusy = false;
    for (let i = 0; i < resps.length; i++) {
      const info = parseWorkerHttpResponseObj_(resps[i]);
      if (info.busy) { anyBusy = true; continue; }
      const parsed = info.parsed;
      if (parsed && parsed.status === 'ok' && !parsed.notFoundOnNode && (parsed.deleted || parsed.cleared || parsed.driveTrashed)) {
        return parsed;
      }
    }
    if (anyBusy) {
      return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node busy, please retry' };
    }
  } catch (err) {
    return { status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Worker node unreachable: ' + String(err) };
  }
  return null;
}


// ============================================================================
// 🧹 ระบบตรวจสอบสถานะใบงานเสร็จสิ้น & ล้างเฉพาะงานที่เสร็จแล้ว (แยกเวลา Outage/Fault อิสระ)
// ============================================================================


function getEffectiveResetCutoffForType_(resetMetaObj, isFault) {
  if (!resetMetaObj || typeof resetMetaObj !== 'object') return 0;
  const specificMs = Number(isFault ? resetMetaObj.lastFaultResetAtMs : resetMetaObj.lastOutageResetAtMs) || 0;
  const legacyMs = Number(resetMetaObj.lastResetAtMs || 0);
  const legacyScope = String(resetMetaObj.lastScope || 'all').toLowerCase();
  const legacyApplies = legacyMs > 0 && (legacyScope === 'all' || (isFault ? legacyScope === 'fault' : legacyScope === 'outage'));
  return Math.max(specificMs, legacyApplies ? legacyMs : 0);
}


function isFakeAutoCloseServer_(rep) {
  if (!rep || typeof rep !== 'object') return false;
  if (rep.realCause === 'ปิดงานโดยผู้ใช้งานทั่วไป' && rep.actionTaken === 'ดำเนินการเสร็จสิ้นจากระบบหลัก') return true;
  return rep.status === 'แก้ไขเสร็จสิ้น (ปิดงานแล้ว)' || rep.updatedAt === '1970-01-01T00:00:00.000Z';
}


function isJobCompletedServer_(job, closedJobsMapOpt) {
  if (!job || typeof job !== 'object' || job.jobType === 'tech_loc' || job.dateTimeSaved === 'TECH_LOC_REGISTRY') {
    return false;
  }
  const rk = getRawJobKey_(job);
  const directRep = (job.techReport && !isFakeAutoCloseServer_(job.techReport)) ? job.techReport : null;
  const regRep = (!directRep && rk && closedJobsMapOpt && closedJobsMapOpt[rk] && !isFakeAutoCloseServer_(closedJobsMapOpt[rk]))
    ? closedJobsMapOpt[rk]
    : null;
  const rep = directRep || regRep;


  const reopenMs = parseTimestampMs_(job.reopenedAt);
  if (reopenMs > 0) {
    const repMs = rep ? parseTimestampMs_(rep.updatedAt) : 0;
    if (!rep || repMs <= 0 || reopenMs > repMs) return false;
  }


  if (rep && String(rep.status || '').indexOf('เสร็จสิ้น') !== -1) {
    return true;
  }
  if (!reopenMs && typeof job.formattedText === 'string' &&
      job.formattedText.indexOf('--- 🛠️ ผลตรวจสอบหน้างาน ---') !== -1 &&
      job.formattedText.indexOf('เสร็จสิ้น') !== -1) {
    return true;
  }
  return false;
}


function csvEscapeCellServer_(val) {
  let s = String(val === undefined || val === null ? '' : val).replace(/\r?\n/g, ' | ').trim();
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}


function buildResetJobsArchiveCsvServer_(clearedJobs, closedMap) {
  if (!Array.isArray(clearedJobs) || clearedJobs.length === 0) return '';
  const headers = [
    'ประเภทใบงาน', 'รหัสเวลาบันทึก', 'วันที่แจ้ง', 'กะ', 'งานที่/วงจร',
    'สถานี/บริเวณ', 'อาการ/เหตุ', 'ที่อยู่/ผู้แจ้ง', 'เบอร์โทร', 'พิกัด GPS',
    'สถานะหน้างาน', 'สาเหตุจริง', 'การแก้ไข', 'เวลาเสร็จ', 'ผู้ตรวจสอบ'
  ];
  const lines = [headers.map(csvEscapeCellServer_).join(',')];
  for (let i = 0; i < clearedJobs.length; i++) {
    const j = clearedJobs[i];
    if (!j) continue;
    const isF = (j.jobType === 'fault');
    const rk = getRawJobKey_(j);
    const rep = (j.techReport && !isFakeAutoCloseServer_(j.techReport)) ? j.techReport : ((closedMap && rk && closedMap[rk]) || {});
    const row = isF ? [
      'TR/TL', rk, j.time || '-', '-', (j.system ? j.system + ' ' : '') + (j.circuit || '-'),
      j.station || '-', (j.cause || '-') + (j.tlStatus ? ' ' + j.tlStatus : ''), j.reporter || '-', '-',
      rep.fieldGps || j.gps || '-', rep.status || 'แก้ไขเสร็จสิ้น', rep.realCause || '-',
      rep.actionTaken || '-', rep.finishTime || '-', rep.inspector || '-'
    ] : [
      'รับแจ้งไฟขัดข้อง', rk, j.reportDate || '-', j.shift || '-', j.jobNo || '-',
      j.area || '-', j.issueType || '-', j.address || '-', j.phone || '-',
      rep.fieldGps || j.gps || '-', rep.status || 'แก้ไขเสร็จสิ้น', rep.realCause || '-',
      rep.actionTaken || '-', rep.finishTime || '-', rep.inspector || j.workerName || '-'
    ];
    lines.push(row.map(csvEscapeCellServer_).join(','));
  }
  return lines.join('\r\n');
}


function handleResetCompletedJobsLocked_(payload, effectiveGroup, auth) {
  if (!auth || (auth.role !== 'admin' && auth.role !== 'user')) {
    return { status: 'error', message: 'เฉพาะแอดมินหรือเจ้าหน้าที่ศูนย์สั่งการเท่านั้นที่สามารถล้างยอดงานเสร็จสิ้นได้' };
  }


  const targetGrp = (auth.role === 'admin')
    ? (normalizePeaGroupNameServer_(payload.group || effectiveGroup) || 'กฟส.บึง')
    : (normalizePeaGroupNameServer_(auth.group || effectiveGroup) || 'กฟส.บึง');


  const rawScope = String((payload && payload.scope) || 'all').toLowerCase().trim();
  const scope = (rawScope === 'outage' || rawScope === 'fault') ? rawScope : 'all';
  const nowBkk = new Date(Date.now() + 7 * 3600 * 1000);
  const ymKey = String((payload && payload.monthKey) || ((nowBkk.getUTCFullYear() + 543) + '-' + String(nowBkk.getUTCMonth() + 1).padStart(2, '0'))).trim();
  const resetNowMs = Date.now();
  const nowIso = new Date(resetNowMs).toISOString();


  const currentState = getStatePool_(targetGrp);
  const currentJobs = getJobsPool_(targetGrp);
  const closedMap = Object.assign({}, currentState.closedJobsMap || {});
  const deletedMap = Object.assign({}, currentState.deletedJobsMap || {});


  const keptJobs = [];
  const clearedJobs = [];
  let clearedOutageCount = 0;
  let clearedFaultCount = 0;


  for (let i = 0; i < currentJobs.length; i++) {
    const job = currentJobs[i];
    if (!job || typeof job !== 'object' || job.jobType === 'tech_loc') continue;
    const isFault = (job.jobType === 'fault');
    const inScope = (scope === 'all') || (scope === 'fault' ? isFault : !isFault);
    const isDone = isJobCompletedServer_(job, closedMap);


    // กฎเหล็กนิรภัย: ล้างเฉพาะใบงานที่ "เสร็จสิ้นแล้ว" เท่านั้น งานรอแก้ไข/กำลังเดินทางต้องอยู่ครบ 100%
    if (inScope && isDone) {
      clearedJobs.push(job);
      const rk = getRawJobKey_(job);
      if (rk) {
        deletedMap[rk] = resetNowMs;
        delete closedMap[rk];
      }
      if (isFault) clearedFaultCount++;
      else clearedOutageCount++;
    } else {
      keptJobs.push(job);
    }
  }


  // ล้างรายการค้างใน closedJobsMap ที่ไม่มีอยู่ในใบงานที่เก็บไว้
  const keptKeySet = new Set(keptJobs.map(getRawJobKey_).filter(Boolean));
  Object.keys(closedMap).forEach(function(ck) {
    if (!keptKeySet.has(ck)) {
      if (scope === 'all' || (scope === 'outage' && !/^\d{4}-\d{2}-\d{2}T/.test(ck)) || (scope === 'fault' && /^\d{4}-\d{2}-\d{2}T/.test(ck))) {
        delete closedMap[ck];
      }
    }
  });


  let driveArchiveUrl = '';
  if (clearedJobs.length > 0) {
    const csvStr = buildResetJobsArchiveCsvServer_(clearedJobs, currentState.closedJobsMap || {});
    driveArchiveUrl = saveResetArchiveCsvToDrive_(csvStr, targetGrp, ymKey + '_' + scope, auth.username);
  }


  const resetMetaKey = JOB_RESET_META_PREFIX + targetGrp;
  const prevMeta = (currentState.techLocations && currentState.techLocations[resetMetaKey]) || {};
  const prevOutageResetMs = getEffectiveResetCutoffForType_(prevMeta, false);
  const prevFaultResetMs = getEffectiveResetCutoffForType_(prevMeta, true);
  const nextOutageResetMs = (scope === 'all' || scope === 'outage') ? resetNowMs : prevOutageResetMs;
  const nextFaultResetMs = (scope === 'all' || scope === 'fault') ? resetNowMs : prevFaultResetMs;


  currentState.techLocations = currentState.techLocations || {};
  currentState.techLocations[resetMetaKey] = {
    isSystemRegistry: true,
    group: targetGrp,
    gpsDisabled: true,
    lat: null,
    lon: null,
    lastResetAtMs: resetNowMs,
    lastOutageResetAtMs: nextOutageResetMs,
    lastFaultResetAtMs: nextFaultResetMs,
    lastResetIso: nowIso,
    lastResetMonthKey: (scope === 'all' || scope === 'outage') ? ymKey : (prevMeta.lastResetMonthKey || ymKey),
    lastScope: scope,
    resetBy: auth.displayName || auth.username || 'Admin',
    clearedOutageCount: clearedOutageCount,
    clearedFaultCount: clearedFaultCount,
    remainingPendingCount: keptJobs.length,
    driveArchiveUrl: driveArchiveUrl || prevMeta.driveArchiveUrl || '',
    updatedAt: nowIso,
    lastSeenAt: nowIso
  };


  currentState.closedJobsMap = pruneAgedRegistry_(closedMap, true);
  currentState.deletedJobsMap = pruneAgedRegistry_(deletedMap, false);
  currentState.lastSheetWriteMs = resetNowMs;
  currentState.updatedAt = nowIso;


  saveStatePool_(targetGrp, currentState, true);
  saveJobsPool_(targetGrp, keptJobs, true, currentState.closedJobsMap);


  logSystemEvent_('INFO', 'resetCompletedJobs', targetGrp, auth.username, 'ส่งออกและล้างยอดใบงานเสร็จสิ้นเรียบร้อย (งานค้างอยู่ครบ)', {
    scope: scope,
    monthKey: ymKey,
    clearedOutage: clearedOutageCount,
    clearedFault: clearedFaultCount,
    keptPending: keptJobs.length,
    driveArchiveUrl: driveArchiveUrl
  });


  return {
    status: 'ok',
    reset: true,
    group: targetGrp,
    scope: scope,
    monthKey: ymKey,
    clearedOutageCount: clearedOutageCount,
    clearedFaultCount: clearedFaultCount,
    remainingPendingCount: keptJobs.length,
    clearedJobKeys: clearedJobs.map(getRawJobKey_).filter(Boolean),
    resetMeta: currentState.techLocations[resetMetaKey],
    driveArchiveUrl: driveArchiveUrl,
    serverTime: nowIso
  };
}


// ============================================================================
// 🚀 HTTP Entry Points (doGet & doPost)
// ============================================================================


function doGet(e) {
  try {
    const isHop = String((e && e.parameter && e.parameter._hop) || '') === '1';
    const reqAction = cleanGroupParam_(e && e.parameter ? e.parameter.action : '');


    // ⚡ Fast-Exit ตรวจสุขภาพโหนดและความพร้อมระบบ Web Push (Cluster Health Check) โดยไม่เปิดเผยคีย์ลับ
    if (reqAction === 'verifyPushReady') {
      let pushReady = false;
      let serviceAccountValid = false;
      let pushModuleLoaded = (typeof tryHandlePmPushPost === 'function' && typeof runScheduledPmPushAlerts === 'function' && typeof getFcmAccessToken_ === 'function');
      let cronTriggerReady = true;
      try {
        const cache = CacheService.getScriptCache();
        const cachedJson = cache.get('PEA_PUSH_READY_DETAIL_V2');
        if (cachedJson) {
          const parsedSnap = JSON.parse(cachedJson);
          pushReady = Boolean(parsedSnap && parsedSnap.pushReady);
          serviceAccountValid = Boolean(parsedSnap && parsedSnap.serviceAccountValid);
          cronTriggerReady = parsedSnap && typeof parsedSnap.cronTriggerReady === 'boolean' ? parsedSnap.cronTriggerReady : true;
        } else {
          if (pushModuleLoaded) {
            let rawSa = String(PropertiesService.getScriptProperties().getProperty('FIREBASE_SERVICE_ACCOUNT_JSON') || '').trim();
            if (rawSa) {
              if (rawSa.charAt(0) === '"' && rawSa.charAt(rawSa.length - 1) === '"') {
                rawSa = JSON.parse(rawSa);
              }
              const sa = typeof rawSa === 'string' ? JSON.parse(rawSa) : rawSa;
              const privKey = String((sa && sa.private_key) || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').trim();
              const clientEmail = String((sa && sa.client_email) || '').trim();
              const projectId = String((sa && sa.project_id) || '').trim();
              serviceAccountValid = Boolean(projectId && clientEmail && privKey.indexOf('PRIVATE KEY') !== -1);
            }
            try {
              const triggers = ScriptApp.getProjectTriggers();
              cronTriggerReady = triggers.some(function(t) {
                return t && t.getHandlerFunction && t.getHandlerFunction() === 'runScheduledPmPushAlerts';
              });
            } catch (eTrig) {
              cronTriggerReady = true;
            }
            pushReady = Boolean(serviceAccountValid && pushModuleLoaded && cronTriggerReady);
          }
          cache.put('PEA_PUSH_READY_DETAIL_V2', JSON.stringify({
            pushReady: pushReady,
            serviceAccountValid: serviceAccountValid,
            cronTriggerReady: cronTriggerReady
          }), 120);
        }
      } catch (ePushChk) {
        pushReady = false;
      }
      return buildJsonResponse_({
        status: 'success',
        ok: true,
        pushReady: pushReady,
        serviceAccountValid: serviceAccountValid,
        pushModuleLoaded: pushModuleLoaded,
        cronTriggerReady: cronTriggerReady,
        nodeMode: isWorkerNode_() ? 'worker' : 'master',
        version: 'v292',
        serverTime: new Date().toISOString()
      });
    }


    // ⚡ Fast-Exit สำหรับหน้าแมพเรดาร์แจ้งดับไฟประชาชน (รองรับ Multi-Node Proxy)
    if (reqAction === 'getPublicOutages') {
      const pubGrp = normalizePeaGroupNameServer_(cleanGroupParam_(e && e.parameter ? e.parameter.group : '')) || 'กฟส.บึง';
      if (!isHop && !isWorkerNode_()) {
        const pubWorkerUrl = getRemoteWorkerUrlForGroup_(pubGrp);
        if (pubWorkerUrl) return proxyGetToRemoteNode_(pubWorkerUrl, e, pubGrp);
      }
      return handleGetPublicOutagesFast_(e);
    }


    const reqShortId = String((e && e.parameter && e.parameter.i) || '').trim();
    const reqMeterKey = String((e && e.parameter && e.parameter.k) || '').trim();
    const rawGroup = cleanGroupParam_(e && e.parameter ? e.parameter.group : '');
    const reqGroup = normalizePeaGroupNameServer_(rawGroup);
    const authUser = String((e && e.parameter && (e.parameter.authUser || e.parameter.adminUser)) || '').trim();
    const authToken = String((e && e.parameter && (e.parameter.authToken || e.parameter.sessionToken || e.parameter.adminToken)) || '').trim();


    if (reqAction === 'getJob' && reqShortId) {
      const meterHint = extractExplicitMeterGroupHint_(e, null, reqGroup);
      const preferredMeterGrp = meterHint.group || 'กฟส.บึง';
      let queriedWorkerUrl = '';


      if (!isHop && !isWorkerNode_() && meterHint.group) {
        const meterWorkerUrl = getRemoteWorkerUrlForGroup_(meterHint.group);
        if (meterWorkerUrl) {
          queriedWorkerUrl = meterWorkerUrl;
          const directOut = proxyGetToRemoteNode_(meterWorkerUrl, e, meterHint.group);
          if (meterHint.isStrict) return directOut;
          try {
            const directParsed = JSON.parse(directOut.getContent());
            if (directParsed && (directParsed.job || directParsed.forbiddenMeterKey || directParsed.busy)) {
              return directOut;
            }
          } catch (eIgnore) {}
        }
      }


      const rawUsersM = getUsersData_();
      const safeUsersM = sanitizeUsersForClient_(rawUsersM);
      const nodesMapM = getGroupNodesMap_();
      const authM = verifyRequestAuth_(authUser, authToken, rawUsersM);
      const localMeterRes = handleGetSingleJobForMeter_(reqShortId, reqMeterKey, preferredMeterGrp, authM, safeUsersM, nodesMapM, rawUsersM);


      if (!localMeterRes.job && !localMeterRes.forbiddenMeterKey && !isHop && !isWorkerNode_()) {
        const remoteMeterRes = searchMeterJobAcrossWorkers_(e, nodesMapM, queriedWorkerUrl);
        if (remoteMeterRes) return buildJsonResponse_(remoteMeterRes);
      }
      return buildJsonResponse_(localMeterRes);
    }


    const rawUsers = getUsersData_();
    const safeUsers = sanitizeUsersForClient_(rawUsers);
    const nodesMap = getGroupNodesMap_();
    const auth = verifyRequestAuth_(authUser, authToken, rawUsers);


    if (!auth.ok) {
      return buildJsonResponse_({ status: 'error', unauthorized: true, message: 'กรุณาเข้าสู่ระบบ' });
    }


    // ⚡ ทางด่วนดึงเฉพาะรายชื่อผู้ใช้และแผนที่โหนดจากชีตหลัก (ไม่ต้องเสียเวลารวมใบงาน 40 สาขา)
    if (reqAction === 'getUsers') {
      const outRoutes = isWorkerNode_() ? getMasterGroupNodesRoutingMap_() : nodesMap;
      return buildJsonResponse_({
        status: 'ok',
        mqttKey: getServerMqttSecret_(),
        users: safeUsers,
        groupNodes: outRoutes,
        workerPool: auth.role === 'admin' ? getKnownWorkerPoolFromMaster_() : [],
        serverTime: new Date().toISOString()
      });
    }

    if (reqAction === 'listDriveBackups') {
      if (auth.role !== 'admin') {
        return buildJsonResponse_({ status: 'error', message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' });
      }
      return buildJsonResponse_(listWeeklyDriveSnapshots_());
    }


    const targetGrpForRoute = (auth.role === 'admin' && reqGroup) ? reqGroup : (auth.role !== 'admin' ? auth.group : '');
    if (!isHop && !isWorkerNode_() && targetGrpForRoute) {
      const remoteUrl = getRemoteWorkerUrlForGroup_(targetGrpForRoute);
      if (remoteUrl) return proxyGetToRemoteNode_(remoteUrl, e, targetGrpForRoute);
    }


    // ป้องกันกรณีคำขอหลงเข้าโหนดลูกที่ไม่ใช่เจ้าของสาขา
    if (isWorkerNode_() && targetGrpForRoute && !isGroupHostedOnThisNode_(targetGrpForRoute)) {
      reloadWorkerMasterRoutesThrottled_();
      if (!isGroupHostedOnThisNode_(targetGrpForRoute)) {
        const latestRoutes = getMasterGroupNodesRoutingMap_();
        const rightNode = latestRoutes[targetGrpForRoute];
        return buildJsonResponse_({
          status: 'error',
          wrongNode: true,
          targetApiUrl: (rightNode && rightNode.customWebAppUrl) ? rightNode.customWebAppUrl : '',
          groupNodes: latestRoutes,
          message: 'สาขานี้ไม่ได้ประจำอยู่ที่โหนดย่อยนี้'
        });
      }
    }


    const remoteAuthCtx = (!isHop && !isWorkerNode_()) ? { authUser: authUser, authToken: authToken } : null;


    if (reqAction === 'listTxLoads') {
      return buildJsonResponse_(handleListTxLoads_(reqGroup, auth, nodesMap, rawUsers, remoteAuthCtx));
    }


    let jobs = [];
    let activeGroupLabel = 'ALL';
    if (!(auth.role === 'admin' && !reqGroup)) {
      const targetGrp = (auth.role === 'admin' && reqGroup) ? reqGroup : auth.group;
      activeGroupLabel = (targetGrp && isKnownOrValidSystemGroup_(targetGrp, nodesMap, rawUsers))
        ? targetGrp
        : 'กฟส.บึง';
    }


    const canUseEtag = (activeGroupLabel !== 'ALL') || isWorkerNode_() || (getUniqueRemoteWorkerUrls_(nodesMap).length === 0);
    const currentEtag = canUseEtag ? getScopeDataEtag_(activeGroupLabel, auth.role) : '';
    const reqEtag = String((e && e.parameter && e.parameter.etag) || '').trim();
    if (canUseEtag && currentEtag && reqEtag && reqEtag.length <= 96 && constantTimeEqualStr_(reqEtag, currentEtag)) {
      return buildJsonResponse_({
        status: 'ok',
        notModified: true,
        etag: currentEtag,
        activeGroup: activeGroupLabel,
        serverTime: new Date().toISOString()
      });
    }


    if (activeGroupLabel === 'ALL') {
      jobs = assembleAllGroupsJobsForAdmin_(nodesMap, rawUsers, remoteAuthCtx);
    } else {
      jobs = assembleFullJobsForGroup_(activeGroupLabel);
    }


    const routeMapOut = isWorkerNode_() ? getMasterGroupNodesRoutingMap_() : nodesMap;
    const assignedRoute = (auth.role !== 'admin' && auth.group && routeMapOut[auth.group]) ? routeMapOut[auth.group] : null;
    const partialFail = (activeGroupLabel === 'ALL' && typeof LAST_ADMIN_WORKER_PARTIAL_FAIL_ !== 'undefined')
      ? Boolean(LAST_ADMIN_WORKER_PARTIAL_FAIL_)
      : false;


    return buildJsonResponse_({
      status: 'ok',
      etag: (!partialFail && currentEtag) ? currentEtag : '',
      mqttKey: getServerMqttSecret_(),
      targetApiUrl: (assignedRoute && assignedRoute.customWebAppUrl) ? assignedRoute.customWebAppUrl : '',
      users: safeUsers,
      groupNodes: routeMapOut,
      activeGroup: activeGroupLabel,
      partialWorkerFailure: partialFail,
      jobs: jobs,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    const gAct = (e && e.parameter && e.parameter.action) || 'doGet';
    const gGrp = (e && e.parameter && e.parameter.group) || '';
    const gUsr = (e && e.parameter && e.parameter.authUser) || '';
    if (isServerBusyError_(err)) {
      logSystemEvent_('WARN', gAct, gGrp, gUsr, 'บริการหลังบ้านหนาแน่นชั่วคราวใน doGet (แจ้งลูกข่ายลองใหม่)', err);
      return buildJsonResponse_({ status: 'error', ok: false, busy: true, retryable: true, code: 'SERVER_BUSY', message: String(err.message || err) });
    }
    logSystemEvent_('ERROR', gAct, gGrp, gUsr, 'เกิดข้อผิดพลาดใน doGet', err);
    return buildJsonResponse_({ status: 'error', message: String(err) });
  }
}


function doPost(e) {
  let logAction = 'doPost';
  let logGroup = (e && e.parameter && e.parameter.group) || '';
  let logUser = (e && e.parameter && e.parameter.authUser) || '';


  try {
    const rawBody = (e && e.postData && typeof e.postData.contents === 'string') ? e.postData.contents : '{}';
    if (rawBody.length > SEC_MAX_POST_CHARS) {
      logSystemEvent_('WARN', 'payloadTooLarge', logGroup, logUser, 'ปฏิเสธคำขอขนาดใหญ่เกินเพดานความปลอดภัย', { length: rawBody.length });
      return buildJsonResponse_({ status: 'error', ok: false, message: 'Payload exceeds maximum allowed size' });
    }


    // เชื่อมต่อโมดูล Web Push (PushAlerts.gs):
    // - หากติดตั้ง PushAlerts.gs v2.2+ แล้ว (มี PM_PUSH_CRON_GUARD_KEY) ให้เรียกใช้งานระบบตรวจสิทธิ์/Multi-Node ภายใน v2.2 ได้โดยตรง
    // - หากโหนดใดยังใช้ PushAlerts.gs รุ่นเก่า ระบบจะกรองสิทธิ์ Viewer และส่งต่อข้ามโหนดให้ก่อนเรียกใช้งานอัตโนมัติ
    if (typeof tryHandlePmPushPost === 'function' &&
        (rawBody.indexOf('"pmPush') !== -1 || rawBody.indexOf('"notifyNewJobPush"') !== -1 || rawBody.indexOf('"notifyJobClosedPush"') !== -1) &&
        /"action"\s*:\s*"(?:pmPush(?:Register|Unregister|SyncSchedule|Test)|notifyNewJobPush|notifyJobClosedPush)"/.test(rawBody)) {
      if (typeof PM_PUSH_CRON_GUARD_KEY !== 'undefined') {
        const pmPushResV22 = tryHandlePmPushPost(e);
        if (pmPushResV22) return pmPushResV22;
      } else {
        const pmBody = JSON.parse(rawBody);
        const pmAct = String(pmBody.action || '').trim();
        const pmHop = String((e && e.parameter && e.parameter._hop) || pmBody._hop || '') === '1';
        const pmReqGrp = normalizePeaGroupNameServer_(cleanGroupParam_(pmBody.group || (e && e.parameter && e.parameter.group) || ''));
        if (pmAct === 'pmPushUnregister') {
          if (!pmHop && !isWorkerNode_() && pmReqGrp && !pmBody.localNodeOnly) {
            const pmRemUnreg = getRemoteWorkerUrlForGroup_(pmReqGrp);
            if (pmRemUnreg) return proxyPostToRemoteNode_(pmRemUnreg, e, pmBody, pmReqGrp);
          }
          const legUnregRes = tryHandlePmPushPost(e);
          if (legUnregRes) return legUnregRes;
        } else {
          const pmAuthU = String((e && e.parameter && e.parameter.authUser) || pmBody.authUser || '').trim();
          const pmAuthT = String((e && e.parameter && e.parameter.authToken) || pmBody.authToken || pmBody.sessionToken || '').trim();
          const pmAuth = verifyRequestAuth_(pmAuthU, pmAuthT, null);
          if (!pmAuth.ok) {
            return buildJsonResponse_({ status: 'error', ok: false, unauthorized: true, error: 'กรุณาเข้าสู่ระบบ', message: 'กรุณาเข้าสู่ระบบ' });
          }
          if (pmAuth.role === 'viewer') {
            return buildJsonResponse_({ status: 'error', ok: false, skippedViewer: true, error: 'Viewer role cannot configure push' });
          }
          const pmEffGrp = (pmAuth.role === 'admin') ? (pmReqGrp || 'กฟส.บึง') : (pmAuth.group || pmReqGrp || 'กฟส.บึง');
          if (!pmHop && !isWorkerNode_()) {
            const pmWUrl = getRemoteWorkerUrlForGroup_(pmEffGrp);
            if (pmWUrl) {
              return proxyPostToRemoteNode_(pmWUrl, e, Object.assign({}, pmBody, { group: pmEffGrp, authUser: pmAuthU, authToken: pmAuthT }), pmEffGrp);
            }
          }
          if (isWorkerNode_() && !isGroupHostedOnThisNode_(pmEffGrp)) {
            reloadWorkerMasterRoutesThrottled_();
            if (!isGroupHostedOnThisNode_(pmEffGrp)) {
              const pmRoutes = getMasterGroupNodesRoutingMap_();
              const pmRight = pmRoutes && pmRoutes[pmEffGrp];
              return buildJsonResponse_({
                status: 'error',
                ok: false,
                wrongNode: true,
                targetApiUrl: (pmRight && pmRight.customWebAppUrl) ? pmRight.customWebAppUrl : '',
                groupNodes: pmRoutes,
                error: 'สาขานี้ไม่ได้ประจำอยู่ที่โหนดย่อยนี้'
              });
            }
          }
          const wrappedPmEvent = {
            parameter: (e && e.parameter) ? e.parameter : {},
            postData: { contents: JSON.stringify(Object.assign({}, pmBody, { group: pmEffGrp })) }
          };
          const legPmRes = tryHandlePmPushPost(wrappedPmEvent);
          if (legPmRes) return legPmRes;
        }
      }
    }


    const payload = JSON.parse(rawBody);
    const isHop = String((e && e.parameter && e.parameter._hop) || payload._hop || '') === '1';
    const action = String(payload.action || '').trim();


    // ยึดชื่อสาขาที่ระบุมาใน Payload เป็นอันดับแรกเสมอ ป้องกัน Query String บนแถบหัวเว็บดึงไปเซฟผิดสาขา
    const payloadExplicitGroup = cleanGroupParam_(
      payload.group ||
      payload.ownerGroup ||
      (payload.record && payload.record.ownerGroup) ||
      (action !== 'saveMeterState' ? payload.office : '') ||
      ''
    );
    const queryFallbackGroup = cleanGroupParam_(e && e.parameter ? e.parameter.group : '');
    const rawGroup = payloadExplicitGroup || queryFallbackGroup;
    const reqGroup = normalizePeaGroupNameServer_(rawGroup);
    if (action) logAction = action;
    if (reqGroup) logGroup = reqGroup;


    // รับสัญญาณล้างแคช Users/GroupNodes ภายในระหว่างโหนดหลัก-โหนดย่อยทันที (ไม่ต้องรอหมดเวลา TTL)
    if (action === 'invalidateAuthCache' && payload.nodeSyncSecret &&
        constantTimeEqualStr_(String(payload.nodeSyncSecret), getInternalNodeSyncSecret_())) {
      refreshGroupNodesCache();
      return buildJsonResponse_({ status: 'ok', invalidated: true, serverTime: new Date().toISOString() });
    }
    const authUser = String((e && e.parameter && e.parameter.authUser) || payload.authUser || '').trim();
    const authToken = String((e && e.parameter && e.parameter.authToken) || payload.authToken || '').trim();
    if (authUser) logUser = authUser;


    if (action === 'resolveShortUrl') {
      const optAuth = (authUser && authToken) ? verifyRequestAuth_(authUser, authToken, null) : { ok: false };
      return buildJsonResponse_(handleResolveShortUrl_(payload.url || '', Boolean(optAuth && optAuth.ok)));
    }


    if (action === 'verifyLogin' || action === 'login') {
      return buildJsonResponse_(handleLoginSecure_(payload));
    }


    const auth = verifyRequestAuth_(authUser, authToken, null);
    if (auth.ok && auth.username) logUser = auth.username;


    if (action === 'saveMeterState') {
      const meterHintP = extractExplicitMeterGroupHint_(e, payload, reqGroup);
      const meterGrp = meterHintP.group || 'กฟส.บึง';
      let triedMeterWorkerUrl = '';


      if (!isHop && !isWorkerNode_() && meterHintP.group) {
        const mWorkerUrl = getRemoteWorkerUrlForGroup_(meterHintP.group);
        if (mWorkerUrl) {
          triedMeterWorkerUrl = mWorkerUrl;
          const proxiedSave = proxyPostToRemoteNode_(mWorkerUrl, e, payload, meterHintP.group);
          if (meterHintP.isStrict) return proxiedSave;
          try {
            const pSaveObj = JSON.parse(proxiedSave.getContent());
            if (!pSaveObj || pSaveObj.message !== 'Job not found') {
              return proxiedSave;
            }
          } catch (eSaveIgnore) {
            return proxiedSave;
          }
        }
      }


      const preCheck = preCheckMeterStateInRam_(payload, meterGrp, auth, rawBody.length);
      if (!preCheck.ok) {
        if (preCheck.errorObj && preCheck.errorObj.message === 'Job not found' && !isHop && !isWorkerNode_()) {
          const remoteSaved = forwardMeterStateSaveToWorkers_(e, payload, authUser, authToken, triedMeterWorkerUrl);
          if (remoteSaved) return buildJsonResponse_(remoteSaved);
        }
        return buildJsonResponse_(preCheck.errorObj);
      }


      const resolvedMeterGrp = preCheck.resolvedGroup || meterGrp;
      const mLock = LockService.getScriptLock();
      if (!mLock.tryLock(SCRIPT_LOCK_WAIT_MS)) {
        logSystemEvent_('WARN', 'saveMeterState', resolvedMeterGrp, logUser, 'คิวบันทึกใบมิเตอร์หนาแน่น (Lock Timeout)', { shortId: payload.i || '' });
        return buildJsonResponse_({ status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Server busy, please retry' });
      }
      try {
        return buildJsonResponse_(handleSaveMeterStatePublic_(payload, resolvedMeterGrp, auth));
      } finally {
        flushDirtySheetsSafe_();
        try { mLock.releaseLock(); } catch (err) {}
      }
    }


    if (!auth.ok) {
      return buildJsonResponse_({ status: 'error', unauthorized: true, message: 'กรุณาเข้าสู่ระบบ' });
    }


    if (action === 'invalidateAuthCache') {
      if (auth.role !== 'admin') {
        return buildJsonResponse_({ status: 'error', message: 'Admin permission required' });
      }
      refreshGroupNodesCache();
      return buildJsonResponse_({ status: 'ok', invalidated: true, serverTime: new Date().toISOString() });
    }

    if (action === 'runDriveBackupNow') {
      if (auth.role !== 'admin') {
        return buildJsonResponse_({ status: 'error', message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' });
      }
      const snapRes = runWeeklyDriveSnapshotBackup({
        triggeredBy: auth.username || 'admin',
        authUser: authUser,
        authToken: authToken
      });
      return buildJsonResponse_(snapRes);
    }

    if (action === 'setupWeeklyBackup') {
      if (auth.role !== 'admin') {
        return buildJsonResponse_({ status: 'error', message: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น' });
      }
      const enableFlag = payload.enabled !== false;
      return buildJsonResponse_(setupWeeklyDriveBackupTrigger_(enableFlag, auth.username || 'admin'));
    }


    if (action === 'verifyUserPassword' || action === 'verifyPassword') {
      return buildJsonResponse_(handleVerifyPasswordInRam_(payload, auth));
    }


    const reqRole = auth.role;
    let effectiveGroup = (reqRole === 'admin') ? reqGroup : (auth.group || 'กฟส.บึง');
    if (action === 'resetCompletedJobs' && !effectiveGroup) {
      effectiveGroup = 'กฟส.บึง';
    }
    if (effectiveGroup) logGroup = effectiveGroup;


    // 🌐 หากคำขอของกลุ่มที่แยกไปอยู่ Worker Node ยิงเข้ามาที่ Master ให้ส่งต่อไปยัง Worker Node อัตโนมัติพร้อมล็อกชื่อกลุ่มเป้าหมาย
    if (action !== 'saveUsers' && action !== 'saveGroupNodes' && !isHop && !isWorkerNode_() && effectiveGroup) {
      const workerUrl = getRemoteWorkerUrlForGroup_(effectiveGroup);
      if (workerUrl) {
        const authedPayload = Object.assign({}, payload, { authUser: authUser, authToken: authToken });
        return proxyPostToRemoteNode_(workerUrl, e, authedPayload, effectiveGroup);
      }
    }


    // ป้องกันคำขอเขียนข้อมูลผิดโหนดลูก (ไม่สร้างชีตผี)
    if (action !== 'saveUsers' && action !== 'saveGroupNodes' && isWorkerNode_() && effectiveGroup && !isGroupHostedOnThisNode_(effectiveGroup)) {
      reloadWorkerMasterRoutesThrottled_();
      if (!isGroupHostedOnThisNode_(effectiveGroup)) {
        const latestRoutesP = getMasterGroupNodesRoutingMap_();
        const rightNodeP = latestRoutesP[effectiveGroup];
        return buildJsonResponse_({
          status: 'error',
          wrongNode: true,
          targetApiUrl: (rightNodeP && rightNodeP.customWebAppUrl) ? rightNodeP.customWebAppUrl : '',
          groupNodes: latestRoutesP,
          message: 'สาขานี้ไม่ได้ประจำอยู่ที่โหนดย่อยนี้'
        });
      }
    }


    const isAuthReadOnlyAction = (
      action === 'listTxLoads' ||
      action === 'getJobPhotoBase64'
    );
    if (reqRole === 'viewer' && !isAuthReadOnlyAction) {
      return buildJsonResponse_({ status: 'ok', skippedViewer: true, serverTime: new Date().toISOString() });
    }


    if (action === 'listTxLoads') {
      const remoteAuthPost = (!isHop && !isWorkerNode_()) ? { authUser: authUser, authToken: authToken } : null;
      return buildJsonResponse_(handleListTxLoads_(effectiveGroup, auth, null, null, remoteAuthPost));
    }


    if (action === 'uploadJobPhoto' || action === 'uploadTxPdf') {
      if (!payload.authUser && logUser) payload.authUser = logUser;
      return buildJsonResponse_(handleUploadJobPhoto_(payload, effectiveGroup || 'กฟส.บึง'));
    }


    if (action === 'getJobPhotoBase64') {
      const localPhotosRes = handleGetJobPhotoBase64_(payload, effectiveGroup || 'กฟส.บึง', auth);
      if (reqRole === 'admin' && !effectiveGroup && !isHop && !isWorkerNode_() && localPhotosRes.status === 'ok') {
        const reqPhotoIds = (Array.isArray(payload.fileIds) ? payload.fileIds : (payload.fileId ? [payload.fileId] : []))
          .map(extractDriveFileIdServer_).filter(Boolean).slice(0, 3);
        const foundMap = {};
        (localPhotosRes.files || []).forEach(function(f) { if (f && f.fileId) foundMap[f.fileId] = true; });
        const missingIds = reqPhotoIds.filter(function(fid) { return !foundMap[fid]; });
        if (missingIds.length > 0) {
          const wPhotoRes = forwardAdminPhotoActionToWorkers_('getJobPhotoBase64', missingIds, e, authUser, authToken);
          if (wPhotoRes.files.length > 0) {
            localPhotosRes.files = (localPhotosRes.files || []).concat(wPhotoRes.files);
          }
        }
      }
      return buildJsonResponse_(localPhotosRes);
    }


    if (action === 'deleteJobPhoto') {
      const localDelPhotos = handleDeleteJobPhotos_(payload, effectiveGroup || 'กฟส.บึง', auth);
      if (reqRole === 'admin' && !effectiveGroup && !isHop && !isWorkerNode_()) {
        const reqDelIds = (Array.isArray(payload.fileIds) ? payload.fileIds : (payload.fileId ? [payload.fileId] : []))
          .map(extractDriveFileIdServer_).filter(Boolean).slice(0, 6);
        const localTrashedSet = {};
        (localDelPhotos.trashedIds || []).forEach(function(tid) { localTrashedSet[tid] = true; });
        const remainDelIds = reqDelIds.filter(function(fid) { return !localTrashedSet[fid]; });
        if (remainDelIds.length > 0) {
          const wDelPhotos = forwardAdminPhotoActionToWorkers_('deleteJobPhoto', remainDelIds, e, authUser, authToken);
          localDelPhotos.trashedCount = Number(localDelPhotos.trashedCount || 0) + Number(wDelPhotos.trashedCount || 0);
          localDelPhotos.trashedIds = (localDelPhotos.trashedIds || []).concat(wDelPhotos.trashedIds || []);
        }
      }
      return buildJsonResponse_(localDelPhotos);
    }


    if (action === 'deleteTxPdf') {
      const targetRecId = String(payload.id || '').trim();
      const reqPdfRef = String(payload.fileId || payload.pdfUrl || '').trim();
      if (!targetRecId) {
        const trashOnly = trashTxPdfFileSafe_(reqPdfRef, effectiveGroup || 'กฟส.บึง', auth);
        if (!trashOnly.trashed && reqPdfRef && reqRole === 'admin' && !effectiveGroup && !isHop && !isWorkerNode_()) {
          const wOnlyPdf = forwardAdminTxActionToWorkers_(e, Object.assign({}, payload, { authUser: authUser, authToken: authToken }));
          if (wOnlyPdf) return buildJsonResponse_(wOnlyPdf);
        }
        return buildJsonResponse_({
          status: 'ok',
          deletedPdf: true,
          notFoundOnNode: Boolean(isHop && isWorkerNode_() && !trashOnly.trashed),
          driveTrashed: trashOnly.trashed,
          serverTime: new Date().toISOString()
        });
      }


      let resolvedPdfGrp = effectiveGroup;
      if (reqRole === 'admin' && !resolvedPdfGrp) {
        resolvedPdfGrp = findLocalGroupOwningTxLoadId_(targetRecId);
        if (!resolvedPdfGrp) {
          if (isWorkerNode_() && isHop) {
            const wOrphan = reqPdfRef ? trashTxPdfFileSafe_(reqPdfRef, 'กฟส.บึง', auth) : { trashed: false };
            return buildJsonResponse_({
              status: 'ok',
              deletedPdf: true,
              cleared: false,
              notFoundOnNode: !wOrphan.trashed,
              driveTrashed: Boolean(wOrphan.trashed),
              serverTime: new Date().toISOString()
            });
          }
          if (!isWorkerNode_() && !isHop) {
            const wClearRes = forwardAdminTxActionToWorkers_(e, Object.assign({}, payload, { authUser: authUser, authToken: authToken }));
            if (wClearRes) return buildJsonResponse_(wClearRes);
            const mOrphan = reqPdfRef ? trashTxPdfFileSafe_(reqPdfRef, 'กฟส.บึง', auth) : { trashed: false };
            return buildJsonResponse_({
              status: 'ok',
              deletedPdf: true,
              cleared: false,
              driveTrashed: Boolean(mOrphan.trashed),
              serverTime: new Date().toISOString()
            });
          }
        }
      }


      const pLock = LockService.getScriptLock();
      if (!pLock.tryLock(SCRIPT_LOCK_WAIT_MS)) {
        logSystemEvent_('WARN', 'deleteTxPdf', resolvedPdfGrp || 'กฟส.บึง', logUser, 'คิวลบข้อมูล PDF หนาแน่น (Lock Timeout)', { id: targetRecId });
        return buildJsonResponse_({ status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Server busy, please retry' });
      }
      let sheetPdfRef = '';
      let resClear = null;
      try {
        resClear = handleWriteTxLoadLocked_('clearTxPdfLink', payload, resolvedPdfGrp, auth);
        sheetPdfRef = String(resClear._removedPdfRef || '').trim();
        delete resClear._removedPdfRef;
      } finally {
        flushDirtySheetsSafe_();
        try { pLock.releaseLock(); } catch (err) {}
      }
      const resolvedGrp = (resClear && resClear.group) || resolvedPdfGrp || 'กฟส.บึง';
      const reqFileId = extractDriveFileIdServer_(reqPdfRef);
      const sheetFileId = extractDriveFileIdServer_(sheetPdfRef);
      let driveTrashed = false;
      if (reqFileId) {
        driveTrashed = trashTxPdfFileSafe_(reqFileId, resolvedGrp, auth).trashed || driveTrashed;
      }
      if (sheetFileId && sheetFileId !== reqFileId) {
        driveTrashed = trashTxPdfFileSafe_(sheetFileId, resolvedGrp, auth).trashed || driveTrashed;
      }
      resClear.driveTrashed = driveTrashed;
      return buildJsonResponse_(resClear);
    }


    // กรณีแอดมินสั่งลบรายการวัดโหลดหม้อแปลงในมุมมองรวม (ALL) ให้ค้นหาโหนดเจ้าของรายการจริงก่อนล็อกชีต
    let resolvedAdminTxGroup = effectiveGroup;
    if (action === 'deleteTxLoad' && reqRole === 'admin' && !effectiveGroup) {
      const targetTxId = String(payload.id || '').trim();
      if (!targetTxId) return buildJsonResponse_({ status: 'error', message: 'Missing TxLoad id' });
      resolvedAdminTxGroup = findLocalGroupOwningTxLoadId_(targetTxId);
      if (!resolvedAdminTxGroup) {
        if (isWorkerNode_() && isHop) {
          return buildJsonResponse_({ status: 'ok', deleted: false, notFoundOnNode: true, id: targetTxId, serverTime: new Date().toISOString() });
        }
        if (!isWorkerNode_() && !isHop) {
          const wDelRes = forwardAdminTxActionToWorkers_(e, Object.assign({}, payload, { authUser: authUser, authToken: authToken }));
          if (wDelRes) return buildJsonResponse_(wDelRes);
          const reqTrashOnly = String(payload.fileId || payload.pdfUrl || '').trim();
          if (reqTrashOnly) trashTxPdfFileSafe_(reqTrashOnly, 'กฟส.บึง', auth);
          return buildJsonResponse_({ status: 'ok', deleted: true, notFoundAnywhere: true, id: targetTxId, serverTime: new Date().toISOString() });
        }
      }
    }


    if (action === 'patchDelta' && payload.techLocDelta) {
      payload.techLocDelta._explicitReplaceBackups = (payload.techLocDelta._keepBackups === false);
      if (payload.techLocDelta.electricEquipmentPins === undefined) payload.techLocDelta._keepPins = true;
      if (payload.techLocDelta.deletedElectricEquipmentMap === undefined) payload.techLocDelta._keepDelPins = true;
      if (payload.techLocDelta.deletedEquipAuditLogs === undefined) payload.techLocDelta._keepAuditLogs = true;
      if (payload.techLocDelta.cloudGroupBackups === undefined) payload.techLocDelta._keepBackups = true;
    }


    const canEditScadaServer = (reqRole === 'admin' || reqRole === 'user');
    if (!canEditScadaServer) {
      if (action === 'patchDelta' && payload.techLocDelta) {
        payload.techLocDelta._keepPins = true;
        payload.techLocDelta._keepDelPins = true;
        payload.techLocDelta._keepAuditLogs = true;
        payload.techLocDelta._keepBackups = true;
        payload.techLocDelta._explicitReplaceBackups = false;
        delete payload.techLocDelta.electricEquipmentPins;
        delete payload.techLocDelta.deletedElectricEquipmentMap;
        delete payload.techLocDelta.deletedEquipAuditLogs;
        delete payload.techLocDelta.clearedAuditLogsTimestamp;
        delete payload.techLocDelta.cloudGroupBackups;
      } else if (action === 'saveJobs' && Array.isArray(payload.jobs)) {
        payload.jobs.forEach(function(j) {
          if (j && (j.jobType === 'tech_loc' || j.dateTimeSaved === 'TECH_LOC_REGISTRY')) {
            delete j.electricEquipmentPins;
            delete j.deletedElectricEquipmentMap;
            delete j.deletedEquipAuditLogs;
            delete j.clearedAuditLogsTimestamp;
            delete j.cloudGroupBackups;
            j._authoritativeBackups = false;
          }
        });
      }
    }
    if (reqRole !== 'admin') {
      if (payload.techLocDelta && payload.techLocDelta.techLocations && typeof payload.techLocDelta.techLocations === 'object') {
        Object.keys(payload.techLocDelta.techLocations).forEach(function(tk) {
          if (String(tk).indexOf(PRIV_MQTT_LOC_PREFIX) === 0) {
            delete payload.techLocDelta.techLocations[tk];
          }
        });
      }
      if (Array.isArray(payload.jobs)) {
        payload.jobs.forEach(function(j) {
          if (j && j.techLocations && typeof j.techLocations === 'object') {
            Object.keys(j.techLocations).forEach(function(tk) {
              if (String(tk).indexOf(PRIV_MQTT_LOC_PREFIX) === 0) {
                delete j.techLocations[tk];
              }
            });
          }
        });
      }
    }


    if (action === 'patchDelta' && effectiveGroup && reqRole !== 'admin' && isPureRamStateDelta_(payload, effectiveGroup)) {
      const fastLock = LockService.getScriptLock();
      if (!fastLock.tryLock(2500)) {
        return buildJsonResponse_({ status: 'ok', patched: false, skippedBusyRam: true, serverTime: new Date().toISOString() });
      }
      try {
        if (isPureRamStateDelta_(payload, effectiveGroup)) {
          const fastState = updateStatePoolInRamOnly_(effectiveGroup, payload.techLocDelta);
          return buildJsonResponse_({ status: 'ok', patched: true, ramFastPath: true, group: effectiveGroup, updatedAt: fastState.updatedAt, serverTime: new Date().toISOString() });
        }
      } finally {
        try { fastLock.releaseLock(); } catch (err) {}
      }
    }


    const lock = LockService.getScriptLock();
    if (!lock.tryLock(SCRIPT_LOCK_WAIT_MS)) {
      logSystemEvent_('WARN', action, effectiveGroup || reqGroup || 'ALL', logUser, 'คิวเขียนข้อมูลหนาแน่นเกิน 12 วินาที (Lock Timeout)', '');
      return buildJsonResponse_({ status: 'error', busy: true, retryable: true, code: 'SERVER_BUSY', message: 'Server busy, please retry' });
    }


    let postUnlockSheetPdfRef = '';
    let postUnlockReqPdfRef = '';
    let postUnlockPdfGroup = resolvedAdminTxGroup || effectiveGroup || 'กฟส.บึง';
    let txWriteResult = null;
    let deferredJsonResult = null;
    let shouldBroadcastAuthInvalidate = false;
    const pendingRemoteForwards = [];


    try {
      if (action === 'saveUsers' && Array.isArray(payload.users)) {
        if (reqRole !== 'admin') {
          return buildJsonResponse_({ status: 'error', message: 'Admin permission required' });
        }
        if (isWorkerNode_()) {
          return buildJsonResponse_({ status: 'error', message: 'กรุณาบันทึกการจัดการบัญชีผ่านโหนดหลัก (Master Node)' });
        }
        const hasAdmin = payload.users.some(function(u) { return u && parseRoleString_(u.role).role === 'admin'; });
        if (!hasAdmin) {
          return buildJsonResponse_({ status: 'error', message: 'At least one admin account is required' });
        }
        if (
          (payload.groupNodeAssignments && typeof payload.groupNodeAssignments === 'object') ||
          Array.isArray(payload.workerPoolUrls) ||
          Array.isArray(payload.removedWorkerPoolUrls)
        ) {
          applyGroupNodeAssignmentsOnMaster_(
            payload.groupNodeAssignments || {},
            payload.workerPoolUrls || [],
            payload.removedWorkerPoolUrls || []
          );
        }
        if (payload.autoBalanceNewGroups !== false) {
          autoAssignUnhostedUserGroupsOnMaster_(payload.users, payload.workerPoolUrls || []);
        }
        saveUsersData_(payload.users);
        const explicitUserGroups = (payload.groupNodeAssignments && typeof payload.groupNodeAssignments === 'object')
          ? Object.keys(payload.groupNodeAssignments)
          : [];
        syncAllUserGroupsToSheets_(payload.users, explicitUserGroups);
        refreshGroupNodesCache(true);
        shouldBroadcastAuthInvalidate = true;
        deferredJsonResult = {
          status: 'ok',
          count: payload.users.length,
          groupNodes: getGroupNodesMap_(),
          workerPool: getKnownWorkerPoolFromMaster_(),
          serverTime: new Date().toISOString()
        };
      } else if (action === 'saveGroupNodes') {
        if (reqRole !== 'admin') {
          return buildJsonResponse_({ status: 'error', message: 'Admin permission required' });
        }
        if (isWorkerNode_()) {
          return buildJsonResponse_({ status: 'error', message: 'กรุณาบันทึกผังแบ่งโหนดผ่านโหนดหลัก (Master Node)' });
        }
        const incomingAssigns = (payload.groupNodeAssignments && typeof payload.groupNodeAssignments === 'object')
          ? payload.groupNodeAssignments
          : {};
        applyGroupNodeAssignmentsOnMaster_(
          incomingAssigns,
          Array.isArray(payload.workerPoolUrls) ? payload.workerPoolUrls : [],
          Array.isArray(payload.removedWorkerPoolUrls) ? payload.removedWorkerPoolUrls : []
        );
        syncAllUserGroupsToSheets_(getUsersData_(), Object.keys(incomingAssigns));
        refreshGroupNodesCache(true);
        shouldBroadcastAuthInvalidate = true;
        deferredJsonResult = {
          status: 'ok',
          groupNodes: getGroupNodesMap_(),
          workerPool: getKnownWorkerPoolFromMaster_(),
          serverTime: new Date().toISOString()
        };
      } else if (action === 'resetCompletedJobs') {
        return buildJsonResponse_(handleResetCompletedJobsLocked_(payload, effectiveGroup, auth));
      } else if (action === 'patchDelta') {
        if (reqRole === 'admin' && !effectiveGroup) {
          const targetGroups = detectAllTargetGroupsForAdminDelta_(payload);
          const writtenPerGroup = {};
          const remoteWorkerUrlMap = {};


          targetGroups.forEach(function(g) {
            if (!isWorkerNode_() && !isHop) {
              const rUrl = getRemoteWorkerUrlForGroup_(g);
              if (rUrl) {
                const dedupK = extractGasDeploymentId_(rUrl) || rUrl.split('?')[0].trim();
                if (!remoteWorkerUrlMap[dedupK]) remoteWorkerUrlMap[dedupK] = rUrl;
                return;
              }
            }
            if (!isGroupHostedOnThisNode_(g)) return;
            const subPayload = filterDeltaPayloadForSingleGroup_(payload, g);
            writtenPerGroup[g] = applyModularDeltaPatch_(g, subPayload).writtenTabs;
          });


          // ส่งต่อเพียงโหนดละ 1 คำขอ (group: '') เพื่อให้โหนดย่อยคัดกรองสาขาของตัวเองภายใต้ ScriptLock ครั้งเดียว
          Object.keys(remoteWorkerUrlMap).forEach(function(dk) {
            pendingRemoteForwards.push({
              url: remoteWorkerUrlMap[dk],
              group: '',
              payload: Object.assign({}, payload, { group: '', authUser: authUser, authToken: authToken })
            });
          });
          deferredJsonResult = { status: 'ok', patched: true, adminMultiGroup: true, writtenGroups: writtenPerGroup, serverTime: new Date().toISOString() };
        } else {
          const result = applyModularDeltaPatch_(effectiveGroup || 'กฟส.บึง', payload);
          return buildJsonResponse_({ status: 'ok', patched: true, group: effectiveGroup || 'กฟส.บึง', writtenTabs: result.writtenTabs, serverTime: new Date().toISOString() });
        }
      } else if (action === 'saveJobs' && Array.isArray(payload.jobs)) {
        if (reqRole === 'admin' && !effectiveGroup) {
          const allGroups = getAllActiveSystemGroups_(payload.jobs);
          let totalCount = 0;
          allGroups.forEach(function(g) {
            if (!isGroupHostedOnThisNode_(g)) return;
            const subJobs = filterFullJobsArrayForSingleGroup_(payload.jobs, g);
            totalCount += applyModularFullSync_(g, subJobs).jobCount;
          });
          if (!isWorkerNode_() && !isHop) {
            const uniqueWorkerUrls = getUniqueRemoteWorkerUrls_();
            uniqueWorkerUrls.forEach(function(wUrl) {
              pendingRemoteForwards.push({
                url: wUrl,
                group: '',
                payload: { action: 'saveJobs', group: '', jobs: payload.jobs, authUser: authUser, authToken: authToken }
              });
            });
          }
          deferredJsonResult = { status: 'ok', adminMultiGroup: true, count: totalCount, serverTime: new Date().toISOString() };
        } else {
          const result = applyModularFullSync_(effectiveGroup || 'กฟส.บึง', payload.jobs);
          return buildJsonResponse_({ status: 'ok', group: effectiveGroup || 'กฟส.บึง', writtenTabs: result.writtenTabs, count: result.jobCount, serverTime: new Date().toISOString() });
        }
      } else if (action === 'saveTxLoad' || action === 'deleteTxLoad') {
        txWriteResult = handleWriteTxLoadLocked_(action, payload, resolvedAdminTxGroup || effectiveGroup, auth);
        if (txWriteResult) {
          postUnlockSheetPdfRef = String(txWriteResult._removedPdfRef || '').trim();
          if (action === 'deleteTxLoad') {
            postUnlockReqPdfRef = String(payload.fileId || payload.pdfUrl || '').trim();
          }
          postUnlockPdfGroup = txWriteResult.group || postUnlockPdfGroup;
          delete txWriteResult._removedPdfRef;
        }
      } else {
        return buildJsonResponse_({ status: 'error', message: 'Unknown action: ' + action });
      }


    } finally {
      flushDirtySheetsSafe_();
      try { lock.releaseLock(); } catch (err) {}
    }


    // แจ้งโหนดย่อยล้างแคช Users ทันทีหลังจากชีตหลักถูก flush ลงดิสก์เสร็จสมบูรณ์แล้ว
    if (shouldBroadcastAuthInvalidate) {
      broadcastWorkerCacheInvalidation_();
    }


    // ส่งต่อคำขอของแอดมินไปยังโหนดลูกแบบขนาน (โหนดละ 1 คำขอ) ภายนอก ScriptLock พร้อมตรวจผลตอบกลับ
    if (pendingRemoteForwards.length > 0) {
      const fwdStats = executeBatchRemotePostForwards_(pendingRemoteForwards, e);
      if (fwdStats.anyFailed) {
        return buildJsonResponse_({
          status: 'error',
          busy: true,
          retryable: true,
          code: 'SERVER_BUSY',
          workerFailedCount: fwdStats.failedCount + fwdStats.busyCount,
          message: 'Worker node busy during multi-node sync, please retry'
        });
      }
    }
    if (deferredJsonResult) {
      return buildJsonResponse_(deferredJsonResult);
    }


    const sheetTrashId = extractDriveFileIdServer_(postUnlockSheetPdfRef);
    const reqTrashId = extractDriveFileIdServer_(postUnlockReqPdfRef);
    if (sheetTrashId) {
      trashTxPdfFileSafe_(sheetTrashId, postUnlockPdfGroup, auth);
    }
    if (reqTrashId && reqTrashId !== sheetTrashId) {
      trashTxPdfFileSafe_(reqTrashId, postUnlockPdfGroup, auth);
    }
    if (txWriteResult) {
      return buildJsonResponse_(txWriteResult);
    }
    return buildJsonResponse_({ status: 'error', message: 'Unknown action: ' + action });
  } catch (err) {
    if (isServerBusyError_(err)) {
      logSystemEvent_('WARN', logAction, logGroup, logUser, 'บริการหลังบ้านหนาแน่นชั่วคราวใน doPost (แจ้งลูกข่ายลองใหม่)', err);
      return buildJsonResponse_({ status: 'error', ok: false, busy: true, retryable: true, code: 'SERVER_BUSY', message: String(err.message || err) });
    }
    logSystemEvent_('ERROR', logAction, logGroup, logUser, 'เกิดข้อผิดพลาดร้ายแรงใน doPost', err);
    return buildJsonResponse_({ status: 'error', message: String(err) });
  }
}


// ============================================================================
// 🌐 ระบบคลายลิงก์สั้น Google Maps ฝั่งเซิร์ฟเวอร์ (จำกัดโดเมน + สงวนโควตา UrlFetchApp)
// ============================================================================


function isAllowedShortMapHost_(urlStr) {
  const m = String(urlStr || '').trim().match(/^https?:\/\/([^\/:?#]+)/i);
  if (!m) return false;
  const host = m[1].toLowerCase();
  if (host === 'goo.gl' || host === 'maps.app.goo.gl') return true;
  if (/^(?:www\.|maps\.)?google\.[a-z.]{2,6}$/.test(host)) return true;
  return false;
}


function extractCoordsFromUrlServer_(rawStr) {
  if (!rawStr) return null;
  let s = String(rawStr).trim();
  try { s = decodeURIComponent(s); } catch (e) {}


  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/i) ||
            s.match(/[?&](?:q|ll|destination|query|center|daddr)=(-?\d+\.\d+)\s*,\s*\+?(-?\d+\.\d+)/i) ||
            s.match(/@(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/) ||
            s.match(/(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{3,})[\s,;\/|]*(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{3,})/i) ||
            s.match(/(-?\d{1,3}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/);
  if (!m) return null;


  let lat = parseFloat(m[1]);
  let lon = parseFloat(m[2]);
  if (isNaN(lat) || isNaN(lon)) return null;
  if (lat >= 95 && lat <= 108 && lon >= 4 && lon <= 23) {
    const tmp = lat;
    lat = lon;
    lon = tmp;
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
}


function handleResolveShortUrl_(rawUrl, isAuthedStaff) {
  let u = String(rawUrl || '').trim();
  if (!u || u.length > 2048) return { status: 'error', message: 'Invalid URL' };
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;


  const direct = extractCoordsFromUrlServer_(u);
  if (direct) {
    return { status: 'ok', resolvedUrl: u, lat: direct.lat, lon: direct.lon };
  }
  if (!isAllowedShortMapHost_(u)) {
    return { status: 'error', message: 'Unsupported map URL domain' };
  }


  const cache = CacheService.getScriptCache();
  const cacheKey = 'PEA_SHORTURL_' + computeMd5Hex_(u);
  const cached = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }


  if (!isAuthedStaff) {
    const winBucket = Math.floor(Date.now() / (SEC_PUBLIC_SHORTURL_WIN_SEC * 1000));
    const quotaKey = 'PEA_SEC_SURL_' + winBucket;
    const qMap = getSecCountersMap_([quotaKey]);
    if ((qMap[quotaKey] || 0) >= SEC_PUBLIC_SHORTURL_MAX) {
      logSystemEvent_('WARN', 'shortUrlQuotaGuard', 'PUBLIC', 'PUBLIC', 'จำกัดโควตาแปลงลิงก์สั้นสาธารณะชั่วคราวเพื่อสงวนโควตาให้ระบบหลัก', { limit: SEC_PUBLIC_SHORTURL_MAX });
      return {
        status: 'error',
        rateLimited: true,
        message: 'ขณะนี้มีผู้ใช้งานแปลงลิงก์สั้นจำนวนมาก กรุณาแตะเลือกจุดบนแผนที่โดยตรง หรือวางพิกัดตัวเลข Lat, Lon'
      };
    }
    bumpSecCounterWithTs_(quotaKey, SEC_PUBLIC_SHORTURL_WIN_SEC + 30);
  }


  let currentUrl = u;
  let foundCoords = null;
  try {
    for (let hop = 0; hop < 6; hop++) {
      if (!isAllowedShortMapHost_(currentUrl)) break;
      const resp = UrlFetchApp.fetch(currentUrl, {
        method: 'get',
        followRedirects: false,
        muteHttpExceptions: true,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PEASmartGrid/6.9.4)' }
      });
      const headers = resp.getAllHeaders ? resp.getAllHeaders() : resp.getHeaders();
      const loc = headers ? (headers['Location'] || headers['location'] || '') : '';
      if (loc) {
        let nextUrl = String(Array.isArray(loc) ? loc[0] : loc).trim();
        if (nextUrl.indexOf('/') === 0) {
          const originMatch = currentUrl.match(/^(https?:\/\/[^\/]+)/i);
          if (originMatch) nextUrl = originMatch[1] + nextUrl;
        }
        currentUrl = nextUrl;
        foundCoords = extractCoordsFromUrlServer_(currentUrl);
        if (foundCoords) break;
      } else {
        const htmlSnippet = resp.getContentText().substring(0, 35000);
        foundCoords = extractCoordsFromUrlServer_(htmlSnippet);
        break;
      }
    }
  } catch (err) {
    return { status: 'error', resolvedUrl: currentUrl, message: String(err) };
  }


  const out = foundCoords
    ? { status: 'ok', resolvedUrl: currentUrl, lat: foundCoords.lat, lon: foundCoords.lon }
    : { status: 'ok', resolvedUrl: currentUrl };


  try { cache.put(cacheKey, JSON.stringify(out), foundCoords ? CACHE_TTL_SEC : 600); } catch (e) {}
  return out;
}


// ============================================================================
// 🏗️ ระบบจัดมาตรฐานชื่อสาขา (กฟส.) + กั้นข้อมูลไม่ให้รั่วหรือปนข้ามสาขา 100%
// ============================================================================


function cleanGroupParam_(rawStr) {
  if (!rawStr) return '';
  return String(rawStr).split('?')[0].split('&')[0].trim();
}


function normalizePeaGroupNameServer_(rawGrp) {
  let g = String(rawGrp || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ALL__' || g === '__ADMIN_ALL__') {
    return '';
  }
  if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
  g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.');
  g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.');
  g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
  return g.length > 60 ? g.substring(0, 60).trim() : g.trim();
}


function isKnownOrValidSystemGroup_(groupName, nodesMapOpt, usersOpt) {
  const norm = normalizePeaGroupNameServer_(groupName);
  if (!norm) return false;
  if (norm === 'กฟส.บึง') return true;
  const nodes = nodesMapOpt || getGroupNodesMap_();
  if (nodes && nodes[norm]) return true;
  const users = usersOpt || getUsersData_();
  for (let i = 0; i < (users || []).length; i++) {
    if (getUserGroupNameServer_(users[i] && users[i].username, false) === norm) return true;
  }
  return false;
}


function inferRecordOwnerGroup_(rec) {
  if (!rec || typeof rec !== 'object') return 'กฟส.บึง';
  if (rec.ownerGroup && String(rec.ownerGroup).trim()) {
    const og = normalizePeaGroupNameServer_(rec.ownerGroup);
    if (og) return og;
  }
  const ownerGrp = getUserGroupNameServer_(rec.ownerUser, false);
  if (ownerGrp) return ownerGrp;


  const strictCandidates = [rec.techNav && rec.techNav.techName, rec.techReport && rec.techReport.inspector];
  for (let i = 0; i < strictCandidates.length; i++) {
    const g = getUserGroupNameServer_(strictCandidates[i], true);
    if (g) return g;
  }
  return 'กฟส.บึง';
}


function filterTechLocationsForGroup_(techLocationsObj, groupName) {
  if (!techLocationsObj || typeof techLocationsObj !== 'object') return {};
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const filtered = {};


  Object.keys(techLocationsObj).forEach(function(k) {
    if (k === REGISTRY_LOC_KEY) {
      filtered[k] = techLocationsObj[k];
      return;
    }
    const loc = techLocationsObj[k];
    if (!loc || typeof loc !== 'object') return;
    if (k === PRIV_MQTT_GLOBAL_KEY) {
      filtered[PRIV_MQTT_GLOBAL_KEY] = Object.assign({}, loc, { group: '__ALL__', isSystemRegistry: true, isSystemShard: true });
      return;
    }


    if (String(k).indexOf(PM_LOC_PREFIX) === 0) {
      const shardGrp = normalizePeaGroupNameServer_(k.substring(PM_LOC_PREFIX.length)) ||
                       normalizePeaGroupNameServer_(loc.group) ||
                       'กฟส.บึง';
      if (shardGrp === targetGrp) {
        filtered[PM_LOC_PREFIX + targetGrp] = Object.assign({}, loc, { group: targetGrp });
      }
      return;
    }
    if (String(k).indexOf(CALIB_LOC_PREFIX) === 0) {
      const calGrp = normalizePeaGroupNameServer_(k.substring(CALIB_LOC_PREFIX.length)) ||
                     normalizePeaGroupNameServer_(loc.group) ||
                     'กฟส.บึง';
      if (calGrp === targetGrp) {
        filtered[CALIB_LOC_PREFIX + targetGrp] = Object.assign({}, loc, { group: targetGrp });
      }
      return;
    }
    if (String(k).indexOf(JOB_RESET_META_PREFIX) === 0) {
      const rstGrp = normalizePeaGroupNameServer_(k.substring(JOB_RESET_META_PREFIX.length)) ||
                     normalizePeaGroupNameServer_(loc.group) ||
                     'กฟส.บึง';
      if (rstGrp === targetGrp) {
        filtered[JOB_RESET_META_PREFIX + targetGrp] = Object.assign({}, loc, { group: targetGrp });
      }
      return;
    }
    const extraSysPrefixes = [
      DUTY_ROSTER_LOC_PREFIX,
      GRID_SAFETY_LOC_PREFIX,
      KYT_LOC_PREFIX,
      LINE_PATROL_LOC_PREFIX,
      SHIFT_HANDOVER_LOC_PREFIX,
      MAT_CATALOG_LOC_PREFIX,
      BRANCH_PREFS_LOC_PREFIX,
      AUDIT_TRAIL_LOC_PREFIX,
      PRIV_MQTT_LOC_PREFIX
    ];
    for (let pIdx = 0; pIdx < extraSysPrefixes.length; pIdx++) {
      const pfx = extraSysPrefixes[pIdx];
      if (String(k).indexOf(pfx) === 0) {
        const sysGrp = normalizePeaGroupNameServer_(k.substring(pfx.length)) ||
                       normalizePeaGroupNameServer_(loc.group) ||
                       'กฟส.บึง';
        if (sysGrp === targetGrp) {
          filtered[pfx + targetGrp] = Object.assign({}, loc, { group: targetGrp, isSystemRegistry: true, isSystemShard: true });
        }
        return;
      }
    }


    const locGrp = normalizePeaGroupNameServer_(loc.group) ||
                   getUserGroupNameServer_(k, false) ||
                   getUserGroupNameServer_(loc.username, false);
    if (locGrp === targetGrp || (!locGrp && targetGrp === 'กฟส.บึง')) {
      filtered[k] = loc;
    }
  });
  return filtered;
}


function getAllActiveSystemGroups_(optionalJobsArray) {
  if (isWorkerNode_()) {
    const localNodes = getLocalNodeGroupMap_();
    const localSet = {};
    Object.keys(localNodes || {}).forEach(function(g) {
      const ng = normalizePeaGroupNameServer_(g);
      if (ng) localSet[ng] = true;
    });
    if (optionalJobsArray && optionalJobsArray.length > 0) {
      const masterRoutes = getMasterGroupNodesRoutingMap_();
      Object.keys(masterRoutes || {}).forEach(function(mg) {
        const ng = normalizePeaGroupNameServer_(mg);
        if (ng && isGroupHostedOnThisNode_(ng)) localSet[ng] = true;
      });
      optionalJobsArray.forEach(function(j) {
        if (!j || typeof j !== 'object') return;
        if (j.jobType === 'tech_loc') {
          (j.electricEquipmentPins || []).forEach(function(p) {
            const pg = p && p.ownerGroup ? normalizePeaGroupNameServer_(p.ownerGroup) : '';
            if (pg && isGroupHostedOnThisNode_(pg)) localSet[pg] = true;
          });
        } else {
          const g = inferRecordOwnerGroup_(j);
          if (g && isGroupHostedOnThisNode_(g)) localSet[g] = true;
        }
      });
    }
    return Object.keys(localSet);
  }


  const groups = {};
  if (!getRemoteWorkerUrlForGroup_('กฟส.บึง')) groups['กฟส.บึง'] = true;
  const nodesMap = getGroupNodesMap_();
  Object.keys(nodesMap || {}).forEach(function(g) {
    const ng = normalizePeaGroupNameServer_(g);
    if (ng && !getRemoteWorkerUrlForGroup_(ng)) groups[ng] = true;
  });
  (getUsersData_() || []).forEach(function(u) {
    const g = getUserGroupNameServer_(u && u.username, false);
    if (g && !getRemoteWorkerUrlForGroup_(g)) groups[g] = true;
  });
  (optionalJobsArray || []).forEach(function(j) {
    if (!j || typeof j !== 'object') return;
    if (j.jobType === 'tech_loc') {
      (j.electricEquipmentPins || []).forEach(function(p) {
        const pg = p && p.ownerGroup ? normalizePeaGroupNameServer_(p.ownerGroup) : '';
        if (pg && !getRemoteWorkerUrlForGroup_(pg)) groups[pg] = true;
      });
      Object.keys(j.techLocations || {}).forEach(function(tk) {
        if (tk === PRIV_MQTT_GLOBAL_KEY) return;
        const sysPrefixes = [
          PM_LOC_PREFIX, CALIB_LOC_PREFIX, JOB_RESET_META_PREFIX,
          DUTY_ROSTER_LOC_PREFIX, GRID_SAFETY_LOC_PREFIX, KYT_LOC_PREFIX,
          LINE_PATROL_LOC_PREFIX, SHIFT_HANDOVER_LOC_PREFIX, MAT_CATALOG_LOC_PREFIX, BRANCH_PREFS_LOC_PREFIX, AUDIT_TRAIL_LOC_PREFIX, PRIV_MQTT_LOC_PREFIX
        ];
        for (let sp = 0; sp < sysPrefixes.length; sp++) {
          const pfx = sysPrefixes[sp];
          if (String(tk).indexOf(pfx) === 0) {
            const sg = normalizePeaGroupNameServer_(tk.substring(pfx.length));
            if (sg && !getRemoteWorkerUrlForGroup_(sg)) groups[sg] = true;
            break;
          }
        }
      });
    } else {
      const g = inferRecordOwnerGroup_(j);
      if (g && !getRemoteWorkerUrlForGroup_(g)) groups[g] = true;
    }
  });
  return Object.keys(groups);
}


function groupOwnsJobKey_(groupName, rawKey) {
  if (!rawKey || !hasExistingLocalGroupData_(groupName)) return false;
  const st = getStatePool_(groupName);
  if ((st.deletedJobsMap && st.deletedJobsMap[rawKey]) || (st.closedJobsMap && st.closedJobsMap[rawKey])) return true;
  const jobs = getJobsPool_(groupName);
  for (let i = 0; i < jobs.length; i++) {
    if (getRawJobKey_(jobs[i]) === rawKey) return true;
  }
  return false;
}


function hasAnyKeyUnownedLocally_(keysArray, localGroups) {
  if (!Array.isArray(keysArray) || keysArray.length === 0) return false;
  for (let i = 0; i < keysArray.length; i++) {
    const rk = String(keysArray[i] || '').replace(/^[FO]_/, '');
    if (!rk) continue;
    const ownedHere = (localGroups || []).some(function(lg) { return groupOwnsJobKey_(lg, rk); });
    if (!ownedHere) return true;
  }
  return false;
}


function filterDeletedJobsMapForAdminGroup_(rawDelMap, targetGrp, allGroups) {
  if (!rawDelMap || typeof rawDelMap !== 'object') return {};
  const hasExternalWorkers = !isWorkerNode_() && getUniqueRemoteWorkerUrls_().length > 0;
  const out = {};
  Object.keys(rawDelMap).forEach(function(rk) {
    if (groupOwnsJobKey_(targetGrp, rk)) {
      out[rk] = rawDelMap[rk];
      return;
    }
    if (!isWorkerNode_() && !hasExternalWorkers && targetGrp === 'กฟส.บึง' && hasExistingLocalGroupData_('กฟส.บึง')) {
      const ownedElsewhere = (allGroups || []).some(function(g) { return g !== 'กฟส.บึง' && groupOwnsJobKey_(g, rk); });
      if (!ownedElsewhere) out[rk] = rawDelMap[rk];
    }
  });
  return out;
}


function filterClosedJobsMapForAdminGroup_(rawClosedMap, targetGrp, upsertedForGrp) {
  if (!rawClosedMap || typeof rawClosedMap !== 'object') return {};
  const upsertedKeys = {};
  (upsertedForGrp || []).forEach(function(j) {
    const rk = getRawJobKey_(j);
    if (rk) upsertedKeys[rk] = true;
  });
  const out = {};
  Object.keys(rawClosedMap).forEach(function(rk) {
    if (upsertedKeys[rk] || groupOwnsJobKey_(targetGrp, rk)) {
      out[rk] = rawClosedMap[rk];
    }
  });
  return out;
}


function detectAllTargetGroupsForAdminDelta_(deltaPayload) {
  const upserted = Array.isArray(deltaPayload.upsertedJobs) ? deltaPayload.upsertedJobs : [];
  const removed = Array.isArray(deltaPayload.removedJobKeys) ? deltaPayload.removedJobKeys : [];
  const tDelta = deltaPayload.techLocDelta || {};
  const allGroups = getAllActiveSystemGroups_(upserted);
  const targetMap = {};


  upserted.forEach(function(j) { targetMap[inferRecordOwnerGroup_(j)] = true; });
  Object.keys(tDelta.techLocations || {}).forEach(function(k) {
    if (k === REGISTRY_LOC_KEY) return;
    if (k === PRIV_MQTT_GLOBAL_KEY) {
      allGroups.forEach(function(ag) { if (ag) targetMap[ag] = true; });
      if (!isWorkerNode_()) {
        Object.keys(getGroupNodesMap_() || {}).forEach(function(ng) {
          const cleanNg = normalizePeaGroupNameServer_(ng);
          if (cleanNg) targetMap[cleanNg] = true;
        });
      }
      return;
    }
    if (String(k).indexOf(PM_LOC_PREFIX) === 0) {
      const sg = normalizePeaGroupNameServer_(k.substring(PM_LOC_PREFIX.length)) || 'กฟส.บึง';
      targetMap[sg] = true;
      return;
    }
    if (String(k).indexOf(CALIB_LOC_PREFIX) === 0) {
      const cg = normalizePeaGroupNameServer_(k.substring(CALIB_LOC_PREFIX.length)) || 'กฟส.บึง';
      targetMap[cg] = true;
      return;
    }
    if (String(k).indexOf(JOB_RESET_META_PREFIX) === 0) {
      const rg = normalizePeaGroupNameServer_(k.substring(JOB_RESET_META_PREFIX.length)) || 'กฟส.บึง';
      targetMap[rg] = true;
      return;
    }
    const extraAdminPrefixes = [
      DUTY_ROSTER_LOC_PREFIX, GRID_SAFETY_LOC_PREFIX, KYT_LOC_PREFIX,
      LINE_PATROL_LOC_PREFIX, SHIFT_HANDOVER_LOC_PREFIX, MAT_CATALOG_LOC_PREFIX, BRANCH_PREFS_LOC_PREFIX, AUDIT_TRAIL_LOC_PREFIX, PRIV_MQTT_LOC_PREFIX
    ];
    for (let ep = 0; ep < extraAdminPrefixes.length; ep++) {
      const pfx = extraAdminPrefixes[ep];
      if (String(k).indexOf(pfx) === 0) {
        const eg = normalizePeaGroupNameServer_(k.substring(pfx.length)) || 'กฟส.บึง';
        targetMap[eg] = true;
        return;
      }
    }
    const loc = tDelta.techLocations[k];
    const g = (loc && loc.group ? normalizePeaGroupNameServer_(loc.group) : '') || getUserGroupNameServer_(k, false) || 'กฟส.บึง';
    targetMap[g] = true;
  });


  if (!tDelta._keepPins && Array.isArray(tDelta.electricEquipmentPins)) {
    tDelta.electricEquipmentPins.forEach(function(p) {
      if (p) targetMap[normalizePeaGroupNameServer_(p.ownerGroup) || 'กฟส.บึง'] = true;
    });
  }
  if (!tDelta._keepAuditLogs && Array.isArray(tDelta.deletedEquipAuditLogs)) {
    tDelta.deletedEquipAuditLogs.forEach(function(l) {
      if (l) targetMap[normalizePeaGroupNameServer_(l.ownerGroup) || 'กฟส.บึง'] = true;
    });
  }
  if (!tDelta._keepBackups && tDelta.cloudGroupBackups && typeof tDelta.cloudGroupBackups === 'object') {
    Object.keys(tDelta.cloudGroupBackups).forEach(function(bkGrp) {
      const nb = normalizePeaGroupNameServer_(bkGrp);
      if (nb) targetMap[nb] = true;
    });
  }


  const delMapKeys = Object.keys(tDelta.deletedJobsMap || {});
  const closedMapKeys = Object.keys(Object.assign({}, tDelta.closedReports || {}, tDelta.closedJobsMap || {}));
  const hasGlobalRegistryChange = (
    removed.length > 0 ||
    delMapKeys.length > 0 ||
    closedMapKeys.length > 0 ||
    !tDelta._keepPins ||
    !tDelta._keepDelPins ||
    !tDelta._keepAuditLogs ||
    !tDelta._keepBackups
  );


  if (hasGlobalRegistryChange) {
    allGroups.forEach(function(g) { targetMap[g] = true; });
    if (!isWorkerNode_()) {
      const needsRemoteBroadcast = (
        !tDelta._keepDelPins ||
        Boolean(tDelta._explicitReplaceBackups) ||
        hasAnyKeyUnownedLocally_(removed, allGroups) ||
        hasAnyKeyUnownedLocally_(delMapKeys, allGroups) ||
        hasAnyKeyUnownedLocally_(closedMapKeys, allGroups)
      );
      if (needsRemoteBroadcast) {
        const nodesMap = getGroupNodesMap_();
        Object.keys(nodesMap || {}).forEach(function(ng) {
          if (getRemoteWorkerUrlForGroup_(ng)) targetMap[ng] = true;
        });
      }
    }
  }
  const keys = Object.keys(targetMap);
  return keys.length > 0 ? keys : (isWorkerNode_() ? [] : ['กฟส.บึง']);
}


function filterDeltaPayloadForSingleGroup_(deltaPayload, groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const allGroups = getAllActiveSystemGroups_(deltaPayload.upsertedJobs);
  const upserted = (deltaPayload.upsertedJobs || []).filter(function(j) { return inferRecordOwnerGroup_(j) === targetGrp; });
  const removed = (deltaPayload.removedJobKeys || []).filter(function(rk) {
    const rawK = String(rk || '').replace(/^[FO]_/, '');
    return groupOwnsJobKey_(targetGrp, rawK);
  });


  let tDeltaCopy = null;
  if (deltaPayload.techLocDelta) {
    tDeltaCopy = Object.assign({}, deltaPayload.techLocDelta);
    if (tDeltaCopy.techLocations) tDeltaCopy.techLocations = filterTechLocationsForGroup_(tDeltaCopy.techLocations, targetGrp);
    if (tDeltaCopy.deletedJobsMap) {
      tDeltaCopy.deletedJobsMap = filterDeletedJobsMapForAdminGroup_(tDeltaCopy.deletedJobsMap, targetGrp, allGroups);
    }
    if (tDeltaCopy.closedJobsMap) {
      tDeltaCopy.closedJobsMap = filterClosedJobsMapForAdminGroup_(tDeltaCopy.closedJobsMap, targetGrp, upserted);
    }
    if (tDeltaCopy.closedReports) {
      tDeltaCopy.closedReports = filterClosedJobsMapForAdminGroup_(tDeltaCopy.closedReports, targetGrp, upserted);
    }
    if (!tDeltaCopy._keepPins && Array.isArray(tDeltaCopy.electricEquipmentPins)) {
      tDeltaCopy.electricEquipmentPins = tDeltaCopy.electricEquipmentPins.filter(function(p) {
        return p && (normalizePeaGroupNameServer_(p.ownerGroup) || 'กฟส.บึง') === targetGrp;
      });
    }
    if (!tDeltaCopy._keepAuditLogs && Array.isArray(tDeltaCopy.deletedEquipAuditLogs)) {
      tDeltaCopy.deletedEquipAuditLogs = tDeltaCopy.deletedEquipAuditLogs.filter(function(log) {
        return log && (normalizePeaGroupNameServer_(log.ownerGroup) || 'กฟส.บึง') === targetGrp;
      });
    }
    if (!tDeltaCopy._keepBackups && tDeltaCopy.cloudGroupBackups && typeof tDeltaCopy.cloudGroupBackups === 'object') {
      const singleBackup = {};
      Object.keys(tDeltaCopy.cloudGroupBackups).forEach(function(bkGrp) {
        if ((normalizePeaGroupNameServer_(bkGrp) || bkGrp) === targetGrp && tDeltaCopy.cloudGroupBackups[bkGrp]) {
          singleBackup[targetGrp] = tDeltaCopy.cloudGroupBackups[bkGrp];
        }
      });
      tDeltaCopy.cloudGroupBackups = singleBackup;
    }
  }
  return {
    action: 'patchDelta',
    ramOnly: deltaPayload.ramOnly,
    forceSheetWrite: deltaPayload.forceSheetWrite,
    upsertedJobs: upserted,
    removedJobKeys: removed,
    techLocDelta: tDeltaCopy
  };
}


function filterFullJobsArrayForSingleGroup_(jobsArray, groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const allGroups = getAllActiveSystemGroups_(jobsArray);
  const groupRealJobs = [];
  const techLocItems = [];


  (jobsArray || []).forEach(function(j) {
    if (!j || typeof j !== 'object') return;
    if (j.jobType === 'tech_loc' || j.dateTimeSaved === 'TECH_LOC_REGISTRY') {
      techLocItems.push(j);
    } else if (inferRecordOwnerGroup_(j) === targetGrp) {
      groupRealJobs.push(j);
    }
  });


  const filtered = groupRealJobs.slice();
  techLocItems.forEach(function(j) {
    const locCopy = Object.assign({}, j);
    if (locCopy.techLocations) locCopy.techLocations = filterTechLocationsForGroup_(locCopy.techLocations, targetGrp);
    if (locCopy.deletedJobsMap) {
      locCopy.deletedJobsMap = filterDeletedJobsMapForAdminGroup_(locCopy.deletedJobsMap, targetGrp, allGroups);
    }
    if (locCopy.closedJobsMap) {
      locCopy.closedJobsMap = filterClosedJobsMapForAdminGroup_(locCopy.closedJobsMap, targetGrp, groupRealJobs);
    }
    if (locCopy.closedReports) {
      locCopy.closedReports = filterClosedJobsMapForAdminGroup_(locCopy.closedReports, targetGrp, groupRealJobs);
    }
    if (Array.isArray(locCopy.electricEquipmentPins)) {
      locCopy.electricEquipmentPins = locCopy.electricEquipmentPins.filter(function(p) {
        return p && (normalizePeaGroupNameServer_(p.ownerGroup) || 'กฟส.บึง') === targetGrp;
      });
    }
    if (Array.isArray(locCopy.deletedEquipAuditLogs)) {
      locCopy.deletedEquipAuditLogs = locCopy.deletedEquipAuditLogs.filter(function(log) {
        return log && (normalizePeaGroupNameServer_(log.ownerGroup) || 'กฟส.บึง') === targetGrp;
      });
    }
    if (locCopy.cloudGroupBackups && typeof locCopy.cloudGroupBackups === 'object') {
      const grpB = {};
      Object.keys(locCopy.cloudGroupBackups).forEach(function(bkGrp) {
        if ((normalizePeaGroupNameServer_(bkGrp) || bkGrp) === targetGrp && locCopy.cloudGroupBackups[bkGrp]) {
          grpB[targetGrp] = locCopy.cloudGroupBackups[bkGrp];
        }
      });
      locCopy.cloudGroupBackups = grpB;
      locCopy._authoritativeBackups = Boolean(j._authoritativeBackups);
    }
    filtered.push(locCopy);
  });
  return filtered;
}
// ==================== จบพาทที่ 2 / 4 ของไฟล์ Code.gs (v6.9.5) ====================
// ===== เริ่มพาทที่ 3 / 4 ของไฟล์ Code.gs (v6.9.5 — วางต่อจากพาทที่ 2) =====
// ============================================================================
// 🗂️ ระบบจัดการ Spreadsheet แยกสาขา (ปลอดการสร้างชีตทับข้อมูลเดิมเมื่อ Google Sheets ค้างชั่วคราว)
// ============================================================================


const NODE_SHEET_HEADERS_ = [
  'GroupName (ชื่อ กฟส.)',
  'SpreadsheetId (สร้างอัตโนมัติ)',
  'SheetUrl (ลิงก์เปิดไฟล์ชีตของ กฟส.)',
  'CustomWebAppUrl (ลิงก์ /exec แยกถ้ามี)'
];


function flushDirtySheetsSafe_() {
  if (!HAS_DIRTY_SHEET_WRITES_) return;
  try { SpreadsheetApp.flush(); } catch (e) {}
  HAS_DIRTY_SHEET_WRITES_ = false;
}


function computeMd5Hex_(inputStr) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    String(inputStr || ''),
    Utilities.Charset.UTF_8
  );
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    const b = digest[i] < 0 ? digest[i] + 256 : digest[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}


function getGroupCacheKey_(basePrefix, groupName) {
  const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  return basePrefix + '_' + computeMd5Hex_(cleanGrp).substring(0, 16);
}


function getLocalNodeGroupMap_() {
  const cache = CacheService.getScriptCache();
  const cKey = isWorkerNode_() ? 'PEA_V65_LOCAL_NODES' : 'PEA_V65_NODES';
  const cached = cache.get(cKey);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }
  const map = readGroupNodesDirectFromSheet_(getLocalHostSpreadsheet_());
  try { cache.put(cKey, JSON.stringify(map), CACHE_TTL_SEC); } catch (e) {}
  return map;
}


function getGroupNodesMap_() {
  if (!isWorkerNode_()) return getLocalNodeGroupMap_();
  const masterMap = getMasterGroupNodesRoutingMap_();
  const localMap = getLocalNodeGroupMap_();
  const merged = Object.assign({}, masterMap);
  Object.keys(localMap).forEach(function(grp) {
    const loc = localMap[grp];
    const mEntry = masterMap[grp] || {};
    merged[grp] = {
      groupName: grp,
      spreadsheetId: loc.spreadsheetId || mEntry.spreadsheetId || '',
      sheetUrl: loc.sheetUrl || mEntry.sheetUrl || '',
      customWebAppUrl: mEntry.customWebAppUrl || loc.customWebAppUrl || ''
    };
  });
  return merged;
}


function upsertGroupNodeRow_(cleanGrp, nodeObj) {
  const hostSs = getLocalHostSpreadsheet_();
  let nodeSheet = hostSs.getSheetByName(SHEET_GROUP_NODES);
  if (!nodeSheet) {
    nodeSheet = hostSs.insertSheet(SHEET_GROUP_NODES);
    const hdrRange = nodeSheet.getRange(1, 1, 1, 4);
    hdrRange.setNumberFormat('@');
    hdrRange.setValues([NODE_SHEET_HEADERS_]);
  }


  const lastRow = nodeSheet.getLastRow();
  let updatedExisting = false;
  if (lastRow > 1) {
    const rows = nodeSheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      const rowGrp = normalizePeaGroupNameServer_(rows[i][0]) || String(rows[i][0] || '').trim();
      if (rowGrp === cleanGrp) {
        const keepExec = nodeObj.customWebAppUrl || String(rows[i][3] || '').trim();
        nodeObj.customWebAppUrl = keepExec;
        const rRange = nodeSheet.getRange(i + 2, 1, 1, 4);
        rRange.setNumberFormat('@');
        rRange.setValues([[cleanGrp, nodeObj.spreadsheetId, nodeObj.sheetUrl, keepExec]]);
        updatedExisting = true;
        break;
      }
    }
  }


  if (!updatedExisting) {
    const newRowIdx = Math.max(2, lastRow + 1);
    const nRange = nodeSheet.getRange(newRowIdx, 1, 1, 4);
    nRange.setNumberFormat('@');
    nRange.setValues([[cleanGrp, nodeObj.spreadsheetId, nodeObj.sheetUrl, nodeObj.customWebAppUrl || '']]);
  }
  HAS_DIRTY_SHEET_WRITES_ = true;


  const freshMap = readGroupNodesDirectFromSheet_(hostSs);
  freshMap[cleanGrp] = nodeObj;
  const cKey = isWorkerNode_() ? 'PEA_V65_LOCAL_NODES' : 'PEA_V65_NODES';
  try { CacheService.getScriptCache().put(cKey, JSON.stringify(freshMap), CACHE_TTL_SEC); } catch (e) {}
}


function createFreshGroupSpreadsheetFile_(cleanGrp) {
  const newSs = SpreadsheetApp.create('⚡ PEA_SmartGrid_' + cleanGrp);
  OPEN_SS_MEMO_[newSs.getId()] = newSs;
  const defaultSheet = newSs.getSheets()[0];


  const tabNames = [SHEET_JOBS, SHEET_TECH_STATE, SHEET_PINS, SHEET_BACKUPS, SHEET_TX_LOAD];
  tabNames.forEach(function(tName) {
    let sh = newSs.getSheetByName(tName);
    if (!sh) {
      sh = newSs.insertSheet(tName);
      const r = sh.getRange(1, 1, 1, 2);
      r.setNumberFormat('@');
      r.setValues([['Key', 'JSON_Part_1']]);
    }
  });


  if (defaultSheet && tabNames.indexOf(defaultSheet.getName()) === -1 && newSs.getSheets().length > 1) {
    try { newSs.deleteSheet(defaultSheet); } catch (e) {}
  }
  protectPinsSheetTab_(newSs);
  return newSs;
}


function ensureGroupSpreadsheetExists_(groupName, callerHoldsLock) {
  const cleanGrp = normalizePeaGroupNameServer_(groupName);
  if (!cleanGrp) return null;


  const localCachedMap = getLocalNodeGroupMap_();
  if (localCachedMap[cleanGrp] && localCachedMap[cleanGrp].spreadsheetId) {
    return localCachedMap[cleanGrp];
  }


  // นิรภัยกันสร้างชีตผี: ห้ามโหนดปัจจุบันสร้างไฟล์ชีตของสาขาที่ไม่ได้สังกัดโหนดตัวเองเด็ดขาด
  if (!isGroupHostedOnThisNode_(cleanGrp)) {
    if (isWorkerNode_()) reloadWorkerMasterRoutesThrottled_();
    if (!isGroupHostedOnThisNode_(cleanGrp)) {
      logSystemEvent_('WARN', 'blockedGhostSheet', cleanGrp, 'SYSTEM', 'ระงับการสร้างไฟล์ชีตของสาขาที่ไม่ได้ประจำอยู่บนโหนดนี้', '');
      return null;
    }
  }


  const scriptLock = LockService.getScriptLock();
  let gotLockHere = false;
  if (!callerHoldsLock && !scriptLock.hasLock()) {
    gotLockHere = scriptLock.tryLock(SCRIPT_LOCK_WAIT_MS);
    if (!gotLockHere) {
      throw createServerBusyError_('คิวตรวจสอบไฟล์ฐานข้อมูลสาขา ' + cleanGrp + ' หนาแน่นชั่วคราว');
    }
  }


  try {
    const hostSs = getLocalHostSpreadsheet_();
    const directMap = readGroupNodesDirectFromSheet_(hostSs);
    if (directMap[cleanGrp] && directMap[cleanGrp].spreadsheetId) {
      const cKey = isWorkerNode_() ? 'PEA_V65_LOCAL_NODES' : 'PEA_V65_NODES';
      try { CacheService.getScriptCache().put(cKey, JSON.stringify(directMap), CACHE_TTL_SEC); } catch (e) {}
      return directMap[cleanGrp];
    }


    const newSs = createFreshGroupSpreadsheetFile_(cleanGrp);
    if (!isWorkerNode_()) {
      migrateGroupDataFromMasterSheet_(cleanGrp, newSs);
    }
    const prevExec = (directMap[cleanGrp] && directMap[cleanGrp].customWebAppUrl) || '';
    const newNode = { groupName: cleanGrp, spreadsheetId: newSs.getId(), sheetUrl: newSs.getUrl(), customWebAppUrl: prevExec };
    upsertGroupNodeRow_(cleanGrp, newNode);
    if (gotLockHere) flushDirtySheetsSafe_();
    return newNode;
  } catch (err) {
    logSystemEvent_('ERROR', 'ensureGroupSheetError', cleanGrp, 'SYSTEM', 'เตรียมไฟล์ฐานข้อมูลสาขาไม่สำเร็จ (ระงับการถอยไปเขียนทับชีตหลัก)', err);
    throw createServerBusyError_('เตรียมไฟล์ฐานข้อมูลสาขา ' + cleanGrp + ' ไม่สำเร็จชั่วคราว', err);
  } finally {
    if (gotLockHere) {
      try { scriptLock.releaseLock(); } catch (e) {}
    }
  }
}


function rebuildDeletedGroupSpreadsheet_(cleanGrp, brokenSheetId) {
  const rebuildLock = LockService.getScriptLock();
  const alreadyHeld = rebuildLock.hasLock();
  const gotLock = alreadyHeld ? false : rebuildLock.tryLock(15000);
  if (!alreadyHeld && !gotLock) {
    throw createServerBusyError_('คิวกู้คืนไฟล์ฐานข้อมูลสาขา ' + cleanGrp + ' หนาแน่น');
  }
  try {
    delete OPEN_SS_MEMO_[brokenSheetId];
    const directMap = readGroupNodesDirectFromSheet_(getLocalHostSpreadsheet_());
    if (directMap[cleanGrp] && directMap[cleanGrp].spreadsheetId && directMap[cleanGrp].spreadsheetId !== brokenSheetId) {
      const updatedSs = SpreadsheetApp.openById(directMap[cleanGrp].spreadsheetId);
      OPEN_SS_MEMO_[directMap[cleanGrp].spreadsheetId] = updatedSs;
      return updatedSs;
    }


    // ยืนยันซ้ำภายใต้ Lock อีกครั้งว่าไฟล์เดิมถูกลบหรืออยู่ในถังขยะจริงเท่านั้น
    if (!isSpreadsheetConfirmedDeletedOrTrashed_(brokenSheetId, new Error('not found'))) {
      const retryExisting = SpreadsheetApp.openById(brokenSheetId);
      OPEN_SS_MEMO_[brokenSheetId] = retryExisting;
      return retryExisting;
    }


    const newSs = createFreshGroupSpreadsheetFile_(cleanGrp);
    const prevExec = (directMap[cleanGrp] && directMap[cleanGrp].customWebAppUrl) || '';
    upsertGroupNodeRow_(cleanGrp, { groupName: cleanGrp, spreadsheetId: newSs.getId(), sheetUrl: newSs.getUrl(), customWebAppUrl: prevExec });
    if (!alreadyHeld) flushDirtySheetsSafe_();
    logSystemEvent_('WARN', 'rebuildDeletedBranchSheet', cleanGrp, 'SYSTEM', 'ตรวจพบไฟล์ชีตสาขาเดิมถูกลบใน Google Drive ระบบสร้างไฟล์ใหม่ทดแทนพร้อมบันทึกประวัติรหัสเดิมไว้ตรวจสอบ', {
      oldSpreadsheetId: brokenSheetId,
      newSpreadsheetId: newSs.getId()
    });
    return newSs;
  } catch (err) {
    logSystemEvent_('ERROR', 'rebuildBranchSheetAborted', cleanGrp, 'SYSTEM', 'ระงับการสลับไฟล์ชีตสาขาเพื่อป้องกันข้อมูลปนข้ามชีต', err);
    throw createServerBusyError_('ไม่สามารถเปิดหรือกู้คืนไฟล์ชีตสาขา ' + cleanGrp + ' ได้ชั่วคราว', err);
  } finally {
    if (gotLock && !alreadyHeld) {
      try { rebuildLock.releaseLock(); } catch (e) {}
    }
  }
}


function syncAllUserGroupsToSheets_(usersArray, extraGroupsOpt) {
  if (isWorkerNode_()) return;
  const masterDirect = readGroupNodesDirectFromMaster_();
  const groups = { 'กฟส.บึง': true };
  (usersArray || []).forEach(function(u) {
    const g = getUserGroupNameServer_(u && u.username, false);
    if (g) groups[g] = true;
  });
  (Array.isArray(extraGroupsOpt) ? extraGroupsOpt : []).forEach(function(rawG) {
    const cg = normalizePeaGroupNameServer_(rawG);
    if (cg) groups[cg] = true;
  });
  Object.keys(groups).forEach(function(gName) {
    if (masterDirect[gName] && masterDirect[gName].customWebAppUrl) return;
    ensureGroupSpreadsheetExists_(gName, true);
  });
}


function openGroupSpreadsheet_(groupName) {
  const cleanGrp = normalizePeaGroupNameServer_(groupName);
  if (!cleanGrp) return getLocalHostSpreadsheet_();


  const node = ensureGroupSpreadsheetExists_(cleanGrp, false);
  if (!node || !node.spreadsheetId) {
    throw createServerBusyError_('สาขา ' + cleanGrp + ' ไม่ได้ประจำอยู่บนโหนดนี้');
  }


  if (OPEN_SS_MEMO_[node.spreadsheetId]) return OPEN_SS_MEMO_[node.spreadsheetId];


  try {
    const opened = SpreadsheetApp.openById(node.spreadsheetId);
    OPEN_SS_MEMO_[node.spreadsheetId] = opened;
    return opened;
  } catch (openErr1) {
    // 1) กรณีบริการ Google Sheets ช้าหรือโควตาเต็มชั่วคราว ให้รอสั้นๆ แล้วลองเปิดไฟล์เดิมซ้ำ (ห้ามสร้างชีตใหม่ทับเด็ดขาด)
    if (isTransientGoogleServiceError_(openErr1)) {
      try {
        Utilities.sleep(350);
        const openedRetry = SpreadsheetApp.openById(node.spreadsheetId);
        OPEN_SS_MEMO_[node.spreadsheetId] = openedRetry;
        return openedRetry;
      } catch (openErr2) {
        logSystemEvent_('WARN', 'openBranchSheetBusy', cleanGrp, 'SYSTEM', 'Google Sheets ตอบสนองช้าชั่วคราว ระบบล็อกไฟล์เดิมไว้ไม่ให้ถูกเขียนทับ', openErr2);
        throw createServerBusyError_('ฐานข้อมูลสาขา ' + cleanGrp + ' หนาแน่นชั่วคราว กรุณาลองใหม่', openErr2);
      }
    }


    // 2) ลองอ่านตาราง GroupNodes สดจากชีต เผื่อแอดมินเพิ่งอัปเดต SpreadsheetId ใหม่แต่แคชยังไม่หมดอายุ
    try {
      const freshDirectMap = readGroupNodesDirectFromSheet_(getLocalHostSpreadsheet_());
      const freshEntry = freshDirectMap && freshDirectMap[cleanGrp];
      if (freshEntry && freshEntry.spreadsheetId && freshEntry.spreadsheetId !== node.spreadsheetId) {
        const cKey = isWorkerNode_() ? 'PEA_V65_LOCAL_NODES' : 'PEA_V65_NODES';
        try { CacheService.getScriptCache().put(cKey, JSON.stringify(freshDirectMap), CACHE_TTL_SEC); } catch (e) {}
        const reopenedFresh = SpreadsheetApp.openById(freshEntry.spreadsheetId);
        OPEN_SS_MEMO_[freshEntry.spreadsheetId] = reopenedFresh;
        return reopenedFresh;
      }
    } catch (ignoreMapErr) {}


    // 3) สร้างไฟล์ชีตใหม่เฉพาะเมื่อตรวจยืนยันผ่าน DriveApp ได้ชัดเจนว่าไฟล์เดิมถูกลบหรืออยู่ในถังขยะจริงเท่านั้น
    if (isSpreadsheetConfirmedDeletedOrTrashed_(node.spreadsheetId, openErr1)) {
      return rebuildDeletedGroupSpreadsheet_(cleanGrp, node.spreadsheetId);
    }


    logSystemEvent_('ERROR', 'openBranchSheetProtected', cleanGrp, 'SYSTEM', 'เปิดไฟล์ชีตสาขาไม่สำเร็จ (ไฟล์ไม่ได้ถูกลบ ระบบป้องกันไม่ให้สร้างชีตว่างทับ GroupNodes)', {
      spreadsheetId: node.spreadsheetId,
      error: String((openErr1 && openErr1.message) || openErr1)
    });
    throw createServerBusyError_('ไม่สามารถเปิดไฟล์ฐานข้อมูลสาขา ' + cleanGrp + ' ได้ชั่วคราว', openErr1);
  }
}


// ============================================================================
// ⚡ ระบบ 5-Pool RAM-First Fast-Path & ประกอบใบงานรายสาขา/ส่วนกลาง (Zero-Collision)
// ============================================================================


function hasNewerRegistryEntries_(oldMap, newMap) {
  if (!newMap || typeof newMap !== 'object') return false;
  const nKeys = Object.keys(newMap);
  if (nKeys.length === 0) return false;
  for (let i = 0; i < nKeys.length; i++) {
    const k = nKeys[i], nVal = newMap[k];
    if (!nVal) continue;
    if (!oldMap || oldMap[k] === undefined) return true;
    const oVal = oldMap[k];
    const oMs = (oVal && typeof oVal === 'object') ? parseTimestampMs_(oVal.updatedAt) : parseTimestampMs_(oVal);
    const nMs = (nVal && typeof nVal === 'object') ? parseTimestampMs_(nVal.updatedAt) : parseTimestampMs_(nVal);
    if (nMs > 0 && oMs > 0) {
      if (nMs > oMs) return true;
    } else if (JSON.stringify(oVal) !== JSON.stringify(nVal) && oMs === 0) {
      return true;
    }
  }
  return false;
}


function hasNewerPmSchedule_(oldLocs, newLocs, groupName) {
  if (!newLocs || typeof newLocs !== 'object') return false;
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const pmKeys = Object.keys(newLocs).filter(function(k) { return String(k).indexOf(PM_LOC_PREFIX) === 0; });
  for (let i = 0; i < pmKeys.length; i++) {
    const keyGrp = normalizePeaGroupNameServer_(pmKeys[i].substring(PM_LOC_PREFIX.length)) || 'กฟส.บึง';
    if (keyGrp !== targetGrp) continue;
    const incPm = newLocs[pmKeys[i]];
    const curPm = (oldLocs && oldLocs[PM_LOC_PREFIX + targetGrp]) || null;
    if (!incPm || typeof incPm !== 'object') continue;
    if (!curPm) return true;
    const incMs = parseTimestampMs_(incPm.updatedAt), curMs = parseTimestampMs_(curPm.updatedAt);
    if (incMs > curMs) return true;
    if (incPm.pmPlansMap && typeof incPm.pmPlansMap === 'object') {
      const curMap = curPm.pmPlansMap || {}, pIds = Object.keys(incPm.pmPlansMap);
      for (let j = 0; j < pIds.length; j++) {
        const pid = pIds[j], inP = incPm.pmPlansMap[pid], exP = curMap[pid];
        if (!inP || typeof inP !== 'object') continue;
        if (!exP) return true;
        const inPMs = parseTimestampMs_(inP.updatedAt), exPMs = parseTimestampMs_(exP.updatedAt);
        if (inPMs > exPMs || (inPMs === exPMs && Boolean(inP.pmDeleted) && !Boolean(exP.pmDeleted))) return true;
      }
    }
    if (Array.isArray(incPm.plans) && incMs === curMs && JSON.stringify(incPm.plans) !== JSON.stringify(curPm.plans || [])) return true;
  }


  const calKeys = Object.keys(newLocs).filter(function(k) { return String(k).indexOf(CALIB_LOC_PREFIX) === 0; });
  for (let c = 0; c < calKeys.length; c++) {
    const calGrp = normalizePeaGroupNameServer_(calKeys[c].substring(CALIB_LOC_PREFIX.length)) || 'กฟส.บึง';
    if (calGrp !== targetGrp) continue;
    const incCal = newLocs[calKeys[c]];
    const curCal = (oldLocs && oldLocs[CALIB_LOC_PREFIX + targetGrp]) || null;
    if (!incCal || typeof incCal !== 'object') continue;
    if (!curCal) return true;
    const incCMs = parseTimestampMs_(incCal.updatedAt || incCal.lastSeenAt);
    const curCMs = parseTimestampMs_(curCal.updatedAt || curCal.lastSeenAt);
    if (incCMs > curCMs || (incCMs === curCMs && JSON.stringify(incCal) !== JSON.stringify(curCal))) return true;
  }


  const rstKeys = Object.keys(newLocs).filter(function(k) { return String(k).indexOf(JOB_RESET_META_PREFIX) === 0; });
  for (let r = 0; r < rstKeys.length; r++) {
    const rstGrp = normalizePeaGroupNameServer_(rstKeys[r].substring(JOB_RESET_META_PREFIX.length)) || 'กฟส.บึง';
    if (rstGrp !== targetGrp) continue;
    const incR = newLocs[rstKeys[r]];
    const curR = (oldLocs && oldLocs[JOB_RESET_META_PREFIX + targetGrp]) || null;
    if (!incR || typeof incR !== 'object') continue;
    if (!curR) return true;
    if (Number(incR.lastResetAtMs || 0) > Number(curR.lastResetAtMs || 0) ||
        getEffectiveResetCutoffForType_(incR, false) > getEffectiveResetCutoffForType_(curR, false) ||
        getEffectiveResetCutoffForType_(incR, true) > getEffectiveResetCutoffForType_(curR, true)) {
      return true;
    }
  }


  if (newLocs[PRIV_MQTT_GLOBAL_KEY] && typeof newLocs[PRIV_MQTT_GLOBAL_KEY] === 'object') {
    const incGlob = newLocs[PRIV_MQTT_GLOBAL_KEY];
    const curGlob = (oldLocs && oldLocs[PRIV_MQTT_GLOBAL_KEY]) || null;
    if (!curGlob) return true;
    const incGMs = parseTimestampMs_(incGlob.updatedAt || incGlob.lastSeenAt);
    const curGMs = parseTimestampMs_(curGlob.updatedAt || curGlob.lastSeenAt);
    if (incGMs > curGMs || String(incGlob.recordsJson || '') !== String(curGlob.recordsJson || '')) return true;
  }

  const jsonShardPrefixes = [
    DUTY_ROSTER_LOC_PREFIX,
    GRID_SAFETY_LOC_PREFIX,
    KYT_LOC_PREFIX,
    LINE_PATROL_LOC_PREFIX,
    SHIFT_HANDOVER_LOC_PREFIX,
    MAT_CATALOG_LOC_PREFIX,
    BRANCH_PREFS_LOC_PREFIX,
    AUDIT_TRAIL_LOC_PREFIX,
    PRIV_MQTT_LOC_PREFIX
  ];
  const allNewKeys = Object.keys(newLocs);
  for (let s = 0; s < allNewKeys.length; s++) {
    const sk = String(allNewKeys[s]);
    if (sk === PRIV_MQTT_GLOBAL_KEY) continue;
    for (let p = 0; p < jsonShardPrefixes.length; p++) {
      const pfx = jsonShardPrefixes[p];
      if (sk.indexOf(pfx) === 0) {
        const sGrp = normalizePeaGroupNameServer_(sk.substring(pfx.length)) || 'กฟส.บึง';
        if (sGrp !== targetGrp) break;
        const incS = newLocs[sk];
        const curS = (oldLocs && oldLocs[pfx + targetGrp]) || null;
        if (!incS || typeof incS !== 'object') break;
        if (!curS) return true;
        const incSMs = parseTimestampMs_(incS.updatedAt || incS.lastSeenAt);
        const curSMs = parseTimestampMs_(curS.updatedAt || curS.lastSeenAt);
        const incJson = String(incS.recordsJson || incS.payloadJson || (incS.customItems ? JSON.stringify(incS.customItems) : ''));
        const curJson = String(curS.recordsJson || curS.payloadJson || (curS.customItems ? JSON.stringify(curS.customItems) : ''));
        if (incSMs > curSMs || incJson !== curJson) return true;
        break;
      }
    }
  }
  return false;
}


function isPureRamStateDelta_(payload, groupName) {
  if (payload.forceSheetWrite) return false;
  const upserted = Array.isArray(payload.upsertedJobs) ? payload.upsertedJobs : [];
  const removed = Array.isArray(payload.removedJobKeys) ? payload.removedJobKeys : [];
  const tDelta = payload.techLocDelta;
  if (upserted.length > 0 || !tDelta) return false;
  if (!tDelta._keepPins || !tDelta._keepDelPins || !tDelta._keepAuditLogs || !tDelta._keepBackups) return false;


  const currentState = getStatePool_(groupName);
  if (removed.length > 0) {
    const curDel = currentState.deletedJobsMap || {};
    for (let i = 0; i < removed.length; i++) {
      const rawK = String(removed[i] || '').replace(/^[FO]_/, '');
      if (rawK && !curDel[rawK]) return false;
    }
  }
  if (Date.now() - Number(currentState.lastSheetWriteMs || 0) >= STATE_SHEET_SYNC_INTERVAL_MS) return false;
  if (hasNewerPmSchedule_(currentState.techLocations, tDelta.techLocations, groupName)) return false;


  const oldCancelReg = (currentState.techLocations && currentState.techLocations[REGISTRY_LOC_KEY]) || {};
  const newCancelReg = (tDelta.techLocations && tDelta.techLocations[REGISTRY_LOC_KEY]) || {};
  if (hasNewerRegistryEntries_(oldCancelReg.equipCancelMap, newCancelReg.equipCancelMap)) return false;
  if (hasNewerRegistryEntries_(oldCancelReg.jobCancelMap, newCancelReg.jobCancelMap)) return false;
  if (hasNewerRegistryEntries_(currentState.closedJobsMap, tDelta.closedJobsMap || tDelta.closedReports)) return false;
  if (hasNewerRegistryEntries_(currentState.deletedJobsMap, tDelta.deletedJobsMap)) return false;
  return true;
}


function updateStatePoolInRamOnly_(groupName, techLocDelta) {
  const currentState = getStatePool_(groupName);
  const mergedState = mergeStateObjects_(currentState, techLocDelta, null, groupName, null);
  mergedState.lastSheetWriteMs = Number(currentState.lastSheetWriteMs || Date.now());
  saveStatePool_(groupName, mergedState, false, true);
  return mergedState;
}


function stripMeterFormStateForPolling_(job) {
  if (!job || !job.meterFormState) return job;
  const lite = Object.assign({}, job);
  delete lite.meterFormState;
  return lite;
}


function assembleFullJobsForGroup_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const stateObj = getStatePool_(targetGrp), jobsList = getJobsPool_(targetGrp);
  const pinsObj = getPinsPool_(targetGrp), backupsMap = getBackupsPool_(targetGrp);
  const deletedJobsMap = stateObj.deletedJobsMap || {};
  const activeJobs = jobsList.filter(function(j) {
    const rk = getRawJobKey_(j);
    return j && typeof j === 'object' && !(rk && deletedJobsMap[rk] && !isJobNewerThanDelete_(j, deletedJobsMap[rk]));
  }).map(stripMeterFormStateForPolling_);
  return activeJobs.concat([{
    jobType: 'tech_loc',
    dateTimeSaved: 'TECH_LOC_REGISTRY',
    techLocations: stateObj.techLocations || {},
    closedJobsMap: stateObj.closedJobsMap || {},
    closedReports: stateObj.closedJobsMap || {},
    deletedJobsMap: deletedJobsMap,
    electricEquipmentPins: Array.isArray(pinsObj.electricEquipmentPins) ? pinsObj.electricEquipmentPins : [],
    deletedElectricEquipmentMap: pinsObj.deletedElectricEquipmentMap || {},
    deletedEquipAuditLogs: Array.isArray(pinsObj.deletedEquipAuditLogs) ? pinsObj.deletedEquipAuditLogs : [],
    clearedAuditLogsTimestamp: Number(pinsObj.clearedAuditLogsTimestamp || 0),
    cloudGroupBackups: backupsMap || {},
    updatedAt: stateObj.updatedAt || new Date().toISOString()
  }]);
}


var LAST_ADMIN_WORKER_PARTIAL_FAIL_ = false;


function assembleAllGroupsJobsForAdmin_(nodesMap, rawUsers, remoteAuthOpt) {
  LAST_ADMIN_WORKER_PARTIAL_FAIL_ = false;
  const localGroups = getAllActiveSystemGroups_([]);
  const allJobsMap = new Map();
  let mergedState = { techLocations: {}, closedJobsMap: {}, deletedJobsMap: {} };
  let mergedPins = { electricEquipmentPins: [], deletedElectricEquipmentMap: {}, deletedEquipAuditLogs: [], clearedAuditLogsTimestamp: 0 };
  let mergedBackups = {};


  localGroups.forEach(function(grp) {
    if (!hasExistingLocalGroupData_(grp)) return;
    const grpState = getStatePool_(grp), grpJobs = getJobsPool_(grp) || [];
    const grpDel = grpState.deletedJobsMap || {}, grpReopen = collectReopenedJobsMap_(grpJobs, null);
    const grpActiveKeys = {};
    grpJobs.forEach(function(j) {
      const uKey = getJobUniqueKey_(j), rk = getRawJobKey_(j);
      if (uKey && !(rk && grpDel[rk] && !isJobNewerThanDelete_(j, grpDel[rk]))) {
        if (rk) grpActiveKeys[rk] = true;
        const cleanCopy = stripMeterFormStateForPolling_(Object.assign({}, j, { ownerGroup: inferRecordOwnerGroup_(j) || grp }));
        allJobsMap.set(grp + '::' + uKey, cleanCopy);
      }
    });
    mergedState = mergeStateObjects_(mergedState, grpState, grpReopen, '', grpActiveKeys);
    mergedPins = mergePinsObjects_(mergedPins, getPinsPool_(grp));
    mergedBackups = mergeBackupsObjects_(mergedBackups, getBackupsPool_(grp), false);
  });


  // ดึงข้อมูลจากโหนดลูกทุกบัญชีพร้อมกันแบบขนาน (Parallel fetchAll) เมื่อแอดมินเปิดมุมมองรวมทุกสาขา (ALL)
  if (!isWorkerNode_() && remoteAuthOpt && remoteAuthOpt.authUser && remoteAuthOpt.authToken) {
    const workerUrls = getUniqueRemoteWorkerUrls_(nodesMap);
    if (workerUrls.length > 0) {
      try {
        const qs = '_hop=1&authUser=' + encodeURIComponent(remoteAuthOpt.authUser) +
                   '&authToken=' + encodeURIComponent(remoteAuthOpt.authToken);
        const reqs = workerUrls.map(function(u) {
          const sep = u.indexOf('?') !== -1 ? '&' : '?';
          return { url: u + sep + qs, method: 'get', muteHttpExceptions: true, followRedirects: true };
        });
        const resps = UrlFetchApp.fetchAll(reqs);
        resps.forEach(function(resp) {
          if (!resp || resp.getResponseCode() !== 200) { LAST_ADMIN_WORKER_PARTIAL_FAIL_ = true; return; }
          const txt = String(resp.getContentText() || '').trim();
          if (!txt || txt.charAt(0) === '<') { LAST_ADMIN_WORKER_PARTIAL_FAIL_ = true; return; }
          let wData = null;
          try { wData = JSON.parse(txt); } catch (parseErr) { LAST_ADMIN_WORKER_PARTIAL_FAIL_ = true; return; }
          if (!wData || wData.status !== 'ok' || !Array.isArray(wData.jobs)) { LAST_ADMIN_WORKER_PARTIAL_FAIL_ = true; return; }
          const wRealJobs = [];
          let wTechLoc = null;
          wData.jobs.forEach(function(item) {
            if (!item || typeof item !== 'object') return;
            if (item.jobType === 'tech_loc' || item.dateTimeSaved === 'TECH_LOC_REGISTRY') {
              wTechLoc = item;
            } else {
              wRealJobs.push(item);
            }
          });
          const wDel = (wTechLoc && wTechLoc.deletedJobsMap) || {};
          const wReopen = collectReopenedJobsMap_(wRealJobs, null);
          const wActiveKeys = {};
          wRealJobs.forEach(function(wj) {
            const uk = getJobUniqueKey_(wj), rk = getRawJobKey_(wj);
            const wGrp = inferRecordOwnerGroup_(wj);
            if (uk && !(rk && wDel[rk] && !isJobNewerThanDelete_(wj, wDel[rk]))) {
              if (rk) wActiveKeys[rk] = true;
              allJobsMap.set(wGrp + '::' + uk, stripMeterFormStateForPolling_(Object.assign({}, wj, { ownerGroup: wGrp })));
            }
          });
          if (wTechLoc) {
            mergedState = mergeStateObjects_(mergedState, wTechLoc, wReopen, '', wActiveKeys);
            mergedPins = mergePinsObjects_(mergedPins, wTechLoc);
            mergedBackups = mergeBackupsObjects_(mergedBackups, wTechLoc.cloudGroupBackups || {}, false);
          }
        });
      } catch (wErr) {
        LAST_ADMIN_WORKER_PARTIAL_FAIL_ = true;
        logSystemEvent_('WARN', 'adminFetchAllWorkers', 'ALL', remoteAuthOpt.authUser, 'ดึงข้อมูลรวมจากบางโหนดย่อยไม่สำเร็จ', wErr);
      }
    }
  }


  const globalDel = mergedState.deletedJobsMap || {};
  const finalJobs = [];
  allJobsMap.forEach(function(jobObj) {
    const rk = getRawJobKey_(jobObj);
    if (rk && globalDel[rk] && !isJobNewerThanDelete_(jobObj, globalDel[rk])) return;
    finalJobs.push(jobObj);
  });


  finalJobs.push({
    jobType: 'tech_loc',
    dateTimeSaved: 'TECH_LOC_REGISTRY',
    techLocations: mergedState.techLocations || {},
    closedJobsMap: mergedState.closedJobsMap || {},
    closedReports: mergedState.closedJobsMap || {},
    deletedJobsMap: globalDel,
    electricEquipmentPins: mergedPins.electricEquipmentPins || [],
    deletedElectricEquipmentMap: mergedPins.deletedElectricEquipmentMap || {},
    deletedEquipAuditLogs: mergedPins.deletedEquipAuditLogs || [],
    clearedAuditLogsTimestamp: Number(mergedPins.clearedAuditLogsTimestamp || 0),
    cloudGroupBackups: mergedBackups,
    updatedAt: new Date().toISOString()
  });
  return finalJobs;
}


// ============================================================================
// 🗄️ ระบบฐานข้อมูล Pool 1-4 แยกตาม กฟส. (เพดาน 500 ใบ + สงวนงานค้างรอแก้ไข 100%)
// ============================================================================


function parseJobSortTimeMs_(job) {
  if (!job || typeof job !== 'object') return 0;
  if (job.jobType === 'fault') {
    return parseAnyRecordDateMs_(job.timestamp) || Number(job.createdAtMs || 0) || 0;
  }
  if (job.createdAtMs && Number(job.createdAtMs) > 0) return Number(job.createdAtMs);
  if (!job.dateTimeSaved) return 0;
  return parseAnyRecordDateMs_(job.dateTimeSaved);
}


const MAX_JOB_RETENTION_DAYS = 365;


function capSingleTypeWithPendingLock_(itemsList, closedJobsMapOpt) {
  const pending = [];
  const completed = [];
  for (let i = 0; i < itemsList.length; i++) {
    const it = itemsList[i];
    if (isJobCompletedServer_(it, closedJobsMapOpt)) completed.push(it);
    else pending.push(it);
  }
  const byNewest = function(a, b) { return parseJobSortTimeMs_(b) - parseJobSortTimeMs_(a); };
  pending.sort(byNewest);
  completed.sort(byNewest);


  // เก็บงานที่ยังไม่เสร็จสิ้นไว้ครบทุกใบเสมอ แล้วเติมงานที่เสร็จแล้วตามโควตาที่เหลือจนครบ 500 ใบ
  const remainSlots = Math.max(0, MAX_JOBS_PER_TYPE - pending.length);
  const combined = pending.concat(completed.slice(0, remainSlots));
  combined.sort(byNewest);
  return combined;
}


function sortAndCapJobsList_(jobsArray, closedJobsMapOpt) {
  const fltMap = new Map(), outMap = new Map();
  const cutoffMs = Date.now() - (MAX_JOB_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  (jobsArray || []).forEach(function(j) {
    if (!j || typeof j !== 'object' || j.jobType === 'tech_loc' || j.dateTimeSaved === 'TECH_LOC_REGISTRY') return;
    const isDone = isJobCompletedServer_(j, closedJobsMapOpt);
    const jobMs = parseJobSortTimeMs_(j);
    // ลบอัตโนมัติเมื่อเกิน 1 ปีเฉพาะงานไฟดับที่แก้ไขเสร็จสิ้นแล้วเท่านั้น (งานค้างห้ามลบเด็ดขาด)
    if (isDone && j.jobType !== 'fault' && jobMs > 0 && jobMs < cutoffMs) return;
    const uk = getJobUniqueKey_(j);
    if (!uk) return;
    if (j.jobType === 'fault') fltMap.set(uk, j);
    else outMap.set(uk, j);
  });


  const cappedOut = capSingleTypeWithPendingLock_(Array.from(outMap.values()), closedJobsMapOpt);
  const cappedFlt = capSingleTypeWithPendingLock_(Array.from(fltMap.values()), closedJobsMapOpt);
  return cappedOut.concat(cappedFlt);
}


// Pool 1: JOBS
function getJobsPool_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const cacheKey = getGroupCacheKey_('PEA_V65_JOBS', targetGrp);
  const cached = getLargeCache_(cacheKey);
  if (cached && Array.isArray(cached)) return cached;


  const ss = openGroupSpreadsheet_(targetGrp);
  if (!isWorkerNode_() && ss.getId() !== getMasterSpreadsheet_().getId() && isSheetTabEmpty_(ss, SHEET_TECH_STATE) && isSheetTabEmpty_(ss, SHEET_JOBS)) {
    migrateGroupDataFromMasterSheet_(targetGrp, ss);
  }


  const records = readKeyedSheetRecords_(ss, SHEET_JOBS, true);
  const realJobs = [];
  for (let i = 0; i < records.length; i++) {
    const item = records[i].data;
    if (item && typeof item === 'object' && item.jobType !== 'tech_loc' && item.dateTimeSaved !== 'TECH_LOC_REGISTRY') {
      realJobs.push(item);
    }
  }
  const stObj = getStatePool_(targetGrp);
  const capped = sortAndCapJobsList_(realJobs, stObj ? stObj.closedJobsMap : null);
  putLargeCache_(cacheKey, capped);
  return capped;
}


function saveJobsPool_(groupName, jobsArray, writeToSheet, closedJobsMapOpt) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  let effClosedMap = closedJobsMapOpt;
  if (!effClosedMap) {
    const stObj = getStatePool_(targetGrp);
    if (stObj && stObj.closedJobsMap) effClosedMap = stObj.closedJobsMap;
  }
  const cappedJobs = sortAndCapJobsList_(jobsArray, effClosedMap);
  const cacheKey = getGroupCacheKey_('PEA_V65_JOBS', targetGrp);
  if (writeToSheet) {
    const ss = openGroupSpreadsheet_(targetGrp);
    const records = [];
    cappedJobs.forEach(function(job) {
      const key = getRawJobKey_(job);
      if (key) records.push({ key: key, data: job });
    });
    writeKeyedSheetRecords_(ss, SHEET_JOBS, records);
  }
  putLargeCache_(cacheKey, cappedJobs);
  bumpGroupDataEtag_(targetGrp);
  invalidatePublicOutageCache_(targetGrp);
}


// Pool 2: STATE
function getStatePool_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const cacheKey = getGroupCacheKey_('PEA_V65_STATE', targetGrp);
  const cached = getLargeCache_(cacheKey);
  if (cached && typeof cached === 'object') return cached;


  const ss = openGroupSpreadsheet_(targetGrp);
  if (!isWorkerNode_() && ss.getId() !== getMasterSpreadsheet_().getId() && isSheetTabEmpty_(ss, SHEET_TECH_STATE) && isSheetTabEmpty_(ss, SHEET_JOBS)) {
    migrateGroupDataFromMasterSheet_(targetGrp, ss);
  }
  const records = readKeyedSheetRecords_(ss, SHEET_TECH_STATE, true);
  const data = (records.length > 0 && records[0].data) ? records[0].data : {
    migratedFromMaster: true,
    techLocations: {},
    closedJobsMap: {},
    deletedJobsMap: {},
    lastSheetWriteMs: Date.now(),
    updatedAt: new Date().toISOString()
  };
  putLargeCache_(cacheKey, data);
  return data;
}


function saveStatePool_(groupName, stateObj, writeToSheet, skipPublicCacheInvalidate) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  stateObj.migratedFromMaster = true;
  if (writeToSheet) {
    writeKeyedSheetRecords_(openGroupSpreadsheet_(targetGrp), SHEET_TECH_STATE, [{ key: 'TECH_STATE', data: stateObj }]);
  }
  putLargeCache_(getGroupCacheKey_('PEA_V65_STATE', targetGrp), stateObj);
  bumpGroupDataEtag_(targetGrp);
  if (!skipPublicCacheInvalidate) invalidatePublicOutageCache_(targetGrp);
}


// Pool 3: PINS
function getPinsPool_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const cacheKey = getGroupCacheKey_('PEA_V65_PINS', targetGrp);
  const cached = getLargeCache_(cacheKey);
  if (cached && typeof cached === 'object') return cached;


  const ss = openGroupSpreadsheet_(targetGrp);
  const records = readKeyedSheetRecords_(ss, SHEET_PINS, true);
  let mainRec = null;
  let bakRec = null;
  for (let i = 0; i < records.length; i++) {
    if (records[i].key === 'PINS_DATA' && records[i].data) mainRec = records[i].data;
    else if (records[i].key === 'PINS_SNAPSHOT_BAK' && records[i].data) bakRec = records[i].data;
  }
  if (!mainRec && records.length > 0 && records[0].key !== 'PINS_SNAPSHOT_BAK' && records[0].data) {
    mainRec = records[0].data;
  }


  let data = mainRec;
  if (!data && bakRec) {
    data = bakRec;
    logSystemEvent_('WARN', 'recoverPinsPool', targetGrp, 'SYSTEM', 'ตรวจพบแถว PINS_DATA เสียหายหรือถูกลบ ระบบกู้คืนผังสายไฟจาก PINS_SNAPSHOT_BAK อัตโนมัติ', { restoredPins: (bakRec.electricEquipmentPins || []).length });
    try {
      if (LockService.getScriptLock().hasLock()) {
        writeKeyedSheetRecords_(ss, SHEET_PINS, [{ key: 'PINS_DATA', data: bakRec }, { key: 'PINS_SNAPSHOT_BAK', data: bakRec }]);
      }
    } catch (e) {}
  }


  if (!data) {
    data = {
      electricEquipmentPins: [],
      deletedElectricEquipmentMap: {},
      deletedEquipAuditLogs: [],
      clearedAuditLogsTimestamp: 0,
      updatedAt: new Date().toISOString()
    };
  }
  putLargeCache_(cacheKey, data);
  return data;
}


function savePinsPool_(groupName, pinsObj, writeToSheet) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  if (writeToSheet) {
    const rows = [{ key: 'PINS_DATA', data: pinsObj }];
    if (JSON.stringify(pinsObj || {}).length <= MAX_PINS_BACKUP_CHARS) {
      rows.push({ key: 'PINS_SNAPSHOT_BAK', data: pinsObj });
    }
    writeKeyedSheetRecords_(openGroupSpreadsheet_(targetGrp), SHEET_PINS, rows);
  }
  putLargeCache_(getGroupCacheKey_('PEA_V65_PINS', targetGrp), pinsObj);
  bumpGroupDataEtag_(targetGrp);
}


// Pool 4: BACKUPS
function getBackupsPool_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const cacheKey = getGroupCacheKey_('PEA_V65_BACKUPS', targetGrp);
  const cached = getLargeCache_(cacheKey);
  if (cached && typeof cached === 'object') return cached;


  const records = readKeyedSheetRecords_(openGroupSpreadsheet_(targetGrp), SHEET_BACKUPS, true);
  const map = {};
  for (let i = 0; i < records.length; i++) {
    if (records[i].key && records[i].data) {
      map[normalizePeaGroupNameServer_(records[i].key) || records[i].key] = records[i].data;
    }
  }
  putLargeCache_(cacheKey, map);
  return map;
}


function saveBackupsPool_(groupName, backupsMap, writeToSheet) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  if (writeToSheet) {
    const rows = [];
    Object.keys(backupsMap || {}).forEach(function(grp) {
      if (grp && backupsMap[grp]) rows.push({ key: grp, data: backupsMap[grp] });
    });
    writeKeyedSheetRecords_(openGroupSpreadsheet_(targetGrp), SHEET_BACKUPS, rows);
  }
  putLargeCache_(getGroupCacheKey_('PEA_V65_BACKUPS', targetGrp), backupsMap);
  bumpGroupDataEtag_(targetGrp);
}


function isSheetTabEmpty_(ss, sheetName) {
  const sh = ss.getSheetByName(sheetName);
  return !sh || sh.getLastRow() <= 1;
}


function migrateGroupDataFromMasterSheet_(groupName, targetSs) {
  if (isWorkerNode_()) return;
  try {
    const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
    const masterSs = getMasterSpreadsheet_();
    if (!targetSs || targetSs.getId() === masterSs.getId()) return;


    const masterJobRecs = readKeyedSheetRecords_(masterSs, SHEET_JOBS, false);
    const groupJobs = [];
    let legacyTechLoc = null;
    masterJobRecs.forEach(function(r) {
      if (!r || !r.data) return;
      if (r.data.jobType === 'tech_loc' || r.key === 'TECH_LOC_REGISTRY') legacyTechLoc = r.data;
      else if (inferRecordOwnerGroup_(r.data) === targetGrp) groupJobs.push({ key: r.key, data: r.data });
    });


    if (groupJobs.length > 0 && isSheetTabEmpty_(targetSs, SHEET_JOBS)) {
      writeKeyedSheetRecords_(targetSs, SHEET_JOBS, groupJobs);
    }
    if (isSheetTabEmpty_(targetSs, SHEET_TECH_STATE)) {
      const mState = readKeyedSheetRecords_(masterSs, SHEET_TECH_STATE, false);
      const baseSt = (mState.length > 0 && mState[0].data) ? mState[0].data : (legacyTechLoc || {});
      writeKeyedSheetRecords_(targetSs, SHEET_TECH_STATE, [{
        key: 'TECH_STATE',
        data: {
          migratedFromMaster: true,
          techLocations: filterTechLocationsForGroup_(baseSt.techLocations || {}, targetGrp),
          closedJobsMap: pruneAgedRegistry_(Object.assign({}, baseSt.closedJobsMap || {}, baseSt.closedReports || {}), true),
          deletedJobsMap: pruneAgedRegistry_(baseSt.deletedJobsMap || {}, false),
          lastSheetWriteMs: Date.now(),
          updatedAt: new Date().toISOString()
        }
      }]);
    }
    if (isSheetTabEmpty_(targetSs, SHEET_PINS)) {
      const mPins = readKeyedSheetRecords_(masterSs, SHEET_PINS, false);
      const baseP = (mPins.length > 0 && mPins[0].data) ? mPins[0].data : (legacyTechLoc || {});
      if (Array.isArray(baseP.electricEquipmentPins)) {
        const grpPins = baseP.electricEquipmentPins.filter(function(p) { return p && (normalizePeaGroupNameServer_(p.ownerGroup) || 'กฟส.บึง') === targetGrp; });
        const grpLogs = (baseP.deletedEquipAuditLogs || []).filter(function(l) { return l && (normalizePeaGroupNameServer_(l.ownerGroup) || 'กฟส.บึง') === targetGrp; });
        writeKeyedSheetRecords_(targetSs, SHEET_PINS, [{
          key: 'PINS_DATA',
          data: {
            electricEquipmentPins: grpPins,
            deletedElectricEquipmentMap: baseP.deletedElectricEquipmentMap || {},
            deletedEquipAuditLogs: grpLogs,
            clearedAuditLogsTimestamp: Number(baseP.clearedAuditLogsTimestamp || 0),
            updatedAt: new Date().toISOString()
          }
        }]);
      }
    }
    if (isSheetTabEmpty_(targetSs, SHEET_BACKUPS)) {
      const mBk = readKeyedSheetRecords_(masterSs, SHEET_BACKUPS, false), bkRows = [];
      mBk.forEach(function(r) { if (r && r.key && r.data && (normalizePeaGroupNameServer_(r.key) || r.key) === targetGrp) bkRows.push({ key: targetGrp, data: r.data }); });
      if (bkRows.length === 0 && legacyTechLoc && legacyTechLoc.cloudGroupBackups && legacyTechLoc.cloudGroupBackups[targetGrp]) {
        bkRows.push({ key: targetGrp, data: legacyTechLoc.cloudGroupBackups[targetGrp] });
      }
      if (bkRows.length > 0) writeKeyedSheetRecords_(targetSs, SHEET_BACKUPS, bkRows);
    }
  } catch (e) {}
}


// ============================================================================
// 🔄 ฟังก์ชันเทียบเวลา ซิงค์เฉพาะส่วนต่าง & ป้องกันงานเก่าที่ล้างยอดแล้วเด้งกลับ
// ============================================================================


function parseTimestampMs_(val) {
  if (!val || val === true) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const s = String(val).trim();
  if (!s || s === '-') return 0;
  if (/^\d{11,15}$/.test(s)) return Number(s);


  // ล็อกเขตเวลาไทย GMT+7 เสมอสำหรับสตริงวันเวลาที่ไม่มี Z หรือ Offset กำกับ (ป้องกันโหนดย่อยเขตเวลา America/Los_Angeles เพี้ยน 14-15 ชม.)
  const noTzIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?$/);
  if (noTzIso) {
    let yr = parseInt(noTzIso[1], 10);
    if (yr > 2400) yr -= 543;
    const msPart = noTzIso[7] ? parseInt((noTzIso[7] + '00').substring(0, 3), 10) : 0;
    return Date.UTC(
      yr,
      (parseInt(noTzIso[2], 10) || 1) - 1,
      parseInt(noTzIso[3], 10) || 1,
      parseInt(noTzIso[4], 10) || 0,
      parseInt(noTzIso[5], 10) || 0,
      parseInt(noTzIso[6] || '0', 10),
      msPart || 0
    ) - (7 * 3600 * 1000);
  }


  const parsed = new Date(s).getTime();
  return isNaN(parsed) ? 0 : parsed;
}


function isJobNewerThanDelete_(job, delVal) {
  if (!job || !delVal) return false;
  const delMs = parseTimestampMs_(delVal);
  if (delMs <= 0) return Boolean(job.restoredAtMs);
  return Math.max(Number(job.restoredAtMs || 0), parseTimestampMs_(job.editedAt), parseTimestampMs_(job.reopenedAt)) > delMs;
}


// ป้องกันเครื่องที่เปิดค้าง/ออฟไลน์เผลอส่งใบงานเก่าที่ "แก้ไขเสร็จสิ้น" ไปก่อนเวลากดล้างยอดกลับเข้ามาในระบบ (แยกประเภท Outage/Fault อิสระ)
function isStaleCompletedBeforeReset_(job, closedMap, resetMetaObj) {
  if (!job || !resetMetaObj || typeof resetMetaObj !== 'object') return false;
  const isFault = (job.jobType === 'fault');
  const resetMs = getEffectiveResetCutoffForType_(resetMetaObj, isFault);
  if (resetMs <= 0) return false;


  // บล็อกเฉพาะใบงานที่เสร็จสิ้นแล้วเท่านั้น (ใบงานรอแก้ไข/กำลังเดินทางไม่ถูกบล็อกเด็ดขาด)
  if (!isJobCompletedServer_(job, closedMap)) return false;


  const rk = getRawJobKey_(job);
  const closedRep = (rk && closedMap && closedMap[rk]) ? closedMap[rk] : null;
  const latestTouchMs = Math.max(
    getJobEffectiveTimestampMs_(job),
    parseTimestampMs_(job.editedAt),
    parseTimestampMs_(job.reopenedAt),
    parseTimestampMs_(job.techReport && job.techReport.updatedAt),
    parseTimestampMs_(closedRep && closedRep.updatedAt),
    Number(job.restoredAtMs || 0)
  );
  return latestTouchMs > 0 && latestTouchMs < (resetMs - 1500);
}


function collectReopenedJobsMap_(jobsListA, jobsListB) {
  const map = {};
  const scan = function(arr) {
    (arr || []).forEach(function(j) {
      if (!j || typeof j !== 'object' || j.jobType === 'tech_loc') return;
      const rk = getRawJobKey_(j);
      if (!rk || !j.reopenedAt) return;
      const inMs = parseTimestampMs_(j.reopenedAt);
      const exMs = map[rk] ? parseTimestampMs_(map[rk]) : -1;
      if (inMs > exMs || (!map[rk] && String(j.reopenedAt).trim())) {
        map[rk] = String(j.reopenedAt);
      }
    });
  };
  scan(jobsListA);
  scan(jobsListB);
  return map;
}


function arePinsSemanticallyEqual_(pinsA, pinsB) {
  const a = pinsA || {}, b = pinsB || {};
  if (Number(a.clearedAuditLogsTimestamp || 0) !== Number(b.clearedAuditLogsTimestamp || 0)) return false;
  if (JSON.stringify(a.electricEquipmentPins || []) !== JSON.stringify(b.electricEquipmentPins || [])) return false;
  if (JSON.stringify(a.deletedElectricEquipmentMap || {}) !== JSON.stringify(b.deletedElectricEquipmentMap || {})) return false;
  if (JSON.stringify(a.deletedEquipAuditLogs || []) !== JSON.stringify(b.deletedEquipAuditLogs || [])) return false;
  return true;
}


function applyModularDeltaPatch_(groupName, deltaPayload) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const rawUpserted = Array.isArray(deltaPayload.upsertedJobs) ? deltaPayload.upsertedJobs : [];
  const upserted = rawUpserted.filter(function(j) {
    if (!j || typeof j !== 'object' || j.jobType === 'tech_loc') return false;
    const explicitGrp = normalizePeaGroupNameServer_(j.ownerGroup);
    return !explicitGrp || explicitGrp === targetGrp;
  });
  const removedKeys = new Set(Array.isArray(deltaPayload.removedJobKeys) ? deltaPayload.removedJobKeys : []);
  const tDelta = deltaPayload.techLocDelta || null;
  const incDelMap = (tDelta && tDelta.deletedJobsMap) || {};
  const writtenTabs = { jobs: false, techState: false, pins: false, backups: false };
  let currentState = getStatePool_(targetGrp);
  const currentJobs = getJobsPool_(targetGrp), reopenedMap = collectReopenedJobsMap_(currentJobs, upserted);


  const revivedKeySet = {};
  const activeServerJobKeys = {};
  currentJobs.forEach(function(jobObj) {
    const rk = getRawJobKey_(jobObj), uk = getJobUniqueKey_(jobObj);
    if (!rk) return;
    const knownDel = (currentState.deletedJobsMap && currentState.deletedJobsMap[rk]) || incDelMap[rk];
    if (knownDel) {
      if (isJobNewerThanDelete_(jobObj, knownDel)) {
        revivedKeySet[rk] = true;
        activeServerJobKeys[rk] = true;
      }
      return;
    }
    if (!removedKeys.has(rk) && !(uk && removedKeys.has(uk))) {
      activeServerJobKeys[rk] = true;
    }
  });
  upserted.forEach(function(jobObj) {
    const rk = getRawJobKey_(jobObj);
    if (!rk) return;
    const knownDel = (currentState.deletedJobsMap && currentState.deletedJobsMap[rk]) || incDelMap[rk];
    if (knownDel && isJobNewerThanDelete_(jobObj, knownDel)) {
      revivedKeySet[rk] = true;
      activeServerJobKeys[rk] = true;
    }
  });
  const revivedKeys = Object.keys(revivedKeySet);


  if (tDelta || revivedKeys.length > 0) {
    const prevLocsSnap = currentState.techLocations || {};
    const oldClosedStr = JSON.stringify(currentState.closedJobsMap || {}), oldDelStr = JSON.stringify(currentState.deletedJobsMap || {});
    currentState = mergeStateObjects_(currentState, tDelta || {}, reopenedMap, targetGrp, activeServerJobKeys);
    revivedKeys.forEach(function(rk) { if (currentState.deletedJobsMap) delete currentState.deletedJobsMap[rk]; });


    const pmChanged = tDelta ? hasNewerPmSchedule_(prevLocsSnap, tDelta.techLocations, targetGrp) : false;
    const oldCancelReg = prevLocsSnap[REGISTRY_LOC_KEY] || {}, incCancelReg = (tDelta && tDelta.techLocations && tDelta.techLocations[REGISTRY_LOC_KEY]) || {};
    const cancelChanged = hasNewerRegistryEntries_(oldCancelReg.equipCancelMap, incCancelReg.equipCancelMap) ||
                          hasNewerRegistryEntries_(oldCancelReg.jobCancelMap, incCancelReg.jobCancelMap);
    const nowMs = Date.now();
    const intervalElapsed = (nowMs - Number(currentState.lastSheetWriteMs || 0) >= STATE_SHEET_SYNC_INTERVAL_MS);
    const importantChanged = (
      oldClosedStr !== JSON.stringify(currentState.closedJobsMap || {}) ||
      oldDelStr !== JSON.stringify(currentState.deletedJobsMap || {}) ||
      pmChanged ||
      cancelChanged ||
      revivedKeys.length > 0 ||
      Boolean(deltaPayload.forceSheetWrite)
    );
    // บันทึกทันทีเมื่อสถานะสำคัญเปลี่ยน (ไม่ยอมให้ ramOnly กัก closedJobsMap/deletedJobsMap ไว้แค่ในแคชแล้วหายหลัง 6 ชม.)
    const shouldWriteStateSheet = (intervalElapsed || importantChanged);
    if (shouldWriteStateSheet) currentState.lastSheetWriteMs = nowMs;
    saveStatePool_(targetGrp, currentState, shouldWriteStateSheet);
    writtenTabs.techState = shouldWriteStateSheet;
  }


  const deletedJobsMap = currentState.deletedJobsMap || {};
  const closedJobsMap = currentState.closedJobsMap || {};
  const resetMetaObj = (currentState.techLocations && currentState.techLocations[JOB_RESET_META_PREFIX + targetGrp]) || null;


  if (upserted.length > 0 || removedKeys.size > 0 || Object.keys(deletedJobsMap).length > 0) {
    const jobMap = new Map();
    let jobsChanged = false;
    currentJobs.forEach(function(job) {
      const uKey = getJobUniqueKey_(job), rawK = getRawJobKey_(job);
      if (rawK && deletedJobsMap[rawK] && !isJobNewerThanDelete_(job, deletedJobsMap[rawK])) {
        jobsChanged = true;
        return;
      }
      const delTsCandidate = (rawK && (incDelMap[rawK] || deletedJobsMap[rawK])) || 0;
      const isRemoved = ((uKey && removedKeys.has(uKey)) || (rawK && removedKeys.has(rawK))) &&
                        !(delTsCandidate && isJobNewerThanDelete_(job, delTsCandidate));
      if (uKey && !isRemoved) jobMap.set(uKey, job);
      else if (uKey && isRemoved) jobsChanged = true;
    });
    upserted.forEach(function(inJob) {
      if (!inJob || typeof inJob !== 'object' || inJob.jobType === 'tech_loc') return;
      const rawK = getRawJobKey_(inJob), uKey = getJobUniqueKey_(inJob);
      if (!uKey || (rawK && deletedJobsMap[rawK] && !isJobNewerThanDelete_(inJob, deletedJobsMap[rawK]))) return;
      if (!jobMap.has(uKey) && isStaleCompletedBeforeReset_(inJob, closedJobsMap, resetMetaObj)) return;
      const prevJob = jobMap.get(uKey);
      const mergedJob = prevJob ? mergeSingleJobRecord_(prevJob, inJob) : Object.assign({}, inJob);
      mergedJob.ownerGroup = targetGrp;
      if (inJob.restoredAtMs) {
        const rMs = Math.max(Number(inJob.restoredAtMs) || 0, parseTimestampMs_(mergedJob.editedAt));
        if (rMs > 0) mergedJob.editedAt = new Date(rMs).toISOString();
      }
      delete mergedJob.restoredAtMs;
      if (!prevJob || JSON.stringify(prevJob) !== JSON.stringify(mergedJob)) {
        jobsChanged = true;
      }
      jobMap.set(uKey, mergedJob);
    });
    // นิรภัยป้องกันข้อมูลหายเงียบ: เมื่อใบงานเปลี่ยนแปลงต้องบันทึกลงชีตจริงเสมอ ห้ามส่ง !ramOnly เด็ดขาด
    if (jobsChanged) {
      saveJobsPool_(targetGrp, Array.from(jobMap.values()), true, closedJobsMap);
      writtenTabs.jobs = true;
    }
  }


  if (tDelta && (!tDelta._keepPins || !tDelta._keepDelPins || !tDelta._keepAuditLogs)) {
    const scopedPinsDelta = Object.assign({}, tDelta);
    if (!scopedPinsDelta._keepPins && Array.isArray(scopedPinsDelta.electricEquipmentPins)) {
      scopedPinsDelta.electricEquipmentPins = scopedPinsDelta.electricEquipmentPins.filter(function(p) {
        if (!p || typeof p !== 'object') return false;
        const pg = normalizePeaGroupNameServer_(p.ownerGroup);
        return !pg || pg === targetGrp;
      }).map(function(p) {
        return p.ownerGroup ? p : Object.assign({}, p, { ownerGroup: targetGrp });
      });
    }
    if (!scopedPinsDelta._keepAuditLogs && Array.isArray(scopedPinsDelta.deletedEquipAuditLogs)) {
      scopedPinsDelta.deletedEquipAuditLogs = scopedPinsDelta.deletedEquipAuditLogs.filter(function(l) {
        if (!l || typeof l !== 'object') return false;
        const lg = normalizePeaGroupNameServer_(l.ownerGroup);
        return !lg || lg === targetGrp;
      });
    }
    const currentPins = getPinsPool_(targetGrp), mergedPins = mergePinsObjects_(currentPins, scopedPinsDelta);
    if (!arePinsSemanticallyEqual_(currentPins, mergedPins)) {
      savePinsPool_(targetGrp, mergedPins, true);
      writtenTabs.pins = true;
    }
  }


  if (tDelta && !tDelta._keepBackups && tDelta.cloudGroupBackups && typeof tDelta.cloudGroupBackups === 'object') {
    const currentBackups = getBackupsPool_(targetGrp), singleGrpBackup = {};
    Object.keys(tDelta.cloudGroupBackups).forEach(function(bkGrp) {
      if ((normalizePeaGroupNameServer_(bkGrp) || bkGrp) === targetGrp && tDelta.cloudGroupBackups[bkGrp]) {
        singleGrpBackup[targetGrp] = tDelta.cloudGroupBackups[bkGrp];
      }
    });
    const allowWipeEmpty = Boolean(tDelta._explicitReplaceBackups) && Object.keys(singleGrpBackup).length === 0;
    if (Object.keys(singleGrpBackup).length > 0 || allowWipeEmpty) {
      const mergedBackups = mergeBackupsObjects_(currentBackups, singleGrpBackup, allowWipeEmpty);
      if (JSON.stringify(currentBackups) !== JSON.stringify(mergedBackups)) {
        saveBackupsPool_(targetGrp, mergedBackups, true);
        writtenTabs.backups = true;
      }
    }
  }
  return { writtenTabs: writtenTabs };
}


function applyModularFullSync_(groupName, incomingJobs) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  let incomingTechLoc = null;
  let currentState = getStatePool_(targetGrp);
  const currentJobs = getJobsPool_(targetGrp);
  const existingMap = new Map();


  currentJobs.forEach(function(j) {
    const k = getJobUniqueKey_(j);
    if (k) existingMap.set(k, j);
  });


  (incomingJobs || []).forEach(function(inJob) {
    if (inJob && (inJob.jobType === 'tech_loc' || inJob.dateTimeSaved === 'TECH_LOC_REGISTRY')) {
      incomingTechLoc = inJob;
    }
  });


  const oldDelMap = currentState.deletedJobsMap || {};
  const incDelMap = (incomingTechLoc && incomingTechLoc.deletedJobsMap) || {};
  const resetMetaPre = (currentState.techLocations && currentState.techLocations[JOB_RESET_META_PREFIX + targetGrp]) || null;
  const revivedKeySet = {};
  const activeServerJobKeys = {};


  const finalMap = new Map();
  existingMap.forEach(function(exJob, uKey) {
    const rk = getRawJobKey_(exJob);
    const knownDel = rk ? (oldDelMap[rk] || incDelMap[rk]) : 0;
    if (rk && knownDel) {
      if (isJobNewerThanDelete_(exJob, knownDel)) revivedKeySet[rk] = true;
      else return;
    }
    if (rk) activeServerJobKeys[rk] = true;
    finalMap.set(uKey, exJob);
  });


  (incomingJobs || []).forEach(function(inJob) {
    if (!inJob || typeof inJob !== 'object') return;
    if (inJob.jobType === 'tech_loc' || inJob.dateTimeSaved === 'TECH_LOC_REGISTRY') return;
    const explicitGrp = normalizePeaGroupNameServer_(inJob.ownerGroup);
    if (explicitGrp && explicitGrp !== targetGrp) return;


    const k = getJobUniqueKey_(inJob);
    if (!k) return;


    const rk = getRawJobKey_(inJob);
    const knownDelIn = rk ? (oldDelMap[rk] || incDelMap[rk]) : 0;
    if (rk && knownDelIn) {
      if (isJobNewerThanDelete_(inJob, knownDelIn)) {
        revivedKeySet[rk] = true;
        activeServerJobKeys[rk] = true;
      } else {
        return;
      }
    }
    if (!finalMap.has(k) && isStaleCompletedBeforeReset_(inJob, currentState.closedJobsMap || {}, resetMetaPre)) {
      return;
    }


    const prev = finalMap.get(k);
    const mergedJob = prev ? mergeSingleJobRecord_(prev, inJob) : Object.assign({}, inJob);
    mergedJob.ownerGroup = targetGrp;
    delete mergedJob.pendingInitialUpload;
    if (inJob.restoredAtMs) {
      const rMs = Math.max(Number(inJob.restoredAtMs) || 0, parseTimestampMs_(mergedJob.editedAt));
      if (rMs > 0) mergedJob.editedAt = new Date(rMs).toISOString();
    }
    delete mergedJob.restoredAtMs;
    finalMap.set(k, mergedJob);
  });


  const revivedKeys = Object.keys(revivedKeySet);
  const writtenTabs = { jobs: false, techState: false, pins: false, backups: false };
  const reopenedMap = collectReopenedJobsMap_(Array.from(finalMap.values()), null);


  if (incomingTechLoc || revivedKeys.length > 0) {
    const prevLocsSnap = currentState.techLocations || {};
    const oldClosedStr = JSON.stringify(currentState.closedJobsMap || {});
    const oldDelStr = JSON.stringify(currentState.deletedJobsMap || {});


    currentState = mergeStateObjects_(currentState, incomingTechLoc || {}, reopenedMap, targetGrp, activeServerJobKeys);
    revivedKeys.forEach(function(rk) {
      if (currentState.deletedJobsMap) delete currentState.deletedJobsMap[rk];
    });


    const newClosedStr = JSON.stringify(currentState.closedJobsMap || {});
    const newDelStr = JSON.stringify(currentState.deletedJobsMap || {});
    const pmChanged = incomingTechLoc ? hasNewerPmSchedule_(prevLocsSnap, incomingTechLoc.techLocations, targetGrp) : false;
    const oldCancelReg = prevLocsSnap[REGISTRY_LOC_KEY] || {};
    const incCancelReg = (incomingTechLoc && incomingTechLoc.techLocations && incomingTechLoc.techLocations[REGISTRY_LOC_KEY]) || {};
    const cancelChanged = hasNewerRegistryEntries_(oldCancelReg.equipCancelMap, incCancelReg.equipCancelMap) ||
                          hasNewerRegistryEntries_(oldCancelReg.jobCancelMap, incCancelReg.jobCancelMap);


    const nowMs = Date.now();
    const shouldWriteState = (
      oldClosedStr !== newClosedStr ||
      oldDelStr !== newDelStr ||
      pmChanged ||
      cancelChanged ||
      revivedKeys.length > 0 ||
      (nowMs - Number(currentState.lastSheetWriteMs || 0) >= STATE_SHEET_SYNC_INTERVAL_MS)
    );
    if (shouldWriteState) currentState.lastSheetWriteMs = nowMs;
    saveStatePool_(targetGrp, currentState, shouldWriteState);
    writtenTabs.techState = shouldWriteState;
  }


  const deletedJobsMap = currentState.deletedJobsMap || {};
  const closedJobsMap = currentState.closedJobsMap || {};
  const rawFinalJobs = [];
  finalMap.forEach(function(job) {
    const rawK = getRawJobKey_(job);
    if (rawK && deletedJobsMap[rawK] && !isJobNewerThanDelete_(job, deletedJobsMap[rawK])) return;
    rawFinalJobs.push(job);
  });


  const finalJobs = sortAndCapJobsList_(rawFinalJobs, closedJobsMap);
  if (JSON.stringify(currentJobs) !== JSON.stringify(finalJobs)) {
    saveJobsPool_(targetGrp, finalJobs, true, closedJobsMap);
    writtenTabs.jobs = true;
  }


  if (incomingTechLoc && (Array.isArray(incomingTechLoc.electricEquipmentPins) || incomingTechLoc.deletedElectricEquipmentMap || Array.isArray(incomingTechLoc.deletedEquipAuditLogs))) {
    const scopedTechLocPins = Object.assign({}, incomingTechLoc);
    if (Array.isArray(scopedTechLocPins.electricEquipmentPins)) {
      scopedTechLocPins.electricEquipmentPins = scopedTechLocPins.electricEquipmentPins.filter(function(p) {
        if (!p || typeof p !== 'object') return false;
        const pg = normalizePeaGroupNameServer_(p.ownerGroup);
        return !pg || pg === targetGrp;
      }).map(function(p) {
        return p.ownerGroup ? p : Object.assign({}, p, { ownerGroup: targetGrp });
      });
    }
    if (Array.isArray(scopedTechLocPins.deletedEquipAuditLogs)) {
      scopedTechLocPins.deletedEquipAuditLogs = scopedTechLocPins.deletedEquipAuditLogs.filter(function(l) {
        if (!l || typeof l !== 'object') return false;
        const lg = normalizePeaGroupNameServer_(l.ownerGroup);
        return !lg || lg === targetGrp;
      });
    }
    const currentPins = getPinsPool_(targetGrp);
    const mergedPins = mergePinsObjects_(currentPins, scopedTechLocPins);
    if (!arePinsSemanticallyEqual_(currentPins, mergedPins)) {
      savePinsPool_(targetGrp, mergedPins, true);
      writtenTabs.pins = true;
    }
  }


  if (incomingTechLoc && incomingTechLoc.cloudGroupBackups && typeof incomingTechLoc.cloudGroupBackups === 'object') {
    const currentBackups = getBackupsPool_(targetGrp);
    const singleGrpB = {};
    Object.keys(incomingTechLoc.cloudGroupBackups).forEach(function(bkGrp) {
      if ((normalizePeaGroupNameServer_(bkGrp) || bkGrp) === targetGrp && incomingTechLoc.cloudGroupBackups[bkGrp]) {
        singleGrpB[targetGrp] = incomingTechLoc.cloudGroupBackups[bkGrp];
      }
    });
    const isAuthBackup = Boolean(incomingTechLoc._authoritativeBackups);
    if (isAuthBackup || Object.keys(singleGrpB).length > 0) {
      const mergedBackups = mergeBackupsObjects_(currentBackups, singleGrpB, isAuthBackup);
      if (JSON.stringify(currentBackups) !== JSON.stringify(mergedBackups)) {
        saveBackupsPool_(targetGrp, mergedBackups, true);
        writtenTabs.backups = true;
      }
    }
  }


  return { writtenTabs: writtenTabs, jobCount: finalJobs.length };
}
// ==================== จบพาทที่ 3 / 4 ของไฟล์ Code.gs (v6.9.5) ====================
// ===== เริ่มพาทที่ 4.1 / 4 ของไฟล์ Code.gs (v6.9.5 — วางต่อจากพาทที่ 3) =====


function pruneAgedRegistry_(rawMap, isClosedMap) {
  if (!rawMap || typeof rawMap !== 'object') return {};
  const now = Date.now();
  const entries = [];
  Object.keys(rawMap).forEach(function(k) {
    const val = rawMap[k];
    if (!val) return;
    if (isClosedMap) {
      if (typeof val !== 'object') return;
      const ts = parseTimestampMs_(val.updatedAt) || now;
      if (!val.updatedAt) val.updatedAt = new Date(ts).toISOString();
      if (now - ts <= MAX_REGISTRY_AGE_MS) entries.push([k, val, ts]);
    } else {
      const parsedTs = parseTimestampMs_(val);
      const ts = parsedTs > 0 ? parsedTs : now;
      const storedVal = (val === true || parsedTs <= 0) ? ts : val;
      if (now - ts <= MAX_REGISTRY_AGE_MS) entries.push([k, storedVal, ts]);
    }
  });
  entries.sort(function(a, b) { return b[2] - a[2]; });
  const maxEntries = isClosedMap ? MAX_CLOSED_REGISTRY_ENTRIES : MAX_DELETED_REGISTRY_ENTRIES;
  const out = {};
  const limit = Math.min(entries.length, maxEntries);
  for (let i = 0; i < limit; i++) out[entries[i][0]] = entries[i][1];
  return out;
}


function pruneCancelMap_(rawCancelMap) {
  if (!rawCancelMap || typeof rawCancelMap !== 'object') return {};
  const now = Date.now();
  const entries = [];
  Object.keys(rawCancelMap).forEach(function(k) {
    const val = rawCancelMap[k];
    const ts = parseTimestampMs_(val);
    if (ts > 0 && (now - ts <= MAX_REGISTRY_AGE_MS)) entries.push([k, val, ts]);
  });
  entries.sort(function(a, b) { return b[2] - a[2]; });
  const out = {};
  const limit = Math.min(entries.length, 650);
  for (let i = 0; i < limit; i++) out[entries[i][0]] = entries[i][1];
  return out;
}


function pruneTechLocationsMap_(locsMap) {
  if (!locsMap || typeof locsMap !== 'object') return {};
  const now = Date.now();
  const out = {};
  const userEntries = [];
  Object.keys(locsMap).forEach(function(k) {
    const item = locsMap[k];
    if (!item || typeof item !== 'object') return;
    if (k === REGISTRY_LOC_KEY ||
        String(k).indexOf(PM_LOC_PREFIX) === 0 ||
        String(k).indexOf(CALIB_LOC_PREFIX) === 0 ||
        String(k).indexOf(JOB_RESET_META_PREFIX) === 0 ||
        String(k).indexOf(DUTY_ROSTER_LOC_PREFIX) === 0 ||
        String(k).indexOf(GRID_SAFETY_LOC_PREFIX) === 0 ||
        String(k).indexOf(KYT_LOC_PREFIX) === 0 ||
        String(k).indexOf(LINE_PATROL_LOC_PREFIX) === 0 ||
        String(k).indexOf(SHIFT_HANDOVER_LOC_PREFIX) === 0 ||
        String(k).indexOf(MAT_CATALOG_LOC_PREFIX) === 0 ||
        String(k).indexOf(BRANCH_PREFS_LOC_PREFIX) === 0 ||
        String(k).indexOf(AUDIT_TRAIL_LOC_PREFIX) === 0 ||
        String(k).indexOf(PRIV_MQTT_LOC_PREFIX) === 0 ||
        item.isSystemRegistry ||
        item.isSystemShard) {
      out[k] = item;
      return;
    }
    const seenMs = parseTimestampMs_(item.lastSeenAt || item.updatedAt);
    if (seenMs > 0 && (now - seenMs > MAX_REGISTRY_AGE_MS)) return;
    userEntries.push([k, item, seenMs || 0]);
  });
  userEntries.sort(function(a, b) { return b[2] - a[2]; });
  const limit = Math.min(userEntries.length, MAX_TECH_LOC_ENTRIES);
  for (let i = 0; i < limit; i++) out[userEntries[i][0]] = userEntries[i][1];
  return out;
}


function mergePmScheduleRecord_(oldPm, incPm, pmGroup) {
  if (!oldPm || typeof oldPm !== 'object') return Object.assign({}, incPm, { group: pmGroup });
  if (!incPm || typeof incPm !== 'object') return Object.assign({}, oldPm, { group: pmGroup });


  const nowMs = Date.now();
  const maxDoneAgeMs = 60 * 24 * 60 * 60 * 1000;
  const oldMs = parseTimestampMs_(oldPm.updatedAt), incMs = parseTimestampMs_(incPm.updatedAt);
  const merged = (incMs >= oldMs) ? Object.assign({}, oldPm, incPm) : Object.assign({}, incPm, oldPm);


  if ((oldPm.pmPlansMap && typeof oldPm.pmPlansMap === 'object') || (incPm.pmPlansMap && typeof incPm.pmPlansMap === 'object')) {
    const mergedMap = Object.assign({}, oldPm.pmPlansMap || {});
    Object.keys(incPm.pmPlansMap || {}).forEach(function(pid) {
      const pObj = incPm.pmPlansMap[pid];
      if (!pObj || typeof pObj !== 'object') return;
      const exP = mergedMap[pid];
      const cUpd = Math.max(parseTimestampMs_(pObj.updatedAt), Number(pObj.updatedAtMs || 0), parseTimestampMs_(pObj.createdAt));
      const lUpd = exP ? Math.max(parseTimestampMs_(exP.updatedAt), Number(exP.updatedAtMs || 0), parseTimestampMs_(exP.createdAt)) : -1;
      if (!exP || cUpd > lUpd || (cUpd === lUpd && pObj.pmDeleted && !exP.pmDeleted)) {
        mergedMap[pid] = Object.assign({}, pObj, { id: pObj.id || pid });
      }
    });
    const entries = Object.keys(mergedMap).map(function(pid) { return [pid, mergedMap[pid]]; }).filter(function(pair) {
      const p = pair[1];
      if (!p || !p.id) return false;
      const pMs = parseTimestampMs_(p.updatedAt);
      if (p.pmDeleted && pMs > 0 && (nowMs - pMs > MAX_REGISTRY_AGE_MS)) return false;
      if (!p.pmDeleted && p.status === 'done') {
        const dMs = parseAnyRecordDateMs_(p.date);
        if (dMs > 0 && (nowMs - dMs > maxDoneAgeMs)) return false;
      }
      return true;
    });
    entries.sort(function(a, b) {
      const pa = a[1], pb = b[1];
      const rkA = (!pa.pmDeleted && pa.status !== 'done') ? 0 : 1;
      const rkB = (!pb.pmDeleted && pb.status !== 'done') ? 0 : 1;
      return (rkA - rkB) || (parseTimestampMs_(pb.updatedAt) - parseTimestampMs_(pa.updatedAt));
    });
    const cappedObj = {}, limit = Math.min(entries.length, 100);
    for (let i = 0; i < limit; i++) cappedObj[entries[i][0]] = entries[i][1];
    merged.pmPlansMap = cappedObj;
  }


  if (Array.isArray(oldPm.plans) || Array.isArray(incPm.plans)) {
    const authPlans = (incMs >= oldMs ? incPm.plans : oldPm.plans) || [];
    const otherPlans = (incMs >= oldMs ? oldPm.plans : incPm.plans) || [];
    const authBaseMs = Math.min(oldMs, incMs), planMap = new Map();
    authPlans.forEach(function(p) { const pid = p && (p.id || p.planId); if (pid) planMap.set(pid, p); });
    otherPlans.forEach(function(p) {
      const pid = p && (p.id || p.planId);
      if (!pid || planMap.has(pid)) return;
      const pMs = Math.max(parseTimestampMs_(p.updatedAt), Number(p.updatedAtMs || 0), parseTimestampMs_(p.createdAt));
      if (authBaseMs > 0 && pMs > authBaseMs) planMap.set(pid, p);
    });
    merged.plans = Array.from(planMap.values());
  }


  const bestIso = (incMs >= oldMs ? (incPm.updatedAt || incPm.lastSeenAt) : (oldPm.updatedAt || oldPm.lastSeenAt)) || new Date().toISOString();
  merged.group = pmGroup;
  merged.updatedAt = bestIso;
  merged.lastSeenAt = bestIso;
  return merged;
}


function mergeFaultCalibRecord_(oldCal, incCal, calGroup) {
  if (!oldCal || typeof oldCal !== 'object') return Object.assign({}, incCal, { group: calGroup });
  if (!incCal || typeof incCal !== 'object') return Object.assign({}, oldCal, { group: calGroup });


  const nowMs = Date.now();
  const oldMs = parseTimestampMs_(oldCal.updatedAt || oldCal.lastSeenAt);
  const incMs = parseTimestampMs_(incCal.updatedAt || incCal.lastSeenAt);
  const merged = (incMs >= oldMs) ? Object.assign({}, oldCal, incCal) : Object.assign({}, incCal, oldCal);


  if ((oldCal.calibMap && typeof oldCal.calibMap === 'object') || (incCal.calibMap && typeof incCal.calibMap === 'object')) {
    const mergedMap = Object.assign({}, oldCal.calibMap || {});
    Object.keys(incCal.calibMap || {}).forEach(function(ck) {
      const cObj = incCal.calibMap[ck];
      if (!cObj || typeof cObj !== 'object') return;
      const exC = mergedMap[ck];
      const cUpd = parseTimestampMs_(cObj.updatedAt);
      const lUpd = exC ? parseTimestampMs_(exC.updatedAt) : -1;
      if (!exC || cUpd > lUpd || (cUpd === lUpd && Boolean(cObj.deleted) && !Boolean(exC.deleted))) {
        mergedMap[ck] = cObj;
      }
    });
    const cleanMap = {};
    Object.keys(mergedMap).forEach(function(ck) {
      const rec = mergedMap[ck];
      if (!rec || typeof rec !== 'object') return;
      const rMs = parseTimestampMs_(rec.updatedAt);
      if (rec.deleted && rMs > 0 && (nowMs - rMs > MAX_REGISTRY_AGE_MS)) return;
      cleanMap[ck] = rec;
    });
    merged.calibMap = cleanMap;
  }


  const bestIso = (incMs >= oldMs ? (incCal.updatedAt || incCal.lastSeenAt) : (oldCal.updatedAt || oldCal.lastSeenAt)) || new Date().toISOString();
  merged.group = calGroup;
  merged.updatedAt = bestIso;
  merged.lastSeenAt = bestIso;
  return merged;
}


function mergeJobResetMetaRecord_(oldMeta, incMeta, metaGroup) {
  if (!oldMeta || typeof oldMeta !== 'object') {
    const initCopy = Object.assign({}, incMeta, { isSystemRegistry: true, group: metaGroup });
    initCopy.lastOutageResetAtMs = getEffectiveResetCutoffForType_(initCopy, false);
    initCopy.lastFaultResetAtMs = getEffectiveResetCutoffForType_(initCopy, true);
    return initCopy;
  }
  if (!incMeta || typeof incMeta !== 'object') {
    const keepCopy = Object.assign({}, oldMeta, { isSystemRegistry: true, group: metaGroup });
    keepCopy.lastOutageResetAtMs = getEffectiveResetCutoffForType_(keepCopy, false);
    keepCopy.lastFaultResetAtMs = getEffectiveResetCutoffForType_(keepCopy, true);
    return keepCopy;
  }
  const oldRst = Number(oldMeta.lastResetAtMs || parseTimestampMs_(oldMeta.updatedAt) || 0);
  const incRst = Number(incMeta.lastResetAtMs || parseTimestampMs_(incMeta.updatedAt) || 0);
  const maxOutageMs = Math.max(getEffectiveResetCutoffForType_(oldMeta, false), getEffectiveResetCutoffForType_(incMeta, false));
  const maxFaultMs = Math.max(getEffectiveResetCutoffForType_(oldMeta, true), getEffectiveResetCutoffForType_(incMeta, true));
  const winner = (incRst >= oldRst) ? Object.assign({}, oldMeta, incMeta) : Object.assign({}, incMeta, oldMeta);
  winner.lastResetAtMs = Math.max(oldRst, incRst, maxOutageMs, maxFaultMs);
  winner.lastOutageResetAtMs = maxOutageMs;
  winner.lastFaultResetAtMs = maxFaultMs;
  winner.isSystemRegistry = true;
  winner.group = metaGroup;
  return winner;
}


function mergeDutyRosterRecord_(oldShard, incShard, shardGroup) {
  if (!oldShard || typeof oldShard !== 'object') {
    return Object.assign({}, incShard, { group: shardGroup, isSystemRegistry: true, isSystemShard: true });
  }
  if (!incShard || typeof incShard !== 'object') {
    return Object.assign({}, oldShard, { group: shardGroup, isSystemRegistry: true, isSystemShard: true });
  }
  const parseRosterPayload = function(entry) {
    const raw = entry && (entry.recordsJson || entry.payloadJson || '');
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      } catch (e) {}
    }
    return null;
  };
  const oldObj = parseRosterPayload(oldShard);
  const incObj = parseRosterPayload(incShard);
  const oldEnvMs = parseTimestampMs_(oldShard.updatedAt || oldShard.lastSeenAt);
  const incEnvMs = parseTimestampMs_(incShard.updatedAt || incShard.lastSeenAt);
  if (!oldObj || !incObj) {
    const bestRaw = (incEnvMs >= oldEnvMs) ? Object.assign({}, oldShard, incShard) : Object.assign({}, incShard, oldShard);
    bestRaw.group = shardGroup;
    bestRaw.isSystemRegistry = true;
    bestRaw.isSystemShard = true;
    return bestRaw;
  }
  const oldInnerMs = parseTimestampMs_(oldObj.updatedAt) || oldEnvMs;
  const incInnerMs = parseTimestampMs_(incObj.updatedAt) || incEnvMs;
  const incWins = incInnerMs >= oldInnerMs;
  const winObj = incWins ? incObj : oldObj;
  const loseObj = incWins ? oldObj : incObj;
  const winDays = (winObj.days && typeof winObj.days === 'object') ? winObj.days : {};
  const loseDays = (loseObj.days && typeof loseObj.days === 'object') ? loseObj.days : {};
  const winKeys = Object.keys(winDays).sort();
  const mergedDays = {};
  if (winKeys.length >= 120) {
    const oldestWinDay = winKeys[0];
    Object.keys(loseDays).forEach(function(dk) {
      if (dk < oldestWinDay) mergedDays[dk] = loseDays[dk];
    });
  }
  Object.assign(mergedDays, winDays);
  const compactKeys = Object.keys(mergedDays).sort().slice(-120);
  const compactDays = {};
  compactKeys.forEach(function(dk) { compactDays[dk] = mergedDays[dk]; });
  const bestIso = (incWins ? (incObj.updatedAt || incShard.updatedAt || incShard.lastSeenAt) : (oldObj.updatedAt || oldShard.updatedAt || oldShard.lastSeenAt)) || new Date().toISOString();
  const mergedPayload = Object.assign({}, loseObj, winObj, {
    updatedAt: winObj.updatedAt || bestIso,
    days: compactDays
  });
  const baseEnv = incWins ? Object.assign({}, oldShard, incShard) : Object.assign({}, incShard, oldShard);
  baseEnv.group = shardGroup;
  baseEnv.isSystemRegistry = true;
  baseEnv.isSystemShard = true;
  baseEnv.recordsJson = JSON.stringify(mergedPayload);
  baseEnv.updatedAt = bestIso;
  baseEnv.lastSeenAt = bestIso;
  return baseEnv;
}


function mergeJsonRecordArrayShard_(oldShard, incShard, shardGroup, maxRecordsCap, stripThumbData) {
  if (!oldShard || typeof oldShard !== 'object') {
    return Object.assign({}, incShard, { group: shardGroup, isSystemRegistry: true, isSystemShard: true });
  }
  if (!incShard || typeof incShard !== 'object') {
    return Object.assign({}, oldShard, { group: shardGroup, isSystemRegistry: true, isSystemShard: true });
  }
  const parseArr = function(entry) {
    const raw = entry && (entry.recordsJson || entry.payloadJson || '');
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      } catch (e) {}
    }
    return Array.isArray(entry && entry.records) ? entry.records : null;
  };
  const oldArr = parseArr(oldShard);
  const incArr = parseArr(incShard);
  const oldEnvMs = parseTimestampMs_(oldShard.updatedAt || oldShard.lastSeenAt);
  const incEnvMs = parseTimestampMs_(incShard.updatedAt || incShard.lastSeenAt);
  if (!Array.isArray(oldArr) || !Array.isArray(incArr)) {
    const fallback = (incEnvMs >= oldEnvMs) ? Object.assign({}, oldShard, incShard) : Object.assign({}, incShard, oldShard);
    fallback.group = shardGroup;
    fallback.isSystemRegistry = true;
    fallback.isSystemShard = true;
    return fallback;
  }
  const nowMs = Date.now();
  const byId = {};
  const ingest = function(list) {
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object' || !rec.id) continue;
      const rid = String(rec.id);
      const prev = byId[rid];
      if (!prev) {
        byId[rid] = rec;
        continue;
      }
      const prevMs = parseTimestampMs_(prev.updatedAt || prev.createdAt);
      const nextMs = parseTimestampMs_(rec.updatedAt || rec.createdAt);
      const nextDel = Boolean(rec._deleted || rec.deleted);
      const prevDel = Boolean(prev._deleted || prev.deleted);
      if (nextMs > prevMs || (nextMs === prevMs && (nextDel || !prevDel))) {
        byId[rid] = rec;
      }
    }
  };
  ingest(oldArr);
  ingest(incArr);
  const mergedList = [];
  Object.keys(byId).forEach(function(rid) {
    const item = byId[rid];
    const itemMs = parseTimestampMs_(item.updatedAt || item.createdAt);
    if ((item._deleted || item.deleted) && itemMs > 0 && (nowMs - itemMs > MAX_REGISTRY_AGE_MS)) return;
    if (stripThumbData && (item.photoThumbDataUrl || item.photoDataUrl)) {
      const cleanCopy = Object.assign({}, item);
      delete cleanCopy.photoThumbDataUrl;
      delete cleanCopy.photoDataUrl;
      mergedList.push(cleanCopy);
    } else {
      mergedList.push(item);
    }
  });
  mergedList.sort(function(a, b) {
    return parseTimestampMs_(b.updatedAt || b.createdAt) - parseTimestampMs_(a.updatedAt || a.createdAt);
  });
  const cap = Number(maxRecordsCap) > 0 ? Number(maxRecordsCap) : 250;
  const sliced = mergedList.slice(0, cap);
  const bestIso = (incEnvMs >= oldEnvMs ? (incShard.updatedAt || incShard.lastSeenAt) : (oldShard.updatedAt || oldShard.lastSeenAt)) || new Date().toISOString();
  const mergedEnv = (incEnvMs >= oldEnvMs) ? Object.assign({}, oldShard, incShard) : Object.assign({}, incShard, oldShard);
  mergedEnv.group = shardGroup;
  mergedEnv.isSystemRegistry = true;
  mergedEnv.isSystemShard = true;
  mergedEnv.recordsJson = JSON.stringify(sliced);
  mergedEnv.updatedAt = bestIso;
  mergedEnv.lastSeenAt = bestIso;
  return mergedEnv;
}


function mergeStateObjects_(oldState, incReg, reopenedMap, targetGroup, activeServerJobKeysOpt) {
  const base = oldState || {};
  const inc = incReg || {};
  const normTarget = targetGroup ? (normalizePeaGroupNameServer_(targetGroup) || 'กฟส.บึง') : '';


  const oldLocs = normTarget ? filterTechLocationsForGroup_(base.techLocations || {}, normTarget) : (base.techLocations || {});
  const newLocs = normTarget ? filterTechLocationsForGroup_(inc.techLocations || {}, normTarget) : (inc.techLocations || {});
  const mergedLocs = Object.assign({}, oldLocs);


  Object.keys(newLocs).forEach(function(k) {
    if (k === REGISTRY_LOC_KEY) return;
    const inItem = newLocs[k];
    if (!inItem || typeof inItem !== 'object') return;


    if (String(k).indexOf(PM_LOC_PREFIX) === 0) {
      const pmGrp = normalizePeaGroupNameServer_(k.substring(PM_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const pmKey = PM_LOC_PREFIX + pmGrp;
      mergedLocs[pmKey] = mergePmScheduleRecord_(mergedLocs[pmKey], inItem, pmGrp);
      return;
    }


    if (String(k).indexOf(CALIB_LOC_PREFIX) === 0) {
      const calGrp = normalizePeaGroupNameServer_(k.substring(CALIB_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const calKey = CALIB_LOC_PREFIX + calGrp;
      mergedLocs[calKey] = mergeFaultCalibRecord_(mergedLocs[calKey], inItem, calGrp);
      return;
    }


    if (String(k).indexOf(JOB_RESET_META_PREFIX) === 0) {
      const rstGrp = normalizePeaGroupNameServer_(k.substring(JOB_RESET_META_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const rstKey = JOB_RESET_META_PREFIX + rstGrp;
      mergedLocs[rstKey] = mergeJobResetMetaRecord_(mergedLocs[rstKey], inItem, rstGrp);
      return;
    }


    if (String(k).indexOf(DUTY_ROSTER_LOC_PREFIX) === 0) {
      const dutyGrp = normalizePeaGroupNameServer_(k.substring(DUTY_ROSTER_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const dutyKey = DUTY_ROSTER_LOC_PREFIX + dutyGrp;
      mergedLocs[dutyKey] = mergeDutyRosterRecord_(mergedLocs[dutyKey], inItem, dutyGrp);
      return;
    }


    if (String(k).indexOf(GRID_SAFETY_LOC_PREFIX) === 0) {
      const safeGrp = normalizePeaGroupNameServer_(k.substring(GRID_SAFETY_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const safeKey = GRID_SAFETY_LOC_PREFIX + safeGrp;
      mergedLocs[safeKey] = mergeJsonRecordArrayShard_(mergedLocs[safeKey], inItem, safeGrp, 400, false);
      return;
    }


    if (String(k).indexOf(KYT_LOC_PREFIX) === 0) {
      const kytGrp = normalizePeaGroupNameServer_(k.substring(KYT_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const kytKey = KYT_LOC_PREFIX + kytGrp;
      mergedLocs[kytKey] = mergeJsonRecordArrayShard_(mergedLocs[kytKey], inItem, kytGrp, 250, true);
      return;
    }


    if (String(k).indexOf(LINE_PATROL_LOC_PREFIX) === 0) {
      const ptlGrp = normalizePeaGroupNameServer_(k.substring(LINE_PATROL_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const ptlKey = LINE_PATROL_LOC_PREFIX + ptlGrp;
      mergedLocs[ptlKey] = mergeJsonRecordArrayShard_(mergedLocs[ptlKey], inItem, ptlGrp, 200, true);
      return;
    }


    if (String(k).indexOf(SHIFT_HANDOVER_LOC_PREFIX) === 0) {
      const shfGrp = normalizePeaGroupNameServer_(k.substring(SHIFT_HANDOVER_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const shfKey = SHIFT_HANDOVER_LOC_PREFIX + shfGrp;
      mergedLocs[shfKey] = mergeJsonRecordArrayShard_(mergedLocs[shfKey], inItem, shfGrp, 150, false);
      return;
    }


    if (String(k).indexOf(MAT_CATALOG_LOC_PREFIX) === 0) {
      const matGrp = normalizePeaGroupNameServer_(k.substring(MAT_CATALOG_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const matKey = MAT_CATALOG_LOC_PREFIX + matGrp;
      mergedLocs[matKey] = mergeMaterialCatalogShardServer_(mergedLocs[matKey], inItem, matGrp);
      return;
    }


    if (String(k).indexOf(BRANCH_PREFS_LOC_PREFIX) === 0) {
      const prfGrp = normalizePeaGroupNameServer_(k.substring(BRANCH_PREFS_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const prfKey = BRANCH_PREFS_LOC_PREFIX + prfGrp;
      mergedLocs[prfKey] = mergeBranchPrefsShardServer_(mergedLocs[prfKey], inItem, prfGrp);
      return;
    }


    if (String(k).indexOf(AUDIT_TRAIL_LOC_PREFIX) === 0) {
      const audGrp = normalizePeaGroupNameServer_(k.substring(AUDIT_TRAIL_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง';
      const audKey = AUDIT_TRAIL_LOC_PREFIX + audGrp;
      mergedLocs[audKey] = mergeJsonRecordArrayShard_(mergedLocs[audKey], inItem, audGrp, 400, false);
      return;
    }

    if (String(k).indexOf(PRIV_MQTT_LOC_PREFIX) === 0) {
      const isGlobalMqtt = (k === PRIV_MQTT_GLOBAL_KEY);
      const mqGrp = isGlobalMqtt ? '__ALL__' : (normalizePeaGroupNameServer_(k.substring(PRIV_MQTT_LOC_PREFIX.length)) || normTarget || 'กฟส.บึง');
      const mqKey = isGlobalMqtt ? PRIV_MQTT_GLOBAL_KEY : (PRIV_MQTT_LOC_PREFIX + mqGrp);
      const exMq = mergedLocs[mqKey];
      const inMqMs = parseTimestampMs_(inItem.updatedAt || inItem.lastSeenAt);
      const exMqMs = exMq ? parseTimestampMs_(exMq.updatedAt || exMq.lastSeenAt) : -1;
      const winMq = (!exMq || inMqMs >= exMqMs) ? Object.assign({}, exMq || {}, inItem) : Object.assign({}, inItem, exMq);
      winMq.group = mqGrp;
      winMq.isSystemRegistry = true;
      winMq.isSystemShard = true;
      mergedLocs[mqKey] = winMq;
      return;
    }


    const exItem = mergedLocs[k];
    if (!exItem || typeof exItem !== 'object') {
      mergedLocs[k] = inItem;
      return;
    }
    const inTime = parseTimestampMs_(inItem.lastSeenAt || inItem.updatedAt);
    const exTime = parseTimestampMs_(exItem.lastSeenAt || exItem.updatedAt);
    const bestBase = (inTime >= exTime) ? Object.assign({}, exItem, inItem) : Object.assign({}, inItem, exItem);
    const exNavTime = getNavTimeMs_(exItem.activeEquipNav), inNavTime = getNavTimeMs_(inItem.activeEquipNav);
    if (inNavTime >= exNavTime && inItem.activeEquipNav) bestBase.activeEquipNav = inItem.activeEquipNav;
    else if (exItem.activeEquipNav) bestBase.activeEquipNav = exItem.activeEquipNav;
    mergedLocs[k] = bestBase;
  });


  const oldCancelReg = (base.techLocations && base.techLocations[REGISTRY_LOC_KEY]) || {};
  const newCancelReg = (inc.techLocations && inc.techLocations[REGISTRY_LOC_KEY]) || {};
  const rawEquipCancel = Object.assign({}, oldCancelReg.equipCancelMap || {});
  Object.keys(newCancelReg.equipCancelMap || {}).forEach(function(ck) {
    const val = Number(newCancelReg.equipCancelMap[ck] || 0);
    if (val > Number(rawEquipCancel[ck] || 0)) rawEquipCancel[ck] = val;
  });
  const rawJobCancel = Object.assign({}, oldCancelReg.jobCancelMap || {});
  Object.keys(newCancelReg.jobCancelMap || {}).forEach(function(jk) {
    const incVal = newCancelReg.jobCancelMap[jk];
    if (incVal && (!rawJobCancel[jk] || parseTimestampMs_(incVal) >= parseTimestampMs_(rawJobCancel[jk]))) rawJobCancel[jk] = incVal;
  });


  const prunedLocs = pruneTechLocationsMap_(mergedLocs);
  prunedLocs[REGISTRY_LOC_KEY] = {
    isSystemRegistry: true,
    updatedAt: new Date().toISOString(),
    equipCancelMap: pruneCancelMap_(rawEquipCancel),
    jobCancelMap: pruneCancelMap_(rawJobCancel)
  };


  // แยกเกณฑ์เวลาตัดยอด Outage และ Fault ออกจากกันอย่างอิสระ ป้องกันงานเก่าก่อนล้างยอดเด้งกลับเข้า closedJobsMap
  const activeResetMeta = normTarget ? prunedLocs[JOB_RESET_META_PREFIX + normTarget] : null;
  const outageResetCutoffMs = getEffectiveResetCutoffForType_(activeResetMeta, false);
  const faultResetCutoffMs = getEffectiveResetCutoffForType_(activeResetMeta, true);


  const rawMergedClosed = {};
  [
    { map: base.closedReports || {}, isInc: false },
    { map: base.closedJobsMap || {}, isInc: false },
    { map: inc.closedReports || {}, isInc: true },
    { map: inc.closedJobsMap || {}, isInc: true }
  ].forEach(function(entry) {
    Object.keys(entry.map).forEach(function(rk) {
      const cand = entry.map[rk];
      if (!cand || typeof cand !== 'object') return;
      const isActivePendingOnServer = Boolean(activeServerJobKeysOpt && activeServerJobKeysOpt[rk]);
      if (entry.isInc && !rawMergedClosed[rk] && !isActivePendingOnServer) {
        const isFaultKey = /^\d{4}-\d{2}-\d{2}T/.test(rk);
        const typeCutoffMs = isFaultKey ? faultResetCutoffMs : outageResetCutoffMs;
        const candMs = parseTimestampMs_(cand.updatedAt);
        if (typeCutoffMs > 0 && candMs > 0 && candMs < (typeCutoffMs - 1500)) return;
      }
      const ex = rawMergedClosed[rk];
      if (!ex || parseTimestampMs_(cand.updatedAt) >= parseTimestampMs_(ex.updatedAt)) rawMergedClosed[rk] = cand;
    });
  });


  if (reopenedMap && typeof reopenedMap === 'object') {
    Object.keys(reopenedMap).forEach(function(rk) {
      const closedRep = rawMergedClosed[rk];
      if (closedRep && parseTimestampMs_(reopenedMap[rk]) > parseTimestampMs_(closedRep.updatedAt)) delete rawMergedClosed[rk];
    });
  }


  const rawMergedDeleted = {};
  [base.deletedJobsMap || {}, inc.deletedJobsMap || {}].forEach(function(srcDel) {
    Object.keys(srcDel).forEach(function(rk) {
      if (!srcDel[rk]) return;
      const ms = (srcDel[rk] === true) ? Date.now() : (parseTimestampMs_(srcDel[rk]) || Date.now());
      if (!rawMergedDeleted[rk] || ms > parseTimestampMs_(rawMergedDeleted[rk])) rawMergedDeleted[rk] = ms;
    });
  });


  const mergedClosed = pruneAgedRegistry_(rawMergedClosed, true);
  const mergedDeletedJobs = pruneAgedRegistry_(rawMergedDeleted, false);
  Object.keys(mergedDeletedJobs).forEach(function(delKey) { delete mergedClosed[delKey]; });


  return {
    migratedFromMaster: true,
    techLocations: prunedLocs,
    closedJobsMap: mergedClosed,
    deletedJobsMap: mergedDeletedJobs,
    lastSheetWriteMs: base.lastSheetWriteMs || Date.now(),
    updatedAt: new Date().toISOString()
  };
}


function mergePinsObjects_(oldPins, incReg) {
  const base = oldPins || {};
  const inc = incReg || {};
  const nowMs = Date.now();
  const mergedDelPins = Object.assign({}, base.deletedElectricEquipmentMap || {});
  if (!inc._keepDelPins && inc.deletedElectricEquipmentMap && typeof inc.deletedElectricEquipmentMap === 'object') {
    Object.keys(inc.deletedElectricEquipmentMap).forEach(function(pid) {
      const inDel = inc.deletedElectricEquipmentMap[pid];
      if (!mergedDelPins[pid] || parseTimestampMs_(inDel) >= parseTimestampMs_(mergedDelPins[pid])) mergedDelPins[pid] = inDel;
    });
  }
  Object.keys(mergedDelPins).forEach(function(pid) {
    const dMs = parseTimestampMs_(mergedDelPins[pid]);
    if (dMs > 0 && (nowMs - dMs > MAX_REGISTRY_AGE_MS)) delete mergedDelPins[pid];
  });


  let finalPins = Array.isArray(base.electricEquipmentPins) ? base.electricEquipmentPins : [];
  if (!inc._keepPins && Array.isArray(inc.electricEquipmentPins)) {
    const pinMap = new Map();
    finalPins.concat(inc.electricEquipmentPins).forEach(function(p) {
      if (!p || !p.id) return;
      const pinMs = parseTimestampMs_(p.updatedAt);
      if (mergedDelPins[p.id]) {
        if (pinMs <= parseTimestampMs_(mergedDelPins[p.id])) return;
        delete mergedDelPins[p.id];
      }
      const ex = pinMap.get(p.id);
      if (!ex || parseTimestampMs_(p.updatedAt) >= parseTimestampMs_(ex.updatedAt)) pinMap.set(p.id, p);
    });
    finalPins = Array.from(pinMap.values());
  } else {
    finalPins = finalPins.filter(function(p) {
      return p && p.id && (!mergedDelPins[p.id] || parseTimestampMs_(p.updatedAt) > parseTimestampMs_(mergedDelPins[p.id]));
    });
  }


  const activePinTimeMap = new Map();
  finalPins.forEach(function(p) { if (p && p.id) activePinTimeMap.set(p.id, parseTimestampMs_(p.updatedAt)); });
  const clearedTs = Math.max(Number(base.clearedAuditLogsTimestamp || 0), Number(inc.clearedAuditLogsTimestamp || 0));
  let finalAuditLogs = Array.isArray(base.deletedEquipAuditLogs) ? base.deletedEquipAuditLogs : [];
  if (!inc._keepAuditLogs && Array.isArray(inc.deletedEquipAuditLogs)) finalAuditLogs = finalAuditLogs.concat(inc.deletedEquipAuditLogs);


  const logMap = new Map();
  finalAuditLogs.forEach(function(log) {
    if (!log || !log.logId) return;
    const delMs = parseTimestampMs_(log.deletedAt);
    if ((clearedTs > 0 && delMs <= clearedTs) || (log.pinId && activePinTimeMap.has(log.pinId) && activePinTimeMap.get(log.pinId) > delMs)) return;
    logMap.set(log.logId, log);
  });
  const sortedLogs = Array.from(logMap.values()).sort(function(a, b) { return parseTimestampMs_(b.deletedAt) - parseTimestampMs_(a.deletedAt); }).slice(0, 60);
  const candidate = {
    electricEquipmentPins: finalPins,
    deletedElectricEquipmentMap: mergedDelPins,
    deletedEquipAuditLogs: sortedLogs,
    clearedAuditLogsTimestamp: clearedTs,
    updatedAt: base.updatedAt || new Date().toISOString()
  };
  if (!arePinsSemanticallyEqual_(base, candidate)) candidate.updatedAt = new Date().toISOString();
  return candidate;
}


function mergeBackupsObjects_(oldBackups, incBackups, replaceAllKeys) {
  if (replaceAllKeys) {
    const nextMap = {};
    Object.keys(incBackups || {}).forEach(function(grp) { if (grp && incBackups[grp]) nextMap[grp] = incBackups[grp]; });
    return nextMap;
  }
  const merged = Object.assign({}, oldBackups || {});
  Object.keys(incBackups || {}).forEach(function(grp) {
    const rB = incBackups[grp], lB = merged[grp];
    if (rB && (!lB || parseTimestampMs_(rB.updatedAt) >= parseTimestampMs_(lB.updatedAt))) merged[grp] = rB;
  });
  return merged;
}


function mergeMeterFormStateServer_(oldM, newM) {
  if (!oldM && !newM) return undefined;
  if (!oldM || typeof oldM !== 'object') return newM;
  if (!newM || typeof newM !== 'object') return oldM;


  const oldTs = Number(oldM.updatedAt || 0);
  const newTs = Number(newM.updatedAt || 0);
  const primary = (newTs >= oldTs) ? newM : oldM;
  const secondary = (newTs >= oldTs) ? oldM : newM;


  const primaryMissingBase = (primary.hasBaseJobLoaded === false);
  const autoDateIds = { docDateInput: true, shiftDateInput: true };
  const mergedFields = Object.assign({}, secondary.fields || {});


  Object.keys(primary.fields || {}).forEach(function(fid) {
    const pVal = primary.fields[fid];
    if (pVal === undefined || pVal === null) return;
    const existingVal = mergedFields[fid] ? String(mergedFields[fid]).trim() : '';
    if (primaryMissingBase && existingVal) {
      if (!String(pVal).trim() || (secondary.hasBaseJobLoaded !== false && autoDateIds[fid])) return;
    }
    mergedFields[fid] = pVal;
  });


  ['newPeaInput', 'startUnitInput', 'causeOtherInput', 'docNoInput', 'name-sig1', 'name-sig2', 'name-sig3', 'name-sig4'].forEach(function(fid) {
    if ((!mergedFields[fid] || !String(mergedFields[fid]).trim()) && secondary.fields && secondary.fields[fid]) {
      mergedFields[fid] = secondary.fields[fid];
    }
  });


  const mergedChecks = (primaryMissingBase && secondary.hasBaseJobLoaded !== false)
    ? Object.assign({}, primary.checks || {}, secondary.checks || {})
    : Object.assign({}, secondary.checks || {}, primary.checks || {});


  const mergedSigs = {};
  ['sig1', 'sig2', 'sig3', 'sig4'].forEach(function(slot) {
    const sOld = oldM.sigs && oldM.sigs[slot];
    const sNew = newM.sigs && newM.sigs[slot];
    if (sOld && sNew) {
      mergedSigs[slot] = (Number(sNew.ts || 0) >= Number(sOld.ts || 0)) ? sNew : sOld;
    } else if (sNew || sOld) {
      mergedSigs[slot] = sNew || sOld;
    }
  });


  const hasBaseLoaded = (oldM.hasBaseJobLoaded !== false && Boolean(oldM.fields)) ||
                        (newM.hasBaseJobLoaded !== false && Boolean(newM.fields));


  return {
    office: primary.office || secondary.office || 'กฟส.บึง',
    jobFingerprint: primary.jobFingerprint || secondary.jobFingerprint || '',
    hasBaseJobLoaded: hasBaseLoaded,
    fields: mergedFields,
    checks: mergedChecks,
    sigs: mergedSigs,
    updatedAt: Math.max(oldTs, newTs) || Date.now()
  };
}


function isFirstTimestampAtLeastSecond_(tsA, tsB) {
  const msA = parseTimestampMs_(tsA);
  const msB = parseTimestampMs_(tsB);
  if (msA > 0 || msB > 0) return msA >= msB;
  return String(tsA || '').trim() >= String(tsB || '').trim();
}


function isFirstTimestampStrictlyAfterSecond_(tsA, tsB) {
  const msA = parseTimestampMs_(tsA);
  const msB = parseTimestampMs_(tsB);
  if (msA > 0 || msB > 0) return msA > msB;
  return String(tsA || '').trim() > String(tsB || '').trim();
}


function mergeSingleJobRecord_(oldJob, newJob) {
  if (!oldJob) return newJob;
  if (!newJob) return oldJob;
  const TECH_SEP = '\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---';


  let bestReport = undefined;
  if (oldJob.techReport && newJob.techReport) {
    bestReport = isFirstTimestampAtLeastSecond_(newJob.techReport.updatedAt, oldJob.techReport.updatedAt)
      ? newJob.techReport
      : oldJob.techReport;
  } else {
    bestReport = newJob.techReport || oldJob.techReport;
  }


  const oldReopen = String(oldJob.reopenedAt || '').trim();
  const newReopen = String(newJob.reopenedAt || '').trim();
  const latestReopen = (oldReopen && newReopen)
    ? (isFirstTimestampAtLeastSecond_(newReopen, oldReopen) ? newReopen : oldReopen)
    : (newReopen || oldReopen);


  if (latestReopen && (!bestReport || !bestReport.updatedAt || isFirstTimestampStrictlyAfterSecond_(latestReopen, bestReport.updatedAt))) {
    bestReport = undefined;
  }


  const oldCancel = String(oldJob.navCancelledAt || '').trim();
  const newCancel = String(newJob.navCancelledAt || '').trim();
  const latestCancel = (oldCancel && newCancel)
    ? (isFirstTimestampAtLeastSecond_(newCancel, oldCancel) ? newCancel : oldCancel)
    : (newCancel || oldCancel);


  let bestNav = undefined;
  if (oldJob.techNav && newJob.techNav) {
    const oldNavMs = parseTimestampMs_(oldJob.techNav.updatedAt) || getNavTimeMs_(oldJob.techNav);
    const newNavMs = parseTimestampMs_(newJob.techNav.updatedAt) || getNavTimeMs_(newJob.techNav);
    if (oldNavMs > 0 || newNavMs > 0) {
      bestNav = (newNavMs >= oldNavMs) ? newJob.techNav : oldJob.techNav;
    } else {
      bestNav = (String(newJob.techNav.updatedAt || '') >= String(oldJob.techNav.updatedAt || '')) ? newJob.techNav : oldJob.techNav;
    }
  } else {
    bestNav = newJob.techNav || oldJob.techNav;
  }


  const bestNavEffectiveTs = bestNav ? (bestNav.updatedAt || getNavTimeMs_(bestNav)) : '';
  const isDone = Boolean(bestReport && String(bestReport.status || '').indexOf('เสร็จสิ้น') !== -1);
  const repBeatNav = Boolean(bestReport && bestReport.updatedAt && (!bestNav || !bestNavEffectiveTs || isFirstTimestampAtLeastSecond_(bestReport.updatedAt, bestNavEffectiveTs)));
  const cancelBeatNav = Boolean(latestCancel && (!bestNav || !bestNavEffectiveTs || isFirstTimestampAtLeastSecond_(latestCancel, bestNavEffectiveTs)));
  if (isDone || repBeatNav || cancelBeatNav) bestNav = undefined;


  const oldEdMs = parseTimestampMs_(oldJob.editedAt), newEdMs = parseTimestampMs_(newJob.editedAt);
  const preferOldCore = (oldEdMs > newEdMs) || (Boolean(newJob.restoredAtMs) && oldEdMs >= newEdMs);
  const coreSource = preferOldCore ? oldJob : newJob;
  const merged = preferOldCore ? Object.assign({}, newJob, oldJob) : Object.assign({}, oldJob, newJob);
  const baseFormatted = String(coreSource.formattedText || merged.formattedText || '').split(TECH_SEP)[0];


  const mergedMeterState = mergeMeterFormStateServer_(oldJob.meterFormState, newJob.meterFormState);
  if (mergedMeterState) merged.meterFormState = mergedMeterState;
  else delete merged.meterFormState;


  if (bestReport) {
    merged.techReport = Object.assign({}, bestReport);
    delete merged.techReport.needsMainSync;
    const repSrc = (bestReport === oldJob.techReport && bestReport !== newJob.techReport) ? oldJob : newJob;
    const altSrc = (repSrc === oldJob) ? newJob : oldJob;
    const repTxt = String(repSrc.formattedText || ''), altTxt = String(altSrc.formattedText || '');
    const techTail = repTxt.indexOf(TECH_SEP) !== -1 ? repTxt.split(TECH_SEP)[1] : (altTxt.indexOf(TECH_SEP) !== -1 ? altTxt.split(TECH_SEP)[1] : '');
    merged.formattedText = techTail ? (baseFormatted + TECH_SEP + techTail) : baseFormatted;
    if (bestReport.fieldGps && bestReport.fieldGps !== '-' && (!merged.gps || merged.gps === '-' || parseTimestampMs_(bestReport.updatedAt) >= Math.max(oldEdMs, newEdMs))) {
      merged.gps = bestReport.fieldGps;
    }
  } else {
    delete merged.techReport;
    merged.formattedText = baseFormatted;
  }


  if (bestNav) { merged.techNav = Object.assign({}, bestNav); delete merged.techNav.needsMainSync; } else delete merged.techNav;
  if (latestReopen) merged.reopenedAt = latestReopen; else delete merged.reopenedAt;
  if (latestCancel) merged.navCancelledAt = latestCancel; else delete merged.navCancelledAt;
  const keepMeterKey = oldJob.meterKey || newJob.meterKey;
  if (keepMeterKey) merged.meterKey = keepMeterKey;
  delete merged.pendingInitialUpload;
  delete merged.restoredAtMs;
  return merged;
}


function getJobUniqueKey_(job) {
  if (!job || typeof job !== 'object') return '';
  if (job.jobType === 'tech_loc' || job.dateTimeSaved === 'TECH_LOC_REGISTRY') return 'TECH_LOC_REGISTRY';
  const isFault = (job.jobType === 'fault');
  const rawKey = isFault ? (job.timestamp || '') : (job.dateTimeSaved || job.timestamp || '');
  return rawKey ? ((isFault ? 'F_' : 'O_') + String(rawKey)) : '';
}


function getRawJobKey_(job) {
  if (!job || typeof job !== 'object') return '';
  return job.jobType === 'fault' ? String(job.timestamp || '') : String(job.dateTimeSaved || job.timestamp || '');
}


function getNavTimeMs_(navObj) {
  if (!navObj || typeof navObj !== 'object') return 0;
  return Math.max(Number(navObj.departTimestamp || 0) || 0, parseTimestampMs_(navObj.updatedAt), Number(navObj.cancelledAtMs || 0) || 0);
}


// ============================================================================
// 🔒 จัดการบัญชี Users (Lock-Guarded), Sheet I/O (_encFp Memo) & Gzip Atomic Cache
// ============================================================================


const ENCRYPTED_SHEET_ROW_MEMO_ = {};
const MAX_ENC_ROW_MEMO_KEYS_ = 2500;
let ENC_ROW_MEMO_COUNT_ = 0;


function shouldUseRowEncMemo_(sheetName) {
  return sheetName === SHEET_JOBS || sheetName === SHEET_TX_LOAD || sheetName === SHEET_BACKUPS;
}


function putEncRowMemo_(memoKey, fp, chunks) {
  if (!ENCRYPTED_SHEET_ROW_MEMO_[memoKey]) {
    if (ENC_ROW_MEMO_COUNT_ >= MAX_ENC_ROW_MEMO_KEYS_) {
      const allKeys = Object.keys(ENCRYPTED_SHEET_ROW_MEMO_);
      for (let i = 0; i < 600 && i < allKeys.length; i++) {
        delete ENCRYPTED_SHEET_ROW_MEMO_[allKeys[i]];
        ENC_ROW_MEMO_COUNT_--;
      }
    }
    ENC_ROW_MEMO_COUNT_++;
  }
  ENCRYPTED_SHEET_ROW_MEMO_[memoKey] = { fp: fp, chunks: chunks };
}


// คำนวณลายนิ้วมือ 128-bit ผูกกับกุญแจลับ Master เพื่อเช็กว่าแถวใดในชีตยังไม่เปลี่ยนแปลง (ไม่ต้องเข้ารหัส ChaCha20 ซ้ำทั้ง 1,000 แถว)
function computeKeyedRecordFp_(plainJsonStr) {
  const sk = getPiiSubkeys_();
  const w = sk.encWords;
  const s = String(plainJsonStr || '');
  const len = s.length;
  let h0 = (w[0] ^ 0x811c9dc5 ^ len) >>> 0;
  let h1 = (w[1] ^ 0x9e3779b9 ^ len) >>> 0;
  let h2 = (w[2] ^ 0x85ebca6b ^ len) >>> 0;
  let h3 = (w[3] ^ 0xc2b2ae35 ^ len) >>> 0;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    h0 = Math.imul(h0 ^ c, 0x01000193) >>> 0;
    h1 = Math.imul(h1 ^ (c + i), 0x85ebca77) >>> 0;
    h2 = (rotl32Pii_(h2 ^ c, 13) + 0x9e3779b1) >>> 0;
    h3 = (rotl32Pii_(h3 + c, 17) ^ 0xc2b2ae3d) >>> 0;
  }
  h0 = Math.imul(h0 ^ (h2 >>> 15) ^ w[4], 0x85ebca6b) >>> 0;
  h1 = Math.imul(h1 ^ (h3 >>> 13) ^ w[5], 0xc2b2ae35) >>> 0;
  h2 = Math.imul(h2 ^ (h0 >>> 16) ^ w[6], 0x27d4eb2f) >>> 0;
  h3 = Math.imul(h3 ^ (h1 >>> 16) ^ w[7], 0x165667b1) >>> 0;
  return [h0, h1, h2, h3].map(function(v) {
    return ('00000000' + (v >>> 0).toString(16)).slice(-8);
  }).join('');
}


function hashPasswordSha256_(rawPassword, saltOverrideOpt) {
  const str = String(rawPassword || '').trim();
  if (!str || str.indexOf('sha256$') === 0) return str;
  if (/^sha256:[a-f0-9]{64}$/i.test(str)) return 'sha256:' + str.slice(7).toLowerCase();
  const activeSalt = String(saltOverrideOpt || getEffectivePasswordSalt_());
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, activeSalt + '::' + str, Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    const b = digest[i] < 0 ? digest[i] + 256 : digest[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return 'sha256$' + hex;
}


function computePlainSha256HexServer_(plainText) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(plainText || ''), Utilities.Charset.UTF_8);
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    const b = digest[i] < 0 ? digest[i] + 256 : digest[i];
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}


function verifyPasswordMatch_(inputPlainPass, storedPass) {
  const inputTrim = String(inputPlainPass || '').trim(), storedTrim = String(storedPass || '').trim();
  if (!inputTrim || !storedTrim) return false;
  if (storedTrim.indexOf('sha256$') === 0) {
    const effSalt = getEffectivePasswordSalt_();
    if (constantTimeEqualStr_(hashPasswordSha256_(inputTrim, effSalt), storedTrim)) return true;
    if (effSalt !== PASSWORD_SALT && constantTimeEqualStr_(hashPasswordSha256_(inputTrim, PASSWORD_SALT), storedTrim)) return true;
    return false;
  }
  if (storedTrim.toLowerCase().indexOf('sha256:') === 0) {
    const expectedHex = storedTrim.slice(7).toLowerCase();
    return constantTimeEqualStr_(computePlainSha256HexServer_(inputTrim), expectedHex);
  }
  return constantTimeEqualStr_(inputTrim, storedTrim);
}


function sanitizeUsersForClient_(usersArray) {
  if (!Array.isArray(usersArray)) return [];
  return usersArray.map(function(u) {
    const p = parseRoleString_(u && u.role);
    return {
      username: u.username,
      password: '',
      role: p.role + '::::' + p.displayName
    };
  });
}


function parseRoleString_(rawRole) {
  const parts = String(rawRole || 'user').split('::');
  return { role: (parts[0] || 'user').trim(), sessionToken: (parts[1] || '').trim(), displayName: (parts[2] || '').trim() };
}


function resolveSafeSessionToken_(oldRoleRaw, newRoleRaw) {
  const oldP = parseRoleString_(oldRoleRaw), newP = parseRoleString_(newRoleRaw);
  if (oldP.role !== newP.role) return newP.sessionToken || ('reset_' + Date.now());
  if (!newP.sessionToken) return oldP.sessionToken || '';
  if (!oldP.sessionToken || newP.sessionToken === oldP.sessionToken) return newP.sessionToken;
  const mOld = oldP.sessionToken.match(/^(?:st1|sess|reset)_(\d{11,15})/), mNew = newP.sessionToken.match(/^(?:st1|sess|reset)_(\d{11,15})/);
  if (mOld && mNew) return Number(mNew[1]) >= Number(mOld[1]) ? newP.sessionToken : oldP.sessionToken;
  return newP.sessionToken;
}


function normalizeAccountUsernameServer_(rawUsername) {
  const s = String(rawUsername || '').trim().replace(/\s+/g, ' ');
  if (!s || s.toLowerCase() === 'admin') return s;
  const peaMatch = s.match(/^(.*?)\s*(กฟ[ก-ฮ]{1,3}\.?.*)$/);
  return (peaMatch && peaMatch[1].trim()) ? (peaMatch[1].trim() + ' ' + normalizePeaGroupNameServer_(peaMatch[2])) : s;
}


function getUserGroupNameServer_(username, strictPeaPrefixOnly) {
  if (!username) return '';
  const cleaned = String(username).replace(/\([^)]*\)/g, ' ').trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.toLowerCase() === 'admin') return '';
  const peaMatch = cleaned.match(/(กฟ[ก-ฮ]{1,3}\.?.*)$/);
  if (peaMatch) return normalizePeaGroupNameServer_(peaMatch[1]);
  if (strictPeaPrefixOnly) return '';
  const numMatch = cleaned.match(/^(\d{3,12})\s+([ก-๙a-zA-Z].*)$/);
  if (numMatch && !/^(?:นาย|นาง|น\.ส\.|นางสาว|คุณ|ช่าง)/.test(numMatch[2])) return normalizePeaGroupNameServer_(numMatch[2]);
  const idMatch = cleaned.match(/^([a-zA-Z0-9_.-]+)\s+(.+)$/);
  if (idMatch && !/^(?:นาย|นาง|น\.ส\.|นางสาว|คุณ|ช่าง)/.test(idMatch[2])) return normalizePeaGroupNameServer_(idMatch[2]);
  return '';
}


function getUserBaseIdServer_(username) {
  if (!username) return '';
  const s = String(username).replace(/\([^)]*\)/g, ' ').trim();
  const withoutPea = s.split(/\s+/)[0].replace(/(กฟ[ก-ฮ]{1,3}\.?.*)$/, '').trim();
  if (!withoutPea) return s.toLowerCase();
  const numMatch = withoutPea.match(/^(\d{3,12})/);
  return (numMatch ? numMatch[1] : withoutPea).toLowerCase();
}


function isUsernameMatchingServer_(inputUser, accountUser) {
  if (!inputUser || !accountUser) return false;
  const inTrim = String(inputUser).trim().toLowerCase(), accTrim = String(accountUser).trim().toLowerCase();
  if (inTrim === accTrim) return true;
  const inBase = getUserBaseIdServer_(inputUser), accBase = getUserBaseIdServer_(accountUser);
  if (!inBase || !accBase || inBase !== accBase) return false;
  const inGroup = getUserGroupNameServer_(inputUser, false).toLowerCase(), accGroup = getUserGroupNameServer_(accountUser, false).toLowerCase();
  return !(inGroup && accGroup && inGroup !== accGroup);
}


function getUsersData_() {
  const cachedUsers = getLargeCache_('PEA_V65_USERS');
  if (cachedUsers && Array.isArray(cachedUsers)) return cachedUsers;


  const workerMode = isWorkerNode_();
  const ss = getMasterSpreadsheet_();
  let sheet = ss.getSheetByName(SHEET_USERS);
  if (!sheet) {
    if (!workerMode) {
      const initLock = LockService.getScriptLock();
      const heldInit = initLock.hasLock();
      const gotInit = heldInit ? false : initLock.tryLock(3000);
      if (heldInit || gotInit) {
        try {
          sheet = ss.getSheetByName(SHEET_USERS);
          if (!sheet) {
            sheet = ss.insertSheet(SHEET_USERS);
            const initRange = sheet.getRange(1, 1, 2, 3);
            initRange.setNumberFormat('@');
            initRange.setValues([['username', 'password', 'role'], ['admin', hashPasswordSha256_('1234'), 'admin::']]);
            HAS_DIRTY_SHEET_WRITES_ = true;
            if (gotInit) flushDirtySheetsSafe_();
          }
        } finally {
          if (gotInit) { try { initLock.releaseLock(); } catch (e) {} }
        }
      } else {
        return [{ username: 'admin', password: hashPasswordSha256_('1234'), role: 'admin' }];
      }
    } else {
      return [{ username: 'admin', password: hashPasswordSha256_('1234'), role: 'admin' }];
    }
  }
  getGroupNodesMap_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [{ username: 'admin', password: hashPasswordSha256_('1234'), role: 'admin' }];
  const data = sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues();
  const users = [];
  let needsMigration = false;
  for (let i = 0; i < data.length; i++) {
    const rawU = String(data[i][0] || '').trim(), u = normalizeAccountUsernameServer_(rawU);
    let p = String(data[i][1] || '').trim();
    const r = String(data[i][2] || 'user').trim();
    if (u) {
      if (u !== rawU) needsMigration = true;
      if (p && p.indexOf('sha256$') !== 0) { p = hashPasswordSha256_(p); needsMigration = true; }
      users.push({ username: u, password: p, role: r });
    }
  }
  if (needsMigration && !workerMode) {
    // ห้ามเขียนทับชีต Users โดยไม่ถือ ScriptLock เด็ดขาด (ป้องกันหลายคำขอ doGet เขียนชนจังหวะแอดมินแก้ชีต)
    const uLock = LockService.getScriptLock();
    const alreadyHeld = uLock.hasLock();
    const gotULock = alreadyHeld ? false : uLock.tryLock(2500);
    if (alreadyHeld || gotULock) {
      try {
        const freshLastRow = sheet.getLastRow();
        if (freshLastRow > 1) {
          const freshData = sheet.getRange(2, 1, freshLastRow - 1, 3).getDisplayValues();
          const freshUsers = [];
          for (let k = 0; k < freshData.length; k++) {
            const fRawU = String(freshData[k][0] || '').trim();
            const fU = normalizeAccountUsernameServer_(fRawU);
            let fP = String(freshData[k][1] || '').trim();
            const fR = String(freshData[k][2] || 'user').trim();
            if (fU) {
              if (fP && fP.indexOf('sha256$') !== 0) fP = hashPasswordSha256_(fP);
              freshUsers.push({ username: fU, password: fP, role: fR });
            }
          }
          if (freshUsers.length > 0) {
            saveUsersData_(freshUsers);
            if (gotULock) flushDirtySheetsSafe_();
            return freshUsers;
          }
        }
      } finally {
        if (gotULock) { try { uLock.releaseLock(); } catch (e) {} }
      }
    } else {
      putLargeCache_('PEA_V65_USERS', users, 60);
    }
  } else {
    putLargeCache_('PEA_V65_USERS', users, workerMode ? WORKER_USERS_CACHE_TTL_SEC : CACHE_TTL_SEC);
  }
  return users;
}


function saveUsersData_(usersArray) {
  if (isWorkerNode_()) return;
  const ss = getMasterSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_USERS) || ss.insertSheet(SHEET_USERS);
  const existingPassMap = {}, existingRoleMap = {}, prevLastRow = sheet.getLastRow(), prevLastCol = sheet.getLastColumn();
  if (prevLastRow > 1) {
    const oldData = sheet.getRange(2, 1, prevLastRow - 1, 3).getDisplayValues();
    for (let i = 0; i < oldData.length; i++) {
      const oldU = String(oldData[i][0] || '').trim(), oldP = String(oldData[i][1] || '').trim(), oldR = String(oldData[i][2] || '').trim();
      if (oldU) {
        const normOldU = normalizeAccountUsernameServer_(oldU).toLowerCase(), baseId = getUserBaseIdServer_(oldU);
        if (oldP) { existingPassMap[oldU.toLowerCase()] = oldP; existingPassMap[normOldU] = oldP; if (baseId) existingPassMap['base::' + baseId] = oldP; }
        if (oldR) { existingRoleMap[oldU.toLowerCase()] = oldR; existingRoleMap[normOldU] = oldR; if (baseId) existingRoleMap['base::' + baseId] = oldR; }
      }
    }
  }
  const rows = [['username', 'password', 'role']], cleanUsersForCache = [];
  (usersArray || []).forEach(function(u) {
    if (!u || !u.username) return;
    const rawName = String(u.username).trim(), uName = normalizeAccountUsernameServer_(rawName), baseId = getUserBaseIdServer_(uName);
    let rawPass = String(u.password || '').trim();
    if (!rawPass || rawPass === '••••••' || rawPass === 'UNCHANGED') {
      rawPass = existingPassMap[uName.toLowerCase()] || existingPassMap[rawName.toLowerCase()] || (baseId ? existingPassMap['base::' + baseId] : '') || hashPasswordSha256_('1234');
    }
    const prevRoleStr = existingRoleMap[uName.toLowerCase()] || existingRoleMap[rawName.toLowerCase()] || (baseId ? existingRoleMap['base::' + baseId] : '') || '';
    const incP = parseRoleString_(u.role), safeTok = resolveSafeSessionToken_(prevRoleStr, u.role);
    const finalRole = incP.role + '::' + safeTok + '::' + incP.displayName, finalHashedPass = hashPasswordSha256_(rawPass);
    rows.push([uName, finalHashedPass, finalRole]);
    cleanUsersForCache.push({ username: uName, password: finalHashedPass, role: finalRole });
  });
  if (sheet.getMaxColumns() < 3) sheet.insertColumnsAfter(sheet.getMaxColumns(), 3 - sheet.getMaxColumns());
  if (sheet.getMaxRows() < rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
  const writeRange = sheet.getRange(1, 1, rows.length, 3);
  writeRange.setNumberFormat('@');
  writeRange.setValues(rows);
  if (prevLastRow > rows.length) sheet.getRange(rows.length + 1, 1, prevLastRow - rows.length, Math.max(prevLastCol, 3)).clearContent();
  HAS_DIRTY_SHEET_WRITES_ = true;
  putLargeCache_('PEA_V65_USERS', cleanUsersForCache);
  bumpGlobalMetaDataEtag_();
}


function readKeyedSheetRecords_(ss, sheetName, createIfMissing) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (createIfMissing) {
      sheet = ss.insertSheet(sheetName);
      const r = sheet.getRange(1, 1, 1, 2);
      r.setNumberFormat('@');
      r.setValues([['Key', 'JSON_Part_1']]);
      if (sheetName === SHEET_PINS) protectPinsSheetTab_(ss);
      HAS_DIRTY_SHEET_WRITES_ = true;
    }
    return [];
  }
  const lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 2) return [];
  const ssId = ss.getId();
  const useEncMemo = shouldUseRowEncMemo_(sheetName);
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues(), records = [];


  for (let i = 0; i < values.length; i++) {
    const row = values[i], key = String(row[0] || '').trim();
    if (!key) continue;
    let lastNonEmpty = row.length - 1;
    while (lastNonEmpty > 1 && !row[lastNonEmpty]) lastNonEmpty--;
    let jsonStr = '';
    const rowChunks = [];
    for (let c = 1; c <= lastNonEmpty; c++) {
      const partStr = String(row[c] || '');
      rowChunks.push(partStr);
      jsonStr += partStr;
    }
    if (jsonStr) {
      try {
        const parsedData = JSON.parse(jsonStr);
        const savedFp = (parsedData && typeof parsedData === 'object' && typeof parsedData._encFp === 'string') ? parsedData._encFp : '';
        if (parsedData && typeof parsedData === 'object' && parsedData._encFp !== undefined) {
          delete parsedData._encFp;
        }
        if (useEncMemo && savedFp && rowChunks.length > 0) {
          putEncRowMemo_(ssId + '::' + sheetName + '::' + key, savedFp, rowChunks);
        }
        records.push({ key: key, data: unprotectRecordPiiFromSheet_(sheetName, parsedData) });
      } catch (e) {
        logSystemEvent_('ERROR', 'corruptSheetJson', ss.getName(), 'SYSTEM', 'อ่าน JSON ไม่สำเร็จในแท็บ ' + sheetName + ' แถวคีย์ ' + key, e);
      }
    }
  }
  return records;
}


function writeKeyedSheetRecords_(ss, sheetName, recordsArray) {
  const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
  const prevLastRow = sheet.getLastRow(), prevLastCol = sheet.getLastColumn(), rawRows = [];
  const ssId = ss.getId();
  const useEncMemo = shouldUseRowEncMemo_(sheetName);
  let loadedSheetExisting = false;
  const sheetExistingMap = {};
  let maxChunks = 1;


  (recordsArray || []).forEach(function(rec) {
    if (!rec || !rec.key || !rec.data) return;
    const keyStr = String(rec.key);


    if (useEncMemo && typeof rec.data === 'object' && !Array.isArray(rec.data)) {
      let cleanObj = rec.data;
      if (cleanObj._encFp !== undefined) {
        cleanObj = Object.assign({}, cleanObj);
        delete cleanObj._encFp;
      }
      const plainJson = JSON.stringify(cleanObj);
      const fp = computeKeyedRecordFp_(plainJson);
      const memoKey = ssId + '::' + sheetName + '::' + keyStr;
      let hitChunks = (ENCRYPTED_SHEET_ROW_MEMO_[memoKey] && ENCRYPTED_SHEET_ROW_MEMO_[memoKey].fp === fp)
        ? ENCRYPTED_SHEET_ROW_MEMO_[memoKey].chunks
        : null;


      // กรณี V8 Isolate เพิ่งถูกเปิดใหม่แต่มีแถวที่เข้ารหัสไว้แล้วในชีต ให้อ่านแถวเดิมมาเทียบลายนิ้วมือครั้งเดียว ไม่ต้องรัน ChaCha20 ใหม่ทั้งพันแถว
      if (!hitChunks && !loadedSheetExisting && prevLastRow > 1 && prevLastCol >= 2) {
        loadedSheetExisting = true;
        try {
          const exValues = sheet.getRange(2, 1, prevLastRow - 1, prevLastCol).getDisplayValues();
          for (let rIdx = 0; rIdx < exValues.length; rIdx++) {
            const exRow = exValues[rIdx];
            const exKey = String(exRow[0] || '').trim();
            const firstCol = String(exRow[1] || '');
            const mFp = firstCol.match(/^\{"_encFp":"([0-9a-f]{32})"/);
            if (exKey && mFp) {
              let lastIdx = exRow.length - 1;
              while (lastIdx > 1 && !exRow[lastIdx]) lastIdx--;
              const exChunks = [];
              for (let cIdx = 1; cIdx <= lastIdx; cIdx++) exChunks.push(String(exRow[cIdx] || ''));
              const tailChunk = exChunks[exChunks.length - 1] || '';
              if (tailChunk.charAt(tailChunk.length - 1) === '}') {
                sheetExistingMap[exKey] = { fp: mFp[1], chunks: exChunks };
                putEncRowMemo_(ssId + '::' + sheetName + '::' + exKey, mFp[1], exChunks);
              }
            }
          }
        } catch (ignoreExErr) {}
        if (sheetExistingMap[keyStr] && sheetExistingMap[keyStr].fp === fp) {
          hitChunks = sheetExistingMap[keyStr].chunks;
        }
      }


      if (!hitChunks) {
        const protectedObj = protectRecordPiiForSheet_(sheetName, cleanObj);
        const safeSheetData = Object.assign({ _encFp: fp }, protectedObj);
        hitChunks = splitStringSafeUtf16_(JSON.stringify(safeSheetData), MAX_CELL_CHARS);
        putEncRowMemo_(memoKey, fp, hitChunks);
      }


      if (hitChunks.length > maxChunks) maxChunks = hitChunks.length;
      rawRows.push([keyStr].concat(hitChunks));
      return;
    }


    const safeData = protectRecordPiiForSheet_(sheetName, rec.data);
    const chunks = splitStringSafeUtf16_(JSON.stringify(safeData), MAX_CELL_CHARS);
    if (chunks.length > maxChunks) maxChunks = chunks.length;
    rawRows.push([keyStr].concat(chunks));
  });


  const totalCols = maxChunks + 1, header = ['Key'];
  for (let c = 1; c <= maxChunks; c++) header.push('JSON_Part_' + c);
  const matrix = [header];
  for (let r = 0; r < rawRows.length; r++) {
    const row = rawRows[r];
    while (row.length < totalCols) row.push('');
    matrix.push(row);
  }
  if (sheet.getMaxColumns() < totalCols) sheet.insertColumnsAfter(sheet.getMaxColumns(), totalCols - sheet.getMaxColumns());
  if (sheet.getMaxRows() < matrix.length) sheet.insertRowsAfter(sheet.getMaxRows(), matrix.length - sheet.getMaxRows());
  const writeRange = sheet.getRange(1, 1, matrix.length, totalCols);
  writeRange.setNumberFormat('@');
  writeRange.setValues(matrix);
  if (prevLastRow > matrix.length) sheet.getRange(matrix.length + 1, 1, prevLastRow - matrix.length, Math.max(prevLastCol, totalCols)).clearContent();
  if (prevLastCol > totalCols) sheet.getRange(1, totalCols + 1, matrix.length, prevLastCol - totalCols).clearContent();
  HAS_DIRTY_SHEET_WRITES_ = true;
}


// ป้องกันการหั่นกลาง Surrogate Pair (Emoji) และถอยหนีเครื่องหมาย = + - @ ' ได้สูงสุด 4,000 ตัวอักษรกัน Google Sheets ตัดอักขระนำหน้าเซลล์ถัดไป
function splitStringSafeUtf16_(str, chunkSize) {
  const s = String(str || '');
  if (!s) return [''];
  const chunks = [], total = s.length;
  let pos = 0;
  while (pos < total) {
    let end = Math.min(pos + chunkSize, total);
    if (end < total) {
      if (s.charCodeAt(end - 1) >= 0xD800 && s.charCodeAt(end - 1) <= 0xDBFF) end--;
      const minEnd = Math.max(pos + 100, end - 4000);
      while (end > minEnd && '=+-@\''.indexOf(s.charAt(end)) !== -1) {
        end--;
        if (s.charCodeAt(end - 1) >= 0xD800 && s.charCodeAt(end - 1) <= 0xDBFF) end--;
      }
    }
    chunks.push(s.substring(pos, end));
    pos = end;
  }
  return chunks;
}


function cleanupCacheSlotChunks_(cache, prefix, slot, fromIdx, toExclusiveIdx) {
  const start = Math.max(0, Number(fromIdx || 0));
  const end = Math.min(MAX_CACHE_CHUNKS, Number(toExclusiveIdx || 0));
  if (end <= start) return;
  const keysToRemove = [];
  for (let i = start; i < end; i++) {
    keysToRemove.push(prefix + '_' + slot + '_' + i);
  }
  if (keysToRemove.length > 0) {
    try { cache.removeAll(keysToRemove); } catch (e) {}
  }
}


// ระบบแคชบีบอัด Gzip + สลับสล็อต A/B แบบ Atomic + ล้างก้อนส่วนเกินครบทั้งสองสล็อต ป้องกันเพดาน 1,000 คีย์ของ CacheService
function putLargeCache_(prefix, dataObj, customTtlSec) {
  if (dataObj === undefined || dataObj === null) return;
  const cache = CacheService.getScriptCache();
  const ttl = (typeof customTtlSec === 'number' && customTtlSec > 0) ? customTtlSec : CACHE_TTL_SEC;
  const metaKey = prefix + '_META';
  try {
    const prevMeta = String(cache.get(metaKey) || '');
    const wasChunked = (prevMeta.indexOf('GZ1C:') === 0);
    const prevParts = wasChunked ? prevMeta.split(':') : null;
    const prevSlot = (prevParts && prevParts[1] === 'A') ? 'A' : 'B';
    const prevCount = prevParts ? (parseInt(prevParts[2] || '0', 10) || 0) : 0;


    const jsonStr = JSON.stringify(dataObj);
    if (jsonStr.length <= CACHE_RAW_INLINE_MAX_CHARS) {
      cache.put(metaKey, 'INL1:' + jsonStr, ttl);
      if (wasChunked) {
        cleanupCacheSlotChunks_(cache, prefix, 'A', 0, MAX_CACHE_CHUNKS);
        cleanupCacheSlotChunks_(cache, prefix, 'B', 0, MAX_CACHE_CHUNKS);
      }
      return;
    }


    const gzBlob = Utilities.gzip(Utilities.newBlob(jsonStr, 'application/json', 'c.json'));
    const b64 = Utilities.base64Encode(gzBlob.getBytes());
    if (b64.length <= CACHE_GZIP_CHUNK_CHARS) {
      cache.put(metaKey, 'GZ1I:' + b64, ttl);
      if (wasChunked) {
        cleanupCacheSlotChunks_(cache, prefix, 'A', 0, MAX_CACHE_CHUNKS);
        cleanupCacheSlotChunks_(cache, prefix, 'B', 0, MAX_CACHE_CHUNKS);
      }
      return;
    }


    const totalChunks = Math.ceil(b64.length / CACHE_GZIP_CHUNK_CHARS);
    if (totalChunks > MAX_CACHE_CHUNKS) {
      cache.remove(metaKey);
      if (wasChunked) {
        cleanupCacheSlotChunks_(cache, prefix, 'A', 0, MAX_CACHE_CHUNKS);
        cleanupCacheSlotChunks_(cache, prefix, 'B', 0, MAX_CACHE_CHUNKS);
      }
      return;
    }


    const nextSlot = (wasChunked && prevSlot === 'A') ? 'B' : 'A';
    const chunkTtl = Math.min(21600, ttl + 120);


    for (let start = 0; start < totalChunks; start += CACHE_BATCH_KEYS) {
      const batchPayload = {};
      const end = Math.min(start + CACHE_BATCH_KEYS, totalChunks);
      for (let i = start; i < end; i++) {
        const off = i * CACHE_GZIP_CHUNK_CHARS;
        batchPayload[prefix + '_' + nextSlot + '_' + i] = b64.substring(off, off + CACHE_GZIP_CHUNK_CHARS);
      }
      cache.putAll(batchPayload, chunkTtl);
    }
    cache.put(metaKey, 'GZ1C:' + nextSlot + ':' + totalChunks, ttl);


    // ล้างหางคีย์ส่วนเกินของสล็อตปัจจุบันจนถึงเพดานเสมอ ป้องกันก้อนเก่าค้างสะสมเมื่อข้อมูลหดขนาดลงหลายรอบ
    cleanupCacheSlotChunks_(cache, prefix, nextSlot, totalChunks, MAX_CACHE_CHUNKS);
    if (wasChunked && prevCount > 0 && prevCount < MAX_CACHE_CHUNKS) {
      cleanupCacheSlotChunks_(cache, prefix, prevSlot, prevCount, MAX_CACHE_CHUNKS);
    }
  } catch (e) {
    try { cache.remove(metaKey); } catch (err) {}
  }
}


function getLargeCache_(prefix) {
  try {
    const cache = CacheService.getScriptCache();
    const metaVal = cache.get(prefix + '_META');
    if (!metaVal) return null;


    if (metaVal.indexOf('INL1:') === 0) {
      return JSON.parse(metaVal.substring(5));
    }
    if (metaVal.indexOf('GZ1I:') === 0) {
      const gzBytes = Utilities.base64Decode(metaVal.substring(5));
      const plainStr = Utilities.ungzip(Utilities.newBlob(gzBytes, 'application/x-gzip', 'c.gz')).getDataAsString('UTF-8');
      return JSON.parse(plainStr);
    }
    if (metaVal.indexOf('GZ1C:') === 0) {
      const parts = metaVal.split(':');
      const slot = parts[1] || 'A';
      const count = parseInt(parts[2] || '0', 10);
      if (isNaN(count) || count <= 0 || count > MAX_CACHE_CHUNKS) return null;
      let b64Full = '';
      for (let start = 0; start < count; start += CACHE_BATCH_KEYS) {
        const batchKeys = [];
        const end = Math.min(start + CACHE_BATCH_KEYS, count);
        for (let i = start; i < end; i++) batchKeys.push(prefix + '_' + slot + '_' + i);
        const map = cache.getAll(batchKeys);
        for (let i = start; i < end; i++) {
          const part = map[prefix + '_' + slot + '_' + i];
          if (part === undefined || part === null) return null;
          b64Full += part;
        }
      }
      const gzBytesC = Utilities.base64Decode(b64Full);
      const plainStrC = Utilities.ungzip(Utilities.newBlob(gzBytesC, 'application/x-gzip', 'c.gz')).getDataAsString('UTF-8');
      return JSON.parse(plainStrC);
    }


    // รองรับการอ่านแคชรูปแบบเดิม (v6.9.2) ช่วงอัปเกรดเวอร์ชันแบบไร้รอยต่อ
    const legacyCount = parseInt(metaVal, 10);
    if (isNaN(legacyCount) || legacyCount <= 0 || legacyCount > 100) return null;
    let legacyStr = '';
    for (let s = 0; s < legacyCount; s += CACHE_BATCH_KEYS) {
      const bKeys = [];
      const eIdx = Math.min(s + CACHE_BATCH_KEYS, legacyCount);
      for (let j = s; j < eIdx; j++) bKeys.push(prefix + '_' + j);
      const lMap = cache.getAll(bKeys);
      for (let j = s; j < eIdx; j++) {
        const lp = lMap[prefix + '_' + j];
        if (lp === undefined || lp === null) return null;
        legacyStr += lp;
      }
    }
    return JSON.parse(legacyStr);
  } catch (e) {
    return null;
  }
}


function buildJsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
// ==================== จบพาทที่ 4.1 / 4 (v6.9.5) ====================
// ===== เริ่มพาทที่ 4.2 / 4 ของไฟล์ Code.gs (v6.9.5 — วางต่อจากพาทที่ 4.1 จนจบไฟล์) =====
// ============================================================================
// 📊 Pool 5: ระบบวัดโหลดหม้อแปลงแยกตาม กฟส. (TxLoad — RAM Cache + Multi-Node Safe)
// ============================================================================


function sortAndCapTxLoadList_(recordsArray) {
  const nowMs = Date.now();
  const byId = new Map();
  (recordsArray || []).forEach(function(r) {
    if (!r || typeof r !== 'object' || !r.id) return;
    const id = String(r.id).trim();
    if (!id) return;
    const rMs = parseTimestampMs_(r.updatedAt);
    if (r.deleted && rMs > 0 && (nowMs - rMs > MAX_REGISTRY_AGE_MS)) return;
    const ex = byId.get(id);
    const exMs = ex ? parseTimestampMs_(ex.updatedAt) : -1;
    if (!ex || rMs > exMs || (rMs === exMs && Boolean(r.deleted) && !Boolean(ex.deleted))) {
      byId.set(id, r);
    }
  });


  const activeList = [], tombstones = [];
  byId.forEach(function(item) {
    if (item.deleted) tombstones.push(item);
    else activeList.push(item);
  });


  activeList.sort(function(a, b) { return parseTimestampMs_(b.updatedAt) - parseTimestampMs_(a.updatedAt); });
  tombstones.sort(function(a, b) { return parseTimestampMs_(b.updatedAt) - parseTimestampMs_(a.updatedAt); });


  const maxActive = typeof MAX_TX_LOAD_PER_GROUP !== 'undefined' ? MAX_TX_LOAD_PER_GROUP : 400;
  return activeList.slice(0, maxActive).concat(tombstones.slice(0, 100));
}


function getTxLoadPool_(groupName) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const cacheKey = getGroupCacheKey_('PEA_V65_TXLOAD', targetGrp);
  const cached = getLargeCache_(cacheKey);
  if (cached && Array.isArray(cached)) return cached;


  const ss = openGroupSpreadsheet_(targetGrp);
  const rows = readKeyedSheetRecords_(ss, SHEET_TX_LOAD, false);
  const items = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i] && rows[i].data && rows[i].data.id) items.push(rows[i].data);
  }
  const capped = sortAndCapTxLoadList_(items);
  putLargeCache_(cacheKey, capped);
  return capped;
}


function saveTxLoadPool_(groupName, listArray, writeToSheet) {
  const targetGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const capped = sortAndCapTxLoadList_(listArray);
  const cacheKey = getGroupCacheKey_('PEA_V65_TXLOAD', targetGrp);
  if (writeToSheet) {
    const ss = openGroupSpreadsheet_(targetGrp);
    const keyedRows = [];
    capped.forEach(function(rec) {
      if (rec && rec.id) keyedRows.push({ key: String(rec.id), data: rec });
    });
    writeKeyedSheetRecords_(ss, SHEET_TX_LOAD, keyedRows);
  }
  putLargeCache_(cacheKey, capped);
}


function handleListTxLoads_(reqGroup, auth, nodesMapOpt, rawUsersOpt, remoteAuthOpt) {
  const nodesMap = nodesMapOpt || getGroupNodesMap_();
  const rawUsers = rawUsersOpt || getUsersData_();


  if (auth.role === 'admin' && !reqGroup) {
    const groups = getAllActiveSystemGroups_([]);
    const mergedByKey = new Map();
    groups.forEach(function(g) {
      if (!hasExistingLocalGroupData_(g)) return;
      const gList = getTxLoadPool_(g) || [];
      gList.forEach(function(item) {
        if (item && item.id) {
          const og = normalizePeaGroupNameServer_(item.ownerGroup) || g;
          mergedByKey.set(og + '::' + item.id, Object.assign({}, item, { ownerGroup: og }));
        }
      });
    });


        let partialTxWorkerFail = false;
    if (!isWorkerNode_() && remoteAuthOpt && remoteAuthOpt.authUser && remoteAuthOpt.authToken) {
      const workerUrls = getUniqueRemoteWorkerUrls_(nodesMap);
      if (workerUrls.length > 0) {
        try {
          const qs = '_hop=1&action=listTxLoads&authUser=' + encodeURIComponent(remoteAuthOpt.authUser) +
                     '&authToken=' + encodeURIComponent(remoteAuthOpt.authToken);
          const reqs = workerUrls.map(function(u) {
            const sep = u.indexOf('?') !== -1 ? '&' : '?';
            return { url: u + sep + qs, method: 'get', muteHttpExceptions: true, followRedirects: true };
          });
          const resps = UrlFetchApp.fetchAll(reqs);
          resps.forEach(function(resp) {
            if (!resp || resp.getResponseCode() !== 200) { partialTxWorkerFail = true; return; }
            const txt = String(resp.getContentText() || '').trim();
            if (!txt || txt.charAt(0) === '<') { partialTxWorkerFail = true; return; }
            let wData = null;
            try { wData = JSON.parse(txt); } catch (pErr) { partialTxWorkerFail = true; return; }
            if (!wData || wData.status !== 'ok' || !Array.isArray(wData.records)) { partialTxWorkerFail = true; return; }
            wData.records.forEach(function(item) {
              if (!item || !item.id) return;
              const og = normalizePeaGroupNameServer_(item.ownerGroup) || 'กฟส.บึง';
              const mapK = og + '::' + item.id;
              const prev = mergedByKey.get(mapK);
              if (!prev || parseTimestampMs_(item.updatedAt) >= parseTimestampMs_(prev.updatedAt)) {
                mergedByKey.set(mapK, Object.assign({}, item, { ownerGroup: og }));
              }
            });
          });
        } catch (wTxErr) {
          partialTxWorkerFail = true;
          logSystemEvent_('WARN', 'adminFetchAllTxLoads', 'ALL', remoteAuthOpt.authUser, 'ดึงข้อมูลวัดโหลดรวมจากบางโหนดย่อยไม่สำเร็จ', wTxErr);
        }
      }
    }


    const merged = Array.from(mergedByKey.values());
    merged.sort(function(a, b) { return parseTimestampMs_(b.updatedAt) - parseTimestampMs_(a.updatedAt); });
    return { status: 'ok', activeGroup: 'ALL', partialWorkerFailure: partialTxWorkerFail, records: merged, serverTime: new Date().toISOString() };
  }


  const targetGrp = (auth.role === 'admin' && reqGroup) ? reqGroup : (auth.group || 'กฟส.บึง');
  const validGroup = (targetGrp && isKnownOrValidSystemGroup_(targetGrp, nodesMap, rawUsers))
    ? targetGrp
    : 'กฟส.บึง';


  return {
    status: 'ok',
    group: validGroup,
    records: getTxLoadPool_(validGroup),
    serverTime: new Date().toISOString()
  };
}


function handleWriteTxLoadLocked_(action, payload, effectiveGroup, auth) {
  if (action === 'saveTxLoad') {
    const rec = payload && payload.record;
    if (!rec || typeof rec !== 'object' || !rec.id) {
      return { status: 'error', message: 'Invalid TxLoad record' };
    }
    const targetGrp = (auth.role === 'admin')
      ? (normalizePeaGroupNameServer_(rec.ownerGroup || effectiveGroup) || 'กฟส.บึง')
      : (normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง');


    const currentList = getTxLoadPool_(targetGrp);
    const recId = String(rec.id).trim();
    let prevMs = 0, prevPdfRef = '';
    const filtered = currentList.filter(function(item) {
      if (item && String(item.id) === recId) {
        prevMs = Math.max(prevMs, parseTimestampMs_(item.updatedAt));
        if (!prevPdfRef && (item.pdfFileId || item.pdfUrl)) prevPdfRef = item.pdfFileId || item.pdfUrl;
        return false;
      }
      return true;
    });


    const inMs = parseTimestampMs_(rec.updatedAt) || Date.now();
    const safeIso = new Date(Math.max(Date.now(), inMs, prevMs + 1000)).toISOString();
    const cleanRec = Object.assign({}, rec, { id: recId, ownerGroup: targetGrp, deleted: false, updatedAt: safeIso });


    const oldFileId = extractDriveFileIdServer_(prevPdfRef);
    const newFileId = extractDriveFileIdServer_(cleanRec.pdfFileId || cleanRec.pdfUrl);
    const orphanPdfRef = (oldFileId && oldFileId !== newFileId) ? oldFileId : '';


    filtered.unshift(cleanRec);
    saveTxLoadPool_(targetGrp, filtered, true);
    return { status: 'ok', saved: true, id: recId, group: targetGrp, updatedAt: safeIso, _removedPdfRef: orphanPdfRef, serverTime: new Date().toISOString() };
  }


  if (action === 'deleteTxLoad') {
    const targetId = String((payload && payload.id) || '').trim();
    if (!targetId) return { status: 'error', message: 'Missing TxLoad id' };


    let targetGrp = (auth.role === 'admin')
      ? normalizePeaGroupNameServer_(payload.group || effectiveGroup)
      : (normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง');


    if (auth.role === 'admin' && !targetGrp) {
      targetGrp = findLocalGroupOwningTxLoadId_(targetId);
      if (!targetGrp) {
        return { status: 'ok', deleted: false, notFoundOnNode: true, id: targetId, serverTime: new Date().toISOString() };
      }
    }


    const currentList = getTxLoadPool_(targetGrp);
    let prevMs = 0, removedPdfRef = '';
    const filtered = currentList.filter(function(item) {
      if (item && String(item.id) === targetId) {
        prevMs = Math.max(prevMs, parseTimestampMs_(item.updatedAt));
        if (!removedPdfRef && (item.pdfFileId || item.pdfUrl)) removedPdfRef = item.pdfFileId || item.pdfUrl;
        return false;
      }
      return true;
    });


    const delIso = new Date(Math.max(Date.now(), prevMs + 1000)).toISOString();
    filtered.push({ id: targetId, ownerGroup: targetGrp, deleted: true, updatedAt: delIso });
    saveTxLoadPool_(targetGrp, filtered, true);
    return { status: 'ok', deleted: true, id: targetId, group: targetGrp, updatedAt: delIso, _removedPdfRef: removedPdfRef, serverTime: new Date().toISOString() };
  }


  if (action === 'clearTxPdfLink') {
    const targetId = String((payload && payload.id) || '').trim();
    if (!targetId) return { status: 'ok', deletedPdf: true, cleared: false, serverTime: new Date().toISOString() };


    let targetGrp = (auth.role === 'admin')
      ? normalizePeaGroupNameServer_(payload.group || effectiveGroup)
      : (normalizePeaGroupNameServer_(auth.group) || 'กฟส.บึง');


    if (auth.role === 'admin' && !targetGrp) {
      targetGrp = findLocalGroupOwningTxLoadId_(targetId);
      if (!targetGrp) {
        return { status: 'ok', deletedPdf: true, cleared: false, notFoundOnNode: true, id: targetId, serverTime: new Date().toISOString() };
      }
    }


    const currentList = getTxLoadPool_(targetGrp);
    let updated = false, removedPdfRef = '';
    const nextList = currentList.map(function(item) {
      if (item && String(item.id) === targetId && !item.deleted) {
        updated = true;
        if (!removedPdfRef && (item.pdfFileId || item.pdfUrl)) removedPdfRef = item.pdfFileId || item.pdfUrl;
        const prevMs = parseTimestampMs_(item.updatedAt);
        const safeIso = new Date(Math.max(Date.now(), prevMs + 1000)).toISOString();
        return Object.assign({}, item, { pdfUrl: '', pdfFileId: '', pdfFp: '', updatedAt: safeIso });
      }
      return item;
    });
    if (updated) saveTxLoadPool_(targetGrp, nextList, true);
    return { status: 'ok', deletedPdf: true, cleared: updated, id: targetId, group: targetGrp, _removedPdfRef: removedPdfRef, serverTime: new Date().toISOString() };
  }


  return { status: 'error', message: 'Unsupported TxLoad action' };
}


// ============================================================================
// 🔐 ระบบเข้ารหัสข้อมูลส่วนบุคคลลูกค้าและเบอร์โทรศัพท์ใน Google Sheets (PDPA At-Rest Encryption)
// มาตรฐาน RFC 8439 ChaCha20 (256-bit) + HMAC-SHA256 (128-bit Auth Tag) ตรงกันทุกโหนด 100%
// ============================================================================


const PII_ENC_PREFIX_ = '🔒ENC1$';
const PII_PROP_KEY_NAME_ = 'PEA_PII_MASTER_KEY_B64';
const B64_ALPHABET_PII_ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';


const JOB_CUSTOMER_PII_FIELDS_ = [
  'phone', 'tel', 'mobile', 'address', 'customerName', 'custName',
  'ca', 'caNo', 'caNumber', 'meterNo', 'peaMeterNo', 'reporter', 'workerName', 'formattedText'
];
const TX_CUSTOMER_PII_FIELDS_ = [
  'customerName', 'custName', 'applicant', 'applicantName', 'requester',
  'phone', 'tel', 'mobile', 'ca', 'caNo', 'caNumber', 'address', 'houseNo'
];
const BACKUP_SETTINGS_PII_KEYS_ = [
  'overdue_ca_list', 'elec_ca_overdue_list',
  'outageHistory', 'faultHistory', 'elecReportsComplete_all', 'fault_reports_all'
];


const SHA256_K_PII_ = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);


let PII_SUBKEYS_MEMO_ = null;
let PII_NONCE_SEQ_ = 0;


function rotl32Pii_(v, c) { return ((v << c) | (v >>> (32 - c))) >>> 0; }
function rotr32Pii_(v, c) { return ((v >>> c) | (v << (32 - c))) >>> 0; }


function utf8EncodePii_(str) {
  const s = String(str || ''), out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const c2 = s.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}


function utf8DecodePii_(bytes) {
  const chars = [], len = bytes.length;
  let i = 0;
  while (i < len) {
    const b1 = bytes[i++];
    if (b1 < 0x80) chars.push(b1);
    else if ((b1 & 0xe0) === 0xc0 && i < len) chars.push(((b1 & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else if ((b1 & 0xf0) === 0xe0 && i + 1 < len) {
      const b2 = bytes[i++] & 0x3f, b3 = bytes[i++] & 0x3f;
      chars.push(((b1 & 0x0f) << 12) | (b2 << 6) | b3);
    } else if ((b1 & 0xf8) === 0xf0 && i + 2 < len) {
      const b2 = bytes[i++] & 0x3f, b3 = bytes[i++] & 0x3f, b4 = bytes[i++] & 0x3f;
      const cp = (((b1 & 0x07) << 18) | (b2 << 12) | (b3 << 6) | b4) - 0x10000;
      chars.push(0xd800 | (cp >> 10), 0xdc00 | (cp & 0x3ff));
    }
  }
  let res = '';
  for (let k = 0; k < chars.length; k += 8192) res += String.fromCharCode.apply(null, chars.slice(k, k + 8192));
  return res;
}


function bytesToBase64Pii_(bytes) {
  let out = '';
  const len = bytes.length, mainLen = len - (len % 3);
  for (let i = 0; i < mainLen; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64_ALPHABET_PII_[(n >> 18) & 63] + B64_ALPHABET_PII_[(n >> 12) & 63] +
           B64_ALPHABET_PII_[(n >> 6) & 63] + B64_ALPHABET_PII_[n & 63];
  }
  const rem = len - mainLen;
  if (rem === 1) {
    const n = bytes[mainLen] << 16;
    out += B64_ALPHABET_PII_[(n >> 18) & 63] + B64_ALPHABET_PII_[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = (bytes[mainLen] << 16) | (bytes[mainLen + 1] << 8);
    out += B64_ALPHABET_PII_[(n >> 18) & 63] + B64_ALPHABET_PII_[(n >> 12) & 63] + B64_ALPHABET_PII_[(n >> 6) & 63] + '=';
  }
  return out;
}


let B64_DEC_MAP_PII_ = null;
function base64ToBytesPii_(b64Str) {
  if (!B64_DEC_MAP_PII_) {
    B64_DEC_MAP_PII_ = new Int16Array(128);
    B64_DEC_MAP_PII_.fill(-1);
    for (let i = 0; i < 64; i++) B64_DEC_MAP_PII_[B64_ALPHABET_PII_.charCodeAt(i)] = i;
  }
  const clean = String(b64Str || '').replace(/[\r\n\s]/g, '');
  const len = clean.length;
  if (!len || len % 4 !== 0) return new Uint8Array(0);
  const pad = (clean.charAt(len - 1) === '=' ? 1 : 0) + (clean.charAt(len - 2) === '=' ? 1 : 0);
  const out = new Uint8Array(((len * 3) >> 2) - pad);
  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = B64_DEC_MAP_PII_[clean.charCodeAt(i)];
    const c1 = B64_DEC_MAP_PII_[clean.charCodeAt(i + 1)];
    const c2 = clean.charAt(i + 2) === '=' ? 0 : B64_DEC_MAP_PII_[clean.charCodeAt(i + 2)];
    const c3 = clean.charAt(i + 3) === '=' ? 0 : B64_DEC_MAP_PII_[clean.charCodeAt(i + 3)];
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return new Uint8Array(0);
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < out.length) out[outIdx++] = (n >> 16) & 255;
    if (outIdx < out.length) out[outIdx++] = (n >> 8) & 255;
    if (outIdx < out.length) out[outIdx++] = n & 255;
  }
  return out;
}


function sha256BytesPii_(msgBytes) {
  const len = msgBytes.length, totalLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(msgBytes, 0);
  padded[len] = 0x80;
  const bitLenHi = Math.floor((len * 8) / 4294967296), bitLenLo = (len * 8) >>> 0;
  padded[totalLen - 8] = (bitLenHi >>> 24) & 255; padded[totalLen - 7] = (bitLenHi >>> 16) & 255;
  padded[totalLen - 6] = (bitLenHi >>> 8) & 255; padded[totalLen - 5] = bitLenHi & 255;
  padded[totalLen - 4] = (bitLenLo >>> 24) & 255; padded[totalLen - 3] = (bitLenLo >>> 16) & 255;
  padded[totalLen - 2] = (bitLenLo >>> 8) & 255; padded[totalLen - 1] = bitLenLo & 255;


  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);


  for (let off = 0; off < totalLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + (i << 2);
      w[i] = ((padded[j] << 24) | (padded[j + 1] << 16) | (padded[j + 2] << 8) | padded[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32Pii_(w[i - 15], 7) ^ rotr32Pii_(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32Pii_(w[i - 2], 17) ^ rotr32Pii_(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr32Pii_(e, 6) ^ rotr32Pii_(e, 11) ^ rotr32Pii_(e, 25);
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const t1 = (h + S1 + ch + SHA256_K_PII_[i] + w[i]) >>> 0;
      const S0 = rotr32Pii_(a, 2) ^ rotr32Pii_(a, 13) ^ rotr32Pii_(a, 22);
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }


  const out = new Uint8Array(32), hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) {
    const v = hs[i], idx = i << 2;
    out[idx] = (v >>> 24) & 255; out[idx + 1] = (v >>> 16) & 255;
    out[idx + 2] = (v >>> 8) & 255; out[idx + 3] = v & 255;
  }
  return out;
}


function qroundChachaPii_(x, a, b, c, d) {
  x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl32Pii_(x[d] ^ x[a], 16);
  x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl32Pii_(x[b] ^ x[c], 12);
  x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl32Pii_(x[d] ^ x[a], 8);
  x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl32Pii_(x[b] ^ x[c], 7);
}


function chacha20XorPii_(keyWords8, initialCounter, nonce12Bytes, inputBytes) {
  const n0 = (nonce12Bytes[0] | (nonce12Bytes[1] << 8) | (nonce12Bytes[2] << 16) | (nonce12Bytes[3] << 24)) >>> 0;
  const n1 = (nonce12Bytes[4] | (nonce12Bytes[5] << 8) | (nonce12Bytes[6] << 16) | (nonce12Bytes[7] << 24)) >>> 0;
  const n2 = (nonce12Bytes[8] | (nonce12Bytes[9] << 8) | (nonce12Bytes[10] << 16) | (nonce12Bytes[11] << 24)) >>> 0;


  const state = new Uint32Array(16), work = new Uint32Array(16), block = new Uint8Array(64);
  state[0] = 0x61707865; state[1] = 0x3320646e; state[2] = 0x79622d32; state[3] = 0x6b206574;
  for (let i = 0; i < 8; i++) state[4 + i] = keyWords8[i];
  state[13] = n0; state[14] = n1; state[15] = n2;


  const out = new Uint8Array(inputBytes.length);
  let counter = initialCounter >>> 0;


  for (let pos = 0; pos < inputBytes.length; pos += 64) {
    state[12] = counter;
    counter = (counter + 1) >>> 0;
    work.set(state);
    for (let r = 0; r < 10; r++) {
      qroundChachaPii_(work, 0, 4, 8, 12); qroundChachaPii_(work, 1, 5, 9, 13);
      qroundChachaPii_(work, 2, 6, 10, 14); qroundChachaPii_(work, 3, 7, 11, 15);
      qroundChachaPii_(work, 0, 5, 10, 15); qroundChachaPii_(work, 1, 6, 11, 12);
      qroundChachaPii_(work, 2, 7, 8, 13); qroundChachaPii_(work, 3, 4, 9, 14);
    }
    for (let i = 0; i < 16; i++) {
      const v = (work[i] + state[i]) >>> 0, j = i << 2;
      block[j] = v & 255; block[j + 1] = (v >>> 8) & 255;
      block[j + 2] = (v >>> 16) & 255; block[j + 3] = (v >>> 24) & 255;
    }
    const take = Math.min(64, inputBytes.length - pos);
    for (let k = 0; k < take; k++) out[pos + k] = inputBytes[pos + k] ^ block[k];
  }
  return out;
}


function buildSubkeyMaterialFromB64_(masterB64) {
  const masterBytes = base64ToBytesPii_(masterB64);
  const encKeyBytes = sha256BytesPii_(utf8EncodePii_('ENC_CHACHA20_V1|' + bytesToBase64Pii_(masterBytes)));
  const macKeyBytes = sha256BytesPii_(utf8EncodePii_('MAC_HMAC256_V1|' + bytesToBase64Pii_(masterBytes)));
  const nonceSeedBytes = sha256BytesPii_(utf8EncodePii_(Utilities.getUuid() + '|' + Date.now() + '|' + masterB64));


  const encWords = new Uint32Array(8);
  for (let i = 0; i < 8; i++) {
    const j = i << 2;
    encWords[i] = (encKeyBytes[j] | (encKeyBytes[j + 1] << 8) | (encKeyBytes[j + 2] << 16) | (encKeyBytes[j + 3] << 24)) >>> 0;
  }


  const ipad = new Uint8Array(64), opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const kb = i < 32 ? macKeyBytes[i] : 0;
    ipad[i] = kb ^ 0x36; opad[i] = kb ^ 0x5c;
  }


  return { encWords: encWords, ipad: ipad, opad: opad, nonceSeed: nonceSeedBytes, legacyFallback: null };
}


// คำนวณกุญแจหลักผูกกับ anchorId ของชีตแม่ให้ตรงกัน 100% ทุกโหนด พร้อมจำกุญแจเก่าใน ScriptProperties ไว้ถอดรหัสย้อนหลังไม่ให้ข้อมูลเสีย
function getPiiSubkeys_() {
  if (PII_SUBKEYS_MEMO_) return PII_SUBKEYS_MEMO_;
  const anchorId = getMasterAuthAnchorId_();
  const workerMode = isWorkerNode_();
  const effSalt = getEffectivePasswordSalt_();
  const seedStr = ['PEA_PII_AT_REST_V1', effSalt, anchorId].join('|');
  const derivedB64 = Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seedStr, Utilities.Charset.UTF_8)
  );
  const defaultSeedStr = ['PEA_PII_AT_REST_V1', PASSWORD_SALT, anchorId].join('|');
  const defaultSaltDerivedB64 = effSalt !== PASSWORD_SALT
    ? Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, defaultSeedStr, Utilities.Charset.UTF_8))
    : '';


  let legacyPropB64 = '';
  if (!workerMode) {
    const cache = CacheService.getScriptCache();
    const cacheKey = 'PEA_PII_MK_V2_' + computeMd5Hex_(anchorId).substring(0, 12);
    const cachedLegacy = cache.get(cacheKey);
    if (cachedLegacy !== null) {
      legacyPropB64 = (cachedLegacy === '-') ? '' : cachedLegacy;
    } else {
      try {
        const props = PropertiesService.getScriptProperties();
        const storedProp = String(props.getProperty(PII_PROP_KEY_NAME_) || '').trim();
        if (!storedProp) {
          props.setProperty(PII_PROP_KEY_NAME_, derivedB64);
        } else if (storedProp !== derivedB64 && base64ToBytesPii_(storedProp).length > 0) {
          legacyPropB64 = storedProp;
        }
        cache.put(cacheKey, legacyPropB64 || '-', CACHE_TTL_SEC);
      } catch (e) {}
    }
  }


  const primary = buildSubkeyMaterialFromB64_(derivedB64);
  const effectiveLegacyB64 = legacyPropB64 || defaultSaltDerivedB64;
  if (effectiveLegacyB64) {
    primary.legacyFallback = buildSubkeyMaterialFromB64_(effectiveLegacyB64);
  }
  PII_SUBKEYS_MEMO_ = primary;
  return PII_SUBKEYS_MEMO_;
}


function computePiiAuthTag16_(subkeys, nonce12, cipherBytes) {
  const innerIn = new Uint8Array(64 + 12 + cipherBytes.length);
  innerIn.set(subkeys.ipad, 0);
  innerIn.set(nonce12, 64);
  innerIn.set(cipherBytes, 76);
  const innerHash = sha256BytesPii_(innerIn);


  const outerIn = new Uint8Array(64 + 32);
  outerIn.set(subkeys.opad, 0);
  outerIn.set(innerHash, 64);
  return sha256BytesPii_(outerIn).subarray(0, 16);
}


function nextPiiRandomNonce12_(subkeys) {
  PII_NONCE_SEQ_ = (PII_NONCE_SEQ_ + 1) >>> 0;
  const buf = new Uint8Array(44);
  buf.set(subkeys.nonceSeed, 0);
  const now = Date.now(), r = (Math.random() * 0xffffffff) >>> 0;
  buf[32] = (now >>> 24) & 255; buf[33] = (now >>> 16) & 255; buf[34] = (now >>> 8) & 255; buf[35] = now & 255;
  buf[36] = (PII_NONCE_SEQ_ >>> 24) & 255; buf[37] = (PII_NONCE_SEQ_ >>> 16) & 255;
  buf[38] = (PII_NONCE_SEQ_ >>> 8) & 255; buf[39] = PII_NONCE_SEQ_ & 255;
  buf[40] = (r >>> 24) & 255; buf[41] = (r >>> 16) & 255; buf[42] = (r >>> 8) & 255; buf[43] = r & 255;
  return sha256BytesPii_(buf).subarray(0, 12);
}


function isPiiEncrypted_(val) {
  return typeof val === 'string' && val.indexOf(PII_ENC_PREFIX_) === 0;
}


function encryptPiiString_(plainVal) {
  if (plainVal === undefined || plainVal === null) return plainVal;
  const s = String(plainVal), trimmed = s.trim();
  if (!trimmed || trimmed === '-' || isPiiEncrypted_(s)) return s;


  const subkeys = getPiiSubkeys_();
  const nonce = nextPiiRandomNonce12_(subkeys);
  const plainBytes = utf8EncodePii_(s);
  const cipherBytes = chacha20XorPii_(subkeys.encWords, 1, nonce, plainBytes);
  const tag16 = computePiiAuthTag16_(subkeys, nonce, cipherBytes);


  const packed = new Uint8Array(28 + cipherBytes.length);
  packed.set(nonce, 0);
  packed.set(tag16, 12);
  packed.set(cipherBytes, 28);
  return PII_ENC_PREFIX_ + bytesToBase64Pii_(packed);
}


function decryptPiiString_(cipherVal) {
  if (typeof cipherVal !== 'string' || !isPiiEncrypted_(cipherVal)) return cipherVal;
  const raw = base64ToBytesPii_(cipherVal.substring(PII_ENC_PREFIX_.length));
  if (raw.length <= 28) return cipherVal;


  const subkeys = getPiiSubkeys_();
  const nonce = raw.subarray(0, 12), tag = raw.subarray(12, 28), cipherBytes = raw.subarray(28);
  const expectedTag = computePiiAuthTag16_(subkeys, nonce, cipherBytes);


  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= (tag[i] ^ expectedTag[i]);
  if (diff === 0) {
    return utf8DecodePii_(chacha20XorPii_(subkeys.encWords, 1, nonce, cipherBytes));
  }


  if (subkeys.legacyFallback) {
    const legTag = computePiiAuthTag16_(subkeys.legacyFallback, nonce, cipherBytes);
    let legDiff = 0;
    for (let j = 0; j < 16; j++) legDiff |= (tag[j] ^ legTag[j]);
    if (legDiff === 0) {
      return utf8DecodePii_(chacha20XorPii_(subkeys.legacyFallback.encWords, 1, nonce, cipherBytes));
    }
  }


  return cipherVal;
}


function transformJobPiiFields_(jobObj, isEncrypt) {
  if (!jobObj || typeof jobObj !== 'object' || jobObj.jobType === 'tech_loc' || jobObj.dateTimeSaved === 'TECH_LOC_REGISTRY') {
    return jobObj;
  }
  const fn = isEncrypt ? encryptPiiString_ : decryptPiiString_;
  const copy = Object.assign({}, jobObj);


  for (let i = 0; i < JOB_CUSTOMER_PII_FIELDS_.length; i++) {
    const f = JOB_CUSTOMER_PII_FIELDS_[i];
    if (typeof copy[f] === 'string' && copy[f]) copy[f] = fn(copy[f]);
  }


  if (copy.meterFormState && typeof copy.meterFormState === 'object') {
    const mf = Object.assign({}, copy.meterFormState);
    if (mf.fields && typeof mf.fields === 'object') {
      const nextFields = {};
      Object.keys(mf.fields).forEach(function(fk) {
        const fv = mf.fields[fk];
        nextFields[fk] = (typeof fv === 'string' && fv) ? fn(fv) : fv;
      });
      mf.fields = nextFields;
    }
    // เข้ารหัส/ถอดรหัสลายเซ็นอิเล็กทรอนิกส์ครบทุกช่อง (sig1 ถึง sig4) ตามมาตรฐาน PDPA
    if (mf.sigs && typeof mf.sigs === 'object') {
      const nextSigs = Object.assign({}, mf.sigs);
      Object.keys(nextSigs).forEach(function(slot) {
        const sigObj = nextSigs[slot];
        if (sigObj && typeof sigObj === 'object') {
          const nextSig = Object.assign({}, sigObj);
          if (typeof nextSig.src === 'string' && nextSig.src) nextSig.src = fn(nextSig.src);
          if (typeof nextSig.name === 'string' && nextSig.name) nextSig.name = fn(nextSig.name);
          if (typeof nextSig.data === 'string' && nextSig.data) nextSig.data = fn(nextSig.data);
          nextSigs[slot] = nextSig;
        }
      });
      mf.sigs = nextSigs;
    }
    copy.meterFormState = mf;
  }
  return copy;
}


function transformBackupPiiFields_(backupObj, isEncrypt) {
  if (!backupObj || typeof backupObj !== 'object') return backupObj;
  const fn = isEncrypt ? encryptPiiString_ : decryptPiiString_;
  const copy = Object.assign({}, backupObj);


  if (Array.isArray(copy.outages)) copy.outages = copy.outages.map(function(o) { return transformJobPiiFields_(o, isEncrypt); });
  if (Array.isArray(copy.faults)) copy.faults = copy.faults.map(function(f) { return transformJobPiiFields_(f, isEncrypt); });
  if (copy.settings && typeof copy.settings === 'object') {
    const nextSettings = Object.assign({}, copy.settings);
    for (let i = 0; i < BACKUP_SETTINGS_PII_KEYS_.length; i++) {
      const sk = BACKUP_SETTINGS_PII_KEYS_[i];
      if (typeof nextSettings[sk] === 'string' && nextSettings[sk]) {
        nextSettings[sk] = fn(nextSettings[sk]);
      } else if (Array.isArray(nextSettings[sk])) {
        nextSettings[sk] = nextSettings[sk].map(function(it) {
          return typeof it === 'string' ? fn(it) : transformJobPiiFields_(it, isEncrypt);
        });
      }
    }
    copy.settings = nextSettings;
  }
  return copy;
}


function transformTxLoadPiiFields_(txObj, isEncrypt) {
  if (!txObj || typeof txObj !== 'object') return txObj;
  const fn = isEncrypt ? encryptPiiString_ : decryptPiiString_;
  const copy = Object.assign({}, txObj);
  for (let i = 0; i < TX_CUSTOMER_PII_FIELDS_.length; i++) {
    const f = TX_CUSTOMER_PII_FIELDS_[i];
    if (typeof copy[f] === 'string' && copy[f]) copy[f] = fn(copy[f]);
  }
  return copy;
}


function protectRecordPiiForSheet_(sheetName, dataObj) {
  if (sheetName === SHEET_JOBS) return transformJobPiiFields_(dataObj, true);
  if (sheetName === SHEET_BACKUPS) return transformBackupPiiFields_(dataObj, true);
  if (sheetName === SHEET_TX_LOAD) return transformTxLoadPiiFields_(dataObj, true);
  return dataObj;
}


function unprotectRecordPiiFromSheet_(sheetName, dataObj) {
  if (sheetName === SHEET_JOBS) return transformJobPiiFields_(dataObj, false);
  if (sheetName === SHEET_BACKUPS) return transformBackupPiiFields_(dataObj, false);
  if (sheetName === SHEET_TX_LOAD) return transformTxLoadPiiFields_(dataObj, false);
  return dataObj;
}


function verifyPiiCryptoSelfTest_() {
  const testMsg = 'ทดสอบเข้ารหัส_UTF8_ภาษาไทย_⚡🔒_TEST_000_9999';
  const v8HashHex = Array.from(sha256BytesPii_(utf8EncodePii_(testMsg))).map(function(b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  const gasDigest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, testMsg, Utilities.Charset.UTF_8);
  const gasHashHex = gasDigest.map(function(b) { const u = b < 0 ? b + 256 : b; return (u < 16 ? '0' : '') + u.toString(16); }).join('');
  if (v8HashHex !== gasHashHex) throw new Error('SHA-256 self-test mismatch');


  const enc = encryptPiiString_(testMsg);
  if (!isPiiEncrypted_(enc)) throw new Error('Encryption prefix check failed');
  const dec = decryptPiiString_(enc);
  if (dec !== testMsg) throw new Error('Round-trip decryption mismatch');
  return true;
}


function encryptAllExistingCustomerData() {
  verifyPiiCryptoSelfTest_();
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    Object.keys(ENCRYPTED_SHEET_ROW_MEMO_).forEach(function(mk) {
      delete ENCRYPTED_SHEET_ROW_MEMO_[mk];
    });
    ENC_ROW_MEMO_COUNT_ = 0;


    const visitedSsIds = {};
    const targetSpreadsheets = [getLocalHostSpreadsheet_()];
    visitedSsIds[targetSpreadsheets[0].getId()] = true;


    const groups = getAllActiveSystemGroups_([]);
    groups.forEach(function(grp) {
      if (!hasExistingLocalGroupData_(grp)) return;
      const ss = openGroupSpreadsheet_(grp);
      if (ss && !visitedSsIds[ss.getId()]) {
        visitedSsIds[ss.getId()] = true;
        targetSpreadsheets.push(ss);
      }
    });


    const piiTabs = [SHEET_JOBS, SHEET_BACKUPS, SHEET_TX_LOAD];
    let encryptedSheetsCount = 0;


    targetSpreadsheets.forEach(function(ss) {
      piiTabs.forEach(function(tName) {
        const sh = ss.getSheetByName(tName);
        if (!sh || sh.getLastRow() <= 1) return;
        const recs = readKeyedSheetRecords_(ss, tName, false);
        if (recs.length > 0) {
          Object.keys(ENCRYPTED_SHEET_ROW_MEMO_).forEach(function(mk) {
            delete ENCRYPTED_SHEET_ROW_MEMO_[mk];
          });
          ENC_ROW_MEMO_COUNT_ = 0;
          writeKeyedSheetRecords_(ss, tName, recs);
          encryptedSheetsCount++;
        }
      });
    });


    flushDirtySheetsSafe_();
    logSystemEvent_('INFO', 'encryptExistingPii', 'LOCAL_NODE', 'admin', 'เข้ารหัสข้อมูลลูกค้าและเบอร์โทรใน Google Sheets เรียบร้อย', { sheetsProcessed: encryptedSheetsCount });
    Logger.log('🔒 เข้ารหัสข้อมูลลูกค้าและเบอร์โทรใน Google Sheets เรียบร้อยแล้ว (' + encryptedSheetsCount + ' แท็บ)');
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}


// ============================================================================
// 🔐🧹 ระบบลบและพรางข้อมูลส่วนบุคคลประจำปี & ล้างรูปเก่า (จำกัดเวลาปลอดภัยสำหรับ 40 กลุ่ม)
// ============================================================================


const RETENTION_PII_DAYS = 365;
const RETENTION_TX_RECORD_DAYS = 730;
const RETENTION_PHOTO_MONTHS = 12;
const RETENTION_PDF_MONTHS = 24;
const MAX_CLEANUP_EXEC_MS = 240000; // หยุดพักอัตโนมัติที่ 4 นาที ป้องกันเกินโควตา 6 นาทีของ Google


// แปลงวันที่รูปแบบไทยและสากลโดยยึดเขตเวลาประเทศไทย (GMT+7) ตายตัว 100% ทุกโหนด ไม่ขึ้นกับ Timezone ของไฟล์สคริปต์
function parseAnyRecordDateMs_(rawVal) {
  if (!rawVal || rawVal === true) return 0;
  if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
  const s = String(rawVal).trim();
  if (!s || s === '-') return 0;


  const thMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?(?:\.(\d+))?)?/);
  if (thMatch) {
    let yr = parseInt(thMatch[3], 10);
    if (yr > 2400) yr -= 543;
    const msSub = thMatch[7] ? parseInt((thMatch[7] + '00').substring(0, 3), 10) : 0;
    const ms = Date.UTC(
      yr,
      (parseInt(thMatch[2], 10) || 1) - 1,
      parseInt(thMatch[1], 10) || 1,
      parseInt(thMatch[4] || '0', 10),
      parseInt(thMatch[5] || '0', 10),
      parseInt(thMatch[6] || '0', 10),
      msSub || 0
    ) - (7 * 3600 * 1000);
    if (!isNaN(ms) && ms > 0) return ms;
  }


  const isoDateMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateMatch) {
    let yr2 = parseInt(isoDateMatch[1], 10);
    if (yr2 > 2400) yr2 -= 543;
    const ms2 = Date.UTC(
      yr2,
      (parseInt(isoDateMatch[2], 10) || 1) - 1,
      parseInt(isoDateMatch[3], 10) || 1,
      0, 0, 0, 0
    ) - (7 * 3600 * 1000);
    if (!isNaN(ms2) && ms2 > 0) return ms2;
  }


  return parseTimestampMs_(s);
}


function getJobEffectiveTimestampMs_(job) {
  if (!job || typeof job !== 'object') return 0;
  return parseJobSortTimeMs_(job) ||
         parseAnyRecordDateMs_(job.timestamp) ||
         parseAnyRecordDateMs_(job.dateTimeSaved) ||
         parseAnyRecordDateMs_(job.editedAt) ||
         parseAnyRecordDateMs_(job.techReport && job.techReport.updatedAt) || 0;
}


function getTxLoadTrueCreatedMs_(txRec) {
  if (!txRec || typeof txRec !== 'object') return 0;
  return parseAnyRecordDateMs_(txRec.originalRecordAt) ||
         parseAnyRecordDateMs_(txRec.createdAt) ||
         parseAnyRecordDateMs_(txRec.measureDate) ||
         parseAnyRecordDateMs_(txRec.recordDate) ||
         parseAnyRecordDateMs_(txRec.date) ||
         parseAnyRecordDateMs_(txRec.timestamp) ||
         parseAnyRecordDateMs_(txRec.updatedAt) || 0;
}


function filterJobArrayByCutoff_(arr, cutoffMs, closedMapOpt) {
  if (!Array.isArray(arr)) return { list: arr, removed: 0 };
  let removed = 0;
  const kept = [];
  arr.forEach(function(item) {
    if (!item || typeof item !== 'object') { kept.push(item); return; }
    const ms = getJobEffectiveTimestampMs_(item);
    if (ms > 0 && ms < cutoffMs) {
      if (item.jobType === 'fault') {
        if (!item.piiAnonymized) {
          const copy = Object.assign({}, item);
          let maskedAny = false;
          ['phone', 'tel', 'mobile', 'customerName', 'custName', 'ca', 'caNo', 'caNumber'].forEach(function(f) {
            if (copy[f] && String(copy[f]).trim() && String(copy[f]).trim() !== '-') {
              copy[f] = '-';
              maskedAny = true;
            }
          });
          if (typeof copy.formattedText === 'string' && copy.formattedText) {
            const cleanTxt = copy.formattedText
              .replace(/\b0[2689]\d[\s-]*\d{3}[\s-]*\d{3,4}\b/g, '[ลบเบอร์โทร]')
              .replace(/\b\d{12}\b/g, '[ลบเลข CA]');
            if (cleanTxt !== copy.formattedText) { copy.formattedText = cleanTxt; maskedAny = true; }
          }
          if (maskedAny) {
            copy.piiAnonymized = true;
            copy.editedAt = new Date().toISOString();
            removed++;
          }
          kept.push(copy);
        } else {
          kept.push(item);
        }
        return;
      }
      // งานค้างที่ยังไม่เสร็จสิ้น ห้ามลบอัตโนมัติแม้เกิน 1 ปี
      if (!isJobCompletedServer_(item, closedMapOpt)) {
        kept.push(item);
        return;
      }
      removed++;
      return;
    }
    kept.push(item);
  });
  return { list: kept, removed: removed };
}


function executeAnnualPiiCleanupCore_(isDryRun) {
  const startMs = Date.now();
  const nowMs = startMs;
  const piiCutoffMs = nowMs - (RETENTION_PII_DAYS * 24 * 60 * 60 * 1000);
  const txDeleteCutoffMs = nowMs - (RETENTION_TX_RECORD_DAYS * 24 * 60 * 60 * 1000);
  const groups = getAllActiveSystemGroups_([]);


  let purgedJobsCount = 0, anonymizedTxCount = 0, deletedOldTxCount = 0;
  let purgedBackupItemsCount = 0, trashedExpiredTxPdfsCount = 0, stoppedByTimeLimit = false;
  const expiredTxPdfQueue = [];


  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    if (Date.now() - startMs > MAX_CLEANUP_EXEC_MS) {
      stoppedByTimeLimit = true;
      break;
    }
    const cleanGrp = normalizePeaGroupNameServer_(groups[gIdx]) || 'กฟส.บึง';
    if (!hasExistingLocalGroupData_(cleanGrp)) continue;


    const lock = LockService.getScriptLock();
    if (!isDryRun && !lock.tryLock(SCRIPT_LOCK_WAIT_MS)) continue;


    try {
      const ss = openGroupSpreadsheet_(cleanGrp);
      const stObj = getStatePool_(cleanGrp);
      const closedMap = (stObj && stObj.closedJobsMap) || {};
      const rawJobRows = readKeyedSheetRecords_(ss, SHEET_JOBS, false);
      if (rawJobRows.length > 0) {
        const rawJobs = rawJobRows.map(function(r) { return r.data; }).filter(Boolean);
        const jobRes = filterJobArrayByCutoff_(rawJobs, piiCutoffMs, closedMap);
        if (jobRes.removed > 0) {
          purgedJobsCount += jobRes.removed;
          if (!isDryRun) {
            const keptKeys = new Set(jobRes.list.map(getRawJobKey_).filter(Boolean));
            stObj.deletedJobsMap = stObj.deletedJobsMap || {};
            let addedTombstone = false;
            rawJobs.forEach(function(oldJ) {
              if (!oldJ || oldJ.jobType === 'fault') return;
              const rk = getRawJobKey_(oldJ);
              if (rk && !keptKeys.has(rk)) {
                stObj.deletedJobsMap[rk] = nowMs;
                if (stObj.closedJobsMap) delete stObj.closedJobsMap[rk];
                addedTombstone = true;
              }
            });
            if (addedTombstone) {
              stObj.deletedJobsMap = pruneAgedRegistry_(stObj.deletedJobsMap, false);
              stObj.lastSheetWriteMs = nowMs;
              saveStatePool_(cleanGrp, stObj, true);
            }
            saveJobsPool_(cleanGrp, jobRes.list, true, stObj.closedJobsMap);
          }
        }
      }


      const txList = getTxLoadPool_(cleanGrp);
      let txChanged = false;
      const nextTxList = [];


      txList.forEach(function(rec) {
        if (!rec || typeof rec !== 'object') return;
        if (rec.deleted) { nextTxList.push(rec); return; }
        const recMs = getTxLoadTrueCreatedMs_(rec);
        if (recMs > 0 && recMs < txDeleteCutoffMs) {
          const oldPdfRef = rec.pdfFileId || rec.pdfUrl || '';
          if (oldPdfRef) expiredTxPdfQueue.push({ ref: oldPdfRef, grp: cleanGrp });
          deletedOldTxCount++;
          txChanged = true;
          // สร้าง Tombstone ปลอดข้อมูลส่วนบุคคลไว้ 35 วัน เพื่อให้เครื่องลูกข่ายล้างแคช IndexedDB ตามหลังบ้านอัตโนมัติ
          if (rec.id) {
            nextTxList.push({
              id: String(rec.id).trim(),
              ownerGroup: cleanGrp,
              deleted: true,
              updatedAt: new Date(Math.max(nowMs, parseTimestampMs_(rec.updatedAt) + 1000)).toISOString()
            });
          }
          return;
        }
        if (recMs > 0 && recMs < piiCutoffMs && !rec.piiAnonymized) {
          let hasPii = false;
          const copy = Object.assign({}, rec);
          for (let i = 0; i < TX_CUSTOMER_PII_FIELDS_.length; i++) {
            const f = TX_CUSTOMER_PII_FIELDS_[i];
            if (copy[f] && String(copy[f]).trim() && String(copy[f]).trim() !== '-') {
              copy[f] = '-';
              hasPii = true;
            }
          }
          if (hasPii) {
            copy.originalRecordAt = rec.originalRecordAt || rec.createdAt || rec.measureDate || rec.date || rec.updatedAt;
            copy.piiAnonymized = true;
            copy.updatedAt = new Date(Math.max(nowMs, parseTimestampMs_(rec.updatedAt) + 1000)).toISOString();
            anonymizedTxCount++;
            txChanged = true;
            nextTxList.push(copy);
            return;
          }
        }
        nextTxList.push(rec);
      });


      if (txChanged && !isDryRun) saveTxLoadPool_(cleanGrp, nextTxList, true);


      const backupsMap = getBackupsPool_(cleanGrp);
      let bkChanged = false;
      const nextBackupsMap = Object.assign({}, backupsMap);


      Object.keys(nextBackupsMap).forEach(function(bkKey) {
        const bkObj = nextBackupsMap[bkKey];
        if (!bkObj || typeof bkObj !== 'object') return;
        const bkCopy = Object.assign({}, bkObj);
        let thisBkTouched = false;


        if (Array.isArray(bkCopy.outages)) {
          const rOut = filterJobArrayByCutoff_(bkCopy.outages, piiCutoffMs, closedMap);
          if (rOut.removed > 0) { bkCopy.outages = rOut.list; purgedBackupItemsCount += rOut.removed; thisBkTouched = true; }
        }
        if (Array.isArray(bkCopy.faults)) {
          const rFlt = filterJobArrayByCutoff_(bkCopy.faults, piiCutoffMs, closedMap);
          if (rFlt.removed > 0) { bkCopy.faults = rFlt.list; purgedBackupItemsCount += rFlt.removed; thisBkTouched = true; }
        }
        if (bkCopy.settings && typeof bkCopy.settings === 'object') {
          const nextSet = Object.assign({}, bkCopy.settings);
          const bkAgeMs = parseAnyRecordDateMs_(bkCopy.updatedAt);


          ['outageHistory', 'faultHistory', 'elecReportsComplete_all', 'fault_reports_all'].forEach(function(sk) {
            const v = nextSet[sk];
            if (Array.isArray(v)) {
              const rArr = filterJobArrayByCutoff_(v, piiCutoffMs, closedMap);
              if (rArr.removed > 0) { nextSet[sk] = rArr.list; purgedBackupItemsCount += rArr.removed; thisBkTouched = true; }
            } else if (typeof v === 'string' && v.trim().charAt(0) === '[') {
              try {
                const parsedArr = JSON.parse(v);
                const rJson = filterJobArrayByCutoff_(parsedArr, piiCutoffMs, closedMap);
                if (rJson.removed > 0) { nextSet[sk] = JSON.stringify(rJson.list); purgedBackupItemsCount += rJson.removed; thisBkTouched = true; }
              } catch (e) {}
            }
          });


          if (bkAgeMs > 0 && bkAgeMs < piiCutoffMs) {
            ['overdue_ca_list', 'elec_ca_overdue_list'].forEach(function(caKey) {
              if (nextSet[caKey] && String(nextSet[caKey]) !== '[]' && String(nextSet[caKey]) !== '') {
                nextSet[caKey] = Array.isArray(nextSet[caKey]) ? [] : '';
                purgedBackupItemsCount++;
                thisBkTouched = true;
              }
            });
          }
          bkCopy.settings = nextSet;
        }


        if (thisBkTouched) {
          bkCopy.updatedAt = new Date().toISOString();
          nextBackupsMap[bkKey] = bkCopy;
          bkChanged = true;
        }
      });


      if (bkChanged && !isDryRun) saveBackupsPool_(cleanGrp, nextBackupsMap, true);
      if (!isDryRun) flushDirtySheetsSafe_();
    } catch (grpCleanupErr) {
      logSystemEvent_('WARN', 'autoPiiCleanupSkipBusy', cleanGrp, 'SYSTEM_TRIGGER', 'ข้ามการล้างข้อมูลประจำปีของสาขานี้ชั่วคราวเนื่องจากฐานข้อมูลหนาแน่น', grpCleanupErr);
    } finally {
      if (!isDryRun) { try { lock.releaseLock(); } catch (e) {} }
    }
  }


  if (!isDryRun && expiredTxPdfQueue.length > 0) {
    expiredTxPdfQueue.forEach(function(item) {
      if (Date.now() - startMs <= MAX_CLEANUP_EXEC_MS + 30000) {
        if (trashTxPdfFileSafe_(item.ref, item.grp, { role: 'admin' }).trashed) trashedExpiredTxPdfsCount++;
      }
    });
  }


  const report = {
    mode: isDryRun ? 'DRY_RUN_PREVIEW' : 'ACTUAL_PII_CLEANUP',
    retentionPiiDays: RETENTION_PII_DAYS,
    purgedJobsCount: purgedJobsCount,
    anonymizedTxCustomerCount: anonymizedTxCount,
    deletedExpiredTxCount: deletedOldTxCount,
    trashedExpiredTxPdfsCount: trashedExpiredTxPdfsCount,
    purgedBackupItemsCount: purgedBackupItemsCount,
    stoppedByTimeLimit: stoppedByTimeLimit
  };


  Logger.log('🔐 สรุปผลตรวจสอบ/ล้างข้อมูลผู้ใช้ไฟประจำปี (PDPA): ' + JSON.stringify(report));
  if (!isDryRun && (purgedJobsCount > 0 || anonymizedTxCount > 0 || deletedOldTxCount > 0 || purgedBackupItemsCount > 0 || stoppedByTimeLimit)) {
    logSystemEvent_(stoppedByTimeLimit ? 'WARN' : 'INFO', 'autoPiiCleanup', 'LOCAL_NODE', 'SYSTEM_TRIGGER', 'ล้างและพรางข้อมูลผู้ใช้ไฟที่เกิน 1 ปีตามมาตรฐาน PDPA เรียบร้อย', report);
  }
  return report;
}


function previewPiiCleanupReport() { return executeAnnualPiiCleanupCore_(true); }
function runScheduledPiiCleanup() { return executeAnnualPiiCleanupCore_(false); }


function runMonthlyMasterMaintenance() {
  const piiRes = executeAnnualPiiCleanupCore_(false);
  const mediaRes = (typeof executeMediaCleanupCore_ === 'function') ? executeMediaCleanupCore_(false) : null;
  return { piiCleanup: piiRes, mediaCleanup: mediaRes };
}


function setupMonthlyMasterCleanupTrigger() {
  const handlersToReplace = ['runScheduledMediaCleanup', 'runScheduledPiiCleanup', 'runMonthlyMasterMaintenance'];
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (handlersToReplace.indexOf(triggers[i].getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('runScheduledPiiCleanup').timeBased().onMonthDay(1).atHour(2).create();
  ScriptApp.newTrigger('runScheduledMediaCleanup').timeBased().onMonthDay(1).atHour(3).create();


  logSystemEvent_('INFO', 'setupMasterCleanup', 'LOCAL_NODE', 'admin', 'เปิดทริกเกอร์แยกเวลา ตี 2 (ล้าง PII) และ ตี 3 (ล้างรูป/PDF) ทุกวันที่ 1 ของเดือน', {
    piiRetentionDays: RETENTION_PII_DAYS,
    photoMonths: RETENTION_PHOTO_MONTHS,
    pdfMonths: RETENTION_PDF_MONTHS
  });
  Logger.log('✅ ตั้งเวลาอัตโนมัติเรียบร้อย: วันที่ 1 เวลา 02:00 น. (PDPA PII) และ 03:00 น. (รูป/PDF)');
}


function executeMediaCleanupCore_(isDryRun) {
  const startMs = Date.now();
  const rootFolder = findActiveFolderByName_(DriveApp, PHOTO_ROOT_FOLDER_NAME);
  if (!rootFolder) {
    Logger.log('ℹ️ ยังไม่มีโฟลเดอร์ ' + PHOTO_ROOT_FOLDER_NAME + ' ในระบบ');
    return { status: 'no_root_folder' };
  }


  const nowBkk = new Date(Date.now() + 7 * 3600 * 1000);
  const curYearBE = nowBkk.getUTCFullYear() + 543, curMonth = nowBkk.getUTCMonth() + 1;
  const minKeepMonths = Math.min(RETENTION_PHOTO_MONTHS, RETENTION_PDF_MONTHS);
  const cache = CacheService.getScriptCache();


  let trashedFolders = 0, trashedPhotos = 0, trashedCsvArchives = 0, trashedPdfs = 0, unlinkedTxRecords = 0, stoppedEarly = false;


  const grpIter = rootFolder.getFolders();
  while (grpIter.hasNext() && !stoppedEarly) {
    const grpFolder = grpIter.next();
    if (grpFolder.isTrashed()) continue;
    const cleanGrp = normalizePeaGroupNameServer_(grpFolder.getName()) || grpFolder.getName();
    const expiredPdfIdsMap = {};
    let hasExpiredPdfInGroup = false;


    const ymIter = grpFolder.getFolders();
    while (ymIter.hasNext()) {
      if (Date.now() - startMs > MAX_CLEANUP_EXEC_MS) { stoppedEarly = true; break; }
      const ymFolder = ymIter.next();
      if (ymFolder.isTrashed()) continue;


      const ymName = String(ymFolder.getName() || '').trim();
      const m = ymName.match(/^(\d{4})-(\d{2})$/);
      if (!m) continue;


      const fYearBE = parseInt(m[1], 10), fMonth = parseInt(m[2], 10);
      if (fYearBE < 2560 || fYearBE > 2700 || fMonth < 1 || fMonth > 12) continue;


      const ageMonths = (curYearBE - fYearBE) * 12 + (curMonth - fMonth);
      if (ageMonths <= minKeepMonths) continue;


      const photoExpired = (ageMonths > RETENTION_PHOTO_MONTHS);
      const pdfExpired = (ageMonths > RETENTION_PDF_MONTHS);


      if (photoExpired && pdfExpired) {
        const pdfIter = ymFolder.getFilesByType('application/pdf');
        while (pdfIter.hasNext()) {
          const pf = pdfIter.next();
          if (!pf.isTrashed()) { expiredPdfIdsMap[pf.getId()] = true; hasExpiredPdfInGroup = true; trashedPdfs++; }
        }
        if (!isDryRun) {
          ymFolder.setTrashed(true);
          try { cache.remove('PEA_PHDIR_' + computeMd5Hex_(cleanGrp + '_' + ymName).substring(0, 16)); } catch (e) {}
        }
        trashedFolders++;
        continue;
      }


      const fileIter = ymFolder.getFiles();
      let hasRemainingActiveFile = false;
      while (fileIter.hasNext()) {
        if (Date.now() - startMs > MAX_CLEANUP_EXEC_MS) { stoppedEarly = true; hasRemainingActiveFile = true; break; }
        const f = fileIter.next();
        if (f.isTrashed()) continue;
        const mime = String(f.getMimeType() || '').toLowerCase();
        const fName = String(f.getName() || '').toLowerCase();
        const isPdf = (mime === 'application/pdf');
        const isCsvArchive = (mime === 'text/csv' || fName.slice(-4) === '.csv');


        if (isPdf && pdfExpired) {
          expiredPdfIdsMap[f.getId()] = true; hasExpiredPdfInGroup = true; trashedPdfs++;
          if (!isDryRun) f.setTrashed(true);
        } else if (isCsvArchive && photoExpired) {
          // ไฟล์สำรอง CSV มีข้อมูลชื่อและเบอร์โทร Plaintext ให้ลบที่ 12 เดือนสอดคล้องเกณฑ์ PDPA 365 วัน
          trashedCsvArchives++;
          if (!isDryRun) f.setTrashed(true);
        } else if (!isPdf && !isCsvArchive && photoExpired) {
          trashedPhotos++;
          if (!isDryRun) f.setTrashed(true);
        } else {
          hasRemainingActiveFile = true;
        }
      }


      if (!hasRemainingActiveFile && !stoppedEarly) {
        if (!isDryRun) {
          ymFolder.setTrashed(true);
          try { cache.remove('PEA_PHDIR_' + computeMd5Hex_(cleanGrp + '_' + ymName).substring(0, 16)); } catch (e) {}
        }
        trashedFolders++;
      }
    }


    if (!isDryRun && hasExpiredPdfInGroup && hasExistingLocalGroupData_(cleanGrp)) {
      const cLock = LockService.getScriptLock();
      if (cLock.tryLock(SCRIPT_LOCK_WAIT_MS)) {
        try {
          const txList = getTxLoadPool_(cleanGrp);
          let changed = false;
          const nextList = txList.map(function(item) {
            if (!item || item.deleted) return item;
            const fid = extractDriveFileIdServer_(item.pdfFileId || item.pdfUrl);
            if (fid && expiredPdfIdsMap[fid]) {
              changed = true; unlinkedTxRecords++;
              return Object.assign({}, item, {
                pdfUrl: '', pdfFileId: '', pdfFp: '',
                updatedAt: new Date(Math.max(Date.now(), parseTimestampMs_(item.updatedAt) + 1000)).toISOString()
              });
            }
            return item;
          });
          if (changed) { saveTxLoadPool_(cleanGrp, nextList, true); flushDirtySheetsSafe_(); }
        } catch (txCleanErr) {
          logSystemEvent_('WARN', 'autoMediaCleanupTxSkip', cleanGrp, 'SYSTEM_TRIGGER', 'ข้ามการตัดลิงก์ PDF ชั่วคราวเนื่องจากฐานข้อมูลหนาแน่น', txCleanErr);
        } finally {
          try { cLock.releaseLock(); } catch (e) {}
        }
      }
    }
  }


  const summary = {
    mode: isDryRun ? 'DRY_RUN_PREVIEW' : 'ACTUAL_CLEANUP',
    retentionPhotoMonths: RETENTION_PHOTO_MONTHS,
    retentionPdfMonths: RETENTION_PDF_MONTHS,
    trashedMonthFolders: trashedFolders,
    trashedPhotos: trashedPhotos,
    trashedCsvArchives: trashedCsvArchives,
    trashedPdfs: trashedPdfs,
    unlinkedTxRecords: unlinkedTxRecords,
    stoppedByTimeLimit: stoppedEarly
  };


  Logger.log('🧹 สรุปผลตรวจสอบ/ทำความสะอาดไฟล์เก่า: ' + JSON.stringify(summary));
  if (!isDryRun && (trashedFolders > 0 || trashedPhotos > 0 || trashedCsvArchives > 0 || trashedPdfs > 0 || stoppedEarly)) {
    logSystemEvent_(
      stoppedEarly ? 'WARN' : 'INFO',
      'autoMediaCleanup',
      'LOCAL_NODE',
      'SYSTEM_TRIGGER',
      stoppedEarly ? 'ทำความสะอาดไฟล์เก่าบางส่วน (พักรอรอบถัดไปตามเพดานเวลา)' : 'ทำความสะอาดรูป, CSV และ PDF ที่เกินกำหนดเรียบร้อย',
      summary
    );
  }
  return summary;
}


function previewMediaCleanupReport() { return executeMediaCleanupCore_(true); }
function runScheduledMediaCleanup() { return executeMediaCleanupCore_(false); }


// ============================================================================
// ============================================================================
// ============================================================================
// 📡 Public Outage Radar API (Read-Only RAM Cache — Zero Internal Data Exposure)
// ============================================================================


const PUBLIC_OUTAGE_CACHE_SEC_ = 900;


function getPublicOutageCacheKey_(groupName) {
  const cleanGrp = normalizePeaGroupNameServer_(groupName) || 'กฟส.บึง';
  const todayStr = Utilities.formatDate(new Date(), 'GMT+7', 'yyyyMMdd');
  return 'PEA_PUB_OUT_V3_' + todayStr + '_' + computeMd5Hex_(cleanGrp).substring(0, 12);
}


function invalidatePublicOutageCache_(groupName) {
  try { CacheService.getScriptCache().remove(getPublicOutageCacheKey_(groupName)); } catch (e) {}
}


function sanitizePublicZoneServer_(rawZone) {
  if (!rawZone || typeof rawZone !== 'object') return null;
  if (rawZone.t === 'c' && Array.isArray(rawZone.c) && rawZone.c.length >= 2) {
    const la = parseFloat(rawZone.c[0]), lo = parseFloat(rawZone.c[1]), r = Math.round(Number(rawZone.r) || 0);
    if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && r >= 20 && r <= 20000) {
      return { t: 'c', c: [Number(la.toFixed(5)), Number(lo.toFixed(5))], r: r };
    }
  }
  if (rawZone.t === 'p' && Array.isArray(rawZone.p)) {
    const pts = [];
    for (let i = 0; i < rawZone.p.length && pts.length < 30; i++) {
      const pt = rawZone.p[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const la = parseFloat(pt[0]), lo = parseFloat(pt[1]);
      if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180) {
        pts.push([Number(la.toFixed(5)), Number(lo.toFixed(5))]);
      }
    }
    if (pts.length >= 3) return { t: 'p', p: pts };
  }
  return null;
}


function handleGetPublicOutagesFast_(e) {
  const rawGroup = cleanGroupParam_(e && e.parameter ? e.parameter.group : '');
  const targetGrp = normalizePeaGroupNameServer_(rawGroup) || 'กฟส.บึง';
  const cache = CacheService.getScriptCache();
  const cacheKey = getPublicOutageCacheKey_(targetGrp);


  const cachedJson = cache.get(cacheKey);
  if (cachedJson) {
    return ContentService.createTextOutput(cachedJson).setMimeType(ContentService.MimeType.JSON);
  }


  const allNodesMap = getMasterGroupNodesRoutingMap_();
  const knownGroups = ['กฟส.บึง'];
  Object.keys(allNodesMap || {}).forEach(function(g) {
    const ng = normalizePeaGroupNameServer_(g);
    if (ng && knownGroups.indexOf(ng) === -1) knownGroups.push(ng);
  });


  if (!hasExistingLocalGroupData_(targetGrp)) {
    return buildJsonResponse_({ status: 'ok', group: targetGrp, groups: knownGroups, plans: [], updatedAt: new Date().toISOString() });
  }


  const todayIso = Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM-dd');
  const stateObj = getStatePool_(targetGrp);
  const pmShard = (stateObj && stateObj.techLocations && stateObj.techLocations[PM_LOC_PREFIX + targetGrp]) || null;
  const plansMap = (pmShard && pmShard.pmPlansMap) || {};
  const publicPlans = [];


  Object.keys(plansMap).forEach(function(pid) {
    const p = plansMap[pid];
    if (!p || p.pmDeleted) return;
    if (!(p.pub === 1 || p.pub === true)) return;
    if (p.isEmergency === true || p.isEmergency === 1 || String(p.category || '').trim().toLowerCase() === 'emergency') return;
    if (String(p.id || pid || '').trim().toLowerCase().indexOf('emg_') === 0) return;
    const rawTimeSlot = String(p.timeSlot || '').trim();
    if (/เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(rawTimeSlot)) return;
    const dateStr = String(p.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || dateStr < todayIso) return;
    const isDonePlan = String(p.status || '').toLowerCase() === 'done';
    if (isDonePlan && dateStr !== todayIso) return;
    const cleanZone = sanitizePublicZoneServer_(p.oz);
    if (!cleanZone) return;


    const publicCauseTitle = String(p.pbn || p.pubNote || p.title || 'แผนดับไฟปฏิบัติงานปรับปรุงระบบจำหน่าย').trim();
    const cleanChkPub = publicCauseTitle.replace(/^\[\[PLS:[^\]]*\]\]\s*/i, '');
    const cleanChkTitle = String(p.title || '').replace(/^\[\[PLS:[^\]]*\]\]\s*/i, '');
    if (/เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(cleanChkPub) || /เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(cleanChkTitle)) return;
    const publicPlacesDetail = String(p.pbp || p.pubPlaces || p.detail || '').trim();
    const rawRt = String(p.rt || p.restoredTime || '').trim();
    const mRt = rawRt.match(/^([01]?\d|2[0-3])[:.](\d{2})$/);
    const cleanRt = mRt ? (('0' + mRt[1]).slice(-2) + '.' + mRt[2]) : '';


    const outPlanObj = {
      id: String(p.id || pid),
      date: dateStr,
      timeSlot: String(p.timeSlot || '09.00-16.00'),
      category: String(p.category || 'patrol'),
      status: isDonePlan ? 'done' : 'pending',
      restoredTime: cleanRt,
      title: publicCauseTitle.substring(0, 200),
      detail: publicPlacesDetail.substring(0, 900),
      zone: cleanZone
    };
    if (p.pls && typeof p.pls === 'object') {
      outPlanObj.pls = p.pls;
    } else if (isDonePlan) {
      outPlanObj.pls = { s: 'restored', e: '', a: cleanRt, n: 'เจ้าหน้าที่แก้ไขและจ่ายกระแสไฟฟ้าคืนเรียบร้อยแล้ว' };
    }
    publicPlans.push(outPlanObj);
  });


  // ซ่อนรายการเหตุฉุกเฉินทั้งหมดออกจากเรดาร์ตรวจสอบพื้นที่แผนดับไฟล่วงหน้าประชาชน (แสดงเฉพาะแผนดับไฟตามกำหนดการล่วงหน้าเท่านั้น)
  publicPlans.sort(function(a, b) {
    return String(a.date).localeCompare(String(b.date)) || String(a.timeSlot).localeCompare(String(b.timeSlot));
  });


  const outJson = JSON.stringify({
    status: 'ok',
    group: targetGrp,
    groups: knownGroups,
    plans: publicPlans,
    updatedAt: new Date().toISOString()
  });


  try { cache.put(cacheKey, outJson, PUBLIC_OUTAGE_CACHE_SEC_); } catch (err) {}
  return ContentService.createTextOutput(outJson).setMimeType(ContentService.MimeType.JSON);
}


function parseJsonShardPayloadServer_(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const raw = entry.recordsJson || entry.payloadJson || '';
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (e) {}
  }
  return entry;
}


function mergeMaterialCatalogShardServer_(oldEntry, incEntry, groupName) {
  if (!oldEntry || typeof oldEntry !== 'object') {
    return Object.assign({}, incEntry, { group: groupName, isSystemRegistry: true, isSystemShard: true });
  }
  if (!incEntry || typeof incEntry !== 'object') {
    return Object.assign({}, oldEntry, { group: groupName, isSystemRegistry: true, isSystemShard: true });
  }
  const oldObj = parseJsonShardPayloadServer_(oldEntry) || {};
  const incObj = parseJsonShardPayloadServer_(incEntry) || {};
  const oldUpdMs = parseTimestampMs_(oldObj.updatedAt || oldEntry.updatedAt || oldEntry.lastSeenAt);
  const incUpdMs = parseTimestampMs_(incObj.updatedAt || incEntry.updatedAt || incEntry.lastSeenAt);
  const incNewer = incUpdMs >= oldUpdMs;

  const customByCode = {};
  const ingestCustoms = function(arr, parentMs) {
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      if (!it || typeof it !== 'object') continue;
      const code = String(it.code || '').trim();
      const name = String(it.name || '').trim();
      if (!code || (!name && !it._deleted)) continue;
      const k = code.toLowerCase();
      const itMs = parseTimestampMs_(it.updatedAt) || parentMs || 0;
      const ex = customByCode[k];
      if (!ex || itMs >= ex._ms) {
        customByCode[k] = {
          code: code,
          name: name,
          updatedAt: it.updatedAt || new Date(itMs || Date.now()).toISOString(),
          _deleted: Boolean(it._deleted),
          _ms: itMs
        };
      }
    }
  };
  ingestCustoms(oldObj.customItems, oldUpdMs);
  ingestCustoms(incObj.customItems, incUpdMs);

  const mergedCustomItems = [];
  const mergedTombstoneItems = [];
  Object.keys(customByCode).forEach(function(k) {
    const rec = customByCode[k];
    if (!rec._deleted && rec.name) {
      mergedCustomItems.push({ code: rec.code, name: rec.name, updatedAt: rec.updatedAt });
    } else if (rec._deleted) {
      mergedTombstoneItems.push({ code: rec.code, name: rec.name || '', updatedAt: rec.updatedAt, _deleted: true, _ms: rec._ms || 0 });
    }
  });
  mergedTombstoneItems.sort(function(a, b) { return (b._ms || 0) - (a._ms || 0); });
  const finalCustomItemsPayload = mergedCustomItems.slice(0, 250).concat(
    mergedTombstoneItems.slice(0, 120).map(function(t) {
      return { code: t.code, name: t.name, updatedAt: t.updatedAt, _deleted: true };
    })
  );

  const kitsById = {};
  const ingestKits = function(arr, parentMs) {
    if (!Array.isArray(arr)) return;
    for (let i = 0; i < arr.length; i++) {
      const kit = arr[i];
      if (!kit || typeof kit !== 'object' || !kit.id) continue;
      const kid = String(kit.id).trim();
      const kKey = kid.toLowerCase();
      const kMs = parseTimestampMs_(kit.updatedAt) || parentMs || 0;
      const ex = kitsById[kKey];
      if (!ex || kMs >= ex._ms) {
        kitsById[kKey] = Object.assign({}, kit, {
          id: kid,
          updatedAt: kit.updatedAt || new Date(kMs || Date.now()).toISOString(),
          _deleted: Boolean(kit._deleted),
          _ms: kMs
        });
      }
    }
  };
  ingestKits(oldObj.customKits, oldUpdMs);
  ingestKits(incObj.customKits, incUpdMs);
  const activeKits = [];
  const deletedKitTombstones = [];
  Object.keys(kitsById).forEach(function(kKey) {
    const copy = Object.assign({}, kitsById[kKey]);
    const ms = copy._ms || 0;
    delete copy._ms;
    if (copy._deleted) {
      deletedKitTombstones.push({ id: copy.id, updatedAt: copy.updatedAt, _deleted: true, _ms: ms });
    } else {
      delete copy._deleted;
      activeKits.push(copy);
    }
  });
  deletedKitTombstones.sort(function(a, b) { return (b._ms || 0) - (a._ms || 0); });
  const mergedKits = activeKits.slice(0, 40).concat(
    deletedKitTombstones.slice(0, 40).map(function(t) {
      return { id: t.id, updatedAt: t.updatedAt, _deleted: true };
    })
  );

  const primaryDel = incNewer ? incObj.deletedDefaultCodes : oldObj.deletedDefaultCodes;
  const deletedDefaultCodes = Array.isArray(primaryDel) ? primaryDel.slice(0, 100) : [];
  const bestIso = (incNewer
    ? (incObj.updatedAt || incEntry.updatedAt || incEntry.lastSeenAt)
    : (oldObj.updatedAt || oldEntry.updatedAt || oldEntry.lastSeenAt)) || new Date().toISOString();

  const mergedPayload = {
    version: 2,
    updatedAt: bestIso,
    customItems: finalCustomItemsPayload,
    deletedDefaultCodes: deletedDefaultCodes,
    customKits: mergedKits
  };

  return Object.assign({}, oldEntry, incNewer ? incEntry : {}, {
    name: MAT_CATALOG_LOC_PREFIX + groupName,
    group: groupName,
    isSystemRegistry: true,
    isSystemShard: true,
    updatedAt: bestIso,
    lastSeenAt: bestIso,
    recordsJson: JSON.stringify(mergedPayload)
  });
}


function mergeBranchPrefsShardServer_(oldEntry, incEntry, groupName) {
  if (!oldEntry || typeof oldEntry !== 'object') {
    return Object.assign({}, incEntry, { group: groupName, isSystemRegistry: true, isSystemShard: true });
  }
  if (!incEntry || typeof incEntry !== 'object') {
    return Object.assign({}, oldEntry, { group: groupName, isSystemRegistry: true, isSystemShard: true });
  }
  const oldObj = parseJsonShardPayloadServer_(oldEntry) || {};
  const incObj = parseJsonShardPayloadServer_(incEntry) || {};
  const oldFields = (oldObj.fields && typeof oldObj.fields === 'object') ? oldObj.fields : {};
  const incFields = (incObj.fields && typeof incObj.fields === 'object') ? incObj.fields : {};
  const mergedFields = {};
  const fieldKeys = ['stations', 'tambons', 'issues', 'stripWords', 'stripRules'];

  for (let i = 0; i < fieldKeys.length; i++) {
    const fk = fieldKeys[i];
    const of = oldFields[fk];
    const nf = incFields[fk];
    if (of && nf) {
      const oMs = parseTimestampMs_(of.updatedAt) || parseTimestampMs_(oldObj.updatedAt) || 0;
      const nMs = parseTimestampMs_(nf.updatedAt) || parseTimestampMs_(incObj.updatedAt) || 0;
      mergedFields[fk] = (nMs >= oMs) ? nf : of;
    } else if (nf || of) {
      mergedFields[fk] = nf || of;
    }
  }

  const oldMs = parseTimestampMs_(oldObj.updatedAt || oldEntry.updatedAt);
  const incMs = parseTimestampMs_(incObj.updatedAt || incEntry.updatedAt);
  const bestIso = (incMs >= oldMs
    ? (incObj.updatedAt || incEntry.updatedAt)
    : (oldObj.updatedAt || oldEntry.updatedAt)) || new Date().toISOString();

  return Object.assign({}, oldEntry, incMs >= oldMs ? incEntry : {}, {
    name: BRANCH_PREFS_LOC_PREFIX + groupName,
    group: groupName,
    isSystemRegistry: true,
    isSystemShard: true,
    updatedAt: bestIso,
    lastSeenAt: bestIso,
    recordsJson: JSON.stringify({
      version: 1,
      updatedAt: bestIso,
      fields: mergedFields
    })
  });
}


function sanitizePublicEmergencyAreaServer_(rawArea, targetGrp) {
  let s = String(rawArea || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!s) return 'พื้นที่บริการ ' + targetGrp;
  s = s.replace(/https?:\/\/\S+/gi, ' ')
       .replace(/0\d[\d\-\s]{7,12}/g, ' ')
       .replace(/\b\d{6,}\b/g, ' ')
       .replace(/(?:บ้านเลขที่|เลขที่)\s*[\d\/\-ก-ฮA-Za-z]+/gi, ' ')
       .replace(/\b\d{1,4}\s*\/\s*\d{1,4}\b/g, ' ')
       .replace(/(?:คุณ|นาย|นางสาว|นาง|น\.ส\.|ผู้แจ้ง)\s*[^\s,;|()]{1,35}/g, ' ')
       .replace(/\s+/g, ' ')
       .trim();
  if (!s || s.length < 2) return 'พื้นที่บริการ ' + targetGrp;
  return s.substring(0, 85);
}


function classifyPublicEmergencyTitleServer_(job, isFault) {
  if (isFault) return 'เหตุฉุกเฉินระบบจำหน่ายแรงสูงขัดข้องนอกแผน';
  const rawIssue = String((job && job.issueType) || '').trim();
  if (/(?:มิเตอร์|จดหน่วย|ขอติดตั้ง|ขอตัด|ขอต่อ|ย้ายมิเตอร์|ทดสอบมิเตอร์)/i.test(rawIssue)) {
    return '';
  }
  if (/หม้อแปลง/i.test(rawIssue)) return 'เหตุฉุกเฉินหม้อแปลงจำหน่ายขัดข้องนอกแผน';
  if (/ต้นไม้|กิ่งไม้/i.test(rawIssue)) return 'เหตุฉุกเฉินต้นไม้/กิ่งไม้กระทบสายไฟฟ้า';
  if (/เสาไฟ|เสาล้ม|รถชนเสา/i.test(rawIssue)) return 'เหตุฉุกเฉินเสาไฟฟ้า/อุปกรณ์ระบบจำหน่ายชำรุด';
  if (/สายขาด|สายไฟ/i.test(rawIssue)) return 'เหตุฉุกเฉินสายไฟฟ้าขัดข้องนอกแผน';
  if (/ไฟตก|เฟส/i.test(rawIssue)) return 'เหตุฉุกเฉินกระแสไฟฟ้าขัดข้องบางเฟส';
  return 'เหตุฉุกเฉินกระแสไฟฟ้าขัดข้องนอกแผน';
}


function calcMetersServer_(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = function(d) { return d * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}


function buildPublicEmergencyOutageZonesServer_(targetGrp, stateObj, todayIso) {
  const jobsList = getJobsPool_(targetGrp) || [];
  if (!jobsList.length) return [];
  const closedMap = (stateObj && stateObj.closedJobsMap) || {};
  const deletedMap = (stateObj && stateObj.deletedJobsMap) || {};
  const nowMs = Date.now();
  const maxActiveAgeMs = 36 * 3600 * 1000;
  const maxDoneShowMs = 3 * 3600 * 1000;
  const candidates = [];

  for (let i = 0; i < jobsList.length; i++) {
    const job = jobsList[i];
    if (!job || typeof job !== 'object' || job.jobType === 'tech_loc') continue;
    const rk = getRawJobKey_(job);
    if (rk && deletedMap[rk] && !isJobNewerThanDelete_(job, deletedMap[rk])) continue;
    const jobGrp = normalizePeaGroupNameServer_(job.ownerGroup);
    if (jobGrp && jobGrp !== targetGrp) continue;

    const isFault = (job.jobType === 'fault');
    const safeTitle = classifyPublicEmergencyTitleServer_(job, isFault);
    if (!safeTitle) continue;

    const rep = (job.techReport && !isFakeAutoCloseServer_(job.techReport))
      ? job.techReport
      : ((rk && closedMap[rk] && !isFakeAutoCloseServer_(closedMap[rk])) ? closedMap[rk] : null);
    const isDone = isJobCompletedServer_(job, closedMap);
    const createdMs = parseAnyRecordDateMs_(job.timestamp || job.dateTimeSaved || job.createdAt || job.reportDate) || 0;
    const doneMs = isDone ? (parseTimestampMs_(rep && rep.updatedAt) || createdMs) : 0;

    if (!isDone) {
      if (createdMs > 0 && (nowMs - createdMs > maxActiveAgeMs)) continue;
    } else {
      if (!doneMs || (nowMs - doneMs > maxDoneShowMs)) continue;
      const doneDateIso = Utilities.formatDate(new Date(doneMs), 'GMT+7', 'yyyy-MM-dd');
      if (doneDateIso !== todayIso) continue;
    }

    const coordSource = String(
      (rep && rep.fieldGps) ||
      job.gps ||
      job.mapsUrl ||
      job.locationUrl ||
      job.mapLink ||
      ''
    ).trim();
    let coords = extractCoordsFromUrlServer_(coordSource);
    if (!coords && typeof job.formattedText === 'string') {
      const basePart = job.formattedText.split('--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
      coords = extractCoordsFromUrlServer_(basePart);
    }
    if (!coords) continue;

    const cleanArea = sanitizePublicEmergencyAreaServer_(isFault ? job.station : job.area, targetGrp);
    let progressNote = 'รับแจ้งเหตุแล้ว อยู่ระหว่างจัดชุดปฏิบัติการเข้าแก้ไข';
    let liveState = 'active';
    if (isDone) {
      liveState = 'restored';
      progressNote = 'เจ้าหน้าที่แก้ไขและจ่ายกระแสไฟฟ้าคืนเรียบร้อยแล้ว';
    } else if (job.techNav && typeof job.techNav === 'object') {
      if (job.techNav.arrivedAt) {
        progressNote = 'ทีมช่างถึงพื้นที่แล้ว กำลังดำเนินการแก้ไขระบบจำหน่าย';
      } else {
        progressNote = 'ทีมช่างกำลังเดินทางเข้าตรวจสอบและแก้ไขในพื้นที่';
      }
    }

    let restoredTime = '';
    if (isDone) {
      const rawFt = String((rep && rep.finishTime) || '').trim();
      const mFt = rawFt.match(/([01]?\d|2[0-3])[:.]([0-5]\d)/);
      if (mFt) {
        restoredTime = ('0' + mFt[1]).slice(-2) + '.' + mFt[2];
      } else if (doneMs > 0) {
        restoredTime = Utilities.formatDate(new Date(doneMs), 'GMT+7', 'HH.mm');
      }
    }

    candidates.push({
      rk: rk || String(i),
      isDone: isDone,
      isFault: isFault,
      lat: coords.lat,
      lon: coords.lon,
      title: safeTitle,
      area: cleanArea,
      progressNote: progressNote,
      liveState: liveState,
      restoredTime: restoredTime,
      sortMs: isDone ? doneMs : (createdMs || nowMs)
    });
  }

  if (!candidates.length) return [];
  candidates.sort(function(a, b) { return b.sortMs - a.sortMs; });

  const clusters = [];
  for (let c = 0; c < candidates.length; c++) {
    const item = candidates[c];
    let matchedCluster = null;
    for (let k = 0; k < clusters.length; k++) {
      const cl = clusters[k];
      if (cl.isDone !== item.isDone) continue;
      if (calcMetersServer_(cl.sumLat / cl.count, cl.sumLon / cl.count, item.lat, item.lon) <= 350) {
        matchedCluster = cl;
        break;
      }
    }
    if (matchedCluster) {
      matchedCluster.sumLat += item.lat;
      matchedCluster.sumLon += item.lon;
      matchedCluster.count += 1;
      if (matchedCluster.areas.indexOf(item.area) === -1 && matchedCluster.areas.length < 3) {
        matchedCluster.areas.push(item.area);
      }
      if (!matchedCluster.isDone && item.progressNote.indexOf('ถึงพื้นที่แล้ว') !== -1) {
        matchedCluster.progressNote = item.progressNote;
      }
    } else {
      clusters.push({
        seedKey: computeMd5Hex_(targetGrp + '|' + item.rk).substring(0, 10),
        isDone: item.isDone,
        sumLat: item.lat,
        sumLon: item.lon,
        count: 1,
        title: item.title,
        areas: [item.area],
        progressNote: item.progressNote,
        liveState: item.liveState,
        restoredTime: item.restoredTime
      });
    }
  }

  return clusters.slice(0, 25).map(function(cl) {
    // ปัดทศนิยมพิกัดเป็นระดับโซน (~110 เมตร) เพื่อคุ้มครองความเป็นส่วนตัวตามหลัก PDPA ไม่ชี้หลังคาบ้านผู้แจ้งรายบุคคล
    const safeLat = Number((cl.sumLat / cl.count).toFixed(3));
    const safeLon = Number((cl.sumLon / cl.count).toFixed(3));
    const radiusM = cl.count >= 3 ? 450 : 350;
    const areaText = cl.areas.join(', ');
    const countSuffix = cl.count > 1 ? (' (รับแจ้งในรัศมีเดียวกัน ' + cl.count + ' จุด)') : '';
    return {
      id: 'emg_' + cl.seedKey,
      date: todayIso,
      timeSlot: cl.isDone ? 'แก้ไขเสร็จสิ้น' : 'เหตุฉุกเฉินนอกแผน',
      category: 'emergency',
      isEmergency: true,
      status: cl.isDone ? 'done' : 'pending',
      restoredTime: cl.restoredTime || '',
      title: cl.title,
      detail: 'บริเวณ: ' + areaText + countSuffix + ' • สถานะ: ' + cl.progressNote,
      liveStatus: {
        s: cl.isDone ? 'restored' : 'active',
        a: cl.restoredTime || '',
        n: cl.progressNote
      },
      zone: { t: 'c', c: [safeLat, safeLon], r: radiusM }
    };
  });
}


// ============================================================================
// 📦 ระบบสำรองข้อมูลทุกสาขาลง Google Drive อัตโนมัติรายสัปดาห์ (Weekly Auto-Backup v292)
// ============================================================================
const DRIVE_AUTO_BACKUP_FOLDER_NAME = '📦 PEA_SmartGrid_Weekly_Backups';
const MAX_DRIVE_WEEKLY_SNAPSHOTS = 8;

function getOrCreateDriveWeeklyBackupFolder_() {
  const root = getOrCreateMainPhotoRootFolder_();
  const it = root.getFoldersByName(DRIVE_AUTO_BACKUP_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return root.createFolder(DRIVE_AUTO_BACKUP_FOLDER_NAME);
}

function hasWeeklyDriveBackupTrigger_() {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runWeeklyDriveSnapshotBackup') return true;
    }
  } catch (e) {}
  return false;
}

function setupWeeklyDriveBackupTrigger_(enableWeekly, actorNameOpt) {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'runWeeklyDriveSnapshotBackup') {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
    if (enableWeekly) {
      ScriptApp.newTrigger('runWeeklyDriveSnapshotBackup')
        .timeBased()
        .onWeekDay(ScriptApp.WeekDay.SUNDAY)
        .atHour(2)
        .create();
    }
    logSystemEvent_('INFO', 'setupWeeklyBackup', 'ALL', actorNameOpt || 'admin',
      enableWeekly ? 'เปิดตั้งเวลาสำรองข้อมูลทุกสาขาลง Google Drive รายสัปดาห์ (ทุกวันอาทิตย์ 02:00 น.)' : 'ปิดตั้งเวลาสำรองข้อมูลรายสัปดาห์', '');
    return Object.assign(listWeeklyDriveSnapshots_(), {
      triggerEnabled: Boolean(enableWeekly),
      message: enableWeekly
        ? 'เปิดสำรองข้อมูลอัตโนมัติทุกวันอาทิตย์ เวลา 02:00 น. เรียบร้อยแล้ว'
        : 'ปิดการสำรองข้อมูลรายสัปดาห์อัตโนมัติแล้ว'
    });
  } catch (err) {
    return { status: 'error', message: String(err.message || err) };
  }
}

function listWeeklyDriveSnapshots_() {
  try {
    const folder = getOrCreateDriveWeeklyBackupFolder_();
    const filesIt = folder.getFiles();
    const list = [];
    while (filesIt.hasNext()) {
      const f = filesIt.next();
      const name = String(f.getName() || '');
      if (name.indexOf('PEA_AllBranches_Backup_') !== 0) continue;
      list.push({
        id: f.getId(),
        name: name,
        sizeBytes: f.getSize(),
        createdAt: f.getDateCreated().toISOString(),
        url: f.getUrl()
      });
    }
    list.sort(function(a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    return {
      status: 'ok',
      folderName: folder.getName(),
      folderUrl: folder.getUrl(),
      triggerEnabled: hasWeeklyDriveBackupTrigger_(),
      maxRetained: MAX_DRIVE_WEEKLY_SNAPSHOTS,
      snapshots: list.slice(0, MAX_DRIVE_WEEKLY_SNAPSHOTS)
    };
  } catch (err) {
    return { status: 'error', message: String(err.message || err), snapshots: [] };
  }
}

function runWeeklyDriveSnapshotBackup(ctxOpt) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    return { status: 'error', busy: true, message: 'ระบบกำลังประมวลผลคิวอื่น กรุณาลองใหม่อีกครั้ง' };
  }
  try {
    const rawUsers = getUsersData_();
    const safeUsers = sanitizeUsersForClient_(rawUsers);
    const nodesMap = isWorkerNode_() ? getMasterGroupNodesRoutingMap_() : getGroupNodesMap_();
    let remoteAuthCtx = (ctxOpt && ctxOpt.authUser && ctxOpt.authToken)
      ? { authUser: ctxOpt.authUser, authToken: ctxOpt.authToken }
      : null;
    if (!remoteAuthCtx && !isWorkerNode_()) {
      const adminAcc = (rawUsers || []).find(function(u) {
        return u && u.username && parseRoleString_(u.role).role === 'admin';
      });
      if (adminAcc) {
        remoteAuthCtx = {
          authUser: adminAcc.username,
          authToken: createServerAuthToken_(adminAcc)
        };
      }
    }
    const allJobs = isWorkerNode_()
      ? assembleAllLocalHostedJobs_()
      : assembleAllGroupsJobsForAdmin_(nodesMap, rawUsers, remoteAuthCtx);

    const bkkNow = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd_HHmm');
    const fileName = 'PEA_AllBranches_Backup_' + bkkNow + '.json';
    const snapshotObj = {
      schema: 'pea-smartgrid-weekly-drive-backup-v292',
      version: 'v292',
      createdAt: new Date().toISOString(),
      createdAtTh: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm:ss'),
      nodeRole: isWorkerNode_() ? 'WORKER' : 'MASTER',
      branchCount: Object.keys(nodesMap || {}).length,
      userCount: safeUsers.length,
      jobRecordCount: Array.isArray(allJobs) ? allJobs.length : 0,
      groupNodes: nodesMap,
      users: safeUsers,
      jobs: allJobs
    };

    const folder = getOrCreateDriveWeeklyBackupFolder_();
    const createdFile = folder.createFile(fileName, JSON.stringify(snapshotObj), MimeType.PLAIN_TEXT);

    // เก็บเฉพาะไฟล์ล่าสุดไม่เกิน MAX_DRIVE_WEEKLY_SNAPSHOTS ชุด เพื่อประหยัดพื้นที่ Google Drive
    const filesIt = folder.getFiles();
    const allFiles = [];
    while (filesIt.hasNext()) {
      const f = filesIt.next();
      if (String(f.getName() || '').indexOf('PEA_AllBranches_Backup_') === 0) {
        allFiles.push(f);
      }
    }
    allFiles.sort(function(a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
    for (let k = MAX_DRIVE_WEEKLY_SNAPSHOTS; k < allFiles.length; k++) {
      try { allFiles[k].setTrashed(true); } catch (eTrash) {}
    }

    logSystemEvent_('INFO', 'weeklyDriveBackup', 'ALL', (ctxOpt && ctxOpt.triggeredBy) || 'cron',
      'สำรองข้อมูลรวมทุกสาขาลง Google Drive สำเร็จ (' + fileName + ')', {
        jobs: snapshotObj.jobRecordCount,
        branches: snapshotObj.branchCount
      });

    return Object.assign(listWeeklyDriveSnapshots_(), {
      createdFileName: createdFile.getName(),
      createdFileUrl: createdFile.getUrl(),
      jobRecordCount: snapshotObj.jobRecordCount,
      branchCount: snapshotObj.branchCount
    });
  } catch (err) {
    logSystemEvent_('ERROR', 'weeklyDriveBackup', 'ALL', (ctxOpt && ctxOpt.triggeredBy) || 'cron', 'สำรองข้อมูลลง Google Drive ล้มเหลว', err);
    return { status: 'error', message: String(err.message || err) };
  } finally {
    try { lock.releaseLock(); } catch (eRel) {}
  }
}
// ==================== จบไฟล์ Code.gs (v6.9.9 Multi-Node 40 Offices + Drive Auto-Backup + v292) ====================