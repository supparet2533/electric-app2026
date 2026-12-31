(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.PeaFieldSuite = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const SUITE_VERSION = 'v361';
  const WATERMARK_PREF_KEY = 'elec_photo_gps_watermark_enabled_v1';
  const OFFLINE_PHOTO_QUEUE_KEY = 'elec_offline_photo_upload_queue_v1';
  const GPS_BATTERY_SAVER_PREF_KEY = 'elec_tech_gps_battery_saver_v1';
  const DC_ARCHIVE_INDEX_KEY = 'elec_dc_archive_buckets_v1';
  const IR_ARCHIVE_INDEX_KEY = 'elec_ir_archive_buckets_v1';

  // ============================================================================
  // 1) Pure-JS Synchronous SHA-256, HMAC-SHA256 & Public MQTT Authenticated Cipher [ข้อ 9]
  // ============================================================================
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function utf8ToBytes(str) {
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(String(str ?? ''));
    }
    const s = unescape(encodeURIComponent(String(str ?? '')));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function bytesToUtf8(bytes) {
    if (typeof TextDecoder === 'function') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  function bytesToHex(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function hexToBytes(hex) {
    const clean = String(hex || '').trim().toLowerCase();
    if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) return new Uint8Array(0);
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function sha256BytesSync(inputBytes) {
    const msg = inputBytes instanceof Uint8Array ? inputBytes : utf8ToBytes(inputBytes);
    const bitLenHi = Math.floor((msg.length * 8) / 0x100000000);
    const bitLenLo = (msg.length * 8) >>> 0;
    const padLen = ((msg.length + 9 + 63) & ~63);
    const buf = new Uint8Array(padLen);
    buf.set(msg, 0);
    buf[msg.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, bitLenHi, false);
    dv.setUint32(padLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = dv.getUint32(off + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const x1 = w[i - 15];
        const s0 = ((x1 >>> 7) | (x1 << 25)) ^ ((x1 >>> 18) | (x1 << 14)) ^ (x1 >>> 3);
        const x2 = w[i - 2];
        const s1 = ((x2 >>> 17) | (x2 << 15)) ^ ((x2 >>> 19) | (x2 << 13)) ^ (x2 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
    odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
    odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
    odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
    return out;
  }

  function sha256HexSync(str) {
    return bytesToHex(sha256BytesSync(utf8ToBytes(String(str ?? ''))));
  }

  function hmacSha256BytesSync(keyBytesOrStr, msgBytesOrStr) {
    let key = keyBytesOrStr instanceof Uint8Array ? keyBytesOrStr : utf8ToBytes(keyBytesOrStr);
    const msg = msgBytesOrStr instanceof Uint8Array ? msgBytesOrStr : utf8ToBytes(msgBytesOrStr);
    if (key.length > 64) key = sha256BytesSync(key);
    const ipad = new Uint8Array(64);
    const opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      const kb = i < key.length ? key[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    const inner = new Uint8Array(64 + msg.length);
    inner.set(ipad, 0);
    inner.set(msg, 64);
    const innerHash = sha256BytesSync(inner);
    const outer = new Uint8Array(64 + 32);
    outer.set(opad, 0);
    outer.set(innerHash, 64);
    return sha256BytesSync(outer);
  }

  const SUITE_UNCHANGED_SHA256 = sha256HexSync('UNCHANGED');
  const SUITE_MASKED_DOTS_SHA256 = sha256HexSync('••••••');

  function hashAccountPasswordIfPlain(rawPwd) {
    const s = String(rawPwd ?? '').trim();
    if (!s || s === 'UNCHANGED' || s === '••••••') return s;
    if (/^pbkdf2\$/i.test(s)) return s;
    if (/^sha256\$[0-9a-f]{64}$/i.test(s)) {
      return 'sha256$' + s.slice(7).toLowerCase();
    }
    if (/^sha256:[0-9a-f]{64}$/i.test(s)) {
      const hex = s.slice(7).toLowerCase();
      if (hex === SUITE_UNCHANGED_SHA256 || hex === SUITE_MASKED_DOTS_SHA256) return 'UNCHANGED';
      return 'sha256:' + hex;
    }
    return 'sha256:' + sha256HexSync(s);
  }

  function isPublicMqttBrokerUrl(rawUrl) {
    const s = String(rawUrl || '').trim().toLowerCase();
    if (!s) return false;
    return /(?:eclipseprojects\.io|broker\.emqx\.io|broker\.hivemq\.com|test\.mosquitto\.org)/i.test(s);
  }

  function deriveMqttEnvelopeKeys(topicStr, secretHint) {
    const pass = String(secretHint || 'pea-smartgrid-default-sync-v1');
    const topic = String(topicStr || '');
    return {
      encKey: sha256BytesSync(utf8ToBytes(`PEA_MQTT_ENC_V1|${pass}|${topic}`)),
      macKey: sha256BytesSync(utf8ToBytes(`PEA_MQTT_MAC_V1|${pass}|${topic}`))
    };
  }

  function randomIvBytes(len = 12) {
    const iv = new Uint8Array(len);
    if (root.crypto && typeof root.crypto.getRandomValues === 'function') {
      root.crypto.getRandomValues(iv);
    } else {
      for (let i = 0; i < len; i++) iv[i] = Math.floor(Math.random() * 256);
    }
    return iv;
  }

  function xorSha256Keystream(dataBytes, keyBytes, ivBytes) {
    const out = new Uint8Array(dataBytes.length);
    const blockInput = new Uint8Array(keyBytes.length + ivBytes.length + 4);
    blockInput.set(keyBytes, 0);
    blockInput.set(ivBytes, keyBytes.length);
    const dv = new DataView(blockInput.buffer);
    let counter = 0;
    for (let off = 0; off < dataBytes.length; off += 32) {
      dv.setUint32(keyBytes.length + ivBytes.length, counter++, false);
      const ks = sha256BytesSync(blockInput);
      const take = Math.min(32, dataBytes.length - off);
      for (let j = 0; j < take; j++) {
        out[off + j] = dataBytes[off + j] ^ ks[j];
      }
    }
    return out;
  }

  function sealPublicMqttPayloadSync(plainStr, topicStr = '', secretHint = '') {
    const raw = String(plainStr ?? '');
    if (!raw || raw.includes('"__peaEnc":"v1"')) return raw;
    const { encKey, macKey } = deriveMqttEnvelopeKeys(topicStr, secretHint);
    const iv = randomIvBytes(12);
    const pt = utf8ToBytes(raw);
    const ct = xorSha256Keystream(pt, encKey, iv);
    const macInput = new Uint8Array(iv.length + ct.length);
    macInput.set(iv, 0);
    macInput.set(ct, iv.length);
    const mac = hmacSha256BytesSync(macKey, macInput).subarray(0, 16);
    return JSON.stringify({
      __peaEnc: 'v1',
      iv: bytesToHex(iv),
      ct: bytesToHex(ct),
      mac: bytesToHex(mac)
    });
  }

  function openPublicMqttPayloadSync(incomingStrOrBuf, topicStr = '', secretHint = '') {
    let str = '';
    if (typeof incomingStrOrBuf === 'string') {
      str = incomingStrOrBuf;
    } else if (incomingStrOrBuf instanceof Uint8Array) {
      str = bytesToUtf8(incomingStrOrBuf);
    } else if (incomingStrOrBuf && typeof incomingStrOrBuf.toString === 'function') {
      str = incomingStrOrBuf.toString();
    }
    if (!str || !str.includes('"__peaEnc"')) return str;
    try {
      const parsed = JSON.parse(str);
      if (!parsed || parsed.__peaEnc !== 'v1') {
        return str;
      }
      if (!parsed.iv || !parsed.ct || !parsed.mac) return null;
      const { encKey, macKey } = deriveMqttEnvelopeKeys(topicStr, secretHint);
      const iv = hexToBytes(parsed.iv);
      const ct = hexToBytes(parsed.ct);
      const macGot = hexToBytes(parsed.mac);
      if (iv.length !== 12 || macGot.length !== 16) return null;
      const macInput = new Uint8Array(iv.length + ct.length);
      macInput.set(iv, 0);
      macInput.set(ct, iv.length);
      const macExp = hmacSha256BytesSync(macKey, macInput).subarray(0, 16);
      let diff = 0;
      for (let i = 0; i < 16; i++) diff |= macGot[i] ^ macExp[i];
      if (diff !== 0) return null;
      const pt = xorSha256Keystream(ct, encKey, iv);
      return bytesToUtf8(pt);
    } catch (_e) {
      return null;
    }
  }

  // ============================================================================
  // 2) Self-Hosted Thai Sarabun Font Faces & Preloader [ข้อ 3]
  // ============================================================================
  function injectLocalSarabunFonts(docOpt) {
    const doc = docOpt || root.document;
    if (!doc || !doc.head || typeof doc.createElement !== 'function') return false;
    if (doc.getElementById('peaLocalSarabunFontFaces')) return true;
    const st = doc.createElement('style');
    st.id = 'peaLocalSarabunFontFaces';
    st.textContent = [
      "@font-face{font-family:'Sarabun';font-style:normal;font-weight:400;font-display:swap;src:url('./sarabun-thai-400.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
      "@font-face{font-family:'Sarabun';font-style:normal;font-weight:400;font-display:swap;src:url('./sarabun-latin-400.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}",
      "@font-face{font-family:'Sarabun';font-style:normal;font-weight:500;font-display:swap;src:url('./sarabun-thai-400.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
      "@font-face{font-family:'Sarabun';font-style:normal;font-weight:700;font-display:swap;src:url('./sarabun-thai-700.woff2') format('woff2');unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC;}",
      "@font-face{font-family:'Sarabun';font-style:normal;font-weight:700;font-display:swap;src:url('./sarabun-latin-700.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}"
    ].join('\n');
    doc.head.appendChild(st);
    return true;
  }

  async function ensureLocalSarabunFontsReady(docOpt) {
    const doc = docOpt || root.document;
    injectLocalSarabunFonts(doc);
    if (!doc || !doc.fonts) return true;
    const sample = 'การไฟฟ้าส่วนภูมิภาค หนังสือยินยอมชดใช้ ๐๑๒๓๔๕๖๗๘๙ PEA';
    try {
      const tasks = [];
      if (typeof doc.fonts.load === 'function') {
        tasks.push(doc.fonts.load('400 16px "Sarabun"', sample).catch(() => null));
        tasks.push(doc.fonts.load('700 18px "Sarabun"', sample).catch(() => null));
      }
      if (doc.fonts.ready && typeof doc.fonts.ready.then === 'function') {
        tasks.push(doc.fonts.ready.catch(() => null));
      }
      await Promise.race([
        Promise.all(tasks),
        new Promise((r) => setTimeout(r, 2000))
      ]);
    } catch (_e) {}
    return true;
  }

  // ============================================================================
  // 3) Thai 13-Digit National ID Check-Digit & Card/Plate OCR [ข้อ 10]
  // ============================================================================
  const THAI_ARABIC_DIGIT_MAP = {
    '๐': '0', '๑': '1', '๒': '2', '๓': '3', '๔': '4',
    '๕': '5', '๖': '6', '๗': '7', '๘': '8', '๙': '9'
  };

  function toArabicDigits(str) {
    return String(str || '').replace(/[๐-๙]/g, (ch) => THAI_ARABIC_DIGIT_MAP[ch] || ch);
  }

  function validateThaiCitizenId(rawInput) {
    const raw = toArabicDigits(String(rawInput || '').trim());
    if (!raw) return { empty: true, isThirteenDigits: false, valid: false, digits: '', message: '' };
    const digits = raw.replace(/[\s-]+/g, '');
    if (!/^\d+$/.test(digits)) {
      return {
        empty: false,
        isThirteenDigits: false,
        valid: false,
        digits,
        message: 'ℹ️ ระบุเป็นพาสปอร์ตหรือเลขผู้เสียภาษีได้ (ไม่ใช่รูปแบบตัวเลข 13 หลัก)'
      };
    }
    if (digits.length !== 13) {
      return {
        empty: false,
        isThirteenDigits: false,
        valid: false,
        digits,
        message: `⏳ กรอกแล้ว ${digits.length}/13 หลัก`
      };
    }
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += Number(digits[i]) * (13 - i);
    }
    const expectedCheck = (11 - (sum % 11)) % 10;
    const actualCheck = Number(digits[12]);
    const valid = expectedCheck === actualCheck;
    return {
      empty: false,
      isThirteenDigits: true,
      valid,
      digits,
      expectedCheck,
      formatted: `${digits[0]}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits[12]}`,
      message: valid
        ? '✅ เลขบัตรประจำตัวประชาชน 13 หลักถูกต้องตามสูตรตรวจสอบ'
        : '⚠️ เลขหลักที่ 13 ไม่ตรงตามสูตรบัตรประชาชนไทย กรุณาตรวจทานตัวเลขอีกครั้ง'
    };
  }

  function parseThaiIdOrPlateTextHeuristic(rawText) {
    const text = toArabicDigits(String(rawText || '').replace(/\r/g, '\n')).trim();
    const out = {};
    if (!text) return out;

    const idMatch = text.match(/(?:^|\D)(\d[\s-]?\d{4}[\s-]?\d{5}[\s-]?\d{2}[\s-]?\d)(?:\D|$)/);
    if (idMatch) {
      out.citizenId = idMatch[1].replace(/\D/g, '');
    }
    const nameMatch = text.match(/((?:นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|ร\.ต\.อ\.|ร\.ต\.ท\.|ส\.ต\.อ\.|จ\.ส\.อ\.)\s*[ก-๙A-Za-z]+\s+[ก-๙A-Za-z]+)/);
    if (nameMatch) {
      out.fullName = nameMatch[1].replace(/\s+/g, ' ').trim();
    }
    const houseMatch = text.match(/(?:ที่อยู่|บ้านเลขที่)\s*([0-9]+(?:\/[0-9]+)?)/) || text.match(/(?:^|\s)([0-9]{1,4}\/[0-9]{1,4})(?=\s+หมู่)/);
    if (houseMatch) out.houseNo = houseMatch[1].trim();
    const mooMatch = text.match(/(?:หมู่ที่|หมู่|ม\.)\s*([0-9]{1,3})/);
    if (mooMatch) out.moo = mooMatch[1].trim();
    const soiMatch = text.match(/(?:ซอย|ซ\.)\s*([^\s,\n]+)/);
    if (soiMatch) out.soi = soiMatch[1].trim();
    const roadMatch = text.match(/(?:ถนน|ถ\.)\s*([^\s,\n]+)/);
    if (roadMatch) out.road = roadMatch[1].trim();
    const tambonMatch = text.match(/(?:ตำบล|ต\.|แขวง)\s*([ก-๙A-Za-z0-9]+)/);
    if (tambonMatch) out.tambon = tambonMatch[1].trim();
    const amphoeMatch = text.match(/(?:อำเภอ|อ\.|เขต)\s*([ก-๙A-Za-z0-9]+)/);
    if (amphoeMatch) out.amphoe = amphoeMatch[1].trim();
    const provMatch = text.match(/(?:จังหวัด|จ\.)\s*([ก-๙A-Za-z]+)/) || (text.includes('กรุงเทพมหานคร') ? [null, 'กรุงเทพมหานคร'] : null);
    if (provMatch) out.province = provMatch[1].trim();

    const plateMatch = text.match(/((?:\d\s*)?[ก-ฮ]{1,3}\s*[- ]?\s*\d{1,4}(?:\s+[ก-๙]{3,30})?)/);
    if (plateMatch && !idMatch?.[0]?.includes(plateMatch[1])) {
      out.vehiclePlate = plateMatch[1].replace(/\s+/g, ' ').trim();
    }
    const brandList = ['โตโยต้า', 'อีซูซุ', 'ฮอนด้า', 'มิตซูบิชิ', 'นิสสัน', 'ฟอร์ด', 'มาสด้า', 'ฮีโน่', 'ซูซูกิ', 'บีวายดี', 'เอ็มจี', 'เบนซ์', 'บีเอ็มดับเบิลยู', 'TOYOTA', 'ISUZU', 'HONDA', 'MITSUBISHI', 'NISSAN', 'FORD', 'MAZDA', 'HINO', 'BYD', 'MG'];
    for (const br of brandList) {
      if (text.toUpperCase().includes(br.toUpperCase())) {
        out.vehicleBrand = br;
        break;
      }
    }
    return out;
  }

  async function compressImageForOcr(dataUrl, maxDim = 1280) {
    const s = String(dataUrl || '').trim();
    if (!/^data:image\//i.test(s)) return { mimeType: 'image/jpeg', base64Data: '' };
    const parseRaw = (url) => {
      const m = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      return m ? { mimeType: m[1], base64Data: m[2] } : { mimeType: 'image/jpeg', base64Data: '' };
    };
    if (typeof root.Image !== 'function' || !root.document?.createElement) {
      return parseRaw(s);
    }
    return new Promise((resolve) => {
      const img = new root.Image();
      const timer = setTimeout(() => resolve(parseRaw(s)), 2500);
      img.onerror = () => {
        clearTimeout(timer);
        resolve(parseRaw(s));
      };
      img.onload = () => {
        clearTimeout(timer);
        try {
          let w = img.naturalWidth || img.width || 1000;
          let h = img.naturalHeight || img.height || 750;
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
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const jpegUrl = c.toDataURL('image/jpeg', 0.84);
          resolve(parseRaw(jpegUrl));
        } catch (_e) {
          resolve(parseRaw(s));
        }
      };
      img.src = s;
    });
  }

  function normalizeExtractedConsentOcrFields(rawObj) {
    if (!rawObj || typeof rawObj !== 'object') return null;
    const src =
      (rawObj.extracted && typeof rawObj.extracted === 'object' && rawObj.extracted) ||
      (rawObj.data && typeof rawObj.data === 'object' && rawObj.data) ||
      (rawObj.fields && typeof rawObj.fields === 'object' && rawObj.fields) ||
      rawObj;
    if (!src || typeof src !== 'object') return null;
    const cleanCitizen = toArabicDigits(String(src.citizenId || src.nationalId || '')).replace(/[\s-]+/g, '');
    return {
      docType: String(src.docType || '').trim(),
      fullName: String(src.fullName || src.name || '').trim(),
      citizenId: cleanCitizen,
      houseNo: toArabicDigits(String(src.houseNo || src.addressNo || '')).trim(),
      moo: toArabicDigits(String(src.moo || '')).replace(/^หมู่(?:ที่)?\s*/i, '').trim(),
      road: String(src.road || '').replace(/^(?:ถ\.|ถนน)\s*/i, '').trim(),
      soi: String(src.soi || '').replace(/^(?:ซ\.|ซอย)\s*/i, '').trim(),
      tambon: String(src.tambon || src.subdistrict || '').replace(/^(?:ต\.|ตำบล|แขวง)\s*/i, '').trim(),
      amphoe: String(src.amphoe || src.district || '').replace(/^(?:อ\.|อำเภอ|เขต)\s*/i, '').trim(),
      province: String(src.province || '').replace(/^(?:จ\.|จังหวัด)\s*/i, '').trim(),
      vehicleBrand: String(src.vehicleBrand || src.carBrand || '').trim(),
      vehiclePlate: toArabicDigits(String(src.vehiclePlate || src.licensePlate || '')).trim()
    };
  }

  async function scanConsentCardOrPlateImage(imageDataUrl, options = {}) {
    const { mimeType, base64Data } = await compressImageForOcr(imageDataUrl);
    if (!base64Data) {
      return { ok: false, error: 'ไม่พบข้อมูลรูปภาพสำหรับอ่านข้อมูลบัตร/ทะเบียนรถ' };
    }
    const scanMode = options.scanMode === 'plate' ? 'plate' : 'id_or_plate';
    const fetchFn = options.fetchImpl || (typeof root.fetch === 'function' ? root.fetch.bind(root) : null);

    // 1) Try same-origin Server-Side Gemini endpoint (/api/damage-consent/ocr-scan)
    if (typeof fetchFn === 'function') {
      try {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 22000) : null;
        try {
          const res = await fetchFn('./api/damage-consent/ocr-scan', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'PeaFieldSuite'
            },
            body: JSON.stringify({ mimeType, base64Data, scanMode }),
            signal: ctrl ? ctrl.signal : undefined
          });
          if (res && res.status !== 404 && res.status !== 405) {
            const json = await res.json().catch(() => null);
            const norm = json && json.ok ? normalizeExtractedConsentOcrFields(json) : null;
            if (norm) {
              return { ok: true, extracted: norm, data: norm, source: 'server-gemini' };
            }
            if (json && json.error && typeof options.postGasFn !== 'function' && !options.gasApiUrl) {
              return { ok: false, error: String(json.error) };
            }
          }
        } finally {
          if (timer) clearTimeout(timer);
        }
      } catch (_e) {}
    }

    // 2) Fallback via caller-supplied postGasFn (handles Multi-Node routing + authUser/authToken automatically)
    const branchName = String(options.branch || options.ownerGroup || '').trim();
    const gasPayload = {
      action: 'scanConsentCardOcr',
      group: branchName,
      scanMode,
      mimeType,
      base64Data,
      imageBase64: base64Data
    };
    if (typeof options.postGasFn === 'function') {
      try {
        const gasJson = await options.postGasFn(gasPayload);
        const norm = gasJson && (gasJson.ok || gasJson.status === 'ok')
          ? normalizeExtractedConsentOcrFields(gasJson)
          : null;
        if (norm) {
          return { ok: true, extracted: norm, data: norm, source: 'gas-gemini' };
        }
        if (gasJson && (gasJson.error || gasJson.message)) {
          return { ok: false, error: String(gasJson.error || gasJson.message) };
        }
      } catch (_e) {}
    }

    // 3) Direct gasApiUrl fallback (attaching active auth credentials from options or localStorage)
    const gasUrl = String(options.gasApiUrl || '').trim();
    if (gasUrl && typeof fetchFn === 'function') {
      try {
        let authUser = String(options.authUser || '').trim();
        let authToken = String(options.authToken || '').trim();
        try {
          if (!authUser && root.localStorage) authUser = String(root.localStorage.getItem('elec_app_current_user') || '').trim();
          if (!authToken && root.localStorage) authToken = String(root.localStorage.getItem('elec_app_session_token') || '').trim();
        } catch (_e) {}
        const res = await fetchFn(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            ...gasPayload,
            ...(authUser ? { authUser } : {}),
            ...(authToken ? { authToken } : {})
          })
        });
        const json = res ? await res.json().catch(() => null) : null;
        const norm = json && (json.ok || json.status === 'ok')
          ? normalizeExtractedConsentOcrFields(json)
          : null;
        if (norm) {
          return { ok: true, extracted: norm, data: norm, source: 'gas-gemini' };
        }
        if (json && (json.error || json.message)) {
          return { ok: false, error: String(json.error || json.message) };
        }
      } catch (_e) {}
    }

    return {
      ok: false,
      error: 'ขณะนี้ออฟไลน์หรือยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ AI — สามารถวางข้อความจากบัตร/ทะเบียนในช่องวางข้อความด่วนได้ทันที'
    };
  }

  // ============================================================================
  // 4) Photo Timestamp + GPS + PEA Branch Watermarker [ข้อ 11]
  // ============================================================================
  function getWatermarkPreference(storageOpt) {
    try {
      const st = storageOpt || root.localStorage;
      return st ? st.getItem(WATERMARK_PREF_KEY) === 'true' : false;
    } catch (_e) {
      return false;
    }
  }

  function setWatermarkPreference(enabled, storageOpt) {
    try {
      const st = storageOpt || root.localStorage;
      if (st) st.setItem(WATERMARK_PREF_KEY, enabled ? 'true' : 'false');
    } catch (_e) {}
    return Boolean(enabled);
  }

  function formatThaiWatermarkTimestamp(dateOpt) {
    const d = dateOpt instanceof Date ? dateOpt : new Date();
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const dd = d.getDate();
    const mm = months[d.getMonth()] || '';
    const by = d.getFullYear() + 543;
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd} ${mm} ${by} เวลา ${hh}.${mi} น.`;
  }

  async function applyPhotoTimestampGpsWatermark(srcDataUrl, meta = {}) {
    const s = String(srcDataUrl || '').trim();
    if (!/^data:image\//i.test(s)) return s;
    if (typeof root.Image !== 'function' || !root.document?.createElement) return s;

    await ensureLocalSarabunFontsReady();
    const branchLabel = String(meta.officeTitle || meta.branch || 'การไฟฟ้าส่วนภูมิภาค (กฟภ.)').trim();
    const timeLabel = String(meta.timestampText || formatThaiWatermarkTimestamp()).trim();
    const gpsLabel = String(meta.gpsText || meta.locationText || '').replace(/\s+/g, ' ').trim().slice(0, 78);

    return new Promise((resolve) => {
      const img = new root.Image();
      const timer = setTimeout(() => resolve(s), 3000);
      img.onerror = () => {
        clearTimeout(timer);
        resolve(s);
      };
      img.onload = () => {
        clearTimeout(timer);
        try {
          const w = img.naturalWidth || img.width || 1000;
          const h = img.naturalHeight || img.height || 750;
          const c = root.document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          const scale = Math.max(0.75, Math.min(2.2, Math.min(w, h) / 720));
          const fontPx1 = Math.round(17 * scale);
          const fontPx2 = Math.round(15 * scale);
          const padX = Math.round(14 * scale);
          const padY = Math.round(10 * scale);
          const line1 = `⚡ ${branchLabel} · ${timeLabel}`;
          const line2 = gpsLabel ? `📍 ${gpsLabel}` : '';

          ctx.font = `700 ${fontPx1}px "Sarabun", sans-serif`;
          const w1 = ctx.measureText(line1).width;
          ctx.font = `600 ${fontPx2}px "Sarabun", sans-serif`;
          const w2 = line2 ? ctx.measureText(line2).width : 0;

          const boxW = Math.min(w - 20, Math.ceil(Math.max(w1, w2) + padX * 2));
          const boxH = Math.ceil(padY * 2 + fontPx1 + (line2 ? fontPx2 + Math.round(6 * scale) : 0));
          const bx = Math.max(10, w - boxW - Math.round(14 * scale));
          const by = Math.max(10, h - boxH - Math.round(14 * scale));

          ctx.save();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
          ctx.beginPath();
          const r = Math.round(10 * scale);
          ctx.moveTo(bx + r, by);
          ctx.lineTo(bx + boxW - r, by);
          ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + r);
          ctx.lineTo(bx + boxW, by + boxH - r);
          ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH);
          ctx.lineTo(bx + r, by + boxH);
          ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - r);
          ctx.lineTo(bx, by + r);
          ctx.quadraticCurveTo(bx, by, bx + r, by);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
          ctx.lineWidth = Math.max(1, Math.round(1.5 * scale));
          ctx.stroke();

          ctx.textBaseline = 'top';
          ctx.font = `700 ${fontPx1}px "Sarabun", sans-serif`;
          ctx.fillStyle = '#fde047';
          ctx.fillText(line1, bx + padX, by + padY, boxW - padX * 2);

          if (line2) {
            ctx.font = `600 ${fontPx2}px "Sarabun", sans-serif`;
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(line2, bx + padX, by + padY + fontPx1 + Math.round(5 * scale), boxW - padX * 2);
          }
          ctx.restore();

          resolve(c.toDataURL('image/jpeg', 0.9));
        } catch (_e) {
          resolve(s);
        }
      };
      img.src = s;
    });
  }

  // ============================================================================
  // 5) Cross-Document Handoff: Damage Consent <-> Incident Report [ข้อ 1]
  // ============================================================================
  function convertConsentToIncidentDraft(consentRecord, consentPhotos = []) {
    const f = consentRecord?.form || consentRecord || {};
    const dt = String(f.incidentDateTime || '').trim();
    const docDate = [f.docDay, f.docMonth, f.docYear].filter(Boolean).join(' ') || '';
    const fullName = String(f.fullName || '').trim();
    const vehicleInfo = [
      f.vehicleBrand ? `รถยนต์ยี่ห้อ ${f.vehicleBrand}` : '',
      f.vehiclePlate ? `หมายเลขทะเบียน ${f.vehiclePlate}` : ''
    ].filter(Boolean).join(' ');
    const actionDesc = String(f.incidentActionDesc || 'เกิดอุบัติเหตุยานพาหนะเฉี่ยวชนทรัพย์สินของการไฟฟ้าส่วนภูมิภาค').trim();
    const propDesc = String(f.propertyDamageDesc || f.damageSummaryResult || 'เสาไฟฟ้าและอุปกรณ์ระบบจำหน่ายชำรุดเสียหาย').trim();
    const amountNum = String(f.propertyDamageAmount || '').trim();
    const amountTxt = String(f.propertyDamageAmountText || '').trim();

    const causeLines = [
      dt ? `เนื่องจากเมื่อ ${dt}` : (docDate ? `เนื่องจากวันที่ ${docDate}` : 'เนื่องจากเกิดอุบัติเหตุรถยนต์เฉี่ยวชนทรัพย์สิน กฟภ.'),
      `${fullName ? `${fullName} (${f.actorRole || 'ผู้ขับขี่'}) ` : ''}${vehicleInfo ? `ขับขี่${vehicleInfo} ` : ''}${actionDesc}`.trim(),
      `ส่งผลให้${propDesc} กระแสไฟฟ้าขัดข้องในบริเวณดังกล่าว`
    ].filter(Boolean);

    const locText = String(f.incidentLocation || '').trim();
    const locationFormatted = locText
      ? (/^บริเวณ/.test(locText) ? locText : `บริเวณ ${locText}`)
      : `บริเวณพื้นที่รับผิดชอบ ${f.officeHeaderTitle || f.ownerGroup || 'กฟภ.'}`;

    const actionLines = [
      'ดำเนินการ',
      '-ตรวจสอบความปลอดภัยและปลดสวิตช์ตัดตอนแยกจุดเกิดเหตุออกจากระบบจำหน่าย',
      `-ตรวจสอบความเสียหายเบื้องต้น: ${propDesc}`,
      `-จัดทำหนังสือยินยอมชดใช้ค่าเสียหายกับ${fullName || 'คู่กรณี'}${amountNum ? ` ประเมินค่าเสียหายเบื้องต้น ${amountNum} บาท${amountTxt ? ` (${amountTxt})` : ''}` : ' เรียบร้อยแล้ว'}`,
      '-ดำเนินการซ่อมแซมระบบจำหน่ายและจ่ายกระแสไฟฟ้าคืนเข้าสู่ระบบตามปกติ'
    ];

    const photos = (Array.isArray(consentPhotos) ? consentPhotos : [])
      .filter((p) => p && (p.dataUrl || p.thumbDataUrl))
      .slice(0, 5)
      .map((p, idx) => ({
        id: `ir_from_dc_${Date.now()}_${idx}`,
        dataUrl: String(p.dataUrl || p.thumbDataUrl || ''),
        caption: String(p.caption || `ภาพประกอบเหตุชนเสา/ทรัพย์สิน รูปที่ ${idx + 1}`),
        driveFileId: String(p.driveFileId || '')
      }));

    return {
      subject: 'รายงานเหตุการณ์อุบัติเหตุเฉี่ยวชนทรัพย์สิน กฟภ. และกระแสไฟฟ้าขัดข้อง',
      docDate,
      workDate: docDate,
      causeText: causeLines.join('\n'),
      locationText: locationFormatted,
      actionText: actionLines.join('\n'),
      reporterName: String(f.witness1Name || '').trim(),
      photos
    };
  }

  function convertIncidentToConsentDraft(incidentRecord, incidentPhotos = []) {
    const f = incidentRecord?.form || incidentRecord || {};
    const cause = String(f.causeText || f.cause || '').trim();
    const loc = String(f.locationText || f.location || '').replace(/^บริเวณ\s*/, '').trim();
    const workDate = String(f.workDate || f.docDate || '').trim();
    const timeMatch = cause.match(/เวลา(?:ประมาณ)?\s*([0-2]?\d[.:][0-5]\d)\s*น\.?/);
    const incidentDateTime = [workDate, timeMatch ? `เวลา ${timeMatch[1].replace(':', '.')} น.` : ''].filter(Boolean).join(' ');

    const plateMatch = cause.match(/(?:ทะเบียน|หมายเลขทะเบียน)\s*((?:\d\s*)?[ก-ฮA-Za-z0-9]{1,3}\s*[- ]?\s*\d{1,4}(?:\s+(?!เฉี่ยว|ชน|เสียหลัก|พลิก|ตก|ทับ|ทำให้|เกิด|บริเวณ|ขับ)[ก-๙]{2,22})?)/);
    const singleLineCause = cause.replace(/\s+/g, ' ').trim();

    const photos = (Array.isArray(incidentPhotos) ? incidentPhotos : [])
      .filter((p) => p && (p.dataUrl || p.thumbDataUrl))
      .slice(0, 6)
      .map((p, idx) => ({
        id: `dc_from_ir_${Date.now()}_${idx}`,
        dataUrl: String(p.dataUrl || p.thumbDataUrl || ''),
        caption: String(p.caption || `ภาพความเสียหายหน้างาน รูปที่ ${idx + 1}`),
        driveFileId: String(p.driveFileId || '')
      }));

    return {
      incidentLocation: loc,
      incidentDateTime,
      incidentActionDesc: singleLineCause
        ? singleLineCause.slice(0, 220)
        : 'ขับขี่ยานพาหนะเฉี่ยวชนเสาไฟฟ้าและอุปกรณ์ระบบจำหน่ายของการไฟฟ้าส่วนภูมิภาค',
      damageSummaryResult: 'ทรัพย์สินของการไฟฟ้าส่วนภูมิภาคได้รับความเสียหาย',
      vehiclePlate: plateMatch ? plateMatch[1].trim() : '',
      witness1Name: String(f.reporterName || '').trim(),
      photos
    };
  }

  function listCrossDocumentRecords(sourceDocType, storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return [];
    const isDc = sourceDocType === 'dc';
    const metaKey = isDc ? 'elec_damage_consents_meta_v1' : 'elec_incident_reports_meta_v1';
    const draftKey = isDc ? 'elec_damage_consent_draft_v1' : 'elec_incident_report_draft_v1';
    const shardPrefix = isDc ? '__SYSTEM_DAMAGE_CONSENT__' : '__SYSTEM_INCIDENT_REPORTS__';
    const byId = new Map();

    const addRec = (r) => {
      if (!r || typeof r !== 'object' || r._deleted || !r.id) return;
      const id = String(r.id).trim();
      if (!id) return;
      const ts = Number(r.updatedAtMs || r.updatedAt || r.createdAt || 0) || 0;
      const prev = byId.get(id);
      if (!prev || ts >= (Number(prev.updatedAtMs || prev.updatedAt || 0) || 0)) {
        byId.set(id, r);
      }
    };

    try {
      const arr = JSON.parse(st.getItem(metaKey) || '[]');
      if (Array.isArray(arr)) arr.forEach(addRec);
    } catch (_e) {}

    try {
      const locMap = JSON.parse(st.getItem('elec_tech_locations_map') || '{}');
      if (locMap && typeof locMap === 'object') {
        Object.keys(locMap).forEach((k) => {
          if (!String(k).startsWith(shardPrefix)) return;
          const entry = locMap[k];
          const rawJson = entry?.recordsJson;
          let recs = Array.isArray(entry?.records) ? entry.records : [];
          if (typeof rawJson === 'string' && rawJson.trim()) {
            try {
              const p = JSON.parse(rawJson);
              recs = Array.isArray(p) ? p : (Array.isArray(p?.records) ? p.records : recs);
            } catch (_e) {}
          }
          recs.forEach(addRec);
        });
      }
    } catch (_e) {}

    const list = Array.from(byId.values()).sort(
      (a, b) => (Number(b?.updatedAtMs || b?.updatedAt || 0) || 0) - (Number(a?.updatedAtMs || a?.updatedAt || 0) || 0)
    );

    try {
      const draftRaw = JSON.parse(st.getItem(draftKey) || 'null');
      const df = draftRaw?.form || draftRaw;
      if (df && typeof df === 'object') {
        const hasContent = isDc
          ? Boolean(df.fullName || df.incidentLocation || df.propertyDamageDesc || df.vehiclePlate)
          : Boolean(df.causeText || df.locationText || df.actionText);
        if (hasContent) {
          list.unshift({
            ...df,
            id: isDc ? '__active_consent_draft__' : '__active_draft__',
            __isLiveDraft: true
          });
        }
      }
    } catch (_e) {}

    return list.slice(0, 40);
  }

  async function loadCrossDocumentPhotos(sourceDocType, recordId, recordMeta = null) {
    const cleanId = String(recordId || '').trim();
    if (!cleanId) return [];
    const isDc = sourceDocType === 'dc';
    const dbName = isDc ? 'pea_damage_consents_media_v1' : 'pea_incident_reports_media_v1';
    const storeName = isDc ? 'consent_photos' : 'report_photos';
    const fbKey = isDc ? 'elec_damage_consents_photos_fb_v1' : 'elec_incident_reports_photos_fb_v1';

    let idb = null;
    try {
      idb = root.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    } catch (_e) {}

    if (idb && typeof idb.open === 'function') {
      const fromIdb = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => {
          if (done) return;
          done = true;
          resolve(v);
        };
        const timer = setTimeout(() => finish(null), 1800);
        try {
          const req = idb.open(dbName, 1);
          req.onupgradeneeded = (ev) => {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
          };
          req.onerror = () => { clearTimeout(timer); finish(null); };
          req.onsuccess = (ev) => {
            try {
              const db = ev.target.result;
              if (!db.objectStoreNames.contains(storeName)) {
                try { db.close(); } catch (_e) {}
                clearTimeout(timer);
                finish(null);
                return;
              }
              const tx = db.transaction(storeName, 'readonly');
              const g = tx.objectStore(storeName).get(cleanId);
              g.onsuccess = () => {
                try { db.close(); } catch (_e) {}
                clearTimeout(timer);
                finish(Array.isArray(g.result) ? g.result : null);
              };
              g.onerror = () => {
                try { db.close(); } catch (_e) {}
                clearTimeout(timer);
                finish(null);
              };
            } catch (_e) {
              clearTimeout(timer);
              finish(null);
            }
          };
        } catch (_e) {
          clearTimeout(timer);
          finish(null);
        }
      });
      if (Array.isArray(fromIdb) && fromIdb.length > 0) return fromIdb;
    }

    try {
      const fbMap = JSON.parse((root.localStorage && root.localStorage.getItem(fbKey)) || '{}');
      if (Array.isArray(fbMap?.[cleanId]) && fbMap[cleanId].length > 0) {
        return fbMap[cleanId];
      }
    } catch (_e) {}

    if (Array.isArray(recordMeta?.photos) && recordMeta.photos.length > 0) {
      return recordMeta.photos;
    }
    if (Array.isArray(recordMeta?.photoCloudRefs) && recordMeta.photoCloudRefs.length > 0) {
      return recordMeta.photoCloudRefs
        .filter((r) => r && (r.thumbDataUrl || r.dataUrl))
        .map((r, i) => ({
          id: r.id || `cloud_${i}`,
          dataUrl: String(r.dataUrl || r.thumbDataUrl || ''),
          thumbDataUrl: String(r.thumbDataUrl || ''),
          driveFileId: String(r.driveFileId || ''),
          caption: String(r.caption || '')
        }));
    }
    return [];
  }

  // ============================================================================
  // 6) Standard PEA Pole/Equipment Presets & Material Puller [ข้อ 7]
  // ============================================================================
  const PEA_DAMAGE_PRESET_PACKAGES = Object.freeze([
    {
      id: 'pole_9m_lv',
      label: '⚡ เสา คอร. 8-9 ม. (ระบบแรงต่ำ) 1 ต้น',
      desc: 'เสาไฟฟ้า คอร. ขนาด 9 เมตร ชำรุด 1 ต้น พร้อมแร็คแรงต่ำ ลูกถ้วย สายไฟ และค่าแรงรื้อถอน-ปักแซม',
      estimateBaht: '25000'
    },
    {
      id: 'pole_12m_hv',
      label: '⚡ เสา คอร. 12 ม. (ระบบแรงสูง 22 kV) 1 ต้น',
      desc: 'เสาไฟฟ้า คอร. ขนาด 12 เมตร ชำรุด 1 ต้น พร้อมคอนสาย ลูกถ้วยไลน์โพสท์ สายแรงสูง และค่าแรงรื้อถอน-ปักแซม',
      estimateBaht: '65000'
    },
    {
      id: 'pole_12m_2poles',
      label: '⚡ เสา คอร. 12 ม. หัก 2 ต้น + อุปกรณ์ประกอบ',
      desc: 'เสาไฟฟ้า คอร. ขนาด 12 เมตร ชำรุด 2 ต้น พร้อมชุดคอนสาย ลูกถ้วย อุปกรณ์ป้องกัน สายจำหน่าย และค่าแรงปักแซม',
      estimateBaht: '135000'
    },
    {
      id: 'pole_14m_main',
      label: '⚡ เสา คอร. 14 ม. สายเมนหลัก + ชุดป้องกัน',
      desc: 'เสาไฟฟ้า คอร. ขนาด 14 เมตร ชำรุด 1 ต้น พร้อมชุดคอนแรงสูง ดรอพเอาท์ฟิวส์คัทเอาท์ ล่อฟ้า และค่าแรงรื้อถอน-ปักแซม',
      estimateBaht: '110000'
    },
    {
      id: 'meter_service_drop',
      label: '🔌 ชุดมิเตอร์ + สายเมนบริการ/สลิงยึดเสา',
      desc: 'เครื่องวัดหน่วยไฟฟ้า (มิเตอร์) พร้อมสายบริการแรงต่ำ ชุดยึดสลิง (Guy) และค่าแรงดำเนินการแก้ไข',
      estimateBaht: '8500'
    },
    {
      id: 'transformer_set',
      label: '🏭 ชุดหม้อแปลงจำหน่าย + เสาและชุดป้องกัน',
      desc: 'หม้อแปลงจำหน่ายไฟฟ้า พร้อมเสา คอร. ดรอพเอาท์ฟิวส์คัทเอาท์ กับดักเสิร์จแรงสูง และค่าแรงติดตั้งทดสอบ',
      estimateBaht: '350000'
    }
  ]);

  function formatMaterialsArrayToText(mats) {
    if (!mats) return '';
    if (typeof mats === 'string') return mats.trim();
    if (!Array.isArray(mats)) return '';
    return mats
      .map((m) => {
        if (!m) return '';
        if (typeof m === 'string') return m.trim();
        const name = String(m.name || m.materialName || m.title || m.code || '').trim();
        const qty = m.qty ?? m.quantity ?? m.amount ?? m.count ?? '';
        const unit = String(m.unit || '').trim();
        if (!name) return '';
        return qty ? `${name} จำนวน ${qty}${unit ? ' ' + unit : ' รายการ'}` : name;
      })
      .filter(Boolean)
      .join(', ');
  }

  function collectMaterialsFromJobsForConsent(storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return [];
    const results = [];
    const parseSafe = (k) => {
      try {
        return JSON.parse(st.getItem(k) || 'null');
      } catch (_e) {
        return null;
      }
    };
    const closedReg = parseSafe('elec_closed_jobs_registry') || {};
    const scanList = (arr, badge) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((j) => {
        if (!j || typeof j !== 'object') return;
        const id = String(j.id || j.jobId || j.dateTimeSaved || j.timestamp || '');
        const closedRep = (id && closedReg[id] && (closedReg[id].techReport || closedReg[id])) || null;
        const rep = j.techReport || closedRep || {};
        const matStr =
          formatMaterialsArrayToText(rep.materialsUsed || rep.materials || j.materialsUsed || j.materials) ||
          String(rep.materialsSummary || j.materialsSummary || '').trim();
        if (!matStr) return;
        const title = String(j.jobNo || j.circuit || j.area || j.location || j.issueType || badge).trim();
        results.push({
          id: id || `${badge}_${results.length}`,
          badge,
          title,
          date: String(j.reportDate || j.date || '').trim(),
          materialsText: matStr
        });
      });
    };
    scanList(parseSafe('elecReportsComplete_all'), 'รับแจ้ง');
    scanList(parseSafe('fault_reports_all'), 'TR/TL');
    return results.slice(0, 20);
  }

  // ============================================================================
  // 7) Claim & Payment Tracking Badges [ข้อ 12]
  // ============================================================================
  const CLAIM_STATUS_META = Object.freeze({
    pending_estimate: {
      key: 'pending_estimate',
      label: '⏳ รอประเมินราคา',
      shortLabel: 'รอประเมิน',
      bg: '#fef3c7',
      fg: '#92400e',
      border: '#fcd34d'
    },
    invoiced_insurance: {
      key: 'invoiced_insurance',
      label: '📄 แจ้งหนี้/ส่งประกันแล้ว',
      shortLabel: 'ส่งประกัน/แจ้งหนี้',
      bg: '#dbeafe',
      fg: '#1e40af',
      border: '#93c5fd'
    },
    paid_closed: {
      key: 'paid_closed',
      label: '✅ ชำระเงินครบแล้ว',
      shortLabel: 'ชำระครบแล้ว',
      bg: '#dcfce7',
      fg: '#166534',
      border: '#86efac'
    },
    overdue_legal: {
      key: 'overdue_legal',
      label: '⚠️ ค้างชำระ/ส่งนิติกร',
      shortLabel: 'ค้างชำระ/นิติกร',
      bg: '#fee2e2',
      fg: '#991b1b',
      border: '#fca5a5'
    }
  });

  function normalizeClaimStatus(raw) {
    const s = String(raw || '').trim();
    return CLAIM_STATUS_META[s] ? s : 'pending_estimate';
  }

  function getClaimStatusMeta(raw) {
    return CLAIM_STATUS_META[normalizeClaimStatus(raw)];
  }

  // ============================================================================
  // 8) Duty Roster Active-Shift Staff Suggestions [ข้อ 13]
  // ============================================================================
  function detectCurrentPeaShiftCode(dateOpt) {
    const d = dateOpt instanceof Date ? dateOpt : new Date();
    const mins = d.getHours() * 60 + d.getMinutes();
    if (mins >= 30 && mins < 8 * 60 + 30) return '1';
    if (mins >= 8 * 60 + 30 && mins < 16 * 60 + 30) return '2';
    return '3';
  }

  function getActiveShiftStaffSuggestions(branchOpt, storageOpt, dateOpt) {
    const st = storageOpt || root.localStorage;
    const now = dateOpt instanceof Date ? dateOpt : new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dateIso = `${yyyy}-${mm}-${dd}`;
    const shiftCode = detectCurrentPeaShiftCode(now);
    const out = [];
    const seen = new Set();
    const pushName = (n, roleHint) => {
      const clean = String(n || '').replace(/::+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean || clean === '-' || seen.has(clean)) return;
      seen.add(clean);
      out.push({ name: clean, roleHint: roleHint || 'ช่างเข้าเวร' });
    };

    if (st) {
      try {
        const branch = String(
          branchOpt ||
          st.getItem('elec_app_current_group') ||
          st.getItem('elec_last_logged_group_name') ||
          'กฟส.บึง'
        ).trim();
        const allMap = JSON.parse(st.getItem('elec_duty_roster_schedules_v1') || '{}');
        const branchRoster = allMap[branch] || allMap[Object.keys(allMap)[0] || ''] || null;
        const dayEntry = branchRoster?.days?.[dateIso] || null;
        const shiftEntry = dayEntry?.[shiftCode] || dayEntry?.['2'] || dayEntry?.['1'] || dayEntry?.['3'] || null;
        if (shiftEntry) {
          (shiftEntry.eoNames || []).forEach((n) => pushName(n, `EO กะ ${shiftCode}`));
          (shiftEntry.repairNames || []).forEach((n) => pushName(n, `แก้ไฟ กะ ${shiftCode}`));
          (shiftEntry.supervisorNames || []).forEach((n) => pushName(n, `หัวหน้าเวร กะ ${shiftCode}`));
        }
        if (out.length < 4) {
          const accs = JSON.parse(st.getItem('elec_user_accounts') || '[]');
          accs.forEach((a) => {
            const disp = String(a?.displayName || '').trim();
            const usr = String(a?.username || '').trim();
            if (branch && usr && !usr.includes(branch) && a?.role !== 'admin') return;
            pushName(disp || usr.split(/\s+/)[0], 'พนักงานสาขา');
          });
        }
      } catch (_e) {}
    }
    return { dateIso, shiftCode, staff: out.slice(0, 10) };
  }

  // ============================================================================
  // 9) Pure-JS Native .xlsx (OpenXML PKZIP) Monthly Register Exporter [ข้อ 8]
  // ============================================================================
  const ZIP_CRC32_TABLE = (function () {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32Bytes(u8) {
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
      crc = ZIP_CRC32_TABLE[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoredZipBytes(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const f of files) {
      const nameBytes = utf8ToBytes(f.path);
      const dataBytes = f.data instanceof Uint8Array ? f.data : utf8ToBytes(f.data);
      const crc = crc32Bytes(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(8, 0, true);
      ldv.setUint16(10, 0, true);
      ldv.setUint16(12, 0x5997, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, dataBytes.length, true);
      ldv.setUint32(22, dataBytes.length, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, 0, true);
      cdv.setUint16(14, 0x5997, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, dataBytes.length, true);
      cdv.setUint32(24, dataBytes.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      localParts.push(lh, dataBytes);
      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    let centralLen = 0;
    centralParts.forEach((c) => { centralLen += c.length; });
    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, centralLen, true);
    edv.setUint32(16, offset, true);

    const out = new Uint8Array(offset + centralLen + 22);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  function escapeXml(val) {
    return String(val ?? '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colIdxToRef(idx) {
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function buildNativeXlsxBytes(sheetName, rowsAoA, colWidths = []) {
    const cleanSheet = String(sheetName || 'ทะเบียนคุม').replace(/[\\/?*[\]:]+/g, ' ').trim().slice(0, 31) || 'Sheet1';
    const colsXml = colWidths.length
      ? '<cols>' + colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 18}" customWidth="1"/>`).join('') + '</cols>'
      : '';
    const rowsXml = (Array.isArray(rowsAoA) ? rowsAoA : [])
      .map((row, rIdx) => {
        const cells = (Array.isArray(row) ? row : [])
          .map((cell, cIdx) => {
            const ref = `${colIdxToRef(cIdx)}${rIdx + 1}`;
            const styleAttr = rIdx === 0 ? ' s="1"' : '';
            if (typeof cell === 'number' && Number.isFinite(cell)) {
              return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
      })
      .join('');

    const files = [
      {
        path: '[Content_Types].xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>'
      },
      {
        path: '_rels/.rels',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        path: 'xl/workbook.xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          `<sheets><sheet name="${escapeXml(cleanSheet)}" sheetId="1" r:id="rId1"/></sheets>` +
          '</workbook>'
      },
      {
        path: 'xl/_rels/workbook.xml.rels',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>'
      },
      {
        path: 'xl/styles.xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<fonts count="2">' +
          '<font><sz val="11"/><name val="Sarabun"/></font>' +
          '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Sarabun"/></font>' +
          '</fonts>' +
          '<fills count="3">' +
          '<fill><patternFill patternType="none"/></fill>' +
          '<fill><patternFill patternType="gray125"/></fill>' +
          '<fill><patternFill patternType="solid"><fgColor rgb="FF581C87"/></patternFill></fill>' +
          '</fills>' +
          '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="2">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
          '</cellXfs>' +
          '</styleSheet>'
      },
      {
        path: 'xl/worksheets/sheet1.xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          colsXml +
          `<sheetData>${rowsXml}</sheetData>` +
          '</worksheet>'
      }
    ];

    return buildStoredZipBytes(files);
  }

  function triggerBinaryFileDownload(bytes, fileName, mimeType) {
    if (!root.document || typeof Blob !== 'function' || !root.URL?.createObjectURL) return false;
    const blob = new Blob([bytes], { type: mimeType });
    const url = root.URL.createObjectURL(blob);
    const a = root.document.createElement('a');
    a.href = url;
    a.download = fileName;
    root.document.body.appendChild(a);
    a.click();
    root.document.body.removeChild(a);
    setTimeout(() => root.URL.revokeObjectURL(url), 5000);
    return true;
  }

  function buildDamageConsentRegisterRows(records) {
    const header = [
      'ลำดับ',
      'วันที่ทำหนังสือ',
      'หัวกระดาษ กฟภ.',
      'สังกัดผู้บันทึก',
      'ชื่อผู้ยินยอมชดใช้',
      'เลขบัตรประชาชน',
      'ในฐานะ',
      'ยี่ห้อรถ / ทะเบียนรถ',
      'วันเวลาเกิดเหตุ',
      'สถานที่เกิดเหตุ',
      'รายการทรัพย์สินเสียหาย (ข้อ ๑)',
      'ยอดค่าเสียหาย (บาท)',
      'ค่าสินไหม (บาท)',
      'สถานะเคลม/ชำระเงิน',
      'เลขอ้างอิงเคลม/ใบเสร็จ',
      'พยาน ๑ / พยาน ๒',
      'จำนวนรูปแนบ',
      'ผู้บันทึก/แก้ไขล่าสุด'
    ];
    const rows = [header];
    let totalDamage = 0;
    (Array.isArray(records) ? records : []).forEach((rec, idx) => {
      const f = rec?.form || rec || {};
      const dmgNum = parseFloat(toArabicDigits(String(f.propertyDamageAmount || '')).replace(/,/g, ''));
      const compNum = parseFloat(toArabicDigits(String(f.compensationAmount || '')).replace(/,/g, ''));
      if (Number.isFinite(dmgNum)) totalDamage += dmgNum;
      const claimMeta = getClaimStatusMeta(f.claimStatus || rec?.claimStatus);
      rows.push([
        idx + 1,
        [f.docDay, f.docMonth, f.docYear].filter(Boolean).join(' '),
        String(f.officeHeaderTitle || f.officeGroupPreset || f.ownerGroup || ''),
        String(rec?.ownerGroup || f.ownerGroup || ''),
        String(f.fullName || ''),
        String(f.citizenId || ''),
        String(f.actorRole || ''),
        [f.vehicleBrand, f.vehiclePlate].filter(Boolean).join(' / '),
        String(f.incidentDateTime || ''),
        String(f.incidentLocation || ''),
        String(f.propertyDamageDesc || ''),
        Number.isFinite(dmgNum) ? dmgNum : String(f.propertyDamageAmount || ''),
        Number.isFinite(compNum) ? compNum : String(f.compensationAmount || ''),
        claimMeta.shortLabel,
        String(f.claimRefNote || rec?.claimRefNote || ''),
        [f.witness1Name, f.witness2Name].filter(Boolean).join(' / '),
        Number(rec?.photoCount || f.photoCount || (rec?.photos || []).length || 0),
        String(rec?.updatedBy || rec?.createdBy || '')
      ]);
    });
    rows.push([
      '', '', '', '', '', '', '', '', '', '',
      'รวมยอดประเมินค่าเสียหายทั้งหมด',
      totalDamage,
      '', '', '', '', '', ''
    ]);
    return rows;
  }

  function exportDamageConsentRegisterXlsx(records, branchLabel = 'กฟภ.') {
    const rows = buildDamageConsentRegisterRows(records);
    const bytes = buildNativeXlsxBytes(
      'ทะเบียนหนังสือยินยอม',
      rows,
      [7, 16, 28, 14, 22, 18, 14, 20, 20, 32, 34, 16, 14, 18, 20, 24, 12, 18]
    );
    const d = new Date();
    const fn = `ทะเบียนคุมหนังสือยินยอมชดใช้_${String(branchLabel || 'PEA').replace(/[^\u0E00-\u0E7Fa-zA-Z0-9._-]+/g, '_')}_${d.getFullYear() + 543}-${String(d.getMonth() + 1).padStart(2, '0')}.xlsx`;
    triggerBinaryFileDownload(bytes, fn, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return { fileName: fn, byteLength: bytes.length, rowCount: rows.length - 2 };
  }

  function buildIncidentReportRegisterRows(records) {
    const header = [
      'ลำดับ',
      'วันที่รายงาน',
      'วันที่ปฏิบัติงาน',
      'ช่วงเวลา',
      'ส่วนราชการ / สังกัด',
      'เรื่อง',
      'สาเหตุ (ช่องที่ 1)',
      'สถานที่เกิดเหตุ (ช่องที่ 2)',
      'การแก้ไข (ช่องที่ 3)',
      'ผู้รายงาน / ตำแหน่ง',
      'จำนวนรูปแนบ'
    ];
    const rows = [header];
    (Array.isArray(records) ? records : []).forEach((rec, idx) => {
      const f = rec?.form || rec || {};
      rows.push([
        idx + 1,
        String(f.docDate || ''),
        String(f.workDate || ''),
        String(f.workTimeRange || ''),
        String(f.department || rec?.ownerGroup || ''),
        String(f.subject || f.subjectText || ''),
        String(f.causeText || f.cause || '').replace(/\r?\n/g, ' | '),
        String(f.locationText || f.location || '').replace(/\r?\n/g, ' | '),
        String(f.actionText || f.action || '').replace(/\r?\n/g, ' | '),
        [f.reporterName, f.reporterRole].filter(Boolean).join(' / '),
        Number(rec?.photoCount || f.photoCount || (rec?.photos || []).length || 0)
      ]);
    });
    return rows;
  }

  function exportIncidentReportRegisterXlsx(records, branchLabel = 'กฟภ.') {
    const rows = buildIncidentReportRegisterRows(records);
    const bytes = buildNativeXlsxBytes(
      'ทะเบียนใบรายงานเหตุการณ์',
      rows,
      [7, 15, 15, 16, 22, 30, 42, 34, 44, 24, 12]
    );
    const d = new Date();
    const fn = `ทะเบียนคุมใบรายงานเหตุการณ์_${String(branchLabel || 'PEA').replace(/[^\u0E00-\u0E7Fa-zA-Z0-9._-]+/g, '_')}_${d.getFullYear() + 543}-${String(d.getMonth() + 1).padStart(2, '0')}.xlsx`;
    triggerBinaryFileDownload(bytes, fn, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return { fileName: fn, byteLength: bytes.length, rowCount: rows.length - 1 };
  }

  // ============================================================================
  // 10) Auto-Archive Shards by Year / Quarter [ข้อ 4]
  // ============================================================================
  function getRecordTimestampMs(rec, fallbackNow = 0) {
    return Number(rec?.updatedAtMs || rec?.updatedAt || rec?.createdAtMs || rec?.createdAt || fallbackNow) || fallbackNow;
  }

  function getYearQuarterBucketFromRecord(rec) {
    const ts = getRecordTimestampMs(rec, Date.now());
    const d = new Date(ts);
    const by = d.getFullYear() + 543;
    const q = Math.floor(d.getMonth() / 3) + 1;
    return `${by}_Q${q}`;
  }

  function archiveOldRecordsForDocType(docType, recordsArr, options = {}) {
    const st = options.storage || root.localStorage;
    if (!st || !Array.isArray(recordsArr)) return { active: recordsArr || [], archivedCount: 0, buckets: [] };
    const keepActiveMax = Number(options.keepActiveMax) > 0 ? Number(options.keepActiveMax) : 80;
    const cutoffAgeMs = Number(options.cutoffAgeMs) > 0 ? Number(options.cutoffAgeMs) : 90 * 86400 * 1000;
    const forceOlderThanDays = options.forceArchiveOlderThanDays;
    const effectiveCutoffMs = Number.isFinite(forceOlderThanDays) ? forceOlderThanDays * 86400 * 1000 : cutoffAgeMs;

    const sorted = recordsArr.slice().sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a));
    if (sorted.length <= keepActiveMax && !Number.isFinite(forceOlderThanDays)) {
      return { active: sorted, archivedCount: 0, buckets: listArchiveBuckets(docType, st) };
    }

    const prefix = docType === 'dc' ? 'elec_dc_archive_' : 'elec_ir_archive_';
    const idxKey = docType === 'dc' ? DC_ARCHIVE_INDEX_KEY : IR_ARCHIVE_INDEX_KEY;
    const now = Date.now();
    const active = [];
    const bucketMap = new Map();

    sorted.forEach((rec, i) => {
      if (rec?._deleted) {
        active.push(rec);
        return;
      }
      const age = now - getRecordTimestampMs(rec, now);
      const shouldArchive = Number.isFinite(forceOlderThanDays)
        ? age >= effectiveCutoffMs && i >= 3
        : (i >= keepActiveMax || (sorted.length > keepActiveMax && age >= effectiveCutoffMs));
      if (!shouldArchive) {
        active.push(rec);
        return;
      }
      const bKey = getYearQuarterBucketFromRecord(rec);
      if (!bucketMap.has(bKey)) bucketMap.set(bKey, []);
      bucketMap.get(bKey).push(rec);
    });

    let archivedCount = 0;
    let bucketList = listArchiveBuckets(docType, st);
    for (const [bKey, items] of bucketMap.entries()) {
      const storageKey = prefix + bKey;
      let existing = [];
      try {
        existing = JSON.parse(st.getItem(storageKey) || '[]');
        if (!Array.isArray(existing)) existing = [];
      } catch (_e) { existing = []; }
      const mergedMap = new Map();
      existing.forEach((r) => { if (r?.id) mergedMap.set(String(r.id), r); });
      items.forEach((r) => { if (r?.id) mergedMap.set(String(r.id), r); });
      const mergedArr = Array.from(mergedMap.values()).sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a));
      try {
        st.setItem(storageKey, JSON.stringify(mergedArr));
        archivedCount += items.length;
        if (!bucketList.includes(bKey)) bucketList.push(bKey);
      } catch (_e) {}
    }
    bucketList.sort().reverse();
    try {
      st.setItem(idxKey, JSON.stringify(bucketList));
    } catch (_e) {}
    return { active, archivedCount, buckets: bucketList };
  }

  function listArchiveBuckets(docType, storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return [];
    const idxKey = docType === 'dc' ? DC_ARCHIVE_INDEX_KEY : IR_ARCHIVE_INDEX_KEY;
    try {
      const arr = JSON.parse(st.getItem(idxKey) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_e) {
      return [];
    }
  }

  function loadArchivedRecordsForDocType(docType, bucketName = '', storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return [];
    const prefix = docType === 'dc' ? 'elec_dc_archive_' : 'elec_ir_archive_';
    const buckets = bucketName ? [bucketName] : listArchiveBuckets(docType, st);
    const out = [];
    buckets.forEach((b) => {
      try {
        const arr = JSON.parse(st.getItem(prefix + b) || '[]');
        if (Array.isArray(arr)) {
          arr.forEach((r) => out.push({ ...r, __archiveBucket: b }));
        }
      } catch (_e) {}
    });
    return out;
  }

  function removeRecordFromArchives(docType, recordId, storageOpt) {
    const st = storageOpt || root.localStorage;
    const cleanId = String(recordId || '').trim();
    if (!st || !cleanId) return 0;
    const prefix = docType === 'dc' ? 'elec_dc_archive_' : 'elec_ir_archive_';
    const idxKey = docType === 'dc' ? DC_ARCHIVE_INDEX_KEY : IR_ARCHIVE_INDEX_KEY;
    const buckets = listArchiveBuckets(docType, st);
    if (!buckets.length) return 0;
    let removedCount = 0;
    const remainingBuckets = [];
    buckets.forEach((b) => {
      const storageKey = prefix + b;
      try {
        const arr = JSON.parse(st.getItem(storageKey) || '[]');
        if (!Array.isArray(arr)) return;
        const filtered = arr.filter((r) => String(r?.id || '') !== cleanId);
        if (filtered.length !== arr.length) {
          removedCount += arr.length - filtered.length;
          if (filtered.length > 0) {
            st.setItem(storageKey, JSON.stringify(filtered));
            remainingBuckets.push(b);
          } else {
            st.removeItem(storageKey);
          }
        } else if (arr.length > 0) {
          remainingBuckets.push(b);
        }
      } catch (_e) {
        remainingBuckets.push(b);
      }
    });
    if (removedCount > 0) {
      try {
        if (remainingBuckets.length > 0) st.setItem(idxKey, JSON.stringify(remainingBuckets));
        else st.removeItem(idxKey);
      } catch (_e) {}
    }
    return removedCount;
  }

  // ============================================================================
  // 11) Optimistic Revision Conflict Guard [ข้อ 6]
  // ============================================================================
  function checkRecordRevisionConflict(editingId, baseUpdatedAt, latestRecordsList, currentUserName = '') {
    if (!editingId || !baseUpdatedAt || !Array.isArray(latestRecordsList)) {
      return { hasConflict: false };
    }
    const latest = latestRecordsList.find((r) => !r?._deleted && String(r?.id || '') === String(editingId));
    if (!latest) return { hasConflict: false };
    const latestTs = getRecordTimestampMs(latest, 0);
    const baseTs = Number(baseUpdatedAt || 0) || 0;
    if (latestTs > baseTs + 500) {
      const latestEditor = String(latest.updatedBy || latest.createdBy || '').trim();
      const me = String(currentUserName || '').trim();
      return {
        hasConflict: true,
        latestRecord: latest,
        latestUpdatedAt: latestTs,
        latestEditor: latestEditor || 'เครื่องอื่นในสาขา',
        sameUserOtherTab: Boolean(me && latestEditor && me === latestEditor)
      };
    }
    return { hasConflict: false };
  }

  function openRevisionConflictModal(conflictInfo = {}) {
    const doc = root.document;
    if (!doc || !doc.body) return Promise.resolve('overwrite');
    return new Promise((resolve) => {
      const prev = doc.getElementById('peaRevisionConflictModal');
      if (prev) prev.remove();
      const editor = String(conflictInfo.latestEditor || 'ผู้ใช้อีกเครื่อง');
      const timeStr = conflictInfo.latestUpdatedAt
        ? formatThaiWatermarkTimestamp(new Date(conflictInfo.latestUpdatedAt))
        : 'เมื่อสักครู่';
      const overlay = doc.createElement('div');
      overlay.id = 'peaRevisionConflictModal';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99995;background:rgba(15,23,42,0.62);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Sarabun",sans-serif;';
      overlay.innerHTML =
        '<div style="max-width:440px;width:100%;background:#ffffff;border-radius:16px;padding:20px;box-shadow:0 20px 45px rgba(15,23,42,0.32);border:1px solid #fde68a;">' +
          '<div style="font-size:16px;font-weight:700;color:#92400e;margin-bottom:8px;">⚠️ พบการแก้ไขเอกสารใบนี้จากเครื่องอื่น</div>' +
          `<div style="font-size:13.5px;color:#334155;line-height:1.55;margin-bottom:16px;">เอกสารใบนี้เพิ่งถูกบันทึกอัปเดตโดย <b>${escapeXml(editor)}</b> เมื่อ <b>${escapeXml(timeStr)}</b> เพื่อป้องกันข้อมูลทับกันโดยไม่ตั้งใจ กรุณาเลือกวิธีบันทึก:</div>` +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            '<button type="button" data-conf-choice="save_as_new" style="padding:10px 14px;border-radius:10px;border:none;background:#6d28d9;color:#ffffff;font-weight:700;font-size:13.5px;cursor:pointer;">➕ บันทึกแยกเป็นใบใหม่ (ปลอดภัย ไม่ทับข้อมูลล่าสุด)</button>' +
            '<button type="button" data-conf-choice="reload_latest" style="padding:10px 14px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-weight:700;font-size:13.5px;cursor:pointer;">🔄 โหลดข้อมูลล่าสุดของเครื่องอื่นมาดูก่อน</button>' +
            '<button type="button" data-conf-choice="overwrite" style="padding:9px 14px;border-radius:10px;border:1px solid #fca5a5;background:#fef2f2;color:#991b1b;font-weight:700;font-size:13px;cursor:pointer;">✅ ยืนยันบันทึกทับด้วยข้อมูลหน้าจอนี้</button>' +
            '<button type="button" data-conf-choice="cancel" style="padding:8px 14px;border-radius:10px;border:none;background:transparent;color:#64748b;font-size:12.5px;cursor:pointer;">ยกเลิก</button>' +
          '</div>' +
        '</div>';
      overlay.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest ? ev.target.closest('[data-conf-choice]') : null;
        if (!btn && ev.target !== overlay) return;
        const choice = btn ? btn.getAttribute('data-conf-choice') : 'cancel';
        overlay.remove();
        resolve(choice);
      });
      doc.body.appendChild(overlay);
    });
  }

  // ============================================================================
  // 12) Offline Photo Upload Queue Daemon [ข้อ 2]
  // ============================================================================
  const photoQueueHandlers = new Map();
  const photoQueueModuleLoaders = new Map();
  let flushingPhotoQueue = false;

  function readOfflinePhotoQueue(storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return [];
    try {
      const arr = JSON.parse(st.getItem(OFFLINE_PHOTO_QUEUE_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_e) {
      return [];
    }
  }

  function writeOfflinePhotoQueue(list, storageOpt) {
    const st = storageOpt || root.localStorage;
    if (!st) return;
    try {
      if (!list || list.length === 0) st.removeItem(OFFLINE_PHOTO_QUEUE_KEY);
      else st.setItem(OFFLINE_PHOTO_QUEUE_KEY, JSON.stringify(list.slice(-60)));
    } catch (_e) {}
  }

  function enqueueOfflinePhotoSync(item, storageOpt) {
    if (!item || !item.docType || !item.recordId) return false;
    const list = readOfflinePhotoQueue(storageOpt);
    const key = `${item.docType}:${item.recordId}`;
    const filtered = list.filter((x) => `${x?.docType}:${x?.recordId}` !== key);
    const resolvedGroup = String(item.ownerGroup || item.branch || '').trim();
    filtered.push({
      docType: String(item.docType),
      recordId: String(item.recordId),
      ownerGroup: resolvedGroup,
      branch: resolvedGroup,
      pendingCount: Number(item.pendingCount) || 1,
      queuedAt: Date.now()
    });
    writeOfflinePhotoQueue(filtered, storageOpt);
    return true;
  }

  function registerOfflinePhotoQueueHandler(docType, handlerFn) {
    if (docType && typeof handlerFn === 'function') {
      photoQueueHandlers.set(String(docType), handlerFn);
    }
  }

  function registerOfflinePhotoQueueModuleLoader(docType, loaderFn) {
    if (docType && typeof loaderFn === 'function') {
      photoQueueModuleLoaders.set(String(docType), loaderFn);
    }
  }

  async function flushOfflinePhotoSyncQueue(storageOpt) {
    if (flushingPhotoQueue) return { flushed: 0, remaining: readOfflinePhotoQueue(storageOpt).length };
    if (root.navigator && root.navigator.onLine === false) {
      return { flushed: 0, remaining: readOfflinePhotoQueue(storageOpt).length };
    }
    const queue = readOfflinePhotoQueue(storageOpt);
    if (!queue.length) return { flushed: 0, remaining: 0 };

    flushingPhotoQueue = true;
    const remaining = [];
    let flushed = 0;
    try {
      for (const job of queue) {
        const dt = String(job?.docType || '');
        if (!photoQueueHandlers.has(dt) && photoQueueModuleLoaders.has(dt)) {
          try {
            await photoQueueModuleLoaders.get(dt)(dt);
          } catch (_e) {}
        }
        const fn = photoQueueHandlers.get(dt);
        if (typeof fn !== 'function') {
          remaining.push(job);
          continue;
        }
        const normalizedJob = {
          ...job,
          ownerGroup: String(job?.ownerGroup || job?.branch || ''),
          branch: String(job?.branch || job?.ownerGroup || '')
        };
        try {
          const ok = await fn(normalizedJob);
          if (ok) flushed++;
          else remaining.push(normalizedJob);
        } catch (_e) {
          remaining.push(normalizedJob);
        }
      }
      writeOfflinePhotoQueue(remaining, storageOpt);
    } finally {
      flushingPhotoQueue = false;
    }
    return { flushed, remaining: remaining.length };
  }

  function startOfflinePhotoQueueDaemon() {
    if (!root.addEventListener || root.__peaOfflinePhotoDaemonStarted) return;
    root.__peaOfflinePhotoDaemonStarted = true;
    root.addEventListener('online', () => {
      setTimeout(() => { flushOfflinePhotoSyncQueue(); }, 1800);
    });
    if (root.document?.addEventListener) {
      root.document.addEventListener('visibilitychange', () => {
        if (!root.document.hidden && root.navigator?.onLine !== false) {
          setTimeout(() => { flushOfflinePhotoSyncQueue(); }, 2200);
        }
      });
    }
    if (root.navigator?.onLine !== false && readOfflinePhotoQueue().length > 0) {
      setTimeout(() => { flushOfflinePhotoSyncQueue(); }, 2400);
    }
  }

  // ============================================================================
  // 13) Direct Multi-Page JPEG Canvas -> PDF 1.4 Encoder (No html2pdf CDN!) [ข้อ 5]
  // ============================================================================
  function base64ToUint8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof Buffer === 'function') {
      return new Uint8Array(Buffer.from(clean, 'base64'));
    }
    const bin = root.atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function encodeJpegPagesToPdf14Bytes(jpegPages) {
    if (!Array.isArray(jpegPages) || jpegPages.length === 0) {
      throw new Error('ไม่มีหน้ากระดาษสำหรับสร้าง PDF');
    }
    const A4_W_PT = 595.28;
    const A4_H_PT = 841.89;
    const chunks = [];
    let byteOffset = 0;
    const pushStr = (s) => {
      const b = utf8ToBytes(s);
      chunks.push(b);
      byteOffset += b.length;
    };
    const pushBytes = (b) => {
      chunks.push(b);
      byteOffset += b.length;
    };

    const totalPages = jpegPages.length;
    const totalObjects = 2 + totalPages * 3;
    const offsets = new Array(totalObjects + 1).fill(0);

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    offsets[1] = byteOffset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    const kidsRefs = [];
    for (let i = 0; i < totalPages; i++) kidsRefs.push(`${3 + i * 3} 0 R`);
    offsets[2] = byteOffset;
    pushStr(`2 0 obj\n<< /Type /Pages /Count ${totalPages} /Kids [ ${kidsRefs.join(' ')} ] >>\nendobj\n`);

    for (let i = 0; i < totalPages; i++) {
      const pg = jpegPages[i];
      const pageObjId = 3 + i * 3;
      const contentObjId = 4 + i * 3;
      const imgObjId = 5 + i * 3;
      const imgName = `/Im${i + 1}`;
      const jpgBytes = pg.jpegBytes instanceof Uint8Array ? pg.jpegBytes : base64ToUint8(pg.base64Data);
      const pxW = Math.max(1, Math.round(Number(pg.width) || 1588));
      const pxH = Math.max(1, Math.round(Number(pg.height) || 2245));

      offsets[pageObjId] = byteOffset;
      pushStr(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W_PT} ${A4_H_PT}] ` +
        `/Resources << /ProcSet [/PDF /ImageC] /XObject << ${imgName} ${imgObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\nendobj\n`
      );

      const streamCmd = `q\n${A4_W_PT} 0 0 ${A4_H_PT} 0 0 cm\n${imgName} Do\nQ\n`;
      const streamBytes = utf8ToBytes(streamCmd);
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
    }

    const xrefStart = byteOffset;
    pushStr(`xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjects; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const out = new Uint8Array(byteOffset);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }

  function exportCanvasListToPdfBytes(canvases, jpegQuality = 0.94) {
    const pages = (Array.isArray(canvases) ? canvases : []).map((cv) => {
      const dataUrl = cv.toDataURL('image/jpeg', jpegQuality);
      const b64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
      return {
        width: cv.width || 1588,
        height: cv.height || 2245,
        jpegBytes: base64ToUint8(b64)
      };
    });
    return encodeJpegPagesToPdf14Bytes(pages);
  }

  function exportCanvasListToPdfBlob(canvases, jpegQuality = 0.94) {
    const bytes = exportCanvasListToPdfBytes(canvases, jpegQuality);
    return new Blob([bytes], { type: 'application/pdf' });
  }

  function uint8ToBase64Str(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (typeof Buffer === 'function') {
      return Buffer.from(u8).toString('base64');
    }
    const btoaFn = (root && typeof root.btoa === 'function') ? root.btoa.bind(root) : (typeof btoa === 'function' ? btoa : null);
    if (btoaFn) {
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < u8.length; i += chunk) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
      }
      return btoaFn(bin);
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < u8.length; i += 3) {
      const b0 = u8[i];
      const b1 = i + 1 < u8.length ? u8[i + 1] : 0;
      const b2 = i + 2 < u8.length ? u8[i + 2] : 0;
      const trip = (b0 << 16) | (b1 << 8) | b2;
      out += chars[(trip >> 18) & 63];
      out += chars[(trip >> 12) & 63];
      out += i + 1 < u8.length ? chars[(trip >> 6) & 63] : '=';
      out += i + 2 < u8.length ? chars[trip & 63] : '=';
    }
    return out;
  }

  let cachedEmbeddedSarabunCssPromise = null;

  async function getEmbeddedSarabunFontFaceCss(fetchOpt) {
    if (cachedEmbeddedSarabunCssPromise && !fetchOpt) return cachedEmbeddedSarabunCssPromise;
    const fetchFn = fetchOpt || (typeof root.fetch === 'function' ? root.fetch.bind(root) : null);
    if (typeof fetchFn !== 'function') return '';
    const specs = [
      { file: './sarabun-thai-400.woff2', weight: '400', range: 'U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC' },
      { file: './sarabun-latin-400.woff2', weight: '400', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
      { file: './sarabun-thai-700.woff2', weight: '700', range: 'U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC' },
      { file: './sarabun-latin-700.woff2', weight: '700', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }
    ];
    const buildPromise = (async () => {
      const rules = [];
      for (const sp of specs) {
        try {
          const res = await fetchFn(sp.file);
          if (!res || !res.ok) continue;
          const ab = await res.arrayBuffer();
          const b64 = uint8ToBase64Str(new Uint8Array(ab));
          if (!b64) continue;
          rules.push(
            `@font-face{font-family:'Sarabun';font-style:normal;font-weight:${sp.weight};src:url('data:font/woff2;base64,${b64}') format('woff2');unicode-range:${sp.range};}`
          );
          if (sp.weight === '400') {
            rules.push(
              `@font-face{font-family:'Sarabun';font-style:normal;font-weight:500;src:url('data:font/woff2;base64,${b64}') format('woff2');unicode-range:${sp.range};}`
            );
          }
        } catch (_e) {}
      }
      return rules.join('\n');
    })();
    if (!fetchOpt) cachedEmbeddedSarabunCssPromise = buildPromise;
    return buildPromise;
  }

  async function inlineImageElementToDataUrl(origImg, doc, fetchFn) {
    if (!origImg) return '';
    const rawAttrSrc = String(origImg.getAttribute?.('src') || origImg.src || '').trim();
    if (!rawAttrSrc || rawAttrSrc.startsWith('data:')) return rawAttrSrc;
    if (origImg.complete && Number(origImg.naturalWidth) > 0 && Number(origImg.naturalHeight) > 0 && doc?.createElement) {
      try {
        const cv = doc.createElement('canvas');
        cv.width = origImg.naturalWidth;
        cv.height = origImg.naturalHeight;
        const c2d = cv.getContext('2d');
        c2d.drawImage(origImg, 0, 0);
        const pngUrl = cv.toDataURL('image/png');
        if (pngUrl && pngUrl.startsWith('data:image/')) return pngUrl;
      } catch (_e) {}
    }
    const targetUrl = String(origImg.currentSrc || origImg.src || rawAttrSrc).trim();
    if (targetUrl && typeof fetchFn === 'function') {
      try {
        const res = await fetchFn(targetUrl);
        if (res && res.ok) {
          const mime = String(res.headers?.get?.('content-type') || 'image/png').split(';')[0].trim() || 'image/png';
          const ab = await res.arrayBuffer();
          const b64 = uint8ToBase64Str(new Uint8Array(ab));
          if (b64) return `data:${mime};base64,${b64}`;
        }
      } catch (_e) {}
    }
    return '';
  }

  async function renderDomSheetToCanvasViaSvgForeignObject(sheetEl, widthPx = 794, heightPx = 1122, scale = 2) {
    await ensureLocalSarabunFontsReady();
    const doc = root.document;
    const outCanvas = doc.createElement('canvas');
    outCanvas.width = Math.round(widthPx * scale);
    outCanvas.height = Math.round(heightPx * scale);
    const ctx = outCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    // Clone & inline any <canvas> / <img> elements inside sheetEl as data URLs so SVG foreignObject sandbox renders all assets offline
    const clone = sheetEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    clone.style.position = 'static';
    clone.style.left = '0';
    clone.style.top = '0';
    clone.style.margin = '0';

    const origCanvases = sheetEl.querySelectorAll('canvas');
    const cloneCanvases = clone.querySelectorAll('canvas');
    origCanvases.forEach((origCv, idx) => {
      const targetCv = cloneCanvases[idx];
      if (!targetCv) return;
      try {
        const img = doc.createElement('img');
        img.src = origCv.toDataURL('image/png');
        img.style.cssText = targetCv.style.cssText || `width:${origCv.width}px;height:${origCv.height}px;`;
        if (origCv.className) img.className = origCv.className;
        targetCv.replaceWith(img);
      } catch (_e) {}
    });

    const origImgs = Array.from(sheetEl.querySelectorAll('img'));
    const cloneImgs = Array.from(clone.querySelectorAll('img'));
    for (let i = 0; i < origImgs.length; i++) {
      const origImg = origImgs[i];
      const cImg = cloneImgs[i];
      if (!cImg) continue;
      cImg.removeAttribute?.('loading');
      cImg.removeAttribute?.('crossorigin');
      const dataUrl = await inlineImageElementToDataUrl(origImg, doc, root.fetch);
      if (dataUrl && dataUrl.startsWith('data:')) {
        cImg.setAttribute('src', dataUrl);
      }
    }

    const origInputs = sheetEl.querySelectorAll('input, textarea, select');
    const cloneInputs = clone.querySelectorAll('input, textarea, select');
    origInputs.forEach((origInp, idx) => {
      const cInp = cloneInputs[idx];
      if (!cInp) return;
      if (origInp.tagName === 'INPUT') {
        if (origInp.type === 'checkbox' || origInp.type === 'radio') {
          if (origInp.checked) cInp.setAttribute('checked', 'checked');
          else cInp.removeAttribute('checked');
        } else {
          cInp.setAttribute('value', origInp.value || '');
        }
      } else if (origInp.tagName === 'TEXTAREA') {
        cInp.textContent = origInp.value || '';
      } else if (origInp.tagName === 'SELECT') {
        const origOpts = origInp.options || origInp.querySelectorAll?.('option') || [];
        const cloneOpts = cInp.options || cInp.querySelectorAll?.('option') || [];
        const selIdx = typeof origInp.selectedIndex === 'number' ? origInp.selectedIndex : -1;
        for (let oi = 0; oi < cloneOpts.length; oi++) {
          const isSel = origOpts[oi] ? Boolean(origOpts[oi].selected || oi === selIdx) : oi === selIdx;
          if (isSel) cloneOpts[oi].setAttribute('selected', 'selected');
          else cloneOpts[oi].removeAttribute('selected');
        }
      }
    });

    const embeddedFontCss = await getEmbeddedSarabunFontFaceCss().catch(() => '');
    const styleTexts = embeddedFontCss ? [embeddedFontCss] : [];
    doc.querySelectorAll('style').forEach((st) => {
      if (st.id !== 'peaLocalSarabunFontFaces') styleTexts.push(st.textContent || '');
    });
    const safeCssCdata = styleTexts.join('\n').replace(/\]\]>/g, ']]]]><![CDATA[>');

    const xhtml = new XMLSerializer().serializeToString(clone);
    const svgXml =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">` +
      `<foreignObject x="0" y="0" width="${widthPx}" height="${heightPx}">` +
      `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${widthPx}px;height:${heightPx}px;background:#ffffff;overflow:hidden;font-family:'Sarabun',sans-serif;">` +
      `<style><![CDATA[\n${safeCssCdata}\n]]></style>` +
      xhtml +
      `</div>` +
      `</foreignObject>` +
      `</svg>`;

    const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgXml);
    await new Promise((resolve, reject) => {
      const img = new root.Image();
      const timer = setTimeout(() => reject(new Error('SVG foreignObject render timeout')), 5500);
      img.onload = () => {
        clearTimeout(timer);
        ctx.drawImage(img, 0, 0, outCanvas.width, outCanvas.height);
        resolve();
      };
      img.onerror = (e) => {
        clearTimeout(timer);
        reject(e || new Error('SVG foreignObject render error'));
      };
      img.src = svgDataUrl;
    });

    return outCanvas;
  }

  // ============================================================================
  // 14) Adaptive GPS Battery Saver & iOS PWA Push Setup Guide [ข้อ 14]
  // ============================================================================
  function isGpsBatterySaverEnabled(storageOpt) {
    try {
      const st = storageOpt || root.localStorage;
      const v = st ? st.getItem(GPS_BATTERY_SAVER_PREF_KEY) : null;
      return v === 'true';
    } catch (_e) {
      return false;
    }
  }

  function setGpsBatterySaverEnabled(enabled, storageOpt) {
    try {
      const st = storageOpt || root.localStorage;
      if (st) st.setItem(GPS_BATTERY_SAVER_PREF_KEY, enabled ? 'true' : 'false');
    } catch (_e) {}
    return Boolean(enabled);
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function createAdaptiveGpsWatchController(options = {}) {
    const geo = options.geolocation || root.navigator?.geolocation;
    const docRef = options.document || root.document;
    const stationaryThresholdM = Number(options.stationaryMeters) > 0 ? Number(options.stationaryMeters) : 12;
    const ecoPollIntervalMs =
      Number(options.ecoIntervalMs || options.idleIntervalMs) > 0
        ? Number(options.ecoIntervalMs || options.idleIntervalMs)
        : 35000;
    let watchId = null;
    let pollTimer = null;
    let stationaryCount = 0;
    let lastPos = null;
    let mode = 'stopped'; // 'high' | 'eco' | 'stopped'
    let stopped = false;

    const clearAll = () => {
      if (watchId !== null && geo && typeof geo.clearWatch === 'function') {
        try { geo.clearWatch(watchId); } catch (_e) {}
      }
      watchId = null;
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const onFix = (pos) => {
      if (stopped || !pos || !pos.coords) return;
      const { latitude, longitude, speed } = pos.coords;
      const saverOn = options.batterySaverEnabled !== undefined
        ? Boolean(options.batterySaverEnabled)
        : isGpsBatterySaverEnabled();
      const isHidden = Boolean(docRef && docRef.hidden);

      if (lastPos) {
        const movedM = haversineMeters(lastPos.lat, lastPos.lon, latitude, longitude);
        const lowSpeed = (typeof speed === 'number' && speed >= 0 && speed < 0.8) || movedM < stationaryThresholdM;
        if (lowSpeed) stationaryCount++;
        else stationaryCount = 0;
      }
      lastPos = { lat: latitude, lon: longitude, ts: Date.now() };

      if (typeof options.onPosition === 'function') {
        options.onPosition(pos, { mode, stationaryCount });
      }

      if (saverOn && mode === 'high' && (isHidden || stationaryCount >= 3)) {
        switchToEcoPoll();
      } else if (mode === 'eco' && !isHidden && stationaryCount === 0) {
        switchToHighWatch();
      }
    };

    const switchToHighWatch = () => {
      if (stopped || !geo || typeof geo.watchPosition !== 'function') return;
      clearAll();
      mode = 'high';
      watchId = geo.watchPosition(
        onFix,
        (err) => { if (typeof options.onError === 'function') options.onError(err); },
        { enableHighAccuracy: true, maximumAge: 6000, timeout: 12000 }
      );
    };

    const switchToEcoPoll = () => {
      if (stopped || !geo || typeof geo.getCurrentPosition !== 'function') return;
      clearAll();
      mode = 'eco';
      pollTimer = setInterval(() => {
        if (stopped) return;
        geo.getCurrentPosition(
          onFix,
          () => {},
          { enableHighAccuracy: false, maximumAge: 25000, timeout: 10000 }
        );
      }, ecoPollIntervalMs);
    };

    const onVisibilityWake = () => {
      if (stopped || !docRef) return;
      if (!docRef.hidden && mode === 'eco') {
        stationaryCount = 0;
        switchToHighWatch();
      }
    };

    if (docRef && typeof docRef.addEventListener === 'function') {
      docRef.addEventListener('visibilitychange', onVisibilityWake);
    }

    switchToHighWatch();

    return {
      stop() {
        stopped = true;
        mode = 'stopped';
        if (docRef && typeof docRef.removeEventListener === 'function') {
          try { docRef.removeEventListener('visibilitychange', onVisibilityWake); } catch (_e) {}
        }
        clearAll();
      },
      getMode() {
        return mode;
      },
      getEcoIntervalMs() {
        return ecoPollIntervalMs;
      },
      resumeHighAccuracy() {
        stationaryCount = 0;
        if (!stopped) switchToHighWatch();
      }
    };
  }

  function detectIosNonStandalonePushState(envOpt = {}) {
    const ua = String(envOpt.userAgent ?? root.navigator?.userAgent ?? '');
    const platform = String(envOpt.platform ?? root.navigator?.platform ?? '');
    const maxTouch = Number(envOpt.maxTouchPoints ?? root.navigator?.maxTouchPoints ?? 0);
    const isIos = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1);
    if (!isIos) return { isIos: false, isStandalone: false, needsHomeScreenInstall: false };

    const navStandalone = Boolean(envOpt.standalone ?? root.navigator?.standalone);
    const mqlStandalone = envOpt.displayModeStandalone !== undefined
      ? Boolean(envOpt.displayModeStandalone)
      : Boolean(root.matchMedia && root.matchMedia('(display-mode: standalone)').matches);
    const isStandalone = navStandalone || mqlStandalone;
    return {
      isIos: true,
      isStandalone,
      needsHomeScreenInstall: !isStandalone
    };
  }

  function openIosPwaPushGuideModal() {
    const doc = root.document;
    if (!doc || !doc.body) return false;
    const existing = doc.getElementById('peaIosPwaPushGuideModal');
    if (existing) existing.remove();
    const overlay = doc.createElement('div');
    overlay.id = 'peaIosPwaPushGuideModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99996;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Sarabun",sans-serif;';
    overlay.innerHTML =
      '<div style="max-width:420px;width:100%;background:#ffffff;border-radius:18px;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,0.35);border:1px solid #ddd6fe;">' +
        '<div style="font-size:16px;font-weight:700;color:#4c1d95;margin-bottom:8px;">📲 วิธีเปิดรับแจ้งเตือนแผน PM บน iPhone / iPad</div>' +
        '<div style="font-size:13.5px;color:#334155;line-height:1.6;margin-bottom:14px;">ระบบ iOS กำหนดให้ต้องติดตั้งเว็บแอปไว้บนหน้าจอโฮมก่อน จึงจะส่งเสียงแจ้งเตือนตอนปิดหน้าจอได้ ทำตาม 3 ขั้นตอนสั้นๆ นี้ครับ:</div>' +
        '<ol style="margin:0 0 16px 18px;padding:0;font-size:13.5px;color:#0f172a;line-height:1.7;">' +
          '<li>แตะปุ่ม <b>แชร์ (Share ⬆️)</b> ที่แถบด้านล่างของ Safari</li>' +
          '<li>เลื่อนลงแล้วแตะ <b>"เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen ➕)</b></li>' +
          '<li>เปิดแอปจากไอคอนบนหน้าจอโฮม แล้วกดปุ่ม <b>เปิดแจ้งเตือน</b> อีกครั้ง</li>' +
        '</ol>' +
        '<button type="button" data-ios-guide-close="1" style="width:100%;padding:10px;border:none;border-radius:10px;background:#6d28d9;color:#ffffff;font-weight:700;font-size:14px;cursor:pointer;">เข้าใจแล้ว</button>' +
      '</div>';
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay || (ev.target?.closest && ev.target.closest('[data-ios-guide-close]'))) {
        overlay.remove();
      }
    });
    doc.body.appendChild(overlay);
    return true;
  }

  // Boot local font faces & offline photo daemon automatically in browser
  if (root.document) {
    injectLocalSarabunFonts(root.document);
    startOfflinePhotoQueueDaemon();
  }

  return {
    SUITE_VERSION,
    // Security & Hashing [ข้อ 9]
    sha256BytesSync,
    sha256HexSync,
    hmacSha256BytesSync,
    hashAccountPasswordIfPlain,
    isPublicMqttBrokerUrl,
    sealPublicMqttPayloadSync,
    openPublicMqttPayloadSync,
    // Local Fonts [ข้อ 3]
    injectLocalSarabunFonts,
    ensureLocalSarabunFontsReady,
    getEmbeddedSarabunFontFaceCss,
    // Citizen ID & OCR [ข้อ 10]
    toArabicDigits,
    validateThaiCitizenId,
    parseThaiIdOrPlateTextHeuristic,
    normalizeExtractedConsentOcrFields,
    scanConsentCardOrPlateImage,
    // Photo GPS Watermark [ข้อ 11]
    getWatermarkPreference,
    setWatermarkPreference,
    formatThaiWatermarkTimestamp,
    applyPhotoTimestampGpsWatermark,
    // Cross-Doc Handoff [ข้อ 1]
    convertConsentToIncidentDraft,
    convertIncidentToConsentDraft,
    listCrossDocumentRecords,
    loadCrossDocumentPhotos,
    // Presets & Materials [ข้อ 7]
    PEA_DAMAGE_PRESET_PACKAGES,
    formatMaterialsArrayToText,
    collectMaterialsFromJobsForConsent,
    // Claim Status [ข้อ 12]
    CLAIM_STATUS_META,
    normalizeClaimStatus,
    getClaimStatusMeta,
    // Duty Roster Staff [ข้อ 13]
    detectCurrentPeaShiftCode,
    getActiveShiftStaffSuggestions,
    // Monthly Excel (.xlsx) Export [ข้อ 8]
    buildNativeXlsxBytes,
    buildDamageConsentRegisterRows,
    exportDamageConsentRegisterXlsx,
    buildIncidentReportRegisterRows,
    exportIncidentReportRegisterXlsx,
    // Auto-Archive Shards [ข้อ 4]
    getYearQuarterBucketFromRecord,
    archiveOldRecordsForDocType,
    listArchiveBuckets,
    loadArchivedRecordsForDocType,
    removeRecordFromArchives,
    // Revision Conflict Guard [ข้อ 6]
    checkRecordRevisionConflict,
    openRevisionConflictModal,
    // Offline Photo Queue [ข้อ 2]
    readOfflinePhotoQueue,
    enqueueOfflinePhotoSync,
    registerOfflinePhotoQueueHandler,
    registerOfflinePhotoQueueModuleLoader,
    flushOfflinePhotoSyncQueue,
    startOfflinePhotoQueueDaemon,
    // Direct PDF 1.4 Encoder [ข้อ 5]
    encodeJpegPagesToPdf14Bytes,
    exportCanvasListToPdfBytes,
    exportCanvasListToPdfBlob,
    renderDomSheetToCanvasViaSvgForeignObject,
    // GPS Battery Saver & iOS PWA Guide [ข้อ 14]
    isGpsBatterySaverEnabled,
    setGpsBatterySaverEnabled,
    createAdaptiveGpsWatchController,
    detectIosNonStandalonePushState,
    openIosPwaPushGuideModal
  };
});
