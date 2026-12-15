// ============================================================================
// 🛡️⚡ PEA SMART GRID — DG/SOLAR BACKFEED & CRITICAL LIFE-SUPPORT GUARD
// (scada-safety-guard.js)
// 1) ป้ายเตือนจุดขนานไฟ Solar Rooftop / VSPP / DG ระวังไฟย้อนกลับ (Backfeed Warning)
// 2) ฐานข้อมูลผู้ใช้ไฟวิกฤต / ผู้ป่วยใช้เครื่องช่วยหายใจผูกหม้อแปลงและฟีดเดอร์ (Critical & Life-Support Alert)
// เชื่อมโยงครบวงจร: ผัง SCADA (สับ-ปลดจริง, โหมดซ้อม, LOTO) + ฟอร์มแจ้งเหตุ Tab 1 + แผนดับไฟ PM
// รองรับโหมดออฟไลน์ IndexedDB + ซิงค์ข้ามแท็บ BroadcastChannel + ซิงค์คลาวด์ GAS อัตโนมัติ
// ============================================================================
(function () {
    'use strict';

    const STORAGE_KEY_SAFETY_RECORDS = 'elec_grid_safety_registry_v1';
    const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
    const CLOUD_SHARD_PREFIX = '__GRID_SAFETY_V1__';
    const BROADCAST_CHANNEL_NAME = 'pea_grid_safety_sync_v1';

    const VIP_CATEGORY_META = {
        ventilator: {
            key: 'ventilator',
            label: 'ผู้ป่วยติดเตียง / เครื่องช่วยหายใจ',
            shortLabel: 'ผู้ป่วยเครื่องช่วยหายใจ',
            priority: 1,
            markerCode: 'MED',
            accentHex: '#dc2626'
        },
        hospital: {
            key: 'hospital',
            label: 'โรงพยาบาล / รพ.สต. / ศูนย์ฟอกไต',
            shortLabel: 'โรงพยาบาล/สถานพยาบาล',
            priority: 2,
            markerCode: 'HOSP',
            accentHex: '#e11d48'
        },
        waterworks: {
            key: 'waterworks',
            label: 'สถานีสูบน้ำประปา / ระบบสาธารณูปโภค',
            shortLabel: 'สถานีสูบน้ำประปา',
            priority: 3,
            markerCode: 'WTR',
            accentHex: '#0284c7'
        },
        key_account: {
            key: 'key_account',
            label: 'ลูกค้ารายใหญ่ / โรงงานสำคัญ (Key Account)',
            shortLabel: 'ลูกค้ารายใหญ่',
            priority: 4,
            markerCode: 'VIP',
            accentHex: '#7c3aed'
        }
    };

    const SOLAR_CATEGORY_META = {
        solar_rooftop: {
            key: 'solar_rooftop',
            label: 'บ้าน/อาคารติดตั้ง Solar Rooftop ขนานระบบ',
            shortLabel: 'Solar Rooftop',
            markerCode: 'PV',
            accentHex: '#d97706'
        },
        solar_factory: {
            key: 'solar_factory',
            label: 'โรงงาน Solar / VSPP ขนานระบบจำหน่าย',
            shortLabel: 'โรงงาน Solar/VSPP',
            markerCode: 'VSPP',
            accentHex: '#ea580c'
        },
        dg_gen: {
            key: 'dg_gen',
            label: 'เครื่องกำเนิดไฟฟ้าขนานระบบ (DG / SPP / Biogas)',
            shortLabel: 'เครื่องกำเนิดไฟ DG',
            markerCode: 'DG',
            accentHex: '#b45309'
        }
    };

    // ========================================================================
    // 1. PURE LOGIC & TOPOLOGY IMPACT ENGINE (Testable in Node without DOM)
    // ========================================================================
    function escapeHtmlSafe(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeFeederKey(raw) {
        let s = String(raw || '').trim().toUpperCase();
        if (!s) return '';
        s = s.replace(/^(?:วงจร|ฟีดเดอร์|FEEDER|FD\.?|CIRCUIT)\s*/i, '');
        s = s.replace(/\s+/g, '');
        // Normalize trailing zero-padded numbers like F01 -> F1, BNG06 -> BNG6
        s = s.replace(/^([A-Zก-๙_-]+?)0+(\d+)$/, '$1$2');
        return s;
    }

    function extractFeederTokens(raw) {
        const text = String(raw || '').toUpperCase();
        if (!text.trim()) return [];
        const tokens = new Set();
        const whole = normalizeFeederKey(text);
        if (whole && whole.length <= 24 && !/[(),]/.test(whole)) {
            tokens.add(whole);
        }
        // Split on common delimiters (spaces, commas, slashes, parens)
        const parts = text.split(/[\s,/|;()[\]]+/).filter(Boolean);
        for (const p of parts) {
            const clean = normalizeFeederKey(p);
            if (!clean) continue;
            if (/^(?:22KV|115KV|33KV|ระบบ22KV|ระบบ115KV|TR|TL|CB|RC|LB|ABS|DF|VS|PIN)$/i.test(clean)) continue;
            tokens.add(clean);
            // Also extract F-number suffix if written like BNG-F4 or SUB_F4
            const subMatch = clean.match(/^([A-Z]{2,6})[-_](F\d{1,3}|[A-Z]{2,5}\d{1,3})$/);
            if (subMatch) {
                tokens.add(normalizeFeederKey(subMatch[2]));
                tokens.add(normalizeFeederKey(subMatch[1] + subMatch[2]));
            }
        }
        return Array.from(tokens);
    }

    function doesFeederMatch(feederA, feederB) {
        const listA = Array.isArray(feederA) ? feederA.flatMap(extractFeederTokens) : extractFeederTokens(feederA);
        const listB = Array.isArray(feederB) ? feederB.flatMap(extractFeederTokens) : extractFeederTokens(feederB);
        if (!listA.length || !listB.length) return false;
        const setB = new Set(listB);
        for (const a of listA) {
            if (setB.has(a)) return true;
        }
        return false;
    }

    function haversineMetersPure(lat1, lon1, lat2, lon2) {
        const a1 = Number(lat1), o1 = Number(lon1), a2 = Number(lat2), o2 = Number(lon2);
        if (![a1, o1, a2, o2].every(Number.isFinite)) return Infinity;
        const R = 6371000;
        const toRad = (d) => (d * Math.PI) / 180;
        const dLat = toRad(a2 - a1);
        const dLon = toRad(o2 - o1);
        const h =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    }

    function isPointInPolygonPure(lat, lon, ring) {
        if (!Array.isArray(ring) || ring.length < 3) return false;
        const y = Number(lat), x = Number(lon);
        if (!Number.isFinite(y) || !Number.isFinite(x)) return false;
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const yi = Number(Array.isArray(ring[i]) ? ring[i][0] : ring[i]?.lat);
            const xi = Number(Array.isArray(ring[i]) ? ring[i][1] : ring[i]?.lon ?? ring[i]?.lng);
            const yj = Number(Array.isArray(ring[j]) ? ring[j][0] : ring[j]?.lat);
            const xj = Number(Array.isArray(ring[j]) ? ring[j][1] : ring[j]?.lon ?? ring[j]?.lng);
            if (![yi, xi, yj, xj].every(Number.isFinite)) continue;
            const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    function isPointInsideOutageZone(lat, lon, zone) {
        const y = Number(lat), x = Number(lon);
        if (!Number.isFinite(y) || !Number.isFinite(x) || !zone || typeof zone !== 'object') return false;
        if (zone.t === 'c' && Array.isArray(zone.c) && zone.c.length >= 2) {
            const radiusM = Number(zone.r) > 0 ? Number(zone.r) : 500;
            return haversineMetersPure(y, x, zone.c[0], zone.c[1]) <= radiusM;
        }
        if (zone.t === 'p' && Array.isArray(zone.p) && zone.p.length >= 3) {
            return isPointInPolygonPure(y, x, zone.p);
        }
        return false;
    }

    function sanitizePhoneDigits(rawPhone) {
        const s = String(rawPhone || '').trim();
        if (!s) return '';
        const digits = s.replace(/[^\d+]/g, '');
        return digits;
    }

    function toAsciiDigitsAndSymbols(rawStr) {
        return String(rawStr ?? '')
            .replace(/[๐-๙]/g, (ch) => String(ch.charCodeAt(0) - 0x0e50))
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/，/g, ',')
            .replace(/：/g, ':')
            .replace(/；/g, ';');
    }

    function safeMultiDecodeUrlText(rawStr) {
        let s = toAsciiDigitsAndSymbols(rawStr).trim();
        for (let pass = 0; pass < 2; pass++) {
            if (!/%[0-9A-Fa-f]{2}/.test(s)) break;
            try {
                const dec = decodeURIComponent(s);
                if (dec === s) break;
                s = dec;
            } catch (e) {
                s = s
                    .replace(/%25/gi, '%')
                    .replace(/%2C/gi, ',')
                    .replace(/%20/g, ' ')
                    .replace(/%2B/gi, '+')
                    .replace(/%3A/gi, ':')
                    .replace(/%2F/gi, '/')
                    .replace(/%3F/gi, '?')
                    .replace(/%3D/gi, '=')
                    .replace(/%26/gi, '&');
            }
        }
        return toAsciiDigitsAndSymbols(s).trim();
    }

    function normalizeSafetyLatLonPair(rawLat, rawLon, allowAutoSwap = true) {
        let la = Number(rawLat);
        let lo = Number(rawLon);
        if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
        if (la === 0 && lo === 0) return null;

        if (allowAutoSwap) {
            if (Math.abs(la) > 90 && Math.abs(la) <= 180 && Math.abs(lo) <= 90) {
                const tmp = la;
                la = lo;
                lo = tmp;
            } else if (la >= 95 && la <= 108 && lo >= 4 && lo <= 23) {
                const tmp = la;
                la = lo;
                lo = tmp;
            }
        }

        if (Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
        return {
            lat: Number(la.toFixed(6)),
            lon: Number(lo.toFixed(6))
        };
    }

    function extractShortOrMapUrlCandidate(rawStr) {
        const s = toAsciiDigitsAndSymbols(rawStr).trim();
        if (!s) return '';
        const fullUrlMatch = s.match(/https?:\/\/[^\s<>"')]+/i);
        if (fullUrlMatch) {
            return fullUrlMatch[0].replace(/[.,;]+$/, '');
        }
        const bareMapMatch = s.match(
            /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|(?:www\.|maps\.)?google\.(?:com|co\.th)\/maps|maps\.apple\.com|bit\.ly|tinyurl\.com|shorturl\.at|cutt\.ly|is\.gd)\/[^\s<>"')]*/i
        );
        if (bareMapMatch) {
            return 'https://' + bareMapMatch[0].replace(/[.,;]+$/, '');
        }
        return '';
    }

    function isLikelyUnresolvedMapLink(rawStr) {
        const s = toAsciiDigitsAndSymbols(rawStr).trim();
        if (!s) return false;
        return /(?:https?:\/\/|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|google\.(?:com|co\.th)\/maps|maps\.apple\.com|openstreetmap\.org|waze\.com|bit\.ly\/|tinyurl\.com\/|shorturl\.at\/|cutt\.ly\/|is\.gd\/)/i.test(s);
    }

    function parseSingleCoordinateValue(rawVal, axis) {
        const s = toAsciiDigitsAndSymbols(rawVal).trim();
        if (!s) return null;

        const dmsOne = s.match(
            /^([NSnsEWew])?\s*([+-]?\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2})\s*(?:['′’]|ลิปดา)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''|ฟิลิปดา)?\s*([NSnsEWew]|เหนือ|ใต้|ตะวันออก|ตะวันตก)?$/
        );
        if (dmsOne) {
            const deg = Math.abs(Number(dmsOne[2]));
            const min = Number(dmsOne[3]);
            const sec = Number(dmsOne[4]);
            const hemi = String(dmsOne[1] || dmsOne[5] || '').toUpperCase();
            let sign = String(dmsOne[2]).startsWith('-') ? -1 : 1;
            if (hemi === 'S' || hemi === 'W' || hemi === 'ใต้' || hemi === 'ตะวันตก') sign = -1;
            const val = sign * (deg + min / 60 + sec / 3600);
            const maxAbs = axis === 'lat' ? 90 : 180;
            return Number.isFinite(val) && Math.abs(val) <= maxAbs ? val : null;
        }

        const ddmOne = s.match(
            /^([NSnsEWew])?\s*([+-]?\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2}\.\d+)\s*(?:['′’]|ลิปดา)?\s*([NSnsEWew]|เหนือ|ใต้|ตะวันออก|ตะวันตก)?$/
        );
        if (ddmOne) {
            const deg = Math.abs(Number(ddmOne[2]));
            const min = Number(ddmOne[3]);
            const hemi = String(ddmOne[1] || ddmOne[4] || '').toUpperCase();
            let sign = String(ddmOne[2]).startsWith('-') ? -1 : 1;
            if (hemi === 'S' || hemi === 'W' || hemi === 'ใต้' || hemi === 'ตะวันตก') sign = -1;
            const val = sign * (deg + min / 60);
            const maxAbs = axis === 'lat' ? 90 : 180;
            return Number.isFinite(val) && Math.abs(val) <= maxAbs ? val : null;
        }

        const cleaned = s
            .replace(/^(?:lat(?:itude)?|long(?:itude)?|lon|lng|ละติจูด|ลติจูด|ลติจุด|ลองจิจูด|ลองติจูด|ลองติจุด)\s*[:=：]?\s*/i, '')
            .trim();
        const decOne = cleaned.match(/^([NSnsEWew])?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*[°º˚]?\s*([NSnsEWew]|เหนือ|ใต้|ตะวันออก|ตะวันตก)?$/);
        if (!decOne) return null;
        let num = Number(decOne[2]);
        if (!Number.isFinite(num)) return null;
        const hemi = String(decOne[1] || decOne[3] || '').toUpperCase();
        if ((hemi === 'S' || hemi === 'W' || hemi === 'ใต้' || hemi === 'ตะวันตก') && num > 0) {
            num = -num;
        }
        return num;
    }

    function parseUniversalSafetyCoords(rawInput) {
        if (rawInput === null || rawInput === undefined) return null;
        const decoded = safeMultiDecodeUrlText(rawInput);
        if (!decoded || decoded === '-') return null;

        // 1. Exact Google Maps Place pin (!8m2!3dLAT!4dLON or last !3dLAT!4dLON)
        const exactPinMatches = Array.from(decoded.matchAll(/!3d([+-]?\d{1,3}\.\d+)!4d([+-]?\d{1,3}\.\d+)/gi));
        if (exactPinMatches.length > 0) {
            const lastPin = exactPinMatches[exactPinMatches.length - 1];
            const pair = normalizeSafetyLatLonPair(lastPin[1], lastPin[2], true);
            if (pair) return pair;
        }

        // 2. Google Maps Embed iframe pb= (!2dLON!3dLAT)
        const embedPbMatch = decoded.match(/!2d([+-]?\d{1,3}\.\d+)!3d([+-]?\d{1,3}\.\d+)/i);
        if (embedPbMatch) {
            const pair = normalizeSafetyLatLonPair(embedPbMatch[2], embedPbMatch[1], true);
            if (pair) return pair;
        }

        // 3. URL Query / Path parameters (Google Maps, Apple Maps, Waze, Bing, OSM, geo:)
        const urlParamMatch =
            decoded.match(/[?&](?:q|query|ll|sll|center|destination|daddr|viewpoint|loc|cp)=(?:loc:)?\s*\+?([+-]?\d{1,3}\.\d+)\s*(?:,|\+|~|\s+)\s*\+?([+-]?\d{1,3}\.\d+)/i) ||
            decoded.match(/[?&]mlat=([+-]?\d{1,3}\.\d+)[^#\s]*?[&?]mlon=([+-]?\d{1,3}\.\d+)/i) ||
            decoded.match(/#map=\d+(?:\.\d+)?\/([+-]?\d{1,3}\.\d+)\/([+-]?\d{1,3}\.\d+)/i) ||
            decoded.match(/\/maps\/(?:search|place|dir)\/(?:[^/?#]*\/)*\+?([+-]?\d{1,3}\.\d+)\s*(?:,|\+|\s+)\s*\+?([+-]?\d{1,3}\.\d+)/i) ||
            decoded.match(/\bgeo:\s*([+-]?\d{1,3}\.\d+)\s*,\s*([+-]?\d{1,3}\.\d+)/i);
        if (urlParamMatch) {
            const pair = normalizeSafetyLatLonPair(urlParamMatch[1], urlParamMatch[2], true);
            if (pair) return pair;
        }

        // 4. DMS & DDM — evaluated BEFORE @camera_lat,lon
        const normDmsSrc = decoded.replace(/\+/g, ' ');
        const dmsTrail = normDmsSrc.match(
            /(\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2})\s*(?:['′’]|ลิปดา)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''|ฟิลิปดา)?\s*([NSns]|เหนือ|ใต้)?[\s,;\/|]+(\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2})\s*(?:['′’]|ลิปดา)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''|ฟิลิปดา)?\s*([EWew]|ตะวันออก|ตะวันตก)?/
        );
        if (dmsTrail) {
            let la = Number(dmsTrail[1]) + Number(dmsTrail[2]) / 60 + Number(dmsTrail[3]) / 3600;
            let lo = Number(dmsTrail[5]) + Number(dmsTrail[6]) / 60 + Number(dmsTrail[7]) / 3600;
            const h1 = String(dmsTrail[4] || '').toUpperCase();
            const h2 = String(dmsTrail[8] || '').toUpperCase();
            if (h1 === 'S' || h1 === 'ใต้') la = -la;
            if (h2 === 'W' || h2 === 'ตะวันตก') lo = -lo;
            const pair = normalizeSafetyLatLonPair(la, lo, true);
            if (pair) return pair;
        }

        const dmsLead = normDmsSrc.match(
            /([NSns])\s*(\d{1,3})\s*(?:[°º˚\s]|องศา)\s*(\d{1,2})\s*(?:['′’\s]|ลิปดา)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''|ฟิลิปดา)?[\s,;\/|]+([EWew])\s*(\d{1,3})\s*(?:[°º˚\s]|องศา)\s*(\d{1,2})\s*(?:['′’\s]|ลิปดา)\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''|ฟิลิปดา)?/
        );
        if (dmsLead) {
            let la = Number(dmsLead[2]) + Number(dmsLead[3]) / 60 + Number(dmsLead[4]) / 3600;
            let lo = Number(dmsLead[6]) + Number(dmsLead[7]) / 60 + Number(dmsLead[8]) / 3600;
            if (dmsLead[1].toUpperCase() === 'S') la = -la;
            if (dmsLead[5].toUpperCase() === 'W') lo = -lo;
            const pair = normalizeSafetyLatLonPair(la, lo, true);
            if (pair) return pair;
        }

        const ddmMatch = normDmsSrc.match(
            /([NSns])?\s*(\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2}\.\d+)\s*(?:['′’]|ลิปดา)?\s*([NSns]|เหนือ|ใต้)?[\s,;\/|]+([EWew])?\s*(\d{1,3})\s*(?:[°º˚]|องศา)\s*(\d{1,2}\.\d+)\s*(?:['′’]|ลิปดา)?\s*([EWew]|ตะวันออก|ตะวันตก)?/
        );
        if (ddmMatch) {
            let la = Number(ddmMatch[2]) + Number(ddmMatch[3]) / 60;
            let lo = Number(ddmMatch[6]) + Number(ddmMatch[7]) / 60;
            const hLat = String(ddmMatch[1] || ddmMatch[4] || '').toUpperCase();
            const hLon = String(ddmMatch[5] || ddmMatch[8] || '').toUpperCase();
            if (hLat === 'S' || hLat === 'ใต้') la = -la;
            if (hLon === 'W' || hLon === 'ตะวันตก') lo = -lo;
            const pair = normalizeSafetyLatLonPair(la, lo, true);
            if (pair) return pair;
        }

        // 5. Google Maps @lat,lon camera center
        const atMatch = decoded.match(/@([+-]?\d{1,3}\.\d+)\s*,\s*([+-]?\d{1,3}\.\d+)/);
        if (atMatch) {
            const pair = normalizeSafetyLatLonPair(atMatch[1], atMatch[2], true);
            if (pair) return pair;
        }

        // 6. Labeled Thai / English coordinates (Lat-first or Lon-first, including ลติจุด / ลองติจุด)
        const latFirstLbl = decoded.match(
            /(?:lat(?:itude)?|ละติจูด|ลติจูด|ลติจุด)\s*[:=：]?\s*\+?([+-]?\d{1,3}(?:\.\d+)?)\s*[°º˚]?\s*([NSns])?[\s,;\/|]+(?:long(?:itude)?|lon|lng|ลองจิจูด|ลองติจูด|ลองติจุด)\s*[:=：]?\s*\+?([+-]?\d{1,3}(?:\.\d+)?)\s*[°º˚]?\s*([EWew])?/i
        );
        if (latFirstLbl) {
            let la = Number(latFirstLbl[1]);
            let lo = Number(latFirstLbl[3]);
            if (String(latFirstLbl[2] || '').toUpperCase() === 'S' && la > 0) la = -la;
            if (String(latFirstLbl[4] || '').toUpperCase() === 'W' && lo > 0) lo = -lo;
            const pair = normalizeSafetyLatLonPair(la, lo, true);
            if (pair) return pair;
        }

        const lonFirstLbl = decoded.match(
            /(?:long(?:itude)?|lon|lng|ลองจิจูด|ลองติจูด|ลองติจุด)\s*[:=：]?\s*\+?([+-]?\d{1,3}(?:\.\d+)?)\s*[°º˚]?\s*([EWew])?[\s,;\/|]+(?:lat(?:itude)?|ละติจูด|ลติจูด|ลติจุด)\s*[:=：]?\s*\+?([+-]?\d{1,3}(?:\.\d+)?)\s*[°º˚]?\s*([NSns])?/i
        );
        if (lonFirstLbl) {
            let lo = Number(lonFirstLbl[1]);
            let la = Number(lonFirstLbl[3]);
            if (String(lonFirstLbl[2] || '').toUpperCase() === 'W' && lo > 0) lo = -lo;
            if (String(lonFirstLbl[4] || '').toUpperCase() === 'S' && la > 0) la = -la;
            const pair = normalizeSafetyLatLonPair(la, lo, true);
            if (pair) return pair;
        }

        // 7. Cardinal decimal pairs (e.g. N 13.123456, E 101.012345 or 13.123456 N 101.012345 E)
        const cardLead = decoded.match(/([NSns])\s*([+-]?\d{1,3}\.\d+)\s*[°º˚]?[\s,;\/|]+([EWew])\s*([+-]?\d{1,3}\.\d+)\s*[°º˚]?/);
        if (cardLead) {
            let la = Math.abs(Number(cardLead[2])) * (cardLead[1].toUpperCase() === 'S' ? -1 : 1);
            let lo = Math.abs(Number(cardLead[4])) * (cardLead[3].toUpperCase() === 'W' ? -1 : 1);
            const pair = normalizeSafetyLatLonPair(la, lo, false);
            if (pair) return pair;
        }
        const cardTrail = decoded.match(/([+-]?\d{1,3}\.\d+)\s*[°º˚]?\s*([NSns])[\s,;\/|]+([+-]?\d{1,3}\.\d+)\s*[°º˚]?\s*([EWew])/);
        if (cardTrail) {
            let la = Math.abs(Number(cardTrail[1])) * (cardTrail[2].toUpperCase() === 'S' ? -1 : 1);
            let lo = Math.abs(Number(cardTrail[3])) * (cardTrail[4].toUpperCase() === 'W' ? -1 : 1);
            const pair = normalizeSafetyLatLonPair(la, lo, false);
            if (pair) return pair;
        }

        // 8. Plain decimal pair (comma, space, slash, semicolon, pipe, JSON [lon, lat] or (lat, lon))
        const textWithoutUrls = decoded.replace(/https?:\/\/[^\s<>"')]+/gi, ' ');
        const plainTarget = textWithoutUrls.trim() ? textWithoutUrls : '';
        if (plainTarget) {
            const plainPair = plainTarget.match(/(?:^|[^\d.])([+-]?\d{1,3}\.\d{2,})\s*(?:,|;|\/|\||\s+)\s*\+?([+-]?\d{1,3}\.\d{2,})(?![\d.])/);
            if (plainPair) {
                const pair = normalizeSafetyLatLonPair(plainPair[1], plainPair[2], true);
                if (pair) return pair;
            }
        }

        return null;
    }

    function extractPlaceNameFromMapsUrlPure(rawStr) {
        const s = safeMultiDecodeUrlText(rawStr);
        if (!s) return '';
        const placePath = s.match(/\/maps\/(?:place|search)\/([^/?#@]+)/i);
        if (placePath && placePath[1]) {
            const cleaned = placePath[1].replace(/\+/g, ' ').trim();
            if (cleaned && !/^[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?$/.test(cleaned)) {
                return cleaned;
            }
        }
        try {
            const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
            if (/google\.(?:com|co\.th)$/i.test(u.hostname) || /\.google\.(?:com|co\.th)$/i.test(u.hostname)) {
                const q = (u.searchParams.get('q') || u.searchParams.get('query') || '').replace(/\+/g, ' ').trim();
                if (q && !/^[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?$/.test(q)) {
                    return q;
                }
            }
        } catch (e) {}
        return '';
    }

    function validateSafetyRecordInput(draft) {
        const d = draft && typeof draft === 'object' ? draft : {};
        const recordKind = d.recordKind === 'solar_dg' ? 'solar_dg' : (d.recordKind === 'critical_vip' ? 'critical_vip' : '');
        if (!recordKind) {
            return { ok: false, field: 'recordKind', message: 'กรุณาเลือกประเภทข้อมูล (ผู้ใช้ไฟวิกฤต หรือ จุดขนานไฟ Solar/DG)' };
        }

        const name = String(d.name || '').trim();
        if (!name || name.length < 2) {
            return {
                ok: false,
                field: 'name',
                message: recordKind === 'solar_dg'
                    ? 'กรุณาระบุชื่อบ้าน/อาคาร/โรงงานที่ติดตั้ง Solar หรือ DG'
                    : 'กรุณาระบุชื่อผู้ป่วยติดเตียง โรงพยาบาล หรือสถานที่สำคัญ'
            };
        }

        const categoryMap = recordKind === 'solar_dg' ? SOLAR_CATEGORY_META : VIP_CATEGORY_META;
        const defaultCat = recordKind === 'solar_dg' ? 'solar_rooftop' : 'ventilator';
        const category = d.category ? String(d.category).trim() : defaultCat;
        if (!categoryMap[category]) {
            return { ok: false, field: 'category', message: 'หมวดหมู่ที่เลือกไม่ถูกต้อง' };
        }

        const phone = String(d.phone || '').trim();
        const phoneDigits = sanitizePhoneDigits(phone);
        if (recordKind === 'critical_vip') {
            if (!phoneDigits || phoneDigits.replace(/\D/g, '').length < 6) {
                return {
                    ok: false,
                    field: 'phone',
                    message: 'กรุณาระบุเบอร์โทรศัพท์ฉุกเฉินที่ติดต่อได้จริง (อย่างน้อย 6 หลัก) สำหรับผู้ใช้ไฟวิกฤต'
                };
            }
        } else if (phone && phoneDigits.replace(/\D/g, '').length < 6) {
            return {
                ok: false,
                field: 'phone',
                message: 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง'
            };
        }

        const linkedPinId = String(d.linkedPinId || '').trim();
        const feeder = String(d.feeder || '').trim().toUpperCase();
        const gpsRawStr = String(d.gpsInput ?? '').trim();
        const latRawStr = String(d.lat ?? '').trim();
        const lonRawStr = String(d.lon ?? '').trim();
        const hasAnyCoordInput = Boolean(gpsRawStr || latRawStr || lonRawStr);
        let lat = null;
        let lon = null;

        if (hasAnyCoordInput) {
            const universalPair =
                parseUniversalSafetyCoords(latRawStr) ||
                parseUniversalSafetyCoords(lonRawStr) ||
                parseUniversalSafetyCoords(gpsRawStr) ||
                (latRawStr && lonRawStr ? parseUniversalSafetyCoords(`${latRawStr}, ${lonRawStr}`) : null);

            if (universalPair) {
                lat = universalPair.lat;
                lon = universalPair.lon;
            } else if (latRawStr && lonRawStr) {
                const singleLat = parseSingleCoordinateValue(latRawStr, 'lon');
                const singleLon = parseSingleCoordinateValue(lonRawStr, 'lon');
                const normalizedPair =
                    singleLat !== null && singleLon !== null
                        ? normalizeSafetyLatLonPair(singleLat, singleLon, true)
                        : null;
                if (!normalizedPair) {
                    return {
                        ok: false,
                        field: 'coords',
                        message: isLikelyUnresolvedMapLink(latRawStr) || isLikelyUnresolvedMapLink(lonRawStr)
                            ? 'ไม่สามารถดึงพิกัดจากลิงก์แผนที่ได้ กรุณาตรวจสอบลิงก์หรืออินเทอร์เน็ตแล้วลองอีกครั้ง'
                            : 'พิกัด GPS ไม่ถูกต้อง (ละติจูดต้องอยู่ระหว่าง -90 ถึง 90 และลองจิจูด -180 ถึง 180)'
                    };
                }
                lat = normalizedPair.lat;
                lon = normalizedPair.lon;
            } else {
                const combinedProbe = gpsRawStr || latRawStr || lonRawStr;
                return {
                    ok: false,
                    field: 'coords',
                    message: isLikelyUnresolvedMapLink(combinedProbe)
                        ? 'ไม่สามารถคลายลิงก์สั้นแผนที่ได้ กรุณาตรวจสอบอินเทอร์เน็ต หรือเปิดลิงก์ในแอป Maps แล้วคัดลอกพิกัดมาวาง'
                        : 'พิกัด GPS ไม่ครบถ้วน กรุณาวางลิงก์แผนที่ Google Maps หรือระบุทั้งละติจูดและลองจิจูด'
                };
            }
        }

        if (!linkedPinId && !feeder && (lat === null || lon === null)) {
            return {
                ok: false,
                field: 'feeder',
                message: 'กรุณาผูกหมุดหม้อแปลง/อุปกรณ์ในผัง SCADA หรือระบุรหัสวงจร (Feeder) หรือปักพิกัด GPS อย่างน้อย 1 รายการ'
            };
        }

        let capacityKw = 0;
        if (recordKind === 'solar_dg' && String(d.capacityKw ?? '').trim() !== '') {
            const kw = Number(d.capacityKw);
            if (!Number.isFinite(kw) || kw < 0) {
                return { ok: false, field: 'capacityKw', message: 'ขนาดกำลังผลิตติดตั้ง (kW) ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
            }
            capacityKw = Number(kw.toFixed(2));
        }

        let backupHours = null;
        if (recordKind === 'critical_vip' && String(d.backupHours ?? '').trim() !== '') {
            const hrs = Number(d.backupHours);
            if (!Number.isFinite(hrs) || hrs < 0) {
                return { ok: false, field: 'backupHours', message: 'ชั่วโมงไฟสำรอง/แบตเตอรี่ ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
            }
            backupHours = Number(hrs.toFixed(1));
        }

        const sanitized = {
            id: String(d.id || '').trim() || `GS_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            recordKind,
            category,
            name,
            feeder,
            linkedPinId,
            linkedPinName: String(d.linkedPinName || '').trim(),
            caNumber: String(d.caNumber || '').trim(),
            phone,
            secondaryPhone: String(d.secondaryPhone || '').trim(),
            backupHours,
            needsMobileGen: Boolean(d.needsMobileGen),
            capacityKw,
            inverterProtection: String(d.inverterProtection || '').trim(),
            addressNote: String(d.addressNote || '').trim(),
            lat,
            lon,
            ownerGroup: String(d.ownerGroup || '').trim(),
            updatedBy: String(d.updatedBy || '').trim(),
            updatedAt: d.updatedAt || new Date().toISOString()
        };

        return { ok: true, record: sanitized };
    }

    function isSwitchableTypePure(eqType) {
        const t = String(eqType || '').toUpperCase();
        return ['CB', 'RC', 'VB', 'VSC', 'S', 'LB', 'ABS', 'VS', 'DF', 'SW', 'FUSE'].includes(t);
    }

    function isBreakerTypePure(eqType) {
        return ['CB', 'RC'].includes(String(eqType || '').toUpperCase());
    }

    function isNodeOpenPure(pin) {
        const t = String(pin?.scadaNode?.t || '').toUpperCase();
        if (t === 'DDE') return true;
        const st = String(pin?.scadaNode?.st || 'C').toUpperCase();
        return isSwitchableTypePure(t) && (st === 'O' || st === 'F');
    }

    // Fallback downstream graph analysis (handles branches both with and without CB pins)
    function computeStructuralDownstreamPinIds(pins, rootPinIds) {
        const list = Array.isArray(pins) ? pins.filter(Boolean) : [];
        const pinMap = new Map();
        list.forEach((p) => { if (p.id) pinMap.set(String(p.id), p); });

        const roots = Array.from(new Set((rootPinIds || []).map(String).filter((id) => pinMap.has(id))));
        if (!roots.length) return new Set();
        const rootSet = new Set(roots);

        const undirectedAdj = new Map();
        const directedAdj = new Map();
        const addEdge = (map, u, v) => {
            if (!map.has(u)) map.set(u, new Set());
            map.get(u).add(v);
        };

        for (const p of list) {
            const u = String(p.id);
            const lines = Array.isArray(p.scadaLines) ? p.scadaLines : [];
            for (const ln of lines) {
                if (!ln || ln.off) continue;
                const v = String(ln.to || '');
                if (!v || !pinMap.has(v) || u === v) continue;
                addEdge(undirectedAdj, u, v);
                addEdge(undirectedAdj, v, u);
                addEdge(directedAdj, u, v);
            }
        }

        // Check whether any closed CB exists in the connected network
        const closedBreakers = list
            .filter((p) => isBreakerTypePure(p?.scadaNode?.t) && String(p?.scadaNode?.st || 'C').toUpperCase() === 'C' && !rootSet.has(String(p.id)))
            .map((p) => String(p.id));

        const affected = new Set(roots);

        if (closedBreakers.length > 0) {
            // Find all nodes still energized from any remaining closed CB when rootSet switches are open
            const energizedAfter = new Set();
            const queue = [];
            for (const cbId of closedBreakers) {
                energizedAfter.add(cbId);
                queue.push(cbId);
            }
            while (queue.length > 0) {
                const cur = queue.shift();
                const curPin = pinMap.get(cur);
                if (curPin && (rootSet.has(cur) || isNodeOpenPure(curPin))) continue;
                const nbrs = undirectedAdj.get(cur);
                if (!nbrs) continue;
                for (const nb of nbrs) {
                    if (rootSet.has(nb) || energizedAfter.has(nb)) continue;
                    energizedAfter.add(nb);
                    const nbPin = pinMap.get(nb);
                    if (nbPin && !isNodeOpenPure(nbPin)) {
                        queue.push(nb);
                    }
                }
            }

            // Find all nodes reachable from rootSet across currently conducting paths (excluding already-open switches)
            const reachableFromRoot = new Set(roots);
            const rQueue = [...roots];
            while (rQueue.length > 0) {
                const cur = rQueue.shift();
                const nbrs = undirectedAdj.get(cur);
                if (!nbrs) continue;
                for (const nb of nbrs) {
                    if (reachableFromRoot.has(nb) || energizedAfter.has(nb)) continue;
                    reachableFromRoot.add(nb);
                    const nbPin = pinMap.get(nb);
                    if (nbPin && !isNodeOpenPure(nbPin)) {
                        rQueue.push(nb);
                    }
                }
            }
            reachableFromRoot.forEach((id) => affected.add(id));
            return affected;
        }

        // No closed CB in branch yet: follow directed downstream lines (from -> to) + local spurs
        const dq = [...roots];
        while (dq.length > 0) {
            const cur = dq.shift();
            const children = directedAdj.get(cur);
            if (!children) continue;
            for (const ch of children) {
                if (affected.has(ch)) continue;
                affected.add(ch);
                const chPin = pinMap.get(ch);
                if (chPin && !isNodeOpenPure(chPin)) {
                    dq.push(ch);
                }
            }
        }
        return affected;
    }

    function parseFiniteValOrNull(val) {
        if (val === null || val === undefined) return null;
        const s = String(val).trim();
        if (!s) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
    }

    function resolveRecordCoordinates(rec, pinMap) {
        const rLat = parseFiniteValOrNull(rec?.lat);
        const rLon = parseFiniteValOrNull(rec?.lon);
        if (rLat !== null && rLon !== null) {
            return { lat: rLat, lon: rLon };
        }
        if (rec?.linkedPinId && pinMap && pinMap.has(String(rec.linkedPinId))) {
            const p = pinMap.get(String(rec.linkedPinId));
            const pLat = parseFiniteValOrNull(p?.lat);
            const pLon = parseFiniteValOrNull(p?.lon);
            if (pLat !== null && pLon !== null) {
                return { lat: pLat, lon: pLon };
            }
        }
        return null;
    }

    function sortImpactRecords(records) {
        const vipList = [];
        const solarList = [];
        for (const r of records) {
            if (!r) continue;
            if (r.recordKind === 'solar_dg') solarList.push(r);
            else vipList.push(r);
        }
        vipList.sort((a, b) => {
            const pa = VIP_CATEGORY_META[a.category]?.priority ?? 99;
            const pb = VIP_CATEGORY_META[b.category]?.priority ?? 99;
            if (pa !== pb) return pa - pb;
            const parsedBa = parseFiniteValOrNull(a.backupHours);
            const parsedBb = parseFiniteValOrNull(b.backupHours);
            const ba = parsedBa !== null ? parsedBa : 999;
            const bb = parsedBb !== null ? parsedBb : 999;
            if (ba !== bb) return ba - bb;
            return String(a.name || '').localeCompare(String(b.name || ''), 'th');
        });
        solarList.sort((a, b) => {
            const ka = Number(a.capacityKw) || 0;
            const kb = Number(b.capacityKw) || 0;
            if (kb !== ka) return kb - ka;
            return String(a.name || '').localeCompare(String(b.name || ''), 'th');
        });
        return {
            criticalVipItems: vipList,
            solarBackfeedItems: solarList,
            totalSolarKw: Number(solarList.reduce((acc, item) => acc + (Number(item.capacityKw) || 0), 0).toFixed(2)),
            hasVentilator: vipList.some((x) => x.category === 'ventilator'),
            hasMobileGenNeed: vipList.some((x) => Boolean(x.needsMobileGen) || x.category === 'ventilator')
        };
    }

    function analyzeSwitchDeenergizedImpact({
        pins = [],
        safetyRecords = [],
        switchPinId = '',
        nextState = 'O',
        ownerGroup = '',
        computeTopologyFn = null
    } = {}) {
        const targetSt = String(nextState || 'O').toUpperCase();
        if (targetSt !== 'O' && targetSt !== 'F') {
            return {
                switchPin: null,
                affectedPinIds: [],
                criticalVipItems: [],
                solarBackfeedItems: [],
                totalSolarKw: 0,
                hasVentilator: false,
                hasMobileGenNeed: false
            };
        }

        const cleanPins = Array.isArray(pins) ? pins.filter(Boolean) : [];
        const pinMap = new Map();
        cleanPins.forEach((p) => { if (p.id) pinMap.set(String(p.id), p); });

        const swPin = pinMap.get(String(switchPinId));
        if (!swPin) {
            return {
                switchPin: null,
                affectedPinIds: [],
                criticalVipItems: [],
                solarBackfeedItems: [],
                totalSolarKw: 0,
                hasVentilator: false,
                hasMobileGenNeed: false
            };
        }

        const affectedSet = new Set([String(swPin.id)]);

        if (typeof computeTopologyFn === 'function') {
            try {
                const beforePins = JSON.parse(JSON.stringify(cleanPins));
                const bTarget = beforePins.find((p) => String(p?.id) === String(switchPinId));
                if (bTarget && bTarget.scadaNode) bTarget.scadaNode.st = 'C';

                const afterPins = JSON.parse(JSON.stringify(cleanPins));
                const aTarget = afterPins.find((p) => String(p?.id) === String(switchPinId));
                if (aTarget) {
                    if (!aTarget.scadaNode) aTarget.scadaNode = { t: 'VS', st: targetSt };
                    else aTarget.scadaNode.st = targetSt;
                }

                const topoBefore = computeTopologyFn(beforePins);
                const topoAfter = computeTopologyFn(afterPins);
                if (topoBefore?.nodeStates && topoAfter?.nodeStates) {
                    let newlyDeenergizedCount = 0;
                    topoBefore.nodeStates.forEach((bState, pid) => {
                        const aState = topoAfter.nodeStates.get(pid);
                        if (bState?.energized && aState && !aState.energized) {
                            affectedSet.add(String(pid));
                            newlyDeenergizedCount++;
                        }
                    });
                    if (newlyDeenergizedCount === 0) {
                        const fallbackIds = computeStructuralDownstreamPinIds(cleanPins, [String(switchPinId)]);
                        fallbackIds.forEach((id) => affectedSet.add(id));
                    }
                } else {
                    computeStructuralDownstreamPinIds(cleanPins, [String(switchPinId)]).forEach((id) => affectedSet.add(id));
                }
            } catch (e) {
                computeStructuralDownstreamPinIds(cleanPins, [String(switchPinId)]).forEach((id) => affectedSet.add(id));
            }
        } else {
            computeStructuralDownstreamPinIds(cleanPins, [String(switchPinId)]).forEach((id) => affectedSet.add(id));
        }

        const isMainFeederBreaker = isBreakerTypePure(swPin?.scadaNode?.t);
        const swFeeder = swPin?.scadaNode?.fd || '';
        const affectedPins = Array.from(affectedSet).map((id) => pinMap.get(id)).filter(Boolean);

        const scopedRecords = (Array.isArray(safetyRecords) ? safetyRecords : []).filter((rec) => {
            if (!rec || rec._deleted) return false;
            if (ownerGroup && ownerGroup !== '__ADMIN_ALL__' && rec.ownerGroup && rec.ownerGroup !== ownerGroup) {
                return false;
            }
            return true;
        });

        const matched = [];
        for (const rec of scopedRecords) {
            let hit = false;
            if (rec.linkedPinId && affectedSet.has(String(rec.linkedPinId))) {
                hit = true;
            } else if (isMainFeederBreaker && swFeeder && rec.feeder && doesFeederMatch(rec.feeder, swFeeder)) {
                hit = true;
            } else if (!rec.linkedPinId || !pinMap.has(String(rec.linkedPinId))) {
                const coords = resolveRecordCoordinates(rec, pinMap);
                if (coords) {
                    for (const ap of affectedPins) {
                        if (haversineMetersPure(coords.lat, coords.lon, ap.lat, ap.lon) <= 180) {
                            hit = true;
                            break;
                        }
                    }
                }
            }
            if (hit) matched.push(rec);
        }

        return {
            switchPin: swPin,
            affectedPinIds: Array.from(affectedSet),
            ...sortImpactRecords(matched)
        };
    }

    function analyzeFeederOrPmImpact({
        pins = [],
        safetyRecords = [],
        feeders = [],
        equipPinIds = [],
        equipCodes = [],
        outageZone = null,
        ownerGroup = '',
        computeTopologyFn = null
    } = {}) {
        const cleanPins = Array.isArray(pins) ? pins.filter(Boolean) : [];
        const pinMap = new Map();
        cleanPins.forEach((p) => { if (p.id) pinMap.set(String(p.id), p); });

        const targetFeeders = (Array.isArray(feeders) ? feeders : [feeders])
            .flatMap(extractFeederTokens)
            .filter(Boolean);

        const seedPinIds = new Set(
            (Array.isArray(equipPinIds) ? equipPinIds : [equipPinIds])
                .map((x) => String(x || '').trim())
                .filter((id) => pinMap.has(id))
        );

        const cleanCodes = (Array.isArray(equipCodes) ? equipCodes : [equipCodes])
            .map((c) => String(c || '').trim().toUpperCase())
            .filter((c) => c.length >= 2);

        if (cleanCodes.length > 0) {
            for (const p of cleanPins) {
                const pName = String(p.name || '').trim().toUpperCase();
                const scId = String(p?.scadaNode?.id || '').trim().toUpperCase();
                for (const code of cleanCodes) {
                    if (
                        (pName && (code === pName || code.includes(pName) || pName.includes(code))) ||
                        (scId && (code === scId || code.includes(scId)))
                    ) {
                        seedPinIds.add(String(p.id));
                    }
                }
            }
        }

        const affectedPinSet = new Set(seedPinIds);
        for (const pid of seedPinIds) {
            const p = pinMap.get(pid);
            if (p && isSwitchableTypePure(p?.scadaNode?.t)) {
                const subImpact = analyzeSwitchDeenergizedImpact({
                    pins: cleanPins,
                    safetyRecords: [],
                    switchPinId: pid,
                    nextState: 'O',
                    ownerGroup,
                    computeTopologyFn
                });
                subImpact.affectedPinIds.forEach((aid) => affectedPinSet.add(aid));
            }
        }

        const scopedRecords = (Array.isArray(safetyRecords) ? safetyRecords : []).filter((rec) => {
            if (!rec || rec._deleted) return false;
            if (ownerGroup && ownerGroup !== '__ADMIN_ALL__' && rec.ownerGroup && rec.ownerGroup !== ownerGroup) {
                return false;
            }
            return true;
        });

        const matched = [];
        for (const rec of scopedRecords) {
            let hit = false;
            let matchReason = '';

            if (rec.linkedPinId && affectedPinSet.has(String(rec.linkedPinId))) {
                hit = true;
                matchReason = 'ผูกหมุดในแนวปลดไฟ';
            } else if (cleanCodes.length > 0 && rec.linkedPinName) {
                const lnUpper = String(rec.linkedPinName).trim().toUpperCase();
                if (cleanCodes.some((c) => c === lnUpper || c.includes(lnUpper) || lnUpper.includes(c))) {
                    hit = true;
                    matchReason = 'ตรงรหัสหม้อแปลง/อุปกรณ์';
                }
            }

            if (!hit && outageZone) {
                const coords = resolveRecordCoordinates(rec, pinMap);
                if (coords && isPointInsideOutageZone(coords.lat, coords.lon, outageZone)) {
                    hit = true;
                    matchReason = 'อยู่ในกรอบโซนไฟดับบนแผนที่';
                }
            }

            if (!hit && targetFeeders.length > 0) {
                let recFeeder = rec.feeder || '';
                if (!recFeeder && rec.linkedPinId && pinMap.has(String(rec.linkedPinId))) {
                    recFeeder = pinMap.get(String(rec.linkedPinId))?.scadaNode?.fd || '';
                }
                if (recFeeder && doesFeederMatch(recFeeder, targetFeeders)) {
                    // If specific non-breaker downstream switches were picked without full-feeder trip,
                    // only match feeder-wide when no specific downstream switch pin was selected OR when seed pin is a CB
                    const hasSpecificNonBreakerSeed =
                        seedPinIds.size > 0 &&
                        Array.from(seedPinIds).every((id) => !isBreakerTypePure(pinMap.get(id)?.scadaNode?.t));
                    if (!hasSpecificNonBreakerSeed || !rec.linkedPinId || !pinMap.has(String(rec.linkedPinId))) {
                        hit = true;
                        matchReason = `อยู่ในวงจร ${recFeeder}`;
                    }
                }
            }

            if (hit) {
                matched.push({ ...rec, _matchReason: matchReason });
            }
        }

        return {
            affectedPinIds: Array.from(affectedPinSet),
            ...sortImpactRecords(matched)
        };
    }

    function buildSwitchPromptExtraLines(impact) {
        if (!impact) return [];
        const lines = [];
        const solarItems = impact.solarBackfeedItems || [];
        const vipItems = impact.criticalVipItems || [];

        if (solarItems.length > 0) {
            const previewNames = solarItems
                .slice(0, 4)
                .map((s) => `• ${s.name}${s.capacityKw ? ` (${s.capacityKw} kW)` : ''}${s.linkedPinName ? ` [${s.linkedPinName}]` : ''}`)
                .join('\n');
            const kwText = impact.totalSolarKw > 0 ? ` รวม ${impact.totalSolarKw} kW` : '';
            lines.push(
                `☀️ ระวังกระแสไฟย้อนกลับ (DG & Solar Backfeed): พบจุดขนานไฟ ${solarItems.length} จุด${kwText} ในช่วงสายที่จะปลด!\n${previewNames}${solarItems.length > 4 ? `\n• และอีก ${solarItems.length - 4} จุด` : ''}\n⚡ คำสั่งความปลอดภัย: ห้ามประมาทว่าสายไร้ไฟ ต้องใช้เครื่องเช็กไฟแรงสูงตรวจไร้แรงดันและติดตั้งสายดินชั่วคราว (Temporary Ground) ก่อนขึ้นปฏิบัติงานทุกครั้ง`
            );
        }

        if (vipItems.length > 0) {
            const previewVips = vipItems
                .slice(0, 4)
                .map((v) => {
                    const cat = VIP_CATEGORY_META[v.category]?.shortLabel || 'ผู้ใช้ไฟวิกฤต';
                    const bkp = v.backupHours !== null && v.backupHours !== undefined ? ` • สำรองได้ ${v.backupHours} ชม.` : '';
                    return `• [${cat}] ${v.name} (โทร: ${v.phone || '-'}${bkp})`;
                })
                .join('\n');
            lines.push(
                `🚨 กระทบผู้ใช้ไฟวิกฤต / ผู้ป่วยเครื่องช่วยหายใจ ${vipItems.length} ราย:\n${previewVips}${vipItems.length > 4 ? `\n• และอีก ${vipItems.length - 4} ราย` : ''}\n📞 ระบบจะเปิดรายชื่อและเบอร์โทรฉุกเฉินทันทีหลังยืนยัน เพื่อแจ้งเตือนหรือส่งรถไฟสำรอง`
            );
        }
        return lines;
    }

    function formatImpactClipboardSummary(impact, contextTitle) {
        const lines = [];
        lines.push(`🚨 แจ้งเตือนความปลอดภัยโครงข่ายไฟฟ้า (${contextTitle || 'PEA Smart Grid'})`);
        const vips = impact?.criticalVipItems || [];
        const solars = impact?.solarBackfeedItems || [];

        if (vips.length > 0) {
            lines.push(`\n🏥 ผู้ใช้ไฟวิกฤต / ผู้ป่วยเครื่องช่วยหายใจที่ได้รับผลกระทบ (${vips.length} ราย):`);
            vips.forEach((v, idx) => {
                const cat = VIP_CATEGORY_META[v.category]?.shortLabel || 'วิกฤต';
                const bkp = v.backupHours !== null && v.backupHours !== undefined ? ` | ไฟสำรอง ${v.backupHours} ชม.` : '';
                const gen = v.needsMobileGen ? ' | ต้องการรถไฟสำรอง' : '';
                const pinTxt = v.linkedPinName ? ` | หม้อแปลง ${v.linkedPinName}` : (v.feeder ? ` | วงจร ${v.feeder}` : '');
                const vLat = parseFiniteValOrNull(v.lat);
                const vLon = parseFiniteValOrNull(v.lon);
                const gpsTxt = vLat !== null && vLon !== null
                    ? `\n   พิกัด: https://www.google.com/maps?q=${vLat.toFixed(6)},${vLon.toFixed(6)}`
                    : '';
                lines.push(`${idx + 1}. [${cat}] ${v.name} — โทร ${v.phone || '-'}${v.secondaryPhone ? `, ${v.secondaryPhone}` : ''}${bkp}${gen}${pinTxt}${gpsTxt}`);
            });
        }

        if (solars.length > 0) {
            lines.push(`\n☀️ คำเตือนระวังไฟย้อนกลับ Solar Rooftop / DG (${solars.length} จุด${impact.totalSolarKw ? ` รวม ${impact.totalSolarKw} kW` : ''}):`);
            solars.forEach((s, idx) => {
                const cat = SOLAR_CATEGORY_META[s.category]?.shortLabel || 'Solar/DG';
                const kw = s.capacityKw ? ` ${s.capacityKw} kW` : '';
                const pinTxt = s.linkedPinName ? ` | ผูก ${s.linkedPinName}` : (s.feeder ? ` | วงจร ${s.feeder}` : '');
                const tel = s.phone ? ` | โทร ${s.phone}` : '';
                lines.push(`${idx + 1}. [${cat}${kw}] ${s.name}${pinTxt}${tel}`);
            });
            lines.push(`⚠️ กำชับชุดปฏิบัติงาน: เช็กไฟไร้แรงดันและต่อกราวด์ชั่วคราวทั้งสองด้านก่อนขึ้นปฏิบัติงานซ่อมสายทุกครั้ง`);
        }

        return lines.join('\n');
    }

    const PureCoreApi = {
        VIP_CATEGORY_META,
        SOLAR_CATEGORY_META,
        normalizeFeederKey,
        extractFeederTokens,
        doesFeederMatch,
        haversineMetersPure,
        isPointInPolygonPure,
        isPointInsideOutageZone,
        normalizeSafetyLatLonPair,
        extractShortOrMapUrlCandidate,
        isLikelyUnresolvedMapLink,
        parseUniversalSafetyCoords,
        extractPlaceNameFromMapsUrlPure,
        validateSafetyRecordInput,
        computeStructuralDownstreamPinIds,
        analyzeSwitchDeenergizedImpact,
        analyzeFeederOrPmImpact,
        buildSwitchPromptExtraLines,
        formatImpactClipboardSummary
    };

    globalThis.__peaGridSafetyCore = PureCoreApi;

    // Skip browser UI initialization when running inside Node.js unit tests
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    // ========================================================================
    // 2. BROWSER STATE, CLOUD SYNC & CROSS-TAB PERSISTENCE
    // ========================================================================
    let safetyRecordsCache = [];
    let activeManagerTab = 'critical_vip';
    let activeCategoryFilter = 'ALL';
    let activeSearchQuery = '';
    let editingRecordId = '';
    let showMapMarkersLayer = localStorage.getItem('elec_grid_safety_layer_visible') !== 'false';
    let isMapPickActive = false;
    let safetyBroadcast = null;
    let safetyLayerGroup = null;
    let safetyLayerBoundMap = null;
    let lastAlertSignature = '';
    let lastAlertTimestamp = 0;
    let currentDisplayedImpact = null;
    let currentDisplayedContextTitle = '';

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            safetyBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        }
    } catch (e) {}

    function getCurrentBranchGroupSafe() {
        try {
            if (typeof window.PeaCore?.getCurrentUserGroup === 'function') {
                const g = window.PeaCore.getCurrentUserGroup();
                if (g) return g;
            }
            if (typeof window.getCurrentUserGroup === 'function') {
                const g = window.getCurrentUserGroup();
                if (g) return g;
            }
        } catch (e) {}
        return (
            localStorage.getItem('elec_app_current_group') ||
            localStorage.getItem('elec_last_logged_group_name') ||
            localStorage.getItem('elec_app_last_group_session') ||
            'กฟส.บึง'
        ).trim();
    }

    function getCurrentUserNameSafe() {
        const raw = (
            localStorage.getItem('elec_app_current_user') ||
            localStorage.getItem('elec_app_last_user_session') ||
            localStorage.getItem('elec_tech_name') ||
            ''
        ).trim();
        const fmt = window.PeaCore?.formatTechDisplayName || window.formatTechDisplayName;
        if (raw && typeof fmt === 'function') {
            return fmt(raw) || 'เจ้าหน้าที่ กฟภ.';
        }
        return (raw.split('::')[0] || '').trim() || 'เจ้าหน้าที่ กฟภ.';
    }

    function isViewerReadonlySafe() {
        try {
            if (typeof window.PeaCore?.isViewerRole === 'function' && window.PeaCore.isViewerRole()) return true;
            if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return true;
            if (document.body?.classList?.contains('role-viewer-readonly')) return true;
        } catch (e) {}
        const role = String(localStorage.getItem('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return role === 'viewer';
    }

    function resolveSafetyCloudApiUrl(branchGroup) {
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

    function getSafetyCloudAuthFields() {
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
        return { authUser, authToken: tokenVal, sessionToken: tokenVal };
    }

    function getBranchCloudShardKey(branchName) {
        const grp = String(branchName || getCurrentBranchGroupSafe() || 'DEFAULT').trim();
        const safeGrp = grp === '__ADMIN_ALL__' ? 'กฟส.บึง' : grp;
        return `${CLOUD_SHARD_PREFIX}${safeGrp}`;
    }

    function getScadaHooksSafe() {
        return window.__peaScadaHooks || window.__peascadaTestHooks || null;
    }

    function getScadaLeafletMapSafe() {
        return (
            window.__labeledLeafletMap ||
            getScadaHooksSafe()?.getInternalState?.()?.leafletMap ||
            window.leafletMap ||
            null
        );
    }

    function getLiveScadaPinsSafe() {
        try {
            const hooks = getScadaHooksSafe();
            if (hooks && typeof hooks.getInternalState === 'function') {
                const st = hooks.getInternalState();
                if (st?.simState?.active && Array.isArray(st.simState.workingPins)) {
                    return st.simState.workingPins;
                }
                if (Array.isArray(st?.labeledPlaces) && st.labeledPlaces.length > 0) {
                    return st.labeledPlaces;
                }
            }
        } catch (e) {}
        try {
            const raw = (typeof window.PeaCore?.rawStorageGet === 'function'
                ? window.PeaCore.rawStorageGet('elec_labeled_places_list')
                : localStorage.getItem('elec_labeled_places_list')) || '[]';
            const parsed = JSON.parse(raw);
            const grp = getCurrentBranchGroupSafe();
            if (!Array.isArray(parsed)) return [];
            if (!grp || grp === '__ADMIN_ALL__') return parsed.filter(Boolean);
            return parsed.filter((p) => p && (!p.ownerGroup || p.ownerGroup === grp));
        } catch (e) {
            return [];
        }
    }

    function getComputeTopologyFnSafe() {
        const hooks = getScadaHooksSafe();
        return typeof hooks?.computeUnifiedTopology === 'function'
            ? hooks.computeUnifiedTopology
            : null;
    }

    function mergeRecordListsByTimestamp(listA, listB) {
        const byId = new Map();
        const ingest = (arr) => {
            if (!Array.isArray(arr)) return;
            for (const item of arr) {
                if (!item || !item.id) continue;
                const prev = byId.get(item.id);
                if (!prev) {
                    byId.set(item.id, item);
                } else {
                    const tPrev = Date.parse(prev.updatedAt || '') || 0;
                    const tNext = Date.parse(item.updatedAt || '') || 0;
                    if (tNext >= tPrev) byId.set(item.id, item);
                }
            }
        };
        ingest(listA);
        ingest(listB);
        return Array.from(byId.values());
    }

    function readSafetyRecordsFromStorage() {
        let localList = [];
        try {
            const raw = localStorage.getItem(STORAGE_KEY_SAFETY_RECORDS);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) localList = parsed;
            }
        } catch (e) {}

        // Also pull any cloud-synced shards stored inside elec_tech_locations_map
        let cloudList = [];
        try {
            const rawLocMap = localStorage.getItem(TECH_LOC_MAP_KEY);
            if (rawLocMap) {
                const locMap = JSON.parse(rawLocMap);
                if (locMap && typeof locMap === 'object') {
                    Object.keys(locMap).forEach((k) => {
                        if (!k.startsWith(CLOUD_SHARD_PREFIX)) return;
                        const entry = locMap[k];
                        const jsonStr = entry?.recordsJson || entry?.payloadJson || '';
                        if (typeof jsonStr === 'string' && jsonStr.trim()) {
                            const arr = JSON.parse(jsonStr);
                            if (Array.isArray(arr)) cloudList = cloudList.concat(arr);
                        } else if (Array.isArray(entry?.records)) {
                            cloudList = cloudList.concat(entry.records);
                        }
                    });
                }
            }
        } catch (e) {}

        const merged = mergeRecordListsByTimestamp(localList, cloudList);
        safetyRecordsCache = merged;
        return merged.filter((r) => r && !r._deleted);
    }

    function getScopedSafetyRecords() {
        const allActive = readSafetyRecordsFromStorage();
        const grp = getCurrentBranchGroupSafe();
        if (!grp || grp === '__ADMIN_ALL__') return allActive;
        return allActive.filter((r) => !r.ownerGroup || r.ownerGroup === grp);
    }

    const PENDING_SAFETY_SYNC_KEY = 'elec_pending_sync_grid_safety_v1';

    function readPendingSafetyBranches() {
        try {
            const arr = JSON.parse(localStorage.getItem(PENDING_SAFETY_SYNC_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    }

    function markSafetyBranchPending(grp) {
        if (!grp) return;
        const set = new Set(readPendingSafetyBranches());
        set.add(grp);
        try { localStorage.setItem(PENDING_SAFETY_SYNC_KEY, JSON.stringify(Array.from(set))); } catch (e) {}
    }

    function clearSafetyBranchPending(grp) {
        const next = readPendingSafetyBranches().filter((g) => g !== grp);
        try {
            if (next.length > 0) localStorage.setItem(PENDING_SAFETY_SYNC_KEY, JSON.stringify(next));
            else localStorage.removeItem(PENDING_SAFETY_SYNC_KEY);
        } catch (e) {}
    }

    function isConfirmedGasShardSuccess(res, json) {
        if (!res || !res.ok || !json || typeof json !== 'object') return false;
        if (json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true) return false;
        if (json.wrongNode === true || json.skippedBusyRam === true || json.skippedQuota === true || json.patched === false) return false;
        return true;
    }

    async function pushBranchShardToCloud(branchGroup, branchRecords) {
        if (isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active)) return false;
        const normGrp = String(branchGroup || getCurrentBranchGroupSafe() || 'กฟส.บึง').trim();
        const safeGrp = !normGrp || normGrp === '__ADMIN_ALL__' ? 'กฟส.บึง' : normGrp;
        const shardKey = getBranchCloudShardKey(safeGrp);
        const nowIso = new Date().toISOString();
        const safeList = Array.isArray(branchRecords)
            ? branchRecords
            : readSafetyRecordsFromStorage().filter((r) => !r.ownerGroup || r.ownerGroup === safeGrp);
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
            recordsJson: JSON.stringify(safeList)
        };

        try {
            const rawLocMap = localStorage.getItem(TECH_LOC_MAP_KEY);
            const locMap = rawLocMap ? JSON.parse(rawLocMap) : {};
            if (locMap && typeof locMap === 'object') {
                locMap[shardKey] = shardPayload;
                localStorage.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
            }
        } catch (e) {}

        markSafetyBranchPending(safeGrp);
        let sheetUrl = resolveSafetyCloudApiUrl(safeGrp);
        if (!sheetUrl || navigator.onLine === false) return false;

        try {
            if (typeof window.PeaCore?.unlockCloudWrite === 'function') {
                window.PeaCore.unlockCloudWrite(15000);
            }
            const authFields = getSafetyCloudAuthFields();
            const bodyStr = JSON.stringify({
                ...authFields,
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
            });
            let res = await fetch(sheetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: bodyStr
            });
            let json = await res.json().catch(() => null);
            if (json && json.wrongNode && json.targetApiUrl) {
                res = await fetch(String(json.targetApiUrl).trim(), {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr
                });
                json = await res.json().catch(() => null);
            }
            if (isConfirmedGasShardSuccess(res, json)) {
                clearSafetyBranchPending(safeGrp);
                return true;
            }
        } catch (e) {}
        return false;
    }

    async function flushPendingSafetyShards() {
        if (navigator.onLine === false || isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active)) return;
        const pending = readPendingSafetyBranches();
        if (!pending.length) return;
        const allList = safetyRecordsCache || readSafetyRecordsFromStorage();
        for (const grp of pending) {
            const branchRecords = allList.filter((r) => !r.ownerGroup || r.ownerGroup === grp);
            await pushBranchShardToCloud(grp, branchRecords);
        }
    }

    window.addEventListener('online', () => { flushPendingSafetyShards().catch(() => {}); });
    setTimeout(() => { flushPendingSafetyShards().catch(() => {}); }, 4500);

    function persistSafetyRecords(fullRecordsList, changedBranchGroup) {
        const tombstoneCutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
        safetyRecordsCache = (Array.isArray(fullRecordsList) ? fullRecordsList : []).filter((r) => {
            if (!r || !r.id) return false;
            if (!r._deleted) return true;
            const ts = Date.parse(r.updatedAt || '') || 0;
            return ts >= tombstoneCutoffMs;
        });
        const serialized = JSON.stringify(safetyRecordsCache);
        try {
            localStorage.setItem(STORAGE_KEY_SAFETY_RECORDS, serialized);
        } catch (e) {}

        const targetBranch = String(changedBranchGroup || getCurrentBranchGroupSafe() || 'กฟส.บึง').trim();
        const normalizedBranch = targetBranch === '__ADMIN_ALL__' ? 'กฟส.บึง' : targetBranch;
        const branchRecords = safetyRecordsCache.filter((r) => !r.ownerGroup || r.ownerGroup === normalizedBranch);
        pushBranchShardToCloud(normalizedBranch, branchRecords).catch(() => {});

        try {
            safetyBroadcast?.postMessage({ type: 'GRID_SAFETY_UPDATED', ts: Date.now() });
            const safeOrigin = window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
            if (window.PeaCore?.isEmbeddedIframe && window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'GRID_SAFETY_UPDATED', ts: Date.now() }, safeOrigin);
            }
            const leftFrame = document.getElementById('leftBrowserIframe');
            if (leftFrame?.contentWindow) {
                leftFrame.contentWindow.postMessage({ type: 'GRID_SAFETY_UPDATED', ts: Date.now() }, safeOrigin);
            }
        } catch (e) {}

        refreshAllSafetyEntryBadgesAndLayers();
    }

    function showSafetyToast(msg) {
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

    // ========================================================================
    // 3. STYLES & ACCESSIBLE MODALS (Frontend Design Compliant: Zero border-l-4, Tabular Nums)
    // ========================================================================
    function injectSafetyGuardStyles() {
        if (document.getElementById('peaGridSafetyStyles')) return;
        const st = document.createElement('style');
        st.id = 'peaGridSafetyStyles';
        st.textContent = `
            #peaGridSafetyModal { z-index: 1475 !important; }
            #peaSafetyMapPickBanner { z-index: 1485 !important; }
            #peaCriticalImpactAlertModal { z-index: 1520 !important; }
            .pea-safety-dir-scroll { max-height: 56dvh; }
            .pea-safety-popup-card { min-width: 230px; max-width: 280px; }
            .pea-safety-tabular { font-variant-numeric: tabular-nums; }
            .pea-safety-marker-pin {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                padding: 2px 7px;
                border-radius: 8px;
                font-family: 'Prompt', sans-serif;
                font-size: 10px;
                font-weight: 700;
                line-height: 1.2;
                white-space: nowrap;
                box-shadow: 0 3px 10px rgba(15, 23, 42, 0.28);
                border: 1.5px solid #ffffff;
                font-variant-numeric: tabular-nums;
            }
            .pea-safety-marker-vip {
                background: #be123c;
                color: #ffffff;
            }
            .pea-safety-marker-solar {
                background: #d97706;
                color: #ffffff;
            }
            body.scada-map-safety-picking #labeledInteractiveMap {
                cursor: crosshair !important;
            }
            .pea-safety-tablist {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
            }
            .pea-safety-tab-btn {
                min-width: 0;
                width: 100%;
                white-space: normal;
                overflow-wrap: break-word;
                text-align: center;
                line-height: 1.3;
                padding: 0.45rem 0.5rem;
                font-size: 11.5px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            @media (min-width: 640px) {
                .pea-safety-tablist {
                    display: inline-flex;
                    width: auto;
                }
                .pea-safety-tab-btn {
                    width: auto;
                    white-space: nowrap;
                    padding: 0.375rem 0.875rem;
                    font-size: 0.75rem;
                }
            }
            .pea-safety-header-vip {
                background: linear-gradient(135deg, #be123c 0%, #9f1239 48%, #312e81 100%);
                color: #ffffff;
            }
            .pea-safety-header-solar {
                background: linear-gradient(135deg, #c2410c 0%, #b45309 48%, #1e3a8a 100%);
                color: #ffffff;
            }
            .pea-safety-nav-strip {
                background: linear-gradient(90deg, #fff1f2 0%, #fffbeb 100%);
                border-bottom: 1px solid #fecdd3;
            }
            .pea-safety-tablist-vibrant {
                background: linear-gradient(90deg, #ffe4e6 0%, #fef3c7 100%);
                border: 1px solid #fda4af;
            }
            .pea-safety-tab-vip-active {
                background: linear-gradient(135deg, #e11d48 0%, #be123c 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(225, 29, 72, 0.28);
            }
            .pea-safety-tab-vip-idle {
                background: rgba(255, 255, 255, 0.72);
                color: #9f1239;
            }
            .pea-safety-tab-vip-idle:hover {
                background: #ffffff;
                color: #be123c;
            }
            .pea-safety-tab-solar-active {
                background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(234, 88, 12, 0.28);
            }
            .pea-safety-tab-solar-idle {
                background: rgba(255, 255, 255, 0.72);
                color: #9a3412;
            }
            .pea-safety-tab-solar-idle:hover {
                background: #ffffff;
                color: #c2410c;
            }
            .pea-safety-form-vip {
                background: linear-gradient(180deg, #fff1f2 0%, #f8fafc 100%);
                border: 1px solid #fecdd3;
            }
            .pea-safety-form-solar {
                background: linear-gradient(180deg, #fffbeb 0%, #f8fafc 100%);
                border: 1px solid #fde68a;
            }
            .pea-safety-btn-vip {
                background: linear-gradient(135deg, #e11d48 0%, #be123c 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(225, 29, 72, 0.25);
            }
            .pea-safety-btn-vip:hover {
                filter: brightness(1.06);
            }
            .pea-safety-btn-solar {
                background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(234, 88, 12, 0.25);
            }
            .pea-safety-btn-solar:hover {
                filter: brightness(1.06);
            }
            .pea-safety-btn-emerald {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff;
                box-shadow: 0 3px 10px rgba(5, 150, 105, 0.24);
            }
            .pea-safety-btn-emerald:hover {
                filter: brightness(1.06);
            }
            .pea-safety-btn-sky {
                background: linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%);
                color: #0369a1;
                border: 1px solid #7dd3fc;
            }
            .pea-safety-btn-sky:hover {
                background: #bae6fd;
                color: #075985;
            }
            .pea-safety-btn-indigo-soft {
                background: #eef2ff;
                color: #4338ca;
                border: 1px solid #c7d2fe;
            }
            .pea-safety-btn-indigo-soft:hover {
                background: #e0e7ff;
            }
            .pea-safety-btn-rose-soft {
                background: #ffe4e6;
                color: #be123c;
                border: 1px solid #fda4af;
            }
            .pea-safety-btn-rose-soft:hover {
                background: #fecdd3;
            }
            .pea-safety-filter-vip-idle {
                background: #fff1f2;
                color: #9f1239;
                border: 1px solid #fecdd3;
            }
            .pea-safety-filter-vip-idle:hover {
                background: #ffe4e6;
            }
            .pea-safety-filter-solar-idle {
                background: #fffbeb;
                color: #9a3412;
                border: 1px solid #fde68a;
            }
            .pea-safety-filter-solar-idle:hover {
                background: #fef3c7;
            }
            .pea-safety-empty-vip {
                background: linear-gradient(180deg, #fff1f2 0%, #eff6ff 100%);
                border: 1px dashed #fda4af;
            }
            .pea-safety-empty-solar {
                background: linear-gradient(180deg, #fffbeb 0%, #f0fdf4 100%);
                border: 1px dashed #fcd34d;
            }
        `;
        document.head.appendChild(st);
    }

    function ensureGridSafetyManagerModal() {
        if (document.getElementById('peaGridSafetyModal')) return;
        injectSafetyGuardStyles();

        const modal = document.createElement('div');
        modal.id = 'peaGridSafetyModal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaGridSafetyModalTitle');
        modal.className = 'fixed inset-0 bg-slate-950/75 hidden z-[1475] flex items-center justify-center p-2 sm:p-4';

        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92dvh] overflow-hidden border border-rose-200 flex flex-col text-slate-900">
                <div id="peaGridSafetyHeaderBar" class="pea-safety-header-vip px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 border-b border-rose-900/40 shrink-0">
                    <div class="min-w-0">
                        <h2 id="peaGridSafetyModalTitle" class="text-sm sm:text-base font-bold tracking-wide truncate text-white">ระบบเฝ้าระวังผู้ใช้ไฟวิกฤต และจุดขนานไฟ Solar / DG</h2>
                        <p class="text-[11px] text-amber-100 truncate">ผูกพิกัดผู้ป่วยเครื่องช่วยหายใจ โรงพยาบาล และโซลาร์เซลล์เข้ากับผังฟีดเดอร์และหม้อแปลง SCADA</p>
                    </div>
                    <button type="button" id="peaGridSafetyCloseBtn" aria-label="ปิดหน้าต่างจัดการผู้ใช้ไฟวิกฤตและโซลาร์" class="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/30 text-xs font-bold transition whitespace-nowrap shrink-0">ปิดหน้าต่าง</button>
                </div>

                <div class="pea-safety-nav-strip px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <div class="pea-safety-tablist pea-safety-tablist-vibrant items-center gap-1 p-1 rounded-xl" role="tablist" aria-label="เลือกหมวดฐานข้อมูลความปลอดภัย">
                        <button type="button" id="peaSafetyTabVipBtn" role="tab" aria-selected="true" class="pea-safety-tab-btn pea-safety-tab-vip-active rounded-lg font-bold transition">
                            <span>ผู้ใช้ไฟวิกฤต / <span class="whitespace-nowrap">เครื่องช่วยหายใจ (<span id="peaSafetyVipCountNum" class="pea-safety-tabular">0</span>)</span></span>
                        </button>
                        <button type="button" id="peaSafetyTabSolarBtn" role="tab" aria-selected="false" class="pea-safety-tab-btn pea-safety-tab-solar-idle rounded-lg font-bold transition">
                            <span>จุดขนานไฟ Solar/DG <span class="whitespace-nowrap">ระวังไฟย้อน (<span id="peaSafetySolarCountNum" class="pea-safety-tabular">0</span>)</span></span>
                        </button>
                    </div>

                    <div class="flex items-center gap-2 flex-wrap">
                        <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/90 border border-teal-200 text-xs font-bold text-teal-800 cursor-pointer select-none">
                            <input type="checkbox" id="peaSafetyLayerToggleChk" class="rounded border-teal-400 text-teal-600 focus:ring-teal-500" checked>
                            <span>แสดงหมุดบนแผนที่ SCADA</span>
                        </label>
                        <button type="button" id="peaSafetyOpenNewFormBtn" class="pea-safety-btn-emerald px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">+ เพิ่มรายการใหม่</button>
                    </div>
                </div>

                <div class="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <!-- Left / Form Column -->
                    <form id="peaGridSafetyForm" novalidate class="lg:col-span-5 p-4 rounded-xl pea-safety-form-vip space-y-3">
                        <div class="flex items-center justify-between gap-2 pb-2 border-b border-rose-200/70">
                            <h3 id="peaSafetyFormHeading" class="text-xs sm:text-sm font-bold text-rose-800">เพิ่มข้อมูลผู้ใช้ไฟวิกฤต / เครื่องช่วยหายใจ</h3>
                            <button type="button" id="peaSafetyResetFormBtn" class="pea-safety-btn-indigo-soft px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">ล้างฟอร์ม</button>
                        </div>

                        <div id="peaSafetyFormErrorBox" role="alert" class="hidden p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold"></div>

                        <input type="hidden" id="peaSafetyRecordIdInput" value="">
                        <input type="hidden" id="peaSafetyRecordKindInput" value="critical_vip">

                        <div>
                            <label for="peaSafetyCategorySelect" class="block text-xs font-bold text-indigo-900 mb-1">ประเภทกลุ่มเป้าหมาย</label>
                            <select id="peaSafetyCategorySelect" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-bold text-slate-900"></select>
                        </div>

                        <div>
                            <label for="peaSafetyNameInput" id="peaSafetyNameLabel" class="block text-xs font-bold text-rose-900 mb-1">ชื่อผู้ป่วย / โรงพยาบาล / สถานที่สำคัญ *</label>
                            <input type="text" id="peaSafetyNameInput" required placeholder="เช่น บ้านนายสมศักดิ์ (ผู้ป่วยเครื่องช่วยหายใจ)" class="w-full px-3 py-2 rounded-lg border border-rose-200 bg-white text-xs font-medium text-slate-900">
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label for="peaSafetyLinkedPinSelect" class="block text-xs font-bold text-teal-800 mb-1">ผูกหม้อแปลง / หมุด SCADA</label>
                                <select id="peaSafetyLinkedPinSelect" class="w-full px-2.5 py-2 rounded-lg border border-teal-200 bg-white text-xs font-semibold text-slate-800">
                                    <option value="">-- ไม่ผูกหมุดเฉพาะเจาะจง --</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaSafetyFeederInput" class="block text-xs font-bold text-blue-800 mb-1">รหัสวงจร / ฟีดเดอร์ (Feeder)</label>
                                <input type="text" id="peaSafetyFeederInput" placeholder="เช่น F1 หรือ BNG6" class="w-full px-3 py-2 rounded-lg border border-blue-200 bg-white text-xs font-bold text-blue-900 uppercase pea-safety-tabular">
                            </div>
                        </div>

                        <!-- Conditional Fields for Critical / Life-Support -->
                        <div id="peaSafetyVipFieldsWrap" class="space-y-2.5">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label for="peaSafetyPhoneInput" class="block text-xs font-bold text-rose-700 mb-1">เบอร์โทรฉุกเฉินหลัก *</label>
                                    <input type="tel" id="peaSafetyPhoneInput" placeholder="เช่น 081-234-5678" class="w-full px-3 py-2 rounded-lg border border-rose-300 bg-white text-xs font-bold text-slate-900 pea-safety-tabular">
                                </div>
                                <div>
                                    <label for="peaSafetyBackupHoursInput" class="block text-xs font-bold text-teal-800 mb-1">แบตเตอรี่/ไฟสำรอง (ชั่วโมง)</label>
                                    <input type="number" id="peaSafetyBackupHoursInput" min="0" step="0.5" placeholder="เช่น 2" class="w-full px-3 py-2 rounded-lg border border-teal-200 bg-white text-xs font-semibold text-slate-900 pea-safety-tabular">
                                </div>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                                <div>
                                    <label for="peaSafetySecondaryPhoneInput" class="block text-xs font-bold text-indigo-800 mb-1">เบอร์โทรสำรอง / ญาติผู้ดูแล</label>
                                    <input type="tel" id="peaSafetySecondaryPhoneInput" placeholder="ไม่บังคับ" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 pea-safety-tabular">
                                </div>
                                <label class="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50/80 border border-rose-200 text-xs font-bold text-rose-900 cursor-pointer">
                                    <input type="checkbox" id="peaSafetyNeedsGenChk" class="rounded border-rose-400 text-rose-600 focus:ring-rose-500">
                                    <span>ต้องการรถไฟสำรองด่วน</span>
                                </label>
                            </div>
                        </div>

                        <!-- Conditional Fields for Solar / DG Backfeed -->
                        <div id="peaSafetySolarFieldsWrap" class="hidden space-y-2.5">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label for="peaSafetyCapacityKwInput" class="block text-xs font-bold text-amber-900 mb-1">ขนาดติดตั้ง (kW)</label>
                                    <input type="number" id="peaSafetyCapacityKwInput" min="0" step="0.1" placeholder="เช่น 15 หรือ 500" class="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs font-bold text-amber-950 pea-safety-tabular">
                                </div>
                                <div>
                                    <label for="peaSafetySolarPhoneInput" class="block text-xs font-bold text-teal-800 mb-1">เบอร์ติดต่อช่าง/เจ้าของ</label>
                                    <input type="tel" id="peaSafetySolarPhoneInput" placeholder="เช่น 089-123-4567" class="w-full px-3 py-2 rounded-lg border border-teal-200 bg-white text-xs font-medium text-slate-900 pea-safety-tabular">
                                </div>
                            </div>
                            <div>
                                <label for="peaSafetyInverterInput" class="block text-xs font-bold text-amber-900 mb-1">จุดปลดขนาน / ระบบป้องกันไฟย้อน</label>
                                <input type="text" id="peaSafetyInverterInput" placeholder="เช่น เบรกเกอร์ตู้ MDB อาคาร 1 / Hybrid Inverter มีแบตเตอรี่" class="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs font-medium text-slate-900">
                            </div>
                        </div>

                        <div class="space-y-2 rounded-xl bg-white/80 border border-sky-200 p-2.5">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <label for="peaSafetyGpsSmartInput" class="block text-xs font-bold text-sky-900">พิกัด GPS / วางลิงก์ Google Maps (แปลงอัตโนมัติ)</label>
                                <button type="button" id="peaSafetyCurrentGpsBtn" class="pea-safety-btn-sky px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap">ดึงพิกัดมือถือ</button>
                            </div>
                            <input type="text" id="peaSafetyGpsSmartInput" placeholder="วางพิกัด Lat, Long หรือลิงก์ Google Maps / maps.app.goo.gl / DMS..." class="w-full px-3 py-2 rounded-lg border border-sky-300 bg-white text-xs font-medium text-slate-900 focus:border-sky-500">
                            <p id="peaSafetyGpsResolveStatus" class="text-[11px] font-medium text-sky-800">วางลิงก์แผนที่หรือพิกัดได้ทั้งช่องนี้ และช่องละติจูด/ลองจิจูดด้านล่าง</p>

                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
                                <div>
                                    <label for="peaSafetyCaInput" class="block text-xs font-bold text-indigo-800 mb-1">หมายเลขผู้ใช้ไฟ (CA)</label>
                                    <input type="text" id="peaSafetyCaInput" placeholder="เช่น 020012345678" class="w-full px-2.5 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 pea-safety-tabular">
                                </div>
                                <div>
                                    <label for="peaSafetyLatInput" class="block text-xs font-bold text-sky-800 mb-1">ละติจูด (Lat)</label>
                                    <input type="text" id="peaSafetyLatInput" placeholder="13.123456 หรือวางลิงก์" class="w-full px-2.5 py-2 rounded-lg border border-sky-200 bg-white text-xs font-medium text-slate-900 pea-safety-tabular">
                                </div>
                                <div>
                                    <label for="peaSafetyLonInput" class="block text-xs font-bold text-sky-800 mb-1">ลองจิจูด (Lon)</label>
                                    <input type="text" id="peaSafetyLonInput" placeholder="101.012345 หรือวางลิงก์" class="w-full px-2.5 py-2 rounded-lg border border-sky-200 bg-white text-xs font-medium text-slate-900 pea-safety-tabular">
                                </div>
                            </div>

                            <div id="peaSafetyMapPreviewBox" class="hidden rounded-xl overflow-hidden border border-slate-300 shadow-sm bg-slate-100">
                                <div class="bg-slate-800 text-white text-[11px] px-3 py-1.5 flex items-center justify-between gap-2">
                                    <span id="peaSafetyMapPreviewLabel" class="font-semibold truncate pea-safety-tabular">พิกัดแผนที่</span>
                                    <a id="peaSafetyMapExternalLink" href="#" target="_blank" rel="noopener noreferrer" class="text-sky-300 hover:text-white underline font-bold whitespace-nowrap shrink-0">เปิดแอป Maps ↗</a>
                                </div>
                                <iframe id="peaSafetyMapPreviewIframe" title="พรีวิวแผนที่พิกัดเฝ้าระวัง" class="w-full h-36 border-0 bg-slate-100" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>
                            </div>
                        </div>

                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <button type="button" id="peaSafetyMapPickBtn" class="hidden pea-safety-btn-sky px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">จิ้มเลือกพิกัดบนแผนที่ SCADA</button>
                            <span id="peaSafetyLinkedPinHint" class="text-[11px] font-medium text-teal-800">เลือกหม้อแปลงเพื่อดึงวงจรและพิกัดอัตโนมัติ</span>
                        </div>

                        <div>
                            <label for="peaSafetyNoteInput" class="block text-xs font-bold text-indigo-900 mb-1">จุดสังเกตหน้างาน / คำแนะนำเพิ่มเติม</label>
                            <textarea id="peaSafetyNoteInput" rows="2" placeholder="ระบุซอย จุดตั้งตู้สวิตช์ หรือเงื่อนไขแจ้งเตือนล่วงหน้า..." class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 resize-y"></textarea>
                        </div>

                        <div class="pt-1 flex items-center gap-2">
                            <button type="submit" id="peaSafetySubmitBtn" class="pea-safety-btn-vip flex-1 min-h-[42px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition">บันทึกเข้าระบบเฝ้าระวัง</button>
                        </div>
                    </form>

                    <!-- Right / Directory & Filter Column -->
                    <div class="lg:col-span-7 space-y-2.5 min-w-0">
                        <div class="space-y-2">
                            <input type="search" id="peaSafetySearchInput" aria-label="ค้นหาชื่อ เบอร์โทร หรือวงจร" placeholder="ค้นหาชื่อผู้ป่วย / โรงงานโซลาร์ / วงจร / หม้อแปลง..." class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 focus:border-indigo-500">
                            <div id="peaSafetySubFilterBar" class="flex items-center gap-1.5 flex-wrap" role="group" aria-label="กรองตามประเภทย่อย"></div>
                        </div>

                        <div id="peaSafetyDirectoryList" class="pea-safety-dir-scroll space-y-2 overflow-y-auto pr-1"></div>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.addEventListener('click', (ev) => {
            if (ev.target === modal) closePeaGridSafetyModal();
        });
        document.getElementById('peaGridSafetyCloseBtn')?.addEventListener('click', closePeaGridSafetyModal);
        document.getElementById('peaSafetyTabVipBtn')?.addEventListener('click', () => switchGridSafetyTab('critical_vip'));
        document.getElementById('peaSafetyTabSolarBtn')?.addEventListener('click', () => switchGridSafetyTab('solar_dg'));
        document.getElementById('peaSafetyOpenNewFormBtn')?.addEventListener('click', () => {
            resetGridSafetyForm(activeManagerTab);
            document.getElementById('peaSafetyNameInput')?.focus();
        });
        document.getElementById('peaSafetyResetFormBtn')?.addEventListener('click', () => resetGridSafetyForm(activeManagerTab));
        document.getElementById('peaSafetyLayerToggleChk')?.addEventListener('change', (ev) => {
            showMapMarkersLayer = Boolean(ev.target.checked);
            localStorage.setItem('elec_grid_safety_layer_visible', showMapMarkersLayer ? 'true' : 'false');
            renderSafetyMarkersOnScadaMap();
        });
        document.getElementById('peaSafetySearchInput')?.addEventListener('input', (ev) => {
            activeSearchQuery = String(ev.target.value || '').trim();
            renderGridSafetyDirectoryList();
        });
        document.getElementById('peaSafetyLinkedPinSelect')?.addEventListener('change', (ev) => {
            onSafetyLinkedPinChange(ev.target.value);
        });
        document.getElementById('peaSafetyMapPickBtn')?.addEventListener('click', startSafetyMapCoordinatePick);
        document.getElementById('peaSafetyCurrentGpsBtn')?.addEventListener('click', fillSafetyCurrentDeviceGps);
        bindSafetyUniversalCoordinateInputs();
        document.getElementById('peaGridSafetyForm')?.addEventListener('submit', handleGridSafetyFormSubmit);
    }

    function ensureCriticalImpactAlertModal() {
        if (document.getElementById('peaCriticalImpactAlertModal')) return;
        injectSafetyGuardStyles();

        const modal = document.createElement('div');
        modal.id = 'peaCriticalImpactAlertModal';
        modal.setAttribute('role', 'alertdialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaCriticalAlertHeading');
        modal.className = 'fixed inset-0 bg-slate-950/80 hidden z-[1520] flex items-center justify-center p-3 sm:p-5';

        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90dvh] overflow-hidden border border-slate-200 flex flex-col text-slate-900">
                <div id="peaCriticalAlertHeaderBar" class="px-5 py-3.5 bg-rose-700 text-white flex items-center justify-between gap-3 shrink-0">
                    <div class="min-w-0">
                        <h2 id="peaCriticalAlertHeading" class="text-sm sm:text-base font-bold truncate">แจ้งเตือนผู้ใช้ไฟวิกฤต และระวังไฟย้อนกลับ</h2>
                        <p id="peaCriticalAlertContextSub" class="text-xs text-rose-100 truncate"></p>
                    </div>
                    <button type="button" id="peaCriticalAlertCloseTopBtn" aria-label="ปิดหน้าต่างแจ้งเตือนฉุกเฉิน" class="px-3 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-white text-xs font-semibold transition shrink-0">ปิด</button>
                </div>

                <div id="peaCriticalAlertBody" class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs"></div>

                <div class="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div class="flex items-center gap-2 flex-wrap">
                        <button type="button" id="peaCriticalCopyLineBtn" class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition whitespace-nowrap">คัดลอกรายชื่อส่ง LINE</button>
                        <button type="button" id="peaCriticalOpenManagerBtn" class="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold transition whitespace-nowrap">จัดการฐานข้อมูล</button>
                    </div>
                    <button type="button" id="peaCriticalAcknowledgeBtn" class="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition whitespace-nowrap">รับทราบคำเตือนแล้ว</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        const closeAlert = () => modal.classList.add('hidden');
        modal.addEventListener('click', (ev) => { if (ev.target === modal) closeAlert(); });
        document.getElementById('peaCriticalAlertCloseTopBtn')?.addEventListener('click', closeAlert);
        document.getElementById('peaCriticalAcknowledgeBtn')?.addEventListener('click', closeAlert);
        document.getElementById('peaCriticalOpenManagerBtn')?.addEventListener('click', () => {
            closeAlert();
            openPeaGridSafetyModal();
        });
        document.getElementById('peaCriticalCopyLineBtn')?.addEventListener('click', async () => {
            if (!currentDisplayedImpact) return;
            const summary = formatImpactClipboardSummary(currentDisplayedImpact, currentDisplayedContextTitle);
            try {
                await navigator.clipboard.writeText(summary);
                showSafetyToast('คัดลอกรายชื่อแจ้งเตือนและคำเตือนไฟย้อนสำหรับส่ง LINE เรียบร้อยแล้ว');
            } catch (e) {
                showSafetyToast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาตรวจสอบสิทธิ์คลิปบอร์ด');
            }
        });
    }

    // ========================================================================
    // 4. MODAL FORM, DIRECTORY RENDERING & MAP PICKER
    // ========================================================================
    function populateCategoryOptions(kind, selectedKey) {
        const sel = document.getElementById('peaSafetyCategorySelect');
        if (!sel) return;
        const metaObj = kind === 'solar_dg' ? SOLAR_CATEGORY_META : VIP_CATEGORY_META;
        sel.innerHTML = Object.values(metaObj)
            .map((m) => `<option value="${escapeHtmlSafe(m.key)}" ${m.key === selectedKey ? 'selected' : ''}>${escapeHtmlSafe(m.label)}</option>`)
            .join('');
    }

    function populateScadaPinOptions(selectedPinId) {
        const sel = document.getElementById('peaSafetyLinkedPinSelect');
        if (!sel) return;
        const pins = getLiveScadaPinsSafe();
        const sorted = [...pins].sort((a, b) => {
            const aTr = String(a?.scadaNode?.t || '') === 'TR' ? 0 : 1;
            const bTr = String(b?.scadaNode?.t || '') === 'TR' ? 0 : 1;
            if (aTr !== bTr) return aTr - bTr;
            return String(a?.name || '').localeCompare(String(b?.name || ''), 'th');
        });
        const opts = ['<option value="">-- ไม่ผูกหมุดเฉพาะเจาะจง (ผูกทั้งวงจร/พิกัด) --</option>'];
        for (const p of sorted) {
            if (!p || !p.id) continue;
            const eqT = p?.scadaNode?.t || 'PIN';
            const fd = p?.scadaNode?.fd ? ` [${p.scadaNode.fd}]` : '';
            const label = `${eqT === 'TR' ? 'หม้อแปลง' : eqT} • ${p.name || p.id}${fd}`;
            opts.push(`<option value="${escapeHtmlSafe(p.id)}" ${String(p.id) === String(selectedPinId || '') ? 'selected' : ''}>${escapeHtmlSafe(label)}</option>`);
        }
        sel.innerHTML = opts.join('');
    }

    function onSafetyLinkedPinChange(pinId) {
        const hintEl = document.getElementById('peaSafetyLinkedPinHint');
        if (!pinId) {
            if (hintEl) hintEl.textContent = 'ไม่ได้ผูกหมุดเฉพาะเจาะจง ระบบจะตรวจสอบจากรหัสวงจร (Feeder) และกรอบพิกัด';
            return;
        }
        const pins = getLiveScadaPinsSafe();
        const target = pins.find((p) => String(p?.id) === String(pinId));
        if (!target) return;

        const fdInput = document.getElementById('peaSafetyFeederInput');
        const latInput = document.getElementById('peaSafetyLatInput');
        const lonInput = document.getElementById('peaSafetyLonInput');

        // Resolve feeder from pin or live topology primarySource
        let resolvedFd = target?.scadaNode?.fd || '';
        if (!resolvedFd) {
            try {
                const st = getScadaHooksSafe()?.getInternalState?.();
                const nState = st?.cachedTopology?.nodeStates?.get(target.id);
                resolvedFd = nState?.primarySource?.feeder || '';
            } catch (e) {}
        }
        if (resolvedFd && fdInput && !fdInput.value.trim()) {
            fdInput.value = String(resolvedFd).trim().toUpperCase();
        }
        const tLat = parseFiniteValOrNull(target.lat);
        const tLon = parseFiniteValOrNull(target.lon);
        if (latInput && !latInput.value.trim() && tLat !== null) {
            latInput.value = tLat.toFixed(6);
        }
        if (lonInput && !lonInput.value.trim() && tLon !== null) {
            lonInput.value = tLon.toFixed(6);
        }
        syncSafetyMapPreviewFromCurrentInputs();
        if (hintEl) {
            hintEl.textContent = `ผูกกับ "${target.name}"${resolvedFd ? ` (วงจร ${resolvedFd})` : ''} เรียบร้อย`;
        }
    }

    let safetyCoordResolveSeq = 0;
    let safetyCoordDebounceTimer = null;
    const SAFETY_SHORT_URL_CACHE_KEY = 'elec_short_map_url_cache_v1';

    function setSafetyGpsResolveStatus(text, tone = 'info') {
        const el = document.getElementById('peaSafetyGpsResolveStatus');
        if (!el) return;
        el.textContent =
            text || 'วางลิงก์แผนที่หรือพิกัดได้ทั้งช่องนี้ และช่องละติจูด/ลองจิจูดด้านล่าง';
        if (tone === 'ok') {
            el.className = 'text-[11px] font-bold text-emerald-700';
        } else if (tone === 'warn') {
            el.className = 'text-[11px] font-bold text-rose-700';
        } else if (tone === 'loading') {
            el.className = 'text-[11px] font-bold text-amber-700';
        } else {
            el.className = 'text-[11px] font-medium text-sky-800';
        }
    }

    function renderSafetyInlineMapPreview(coords) {
        const box = document.getElementById('peaSafetyMapPreviewBox');
        const lbl = document.getElementById('peaSafetyMapPreviewLabel');
        const ext = document.getElementById('peaSafetyMapExternalLink');
        const iframe = document.getElementById('peaSafetyMapPreviewIframe');
        if (!box || !iframe) return;

        if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lon)) {
            box.classList.add('hidden');
            iframe.removeAttribute('data-cur-embed');
            if (iframe.getAttribute('src')) iframe.setAttribute('src', '');
            return;
        }

        const latStr = Number(coords.lat).toFixed(6);
        const lonStr = Number(coords.lon).toFixed(6);
        const embedUrl = `https://www.google.com/maps?q=${latStr},${lonStr}&hl=th&z=16&output=embed`;
        const directUrl = `https://www.google.com/maps?q=${latStr},${lonStr}`;
        if (lbl) lbl.textContent = `พิกัด: ${latStr}, ${lonStr}`;
        if (ext) ext.href = directUrl;
        if (iframe.getAttribute('data-cur-embed') !== embedUrl) {
            iframe.setAttribute('data-cur-embed', embedUrl);
            iframe.src = embedUrl;
        }
        box.classList.remove('hidden');
    }

    function applyResolvedCoordsToSafetyForm(coords, sourceFieldId = '', normalizeAllFields = true) {
        if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lon)) return;
        const latStr = Number(coords.lat).toFixed(6);
        const lonStr = Number(coords.lon).toFixed(6);
        const latEl = document.getElementById('peaSafetyLatInput');
        const lonEl = document.getElementById('peaSafetyLonInput');
        const smartEl = document.getElementById('peaSafetyGpsSmartInput');

        if (latEl && (normalizeAllFields || sourceFieldId !== 'peaSafetyLatInput')) latEl.value = latStr;
        if (lonEl && (normalizeAllFields || sourceFieldId !== 'peaSafetyLonInput')) lonEl.value = lonStr;
        if (smartEl && (normalizeAllFields || sourceFieldId !== 'peaSafetyGpsSmartInput')) {
            smartEl.value = `${latStr}, ${lonStr}`;
        }
        setSafetyFormError('');
        setSafetyGpsResolveStatus(`แปลงพิกัดสำเร็จ: ${latStr}, ${lonStr}`, 'ok');
        renderSafetyInlineMapPreview({ lat: Number(latStr), lon: Number(lonStr) });
    }

    function syncSafetyMapPreviewFromCurrentInputs() {
        const latVal = String(document.getElementById('peaSafetyLatInput')?.value || '').trim();
        const lonVal = String(document.getElementById('peaSafetyLonInput')?.value || '').trim();
        const smartVal = String(document.getElementById('peaSafetyGpsSmartInput')?.value || '').trim();
        if (!latVal && !lonVal && !smartVal) {
            renderSafetyInlineMapPreview(null);
            setSafetyGpsResolveStatus('');
            return null;
        }
        const pair =
            (latVal && lonVal ? parseUniversalSafetyCoords(`${latVal}, ${lonVal}`) : null) ||
            parseUniversalSafetyCoords(smartVal) ||
            parseUniversalSafetyCoords(latVal) ||
            parseUniversalSafetyCoords(lonVal);
        if (pair) {
            renderSafetyInlineMapPreview(pair);
            return pair;
        }
        if (latVal && lonVal) {
            const sLa = parseSingleCoordinateValue(latVal, 'lon');
            const sLo = parseSingleCoordinateValue(lonVal, 'lon');
            const norm = sLa !== null && sLo !== null ? normalizeSafetyLatLonPair(sLa, sLo, true) : null;
            if (norm) {
                renderSafetyInlineMapPreview(norm);
                return norm;
            }
        }
        renderSafetyInlineMapPreview(null);
        return null;
    }

    async function resolveSafetyCoordsUniversalAsync(rawText) {
        const direct = parseUniversalSafetyCoords(rawText);
        if (direct) return direct;

        const shortUrl = extractShortOrMapUrlCandidate(rawText);
        if (!shortUrl) return null;

        const cacheKey = shortUrl.split('?')[0];
        let localCache = {};
        try {
            localCache = JSON.parse(localStorage.getItem(SAFETY_SHORT_URL_CACHE_KEY) || '{}') || {};
            if (localCache[cacheKey]?.lat && localCache[cacheKey]?.lon) {
                const cachedPair = normalizeSafetyLatLonPair(localCache[cacheKey].lat, localCache[cacheKey].lon, true);
                if (cachedPair) return cachedPair;
            }
        } catch (e) {}

        const saveCacheAndReturn = (pair) => {
            if (!pair) return null;
            try {
                localCache[cacheKey] = pair;
                const trimmed = Object.fromEntries(Object.entries(localCache).slice(-250));
                localStorage.setItem(SAFETY_SHORT_URL_CACHE_KEY, JSON.stringify(trimmed));
            } catch (e) {}
            return pair;
        };

        let expandedPlaceQuery = extractPlaceNameFromMapsUrlPure(shortUrl);

        // 1. Shared Core resolver (same engine as หน้ารับแจ้งไฟฟ้าขัดข้อง)
        const coreResolver =
            typeof window.resolveGoogleShortLinkUniversal === 'function'
                ? window.resolveGoogleShortLinkUniversal
                : typeof window.PeaCore?.resolveGoogleShortLinkUniversal === 'function'
                ? window.PeaCore.resolveGoogleShortLinkUniversal
                : null;
        if (coreResolver) {
            try {
                const coreRes = await coreResolver(shortUrl);
                if (coreRes && Number.isFinite(Number(coreRes.lat)) && Number.isFinite(Number(coreRes.lon))) {
                    const pair = normalizeSafetyLatLonPair(coreRes.lat, coreRes.lon, true);
                    if (pair) return saveCacheAndReturn(pair);
                }
            } catch (e) {}
        }

        // 2. Same-origin /api/public-radar short-link proxy (when server backend is running)
        const activeGroup = getCurrentBranchGroupSafe();
        const reqGroup = activeGroup === '__ADMIN_ALL__' ? 'กฟส.บึง' : activeGroup;
        try {
            const pRes = await fetch('./api/public-radar', {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'resolveShortUrl', group: reqGroup, url: shortUrl })
            });
            if (pRes.ok) {
                const pJson = await pRes.json().catch(() => null);
                if (pJson) {
                    const pair =
                        (pJson.lat !== undefined && pJson.lon !== undefined
                            ? normalizeSafetyLatLonPair(pJson.lat, pJson.lon, true)
                            : null) ||
                        parseUniversalSafetyCoords(pJson.resolvedUrl || pJson.url || pJson.html || '');
                    if (pair) return saveCacheAndReturn(pair);
                    if (!expandedPlaceQuery && (pJson.resolvedUrl || pJson.url)) {
                        expandedPlaceQuery = extractPlaceNameFromMapsUrlPure(pJson.resolvedUrl || pJson.url);
                    }
                }
            }
        } catch (e) {}

        // 3. Direct Google Apps Script branch endpoint (works on static GitHub Pages)
        try {
            const gasUrl = typeof resolveSafetyCloudApiUrl === 'function' ? resolveSafetyCloudApiUrl(reqGroup) : '';
            if (gasUrl) {
                const gRes = await fetch(gasUrl, {
                    method: 'POST',
                    redirect: 'follow',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ action: 'resolveShortUrl', group: reqGroup, url: shortUrl })
                });
                if (gRes.ok) {
                    const gJson = await gRes.json().catch(() => null);
                    if (gJson) {
                        const pair =
                            (gJson.lat !== undefined && gJson.lon !== undefined
                                ? normalizeSafetyLatLonPair(gJson.lat, gJson.lon, true)
                                : null) ||
                            parseUniversalSafetyCoords(gJson.resolvedUrl || gJson.url || gJson.html || '');
                        if (pair) return saveCacheAndReturn(pair);
                        if (!expandedPlaceQuery && (gJson.resolvedUrl || gJson.url)) {
                            expandedPlaceQuery = extractPlaceNameFromMapsUrlPure(gJson.resolvedUrl || gJson.url);
                        }
                    }
                }
            }
        } catch (e) {}

        // 4. unshorten.me fallback
        try {
            const uRes = await fetch(`https://unshorten.me/json/${encodeURIComponent(shortUrl)}`);
            if (uRes.ok) {
                const uJson = await uRes.json().catch(() => null);
                const resolvedUrl = uJson?.resolved_url || '';
                if (resolvedUrl) {
                    const pair = parseUniversalSafetyCoords(resolvedUrl);
                    if (pair) return saveCacheAndReturn(pair);
                    if (!expandedPlaceQuery) {
                        expandedPlaceQuery = extractPlaceNameFromMapsUrlPure(resolvedUrl);
                    }
                }
            }
        } catch (e) {}

        // 5. Named place URL fallback via OpenStreetMap Nominatim
        if (expandedPlaceQuery) {
            try {
                const nRes = await fetch(
                    `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=th&accept-language=th&q=${encodeURIComponent(expandedPlaceQuery)}`
                );
                if (nRes.ok) {
                    const nArr = await nRes.json().catch(() => []);
                    if (Array.isArray(nArr) && nArr[0]?.lat && nArr[0]?.lon) {
                        const pair = normalizeSafetyLatLonPair(nArr[0].lat, nArr[0].lon, true);
                        if (pair) return saveCacheAndReturn(pair);
                    }
                }
            } catch (e) {}
        }

        return null;
    }

    function handleSafetyCoordinateFieldChange(fieldId, immediate = false) {
        clearTimeout(safetyCoordDebounceTimer);
        const el = document.getElementById(fieldId);
        const raw = String(el?.value || '').trim();

        if (!raw) {
            syncSafetyMapPreviewFromCurrentInputs();
            return;
        }

        const directPair = parseUniversalSafetyCoords(raw);
        if (directPair) {
            safetyCoordResolveSeq++;
            const hasSpecialOrLinkSyntax =
                immediate ||
                isLikelyUnresolvedMapLink(raw) ||
                /(?:[°º˚]|องศา|ละติจูด|ลติจูด|ลติจุด|ลองจิจูด|ลองติจูด|ลองติจุด|lat|lon|lng|geo:)/i.test(raw);
            if (hasSpecialOrLinkSyntax) {
                applyResolvedCoordsToSafetyForm(directPair, fieldId, true);
            } else if (fieldId === 'peaSafetyGpsSmartInput') {
                applyResolvedCoordsToSafetyForm(directPair, fieldId, false);
            } else {
                renderSafetyInlineMapPreview(directPair);
                setSafetyGpsResolveStatus(`แปลงพิกัดสำเร็จ: ${directPair.lat.toFixed(6)}, ${directPair.lon.toFixed(6)}`, 'ok');
                safetyCoordDebounceTimer = setTimeout(() => {
                    applyResolvedCoordsToSafetyForm(directPair, fieldId, true);
                }, 420);
            }
            return;
        }

        if (isLikelyUnresolvedMapLink(raw)) {
            const mySeq = ++safetyCoordResolveSeq;
            setSafetyGpsResolveStatus('กำลังแปลงลิงก์แผนที่อัตโนมัติ...', 'loading');
            const runResolve = async () => {
                const resolved = await resolveSafetyCoordsUniversalAsync(raw);
                if (mySeq !== safetyCoordResolveSeq) return;
                if (resolved) {
                    applyResolvedCoordsToSafetyForm(resolved, fieldId, true);
                    showSafetyToast(`แปลงลิงก์แผนที่เป็นพิกัด ${resolved.lat}, ${resolved.lon} แล้ว`);
                } else {
                    setSafetyGpsResolveStatus('ไม่สามารถคลายลิงก์นี้ได้ กรุณาเปิดลิงก์ใน Maps แล้วคัดลอกพิกัดมาวาง', 'warn');
                }
            };
            if (immediate) {
                runResolve();
            } else {
                safetyCoordDebounceTimer = setTimeout(runResolve, 320);
            }
            return;
        }

        const combined = syncSafetyMapPreviewFromCurrentInputs();
        if (combined) {
            setSafetyGpsResolveStatus(`พิกัดพร้อมใช้งาน: ${combined.lat.toFixed(6)}, ${combined.lon.toFixed(6)}`, 'ok');
        } else {
            setSafetyGpsResolveStatus('');
        }
    }

    function bindSafetyUniversalCoordinateInputs() {
        const fieldIds = ['peaSafetyGpsSmartInput', 'peaSafetyLatInput', 'peaSafetyLonInput'];
        fieldIds.forEach((fid) => {
            const inp = document.getElementById(fid);
            if (!inp || inp.dataset.peaUniversalGpsBound === '1') return;
            inp.dataset.peaUniversalGpsBound = '1';

            inp.addEventListener('paste', () => {
                setTimeout(() => handleSafetyCoordinateFieldChange(fid, true), 20);
            });
            inp.addEventListener('input', (ev) => {
                const isPasteLike =
                    ev &&
                    (ev.inputType === 'insertFromPaste' ||
                        ev.inputType === 'insertFromDrop' ||
                        ev.inputType === 'insertReplacementText');
                handleSafetyCoordinateFieldChange(fid, Boolean(isPasteLike));
            });
            inp.addEventListener('blur', () => {
                clearTimeout(safetyCoordDebounceTimer);
                const curVal = String(inp?.value || '').trim();
                const directOnBlur = curVal ? parseUniversalSafetyCoords(curVal) : null;
                if (directOnBlur) {
                    applyResolvedCoordsToSafetyForm(directOnBlur, fid, true);
                    return;
                }
                if (fid === 'peaSafetyLatInput' || fid === 'peaSafetyLonInput') {
                    const latEl = document.getElementById('peaSafetyLatInput');
                    const lonEl = document.getElementById('peaSafetyLonInput');
                    const latVal = String(latEl?.value || '').trim();
                    const lonVal = String(lonEl?.value || '').trim();
                    if (latVal && lonVal && !isLikelyUnresolvedMapLink(latVal) && !isLikelyUnresolvedMapLink(lonVal)) {
                        const sLa = parseSingleCoordinateValue(latVal, 'lon');
                        const sLo = parseSingleCoordinateValue(lonVal, 'lon');
                        const norm = sLa !== null && sLo !== null ? normalizeSafetyLatLonPair(sLa, sLo, true) : null;
                        if (norm) {
                            applyResolvedCoordsToSafetyForm(norm, fid, true);
                        }
                    }
                }
            });
        });
    }

    function fillSafetyCurrentDeviceGps() {
        if (isViewerReadonlySafe()) {
            showSafetyToast('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถดึงพิกัดแก้ไขข้อมูลได้');
            return;
        }
        if (!navigator.geolocation) {
            showSafetyToast('เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS');
            return;
        }
        setSafetyGpsResolveStatus('กำลังดึงพิกัด GPS ปัจจุบันจากอุปกรณ์...', 'loading');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const pair = normalizeSafetyLatLonPair(pos.coords.latitude, pos.coords.longitude, false);
                if (pair) {
                    applyResolvedCoordsToSafetyForm(pair, '');
                    showSafetyToast(`ดึงพิกัดปัจจุบัน ${pair.lat}, ${pair.lon} สำเร็จ`);
                }
            },
            () => {
                if (window.lastKnownTechCoords?.lat && window.lastKnownTechCoords?.lon) {
                    const fallback = normalizeSafetyLatLonPair(
                        window.lastKnownTechCoords.lat,
                        window.lastKnownTechCoords.lon,
                        false
                    );
                    if (fallback) {
                        applyResolvedCoordsToSafetyForm(fallback, '');
                        showSafetyToast('ใช้พิกัด GPS ล่าสุดของเครื่องเรียบร้อยแล้ว');
                        return;
                    }
                }
                setSafetyGpsResolveStatus('ไม่สามารถดึงพิกัดมือถือได้ กรุณาเปิด Location หรือวางลิงก์ Google Maps', 'warn');
                showSafetyToast('ไม่สามารถดึงพิกัดได้ กรุณาเปิดสิทธิ์ Location ในอุปกรณ์');
            },
            { enableHighAccuracy: true, timeout: 8000 }
        );
    }

    function setSafetyFormError(msg) {
        const box = document.getElementById('peaSafetyFormErrorBox');
        if (!box) return;
        if (!msg) {
            box.textContent = '';
            box.classList.add('hidden');
        } else {
            box.textContent = msg;
            box.classList.remove('hidden');
        }
    }

    function resetGridSafetyForm(kind, prefill = null) {
        safetyCoordResolveSeq++;
        clearTimeout(safetyCoordDebounceTimer);
        const targetKind = kind === 'solar_dg' ? 'solar_dg' : 'critical_vip';
        editingRecordId = prefill?.id ? String(prefill.id) : '';
        setSafetyFormError('');

        const idEl = document.getElementById('peaSafetyRecordIdInput');
        const kindEl = document.getElementById('peaSafetyRecordKindInput');
        const headingEl = document.getElementById('peaSafetyFormHeading');
        const nameLbl = document.getElementById('peaSafetyNameLabel');
        const nameInp = document.getElementById('peaSafetyNameInput');
        const vipWrap = document.getElementById('peaSafetyVipFieldsWrap');
        const solarWrap = document.getElementById('peaSafetySolarFieldsWrap');
        const submitBtn = document.getElementById('peaSafetySubmitBtn');
        const mapPickBtn = document.getElementById('peaSafetyMapPickBtn');

        if (idEl) idEl.value = editingRecordId;
        if (kindEl) kindEl.value = targetKind;

        const isSolar = targetKind === 'solar_dg';
        const formEl = document.getElementById('peaGridSafetyForm');
        const headerBarEl = document.getElementById('peaGridSafetyHeaderBar');
        if (headerBarEl) {
            headerBarEl.className = `${isSolar ? 'pea-safety-header-solar' : 'pea-safety-header-vip'} px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 border-b border-rose-900/40 shrink-0`;
        }
        if (formEl) {
            formEl.className = `lg:col-span-5 p-4 rounded-xl ${isSolar ? 'pea-safety-form-solar' : 'pea-safety-form-vip'} space-y-3`;
        }
        if (headingEl) {
            headingEl.className = `text-xs sm:text-sm font-bold ${isSolar ? 'text-amber-900' : 'text-rose-800'}`;
            headingEl.textContent = editingRecordId
                ? (isSolar ? 'แก้ไขข้อมูลจุดขนานไฟ Solar / DG' : 'แก้ไขข้อมูลผู้ใช้ไฟวิกฤต')
                : (isSolar ? 'เพิ่มจุดขนานไฟ Solar Rooftop / DG' : 'เพิ่มข้อมูลผู้ใช้ไฟวิกฤต / เครื่องช่วยหายใจ');
        }
        if (nameLbl) {
            nameLbl.className = `block text-xs font-bold ${isSolar ? 'text-amber-950' : 'text-rose-900'} mb-1`;
            nameLbl.textContent = isSolar
                ? 'ชื่อบ้าน / อาคาร / โรงงานที่ติดตั้ง Solar หรือ DG *'
                : 'ชื่อผู้ป่วย / โรงพยาบาล / สถานที่สำคัญ *';
        }
        if (nameInp) {
            nameInp.className = `w-full px-3 py-2 rounded-lg border ${isSolar ? 'border-amber-300' : 'border-rose-200'} bg-white text-xs font-medium text-slate-900`;
            nameInp.placeholder = isSolar
                ? 'เช่น โรงงานแปรรูปเกษตร (Solar Rooftop 250 kW)'
                : 'เช่น บ้านนายสมศักดิ์ (ผู้ป่วยเครื่องช่วยหายใจ)';
            nameInp.value = prefill?.name || '';
        }

        vipWrap?.classList.toggle('hidden', isSolar);
        solarWrap?.classList.toggle('hidden', !isSolar);

        const defaultCat = isSolar ? 'solar_rooftop' : 'ventilator';
        populateCategoryOptions(targetKind, prefill?.category || defaultCat);
        populateScadaPinOptions(prefill?.linkedPinId || '');

        const setVal = (id, v) => {
            const el = document.getElementById(id);
            if (el) el.value = v ?? '';
        };

        const hasPrefillCoords =
            prefill?.lat !== null &&
            prefill?.lat !== undefined &&
            prefill?.lon !== null &&
            prefill?.lon !== undefined &&
            String(prefill.lat).trim() !== '' &&
            String(prefill.lon).trim() !== '';

        setVal('peaSafetyFeederInput', prefill?.feeder || '');
        setVal('peaSafetyPhoneInput', !isSolar ? (prefill?.phone || '') : '');
        setVal('peaSafetySecondaryPhoneInput', prefill?.secondaryPhone || '');
        setVal('peaSafetyBackupHoursInput', prefill?.backupHours ?? '');
        setVal('peaSafetyCapacityKwInput', isSolar && prefill?.capacityKw ? prefill.capacityKw : '');
        setVal('peaSafetySolarPhoneInput', isSolar ? (prefill?.phone || '') : '');
        setVal('peaSafetyInverterInput', prefill?.inverterProtection || '');
        setVal('peaSafetyCaInput', prefill?.caNumber || '');
        setVal('peaSafetyLatInput', hasPrefillCoords ? prefill.lat : '');
        setVal('peaSafetyLonInput', hasPrefillCoords ? prefill.lon : '');
        setVal('peaSafetyGpsSmartInput', hasPrefillCoords ? `${prefill.lat}, ${prefill.lon}` : '');
        setVal('peaSafetyNoteInput', prefill?.addressNote || '');

        const genChk = document.getElementById('peaSafetyNeedsGenChk');
        if (genChk) genChk.checked = Boolean(prefill?.needsMobileGen);

        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.className = `${isSolar ? 'pea-safety-btn-solar' : 'pea-safety-btn-vip'} flex-1 min-h-[42px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition`;
            submitBtn.textContent = editingRecordId ? 'บันทึกการแก้ไขข้อมูล' : 'บันทึกเข้าระบบเฝ้าระวัง';
        }

        const hasInteractiveMap = Boolean(document.getElementById('labeledInteractiveMap') && getScadaLeafletMapSafe());
        mapPickBtn?.classList.toggle('hidden', !hasInteractiveMap);

        const hintEl = document.getElementById('peaSafetyLinkedPinHint');
        if (prefill?.linkedPinId) {
            onSafetyLinkedPinChange(prefill.linkedPinId);
        } else {
            if (hintEl) hintEl.textContent = 'เลือกหม้อแปลงเพื่อดึงวงจรและพิกัดอัตโนมัติ';
            syncSafetyMapPreviewFromCurrentInputs();
        }
    }

    function switchGridSafetyTab(nextTab, prefill = null) {
        activeManagerTab = nextTab === 'solar_dg' ? 'solar_dg' : 'critical_vip';
        activeCategoryFilter = 'ALL';

        const vipBtn = document.getElementById('peaSafetyTabVipBtn');
        const solarBtn = document.getElementById('peaSafetyTabSolarBtn');
        if (vipBtn && solarBtn) {
            const isVip = activeManagerTab === 'critical_vip';
            vipBtn.setAttribute('aria-selected', isVip ? 'true' : 'false');
            solarBtn.setAttribute('aria-selected', !isVip ? 'true' : 'false');
            vipBtn.className = `pea-safety-tab-btn rounded-lg font-bold transition ${isVip ? 'pea-safety-tab-vip-active' : 'pea-safety-tab-vip-idle'}`;
            solarBtn.className = `pea-safety-tab-btn rounded-lg font-bold transition ${!isVip ? 'pea-safety-tab-solar-active' : 'pea-safety-tab-solar-idle'}`;
        }

        resetGridSafetyForm(activeManagerTab, prefill);
        renderSubFilterButtons();
        renderGridSafetyDirectoryList();
    }

    function renderSubFilterButtons() {
        const bar = document.getElementById('peaSafetySubFilterBar');
        if (!bar) return;
        const isSolar = activeManagerTab === 'solar_dg';
        const metaObj = isSolar ? SOLAR_CATEGORY_META : VIP_CATEGORY_META;
        const items = [{ key: 'ALL', shortLabel: 'ทั้งหมด' }, ...Object.values(metaObj)];

        bar.innerHTML = items
            .map((item) => {
                const active = activeCategoryFilter === item.key;
                const cls = active
                    ? (isSolar ? 'pea-safety-btn-solar' : 'pea-safety-btn-vip')
                    : (isSolar ? 'pea-safety-filter-solar-idle' : 'pea-safety-filter-vip-idle');
                return `<button type="button" data-cat-filter="${escapeHtmlSafe(item.key)}" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0 ${cls}">${escapeHtmlSafe(item.shortLabel)}</button>`;
            })
            .join('');

        bar.querySelectorAll('button[data-cat-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeCategoryFilter = btn.getAttribute('data-cat-filter') || 'ALL';
                renderSubFilterButtons();
                renderGridSafetyDirectoryList();
            });
        });
    }

    function renderGridSafetyDirectoryList() {
        const wrap = document.getElementById('peaSafetyDirectoryList');
        if (!wrap) return;

        const allScoped = getScopedSafetyRecords();
        const vipCount = allScoped.filter((r) => r.recordKind === 'critical_vip').length;
        const solarCount = allScoped.filter((r) => r.recordKind === 'solar_dg').length;

        const vipNumEl = document.getElementById('peaSafetyVipCountNum');
        const solarNumEl = document.getElementById('peaSafetySolarCountNum');
        if (vipNumEl) vipNumEl.textContent = String(vipCount);
        if (solarNumEl) solarNumEl.textContent = String(solarCount);

        const q = activeSearchQuery.toLowerCase();
        const filtered = allScoped.filter((r) => {
            if (r.recordKind !== activeManagerTab) return false;
            if (activeCategoryFilter !== 'ALL' && r.category !== activeCategoryFilter) return false;
            if (!q) return true;
            const hay = `${r.name || ''} ${r.feeder || ''} ${r.linkedPinName || ''} ${r.phone || ''} ${r.caNumber || ''} ${r.addressNote || ''}`.toLowerCase();
            return hay.includes(q);
        });

        const sorted = activeManagerTab === 'solar_dg'
            ? sortImpactRecords(filtered).solarBackfeedItems
            : sortImpactRecords(filtered).criticalVipItems;

        if (sorted.length === 0) {
            const isSolarEmpty = activeManagerTab === 'solar_dg';
            const emptyTitle = isSolarEmpty
                ? 'ยังไม่มีรายการจุดขนานไฟ Solar Rooftop / DG ในตัวกรองนี้'
                : 'ยังไม่มีรายการผู้ใช้ไฟวิกฤต / ผู้ป่วยเครื่องช่วยหายใจในตัวกรองนี้';
            const emptyDesc = isSolarEmpty
                ? 'บันทึกบ้าน อาคาร หรือโรงงานที่ติดตั้งโซลาร์เซลล์ขนานระบบ เพื่อแจ้งเตือนช่างให้ระวังไฟย้อนกลับก่อนขึ้นเสาและต่อกราวด์'
                : 'ผูกพิกัดผู้ป่วยติดเตียง โรงพยาบาล สถานีสูบน้ำประปา และลูกค้ารายใหญ่เข้ากับหม้อแปลง เพื่อให้ระบบเด้งเบอร์โทรฉุกเฉินทันทีเมื่อไฟดับหรือวางแผน PM';
            wrap.innerHTML = `
                <div class="p-8 rounded-xl ${isSolarEmpty ? 'pea-safety-empty-solar' : 'pea-safety-empty-vip'} text-center space-y-2.5">
                    <div class="text-sm font-bold ${isSolarEmpty ? 'text-amber-950' : 'text-rose-900'}">${escapeHtmlSafe(emptyTitle)}</div>
                    <p class="text-xs ${isSolarEmpty ? 'text-amber-900/90' : 'text-rose-900/80'} max-w-md mx-auto leading-relaxed">${escapeHtmlSafe(emptyDesc)}</p>
                    <button type="button" id="peaSafetyEmptyFocusFormBtn" class="${isSolarEmpty ? 'pea-safety-btn-solar' : 'pea-safety-btn-vip'} px-4 py-2 rounded-xl text-xs font-bold transition">+ เริ่มกรอกรายการแรก</button>
                </div>
            `;
            document.getElementById('peaSafetyEmptyFocusFormBtn')?.addEventListener('click', () => {
                document.getElementById('peaSafetyNameInput')?.focus();
            });
            return;
        }

        const pins = getLiveScadaPinsSafe();
        const pinMap = new Map(pins.map((p) => [String(p.id), p]));

        wrap.innerHTML = sorted
            .map((rec) => {
                const isSolar = rec.recordKind === 'solar_dg';
                const catLabel = isSolar
                    ? (SOLAR_CATEGORY_META[rec.category]?.shortLabel || 'Solar / DG')
                    : (VIP_CATEGORY_META[rec.category]?.shortLabel || 'ผู้ใช้ไฟวิกฤต');

                const metaParts = [catLabel];
                if (rec.feeder) metaParts.push(`วงจร ${rec.feeder}`);
                if (rec.linkedPinName) metaParts.push(`ผูก ${rec.linkedPinName}`);
                if (isSolar && rec.capacityKw > 0) metaParts.push(`กำลังผลิต ${rec.capacityKw} kW`);
                if (!isSolar && rec.backupHours !== null && rec.backupHours !== undefined) {
                    metaParts.push(`สำรองไฟ ${rec.backupHours} ชม.`);
                }
                if (!isSolar && rec.needsMobileGen) metaParts.push('ต้องการรถไฟสำรอง');
                if (rec.caNumber) metaParts.push(`CA ${rec.caNumber}`);

                const coords = resolveRecordCoordinates(rec, pinMap);
                const telClean = sanitizePhoneDigits(rec.phone);

                return `
                    <div class="p-3.5 rounded-xl bg-white border ${isSolar ? 'border-amber-200 hover:border-amber-400' : 'border-rose-200 hover:border-rose-400'} transition space-y-2">
                        <div class="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                            <div class="min-w-0 space-y-0.5">
                                <div class="text-xs sm:text-sm font-bold ${isSolar ? 'text-amber-950' : 'text-rose-950'} break-words">${escapeHtmlSafe(rec.name)}</div>
                                <div class="text-[11px] font-semibold ${isSolar ? 'text-amber-800' : 'text-rose-800'} pea-safety-tabular">${escapeHtmlSafe(metaParts.join(' · '))}</div>
                            </div>
                            <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                                ${telClean ? `<a href="tel:${escapeHtmlSafe(telClean)}" aria-label="โทรฉุกเฉิน ${escapeHtmlSafe(rec.name)}" class="pea-safety-btn-emerald px-2.5 py-1 rounded-lg text-[11px] font-bold no-underline pea-safety-tabular whitespace-nowrap">โทร ${escapeHtmlSafe(rec.phone)}</a>` : ''}
                                ${coords ? `<button type="button" data-focus-rec="${escapeHtmlSafe(rec.id)}" aria-label="ดูตำแหน่งบนแผนที่ของ ${escapeHtmlSafe(rec.name)}" class="pea-safety-btn-sky px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">แผนที่</button>` : ''}
                                <button type="button" data-edit-rec="${escapeHtmlSafe(rec.id)}" aria-label="แก้ไข ${escapeHtmlSafe(rec.name)}" class="pea-safety-btn-indigo-soft px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">แก้ไข</button>
                                <button type="button" data-del-rec="${escapeHtmlSafe(rec.id)}" aria-label="ลบ ${escapeHtmlSafe(rec.name)}" class="pea-safety-btn-rose-soft px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">ลบ</button>
                            </div>
                        </div>
                        ${(rec.inverterProtection || rec.addressNote) ? `<div class="text-[11px] text-slate-700 leading-relaxed">${escapeHtmlSafe([rec.inverterProtection ? `จุดปลด/ป้องกัน: ${rec.inverterProtection}` : '', rec.addressNote || ''].filter(Boolean).join(' · '))}</div>` : ''}
                    </div>
                `;
            })
            .join('');

        wrap.querySelectorAll('button[data-edit-rec]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-edit-rec');
                const found = getScopedSafetyRecords().find((r) => String(r.id) === String(id));
                if (found) {
                    resetGridSafetyForm(found.recordKind, found);
                    document.getElementById('peaSafetyNameInput')?.focus();
                }
            });
        });

        wrap.querySelectorAll('button[data-del-rec]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-del-rec');
                deleteSafetyRecordById(id);
            });
        });

        wrap.querySelectorAll('button[data-focus-rec]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-focus-rec');
                focusSafetyRecordOnMap(id);
            });
        });
    }

    async function handleGridSafetyFormSubmit(ev) {
        ev.preventDefault();
        if (isViewerReadonlySafe()) {
            setSafetyFormError('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถเพิ่มหรือแก้ไขข้อมูลเฝ้าระวังได้');
            return;
        }
        const kind = document.getElementById('peaSafetyRecordKindInput')?.value === 'solar_dg' ? 'solar_dg' : 'critical_vip';
        const linkedPinId = document.getElementById('peaSafetyLinkedPinSelect')?.value || '';
        const pins = getLiveScadaPinsSafe();
        const linkedPin = linkedPinId ? pins.find((p) => String(p?.id) === String(linkedPinId)) : null;

        let feederVal = (document.getElementById('peaSafetyFeederInput')?.value || '').trim().toUpperCase();
        if (!feederVal && linkedPin?.scadaNode?.fd) {
            feederVal = String(linkedPin.scadaNode.fd).trim().toUpperCase();
        }

        let gpsSmartRaw = String(document.getElementById('peaSafetyGpsSmartInput')?.value ?? '').trim();
        let latRaw = String(document.getElementById('peaSafetyLatInput')?.value ?? '').trim();
        let lonRaw = String(document.getElementById('peaSafetyLonInput')?.value ?? '').trim();

        const linkCandidateField =
            (isLikelyUnresolvedMapLink(latRaw) && !parseUniversalSafetyCoords(latRaw) ? latRaw : '') ||
            (isLikelyUnresolvedMapLink(lonRaw) && !parseUniversalSafetyCoords(lonRaw) ? lonRaw : '') ||
            (isLikelyUnresolvedMapLink(gpsSmartRaw) && !parseUniversalSafetyCoords(gpsSmartRaw) && !(latRaw && lonRaw && !isLikelyUnresolvedMapLink(latRaw) && !isLikelyUnresolvedMapLink(lonRaw))
                ? gpsSmartRaw
                : '');

        if (linkCandidateField) {
            const submitBtn = document.getElementById('peaSafetySubmitBtn');
            const prevTxt = submitBtn ? submitBtn.textContent : '';
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'กำลังคลายลิงก์แผนที่...';
            }
            try {
                const resolvedPair = await resolveSafetyCoordsUniversalAsync(linkCandidateField);
                if (resolvedPair) {
                    applyResolvedCoordsToSafetyForm(resolvedPair, '');
                    latRaw = String(resolvedPair.lat);
                    lonRaw = String(resolvedPair.lon);
                    gpsSmartRaw = `${latRaw}, ${lonRaw}`;
                }
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = prevTxt || (editingRecordId ? 'บันทึกการแก้ไขข้อมูล' : 'บันทึกเข้าระบบเฝ้าระวัง');
                }
            }
        }

        const lpLat = parseFiniteValOrNull(linkedPin?.lat);
        const lpLon = parseFiniteValOrNull(linkedPin?.lon);
        if (!latRaw && !lonRaw && !gpsSmartRaw && lpLat !== null && lpLon !== null) {
            latRaw = String(lpLat.toFixed(6));
            lonRaw = String(lpLon.toFixed(6));
        }

        const currentBranch = getCurrentBranchGroupSafe();
        const normalizedOwner = currentBranch === '__ADMIN_ALL__'
            ? (linkedPin?.ownerGroup || 'กฟส.บึง')
            : currentBranch;

        const draft = {
            id: document.getElementById('peaSafetyRecordIdInput')?.value || '',
            recordKind: kind,
            category: document.getElementById('peaSafetyCategorySelect')?.value || '',
            name: document.getElementById('peaSafetyNameInput')?.value || '',
            feeder: feederVal,
            linkedPinId,
            linkedPinName: linkedPin?.name || '',
            caNumber: document.getElementById('peaSafetyCaInput')?.value || '',
            phone: kind === 'solar_dg'
                ? (document.getElementById('peaSafetySolarPhoneInput')?.value || '')
                : (document.getElementById('peaSafetyPhoneInput')?.value || ''),
            secondaryPhone: document.getElementById('peaSafetySecondaryPhoneInput')?.value || '',
            backupHours: document.getElementById('peaSafetyBackupHoursInput')?.value ?? '',
            needsMobileGen: Boolean(document.getElementById('peaSafetyNeedsGenChk')?.checked),
            capacityKw: document.getElementById('peaSafetyCapacityKwInput')?.value ?? '',
            inverterProtection: document.getElementById('peaSafetyInverterInput')?.value || '',
            addressNote: document.getElementById('peaSafetyNoteInput')?.value || '',
            gpsInput: gpsSmartRaw,
            lat: latRaw,
            lon: lonRaw,
            ownerGroup: normalizedOwner,
            updatedBy: getCurrentUserNameSafe(),
            updatedAt: new Date().toISOString()
        };

        const check = validateSafetyRecordInput(draft);
        if (!check.ok) {
            setSafetyFormError(check.message);
            return;
        }

        setSafetyFormError('');
        readSafetyRecordsFromStorage();
        const nextList = safetyRecordsCache.filter((r) => r && String(r.id) !== String(check.record.id));
        nextList.push(check.record);

        persistSafetyRecords(nextList, normalizedOwner);
        resetGridSafetyForm(kind);
        renderGridSafetyDirectoryList();
        evaluateTab1FaultFormSafetyImpact(false);
        evaluatePmDraftSafetyImpact(false);
        showSafetyToast(
            kind === 'solar_dg'
                ? `บันทึกจุดขนานไฟ "${check.record.name}" เข้าระบบเตือนไฟย้อนแล้ว`
                : `บันทึกผู้ใช้ไฟวิกฤต "${check.record.name}" เข้าระบบเฝ้าระวังแล้ว`
        );
    }

    function deleteSafetyRecordById(recordId) {
        if (!recordId) return;
        if (isViewerReadonlySafe()) {
            showSafetyToast('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถลบข้อมูลเฝ้าระวังได้');
            return;
        }
        readSafetyRecordsFromStorage();
        const target = safetyRecordsCache.find((r) => r && String(r.id) === String(recordId));
        if (!target) return;

        const doDelete = () => {
            const tombstone = {
                ...target,
                _deleted: true,
                updatedAt: new Date().toISOString(),
                updatedBy: getCurrentUserNameSafe()
            };
            const nextList = safetyRecordsCache.map((r) => (r && String(r.id) === String(recordId) ? tombstone : r));
            persistSafetyRecords(nextList, target.ownerGroup);
            if (editingRecordId === String(recordId)) {
                resetGridSafetyForm(activeManagerTab);
            }
            renderGridSafetyDirectoryList();
            evaluateTab1FaultFormSafetyImpact(false);
            evaluatePmDraftSafetyImpact(false);
            showSafetyToast(`ลบรายการ "${target.name}" เรียบร้อยแล้ว`);
        };

        if (typeof window.showCustomConfirm === 'function') {
            window.showCustomConfirm(
                `ยืนยันลบรายการ "${target.name}" ออกจากฐานข้อมูลเฝ้าระวังหรือไม่?`,
                doDelete,
                'ยืนยันการลบข้อมูล'
            );
        } else {
            doDelete();
        }
    }

    // ========================================================================
    // 5. INTERACTIVE MAP PICKER & LEAFLET SCADA SAFETY MARKER LAYER
    // ========================================================================
    function findNearestScadaTransformerOrPin(lat, lon) {
        const pins = getLiveScadaPinsSafe();
        let bestTr = null;
        let bestTrDist = Infinity;
        let bestAny = null;
        let bestAnyDist = Infinity;

        for (const p of pins) {
            if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) continue;
            const d = haversineMetersPure(lat, lon, p.lat, p.lon);
            if (String(p?.scadaNode?.t || '') === 'TR' && d < bestTrDist) {
                bestTrDist = d;
                bestTr = p;
            }
            if (d < bestAnyDist) {
                bestAnyDist = d;
                bestAny = p;
            }
        }
        if (bestTr && bestTrDist <= 450) return { pin: bestTr, distM: Math.round(bestTrDist) };
        if (bestAny && bestAnyDist <= 250) return { pin: bestAny, distM: Math.round(bestAnyDist) };
        return null;
    }

    function stopSafetyMapCoordinatePick() {
        isMapPickActive = false;
        document.body.classList.remove('scada-map-safety-picking');
        document.getElementById('peaSafetyMapPickBanner')?.remove();
    }

    function startSafetyMapCoordinatePick() {
        if (isViewerReadonlySafe()) {
            showSafetyToast('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถปักพิกัดแก้ไขข้อมูลได้');
            return;
        }
        const map = getScadaLeafletMapSafe();
        if (!map || !document.getElementById('labeledInteractiveMap')) {
            showSafetyToast('เปิดหน้าแผนที่ SCADA เพื่อจิ้มเลือกพิกัดบนแผนที่');
            return;
        }
        if (typeof window.switchTechMainTab === 'function') {
            window.switchTechMainTab('map');
        }
        document.getElementById('peaGridSafetyModal')?.classList.add('hidden');
        isMapPickActive = true;
        document.body.classList.add('scada-map-safety-picking');

        document.getElementById('peaSafetyMapPickBanner')?.remove();
        const banner = document.createElement('div');
        banner.id = 'peaSafetyMapPickBanner';
        banner.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[1480] bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-2xl border border-amber-400 flex items-center gap-3 text-xs font-bold';
        banner.innerHTML = `
            <span>แตะตำแหน่งบ้าน/โรงงาน/โรงพยาบาลบนแผนที่ ระบบจะผูกหม้อแปลงใกล้สุดให้อัตโนมัติ</span>
            <button type="button" id="peaSafetyCancelPickBtn" class="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[11px]">ยกเลิก</button>
        `;
        document.body.appendChild(banner);
        document.getElementById('peaSafetyCancelPickBtn')?.addEventListener('click', () => {
            stopSafetyMapCoordinatePick();
            document.getElementById('peaGridSafetyModal')?.classList.remove('hidden');
        });

        const onOnceClick = (ev) => {
            if (!isMapPickActive) return;
            getScadaLeafletMapSafe()?.off('click', onOnceClick);
            stopSafetyMapCoordinatePick();

            const lat = Number(ev.latlng.lat.toFixed(6));
            const lon = Number(ev.latlng.lng.toFixed(6));
            applyResolvedCoordsToSafetyForm({ lat, lon }, '');

            const nearest = findNearestScadaTransformerOrPin(lat, lon);
            if (nearest?.pin) {
                populateScadaPinOptions(nearest.pin.id);
                const sel = document.getElementById('peaSafetyLinkedPinSelect');
                if (sel && !sel.value) {
                    sel.value = String(nearest.pin.id);
                    onSafetyLinkedPinChange(nearest.pin.id);
                }
                showSafetyToast(`ดึงพิกัดและผูกหมุดใกล้สุด "${nearest.pin.name}" (${nearest.distM} ม.) แล้ว`);
            } else {
                showSafetyToast(`ดึงพิกัด ${lat}, ${lon} เรียบร้อยแล้ว`);
            }

            document.getElementById('peaGridSafetyModal')?.classList.remove('hidden');
        };

        map.once('click', onOnceClick);
    }

    function renderSafetyMarkersOnScadaMap() {
        const map = getScadaLeafletMapSafe();
        const Lref = window.L;
        if (!map || !Lref) return;

        if (!safetyLayerGroup || safetyLayerBoundMap !== map) {
            if (!map.getPane('scadaSafetyGuardPane')) {
                const pane = map.createPane('scadaSafetyGuardPane');
                pane.style.zIndex = '645';
            }
            safetyLayerGroup = Lref.layerGroup().addTo(map);
            safetyLayerBoundMap = map;
        }

        safetyLayerGroup.clearLayers();
        if (!showMapMarkersLayer) return;

        const records = getScopedSafetyRecords();
        if (!records.length) return;

        const pins = getLiveScadaPinsSafe();
        const pinMap = new Map(pins.map((p) => [String(p.id), p]));

        // Read active SCADA feeder filter if set
        let activeFeederFilter = 'ALL';
        try {
            const st = getScadaHooksSafe()?.getInternalState?.();
            if (st?.scadaSettings?.feederFilter) activeFeederFilter = st.scadaSettings.feederFilter;
        } catch (e) {}

        // Slight offset when multiple records share identical pin coordinates
        const coordCountMap = new Map();

        for (const rec of records) {
            if (activeFeederFilter !== 'ALL' && rec.feeder && !doesFeederMatch(rec.feeder, activeFeederFilter)) {
                continue;
            }
            const baseCoords = resolveRecordCoordinates(rec, pinMap);
            if (!baseCoords) continue;

            const cKey = `${baseCoords.lat.toFixed(5)},${baseCoords.lon.toFixed(5)}`;
            const dupIdx = coordCountMap.get(cKey) || 0;
            coordCountMap.set(cKey, dupIdx + 1);

            const lat = baseCoords.lat;
            const lon = baseCoords.lon;

            const isSolar = rec.recordKind === 'solar_dg';
            const tagCode = isSolar
                ? (SOLAR_CATEGORY_META[rec.category]?.markerCode || 'PV')
                : (VIP_CATEGORY_META[rec.category]?.markerCode || 'VIP');
            const metricTxt = isSolar
                ? (rec.capacityKw > 0 ? `${rec.capacityKw}kW` : tagCode)
                : (rec.backupHours !== null && rec.backupHours !== undefined ? `${tagCode} ${rec.backupHours}ชม.` : tagCode);

            const icon = Lref.divIcon({
                className: 'pea-safety-div-icon',
                html: `<div class="pea-safety-marker-pin ${isSolar ? 'pea-safety-marker-solar' : 'pea-safety-marker-vip'}">${escapeHtmlSafe(metricTxt)}</div>`,
                iconSize: null,
                iconAnchor: [-10, -8 - dupIdx * 22]
            });

            const telClean = sanitizePhoneDigits(rec.phone);
            const catTitle = isSolar
                ? (SOLAR_CATEGORY_META[rec.category]?.label || 'จุดขนานไฟ Solar / DG')
                : (VIP_CATEGORY_META[rec.category]?.label || 'ผู้ใช้ไฟวิกฤต');

            const popupHtml = `
                <div class="pea-safety-popup-card space-y-1.5 text-xs font-sans text-slate-800">
                    <div class="font-bold text-slate-950 text-xs leading-snug">${escapeHtmlSafe(rec.name)}</div>
                    <div class="text-[11px] font-semibold ${isSolar ? 'text-amber-800' : 'text-rose-700'}">${escapeHtmlSafe(catTitle)}</div>
                    <div class="text-[11px] text-slate-600 pea-safety-tabular">
                        ${escapeHtmlSafe([
                            rec.feeder ? `วงจร ${rec.feeder}` : '',
                            rec.linkedPinName ? `ผูก ${rec.linkedPinName}` : '',
                            isSolar && rec.capacityKw ? `${rec.capacityKw} kW` : '',
                            !isSolar && rec.backupHours !== null && rec.backupHours !== undefined ? `สำรองได้ ${rec.backupHours} ชม.` : ''
                        ].filter(Boolean).join(' · ') || 'บันทึกในผังเฝ้าระวัง')}
                    </div>
                    ${rec.inverterProtection ? `<div class="text-[10.5px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">ระวังไฟย้อน: ${escapeHtmlSafe(rec.inverterProtection)}</div>` : ''}
                    ${rec.addressNote ? `<div class="text-[10.5px] text-slate-600">${escapeHtmlSafe(rec.addressNote)}</div>` : ''}
                    <div class="pt-1 flex flex-wrap gap-1.5">
                        ${telClean ? `<a href="tel:${escapeHtmlSafe(telClean)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[10.5px] no-underline pea-safety-tabular">โทร ${escapeHtmlSafe(rec.phone)}</a>` : ''}
                        <a href="https://www.google.com/maps?q=${baseCoords.lat.toFixed(6)},${baseCoords.lon.toFixed(6)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-[10.5px] no-underline">นำทาง</a>
                        <button type="button" onclick="window.openPeaGridSafetyModal && window.openPeaGridSafetyModal('${escapeHtmlSafe(rec.recordKind)}', '${escapeHtmlSafe(rec.id)}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold text-[10.5px]">แก้ไข</button>
                    </div>
                </div>
            `;

            const marker = Lref.marker([lat, lon], {
                icon,
                pane: 'scadaSafetyGuardPane'
            });
            marker.bindPopup(popupHtml);
            safetyLayerGroup.addLayer(marker);
        }
    }

    function focusSafetyRecordOnMap(recordId) {
        const rec = getScopedSafetyRecords().find((r) => String(r.id) === String(recordId));
        if (!rec) return;
        const pins = getLiveScadaPinsSafe();
        const pinMap = new Map(pins.map((p) => [String(p.id), p]));
        const coords = resolveRecordCoordinates(rec, pinMap);
        if (!coords) {
            showSafetyToast('รายการนี้ยังไม่ได้ระบุพิกัด GPS บนแผนที่');
            return;
        }
        const map = getScadaLeafletMapSafe();
        if (map && document.getElementById('labeledInteractiveMap')) {
            closePeaGridSafetyModal();
            if (typeof window.switchTechMainTab === 'function') window.switchTechMainTab('map');
            showMapMarkersLayer = true;
            renderSafetyMarkersOnScadaMap();
            map.setView([coords.lat, coords.lon], Math.max(map.getZoom() || 15, 16));
        } else if (typeof window.openScadaDiagramWorkspace === 'function') {
            closePeaGridSafetyModal();
            window.openScadaDiagramWorkspace();
        }
    }

    // ========================================================================
    // 6. EMERGENCY IMPACT POPUP & SCADA / TAB 1 / PM HOOKS
    // ========================================================================
    function openCriticalImpactAlertModal(impact, contextTitle, options = {}) {
        if (!impact) return;
        const vips = impact.criticalVipItems || [];
        const solars = impact.solarBackfeedItems || [];
        if (vips.length === 0 && solars.length === 0) return;

        const sig = `${contextTitle}|${vips.map((v) => v.id).join(',')}|${solars.map((s) => s.id).join(',')}`;
        const now = Date.now();
        if (!options.force && sig === lastAlertSignature && now - lastAlertTimestamp < 2500) {
            return;
        }
        lastAlertSignature = sig;
        lastAlertTimestamp = now;
        currentDisplayedImpact = impact;
        currentDisplayedContextTitle = contextTitle || 'ตรวจสอบผลกระทบโครงข่าย';

        ensureCriticalImpactAlertModal();
        const modal = document.getElementById('peaCriticalImpactAlertModal');
        const headerBar = document.getElementById('peaCriticalAlertHeaderBar');
        const headingEl = document.getElementById('peaCriticalAlertHeading');
        const subEl = document.getElementById('peaCriticalAlertContextSub');
        const bodyEl = document.getElementById('peaCriticalAlertBody');
        if (!modal || !bodyEl) return;

        const hasVip = vips.length > 0;
        const hasSolar = solars.length > 0;

        if (headerBar) {
            headerBar.className = `px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0 ${hasVip ? 'bg-rose-700' : 'bg-amber-700'}`;
        }
        if (headingEl) {
            if (hasVip && hasSolar) {
                headingEl.textContent = `พบผู้ใช้ไฟวิกฤต ${vips.length} ราย และจุดระวังไฟย้อน Solar/DG ${solars.length} จุด`;
            } else if (hasVip) {
                headingEl.textContent = `แจ้งเตือนด่วน: กระทบผู้ใช้ไฟวิกฤต / เครื่องช่วยหายใจ ${vips.length} ราย`;
            } else {
                headingEl.textContent = `คำเตือนความปลอดภัย: ระวังไฟย้อนกลับ Solar Rooftop / DG ${solars.length} จุด`;
            }
        }
        if (subEl) {
            subEl.textContent = currentDisplayedContextTitle;
        }

        const sections = [];

        if (hasVip) {
            const vipRows = vips
                .map((v) => {
                    const cat = VIP_CATEGORY_META[v.category]?.shortLabel || 'ผู้ใช้ไฟวิกฤต';
                    const telClean = sanitizePhoneDigits(v.phone);
                    const secClean = sanitizePhoneDigits(v.secondaryPhone);
                    const metaItems = [cat];
                    if (v.feeder) metaItems.push(`วงจร ${v.feeder}`);
                    if (v.linkedPinName) metaItems.push(`หม้อแปลง ${v.linkedPinName}`);
                    if (v.backupHours !== null && v.backupHours !== undefined) metaItems.push(`ไฟสำรอง ${v.backupHours} ชม.`);
                    if (v.needsMobileGen) metaItems.push('ต้องส่งรถไฟสำรอง');

                    return `
                        <div class="p-3 rounded-xl bg-white border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div class="min-w-0 space-y-0.5">
                                <div class="font-bold text-slate-950 text-xs sm:text-[13px]">${escapeHtmlSafe(v.name)}</div>
                                <div class="text-[11px] text-rose-800 font-medium pea-safety-tabular">${escapeHtmlSafe(metaItems.join(' · '))}</div>
                                ${v.addressNote ? `<div class="text-[11px] text-slate-600">${escapeHtmlSafe(v.addressNote)}</div>` : ''}
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
                                ${telClean ? `<a href="tel:${escapeHtmlSafe(telClean)}" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs no-underline pea-safety-tabular whitespace-nowrap">โทรด่วน ${escapeHtmlSafe(v.phone)}</a>` : ''}
                                ${secClean ? `<a href="tel:${escapeHtmlSafe(secClean)}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-semibold text-[11px] no-underline pea-safety-tabular whitespace-nowrap">สำรอง ${escapeHtmlSafe(v.secondaryPhone)}</a>` : ''}
                            </div>
                        </div>
                    `;
                })
                .join('');

            sections.push(`
                <section class="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <h3 class="font-bold text-rose-950 text-xs sm:text-sm">รายชื่อผู้ใช้ไฟวิกฤต / ผู้ป่วยใช้เครื่องช่วยหายใจ (${vips.length} ราย)</h3>
                        ${impact.hasMobileGenNeed ? '<span class="text-[11px] font-bold text-rose-800">ต้องเตรียมรถเครื่องกำเนิดไฟฟ้าสำรอง</span>' : ''}
                    </div>
                    <div class="space-y-2">${vipRows}</div>
                </section>
            `);
        }

        if (hasSolar) {
            const solarRows = solars
                .map((s) => {
                    const cat = SOLAR_CATEGORY_META[s.category]?.shortLabel || 'Solar / DG';
                    const telClean = sanitizePhoneDigits(s.phone);
                    const metaItems = [cat];
                    if (s.capacityKw > 0) metaItems.push(`${s.capacityKw} kW`);
                    if (s.feeder) metaItems.push(`วงจร ${s.feeder}`);
                    if (s.linkedPinName) metaItems.push(`ผูก ${s.linkedPinName}`);

                    return `
                        <div class="p-2.5 rounded-xl bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div class="min-w-0 space-y-0.5">
                                <div class="font-bold text-slate-950 text-xs">${escapeHtmlSafe(s.name)}</div>
                                <div class="text-[11px] text-amber-900 font-medium pea-safety-tabular">${escapeHtmlSafe(metaItems.join(' · '))}</div>
                                ${s.inverterProtection ? `<div class="text-[11px] text-slate-600">จุดปลดขนาน: ${escapeHtmlSafe(s.inverterProtection)}</div>` : ''}
                            </div>
                            ${telClean ? `<a href="tel:${escapeHtmlSafe(telClean)}" class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-[11px] no-underline pea-safety-tabular shrink-0 whitespace-nowrap">โทร ${escapeHtmlSafe(s.phone)}</a>` : ''}
                        </div>
                    `;
                })
                .join('');

            sections.push(`
                <section class="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <h3 class="font-bold text-amber-950 text-xs sm:text-sm">ระวังกระแสไฟย้อนกลับ (DG & Solar Backfeed Warning)</h3>
                        <span class="text-[11px] font-bold text-amber-900 pea-safety-tabular">${solars.length} จุด${impact.totalSolarKw > 0 ? ` · รวม ${impact.totalSolarKw} kW` : ''}</span>
                    </div>
                    <p class="text-[11.5px] text-amber-950 font-medium leading-relaxed">
                        ในแนวสายที่ปลดสวิตช์มีระบบผลิตไฟฟ้าโซลาร์เซลล์หรือเครื่องกำเนิดไฟขนานอยู่ ช่างผู้ปฏิบัติงานต้องใช้เครื่องตรวจวัดแรงดันเช็กไร้ไฟ (Check Zero Voltage) และติดตั้งสายดินชั่วคราว (Temporary Grounding) ก่อนขึ้นเสาซ่อมสายทุกครั้ง
                    </p>
                    <div class="space-y-1.5">${solarRows}</div>
                </section>
            `);
        }

        bodyEl.innerHTML = sections.join('');
        modal.classList.remove('hidden');
    }

    // Hook 1: SCADA Switch Confirmation Prompt + Post-Open Emergency Modal + Pin Popup Enhancement
    window.__peaGridSafetyBuildSwitchPrompt = function (pinId, nextState) {
        if (nextState !== 'O' && nextState !== 'F') return [];
        const pins = getLiveScadaPinsSafe();
        const records = getScopedSafetyRecords();
        if (!records.length) return [];
        const impact = analyzeSwitchDeenergizedImpact({
            pins,
            safetyRecords: records,
            switchPinId: pinId,
            nextState,
            ownerGroup: getCurrentBranchGroupSafe(),
            computeTopologyFn: getComputeTopologyFnSafe()
        });
        return buildSwitchPromptExtraLines(impact);
    };

    window.__peaGridSafetyOnSwitchChanged = function (pinId, nextState, modeLabel) {
        if (nextState !== 'O' && nextState !== 'F') return;
        const pins = getLiveScadaPinsSafe();
        const records = getScopedSafetyRecords();
        if (!records.length) return;
        const rawImpact = analyzeSwitchDeenergizedImpact({
            pins,
            safetyRecords: records,
            switchPinId: pinId,
            nextState,
            ownerGroup: getCurrentBranchGroupSafe(),
            computeTopologyFn: getComputeTopologyFnSafe()
        });
        // If LOTO is placed on an already-open switch, power did not newly trip — suppress false VIP outage alarm,
        // but still display Solar/DG Backfeed warning before technicians climb & ground the line.
        const impact = modeLabel === 'loto_existing_open'
            ? { ...rawImpact, criticalVipItems: [], hasMobileGenNeed: false }
            : rawImpact;
        if (impact.criticalVipItems.length > 0 || impact.solarBackfeedItems.length > 0) {
            const pinName = impact.switchPin?.name || pinId;
            if (modeLabel === 'loto_existing_open') {
                openCriticalImpactAlertModal(impact, `[แขวนป้าย LOTO บนสวิตช์ที่ปลดไว้] ระวังไฟย้อนที่ "${pinName}"`, { force: true });
                return;
            }
            const actionTh = nextState === 'F' ? 'ทริป/ฟิวส์ขาด' : 'ปลดสวิตช์';
            const prefix = modeLabel === 'sim' ? '[โหมดซ้อมสับ-ปลด] ' : (modeLabel === 'loto' ? '[แขวนป้าย LOTO] ' : '');
            openCriticalImpactAlertModal(impact, `${prefix}${actionTh}ที่อุปกรณ์ "${pinName}"`, { force: true });
        }
    };

    window.__peaGridSafetyEnhancePinPopup = function (pinId, popupPanelEl) {
        if (!pinId || !popupPanelEl || popupPanelEl.querySelector('.pea-pin-safety-box')) return;
        const pins = getLiveScadaPinsSafe();
        const pin = pins.find((p) => String(p?.id) === String(pinId));
        if (!pin) return;

        const records = getScopedSafetyRecords();
        const directLinked = records.filter((r) => String(r.linkedPinId) === String(pinId));
        const directVips = directLinked.filter((r) => r.recordKind === 'critical_vip');
        const directSolars = directLinked.filter((r) => r.recordKind === 'solar_dg');

        // Resolve feeder on this pin for quick-add prefill
        let pinFeeder = pin?.scadaNode?.fd || '';
        if (!pinFeeder) {
            try {
                const nState = getScadaHooksSafe()?.getInternalState?.()?.cachedTopology?.nodeStates?.get(pin.id);
                pinFeeder = nState?.primarySource?.feeder || '';
            } catch (e) {}
        }

        const box = document.createElement('div');
        box.className = 'pea-pin-safety-box pt-1.5 border-t border-slate-200 space-y-1.5';

        let alertsHtml = '';
        if (directVips.length > 0) {
            alertsHtml += `<div class="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[10px] space-y-0.5"><div class="font-bold">ผู้ใช้ไฟวิกฤตผูกหมุดนี้ (${directVips.length} ราย):</div>${directVips.map((v) => `<div class="flex items-center justify-between gap-1"><span>• ${escapeHtmlSafe(v.name)}</span>${v.phone ? `<a href="tel:${escapeHtmlSafe(sanitizePhoneDigits(v.phone))}" class="font-bold text-rose-700 underline pea-safety-tabular">${escapeHtmlSafe(v.phone)}</a>` : ''}</div>`).join('')}</div>`;
        }
        if (directSolars.length > 0) {
            alertsHtml += `<div class="p-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[10px] font-semibold">ระวังไฟย้อน Solar/DG ผูกหมุดนี้ (${directSolars.length} จุด): ${escapeHtmlSafe(directSolars.map((s) => `${s.name}${s.capacityKw ? ` ${s.capacityKw}kW` : ''}`).join(', '))}</div>`;
        }

        box.innerHTML = `
            ${alertsHtml}
            ${
                isViewerReadonlySafe()
                    ? ''
                    : `<div class="scada-edit-only grid grid-cols-2 gap-1">
                <button type="button" data-quick-add-vip="1" class="py-1 px-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[9.5px] whitespace-nowrap">+ ผูกผู้ใช้ไฟวิกฤต</button>
                <button type="button" data-quick-add-solar="1" class="py-1 px-1.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[9.5px] whitespace-nowrap">+ ผูกจุดโซลาร์/DG</button>
            </div>`
            }
        `;

        const pLat = parseFiniteValOrNull(pin.lat);
        const pLon = parseFiniteValOrNull(pin.lon);
        const buildPrefill = () => ({
            linkedPinId: String(pin.id),
            linkedPinName: pin.name || '',
            feeder: pinFeeder,
            lat: pLat !== null ? Number(pLat.toFixed(6)) : null,
            lon: pLon !== null ? Number(pLon.toFixed(6)) : null
        });

        box.querySelector('[data-quick-add-vip]')?.addEventListener('click', () => {
            getScadaLeafletMapSafe()?.closePopup?.();
            openPeaGridSafetyModal('critical_vip', null, buildPrefill());
        });
        box.querySelector('[data-quick-add-solar]')?.addEventListener('click', () => {
            getScadaLeafletMapSafe()?.closePopup?.();
            openPeaGridSafetyModal('solar_dg', null, buildPrefill());
        });

        popupPanelEl.appendChild(box);
    };

    // Hook 2: Dispatch Tab 1 Feeder Fault Selection (index.html)
    function evaluateTab1FaultFormSafetyImpact(autoOpenModal = true) {
        const circuitEl = document.getElementById('circuitSelect');
        if (!circuitEl) return;

        let banner = document.getElementById('peaTab1SafetyImpactBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'peaTab1SafetyImpactBanner';
            banner.className = 'hidden rounded-xl border p-3 space-y-2 text-xs';
            const circuitBlock = circuitEl.closest('[data-id="circuit"]') || circuitEl.parentElement;
            if (circuitBlock && circuitBlock.parentElement) {
                circuitBlock.insertAdjacentElement('afterend', banner);
            }
        }

        const feeder = (circuitEl.value || '').trim();
        const devCode = (document.getElementById('deviceInput')?.value || '').trim();
        const discCode = (document.getElementById('disconnectDeviceInput')?.value || '').trim();

        if (!feeder && !devCode && !discCode) {
            banner.classList.add('hidden');
            return;
        }

        const records = getScopedSafetyRecords();
        if (!records.length) {
            banner.classList.add('hidden');
            return;
        }

        const impact = analyzeFeederOrPmImpact({
            pins: getLiveScadaPinsSafe(),
            safetyRecords: records,
            feeders: feeder ? [feeder] : [],
            equipCodes: [devCode, discCode].filter(Boolean),
            ownerGroup: getCurrentBranchGroupSafe(),
            computeTopologyFn: getComputeTopologyFnSafe()
        });

        const vips = impact.criticalVipItems;
        const solars = impact.solarBackfeedItems;
        if (vips.length === 0 && solars.length === 0) {
            banner.classList.add('hidden');
            return;
        }

        banner.className = `rounded-xl border p-3 space-y-2 text-xs ${vips.length > 0 ? 'bg-rose-50/85 border-rose-300 text-rose-950' : 'bg-amber-50 border-amber-300 text-amber-950'}`;
        banner.innerHTML = `
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="font-bold">
                    ${vips.length > 0 ? `แจ้งเตือนวงจร ${escapeHtmlSafe(feeder || '-')}: มีผู้ใช้ไฟวิกฤต ${vips.length} ราย` : `คำเตือนวงจร ${escapeHtmlSafe(feeder || '-')}`}
                    ${solars.length > 0 ? `${vips.length > 0 ? ' · ' : ': '}ระวังไฟย้อน Solar/DG ${solars.length} จุด` : ''}
                </div>
                <button type="button" id="peaTab1ViewFullImpactBtn" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold whitespace-nowrap">ดูเบอร์โทรฉุกเฉิน</button>
            </div>
            ${vips.length > 0 ? `<div class="space-y-1">${vips.slice(0, 3).map((v) => `<div class="flex items-center justify-between gap-2 bg-white/90 px-2.5 py-1.5 rounded-lg border border-rose-200"><span class="font-semibold truncate">${escapeHtmlSafe(v.name)} (${escapeHtmlSafe(VIP_CATEGORY_META[v.category]?.shortLabel || 'วิกฤต')})</span>${v.phone ? `<a href="tel:${escapeHtmlSafe(sanitizePhoneDigits(v.phone))}" class="font-bold text-rose-700 underline shrink-0 pea-safety-tabular">โทร ${escapeHtmlSafe(v.phone)}</a>` : ''}</div>`).join('')}</div>` : ''}
            ${solars.length > 0 ? `<div class="text-[11px] text-amber-950 font-medium">ระวังไฟย้อนกลับจาก Solar/DG (${solars.length} จุด${impact.totalSolarKw ? ` รวม ${impact.totalSolarKw} kW` : ''}) — แจ้งช่างเช็กไร้แรงดันและลงกราวด์ก่อนซ่อมสาย</div>` : ''}
        `;
        banner.classList.remove('hidden');

        const ctxTitle = `เหตุไฟฟ้าขัดข้อง วงจร ${feeder || '-'}${discCode ? ` (ปลด ${discCode})` : ''}`;
        document.getElementById('peaTab1ViewFullImpactBtn')?.addEventListener('click', () => {
            openCriticalImpactAlertModal(impact, ctxTitle, { force: true });
        });

        if (autoOpenModal && vips.length > 0) {
            openCriticalImpactAlertModal(impact, ctxTitle, { force: false });
        }
    }

    // Hook 3: PM Scheduled Outage Planning Modal (pm-calendar.js)
    function extractDraftPmFeedersAndCodes() {
        const feeders = new Set();
        const codes = new Set();
        const pinIds = new Set();

        const fdHidden = document.getElementById('pmFeederInput')?.value || '';
        extractFeederTokens(fdHidden).forEach((t) => feeders.add(t));

        const eqHidden = document.getElementById('pmEquipCodeInput')?.value || '';
        if (eqHidden.trim()) {
            eqHidden.split(/[,;\n/|]+/).map((s) => s.trim()).filter(Boolean).forEach((c) => codes.add(c));
        }

        const pinPickerVal = document.getElementById('pmScadaPinPicker')?.value || '';
        if (pinPickerVal.trim()) pinIds.add(pinPickerVal.trim());

        // Also inspect dynamic 22kV & 115kV chain row inputs inside #pmPlanFormModal
        const modal = document.getElementById('pmPlanFormModal');
        if (modal) {
            modal.querySelectorAll('#pmEquipChain22Rows input, #pmEquipChain115Rows input').forEach((inp) => {
                const v = (inp.value || '').trim();
                if (!v) return;
                const ph = (inp.getAttribute('placeholder') || '').toLowerCase();
                if (ph.includes('วงจร') || inp.getAttribute('list') === 'pmScadaFeederDatalist') {
                    extractFeederTokens(v).forEach((t) => feeders.add(t));
                } else {
                    codes.add(v);
                }
            });
        }

        return {
            feeders: Array.from(feeders),
            equipCodes: Array.from(codes),
            equipPinIds: Array.from(pinIds)
        };
    }

    function evaluatePmDraftSafetyImpact(autoOpenModal = false) {
        const pmModal = document.getElementById('pmPlanFormModal');
        if (!pmModal || pmModal.classList.contains('hidden')) return;

        let box = document.getElementById('peaPmSafetyImpactBox');
        if (!box) {
            box = document.createElement('div');
            box.id = 'peaPmSafetyImpactBox';
            box.className = 'hidden rounded-xl border p-3 space-y-2 text-xs';
            const preview115 = document.getElementById('pmEquipChain115Preview');
            const scadaCard = preview115?.closest('.bg-teal-50\\/75') || preview115?.parentElement?.parentElement;
            if (scadaCard) {
                scadaCard.appendChild(box);
            }
        }
        if (!box) return;

        const records = getScopedSafetyRecords();
        if (!records.length) {
            box.classList.add('hidden');
            return;
        }

        const { feeders, equipCodes, equipPinIds } = extractDraftPmFeedersAndCodes();
        const outageZone = typeof window.__peaPmGetCurrentDraftOutageZone === 'function'
            ? window.__peaPmGetCurrentDraftOutageZone()
            : null;
        if (!feeders.length && !equipCodes.length && !equipPinIds.length && !outageZone) {
            box.classList.add('hidden');
            return;
        }

        const impact = analyzeFeederOrPmImpact({
            pins: getLiveScadaPinsSafe(),
            safetyRecords: records,
            feeders,
            equipCodes,
            equipPinIds,
            outageZone,
            ownerGroup: getCurrentBranchGroupSafe(),
            computeTopologyFn: getComputeTopologyFnSafe()
        });

        const vips = impact.criticalVipItems;
        const solars = impact.solarBackfeedItems;
        if (vips.length === 0 && solars.length === 0) {
            box.classList.add('hidden');
            return;
        }

        const pmTitle = (document.getElementById('pmTitleInput')?.value || '').trim() || 'แผนงานดับไฟ PM';
        const ctxTitle = `วางแผนดับไฟ PM: ${pmTitle}${feeders.length ? ` (วงจร ${feeders.join(', ')})` : ''}`;

        box.className = `rounded-xl border p-3 space-y-2 text-xs ${vips.length > 0 ? 'bg-rose-50 border-rose-300 text-rose-950' : 'bg-amber-50 border-amber-300 text-amber-950'}`;
        box.innerHTML = `
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="font-bold">
                    ${vips.length > 0 ? `พบผู้ใช้ไฟวิกฤตในแนวแผน PM ${vips.length} ราย` : 'คำเตือนความปลอดภัยแผน PM'}
                    ${solars.length > 0 ? `${vips.length > 0 ? ' · ' : ': '}ระวังไฟย้อน Solar/DG ${solars.length} จุด` : ''}
                </div>
                <div class="flex items-center gap-1.5 flex-wrap">
                    <button type="button" id="peaPmOpenAlertPopupBtn" class="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[10.5px] font-bold whitespace-nowrap">ดูเบอร์โทรฉุกเฉิน</button>
                    <button type="button" id="peaPmAppendSafetyNoteBtn" class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10.5px] font-bold whitespace-nowrap">แนบลงโน้ตแผน PM</button>
                </div>
            </div>
            ${vips.length > 0 ? `<div class="space-y-1">${vips.slice(0, 3).map((v) => `<div class="flex items-center justify-between gap-2 bg-white px-2.5 py-1 rounded-lg border border-rose-200 text-[11px]"><span class="font-semibold truncate">${escapeHtmlSafe(v.name)} (${escapeHtmlSafe(VIP_CATEGORY_META[v.category]?.shortLabel || 'วิกฤต')})</span>${v.phone ? `<a href="tel:${escapeHtmlSafe(sanitizePhoneDigits(v.phone))}" class="font-bold text-rose-700 underline shrink-0 pea-safety-tabular">${escapeHtmlSafe(v.phone)}</a>` : ''}</div>`).join('')}</div>` : ''}
            ${solars.length > 0 ? `<div class="text-[11px] font-medium text-amber-950">จุดขนานไฟ Solar/DG: ${escapeHtmlSafe(solars.slice(0, 3).map((s) => `${s.name}${s.capacityKw ? ` (${s.capacityKw}kW)` : ''}`).join(', '))} — กำชับช่างเช็กไร้แรงดันและต่อกราวด์ก่อนทำงาน</div>` : ''}
        `;
        box.classList.remove('hidden');

        document.getElementById('peaPmOpenAlertPopupBtn')?.addEventListener('click', () => {
            openCriticalImpactAlertModal(impact, ctxTitle, { force: true });
        });

        document.getElementById('peaPmAppendSafetyNoteBtn')?.addEventListener('click', () => {
            const noteEl = document.getElementById('pmNoteInput');
            if (!noteEl) return;
            const snippet = formatImpactClipboardSummary(impact, ctxTitle);
            const cur = noteEl.value.trim();
            if (!cur.includes(snippet.slice(0, 42))) {
                noteEl.value = cur ? `${cur}\n\n${snippet}` : snippet;
                window.autoResizePmNoteInput?.(noteEl);
                showSafetyToast('แนบรายชื่อแจ้งเตือนผู้ใช้ไฟวิกฤตและคำเตือนไฟย้อนลงโน้ตแผน PM แล้ว');
            } else {
                showSafetyToast('แนบข้อมูลนี้ไว้ในโน้ตแผน PM แล้ว');
            }
        });

        if (autoOpenModal && vips.length > 0) {
            openCriticalImpactAlertModal(impact, ctxTitle, { force: false });
        }
    }

    // ========================================================================
    // 7. ENTRY BUTTONS, BADGES & EVENT LISTENERS ACROSS INDEX.HTML & PAGE2.HTML
    // ========================================================================
    function injectSafetyEntryButtons() {
        injectSafetyGuardStyles();

        // 1) page2.html SCADA Toolbar button
        const scadaToolbar = document.getElementById('scadaControlToolbar');
        if (scadaToolbar && !document.getElementById('btnOpenPeaGridSafetyScada')) {
            const safetySlot = document.getElementById('scadaCatSafetySlot') || scadaToolbar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child');
            if (safetySlot) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btnOpenPeaGridSafetyScada';
                btn.className = 'bg-rose-700 hover:bg-rose-600 text-white border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-safety-tabular';
                btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
                btn.addEventListener('click', () => openPeaGridSafetyModal());
                safetySlot.appendChild(btn);
            }
        }

        // 2) index.html Tab 1 Action Bar button & Left Hero Quick Bar button
        const tab1ActionBar = document.getElementById('tab1ScadaActionBtns');
        if (tab1ActionBar && !document.getElementById('btnOpenPeaGridSafetyTab1')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'btnOpenPeaGridSafetyTab1';
            btn.className = 'bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
            btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
            btn.addEventListener('click', () => openPeaGridSafetyModal());
            tab1ActionBar.appendChild(btn);
        }

        const heroCallBtn = document.getElementById('peaGroupCallLeftHeroBtn');
        if (heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaGridSafetyHero')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'btnOpenPeaGridSafetyHero';
            btn.className = 'flex items-center gap-1 bg-rose-700 hover:bg-rose-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
            btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
            btn.addEventListener('click', () => openPeaGridSafetyModal());
            heroCallBtn.parentElement.appendChild(btn);
        }
    }

    function refreshAllSafetyEntryBadgesAndLayers() {
        injectSafetyEntryButtons();
        const count = getScopedSafetyRecords().length;
        const label = `โซลาร์ / ผู้ใช้ไฟวิกฤต (${count})`;
        ['btnOpenPeaGridSafetyScada', 'btnOpenPeaGridSafetyTab1', 'btnOpenPeaGridSafetyHero'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = label;
        });
        renderSafetyMarkersOnScadaMap();
    }

    function openPeaGridSafetyModal(initialTab = null, editRecordId = null, prefillObj = null) {
        ensureGridSafetyManagerModal();
        stopSafetyMapCoordinatePick();

        const modal = document.getElementById('peaGridSafetyModal');
        if (!modal) return;

        const chk = document.getElementById('peaSafetyLayerToggleChk');
        if (chk) chk.checked = showMapMarkersLayer;

        let prefill = prefillObj || null;
        let tabToOpen = initialTab || activeManagerTab;
        if (editRecordId) {
            const found = getScopedSafetyRecords().find((r) => String(r.id) === String(editRecordId));
            if (found) {
                prefill = found;
                tabToOpen = found.recordKind;
            }
        }
        switchGridSafetyTab(tabToOpen, prefill);
        modal.classList.remove('hidden');
    }

    function closePeaGridSafetyModal() {
        document.getElementById('peaGridSafetyModal')?.classList.add('hidden');
    }

    function wireLiveIntegrationHooks() {
        injectSafetyEntryButtons();
        refreshAllSafetyEntryBadgesAndLayers();

        // Tab 1 Fault Form listeners
        ['circuitSelect', 'deviceInput', 'disconnectDeviceInput'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && !el.__peaSafetyWired) {
                el.__peaSafetyWired = true;
                el.addEventListener('change', () => evaluateTab1FaultFormSafetyImpact(true));
                el.addEventListener('input', () => evaluateTab1FaultFormSafetyImpact(false));
            }
        });

        // Wrap SCADA -> Main Form auto-fill if present
        if (typeof window.handleIncomingScadaFormFill === 'function' && !window.handleIncomingScadaFormFill.__peaSafetyWrapped) {
            const origFill = window.handleIncomingScadaFormFill;
            const wrappedFill = function () {
                const r = origFill.apply(this, arguments);
                setTimeout(() => evaluateTab1FaultFormSafetyImpact(true), 80);
                return r;
            };
            wrappedFill.__peaSafetyWrapped = true;
            window.handleIncomingScadaFormFill = wrappedFill;
        }

        document.addEventListener('change', (ev) => {
            const t = ev.target;
            if (!t) return;
            if (t.closest && t.closest('#pmPlanFormModal')) {
                const isCircuitTrigger =
                    t.id === 'pmScadaPicker22kV' ||
                    t.id === 'pmScadaPicker115kV' ||
                    t.id === 'pmScadaPinPicker' ||
                    Boolean(t.closest('#pmEquipChain22Rows, #pmEquipChain115Rows'));
                setTimeout(() => evaluatePmDraftSafetyImpact(isCircuitTrigger), 60);
            }
        });

        document.addEventListener('input', (ev) => {
            const t = ev.target;
            if (t?.closest?.('#pmEquipChain22Rows, #pmEquipChain115Rows')) {
                setTimeout(() => evaluatePmDraftSafetyImpact(false), 90);
            }
        });

        // Escape key closes topmost safety modal cleanly without closing underlying SCADA/PM modals
        document.addEventListener('keydown', (ev) => {
            if (ev.key !== 'Escape') return;
            const alertModal = document.getElementById('peaCriticalImpactAlertModal');
            if (alertModal && !alertModal.classList.contains('hidden')) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                alertModal.classList.add('hidden');
                return;
            }
            if (
                document.querySelector(
                    '#customConfirmModal:not(.hidden), #customAlertModal:not(.hidden), #customPromptModal:not(.hidden), #peaKytModal:not(.hidden)'
                )
            ) {
                return;
            }
            if (isMapPickActive) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                stopSafetyMapCoordinatePick();
                document.getElementById('peaGridSafetyModal')?.classList.remove('hidden');
                return;
            }
            const mgrModal = document.getElementById('peaGridSafetyModal');
            if (mgrModal && !mgrModal.classList.contains('hidden')) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                closePeaGridSafetyModal();
            }
        }, true);

        // Sync across tabs & same-tab cloud refreshes
        const onExternalSync = () => {
            readSafetyRecordsFromStorage();
            refreshAllSafetyEntryBadgesAndLayers();
            if (!document.getElementById('peaGridSafetyModal')?.classList.contains('hidden')) {
                renderGridSafetyDirectoryList();
            }
            evaluateTab1FaultFormSafetyImpact(false);
            evaluatePmDraftSafetyImpact(false);
        };

        safetyBroadcast?.addEventListener('message', (ev) => {
            if (ev?.data?.type === 'GRID_SAFETY_UPDATED') onExternalSync();
        });
        window.addEventListener('message', (ev) => {
            if (ev?.data?.type === 'GRID_SAFETY_UPDATED') onExternalSync();
        });
        window.addEventListener('storage', (ev) => {
            if (
                !ev.key ||
                ev.key === STORAGE_KEY_SAFETY_RECORDS ||
                ev.key === TECH_LOC_MAP_KEY ||
                ev.key === 'elec_app_current_group' ||
                ev.key === 'elec_labeled_places_list'
            ) {
                onExternalSync();
            }
        });
        if (typeof window.PeaCore?.onRealtimeChange === 'function') {
            window.PeaCore.onRealtimeChange((changedKeys) => {
                if (
                    !Array.isArray(changedKeys) ||
                    changedKeys.some(
                        (k) =>
                            k === STORAGE_KEY_SAFETY_RECORDS ||
                            k === TECH_LOC_MAP_KEY ||
                            k === 'elec_app_current_group' ||
                            k === 'elec_labeled_places_list'
                    )
                ) {
                    onExternalSync();
                }
            });
        }

        // Re-render map markers whenever Leaflet map initializes or refreshes
        let mapPollTries = 0;
        const mapReadyTimer = setInterval(() => {
            mapPollTries++;
            injectSafetyEntryButtons();
            if (getScadaLeafletMapSafe()) {
                renderSafetyMarkersOnScadaMap();
                clearInterval(mapReadyTimer);
            } else if (mapPollTries > 35) {
                clearInterval(mapReadyTimer);
            }
        }, 400);
    }

    window.openPeaGridSafetyModal = openPeaGridSafetyModal;
    window.closePeaGridSafetyModal = closePeaGridSafetyModal;
    window.openCriticalImpactAlertModal = openCriticalImpactAlertModal;
    window.refreshPeaGridSafetyMapLayer = renderSafetyMarkersOnScadaMap;
    window.evaluatePmDraftSafetyImpact = evaluatePmDraftSafetyImpact;
    window.evaluateTab1FaultFormSafetyImpact = evaluateTab1FaultFormSafetyImpact;

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', wireLiveIntegrationHooks);
    } else {
        wireLiveIntegrationHooks();
    }
    if (window.PeaIdbStore?.ready) {
        window.PeaIdbStore.ready.then(() => {
            readSafetyRecordsFromStorage();
            refreshAllSafetyEntryBadgesAndLayers();
        }).catch(() => {});
    }
})();
