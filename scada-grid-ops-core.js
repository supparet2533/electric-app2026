// ============================================================================
// PEA SMART GRID — ENGINEERING TOPOLOGY, CONDUCTOR, FUSE, PATROL & HANDOVER CORE
// (scada-grid-ops-core.js)
// Pure deterministic electrical & graph logic (Browser + Node.js unit-test ready)
// ============================================================================
(function (root, factory) {
    let phaseDep = (root && root.PeaScadaPhase) ? root.PeaScadaPhase : null;
    if (!phaseDep && typeof require === 'function') {
        try { phaseDep = require('./scada-phase-filter.js'); } catch (e) {}
    }
    const api = factory(phaseDep);
    if (root) root.PeaGridOpsCore = api;
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (PhaseDep) {
    'use strict';

    // ------------------------------------------------------------------------
    // 1. ฐานข้อมูลขนาดสายไฟ 22kV & สายส่ง 115kV กฟภ. (Ω/กม.) สำหรับติดป้ายรายช่วง & คำนวณฟอลต์
    // ------------------------------------------------------------------------
    const PEA_CONDUCTOR_CATALOG = {
        SAC185: {
            code: 'SAC185',
            voltageKv: 22,
            specLabel: '185 SAC',
            shortBadge: '185',
            titleTh: 'สายหุ้มฉนวน 185 ตร.มม. (SAC)',
            mm2: 185,
            kind: 'SAC',
            isUg: false,
            ampacityA: 455,
            r1: 0.164,
            x1: 0.345,
            r0: 0.312,
            x0: 1.560
        },
        AAC185: {
            code: 'AAC185',
            voltageKv: 22,
            specLabel: '185 AAC',
            shortBadge: '185A',
            titleTh: 'สายเปลือย 185 ตร.มม. (AAC)',
            mm2: 185,
            kind: 'AAC',
            isUg: false,
            ampacityA: 495,
            r1: 0.159,
            x1: 0.378,
            r0: 0.307,
            x0: 1.620
        },
        SAC120: {
            code: 'SAC120',
            voltageKv: 22,
            specLabel: '120 SAC',
            shortBadge: '120',
            titleTh: 'สายหุ้มฉนวน 120 ตร.มม. (SAC)',
            mm2: 120,
            kind: 'SAC',
            isUg: false,
            ampacityA: 345,
            r1: 0.253,
            x1: 0.362,
            r0: 0.401,
            x0: 1.595
        },
        SAC95: {
            code: 'SAC95',
            voltageKv: 22,
            specLabel: '95 SAC',
            shortBadge: '95',
            titleTh: 'สายกิ่งหลักหุ้มฉนวน 95 ตร.มม. (SAC)',
            mm2: 95,
            kind: 'SAC',
            isUg: false,
            ampacityA: 295,
            r1: 0.320,
            x1: 0.372,
            r0: 0.468,
            x0: 1.615
        },
        AAC95: {
            code: 'AAC95',
            voltageKv: 22,
            specLabel: '95 AAC',
            shortBadge: '95A',
            titleTh: 'สายกิ่งหลักเปลือย 95 ตร.มม. (AAC)',
            mm2: 95,
            kind: 'AAC',
            isUg: false,
            ampacityA: 320,
            r1: 0.312,
            x1: 0.398,
            r0: 0.460,
            x0: 1.648
        },
        SAC50: {
            code: 'SAC50',
            voltageKv: 22,
            specLabel: '50 SAC',
            shortBadge: '50',
            titleTh: 'สายซอยหุ้มฉนวน 50 ตร.มม. (SAC)',
            mm2: 50,
            kind: 'SAC',
            isUg: false,
            ampacityA: 198,
            r1: 0.603,
            x1: 0.398,
            r0: 0.751,
            x0: 1.665
        },
        AAC50: {
            code: 'AAC50',
            voltageKv: 22,
            specLabel: '50 AAC',
            shortBadge: '50A',
            titleTh: 'สายซอยเปลือย 50 ตร.มม. (AAC)',
            mm2: 50,
            kind: 'AAC',
            isUg: false,
            ampacityA: 215,
            r1: 0.592,
            x1: 0.422,
            r0: 0.740,
            x0: 1.695
        },
        SAC35: {
            code: 'SAC35',
            voltageKv: 22,
            specLabel: '35 SAC',
            shortBadge: '35',
            titleTh: 'สายซอยย่อย 35 ตร.มม. (SAC/AAAC)',
            mm2: 35,
            kind: 'SAC',
            isUg: false,
            ampacityA: 155,
            r1: 0.868,
            x1: 0.415,
            r0: 1.016,
            x0: 1.710
        },
        UG240: {
            code: 'UG240',
            voltageKv: 22,
            specLabel: '240 UG',
            shortBadge: 'UG240',
            titleTh: 'เคเบิลใต้ดิน 22kV ขนาด 240 ตร.มม. (XLPE)',
            mm2: 240,
            kind: 'UG',
            isUg: true,
            ampacityA: 430,
            r1: 0.125,
            x1: 0.118,
            r0: 0.395,
            x0: 0.360
        },
        AAC400: {
            code: 'AAC400',
            voltageKv: 115,
            specLabel: '400 AAC (115kV)',
            shortBadge: '400A',
            titleTh: 'สายส่ง 115kV เปลือย 400 ตร.มม. (795 MCM AAC)',
            mm2: 400,
            mcm: 795,
            kind: 'AAC',
            isUg: false,
            ampacityA: 815,
            r1: 0.077,
            x1: 0.372,
            r0: 0.225,
            x0: 1.520
        },
        ACSR380: {
            code: 'ACSR380',
            voltageKv: 115,
            specLabel: '380 ACSR (115kV)',
            shortBadge: '380SR',
            titleTh: 'สายส่ง 115kV แกนเหล็ก 380 ตร.มม. (795 MCM ACSR)',
            mm2: 380,
            mcm: 795,
            kind: 'ACSR',
            isUg: false,
            ampacityA: 840,
            r1: 0.076,
            x1: 0.378,
            r0: 0.228,
            x0: 1.535
        },
        ACSR240: {
            code: 'ACSR240',
            voltageKv: 115,
            specLabel: '240 ACSR (115kV)',
            shortBadge: '240SR',
            titleTh: 'สายส่ง 115kV แกนเหล็ก 240 ตร.มม. (477 MCM ACSR)',
            mm2: 240,
            mcm: 477,
            kind: 'ACSR',
            isUg: false,
            ampacityA: 635,
            r1: 0.120,
            x1: 0.392,
            r0: 0.272,
            x0: 1.565
        },
        UG400_115: {
            code: 'UG400_115',
            voltageKv: 115,
            specLabel: '400 UG (115kV)',
            shortBadge: 'UG400',
            titleTh: 'เคเบิลใต้ดิน 115kV ขนาด 400 ตร.มม. (XLPE)',
            mm2: 400,
            mcm: 795,
            kind: 'UG',
            isUg: true,
            ampacityA: 650,
            r1: 0.063,
            x1: 0.135,
            r0: 0.245,
            x0: 0.395
        }
    };

    const ORDERED_CONDUCTOR_CODES = [
        'SAC185', 'AAC185', 'SAC120', 'SAC95', 'AAC95', 'SAC50', 'AAC50', 'SAC35', 'UG240',
        'AAC400', 'ACSR380', 'ACSR240', 'UG400_115'
    ];

    function normalizeConductorCode(rawCodeOrLabel, isUgHint = false) {
        if (rawCodeOrLabel == null) return isUgHint ? 'UG240' : '';
        const raw = String(rawCodeOrLabel).trim().toUpperCase();
        if (!raw) return isUgHint ? 'UG240' : '';
        if (PEA_CONDUCTOR_CATALOG[raw]) return raw;

        const compact = raw.replace(/\s+/g, '');
        if (PEA_CONDUCTOR_CATALOG[compact]) return compact;

        const isAcsr = /ACSR|แกนเหล็ก/.test(raw);
        const isBare = /AAC|AAAC|เปลือย/.test(raw);
        const isUgWord = /UG|XLPE|เคเบิล|ใต้ดิน|มุดดิน|RISER/.test(raw);
        const is115 = /115\s*KV/.test(raw);
        const hasExplicitConductorContext = (numStr) => {
            if (raw === numStr) return true;
            const blockedAfterRe = new RegExp(`(?:^|[^0-9])${numStr}\\s*(?:KVA|KV|MVA|KW|MW|VOLT|V(?![A-Z])|AMP|A(?![A-Z])|OHM|Ω|\\\/\\s*220|\\\/\\s*230|เมตร|กม\\.|KM|ม\\.(?!ม)|M(?![A-Z0-9]))`, 'i');
            if (blockedAfterRe.test(raw)) return false;
            const blockedBeforeRe = new RegExp(`(?:หม้อแปลง|TR|เสา|ซอย|หมู่|บ้าน|เลขที่|ทางหลวง|ถนน|กม\\.?|KM|เบรกเกอร์|ฟิวส์|FUSE|CT|PT)\\s*[-#:/.]?\\s*${numStr}(?![0-9])`, 'i');
            if (blockedBeforeRe.test(raw)) return false;
            return isUgHint || /(?:AAC|AAAC|ACSR|SAC|XLPE|UG|115\s*KV|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน)/.test(raw);
        };

        if (/(?:^|[^0-9])380(?![0-9])/.test(raw) && hasExplicitConductorContext('380')) return 'ACSR380';
        if (/(?:^|[^0-9])795(?![0-9])/.test(raw) && /MCM/.test(raw)) {
            if (isUgHint || isUgWord) return 'UG400_115';
            return isAcsr ? 'ACSR380' : 'AAC400';
        }
        if (/(?:^|[^0-9])400(?![0-9])/.test(raw) && hasExplicitConductorContext('400')) {
            if (isUgHint || isUgWord) return 'UG400_115';
            return isAcsr ? 'ACSR380' : 'AAC400';
        }
        if ((/(?:^|[^0-9])240(?![0-9])/.test(raw) && (isAcsr || (is115 && !isUgHint && !isUgWord))) || (/(?:^|[^0-9])477(?![0-9])/.test(raw) && /MCM/.test(raw))) {
            return 'ACSR240';
        }
        if (/(?:^|[^0-9])336(?:\.4)?(?![0-9])/.test(raw) && /MCM/.test(raw)) {
            return 'AAC185';
        }
        if (isUgHint || isUgWord) {
            return is115 ? 'UG400_115' : 'UG240';
        }
        if (/(?:^|[^0-9])240(?![0-9])/.test(raw)) return 'UG240';
        if (/(?:^|[^0-9])35(?![0-9])/.test(raw)) return 'SAC35';
        if (/(?:^|[^0-9])50(?![0-9])/.test(raw)) return isBare ? 'AAC50' : 'SAC50';
        if (/(?:^|[^0-9])95(?![0-9])/.test(raw)) return isBare ? 'AAC95' : 'SAC95';
        if (/(?:^|[^0-9])120(?![0-9])/.test(raw)) return 'SAC120';
        if (/(?:^|[^0-9])185(?![0-9])/.test(raw)) return isBare ? 'AAC185' : 'SAC185';
        return '';
    }

    function hasExplicitCableKeywordInText(rawText) {
        const s = String(rawText || '').trim();
        if (!s) return false;
        if (/^(?:35|50|95|120|185|240|380|400)$/i.test(s)) return true;
        return /(?:SAC|AAC|AAAC|ACSR|MCM|XLPE|PIC|UG|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายไฟ|สายเมน|สายกิ่ง|สายซอย|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน|มุดดิน|RISER)/i.test(s);
    }

    function resolveEdgeConductorCode(edge) {
        if (!edge || typeof edge !== 'object') return '';
        if (edge.cb) {
            const normCb = normalizeConductorCode(edge.cb, edge.st === 'ug');
            if (normCb && PEA_CONDUCTOR_CATALOG[normCb]) return normCb;
        }
        if (edge.sp) {
            const normSp = normalizeConductorCode(edge.sp, edge.st === 'ug');
            if (normSp && PEA_CONDUCTOR_CATALOG[normSp]) return normSp;
        }
        const rawLb = String(edge.lb || '').trim();
        if (rawLb && hasExplicitCableKeywordInText(rawLb)) {
            const normLb = normalizeConductorCode(rawLb, edge.st === 'ug');
            if (normLb) return normLb;
        }
        if (edge.st === 'ug') return 'UG240';
        return '';
    }

    function getConductorProfile(rawCodeOrEdge) {
        if (!rawCodeOrEdge) return null;
        const code = typeof rawCodeOrEdge === 'object'
            ? resolveEdgeConductorCode(rawCodeOrEdge)
            : normalizeConductorCode(rawCodeOrEdge, false);
        return code ? (PEA_CONDUCTOR_CATALOG[code] || null) : null;
    }

    function formatConductorShortBadge(rawCodeOrEdge) {
        const prof = getConductorProfile(rawCodeOrEdge);
        return prof ? prof.specLabel : '';
    }

    // ------------------------------------------------------------------------
    // 2. ฐานข้อมูลพิกัดฟิวส์ลิ้งค์ 22kV (K / T / PF) & ตารางมาตรฐานหม้อแปลง กฟภ.
    // ------------------------------------------------------------------------
    const FUSE_LINK_PRESETS = [
        '2K', '3K', '5K', '6K', '8K', '10K', '12K', '15K', '20K', '25K', '30K', '40K', '50K', '65K', '80K', '100K', '140K', '200K',
        '6T', '8T', '10T', '12T', '15T', '20T', '25T', '30T', '40T', '50T', '65T', '80T', '100T'
    ];

    const STANDARD_FUSE_AMPS = [2, 3, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 65, 80, 100];
    const MAINLINE_TYPE_K_FUSE_AMPS = [2, 3, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 65, 80, 100, 140, 200];

    function pickCoordinatedStandardFuseAmps(upstreamAmps, minFloorAmps = 2) {
        const up = Number(upstreamAmps) || 0;
        const cap = up * 0.68;
        let best = minFloorAmps;
        for (let i = 0; i < STANDARD_FUSE_AMPS.length; i++) {
            const rating = STANDARD_FUSE_AMPS[i];
            if (rating < up && rating <= cap && rating >= minFloorAmps) {
                best = rating;
            }
        }
        if (best >= up) {
            const smaller = STANDARD_FUSE_AMPS.filter((r) => r < up);
            return smaller.length > 0 ? smaller[smaller.length - 1] : 2;
        }
        return best;
    }

    // พิกัดฟิวส์แรงสูง 22kV แนะนำตามขนาดหม้อแปลงจำหน่าย กฟภ. (3 เฟส และ 1 เฟส)
    const TR_KVA_FUSE_TABLE = [
        { kva: 30, fullLoadA: 0.79, recFuse: '2K', allowedMinA: 1, allowedMaxA: 5, commonFuses: ['2K', '3K'] },
        { kva: 50, fullLoadA: 1.31, recFuse: '3K', allowedMinA: 2, allowedMaxA: 6, commonFuses: ['3K', '5K'] },
        { kva: 100, fullLoadA: 2.62, recFuse: '5K', allowedMinA: 3, allowedMaxA: 8, commonFuses: ['5K', '6K'] },
        { kva: 160, fullLoadA: 4.20, recFuse: '6K', allowedMinA: 5, allowedMaxA: 12, commonFuses: ['6K', '8K', '10K'] },
        { kva: 250, fullLoadA: 6.56, recFuse: '10K', allowedMinA: 8, allowedMaxA: 15, commonFuses: ['10K', '12K', '15K'] },
        { kva: 315, fullLoadA: 8.27, recFuse: '12K', allowedMinA: 10, allowedMaxA: 20, commonFuses: ['12K', '15K'] },
        { kva: 400, fullLoadA: 10.50, recFuse: '15K', allowedMinA: 12, allowedMaxA: 25, commonFuses: ['15K', '20K'] },
        { kva: 500, fullLoadA: 13.12, recFuse: '20K', allowedMinA: 15, allowedMaxA: 30, commonFuses: ['20K', '25K'] },
        { kva: 630, fullLoadA: 16.53, recFuse: '25K', allowedMinA: 20, allowedMaxA: 40, commonFuses: ['25K', '30K'] },
        { kva: 800, fullLoadA: 20.99, recFuse: '30K', allowedMinA: 25, allowedMaxA: 50, commonFuses: ['30K', '40K'] },
        { kva: 1000, fullLoadA: 26.24, recFuse: '40K', allowedMinA: 30, allowedMaxA: 65, commonFuses: ['40K', '50K'] },
        { kva: 1250, fullLoadA: 32.80, recFuse: '50K', allowedMinA: 40, allowedMaxA: 80, commonFuses: ['50K', '65K'] },
        { kva: 1500, fullLoadA: 39.36, recFuse: '65K', allowedMinA: 50, allowedMaxA: 100, commonFuses: ['65K', '80K'] },
        { kva: 2000, fullLoadA: 52.49, recFuse: '80K', allowedMinA: 65, allowedMaxA: 125, commonFuses: ['80K', '100K'] }
    ];

    function parseFuseRating(raw) {
        if (raw == null) return null;
        const clean = String(raw).trim().toUpperCase().replace(/\s+/g, '');
        if (!clean) return null;
        // รองรับรูปแบบ 15K, 25T, 40PF, 30A, K15, T25, 15A-K
        let m = clean.match(/^(\d{1,3}(?:\.\d+)?)\s*(?:A|-)?\s*(PF|HH|K|T|E|A)?$/);
        if (!m) {
            m = clean.match(/^(PF|HH|K|T|E)\s*(\d{1,3}(?:\.\d+)?)$/);
            if (m) {
                const ampsAlt = parseFloat(m[2]);
                const curveAlt = m[1];
                if (!(ampsAlt > 0)) return null;
                return {
                    amps: ampsAlt,
                    curve: curveAlt,
                    normalized: `${ampsAlt}${curveAlt}`
                };
            }
            return null;
        }
        const amps = parseFloat(m[1]);
        if (!(amps > 0)) return null;
        const curveRaw = m[2] || 'K';
        const curve = curveRaw === 'A' ? 'K' : curveRaw;
        return {
            amps,
            curve,
            normalized: `${amps}${curve}`
        };
    }

    function parseTransformerKva(rawKvaOrText) {
        if (rawKvaOrText == null || rawKvaOrText === '') return 0;
        if (typeof rawKvaOrText === 'number' && isFinite(rawKvaOrText) && rawKvaOrText > 0) {
            return Math.round(rawKvaOrText);
        }
        const s = String(rawKvaOrText).trim();
        if (!s) return 0;
        if (/^\d{2,4}$/.test(s)) {
            const v = parseInt(s, 10);
            return (v >= 10 && v <= 5000) ? v : 0;
        }
        const m = s.match(/(\d{2,4})\s*kVA/i);
        if (m) {
            const v = parseInt(m[1], 10);
            return (v >= 10 && v <= 5000) ? v : 0;
        }
        return 0;
    }

    function recommendFuseForTransformerKva(rawKva) {
        const kva = parseTransformerKva(rawKva);
        if (!(kva > 0)) return null;
        let best = TR_KVA_FUSE_TABLE[0];
        let bestDiff = Math.abs(best.kva - kva);
        for (let i = 1; i < TR_KVA_FUSE_TABLE.length; i++) {
            const d = Math.abs(TR_KVA_FUSE_TABLE[i].kva - kva);
            if (d < bestDiff) {
                best = TR_KVA_FUSE_TABLE[i];
                bestDiff = d;
            }
        }
        return { ...best, requestedKva: kva };
    }

    // ------------------------------------------------------------------------
    // 3. Helper สร้างกราฟทิศทางกระแสไฟจากต้นทาง (Radial Supply Tree Builder)
    // ------------------------------------------------------------------------
    const BREAKER_TYPES = new Set(['CB', 'RC']);
    const SOURCE_TYPES = new Set(['CB', 'RC', 'GEN']);
    const SWITCHABLE_TYPES = new Set(['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DF', 'GEN']);

    function getNodeType(pin) {
        return String(pin?.scadaNode?.t || (pin?.isTTap ? 'TAP' : 'PIN')).trim().toUpperCase();
    }

    function getNodeState(pin) {
        const t = getNodeType(pin);
        if (t === 'DDE') return 'O';
        if (!SWITCHABLE_TYPES.has(t)) return 'C';
        const st = String(pin?.scadaNode?.st || 'C').trim().toUpperCase();
        return (st === 'O' || st === 'F') ? st : 'C';
    }

    function resolvePhaseHelpers() {
        if (PhaseDep) return PhaseDep;
        if (typeof globalThis !== 'undefined' && globalThis.PeaScadaPhase) return globalThis.PeaScadaPhase;
        return null;
    }

    function getNormPhaseCode(raw) {
        const pm = resolvePhaseHelpers();
        if (pm && typeof pm.normalizeConductorPhase === 'function') {
            return pm.normalizeConductorPhase(raw);
        }
        const s = String(raw || '').trim().toUpperCase();
        if (!s || s === 'ABC' || s === '3P') return 'ABC';
        if (['A', 'B', 'C', 'AB', 'BC', 'AC'].includes(s)) return s;
        return 'ABC';
    }

    function getPhaseMask(code) {
        const pm = resolvePhaseHelpers();
        if (pm && typeof pm.phaseCodeToMask === 'function') {
            return pm.phaseCodeToMask(code);
        }
        const c = getNormPhaseCode(code);
        let m = 0;
        if (c.includes('A')) m |= 4;
        if (c.includes('B')) m |= 2;
        if (c.includes('C')) m |= 1;
        return m || 7;
    }

    function maskToCode(mask) {
        const pm = resolvePhaseHelpers();
        if (pm && typeof pm.maskToPhaseCode === 'function') {
            return pm.maskToPhaseCode(mask) || 'ABC';
        }
        const m = Number(mask || 0) & 7;
        if (m === 7) return 'ABC';
        if (m === 6) return 'AB';
        if (m === 5) return 'AC';
        if (m === 4) return 'A';
        if (m === 3) return 'BC';
        if (m === 2) return 'B';
        if (m === 1) return 'C';
        return '';
    }

    function buildRadialSupplyGraph(pinsInput) {
        const pins = (Array.isArray(pinsInput) ? pinsInput : []).filter((p) => p && p.id);
        const pinMap = new Map();
        const adj = new Map();
        pins.forEach((p) => {
            pinMap.set(p.id, p);
            adj.set(p.id, []);
        });

        const uniqueEdges = [];
        const seenUndirected = new Set();

        const getPinLines = (pin) => Array.isArray(pin?.scadaLines)
            ? pin.scadaLines
            : (Array.isArray(pin?.scadaNode?.lines) ? pin.scadaNode.lines : []);

        pins.forEach((p) => {
            const grp = String(p.ownerGroup || '').trim();
            const pLines = getPinLines(p);
            if (pLines.length === 0) return;
            pLines.forEach((e, idx) => {
                if (!e || !e.to || !pinMap.has(e.to) || e.to === p.id) return;
                const dst = pinMap.get(e.to);
                const dstGrp = String(dst?.ownerGroup || '').trim();
                if (grp && dstGrp && grp !== dstGrp) return;

                const pairKey = p.id < e.to
                    ? `${p.id}__${e.to}__${String(e.fd || '').toUpperCase()}__${e.side || 0}`
                    : `${e.to}__${p.id}__${String(e.fd || '').toUpperCase()}__${e.side || 0}`;
                if (seenUndirected.has(pairKey)) return;
                seenUndirected.add(pairKey);

                const isOpenWire = Boolean(e.off || e.manualNO === true || String(e.st || '').trim().toUpperCase() === 'O');
                const edgeRef = {
                    edgeKey: `${p.id}__${idx}`,
                    fromId: p.id,
                    edgeIdx: idx,
                    toId: e.to,
                    edge: e,
                    off: isOpenWire
                };
                uniqueEdges.push(edgeRef);
                adj.get(p.id).push({ neighborId: e.to, edgeRef });
                adj.get(e.to).push({ neighborId: p.id, edgeRef });
            });
        });

        // หาต้นทางจ่ายไฟ (ให้ CB หน้าสถานีก่อน แล้วตามด้วย RC เพื่อไม่ให้ RC กลางสายแย่งเป็นต้นทางสวนทิศย้อนขึ้นหา CB)
        const roots = [];
        pins.forEach((p) => {
            const rawT = String(p?.scadaNode?.t || '').trim().toUpperCase();
            if (rawT === 'CB' && getNodeState(p) === 'C') roots.push(p.id);
        });
        pins.forEach((p) => {
            const t = getNodeType(p);
            if (BREAKER_TYPES.has(t) && getNodeState(p) === 'C' && !roots.includes(p.id)) roots.push(p.id);
        });
        if (roots.length === 0) {
            pins.forEach((p) => {
                const t = getNodeType(p);
                if (SOURCE_TYPES.has(t)) roots.push(p.id);
            });
        }

        const hopDist = new Map();
        const rootFeederByNode = new Map();
        const parentInfo = new Map(); // nodeId -> { parentId, edgeRef }
        const queue = [];

        roots.forEach((rid) => {
            const rp = pinMap.get(rid);
            hopDist.set(rid, 0);
            rootFeederByNode.set(rid, String(rp?.scadaNode?.fd || '').trim().toUpperCase());
            queue.push(rid);
        });

        // Pass 1: เดินตามเส้นทางที่มีไฟจริง (หยุดที่สวิตช์ปลด N.O. และสายที่ปลด off)
        while (queue.length > 0) {
            const u = queue.shift();
            const uPin = pinMap.get(u);
            const d = hopDist.get(u) || 0;
            if (d > 0 && getNodeState(uPin) !== 'C') continue;
            const uFd = rootFeederByNode.get(u) || String(uPin?.scadaNode?.fd || '').trim().toUpperCase();

            (adj.get(u) || []).forEach(({ neighborId, edgeRef }) => {
                if (edgeRef.off) return;
                if (!hopDist.has(neighborId)) {
                    hopDist.set(neighborId, d + 1);
                    const eFd = String(edgeRef.edge?.fd || '').trim().toUpperCase();
                    rootFeederByNode.set(neighborId, uFd || eFd);
                    parentInfo.set(neighborId, { parentId: u, edgeRef });
                    queue.push(neighborId);
                }
            });
        }

        // Pass 2: เดินทะลุเฉพาะกิ่งหลังฟิวส์ DF ที่ปลด/ขาดชั่วคราว (ไม่ข้ามจุดปลายสายชนกัน DDE, สายที่ปลด off และไม่ข้ามสวิตช์ปลดแบ่งเขต N.O. Tie Switch)
        const physQueue = Array.from(hopDist.keys());
        while (physQueue.length > 0) {
            const u = physQueue.shift();
            const uPin = pinMap.get(u);
            const uType = getNodeType(uPin);
            const uSt = getNodeState(uPin);
            if (uType === 'DDE' || (SWITCHABLE_TYPES.has(uType) && uType !== 'DF' && (uSt !== 'C' || uPin?.scadaNode?.normSt === 'O'))) continue;
            const d = hopDist.get(u) || 0;
            const uFd = rootFeederByNode.get(u) || '';
            (adj.get(u) || []).forEach(({ neighborId, edgeRef }) => {
                if (edgeRef.off) return;
                if (!hopDist.has(neighborId)) {
                    hopDist.set(neighborId, d + 1);
                    const eFd = String(edgeRef.edge?.fd || '').trim().toUpperCase();
                    rootFeederByNode.set(neighborId, uFd || eFd);
                    parentInfo.set(neighborId, { parentId: u, edgeRef });
                    physQueue.push(neighborId);
                }
            });
        }

        // Pass 3: กรณีผังย่อยยังไม่มี CB/RC เลย ให้เลือกโหนดที่มี outgoing scadaLines ต้นทางเป็น seed ชั่วคราว (ไม่ทะลุจุด DDE)
        pins.forEach((p) => {
            if (hopDist.has(p.id) || getNodeType(p) === 'DDE') return;
            const pLines = getPinLines(p);
            if (pLines.length === 0) return;
            hopDist.set(p.id, 0);
            rootFeederByNode.set(p.id, String(p.scadaNode?.fd || pLines[0]?.fd || '').trim().toUpperCase());
            const subQ = [p.id];
            while (subQ.length > 0) {
                const u = subQ.shift();
                if (u !== p.id && getNodeType(pinMap.get(u)) === 'DDE') continue;
                const d = hopDist.get(u) || 0;
                const uFd = rootFeederByNode.get(u) || '';
                (adj.get(u) || []).forEach(({ neighborId, edgeRef }) => {
                    if (edgeRef.off) return;
                    if (!hopDist.has(neighborId)) {
                        hopDist.set(neighborId, d + 1);
                        rootFeederByNode.set(neighborId, uFd || String(edgeRef.edge?.fd || '').trim().toUpperCase());
                        parentInfo.set(neighborId, { parentId: u, edgeRef });
                        subQ.push(neighborId);
                    }
                });
            }
        });

        const childrenByNode = new Map();
        pins.forEach((p) => childrenByNode.set(p.id, []));
        parentInfo.forEach((info, childId) => {
            if (childrenByNode.has(info.parentId)) {
                childrenByNode.get(info.parentId).push({ childId, edgeRef: info.edgeRef });
            }
        });

        return {
            pins,
            pinMap,
            adj,
            uniqueEdges,
            roots,
            hopDist,
            rootFeederByNode,
            parentInfo,
            childrenByNode
        };
    }

    // ------------------------------------------------------------------------
    // 4. ตัวสแกนเช็กเฟสสายแยกผิดปกติ (Phase Continuity Checker)
    // ------------------------------------------------------------------------
    function scanPhaseContinuityAnomalies(options) {
        const pins = Array.isArray(options?.pins) ? options.pins : [];
        const feederFilter = String(options?.feederFilter || 'ALL').trim().toUpperCase();
        const graph = buildRadialSupplyGraph(pins);
        const { pinMap, hopDist, rootFeederByNode, childrenByNode } = graph;

        const anomalies = [];
        const effectiveNodeMask = new Map();

        const orderedNodes = Array.from(hopDist.entries())
            .sort((a, b) => a[1] - b[1])
            .map(([id]) => id);

        orderedNodes.forEach((nodeId) => {
            if (!effectiveNodeMask.has(nodeId)) {
                const pin = pinMap.get(nodeId);
                const explicitPinPh = pin?.scadaNode?.ph ? getNormPhaseCode(pin.scadaNode.ph) : 'ABC';
                effectiveNodeMask.set(nodeId, getPhaseMask(explicitPinPh));
            }
            const uPin = pinMap.get(nodeId);
            const uAvailMask = effectiveNodeMask.get(nodeId) || 7;
            const uAvailCode = maskToCode(uAvailMask) || 'ABC';

            const children = childrenByNode.get(nodeId) || [];
            children.forEach(({ childId, edgeRef }) => {
                if (edgeRef.off) return;
                const vPin = pinMap.get(childId);
                if (!uPin || !vPin) return;

                const fd = String(edgeRef.edge?.fd || rootFeederByNode.get(nodeId) || uPin?.scadaNode?.fd || vPin?.scadaNode?.fd || '-').trim().toUpperCase();
                if (feederFilter && feederFilter !== 'ALL' && fd !== feederFilter) return;

                // ข้ามจุดปลายสายชนกัน (DDE) และจุดสวิตช์ปลดแบ่งเขต (N.O. Tie Switch) ที่ชนกันระหว่าง 2 ฟีดเดอร์
                const vType = getNodeType(vPin);
                const vState = getNodeState(vPin);
                if (vType === 'DDE' || (SWITCHABLE_TYPES.has(vType) && vType !== 'DF' && vState === 'O')) {
                    return;
                }

                const hasExplicitEdgePh = Boolean(edgeRef.edge?.ph && String(edgeRef.edge.ph).trim());
                const edgeCode = getNormPhaseCode(edgeRef.edge?.ph);
                const edgeMask = getPhaseMask(edgeCode);

                let childIncomingMask = edgeMask & uAvailMask;

                // กรณีที่ 1: ต้นทางเป็น 1 เฟส หรือ 2 เฟส (เช่น เฟส A) แต่ช่วงสายถัดไปมีเฟสที่ไม่มีอยู่จริงในต้นซอย
                if (uAvailMask !== 7 && (edgeMask & ~uAvailMask) !== 0) {
                    const overlapMask = edgeMask & uAvailMask;
                    const suggestedCode = overlapMask > 0 ? maskToCode(overlapMask) : uAvailCode;
                    const midLat = (Number(uPin.lat) + Number(vPin.lat)) / 2;
                    const midLon = (Number(uPin.lon) + Number(vPin.lon)) / 2;

                    if (overlapMask === 0) {
                        // ข้ามเฟสผิดเต็มตัว เช่น ต้นซอย เฟส A แต่ปลายซอยตั้งเป็น เฟส C!
                        anomalies.push({
                            id: `ph_jump_${edgeRef.fromId}_${edgeRef.edgeIdx}`,
                            severity: 'critical',
                            type: 'PHASE_DISCONTINUITY',
                            feeder: fd,
                            targetKind: 'edge',
                            fromId: edgeRef.fromId,
                            edgeIdx: edgeRef.edgeIdx,
                            toId: edgeRef.toId,
                            fromName: uPin.name || uPin.id,
                            toName: vPin.name || vPin.id,
                            upstreamPhase: uAvailCode,
                            downstreamPhase: edgeCode,
                            suggestedFixPhase: uAvailCode,
                            lat: Number(midLat.toFixed(6)),
                            lon: Number(midLon.toFixed(6)),
                            titleTh: `เฟสกระโดดข้ามกัน (${uAvailCode} ➔ ${edgeCode})`,
                            detailTh: `ต้นทาง "${uPin.name}" มีเฉพาะเฟส ${uAvailCode} แต่สายช่วง "${uPin.name} ➔ ${vPin.name}" ถูกตั้งเป็นเฟส ${edgeCode} ทำให้ไฟวิ่งไม่ถึงและตัดกิ่งฟอลต์คลาดเคลื่อน`
                        });
                        childIncomingMask = uAvailMask;
                    } else if (!hasExplicitEdgePh && edgeCode === 'ABC') {
                        // ลืมติดป้ายเฟสช่วงปลายซอย (ต้นซอยเป็น 1/2 เฟส แต่ท่อนต่อท้ายยังค้างค่าเริ่มต้น ABC)
                        anomalies.push({
                            id: `ph_untagged_${edgeRef.fromId}_${edgeRef.edgeIdx}`,
                            severity: 'warning',
                            type: 'UNTAGGED_LATERAL_CONTINUATION',
                            feeder: fd,
                            targetKind: 'edge',
                            fromId: edgeRef.fromId,
                            edgeIdx: edgeRef.edgeIdx,
                            toId: edgeRef.toId,
                            fromName: uPin.name || uPin.id,
                            toName: vPin.name || vPin.id,
                            upstreamPhase: uAvailCode,
                            downstreamPhase: 'ABC',
                            suggestedFixPhase: uAvailCode,
                            lat: Number(midLat.toFixed(6)),
                            lon: Number(midLon.toFixed(6)),
                            titleTh: `ลืมระบุเฟสช่วงต่อท้ายซอย (${uAvailCode} ➔ ABC)`,
                            detailTh: `ต้นซอย "${uPin.name}" เป็นสาย ${uAvailCode} แต่สายช่วงถัดไปหา "${vPin.name}" ยังไม่ได้ตั้งเฟส (ค้างเป็น 3 เฟส ABC)`
                        });
                        childIncomingMask = uAvailMask;
                    } else {
                        // ตั้งเฟสปลายน้ำเกินจำนวนเฟสที่มีมาจากต้นซอย เช่น ต้นซอย เฟส A แต่ปลายซอยตั้งเป็น AB หรือ ABC
                        anomalies.push({
                            id: `ph_expand_${edgeRef.fromId}_${edgeRef.edgeIdx}`,
                            severity: 'critical',
                            type: 'PHASE_EXPANSION',
                            feeder: fd,
                            targetKind: 'edge',
                            fromId: edgeRef.fromId,
                            edgeIdx: edgeRef.edgeIdx,
                            toId: edgeRef.toId,
                            fromName: uPin.name || uPin.id,
                            toName: vPin.name || vPin.id,
                            upstreamPhase: uAvailCode,
                            downstreamPhase: edgeCode,
                            suggestedFixPhase: suggestedCode,
                            lat: Number(midLat.toFixed(6)),
                            lon: Number(midLon.toFixed(6)),
                            titleTh: `ปลายซอยมีเฟสเกินกว่าต้นซอย (${uAvailCode} ➔ ${edgeCode})`,
                            detailTh: `ต้นซอย "${uPin.name}" จ่ายมาเฉพาะเฟส ${uAvailCode} แต่ช่วงสายไป "${vPin.name}" ระบุเป็น ${edgeCode} (เฟสที่เกินไม่มีแหล่งจ่าย)`
                        });
                        childIncomingMask = overlapMask;
                    }
                }

                // กรณีที่ 2: หมุดอุปกรณ์ปลายสายตั้งเฟสไว้ขัดแย้งกับสายไฟที่จ่ายเข้ามา (เช่น สายไฟ เฟส A แต่หม้อแปลง/DF ตั้งเป็น เฟส B)
                const hasExplicitPinPh = Boolean(vPin?.scadaNode?.ph && String(vPin.scadaNode.ph).trim());
                if (hasExplicitPinPh) {
                    const vNodeCode = getNormPhaseCode(vPin.scadaNode.ph);
                    const vNodeMask = getPhaseMask(vNodeCode);
                    const supplyMask = childIncomingMask || edgeMask;
                    const supplyCode = maskToCode(supplyMask) || edgeCode;
                    if ((vNodeMask & ~supplyMask) !== 0) {
                        const overlapNode = vNodeMask & supplyMask;
                        const fixPinPh = overlapNode > 0 ? maskToCode(overlapNode) : supplyCode;
                        anomalies.push({
                            id: `ph_node_${vPin.id}`,
                            severity: overlapNode === 0 ? 'critical' : 'warning',
                            type: 'NODE_WIRE_PHASE_MISMATCH',
                            feeder: fd,
                            targetKind: 'pin',
                            pinId: vPin.id,
                            fromId: edgeRef.fromId,
                            edgeIdx: edgeRef.edgeIdx,
                            fromName: uPin.name || uPin.id,
                            toName: vPin.name || vPin.id,
                            upstreamPhase: supplyCode,
                            downstreamPhase: vNodeCode,
                            suggestedFixPhase: fixPinPh,
                            lat: Number(Number(vPin.lat).toFixed(6)),
                            lon: Number(Number(vPin.lon).toFixed(6)),
                            titleTh: `เฟสหมุดอุปกรณ์ไม่ตรงกับสายไฟ (${supplyCode} ≠ หมุด ${vNodeCode})`,
                            detailTh: `สายที่วิ่งเข้า "${vPin.name}" เป็นเฟส ${supplyCode} แต่ตัวหมุดอุปกรณ์ถูกตั้งค่าเป็นเฟส ${vNodeCode}`
                        });
                        effectiveNodeMask.set(childId, overlapNode > 0 ? overlapNode : supplyMask);
                    } else {
                        effectiveNodeMask.set(childId, vNodeMask);
                    }
                } else {
                    effectiveNodeMask.set(childId, childIncomingMask || edgeMask);
                }
            });
        });

        const criticalCount = anomalies.filter((a) => a.severity === 'critical').length;
        const warningCount = anomalies.length - criticalCount;

        return {
            totalScannedPins: pins.length,
            totalScannedEdges: graph.uniqueEdges.length,
            criticalCount,
            warningCount,
            totalAnomalies: anomalies.length,
            isClean: anomalies.length === 0,
            anomalies
        };
    }

    // ------------------------------------------------------------------------
    // 5. บันทึกและตรวจพิกัดฟิวส์ DF / หม้อแปลง (Fuse Rating & Coordination Audit)
    // ------------------------------------------------------------------------
    const STANDARD_FUSE_AMPS_SET = new Set(STANDARD_FUSE_AMPS);

    function extractPinFuseRaw(pin) {
        const direct = String(pin?.scadaNode?.fuse || '').trim();
        if (direct) return direct;
        // สกัดจากชื่อ/โน้ตเฉพาะหมุด DF และหม้อแปลง (TR) เพื่อไม่ให้รหัสสวิตช์ เช่น ABS-12T หรือชื่อสถานที่ทั่วไปเกิดบั๊กลวง
        const eqT = getNodeType(pin);
        if (eqT !== 'DF' && eqT !== 'TR') return '';
        const txt = `${pin?.name || ''} ${pin?.note || ''}`;
        const explicitMatch = txt.match(/(?:ฟิวส์|FUSE|LINK)\s*[:=]?\s*(\d{1,3}\s*(?:PF|HH|K|T))\b(?![Vv])/i);
        if (explicitMatch) {
            return explicitMatch[1].replace(/\s+/g, '').toUpperCase();
        }
        // กรณีเขียนย่อ เช่น "(15K)" หรือ "25T" ต้องตรงกับพิกัดแอมป์ฟิวส์มาตรฐาน NEMA เท่านั้น (ตัด "22K" ที่ย่อจาก 22kV ออกอัตโนมัติ)
        const tokenRe = /(?:^|[\s([,/|-])(\d{1,3})(K|T)(?=$|[\s)\],/|-])/gi;
        let m;
        while ((m = tokenRe.exec(txt)) !== null) {
            const amps = parseInt(m[1], 10);
            if (STANDARD_FUSE_AMPS_SET.has(amps)) {
                return `${amps}${m[2].toUpperCase()}`;
            }
        }
        return '';
    }

    function extractPinTransformerKva(pin) {
        const eqT = getNodeType(pin);
        if (pin?.scadaNode?.kva) {
            const direct = parseTransformerKva(pin.scadaNode.kva);
            if (direct > 0 && (eqT === 'TR' || eqT === 'PIN')) return direct;
        }
        if (eqT !== 'TR') return 0;
        const txt = `${pin?.name || ''} ${pin?.note || ''}`;
        const m = txt.match(/(\d{2,4})\s*(?:kVA|เควีเอ)/i);
        if (!m) return 0;
        const v = parseInt(m[1], 10);
        return (v >= 10 && v <= 5000) ? v : 0;
    }

    function scanFuseCoordinationIssues(options) {
        const pins = Array.isArray(options?.pins) ? options.pins : [];
        const feederFilter = String(options?.feederFilter || 'ALL').trim().toUpperCase();
        const graph = buildRadialSupplyGraph(pins);
        const { pinMap, hopDist, rootFeederByNode, childrenByNode } = graph;

        const fuseEquipments = [];
        const issues = [];

        pins.forEach((p) => {
            const eqT = getNodeType(p);
            const rawFuse = extractPinFuseRaw(p);
            const parsedFuse = parseFuseRating(rawFuse);
            const kva = extractPinTransformerKva(p);
            if (eqT !== 'DF' && eqT !== 'TR' && !p?.scadaNode?.fuse) return;

            const fd = String(p?.scadaNode?.fd || rootFeederByNode.get(p.id) || '-').trim().toUpperCase();
            if (feederFilter && feederFilter !== 'ALL' && fd !== feederFilter) return;

            const rec = kva > 0 ? recommendFuseForTransformerKva(kva) : null;
            fuseEquipments.push({
                pinId: p.id,
                name: p.name || p.id,
                eqType: eqT,
                feeder: fd,
                state: getNodeState(p),
                phaseCode: getNormPhaseCode(p?.scadaNode?.ph),
                fuseRaw: parsedFuse ? parsedFuse.normalized : '',
                fuseAmps: parsedFuse ? parsedFuse.amps : 0,
                fuseCurve: parsedFuse ? parsedFuse.curve : '',
                kva,
                recommendedFuse: rec ? rec.recFuse : '',
                lat: Number(p.lat),
                lon: Number(p.lon)
            });

            if (eqT === 'TR' && kva > 0 && parsedFuse && rec) {
                if (parsedFuse.amps > rec.allowedMaxA) {
                    issues.push({
                        id: `fuse_tr_over_${p.id}`,
                        severity: 'warning',
                        type: 'TR_FUSE_OVERSIZED',
                        feeder: fd,
                        pinId: p.id,
                        pinName: p.name || p.id,
                        currentFuse: parsedFuse.normalized,
                        recommendedFuse: rec.recFuse,
                        kva,
                        lat: Number(p.lat),
                        lon: Number(p.lon),
                        titleTh: `ฟิวส์หม้อแปลงใหญ่เกินพิกัด (${parsedFuse.normalized} บนหม้อแปลง ${kva} kVA)`,
                        detailTh: `"${p.name}" ขนาด ${kva} kVA (กระแสพิกัด ~${rec.fullLoadA} A) ใส่ฟิวส์ ${parsedFuse.normalized} ซึ่งสูงกว่าเกณฑ์ป้องกันแนะนำ (${rec.recFuse})`
                    });
                } else if (parsedFuse.amps < rec.allowedMinA) {
                    issues.push({
                        id: `fuse_tr_under_${p.id}`,
                        severity: 'warning',
                        type: 'TR_FUSE_UNDERSIZED',
                        feeder: fd,
                        pinId: p.id,
                        pinName: p.name || p.id,
                        currentFuse: parsedFuse.normalized,
                        recommendedFuse: rec.recFuse,
                        kva,
                        lat: Number(p.lat),
                        lon: Number(p.lon),
                        titleTh: `ฟิวส์หม้อแปลงเล็กเกินไป เสี่ยงขาดตอนโหลดพีค (${parsedFuse.normalized} บน ${kva} kVA)`,
                        detailTh: `"${p.name}" ขนาด ${kva} kVA ใส่ฟิวส์ ${parsedFuse.normalized} ต่ำกว่าพิกัดแนะนำ (${rec.recFuse})`
                    });
                }
            }
        });

        // เดินต้นไม้จากต้นทางลงปลายสาย เพื่อตรวจ Coordination ระหว่าง DF ต้นซอย กับ DF ย่อย / หม้อแปลงปลายซอย
        const visited = new Set();
        const orderedRoots = Array.from(hopDist.entries())
            .filter(([, d]) => d === 0)
            .map(([id]) => id);

        function dfsFuseWalk(nodeId, upstreamDfContext) {
            if (visited.has(nodeId)) return;
            visited.add(nodeId);
            const pin = pinMap.get(nodeId);
            if (!pin) return;

            const eqT = getNodeType(pin);
            const fd = String(pin?.scadaNode?.fd || rootFeederByNode.get(nodeId) || '-').trim().toUpperCase();
            const parsed = parseFuseRating(extractPinFuseRaw(pin));
            let nextUpstreamDf = upstreamDfContext;

            if (parsed && (!feederFilter || feederFilter === 'ALL' || fd === feederFilter)) {
                if (upstreamDfContext) {
                    if (parsed.amps > upstreamDfContext.amps) {
                        // ฟิวส์ลูกใหญ่กว่าฟิวส์ต้นซอย! แนะนำพิกัดมาตรฐาน NEMA กฟภ. ที่ต่ำกว่าต้นซอยอย่างน้อย 2 เบอร์
                        const suggestedAmps = pickCoordinatedStandardFuseAmps(upstreamDfContext.amps, 2);
                        issues.push({
                            id: `fuse_coord_gt_${upstreamDfContext.pinId}_${pin.id}`,
                            severity: 'critical',
                            type: 'DOWNSTREAM_FUSE_LARGER',
                            feeder: fd,
                            upstreamPinId: upstreamDfContext.pinId,
                            upstreamPinName: upstreamDfContext.pinName,
                            upstreamFuse: upstreamDfContext.normalized,
                            pinId: pin.id,
                            pinName: pin.name || pin.id,
                            currentFuse: parsed.normalized,
                            recommendedFuse: `${suggestedAmps}${parsed.curve || 'K'}`,
                            lat: Number(pin.lat),
                            lon: Number(pin.lon),
                            titleTh: `ฟิวส์ปลายน้ำใหญ่กว่าฟิวส์ต้นซอย (${parsed.normalized} > ต้นซอย ${upstreamDfContext.normalized})`,
                            detailTh: `"${pin.name}" ใส่ฟิวส์ ${parsed.normalized} ซึ่งใหญ่กว่าฟิวส์ต้นทาง "${upstreamDfContext.pinName}" (${upstreamDfContext.normalized}) เวลาช็อตท้ายซอย ฟิวส์ปากซอยจะขาดตัดไฟดับยกซอย`
                        });
                    } else if (parsed.amps === upstreamDfContext.amps) {
                        const suggestedEqAmps = pickCoordinatedStandardFuseAmps(upstreamDfContext.amps, 2);
                        issues.push({
                            id: `fuse_coord_eq_${upstreamDfContext.pinId}_${pin.id}`,
                            severity: 'critical',
                            type: 'DOWNSTREAM_FUSE_EQUAL',
                            feeder: fd,
                            upstreamPinId: upstreamDfContext.pinId,
                            upstreamPinName: upstreamDfContext.pinName,
                            upstreamFuse: upstreamDfContext.normalized,
                            pinId: pin.id,
                            pinName: pin.name || pin.id,
                            currentFuse: parsed.normalized,
                            recommendedFuse: `${suggestedEqAmps}${parsed.curve || 'K'}`,
                            lat: Number(pin.lat),
                            lon: Number(pin.lon),
                            titleTh: `ฟิวส์ปลายน้ำเบอร์เดียวกับฟิวส์ต้นซอย (${parsed.normalized} = ${upstreamDfContext.normalized})`,
                            detailTh: `"${pin.name}" และฟิวส์ต้นซอย "${upstreamDfContext.pinName}" ใช้เบอร์ ${parsed.normalized} เท่ากัน เสี่ยงขาดพร้อมกันทั้งคู่ (Mis-coordination)`
                        });
                    } else if (parsed.amps >= upstreamDfContext.amps * 0.8 && eqT === 'DF') {
                        const suggestedTightAmps = pickCoordinatedStandardFuseAmps(upstreamDfContext.amps, 6);
                        issues.push({
                            id: `fuse_coord_tight_${upstreamDfContext.pinId}_${pin.id}`,
                            severity: 'warning',
                            type: 'FUSE_SELECTIVITY_TIGHT',
                            feeder: fd,
                            upstreamPinId: upstreamDfContext.pinId,
                            upstreamPinName: upstreamDfContext.pinName,
                            upstreamFuse: upstreamDfContext.normalized,
                            pinId: pin.id,
                            pinName: pin.name || pin.id,
                            currentFuse: parsed.normalized,
                            recommendedFuse: `${suggestedTightAmps}${parsed.curve || 'K'}`,
                            lat: Number(pin.lat),
                            lon: Number(pin.lon),
                            titleTh: `ระยะห่างพิกัดฟิวส์แคบเกินไป (${parsed.normalized} ใต้ ${upstreamDfContext.normalized})`,
                            detailTh: `ฟิวส์ย่อย "${pin.name}" (${parsed.normalized}) ใกล้เคียงฟิวส์ต้นซอย "${upstreamDfContext.pinName}" (${upstreamDfContext.normalized}) มากเกินเกณฑ์ประสานสัมพันธ์ (ควรห่างกันอย่างน้อย 2 เบอร์)`
                        });
                    }
                }

                if (eqT === 'DF') {
                    nextUpstreamDf = {
                        pinId: pin.id,
                        pinName: pin.name || pin.id,
                        amps: parsed.amps,
                        curve: parsed.curve,
                        normalized: parsed.normalized
                    };
                }
            }

            const children = childrenByNode.get(nodeId) || [];
            children.forEach(({ childId, edgeRef }) => {
                if (edgeRef?.off) return;
                const cPin = pinMap.get(childId);
                const cType = getNodeType(cPin);
                const cSt = getNodeState(cPin);
                // หยุดที่จุดปลายสายชนกัน (DDE), สวิตช์ Tie ปลด (N.O.) หรือจุดแบ่งเขต N.O. ที่สับพ่วงย้อนข้ามวงจรชั่วคราว
                if (cType === 'DDE' || (SWITCHABLE_TYPES.has(cType) && cType !== 'DF' && (cSt === 'O' || cPin?.scadaNode?.normSt === 'O'))) return;
                dfsFuseWalk(childId, nextUpstreamDf);
            });
        }

        orderedRoots.forEach((rid) => dfsFuseWalk(rid, null));

        const taggedCount = fuseEquipments.filter((f) => Boolean(f.fuseRaw)).length;
        const untaggedCount = fuseEquipments.length - taggedCount;
        const criticalCount = issues.filter((x) => x.severity === 'critical').length;

        return {
            totalDfAndTr: fuseEquipments.length,
            taggedCount,
            untaggedCount,
            criticalCount,
            warningCount: issues.length - criticalCount,
            totalIssues: issues.length,
            equipments: fuseEquipments,
            issues
        };
    }

    // ------------------------------------------------------------------------
    // 6. วิเคราะห์สถานะผังจ่ายไฟไม่ปกติ & ข้อมูลส่งมอบกะ (Abnormal Grid & Shift Handover)
    // ------------------------------------------------------------------------
    function analyzeAbnormalGridState(options) {
        const pins = Array.isArray(options?.pins) ? options.pins : [];
        const outageJobs = Array.isArray(options?.outageJobs) ? options.outageJobs : [];
        const faultJobs = Array.isArray(options?.faultJobs) ? options.faultJobs : [];
        const patrolDefects = Array.isArray(options?.patrolDefects) ? options.patrolDefects : [];
        const closedRegistry = (options?.closedRegistry && typeof options.closedRegistry === 'object') ? options.closedRegistry : {};
        const deletedRegistry = (options?.deletedRegistry && typeof options.deletedRegistry === 'object') ? options.deletedRegistry : {};

        const pinMap = new Map();
        const adj = new Map();
        pins.forEach((p) => {
            if (!p || !p.id) return;
            pinMap.set(p.id, p);
            adj.set(p.id, []);
        });
        const inferCanonicalFeederCode = (pin) => {
            const explicit = String(pin?.scadaNode?.fd || '').trim().toUpperCase();
            if (explicit) return explicit;
            const nm = String(pin?.name || '').trim().toUpperCase();
            const stdPrefix = nm.match(/\b([A-Z]{2,4}\d{1,2})(?:CB|RC|VB|VS|VSC|ABS|LB|DF|S|F|-)/);
            if (stdPrefix) return stdPrefix[1];
            const stdBare = nm.match(/\b([A-Z]{2,4}\d{1,2})\b/);
            if (stdBare) return stdBare[1];
            return '';
        };

        const getPinLines = (pin) => Array.isArray(pin?.scadaLines)
            ? pin.scadaLines
            : (Array.isArray(pin?.scadaNode?.lines) ? pin.scadaNode.lines : []);

        pins.forEach((p) => {
            const pLines = getPinLines(p);
            if (!p?.id || pLines.length === 0) return;
            pLines.forEach((l) => {
                const isOpenEdge = Boolean(l?.off || l?.manualNO === true || String(l?.st || '').trim().toUpperCase() === 'O');
                if (!l?.to || !pinMap.has(l.to) || isOpenEdge) return;
                adj.get(p.id).push({ to: l.to, fd: String(l.fd || '').trim().toUpperCase() });
                adj.get(l.to).push({ to: p.id, fd: String(l.fd || '').trim().toUpperCase() });
            });
        });

        // คัดแยกต้นทางจ่ายไฟจริง: หากมี CB หน้าสถานีที่สับอยู่และส่งไฟถึง RC กลางสายที่ไม่ได้ระบุวงจรต่างออกไป ให้ถือเป็นวงจรเดียวกัน (กันบั๊กลวง CB+RC ในสายเดียวกัน)
        const closedPrimaryCbs = pins.filter((p) => p?.id && String(p?.scadaNode?.t || '').trim().toUpperCase() === 'CB' && getNodeState(p) === 'C');
        const cbReachByNode = new Map();
        const nearestSourceFeederByNode = new Map();
        const nearestQ = [];

        const resolveSourceTag = (brk) => {
            const ownFd = inferCanonicalFeederCode(brk);
            if (ownFd) return ownFd;
            const incFd = (adj.get(brk.id) || []).map((x) => x.fd).find(Boolean);
            if (incFd) return incFd;
            return String(brk.name || brk.id).trim().toUpperCase();
        };

        closedPrimaryCbs.forEach((cb) => {
            const cbTag = resolveSourceTag(cb);
            if (!nearestSourceFeederByNode.has(cb.id)) {
                nearestSourceFeederByNode.set(cb.id, cbTag);
                nearestQ.push(cb.id);
            }
            const q = [cb.id];
            const vis = new Set([cb.id]);
            while (q.length > 0) {
                const u = q.shift();
                if (!cbReachByNode.has(u)) cbReachByNode.set(u, new Set());
                cbReachByNode.get(u).add(cbTag);
                const uPin = pinMap.get(u);
                if (u !== cb.id && getNodeState(uPin) !== 'C') continue;
                (adj.get(u) || []).forEach(({ to }) => {
                    if (vis.has(to)) return;
                    vis.add(to);
                    q.push(to);
                });
            }
        });

        // หาว่าแต่ละโหนดเชื่อมต่อถึงต้นทางวงจรใดได้บ้าง (ตัด RC กลางสายที่เป็นวงจรเดียวกับ CB ต้นทางออก)
        const closedBreakerReach = new Map(); // pinId -> Set<feederTag>
        pins.forEach((brk) => {
            if (!brk?.id) return;
            const t = getNodeType(brk);
            if (!BREAKER_TYPES.has(t) || getNodeState(brk) !== 'C') return;
            const rawType = String(brk?.scadaNode?.t || '').trim().toUpperCase();
            let brkTag = resolveSourceTag(brk);
            if (rawType !== 'CB') {
                const upstreamCbs = cbReachByNode.get(brk.id);
                const hasExplicitFd = Boolean(inferCanonicalFeederCode(brk));
                if (upstreamCbs && upstreamCbs.size === 1 && !hasExplicitFd) {
                    brkTag = Array.from(upstreamCbs)[0];
                }
            }
            if (!nearestSourceFeederByNode.has(brk.id)) {
                nearestSourceFeederByNode.set(brk.id, brkTag);
                nearestQ.push(brk.id);
            }
            const q = [brk.id];
            const vis = new Set([brk.id]);
            while (q.length > 0) {
                const u = q.shift();
                if (!closedBreakerReach.has(u)) closedBreakerReach.set(u, new Set());
                closedBreakerReach.get(u).add(brkTag);
                const uPin = pinMap.get(u);
                if (u !== brk.id && getNodeState(uPin) !== 'C') continue;
                (adj.get(u) || []).forEach(({ to }) => {
                    if (vis.has(to)) return;
                    vis.add(to);
                    q.push(to);
                });
            }
        });

        while (nearestQ.length > 0) {
            const u = nearestQ.shift();
            const uPin = pinMap.get(u);
            if (getNodeState(uPin) !== 'C') continue;
            const uTag = nearestSourceFeederByNode.get(u);
            (adj.get(u) || []).forEach(({ to, fd }) => {
                if (nearestSourceFeederByNode.has(to)) return;
                nearestSourceFeederByNode.set(to, fd || uTag);
                nearestQ.push(to);
            });
        }

        const activeLotos = [];
        const abnormalSwitches = [];
        const trippedDevices = [];
        const temporaryOpenWires = [];

        pins.forEach((p) => {
            if (!p || !p.id) return;
            const nd = p.scadaNode || {};
            const eqT = getNodeType(p);
            const curSt = getNodeState(p);
            const normSt = (nd.normSt === 'O' || nd.normSt === 'C') ? nd.normSt : '';
            const rawLoto = nd.loto;
            const lotoObj = (rawLoto && typeof rawLoto === 'object') ? rawLoto : null;
            const lotoReason = lotoObj
                ? String(lotoObj.reason || lotoObj.note || lotoObj.msg || 'ติดป้ายล็อก LOTO').trim()
                : (rawLoto === true ? 'ติดป้ายล็อก LOTO' : String(rawLoto || '').trim());

            if (lotoReason) {
                activeLotos.push({
                    pinId: p.id,
                    name: p.name || p.id,
                    eqType: eqT,
                    feeder: nd.fd || '-',
                    state: curSt,
                    reason: lotoReason,
                    lotoBy: String(nd.lotoBy || lotoObj?.by || lotoObj?.user || '-').trim() || '-',
                    lotoAt: String(nd.lotoAt || lotoObj?.at || lotoObj?.time || '-').trim() || '-',
                    lat: Number(p.lat),
                    lon: Number(p.lon)
                });
            }

            if (SWITCHABLE_TYPES.has(eqT)) {
                const reachFeeders = closedBreakerReach.get(p.id);
                const neighbors = adj.get(p.id) || [];
                const incidentFeeders = new Set(
                    neighbors
                        .map((x) => x.fd || inferCanonicalFeederCode(pinMap.get(x.to)) || nearestSourceFeederByNode.get(x.to) || '')
                        .filter(Boolean)
                );
                if (nd.fd) incidentFeeders.add(String(nd.fd).trim().toUpperCase());

                const looksLikeTieByName = /\bTIE\b|พ่วง|ชนวงจร|แบ่งเขต|N\.?O\.?/i.test(`${p.name || ''} ${p.note || ''} ${nd.lk || ''}`);
                // เตือนสวิตช์ชน 2 วงจรเฉพาะจุดสวิตช์แบ่งเขตจริง (ไม่ฟ้อง DF และไม่เหมาสวิตช์กลางสายทุกตัวในฟีดเดอร์เป็นบั๊กลวง)
                const isBoundaryBetweenFeeders = incidentFeeders.size >= 2;
                const isBridgingTwoSources = Boolean(
                    curSt === 'C' &&
                    !BREAKER_TYPES.has(eqT) &&
                    eqT !== 'DF' &&
                    (
                        (reachFeeders && reachFeeders.size >= 2 && (isBoundaryBetweenFeeders || looksLikeTieByName)) ||
                        (incidentFeeders.size >= 2 && looksLikeTieByName)
                    )
                );

                if (curSt === 'F') {
                    trippedDevices.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        eqType: eqT,
                        feeder: nd.fd || '-',
                        swBy: nd.swBy || '-',
                        swAt: nd.swAt || '-',
                        lat: Number(p.lat),
                        lon: Number(p.lon)
                    });
                }

                if (normSt === 'O' && curSt === 'C') {
                    // จุดแบ่งเขตปกติปลด (Normal-Open) แต่ตอนนี้สับจ่ายพ่วงค้างอยู่!
                    abnormalSwitches.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        eqType: eqT,
                        feeder: nd.fd || Array.from(incidentFeeders).join(' ↔ ') || '-',
                        kind: 'NORMAL_OPEN_CLOSED',
                        normalState: 'O',
                        currentState: 'C',
                        swBy: nd.swBy || '-',
                        swAt: nd.swAt || '-',
                        hasLoto: Boolean(lotoReason),
                        lat: Number(p.lat),
                        lon: Number(p.lon),
                        badgeTh: 'สวิตช์พ่วง N.O. สับค้างอยู่',
                        detailTh: `ตามผังปกติต้อง "ปลด (N.O.)" แต่ปัจจุบันสับจ่ายไฟชั่วคราวค้างไว้ กรุณาตรวจคืนสภาพวงจรปกติ`
                    });
                } else if (normSt !== 'O' && isBridgingTwoSources) {
                    const pairStr = incidentFeeders.size >= 2
                        ? Array.from(incidentFeeders).join(' ↔ ')
                        : Array.from(reachFeeders || []).join(' ↔ ');
                    abnormalSwitches.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        eqType: eqT,
                        feeder: pairStr || nd.fd || '-',
                        kind: 'TIE_PARALLEL_CLOSED',
                        normalState: 'O',
                        currentState: 'C',
                        swBy: nd.swBy || '-',
                        swAt: nd.swAt || '-',
                        hasLoto: Boolean(lotoReason),
                        lat: Number(p.lat),
                        lon: Number(p.lon),
                        badgeTh: 'สวิตช์ชน 2 วงจรสับขนานค้าง',
                        detailTh: `ตรวจพบการสับเชื่อมระหว่างวงจร (${pairStr || 'Tie Switch'}) ค้างอยู่ในผัง`
                    });
                } else if (normSt === 'C' && (curSt === 'O' || curSt === 'F')) {
                    abnormalSwitches.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        eqType: eqT,
                        feeder: nd.fd || '-',
                        kind: curSt === 'F' ? 'NORMAL_CLOSED_TRIPPED' : 'NORMAL_CLOSED_OPEN',
                        normalState: 'C',
                        currentState: curSt,
                        swBy: nd.swBy || '-',
                        swAt: nd.swAt || '-',
                        hasLoto: Boolean(lotoReason),
                        lat: Number(p.lat),
                        lon: Number(p.lon),
                        badgeTh: curSt === 'F' ? 'อุปกรณ์ทริป/ฟิวส์ขาดค้าง' : 'สวิตช์ปกติสับ (N.C.) ถูกปลดค้าง',
                        detailTh: `ตามผังปกติต้อง "สับจ่ายไฟ (N.C.)" แต่ปัจจุบันอยู่ในสถานะ ${curSt === 'F' ? 'ทริป/ฟิวส์ขาด' : 'ปลดสวิตช์'}`
                    });
                }
            }

            const pLines = getPinLines(p);
            if (pLines.length > 0) {
                pLines.forEach((l, eIdx) => {
                    if (l && (l.off || l.manualNO === true || String(l.st || '').trim().toUpperCase() === 'O') && pinMap.has(l.to)) {
                        const dst = pinMap.get(l.to);
                        temporaryOpenWires.push({
                            fromId: p.id,
                            edgeIdx: eIdx,
                            fromName: p.name || p.id,
                            toName: dst?.name || l.to,
                            feeder: l.fd || '-',
                            lat: Number(p.lat),
                            lon: Number(p.lon)
                        });
                    }
                });
            }
        });

        // สรุปใบงานไฟดับและฟอลต์ที่ยังไม่ปิดงาน
        const pendingJobs = [];
        const inspectJob = (j, jobKind) => {
            if (!j) return;
            const rk = j.timestamp || j.dateTimeSaved || j.id || '';
            if (rk && deletedRegistry[rk]) return;
            const closedRep = j.techReport || (rk ? closedRegistry[rk] : null);
            const rawSt = String(j.status || '').trim().toLowerCase();
            const isClosed = Boolean(
                (closedRep && (closedRep.closedAt || closedRep.fixDetail || closedRep.realCause))
                || rawSt === 'closed'
                || rawSt === 'done'
                || rawSt === 'เสร็จสิ้น'
                || j.isClosed === true
            );
            if (isClosed) return;
            pendingJobs.push({
                key: rk || `job_${pendingJobs.length + 1}`,
                kind: jobKind,
                title: j.circuit
                    ? `${j.circuit} (${j.cause || j.issueType || 'เหตุฟอลต์'})`
                    : (j.place || j.location || j.reporter || j.issueType || 'ใบงานแจ้งไฟขัดข้อง'),
                assignee: j.assignedTech || j.techName || '-',
                timestamp: rk || '-',
                statusTh: j.travelStartedAt ? 'กำลังเดินทาง/หน้างาน' : 'รอดำเนินการ'
            });
        };
        faultJobs.forEach((j) => inspectJob(j, 'fault'));
        outageJobs.forEach((j) => inspectJob(j, 'outage'));

        const openUrgentPatrols = patrolDefects.filter((d) => d && !d.deleted && !d._deleted && d.status !== 'scheduled' && d.status !== 'resolved' && d.urgency === 'critical');

        const totalAttentionItems = activeLotos.length + abnormalSwitches.length + trippedDevices.length + temporaryOpenWires.length + pendingJobs.length;

        return {
            isNormalGrid: activeLotos.length === 0 && abnormalSwitches.length === 0 && trippedDevices.length === 0 && temporaryOpenWires.length === 0,
            totalAttentionItems,
            activeLotos,
            abnormalSwitches,
            trippedDevices,
            temporaryOpenWires,
            pendingJobs,
            openUrgentPatrols
        };
    }

    // ------------------------------------------------------------------------
    // 7. โหมดปักหมุดจุดเสี่ยงลาดตระเวนสาย ➔ รวบหลายหมุดสร้างแผน PM อัตโนมัติ
    // ------------------------------------------------------------------------
    const PATROL_DEFECT_TYPES = {
        tree: { code: 'tree', labelTh: 'กิ่งไม้/ต้นไม้ใกล้สาย 22kV', pmCategory: 'tree' },
        thermo: { code: 'thermo', labelTh: 'จุดร้อนผิดปกติ (กล้องความร้อน)', pmCategory: 'thermo' },
        insulator: { code: 'insulator', labelTh: 'ลูกถ้วยบิ่น/แตก/รอยแฟลช', pmCategory: 'hotline' },
        bird_nest: { code: 'bird_nest', labelTh: 'รังนก/สัตว์/เถาวัลย์พาดเสา', pmCategory: 'patrol' },
        conductor: { code: 'conductor', labelTh: 'สายหย่อน/แคลมป์หลวม/จุดต่อชำรุด', pmCategory: 'hotline' },
        arrester_df: { code: 'arrester_df', labelTh: 'ล่อฟ้า/ดร็อปเอาต์ฟิวส์/กราวด์ชำรุด', pmCategory: 'scada' }
    };

    const PATROL_URGENCY_META = {
        critical: { code: 'critical', rank: 3, labelTh: 'ด่วนมาก (เสี่ยงฟอลต์ทันที)', notifyDays: 1, pinColor: 'red' },
        medium: { code: 'medium', rank: 2, labelTh: 'ปานกลาง (เก็บในรอบแผน PM)', notifyDays: 3, pinColor: 'orange' },
        watch: { code: 'watch', rank: 1, labelTh: 'เฝ้าระวังตามรอบตรวจ', notifyDays: 7, pinColor: 'yellow' }
    };

    function aggregatePatrolDefectsToPmDraft(defectsInput, options = {}) {
        const list = (Array.isArray(defectsInput) ? defectsInput : []).filter((d) => d && !d.deleted && !d._deleted);
        if (list.length === 0) return null;

        const sorted = [...list].sort((a, b) => {
            const ra = PATROL_URGENCY_META[a.urgency]?.rank || 1;
            const rb = PATROL_URGENCY_META[b.urgency]?.rank || 1;
            return rb - ra;
        });

        let sumLat = 0, sumLon = 0, coordCount = 0;
        const catCounts = {};
        const feeders = new Set();
        const equipCodes = [];
        const photoIds = [];
        let topUrgency = 'watch';

        sorted.forEach((d) => {
            const la = Number(d.lat), lo = Number(d.lon);
            if (isFinite(la) && isFinite(lo) && (Math.abs(la) > 0.01 || Math.abs(lo) > 0.01)) {
                sumLat += la;
                sumLon += lo;
                coordCount++;
            }
            const tMeta = PATROL_DEFECT_TYPES[d.defectType] || PATROL_DEFECT_TYPES.bird_nest;
            catCounts[tMeta.pmCategory] = (catCounts[tMeta.pmCategory] || 0) + 1;
            if (d.feeder && String(d.feeder).trim()) feeders.add(String(d.feeder).trim().toUpperCase());
            if (d.poleOrEquip && String(d.poleOrEquip).trim()) equipCodes.push(String(d.poleOrEquip).trim());
            if ((PATROL_URGENCY_META[d.urgency]?.rank || 1) > (PATROL_URGENCY_META[topUrgency]?.rank || 1)) {
                topUrgency = d.urgency;
            }
            if (Array.isArray(d.photoIds)) {
                d.photoIds.forEach((pid) => {
                    if (pid && !photoIds.includes(pid) && photoIds.length < 4) photoIds.push(pid);
                });
            }
        });

        let dominantPmCategory = 'patrol';
        let bestCatScore = -1;
        Object.entries(catCounts).forEach(([cat, cnt]) => {
            if (cnt > bestCatScore) {
                dominantPmCategory = cat;
                bestCatScore = cnt;
            }
        });

        const feederStr = Array.from(feeders).slice(0, 3).join(', ');
        const mainTypeLabels = Array.from(new Set(sorted.map((d) => (PATROL_DEFECT_TYPES[d.defectType]?.labelTh || 'จุดเสี่ยงในแนวสาย').split(' ')[0]))).slice(0, 2).join('+');
        const defaultTitle = options.customTitle && String(options.customTitle).trim()
            ? String(options.customTitle).trim()
            : `แผน PM แก้ไขจุดเสี่ยงลาดตระเวน (${list.length} จุด${feederStr ? ` • ${feederStr}` : ''} • ${mainTypeLabels})`;

        const bulletLines = sorted.map((d, idx) => {
            const tMeta = PATROL_DEFECT_TYPES[d.defectType] || PATROL_DEFECT_TYPES.bird_nest;
            const uMeta = PATROL_URGENCY_META[d.urgency] || PATROL_URGENCY_META.medium;
            const tempPart = d.tempC && Number(d.tempC) > 0 ? ` [อุณหภูมิ ${Number(d.tempC)}°C]` : '';
            const polePart = d.poleOrEquip ? ` (${d.poleOrEquip})` : '';
            const coordPart = (isFinite(Number(d.lat)) && isFinite(Number(d.lon)))
                ? ` GPS ${Number(d.lat).toFixed(5)},${Number(d.lon).toFixed(5)}`
                : '';
            const notePart = d.note ? ` — ${String(d.note).trim()}` : '';
            return `${idx + 1}. [${uMeta.labelTh.split(' ')[0]}] ${tMeta.labelTh}${polePart}${tempPart}${notePart}${coordPart}`;
        });

        const centroidLat = coordCount > 0 ? Number((sumLat / coordCount).toFixed(6)) : null;
        const centroidLon = coordCount > 0 ? Number((sumLon / coordCount).toFixed(6)) : null;
        const urgMeta = PATROL_URGENCY_META[topUrgency] || PATROL_URGENCY_META.medium;

        return {
            title: defaultTitle,
            category: dominantPmCategory,
            pinColor: urgMeta.pinColor,
            date: String(options.date || '').trim(),
            timeSlot: String(options.timeSlot || '09:00 - 12:00 น.').trim(),
            switchingStatus: options.requiresOutage !== false ? 'need_off' : 'hotline',
            notifyDaysBefore: urgMeta.notifyDays,
            feeder: feederStr,
            equipCode: Array.from(new Set(equipCodes)).slice(0, 5).join(', '),
            linkedPinId: sorted.find((d) => d.linkedPinId)?.linkedPinId || '',
            lat: centroidLat,
            lon: centroidLon,
            gpsLink: (centroidLat !== null && centroidLon !== null) ? `https://maps.google.com/?q=${centroidLat},${centroidLon}` : '',
            photoIds,
            sourceDefectIds: sorted.map((d) => d.id),
            note: `รวบจากหมุดลาดตระเวนสาย ${sorted.length} จุด:\n${bulletLines.join('\n')}`
        };
    }

    // ------------------------------------------------------------------------
    // 7. คำนวณพิกัดฟิวส์เมนไลน์ 22kV จากรายการหม้อแปลง & ปรับขนาดฟิวส์ประจำจุดอัตโนมัติเมื่อมีหม้อแปลงเพิ่ม
    // ------------------------------------------------------------------------
    function calculateMainlineFuse22kV(txItems, multiplierOpt = 1.5, curveOpt = 'K') {
        const list = Array.isArray(txItems) ? txItems : [];
        let mult = Number(multiplierOpt);
        if (!Number.isFinite(mult) || mult < 1) mult = 1.5;
        mult = Math.round(mult * 100) / 100;
        const curveRaw = String(curveOpt || 'K').trim().toUpperCase();
        const curve = ['K', 'T', 'PF', 'HH', 'E'].includes(curveRaw) ? curveRaw : 'K';

        let kva1Phase = 0;
        let kva3Phase = 0;
        let totalUnits = 0;
        const normalizedItems = [];

        list.forEach((it) => {
            if (!it) return;
            const kva = parseTransformerKva(it.kva);
            if (!(kva > 0)) return;
            const qty = Math.max(1, Math.min(200, parseInt(it.qty, 10) || 1));
            const is1Ph = Number(it.phase) === 1 || (kva <= 30 && Number(it.phase) !== 3);
            if (is1Ph) kva1Phase += kva * qty;
            else kva3Phase += kva * qty;
            totalUnits += qty;
            normalizedItems.push({
                kva,
                qty,
                phase: is1Ph ? 1 : 3,
                source: it.source || 'manual',
                pinId: it.pinId || '',
                name: it.name || ''
            });
        });

        const totalKva = kva1Phase + kva3Phase;
        if (!(totalKva > 0)) {
            return {
                totalKva: 0,
                kva1Phase: 0,
                kva3Phase: 0,
                totalUnits: 0,
                fullLoadAmps: 0,
                inrushAmps: 0,
                multiplier: mult,
                fuseAmps: 0,
                fuseCode: '',
                curve,
                exceededMax: false,
                items: []
            };
        }

        const cur1 = kva1Phase / 22;
        const cur3 = kva3Phase / (1.7320508 * 22);
        const fullLoadAmps = cur1 + cur3;
        const inrushAmps = fullLoadAmps * mult;
        const matchedFuse = MAINLINE_TYPE_K_FUSE_AMPS.find((f) => f >= inrushAmps - 1e-9);
        const exceededMax = !matchedFuse;
        const fuseAmps = matchedFuse || MAINLINE_TYPE_K_FUSE_AMPS[MAINLINE_TYPE_K_FUSE_AMPS.length - 1];

        return {
            totalKva,
            kva1Phase,
            kva3Phase,
            totalUnits,
            fullLoadAmps: Math.round(fullLoadAmps * 100) / 100,
            inrushAmps: Math.round(inrushAmps * 100) / 100,
            multiplier: mult,
            fuseAmps,
            fuseCode: `${fuseAmps}${curve}`,
            curve,
            exceededMax,
            items: normalizedItems
        };
    }

    function collectDownstreamTransformersForPin(pins, targetPinId) {
        const allPins = Array.isArray(pins) ? pins : [];
        const cleanId = String(targetPinId || '').trim();
        if (!cleanId || allPins.length === 0) return [];
        const graph = buildRadialSupplyGraph(allPins);
        const { pinMap, childrenByNode } = graph;
        const startPin = pinMap.get(cleanId);
        if (!startPin) return [];

        const found = [];
        const seen = new Set();
        const queue = [cleanId];

        while (queue.length > 0) {
            const currId = queue.shift();
            if (seen.has(currId)) continue;
            seen.add(currId);
            const p = pinMap.get(currId);
            if (!p) continue;
            const eqT = getNodeType(p);
            const st = getNodeState(p);
            if (currId !== cleanId && (eqT === 'DDE' || (SWITCHABLE_TYPES.has(eqT) && st === 'O'))) continue;

            if (eqT === 'TR' || (currId === cleanId && p?.scadaNode?.kva)) {
                const kva = extractPinTransformerKva(p);
                if (kva > 0) {
                    const phCode = getNormPhaseCode(p?.scadaNode?.ph);
                    const is1Ph = phCode.length === 1 || kva <= 30;
                    found.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        kva,
                        qty: 1,
                        phase: is1Ph ? 1 : 3,
                        source: 'topology'
                    });
                }
            }

            const kids = childrenByNode.get(currId) || [];
            for (let i = 0; i < kids.length; i++) {
                const childId = kids[i]?.childId || kids[i]?.toId;
                if (childId && !seen.has(childId)) queue.push(childId);
            }
        }
        return found;
    }

    function computeEffectivePinMainlineFuse(pins, targetPinId, overrideExtraItems = null, overrideMultiplier = null) {
        const allPins = Array.isArray(pins) ? pins : [];
        const pin = allPins.find((p) => p && String(p.id) === String(targetPinId || '').trim());
        const nd = pin?.scadaNode || {};
        const downstreamTrPins = collectDownstreamTransformersForPin(allPins, targetPinId);
        const savedManual = Array.isArray(overrideExtraItems)
            ? overrideExtraItems
            : (Array.isArray(nd.txCalcItems) ? nd.txCalcItems : []);
        const mult = overrideMultiplier != null
            ? Number(overrideMultiplier)
            : (Number(nd.txCalcMult) >= 1 ? Number(nd.txCalcMult) : 1.5);
        const existingParsed = parseFuseRating(nd.fuse || '');
        const curve = existingParsed?.curve || 'K';

        const combined = [
            ...downstreamTrPins,
            ...savedManual.filter((m) => m && parseTransformerKva(m.kva) > 0).map((m) => ({
                kva: parseTransformerKva(m.kva),
                qty: Math.max(1, parseInt(m.qty, 10) || 1),
                phase: Number(m.phase) === 1 ? 1 : (parseTransformerKva(m.kva) <= 30 ? 1 : 3),
                source: 'manual',
                name: m.name || ''
            }))
        ];

        const calc = calculateMainlineFuse22kV(combined, mult, curve);
        return {
            pinId: pin?.id || String(targetPinId || ''),
            downstreamTrPins,
            manualItems: savedManual,
            combinedItems: combined,
            calc
        };
    }

    function syncAutoMainlineFusesForPins(pins) {
        const allPins = Array.isArray(pins) ? pins : [];
        const updates = [];
        if (allPins.length === 0) return { changedCount: 0, updatedPinIds: [], updates };

        allPins.forEach((p) => {
            if (!p || !p.scadaNode) return;
            const nd = p.scadaNode;
            const eqT = getNodeType(p);
            // ปรับขนาดฟิวส์อัตโนมัติเมื่อโหนดเปิดโหมด autoMainlineFuse หรือเป็น DF ที่มีหม้อแปลงลูกข่ายในผังและไม่ได้ล็อกค่ามือ (autoMainlineFuse !== false)
            const hasManualTxCalc = Array.isArray(nd.txCalcItems) && nd.txCalcItems.length > 0;
            const wasAutoManaged = nd.autoMainlineFuse === true || (nd.autoMainlineFuse !== false && Boolean(nd.autoFuseSummary));
            const eligibleForAuto = wasAutoManaged ||
                (nd.autoMainlineFuse !== false && (hasManualTxCalc || eqT === 'DF'));
            if (!eligibleForAuto) return;

            const eff = computeEffectivePinMainlineFuse(allPins, p.id);
            if (!(eff.calc.totalKva > 0) || !eff.calc.fuseCode) {
                if (nd.autoFuseSummary) {
                    const prevSummary = nd.autoFuseSummary;
                    delete nd.autoFuseSummary;
                    updates.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        prevFuse: nd.fuse || '',
                        nextFuse: nd.fuse || '',
                        prevSummary,
                        totalKva: 0,
                        totalUnits: 0
                    });
                }
                return;
            }

            const curParsed = parseFuseRating(nd.fuse || '');
            const nextSummary = `${eff.calc.totalUnits} ลูก (${eff.calc.totalKva} kVA)`;
            const shouldApply = wasAutoManaged
                ? (nd.fuse !== eff.calc.fuseCode)
                : (!curParsed || eff.calc.fuseAmps > curParsed.amps);

            if (shouldApply && nd.fuse !== eff.calc.fuseCode) {
                const prevFuse = nd.fuse || '';
                nd.fuse = eff.calc.fuseCode;
                nd.autoFuseSummary = nextSummary;
                updates.push({
                    pinId: p.id,
                    name: p.name || p.id,
                    prevFuse,
                    nextFuse: eff.calc.fuseCode,
                    totalKva: eff.calc.totalKva,
                    totalUnits: eff.calc.totalUnits
                });
            } else if (eff.calc.totalUnits > 0 && nd.autoFuseSummary !== nextSummary && (wasAutoManaged || Boolean(nd.fuse))) {
                const prevSummary = nd.autoFuseSummary || '';
                nd.autoFuseSummary = nextSummary;
                if (prevSummary) {
                    updates.push({
                        pinId: p.id,
                        name: p.name || p.id,
                        prevFuse: nd.fuse || '',
                        nextFuse: nd.fuse || '',
                        totalKva: eff.calc.totalKva,
                        totalUnits: eff.calc.totalUnits
                    });
                }
            }
        });

        return {
            changedCount: updates.length,
            updatedPinIds: updates.map((u) => String(u.pinId)),
            updates
        };
    }

    return {
        PEA_CONDUCTOR_CATALOG,
        ORDERED_CONDUCTOR_CODES,
        FUSE_LINK_PRESETS,
        MAINLINE_TYPE_K_FUSE_AMPS,
        TR_KVA_FUSE_TABLE,
        PATROL_DEFECT_TYPES,
        PATROL_URGENCY_META,
        normalizeConductorCode,
        resolveEdgeConductorCode,
        getConductorProfile,
        formatConductorShortBadge,
        parseFuseRating,
        parseTransformerKva,
        recommendFuseForTransformerKva,
        calculateMainlineFuse22kV,
        collectDownstreamTransformersForPin,
        computeEffectivePinMainlineFuse,
        syncAutoMainlineFusesForPins,
        extractPinFuseRaw,
        extractPinTransformerKva,
        buildRadialSupplyGraph,
        scanPhaseContinuityAnomalies,
        scanFuseCoordinationIssues,
        analyzeAbnormalGridState,
        aggregatePatrolDefectsToPmDraft
    };
});
