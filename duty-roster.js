// ============================================================================
// 📃⚡ PEA SMART GRID — DUTY ROSTER & AI PDF/EXCEL SCHEDULE MANAGER (duty-roster.js)
// แสดงตารางเวรแก้กระแสไฟฟ้าขัดข้องหน้า "รับแจ้ง" (#tab2) ซิงค์อัตโนมัติตามช่อง "วันที่แจ้ง" และ "กะ"
// รองรับอัปโหลดไฟล์ PDF / Excel (.xlsx, .xls, .csv) ให้ AI อ่านรายชื่อลงตารางเวร แก้ไขรายกะ/รายวัน และคัดลอกส่ง LINE
// ============================================================================
(function () {
    'use strict';

    const STORAGE_KEY_DUTY_ROSTER = 'elec_duty_roster_schedules_v1';
    const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
    const CLOUD_SHARD_PREFIX = '__SYSTEM_DUTY_ROSTER__';
    const BROADCAST_CHANNEL_NAME = 'pea_duty_roster_sync_v1';
    const SHARED_GROUP_AI_KEY_PREFIX = 'elec_shared_group_ai_key_v1_';

    const DEFAULT_PHONE_STATUS = 'เบอร์แจ้งไฟฟ้าขัดข้องใช้งานได้ปกติ';
    const DEFAULT_RADIO_STATUS = 'วิทยุสื่อสาร ใช้งานได้ปกติ';
    const SEED_BASELINE_UPDATED_AT = '2026-11-01T00:00:00.000Z';

    const SHIFT_META = {
        '1': {
            shift: '1',
            label: 'กะ 1',
            timeRange: '00.30-08.30น.',
            shortRange: '00.30-08.30'
        },
        '2': {
            shift: '2',
            label: 'กะ 2',
            timeRange: '08.30-16.30น.',
            shortRange: '08.30-16.30'
        },
        '3': {
            shift: '3',
            label: 'กะ 3',
            timeRange: '16.30-00.30น.',
            shortRange: '16.30-00.30'
        }
    };

    const THAI_MONTH_NAMES = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];

    const THAI_MONTH_ABBR = [
        'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
        'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
    ];

    const THAI_MONTH_LOOKUP = {
        'มกราคม': 1, 'ม.ค.': 1, 'มค': 1,
        'กุมภาพันธ์': 2, 'ก.พ.': 2, 'กพ': 2,
        'มีนาคม': 3, 'มี.ค.': 3, 'มีค': 3,
        'เมษายน': 4, 'เม.ย.': 4, 'เมย': 4,
        'พฤษภาคม': 5, 'พ.ค.': 5, 'พค': 5,
        'มิถุนายน': 6, 'มิ.ย.': 6, 'มิย': 6,
        'กรกฎาคม': 7, 'ก.ค.': 7, 'กค': 7,
        'สิงหาคม': 8, 'ส.ค.': 8, 'สค': 8,
        'กันยายน': 9, 'ก.ย.': 9, 'กย': 9,
        'ตุลาคม': 10, 'ต.ค.': 10, 'ตค': 10,
        'พฤศจิกายน': 11, 'พ.ย.': 11, 'พย': 11,
        'ธันวาคม': 12, 'ธ.ค.': 12, 'ธค': 12
    };

    // ========================================================================
    // 1. PURE CORE LOGIC (Unit-Tested via node:test)
    // ========================================================================
    function escapeHtmlSafe(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function toAsciiDigits(str) {
        return String(str ?? '').replace(/[๐-๙]/g, (ch) => String(ch.charCodeAt(0) - 0x0e50));
    }

    function normalizeGregorianYear(rawYear, fallbackYear) {
        const n = Number(rawYear);
        if (!Number.isFinite(n) || n <= 0) return fallbackYear;
        let y = Math.round(n);
        if (y >= 2400) {
            y -= 543;
        } else if (y < 100) {
            y = y >= 55 ? y + 2500 - 543 : 2000 + y;
        }
        if (y < 1990 || y > 2100) return fallbackYear;
        return y;
    }

    function isValidCalendarDate(year, month, day) {
        if (month < 1 || month > 12 || day < 1 || day > 31) return false;
        const d = new Date(Date.UTC(year, month - 1, day));
        return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
    }

    function getRealtimeThailandShiftAndIso(nowMs) {
        const baseMs = Number.isFinite(nowMs) ? nowMs : Date.now();
        const bkk = new Date(baseMs + 7 * 3600 * 1000);
        const totalMin = bkk.getUTCHours() * 60 + bkk.getUTCMinutes();
        let shift = '3';
        if (totalMin >= 30 && totalMin < 510) {
            shift = '1';
        } else if (totalMin >= 510 && totalMin < 990) {
            shift = '2';
        } else {
            shift = '3';
            if (totalMin < 30) {
                bkk.setUTCDate(bkk.getUTCDate() - 1);
            }
        }
        const y = bkk.getUTCFullYear();
        const m = String(bkk.getUTCMonth() + 1).padStart(2, '0');
        const d = String(bkk.getUTCDate()).padStart(2, '0');
        return {
            dateIso: `${y}-${m}-${d}`,
            shift
        };
    }

    function detectYearMonthFromHeaderText(rawText, fallbackYearMonth) {
        const rt = getRealtimeThailandShiftAndIso();
        const fbMatch = String(fallbackYearMonth || '').match(/^(\d{4})-(\d{2})$/);
        const fallbackYear = fbMatch ? Number(fbMatch[1]) : Number(rt.dateIso.slice(0, 4));
        const fallbackYm = fbMatch ? `${fbMatch[1]}-${fbMatch[2]}` : rt.dateIso.slice(0, 7);
        const text = toAsciiDigits(rawText).slice(0, 4000);
        if (!text.trim()) return fallbackYm;

        const orderedMonths = [
            ...THAI_MONTH_NAMES.map((n, i) => [n, i + 1]),
            ...THAI_MONTH_ABBR.map((n, i) => [n, i + 1])
        ];
        for (const [mName, mNum] of orderedMonths) {
            const escaped = mName.replace(/\./g, '\\.');
            const re = new RegExp(`${escaped}(?:\\s*(?:พ\\.ศ\\.|ค\\.ศ\\.)?\\s*(\\d{2,4}))?`, 'i');
            const m = text.match(re);
            if (m) {
                const y = m[1] ? normalizeGregorianYear(m[1], fallbackYear) : fallbackYear;
                return `${y}-${String(mNum).padStart(2, '0')}`;
            }
        }
        return fallbackYm;
    }

    function parseAnyDateToIso(rawDate, fallbackYearMonth) {
        const rt = getRealtimeThailandShiftAndIso();
        const ymMatch = String(fallbackYearMonth || '').match(/^(\d{4})-(\d{2})$/);
        const hintYear = ymMatch ? Number(ymMatch[1]) : Number(rt.dateIso.slice(0, 4));
        const hintMonth = ymMatch ? Number(ymMatch[2]) : Number(rt.dateIso.slice(5, 7));

        if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
            const isExactUtcMidnight =
                rawDate.getUTCHours() === 0 &&
                rawDate.getUTCMinutes() === 0 &&
                rawDate.getUTCSeconds() === 0 &&
                rawDate.getUTCMilliseconds() === 0;
            const shifted = isExactUtcMidnight ? rawDate : new Date(rawDate.getTime() + 30 * 60 * 1000);
            const rawY = isExactUtcMidnight ? shifted.getUTCFullYear() : shifted.getFullYear();
            const m = isExactUtcMidnight ? shifted.getUTCMonth() + 1 : shifted.getMonth() + 1;
            const d = isExactUtcMidnight ? shifted.getUTCDate() : shifted.getDate();
            const y = normalizeGregorianYear(rawY, hintYear);
            if (isValidCalendarDate(y, m, d)) {
                return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
            return '';
        }

        if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
            if (rawDate >= 20000 && rawDate <= 300000) {
                const utcMs = Math.round((rawDate - 25569) * 86400000);
                const dt = new Date(utcMs + 12 * 3600 * 1000);
                const y = normalizeGregorianYear(dt.getUTCFullYear(), hintYear);
                const m = dt.getUTCMonth() + 1;
                const d = dt.getUTCDate();
                if (isValidCalendarDate(y, m, d)) {
                    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
            }
            const dInt = Math.round(rawDate);
            if (isValidCalendarDate(hintYear, hintMonth, dInt)) {
                return `${hintYear}-${String(hintMonth).padStart(2, '0')}-${String(dInt).padStart(2, '0')}`;
            }
            return '';
        }

        const str = toAsciiDigits(rawDate).trim();
        if (!str) return '';
        if (/(?:รวมชั่วโมง|ค่าตอบแทน|หมายเหตุ|ลงชื่อ|ผู้อนุมัติ)/.test(str)) return '';

        const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
        if (ymd) {
            const y = normalizeGregorianYear(ymd[1], hintYear);
            const m = Number(ymd[2]);
            const d = Number(ymd[3]);
            if (isValidCalendarDate(y, m, d)) {
                return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }

        const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
        if (dmy) {
            const d = Number(dmy[1]);
            const m = Number(dmy[2]);
            const y = normalizeGregorianYear(dmy[3], hintYear);
            if (isValidCalendarDate(y, m, d)) {
                return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }

        const dmOnly = str.match(/^(\d{1,2})[-/.](\d{1,2})$/);
        if (dmOnly) {
            const d = Number(dmOnly[1]);
            const m = Number(dmOnly[2]);
            if (isValidCalendarDate(hintYear, m, d)) {
                return `${hintYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }

        const cleanedThai = str
            .replace(/^(?:วัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|เสาร์|อาทิตย์)?(?:ที่)?|วันที่)\s*/i, '')
            .trim();

        for (const [mKey, mNum] of Object.entries(THAI_MONTH_LOOKUP)) {
            if (cleanedThai.includes(mKey)) {
                const nums = Array.from(cleanedThai.matchAll(/\d+/g)).map((m) => Number(m[0]));
                if (nums.length >= 1) {
                    const d = nums[0];
                    const y = nums.length >= 2 ? normalizeGregorianYear(nums[1], hintYear) : hintYear;
                    if (isValidCalendarDate(y, mNum, d)) {
                        return `${y}-${String(mNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                    }
                }
            }
        }

        const bareDay = cleanedThai.match(/^(\d{1,2})(?:\s+(?:จ\.?|อ\.?|พ\.?|พฤ\.?|ศ\.?|ส\.?|อา\.?))?$/);
        if (bareDay) {
            const d = Number(bareDay[1]);
            if (isValidCalendarDate(hintYear, hintMonth, d)) {
                return `${hintYear}-${String(hintMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }

        return '';
    }

    function isoToThaiFullDate(dateIso) {
        const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        const beYear = Number(m[1]) + 543;
        return `${m[3]}/${m[2]}/${beYear}`;
    }

    function isoToShortLineDate(dateIso) {
        const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        const day = Number(m[3]);
        const month = Number(m[2]);
        const shortBeYear = String((Number(m[1]) + 543) % 100).padStart(2, '0');
        return `${day}/${month}/${shortBeYear}`;
    }

    function isoToReadableThaiDate(dateIso) {
        const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        const day = Number(m[3]);
        const monthIdx = Number(m[2]) - 1;
        const beYear = Number(m[1]) + 543;
        return `${day} ${THAI_MONTH_ABBR[monthIdx] || ''} ${beYear}`;
    }

    function normalizeShiftId(rawShift) {
        const s = toAsciiDigits(rawShift).trim().toLowerCase();
        if (!s) return '';
        if (s === '1' || /(?:กะ\s*1|ช่วง(?:ที่)?\s*1|ผลัด\s*1|ดึก|00[.:]30\s*-\s*08[.:]30|00[.:]00\s*-\s*08[.:]00|shift\s*1)/.test(s)) {
            return '1';
        }
        if (s === '2' || /(?:กะ\s*2|ช่วง(?:ที่)?\s*2|ผลัด\s*2|เช้า|กลางวัน|08[.:]30\s*-\s*16[.:]30|08[.:]00\s*-\s*16[.:]00|shift\s*2)/.test(s)) {
            return '2';
        }
        if (s === '3' || /(?:กะ\s*3|ช่วง(?:ที่)?\s*3|ผลัด\s*3|บ่าย|เย็น|ค่ำ|16[.:]30\s*-\s*00[.:]30|16[.:]00\s*-\s*24[.:]00|16[.:]00\s*-\s*00[.:]00|shift\s*3)/.test(s)) {
            return '3';
        }
        const n = parseInt(s, 10);
        if (n === 1 || n === 2 || n === 3) return String(n);
        return '';
    }

    function splitCleanStaffNames(rawInput) {
        const list = Array.isArray(rawInput) ? rawInput.map((x) => String(x ?? '')) : [String(rawInput ?? '')];
        const seen = new Set();
        const out = [];
        for (const item of list) {
            const tokens = item
                .split(/[\r\n,;/|]+/)
                .map((p) =>
                    p
                        .replace(/^[👷‍♂️👷•\-*+\d.)\s]+/u, '')
                        .replace(/\s+/g, ' ')
                        .trim()
                )
                .filter(
                    (p) =>
                        p &&
                        p !== '-' &&
                        p !== 'ไม่มี' &&
                        p !== 'ว่าง' &&
                        !/^n\/?a$/i.test(p) &&
                        !/^\d+(?:\.\d+)?$/.test(p)
                );
            for (const t of tokens) {
                const clean = t.slice(0, 90);
                if (!seen.has(clean)) {
                    seen.add(clean);
                    out.push(clean);
                }
            }
        }
        return out.slice(0, 12);
    }

    function splitCombinedShiftCellToRoles(rawInput) {
        const names = splitCleanStaffNames(rawInput);
        if (names.length >= 3) {
            return {
                eoNames: [names[0]],
                repairNames: names.slice(1, -1),
                supervisorNames: [names[names.length - 1]]
            };
        }
        if (names.length === 2) {
            return {
                eoNames: [names[0]],
                repairNames: [names[1]],
                supervisorNames: []
            };
        }
        if (names.length === 1) {
            return {
                eoNames: [],
                repairNames: [names[0]],
                supervisorNames: []
            };
        }
        return { eoNames: [], repairNames: [], supervisorNames: [] };
    }

    function createEmptyShiftEntry(shiftId) {
        const sh = SHIFT_META[shiftId] ? shiftId : '1';
        return {
            shift: sh,
            eoNames: [],
            repairNames: [],
            supervisorNames: []
        };
    }

    function createEmptyDayEntry() {
        return {
            '1': createEmptyShiftEntry('1'),
            '2': createEmptyShiftEntry('2'),
            '3': createEmptyShiftEntry('3')
        };
    }

    function hasAnyNamesInShift(entry) {
        if (!entry || typeof entry !== 'object') return false;
        return (
            (Array.isArray(entry.eoNames) && entry.eoNames.length > 0) ||
            (Array.isArray(entry.repairNames) && entry.repairNames.length > 0) ||
            (Array.isArray(entry.supervisorNames) && entry.supervisorNames.length > 0)
        );
    }

    function buildDutyRosterLineReport(params) {
        const p = params && typeof params === 'object' ? params : {};
        const shiftId = SHIFT_META[p.shift] ? String(p.shift) : '2';
        const meta = SHIFT_META[shiftId];
        const dateIso = parseAnyDateToIso(p.dateIso || p.reportDate) || getRealtimeThailandShiftAndIso().dateIso;
        const shortDate = isoToShortLineDate(dateIso);

        const eoList = splitCleanStaffNames(p.eoNames);
        const repairList = splitCleanStaffNames(p.repairNames);
        const supList = splitCleanStaffNames(p.supervisorNames);

        const phoneStatus = String(p.phoneStatus || DEFAULT_PHONE_STATUS).trim() || DEFAULT_PHONE_STATUS;
        const radioStatus = String(p.radioStatus || DEFAULT_RADIO_STATUS).trim() || DEFAULT_RADIO_STATUS;

        const renderPeopleLines = (names) => {
            if (!names.length) return '👷‍♂️-';
            return names.map((name) => `👷‍♂️${name}`).join('\n');
        };

        return [
            `📃เวรแก้กระแสไฟฟ้าขัดข้องประจำวันที่ ${shortDate}`,
            `⏱️เวลา ${meta.timeRange}`,
            '',
            `⚡พนักงาน E/O กะ ${shiftId}`,
            renderPeopleLines(eoList),
            '',
            `⚡พนักงานซ่อมไฟ กะ ${shiftId}`,
            renderPeopleLines(repairList),
            '',
            '⚡ชชง.',
            renderPeopleLines(supList),
            '',
            `☎️${phoneStatus}`,
            `📻${radioStatus}`
        ].join('\n');
    }

    function parseCsvTextToRows(csvText) {
        const text = String(csvText || '').replace(/^\uFEFF/, '');
        const rows = [];
        let row = [];
        let cur = '';
        let inQuotes = false;

        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            const next = text[i + 1];
            if (inQuotes) {
                if (ch === '"' && next === '"') {
                    cur += '"';
                    i++;
                } else if (ch === '"') {
                    inQuotes = false;
                } else {
                    cur += ch;
                }
            } else if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                row.push(cur.trim());
                cur = '';
            } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
                if (ch === '\r') i++;
                row.push(cur.trim());
                if (row.some((c) => c !== '')) rows.push(row);
                row = [];
                cur = '';
            } else if (ch === '\r') {
                row.push(cur.trim());
                if (row.some((c) => c !== '')) rows.push(row);
                row = [];
                cur = '';
            } else {
                cur += ch;
            }
        }
        row.push(cur.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        return rows;
    }

    function matchShiftColumnHeader(headerText) {
        const s = toAsciiDigits(headerText).trim().toLowerCase();
        if (!s) return '';
        if (/(?:ช่วง(?:ที่)?\s*1|กะ\s*1|ผลัด\s*1|00[.:]30\s*-\s*08[.:]30|00[.:]00\s*-\s*08[.:]00|shift\s*1)/.test(s)) return '1';
        if (/(?:ช่วง(?:ที่)?\s*2|กะ\s*2|ผลัด\s*2|08[.:]30\s*-\s*16[.:]30|08[.:]00\s*-\s*16[.:]00|shift\s*2)/.test(s)) return '2';
        if (/(?:ช่วง(?:ที่)?\s*3|กะ\s*3|ผลัด\s*3|16[.:]30\s*-\s*00[.:]30|16[.:]00\s*-\s*24[.:]00|shift\s*3)/.test(s)) return '3';
        return '';
    }

    function parseDeterministicRosterRows(rows2d, targetYearMonth) {
        if (!Array.isArray(rows2d) || rows2d.length < 2) return null;

        // Auto-detect month & year from top header rows (e.g. "ของ กฟส.บึง ประจำเดือน ธันวาคม พ.ศ. 2569 ดังต่อไปนี้")
        const topHeaderBanner = rows2d
            .slice(0, 8)
            .map((r) => (Array.isArray(r) ? r.join(' ') : String(r ?? '')))
            .join('\n');
        const effectiveYm = detectYearMonthFromHeaderText(topHeaderBanner, targetYearMonth);
        const [effYStr, effMStr] = effectiveYm.split('-');
        const effMonthLabel = `${THAI_MONTH_NAMES[Number(effMStr) - 1] || effMStr} ${Number(effYStr) + 543}`;

        const dayMap = new Map();

        // Mode A: PEA Horizontal 3-Shift Combined-Cell Monthly Table
        // e.g. Row 1: ชื่อ | | ช่วงที่ 1 | ช่วงที่ 2 | ช่วงที่ 3
        //      Row 2: วันที่ | วัน | เวลา 00.30 - 08.30 น. | เวลา 08.30 - 16.30 น. | เวลา 16.30 - 00.30 น.
        let horizHeaderEndIdx = -1;
        let horizDateCol = -1;
        const horizShiftCols = { '1': -1, '2': -1, '3': -1 };

        const scanSingleHeaderRow = (rowArr) => {
            let dCol = -1;
            const sCols = { '1': -1, '2': -1, '3': -1 };
            for (let c = 0; c < rowArr.length; c++) {
                const cell = String(rowArr[c] ?? '').trim();
                if (!cell) continue;
                const lower = cell.toLowerCase();
                if (dCol === -1 && /(?:วันที่|^date$)/.test(lower)) {
                    dCol = c;
                }
                if (!parseAnyDateToIso(cell, effectiveYm)) {
                    const sh = matchShiftColumnHeader(cell);
                    if (sh && sCols[sh] === -1) {
                        sCols[sh] = c;
                    }
                }
            }
            const shiftCount = ['1', '2', '3'].filter((k) => sCols[k] !== -1).length;
            return { dCol, sCols, shiftCount };
        };

        for (let r = 0; r < Math.min(rows2d.length, 15); r++) {
            const curRow = Array.isArray(rows2d[r]) ? rows2d[r] : [];
            const nextRow = Array.isArray(rows2d[r + 1]) ? rows2d[r + 1] : [];
            if (Math.max(curRow.length, nextRow.length) < 3) continue;

            // Skip if row explicitly splits separate E/O, ซ่อมไฟ, ชชง. columns (handled by Mode B below)
            const singleRowLower = curRow.map((c) => String(c ?? '').trim().toLowerCase()).join(' ');
            if (/(?:e\/o|\beo\b|ซ่อมไฟ|ชชง)/.test(singleRowLower)) continue;

            const curScan = scanSingleHeaderRow(curRow);
            const nextFirstIsDataDate = nextRow.length > 0 && Boolean(parseAnyDateToIso(nextRow[0], effectiveYm));
            const nextScan = !nextFirstIsDataDate ? scanSingleHeaderRow(nextRow) : { dCol: -1, sCols: { '1': -1, '2': -1, '3': -1 }, shiftCount: 0 };

            if (nextScan.shiftCount >= 2 && (curScan.shiftCount >= 1 || nextScan.dCol !== -1)) {
                // Subheader row (e.g. "วันที่ | วัน | เวลา 00.30-08.30 | ...") carries exact unmerged column positions
                horizDateCol = nextScan.dCol !== -1 ? nextScan.dCol : (curScan.dCol !== -1 ? curScan.dCol : 0);
                for (const k of ['1', '2', '3']) {
                    horizShiftCols[k] =
                        nextScan.sCols[k] !== -1
                            ? nextScan.sCols[k]
                            : (curRow.length === nextRow.length ? curScan.sCols[k] : -1);
                }
                horizHeaderEndIdx = r + 1;
                break;
            }

            if (curScan.shiftCount >= 2) {
                const hasSubheaderDateRow = !nextFirstIsDataDate && nextScan.dCol !== -1;
                const colOffset =
                    hasSubheaderDateRow && nextRow.length > curRow.length
                        ? nextRow.length - curRow.length
                        : 0;
                horizDateCol = hasSubheaderDateRow ? nextScan.dCol : (curScan.dCol !== -1 ? curScan.dCol : 0);
                for (const k of ['1', '2', '3']) {
                    horizShiftCols[k] = curScan.sCols[k] !== -1 ? curScan.sCols[k] + colOffset : -1;
                }
                horizHeaderEndIdx = hasSubheaderDateRow ? r + 1 : r;
                break;
            }
        }

        if (horizHeaderEndIdx !== -1) {
            for (let r = horizHeaderEndIdx + 1; r < rows2d.length; r++) {
                const row = Array.isArray(rows2d[r]) ? rows2d[r] : [];
                const rawDateVal = row[horizDateCol];
                const parsedDate = parseAnyDateToIso(rawDateVal, effectiveYm);
                if (!parsedDate) continue;

                if (!dayMap.has(parsedDate)) {
                    dayMap.set(parsedDate, createEmptyDayEntry());
                }
                const dayObj = dayMap.get(parsedDate);

                for (const sId of ['1', '2', '3']) {
                    const colIdx = horizShiftCols[sId];
                    if (colIdx === -1 || colIdx >= row.length) continue;
                    const splitRoles = splitCombinedShiftCellToRoles(row[colIdx]);
                    if (
                        !splitRoles.eoNames.length &&
                        !splitRoles.repairNames.length &&
                        !splitRoles.supervisorNames.length
                    ) {
                        continue;
                    }
                    dayObj[sId].eoNames = splitCleanStaffNames([...dayObj[sId].eoNames, ...splitRoles.eoNames]);
                    dayObj[sId].repairNames = splitCleanStaffNames([
                        ...dayObj[sId].repairNames,
                        ...splitRoles.repairNames
                    ]);
                    dayObj[sId].supervisorNames = splitCleanStaffNames([
                        ...dayObj[sId].supervisorNames,
                        ...splitRoles.supervisorNames
                    ]);
                }
            }
        }

        // Mode B: Explicit Role-Column Table (วันที่ | กะ | พนักงาน E/O | พนักงานซ่อมไฟ | ชชง.)
        if (dayMap.size === 0) {
            let headerIdx = -1;
            let colDate = -1;
            let colShift = -1;
            let colEo = -1;
            let colRepair = -1;
            let colRepair2 = -1;
            let colSup = -1;

            for (let r = 0; r < Math.min(rows2d.length, 15); r++) {
                const cols = Array.isArray(rows2d[r]) ? rows2d[r].map((c) => String(c ?? '').trim().toLowerCase()) : [];
                if (cols.length < 3) continue;

                let dIdx = -1, sIdx = -1, eIdx = -1, repIdx = -1, rep2Idx = -1, supIdx = -1;
                cols.forEach((h, idx) => {
                    if (dIdx === -1 && /(?:วันที่|วัน|date)/.test(h)) dIdx = idx;
                    else if (sIdx === -1 && /(?:^กะ|ช่วง|ผลัด|ช่วงเวลา|shift)/.test(h)) sIdx = idx;
                    else if (eIdx === -1 && /(?:e\/o|\beo\b|โอเปอเรเตอร์|สั่งการ|รับแจ้ง)/.test(h)) eIdx = idx;
                    else if (repIdx === -1 && /(?:ซ่อมไฟ|แก้ไฟ|ช่างซ่อม|ช่างแก้|repair)/.test(h)) repIdx = idx;
                    else if (repIdx !== -1 && rep2Idx === -1 && /(?:ซ่อมไฟ|แก้ไฟ|ช่างซ่อม|คนที่\s*2)/.test(h)) rep2Idx = idx;
                    else if (supIdx === -1 && /(?:ชชง|หัวหน้า|ผู้ควบคุม|คุมงาน|supervisor)/.test(h)) supIdx = idx;
                });

                if (dIdx !== -1 && (eIdx !== -1 || repIdx !== -1)) {
                    headerIdx = r;
                    colDate = dIdx;
                    colShift = sIdx;
                    colEo = eIdx;
                    colRepair = repIdx;
                    colRepair2 = rep2Idx;
                    colSup = supIdx;
                    break;
                }
            }

            if (headerIdx !== -1) {
                let lastDateIso = '';
                let lastShiftId = '';
                for (let r = headerIdx + 1; r < rows2d.length; r++) {
                    const row = Array.isArray(rows2d[r]) ? rows2d[r] : [];
                    const rawDateCell = row[colDate];
                    const explicitDate = parseAnyDateToIso(rawDateCell, effectiveYm);
                    const parsedDate = explicitDate || lastDateIso;
                    if (!parsedDate) continue;
                    if (explicitDate && explicitDate !== lastDateIso) {
                        lastDateIso = explicitDate;
                        lastShiftId = '';
                    }

                    const explicitShift = colShift !== -1 ? normalizeShiftId(row[colShift]) : '2';
                    const shiftId = explicitShift || lastShiftId;
                    if (!shiftId) continue;
                    if (explicitShift) lastShiftId = explicitShift;

                    const eoNames = colEo !== -1 ? splitCleanStaffNames(row[colEo]) : [];
                    const repairNames = splitCleanStaffNames([
                        colRepair !== -1 ? row[colRepair] : '',
                        colRepair2 !== -1 ? row[colRepair2] : ''
                    ]);
                    const supervisorNames = colSup !== -1 ? splitCleanStaffNames(row[colSup]) : [];

                    if (!eoNames.length && !repairNames.length && !supervisorNames.length) continue;

                    if (!dayMap.has(parsedDate)) {
                        dayMap.set(parsedDate, createEmptyDayEntry());
                    }
                    const dayObj = dayMap.get(parsedDate);
                    const shObj = dayObj[shiftId];
                    shObj.eoNames = splitCleanStaffNames([...shObj.eoNames, ...eoNames]);
                    shObj.repairNames = splitCleanStaffNames([...shObj.repairNames, ...repairNames]);
                    shObj.supervisorNames = splitCleanStaffNames([...shObj.supervisorNames, ...supervisorNames]);
                }
            }
        }

        if (dayMap.size === 0) return null;

        const sortedDates = Array.from(dayMap.keys()).sort();
        let totalAssignedShifts = 0;
        const days = [];
        for (const dateIso of sortedDates) {
            const rec = dayMap.get(dateIso);
            const shifts = ['1', '2', '3'].map((s) => rec[s]);
            if (!shifts.some(hasAnyNamesInShift)) continue;
            shifts.forEach((s) => {
                if (hasAnyNamesInShift(s)) totalAssignedShifts++;
            });
            days.push({ dateIso, shifts });
        }
        if (!days.length) return null;

        return {
            detectedMonthLabel: effMonthLabel,
            targetYearMonth: effectiveYm,
            totalDays: days.length,
            totalAssignedShifts,
            days,
            notes: `อ่านตารางเวรครบทั้งเดือน ${days.length} วัน (${totalAssignedShifts} กะ)`,
            parsedAt: new Date().toISOString()
        };
    }

    // Complete 31-day schedule for กฟส.บึง ประจำเดือน ธันวาคม พ.ศ. 2569
    const BUENG_DEC_2569_TABLE_ROWS = [
        ['ของ กฟส.บึง ประจำเดือน ธันวาคม พ.ศ. 2569 ดังต่อไปนี้', '', '', '', ''],
        ['ชื่อ', '', 'ช่วงที่ 1', 'ช่วงที่ 2', 'ช่วงที่ 3'],
        ['วันที่', 'วัน', 'เวลา 00.30 - 08.30 น.', 'เวลา 08.30 - 16.30 น.', 'เวลา 16.30 - 00.30 น.'],
        ['1', 'อ.', 'ศุภเรศ,ชาติ,เจตต์นิวัฒน์,ชาญชัย,', 'สุพจน์,อาภากร,พัชรพล,อรรถพล,', 'ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,พิมพ์ขวัญ,ไกรวิชญ์,'],
        ['2', 'พ.', 'สุพจน์,พัชรพล,ธนากร,อรรถพล,', 'ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,', 'เพชร,บูรพันธ์,สุทธิพงศ์,ติณณภพ,ณัฐวุฒิ,'],
        ['3', 'พฤ.', 'สุพจน์,อาภากร,ยุทธนา,ไกรวิชญ์,', 'ภาณุวัฒน์ ค.,ปวีณ,ศรายุทธ,ชาญชัย,', 'เพชร,เมธาวิน,ศิระ,จิรวัฒน์,ภาณุวัฒน์ ห.,'],
        ['4', 'ศ.', 'ภาณุวัฒน์ ค.,ปวีณ,ฐาปนา,ณัฐวุฒิ,', 'เพชร,เมธาวิน,สุเมธ,ภาณุวัฒน์ ห.,', 'ศุภเรศ,ศรายุทธ,กฤษฎา,ศิระ,สิริชัย,'],
        ['5', 'ส.', 'ภาณุวัฒน์ ค.,บูรพันธ์,สุทธิพงศ์,ภาณุวัฒน์ ห.,', 'เพชร,ศรายุทธ,เมธาวิน,บุญเกิด,', 'ศุภเรศ,สุเมธ,กฤษฎา,ธานินทร์,ชาญชัย,'],
        ['6', 'อา.', 'เพชร,เมธาวิน,เกิดชัย,บุญเกิด,', 'ศุภเรศ,ศรายุทธ,สุเมธ,ชาญชัย,', 'สุพจน์,ชาติ,สุทธิพงศ์,ธนากร,คมสันต์,'],
        ['7', 'จ.', 'เพชร,ศรายุทธ,ติณณภพ,ชาญชัย,', 'ศุภเรศ,ชาติ,สุเมธ,คมสันต์,', 'สุพจน์,พัชรพล,ศิระ,พงศธร,ไกรวิชญ์,'],
        ['8', 'อ.', 'ศุภเรศ,สุเมธ,บวรณัฐ,คมสันต์,', 'สุพจน์,เมธาวิน,พัชรพล,ภาณุวัฒน์ ห.,', 'ภาณุวัฒน์ ค.,อาภากร,ศิระ,เกิดชัย,อรรถพล,'],
        ['9', 'พ.', 'ศุภเรศ,ชาติ,วสันต์,ไกรวิชญ์,', 'สุพจน์,อาภากร,พัชรพล,อรรถพล,', 'ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,กฤษณ์,สิริชัย,'],
        ['10', 'พฤ.', 'สุพจน์,พัชรพล,ศิระ,อรรถพล,', 'ภาณุวัฒน์ ค.,ปวีณ,อาภากร,ภาณุวัฒน์ ห.,', 'เพชร,บูรพันธ์,เจตต์นิวัฒน์,ชณัฐตา,ณัฐวุฒิ,'],
        ['11', 'ศ.', 'สุพจน์,อาภากร,ธานินทร์,ภาณุวัฒน์ ห.,', 'ภาณุวัฒน์ ค.,ปวีณ,พัชรพล,คมสันต์,', 'เพชร,เมธาวิน,สุทธิพงศ์,ยุทธนา,ชาญชัย,'],
        ['12', 'ส.', 'ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,ณัฐวุฒิ,', 'เพชร,เมธาวิน,บูรพันธ์,ชาญชัย,', 'ศุภเรศ,ศรายุทธ,ศิระ,พิมพ์ขวัญ,คมสันต์,'],
        ['13', 'อา.', 'ภาณุวัฒน์ ค.,บูรพันธ์,กฤษณ์,ชาญชัย,', 'เพชร,ศรายุทธ,เมธาวิน,คมสันต์,', 'ศุภเรศ,สุเมธ,เจตต์นิวัฒน์,วสันต์,บุญเกิด,'],
        ['14', 'จ.', 'เพชร,เมธาวิน,ฐาปนา,คมสันต์,', 'ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,', 'สุพจน์,ชาติ,ศิระ,ติณณภพ,อรรถพล,'],
        ['15', 'อ.', 'เพชร,ศรายุทธ,เกิดชัย,บุญเกิด,', 'ศุภเรศ,อาภากร,สุเมธ,อรรถพล,', 'สุพจน์,พัชรพล,สุทธิพงศ์,ศิระ,ณัฐวุฒิ,'],
        ['16', 'พ.', 'ศุภเรศ,สุเมธ,จิรวัฒน์,อรรถพล,', 'สุพจน์,ปวีณ,พัชรพล,ภาณุวัฒน์ ห.,', 'ภาณุวัฒน์ ค.,อาภากร,กฤษฎา,บวรณัฐ,ไกรวิชญ์,'],
        ['17', 'พฤ.', 'ศุภเรศ,ชาติ,ศิระ,ณัฐวุฒิ,', 'สุพจน์,อาภากร,พัชรพล,บุญเกิด,', 'ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,ชณัฐตา,คมสันต์,'],
        ['18', 'ศ.', 'สุพจน์,พัชรพล,พงศธร,ไกรวิชญ์,', 'ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,', 'เพชร,บูรพันธ์,สุทธิพงศ์,วสันต์,ภาณุวัฒน์ ห.,'],
        ['19', 'ส.', 'สุพจน์,อาภากร,ศิระ,คมสันต์,', 'ภาณุวัฒน์ ค.,ปวีณ,บูรพันธ์,ภาณุวัฒน์ ห.,', 'เพชร,เมธาวิน,กฤษฎา,ฐาปนา,อรรถพล,'],
        ['20', 'อา.', 'ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,ภาณุวัฒน์ ห.,', 'เพชร,เมธาวิน,บูรพันธ์,อรรถพล,', 'ศุภเรศ,ศรายุทธ,เจตต์นิวัฒน์,พิมพ์ขวัญ,ชาญชัย,'],
        ['21', 'จ.', 'ภาณุวัฒน์ ค.,บูรพันธ์,ธนากร,อรรถพล,', 'เพชร,ศรายุทธ,เมธาวิน,ชาญชัย,', 'ศุภเรศ,สุเมธ,กฤษฎา,ธานินทร์,บุญเกิด,'],
        ['22', 'อ.', 'เพชร,เมธาวิน,กฤษณ์,ชาญชัย,', 'ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,', 'สุพจน์,ชาติ,กฤษฎา,สุทธิพงศ์,ไกรวิชญ์,'],
        ['23', 'พ.', 'เพชร,ศรายุทธ,ยุทธนา,บุญเกิด,', 'ศุภเรศ,ปวีณ,สุเมธ,อรรถพล,', 'สุพจน์,พัชรพล,ศิระ,จิรวัฒน์,ณัฐวุฒิ,'],
        ['24', 'พฤ.', 'ศุภเรศ,สุเมธ,วสันต์,ไกรวิชญ์,', 'สุพจน์,ศรายุทธ,พัชรพล,ชาญชัย,', 'ภาณุวัฒน์ ค.,อาภากร,ศิระ,เกิดชัย,ภาณุวัฒน์ ห.,'],
        ['25', 'ศ.', 'ศุภเรศ,ชาติ,ธานินทร์,ณัฐวุฒิ,', 'สุพจน์,อาภากร,พัชรพล,ภาณุวัฒน์ ห.,', 'ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,กฤษฎา,คมสันต์,'],
        ['26', 'ส.', 'สุพจน์,พัชรพล,ติณณภพ,ภาณุวัฒน์ ห.,', 'ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,', 'เพชร,บูรพันธ์,สุทธิพงศ์,พงศธร,บุญเกิด,'],
        ['27', 'อา.', 'สุพจน์,อาภากร,ฐาปนา,คมสันต์,', 'ภาณุวัฒน์ ค.,ปวีณ,บูรพันธ์,บุญเกิด,', 'เพชร,เมธาวิน,กฤษฎา,บวรณัฐ,อรรถพล,'],
        ['28', 'จ.', 'ภาณุวัฒน์ ค.,ปวีณ,เจตต์นิวัฒน์,บุญเกิด,', 'เพชร,เมธาวิน,อาภากร,อรรถพล,', 'ศุภเรศ,ศรายุทธ,กฤษฎา,ชณัฐตา,สิริชัย,'],
        ['29', 'อ.', 'ภาณุวัฒน์ ค.,บูรพันธ์,บวรณัฐ,อรรถพล,', 'เพชร,ศรายุทธ,เมธาวิน,ชาญชัย,', 'ศุภเรศ,สุเมธ,สุทธิพงศ์,พิมพ์ขวัญ,ณัฐวุฒิ,'],
        ['30', 'พ.', 'เพชร,เมธาวิน,พงศธร,ชาญชัย,', 'ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,', 'สุพจน์,ชาติ,สุทธิพงศ์,ศิระ,ไกรวิชญ์,'],
        ['31', 'พฤ.', 'เพชร,ศรายุทธ,กฤษฎา,ณัฐวุฒิ,', 'ศุภเรศ,ชาติ,สุเมธ,ไกรวิชญ์,', 'สุพจน์,พัชรพล,ศิระ,ธนากร,คมสันต์,'],
        ['รวมชั่วโมงได้ค่าตอบแทน', '', '240', '72', '240']
    ];

    function normalizeBranchRosterObject(rawBranch) {
        const src = rawBranch && typeof rawBranch === 'object' ? rawBranch : {};
        const rawDays = src.days && typeof src.days === 'object' ? src.days : {};
        const cleanDays = {};

        for (const [dateKey, dayVal] of Object.entries(rawDays)) {
            const iso = parseAnyDateToIso(dateKey);
            if (!iso || !dayVal || typeof dayVal !== 'object') continue;
            const entry = createEmptyDayEntry();
            for (const sh of ['1', '2', '3']) {
                const rawSh = dayVal[sh] || (Array.isArray(dayVal.shifts) ? dayVal.shifts.find((x) => String(x?.shift) === sh) : null);
                if (rawSh && typeof rawSh === 'object') {
                    entry[sh] = {
                        shift: sh,
                        eoNames: splitCleanStaffNames(rawSh.eoNames),
                        repairNames: splitCleanStaffNames(rawSh.repairNames),
                        supervisorNames: splitCleanStaffNames(rawSh.supervisorNames)
                    };
                }
            }
            if (['1', '2', '3'].some((s) => hasAnyNamesInShift(entry[s]))) {
                cleanDays[iso] = entry;
            }
        }

        return {
            phoneStatus: String(src.phoneStatus || DEFAULT_PHONE_STATUS).trim() || DEFAULT_PHONE_STATUS,
            radioStatus: String(src.radioStatus || DEFAULT_RADIO_STATUS).trim() || DEFAULT_RADIO_STATUS,
            updatedAt: String(src.updatedAt || ''),
            days: cleanDays
        };
    }

    function mergeImportedDaysIntoBranchRoster(existingBranch, importedDays, replaceWholeMonthYear) {
        const base = normalizeBranchRosterObject(existingBranch);
        const nextDays = { ...base.days };

        if (replaceWholeMonthYear && /^\d{4}-\d{2}$/.test(String(replaceWholeMonthYear))) {
            for (const k of Object.keys(nextDays)) {
                if (k.startsWith(replaceWholeMonthYear + '-')) {
                    delete nextDays[k];
                }
            }
        }

        const list = Array.isArray(importedDays) ? importedDays : [];
        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            const iso = parseAnyDateToIso(item.dateIso || item.date);
            if (!iso) continue;
            const currentDay = nextDays[iso] ? {
                '1': { ...nextDays[iso]['1'] },
                '2': { ...nextDays[iso]['2'] },
                '3': { ...nextDays[iso]['3'] }
            } : createEmptyDayEntry();

            const rawShifts = Array.isArray(item.shifts)
                ? item.shifts
                : ['1', '2', '3'].map((s) => (item[s] ? { ...item[s], shift: s } : null)).filter(Boolean);

            for (const shItem of rawShifts) {
                if (!shItem || typeof shItem !== 'object') continue;
                const shId = normalizeShiftId(shItem.shift);
                if (!shId) continue;
                const eo = splitCleanStaffNames(shItem.eoNames);
                const rep = splitCleanStaffNames(shItem.repairNames);
                const sup = splitCleanStaffNames(shItem.supervisorNames);
                if (eo.length || rep.length || sup.length) {
                    currentDay[shId] = {
                        shift: shId,
                        eoNames: eo.length ? eo : currentDay[shId].eoNames,
                        repairNames: rep.length ? rep : currentDay[shId].repairNames,
                        supervisorNames: sup.length ? sup : currentDay[shId].supervisorNames
                    };
                }
            }

            if (['1', '2', '3'].some((s) => hasAnyNamesInShift(currentDay[s]))) {
                nextDays[iso] = currentDay;
            }
        }

        return {
            ...base,
            updatedAt: new Date().toISOString(),
            days: nextDays
        };
    }

    function buildSampleDutyRosterCsv(targetYearMonth) {
        const ym = /^\d{4}-\d{2}$/.test(String(targetYearMonth || ''))
            ? targetYearMonth
            : getRealtimeThailandShiftAndIso().dateIso.slice(0, 7);
        const [yStr, mStr] = ym.split('-');
        const yearCe = Number(yStr) || 2026;
        const monthNum = Number(mStr) || 12;
        const beYear = yearCe + 543;
        const monthName = THAI_MONTH_NAMES[monthNum - 1] || 'ธันวาคม';
        const daysInMonth = new Date(Date.UTC(yearCe, monthNum, 0)).getUTCDate();
        const thDow = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

        const escapeCsvCell = (val) => {
            const s = String(val ?? '');
            return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };

        const lines = [
            [`ของ กฟส.บึง ประจำเดือน ${monthName} พ.ศ. ${beYear} ดังต่อไปนี้`, '', '', '', ''],
            ['ชื่อ', '', 'ช่วงที่ 1', 'ช่วงที่ 2', 'ช่วงที่ 3'],
            ['วันที่', 'วัน', 'เวลา 00.30 - 08.30 น.', 'เวลา 08.30 - 16.30 น.', 'เวลา 16.30 - 00.30 น.']
        ];

        for (let d = 1; d <= daysInMonth; d++) {
            const srcRow = BUENG_DEC_2569_TABLE_ROWS[2 + d] || BUENG_DEC_2569_TABLE_ROWS[3 + ((d - 1) % 31)];
            const dow = thDow[new Date(Date.UTC(yearCe, monthNum - 1, d)).getUTCDay()];
            lines.push([String(d), dow, srcRow[2], srcRow[3], srcRow[4]]);
        }

        return lines.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    }

    function mergeCloudAndLocalBranchRoster(localRaw, cloudRaw, cloudEnvelopeUpdatedAt) {
        const localBranch = normalizeBranchRosterObject(localRaw);
        const cloudBranch = normalizeBranchRosterObject(cloudRaw);
        const localKeys = Object.keys(localBranch.days);
        const cloudKeys = Object.keys(cloudBranch.days).sort();
        const cloudTs = Date.parse(cloudBranch.updatedAt || cloudEnvelopeUpdatedAt || '') || 0;
        const localTs = Date.parse(localBranch.updatedAt || '') || 0;

        if (cloudKeys.length === 0 && cloudTs === 0) {
            return localBranch;
        }
        if (localKeys.length === 0 && localTs === 0) {
            return cloudBranch;
        }
        if (cloudTs > localTs) {
            // Preserve local archival days strictly older than the 120-day cloud compaction window;
            // inside the active window, cloudBranch.days is authoritative so deleted days never resurrect
            const mergedDays = {};
            if (cloudKeys.length >= 120) {
                const oldestCloudDay = cloudKeys[0];
                for (const k of localKeys) {
                    if (k < oldestCloudDay) mergedDays[k] = localBranch.days[k];
                }
            }
            Object.assign(mergedDays, cloudBranch.days);
            return {
                ...cloudBranch,
                days: mergedDays
            };
        }
        // Local is at least as new as cached cloud shard -> localBranch is authoritative (no zombie days)
        return localBranch;
    }

    const PureDutyRosterCore = {
        SHIFT_META,
        DEFAULT_PHONE_STATUS,
        DEFAULT_RADIO_STATUS,
        SEED_BASELINE_UPDATED_AT,
        BUENG_DEC_2569_TABLE_ROWS,
        getRealtimeThailandShiftAndIso,
        detectYearMonthFromHeaderText,
        parseAnyDateToIso,
        isoToThaiFullDate,
        isoToShortLineDate,
        isoToReadableThaiDate,
        normalizeShiftId,
        splitCleanStaffNames,
        splitCombinedShiftCellToRoles,
        buildDutyRosterLineReport,
        parseCsvTextToRows,
        parseDeterministicRosterRows,
        normalizeBranchRosterObject,
        mergeImportedDaysIntoBranchRoster,
        mergeCloudAndLocalBranchRoster,
        buildSampleDutyRosterCsv
    };

    globalThis.__peaDutyRosterCore = PureDutyRosterCore;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    // ========================================================================
    // 2. BROWSER STATE, STORAGE & CLOUD SHARD SYNC
    // ========================================================================
    let activeModalTab = 'daily'; // 'daily' | 'import' | 'monthly'
    let modalEditingDateIso = '';
    let modalMonthlyYm = '';
    let cardLinePreviewExpanded = false;
    let stagedImportResult = null;
    let stagedImportFileName = '';
    let isAiParsingFile = false;
    let lastSyncedFormSignature = '';
    let rosterBroadcast = null;

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            rosterBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        }
    } catch (e) {}

    function getCurrentBranchSafe() {
        try {
            if (typeof window.PeaCore?.getCurrentUserGroup === 'function') {
                const g = window.PeaCore.getCurrentUserGroup();
                if (g && g !== '__ADMIN_ALL__') return g;
            }
            if (typeof window.getCurrentUserGroup === 'function') {
                const g = window.getCurrentUserGroup();
                if (g && g !== '__ADMIN_ALL__') return g;
            }
        } catch (e) {}
        const raw = (
            localStorage.getItem('elec_app_current_group') ||
            localStorage.getItem('elec_app_last_group_session') ||
            'กฟส.บึง'
        ).trim();
        return !raw || raw === '__ADMIN_ALL__' ? 'กฟส.บึง' : raw;
    }

    function isViewerReadonlySafe() {
        try {
            if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return true;
            if (typeof window.PeaCore?.isViewerRole === 'function' && window.PeaCore.isViewerRole()) return true;
        } catch (e) {}
        const role = String(localStorage.getItem('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return role === 'viewer';
    }

    function notifyDutyToast(msg) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
            return;
        }
        const t = document.getElementById('toast');
        if (t) {
            t.textContent = msg;
            t.classList.remove('opacity-0');
            setTimeout(() => t.classList.add('opacity-0'), 2800);
        }
    }

    function copyDutyTextWithFallback(text, successMsg) {
        if (typeof window.copyTextToClipboard === 'function') {
            window.copyTextToClipboard(text, successMsg);
            return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text)
                .then(() => notifyDutyToast(successMsg || 'คัดลอกข้อความเรียบร้อยแล้ว'))
                .catch(() => fallbackExecCopy(text, successMsg));
            return;
        }
        fallbackExecCopy(text, successMsg);
    }

    function fallbackExecCopy(text, successMsg) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            notifyDutyToast(successMsg || 'คัดลอกข้อความเรียบร้อยแล้ว');
        } catch (e) {
            notifyDutyToast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากช่องตัวอย่างข้อความ');
        }
    }

    function shareDutyTextToLine(text) {
        if (typeof window.openLineAppWithFallback === 'function') {
            window.openLineAppWithFallback(text);
            return;
        }
        copyDutyTextWithFallback(text, 'คัดลอกรายงานเวรแล้ว กำลังเปิดแอป LINE...');
        const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(text);
        const a = document.createElement('a');
        a.href = lineUrl;
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    function getSharedBranchAiKey() {
        try {
            const branch = getCurrentBranchSafe();
            const direct = localStorage.getItem(SHARED_GROUP_AI_KEY_PREFIX + branch);
            if (direct && direct.trim().length >= 20) return direct.trim();
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(SHARED_GROUP_AI_KEY_PREFIX)) {
                    const v = (localStorage.getItem(k) || '').trim();
                    if (v.length >= 20) return v;
                }
            }
        } catch (e) {}
        return '';
    }

    function getBranchShardKey(branchGroup) {
        const grp = String(branchGroup || getCurrentBranchSafe() || 'กฟส.บึง').trim();
        return `${CLOUD_SHARD_PREFIX}${grp === '__ADMIN_ALL__' ? 'กฟส.บึง' : grp}`;
    }

    function readAllBranchesRosterMap() {
        let storeMap = {};
        try {
            const raw = localStorage.getItem(STORAGE_KEY_DUTY_ROSTER);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') storeMap = parsed;
            }
        } catch (e) {}

        // Merge with Google Apps Script cloud shard if newer
        try {
            const rawLoc = localStorage.getItem(TECH_LOC_MAP_KEY);
            if (rawLoc) {
                const locMap = JSON.parse(rawLoc);
                if (locMap && typeof locMap === 'object') {
                    for (const [k, v] of Object.entries(locMap)) {
                        if (!k.startsWith(CLOUD_SHARD_PREFIX) || !v || typeof v.recordsJson !== 'string') continue;
                        const branchName = k.slice(CLOUD_SHARD_PREFIX.length).trim();
                        if (!branchName) continue;
                        try {
                            const cloudParsed = JSON.parse(v.recordsJson);
                            storeMap[branchName] = mergeCloudAndLocalBranchRoster(
                                storeMap[branchName],
                                cloudParsed,
                                v.updatedAt
                            );
                        } catch (e2) {}
                    }
                }
            }
        } catch (e) {}

        // Seed กฟส.บึง December 2569 (all 31 days) once IndexedDB hydration has settled,
        // using SEED_BASELINE_UPDATED_AT so real Cloud edits always supersede the baseline seed
        try {
            const isIdbHydrating = Boolean(window.PeaIdbStore && typeof window.PeaIdbStore.isHydrating === 'function' && window.PeaIdbStore.isHydrating());
            const seedFlagKey = 'elec_duty_roster_bueng_dec2569_seeded_v1';
            const buengExisting = normalizeBranchRosterObject(storeMap['กฟส.บึง']);
            const hasAnyDec2026 = Object.keys(buengExisting.days).some((k) => k.startsWith('2026-12-'));
            if (!hasAnyDec2026 && localStorage.getItem(seedFlagKey) !== 'done') {
                const parsedSeed = parseDeterministicRosterRows(BUENG_DEC_2569_TABLE_ROWS, '2026-12');
                if (parsedSeed && parsedSeed.days.length === 31) {
                    const seededBranch = {
                        ...mergeImportedDaysIntoBranchRoster(buengExisting, parsedSeed.days, ''),
                        updatedAt: buengExisting.updatedAt || SEED_BASELINE_UPDATED_AT
                    };
                    storeMap['กฟส.บึง'] = seededBranch;
                    if (!isIdbHydrating) {
                        localStorage.setItem(seedFlagKey, 'done');
                        localStorage.setItem(STORAGE_KEY_DUTY_ROSTER, JSON.stringify(storeMap));
                    }
                }
            }
        } catch (e) {}

        return storeMap;
    }

    function getActiveBranchRoster() {
        const branch = getCurrentBranchSafe();
        const allMap = readAllBranchesRosterMap();
        return normalizeBranchRosterObject(allMap[branch]);
    }

    function resolveDutyCloudApiUrl(branchGroup) {
        const cleanGrp = String(branchGroup || '').trim();
        const core = window.PeaCore;
        const candidates = [
            cleanGrp && typeof window.getApiUrlForGroup === 'function' ? window.getApiUrlForGroup(cleanGrp) : '',
            cleanGrp && typeof core?.getApiUrlForGroup === 'function' ? core.getApiUrlForGroup(cleanGrp) : '',
            cleanGrp && typeof core?.getWorkerUrlForGroupFromCache === 'function' ? core.getWorkerUrlForGroupFromCache(cleanGrp) : '',
            typeof window.getActiveCloudApiUrl === 'function' ? window.getActiveCloudApiUrl(false) : '',
            typeof core?.getActiveCloudApiUrl === 'function' ? core.getActiveCloudApiUrl(false) : '',
            typeof core?.getMasterCloudApiUrl === 'function' ? core.getMasterCloudApiUrl() : '',
            localStorage.getItem('elec_cloud_user_api_url') || ''
        ];
        for (const raw of candidates) {
            const base = String(raw || '').split('?')[0].trim();
            if (base && base.includes('script.google.com')) return base;
        }
        return '';
    }

    async function pushDutyRosterShardToCloud(branchGroup, branchRosterObj) {
        if (isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active)) return;
        const safeGrp = !branchGroup || branchGroup === '__ADMIN_ALL__' ? 'กฟส.บึง' : branchGroup;
        const shardKey = getBranchShardKey(safeGrp);
        const nowIso = new Date().toISOString();

        // Keep most recent 120 days in cloud shard so Google Sheet cell stays well under 50k chars
        const sortedDates = Object.keys(branchRosterObj.days || {}).sort();
        const recentDates = sortedDates.slice(-120);
        const compactDays = {};
        recentDates.forEach((d) => {
            compactDays[d] = branchRosterObj.days[d];
        });

        const compactPayloadObj = {
            phoneStatus: branchRosterObj.phoneStatus || DEFAULT_PHONE_STATUS,
            radioStatus: branchRosterObj.radioStatus || DEFAULT_RADIO_STATUS,
            updatedAt: branchRosterObj.updatedAt || nowIso,
            days: compactDays
        };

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
            recordsJson: JSON.stringify(compactPayloadObj)
        };

        try {
            const rawLoc = localStorage.getItem(TECH_LOC_MAP_KEY);
            const locMap = rawLoc ? JSON.parse(rawLoc) : {};
            if (locMap && typeof locMap === 'object') {
                locMap[shardKey] = shardPayload;
                localStorage.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
            }
        } catch (e) {}

        const sheetUrl = resolveDutyCloudApiUrl(safeGrp);
        if (!sheetUrl || !navigator.onLine) return;

        try {
            if (typeof window.PeaCore?.unlockCloudWrite === 'function') {
                window.PeaCore.unlockCloudWrite(15000);
            }
            const authUser = (
                localStorage.getItem('elec_app_current_user') ||
                localStorage.getItem('elec_app_last_user_session') ||
                ''
            ).trim();
            const tokenVal = (
                localStorage.getItem('elec_app_session_token') ||
                localStorage.getItem('elec_app_auth_token') ||
                localStorage.getItem('elec_tech_session_token') ||
                ''
            ).trim();

            await fetch(sheetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    authUser,
                    authToken: tokenVal,
                    sessionToken: tokenVal,
                    action: 'patchDelta',
                    group: safeGrp,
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
                })
            });
        } catch (e) {}
    }

    function persistBranchRoster(branchGroup, nextBranchObj) {
        const safeGrp = !branchGroup || branchGroup === '__ADMIN_ALL__' ? 'กฟส.บึง' : branchGroup;
        const normalized = normalizeBranchRosterObject({
            ...nextBranchObj,
            updatedAt: new Date().toISOString()
        });
        const allMap = readAllBranchesRosterMap();
        allMap[safeGrp] = normalized;
        try {
            localStorage.setItem(STORAGE_KEY_DUTY_ROSTER, JSON.stringify(allMap));
        } catch (e) {}

        pushDutyRosterShardToCloud(safeGrp, normalized).catch(() => {});

        try {
            rosterBroadcast?.postMessage({ type: 'DUTY_ROSTER_UPDATED', branch: safeGrp, ts: Date.now() });
        } catch (e) {}
    }

    // ========================================================================
    // 3. FORM SYNC WITH #reportDate & #shift ON TAB 2
    // ========================================================================
    function getFormSyncedDateAndShift() {
        const rt = getRealtimeThailandShiftAndIso();
        const dateInputVal = (document.getElementById('reportDate')?.value || '').trim();
        const shiftInputVal = (document.getElementById('shift')?.value || '').trim();

        const dateIso = parseAnyDateToIso(dateInputVal) || rt.dateIso;
        const shift = SHIFT_META[shiftInputVal] ? shiftInputVal : (normalizeShiftId(shiftInputVal) || rt.shift);
        return { dateIso, shift };
    }

    function setFormShiftFromRosterCard(targetShift) {
        if (!SHIFT_META[targetShift]) return;
        const shiftEl = document.getElementById('shift');
        if (shiftEl && String(shiftEl.value).trim() !== targetShift) {
            shiftEl.value = targetShift;
            shiftEl.dispatchEvent(new Event('input', { bubbles: true }));
            shiftEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        renderDutyRosterCard();
    }

    function fillWorkerNameInOutageForm(staffText) {
        const clean = String(staffText || '').trim();
        if (!clean) return;
        const workerEl = document.getElementById('workerName');
        if (!workerEl) return;
        workerEl.value = clean;
        workerEl.dispatchEvent(new Event('input', { bubbles: true }));
        workerEl.dispatchEvent(new Event('change', { bubbles: true }));
        workerEl.classList.remove('scada-filled-flash');
        void workerEl.offsetWidth;
        workerEl.classList.add('scada-filled-flash');
        notifyDutyToast(`ใส่ชื่อผู้ปฏิบัติงาน: ${clean}`);
    }

    // ========================================================================
    // 4. STYLES & IN-TAB DUTY ROSTER CARD (#peaDutyRosterCard)
    // ========================================================================
    function ensureDutyRosterStyles() {
        if (document.getElementById('peaDutyRosterStyles')) return;
        const st = document.createElement('style');
        st.id = 'peaDutyRosterStyles';
        st.textContent = `
            .pea-duty-tabular { font-variant-numeric: tabular-nums; }
            body.role-viewer-readonly .duty-edit-only { display: none !important; }
            #peaDutyRosterCard .duty-role-grid {
                display: grid;
                grid-template-columns: 1fr;
                gap: 0.625rem;
            }
            @media (min-width: 640px) {
                #peaDutyRosterCard .duty-role-grid {
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                }
            }
            #peaDutyRosterModal .duty-modal-shifts-grid {
                display: grid;
                grid-template-columns: 1fr;
                gap: 0.875rem;
            }
            @media (min-width: 960px) {
                #peaDutyRosterModal .duty-modal-shifts-grid {
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                }
            }
        `;
        document.head.appendChild(st);
    }

    function renderDutyRosterCard() {
        const container = document.getElementById('peaDutyRosterCard');
        if (!container) return;
        ensureDutyRosterStyles();

        const branch = getCurrentBranchSafe();
        const { dateIso, shift } = getFormSyncedDateAndShift();
        const shiftInfo = SHIFT_META[shift] || SHIFT_META['2'];
        const branchRoster = getActiveBranchRoster();
        const dayEntry = branchRoster.days[dateIso] || createEmptyDayEntry();
        const currentShiftEntry = dayEntry[shift] || createEmptyShiftEntry(shift);
        const hasNames = hasAnyNamesInShift(currentShiftEntry);

        const shortLineDate = isoToShortLineDate(dateIso);
        const readableDate = isoToReadableThaiDate(dateIso);

        const lineReportText = buildDutyRosterLineReport({
            dateIso,
            shift,
            eoNames: currentShiftEntry.eoNames,
            repairNames: currentShiftEntry.repairNames,
            supervisorNames: currentShiftEntry.supervisorNames,
            phoneStatus: branchRoster.phoneStatus,
            radioStatus: branchRoster.radioStatus
        });

        const renderStaffButtons = (names, emptyLabel, allowCombineBtn) => {
            if (!Array.isArray(names) || names.length === 0) {
                return `<span class="text-xs text-slate-400">${escapeHtmlSafe(emptyLabel)}</span>`;
            }
            const itemsHtml = names
                .map((name) => {
                    const encoded = encodeURIComponent(name);
                    return `<button type="button" onclick="window.__peaDutyFillWorkerDecode('${encoded}')" title="แตะเพื่อใส่ชื่อในช่องผู้ปฏิบัติงาน" class="w-full text-left text-xs font-semibold text-slate-800 hover:text-blue-700 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg px-2.5 py-1.5 transition-colors break-words leading-snug">👷‍♂️ ${escapeHtmlSafe(name)}</button>`;
                })
                .join('');

            const combineHtml =
                allowCombineBtn && names.length > 1
                    ? `<button type="button" onclick="window.__peaDutyFillWorkerDecode('${encodeURIComponent(names.join(' / '))}')" class="text-[11px] font-bold text-blue-700 hover:text-blue-900 underline underline-offset-2 text-left pt-0.5 leading-snug">+ ใส่ชื่อคู่สายทุกคนลงฟอร์ม</button>`
                    : '';

            return `<div class="flex flex-col gap-1 items-stretch">${itemsHtml}${combineHtml}</div>`;
        };

        const shiftTabsHtml = ['1', '2', '3']
            .map((sId) => {
                const m = SHIFT_META[sId];
                const isActive = sId === shift;
                const shHasData = hasAnyNamesInShift(dayEntry[sId]);
                return `
                    <button
                        type="button"
                        onclick="window.selectPeaDutyRosterShift('${sId}')"
                        aria-pressed="${isActive ? 'true' : 'false'}"
                        class="min-w-0 px-2 py-1.5 rounded-lg transition-colors pea-duty-tabular flex flex-col items-center justify-center text-center leading-tight ${
                            isActive
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'text-slate-700 hover:text-slate-950 hover:bg-slate-200/70'
                        }"
                    >
                        <span class="text-xs font-bold whitespace-nowrap">${escapeHtmlSafe(m.label)}${shHasData ? ' · มีเวร' : ''}</span>
                        <span class="text-[10px] ${isActive ? 'text-slate-300' : 'text-slate-500'} whitespace-nowrap mt-0.5">${escapeHtmlSafe(m.shortRange)} น.</span>
                    </button>
                `;
            })
            .join('');

        const curYmPrefix = dateIso.slice(0, 7);
        const [curYNum, curMNum] = curYmPrefix.split('-').map(Number);
        const monthTotalDays = new Date(Date.UTC(curYNum || 2026, curMNum || 12, 0)).getUTCDate();
        const monthPopulatedDays = Object.keys(branchRoster.days).filter((k) => k.startsWith(curYmPrefix + '-')).length;

        container.innerHTML = `
            <section aria-label="ตารางเวรแก้กระแสไฟฟ้าขัดข้อง" class="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                <div class="bg-slate-900 text-white px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 class="text-sm font-bold text-white truncate">ตารางเวรแก้กระแสไฟฟ้าขัดข้อง</h3>
                        <div class="text-[11px] text-slate-300 pea-duty-tabular flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span>${escapeHtmlSafe(branch)}</span>
                            <span aria-hidden="true">·</span>
                            <span>วันที่ ${escapeHtmlSafe(shortLineDate)} (${escapeHtmlSafe(readableDate)})</span>
                            <span aria-hidden="true">·</span>
                            <span class="text-amber-300 font-semibold">${escapeHtmlSafe(shiftInfo.label)} เวลา ${escapeHtmlSafe(shiftInfo.timeRange)}</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('import')"
                            class="duty-edit-only px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                        >
                            นำเข้า PDF / Excel (AI)
                        </button>
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('daily')"
                            class="duty-edit-only px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                        >
                            แก้ไขรายชื่อเวร
                        </button>
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('monthly')"
                            class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 pea-duty-tabular"
                        >
                            ดูทั้งเดือน${monthPopulatedDays > 0 ? ` (${monthPopulatedDays}/${monthTotalDays} วัน)` : ''}
                        </button>
                    </div>
                </div>

                <div class="p-3 space-y-3">
                    <div class="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="เลือกกะปฏิบัติงาน">
                        ${shiftTabsHtml}
                    </div>

                    ${
                        hasNames
                            ? `
                        <div class="duty-role-grid">
                            <div class="p-2.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                                <div class="text-xs font-bold text-slate-700">⚡ พนักงาน E/O ${escapeHtmlSafe(shiftInfo.label)}</div>
                                ${renderStaffButtons(currentShiftEntry.eoNames, 'ยังไม่ได้ระบุรายชื่อ', false)}
                            </div>
                            <div class="p-2.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                                <div class="text-xs font-bold text-slate-700">⚡ พนักงานซ่อมไฟ ${escapeHtmlSafe(shiftInfo.label)}</div>
                                ${renderStaffButtons(currentShiftEntry.repairNames, 'ยังไม่ได้ระบุรายชื่อ', true)}
                            </div>
                            <div class="p-2.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                                <div class="text-xs font-bold text-slate-700">⚡ ชชง.</div>
                                ${renderStaffButtons(currentShiftEntry.supervisorNames, 'ยังไม่ได้ระบุรายชื่อ', false)}
                            </div>
                        </div>
                        <div class="text-[11px] text-slate-500 flex items-center justify-between gap-2 flex-wrap">
                            <span>แตะที่ชื่อพนักงานเวรเพื่อกรอกลงช่อง "ผู้ปฏิบัติงาน" อัตโนมัติ</span>
                            <span class="pea-duty-tabular">${escapeHtmlSafe(branchRoster.phoneStatus)} · ${escapeHtmlSafe(branchRoster.radioStatus)}</span>
                        </div>
                    `
                            : `
                        <div class="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2.5">
                            <div class="text-xs font-semibold text-slate-700 pea-duty-tabular">
                                ยังไม่มีรายชื่อเวรของวันที่ ${escapeHtmlSafe(shortLineDate)} (${escapeHtmlSafe(shiftInfo.label)} · เวลา ${escapeHtmlSafe(shiftInfo.timeRange)})
                            </div>
                            <p class="text-[11px] text-slate-500">
                                อัปโหลดไฟล์ตารางเวร PDF หรือ Excel ให้ AI อ่านรายชื่อทั้งเดือนอัตโนมัติ หรือกดกรอกรายชื่อกะนี้ด้วยตนเอง
                            </p>
                            <div class="duty-edit-only flex flex-wrap items-center justify-center gap-2 pt-0.5">
                                <button
                                    type="button"
                                    onclick="window.openPeaDutyRosterModal('import')"
                                    class="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                                >
                                    อัปโหลดไฟล์ PDF / Excel ให้ AI อ่าน
                                </button>
                                <button
                                    type="button"
                                    onclick="window.openPeaDutyRosterModal('daily')"
                                    class="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                                >
                                    กรอก / แก้ไขรายชื่อกะนี้
                                </button>
                            </div>
                        </div>
                    `
                    }

                    <div class="pt-1 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                id="btnCopyDutyRosterLine"
                                onclick="window.copyCurrentPeaDutyRosterLine()"
                                class="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                            >
                                คัดลอกรายงานเวร
                            </button>
                            <button
                                type="button"
                                id="btnSendDutyRosterLine"
                                onclick="window.sendCurrentPeaDutyRosterToLine()"
                                class="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                            >
                                ส่งรายงานเข้า LINE
                            </button>
                        </div>
                        <button
                            type="button"
                            onclick="window.togglePeaDutyRosterPreview()"
                            aria-expanded="${cardLinePreviewExpanded ? 'true' : 'false'}"
                            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                        >
                            ${cardLinePreviewExpanded ? 'ซ่อนตัวอย่างรายงาน LINE' : 'ดูตัวอย่างรายงาน LINE'}
                        </button>
                    </div>

                    ${
                        cardLinePreviewExpanded
                            ? `
                        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <pre id="peaDutyRosterLinePreviewBox" class="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed pea-duty-tabular">${escapeHtmlSafe(lineReportText)}</pre>
                        </div>
                    `
                            : ''
                    }
                </div>
            </section>
        `;
    }

    function copyCurrentPeaDutyRosterLine() {
        const { dateIso, shift } = getFormSyncedDateAndShift();
        const branchRoster = getActiveBranchRoster();
        const dayEntry = branchRoster.days[dateIso] || createEmptyDayEntry();
        const cur = dayEntry[shift] || createEmptyShiftEntry(shift);
        const msg = buildDutyRosterLineReport({
            dateIso,
            shift,
            eoNames: cur.eoNames,
            repairNames: cur.repairNames,
            supervisorNames: cur.supervisorNames,
            phoneStatus: branchRoster.phoneStatus,
            radioStatus: branchRoster.radioStatus
        });
        copyDutyTextWithFallback(msg, `คัดลอกรายงานเวร ${SHIFT_META[shift]?.label || ''} (${isoToShortLineDate(dateIso)}) สำเร็จ`);
    }

    function sendCurrentPeaDutyRosterToLine() {
        const { dateIso, shift } = getFormSyncedDateAndShift();
        const branchRoster = getActiveBranchRoster();
        const dayEntry = branchRoster.days[dateIso] || createEmptyDayEntry();
        const cur = dayEntry[shift] || createEmptyShiftEntry(shift);
        const msg = buildDutyRosterLineReport({
            dateIso,
            shift,
            eoNames: cur.eoNames,
            repairNames: cur.repairNames,
            supervisorNames: cur.supervisorNames,
            phoneStatus: branchRoster.phoneStatus,
            radioStatus: branchRoster.radioStatus
        });
        shareDutyTextToLine(msg);
    }

    // ========================================================================
    // 5. DUTY ROSTER MANAGEMENT & AI PDF/EXCEL IMPORT MODAL (#peaDutyRosterModal)
    // ========================================================================
    function ensureDutyRosterModalDom() {
        let modal = document.getElementById('peaDutyRosterModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'peaDutyRosterModal';
        modal.className = 'hidden fixed inset-0 z-[1350] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaDutyRosterModalTitle');
        modal.addEventListener('click', (ev) => {
            if (ev.target === modal) closePeaDutyRosterModal();
        });

        document.body.appendChild(modal);
        return modal;
    }

    function openPeaDutyRosterModal(initialTab, targetDateIso) {
        ensureDutyRosterStyles();
        const modal = ensureDutyRosterModalDom();
        const synced = getFormSyncedDateAndShift();
        modalEditingDateIso = parseAnyDateToIso(targetDateIso) || synced.dateIso;
        modalMonthlyYm = modalEditingDateIso.slice(0, 7);
        activeModalTab = ['daily', 'import', 'monthly'].includes(initialTab) ? initialTab : 'daily';
        if (isViewerReadonlySafe() && activeModalTab === 'import') {
            activeModalTab = 'monthly';
        }
        modal.classList.remove('hidden');
        renderDutyRosterModalContent();
    }

    function closePeaDutyRosterModal() {
        const modal = document.getElementById('peaDutyRosterModal');
        if (modal) modal.classList.add('hidden');
    }

    function switchPeaDutyRosterModalTab(nextTab) {
        if (!['daily', 'import', 'monthly'].includes(nextTab)) return;
        activeModalTab = nextTab;
        renderDutyRosterModalContent();
    }

    function stepModalEditingDay(deltaDays) {
        const base = modalEditingDateIso || getFormSyncedDateAndShift().dateIso;
        const m = base.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return;
        const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
        dt.setUTCDate(dt.getUTCDate() + deltaDays);
        const y = dt.getUTCFullYear();
        const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const da = String(dt.getUTCDate()).padStart(2, '0');
        modalEditingDateIso = `${y}-${mo}-${da}`;
        modalMonthlyYm = `${y}-${mo}`;
        renderDutyRosterModalContent();
    }

    function copyFromPreviousDayInModal() {
        if (isViewerReadonlySafe()) return;
        const m = String(modalEditingDateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return;
        const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1));
        const prevIso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
        const branchRoster = getActiveBranchRoster();
        const prevEntry = branchRoster.days[prevIso];
        if (!prevEntry) {
            notifyDutyToast(`ไม่พบข้อมูลเวรของวันก่อนหน้า (${isoToShortLineDate(prevIso)})`);
            return;
        }
        ['1', '2', '3'].forEach((sh) => {
            const eoEl = document.getElementById(`dutyEditEo_${sh}`);
            const repEl = document.getElementById(`dutyEditRepair_${sh}`);
            const supEl = document.getElementById(`dutyEditSup_${sh}`);
            if (eoEl) eoEl.value = (prevEntry[sh]?.eoNames || []).join('\n');
            if (repEl) repEl.value = (prevEntry[sh]?.repairNames || []).join('\n');
            if (supEl) supEl.value = (prevEntry[sh]?.supervisorNames || []).join('\n');
        });
        updateModalDailyLivePreview();
        notifyDutyToast(`คัดลอกรายชื่อจากวันที่ ${isoToShortLineDate(prevIso)} มาใส่ในฟอร์มแล้ว กดบันทึกเพื่อยืนยัน`);
    }

    function applySupervisorAcrossAllShifts(sourceShift) {
        const srcEl = document.getElementById(`dutyEditSup_${sourceShift}`);
        if (!srcEl) return;
        const val = srcEl.value.trim();
        if (!val) {
            notifyDutyToast('กรุณาพิมพ์ชื่อ ชชง. ก่อนกดคัดลอกไปทุกกะ');
            return;
        }
        ['1', '2', '3'].forEach((sh) => {
            const el = document.getElementById(`dutyEditSup_${sh}`);
            if (el) el.value = val;
        });
        updateModalDailyLivePreview();
        notifyDutyToast('ใช้ชื่อ ชชง. เดียวกันครบทั้ง 3 กะแล้ว');
    }

    function saveModalDailySchedule() {
        if (isViewerReadonlySafe()) {
            notifyDutyToast('บัญชีผู้สำรวจข้อมูลไม่สามารถแก้ไขตารางเวรได้');
            return;
        }
        const dateVal = document.getElementById('dutyModalDateInput')?.value || modalEditingDateIso;
        const iso = parseAnyDateToIso(dateVal);
        if (!iso) {
            notifyDutyToast('กรุณาเลือกวันที่ให้ถูกต้อง');
            return;
        }

        const branch = getCurrentBranchSafe();
        const currentBranchRoster = getActiveBranchRoster();
        const nextDay = createEmptyDayEntry();

        ['1', '2', '3'].forEach((sh) => {
            nextDay[sh] = {
                shift: sh,
                eoNames: splitCleanStaffNames(document.getElementById(`dutyEditEo_${sh}`)?.value || ''),
                repairNames: splitCleanStaffNames(document.getElementById(`dutyEditRepair_${sh}`)?.value || ''),
                supervisorNames: splitCleanStaffNames(document.getElementById(`dutyEditSup_${sh}`)?.value || '')
            };
        });

        const phoneStatus = (document.getElementById('dutyEditPhoneStatus')?.value || '').trim() || DEFAULT_PHONE_STATUS;
        const radioStatus = (document.getElementById('dutyEditRadioStatus')?.value || '').trim() || DEFAULT_RADIO_STATUS;

        const nextDaysMap = { ...currentBranchRoster.days };
        if (['1', '2', '3'].some((s) => hasAnyNamesInShift(nextDay[s]))) {
            nextDaysMap[iso] = nextDay;
        } else {
            delete nextDaysMap[iso];
        }

        persistBranchRoster(branch, {
            phoneStatus,
            radioStatus,
            days: nextDaysMap
        });

        modalEditingDateIso = iso;
        renderDutyRosterCard();
        renderDutyRosterModalContent();
        notifyDutyToast(`บันทึกตารางเวรวันที่ ${isoToShortLineDate(iso)} เรียบร้อยแล้ว`);
    }

    function updateModalDailyLivePreview() {
        const previewEl = document.getElementById('dutyModalDailyLinePreview');
        if (!previewEl) return;
        const synced = getFormSyncedDateAndShift();
        const activeShift = synced.shift || '2';
        const eo = splitCleanStaffNames(document.getElementById(`dutyEditEo_${activeShift}`)?.value || '');
        const rep = splitCleanStaffNames(document.getElementById(`dutyEditRepair_${activeShift}`)?.value || '');
        const sup = splitCleanStaffNames(document.getElementById(`dutyEditSup_${activeShift}`)?.value || '');
        const phoneStatus = (document.getElementById('dutyEditPhoneStatus')?.value || '').trim() || DEFAULT_PHONE_STATUS;
        const radioStatus = (document.getElementById('dutyEditRadioStatus')?.value || '').trim() || DEFAULT_RADIO_STATUS;

        previewEl.textContent = buildDutyRosterLineReport({
            dateIso: modalEditingDateIso,
            shift: activeShift,
            eoNames: eo,
            repairNames: rep,
            supervisorNames: sup,
            phoneStatus,
            radioStatus
        });
    }

    // ========================================================================
    // 6. AI PDF & EXCEL ROSTER EXTRACTION WORKFLOW
    // ========================================================================
    function readFileAsBase64DataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ที่เลือกได้'));
            reader.readAsDataURL(file);
        });
    }

    function readFileAsArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ Excel ได้'));
            reader.readAsArrayBuffer(file);
        });
    }

    function readFileAsText(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ข้อความได้'));
            reader.readAsText(file, 'utf-8');
        });
    }

    let pdfJsLoadPromise = null;
    function ensurePdfJsLoaded() {
        if (typeof window.pdfjsLib !== 'undefined') return Promise.resolve(window.pdfjsLib);
        if (pdfJsLoadPromise) return pdfJsLoadPromise;
        pdfJsLoadPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
            script.async = true;
            script.onload = () => {
                if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
                        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                }
                resolve(window.pdfjsLib);
            };
            script.onerror = () => {
                pdfJsLoadPromise = null;
                reject(new Error('ไม่สามารถโหลดตัวอ่าน PDF ออฟไลน์ได้'));
            };
            document.head.appendChild(script);
        });
        return pdfJsLoadPromise;
    }

    async function extractDigitalPdfRowsClientSide(file) {
        try {
            const pdfjs = await ensurePdfJsLoaded();
            if (!pdfjs) return null;
            const buf = await readFileAsArrayBuffer(file);
            const doc = await pdfjs.getDocument({ data: buf }).promise;
            const allRows = [];

            const pageLimit = Math.min(doc.numPages, 12);
            for (let p = 1; p <= pageLimit; p++) {
                const page = await doc.getPage(p);
                const content = await page.getTextContent();
                const lineClusters = [];

                for (const item of content.items || []) {
                    const rawStr = String(item?.str || '');
                    if (!rawStr.trim() || !Array.isArray(item.transform)) continue;
                    const x = Number(item.transform[4]) || 0;
                    const y = Number(item.transform[5]) || 0;
                    let cluster = null;
                    for (let i = 0; i < lineClusters.length; i++) {
                        if (Math.abs(lineClusters[i].y - y) <= 4) {
                            cluster = lineClusters[i];
                            break;
                        }
                    }
                    if (!cluster) {
                        cluster = { y, segs: [] };
                        lineClusters.push(cluster);
                    }
                    cluster.segs.push({
                        x,
                        width: Number(item.width) || rawStr.trim().length * 4.5,
                        str: rawStr.trim()
                    });
                }

                lineClusters.sort((a, b) => b.y - a.y);
                for (const cluster of lineClusters) {
                    const segs = cluster.segs.sort((a, b) => a.x - b.x);
                    const cells = [];
                    let curCell = '';
                    let prevRight = null;
                    for (const seg of segs) {
                        const gap = prevRight !== null ? seg.x - prevRight : 0;
                        if (prevRight !== null && gap > 14) {
                            cells.push(curCell.trim());
                            curCell = seg.str;
                        } else if (prevRight !== null && gap > 3.5) {
                            curCell = curCell ? `${curCell} ${seg.str}` : seg.str;
                        } else {
                            curCell = curCell ? `${curCell}${seg.str}` : seg.str;
                        }
                        prevRight = seg.x + Math.max(seg.width, 3);
                    }
                    if (curCell.trim()) cells.push(curCell.trim());
                    if (cells.length > 0) allRows.push(cells);
                }
            }
            return allRows.length >= 3 ? allRows : null;
        } catch (e) {
            return null;
        }
    }

    let xlsxDirectLoadPromise = null;
    async function ensureSheetJsAvailable() {
        if (typeof window.XLSX !== 'undefined') return window.XLSX;
        if (typeof window.ensureXlsxLoaded === 'function') {
            try {
                await window.ensureXlsxLoaded();
            } catch (e) {}
            if (typeof window.XLSX !== 'undefined') return window.XLSX;
        }
        if (!xlsxDirectLoadPromise) {
            xlsxDirectLoadPromise = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
                s.async = true;
                s.onload = () => resolve(window.XLSX);
                s.onerror = () => {
                    xlsxDirectLoadPromise = null;
                    reject(new Error('ไม่สามารถโหลดไลบรารีอ่านไฟล์ Excel ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'));
                };
                document.head.appendChild(s);
            });
        }
        return xlsxDirectLoadPromise;
    }

    async function extractExcelOrCsvContent(file, fallbackYearMonth) {
        const nameLower = String(file.name || '').toLowerCase();
        if (nameLower.endsWith('.csv')) {
            const csvText = await readFileAsText(file);
            const rows = parseCsvTextToRows(csvText);
            return {
                spreadsheetText: csvText.slice(0, 250000),
                allSheetRows: [rows]
            };
        }

        await ensureSheetJsAvailable();
        if (typeof window.XLSX === 'undefined') {
            throw new Error('กำลังโหลดไลบรารีอ่านไฟล์ Excel กรุณาลองกดอ่านไฟล์อีกครั้ง');
        }

        const buf = await readFileAsArrayBuffer(file);
        const wb = window.XLSX.read(buf, { type: 'array', cellDates: true });
        const chunks = [];
        const allSheetRows = [];
        const escapeCsvCell = (val) => {
            const s = String(val ?? '');
            return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };

        for (const sheetName of wb.SheetNames.slice(0, 6)) {
            const ws = wb.Sheets[sheetName];
            if (!ws) continue;
            const rawRows = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false });
            if (!Array.isArray(rawRows) || !rawRows.length) continue;

            // Normalize Date objects directly to ISO YYYY-MM-DD so SheetJS never formats them into ambiguous US M/D/YY
            const normalizedRows = rawRows.map((row) =>
                Array.isArray(row)
                    ? row.map((cell) => (cell instanceof Date ? parseAnyDateToIso(cell, fallbackYearMonth) || '' : cell))
                    : []
            );
            allSheetRows.push(normalizedRows);

            const csvLines = normalizedRows
                .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
                .map((r) => r.map(escapeCsvCell).join(','))
                .join('\n');
            if (csvLines.trim()) {
                chunks.push(`--- ชีต: ${sheetName} ---\n${csvLines.trim()}`);
            }
        }

        const combined = chunks.join('\n\n').slice(0, 250000);
        if (!combined.trim()) {
            throw new Error('ไม่พบข้อมูลตารางในไฟล์ Excel ที่เลือก');
        }
        return {
            spreadsheetText: combined,
            allSheetRows
        };
    }

    function normalizeClientParsedResult(rawResult, targetYearMonth) {
        if (!rawResult || typeof rawResult !== 'object') return null;
        const effectiveYm =
            (typeof rawResult.targetYearMonth === 'string' && /^\d{4}-\d{2}$/.test(rawResult.targetYearMonth)
                ? rawResult.targetYearMonth
                : '') ||
            (rawResult.detectedMonthLabel
                ? detectYearMonthFromHeaderText(rawResult.detectedMonthLabel, targetYearMonth)
                : targetYearMonth);

        const rawDays = Array.isArray(rawResult.days) ? rawResult.days : [];
        const dayMap = new Map();

        for (const d of rawDays) {
            if (!d || typeof d !== 'object') continue;
            const iso = parseAnyDateToIso(d.dateIso || d.date || d.day, effectiveYm);
            if (!iso) continue;
            if (!dayMap.has(iso)) dayMap.set(iso, createEmptyDayEntry());
            const rec = dayMap.get(iso);
            const daySup = splitCleanStaffNames(d.daySupervisorNames || d.supervisorNames || []);
            const shifts = Array.isArray(d.shifts) ? d.shifts : [];
            for (const sh of shifts) {
                const shId = normalizeShiftId(sh?.shift);
                if (!shId) continue;
                let eo = splitCleanStaffNames(sh.eoNames);
                let rep = splitCleanStaffNames(sh.repairNames);
                let sup = splitCleanStaffNames(sh.supervisorNames);
                if (!eo.length && !sup.length && rep.length >= 3) {
                    const split = splitCombinedShiftCellToRoles(rep);
                    eo = split.eoNames;
                    rep = split.repairNames;
                    sup = split.supervisorNames;
                } else if (!rep.length && !sup.length && eo.length >= 3) {
                    const split = splitCombinedShiftCellToRoles(eo);
                    eo = split.eoNames;
                    rep = split.repairNames;
                    sup = split.supervisorNames;
                }
                rec[shId].eoNames = splitCleanStaffNames([...rec[shId].eoNames, ...eo]);
                rec[shId].repairNames = splitCleanStaffNames([...rec[shId].repairNames, ...rep]);
                rec[shId].supervisorNames = splitCleanStaffNames([...rec[shId].supervisorNames, ...sup]);
            }
            if (daySup.length) {
                ['1', '2', '3'].forEach((s) => {
                    if (!rec[s].supervisorNames.length) rec[s].supervisorNames = [...daySup];
                });
            }
        }

        const sortedDates = Array.from(dayMap.keys()).sort();
        let totalAssignedShifts = 0;
        const days = [];
        for (const iso of sortedDates) {
            const rec = dayMap.get(iso);
            const arr = ['1', '2', '3'].map((s) => rec[s]);
            if (!arr.some(hasAnyNamesInShift)) continue;
            arr.forEach((s) => {
                if (hasAnyNamesInShift(s)) totalAssignedShifts++;
            });
            days.push({ dateIso: iso, shifts: arr });
        }
        if (!days.length) return null;

        const finalYm = days[0].dateIso.slice(0, 7);
        return {
            detectedMonthLabel: String(rawResult.detectedMonthLabel || finalYm),
            targetYearMonth: finalYm,
            totalDays: days.length,
            totalAssignedShifts,
            days,
            notes: String(rawResult.notes || `อ่านตารางเวรครบทั้งเดือน ${days.length} วัน (${totalAssignedShifts} กะ)`)
        };
    }

    async function handleDutyRosterFileSelected(fileInput) {
        if (isAiParsingFile || isViewerReadonlySafe()) return;
        const file = fileInput?.files?.[0];
        if (!file) return;

        const monthSel = document.getElementById('dutyImportMonthSelect')?.value || modalMonthlyYm.slice(5, 7);
        const yearBeSel = Number(document.getElementById('dutyImportYearBeSelect')?.value || (Number(modalMonthlyYm.slice(0, 4)) + 543));
        const ceYear = yearBeSel >= 2400 ? yearBeSel - 543 : yearBeSel;
        const targetYearMonth = `${ceYear}-${String(Number(monthSel)).padStart(2, '0')}`;
        modalMonthlyYm = targetYearMonth;

        isAiParsingFile = true;
        stagedImportResult = null;
        stagedImportFileName = file.name;
        renderDutyRosterModalContent();

        const statusBox = document.getElementById('dutyImportStatusBox');
        const setErrorMsg = (msg) => {
            if (statusBox) {
                statusBox.className = 'p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800';
                statusBox.textContent = msg;
            }
        };

        try {
            const lowerName = file.name.toLowerCase();
            const isSpreadsheet = /\.(?:xlsx|xls|csv)$/i.test(lowerName);
            const isPdf = /\.pdf$/i.test(lowerName) || file.type === 'application/pdf';
            const isPdfOrImage = isPdf || /\.(?:png|jpe?g|webp)$/i.test(lowerName) || /^image\//i.test(file.type);

            if (!isSpreadsheet && !isPdfOrImage) {
                throw new Error('รองรับเฉพาะไฟล์ PDF (.pdf), Excel (.xlsx, .xls, .csv) หรือรูปถ่ายตารางเวร (.jpg, .png)');
            }

            const branchGroup = getCurrentBranchSafe();
            const sharedKey = getSharedBranchAiKey();
            let reqPayload = {
                fileName: file.name,
                targetYearMonth,
                branchGroup
            };
            let deterministicCandidate = null;

            if (isSpreadsheet) {
                const extracted = await extractExcelOrCsvContent(file, targetYearMonth);
                reqPayload.spreadsheetText = extracted.spreadsheetText;
                for (const sheetRows of extracted.allSheetRows || []) {
                    const cand = parseDeterministicRosterRows(sheetRows, targetYearMonth);
                    if (cand && (!deterministicCandidate || cand.totalDays > deterministicCandidate.totalDays)) {
                        deterministicCandidate = cand;
                    }
                }
            } else {
                const dataUrl = await readFileAsBase64DataUrl(file);
                reqPayload.fileBase64 = dataUrl;
                reqPayload.mimeType = file.type || (isPdf ? 'application/pdf' : 'image/jpeg');
                if (isPdf) {
                    const pdfRows = await extractDigitalPdfRowsClientSide(file);
                    if (pdfRows) {
                        deterministicCandidate = parseDeterministicRosterRows(pdfRows, targetYearMonth);
                    }
                }
            }

            const headers = { 'Content-Type': 'application/json' };
            if (sharedKey) headers['x-pea-group-ai-key'] = sharedKey;

            let parsedResult = null;
            let serverErrText = '';

            try {
                const res = await fetch('./api/duty-roster-parse', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(reqPayload)
                });
                const body = await res.json().catch(() => ({}));
                if (res.ok && body?.status === 'ok' && body?.result) {
                    parsedResult = normalizeClientParsedResult(body.result, targetYearMonth);
                } else {
                    serverErrText = body?.message || `อ่านไฟล์ตารางเวรไม่สำเร็จ (HTTP ${res.status})`;
                }
            } catch (netErr) {
                serverErrText = netErr?.message || 'ไม่สามารถเชื่อมต่อระบบ AI อ่านตารางเวรได้';
            }

            if (deterministicCandidate && (!parsedResult || deterministicCandidate.totalDays > parsedResult.totalDays)) {
                parsedResult = deterministicCandidate;
            }

            if (!parsedResult || !parsedResult.days || parsedResult.days.length === 0) {
                throw new Error(serverErrText || 'ไม่พบข้อมูลรายชื่อเวรในไฟล์ที่เลือก กรุณาตรวจสอบรูปแบบตารางเวร');
            }

            if (parsedResult.targetYearMonth && /^\d{4}-\d{2}$/.test(parsedResult.targetYearMonth)) {
                modalMonthlyYm = parsedResult.targetYearMonth;
            }
            stagedImportResult = parsedResult;
            isAiParsingFile = false;
            renderDutyRosterModalContent();
            notifyDutyToast(`อ่านตารางเวรครบทั้งเดือนสำเร็จ ${parsedResult.totalDays} วัน (${parsedResult.totalAssignedShifts} กะ)`);
        } catch (err) {
            isAiParsingFile = false;
            renderDutyRosterModalContent();
            setErrorMsg(err?.message || 'ไม่สามารถอ่านไฟล์ตารางเวรได้');
        } finally {
            if (fileInput) fileInput.value = '';
        }
    }

    function applyStagedImportToSchedule() {
        if (isViewerReadonlySafe() || !stagedImportResult) return;
        const replaceWholeMonth = Boolean(document.getElementById('dutyImportReplaceMonthChk')?.checked);
        const branch = getCurrentBranchSafe();
        const existing = getActiveBranchRoster();
        const merged = mergeImportedDaysIntoBranchRoster(
            existing,
            stagedImportResult.days,
            replaceWholeMonth ? stagedImportResult.targetYearMonth : ''
        );

        persistBranchRoster(branch, merged);

        if (stagedImportResult.days.length > 0) {
            const synced = getFormSyncedDateAndShift();
            const hasSyncedDay = stagedImportResult.days.some((d) => d.dateIso === synced.dateIso);
            modalEditingDateIso = hasSyncedDay ? synced.dateIso : stagedImportResult.days[0].dateIso;
            modalMonthlyYm = modalEditingDateIso.slice(0, 7);
        }

        const countDays = stagedImportResult.totalDays;
        stagedImportResult = null;
        stagedImportFileName = '';
        activeModalTab = 'monthly';
        renderDutyRosterCard();
        renderDutyRosterModalContent();
        notifyDutyToast(`บันทึกตารางเวรที่ AI อ่านได้ทั้งหมด ${countDays} วัน เรียบร้อยแล้ว`);
    }

    function downloadSampleDutyRosterCsvFile() {
        const csvContent = '\uFEFF' + buildSampleDutyRosterCsv(modalMonthlyYm);
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ตัวอย่างตารางเวร_${modalMonthlyYm}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    // ========================================================================
    // 7. RENDER MODAL TABS (DAILY / AI IMPORT / MONTHLY OVERVIEW)
    // ========================================================================
    function renderDutyRosterModalContent() {
        const modal = document.getElementById('peaDutyRosterModal');
        if (!modal || modal.classList.contains('hidden')) return;

        const branch = getCurrentBranchSafe();
        const branchRoster = getActiveBranchRoster();
        const readonly = isViewerReadonlySafe();
        const synced = getFormSyncedDateAndShift();
        if (!modalEditingDateIso) modalEditingDateIso = synced.dateIso;
        if (!modalMonthlyYm) modalMonthlyYm = modalEditingDateIso.slice(0, 7);

        let bodyHtml = '';

        if (activeModalTab === 'daily') {
            const dayEntry = branchRoster.days[modalEditingDateIso] || createEmptyDayEntry();
            const activePreviewShift = synced.shift || '2';
            const previewShiftObj = dayEntry[activePreviewShift] || createEmptyShiftEntry(activePreviewShift);
            const initialPreview = buildDutyRosterLineReport({
                dateIso: modalEditingDateIso,
                shift: activePreviewShift,
                eoNames: previewShiftObj.eoNames,
                repairNames: previewShiftObj.repairNames,
                supervisorNames: previewShiftObj.supervisorNames,
                phoneStatus: branchRoster.phoneStatus,
                radioStatus: branchRoster.radioStatus
            });

            const shiftCardsHtml = ['1', '2', '3']
                .map((sh) => {
                    const meta = SHIFT_META[sh];
                    const shData = dayEntry[sh] || createEmptyShiftEntry(sh);
                    return `
                        <div class="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5">
                            <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                                <span class="text-sm font-bold text-slate-900">${escapeHtmlSafe(meta.label)}</span>
                                <span class="text-xs font-semibold text-slate-500 pea-duty-tabular">เวลา ${escapeHtmlSafe(meta.timeRange)}</span>
                            </div>
                            <div>
                                <label for="dutyEditEo_${sh}" class="block text-xs font-bold text-slate-700 mb-1">⚡ พนักงาน E/O ${escapeHtmlSafe(meta.label)}</label>
                                <textarea
                                    id="dutyEditEo_${sh}"
                                    rows="2"
                                    ${readonly ? 'disabled' : ''}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    placeholder="เช่น นายสมชาย ใจดี"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg resize-y"
                                >${escapeHtmlSafe(shData.eoNames.join('\n'))}</textarea>
                            </div>
                            <div>
                                <label for="dutyEditRepair_${sh}" class="block text-xs font-bold text-slate-700 mb-1">⚡ พนักงานซ่อมไฟ ${escapeHtmlSafe(meta.label)} <span class="font-normal text-slate-400">(1 บรรทัดต่อ 1 คน)</span></label>
                                <textarea
                                    id="dutyEditRepair_${sh}"
                                    rows="3"
                                    ${readonly ? 'disabled' : ''}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    placeholder="เช่น นายวิชัย สายฟ้า&#10;นายอนันต์ การช่าง"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg resize-y"
                                >${escapeHtmlSafe(shData.repairNames.join('\n'))}</textarea>
                            </div>
                            <div>
                                <div class="flex items-center justify-between gap-1 mb-1">
                                    <label for="dutyEditSup_${sh}" class="text-xs font-bold text-slate-700">⚡ ชชง.</label>
                                    ${
                                        !readonly
                                            ? `<button type="button" onclick="window.__peaDutyApplySupAll('${sh}')" class="text-[11px] font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0">ใช้ทั้ง 3 กะ</button>`
                                            : ''
                                    }
                                </div>
                                <input
                                    type="text"
                                    id="dutyEditSup_${sh}"
                                    ${readonly ? 'disabled' : ''}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    value="${escapeHtmlSafe(shData.supervisorNames.join(', '))}"
                                    placeholder="เช่น นายประเสริฐ หัวหน้า"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                                >
                            </div>
                        </div>
                    `;
                })
                .join('');

            bodyHtml = `
                <div class="space-y-4">
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" onclick="window.__peaDutyStepModalDay(-1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">◀ วันก่อนหน้า</button>
                            <input
                                type="date"
                                id="dutyModalDateInput"
                                aria-label="เลือกวันที่ต้องการแก้ไขตารางเวร"
                                value="${escapeHtmlSafe(modalEditingDateIso)}"
                                onchange="window.__peaDutyOnModalDateChange(this.value)"
                                class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs sm:text-sm font-bold text-slate-900 pea-duty-tabular"
                            >
                            <button type="button" onclick="window.__peaDutyStepModalDay(1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">วันถัดไป ▶</button>
                            <button type="button" onclick="window.__peaDutyOnModalDateChange('${escapeHtmlSafe(synced.dateIso)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0">วันนี้ตามหน้าฟอร์ม</button>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-bold text-slate-700 pea-duty-tabular">วันที่ ${escapeHtmlSafe(isoToShortLineDate(modalEditingDateIso))} (${escapeHtmlSafe(isoToReadableThaiDate(modalEditingDateIso))})</span>
                            ${
                                !readonly
                                    ? `<button type="button" onclick="window.__peaDutyCopyPrevDay()" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold whitespace-nowrap shrink-0">คัดลอกรายชื่อจากเมื่อวาน</button>`
                                    : ''
                            }
                        </div>
                    </div>

                    <div class="duty-modal-shifts-grid">
                        ${shiftCardsHtml}
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                            <label for="dutyEditPhoneStatus" class="block text-xs font-bold text-slate-700 mb-1">☎️ สถานะโทรศัพท์รับแจ้งท้ายรายงาน LINE</label>
                            <input
                                type="text"
                                id="dutyEditPhoneStatus"
                                ${readonly ? 'disabled' : ''}
                                oninput="window.__peaDutyUpdateModalPreview()"
                                value="${escapeHtmlSafe(branchRoster.phoneStatus)}"
                                class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                            >
                        </div>
                        <div>
                            <label for="dutyEditRadioStatus" class="block text-xs font-bold text-slate-700 mb-1">📻 สถานะวิทยุสื่อสารท้ายรายงาน LINE</label>
                            <input
                                type="text"
                                id="dutyEditRadioStatus"
                                ${readonly ? 'disabled' : ''}
                                oninput="window.__peaDutyUpdateModalPreview()"
                                value="${escapeHtmlSafe(branchRoster.radioStatus)}"
                                class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                            >
                        </div>
                    </div>

                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div class="text-xs font-bold text-slate-700">ตัวอย่างข้อความส่งรายงานเข้า LINE (${escapeHtmlSafe(SHIFT_META[activePreviewShift]?.label || 'กะ 2')})</div>
                        <pre id="dutyModalDailyLinePreview" class="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed pea-duty-tabular">${escapeHtmlSafe(initialPreview)}</pre>
                    </div>
                </div>
            `;
        } else if (activeModalTab === 'import') {
            const [ymY, ymM] = modalMonthlyYm.split('-');
            const curMonthNum = Number(ymM) || 12;
            const curYearBe = (Number(ymY) || 2026) + 543;

            const monthOptions = THAI_MONTH_NAMES.map((mName, idx) => {
                const mVal = String(idx + 1).padStart(2, '0');
                return `<option value="${mVal}" ${idx + 1 === curMonthNum ? 'selected' : ''}>${mName}</option>`;
            }).join('');

            const yearOptions = [curYearBe - 1, curYearBe, curYearBe + 1]
                .map((yBe) => `<option value="${yBe}" ${yBe === curYearBe ? 'selected' : ''}>พ.ศ. ${yBe}</option>`)
                .join('');

            const firstDayShort = stagedImportResult?.days?.length
                ? isoToShortLineDate(stagedImportResult.days[0].dateIso)
                : '';
            const lastDayShort = stagedImportResult?.days?.length
                ? isoToShortLineDate(stagedImportResult.days[stagedImportResult.days.length - 1].dateIso)
                : '';

            const stagedTargetYm =
                stagedImportResult?.targetYearMonth && /^\d{4}-\d{2}$/.test(stagedImportResult.targetYearMonth)
                    ? stagedImportResult.targetYearMonth
                    : modalMonthlyYm;
            const [stagedYmY, stagedYmM] = stagedTargetYm.split('-');
            const stagedOverwriteMonthName = THAI_MONTH_NAMES[(Number(stagedYmM) || curMonthNum) - 1] || THAI_MONTH_NAMES[curMonthNum - 1];
            const stagedOverwriteYearBe = (Number(stagedYmY) || Number(ymY) || 2026) + 543;

            const previewHtml = stagedImportResult
                ? `
                    <div class="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div class="text-sm font-bold text-emerald-950 pea-duty-tabular">
                                    อ่านตารางเวรครบ ${stagedImportResult.totalDays} วัน (รวม ${stagedImportResult.totalAssignedShifts} กะ · วันที่ ${escapeHtmlSafe(firstDayShort)} – ${escapeHtmlSafe(lastDayShort)})
                                </div>
                                <div class="text-xs text-emerald-800">
                                    ไฟล์: ${escapeHtmlSafe(stagedImportFileName)} · ${escapeHtmlSafe(stagedImportResult.notes || '')}
                                </div>
                            </div>
                            <button
                                type="button"
                                id="btnApplyImportedDutyRoster"
                                onclick="window.__peaDutyApplyImport()"
                                class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0 pea-duty-tabular"
                            >
                                บันทึกตารางเวรทั้งเดือน (${stagedImportResult.totalDays} วัน)
                            </button>
                        </div>

                        <label class="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                            <input type="checkbox" id="dutyImportReplaceMonthChk" ${stagedImportResult.totalDays >= 25 ? 'checked' : ''} class="rounded border-slate-300">
                            <span>เขียนทับข้อมูลเดิมของเดือน ${escapeHtmlSafe(stagedOverwriteMonthName)} ${stagedOverwriteYearBe} ทั้งเดือนด้วยตารางเวรชุดใหม่นี้</span>
                        </label>

                        <div class="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                            <table class="w-full text-left border-collapse text-xs">
                                <thead class="bg-slate-100 text-slate-700 sticky top-0">
                                    <tr>
                                        <th class="py-2 px-2.5 border-b border-slate-200 whitespace-nowrap">วันที่</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 1 / กะ 1 (00.30-08.30)</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 2 / กะ 2 (08.30-16.30)</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 3 / กะ 3 (16.30-00.30)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${stagedImportResult.days
                                        .map((d) => {
                                            const renderCell = (shObj) => {
                                                if (!hasAnyNamesInShift(shObj)) return '<span class="text-slate-400">-</span>';
                                                const lines = [];
                                                if (shObj.eoNames.length) lines.push(`<div><strong>E/O:</strong> ${escapeHtmlSafe(shObj.eoNames.join(', '))}</div>`);
                                                if (shObj.repairNames.length) lines.push(`<div><strong>ซ่อมไฟ:</strong> ${escapeHtmlSafe(shObj.repairNames.join(', '))}</div>`);
                                                if (shObj.supervisorNames.length) lines.push(`<div><strong>ชชง.:</strong> ${escapeHtmlSafe(shObj.supervisorNames.join(', '))}</div>`);
                                                return lines.join('');
                                            };
                                            const s1 = d.shifts.find((x) => x.shift === '1') || createEmptyShiftEntry('1');
                                            const s2 = d.shifts.find((x) => x.shift === '2') || createEmptyShiftEntry('2');
                                            const s3 = d.shifts.find((x) => x.shift === '3') || createEmptyShiftEntry('3');
                                            return `
                                                <tr class="border-b border-slate-100 align-top">
                                                    <td class="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap pea-duty-tabular">${escapeHtmlSafe(isoToShortLineDate(d.dateIso))}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${renderCell(s1)}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${renderCell(s2)}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${renderCell(s3)}</td>
                                                </tr>
                                            `;
                                        })
                                        .join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `
                : '';

            bodyHtml = `
                <div class="space-y-4">
                    <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4 class="text-sm font-bold text-slate-900">นำเข้าไฟล์ตารางเวร PDF / Excel / รูปถ่ายตารางเวร (ลงข้อมูลครบทั้งเดือนในครั้งเดียว)</h4>
                                <p class="text-xs text-slate-600 mt-0.5">
                                    อัปโหลดตารางเวรประจำเดือน (.pdf, .xlsx, .xls, .csv หรือรูปภาพตารางเวรทั้งเดือน เช่น ช่วงที่ 1 / ช่วงที่ 2 / ช่วงที่ 3) ระบบจะอ่านตั้งแต่วันที่ 1 ถึงสิ้นเดือน แยก พนักงาน E/O (คนแรก), พนักงานซ่อมไฟ (คนกลาง) และ ชชง. (คนสุดท้าย) แล้วจำไว้สลับรายชื่อตามวันและกะอัตโนมัติตลอดทั้งเดือน
                                </p>
                            </div>
                            <button
                                type="button"
                                onclick="window.__peaDutyDownloadSampleCsv()"
                                class="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                                ดาวน์โหลดตัวอย่างตารางทั้งเดือน (.csv)
                            </button>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label for="dutyImportMonthSelect" class="block text-xs font-bold text-slate-700 mb-1">เดือนของตารางเวร (ตรวจจับอัตโนมัติหากหัวตารางระบุเดือน)</label>
                                <select id="dutyImportMonthSelect" class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg font-semibold">
                                    ${monthOptions}
                                </select>
                            </div>
                            <div>
                                <label for="dutyImportYearBeSelect" class="block text-xs font-bold text-slate-700 mb-1">ปี พ.ศ. ของตารางเวร</label>
                                <select id="dutyImportYearBeSelect" class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg font-semibold pea-duty-tabular">
                                    ${yearOptions}
                                </select>
                            </div>
                        </div>

                        <div class="pt-1">
                            <input
                                type="file"
                                id="dutyRosterFileInput"
                                accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,image/*"
                                class="hidden"
                                onchange="window.__peaDutyHandleFileInput(this)"
                            >
                            <button
                                type="button"
                                id="btnTriggerDutyFilePicker"
                                ${isAiParsingFile ? 'disabled' : ''}
                                onclick="document.getElementById('dutyRosterFileInput').click()"
                                class="w-full py-3.5 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-slate-500 bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-sm font-bold transition-colors"
                            >
                                ${isAiParsingFile ? 'AI กำลังอ่านรายชื่อตั้งแต่วันที่ 1 ถึงสิ้นเดือนครบทุกกะ...' : 'เลือกไฟล์ตารางเวรทั้งเดือน PDF / Excel / รูปตาราง (.pdf / .xlsx / .xls / .csv / .jpg)'}
                            </button>
                        </div>

                        <div id="dutyImportStatusBox" class="${isAiParsingFile ? 'p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900' : 'hidden'}">
                            ${isAiParsingFile ? `กำลังอ่านข้อมูลทั้งเดือนจากไฟล์ "${escapeHtmlSafe(stagedImportFileName)}" กรุณารอสักครู่...` : ''}
                        </div>
                    </div>

                    ${previewHtml}
                </div>
            `;
        } else {
            // Monthly overview tab
            const [ymYStr, ymMStr] = modalMonthlyYm.split('-');
            const yearCe = Number(ymYStr) || 2026;
            const monthNum = Number(ymMStr) || 12;
            const daysInMonth = new Date(Date.UTC(yearCe, monthNum, 0)).getUTCDate();
            const monthLabelThai = `${THAI_MONTH_NAMES[monthNum - 1] || ''} ${yearCe + 543}`;

            const rowsHtml = [];
            let populatedDayCount = 0;
            for (let d = 1; d <= daysInMonth; d++) {
                const iso = `${yearCe}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                const entry = branchRoster.days[iso] || createEmptyDayEntry();
                const hasAny = ['1', '2', '3'].some((s) => hasAnyNamesInShift(entry[s]));
                if (hasAny) populatedDayCount++;
                const isSyncedDay = iso === synced.dateIso;

                const summarizeShift = (shObj) => {
                    if (!hasAnyNamesInShift(shObj)) return '<span class="text-slate-300">-</span>';
                    const parts = [];
                    if (shObj.eoNames.length) parts.push(`<div><span class="text-slate-500">E/O:</span> <span class="font-semibold text-slate-900">${escapeHtmlSafe(shObj.eoNames.join(', '))}</span></div>`);
                    if (shObj.repairNames.length) parts.push(`<div><span class="text-slate-500">ซ่อมไฟ:</span> <span class="font-semibold text-slate-800">${escapeHtmlSafe(shObj.repairNames.join(', '))}</span></div>`);
                    if (shObj.supervisorNames.length) parts.push(`<div><span class="text-slate-500">ชชง.:</span> <span class="text-slate-700">${escapeHtmlSafe(shObj.supervisorNames.join(', '))}</span></div>`);
                    return parts.join('');
                };

                rowsHtml.push(`
                    <tr class="border-b border-slate-100 hover:bg-slate-50 align-top ${isSyncedDay ? 'bg-amber-50/50' : ''}">
                        <td class="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap pea-duty-tabular">
                            ${escapeHtmlSafe(isoToShortLineDate(iso))}
                            ${isSyncedDay ? '<div class="text-[10px] font-semibold text-amber-700">วันที่หน้าฟอร์ม</div>' : ''}
                        </td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${summarizeShift(entry['1'])}</td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${summarizeShift(entry['2'])}</td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${summarizeShift(entry['3'])}</td>
                        <td class="py-2 px-2.5 text-right whitespace-nowrap">
                            <button
                                type="button"
                                onclick="window.openPeaDutyRosterModal('daily', '${iso}')"
                                class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                            >
                                ${readonly ? 'ดูรายละเอียด' : 'แก้ไข'}
                            </button>
                        </td>
                    </tr>
                `);
            }

            bodyHtml = `
                <div class="space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div class="flex items-center gap-2">
                            <button type="button" onclick="window.__peaDutyStepMonthly(-1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">◀ เดือนก่อน</button>
                            <span class="text-sm font-bold text-slate-900 pea-duty-tabular">${escapeHtmlSafe(monthLabelThai)}</span>
                            <button type="button" onclick="window.__peaDutyStepMonthly(1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">เดือนถัดไป ▶</button>
                        </div>
                        <div class="text-xs text-slate-600 pea-duty-tabular">
                            ลงข้อมูลเวรแล้ว ${populatedDayCount} / ${daysInMonth} วัน
                        </div>
                    </div>

                    <div class="max-h-[58vh] overflow-auto rounded-xl border border-slate-200 bg-white">
                        <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-100 text-slate-700 sticky top-0 z-10">
                                <tr>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200 whitespace-nowrap">วันที่</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 1 (00.30-08.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 2 (08.30-16.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 3 (16.30-00.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200 text-right whitespace-nowrap">จัดการ</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rowsHtml.join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden">
                <div class="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
                    <div class="min-w-0">
                        <h3 id="peaDutyRosterModalTitle" class="text-base font-bold text-white truncate">จัดการตารางเวรแก้กระแสไฟฟ้าขัดข้อง · ${escapeHtmlSafe(branch)}</h3>
                        <p class="text-xs text-slate-300 truncate">ซิงค์รายชื่ออัตโนมัติตามวันและกะในหน้ารับแจ้งไฟฟ้าขัดข้อง</p>
                    </div>
                    <button
                        type="button"
                        onclick="window.closePeaDutyRosterModal()"
                        aria-label="ปิดหน้าต่างตารางเวร"
                        class="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-base flex items-center justify-center shrink-0"
                    >&times;</button>
                </div>

                <div class="px-4 pt-3 pb-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5 overflow-x-auto shrink-0">
                    <button
                        type="button"
                        onclick="window.switchPeaDutyRosterModalTab('daily')"
                        class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            activeModalTab === 'daily'
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                        }"
                    >
                        แก้ไขรายชื่อรายวัน / รายกะ
                    </button>
                    ${
                        !readonly
                            ? `
                        <button
                            type="button"
                            onclick="window.switchPeaDutyRosterModalTab('import')"
                            class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                                activeModalTab === 'import'
                                    ? 'bg-slate-900 text-white shadow-sm'
                                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                            }"
                        >
                            นำเข้า PDF / Excel ด้วย AI
                        </button>
                    `
                            : ''
                    }
                    <button
                        type="button"
                        onclick="window.switchPeaDutyRosterModalTab('monthly')"
                        class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            activeModalTab === 'monthly'
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                        }"
                    >
                        ตารางเวรทั้งเดือน
                    </button>
                </div>

                <div class="p-4 overflow-y-auto flex-1">
                    ${bodyHtml}
                </div>

                <div class="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <button
                        type="button"
                        onclick="window.closePeaDutyRosterModal()"
                        class="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                    >
                        ปิดหน้าต่าง
                    </button>
                    ${
                        activeModalTab === 'daily' && !readonly
                            ? `
                        <button
                            type="button"
                            id="btnSaveModalDailyDutyRoster"
                            onclick="window.savePeaDutyRosterDailyModal()"
                            class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0"
                        >
                            บันทึกตารางเวรวันนี้
                        </button>
                    `
                            : ''
                    }
                </div>
            </div>
        `;
    }

    function stepMonthlyOverview(deltaMonths) {
        const [yStr, mStr] = String(modalMonthlyYm || '').split('-');
        const dt = new Date(Date.UTC(Number(yStr) || 2026, (Number(mStr) || 12) - 1 + deltaMonths, 1));
        modalMonthlyYm = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
        renderDutyRosterModalContent();
    }

    // ========================================================================
    // 8. LIFECYCLE & EVENT BINDINGS
    // ========================================================================
    function bindFormAndStorageWatchers() {
        const checkAndSync = () => {
            const { dateIso, shift } = getFormSyncedDateAndShift();
            const branch = getCurrentBranchSafe();
            const sig = `${branch}|${dateIso}|${shift}`;
            if (sig !== lastSyncedFormSignature) {
                lastSyncedFormSignature = sig;
                renderDutyRosterCard();
            }
        };

        ['reportDate', 'shift'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && !el._peaDutyBound) {
                el._peaDutyBound = true;
                el.addEventListener('input', () => {
                    lastSyncedFormSignature = '';
                    renderDutyRosterCard();
                });
                el.addEventListener('change', () => {
                    lastSyncedFormSignature = '';
                    renderDutyRosterCard();
                });
            }
        });

        // Watch automatic shift rollover from checkShiftTransition() in main-app.js
        setInterval(checkAndSync, 2500);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                lastSyncedFormSignature = '';
                renderDutyRosterCard();
            }
        });

        window.addEventListener('storage', (ev) => {
            if (!ev.key || ev.key === STORAGE_KEY_DUTY_ROSTER || ev.key === TECH_LOC_MAP_KEY || ev.key === 'elec_app_current_group') {
                lastSyncedFormSignature = '';
                renderDutyRosterCard();
            }
        });

        if (rosterBroadcast) {
            rosterBroadcast.onmessage = () => {
                lastSyncedFormSignature = '';
                renderDutyRosterCard();
            };
        }

        if (window.PeaCore && typeof window.PeaCore.onRealtimeChange === 'function') {
            window.PeaCore.onRealtimeChange((keys) => {
                if (!Array.isArray(keys)) return;
                if (keys.some((k) => k === STORAGE_KEY_DUTY_ROSTER || k === TECH_LOC_MAP_KEY || k === 'elec_app_current_group' || k === 'elec_app_current_role')) {
                    lastSyncedFormSignature = '';
                    renderDutyRosterCard();
                }
            });
        }
        // Immediate re-render when Admin switches branch scope in the same tab (#adminBranchScopeBar)
        document.addEventListener('change', (ev) => {
            const target = ev.target;
            if (target && typeof target.closest === 'function' && target.closest('#adminBranchScopeBar')) {
                setTimeout(() => {
                    lastSyncedFormSignature = '';
                    renderDutyRosterCard();
                    renderDutyRosterModalContent();
                }, 0);
            }
        });

        if (window.PeaIdbStore && window.PeaIdbStore.ready && typeof window.PeaIdbStore.ready.then === 'function') {
            window.PeaIdbStore.ready
                .then(() => {
                    lastSyncedFormSignature = '';
                    renderDutyRosterCard();
                    renderDutyRosterModalContent();
                })
                .catch(() => {});
        }
    }

    function initDutyRosterModule() {
        if (!document.getElementById('peaDutyRosterCard')) return;
        renderDutyRosterCard();
        bindFormAndStorageWatchers();
    }

    // Public global API for UI handlers
    window.renderPeaDutyRosterCard = renderDutyRosterCard;
    window.refreshPeaDutyRosterCard = renderDutyRosterCard;
    window.refreshPeaDutyRoster = renderDutyRosterCard;
    window.selectPeaDutyRosterShift = setFormShiftFromRosterCard;
    window.copyCurrentPeaDutyRosterLine = copyCurrentPeaDutyRosterLine;
    window.sendCurrentPeaDutyRosterToLine = sendCurrentPeaDutyRosterToLine;
    window.togglePeaDutyRosterPreview = function () {
        cardLinePreviewExpanded = !cardLinePreviewExpanded;
        renderDutyRosterCard();
    };
    window.openPeaDutyRosterModal = openPeaDutyRosterModal;
    window.closePeaDutyRosterModal = closePeaDutyRosterModal;
    window.switchPeaDutyRosterModalTab = switchPeaDutyRosterModalTab;
    window.savePeaDutyRosterDailyModal = saveModalDailySchedule;

    window.__peaDutyFillWorkerDecode = function (encoded) {
        try {
            fillWorkerNameInOutageForm(decodeURIComponent(encoded));
        } catch (e) {}
    };
    window.__peaDutyStepModalDay = stepModalEditingDay;
    window.__peaDutyOnModalDateChange = function (val) {
        const iso = parseAnyDateToIso(val);
        if (iso) {
            modalEditingDateIso = iso;
            modalMonthlyYm = iso.slice(0, 7);
            renderDutyRosterModalContent();
        }
    };
    window.__peaDutyCopyPrevDay = copyFromPreviousDayInModal;
    window.__peaDutyApplySupAll = applySupervisorAcrossAllShifts;
    window.__peaDutyUpdateModalPreview = updateModalDailyLivePreview;
    window.__peaDutyHandleFileInput = handleDutyRosterFileSelected;
    window.__peaDutyApplyImport = applyStagedImportToSchedule;
    window.__peaDutyDownloadSampleCsv = downloadSampleDutyRosterCsvFile;
    window.__peaDutyStepMonthly = stepMonthlyOverview;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initDutyRosterModule);
    } else {
        initDutyRosterModule();
    }
    window.addEventListener('load', () => {
        lastSyncedFormSignature = '';
        renderDutyRosterCard();
    });
})();
