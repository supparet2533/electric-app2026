// ============================================================================
// 🔔 PEA SMART GRID — FCM HIGH-PRIORITY WEB PUSH ENGINE v2.2 (PushAlerts.gs)
// รองรับ Multi-Node 40 กฟส. + Gzip/Multi-Column Registry + Parallel fetchAll
// เชื่อมต่อสมบูรณ์กับ pm-push.js (v1.3.3), sw.js (v180) และ Code.gs (v6.9.3+)
// + อัปเกรดเชิงลึก v2.2 (ปิดบั๊กแฝงครบทั้ง 6 จุด):
//   1) Plan/Slot firstSeenMs + summaryDone Guard (Zero Retroactive 07:00 Re-Fire)
//   2) Safe Master->Worker Unregister Isolation + Strict Branch Match + Busy Retry
//   3) V8-Safe Explicit-TZ ISO Parser via Date.UTC (Zero NaN / Off-By-One Day)
//   4) Auto OAuth 401 Token Refresh Retry + Standalone Oversize Cache Eviction
//   5) Pre-Lock Cache Check on Master + Atomic Sheet Flush Before Cache Write
//   6) 240s RunId-Scoped Cron Guard (Prevents Overlapping Multi-Branch Batches)
// ============================================================================




const PM_PUSH_SHEET_NAME = 'PM_Push_Registry';
const PM_PUSH_STATE_ROW_KEY = 'PM_PUSH_STATE_V21';
const PM_PUSH_PROP_KEY = 'PM_PUSH_STATE_JSON_V2';
const PM_PUSH_CACHE_KEY = 'PM_PUSH_STATE_CACHE_V21';
const PM_PUSH_LEGACY_CACHE_KEY = 'PM_PUSH_STATE_CACHE_V2';
const PM_PUSH_CRON_GUARD_KEY = 'PM_PUSH_CRON_RUNNING_V22';




const PM_PUSH_MAX_CELL_CHARS = 45000;
const PM_PUSH_CACHE_INLINE_MAX = 22000;
const PM_PUSH_CACHE_GZIP_MAX = 85000;
const PM_PUSH_LOCK_WAIT_MS = 12000;
const PM_PUSH_MAX_POST_CHARS = 550000;
const PM_PUSH_MAX_TOKENS = 800;
const PM_PUSH_TOKEN_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000; // ล้าง Token ที่ไม่เคลื่อนไหวเกิน 180 วัน
const PM_PUSH_MAX_SCHED_ITEMS = 120;
const PM_PUSH_CATCHUP_WINDOW_MIN = 45;                       // เก็บตกเมื่อ Google Trigger ดีเลย์ช่วงพีค
const PM_PUSH_LATE_SYNC_GRACE_MS = 5 * 60 * 1000;            // ผ่อนผันซิงค์ดีเลย์ 5 นาทีสำหรับรายการตั้งเตือนกระชั้นชิด
const PM_PUSH_CRON_GUARD_TTL_SEC = 240;                      // กัน Trigger ซ้อนนานสูงสุด 4 นาที
const PM_PUSH_BATCH_FETCH_SIZE = 35;                         // จำนวนยิงขนานต่อรอบของ UrlFetchApp.fetchAll




// ============================================================================
// 🛠️ 1. ฟังก์ชันตั้งค่าเริ่มต้น & ยิงทดสอบจากแถบเมนู Apps Script สำหรับแอดมิน
// ============================================================================




// ▶️ กด Run 1 ครั้งในแต่ละโหนด (Master / Worker) เพื่อสร้าง Trigger อัตโนมัติทุก 5 นาทีโดยไม่ซ้ำซ้อน
function setupPmPushTrigger() {
  const handlerName = 'runScheduledPmPushAlerts';
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  ScriptApp.newTrigger(handlerName).timeBased().everyMinutes(5).create();




  const tokenInfo = getFcmAccessToken_(false);
  ensurePmPushRegistrySheet_();
  logPmPushEvent_('INFO', 'setupPmPushTrigger', isWorkerNodeSafe_() ? 'WORKER' : 'MASTER', 'admin', 'ตั้งเวลา Trigger แจ้งเตือนแผน PM ทุก 5 นาทีเรียบร้อย', {
    removedOldTriggers: removed,
    firebaseProject: tokenInfo.projectId || '-',
    firebaseReady: Boolean(tokenInfo.accessToken)
  });
  Logger.log('✅ ตั้งค่า Trigger (' + handlerName + ') ทุก 5 นาทีเรียบร้อย | ลบของเดิม: ' + removed + ' รายการ | Firebase Ready: ' + Boolean(tokenInfo.accessToken));
}




function removePmPushTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'runScheduledPmPushAlerts') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  Logger.log('🛑 ยกเลิก Trigger แจ้งเตือน PM แล้วจำนวน ' + removed + ' รายการ');
}




// ▶️ เลือกฟังก์ชันนี้บนแถบด้านบนแล้วกด "เรียกใช้ (Run)" เพื่ออนุญาตสิทธิ์และยิงทดสอบเข้ามือถือทันที
function debugTestPushNow() {
  const tokenInfo = getFcmAccessToken_(false);
  Logger.log('1. ตรวจคีย์ Firebase Project: ' + (tokenInfo.projectId || '-') + ' | Token OK: ' + Boolean(tokenInfo.accessToken));
  if (!tokenInfo.accessToken) {
    throw new Error('สร้างรหัสเชื่อมต่อ Firebase ไม่สำเร็จ (' + (tokenInfo.error || 'ตรวจสอบ FIREBASE_SERVICE_ACCOUNT_JSON ใน Script Properties') + ')');
  }




  const state = loadPmPushState_(true);
  const subs = Object.values(state.tokens || {}).filter(function (s) {
    return s && s.token && isGroupHostedHereSafe_(normPmPushGroup_(s.group) || 'กฟส.บึง');
  });
  Logger.log('2. โหมดโหนดปัจจุบัน: ' + (isWorkerNodeSafe_() ? 'Worker Node' : 'Master Node'));
  Logger.log('3. จำนวนเครื่องที่ผูกอยู่กับโหนดนี้: ' + subs.length);
  Logger.log('4. สาขาที่มีตารางเวลาซิงค์ไว้: ' + JSON.stringify(Object.keys(state.schedulesByGroup || {})));




  if (subs.length === 0) {
    Logger.log('⚠️ ยังไม่มีเครื่องลงทะเบียนบนโหนดนี้: ให้เปิดแอป กดปุ่ม "📲 เปิดแจ้งเตือน (แม้ปิดแอป)" ในหน้าปฏิทินก่อน 1 ครั้ง');
    return;
  }




  const batchItems = subs.map(function (sub) {
    const grp = normPmPushGroup_(sub.group) || 'กฟส.บึง';
    return {
      token: sub.token,
      group: grp,
      title: '🔔 ทดสอบแจ้งเตือนขณะปิดแอปสำเร็จ!',
      body: '🏢 ' + grp + ': ท่อส่งสัญญาณหลังบ้าน (v2.2) พร้อมปลุกเตือนตามเวลาแล้ว',
      tag: 'pea-pm-debug-' + Date.now(),
      pageUrl: sanitizePushPageUrl_(sub.pageUrl)
    };
  });




  const results = sendFcmBatchParallel_(batchItems, tokenInfo);
  const deadTokens = [];
  results.forEach(function (res, idx) {
    Logger.log('ผลส่งเครื่องที่ ' + (idx + 1) + ' (' + batchItems[idx].group + '): ' + JSON.stringify(res));
    if (res.unregistered) deadTokens.push(batchItems[idx].token);
  });




  if (deadTokens.length > 0) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(PM_PUSH_LOCK_WAIT_MS)) {
      try {
        const fresh = loadPmPushState_(true);
        let removedAny = false;
        deadTokens.forEach(function (dt) {
          if (fresh.tokens && fresh.tokens[dt]) {
            delete fresh.tokens[dt];
            removedAny = true;
          }
        });
        if (removedAny) savePmPushState_(fresh);
      } finally {
        try { lock.releaseLock(); } catch (e) {}
      }
    }
  }
}




// ============================================================================
// 🌐 2. ตัวรับคำขอ HTTP POST จาก pm-push.js (รองรับ Auth + Multi-Node 40 กฟส.)
// ============================================================================




function tryHandlePmPushPost(e) {
  try {
    if (!e || !e.postData || typeof e.postData.contents !== 'string') return null;
    const rawContents = e.postData.contents;
    if (rawContents.indexOf('"pmPush') === -1 && rawContents.indexOf('"notifyNewJobPush"') === -1 && rawContents.indexOf('"notifyJobClosedPush"') === -1) return null;
    if (!/"action"\s*:\s*"(?:pmPush(?:Register|Unregister|SyncSchedule|Test)|notifyNewJobPush|notifyJobClosedPush)"/.test(rawContents)) {
      return null;
    }
    if (rawContents.length > PM_PUSH_MAX_POST_CHARS) {
      return jsonOut_({ ok: false, error: 'Payload exceeds maximum allowed size' });
    }




    let body = null;
    try {
      body = JSON.parse(rawContents);
    } catch (parseErr) {
      return null;
    }
    if (!body || typeof body !== 'object') return null;




    const act = String(body.action || '').trim();
    if (act !== 'pmPushRegister' && act !== 'pmPushUnregister' && act !== 'pmPushSyncSchedule' && act !== 'pmPushTest' && act !== 'notifyNewJobPush' && act !== 'notifyJobClosedPush') {
      return null;
    }




    const isHop = String((e.parameter && e.parameter._hop) || body._hop || '') === '1';
    const rawGroupInput = String(body.group || (e.parameter && e.parameter.group) || '').trim();
    const reqGroupNorm = normPmPushGroup_(rawGroupInput);




    // ------------------------------------------------------------------------
    // กรณีที่ 1: ถอนรหัสแจ้งเตือน (pmPushUnregister) — ปลอดการลบข้ามโหนดและข้ามสาขา
    // ------------------------------------------------------------------------
    if (act === 'pmPushUnregister') {
      const tok = String(body.token || '').trim();
      if (!tok || tok.length < 20 || tok.length > 4096) {
        return jsonOut_({ ok: true, unregistered: false });
      }




      // เช็กจากแคชก่อนเพื่อไม่ให้คำขอของสาขาโหนดลูกมาแย่ง ScriptLock บน Master Node โดยไม่จำเป็น
      const preSnap = loadPmPushState_(false);
      const mightExistLocally = Boolean(preSnap.tokens && preSnap.tokens[tok]);
      let foundOnLocalNode = false;




      if (mightExistLocally) {
        const unregLock = LockService.getScriptLock();
        if (!unregLock.tryLock(PM_PUSH_LOCK_WAIT_MS)) {
          return jsonOut_({
            ok: false,
            busy: true,
            retryable: true,
            code: 'SERVER_BUSY',
            error: 'เซิร์ฟเวอร์คิวเต็มชั่วคราว ระบบจะถอนรหัสซ้ำอัตโนมัติ'
          });
        }
        try {
          const state = loadPmPushState_(false);
          const existing = state.tokens && state.tokens[tok];
          if (existing) {
            foundOnLocalNode = true;
            const exGrp = normPmPushGroup_(existing.group);
            // ห้ามคำสั่งถอนของสาขาเดิมไปลบ Token ที่ถูกย้ายไปผูกกับสาขาอื่นแล้วทุกกรณี
            const isBoundToDifferentBranch = Boolean(reqGroupNorm && exGrp && exGrp !== reqGroupNorm);
            if (!isBoundToDifferentBranch) {
              delete state.tokens[tok];
              savePmPushState_(state);
            }
          }
        } finally {
          try { unregLock.releaseLock(); } catch (e2) {}
        }
      }




      // ส่งต่อไปยัง Worker Node เฉพาะเมื่อไม่พบ Token นี้บน Master Node เท่านั้น
      // (ป้องกัน Master Node ส่งคำสั่งตามไปลบ Token ที่เพิ่งย้ายขึ้นไปผูกบน Worker Node)
      if (!foundOnLocalNode && !body.localNodeOnly && !isHop && !isWorkerNodeSafe_() && reqGroupNorm) {
        const remoteUnregUrl = getRemoteWorkerUrlSafe_(reqGroupNorm);
        if (remoteUnregUrl && typeof proxyPostToRemoteNode_ === 'function') {
          return proxyPostToRemoteNode_(remoteUnregUrl, e, body, reqGroupNorm);
        }
      }




      return jsonOut_({ ok: true, unregistered: true });
    }




    // ------------------------------------------------------------------------
    // กรณีที่ 2: Register / SyncSchedule / Test — บังคับตรวจสิทธิ์ & กั้น Viewer
    // ------------------------------------------------------------------------
    const authUser = String((e.parameter && e.parameter.authUser) || body.authUser || '').trim();
    const authToken = String((e.parameter && e.parameter.authToken) || body.authToken || body.sessionToken || '').trim();
    const auth = verifyPmPushAuth_(authUser, authToken);




    if (!auth.ok) {
      return jsonOut_({ ok: false, unauthorized: true, error: 'กรุณาเข้าสู่ระบบ', message: 'กรุณาเข้าสู่ระบบ' });
    }
    if (auth.role === 'viewer') {
      return jsonOut_({ ok: false, skippedViewer: true, error: 'บัญชีผู้สำรวจไม่สามารถตั้งค่าแจ้งเตือนหลังบ้านได้' });
    }




    const effectiveGroup = (auth.role === 'admin')
      ? (reqGroupNorm || 'กฟส.บึง')
      : (normPmPushGroup_(auth.group) || reqGroupNorm || 'กฟส.บึง');




    // หากยิงเข้า Master Node แต่สาขานี้ประจำอยู่ที่ Worker Node ให้ล้าง Token ค้างบน Master (เฉพาะเมื่อมีอยู่จริง) แล้วส่งต่อทันที
    if (!isHop && !isWorkerNodeSafe_()) {
      const workerUrl = getRemoteWorkerUrlSafe_(effectiveGroup);
      if (workerUrl && typeof proxyPostToRemoteNode_ === 'function') {
        if (act === 'pmPushRegister' && body.token) {
          removeTokenLocallyIfPresent_(String(body.token).trim());
        }
        const fwdPayload = Object.assign({}, body, {
          group: effectiveGroup,
          authUser: authUser,
          authToken: authToken
        });
        return proxyPostToRemoteNode_(workerUrl, e, fwdPayload, effectiveGroup);
      }
    }




    // หากยิงเข้า Worker Node ผิดตัว ให้แจ้ง wrongNode พร้อมชี้เป้า URL ที่ถูกต้องกลับไป
    if (isWorkerNodeSafe_() && !isGroupHostedHereSafe_(effectiveGroup)) {
      if (typeof reloadWorkerMasterRoutesThrottled_ === 'function') {
        reloadWorkerMasterRoutesThrottled_();
      }
      if (!isGroupHostedHereSafe_(effectiveGroup)) {
        const routes = (typeof getMasterGroupNodesRoutingMap_ === 'function') ? getMasterGroupNodesRoutingMap_() : {};
        const rightNode = routes && routes[effectiveGroup];
        return jsonOut_({
          ok: false,
          wrongNode: true,
          targetApiUrl: (rightNode && rightNode.customWebAppUrl) ? rightNode.customWebAppUrl : '',
          groupNodes: routes,
          error: 'สาขานี้ไม่ได้ประจำอยู่ที่โหนดย่อยนี้'
        });
      }
    }




    // ยิงทดสอบ (pmPushTest) ทำงานนอก ScriptLock เพื่อไม่ให้บล็อกคิวใบงานอื่นระหว่างรอ FCM
    if (act === 'pmPushTest') {
      const tok = String(body.token || '').trim();
      if (!tok || tok.length < 20 || tok.length > 4096) {
        return jsonOut_({ ok: false, error: 'missing_or_invalid_token' });
      }
      const sent = sendFcmSummaryPush_(
        tok,
        '🔔 เปิดแจ้งเตือนขณะปิดแอปสำเร็จ',
        '🏢 ' + effectiveGroup + ': ระบบพร้อมปลุกเตือนยอดสรุปแผนงาน PM และงานด่วนตามเวลาจริง',
        'pea-pm-test-' + Date.now(),
        sanitizePushPageUrl_(body.pageUrl),
        effectiveGroup
      );
      if (sent.unregistered) {
        removeTokenLocallyIfPresent_(tok);
      }
      return jsonOut_({
        ok: Boolean(sent.ok),
        detail: sent.detail || '',
        error: sent.ok ? '' : (sent.detail || 'ส่งแจ้งเตือนทดสอบไม่สำเร็จ')
      });
    }




    // แจ้งเตือนใบงานใหม่แบบทันที (notifyNewJobPush) ไปยังช่างทุกคนในสาขาแม้ปิดหน้าจอหรือปิดแอป
    if (act === 'notifyNewJobPush') {
      const cleanJobType = String(body.jobType || '').trim() === 'fault' ? 'fault' : 'outage';
      const cleanJobId = String(body.jobId || '').replace(/[^A-Za-z0-9_.:|-]/g, '').substring(0, 96);
      const scriptCache = CacheService.getScriptCache();

      if (cleanJobId) {
        const dedupKey = 'NEWJOB_PUSH_' + effectiveGroup + '_' + cleanJobId;
        if (scriptCache.get(dedupKey)) {
          return jsonOut_({ ok: true, deduplicated: true, group: effectiveGroup, sentCount: 0 });
        }
        try { scriptCache.put(dedupKey, '1', 600); } catch (eDedup) {}
      }

      const rateMinuteBucket = Math.floor(Date.now() / 60000);
      const rateKey = 'NEWJOB_RATE_' + effectiveGroup + '_' + rateMinuteBucket;
      const curRateCount = parseInt(String(scriptCache.get(rateKey) || '0'), 10) || 0;
      if (curRateCount >= 15) {
        return jsonOut_({ ok: true, rateLimited: true, group: effectiveGroup, sentCount: 0 });
      }
      try { scriptCache.put(rateKey, String(curRateCount + 1), 90); } catch (eRate) {}

      const snapState = loadPmPushState_(false);
      const branchSubs = Object.values(snapState.tokens || {}).filter(function (sub) {
        return sub && sub.token && normPmPushGroup_(sub.group) === effectiveGroup;
      });
      if (branchSubs.length === 0) {
        return jsonOut_({ ok: true, group: effectiveGroup, sentCount: 0, noSubscribers: true });
      }

      const rawTitle = String(body.title || '').replace(/[\r\n\t\x00-\x1F]+/g, ' ').trim().substring(0, 120);
      const rawBodyTxt = String(body.body || '').replace(/[\r\n\t\x00-\x1F]+/g, ' ').trim().substring(0, 220);
      const defaultTitle = cleanJobType === 'fault'
        ? ('🚨 งานเหตุสถานี TR/TL ใหม่ (' + effectiveGroup + ')')
        : ('⚡ งานแจ้งไฟดับรายย่อยใหม่ (' + effectiveGroup + ')');
      const finalTitle = rawTitle || defaultTitle;
      const finalBody = rawBodyTxt || ('🏢 ' + effectiveGroup + ': มีใบงานใหม่เข้ามาในระบบ แตะเพื่อเปิดหน้ากระดานงานช่าง');
      const targetJobUrl = './page2.html?jobType=' + cleanJobType;
      const jobTag = 'pea-newjob-' + cleanJobType + '-' + (cleanJobId || Date.now());

      const jobMessages = branchSubs.map(function (sub) {
        return {
          token: sub.token,
          group: effectiveGroup,
          title: finalTitle,
          body: finalBody,
          tag: jobTag,
          pageUrl: targetJobUrl
        };
      });

      const sendRes = sendFcmBatchParallel_(jobMessages);
      let okCount = 0;
      const deadList = [];
      sendRes.forEach(function (r, idx) {
        if (r && r.ok) okCount++;
        if (r && r.unregistered) deadList.push(jobMessages[idx].token);
      });

      if (deadList.length > 0) {
        const cleanLock = LockService.getScriptLock();
        if (cleanLock.tryLock(4000)) {
          try {
            const stClean = loadPmPushState_(false);
            let prunedAny = false;
            deadList.forEach(function (dt) {
              if (stClean.tokens && stClean.tokens[dt]) {
                delete stClean.tokens[dt];
                prunedAny = true;
              }
            });
            if (prunedAny) savePmPushState_(stClean);
          } finally {
            try { cleanLock.releaseLock(); } catch (eRel) {}
          }
        }
      }

      return jsonOut_({
        ok: true,
        group: effectiveGroup,
        jobType: cleanJobType,
        sentCount: okCount,
        subscriberCount: branchSubs.length
      });
    }

    // แจ้งเตือนขากลับเมื่อช่างปิดงานสำคัญเสร็จสิ้น / จ่ายไฟคืนเรียบร้อยแล้ว (notifyJobClosedPush)
    if (act === 'notifyJobClosedPush') {
      const cleanClosedType = String(body.jobType || '').trim() === 'fault' ? 'fault' : 'outage';
      const cleanClosedId = String(body.jobId || '').replace(/[^A-Za-z0-9_.:|-]/g, '').substring(0, 96);
      const closedCache = CacheService.getScriptCache();

      if (cleanClosedId) {
        const closedDedupKey = 'CLOSEDJOB_PUSH_' + effectiveGroup + '_' + cleanClosedId;
        if (closedCache.get(closedDedupKey)) {
          return jsonOut_({ ok: true, deduplicated: true, group: effectiveGroup, sentCount: 0 });
        }
        try { closedCache.put(closedDedupKey, '1', 600); } catch (eClosedDedup) {}
      }

      const closedMinuteBucket = Math.floor(Date.now() / 60000);
      const closedRateKey = 'CLOSEDJOB_RATE_' + effectiveGroup + '_' + closedMinuteBucket;
      const curClosedRate = parseInt(String(closedCache.get(closedRateKey) || '0'), 10) || 0;
      if (curClosedRate >= 15) {
        return jsonOut_({ ok: true, rateLimited: true, group: effectiveGroup, sentCount: 0 });
      }
      try { closedCache.put(closedRateKey, String(curClosedRate + 1), 90); } catch (eClosedRate) {}

      const snapClosedState = loadPmPushState_(false);
      const branchClosedSubs = Object.values(snapClosedState.tokens || {}).filter(function (sub) {
        return sub && sub.token && normPmPushGroup_(sub.group) === effectiveGroup;
      });
      if (branchClosedSubs.length === 0) {
        return jsonOut_({ ok: true, group: effectiveGroup, sentCount: 0, noSubscribers: true });
      }

      const rawClosedTitle = String(body.title || '').replace(/[\r\n\t\x00-\x1F]+/g, ' ').trim().substring(0, 120);
      const rawClosedBody = String(body.body || '').replace(/[\r\n\t\x00-\x1F]+/g, ' ').trim().substring(0, 220);
      const defClosedTitle = cleanClosedType === 'fault'
        ? ('✅ จ่ายไฟคืนงานเหตุสถานี TR/TL แล้ว (' + effectiveGroup + ')')
        : ('✅ ปิดงานแก้ไขไฟขัดข้องแล้ว (' + effectiveGroup + ')');
      const finalClosedTitle = rawClosedTitle || defClosedTitle;
      const finalClosedBody = rawClosedBody || ('🏢 ' + effectiveGroup + ': ช่างรายงานแก้ไขเสร็จสิ้นและจ่ายไฟคืนเรียบร้อยแล้ว');
      const closedTag = 'pea-closedjob-' + cleanClosedType + '-' + (cleanClosedId || Date.now());

      const closedMessages = branchClosedSubs.map(function (sub) {
        const subIsTech = /page2\.html/i.test(String(sub.pageUrl || ''));
        return {
          token: sub.token,
          group: effectiveGroup,
          title: finalClosedTitle,
          body: finalClosedBody,
          tag: closedTag,
          pageUrl: subIsTech ? ('./page2.html?jobType=' + cleanClosedType) : './index.html'
        };
      });

      const sendClosedRes = sendFcmBatchParallel_(closedMessages);
      let okClosedCount = 0;
      const deadClosedList = [];
      sendClosedRes.forEach(function (r, idx) {
        if (r && r.ok) okClosedCount++;
        if (r && r.unregistered) deadClosedList.push(closedMessages[idx].token);
      });

      if (deadClosedList.length > 0) {
        const cleanClosedLock = LockService.getScriptLock();
        if (cleanClosedLock.tryLock(4000)) {
          try {
            const stClean2 = loadPmPushState_(false);
            let pruned2 = false;
            deadClosedList.forEach(function (dt) {
              if (stClean2.tokens && stClean2.tokens[dt]) {
                delete stClean2.tokens[dt];
                pruned2 = true;
              }
            });
            if (pruned2) savePmPushState_(stClean2);
          } finally {
            try { cleanClosedLock.releaseLock(); } catch (eRel2) {}
          }
        }
      }

      return jsonOut_({
        ok: true,
        group: effectiveGroup,
        jobType: cleanClosedType,
        sentCount: okClosedCount,
        subscriberCount: branchClosedSubs.length
      });
    }




    const lock = LockService.getScriptLock();
    if (!lock.tryLock(PM_PUSH_LOCK_WAIT_MS)) {
      return jsonOut_({
        ok: false,
        busy: true,
        retryable: true,
        code: 'SERVER_BUSY',
        error: 'เซิร์ฟเวอร์คิวเต็มชั่วคราว ระบบจะซิงค์ใหม่อัตโนมัติ'
      });
    }




    try {
      const state = loadPmPushState_(false);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();




      if (act === 'pmPushRegister') {
        const tok = String(body.token || '').trim();
        if (!tok || tok.length < 20 || tok.length > 4096) {
          return jsonOut_({ ok: false, error: 'missing_or_invalid_token' });
        }
        if (!state.tokens || typeof state.tokens !== 'object') state.tokens = {};
        state.tokens[tok] = {
          token: tok,
          group: effectiveGroup,
          pageUrl: sanitizePushPageUrl_(body.pageUrl),
          user: auth.username || authUser || '',
          updatedAt: nowIso
        };
        prunePmPushTokensMap_(state.tokens);
        savePmPushState_(state);
        return jsonOut_({ ok: true, registered: true, group: effectiveGroup });
      }




      if (act === 'pmPushSyncSchedule') {
        const items = Array.isArray(body.schedule) ? body.schedule : [];
        if (!state.schedulesByGroup || typeof state.schedulesByGroup !== 'object') {
          state.schedulesByGroup = {};
        }
        const prevItems = Array.isArray(state.schedulesByGroup[effectiveGroup])
          ? state.schedulesByGroup[effectiveGroup]
          : [];
        state.schedulesByGroup[effectiveGroup] = sanitizeIncomingPushSchedule_(items, prevItems, nowMs);
        savePmPushState_(state);
        return jsonOut_({
          ok: true,
          group: effectiveGroup,
          count: state.schedulesByGroup[effectiveGroup].length
        });
      }
    } finally {
      try { lock.releaseLock(); } catch (releaseErr) {}
    }
  } catch (err) {
    logPmPushEvent_('ERROR', 'tryHandlePmPushPost', '', '', 'เกิดข้อผิดพลาดในระบบรับคำขอ Web Push', err);
    return jsonOut_({ ok: false, error: String(err) });
  }
  return null;
}




function removeTokenLocallyIfPresent_(tok) {
  if (!tok) return;
  // เช็กจากแคชก่อนเสมอ หากไม่มี Token นี้บนโหนดปัจจุบันให้ข้ามทันทีโดยไม่แย่ง ScriptLock
  const quickSnap = loadPmPushState_(false);
  if (!quickSnap.tokens || !quickSnap.tokens[tok]) return;




  const lk = LockService.getScriptLock();
  if (!lk.tryLock(4000)) return;
  try {
    const st = loadPmPushState_(false);
    if (st.tokens && st.tokens[tok]) {
      delete st.tokens[tok];
      savePmPushState_(st);
    }
  } catch (e) {
  } finally {
    try { lk.releaseLock(); } catch (e2) {}
  }
}




// ============================================================================
// ⏰ 3. ตัวตรวจตารางเวลาและยิงแจ้งเตือนอัตโนมัติ (Parallel Dispatch + Anti-Repeat)
// ============================================================================




function runScheduledPmPushAlerts() {
  const cache = CacheService.getScriptCache();
  if (cache.get(PM_PUSH_CRON_GUARD_KEY)) return;
  const cronRunId = Utilities.getUuid();
  cache.put(PM_PUSH_CRON_GUARD_KEY, cronRunId, PM_PUSH_CRON_GUARD_TTL_SEC);




  try {
    const snapshot = loadPmPushState_(false);
    const allSubs = Object.values(snapshot.tokens || {}).filter(function (t) {
      return t && typeof t === 'object' && t.token;
    });
    if (allSubs.length === 0) return;




    const now = new Date();
    const todayIso = Utilities.formatDate(now, 'GMT+7', 'yyyy-MM-dd');
    const hmStr = Utilities.formatDate(now, 'GMT+7', 'HH:mm');
    const hmParts = hmStr.split(':');
    const curMin = parseInt(hmParts[0], 10) * 60 + parseInt(hmParts[1], 10);




    const mToday = todayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const todayStartMs = mToday
      ? (Date.UTC(parseInt(mToday[1], 10), parseInt(mToday[2], 10) - 1, parseInt(mToday[3], 10)) - (7 * 3600 * 1000))
      : 0;




    const isSameLogDay = Boolean(snapshot.sentLog && snapshot.sentLog.date === todayIso);
    const snapSentMap = (isSameLogDay && snapshot.sentLog.map) ? snapshot.sentLog.map : {};
    const snapSummaryDone = (isSameLogDay && snapshot.sentLog.summaryDone) ? snapshot.sentLog.summaryDone : {};
    const schedulesByGroup = snapshot.schedulesByGroup || {};




    // จัดกลุ่มเครื่องรับแจ้งเตือนตามชื่อสาขาที่จัดมาตรฐานแล้ว และกรองเฉพาะสาขาที่สังกัดโหนดนี้จริง
    const subsByGroup = {};
    allSubs.forEach(function (sub) {
      const grp = normPmPushGroup_(sub.group) || 'กฟส.บึง';
      if (!isGroupHostedHereSafe_(grp)) return;
      if (!subsByGroup[grp]) subsByGroup[grp] = [];
      subsByGroup[grp].push(sub);
    });




    const activeGroups = Object.keys(subsByGroup);
    if (activeGroups.length === 0) return;




    const dispatchBatches = [];




    activeGroups.forEach(function (grp) {
      const groupTokens = subsByGroup[grp];
      if (!groupTokens || groupTokens.length === 0) return;




      const hasSyncedSched = Object.prototype.hasOwnProperty.call(schedulesByGroup, grp) && Array.isArray(schedulesByGroup[grp]);
      const plans = hasSyncedSched ? schedulesByGroup[grp] : extractScheduleFromTechStateFallback_(grp);
      if (!plans || plans.length === 0) return;




      const dueSlotsMap = {};
      const dueSlotIsSummary = {};
      let activeTodayCount = 0;




      plans.forEach(function (plan) {
        if (!plan || plan.pmDeleted || plan.status === 'done' || !plan.id || !plan.date) return;
        const evalRes = evaluatePlanSlotsForToday_(plan, todayIso);
        if (evalRes.activeToday) activeTodayCount++;
        if (evalRes.slots.length === 0) return;




        evalRes.slots.forEach(function (slot) {
          const sMin = hhmmToMin_(slot);
          if (sMin < 0 || curMin < sMin || (curMin - sMin) > PM_PUSH_CATCHUP_WINDOW_MIN) return;




          const meta = evalRes.slotMeta[slot] || { isStandardSummary: false, seenMs: 0 };
          const logKey = grp + '|' + slot;
          const isDailySummary = (slot === '00:00' || slot === '07:00') && Boolean(meta.isStandardSummary);




          // หากส่งสรุปรอบ 00:00 หรือ 07:00 ของสาขานี้ไปแล้วในวันนี้ ห้ามส่งสรุปรอบเดิมซ้ำเมื่อมีการเพิ่มแผนใหม่ตามหลัง
          if (isDailySummary && snapSummaryDone[logKey]) return;




          // ป้องกันแผนหรือเวลาเตือนที่เพิ่งถูกสร้างหลังเลยกำหนดเวลาไปแล้ว (เกินระยะผ่อนผัน 5 นาที) ยิงเตือนย้อนหลัง
          if (todayStartMs > 0 && meta.seenMs > 1) {
            const slotTargetMs = todayStartMs + (sMin * 60000);
            if (meta.seenMs > (slotTargetMs + PM_PUSH_LATE_SYNC_GRACE_MS)) return;
          }




          const alreadySentIds = snapSentMap[logKey] || [];
          if (alreadySentIds.indexOf(plan.id) === -1) {
            if (!dueSlotsMap[slot]) dueSlotsMap[slot] = [];
            dueSlotsMap[slot].push(plan.id);
            if (isDailySummary) dueSlotIsSummary[slot] = true;
          }
        });
      });




Object.keys(dueSlotsMap).forEach(function (slot) {
const triggeringIds = dueSlotsMap[slot];
if (!triggeringIds || triggeringIds.length === 0) return;




const isSummarySlot = Boolean(dueSlotIsSummary[slot] || slot === '00:00' || slot === '07:00');
const alertCount = isSummarySlot
? Math.max(activeTodayCount, triggeringIds.length)
: triggeringIds.length;
const title = slot === '00:00'
? '🌙 สรุปแผนงานบำรุงรักษา (รอบ 00.00 น.)'
: (slot === '07:00' ? '🌅 สรุปแผนงานบำรุงรักษา (รอบ 07.00 น.)' : '⏰ แจ้งเตือนแผนงานบำรุงรักษา (' + slot + ' น.)');
const body = '🏢 ' + grp + ': มีแผนงาน PM ถึงกำหนดเตือน ' + alertCount + ' รายการ แตะเพื่อเปิดดูรายละเอียด';
const safeGrpTag = grp.replace(/\s+/g, '_');
const tag = 'pea-pm-' + safeGrpTag + '-' + todayIso + '-' + slot.replace(':', '');




dispatchBatches.push({
group: grp,
slot: slot,
logKey: grp + '|' + slot,
markSummaryDone: isSummarySlot,
triggeringIds: triggeringIds,
title: title,
body: body,
tag: tag,
subs: groupTokens
});
});
});




// หากไม่มีแผนงานถึงเวลาแจ้งเตือนในรอบนี้ ให้จบการทำงานทันทีโดยไม่ต้องแย่ง Lock หรือเขียนชีต
if (dispatchBatches.length === 0) return;




    const tokenInfo = getFcmAccessToken_(false);
    if (!tokenInfo.accessToken) {
      logPmPushEvent_('ERROR', 'runScheduledPmPushAlerts', '', 'SYSTEM', 'ดึง OAuth Token ของ Firebase ไม่สำเร็จ ระบบจะลองใหม่ในรอบถัดไป', tokenInfo.error || '');
      return;
    }




    // เตรียมรายการส่งแบบขนานทั้งหมดนอก ScriptLock
    const flatMessages = [];
    dispatchBatches.forEach(function (batch, bIdx) {
      batch.subs.forEach(function (sub) {
        flatMessages.push({
          batchIdx: bIdx,
          token: sub.token,
          group: batch.group,
          title: batch.title,
          body: batch.body,
          tag: batch.tag,
          pageUrl: sanitizePushPageUrl_(sub.pageUrl)
        });
      });
    });




    const sendResults = sendFcmBatchParallel_(flatMessages, tokenInfo);
    const deadTokenSet = {};
    const batchStats = dispatchBatches.map(function (b) {
      return { total: b.subs.length, okCount: 0, unregCount: 0 };
    });




    sendResults.forEach(function (res, i) {
      const msg = flatMessages[i];
      const st = batchStats[msg.batchIdx];
      if (res.ok) st.okCount++;
      if (res.unregistered) {
        st.unregCount++;
        deadTokenSet[msg.token] = true;
      }
    });




    const deadTokens = Object.keys(deadTokenSet);
    const succeededBatches = dispatchBatches.filter(function (_, bIdx) {
      const st = batchStats[bIdx];
      return st.okCount > 0 || (st.total > 0 && st.unregCount === st.total);
    });




    if (deadTokens.length === 0 && succeededBatches.length === 0) return;




    // จับ ScriptLock ช่วงสั้นๆ เพื่อโหลดสถานะล่าสุดมาผสาน sentLog โดยไม่ทับข้อมูลที่เพิ่งซิงค์เข้ามาใหม่
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(PM_PUSH_LOCK_WAIT_MS)) return;
    try {
      const latestState = loadPmPushState_(false);
      if (!latestState.sentLog || latestState.sentLog.date !== todayIso || typeof latestState.sentLog.map !== 'object') {
        latestState.sentLog = { date: todayIso, map: {}, summaryDone: {} };
      }
      if (!latestState.sentLog.summaryDone || typeof latestState.sentLog.summaryDone !== 'object') {
        latestState.sentLog.summaryDone = {};
      }




      let changed = false;
      deadTokens.forEach(function (dt) {
        if (latestState.tokens && latestState.tokens[dt]) {
          delete latestState.tokens[dt];
          changed = true;
        }
      });




      succeededBatches.forEach(function (b) {
        const prevIds = Array.isArray(latestState.sentLog.map[b.logKey]) ? latestState.sentLog.map[b.logKey] : [];
        const mergedIds = Array.from(new Set(prevIds.concat(b.triggeringIds)));
        if (mergedIds.length !== prevIds.length) {
          latestState.sentLog.map[b.logKey] = mergedIds;
          changed = true;
        }
        if (b.markSummaryDone && !latestState.sentLog.summaryDone[b.logKey]) {
          latestState.sentLog.summaryDone[b.logKey] = true;
          changed = true;
        }
      });




      if (changed) {
        savePmPushState_(latestState);
      }
    } finally {
      try { lock.releaseLock(); } catch (e3) {}
    }
  } catch (cronErr) {
    logPmPushEvent_('ERROR', 'runScheduledPmPushAlerts', '', 'SYSTEM', 'เกิดข้อผิดพลาดระหว่างรัน Trigger แจ้งเตือนแผน PM', cronErr);
  } finally {
    try {
      if (cache.get(PM_PUSH_CRON_GUARD_KEY) === cronRunId) {
        cache.remove(PM_PUSH_CRON_GUARD_KEY);
      }
    } catch (e4) {}
  }
}




// ============================================================================
// 🚀 4. ระบบยิงสัญญาณ FCM HTTP v1 (รองรับ Auto-Refresh OAuth 401 & Parallel fetchAll)
// ============================================================================




function buildFcmHttpV1RequestObj_(item, tokenInfo) {
  const titleStr = String(item.title || '🔔 แจ้งเตือนแผนงานบำรุงรักษา (PM)');
  const bodyStr = String(item.body || '');
  const tagStr = String(item.tag || ('pea-pm-' + Date.now()));
  const targetUrlStr = sanitizePushPageUrl_(item.pageUrl);
  const groupStr = String(item.group || '');




  const payload = {
    message: {
      token: String(item.token || ''),
      notification: {
        title: titleStr,
        body: bodyStr
      },
      data: {
        title: titleStr,
        body: bodyStr,
        tag: tagStr,
        url: targetUrlStr,
        group: groupStr
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '28800'
        },
        notification: {
          title: titleStr,
          body: bodyStr,
          tag: tagStr,
          renotify: true,
          requireInteraction: true
        }
      }
    }
  };




  return {
    url: 'https://fcm.googleapis.com/v1/projects/' + tokenInfo.projectId + '/messages:send',
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + tokenInfo.accessToken },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
}




function classifyFcmHttpResponse_(resp) {
  if (!resp) return { ok: false, status: 0, detail: 'no_response' };
  const code = resp.getResponseCode();
  const txt = String(resp.getContentText() || '');
  if (code >= 200 && code < 300) {
    return { ok: true, status: code };
  }
  if (code === 401 || (code === 403 && /UNAUTHENTICATED|ACCESS_TOKEN_EXPIRED|Invalid Credentials/i.test(txt))) {
    return { ok: false, unauthorizedOauth: true, status: code, detail: txt };
  }
  const isDeadToken = (
    code === 404 ||
    code === 410 ||
    txt.indexOf('UNREGISTERED') !== -1 ||
    (code === 400 && /not a valid FCM registration token|Invalid registration token|registration-token-not-registered/i.test(txt))
  );
  if (isDeadToken) {
    return { ok: false, unregistered: true, status: code, detail: txt };
  }
  return { ok: false, status: code, detail: txt };
}




function sendFcmSummaryPush_(fcmToken, title, body, tag, targetUrl, groupOpt, isOauthRetryOpt) {
  const tokenInfo = getFcmAccessToken_(Boolean(isOauthRetryOpt));
  if (!tokenInfo.accessToken) {
    return { ok: false, detail: tokenInfo.error || 'missing_service_account_or_key_invalid' };
  }
  try {
    const reqObj = buildFcmHttpV1RequestObj_({
      token: fcmToken,
      title: title,
      body: body,
      tag: tag,
      pageUrl: targetUrl,
      group: groupOpt || ''
    }, tokenInfo);
    const res = UrlFetchApp.fetch(reqObj.url, {
      method: reqObj.method,
      contentType: reqObj.contentType,
      headers: reqObj.headers,
      payload: reqObj.payload,
      muteHttpExceptions: true
    });
    const parsed = classifyFcmHttpResponse_(res);
    if (parsed.unauthorizedOauth && !isOauthRetryOpt) {
      return sendFcmSummaryPush_(fcmToken, title, body, tag, targetUrl, groupOpt, true);
    }
    return parsed;
  } catch (err) {
    return { ok: false, status: 0, detail: String(err) };
  }
}




function sendFcmBatchParallel_(itemsArray, tokenInfoOpt) {
  const items = Array.isArray(itemsArray) ? itemsArray : [];
  if (items.length === 0) return [];




  let activeTokInfo = (tokenInfoOpt && tokenInfoOpt.accessToken) ? tokenInfoOpt : getFcmAccessToken_(false);
  if (!activeTokInfo.accessToken) {
    return items.map(function () {
      return { ok: false, detail: activeTokInfo.error || 'missing_oauth_token' };
    });
  }




  let refreshedOauthOnce = false;
  const out = [];




  for (let start = 0; start < items.length; start += PM_PUSH_BATCH_FETCH_SIZE) {
    const slice = items.slice(start, start + PM_PUSH_BATCH_FETCH_SIZE);
    const reqs = slice.map(function (it) { return buildFcmHttpV1RequestObj_(it, activeTokInfo); });
    try {
      const responses = UrlFetchApp.fetchAll(reqs);
      const sliceResults = new Array(responses.length);
      const retryIndices = [];




      for (let i = 0; i < responses.length; i++) {
        const classified = classifyFcmHttpResponse_(responses[i]);
        sliceResults[i] = classified;
        if (classified.unauthorizedOauth) retryIndices.push(i);
      }




      // หาก OAuth Token ในแคชหมดอายุก่อนกำหนด (401) ให้ล้างแคชขอใหม่แล้วยิงซ้ำเฉพาะรายการที่ติด 401 ทันที
      if (retryIndices.length > 0 && !refreshedOauthOnce) {
        refreshedOauthOnce = true;
        const freshTok = getFcmAccessToken_(true);
        if (freshTok.accessToken) {
          activeTokInfo = freshTok;
          const retryReqs = retryIndices.map(function (rIdx) {
            return buildFcmHttpV1RequestObj_(slice[rIdx], activeTokInfo);
          });
          const retryResps = UrlFetchApp.fetchAll(retryReqs);
          for (let k = 0; k < retryResps.length; k++) {
            sliceResults[retryIndices[k]] = classifyFcmHttpResponse_(retryResps[k]);
          }
        }
      }




      for (let m = 0; m < sliceResults.length; m++) {
        out.push(sliceResults[m]);
      }
    } catch (batchErr) {
      for (let j = 0; j < slice.length; j++) {
        out.push(sendFcmSummaryPush_(slice[j].token, slice[j].title, slice[j].body, slice[j].tag, slice[j].pageUrl, slice[j].group, false));
      }
    }
  }
  return out;
}




function getFcmAccessToken_(forceRefresh) {
  const cache = CacheService.getScriptCache();
  if (forceRefresh) {
    try { cache.remove('FCM_OAUTH_TOKEN_V2'); } catch (e) {}
  } else {
    const cached = cache.get('FCM_OAUTH_TOKEN_V2');
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.accessToken && parsed.projectId) return parsed;
      } catch (e) {}
    }
  }




  let rawSa = '';
  try {
    rawSa = String(PropertiesService.getScriptProperties().getProperty('FIREBASE_SERVICE_ACCOUNT_JSON') || '').trim();
  } catch (propErr) {
    return { accessToken: '', projectId: '', error: 'อ่าน Script Properties ไม่สำเร็จ: ' + String(propErr) };
  }




  if (!rawSa) {
    return { accessToken: '', projectId: '', error: 'ไม่พบพร็อพเพอร์ตี้ FIREBASE_SERVICE_ACCOUNT_JSON ในการตั้งค่าโปรเจกต์' };
  }




  try {
    if (rawSa.charAt(0) === '"' && rawSa.charAt(rawSa.length - 1) === '"') {
      rawSa = JSON.parse(rawSa);
    }
    const sa = typeof rawSa === 'string' ? JSON.parse(rawSa.trim()) : rawSa;
    const privKey = String((sa && sa.private_key) || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').trim();
    const clientEmail = String((sa && sa.client_email) || '').trim();
    const projectId = String((sa && sa.project_id) || '').trim();




    if (!privKey || !clientEmail || !projectId) {
      return { accessToken: '', projectId: projectId, error: 'ข้อมูล FIREBASE_SERVICE_ACCOUNT_JSON ไม่ครบ (ต้องมี project_id, client_email, private_key)' };
    }




    const now = Math.floor(Date.now() / 1000);
    const header = b64Url_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64Url_(JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    }));




    const unsigned = header + '.' + claim;
    const sigBytes = Utilities.computeRsaSha256Signature(unsigned, privKey);
    const jwt = unsigned + '.' + Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');




    const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      payload: {
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt
      },
      muteHttpExceptions: true
    });




    const respText = String(res.getContentText() || '');
    const tokenObj = JSON.parse(respText);
    if (!tokenObj || !tokenObj.access_token) {
      return { accessToken: '', projectId: projectId, error: respText || ('HTTP ' + res.getResponseCode()) };
    }




    const out = { accessToken: tokenObj.access_token, projectId: projectId };
    try { cache.put('FCM_OAUTH_TOKEN_V2', JSON.stringify(out), 3000); } catch (e) {}
    return out;
  } catch (err) {
    return { accessToken: '', projectId: '', error: String(err) };
  }
}




// ============================================================================
// 🗄️ 5. คลังจัดเก็บสถานะ Multi-Column (Flush ก่อนเขียนแคชเสมอ) + Gzip Cache
// ============================================================================




function getPushSpreadsheet_() {
  if (typeof getLocalHostSpreadsheet_ === 'function') {
    try {
      const hostSs = getLocalHostSpreadsheet_();
      if (hostSs) return hostSs;
    } catch (e) {}
  }
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  if (!isWorkerNodeSafe_()) {
    try {
      if (typeof MASTER_SPREADSHEET_ID !== 'undefined' && MASTER_SPREADSHEET_ID) {
        return SpreadsheetApp.openById(MASTER_SPREADSHEET_ID);
      }
    } catch (e) {}
  }
  return null;
}




function ensurePmPushRegistrySheet_() {
  const ss = getPushSpreadsheet_();
  if (!ss) return null;
  let sh = ss.getSheetByName(PM_PUSH_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(PM_PUSH_SHEET_NAME);
    const hdr = sh.getRange(1, 1, 1, 3);
    hdr.setNumberFormat('@');
    hdr.setValues([['KEY', 'UPDATED_AT', 'JSON_Part_1']]);
  }
  try {
    if (!sh.isSheetHidden() && ss.getSheets().length > 1) {
      sh.hideSheet();
    }
  } catch (e) {}
  return sh;
}




function putPushCacheState_(stateObj, rawJsonOpt) {
  const cache = CacheService.getScriptCache();
  if (typeof putLargeCache_ === 'function') {
    try {
      putLargeCache_(PM_PUSH_CACHE_KEY, stateObj, 21600);
      cache.removeAll([PM_PUSH_CACHE_KEY, PM_PUSH_LEGACY_CACHE_KEY]);
      return;
    } catch (e) {}
  }
  try {
    const raw = rawJsonOpt || JSON.stringify(stateObj);
    if (raw.length <= PM_PUSH_CACHE_INLINE_MAX) {
      cache.put(PM_PUSH_CACHE_KEY, 'INL1:' + raw, 21600);
      return;
    }
    const gz = Utilities.gzip(Utilities.newBlob(raw, 'application/json', 'p.json'));
    const b64 = Utilities.base64Encode(gz.getBytes());
    if (b64.length <= PM_PUSH_CACHE_GZIP_MAX) {
      cache.put(PM_PUSH_CACHE_KEY, 'GZ1I:' + b64, 21600);
    } else {
      cache.remove(PM_PUSH_CACHE_KEY);
    }
  } catch (e2) {
    try { cache.remove(PM_PUSH_CACHE_KEY); } catch (e3) {}
  }
}




function getPushCacheState_() {
  if (typeof getLargeCache_ === 'function') {
    try {
      const large = getLargeCache_(PM_PUSH_CACHE_KEY);
      if (large && typeof large === 'object') return large;
    } catch (e) {}
  }
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get(PM_PUSH_CACHE_KEY) || cache.get(PM_PUSH_LEGACY_CACHE_KEY);
    if (!cached) return null;
    if (cached.indexOf('INL1:') === 0) return JSON.parse(cached.substring(5));
    if (cached.indexOf('GZ1I:') === 0) {
      const bytes = Utilities.base64Decode(cached.substring(5));
      const str = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip', 'p.gz')).getDataAsString('UTF-8');
      return JSON.parse(str);
    }
    if (cached.charAt(0) === '{') return JSON.parse(cached);
  } catch (e2) {}
  return null;
}




function splitPushJsonSafe_(str, maxChunkChars) {
  if (typeof splitStringSafeUtf16_ === 'function') {
    return splitStringSafeUtf16_(str, maxChunkChars);
  }
  const s = String(str || '');
  if (!s) return [''];
  const out = [];
  let pos = 0;
  while (pos < s.length) {
    let end = Math.min(pos + maxChunkChars, s.length);
    if (end < s.length) {
      const code = s.charCodeAt(end - 1);
      if (code >= 0xD800 && code <= 0xDBFF) end--;
      const minEnd = Math.max(pos + 100, end - 2000);
      while (end > minEnd && '=+-@\''.indexOf(s.charAt(end)) !== -1) {
        end--;
        if (s.charCodeAt(end - 1) >= 0xD800 && s.charCodeAt(end - 1) <= 0xDBFF) end--;
      }
    }
    out.push(s.substring(pos, end));
    pos = end;
  }
  return out;
}




function loadPmPushState_(bypassCache) {
  if (!bypassCache) {
    const fromCache = getPushCacheState_();
    if (fromCache && typeof fromCache === 'object') {
      return normalizeLoadedPushState_(fromCache);
    }
  }




  let state = { tokens: {}, schedulesByGroup: {}, sentLog: { date: '', map: {}, summaryDone: {} } };
  let raw = '';




  const sh = ensurePmPushRegistrySheet_();
  if (sh && sh.getLastRow() >= 2 && sh.getLastColumn() >= 1) {
    const lastCol = sh.getLastColumn();
    const rowVals = sh.getRange(2, 1, 1, lastCol).getDisplayValues()[0];
    const col0 = String(rowVals[0] || '').trim();




    if (col0 === PM_PUSH_STATE_ROW_KEY) {
      let joined = '';
      for (let c = 2; c < rowVals.length; c++) {
        if (rowVals[c]) joined += String(rowVals[c]);
      }
      raw = joined.trim();
    } else if (col0.charAt(0) === '{') {
      raw = col0;
    }
  }




  if (!raw) {
    try {
      raw = String(PropertiesService.getScriptProperties().getProperty(PM_PUSH_PROP_KEY) || '').trim();
    } catch (e) {}
  }




  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = Object.assign(state, parsed);
      }
    } catch (err) {
      logPmPushEvent_('ERROR', 'loadPmPushState', '', 'SYSTEM', 'อ่าน JSON สถานะแจ้งเตือน PM ไม่สำเร็จ', err);
    }
  }




  const normalized = normalizeLoadedPushState_(state);
  putPushCacheState_(normalized);
  return normalized;
}




function savePmPushState_(state) {
  const cleanState = normalizeLoadedPushState_(state);
  const raw = JSON.stringify(cleanState);
  const nowIso = new Date().toISOString();




  const sh = ensurePmPushRegistrySheet_();
  let wroteSheetOk = false;
  if (sh) {
    const chunks = splitPushJsonSafe_(raw, PM_PUSH_MAX_CELL_CHARS);
    const totalCols = chunks.length + 2;
    const prevMaxCols = sh.getLastColumn();




    const header = ['KEY', 'UPDATED_AT'];
    for (let i = 1; i <= chunks.length; i++) header.push('JSON_Part_' + i);
    const dataRow = [PM_PUSH_STATE_ROW_KEY, nowIso].concat(chunks);




    if (sh.getMaxColumns() < totalCols) {
      sh.insertColumnsAfter(sh.getMaxColumns(), totalCols - sh.getMaxColumns());
    }
    if (sh.getMaxRows() < 2) {
      sh.insertRowsAfter(sh.getMaxRows(), 2 - sh.getMaxRows());
    }




    const writeRange = sh.getRange(1, 1, 2, totalCols);
    writeRange.setNumberFormat('@');
    writeRange.setValues([header, dataRow]);




    if (prevMaxCols > totalCols) {
      sh.getRange(1, totalCols + 1, 2, prevMaxCols - totalCols).clearContent();
    }
    // บังคับบันทึกลง Google Sheets ให้สำเร็จก่อนอัปเดตแคชในหน่วยความจำเสมอ
    SpreadsheetApp.flush();
    wroteSheetOk = true;
  }




  try {
    const props = PropertiesService.getScriptProperties();
    if (raw.length < 8200) {
      props.setProperty(PM_PUSH_PROP_KEY, raw);
    } else {
      const tokensOnlyRaw = JSON.stringify({
        tokens: cleanState.tokens || {},
        schedulesByGroup: {},
        sentLog: { date: '', map: {}, summaryDone: {} }
      });
      if (tokensOnlyRaw.length < 8200) {
        props.setProperty(PM_PUSH_PROP_KEY, tokensOnlyRaw);
      } else if (wroteSheetOk) {
        props.deleteProperty(PM_PUSH_PROP_KEY);
      }
    }
  } catch (e) {}




  try { CacheService.getScriptCache().remove(PM_PUSH_LEGACY_CACHE_KEY); } catch (e2) {}
  putPushCacheState_(cleanState, raw);
}




function normalizeLoadedPushState_(rawState) {
  const s = (rawState && typeof rawState === 'object') ? rawState : {};
  const tokensOut = {};
  if (s.tokens && typeof s.tokens === 'object') {
    Object.keys(s.tokens).forEach(function (tk) {
      const sub = s.tokens[tk];
      if (!sub || typeof sub !== 'object' || !sub.token) return;
      tokensOut[tk] = {
        token: String(sub.token),
        group: normPmPushGroup_(sub.group) || 'กฟส.บึง',
        pageUrl: sanitizePushPageUrl_(sub.pageUrl),
        user: String(sub.user || ''),
        updatedAt: String(sub.updatedAt || '')
      };
    });
  }




  const schedOut = {};
  if (s.schedulesByGroup && typeof s.schedulesByGroup === 'object') {
    Object.keys(s.schedulesByGroup).forEach(function (g) {
      const cg = normPmPushGroup_(g) || 'กฟส.บึง';
      if (Array.isArray(s.schedulesByGroup[g])) {
        if (!schedOut[cg] || g === cg) {
          schedOut[cg] = s.schedulesByGroup[g];
        }
      }
    });
  }




  const rawMap = (s.sentLog && s.sentLog.map && typeof s.sentLog.map === 'object') ? s.sentLog.map : {};
  const rawSummaryDone = (s.sentLog && s.sentLog.summaryDone && typeof s.sentLog.summaryDone === 'object')
    ? Object.assign({}, s.sentLog.summaryDone)
    : {};




  // รองรับข้อมูล sentLog เดิมจาก v2.0/v2.1 ให้ล็อกรอบสรุป 00:00 และ 07:00 ที่เคยส่งไปแล้วในวันเดียวกันทันที
  Object.keys(rawMap).forEach(function (lk) {
    if (Array.isArray(rawMap[lk]) && rawMap[lk].length > 0 && /\|(?:00:00|07:00)$/.test(lk)) {
      rawSummaryDone[lk] = true;
    }
  });




  const sentLog = (s.sentLog && typeof s.sentLog === 'object')
    ? { date: String(s.sentLog.date || ''), map: rawMap, summaryDone: rawSummaryDone }
    : { date: '', map: {}, summaryDone: {} };




  return {
    tokens: tokensOut,
    schedulesByGroup: schedOut,
    sentLog: sentLog
  };
}




function prunePmPushTokensMap_(tokensMap) {
  if (!tokensMap || typeof tokensMap !== 'object') return;
  const nowMs = Date.now();
  const entries = [];
  Object.keys(tokensMap).forEach(function (tk) {
    const item = tokensMap[tk];
    if (!item || !item.token) {
      delete tokensMap[tk];
      return;
    }
    const uMs = Date.parse(item.updatedAt || '') || 0;
    if (uMs > 0 && (nowMs - uMs > PM_PUSH_TOKEN_MAX_AGE_MS)) {
      delete tokensMap[tk];
      return;
    }
    entries.push([tk, uMs]);
  });




  if (entries.length > PM_PUSH_MAX_TOKENS) {
    entries.sort(function (a, b) { return b[1] - a[1]; });
    for (let i = PM_PUSH_MAX_TOKENS; i < entries.length; i++) {
      delete tokensMap[entries[i][0]];
    }
  }
}




// ============================================================================
// 📅 6. ตัวคำนวณวันเวลาแจ้งเตือน GMT+7 ปลอด NaN & ตัวช่วยเชื่อมต่อ Code.gs
// ============================================================================




function normPmPushGroup_(rawGrp) {
  if (typeof normalizePeaGroupNameServer_ === 'function') {
    return normalizePeaGroupNameServer_(rawGrp) || '';
  }
  let g = String(rawGrp || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
  if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
  if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
  g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
       .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
       .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
  return g.length > 60 ? g.substring(0, 60).trim() : g.trim();
}




function sanitizePushPageUrl_(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || s.indexOf('//') === 0 || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) {
    return './index.html?openPm=1';
  }
  if (/^\.?\/?page2(?:\.html)?\?jobType=(?:fault|outage)$/i.test(s)) {
    const isFault = /jobType=fault$/i.test(s);
    return './page2.html?jobType=' + (isFault ? 'fault' : 'outage');
  }
  if (/page2(?:\.html)?/i.test(s)) return './page2.html?openPm=1';
  if (s.indexOf('./') === 0 || s.indexOf('/') === 0) return s.substring(0, 120);
  return './index.html?openPm=1';
}




function formatValidPushYmd_(yr, mo, da) {
  if (!yr || mo < 1 || mo > 12 || da < 1 || da > 31) return '';
  const d = new Date(Date.UTC(yr, mo - 1, da));
  if (d.getUTCFullYear() !== yr || (d.getUTCMonth() + 1) !== mo || d.getUTCDate() !== da) return '';
  return ('0000' + yr).slice(-4) + '-' + ('0' + mo).slice(-2) + '-' + ('0' + da).slice(-2);
}




// แปลงสตริงวันเวลาที่มีโซนเวลา (Z หรือ +HH:mm) ผ่าน Date.UTC โดยตรง ปลอดปัญหา NaN ของ Date.parse ใน V8
function parseExplicitTzIsoMsServer_(str) {
  const s = String(str || '').trim();
  const m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|([+-])(\d{2}):?(\d{2}))$/i);
  if (!m) return null;
  let yr = parseInt(m[1], 10);
  if (yr > 2400) yr -= 543;
  const mo = parseInt(m[2], 10), da = parseInt(m[3], 10);
  if (!formatValidPushYmd_(yr, mo, da)) return null;
  const hh = parseInt(m[4], 10), mm = parseInt(m[5], 10), ss = parseInt(m[6] || '0', 10);
  if (hh > 23 || mm > 59 || ss > 59) return null;
  const msSub = m[7] ? (parseInt((m[7] + '00').slice(0, 3), 10) || 0) : 0;
  let utcMs = Date.UTC(yr, mo - 1, da, hh, mm, ss, msSub);
  if (m[8].toUpperCase() !== 'Z') {
    const sign = m[9] === '-' ? -1 : 1;
    const offsetMin = parseInt(m[10], 10) * 60 + parseInt(m[11], 10);
    utcMs -= sign * offsetMin * 60000;
  }
  return isNaN(utcMs) ? null : utcMs;
}




function normalizePushDateYmd_(rawDate) {
  const s = String(rawDate || '').trim();
  if (!s) return '';




  // หากสตริงระบุโซนเวลามาชัดเจน ต้องแปลงเป็น GMT+7 ก่อนสกัดวันเสมอ (ไม่ปล่อยไหลลงไปตัด 10 ตัวหน้าแบบผิดโซน)
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) && /[T\s]\d{1,2}:\d{2}/.test(s)) {
    const tzMs = parseExplicitTzIsoMsServer_(s);
    if (tzMs === null) return '';
    const bkk = new Date(tzMs + 7 * 3600 * 1000);
    return formatValidPushYmd_(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, bkk.getUTCDate());
  }




  const isoM = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (isoM) {
    let yr = parseInt(isoM[1], 10);
    if (yr > 2400) yr -= 543;
    return formatValidPushYmd_(yr, parseInt(isoM[2], 10), parseInt(isoM[3], 10));
  }




  const thM = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)/);
  if (thM) {
    let da = parseInt(thM[1], 10), mo = parseInt(thM[2], 10), yr = parseInt(thM[3], 10);
    if (mo > 12 && da <= 12) { const tmp = da; da = mo; mo = tmp; }
    if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
    else if (yr > 2400) yr -= 543;
    return formatValidPushYmd_(yr, mo, da);
  }
  return '';
}




function parseCustomAlertEntry_(rawCt) {
  const s = String(rawCt || '').trim();
  if (!s) return null;




  const tmOnly = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (tmOnly) {
    const hh = parseInt(tmOnly[1], 10), mm = parseInt(tmOnly[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return { type: 'time', hm: ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2) };
    }
    return null;
  }




  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) && /[T\s]\d{1,2}:\d{2}/.test(s)) {
    const tzMs = parseExplicitTzIsoMsServer_(s);
    if (tzMs === null) return null;
    const bkk = new Date(tzMs + 7 * 3600 * 1000);
    const ymd = formatValidPushYmd_(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, bkk.getUTCDate());
    if (!ymd) return null;
    return {
      type: 'datetime',
      ymd: ymd,
      hm: ('0' + bkk.getUTCHours()).slice(-2) + ':' + ('0' + bkk.getUTCMinutes()).slice(-2)
    };
  }




  const dtMatch = s.match(/^(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}[\/\-](?:\d{4}|\d{2}))(?:[T,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
  if (dtMatch) {
    const ymd = normalizePushDateYmd_(dtMatch[1]);
    if (!ymd) return null;
    if (dtMatch[2] !== undefined && dtMatch[3] !== undefined) {
      const hh2 = parseInt(dtMatch[2], 10), mm2 = parseInt(dtMatch[3], 10);
      if (hh2 < 0 || hh2 > 23 || mm2 < 0 || mm2 > 59) return null;
      return { type: 'datetime', ymd: ymd, hm: ('0' + hh2).slice(-2) + ':' + ('0' + mm2).slice(-2) };
    }
    return { type: 'date', ymd: ymd };
  }
  return null;
}




function normalizeCustomAlertForStore_(rawCt) {
  const parsed = parseCustomAlertEntry_(rawCt);
  if (!parsed) return '';
  if (parsed.type === 'time') return parsed.hm;
  if (parsed.type === 'datetime') return parsed.ymd + 'T' + parsed.hm;
  if (parsed.type === 'date') return parsed.ymd;
  return '';
}




function sanitizeIncomingPushSchedule_(itemsArray, prevItemsArrayOpt, nowMsOpt) {
  const nowMs = Number(nowMsOpt) || 0;
  const prevById = new Map();
  (prevItemsArrayOpt || []).forEach(function (prevIt) {
    if (prevIt && prevIt.id) prevById.set(String(prevIt.id), prevIt);
  });




  const byId = new Map();
  (itemsArray || []).slice(0, PM_PUSH_MAX_SCHED_ITEMS).forEach(function (it) {
    if (!it || typeof it !== 'object') return;
    const id = String(it.id || '').trim();
    if (!id || it.pmDeleted || it.deleted || it.status === 'done') return;




    const cleanDate = normalizePushDateYmd_(it.date);
    if (!cleanDate) return;




    const cTimes = Array.isArray(it.customAlertTimes)
      ? Array.from(new Set(it.customAlertTimes.map(normalizeCustomAlertForStore_).filter(Boolean))).slice(0, 10)
      : [];
    const mode = String(it.alertMode || (cTimes.length > 0 ? 'both' : 'standard')).trim();
    if (mode === 'off' || (mode === 'custom_only' && cTimes.length === 0)) return;




    const rawDays = Number(it.notifyDaysBefore != null ? it.notifyDaysBefore : 3);
    const notifyBefore = Math.max(0, Math.min(60, isNaN(rawDays) ? 3 : rawDays));




    const prev = prevById.get(id);
    // รายการที่เคยอยู่ในคลังแล้วแต่มาจากเวอร์ชันเก่าให้ใช้ค่า 1 (มีอยู่ก่อนแล้ว) ส่วนรายการที่เพิ่งเพิ่มใหม่ใช้วินาทีปัจจุบัน
    const firstSeenMs = prev
      ? (Number(prev.firstSeenMs) > 0 ? Number(prev.firstSeenMs) : 1)
      : nowMs;




    let ctSeen = undefined;
    if (cTimes.length > 0 && nowMs > 0) {
      const prevCtSet = {};
      if (prev && Array.isArray(prev.customAlertTimes)) {
        prev.customAlertTimes.forEach(function (pct) {
          const nk = normalizeCustomAlertForStore_(pct);
          if (nk) prevCtSet[nk] = true;
        });
      }
      ctSeen = {};
      cTimes.forEach(function (ct) {
        if (prev && prev.ctSeen && Number(prev.ctSeen[ct]) > 0) {
          ctSeen[ct] = Number(prev.ctSeen[ct]);
        } else if (prevCtSet[ct]) {
          ctSeen[ct] = 1;
        } else {
          ctSeen[ct] = nowMs;
        }
      });
    }




    const entry = {
      id: id,
      date: cleanDate,
      notifyDaysBefore: notifyBefore,
      alertMode: mode,
      customAlertTimes: cTimes,
      status: 'pending',
      pmDeleted: false,
      firstSeenMs: firstSeenMs
    };
    if (ctSeen) entry.ctSeen = ctSeen;
    byId.set(id, entry);
  });
  return Array.from(byId.values());
}




// ดึงแผนสำรองจาก TechState (__PM_SCHEDULE__) อัตโนมัติเฉพาะกรณีสาขานั้นยังไม่เคยซิงค์ pmPushSyncSchedule มาก่อน
function extractScheduleFromTechStateFallback_(groupName) {
  if (typeof hasExistingLocalGroupData_ !== 'function' || typeof getStatePool_ !== 'function') {
    return [];
  }
  try {
    if (!hasExistingLocalGroupData_(groupName)) return [];
    const st = getStatePool_(groupName);
    const shard = st && st.techLocations && st.techLocations['__PM_SCHEDULE__' + groupName];
    if (!shard || typeof shard !== 'object') return [];
    const rawList = (shard.pmPlansMap && typeof shard.pmPlansMap === 'object')
      ? Object.values(shard.pmPlansMap)
      : (Array.isArray(shard.plans) ? shard.plans : []);
    return sanitizeIncomingPushSchedule_(rawList, null, 0);
  } catch (e) {
    return [];
  }
}




function evaluatePlanSlotsForToday_(plan, todayIso) {
  const planDate = normalizePushDateYmd_(plan && plan.date);
  if (!planDate) return { slots: [], slotMeta: {}, activeToday: false };




  const daysLeft = calcDaysDiffBkk_(planDate, todayIso);
  if (daysLeft === null) return { slots: [], slotMeta: {}, activeToday: false };




  const rawNotify = Number(plan.notifyDaysBefore != null ? plan.notifyDaysBefore : 3);
  const notifyBefore = Math.max(0, Math.min(60, isNaN(rawNotify) ? 3 : rawNotify));
  const inStandardWindow = (daysLeft >= 0 && daysLeft <= notifyBefore);




  const mode = String(plan.alertMode || 'standard').trim();
  if (mode === 'off') return { slots: [], slotMeta: {}, activeToday: false };




  const baseSeenMs = Number(plan.firstSeenMs || 0);
  const slotMeta = {};




  const registerSlot = function (hm, seenVal, isStandardSummary) {
    const sMs = Number(seenVal || 0);
    if (!slotMeta[hm]) {
      slotMeta[hm] = {
        isStandardSummary: Boolean(isStandardSummary),
        seenMs: sMs
      };
      return;
    }
    if (sMs === 0 || (slotMeta[hm].seenMs > 0 && sMs < slotMeta[hm].seenMs)) {
      slotMeta[hm].seenMs = sMs;
    }
    if (!isStandardSummary) {
      slotMeta[hm].isStandardSummary = false;
    }
  };




  if ((mode === 'standard' || mode === 'both') && inStandardWindow) {
    registerSlot('00:00', baseSeenMs, true);
    registerSlot('07:00', baseSeenMs, true);
  }




  if (mode !== 'standard' && Array.isArray(plan.customAlertTimes)) {
    plan.customAlertTimes.forEach(function (rawCt) {
      const parsed = parseCustomAlertEntry_(rawCt);
      if (!parsed) return;
      const normKey = normalizeCustomAlertForStore_(rawCt);
      const ctSeenMs = (plan.ctSeen && normKey && Number(plan.ctSeen[normKey]) > 0)
        ? Number(plan.ctSeen[normKey])
        : baseSeenMs;




      if (parsed.type === 'time') {
        if (inStandardWindow) registerSlot(parsed.hm, ctSeenMs, false);
      } else if (parsed.type === 'datetime') {
        if (parsed.ymd === todayIso) registerSlot(parsed.hm, ctSeenMs, false);
      } else if (parsed.type === 'date') {
        if (parsed.ymd === todayIso) {
          registerSlot('00:00', ctSeenMs, true);
          registerSlot('07:00', ctSeenMs, true);
        }
      }
    });
  }




  const slots = Object.keys(slotMeta).sort();
  const activeToday = (inStandardWindow && mode !== 'custom_only') || slots.length > 0;
  return { slots: slots, slotMeta: slotMeta, activeToday: activeToday };
}




function calcDaysDiffBkk_(targetIso, baseIso) {
  const mT = String(targetIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const mB = String(baseIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!mT || !mB) return null;
  const utcT = Date.UTC(parseInt(mT[1], 10), parseInt(mT[2], 10) - 1, parseInt(mT[3], 10));
  const utcB = Date.UTC(parseInt(mB[1], 10), parseInt(mB[2], 10) - 1, parseInt(mB[3], 10));
  const diff = Math.round((utcT - utcB) / 86400000);
  return isNaN(diff) ? null : diff;
}




function hhmmToMin_(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  const hh = parseInt(m[1], 10), mm = parseInt(m[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
  return hh * 60 + mm;
}




function verifyPmPushAuth_(authUser, authToken) {
  if (typeof verifyRequestAuth_ === 'function') {
    return verifyRequestAuth_(authUser, authToken, null);
  }
  // กรณีรันทดสอบไฟล์ PushAlerts.gs แยกเดี่ยวโดยไม่มี Code.gs
  if (!authUser || !authToken) return { ok: false };
  return { ok: true, username: authUser, role: 'user', group: '' };
}




function isWorkerNodeSafe_() {
  return (typeof isWorkerNode_ === 'function') ? Boolean(isWorkerNode_()) : false;
}




function getRemoteWorkerUrlSafe_(groupName) {
  return (typeof getRemoteWorkerUrlForGroup_ === 'function') ? String(getRemoteWorkerUrlForGroup_(groupName) || '').trim() : '';
}




function isGroupHostedHereSafe_(groupName) {
  return (typeof isGroupHostedOnThisNode_ === 'function') ? Boolean(isGroupHostedOnThisNode_(groupName)) : true;
}




function logPmPushEvent_(level, action, groupName, username, message, detailObj) {
  if (typeof logSystemEvent_ === 'function') {
    logSystemEvent_(level, action, groupName, username, message, detailObj);
  } else {
    Logger.log('[' + level + '][' + action + '] ' + message + ' ' + (detailObj ? String(detailObj) : ''));
  }
}




function b64Url_(str) {
  return Utilities.base64EncodeWebSafe(str, Utilities.Charset.UTF_8).replace(/=+$/, '');
}




function jsonOut_(obj) {
  const payload = Object.assign({}, obj || {});
  const isOk = Boolean(payload.ok);
  payload.ok = isOk;
  if (!payload.status) {
    payload.status = isOk ? 'ok' : 'error';
  }
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
// ==================== จบไฟล์ PushAlerts.gs (v2.2) ====================