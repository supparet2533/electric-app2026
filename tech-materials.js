// ============================================================================
// 📦 PEA SMART GRID — FIELD MATERIAL CATALOG & USAGE SUMMARY ENGINE v1.0 (tech-materials.js)
// จัดการรหัสพัสดุ กฟภ. (เริ่มต้น 65 รายการมาตรฐาน + เพิ่ม/ลบ/แก้ไขได้ถาวร)
// รองรับการเลือกพัสดุหลายรายการพร้อมจำนวนต่อใบงาน และสรุปยอดพัสดุที่ใช้รายวัน/7วัน/รายเดือน/กำหนดเอง
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PeaTechMaterials = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const MATERIAL_CATALOG_STORAGE_KEY = 'elec_pea_material_catalog_v1';

    // รายการรหัสพัสดุและอุปกรณ์มาตรฐาน กฟภ. ครบ 65 รายการตามตารางอ้างอิงหน้างาน
    const DEFAULT_PEA_MATERIALS = Object.freeze([
        { code: '1-00-001-0002', name: 'เสาคอนกรีต 9 เมตร' },
        { code: '1-00-001-0004', name: 'เสาคอนกรีต 12 เมตร' },
        { code: '1-00-001-0012', name: 'เสาคอนกรีต 12.20 เมตร' },
        { code: '1-02-005-0000', name: 'สายแรงสูง 50' },
        { code: '1-02-005-0004', name: 'สายแรงสูง 185' },
        { code: '1-02-007-0002', name: 'สายแรงต่ำ 50' },
        { code: '1-02-007-0004', name: 'สายแรงต่ำ 95' },
        { code: '1-02-032-0011', name: 'ลูกบีบ 25-50' },
        { code: '1-02-032-0012', name: 'ลูกบีบ 50-95' },
        { code: '1-02-018-0001', name: 'เทปแรงต่ำ' },
        { code: '1-02-018-0008', name: 'เทปแรงสูง' },
        { code: '1-02-020-0000', name: 'ลวดอลูมิเนียมแบน 1x10 มม.' },
        { code: '1-02-020-0002', name: 'ลวดอลูมิเนียมกลม 4.0 มม.' },
        { code: '1-02-020-0003', name: 'โคฟเวอร์ไทวาย' },
        { code: '1-02-026-0202', name: 'ปรีฟอร์มแรงสูง 50' },
        { code: '1-02-026-0205', name: 'ปรีฟอร์มแรงสูง 185' },
        { code: '1-02-026-0301', name: 'ปรีฟอร์มแรงต่ำ 50' },
        { code: '1-02-026-0302', name: 'ปรีฟอร์มแรงต่ำ 95' },
        { code: '1-02-030-0102', name: 'PG 2 สลัก' },
        { code: '1-02-030-0103', name: 'PG 3 สลัก' },
        { code: '1-02-033-0005', name: 'BL แคล้ป เล็ก' },
        { code: '1-02-033-0006', name: 'BL แคล้ป ใหญ่' },
        { code: '1-02-033-0104', name: 'HL แคล้ป' },
        { code: '1-02-040-0004', name: 'หลอดต่อรับแรง 95' },
        { code: '1-02-040-0012', name: 'หลอดต่อรับแรง 50' },
        { code: '1-02-040-0017', name: 'หลอดต่อรับแรง 185' },
        { code: '1-02-041-0004', name: 'หลอดต่อไม่รับแรง 95' },
        { code: '1-02-041-0014', name: 'หลอดต่อไม่รับแรง 50' },
        { code: '1-02-041-0017', name: 'หลอดต่อไม่รับแรง 185' },
        { code: '1-02-042-0102', name: 'หางปลา 50 ต.มม.' },
        { code: '1-02-042-0104', name: 'หางปลา 95 ต.มม.' },
        { code: '1-02-042-0106', name: 'หางปลา 185 ต.มม.' },
        { code: '1-03-001-0002', name: 'ลูกถ้วยไลน์โพสท์ไทพ์ 22 เควี ชนิดทนเพาเวอร์อาร์ค' },
        { code: '1-03-001-0101', name: 'ลูกถ้วยพินโพสท์ไทพ์ 22 เควี ชนิดทนเพาเวอร์อาร์ค' },
        { code: '1-03-001-0200', name: 'ลูกถ้วยแบบโพสท์ 7.5 เควี สำหรับสถานีเปลี่ยนแรงดันไฟฟ้า' },
        { code: '1-03-002-0000', name: 'ลูกถ้วยแขวนแบบ ก (แบบ 52-1) มอก. 354' },
        { code: '1-03-003-0000', name: 'ลูกรอกแรงต่ำแบบ ข (แบบ 53-2) มอก. 227' },
        { code: '1-04-000-0000', name: 'ล่อฟ้า 20-21 เควี 5 กิโลแอมป์' },
        { code: '1-04-000-0002', name: 'ล่อฟ้า 24-26 เควี 5 กิโลแอมป์' },
        { code: '1-04-001-0002', name: 'ดรอพเอาท์ฟิวส์คัทเอาท์ 22 เควี 100 แอมป์ 12 กิโลแอมป์' },
        { code: '1-04-001-0100', name: 'ดรอพเอาท์ฟิวส์คัทเอาท์ 33 เควี 100 แอมป์ 8 กิโลแอมป์' },
        { code: '1-04-002-0008', name: 'ฟิวส์แรงต่ำ 350-355' },
        { code: '1-04-002-0010', name: 'ฟิวส์แรงต่ำ 32' },
        { code: '1-04-002-0011', name: 'ฟิวส์แรงต่ำ 50' },
        { code: '1-04-002-0012', name: 'ฟิวส์แรงต่ำ 80' },
        { code: '1-04-002-0013', name: 'ฟิวส์แรงต่ำ 100' },
        { code: '1-04-002-0014', name: 'ฟิวส์แรงต่ำ 160' },
        { code: '1-04-002-0015', name: 'ฟิวส์แรงต่ำ 200' },
        { code: '1-04-002-0016', name: 'ฟิวส์แรงต่ำ 250' },
        { code: '1-04-002-0017', name: 'ฟิวส์แรงต่ำ 350' },
        { code: '1-04-002-0019', name: 'ฟิวส์แรงต่ำ 400' },
        { code: '1-04-002-0102', name: 'LT รุ่นใหม่' },
        { code: '1-04-002-0100', name: 'L.T. รุ่น เก่า' },
        { code: '1-04-003-0002', name: 'ฟิวส์แรงสูง 3 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0003', name: 'ฟิวส์แรงสูง 5-6 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0004', name: 'ฟิวส์แรงสูง 8 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0005', name: 'ฟิวส์แรงสูง 10 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0006', name: 'ฟิวส์แรงสูง 15 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0007', name: 'ฟิวส์แรงสูง 20 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0008', name: 'ฟิวส์แรงสูง 25 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0009', name: 'ฟิวส์แรงสูง 30 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0010', name: 'ฟิวส์แรงสูง 40 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0011', name: 'ฟิวส์แรงสูง 50 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0012', name: 'ฟิวส์แรงสูง 65 แอมป์ EEI-NEMA แบบ K' },
        { code: '1-04-003-0013', name: 'ฟิวส์แรงสูง 100 แอมป์ EEI-NEMA แบบ K' }
    ]);

    const DEFAULT_CODE_SET = new Set(DEFAULT_PEA_MATERIALS.map(m => m.code.toLowerCase()));

    // 🧰 ชุดพัสดุซ่อมด่วนมาตรฐาน 1-Tap (Item 12) อ้างอิงรหัสพัสดุจริงของ กฟภ.
    const DEFAULT_PEA_MATERIAL_KITS = Object.freeze([
        {
            id: 'kit_dropout_fuse',
            label: '⚡ ชุดฟิวส์แรงสูง 15A',
            isDefault: true,
            items: [
                { code: '1-04-003-0006', name: 'ฟิวส์แรงสูง 15 แอมป์ EEI-NEMA แบบ K', qty: 1 },
                { code: '1-02-018-0008', name: 'เทปแรงสูง', qty: 1 }
            ]
        },
        {
            id: 'kit_lt_fuse_tx',
            label: '🔋 ชุดฟิวส์แรงต่ำ 100A',
            isDefault: true,
            items: [
                { code: '1-04-002-0013', name: 'ฟิวส์แรงต่ำ 100', qty: 1 },
                { code: '1-02-018-0001', name: 'เทปแรงต่ำ', qty: 1 }
            ]
        },
        {
            id: 'kit_lt_wire_repair',
            label: '🔗 ชุดต่อสายแรงต่ำขาด',
            isDefault: true,
            items: [
                { code: '1-02-032-0011', name: 'ลูกบีบ 25-50', qty: 2 },
                { code: '1-02-041-0014', name: 'หลอดต่อไม่รับแรง 50', qty: 1 },
                { code: '1-02-018-0001', name: 'เทปแรงต่ำ', qty: 1 }
            ]
        },
        {
            id: 'kit_hv_arrester',
            label: '🌩️ ชุดเปลี่ยนล่อฟ้า 22kV',
            isDefault: true,
            items: [
                { code: '1-04-000-0002', name: 'ล่อฟ้า 24-26 เควี 5 กิโลแอมป์', qty: 1 },
                { code: '1-02-030-0102', name: 'PG 2 สลัก', qty: 1 },
                { code: '1-02-020-0002', name: 'ลวดอลูมิเนียมกลม 4.0 มม.', qty: 2 }
            ]
        }
    ]);

    function getDefaultPeaMaterials() {
        return DEFAULT_PEA_MATERIALS.map(m => ({ code: m.code, name: m.name, isDefault: true }));
    }

    function sanitizeMaterialCode(rawCode) {
        return String(rawCode ?? '')
            .replace(/[\r\n\t]+/g, ' ')
            .replace(/\[/g, '(')
            .replace(/\]/g, ')')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function sanitizeMaterialName(rawName) {
        return String(rawName ?? '')
            .replace(/[\r\n\t]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function roundMaterialQty(num) {
        const n = typeof num === 'number' ? num : parseFloat(String(num ?? '').trim());
        if (!Number.isFinite(n) || n <= 0) return null;
        return Math.round(n * 100) / 100;
    }

    function formatMaterialQty(qty) {
        const clean = roundMaterialQty(qty);
        if (clean === null) return '0';
        return Number.isInteger(clean) ? String(clean) : String(clean);
    }

    function normalizeCatalogArray(rawList) {
        if (!Array.isArray(rawList)) return [];
        const seen = new Set();
        const result = [];
        for (const entry of rawList) {
            if (!entry || typeof entry !== 'object') continue;
            const code = sanitizeMaterialCode(entry.code);
            const name = sanitizeMaterialName(entry.name);
            if (!code || !name) continue;
            const key = code.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            result.push({
                code,
                name,
                isDefault: DEFAULT_CODE_SET.has(key)
            });
        }
        return result;
    }

    function getMaterialStorageKey(branchOpt = '') {
        const cleanBr = String(branchOpt || '').trim();
        if (!cleanBr || cleanBr === 'ALL' || cleanBr === '__ADMIN_ALL__') {
            return MATERIAL_CATALOG_STORAGE_KEY;
        }
        return `${MATERIAL_CATALOG_STORAGE_KEY}__${cleanBr}`;
    }

    function readRawCatalogStoreObj(storage, branchOpt = '') {
        if (!storage || typeof storage.getItem !== 'function') return null;
        const cleanBr = String(branchOpt || '').trim();
        const scopedKey = getMaterialStorageKey(cleanBr);
        try {
            const rawScoped = storage.getItem(scopedKey);
            if (rawScoped) {
                const parsed = JSON.parse(rawScoped);
                if (parsed && typeof parsed === 'object') return parsed;
            }
            if (cleanBr && scopedKey !== MATERIAL_CATALOG_STORAGE_KEY) {
                const rawLegacy = storage.getItem(MATERIAL_CATALOG_STORAGE_KEY);
                if (rawLegacy) {
                    const legacyObj = JSON.parse(rawLegacy);
                    const legacyOwner = String(legacyObj?.ownerBranch || '').trim();
                    if (!legacyOwner || legacyOwner === cleanBr) {
                        return legacyObj;
                    }
                }
            }
        } catch (e) {}
        return null;
    }

    function normalizeTombstoneItems(rawArr) {
        if (!Array.isArray(rawArr)) return [];
        const map = new Map();
        for (const it of rawArr) {
            if (!it || typeof it !== 'object') continue;
            const code = sanitizeMaterialCode(it.code);
            if (!code || DEFAULT_CODE_SET.has(code.toLowerCase())) continue;
            const k = code.toLowerCase();
            const updatedAt = String(it.updatedAt || '').trim() || new Date().toISOString();
            const prev = map.get(k);
            if (!prev || (Date.parse(updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
                map.set(k, { code, name: '', updatedAt, _deleted: true });
            }
        }
        return Array.from(map.values()).slice(0, 120);
    }

    function normalizeTombstoneKits(rawArr) {
        if (!Array.isArray(rawArr)) return [];
        const map = new Map();
        for (const k of rawArr) {
            if (!k || typeof k !== 'object') continue;
            const id = String(k.id || '').trim().slice(0, 64);
            if (!id) continue;
            const lower = id.toLowerCase();
            const updatedAt = String(k.updatedAt || '').trim() || new Date().toISOString();
            const prev = map.get(lower);
            if (!prev || (Date.parse(updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
                map.set(lower, { id, updatedAt, _deleted: true });
            }
        }
        return Array.from(map.values()).slice(0, 60);
    }

    function loadMaterialCatalogTombstones(storage, branchOpt = '') {
        const parsed = readRawCatalogStoreObj(storage, branchOpt);
        if (!parsed || Array.isArray(parsed)) {
            return { deletedCustomItems: [], deletedCustomKits: [] };
        }
        return {
            deletedCustomItems: normalizeTombstoneItems(parsed.deletedCustomItems),
            deletedCustomKits: normalizeTombstoneKits(parsed.deletedCustomKits)
        };
    }

    function loadMaterialCatalog(storage, branchOpt = '') {
        const parsed = readRawCatalogStoreObj(storage, branchOpt);
        if (!parsed) return getDefaultPeaMaterials();
        if (Array.isArray(parsed)) {
            return normalizeCatalogArray(parsed);
        }
        if (typeof parsed === 'object' && Array.isArray(parsed.items)) {
            return normalizeCatalogArray(parsed.items);
        }
        return getDefaultPeaMaterials();
    }

    function normalizeCustomKitsArray(rawKits) {
        if (!Array.isArray(rawKits)) return [];
        const seen = new Set();
        const out = [];
        for (const k of rawKits) {
            if (!k || typeof k !== 'object' || k._deleted) continue;
            const id = String(k.id || '').trim().slice(0, 64);
            const label = sanitizeMaterialName(k.label || k.name || '').slice(0, 60);
            const items = normalizeSelectedMaterials(k.items);
            if (!id || !label || !items.length) continue;
            const lowerId = id.toLowerCase();
            if (seen.has(lowerId)) continue;
            seen.add(lowerId);
            out.push({
                id,
                label,
                isDefault: false,
                updatedAt: String(k.updatedAt || '').trim() || new Date().toISOString(),
                items
            });
        }
        return out.slice(0, 30);
    }

    function loadCustomMaterialKits(storage, branchOpt = '') {
        const parsed = readRawCatalogStoreObj(storage, branchOpt);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.customKits)) {
            return normalizeCustomKitsArray(parsed.customKits);
        }
        return [];
    }

    function loadMaterialKits(storage, branchOpt = '') {
        const customs = loadCustomMaterialKits(storage, branchOpt);
        const defaults = DEFAULT_PEA_MATERIAL_KITS.map(k => ({
            id: k.id,
            label: k.label,
            isDefault: true,
            items: normalizeSelectedMaterials(k.items)
        }));
        return [...customs, ...defaults];
    }

    function saveMaterialCatalogSafe(storage, items, customKitsOpt = null, branchOpt = '', tombstonesOpt = null) {
        const nowIso = new Date().toISOString();
        const cleanBr = String(branchOpt || '').trim();
        const normalized = normalizeCatalogArray(items);
        const prevItems = loadMaterialCatalog(storage, cleanBr);
        const prevCustomKits = loadCustomMaterialKits(storage, cleanBr);
        const prevTombs = loadMaterialCatalogTombstones(storage, cleanBr);

        const existingCustomKits = Array.isArray(customKitsOpt)
            ? normalizeCustomKitsArray(customKitsOpt)
            : prevCustomKits;

        const presentCustomCodes = new Set(
            normalized
                .filter(it => !DEFAULT_CODE_SET.has(it.code.toLowerCase()))
                .map(it => it.code.toLowerCase())
        );
        const itemTombList = [
            ...prevTombs.deletedCustomItems,
            ...(Array.isArray(tombstonesOpt?.deletedCustomItems) ? tombstonesOpt.deletedCustomItems : [])
        ];
        for (const prevIt of prevItems) {
            const lower = prevIt.code.toLowerCase();
            if (!DEFAULT_CODE_SET.has(lower) && !presentCustomCodes.has(lower)) {
                itemTombList.push({ code: prevIt.code, name: '', updatedAt: nowIso, _deleted: true });
            }
        }
        const nextDeletedCustomItems = normalizeTombstoneItems(
            itemTombList.filter(t => t && !presentCustomCodes.has(String(t.code || '').toLowerCase()))
        );

        const presentKitIds = new Set(existingCustomKits.map(k => k.id.toLowerCase()));
        const kitTombList = [
            ...prevTombs.deletedCustomKits,
            ...(Array.isArray(tombstonesOpt?.deletedCustomKits) ? tombstonesOpt.deletedCustomKits : [])
        ];
        for (const prevKit of prevCustomKits) {
            const lowerId = prevKit.id.toLowerCase();
            if (!presentKitIds.has(lowerId)) {
                kitTombList.push({ id: prevKit.id, updatedAt: nowIso, _deleted: true });
            }
        }
        const nextDeletedCustomKits = normalizeTombstoneKits(
            kitTombList.filter(t => t && !presentKitIds.has(String(t.id || '').toLowerCase()))
        );

        if (!storage || typeof storage.setItem !== 'function') {
            return {
                ok: true,
                items: normalized,
                customKits: existingCustomKits,
                deletedCustomItems: nextDeletedCustomItems,
                deletedCustomKits: nextDeletedCustomKits,
                error: ''
            };
        }
        try {
            const payloadStr = JSON.stringify({
                version: 2,
                ownerBranch: cleanBr || undefined,
                updatedAt: nowIso,
                items: normalized,
                customKits: existingCustomKits,
                deletedCustomItems: nextDeletedCustomItems,
                deletedCustomKits: nextDeletedCustomKits
            });
            const targetKey = getMaterialStorageKey(cleanBr);
            storage.setItem(targetKey, payloadStr);
            if (!cleanBr) {
                // default unscoped call
            } else {
                // Keep legacy key synced ONLY if unowned or owned by the same branch so single-branch tools stay seamless
                const rawLegacy = storage.getItem(MATERIAL_CATALOG_STORAGE_KEY);
                let canMirrorLegacy = !rawLegacy;
                if (rawLegacy) {
                    try {
                        const leg = JSON.parse(rawLegacy);
                        const legOwner = String(leg?.ownerBranch || '').trim();
                        canMirrorLegacy = (!legOwner || legOwner === cleanBr);
                    } catch (e) {}
                }
                if (canMirrorLegacy) {
                    storage.setItem(MATERIAL_CATALOG_STORAGE_KEY, payloadStr);
                }
            }
            return {
                ok: true,
                items: normalized,
                customKits: existingCustomKits,
                deletedCustomItems: nextDeletedCustomItems,
                deletedCustomKits: nextDeletedCustomKits,
                error: ''
            };
        } catch (err) {
            return {
                ok: false,
                items: normalized,
                customKits: existingCustomKits,
                deletedCustomItems: nextDeletedCustomItems,
                deletedCustomKits: nextDeletedCustomKits,
                error: err && err.name === 'QuotaExceededError'
                    ? 'พื้นที่จัดเก็บข้อมูลของเบราว์เซอร์เต็ม ไม่สามารถบันทึกคลังรหัสพัสดุเพิ่มได้'
                    : (err?.message || 'ไม่สามารถบันทึกคลังรหัสพัสดุได้')
            };
        }
    }

    function saveMaterialCatalog(storage, items, branchOpt = '') {
        return saveMaterialCatalogSafe(storage, items, null, branchOpt).items;
    }

    function saveCustomMaterialKit(storage, draftKit, branchOpt = '') {
        const label = sanitizeMaterialName(draftKit?.label || draftKit?.name || '').slice(0, 60);
        const items = normalizeSelectedMaterials(draftKit?.items);
        if (!label || !items.length) {
            return { ok: false, error: 'กรุณาเลือกรายการพัสดุอย่างน้อย 1 รายการและตั้งชื่อชุดพัสดุ' };
        }
        const catalog = loadMaterialCatalog(storage, branchOpt);
        const customs = loadCustomMaterialKits(storage, branchOpt);
        const kitId = String(draftKit?.id || ('ckit_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6))).trim();
        const nextKit = {
            id: kitId,
            label: label.startsWith('🧰') ? label : `🧰 ${label}`,
            isDefault: false,
            updatedAt: new Date().toISOString(),
            items
        };
        const filtered = customs.filter(k => k.id.toLowerCase() !== kitId.toLowerCase() && k.label !== nextKit.label);
        const saved = saveMaterialCatalogSafe(storage, catalog, [nextKit, ...filtered], branchOpt);
        return { ok: saved.ok, kit: nextKit, customKits: saved.customKits, items: saved.items, error: saved.error };
    }

    function deleteCustomMaterialKit(storage, kitId, branchOpt = '') {
        const target = String(kitId || '').trim().toLowerCase();
        if (!target) return { ok: false, customKits: loadCustomMaterialKits(storage, branchOpt) };
        const catalog = loadMaterialCatalog(storage, branchOpt);
        const customs = loadCustomMaterialKits(storage, branchOpt);
        const nextCustoms = customs.filter(k => k.id.toLowerCase() !== target);
        const saved = saveMaterialCatalogSafe(storage, catalog, nextCustoms, branchOpt);
        return { ok: saved.ok, customKits: saved.customKits, items: saved.items, error: saved.error };
    }

    function applyMaterialKitToSelection(selectedList, kit, catalogOpt = null) {
        let next = normalizeSelectedMaterials(selectedList);
        const kitItems = normalizeSelectedMaterials(kit?.items);
        if (!kitItems.length) return { ok: false, items: next };
        const resolvedKitItems = resolveMaterialsWithCatalog(kitItems, catalogOpt);
        for (const m of resolvedKitItems) {
            const res = upsertSelectedMaterial(next, m, m.qty);
            if (res.ok) next = res.items;
        }
        return { ok: true, items: next };
    }

    function filterMaterialCatalog(catalog, query) {
        const list = Array.isArray(catalog) ? catalog : [];
        const q = String(query ?? '')
            .toLowerCase()
            .replace(/เเ/g, 'แ')
            .trim();
        if (!q) return list.slice();
        const tokens = q.split(/\s+/).filter(Boolean);
        return list.filter(item => {
            const hay = `${item.code || ''} ${item.name || ''}`.toLowerCase().replace(/เเ/g, 'แ');
            return tokens.every(tok => hay.includes(tok));
        });
    }

    function addMaterialCatalogItem(catalog, draft) {
        const list = normalizeCatalogArray(catalog);
        const code = sanitizeMaterialCode(draft?.code);
        const name = sanitizeMaterialName(draft?.name);
        if (!code || !name) {
            return { ok: false, error: 'กรุณากรอกรหัสพัสดุและชื่อรายการอุปกรณ์ให้ครบถ้วน', items: list };
        }
        const key = code.toLowerCase();
        if (list.some(it => it.code.toLowerCase() === key)) {
            return { ok: false, error: `รหัสพัสดุ "${code}" มีอยู่ในระบบแล้ว กรุณากดแก้ไขรายการเดิมแทน`, items: list };
        }
        const added = { code, name, isDefault: DEFAULT_CODE_SET.has(key) };
        const next = [added, ...list];
        return { ok: true, item: added, items: next };
    }

    function updateMaterialCatalogItem(catalog, originalCode, draft) {
        const list = normalizeCatalogArray(catalog);
        const origKey = sanitizeMaterialCode(originalCode).toLowerCase();
        const idx = list.findIndex(it => it.code.toLowerCase() === origKey);
        if (idx === -1) {
            return { ok: false, error: 'ไม่พบรายการพัสดุที่ต้องการแก้ไข', items: list };
        }
        const nextCode = sanitizeMaterialCode(draft?.code);
        const nextName = sanitizeMaterialName(draft?.name);
        if (!nextCode || !nextName) {
            return { ok: false, error: 'กรุณากรอกรหัสพัสดุและชื่อรายการอุปกรณ์ให้ครบถ้วน', items: list };
        }
        const nextKey = nextCode.toLowerCase();
        const duplicateIdx = list.findIndex((it, i) => i !== idx && it.code.toLowerCase() === nextKey);
        if (duplicateIdx !== -1) {
            return { ok: false, error: `รหัสพัสดุ "${nextCode}" ซ้ำกับรายการที่มีอยู่แล้ว`, items: list };
        }
        const updated = { code: nextCode, name: nextName, isDefault: DEFAULT_CODE_SET.has(nextKey) };
        const next = list.slice();
        next[idx] = updated;
        return { ok: true, item: updated, items: next };
    }

    function deleteMaterialCatalogItem(catalog, targetCode) {
        const list = normalizeCatalogArray(catalog);
        const key = sanitizeMaterialCode(targetCode).toLowerCase();
        const removed = list.find(it => it.code.toLowerCase() === key) || null;
        const next = list.filter(it => it.code.toLowerCase() !== key);
        return { ok: Boolean(removed), removed, items: next };
    }

    function restoreDefaultMaterialCatalog(catalog) {
        const current = normalizeCatalogArray(catalog);
        const customItems = current.filter(it => !DEFAULT_CODE_SET.has(it.code.toLowerCase()));
        return [...customItems, ...getDefaultPeaMaterials()];
    }

    const MAT_CATALOG_CLOUD_PREFIX = '__PEA_MAT_CATALOG__';
    const DEFAULT_NAME_BY_LOWER_CODE = new Map(
        DEFAULT_PEA_MATERIALS.map(item => [item.code.toLowerCase(), item.name])
    );

    function buildMaterialCatalogCloudShard(catalog, updatedAtIso = '', customKitsOpt = null, tombstonesOpt = null) {
        const normalized = normalizeCatalogArray(catalog);
        const stampIso = String(updatedAtIso || '').trim() || new Date().toISOString();
        const presentDefaultCodes = new Set();
        const presentCustomCodes = new Set();
        const customItems = [];

        for (const item of normalized) {
            const lower = item.code.toLowerCase();
            if (DEFAULT_CODE_SET.has(lower)) {
                presentDefaultCodes.add(lower);
                const defName = DEFAULT_NAME_BY_LOWER_CODE.get(lower) || '';
                if (item.name !== defName) {
                    customItems.push({ code: item.code, name: item.name, updatedAt: stampIso });
                }
            } else {
                presentCustomCodes.add(lower);
                customItems.push({ code: item.code, name: item.name, updatedAt: stampIso });
            }
        }

        const itemTombs = normalizeTombstoneItems(tombstonesOpt?.deletedCustomItems).filter(
            t => !presentCustomCodes.has(t.code.toLowerCase())
        );
        const cloudCustomItems = [
            ...customItems.slice(0, 250),
            ...itemTombs.slice(0, 120).map(t => ({
                code: t.code,
                name: '',
                updatedAt: t.updatedAt || stampIso,
                _deleted: true
            }))
        ];

        const deletedDefaultCodes = [];
        for (const defItem of DEFAULT_PEA_MATERIALS) {
            if (!presentDefaultCodes.has(defItem.code.toLowerCase())) {
                deletedDefaultCodes.push(defItem.code);
            }
        }

        const customKits = normalizeCustomKitsArray(customKitsOpt || []);
        const presentKitIds = new Set(customKits.map(k => k.id.toLowerCase()));
        const kitTombs = normalizeTombstoneKits(tombstonesOpt?.deletedCustomKits).filter(
            t => !presentKitIds.has(t.id.toLowerCase())
        );
        const cloudCustomKits = [
            ...customKits.slice(0, 30),
            ...kitTombs.slice(0, 40).map(t => ({
                id: t.id,
                updatedAt: t.updatedAt || stampIso,
                _deleted: true
            }))
        ];

        return {
            version: 2,
            updatedAt: stampIso,
            customItems: cloudCustomItems,
            customKits: cloudCustomKits,
            deletedDefaultCodes
        };
    }

    function mergeMaterialCatalogFromCloudShard(rawShard) {
        let parsed = rawShard;
        if (typeof rawShard === 'string') {
            try {
                parsed = JSON.parse(rawShard);
            } catch (e) {
                return { ok: false, updatedAt: '', items: getDefaultPeaMaterials(), customKits: [], deletedCustomItems: [], deletedCustomKits: [] };
            }
        }
        if (!parsed || typeof parsed !== 'object') {
            return { ok: false, updatedAt: '', items: getDefaultPeaMaterials(), customKits: [], deletedCustomItems: [], deletedCustomKits: [] };
        }
        if (typeof parsed.recordsJson === 'string') {
            try {
                parsed = JSON.parse(parsed.recordsJson);
            } catch (e) {
                return { ok: false, updatedAt: '', items: getDefaultPeaMaterials(), customKits: [], deletedCustomItems: [], deletedCustomKits: [] };
            }
        }

        const deletedSet = new Set(
            (Array.isArray(parsed.deletedDefaultCodes) ? parsed.deletedDefaultCodes : [])
                .map(c => sanitizeMaterialCode(c).toLowerCase())
                .filter(Boolean)
        );
        const customMap = new Map();
        const brandNewCustoms = [];
        const cloudDeletedCustomItems = [];

        for (const entry of (Array.isArray(parsed.customItems) ? parsed.customItems : [])) {
            const code = sanitizeMaterialCode(entry?.code);
            if (!code) continue;
            if (entry?._deleted) {
                cloudDeletedCustomItems.push({
                    code,
                    name: '',
                    updatedAt: String(entry.updatedAt || parsed.updatedAt || '').trim() || new Date().toISOString(),
                    _deleted: true
                });
                continue;
            }
            const name = sanitizeMaterialName(entry?.name);
            if (!name) continue;
            const lower = code.toLowerCase();
            if (customMap.has(lower)) continue;
            customMap.set(lower, { code, name });
            if (!DEFAULT_CODE_SET.has(lower)) {
                brandNewCustoms.push({ code, name, isDefault: false });
            }
        }

        const cloudDeletedCustomKits = [];
        for (const kEntry of (Array.isArray(parsed.customKits) ? parsed.customKits : [])) {
            if (kEntry && kEntry._deleted && kEntry.id) {
                cloudDeletedCustomKits.push({
                    id: String(kEntry.id).trim(),
                    updatedAt: String(kEntry.updatedAt || parsed.updatedAt || '').trim() || new Date().toISOString(),
                    _deleted: true
                });
            }
        }

        const mergedDefaults = [];
        for (const defItem of DEFAULT_PEA_MATERIALS) {
            const lower = defItem.code.toLowerCase();
            if (deletedSet.has(lower)) continue;
            const override = customMap.get(lower);
            mergedDefaults.push({
                code: override ? override.code : defItem.code,
                name: override ? override.name : defItem.name,
                isDefault: true
            });
        }

        return {
            ok: true,
            updatedAt: String(parsed.updatedAt || '').trim(),
            items: normalizeCatalogArray([...brandNewCustoms, ...mergedDefaults]),
            customKits: normalizeCustomKitsArray(parsed.customKits),
            deletedCustomItems: normalizeTombstoneItems(cloudDeletedCustomItems),
            deletedCustomKits: normalizeTombstoneKits(cloudDeletedCustomKits)
        };
    }

    // ========================================================================
    // การจัดการรายการอุปกรณ์ที่เลือกในฟอร์มบันทึกผลหน้างาน (Multi-item + Quantity)
    // ========================================================================
    function normalizeSelectedMaterials(rawSelected) {
        if (!Array.isArray(rawSelected)) return [];
        const map = new Map();
        for (const entry of rawSelected) {
            if (!entry || typeof entry !== 'object') continue;
            const code = sanitizeMaterialCode(entry.code);
            const name = sanitizeMaterialName(entry.name);
            const qty = roundMaterialQty(entry.qty);
            if (!code || !name || qty === null) continue;
            const key = code.toLowerCase();
            if (map.has(key)) {
                const prev = map.get(key);
                prev.qty = roundMaterialQty(prev.qty + qty) || prev.qty;
                prev.name = name;
            } else {
                map.set(key, { code, name, qty });
            }
        }
        return Array.from(map.values());
    }

    function upsertSelectedMaterial(selectedList, materialItem, rawQty = 1) {
        const list = normalizeSelectedMaterials(selectedList);
        const code = sanitizeMaterialCode(materialItem?.code);
        const name = sanitizeMaterialName(materialItem?.name);
        const addQty = roundMaterialQty(rawQty);
        if (!code || !name || addQty === null) {
            return { ok: false, error: 'กรุณาเลือกรายการพัสดุและระบุจำนวนมากกว่า 0', items: list };
        }
        const key = code.toLowerCase();
        const idx = list.findIndex(it => it.code.toLowerCase() === key);
        if (idx !== -1) {
            list[idx] = {
                code: list[idx].code,
                name,
                qty: roundMaterialQty(list[idx].qty + addQty) || addQty
            };
        } else {
            list.push({ code, name, qty: addQty });
        }
        return { ok: true, items: list };
    }

    function setSelectedMaterialQty(selectedList, targetCode, rawNewQty) {
        const list = normalizeSelectedMaterials(selectedList);
        const key = sanitizeMaterialCode(targetCode).toLowerCase();
        const num = typeof rawNewQty === 'number' ? rawNewQty : parseFloat(String(rawNewQty ?? '').trim());
        if (!Number.isFinite(num) || num <= 0) {
            return list.filter(it => it.code.toLowerCase() !== key);
        }
        const cleanQty = roundMaterialQty(num) || 1;
        return list.map(it => (it.code.toLowerCase() === key ? { ...it, qty: cleanQty } : it));
    }

    function removeSelectedMaterial(selectedList, targetCode) {
        const list = normalizeSelectedMaterials(selectedList);
        const key = sanitizeMaterialCode(targetCode).toLowerCase();
        return list.filter(it => it.code.toLowerCase() !== key);
    }

    // ========================================================================
    // การแปลงข้อความปนรหัสพัสดุแบบไป-กลับ (ป้องกันข้อความซ้ำซ้อน + รองรับซิงค์ชีต 100%)
    // ========================================================================
    function formatMaterialsInlineText(materials) {
        const clean = normalizeSelectedMaterials(materials);
        if (!clean.length) return '';
        return clean.map(m => `[${m.code}] ${m.name} × ${formatMaterialQty(m.qty)}`).join(', ');
    }

    function parseMaterialsFromActionString(rawActionTaken) {
        const raw = String(rawActionTaken ?? '').trim();
        if (!raw || raw === '-') return { note: '', materials: [] };

        const markerRe = /(?:^|\s*\|\s*|\r?\n\s*)(?:📦\s*)?(?:พัสดุ|อุปกรณ์)(?:ที่ใช้)?\s*:\s*(\[[\s\S]+)$/;
        const match = raw.match(markerRe);
        if (!match) {
            return { note: raw, materials: [] };
        }

        const notePart = raw.slice(0, match.index).trim();
        const matBlob = String(match[1] || '').trim();
        const chunks = matBlob.split(/,\s*(?=\[)/);
        const parsedMats = [];

        for (const chunk of chunks) {
            const m = chunk.trim().match(/^\[([^\]]+)\]\s*(.+?)\s*(?:[×xX*]|\sจำนวน\s)\s*(\d+(?:\.\d+)?)\s*$/);
            if (m) {
                const code = sanitizeMaterialCode(m[1]);
                const name = sanitizeMaterialName(m[2]);
                const qty = roundMaterialQty(m[3]);
                if (code && name && qty !== null) {
                    parsedMats.push({ code, name, qty });
                }
            }
        }

        if (!parsedMats.length) {
            return { note: raw, materials: [] };
        }

        return {
            note: notePart === '-' ? '' : notePart,
            materials: normalizeSelectedMaterials(parsedMats)
        };
    }

    function composeActionTakenWithMaterials(rawNote, materials, applyDefaultFallback = true) {
        const strippedFromInput = parseMaterialsFromActionString(rawNote).note;
        const cleanNote = (strippedFromInput && strippedFromInput !== '-') ? strippedFromInput.trim() : '';
        const cleanMats = normalizeSelectedMaterials(materials);
        const matInline = formatMaterialsInlineText(cleanMats);

        if (cleanNote && matInline) {
            return `${cleanNote} | พัสดุ: ${matInline}`;
        }
        if (!cleanNote && matInline) {
            return `พัสดุ: ${matInline}`;
        }
        if (cleanNote) {
            return cleanNote;
        }
        return applyDefaultFallback ? 'ดำเนินการแก้ไขและจ่ายไฟคืนเรียบร้อย' : '';
    }

    function resolveMaterialsWithCatalog(materials, catalogOpt = null) {
        const clean = normalizeSelectedMaterials(materials);
        if (!clean.length || !Array.isArray(catalogOpt) || !catalogOpt.length) {
            return clean;
        }
        const catalogMap = new Map();
        for (const c of catalogOpt) {
            if (c?.code && c?.name) {
                catalogMap.set(String(c.code).toLowerCase(), sanitizeMaterialName(c.name));
            }
        }
        if (!catalogMap.size) return clean;
        return clean.map(m => {
            const latestName = catalogMap.get(m.code.toLowerCase());
            return latestName ? { ...m, name: latestName } : m;
        });
    }

    function normalizeActionCompareText(str) {
        return String(str ?? '').replace(/\s+/g, ' ').trim();
    }

    function extractMaterialsAndNoteFromReport(rep, catalogOpt = null) {
        if (!rep || typeof rep !== 'object') {
            return { note: '', materials: [] };
        }
        const rawAction = String(rep.actionTaken ?? '').trim();
        const fromStr = parseMaterialsFromActionString(rawAction);
        const hasStructuredMats = Array.isArray(rep.materialsUsed);
        const hasStructuredNote = typeof rep.actionNote === 'string';

        if (hasStructuredMats || hasStructuredNote) {
            const structMats = hasStructuredMats ? normalizeSelectedMaterials(rep.materialsUsed) : fromStr.materials;
            let structNote = hasStructuredNote ? rep.actionNote.trim() : fromStr.note;
            if (structNote === '-') structNote = '';

            // ตรวจสอบว่า rep.actionTaken ถูกแก้ไขจากภายนอก (เช่น ศูนย์สั่งการ/AI Voice/ชีต) โดยไม่ได้อัปเดต actionNote/materialsUsed หรือไม่
            if (rawAction && rawAction !== '-') {
                const normRaw = normalizeActionCompareText(rawAction);
                const expectedWithFallback = normalizeActionCompareText(composeActionTakenWithMaterials(structNote, structMats, true));
                const expectedNoFallback = normalizeActionCompareText(composeActionTakenWithMaterials(structNote, structMats, false));
                if (normRaw !== expectedWithFallback && normRaw !== expectedNoFallback) {
                    return {
                        note: fromStr.note === '-' ? '' : fromStr.note,
                        materials: resolveMaterialsWithCatalog(fromStr.materials, catalogOpt)
                    };
                }
            }

            return {
                note: structNote,
                materials: resolveMaterialsWithCatalog(structMats, catalogOpt)
            };
        }

        return {
            note: fromStr.note === '-' ? '' : fromStr.note,
            materials: resolveMaterialsWithCatalog(fromStr.materials, catalogOpt)
        };
    }

    // ========================================================================
    // เวลาไทยมาตรฐาน GMT+7 (Asia/Bangkok) สำหรับคำนวณรอบกะและชื่อไฟล์ส่งออก
    // ========================================================================
    function getBkkShiftedDate(epochMs = Date.now()) {
        const ms = Number.isFinite(epochMs) ? epochMs : Date.now();
        return new Date(ms + 7 * 3600 * 1000);
    }

    function getBkkCalendarTodayIso(epochMs = Date.now()) {
        const bkk = getBkkShiftedDate(epochMs);
        return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
    }

    function getShiftCycleTodayIso(epochMs = Date.now()) {
        const bkk = getBkkShiftedDate(epochMs);
        if (bkk.getUTCHours() * 60 + bkk.getUTCMinutes() < 30) {
            bkk.setUTCDate(bkk.getUTCDate() - 1);
        }
        return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
    }

    function buildLineShareSafeText(fullText, maxEncodedChars = 4200) {
        const cleanFull = String(fullText ?? '').trim();
        if (!cleanFull) return { text: '', truncated: false };
        if (encodeURIComponent(cleanFull).length <= maxEncodedChars) {
            return { text: cleanFull, truncated: false };
        }
        const suffix = '\n…(รายการเยอะ ระบบคัดลอกสรุปฉบับเต็มไว้ในคลิปบอร์ดแล้ว กดวางต่อในแชตได้เลย)';
        const suffixEncLen = encodeURIComponent(suffix).length;
        const budget = Math.max(300, maxEncodedChars - suffixEncLen);
        const lines = cleanFull.split('\n');
        const kept = [];
        let usedEncLen = 0;
        for (const line of lines) {
            const piece = (kept.length ? '\n' : '') + line;
            const pieceLen = encodeURIComponent(piece).length;
            if (usedEncLen + pieceLen > budget) break;
            kept.push(line);
            usedEncLen += pieceLen;
        }
        const head = kept.length > 0 ? kept.join('\n') : cleanFull.slice(0, 250);
        return { text: head + suffix, truncated: true };
    }

    // ========================================================================
    // เอนจินสรุปรายการพัสดุที่ใช้ไป (รายวัน / 7 วัน / รายเดือน / กำหนดช่วงวัน / ทั้งหมด)
    // ========================================================================
    function thaiSlashOrAnyDateToIso(rawDateStr) {
        const s = String(rawDateStr ?? '').trim();
        if (!s || s === '-') return '';
        const token = s.split(/\s+/)[0];

        const isoMatch = token.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (isoMatch) {
            let y = parseInt(isoMatch[1], 10);
            const m = parseInt(isoMatch[2], 10);
            const d = parseInt(isoMatch[3], 10);
            if (y > 2400) y -= 543;
            if (y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }

        const slashMatch = token.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (slashMatch) {
            const d = parseInt(slashMatch[1], 10);
            const m = parseInt(slashMatch[2], 10);
            let y = parseInt(slashMatch[3], 10);
            if (y < 100) y += 2500;
            if (y > 2400) y -= 543;
            if (y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            }
        }
        return '';
    }

    function isoToThaiDateDisplay(isoStr) {
        const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return isoStr || '-';
        return `${m[3]}/${m[2]}/${parseInt(m[1], 10) + 543}`;
    }

    function shiftIsoDateDays(baseIso, deltaDays) {
        const m = String(baseIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return '';
        const dt = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10) + deltaDays));
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }

    const THAI_MONTH_NAMES = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];

    function formatPeriodDisplayLabel(filters) {
        const period = filters?.period || 'month';
        const todayIso = filters?.todayIso || '';
        if (period === 'today') {
            return `เฉพาะวันนี้ (${isoToThaiDateDisplay(todayIso)})`;
        }
        if (period === '7d') {
            const start7 = shiftIsoDateDays(todayIso, -6);
            return `ย้อนหลัง 7 วัน (${isoToThaiDateDisplay(start7)} - ${isoToThaiDateDisplay(todayIso)})`;
        }
        if (period === 'month') {
            const ym = String(filters?.monthYm || todayIso.slice(0, 7) || '');
            const m = ym.match(/^(\d{4})-(\d{2})$/);
            if (m) {
                const mIdx = parseInt(m[2], 10) - 1;
                const mName = THAI_MONTH_NAMES[mIdx] || m[2];
                return `ประจำเดือน ${mName} ${parseInt(m[1], 10) + 543}`;
            }
            return 'รายเดือน';
        }
        if (period === 'custom') {
            const s = filters?.startDateIso || '';
            const e = filters?.endDateIso || '';
            if (s && e) return `ช่วงวันที่ ${isoToThaiDateDisplay(s)} - ${isoToThaiDateDisplay(e)}`;
            if (s) return `ตั้งแต่วันที่ ${isoToThaiDateDisplay(s)}`;
            if (e) return `ถึงวันที่ ${isoToThaiDateDisplay(e)}`;
            return 'กำหนดช่วงวันเอง';
        }
        return 'รวมทั้งหมดทุกวัน';
    }

    function doesDateMatchSummaryFilter(dateIso, filters) {
        const period = filters?.period || 'month';
        if (period === 'all') return true;
        if (!dateIso) return false;

        const todayIso = filters?.todayIso || '';
        const calendarTodayIso = filters?.calendarTodayIso || '';
        if (period === 'today') {
            if (todayIso && dateIso === todayIso) return true;
            if (calendarTodayIso && dateIso === calendarTodayIso) return true;
            return false;
        }
        if (period === '7d') {
            if (!todayIso) return true;
            const start7 = shiftIsoDateDays(todayIso, -6);
            const upperIso = (calendarTodayIso && calendarTodayIso > todayIso) ? calendarTodayIso : todayIso;
            return dateIso >= start7 && dateIso <= upperIso;
        }
        if (period === 'month') {
            const ym = String(filters?.monthYm || todayIso.slice(0, 7) || '');
            return Boolean(ym && dateIso.startsWith(ym));
        }
        if (period === 'custom') {
            const s = String(filters?.startDateIso || '').trim();
            const e = String(filters?.endDateIso || '').trim();
            if (s && e && s > e) {
                return dateIso >= e && dateIso <= s;
            }
            if (s && dateIso < s) return false;
            if (e && dateIso > e) return false;
            return true;
        }
        return true;
    }

    function buildMaterialUsageSummary(jobRecords, filters = {}, catalogOpt = null) {
        const catalogMap = new Map();
        if (Array.isArray(catalogOpt)) {
            catalogOpt.forEach(c => {
                if (c?.code && c?.name) catalogMap.set(String(c.code).toLowerCase(), String(c.name));
            });
        }

        const jobTypeFilter = filters?.jobType || 'all';
        const shiftFilter = filters?.shift || 'all';
        const keyword = String(filters?.keyword ?? '').toLowerCase().replace(/เเ/g, 'แ').trim();
        const kwTokens = keyword ? keyword.split(/\s+/).filter(Boolean) : [];
        const sortBy = filters?.sortBy || 'code';
        const branchLabel = String(filters?.branchLabel || 'ทุกสาขา').trim();

        const byCode = new Map();
        const matchedJobKeysSet = new Set();

        for (const rec of (Array.isArray(jobRecords) ? jobRecords : [])) {
            if (!rec) continue;
            if (jobTypeFilter !== 'all' && rec.jobType !== jobTypeFilter) continue;
            if (shiftFilter !== 'all' && String(rec.shift || '') !== String(shiftFilter)) continue;

            const dateIso = rec.dateIso || thaiSlashOrAnyDateToIso(rec.dateDisplay || '');
            if (!doesDateMatchSummaryFilter(dateIso, filters)) continue;

            const mats = normalizeSelectedMaterials(rec.materials);
            if (!mats.length) continue;

            for (const m of mats) {
                const codeKey = m.code.toLowerCase();
                const resolvedName = catalogMap.get(codeKey) || m.name;
                let bucket = byCode.get(codeKey);
                if (!bucket) {
                    bucket = {
                        code: m.code,
                        name: resolvedName,
                        totalQty: 0,
                        jobKeys: new Set(),
                        jobs: []
                    };
                    byCode.set(codeKey, bucket);
                }
                bucket.totalQty = roundMaterialQty(bucket.totalQty + m.qty) || bucket.totalQty;
                const jk = rec.jobKey || `${rec.jobType || 'job'}_${rec.jobLabel || ''}_${dateIso}`;
                bucket.jobKeys.add(jk);
                bucket.jobs.push({
                    jobKey: jk,
                    jobType: rec.jobType || 'outage',
                    jobLabel: rec.jobLabel || '-',
                    dateIso,
                    dateDisplay: rec.dateDisplay || isoToThaiDateDisplay(dateIso),
                    shift: rec.shift || '-',
                    inspector: rec.inspector || '-',
                    branch: rec.branch || '',
                    qty: m.qty
                });
            }
        }

        let items = Array.from(byCode.values()).map(b => ({
            code: b.code,
            name: b.name,
            totalQty: b.totalQty,
            jobCount: b.jobKeys.size,
            jobs: b.jobs
        }));

        if (kwTokens.length > 0) {
            items = items.filter(it => {
                const jobBlob = it.jobs.map(j => `${j.jobLabel} ${j.inspector} ${j.dateDisplay}`).join(' ');
                const hay = `${it.code} ${it.name} ${jobBlob}`.toLowerCase().replace(/เเ/g, 'แ');
                return kwTokens.every(tok => hay.includes(tok));
            });
        }

        items.forEach(it => {
            it.jobs.forEach(j => matchedJobKeysSet.add(j.jobKey));
        });

        items.sort((a, b) => {
            if (sortBy === 'qty_desc') {
                if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
            }
            return a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' });
        });

        let totalUnits = 0;
        items.forEach(it => {
            totalUnits = (Math.round((totalUnits + it.totalQty) * 100) / 100);
        });

        const periodLabel = formatPeriodDisplayLabel(filters);
        const typeSuffix = jobTypeFilter === 'outage'
            ? ' • เฉพาะงานไฟขัดข้อง'
            : (jobTypeFilter === 'fault' ? ' • เฉพาะงานสถานี TR/TL' : '');
        const shiftSuffix = shiftFilter !== 'all' ? ` • กะ ${shiftFilter}` : '';

        const headerLines = [
            `📦 สรุปรายการพัสดุ/อุปกรณ์ที่ใช้หน้างาน (${branchLabel})`,
            `📅 ช่วงเวลา: ${periodLabel}${typeSuffix}${shiftSuffix}`,
            `🧾 รวมพัสดุ ${items.length} รายการ | จำนวนรวม ${formatMaterialQty(totalUnits)} หน่วย | จาก ${matchedJobKeysSet.size} ใบงาน`,
            `━━━━━━━━━━━━━━━━━━`
        ];

        const bodyLines = items.length > 0
            ? items.map((it, idx) => `${idx + 1}. [${it.code}] ${it.name}\n   🔢 จำนวนรวม: ${formatMaterialQty(it.totalQty)} (ใช้ใน ${it.jobCount} ใบงาน)`)
            : ['— ไม่พบรายการเบิกใช้พัสดุในช่วงเวลาที่เลือก —'];

        const summaryText = [...headerLines, ...bodyLines].join('\n');

        const summaryHeaders = ['ลำดับ', 'รหัสพัสดุ', 'รายการอุปกรณ์', 'จำนวนรวมที่ใช้', 'จำนวนใบงานที่ใช้', 'อ้างอิงใบงาน'];
        const summaryRows = items.map((it, idx) => [
            String(idx + 1),
            it.code,
            it.name,
            formatMaterialQty(it.totalQty),
            String(it.jobCount),
            it.jobs.map(j => `${j.jobLabel} (${j.dateDisplay}: ${formatMaterialQty(j.qty)})`).join(', ')
        ]);

        const detailHeaders = ['วันที่', 'กะ', 'ประเภทงาน', 'ใบงาน/วงจร', 'รหัสพัสดุ', 'รายการอุปกรณ์', 'จำนวนที่ใช้', 'ช่างผู้ตรวจสอบ', 'สาขา'];
        const detailRows = [];
        items.forEach(it => {
            it.jobs.forEach(j => {
                detailRows.push([
                    j.dateDisplay || '-',
                    j.shift || '-',
                    j.jobType === 'fault' ? 'เหตุสถานี TR/TL' : 'รับแจ้งไฟขัดข้อง',
                    j.jobLabel || '-',
                    it.code,
                    it.name,
                    formatMaterialQty(j.qty),
                    j.inspector || '-',
                    j.branch || branchLabel
                ]);
            });
        });

        return {
            branchLabel,
            periodLabel,
            totalTypes: items.length,
            totalUnits,
            totalJobs: matchedJobKeysSet.size,
            items,
            summaryText,
            summaryHeaders,
            summaryRows,
            detailHeaders,
            detailRows
        };
    }

    return {
        MATERIAL_CATALOG_STORAGE_KEY,
        MAT_CATALOG_CLOUD_PREFIX,
        DEFAULT_PEA_MATERIALS,
        DEFAULT_PEA_MATERIAL_KITS,
        getDefaultPeaMaterials,
        sanitizeMaterialCode,
        sanitizeMaterialName,
        roundMaterialQty,
        formatMaterialQty,
        getMaterialStorageKey,
        loadMaterialCatalogTombstones,
        loadMaterialCatalog,
        loadMaterialKits,
        loadCustomMaterialKits,
        saveMaterialCatalog,
        saveMaterialCatalogSafe,
        saveCustomMaterialKit,
        deleteCustomMaterialKit,
        applyMaterialKitToSelection,
        filterMaterialCatalog,
        addMaterialCatalogItem,
        updateMaterialCatalogItem,
        deleteMaterialCatalogItem,
        restoreDefaultMaterialCatalog,
        buildMaterialCatalogCloudShard,
        mergeMaterialCatalogFromCloudShard,
        normalizeSelectedMaterials,
        upsertSelectedMaterial,
        setSelectedMaterialQty,
        removeSelectedMaterial,
        resolveMaterialsWithCatalog,
        formatMaterialsInlineText,
        parseMaterialsFromActionString,
        composeActionTakenWithMaterials,
        extractMaterialsAndNoteFromReport,
        getBkkCalendarTodayIso,
        getShiftCycleTodayIso,
        buildLineShareSafeText,
        thaiSlashOrAnyDateToIso,
        isoToThaiDateDisplay,
        shiftIsoDateDays,
        formatPeriodDisplayLabel,
        doesDateMatchSummaryFilter,
        buildMaterialUsageSummary
    };
});
