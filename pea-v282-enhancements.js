// ============================================================================
// ⚡ PEA SMART GRID — v282 FIELD & COMMAND ENHANCEMENTS (pea-v282-enhancements.js)
// โมดูลเสริมส่วนกลาง (รองรับทั้งเบราว์เซอร์และชุดทดสอบ Node Unit Tests):
//  1) Universal Responsive GPS Map Picker (Desktop Modal / Mobile Fullscreen + Auto-Collapse)
//  3) Compact Command Header Drawer ("⚙️ จัดการระบบ ▾") บน index.html
//  4) Unified Offline Pending Sync Queue ("⏳ รอซิงค์ N รายการ" + Auto-Flush เมื่อออนไลน์)
//  5) Auto-Migrate รหัสผ่านใน localStorage เป็น SHA-256 + แบนเนอร์เตือนโควตา Google Sheets ล่วงหน้า
//  7) Camera & Photo Barcode / QR Scanner สำหรับเลขมิเตอร์และรหัสหม้อแปลง PEA
//  8) เชื่อมผลวัดโหลดหม้อแปลงเกินพิกัด (>=80%) / เฟสไม่สมดุล (>=20%) เข้าแผน PM ในคลิกเดียว
//  9) กรองวันที่สถิติสด + ส่งออกอินโฟกราฟิกสรุปผู้บริหาร 1 หน้า (PNG / PDF)
// 10) โหมดกลางคืนถนอมสายตาภาคสนาม (Field Night Dark Mode + โหมดอัตโนมัติ 18:00-06:00)
// 11) แผงควบคุมสำรองข้อมูลทุกสาขาลง Google Drive อัตโนมัติรายสัปดาห์ในหน้าต่างสำรองข้อมูล
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(root);
    } else {
        root.PeaV282Core = factory(root);
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
    'use strict';

    const OFFLINE_QUEUE_STORAGE_KEY = 'elec_offline_pending_sync_queue_v1';
    const TX_ALERTS_MAP_KEY = 'elec_tx_load_alerts_map';
    const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
    const THEME_PREF_STORAGE_KEY = 'pea_field_theme_mode_v1';
    const QUOTA_DISMISS_SESSION_KEY = 'pea_quota_banner_dismissed_v1';

    // ========================================================================
    // PART A: PURE UNIT-TESTABLE LOGIC (PeaV282Core)
    // ========================================================================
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
        const s = String(str ?? '');
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(s);
        }
        const out = [];
        for (let i = 0; i < s.length; i++) {
            let c = s.charCodeAt(i);
            if (c < 0x80) out.push(c);
            else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
                const c2 = s.charCodeAt(++i);
                const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
                out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
            } else {
                out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
            }
        }
        return new Uint8Array(out);
    }

    function rotr32(x, n) {
        return (x >>> n) | (x << (32 - n));
    }

    function sha256HexSync(input) {
        const msg = utf8ToBytes(input);
        const bitLenHi = Math.floor((msg.length * 8) / 0x100000000);
        const bitLenLo = (msg.length * 8) >>> 0;
        const padLen = ((msg.length + 9 + 63) & ~63);
        const buf = new Uint8Array(padLen);
        buf.set(msg);
        buf[msg.length] = 0x80;
        const dv = new DataView(buf.buffer);
        dv.setUint32(padLen - 8, bitLenHi, false);
        dv.setUint32(padLen - 4, bitLenLo, false);

        let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
        let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
        const w = new Uint32Array(64);

        for (let off = 0; off < padLen; off += 64) {
            for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
            for (let i = 16; i < 64; i++) {
                const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
                const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
            }
            let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
            for (let i = 0; i < 64; i++) {
                const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
                const ch = (e & f) ^ (~e & g);
                const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
                const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const t2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
            h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
        }
        return [h0, h1, h2, h3, h4, h5, h6, h7]
            .map((v) => ('00000000' + (v >>> 0).toString(16)).slice(-8))
            .join('');
    }

    function isAlreadyHashedOrPlaceholderPassword(pwd) {
        const s = String(pwd ?? '').trim();
        if (!s) return true;
        if (/^sha256[:$]/i.test(s)) return true;
        if (s === 'UNCHANGED' || /^[•*]{4,}$/.test(s)) return true;
        return false;
    }

    function migrateAccountsToSha256(rawAccounts) {
        if (!Array.isArray(rawAccounts)) return { accounts: [], migratedCount: 0 };
        let migratedCount = 0;
        const accounts = rawAccounts.map((acc) => {
            if (!acc) return acc;
            if (typeof acc === 'string') {
                if (/:sha256[:$]/i.test(acc)) return acc;
                const parts = acc.split(':');
                if (parts.length >= 2 && !isAlreadyHashedOrPlaceholderPassword(parts[1])) {
                    migratedCount++;
                    const nextParts = [...parts];
                    nextParts[1] = 'sha256:' + sha256HexSync(parts[1].trim());
                    return nextParts.join(':');
                }
                return acc;
            }
            if (typeof acc === 'object') {
                const pwdField = typeof acc.password === 'string' ? 'password' : (typeof acc.p === 'string' ? 'p' : null);
                if (!pwdField) return acc;
                const rawPwd = String(acc[pwdField] || '').trim();
                if (isAlreadyHashedOrPlaceholderPassword(rawPwd)) return acc;
                migratedCount++;
                return {
                    ...acc,
                    [pwdField]: 'sha256:' + sha256HexSync(rawPwd)
                };
            }
            return acc;
        });
        return { accounts, migratedCount };
    }

    function extractCleanSerialFromBarcodeText(rawText) {
        const s = String(rawText || '').replace(/[\r\n\t]+/g, ' ').trim();
        if (!s) return '';
        // 1. Try query parameter in QR URLs (?pea=60-035331, ?meter=240123456, ?serial=..., ?id=...)
        if (/^https?:\/\//i.test(s) || /[?&](?:pea|peaNo|meter|serial|code|sn|id)=/i.test(s)) {
            const mParam = s.match(/[?&](?:pea|peaNo|meter|serial|code|sn|id)=([^&#\s]+)/i);
            if (mParam) {
                try {
                    return extractCleanSerialFromBarcodeText(decodeURIComponent(mParam[1]));
                } catch (e) {
                    return extractCleanSerialFromBarcodeText(mParam[1]);
                }
            }
        }
        // 2. Match PEA Transformer pattern e.g. 60-035331 or 58/012345
        const mPeaTx = s.match(/\b(\d{2,3})\s*[-/]\s*(\d{5,7})\b/);
        if (mPeaTx) return `${mPeaTx[1]}-${mPeaTx[2]}`;

        // 3. Match labeled serial/PEA prefix e.g. "PEA: 2400981234" or "SN 6500112233"
        const mLabeled = s.match(/(?:PEA|SN|S\/N|METER|NO\.?|เลขที่|รหัส)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-/]{4,24})/i);
        if (mLabeled) return mLabeled[1].trim();

        // 4. Match pure digits / alphanumeric meter barcode (5..22 chars)
        const mToken = s.match(/\b([A-Z0-9]{2,4}[-/][A-Z0-9]{4,16}|\d{5,18}|[A-Z]{1,4}\d{5,16})\b/i);
        if (mToken) return mToken[1].toUpperCase();

        return s.slice(0, 32);
    }

    function evaluateTxLoadHealth(state) {
        const st = state || {};
        const sysType = String(st.sysType || '3P').toUpperCase();
        const totals = st.totals || {};
        const sumA = Math.max(0, Number(totals.sumA) || 0);
        const sumB = sysType === '1P2W' ? 0 : Math.max(0, Number(totals.sumB) || 0);
        const sumC = sysType === '3P' ? Math.max(0, Number(totals.sumC) || 0) : 0;

        const pctA = Math.max(0, Number(totals.pctA) || 0);
        const pctB = sysType === '1P2W' ? 0 : Math.max(0, Number(totals.pctB) || 0);
        const pctC = sysType === '3P' ? Math.max(0, Number(totals.pctC) || 0) : 0;

        const phaseEntries = [{ phase: 'A', amp: sumA, pct: pctA }];
        if (sysType !== '1P2W') phaseEntries.push({ phase: 'B', amp: sumB, pct: pctB });
        if (sysType === '3P') phaseEntries.push({ phase: 'C', amp: sumC, pct: pctC });

        let heavyPhase = 'A';
        let maxLoadPct = 0;
        for (const p of phaseEntries) {
            if (p.pct >= maxLoadPct) {
                maxLoadPct = p.pct;
                heavyPhase = p.phase;
            }
        }
        maxLoadPct = Number(maxLoadPct.toFixed(1));

        let unbalancePct = 0;
        if (phaseEntries.length >= 2) {
            const avgAmp = phaseEntries.reduce((acc, p) => acc + p.amp, 0) / phaseEntries.length;
            if (avgAmp >= 5) {
                const maxDev = Math.max(...phaseEntries.map((p) => Math.abs(p.amp - avgAmp)));
                unbalancePct = Number(((maxDev / avgAmp) * 100).toFixed(1));
            }
        }

        const hasMeasurement = phaseEntries.some((p) => p.amp > 0);
        const isOverload = hasMeasurement && maxLoadPct >= 80;
        const isUnbalanced = hasMeasurement && unbalancePct >= 20;
        const hasAlert = isOverload || isUnbalanced;

        let severity = 'normal';
        if (maxLoadPct >= 100 || unbalancePct >= 35) severity = 'critical';
        else if (hasAlert) severity = 'warning';

        const reasons = [];
        const actions = [];
        if (isOverload) {
            reasons.push(`โหลดสูงสุด ${maxLoadPct}% (เฟส ${heavyPhase} เกินเกณฑ์ 80%)`);
            actions.push(maxLoadPct >= 100 ? 'ขยายเขต/อัพขนาดหม้อแปลงเร่งด่วน' : 'วางแผนแบ่งโหลดหรืออัพขนาดหม้อแปลง');
        }
        if (isUnbalanced) {
            reasons.push(`เฟสไม่สมดุล ${unbalancePct}% (เกินเกณฑ์ 20%)`);
            actions.push(`สลับสาย/บาลานซ์โหลดออกจากเฟส ${heavyPhase}`);
        }

        return {
            hasMeasurement,
            hasAlert,
            isOverload,
            isUnbalanced,
            severity,
            maxLoadPct,
            unbalancePct,
            heavyPhase,
            reasonTh: reasons.join(' • '),
            recommendedActionTh: actions.join(' และ ')
        };
    }

    function parseLatLonPair(rawStr) {
        const s = String(rawStr || '');
        if (!s) return null;
        if (root.PeaCore && typeof root.PeaCore.deepParseCoords === 'function') {
            const c = root.PeaCore.deepParseCoords(s);
            if (c && Number.isFinite(c.lat) && Number.isFinite(c.lon)) return { lat: Number(c.lat.toFixed(6)), lon: Number(c.lon.toFixed(6)) };
        }
        const m = s.match(/(-?\d{1,2}\.\d{3,10})\s*,\s*(-?\d{2,3}\.\d{3,10})/);
        if (!m) return null;
        const lat = parseFloat(m[1]);
        const lon = parseFloat(m[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            return { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
        }
        return null;
    }

    function getTodayIsoBkk(nowMsOpt) {
        const baseMs = Number.isFinite(nowMsOpt) ? nowMsOpt : Date.now();
        const bkkNow = new Date(baseMs + 7 * 3600 * 1000);
        const y = bkkNow.getUTCFullYear();
        const m = String(bkkNow.getUTCMonth() + 1).padStart(2, '0');
        const d = String(bkkNow.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function normalizeCleanBranchGroupName(rawGroup) {
        const rawStr = String(rawGroup || '').trim();
        if (!rawStr || rawStr === '__ALL__' || /^(ทั้งหมด|ทุกสาขา)/.test(rawStr)) {
            return 'กฟส.บึง';
        }
        if (root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function') {
            const viaCore = root.PeaCore.normalizePeaGroupName(rawStr);
            if (viaCore && viaCore !== '__ALL__' && !/^(ทั้งหมด|ทุกสาขา)/.test(viaCore)) return viaCore;
        }
        const stripped = rawStr
            .replace(/^[^\u0E00-\u0E7FA-Za-z0-9]+/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!stripped || stripped === '__ALL__' || /^(ทั้งหมด|ทุกสาขา)/.test(stripped)) {
            return 'กฟส.บึง';
        }
        const peaMatch = stripped.match(/(กฟ[ก-ฮ]{1,3}\.?\s*[^\s()]+)/);
        if (peaMatch && peaMatch[1]) {
            return peaMatch[1].replace(/\s+/g, '').trim();
        }
        return stripped || 'กฟส.บึง';
    }

    function getTomorrowIsoBkk(nowMsOpt) {
        const baseMs = Number.isFinite(nowMsOpt) ? nowMsOpt : Date.now();
        const bkkTomorrow = new Date(baseMs + 7 * 3600 * 1000 + 86400 * 1000);
        const y = bkkTomorrow.getUTCFullYear();
        const m = String(bkkTomorrow.getUTCMonth() + 1).padStart(2, '0');
        const d = String(bkkTomorrow.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function buildPmPlanFromTxLoadRecord(txRec, healthOpt, optionsOpt) {
        const baseRec = txRec || {};
        const rec = (baseRec.state && typeof baseRec.state === 'object' && !baseRec.peaNo)
            ? {
                ...baseRec.state,
                ownerGroup: baseRec.ownerGroup || baseRec.branch || baseRec.state.ownerGroup || baseRec.state.branch,
                locationNote: baseRec.locationNote || baseRec.state.locationNote || baseRec.state.location
            }
            : baseRec;
        const health = healthOpt || evaluateTxLoadHealth(rec);
        const opts = optionsOpt || {};
        const peaNo = String(rec.peaNo || '').trim() || 'ไม่ระบุรหัส';
        const kva = Number(rec.kva) || 160;
        const ownerGroup = normalizeCleanBranchGroupName(opts.ownerGroup || rec.ownerGroup || rec.branch || 'กฟส.บึง');
        const nowIso = opts.nowIso || new Date().toISOString();
        const planDate = opts.dateIso || getTomorrowIsoBkk();

        let actionTitle = 'ตรวจสอบหม้อแปลง';
        if (health.isOverload && health.isUnbalanced) {
            actionTitle = `บาลานซ์เฟส/แก้โหลดเกินหม้อแปลง PEA ${peaNo} (${kva} kVA)`;
        } else if (health.isOverload) {
            actionTitle = `แก้ไขหม้อแปลงโหลดเกิน ${health.maxLoadPct}% PEA ${peaNo} (${kva} kVA)`;
        } else if (health.isUnbalanced) {
            actionTitle = `สลับเฟสบาลานซ์โหลด (${health.unbalancePct}%) หม้อแปลง PEA ${peaNo}`;
        } else {
            actionTitle = `บำรุงรักษาหม้อแปลง PEA ${peaNo} (${kva} kVA)`;
        }

        const coords = opts.coords || parseLatLonPair(rec.locationNote || rec.gpsLink || '');
        const cleanLoc = String(rec.locationNote || '').replace(/https?:\/\/\S+/gi, '').trim();
        const totals = rec.totals || {};
        const detailLines = [
            `ผลวัดโหลด (${rec.measureDate || '-'}): A=${totals.sumA ?? 0}A (${totals.pctA ?? 0}%), B=${totals.sumB ?? 0}A (${totals.pctB ?? 0}%), C=${totals.sumC ?? 0}A (${totals.pctC ?? 0}%)`,
            health.reasonTh ? `สาเหตุแจ้งเตือน: ${health.reasonTh}` : '',
            health.recommendedActionTh ? `แนวทางแก้ไข: ${health.recommendedActionTh}` : '',
            cleanLoc ? `สถานที่: ${cleanLoc}` : ''
        ].filter(Boolean);

        return {
            id: opts.id || ('pm_tx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
            title: actionTitle,
            category: 'transformer',
            pinColor: health.severity === 'critical' ? 'red' : 'orange',
            switchingStatus: health.isOverload ? 'need_off' : 'hotline',
            siteNotifyStatus: 'none',
            equipGroups22kV: [],
            equipGroups115kV: [],
            equipChain22kV: '',
            equipChain115kV: '',
            photoIds: [],
            oz: null,
            pub: false,
            pubNote: '',
            pubPlaces: '',
            pubLiveState: '',
            pubLiveEta: '',
            pubLiveAt: '',
            pubLiveNote: '',
            date: planDate,
            timeSlot: opts.timeSlot || '09.00-12.00',
            notifyDaysBefore: 1,
            repeatMonths: 0,
            alertMode: 'standard',
            customAlertTimes: [],
            alertBaselineAt: nowIso,
            createdAt: nowIso,
            linkedPinId: String(opts.linkedPinId || ''),
            equipCode: peaNo,
            feeder: String(opts.feeder || ''),
            note: detailLines.join(' | '),
            lat: coords ? coords.lat : null,
            lon: coords ? coords.lon : null,
            gpsLink: coords ? `https://www.google.com/maps?q=${coords.lat},${coords.lon}` : '',
            status: 'pending',
            sourceModule: 'tx_load',
            ownerGroup,
            createdBy: String(opts.createdBy || rec.inspector || 'ระบบวัดโหลดหม้อแปลง'),
            updatedBy: String(opts.createdBy || rec.inspector || 'ระบบวัดโหลดหม้อแปลง'),
            updatedAt: nowIso
        };
    }

    function evaluateSheetsQuotaBannerState(quotaRows, currentGroup, isAdmin) {
        const rows = Array.isArray(quotaRows) ? quotaRows : [];
        const cleanGrp = String(currentGroup || '').trim();
        const relevant = isAdmin
            ? rows
            : rows.filter((r) => r && String(r.groupName || '').trim() === cleanGrp);
        if (!relevant.length) {
            return { visible: false, level: 'normal', maxPct: 0, targetBranch: cleanGrp, messageTh: '' };
        }
        let worst = null;
        let worstPct = -1;
        for (const r of relevant) {
            const pct = Math.max(Number(r.jobPct) || 0, Number(r.txPct) || 0);
            if (pct > worstPct) {
                worstPct = pct;
                worst = r;
            }
        }
        if (!worst || worstPct < 75) {
            return {
                visible: false,
                level: 'normal',
                maxPct: Math.max(0, worstPct),
                targetBranch: worst ? worst.groupName : cleanGrp,
                messageTh: ''
            };
        }
        const level = worstPct >= 90 ? 'critical' : 'warn';
        const isJobHigher = (Number(worst.jobPct) || 0) >= (Number(worst.txPct) || 0);
        const metricText = isJobHigher
            ? `ใบงานสะสม ${worst.totalJobs}/${worst.jobCap || 500} รายการ (${worst.jobPct}%)`
            : `ผลวัดโหลดหม้อแปลง ${worst.txCount}/${worst.txCap || 400} รายการ (${worst.txPct}%)`;
        const prefix = level === 'critical' ? '🚨 โควตาชีตใกล้เต็มวิกฤต' : '⚠️ แจ้งเตือนโควตาชีตล่วงหน้า';
        return {
            visible: true,
            level,
            maxPct: worstPct,
            targetBranch: worst.groupName,
            totalJobs: worst.totalJobs || 0,
            doneJobs: worst.doneJobs || 0,
            txCount: worst.txCount || 0,
            messageTh: `${prefix} (${worst.groupName}): ${metricText} — แนะนำส่งออกและตัดยอดใบงานที่เสร็จแล้วเพื่อรักษาความเร็วระบบ`
        };
    }

    function resolveNightThemeState(modePref, currentHourBkk) {
        const pref = String(modePref || 'light').toLowerCase();
        if (pref === 'dark') return 'dark';
        if (pref === 'auto') {
            const hr = Number.isFinite(currentHourBkk)
                ? currentHourBkk
                : new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
            return (hr >= 18 || hr < 6) ? 'dark' : 'light';
        }
        return 'light';
    }

    // ========================================================================
    // PART B: BROWSER UI & WORKFLOW ENHANCEMENTS
    // ========================================================================
    function initBrowserEnhancements() {
        if (typeof window === 'undefined' || typeof document === 'undefined' || !document.createElement) return;
        if (window.__peaV282BrowserInitialized) return;
        window.__peaV282BrowserInitialized = true;

        const rawGet = (k) => {
            try {
                if (window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function') return window.PeaCore.rawStorageGet(k);
                return localStorage.getItem(k);
            } catch (e) { return null; }
        };
        const rawSet = (k, v) => {
            try {
                if (window.PeaCore && typeof window.PeaCore.rawStorageSet === 'function') {
                    window.PeaCore.rawStorageSet(k, v);
                    return;
                }
                localStorage.setItem(k, v);
            } catch (e) {}
        };
        const escHtml = (s) => String(s ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        const notify = (msg) => {
            if (typeof window.showToast === 'function') window.showToast(msg);
        };

        // --------------------------------------------------------------------
        // ITEM 5A: Auto-Migrate Plaintext Passwords in localStorage to SHA-256
        // --------------------------------------------------------------------
        function runPasswordMigrationPass() {
            try {
                const raw = localStorage.getItem('elec_user_accounts');
                if (!raw) return;
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return;
                const res = migrateAccountsToSha256(parsed);
                if (res.migratedCount > 0) {
                    const json = JSON.stringify(res.accounts);
                    origSetItem.call(localStorage, 'elec_user_accounts', json);
                }
            } catch (e) {}
        }

        const origSetItem = Storage.prototype.setItem;
        if (!Storage.prototype.__peaSha256GuardInstalled) {
            try {
                Object.defineProperty(Storage.prototype, '__peaSha256GuardInstalled', { value: true });
                Storage.prototype.setItem = function (key, value) {
                    if (this === localStorage && key === 'elec_user_accounts' && typeof value === 'string') {
                        try {
                            const arr = JSON.parse(value);
                            if (Array.isArray(arr)) {
                                const migrated = migrateAccountsToSha256(arr);
                                if (migrated.migratedCount > 0) {
                                    return origSetItem.call(this, key, JSON.stringify(migrated.accounts));
                                }
                            }
                        } catch (e) {}
                    }
                    return origSetItem.call(this, key, value);
                };
            } catch (e) {}
        }
        runPasswordMigrationPass();

        // --------------------------------------------------------------------
        // ITEM 10: Field Night Dark Mode (Light / Dark / Auto 18:00-06:00)
        // --------------------------------------------------------------------
        const isMainOrTechPage = Boolean(document.getElementById('mainAppContent') || document.getElementById('techMainApp'));

        function injectDarkModeStyles() {
            if (!isMainOrTechPage || document.getElementById('peaV282ThemeStyle')) return;
            const st = document.createElement('style');
            st.id = 'peaV282ThemeStyle';
            st.textContent = `
                html[data-pea-theme="dark"] body {
                    background-color: #0b1120;
                    color: #e2e8f0;
                }
                html[data-pea-theme="dark"] #mainAppContent > div,
                html[data-pea-theme="dark"] #techMainApp,
                html[data-pea-theme="dark"] .tab-content,
                html[data-pea-theme="dark"] .bg-white:not(.leaflet-control):not(.pea-report-paper) {
                    background-color: #111827;
                    color: #e2e8f0;
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] .bg-slate-50,
                html[data-pea-theme="dark"] .bg-slate-100,
                html[data-pea-theme="dark"] .bg-gray-50 {
                    background-color: #1e293b;
                    color: #cbd5e1;
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] .text-slate-900,
                html[data-pea-theme="dark"] .text-slate-800,
                html[data-pea-theme="dark"] .text-gray-800 {
                    color: #f1f5f9;
                }
                html[data-pea-theme="dark"] .text-slate-700,
                html[data-pea-theme="dark"] .text-slate-600 {
                    color: #cbd5e1;
                }
                html[data-pea-theme="dark"] .text-slate-500,
                html[data-pea-theme="dark"] .text-slate-400 {
                    color: #94a3b8;
                }
                html[data-pea-theme="dark"] .border-slate-200,
                html[data-pea-theme="dark"] .border-slate-300,
                html[data-pea-theme="dark"] .border-b,
                html[data-pea-theme="dark"] .border-t {
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]),
                html[data-pea-theme="dark"] select:not(#txAdminBranchSelect),
                html[data-pea-theme="dark"] textarea {
                    background-color: #0f172a;
                    color: #f8fafc;
                    border-color: #475569;
                }
                html[data-pea-theme="dark"] input::placeholder,
                html[data-pea-theme="dark"] textarea::placeholder {
                    color: #64748b;
                }
            `;
            document.head.appendChild(st);
        }

        function getSavedThemeMode() {
            const v = String(rawGet(THEME_PREF_STORAGE_KEY) || 'light').toLowerCase();
            return (v === 'dark' || v === 'auto') ? v : 'light';
        }

        function applyFieldNightTheme() {
            if (!isMainOrTechPage) return;
            injectDarkModeStyles();
            const pref = getSavedThemeMode();
            const resolved = resolveNightThemeState(pref);
            document.documentElement.setAttribute('data-pea-theme', resolved);
            document.documentElement.setAttribute('data-pea-theme-pref', pref);
            const labelMap = {
                light: '🌙 <span>กลางคืน</span>',
                dark: '☀️ <span>โหมดมืด</span>',
                auto: '🌗 <span>มืดอัตโนมัติ</span>'
            };
            document.querySelectorAll('.pea-night-mode-btn').forEach((btn) => {
                btn.innerHTML = labelMap[pref] || labelMap.light;
                btn.setAttribute('aria-pressed', resolved === 'dark' ? 'true' : 'false');
                btn.title = pref === 'auto'
                    ? 'โหมดกลางคืนอัตโนมัติ (18:00-06:00) — แตะเพื่อสลับโหมดสว่าง'
                    : (pref === 'dark' ? 'กำลังเปิดโหมดกลางคืน — แตะเพื่อสลับเป็นอัตโนมัติ 18:00-06:00' : 'แตะเพื่อเปิดโหมดกลางคืนถนอมสายตา');
            });
        }

        window.cyclePeaNightThemeMode = function () {
            const cur = getSavedThemeMode();
            const next = cur === 'light' ? 'dark' : (cur === 'dark' ? 'auto' : 'light');
            rawSet(THEME_PREF_STORAGE_KEY, next);
            applyFieldNightTheme();
            const msg = next === 'dark'
                ? '🌙 เปิดโหมดกลางคืนถนอมสายตาแล้ว'
                : (next === 'auto' ? '🌗 ตั้งโหมดกลางคืนอัตโนมัติ (18:00-06:00 น.)' : '☀️ กลับสู่โหมดสว่างปกติ');
            notify(msg);
        };

        // --------------------------------------------------------------------
        // ITEM 3: Compact Top Command Header Drawer ("⚙️ จัดการระบบ ▾")
        // --------------------------------------------------------------------
        const RELOCATED_HEADER_BTN_IDS = new Set([
            'adminUserManageBtn',
            'adminGasSyncBtn',
            'cloudManagerHeaderBtn',
            'monthlyResetHeaderBtn',
            'mainHeaderPushPermBtn',
            'indexHeaderShiftHandoverBtn',
            'indexHeaderLinePatrolBtn',
            'peaOpsHandoverHdrBtn',
            'peaOpsPatrolHdrBtn'
        ]);

        function shouldRelocateHeaderNode(node) {
            if (!node || node.nodeType !== 1) return false;
            if (node.id && RELOCATED_HEADER_BTN_IDS.has(node.id)) return true;
            const onclickAttr = String(node.getAttribute('onclick') || '');
            if (onclickAttr.includes('openBackupModal')) return true;
            return false;
        }

        function initCompactCommandHeaderDrawer() {
            const hdr = document.getElementById('mainHeaderActionBtns');
            if (!hdr) return;

            if (!document.getElementById('peaNightModeToggleBtn')) {
                const nightBtn = document.createElement('button');
                nightBtn.type = 'button';
                nightBtn.id = 'peaNightModeToggleBtn';
                nightBtn.onclick = () => window.cyclePeaNightThemeMode();
                nightBtn.className = 'pea-night-mode-btn bg-slate-900/50 hover:bg-slate-900/75 text-amber-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/20 whitespace-nowrap shrink-0';
                nightBtn.innerHTML = '🌙 <span>กลางคืน</span>';
                const logoutBtn = hdr.querySelector('button[onclick*="handleLogout"]');
                if (logoutBtn) hdr.insertBefore(nightBtn, logoutBtn);
                else hdr.appendChild(nightBtn);
            }

            let drawerModal = document.getElementById('peaSystemManageDrawer');
            if (!drawerModal) {
                drawerModal = document.createElement('div');
                drawerModal.id = 'peaSystemManageDrawer';
                drawerModal.setAttribute('role', 'dialog');
                drawerModal.setAttribute('aria-modal', 'true');
                drawerModal.setAttribute('aria-label', 'เมนูจัดการระบบและเครื่องมือผู้ดูแล');
                drawerModal.className = 'no-print fixed inset-0 z-[10055] hidden bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
                drawerModal.innerHTML = `
                    <div class="bg-slate-900 text-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]">
                        <div class="px-4 py-3.5 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between">
                            <div>
                                <h3 class="text-sm font-extrabold text-white">⚙️ จัดการระบบ &amp; เครื่องมือปฏิบัติการ</h3>
                                <p class="text-[11px] text-slate-300">รวมปุ่มตั้งค่าระบบ สำรองข้อมูล ส่งมอบเวร และผู้ดูแล</p>
                            </div>
                            <button type="button" onclick="window.closePeaSystemManageDrawer()" aria-label="ปิดเมนูจัดการระบบ" class="w-8 h-8 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-base flex items-center justify-center">&times;</button>
                        </div>
                        <div id="peaSystemManageDrawerGrid" class="p-4 grid grid-cols-2 gap-2.5 overflow-y-auto"></div>
                    </div>
                `;
                drawerModal.addEventListener('click', (ev) => {
                    if (ev.target === drawerModal) window.closePeaSystemManageDrawer();
                });
                document.body.appendChild(drawerModal);
            }

            let manageBtn = document.getElementById('peaSystemManageHdrBtn');
            if (!manageBtn) {
                manageBtn = document.createElement('button');
                manageBtn.type = 'button';
                manageBtn.id = 'peaSystemManageHdrBtn';
                manageBtn.setAttribute('aria-haspopup', 'dialog');
                manageBtn.setAttribute('aria-expanded', 'false');
                manageBtn.onclick = () => window.togglePeaSystemManageDrawer();
                manageBtn.className = 'bg-white/20 hover:bg-white/30 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/25 whitespace-nowrap shrink-0';
                manageBtn.innerHTML = '⚙️ <span>จัดการระบบ ▾</span>';
                const logoutBtn = hdr.querySelector('button[onclick*="handleLogout"]');
                if (logoutBtn) hdr.insertBefore(manageBtn, logoutBtn);
                else hdr.appendChild(manageBtn);
            }

            const drawerGrid = document.getElementById('peaSystemManageDrawerGrid');
            const relocateMatchingButtons = () => {
                if (!drawerGrid) return;
                Array.from(hdr.children).forEach((child) => {
                    if (shouldRelocateHeaderNode(child)) {
                        child.classList.add('justify-center', 'py-2.5', 'w-full');
                        child.addEventListener('click', () => {
                            window.closePeaSystemManageDrawer();
                        });
                        drawerGrid.appendChild(child);
                    }
                });
            };

            relocateMatchingButtons();
            if (typeof MutationObserver !== 'undefined') {
                const mo = new MutationObserver(() => relocateMatchingButtons());
                mo.observe(hdr, { childList: true });
            }

            window.openPeaSystemManageDrawer = function () {
                relocateMatchingButtons();
                drawerModal.classList.remove('hidden');
                manageBtn.setAttribute('aria-expanded', 'true');
            };
            window.closePeaSystemManageDrawer = function () {
                drawerModal.classList.add('hidden');
                manageBtn.setAttribute('aria-expanded', 'false');
            };
            window.togglePeaSystemManageDrawer = function () {
                if (drawerModal.classList.contains('hidden')) window.openPeaSystemManageDrawer();
                else window.closePeaSystemManageDrawer();
            };
        }

        function initTechHeaderNightButton() {
            if (!document.getElementById('techMainApp') || document.getElementById('peaTechNightModeBtn')) return;
            const gpsBtn = document.getElementById('gpsToggleBtn');
            const bar = gpsBtn ? gpsBtn.parentElement : null;
            if (!bar) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'peaTechNightModeBtn';
            btn.onclick = () => window.cyclePeaNightThemeMode();
            btn.className = 'pea-night-mode-btn bg-slate-900/45 hover:bg-slate-900/70 text-amber-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/20 whitespace-nowrap';
            btn.innerHTML = '🌙 <span>กลางคืน</span>';
            const logoutBtn = bar.querySelector('button[onclick*="handleTechLogout"]');
            if (logoutBtn) bar.insertBefore(btn, logoutBtn);
            else bar.appendChild(btn);
        }

        // --------------------------------------------------------------------
        // ITEM 4: Unified Offline Pending Sync Queue ("⏳ รอซิงค์ N รายการ")
        // --------------------------------------------------------------------
        const BUFFERABLE_POST_ACTIONS = new Set([
            'patchDelta', 'saveTxLoad', 'deleteTxLoad', 'saveMeterState', 'saveUsers', 'saveGroupNodes'
        ]);
        let isFlushingOfflineQueue = false;
        const baseFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

        function readOfflineQueue() {
            try {
                const arr = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY) || '[]');
                return Array.isArray(arr) ? arr : [];
            } catch (e) { return []; }
        }

        function writeOfflineQueue(list) {
            try {
                const capped = Array.isArray(list) ? list.slice(-40) : [];
                localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(capped));
            } catch (e) {}
            updatePendingSyncBadgesUI();
        }

        function countAllPendingSyncItems() {
            let count = readOfflineQueue().length;
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i) || '';
                    if (k.startsWith('pea_meter_pending_sync_') && localStorage.getItem(k)) {
                        count++;
                    }
                }
            } catch (e) {}
            return count;
        }

        function enqueueOfflineGasWrite(urlStr, bodyStr, action) {
            if (!urlStr || !bodyStr || bodyStr.length > 350000) return;
            const list = readOfflineQueue();
            let dedupeKey = `${action}::${Date.now()}`;
            try {
                const p = JSON.parse(bodyStr);
                const idPart = p.record?.id || p.id || p.shortJobId || p.branchGroup || p.group || '';
                if (idPart) dedupeKey = `${action}::${idPart}`;
                else if (action === 'saveUsers' || action === 'saveGroupNodes') dedupeKey = action;
            } catch (e) {}
            const filtered = list.filter((it) => it && it.dedupeKey !== dedupeKey);
            filtered.push({
                id: 'oq_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                dedupeKey,
                action,
                url: urlStr,
                body: bodyStr,
                queuedAt: Date.now()
            });
            writeOfflineQueue(filtered);
        }

        function ensureHeaderPendingSyncBadge() {
            let badge = document.getElementById('peaPendingSyncBadge');
            if (badge) return badge;
            const targetContainer =
                document.getElementById('mainHeaderActionBtns') ||
                document.getElementById('gpsToggleBtn')?.parentElement ||
                document.getElementById('syncTxCloudBtn')?.parentElement;
            if (!targetContainer) return null;
            badge = document.createElement('button');
            badge.type = 'button';
            badge.id = 'peaPendingSyncBadge';
            badge.onclick = () => window.flushPeaOfflinePendingQueueNow(true);
            badge.className = 'no-print hidden bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold shadow-sm transition items-center gap-1 border border-amber-200 whitespace-nowrap shrink-0';
            targetContainer.insertBefore(badge, targetContainer.firstChild);
            return badge;
        }

        function updatePendingSyncBadgesUI() {
            const badge = ensureHeaderPendingSyncBadge();
            if (!badge) return;
            const count = countAllPendingSyncItems();
            const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (count > 0) {
                badge.classList.remove('hidden');
                badge.classList.add('flex');
                badge.textContent = isFlushingOfflineQueue
                    ? `🔄 กำลังซิงค์ ${count} รายการ...`
                    : `⏳ รอซิงค์ ${count} รายการ`;
                badge.title = 'แตะเพื่อส่งข้อมูลค้างซิงค์ขึ้น Google Sheets ทันที';
            } else if (isOffline) {
                badge.classList.remove('hidden');
                badge.classList.add('flex');
                badge.textContent = '📡 โหมดออฟไลน์';
                badge.title = 'ขณะนี้ออฟไลน์ ข้อมูลที่บันทึกจะเข้าคิวซิงค์อัตโนมัติเมื่อมีสัญญาณ';
            } else {
                badge.classList.add('hidden');
                badge.classList.remove('flex');
            }
        }

        function refreshOfflineBodyAuth(rawBodyStr) {
            if (typeof rawBodyStr !== 'string' || !rawBodyStr) return rawBodyStr;
            try {
                const parsed = JSON.parse(rawBodyStr);
                if (!parsed || typeof parsed !== 'object') return rawBodyStr;
                const curUser = String(rawGet('elec_app_current_user') || '').trim();
                const curToken = String(rawGet('elec_app_session_token') || '').trim();
                if (curUser && curToken) {
                    parsed.authUser = curUser;
                    parsed.authToken = curToken;
                    if ('sessionToken' in parsed) parsed.sessionToken = curToken;
                    if ('adminUser' in parsed) parsed.adminUser = curUser;
                    if ('adminToken' in parsed) parsed.adminToken = curToken;
                }
                return JSON.stringify(parsed);
            } catch (e) {
                return rawBodyStr;
            }
        }

        async function isGasResponseConfirmedSuccess(res) {
            if (!res) return { ok: false, targetApiUrl: '' };
            if (res.type === 'opaque') return { ok: true, targetApiUrl: '' };
            if (!res.ok) return { ok: false, targetApiUrl: '' };
            try {
                const txt = String(await res.clone().text() || '').trim();
                if (!txt || txt.charAt(0) === '<') return { ok: false, targetApiUrl: '' };
                const data = JSON.parse(txt);
                if (!data || typeof data !== 'object') return { ok: false, targetApiUrl: '' };
                if (
                    data.status === 'error' ||
                    data.result === 'error' ||
                    data.ok === false ||
                    data.busy === true ||
                    data.unauthorized === true ||
                    data.wrongNode === true ||
                    data.skippedBusyRam === true ||
                    data.skippedQuota === true ||
                    data.patched === false
                ) {
                    return {
                        ok: false,
                        targetApiUrl: typeof data.targetApiUrl === 'string' ? data.targetApiUrl.trim() : '',
                        unauthorized: Boolean(data.unauthorized)
                    };
                }
                return { ok: true, targetApiUrl: '' };
            } catch (e) {
                return { ok: false, targetApiUrl: '' };
            }
        }

        window.flushPeaOfflinePendingQueueNow = async function (manualTrigger) {
            if (isFlushingOfflineQueue || !baseFetch) return { flushed: 0, remaining: countAllPendingSyncItems() };
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                if (manualTrigger) notify('📡 ยังไม่มีสัญญาณอินเทอร์เน็ต ระบบจะซิงค์ให้อัตโนมัติทันทีที่ออนไลน์');
                updatePendingSyncBadgesUI();
                return { flushed: 0, remaining: countAllPendingSyncItems() };
            }
            const queue = readOfflineQueue();
            if (!queue.length) {
                if (typeof window.retryAllOfflineTechSyncNow === 'function' && manualTrigger) {
                    try { window.retryAllOfflineTechSyncNow(); } catch (e) {}
                }
                updatePendingSyncBadgesUI();
                return { flushed: 0, remaining: 0 };
            }
            isFlushingOfflineQueue = true;
            updatePendingSyncBadgesUI();
            const remaining = [];
            let flushed = 0;
            let sawAuthFailure = false;
            for (const item of queue) {
                try {
                    const refreshedBody = refreshOfflineBodyAuth(item.body);
                    let targetUrl = item.url;
                    let res = await baseFetch(targetUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: refreshedBody
                    });
                    let check = await isGasResponseConfirmedSuccess(res);
                    if (!check.ok && check.targetApiUrl && /^https:\/\/script\.google\.com\/macros\/s\//i.test(check.targetApiUrl)) {
                        targetUrl = check.targetApiUrl;
                        res = await baseFetch(targetUrl, {
                            method: 'POST',
                            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                            body: refreshedBody
                        });
                        check = await isGasResponseConfirmedSuccess(res);
                    }
                    if (check.ok) {
                        flushed++;
                    } else {
                        if (check.unauthorized) sawAuthFailure = true;
                        remaining.push({ ...item, url: targetUrl, body: refreshedBody });
                    }
                } catch (err) {
                    remaining.push(item);
                }
            }
            isFlushingOfflineQueue = false;
            writeOfflineQueue(remaining);
            if (flushed > 0) {
                notify(`✅ ซิงค์ข้อมูลออฟไลน์ขึ้นคลาวด์สำเร็จ ${flushed} รายการ`);
            } else if (manualTrigger && remaining.length > 0) {
                notify(sawAuthFailure
                    ? '🔑 เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่เพื่อส่งข้อมูลที่ค้างซิงค์'
                    : `⏳ เซิร์ฟเวอร์คิวเต็มชั่วคราว ระบบเก็บคิวไว้ ${remaining.length} รายการเพื่อส่งซ้ำอัตโนมัติ`);
            }
            return { flushed, remaining: remaining.length };
        };

        if (baseFetch && !window.__peaV282OfflineFetchWrapped) {
            window.__peaV282OfflineFetchWrapped = true;
            window.fetch = async function (input, init) {
                const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : String(input || ''));
                const method = String((init && init.method) || 'GET').toUpperCase();
                const isGas = /script\.google\.com|script\.googleusercontent\.com/i.test(urlStr);
                let action = '';
                if (isGas && method === 'POST' && init && typeof init.body === 'string') {
                    try {
                        const parsed = JSON.parse(init.body);
                        if (!parsed.ramOnly) action = String(parsed.action || '').trim();
                    } catch (e) {}
                }
                try {
                    const res = await baseFetch(input, init);
                    if (isGas && method === 'POST' && BUFFERABLE_POST_ACTIONS.has(action) && init && typeof init.body === 'string') {
                        const check = await isGasResponseConfirmedSuccess(res);
                        if (!check.ok && !check.unauthorized) {
                            enqueueOfflineGasWrite(check.targetApiUrl || urlStr, init.body, action);
                        }
                    }
                    return res;
                } catch (err) {
                    if (isGas && method === 'POST' && BUFFERABLE_POST_ACTIONS.has(action) && init && typeof init.body === 'string') {
                        enqueueOfflineGasWrite(urlStr, init.body, action);
                    }
                    throw err;
                }
            };
        }

        window.addEventListener('online', () => {
            updatePendingSyncBadgesUI();
            window.flushPeaOfflinePendingQueueNow(false);
        });
        window.addEventListener('offline', () => updatePendingSyncBadgesUI());

        // --------------------------------------------------------------------
        // ITEM 5B: Proactive Google Sheets Branch Quota Early-Warning Banner
        // --------------------------------------------------------------------
        function refreshSheetsQuotaWarningBanner() {
            const mainWrap = document.getElementById('mainAppContent');
            if (!mainWrap || !window.PeaNodeBalancer || typeof window.PeaNodeBalancer.computeBranchQuotaMetrics !== 'function') return;
            if (rawGet('elec_app_logged_in') !== 'true') return;
            try {
                if (sessionStorage.getItem(QUOTA_DISMISS_SESSION_KEY) === '1') return;
            } catch (e) {}

            let outages = [], faults = [], txRecords = [], closedReg = {}, deletedReg = {};
            try { outages = JSON.parse(rawGet('elecReportsComplete_all') || '[]'); } catch (e) {}
            try { faults = JSON.parse(rawGet('fault_reports_all') || '[]'); } catch (e) {}
            try { txRecords = JSON.parse(rawGet('elec_tx_load_records_v1') || '[]'); } catch (e) {}
            try { closedReg = JSON.parse(rawGet('elec_closed_jobs_registry') || '{}'); } catch (e) {}
            try { deletedReg = JSON.parse(rawGet('elec_deleted_jobs_registry') || '{}'); } catch (e) {}

            const curGroup = (window.PeaCore && typeof window.PeaCore.getCurrentUserGroup === 'function')
                ? window.PeaCore.getCurrentUserGroup()
                : String(rawGet('elec_app_current_group') || 'กฟส.บึง');
            const isAdmin = (window.PeaCore && typeof window.PeaCore.isCurrentUserAdmin === 'function')
                ? window.PeaCore.isCurrentUserAdmin()
                : String(rawGet('elec_app_current_role') || '').startsWith('admin');

            const rows = window.PeaNodeBalancer.computeBranchQuotaMetrics({
                outages,
                faults,
                txRecords,
                closedRegistry: closedReg,
                deletedRegistry: deletedReg,
                knownBranches: curGroup ? [curGroup] : []
            });
            const state = evaluateSheetsQuotaBannerState(rows, curGroup, isAdmin);
            let banner = document.getElementById('peaQuotaWarningBanner');

            if (!state.visible) {
                if (banner) banner.classList.add('hidden');
                return;
            }

            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'peaQuotaWarningBanner';
                banner.setAttribute('role', 'region');
                banner.setAttribute('aria-label', 'แจ้งเตือนโควตาข้อมูล Google Sheets');
                const tab1El = document.getElementById('tab1');
                if (tab1El && tab1El.parentElement) {
                    tab1El.parentElement.insertBefore(banner, tab1El);
                }
            }
            const isCrit = state.level === 'critical';
            banner.className = `no-print px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                isCrit ? 'bg-rose-50 border-rose-300 text-rose-950' : 'bg-amber-50 border-amber-300 text-amber-950'
            }`;
            banner.innerHTML = `
                <div class="font-bold flex-1 min-w-[200px]">${escHtml(state.messageTh)}</div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick="if(typeof openMonthlyResetModal==='function') openMonthlyResetModal(); else if(typeof openCloudNodeManagerModal==='function') openCloudNodeManagerModal();" class="${
                        isCrit ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                    } text-white font-extrabold px-3 py-1.5 rounded-xl text-[11px] shadow-sm transition whitespace-nowrap">🧹 ตัดยอด Excel</button>
                    <button type="button" aria-label="ซ่อนแถบเตือนโควตาชั่วคราว" onclick="try{sessionStorage.setItem('${QUOTA_DISMISS_SESSION_KEY}','1');}catch(e){} document.getElementById('peaQuotaWarningBanner')?.classList.add('hidden');" class="px-2 py-1 rounded-lg hover:bg-black/10 font-bold">✕</button>
                </div>
            `;
        }

        // --------------------------------------------------------------------
        // ITEM 1: Universal Responsive GPS Map Picker (Desktop Modal / Mobile Fullscreen)
        // --------------------------------------------------------------------
        let uniMapInstance = null;
        let uniMarker = null;
        let uniHybridLayer = null;
        let uniStreetLayer = null;
        let uniIsHybrid = true;
        let uniActiveOpts = null;
        let uniPickedCoords = null;
        let leafletLoadPromise = null;

        function ensureLeafletReady() {
            if (window.L && typeof window.L.map === 'function') return Promise.resolve(true);
            if (leafletLoadPromise) return leafletLoadPromise;
            leafletLoadPromise = new Promise((resolve) => {
                if (!document.querySelector('link[href*="leaflet.css"]')) {
                    const css = document.createElement('link');
                    css.rel = 'stylesheet';
                    css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
                    document.head.appendChild(css);
                }
                const s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
                s.onload = () => resolve(Boolean(window.L));
                s.onerror = () => {
                    const s2 = document.createElement('script');
                    s2.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
                    s2.onload = () => resolve(Boolean(window.L));
                    s2.onerror = () => { leafletLoadPromise = null; resolve(false); };
                    document.head.appendChild(s2);
                };
                document.head.appendChild(s);
            });
            return leafletLoadPromise;
        }

        function resolveBranchDefaultCenter() {
            try {
                const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                if (Array.isArray(pins)) {
                    const valid = pins.find((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));
                    if (valid) return { lat: Number(valid.lat), lon: Number(valid.lon) };
                }
            } catch (e) {}
            return { lat: 13.0816, lon: 101.0825 };
        }

        function renderInlineCoordChipForInput(inputEl, lat, lon) {
            if (!inputEl || !inputEl.parentElement) return;
            const chipId = `peaUniGpsChip_${inputEl.id || 'default'}`;
            let chip = document.getElementById(chipId);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
                if (chip) chip.remove();
                return;
            }
            if (!chip) {
                chip = document.createElement('div');
                chip.id = chipId;
                chip.className = 'no-print mt-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[11px]';
                inputEl.insertAdjacentElement('afterend', chip);
            }
            const latFixed = Number(lat).toFixed(6);
            const lonFixed = Number(lon).toFixed(6);
            const gUrl = `https://www.google.com/maps?q=${latFixed},${lonFixed}`;
            chip.innerHTML = `
                <span class="font-bold text-emerald-900 font-mono">📍 พิกัดที่เลือก: ${latFixed}, ${lonFixed}</span>
                <div class="flex items-center gap-1.5">
                    <a href="${gUrl}" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline font-bold">เปิด Maps ↗</a>
                    <button type="button" onclick="window.openUniversalPeaGpsPicker({ inputId: '${escHtml(inputEl.id)}' })" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded-lg font-bold">🗺️ เปลี่ยนจุด</button>
                </div>
            `;
        }

        function ensureUniversalGpsPickerModal() {
            let modal = document.getElementById('peaUniversalGpsPickerModal');
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'peaUniversalGpsPickerModal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-labelledby', 'peaUniGpsModalTitle');
            modal.className = 'no-print fixed inset-0 z-[10075] hidden bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 md:p-4';
            modal.innerHTML = `
                <div id="peaUniGpsDialogCard" class="bg-white w-screen h-[100dvh] md:w-full md:max-w-2xl md:h-[82vh] md:max-h-[720px] rounded-none md:rounded-2xl shadow-2xl overflow-hidden flex flex-col border-0 md:border md:border-slate-300">
                    <div class="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                        <div class="min-w-0">
                            <h3 id="peaUniGpsModalTitle" class="text-xs sm:text-sm font-extrabold text-amber-300 truncate">🗺️ แตะเลือกพิกัดจุดเกิดเหตุ / อุปกรณ์บนแผนที่</h3>
                            <p id="peaUniGpsSubHint" class="text-[10.5px] text-slate-300 truncate">บนมือถือ: แตะจุดบนแผนที่แล้วย่อกลับพร้อมใส่พิกัดให้อัตโนมัติ</p>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" id="peaUniGpsAutoCollapseBtn" onclick="window.toggleUniGpsAutoCollapse()" class="md:hidden bg-emerald-600 text-white px-2 py-1 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap">⚡ แตะจุดแล้วย่อ: เปิด</button>
                            <button type="button" id="peaUniGpsLayerBtn" onclick="window.toggleUniGpsLayer()" class="bg-slate-700 hover:bg-slate-600 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">🛰️ ดาวเทียม</button>
                            <button type="button" onclick="window.closeUniversalPeaGpsPicker()" aria-label="ปิดแผนที่เลือกพิกัด" class="bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 rounded-lg text-xs font-extrabold">✕ ปิด</button>
                        </div>
                    </div>
                    <div class="p-2 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5 shrink-0">
                        <input type="text" id="peaUniGpsSearchInput" onkeydown="if(event.key==='Enter'){event.preventDefault();window.searchUniversalPeaGpsPlace();}" placeholder="ค้นหาชื่อซอย หมู่บ้าน รหัสสวิตช์ หรือวาง Lat, Lon..." aria-label="ค้นหาสถานที่บนแผนที่" class="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl">
                        <button type="button" onclick="window.searchUniversalPeaGpsPlace()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0">🔍 ค้นหา</button>
                        <button type="button" onclick="window.locateMyGpsInUniversalPicker()" class="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-xl text-xs font-extrabold shrink-0 whitespace-nowrap">📍 พิกัดฉัน</button>
                    </div>
                    <div id="peaUniGpsSearchResults" class="hidden max-h-36 overflow-y-auto bg-white border-b border-slate-200 divide-y divide-slate-100 text-xs shrink-0"></div>
                    <div id="peaUniGpsMapCanvas" class="flex-1 w-full bg-slate-200 min-h-[260px]"></div>
                    <div class="px-3.5 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div id="peaUniGpsCoordReadout" class="text-xs font-mono font-bold text-slate-700 truncate">แตะบนแผนที่เพื่อปักหมุดพิกัด</div>
                        <div class="flex items-center gap-2 ml-auto">
                            <button type="button" onclick="window.closeUniversalPeaGpsPicker()" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">ยกเลิก</button>
                            <button type="button" id="peaUniGpsConfirmBtn" onclick="window.confirmUniversalPeaGpsSelection()" class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow">✅ ใช้พิกัดนี้</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            return modal;
        }

        let uniAutoCollapseMobile = true;

        window.toggleUniGpsAutoCollapse = function () {
            uniAutoCollapseMobile = !uniAutoCollapseMobile;
            const btn = document.getElementById('peaUniGpsAutoCollapseBtn');
            if (btn) {
                btn.textContent = uniAutoCollapseMobile ? '⚡ แตะจุดแล้วย่อ: เปิด' : '⚡ แตะจุดแล้วย่อ: ปิด';
                btn.className = uniAutoCollapseMobile
                    ? 'md:hidden bg-emerald-600 text-white px-2 py-1 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap'
                    : 'md:hidden bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap';
            }
        };

        window.toggleUniGpsLayer = function () {
            if (!uniMapInstance || !uniHybridLayer || !uniStreetLayer) return;
            uniIsHybrid = !uniIsHybrid;
            if (uniIsHybrid) {
                if (uniMapInstance.hasLayer(uniStreetLayer)) uniMapInstance.removeLayer(uniStreetLayer);
                uniHybridLayer.addTo(uniMapInstance);
            } else {
                if (uniMapInstance.hasLayer(uniHybridLayer)) uniMapInstance.removeLayer(uniHybridLayer);
                uniStreetLayer.addTo(uniMapInstance);
            }
            const btn = document.getElementById('peaUniGpsLayerBtn');
            if (btn) btn.textContent = uniIsHybrid ? '🛰️ ดาวเทียม' : '🗺️ แผนที่ถนน';
        };

        function setUniPickerMarker(lat, lon, panTo) {
            if (!uniMapInstance || !window.L) return;
            const cleanLat = Number(Number(lat).toFixed(6));
            const cleanLon = Number(Number(lon).toFixed(6));
            uniPickedCoords = { lat: cleanLat, lon: cleanLon };
            if (!uniMarker) {
                uniMarker = window.L.marker([cleanLat, cleanLon], { draggable: true }).addTo(uniMapInstance);
                uniMarker.on('dragend', () => {
                    const pos = uniMarker.getLatLng();
                    setUniPickerMarker(pos.lat, pos.lng, false);
                });
            } else {
                uniMarker.setLatLng([cleanLat, cleanLon]);
            }
            if (panTo) uniMapInstance.setView([cleanLat, cleanLon], Math.max(uniMapInstance.getZoom() || 15, 16));
            const readout = document.getElementById('peaUniGpsCoordReadout');
            if (readout) readout.textContent = `📍 ${cleanLat.toFixed(6)}, ${cleanLon.toFixed(6)}`;
        }

        function applyUniPickedCoordsToTarget(lat, lon) {
            const opts = uniActiveOpts || {};
            const inputEl = opts.inputId ? document.getElementById(opts.inputId) : null;
            const lonEl = opts.lonInputId ? document.getElementById(opts.lonInputId) : null;
            const latStr = Number(lat).toFixed(6);
            const lonStr = Number(lon).toFixed(6);
            const mapsUrl = `https://www.google.com/maps?q=${latStr},${lonStr}`;

            if (inputEl && lonEl) {
                inputEl.value = latStr;
                lonEl.value = lonStr;
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                lonEl.dispatchEvent(new Event('input', { bubbles: true }));
            } else if (inputEl) {
                if (opts.format === 'latlon') {
                    inputEl.value = `${latStr}, ${lonStr}`;
                } else if (opts.appendMode) {
                    const cur = String(inputEl.value || '')
                        .replace(/https?:\/\/(?:www\.)?google\.com\/maps\?q=[-0-9.,]+/gi, '')
                        .replace(/\(\s*-?\d{1,2}\.\d{4,}\s*,\s*-?\d{2,3}\.\d{4,}\s*\)/g, '')
                        .trim();
                    inputEl.value = cur ? `${cur} (${latStr}, ${lonStr})` : `${latStr}, ${lonStr}`;
                } else {
                    inputEl.value = opts.preferUrl ? mapsUrl : `${latStr}, ${lonStr}`;
                }
                inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                renderInlineCoordChipForInput(inputEl, Number(latStr), Number(lonStr));
            }
            if (typeof opts.onPick === 'function') {
                try { opts.onPick({ lat: Number(latStr), lon: Number(lonStr), url: mapsUrl }); } catch (e) {}
            }
        }

        window.confirmUniversalPeaGpsSelection = function () {
            if (!uniPickedCoords) {
                notify('⚠️ กรุณาแตะเลือกจุดบนแผนที่ก่อนยืนยันพิกัด');
                return;
            }
            applyUniPickedCoordsToTarget(uniPickedCoords.lat, uniPickedCoords.lon);
            window.closeUniversalPeaGpsPicker();
            notify(`📍 เลือกพิกัด ${uniPickedCoords.lat.toFixed(6)}, ${uniPickedCoords.lon.toFixed(6)} เรียบร้อย`);
        };

        window.closeUniversalPeaGpsPicker = function () {
            const modal = document.getElementById('peaUniversalGpsPickerModal');
            if (modal) modal.classList.add('hidden');
        };

        window.locateMyGpsInUniversalPicker = function () {
            if (!navigator.geolocation) {
                notify('⚠️ เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS');
                return;
            }
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setUniPickerMarker(pos.coords.latitude, pos.coords.longitude, true);
                    if (window.innerWidth < 768 && uniAutoCollapseMobile) {
                        window.confirmUniversalPeaGpsSelection();
                    }
                },
                () => notify('⚠️ ไม่สามารถดึงตำแหน่ง GPS ปัจจุบันได้ กรุณาเปิดสิทธิ์ตำแหน่ง'),
                { enableHighAccuracy: true, timeout: 10000 }
            );
        };

        window.searchUniversalPeaGpsPlace = async function () {
            const inp = document.getElementById('peaUniGpsSearchInput');
            const box = document.getElementById('peaUniGpsSearchResults');
            if (!inp || !box) return;
            const q = String(inp.value || '').trim();
            if (!q) { box.classList.add('hidden'); return; }

            const direct = parseLatLonPair(q);
            if (direct) {
                box.classList.add('hidden');
                setUniPickerMarker(direct.lat, direct.lon, true);
                return;
            }

            const matches = [];
            const qLower = q.toLowerCase();
            try {
                const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                if (Array.isArray(pins)) {
                    for (const p of pins) {
                        if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) continue;
                        const hay = `${p.name || ''} ${p.scadaNode?.id || ''} ${p.scadaNode?.peaNo || ''}`.toLowerCase();
                        if (hay.includes(qLower)) {
                            matches.push({ label: `⚡ ${p.scadaNode?.id || p.name}`, lat: Number(p.lat), lon: Number(p.lon) });
                            if (matches.length >= 6) break;
                        }
                    }
                }
            } catch (e) {}

            try {
                if (matches.length < 6 && typeof navigator !== 'undefined' && navigator.onLine !== false && baseFetch) {
                    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=th&limit=5&q=${encodeURIComponent(q)}`;
                    const res = await baseFetch(url, { headers: { 'Accept-Language': 'th' } });
                    if (res && res.ok) {
                        const data = await res.json();
                        if (Array.isArray(data)) {
                            data.forEach((d) => {
                                if (d && d.lat && d.lon) {
                                    matches.push({ label: `📍 ${d.display_name}`, lat: parseFloat(d.lat), lon: parseFloat(d.lon) });
                                }
                            });
                        }
                    }
                }
            } catch (e) {}

            if (!matches.length) {
                box.innerHTML = '<div class="px-3 py-2 text-slate-500">ไม่พบสถานที่ที่ค้นหา — สามารถเลื่อนแตะบนแผนที่ได้โดยตรง</div>';
                box.classList.remove('hidden');
                return;
            }
            box.innerHTML = matches.map((m) => `
                <button type="button" data-lat="${m.lat}" data-lon="${m.lon}" class="w-full text-left px-3 py-2 hover:bg-indigo-50 font-semibold text-slate-800 truncate">
                    ${escHtml(m.label)}
                </button>
            `).join('');
            box.querySelectorAll('button[data-lat]').forEach((b) => {
                b.addEventListener('click', () => {
                    const lat = parseFloat(b.getAttribute('data-lat'));
                    const lon = parseFloat(b.getAttribute('data-lon'));
                    box.classList.add('hidden');
                    setUniPickerMarker(lat, lon, true);
                });
            });
            box.classList.remove('hidden');
        };

        window.openUniversalPeaGpsPicker = async function (options) {
            uniActiveOpts = options || {};
            const modal = ensureUniversalGpsPickerModal();
            const titleEl = document.getElementById('peaUniGpsModalTitle');
            if (titleEl) titleEl.textContent = uniActiveOpts.title || '🗺️ แตะเลือกพิกัดบนแผนที่';
            modal.classList.remove('hidden');

            const ok = await ensureLeafletReady();
            if (!ok || !window.L) {
                notify('⚠️ โหลดแผนที่ไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
                return;
            }

            const canvas = document.getElementById('peaUniGpsMapCanvas');
            if (!uniMapInstance && canvas) {
                uniMapInstance = window.L.map(canvas, { zoomControl: true, attributionControl: false });
                uniHybridLayer = window.L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 21 });
                uniStreetLayer = window.L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom: 21 });
                uniHybridLayer.addTo(uniMapInstance);
                uniMapInstance.on('click', (ev) => {
                    setUniPickerMarker(ev.latlng.lat, ev.latlng.lng, false);
                    if (window.innerWidth < 768 && uniAutoCollapseMobile) {
                        setTimeout(() => window.confirmUniversalPeaGpsSelection(), 140);
                    }
                });
            }

            let initCoord = null;
            const inputEl = uniActiveOpts.inputId ? document.getElementById(uniActiveOpts.inputId) : null;
            const lonEl = uniActiveOpts.lonInputId ? document.getElementById(uniActiveOpts.lonInputId) : null;
            if (inputEl && lonEl) {
                const la = parseFloat(inputEl.value);
                const lo = parseFloat(lonEl.value);
                if (Number.isFinite(la) && Number.isFinite(lo)) initCoord = { lat: la, lon: lo };
            } else if (inputEl && inputEl.value) {
                initCoord = parseLatLonPair(inputEl.value);
            }

            const center = initCoord || resolveBranchDefaultCenter();
            setTimeout(() => {
                if (!uniMapInstance) return;
                uniMapInstance.invalidateSize();
                uniMapInstance.setView([center.lat, center.lon], initCoord ? 17 : 14);
                if (initCoord) {
                    setUniPickerMarker(initCoord.lat, initCoord.lon, false);
                } else {
                    uniPickedCoords = null;
                    if (uniMarker) { uniMapInstance.removeLayer(uniMarker); uniMarker = null; }
                    const readout = document.getElementById('peaUniGpsCoordReadout');
                    if (readout) readout.textContent = 'แตะบนแผนที่เพื่อปักหมุดพิกัด';
                }
            }, 90);
        };

        // --------------------------------------------------------------------
        // ITEM 7: Camera & Photo Barcode / QR Code Scanner
        // --------------------------------------------------------------------
        let scannerStream = null;
        let scannerLoopActive = false;
        let scannerTargetInputId = '';

        function ensureBarcodeScannerStylesAndModal() {
            if (!document.getElementById('peaBarcodeScannerStyle')) {
                const st = document.createElement('style');
                st.id = 'peaBarcodeScannerStyle';
                st.textContent = `
                    #peaBarcodeScannerModal {
                        position: fixed; inset: 0; z-index: 10080;
                        background: rgba(2, 6, 23, 0.78);
                        display: none; align-items: center; justify-content: center;
                        padding: 12px; font-family: 'Prompt', 'Sarabun', sans-serif;
                    }
                    #peaBarcodeScannerModal.pea-scan-open { display: flex; }
                    .pea-scan-card {
                        background: #0f172a; color: #f8fafc; width: 100%; max-width: 430px;
                        border-radius: 18px; border: 1px solid #334155; overflow: hidden;
                        box-shadow: 0 24px 48px rgba(0,0,0,0.45);
                    }
                    .pea-scan-hdr {
                        padding: 12px 14px; background: #1e293b; border-bottom: 1px solid #334155;
                        display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    }
                    .pea-scan-video-wrap {
                        position: relative; background: #020617; width: 100%; aspect-ratio: 4/3;
                        display: flex; align-items: center; justify-content: center; overflow: hidden;
                    }
                    .pea-scan-video-wrap video { width: 100%; height: 100%; object-fit: cover; }
                    .pea-scan-reticle {
                        position: absolute; width: 74%; height: 46%; border: 2px solid #34d399;
                        border-radius: 12px; box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.38); pointer-events: none;
                    }
                    .pea-scan-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
                    .pea-scan-row { display: flex; gap: 8px; align-items: center; }
                    .pea-scan-btn {
                        border: 0; border-radius: 10px; padding: 9px 12px; font-weight: 700;
                        font-size: 12.5px; cursor: pointer; font-family: inherit;
                    }
                    .pea-scan-input {
                        flex: 1; padding: 8px 10px; border-radius: 10px; border: 1px solid #475569;
                        background: #1e293b; color: #fff; font-size: 13px; font-family: monospace;
                    }
                    @media print { #peaBarcodeScannerModal, .pea-inline-scan-btn { display: none !important; } }
                `;
                document.head.appendChild(st);
            }

            let modal = document.getElementById('peaBarcodeScannerModal');
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'peaBarcodeScannerModal';
            modal.className = 'no-print';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-labelledby', 'peaBarcodeScannerTitle');
            modal.innerHTML = `
                <div class="pea-scan-card">
                    <div class="pea-scan-hdr">
                        <div id="peaBarcodeScannerTitle" style="font-weight:800;font-size:13.5px;color:#fcd34d;">📷 สแกนบาร์โค้ด / QR มิเตอร์ &amp; หม้อแปลง</div>
                        <button type="button" class="pea-scan-btn" style="background:#dc2626;color:#fff;padding:5px 10px;" onclick="window.closePeaBarcodeScanner()">✕ ปิด</button>
                    </div>
                    <div class="pea-scan-video-wrap">
                        <video id="peaBarcodeVideoEl" playsinline muted autoplay></video>
                        <div class="pea-scan-reticle"></div>
                    </div>
                    <div class="pea-scan-body">
                        <div id="peaBarcodeStatusText" style="font-size:12px;color:#94a3b8;">เล็งบาร์โค้ดหรือ QR ให้อยู่ในกรอบสีเขียว หรือถ่ายรูปป้าย</div>
                        <input type="file" id="peaBarcodeImageInput" accept="image/*" capture="environment" style="display:none" onchange="window.handlePeaBarcodeImageFile(event)">
                        <div class="pea-scan-row">
                            <button type="button" class="pea-scan-btn" style="flex:1;background:#2563eb;color:#fff;" onclick="document.getElementById('peaBarcodeImageInput').click()">📸 ถ่ายรูป / เลือกรูปบาร์โค้ด</button>
                        </div>
                        <div class="pea-scan-row">
                            <input type="text" id="peaBarcodeManualInput" class="pea-scan-input" placeholder="หรือวางข้อความ/รหัสที่สแกนได้..." onkeydown="if(event.key==='Enter'){event.preventDefault();window.confirmPeaBarcodeManual();}">
                            <button type="button" class="pea-scan-btn" style="background:#059669;color:#fff;" onclick="window.confirmPeaBarcodeManual()">✅ ใช้รหัส</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            return modal;
        }

        function stopBarcodeCamera() {
            scannerLoopActive = false;
            if (scannerStream) {
                try { scannerStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
                scannerStream = null;
            }
            const vid = document.getElementById('peaBarcodeVideoEl');
            if (vid) vid.srcObject = null;
        }

        function commitScannedBarcodeValue(rawVal) {
            const clean = extractCleanSerialFromBarcodeText(rawVal);
            if (!clean) {
                notify('⚠️ ไม่พบรหัสหมายเลขในภาพ กรุณาลองใหม่หรือพิมพ์ระบุ');
                return false;
            }
            const inp = scannerTargetInputId ? document.getElementById(scannerTargetInputId) : null;
            if (inp) {
                inp.value = typeof window.normalizePeaNo === 'function' && scannerTargetInputId === 'peaNoInput'
                    ? window.normalizePeaNo(clean)
                    : clean;
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
            }
            window.closePeaBarcodeScanner();
            notify(`✅ สแกนรหัส ${clean} สำเร็จ`);
            return true;
        }

        function createDetectorSafe() {
            if (typeof window.BarcodeDetector !== 'function') return null;
            try {
                return new window.BarcodeDetector({
                    formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'itf', 'codabar', 'data_matrix']
                });
            } catch (e) {
                try { return new window.BarcodeDetector(); } catch (e2) { return null; }
            }
        }

        window.openPeaBarcodeScanner = async function (opts) {
            const options = typeof opts === 'string' ? { targetInputId: opts } : (opts || {});
            scannerTargetInputId = String(options.targetInputId || '');
            const modal = ensureBarcodeScannerStylesAndModal();
            const titleEl = document.getElementById('peaBarcodeScannerTitle');
            if (titleEl && options.label) titleEl.textContent = `📷 ${options.label}`;
            const manualInp = document.getElementById('peaBarcodeManualInput');
            const targetEl = scannerTargetInputId ? document.getElementById(scannerTargetInputId) : null;
            if (manualInp) manualInp.value = targetEl ? targetEl.value : '';
            const statusEl = document.getElementById('peaBarcodeStatusText');
            modal.classList.add('pea-scan-open');

            const detector = createDetectorSafe();
            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
                if (statusEl) statusEl.textContent = 'เบราว์เซอร์นี้ไม่เปิดกล้องสด — กดปุ่ม "📸 ถ่ายรูป / เลือกรูปบาร์โค้ด" ด้านล่างได้เลย';
                return;
            }
            try {
                scannerStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
                    audio: false
                });
                const vid = document.getElementById('peaBarcodeVideoEl');
                if (vid) {
                    vid.srcObject = scannerStream;
                    await vid.play().catch(() => {});
                }
                if (!detector) {
                    if (statusEl) statusEl.textContent = 'กล้องพร้อมแล้ว — หากเครื่องไม่สแกนอัตโนมัติ ให้กดปุ่มถ่ายรูปบาร์โค้ดหรือพิมพ์รหัส';
                    return;
                }
                if (statusEl) statusEl.textContent = '🟢 กำลังสแกนบาร์โค้ด/QR อัตโนมัติ... เล็งให้อยู่ในกรอบสีเขียว';
                scannerLoopActive = true;
                const tick = async () => {
                    if (!scannerLoopActive) return;
                    const v = document.getElementById('peaBarcodeVideoEl');
                    if (v && v.readyState >= 2) {
                        try {
                            const codes = await detector.detect(v);
                            if (Array.isArray(codes) && codes.length > 0 && codes[0].rawValue) {
                                if (commitScannedBarcodeValue(codes[0].rawValue)) return;
                            }
                        } catch (e) {}
                    }
                    if (scannerLoopActive) setTimeout(tick, 220);
                };
                setTimeout(tick, 260);
            } catch (err) {
                if (statusEl) statusEl.textContent = 'ไม่สามารถเปิดกล้องสดได้ — กรุณากดปุ่ม "📸 ถ่ายรูป / เลือกรูปบาร์โค้ด" แทน';
            }
        };

        window.handlePeaBarcodeImageFile = async function (ev) {
            const file = ev?.target?.files?.[0];
            if (!file) return;
            const statusEl = document.getElementById('peaBarcodeStatusText');
            const detector = createDetectorSafe();
            if (!detector || typeof createImageBitmap !== 'function') {
                if (statusEl) statusEl.textContent = 'อุปกรณ์นี้ไม่รองรับตัวอ่านบาร์โค้ดในเบราว์เซอร์ กรุณาพิมพ์รหัสในช่องด้านล่าง';
                return;
            }
            try {
                if (statusEl) statusEl.textContent = '⏳ กำลังถอดรหัสบาร์โค้ดจากรูปภาพ...';
                const bmp = await createImageBitmap(file);
                const codes = await detector.detect(bmp);
                if (Array.isArray(codes) && codes.length > 0 && codes[0].rawValue) {
                    commitScannedBarcodeValue(codes[0].rawValue);
                } else if (statusEl) {
                    statusEl.textContent = '⚠️ ไม่พบบาร์โค้ด/QR ในภาพ กรุณาถ่ายให้ชัดขึ้นหรือพิมพ์รหัสด้านล่าง';
                }
            } catch (e) {
                if (statusEl) statusEl.textContent = '⚠️ อ่านรูปภาพไม่สำเร็จ กรุณาพิมพ์รหัสในช่องด้านล่าง';
            } finally {
                ev.target.value = '';
            }
        };

        window.confirmPeaBarcodeManual = function () {
            const inp = document.getElementById('peaBarcodeManualInput');
            if (!inp || !String(inp.value || '').trim()) return;
            commitScannedBarcodeValue(inp.value);
        };

        window.closePeaBarcodeScanner = function () {
            stopBarcodeCamera();
            const modal = document.getElementById('peaBarcodeScannerModal');
            if (modal) modal.classList.remove('pea-scan-open');
        };

        // --------------------------------------------------------------------
        // ITEM 8: TX Load Overload / Unbalance -> Map Alert & 1-Click PM Plan
        // --------------------------------------------------------------------
        let latestTxStateCache = null;

        function findMatchingScadaPinByPeaNo(peaNo) {
            const clean = String(peaNo || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            if (!clean) return null;
            try {
                const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                if (!Array.isArray(pins)) return null;
                return pins.find((p) => {
                    if (!p) return false;
                    const nd = p.scadaNode || {};
                    const cands = [nd.peaNo, nd.id, p.name]
                        .map((x) => String(x || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
                        .filter(Boolean);
                    return cands.some((c) => c === clean || (clean.length >= 6 && c.includes(clean)));
                }) || null;
            } catch (e) { return null; }
        }

        function syncTxAlertToSharedMap(st, health) {
            const cleanKey = String(st?.peaNo || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            if (!cleanKey || cleanKey.length < 4 || !health?.hasMeasurement) return;
            try {
                const map = JSON.parse(localStorage.getItem(TX_ALERTS_MAP_KEY) || '{}') || {};
                if (health.hasAlert) {
                    map[cleanKey] = {
                        key: cleanKey,
                        peaNo: st.peaNo,
                        kva: st.kva,
                        ownerGroup: st.ownerGroup || 'กฟส.บึง',
                        measureDate: st.measureDate || '',
                        locationNote: st.locationNote || '',
                        totals: st.totals,
                        loadPct: health.maxLoadPct,
                        unbPct: health.unbalancePct,
                        heavyPhase: health.heavyPhase,
                        severity: health.severity,
                        reasonTh: health.reasonTh,
                        updatedAt: new Date().toISOString()
                    };
                } else if (map[cleanKey]) {
                    delete map[cleanKey];
                }
                localStorage.setItem(TX_ALERTS_MAP_KEY, JSON.stringify(map));
            } catch (e) {}
        }

        function resolveBranchCloudGasUrl(ownerGroup) {
            const cleanGrp = normalizeCleanBranchGroupName(ownerGroup);
            if (window.PeaCore && typeof window.PeaCore.getWorkerUrlForGroupFromCache === 'function') {
                const wUrl = String(window.PeaCore.getWorkerUrlForGroupFromCache(cleanGrp) || '').trim();
                if (wUrl) return wUrl.split('?')[0];
            }
            if (typeof window.getActiveCloudApiUrl === 'function') {
                const actUrl = String(window.getActiveCloudApiUrl(false) || '').trim();
                if (actUrl) return actUrl.split('?')[0];
            }
            if (typeof window.getMasterCloudApiUrl === 'function') {
                const mUrl = String(window.getMasterCloudApiUrl() || '').trim();
                if (mUrl) return mUrl.split('?')[0];
            }
            return String(rawGet('elec_master_cloud_api_url') || rawGet('elec_cloud_api_url') || window.PEA_FALLBACK_CLOUD_API_URL || '').trim().split('?')[0];
        }

        async function pushDirectPmPlanDeltaToCloud(planObj) {
            if (!planObj || !planObj.id) return false;
            const grp = normalizeCleanBranchGroupName(planObj.ownerGroup || 'กฟส.บึง');
            const gasUrl = resolveBranchCloudGasUrl(grp);
            const curUser = String(rawGet('elec_app_current_user') || '').trim();
            const curToken = String(rawGet('elec_app_session_token') || '').trim();
            if (!gasUrl || !curUser || !curToken) return false;
            const nowIso = planObj.updatedAt || new Date().toISOString();
            const shardKey = '__PM_SCHEDULE__' + grp;
            const payloadStr = JSON.stringify({
                action: 'patchDelta',
                _pmDirectShardSync: true,
                group: grp,
                authUser: curUser,
                authToken: curToken,
                upsertedJobs: [],
                removedJobKeys: [],
                techLocDelta: {
                    id: 'TECH_LOC_REGISTRY',
                    jobType: 'tech_loc',
                    dateTimeSaved: 'TECH_LOC_REGISTRY',
                    techLocations: {
                        [shardKey]: {
                            isSystemRegistry: true,
                            username: '',
                            group: grp,
                            isOnline: false,
                            gpsDisabled: true,
                            lat: null,
                            lon: null,
                            pmPlansMap: { [planObj.id]: { ...planObj, ownerGroup: grp } },
                            lastSeenAt: nowIso,
                            updatedAt: nowIso
                        }
                    },
                    _keepBackups: true,
                    _keepPins: true,
                    _keepDelPins: true,
                    _keepAuditLogs: true,
                    updatedAt: nowIso
                }
            });

            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                enqueueOfflineGasWrite(gasUrl, payloadStr, 'patchDelta');
                return false;
            }
            try {
                const res = await window.fetch(gasUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: payloadStr
                });
                const check = await isGasResponseConfirmedSuccess(res);
                return check.ok;
            } catch (e) {
                return false;
            }
        }

        async function persistPmPlanRecord(planObj) {
            const normalizedPlan = {
                ...planObj,
                ownerGroup: normalizeCleanBranchGroupName(planObj?.ownerGroup || 'กฟส.บึง')
            };
            if (typeof window.createPmPlanFromLinePatrol === 'function') {
                try {
                    const created = await window.createPmPlanFromLinePatrol(normalizedPlan);
                    if (created) return created;
                } catch (e) {}
            }
            const existing = (() => {
                try {
                    const arr = JSON.parse(localStorage.getItem(PM_STORAGE_KEY) || '[]');
                    return Array.isArray(arr) ? arr : [];
                } catch (e) { return []; }
            })();
            const idx = existing.findIndex((p) => p && p.id === normalizedPlan.id);
            if (idx >= 0) existing[idx] = normalizedPlan;
            else existing.push(normalizedPlan);
            localStorage.setItem(PM_STORAGE_KEY, JSON.stringify(existing));
            try {
                if (typeof BroadcastChannel !== 'undefined') {
                    const bc = new BroadcastChannel('pea_pm_plans_channel_v1');
                    bc.postMessage({ type: 'PM_PLANS_SYNC', plans: existing, pushCloudFromIframe: true, touchedGroups: [normalizedPlan.ownerGroup], ts: Date.now() });
                    bc.close();
                }
            } catch (e) {}
            await pushDirectPmPlanDeltaToCloud(normalizedPlan);
            return normalizedPlan;
        }

        window.createPmPlanFromTxLoadForm = async function () {
            const st = latestTxStateCache;
            if (!st) return null;
            if (!st.peaNo) {
                notify('⚠️ กรุณาระบุรหัส PEA หม้อแปลงก่อนส่งเข้าแผน PM');
                document.getElementById('peaNoInput')?.focus();
                return null;
            }
            const health = evaluateTxLoadHealth(st);
            const matchedPin = findMatchingScadaPinByPeaNo(st.peaNo);
            const pinCoords = matchedPin && Number.isFinite(Number(matchedPin.lat)) && Number.isFinite(Number(matchedPin.lon))
                ? { lat: Number(matchedPin.lat), lon: Number(matchedPin.lon) }
                : null;
            const cleanOwnerGroup = normalizeCleanBranchGroupName(st.ownerGroup);
            const plan = buildPmPlanFromTxLoadRecord(st, health, {
                ownerGroup: cleanOwnerGroup,
                linkedPinId: matchedPin?.id || '',
                feeder: matchedPin?.scadaNode?.fd || '',
                coords: parseLatLonPair(st.locationNote) || pinCoords
            });
            await persistPmPlanRecord(plan);
            syncTxAlertToSharedMap({ ...st, ownerGroup: cleanOwnerGroup }, health);
            const btn = document.getElementById('peaCreatePmFromTxBtn');
            if (btn) {
                btn.textContent = `✅ ส่งเข้าแผน PM (${plan.date}) เรียบร้อย`;
                btn.classList.remove('bg-amber-600', 'bg-rose-600');
                btn.classList.add('bg-emerald-600');
            }
            notify(`📅 สร้างแผน PM "${plan.title}" วันที่ ${plan.date} เรียบร้อย`);
            return plan;
        };

        window.createPmPlanFromTxAlertKey = async function (alertKey) {
            const cleanKey = String(alertKey || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            if (!cleanKey) return null;
            let entry = null;
            try {
                const map = JSON.parse(localStorage.getItem(TX_ALERTS_MAP_KEY) || '{}') || {};
                entry = map[cleanKey] || null;
            } catch (e) {}
            if (!entry) {
                notify('⚠️ ไม่พบข้อมูลแจ้งเตือนโหลดหม้อแปลงรายการนี้');
                return null;
            }
            const matchedPin = findMatchingScadaPinByPeaNo(entry.peaNo || cleanKey);
            const pinCoords = matchedPin && Number.isFinite(Number(matchedPin.lat)) && Number.isFinite(Number(matchedPin.lon))
                ? { lat: Number(matchedPin.lat), lon: Number(matchedPin.lon) }
                : null;
            const health = evaluateTxLoadHealth({ sysType: '3P', totals: entry.totals || { sumA: 100, sumB: 50, sumC: 50, pctA: entry.loadPct || 85, pctB: 50, pctC: 50 } });
            const plan = buildPmPlanFromTxLoadRecord(entry, health, {
                ownerGroup: normalizeCleanBranchGroupName(entry.ownerGroup),
                linkedPinId: matchedPin?.id || '',
                feeder: matchedPin?.scadaNode?.fd || '',
                coords: parseLatLonPair(entry.locationNote) || pinCoords
            });
            await persistPmPlanRecord(plan);
            notify(`📅 สร้างแผน PM บำรุงรักษาหม้อแปลง ${entry.peaNo || cleanKey} เรียบร้อย`);
            return plan;
        };

        function initTxLoadToPmBridge() {
            const saveBtn = document.getElementById('saveTxRecordBtn');
            if (!saveBtn || typeof window.recalcAndRender !== 'function') return;

            let bridgeBox = document.getElementById('peaTxLoadPmBridgeBox');
            if (!bridgeBox) {
                bridgeBox = document.createElement('div');
                bridgeBox.id = 'peaTxLoadPmBridgeBox';
                bridgeBox.className = 'no-print hidden p-3.5 rounded-2xl border space-y-2 text-xs';
                const actionGrid = saveBtn.parentElement;
                if (actionGrid && actionGrid.parentElement) {
                    actionGrid.parentElement.insertBefore(bridgeBox, actionGrid);
                }
            }

            const origRecalc = window.recalcAndRender;
            window.recalcAndRender = function (...args) {
                const ret = origRecalc.apply(this, args);
                try {
                    const draftRaw = window.sessionStorage.getItem('elec_tx_load_unsaved_draft_v1');
                    let st = draftRaw ? JSON.parse(draftRaw)?.state : null;
                    if (!st) {
                        const peaNo = document.getElementById('peaNoInput')?.value || '';
                        const kvaParts = String(document.getElementById('txKvaSelect')?.value || '3P:160').split(':');
                        const flAmp = Math.max(1, parseFloat(document.getElementById('flAmpInput')?.value) || 230.9);
                        const readAmp = (id) => Math.max(0, parseFloat(document.getElementById(id)?.value) || 0);
                        let sA = 0, sB = 0, sC = 0;
                        for (let c = 1; c <= 4; c++) {
                            sA += readAmp(`iC${c}A`); sB += readAmp(`iC${c}B`); sC += readAmp(`iC${c}C`);
                        }
                        const stPh = document.getElementById('streetPhaseSelect')?.value || 'ไม่มี';
                        const stA = stPh === 'ไม่มี' ? 0 : readAmp('streetAmpInput');
                        if (stPh === 'A') sA += stA; else if (stPh === 'B') sB += stA; else if (stPh === 'C') sC += stA;
                        st = {
                            peaNo,
                            sysType: kvaParts[0] || '3P',
                            kva: Number(kvaParts[1]) || 160,
                            measureDate: document.getElementById('measureDateInput')?.value || '',
                            locationNote: document.getElementById('locationNoteInput')?.value || '',
                            inspector: document.getElementById('inspectorNameInput')?.value || '',
                            ownerGroup: normalizeCleanBranchGroupName(
                                document.getElementById('txAdminBranchSelect')?.value ||
                                rawGet('elec_app_current_group') ||
                                document.getElementById('txBranchHeaderBadge')?.textContent ||
                                'กฟส.บึง'
                            ),
                            totals: {
                                sumA: Number(sA.toFixed(2)),
                                sumB: Number(sB.toFixed(2)),
                                sumC: Number(sC.toFixed(2)),
                                pctA: Number(((sA / flAmp) * 100).toFixed(2)),
                                pctB: Number(((sB / flAmp) * 100).toFixed(2)),
                                pctC: Number(((sC / flAmp) * 100).toFixed(2))
                            }
                        };
                    } else if (st.ownerGroup) {
                        st = { ...st, ownerGroup: normalizeCleanBranchGroupName(st.ownerGroup) };
                    }
                    latestTxStateCache = st;
                    const health = evaluateTxLoadHealth(st);
                    if (st.peaNo) syncTxAlertToSharedMap(st, health);

                    if (!health.hasAlert) {
                        bridgeBox.classList.add('hidden');
                    } else {
                        const isCrit = health.severity === 'critical';
                        bridgeBox.className = `no-print p-3.5 rounded-2xl border space-y-2 text-xs ${
                            isCrit ? 'bg-rose-50 border-rose-300 text-rose-950' : 'bg-amber-50 border-amber-300 text-amber-950'
                        }`;
                        bridgeBox.innerHTML = `
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="font-extrabold text-xs sm:text-sm">
                                    ${isCrit ? '🚨 พบหม้อแปลงโหลดวิกฤต / เฟสไม่สมดุลสูง' : '⚠️ แจ้งเตือนโหลดหม้อแปลง ≥ 80% หรือเฟสไม่สมดุล ≥ 20%'}
                                </div>
                                <span class="font-mono font-extrabold text-[11px]">Max Load ${health.maxLoadPct}% · Unbalance ${health.unbalancePct}%</span>
                            </div>
                            <div class="text-[11.5px] leading-relaxed">
                                <b>ผลการวิเคราะห์:</b> ${escHtml(health.reasonTh)}<br>
                                <b>ข้อเสนอแนะ:</b> ${escHtml(health.recommendedActionTh)}
                            </div>
                            <button type="button" id="peaCreatePmFromTxBtn" onclick="window.createPmPlanFromTxLoadForm()" class="${
                                isCrit ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                            } w-full text-white font-extrabold py-2.5 px-4 rounded-xl shadow-sm transition text-xs">
                                📅 ส่งเข้าแผน PM บำรุงรักษาหม้อแปลง (คลิกเดียว)
                            </button>
                        `;
                    }
                } catch (e) {}
                return ret;
            };
            try { window.recalcAndRender(); } catch (e) {}
        }

        // --------------------------------------------------------------------
        // ITEM 9: Tab 4 Live Date Presets & 1-Page Executive Summary Infographic
        // --------------------------------------------------------------------
        function initExecutiveAnalyticsEnhancements() {
            const tab4 = document.getElementById('tab4');
            if (!tab4) return;

            ['dashStartDate', 'dashEndDate', 'dashboardSystemFilter', 'dashboardShiftFilter'].forEach((id) => {
                const el = document.getElementById(id);
                if (el && !el.getAttribute('onchange')) {
                    el.addEventListener('change', () => {
                        if (typeof window.loadAnalyticsData === 'function') window.loadAnalyticsData();
                    });
                }
            });

            const headerBtnRow = tab4.querySelector('.flex.gap-1\\.5');
            if (headerBtnRow && !document.getElementById('peaExecInfographicBtn')) {
                headerBtnRow.classList.add('flex-wrap');
                const pngBtn = document.createElement('button');
                pngBtn.type = 'button';
                pngBtn.id = 'peaExecInfographicBtn';
                pngBtn.onclick = () => window.exportPeaExecutiveInfographicPng();
                pngBtn.className = 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-2.5 py-1.5 rounded-lg font-semibold shadow-sm whitespace-nowrap';
                pngBtn.textContent = '🖼️ สรุปผู้บริหาร 1 หน้า PNG';
                headerBtnRow.insertBefore(pngBtn, headerBtnRow.firstChild);
            }

            const dateSelect = document.getElementById('dashboardDateFilter');
            if (dateSelect && dateSelect.parentElement && !document.getElementById('peaDashQuickPresetBar')) {
                const bar = document.createElement('div');
                bar.id = 'peaDashQuickPresetBar';
                bar.className = 'flex flex-wrap gap-1.5 mt-1.5';
                const presets = [
                    ['today', 'วันนี้'],
                    ['7days', '7 วัน'],
                    ['thisMonth', 'เดือนนี้'],
                    ['thisQuarter', 'ไตรมาสนี้'],
                    ['all', 'ทั้งหมด']
                ];
                bar.innerHTML = presets.map(([val, label]) => `
                    <button type="button" data-dash-preset="${val}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-[11px] font-bold transition">${label}</button>
                `).join('');
                bar.querySelectorAll('button[data-dash-preset]').forEach((b) => {
                    b.addEventListener('click', () => {
                        dateSelect.value = b.getAttribute('data-dash-preset');
                        if (typeof window.toggleCustomDateFilter === 'function') window.toggleCustomDateFilter();
                        if (typeof window.loadAnalyticsData === 'function') window.loadAnalyticsData();
                    });
                });
                dateSelect.parentElement.appendChild(bar);
            }
        }

        function drawRoundedRect(ctx, x, y, w, h, r, fillStyle, strokeStyle) {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
            if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
            if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = 2; ctx.stroke(); }
        }

        window.renderPeaExecutiveInfographicCanvas = function () {
            if (typeof window.loadAnalyticsData === 'function' && !window.__peaLastAnalyticsSnapshot) {
                try { window.loadAnalyticsData(); } catch (e) {}
            }
            const snap = window.__peaLastAnalyticsSnapshot || {
                faultCount: 0, outageCount: 0, sysCounts: { '22kV': 0, '115kV': 0 },
                topCauses: [], topAreas: [], topIssues: []
            };
            const curGroup = (window.PeaCore && typeof window.PeaCore.getCurrentUserGroup === 'function')
                ? (window.PeaCore.getCurrentUserGroup() || 'ทุกสาขารวม')
                : String(rawGet('elec_app_current_group') || 'กฟส.บึง');
            const filterSel = document.getElementById('dashboardDateFilter');
            const periodLabel = filterSel && filterSel.selectedOptions?.[0]
                ? filterSel.selectedOptions[0].textContent
                : 'ทั้งหมด';

            const canvas = document.createElement('canvas');
            canvas.width = 1200;
            canvas.height = 1520;
            const ctx = canvas.getContext('2d');
            if (!ctx) return canvas;

            // Background
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // Header Banner
            const hdrGrad = ctx.createLinearGradient(0, 0, 1200, 190);
            hdrGrad.addColorStop(0, '#1e1b4b');
            hdrGrad.addColorStop(0.55, '#1e3a8a');
            hdrGrad.addColorStop(1, '#0f766e');
            ctx.fillStyle = hdrGrad;
            ctx.fillRect(0, 0, 1200, 190);

            ctx.fillStyle = '#fcd34d';
            ctx.font = 'bold 22px Prompt, Sarabun, sans-serif';
            ctx.fillText('การไฟฟ้าส่วนภูมิภาค (PEA SMART GRID EXECUTIVE SUMMARY)', 56, 58);

            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 40px Prompt, Sarabun, sans-serif';
            ctx.fillText(`สรุปสถิติไฟฟ้าขัดข้อง — ${curGroup}`, 56, 114);

            const nowStr = new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '20px Prompt, Sarabun, sans-serif';
            ctx.fillText(`ช่วงเวลาข้อมูล: ${periodLabel}   ·   ออกรายงานเมื่อ: ${nowStr}`, 56, 156);

            // 3 KPI Summary Cards
            const totalEvents = (Number(snap.faultCount) || 0) + (Number(snap.outageCount) || 0);
            const kpis = [
                { label: 'รวมเหตุการณ์ทั้งหมด', val: `${totalEvents} รายการ`, sub: 'TR/TL + รับแจ้งรายย่อย', bg: '#ffffff', accent: '#1d4ed8' },
                { label: 'เหตุสถานี / สายส่ง (TR/TL)', val: `${snap.faultCount || 0} รายการ`, sub: `22kV: ${snap.sysCounts?.['22kV'] || 0} · 115kV: ${snap.sysCounts?.['115kV'] || 0}`, bg: '#eff6ff', accent: '#1e40af' },
                { label: 'รับแจ้งกระแสไฟขัดข้อง', val: `${snap.outageCount || 0} รายการ`, sub: 'ใบงานภาคสนามรายจุด', bg: '#ecfdf5', accent: '#047857' }
            ];
            kpis.forEach((k, idx) => {
                const x = 56 + idx * 372;
                drawRoundedRect(ctx, x, 224, 344, 156, 20, k.bg, '#cbd5e1');
                ctx.fillStyle = '#475569';
                ctx.font = 'bold 20px Prompt, Sarabun, sans-serif';
                ctx.fillText(k.label, x + 24, 266);
                ctx.fillStyle = k.accent;
                ctx.font = 'bold 42px Prompt, Sarabun, sans-serif';
                ctx.fillText(k.val, x + 24, 322);
                ctx.fillStyle = '#64748b';
                ctx.font = '17px Prompt, Sarabun, sans-serif';
                ctx.fillText(k.sub, x + 24, 358);
            });

            // Helper to draw ranked horizontal bar card
            const drawRankSection = (title, items, topY, barColor) => {
                drawRoundedRect(ctx, 56, topY, 1088, 326, 22, '#ffffff', '#cbd5e1');
                ctx.fillStyle = '#0f172a';
                ctx.font = 'bold 26px Prompt, Sarabun, sans-serif';
                ctx.fillText(title, 86, topY + 48);

                if (!Array.isArray(items) || !items.length) {
                    ctx.fillStyle = '#94a3b8';
                    ctx.font = '20px Prompt, Sarabun, sans-serif';
                    ctx.fillText('ยังไม่มีข้อมูลในช่วงเวลาที่เลือก', 86, topY + 170);
                    return;
                }
                const maxVal = Math.max(1, ...items.map((x) => Number(x[1]) || 0));
                items.slice(0, 5).forEach(([name, count], i) => {
                    const rowY = topY + 86 + i * 45;
                    const label = `${i + 1}. ${String(name || '-').slice(0, 38)}`;
                    ctx.fillStyle = '#1e293b';
                    ctx.font = 'bold 19px Prompt, Sarabun, sans-serif';
                    ctx.fillText(label, 86, rowY + 18);

                    const barX = 560;
                    const maxBarW = 430;
                    drawRoundedRect(ctx, barX, rowY, maxBarW, 24, 10, '#f1f5f9', null);
                    const w = Math.max(18, Math.round((Number(count) / maxVal) * maxBarW));
                    drawRoundedRect(ctx, barX, rowY, w, 24, 10, barColor, null);

                    ctx.fillStyle = '#0f172a';
                    ctx.font = 'bold 19px monospace';
                    ctx.fillText(`${count} ครั้ง`, barX + maxBarW + 18, rowY + 19);
                });
            };

            drawRankSection('1. Top 5 สาเหตุไฟดับที่ตรวจพบจริง (จากรายงานช่างภาคสนาม)', snap.topCauses, 410, '#0284c7');
            drawRankSection('2. Top 5 พื้นที่ / โซนที่เกิดเหตุขัดข้องสูงสุด', snap.topAreas, 764, '#d97706');
            drawRankSection('3. Top 5 ลักษณะอาการที่ได้รับแจ้งสูงสุด', snap.topIssues, 1118, '#4f46e5');

            ctx.fillStyle = '#64748b';
            ctx.font = '17px Prompt, Sarabun, sans-serif';
            ctx.fillText('สร้างโดยระบบ PEA Smart Grid Tools v290 — พร้อมแชร์เข้ากลุ่ม LINE ผู้บริหารและหัวหน้าแผนกได้ทันที', 56, 1484);

            return canvas;
        };

        window.exportPeaExecutiveInfographicPng = function () {
            const canvas = window.renderPeaExecutiveInfographicCanvas();
            const dataUrl = canvas.toDataURL('image/png');
            const a = document.createElement('a');
            const dIso = getTodayIsoBkk();
            a.href = dataUrl;
            a.download = `PEA_Executive_Summary_${dIso}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            notify('🖼️ ดาวน์โหลดภาพอินโฟกราฟิกสรุปผู้บริหาร 1 หน้า (PNG) เรียบร้อย');
            return dataUrl;
        };

        // --------------------------------------------------------------------
        // ITEM 11: Google Drive Weekly Automatic Backup Card in #backupModal
        // --------------------------------------------------------------------
        function getAdminAuthPayload() {
            const curUser = String(rawGet('elec_app_current_user') || 'admin').trim();
            const curToken = String(rawGet('elec_app_session_token') || '').trim();
            return {
                authUser: curUser,
                authToken: curToken,
                adminUser: curUser,
                adminToken: curToken
            };
        }

        function getMasterGasUrl() {
            if (typeof window.getMasterCloudApiUrl === 'function') {
                const mUrl = String(window.getMasterCloudApiUrl() || '').trim();
                if (mUrl) return mUrl.split('?')[0];
            }
            if (window.PeaCore && typeof window.PeaCore.getMasterCloudApiUrl === 'function') {
                const cUrl = String(window.PeaCore.getMasterCloudApiUrl() || '').trim();
                if (cUrl) return cUrl.split('?')[0];
            }
            return String(rawGet('elec_master_cloud_api_url') || window.PEA_FALLBACK_CLOUD_API_URL || '').trim().split('?')[0];
        }

        window.runPeaWeeklyDriveBackupNow = async function () {
            const url = getMasterGasUrl();
            const statusBox = document.getElementById('peaDriveBackupStatusBox');
            if (!url || !baseFetch) return;
            if (statusBox) statusBox.textContent = '⏳ กำลังรวบรวมข้อมูลทุกสาขาและบันทึกไฟล์ JSON ลง Google Drive...';
            try {
                const auth = getAdminAuthPayload();
                const res = await baseFetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ action: 'runDriveBackupNow', ...auth })
                });
                const data = await res.json();
                if (data && (data.status === 'ok' || data.status === 'success')) {
                    const outName = data.fileName || data.createdFileName || 'Snapshot.json';
                    const outUrl = data.fileUrl || data.createdFileUrl || '';
                    if (statusBox) {
                        statusBox.innerHTML = `✅ สำรองสำเร็จ: <b>${escHtml(outName)}</b> (${data.branchCount || 0} สาขา)${
                            outUrl ? ` — <a href="${escHtml(outUrl)}" target="_blank" rel="noopener noreferrer" class="underline font-bold text-indigo-700">เปิดไฟล์บน Drive ↗</a>` : ''
                        }`;
                    }
                    notify('✅ สำรองข้อมูลทุกสาขาลง Google Drive สำเร็จ');
                    window.refreshPeaDriveBackupsList();
                } else if (statusBox) {
                    statusBox.textContent = `⚠️ ${data?.message || 'ไม่สามารถสำรองข้อมูลลง Google Drive ได้ (ต้องใช้สิทธิ์ Admin และอัปเดต Code.gs ล่าสุด)'}`;
                }
            } catch (err) {
                if (statusBox) statusBox.textContent = '⚠️ เชื่อมต่อ Google Apps Script ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตหรืออัปเดต Code.gs v290';
            }
        };

        window.enablePeaWeeklyDriveBackupSchedule = async function () {
            const url = getMasterGasUrl();
            const statusBox = document.getElementById('peaDriveBackupStatusBox');
            if (!url || !baseFetch) return;
            if (statusBox) statusBox.textContent = '⏳ กำลังตั้งเวลา Trigger สำรองข้อมูลอัตโนมัติรายสัปดาห์บน Google Apps Script...';
            try {
                const auth = getAdminAuthPayload();
                const res = await baseFetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ action: 'setupWeeklyBackup', ...auth })
                });
                const data = await res.json();
                if (data && (data.status === 'ok' || data.status === 'success')) {
                    if (statusBox) statusBox.textContent = `✅ เปิดสำรองอัตโนมัติรายสัปดาห์แล้ว (${data.schedule || 'ทุกวันอาทิตย์ 02:00 น.'} เก็บย้อนหลัง 8 ชุดล่าสุด)`;
                    notify('⏰ ตั้งเวลาสำรองข้อมูลลง Google Drive อัตโนมัติรายสัปดาห์สำเร็จ');
                } else if (statusBox) {
                    statusBox.textContent = `⚠️ ${data?.message || 'ตั้งเวลาไม่สำเร็จ (ต้องใช้สิทธิ์ Admin)'}`;
                }
            } catch (err) {
                if (statusBox) statusBox.textContent = '⚠️ เชื่อมต่อ Google Apps Script ไม่สำเร็จ';
            }
        };

        window.refreshPeaDriveBackupsList = async function () {
            const url = getMasterGasUrl();
            const listBox = document.getElementById('peaDriveBackupFilesList');
            if (!url || !listBox || !baseFetch) return;
            listBox.innerHTML = '<div class="text-slate-400">⏳ กำลังดึงรายการไฟล์สำรองบน Google Drive...</div>';
            try {
                const auth = getAdminAuthPayload();
                const qs = `action=listDriveBackups&authUser=${encodeURIComponent(auth.authUser)}&authToken=${encodeURIComponent(auth.authToken)}&_t=${Date.now()}`;
                const res = await baseFetch(`${url}${url.includes('?') ? '&' : '?'}${qs}`);
                const data = await res.json();
                if (data && (data.status === 'ok' || data.status === 'success') && Array.isArray(data.snapshots)) {
                    if (!data.snapshots.length) {
                        listBox.innerHTML = '<div class="text-slate-500">ยังไม่มีไฟล์สำรองรายสัปดาห์ในโฟลเดอร์ Google Drive</div>';
                        return;
                    }
                    listBox.innerHTML = data.snapshots.map((f) => `
                        <div class="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                            <span class="truncate font-medium text-slate-700">${escHtml(f.name)}</span>
                            <a href="${escHtml(f.url || '#')}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 hover:underline font-bold shrink-0">ดาวน์โหลด ↗</a>
                        </div>
                    `).join('');
                } else {
                    listBox.innerHTML = `<div class="text-slate-500">${escHtml(data?.message || 'เข้าสู่ระบบด้วยสิทธิ์ Admin เพื่อดูไฟล์สำรองบน Google Drive')}</div>`;
                }
            } catch (err) {
                listBox.innerHTML = '<div class="text-slate-400">ไม่สามารถดึงรายการไฟล์จาก Google Drive ได้ในขณะนี้</div>';
            }
        };

        function initWeeklyDriveBackupCard() {
            const backupBody = document.querySelector('#backupModal .overflow-y-auto');
            if (!backupBody || document.getElementById('peaDriveWeeklyBackupCard')) return;
            const card = document.createElement('div');
            card.id = 'peaDriveWeeklyBackupCard';
            card.className = 'viewer-hide-restore bg-white p-4 rounded-xl border border-indigo-200 shadow-sm space-y-2.5';
            card.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <h4 class="text-xs font-bold text-indigo-950">☁️ 3. สำรองทุกสาขาลง Google Drive อัตโนมัติรายสัปดาห์</h4>
                    <span class="text-[10px] font-bold text-indigo-600">เก็บ 8 ชุดล่าสุด</span>
                </div>
                <p class="text-[11px] text-slate-500 leading-relaxed">รวบรวมข้อมูลใบงาน หมุดอุปกรณ์ SCADA แผน PM และผลวัดโหลดของทุกโหนดสาขา บันทึกเป็นไฟล์ JSON เก็บในโฟลเดอร์ Google Drive อัตโนมัติทุกสัปดาห์</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button type="button" id="peaRunDriveBackupNowBtn" onclick="window.runPeaWeeklyDriveBackupNow()" class="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-3 rounded-lg text-xs shadow-sm transition">☁️ สำรองลง Drive ทันที</button>
                    <button type="button" id="peaSetupWeeklyBackupBtn" onclick="window.enablePeaWeeklyDriveBackupSchedule()" class="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-3 rounded-lg text-xs shadow-sm transition">⏰ ตั้งเวลาอัตโนมัติทุกสัปดาห์</button>
                </div>
                <div class="flex items-center justify-between pt-1">
                    <span class="text-[10.5px] font-bold text-slate-600">รายการไฟล์สำรองใน Google Drive:</span>
                    <button type="button" onclick="window.refreshPeaDriveBackupsList()" class="text-[10.5px] text-indigo-600 hover:underline font-bold">🔄 รีเฟรชรายการ</button>
                </div>
                <div id="peaDriveBackupStatusBox" class="text-[11px] text-indigo-800 font-medium"></div>
                <div id="peaDriveBackupFilesList" class="text-[11px] space-y-1 max-h-28 overflow-y-auto"></div>
            `;
            backupBody.appendChild(card);
        }

        // Boot all browser modules cleanly
        const bootAll = () => {
            applyFieldNightTheme();
            initCompactCommandHeaderDrawer();
            initTechHeaderNightButton();
            applyFieldNightTheme();
            updatePendingSyncBadgesUI();
            initTxLoadToPmBridge();
            initExecutiveAnalyticsEnhancements();
            initWeeklyDriveBackupCard();
            setTimeout(refreshSheetsQuotaWarningBanner, 450);
            if (window.navigation || window.addEventListener) {
                window.addEventListener('storage', () => {
                    runPasswordMigrationPass();
                    updatePendingSyncBadgesUI();
                    refreshSheetsQuotaWarningBanner();
                });
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootAll);
        } else {
            bootAll();
        }
    }

    initBrowserEnhancements();

    return {
        OFFLINE_QUEUE_STORAGE_KEY,
        TX_ALERTS_MAP_KEY,
        PM_STORAGE_KEY,
        THEME_PREF_STORAGE_KEY,
        sha256HexSync,
        migrateAccountsToSha256,
        extractCleanSerialFromBarcodeText,
        evaluateTxLoadHealth,
        getTodayIsoBkk,
        normalizeCleanBranchGroupName,
        buildPmPlanFromTxLoadRecord,
        evaluateSheetsQuotaBannerState,
        resolveNightThemeState
    };
});
