(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) {
    const exported = factory();
    module.exports = exported;
    if (root && typeof root === 'object') {
      root.PeaOfflineVoiceAssist = exported;
    }
  } else if (root) {
    root.PeaOfflineVoiceAssist = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const MODULE_VERSION = 'v364';
  const LOW_DATA_MODE_STORAGE_KEY = 'elec_pea_voice_low_data_mode_v1';
  const OFFLINE_TTS_STORAGE_KEY = 'elec_pea_voice_offline_tts_v1';

  const ALLOWED_LOW_DATA_MODES = ['auto', 'forced_on', 'forced_off'];

  // Standard PEA 22kV Distribution Transformer Primary Current & Type-K Fuse Reference
  const PEA_22KV_FUSE_TABLE = [
    { kva: 30, primaryAmp: 0.79, fuseAmp: '2A - 3A (Type K)' },
    { kva: 50, primaryAmp: 1.31, fuseAmp: '3A (Type K)' },
    { kva: 100, primaryAmp: 2.62, fuseAmp: '6A (Type K)' },
    { kva: 160, primaryAmp: 4.2, fuseAmp: '8A - 10A (Type K)' },
    { kva: 250, primaryAmp: 6.56, fuseAmp: '12A - 15A (Type K)' },
    { kva: 315, primaryAmp: 8.27, fuseAmp: '15A - 20A (Type K)' },
    { kva: 400, primaryAmp: 10.5, fuseAmp: '20A - 25A (Type K)' },
    { kva: 500, primaryAmp: 13.12, fuseAmp: '25A (Type K)' },
    { kva: 630, primaryAmp: 16.53, fuseAmp: '30A - 40A (Type K)' },
    { kva: 800, primaryAmp: 20.99, fuseAmp: '40A - 50A (Type K)' },
    { kva: 1000, primaryAmp: 26.24, fuseAmp: '50A - 65A (Type K)' },
    { kva: 1250, primaryAmp: 32.8, fuseAmp: '65A - 80A (Type K)' },
    { kva: 1500, primaryAmp: 39.36, fuseAmp: '80A - 100A (Type K)' },
    { kva: 2000, primaryAmp: 52.49, fuseAmp: '100A (Type K)' }
  ];

  const THAI_DIGIT_MAP = {
    '๐': '0',
    '๑': '1',
    '๒': '2',
    '๓': '3',
    '๔': '4',
    '๕': '5',
    '๖': '6',
    '๗': '7',
    '๘': '8',
    '๙': '9'
  };

  function normalizeLowDataPrefMode(rawMode) {
    const clean = String(rawMode || '').trim().toLowerCase();
    return ALLOWED_LOW_DATA_MODES.includes(clean) ? clean : 'auto';
  }

  function getNextLowDataPrefMode(currentMode) {
    const norm = normalizeLowDataPrefMode(currentMode);
    if (norm === 'auto') return 'forced_on';
    if (norm === 'forced_on') return 'forced_off';
    return 'auto';
  }

  function getLowDataPrefModeLabelTh(mode) {
    const norm = normalizeLowDataPrefMode(mode);
    if (norm === 'forced_on') return '📶 ประหยัดเน็ต: เปิดตลอด';
    if (norm === 'forced_off') return '📶 ประหยัดเน็ต: ปิด (ใช้เสียงสด)';
    return '📶 ประหยัดเน็ต: อัตโนมัติ';
  }

  function readLowDataPrefMode(storageLike) {
    try {
      if (!storageLike || typeof storageLike.getItem !== 'function') return 'auto';
      return normalizeLowDataPrefMode(storageLike.getItem(LOW_DATA_MODE_STORAGE_KEY));
    } catch (_) {
      return 'auto';
    }
  }

  function writeLowDataPrefMode(storageLike, nextMode) {
    const norm = normalizeLowDataPrefMode(nextMode);
    try {
      if (storageLike && typeof storageLike.setItem === 'function') {
        storageLike.setItem(LOW_DATA_MODE_STORAGE_KEY, norm);
      }
    } catch (_) {}
    return norm;
  }

  function readOfflineTtsEnabled(storageLike) {
    try {
      if (!storageLike || typeof storageLike.getItem !== 'function') return true;
      const v = storageLike.getItem(OFFLINE_TTS_STORAGE_KEY);
      if (v === null || v === undefined || v === '') return true;
      return v !== '0' && v !== 'false';
    } catch (_) {
      return true;
    }
  }

  function writeOfflineTtsEnabled(storageLike, enabled) {
    const flag = Boolean(enabled);
    try {
      if (storageLike && typeof storageLike.setItem === 'function') {
        storageLike.setItem(OFFLINE_TTS_STORAGE_KEY, flag ? '1' : '0');
      }
    } catch (_) {}
    return flag;
  }

  /**
   * Evaluates live network health & user preference to decide whether Nong PR AI
   * should operate in Offline / Low-Data Push-to-Talk mode vs full Gemini Live WebSocket.
   */
  function evaluateNetworkCondition(navLike, runtimeStats) {
    const nav = navLike && typeof navLike === 'object' ? navLike : {};
    const stats = runtimeStats && typeof runtimeStats === 'object' ? runtimeStats : {};
    const prefMode = normalizeLowDataPrefMode(stats.prefMode || 'auto');

    const isOffline = nav.onLine === false;
    const conn = nav.connection || nav.mozConnection || nav.webkitConnection || null;
    const saveData = Boolean(conn && conn.saveData === true);
    const effectiveType = String((conn && conn.effectiveType) || '').trim().toLowerCase();
    const downlink = conn && Number.isFinite(Number(conn.downlink)) ? Number(conn.downlink) : null;
    const rtt = conn && Number.isFinite(Number(conn.rtt)) ? Number(conn.rtt) : null;

    const wsFailCount = Math.max(0, parseInt(stats.wsFailCount, 10) || 0);
    const reconnectAttemptCount = Math.max(0, parseInt(stats.reconnectAttemptCount, 10) || 0);
    const autoFallbackActive = Boolean(stats.autoFallbackActive);

    let weakReason = '';
    if (isOffline) {
      weakReason = 'offline';
    } else if (autoFallbackActive || wsFailCount >= 2 || reconnectAttemptCount >= 2) {
      weakReason = 'ws_unstable';
    } else if (saveData) {
      weakReason = 'save_data';
    } else if (effectiveType === 'slow-2g' || effectiveType === '2g' || effectiveType === '3g') {
      weakReason = 'slow_cellular';
    } else if (downlink !== null && downlink > 0 && downlink < 0.85) {
      weakReason = 'low_downlink';
    } else if (rtt !== null && rtt >= 850) {
      weakReason = 'high_rtt';
    }

    const isWeakNetwork = Boolean(!isOffline && weakReason);
    let shouldUseLowDataMode = false;
    if (isOffline) {
      shouldUseLowDataMode = true;
    } else if (prefMode === 'forced_on') {
      shouldUseLowDataMode = true;
    } else if (prefMode === 'auto' && isWeakNetwork) {
      shouldUseLowDataMode = true;
    }

    let state = 'normal';
    let badgeLabelTh = '🟢 เน็ตปกติ (พร้อมคุยเสียงสด)';
    let shortMiniBadgeTh = '🟢 เน็ตปกติ';

    if (isOffline) {
      state = 'offline';
      badgeLabelTh = '📴 ออฟไลน์ (สั่งงานในเครื่อง 0 ms)';
      shortMiniBadgeTh = '📴 ออฟไลน์';
    } else if (prefMode === 'forced_on') {
      state = 'forced_low_data';
      badgeLabelTh = isWeakNetwork
        ? '🟡 เน็ตอ่อน • ประหยัดเน็ตเปิดอยู่'
        : '🟡 โหมดประหยัดเน็ต (ไม่สตรีมเสียงสด)';
      shortMiniBadgeTh = '🟡 ประหยัดเน็ต';
    } else if (shouldUseLowDataMode) {
      state = 'weak_net';
      badgeLabelTh =
        weakReason === 'ws_unstable'
          ? '🟡 สัญญาณสะดุด • สลับโหมดประหยัดเน็ตอัตโนมัติ'
          : '🟡 เน็ตอ่อน • สลับโหมดประหยัดเน็ตอัตโนมัติ';
      shortMiniBadgeTh = '🟡 เน็ตอ่อน';
    }

    return {
      prefMode,
      state,
      isOffline,
      isWeakNetwork,
      shouldUseLowDataMode,
      reasonCode: weakReason || (prefMode === 'forced_on' ? 'manual_forced_on' : 'good_network'),
      effectiveType: effectiveType || null,
      downlink,
      rtt,
      saveData,
      badgeLabelTh,
      shortMiniBadgeTh
    };
  }

  function normalizeThaiDigitsAndSpokenNumbers(input) {
    let s = String(input || '').replace(/[๐-๙]/g, (ch) => THAI_DIGIT_MAP[ch] || ch);
    const compoundMap = [
      [/หนึ่งพันห้าร้อย/g, '1500'],
      [/สองพัน/g, '2000'],
      [/หนึ่งพันสองร้อยห้าสิบ/g, '1250'],
      [/หนึ่งพัน/g, '1000'],
      [/แปดร้อย/g, '800'],
      [/หกร้อยสามสิบ/g, '630'],
      [/ห้าร้อย/g, '500'],
      [/สี่ร้อย/g, '400'],
      [/สามร้อยสิบห้า/g, '315'],
      [/สองร้อยห้าสิบ/g, '250'],
      [/หนึ่งร้อยหกสิบ|ร้อยหกสิบ/g, '160'],
      [/หนึ่งร้อย|ร้อยนึง/g, '100'],
      [/ห้าสิบ/g, '50'],
      [/สามสิบ/g, '30']
    ];
    for (let i = 0; i < compoundMap.length; i++) {
      s = s.replace(compoundMap[i][0], compoundMap[i][1]);
    }
    const singleJobWordMap = [
      [/(งาน(?:ที่)?|กะ(?:ที่)?|แท็บ(?:ที่)?)\s*หนึ่ง(?=\s|$|[^ก-๙])/g, '$1 1'],
      [/(งาน(?:ที่)?|กะ(?:ที่)?|แท็บ(?:ที่)?)\s*สอง(?=\s|$|[^ก-๙])/g, '$1 2'],
      [/(งาน(?:ที่)?|กะ(?:ที่)?|แท็บ(?:ที่)?)\s*สาม(?=\s|$|[^ก-๙])/g, '$1 3'],
      [/(งาน(?:ที่)?|แท็บ(?:ที่)?)\s*สี่(?=\s|$|[^ก-๙])/g, '$1 4'],
      [/(งาน(?:ที่)?|แท็บ(?:ที่)?)\s*ห้า(?=\s|$|[^ก-๙])/g, '$1 5'],
      [/(งาน(?:ที่)?|แท็บ(?:ที่)?)\s*หก(?=\s|$|[^ก-๙])/g, '$1 6'],
      [/(งาน(?:ที่)?)\s*เจ็ด(?=\s|$|[^ก-๙])/g, '$1 7'],
      [/(งาน(?:ที่)?)\s*แปด(?=\s|$|[^ก-๙])/g, '$1 8'],
      [/(งาน(?:ที่)?)\s*เก้า(?=\s|$|[^ก-๙])/g, '$1 9'],
      [/(งาน(?:ที่)?)\s*สิบ(?=\s|$|[^ก-๙])/g, '$1 10']
    ];
    for (let j = 0; j < singleJobWordMap.length; j++) {
      s = s.replace(singleJobWordMap[j][0], singleJobWordMap[j][1]);
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function lookupPea22kVFuseSpec(rawKva) {
    const num = Number(rawKva);
    if (!Number.isFinite(num) || num <= 0) return null;
    let best = PEA_22KV_FUSE_TABLE[0];
    let minDiff = Math.abs(num - best.kva);
    for (let i = 1; i < PEA_22KV_FUSE_TABLE.length; i++) {
      const cand = PEA_22KV_FUSE_TABLE[i];
      const diff = Math.abs(num - cand.kva);
      if (diff < minDiff) {
        best = cand;
        minDiff = diff;
      }
    }
    const exactPrimaryAmp = Number((num / (Math.sqrt(3) * 22)).toFixed(2));
    return {
      requestedKva: num,
      matchedStandardKva: best.kva,
      isExactStandard: minDiff === 0,
      primaryAmp: minDiff === 0 ? best.primaryAmp : exactPrimaryAmp,
      fuseAmp: best.fuseAmp
    };
  }

  function buildOfflineHelpReplyTh(ctx) {
    if (ctx.isTxLoadPage) {
      return (
        'โหมดออฟไลน์/ประหยัดเน็ตในใบวัดโหลดหม้อแปลง สั่งได้ทันที เช่น ' +
        '"เลขที่คำร้อง 160/2569", "รหัส PEA 60-035331", "ขนาด 160 เควีเอ", "เพิ่มวงจร", ' +
        '"วงจร 1 เฟสเอ 45 เฟสบี 48 เฟสซี 42", "ตรวจจุดไม่ตรง" หรือ "ย้อนค่าล่าสุด" ค่ะ'
      );
    }
    if (ctx.isTechPage) {
      return (
        'โหมดออฟไลน์/ประหยัดเน็ตหน้าช่าง สั่งได้ทันที เช่น ' +
        '"สรุปใบงานวันนี้", "กรองงานรอแก้ไข", "เริ่มเดินทางงานที่ 1", ' +
        '"ปิดงานที่ 1 สาเหตุ ฟิวส์แรงต่ำขาด แก้ไข เปลี่ยนฟิวส์ 30 แอมป์", ' +
        '"เปิดผังสกาด้า", "ค้นหาหมุด RC", "เปิดวัดโหลด", "เปิดคลังพัสดุ", "เปิดตารางเวร" หรือ "โหมดกลางคืน" ค่ะ'
      );
    }
    return (
      'โหมดออฟไลน์/ประหยัดเน็ตศูนย์สั่งการ สั่งได้ทันที เช่น ' +
      '"สรุปใบงานวันนี้", "เปิดรับแจ้งไฟดับ", "เปิดเหตุสถานี แท็บ 1", "คำนวณฟิวส์ 160 เควีเอ", ' +
      '"เปิดผังสกาด้า", "ค้นหาหมุดสวิตช์ ...", "เปิดปฏิทิน PM", "เปิดวิทยุ ร.29", "เปิดตารางเวร", ' +
      '"เปิดใบรายงานเหตุการณ์" หรือ "โหมดกลางคืน" ค่ะ'
    );
  }

  const TECH_ALLOWED_SCREENS = new Set([
    'tech_dispatch',
    'scada_map',
    'scada_tie_advisor',
    'weather_radar',
    'damage_consent',
    'work_tracking',
    'duty_roster',
    'line_patrol',
    'scada_eng_audit',
    'shift_handover',
    'tech_materials',
    'grid_safety',
    'kyt_guard',
    'group_call',
    'offline_map_precache',
    'global_omnibox',
    'pm_calendar',
    'public_outage_radar',
    'meter_form',
    'tx_load_form'
  ]);

  const MAIN_ALLOWED_SCREENS = new Set([
    'fault_form',
    'outage_form',
    'duty_roster',
    'fuse_calc',
    'dashboard_stats',
    'executive_infographic',
    'incident_report',
    'damage_consent',
    'outage_radio',
    'work_tracking',
    'history_logs',
    'cloud_backup',
    'monthly_reset',
    'tech_dispatch',
    'scada_map',
    'scada_tie_advisor',
    'weather_radar',
    'line_patrol',
    'scada_eng_audit',
    'shift_handover',
    'grid_safety',
    'kyt_guard',
    'pm_calendar',
    'pm_line_summary',
    'public_outage_radar',
    'meter_form',
    'tx_load_form',
    'group_call',
    'global_omnibox',
    'offline_map_precache',
    'user_manage',
    'apps_script_sync',
    'enterprise_security'
  ]);

  const NAVIGATION_PATTERNS = [
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*1|เหตุสถานี|รายงานเหตุ\s*tr|tr\s*\/?\s*tl|ไฟดับสายส่ง)/i,
      screen: 'fault_form',
      labelTh: 'แท็บ 1 รายงานเหตุสายส่ง/หม้อแปลง (TR/TL)',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*2|รับแจ้ง(?:ไฟดับ|ไฟขัดข้อง|ขัดข้อง)|จ่ายใบงาน)/i,
      screen: 'outage_form',
      labelTh: 'แท็บ 2 รับแจ้งกระแสไฟฟ้าขัดข้อง',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*3|คำนวณฟิวส์|ตารางฟิวส์)/i,
      screen: 'fuse_calc',
      labelTh: 'แท็บ 3 คำนวณฟิวส์หม้อแปลง 22kV',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*4|แดชบอร์ด|สถิติ(?:กราฟ|ไฟดับ)?)/i,
      screen: 'dashboard_stats',
      labelTh: 'แท็บ 4 แดชบอร์ดสถิติ',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*5|ใบรายงานเหตุการณ์|รายงานเหตุการณ์ราชการ|บันทึกข้อความราชการ)/i,
      screen: 'incident_report',
      labelTh: 'แท็บ 5 ใบรายงานเหตุการณ์ (A4)',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|แท็บ)?\s*(?:แท็บ\s*6|หนังสือยินยอม|ชดใช้ค่าเสียหาย|เสาไฟหัก|รถชนเสา)/i,
      screen: 'damage_consent',
      labelTh: 'หนังสือยินยอมชดใช้ค่าเสียหาย (A4)'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|ระบบ)?\s*(?:ใบวิทยุ|วิทยุขอดับไฟ(?:ฟ้า)?|(?:วิทยุ\s*)?ร\.?\s*29|(?:วิทยุ\s*)?จฟ\.?\s*7)/i,
      screen: 'outage_radio',
      labelTh: 'วิทยุขอดับไฟฟ้า (ร.29)',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|ระบบ)?\s*(?:ติดตามงาน(?:ไฟฟ้า)?|งานวัดโหลดไฟตก|ย้ายเสา)/i,
      screen: 'work_tracking',
      labelTh: 'ระบบติดตามงานไฟฟ้า'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|ตาราง)?\s*(?:ตารางเวร|เวรประจำกะ|รายชื่อเวร)/i,
      screen: 'duty_roster',
      labelTh: 'ตารางเวรปฏิบัติงานประจำกะ'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|ผัง|แผนที่)?\s*(?:ผังสกาด้า|สกาด้า|scada|ผังสายส่ง|แผนที่อุปกรณ์|ผังวงจร)/i,
      screen: 'scada_map',
      labelTh: 'แผนที่ผังสายส่ง SCADA'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ที่ปรึกษาสับพ่วง|tie\s*advisor|จุดสับพ่วง)/i,
      screen: 'scada_tie_advisor',
      labelTh: 'ที่ปรึกษาสับพ่วงไฟสำรอง (Tie Advisor)'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:เรดาร์ฝน|เมฆฝน|สภาพอากาศบนผัง)/i,
      screen: 'weather_radar',
      labelTh: 'เรดาร์ฝนสดบนผังสายส่ง'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:หน้า|กระดาน|แท็บ)?\s*(?:ใบงานช่าง|รายการใบงาน|กระดานงานซ่อม|หน้างานช่าง)/i,
      screen: 'tech_dispatch',
      labelTh: 'กระดานรายการใบงานช่าง'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ปฏิทิน\s*pm|แผนงาน\s*pm|ตาราง\s*pm|แผนบำรุงรักษา)/i,
      screen: 'pm_calendar',
      labelTh: 'ปฏิทินแผนงานบำรุงรักษา (PM)'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:เรดาร์ไฟดับ|เรดาร์ประชาชน|แผนที่ไฟดับประชาชน)/i,
      screen: 'public_outage_radar',
      labelTh: 'แผนที่เรดาร์พื้นที่ไฟดับประชาชน'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ใบวัดโหลด|วัดโหลดหม้อแปลง|ฟอร์มวัดโหลด)/i,
      screen: 'tx_load_form',
      labelTh: 'แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ใบมิเตอร์|สับเปลี่ยนมิเตอร์|มิเตอร์ชำรุด)/i,
      screen: 'meter_form',
      labelTh: 'ใบสับเปลี่ยนมิเตอร์ชำรุด'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:คลังพัสดุ|สรุปพัสดุ|เบิกพัสดุ|วัสดุอุปกรณ์)/i,
      screen: 'tech_materials',
      labelTh: 'คลังและสรุปพัสดุสนาม',
      techOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:จุดเสี่ยง|ลาดตระเวนสาย|thermo\s*scan|ส่องกล้องความร้อน)/i,
      screen: 'line_patrol',
      labelTh: 'จุดเสี่ยงลาดตระเวนสาย & Thermo Scan'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ส่งมอบงานกะ|ส่งเวร|สรุปส่งกะ)/i,
      screen: 'shift_handover',
      labelTh: 'สรุปส่งมอบงานกะ'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:เช็กลิสต์ความปลอดภัย|kyt|ตรวจ\s*ppe)/i,
      screen: 'kyt_guard',
      labelTh: 'เช็กลิสต์ความปลอดภัย KYT 30 วินาที'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:แผนที่ออฟไลน์|โหลดแผนที่ล่วงหน้า)/i,
      screen: 'offline_map_precache',
      labelTh: 'จัดการแผนที่ออฟไลน์ล่วงหน้า'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ค้นหารวม|ค้นหาครอบจักรวาล|omnibox)/i,
      screen: 'global_omnibox',
      labelTh: 'หน้าต่างค้นหาครอบจักรวาล'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ห้องโทรกลุ่ม|โทรกลุ่ม|วิทยุออนไลน์)/i,
      screen: 'group_call',
      labelTh: 'ห้องโทรกลุ่มออนไลน์ประจำสาขา'
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ประวัติใบงาน|รายการย้อนหลัง)/i,
      screen: 'history_logs',
      labelTh: 'ประวัติใบงานทั้งหมด',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:สำรองข้อมูล|กู้คืนข้อมูล|backup)/i,
      screen: 'cloud_backup',
      labelTh: 'สำรองและกู้คืนข้อมูล',
      mainOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ศูนย์ความปลอดภัย|private\s*mqtt|audit\s*trail)/i,
      screen: 'enterprise_security',
      labelTh: 'ศูนย์ความปลอดภัยองค์กร & Private MQTT',
      mainOnly: true,
      adminOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:จัดการผู้ใช้|ตั้งค่าโหนด|จัดการแอดมิน)/i,
      screen: 'user_manage',
      labelTh: 'จัดการผู้ใช้และโหนดสาขา',
      mainOnly: true,
      adminOnly: true
    },
    {
      re: /(?:เปิด|ไป(?:ที่|หน้า)?|สลับ(?:ไป)?|ดู)\s*(?:ซิงค์โค้ดหลังบ้าน|apps\s*script)/i,
      screen: 'apps_script_sync',
      labelTh: 'สตูดิโอซิงค์โค้ดหลังบ้าน Apps Script',
      mainOnly: true,
      adminOnly: true
    }
  ];

  /**
   * Pure deterministic Thai command parser for offline & low-data instant execution.
   */
  function parseOfflineVoiceIntent(rawText, context) {
    const rawTrimmed = String(rawText || '').trim();
    if (!rawTrimmed) {
      return { matched: false, reason: 'empty' };
    }

    const ctx = Object.assign(
      {
        pageKind: 'main_center',
        role: 'user',
        isTechPage: false,
        isTxLoadPage: false,
        isReadOnlyViewer: false,
        branchGroup: 'กฟส.บึง',
        txLoadParser: null,
        currentTxSnapshot: null
      },
      context || {}
    );

    const roleLower = String(ctx.role || 'user').trim().toLowerCase();
    const isReadOnly = Boolean(ctx.isReadOnlyViewer || roleLower === 'viewer');

    // Enforce strict technician cross-page boundary
    if (roleLower === 'tech' && !ctx.isTechPage && !ctx.isTxLoadPage) {
      return {
        matched: true,
        blocked: true,
        kind: 'denied',
        replyText: 'บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามและใบวัดโหลดหม้อแปลงเท่านั้นค่ะ'
      };
    }

    const text = normalizeThaiDigitsAndSpokenNumbers(rawTrimmed);

    // 1. Offline Help / Capabilities inquiry
    if (
      /(?:สั่งอะไรได้บ้าง|ทำอะไรได้บ้าง|ช่วยอะไรได้บ้าง|วิธีใช้(?:โหมด)?ออฟไลน์|คำสั่งออฟไลน์|ออฟไลน์สั่งยังไง|เน็ตหลุดทำยังไง|เน็ตไม่ดีทำยังไง)/i.test(
        text
      )
    ) {
      return {
        matched: true,
        kind: 'offline_help',
        replyText: buildOfflineHelpReplyTh(ctx)
      };
    }

    // 2. Transformer Load Form (tx-load-form.html) specialized local commands
    if (ctx.isTxLoadPage) {
      if (/^(?:ปิดหน้าต่าง|ปิดใบวัดโหลด|กลับหน้าช่าง)$/i.test(text)) {
        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'fillSubWindowForm',
          toolArgs: { windowType: 'tx_load_form', commitAction: 'close_window' },
          replyText: 'ปิดหน้าต่างใบวัดโหลดหม้อแปลงให้เรียบร้อยแล้วค่ะ'
        };
      }
      if (/^(?:ย้อนค่า|ย้อนคืน|เลิกทำ|ยกเลิกที่แก้|undo)(?:\s*(?:ก่อนแก้|ล่าสุด))?$/i.test(text)) {
        if (isReadOnly) {
          return {
            matched: true,
            blocked: true,
            kind: 'denied',
            replyText: 'โหมดผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถย้อนหรือแก้ไขใบวัดโหลดได้ค่ะ'
          };
        }
        return {
          matched: true,
          kind: 'tx_undo',
          replyText: 'ย้อนคืนค่าก่อนแก้ไขล่าสุดในใบวัดโหลดหม้อแปลงให้เรียบร้อยแล้วค่ะ'
        };
      }
      if (/(?:ตรวจ(?:สอบ|ทาน)?\s*(?:จุดไม่ตรง|ตกหล่น|ใบวัดโหลด|ข้อมูล))/.test(text)) {
        return {
          matched: true,
          kind: 'tx_audit',
          replyText: 'ตรวจสอบจุดไม่ตรงและข้อมูลตกหล่นในใบวัดโหลดบนหน้าจอให้แล้วค่ะ'
        };
      }
      if (typeof ctx.txLoadParser === 'function') {
        const patch = ctx.txLoadParser(rawTrimmed, ctx.currentTxSnapshot || undefined);
        if (patch && typeof patch === 'object' && Object.keys(patch).length > 0) {
          if (isReadOnly) {
            return {
              matched: true,
              blocked: true,
              kind: 'denied',
              replyText: 'โหมดผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถสั่งกรอกหรือแก้ไขใบวัดโหลดได้ค่ะ'
            };
          }
          return {
            matched: true,
            kind: 'tx_patch',
            patch,
            rawCommand: rawTrimmed,
            replyText: 'น้องพีอากรอกข้อมูลลงใบวัดโหลดหม้อแปลงในเครื่องให้ทันทีแล้วค่ะ'
          };
        }
      }
    }

    // 3. Dark / Light Mode & GPS Battery Saver
    if (/(?:เปิด|สลับ|เปลี่ยนเป็น)?\s*(?:โหมดกลางคืน|โหมดมืด|ธีมมืด|dark\s*mode)/i.test(text)) {
      const turnOff = /(?:ปิด|ยกเลิก)\s*(?:โหมดกลางคืน|โหมดมืด|ธีมมืด|dark\s*mode)/i.test(text);
      return {
        matched: true,
        kind: 'dom_action',
        domAction: 'set_dark_mode',
        targetDark: !turnOff,
        replyText: turnOff ? 'สลับกลับเป็นโหมดสว่างให้เรียบร้อยแล้วค่ะ' : 'เปิดโหมดกลางคืนถนอมสายตาให้เรียบร้อยแล้วค่ะ'
      };
    }
    if (/(?:เปิด|เปลี่ยนเป็น)\s*(?:โหมดกลางวัน|โหมดสว่าง|ธีมสว่าง)/i.test(text)) {
      return {
        matched: true,
        kind: 'dom_action',
        domAction: 'set_dark_mode',
        targetDark: false,
        replyText: 'สลับเป็นโหมดสว่างให้เรียบร้อยแล้วค่ะ'
      };
    }
    if (ctx.isTechPage && /(?:เปิด|ปิด|สลับ)\s*(?:โหมด)?(?:ประหยัดแบต|ประหยัดพลังงาน)\s*(?:gps)?/i.test(text)) {
      return {
        matched: true,
        kind: 'dom_action',
        domAction: 'toggle_gps_saver',
        replyText: 'สลับโหมดประหยัดแบตเตอรี่ GPS หน้างานให้เรียบร้อยแล้วค่ะ'
      };
    }

    // 4. 22kV Transformer Fuse Calculator (works 100% offline with instant math + opens Tab 3 on index.html)
    const fuseMatch = text.match(
      /(?:คำนวณฟิวส์|ขนาดฟิวส์|ฟิวส์หม้อแปลง|หม้อแปลง)\s*(?:ขนาด\s*)?(\d{2,4})\s*(?:เควีเอ|kva|เค\.?วี\.?เอ\.?)?(?:.*?(?:ฟิวส์|แอมป์|คำนวณ))?/i
    );
    if (fuseMatch && /(?:ฟิวส์|คำนวณ)/.test(text)) {
      const kvaVal = parseInt(fuseMatch[1], 10);
      const spec = lookupPea22kVFuseSpec(kvaVal);
      if (spec) {
        const fuseSummary = `หม้อแปลง 22kV ขนาด ${spec.requestedKva} kVA มีกระแสพิกัดด้านแรงสูงประมาณ ${spec.primaryAmp} แอมป์ แนะนำใช้ฟิวส์เมนแรงสูงขนาด ${spec.fuseAmp} ค่ะ`;
        if (!ctx.isTechPage && !ctx.isTxLoadPage) {
          return {
            matched: true,
            kind: 'tool_call',
            toolName: 'demoCalculate22kVFuse',
            toolArgs: { kva: spec.matchedStandardKva },
            fuseSpec: spec,
            replyText: fuseSummary
          };
        }
        return {
          matched: true,
          kind: 'local_answer',
          fuseSpec: spec,
          replyText: fuseSummary
        };
      }
    }

    // 5. Instant Local Branch Job & SCADA Summary
    if (
      /(?:สรุป(?:ยอด|สถานะ)?(?:ใบงาน|งาน|ระบบ)|ยอด(?:ใบ)?งาน(?:วันนี้|ค้าง|ทั้งหมด)?|มีงาน(?:ค้าง|รอแก้ไข)(?:ไหม|กี่งาน)|เช็กยอดงาน)/i.test(
        text
      )
    ) {
      return {
        matched: true,
        kind: 'branch_summary',
        toolName: 'getBranchLiveSummary',
        toolArgs: {},
        replyText: 'กำลังสรุปยอดใบงานและสถานะอุปกรณ์จากข้อมูลในเครื่องให้ค่ะ'
      };
    }

    // 6. Query PM Calendar Plans Offline (Today / Tomorrow)
    if (/(?:เช็ก|ดู|ถาม|สรุป|มี)\s*(?:ยอด|งาน|แผน|ตาราง)?\s*(?:งาน\s*)?pm\b|(?:แผนดับไฟ)\s*(?:วันนี้|พรุ่งนี้)/i.test(text)) {
      const isTomorrow = /พรุ่งนี้/.test(text);
      return {
        matched: true,
        kind: 'pm_query',
        toolName: 'queryPmCalendarPlans',
        toolArgs: {
          dateFilter: isTomorrow ? 'tomorrow' : 'today',
          openCalendar: /(?:เปิด|แสดง|โชว์)/.test(text)
        },
        dateLabelTh: isTomorrow ? 'พรุ่งนี้' : 'วันนี้',
        replyText: `กำลังตรวจตารางแผนงาน PM ของ${isTomorrow ? 'พรุ่งนี้' : 'วันนี้'}จากข้อมูลในเครื่องให้ค่ะ`
      };
    }

    // 7. Local SCADA Pin / Equipment Search (100% Offline via cached elec_labeled_places_list)
    const scadaSearchMatch = text.match(
      /(?:ค้นหา|ตามหา|หาพิกัด|ชี้เป้า)\s*(?:หมุด|อุปกรณ์|สวิตช์|ฟิวส์|หม้อแปลง|รีโคลสเซอร์|เบรกเกอร์)?\s*([A-Za-z0-9ก-๙._/-]{2,40})/i
    );
    if (scadaSearchMatch && !/(?:ใบงาน|งานที่)/.test(text)) {
      const kw = String(scadaSearchMatch[1] || '').trim();
      if (kw && !/^(?:สกาด้า|ผัง|แผนที่)$/i.test(kw)) {
        return {
          matched: true,
          kind: 'local_scada_search',
          keyword: kw,
          replyText: `ค้นหาหมุดอุปกรณ์ "${kw}" จากฐานข้อมูลออฟไลน์ในเครื่องให้ค่ะ`
        };
      }
    }

    // 8. Technician Field Job Operations (page2.html)
    if (ctx.isTechPage) {
      // 8a. Close / Fill Field Repair Job
      const closeJobMatch = text.match(
        /(?:ปิด(?:ใบ)?งาน|ส่งผล(?:ตรวจ)?(?:ใบ)?งาน|บันทึกปิด(?:ใบ)?งาน|กรอกผล(?:ตรวจ)?(?:ใบ)?งาน)\s*(?:เลขที่|ใบงานที่|งานที่|ที่|#)?\s*(\d{1,4})(?:\s+(.+))?$/i
      );
      if (closeJobMatch) {
        if (isReadOnly) {
          return {
            matched: true,
            blocked: true,
            kind: 'denied',
            replyText: 'บัญชีผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถสั่งกรอกหรือบันทึกปิดงานซ่อมได้ค่ะ'
          };
        }
        const jobNo = String(closeJobMatch[1]).trim();
        const tail = String(closeJobMatch[2] || '').trim();
        let realCause = '';
        let actionTaken = '';
        const causeMatch = tail.match(/สาเหตุ\s*([^]+?)(?=\s*(?:แก้ไข|ดำเนินการ|การแก้ไข|เวลาเสร็จ|$))/i);
        const actionMatch = tail.match(/(?:การแก้ไข|ดำเนินการแก้ไข|แก้ไข|ดำเนินการ)\s*([^]+?)$/i);
        if (causeMatch) realCause = causeMatch[1].trim();
        if (actionMatch) actionTaken = actionMatch[1].trim();
        if (!realCause && !actionTaken && tail) {
          realCause = tail;
        }
        const isFillOnly = /(?:กรอกผล|กรอกร่าง|เปิดกรอก|ตรวจก่อน)/.test(text) || (!realCause && !actionTaken);
        const isLine = /(?:ส่งไลน์|คัดลอกไลน์|line)/i.test(text);
        const commitAction = isFillOnly ? 'fill_only' : isLine ? 'submit_line' : 'submit_close';
        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'techFillAndCloseFieldJob',
          toolArgs: {
            jobType: /(?:สายส่ง|สถานี|tr|tl|fault)/i.test(text) ? 'fault' : 'outage',
            jobNo,
            status: 'แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว)',
            realCause: realCause || undefined,
            actionTaken: actionTaken || undefined,
            commitAction
          },
          replyText: isFillOnly
            ? `เปิดฟอร์มบันทึกผลหน้างานของใบงานเลขที่ ${jobNo} พร้อมกรอกข้อมูลเบื้องต้นให้ตรวจทานแล้วค่ะ`
            : `บันทึกปิดใบงานเลขที่ ${jobNo} ลงเครื่องให้เรียบร้อยแล้วค่ะ (หากออฟไลน์ ระบบจะซิงค์ขึ้นคลาวด์อัตโนมัติเมื่อมีสัญญาณค่ะ)`
        };
      }

      // 8b. Start / Cancel Travel or Focus Map on Job
      const travelMatch = text.match(
        /(เริ่มเดินทาง|ออกเดินทาง|กดรับ(?:ใบ)?งาน|รับ(?:ใบ)?งาน|นำทาง(?:ไป)?|ยกเลิก(?:การ)?เดินทาง|ดูพิกัด|โฟกัสแผนที่)\s*(?:เลขที่|ใบงานที่|งานที่|ที่|#)?\s*(\d{1,4})/i
      );
      if (travelMatch) {
        if (isReadOnly) {
          return {
            matched: true,
            blocked: true,
            kind: 'denied',
            replyText: 'บัญชีผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถกดรับงานหรือเปลี่ยนสถานะเดินทางได้ค่ะ'
          };
        }
        const verb = travelMatch[1];
        const jobNo = String(travelMatch[2]).trim();
        const action = /ยกเลิก/.test(verb)
          ? 'cancel_travel'
          : /ดูพิกัด|โฟกัส/.test(verb)
            ? 'focus_map'
            : 'start_travel';
        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'techAcceptOrNavigateJob',
          toolArgs: {
            action,
            jobType: /(?:สายส่ง|สถานี|tr|tl|fault)/i.test(text) ? 'fault' : 'outage',
            jobNo
          },
          replyText:
            action === 'cancel_travel'
              ? `ยกเลิกสถานะกำลังเดินทางของใบงานที่ ${jobNo} ให้แล้วค่ะ`
              : action === 'focus_map'
                ? `เลื่อนแผนที่ไปยังพิกัดของใบงานที่ ${jobNo} ให้แล้วค่ะ`
                : `กดรับใบงานที่ ${jobNo} และเปลี่ยนสถานะเป็นกำลังเดินทางให้เรียบร้อยแล้วค่ะ`
        };
      }

      // 8c. Filter Jobs on Technician Board
      if (
        /(?:กรอง|แสดงเฉพาะ|ขอดู|ดูเฉพาะ|สลับดู)?\s*(?:ใบงาน|งาน)\s*(รอแก้ไข|ค้าง|กำลังเดินทาง|เสร็จสิ้น|ปิดแล้ว|ทั้งหมด|กะ\s*[123]|สายส่ง|รับแจ้ง)/i.test(
          text
        )
      ) {
        let status = undefined;
        if (/รอแก้ไข|ค้าง/.test(text)) status = 'pending';
        else if (/กำลังเดินทาง/.test(text)) status = 'traveling';
        else if (/เสร็จสิ้น|ปิดแล้ว/.test(text)) status = 'done';
        else if (/ทั้งหมด/.test(text)) status = 'all';

        const shiftM = text.match(/กะ\s*([123])/);
        const shift = shiftM ? shiftM[1] : undefined;
        const jobType = /สายส่ง|tr|tl/i.test(text) ? 'fault' : /รับแจ้ง/.test(text) ? 'outage' : undefined;

        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'techFilterAndListJobs',
          toolArgs: { status, shift, jobType },
          replyText: 'กรองรายการใบงานบนกระดานหน้าช่างตามเงื่อนไขที่สั่งให้เรียบร้อยแล้วค่ะ'
        };
      }
    }

    // 9. Main Command Center Quick Form Drafts (index.html)
    if (!ctx.isTechPage && !ctx.isTxLoadPage) {
      const outageDraftMatch = text.match(
        /^(?:คีย์|กรอก|บันทึก)?\s*รับแจ้ง(?:ไฟดับ|ไฟขัดข้อง)\s+(.+)$/i
      );
      if (outageDraftMatch) {
        if (isReadOnly) {
          return {
            matched: true,
            blocked: true,
            kind: 'denied',
            replyText: 'บัญชีผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถสั่งกรอกฟอร์มรับแจ้งไฟดับได้ค่ะ'
          };
        }
        const detail = outageDraftMatch[1].trim();
        const phoneM = detail.match(/(?:เบอร์(?:โทร)?|โทร)\s*(0\d[\d-\s]{7,11})/);
        const areaM = detail.match(/(?:บริเวณ|สถานที่|หมู่บ้าน|ซอย)\s*([^]+?)(?=\s*(?:อาการ|เบอร์|โทร|$))/i);
        const issueM = detail.match(/อาการ\s*([^]+?)(?=\s*(?:บริเวณ|เบอร์|โทร|$))/i);
        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'commandFillOutageReportTab2',
          toolArgs: {
            rawCustomerPaste: !areaM && !issueM ? detail : undefined,
            area: areaM ? areaM[1].trim() : undefined,
            issueType: issueM ? issueM[1].trim() : undefined,
            phone: phoneM ? phoneM[1].replace(/[^\d]/g, '') : undefined,
            commitAction: 'fill_only'
          },
          replyText: 'เปิดแท็บ 2 รับแจ้งไฟขัดข้องและกรอกข้อมูลร่างลงช่องให้ตรวจทานเรียบร้อยแล้วค่ะ'
        };
      }

      const faultDraftMatch = text.match(
        /^(?:คีย์|กรอก|บันทึก)?\s*(?:เหตุสถานี|เหตุสายส่ง)\s+(.+)$/i
      );
      if (faultDraftMatch) {
        if (isReadOnly) {
          return {
            matched: true,
            blocked: true,
            kind: 'denied',
            replyText: 'บัญชีผู้สำรวจดูข้อมูลอย่างเดียว ไม่สามารถสั่งกรอกฟอร์มเหตุสถานีได้ค่ะ'
          };
        }
        const detail = faultDraftMatch[1].trim();
        const cirM = detail.match(/(?:วงจร|ฟีดเดอร์)\s*([A-Za-z0-9_-]{2,15})/i);
        const distM = detail.match(/ระยะ(?:ทาง)?\s*(\d+(?:\.\d+)?)\s*(?:กม|กิโลเมตร|km)?/i);
        const ampM = detail.match(/กระแส\s*(\d+(?:\.\d+)?)\s*(?:แอมป์|a)?/i);
        return {
          matched: true,
          kind: 'tool_call',
          toolName: 'commandFillFaultReportTab1',
          toolArgs: {
            circuit: cirM ? cirM[1].toUpperCase() : undefined,
            distanceKm: distM ? String(distM[1]) : undefined,
            currA: ampM ? String(ampM[1]) : undefined,
            commitAction: 'fill_only'
          },
          replyText: 'เปิดแท็บ 1 รายงานเหตุสายส่ง/สถานี และกรอกข้อมูลร่างให้ตรวจทานเรียบร้อยแล้วค่ะ'
        };
      }
    }

    // 10. Screen & Workspace Navigation
    for (let i = 0; i < NAVIGATION_PATTERNS.length; i++) {
      const rule = NAVIGATION_PATTERNS[i];
      if (!rule.re.test(text)) continue;

      if (rule.adminOnly && roleLower !== 'admin') {
        return {
          matched: true,
          blocked: true,
          kind: 'denied',
          replyText: `เมนู "${rule.labelTh}" จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นค่ะ`
        };
      }
      if (ctx.isTechPage && (rule.mainOnly || !TECH_ALLOWED_SCREENS.has(rule.screen))) {
        return {
          matched: true,
          blocked: true,
          kind: 'denied',
          replyText: `หน้าปฏิบัติงานช่างไม่มีเมนู "${rule.labelTh}" ค่ะ (เปิดได้เฉพาะบนหน้าศูนย์สั่งการหลัก)`
        };
      }
      if (!ctx.isTechPage && !ctx.isTxLoadPage && (rule.techOnly || !MAIN_ALLOWED_SCREENS.has(rule.screen))) {
        return {
          matched: true,
          blocked: true,
          kind: 'denied',
          replyText: `เมนู "${rule.labelTh}" อยู่บนหน้าปฏิบัติงานช่างภาคสนามค่ะ`
        };
      }

      return {
        matched: true,
        kind: 'tool_call',
        toolName: 'navigateAppScreen',
        toolArgs: { screen: rule.screen },
        targetScreen: rule.screen,
        replyText: `เปิด${rule.labelTh}ให้เรียบร้อยแล้วค่ะ`
      };
    }

    return { matched: false, reason: 'unmatched_freeform', normalizedText: text };
  }

  /**
   * Searches cached SCADA pins inside localStorage (100% offline, scoped to active branch).
   */
  function searchLocalCachedScadaPins(keyword, options) {
    const kw = String(keyword || '').trim().toLowerCase();
    if (!kw) return { ok: false, count: 0, matches: [], replyText: 'กรุณาระบุชื่อหรือรหัสหมุดอุปกรณ์ที่ต้องการค้นหาค่ะ' };
    const opts = options || {};
    const rawGetter =
      typeof opts.rawGet === 'function'
        ? opts.rawGet
        : function (k) {
            try {
              return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
            } catch (_) {
              return null;
            }
          };

    const branchGroup = String(opts.branchGroup || 'กฟส.บึง').trim();
    const adminAll = Boolean(opts.adminAll);
    let allPins = [];
    let delMap = {};
    try {
      allPins = JSON.parse(rawGetter('elec_labeled_places_list') || '[]');
      delMap = JSON.parse(rawGetter('elec_deleted_labeled_places_map') || '{}');
    } catch (_) {}

    const matches = [];
    for (let i = 0; i < allPins.length; i++) {
      const p = allPins[i];
      if (!p || !p.id || delMap[p.id]) continue;
      const owner = String(p.ownerGroup || 'กฟส.บึง').trim();
      if (!adminAll && branchGroup && owner !== branchGroup) continue;
      const label = String(p.name || p.label || '').trim();
      const code = String((p.scadaNode && (p.scadaNode.code || p.scadaNode.id)) || '').trim();
      const cir = String((p.scadaNode && (p.scadaNode.c || p.scadaNode.circuit)) || '').trim();
      const type = String((p.scadaNode && p.scadaNode.t) || p.category || '').trim();
      const hay = `${label} ${code} ${cir} ${type}`.toLowerCase();
      if (hay.includes(kw)) {
        const stRaw = p.scadaNode && (p.scadaNode.st || p.scadaNode.currentState);
        const stTh = stRaw === 'O' || stRaw === 'open' ? 'ปลด (Open)' : stRaw === 'C' || stRaw === 'closed' ? 'สับจ่าย (Closed)' : 'ปกติ';
        matches.push({
          id: p.id,
          name: label || code || p.id,
          type: type || 'หมุดอุปกรณ์',
          circuit: cir || '-',
          stateTh: stTh,
          lat: Number(p.lat),
          lng: Number(p.lng)
        });
      }
    }

    if (matches.length === 0) {
      return {
        ok: true,
        count: 0,
        matches: [],
        replyText: `ไม่พบหมุดอุปกรณ์ที่มีคำว่า "${keyword}" ในข้อมูลออฟไลน์ของ ${adminAll ? 'ทุกสาขา' : branchGroup} ค่ะ`
      };
    }

    const topList = matches
      .slice(0, 3)
      .map((m) => `${m.name} (${m.type}${m.circuit !== '-' ? ' วงจร ' + m.circuit : ''} • ${m.stateTh})`)
      .join(', ');
    const moreTxt = matches.length > 3 ? ` และอีก ${matches.length - 3} จุด` : '';
    return {
      ok: true,
      count: matches.length,
      matches: matches.slice(0, 10),
      replyText: `พบหมุดอุปกรณ์ "${keyword}" ในเครื่อง ${matches.length} จุด ได้แก่ ${topList}${moreTxt} ค่ะ`
    };
  }

  function formatBranchSummaryReplyTh(summaryObj, fallbackBranch) {
    if (!summaryObj || typeof summaryObj !== 'object' || summaryObj.ok === false) {
      return (summaryObj && summaryObj.error) || 'ไม่สามารถอ่านข้อมูลสรุปในเครื่องได้ในขณะนี้ค่ะ';
    }
    const branch = String(summaryObj.branchScope || summaryObj.activeGroup || fallbackBranch || 'สาขาปัจจุบัน');
    const pending = Number(summaryObj.techPendingCount ?? summaryObj.pendingJobs ?? 0) || 0;
    const traveling = Number(summaryObj.techTravelingCount ?? summaryObj.travelingJobs ?? 0) || 0;
    const done = Number(summaryObj.techCompletedCount ?? summaryObj.completedJobs ?? 0) || 0;
    const outageTotal = Number(summaryObj.outageCount ?? 0) || 0;
    const faultTotal = Number(summaryObj.faultCount ?? 0) || 0;
    const scadaPins = Number(summaryObj.scadaCount ?? summaryObj.scadaEquipmentPins ?? 0) || 0;
    const pmActive = Number(summaryObj.pmActiveCount ?? 0) || 0;

    return (
      `สรุปข้อมูลในเครื่องของ ${branch}: งานรอแก้ไข ${pending} งาน, กำลังเดินทาง ${traveling} งาน, ปิดงานแล้ว ${done} งาน ` +
      `(รับแจ้งรายย่อยรวม ${outageTotal} รายการ, เหตุสายส่ง TR/TL ${faultTotal} รายการ, หมุดสกาด้า ${scadaPins} จุด, แผน PM คงค้าง ${pmActive} งาน) ค่ะ`
    );
  }

  function cleanTextForOfflineSpeech(rawText) {
    return String(rawText || '')
      .replace(/[`*_~#<>[\]]+/g, ' ')
      .replace(
        /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu,
        ''
      )
      .replace(/\b([a-zA-Z0-9_-]+)\.(?:js|mjs|gs|html|css|json)\b/gi, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSpeechRecognitionSupported(winLike) {
    const w = winLike || (typeof window !== 'undefined' ? window : null);
    return Boolean(w && (w.SpeechRecognition || w.webkitSpeechRecognition));
  }

  function createPushToTalkSession(winLike, handlers) {
    const w = winLike || (typeof window !== 'undefined' ? window : null);
    const cb = handlers || {};
    const Ctor = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
    if (!Ctor) {
      if (typeof cb.onError === 'function') {
        cb.onError({
          code: 'NOT_SUPPORTED',
          message: 'เบราว์เซอร์นี้ไม่รองรับการแปลงเสียงพูดในเครื่อง กรุณาพิมพ์สั่งงานในช่องแชทแทนค่ะ'
        });
      }
      return null;
    }

    const rec = new Ctor();
    rec.lang = cb.lang || 'th-TH';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalTranscript = '';
    let latestInterim = '';
    let settled = false;
    let safetyTimer = null;

    const clearSafety = () => {
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
    };

    rec.onstart = () => {
      if (typeof cb.onStart === 'function') cb.onStart();
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex || 0; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = String((res && res[0] && res[0].transcript) || '');
        if (res.isFinal) {
          finalTranscript += transcript + ' ';
        } else {
          interim += transcript;
        }
      }
      latestInterim = interim.trim();
      const preview = (finalTranscript + ' ' + latestInterim).replace(/\s+/g, ' ').trim();
      if (preview && typeof cb.onInterim === 'function') {
        cb.onInterim(preview);
      }
    };

    rec.onerror = (ev) => {
      clearSafety();
      if (settled) return;
      settled = true;
      const errCode = String((ev && ev.error) || 'speech_error');
      let thMsg = 'ไม่ได้ยินเสียงพูดชัดเจน กรุณาแตะปุ่มไมค์ประหยัดเน็ตแล้วพูดใหม่อีกครั้งค่ะ';
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        thMsg = 'กรุณาอนุญาตการใช้ไมโครโฟนบนเบราว์เซอร์ก่อนสั่งงานด้วยเสียงค่ะ';
      } else if (errCode === 'network') {
        thMsg = 'ระบบแปลงเสียงของเบราว์เซอร์ขัดข้องจากสัญญาณเน็ต สามารถพิมพ์คำสั่งในช่องข้อความเพื่อสั่งงานออฟไลน์ 100% ได้ทันทีค่ะ';
      }
      if (typeof cb.onError === 'function') {
        cb.onError({ code: errCode, message: thMsg });
      }
    };

    rec.onend = () => {
      clearSafety();
      if (settled) return;
      settled = true;
      const fullText = (finalTranscript || latestInterim || '').replace(/\s+/g, ' ').trim();
      if (typeof cb.onEnd === 'function') {
        cb.onEnd(fullText);
      }
    };

    try {
      rec.start();
      safetyTimer = setTimeout(() => {
        try {
          rec.stop();
        } catch (_) {}
      }, Math.max(3000, Number(cb.maxDurationMs) || 11000));
    } catch (err) {
      clearSafety();
      settled = true;
      if (typeof cb.onError === 'function') {
        cb.onError({
          code: 'START_FAILED',
          message: String((err && err.message) || 'ไม่สามารถเริ่มไมค์ประหยัดเน็ตได้ในขณะนี้')
        });
      }
      return null;
    }

    return {
      stop() {
        clearSafety();
        try {
          rec.stop();
        } catch (_) {}
      },
      abort() {
        clearSafety();
        settled = true;
        try {
          rec.abort();
        } catch (_) {}
      }
    };
  }

  function stopOfflineSpeech(winLike) {
    const w = winLike || (typeof window !== 'undefined' ? window : null);
    try {
      if (w && w.speechSynthesis && typeof w.speechSynthesis.cancel === 'function') {
        w.speechSynthesis.cancel();
      }
    } catch (_) {}
  }

  function speakThaiOffline(winLike, rawText, options) {
    const w = winLike || (typeof window !== 'undefined' ? window : null);
    const opts = options || {};
    if (opts.enabled === false) return false;
    const clean = cleanTextForOfflineSpeech(rawText);
    if (!clean) return false;
    if (!w || !w.speechSynthesis || typeof w.SpeechSynthesisUtterance !== 'function') {
      return false;
    }
    try {
      w.speechSynthesis.cancel();
      const utter = new w.SpeechSynthesisUtterance(clean);
      utter.lang = 'th-TH';
      utter.rate = Number(opts.rate) || 1.04;
      utter.pitch = Number(opts.pitch) || 1.05;
      const voices = typeof w.speechSynthesis.getVoices === 'function' ? w.speechSynthesis.getVoices() : [];
      if (Array.isArray(voices) && voices.length > 0) {
        const thVoice =
          voices.find((v) => v && /^th(?:-|_|$)/i.test(String(v.lang || '')) && /female|kanya|premwadee|narisa|google/i.test(String(v.name || ''))) ||
          voices.find((v) => v && /^th(?:-|_|$)/i.test(String(v.lang || '')));
        if (thVoice) utter.voice = thVoice;
      }
      if (typeof opts.onStart === 'function') utter.onstart = opts.onStart;
      if (typeof opts.onEnd === 'function') {
        utter.onend = opts.onEnd;
        utter.onerror = opts.onEnd;
      }
      w.speechSynthesis.speak(utter);
      return true;
    } catch (_) {
      return false;
    }
  }

  return {
    version: MODULE_VERSION,
    LOW_DATA_MODE_STORAGE_KEY,
    OFFLINE_TTS_STORAGE_KEY,
    ALLOWED_LOW_DATA_MODES,
    PEA_22KV_FUSE_TABLE,
    normalizeLowDataPrefMode,
    getNextLowDataPrefMode,
    getLowDataPrefModeLabelTh,
    readLowDataPrefMode,
    writeLowDataPrefMode,
    readOfflineTtsEnabled,
    writeOfflineTtsEnabled,
    evaluateNetworkCondition,
    normalizeThaiDigitsAndSpokenNumbers,
    lookupPea22kVFuseSpec,
    buildOfflineHelpReplyTh,
    parseOfflineVoiceIntent,
    searchLocalCachedScadaPins,
    formatBranchSummaryReplyTh,
    cleanTextForOfflineSpeech,
    isSpeechRecognitionSupported,
    createPushToTalkSession,
    speakThaiOffline,
    stopOfflineSpeech
  };
});
