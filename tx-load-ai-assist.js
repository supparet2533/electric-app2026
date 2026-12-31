(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PeaTxLoadAiAssist = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_TX_CIRCUITS = 2;
  const MAX_TX_CIRCUITS = 8;
  const LOAD_LIMIT_PCT = 80.0;
  const STANDARD_KVA_LIST = [
    30, 50, 75, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000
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

  const SPOKEN_NUM_MAP = {
    ศูนย์: '0',
    หนึ่ง: '1',
    เอ็ด: '1',
    สอง: '2',
    ยี่: '2',
    สาม: '3',
    สี่: '4',
    ห้า: '5',
    หก: '6',
    เจ็ด: '7',
    แปด: '8',
    เก้า: '9'
  };

  const THAI_MONTH_MAP = {
    มกราคม: '01', 'ม.ค.': '01', 'ม.ค': '01', มค: '01',
    กุมภาพันธ์: '02', 'ก.พ.': '02', 'ก.พ': '02', กพ: '02',
    มีนาคม: '03', 'มี.ค.': '03', 'มี.ค': '03', มีค: '03',
    เมษายน: '04', 'เม.ย.': '04', 'เม.ย': '04', เมย: '04',
    พฤษภาคม: '05', 'พ.ค.': '05', 'พ.ค': '05', พค: '05',
    มิถุนายน: '06', 'มิ.ย.': '06', 'มิ.ย': '06', มิย: '06',
    กรกฎาคม: '07', 'ก.ค.': '07', 'ก.ค': '07', กค: '07',
    สิงหาคม: '08', 'ส.ค.': '08', 'ส.ค': '08', สค: '08',
    กันยายน: '09', 'ก.ย.': '09', 'ก.ย': '09', กย: '09',
    ตุลาคม: '10', 'ต.ค.': '10', 'ต.ค': '10', ตค: '10',
    พฤศจิกายน: '11', 'พ.ย.': '11', 'พ.ย': '11', พย: '11',
    ธันวาคม: '12', 'ธ.ค.': '12', 'ธ.ค': '12', ธค: '12'
  };

  function toArabicDigits(raw) {
    return String(raw ?? '').replace(/[๐-๙]/g, function (ch) {
      return THAI_DIGIT_MAP[ch] || ch;
    });
  }

  function normalizePeaNoPure(raw) {
    let s = toArabicDigits(raw)
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/(\d)\s*ขีด\s*(\d)/g, '$1-$2')
      .trim()
      .replace(/\s+/g, ' ');
    s = s.replace(/(\d{2})\s*-\s*(\d{4,7})/, '$1-$2');
    s = s.replace(/^(\d{2})\s+(\d{5,7})$/, '$1-$2');
    const prefixed = s.match(/^(?:pea|รหัส|หม้อแปลง|tr)[:.\s#-]*(\d{2})[\s-](\d{4,7})$/i);
    if (prefixed) return prefixed[1] + '-' + prefixed[2];
    return s;
  }

  function calcDefaultFullLoadAmp(sysType, kva) {
    const k = parseFloat(kva) || 160;
    if (sysType === '1P3W') return Number(((k * 1000) / 460).toFixed(1));
    if (sysType === '1P2W') return Number(((k * 1000) / 230).toFixed(1));
    return Number(((k * 1000) / (Math.sqrt(3) * 400)).toFixed(1));
  }

  function getOffsetThaiDatePure(offsetDays) {
    const bkk = new Date(Date.now() + 7 * 3600 * 1000 + (Number(offsetDays) || 0) * 86400000);
    const dd = String(bkk.getUTCDate()).padStart(2, '0');
    const mm = String(bkk.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = bkk.getUTCFullYear() + 543;
    return dd + '/' + mm + '/' + yyyy;
  }

  function getTodayThaiDatePure() {
    return getOffsetThaiDatePure(0);
  }

  function normalizeThaiMeasureDate(raw) {
    const clean = toArabicDigits(raw).trim();
    if (!clean) return '';
    if (/^วันนี้$/i.test(clean)) return getTodayThaiDatePure();
    if (/^เมื่อวาน(?:นี้)?$/i.test(clean)) return getOffsetThaiDatePure(-1);
    if (/^พรุ่งนี้$/i.test(clean)) return getOffsetThaiDatePure(1);
    const iso = clean.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
    if (iso) {
      let yr = parseInt(iso[1], 10);
      if (yr > 1900 && yr < 2400) yr += 543;
      const mm = String(Math.min(12, Math.max(1, parseInt(iso[2], 10) || 1))).padStart(2, '0');
      const dd = String(Math.min(31, Math.max(1, parseInt(iso[3], 10) || 1))).padStart(2, '0');
      return dd + '/' + mm + '/' + yr;
    }
    const dmy = clean.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (dmy) {
      const dd = String(Math.min(31, Math.max(1, parseInt(dmy[1], 10) || 1))).padStart(2, '0');
      const mm = String(Math.min(12, Math.max(1, parseInt(dmy[2], 10) || 1))).padStart(2, '0');
      let yr = parseInt(dmy[3], 10) || (new Date().getFullYear() + 543);
      if (yr < 100) yr += yr >= 45 ? 2500 : 2543;
      else if (yr > 1900 && yr < 2400) yr += 543;
      return dd + '/' + mm + '/' + yr;
    }
    const thMonth = clean.match(/^(\d{1,2})\s*([\u0E01-\u0E4E.]{2,18})\s*(\d{2,4})?$/);
    if (thMonth) {
      const monthKey = thMonth[2].trim();
      const mm = THAI_MONTH_MAP[monthKey] || THAI_MONTH_MAP[monthKey.replace(/\.$/, '')];
      if (mm) {
        const dd = String(Math.min(31, Math.max(1, parseInt(thMonth[1], 10) || 1))).padStart(2, '0');
        const bkkYr = new Date(Date.now() + 7 * 3600 * 1000).getUTCFullYear() + 543;
        let yr = thMonth[3] ? parseInt(thMonth[3], 10) : bkkYr;
        if (yr < 100) yr += yr >= 45 ? 2500 : 2543;
        else if (yr > 1900 && yr < 2400) yr += 543;
        return dd + '/' + mm + '/' + yr;
      }
    }
    return clean;
  }

  function clampCircuitCount(n) {
    const parsed = parseInt(n, 10);
    if (isNaN(parsed)) return MIN_TX_CIRCUITS;
    return Math.min(MAX_TX_CIRCUITS, Math.max(MIN_TX_CIRCUITS, parsed));
  }

  function convertSpokenDigitWordsSequence(seq) {
    return String(seq || '').replace(/ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า/g, function (w) {
      return SPOKEN_NUM_MAP[w] !== undefined ? SPOKEN_NUM_MAP[w] : w;
    });
  }

  function parseCompoundThaiCardinalChunk(rawChunk) {
    const s = String(rawChunk || '').replace(/\s+/g, '');
    if (!s || !/(?:พัน|ร้อย|สิบ)/.test(s)) return null;
    let rest = s;
    let total = 0;

    const thMatch = rest.match(/^(หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?พัน/);
    if (thMatch) {
      total += (thMatch[1] ? parseInt(SPOKEN_NUM_MAP[thMatch[1]], 10) : 1) * 1000;
      rest = rest.slice(thMatch[0].length);
    }

    const hunMatch = rest.match(/^(หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?ร้อย/);
    if (hunMatch) {
      total += (hunMatch[1] ? parseInt(SPOKEN_NUM_MAP[hunMatch[1]], 10) : 1) * 100;
      rest = rest.slice(hunMatch[0].length);
    }

    const tenMatch = rest.match(/^(หนึ่ง|ยี่|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?สิบ/);
    if (tenMatch) {
      total += (tenMatch[1] ? parseInt(SPOKEN_NUM_MAP[tenMatch[1]], 10) : 1) * 10;
      rest = rest.slice(tenMatch[0].length);
    }

    if (rest) {
      if (SPOKEN_NUM_MAP[rest] !== undefined && rest !== 'ยี่') {
        total += parseInt(SPOKEN_NUM_MAP[rest], 10);
      } else {
        return null;
      }
    }
    return total > 0 ? String(total) : null;
  }

  function convertThaiCardinalWordsToDigits(input) {
    let out = String(input || '');

    // เลขจำนวนเต็มภาษาไทยระดับสิบ/ร้อย/พัน เช่น "ร้อยหกสิบ" -> "160", "ยี่สิบห้า" -> "25", "สองร้อยห้าสิบ" -> "250"
    // ใช้รูปแบบติดกันตามมาตรฐานคำอ่านภาษาไทยเพื่อไม่ให้ดูดตัวเลขตัวถัดไปข้ามช่องว่าง (เช่น "ห้าสิบ สี่สิบแปด" = 50 และ 48)
    // และป้องกันการแปลงยศหรือชื่อเฉพาะ เช่น สิบเอก/สิบโท/สิบตรี/ร้อยเอก/ร้อยเอ็ด/พันเอก
    const compoundRe =
      /(?:(?:หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?พัน(?!(?:เอก|โท|ตรี|ตำรวจ)))?(?:(?:หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)ร้อย(?!(?:เอก|โท|ตรี|ตำรวจ))|ร้อย(?!(?:เอ็ด|เอก|โท|ตรี|ตำรวจ)))?(?:(?:หนึ่ง|ยี่|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)?สิบ(?!(?:เอก|โท|ตรี|ตำรวจ)))?(?:(?!\s)(?:หนึ่ง|เอ็ด|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)(?!(?:สิบ|ร้อย|พัน)))?/g;

    out = out.replace(compoundRe, function (matched, offset, fullStr) {
      if (!matched || !/(?:พัน|ร้อย|สิบ)/.test(matched)) return matched;
      const before = fullStr.slice(Math.max(0, offset - 6), offset);
      if (/(?:จ่า|นาย|ยศ)$/.test(before)) return matched;
      const parsed = parseCompoundThaiCardinalChunk(matched);
      if (parsed === null) return matched;
      const needLeadSp = offset > 0 && !/[\s(/-]/.test(fullStr[offset - 1]);
      const afterIdx = offset + matched.length;
      const needTrailSp = afterIdx < fullStr.length && !/[\s),./-]/.test(fullStr[afterIdx]);
      return (needLeadSp ? ' ' : '') + parsed + (needTrailSp ? ' ' : '');
    });

    // ทศนิยมคำพูด เช่น "แปด จุด ห้า" -> "8.5"
    out = out.replace(
      /(ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)\s*จุด\s*(ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)/g,
      function (_m, a, b) {
        return SPOKEN_NUM_MAP[a] + '.' + SPOKEN_NUM_MAP[b];
      }
    );

    // กรณีตัวเลขหลัง "จุด" เมื่อข้างหน้าแปลงเป็นตัวเลขแล้ว เช่น "12 จุด ห้า" -> "12.5"
    out = out.replace(
      /(\d)\s*จุด\s*(ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)/g,
      function (_m, d, fracWord) {
        return d + '.' + SPOKEN_NUM_MAP[fracWord];
      }
    );

    // เลขหลักเดียวหน้าหน่วยไฟฟ้า เช่น "ไฟทาง แปด แอมป์" -> "ไฟทาง 8 แอมป์"
    out = out.replace(
      /(^|\s)(ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)(?=\s*(?:แอมป์|โวลต์|เควีเอ|k\s*v\s*a\b)(?:\s|$|[),./-]))/gi,
      function (_m, sp, word) {
        return sp + SPOKEN_NUM_MAP[word];
      }
    );

    return out;
  }

  function preprocessSpokenThaiElectricalText(rawText) {
    let txt = toArabicDigits(rawText || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[📄📅🏢⚡🔌🎯📍💡📝👤🔍🎙️✨]/g, ' ')
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[＝]/g, '=');

    txt = txt.replace(
      /(วงจร(?:ที่)?\s*|เพิ่ม(?:อีก|เป็น)?\s*|ลด(?:ลง)?\s*|เปิดวงจร(?:ที่)?\s*|ใช้\s*|มี\s*)(หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด)(\s*วงจร)?/g,
      function (_m, p1, word, p3) {
        return p1 + (SPOKEN_NUM_MAP[word] || word) + (p3 || '');
      }
    );

    // แปลงการขานเลขเรียงหลัก เช่น "คำร้อง หนึ่ง หก ศูนย์", "PEA หก ศูนย์ ขีด ศูนย์ สาม ห้า สาม สาม หนึ่ง"
    txt = txt.replace(
      /((?:คำร้อง|เลขที่|หมายเลข|รหัส|PEA|หม้อแปลง)[^0-9,\n]{0,18}?)((?:(?:ศูนย์|หนึ่ง|สอง|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)(?!\s*(?:สิบ|ร้อย|พัน))(?:\s*(?:ขีด|ทับ|-|\/)?\s*)){2,10})/gi,
      function (_m, prefix, spokenSeq) {
        const converted = convertSpokenDigitWordsSequence(spokenSeq)
          .replace(/\s*ขีด\s*/g, '-')
          .replace(/\s*ทับ\s*/g, '/')
          .replace(/\s+/g, '');
        return prefix + converted + ' ';
      }
    );

    // แปลงคำพูดตัวเลขหลักสิบ/ร้อย/พัน เช่น "คำร้อง ร้อยหกสิบ", "ขนาด สองร้อยห้าสิบ เควีเอ", "กระแส สี่สิบห้า ห้าสิบ สี่สิบแปด"
    txt = convertThaiCardinalWordsToDigits(txt);

    txt = txt
      .replace(/(\d)\s*จุด\s*(\d)/g, '$1.$2')
      .replace(/(\d)\s*ขีด\s*(\d)/g, '$1-$2')
      .replace(/(\d)\s*ทับ\s*(\d)/g, '$1/$2');

    // รวมตัวเลขที่ถูกถอดเสียงแยกหลักหลัง "คำร้อง" เช่น "เลขที่คำร้อง 1 6 0" หรือ "คำร้อง 1 6 5 / 2 5 6 9"
    txt = txt.replace(
      /((?:เลขที่คำร้อง|เลขคำร้อง|ใบคำร้อง|เอกสารคำร้อง|คำร้อง)(?:\s*(?:เลขที่|หมายเลข|เบอร์|ที่|คือ|เป็น|แก้เป็น|เปลี่ยนเป็น|=|:|#))*)\s+((?:\d\s+){1,6}\d(?:\s*\/\s*(?:\d\s*){2,4})?)(?=\s|$)/gi,
      function (_m, p1, digitsPart) {
        return p1 + ' ' + digitsPart.replace(/\s+/g, '');
      }
    );

    // รวมตัวเลขรหัส PEA ที่ถูกถอดเสียงแยกหลัก เช่น "PEA 6 0 - 0 3 5 3 3 1"
    txt = txt.replace(
      /((?:รหัส\s*PEA|หมายเลข\s*PEA|รหัสหม้อแปลง|\bPEA)\s*(?:คือ|เป็น|แก้เป็น|เปลี่ยนเป็น|=|:|#)?\s*)(\d)\s*(\d)\s*-\s*((?:\d\s*){4,7})(?=\s|$)/gi,
      function (_m, p1, d1, d2, rest) {
        return p1 + d1 + d2 + '-' + rest.replace(/\s+/g, '');
      }
    );

    txt = txt
      .replace(/เฟส\s*เอ(?![ก-ฮ])/gi, 'เฟส A')
      .replace(/เฟส\s*บี(?![ก-ฮ])/gi, 'เฟส B')
      .replace(/เฟส\s*ซี(?![ก-ฮ])/gi, 'เฟส C')
      .replace(/เฟส([ABCabc])(?![A-Za-z])/g, function (_m, ph) {
        return 'เฟส ' + ph.toUpperCase();
      });

    return txt.replace(/[ \t]+/g, ' ').trim();
  }

  function ensureCircuitPatchSlot(patch, c) {
    if (!patch.circuits) patch.circuits = {};
    if (!patch.circuits[c]) patch.circuits[c] = {};
    return patch.circuits[c];
  }

  function parseNonNegNumber(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const v = parseFloat(String(raw).replace(/,/g, '').trim());
    if (!isFinite(v) || v < 0) return null;
    return Number(v.toFixed(2));
  }

  function normalizeOverrideValue(raw) {
    const s = String(raw ?? '').trim().toLowerCase();
    if (!s) return null;
    if (s === 'auto' || /อัตโนมัติ/.test(s)) return 'auto';
    if (s === 'ไม่ได้' || /ไม่ได้|งดติดตั้ง|ไม่ผ่าน|ไม่อนุมัติ/.test(s)) return 'ไม่ได้';
    if (s === 'ได้' || /ได้|อนุมัติ|ผ่าน/.test(s)) return 'ได้';
    return null;
  }

  function normalizeStreetPhaseValue(raw) {
    const s = String(raw ?? '').trim().toUpperCase();
    if (!s) return null;
    if (/ไม่มี|NONE|OFF|CLEAR|ยกเลิก/.test(s)) return 'ไม่มี';
    const phMatch = s.match(/\b([ABC])\b/) || s.match(/([ABC])$/);
    if (phMatch) return phMatch[1];
    return null;
  }

  /**
   * แปลงคำสั่งภาษาไทย (พูดหรือพิมพ์) เป็น Patch เฉพาะจุดที่จะกรอก/เพิ่มวงจร/แก้ไข/ล้างค่า
   * โดยไม่แตะต้องช่องอื่นที่ผู้ใช้ไม่ได้สั่ง
   */
  function parseTxLoadThaiCommandToPatch(rawCommandText, currentState) {
    const cur = currentState && typeof currentState === 'object' ? currentState : {};
    const curSysType = ['3P', '1P3W', '1P2W'].includes(cur.sysType) ? cur.sysType : '3P';
    const txt = preprocessSpokenThaiElectricalText(rawCommandText);
    const patch = {};
    if (!txt) return patch;

    if (/(?:ล้างฟอร์มทั้งหมด|รีเซ็ตฟอร์มทั้งหมด|เริ่มใบใหม่ทั้งหมด|ล้างข้อมูลทั้งใบ)/i.test(txt)) {
      patch.resetAll = true;
      return patch;
    }

    // 1. คำสั่งเพิ่ม/ลด/กำหนดจำนวนวงจร (2 - 8 วงจร)
    const setCountMatch = txt.match(
      /(?:ใช้|มีทั้งหมด|ปรับเป็น|เพิ่มเป็น|ขยายเป็น|ตั้งเป็น|เปิดใช้|แสดง)\s*([2-8])\s*วงจร/i
    );
    if (setCountMatch) {
      patch.circuitCount = clampCircuitCount(setCountMatch[1]);
    }

    const openRangeMatch = txt.match(/เปิดวงจร(?:ที่)?\s*([2-8])(?:\s*(?:[-ถึงและ]|ถึงวงจร)\s*([2-8]))?/i);
    if (openRangeMatch) {
      const n1 = parseInt(openRangeMatch[1], 10) || 2;
      const n2 = parseInt(openRangeMatch[2] || openRangeMatch[1], 10) || n1;
      patch.minCircuitCount = Math.max(patch.minCircuitCount || 0, Math.min(MAX_TX_CIRCUITS, Math.max(n1, n2)));
    }

    const addNamedCktMatch = txt.match(/เพิ่มวงจร(?:ที่)?\s*([3-8])\b/i);
    if (addNamedCktMatch) {
      const targetC = parseInt(addNamedCktMatch[1], 10);
      patch.minCircuitCount = Math.max(patch.minCircuitCount || 0, clampCircuitCount(targetC));
    }

    const addDeltaMatch = txt.match(/เพิ่ม(?:อีก)?\s*([1-6])\s*วงจร/i);
    if (addDeltaMatch) {
      patch.addCircuitsDelta = parseInt(addDeltaMatch[1], 10) || 1;
    } else if (/เพิ่มวงจร(?!\s*(?:ที่)?\s*[1-8])/i.test(txt) && !setCountMatch) {
      patch.addCircuitsDelta = 1;
    }

    const removeDeltaMatch = txt.match(/(?:ลดวงจร|ลดลง)\s*(?:ลง\s*)?([1-6])?\s*(?:วงจร)?/i);
    if (removeDeltaMatch && /(?:ลดวงจร|ลดลง\s*\d+\s*วงจร)/i.test(removeDeltaMatch[0])) {
      patch.addCircuitsDelta = -(parseInt(removeDeltaMatch[1] || '1', 10) || 1);
    }

    // ลบ/ซ่อนวงจรที่ N หรือ ล้างค่าวงจรที่ N
    const removeSpecificCktRe = /(?:ลบวงจร|ตัดวงจร|ปิดวงจร|ซ่อนวงจร)(?:ที่)?\s*([3-8])\b/gi;
    let remMatch;
    while ((remMatch = removeSpecificCktRe.exec(txt)) !== null) {
      const cNum = parseInt(remMatch[1], 10);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot.clearAll = true;
      patch.removeCircuitAt = cNum;
    }

    if (/ซ่อนวงจร\s*3\s*-\s*4|ปิดวงจร\s*3\s*-\s*4/i.test(txt)) {
      ensureCircuitPatchSlot(patch, 3).clearAll = true;
      ensureCircuitPatchSlot(patch, 4).clearAll = true;
      patch.circuitCount = 2;
    }

    const clearCktRe = /(?:ล้างค่า|ล้างข้อมูล|เคลียร์ค่า|เคลียร์ข้อมูล|ลบค่า)(?:ของ)?\s*วงจร(?:ที่)?\s*([1-8])\b(?!\s*เฟส)/gi;
    let clrMatch;
    while ((clrMatch = clearCktRe.exec(txt)) !== null) {
      const cNum = parseInt(clrMatch[1], 10);
      ensureCircuitPatchSlot(patch, cNum).clearAll = true;
    }

    // 2. ข้อมูลหัวใบวัดโหลด (คำร้อง, วันที่, สาขา, รหัส PEA, ขนาด kVA, ระบบเฟส, พิกัด F/L, สถานที่)
    if (/(?:ล้าง|ลบ|เคลียร์)(?:ช่อง)?(?:เลขที่คำร้อง|เลขคำร้อง|ใบคำร้อง|เอกสารคำร้อง|คำร้อง)/i.test(txt)) {
      patch.reqNo = null;
    } else {
      const reqMatch = txt.match(
        /(?:แก้(?:ไข)?|เปลี่ยน|ปรับ|ใส่|กรอก|ระบุ|ตั้ง)?\s*(?:เลขที่คำร้อง|เลขคำร้อง|ใบคำร้อง|เอกสารคำร้อง|คำร้อง)\s*(?:เลขที่|หมายเลข|เบอร์|ที่)?\s*(?:ไม่ตรง\s*)?(?:นะครับ|นะคะ|ครับ|ค่ะ|นะ|ให้หน่อย|ด้วย|ให้เป็น|แก้เป็น|เปลี่ยนเป็น|ปรับเป็น|เป็น|คือ|เท่ากับ|=|:|#|\s)*#?(?!PEA\b|รหัส|วันที่|ขนาด|วงจร)((?:[0-9A-Za-zก-ฮ][0-9A-Za-zก-ฮ._/-]{0,11})?\d[0-9A-Za-z/_.-]{0,20})/i
      );
      if (reqMatch) {
        patch.reqNo = reqMatch[1].trim().replace(/[.,;]+$/, '');
      }
    }

    const dateMatch = txt.match(
      /(?:วันที่วัดโหลด|วันที่ตรวจวัด|แก้วันที่(?:วัดโหลด)?|เปลี่ยนวันที่(?:วัดโหลด)?|วันที่วัด|วันที่)\s*(?:ไม่ตรง\s*)?(?:นะครับ|นะคะ|ครับ|ค่ะ|แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:)?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|ม\.ค\.?|ก\.พ\.?|มี\.ค\.?|เม\.ย\.?|พ\.ค\.?|มิ\.ย\.?|ก\.ค\.?|ส\.ค\.?|ก\.ย\.?|ต\.ค\.?|พ\.ย\.?|ธ\.ค\.?)(?:\s*\d{2,4})?|วันนี้|เมื่อวาน(?:นี้)?|พรุ่งนี้)/i
    );
    if (dateMatch) {
      patch.measureDate = normalizeThaiMeasureDate(dateMatch[1]);
    }

    if (/(?:ล้าง|ลบ|เคลียร์)(?:ช่อง)?(?:การไฟฟ้าสาขา|ชื่อการไฟฟ้า|ออกหัวรายงาน|หัวรายงานสาขา)/i.test(txt)) {
      patch.officeName = null;
    } else {
      const officeMatch = txt.match(
        /(?:การไฟฟ้าสาขา(?:\s*\(ออกหัวรายงาน\))?|ชื่อการไฟฟ้า|ออกหัวรายงาน|หัวรายงานสาขา)\s*(?:ไม่ตรง\s*)?(?:แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:)?\s*((?:กฟ[ก-ฮ]{1,3}\.?|การไฟฟ้า)?\s*[ก-ฮะ-์A-Za-z0-9.]{2,40})/i
      );
      if (officeMatch && officeMatch[1]) {
        const cleanOffice = officeMatch[1]
          .replace(/\s+(?:รหัส|PEA|หม้อแปลง|ขนาด|คำร้อง|เลขที่คำร้อง|วันที่|สถานที่|วงจร).*$/i, '')
          .trim();
        if (cleanOffice) patch.officeName = cleanOffice;
      }
    }

    if (/(?:ล้าง|ลบ|เคลียร์)รหัส\s*(?:PEA|หม้อแปลง)/i.test(txt)) {
      patch.peaNo = null;
    } else {
      const peaExplicit = txt.match(
        /(?:รหัส\s*PEA(?:\s*หม้อแปลง)?|หมายเลข\s*PEA|หม้อแปลง\s*(?:รหัส\s*)?PEA|รหัสหม้อแปลง|แก้\s*PEA|เปลี่ยน\s*PEA|\bPEA)\s*(?:ไม่ตรง\s*)?(?:นะครับ|นะคะ|ครับ|ค่ะ|แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:|#)?\s*(\d{2}\s*-\s*\d{4,7}|\d{2}\s+\d{5,7}|TR-\d{3,8})/i
      );
      const peaStandalone = !peaExplicit ? txt.match(/\b(\d{2}-\d{5,7})\b/) : null;
      if (peaExplicit) {
        patch.peaNo = normalizePeaNoPure(peaExplicit[1]);
      } else if (peaStandalone) {
        patch.peaNo = normalizePeaNoPure(peaStandalone[1]);
      }
    }

    // ระบบเฟส + ขนาด kVA
    let detectedSys = '';
    if (/1\s*เฟส\s*2\s*สาย|1P2W/i.test(txt)) {
      detectedSys = '1P2W';
    } else if (/1\s*เฟส(?:\s*3\s*สาย)?|เฟสเดียว|1P3W/i.test(txt)) {
      detectedSys = '1P3W';
    } else if (/(?:ระบบ\s*|เปลี่ยนเป็น\s*|แก้เป็น\s*)3\s*เฟส|\b3P\b/i.test(txt)) {
      detectedSys = '3P';
    }

    const kvaExplicit =
      txt.match(
        /(?:ขนาดหม้อแปลง|หม้อแปลงขนาด|เปลี่ยนขนาด(?:หม้อแปลง)?|แก้ขนาด(?:หม้อแปลง)?|ขนาด)\s*(?:ไม่ตรง\s*)?(?:แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:)?\s*(\d{2,4}(?:,\d{3})?)\s*(?:k\s*v\s*a|เควีเอ)?/i
      ) || txt.match(/\b(\d{2,4}(?:,\d{3})?)\s*(?:k\s*v\s*a\b|เควีเอ(?=\s|$|[),./-]))/i);

    if (kvaExplicit) {
      const kVal = parseInt(String(kvaExplicit[1]).replace(/,/g, ''), 10);
      if (kVal >= 10 && kVal <= 5000) {
        patch.kva = kVal;
      }
    }
    if (detectedSys) {
      patch.sysType = detectedSys;
    } else if (patch.kva && patch.kva > 50 && curSysType !== '3P') {
      patch.sysType = '3P';
    }

    const flMatch = txt.match(
      /(?:พิกัด\s*F\/L(?:\s*100\s*%?)?|ค่า\s*F\/L|แก้\s*F\/L|F\/L\s*100\s*%?)\s*(?:ไม่ตรง\s*)?(?:แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:A|แอมป์)?/i
    );
    if (flMatch) {
      const flVal = parseNonNegNumber(flMatch[1]);
      if (flVal && flVal > 0) patch.flAmp = flVal;
    }

    // สถานที่ติดตั้ง
    if (/(?:ล้าง|ลบ)(?:ช่อง)?(?:สถานที่|บริเวณติดตั้ง)/i.test(txt)) {
      patch.locationNote = null;
    } else {
      const locMatch = txt.match(
        /(?:สถานที่ติดตั้ง(?:หม้อแปลง)?|บริเวณติดตั้ง(?:หม้อแปลง)?|แก้สถานที่|เปลี่ยนสถานที่|สถานที่|บริเวณ)(?:\s+ไม่ตรง)?(?:\s*(?:แก้เป็น|เปลี่ยนเป็น|เป็น|คือ|=|:)\s*|\s+)(.+?)(?=\s+(?:เพิ่มวงจร|เปิดวงจร|ลดวงจร|วงจร(?:ที่)?\s*\d|วัดกระแส|วัดแรงดัน|แรงดัน|กระแสวงจร|ไฟทาง|ไฟสาธารณะ|หมายเหตุ|ผู้วัดโหลด|ผู้ดำเนินการ|ผู้ตรวจวัด|ผลติดตั้ง|$)|$)/i
      ) || txt.match(
        /(?:ตั้งอยู่ที่|อยู่บริเวณ|จุดติดตั้งที่)\s+(.+?)(?=\s+(?:เพิ่มวงจร|เปิดวงจร|วงจร(?:ที่)?\s*\d|วัดกระแส|วัดแรงดัน|แรงดัน|กระแส|ไฟทาง|ไฟสาธารณะ|หมายเหตุ|ผู้วัดโหลด|ผู้ดำเนินการ|ผู้ตรวจวัด|ผลติดตั้ง|$)|$)/i
      ) || txt.match(
        /((?:หน้าหมู่บ้าน|หมู่บ้าน|ปากซอย|ซอย|หน้าวัด|หน้าตลาด|หน้าโรงงาน)[^\s,;]+(?:\s+(?:ซอย|หมู่(?:\s*ที่)?)\s*[^\s,;]+)?)/i
      );
      if (locMatch && locMatch[1]) {
        const cleanLoc = locMatch[1].trim().replace(/[,;]+$/, '').trim();
        if (cleanLoc) patch.locationNote = cleanLoc;
      }
    }

    const effSysType = patch.sysType || curSysType;

    // 3. การล้างค่ารายช่องของวงจร (เช่น "ล้างกระแสวงจร 2 เฟส B", "ลบแรงดันต้นทางวงจร 1 เฟส C")
    const clearCellRe =
      /(?:ล้าง|ลบ|เคลียร์)(?:ค่า)?\s*(กระแส|แอมป์|แรงดันต้นทาง|แรงดันต้นสาย|แรงดัน|โวลต์)\s*วงจร(?:ที่)?\s*([1-8])\s*เฟส\s*([ABC])/gi;
    let ccMatch;
    while ((ccMatch = clearCellRe.exec(txt)) !== null) {
      const isVolt = /แรงดัน|โวลต์/i.test(ccMatch[1]);
      const cNum = parseInt(ccMatch[2], 10);
      const ph = ccMatch[3].toUpperCase();
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot[(isVolt ? 'v' : 'i') + ph] = null;
    }

    // 4. ชุดค่า 3 เฟสรวดเดียวต่อวงจร (เช่น "วงจร 1 กระแส 45 50 48 แรงดันต้นทาง 238 237 239")
    const tripleCurrentRe =
      /วงจร(?:ที่)?\s*([1-8])\s*(?:วัด)?(?:กระแส|โหลด|แอมป์)?\s*(?:เป็น|คือ|แก้เป็น|เปลี่ยนเป็น|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d+(?:\.\d+)?)(?:\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d+(?:\.\d+)?))?(?:\s*(?:A|แอมป์))?(?!\s*(?:V|โวลต์))/gi;
    let tcMatch;
    while ((tcMatch = tripleCurrentRe.exec(txt)) !== null) {
      const prefixSlice = txt.slice(Math.max(0, tcMatch.index - 18), tcMatch.index);
      if (/แรงดัน(?:ต้นทาง|ต้นสาย)?\s*$/i.test(prefixSlice)) continue;
      const cNum = parseInt(tcMatch[1], 10);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot.iA = parseNonNegNumber(tcMatch[2]);
      if (effSysType !== '1P2W' && tcMatch[3] !== undefined) {
        slot.iB = parseNonNegNumber(tcMatch[3]);
      }
      if (effSysType === '3P' && tcMatch[4] !== undefined) {
        slot.iC = parseNonNegNumber(tcMatch[4]);
      }
    }

    // แรงดันต้นทาง 3 เฟสระบุตามหลังวงจร เช่น "วงจร 1 ... แรงดันต้นทาง 238 237 239" หรือ "แรงดันต้นทางวงจร 2 237 236 238"
    const matchedVoltSpans = [];
    const voltAfterCktRe =
      /วงจร(?:ที่)?\s*([1-8])(?:(?!วงจร(?:ที่)?\s*[1-8]|แรงดัน(?:ต้น)?ปลายสาย).){0,55}?(?:แรงดันต้นทาง|แรงดันต้นสาย|โวลต์ต้นทาง|แรงดัน(?!ปลายสาย))\s*(?:เป็น|คือ|แก้เป็น|เปลี่ยนเป็น|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d{2,3}(?:\.\d+)?)(?:\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d{2,3}(?:\.\d+)?))?(?:\s*(?:V|โวลต์))?/gi;
    let vacMatch;
    while ((vacMatch = voltAfterCktRe.exec(txt)) !== null) {
      matchedVoltSpans.push([vacMatch.index, vacMatch.index + vacMatch[0].length]);
      const cNum = parseInt(vacMatch[1], 10);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot.vA = parseNonNegNumber(vacMatch[2]);
      if (effSysType !== '1P2W' && vacMatch[3] !== undefined) slot.vB = parseNonNegNumber(vacMatch[3]);
      if (effSysType === '3P' && vacMatch[4] !== undefined) slot.vC = parseNonNegNumber(vacMatch[4]);
    }

    const voltBeforeCktRe =
      /(?:วัด)?(?:แรงดันต้นทาง|แรงดันต้นสาย)\s*วงจร(?:ที่)?\s*([1-8])\s*(?:เป็น|คือ|แก้เป็น|เปลี่ยนเป็น|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d{2,3}(?:\.\d+)?)(?:\s*(?:[,/]|(?:\s+(?:และ\s*)?))\s*(\d{2,3}(?:\.\d+)?))?(?:\s*(?:V|โวลต์))?/gi;
    let vbcMatch;
    while ((vbcMatch = voltBeforeCktRe.exec(txt)) !== null) {
      matchedVoltSpans.push([vbcMatch.index, vbcMatch.index + vbcMatch[0].length]);
      const cNum = parseInt(vbcMatch[1], 10);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot.vA = parseNonNegNumber(vbcMatch[2]);
      if (effSysType !== '1P2W' && vbcMatch[3] !== undefined) slot.vB = parseNonNegNumber(vbcMatch[3]);
      if (effSysType === '3P' && vbcMatch[4] !== undefined) slot.vC = parseNonNegNumber(vbcMatch[4]);
    }

    // แรงดันต้นทางไม่ระบุเลขวงจร (และไม่อยู่ในช่วงข้อความของวงจร 2-8 ที่จับไปแล้ว) -> ใส่วงจรที่ 1
    const voltDefaultC1Re =
      /(?:วัด)?(?:แรงดันต้นทาง|แรงดันต้นสาย)(?!\s*วงจร)\s*(?:เป็น|คือ|แก้เป็น|เปลี่ยนเป็น|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:[,/]|\s+)\s*(\d{2,3}(?:\.\d+)?)(?:\s*(?:[,/]|\s+)\s*(\d{2,3}(?:\.\d+)?))?(?:\s*(?:V|โวลต์))?/gi;
    let vdcMatch;
    while ((vdcMatch = voltDefaultC1Re.exec(txt)) !== null) {
      const mStart = vdcMatch.index;
      const mEnd = mStart + vdcMatch[0].length;
      const overlapsExplicitCkt = matchedVoltSpans.some(([s, e]) => mStart < e && mEnd > s);
      if (overlapsExplicitCkt) continue;
      const slot = ensureCircuitPatchSlot(patch, 1);
      if (slot.vA === undefined) slot.vA = parseNonNegNumber(vdcMatch[1]);
      if (effSysType !== '1P2W' && vdcMatch[2] !== undefined && slot.vB === undefined) {
        slot.vB = parseNonNegNumber(vdcMatch[2]);
      }
      if (effSysType === '3P' && vdcMatch[3] !== undefined && slot.vC === undefined) {
        slot.vC = parseNonNegNumber(vdcMatch[3]);
      }
      break;
    }

    // กรณีหม้อแปลง 1 เฟส 2 สาย พูดค่าเดียว เช่น "วงจร 1 กระแส 48"
    if (effSysType === '1P2W') {
      const single1PRe = /วงจร(?:ที่)?\s*([1-8])\s*(กระแส|แอมป์|แรงดันต้นทาง|แรงดันต้นสาย)\s*(?:เป็น|คือ|แก้เป็น|=|:)?\s*(\d+(?:\.\d+)?)/gi;
      let s1Match;
      while ((s1Match = single1PRe.exec(txt)) !== null) {
        const cNum = parseInt(s1Match[1], 10);
        const isV = /แรงดัน/i.test(s1Match[2]);
        const slot = ensureCircuitPatchSlot(patch, cNum);
        slot[isV ? 'vA' : 'iA'] = parseNonNegNumber(s1Match[3]);
      }
    }

    // 5. การแก้ไขเจาะจงรายช่อง/รายเฟสของแต่ละวงจร (เช่น "แก้วงจร 2 เฟส B เป็น 64.5", "แรงดันต้นทางวงจร 3 เฟส C แก้เป็น 234")
    const singleCellPatternA =
      /(?:แก้(?:ไข)?|เปลี่ยน|ปรับ)?\s*(?:ค่า)?(กระแส|แอมป์|แรงดันต้นทาง|แรงดันต้นสาย|แรงดัน(?!ปลายสาย)|โวลต์)?\s*วงจร(?:ที่)?\s*([1-8])\s*(?:(กระแส|แอมป์|แรงดันต้นทาง|แรงดันต้นสาย|แรงดัน(?!ปลายสาย)|โวลต์)\s*)?เฟส\s*([ABC])\s*(?:ไม่ตรง[^0-9]{0,20}?)?(?:แก้เป็น|เปลี่ยนเป็น|ปรับเป็น|เป็น|คือ|เท่ากับ|=|:)\s*(\d+(?:\.\d+)?)\s*(A|แอมป์|V|โวลต์)?/gi;
    let scMatch;
    while ((scMatch = singleCellPatternA.exec(txt)) !== null) {
      const kw1 = scMatch[1] || '';
      const cNum = parseInt(scMatch[2], 10);
      const kw2 = scMatch[3] || '';
      const ph = scMatch[4].toUpperCase();
      const val = parseNonNegNumber(scMatch[5]);
      const unit = scMatch[6] || '';
      if (val === null) continue;
      const isVolt = /แรงดัน|โวลต์/i.test(kw1) || /แรงดัน|โวลต์/i.test(kw2) || /^(?:v|โวลต์)$/i.test(unit);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      slot[(isVolt ? 'v' : 'i') + ph] = val;
    }

    // รองรับรูปแบบไม่มีคำว่า "เป็น" เช่น "กระแสวงจร 2 เฟส B 64.5" หรือ "วงจร 3 เฟส A 28 แอมป์"
    const singleCellPatternB =
      /(?:(กระแส|แรงดันต้นทาง|แรงดันต้นสาย)\s*)?วงจร(?:ที่)?\s*([1-8])\s*เฟส\s*([ABC])\s*(\d+(?:\.\d+)?)\s*(A|แอมป์|V|โวลต์)?/gi;
    let scMatchB;
    while ((scMatchB = singleCellPatternB.exec(txt)) !== null) {
      const kw = scMatchB[1] || '';
      const cNum = parseInt(scMatchB[2], 10);
      const ph = scMatchB[3].toUpperCase();
      const val = parseNonNegNumber(scMatchB[4]);
      const unit = scMatchB[5] || '';
      if (val === null) continue;
      const isVolt = /แรงดัน/i.test(kw) || /^(?:v|โวลต์)$/i.test(unit);
      const slot = ensureCircuitPatchSlot(patch, cNum);
      const key = (isVolt ? 'v' : 'i') + ph;
      if (slot[key] === undefined) slot[key] = val;
    }

    // รองรับการสั่งหลายเฟสต่อเนื่องในวงจรเดียว เช่น "วงจร 1 เฟส A 40 เฟส B 45 เฟส C 42"
    const multiPhaseSameCktRe =
      /(?:(กระแส|แรงดันต้นทาง|แรงดันต้นสาย)\s*)?วงจร(?:ที่)?\s*([1-8])\s+((?:เฟส\s*[ABC]\s*(?:เป็น|แก้เป็น|=|:)?\s*\d+(?:\.\d+)?\s*(?:A|แอมป์|V|โวลต์)?[\s,]*){2,3})/gi;
    let mpMatch;
    while ((mpMatch = multiPhaseSameCktRe.exec(txt)) !== null) {
      const isVHead = /แรงดัน/i.test(mpMatch[1] || '');
      const cNum = parseInt(mpMatch[2], 10);
      const body = mpMatch[3];
      const slot = ensureCircuitPatchSlot(patch, cNum);
      const pairRe = /เฟส\s*([ABC])\s*(?:เป็น|แก้เป็น|=|:)?\s*(\d+(?:\.\d+)?)\s*(A|แอมป์|V|โวลต์)?/gi;
      let pm;
      while ((pm = pairRe.exec(body)) !== null) {
        const ph = pm[1].toUpperCase();
        const val = parseNonNegNumber(pm[2]);
        const isV = isVHead || /^(?:v|โวลต์)$/i.test(pm[3] || '');
        if (val !== null) slot[(isV ? 'v' : 'i') + ph] = val;
      }
    }

    // 6. แรงดันปลายสาย จุดขอมิเตอร์ (V)
    if (/(?:ล้าง|ลบ|เคลียร์)(?:ค่า)?แรงดัน(?:ต้น)?ปลายสาย(?!\s*เฟส)/i.test(txt)) {
      patch.vEnd = { A: null, B: null, C: null };
    }
    const clearEndPhaseRe = /(?:ล้าง|ลบ|เคลียร์)(?:ค่า)?แรงดัน(?:ต้น)?ปลายสาย\s*เฟส\s*([ABC])/gi;
    let cepMatch;
    while ((cepMatch = clearEndPhaseRe.exec(txt)) !== null) {
      if (!patch.vEnd) patch.vEnd = {};
      patch.vEnd[cepMatch[1].toUpperCase()] = null;
    }

    const vEndTripleMatch = txt.match(
      /(?:วัด)?(?:แรงดัน(?:ต้น)?ปลายสาย(?:\s*จุดขอมิเตอร์)?|แรงดันจุดขอมิเตอร์)(?!\s*เฟส\s*[ABC]\s*(?:ไม่ตรง|แก้|เปลี่ยน|ปรับ|เป็น|คือ|=|:|\d+\s*(?:V|โวลต์)?(?:\s|$)))\s*(?:เป็น|คือ|แก้เป็น|เปลี่ยนเป็น|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:[,/]|\s+)\s*(\d{2,3}(?:\.\d+)?)(?:\s*(?:[,/]|\s+)\s*(\d{2,3}(?:\.\d+)?))?(?:\s*(?:V|โวลต์))?/i
    );
    if (vEndTripleMatch) {
      if (!patch.vEnd) patch.vEnd = {};
      patch.vEnd.A = parseNonNegNumber(vEndTripleMatch[1]);
      if (effSysType !== '1P2W' && vEndTripleMatch[2] !== undefined) {
        patch.vEnd.B = parseNonNegNumber(vEndTripleMatch[2]);
      }
      if (effSysType === '3P' && vEndTripleMatch[3] !== undefined) {
        patch.vEnd.C = parseNonNegNumber(vEndTripleMatch[3]);
      }
    }

    const vEndSingleRe =
      /(?:(?:แรงดัน(?:ต้น)?ปลายสาย(?:\s*จุดขอมิเตอร์)?|แรงดันจุดขอมิเตอร์|ปลายสาย)\s*เฟส\s*([ABC])|เฟส\s*([ABC])\s*(?:แรงดัน(?:ต้น)?ปลายสาย|แรงดันจุดขอมิเตอร์))\s*(?:ไม่ตรง[^0-9]{0,20}?)?(?:แก้เป็น|เปลี่ยนเป็น|ปรับเป็น|เป็น|คือ|เท่ากับ|=|:)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:V|โวลต์)?/gi;
    let vesMatch;
    while ((vesMatch = vEndSingleRe.exec(txt)) !== null) {
      const ph = (vesMatch[1] || vesMatch[2] || '').toUpperCase();
      const val = parseNonNegNumber(vesMatch[3]);
      if (ph && val !== null) {
        if (!patch.vEnd) patch.vEnd = {};
        patch.vEnd[ph] = val;
      }
    }

    // 7. ไฟทางพ่วงวงจร
    if (/(?:ไม่มีไฟทาง|ไม่มีไฟสาธารณะ|ยกเลิกไฟทาง|ตัดไฟทางออก|ล้างไฟทาง)/i.test(txt)) {
      patch.streetPhase = 'ไม่มี';
      patch.streetAmp = 0;
    } else {
      const stComboMatch = txt.match(
        /ไฟ(?:ทาง|สาธารณะ)(?:พ่วง(?:วงจร|เข้า)?)?\s*(?:แก้เป็น|เปลี่ยนเป็น|เป็น)?\s*เฟส\s*([ABC])\s*(?:กระแส(?:ไฟทาง)?\s*)?(?:เป็น|แก้เป็น|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:A|แอมป์)?/i
      );
      const stComboAmpFirstMatch = !stComboMatch
        ? txt.match(
            /ไฟ(?:ทาง|สาธารณะ)(?:พ่วง(?:วงจร|เข้า)?)?\s*(?:กระแส\s*)?(?:เป็น|แก้เป็น|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:A|แอมป์)?\s*(?:พ่วง(?:เข้า)?)?\s*เฟส\s*([ABC])/i
          )
        : null;
      if (stComboMatch) {
        patch.streetPhase = stComboMatch[1].toUpperCase();
        patch.streetAmp = parseNonNegNumber(stComboMatch[2]) ?? 0;
      } else if (stComboAmpFirstMatch) {
        patch.streetPhase = stComboAmpFirstMatch[2].toUpperCase();
        patch.streetAmp = parseNonNegNumber(stComboAmpFirstMatch[1]) ?? 0;
      } else {
        const stPhaseOnly = txt.match(
          /ไฟ(?:ทาง|สาธารณะ)(?:พ่วง(?:วงจร|เข้า)?)?(?:\s*ไม่ตรง)?\s*(?:แก้เป็น|เปลี่ยนเป็น|ย้ายไป|พ่วงเข้า|เป็น|เฟส)?\s*เฟส\s*([ABC])/i
        );
        if (stPhaseOnly) {
          patch.streetPhase = stPhaseOnly[1].toUpperCase();
        }
        const stAmpOnly = txt.match(
          /(?:แก้(?:ไข)?|เปลี่ยน|ปรับ)?\s*(?:กระแส\s*)?ไฟ(?:ทาง|สาธารณะ)(?:พ่วง(?:วงจร|เข้า)?)?\s*(?:ไม่ตรง\s*)?(?:กระแส\s*)?(?:แก้เป็น|เปลี่ยนเป็น|ปรับเป็น|เป็น|คือ|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:A|แอมป์)?/i
        );
        if (stAmpOnly) {
          patch.streetAmp = parseNonNegNumber(stAmpOnly[1]) ?? 0;
          if (!patch.streetPhase && (!cur.streetPhase || cur.streetPhase === 'ไม่มี') && patch.streetAmp > 0) {
            patch.streetPhase = 'A';
          }
        }
      }
    }

    // 8. ผลติดตั้งมิเตอร์ (Override A / B / C)
    const ovAllMatch = txt.match(
      /(?:ผลติดตั้ง|ผลการติดตั้ง|สรุปติดมิเตอร์|อนุมัติติดมิเตอร์)\s*(?:ทุกเฟส|ทั้งหมด)\s*(?:ให้เป็น|แก้เป็น|เปลี่ยนเป็น|เป็น|=|:)?\s*(อัตโนมัติ|auto|ไม่ได้|งดติดตั้ง|ไม่ผ่าน|ได้|อนุมัติ|ผ่าน)/i
    );
    if (ovAllMatch) {
      const ovVal = normalizeOverrideValue(ovAllMatch[1]);
      if (ovVal) patch.overrides = { A: ovVal, B: ovVal, C: ovVal };
    }
    const ovSingleRe =
      /(?:ผลติดตั้ง|ผลการติดตั้ง|ติดมิเตอร์|อนุมัติติดมิเตอร์)\s*เฟส\s*([ABC])\s*(?:ไม่ตรง\s*)?(?:ให้เป็น|แก้เป็น|เปลี่ยนเป็น|เป็น|=|:)?\s*(อัตโนมัติ|auto|ไม่ได้|งดติดตั้ง|ไม่ผ่าน|ได้|อนุมัติ|ผ่าน)/gi;
    let ovsMatch;
    while ((ovsMatch = ovSingleRe.exec(txt)) !== null) {
      const ph = ovsMatch[1].toUpperCase();
      const ovVal = normalizeOverrideValue(ovsMatch[2]);
      if (ovVal) {
        if (!patch.overrides) patch.overrides = {};
        patch.overrides[ph] = ovVal;
      }
    }

    // 9. หมายเหตุ & ผู้ดำเนินการวัดโหลด
    if (/(?:ล้าง|ลบ|เคลียร์|ไม่มี)หมายเหตุ/i.test(txt)) {
      patch.remark = null;
    } else {
      const remTxtMatch = txt.match(
        /(?:แก้หมายเหตุ|เปลี่ยนหมายเหตุ|เพิ่มหมายเหตุ|หมายเหตุ)(?:\s+ไม่ตรง)?(?:\s*(?:แก้เป็น|เปลี่ยนเป็น|ว่า|เป็น|คือ|=|:)\s*|\s+)(.+?)(?=\s+(?:ผู้ดำเนินการวัดโหลด|ผู้ดำเนินการ|ผู้วัดโหลด|ผู้ตรวจวัด|ผู้ตรวจสอบ|ผู้บันทึก|ช่างผู้วัด|ลงชื่อ|$)|$)/i
      );
      if (remTxtMatch && remTxtMatch[1]) {
        patch.remark = remTxtMatch[1].trim().replace(/[,;]+$/, '').trim();
      }
    }

    if (/(?:ล้าง|ลบ|เคลียร์)(?:ชื่อ)?(?:ผู้ดำเนินการวัดโหลด|ผู้ดำเนินการ|ผู้วัดโหลด|ผู้ตรวจวัด|ผู้ตรวจสอบ|ผู้บันทึก)/i.test(txt)) {
      patch.inspector = null;
    } else {
      const inspMatch = txt.match(
        /(?:ผู้ดำเนินการวัดโหลด|ผู้ดำเนินการ|ผู้วัดโหลด|ผู้ตรวจวัด(?:โหลด)?|ผู้ตรวจสอบ|ผู้บันทึก|ช่างผู้วัด(?:โหลด)?|แก้ชื่อผู้วัดโหลด|เปลี่ยนผู้วัดโหลด|ลงชื่อผู้วัดโหลด)\s*(?:ไม่ตรง\s*)?(?:แก้เป็น|เปลี่ยนเป็น|ชื่อ|เป็น|คือ|=|:)?\s*((?:นาย|นางสาว|นาง|น\.ส\.|ว่าที่\s*ร\.ต\.|จ\.ส\.อ\.|ส\.อ\.|ชผ\.|หผ\.|วก\.|พชง\.|ช่าง)?\s*[ก-ฮะ-์A-Za-z.]{2,40}(?:\s+[ก-ฮะ-์A-Za-z.()0-9_-]{2,40}){0,2})/i
      );
      if (inspMatch && inspMatch[1]) {
        patch.inspector = inspMatch[1].trim();
      }
    }

    return patch;
  }

  /**
   * แปลงผลลัพธ์ JSON จาก Gemini API (fieldUpdates + circuitUpdates) ให้เป็น Patch มาตรฐานเดียวกัน
   */
  function convertAiStructuredResponseToPatch(aiParsed) {
    const patch = {};
    if (!aiParsed || typeof aiParsed !== 'object') return patch;

    if (aiParsed.resetForm === true) {
      patch.resetAll = true;
      return patch;
    }

    const targetCkt = parseInt(aiParsed.targetCircuitCount, 10);
    if (!isNaN(targetCkt) && targetCkt >= MIN_TX_CIRCUITS && targetCkt <= MAX_TX_CIRCUITS) {
      patch.circuitCount = targetCkt;
    }
    const deltaCkt = parseInt(aiParsed.addCircuitDelta, 10);
    if (!isNaN(deltaCkt) && deltaCkt !== 0) {
      patch.addCircuitsDelta = Math.max(-6, Math.min(6, deltaCkt));
    }

    if (Array.isArray(aiParsed.fieldUpdates)) {
      for (let i = 0; i < aiParsed.fieldUpdates.length; i++) {
        const item = aiParsed.fieldUpdates[i];
        if (!item || typeof item !== 'object') continue;
        const field = String(item.field || '').trim();
        const isClear = String(item.action || 'set').toLowerCase() === 'clear';
        const strVal = String(item.stringValue ?? '').trim();
        const numVal =
          item.numberValue !== undefined && item.numberValue !== null && item.numberValue !== ''
            ? parseNonNegNumber(item.numberValue)
            : parseNonNegNumber(strVal);

        switch (field) {
          case 'reqNo':
            patch.reqNo = isClear ? null : strVal;
            break;
          case 'measureDate':
            patch.measureDate = isClear ? null : normalizeThaiMeasureDate(strVal);
            break;
          case 'officeName':
            patch.officeName = isClear ? null : strVal;
            break;
          case 'peaNo':
            patch.peaNo = isClear ? null : normalizePeaNoPure(strVal);
            break;
          case 'sysType': {
            const up = strVal.toUpperCase();
            if (['3P', '1P3W', '1P2W'].includes(up)) patch.sysType = up;
            break;
          }
          case 'kva':
            if (!isClear && numVal && numVal >= 10) patch.kva = Math.round(numVal);
            break;
          case 'flAmp':
            patch.flAmp = isClear ? null : numVal;
            break;
          case 'locationNote':
            patch.locationNote = isClear ? null : strVal;
            break;
          case 'vEndA':
          case 'vEndB':
          case 'vEndC': {
            const ph = field.slice(-1);
            if (!patch.vEnd) patch.vEnd = {};
            patch.vEnd[ph] = isClear ? null : numVal;
            break;
          }
          case 'streetPhase': {
            if (isClear) {
              patch.streetPhase = 'ไม่มี';
              patch.streetAmp = 0;
            } else {
              const normPh = normalizeStreetPhaseValue(strVal);
              if (normPh) {
                patch.streetPhase = normPh;
                if (normPh === 'ไม่มี') patch.streetAmp = 0;
              }
            }
            break;
          }
          case 'streetAmp':
            patch.streetAmp = isClear ? 0 : (numVal ?? 0);
            break;
          case 'overrideResA':
          case 'overrideResB':
          case 'overrideResC': {
            const ph = field.slice(-1);
            const ov = isClear ? 'auto' : (normalizeOverrideValue(strVal) || 'auto');
            if (!patch.overrides) patch.overrides = {};
            patch.overrides[ph] = ov;
            break;
          }
          case 'remark':
            patch.remark = isClear ? null : strVal;
            break;
          case 'inspector':
            patch.inspector = isClear ? null : strVal;
            break;
          default:
            break;
        }
      }
    }

    if (Array.isArray(aiParsed.circuitUpdates)) {
      for (let i = 0; i < aiParsed.circuitUpdates.length; i++) {
        const cu = aiParsed.circuitUpdates[i];
        if (!cu || typeof cu !== 'object') continue;
        const cNum = parseInt(cu.circuit, 10);
        if (isNaN(cNum) || cNum < 1 || cNum > MAX_TX_CIRCUITS) continue;
        const slot = ensureCircuitPatchSlot(patch, cNum);
        const metric = String(cu.metric || 'current').toLowerCase();
        const phase = String(cu.phase || 'ALL').toUpperCase();
        const isClear = String(cu.action || 'set').toLowerCase() === 'clear';

        if (isClear && metric === 'both' && phase === 'ALL') {
          slot.clearAll = true;
          continue;
        }

        const prefixes =
          metric === 'both'
            ? ['i', 'v']
            : metric === 'voltage_start' || metric === 'voltage'
              ? ['v']
              : ['i'];

        if (phase === 'ALL') {
          ['A', 'B', 'C'].forEach(function (ph) {
            const rawPhVal = cu['value' + ph] !== undefined ? cu['value' + ph] : cu.value;
            const parsedVal = isClear ? null : parseNonNegNumber(rawPhVal);
            if (isClear || parsedVal !== null) {
              prefixes.forEach(function (p) {
                slot[p + ph] = parsedVal;
              });
            }
          });
        } else if (['A', 'B', 'C'].includes(phase)) {
          const rawVal = cu.value !== undefined ? cu.value : cu['value' + phase];
          const parsedVal = isClear ? null : parseNonNegNumber(rawVal);
          if (isClear || parsedVal !== null) {
            prefixes.forEach(function (p) {
              slot[p + phase] = parsedVal;
            });
          }
        }
      }
    }

    return patch;
  }

  function cloneTxLoadState(state) {
    const src = state && typeof state === 'object' ? state : {};
    const curVisible = clampCircuitCount(
      src.activeCircuitCount || (Array.isArray(src.circuits) ? src.circuits.length : 2)
    );
    const circuits = [];
    for (let c = 1; c <= MAX_TX_CIRCUITS; c++) {
      const found = Array.isArray(src.circuits) ? src.circuits.find(function (x) { return Number(x.c) === c; }) : null;
      circuits.push({
        c: c,
        iA: found && found.iA !== undefined && found.iA !== '' ? parseNonNegNumber(found.iA) : null,
        iB: found && found.iB !== undefined && found.iB !== '' ? parseNonNegNumber(found.iB) : null,
        iC: found && found.iC !== undefined && found.iC !== '' ? parseNonNegNumber(found.iC) : null,
        vA: found && found.vA !== undefined && found.vA !== '' ? parseNonNegNumber(found.vA) : null,
        vB: found && found.vB !== undefined && found.vB !== '' ? parseNonNegNumber(found.vB) : null,
        vC: found && found.vC !== undefined && found.vC !== '' ? parseNonNegNumber(found.vC) : null
      });
    }
    const sysType = ['3P', '1P3W', '1P2W'].includes(src.sysType) ? src.sysType : '3P';
    const kva = parseInt(src.kva, 10) || 160;
    const flAmp = parseNonNegNumber(src.flAmp) || calcDefaultFullLoadAmp(sysType, kva);
    return {
      reqNo: String(src.reqNo || '').trim(),
      measureDate: String(src.measureDate || '').trim() || getTodayThaiDatePure(),
      officeName: String(src.officeName || '').trim(),
      peaNo: normalizePeaNoPure(src.peaNo || ''),
      sysType: sysType,
      kva: kva,
      flAmp: flAmp,
      activeCircuitCount: curVisible,
      locationNote: String(src.locationNote || '').trim(),
      circuits: circuits,
      vEnd: {
        A: src.vEnd && src.vEnd.A !== undefined ? parseNonNegNumber(src.vEnd.A) : null,
        B: src.vEnd && src.vEnd.B !== undefined ? parseNonNegNumber(src.vEnd.B) : null,
        C: src.vEnd && src.vEnd.C !== undefined ? parseNonNegNumber(src.vEnd.C) : null
      },
      streetPhase: ['ไม่มี', 'A', 'B', 'C'].includes(src.streetPhase) ? src.streetPhase : 'ไม่มี',
      streetAmp: parseNonNegNumber(src.streetAmp) ?? 0,
      overrides: {
        A: (src.overrides && src.overrides.A) || 'auto',
        B: (src.overrides && src.overrides.B) || 'auto',
        C: (src.overrides && src.overrides.C) || 'auto'
      },
      remark: String(src.remark || '').trim(),
      inspector: String(src.inspector || '').trim()
    };
  }

  function fmtValLabel(v, unit) {
    if (v === null || v === undefined || v === '') return 'ว่าง';
    return String(v) + (unit ? ' ' + unit : '');
  }

  function computeTxLoadTotalsPure(st) {
    const sysType = st.sysType || '3P';
    const flAmp = st.flAmp > 0 ? st.flAmp : calcDefaultFullLoadAmp(sysType, st.kva || 160);
    const limit80Amp = Number((flAmp * (LOAD_LIMIT_PCT / 100)).toFixed(1));
    const maxC = clampCircuitCount(st.activeCircuitCount || 2);
    let sumA = 0, sumB = 0, sumC = 0, hasAnyCurrent = false;

    for (let i = 0; i < st.circuits.length; i++) {
      const r = st.circuits[i];
      if (r.c > maxC) continue;
      if (r.iA !== null) { sumA += r.iA; hasAnyCurrent = true; }
      if (sysType !== '1P2W' && r.iB !== null) { sumB += r.iB; hasAnyCurrent = true; }
      if (sysType === '3P' && r.iC !== null) { sumC += r.iC; hasAnyCurrent = true; }
    }

    const stAmp = st.streetPhase === 'ไม่มี' ? 0 : (st.streetAmp || 0);
    if (st.streetPhase === 'A') sumA += stAmp;
    if (sysType !== '1P2W' && st.streetPhase === 'B') sumB += stAmp;
    if (sysType === '3P' && st.streetPhase === 'C') sumC += stAmp;

    const pctA = Number(((sumA / flAmp) * 100).toFixed(2));
    const pctB = Number(((sumB / flAmp) * 100).toFixed(2));
    const pctC = Number(((sumC / flAmp) * 100).toFixed(2));

    const decide = function (pct, ov, active) {
      if (!active) return '-';
      if (ov && ov !== 'auto') return ov;
      if (!hasAnyCurrent && stAmp === 0) return '-';
      return pct <= LOAD_LIMIT_PCT ? 'ได้' : 'ไม่ได้';
    };

    return {
      limit80Amp: limit80Amp,
      sumA: Number(sumA.toFixed(2)),
      sumB: Number(sumB.toFixed(2)),
      sumC: Number(sumC.toFixed(2)),
      pctA: pctA,
      pctB: pctB,
      pctC: pctC,
      resA: decide(pctA, st.overrides?.A, true),
      resB: decide(pctB, st.overrides?.B, sysType !== '1P2W'),
      resC: decide(pctC, st.overrides?.C, sysType === '3P'),
      maxPct: Math.max(pctA, sysType !== '1P2W' ? pctB : 0, sysType === '3P' ? pctC : 0)
    };
  }

  /**
   * นำ Patch ไปทับเฉพาะจุดที่สั่งบนสำเนา State ปัจจุบัน พร้อมคืนรายการ diff (changes) และ DOM IDs ที่ถูกแก้ไข
   */
  function applyTxLoadPatchToState(currentState, patch) {
    const prev = cloneTxLoadState(currentState);
    const next = cloneTxLoadState(currentState);
    const changes = [];
    const touchedDomIds = [];
    const markDom = function (id) {
      if (id && touchedDomIds.indexOf(id) === -1) touchedDomIds.push(id);
    };

    if (!patch || typeof patch !== 'object') {
      next.totals = computeTxLoadTotalsPure(next);
      return { nextState: next, changes: changes, touchedDomIds: touchedDomIds, resetAll: false };
    }

    if (patch.resetAll) {
      const fresh = cloneTxLoadState({
        measureDate: getTodayThaiDatePure(),
        officeName: prev.officeName,
        inspector: prev.inspector,
        sysType: '3P',
        kva: 160,
        activeCircuitCount: 2
      });
      fresh.totals = computeTxLoadTotalsPure(fresh);
      changes.push('ล้างข้อมูลฟอร์มวัดโหลดทั้งหมดเพื่อเริ่มใบใหม่');
      return { nextState: fresh, changes: changes, touchedDomIds: ['peaNoInput'], resetAll: true };
    }

    // จำนวนวงจรที่แสดง
    let targetCkt = prev.activeCircuitCount;
    if (patch.circuitCount !== undefined) {
      targetCkt = clampCircuitCount(patch.circuitCount);
    }
    if (patch.addCircuitsDelta) {
      targetCkt = clampCircuitCount(targetCkt + patch.addCircuitsDelta);
    }
    if (patch.minCircuitCount) {
      targetCkt = Math.max(targetCkt, clampCircuitCount(patch.minCircuitCount));
    }

    if (patch.removeCircuitAt && patch.removeCircuitAt >= 3) {
      let highestAbove = 2;
      for (let c = 3; c <= MAX_TX_CIRCUITS; c++) {
        if (c === patch.removeCircuitAt) continue;
        const row = next.circuits[c - 1];
        if (row && [row.iA, row.iB, row.iC, row.vA, row.vB, row.vC].some(function (v) { return v !== null; })) {
          highestAbove = c;
        }
      }
      if (patch.removeCircuitAt >= targetCkt) {
        targetCkt = Math.max(MIN_TX_CIRCUITS, highestAbove, patch.removeCircuitAt - 1);
      }
    }

    // ถ้าลดจำนวนวงจร ให้ล้างค่าของวงจรที่เกินออกเพื่อไม่ให้ค้างในผลรวมโหลด
    if (targetCkt < prev.activeCircuitCount) {
      for (let c = targetCkt + 1; c <= MAX_TX_CIRCUITS; c++) {
        const r = next.circuits[c - 1];
        if (r) {
          r.iA = null; r.iB = null; r.iC = null;
          r.vA = null; r.vB = null; r.vC = null;
        }
      }
    }

    // Header fields
    const applyStrField = function (key, label, domId) {
      if (patch[key] === undefined) return;
      const newVal = patch[key] === null ? '' : String(patch[key]).trim();
      if (newVal !== next[key]) {
        changes.push(label + ': ' + (next[key] || 'ว่าง') + ' → ' + (newVal || 'ว่าง'));
        next[key] = newVal;
        markDom(domId);
      }
    };

    applyStrField('reqNo', 'เลขที่คำร้อง', 'reqNoInput');
    applyStrField('measureDate', 'วันที่วัดโหลด', 'measureDateInput');
    applyStrField('officeName', 'การไฟฟ้าสาขา', 'officeNameInput');
    applyStrField('peaNo', 'รหัส PEA หม้อแปลง', 'peaNoInput');
    applyStrField('locationNote', 'สถานที่ติดตั้ง', 'locationNoteInput');
    applyStrField('remark', 'หมายเหตุ', 'remarkInput');
    applyStrField('inspector', 'ผู้ดำเนินการวัดโหลด', 'inspectorNameInput');

    // ระบบเฟสและขนาด kVA
    let sysOrKvaChanged = false;
    if (patch.sysType && ['3P', '1P3W', '1P2W'].includes(patch.sysType) && patch.sysType !== next.sysType) {
      const sysLbl = function (s) {
        return s === '1P3W' ? '1 เฟส 3 สาย' : s === '1P2W' ? '1 เฟส 2 สาย' : '3 เฟส';
      };
      changes.push('ระบบหม้อแปลง: ' + sysLbl(next.sysType) + ' → ' + sysLbl(patch.sysType));
      next.sysType = patch.sysType;
      sysOrKvaChanged = true;
      markDom('txKvaSelect');
    }
    if (patch.kva !== undefined && patch.kva > 0 && patch.kva !== next.kva) {
      changes.push('ขนาดหม้อแปลง: ' + next.kva + ' kVA → ' + patch.kva + ' kVA');
      next.kva = patch.kva;
      sysOrKvaChanged = true;
      markDom('txKvaSelect');
    }

    if (patch.flAmp !== undefined && patch.flAmp !== null && patch.flAmp > 0) {
      if (patch.flAmp !== next.flAmp) {
        changes.push('พิกัดกระแส F/L 100%: ' + next.flAmp + ' A → ' + patch.flAmp + ' A');
        next.flAmp = patch.flAmp;
        markDom('flAmpInput');
      }
    } else if (sysOrKvaChanged) {
      const autoFl = calcDefaultFullLoadAmp(next.sysType, next.kva);
      next.flAmp = autoFl;
      markDom('flAmpInput');
    }

    // วงจร 1..8
    if (patch.circuits && typeof patch.circuits === 'object') {
      Object.keys(patch.circuits).forEach(function (cKey) {
        const cNum = parseInt(cKey, 10);
        if (isNaN(cNum) || cNum < 1 || cNum > MAX_TX_CIRCUITS) return;
        const cPatch = patch.circuits[cKey];
        const row = next.circuits[cNum - 1];
        if (!cPatch || !row) return;

        if (cPatch.clearAll) {
          const hadAny = [row.iA, row.iB, row.iC, row.vA, row.vB, row.vC].some(function (v) { return v !== null; });
          row.iA = null; row.iB = null; row.iC = null;
          row.vA = null; row.vB = null; row.vC = null;
          if (hadAny) {
            changes.push('ล้างข้อมูลกระแสและแรงดันต้นทางของวงจร #' + cNum);
          }
          ['iA', 'iB', 'iC', 'vA', 'vB', 'vC'].forEach(function (f) {
            markDom(f[0] + 'C' + cNum + f[1]);
          });
          return;
        }

        const fieldsMeta = [
          ['iA', 'กระแสวงจร #' + cNum + ' เฟส A', 'A', 'iC' + cNum + 'A', true],
          ['iB', 'กระแสวงจร #' + cNum + ' เฟส B', 'A', 'iC' + cNum + 'B', next.sysType !== '1P2W'],
          ['iC', 'กระแสวงจร #' + cNum + ' เฟส C', 'A', 'iC' + cNum + 'C', next.sysType === '3P'],
          ['vA', 'แรงดันต้นทางวงจร #' + cNum + ' เฟส A', 'V', 'vC' + cNum + 'A', true],
          ['vB', 'แรงดันต้นทางวงจร #' + cNum + ' เฟส B', 'V', 'vC' + cNum + 'B', next.sysType !== '1P2W'],
          ['vC', 'แรงดันต้นทางวงจร #' + cNum + ' เฟส C', 'V', 'vC' + cNum + 'C', next.sysType === '3P']
        ];

        fieldsMeta.forEach(function (meta) {
          const fKey = meta[0], label = meta[1], unit = meta[2], domId = meta[3], phaseActive = meta[4];
          if (cPatch[fKey] === undefined) return;
          if (!phaseActive && cPatch[fKey] !== null) return;
          const newVal = cPatch[fKey] === null ? null : parseNonNegNumber(cPatch[fKey]);
          if (newVal !== row[fKey]) {
            changes.push(label + ': ' + fmtValLabel(row[fKey], unit) + ' → ' + fmtValLabel(newVal, unit));
            row[fKey] = newVal;
            markDom(domId);
          }
          if (newVal !== null && cNum > targetCkt) {
            targetCkt = cNum;
          }
        });
      });
    }

    if (targetCkt !== prev.activeCircuitCount) {
      changes.unshift(
        (targetCkt > prev.activeCircuitCount ? 'เพิ่มจำนวนวงจรในใบวัดโหลด: ' : 'ปรับจำนวนวงจรในใบวัดโหลด: ') +
          prev.activeCircuitCount + ' → ' + targetCkt + ' วงจร'
      );
    }
    next.activeCircuitCount = targetCkt;

    // แรงดันปลายสาย
    if (patch.vEnd && typeof patch.vEnd === 'object') {
      [
        ['A', true, 'vEndA'],
        ['B', next.sysType !== '1P2W', 'vEndB'],
        ['C', next.sysType === '3P', 'vEndC']
      ].forEach(function (item) {
        const ph = item[0], active = item[1], domId = item[2];
        if (patch.vEnd[ph] === undefined) return;
        if (!active && patch.vEnd[ph] !== null) return;
        const newVal = patch.vEnd[ph] === null ? null : parseNonNegNumber(patch.vEnd[ph]);
        if (newVal !== next.vEnd[ph]) {
          changes.push('แรงดันปลายสาย เฟส ' + ph + ': ' + fmtValLabel(next.vEnd[ph], 'V') + ' → ' + fmtValLabel(newVal, 'V'));
          next.vEnd[ph] = newVal;
          markDom(domId);
        }
      });
    }

    // ไฟทางพ่วงวงจร
    if (patch.streetPhase !== undefined && ['ไม่มี', 'A', 'B', 'C'].includes(patch.streetPhase)) {
      let cleanPh = patch.streetPhase;
      if (next.sysType === '1P2W' && (cleanPh === 'B' || cleanPh === 'C')) cleanPh = 'A';
      if (next.sysType === '1P3W' && cleanPh === 'C') cleanPh = 'A';
      if (cleanPh !== next.streetPhase) {
        changes.push(
          'เฟสไฟทางพ่วงวงจร: ' +
            (next.streetPhase === 'ไม่มี' ? 'ไม่มีไฟทาง' : 'เฟส ' + next.streetPhase) +
            ' → ' +
            (cleanPh === 'ไม่มี' ? 'ไม่มีไฟทาง' : 'เฟส ' + cleanPh)
        );
        next.streetPhase = cleanPh;
        if (cleanPh === 'ไม่มี') next.streetAmp = 0;
        markDom('streetPhaseSelect');
      }
    }
    if (patch.streetAmp !== undefined) {
      const nextAmp = next.streetPhase === 'ไม่มี' ? 0 : (parseNonNegNumber(patch.streetAmp) ?? 0);
      if (nextAmp !== next.streetAmp) {
        changes.push('กระแสไฟทาง: ' + next.streetAmp + ' A → ' + nextAmp + ' A');
        next.streetAmp = nextAmp;
        markDom('streetAmpInput');
      }
    }

    // ผลติดตั้งมิเตอร์ (Override)
    if (patch.overrides && typeof patch.overrides === 'object') {
      ['A', 'B', 'C'].forEach(function (ph) {
        if (patch.overrides[ph] === undefined) return;
        const ovVal = normalizeOverrideValue(patch.overrides[ph]);
        if (ovVal && ovVal !== next.overrides[ph]) {
          changes.push('ผลติดตั้ง เฟส ' + ph + ': ' + next.overrides[ph] + ' → ' + ovVal);
          next.overrides[ph] = ovVal;
          markDom('overrideRes' + ph);
        }
      });
    }

    next.totals = computeTxLoadTotalsPure(next);
    return {
      nextState: next,
      changes: changes,
      touchedDomIds: touchedDomIds,
      resetAll: false
    };
  }

  /**
   * ตรวจสอบความสอดคล้องทางวิศวกรรมไฟฟ้าและจุดที่ข้อมูลในใบวัดโหลดอาจไม่ตรงหรือตกหล่น
   */
  function auditTxLoadDiscrepancies(state) {
    const st = cloneTxLoadState(state);
    const totals = computeTxLoadTotalsPure(st);
    const warnings = [];

    if (!st.peaNo) {
      warnings.push('ยังไม่ได้ระบุ "รหัส PEA หม้อแปลง" (จำเป็นก่อนบันทึกเข้าระบบสาขา)');
    } else if (!/^\d{2}-\d{5,7}$/.test(st.peaNo)) {
      warnings.push('รูปแบบรหัส PEA "' + st.peaNo + '" อาจไม่ตรงมาตรฐาน กฟภ. (ปกติเป็น XX-XXXXXXX เช่น 60-035331)');
    }

    const expectedFl = calcDefaultFullLoadAmp(st.sysType, st.kva);
    if (Math.abs(st.flAmp - expectedFl) > Math.max(2.0, expectedFl * 0.05)) {
      warnings.push(
        'พิกัด F/L ปัจจุบัน (' + st.flAmp + ' A) ต่างจากค่ามาตรฐานของ ' + st.kva + ' kVA (' + expectedFl + ' A) — บอกน้อง PR ให้ปรับพิกัด F/L ได้ทันที'
      );
    }

    const maxC = st.activeCircuitCount;
    let anyCurrentEntered = false;
    for (let c = 1; c <= maxC; c++) {
      const r = st.circuits[c - 1];
      if (!r) continue;
      const hasI = r.iA !== null || (st.sysType !== '1P2W' && r.iB !== null) || (st.sysType === '3P' && r.iC !== null);
      const hasV = r.vA !== null || (st.sysType !== '1P2W' && r.vB !== null) || (st.sysType === '3P' && r.vC !== null);
      if (hasI) anyCurrentEntered = true;

      if (st.sysType === '3P' && hasI && (r.iA === null || r.iB === null || r.iC === null)) {
        const missingPh = ['A', 'B', 'C'].filter(function (ph) { return r['i' + ph] === null; });
        warnings.push('วงจร #' + c + ' กรอกกระแสยังไม่ครบ 3 เฟส (ขาดเฟส ' + missingPh.join(', ') + ')');
      }
      if (hasV && !hasI) {
        warnings.push('วงจร #' + c + ' มีค่าแรงดันต้นทางแต่ยังไม่มีค่ากระแสโหลด');
      }

      ['A', 'B', 'C'].forEach(function (ph) {
        if (ph === 'B' && st.sysType === '1P2W') return;
        if (ph === 'C' && st.sysType !== '3P') return;
        const vStart = r['v' + ph];
        const vEnd = st.vEnd[ph];
        if (vStart !== null && (vStart < 195 || vStart > 258)) {
          warnings.push('แรงดันต้นทางวงจร #' + c + ' เฟส ' + ph + ' (' + vStart + ' V) อยู่นอกช่วงปกติ 200–250 V');
        }
        if (vStart !== null && vEnd !== null && vEnd > vStart + 2) {
          warnings.push(
            'แรงดันปลายสายเฟส ' + ph + ' (' + vEnd + ' V) สูงกว่าแรงดันต้นทางวงจร #' + c + ' (' + vStart + ' V) — โปรดตรวจสอบว่ากรอกสลับช่องหรือไม่'
          );
        }
      });
    }

    ['A', 'B', 'C'].forEach(function (ph) {
      if (ph === 'B' && st.sysType === '1P2W') return;
      if (ph === 'C' && st.sysType !== '3P') return;
      const ve = st.vEnd[ph];
      if (ve !== null && ve > 0 && ve < 200) {
        warnings.push('แรงดันปลายสาย เฟส ' + ph + ' ต่ำกว่าเกณฑ์ 200 V (' + ve + ' V)');
      } else if (ve !== null && ve > 258) {
        warnings.push('แรงดันปลายสาย เฟส ' + ph + ' สูงผิดปกติ (' + ve + ' V)');
      }
    });

    if (st.streetPhase !== 'ไม่มี' && (!st.streetAmp || st.streetAmp <= 0)) {
      warnings.push('เลือกพ่วงไฟทางเข้าเฟส ' + st.streetPhase + ' แต่กระแสไฟทางยังเป็น 0 A');
    }

    if (anyCurrentEntered) {
      const overPhases = [];
      if (totals.pctA > LOAD_LIMIT_PCT) overPhases.push('เฟส A (' + totals.pctA.toFixed(1) + '%)');
      if (st.sysType !== '1P2W' && totals.pctB > LOAD_LIMIT_PCT) overPhases.push('เฟส B (' + totals.pctB.toFixed(1) + '%)');
      if (st.sysType === '3P' && totals.pctC > LOAD_LIMIT_PCT) overPhases.push('เฟส C (' + totals.pctC.toFixed(1) + '%)');
      if (overPhases.length > 0) {
        warnings.push('โหลดเกินเกณฑ์ 80% ที่ ' + overPhases.join(', ') + ' — ระบบตั้งผลติดตั้งเป็น "ไม่ได้" อัตโนมัติ');
      }

      if (st.sysType === '3P') {
        const vals = [totals.sumA, totals.sumB, totals.sumC];
        const avg = (vals[0] + vals[1] + vals[2]) / 3;
        const maxDiff = Math.max.apply(null, vals) - Math.min.apply(null, vals);
        if (avg >= 15 && maxDiff / avg > 0.45) {
          warnings.push('กระแสโหลด 3 เฟสไม่สมดุลกันมาก (ต่างกันสูงสุด ' + maxDiff.toFixed(1) + ' A) ควรพิจารณาเกลี่ยเฟส');
        }
      }
    } else {
      warnings.push('ยังไม่ได้กรอกค่ากระแสโหลดของวงจรใดๆ');
    }

    if (!st.inspector) {
      warnings.push('ยังไม่ได้ระบุชื่อ "ผู้ดำเนินการวัดโหลด"');
    }

    return warnings;
  }

  return {
    MIN_TX_CIRCUITS: MIN_TX_CIRCUITS,
    MAX_TX_CIRCUITS: MAX_TX_CIRCUITS,
    STANDARD_KVA_LIST: STANDARD_KVA_LIST,
    toArabicDigits: toArabicDigits,
    normalizePeaNoPure: normalizePeaNoPure,
    calcDefaultFullLoadAmp: calcDefaultFullLoadAmp,
    normalizeThaiMeasureDate: normalizeThaiMeasureDate,
    clampCircuitCount: clampCircuitCount,
    parseTxLoadThaiCommandToPatch: parseTxLoadThaiCommandToPatch,
    convertAiStructuredResponseToPatch: convertAiStructuredResponseToPatch,
    cloneTxLoadState: cloneTxLoadState,
    computeTxLoadTotalsPure: computeTxLoadTotalsPure,
    applyTxLoadPatchToState: applyTxLoadPatchToState,
    auditTxLoadDiscrepancies: auditTxLoadDiscrepancies
  };
});
